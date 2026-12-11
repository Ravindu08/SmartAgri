// One test per image in ../screenshots (the files README.md and SCREENSHOTS.md show).
// Data comes from screenshots.setup.js; run through ../screenshots.config.js.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { openAs, settle } from './helpers.js';
import { SHOTS_FILE } from './screenshots.setup.js';

const OUT =
  process.env.SHOT_OUT ||
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../../screenshots');
const SIZE = { width: 1440, height: 810 };

const button = (page, name, exact = true) => page.getByRole('button', { name, exact }).first();
const click = (name, exact) => (page) => button(page, name, exact).click();
const steps =
  (...list) =>
  async (page) => {
    for (const step of list) {
      await step(page);
      await page.waitForTimeout(600);
    }
  };
const scrollTo = (selector) => (page) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90));
const scrollText = (text) => (page) =>
  page
    .getByText(text)
    .first()
    .evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120));

const centre = (text) => (page) =>
  page
    .getByText(text)
    .first()
    .evaluate((el) => el.scrollIntoView({ block: 'center' }));

async function recommend(page) {
  await button(page, 'Select district', false).click();
  await page.getByRole('option', { name: 'Kandy', exact: true }).click();
  await page.getByRole('button', { name: /^Select zone/ }).click();
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: /^Select soil/ }).click();
  await page.getByRole('option').nth(1).click();
  await button(page, 'Rainfed').click();
  await button(page, 'Maha').click();
  await button(page, 'Use typical values').click();
  const answer = page.waitForResponse((r) => r.url().includes('/predict/full'));
  await button(page, 'Get my crop recommendation').click();
  await answer;
  await page.waitForTimeout(800);
  await scrollTo('aside')(page);
}

const openCrop = (page) => page.locator('.cg2-crop', { hasText: 'Tomato' }).first().click();

async function yieldResult(page) {
  await page
    .getByRole('button', { name: /Tomato/ })
    .first()
    .click();
  await page.getByRole('spinbutton').first().fill('2');
  const costs = page.locator('.yp2-cost input, [class*="yp2"] input[type="number"]');
  const values = ['2', '', '', '45000', '60000', '35000', '80000', '25000', '15000', '10000'];
  const count = await costs.count();
  for (let i = 3; i < Math.min(count, values.length); i += 1) await costs.nth(i).fill(values[i]);
  await scrollText(/^2\. /)(page);
}

const settingsTab = (name) => async (page) => {
  await button(page, new RegExp(`${name}$`), false).click();
};

