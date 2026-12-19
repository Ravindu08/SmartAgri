// Audit phase 5 (M1, M2, M10): a failed load on an admin page says so and offers a
// retry instead of looking empty; a destructive click asks in the page, not in a
// browser dialog; names and errors are in the page's language.
import { test, expect } from '@playwright/test';
import { openAs, readRun, settle } from '../helpers.js';

// page, the API path that feeds it, and what is on the page once it has loaded
const PAGES = [
  ['users', '/admin/users', '**/api/admin/users?*'],
  ['marketplace', '/admin/marketplace', '**/api/admin/marketplace/listings'],
  ['farms', '/admin/farms', '**/api/admin/farms'],
  ['activity', '/admin/activity', '**/api/admin/activity?limit=200'],
  ['reports', '/admin/reports', '**/api/admin/reports'],
  ['harvest forecast', '/admin/harvest-forecast', '**/api/admin/harvest-forecast*'],
  ['dashboard', '/admin/dashboard', '**/api/admin/reports'],
  ['jobs', '/admin/jobs', '**/api/admin/jobs'],
  ['feedback', '/admin/feedback', '**/api/admin/feedback*'],
];

for (const [name, path, api] of PAGES) {
  test(`admin ${name}: a failed load is shown, and Try again recovers`, async ({ browser }) => {
    const { context, page } = await openAs(browser, { account: readRun().admin });
    let failing = true;
    await page.route(api, (route) =>
      failing
        ? route.fulfill({ status: 500, json: { detail: 'Internal Server Error' } })
        : route.continue(),
    );
    await page.goto(path);
    await settle(page);

    const alert = page.getByRole('alert').filter({ hasText: /./ });
    await expect(alert, 'the failure is announced').toBeVisible();
    await expect(page.getByText('No users found')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();

    failing = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /./ })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await context.close();
  });
}

test('admin users: Delete asks in the page, and Go back keeps the user', async ({ browser }) => {
  const run = readRun();
  const { context, page } = await openAs(browser, { account: run.admin });
  const native = [];
  page.on('dialog', async (d) => {
    native.push(d.message());
    await d.dismiss();
  });

  await page.goto('/admin/users');
  await settle(page);
  await page.getByPlaceholder('Search name or email…').fill(run.spare.email);
  const row = page.locator('tr', { hasText: run.spare.email });
  await expect(row).toHaveCount(1);
  await row.getByRole('button', { name: 'Delete', exact: true }).click();

  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/cannot be undone/i);
  expect(native, 'no browser dialog').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(1);
  await context.close();
});

const DELETED_LISTING = {
  id: '11111111-1111-4111-8111-111111111111',
  crop_name: 'Rice',
  crop_type: 'Grain',
  owner_id: 1,
  owner_name: 'Deleted user',
  quantity: 5,
  unit: 'kg',
  price_per_unit: 100,
  status: 'Active',
  created_at: '2026-12-01T00:00:00Z',
};

for (const [lang, english] of [
  ['si', 'Deleted user'],
  ['ta', 'Deleted user'],
]) {
  test(`admin marketplace (${lang}): a removed account and a failed action are not in English`, async ({
    browser,
  }) => {
    const { context, page } = await openAs(browser, { account: readRun().admin, lang });
    await page.route('**/api/admin/marketplace/listings', (r) =>
      r.fulfill({ json: [DELETED_LISTING] }),
    );
    await page.route('**/api/admin/marketplace/orders', (r) => r.fulfill({ json: [] }));
    await page.route('**/api/admin/marketplace/listings/*/archive', (r) =>
      r.fulfill({ status: 500, json: { detail: 'Internal Server Error' } }),
    );
    await page.goto('/admin/marketplace');
    await settle(page);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody')).not.toContainText(english);

    await page.locator('tbody tr').getByRole('button').first().click();
    await page.getByRole('alertdialog').getByRole('button').last().click();
    const toast = page.locator('.toast');
    await expect(toast).toBeVisible();
    await expect(toast).not.toContainText(/error|internal server/i);
    await context.close();
  });
}
