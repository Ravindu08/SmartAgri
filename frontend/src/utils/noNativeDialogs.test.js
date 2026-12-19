// Audit phase 5 (M10): a destructive click asks in the page (ConfirmDialog), never in a
// browser dialog, which cannot be styled, translated or reached by the tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));

const files = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((f) => /\.(jsx?|tsx?)$/.test(f) && !/\.test\./.test(f) && !/\.d\.ts$/.test(f));

describe('browser dialogs', () => {
  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('are not used for confirmations or messages', () => {
    // `confirm(` alone is our own useConfirm() answer, so only the window's are looked for.
    const native = /\bwindow\.(confirm|alert|prompt)\(|(?<![.\w])(alert|prompt)\(/;
    const used = files.filter((f) =>
      native.test(
        readFileSync(join(SRC, f), 'utf8')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/^\s*\/\/.*$/gm, ''),
      ),
    );
    expect(used).toEqual([]);
  });
});
