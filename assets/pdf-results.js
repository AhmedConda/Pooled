// What the tables of a paper say: which columns are the groups of the study, how many people each has, and for every row the
// result of each group in the shape the extraction table keeps. Numbers are read by paper.js, with the words of the row, the
// headings and the notes in front of them. When the paper does not say what a number is, the result asks; it never guesses.
//
// readResults(tables, answers) → { arms: [{ name, n }], tables: [{ …table, results }] }
//   result: { table, row, name, time, kind: 'mean' | 'event' | null, arms: [{ arm, n, nFrom, text, box, page, cell, ask, no }] }
//     answers: { [table]: { par: 'sd', … } }, what someone said when asked: one answer serves the whole table
//     with(n): the same, for another number of people
//     cell: { mean, sd, n } or { event, n }, ready for the table · ask: what paper.js needs to know first · no: why it cannot be used
import { readPaper, toCell } from './paper.js';
import { asPrinted } from './printed.js';
import { brackets } from './pdf-table.js';

const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim();
// Two spellings of one group: "Control group" and "Control", "trastu zumab" and "trastuzumab".
export const armKey = s => { const x = norm(s), y = x.replace(/\b(?:the|group|arm|groups|patients|participants)\b/g, ' ').replace(/\s+/g, ''); return y || x.replace(/ /g, ''); };
export const norm = s => tidy(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();

// ---- the words of a heading
const P = /^(?:unadjusted |adjusted )?(?:p|sig(?:nificance)?)(?:[\s–-]*values?)?\s*[*†‡§a-e]?$|^p\s*(?:for|\(|between|[<=])|\bp[\s–-]?values?\b|[χx]\s?2|chi[\s-]?squared?|^[tfzu]$|statistics?\b|^df$/i;
const DIFF = /difference|\beffect\b|\bcohen|\bhedges|\bSMD\b|\bMD\b|\b(?:odds|risk|rate|hazard) ratio|\b(?:OR|RR|HR|aOR|aHR|aRR)\b|\bversus\b|\bvs\.?(?!\p{L})|interaction|coefficient|^β$|\bregression|time\s*[*×x]\s*group|between[\s-]group/iu;
const ALL = /^(?:total|all|overall|entire|whole|combined|both groups?)(?:\s|$|[(,])/i;
const SIZE = /[([]?\s*\bn\s*[=:]\s*(\d{1,3}(?:[, ]\d{3})+|\d+)\s*[)\]]?|\((\d{2,})\)$/i;
const STAT = [
  ['median', /\bmedians?\b|\bmdn\b|\bmedyan\b/i], ['mean', /\bmeans?\b|\baverage\b|\bortalama\b/i], ['iqr', /\bIQRs?\b|inter[\s-]?quartile|\bquartiles?\b|\b(?:1st|first|lower)\b.{0,24}\b(?:3rd|third|upper)\b.{0,12}quartile|\bQ1\b.*\bQ3\b|25th.*75th/i], ['range', /(?<!quartiles?[\s-]*)\branges?\b|\bmin(?:imum)?\b.*\bmax/i],
  ['sd', /\bs\.?d\.?\b|standard deviations?|\bSS\b/i], ['se', /\bs\.?e\.?m?\.?\b(?!\s*\p{L})|standard errors?/iu], ['ci', /\bC\.?I\.?\b|confidence interval/i],
  ['count', /(?<![\p{L}\d])n(?:o\.?)?\s*[(,/]?\s*\(?\s*%|\bno\.? \(%\)|\bnumber \(%\)|events?\b|\bn\s*\/\s*N\b/iu], ['pct', /%|\bpercent(?:age)?\b/i], ['n', /^\(?\s*n\s*\)?$|^(?:no\.?|number|total|N)$/i],
];
export const statsIn = s => STAT.filter(([, re]) => re.test(s)).map(([k]) => k);
const TIME = /\b(?:baseline|pre[\s-]?(?:treatment|intervention|test|operati\w+|op)?|post[\s-]?(?:treatment|intervention|test|operati\w+|op)?|before|after|follow[\s-]?up|final|end ?point|endline|discharge|admission|change(?: from baseline)?|T\d|(?:\d+(?:st|nd|rd|th)?|one|two|three|four|six|eight|twelve)[\s–-]*(?:h|hrs?|hours?|min(?:utes)?|days?|wks?|weeks?|months?|mo|years?|yrs?)|(?:day|week|month|year|hour|visit)\s*\d+)\b/i;
const onlyTime = s => { const x = tidy(s); return !!x && TIME.test(x) && x.replace(new RegExp(TIME.source, 'gi'), '').replace(/\b(?:at|to|from|of|the|and|in|on|period|time|point|visit|scores?|assessment|measurement|value|month|week|day|intervention|treatment|surgery|\d+)\b|[\s(),.:;–\-/\d]/gi, '') === ''; };
// What is left of a heading once the statistics, sizes and marks are taken away.
const bare = s => tidy(s.replace(new RegExp(SIZE.source, 'gi'), ' ').replace(/\(?\s*(?:means?|medians?)?\s*(?:[(±,/]|\+\/?[-−])?\s*(?:\b(?:SD|SE|SEM|IQR|range|95% ?CI)\b)\s*\)?/gi, ' ').replace(/(?<![\p{L}\d])(?:n(?:o\.?)?\s*[(,/]?\s*\(?\s*%\s*\)?|n|means?|medians?|sd|se|%|values?|events?|total|no\.|number|mean ±|frequency)(?![\p{L}\d])/giu, ' ').replace(/[*†‡§¶#]|\(\s*[,;±/]*\s*\)|^[\s,;:±/–-]+|[\s,;:±/–(-]+$/g, ' '));

export function readColumn(head) {
  const parts = head.map(tidy).filter((x, i, l) => x && x !== l[i - 1]), all = parts.join(' '), out = { all, arm: '', time: '', n: '', stats: [], kind: 'group' };
  if (!parts.length) return { ...out, kind: 'none' };
  const last = parts.at(-1); if (P.test(last) || P.test(all)) out.kind = 'p'; else if (parts.some(x => DIFF.test(x))) out.kind = 'diff'; else if (parts.some(x => ALL.test(x) && !/^total$/i.test(x)) || /^total\b.*\bn\s*=/i.test(all)) out.kind = 'all';
  const names = [];
  for (const x of parts) {
    const n = SIZE.exec(x); if (n) out.n = (n[1] || n[2]).replace(/[, ]/g, ''); out.stats.push(...statsIn(x.replace(SIZE, ' '))); const y = bare(x);
    if (!y || /^[\d\s.,%()–-]+$/.test(y)) continue; if (onlyTime(y)) out.time = tidy(`${out.time} ${y}`); else names.push(y);
  }
  out.arm = tidy(names.join(' ').replace(/(\p{Ll})[-‐] (?=\p{Ll})/gu, '$1')); out.stats = [...new Set(out.stats)]; if (out.kind === 'group' && !out.arm) out.kind = 'none'; return out;
}

// ---- the words in front of a number
// "Age (years), mean (SD)": the name without its statistic.
export function nameOf(label) {
  return tidy(label.replace(/^(?:LS|least[ -]squares?)\s+(?=means?\b)/i, '').replace(/[,;]?\s*[([]?\s*95\s?%\s?CIs?\s*[)\]]?\s*$/i, '').replace(/[,;:–-]?\s*[([]?\s*(?:means?|medians?)\s*(?:[(±,/;]|\+\/?[-−]|\[)?\s*(?:(?:\d+% ?)?(?:SD|SE|SEM|IQR|CI|range|standard deviation|interquartile range|min(?:imum)?\s*[–-]\s*max(?:imum)?)[)\]]?)?\s*[)\]]?/gi, ' ').replace(/[,;:–-]?\s*[([]?\s*(?<![\p{L}\d])n(?:o\.?|umber)?\s*[(,/]?\s*\(?\s*%\s*\)?\s*[)\]]?/giu, ' ').replace(/[,;]\s*(?:SD|IQR|%|n)\s*$/i, '').replace(/\(\s*[,;]?\s*\)|[*†‡§¶#]+/g, ' ')).replace(/^[\s,;:]+|[\s,;:]+$/g, '');
}
const HINT = l => (l.includes('median') ? `median${l.includes('iqr') ? ' (IQR)' : l.includes('range') ? ' (range)' : ''}` : l.includes('mean') || l.includes('sd') || l.includes('se') ? `mean${l.includes('sd') ? ' (SD)' : l.includes('se') ? ' (SE)' : l.includes('ci') ? ' (95% CI)' : ''}` : '');
// "Data are mean ± SD or n (%)": what the notes say of numbers written this way.
function fromNotes(text, shape) {
  const s = statsIn(text); if (shape === '±') return s.includes('sd') && !s.includes('se') ? ['mean', 'sd'] : s.includes('se') && !s.includes('sd') ? ['mean', 'se'] : [];
  const both = s.includes('median') && s.includes('mean');
  if (shape === '[]' || shape === '(–)') return s.includes('median') && (s.includes('iqr') !== s.includes('range')) ? ['median', s.includes('iqr') ? 'iqr' : 'range'] : [];
  if (shape === '()') return !both && s.includes('mean') && s.includes('sd') && !s.includes('count') && !s.includes('pct') ? ['mean', 'sd'] : s.includes('count') && !s.includes('mean') && !s.includes('median') ? ['count'] : [];
  return [];
}
// What the paper says in its text about all its numbers: "Data are presented as mean ± SD or median (IQR)". It counts only when it leaves one reading.
function fromText(said, shape, text) {
  if (!said) return []; const s = statsIn(said), sd = s.includes('mean') && s.includes('sd') && !s.includes('se') && !/\bSEM?\b/.test(said);
  if (shape === '±') return sd ? ['mean', 'sd'] : [];
  if (shape === '(–)') return s.includes('median') && s.includes('iqr') !== s.includes('range') && !/\bmeans?\b[^.;]{0,40}(?:\bCIs?\b|confidence)/i.test(said) ? ['median', s.includes('iqr') ? 'iqr' : 'range'] : [];
  if (shape === '()') return sd && /^[−–-]?\d+[.·]\d/.test(text) && !/[([]\s*0?[.·]\d{3,}\s*[)\]]$/.test(text) ? ['mean', 'sd'] : [];   // a number of people has no decimals; "4.51 (.000)" is a test and its p value
  return [];
}
const shapeOf = s => (/±|\+\/?[-−]/.test(s) ? '±' : /[([]\s*[−-]?[\d.]+\s*(?:[–−,;-]|to)\s*[−-]?[\d.]+/.test(s) ? '(–)' : /\(\s*[\d.<]+\s*%\s*\)/.test(s) ? '(%)' : /\(\s*[\d.]+\s*\)/.test(s) ? '()' : /^\s*\d+\s*\/\s*\d+/.test(s) ? '/' : /%/.test(s) ? '%' : '1');
const plain = s => tidy(s).replace(/[*†‡§¶#]+/g, '').replace(/([\d)%\]])\s?[a-e](?:,\s?[a-e])*$/, '$1').trim();

// The result of one group: the pieces that stand in its columns, read together. answers: what someone chose when asked.
export function readArm(pieces, { stats, notes, n, share: sure, said = '' }, answers = {}) {
  const get = k => pieces.find(p => p.col.stats.length === 1 && p.col.stats[0] === k && /\d/.test(p.text))?.text, num = s => (s && /^[−–-]?[\d.,·]+$/.test(plain(s)) ? plain(s).replace(/[−–]/, '-').replace('·', '.') : null);
  const size = num(get('n')) || n || '';
  if (num(get('mean')) && num(get('sd'))) return { kind: 'mean', r: { state: 'ok', type: 'meansd', v: { mean: num(get('mean')), sd: num(get('sd')), n: size || null } } };
  if (num(get('mean')) && num(get('se'))) return { kind: 'mean', r: { state: 'ok', type: 'meanse', v: { mean: num(get('mean')), se: num(get('se')), n: size || null } } };
  const main = pieces.filter(p => !(p.col.stats.length === 1 && p.col.stats[0] === 'n' && pieces.length > 1)), text = plain(main.map(p => p.text).join(' ')), shape = shapeOf(text);
  if (brackets(text) || /(?:[(±–−-]|\bto)$/.test(text)) return { kind: 'mean', r: { state: 'no', code: 'cut' } };   // a part of it is missing, so what is left may say something else
  if (/^[−–-]?[\d.·]+\s*[([]\s*[.·]\d{3}\s*[)\]]$/.test(text)) return { kind: 'mean', r: { state: 'no', code: 'effect' } };   // "98.904 (.000)"
  const col = pieces.flatMap(p => p.col.stats), own = sure ? ['count'] : stats.length ? stats : col.length ? col : [], told = own.some(k => k !== 'n' && k !== 'pct') || (own.includes('pct') && shape !== '±') ? null : fromNotes(notes, shape), text2 = told && !told.length && !statsIn(notes).some(k => k === 'sd' || k === 'se' || k === 'iqr') ? fromText(said, shape, text) : [], used = told ? [...own, ...told, ...text2] : own;
  const lone = used.includes('mean') && used.includes('sd') && /^([−–-]?[\d.·]+\s*[([]\s*[\d.·]+\s*[)\]])\s*[,;]\s*[−–-]?[\d.·]+\s*(?:[–−-]|to)\s*[−–-]?[\d.·]+$/.exec(text); if (lone) return readArm([{ ...main[0], text: lone[1] }], { stats: used.filter(k => k !== 'range'), notes, n: size, said }, answers);   // "26.5 (5.5), 17.9–42.6": mean (SD), range
  const share = (used.includes('count') || used.includes('pct')) && !used.includes('mean') && !used.includes('median') && shape !== '±' && shape !== '(–)', event = share || shape === '(%)' || shape === '/' || (shape === '%' && !used.includes('mean') && !used.includes('median'));
  if (event && /^\d+$/.test(text)) return used.includes('count') || (used.includes('n') && size) ? { kind: 'event', r: { state: 'ok', type: 'event', v: { events: text, n: size || null } }, bare: true } : used.includes('pct') ? { kind: 'event', r: { state: 'ok', type: 'pct', v: { pct: text } } } : { kind: 'event', r: { state: 'no', code: 'none' } };
  if (event && /^\d+\.\d+$/.test(text)) return { kind: 'event', r: { state: 'ok', type: 'pct', v: { pct: text } } };
  if (!event && /^\d+$/.test(text) && !used.length && +n >= +text) {
    if (answers.count === 'people') return { kind: 'event', r: { state: 'ok', type: 'event', v: { events: text, n: size || null } } };
    if (!answers.count) return { kind: 'event', r: { state: 'ask', id: 'count', options: ['people', 'other'], vars: { x: text } } };
  }
  const hint = event ? (shape === '()' ? 'n (%)' : '') : HINT(used), r = readPaper(hint && !new RegExp(`\\b${hint.split(' ')[0]}\\b`, 'i').test(text) ? `${hint} ${text}` : text, { answers, want: event ? 'event' : used.length ? 'mean' : undefined });
  if (r.state === 'ask' && r.id === 'iv' && /^[([]/.test(text)) return { kind: 'mean', r: { state: 'no', code: 'centre' } };   // a range with no mean or median beside it
  return { kind: event ? 'event' : r.state === 'ok' && ['event', 'count', 'pct'].includes(r.type) ? 'event' : 'mean', r, ...(text2.length ? { how: [['The paper’s text says: “{x}”', { x: said }]] } : {}) };
}
// "25 (86.2)" of 29 people: 25 of 29 is 86.2%, so it is a number of people and its percentage.
export function isShare(text, n) {
  const m = /^(\d+)\s*\(\s*(\d+(?:\.(\d+))?)\s*%?\s*\)$/.exec(plain(text)); if (!m || !(+n > 0) || +m[1] > +n) return false;
  return Math.abs(100 * m[1] / n - m[2]) <= .5 * 10 ** -(m[3]?.length || 0) + 1e-9;
}
const finish = ({ kind, r, how }, n) => {
  if (r.state === 'ask') return { kind, ask: r }; if (r.state !== 'ok') return { kind, no: r.code };
  const x = r.type === 'event' && r.v.n === null ? (n ? { cell: { event: r.v.events, n }, how: [], notes: [], by: '' } : { needs: 'n' }) : toCell(r, kind, n), y = asPrinted(r, kind, n), keep = y.cell?.raw ? { keep: { cell: y.cell, how: how || [], by: '', notes: y.notes } } : {};
  if (y.code && x.needs) return { kind, no: y.code }; return x.cell ? { kind, cell: x.cell, how: [...(how || []), ...x.how], by: x.by, notes: x.notes, ...keep } : x.needs ? { kind, needs: 'n', about: x.about, r, ...keep } : { kind, no: x.code };
};

// ---- a table
// A row that compares the groups ("LS mean difference", "Odds ratio", "Difference versus placebo"). Its number belongs to no group,
// also when it is printed in the column of one. "Difference from baseline" is a result of each group.
const RATIO = /^(?:t|F|z|χ\s?[2²]?)\s*[([]\s*p\s*[)\]]|\b(?:odds|risk|rate|hazard|relative) (?:ratio|risk)s?\b|\bversus\b|\bvs\.?(?!\p{L})|between[\s-]?(?:the )?(?:group|arm|treatment)|(?:non[\s-]?inferiority|superiority)\b|treatment (?:effect|difference)|(?:LS|least[ -]squares?)\s+(?:means?\s+)?difference/iu;
const SHORT = /\b(?:a?OR|a?HR|a?RR|SMD|MD)\s*[([,]\s*95/;
const compares = (label, groups, of) => ((RATIO.test(label) || SHORT.test(label)) && !/from (?:baseline|pre)/i.test(label)) || (groups < 2 && of > 1 && DIFF.test(label));
const STATROW = /^(?:(?:LS|least[ -]squares?|adjusted|means?|medians?|ranges?|IQRs?|SDs?|SEM?|min(?:imum)?|max(?:imum)?|interquartile|standard deviation|95% ?CI|n|%)(?![\p{L}\d])[\s,;/±()–\-%]*)+$/iu;
function resultsOf(t, i, sizes, answers, text) {
  const cols = t.cols.map(c => readColumn(c.head)), group = cols.filter(c => c.kind === 'group' || c.kind === 'all'), notes = `${t.title} ${t.notes} ${t.corner}`, out = [];
  // Columns that are all statistics, with no name of a group: one group, or a list that is not about groups.
  const names = [...new Set(group.map(c => armKey(c.arm)))].filter(Boolean); if (names.length < 2) return [];
  // A table of numbers of people: "24 (12.0)" of 200. A bare 0 in it is a number of people too.
  const inRow = row => row.cells.filter((c, j) => c && /\d/.test(c.text) && (cols[j].kind === 'group' || cols[j].kind === 'all')), people = t.rows.flatMap(row => row.cells.flatMap((c, j) => (c && cols[j].kind === 'group' && /[([]/.test(c.text) ? [isShare(c.text, cols[j].n || sizes.get(armKey(cols[j].arm))?.n)] : [])));
  const said = statsIn(t.corner), counted = (people.length > 0 && people.filter(Boolean).length > people.length / 2) || (said.includes('count') && !said.includes('mean') && !said.includes('median'));
  const of = new Set(cols.filter(c => c.kind === 'group').map(c => armKey(c.arm))).size; let topic = '';   // topic: the last section that is not a time
  let under = '', part = '';   // under: the last row with a name, for the "Mean (SD)", "Range" and "Week 12" rows below it
  t.rows.forEach((row, k) => {
    if (row.section !== part) { part = row.section; under = ''; if (!onlyTime(part)) topic = part; }
    const onlyStat = STATROW.test(tidy(row.label)); if (!onlyStat && !onlyTime(row.label)) under = inRow(row).length ? '' : row.label;
    const stats = statsIn(`${row.label}`).length ? statsIn(row.label) : statsIn(row.section), own = nameOf(row.label), when = onlyTime(own), isTime = when || onlyStat || !own, late = isTime && !under && onlyTime(row.section), above = under || (late ? topic : row.section), base = isTime && above ? above : row.label;
    const byTime = new Map();
    row.cells.forEach((c, j) => { const col = cols[j]; if (!c || !(col.kind === 'group' || col.kind === 'all') || !/\d/.test(c.text)) return; const m = byTime.get(col.time) || byTime.set(col.time, new Map()).get(col.time), key = armKey(col.arm); (m.get(key) || m.set(key, []).get(key)).push({ text: c.text, box: c.box, col }); });
    for (const [time, arms] of byTime) {
      const sizeOf = (key, pieces) => pieces.find(p => p.col.n)?.col.n || sizes.get(key)?.n || '';
      const shares = [...arms].map(([key, pieces]) => [pieces.map(p => p.text).join(' '), sizeOf(key, pieces)]).filter(([x]) => /[([]/.test(x)), zero = counted && !shares.length && !stats.length && [...arms.values()].every(l => /^\d+$/.test(plain(l.map(p => p.text).join(' ')))) && [...arms.values()].some(l => plain(l[0].text) === '0'), share = !/median|mean/.test(stats.join()) && (zero || (shares.length > 0 && shares.every(([x, n]) => isShare(x, n))));
      const versus = compares(row.label, arms.size, of) || (isTime && compares(above, arms.size, of));
      const list = [...arms].map(([key, pieces]) => {
        const with_ = m => finish(readArm(pieces, { stats, notes, n: m, share, said: text }, answers), m), said = with_('').cell?.n, mine = said || pieces.find(p => p.col.n)?.col.n, n = said || sizeOf(key, pieces), got = with_(n),   // said: the n printed with the result itself
          b = pieces.map(p => p.box), x = Math.min(...b.map(q => q.x)), y = Math.min(...b.map(q => q.y));
        return { arm: sizes.get(key)?.name || pieces[0].col.arm, key, all: pieces[0].col.kind === 'all', n, nFrom: mine || !n ? '' : sizes.get(key).table, text: pieces.map(p => p.text).join(' | '), pieces, box: { x, y, w: Math.max(...b.map(q => q.x + q.w)) - x, h: Math.max(...b.map(q => q.y + q.h)) - y }, ...(versus ? { no: 'effect' } : got), with: versus ? () => ({ no: 'effect' }) : with_ };
      });
      // "80.5 (73.3, 86.0)" beside "79.5 (73.3": the same row is written the same way for every group, so the shorter one lost something.
      const two = list.some(a => !a.no && shapeOf(plain(a.text)) === '(–)'); if (two) for (const a of list) if (!a.no && shapeOf(plain(a.text)) === '()') { delete a.ask; delete a.cell; a.no = 'cut'; a.with = () => ({ no: 'cut' }); }
      if (list.length) out.push({ table: i, row: k, page: row.page ?? t.page, name: nameOf(base) || base, group: isTime ? '' : row.section, time: tidy([when ? own : '', late ? row.section : '', time].filter(Boolean).join(', ')), kind: list.find(a => a.cell || a.ask)?.kind || list[0].kind, stats, notes, arms: list, label: row.label, section: isTime ? above : row.section });
    }
  });
  return out;
}

// A comma in "1,240" is a thousand when the paper writes its decimals with a point.
function commaOf(tables) {
  let point = 0, comma = 0; for (const t of tables) for (const r of t.rows) for (const c of r.cells) if (c) { point += (c.text.match(/\d\.\d/g) || []).length; comma += (c.text.match(/(?<![\d,])\d+,\d{1,2}(?![\d,])/g) || []).length; }
  return point > 2 && !comma ? { comma: 'thousand' } : comma > 2 && !point ? { comma: 'decimal' } : {};
}

export function readResults(tables, answers = {}, said = '') {
  const comma = commaOf(tables);
  // The size of each group, from the first table that gives it.
  const sizes = new Map(), order = [];
  for (const t of tables) for (const c of t.cols.map(c => readColumn(c.head))) if (c.kind === 'group' && c.arm) { const k = armKey(c.arm); if (!sizes.has(k)) { sizes.set(k, { name: c.arm, n: '', table: '' }); order.push(k); } const s = sizes.get(k); if (!s.n && c.n) { s.n = c.n; s.table = t.name; } }
  const out = tables.map((t, i) => ({ ...t, results: resultsOf(t, i, sizes, { ...comma, ...answers[i] }, said) })), used = new Map(); for (const t of out) for (const k of new Set(t.results.flatMap(r => r.arms.filter(a => !a.all).map(a => a.key)))) used.set(k, (used.get(k) || 0) + 1);
  return { arms: order.filter(k => used.has(k)).sort((a, b) => used.get(b) - used.get(a)).map(k => sizes.get(k)), tables: out };
}
