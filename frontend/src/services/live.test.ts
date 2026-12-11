/**
 * The live-update socket: when it opens, what it passes on, and how it recovers.
 * The socket, the ticket request and the clock are all fakes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  createWsTicket: vi.fn(),
  liveSocketUrl: () => 'ws://test/ws',
  cleared: [] as (() => void)[],
}));
vi.mock('./api', () => ({
  createWsTicket: api.createWsTicket,
  liveSocketUrl: api.liveSocketUrl,
  onSessionCleared: (listener: () => void) => api.cleared.push(listener),
}));

class FakeSocket {
  static all: FakeSocket[] = [];
  sent: string[] = [];
  closed = false;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    this.onclose?.();
  }
  say(type: string) {
    this.onmessage?.({ data: JSON.stringify({ type }) });
  }
}

let live: typeof import('./live');
const last = () => FakeSocket.all[FakeSocket.all.length - 1]!;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  FakeSocket.all = [];
  api.cleared.length = 0;
  api.createWsTicket.mockReset().mockResolvedValue({ ticket: 't1' });
  vi.stubGlobal('WebSocket', FakeSocket);
  live = await import('./live');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the live socket', () => {
  it('sends its ticket first, never in the address', async () => {
    live.subscribeLive(() => {});
    await wait(0);
    expect(last().url).toBe('ws://test/ws');
    last().onopen?.();
    expect(last().sent).toEqual([JSON.stringify({ ticket: 't1' })]);
  });

  it('is live after "ready" and passes on signals, but not heartbeats', async () => {
    const seen: string[] = [];
    live.subscribeLive((type) => seen.push(type));
    await wait(0);
    expect(live.isLive()).toBe(false);
    last().say('ready');
    expect(live.isLive()).toBe(true);
    last().say('ping');
    last().say('order.created');
    expect(seen).toEqual(['order.created']);
  });

  it('reconnects with a longer wait each time, then asks everyone to look again', async () => {
    const seen: string[] = [];
    live.subscribeLive((type) => seen.push(type));
    await wait(0);
    last().say('ready');
    last().close();
    expect(live.isLive()).toBe(false);
    await wait(999);
    expect(FakeSocket.all).toHaveLength(1);
    await wait(1);
    expect(FakeSocket.all).toHaveLength(2);
    last().close();
    await wait(1_999);
    expect(FakeSocket.all).toHaveLength(2);
    await wait(1);
    last().say('ready');
    expect(seen).toEqual(['resync']);
  });

  it('tries again when no ticket can be had', async () => {
    api.createWsTicket.mockRejectedValueOnce(new Error('offline'));
    live.subscribeLive(() => {});
    await wait(0);
    expect(FakeSocket.all).toHaveLength(0);
    await wait(1_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('drops a connection that has gone silent', async () => {
    live.subscribeLive(() => {});
    await wait(0);
    last().say('ready');
    await wait(74_000);
    last().say('ping');
    await wait(74_000);
    expect(FakeSocket.all).toHaveLength(1);
    await wait(1_000);
    expect(FakeSocket.all[0]!.closed).toBe(true);
  });

  it('closes soon after the last listener leaves, and not between two pages', async () => {
    const leave = live.subscribeLive(() => {});
    await wait(0);
    leave();
    const leaveAgain = live.subscribeLive(() => {});
    await wait(5_000);
    expect(last().closed).toBe(false);
    leaveAgain();
    await wait(5_000);
    expect(last().closed).toBe(true);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('closes at once when the sign-in ends, even while a ticket is on its way', async () => {
    live.subscribeLive(() => {});
    await wait(0);
    api.cleared.forEach((end) => end());
    expect(last().closed).toBe(true);
    await wait(60_000);
    expect(FakeSocket.all).toHaveLength(1);

    let give: (value: { ticket: string }) => void = () => {};
    api.createWsTicket.mockReturnValueOnce(new Promise((resolve) => (give = resolve)));
    live.subscribeLive(() => {});
    api.cleared.forEach((end) => end());
    give({ ticket: 'late' });
    await wait(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
