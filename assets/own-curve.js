// A Kaplan-Meier curve from values someone types or pastes, and how far it is from the curve read off a study's figure.
// Plain sums and one drawing: no page code. assets/own-page.js is the page, tests/own.html checks both.
//
// how: 'patients' (for each group the times of those with the event and of those without it: [{ name, e: 'times', c: 'times' }]) or 'points' (survival at certain times, in rows: { t: 'the times', g: [{ name, v: 'the survival at each' }] }).
import { readNumber } from './convert-page.js';
import { readAt, LINES } from './graph.js';
import { steps, survivalAt, misfits, cox, median } from './patients.js';

const num = x => { const v = readNumber(String(x).replace(/\s*%$/, '')); return typeof v === 'number' && Number.isFinite(v) ? v : null; };
const YES = /^(yes|y|true|event|dead|died|death|evet|öldü|olay|نعم|حدث|وفاة)$/i, NO = /^(no|n|false|censored|alive|none|hayır|yaşıyor|sansürlü|لا|حي)$/i;
const HEAD = { time: /time|month|year|week|day|süre|zaman|^ay|yıl|hafta|gün|زمن|وقت|مدة|شهر|أشهر|سنة|يوم/i, event: /event|status|death|dead|died|cens|olay|durum|ölüm|حدث|حالة|وفاة/i, group: /group|arm|treat|^trt|^rx|grup|kol|tedavi|مجموعة|ذراع|علاج/i };
export const LIMIT = 400000;

const isEvent = x => { const v = num(x); return v === 1 || YES.test(x) ? 1 : v === 0 || NO.test(x) ? 0 : v === 2 ? 2 : undefined; };

// The text as rows of cells. Tabs, semicolons, commas or spaces separate, whichever the lines have. With spaces, all but the last numbers are the group's name.
function cells(text) {
  const lines = text.split(/\r?\n/).map((s, line) => ({ line, text: s.replace(/^\ufeff/, '') })).filter(l => l.text.trim()), all = re => lines.length && lines.every(l => re.test(l.text));
  const by = lines.some(l => l.text.includes('\t')) ? '\t' : lines.some(l => l.text.includes(';')) ? ';' : all(/,/) && !all(/^\s*\d+,\d+\s+\S+\s*$/) ? ',' : null;
  return lines.map(l => { let c; if (by) c = l.text.split(by).map(x => x.trim().replace(/^"(.*)"$/, '$1').trim()); else { c = l.text.trim().split(/\s+/); let k = 0; while (k < c.length && num(c[k]) === null) k++; const nums = c.slice(k).every(x => num(x) !== null); if (k > 1 && nums && k < c.length) c = [c.slice(0, k).join(' '), ...c.slice(k)]; } return { ...l, c }; });
}
// A table of patients, pasted or from a file: a line for each, with group, time and event. → { groups: [{ name: '' when it has none, rows: [{ t, e }] }],
//     bad: [{ line, code }] lines that cannot be used, notes: [codes], error: a code when there is nothing to use }
export function read(text) {
  const res = { groups: [], bad: [], notes: [], error: '' }, raw = String(text || ''); if (raw.length > LIMIT) return { ...res, error: 'long' };
  let rows = cells(raw); if (!rows.length) return { ...res, error: 'empty' };
  const head = rows.length > 1 && rows[0].c.every(x => !x || num(x) === null) ? rows.shift().c : null;
  const wide = Math.max(...rows.map(r => r.c.length)), words = k => { const l = rows.map(r => r.c[k]).filter(Boolean); return l.length > 0 && l.filter(x => num(x) === null).length > l.length / 2; }, find = k => head ? head.findIndex(h => HEAD[k].test(h)) : -1;
  const groups = new Map(), put = (name, row) => { const key = name.toLowerCase(); if (!groups.has(key)) groups.set(key, { name, rows: [] }); groups.get(key).rows.push(row); }, time = x => { const v = num(x ?? ''); return v !== null && v >= 0 ? v : null; };

  let at = { time: find('time'), event: find('event'), group: find('group') };
  if (at.time < 0 || at.event < 0 || at.time === at.event) {
    if (wide > 3) return { ...res, error: 'columns' }; if (wide < 2) return { ...res, error: 'two' };
    const g = wide < 3 ? -1 : [0, 2, 1].find(k => words(k) && !rows.every(r => !r.c[k] || isEvent(r.c[k]) !== undefined)) ?? 0, [a, b] = [0, 1, 2].filter(k => k !== g); at = { time: a, event: b, group: g };
  }
  const codes = new Set(rows.map(r => isEvent(r.c[at.event] ?? ''))), two = codes.has(2) && !codes.has(0); if (two) res.notes.push('two');   // 1 and 2, as many files for R have it
  for (const r of rows) {
    const t = time(r.c[at.time]), x = isEvent(r.c[at.event] ?? ''), e = two ? { 1: 0, 2: 1 }[x] : x; if (t === null || !(e === 0 || e === 1)) { res.bad.push({ line: r.line, code: t === null ? 'time' : 'event' }); continue; }
    put(r.c[at.group] || '', { t, e });
  }
  res.groups = [...groups.values()]; if (res.groups.length > 8) return { ...res, groups: [], error: 'groups' };
  if (!res.groups.length) res.error = 'none'; return res;
}
// Those groups as the boxes hold them.
export const boxes = groups => groups.map(({ name, rows }) => { const [c, e] = [0, 1].map(k => rows.filter(r => r.e === k).map(r => r.t).join(' ')); return { name, e, c }; });

