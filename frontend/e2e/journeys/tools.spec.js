// Guest: gets a crop recommendation from the public tool, with no account.
import { test, expect } from '@playwright/test';
import { openAs, settle } from '../helpers.js';

test('guest: fills the three steps and gets a crop recommendation', async ({ browser }) => {
  const { context, page, errors } = await openAs(browser);

  await page.goto('/crop-recommendation');
  await settle(page);

  await page.getByRole('button', { name: 'Select district' }).click();
  // Kandy lies in more than one zone, so the zone is picked too.
  await page.getByRole('option', { name: 'Kandy', exact: true }).click();
  await page.getByRole('button', { name: /^Select zone/ }).click();
  await page.getByRole('option').nth(1).click();

  await page.getByRole('button', { name: /^Select soil/ }).click();
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: 'Rainfed', exact: true }).click();
  await page.getByRole('button', { name: 'Maha', exact: true }).click();

  await page.getByRole('button', { name: 'Use typical values' }).click();
  const answer = page.waitForResponse((r) => r.url().includes('/predict/full'));
  await page.getByRole('button', { name: 'Get my crop recommendation' }).click();
  const response = await answer;
  expect(response.status()).toBe(200);
  const crop = (await response.json()).data.recommended_crop;
  await expect(page.getByRole('complementary').getByText(crop).first()).toBeVisible();

  expect(errors, 'console errors').toEqual([]);
  await context.close();
});
