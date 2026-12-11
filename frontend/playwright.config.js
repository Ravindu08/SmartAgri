// Playwright smoke suite: one main journey per role plus a sweep of every page.
// Runs against a production build (`vite preview` locally, the Docker stack
// behind nginx in CI), never against the dev server. See e2e/README.md.
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Local settings (throwaway admin for the audit copy) live in a git-ignored file.
if (existsSync('e2e/.env.e2e')) process.loadEnvFile('e2e/.env.e2e');

const CI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.js',
  globalTeardown: './e2e/global-teardown.js',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: CI,
  retries: 0,
  workers: CI ? 3 : 4,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5173',
    // Locally the installed Chrome is used, so nothing is downloaded into
    // AppData; CI installs Playwright's own Chromium.
    channel: CI ? undefined : 'chrome',
    // Animations off: contrast and size checks must not catch a fade-in.
    reducedMotion: 'reduce',
    locale: 'en-GB',
    timezoneId: 'Asia/Colombo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'journeys', testMatch: 'journeys/*.spec.js' },
    { name: 'sweep', testMatch: 'sweep.spec.js' },
    { name: 'help', testMatch: 'help.spec.js' },
    // Enrols the run's admin in an authenticator app for a moment, so it goes last.
    {
      name: 'mfa',
      testMatch: 'mfa.spec.js',
      dependencies: ['journeys', 'sweep', 'help'],
    },
    // Measures speed too, so it runs when nothing else is loading the machine.
    { name: 'lighthouse', testMatch: 'lighthouse.spec.js', dependencies: ['mfa'] },
  ],
});
