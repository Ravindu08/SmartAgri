// Admin: a land owner's feedback arrives, is answered and removed; then every
// CSV export downloads with a header row.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { openAs, readRun, settle } from '../helpers.js';

async function download(page, button, column) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  const content = await readFile(await file.path(), 'utf8');
  expect(content.split('\n')[0], `${button} header row`).toContain(column);
}

test("admin answers a land owner's feedback and exports the data", async ({ browser }) => {
  const run = readRun();
  const subject = `E2E question ${run.runId}`;

  const sender = await openAs(browser, { account: run.grower });
  await sender.page.goto('/landowner/dashboard');
  await settle(sender.page);
  await sender.page.getByRole('button', { name: /Send Feedback/ }).click();
  await sender.page.getByRole('textbox', { name: 'Subject' }).fill(subject);
  await sender.page.getByRole('textbox', { name: 'Message' }).fill('When should I plant paddy?');
  const sent = sender.page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().includes('feedback'),
  );
  await sender.page.getByRole('button', { name: 'Send', exact: true }).click();
  expect((await sent).status()).toBeLessThan(300);
  expect(sender.errors, 'console errors').toEqual([]);
  await sender.context.close();

  const { context, page, errors } = await openAs(browser, { account: run.admin });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/admin/feedback');
  await settle(page);
  const reply = page.getByRole('button', { name: 'Reply & Resolve' });
  const item = page.locator('div').filter({ hasText: subject }).filter({ has: reply }).last();
  await item.getByRole('button', { name: 'Reply & Resolve' }).click();
  await page.getByPlaceholder('Type your reply…').fill('Sow at the start of Maha.');
  // The reload of the Open list is made slow, so it arrives after the Resolved one.
  // It must not replace what is on screen.
  const openList = /\/feedback\?feedback_status=open/;
  await page.route(openList, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.continue();
  });
  const late = page.waitForResponse(openList);
  await page.getByRole('button', { name: 'Send & Resolve' }).click();

  await page.getByRole('button', { name: /^Resolved/ }).click();
  await (await late).finished();
  await page.waitForTimeout(500);
  await expect(page.getByText('Sow at the start of Maha.')).toBeVisible();
  await page.unroute(openList);
  const remove = page.getByRole('button', { name: 'Delete', exact: true });
  const done = page.locator('div').filter({ hasText: subject }).filter({ has: remove }).last();
  await done.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText(subject)).toHaveCount(0);

  await page.goto('/admin/reports');
  await settle(page);
  await download(page, /Stats CSV/, 'Metric');
  await download(page, /Activity CSV/, 'action');
  await download(page, /Farm Data CSV/, 'farm_name');
  await download(page, /Orders CSV/, 'listing_name');
  await download(page, /Harvest CSV/, 'farm_name');
  await page.goto('/admin/users');
  await settle(page);
  await download(page, /Export CSV/, 'email');

  expect(errors, 'console errors').toEqual([]);
  await context.close();
});
