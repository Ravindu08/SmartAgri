// Shared helpers for the Playwright suite.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { expect } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
export const AUTH_DIR = path.join(here, '.auth');
export const RUN_FILE = path.join(AUTH_DIR, 'run.json');

export const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';
// In CI the API sits behind the same nginx as the site.
export const API_URL = process.env.E2E_API_URL || 'http://localhost:8000';

export const LANGS = ['en', 'si', 'ta'];
export const WIDTHS = [390, 768, 1024, 1280, 1536, 1745, 1920];

// A 1x1 PNG, used wherever a photo is uploaded.
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

export function readRun() {
  return JSON.parse(readFileSync(RUN_FILE, 'utf8'));
}

// ── API ──────────────────────────────────────────────────────────────────────

// Access tokens last 15 minutes and a full run is longer. A call that gets a 401 with
// the token a run account was given at setup signs that account in again and retries.
const renewed = new Map(); // the token from run.json -> the newest one

async function rawApi(method, urlPath, { token, body } = {}) {
  const res = await fetch(API_URL + urlPath, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

function runAccountFor(token) {
  try {
    const run = readRun();
    return Object.values(run).find((a) => a && typeof a === 'object' && a.access_token === token);
  } catch {
    return undefined;
  }
}

export async function api(method, urlPath, opts = {}) {
  const original = opts.token;
  const send = (token) => rawApi(method, urlPath, { ...opts, token });
  let res = await send(renewed.get(original) ?? original);
  if (res.status === 401 && original) {
    const account = runAccountFor(original);
    if (account) {
      const login = await rawApi('POST', '/auth/login', {
        body: { email: account.email, password: account.password },
      });
      if (login.status === 200) {
        renewed.set(original, login.data.access_token);
        res = await send(login.data.access_token);
      }
    }
  }
  return { status: res.status, data: res.data };
}

// The refresh token is an httpOnly cookie that the server rotates on every use, so a
// browser context cannot borrow a cookie another context already used. Each context
// signs in on its own (the test servers raise the sign-in rate limit for this).
export async function signInCookie(account) {
  const res = await rawApi('POST', '/auth/login', {
    body: { email: account.email, password: account.password },
  });
  if (res.status !== 200)
    throw new Error(
      `sign-in for ${account.email} returned ${res.status}: ${JSON.stringify(res.data)}`,
    );
  const header = res.headers.getSetCookie().find((c) => c.startsWith('smartagri_rt='));
  if (!header) throw new Error('the sign-in answer did not set the refresh cookie');
  return {
    value: header.split(';')[0].slice('smartagri_rt='.length),
    access_token: res.data.access_token,
  };
}

export async function apiOk(method, urlPath, opts) {
  const { status, data } = await api(method, urlPath, opts);
  if (status >= 300)
    throw new Error(
      `${method} ${urlPath} returned ${status}: ${JSON.stringify(data).slice(0, 300)}`,
    );
  return data;
}

// ── Browser state ────────────────────────────────────────────────────────────

// The app keeps the signed-in user, language and theme in localStorage and the refresh
// token in a cookie, so a signed-in page is a storage state with both; no login form.
export function storageState({ account, lang = 'en', theme = 'light', activeRole, refresh } = {}) {
  const items = [
    { name: 'smartagri_lang', value: lang },
    { name: 'sa-theme', value: theme },
  ];
  if (account) {
    items.push({ name: 'smartagri_user', value: JSON.stringify(account.user) });
    if (activeRole) items.push({ name: 'sa-active-role', value: activeRole });
  }
  const cookies = refresh
    ? [
        {
          name: 'smartagri_rt',
          value: refresh,
          domain: new URL(API_URL).hostname,
          path: '/auth',
          httpOnly: true,
          secure: true,
          sameSite: 'Lax',
          expires: Math.floor(Date.now() / 1000) + 3600,
        },
      ]
    : [];
  return { cookies, origins: [{ origin: new URL(BASE_URL).origin, localStorage: items }] };
}

// Kaspersky injects its own scripts into local pages; they are not ours.
export async function blockNoise(context) {
  await context.route(/kaspersky-labs\.com/, (route) => route.abort());
}

export async function openAs(browser, opts = {}) {
  const refresh = opts.account ? (await signInCookie(opts.account)).value : undefined;
  const context = await browser.newContext({
    storageState: storageState({ ...opts, refresh }),
    reducedMotion: 'reduce',
    viewport: { width: opts.width || 1280, height: 900 },
  });
  await blockNoise(context);
  const page = await context.newPage();
  const errors = watchErrors(page);
  return { context, page, errors };
}

// Console errors and uncaught exceptions. Failed requests the page handles
// itself (shown as a message to the user) are not errors here.
export function watchErrors(page) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const where = msg.location()?.url || '';
    const text = msg.text();
    if (/kaspersky/i.test(text + where)) return;
    errors.push(where && /Failed to load resource/.test(text) ? `${text} ${where}` : text);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  // Behind nginx the Content-Security-Policy is enforced: a page that needs something the
  // policy does not allow breaks. Report each violation as a console error so a test fails.
  // (vite preview sends no policy, so this only bites on the Docker stack.)
  page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP ${e.effectiveDirective} blocked ${e.blockedURI} on ${location.pathname}`);
    });
  });
  return errors;
}

// Never wait for "network idle": pages poll for notifications.
export async function settle(page) {
  await page.waitForLoadState('domcontentloaded');
  // PageLoader (the lazy-route spinner) gone and the page has real text.
  await page.waitForFunction(
    () => {
      const root = document.getElementById('root');
      return (
        root && root.innerText.trim().length > 40 && !root.querySelector('[style*="spin 0.7s"]')
      );
    },
    null,
    { timeout: 30_000 },
  );
  await page.evaluate(() => document.fonts.ready);
  // Lists fill in from the API just after the first paint.
  await page.waitForTimeout(800);
}

// The English sign-in form, by the names a screen reader would hear.
export async function signInThroughForm(page, email, password) {
  await page.getByRole('textbox', { name: /^Email/ }).fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole('button', { name: /^Log in/ }).click();
}

export async function toast(page, text) {
  await expect(page.getByText(text).first()).toBeVisible();
}
