// Words for values the server stores as English codes or sentences. Translating on
// screen (not in the database) also covers rows written before this existed.
import { DISTRICT_LABELS } from '../data/translations';
import type { Lang } from './formatDate';

type Translated = 'en' | 'si' | 'ta';
// A table of words per language. Anything not listed falls back to English.
const pick = <T>(map: { en: T } & Partial<Record<Translated, T>>, lang: Lang): T =>
  (map as Record<string, T | undefined>)[String(lang)] || map.en;
// A sentence builder: gets the parts captured from the saved English text.
type Sentence = (...parts: string[]) => string;
type Sentences = Partial<Record<Translated, Sentence>>;
type Rule = [RegExp, Sentences];
// Words for a code or title, per language (English is the code itself, so it is left out).
type WordTable = Partial<Record<string, Record<string, string>>>;
const lookup = (table: WordTable, lang: Lang, key: unknown): string | undefined =>
  table[String(lang)]?.[String(key)];

const ROLES: Record<Translated, Record<string, string>> = {
  en: { 'Land Owner': 'Land Owner', Trader: 'Trader', Admin: 'Admin' },
  si: { 'Land Owner': 'ඉඩම් හිමිකරු', Trader: 'වෙළෙන්දා', Admin: 'පරිපාලක' },
  ta: { 'Land Owner': 'நில உரிமையாளர்', Trader: 'வணிகர்', Admin: 'நிர்வாகி' },
};
export const roleLabel = (role: string, lang: Lang) => pick(ROLES, lang)[role] || role;

const FEEDBACK_TYPES: Record<Translated, Record<string, string>> = {
  en: { feedback: 'Feedback', complaint: 'Complaint', bug: 'Bug' },
  si: { feedback: 'ප්‍රතිචාර', complaint: 'පැමිණිල්ල', bug: 'දෝෂය' },
  ta: { feedback: 'கருத்து', complaint: 'புகார்', bug: 'பிழை' },
};
export const feedbackTypeLabel = (type: string, lang: Lang) =>
  pick(FEEDBACK_TYPES, lang)[type] || type;

const FEEDBACK_STATUS: Record<Translated, Record<string, string>> = {
  en: { open: 'Open', resolved: 'Resolved' },
  si: { open: 'විවෘත', resolved: 'විසඳා ඇත' },
  ta: { open: 'திறந்தது', resolved: 'தீர்க்கப்பட்டது' },
};
export const feedbackStatusLabel = (status: string, lang: Lang) =>
  pick(FEEDBACK_STATUS, lang)[status] || status;

/** "packs" → "pack", for prices ("Rs. 900/pack"). */
export const singularUnit = (unit?: string | null) =>
  String(unit || 'unit')
    .replace(/(box)es$/i, '$1')
    .replace(/^([a-z]{3,})s$/i, '$1');

// Selling units, in the words agreed with the owner (2026-12-20). kg and L stay as written.
const UNIT_WORDS: Record<'si' | 'ta', Record<string, string>> = {
  si: {
    bag: 'බෑගය',
    crate: 'ක්‍රේට්ටුව',
    quintal: 'ක්වින්ටලය',
    ton: 'ටොන්',
    box: 'පෙට්ටිය',
    packet: 'පැකට්ටුව',
    bottle: 'බෝතලය',
    unit: 'ඒකකය',
  },
  ta: {
    bag: 'பை',
    crate: 'பெட்டி',
    quintal: 'குவிண்டால்',
    ton: 'டன்',
    box: 'அட்டைப்பெட்டி',
    packet: 'பாக்கெட்',
    bottle: 'பாட்டில்',
    unit: 'அலகு',
  },
};

/** A selling unit as shown on screen: "bags" → "බෑගය" in Sinhala. English is returned as stored. */
export const unitLabel = (unit: string | null | undefined, lang: Lang) => {
  const raw = String(unit ?? '');
  if (!raw) return raw;
  const words = UNIT_WORDS[String(lang) as 'si' | 'ta'];
  return words?.[singularUnit(raw).toLowerCase()] || raw;
};

const district = (name: string, lang: 'si' | 'ta') =>
  (DISTRICT_LABELS as Record<string, Record<string, string>>)[lang]?.[name] || name;