// name, account (guest when left out), address, and what to do before the picture.
const SHOTS = [
  ['home', null, '/'],
  ['home-sinhala', null, '/', { lang: 'si' }],
  ['home-tamil', null, '/', { lang: 'ta' }],
  ['about', null, '/about'],
  ['contact', null, '/contact'],
  ['privacy', null, '/privacy', { theme: 'light' }],
  ['public-help', null, '/help', { theme: 'light' }],
  ['crop-recommendation', null, '/crop-recommendation', { act: recommend }],
  ['crop-recommendation-light', null, '/crop-recommendation', { theme: 'light' }],
  ['crop-guidance', null, '/crop-guidance'],
  ['crop-guidance-detail', null, '/crop-guidance', { act: openCrop }],
  ['yield-price', null, '/yield-price'],
  ['yield-price-result', null, '/yield-price', { act: yieldResult }],
  ['weather', null, '/wx', { act: steps(click('Kandy'), scrollText('Choose your district')) }],
  ['need-help-tour', null, '/marketplace', { theme: 'light', act: click(/help/i, false) }],
  ['login-dark', null, '/login'],
  ['login-light', null, '/login', { theme: 'light' }],
  ['register-light', null, '/register', { theme: 'light' }],
  ['forgot-password-light', null, '/forgot-password', { theme: 'light' }],
  ['marketplace-guest-light', null, '/marketplace', { theme: 'light', act: scrollTo('.mkt-card') }],

  ['role-select', 'dual', '/role-select'],
  ['landowner-dashboard', 'owner', '/landowner/dashboard'],
  [
    'landowner-dashboard-cultivations',
    'owner',
    '/landowner/dashboard',
    { act: (page) => page.mouse.wheel(0, 640) },
  ],
  ['my-farms', 'owner', '/landowner/farms'],
  ['landowner-farm-details', 'owner', '/landowner/farms/:farm'],
  ['landowner-add-farm', 'owner', '/landowner/farms/add'],
  ['landowner-crops', 'owner', '/landowner/crops'],
  ['landowner-crop-details', 'owner', '/landowner/crops/:crop'],
  ['landowner-cultivations', 'owner', '/landowner/cultivations'],
  ['crop-tracker', 'owner', '/landowner/cultivations', { act: click(/Open Tracking/, false) }],
  [
    'crop-guidance-my-cultivations',
    'owner',
    '/crop-guidance',
    { act: click(/My Cultivations/, false) },
  ],
  [
    'start-new-cultivation',
    'owner',
    '/landowner/cultivations',
    { act: steps(click(/Start Tracking/, false), scrollText(/Start New Cultivation/)) },
  ],
  ['landowner-settings', 'owner', '/landowner/settings'],
  ['landowner-settings-security', 'owner', '/landowner/settings', { act: settingsTab('Security') }],
  [
    'landowner-settings-account',
    'owner',
    '/landowner/settings',
    { theme: 'light', act: settingsTab('Account') },
  ],
  ['landowner-help', 'owner', '/landowner/help'],
  ['notifications-panel', 'owner', '/landowner/dashboard', { act: click(/Notifications/, false) }],
  [
    'profile-menu',
    'dual',
    '/landowner/dashboard',
    { act: (page) => page.locator('.lo-topbar__profile-btn').click() },
  ],
  ['send-feedback-dialog', 'owner', '/landowner/dashboard', { act: click(/Send Feedback/, false) }],
  [
    'marketplace-landowner-browse',
    'owner',
    '/marketplace',
    { act: steps(click('Browse'), scrollTo('.mkt-card')) },
  ],
  [
    'marketplace-add-product',
    'trader',
    '/marketplace',
    { act: steps(click('My Products'), scrollText('Add a Product Listing')) },
  ],
  [
    'marketplace-order-tracking',
    'owner',
    '/marketplace',
    { act: steps(click('Incoming Orders'), centre('Green Chilli')) },
  ],
  [
    'marketplace-negotiation',
    'owner',
    '/marketplace',
    {
      act: steps(click('Incoming Orders'), async (page) => {
        await page
          .locator('div')
          .filter({ hasText: '100 kg' })
          .filter({ has: page.getByRole('button', { name: 'Negotiate / Note' }) })
          .last()
          .getByRole('button', { name: 'Negotiate / Note' })
          .click();
      }),
    },
  ],

  ['trader-dashboard', 'trader', '/trader/dashboard'],
  ['trader-requests', 'trader', '/trader/requests'],
  ['trader-orders', 'trader', '/trader/orders'],
  ['trader-history', 'trader', '/trader/history'],
  ['trader-settings', 'trader', '/trader/settings'],
  ['trader-help', 'trader', '/trader/help'],
  ['marketplace-trader-browse', 'trader', '/marketplace', { act: scrollTo('.mkt-card') }],
  [
    'marketplace-purchase-request',
    'trader',
    '/marketplace',
    { act: steps(scrollTo('.mkt-card'), click('Send Purchase Request')) },
  ],

  ['admin-dashboard', 'admin', '/admin/dashboard'],
  [
    'admin-dashboard-activity',
    'admin',
    '/admin/dashboard',
    { act: (page) => page.mouse.wheel(0, 640) },
  ],
  ['admin-users', 'admin', '/admin/users'],
  ['admin-add-user', 'admin', '/admin/users/create'],
  ['admin-import-users', 'admin', '/admin/users/import'],
  ['admin-marketplace', 'admin', '/admin/marketplace'],
  ['admin-marketplace-orders', 'admin', '/admin/marketplace', { act: click(/^orders \(/i, false) }],
  ['admin-farms', 'admin', '/admin/farms'],
  ['admin-import-farms', 'admin', '/admin/farms/import'],
  ['admin-activity-log', 'admin', '/admin/activity'],
  ['admin-feedback', 'admin', '/admin/feedback'],
  ['admin-reports', 'admin', '/admin/reports'],
  ['admin-harvest-forecast', 'admin', '/admin/harvest-forecast'],
  ['admin-jobs', 'admin', '/admin/jobs'],
  ['admin-security', 'admin', '/admin/security'],
];

for (const [name, as, url, { theme = 'dark', lang = 'en', act } = {}] of SHOTS) {
  test(name, async ({ browser }) => {
    const data = JSON.parse(readFileSync(SHOTS_FILE, 'utf8'));
    const account = as ? data[as] : undefined;
    const activeRole = as === 'dual' ? 'Land Owner' : undefined;
    const { context, page, errors } = await openAs(browser, { account, activeRole, theme, lang });
    await page.setViewportSize(SIZE);
    await page.goto(url.replace(':farm', data.farmId).replace(':crop', data.cropId));
    await settle(page);
    if (act) await act(page);
    // Photos, counters and charts finish drawing.
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: 'jpeg', quality: 82 });
    expect(errors, 'console errors').toEqual([]);
    await context.close();
  });
}