const NONE = /^([-–—.*]|na|n\/a)$/i, split = s => String(s || '').trim().split(/[\s;|]+|,\s+/).flatMap(x => (x.match(/,/g) || []).length > 1 ? x.split(',') : x).filter(Boolean);
// Patients, in two boxes for each group. → { groups: [{ g, name, rows }], bad: values that cannot be used, odd: values that may be a slip, notes: [codes], out: the ones left out,
//     error: a code when nothing can be drawn }. Each value is { g: its group, e: its box, line: its place there (from 0), text, t, name }.
// out: the values left out by the person, as { g, e, line, text }. names: what to call groups that have no name.
export function readPatients(who, { out = [], names = [] } = {}) {
  const res = { groups: [], bad: [], odd: [], notes: [], out: [], error: '' };
  who.forEach((w, g) => {
    const name = w.name.trim() || names[g] || `Group ${String.fromCharCode(65 + g)}`, rows = [];
    for (const e of [1, 0]) split(e ? w.e : w.c).forEach((text, line) => { if (NONE.test(text)) return; const t = num(text), x = { g, e, line, text, t, name }; if (t === null || t < 0) res.bad.push({ ...x, code: 'time' }); else (out.some(o => o.g === g && o.e === e && o.line === line && o.text === text) ? res.out : rows).push(x); });
    if (rows.length) res.groups.push({ g, name, rows });
  });
  // A follow-up far beyond everyone else's is more often a slip, such as 180 for 18, than a patient.
  for (const { rows } of res.groups) { const l = [...rows].sort((a, b) => b.t - a.t), n = l.length, far = n < 20 ? 3 : 2; for (let k = Math.min(3, Math.floor(n / 4)); k > 0; k--) if (l[k].t > 0 && l[k - 1].t > far * l[k].t) { l.slice(0, k).forEach(r => res.odd.push({ ...r, code: 'far', next: l[k].t })); break; } }
  if (!res.groups.length) res.error = res.bad.length ? 'none' : 'empty'; return res;
}