/** Bell icons for the messages the app sends on its own (services/alerts.py). */
const ALERT_ICONS: Record<string, string> = {
  weather_rain: '🌧️',
  weather_heat: '🌡️',
  weather_dry: '🏜️',
  weather_blight: '🍂',
  weather_storm_danger: '⛈️',
  order_expiring: '⏳',
  order_cancelled: '🚫',
  order_expired: '⌛',
  new_offer: '💰',
  order_message: '💬',
  listing_removed: '📦',
  trader_digest: '🧺',
};
export const alertIcon = (type: string) => ALERT_ICONS[type] || '🔔';

// ── Notifications ────────────────────────────────────────────────────────────
// Each rule matches the English title the backend saves (routers/marketplace,
// payments, ratings, admin). The captured part is the user's own text.
const NOTIFICATION_RULES: Rule[] = [
  [
    /^New purchase request — (.*)$/s,
    { si: (x) => `නව මිලදී ගැනීමේ ඉල්ලීමක් — ${x}`, ta: (x) => `புதிய கொள்முதல் கோரிக்கை — ${x}` },
  ],
  [/^Counter-Offer — (.*)$/s, { si: (x) => `ප්‍රති-දීමනාවක් — ${x}`, ta: (x) => `எதிர் விலை — ${x}` }],
  [
    /^Order Cancelled — (.*)$/s,
    { si: (x) => `ඇණවුම අවලංගු කළා — ${x}`, ta: (x) => `ஆர்டர் ரத்து செய்யப்பட்டது — ${x}` },
  ],
  [
    /^Order Expired — (.*)$/s,
    { si: (x) => `ඇණවුම කල් ඉකුත් විය — ${x}`, ta: (x) => `ஆர்டர் காலாவதியானது — ${x}` },
  ],
  [
    /^New Offer — (.*)$/s,
    { si: (x) => `නව මිල යෝජනාවක් — ${x}`, ta: (x) => `புதிய விலை முன்மொழிவு — ${x}` },
  ],
  [/^New Message — (.*)$/s, { si: (x) => `නව පණිවිඩයක් — ${x}`, ta: (x) => `புதிய செய்தி — ${x}` }],
  [
    /^Listing Removed — (.*)$/s,
    { si: (x) => `ලැයිස්තුව ඉවත් කළා — ${x}`, ta: (x) => `பட்டியல் அகற்றப்பட்டது — ${x}` },
  ],
  [
    /^Order Confirmed — (.*)$/s,
    { si: (x) => `ඇණවුම තහවුරු කළා — ${x}`, ta: (x) => `ஆர்டர் உறுதிப்படுத்தப்பட்டது — ${x}` },
  ],
  [
    /^Order Rejected — (.*)$/s,
    { si: (x) => `ඇණවුම ප්‍රතික්ෂේප කළා — ${x}`, ta: (x) => `ஆர்டர் நிராகரிக்கப்பட்டது — ${x}` },
  ],
  [
    /^Order Delivered — (.*)$/s,
    { si: (x) => `ඇණවුම භාර දුන්නා — ${x}`, ta: (x) => `ஆர்டர் வழங்கப்பட்டது — ${x}` },
  ],
  [
    /^Order Completed — (.*)$/s,
    { si: (x) => `ඇණවුම සම්පූර්ණයි — ${x}`, ta: (x) => `ஆர்டர் முடிந்தது — ${x}` },
  ],
  [
    /^Payment received — (.*)$/s,
    { si: (x) => `ගෙවීම ලැබුණා — ${x}`, ta: (x) => `கட்டணம் பெறப்பட்டது — ${x}` },
  ],
  [
    /^You received a (\d)★ rating$/,
    { si: (x) => `ඔබට ${x}★ ඇගයීමක් ලැබුණා`, ta: (x) => `உங்களுக்கு ${x}★ மதிப்பீடு கிடைத்தது` },
  ],
  [
    /^Reply to your feedback — (.*)$/s,
    { si: (x) => `ඔබේ ප්‍රතිචාරයට පිළිතුරක් — ${x}`, ta: (x) => `உங்கள் கருத்துக்கு பதில் — ${x}` },
  ],
  [
    /^Heavy rain tomorrow — (.*)$/,
    {
      si: (d) => `හෙට තද වැසි — ${district(d, 'si')}`,
      ta: (d) => `நாளை கனமழை — ${district(d, 'ta')}`,
    },
  ],
  [
    /^Very hot weather — (.*)$/,
    {
      si: (d) => `අධික උණුසුම් කාලගුණයක් — ${district(d, 'si')}`,
      ta: (d) => `கடும் வெப்பம் — ${district(d, 'ta')}`,
    },
  ],
  [
    /^Dry spell — (.*)$/,
    {
      si: (d) => `වියළි කාලයක් — ${district(d, 'si')}`,
      ta: (d) => `வறட்சிக் காலம் — ${district(d, 'ta')}`,
    },
  ],
  [
    /^Blight risk — (.*)$/,
    {
      si: (d) => `අංගමාර රෝග අවදානමක් — ${district(d, 'si')}`,
      ta: (d) => `கருகல் நோய் அபாயம் — ${district(d, 'ta')}`,
    },
  ],
  [
    /^Heavy rain within hours — (.*)$/,
    {
      si: (d) => `පැය කිහිපයකින් තද වැසි — ${district(d, 'si')}`,
      ta: (d) => `சில மணி நேரத்தில் கனமழை — ${district(d, 'ta')}`,
    },
  ],
  [
    /^Order expiring soon — (.*)$/s,
    {
      si: (x) => `ඇණවුම කල් ඉකුත් වීමට ආසන්නයි — ${x}`,
      ta: (x) => `ஆர்டர் விரைவில் காலாவதியாகிறது — ${x}`,
    },
  ],
  [
    /^New listings this week$/,
    { si: () => 'මෙම සතියේ නව ලැයිස්තු', ta: () => 'இந்த வாரத்தின் புதிய பட்டியல்கள்' },
  ],
];

