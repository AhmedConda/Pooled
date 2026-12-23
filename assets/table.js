// Reads a table copied from a spreadsheet, or a CSV file, into rows of cells.
// Tabs separate if there are any, otherwise semicolons or commas. Quoted cells may hold line breaks.
export function parseTable(text) {
  const sep = text.includes('\t') ? '\t' : (text.split('\n')[0].split(';').length > text.split('\n')[0].split(',').length ? ';' : ',');
  const out = []; let row = [], cell = '', q = false;
  const s = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && cell === '') { q = true; continue; }
    if (ch === sep) { row.push(cell); cell = ''; continue; }
    if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; continue; }
    cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out.map(r => r.map(c => c.trim())).filter(r => r.some(c => c !== ''));
}
// A typed number, with a decimal comma turned into a point. 0,125 can only be a decimal; 1,234 could also be a thousand,
// so it is left as it is for the page to ask about.
export const plainNumber = raw => String(raw ?? '').trim().replace(/^([-+]?)(0?),(\d+)$/, '$1$2.$3').replace(/^([-+]?\d+),(\d{1,2}|\d{4,})$/, '$1.$2');
export const unclearComma = raw => /^[-+]?[1-9]\d*,\d{3}$/.test(raw);

// Names that differ only in capitals, spaces or hyphens: probably one treatment typed in two ways.
export function sameNames(names) {
  const by = new Map();
  for (const n of new Set(names)) { const k = n.normalize('NFKC').toLowerCase().replace(/[\s_]+|(?<!\d)[-‐–]|[-‐–](?!\d)/g, ''); by.set(k, [...(by.get(k) || []), n]); }
  return [...by.values()].filter(x => x.length > 1);
}
// The separate groups of a network: names joined by a chain of links ([a, b]) are in one group.
export function linkedGroups(names, links) {
  const home = new Map([...new Set(names)].map(n => [n, new Set([n])]));
  for (const [a, b] of links) { const A = home.get(a), B = home.get(b); if (A !== B) for (const n of B) { A.add(n); home.set(n, A); } }
  return [...new Set(home.values())].map(g => [...g]);
}

// Is a pasted table's first row its column names? Only if no number column holds a number there, however it is written
// (12,5 or 1,234 or 40% or <0.1): the row is then a study, and the table marks what it cannot read.
// A row that says the same in every number column, such as NR, is a study too: column names differ.
const LIKE_NUMBER = /^[-−–+<>≤≥~≈\s]*[.,]?\d[\d.,\s]*%?$/;
export function isHeader(row, cols) {
  const cells = cols.map((c, j) => (c.type === 'text' ? '' : String(row[j] ?? '').trim())).filter(Boolean);
  if (!cells.length || cells.some(v => LIKE_NUMBER.test(v))) return false;
  return cells.length === 1 || new Set(cells.map(v => v.toLowerCase())).size > 1;
}

// Which column of a pasted table is which, from its names, whatever their order: "N drug, Mean drug, SD drug, N placebo…",
// "Mean, SD, Total, Mean, SD, Total" or "n1, m1, s1, n2, m2, s2". N and Total are the same thing. Needs every number of
// every group (kinds, such as mean, sd and n), and gives null if a name is missing or could mean two columns.
const SAYS = {
  event: ['event', 'events', 'cases'], mean: ['mean', 'means', 'average', 'm'], sd: ['sd', 'sds', 'stdev', 'std', 's', 'deviation'],
  cor: ['cor', 'corr', 'correlation', 'r', 'pearson'], time: ['time', 'years', 'months', 'weeks', 'days', 'hours', 'exposure', 'followup'],
  n: ['n', 'total', 'totals', 'number', 'no', 'patients', 'participants', 'subjects', 'people', 'sample', 'size'],
};
const OTHER = /%|percent|\b(se|sem|median|iqr|range|ci|change)\b/i, FILL = ['of', 'the', 'in', 'for', 'group', 'arm', 'standard'], RISK = ['at', 'risk', 'person', 'patient', 'catheter', 'device', 'follow', 'up'];
const CONTROL = ['c', 'control', 'controls', 'ctrl', 'ctr', 'con', 'cont', 'placebo', 'comparator', 'comparison', 'usual', 'sham'];
export function namedGroups(names, kinds, groups) {
  const sets = new Map();
  names.forEach((name, i) => {
    const raw = String(name ?? '').normalize('NFKC').toLowerCase(), words = raw.replace(/(\p{L})(?=\d)/gu, '$1 ').split(/[^\p{L}\d]+/u).filter(Boolean); if (OTHER.test(raw)) return;
    const said = Object.keys(SAYS).filter(k => k !== 'n' && (!['cor', 'time'].includes(k) || kinds.includes(k)) && words.some(w => SAYS[k].includes(w))); if (said.length > 1) return;
    const kind = said[0] || (words.some(w => SAYS.n.includes(w)) ? 'n' : null); if (!kind) return;
    const whose = words.filter(w => !SAYS[kind].includes(w) && !SAYS.n.includes(w) && !FILL.includes(w) && !(kinds.includes('time') && RISK.includes(w))).join(' ');
    if (!sets.has(whose)) sets.set(whose, {}); (sets.get(whose)[kind] ??= []).push(i);
  });
  const times = g => (kinds.every(k => g[k]) && kinds.every(k => g[k].length === g[kinds[0]].length) ? g[kinds[0]].length : 0);
  const full = [...sets].filter(([, g]) => times(g)), found = full.flatMap(([whose, g]) => g[kinds[0]].map((_, i) => ({ whose, at: Object.fromEntries(kinds.map(k => [k, g[k][i]])) })));
  if (found.length !== groups) return null;
  const control = x => x.whose.split(' ').some(w => CONTROL.includes(w));
  return (groups === 2 && control(found[0]) && !control(found[1]) ? found.reverse() : found).map(x => x.at);
}
