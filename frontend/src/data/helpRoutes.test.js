import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HELP_ROUTES, helpPathFor } from './helpRoutes';

// Every <Route path="..."> in App.jsx, with section prefixes added back.
function appRoutes() {
  const source = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  const routes = [];
  let section = '';
  for (const line of source.split('\n')) {
    if (/^\s*<\/Route>/.test(line)) section = '';
    const m = line.match(/<Route (?:index )?(?:path="([^"]+)")?/);
    if (!m?.[1] || line.includes('<Navigate') || m[1] === '*') continue;
    if (/^\s*<Route path="\/(landowner|trader|admin)" /.test(line)) { section = m[1]; continue; }
    routes.push(m[1].startsWith('/') ? m[1] : `${section}/${m[1]}`);
  }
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