const BODY_RULES: Rule[] = [
  [
    /^About (\d+) mm of rain is forecast\. Do not apply fertiliser today\.$/,
    {
      si: (mm) => `මි.මී. ${mm}ක පමණ වැසියක් අපේක්ෂා කෙරේ. අද පොහොර නොයොදන්න.`,
      ta: (mm) => `சுமார் ${mm} மி.மீ மழை எதிர்பார்க்கப்படுகிறது. இன்று உரம் இடாதீர்கள்.`,
    },
  ],
  [
    /^Up to (\d+)°C is forecast\. Water early in the morning or in the evening\.$/,
    {
      si: (c) => `${c}°C දක්වා අපේක්ෂා කෙරේ. උදේ පාන්දර හෝ සවස් වරුවේ වතුර දමන්න.`,
      ta: (c) => `${c}°C வரை எதிர்பார்க்கப்படுகிறது. அதிகாலையில் அல்லது மாலையில் நீர் பாய்ச்சவும்.`,
    },
  ],
  [
    /^Less than (\d+) mm of rain in the last (\d+) days\. Check that your crops have enough water\.$/,
    {
      si: (mm, days) =>
        `පසුගිය දින ${days} තුළ වැසි මි.මී. ${mm}ට වඩා අඩුයි. ඔබේ බෝගවලට ප්‍රමාණවත් ජලය ඇත්දැයි බලන්න.`,
      ta: (mm, days) =>
        `கடந்த ${days} நாட்களில் ${mm} மி.மீ-க்கும் குறைவான மழை. உங்கள் பயிர்களுக்குப் போதுமான நீர் உள்ளதா எனப் பாருங்கள்.`,
    },
  ],
  [
    /^Very humid days\. Check leaves for spots and keep them dry\.$/,
    {
      si: () => 'ඉතා තෙතමනය සහිත දින. කොළවල පුල්ලි ඇත්දැයි බලා ඒවා වියළිව තබන්න.',
      ta: () =>
        'மிகவும் ஈரப்பதமான நாட்கள். இலைகளில் புள்ளிகள் உள்ளனவா எனப் பார்த்து, அவற்றை உலர்வாக வைத்திருங்கள்.',
    },
  ],
  [
    /^About (\d+) mm in (\d+) hours is forecast\. Check your drains\.$/,
    {
      si: (mm, h) => `පැය ${h}ක් තුළ මි.මී. ${mm}ක පමණ වැසියක් අපේක්ෂා කෙරේ. කාණු පරීක්ෂා කරන්න.`,
      ta: (mm, h) =>
        `${h} மணி நேரத்தில் சுமார் ${mm} மி.மீ மழை எதிர்பார்க்கப்படுகிறது. வடிகால்களைச் சரிபாருங்கள்.`,
    },
  ],
  [
    /^It will be cancelled within a day unless you respond\.$/,
    {
      si: () => 'ඔබ පිළිතුරු නොදුන්නොත් එය දිනක් ඇතුළත අවලංගු වේ.',
      ta: () => 'நீங்கள் பதிலளிக்காவிட்டால் அது ஒரு நாளுக்குள் ரத்து செய்யப்படும்.',
    },
  ],
  [
    /^(\d+) new (?:listing matches|listings match) what you buy: (.*)$/s,
    {
      si: (n, names) => `ඔබ මිලදී ගන්නා දේට ගැළපෙන නව ලැයිස්තු ${n}ක්: ${names}`,
      ta: (n, names) => `நீங்கள் வாங்குபவற்றுடன் பொருந்தும் ${n} புதிய பட்டியல்கள்: ${names}`,
    },
  ],
  [
    /^(.*) wants to buy ([\d.]+) (\S+)\.$/s,
    {
      si: (who, qty, unit) =>
        `${personName(who, 'si')} ${qty} ${unitLabel(unit, 'si')} මිලදී ගැනීමට කැමතියි.`,
      ta: (who, qty, unit) =>
        `${personName(who, 'ta')} ${qty} ${unitLabel(unit, 'ta')} வாங்க விரும்புகிறார்.`,
    },
  ],
  [
    /^(.*) has paid for this order\. You can now mark it as delivered\.$/s,
    {
      si: (who) => `${personName(who, 'si')} මෙම ඇණවුමට ගෙවා ඇත. දැන් එය භාර දුන් ලෙස සලකුණු කළ හැක.`,
      ta: (who) =>
        `${personName(who, 'ta')} இந்த ஆர்டருக்குப் பணம் செலுத்தியுள்ளார். இப்போது வழங்கப்பட்டது எனக் குறிக்கலாம்.`,
    },
  ],
];

