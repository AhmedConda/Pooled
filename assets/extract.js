// The extraction table's data: study × outcome × time point × arm, and the reader that turns a
// pasted spreadsheet into it. No page code here; assets/extract-page.js shows it.
//
// A table is { v, seq, arms: [{ id, name }], outcomes: [{ id, name, kind, min, max }], rows, studies, fields, kept, key, marks, dated }.
//   key: which project this is, once it has been saved to an account (project-page.js)
//   kind: 'mean' (mean, sd, n), 'event' (event, n) or 'ratio' (est, lower, upper: a ratio with its 95% CI)
//   sm, ref: for a ratio, which one it is (HR, OR, RR) and the arm it compares with. Its numbers are in the cell of the other arm,
//     so the cell of ref stays empty, and three arms give two ratios a row.
//   row: { id, study, outcome, time, use: 'yes' if it is the one to analyse, cells: { armId: { mean, sd, n, src: { page, place, quote, how, by } } } }
//     raw: beside mean, sd and n, the result as the paper prints it, such as { type: 'iqr', med, q1, q3 }, see assets/printed.js
//     by: the conversion that filled in the numbers, such as 'Luo / Wan'
//     m0, s0, m1, s1, r, ra: means and SDs before and after, and their correlation, when the change was worked out here (ra: r was assumed)
//     read, skew: 'yes' when the numbers came from the paper's words, and when those looked skewed
//   study: { name, info: { field: text } }
//   min, max: the ends of the scale, if there is one. kept: { flag: reason }, see assets/checks.js
// Numbers are kept as typed, so nothing is lost and a mistake can be shown where it is.
import { parseTable } from './table.js';
import { readNumber } from './convert-page.js';
import { readPaper } from './paper.js';
import { waiting, rawOf, rawText } from './printed.js';

export const KEYS = { mean: ['mean', 'sd', 'n'], event: ['event', 'n'], ratio: ['est', 'lower', 'upper'] }, NUMS = ['mean', 'sd', 'n', 'event', 'est', 'lower', 'upper'];
export const RATIOS = { HR: 'Hazard ratio (HR)', OR: 'Odds ratio (OR)', RR: 'Risk ratio (RR)' };
export const empty = () => ({ v: 1, seq: 2, arms: [{ id: 'a', name: 'Intervention' }, { id: 'b', name: 'Control' }], outcomes: [], rows: [], studies: [], fields: [] });
export const nextId = (p, letter) => letter + (++p.seq);

