// Finds a mean and SD of the sheet in an article that prints them in another form: a median with quartiles or a range, a mean with
// its SE, or a mean with its CI. Each such result in the article is converted in every usual way and compared with the sheet.
// A converted number fits a wrong result by chance far more often than a printed one does, so 'converted' is said only when the mean
// and SD of two groups fit two results on one line, and no other line fits as well. Anything weaker is 'possible'. No page code here.
import { fromMedian, sdFromSE, sdFromCI, zUpper } from './convert.js';

const N = '[-−–]?\\d+(?:[.,·]\\d+)?', num = s => Number(s.replace(/[−–]/, '-').replace(/[·,]/, '.')), BY = { luo: 'Luo 2018', wan: 'Wan 2014', hozo: 'Hozo 2005', shi: 'Shi 2020', bland: 'Bland 2015' };
const THREE = new RegExp(`(?<![\\d.,·])(${N})\\s*[,;]?\\s*[(\\[]\\s*(?:(?:IQR|range|95\\s?%\\s?CI|CI)\\s*[:=,]?\\s*)?(${N})\\s*(?:[,;–—-]|to)\\s*(${N})\\s*[)\\]]`, 'gi'), TWO = new RegExp(`(?<![\\d.,·])(${N})\\s*(?:±|\\+/-|[(\\[])\\s*(${N})\\s*(?:[)\\]]|(?![\\d.,·%]))`, 'g');

// pages: what read() of pdf-text.js gives. → every "a (b, c)" and "a ± b": { page, n, y, v: [a, b, c?], text }. n: a, as pdf-text.js gives a number.
// In a narrow column the brackets go on below, so a run whose bracket is missing or still open is read on with those under it.
export function printedForms(pages) {
  const out = []; pages.forEach((page, p) => page.runs.forEach((r, run) => {
    if (!/\d/.test(r.str)) return; let text = r.str, low = r;
    for (let k = 0; k < 3 && r.str.length < 30; k++) {
      const open = /[(\[][^)\]]*$/.test(text), q = page.runs.find(q => q.y > low.y + .5 * low.h && q.y - low.y < 1.7 * low.h && Math.abs(q.h - r.h) < .1 * r.h && Math.abs(q.x + q.w / 2 - r.x - r.w / 2) < 2.5 * r.h); if (!q || !(open ? /^[\s\d.,·;–—−\-to)\]]+$/.test(q.str) : /^\s*[(\[]/.test(q.str) && /\d\s*$/.test(text))) break; text += ` ${q.str}`; low = q;
    }
    for (const re of [THREE, TWO]) for (const m of text.matchAll(re)) {
      const from = m.index, to = Math.min(r.str.length, from + m[0].length); if (from >= r.str.length) continue; const v = m.slice(1).map(num); if (re === THREE && !(v[1] <= v[0] && v[0] <= v[2] && v[1] < v[2])) continue; if (re === TWO && !(v[1] > 0)) continue;
      out.push({ page: p, y: r.y, h: r.h, v, text: m[0].replace(/\s+/g, ' '), n: { v: m[1], run, from, to, x: r.at[from], y: r.y - .78 * r.h, w: r.at[to] - r.at[from], h: r.h } });
    }
  })); return out;
}

// Every mean and SD a printed result can stand for, in a group of n: [{ mean, sd, as, by }]. n below 3 or missing: none.
const WAYS = new WeakMap();
export function waysOf(form, n) {
  if (!(n >= 3)) return []; const old = WAYS.get(form) || new Map(); WAYS.set(form, old); if (old.has(n)) return old.get(n); const [a, b, c] = form.v, l = [];
  if (c === undefined) l.push({ mean: a, sd: b, as: 'sd', by: '' }, { mean: a, sd: sdFromSE({ se: b, n }).sd, as: 'se', by: '' });
  else {
    for (const [as, q] of [['quartiles', { q1: b, med: a, q3: c, n }], ['range', { min: b, med: a, max: c, n }]]) {
      const r = fromMedian(q); if (r.error) continue;
      // Online calculators use the formula of Wan 2014 where the paper has a table for small groups.
      const sds = { ...r.sd, wan2: as === 'range' ? (c - b) / (2 * zUpper(1 - (n - .375) / (n + .25))) : (c - b) / (2 * zUpper(1 - (.75 * n - .125) / (n + .25))) }; delete sds.hozo_rule;
      for (const [i, mean] of Object.entries(r.mean)) for (const [j, sd] of Object.entries(sds)) if (i !== 'hozo') l.push({ mean, sd, as, by: [...new Set([BY[i], j === 'cochrane' ? 'IQR / 1.35' : BY[j.replace('2', '')]])].join(', ') });
    }
    for (const dist of ['t', 'z']) l.push({ mean: a, sd: sdFromCI({ lower: b, upper: c, n, dist }).sd, as: 'ci', by: '' });
  }
  old.set(n, l); return l;
}

