'use strict';

const { test, expect } = require('../fixtures/electron');

const SEED_CLASS_GROUPS = 'const CLASS_GROUPS_DATA = ' + JSON.stringify({
  activeYear: '2025-2026',
  activeSemester: 1,
  classGroups: {
    '4B-CM': [
      { id: 'st-cm0001', name: 'Alice Smith' },
      { id: 'st-cm0002', name: 'Bob Jones' },
      { id: 'st-cm0003', name: 'Charlie Brown' }
    ]
  },
  classGroupsMeta: {
    '4B-CM': {
      id: 'ge-cm0001',
      name: '4B-CM',
      year: '2025-2026',
      semester: 1,
      level: 'B2'
    }
  }
}, null, 2) + ';\nvar CLASS_GROUPS = CLASS_GROUPS_DATA.classGroups;\nvar CLASS_GROUPS_META = CLASS_GROUPS_DATA.classGroupsMeta;\n';

test.use({
  electronArgs: ['class-management'],
  seedFiles: {
    'class-groups.js': SEED_CLASS_GROUPS
  }
});

test.describe('Class Management', () => {
  test('selects seeded class roster, displays students, and picks a random student', async ({ page }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    // Open class selection popup and select 4B-CM
    await page.locator('#class-selection-btn').click();
    await expect(page.locator('#class-selection-popup')).toBeVisible();
    const classBtn = page.locator('#group-container button.btn-group', { hasText: '4B-CM' }).first();
    await expect(classBtn).toBeVisible();
    await classBtn.click();

    await expect(page.locator('#roster-list > li')).toHaveCount(3);
    await expect(page.locator('#pick-btn')).toBeEnabled();

    // Pick a random student and verify #display-name updates from '--'
    await page.locator('#pick-btn').click();
    await expect(page.locator('#display-name')).not.toHaveText('--');
  });

  test('opens Control Menu and toggles between Timer and Stopwatch modes', async ({ page }) => {
    await page.locator('#timer-open-btn').click();
    await expect(page.locator('#timer-popup')).toBeVisible();
    await expect(page.locator('#timer-inputs-section')).toBeVisible();

    await page.locator('#mode-btn-stopwatch').click();
    await expect(page.locator('#mode-btn-stopwatch')).toHaveClass(/active/);
    await expect(page.locator('#timer-inputs-section')).toBeHidden();

    await page.locator('#mode-btn-timer').click();
    await expect(page.locator('#mode-btn-timer')).toHaveClass(/active/);
    await expect(page.locator('#timer-inputs-section')).toBeVisible();
  });
});