const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim();
// Names match whatever their capitals, accents and spaces.
export const same = s => tidy(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || tidy(s);
// Study names keep their footnote marks: "Lee 2011*" and "Lee 2011#" are two studies.
export const studyKey = s => [same(s), ...(tidy(s).match(/[*#†‡§¶^~]/g) || [])].join(' ');
export const findStudy = (p, name) => p.studies.find(s => studyKey(s.name) === studyKey(name));
export const filled = c => !!c && (NUMS.some(k => c[k]) || !!c.raw);
// Two outcomes may share a name when they hold different things.
// When the one asked about says which file it is from, only that file counts: { file: undefined } is what was typed or pasted here.
export const outcomeLike = (p, q, not) => p.outcomes.find(x => x !== not && x.kind === q.kind && x.sm === q.sm && same(x.name) === same(q.name) && (!('file' in q) || x.file === q.file));
// The arm a ratio compares with, or null, and the arms an outcome has numbers for.
export const refOf = (p, o) => (o?.kind === 'ratio' && p.arms.length > 1 && p.arms.find(a => a.id === o.ref)) || null;
// The table with these outcomes only: their rows, the studies in them and, when they came from a sheet, the columns of that sheet.
export function only(p, ids) {
  const outcomes = p.outcomes.filter(o => ids.includes(o.id)), rows = p.rows.filter(r => ids.includes(r.outcome)), names = new Set(rows.map(r => r.study)), fields = fieldsOf(p, outcomes);
  return { ...p, outcomes, rows, fields, studies: p.studies.filter(s => names.has(s.name)).map(s => ({ ...s, info: Object.fromEntries(fields.map(f => [f, infoIn(p, s, f, outcomes).join('\n')]).filter(x => x[1])) })) };
}
// ---- the other columns of a sheet, such as age. o.fields: their names in the order of the sheet, with '' where the numbers are. row.info: what a row
// says in them. Two sheets may say different things about one study, so each keeps its own; study.info is for the study as a whole.
export const infoOf = (p, row, f) => (p.outcomes.find(o => o.id === row.outcome)?.fields?.includes(f) ? row.info?.[f] || '' : p.studies.find(s => s.name === row.study)?.info[f] || '');
// What these outcomes say about a study: one text, or more when their sheets differ.
export function infoIn(p, s, f, outs) {
  const mine = outs.filter(o => o.fields?.includes(f)).map(o => o.id), l = [...new Set(p.rows.filter(r => r.study === s.name && mine.includes(r.outcome)).map(r => r.info?.[f] || '').filter(Boolean))];
  return l.length ? l : [s.info[f]].filter(Boolean);
}
export const fieldsOf = (p, outs) => (outs.length && outs.every(o => o.fields) ? p.fields.filter(f => outs.some(o => o.fields.includes(f))) : p.fields);
// Writes in one row, or for a study in all these outcomes, and takes along the places that said the same.
export function setInfo(p, s, f, text, outs, row) {
  const was = row ? row.info?.[f] || '' : infoIn(p, s, f, outs)[0] || '';
  for (const r of row ? [row] : p.rows.filter(r => r.study === s.name && outs.some(o => o.id === r.outcome && o.fields?.includes(f)))) if (row || (r.info?.[f] || '') === was) (r.info ??= {})[f] = text;
  if (s && (s.info[f] || '') === was) s.info[f] = text;
}
const swapKey = (x, from, to) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k === from ? to : k, v]));
const usedBy = (p, f) => p.outcomes.some(o => o.fields?.includes(f));
// Renames a column in these outcomes, and for the studies as a whole when no other outcome has it. false: the name is taken.
export function renameField(p, from, to, outs) {
  const taken = l => l.some(f => f && f !== from && same(f) === same(to)), all = outs.length === p.outcomes.length; if (outs.some(o => taken(o.fields || [])) || (all && taken(p.fields))) return false;
  for (const o of outs) if (o.fields) { o.fields = o.fields.map(f => (f === from ? to : f)); for (const r of p.rows) if (r.outcome === o.id && r.info) r.info = swapKey(r.info, from, to); }
  const keep = !all && usedBy(p, from), hit = p.fields.find(f => f !== from && same(f) === same(to)), i = p.fields.indexOf(from);
  if (hit) for (const o of outs) if (o.fields) { o.fields = o.fields.map(f => (f === to ? hit : f)); for (const r of p.rows) if (r.outcome === o.id && r.info) r.info = swapKey(r.info, to, hit); }
  if (!hit) p.fields.splice(i, keep ? 0 : 1, to); else if (!keep) p.fields.splice(i, 1);
  for (const s of p.studies) if (from in s.info) { if (!hit && !keep) s.info = swapKey(s.info, from, to); else { s.info[hit || to] ||= s.info[from]; if (!keep) delete s.info[from]; } }
  return true;
}
export function dropField(p, f, outs) {
  for (const o of outs) if (o.fields) { o.fields = o.fields.filter(x => x !== f); for (const r of p.rows) if (r.outcome === o.id && r.info) delete r.info[f]; }
  if (outs.length < p.outcomes.length && usedBy(p, f)) return; p.fields = p.fields.filter(x => x !== f); for (const s of p.studies) delete s.info[f];
}
// Moves x one place up (by = -1) or down (1) among the items of the list that pass "among".
export function step(list, x, by, among = () => true) {
  const l = list.filter(among), y = l[l.indexOf(x) + by]; if (!y) return;
  list.splice(list.indexOf(x), 1); list.splice(list.indexOf(y) + (by > 0 ? 1 : 0), 0, x);
}
// Moves a study past its neighbour among those shown, and in each of these outcomes that has both, its rows past the neighbour's. Other rows keep their order.
export function stepStudy(p, s, by, shown = p.studies, outs = p.outcomes) {
  const l = p.studies.filter(x => shown.includes(x)), y = l[l.indexOf(s) + by]; if (!y) return; step(p.studies, s, by, x => shown.includes(x));
  for (const o of outs) {
    const l = p.rows.filter(r => r.outcome === o.id), mine = l.filter(r => r.study === s.name), theirs = l.filter(r => r.study === y.name), edge = by < 0 ? theirs[0] : theirs.at(-1);
    if (!edge || mine.every(r => (l.indexOf(r) - l.indexOf(edge)) * by > 0)) continue;
    p.rows = p.rows.filter(r => !mine.includes(r)); p.rows.splice(p.rows.indexOf(edge) + (by > 0 ? 1 : 0), 0, ...mine);
  }
}
export const armsOf = (p, o) => { const r = refOf(p, o); return p.arms.filter(a => a !== r); };
// The arms an outcome shows: those with numbers and those asked for (o.cols), or the first ones while there are none. An arm only other outcomes use stays away.
export function armsShown(p, o) {
  const l = armsOf(p, o), out = l.filter(a => o.cols?.[a.id] || p.rows.some(r => r.outcome === o.id && filled(r.cells[a.id]))); return out.length ? out : l.slice(0, o.kind === 'ratio' ? 1 : 2);
}
// The numbers of one arm of a row become those of another, with the places they were taken from.
function moveCell(p, r, from, to) {
  if (!r.cells[from]) return; r.cells[to] = r.cells[from]; delete r.cells[from];
  for (const l of [p.marks, p.dated]) for (const k of Object.keys(l || {})) if (k === `${r.id}/${from}` || k.startsWith(`${r.id}/${from}/`)) { l[k.replace(`${r.id}/${from}`, `${r.id}/${to}`)] = l[k]; delete l[k]; }
}
// Renames an arm in the outcomes of one file. Another file that shares the arm keeps its name. false: the name is taken.
export function renameArm(p, id, name, file) {
  const outs = p.outcomes.filter(o => o.file === file).map(o => o.id), uses = (a, mine) => p.rows.some(r => outs.includes(r.outcome) === mine && filled(r.cells[a])), a = p.arms.find(x => x.id === id), hit = p.arms.find(x => x !== a && same(x.name) === same(name));
  if (hit && (uses(hit.id, true) || p.outcomes.some(o => outs.includes(o.id) && o.ref === hit.id))) return false;
  if (!hit && !uses(id, false)) { a.name = name; return true; }
  const to = hit?.id || nextId(p, 'a'); if (!hit) p.arms.splice(p.arms.indexOf(a), 0, { id: to, name });
  for (const r of p.rows) if (outs.includes(r.outcome)) { delete r.cells[to]; moveCell(p, r, id, to); }
  for (const o of p.outcomes) if (outs.includes(o.id)) { if (o.ref === id) o.ref = to; if (o.cols && id in o.cols) o.cols = swapKey(o.cols, id, to); } return true;
}
const firstRef = p => (p.arms.length > 1 ? (p.arms.find(a => armOf(a.name) === 1) || p.arms[1]).id : undefined);
export function newOutcome(p, { name, kind, sm }) { const o = { id: nextId(p, 'o'), name, kind, ...(kind === 'ratio' ? { sm, ...(firstRef(p) ? { ref: firstRef(p) } : {}) } : {}) }; p.outcomes.push(o); return o; }
// Another arm to compare with. With two arms the numbers stay as typed and are read the other way round. With more, what they
// compare would no longer be known, so it can only be set while there are none.
export function canCompare(p, o, id) { const has = a => p.rows.some(r => r.outcome === o.id && filled(r.cells[a.id])), old = refOf(p, o); return old?.id === id || (old && p.arms.length === 2) || !(old ? p.arms.some(has) : has({ id })); }
export function compareWith(p, o, id) {
  if (!canCompare(p, o, id)) return false; const old = refOf(p, o); o.ref = id; if (!old || old.id === id) return true;
  for (const r of p.rows) if (r.outcome === o.id) moveCell(p, r, id, old.id);
  return true;
}
// Once a number is changed, how the old one was worked out no longer holds.
// The exception is another n under a change worked out from its two SDs, which does not depend on n.
export const typedOver = (c, key) => { if (c?.raw && key && key !== 'n') delete c.raw; if (c?.src && !(key === 'n' && c.src.r)) for (const k of ['by', 'read', 'skew', 'm0', 's0', 'm1', 's1', 'r', 'ra']) delete c.src[k]; };
export const sourced = c => !!c?.src && ['page', 'place', 'quote'].some(k => c.src[k]);

// What is wrong with a number, in words, or null.
export function wrong(key, raw) {
  const x = readNumber(raw, key === 'n' || key === 'event');
  if (x === null) return null;
  if (x === 'ambiguous') return ['Is this a decimal or a thousand? Type {a} or {b}.', { a: raw.trim().replace(',', '.'), b: raw.trim().replace(',', '') }];
  if (!Number.isFinite(x)) return ['Type a number, such as 4.2.'];
  if (KEYS.ratio.includes(key) && x <= 0) return ['Type a ratio, above 0, not its logarithm.'];
  if (key === 'sd' && x < 0) return ['This cannot be negative.'];
  if (key === 'n' && !(Number.isInteger(x) && x >= 1)) return ['Type a whole number, 1 or more.'];
  if (key === 'event' && !(Number.isInteger(x) && x >= 0)) return ['Type a whole number, 0 or more.'];
  return null;
}

// ---- reading a pasted sheet
const STATS = {
  mean: ['mean', 'average', 'ortalama', 'المتوسط'], sd: ['sd', 'std dev', 'standard deviation', 'ss', 'standart sapma', 'الانحراف المعياري'],
  n: ['n', 'total', 'total n', 'sample size', 'toplam', 'العدد', 'المجموع'], event: ['event', 'events', 'no of events', 'number of events', 'olay', 'olay sayisi', 'الاحداث', 'عدد الاحداث'],
  lower: ['lower', 'lower limit', 'lower bound', 'lower ci', 'lower cl', 'lower 95 ci', 'lower 95', 'lower limit 95 ci', '95 ci lower', '95 lower', 'ci lower', 'ci low', 'lcl', 'lci', 'll', 'alt sınır', 'الحد الأدنى'],
  upper: ['upper', 'upper limit', 'upper bound', 'upper ci', 'upper cl', 'upper 95 ci', 'upper 95', 'upper limit 95 ci', '95 ci upper', '95 upper', 'ci upper', 'ci high', 'ucl', 'uci', 'ul', 'üst sınır', 'الحد الأعلى'],
};
// Headings of a ratio: "HR", "Adjusted odds ratio", and "HR (95% CI)" for all three numbers in one cell.
const RATIO_WORDS = { HR: ['hr', 'ahr', 'hazard ratio', 'hazards ratio', 'hazard oranı', 'نسبة المخاطر'], OR: ['or', 'aor', 'odds ratio', 'odds oranı', 'نسبة الأرجحية'], RR: ['rr', 'risk ratio', 'relative risk', 'risk oranı', 'göreli risk', 'نسبة الخطر'] };
function ratioHead(s) {
  const x = same(s).replace(/^(?:adjusted|unadjusted|crude|multivariable|multivariate) /, ''), bare = x.replace(/ (?:with )?(?:95 (?:ci|confidence interval)|(?:ci|confidence interval) 95)$/, ''), word = bare.replace(/^(.+) a?(?:hr|or|rr)$/, '$1');
  const sm = Object.keys(RATIO_WORDS).find(k => RATIO_WORDS[k].some(w => [bare, word].includes(same(w)))); return sm ? { sm, all: bare !== x } : null;
}
const ONLY_RATIO = ['est', 'lower', 'upper'];
const statOf = s => { const x = same(s); return Object.keys(STATS).find(k => STATS[k].some(w => same(w) === x)) || (ratioHead(s) ? 'est' : null); };
// Words that say which arm a column is for. Headings get cut off in narrow cells ("for contro"), so a start will do.
const ARM_WORDS = [['intervention', 'treatment', 'experimental', 'müdahale', 'التدخل'], ['control', 'comparator', 'comparison', 'kontrol', 'الضابطة']];
// A column that names the arm of its row, and the arms people compare with. "Drug + usual care" is not one of those, "usual care" is.
const ARM_HEADS = ['arm', 'arms', 'study arm', 'trial arm', 'group', 'groups', 'study group', 'treatment group', 'treatment', 'treatments', 'treatment arm', 'intervention', 'condition', 'allocation', 'allocated to', 'kol', 'grup', 'tedavi', 'tedavi grubu', 'المجموعة', 'الذراع', 'العلاج'].map(s => s.normalize('NFKD').replace(/\p{M}/gu, ''));
const VERSUS = /(?:^| )(?:wait ?list(?:ed)?|waiting list|wlc?|e?tau|treatment as usual|(?:enhanced |standard |routine )?usual (?:care|treatment)|(?:standard|routine) (?:care|treatment)|no (?:treatment|intervention)|untreated|vehicle|saline|bekleme listesi|olagan bakım|olagan bakim)(?: |$)/;
const DUMMY = /(?:^| )(?:controls?|comparator|placebo|plasebo|sham|kontrol|الضابطة)(?: |$)/;
const isVersus = name => DUMMY.test(` ${same(name)} `) || String(name).split(/[+&]|\b(?:plus|and|with)\b/i).every(x => VERSUS.test(` ${same(x)} `));
const TIME_HEAD = /(?:^| )(?:time|times|timepoint|week|weeks|day|days|month|months|hour|hours|visit|follow|followup|zaman|hafta|gun|ay|الوقت|الزمن|المتابعة)(?: |$)/;
const PLACEBO = ['placebo', 'plasebo', 'sham'];
const LINKS = /(?:\s|^)(?:for|in|of|with|the|için|[-–—:|/(,])$/i;
const unlink = s => { let x = tidy(s), y; while ((y = x.replace(LINKS, '').trim()) !== x) x = y; return x; };
export const armOf = word => { const w = same(word); if (PLACEBO.includes(w)) return 1; const i = ARM_WORDS.findIndex(l => l.some(a => w === same(a) || w === `${same(a)}s` || (w.length >= 5 && same(a).startsWith(w)))); return i < 0 ? null : i; };
function splitArm(label) {
  const words = tidy(label).replace(/[)\]]+$/, '').replace(/\s+(group|arm)$/i, '').split(' '), last = words.pop(), arm = armOf(last.replace(/^[([]/, ''));
  return arm === null ? null : { outcome: unlink(words.join(' ')), arm, armName: PLACEBO.includes(same(last)) ? last.replace(/^[([]/, '') : null };
}
const letter = i => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
const isStudy = s => /\b(study|studies|author|authors|trial|studlab|calisma|yazar)\b|الدراسة/.test(same(s));

// → { kind: 'outcomes' | 'studies' | null, outcomes, rows, arms, studies, fields, skipped, byName, folded }
// looks: headings of study details that look like results. byName: the arms were named row by row, so they are matched by name. folded: how many arm names were sorted into fewer arms.
// as: 'outcomes' or 'studies' when the person says which it is.
export function readSheet(text, as) {
  const none = { kind: null, outcomes: [], rows: [], arms: [], studies: [], fields: [], skipped: [] };
  let table = splitRatios(parseTable(String(text ?? ''))); if (table.length < 2) return none;
  const flat = as === 'studies' ? {} : splitFlat(table); if (flat.table) table = flat.table;
  const width = Math.max(...table.map(r => r.length)), at = (r, c) => table[r]?.[c] ?? '';
  const cols = Array.from({ length: width }, (_, c) => c);
  // The Mean, SD, Total row. Below the first row it has no study name in front, or it would be a study described with those words.
  const sub = statRow(table);
  const kind = as || (sub >= 0 && groupsOf().some(g => g.keys.n !== undefined || g.kind === 'ratio') ? 'outcomes' : 'studies');
  return kind === 'studies' ? readStudies() : readOutcomes();

  // One group is one outcome in one arm: the columns under one merged heading.
  function groupsOf() {
    const out = []; let g = null, label = '', above = '';
    for (const c of cols.slice(1)) {
      if (at(sub - 1, c)) label = tidy(at(sub - 1, c));
      if (at(sub - 2, c)) above = tidy(at(sub - 2, c));
      const s = statOf(at(sub, c));
      const ratio = g && ONLY_RATIO.some(k => g.keys[k] !== undefined); if (ratio && g.label === label && g.above === above && !label && at(sub, c) && !s) continue;   // under one heading row, other columns are study details
      if (!g || g.label !== label || g.above !== above || (s && (g.keys[s] !== undefined || (Object.keys(g.keys).length && ONLY_RATIO.includes(s) !== ratio)))) { g = null; if (!s && !(label && at(sub, c))) continue; g = { label, above, keys: {}, extra: [], cols: [] }; out.push(g); }
      if (!at(sub, c)) continue;
      g.cols.push(c); if (s) g.keys[s] = c; else g.extra.push(c);
    }
    return out.filter(x => x.keys.mean !== undefined || x.keys.event !== undefined || ONLY_RATIO.every(k => x.keys[k] !== undefined)).map(x => ({ ...x, kind: x.keys.event !== undefined ? 'event' : x.keys.mean !== undefined ? 'mean' : 'ratio' })).map(x => (x.kind === 'ratio' ? { ...x, sm: ratioHead(at(sub, x.keys.est)).sm } : x));
  }
  function readOutcomes() {
    const every = sub < 0 ? [] : groupsOf(); if (!every.length) return none;
    // A ratio belongs to a pair of arms, so its heading holds only the outcome.
    const ratios = every.filter(g => g.kind === 'ratio'), groups = every.filter(g => g.kind !== 'ratio'); for (const g of ratios) Object.assign(g, { outcome: tidy([g.above, g.label].filter(Boolean).join(' ')), arm: 0 });
    const long = !ratios.length && armColumn(groups); if (long) return readLong(groups, long);
    // Which outcome and arm each group is.
    const three = groups.some(g => g.above);
    for (const g of groups) Object.assign(g, three ? { outcome: g.above, arm: armOf(g.label), armName: armOf(g.label) === null || PLACEBO.includes(same(g.label)) ? g.label : null } : splitArm(g.label) || { arm: null });
    if (three) for (const o of new Set(groups.map(g => g.outcome))) { const l = groups.filter(g => g.outcome === o); if (l.some(g => g.arm === null) || new Set(l.map(g => g.arm)).size < l.length) l.forEach((g, i) => { g.arm = i; }); }
    const open = g => g.arm === null;
    const known = new Map();   // an arm keeps its place in every outcome, and a third one gets a place of its own
    for (const g of groups.filter(open)) {   // "Nausea metoclopramide" next to "Nausea placebo"
      const mate = groups.find(x => !open(x) && x.outcome && x.kind === g.kind && same(g.label).startsWith(`${same(x.outcome)} `));
      if (!mate) continue; const armName = unlink(g.label.slice(mate.outcome.length)).replace(/^for (?=.)/i, ''), taken = groups.filter(x => !open(x) && x.kind === g.kind && same(x.outcome) === same(mate.outcome)).map(x => x.arm);
      let arm = known.get(same(armName)) ?? 0; while (taken.includes(arm)) arm++; known.set(same(armName), arm); Object.assign(g, { outcome: mate.outcome, arm, armName });
    }
    for (let i = 0; i < groups.length; i++) {   // or arms told apart only by the words that differ
      if (!open(groups[i])) continue;
      const words = g => g.label.split(' '), common = (a, b) => { let n = 0; while (n < a.length && n < b.length && same(a[n]) === same(b[n])) n++; return n; };
      const n = groups[i + 1] && open(groups[i + 1]) && groups[i + 1].kind === groups[i].kind ? common(words(groups[i]), words(groups[i + 1])) : 0; if (!n) continue;
      const head = same(words(groups[i]).slice(0, n).join(' ')), run = [];
      for (let j = i; j < groups.length && open(groups[j]) && groups[j].kind === groups[i].kind && same(groups[j].label).startsWith(`${head} `); j++) run.push(groups[j]);
      if (run.length > 1) run.forEach((g, k) => Object.assign(g, { outcome: unlink(words(g).slice(0, n).join(' ')), arm: k, armName: words(g).slice(n).join(' ') }));
    }
    if (groups.length && groups.every(g => !g.outcome) && groups.some(open)) groups.forEach((g, i) => Object.assign(g, { outcome: '', arm: i, armName: g.armName || g.label || null }));

    const outcomes = [], arms = [], skipped = new Set(), used = new Set(), find = (name, k, sm) => outcomes.findIndex(o => o.kind === k && o.sm === sm && same(o.name) === same(name));
    const name = c => [tidy(at(sub - 1, c)) || every.find(g => g.cols.includes(c))?.label, tidy(at(sub, c))].filter(Boolean).join(' · ') || `Column ${letter(c)}`;
    const holds = c => table.slice(sub + 1).some(r => r[c]);
    for (const g of every) {
      if (g.arm !== null && find(g.outcome, g.kind, g.sm) < 0) outcomes.push({ name: g.outcome, kind: g.kind, ...(g.sm ? { sm: g.sm } : {}) });
      g.o = g.arm === null ? -1 : find(g.outcome, g.kind, g.sm);
      if (g.o < 0 || used.has(`${g.o}/${g.arm}`)) { g.o = -1; g.cols.filter(holds).forEach(c => skipped.add(name(c))); continue; }
      used.add(`${g.o}/${g.arm}`); arms[g.arm] ??= g.armName ?? null;
      const read = KEYS[g.kind].map(k => g.keys[k]); g.cols.filter(c => !read.includes(c) && holds(c)).forEach(c => skipped.add(name(c)));
    }
    const mine = every.flatMap(g => g.cols), first = Math.min(...mine), heads = c => Array.from({ length: sub + 1 }, (_, r) => at(r, c)).filter(Boolean).join(' ');
    const before = cols.slice(0, first), who = before.find(c => isStudy(heads(c))) ?? 0, year = before.find(c => c !== who && ['year', 'yil', 'السنة'].includes(same(heads(c))));
    // In a sheet with one heading row, only a column that says so is a time; the rest are study details.
    const free = before.filter(c => c !== who && c !== year), plain = !!flat.table || (!groups.length && !sub), when = free.filter(c => !plain || (TIME_HEAD.test(` ${same(heads(c))} `) && !statOf(at(sub, c)))), other = cols.filter(c => (c > first && !mine.includes(c)) || (free.includes(c) && !when.includes(c)));
    const rows = [], studies = [], fields = []; let cur = '';
    for (const r of table.slice(sub + 1)) {
      const v = c => (c === undefined ? '' : r[c] ?? '');
      if (/^(sub)?total\b|^toplam\b|^heterogeneity\b|^test for\b/.test(same(v(who)))) { cur = ''; continue; }
      if (v(who)) cur = tidy(`${v(who)} ${v(year)}`);
      if (!cur) { if (r.some(Boolean)) skipped.add(r.filter(Boolean).slice(0, 3).join(' · ')); continue; }
      let st = studies.find(s => studyKey(s.name) === studyKey(cur)); if (!st) studies.push(st = { name: cur, info: {} });
      const time = tidy(when.map(v).filter(Boolean).join(' · ')), info = {}; for (const c of other) if (v(c)) { const f = tidy(heads(c)) || 'Notes'; info[f] = info[f] ? `${info[f]}\n${v(c)}` : v(c); }
      outcomes.forEach((o, i) => {
        const cells = []; for (const g of every) if (g.o === i) { const c = {}; for (const k of KEYS[o.kind]) if (v(g.keys[k])) c[k] = v(g.keys[k]); cells[g.arm] = c; }
        if (cells.some(filled)) rows.push({ study: st.name, time, outcome: i, cells: Array.from(cells, c => c || {}), ...(Object.keys(info).length ? { info } : {}) });
      });
      for (const c of other) if (v(c)) { const f = tidy(heads(c)) || 'Notes', text = time ? `${time}: ${v(c)}` : v(c); if (!fields.includes(f)) fields.push(f); st.info[f] = st.info[f] ? `${st.info[f]}\n${text}` : text; }
    }
    return { kind: 'outcomes', outcomes, rows, arms: Array.from(arms, a => a || null), studies, fields, ...orderOf(fields, other.filter(c => c < first).map(c => tidy(heads(c)) || 'Notes')), skipped: [...skipped] };
  }
  function orderOf(fields, before) { return fields.length ? { order: [...fields.filter(f => before.includes(f)), '', ...fields.filter(f => !before.includes(f))] } : {}; }
  // One row for each arm: a column names the arm, and some study has two of them.
  function armColumn(groups) {
    if (groups.some(g => g.above || splitArm(g.label))) return null; const heads = c => same(Array.from({ length: sub + 1 }, (_, r) => at(r, c)).filter(Boolean).join(' ')), mine = groups.flatMap(g => g.cols), rest = cols.filter(c => !mine.includes(c));
    const who = rest.find(c => isStudy(heads(c)) && !ARM_HEADS.includes(heads(c))) ?? 0, arm = rest.find(c => c !== who && ARM_HEADS.includes(heads(c))); if (arm === undefined) return null;
    const seen = {}; let cur = ''; for (const r of table.slice(sub + 1)) { if (r[who]) cur = studyKey(r[who]); if (r[arm]) (seen[cur] ??= new Set()).add(same(r[arm])); }
    return Object.values(seen).some(s => s.size > 1) ? { who, arm, rest, heads } : null;
  }
  function readLong(groups, { who, arm, rest, heads }) {
    const label = c => tidy(Array.from({ length: sub + 1 }, (_, r) => at(r, c)).filter(Boolean).join(' ')), year = rest.find(c => c !== who && ['year', 'yil', 'السنة'].includes(heads(c)));
    const when = rest.filter(c => c !== who && c !== arm && c !== year && TIME_HEAD.test(` ${heads(c)} `)), other = rest.filter(c => ![who, arm, year, ...when].includes(c));
    const outcomes = [], studies = [], fields = [], names = [], lines = [], skipped = new Set(); let cur = '', time = '';
    for (const g of groups) {
      const name = unlink(g.label); g.o = outcomes.findIndex(o => o.kind === g.kind && same(o.name) === same(name)); if (g.o >= 0) { g.o = -1; skipped.add(`${g.label} · ${KEYS[g.kind].join(', ')}`); continue; }
      g.o = outcomes.push({ name, kind: g.kind }) - 1; for (const c of g.cols) if (!KEYS[g.kind].some(k => g.keys[k] === c) && table.slice(sub + 1).some(r => r[c])) skipped.add(label(c));
    }
    for (const r of table.slice(sub + 1)) {
      const v = c => (c === undefined ? '' : r[c] ?? ''); if (/^(sub)?total\b|^toplam\b|^heterogeneity\b|^test for\b/.test(same(v(who)))) { cur = ''; continue; }
      const now = tidy(when.map(v).filter(Boolean).join(' · ')); if (v(who)) { cur = tidy(`${v(who)} ${v(year)}`); time = now; } else if (now) time = now;
      const name = tidy(v(arm)); if (!cur || !name) { if (r.some(Boolean)) skipped.add(r.filter(Boolean).slice(0, 3).join(' · ')); continue; }
      let st = studies.find(s => studyKey(s.name) === studyKey(cur)); if (!st) studies.push(st = { name: cur, info: {}, arms: [] });
      const known = names.find(n => same(n) === same(name)) ?? (names.push(name), name); if (!st.arms.includes(known)) st.arms.push(known); lines.push({ st, time, name: known, r });
    }
    // Few names: an arm for each, the ones to compare with after the first. Many: each study's own two, sorted by what they are.
    const treated = names.filter(n => !isVersus(n)), versus = names.filter(isVersus), few = names.length <= 6, order = [...treated.slice(0, 1), ...versus, ...treated.slice(1)];
    const placeOf = (st, name) => { if (few) return order.indexOf(name); const t = st.arms.filter(n => !isVersus(n)), c = st.arms.filter(isVersus), l = [t[0], c[0], ...t.slice(1), ...c.slice(1)]; return l.indexOf(name); };
    const most = few ? order.length : Math.max(...lines.map(l => placeOf(l.st, l.name))) + 1, arms = few ? order : Array.from({ length: most }, (_, i) => ['Intervention', 'Control'][i] || `Arm ${i + 1}`), rows = [];
    for (const { st, time, name, r } of lines) {
      const i = placeOf(st, name);
      outcomes.forEach((o, k) => {
        const c = {}, g = groups.find(g => g.o === k); for (const key of KEYS[o.kind]) if (r[g.keys[key]]) c[key] = r[g.keys[key]]; if (!filled(c)) return;
        let row = rows.find(x => x.study === st.name && x.outcome === k && same(x.time) === same(time) && !filled(x.cells[i])); if (!row) rows.push(row = { study: st.name, time, outcome: k, cells: arms.map(() => ({})) }); row.cells[i] = c;
      });
    }
    // Other columns are study details: said once when every row of the study says the same.
    const note = (st, f, text) => { if (!fields.includes(f)) fields.push(f); st.info[f] = text; };
    for (const st of studies) {
      if (!few) note(st, 'Arms', st.arms.map(n => `${arms[placeOf(st, n)]}: ${n}`).join('\n'));
      for (const c of other) { const l = lines.filter(x => x.st === st && x.r[c]); if (l.length) note(st, label(c) || 'Notes', new Set(l.map(x => x.r[c])).size === 1 ? l[0].r[c] : l.map(x => `${x.name}${x.time ? `, ${x.time}` : ''}: ${x.r[c]}`).join('\n')); }
      delete st.arms; for (const x of rows) if (x.study === st.name && Object.keys(st.info).length) x.info = { ...st.info };
    }
    return { kind: 'outcomes', outcomes, rows, arms, studies, fields, ...orderOf(fields, other.filter(c => c < Math.min(...groups.flatMap(g => g.cols))).map(c => label(c) || 'Notes')), skipped: [...skipped], byName: true, ...(few ? {} : { folded: names.length }) };
  }
  function readStudies() {
    const two = sub > 0, body = table.slice(two ? sub + 1 : 1), names = []; let top = '';
    for (const c of cols) {
      const h = tidy(at(two ? sub - 1 : 0, c)), s = two ? tidy(at(sub, c)) : ''; if (h) top = h;
      const n = s ? [top, s].filter(Boolean).join(' · ') : h || `Column ${letter(c)}`; let k = n, i = 2; while (names.includes(k)) k = `${n} (${i++})`; names.push(k);
    }
    const who = Math.max(0, cols.find(c => isStudy(names[c])) ?? 0), fields = names.filter((_, c) => c !== who && body.some(r => r[c])), studies = []; let st = null;
    for (const r of body) {
      if (r[who]) { st = studies.find(s => studyKey(s.name) === studyKey(r[who])); if (!st) studies.push(st = { name: tidy(r[who]), info: {} }); }
      if (st) cols.forEach(c => { if (c !== who && r[c]) st.info[names[c]] = st.info[names[c]] ? `${st.info[names[c]]}\n${r[c]}` : r[c]; });
    }
    return studies.length ? { kind: 'studies', outcomes: [], rows: [], arms: [], studies, fields, skipped: [], ...(!as && flat.looks ? { looks: flat.looks } : {}) } : none;
  }
}

// One heading row that says both what and whose, "Events drug, N drug, Events placebo, N placebo", becomes two: the arm above, Events and N below.
// → { table } when at least two arms have all their numbers, { looks } when the headings only look like it.
const statRow = table => { const at0 = r => table[r][0] ?? ''; return [0, 1, 2, 3].find(r => table[r] && (!r || !at0(r) || isStudy(at0(r))) && table[r].filter(statOf).length >= 2) ?? -1; };
const SHORT = [['e', 't', 'i', 'exp', 'trt', 'int'], ['c', 'ctrl', 'ctr', 'con', 'cont']];   // event.e and event.c, n_int and n_ctrl
const FLAT = ['event', 'mean', 'sd', 'n'].map(k => [k, STATS[k].map(w => same(w).split(' ')).sort((a, b) => b.length - a.length)]);
function flatHead(s) {
  if (/[/%±]/.test(s)) return null;   // "Events/N", "Events (%)", "Mean ± SD"
  const words = tidy(s).split(/[\s_,;:()[\]|]+|(?<!\d)\.|\.(?!\d)|[–—]/).filter(w => w && w !== '-'), low = words.map(same), hits = [];
  for (const [k, phrases] of FLAT) for (const w of phrases) { const i = low.findIndex((_, i) => w.every((x, j) => low[i + j] === x)); if (i >= 0) { hits.push({ k, i, n: w.length }); break; } }
  const hit = hits[0]; if (!hit || (hits.some(h => h.k === 'mean') && hits.some(h => h.k === 'sd' && h.i !== hit.i))) return null;
  const label = words.filter((_, i) => i < hit.i || i >= hit.i + hit.n).join(' '); return label && { k: hit.k, label };
}
function splitFlat(table) {
  if (statRow(table) >= 0) return {}; const heads = table[0].map((h, c) => (c ? flatHead(h) : null)), sets = new Map();
  for (const h of heads) if (h) { const k = same(h.label); if (!sets.has(k)) sets.set(k, new Set()); sets.get(k).add(h.k); }
  const whole = s => s.has('n') && (s.has('event') || (s.has('mean') && s.has('sd'))), full = [...sets.keys()].filter(k => whole(sets.get(k))), some = [...sets.keys()].filter(k => sets.get(k).size > 1);
  if (full.length < 2) return some.length > 1 ? { looks: table[0].filter((_, c) => heads[c] && some.includes(same(heads[c].label))) } : {};
  // Short names for the arms count only when both are there, or "Events C" could be drug C.
  const last = k => k.split(' ').at(-1), side = k => SHORT.findIndex(l => l.includes(last(k))), short = full.every(k => side(k) >= 0) && new Set(full.map(side)).size === 2;
  const label = h => (short ? [...h.label.split(' ').slice(0, -1), ['Intervention', 'Control'][side(same(h.label))]].join(' ') : h.label);
  const mine = full.flatMap(k => heads.flatMap((h, c) => (h && same(h.label) === k ? [c] : []))), rest = table[0].map((_, c) => c).filter(c => !mine.includes(c)), order = [...rest, ...mine];
  return { table: [order.map(c => (mine.includes(c) ? label(heads[c]) : table[0][c])), order.map(c => (mine.includes(c) ? STATS[heads[c].k][0] : '')), ...table.slice(1).map(r => order.map(c => r[c] ?? ''))] };
}

// "0.72 (0.55–0.94)" under one heading becomes three columns. What cannot be read stays whole, to be seen and corrected.
function splitRatios(table) {
  for (let c = Math.max(0, ...table.map(r => r.length)) - 1; c > 0; c--) {
    const row = [0, 1, 2, 3].find(r => ratioHead(table[r]?.[c])), h = row === undefined ? null : ratioHead(table[row][c]); if (!h) continue;
    const cells = table.slice(row + 1).map(r => r[c] || ''), read = cells.map(x => { const q = x && readPaper(x, { want: 'ratio', sm: h.sm }); return q?.type === 'ratio' && q.v.sm === h.sm && q.v.level === '95' ? [q.v.est, q.v.lower, q.v.upper] : null; });
    if (!h.all && !(read.some(Boolean) && read.filter(Boolean).length * 2 >= cells.filter(Boolean).length)) continue; if (!read.some(Boolean)) continue;
    table = table.map((r, i) => { const l = Array.from({ length: Math.max(r.length, c + 1) }, (_, j) => r[j] ?? ''); l.splice(c, 1, ...(i === row ? [h.sm, 'Lower', 'Upper'] : i > row && read[i - row - 1] ? read[i - row - 1] : [l[c], '', ''])); return l; });
  }
  return table;
}

// ---- adding what was read to a table. Pasted numbers fill in and replace; blanks never wipe.
// → { p, numbers, replaced, newOutcomes, newStudies, first }. name: for an outcome the sheet does not name. file: the file the sheet is from.
export function merge(old, read, { name = '', file } = {}) {
  const p = structuredClone(old), out = { p, numbers: 0, replaced: 0, newOutcomes: 0, newStudies: [], first: null };
  const fresh = !p.rows.length;
  // Arms named row by row go to the arm of that name, or to a new one. Otherwise the first arm of the sheet is the first of the table.
  const known = n => p.arms.findIndex(a => same(a.name) === same(n)), byName = read.byName && !fresh && (read.arms.length !== 2 || p.arms.length !== 2 || read.arms.some(n => known(n) >= 0));
  // In a second file the arms are those with the same names, wherever they are in the table.
  const own = !!file && !fresh && !byName, plainName = (n, i) => n || ['Intervention', 'Control'][i] || `Arm ${i + 1}`;
  const to = read.arms.map((n, i) => { if (own) { const k = known(plainName(n, i)); return k < 0 ? p.arms.push({ id: nextId(p, 'a'), name: plainName(n, i) }) - 1 : k; } if (!byName) return i; const k = known(n); return k < 0 ? p.arms.push({ id: nextId(p, 'a'), name: n }) - 1 : k; });
  if (!byName && !own) read.arms.forEach((n, i) => { if (!p.arms[i]) p.arms[i] = { id: nextId(p, 'a'), name: n || `Arm ${i + 1}` }; else if (n && fresh) p.arms[i].name = n; });
  // A mark that only the sheet or only the table has is a footnote, as long as one study alone can be meant.
  const loose = s => { const l = [read, old].map(x => x.studies.filter(y => same(y.name) === same(s.name))), hit = l[1][0]; return l.every(x => x.length === 1) && [s, hit].some(x => studyKey(x.name) === same(x.name)) ? findStudy(p, hit.name) : undefined; };
  const into = new Map(read.studies.map(s => [s.name, findStudy(p, s.name) || loose(s)]));
  for (const s of read.studies) {
    let st = into.get(s.name); if (!st) { p.studies.push(st = { name: s.name, info: {} }); into.set(s.name, st); out.newStudies.push(s.name); }
    for (const [f, text] of Object.entries(s.info)) {
      const was = st.info[f];
      if (!was) st.info[f] = text;
      else if (file && read.kind === 'outcomes') continue;   // each row keeps its own
      else if (read.kind === 'outcomes' || /^notes?\b/i.test(f)) { if (!was.includes(text)) st.info[f] = `${was}\n${text}`; }
      else if (was !== text) { st.info[f] = text; out.replaced++; }
    }
  }
  for (const f of read.fields) if (!p.fields.includes(f)) p.fields.push(f);
  const ids = read.outcomes.map(o => {
    const label = o.name || tidy(name); let hit = outcomeLike(p, { ...o, name: label, file });
    if (!hit) { hit = newOutcome(p, { ...o, name: label }); if (file) hit.file = file; out.newOutcomes++; }
    if (read.order) hit.fields = hit.fields ? [...hit.fields, ...read.order.filter(f => !hit.fields.includes(f))] : [...read.order]; return hit.id;
  });
  out.first = ids[0] ?? null;
  const seen = {};
  for (const r of read.rows) {
    const study = into.get(r.study).name, outcome = ids[r.outcome], key = JSON.stringify([study, outcome, same(r.time)]), nth = seen[key] = (seen[key] ?? -1) + 1;
    let row = p.rows.filter(x => x.study === study && x.outcome === outcome && same(x.time) === same(r.time))[nth];
    if (!row) {
      row = { id: nextId(p, 'r'), study, outcome, time: r.time, cells: {} };
      const last = p.rows.findLastIndex(x => x.study === study && x.outcome === outcome); p.rows.splice(last < 0 ? p.rows.length : last + 1, 0, row);
    }
    if (r.info) row.info = { ...row.info, ...r.info };
    const o = p.outcomes.find(x => x.id === outcome), place = i => (o.kind === 'ratio' ? armsOf(p, o)[i] : p.arms[to[i] ?? i]).id;
    r.cells.forEach((c, i) => { const cell = row.cells[place(i)] ??= {}; for (const k in c) { out.numbers++; if ((cell[k] && cell[k] !== c[k]) || (cell.raw && k !== 'n' && cell[k] !== c[k])) { out.replaced++; typedOver(cell, k); } cell[k] = c[k]; } });
  }
  return out;
}

// ---- adding results read from a graph: { study, outcome, rows: [{ arm, time, cell, src }] } (graph.js, rows)
// → { p, numbers, replaced, outcome }. In a table with no results yet, the graph's arm names take the place of the ones Pooled gives.
export function take(old, { study, outcome, rows }) {
  const p = structuredClone(old), out = { p, numbers: 0, replaced: 0 }, names = [...new Set(rows.map(r => r.arm))], arm = n => p.arms.find(a => same(a.name) === same(n));
  if (!p.rows.length) for (const n of names.filter(n => !arm(n))) {
    const free = p.arms.filter((a, i) => a.name === ['Intervention', 'Control'][i] && !names.some(x => same(x) === same(a.name))), a = armOf(n) === 1 ? free.find(x => armOf(x.name) === 1) : free[0]; if (a) a.name = n;
  }
  for (const n of names) if (!arm(n)) p.arms.push({ id: nextId(p, 'a'), name: tidy(n) });
  let st = findStudy(p, study); if (!st) p.studies.push(st = { name: tidy(study), info: {} });
  let o = p.outcomes.find(x => x.kind === 'mean' && same(x.name) === same(outcome)); if (!o) p.outcomes.push(o = { id: nextId(p, 'o'), name: tidy(outcome), kind: 'mean' }); out.outcome = o.id;
  for (const r of rows) {
    let row = p.rows.find(x => x.study === st.name && x.outcome === o.id && same(x.time) === same(r.time));
    if (!row) { row = { id: nextId(p, 'r'), study: st.name, outcome: o.id, time: r.time, cells: {} }; const last = p.rows.findLastIndex(x => x.study === st.name && x.outcome === o.id); p.rows.splice(last < 0 ? p.rows.length : last + 1, 0, row); }
    const c = row.cells[arm(r.arm).id] ??= {}; if (waiting(c)) out.replaced++; delete c.raw; for (const k in r.cell) { out.numbers++; if (c[k] && c[k] !== r.cell[k]) out.replaced++; }
    row.cells[arm(r.arm).id] = { ...c, ...r.cell, src: { ...r.src } };
  }
  return out;
}

// ---- numbers clicked in a PDF (pdf-page.js)
// p.marks remembers where each came from: 'row/arm/key' → { doc, page, label, turn, x, y, w, h, place, line, v }, and under
// 'row/arm' the source Pooled wrote by itself, so words you typed are never replaced. A mark counts only while the cell still holds its v.
const spot = (row, arm, key) => `${row}/${arm}/${key}`, cellOf = (p, row, arm) => p.rows.find(r => r.id === row)?.cells[arm];
export function markOf(p, row, arm, key) {
  const m = p.marks?.[spot(row, arm, key)], c = cellOf(p, row, arm), now = key === 'quote' ? c?.src?.quote : c?.[key];
  return m && now && m.v === now && typeof m.doc === 'string' && ['page', 'turn', 'x', 'y', 'w', 'h'].every(k => Number.isFinite(m[k])) ? m : null;
}
// The numbers taken from one paper, or from all of them.
export const marksIn = (p, doc) => Object.keys(p.marks || {}).flatMap(id => { const [row, arm, key] = id.split('/'), m = key && markOf(p, row, arm, key); return m && (doc === undefined || m.doc === doc) ? [{ row, arm, key, ...m }] : []; });
export function capture(p, { row, arm, key }, v, mark) {
  const r = p.rows.find(x => x.id === row), c = r.cells[arm] ??= {}, marks = p.marks ??= {}; c[key] = v; typedOver(c, key); marks[spot(row, arm, key)] = { ...mark, v };
  const list = ['mean', 'sd', 'event', 'n', ...KEYS.ratio].map(k => markOf(p, row, arm, k)).filter(Boolean), byPage = [...list].sort((a, b) => a.page - b.page), one = l => [...new Set(l.filter(Boolean))];
  const auto = marks[`${row}/${arm}`] || {}, now = { page: one(byPage.map(m => m.label)).join(', '), place: one(byPage.map(m => m.place)).join(', '), quote: one(list.map(m => m.line)).join(' … ') }, src = c.src ??= {};
  for (const k in now) if (!src[k] || src[k] === auto[k]) { if (now[k]) src[k] = now[k]; else delete src[k]; } marks[`${row}/${arm}`] = now;
}
// Words chosen in the paper. They take the place of the old quote; how to read them is asked in the source form.
export function captureWords(p, { row, arm }, text, mark) {
  const r = p.rows.find(x => x.id === row), src = (r.cells[arm] ??= {}).src ??= {}, marks = p.marks ??= {}, auto = marks[`${row}/${arm}`] || {};
  src.quote = text; src.page = mark.label; delete src.read; if (mark.place) src.place = mark.place; else if (src.place === auto.place) delete src.place;
  marks[spot(row, arm, 'quote')] = { ...mark, v: text }; marks[`${row}/${arm}`] = { page: src.page, place: src.place || '', quote: text };
}

// ---- a result the PDF reader found (reader-page.js), one row with the cells of its groups
// add: { study, info, name, kind, time, cells: [{ to, cell, src, mark }], as } → { p, row, outcome, clash }
//   to: an arm's id, or 'new:Its name'. src: { quote, page, place, how, by }. mark: where it is printed, as for captureWords.
//   as: undefined adds nothing when the study already has other numbers there, and says so with clash; 'replace' or 'row' settles it.
export function addResult(old, { study, info = {}, name, kind, time = '', cells, as }) {
  const p = structuredClone(old), st = findStudy(p, study) || (p.studies.push({ name: tidy(study), info: {} }), p.studies.at(-1)), o = outcomeLike(p, { name, kind }) || newOutcome(p, { name: tidy(name), kind }), when = tidy(time);
  for (const [f, text] of Object.entries(info)) { const has = p.fields.find(x => same(x) === same(f)); if (!text && !has && old.fields.length) continue; const field = has || (p.fields.push(f), f); st.info[field] ||= text; }
  const armFor = to => { if (!to.startsWith('new:')) return to; const n = to.slice(4), hit = p.arms.find(a => a.name === n) || (p.arms.push({ id: nextId(p, 'a'), name: n }), p.arms.at(-1)); return hit.id; };
  const list = cells.map(c => ({ ...c, arm: armFor(c.to) })), keys = KEYS[kind], ofStudy = p.rows.filter(r => r.outcome === o.id && r.study === st.name && same(r.time) === same(when));
  // Printed numbers are other numbers than a mean and SD, unless those were worked out from the same ones.
  const text = c => (c?.raw ? rawText(c.raw) : ''), result = c => ['mean', 'sd', 'event'].some(k => c?.[k]), sameRaw = (a, b) => !!text(a) && text(a) === text(b);
  const differs = r => list.some(c => { const old = r.cells[c.arm]; return (waiting(old) || waiting(c.cell)) && !sameRaw(old, c.cell) && (old?.raw || result(old)) ? true : keys.some(k => old?.[k] && c.cell[k] && old[k] !== c.cell[k]); });
  let row = ofStudy.find(r => !differs(r)) || (as === 'replace' ? ofStudy[0] : null);
  if (!row && ofStudy.length && as !== 'row') return { p: old, clash: true, was: ofStudy[0] };
  row ??= p.rows.find(r => r.outcome === o.id && !r.study && !Object.values(r.cells).some(filled));
  if (!row) { row = { id: nextId(p, 'r'), study: st.name, outcome: o.id, time: when, cells: {} }; const last = p.rows.findLastIndex(x => x.study === st.name && x.outcome === o.id); p.rows.splice(last < 0 ? p.rows.length : last + 1, 0, row); }
  row.study = st.name; row.time ||= when; const marks = p.marks ??= {};
  for (const c of list) {
    if (waiting(c.cell) && sameRaw(row.cells[c.arm], c.cell) && result(row.cells[c.arm])) { if (c.cell.n) row.cells[c.arm].n = c.cell.n; continue; }   // already converted: it stays so
    const src = Object.fromEntries(Object.entries(c.src).filter(([, v]) => v)), n = !c.cell.n && row.cells[c.arm]?.n;
    row.cells[c.arm] = { ...c.cell, ...(n ? { n } : {}), src }; for (const k of keys) delete marks[spot(row.id, c.arm, k)];
    marks[spot(row.id, c.arm, 'quote')] = { ...c.mark, v: src.quote }; marks[`${row.id}/${c.arm}`] = { page: src.page || '', place: src.place || '', quote: src.quote };
  }
  return { p, row: row.id, outcome: o.id, clash: false };
}

// ---- the day each number was entered or last changed, for the extraction report (report.js)
// p.dated: 'row/arm/key' → { v, on: 'YYYY-MM-DD' }. It counts only while the cell still holds its v.
// A number saved before Pooled kept dates has none, and never gets one by itself.
export const today = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
export const numbersOf = p => Object.fromEntries(p.rows.flatMap(r => Object.entries(r.cells).flatMap(([a, c]) => [...NUMS.filter(k => c[k]).map(k => [spot(r.id, a, k), c[k]]), ...(c.raw ? [[spot(r.id, a, 'raw'), rawText(c.raw)]] : [])])));
// was: the numbers before this change. Dates the ones that differ, drops the dates of those that went, and returns the numbers now.
export function stamp(p, was, on) {
  const now = numbersOf(p), dated = {};
  for (const id in now) { const e = p.dated?.[id]; if (e && e.v === now[id]) dated[id] = { v: e.v, on: e.on }; else if (was[id] !== now[id]) dated[id] = { v: now[id], on }; }
  if (Object.keys(dated).length) p.dated = dated; else delete p.dated; return now;
}
// Numbers taken from the paper again are dated again, also when they are the same.
export const renew = (p, was, row, arm, keys) => { for (const k of keys) { delete was[spot(row, arm, k)]; delete p.dated?.[spot(row, arm, k)]; } };

export function renameStudy(p, from, to) {
  const name = tidy(to), hit = findStudy(p, name), st = p.studies.find(s => s.name === from);
  if (!name || !st || (hit && hit !== st)) return false;
  st.name = name; p.rows.forEach(r => { if (r.study === from) r.study = name; });
  if (p.kept) p.kept = Object.fromEntries(Object.entries(p.kept).map(([k, why]) => { try { return [JSON.stringify(JSON.parse(k).map((x, i) => (i && x === from ? name : x))), why]; } catch { return [k, why]; } }));
  return true;
}
// What was saved, or null if it is not a table this version understands.
export function valid(p) {
  const text = x => typeof x === 'string', list = (l, ok) => Array.isArray(l) && l.every(x => x && ok(x)), obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const ok = obj(p) && p.v === 1 && Number.isInteger(p.seq) && (p.key === undefined || text(p.key)) && list(p.arms, a => text(a.id) && text(a.name)) && p.arms.length && list(p.outcomes, o => text(o.id) && text(o.name) && KEYS[o.kind] && [o.min, o.max, o.ref, o.file].every(x => x === undefined || text(x)) && (o.fields === undefined || (Array.isArray(o.fields) && o.fields.every(text))) && (o.cols === undefined || (obj(o.cols) && Object.values(o.cols).every(x => typeof x === 'boolean'))) && (o.kind === 'ratio' ? !!RATIOS[o.sm] : o.sm === undefined))
    && list(p.studies, s => text(s.name) && obj(s.info) && Object.values(s.info).every(text)) && list(p.fields, text) && (p.kept === undefined || (obj(p.kept) && Object.values(p.kept).every(text)))
    && list(p.rows, r => text(r.id) && text(r.study) && text(r.time) && p.outcomes.some(o => o.id === r.outcome) && (r.info === undefined || (obj(r.info) && Object.values(r.info).every(text))) && obj(r.cells) && Object.values(r.cells).every(c => obj(c) && NUMS.every(k => c[k] === undefined || text(c[k])) && (c.raw === undefined || (obj(c.raw) && !!rawOf(c.raw) && Object.values(c.raw).every(text))) && (c.src === undefined || (obj(c.src) && Object.values(c.src).every(text)))));
  return ok ? p : null;
}
