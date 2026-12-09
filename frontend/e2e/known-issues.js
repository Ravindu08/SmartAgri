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

// Nothing is listed today: every audit finding the sweep can see is fixed.
export const KNOWN = [];

function applies(k, key) {
  const pageOk = k.page instanceof RegExp ? k.page.test(key.page) : k.page === key.page;
  return pageOk && (!k.langs || k.langs.includes(key.lang));
}

function matches(k, f) {
  return (
    k.kind === f.kind &&
    (!k.themes || k.themes.includes(f.theme)) &&
    (!k.widths || k.widths.includes(f.width)) &&
    (!k.match || k.match.test(f.detail)) &&
    (!k.rule || k.rule === f.rule)
  );
}

export function matchKnown(known, key, findings) {
  const here = known.filter((k) => applies(k, key));
  const used = new Set();
  const unexpected = [];
  for (const f of findings) {
    const k = here.find((entry) => matches(entry, f));
    if (k) used.add(k);
    else unexpected.push(`${f.kind} ${f.theme} ${f.width || ''} ${f.detail}`.replace(/\s+/g, ' '));
  }
  const stale = here.filter((k) => !k.optional && !used.has(k)).map((k) => `${k.id} (${k.kind})`);
  return { unexpected, stale };
}
