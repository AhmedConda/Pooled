// Compares two extraction tables of the same review, made by two people, and makes the table they agree on.
// Neither table is ever changed. No page code here; assets/compare-page.js shows it, and tests/compare.html holds the cases.
//
// compare(a, b, links) → { questions, units, others, counts }
//   questions: names in one table with no match in the other: { id, kind: 'arm' | 'outcome' | 'study' | 'row', a: name, where, options: [{ id, name, n }], likely, answer, open }
//     open: it looks like one of the options, and nobody has said yet. Such names are not matched until someone does.
//     links holds the answers: { question id: option id, or '-' for "not in the other table" }
//   units: every number: { id, type: 'num', outcome, study, time, arm, key, a, b, srcA, srcB, is: 'same' | 'differ' | 'a' | 'b' }, 'a' and 'b' being the table that has it
//     key 'raw': a result still as the paper prints it, with a and b in words. When only one of the two has turned it into numbers, that is
//     one question, printed or converted, so an agreed cell never holds numbers beside printed ones they did not come from.
//   others: scales and study details of what both tables have, in the same form. counts: of numbers only.
// part(p, ids) → the part of a table that is compared: these outcomes, their studies, and what their own sheets say about each study.
// agreed(a, b, links, choices, { titles, today, t, arm }) → a new table. choices: { unit id: { pick: 'a' | 'b' | 'own' | 'none', v, why } }
import { KEYS, same as plainName, studyKey, filled, wrong, nextId, empty, refOf, infoIn } from './extract.js';
import { readNumber } from './convert-page.js';
import { runChecks } from './checks.js';
import { waiting, partsOf, rawText, resultText } from './printed.js';

const seen = new Map(), same = s => { let k = seen.get(s); if (k === undefined) { if (seen.size > 20000) seen.clear(); seen.set(s, k = plainName(s)); } return k; };   // names are compared many times
const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim(), num = (raw, whole) => { const x = readNumber(String(raw), whole); return typeof x === 'number' && Number.isFinite(x) ? x : null; };
const equal = (a, b, whole) => { const x = num(a, whole), y = num(b, whole); return x === null || y === null ? tidy(a) === tidy(b) : x === y; };
const RESULT = ['mean', 'sd', 'event'], sameRaw = (x, y) => !!x && !!y && x.type === y.type && partsOf(x).join() === partsOf(y).join() && partsOf(x).every(k => equal(x[k], y[k]));
// Whether the printed numbers are what is compared, and the words for each side.
const printed = (ca, cb, kind) => { if (![ca, cb].some(waiting)) return null; const say = c => (c && (waiting(c) || RESULT.some(k => c[k])) ? resultText(c, kind) : ''); return { a: say(ca), b: say(cb), same: [ca, cb].every(waiting) && sameRaw(ca.raw, cb.raw) }; };
const alike = (a, b) => tidy(a).toLowerCase() === tidy(b).toLowerCase();

// every: also the studies that have rows in other outcomes only.
export function part(p, ids, every = false) {
  const outcomes = p.outcomes.filter(o => ids.includes(o.id)), rows = p.rows.filter(r => ids.includes(r.outcome)), has = l => new Set(l.map(r => r.study)), mine = has(rows), any = has(p.rows), said = (l, f) => l.some(o => o.fields?.includes(f));
  const fields = p.fields.filter(f => said(outcomes, f) || !said(p.outcomes, f)), about = s => Object.fromEntries(fields.map(f => [f, infoIn(p, s, f, outcomes).join('\n')]).filter(x => x[1]));
  const arms = outcomes.length === p.outcomes.length ? p.arms : p.arms.filter(a => rows.some(r => filled(r.cells[a.id])) || outcomes.some(o => o.ref === a.id));   // an arm only other outcomes have is not asked about
  return { ...p, arms: arms.length ? arms : p.arms, outcomes, rows, fields, studies: p.studies.filter(s => every || mine.has(s.name) || !any.has(s.name)).map(s => ({ ...s, info: about(s) })) };
}

