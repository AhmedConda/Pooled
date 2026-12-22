// The graph reader's sums: from places in a picture to numbers. No page code here;
// assets/graph-page.js is the page, and tests/graph.html checks both against figures drawn by R.
//
// A figure f: { v, name, kind: 'xy' | 'bar' | 'box', err: what the error bars show, ends: 1 | 2 (ends of each bar to read),
//   whisk: 'range' | 'other', log, xlog, xon (read the other axis too), tilt, y: marks, x: marks,
//   groups: [{ name, n }], items: [{ g, time, p: { m, hi, lo } or { min, q1, med, q3, max }, skip }], now: { g, time } }
// A mark: { x, y, v }, a place in the picture's own pixels and the value typed for it; no x and y until it is clicked. y is the axis with the values.
import { readNumber } from './convert-page.js';
import { fromMedian, sdFromSE, sdFromCI } from './convert.js';
import { same } from './extract.js';

export const KINDS = ['xy', 'bar', 'box'];
export const ERRS = ['sd', 'se', 'ci', 'iqr', 'unsure', 'none'];
export const empty = () => ({ v: 1, name: '', kind: '', err: '', ends: 2, whisk: '', log: false, xlog: false, xon: false, tilt: false, y: [{ v: '' }, { v: '' }], x: [{ v: '' }, { v: '' }], groups: [{ name: 'Intervention', n: '' }, { name: 'Control', n: '' }], items: [], now: { g: 0, time: '' } });

// ---- the axis
const CLOSE = 15, LEAN = Math.tan(15 * Math.PI / 180);
const len = p => Math.hypot(p.x, p.y), minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y }), dot = (a, b) => a.x * b.x + a.y * b.y;
const placed = m => Number.isFinite(m?.x);
const val = v => typeof v === 'number' ? v : readNumber(v);
// Two marks make an axis. Unless the picture is tilted, the axis is taken as exactly upright or level,
// so a mark clicked a few pixels to the side changes nothing. along: the other axis's direction, in a tilted picture.
// → { frac, value, per } as functions of a place (per: how much one pixel is worth there), or { error }
export function axis(marks, { log = false, tilt = false, along = null } = {}) {
  const [a, b] = marks || []; if (!placed(a) || !placed(b)) return { error: 'missing' };
  const va = val(a.v), vb = val(b.v); if (va === null || vb === null) return { error: 'missing' };
  if (![va, vb].every(Number.isFinite)) return { error: 'number' };
  if (log && (va <= 0 || vb <= 0)) return { error: 'log' };
  if (va === vb) return { error: 'same' };
  let d = minus(b, a); if (len(d) < CLOSE) return { error: 'close' };
  const [big, small] = Math.abs(d.x) > Math.abs(d.y) ? ['x', 'y'] : ['y', 'x'];
  if (Math.abs(d[small]) > LEAN * Math.abs(d[big])) return { error: 'level' };
  if (!tilt) { d = { x: 0, y: 0, [big]: d[big] }; along = null; }
  // Values change along d and stay the same along the other direction: measure square to that one.
  const square = along ? { x: -along.y, y: along.x } : d, full = dot(d, square); if (Math.abs(full) < 1e-9) return { error: 'level' };
  const from = log ? Math.log(va) : va, span = (log ? Math.log(vb) : vb) - from;
  const frac = p => dot(minus(p, a), square) / full, value = p => { const s = from + frac(p) * span; return log ? Math.exp(s) : s; };
  return { frac, value, per: p => Math.abs(span) / len(d) * (log ? value(p) : 1) };
}
export function scales(f) {
  const way = m => placed(m?.[0]) && placed(m[1]) ? minus(m[1], m[0]) : null, o = { tilt: f.tilt };
  return { y: axis(f.y, { ...o, log: f.log, along: f.xon ? way(f.x) : null }), x: f.xon ? axis(f.x, { ...o, log: f.xlog, along: way(f.y) }) : null };
}

