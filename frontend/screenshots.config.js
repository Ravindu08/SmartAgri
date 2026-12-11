// Retakes the images in ../screenshots against an empty, throwaway Docker stack:
// `npx playwright test -c screenshots.config.js`. See e2e/README.md.
import base from './playwright.config.js';

export default {
  ...base,
  globalSetup: './e2e/screenshots.setup.js',
  globalTeardown: undefined,
  // One at a time: the shots share the demo accounts and their data.
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  projects: [{ name: 'screenshots', testMatch: 'screenshots.spec.js' }],
};