function translate(text: string, rules: Rule[], lang: Lang): string {
  for (const [pattern, words] of rules) {
    const build = words[lang as Translated];
    const found = build && pattern.exec(text || '');
    if (build && found) return build(...found.slice(1));
  }
  return text;
}
export const notificationTitle = (title: string, lang: Lang) =>
  translate(title, NOTIFICATION_RULES, lang);
// Notices saved earlier carry the stored decimals ("10.000 kg"), in English too.
const plainQuantity = (body: string) =>
  (body || '').replace(
    /( wants to buy )(\d+\.\d+)( \S+\.)$/,
    (_, before, qty, after) => `${before}${Number(qty)}${after}`,
  );
export const notificationBody = (body: string, lang: Lang) =>
  translate(plainQuantity(body), BODY_RULES, lang);

// ── Admin activity log ───────────────────────────────────────────────────────
// [action]: pattern for the saved details, then a sentence in each language.
const ACTIVITY: Record<string, Rule> = {
  admin_create_user: [
    /^Created (.*)$/,
    {
      en: (x) => `Created the account ${x}`,
      si: (x) => `${x} ගිණුම සෑදුවා`,
      ta: (x) => `${x} கணக்கு உருவாக்கப்பட்டது`,
    },
  ],
  admin_edit_user: [
    /^(.*?): (.*)$/,
    {
      en: (x, c) => `Changed the account ${x} (${c})`,
      si: (x, c) => `${x} ගිණුම වෙනස් කළා (${c})`,
      ta: (x, c) => `${x} கணக்கு மாற்றப்பட்டது (${c})`,
    },
  ],
  admin_delete_user: [
    /^Deleted (.*)$/,
    {
      en: (x) => `Deleted the account ${x}`,
      si: (x) => `${x} ගිණුම මැකුවා`,
      ta: (x) => `${x} கணக்கு நீக்கப்பட்டது`,
    },
  ],
  admin_archive_listing: [
    /^(\d+)$/,
    {
      en: (x) => `Archived listing number ${x}`,
      si: (x) => `අංක ${x} ලැයිස්තුව සංරක්ෂණය කළා`,
      ta: (x) => `பட்டியல் எண் ${x} காப்பகப்படுத்தப்பட்டது`,
    },
  ],
  admin_resend_verification: [
    /^(.*)$/,
    {
      en: (x) => `Sent the verification email again to ${x}`,
      si: (x) => `සත්‍යාපන විද්‍යුත් තැපෑල ${x} වෙත නැවත යැව්වා`,
      ta: (x) => `${x} என்ற முகவரிக்கு சரிபார்ப்பு மின்னஞ்சல் மீண்டும் அனுப்பப்பட்டது`,
    },
  ],
  admin_bulk_import_users: [
    /^created=(\d+) skipped=(\d+)$/,
    {
      en: (a, s) => `Imported users: ${a} added, ${s} skipped`,
      si: (a, s) => `පරිශීලකයින් ආයාත කළා: එකතු කළ ${a}, මඟ හැරිය ${s}`,
      ta: (a, s) => `பயனர்கள் இறக்குமதி: ${a} சேர்க்கப்பட்டது, ${s} தவிர்க்கப்பட்டது`,
    },
  ],
  admin_bulk_import_farms: [
    /^users=(\d+) farms=(\d+) skipped=(\d+)$/,
    {
      en: (u, f, s) => `Imported farms: ${f} farms and ${u} users added, ${s} skipped`,
      si: (u, f, s) => `ගොවිපළ ආයාත කළා: ගොවිපළ ${f}ක් සහ පරිශීලකයින් ${u}ක් එකතු කළා, මඟ හැරිය ${s}`,
      ta: (u, f, s) => `பண்ணைகள் இறக்குமதி: ${f} பண்ணைகள், ${u} பயனர்கள் சேர்க்கப்பட்டனர், ${s} தவிர்க்கப்பட்டது`,
    },
  ],
};

