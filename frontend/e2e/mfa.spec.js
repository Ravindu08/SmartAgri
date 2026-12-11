// Admin authenticator app: enrol on the Security page, sign in with a code and with a
// recovery code, then switch it off again. It enrols the run's admin, so it lives in the
// last project (see playwright.config.js) and always switches the app off at the end.
import { test, expect } from '@playwright/test';
import { api, openAs, readRun, settle } from './helpers.js';
import { totp } from './totp.js';

async function signInThroughTheForm(browser, admin) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/login');
  await page.locator('input[name="email"]').fill(admin.email);
  await page.locator('input[name="password"]').fill(admin.password);
  await page.getByRole('button', { name: /Login/ }).click();
  return { context, page };
}

test('admin enrols an authenticator app and signs in with a code', async ({ browser }) => {
  const run = readRun();
  const admin = run.admin;
  let secret = '';
  const codes = [];

  try {
    // ── Enrol ──
    const { context, page, errors } = await openAs(browser, { account: admin });
    await page.goto('/admin/security');
    await settle(page);
    await expect(page.getByText('Authenticator app is off')).toBeVisible();
    await page.getByRole('button', { name: /Set up authenticator app/ }).click();
    await expect(page.locator('svg.mfa-qr')).toBeVisible();
    secret = (await page.locator('.mfa-key').innerText()).replace(/\s/g, '');
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    // The QR code must also pass the Content-Security-Policy on the Docker stack.
    expect(errors, 'console errors').toEqual([]);

    // A wrong code does not switch it on.
    await page.locator('#mfa-code').fill('000000');
    await page.getByRole('button', { name: 'Turn on', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('did not work');

    await page.locator('#mfa-code').fill(totp(secret));
    await page.getByRole('button', { name: 'Turn on', exact: true }).click();
    await expect(page.getByText('Authenticator app is on')).toBeVisible();
    const items = page.locator('.mfa-codes code');
    await expect(items).toHaveCount(10);
    for (const text of await items.allInnerTexts()) codes.push(text);
    await page.getByRole('button', { name: 'I have saved them' }).click();
    await expect(page.locator('.mfa-codes')).toHaveCount(0);
    await context.close();

    // ── Password alone is no longer enough ──
    const first = await signInThroughTheForm(browser, admin);
    await expect(first.page.locator('input[name="code"]')).toBeVisible();
    await expect(first.page).toHaveURL(/\/login/);
    await first.page.locator('input[name="code"]').fill('000000');
    await first.page.getByRole('button', { name: 'Verify' }).click();
    await expect(first.page.locator('.auth-error')).toContainText('did not work');
    // "Back" returns to the password form.
    await first.page.getByRole('button', { name: 'Back' }).click();
    await expect(first.page.locator('input[name="password"]')).toBeVisible();
    await first.context.close();

    // ── A code from the app completes the sign-in ──
    const second = await signInThroughTheForm(browser, admin);
    await second.page.locator('input[name="code"]').fill(totp(secret, 1));
    await second.page.getByRole('button', { name: 'Verify' }).click();
    await expect(second.page).toHaveURL(/\/admin\/dashboard/);
    await second.context.close();

    // ── A recovery code works once ──
    const third = await signInThroughTheForm(browser, admin);
    await third.page.locator('input[name="code"]').fill(codes[0]);
    await third.page.getByRole('button', { name: 'Verify' }).click();
    await expect(third.page).toHaveURL(/\/admin\/dashboard/);
    await third.context.close();
    const again = await signInThroughTheForm(browser, admin);
    await again.page.locator('input[name="code"]').fill(codes[0]);
    await again.page.getByRole('button', { name: 'Verify' }).click();
    await expect(again.page.locator('.auth-error')).toBeVisible();
    await again.context.close();
  } finally {
    // Leave the run's admin as it was found, whatever happened above.
    const login = await api('POST', '/auth/login', {
      body: { email: admin.email, password: admin.password },
    });
    if (login.data?.mfa_required) {
      const attempts = [...codes.slice(1), secret ? totp(secret, 1) : ''].filter(Boolean);
      for (const code of attempts) {
        const step = await api('POST', '/auth/login/mfa', {
          body: { mfa_token: login.data.mfa_token, code },
        });
        if (step.status !== 200) continue;
        for (const off of [...codes.slice(1).reverse(), '']) {
          const res = await api('POST', '/auth/mfa/disable', {
            token: step.data.access_token,
            body: { password: admin.password, code: off || totp(secret, 1) },
          });
          if (res.status === 204) break;
        }
        break;
      }
    }
    const after = await api('POST', '/auth/login', {
      body: { email: admin.email, password: admin.password },
    });
    expect(after.data?.mfa_required, 'the e2e admin is left without an authenticator').toBeFalsy();
  }
});
