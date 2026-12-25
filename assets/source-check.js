// Looks up the numbers of an extraction sheet in the article they came from. It never reads the article's tables: it takes a number
// that is already in the sheet and finds where the article prints it. So it can say that a number is printed there, together with the
// other numbers of its row, but not that it belongs to that group or outcome. No page code here; the page is in compare-page.js.
import { readNumber } from './convert-page.js';

const LOST = /[\u0000-\u001f\ufffd\ue000-\uf8ff]/g, tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim();

// The numbers a text can stand for: "1,234" is 1234, or 1.234 where a comma is the decimal sign.
const values = s => { const v = readNumber(s); if (v !== 'ambiguous') return Number.isFinite(v) ? [v] : []; return [readNumber(s, true), Number(s.replace(',', '.'))]; };

// The numbers of one cell, or [] when it holds something else, such as a name, a dose or a date.
const WORDS = /\b(?:mean|median|sd|se|sem|ci|iqr|range|n|to|and|or|vs)\b/gi, NUMBER = /(?<![\d.,])[-−–]?\d+(?:[.,·]\d+)*|(?<!\d)[-−–]?\.\d+/g;
export function numbersOf(cell) {
  const s = tidy(cell).replace(/(\d)[\u2009\u202f ](?=\d{3}(?!\d))/g, '$1').replace(/·/g, '.').replace(/[−–]/g, '-').replace(/(?<=[\d%]\s?)-(?=\s?\d)/g, ' to '); if (!s || /\p{L}/u.test(s.replace(WORDS, '')) || /\d([-/.])\d+\1\d/.test(tidy(cell))) return [];
  return [...s.matchAll(NUMBER)].map(m => ({ text: m[0], v: values(m[0]) })).filter(n => n.v.length);
}

// pages: what read() of pdf-text.js gives for each page. → the article, ready to be searched.
export function index(pages) {
  const at = new Map(), put = (v, hit) => { const k = Math.abs(v), l = at.get(k); if (l) l.push(hit); else at.set(k, [hit]); };
  pages.forEach((page, p) => page.numbers.forEach((n, i) => {
    const s = page.runs[n.run].str, base = { page: p, n, x: n.x + n.w / 2, y: n.y, h: n.h }; for (const v of values(n.v)) put(v, { ...base, minus: v < 0, unclear: false });
    // "12 345" is one number in some journals, and "28 0" one that lost its point in an old file.
    const q = page.numbers[i + 1]; if (q && q.run === n.run && q.from === n.to + 1 && /\s/.test(s[n.to]) && /^-?\d+$/.test(n.v) && /^\d+$/.test(q.v)) {
      const both = { ...base, n: { ...n, to: q.to, w: q.x + q.w - n.x }, minus: n.v[0] === '-' }; if (/^\d{3}$/.test(q.v) && /^-?\d{1,3}$/.test(n.v)) put(Number(n.v + q.v), { ...both, n: { ...both.n, odd: false }, unclear: false }); put(Number(`${n.v}.${q.v}`), { ...both, unclear: true });
    }
  }));
  // In some older files ± comes out as the digit 6: "68.6 ± 9.6" reads "68.669.6". Every way to take it apart is kept, as unclear.
  pages.forEach((page, p) => page.runs.forEach((r, run) => { for (const m of r.str.matchAll(/(?<![\d.])(\d+\.)(\d+)(\.\d+)(?![\d.])/g)) for (let k = 1; k < m[2].length - 1; k++) if (m[2][k] === '6') {
    const a = m.index, mid = a + m[1].length + k; for (const [from, to] of [[a, mid], [mid + 1, a + m[0].length]]) { const n = { v: r.str.slice(from, to), run, from, to, x: r.at[from], y: r.y - .78 * r.h, w: r.at[to] - r.at[from], h: r.h }; put(Number(n.v), { page: p, n, x: n.x + n.w / 2, y: n.y, h: n.h, minus: false, unclear: true }); }
  } }));
  return { pages, at };
}

// How often each letter a to z is used in English. Other languages in Latin letters come close enough (0.8 and more, 1 being the same).
const USE = [8.2, 1.5, 2.8, 4.3, 12.7, 2.2, 2, 6.1, 7, .15, .77, 4, 2.4, 6.7, 7.5, 1.9, .1, 6, 6.3, 9.1, 2.8, 1, 2.4, .15, 2, .07];
const natural = text => { const c = Array(26).fill(0); let n = 0; for (const x of text.toLowerCase()) { const i = x.charCodeAt(0) - 97; if (i >= 0 && i < 26) { c[i]++; n++; } } return n < 200 ? 1 : c.reduce((s, x, i) => s + x * USE[i], 0) / Math.hypot(...USE) / Math.hypot(...c); };
// Pages whose text cannot be trusted: 'picture' has no text (a scan), 'damaged' has letters or signs that come out as others.
// In 1,032 pages of real papers the letters scored 0.67 or more; with every letter moved along, 95% of them scored less.
export function trouble(page) {
  const text = page.runs.map(r => r.str).join(' '), lost = (text.match(LOST) || []).length;
  if (text.replace(/\s/g, '').length < 40) return 'picture';
  return lost > .02 * text.length || natural(text) < .66 ? 'damaged' : '';
}

