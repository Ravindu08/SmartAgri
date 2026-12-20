import useSWR from 'swr';
import { request } from '../services/api';
import { useLivePoll } from './useLive';

export const ORDERS_URL = '/api/marketplace/orders';

// One shared, frozen empty list: a fresh [] on every render made any useMemo that depends on the
// list run on every render while the orders were loading.
const NO_ORDERS: readonly never[] = Object.freeze([]);

/** The rows when the answer is a list, otherwise one shared empty list. */
export function orderList<T = Record<string, unknown>>(data: unknown): readonly T[] {
  return Array.isArray(data) ? (data as T[]) : NO_ORDERS;
}

const fetcher = (url: string) => request(url);

/**
 * The signed-in user's orders, refreshed every `offlineMs` while the live socket is down
 * (see useLivePoll). Orders where the user is buyer and seller both come back.
 */
export function useOrders(offlineMs: number) {
  const refreshInterval = useLivePoll(offlineMs);
  const { data, isLoading } = useSWR(ORDERS_URL, fetcher, { refreshInterval });
  return { orders: orderList<any>(data), isLoading }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
