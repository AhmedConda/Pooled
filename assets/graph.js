// The graph reader's sums: from places in a picture to numbers. No page code here;
// assets/graph-page.js is the page, and tests/graph.html checks both against figures drawn by R.
//
// A figure f: { v, name, kind: 'xy' | 'bar' | 'box', err: what the error bars show, ends: 1 | 2 (ends of each bar to read),
//   whisk: 'range' | 'other', log, xlog, xon (read the other axis too), tilt, y: marks, x: marks,
//   unit: the figure's unit of time, a key of time-unit.js, '' or missing in older figures, groups: [{ name, n, color }], items: [{ g, time, p: { m, hi, lo } or { min, q1, med, q3, max }, skip }], now: { g, time } }
// A mark: { x, y, v }, a place in the picture's own pixels and the value typed for it; no x and y until it is clicked. y is the axis with the values.
import { readNumber } from './convert-page.js';
// A survival curve (kind 'km') has km instead of items: { dir: 'down' | 'up', pick: 'auto' | 'hand' | 'pen', curves: places on each
//   group's line, t, r: the times and numbers at risk as typed, hid: where a traced line lay behind another, e: total events, hr: the paper's own HR, min, max: follow-up, pair: [intervention, control], at: the times typed to read the curves at,
//   print: the numbers at risk read from the picture: false when there are none, else who: [[group, what its row is called]] and check: [[group, time]] }. A place with off: true was left out by the person.
import { fromMedian, sdFromSE, sdFromCI, curveFollow, curveAtRisk } from './convert.js';
import { rebuild, cox, steps, survivalAt, misfits } from './patients.js';
import { same } from './extract.js';
import { UNITS, split, write, timeKey } from './time-unit.js';
import { traceLine } from './trace.js';

export const KINDS = ['xy', 'bar', 'box', 'km'];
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
  if (f.kind === 'km') return { curve: f.now.g };
  for (const [item, x] of f.items.entries()) { const key = parts(f, x).find(k => !x.p[k]); if (key) return { item, key }; }
  return { item: f.items.length, key: parts(f)[0] };
}
const when = x => timeKey(x) || same(x);   // "24 h" and "24 hours" are one time point
const times = f => f.items.map(i => i.time).filter((x, i, l) => x && l.findIndex(y => when(y) === when(x)) === i);
const has = (f, g, time) => f.items.some(i => i.g === g && when(i.time) === when(time));
// The figure's unit of time: the one chosen, else (in a figure saved before there was a choice) the one its first time point has.
export const unit = f => f.unit ?? ([...f.items.map(i => i.time), f.now.time].map(x => split(x)?.unit).find(Boolean) || '');
// A time point as typed, with the figure's unit after a plain number. A time already written for that number is used again as it is.
export function stamp(f, text) { const s = split(text), u = unit(f); if (!s || s.unit || !u) return text; const time = write(s.n, u, f.items.map(i => i.time)); return f.items.find(i => when(i.time) === when(time))?.time || time; }
// Another unit: it goes after every time point that had the old one, or none. Times in other words or units stay.
export function setUnit(f, u) { const was = unit(f), to = x => { const s = split(x); return s && (!s.unit || s.unit === was) ? write(s.n, u) : x; }; for (const i of f.items) i.time = to(i.time); f.now.time = to(f.now.time); f.unit = u; }
export function place(f, at) {
  const n = next(f), p = { x: at.x, y: at.y };
  if (n.axis) { f[n.axis][n.i] = { ...p, v: f[n.axis][n.i]?.v ?? '' }; return n; }
  if ('curve' in n) { (f.km.curves[n.curve] ??= []).push(p); return { ...n, i: f.km.curves[n.curve].length - 1 }; }
  const item = f.items[n.item] ??= { g: f.now.g, time: f.now.time, p: {} }; item.p[n.key] = p;
  // A finished reading: go on to the next time point this group does not have yet.
  if (parts(f, item).every(k => item.p[k]) && item.g === f.now.g) { const l = times(f), at = l.findIndex(x => when(x) === when(item.time)); f.now.time = l.slice(at + 1).find(x => !has(f, item.g, x)) || ''; }
  return n;
}
export function turn(f, g) { f.now = { g, time: times(f).find(x => !has(f, g, x)) || '' }; }
export const complete = (f, item) => parts(f, item).every(k => item.p[k]);
// Finished readings that share a group and a time point: the table could not tell them apart.
export function twice(f) { const key = i => `${i.g}/${when(i.time)}`, l = f.items.map((x, i) => [x, i]).filter(([x]) => complete(f, x)); return l.filter(([x, i]) => l.some(([y, j]) => j !== i && key(y) === key(x))).map(([, i]) => i); }