// The words routers/admin.py lists after an edited account.
const CHANGES: WordTable = {
  en: {},
  si: {
    name: 'නම',
    email: 'විද්‍යුත් තැපෑල',
    roles: 'භූමිකා',
    suspended: 'අත්හිටුවා ඇත',
    unsuspended: 'නැවත සක්‍රිය කළා',
    'no changes': 'වෙනසක් නැත',
  },
  ta: {
    name: 'பெயர்',
    email: 'மின்னஞ்சல்',
    roles: 'பாத்திரங்கள்',
    suspended: 'இடைநிறுத்தப்பட்டது',
    unsuspended: 'மீண்டும் செயல்படுத்தப்பட்டது',
    'no changes': 'மாற்றம் இல்லை',
  },
};
const changeList = (text: string, lang: Lang) =>
  text
    .split(', ')
    .map((word) => lookup(CHANGES, lang, word) || word)
    .join(', ');

export function activityText(
  { action, details }: { action?: string | null; details?: string | null },
  lang: Lang,
): string {
  const [pattern, words] = ACTIVITY[String(action)] || [];
  const found = pattern?.exec(details || '');
  if (found) {
    const parts = found.slice(1);
    if (action === 'admin_edit_user') parts[1] = changeList(parts[1] ?? '', lang);
    // The tables always list English, so there is a sentence for every language.
    return (words ? pick(words as { en: Sentence } & Sentences, lang) : String)(...parts);
  }
  return [String(action || '').replace(/_/g, ' '), details].filter(Boolean).join(': ');
}

const TEAM_ROLES: WordTable = {
  si: {
    'Lead Developer': 'ප්‍රධාන සංවර්ධක',
    'Land Owner Module': 'ඉඩම් හිමිකරු කොටස',
    'Trader Module': 'වෙළෙන්දා කොටස',
    Marketplace: 'වෙළඳසැල',
  },
  ta: {
    'Lead Developer': 'முதன்மை உருவாக்குநர்',
    'Land Owner Module': 'நில உரிமையாளர் பகுதி',
    'Trader Module': 'வணிகர் பகுதி',
    Marketplace: 'சந்தை',
  },
};
export const teamRoleLabel = (role: string, lang: Lang) => lookup(TEAM_ROLES, lang, role) || role;

const PASSWORD_TOGGLE = {
  en: ['Show password', 'Hide password'],
  si: ['මුරපදය පෙන්වන්න', 'මුරපදය සඟවන්න'],
  ta: ['கடவுச்சொல்லைக் காட்டவும்', 'கடவுச்சொல்லை மறைக்கவும்'],
};
export const passwordToggleLabel = (shown: boolean, lang: Lang) =>
  pick(PASSWORD_TOGGLE, lang)[shown ? 1 : 0];

const DOWNLOAD_FAILED = {
  en: 'The download failed.',
  si: 'බාගැනීම අසාර්ථක විය.',
  ta: 'பதிவிறக்கம் தோல்வியடைந்தது.',
};
export const downloadFailedText = (lang: Lang) => pick(DOWNLOAD_FAILED, lang);

