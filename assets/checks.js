// The checks on the extraction table: signs that a number was misread, mistyped or used twice.
// Each is a warning, never a block: a number can stay, with a written reason. No page code here;
// assets/extract-page.js shows the flags, and tests/checks.html holds cases for every check.
//
// runChecks(p, { arm, t }) → [{ code, key, study, outcomes: [ids], cells: [[rowId, armId, field]], text: [words, vars], kept }]
//   arm: an arm's name for the reader. t: translates the few words that go inside a list.
//   key holds the numbers it is about, so a reason stops counting when they change.
//   kept: the reason, or null while the flag is open. Reasons live in p.kept, by key.
import { KEYS, NUMS, same, armOf, filled, refOf } from './extract.js';
import { readNumber } from './convert-page.js';
import { readPaper } from './paper.js';

export const CHECKS = {
  events: { title: 'More events than people', why: 'This cannot be, so one of the numbers was misread or mistyped.' },
  ci: { title: 'Ratio that does not fit its CI', why: 'A ratio lies inside its CI, and close to the middle of it on the log scale. If not, a number was misread, or the CI belongs to another result.' },
  zero: { title: 'SD or mean of 0', why: 'A meta-analysis cannot use an SD of 0, and a mean of 0 made from a median can flip the direction of the effect. The data are probably skewed.' },
  sd_far: { title: 'SD far from the other studies', why: 'The usual cause is an SE entered as an SD, or another scale or unit. Check what the paper calls it.' },
  scale: { title: 'Does not fit the scale', why: 'These numbers do not go with the lowest and highest score you set. Check the scale the paper used, and whether the SD is really an SD.' },
  totals: { title: 'Group sizes that disagree', why: 'One arm should have one n for everything measured at the same time, and never more than were randomised. Look for people lost to follow-up, or arms the wrong way round.' },
  same: { title: 'Same numbers in two outcomes', why: 'The paper may report the two together, such as “nausea and vomiting”. Then it is one combined outcome, not two.' },
  change: { title: 'Change score without r', why: 'The SD of a change depends on r, the correlation between before and after. Write the r you used under “How you got these numbers”, such as r = 0.5. If the paper gives this SD itself, paste its words.' },
  shared: { title: 'Shared control group', why: 'A control group compared with two treatments counts its people twice. Combine the treatment arms, or split the control group between them.' },
  times: { title: 'Several time points', why: 'One analysis should use each study once. Keep the time point your protocol names, or write how you will use the others.' },
};

const num = (raw, whole) => { const x = readNumber(raw ?? '', whole); return typeof x === 'number' && Number.isFinite(x) ? x : null; };
const show = (x, d = 4) => String(Number(x.toPrecision(d)));
const median = l => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const half = raw => 0.5 * 10 ** -((String(raw).split(/[.,]/)[1] || '').length);   // what rounding may have hidden

export const CHANGE = /(?<!\p{L})(?:changes?|delta|reductions?|decreases?|increases?|improvements?|differences? from baseline)(?!\p{L})|[Δ∆]|değiş|تغي[ّ]?ر/iu;
const HAS_R = /(?<!\p{L})(?:r|corr(?:elation)?(?: coefficient)?|korelasyon|الارتباط)\s*(?:=|:|≈|~|of|is)?\s*([-−]?(?:0?[.,٫]\d+|[01](?![\d.,])))/iu;
// The r stated in some words, such as r = 0.5, or ''.
export const rIn = s => HAS_R.exec(s)?.[1].replace(/[,٫]/, '.').replace('−', '-').replace(/^(-?)\./, '$10.') || '';
const GRAPH = /graph|figure|(?<!\p{L})fig(?!\p{L})|plot|digiti[sz]|grafi|şekil|الشكل|رسم/iu;
const MEDIAN = /median|medyan|ortanca|الوسيط/iu;
const SPREADS = ['meansd', 'meanse', 'meanci', 'iqr', 'range', 'five'];

// How many people were randomised, from headings such as "Intervention N" or "Sample size (total)" under Study details.
const FILLER = new Set(['n', 'for', 'of', 'in', 'the', 'group', 'arm', 'size', 'sample', 'number', 'no', 'total', 'randomised', 'randomized', 'allocated', 'patients', 'participants', 'orneklem', 'buyuklugu', 'toplam', 'sayısı', 'sayisi', 'العدد', 'الكلي', 'حجم', 'العينة'].map(same));
const SIZE = new Set(['n', 'size', 'number', 'total', 'randomised', 'randomized', 'allocated', 'buyuklugu', 'toplam', 'sayısı', 'sayisi', 'العدد', 'حجم'].map(same));
function randomised(p, study) {
  const out = {};
  for (const [field, value] of Object.entries(p.studies.find(s => s.name === study)?.info || {})) {
    const n = num(String(value).split('\n')[0], true); if (!Number.isInteger(n) || n < 1) continue;
    const words = same(field).split(' '), rest = words.filter(w => !FILLER.has(w)).join(' '); if (!words.some(w => SIZE.has(w))) continue;
    const i = armOf(rest), arm = p.arms.find(a => same(a.name) === rest) || (p.arms.length === 2 && i !== null ? p.arms[i] : null);
    if (!rest) out.total ??= n; else if (arm) out[arm.id] ??= n;
  }
  return out;
}

