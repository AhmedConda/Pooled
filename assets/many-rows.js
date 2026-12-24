// The Convert calculators for many studies at once: one row per study, the same boxes as columns, the results beside them.
// The formulas, checks and settings are the calculator's own (convert-page.js); this file is the table around them, and the
// reader for pasted tables. tests/many-rows.html pastes R's test cases into it.
import { parseTable, isHeader } from './table.js';
import { readPaper } from './paper.js';

export const MAX = 500;                      // rows a table holds. A smaller number for some visitors can be passed to initMany.
const START = 5, DASH = /[‐‑‒–—−―]/g;

// ---- the columns of a card. Each knows what it measures (m) and whose number it is (g), so a pasted table can be matched to it.
const SAME = { or: ['events', '1'], oc: ['events', '2'], nr: ['n', '1'], nc: ['n', '2'], er: ['expected', '1'], ec: ['expected', '2'], n_dis: ['n', '1'], n_nondis: ['n', '2'], base: ['mean', ''], hr: ['est', ''], pct_lower: ['lower', ''], pct_upper: ['upper', ''] };
function measure(k) {
  if (SAME[k]) return SAME[k];
  const x = /^(.+)_(base|final|change|\d+)$/.exec(k); if (x) return [x[1], /\d/.test(x[2]) ? String(+x[2] + 1) : x[2]];
  const y = /^(n|mean|sd)([12])$/.exec(k); return y ? [y[1], y[2]] : [k, ''];
}
// Choices that differ from study to study are columns; every other choice counts for the whole table.
export const isSetting = b => (b[2] === 'select' && b[0] !== 'direction') || b[2] === 'tick';
// n comes last in its group, as everywhere in Pooled.
export function columnsOf(card, raw) {
  const isN = c => c.m === 'n', sets = card.boxes(raw).map(b => b.f.filter(f => !isSetting(f)).map(f => { const [m, g] = measure(f[0]); return { k: f[0], label: f[1], kind: f[2], o: f[3] || {}, m, g, legend: b.legend, no: b.n, ticks: b.ticks }; })).filter(s => s.length);
  const last = s => [...s.filter(c => !isN(c)), ...s.filter(isN)];
  if (sets.length > 1 && sets[0].every(isN) && !sets[0][0].legend) sets.push(sets.shift());   // the one n of a study measured twice
  return sets.flatMap(last).map(c => (c.kind === 'n' || !c.o.value ? c : { ...c, def: c.o.value }));
}

// ---- reading a cell that holds a whole result: 4 (2–6), 0.72 (0.55–0.94), 5.2 ± 1.1, 12/40, or a pair such as 2–6
const plain = s => /^[-+<>=~\s]*[\d.,٠-٩۰-۹٫٬\s]*\d*\s*[%٪]?$/.test(String(s).replace(DASH, '-'));
const NUM = '[-+]?(?:\\d+(?:[.,]\\d+)?|[.]\\d+)', PAIR = new RegExp(`^(?:iqr|range|(?:9[059]\\s*%\\s*)?ci)?[\\s:=]*[([]?\\s*(${NUM})\\s*(?:-|to|;|,\\s)\\s*(${NUM})\\s*[)\\]]?$`, 'i');
const groupsOf = cols => { const by = new Map(); for (const c of cols) { if (!by.has(c.g)) by.set(c.g, {}); by.get(c.g)[c.m] ??= c.k; } return by; };
// has: the boxes of one group, by what they measure. raw: the settings, for the ratio and the CI level.
export function readCell(text, has, raw = {}) {
  const s = String(text ?? '').trim(); if (!s || plain(s)) return null;
  const to = v => { const out = Object.fromEntries(Object.entries(v).filter(([m, x]) => has[m] && x !== null && x !== undefined && x !== '').map(([m, x]) => [has[m], x])); return Object.keys(out).length > 1 ? out : null; };
  const pair = PAIR.exec(s.replace(DASH, '-').replace(/(\d)\s*-\s*-/, '$1 to -'));
  if (pair) { const [lo, hi] = has.q1 && !has.min ? ['q1', 'q3'] : has.min && !has.q1 ? ['min', 'max'] : has.lower ? ['lower', 'upper'] : []; return lo && has[lo] ? to({ [lo]: pair[1], [hi]: pair[2] }) : null; }
  const read = (types, opts) => { const r = readPaper(s, opts); return r.state === 'ok' && types.includes(r.type) ? r.v : null; };
  let v = null;
  if (has.med) v = has.q1 && has.min ? read(['five'], {}) : has.q1 ? read(['iqr'], { answers: { iv: 'iqr', pair: 'two' } }) : read(['range'], { answers: { iv: 'range', pair: 'two' } });
  else if (has.est && has.lower) { v = read(['ratio'], { want: 'ratio', sm: raw.sm || 'HR', answers: { pair: 'two' } }); if (v && (v.sm !== (raw.sm || 'HR') || (raw.level && v.level !== raw.level && /%/.test(s)))) v = null; }   // another ratio or level: not this table's
  else if (has.events) v = read(['event'], {});
  else if (has.mean && has.sd) v = read(['meansd'], { answers: { pm: 'sd', par: 'sd', pair: 'decimal' } });
  else if (has.mean && has.se) v = read(['meanse'], { answers: { pm: 'se', par: 'se', pair: 'decimal' } });
  return v && to(v);
}
// What a cell can hold, as an example for the hint above the table.
export function example(cols) {
  for (const has of groupsOf(cols).values()) {
    if (has.med) return has.q1 && has.min ? '10 (IQR 7–14, range 2–19)' : '4 (2–6)'; if (has.est && has.lower) return '0.72 (0.55–0.94)';
    if (has.lower) return '4.1–6.3'; if (has.mean && has.sd) return '5.2 ± 1.1'; if (has.events && has.n) return '12/40';
  }
  return '';
}

