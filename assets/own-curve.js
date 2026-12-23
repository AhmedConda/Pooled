// A Kaplan-Meier curve from values someone types or pastes, and how far it is from the curve read off a study's figure.
// Plain sums and one drawing: no page code. assets/own-page.js is the page, tests/own.html checks both.
//
// how: 'patients' (one line per patient: group, time, event) or 'points' (survival at certain times).
import { readNumber } from './convert-page.js';
import { readAt } from './graph.js';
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
// → { groups: [{ name, rows }], bad: [{ line, code }] lines that cannot be used, odd: [{ line, text, code, t }] lines that may be a
//     slip, notes: [codes], error: a code when nothing can be drawn }. rows: { t, e } or { t, s }, with s from 1 down to 0.
// out: the lines left out by the person, as { line, text, name }; name only where one line has a value for each group. names: what to call groups that have no name.
export function read(text, how, { out = [], names = [] } = {}) {
  const res = { groups: [], bad: [], odd: [], notes: [], out: [], error: '' }, raw = String(text || ''); if (raw.length > LIMIT) return { ...res, error: 'long' };
  let rows = cells(raw); if (!rows.length) return { ...res, error: 'empty' };
  const head = rows.length > 1 && rows[0].c.every(x => !x || num(x) === null) || (how === 'points' && rows.length > 1 && num(rows[0].c[0]) === null && num(rows[1].c[0]) !== null) ? rows.shift().c : null;
  const wide = Math.max(...rows.map(r => r.c.length)), words = k => { const l = rows.map(r => r.c[k]).filter(Boolean); return l.length > 0 && l.filter(x => num(x) === null).length > l.length / 2; }, find = k => head ? head.findIndex(h => HEAD[k].test(h)) : -1;
  const fallback = g => names[g] || `Group ${String.fromCharCode(65 + g)}`, groups = new Map(), put = (name, row) => { const n = name || fallback(0), key = n.toLowerCase(); if (!groups.has(key)) groups.set(key, { name: n, rows: [] }); groups.get(key).rows.push(row); };
  const left = r => out.some(o => o.line === r.line && o.text === r.text && (o.name ?? null) === (r.name ?? null)) && res.out.push({ line: r.line, text: r.text, t: r.t, name: r.name }), time = x => { const v = num(x ?? ''); return v !== null && v >= 0 ? v : null; };

  if (how === 'patients') {
    let at = { time: find('time'), event: find('event'), group: find('group') };
    if (at.time < 0 || at.event < 0 || at.time === at.event) {
      if (wide > 3) return { ...res, error: 'columns' }; if (wide < 2) return { ...res, error: 'two' };
      const g = wide < 3 ? -1 : [0, 2, 1].find(k => words(k) && !rows.every(r => !r.c[k] || isEvent(r.c[k]) !== undefined)) ?? 0, [a, b] = [0, 1, 2].filter(k => k !== g); at = { time: a, event: b, group: g };
    }
    const codes = new Set(rows.map(r => isEvent(r.c[at.event] ?? ''))), two = codes.has(2) && !codes.has(0); if (two) res.notes.push('two');   // 1 and 2, as many files for R have it
    for (const r of rows) {
      const t = time(r.c[at.time]), x = isEvent(r.c[at.event] ?? ''), e = two ? { 1: 0, 2: 1 }[x] : x; if (t === null || !(e === 0 || e === 1)) { res.bad.push({ line: r.line, code: t === null ? 'time' : 'event' }); continue; }
      if (!left({ line: r.line, text: r.text, t })) put(at.group < 0 ? '' : r.c[at.group], { t, e, line: r.line, text: r.text });
    }
    res.groups = [...groups.values()]; if (res.groups.length > 8) return { ...res, groups: [], error: 'groups' };
    // A follow-up far beyond everyone else's is more often a slip, such as 180 for 18, than a patient.
    for (const g of res.groups) { const l = [...g.rows].sort((a, b) => b.t - a.t), n = l.length, far = n < 20 ? 3 : 2; for (let k = Math.min(3, Math.floor(n / 4)); k > 0; k--) if (l[k].t > 0 && l[k - 1].t > far * l[k].t) { l.slice(0, k).forEach(r => res.odd.push({ line: r.line, text: r.text, code: 'far', t: r.t, next: l[k].t, name: g.name })); break; } }
  } else {
    if (wide < 2) return { ...res, error: 'pair' };
    let g = find('group'); if (g < 0) g = [0, 1, 2].find(k => k < wide && words(k)) ?? -1; const long = g >= 0, tk = long ? [0, 1, 2].find(k => k !== g) : 0, sk = long ? [[0, 1, 2].filter(k => k !== g)[1]] : Array.from({ length: wide - 1 }, (_, k) => k + 1); if (sk.length > 8 || (long && wide < 3)) return { ...res, error: 'pair' };
    const got = []; for (const r of rows) { const t = time(r.c[tk]); if (t === null) { res.bad.push({ line: r.line, code: 'time' }); continue; } sk.forEach((k, j) => { const x = r.c[k]; if (x === undefined || x === '') return; got.push({ line: r.line, text: r.text, t, v: num(x), name: long ? r.c[g] : head?.[k] || fallback(j) }); }); }
    const sized = got.filter(x => x.v > 0), top = sized.filter(x => x.v > 1.5).length >= sized.length / 2 && sized.length ? 100 : 1, fine = got.filter(x => { const ok = x.v !== null && x.v >= 0 && x.v <= top; if (!ok) res.bad.push({ line: x.line, code: 'percent' }); return ok; }).filter(x => !left(x));
    for (const x of fine) put(x.name, { t: x.t, s: x.v / top, line: x.line, text: x.text }); res.groups = [...groups.values()];
    for (const x of res.groups) x.rows.sort((a, b) => a.t - b.t || b.s - a.s);
    // Shares that begin near 0 and go up are of people with the event, not without it.
    if (res.groups.length && res.groups.every(x => x.rows[0].s <= .5 && x.rows.at(-1).s >= x.rows[0].s && misfits(x.rows.map(r => 1 - r.s)).length < x.rows.length / 3) && res.groups.some(x => x.rows.at(-1).s > x.rows[0].s)) { res.notes.push('up'); for (const x of res.groups) for (const r of x.rows) r.s = 1 - r.s; }
    for (const x of res.groups) for (const k of misfits(x.rows.map(r => r.s))) { const r = x.rows[k]; res.odd.push({ line: r.line, text: r.text, code: 'rise', t: r.t, name: x.name }); }
  }
  res.bad = res.bad.filter((b, k, l) => l.findIndex(x => x.line === b.line) === k); if (!res.groups.length) res.error = res.bad.length ? 'none' : 'empty'; return res;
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
export const STUDY = ['#e5007d', '#009fe3', '#f29100', '#5fb233'], OWN = ['#8f004e', '#005c86', '#8a5200', '#2f6a12'];
export function ticks(end) { const raw = end / 8.5, ten = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 3, 5, 6, 10].map(x => x * ten).find(x => x >= raw * (1 - 1e-9)); const nice = [12, 24, 60].find(x => x >= raw && x < 1.6 * step && raw > 6) || step, out = []; for (let k = 0; k * nice <= end * (1 + 1e-9); k++) out.push(Number((k * nice).toPrecision(12))); return out; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// curves: [{ c: a curve, own: whether it is yours, k: its colour, label }]. words: { y, x, risk } as they should be printed.
export function draw(curves, { up = false, at = [], words }) {
  const W = 760, L = 70, R = 18, T = 18, H = 350, end = Math.max(...curves.map(x => x.c.end)), list = ticks(end), X = t => L + (W - L - R) * t / Math.max(end, list.at(-1)), Y = s => T + H * (up ? s : 1 - s), f = x => x.toFixed(1), out = [], base = T + H, font = 'font-family="IBM Plex Sans, IBM Plex Sans Arabic, Segoe UI, Tahoma, Arial, sans-serif"';
  const text = (x, y, s, o = '') => `<text x="${f(x)}" y="${f(y)}" ${o}>${esc(s)}</text>`;
  for (const v of [0, 20, 40, 60, 80, 100]) { const y = T + H * (1 - v / 100); out.push(`<path d="M${L} ${f(y)}H${W - R}" stroke="${v ? '#ececec' : '#333'}"/>`, text(L - 10, y + 5, v, 'text-anchor="end"')); }
  out.push(`<path d="M${L} ${T}V${base}" stroke="#333"/>`); for (const t of list) out.push(`<path d="M${f(X(t))} ${base}v5" stroke="#333"/>`, text(X(t), base + 21, t, 'text-anchor="middle"'));
  for (const t of at) if (t <= Math.max(end, list.at(-1))) out.push(`<path d="M${f(X(t))} ${T}V${base}" stroke="#777" stroke-dasharray="2 3"/>`);
  const both = curves.some(x => x.own) && curves.some(x => !x.own);
  for (const { c, own, k } of [...curves].sort((a, b) => a.own - b.own)) {
    const color = (own ? OWN : STUDY)[k % 4], pts = c.t.map((t, i) => [X(t), Y(c.s[i])]);
    const d = c.exact ? pts.map(([x, y], i) => i ? `H${f(x)}V${f(y)}` : `M${f(x)} ${f(y)}`).join('') + `H${f(X(c.end))}` : 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');
    out.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${own ? 2 : both ? 3 : 2}"${own && both ? ' stroke-dasharray="7 4"' : ''} stroke-linejoin="round"/>`);
    if (!c.exact) out.push(...pts.slice(1).map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="4" fill="${color}"/>`)); else if (own) for (const t of c.censored) { const x = X(t), y = Y(readAt(c, t)); out.push(`<path d="M${f(x)} ${f(y - 5)}v10" stroke="${color}" stroke-width="1.5"/>`); }
  }
  out.push(text((L + W - R) / 2, base + 46, words.x, 'text-anchor="middle"'), `<text transform="translate(20 ${T + H / 2}) rotate(-90)" text-anchor="middle">${esc(words.y)}</text>`);
  let y = base + 76; for (const { own, k, label, c } of curves) { out.push(`<path d="M${L} ${y - 5}h34" stroke="${(own ? OWN : STUDY)[k % 4]}" stroke-width="${own ? 2 : both ? 3 : 2}"${own && both ? ' stroke-dasharray="7 4"' : ''}/>${c.exact ? '' : `<circle cx="${L + 17}" cy="${y - 5}" r="4" fill="${OWN[k % 4]}"/>`}`, text(L + 44, y, label)); y += 23; }
  const who = curves.filter(x => x.own && x.c.time); if (who.length) { y += 14; out.push(text(L, y, words.risk, 'font-weight="600"')); for (const { c, k, label } of who) { y += 20; out.push(text(L, y, label, `fill="${OWN[k % 4]}"`)); y += 19; for (const t of list) out.push(text(X(t), y, c.time.filter(v => v >= t).length, 'text-anchor="middle"')); } y += 10; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${f(y)}" width="${W}" height="${f(y)}" direction="ltr" ${font} font-size="14" fill="#222"><rect width="${W}" height="${f(y)}" style="fill:#fff" stroke="none"/>${out.join('')}</svg>`;
}