// Said when a change the person asked for did not go through. The server's own message
// is English only, so it is not shown.
const ACTION_FAILED = {
  en: 'That did not work. Try again.',
  si: 'එය සාර්ථක නොවීය. නැවත උත්සාහ කරන්න.',
  ta: 'அது செயல்படவில்லை. மீண்டும் முயற்சிக்கவும்.',
};
export const actionFailedText = (lang: Lang) => pick(ACTION_FAILED, lang);

const UI_WORDS = {
  en: { profile: 'Profile', dismiss: 'Dismiss' },
  si: { profile: 'පැතිකඩ', dismiss: 'ඉවත් කරන්න' },
  ta: { profile: 'சுயவிவரம்', dismiss: 'நிராகரிக்கவும்' },
};
export const uiWord = (key: 'profile' | 'dismiss', lang: Lang) => pick(UI_WORDS, lang)[key];

const LISTING_STATUS: WordTable = {
  si: {
    Active: 'සක්‍රිය',
    Reserved: 'වෙන් කර ඇත',
    Sold: 'විකිණී ඇත',
    Archived: 'සංරක්ෂිත',
    Pending: 'පොරොත්තුවෙන්',
    Confirmed: 'තහවුරු කළ',
    Rejected: 'ප්‍රතික්ෂේපිත',
    Delivered: 'භාර දුන්',
    Completed: 'සම්පූර්ණයි',
    Cancelled: 'අවලංගු කළ',
  },
  ta: {
    Active: 'செயலில்',
    Reserved: 'ஒதுக்கப்பட்டது',
    Sold: 'விற்கப்பட்டது',
    Archived: 'காப்பகம்',
    Pending: 'நிலுவையில்',
    Confirmed: 'உறுதியானது',
    Rejected: 'நிராகரிக்கப்பட்டது',
    Delivered: 'வழங்கப்பட்டது',
    Completed: 'முடிந்தது',
    Cancelled: 'ரத்து',
  },
};
const capital = (s: unknown) => String(s || '').replace(/^\w/, (c) => c.toUpperCase());
export const listingStatusLabel = (status: string, lang: Lang) =>
  lookup(LISTING_STATUS, lang, capital(status)) || status;

const CATEGORIES: WordTable = {
  si: {
    Vegetable: 'එළවළු',
    Grain: 'ධාන්‍ය',
    Fruit: 'පලතුරු',
    Spice: 'කුළුබඩු',
    Herb: 'ඖෂධ පැළ',
    Legume: 'රනිල',
    Fertilizer: 'පොහොර',
    Pesticide: 'පළිබෝධනාශක',
    Seed: 'බීජ',
    Seeds: 'බීජ',
    Equipment: 'උපකරණ',
    Other: 'වෙනත්',
  },
  ta: {
    Vegetable: 'காய்கறி',
    Grain: 'தானியம்',
    Fruit: 'பழம்',
    Spice: 'மசாலா',
    Herb: 'மூலிகை',
    Legume: 'பருப்பு வகை',
    Fertilizer: 'உரம்',
    Pesticide: 'பூச்சிக்கொல்லி',
    Seed: 'விதை',
    Seeds: 'விதைகள்',
    Equipment: 'உபகரணம்',
    Other: 'மற்றவை',
  },
};
export const categoryLabel = (category: string, lang: Lang) =>
  lookup(CATEGORIES, lang, category) || category;