// ---- survival at certain times, in rows
// Numbers at risk typed as if they were survival: whole numbers that never rise, and either over 100 or not 100 at time 0. got: the values, t in any order.
// → { t, rows: [{ label, n }] } or null. They are not survival, because people who leave without the event lower them too.
function atRisk(got) {
  const by = [...new Set(got.map(x => x.g))].map(g => got.filter(x => x.g === g).sort((a, b) => a.t - b.t)); if (!by.length || !by.every(l => l.length > 1 && l.every((x, i) => Number.isInteger(x.v) && x.v >= 0 && (!i || x.v <= l[i - 1].v)))) return null;
  if (got.filter(x => x.v > 100).length < 2 && !got.some(x => x.t === 0 && ![0, 1, 100].includes(x.v))) return null;
  const t = [...new Set(got.map(x => x.t))].sort((a, b) => a - b); return { t, rows: by.map(l => ({ label: l[0].name, n: t.map(v => l.find(x => x.t === v)?.v ?? null) })) };
}
// → as readPatients(), without e. risk: the values as numbers at risk, when that is what they look like; over 100 there is no curve then. short: [{ g, a, b }] rows with another number of values than times.
export function readRows(rows, { out = [], names = [] } = {}) {
  const res = { groups: [], bad: [], odd: [], notes: [], out: [], short: [], error: '' }, T = split(rows.t), V = rows.g.map(g => split(g.v)), called = g => rows.g[g].name.trim() || names[g] || `Group ${String.fromCharCode(65 + g)}`;
  if (!T.length && V.every(l => !l.length)) return { ...res, error: 'empty' }; if (!T.length) return { ...res, error: 'times' };
  const t = T.map(x => { const v = num(x); return v !== null && v >= 0 ? v : null; }); t.forEach((x, line) => { if (x === null) res.bad.push({ line, code: 'time' }); });
  const got = V.flatMap((l, g) => { if (l.length && l.length !== T.length) { res.short.push({ g, a: T.length, b: l.length }); return []; } return l.flatMap((x, line) => NONE.test(x) || t[line] === null ? [] : [{ g, line, text: `${T[line]}: ${x}`, t: t[line], v: num(x), name: called(g) }]); });
  const risk = atRisk(got); if (risk) { res.risk = risk; if (got.some(x => x.v > 100)) return res; }
  const sized = got.filter(x => x.v > 0), top = sized.filter(x => x.v > 1.5).length >= sized.length / 2 && sized.length ? 100 : 1, place = ({ g, line, text, t, name }) => ({ g, line, text, t, name });
  for (const x of got) {
    if (x.v === null || x.v < 0 || x.v > top) { res.bad.push({ ...place(x), code: 'percent' }); continue; } if (out.some(o => o.line === x.line && o.text === x.text && o.g === x.g)) { res.out.push(place(x)); continue; }
    let to = res.groups.find(o => o.g === x.g); if (!to) res.groups.push(to = { g: x.g, name: x.name, rows: [] }); to.rows.push({ ...place(x), s: x.v / top });
  }
  for (const x of res.groups) x.rows.sort((a, b) => a.t - b.t || b.s - a.s);
  // Shares that begin near 0 and go up are of people with the event, not without it.
  if (res.groups.length && res.groups.every(x => x.rows[0].s <= .5 && x.rows.at(-1).s >= x.rows[0].s && misfits(x.rows.map(r => 1 - r.s)).length < x.rows.length / 3) && res.groups.some(x => x.rows.at(-1).s > x.rows[0].s)) { res.notes.push('up'); for (const x of res.groups) for (const r of x.rows) r.s = 1 - r.s; }
  for (const x of res.groups) for (const k of misfits(x.rows.map(r => r.s))) res.odd.push({ ...place(x.rows[k]), code: 'rise' });
  if (!res.groups.length) res.error = res.bad.length ? 'none' : 'empty'; return res;
}
// A whole table, pasted or from a file, as rows: times across or times down, a column for each group or one line for each value.
// → { t, g }, or null when it is not such a table
export function rowsFrom(text) {
  const raw = String(text || ''); if (raw.length > LIMIT) return null; let l = cells(raw).map(r => r.c); if (l.length < 2) return null; const turn = m => Array.from({ length: Math.max(...m.map(r => r.length)) }, (_, k) => m.map(r => r[k] ?? ''));
  // The times go up along one side, and beside them each group goes one way.
  const steady = v => { const n = v.map(num).filter(x => x !== null), way = f => n.every((x, i) => !i || f(x, n[i - 1])); return way((a, b) => a <= b) || way((a, b) => a >= b); };
  const fits = m => { const c = turn(m), t = c[0].map(num).filter(x => x !== null); return t.length > 1 && t.length >= m.length - 1 && t.every((x, i) => !i || x > t[i - 1]) ? t.length + (c.slice(1).every(steady) ? 1000 : 0) : 0; };
  if (fits(turn(l)) > fits(l)) l = turn(l);
  const head = num(l[0][0]) === null && (l[0].every(x => num(x) === null) || num(l[1][0]) !== null) ? l.shift() : null, wide = Math.max(...l.map(r => r.length)); if (wide < 2 || !l.length) return null;
  const words = k => l.filter(r => r[k] && num(r[k]) === null).length > l.length / 2, named = head ? head.findIndex(h => HEAD.group.test(h)) : -1;
  // One line for each value. A heading such as "Treatment" can also stand over the survival of a group: then its numbers are not a few that come back.
  const by = named >= 0 && (words(named) || new Set(l.map(r => r[named])).size < l.length) ? named : wide === 3 ? [0, 1, 2].find(words) ?? -1 : -1, blank = '-', cell = x => String(x ?? '').replace(/\s+/g, '') || blank;
  if (by < 0) return wide > 9 ? null : { t: l.map(r => cell(r[0])).join(' '), g: Array.from({ length: wide - 1 }, (_, k) => ({ name: head?.[k + 1] || '', v: l.map(r => cell(r[k + 1])).join(' ') })) };
  const [a, b] = [0, 1, 2].filter(k => k !== by), who = [...new Set(l.map(r => r[by]))], t = [...new Set(l.map(r => cell(r[a])))].sort((x, y) => num(x) - num(y)); if (wide < 3 || who.length > 8) return null;
  return { t: t.join(' '), g: who.map(name => ({ name, v: t.map(x => cell(l.find(r => r[by] === name && cell(r[a]) === x)?.[b])).join(' ') })) };
}