// Does x round to what was typed? The last digit may be one off by half more, for steps rounded on the way.
const fits = (x, typed) => { const dp = (/\.(\d+)/.exec(typed.text)?.[1] || '').length; return typed.v.some(v => Math.abs(x - v) <= .6 * 10 ** -dp); };

// Where two results can be before and after: in one column, or side by side on one line.
const mid = f => f.n.x + f.n.w / 2, level = (a, b) => a.page === b.page && Math.abs(a.y - b.y) < .5 * a.h, column = (a, b) => a.page === b.page && Math.min(Math.abs(mid(a) - mid(b)), Math.abs(a.n.x - b.n.x)) < 1.5 * a.h;
export const couples = forms => forms.flatMap((a, i) => forms.flatMap((b, j) => (i !== j && a.v.length === b.v.length && (level(a, b) ? a.n.x < b.n.x : column(a, b) && a.y < b.y) ? [[a, b]] : [])));
export const R = [0, .5, .7, .8];   // the correlations people usually assume

// pairs: the groups of one study in one sheet, [{ mean, sd, n: [sizes to try], mates: [other groups to expect beside it] }], mean and sd as
// numbersOf() of source-check.js gives them. inside(form): false for a result outside the rows people named.
// → for each: null or { is, forms: [form] or [before, after], way: { mean, sd, as, by }, n, r and back for a change }.
export function convertedPairs(pairs, forms, inside = () => true, two = null) {
  const on = forms.filter(inside), beside = (a, b) => a.forms.length === b.forms.length && a.way.as === b.way.as && a.r === b.r && a.back === b.back && a.forms.every((f, k) => f !== b.forms[k] && level(f, b.forms[k]));
  const settle = all => pairs.map((p, i) => {
    if (!all[i].length) return null; const both = all[i].filter(h => p.mates.some(j => all[j].some(o => beside(h, o)))), lines = both.filter((h, k) => !both.slice(0, k).some(o => o.forms.every((f, m) => level(f, h.forms[m]))));
    return { is: lines.length === 1 ? 'converted' : 'possible', ...(both[0] || all[i][0]) };
  });
  const one = settle(pairs.map(p => on.flatMap(form => { for (const n of p.n) { const way = waysOf(form, n).find(w => w.as !== 'sd' && fits(w.mean, p.mean) && fits(w.sd, p.sd)); if (way) return [{ forms: [form], way, n }]; } return []; }))); if (one.some(x => x?.is === 'converted')) return one;
  // A change: the mean after minus the mean before, or the other way round, and its SD from both SDs and an assumed correlation.
  const list = (two || couples(forms)).filter(c => c.every(inside)), change = settle(pairs.map(p => list.flatMap(c => {
    const out = []; for (const n of p.n) { const [a, b] = c.map(f => waysOf(f, n)); for (const [k, x] of a.entries()) { const y = b[k], d = y.mean - x.mean, back = !fits(d, p.mean); if (back && !fits(-d, p.mean)) continue; for (const r of R) { const sd = Math.sqrt(x.sd ** 2 + y.sd ** 2 - 2 * r * x.sd * y.sd); if (fits(sd, p.sd) && !out.some(o => o.way.as === x.as && o.r === r && o.back === back)) out.push({ forms: c, way: { mean: back ? -d : d, sd, as: x.as, by: x.by }, n, r, back }); } } } return out;
  })));
  return change.some(x => x?.is === 'converted') ? change : one.map((x, i) => x || change[i]);
}
