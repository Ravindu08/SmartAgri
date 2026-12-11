// The error-tracking library itself, in its own chunk: errorReporting.ts loads it only
// when a DSN was built in. Reports go to our backend (`tunnel`), which passes them on,
// so the content security policy stays 'self' and Sentry never sees a visitor's address.
import { captureException, init } from '@sentry/browser';
import { scrubEvent } from '../utils/scrubReport';

export function start(dsn: string, tunnel: string): (error: unknown) => void {
  init({
    dsn,
    tunnel,
    release: import.meta.env.VITE_RELEASE || undefined,
    environment: import.meta.env.MODE,
    maxBreadcrumbs: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    // Errors only: no "someone opened the site" session pings.
    integrations: (defaults) => defaults.filter((i) => i.name !== 'BrowserSession'),
    beforeSend: (event) => scrubEvent(event),
  });
  return (error) => {
    captureException(error);
  };
}
