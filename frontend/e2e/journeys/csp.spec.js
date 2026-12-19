// The Content-Security-Policy is enforced, not only reported (audit M0).
//
// Only meaningful behind nginx, which sets the header: CI and the Docker stack set
// E2E_EXPECT_CSP=1. `vite preview` sends no policy, so locally this file skips. Pages
// that need something the policy forbids are caught by every other spec, because
// watchErrors turns each violation into a console error.
import { test, expect } from '@playwright/test';
import { BASE_URL, openAs, readRun, settle } from '../helpers.js';

test.skip(process.env.E2E_EXPECT_CSP !== '1', 'needs the nginx policy (set E2E_EXPECT_CSP=1)');

test('the policy is enforced and names where violations go', async ({ request }) => {
  for (const path of ['/', '/about', '/definitely-not-a-page']) {
    const res = await request.get(`${BASE_URL}${path}`);
    const h = res.headers();
    expect(h['content-security-policy'], `${path} enforces a policy`).toBeTruthy();
    expect(h['content-security-policy-report-only'], `${path} is not report-only`).toBeUndefined();
    const policy = h['content-security-policy'];
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("frame-ancestors 'self'");
    expect(policy).toContain('report-uri /api/csp-report');
    expect(policy, 'no unsafe-inline or unsafe-eval').not.toMatch(/unsafe-(inline|eval)/);
  }
});

test('the browser really blocks what the policy forbids, and the suite sees it', async ({
  browser,
}) => {
  const { context, page, errors } = await openAs(browser, { account: readRun().owner });
  await page.goto('/landowner/dashboard');
  await settle(page);

  const outcome = await page.evaluate(async () => {
    const seen = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      seen.push(`${e.effectiveDirective}:${e.disposition}`),
    );
    window.__cspRan = false;
    const script = document.createElement('script');
    script.textContent = 'window.__cspRan = true';
    document.head.appendChild(script);
    document.body.setAttribute('style', 'outline: 1px solid red');
    const img = new Image();
    img.src = 'https://example.invalid/pixel.png';
    document.body.appendChild(img);
    await new Promise((r) => setTimeout(r, 500));
    return { seen, ran: window.__cspRan };
  });

  expect(outcome.ran, 'an inline script did not run').toBe(false);
  expect(outcome.seen).toEqual(
    expect.arrayContaining([
      'script-src-elem:enforce',
      'style-src-attr:enforce',
      'img-src:enforce',
    ]),
  );
  // The same violations reach watchErrors, so a real one would fail the other specs.
  expect(errors.filter((e) => e.startsWith('CSP ')).length).toBeGreaterThanOrEqual(3);
  await context.close();
});
