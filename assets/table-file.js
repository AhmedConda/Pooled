// An extraction table as a file, to give to someone else or to keep. No page code here.
// A file holds the numbers, their sources, study details, reasons and dates. It does not hold the papers, the pictures of graphs,
// or which saved project the table is. A file can come from anyone, so only what Pooled knows is taken from it, piece by piece.
import { valid, KEYS, NUMS, refOf, filled, studyKey } from './extract.js';
import { rawOf, rawText, waiting } from './printed.js';

const SRC = ['page', 'place', 'quote', 'how', 'by', 'read', 'skew', 'm0', 's0', 'm1', 's1', 'r', 'ra', 'agreed'], LONG = 20000, WHOLE = 5e6, ROWS = 5000;
const stop = why => Object.assign(new Error(why), { why });   // the page turns why into words
export const WHY = { kind: 'That file is not a Pooled table file.', analysis: 'That is an analysis file. Open it on the Analyze page.', newer: 'That file is from a newer Pooled. Reload the page, then try again.', damaged: 'That table file is damaged and cannot be opened.', size: 'That table file is too large to open.' };

const some = (x, keys) => Object.fromEntries(keys.filter(k => x[k] !== undefined && x[k] !== '').map(k => [k, x[k]]));
function bare(p) {
  const rows = p.rows.map(r => ({ id: r.id, study: r.study, outcome: r.outcome, time: r.time, ...(r.use ? { use: 'yes' } : {}), ...(r.info ? { info: { ...r.info } } : {}), cells: Object.fromEntries(Object.entries(r.cells).map(([a, c]) => { const src = c.src && some(c.src, SRC); return [a, { ...some(c, NUMS), ...(c.raw ? { raw: rawOf(c.raw) } : {}), ...(src && Object.keys(src).length ? { src } : {}) }]; })) }));
  const dated = Object.fromEntries(Object.entries(p.dated || {}).filter(([, e]) => typeof e?.v === 'string' && /^\d{4}-\d\d-\d\d$/.test(e.on)).map(([k, e]) => [k, { v: e.v, on: e.on }]));
  return { v: 1, seq: p.seq, arms: p.arms.map(a => ({ id: a.id, name: a.name })), outcomes: p.outcomes.map(o => ({ id: o.id, name: o.name, kind: o.kind, ...some(o, ['min', 'max', 'sm', 'ref', 'file']), ...(o.fields ? { fields: [...o.fields] } : {}), ...(o.cols ? { cols: { ...o.cols } } : {}) })), rows, studies: p.studies.map(s => ({ name: s.name, info: { ...s.info } })), fields: [...p.fields], ...(p.kept ? { kept: { ...p.kept } } : {}), ...(Object.keys(dated).length ? { dated } : {}) };
}
export const tableFile = p => JSON.stringify({ pooled_table: 1, saved: new Date().toISOString(), table: bare(p) }, null, 1);

export function readTable(text) {
  if (text.length > WHOLE) throw stop('size'); let j; try { j = JSON.parse(text); } catch { throw stop('kind'); }
  if (j?.pooled_analysis) throw stop('analysis'); if (!j?.pooled_table) throw stop('kind'); if (j.pooled_table !== 1) throw stop('newer');
  if (!valid(j.table)) throw stop('damaged'); const p = bare(j.table), id = x => /^[\w-]{1,80}$/.test(x), all = [...p.arms, ...p.outcomes, ...p.rows].map(x => x.id), arms = new Set(p.arms.map(a => a.id));
  if (p.rows.some(r => { const ref = refOf(p, p.outcomes.find(o => o.id === r.outcome)); return ref && filled(r.cells[ref.id]); })) throw stop('damaged');   // a ratio has nothing in the arm it compares with
  if (!all.every(id) || new Set(all).size !== all.length || !p.rows.every(r => Object.keys(r.cells).every(a => arms.has(a)))) throw stop('damaged');
  const long = x => (typeof x === 'string' ? x.length > LONG : x && typeof x === 'object' ? Object.entries(x).some(([k, v]) => k.length > LONG || long(v)) : false); if (p.rows.length > ROWS || p.studies.length > ROWS || long(p)) throw stop('size');
  for (const r of p.rows) if (r.study && !p.studies.some(s => s.name === r.study)) p.studies.push({ name: r.study, info: {} });
  p.seq = Math.max(p.seq, ...all.map(x => Number(/\d+$/.exec(x)?.[0] || 0)).filter(Number.isSafeInteger)); return p;
}
// How much a table holds.
// The table as rows and columns, to look at. cols: [{ kind: 'study' | 'outcome' | 'time' | 'num' | 'info', over: arm, name }], where name is a key of
// KEYS for a number (est: sm says which ratios). A study with no results has a row of its own, and a column nothing is in is left out.
// n comes last in its group. 'raw' is a result still as the paper prints it. t: translate, for its words.
export function grid(p, t) {
  const info = new Map(p.studies.map(s => [studyKey(s.name), s.info])), of = new Map(p.outcomes.map(o => [o.id, o])), has = new Set(p.rows.map(r => studyKey(r.study)));
  const lines = [...p.rows.map(r => ({ study: r.study, r })), ...p.studies.filter(s => !has.has(studyKey(s.name))).map(s => ({ study: s.name, r: null }))];
  const nums = p.arms.flatMap(a => ['event', 'mean', 'sd', 'raw', 'n', 'est', 'lower', 'upper'].filter(k => p.rows.some(r => (k === 'raw' ? waiting(r.cells[a.id]) : r.cells[a.id]?.[k] && KEYS[of.get(r.outcome).kind].includes(k)))).map(k => ({ kind: 'num', over: a.name, name: k, arm: a.id })));
  const cols = [{ kind: 'study' }, ...(p.rows.length ? [{ kind: 'outcome' }] : []), ...(p.rows.some(r => r.time) ? [{ kind: 'time' }] : []), ...nums, ...p.fields.filter(f => p.studies.some(s => s.info[f])).map(name => ({ kind: 'info', name }))];
  const cell = (c, { study, r }) => (c.kind === 'study' ? study : c.kind === 'info' ? info.get(studyKey(study))?.[c.name] : !r ? '' : c.kind === 'outcome' ? of.get(r.outcome).name : c.kind === 'time' ? r.time : c.name === 'raw' ? (waiting(r.cells[c.arm]) ? rawText(r.cells[c.arm].raw, t) : '') : KEYS[of.get(r.outcome).kind].includes(c.name) ? r.cells[c.arm]?.[c.name] : '') || '';
  return { cols, sm: [...new Set(p.outcomes.map(o => o.sm).filter(Boolean))].join(' / '), rows: lines.map(l => cols.map(c => cell(c, l))) };
}
export const sizeOf = p => ({ studies: p.studies.length, outcomes: p.outcomes.length, numbers: p.rows.reduce((n, r) => { const o = p.outcomes.find(o => o.id === r.outcome); return n + Object.values(r.cells).reduce((k, c) => k + KEYS[o.kind].filter(x => c[x]).length + (waiting(c) ? 1 : 0), 0); }, 0) });
