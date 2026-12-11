// The sign-in survives a reload and two tabs opening together, scripts can read no
// token, and signing out ends the refresh cookie on the server.
import { test, expect } from '@playwright/test';
import { API_URL, api, openAs, readRun, settle } from '../helpers.js';

test('session: reload, two tabs, nothing readable by scripts, sign-out', async ({ browser }) => {
  const run = readRun();
  const { context, page, errors } = await openAs(browser, { account: run.owner });

  await page.goto('/landowner/dashboard');
  await settle(page);
  await expect(page).toHaveURL(/\/landowner\/dashboard/);

  // A reload loses the in-memory access token; the cookie brings it back before the
  // page asks for anything, so no request goes out without a token and gets a 401.
  const unauthorised = [];
  page.on('response', (res) => {
    if (res.status() === 401) unauthorised.push(res.url());
  });
  await page.reload();
  await settle(page);
  await expect(page).toHaveURL(/\/landowner\/dashboard/);
  expect(unauthorised, 'requests refused after a reload').toEqual([]);

  // A script on the page finds no token anywhere it can look.
  const visible = await page.evaluate(() => ({
    keys: Object.keys(localStorage),
    cookie: document.cookie,
    session: Object.keys(sessionStorage),
  }));
  expect(visible.keys.filter((k) => /token|refresh/i.test(k))).toEqual([]);
  expect(visible.cookie).not.toContain('smartagri_rt');
  expect(visible.session).toEqual([]);

  // Two tabs opened at the same moment both refresh with the same cookie: neither
  // is signed out, and neither counts as a stolen token.
  const [a, b] = [await context.newPage(), await context.newPage()];
  await Promise.all([a.goto('/landowner/dashboard'), b.goto('/landowner/dashboard')]);
  await Promise.all([settle(a), settle(b)]);
  await expect(a).toHaveURL(/\/landowner\/dashboard/);
  await expect(b).toHaveURL(/\/landowner\/dashboard/);
  await a.close();
  await b.close();

  // Sign out through the page: the refresh cookie must stop working server-side.
  const cookie = (await context.cookies()).find((c) => c.name === 'smartagri_rt');
  expect(cookie, 'the browser holds the refresh cookie').toBeTruthy();
  await page.getByRole('region').getByRole('button', { name: /E2E/ }).click();
  await page.getByRole('button', { name: /Log Out$/ }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect
    .poll(async () => {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { Cookie: `smartagri_rt=${cookie.value}`, 'X-Requested-With': 'smartagri' },
      });
      return res.status;
    })
    .toBe(401);

  // Reloading after sign-out stays signed out.
  await page.goto('/landowner/dashboard');
  await expect(page).toHaveURL(/\/login/);
  expect(await api('GET', '/health')).toMatchObject({ status: 200 });

  expect(
    errors.filter((e) => !/401/.test(e)),
    'console errors',
  ).toEqual([]);
  await context.close();
});
