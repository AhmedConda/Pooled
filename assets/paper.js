// Reads a result as a paper prints it: "4 (2–6)", "12/40 (30%)", "HR 0.72 (95% CI 0.55–0.94)".
// Plain rules, no network and no page code. When the words do not settle what a number is, it asks;
// it never guesses. assets/paper-box.js shows the questions; tests/paper.html holds the examples.
//
// readPaper(text, { answers, want, sm }) → { state: 'empty' }
//   | { state: 'no', code, vars }            it cannot be used, and why (texts in paper-box.js)
//   | { state: 'ask', id, options, vars }    answers[id] settles it, and the next call goes on
//   | { state: 'ok', type, v }               the numbers, as strings with a decimal point
// want: 'mean', 'event' or 'ratio', the kind of cell being filled, which settles some questions. sm: the ratio wanted, for "0.72 (0.55–0.94)".
// types: meansd, meanse, meanci, iqr, range, five · event (k/n), count (k and a %), pct · ratio, diffci, diffp, p
import * as C from './convert.js';

const show = x => String(Number(x.toPrecision(6)));
const num = s => (s === null || s === undefined || s === '' ? null : Number(s));

// ---- 1. the typography: digits, dashes, signs that change in copying
const digits = s => s.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0);
function clean(raw) {
  let s = digits(String(raw ?? '')).replace(/[\u200b-\u200f\u061c\u2060-\u2069\u00ad\ufeff]/g, '')
    .replace(/٫/g, '.').replace(/[٬،]/g, ',').replace(/٪/g, '%')
    .replace(/(\p{Ll})[-‐]\s*\n\s*(?=\p{Ll})/gu, '$1')                 // confi-⏎dence
    .replace(/\s+/g, ' ').replace(/[*†‡§¶]/g, ' ')
    .replace(/[Ææ](?=\s*[-−–]?\s*[\d.]|\s*S[DE])/g, '±').replace(/À(?=\s*[\d.])/g, '–')   // how some PDFs copy ± and –
    .replace(/\+\s*\/\s*[-−–]|\+[-−–](?=\s*\d)/g, '±')
    .replace(/(\d)[·∙•⋅](?=\d)/g, '$1.')                               // 4·2, as The Lancet prints it
    .replace(/(\d)\. (?=\d+\s*±)/g, '$1.')
    .replace(/(\d)\/(\d+)(?=\s*±)/g, '$1.$2').replace(/(±\s*\d+)\/(?=\d)/g, '$1.');        // 27/9 ± 4/3: a decimal slash
  s = s.replace(/[-‐‑‒–—−―]/g, (d, i) => {                             // a range or a minus?
    const before = s.slice(0, i).trimEnd().slice(-1), touching = /\p{L}/u.test(s[i - 1] || ''), digitNext = /^\s*[\d.]/.test(s.slice(i + 1));
    return /[\d%]/.test(before) ? '–' : touching ? ' ' : digitNext ? '¬' : ' ';
  }).replace(/¬\s*/g, '-');
  return s;
}

