// The Help button: every guide runs to its last step in each language, on a
// desktop and a phone, and at the bottom of a page the button covers nothing.
import { test, expect } from '@playwright/test';
import { LANGS, openAs, readRun, settle } from './helpers.js';
import { PAGES, pageKey } from './pages.js';
import { HELP_ROUTES } from '../src/data/helpRoutes.js';

const WIDTHS = [1280, 390];
const route = (p) =>
  p.path
    .replace('farms/edit/:farm', 'farms/edit/:id')
    .replace(':farm', ':id')
    .replace(':crop', ':id');

async function open(browser, p, lang, width) {
  const run = readRun();
  const account = p.as === 'guest' ? undefined : run[p.as];
  const { context, page } = await openAs(browser, { account, lang, width });
  await page.goto(p.path.replace(':farm', run.farmId).replace(':crop', run.cropId));
  await settle(page);
  return { context, page };
}

for (const p of PAGES) {
  const kind = HELP_ROUTES[route(p)];
  for (const lang of LANGS) {
    if (kind === 'tour') {
      test(`guide ${pageKey(p)} [${lang}]`, async ({ browser }) => {
        test.setTimeout(180_000);
        for (const width of WIDTHS) {
          const { context, page } = await open(browser, p, lang, width);
          await expect(page.locator('.tour-help-btn')).toHaveCount(1);
          await page.locator('button.tour-help-btn').click();
          const tip = page.locator('.tour-tooltip');
          await expect(tip).toBeVisible();
          const steps = await tip.locator('.tour-tooltip__dot').count();
          for (let i = 0; i < steps; i++) {
            const at = `step ${i + 1} of ${steps} at ${width}px`;
            await expect(page.locator('.tour-hole'), `${at} points at something`).toBeVisible();
            await expect(async () => {
              const box = await tip.boundingBox();
              expect(box.x, at).toBeGreaterThanOrEqual(0);
              expect(box.y, at).toBeGreaterThanOrEqual(0);
              expect(box.x + box.width, at).toBeLessThanOrEqual(width);
              expect(box.y + box.height, at).toBeLessThanOrEqual(900);
            }).toPass({ timeout: 5000 });
            await tip.locator('.tour-tooltip__next').click();
          }
          await expect(tip).toHaveCount(0);
          await context.close();
        }
      });
    }

    test(`button ${pageKey(p)} [${lang}] covers nothing at the bottom`, async ({ browser }) => {
      for (const width of WIDTHS) {
        const { context, page } = await open(browser, p, lang, width);
        if (kind === 'link') await expect(page.locator('a.tour-help-btn')).toHaveCount(1);
        if (kind === 'none') await expect(page.locator('.tour-help-btn')).toHaveCount(0);
        if (kind !== 'none') await expect(page.locator('.tour-help-btn')).toHaveCount(1);
        // Twice: lists that load late make the page longer.
        for (let i = 0; i < 2; i++) {
          await page.waitForTimeout(500);
          await page.evaluate(() =>
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }),
          );
        }
        await page.waitForTimeout(300);
        const covered = await page.evaluate(() => {
          const button = document.querySelector('.tour-help-btn');
          if (!button) return [];
          const b = button.getBoundingClientRect();
          const overlaps = (r) =>
            r.width > 0 &&
            r.right > b.left &&
            r.left < b.right &&
            r.bottom > b.top &&
            r.top < b.bottom;
          // Only the part not cut off by a scrolling box counts.
          const shown = (el, r) => {
            let { left, right, top, bottom } = r;
            for (let p = el; p && p !== document.body; p = p.parentElement) {
              if (getComputedStyle(p).overflowY === 'visible') continue;
              const c = p.getBoundingClientRect();
              left = Math.max(left, c.left);
              right = Math.min(right, c.right);
              top = Math.max(top, c.top);
              bottom = Math.min(bottom, c.bottom);
            }
            return {
              left,
              right,
              top,
              bottom,
              width: Math.max(0, bottom > top ? right - left : 0),
            };
          };
          const found = [];
          for (const el of document.body.querySelectorAll('*')) {
            if (
              button.contains(el) ||
              !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
            )
              continue;
            const rects = el.matches('input, select, textarea, button, a')
              ? [el.getBoundingClientRect()]
              : [];
            for (const n of el.childNodes) {
              if (n.nodeType !== 3 || !n.textContent.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(n);
              rects.push(...range.getClientRects());
            }
            if (rects.some((r) => overlaps(shown(el, r))))
              found.push(
                `${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 30)}"`,
              );
          }
          return found;
        });
        expect(covered, `under the Help button at ${width}px`).toEqual([]);
        await context.close();
      }
    });
  }
}

test('the header does not cover the Help page title', async ({ browser }) => {
  for (const width of WIDTHS) {
    const { context, page } = await open(browser, { path: '/help', as: 'guest' }, 'en', width);
    const title = await page.locator('.phelp h1').boundingBox();
    const header = await page.locator('.snav').boundingBox();
    expect(title.y, `title below the header at ${width}px`).toBeGreaterThanOrEqual(
      header.y + header.height,
    );
    await context.close();
  }
});

// The header's Help icon takes room: the menu must never run under the controls.
// The bar stops growing at 1680 px, and a signed-in one also shows the person's
// first name, so wide screens and a long name are checked too.
for (const lang of LANGS) {
  test(`header menu stays clear of the controls [${lang}]`, async ({ browser }) => {
    test.setTimeout(180_000);
    const found = [];
    for (const as of ['guest', 'owner', 'trader', 'admin']) {
      const { context, page } = await open(browser, { path: '/about', as }, lang, 1280);
      await page.evaluate(() => {
        const name = document.querySelector('.snav__ctl > .snav__user > span:last-child');
        if (name) name.firstChild.textContent = 'Wickramasinghe';
      });
      for (const width of [1181, 1280, 1366, 1440, 1520, 1536, 1600, 1745, 1920, 2560]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        const overlap = await page.evaluate(() => {
          const rights = [...document.querySelectorAll('.snav__links .snav__link')]
            .filter((a) => a.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }))
            .map((a) => a.getBoundingClientRect().right);
          return rights.length
            ? Math.max(...rights) -
                document.querySelector('.snav__ctl').getBoundingClientRect().left
            : 0;
        });
        if (overlap > 0.5) found.push(`${as} ${width}px +${Math.round(overlap)}`);
      }
      await context.close();
    }
    expect(found, 'menu under the controls').toEqual([]);
  });
}