const PEOPLE = /^\s*(?:\([^)]*\)\s*)?(?:patients|participants|subjects|women|men|children|adults|infants|cases|controls|people|persons|individuals|were|in the)\b/i;
const counted = (art, h) => { const s = art.pages[h.page].runs[h.n.run].str; return /\bn\s*[=:]\s*$/i.test(s.slice(0, h.n.from)) || PEOPLE.test(s.slice(h.n.to)); };
// Printed together: on one page, and on the same or a neighbouring line, or in one column of a table.
const together = (a, b) => a.page === b.page && a.n !== b.n && Math.abs(a.y - b.y) < 4 * a.h;

// A sign that is lost or may be a dash, or a point that may be lost. A digit set after "1.2" is a footnote mark, so that one is clear.
const vague = (art, h) => !!h.n.odd && (!/\./.test(h.n.v) || h.n.v[0] === '-' || !/[\s(\[]/.test(art.pages[h.page].runs[h.n.run].str[h.n.from - 1] ?? ' '));

// ---- the names people give: what the article calls the row their numbers stand in
const norm = s => tidy(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), letters = s => (s.match(/\p{L}/gu) || []).length;
export const namesOf = s => [...new Set(String(s ?? '').split(/[,;،؛\n]+/).map(tidy).filter(norm))];
// → { areas: [{ name, page, x0, x1, y0, y1, run }], none: names the article does not have }. An area is the row of a table with that name, down to
// the next row; the rows under it when the name is a heading; or the lines around it in the text.
export function named(art, names) {
  const areas = [], none = [];
  for (const name of names) {
    const words = norm(name).split(' '), before = areas.length;
    art.pages.forEach((page, p) => page.runs.forEach((r, run) => {
      const has = s => { const l = norm(s).split(' '); return words.every(w => l.some(x => x === w || (w.length > 3 && x.startsWith(w)))); }, under = page.runs.find(q => q !== r && q.y > r.y && q.y - r.y < 1.7 * r.h && Math.abs(q.x - r.x) < 3 * r.h);
      if (!has(r.str) && !(under && !has(under.str) && has(`${r.str} ${under.str}`))) return; const base = n => n.y + .78 * n.h, side = q => page.numbers.some(n => Math.abs(base(n) - q.y) < .6 * q.h && n.x > q.x - 2);
      if (letters(r.str) >= 40) return areas.push({ name, page: p, run, x0: r.x - 2, x1: r.x + r.w + 2, y0: r.y - 1.6 * r.h, y1: r.y + 1.6 * r.h });
      const next = page.runs.filter(q => q.y > r.y + .6 * r.h && Math.abs(q.x - r.x) < 2.5 * r.h && side(q)).sort((a, b) => a.y - b.y)[0], y1 = side(r) ? Math.min(r.y + 3.5 * r.h, next ? next.y - .5 * r.h : Infinity) : r.y + 12 * r.h;
      areas.push({ name, page: p, run, x0: r.x - 2, x1: Infinity, y0: r.y - .9 * r.h, y1 });
    }));
    if (areas.length === before) none.push(name);
  }
  return { areas, none };
}
export const within = (areas, h) => areas.some(a => a.page === h.page && h.n.x > a.x0 && h.n.x < a.x1 && h.n.y + .78 * h.n.h > a.y0 && h.n.y + .78 * h.n.h < a.y1);

// row: the numbers of one row of the sheet, each { v }. → for each: { state, hit, sign, unclear }.
//   'found': printed beside other numbers of the row, or as a number of people. 'away': printed, but only in other places. 'missing'.
// areas: the rows people named, or none. Then a number is 'found' only in them, and 'elsewhere' when it is printed beside the others in
// another row. The size of a group, marked with size, stands above the rows, so it is looked for everywhere.
// Only the closest cells of the row count as its other numbers, and two of them are needed where there are two: in 78 trials with
// typing errors put in on purpose, one was not enough to keep a wrong number from looking right.
const CLOSE = 5;
export function lookUp(row, art, areas = []) {
  const hits = row.map(n => [...new Set(n.v)].flatMap(v => (art.at.get(Math.abs(v)) || []).map(h => ({ ...h, sign: v !== 0 && h.minus !== v < 0 }))));
  return row.map((n, i) => {
    if (!hits[i].length) return { state: 'missing' }; const others = hits.filter((h, j) => j !== i && Math.abs(j - i) <= CLOSE && Math.abs(row[j].v[0]) !== Math.abs(n.v[0]));
    const best = hits[i].map(h => ({ h, near: others.filter(o => o.some(x => together(h, x))).length, n: Number.isInteger(n.v[0]) && counted(art, h), in: within(areas, h) })).map(b => ({ ...b, score: (b.in ? 9 : 0) + b.near + (b.n ? 1 : 0) - (b.h.sign ? .5 : 0) - (b.h.unclear ? .4 : 0) })).sort((a, b) => b.score - a.score)[0];
    const beside = best.n || best.near >= Math.max(1, Math.min(2, others.length));
    return { state: best.in ? 'found' : !beside ? 'away' : areas.length && !n.size ? 'elsewhere' : 'found', hit: best.h, sign: best.h.sign && !vague(art, best.h), unclear: best.h.unclear || vague(art, best.h) };
  });
}