// One group's curve. → { name, t, s, end, exact: whether it is known at every time, censored: times, n, events }
export function curveOf(g, how) {
  if (how === 'patients') { const time = g.rows.map(r => r.t), event = g.rows.map(r => r.e), l = steps(time, event); return { name: g.name, exact: true, t: [0, ...l.map(x => x.t)], s: [1, ...l.map(x => x.s)], end: Math.max(...time), n: time.length, events: event.reduce((a, b) => a + b, 0), censored: [...new Set(g.rows.filter(r => !r.e).map(r => r.t))], time, event }; }
  const t = [0], s = [1]; for (const r of g.rows) { const v = Math.min(r.s, s.at(-1)); if (r.t === t.at(-1)) s[s.length - 1] = v; else { t.push(r.t); s.push(v); } } return { name: g.name, exact: false, t, s, end: t.at(-1), censored: [] };
}
// Survival at time t: { s }, or { from, to } between two listed times, where it is only known to lie between those, the higher first. null past the end.
export function valueAt(c, t, slip = 0) { if (t > c.end + slip) return null; const s = readAt(c, t); if (c.exact || t > c.end || c.t.some(x => Math.abs(x - t) < 1e-9)) return { s }; return { from: s, to: c.s[c.t.findIndex(x => x > t)] }; }
// How far your curve is from the study's, up to where the shorter one ends. A drop that comes a little early or late in one of
// them (within 1% of the time) is not a difference between two whole curves; survival at listed times is compared as it stands. → { most: { t, d }, mean, end }: d and mean as shares; d > 0 when yours is higher
export function compare(own, study) {
  const end = Math.min(own.end, study.end), slip = 0.01 * end; if (!(end > 0)) return null;
  const gap = t => { const s = readAt(own, t), hi = readAt(study, Math.max(0, t - slip)), lo = readAt(study, Math.min(study.end, t + slip)); return s > hi ? s - hi : s < lo ? s - lo : 0; };
  const at = own.exact ? [...new Set([...own.t, ...study.t, end])].filter(t => t <= end).sort((a, b) => a - b) : own.t.filter(t => t > 0 && t <= end); if (!at.length) return null;
  // Both are level between two drops, so the middle of each stretch stands for all of it.
  let most = { t: at[0], d: 0 }; at.forEach((t, k) => { if (own.exact && k === at.length - 1) return; const d = own.exact ? gap((t + at[k + 1]) / 2) : readAt(own, t) - readAt(study, t); if (Math.abs(d) > Math.abs(most.d) + 1e-12) most = { t, d }; });
  const plain = t => Math.abs(readAt(own, t) - readAt(study, t)); return { most, mean: own.exact ? at.slice(1).reduce((s, t, k) => s + plain(at[k]) * (t - at[k]), 0) / end : at.reduce((s, t) => s + plain(t), 0) / at.length, end };
}
export function hazard(a, b) { if (!a?.time || !b?.time) return null; const m = cox({ t1: a.time, e1: a.event, t0: b.time, e0: b.event }); return m.error ? null : m; }
export const half = c => c.time ? median(c.time, c.event) : null;
export const sure = (c, t) => c.time ? survivalAt(c.time, c.event, t) : null;

