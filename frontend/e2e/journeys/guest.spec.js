// Guest: home, language and theme switching (state must survive the switch),
// the marketplace filters, then signing in through the real login form.
import { test, expect } from '@playwright/test';
import { openAs, readRun, settle } from '../helpers.js';

test('guest: language switch keeps the theme and typed filters, then signs in', async ({ browser }) => {
  const run = readRun();
  const { context, page, errors } = await openAs(browser);

  await page.goto('/');
  await settle(page);
  await expect(page.locator('h1').first()).toBeVisible();

  // Dark theme, then Sinhala: the theme must stay dark.
  await page.getByRole('button', { name: 'Switch to dark mode' }).first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'සිං', exact: true }).first().click();
  // <html lang> is not updated yet (audit X-8), so read the active button.
  await expect(page.locator('.snav__lang button.on').first()).toHaveText('සිං');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Marketplace in Tamil: the typed search must survive switching to English.
  await page.getByRole('button', { name: 'தமி', exact: true }).first().click();
  await page.goto('/marketplace');
  await settle(page);
  const search = page.getByPlaceholder('பெயரால் தேடுங்கள்…').first();
  await search.fill('Tomato');
  await page.getByRole('button', { name: 'EN', exact: true }).first().click();
  await expect(page.getByPlaceholder('Search by name…').first()).toHaveValue('Tomato');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Sign in through the form as the land owner.
  await page.goto('/login');
  await settle(page);
  await page.locator('input[name="email"]').fill(run.owner.email);
  await page.locator('input[type="password"]').fill(run.owner.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/landowner\/dashboard/);
  await settle(page);

  expect(errors, 'console errors').toEqual([]);
  await context.close();
});
