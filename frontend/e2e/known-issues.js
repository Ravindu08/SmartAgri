// Problems already found and listed in docs/audit.md, so the sweep can run in
// CI before they are fixed. Each entry names its audit ID. When a fix lands,
// the sweep reports the entry as stale and it is deleted here.
//
// An entry matches a sweep finding when every field it sets matches:
//   kind    'scroll' | 'past-edge' | 'clipped' | 'axe' | 'console' | 'font'
//   page    pageKey ("guest /about") or a RegExp over it
//   langs   default: all three
//   themes  default: both
//   widths  default: any
//   match   RegExp over the finding's detail
//   rule    axe rule id
//   optional  true: allowed but not required to show (sizes within a pixel or
//             two of fitting, which can differ between machines)

// axe rules that fail on (nearly) every page today. Turned off everywhere until
// the restyle PRs fix them; each one is then switched back on.
export const AXE_OFF_EVERYWHERE = [
  'color-contrast',                 // X-1
  'label-content-name-mismatch',    // X-2
  'landmark-no-duplicate-banner',   // X-4
  'landmark-unique',                // X-4
];

// Pages that have been restyled: colour contrast is checked on them again.
export const CONTRAST_CHECKED = ['guest /', 'guest /marketplace', 'owner /landowner/dashboard'];

const TOOL_PAGES = /^guest \/(crop-recommendation|crop-guidance|wx|yield-price)$/;
const ADMIN_NO_H1 = /^admin \/admin\/(?!dashboard$)/;

export const KNOWN = [
  // ── Layout ──
  { id: 'G1', kind: 'scroll', page: 'guest /crop-recommendation', langs: ['ta'], widths: [390, 768] },
  { id: 'G1', kind: 'past-edge', page: 'guest /crop-recommendation', langs: ['ta'], widths: [390, 768] },
  { id: 'G2', kind: 'scroll', page: 'guest /crop-guidance', langs: ['ta'], widths: [390] },
  { id: 'G2', kind: 'past-edge', page: 'guest /crop-guidance', langs: ['ta'], widths: [390], match: /cg2-get/ },
  { id: 'A1', kind: 'scroll', page: 'admin /admin/feedback', langs: ['ta'], widths: [390] },
  { id: 'A1', kind: 'past-edge', page: 'admin /admin/feedback', langs: ['ta'], widths: [390], match: /^button/ },
  // ── Clipped text ──
  { id: 'L4', kind: 'clipped', page: /^owner \/landowner\/farms\/(add|edit\/)/, langs: ['en', 'ta'], match: /crop-picker__item-name/ },
  { id: 'L5', kind: 'clipped', page: 'owner /landowner/crops/add', langs: ['ta'], match: /csel__label/ },
  { id: 'A4', kind: 'clipped', page: 'admin /admin/dashboard', match: /dash-bars__label/ },
  { id: 'A5', kind: 'clipped', page: 'admin /admin/users', langs: ['ta'], widths: [390], match: /csel__label/, optional: true },  // font-width dependent
  { id: 'T1', kind: 'clipped', page: TOOL_PAGES, match: /^(b|small) / },
  { id: 'L7', kind: 'clipped', page: 'owner /landowner/farms', match: /^strong / },
  { id: 'L8', kind: 'clipped', page: 'owner /landowner/farms/add', langs: ['ta'], match: /csel__label/ },
  { id: 'L8', kind: 'clipped', page: 'owner /landowner/farms/add', langs: ['si'], match: /csel__label/, optional: true },
  // L9 and A10 depend on font widths, so they show in CI (Linux) and not on every PC.
  { id: 'L9', kind: 'scroll', page: 'owner /landowner/crops', widths: [390], optional: true },
  { id: 'L9', kind: 'past-edge', page: 'owner /landowner/crops', widths: [390], match: /crop-status-tabs|crop-search/, optional: true },
  { id: 'A10', kind: 'scroll', page: 'admin /admin/users', widths: [390], optional: true },
  { id: 'A10', kind: 'past-edge', page: 'admin /admin/users', widths: [390], match: /^input/, optional: true },
  // ── Accessibility (axe) ──
  { id: 'X-3', kind: 'axe', page: /^(owner \/landowner|trader \/trader)\/settings$/, rule: 'label' },
  { id: 'X-5', kind: 'axe', page: /^(owner \/landowner|trader \/trader)\/settings$/, rule: 'page-has-heading-one' },
  { id: 'X-5', kind: 'axe', page: ADMIN_NO_H1, rule: 'page-has-heading-one' },
  { id: 'X-6', kind: 'axe', rule: 'heading-order',
    page: /^(guest \/(|about|contact|crop-guidance|crop-recommendation)|owner \/landowner\/farms\/:farm)$/ },
  // Footer headings: only flagged while the marketplace has no listings (CI), so not required to show.
  { id: 'X-6', kind: 'axe', rule: 'heading-order', page: /^(guest|owner|trader) \/marketplace$/, optional: true },
  // X-9: icon-only delete button, present once any listing exists.
  { id: 'X-9', kind: 'axe', page: /^(owner|trader) \/marketplace$/, rule: 'button-name', optional: true },
];

function applies(k, key) {
  const pageOk = k.page instanceof RegExp ? k.page.test(key.page) : k.page === key.page;
  return pageOk && (!k.langs || k.langs.includes(key.lang));
}

function matches(k, f) {
  return k.kind === f.kind
    && (!k.themes || k.themes.includes(f.theme))
    && (!k.widths || k.widths.includes(f.width))
    && (!k.match || k.match.test(f.detail))
    && (!k.rule || k.rule === f.rule);
}

export function matchKnown(known, key, findings) {
  const here = known.filter(k => applies(k, key));
  const used = new Set();
  const unexpected = [];
  for (const f of findings) {
    const k = here.find(entry => matches(entry, f));
    if (k) used.add(k);
    else unexpected.push(`${f.kind} ${f.theme} ${f.width || ''} ${f.detail}`.replace(/\s+/g, ' '));
  }
  const stale = here.filter(k => !k.optional && !used.has(k)).map(k => `${k.id} (${k.kind})`);
  return { unexpected, stale };
}