// ---- matching a pasted table's columns
const SAYS = [   // in this order: "number of events" is events, not a number of people
  ['q1', 'q ?1|p ?25|25th|1st quartile|first quartile|lower quartile|25 ?%'], ['q3', 'q ?3|p ?75|75th|3rd quartile|third quartile|upper quartile|75 ?%'],
  ['expected', 'expected|exp events'], ['oe', 'o e|observed minus expected'], ['acr', 'control risk|baseline risk|acr|cer'], ['events', 'events?|cases'],
  ['sens', 'sens|sensitivity'], ['spec', 'spec|specificity'], ['lower', 'lower|lcl|lci|ll|ci low|low'], ['upper', 'upper|ucl|uci|ul|ci high|high'],
  ['min', 'min|minimum|lowest|smallest'], ['max', 'max|maximum|highest|largest'], ['med', 'medians?|med'], ['sd', 'sds?|standard deviations?|st dev|stdev|std'], ['se', 'se|sem|standard errors?'],
  ['direction', 'direction|which group|higher|favou?rs'], ['p', 'p|p values?|pvalue'], ['md', 'md|mean diff(?:erence)?|differences?(?: in means)?|diff'], ['pct', '%|percent(?:age)?|pct|change'], ['mean', 'means?|average'],
  ['est', 'hr|or|rr|irr|gmr|ratio|est|estimate|effect|hazard ratio|odds ratio|risk ratio'], ['d', 'd|cohen s d|smd'], ['z', 'z|fisher s z'], ['r', 'r|corr|correlation(?: r)?'], ['v', 'v|variance'], ['values', 'values?'],
  ['n', 'n|no|totals?|number|patients|participants|subjects|people|sample|size'],
].map(([m, re]) => [m, new RegExp(` (?:${re}) `)]);
const WHOSE = [['base', / (?:baseline|base|pre|before|initial) /], ['final', / (?:final|post|after|end|follow up|endpoint) /], ['change', / change /],
  ['2', / (?:2|c|controls?|ctrl|placebo|comparator|usual|sham|without) /], ['1', / (?:1|e|exp|experimental|interventions?|treat(?:ment|ed)?|drug|with) /], ...[3, 4, 5, 6, 7, 8, 9].map(n => [String(n), new RegExp(` ${n} `)])];
const STUDY = / (?:stud(?:y|ies)|authors?|trials?|name|id|studlab|çalışma|الدراسة) /;
const words = h => ` ${String(h ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\d%]+/gu, ' ').replace(/(\p{L}{1,})(\d)(?= |$)/gu, (x, a, b) => (/^[qp]$/.test(a) ? x : `${a} ${b}`)).trim()} `;
const REST = /(?:median|iqr|range|ci|95|90|99|%|of|the|in|for|and|to|q1|q3|group|arm)(?= )/g;

