// Google Lighthouse on the four pages measured before the upgrade (docs/baseline.md),
// on a phone and on a desktop. Only an accessibility score below 90 fails; speed and
// best-practice scores depend on the machine, so they are written down, not judged.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { chromium, test, expect } from '@playwright/test';
import lighthouse, { desktopConfig } from 'lighthouse';
import { BASE_URL, blockNoise, readRun, settle, signInThroughForm } from './helpers.js';

const MINIMUM_ACCESSIBILITY = 90;
const PAGES = [
  { name: 'Home', path: '/' },
  { name: 'Marketplace', path: '/marketplace' },
  { name: 'Land owner dashboard', path: '/landowner/dashboard', as: 'owner' },
  { name: 'Admin dashboard', path: '/admin/dashboard', as: 'admin' },
];
const CATEGORIES = ['performance', 'accessibility', 'best-practices'];

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer().on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

test('lighthouse: accessibility is 90 or more on the key pages', async () => {
  test.setTimeout(10 * 60_000);
  const run = readRun();
  const rows = [];

  for (const as of [undefined, 'owner', 'admin']) {
    // Lighthouse drives its own tab over the debugging port, so the sign-in has to
    // live in the browser's default profile, not in a throwaway test context.
    const port = await freePort();
    const context = await chromium.launchPersistentContext('', {
      channel: process.env.CI ? undefined : 'chrome',
      args: [`--remote-debugging-port=${port}`],
    });
    try {
      await blockNoise(context);
      const page = context.pages()[0] ?? (await context.newPage());
      if (as) {
        await page.goto(`${BASE_URL}/login`);
        await settle(page);
        await signInThroughForm(page, run[as].email, run[as].password);
        await expect(page).toHaveURL(/dashboard/);
      }
      for (const target of PAGES.filter((p) => p.as === as)) {
        for (const device of ['phone', 'desktop']) {
          const { lhr } = await lighthouse(
            BASE_URL + target.path,
            {
              port,
              output: 'json',
              onlyCategories: CATEGORIES,
              // Keeps the sign-in; the antivirus scripts are not part of the app.
              disableStorageReset: as !== undefined,
              blockedUrlPatterns: ['*kaspersky-labs.com*'],
            },
            device === 'desktop' ? desktopConfig : undefined,
          );
          expect(lhr.runtimeError, `${target.name} (${device}) loaded`).toBeUndefined();
          expect(new URL(lhr.finalDisplayedUrl).pathname, 'not redirected').toBe(target.path);
          const score = (id) => Math.round(lhr.categories[id].score * 100);
          rows.push({
            page: target.name,
            device,
            performance: score('performance'),
            accessibility: score('accessibility'),
            bestPractices: score('best-practices'),
            largestPaint: lhr.audits['largest-contentful-paint'].displayValue,
            kilobytes: Math.round(lhr.audits['total-byte-weight'].numericValue / 1024),
            failedAccessibility: lhr.categories.accessibility.auditRefs
              .filter((ref) => ref.weight > 0 && lhr.audits[ref.id].score === 0)
              .map((ref) => ref.id),
          });
        }
      }
    } finally {
      await context.close();
    }
  }

  mkdirSync('test-results/lighthouse', { recursive: true });
  writeFileSync('test-results/lighthouse/scores.json', JSON.stringify(rows, null, 1));
  console.table(rows.map((r) => ({ ...r, failedAccessibility: r.failedAccessibility.join(' ') })));

  const low = rows.filter((r) => r.accessibility < MINIMUM_ACCESSIBILITY);
  expect(low, `accessibility under ${MINIMUM_ACCESSIBILITY}`).toEqual([]);
});
