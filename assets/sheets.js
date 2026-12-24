// Compares two people's sheets of the same review, whatever their columns are, and makes the sheet they agree on. Neither sheet
// is ever changed. No page code here; assets/compare-page.js shows it, and tests/sheets.html holds the cases.
//
// A sheet is { rows, merges, body, who }: rows and merges as xlsx.js reads them; body and who only when a person corrected them.
// layout(sheet) → { top, body, cols: [{ id, name, leaf }], who, year, items: [{ id, study, cells }] }
//   top: the first heading row. body: the first row of data. who and year: the columns that name the study. An item is a row of data.
// compareSheets(a, b, links) → { questions, units, others, counts, cols, lines, only }: questions, units and counts as in compare.js, and
//   units: { type: 'cell', study, arm: what tells the row apart, key: the column, a, b, is, line, col } for a cell, or
//     { type: 'row', … } for a row that one sheet has and the other does not. A column that only one has is no difference: it is in only.
//   lines: the rows to show, [item of a, item of b]. cols: the columns to show, [column of a, column of b].
// pairBooks(a, b, said) → [[sheet of a, sheet of b]]. bookTable({ book, on }, …) → the sheets of a file as one Pooled table.
// agreedSheet(a, b, links, choices) → { rows, heads, merges, body, who }, a sheet of its own. differences(r, choices, …) → the list of them, as rows.
import { same, studyKey, readSheet, merge, empty } from './extract.js';
import { near, value } from './compare.js';
import { readNumber } from './convert-page.js';

const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim();
// ---- where the headings are, and what they say
const NUMBER = /^[-−–+<>≤≥~≈\s]*[.,]?\d[\d.,\s]*%?$/, has = r => r.filter(Boolean).length, first = r => r.findIndex(Boolean);
export const letter = i => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
function headings(rows) {
  const full = rows.map((r, i) => i).filter(i => has(rows[i])).slice(0, 12); if (!full.length) return [0, 0];
  let k = 0; while (k + 1 < full.length && k < 4 && has(rows[full[k]]) === 1 && full.slice(k + 1, k + 4).some(i => has(rows[i]) >= 3)) k++;   // a title above the table
  const top = full[k]; let left = first(rows[top]), most = has(rows[top]), end = k + 1;
  for (; end < full.length && end < k + 5; end++) {
    const r = rows[full[end]]; if (r.some(c => NUMBER.test(c))) break;
    if (r[left] && !(most <= has(r) * 0.6)) break;   // a study with nothing but words, not one more heading row
    left = Math.min(left, first(r)); most = Math.max(most, has(r));
  }
  return [top, end < full.length ? full[end] : full[end - 1] + 1];
}
function columns(rows, merges, top, body) {
  const at = (r, c) => rows[r]?.[c] || '', width = Math.max(0, ...rows.map(r => r.length)), below = (r, c) => { for (let i = r + 1; i < body; i++) if (at(i, c)) return true; return false; }, names = [];
  const label = Array.from({ length: width }, () => []);
  for (let r = top; r < body; r++) {
    let said = '', end = -1;
    for (let c = 0; c < width; c++) {
      if (at(r, c)) { const m = merges.find(m => m[0] === r && m[1] === c); said = at(r, c); end = m ? m[3] : below(r, c) ? Infinity : c; label[c].push(said); } else if (c > end || !below(r, c)) { if (c > end) said = ''; if (end === Infinity) end = c - 1; } else if (said) label[c].push(said);
    }
  }
  const out = []; for (let c = 0; c < width; c++) {
    const l = label[c].map(tidy).filter((x, i, all) => x && x !== all[i - 1]); if (!l.length && !rows.slice(body).some(r => r[c])) continue;
    const name = l.join(' · ') || `${letter(c)}`; let k = name, i = 2; while (names.includes(k)) k = `${name} (${i++})`; names.push(k); out.push({ id: c, name: k, leaf: l.at(-1) || '', bare: !l.length });
  }
  return out;
}
const STUDY = ['study', 'studies', 'study name', 'study id', 'studyid', 'study label', 'studlab', 'author', 'authors', 'first author', 'author year', 'study author', 'study author year', 'authors year', 'author and year', 'author date', 'study year', 'trial', 'trial name', 'reference', 'citation', 'calisma', 'calısma', 'calisma adi', 'yazar', 'yazar yil', 'yazar yıl', 'الدراسة', 'المؤلف', 'اسم الدراسة'].map(same);
const STUDYISH = /(?:^| )(?:study|studies|author|authors|trial|calisma|calısma|yazar|الدراسة|المؤلف)(?: |$)/, NOT_STUDY = /(?:^| )(?:design|type|setting|arms?|period|duration|location|country|quality|group|number|no|size|population|registration|status|language|funding|date)(?: |$)/;
const YEAR = ['year', 'publication year', 'year of publication', 'pub year', 'yil', 'yıl', 'yayin yili', 'السنة', 'سنة النشر'].map(same);

