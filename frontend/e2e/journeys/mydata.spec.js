// "Download my data": the button on Settings > Account saves one JSON file that holds
// the signed-in user's own details and nothing secret.
import { test, expect } from '@playwright/test';
import { openAs, readRun, settle } from '../helpers.js';
import { readFileSync } from 'node:fs';

test('download my data saves the signed-in user file', async ({ browser }) => {
  const run = readRun();
  const { page, errors } = await openAs(browser, { account: run.owner });

  await page.goto('/landowner/settings');
  await settle(page);
  await page.getByRole('button', { name: /Account$/ }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download my data' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('smartagri-my-data.json');

  const text = readFileSync(await download.path(), 'utf8');
  const data = JSON.parse(text);
  expect(data.profile.email.toLowerCase()).toBe(run.owner.email.toLowerCase());
  expect(Object.keys(data)).toEqual(expect.arrayContaining(['farms', 'orders', 'listings']));
  expect(text).not.toMatch(/hashed_password|\$argon2|\$pbkdf2/);
  expect(errors).toEqual([]);
});