// table: rows of cells. cols: columnsOf(). at: where it was pasted, 0 for the study column. label(c): the column's name on the page.
// → { rows: [{ s, c }], named, unread: [column names or numbers that found no box], guessed }
export function matchTable(table, cols, { at = 0, raw = {}, label = c => c.label } = {}) {
  const wide = Math.max(...table.map(r => r.length)), J = Array.from({ length: wide }, (_, j) => j), groups = groupsOf(cols), list = cols.find(c => c.kind === 'list' && c.k === 'values');
  const known = h => { const w = words(h); return STUDY.test(w) || SAYS.some(([m, re]) => cols.some(c => c.m === m) && re.test(w)) || cols.some(c => words(label(c)) === w); };
  const head = table.length > 1 && table[0].some(known) && isHeader(table[0], J.map(j => ({ type: j || at ? 'number' : 'text' }))) ? table[0] : null, body = head ? table.slice(1) : table;
  const cells = j => body.map(r => r[j] ?? '').filter(x => x.trim()), most = (j, test) => { const x = cells(j); return x.length > 0 && x.filter(test).length * 2 > x.length; };
  const taken = new Map(), used = new Set(); let study = -1;   // taken: box → { j, whole }, used: pasted columns
  const put = (j, ks, whole) => { ks.forEach(k => taken.set(k, { j, whole })); used.add(j); };
  const whose = h => { const w = words(h); return WHOSE.find(([g, re]) => groups.has(g) && re.test(w))?.[0]; };
  if (list) {                                // every number of a row belongs to one box
    const first = !at && wide > 1 && !most(0, plain) ? 1 : 0; if (first) study = 0;
    return { rows: body.map(r => ({ s: study < 0 ? undefined : r[0] ?? '', c: { [list.k]: r.slice(first).filter(x => x.trim()).join(' ') } })), named: false, unread: [], guessed: false };
  }
  // Which column holds the studies.
  if (head) { study = J.find(j => STUDY.test(words(head[j])) && !most(j, x => readCell(x, groups.values().next().value, raw))) ?? -1; if (study < 0 && !most(0, plain) && !SAYS.some(([m, re]) => cols.some(c => c.m === m) && re.test(words(head[0])))) study = 0; }
  else if (!at && (!most(0, plain) || wide > cols.length) && !(wide <= cols.length && most(0, x => [...groups.values()].some(has => readCell(x, has, raw))))) study = 0;
  if (study >= 0) used.add(study);
  const open = cols.slice(head || study >= 0 ? (at && !head ? at - 1 : 0) : Math.max(0, at - 1)), free = c => !taken.has(c.k);
  // Whole results first: they say themselves which boxes they fill.
  for (const j of J) if (!used.has(j)) {
    const order = [...groups].sort((a, b) => (head ? (b[0] === whose(head[j])) - (a[0] === whose(head[j])) : 0));
    for (const [, has] of order) {
      const got = cells(j).map(x => readCell(x, has, raw)).filter(Boolean); if (got.length * 2 <= cells(j).length) continue;
      const ks = [...new Set(got.flatMap(Object.keys))]; if (ks.some(k => taken.has(k) || !open.some(c => c.k === k))) continue;
      put(j, ks, has); break;
    }
  }
  let named = false, guessed = false;
  if (head) {
    const says = new Map(); for (const j of J) if (!used.has(j)) { const w = words(head[j]), c = cols.find(c => words(label(c)) === w), m = c ? c.m : SAYS.find(([m, re]) => cols.some(c => c.m === m) && re.test(w))?.[0]; if (m) says.set(j, m); }
    // One group, but names for several: take the group with the most columns, and leave the others out.
    const left = j => words(head[j]).replace(SAYS.find(([m]) => m === says.get(j))[1], ' ').replace(REST, '').replace(/\s+/g, ' ').trim();
    if (groups.size === 1) {
      const whole = [...taken.values()][0]?.j, sets = new Map(); for (const j of says.keys()) sets.set(left(j), [...(sets.get(left(j)) || []), j]);
      const best = whole === undefined ? [...sets].sort((a, b) => b[1].length - a[1].length)[0]?.[0] : words(head[whole]).replace(/ medians? | means? | sd /g, ' ').replace(REST, '').replace(/\s+/g, ' ').trim();
      for (const [j, m] of [...says]) if ([...says].some(([i, x]) => x === m && i !== j && left(i) === best) && left(j) !== best) says.delete(j);
    }
    for (const [j, m] of says) { const g = whose(head[j]), c = g && cols.find(c => c.m === m && c.g === g && free(c)); if (c) put(j, [c.k]); }
    for (const [j, m] of says) if (!used.has(j)) { const c = cols.find(c => c.m === m && free(c)); if (c) put(j, [c.k]); }
    named = taken.size > 0; guessed = !named;
  }
  if (!named) for (const j of J) if (!used.has(j)) { const c = open.find(free); if (c) put(j, [c.k]); }
  const unread = J.filter(j => !used.has(j) && cells(j).length).map(j => (head?.[j] || '').trim() || `${j + 1}`);
  return { named, guessed, unread, rows: body.map(r => {
    const c = {}; for (const [k, { j, whole }] of taken) { const x = r[j] ?? ''; if (!whole) c[k] = x; }
    for (const j of new Set([...taken.values()].filter(x => x.whole).map(x => x.j))) { const has = [...taken.values()].find(x => x.j === j).whole, ks = [...taken].filter(([, x]) => x.j === j).map(([k]) => k), got = readCell(r[j], has, raw); for (const k of ks) c[k] = got?.[k] ?? ''; if (!got && (r[j] ?? '').trim()) c[has.med || has.est || has.mean || ks[0]] = r[j]; }   // not lost: it shows, with what is wrong
    return { s: study < 0 ? undefined : r[study] ?? '', c };
  }) };
}
// A number as sheets write it: “n = 40”, “30%”, “p < 0.001”.
export const tidy = (c, s) => { const x = String(s ?? '').trim(); return c.m === 'n' ? x.replace(/^n\s*=\s*/i, '') : c.kind === 'p' ? x.replace(/^p?\s*[=<≤]\s*/i, '') : c.kind === 'pct' || /%$/.test(c.label) ? x.replace(/\s*[%٪]$/, '') : x; };
export const isUnder = (c, s) => c.kind === 'p' && /^\s*p?\s*[<≤]/i.test(String(s ?? ''));
// “Group 2”, “intervention” or “favours control” in a pasted cell, for a column with a choice. A bare number is not enough.
export function choice(c, s, t = x => x) {
  const x = words(s); if (x.trim() === '') return ''; const hit = c.o.options.filter(([v, name]) => v && [name, t(name)].some(n => x.includes(words(n)))); return hit.length === 1 ? hit[0][0] : '';
}