// ---- the order of the readings, and what each place is worth
// A letter for each group and a number for each of its readings, counted along the graph: A1, A2, B1.
export const letter = i => (i > 25 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
// Enough decimals that rounding stays well under a pixel, and no more.
const digits = per => Math.min(8, Math.max(0, Math.ceil(-Math.log10(per / 2)))), fix = (x, d) => String(Number(x.toFixed(d)));
// → [{ i: its index in f.items, item, label, spots: [{ key, value }], x }], by group and then by place. A value is null until its place is clicked and the axis is set.
export function readings(f) {
  const s = scales(f), [a, b] = f.y, level = placed(a) && placed(b) && Math.abs(b.x - a.x) > Math.abs(b.y - a.y), along = level ? 'y' : 'x', count = [];
  const mid = i => i.p.m && f.kind !== 'box' ? i.p.m : i.p.med && f.kind === 'box' ? i.p.med : parts(f, i).map(k => i.p[k]).find(Boolean);
  const read = (axis, p, d) => { if (!axis || axis.error || !p) return null; const v = axis.value(p); return Number.isFinite(v) ? fix(v, d(axis.per(p))) : null; };
  return f.items.map((item, i) => ({ i, item, at: mid(item)?.[along] ?? Infinity })).sort((p, q) => p.item.g - q.item.g || (p.at === q.at ? 0 : p.at - q.at) || p.i - q.i).map(({ i, item }) => {
    const n = count[item.g] = (count[item.g] || 0) + 1;
    return { i, item, label: `${letter(item.g)}${n}`, spots: parts(f, item).map(key => ({ key, value: read(s.y, item.p[key], digits) })), x: read(s.x, mid(item), per => Math.max(0, Math.ceil(-Math.log10(per)))) };
  });
}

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
  const d = digits(per);   // a small SD keeps two figures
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
  if (f.kind === 'km') return curvesCSV(f, t);
  const q = v => { const s = typeof v === 'string' && /^[=+@\t-]/.test(v) && !Number.isFinite(Number(v)) ? `'${v}` : String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const shows = { sd: 'SD', se: 'SE', ci: '95% CI', iqr: 'IQR', unsure: 'not stated', none: '' };
  return [['point', 'group', 'time', 'x', 'middle', 'lower', 'upper', 'min', 'max', 'n', 'mean', 'sd', 'error_bars'], ...readings(f).map(({ item: i, label }) => { const { show: s } = measure(f, i), g = f.groups[i.g]; return [label, t(g.name), i.time, s.x, s.m ?? s.med, s.lo ?? s.q1, s.hi ?? s.q3, s.min, s.max, g.n, s.mean, s.sd, f.kind === 'box' ? 'box plot' : i.skip ? '' : t(shows[f.err])]; })].map(r => r.map(q).join(',')).join('\n') + '\n';
}

// ---- survival curves
// The colour of each group's line, unless the person chose another one: groups[g].color.
export const LINES = ['#e5007d', '#009fe3', '#f29100', '#5fb233'], colour = (f, g) => f.groups[g].color || LINES[g % 4];
export const km = () => ({ dir: '', pick: 'auto', curves: [], t: '', r: [], e: [], hr: '', hid: [], min: '', max: '', pair: [0, 1] });
const PERCENT = f => Math.max(...f.y.map(m => Math.abs(val(m.v)))) > 1.5 ? 100 : 1;
const inUse = c => (c || []).filter(p => !p.off);
// Follow a line by its colour from the place clicked. img: the picture's pixels, as from getImageData.
// way: only the part of the line beside these places, for redraw().
export function trace(img, at, f, way = null) {
  const [a, b] = f.y, [c, d] = f.x, x0 = Math.min(c.x, d.x), x1 = Math.max(c.x, d.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), s = scales(f), top = PERCENT(f);
  // The curve starts at time 0, and lies between 0 and 100% even when the marks do not reach that far.
  const zero = s.x.error ? null : x0 - (s.x.value({ x: x0, y: y1 }) - 0) / s.x.per({ x: x0, y: y1 }), rows = s.y.error ? [y0, y1] : [0, top].map(v => y1 - (v - s.y.value({ x: x0, y: y1 })) / s.y.per({ x: x0, y: y1 })), pad = 0.012 * (y1 - y0) + 2;   // less below 0, or in a small picture the axis itself is taken for a line at 0
  const r = traceLine(img, at, { left: way ? way.from : (zero ?? x0) - 1, right: way ? way.to : x1 + 0.35 * (x1 - x0), only: way?.only, top: Math.min(...rows) - pad, bottom: Math.max(...rows) + Math.max(2, 0.012 * (y1 - y0)), rising: f.km.dir === 'up' }); if (r.error) return r;
  const gaps = r.hidden.map(l => l.map(x => ({ x, y: y1 }))); return { pts: r.pts, gaps, hidden: gaps.map(l => l.map(s.x.value)).filter(([, to]) => to > 0) };
}
// A part of a line drawn again: l, the places passed over, in order. The line is followed by its colour close beside them (near, in pixels), so that another
// line of the same colour does not count. Where there is no such line, the places themselves are the line.
export function redraw(img, l, f, g, near) {
  const W = img.width, H = img.height, xs = l.map(p => p.x), from = Math.min(...xs), to = Math.max(...xs), only = new Uint8Array(W * H), down = f.km.dir === 'up' ? -1 : 1;
  const way = l.flatMap((p, i) => { const q = l[i - 1]; if (!q) return [p]; const n = Math.max(1, Math.ceil(Math.hypot(p.x - q.x, p.y - q.y))); return Array.from({ length: n }, (_, k) => ({ x: q.x + (p.x - q.x) * (k + 1) / n, y: q.y + (p.y - q.y) * (k + 1) / n })); });
  for (const p of way) for (let y = Math.max(0, Math.ceil(p.y - near)); y <= Math.min(H - 1, p.y + near); y++) for (let x = Math.max(0, Math.ceil(p.x - near)); x <= Math.min(W - 1, p.x + near); x++) if (Math.hypot(x - p.x, y - p.y) <= near) only[y * W + x] = 1;
  let best = null, wide = 0; for (let k = 1; k < 10 && wide < .95; k++) { const r = trace(img, way[Math.floor(way.length * k / 10)], f, { from, to, only }); if (r.error) continue; const share = (r.pts.at(-1).x - r.pts[0].x) / (to - from); if (share > wide) { best = r.pts; wide = share; } }
  if (wide < .8) { best = []; for (const p of [...way].sort((a, b) => a.x - b.x || (a.y - b.y) * down)) if (!best.length || (p.y - best.at(-1).y) * down >= .5) best.push({ x: p.x, y: p.y }); best.push({ x: to, y: best.at(-1).y }); }
  f.km.curves[g] = [...(f.km.curves[g] || []).filter(p => p.x < from || p.x > to), ...best.map(p => ({ x: Math.min(to, Math.max(from, p.x)), y: p.y }))].sort((a, b) => a.x - b.x);
  if (f.km.hid?.[g]) f.km.hid[g] = f.km.hid[g].flatMap(([a, b]) => b.x <= from || a.x >= to ? [[a, b]] : [...(a.x < from ? [[a, { ...b, x: from }]] : []), ...(b.x > to ? [[{ ...a, x: to }, b]] : [])]);
}
// The times between which a traced line was hidden, leaving out what has been mended with a point since.
export function gaps(f, g) {
  const v = scales(f).x?.value; if (!v) return []; const own = inUse(f.km.curves[g]).map(v);
  return (f.km.hid?.[g] || []).map(l => l.map(v)).filter(([a, b]) => b > 0 && !own.some(t => t > a + 1e-9 && t < b - 1e-9)).map(([a, b]) => [Math.max(0, a), b]);
}
// A line is hidden where it runs along the line on top of it, so there it is read from that one, if the two meet at both ends.
function follow(f, g, own, read) {
  const at = (l, t) => l.reduce((s, p) => (p.t <= t ? p.s : s), 1), add = [];
  for (const [a, b] of gaps(f, g)) {
    const high = own.filter(p => p.t <= a + 1e-9).at(-1)?.s ?? 1, low = own.find(p => p.t >= b - 1e-9)?.s ?? high; let best = null;
    f.km.curves.map(inUse).forEach((c, j) => { if (j === g || !c.length || gaps(f, j).some(([p, q]) => p < b && q > a)) return; const l = read(c), miss = Math.max(a > 0 ? Math.abs(at(l, a) - high) : 0, Math.abs(at(l, b) - low));   // every curve begins at 100%
      if (miss < 0.06 && !(best?.miss <= miss)) best = { miss, l }; });
    if (best) add.push(...best.l.filter(p => p.t > a && p.t < b).map(p => ({ t: p.t, s: Math.min(high, Math.max(low, p.s)) })));
  }
  return add;
}
// A rise this small is the thickness of the line or an unsteady hand.
const slack = (f, sc, pts) => Math.max(0.012, 3 * sc.y.per(pts[0]) / PERCENT(f));
// A group's curve as steps: from time t[i] on, the share s[i] is event-free. → { t, s, end, flags } or { error }
export function curve(f, g) {
  const sc = scales(f), pts = inUse(f.km?.curves[g]); if (sc.y.error || !sc.x || sc.x.error) return { error: 'axis' }; if (!pts.length) return { error: 'open' };
  const top = PERCENT(f), order = (a, b) => a.t - b.t || b.s - a.s, read = l => l.map(p => { const v = sc.y.value(p) / top; return { t: Math.max(0, sc.x.value(p)), s: f.km.dir === 'up' ? 1 - v : v }; }).sort(order), mine = read(pts), all = [...mine, ...follow(f, g, mine, read)].sort(order), flags = [], tol = slack(f, sc, pts);
  if (all.some(p => p.s > 1 + tol || p.s < -tol)) flags.push({ code: 'outside', text: ['This curve goes past 0 or 100%. Check the axis marks and the points.'] });
  const low = Math.min(1, Math.max(0, all[0].s)); if (low < 0.9) flags.push({ code: 'start', text: ['This curve starts at {a}%, not at 100%. Check its first part.', { a: Math.round(100 * low) }] });
  // Everyone is event-free at time 0, also when the curve falls within its first pixel.
  const t = [0], s = [1], soon = sc.x.per(pts[0]) / 1e6; let up = false;
  for (const p of all) { const v = Math.min(1, Math.max(0, p.s)); if (v > s.at(-1) + tol) up = true; const now = Math.min(v, s.at(-1)), at = now < 1 ? p.t || soon : p.t; if (at <= t.at(-1)) s[s.length - 1] = now; else { t.push(at); s.push(now); } }
  if (up) flags.push({ code: 'up', text: [f.km.dir === 'up' ? 'This curve goes down somewhere, and a curve of events cannot. Check its points.' : 'This curve goes up somewhere, and survival cannot. Check its points.'] });
  return { t, s, end: all.at(-1).t, flags };
}
// Places on a group's line that do not fit with the rest of it, because survival would have to rise again after them. One such
// place holds the rest of the curve down, so the page asks about it. Neighbours are one entry.
// → [{ i: their numbers in km.curves[g], t: [from, to], s: [least, most], before, after }], before and after: the line beside them
export function strays(f, g) {
  const sc = scales(f), all = f.km?.curves[g] || [], pts = inUse(all); if (sc.y.error || !sc.x || sc.x.error || pts.length < 3) return [];
  const top = PERCENT(f), l = all.map((p, i) => ({ p, i })).filter(x => !x.p.off).map(({ p, i }) => { const v = sc.y.value(p) / top; return { i, t: Math.max(0, sc.x.value(p)), s: Math.min(1, Math.max(0, f.km.dir === 'up' ? 1 - v : v)) }; }).sort((a, b) => a.t - b.t || b.s - a.s);
  const tol = slack(f, sc, pts); let low = 1; if (!l.some(p => { const up = p.s > low + tol; low = Math.min(low, p.s); return up; })) return [];
  const odd = new Set(misfits(l.map(p => p.s), tol)), out = [];
  l.forEach((p, k) => { if (!odd.has(k)) return; const last = out.at(-1); if (last && odd.has(k - 1)) { last.i.push(p.i); last.t[1] = p.t; last.s = [Math.min(last.s[0], p.s), Math.max(last.s[1], p.s)]; } else out.push({ i: [p.i], t: [p.t, p.t], s: [p.s, p.s], before: l[k - 1]?.s ?? 1 }); out.at(-1).after = l[k + 1]?.s ?? null; });
  return out;
}
// Survival read off every curve at the times typed. r: what survival(f) returned; its rebuilt patients give the interval.
// → { bad, times, rows: [{ t, g, s, past: the line ends before t, lower, upper, risk, few: under a tenth are still followed }] }
export function lookup(f, r) {
  const text = String(f.km.at || '').trim(), out = { bad: null, times: [], rows: [] }; if (!text) return out; const t = list(text);
  if (t.includes(null) || t.some(x => x < 0)) return { ...out, bad: { field: 'at', text: ['Type the times as numbers, such as 18 or 6 18 30.'] } };
  out.times = [...new Set(t)].slice(0, 20); const c = f.groups.map((_, g) => curve(f, g)), span = Math.max(0, ...c.map(x => x.end || 0));
  for (const v of out.times) c.forEach((x, g) => {
    if (x.error) return; if (v > x.end + 0.01 * span) return out.rows.push({ t: v, g, past: true, end: x.end });
    const row = { t: v, g, s: readAt(x, v) }, who = r?.patients?.[f.km.pair.indexOf(g)]; out.rows.push(row); if (!who || who.start.t) return;
    // The interval is that of the rebuilt patients, moved to the survival that was read.
    const a = survivalAt(who.time, who.event, Math.min(v, x.end)); row.risk = a.risk; row.few = a.risk < 0.1 * who.time.length; if (a.lower && row.s > 0) { const w = a.lower / a.s; row.lower = row.s * w; row.upper = Math.min(1, row.s / w); }
  });
  return out;
}
export function readAt(c, t) { let lo = 0, hi = c.t.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c.t[m] <= t) lo = m; else hi = m - 1; } return c.s[lo]; }
// Numbers typed or pasted in a row: "491 372 283" or "491, 372, 283". → a list with null for what is not a number
export const list = (text, whole) => String(text ?? '').trim().split(/\s*[;|\t\n]\s*|,\s+|\s+/).filter(Boolean).map(x => { const v = readNumber(x, whole); return typeof v === 'number' && Number.isFinite(v) ? v : null; });
// Where to read two curves when the numbers at risk are not known: about every 1/15 of the follow-up, sooner when a
// curve falls by a fifth, and later while either group has had no event, because such a stretch would not count.
export function readTimes(a, b, last = Infinity) {
  const end = Math.min(a.end, b.end, last), raw = end / 15, ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 3, 5, 6, 10].map(x => x * ten).find(x => x >= raw * (1 - 1e-9)), out = [0], fall = (c, from, to) => { const s = readAt(c, from); return s > 0 ? 1 - readAt(c, to) / s : 0; };
  for (let k = 1; k * step / 4 < end * (1 - 1e-9); k++) { const g = Number((k * step / 4).toPrecision(12)), x = fall(a, out.at(-1), g), y = fall(b, out.at(-1), g); if (x > 1e-9 && y > 1e-9 && (g - out.at(-1) >= step * (1 - 1e-9) || Math.max(x, y) > 0.15)) out.push(g); }
  const e = Number(end.toPrecision(6)) > end ? end : Number(end.toPrecision(6)); if (out.length > 1 && !(fall(a, out.at(-1), e) > 1e-9 && fall(b, out.at(-1), e) > 1e-9)) out.pop(); out.push(e); return out;
}
// The hazard ratio from two curves. → { need: 'curves' | 'follow', bad: [{ code, field, text }], methods, main, notes, rows }
// methods: with the numbers at risk, km (patients rebuilt from the curves), 11 and 12; with the follow-up, 10. The best first.
// rows: the stretches behind methods 10 to 12. patients: the two rebuilt groups.
export function survival(f) {
  const k = f.km, pair = k.pair, c = pair.map(g => curve(f, g)), out = { methods: [], notes: [], bad: null, rows: [], patients: null }, bad = [];
  if (c.some(x => x.error)) return { ...out, need: 'curves' };
  const wrong = (code, field, ...text) => bad.push({ code, field, text }), N = pair.map(g => readNumber(f.groups[g]?.n, true)), end = Math.min(c[0].end, c[1].end), span = Math.max(c[0].end, c[1].end);
  const risk = String(k.t || '').trim() || pair.some(g => String(k.r[g] || '').trim());
  if (risk) {
    const t = list(k.t), r = pair.map(g => list(k.r[g], true)); if (!t.length || t.includes(null)) wrong('number', 't', 'Type the times as numbers, such as 0 6 12 18.'); else if (t.some((x, i) => i ? x <= t[i - 1] : x < 0)) wrong('times', 't', 'Each time has to be later than the one before.');
    r.forEach((l, i) => { const field = `r${pair[i]}`; if (l.includes(null) || l.some(x => x < 0 || !Number.isInteger(x))) wrong('number', field, 'Type whole numbers, such as 120 98 71.'); else if (l.length !== t.length) wrong('count', field, 'There are {a} times and {b} numbers here. Each time needs one.', { a: t.length, b: l.length }); else if (l.some((x, j) => j && x > l[j - 1])) wrong('atrisk', field, 'The number at risk cannot go up.'); });
    if (!bad.length) {
      const use = t.filter(x => x <= end + 0.02 * span), at = l => l.slice(0, use.length);
      if (use.length < 2) wrong('short', 't', 'The curves have to reach at least the second of these times.');
      else {
        const s = c.map(x => use.map(v => readAt(x, Math.min(v, x.end)))), a = curveAtRisk({ t: use, s1: s[0], s0: s[1], r1: at(r[0]), r0: at(r[1]) });
        if (!a.error) {
          for (const [id, m] of [['11', a.m11], ['12', a.m12]]) if (m) out.methods.push({ id, low: false, ...m });
          out.rows = use.slice(1).map((v, i) => ({ from: use[i], to: v, s: [s[0][i + 1], s[1][i + 1]], risk: [a.risk1[i], a.risk0[i]], d: [a.d1[i], a.d0[i]] }));
          if (a.conflict.length) out.notes.push({ code: 'conflict', text: ['Between {a} and {b}, more people stay at risk than the curve allows. Check the numbers at risk, the axis and the curve there.', { a: use[a.conflict[0]], b: use[a.conflict[0] + 1] }] });
          const steep = use.findIndex((v, i) => i && s.some(l => l[i - 1] > 0 && 1 - l[i] / l[i - 1] > 0.4)); if (steep > 0) out.notes.push({ code: 'steep', text: ['A group loses more than 40% between {a} and {b}, so this is less exact. That is as fine as the numbers at risk allow.', { a: use[steep - 1], b: use[steep] }] });
        }
        // The patients themselves, each group to the end of its own curve.
        const total = pair.map((g, i) => { const e = readNumber(k.e?.[g], true); if (e === null || (Number.isInteger(e) && e >= 0 && e <= r[i][0])) return e; wrong('events', `e${g}`, 'Type a whole number, no more than the {n} people at the start.', { n: r[i][0] }); return null; });
        const re = c.map((x, i) => { const l = t.filter(v => v <= x.end + 0.02 * span); return rebuild({ t: x.t, s: x.s, end: x.end, at: l.map(v => Math.min(v, x.end)), r: r[i].slice(0, l.length), events: total[i] }); });
        const m = re.some(x => x.error) ? re[0] : cox({ t1: re[0].time, e1: re[0].event, t0: re[1].time, e0: re[1].event });
        if (m.hr) {
          out.methods.unshift({ id: 'km', low: false, ...m }); out.patients = re;
          re.forEach((x, i) => { if (total[i] !== null && Math.abs(x.events - total[i]) > Math.max(1, 0.05 * total[i])) out.notes.push({ code: 'total', text: ['{group}: the curve and the numbers at risk give {a} events, not {b}. Check them, and that the total is for this outcome.', { group: pair[i], a: x.events, b: total[i] }] }); });
        }
        if (t[0] === 0) pair.forEach((g, i) => { if (Number.isInteger(N[i]) && N[i] !== r[i][0]) out.notes.push({ code: 'n', text: ['{group}: n is {a}, but {b} people are at risk at the start.', { group: g, a: N[i], b: r[i][0] }] }); else if (N[i] === null) N[i] = r[i][0]; });
        else out.notes.push({ code: 'start', text: ['The numbers at risk start at {a}, not at 0, so the events before that are left out.', { a: t[0] }] });
      }
    }
  }
  const lim = ['min', 'max'].map(x => readNumber(k[x])), typed = lim.map(x => x !== null);
  lim.forEach((x, i) => { if (typed[i] && !(typeof x === 'number' && Number.isFinite(x) && x >= 0)) wrong('number', ['min', 'max'][i], 'Type a number, such as 12.'); });
  if (!bad.some(b => ['min', 'max'].includes(b.field)) && typed.every(Boolean)) {
    if (lim[0] > lim[1]) wrong('followup', 'max', 'The longest follow-up cannot be shorter than the shortest.');
    else if (N.every(n => Number.isInteger(n) && n > 0)) {
      const t = readTimes(...c, lim[1]), s = c.map(x => t.map(v => readAt(x, v))), m = curveFollow({ t, s1: s[0], s0: s[1], n1: N[0], n0: N[1], min: lim[0], max: Math.max(lim[1], t.at(-1)) });
      if (!m.error) { const { d1, d0, risk1, risk0, ...rest } = m; out.methods.push({ id: '10', low: true, ...rest }); if (!out.rows.length) out.rows = t.slice(1).map((v, i) => ({ from: t[i], to: v, s: [s[0][i + 1], s[1][i + 1]], risk: [risk1[i], risk0[i]], d: [d1[i], d0[i]] })); }
    } else out.lack = 'n';
  }
  if (bad.length) out.bad = bad;
  // Methods 10 to 12 add up a few long stretches, and can be absurd when few people have the event. Marked when they are far from the best one.
  for (const m of out.methods) m.far = Math.abs(m.lnhr - out.methods[0].lnhr) > Math.log(1.5);
  if (out.methods.some(m => m.far)) out.notes.push({ code: 'far', text: ['A method marked below gives an HR more than 1.5 times away from the first one. That happens when few people have the event or a curve drops steeply. Do not use it here.'] });
  out.main = out.methods.find(m => m.id === k.use) || out.methods[0] || null;
  if (out.main?.id === 'km') out.notes = out.notes.filter(x => x.code !== 'steep');   // that limit is for methods 11 and 12
  const said = readNumber(k.hr); if (said !== null && !(Number.isFinite(said) && said > 0)) out.bad = [...(out.bad || []), { code: 'number', field: 'hr', text: ['Type a number above 0, such as 0.72.'] }];
  else if (said !== null && out.main) {
    const off = h => Math.abs(h / said - 1), v = { a: said, b: Number(out.main.hr.toFixed(2)) }; if (off(out.main.hr) > 0.1) out.notes.push(off(1 / out.main.hr) <= 0.1
      ? { code: 'turned', text: ['The HR in the paper, {a}, compares the groups the other way round. Swap the groups to match it.', v] }
      : { code: 'paper', text: ['The HR in the paper, {a}, is more than 10% away from {b}. Check the axis marks, the lines and the numbers at risk. An adjusted HR can also differ.', v] });
  }
  if (!out.main && !out.bad) out.need = out.lack || (risk || typed.every(Boolean) ? 'events' : 'follow');
  return out;
}
// Where a time and a survival lie in the picture: a function of both, or null when the axes are not plain.
export function placeOn(f) {
  const sc = scales(f); if (sc.y.error || !sc.x || sc.x.error || f.log || f.xlog) return null;
  // Each axis is a sum of so much per pixel across and so much per pixel down, so two of them give the place back.
  const plain = v => { const o = v({ x: 0, y: 0 }); return [v({ x: 1, y: 0 }) - o, v({ x: 0, y: 1 }) - o, o]; }, [a, b, o] = plain(sc.x.value), [c, d, q] = plain(sc.y.value), det = a * d - b * c, top = PERCENT(f); if (!det) return null;
  return (t, s) => { const u = t - o, v = top * (f.km.dir === 'up' ? 1 - s : s) - q; return { x: (d * u - b * v) / det, y: (a * v - c * u) / det }; };
}
// The curve of a rebuilt group as places in the picture.
export function rebuiltPath(f, x) {
  const at = placeOn(f); if (!at) return null;
  const l = steps(x.time, x.event), s = x.start.s; return [at(x.start.t, s), ...l.map(p => at(p.t, s * p.s)), at(Math.max(...x.time), s * (l.at(-1)?.s ?? 1))];
}
const cell = v => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : /^[=+@\t-]/.test(v) ? `'${v}` : v);
// One line for each rebuilt patient: event is 1, or 0 for someone who left without it.
export function patientsCSV(f, t) {
  const r = survival(f), d = Math.max(3, Math.ceil(-Math.log10((curve(f, f.km.pair[0]).end || 1) / 5000)));
  return ['group,time,event', ...(r.patients || []).flatMap((x, i) => x.time.map((v, j) => [v, x.event[j]]).sort((a, b) => a[0] - b[0] || b[1] - a[1]).map(([v, e]) => `${cell(t(f.groups[f.km.pair[i]].name))},${Number(v.toFixed(d))},${e}`))].join('\n') + '\n';
}
function curvesCSV(f, t) {
  const q = cell, out = ['group,time,survival'], d = c => Math.max(3, Math.ceil(-Math.log10((c.end || 1) / 5000)));
  f.groups.forEach((g, i) => { const c = curve(f, i); if (!c.error) c.t.forEach((x, j) => out.push([q(t(g.name)), Number(x.toFixed(d(c))), Number(c.s[j].toFixed(5))].join(','))); });
  return out.join('\n') + '\n';
}

