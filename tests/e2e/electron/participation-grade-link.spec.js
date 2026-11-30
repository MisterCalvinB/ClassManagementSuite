'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('../fixtures/electron');

const SEED_CLASS_GROUPS = 'const CLASS_GROUPS_DATA = ' + JSON.stringify({
  activeYear: '2025-2026',
  activeSemester: 1,
  classGroups: {
    '4B-LINK': [
      { id: 'st-lk0001', firstName: 'Alice', lastName: 'Smith' },
      { id: 'st-lk0002', firstName: 'Bob', lastName: 'Jones' },
      { id: 'st-lk0003', firstName: 'Charlie', lastName: 'Brown' }
    ]
  },
  classGroupsMeta: {
    '4B-LINK': {
      id: 'ge-lk0001',
      name: '4B-LINK',
      year: '2025-2026',
      semester: 1,
      level: 'B2'
    }
  }
}, null, 2) + ';\nvar CLASS_GROUPS = CLASS_GROUPS_DATA.classGroups;\nvar CLASS_GROUPS_META = CLASS_GROUPS_DATA.classGroupsMeta;\n';

const SEED_PARTICIPATION_SESSION = 'window.CMS_DB_EXPORT = ' + JSON.stringify([
  {
    id: '2026-11-10T09:00:00',
    date: '2026-11-10',
    groups: {
      '4B-LINK': [
        { uuid: 'st-lk0001', name: 'Alice Smith', pluses: 10, minuses: 0, isPicked: true, isAbsent: false, badges: [] },
        { uuid: 'st-lk0002', name: 'Bob Jones', pluses: 5, minuses: 0, isPicked: true, isAbsent: false, badges: [] },
        { uuid: 'st-lk0003', name: 'Charlie Brown', pluses: 0, minuses: 0, isPicked: false, isAbsent: false, badges: [] }
      ]
    }
  }
], null, 2) + ';\nwindow.DB_EXPORT = window.CMS_DB_EXPORT;\n';

const SEED_PARTICIPATION_RULES = 'window.CMS_PARTICIPATION_RULES = ' + JSON.stringify({
  '4B-LINK': {
    rules: [
      { metric: 'netPoints', minVal: 0, minPts: 1, passVal: 5, passPts: 3, maxVal: 10, maxPts: 5 }
    ],
    maxGrade: 6,
    scaleToMax: true
  }
}, null, 2) + ';\n';

test.use({
  electronArgs: ['grade-sheet'],
  seedFiles: {
    'class-groups.js': SEED_CLASS_GROUPS,
    'group-participation/4B-LINK/2026-11-10T09-00-00.js': SEED_PARTICIPATION_SESSION,
    'group-participation/pt-rules.js': SEED_PARTICIPATION_RULES
  }
});

function readSavedGradeTestFiles(portableRoot) {
  const gradesDir = path.join(portableRoot, 'user', 'grades');
  if (!fs.existsSync(gradesDir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(gradesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const testFile = path.join(gradesDir, entry.name, 'sem1-test-01.js');
    if (fs.existsSync(testFile)) {
      results.push(fs.readFileSync(testFile, 'utf8'));
    }
  }
  return results;
}

test.describe('Participation Tracker <-> Grade Sheet Link', () => {
  test('links a Grade Sheet test to Participation Tracker, syncs computed grades, and persists link state', async ({ page, portableRoot }) => {
    // Open seeded class 4B-LINK and create a test
    const classCard = page.locator('#classes-grid .class-card', { hasText: '4B-LINK' }).first();
    await expect(classCard).toBeVisible();
    await classCard.click();
    await expect(page.locator('#screen-summary')).toBeVisible();

    await page.locator('#btn-add-test').click();
    await expect(page.locator('#test-options-overlay')).toBeVisible();
    await page.locator('#topt-info-name').fill('Participation Link Test');
    await page.locator('#topt-save').click();
    await expect(page.locator('#test-options-overlay')).toBeHidden();
    await expect(page.locator('#screen-test')).toBeVisible();

    // Open Test Actions -> Link to Participation Tracker
    await page.locator('#btn-test-actions-trigger').click();
    await expect(page.locator('#btn-participation-link')).toBeVisible();
    await page.locator('#btn-participation-link').click();

    await expect(page.locator('#participation-link-overlay')).toBeVisible();
    await page.locator('#pl-date-mode').selectOption('all');
    await page.locator('#pl-save-btn').click();
    await expect(page.locator('#participation-link-overlay')).toBeHidden();

    // Verify linked badge appears and student grades sync from participation rules + session data
    await expect(page.locator('#test-participation-badge')).toBeVisible();
    const aliceRow = page.locator('#test-table tbody tr', { hasText: 'Alice' }).first();
    const bobRow = page.locator('#test-table tbody tr', { hasText: 'Bob' }).first();
    const charlieRow = page.locator('#test-table tbody tr', { hasText: 'Charlie' }).first();

    await expect(aliceRow.locator('.td-grade-display')).toHaveText('6');
    await expect(bobRow.locator('.td-grade-display')).toHaveText('3.5');
    await expect(charlieRow.locator('.td-grade-display')).toHaveText('1');

    // Verify participation link metadata is persisted in user/grades/<id>/sem1-test-01.js
    await expect.poll(() => readSavedGradeTestFiles(portableRoot).join('\n')).toContain('"source": "participation-tracker"');
    const saved = readSavedGradeTestFiles(portableRoot).join('\n');
    expect(saved).toContain('"enabled": true');
  });
});