// ---- does one name look like the other? Only to decide what to ask.
function apart(a, b) { let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; }
export const near = (a, b) => { const n = Math.min(a.length, b.length); return a === b || (n >= 3 && (a.startsWith(b) || b.startsWith(a))) || (n >= 4 && apart(a, b) <= (n >= 7 ? 2 : 1)); };
const words = s => same(s).split(' ');
const LIKE = {
  arm: () => true, study: (a, b) => near(words(a)[0], words(b)[0]) || near(same(a).replace(/ /g, ''), same(b).replace(/ /g, '')),
  outcome: (a, b) => near(same(a), same(b)) || words(a).some(x => x.length >= 4 && words(b).some(y => y.length >= 4 && near(x, y))),
  row: (a, b) => !tidy(a) || !tidy(b) || same(a) === same(b) || words(a).some(x => (x.length >= 4 || /\d/.test(x)) && words(b).includes(x)),
};
// Pairs two lists by name. A name that is there twice is never paired by itself.
function pair(kind, la, lb, name, links, questions, where = '', prefix = '', fits = () => true) {
  const key = x => same(name(x)), pairs = [], idOf = x => x.id ?? x.name;
  const clash = (x, y) => kind === 'study' && [x, y].every(z => studyKey(name(z)) !== key(z)) && studyKey(name(x)) !== studyKey(name(y));   // two different marks
  // Studies first with their footnote marks, so that "Lee 2011*" goes to "Lee 2011*" and not to "Lee 2011#".
  for (const by of kind === 'study' ? [x => studyKey(name(x)), key] : [key]) {
    const once = (l, x) => l.filter(y => by(y) === by(x) && fits(x, y)).length === 1;
    for (const x of la) if (!pairs.some(p => p[0] === x) && once(la, x)) { const hit = lb.filter(y => by(y) === by(x) && fits(x, y)); if (hit.length === 1 && once(lb, hit[0]) && !clash(x, hit[0]) && !pairs.some(p => p[1] === hit[0])) pairs.push([x, hit[0]]); }
  }
  const restA = la.filter(x => !pairs.some(p => p[0] === x)), restB = lb.filter(y => !pairs.some(p => p[1] === y)), qid = x => JSON.stringify([kind, prefix, idOf(x)]), taken = new Map();
  for (const x of restA) { const y = restB.find(y => idOf(y) === links[qid(x)] && fits(x, y)); if (y && ![...taken.values()].includes(y)) taken.set(x, y); }
  const nth = (l, x) => (l.filter(y => key(y) === key(x)).length > 1 ? l.indexOf(x) + 1 : 0);
  for (const x of restA) {
    const mine = taken.get(x), free = restB.filter(y => fits(x, y) && (y === mine || ![...taken.values()].includes(y))); if (!free.length) continue;
    const likely = free.filter(y => LIKE[kind](name(x), name(y))).map(idOf), answer = mine ? idOf(mine) : links[qid(x)] === '-' ? '-' : '';
    questions.push({ id: qid(x), kind, a: name(x), n: nth(la, x), where, options: free.map(y => ({ id: idOf(y), name: name(y), n: nth(lb, y) })), likely, answer, open: !!likely.length && !answer });
  }
  pairs.push(...taken); const all = la.map(x => pairs.find(p => p[0] === x) || [x, null]); return [...all, ...lb.filter(y => !pairs.some(p => p[1] === y)).map(y => [null, y])];
}

function match(a, b, links) {
  const questions = [], name = x => x.name, arms = pair('arm', a.arms, b.arms, name, links, questions);
  // Outcomes can only be the same when they hold the same thing. For ratios: the same ratio, against the same arm.
  const holds = new Map([a, b].flatMap((p, i) => p.outcomes.map(o => { const ref = refOf(p, o); return [o, JSON.stringify([o.kind, o.sm || '', ref ? arms.findIndex(x => x[i] === ref) : -1])]; })));
  const outcomes = pair('outcome', a.outcomes, b.outcomes, name, links, questions, '', '', (x, y) => holds.get(x) === holds.get(y)), studies = pair('study', a.studies, b.studies, name, links, questions), rows = [];
  // Rows go in the order of the first table, then those only the second has.
  for (const [oa, ob] of outcomes) for (const [sa, sb] of [...studies, [{ name: '' }, null], [null, { name: '' }]]) {
    const ra = oa && sa ? a.rows.filter(r => r.outcome === oa.id && r.study === sa.name) : [], rb = ob && sb ? b.rows.filter(r => r.outcome === ob.id && r.study === sb.name) : []; if (!ra.length && !rb.length) continue;
    const l = ra.length && rb.length ? pair('row', ra, rb, r => r.time, links, questions, `${sa.name} · ${oa.name}`, `${oa.id}/${sa.name}`) : [...ra.map(r => [r, null]), ...rb.map(r => [null, r])]; rows.push(...l.map(([x, y]) => ({ oa, ob, sa: sa?.name ? sa : null, sb: sb?.name ? sb : null, x, y })));
  }
  return { questions, arms, outcomes, studies, rows };
}