// ---- 2. the words, each turned into a one-letter mark
// V a difference in risks, M median, A mean, Q quartiles, R range, C confidence interval, S SD, E SE, D a difference, 1 Q1, 3 Q3, < minimum, > maximum
const WORDS = [
  [/\b(?:the )?median (?:pre\S* to post\S* )?differences?\b/gi, 'X'],
  [/\b(?:SMD|standardi[sz]ed mean differences?|(?:cohen|hedges)\S* [dg])(?![a-z])/gi, 'Z'],
  [/\b(?:absolute )?risk (?:differences?|reductions?)(?:\s*[[(]\s*A?R[DR]\s*[\])])?|\bdifferences? (?:in|between|of) (?:the )?(?:risks?|proportions|percentages|rates)\b/gi, 'V'], [/\b(?:RD|ARR)\b/g, 'V'],
  [/\b(?:mean )?differences?(?: (?:in|between|of) (?:the )?means)?(?:\s*[[(]\s*W?MD\s*[\])])?|\bW?MD\b/g, 'D'],
  [/\b(?:Mean )?[Dd]ifferences?\b/g, 'D'],
  [/\b(?:1st|first|lower|25(?:th)?)\s*(?:%|percentiles?|quartile)?\s*(?:,|–|to|and|\/)?\s*(?:the )?(?:3rd|third|upper|75(?:th)?)\s*(?:%|percentiles?|quartiles?)|\bP25\s*(?:,|–|to)\s*P75\b|\bQ1\s*(?:,|–|to)\s*Q3\b|\b(?:inter\s?)quartile(?:s| ranges?)?(?:\s*[[(]\s*IQR\s*[\])])?|\bIQRs?\b|\bquartiles\b|çeyrekler ?arası (?:aralık|açıklık)|المدى الربيعي/gi, 'Q'],
  [/\bQ1\b|\b(?:25th percentile|(?:lower|first) quartile)\b/gi, '1'], [/\bQ3\b|\b(?:75th percentile|(?:upper|third) quartile)\b/gi, '3'],
  [/\bmin(?:imum)?\s*(?:,|–|to|and|\/)?\s*max(?:imum)?\b|\branges?\b|\baralık\b|المدى/gi, 'R'],
  [/\bmin(?:imum)?\b\.?(?=.*\bmax)/gi, '<'], [/\bmax(?:imum)?\b\.?/gi, '>'],
  [/\bmedians?\b|\bMdn\b|\bmedyan\b|\bortanca\b|الوسيط/gi, 'M'],
  [/standard errors?(?: of the mean)?|\bs\.?e\.?(?:m\.?)?(?!\p{L})|standart hata|الخطأ المعياري/giu, 'E'],
  [/standard deviations?|\bs\.?d\.?(?!\p{L})|\bSS\b|standart sapma|الانحراف المعياري/giu, 'S'],
  [/\bmeans?\b|\baverage\b|\bortalama\b|المتوسط/gi, 'A'],
];
const RATIO = { IRR: /incidence (?:density )?rate ratios?/i, GMR: /geometric mean (?:\S+ )?ratios?|ratios? of (?:the )?geometric means/i, OR: /odds ratios?/i, HR: /hazards? ratios?/i, RR: /(?:risk|rate) ratios?|relative risks?/i };
const UNIT = '(?:h|hrs?|hours?|min(?:ute)?s?|days?|weeks?|months?|years?|yrs?)\\b';
const PEOPLE = '(?:patients|participants|subjects|people|persons|women|men|parturients|children|adults|cases)\\b';

