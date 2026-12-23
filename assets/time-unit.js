// Units of time: reading "24 h" or "6 ay" as a number and a unit, writing them, and turning one unit into another.
// Used by the Graph Reader (graph-page.js, graph.js) and by "Your own curve" (own-page.js). tests/graph.html checks it.
import { getLang } from './i18n.js';

export const UNITS = ['hours', 'days', 'weeks', 'months', 'years'];
const DAYS = { hours: 1 / 24, days: 1, weeks: 7, months: 365.25 / 12, years: 365.25 };
// How people write each unit, in the three languages.
const SAID = {
  hours: 'h hr hrs hour hours sa saat ساعة ساعات', days: 'd day days gün يوم أيام يوما', weeks: 'w wk wks week weeks hafta hf أسبوع أسابيع أسبوعا',
  months: 'mo mos mth mths month months ay شهر أشهر شهور شهرا', years: 'y yr yrs year years yıl سنة سنوات عام أعوام',
};
const KEY = new Map(Object.entries(SAID).flatMap(([u, l]) => l.split(' ').map(w => [w, u])));
export const unitOf = word => KEY.get(String(word || '').trim().toLowerCase().replace(/\.$/, '').replace(/[\u064b-\u0652]/g, '')) || '';

// "24 h" → { n: '24', word: 'h', unit: 'hours' }; "24" has no unit; "Baseline" or "24 cycles" → null.
export function split(text) {
  const m = /^\s*([-−+]?\d+(?:[.,]\d+)?)\s*(\S*)\s*$/.exec(text || ''), unit = m && unitOf(m[2]); return m && (unit || !m[2]) ? { n: m[1], word: m[2], unit } : null;
}
const num = n => Number(n.replace('−', '-').replace(',', '.'));
// Two times are the same when their number and unit are, however the unit is written. '' for anything else.
export const timeKey = text => { const s = split(text); return s?.unit ? `${num(s.n)} ${s.unit}` : ''; };

const FORMS = {
  en: { hours: ['hour', 'hours'], days: ['day', 'days'], weeks: ['week', 'weeks'], months: ['month', 'months'], years: ['year', 'years'] },
  tr: { hours: ['saat'], days: ['gün'], weeks: ['hafta'], months: ['ay'], years: ['yıl'] },
  ar: { hours: ['ساعة', 'ساعات', 'ساعة'], days: ['يوم', 'أيام', 'يومًا'], weeks: ['أسبوع', 'أسابيع', 'أسبوعًا'], months: ['شهر', 'أشهر', 'شهرًا'], years: ['سنة', 'سنوات', 'سنة'] },
};
// (6, 'months') → "6 months", "6 ay" or "6 أشهر". like: times already written, whose short form ("h") is kept.
export function write(n, unit, like = []) {
  const text = String(n).trim(); if (!unit) return text; const v = Math.abs(num(text)), lang = getLang(), w = (FORMS[lang] || FORMS.en)[unit];
  const own = like.map(split).find(s => s?.unit === unit && !Object.values(FORMS).some(f => f[unit].includes(s.word))); if (own) return `${text} ${own.word}`;
  const at = lang === 'ar' ? (Number.isInteger(v) && v % 100 >= 3 && v % 100 <= 10 ? 1 : Number.isInteger(v) && v % 100 >= 11 ? 2 : 0) : v === 1 ? 0 : 1; return `${text} ${w[at] ?? w[0]}`;
}
// How many of the second unit one of the first is: ('years', 'months') → 12.
export const ratio = (from, to) => DAYS[from] / DAYS[to];
