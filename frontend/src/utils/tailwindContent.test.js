import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../../tailwind.config.js';

// Tailwind only writes the utility classes it finds in the files listed in `content`. A file split out of
// MarketplacePage.jsx that is not listed loses its styling in the production build, and the dev server
// (which also scans) would not show it.
const root = resolve(import.meta.dirname, '../..');

function scanned(file) {
  return config.content.some((pattern) => {
    const dir = pattern.replace(/\/\*\*.*$/, '');
    return pattern === `./${file}` || (pattern.includes('**') && `./${file}`.startsWith(`${dir}/`));
  });
}

describe('tailwind content', () => {
  const files = [
    'src/pages/MarketplacePage.jsx',
    ...readdirSync(resolve(root, 'src/pages/marketplace'))
      .filter((f) => /\.(jsx?|tsx?)$/.test(f))
      .map((f) => `src/pages/marketplace/${f}`),
  ];

  it.each(files)('scans %s', (file) => {
    expect(scanned(file)).toBe(true);
  });

  it('has split files to scan', () => {
    expect(files.length).toBeGreaterThan(2);
  });
});