// About page: what each team member built, and what each tool does.
const ABOUT_WORDS: Record<string, { si: string; ta: string }> = {
  'Language Switcher': { si: 'භාෂා මාරුව', ta: 'மொழி மாற்றி' },
  'Light & Dark Mode': { si: 'ලා සහ අඳුරු තේමා', ta: 'ஒளி & இருள் பயன்முறை' },
  'Crop Recommendation': { si: 'බෝග නිර්දේශය', ta: 'பயிர் பரிந்துரை' },
  'Crop Guidance': { si: 'බෝග මාර්ගෝපදේශය', ta: 'பயிர் வழிகாட்டி' },
  'Yield & Price Estimation': { si: 'අස්වැන්න සහ මිල ගණනය', ta: 'மகசூல் & விலை மதிப்பீடு' },
  'Weather Forecast': { si: 'කාලගුණ අනාවැකිය', ta: 'வானிலை முன்னறிவிப்பு' },
  'Admin Dashboard': { si: 'පරිපාලක ඩැෂ්බෝඩ්', ta: 'நிர்வாக டாஷ்போர்டு' },
  'LO Dashboard': { si: 'ඉඩම් හිමිකරු ඩැෂ්බෝඩ්', ta: 'நில உரிமையாளர் டாஷ்போர்டு' },
  'Farm Management': { si: 'ගොවිපළ කළමනාකරණය', ta: 'பண்ணை மேலாண்மை' },
  'Crop Tracking': { si: 'බෝග නිරීක්ෂණය', ta: 'பயிர் கண்காணிப்பு' },
  'Cultivation Sessions': { si: 'වගා සැසි', ta: 'சாகுபடி அமர்வுகள்' },
  'Account Settings': { si: 'ගිණුම් සැකසුම්', ta: 'கணக்கு அமைப்புகள்' },
  'Trader Dashboard': { si: 'වෙළෙන්දා ඩැෂ්බෝඩ්', ta: 'வணிகர் டாஷ்போர்டு' },
  'Purchase Requests': { si: 'මිලදී ගැනීමේ ඉල්ලීම්', ta: 'கொள்முதல் கோரிக்கைகள்' },
  'Order Management': { si: 'ඇණවුම් කළමනාකරණය', ta: 'ஆர்டர் மேலாண்மை' },
  'Transaction History': { si: 'ගනුදෙනු ඉතිහාසය', ta: 'பரிவர்த்தனை வரலாறு' },
  'Trader Help & Support': { si: 'වෙළෙන්දා උදව් සහ සහාය', ta: 'வணிகர் உதவி & ஆதரவு' },
  'Marketplace UI': { si: 'වෙළඳසැල් අතුරුමුහුණත', ta: 'சந்தை இடைமுகம்' },
  'Crop & Product Listings': { si: 'බෝග සහ නිෂ්පාදන ලැයිස්තු', ta: 'பயிர் & பொருள் பட்டியல்கள்' },
  'Buyer-Seller Negotiation': { si: 'මිල සාකච්ඡා', ta: 'விலைப் பேச்சுவார்த்தை' },
  'Order Lifecycle': { si: 'ඇණවුම් අවධි', ta: 'ஆர்டர் நிலைகள்' },
  'Role-based Views': { si: 'භූමිකාව අනුව පිටු', ta: 'பாத்திர அடிப்படைப் பக்கங்கள்' },
  'Frontend framework': { si: 'අතුරුමුහුණත් රාමුව', ta: 'முகப்புக் கட்டமைப்பு' },
  'Build tool & HMR': { si: 'ගොඩනැගීමේ මෙවලම', ta: 'கட்டமைப்புக் கருவி' },
  'Backend REST API': { si: 'පසුබිම් REST API', ta: 'பின்தள REST API' },
  'Relational database': { si: 'දත්ත සමුදාය', ta: 'தரவுத்தளம்' },
  'ML crop model': { si: 'බෝග ML ආකෘතිය', ta: 'பயிர் ML மாதிரி' },
  'Live weather data': { si: 'සජීවී කාලගුණ දත්ත', ta: 'நேரடி வானிலைத் தரவு' },
  'UI utility classes': { si: 'අතුරුමුහුණත් මෝස්තර', ta: 'இடைமுக வடிவமைப்பு' },
  'ORM & migrations': { si: 'දත්ත ආකෘති සහ සංක්‍රමණ', ta: 'தரவு மாதிரிகள் & இடமாற்றங்கள்' },
};
export const aboutWord = (text: string, lang: Lang) =>
  (ABOUT_WORDS[text] as Partial<Record<string, string>> | undefined)?.[String(lang)] || text;

/** A chat message; one erased with its sender's account is stored as "Message removed". */
export function messageText(text: string, lang: string): string {
  if (text !== 'Message removed') return text;
  return lang === 'si' ? 'පණිවිඩය ඉවත් කර ඇත' : lang === 'ta' ? 'செய்தி அகற்றப்பட்டது' : text;
}

/** A person's name; an emptied account is stored as "Deleted user". */
export function personName(name: string | null | undefined, lang: string): string {
  if (name !== 'Deleted user') return name || '';
  return lang === 'si' ? 'මකා දැමූ පරිශීලකයා' : lang === 'ta' ? 'நீக்கப்பட்ட பயனர்' : name;
}