// Take a group out, with everything read for it. The groups after it move up one place.
export function drop(f, g) {
  const to = i => i > g ? i - 1 : i; f.groups.splice(g, 1); f.items = f.items.filter(i => i.g !== g); for (const i of f.items) i.g = to(i.g);
  if (f.km) {
    for (const k of ['curves', 'r', 'e', 'hid']) f.km[k]?.splice(g, 1);
    // The two groups compared: another one takes the place of the one that went, first one with a line.
    const pair = f.km.pair.map(i => i === g ? -1 : to(i)), rest = f.groups.map((_, i) => i).filter(i => !pair.includes(i)).sort((a, b) => !!f.km.curves[b]?.length - !!f.km.curves[a]?.length || a - b); f.km.pair = pair.map(i => i < 0 ? rest[0] ?? 0 : i); if (f.km.print) f.km.print = false;
  }
  turn(f, Math.min(to(f.now.g), f.groups.length - 1));
}

// A saved figure, or null if it is not one this version understands.
export function valid(f) {
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x), text = x => typeof x === 'string' && x.length < 2000, spot = p => obj(p) && Number.isFinite(p.x) && Number.isFinite(p.y);
  const marks = l => Array.isArray(l) && l.length <= 2 && l.every(m => obj(m) && text(m.v) && (m.x === undefined || spot(m))), flag = x => typeof x === 'boolean', at = g => Number.isInteger(g) && !!f.groups[g];
  const ok = obj(f) && f.v === 1 && text(f.name) && ['', ...KINDS].includes(f.kind) && ['', ...ERRS].includes(f.err) && [1, 2].includes(f.ends) && ['', 'range', 'other'].includes(f.whisk) && [f.log, f.xlog, f.xon, f.tilt].every(flag)
    && marks(f.y) && marks(f.x) && Array.isArray(f.groups) && f.groups.length > 0 && f.groups.every(g => obj(g) && text(g.name) && text(g.n) && (g.color === undefined || /^#[0-9a-f]{6}$/.test(g.color))) && obj(f.now) && at(f.now.g) && text(f.now.time)
    && (f.unit === undefined || f.unit === '' || UNITS.includes(f.unit))
    && (f.kind !== 'km' ? f.km === undefined || curveOK(f) : curveOK(f))
    && (f.to === undefined || (obj(f.to) && ['study', 'outcome', 'place', 'page'].every(k => text(f.to[k]))))
    && Array.isArray(f.items) && f.items.length < 2000 && f.items.every(i => obj(i) && at(i.g) && text(i.time) && obj(i.p) && Object.entries(i.p).every(([k, p]) => ['m', 'hi', 'lo', ...BOX].includes(k) && spot(p)));
  return ok ? f : null;
}
function curveOK(f) {
  const k = f.km, text = x => typeof x === 'string' && x.length < 4000, at = g => Number.isInteger(g) && !!f.groups[g];
  return !!k && typeof k === 'object' && ['', 'down', 'up'].includes(k.dir) && ['auto', 'hand', 'pen'].includes(k.pick) && [k.t, k.min, k.max, k.use ?? '', k.hr ?? '', k.at ?? ''].every(text) && [k.r, k.e ?? []].every(l => Array.isArray(l) && l.length <= f.groups.length && l.every(x => x == null || text(x))) && Array.isArray(k.hid ?? []) && (k.hid ?? []).every(l => l == null || (Array.isArray(l) && l.length < 500 && l.every(m => Array.isArray(m) && m.length === 2 && m.every(p => Number.isFinite(p?.x) && Number.isFinite(p?.y)))))
    && (!k.print || [[k.print.who, text], [k.print.check, Number.isFinite]].every(([l, ok]) => Array.isArray(l) && l.length < 200 && l.every(x => Array.isArray(x) && at(x[0]) && ok(x[1]))))
    && Array.isArray(k.pair) && k.pair.length === 2 && k.pair.every(at)
    && Array.isArray(k.curves) && k.curves.length <= f.groups.length && k.curves.every(c => c == null || (Array.isArray(c) && c.length < 5000 && c.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))));
}
// Where the magnifier goes when the pointer q comes near: the nearest free place on its own side of the figure, and on the other side only when its own has no room.
// l: its centre now, R: its radius, w and h: the size of the figure on the screen.
export function aside(l, q, R, w, h) {
  const x0 = R + 10, x1 = Math.max(x0, w - R - 10), y0 = R + 10, y1 = Math.max(y0, h - R - 10), into = (x, a, b) => Math.min(b, Math.max(a, x)), at = { x: into(l.x, x0, x1), y: into(l.y, y0, y1) }, far = Math.hypot(at.x - q.x, at.y - q.y);
  for (const [a, b] of [at.x > w / 2 ? [into(w / 2 + R, x0, x1), x1] : [x0, into(w / 2 - R, x0, x1)], [x0, x1]]) for (const gap of [R + 60, R + 15]) {
    if (far >= gap) return at; let best = null;
    for (let i = 0; i < 72; i++) { const x = q.x + gap * Math.cos(i * Math.PI / 36), y = q.y + gap * Math.sin(i * Math.PI / 36), d = Math.hypot(x - at.x, y - at.y); if (x >= a && x <= b && y >= y0 && y <= y1 && (!best || d < best.d)) best = { x, y, d }; }
    if (best) return { x: best.x, y: best.y };
  }
  return at;
}
