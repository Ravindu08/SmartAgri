// Dual-role user: signs in, picks a role on the chooser, switches role from the
// sidebar, and cannot order their own listing when browsing as a buyer.
import { test, expect } from '@playwright/test';
import { apiOk, openAs, readRun, settle } from '../helpers.js';

test('dual-role user chooses a role and switches between them', async ({ browser }) => {
  const run = readRun();
  const { context, page, errors } = await openAs(browser);
  const name = `E2E Dual Beans ${run.runId}`;
  const other = `E2E Dual Peas ${run.runId}`;
  const listing = {
    crop_type: 'Vegetable',
    quantity: 20,
    unit: 'kg',
    price_per_unit: 150,
    listing_type: 'crop',
  };
  await apiOk('POST', '/api/marketplace/listings', {
    token: run.dual.access_token,
    body: { ...listing, crop_name: name },
  });
  // Someone else's listing with the same search words: it must show, so an
  // empty grid can't pass the check below.
  await apiOk('POST', '/api/marketplace/listings', {
    token: run.owner.access_token,
    body: { ...listing, crop_name: other },
  });

  await page.goto('/login');
  await settle(page);
  await page.locator('input[name="email"]').fill(run.dual.email);
  await page.locator('input[type="password"]').fill(run.dual.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/role-select/);

  await page.locator('.role-card', { hasText: 'Trader' }).click();
  await expect(page).toHaveURL(/\/trader\/dashboard/);
  await settle(page);

  // As a trader the user's own crop listing shows without an order button;
  // someone else's has one.
  await page.goto('/marketplace');
  await settle(page);
  await page.getByPlaceholder('Search by name…').first().fill('E2E Dual');
  const card = (text) => page.locator('.mkt-card', { hasText: text });
  await expect(card(other).getByRole('button', { name: 'Send Purchase Request' })).toBeVisible();
  await expect(card(name)).toBeVisible();
  await expect(card(name).getByRole('button', { name: 'Send Purchase Request' })).toHaveCount(0);

  await page.goto('/trader/dashboard');
  await settle(page);
  await page
    .getByRole('button', { name: /Switch to Land Owner/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/landowner\/dashboard/);
  await settle(page);
  await page
    .getByRole('button', { name: /Switch to Trader/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/trader\/dashboard/);

  expect(errors, 'console errors').toEqual([]);
  await context.close();
});
