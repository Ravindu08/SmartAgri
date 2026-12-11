// One person acts, the other's open page shows it without a reload. The
// Marketplace never polls its orders, and the trader pages and bells only poll
// once a minute while the socket is up, so these deadlines can only be met live.
import { test, expect } from '@playwright/test';
import { apiOk, openAs, readRun, settle } from '../helpers.js';

const LIVE = { timeout: 5_000 };

// Opens the page and waits until its socket has been accepted. Returns the
// server side of each connection, so a test can cut it.
async function goLive(page, url) {
  const sockets = [];
  let accepted = 0;
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    sockets.push({ ws, server });
    server.onMessage((message) => {
      if (String(message).includes('"ready"')) accepted += 1;
      ws.send(message);
    });
  });
  const ready = (n) => expect.poll(() => accepted, { timeout: 20_000 }).toBe(n);
  await page.goto(url);
  await settle(page);
  await ready(1);
  return { sockets, ready };
}

test('orders, notes and bell items appear on the other screen', async ({ browser }) => {
  const run = readRun();
  const seller = run.liveSeller;
  const buyer = run.liveBuyer;
  const name = `E2E Live Beans ${run.runId}`;
  const listing = await apiOk('POST', '/api/marketplace/listings', {
    token: seller.access_token,
    body: {
      crop_name: name,
      crop_type: 'Vegetable',
      quantity: 100,
      unit: 'kg',
      price_per_unit: 200,
      listing_type: 'crop',
    },
  });

  const owner = await openAs(browser, { account: seller });
  const live = await goLive(owner.page, '/marketplace');
  await owner.page.getByRole('button', { name: 'Incoming Orders', exact: true }).first().click();
  await expect(owner.page.getByText(name)).toHaveCount(0);

  // A new order appears.
  const order = await apiOk('POST', '/api/marketplace/orders', {
    token: buyer.access_token,
    body: { listing_id: listing.id, requested_quantity: 10, proposed_price: 180 },
  });
  await expect(owner.page.getByText(name).first()).toBeVisible(LIVE);

  // A note appears in the open dialog, and what is being typed stays.
  await owner.page.getByRole('button', { name: 'Negotiate / Note' }).click();
  const dialog = owner.page.getByRole('dialog');
  const draft = dialog.getByPlaceholder('Your note…');
  await draft.fill('Half written reply');
  const note = (message) =>
    apiOk('POST', `/api/marketplace/orders/${order.id}/negotiation`, {
      token: buyer.access_token,
      body: { message },
    });
  await note('Is Friday possible?');
  await expect(dialog.getByText('Is Friday possible?')).toBeVisible(LIVE);
  await expect(draft).toHaveValue('Half written reply');

  // The connection drops. A note sent meanwhile shows after the reconnect.
  const first = live.sockets[0];
  await first.server.close();
  await first.ws.close();
  await note('Sent while you were away');
  await live.ready(2);
  await expect(dialog.getByText('Sent while you were away')).toBeVisible(LIVE);
  await expect(draft).toHaveValue('Half written reply');

  // The buyer's pending orders and bell, while the seller answers.
  const trader = await openAs(browser, { account: buyer });
  await goLive(trader.page, '/trader/requests');
  await expect(trader.page.getByText(name).first()).toBeVisible();
  await apiOk('PUT', `/api/marketplace/orders/${order.id}/status`, {
    token: seller.access_token,
    body: { status: 'Rejected' },
  });
  await expect(trader.page.getByText(name)).toHaveCount(0, LIVE);
  await trader.page.getByRole('button', { name: /Notifications/ }).click();
  await expect(trader.page.getByText(new RegExp(`Rejected.*${name}`)).first()).toBeVisible(LIVE);

  expect(owner.errors, 'seller console errors').toEqual([]);
  expect(trader.errors, 'buyer console errors').toEqual([]);
  await owner.context.close();
  await trader.context.close();
});