// ---- which places each reading needs, and what to click next
export const BOX = ['min', 'q1', 'med', 'q3', 'max'];
export function parts(f, item) {
  if (f.kind === 'box') return f.whisk === 'range' ? BOX : BOX.slice(1, 4);
  return ['m', ...(f.err === 'none' || item?.skip ? [] : f.ends === 1 && f.err !== 'iqr' ? ['hi'] : ['hi', 'lo'])];
}
export function next(f) {
  for (const a of f.xon ? ['y', 'x'] : ['y']) for (const i of [0, 1]) if (!placed(f[a][i])) return { axis: a, i };
  for (const [item, x] of f.items.entries()) { const key = parts(f, x).find(k => !x.p[k]); if (key) return { item, key }; }
  return { item: f.items.length, key: parts(f)[0] };
}
const times = f => f.items.map(i => i.time).filter((x, i, l) => x && l.findIndex(y => same(y) === same(x)) === i);
const has = (f, g, time) => f.items.some(i => i.g === g && same(i.time) === same(time));
export function place(f, at) {
  const n = next(f), p = { x: at.x, y: at.y };
  if (n.axis) { f[n.axis][n.i] = { ...p, v: f[n.axis][n.i]?.v ?? '' }; return n; }
  const item = f.items[n.item] ??= { g: f.now.g, time: f.now.time, p: {} }; item.p[n.key] = p;
  // A finished reading: go on to the next time point this group does not have yet.
  if (parts(f, item).every(k => item.p[k]) && item.g === f.now.g) { const l = times(f), at = l.findIndex(x => same(x) === same(item.time)); f.now.time = l.slice(at + 1).find(x => !has(f, item.g, x)) || ''; }
  return n;
}
export function turn(f, g) { f.now = { g, time: times(f).find(x => !has(f, g, x)) || '' }; }
export const complete = (f, item) => parts(f, item).every(k => item.p[k]);
// Finished readings that share a group and a time point: the table could not tell them apart.
export function twice(f) { const key = i => `${i.g}/${same(i.time)}`, l = f.items.map((x, i) => [x, i]).filter(([x]) => complete(f, x)); return l.filter(([x, i]) => l.some(([y, j]) => j !== i && key(y) === key(x))).map(([, i]) => i); }

// ---- a reading as numbers
// → { m, hi, lo | min … max, half, x, mean, sd, by, need: 'n' | 'err' | null, error, flags: [{ code, text }], show }
export function measure(f, item) {
  const s = scales(f), out = { mean: null, sd: null, need: null, flags: [], show: {} }, keys = parts(f, item);
  if (s.y.error || (s.x && s.x.error)) return { ...out, error: 'axis' };
  if (!keys.every(k => item.p[k])) return { ...out, error: 'open' };
  const mid = item.p.m || item.p.med, per = s.y.per(mid), n = readNumber(f.groups[item.g]?.n, true), okN = Number.isInteger(n) && n > 1;
  for (const k of keys) out[k] = s.y.value(item.p[k]);
  if (s.x) out.x = s.x.value(mid);
  if (keys.some(k => { const a = s.y.frac(item.p[k]); return a < -0.05 || a > 1.05; })) out.flags.push({ code: 'outside', text: ['This is past the marks on the axis, where a reading is less exact. Marks further apart fix that.'] });
  const median = v => {
    if (!okN) { out.need = 'n'; return; } const c = fromMedian({ ...v, n }); if (c.error) { out.error = 'order'; return; }
    const five = c.kind === 'five'; out.mean = c.mean.luo; out.sd = five ? c.sd.shi : c.sd.wan; out.by = five ? 'Luo / Shi' : 'Luo / Wan'; out.skewed = !!c.skew.skewed;
    if (out.skewed) out.flags.push({ code: 'skewed', text: ['The data look skewed, so the mean and SD are only rough.'] });
  };
  if (f.kind === 'box') {
    if (out.q1 > out.q3) [out.q1, out.q3] = [out.q3, out.q1]; if (out.min > out.max) [out.min, out.max] = [out.max, out.min];
    const l = BOX.filter(k => keys.includes(k)).map(k => out[k]); if (l.some((x, i) => i && x < l[i - 1])) out.error = 'order'; else median(Object.fromEntries(BOX.filter(k => keys.includes(k)).map(k => [k, out[k]])));
  } else {
    if (keys.includes('lo') && out.lo > out.hi) [out.hi, out.lo] = [out.lo, out.hi];
    if (keys.includes('lo') && (out.m > out.hi || out.m < out.lo)) out.error = 'order';
    else if (f.err === 'iqr' && keys.length > 1) median({ q1: out.lo, med: out.m, q3: out.hi });
    else {
      out.mean = out.m; if (f.err === 'iqr') { out.mean = null; out.need = 'err'; }
      if (keys.length > 1) {
        out.half = keys.includes('lo') ? (out.hi - out.lo) / 2 : Math.abs(out.hi - out.m);
        if (keys.includes('lo') && Math.abs(out.hi + out.lo - 2 * out.m) > Math.max(0.15 * out.half, 3 * per)) out.flags.push({ code: 'uneven', text: ['The two halves of the error bar differ. Check the clicks, and whether the axis is a log scale.'] });
        if (f.err === 'sd') out.sd = out.half;
        else if (f.err === 'se' || f.err === 'ci') { if (okN) out.sd = f.err === 'se' ? sdFromSE({ se: out.half, n }).sd : sdFromCI({ lower: out.m - out.half, upper: out.m + out.half, n }).sd ?? null; else out.need = 'n'; }
        else out.need = 'err';
      }
    }
  }
  // Enough decimals that rounding stays well under a pixel, and no more; a small SD keeps two figures.
  const d = Math.min(8, Math.max(0, Math.ceil(-Math.log10(per / 2)))), fix = (x, d) => String(Number(x.toFixed(d)));
  for (const k of [...keys, 'mean', 'half']) if (Number.isFinite(out[k])) out.show[k] = fix(out[k], d);
  if (Number.isFinite(out.sd)) out.show.sd = fix(out.sd, out.sd > 0 ? Math.min(8, Math.max(d, 1 - Math.floor(Math.log10(out.sd)))) : d);
  if (s.x) out.show.x = fix(out.x, Math.max(0, Math.ceil(-Math.log10(s.x.per(mid)))));
  out.per = per; return out;
}

