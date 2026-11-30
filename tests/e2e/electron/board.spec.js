'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('../fixtures/electron');

test.use({
  electronArgs: ['board']
});

test.describe('Board', () => {
  test('renders canvas, adds a group and a second page', async ({ page }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    await expect(page.locator('#constellation-board')).toBeVisible();
    await expect(page.locator('#con-title-input')).toBeVisible();
    await expect(page.locator('#con-page-indicator')).toContainText('1 / 1');

    const groups = page.locator('#constellation-board .con-group');
    const initialGroups = await groups.count();

    // Open Insert menu and add an empty group
    await page.locator('#con-tb-insert .con-tb-group-label').click();
    await page.locator('[data-bev-504]').click();
    await expect(groups).toHaveCount(initialGroups + 1);

    // Open Pages menu and add a second page
    await page.locator('#con-tb-pages .con-tb-group-label').click();
    await page.locator('[data-bev-531]').click();
    await expect(page.locator('#con-page-indicator')).toContainText('2 / 2');
  });

  test('sets title, adds a group, and saves board archive to user/mindmaps', async ({ page, portableRoot }) => {
    await expect(page.locator('#con-title-input')).toBeVisible();
    await page.locator('#con-title-input').fill('PW Board Session');

    const groups = page.locator('#constellation-board .con-group');
    const initialGroups = await groups.count();

    // Open Insert menu and add a group
    await page.locator('#con-tb-insert .con-tb-group-label').click();
    await page.locator('[data-bev-504]').click();
    await expect(groups).toHaveCount(initialGroups + 1);

    // Open File menu and click Save
    await page.locator('#con-tb-file .con-tb-group-label').click();
    await page.locator('[data-bev-484]').click();

    await expect(page.locator('#save-filename-overlay')).toHaveClass(/active/);
    await page.locator('#save-filename-input').fill('pw-board-session');
    await page.locator('[data-bev-745]').click();
    await expect(page.locator('#save-filename-overlay')).not.toHaveClass(/active/);

    const mindmapsDir = path.join(portableRoot, 'user', 'mindmaps');
    await expect.poll(() => {
      if (!fs.existsSync(mindmapsDir)) return [];
      return fs.readdirSync(mindmapsDir, { recursive: true }).map((entry) => String(entry));
    }).toEqual(expect.arrayContaining([expect.stringMatching(/pw-board-session/)]));
  });
});
