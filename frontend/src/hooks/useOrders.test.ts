import { describe, expect, it } from 'vitest';
import { orderList } from './useOrders';

describe('orderList', () => {
  it('returns the same array while the data is the same', () => {
    const rows = [{ id: 1 }];
    expect(orderList(rows)).toBe(rows);
  });

  it('returns one shared empty list while loading or after a bad answer', () => {
    // A new [] on every render made the useMemo below it run on every render.
    const loading = orderList(undefined);
    expect(loading).toEqual([]);
    expect(orderList(null)).toBe(loading);
    expect(orderList({ detail: 'nope' })).toBe(loading);
  });

  it('cannot be changed by a page', () => {
    expect(Object.isFrozen(orderList(undefined))).toBe(true);
  });
});
