import { readFileSync } from 'node:fs';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { HELP_ROUTES, helpPathFor } from './helpRoutes';

// Every <Route path="..."> in App.jsx, with parent paths added back. Read from the
// syntax tree, so the way the file is formatted does not matter.
function appRoutes() {
  const source = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  const routes = [];
  const walk = (node, section) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'JSXElement' && node.openingElement.name.name === 'Route') {
      const attrs = node.openingElement.attributes;
      const path = attrs.find((a) => a.name?.name === 'path')?.value.value;
      const element = attrs.find((a) => a.name?.name === 'element')?.value;
      const redirect = element?.expression.openingElement?.name.name === 'Navigate';
      const full = path && (path.startsWith('/') ? path : `${section}/${path}`);
      const isSection = ['/landowner', '/trader', '/admin'].includes(path);
      if (path && path !== '*' && !redirect && !isSection) routes.push(full);
      node.children.forEach((child) => walk(child, full || section));
      return;
    }
    Object.values(node).forEach((child) => walk(child, section));
  };
  walk(parseAst(source, { lang: 'jsx' }), '');
  return routes;
}

describe('help routes', () => {
  it('covers every page in App.jsx and nothing else', () => {
    const routes = appRoutes();
    expect(routes.length).toBeGreaterThan(40);
    expect(Object.keys(HELP_ROUTES).sort()).toEqual([...routes].sort());
  });

  it('gives every "link" page somewhere to go', () => {
    for (const [path, kind] of Object.entries(HELP_ROUTES)) {
      if (kind === 'link') expect(helpPathFor(path), path).toBeTruthy();
    }
  });
});
