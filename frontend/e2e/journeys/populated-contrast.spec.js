// Pages that only show some controls once there is data: the sweep opens them with empty accounts,
// so it never saw them. A pending request on Trader Requests (status pill, "Cancel request") and a
// feedback card on Admin Feedback (delete button) must keep readable colours in both themes.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { apiOk, openAs, readRun, settle } from '../helpers.js';

async function contrastProblems(page) {
  const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  return result.violations.flatMap((v) =>
    v.nodes.map((n) => {
      const d = n.any[0]?.data || {};
      return `${n.target.join(' ')} ${d.fgColor} on ${d.bgColor} = ${d.contrastRatio}`;
    }),
  );
}

test('a pending request on Trader Requests has readable colours (light, dark; en, ta; 390 and 1280)', async ({
  browser,
}) => {
  const run = readRun();
  const listing = await apiOk('POST', '/api/marketplace/listings', {
    token: run.owner.access_token,
    body: {
      crop_name: `E2E Contrast Beans ${run.runId}`,
      crop_type: 'Vegetable',
      quantity: 50,
      unit: 'kg',
      price_per_unit: 200,
      listing_type: 'crop',
    },
  });
  const order = await apiOk('POST', '/api/marketplace/orders', {
    token: run.trader.access_token,
    body: { listing_id: listing.id, requested_quantity: 5, proposed_price: 180 },
  });

  const problems = [];
  try {
    for (const lang of ['en', 'ta']) {
      for (const theme of ['light', 'dark']) {
        for (const width of [390, 1280]) {
          const { context, page } = await openAs(browser, {
            account: run.trader,
            lang,
            theme,
            width,
          });
          await page.goto('/trader/requests');
          await settle(page);
          await expect(page.locator('[data-tour="tr-req-card"]').first()).toBeVisible();
          for (const p of await contrastProblems(page))
            problems.push(`${lang} ${theme} ${width}: ${p}`);
          await context.close();
        }
      }
    }
  } finally {
    // A pending order would stop the teardown from deleting these accounts.
    await apiOk('PUT', `/api/marketplace/orders/${order.id}/status`, {
      token: run.trader.access_token,
      body: { status: 'Cancelled' },
    });
  }
  expect(problems).toEqual([]);
});

test('a feedback card on Admin Feedback has readable colours (light, dark)', async ({
  browser,
}) => {
  const run = readRun();
  await apiOk('POST', '/api/contact/submit-feedback', {
    token: run.trader.access_token,
    body: {
      type: 'feedback',
      subject: `E2E contrast ${run.runId}`,
      message: 'A card so the admin page has its buttons.',
    },
  });

  const problems = [];
  for (const theme of ['light', 'dark']) {
    const { context, page } = await openAs(browser, { account: run.admin, theme });
    await page.goto('/admin/feedback');
    await settle(page);
    await expect(page.getByText(`E2E contrast ${run.runId}`).first()).toBeVisible();
    for (const p of await contrastProblems(page)) problems.push(`${theme}: ${p}`);
    await context.close();
  }
  expect(problems).toEqual([]);
});

test('the farms table on Admin Farms can be scrolled by keyboard at phone width', async ({
  browser,
}) => {
  const run = readRun();
  const problems = [];
  for (const theme of ['light', 'dark']) {
    const { context, page } = await openAs(browser, { account: run.admin, theme, width: 390 });
    await page.goto('/admin/farms');
    await settle(page);
    await expect(page.getByText(`E2E Farm ${run.runId}`).first()).toBeVisible();
    const result = await new AxeBuilder({ page })
      .withRules(['scrollable-region-focusable'])
      .analyze();
    for (const v of result.violations)
      for (const n of v.nodes) problems.push(`${theme}: ${v.id} ${n.target.join(' ')}`);
    await context.close();
  }
  expect(problems).toEqual([]);
});
