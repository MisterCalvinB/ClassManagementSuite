'use strict';

const { test, expect } = require('../fixtures/electron');

test.use({
  electronArgs: ['learningdb']
});

test.describe('Manage Database — Import Modal', () => {
  test('opens from File -> Import, reflects active database state, closes, and launches Document to Wordbank Wizard', async ({ page }) => {
    const isElectron = await page.evaluate(() => Boolean(window.electronApi && window.electronApi.isElectron));
    expect(isElectron).toBe(true);

    const modalBg = page.locator('#mdb-import-modal-bg');
    const mergeCard = page.locator('#mdb-imp-card-merge');
    const docWizardCard = page.locator('#mdb-imp-card-doc-wizard');
    const fullToolCard = page.locator('#mdb-imp-card-full-tool');
    const studioBtn = page.locator('#mdb-imp-open-studio');
    const contextText = page.locator('#mdb-import-context-text');

    // 1. Open Import Modal before any database type is selected
    await expect(modalBg).toHaveClass(/hidden/);
    await page.locator('#mdb-file-menu .nav-btn').click();
    await page.locator('[data-mdbev-1]').click();

    await expect(modalBg).not.toHaveClass(/hidden/);
    await expect(modalBg).toBeVisible();
    await expect(docWizardCard).toBeVisible();
    await expect(fullToolCard).toBeVisible();
    await expect(studioBtn).toBeVisible();
    await expect(mergeCard).toBeDisabled();
    await expect(contextText).not.toBeEmpty();

    // 2. Close via Cancel button
    await page.locator('#mdb-import-modal-cancel').click();
    await expect(modalBg).toHaveClass(/hidden/);

    // 3. Re-open and close via Close (X) button
    await page.locator('#mdb-file-menu .nav-btn').click();
    await page.locator('[data-mdbev-1]').click();
    await expect(modalBg).not.toHaveClass(/hidden/);
    await page.locator('#mdb-import-modal-close').click();
    await expect(modalBg).toHaveClass(/hidden/);

    // 4. Select a database type ("wordbanks") and verify modal updates context & enables Merge
    await page.locator('#type-wordbanks').click();
    await expect(page.locator('#type-content')).not.toHaveClass(/hidden/);

    await page.locator('#mdb-file-menu .nav-btn').click();
    await page.locator('[data-mdbev-1]').click();
    await expect(modalBg).not.toHaveClass(/hidden/);
    await expect(contextText).toContainText('wordbanks');
    await expect(mergeCard).toBeEnabled();

    // 5. Launch Document to Wordbank Wizard from the featured card
    await docWizardCard.click();
    await expect(modalBg).toHaveClass(/hidden/);
    await expect(page.locator('#dwb-dropzone')).toBeVisible();
  });
});
