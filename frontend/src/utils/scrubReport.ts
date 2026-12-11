// What is taken out of a browser error report before it leaves the page. The server
// does the same for its own reports (backend/app/core/observability.py).
const PRIVATE: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]'],
  [/((?:token|code|ticket|password)=)[^&\s"']+/gi, '$1[removed]'],
  [/(?<![\w.])(?:\+94[ -]?|0)\d{2}[ -]?\d{3}[ -]?\d{4}(?![\w.])/g, '[phone]'],
];

export const scrubText = (text: string): string =>
  PRIVATE.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), text);

const withoutQuery = (url: string): string => url.split(/[?#]/)[0] ?? '';

interface Report {
  request?: { url?: string };
  message?: string;
  exception?: { values?: { value?: string }[] };
  user?: unknown;
  extra?: unknown;
  breadcrumbs?: unknown;
}

export function scrubEvent<T extends Report>(event: T): T {
  // The page's path, never its query (a reset link's token) or the page it came from.
  if (event.request) event.request = { url: withoutQuery(event.request.url ?? '') };
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;
  if (event.message) event.message = scrubText(event.message);
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = scrubText(value.value);
  }
  return event;
}
