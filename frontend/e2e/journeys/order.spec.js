// Land owner and trader finish one order together, each in their own browser:
// list a crop with a photo, request it at a lower price, write a note, counter, accept the counter,
// pay, deliver, confirm receipt and rate the seller.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { PNG, apiOk, openAs, readRun, settle, toast } from '../helpers.js';

async function tab(page, name) {
  await page.getByRole('button', { name, exact: true }).first().click();
}

// The innermost element that holds both the text and the button.
function cardWith(page, text, button) {
  return page
    .locator('div')
    .filter({ hasText: text })
    .filter({ has: page.getByRole('button', { name: button }) })
    .last();
}

test('land owner sells a crop to a trader, from listing to rating', async ({ browser }) => {
  const run = readRun();
  const name = `E2E Tomatoes ${run.runId}`;
  const owner = await openAs(browser, { account: run.owner });
  const trader = await openAs(browser, { account: run.trader });

  // 1. Land owner publishes a listing with a photo.
  await owner.page.goto('/marketplace');
  await settle(owner.page);
  await owner.page.getByPlaceholder('e.g. Fresh Tomatoes').fill(name);
  await owner.page.getByPlaceholder('500').fill('100');
  await owner.page.getByPlaceholder('350').fill('200');
  await owner.page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: 'crop.png', mimeType: 'image/png', buffer: PNG });
  await expect(owner.page.getByAltText('preview')).toBeVisible();
  await owner.page.getByRole('button', { name: 'Publish Listing' }).click();
  await toast(owner.page, `"${name}" `);

  const mine = await apiOk('GET', '/api/marketplace/listings/me', {
    token: run.owner.access_token,
  });
  const listing = mine.find((l) => l.crop_name === name);
  expect(listing, 'listing saved').toBeTruthy();
  expect(listing.image, 'photo stored as a file, not base64').toMatch(/^\/uploads\//);

  // 2. Trader finds it and sends a request at a lower price.
  await trader.page.goto('/marketplace');
  await settle(trader.page);
  await trader.page.getByPlaceholder('Search by name…').first().fill(name);
  await cardWith(trader.page, name, 'Send Purchase Request')
    .getByRole('button', { name: 'Send Purchase Request' })
    .click();
  const dialog = trader.page.getByRole('dialog');
  await dialog.locator('input[type="number"]').nth(0).fill('10');
  await dialog.locator('input[type="number"]').nth(1).fill('180');
  await dialog.getByRole('button', { name: 'Send Request' }).click();
  await toast(trader.page, 'sent!');

  // 3. Trader writes a note on the order.
  await tab(trader.page, 'My Orders');
  const traderOrder = () =>
    trader.page
      .locator('div')
      .filter({ hasText: name })
      .filter({ has: trader.page.getByRole('button', { name: /Negotiate|View notes/ }) })
      .last();
  await traderOrder().getByRole('button', { name: 'Negotiate / Note' }).click();
  const notes = trader.page.getByRole('dialog');
  await notes.getByPlaceholder('Your note…').fill('Can you deliver on Friday?');
  await notes.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(notes.getByText('Can you deliver on Friday?')).toBeVisible();
  await trader.page.keyboard.press('Escape');

  // 4. Land owner sees the note and offers another price; they cannot accept their own offer.
  await owner.page.reload();
  await settle(owner.page);
  await tab(owner.page, 'Incoming Orders');
  const ownerOrder = () =>
    owner.page
      .locator('div')
      .filter({ hasText: name })
      .filter({ has: owner.page.getByRole('button', { name: /Negotiate|View notes/ }) })
      .last();
  await ownerOrder().getByRole('button', { name: 'Negotiate / Note' }).click();
  const reply = owner.page.getByRole('dialog');
  await reply.getByPlaceholder('Your note…').fill('Friday is fine at 190.');
  await reply.getByPlaceholder('Counter price (optional)').fill('190');
  await reply.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(reply.getByText('Friday is fine at 190.')).toBeVisible();
  await owner.page.keyboard.press('Escape');
  await expect(ownerOrder().getByText('Waiting for the buyer')).toBeVisible();
  await expect(ownerOrder().getByRole('button', { name: 'Accept', exact: true })).toHaveCount(0);

  // The trader accepts the offer on the pending-orders page, which confirms the order.
  await trader.page.goto('/trader/requests');
  await settle(trader.page);
  await trader.page.getByRole('button', { name: /Accept offer/ }).click();
  await expect(trader.page.getByText(name)).toHaveCount(0);
  await trader.page.goto('/marketplace');
  await settle(trader.page);

  // 5. Trader pays (the simulated payment).
  await trader.page.reload();
  await settle(trader.page);
  await tab(trader.page, 'My Orders');
  await traderOrder()
    .getByRole('button', { name: /Pay Now/ })
    .click();
  await trader.page.getByPlaceholder('Cardholder Name').fill('E2E Trader');
  await trader.page.getByPlaceholder('Card Number').fill('4242424242424242');
  await trader.page.getByPlaceholder('Expiry (MM/YY)').fill('12/30');
  await trader.page.getByPlaceholder('CVV').fill('123');
  await trader.page.getByRole('button', { name: /^Pay Rs\./ }).click();
  await expect(traderOrder().getByText('✓ Paid')).toBeVisible({ timeout: 20_000 });

  // 6. Land owner marks it delivered.
  await owner.page.reload();
  await settle(owner.page);
  await tab(owner.page, 'Incoming Orders');
  await ownerOrder()
    .getByRole('button', { name: /Mark as/ })
    .click();

  // 7. Trader confirms receipt and rates the seller.
  await trader.page.reload();
  await settle(trader.page);
  await tab(trader.page, 'My Orders');
  await traderOrder().getByRole('button', { name: 'Confirm Receipt' }).click();
  await tab(trader.page, 'History');
  await trader.page
    .getByRole('button', { name: /Rate Seller/ })
    .first()
    .click();
  await trader.page.getByRole('button', { name: '5 / 5' }).click();
  await trader.page.getByRole('button', { name: 'Submit Rating' }).click();
  await expect(trader.page.getByText('Rated').first()).toBeVisible();

  // The server agrees: one completed, paid and rated order.
  const orders = await apiOk('GET', '/api/marketplace/history', { token: run.trader.access_token });
  const order = orders.find((o) => o.listing_name === name);
  expect(order?.status).toBe('Completed');
  expect(order?.agreed_price ?? order?.proposed_price).toBe(190);
  const rating = await apiOk('GET', `/api/ratings/orders/${order.id}`, {
    token: run.trader.access_token,
  });
  expect(rating?.score).toBe(5);

  // The receipt is a PDF built in the browser; an enforced content security policy must not stop it.
  const receipt = trader.page.waitForEvent('download');
  await trader.page
    .getByRole('button', { name: /Download Receipt/ })
    .first()
    .click();
  const receiptFile = await receipt;
  expect(receiptFile.suggestedFilename()).toMatch(/^receipt-.*\.pdf$/);
  expect((await readFile(await receiptFile.path())).subarray(0, 5).toString()).toBe('%PDF-');

  expect(owner.errors, 'land owner console errors').toEqual([]);
  expect(trader.errors, 'trader console errors').toEqual([]);
  await owner.context.close();
  await trader.context.close();
});
