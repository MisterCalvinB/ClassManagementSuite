'use strict';

const { test, expect } = require('../fixtures/electron');

const SEED_CLASS_GROUPS = 'const CLASS_GROUPS_DATA = ' + JSON.stringify({
  activeYear: '2025-2026',
  activeSemester: 1,
  classGroups: {
    '4B-PT': [
      { id: 'st-pt0001', firstName: 'Alice', lastName: 'Smith' },
      { id: 'st-pt0002', firstName: 'Bob', lastName: 'Jones' },
      { id: 'st-pt0003', firstName: 'Charlie', lastName: 'Brown' }
    ]
  },
  classGroupsMeta: {
    '4B-PT': {
      id: 'ge-pt0001',
      name: '4B-PT',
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
      '4B-PT': [
        { uuid: 'st-pt0001', name: 'Alice Smith', pluses: 6, minuses: 0, isPicked: true, isAbsent: false, badges: [] },
        { uuid: 'st-pt0002', name: 'Bob Jones', pluses: 3, minuses: 1, isPicked: true, isAbsent: false, badges: [] },
        { uuid: 'st-pt0003', name: 'Charlie Brown', pluses: 0, minuses: 0, isPicked: false, isAbsent: false, badges: [] }
      ]
    }
  }
], null, 2) + ';\nwindow.DB_EXPORT = window.CMS_DB_EXPORT;\n';

test.use({
  electronArgs: ['participation-tracker'],
  seedFiles: {
    'class-groups.js': SEED_CLASS_GROUPS,
    'group-participation/4B-PT/2026-11-10T09-00-00.js': SEED_PARTICIPATION_SESSION
  }
});

test.describe('Participation Tracker', () => {
  test('loads seeded group and session stats, configures grading rules, and persists pt-rules.js', async ({ page, readUserFile }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    // Select seeded group 4B-PT
    const groupBtn = page.locator('#groupButtons button', { hasText: '4B-PT' }).first();
    await expect(groupBtn).toBeVisible();
    await groupBtn.click();

    // Verify summary stats and session history reflect the seeded session
    await expect(page.locator('#statPicks')).toHaveText('2');
    await expect(page.locator('#statPluses')).toContainText('9');
    await expect(page.locator('#statMinuses')).toContainText('1');
    await expect(page.locator('#statNet')).toHaveText('+8');
    await expect(page.locator('#historyTableBody tr')).toHaveCount(1);

    // Open Objectives & Grading Rules modal (Shift+click bypasses wizard), set maxGrade to 6, and save
    await page.locator('#openRulesBtn').click({ modifiers: ['Shift'] });
    await expect(page.locator('#rulesModal')).toHaveClass(/active/);
    await page.locator('#rulesMaxGrade').fill('6');
    await page.locator('#rulesModal [data-ptev-60="1"]').click();
    await expect(page.locator('#rulesModal')).not.toHaveClass(/active/);

    await expect.poll(() => readUserFile('group-participation/pt-rules.js')).toContain('"maxGrade": 6');
  });

  test('searches students across groups via search input', async ({ page }) => {
    await expect(page.locator('#groupButtons button', { hasText: '4B-PT' }).first()).toBeVisible();
    const search = page.locator('#ptStudentSearchInput');
    await expect(search).toBeVisible();
    await search.fill('Alice');

    const dropdown = page.locator('#ptSearchResultsDropdown');
    await expect(dropdown).toBeVisible();
    await expect(dropdown).toContainText('Alice');

    await page.locator('#ptStudentSearchClearBtn').click();
    await expect(search).toHaveValue('');
  });
});