export function runChecks(p, { arm = a => a.name, t = s => s } = {}) {
  const flags = new Map(), arms = p.arms, nameOf = (id, o) => { const e = arm(arms.find(a => a.id === id)), ref = refOf(p, o); return ref ? t('{e} vs {c}', { e, c: arm(ref) }).replace('{e}', () => e).replace('{c}', () => arm(ref)) : e; };
  const add = (code, study, id, outcomes, cells, words, vars = {}) => {
    const key = JSON.stringify([code, study, ...id]), old = flags.get(key);
    if (old) { old.cells.push(...cells); for (const o of outcomes) if (!old.outcomes.includes(o)) old.outcomes.push(o); return; }
    flags.set(key, { code, key, study, outcomes: [...outcomes], cells: [...cells], text: [words, vars], kept: p.kept?.[key] ?? null });
  };
  // Every row with numbers in it, its cells read once.
  const kinds = Object.fromEntries(p.outcomes.map(o => [o.id, o])), rows = p.rows.filter(r => r.study && kinds[r.outcome]).map(r => {
    const c = {}; for (const a of arms) if (filled(r.cells[a.id])) c[a.id] = Object.fromEntries(NUMS.map(k => [k, num(r.cells[a.id][k], k === 'n' || k === 'event')]));
    return { r, id: r.id, study: r.study, time: same(r.time), o: kinds[r.outcome], c, on: Object.keys(c) };
  }).filter(x => x.on.length);
  const of = o => rows.filter(x => x.o === o), sameTime = (x, y) => x.time === y.time || !x.time || !y.time;
  const alike = (a, b, kind) => (kind === 'mean' ? ['mean', 'sd'] : KEYS[kind]).every(k => a?.[k] != null && a[k] === b?.[k]) && a.n === b.n;

  for (const x of rows) for (const a of x.on) {
    const c = x.c[a], raw = x.r.cells[a], src = raw.src || {}, at = k => [[x.id, a, k]], one = (code, id, k, words, vars) => add(code, x.study, [x.id, a, ...id], [x.o.id], at(k), words, { arm: nameOf(a, x.o), ...vars });
    if (x.o.kind === 'event') { if (c.event !== null && c.n !== null && c.event > c.n) one('events', [c.event, c.n], 'event', '{arm}: {k} events in {n} people.', { k: raw.event, n: raw.n }); continue; }
    if (x.o.kind === 'ratio') {
      const { est, lower: lo, upper: hi } = c; if (!(lo > 0 && hi > 0)) continue; const v = { x: raw.est, a: raw.lower, b: raw.upper }, id = [est, lo, hi];
      if (lo >= hi) one('ci', id, 'lower', '{arm}: the lower limit, {a}, is not below the upper limit, {b}.', v); else if (!(est > 0)) continue;
      else if (est < lo || est > hi) one('ci', id, 'est', '{arm}: {x} is not inside its CI, {a} to {b}.', v);
      else {   // how far from the middle, after what rounding may have hidden
        const ends = (y, s) => { const h = half(s); return [Math.log(Math.max(y - h, y / 2)), Math.log(y + h)]; }, [e, l, u] = [ends(est, raw.est), ends(lo, raw.lower), ends(hi, raw.upper)], far = Math.max(0, e[0] - (l[1] + u[1]) / 2, (l[0] + u[0]) / 2 - e[1]);
        if (far > 0.1 * Math.log(hi / lo)) one('ci', id, 'est', '{arm}: {x} is not near the middle of its CI, {a} to {b}, on the log scale.', v);
      }
      continue;
    }
    // An SD of 0, or a mean of 0 or skewed numbers that came from a median.
    if (c.sd === 0) one('zero', ['sd'], 'sd', '{arm}: the SD is 0.');
    else if (c.mean === 0 && (/^Luo/.test(src.by || '') || MEDIAN.test(`${src.how || ''} ${src.quote || ''}`))) one('zero', ['mean'], 'mean', '{arm}: the mean of 0 comes from a median.');
    else if (src.skew && src.by) one('zero', ['skew', c.mean, c.sd], 'mean', '{arm}: the median and its limits look skewed (Shi 2023 test).');
    // An SD under a fifth or over five times the middle one of the other studies.
    if (c.sd > 0) {
      const rest = of(x.o).filter(y => y.study !== x.study).flatMap(y => y.on.filter(b => y.c[b].sd > 0).map(b => [y.study, y.c[b].sd]));
      const m = new Set(rest.map(y => y[0])).size >= 2 ? median(rest.map(y => y[1])) : null, v = { x: raw.sd, m: m && show(m) };
      if (m && c.sd < m / 5) { const n = c.n > 1; one('sd_far', [c.sd], 'sd', n ? '{arm}: the SD, {x}, is {k} times smaller than in the other studies (median {m}). If it is an SE, the SD is {y}.' : '{arm}: the SD, {x}, is {k} times smaller than in the other studies (median {m}).', { ...v, k: show(m / c.sd, 2), ...(n ? { y: show(c.sd * Math.sqrt(c.n)) } : {}) }); }
      if (m && c.sd > m * 5) one('sd_far', [c.sd], 'sd', '{arm}: the SD, {x}, is {k} times larger than in the other studies (median {m}).', { ...v, k: show(c.sd / m, 2) });
    }
    // The scale, when its ends are known. The highest SD for a mean is √((mean − lowest)(highest − mean) n / (n − 1)).
    const lo = num(x.o.min), hi = num(x.o.max);
    if (lo !== null && hi !== null && hi > lo && c.mean !== null) {
      const v = { m: raw.mean, a: x.o.min, b: x.o.max, x: raw.sd }, id = [c.mean, c.sd, lo, hi];
      if (c.mean < lo || c.mean > hi) one('scale', id, 'mean', '{arm}: a mean of {m} is outside the scale, {a} to {b}.', v);
      else if (c.sd > 0) {
        const h = half(raw.mean), m = Math.min(Math.max((lo + hi) / 2, c.mean - h, lo), c.mean + h, hi), top = Math.sqrt((m - lo) * (hi - m) * (c.n > 1 ? c.n / (c.n - 1) : 1));
        if (c.sd - half(raw.sd) > top) one('scale', id, 'sd', '{arm}: an SD of {x} is not possible with a mean of {m} on a scale of {a} to {b}. The highest possible is {y}.', { ...v, y: show(top, 3) });
        else if (c.sd > Math.min(c.mean - lo, hi - c.mean)) one('scale', id, 'sd', '{arm}: the SD, {x}, is larger than the distance from the mean to the end of the scale, so the data are skewed.', v);
      }
    }
  }

  // A change with an SD, and nothing that says where the SD came from.
  for (const x of rows) if (x.o.kind === 'mean' && CHANGE.test(x.o.name)) {
    const open = { graph: [], none: [] };
    for (const a of x.on) {
      if (x.c[a].sd === null) continue; const s = x.r.cells[a].src || {}, words = `${s.how || ''} ${s.quote || ''}`; if (s.by || s.read || HAS_R.test(words)) continue;
      const q = readPaper(s.quote, { want: 'mean' }); if (q.state === 'ok' && SPREADS.includes(q.type)) continue;
      open[GRAPH.test(`${s.how || ''} ${s.place || ''}`) ? 'graph' : 'none'].push(a);
    }
    for (const [k, l] of Object.entries(open)) if (l.length) add('change', x.study, [x.id, k, ...l.map(a => [a, x.c[a].sd])], [x.o.id], l.map(a => [x.id, a, 'sd']), k === 'graph' ? 'read from a graph, with no r stated, for {arms}.' : 'no r is stated for {arms}.', { arms: l.map(nameOf).join(', ') });
  }

  for (const study of new Set(rows.map(x => x.study))) {
    const mine = rows.filter(x => x.study === study), R = randomised(p, study), [a, b] = arms.map(x => x.id); let swapped = false;
    // n against the number randomised. The same mistake in several outcomes is one flag.
    for (const x of mine) {
      const n = i => x.c[i]?.n ?? null, over = x.on.filter(i => R[i] && n(i) > R[i]), put = (id, l, words, vars) => add('totals', study, id, [x.o.id], l.map(i => [x.id, i, 'n']), words, vars);
      if (arms.length === 2 && R[a] && R[b] && R[a] !== R[b] && n(a) === R[b] && n(b) === R[a]) { swapped = true; put(['swap', n(a), n(b)], [a, b], 'the arms may be swapped. n is {x} and {y}, but {y} and {x} were randomised.', { x: n(a), y: n(b) }); continue; }
      for (const i of over) put([i, n(i), R[i]], [i], '{arm}: n is {x}, but {y} were randomised.', { arm: nameOf(i), x: n(i), y: R[i] });
      const sum = x.on.reduce((s, i) => s + (n(i) || 0), 0); if (!over.length && R.total && sum > R.total) put(['total', sum, R.total], x.on, 'the arms add up to {x}, but the study has {y} people.', { x: sum, y: R.total });
    }
    // One arm with different n at one time. The odd ones out are marked.
    for (const time of new Set(mine.map(x => x.time))) for (const i of arms.map(x => x.id)) {
      const by = new Map(); for (const x of mine) if (x.time === time && x.c[i]?.n != null) by.set(x.c[i].n, [...(by.get(x.c[i].n) || []), x]);
      const l = [...by].sort((x, y) => y[1].length - x[1].length); if (l.length < 2 || (swapped && l.every(([n]) => n === R[a] || n === R[b])) || new Set(l.flatMap(([, xs]) => xs.map(x => x.o))).size < 2) continue;
      const odd = l.filter(([, xs]) => xs.length < l[0][1].length), marked = (odd.length ? odd : l).flatMap(([, xs]) => xs), names = xs => { const s = [...new Set(xs.map(x => x.o.name))]; return s.slice(0, 3).join(', ') + (s.length > 3 ? ` +${s.length - 3}` : ''); };
      add('totals', study, ['n', time, i, ...l.map(([n]) => n)], marked.map(x => x.o.id), marked.map(x => [x.id, i, 'n']), '{arm}: n is {list}.', { arm: nameOf(i), list: l.map(([n, xs]) => `${n} (${names(xs)})`).join(', ') });
    }
    // The same results under two outcomes. Nobody having either event is no sign of it.
    mine.forEach((x, k) => mine.slice(k + 1).forEach(y => {
      if (x.o === y.o || x.o.kind !== y.o.kind || x.o.sm !== y.o.sm || x.on.length < (x.o.kind === 'ratio' ? 1 : 2) || x.on.join() !== y.on.join() || !sameTime(x, y) || !x.on.every(i => alike(x.c[i], y.c[i], x.o.kind))) return;
      const ev = x.o.kind === 'event', ra = x.o.kind === 'ratio'; if (ra && refOf(p, x.o) !== refOf(p, y.o)) return; if (ev && x.on.every(i => !x.c[i].event)) return;
      const list = x.on.map(i => (ev ? `${x.c[i].event}/${x.c[i].n}` : ra ? `${x.o.sm} ${x.c[i].est} (${x.c[i].lower}–${x.c[i].upper})` : `${x.c[i].mean} (${x.c[i].sd})`));
      add('same', study, [x.id, y.id, ...list], [x.o.id, y.o.id], [x, y].flatMap(z => z.on.map(i => [z.id, i, KEYS[z.o.kind][0]])), '{list} under both {a} and {b}.', { list: list.join(', '), a: x.o.name, b: y.o.name });
    }));
    for (const o of p.outcomes) {
      const l = mine.filter(x => x.o === o);
      if (l.length > 1) add('times', study, [o.id, ...l.map(x => x.time)], [o.id], l.map(x => [x.id, '', 'time']), '{n} rows: {list}.', { n: l.length, list: l.map(x => x.r.time.trim() || t('no time given')).join(' · ') });
    }
    // One control group, two comparisons: more than two arms in a row, or one trial entered under two names.
    for (const x of mine) {
      const ra = x.o.kind === 'ratio', all = x.on.length + (refOf(p, x.o) ? 1 : 0); if (all > 2) add('shared', study, x.on, [x.o.id], x.on.map(i => [x.id, i, ra ? 'est' : 'n']), '{n} arms in one row.', { n: all }); if (ra) continue;
      const who = s => [same(s).split(' ')[0], s.match(/(?:19|20)\d\d/)?.[0]].join();
      for (const y of of(x.o)) if (rows.indexOf(y) > rows.indexOf(x) && y.study !== study && who(y.study) === who(study) && sameTime(x, y))
        for (const i of x.on) if (alike(x.c[i], y.c[i], x.o.kind)) add('shared', study, [y.study, i, x.o.id, x.c[i].event ?? x.c[i].mean, x.c[i].n], [x.o.id], [x, y].map(z => [z.id, i, KEYS[z.o.kind][0]]), '{arm} has the same numbers in {b}.', { arm: nameOf(i), b: y.study });
    }
  }
  const order = Object.keys(CHECKS); return [...flags.values()].sort((x, y) => order.indexOf(x.code) - order.indexOf(y.code));
}


// Writing down why flagged numbers stay, and taking that back.
export function keep(p, keys, reason) {
  const text = String(reason ?? '').replace(/\s+/g, ' ').trim(); if (!text || !keys.length) return false;
  p.kept ??= {}; for (const k of keys) p.kept[k] = text; return true;
}
export function unkeep(p, key) { if (p.kept) delete p.kept[key]; }
