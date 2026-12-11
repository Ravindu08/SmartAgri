// "Delete my account": refused while an order is open; otherwise the user stays signed
// in with a banner for 7 days and can take it back.
import { test, expect } from '@playwright/test';
import { apiOk, openAs, readRun, settle, signInCookie, toast } from '../helpers.js';

async function askToDelete(page) {
  await page.goto('/trader/settings');
  await settle(page);
  await page.getByRole('button', { name: /Account$/ }).click();
  await page.getByRole('button', { name: 'Delete My Account' }).click();
  await page.getByRole('textbox', { name: 'Type delete to confirm' }).fill('delete');
  await page.getByRole('button', { name: 'Delete Account', exact: true }).click();
}

test('deletion waits 7 days behind a banner that can cancel it', async ({ browser }) => {
  const run = readRun();
  const { page, errors } = await openAs(browser, { account: run.leaving, activeRole: 'Trader' });
  const banner = page.locator('.deletion-banner');

  // The server's refusal for an open order is shown in words, not as its code.
  await page.route('**/auth/me', (route) =>
    route.request().method() === 'DELETE'
      ? route.fulfill({ status: 409, json: { detail: 'OPEN_ORDERS' } })
      : route.fallback(),
  );
  await askToDelete(page);
  await toast(page, 'Complete or cancel every order');
  await page.unroute('**/auth/me');
  errors.length = 0; // the browser logs the refused request

  await askToDelete(page);
  await expect(banner).toContainText('will be deleted on or after');
  await page.goto('/marketplace');
  await expect(banner).toBeVisible();

  await banner.getByRole('button', { name: 'Keep my account' }).click();
  await expect(banner).toHaveCount(0);
  const me = await apiOk('GET', '/auth/me', {
    token: (await signInCookie(run.leaving)).access_token,
  });
  expect(me.deletion_scheduled_for).toBeNull();
  expect(errors).toEqual([]);
});
