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

export async function api(method, urlPath, { token, body } = {}) {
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
  return { status: res.status, data };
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

// The app keeps its session, language and theme in localStorage, so a
// signed-in page is just a storage state; no login form, no rate limit.
export function storageState({ account, lang = 'en', theme = 'light', activeRole } = {}) {
  const items = [
    { name: 'smartagri_lang', value: lang },
    { name: 'sa-theme', value: theme },
  ];
  if (account) {
    items.push(
      { name: 'smartagri_token', value: account.access_token },
      { name: 'smartagri_refresh', value: account.refresh_token },
      { name: 'smartagri_user', value: JSON.stringify(account.user) },
    );
    if (activeRole) items.push({ name: 'sa-active-role', value: activeRole });
  }
  return { cookies: [], origins: [{ origin: new URL(BASE_URL).origin, localStorage: items }] };
}

// Kaspersky injects its own scripts into local pages; they are not ours.
export async function blockNoise(context) {
  await context.route(/kaspersky-labs\.com/, (route) => route.abort());
}

export async function openAs(browser, opts = {}) {
  const context = await browser.newContext({
    storageState: storageState(opts),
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

export async function toast(page, text) {
  await expect(page.getByText(text).first()).toBeVisible();
}