export function compare(a, b, links = {}, { t } = {}) {
  const m = match(a, b, links), units = [], others = [];
  const state = (x, y, eq) => (x && y ? (eq(x, y) ? 'same' : 'differ') : x ? 'a' : 'b');
  for (const { oa, ob, sa, sb, x, y } of m.rows) for (const [xa, xb] of m.arms) {
    const ca = xa && x?.cells[xa.id], cb = xb && y?.cells[xb.id], o = oa || ob, vs = refOf(oa ? a : b, o)?.name, raw = printed(ca, cb, o.kind);
    for (const key of raw ? ['raw', 'n'] : KEYS[o.kind]) {
      const va = key === 'raw' ? raw.a : tidy(ca?.[key]), vb = key === 'raw' ? raw.b : tidy(cb?.[key]); if (!va && !vb) continue;
      units.push({ id: JSON.stringify([x?.id || '', y?.id || '', xa?.id || '', xb?.id || '', key]), type: 'num', outcome: o.name, group: `${oa?.id || ''}/${ob?.id || ''}`, study: (sa || sb)?.name || '', time: tidy(x?.time) || tidy(y?.time), arm: (xa || xb).name, armOf: xa || xb, ...(o.sm ? { sm: o.sm } : {}), ...(vs ? { vs } : {}), key, a: va, b: vb, srcA: ca?.src, srcB: cb?.src, is: state(va, vb, (p, q) => (key === 'raw' ? raw.same : equal(p, q, key === 'n' || key === 'event'))), ...(key === 'raw' && t ? { sayA: va && resultText(ca, o.kind, t), sayB: vb && resultText(cb, o.kind, t) } : {}) });
    }
  }
  for (const [oa, ob] of m.outcomes) if (oa && ob) for (const key of ['min', 'max']) if (oa[key] || ob[key]) others.push({ id: JSON.stringify(['scale', oa.id, ob.id, key]), type: 'scale', outcome: oa.name, study: '', time: '', arm: '', key, a: tidy(oa[key]), b: tidy(ob[key]), is: state(oa[key], ob[key], equal) });
  for (const [sa, sb] of m.studies) if (sa && sb) for (const [fa, fb] of fieldsOf(a, b)) {
    const va = String(fa ? sa.info[fa] ?? '' : '').trim(), vb = String(fb ? sb.info[fb] ?? '' : '').trim(); if (va || vb) others.push({ id: JSON.stringify(['info', sa.name, sb.name, fa || fb]), type: 'info', outcome: '', study: sa.name, time: '', arm: '', key: fa || fb, a: va, b: vb, is: state(va, vb, alike) });
  }
  const n = is => units.filter(u => u.is === is).length; return { questions: m.questions, units, others, counts: { both: n('same') + n('differ'), same: n('same'), differ: n('differ'), a: n('a'), b: n('b') } };
}
const fieldsOf = (a, b) => { const free = [...b.fields], out = a.fields.map(f => { const i = free.findIndex(g => same(g) === same(f)); return [f, i < 0 ? null : free.splice(i, 1)[0]]; }); return [...out, ...free.map(g => [null, g])]; };

// ---- settling
// What is wrong with a value of your own, in words, or null. An empty one is not wrong yet, only not there.
export const ownWrong = (u, v) => (!tidy(v) || u.type !== 'num' && u.type !== 'scale' ? null : wrong(u.type === 'num' ? u.key : 'mean', tidy(v)));
export const settled = (u, c) => u.is === 'same' || (c?.pick === 'a' ? !!u.a : c?.pick === 'b' ? !!u.b : c?.pick === 'none' ? true : c?.pick === 'own' ? u.key !== 'raw' && !!tidy(c.v) && !ownWrong(u, c.v) : false);
export const unsettled = (r, choices) => [...r.units, ...r.others].filter(u => !settled(u, choices[u.id]));
export const value = (u, c) => (u.is === 'same' ? u.a : c.pick === 'a' ? u.a : c.pick === 'b' ? u.b : c.pick === 'own' ? (u.type === 'num' || u.type === 'scale' ? tidy(c.v) : String(c.v).trim()) : '');

