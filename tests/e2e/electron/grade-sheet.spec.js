'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('../fixtures/electron');

const SEED_CLASS_GROUPS = 'const CLASS_GROUPS_DATA = ' + JSON.stringify({
  activeYear: '2025-2026',
  activeSemester: 1,
  classGroups: {
    '4B-GS': [
      { id: 'st-gs0001', firstName: 'Alice', lastName: 'Smith' },
      { id: 'st-gs0002', firstName: 'Bob', lastName: 'Jones' },
      { id: 'st-gs0003', firstName: 'Charlie', lastName: 'Brown' }
    ]
  },
  classGroupsMeta: {
    '4B-GS': {
      id: 'ge-gs0001',
      name: '4B-GS',
      year: '2025-2026',
      semester: 1,
      level: 'B2'
    }
  }
}, null, 2) + ';\nvar CLASS_GROUPS = CLASS_GROUPS_DATA.classGroups;\nvar CLASS_GROUPS_META = CLASS_GROUPS_DATA.classGroupsMeta;\n';

test.use({
  electronArgs: ['grade-sheet'],
  seedFiles: {
    'class-groups.js': SEED_CLASS_GROUPS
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

test.describe('Grade Sheet', () => {
  test('loads seeded class, creates a test, enters a student grade, and persists to user/grades', async ({ page, portableRoot }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    // Overview shows seeded class card
    const classCard = page.locator('#classes-grid .class-card', { hasText: '4B-GS' }).first();
    await expect(classCard).toBeVisible();
    await expect(classCard).toContainText('3 students');

    // Open Class Summary
    await classCard.click();
    await expect(page.locator('#screen-summary')).toBeVisible();
    await expect(page.locator('#summary-table tbody tr', { hasText: 'Alice' })).toBeVisible();

    // Add a test -> opens Test Options modal
    await page.locator('#btn-add-test').click();
    await expect(page.locator('#test-options-overlay')).toBeVisible();
    await page.locator('#topt-info-name').fill('Midterm Exam');
    await page.locator('#topt-save').click();
    await expect(page.locator('#test-options-overlay')).toBeHidden();

    // Test Sheet is active with the configured title and 3 student rows
    await expect(page.locator('#screen-test')).toBeVisible();
    await expect(page.locator('#test-title')).toContainText('Midterm Exam');
    const aliceRow = page.locator('#test-table tbody tr', { hasText: 'Alice' }).first();
    await expect(aliceRow).toBeVisible();

    // Open Student Modal for Alice, enable grade override, and enter a grade
    await aliceRow.locator('.td-grade-display').click();
    await expect(page.locator('#student-modal-overlay')).toBeVisible();
    await page.locator('#student-modal-body .smod-override-btn').click();
    await page.locator('#student-modal-body .smod-grade-input').fill('5.5');
    await page.locator('#student-modal-save').click();
    await expect(page.locator('#student-modal-overlay')).toBeHidden();

    // Grade is reflected in the test table and persisted to user/grades/<id>/sem1-test-01.js
    await expect(aliceRow.locator('.td-grade-display')).toHaveText('5.5');
    await expect.poll(() => readSavedGradeTestFiles(portableRoot).join('\n')).toContain('Midterm Exam');
    const saved = readSavedGradeTestFiles(portableRoot).join('\n');
    expect(saved).toContain('"score": 5.5');
  });

  test('creates a standalone class via Add Class modal and switches to Compare Classes tab', async ({ page }) => {
    await expect(page.locator('#btn-add-class')).toBeVisible();
    await page.locator('#btn-add-class').click();

    await expect(page.locator('#add-class-overlay')).toBeVisible();
    await page.locator('#add-class-name').fill('5A-Standalone');
    await page.locator('#add-class-year').fill('2025-2026');
    await page.locator('#add-class-confirm').click();

    await expect(page.locator('#add-class-overlay')).toBeHidden();

    // Add Students modal opens automatically after creating a standalone class
    await expect(page.locator('#gs-add-students-overlay')).toBeVisible();
    await page.locator('#gs-add-students-new').fill('Dana White, Evan Black');
    await page.locator('#gs-add-students-confirm').click();
    await expect(page.locator('#gs-add-students-overlay')).toBeHidden();

    const standaloneCard = page.locator('#classes-grid .class-card', { hasText: '5A-Standalone' });
    await expect(standaloneCard).toBeVisible();
    await expect(standaloneCard).toContainText('2 students');

    // Switch to Compare Classes tab
    await page.locator('#gs-tab-compare').click();
    await expect(page.locator('#screen-compare')).toBeVisible();
  });
});
