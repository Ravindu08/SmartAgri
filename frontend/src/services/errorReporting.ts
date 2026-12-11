// Error tracking, off unless the site was built with VITE_SENTRY_DSN. Without it the
// build holds none of the library, so a slow phone downloads nothing extra.
let send: Promise<(error: unknown) => void> | undefined;

export function startErrorReporting(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  const tunnel = `${import.meta.env.VITE_API_URL || ''}/api/error-report`;
  send = import('./sentry').then((sentry) => sentry.start(dsn, tunnel));
  // A report that cannot be loaded must never break the page.
  send.catch(() => {});
}

/** For errors the browser never sees as uncaught, such as one a page's error boundary caught. */
export function reportError(error: unknown): void {
  send?.then((capture) => capture(error)).catch(() => {});
}
