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