const LABEL = { mean: 'Mean', sd: 'SD', n: 'n', event: 'Events', lower: 'Lower 95% CI', upper: 'Upper 95% CI', raw: 'As printed' };
const WORDS = ['page', 'place', 'quote', 'how', 'agreed'], WORKED = ['by', 'read', 'skew', 'm0', 's0', 'm1', 's1', 'r', 'ra'];
// Where a result came from: the words of every table a number was taken from. How it was worked out holds only while all its
// numbers are still that table's.
function sources(cell, keys, from, ca, cb) {
  const src = {}, used = [['a', ca], ['b', cb]].filter(([s, c]) => c?.src && from.has(s)).map(([, c]) => c);
  for (const k of WORDS) { const l = [...new Set(used.map(c => String(c.src[k] ?? '').trim()).filter(Boolean))]; if (l.length) src[k] = l.join(k === 'quote' || k === 'how' ? '\n' : '; '); }
  const whole = used.find(c => c.src.by && keys.every(k => equal(c[k] ?? '', cell[k] ?? '', k === 'n' || k === 'event'))); if (whole) for (const k of WORKED) if (whole.src[k]) src[k] = whole.src[k];
  return src;
}

export function agreed(a, b, links, choices, { titles, today, t = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) }) {
  const r = compare(a, b, links); if (r.questions.some(q => q.open) || unsettled(r, choices).length) throw Object.assign(new Error('unsettled'), { why: 'unsettled' });
  const m = match(a, b, links), all = new Map([...r.units, ...r.others].map(u => [u.id, u])), get = (...id) => { const u = all.get(JSON.stringify(id)); return u ? value(u, choices[u.id]) : ''; };
  const p = { ...empty(), seq: 0 }, ids = [{}, {}], dated = {}, made = (letter, x, y) => { const id = nextId(p, letter); if (x) ids[0][x.id] = id; if (y) ids[1][y.id] = id; return id; };
  p.outcomes = m.outcomes.map(([x, y]) => { const o = { id: made('o', x, y), name: (x || y).name, kind: (x || y).kind, ...((x || y).sm ? { sm: (x || y).sm } : {}) }; for (const k of ['min', 'max']) { const v = x && y ? get('scale', x.id, y.id, k) : (x || y)[k]; if (v) o[k] = v; } return o; });
  // An outcome stays under its file, with the columns of its sheet.
  const fields = fieldsOf(a, b), inA = new Map(fields.map(([x, y]) => [y, x || y])), files = [...new Set(a.outcomes.map(o => o.file).filter(Boolean))], lines = [];
  m.outcomes.forEach(([x, y], i) => { const o = p.outcomes[i], file = x?.file || (files.length === 1 ? files[0] : y?.file), l = x?.fields || []; if (file) o.file = file; if (x?.fields || y?.fields) o.fields = [...l, ...(y?.fields || []).map(f => f && inA.get(f)).filter(f => !l.includes(f))]; });
  p.arms = m.arms.map(([x, y]) => ({ id: made('a', x, y), name: (x || y).name }));
  m.outcomes.forEach(([x, y], i) => { const ref = x?.ref ? ids[0][x.ref] : y?.ref ? ids[1][y.ref] : null; if (ref) p.outcomes[i].ref = ref; });

  for (const { oa, ob, sa, sb, x, y } of m.rows) {
    const o = oa || ob, row = { id: made('r', x, y), study: (sa || sb)?.name || '', outcome: oa ? ids[0][oa.id] : ids[1][ob.id], time: tidy(x?.time) || tidy(y?.time), cells: {} }; if (x?.use || y?.use) row.use = 'yes';
    m.arms.forEach(([xa, xb], i) => {
      const ca = xa && x?.cells[xa.id], cb = xb && y?.cells[xb.id], cell = {}, from = new Set(), notes = [], arm = p.arms[i].id;
      for (const k of ['raw', ...KEYS[o.kind]]) {
        const u = all.get(JSON.stringify([x?.id || '', y?.id || '', xa?.id || '', xb?.id || '', k])); if (!u) continue;
        const c = u.is === 'same' ? { pick: 'same' } : choices[u.id], v = value(u, c), why = tidy(c.why), sides = c.pick === 'a' || c.pick === 'b' ? [c.pick] : [u.a && 'a', u.b && 'b'].filter(Boolean);
        if (u.is === 'differ' || c.pick === 'own' || why) notes.push([`${k === 'est' ? o.sm : t(LABEL[k])}: ${titles[0]} ${u.a || '–'}, ${titles[1]} ${u.b || '–'}.`, v ? t('Agreed: {v}.', { v }) : t('Agreed: left out.'), why && t('Reason: {why}', { why })].filter(Boolean).join(' '));
        if (!v) continue; sides.forEach(s => from.add(s));
        if (k === 'raw') {   // the whole result of one side, printed or converted, with the days it was entered
          const [q, rw, ar, one] = sides[0] === 'a' ? [a, x, xa, ca] : [b, y, xb, cb], id = `${rw.id}/${ar.id}`; if (one.raw) cell.raw = { ...one.raw }; for (const j of RESULT) if (one[j]) cell[j] = one[j];
          for (const j of ['raw', ...RESULT]) { const e = q.dated?.[`${id}/${j}`], now = j === 'raw' ? one.raw && rawText(one.raw) : one[j]; if (now && e?.v === now) dated[`${row.id}/${arm}/${j}`] = { v: e.v, on: e.on }; } continue;
        }
        cell[k] = v;
        const days = sides.map(s => (s === 'a' ? [a, x, xa, u.a] : [b, y, xb, u.b])).map(([q, rw, ar, was]) => { const e = q.dated?.[`${rw.id}/${ar.id}/${k}`]; return e?.v === was ? e.on : null; }).filter(Boolean), on = c.pick === 'own' ? today : days[0]; if (on) dated[`${row.id}/${arm}/${k}`] = { v, on };
      }
      const kept = !cell.raw && [['a', ca], ['b', cb]].find(([s, c]) => from.has(s) && c?.raw && !waiting(c) && KEYS[o.kind].every(k => equal(c[k] ?? '', cell[k] ?? '', k === 'n' || k === 'event'))); if (kept) cell.raw = { ...kept[1].raw };   // all its numbers are still that table's
      if (!filled(cell)) return; const src = sources(cell, KEYS[o.kind], from, ca, cb); if (notes.length) src.agreed = [src.agreed, ...notes].filter(Boolean).join(' '); if (Object.keys(src).length) cell.src = src; row.cells[arm] = cell;
    });
    if (Object.keys(row.cells).length) { p.rows.push(row); lines.push([row, sa, sb, x, y]); }
  }
  // What only one table has stays when any of its numbers does, or when it had no numbers to leave out.
  p.fields = fields.map(([x, y]) => x || y);
  for (const [row, sa, sb, x, y] of lines) {   // what each row's own sheet says about the study
    const mine = p.outcomes.find(o => o.id === row.outcome).fields, info = {};
    for (const [fa, fb] of fields) if (mine?.includes(fa || fb)) { const u = sa && sb && all.get(JSON.stringify(['info', sa.name, sb.name, fa || fb])), c = u && u.is !== 'same' ? choices[u.id] : null, va = x?.info?.[fa] || '', vb = y?.info?.[fb] || '', v = !c ? va || vb : c.pick === 'a' ? va : c.pick === 'b' ? vb : value(u, c); if (v) info[fa || fb] = v; }
    if (Object.keys(info).length) row.info = info;
  }
  for (const [sa, sb] of m.studies) {
    const { name } = sa || sb; if (!(sa && sb) && !p.rows.some(x => x.study === name) && r.units.some(u => u.study === name && u.is === (sa ? 'a' : 'b'))) continue;
    const info = {}; for (const [fa, fb] of fields) { const v = sa && sb ? get('info', sa.name, sb.name, fa || fb) : (sa || sb).info[sa ? fa : fb]; if (v) info[fa || fb] = v; } p.studies.push({ name, info });
  }
  p.outcomes = p.outcomes.filter((o, i) => { const [x, y] = m.outcomes[i]; return (x && y) || p.rows.some(q => q.outcome === o.id) || !r.units.some(u => u.group === `${x?.id || ''}/${y?.id || ''}`); });
  p.arms = p.arms.filter((x, i) => m.arms[i][0] || p.rows.some(q => q.cells[x.id]) || p.outcomes.some(o => o.ref === x.id)); if (Object.keys(dated).length) p.dated = dated;

  // Reasons for keeping a flagged number go along while the same flag is still there.
  const flags = new Set(runChecks(p).map(f => f.key)), names = [{}, Object.fromEntries(m.studies.filter(([x, y]) => x && y).map(([x, y]) => [y.name, x.name]))], kept = {};
  [a, b].forEach((q, i) => { for (const [old, why] of Object.entries(q.kept || {})) { let key; try { key = JSON.stringify(JSON.parse(old).map((x, j) => (j === 1 ? names[i][x] ?? x : j ? ids[i][x] ?? x : x))); } catch { continue; } if (flags.has(key)) kept[key] = kept[key] && kept[key] !== why ? `${kept[key]}; ${why}` : why; } });
  if (Object.keys(kept).length) p.kept = kept; return p;
}