const read = new WeakMap();
export function layout(s) {
  const old = read.get(s); if (old && old.said === `${s.body}/${s.who}`) return old.is;
  let [top, body] = headings(s.rows); if (s.body > 0) { body = Math.min(s.body, s.rows.length); if (top >= body) top = Math.max(0, s.rows.findIndex(has)); }
  const cols = columns(s.rows, s.merges || [], top, body), data = s.rows.map((r, i) => i).filter(i => i >= body && has(s.rows[i])), wordy = c => { const l = data.map(i => s.rows[i][c]).filter(Boolean); return l.length && l.filter(x => !NUMBER.test(x)).length * 2 >= l.length; };
  const score = c => { const n = same(c.leaf), whole = STUDY.includes(n) || STUDY.includes(same(c.name)); return !c.leaf || !(whole || (STUDYISH.test(n) && !NOT_STUDY.test(n))) ? 0 : (whole ? 2 : 1) + (wordy(c.id) ? 2 : 0); };
  const best = Math.max(0, ...cols.map(score)), who = cols.find(c => c.id === s.who) || (best ? cols.find(c => score(c) === best) : cols.find(c => wordy(c.id)) || cols[0]);
  const plain = who && data.filter(i => s.rows[i][who.id]).every(i => !/\d{4}/.test(s.rows[i][who.id])), year = (plain && cols.find(c => c !== who && YEAR.includes(same(c.leaf)))) || null, items = []; let cur = '', when = '';
  for (const i of data) { const r = s.rows[i]; if (who && r[who.id]) { cur = r[who.id]; when = ''; } if (year && r[year.id]) when = r[year.id]; items.push({ id: i, study: tidy(`${cur} ${when}`), cells: Object.fromEntries(cols.map(c => [c.id, c === who ? cur : r[c.id] || ''])) }); }   // a name merged over several rows, or written once above them
  const is = { top, body, cols, who: who?.id ?? null, year: year?.id ?? null, items }; read.set(s, { said: `${s.body}/${s.who}`, is }); return is;
}

// The table of an analysis as a sheet. cols: its columns as in scenarios.js, whose keys end in .e and .c for the two groups. rows: { key: value }.
export function dataSheet(cols, rows, t) {
  const arm = c => ({ e: 'Intervention', c: 'Control' })[c.key.split('.')[1]], leaf = c => t({ event: 'Events', n: 'Total', mean: 'Mean', sd: 'SD' }[c.key.split('.')[0]] || c.label), two = cols.some(arm);
  const full = rows.map(r => cols.map(c => String(r[c.key] ?? '').trim())).filter(has), heads = two ? [cols.map(c => t(arm(c) || leaf(c))), cols.map(c => (arm(c) ? leaf(c) : ''))] : [cols.map(leaf)];
  return { name: '', rows: [...heads, ...full], merges: [], hidden: false, blanks: 0 };
}

