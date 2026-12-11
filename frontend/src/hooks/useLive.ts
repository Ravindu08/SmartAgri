import { useEffect, useRef, useSyncExternalStore } from 'react';
import { isLive, subscribeLive, subscribeLiveStatus, type LiveType } from '../services/live';

// While the socket is up, pages still look now and then: a server without Redis
// cannot pass on what its worker changed.
export const SAFETY_POLL_MS = 60_000;

// One action often sends several signals; fetch once.
const GATHER_MS = 150;

/** Calls `onChange` when something of these kinds changed, and after a reconnect. */
export function useLiveEvents(types: LiveType[], onChange: () => void, enabled = true): void {
  const latest = useRef({ types, onChange });
  useEffect(() => {
    latest.current = { types, onChange };
  });

  useEffect(() => {
    if (!enabled) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeLive((type) => {
      if (type !== 'resync' && !latest.current.types.includes(type)) return;
      timer ??= setTimeout(() => {
        timer = undefined;
        latest.current.onChange();
      }, GATHER_MS);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [enabled]);
}

/** The poll interval to use: the page's own when offline, a slow one when live. */
export function useLivePoll(offlineMs: number): number {
  const live = useSyncExternalStore(subscribeLiveStatus, isLive);
  return live ? Math.max(offlineMs, SAFETY_POLL_MS) : offlineMs;
}