function words(s) {
  const f = { sm: null, level: null, p: null, op: null, n: null, share: false, geo: false };
  const cut = (re, fn) => { s = s.replace(re, (...m) => { const r = fn?.(...m); return r === undefined ? ' ' : r; }); };
  const setP = (m, op, x) => { f.p ??= show(Number(x.replace(',', '.'))); f.op ??= op; };
  cut(/\bP5(\.\d+)/g, (m, x) => setP(m, '=', x));                       // "P=.001" and "P<.001" from fonts that lose their signs
  cut(/\bP,\s?(\.\d+)/g, (m, x) => setP(m, '<', x));
  cut(/(^|\s),\s?(\.\d+)/g, (m, a, x) => setP(m, '<', x));
  cut(/\bp(?:[ –-]?values?)?\s*([=:<>≤≥]?)\s*(\d?[.,]\d+|1(?![.,\d]))/gi, (m, op, x) => setP(m, /[<≤]/.test(op) ? '<' : /[>≥]/.test(op) ? '>' : '=', x));
  cut(/(\d{2}(?:\.\d+)?)\s*%[\s–]*(?:C\.?I\.?(?!\p{L})|confidence (?:intervals?|limits?)(?:\s*[[(]\s*CI\s*[\])])?)/giu, (m, l) => { f.level ??= l; return '⟨C⟩'; });
  cut(/(?:\bC\.?I\.?(?!\p{L})|confidence (?:intervals?|limits?)(?:\s*[[(]\s*CI\s*[\])])?)(?:\s*[,(:]?\s*(\d{2}(?:\.\d+)?)\s*%\s*\)?)?/giu, (m, l) => { if (l) f.level ??= l; return '⟨C⟩'; });
  cut(/\bn\s*\/\s*N\b/g); cut(/\b(?:n|no\.?|number)\s*[,(]\s*%\s*\)?/gi, () => { f.share = true; });
  const ns = [], addN = (m, x) => { ns.push(x.replace(/[, ]/g, '')); };
  cut(/\bn\s?5\s?\d+\b/gi);                                             // "n=99" copied as "n599": which digits are its own is unclear
  cut(/\bn\s*[=:]\s*(\d+)\s*\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/gi, (m, k, x) => `${k} (${x}%)`);   // n = 12 (30%): a count
  cut(/\bn\s*\.?\s*[=:]\s*(\d{1,3}(?:,\d{3})+|\d+)(?![.\d])/gi, addN); cut(/\bn (\d+)\b(?!\s*[(/%.–±])/gi, addN);
  cut(new RegExp(`(?:(?<!\\d\\s*)(?:of|among)|\\bin|,)\\s*(\\d+) ${PEOPLE}`, 'gi'), (m, x) => { addN(m, x); f.total = true; });
  if (new Set(ns).size === 1) f.n = ns[0];
  for (const k in RATIO) cut(new RegExp(`(?:adjusted )?(?:${RATIO[k].source})(?:\\s*[[(]\\s*a?${k}\\s*[\\])])?`, 'gi'), () => { f.sm ??= k; });
  cut(/(?<!\p{L})[ac]?(IRR|GMR|OR|HR|RR)(?!\p{L})/gu, (m, k) => { f.sm ??= k; });
  cut(/\bgeometric(?=[\s-]+(?:\S+\s+)?(?:means?|SD|standard)\b)|\bGSD\b|\bGM[TC]s?\b|\bgeometrik\b|الهندسي/gi, () => { f.geo = true; }); cut(/^\s*(or|hr|rr|irr|gmr)(?=[\s:=]+\d)/i, (m, k) => { f.sm ??= k.toUpperCase(); });
  cut(new RegExp(`[(]\\s*\\d+(?:\\s*(?:–|to)\\s*\\d+)?\\s*${UNIT}\\s*[)]`, 'gi'));                            // when it was measured
  cut(new RegExp(`\\b(?:at|after|within|first|last|during|over|until|by)\\s+(?:the\\s+)?(?:(?:first|last)\\s+)?\\d+(?:\\.\\d+)?(?:\\s*(?:–|to)\\s*\\d+)?\\s*${UNIT}`, 'gi'));
  cut(/\b(?:table|figure|fig\.?|group|arm|day|week|month|visit|phase|grade|type|site|page|ref\.?)\s*\d+\b/gi);
  cut(/\bmin(?:imum)?\b[\s,]*(?:25th.{0,12}75th percentiles?|\bIQR\b|quartiles)[\s,]*max(?:imum)?\b/gi, () => '⟨Q⟩⟨R⟩');
  for (const [re, k] of WORDS) cut(re, () => `⟨${k}⟩`);
  return { s: s.replace(/[(]\s*[,;:]?\s*[)]|\[\s*\]/g, ' '), f };
}

// ---- 3. commas: a decimal, a thousand, or between two numbers?
function commas(s, answers) {
  const RUN = /(?<![\d.,])\d+(?:\.\d+)?(?:,\d+(?:\.\d+)?)+/g, dots = /\d\.\d/.test(s);
  const runs = [...s.matchAll(RUN)].map(m => ({ x: m[0], parts: m[0].split(','), alone: /[([]\s*$/.test(s.slice(0, m.index)) && /^\s*[)\]]/.test(s.slice(m.index + m[0].length)) }));
  const thousands = r => /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(r.x);
  const decimals = !dots && runs.some(r => r.parts.length === 2 && !thousands(r) && !r.alone);
  let ask = null;
  s = s.replace(RUN, x => {
    const r = runs.find(q => q.x === x), join = c => r.parts.join(c);
    if (r.parts.length > 2) return thousands(r) ? join('') : join(', ');
    if (dots) return thousands(r) ? join('') : join(', ');
    if (decimals) return join('.');
    if (r.alone && /⟨[QRC]⟩/.test(s)) return join(', '); if (r.alone && /⟨[SE]⟩/.test(s)) return join('.');
    if (thousands(r)) {
      if (answers.comma === 'decimal') return join('.'); if (answers.comma === 'thousand') return join('');
      ask ??= { state: 'ask', id: 'comma', options: ['decimal', 'thousand'], vars: { x, a: join('.'), b: join('') } }; return x;
    }
    if (r.alone && Number(r.parts[1]) >= Number(r.parts[0])) {
      if (answers.pair === 'two') return join(', '); if (answers.pair === 'decimal') return join('.');
      ask ??= { state: 'ask', id: 'pair', options: ['decimal', 'two'], vars: { x, a: join('.'), b: join('–') } }; return x;
    }
    return join('.');
  });
  return { s, ask };
}

// ---- 4. the numbers and what stands around them → results, each a centre with what follows it
function results(s, f) {
  const T = [];
  for (const m of s.matchAll(/⟨(.)⟩|(?<![\p{L}\d.])(-?(?:\d+(?:\.\d+)?|\.\d+))(?!\d|\p{L}*(?:st|nd|rd|th)\b)|([±()[\]%/–,;])|(?<!\p{L})(to|of|and)(?!\p{L})/gu)) {
    if (m[1]) T.push({ t: 'k', k: m[1] }); else if (m[2]) T.push({ t: 'n', x: m[2].replace(/^(-?)\./, '$10.') });
    else T.push({ t: m[3] ? { '[': '(', ']': ')', ';': ',' }[m[3]] || m[3] : m[4] === 'to' ? '–' : m[4] === 'and' ? ',' : m[4] });
  }
  const list = [], pend = []; let cur = null, i = 0, depth = 0;
  const is = (j, t) => T[j]?.t === t, take = of => { const j = pend.findIndex(k => of.includes(k)); return j < 0 ? null : pend.splice(j, 1)[0]; };
  const past = j => (is(j, '%') ? j + 1 : j);                          // after a number and its % sign, if any
  const fresh = () => { list.push(cur = { iv: [] }); return cur; }, on = () => cur || fresh();
  const centre = () => { if (!cur || cur.c !== undefined || cur.frac || cur.pct !== undefined) fresh(); return cur; };
  const pct = x => { const r = cur && (cur.c !== undefined || cur.frac) && cur.pct === undefined && !cur.sp && !cur.iv.length ? cur : centre(); r.pct = x; };
  // No number is dropped in silence: one that has no place marks the result as not understood.
  const around = (x, k) => { const r = on(); if (!r.sp) r.sp = { x, k }; else if (k === 'S' && r.sp.k === 'E') r.sp = { x, k }; else if (!(k === 'E' && r.sp.k === 'S')) r.extra = true; };
  const interval = v => { const r = on(); if (r.iv.length > 1 || (v.k && r.iv.some(q => q.k === v.k))) r.extra = true; r.iv.push(v); };
  while (i < T.length) {
    const a = T[i], inside = is(i - 1, '(');
    if (a.t === '(') depth++; if (a.t === ')') depth = Math.max(0, depth - 1);
    if (a.t === 'k') { pend.push(a.k); i++; continue; }
    if (a.t !== 'n') { i++; continue; }
    const b = T[i + 2]?.t === 'n' ? T[i + 2] : null;
    if (b && (is(i + 1, '/') || is(i + 1, 'of'))) {                    // 12/40, 12 of 40
      const r = depth && cur && !cur.frac ? cur : centre(); r.frac = [a.x, b.x]; i += 3; if (is(i, '(') && is(i + 1, 'n') && (is(i + 2, ')') || (is(i + 2, '%') && is(i + 3, ')')))) { r.pct = T[i + 1].x; i += 3; } continue;
    }
    if (inside && [',', '–', ','].every((t, j) => is(i + 1 + 2 * j, t) && is(i + 2 + 2 * j, 'n')) && is(i + 7, ')')) {   // (0, 0–6, 10)
      on().iv.push({ lo: T[i + 2].x, hi: T[i + 4].x, k: 'Q' }, { lo: a.x, hi: T[i + 6].x, k: 'R' }); take('Q'); take('R'); i += 7; continue;
    }
    const e = past(i + 1), other = is(e + 1, 'n') ? e + 1 : -1;
    const labelled = pend.some(k => 'QRC'.includes(k)), pair = other > 0 && (is(e, '–') || (is(e, ',') && (labelled || (inside && is(past(other + 1), ')')))));
    if (pair && !is(i - 1, '±') && !('13<>'.includes(T[i - 1]?.k ?? '_'))) { interval({ lo: a.x, hi: T[other].x, k: take('QRC') }); i = past(other + 1); continue; }
    if (is(i - 1, '±')) { around(a.x, take('SE')); i++; continue; }
    if (is(i + 1, '%')) { if (cur?.frac && cur.pct !== undefined && depth) cur.extra = true; else pct(a.x); i += 2; continue; }
    const field = T[i - 1]?.t === 'k' || is(i - 1, '–') ? take('13<>') : null;
    if (field) { (on().five ??= {})[field] = a.x; i++; continue; }
    if (T.slice(Math.max(0, i - 1), i).some(x => x.t === 'k' && 'SE'.includes(x.k)) && cur?.c !== undefined) { around(a.x, take('SE')); i++; continue; }
    if (T[i - 1]?.t === 'k' && 'QR'.includes(T[i - 1].k) && cur?.c !== undefined) { take('QR'); cur.width = true; i++; continue; }
    if (inside && cur?.c !== undefined && cur.par === undefined) { cur.par = a.x; i++; continue; }
    Object.assign(centre(), { c: a.x, k: take('MAD') }); i++;
  }
  // Labels that stood after their number, or in a heading over several results.
  for (const r of list) { if (r.par !== undefined && !r.iv.length && !r.sp) { const k = take('SE'); if (k) { r.sp = { x: r.par, k }; delete r.par; } } }
  const spread = list.find(r => r.sp?.k)?.sp.k || pend.find(k => 'SE'.includes(k)) || null, mid = list.find(r => r.k)?.k || null;
  const left = pend.filter(k => 'QRC'.includes(k));
  for (const r of list) {
    if (r.sp) r.sp.k ??= spread; else if (r.par !== undefined && spread && !r.iv.length && r.pct === undefined) { r.sp = { x: r.par, k: spread }; delete r.par; }
    r.k ??= pend.find(k => 'MAD'.includes(k)) || mid;
    if (r.iv.length === 1) { const v = r.iv[0], also = left.filter(k => k !== v.k); if (!v.k && left.length === 1) v.k = left[0]; else if (also.length && v.k) v.k = null; else if (!v.k && list.length > 1) v.k = list.find(q => q.iv.length === 1 && q.iv[0].k)?.iv[0].k || null; }
    if (r.iv.length === 2 && !r.iv[0].k && !r.iv[1].k) {               // one inside the other: quartiles inside the range
      const [x, y] = r.iv.map(v => v.hi - v.lo), [q, w] = x <= y ? r.iv : [r.iv[1], r.iv[0]];
      if (num(q.lo) >= num(w.lo) && num(q.hi) <= num(w.hi)) { q.k = 'Q'; w.k = 'R'; }
    }
  }
  if (f.share) for (const r of list) if (r.par !== undefined && r.pct === undefined && !r.sp) { r.pct = r.par; delete r.par; }
  return { list, marks: new Set([...pend, ...T.filter(x => x.t === 'k').map(x => x.k)]) };
}
const short = r => r.frac ? `${r.frac.join('/')}${r.pct !== undefined ? ` (${r.pct}%)` : ''}` : r.c === undefined ? (r.pct !== undefined ? `${r.pct}%` : r.iv.map(v => `${v.lo}–${v.hi}`).join(', '))
  : `${r.c}${r.sp ? ` ± ${r.sp.x}` : r.pct !== undefined ? ` (${r.pct}%)` : r.iv.length ? ` (${r.iv.map(v => `${v.lo}–${v.hi}`).join(', ')})` : r.par !== undefined ? ` (${r.par})` : ''}`;

// ---- 5. what it is
export function readPaper(text, { answers = {}, want, sm } = {}) {
  if (!String(text ?? '').trim()) return { state: 'empty' };
  const no = (code, vars) => ({ state: 'no', code, ...(vars ? { vars } : {}) });
  if (/\d\s*\ufffd|\ufffd\s*\d/.test(text)) return no('lost');
  const w = words(clean(text)), { f } = w, comma = commas(w.s, answers); if (comma.ask) return comma.ask;
  const { list, marks } = results(comma.s, f), has = k => marks.has(k);
  const ok = (type, v) => ({ state: 'ok', type, v: { ...v, n: v.n ?? f.n, ...(f.p === null ? {} : { p: f.p, p_op: f.op }) } });
  const ask = (id, options, vars) => { const a = answers[id]; return options.includes(a) ? { a } : { q: { state: 'ask', id, options, ...(vars ? { vars } : {}) } }; };
  if (!list.length) return f.p !== null ? ok('p', {}) : no('none');
  let r = list[0];
  if (list.some(x => x.extra)) return no('extra');
  if (list.length > 1) {
    const pick = answers.which; if (!(pick in list)) return { state: 'ask', id: 'which', options: list.map(short) };
    r = list[pick];
  }
  const level = f.level ?? '95', c = num(r.c), inside = v => num(v.lo) <= num(v.hi) && (r.c === undefined || (num(v.lo) <= c && c <= num(v.hi)));
  if (r.par !== undefined && (r.sp || r.iv.length || r.pct !== undefined || r.frac)) return no('extra');
  if ((r.frac || r.pct !== undefined) && !r.sp && r.iv.some(v => v.k !== 'C' && (r.frac || r.c !== undefined || num(r.pct) < num(v.lo) || num(r.pct) > num(v.hi)))) return no('extra');
  if (has('Z')) return no('smd');
  if (has('V') || (has('D') && r.pct !== undefined && r.c === undefined)) return no('rd');
  if (has('X')) return no('median_diff');
  if (f.geo && !f.sm) return no('geometric');
  if (want === 'ratio' && sm && !r.k && r.c !== undefined && !r.frac && r.pct === undefined && !r.sp && r.iv.length === 1 && (!r.iv[0].k || r.iv[0].k === 'C')) f.sm ??= sm;
  if (f.sm) {
    const v = r.iv[0]; if (!v || r.c === undefined) return no('ratio_ci');
    if (!['90', '95', '99'].includes(level)) return no('level', { x: level });
    return inside(v) && num(v.lo) > 0 && num(v.lo) < num(v.hi) ? ok('ratio', { sm: f.sm, est: r.c, lower: v.lo, upper: v.hi, level }) : no('order');
  }
  if (r.frac) { const [k, n] = r.frac; return /[-.]/.test(k + n) || num(k) > num(n) || !num(n) ? no('frac', { k, n }) : ok('event', { events: k, n, pct: r.pct }); }
  if (r.pct !== undefined && !r.sp) {
    if (num(r.pct) < 0) return no('pct_change'); if (num(r.pct) > 100) return no('pct_high');
    if (r.c === undefined && f.n !== null && !f.total) { const x = ask('n_is', ['events', 'total'], { n: f.n }); if (x.q) return x.q; if (x.a === 'events') { const k = f.n; f.n = null; return ok('count', { events: k, pct: r.pct }); } }
    if (r.c === undefined) return ok('pct', { pct: r.pct });
    if (/^\d+$/.test(r.c)) return ok('count', { events: r.c, pct: r.pct });
  }
  const mean = r.k === 'A', median = r.k === 'M';
  const ci = v => {
    if (!['90', '95', '99'].includes(level)) return no('level', { x: level });
    if (median) return no('median_ci'); if (!inside(v) || num(v.lo) === num(v.hi)) return no('order');
    if (r.k !== 'D' && !mean) { const x = ask('ci_of', ['mean', 'diff']); if (x.q) return x.q; if (x.a === 'diff') return ok('diffci', { md: r.c, lower: v.lo, upper: v.hi, level }); }
    return ok(r.k === 'D' ? 'diffci' : 'meanci', { [r.k === 'D' ? 'md' : 'mean']: r.c, lower: v.lo, upper: v.hi, level });
  };
  const spread = (x, kind) => (num(x) < 0 ? no('order') : ok(kind === 'S' || kind === 'sd' ? 'meansd' : 'meanse', { mean: r.c, [kind === 'S' || kind === 'sd' ? 'sd' : 'se']: x }));
  if (r.sp && r.c !== undefined) {
    if (r.sp.k) return spread(r.sp.x, r.sp.k);
    const x = ask('pm', ['sd', 'se', 'ci', 'other'], { x: r.sp.x }); if (x.q) return x.q; if (x.a === 'other') return no('other');
    return x.a === 'ci' ? ok('meanci', { mean: r.c, lower: show(c - num(r.sp.x)), upper: show(c + num(r.sp.x)), level }) : spread(r.sp.x, x.a);
  }
  const five = { '1': undefined, '3': undefined, '<': undefined, '>': undefined, ...r.five };
  for (const v of r.iv) if (v.k === 'Q') { five[1] = v.lo; five[3] = v.hi; } else if (v.k === 'R') { five['<'] = v.lo; five['>'] = v.hi; }
  const open = r.iv.filter(v => !v.k), theCI = r.iv.find(v => v.k === 'C');
  if (theCI) return ci(theCI);
  if (open.length === 1 && r.iv.length === 1) {
    const v = open[0]; if (r.k === 'D') return ci(v); if (!inside(v)) return no('order');
    const x = ask('iv', [...(mean ? ['ci', 'range'] : median ? ['iqr', 'range'] : ['iqr', 'range', 'ci']), 'other'], { a: v.lo, b: v.hi }); if (x.q) return x.q; if (x.a === 'other') return no('other');
    if (x.a === 'ci') return ci(v); if (x.a === 'iqr') { five[1] = v.lo; five[3] = v.hi; } else { five['<'] = v.lo; five['>'] = v.hi; }
  }
  const q = five[1] !== undefined && five[3] !== undefined, m = five['<'] !== undefined && five['>'] !== undefined;
  if (q || m) {
    if (r.c === undefined) return no('centre'); if (mean || r.k === 'D') return no('mean_iv');
    const row = [m && five['<'], q && five[1], r.c, q && five[3], m && five['>']].filter(x => x !== false).map(Number);
    if (row.some((x, i) => i && x < row[i - 1])) return no('order');
    return ok(q && m ? 'five' : q ? 'iqr' : 'range', { med: r.c, ...(m ? { min: five['<'] } : {}), ...(q ? { q1: five[1], q3: five[3] } : {}), ...(m ? { max: five['>'] } : {}) });
  }
  if (r.width || (median && r.par !== undefined)) return no('width');
  if (r.par !== undefined && r.c !== undefined) {
    const share = /^\d+$/.test(r.c) && num(r.par) >= 0 && num(r.par) <= 100;
    if (want === 'event' && share && !mean) return ok('count', { events: r.c, pct: r.par });
    const x = ask('par', ['sd', 'se', ...(share && !mean && want !== 'mean' ? ['pct'] : []), 'other'], { x: r.par }); if (x.q) return x.q; if (x.a === 'other') return no('other');
    return x.a === 'pct' ? ok('count', { events: r.c, pct: r.par }) : spread(r.par, x.a);
  }
  if (r.k === 'D' && f.p !== null && r.c !== undefined) return ok('diffp', { md: r.c });
  return r.c === undefined ? no('none') : no('spread', { x: r.c });
}

// ---- 6. where it goes
const decimals = s => (String(s).split('.')[1] || '').length;
// Papers round, and some just cut: 3 of 34 is printed as 9% and as 8%.
const agrees = (k, n, pct) => Math.abs(100 * k / n - num(pct)) < 10 ** -decimals(pct);

const Z = { 90: 1.6448536269514722, 95: 1.959963984540054, 99: 2.5758293035489004 };
// A cell of the extraction table → { cell, by, how, notes } | { needs: 'n', about } | { code }. n: what the cell already has. sm: the ratio the outcome holds.
export function toCell(r, kind, n, sm) {
  if (r.state !== 'ok') return { code: 'none' };
  const { type, v } = r, events = ['event', 'count', 'pct'].includes(type), notes = [];
  if (kind === 'ratio') {
    if (type !== 'ratio') return { code: 'is_ratio' }; if (v.sm !== sm) return { code: 'other_ratio', vars: { a: v.sm, b: sm } };
    if (v.level === '95') return { cell: { est: v.est, lower: v.lower, upper: v.upper }, by: '', how: [], notes };
    const half = (Math.log(num(v.upper)) - Math.log(num(v.lower))) / 2 * Z[95] / Z[v.level], at = Math.log(num(v.est));   // the same SE of the log ratio, with 95% limits
    return { cell: { est: v.est, lower: show(Math.exp(at - half)), upper: show(Math.exp(at + half)) }, by: `${v.level}% CI`, how: [['The paper gives a {l}% CI, {a} to {b}. It was turned into a 95% CI on the log scale.', { l: v.level, a: v.lower, b: v.upper }]], notes };
  }
  if (type === 'ratio' && ['HR', 'OR', 'RR'].includes(v.sm)) return { code: 'effect_ratio', vars: { sm: v.sm } };
  if (['ratio', 'diffci', 'diffp', 'p'].includes(type)) return { code: 'effect' };
  if (kind === 'mean' && events) return { code: 'is_event' }; if (kind === 'event' && !events) return { code: 'is_mean' };
  const typed = /^\d+$/.test(String(n ?? '').trim()) ? String(n).trim() : null, N = num(v.n ?? typed), size = v.n ?? typed;
  if (v.n && typed && v.n !== typed) notes.push(['n_differs', { a: v.n, b: typed }]);
  const done = (cell, by, how) => { if (cell.sd !== undefined && num(cell.sd) === 0) notes.push(['sd_zero']); return { cell, by, how, notes }; };
  if (events) {
    if (type === 'pct') {
      if (!N) return { needs: 'n' };
      const x = C.eventsFromPercent({ pct: num(v.pct), n: N, decimals: decimals(v.pct) }); if (!agrees(x.events, N, v.pct)) notes.push(['pct_off', { k: x.events, n: size, p: show(100 * x.events / N), q: v.pct }]);
      return done({ event: String(x.events), n: size }, '% × n', [['From {p}% of {n} people.', { p: v.pct, n: size }]]);
    }
    if (!N) return { needs: 'n', about: num(v.pct) > 0 ? Math.round(100 * num(v.events) / num(v.pct)) : undefined };
    if (num(v.events) > N) return { code: 'frac', vars: { k: v.events, n: size } };
    if (v.pct !== undefined && !agrees(num(v.events), N, v.pct)) notes.push(['pct_off', { k: v.events, n: size, p: show(100 * num(v.events) / N), q: v.pct }]);
    return done({ event: v.events, n: size }, '', []);
  }
  if (type === 'meansd') return done({ mean: v.mean, sd: v.sd, ...(v.n ? { n: v.n } : {}) }, '', []);
  if (!(N >= 2)) return { needs: 'n' };
  if (type === 'meanse') return done({ mean: v.mean, sd: show(C.sdFromSE({ se: num(v.se), n: N }).sd), n: size }, 'SE × √n', [['The paper gives the SE, {x}. SD = SE × √n.', { x: v.se }]]);
  if (type === 'meanci') { const x = C.sdFromCI({ lower: num(v.lower), upper: num(v.upper), n: N, level: num(v.level) / 100, dist: 't' }); return done({ mean: v.mean ?? show(x.mean), sd: show(x.sd), n: size }, 'CI', [['SD from the {l}% CI of the mean, {a} to {b}, with the t distribution.', { l: v.level, a: v.lower, b: v.upper }]]); }
  const x = C.fromMedian(Object.fromEntries(['n', 'min', 'q1', 'med', 'q3', 'max'].map(k => [k, k === 'n' ? N : num(v[k])]))), sd = type === 'five' ? 'shi' : 'wan';
  if (x.error) return { code: 'order' };
  if (x.skew.skewed) notes.push(['skewed']);
  return done({ mean: show(x.mean.luo), sd: show(x.sd[sd]), n: size }, type === 'five' ? 'Luo / Shi' : 'Luo / Wan', [[{ iqr: 'From the median and IQR: mean by Luo 2018, SD by Wan 2014.', range: 'From the median and range: mean by Luo 2018, SD by Wan 2014.', five: 'From the median, IQR and range: mean by Luo 2018, SD by Shi 2020.' }[type], {}]]);
}
// The Convert card for it, with its boxes filled in, or null when there is nothing to convert.
export function toCard(r) {
  if (r.state !== 'ok') return null;
  const { type, v } = r, of = (...keys) => Object.fromEntries(keys.map(k => [k, v[k] ?? ''])), two = { n1: '', n2: '' };
  return {
    iqr: () => ({ id: 'iqr', raw: of('n', 'q1', 'med', 'q3') }), range: () => ({ id: 'range', raw: of('n', 'min', 'med', 'max') }), five: () => ({ id: 'five', raw: of('n', 'min', 'q1', 'med', 'q3', 'max') }),
    meanse: () => ({ id: 'se', raw: { dir: 'sd', ...of('se', 'n') } }), meanci: () => ({ id: 'ci', raw: of('n', 'lower', 'upper', 'level') }),
    ratio: () => ({ id: 'ratio', raw: of('sm', 'est', 'lower', 'upper', 'level') }), diffci: () => ({ id: 'ci_sd', raw: { ...of('lower', 'upper', 'level'), ...two } }),
    diffp: () => ({ id: 'p_sd', raw: { ...of('md', 'p'), ...two } }), p: () => ({ id: 'p_smd', raw: { ...of('p'), ...two } }), pct: () => ({ id: 'events', raw: of('pct', 'n') }),
  }[type]?.() || null;
}
