// Admin: dashboard, find a user, suspend them (their sign-in is refused), then
// lift the suspension.
import { test, expect } from '@playwright/test';
import { api, openAs, readRun, settle, signInCookie } from '../helpers.js';

test('admin suspends and restores a user', async ({ browser }) => {
  const run = readRun();
  const { context, page, errors } = await openAs(browser, { account: run.admin });

  await page.goto('/admin/dashboard');
  await settle(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/admin/jobs');
  await settle(page);
  await expect(page.locator('.adm-jobs tbody tr')).toHaveCount(7);

  await page.goto('/admin/users');
  await settle(page);
  await page.getByPlaceholder('Search name or email…').fill(run.spare.email);
  const row = page.locator('tr', { hasText: run.spare.email });
  await expect(row).toHaveCount(1);

  // Signed in before the suspension, so there is an existing session to refuse.
  const spare = await signInCookie(run.spare);
  await row.getByRole('button', { name: 'Suspend', exact: true }).click();
  await expect(row.getByText('Suspended', { exact: true })).toBeVisible();
  // A suspended user's existing session is refused too.
  const blocked = await api('GET', '/auth/me', { token: spare.access_token });
  expect(blocked.status, 'suspended user is refused').toBeGreaterThanOrEqual(400);

  await row.getByRole('button', { name: 'Unsuspend', exact: true }).click();
  await expect(row.getByText('Active', { exact: true })).toBeVisible();
  const back = await api('GET', '/auth/me', { token: spare.access_token });
  expect(back.status, 'restored user is let in').toBe(200);

  expect(errors, 'console errors').toEqual([]);
  await context.close();
});
