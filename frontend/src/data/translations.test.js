// Every { en, si, ta } block in the source must carry the same keys in all three,
// so no page falls back to English because one language was forgotten.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'vite';

const SRC = fileURLToPath(new URL('..', import.meta.url));

const sources = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((f) => /\.(jsx?|tsx?)$/.test(f) && !/\.test\./.test(f) && !/\.d\.ts$/.test(f));

const keyOf = (p) => p.key?.name ?? p.key?.value;

function keys(node, prefix = '', out = []) {
  if (node.type === 'ObjectExpression') {
    for (const p of node.properties) if (p.value) keys(p.value, `${prefix}.${keyOf(p)}`, out);
  } else if (node.type === 'ArrayExpression') {
    node.elements.forEach((e, i) => e && keys(e, `${prefix}.${i}`, out));
  } else out.push(prefix);
  return out;
}

function blocks(node, found) {
  if (!node || typeof node !== 'object') return found;
  if (node.type === 'ObjectExpression') {
    const props = Object.fromEntries(
      node.properties.filter((p) => p.value).map((p) => [keyOf(p), p.value]),
    );
    if (props.en && (props.si || props.ta)) found.push({ node, props });
  }
  for (const child of Object.values(node)) {
    if (child && typeof child === 'object') blocks(child, found);
  }
  return found;
}

const all = sources.flatMap((file) => {
  const code = readFileSync(join(SRC, file), 'utf8');
  return blocks(
    parseAst(code, { lang: file.endsWith('.tsx') ? 'tsx' : file.endsWith('.ts') ? 'ts' : 'jsx' }),
    [],
  ).map(({ node, props }) => ({
    where: `${relative('.', file)}:${code.slice(0, node.start).split('\n').length}`,
    props,
  }));
});

describe('translations', () => {
  it('finds the translation blocks', () => {
    expect(all.length).toBeGreaterThan(50);
  });

  it('has the same keys in English, Sinhala and Tamil', () => {
    const problems = [];
    for (const { where, props } of all) {
      if (props.en.type !== 'ObjectExpression') continue;
      const english = keys(props.en);
      for (const lang of ['si', 'ta']) {
        if (!props[lang]) {
          problems.push(`${where}: no ${lang}`);
          continue;
        }
        const other = new Set(keys(props[lang]));
        const missing = english.filter((k) => !other.has(k));
        if (missing.length) problems.push(`${where}: ${lang} lacks ${missing.join(' ')}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
