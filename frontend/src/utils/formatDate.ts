// Dates the Sri Lankan way (day before month). Browsers have patchy Sinhala and
// Tamil date data (Chrome falls back to English for si-LK), so the names are listed here.
const NAMES = {
  en: {
    months: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    monthsShort: [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ],
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    daysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  },
  si: {
    months: [
      'ජනවාරි',
      'පෙබරවාරි',
      'මාර්තු',
      'අප්‍රේල්',
      'මැයි',
      'ජූනි',
      'ජූලි',
      'අගෝස්තු',
      'සැප්තැම්බර්',
      'ඔක්තෝබර්',
      'නොවැම්බර්',
      'දෙසැම්බර්',
    ],
    monthsShort: [
      'ජන.',
      'පෙබ.',
      'මාර්තු',
      'අප්‍රේල්',
      'මැයි',
      'ජූනි',
      'ජූලි',
      'අගෝ.',
      'සැප්.',
      'ඔක්.',
      'නොවැ.',
      'දෙසැ.',
    ],
    days: ['ඉරිදා', 'සඳුදා', 'අඟහරුවාදා', 'බදාදා', 'බ්‍රහස්පතින්දා', 'සිකුරාදා', 'සෙනසුරාදා'],
    daysShort: ['ඉරිදා', 'සඳුදා', 'අඟහ.', 'බදාදා', 'බ්‍රහ.', 'සිකු.', 'සෙන.'],
  },
  ta: {
    months: [
      'ஜனவரி',
      'பெப்ரவரி',
      'மார்ச்',
      'ஏப்ரல்',
      'மே',
      'ஜூன்',
      'ஜூலை',
      'ஆகஸ்ட்',
      'செப்டெம்பர்',
      'ஒக்டோபர்',
      'நவம்பர்',
      'டிசம்பர்',
    ],
    monthsShort: [
      'ஜன.',
      'பெப்.',
      'மார்.',
      'ஏப்.',
      'மே',
      'ஜூன்',
      'ஜூலை',
      'ஆக.',
      'செப்.',
      'ஒக்.',
      'நவ.',
      'டிச.',
    ],
    days: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'],
    daysShort: ['ஞாயி.', 'திங்.', 'செவ்.', 'புத.', 'வியா.', 'வெள்.', 'சனி'],
  },
};

// <html lang> can hold anything, so an unknown language falls back to English.
export type Lang = string | null | undefined;
export type DateInput = string | number | Date | null | undefined;

const names = (lang: Lang) => NAMES[lang as keyof typeof NAMES] || NAMES.en;
const pad = (n: number) => String(n).padStart(2, '0');

// A date-only string ("2026-12-06") is a calendar day: new Date() would read it as
// UTC and can show the day before.
export function toDate(value: DateInput): Date | null {
  const day = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = day
    ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    : new Date(value ?? NaN);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** 06/12/2026 */
export function formatDate(value: DateInput): string {
  const d = toDate(value);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '—';
}

/** 06/12/2026, 14:05 */
export function formatDateTime(value: DateInput): string {
  const d = toDate(value);
  return d ? `${formatDate(d)}, ${pad(d.getHours())}:${pad(d.getMinutes())}` : '—';
}

/** 6 Dec */
export function formatDayMonth(value: DateInput, lang?: Lang): string {
  const d = toDate(value);
  return d ? `${d.getDate()} ${names(lang).monthsShort[d.getMonth()]}` : '';
}

/** December 2026 */
export function formatMonthYear(value: DateInput, lang?: Lang): string {
  const d = toDate(value);
  return d ? `${names(lang).months[d.getMonth()]} ${d.getFullYear()}` : '';
}

/** Sunday, 6 December (add { year: true } for the year) */
export function formatLongDate(
  value: DateInput,
  lang?: Lang,
  { year = false }: { year?: boolean } = {},
): string {
  const d = toDate(value);
  if (!d) return '';
  const n = names(lang);
  return `${n.days[d.getDay()]}, ${d.getDate()} ${n.months[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ''}`;
}

/** Sun */
export function formatWeekdayShort(value: DateInput, lang?: Lang): string {
  const d = toDate(value);
  return d ? (names(lang).daysShort[d.getDay()] ?? '') : '';
}
