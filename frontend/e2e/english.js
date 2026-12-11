// Which English text on a Sinhala or Tamil page is a fault. Only words written in
// our own code count: names, listings and other data that people typed do not.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CROPS } from '../src/data/cropData.js';
import { DISTRICT_LABELS } from '../src/data/translations.js';

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const lines = readdirSync(SRC, { recursive: true })
  .map(String)
  .filter((f) => /\.(jsx?|tsx?)$/.test(f) && !/\.test\./.test(f) && !/\.d\.ts$/.test(f))
  .flatMap((f) => readFileSync(join(SRC, f), 'utf8').split(/\r?\n/))
  .map((l) => l.trim());
const code = lines.join('\n');
const wholeLines = new Set(lines);

// Brands, product names and people stay as they are in every language.
const KEPT = new Set([
  'Smart',
  'Agri',
  'SmartAgri',
  'AgriMarket',
  'GitHub',
  'LinkedIn',
  'Twitter',
  'X/Twitter',
  'admin.smartagri',
  'gmail.com',
  '@gmail.com',
  'admin.smartagri@gmail.com',
  'you@example.com',
  'your@email.com',
  'Induwara Ihalavithana',
  'Ravindu Tharusha',
  'Nuha Farook',
  'Dilini Samarawickrama',
  'React 18',
  'Vite',
  'FastAPI',
  'PostgreSQL',
  'Scikit-learn',
  'Open-Meteo',
  'Tailwind CSS',
  'SQLAlchemy',
  'SmartAgri Web v3.0',
  'Open-Meteo (open-meteo.com)',
  'FastAPI + Scikit-learn',
]);

// District and crop names are also values people type (a listing's place, a crop's
// name). Only these: units, seasons and the other choices must be translated.
const TYPED = new Set([...Object.keys(DISTRICT_LABELS.en), ...ALL_CROPS]);

export function isUntranslated(text) {
  if (KEPT.has(text) || TYPED.has(text)) return false;
  return (
    wholeLines.has(text) ||
    [`'${text}'`, `"${text}"`, `\`${text}\``, `>${text}<`].some((form) => code.includes(form))
  );
}
