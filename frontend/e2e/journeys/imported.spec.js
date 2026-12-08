// An imported account: signing in with the shared password leads only to the
// password change; Help stays open; afterwards the app opens.
import { test, expect } from '@playwright/test';
import { openAs, readRun, settle } from '../helpers.js';

test('imported account chooses its own password first', async ({ browser }) => {
  const run = readRun();
  const { context, page, errors } = await openAs(browser);
  const next = `${run.imported.password}-own`;

  await page.goto('/login');
  await settle(page);
  await page.locator('input[name="email"]').fill(run.imported.email);
  await page.locator('input[type="password"]').fill(run.imported.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/change-password$/);

  await page.goto('/landowner/dashboard');
  await expect(page).toHaveURL(/\/change-password$/);
  await page.goto('/help');
  await settle(page);
  await expect(page).toHaveURL(/\/help$/);

  await page.goto('/change-password');
  await settle(page);
  await page.locator('input[name="current"]').fill(run.imported.password);
  await page.locator('input[name="password"]').fill(next);
  await page.locator('input[name="confirm"]').fill(next);
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page).toHaveURL(/\/landowner\/dashboard/);
  await settle(page);
  await expect(page.locator('h1').first()).toBeVisible();

  expect(errors, 'console errors').toEqual([]);
  await context.close();
});
