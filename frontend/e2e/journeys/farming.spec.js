// Land owner: adds a farm, records a crop on it, then starts tracking its
// cultivation and sees the task plan. Uses its own account.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { openAs, readRun, settle } from '../helpers.js';

const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

test('land owner goes from a new farm to a tracked cultivation', async ({ browser }) => {
  const run = readRun();
  const { context, page, errors } = await openAs(browser, { account: run.grower });
  const farm = `E2E Grow Farm ${run.runId}`;
  const choose = async (field, option) => {
    await page.getByRole('button', { name: field, exact: typeof field === 'string' }).click();
    await page.getByRole('option', { name: option }).first().click();
  };

  await page.goto('/landowner/farms/add');
  await settle(page);
  await page.getByRole('textbox', { name: /^Farm Name/ }).fill(farm);
  await choose(/^District/, 'Kandy');
  await page.getByRole('textbox', { name: /^Location/ }).fill('Peradeniya');
  await page.getByRole('spinbutton', { name: /^Farm Size/ }).fill('1.5');
  await choose(/^Soil Type/, 'Alluvial');
  await page.getByRole('button', { name: 'Save Farm' }).click();
  await expect(page).not.toHaveURL(/\/farms\/add/);

  await page.goto('/landowner/crops/add');
  await settle(page);
  await choose('Farm', new RegExp(farm));
  await page.getByRole('textbox', { name: /^Crop Name/ }).fill('Tomato');
  await page.getByRole('textbox', { name: /^Crop Type/ }).fill('Vegetable');
  await page.getByRole('textbox', { name: /^Crop Category/ }).fill('Vegetable');
  await page.getByLabel(/^Planting Date/).fill(inDays(0));
  await page.getByLabel(/^Expected Harvest Date/).fill(inDays(90));
  await page.getByRole('button', { name: 'Save crop' }).click();
  await expect(page).not.toHaveURL(/\/crops\/add/);

  await page.goto('/landowner/cultivations');
  await settle(page);
  await page.getByRole('button', { name: /Start Tracking/ }).click();
  const started = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/cultivation'),
  );
  await page.getByRole('button', { name: /Start New Cultivation/ }).click();
  const response = await started;
  expect(response.status()).toBeLessThan(300);
  const session = await response.json();
  expect(Object.keys(session.tasks).length, 'a task plan').toBeGreaterThan(0);

  // The saved session is there after a fresh load, with its tracking button.
  await page.goto('/landowner/cultivations');
  await settle(page);
  await expect(page.getByRole('button', { name: /Open Tracking/ })).toBeVisible();

  // The task plan as a PDF, built in the browser (jsPDF loads as its own chunk).
  const pdf = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /Export PDF/ })
    .first()
    .click();
  const pdfFile = await pdf;
  expect(pdfFile.suggestedFilename()).toMatch(/^cultivation-.*\.pdf$/);
  expect((await readFile(await pdfFile.path())).subarray(0, 5).toString()).toBe('%PDF-');

  expect(errors, 'console errors').toEqual([]);
  await context.close();
});
