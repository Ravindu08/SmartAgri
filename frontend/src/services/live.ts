// Live updates. One socket for the whole app, opened while something on screen is
// listening. A signal only says what kind of thing changed; the listener fetches it
// through the normal API. Without a socket the pages poll as they always did.

import { createWsTicket, liveSocketUrl, onSessionCleared } from './api';

export type LiveType =
  | 'notification.created'
  | 'order.created'
  | 'order.status_changed'
  | 'negotiation.message'
  | 'listing.updated'
  | 'job.finished';

// 'resync' follows a reconnect: signals may have been missed, so everyone looks again.
type Signal = LiveType | 'resync';

export const ORDER_EVENTS: LiveType[] = ['order.created', 'order.status_changed'];

// The server sends something at least every 30 s. Longer silence means a dead
// connection the browser has not noticed.
const SILENCE_MS = 75_000;
const MAX_RETRY_MS = 30_000;
// Moving between layouts drops the last listener for a moment. Keep the socket.
const IDLE_CLOSE_MS = 2_000;

const listeners = new Set<(type: Signal) => void>();
const statusListeners = new Set<() => void>();

let socket: WebSocket | null = null;
let opening = false;
let connected = false;
let missed = false; // something may have happened while no socket was open
let retryMs = 1_000;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let silenceTimer: ReturnType<typeof setTimeout> | undefined;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let generation = 0; // raised by close(), so a late ticket or socket is ignored

function setConnected(value: boolean): void {
  if (connected === value) return;
  connected = value;
  statusListeners.forEach((listener) => listener());
}

function emit(type: Signal): void {
  listeners.forEach((listener) => listener(type));
}

function watchSilence(ws: WebSocket): void {
  clearTimeout(silenceTimer);
  silenceTimer = setTimeout(() => ws.close(), SILENCE_MS);
}

function retryLater(): void {
  missed = true;
  if (!listeners.size) return;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    void open();
  }, retryMs);
  retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
}

async function open(): Promise<void> {
  if (socket || opening || typeof WebSocket === 'undefined') return;
  opening = true;
  const mine = generation;
  let ticket: string;
  try {
    ({ ticket } = await createWsTicket());
  } catch {
    if (mine === generation) {
      opening = false;
      retryLater();
    }
    return;
  }
  if (mine !== generation) return;
  opening = false;
  const ws = new WebSocket(liveSocketUrl());
  socket = ws;
  watchSilence(ws);
  ws.onopen = () => ws.send(JSON.stringify({ ticket }));
  ws.onmessage = (event: MessageEvent<string>) => {
    if (socket !== ws) return;
    watchSilence(ws);
    const { type } = JSON.parse(event.data) as { type: Signal | 'ready' | 'ping' };
    if (type === 'ready') {
      retryMs = 1_000;
      setConnected(true);
      if (missed) emit('resync');
      missed = false;
    } else if (type !== 'ping') {
      emit(type);
    }
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    clearTimeout(silenceTimer);
    setConnected(false);
    // A new ticket also settles a refused one: asking for it refreshes the
    // session, or signs out.
    retryLater();
  };
}

export function closeLive(): void {
  generation += 1;
  opening = false;
  missed = false;
  retryMs = 1_000;
  clearTimeout(retryTimer);
  clearTimeout(silenceTimer);
  clearTimeout(idleTimer);
  retryTimer = idleTimer = undefined;
  const ws = socket;
  socket = null;
  ws?.close();
  setConnected(false);
}

onSessionCleared(closeLive);

if (typeof window !== 'undefined') {
  // Back online: do not sit out the rest of the backoff.
  window.addEventListener('online', () => {
    if (retryTimer === undefined) return;
    clearTimeout(retryTimer);
    retryTimer = undefined;
    retryMs = 1_000;
    void open();
  });
}

export function subscribeLive(listener: (type: Signal) => void): () => void {
  listeners.add(listener);
  clearTimeout(idleTimer);
  if (retryTimer === undefined) void open();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) idleTimer = setTimeout(closeLive, IDLE_CLOSE_MS);
  };
}

export function isLive(): boolean {
  return connected;
}

export function subscribeLiveStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}