// ---- when two cells say the same
const NOTHING = /^(?:nr|n\/r|na|n\/a|n\.a\.|not reported|not available|not applicable|none reported|unclear or nr|[-–—.])$/i;
const plain = new Map(), text = s => { let k = plain.get(s); if (k === undefined) { if (plain.size > 50000) plain.clear(); k = NOTHING.test(s.trim()) ? '\0' : s.normalize('NFKC').toLowerCase().replace(/[‐-―−]/g, '-').replace(/[’‘`´]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').replace(/ ?([^\p{L}\p{N}\p{M} ]) ?/gu, '$1').trim(); plain.set(s, k); } return k; };
const num = s => { const p = /%\s*$/.test(s), x = readNumber(p ? s.replace(/%\s*$/, '') : s); return typeof x === 'number' && Number.isFinite(x) ? (p ? Number((x / 100).toPrecision(12)) : x) : null; };
export function equal(a, b) { if (a === b || text(a) === text(b)) return true; const x = num(a), y = num(b); return x !== null && x === y; }

// ---- matching names. The same words are the same name; what only looks alike is asked, never guessed.
function pairUp(kind, la, lb, keys, like, links, questions, where = '') {
  const pairs = [], free = (l, i) => l.filter(x => !pairs.some(p => p[i] === x)), id = x => JSON.stringify([kind, x.id]);
  for (const key of keys) { const ka = new Map(), kb = new Map(); for (const [l, m, i] of [[la, ka, 0], [lb, kb, 1]]) for (const x of free(l, i)) { const k = key(x); if (k) m.set(k, [...(m.get(k) || []), x]); } for (const [k, x] of ka) if (x.length === 1 && kb.get(k)?.length === 1) pairs.push([x[0], kb.get(k)[0]]); }
  const restA = free(la, 0), restB = free(lb, 1), taken = new Map(); for (const x of restA) { const y = restB.find(y => String(y.id) === links[id(x)]); if (y && ![...taken.values()].includes(y)) taken.set(x, y); }
  for (const x of restA) {
    const mine = taken.get(x), open = restB.filter(y => y === mine || ![...taken.values()].includes(y)); if (!open.length) continue;
    const likely = open.filter(y => like(x, y)).map(y => String(y.id)), answer = mine ? String(mine.id) : links[id(x)] === '-' ? '-' : ''; questions.push({ id: id(x), kind, a: x.name, n: 0, where, options: open.map(y => ({ id: String(y.id), name: y.name, n: 0 })), likely, answer, open: !!likely.length && !answer });
  }
  return [...pairs, ...taken];
}
const MEANS = [['n', 'total', 'totals', 'sample size', 'number', 'no', 'participants', 'patients', 'randomised', 'randomized'], ['sd', 'standard deviation', 'std dev', 'stdev', 'std'], ['mean', 'average', 'm'], ['event', 'events', 'cases'], ['control', 'ctrl', 'ctr', 'con', 'cg', 'comparator', 'c'], ['intervention', 'treatment', 'experimental', 'exp', 'eg', 'int', 'trt', 'ig', 't', 'e', 'i']];
const wordsOf = s => { let x = ` ${same(s)} `; MEANS.forEach((l, i) => { for (const w of l) x = x.replaceAll(` ${w} `, ` =${i} `); }); return x.trim().split(' ').filter(w => !['of', 'the', 'in', 'group', 'arm', 'and'].includes(w)); };
const digits = s => (s.match(/\d+/g) || []).join(' ');
function likeColumn(x, y) {
  if (x.bare || y.bare || digits(same(x.name)) !== digits(same(y.name))) return false; const [a, b] = [x, y].map(c => wordsOf(c.name)), both = a.filter(w => b.includes(w)).length;
  return near(same(x.name), same(y.name)) || both * 2 >= new Set([...a, ...b]).size || (!!x.leaf && x.leaf !== x.name && y.leaf !== y.name && wordsOf(x.leaf).join() === wordsOf(y.leaf).join());
}
const bareStudy = s => s.replace(/\bet\.?\s*al\b\.?|\band\b|\bve ark\b\.?|\bve\b|وآخرون/giu, ' '), start = s => same(bareStudy(s)).split(' ').find(w => !/^\d+$/.test(w)) || same(s);
const TELLS = /(?:^| )(?:arms?|groups?|treatments?|trt|interventions?|conditions?|allocation|comparisons?|comparators?|outcomes?|indicators?|indicates|measures?|scales?|instruments?|tools?|subgroups?|dose|time|times|timepoints?|weeks?|days?|months?|hours?|visit|follow|followup|kol|grup|tedavi|sonuc|olcek|zaman|hafta|gun|ay|المجموعة|الذراع|العلاج|النتيجة|المقياس|الوقت|الزمن|المتابعة)(?: |$)/;

function match(a, b, links) {
  const A = layout(a), B = layout(b), questions = [], colA = A.cols.filter(c => c.id !== A.who), colB = B.cols.filter(c => c.id !== B.who), whoA = A.cols.find(c => c.id === A.who), whoB = B.cols.find(c => c.id === B.who);
  const cols = pairUp('column', colA, colB, [c => c.name, c => same(c.name), c => same(c.name).split(' ').sort().join(' ')], likeColumn, links, questions).sort((x, y) => x[0].id - y[0].id);
  const studies = L => { const m = new Map(); for (const x of L.items) { const k = x.study; if (!m.has(k)) m.set(k, { id: k, name: k, rows: [] }); m.get(k).rows.push(x); } return [...m.values()]; }, sa = studies(A), sb = studies(B);
  const marks = s => studyKey(s) !== same(s), pairs = pairUp('study', sa, sb, [s => s.name, s => studyKey(bareStudy(s.name)), s => (marks(s.name) ? '' : same(bareStudy(s.name)))], (x, y) => near(start(x.name), start(y.name)) || near(same(x.name).replace(/ /g, ''), same(y.name).replace(/ /g, '')), links, questions);

  // Which columns tell the rows of one study apart: the arm, the outcome, the time. Only those that do so here, and that both people wrote alike.
  const varies = (l, c) => l.some(s => new Set(s.rows.map(r => text(r.cells[c]))).size > 1), many = pairs.some(p => p[0].rows.length > 1 || p[1].rows.length > 1);
  const agree = ([x, y]) => { let n = 0, k = 0; for (const [p, q] of pairs) for (const v of new Set(p.rows.map(r => r.cells[x.id]))) if (v) { n++; if (q.rows.some(r => equal(r.cells[y.id], v))) k++; } return n ? k / n : 0; };
  let tells = many ? cols.filter(([x, y]) => (TELLS.test(` ${same(x.leaf)} `) || TELLS.test(` ${same(x.name)} `)) && (varies(pairs.map(p => p[0]), x.id) || varies(pairs.map(p => p[1]), y.id))) : []; const good = tells.filter(c => agree(c) >= 0.4); tells = good.length ? good : tells.sort((p, q) => agree(q) - agree(p)).slice(0, 1);
  const label = (r, i) => tells.map(c => r.cells[c[i].id]).filter(Boolean).join(' · '), lines = [];
  for (const [p, q] of pairs) {
    const all = [], done = new Set(), own = cols.filter(([x, y]) => p.rows.length < 2 && q.rows.length < 2 ? true : new Set(p.rows.map(r => text(r.cells[x.id]))).size > 1 || new Set(q.rows.map(r => text(r.cells[y.id]))).size > 1);
    p.rows.forEach((x, i) => q.rows.forEach((y, j) => { const clash = tells.some(([m, n]) => x.cells[m.id] && y.cells[n.id] && !equal(x.cells[m.id], y.cells[n.id])), l = own.filter(c => !tells.includes(c) && (x.cells[c[0].id] || y.cells[c[1].id])); all.push({ x, y, clash, far: Math.abs(i - j), sure: l.filter(([m, n]) => num(x.cells[m.id]) !== null && equal(x.cells[m.id], y.cells[n.id])).length, hits: l.filter(([m, n]) => equal(x.cells[m.id], y.cells[n.id])).length / (l.length || 1) }); }));
    const best = (m, n) => n.hits - m.hits || m.far - n.far || m.x.id - n.x.id, take = o => { if (!done.has(o.x) && !done.has(o.y)) { done.add(o.x).add(o.y); lines.push([o.x, o.y]); } };
    all.filter(o => !o.clash).sort(best).forEach(take);
    // The arm or the time differs, but at least three numbers are the same and hardly any are not: one row, with that word or number mistyped.
    all.filter(o => o.sure >= 3 && o.hits >= 0.75).sort(best).forEach(take);
    const rest = [p, q].map((s, i) => s.rows.filter(r => !done.has(r)).map(r => ({ id: r.id, name: label(r, i), r })));
    if (rest[0].length && rest[1].length) for (const [x, y] of pairUp('row', ...rest, [], (x, y) => near(same(x.name), same(y.name)) || (all.find(o => o.x === x.r && o.y === y.r).hits >= 0.5), links, questions, p.name)) { done.add(x.r).add(y.r); lines.push([x.r, y.r]); }
    for (const r of p.rows) if (!done.has(r)) lines.push([r, null]); for (const r of q.rows) if (!done.has(r)) lines.push([null, r]);
  }
  for (const s of sa) if (!pairs.some(p => p[0] === s)) lines.push(...s.rows.map(r => [r, null])); for (const s of sb) if (!pairs.some(p => p[1] === s)) lines.push(...s.rows.map(r => [null, r]));
  // In the order of the first sheet. A row only the second has goes after the last row of its study there, or to the end.
  const last = new Map(); for (const [p, q] of pairs) last.set(q.name, Math.max(...p.rows.map(r => r.id))); const place = ([x, y]) => (x ? [x.id, 0] : [last.get(y.study) ?? Infinity, 1 + y.id]); lines.sort((m, n) => { const [p, i] = place(m), [q, j] = place(n); return p === q ? i - j : p - q; });
  const both = new Map(cols), shown = [...(whoA && whoB ? [[whoA, whoB]] : []), ...colA.map(c => [c, both.get(c) || null]), ...colB.filter(c => !cols.some(p => p[1] === c)).map(c => [null, c])];
  return { A, B, questions, cols: shown, lines, label };
}

export function compareSheets(a, b, links = {}) {
  const m = match(a, b, links), units = [], pairs = m.cols.slice(m.cols[0]?.[0]?.id === m.A.who ? 1 : 0).filter(([x, y]) => x && y);
  m.lines.forEach(([x, y], line) => {
    const study = (x || y).study, arm = m.label(x || y, x ? 0 : 1);
    if (!x || !y) { const r = x || y, L = x ? m.A : m.B, said = L.cols.filter(c => c.id !== L.who && c.id !== L.year && r.cells[c.id]).slice(0, 4).map(c => r.cells[c.id]).join(', ') || study; units.push({ id: JSON.stringify(['row', x?.id ?? null, y?.id ?? null]), type: 'row', study, outcome: '', time: '', arm, key: '', a: x ? said : '', b: y ? said : '', is: x ? 'a' : 'b', line }); return; }
    for (const [p, q] of pairs) { const va = x.cells[p.id], vb = y.cells[q.id]; if (!va && !vb) continue; units.push({ id: JSON.stringify([x.id, y.id, p.id, q.id]), type: 'cell', study, outcome: '', time: '', arm, key: p.bare ? '' : p.name, at: p.id, a: va, b: vb, is: va && vb ? (equal(va, vb) ? 'same' : 'differ') : va ? 'a' : 'b', line, col: p.id }); }
  });
  const n = (is, type = 'cell') => units.filter(u => u.type === type && u.is === is).length, only = { a: m.cols.filter(c => !c[1]).map(c => c[0]), b: m.cols.filter(c => !c[0]).map(c => c[1]) };
  return { questions: m.questions, units, others: [], cols: m.cols, lines: m.lines, only, counts: { both: n('same') + n('differ'), same: n('same'), differ: n('differ'), a: n('a'), b: n('b'), rowsA: n('a', 'row'), rowsB: n('b', 'row') } };
}

// The agreed sheet looks like the first one: its headings, its columns, its rows. What only the second has comes after.
export function agreedSheet(a, b, links, choices) {
  const r = compareSheets(a, b, links), A = layout(a), extra = r.only.b, order = [...A.cols.map(c => c.id)], width = Math.max(0, ...order) + 1, units = new Map(r.units.map(u => [`${u.line}/${u.col ?? 'row'}`, u]));
  const rows = a.rows.slice(0, A.body).map(x => Array.from({ length: width + extra.length }, (_, c) => x[c] || '')); extra.forEach((c, i) => { if (rows.length) rows.at(-1)[width + i] = c.bare ? '' : c.name; });
  r.lines.forEach(([x, y], line) => {
    if (!x || !y) { const u = units.get(`${line}/row`); if (choices[u.id]?.pick === 'none') return; }
    const out = Array(width + extra.length).fill(''); for (const [p, q] of r.cols) { const u = p && q && units.get(`${line}/${p.id}`), v = u ? value(u, choices[u.id] || {}) : (p && x ? x.cells[p.id] : '') || (q && y ? y.cells[q.id] : ''); out[p ? p.id : width + extra.indexOf(q)] = v; } rows.push(out);
  });
  return { rows, heads: A.body, body: A.body, ...(A.who === null ? {} : { who: A.who }), merges: (a.merges || []).filter(m => m[2] < A.body) };
}
export const differences = (r, choices, { row = 'Row', left = '' } = {}) => r.units.filter(u => u.is !== 'same').map(u => { const c = choices[u.id] || {}, done = c.pick === 'a' ? u.a : c.pick === 'b' ? u.b : c.pick === 'own' ? tidy(c.v) : c.pick === 'none' ? left : ''; return [u.study, u.arm, u.type === 'row' ? row : u.key || letter(u.at), u.a, u.b, done, tidy(c.why)]; });
// As text for the reader of pasted sheets (readSheet), so that a sheet can become a Pooled table. That reader takes what stands
// between the study and its results for a time point when there are two heading rows, so other columns go to the end.
export function asText(s) {
  const L = layout(s), mine = c => c.id === L.who || c.id === L.year, deep = L.body - L.top > 1, place = c => (mine(c) ? 0 : !deep ? 2 : TIME.test(` ${same(c.name)} `) ? 1 : c.name.includes(' · ') ? 2 : 3), cols = L.cols.map(c => [place(c), c]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const cell = c => (/[\t\n"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c), line = l => l.map(cell).join('\t');
  return [...s.rows.slice(L.top, L.body).map(r => line(cols.map(c => r[c.id] || ''))), ...L.items.map(x => line(cols.map(c => x.cells[c.id])))].join('\n');
}
// ---- files with several sheets
// Which sheet goes with which: those a person said, then those of the same name. One on each side needs no name. said: { '0/name of a': name of b },
// { '1/name of b': name of a }, or '-' for "not in the other file".
export function pairBooks(a, b, said = {}) {
  if (a.length === 1 && b.length === 1) return [[a[0], b[0]]]; const out = [], told = (x, y) => said[`0/${x.name}`] === y.name || said[`1/${y.name}`] === x.name, no = (x, y) => said[`0/${x.name}`] === '-' || said[`1/${y.name}`] === '-';
  for (const fits of [told, (x, y) => !no(x, y) && same(x.name) === same(y.name)]) for (const x of a) if (!out.some(p => p[0] === x)) { const y = b.find(y => !out.some(p => p[1] === y) && fits(x, y)); if (y) out.push([x, y]); }
  return out.sort((p, q) => a.indexOf(p[0]) - a.indexOf(q[0]));
}
const reads = new WeakMap(), readOf = s => { let r = reads.get(s); if (!r) { try { r = readSheet(asText(s)); } catch { r = { kind: null, skipped: [] }; } reads.set(s, r); } return r; };
// Every sheet with results is read, chosen or not, so that the ids stay the same when another one is chosen. Outcomes are named as on My Data: after
// their sheet. name: for the outcome of a file with one sheet. → { p, ids: { sheet: its outcomes }, none: chosen sheets with nothing in them Pooled knows, details, skipped }
export function bookTable({ book, on }, { name, file }) {
  const out = { p: empty(), ids: {}, none: [], details: false, skipped: [] }, one = book.length === 1;
  for (const s of book) {
    const r = readOf(s), mine = on.includes(s.name), many = r.outcomes?.length > 1; if (!r.kind) { if (mine) out.none.push(s.name); continue; } if (r.kind === 'studies') { if (!mine) continue; out.details = true; }
    const n = out.p.outcomes.length, read = one || r.kind === 'studies' ? r : { ...r, order: r.order || [], outcomes: r.outcomes.map(o => ({ ...o, name: many ? [s.name, o.name].filter(Boolean).join(' · ') : s.name })) };
    out.p = merge(out.p, read, one ? { name } : { file: r.kind === 'outcomes' ? file : undefined }).p; out.ids[s.name] = out.p.outcomes.slice(n).map(o => o.id); if (mine) out.skipped.push(...r.skipped);
  }
  return out;
}
// The headings of a sheet in its own order, without the study, the year and the time.
export const headsOf = s => { const L = layout(s); return L.cols.filter(c => c.id !== L.who && c.id !== L.year && !TIME.test(` ${same(c.name)} `)).map(c => same(c.name)); };
const TIME = /(?:^| )(?:time|timepoint|time point|week|weeks|day|days|month|months|hour|hours|visit|follow|followup|zaman|hafta|gun|ay|الوقت|الزمن|المتابعة)(?: |$)/;
