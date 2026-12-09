// "2h ago" / "Just now" / "3d ago" style relative timestamps for notification lists.
import { formatDayMonth } from './formatDate';

const TEXT = {
  en: {
    now: 'Just now',
    s: (n) => `${n}s ago`,
    m: (n) => `${n}m ago`,
    h: (n) => `${n}h ago`,
    d: (n) => `${n}d ago`,
    w: (n) => `${n}w ago`,
  },
  si: {
    now: 'දැන්',
    s: (n) => `තත්පර ${n}කට පෙර`,
    m: (n) => `මිනිත්තු ${n}කට පෙර`,
    h: (n) => `පැය ${n}කට පෙර`,
    d: (n) => `දින ${n}කට පෙර`,
    w: (n) => `සති ${n}කට පෙර`,
  },
  ta: {
    now: 'இப்போது',
    s: (n) => `${n} வினாடி முன்`,
    m: (n) => `${n} நிமிடம் முன்`,
    h: (n) => `${n} மணி முன்`,
    d: (n) => `${n} நாள் முன்`,
    w: (n) => `${n} வாரம் முன்`,
  },
};

// <html lang> always carries the language in use (see AppContext).
export function relativeTime(isoString, lang = globalThis.document?.documentElement.lang) {
  if (!isoString) return '';
  const then = new Date(isoString).getTime();
  if (Number.isNaN(then)) return '';
  const t = TEXT[lang] || TEXT.en;
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));

  if (diffSec < 30) return t.now;
  if (diffSec < 60) return t.s(diffSec);
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t.m(diffMin);
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return t.h(diffHr);
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return t.d(diffDay);
  const diffWeek = Math.floor(diffDay / 7);
  if (diffWeek < 5) return t.w(diffWeek);
  return formatDayMonth(isoString, lang);
}
