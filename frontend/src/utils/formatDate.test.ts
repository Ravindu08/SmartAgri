import { describe, it, expect } from 'vitest';
import { formatDate, formatDayMonth, formatLongDate, formatDateTime } from './formatDate';

describe('formatDate', () => {
  it('puts the day before the month', () => {
    expect(formatDate('2026-12-06')).toBe('06/12/2026');
    expect(formatDateTime('2026-12-06T14:05:00')).toBe('06/12/2026, 14:05');
  });
  it('uses our own Sinhala and Tamil month names', () => {
    expect(formatDayMonth('2026-12-06', 'si')).toBe('6 දෙසැ.');
    expect(formatLongDate('2026-12-06', 'ta', { year: true })).toBe('ஞாயிறு, 6 டிசம்பர் 2026');
  });
  it('shows a dash for a missing date', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not a date')).toBe('—');
  });
});