// ---- example rows. The numbers of the medians, SMD, RoM and ratio tables are published; the others are samples.
const PHQ = ['McGrath et al., Statistical Methods in Medical Research 2020;29:2520-2537', 'https://doi.org/10.1177/0962280219889080'];
const STAY = ['Normand, Statistics in Medicine 1999;18:321-359', 'https://doi.org/10.1002/(SICI)1097-0258(19990215)18:3%3C321::AID-SIM28%3E3.0.CO;2-P'];
const GLP = ['Giugliano et al., Cardiovascular Diabetology 2021;20:189', 'https://doi.org/10.1186/s12933-021-01366-8'];
const phq = [['Persoons 2001', 0, 2, 5, 9, 27, 173], ['Henkel 2004', 0, 3, 5, 10, 25, 430], ['Grafe 2004', 0, 3, 7, 12, 27, 494], ['Azah 2005', 0, 3, 5, 8, 21, 180], ['Hahn 2006', 0, 5.5, 9, 14, 26, 211], ['Eack 2006', 1, 4, 9, 16.25, 24, 48]];
const stay = [['Edinburgh', 55, 47, 155, 75, 64, 156], ['Orpington-Mild', 27, 7, 31, 29, 4, 32], ['Orpington-Moderate', 64, 17, 75, 119, 29, 71], ['Orpington-Severe', 66, 20, 18, 137, 48, 18], ['Montreal-Home', 14, 8, 8, 18, 11, 13]];
const pickCols = (rows, ...at) => rows.map(r => at.map(i => r[i]));
export const EXAMPLES = {
  iqr: ['q1 med q3 n', pickCols(phq, 0, 2, 3, 4, 6), PHQ], range: ['min med max n', pickCols(phq, 0, 1, 3, 5, 6), PHQ], five: ['min q1 med q3 max n', phq, PHQ],
  smd: ['mean1 sd1 n1 mean2 sd2 n2', stay, STAY], rom: ['mean1 sd1 n1 mean2 sd2 n2', stay, STAY],
  ratio: ['est lower upper', [['ELIXA 2015', 1.02, 0.89, 1.17], ['LEADER 2016', 0.87, 0.78, 0.97], ['SUSTAIN-6 2016', 0.74, 0.58, 0.95], ['EXSCEL 2017', 0.91, 0.83, 1], ['REWIND 2019', 0.88, 0.79, 0.99]], GLP],
  se: ['se n', [[0.42, 30], [0.35, 52], [0.6, 18]]], ci: ['lower upper n', [[4.1, 6.3, 25], [3.8, 5.6, 40], [4.4, 7.4, 16]]],
  change: ['mean_base sd_base mean_final sd_final r', [[62, 9.5, 48, 11.2, ''], [58, 8.1, 47, 9.4, 0.6], [65, 10.3, 55, 12, '']]], corr: ['sd_base sd_final sd_change', [[9.5, 11.2, 10.4], [8.1, 9.4, 7.9], [10.3, 12, 9.1]]],
  pct: ['base pct pct_lower pct_upper', [[50, -20, -30, -10], [46, -15, '', ''], [55, -28, -36, -20]]], p_sd: ['md p n1 n2', [[1.2, 0.03, 20, 22], [0.8, 0.01, 45, 47], [1.5, 0.2, 15, 14]]],
  ci_sd: ['lower upper n1 n2', [[0.2, 2.6, 20, 22], [0.1, 1.5, 45, 47], [-0.8, 3.8, 15, 14]]], p_smd: ['p direction n1 n2', [[0.03, '1', 20, 22], [0.01, '1', 45, 47], [0.2, '-1', 15, 14]]],
  g: ['d n1 n2', [[0.62, 20, 22], [0.35, 45, 47], [0.81, 15, 14]]], absolute: ['est acr', [[0.4, 20], [0.4, 35], [0.75, 10]]], fisher: ['r n', [[0.5, 30], [0.32, 85], [-0.15, 54]]],
  hr: ['hr lower upper or oc', [[0.72, 0.55, 0.94, 90, 122], [0.81, 0.6, 1.09, 80, 95], [0.65, '', '', 34, 48]]],
  combine: ['mean_0 sd_0 n_0 mean_1 sd_1 n_1', [[5.1, 1.2, 18, 6.4, 1.9, 25], [4.8, 1.5, 30, 5.9, 1.7, 28], [5.5, 1.1, 22, 5.2, 1.4, 24]]], list: ['values', [['3 5 4 8 6 5 7'], ['4 6 5 9 7 3'], ['2 5 6 4 8 7 5 6']]],
  events: ['pct n', [[30, 40], [12.5, 64], [41.7, 120]]], diagnostic: ['sens spec n_dis n_nondis', [[85, 90, 100, 200], [78, 94, 50, 150], [91, 82, 78, 61]]],
};
export function exampleRows(id, t = s => s) {
  const [keys, rows, source] = EXAMPLES[id], ks = keys.split(' ');
  return { source, rows: rows.map((r, i) => ({ s: source ? r[0] : `${t('Study')} ${i + 1}`, c: Object.fromEntries(ks.map((k, j) => [k, String(r[j + (source ? 1 : 0)])])) })) };
}