// ---- where the numbers go
const HOW = {
  sd: 'Read from the graph. The error bars show the SD.', se: 'Read from the graph. The error bars show the SE, turned into the SD with n = {n}.', ci: 'Read from the graph. The error bars show the 95% CI, turned into the SD with n = {n}.',
  iqr: 'Median and IQR read from the graph, turned into the mean and SD.', box: 'Read from a box plot, turned into the mean and SD.', none: 'Read from the graph.',
};
// The readings as rows for the extraction table (extract.js, take).
export function rows(f, t) {
  return f.items.map(i => ({ i, r: measure(f, i), g: f.groups[i.g] })).filter(x => x.r.show.mean !== undefined && !x.r.error).map(({ i, r, g }) => ({
    arm: g.name, time: i.time.trim(), cell: { mean: r.show.mean, ...(r.show.sd === undefined ? {} : { sd: r.show.sd }), ...(readNumber(g.n, true) > 0 ? { n: String(readNumber(g.n, true)) } : {}) },
    src: { how: t(HOW[r.sd === null ? 'none' : f.kind === 'box' ? 'box' : f.err], { n: g.n }), ...(r.by ? { by: r.by } : {}), ...(r.skewed ? { skew: 'yes' } : {}) },
  }));
}
export function toCSV(f, t) {
  const q = v => { const s = typeof v === 'string' && /^[=+@\t-]/.test(v) && !Number.isFinite(Number(v)) ? `'${v}` : String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const shows = { sd: 'SD', se: 'SE', ci: '95% CI', iqr: 'IQR', unsure: 'not stated', none: '' };
  return [['group', 'time', 'x', 'middle', 'lower', 'upper', 'min', 'max', 'n', 'mean', 'sd', 'error_bars'], ...f.items.map(i => { const { show: s } = measure(f, i), g = f.groups[i.g]; return [t(g.name), i.time, s.x, s.m ?? s.med, s.lo ?? s.q1, s.hi ?? s.q3, s.min, s.max, g.n, s.mean, s.sd, f.kind === 'box' ? 'box plot' : i.skip ? '' : t(shows[f.err])]; })].map(r => r.map(q).join(',')).join('\n') + '\n';
}

// A saved figure, or null if it is not one this version understands.
export function valid(f) {
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x), text = x => typeof x === 'string' && x.length < 2000, spot = p => obj(p) && Number.isFinite(p.x) && Number.isFinite(p.y);
  const marks = l => Array.isArray(l) && l.length <= 2 && l.every(m => obj(m) && text(m.v) && (m.x === undefined || spot(m))), flag = x => typeof x === 'boolean', at = g => Number.isInteger(g) && !!f.groups[g];
  const ok = obj(f) && f.v === 1 && text(f.name) && ['', ...KINDS].includes(f.kind) && ['', ...ERRS].includes(f.err) && [1, 2].includes(f.ends) && ['', 'range', 'other'].includes(f.whisk) && [f.log, f.xlog, f.xon, f.tilt].every(flag)
    && marks(f.y) && marks(f.x) && Array.isArray(f.groups) && f.groups.length > 0 && f.groups.every(g => obj(g) && text(g.name) && text(g.n)) && obj(f.now) && at(f.now.g) && text(f.now.time)
    && (f.to === undefined || (obj(f.to) && ['study', 'outcome', 'place', 'page'].every(k => text(f.to[k]))))
    && Array.isArray(f.items) && f.items.length < 2000 && f.items.every(i => obj(i) && at(i.g) && text(i.time) && obj(i.p) && Object.entries(i.p).every(([k, p]) => ['m', 'hi', 'lo', ...BOX].includes(k) && spot(p)));
  return ok ? f : null;
}
