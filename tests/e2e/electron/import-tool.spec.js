'use strict';

const { test, expect } = require('../fixtures/electron');

test.use({
  electronArgs: ['importtool']
});

test.describe('Import Tool', () => {
  test('validates destination modal and imports a CSV into a new wordbank', async ({ page, readUserFile }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    const modal = page.locator('#dest-config-modal');
    await expect(page.locator('#step-1')).toHaveClass(/active/);
    await expect(modal).toBeHidden();

    // 1. Open destination config modal for Class Groups and test validation + cancel
    await page.locator('.dest-card[data-mod-id="classGroups"]').click();
    await expect(modal).toBeVisible();
    await expect(page.locator('#group-options')).toBeVisible();
    await expect(page.locator('#wb-options')).toBeHidden();

    await page.locator('#dest-modal-continue').click();
    await expect(page.locator('#err-dest-modal')).not.toBeEmpty();
    await expect(modal).toBeVisible();

    await page.locator('#dest-modal-cancel').click();
    await expect(modal).toBeHidden();

    // 2. Open destination config modal for Wordbank, enter new filename, and advance to Step 2
    await page.locator('.dest-card[data-mod-id="wordbank"]').click();
    await expect(modal).toBeVisible();
    await expect(page.locator('#wb-options')).toBeVisible();
    await expect(page.locator('#group-options')).toBeHidden();

    await page.locator('#wb-new-name').fill('pw-vocab');
    await page.locator('#dest-modal-continue').click();

    await expect(modal).toBeHidden();
    await expect(page.locator('#step-2')).toHaveClass(/active/);
    await expect(page.locator('#pb-2')).toHaveClass(/active/);

    // 3. Upload a CSV file and verify raw preview
    await page.locator('#file-input').setInputFiles({
      name: 'vocab.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('word,translation,category\napple,pomme,fruit\nbook,livre,object\n', 'utf8')
    });

    await expect(page.locator('#file-info-name')).toContainText('vocab.csv');
    await expect(page.locator('#raw-preview-table tbody tr')).toHaveCount(3);

    // 4. Advance to Step 3 (Mapping)
    await page.locator('#btn-next').click();
    await expect(page.locator('#step-3')).toHaveClass(/active/);
    await expect(page.locator('#mapping-tbody tr').first()).toBeVisible();
    await expect(page.locator('#mapping-preview-table tr').first()).toBeVisible();

    // 5. Advance to Step 4 (Preview)
    await page.locator('#btn-next').click();
    await expect(page.locator('#step-4')).toHaveClass(/active/);
    await expect(page.locator('#ok-banner')).toBeVisible();
    await expect(page.locator('#preview-rows-body tr')).toHaveCount(2);

    // 6. Execute import -> Step 5 (Done) and verify file persisted to user/wordbanks/pw-vocab.js
    await page.locator('#btn-next').click();
    await expect(page.locator('#step-5')).toHaveClass(/active/);
    await expect(page.locator('#done-added')).toHaveText('2');

    await expect.poll(() => {
      try {
        return readUserFile('custom-data/wordbanks/pw-vocab.js');
      } catch (_) {
        return '';
      }
    }).toContain('apple');
    const saved = readUserFile('custom-data/wordbanks/pw-vocab.js');
    expect(saved).toContain('pomme');
    expect(saved).toContain('book');
  });
});
