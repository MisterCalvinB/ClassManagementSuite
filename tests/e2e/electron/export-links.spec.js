'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('../fixtures/electron');

const SEED_CLASS_GROUPS = 'const CLASS_GROUPS_DATA = ' + JSON.stringify({
  activeYear: '2025-2026',
  activeSemester: 1,
  classGroups: {
    '10A-PW': [
      { id: 'st-pw0001', firstName: 'Alice', lastName: 'Martin' },
      { id: 'st-pw0002', firstName: 'Bob', lastName: 'Dupont' }
    ]
  },
  classGroupsMeta: {
    '10A-PW': {
      id: 'ge-pw10a',
      name: '10A-PW',
      year: '2025-2026',
      semester: 1,
      level: 'B1'
    }
  }
}, null, 2) + ';\nvar CLASS_GROUPS = CLASS_GROUPS_DATA.classGroups;\nvar CLASS_GROUPS_META = CLASS_GROUPS_DATA.classGroupsMeta;\n';

function readLinksRegistry(portableRoot) {
  const regPath = path.join(portableRoot, 'user', 'links-registry.json');
  if (!fs.existsSync(regPath)) return { entities: {}, edges: [] };
  try {
    return JSON.parse(fs.readFileSync(regPath, 'utf8'));
  } catch (_) {
    return { entities: {}, edges: [] };
  }
}

function listToPrintFiles(portableRoot) {
  const dir = path.join(portableRoot, 'user', 'to-print');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir);
}

test.describe('Planner export links', () => {
  test.use({
    electronArgs: ['planner'],
    seedFiles: {
      'class-groups.js': SEED_CLASS_GROUPS
    }
  });

  test('HTML and PDF exports from Planner create exported_file links in links-registry.json', async ({ page, portableRoot }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    // Wait for planner to finish loading
    await expect(page.locator('[data-plev-32]')).toBeVisible();

    // 1. Open Export modal and export HTML to Print folder
    await page.locator('[data-plev-32]').click();
    await expect(page.locator('#exportModal')).toHaveClass(/active/);

    await page.locator('[data-plev-144]').click();

    // Destination modal appears: pick Print Folder (user/to-print)
    const printDestBtn = page.locator('.cmt-btn-dest-print');
    await expect(printDestBtn).toBeVisible();
    await printDestBtn.click();

    // Export success popup appears
    const exportCloseBtn = page.locator('.cmt-overlay.open .cmt-btn-close-export');
    await expect(exportCloseBtn).toBeVisible();
    await exportCloseBtn.click();

    // Verify .html file was written to user/to-print
    await expect.poll(() => listToPrintFiles(portableRoot)).toEqual(
      expect.arrayContaining([expect.stringMatching(/\.html$/i)])
    );
    const htmlFile = listToPrintFiles(portableRoot).find((f) => /\.html$/i.test(f));

    // Verify link was created in user/links-registry.json
    await expect.poll(() => {
      const reg = readLinksRegistry(portableRoot);
      return (reg.edges || []).filter((e) => e.relation === 'exported_file');
    }).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          relation: 'exported_file',
          target: expect.stringContaining(htmlFile)
        })
      ])
    );

    // 2. Open Export modal, select the seeded class, and export PDF to Print folder
    await page.mouse.move(0, 0);
    await expect(page.locator('.tut-tooltip')).toHaveCount(0);
    await page.locator('[data-plev-32]').click();
    await expect(page.locator('#exportModal')).toHaveClass(/active/);

    const classChip = page.locator('#exp-class-chips .exp-chip', { hasText: '10A-PW' }).first();
    await expect(classChip).toBeVisible();
    await classChip.click();

    await page.locator('[data-plev-146]').click();
    await expect(page.locator('#pdfExportModal')).toHaveClass(/active/);
    await page.locator('#btn-pdf-export-to-print').click();

    await expect(exportCloseBtn).toBeVisible({ timeout: 20_000 });
    await exportCloseBtn.click();

    await expect.poll(() => listToPrintFiles(portableRoot)).toEqual(
      expect.arrayContaining([expect.stringMatching(/\.pdf$/i)])
    );
    const pdfFile = listToPrintFiles(portableRoot).find((f) => /\.pdf$/i.test(f));

    await expect.poll(() => {
      const reg = readLinksRegistry(portableRoot);
      return (reg.edges || []).filter((e) => e.relation === 'exported_file');
    }).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          relation: 'exported_file',
          source: expect.stringMatching(/^cmt:class:(10A-PW|ge-pw10a)$/),
          target: expect.stringContaining(pdfFile)
        })
      ])
    );
  });
});

test.describe('Document Editor export links', () => {
  test.use({
    electronArgs: ['document-editor'],
    seedFiles: {
      'document-editor/docs/pw-export-doc.md': '# Export Link Test\n\nHello from Playwright.\n'
    }
  });

  test('PDF export from Document Editor creates an exported_file link from the active doc URN', async ({ page, portableRoot }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    // Wait for Document Editor (including Monaco) to initialize and load the seeded doc
    await page.waitForFunction(() => typeof loadDoc === 'function' && typeof mdEditor !== 'undefined' && Boolean(mdEditor));
    await page.evaluate(() => loadDoc('pw-export-doc.md'));
    await page.waitForFunction(() => typeof getDeActiveDocUrn === 'function' && /pw-export-doc\.md/.test(String(getDeActiveDocUrn() || '')));

    // Open File menu and click Export PDF
    await page.locator('#app-nav .nav-group').first().locator('.nav-btn').click();
    await expect(page.locator('#btn-export-pdf')).toBeVisible();
    await page.locator('#btn-export-pdf').click();

    // PDF export destination modal appears: export to Print folder
    await expect(page.locator('#pdf-export-modal')).toBeVisible();
    await page.locator('#btn-pdf-export-to-print').click();

    // Export success popup appears
    const exportCloseBtn = page.locator('.cmt-overlay.open .cmt-btn-close-export');
    await expect(exportCloseBtn).toBeVisible({ timeout: 20_000 });
    await exportCloseBtn.click();

    // Verify PDF exists in user/to-print
    await expect.poll(() => listToPrintFiles(portableRoot)).toEqual(
      expect.arrayContaining([expect.stringMatching(/pw-export-doc.*\.pdf$/i)])
    );
    const pdfFile = listToPrintFiles(portableRoot).find((f) => /pw-export-doc.*\.pdf$/i.test(f));

    // Verify link in user/links-registry.json connects the doc URN to the exported PDF
    await expect.poll(() => {
      const reg = readLinksRegistry(portableRoot);
      return (reg.edges || []).filter((e) => e.relation === 'exported_file');
    }).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          relation: 'exported_file',
          source: 'cmt:doc:docEditorDocs/pw-export-doc.md',
          target: expect.stringContaining(pdfFile)
        })
      ])
    );
  });
});
