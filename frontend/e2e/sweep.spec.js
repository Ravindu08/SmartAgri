// The page sweep: every page, in English, Sinhala and Tamil, in light and dark.
//
// Light: every width in WIDTHS. Dark: 390 and 1280 px. At each width:
//   - sideways scroll (the page wider than the window),
//   - elements that stick out past the right edge (body has overflow-x:
//     hidden, which hides the scroll bar but not the cut-off content),
//   - clipped text in buttons, links, labels and tabs.
// At 1280 px in each theme: axe (WCAG 2.1 A/AA). Console errors throughout.
//
// Problems already listed in docs/audit.md are in known-issues.js. A known
// problem is allowed; a new one fails. A known problem that no longer shows
// fails too, so the list is trimmed as fixes land.
// E2E_SWEEP_REPORT=1 records everything to test-results/sweep/ without failing.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { LANGS, WIDTHS, openAs, readRun, settle } from './helpers.js';
import { PAGES, pageKey } from './pages.js';
import { isUntranslated } from './english.js';
import { KNOWN, matchKnown } from './known-issues.js';

const REPORT = process.env.E2E_SWEEP_REPORT === '1';
const DARK_WIDTHS = [390, 1280];

// Runs inside the page.
function measure() {
  const vw = document.documentElement.clientWidth;
  const describe = (el) => {
    const cls =
      typeof el.className === 'string'
        ? el.className.trim().split(/\s+/).slice(0, 2).join('.')
        : '';
    return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (cls ? `.${cls}` : '');
  };
  const clippedByAncestor = (el) => {
    for (
      let p = el.parentElement;
      p && p !== document.body && p !== document.documentElement;
      p = p.parentElement
    ) {
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) return true;
    }
    return false;
  };
  // Includes hidden or transparent ancestors, such as a closed menu.
  const visible = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });

  // Elements partly past the right edge. Fully off-screen ones are parked
  // drawers. Only the outermost offender of a group is reported.
  const past = [];
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || r.right <= vw + 1 || r.left >= vw) continue;
    if (!visible(el) || clippedByAncestor(el)) continue;
    if (past.some((o) => o.el.contains(el))) continue;
    past.push({ el, by: Math.round(r.right - vw) });
  }

  // Text cut off: by an ellipsis anywhere, or past the edge of a control that
  // hides its overflow. The text itself is measured, not scrollWidth, which
  // also counts decorative layers.
  const clipped = [];
  const CONTROL = 'button, a, label, th, [role="tab"], [role="option"], [role="combobox"]';
  for (const el of document.body.querySelectorAll('*')) {
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    const isControl = el.matches(CONTROL);
    if ((!ownText && !isControl) || el.clientWidth === 0 || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const hides = /(hidden|clip)/.test(cs.overflowX);
    if (!hides) continue;
    let by = 0;
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
      by = el.scrollWidth - el.clientWidth;
    } else if (isControl && el.innerText.trim()) {
      const box = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      by = Math.round(Math.max(text.right - box.right, box.left - text.left));
    }
    if (by > 1)
      clipped.push({
        what: describe(el),
        text: el.innerText.trim().replace(/\s+/g, ' ').slice(0, 40),
        by,
      });
  }

  // English left on a Sinhala or Tamil page: text, names and hints with Latin
  // words and no Sinhala or Tamil letter.
  const english = new Set();
  const note = (text) => {
    const t = (text || '').trim().replace(/\s+/g, ' ');
    if (/[A-Za-z]{3,}/.test(t) && !/[஀-௿඀-෿]/.test(t)) english.add(t.slice(0, 60));
  };
  for (const el of document.body.querySelectorAll('*')) {
    if (/^(SCRIPT|STYLE)$/.test(el.tagName) || !visible(el)) continue;
    for (const n of el.childNodes) if (n.nodeType === 3) note(n.textContent);
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) note(el.getAttribute(a));
  }

  return {
    english: [...english],
    scroll: Math.max(0, document.documentElement.scrollWidth - vw),
    past: past.map((o) => ({ what: describe(o.el), by: o.by })).slice(0, 8),
    clipped: clipped.slice(0, 8),
  };
}

function slug(text) {
  return text.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
}

for (const p of PAGES) {
  for (const lang of LANGS) {
    test(`${pageKey(p)} [${lang}]`, async ({ browser }) => {
      const run = readRun();
      const url = p.path.replace(':farm', run.farmId).replace(':crop', run.cropId);
      const account = p.as === 'guest' ? undefined : run[p.as];
      const findings = []; // { kind, theme, width, detail }
      // The signed-in person's name is data, even when the code holds the same words.
      const name = account?.user.full_name;
      const ownName = new Set(name ? [name, ...name.split(' ')] : []);

      for (const theme of ['light', 'dark']) {
        const { context, page, errors } = await openAs(browser, { account, lang, theme });
        await page.goto(url);
        await settle(page);
        expect(new URL(page.url()).pathname, 'not redirected away').toBe(url);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        // Sinhala and Tamil must be measured in their real font.
        if (lang !== 'en') {
          // document.fonts.check() is true when the font does not exist at
          // all, so look for a face of that family that has really loaded.
          const font = lang === 'si' ? 'Noto Sans Sinhala' : 'Noto Sans Tamil';
          const loaded = await page.evaluate(
            (f) =>
              [...document.fonts].some(
                (face) => face.family.replace(/["']/g, '') === f && face.status === 'loaded',
              ),
            font,
          );
          if (!loaded)
            findings.push({ kind: 'font', theme, width: 0, detail: `${font} not loaded` });
        }

        for (const width of theme === 'light' ? WIDTHS : DARK_WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(150);
          const got = await page.evaluate(measure);
          if (lang !== 'en' && theme === 'light' && width === 1280) {
            for (const text of got.english.filter((t) => !ownName.has(t) && isUntranslated(t)))
              findings.push({ kind: 'english', theme, width, detail: text });
          }
          if (got.scroll > 0)
            findings.push({ kind: 'scroll', theme, width, detail: `+${got.scroll}px` });
          for (const o of got.past)
            findings.push({ kind: 'past-edge', theme, width, detail: `${o.what} +${o.by}px` });
          for (const c of got.clipped)
            findings.push({ kind: 'clipped', theme, width, detail: `${c.what} "${c.text}"` });
        }

        await page.setViewportSize({ width: 1280, height: 900 });
        await page.waitForTimeout(150);
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
          .analyze();
        for (const v of axe.violations) {
          findings.push({
            kind: 'axe',
            theme,
            width: 1280,
            detail: `${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`,
            rule: v.id,
          });
        }
        for (const e of errors)
          findings.push({ kind: 'console', theme, width: 0, detail: e.slice(0, 200) });
        await context.close();
      }

      const key = { page: pageKey(p), lang };
      if (REPORT) {
        mkdirSync('test-results/sweep', { recursive: true });
        writeFileSync(
          `test-results/sweep/${slug(`${p.as}-${p.path}-${lang}`)}.json`,
          JSON.stringify({ ...key, findings }, null, 1),
        );
        return;
      }

      const { unexpected, stale } = matchKnown(KNOWN, key, findings);
      expect(unexpected, 'problems not listed in known-issues.js').toEqual([]);
      expect(stale, 'known problems that no longer show: remove them from known-issues.js').toEqual(
        [],
      );
    });
  }
}
