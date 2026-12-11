// The chosen language is saved on the account (e-mails are written in it), and a
// browser where nobody has chosen one follows the account instead of resetting it.
import { test, expect } from '@playwright/test';
import {
  apiOk,
  blockNoise,
  openAs,
  readRun,
  settle,
  watchErrors,
  signInThroughForm,
} from '../helpers.js';

test('the language is saved on the account and followed on a new browser', async ({ browser }) => {
  const { speaker } = readRun();
  const savedLanguage = async () =>
    (await apiOk('GET', '/auth/me', { token: speaker.access_token })).language;

  const first = await openAs(browser, { account: speaker });
  await first.page.goto('/trader/settings');
  await settle(first.page);
  await first.page.getByRole('button', { name: 'Language: English' }).click();
  await first.page.getByRole('option', { name: 'සිංහල' }).click();
  await expect.poll(savedLanguage).toBe('si');
  expect(first.errors).toEqual([]);
  await first.context.close();

  const context = await browser.newContext(); // nothing stored at all
  await blockNoise(context);
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await signInThroughForm(page, speaker.email, speaker.password);
  await expect(page).toHaveURL(/\/trader\/dashboard/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'si');
  await settle(page);
  expect(await savedLanguage()).toBe('si');
  expect(errors).toEqual([]);
  await context.close();
});
