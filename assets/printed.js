// A result kept as the paper prints it: a median with its quartiles or range, a mean with its SE or CI, or a percentage.
// It stands in cell.raw = { type, med, q1, … }, all as text, and the cell has no mean and SD (or events) until someone converts it.
// Converted, the cell holds both, so the printed numbers can be brought back. No page code here.
import { toCell } from './paper.js';

const PARTS = { iqr: ['med', 'q1', 'q3'], range: ['med', 'min', 'max'], five: ['med', 'min', 'q1', 'q3', 'max'], meanse: ['mean', 'se'], meanci: ['mean', 'lower', 'upper', 'level'], pct: ['pct'] };
const SAY = {
  iqr: 'Median {med} (IQR {q1}, {q3})', range: 'Median {med} (range {min}, {max})', five: 'Median {med} (IQR {q1}, {q3}; range {min}, {max})',
  meanse: 'Mean {mean} (SE {se})', meanci: 'Mean {mean} ({level}% CI {lower}, {upper})', ci: '{level}% CI {lower}, {upper}', pct: '{pct}%',
};
const RESULT = ['mean', 'sd', 'event'], fill = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));

export const partsOf = raw => (Object.hasOwn(PARTS, raw?.type) ? PARTS[raw.type].filter(k => !(raw.type === 'meanci' && k === 'mean' && !raw.mean)) : []);   // some papers give only the CI of a mean
export const waiting = c => !!c?.raw && !RESULT.some(k => c[k]);
// Only what is known, as text, or null.
export function rawOf(raw) {
  if (!raw || typeof raw !== 'object' || !Object.hasOwn(PARTS, raw.type)) return null;
  const out = { type: raw.type }; for (const k of PARTS[raw.type]) if (typeof raw[k] === 'string' && raw[k] !== '') out[k] = raw[k]; return out;
}
export const rawText = (raw, t = fill) => t(SAY[raw.type === 'meanci' && !raw.mean ? 'ci' : raw.type], Object.fromEntries(PARTS[raw.type].map(k => [k, raw[k] || '?'])));
// The result of a cell in words, printed or converted.
export const resultText = (c, kind, t = fill) => (waiting(c) ? rawText(c.raw, t) : kind === 'event' ? t('{k} events', { k: c.event || '?' }) : t('Mean {mean} (SD {sd})', { mean: c.mean || '?', sd: c.sd || '?' }));

// What readPaper made of a paper's words → like toCell (paper.js), but with the numbers as printed. n may still be missing.
// What needs no converting, such as a mean with its SD, comes back the same.
export function asPrinted(r, kind, n, sm) {
  const x = toCell(r, kind, n, sm); if (r.state !== 'ok' || !Object.hasOwn(PARTS, r.type)) return x;
  const y = x.needs && r.type !== 'pct' ? toCell(r, kind, '30', sm) : x; if (y.code) return y;   // the order of the numbers is checked with any n
  const typed = String(n ?? '').trim(), size = r.v.n ?? (/^\d+$/.test(typed) ? typed : null), raw = rawOf({ type: r.type, ...Object.fromEntries(Object.entries(r.v).map(([k, v]) => [k, v == null ? '' : String(v)])) });
  return { cell: { raw, ...(size ? { n: size } : {}) }, by: '', how: [], notes: (x.notes || []).filter(([k]) => k === 'n_differs') };
}
// auto: convert at once. The printed numbers are kept with the converted ones.
export function cellFor(r, kind, n, sm, auto) {
  const x = asPrinted(r, kind, n, sm); if (!auto || !x.cell?.raw) return auto ? toCell(r, kind, n, sm) : x;
  const y = toCell(r, kind, n, sm); return y.cell ? { ...y, cell: { ...y.cell, raw: x.cell.raw } } : y;
}

// ---- converting a cell that is already in the table, and going back. read: a typed number → a number (convert-page.js, readNumber)
function worked(c, kind, read) {
  const v = {}; for (const k of partsOf(c.raw)) { const s = String(c.raw[k] ?? '').trim(); if (/^-?\d+(\.\d+)?$/.test(s)) { v[k] = s; continue; } const x = read(s); if (typeof x !== 'number' || !Number.isFinite(x)) return { code: 'none' }; v[k] = String(x); }
  const n = read(String(c.n ?? ''), true); return toCell({ state: 'ok', type: c.raw.type, v: { ...v, n: null } }, kind, Number.isInteger(n) ? String(n) : '');
}
const said = (x, t) => x.how.map(([s, v]) => t(s, v)).join(' ');
// → null when done, 'n' when the number of people is missing, or why it cannot be done (a code of paper.js).
export function convertCell(c, kind, t, read) {
  if (!waiting(c)) return null; const x = worked(c, kind, read); if (!x.cell) return x.needs || x.code;
  const { n, ...got } = x.cell, src = c.src ??= {}; Object.assign(c, got);
  src.how = [src.how, said(x, t)].filter(Boolean).join(' '); src.by = x.by; if (x.notes.some(([k]) => k === 'skewed')) src.skew = 'yes'; return null;
}
export function printCell(c, kind, t, read) {
  if (!c?.raw) return; const x = worked(c, kind, read), src = c.src || {}, how = x.cell ? said(x, t) : ''; for (const k of RESULT) delete c[k];
  if (how && src.how?.includes(how)) { src.how = src.how.replace(how, () => '').trim(); if (!src.how) delete src.how; } delete src.by; delete src.skew;
}