const X = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';
const csvCell = v => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

// el: the element to fill. now: { card, raw, rows, settings, work(cells) } for the calculator that is open. rows is the saved list itself.
// work gives { state: 'ok' | 'need' | 'bad' | 'wait', bad: { box: message }, text, retry, notes, out }.
export function initMany({ t, esc, mark: abbr, copy, save, store, now, max = MAX }) {
  const T = (s, v) => esc(t(s, v)), undo = new Map();
  let el = null, x = null, cols = [], outs = [], state = [], typing = -1, before = null, said = '';
  const $ = s => el.querySelector(s), blank = () => ({ s: '', c: {} }), empty = r => !r.s.trim() && !cols.some(c => (r.c[c.k] ?? '').trim());
  const whole = () => { const l = x.rows; while (l.length < START || (l.length < max && !empty(l.at(-1)))) l.push(blank()); };
  const name = c => (c.legend ? `${t(c.legend, c.no ? { n: c.no } : undefined)}: ` : '') + t(c.label);
  const isEg = () => { const l = x.rows.filter(r => !empty(r)), key = r => [r.s, ...cols.map(c => r.c[c.k] || '')].join('\t'), eg = EXAMPLES[x.card.id] && exampleRows(x.card.id, t); return eg && l.length === eg.rows.length && l.every((r, i) => key(r) === key(eg.rows[i])) ? eg : null; };

  // ---- drawing
  function draw(host) {
    el = host; x = now(); cols = columnsOf(x.card, x.raw); outs = x.outs; whole(); const eg = example(cols), two = cols.some(c => c.legend);
    const top = []; for (const c of cols) { const l = c.legend ? t(c.legend, c.no ? { n: c.no } : undefined) : ''; if (top.at(-1)?.l === l) top.at(-1).n++; else top.push({ l, n: 1 }); }
    const over = two ? `<tr><td colspan="2"></td>${top.map(g => (g.l ? `<th scope="colgroup" colspan="${g.n}">${esc(g.l)}</th>` : `<td colspan="${g.n}"></td>`)).join('')}<th scope="colgroup" class="mr-r" colspan="${outs.length}">${T('Result')}</th><td colspan="2"></td></tr>` : '';
    el.innerHTML = abbr(`<p class="hint">${T('One row per study. Type the numbers, or copy the cells in Excel, click the first cell here and paste.')}${eg ? ` ${T('A cell can also hold a result as printed, such as {x}.', { x: '\u0001' }).replace('\u0001', `<bdi dir="ltr">${eg}</bdi>`)}` : ''}</p>
      <div class="table-wrap mr-wrap"><table class="grid mr-t"><thead>${over}<tr><th scope="col" class="mr-n"><span class="sr">${T('Row')}</span></th><th scope="col">${T('Study')}</th>${cols.map(c => `<th scope="col">${T(c.label)}</th>`).join('')}${outs.map(([, label, sign]) => `<th scope="col" class="mr-r">${sign ? `<bdi dir="ltr">${esc(label)}</bdi>` : T(label)}</th>`).join('')}<th><span class="sr">${T('Check')}</span></th><th><span class="sr">${T('Remove')}</span></th></tr></thead><tbody>${x.rows.map(rowHTML).join('')}</tbody></table></div>
      <div class="mr-foot"><p class="mr-count" role="status"></p><div class="tools"><button class="btn sm primary" type="button" data-mr="copy">${T('Copy results')}</button><button class="btn sm" type="button" data-mr="csv"><span>${T('Download CSV')}</span></button><label class="btn sm file"><span>${T('Upload CSV')}</span><input type="file" accept=".csv,.tsv,.txt,text/csv" data-mr-file></label></div></div>
      <p class="hint mr-src" hidden></p><div class="mr-said" role="status">${said}</div><div class="mr-notes"></div>`);
    el.oninput = onInput; el.onchange = onChange; el.onkeydown = onKey; el.onclick = onClick; el.onpaste = onPaste;
    el.removeEventListener('focusin', onFocus); el.addEventListener('focusin', onFocus);
    update();
  }
  function rowHTML(r, i) {
    const label = c => esc(t('{col}, row {n}', { col: c ? name(c) : t('Study'), n: i + 1 }));
    const cell = c => { const v = r.c[c.k] || ''; return c.kind === 'select' ? `<td><select data-i="${i}" data-c="${c.k}" aria-label="${label(c)}">${c.o.options.map(([val, text]) => `<option value="${val}"${v === val ? ' selected' : ''}>${val ? T(text) : '–'}</option>`).join('')}</select></td>`
      : `<td${c.k === 'values' ? ' class="mr-l"' : ''}><input type="text" dir="ltr" data-i="${i}" data-c="${c.k}" aria-label="${label(c)}"${c.def ? ` placeholder="${esc(c.def)}"` : ''} autocomplete="off" spellcheck="false" value="${esc(v)}"></td>`; };
    return `<tr data-row="${i}"><th scope="row" class="mr-n">${i + 1}</th><td class="t"><input type="text" dir="auto" data-i="${i}" data-c="" aria-label="${label()}" autocomplete="off" spellcheck="false" value="${esc(r.s)}"></td>${cols.map(cell).join('')}${outs.map(([k]) => `<td class="mr-r" data-o="${k}" dir="ltr"></td>`).join('')}<td class="mr-s"></td><td class="x"><button type="button" data-mr="del" data-i="${i}" aria-label="${T('Remove row {n}', { n: i + 1 })}">${X}</button></td></tr>`;
  }
  // Works out a row, or all of them, and shows what came of it.
  function update(only) {
    x = now(); state.length = x.rows.length; let under = false;
    x.rows.forEach((r, i) => {
      if (only === undefined || only === i || !state[i] || state[i].state === 'wait') state[i] = empty(r) ? { state: 'empty' } : x.work(Object.fromEntries(cols.map(c => [c.k, tidy(c, r.c[c.k]) || c.def || ''])));
      const tr = el.querySelector(`tr[data-row="${i}"]`), w = state[i], quiet = i === typing && w.state === 'bad';
      if (cols.some(c => isUnder(c, r.c[c.k])) && w.state === 'ok') under = true;
      for (const [k, , , fmt] of outs) { const td = tr.querySelector(`[data-o="${k}"]`), s = w.state === 'ok' && w.out[k] !== null && w.out[k] !== undefined ? (fmt ? fmt(w.out[k], w.out, t) : w.out[k]) : w.state === 'wait' ? '…' : ''; if (td.textContent !== s) td.textContent = s; }
      for (const c of cols) { const b = tr.querySelector(`[data-c="${c.k}"]`), bad = !quiet && w.state === 'bad' && w.bad?.[c.k]; if (bad) b.setAttribute('aria-invalid', 'true'); else b.removeAttribute('aria-invalid'); b.title = bad ? strip(bad) : ''; }
    });
    // Notes that are true of every row are said once; the others name their rows.
    const ok = state.filter(w => w.state === 'ok'), by = new Map(), add = (kind, text, i, minor) => { const k = `${kind}|${text}`; if (!by.has(k)) by.set(k, { kind, text, minor, rows: [] }); const l = by.get(k).rows; if (l.at(-1) !== i) l.push(i); }, mark = new Map(), retry = state.some(w => w.retry);
    state.forEach((w, i) => {
      if (w.state === 'need') add('info', T('Some numbers are still missing.'), i);
      if (w.state === 'bad' && i !== typing) { mark.set(i, 'fix'); if (w.text) add('err', w.text, i); for (const c of cols) if (w.bad?.[c.k]) add('err', `<b>${esc(name(c))}.</b> ${w.bad[c.k]}`, i); }
      if (w.state === 'ok') for (const n of w.notes) add(n.kind, n.text, i, n.minor);
    });
    const all = [], some = []; for (const n of by.values()) { const every = n.kind !== 'err' && n.rows.length === ok.length && n.rows.every(i => state[i].state === 'ok'); if (every && (ok.length > 1 || n.kind === 'info')) all.push(n); else if (!n.minor) { some.push(n); if (n.kind === 'warn') for (const i of n.rows) if (!mark.has(i)) mark.set(i, 'check'); } }
    x.rows.forEach((r, i) => { const td = el.querySelector(`tr[data-row="${i}"] .mr-s`), m = mark.get(i) || '', html = m ? `<button type="button" class="mr-${m}" data-mr="why">${T(m === 'fix' ? 'Fix' : 'Check')}</button>` : ''; if (td.dataset.m !== m) { td.dataset.m = m; td.innerHTML = html; } });
    const go = l => l.slice(0, 25).map(i => `<button type="button" class="linkish" data-mr="go" data-i="${i}">${i + 1}</button>`).join(', ') + (l.length > 25 ? ' …' : '');
    const line = n => `<p class="cv-note ${n.kind === 'info' ? 'info' : 'warn'}${n.kind === 'err' ? ' mr-err' : ''}">${n.rows ? `<span class="mr-rows">${T(n.rows.length > 1 ? 'Rows {list}' : 'Row {n}', { list: '\u0001', n: '\u0001' }).replace('\u0001', go(n.rows))}:</span> ` : ''}${n.text}</p>`, rank = { err: 0, warn: 1, info: 2 };
    const busy = state.some(w => w.state === 'wait'), filled = state.filter(w => w.state !== 'empty').length, need = x.need && !ok.length ? `<p class="cv-note warn">${T(x.need)}</p>` : '';
    const html = need + (retry ? `<button class="btn sm" type="button" data-act="retry">${T('Try again')}</button>` : '') + some.sort((a, b) => rank[a.kind] - rank[b.kind]).map(line).join('') + [...(under ? [{ kind: 'info', text: T('A p value typed as “< 0.001” is used as 0.001, which errs on the cautious side.') }] : []), ...all.map(({ kind, text }) => ({ kind, text })).sort((a, b) => rank[a.kind] - rank[b.kind]), ...x.about.map(text => ({ kind: 'info', text: T(text) }))].map(n => (ok.length ? line(n) : '')).join('');
    const named = abbr(html); if ($('.mr-notes').innerHTML !== named) $('.mr-notes').innerHTML = named;
    const count = busy ? `${t(x.starting ? 'Working in R… The first time takes up to a minute.' : 'Working in R…')} ` : ''; $('.mr-count').textContent = filled ? count + t('{n} of {m} converted', { n: ok.length, m: filled }) : '';
    for (const b of ['copy', 'csv']) $(`[data-mr="${b}"]`).disabled = !ok.length || busy;
    const eg = isEg(), src = $('.mr-src'); src.hidden = !eg; if (eg) src.innerHTML = eg.source ? T('Example numbers from {source}', { source: '\u0001' }).replace('\u0001', `<a href="${esc(eg.source[1])}" target="_blank" rel="noopener"><bdi>${esc(eg.source[0])}</bdi></a>`) : T('The numbers here are samples, not from a study.');
  }
  const strip = html => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent; };

  // ---- changing the table
  const steps = () => { const k = x.card.id; if (!undo.has(k)) undo.set(k, []); return undo.get(k); }, snap = () => structuredClone(x.rows);
  const keep = s => { const l = steps(); l.push(s || snap()); if (l.length > 40) l.shift(); tools(); };
  const tools = () => { const b = el?.closest('.cv-card')?.querySelector('[data-mr="undo"]'); if (b) b.disabled = !steps().length; };
  const set = l => { x.rows.splice(0, x.rows.length, ...l.slice(0, max)); };
  const redraw = (i, c) => { typing = -1; store(); draw(el); tools(); if (i !== undefined) at(i, c)?.focus(); };
  const at = (i, c) => $(`[data-i="${i}"][data-c="${CSS.escape(c)}"]`);
  function fill(table, i0, c0) {
    x = now(); const from = c0 ? cols.findIndex(c => c.k === c0) + 1 : 0, m = matchTable(table, cols, { at: from, raw: x.raw, label: c => name(c) });
    keep(); const eg = isEg(); if (eg && !i0) set([]);          // your rows take the example's place
    m.rows.forEach((r, j) => { const i = i0 + j; if (i >= max) return; while (x.rows.length <= i) x.rows.push(blank()); if (r.s !== undefined) x.rows[i].s = r.s; for (const c of cols) if (c.k in r.c) x.rows[i].c[c.k] = c.kind === 'select' ? choice(c, r.c[c.k], t) : r.c[c.k]; });
    const n = Math.min(m.rows.length, max - i0), over = m.rows.length > n;
    said = [n === 1 ? t(m.named ? 'Filled 1 row, matched by column names' : 'Filled 1 row') : t(m.named ? 'Filled {n} rows, matched by column names' : 'Filled {n} rows', { n })].map(s => `<p class="cv-note info">${esc(s)}</p>`).join('')
      + (m.guessed ? `<p class="cv-note warn">${T('The column names were not recognised, so the columns were read in order. Check them.')}</p>` : '') + (m.unread.length ? `<p class="cv-note warn">${T('Columns left out, because no box here fits them: {list}', { list: m.unread.join(' · ') })}</p>` : '') + (over ? `<p class="cv-note warn">${T('The table holds {n} rows. The rest were left out.', { n: max })}</p>` : '');
    redraw(i0, c0);
  }
  // A result typed into one cell, such as 4 (2–6), goes to the boxes it belongs in.
  function spread(i, k) {
    const c = cols.find(c => c.k === k), has = c && groupsOf(cols).get(c.g), got = has && readCell(x.rows[i].c[k], has, x.raw); if (!got) return false;
    if (!(k in got)) x.rows[i].c[k] = ''; Object.assign(x.rows[i].c, got); for (const q in got) { const b = at(i, q); if (b) b.value = got[q]; } if (!(k in got)) at(i, k).value = ''; return true;
  }
  const say = s => { said = s; const b = $('.mr-said'); if (b) b.innerHTML = abbr(s); };
  function onFocus(e) { if (e.target.dataset.i !== undefined && 'c' in e.target.dataset) before = snap(); }
  function onInput(e) {
    const { i, c } = e.target.dataset; if (c === undefined || i === undefined) return; const r = x.rows[+i]; if (c) r.c[c] = e.target.value; else r.s = e.target.value;
    const n = x.rows.length; whole(); if (x.rows.length > n) $('tbody').insertAdjacentHTML('beforeend', x.rows.slice(n).map((r, j) => rowHTML(r, n + j)).join(''));
    typing = e.target.tagName === 'SELECT' ? -1 : +i; if (said) say(''); store(); update(+i);
  }
  function onChange(e) {
    if ('mrFile' in e.target.dataset) { const f = e.target.files[0]; if (f) f.text().then(s => { const table = parseTable(s.replace(/^\ufeff/, '')); if (table.length) { const i = x.rows.findIndex(empty); fill(table, isEg() || i < 0 || !x.rows.slice(i).every(empty) ? 0 : i, ''); } else say(`<p class="cv-note warn">${T('That file looks empty')}</p>`); }); e.target.value = ''; return; }
    const { i, c } = e.target.dataset; if (c === undefined || i === undefined) return;
    if (c) x.rows[+i].c[c] = e.target.value; else x.rows[+i].s = e.target.value;
    if (before) keep(before); if (c) spread(+i, c); before = snap(); typing = -1; store(); update(+i);
  }
  function onKey(e) {
    const { i, c } = e.target.dataset; if (c === undefined || i === undefined || e.isComposing) return;
    const by = e.key === 'Enter' ? (e.shiftKey ? -1 : 1) : e.target.tagName === 'SELECT' ? 0 : e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (by) { const b = at(+i + by, c); if (b) { e.preventDefault(); b.focus(); b.select?.(); } }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && steps().length) { e.preventDefault(); back(); }
  }
  function onPaste(e) {
    const { i, c } = e.target.dataset, text = e.clipboardData?.getData('text/plain') || ''; if (c === undefined || i === undefined || !/[\t\n]/.test(text.trim())) return;
    e.preventDefault(); const table = parseTable(text); if (table.length) fill(table, +i, c);
  }
  function onClick(e) {
    const b = e.target.closest('[data-mr]'); if (!b) return; const what = b.dataset.mr, i = +b.dataset.i;
    if (what === 'del') { keep(); x.rows.splice(i, 1); say(''); redraw(Math.min(i, x.rows.length - 1), ''); }
    if (what === 'go') { const bad = cols.find(c => state[i].bad?.[c.k]) || (state[i].state === 'need' && cols.find(c => !(x.rows[i].c[c.k] || c.def))); at(i, bad ? bad.k : '').focus(); }
    if (what === 'why') $('.mr-notes').scrollIntoView({ block: 'nearest' });
    if (what === 'copy') copy(lines(false).map(l => l.join('\t')).join('\n'));
    if (what === 'csv') save(`pooled-convert-${x.card.id}.csv`, `\ufeff${lines(true).map(l => l.map(csvCell).join(',')).join('\n')}\n`, 'text/csv');
  }
  // The results as rows, in the order of the table: an unfinished row stays empty, so they line up with the sheet they came from.
  function lines(full) {
    const end = x.rows.findLastIndex(r => !empty(r)) + 1, rows = x.rows.slice(0, end), named = full || rows.some(r => r.s.trim()), one = s => String(s ?? '').replace(/[\t\n\r]+/g, ' ');
    const res = full ? outs.map(o => [o[0], o[2] ? o[1] : t(o[1])]) : x.copy.map(k => [k, (([, l, sign]) => (sign ? l : t(l)))(outs.find(o => o[0] === k) || [k, cols.find(c => c.k === k)?.label || k])]);
    const used = full ? x.settings.map(([k, label, , o]) => [t(label), (([, text, tr]) => (tr ? t(text) : text))(o.options.find(p => p[0] === x.raw[k]) || ['', ''])]) : [];
    return [[...(named ? [t('Study')] : []), ...(full ? cols.map(name) : []), ...res.map(r => r[1]), ...used.map(u => u[0]), ...(full ? [t('Check')] : [])],
      ...rows.map((r, i) => { const w = state[i], ok = w.state === 'ok'; return [...(named ? [one(r.s)] : []), ...(full ? cols.map(c => one(c.kind === 'select' ? t(c.o.options.find(o => o[0] === r.c[c.k])?.[1] && r.c[c.k] ? c.o.options.find(o => o[0] === r.c[c.k])[1] : '') : r.c[c.k] || c.def || '')) : []), ...res.map(([k]) => (ok ? one(w.out[k]) : '')), ...used.map(u => u[1]), ...(full ? [ok ? w.notes.filter(n => n.kind === 'warn').map(n => strip(n.text)).join(' ') : strip([w.text, ...cols.map(c => w.bad?.[c.k] && `${esc(name(c))}: ${w.bad[c.k]}`)].filter(Boolean).join(' '))] : [])]; })];
  }
  const back = () => { x = now(); const s = steps().pop(); if (!s) return; set(s); before = null; say(''); redraw(); };
  return {
    draw, update: () => update(), tools, back,
    example() { x = now(); keep(); set(exampleRows(x.card.id, t).rows); say(''); }, clear() { x = now(); keep(); set([]); say(''); }, quiet() { said = ''; },
  };
}