// ---- the drawing
const STUDY = LINES, OWN = ['#8f004e', '#005c86', '#8a5200', '#2f6a12'];
// A colour someone chose for a curve, made darker for their own values beside it.
const dark = c => `#${[1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * .6).toString(16).padStart(2, '0')).join('')}`, shade = ({ own, k, color }) => color ? own ? dark(color) : color : (own ? OWN : STUDY)[k % 4];
export function ticks(end) { const raw = end / 8.5, ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 3, 5, 6, 10].map(x => x * ten).find(x => x >= raw * (1 - 1e-9)); const nice = [12, 24, 60].find(x => x >= raw && x < 1.6 * step && raw > 6) || step, out = []; for (let k = 0; k * nice <= end * (1 + 1e-9); k++) out.push(Number((k * nice).toPrecision(12))); return out; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// curves: [{ c: a curve, own: whether it is yours, k: its colour, color: another one chosen for it, label }]. words: { y, x, risk } as they should be printed.
export function draw(curves, { up = false, at = [], words }) {
  const W = 760, L = 70, R = 18, T = 18, H = 350, end = Math.max(...curves.map(x => x.c.end)), list = ticks(end), X = t => L + (W - L - R) * t / Math.max(end, list.at(-1)), Y = s => T + H * (up ? s : 1 - s), f = x => x.toFixed(1), out = [], base = T + H, font = 'font-family="IBM Plex Sans, IBM Plex Sans Arabic, Segoe UI, Tahoma, Arial, sans-serif"';
  const text = (x, y, s, o = '') => `<text x="${f(x)}" y="${f(y)}" ${o}>${esc(s)}</text>`;
  for (const v of [0, 20, 40, 60, 80, 100]) { const y = T + H * (1 - v / 100); out.push(`<path d="M${L} ${f(y)}H${W - R}" stroke="${v ? '#ececec' : '#333'}"/>`, text(L - 10, y + 5, v, 'text-anchor="end"')); }
  out.push(`<path d="M${L} ${T}V${base}" stroke="#333"/>`); for (const t of list) out.push(`<path d="M${f(X(t))} ${base}v5" stroke="#333"/>`, text(X(t), base + 21, t, 'text-anchor="middle"'));
  for (const t of at) if (t <= Math.max(end, list.at(-1))) out.push(`<path d="M${f(X(t))} ${T}V${base}" stroke="#777" stroke-dasharray="2 3"/>`);
  const both = curves.some(x => x.own) && curves.some(x => !x.own);
  for (const { c, own, k, color: chosen } of [...curves].sort((a, b) => a.own - b.own)) {
    const color = shade({ own, k, color: chosen }), pts = c.t.map((t, i) => [X(t), Y(c.s[i])]);
    const d = c.exact ? pts.map(([x, y], i) => i ? `H${f(x)}V${f(y)}` : `M${f(x)} ${f(y)}`).join('') + `H${f(X(c.end))}` : 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');
    out.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${own ? 2 : both ? 3 : 2}"${own && both ? ' stroke-dasharray="7 4"' : ''} stroke-linejoin="round"/>`);
    if (!c.exact) out.push(...pts.slice(1).map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="4" fill="${color}"/>`)); else if (own) for (const t of c.censored) { const x = X(t), y = Y(readAt(c, t)); out.push(`<path d="M${f(x)} ${f(y - 5)}v10" stroke="${color}" stroke-width="1.5"/>`); }
  }
  out.push(text((L + W - R) / 2, base + 46, words.x, 'text-anchor="middle"'), `<text transform="translate(20 ${T + H / 2}) rotate(-90)" text-anchor="middle">${esc(words.y)}</text>`);
  let y = base + 76; for (const x of curves) { const { own, label, c } = x; out.push(`<path d="M${L} ${y - 5}h34" stroke="${shade(x)}" stroke-width="${own ? 2 : both ? 3 : 2}"${own && both ? ' stroke-dasharray="7 4"' : ''}/>${c.exact ? '' : `<circle cx="${L + 17}" cy="${y - 5}" r="4" fill="${shade(x)}"/>`}`, text(L + 44, y, label)); y += 23; }
  const who = curves.filter(x => x.own && x.c.time); if (who.length) { y += 14; out.push(text(L, y, words.risk, 'font-weight="600"')); for (const x of who) { const { c, label } = x; y += 20; out.push(text(L, y, label, `fill="${shade(x)}"`)); y += 19; for (const t of list) out.push(text(X(t), y, c.time.filter(v => v >= t).length, 'text-anchor="middle"')); } y += 10; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${f(y)}" width="${W}" height="${f(y)}" direction="ltr" ${font} font-size="14" fill="#222"><rect width="${W}" height="${f(y)}" style="fill:#fff" stroke="none"/>${out.join('')}</svg>`;
}
