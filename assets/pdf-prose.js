// Finds the results a paper writes in its sentences, and says which of them stand in none of its tables.
//
// readSentences(pages, tables) → [{ text, page, section, at: [{ page, x, y, w, h }] }]   at[i]: where character i is printed
// findInText(pages, read, answers) → [{ text, page, section, inTable, name, arms: [{ arm, key, text, from, to, boxes, kind, cell | ask | needs | no }] }]
//   read: what readResults (pdf-results.js) made of the tables. arm is '' when the sentence does not settle whose result it is.
import { readPaper, toCell } from './paper.js';
import { asPrinted } from './printed.js';
import { armKey, isShare } from './pdf-results.js';

const tidy = s => s.replace(/\s+/g, ' ').trim(), letters = s => (s.match(/\p{L}/gu) || []).length;

// ---- 1. the sentences
const SECTION = {
  abstract: 'abstract,summary,özet', intro: 'introduction,background,giriş',
  methods: 'methods,method,materialsandmethods,materialandmethods,materialandmethod,materialsandmethod,patientsandmethods,subjectsandmethods,participantsandmethods,methodsandmaterials,statisticalanalysis,statisticalanalyses,gereçveyöntem,gereçveyöntemler,yöntem,yöntemler',
  results: 'results,result,findings,bulgular', discussion: 'discussion,comment,conclusion,conclusions,limitations,strengthsandlimitations,tartışma,sonuç,sonuçlar',
  end: 'references,reference,bibliography,literaturecited,kaynaklar,kaynakça', side: 'acknowledgments,acknowledgements,acknowledgment,acknowledgement,funding,conflictofinterest,conflictsofinterest,competinginterests,declarationofinterest,declarationofcompetinginterest,authorcontributions,dataavailability,dataavailabilitystatement,supplementarymaterial,supplementarymaterials,supportinginformation',
};
const HEADS = new Map(Object.entries(SECTION).flatMap(([k, l]) => l.split(',').map(x => [x, k])));
// Some papers print their headings letter by letter, so the spaces do not count.
const headingOf = s => (s.length < 60 ? HEADS.get(s.replace(/^\s*(?:\d+(?:\.\d+)*\.?|[IVX]+\.)(?=[\s|])/, '').replace(/[^\p{L}]/gu, '').toLowerCase()) : undefined);

// The main size of the letters, so that notes, headers and page numbers can be told apart.
function mainSize(pages) { const n = new Map(); for (const p of pages) for (const r of p.runs) { const k = Math.round(r.h * 4) / 4; n.set(k, (n.get(k) || 0) + letters(r.str)); } return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 10; }
function areasOf(tables, i) {
  const out = []; for (const t of tables) { const by = t.rows.filter(r => (r.page ?? t.page) === i), boxes = by.flatMap(r => r.cells.filter(Boolean).map(c => c.box)); if (!boxes.length) continue;
    const x1 = Math.max(...boxes.map(b => b.x + b.w)), y0 = Math.min(...boxes.map(b => b.y)), y1 = Math.max(...boxes.map(b => b.y + b.h), ...by.map(r => r.y)), wide = t.cols.map(c => c.x0).filter(Number.isFinite); out.push({ x0: Math.min(...wide, ...boxes.map(b => b.x)) - 260, x1: x1 + 4, y0: y0 - 2, y1: y1 + 3 }); }
  return out;
}

export function readSentences(pages, tables = []) {
  const main = mainSize(pages), seen = new Map(), out = []; let section = '', text = '', at = [];
  // Lines that stand on several pages are headers and footers.
  for (const p of pages) for (const s of new Set(p.runs.filter(r => letters(r.str) > 5).map(r => `${Math.round(r.y / 4)}|${tidy(r.str).replace(/\d+/g, '#')}`))) seen.set(s, (seen.get(s) || 0) + 1);
  const flush = () => { if (letters(text) > 12) cutSentences(text, at).forEach(s => out.push({ ...s, page: s.at.find(Boolean)?.page ?? 0, section })); text = ''; at = []; };
  let last = null, line = '';
  pages.forEach((p, i) => {
    const areas = areasOf(tables, i); let fresh = true;
    for (const r of p.runs) {
      const str = r.str; if (!str.trim()) { if (text && !/\s$/.test(text)) { text += ' '; at.push(null); } continue; }
      if (seen.get(`${Math.round(r.y / 4)}|${tidy(str).replace(/\d+/g, '#')}`) > 2 || areas.some(a => r.y > a.y0 && r.y < a.y1 && r.x < a.x1 && r.x + r.w > a.x0 + 230)) continue;
      const base = last?.h || main; if (last && last.page === i && r.h < .87 * base && str.trim().length <= 6 && Math.abs(r.y - last.y) < .8 * base) continue;   // a raised mark
      if (r.h < .68 * main) continue;
      const same = last && last.page === i && Math.abs(r.y - last.y) < .42 * r.h && r.x > last.x1 - 2 * r.h, gap = same ? r.x - last.x1 : 0;
      if (!same) {
        const down = last && last.page === i ? r.y - last.y : 0, head = headingOf(line); if (head) { text = text.slice(0, text.length - line.length); at.length = text.length; flush(); section = head; }
        const size = last && Math.abs(r.h - last.h) > .1 * main, far = down > 2.3 * r.h && !fresh; if (size || (far && /[.:?!]\s*$/.test(text)) || text.length > 60000) flush();
        // A word cut at the end of a line is joined again.
        if (/\p{Ll}[-‐\u00ad]\s*$/u.test(text) && /^\s*\p{Ll}/u.test(str)) { const t = text.replace(/[-‐\u00ad]\s*$/, ''); at.length = t.length; text = t; } else if (text && !/\s$/.test(text)) { text += ' '; at.push(null); }
        line = ''; fresh = false;
      } else if (gap > .16 * r.h && !/\s$/.test(text) && !/^\s/.test(str)) { text += ' '; at.push(null); line += ' '; }
      // A heading that runs into its text: "Results: 24 of 200 patients …"
      const inline = !line && /^\s*(\p{L}[\p{L} ]{4,30}?)\s*(?:[:.]\s|[:.]?$)/u.exec(str), h = inline && headingOf(inline[1]); if (h && !['end', 'side'].includes(h)) { flush(); section = h; }
      const w = r.w / Math.max(1, str.length); for (let k = 0; k < str.length; k++) { const x = r.at?.[k] ?? r.x + k * w, x1 = r.at?.[k + 1] ?? x + w; text += str[k]; at.push(/\s/.test(str[k]) ? null : { page: i, x, y: r.y - .78 * r.h, w: x1 - x, h: r.h }); } line += str;
      last = { y: r.y, h: r.h, x1: r.x + r.w, page: i };
    }
  });
  if (headingOf(line)) text = ''; flush();
  // Without a heading for the results, the sections say nothing. A box about funding on the first page ends nothing.
  const known = out.some(x => x.section === 'results'), all = pages.length; return out.map(x => (x.section === 'end' ? (x.page + 1 > all * .5 ? x : { ...x, section: '' }) : known || x.section === 'abstract' ? x : { ...x, section: '' }));
}
const SHORT = /(?:\b(?:vs|fig|figs|et al|i\.e|e\.g|no|nos|approx|ca|dr|prof|resp|ref|refs|eq|sec|min|max|inc|ltd|st|cf|tab|vol|suppl|[A-Z])|\bP)\.$/i;
function cutSentences(text, at) {
  const out = []; let from = 0; const push = to => { let a = from, b = to; while (a < b && /\s/.test(text[a])) a++; while (b > a && /\s/.test(text[b - 1])) b--; if (b - a > 14) out.push({ text: text.slice(a, b), at: at.slice(a, b) }); from = to; };
  for (const m of text.matchAll(/[.?!](?:["”’)\]])?(?=\s+["“‘([]?[\p{Lu}\d])/gu)) { const e = m.index + m[0].length; if (m.index < from || SHORT.test(text.slice(Math.max(from, m.index - 8), m.index + 1)) || /\d\.$/.test(text.slice(m.index - 1, m.index + 1)) && /^\s+\d/.test(text.slice(e))) continue; push(e); }
  push(text.length); return out;
}

// "Data are presented as mean ± SD or median (IQR)": how the paper writes its numbers, in its own words. '' when it does not say.
const WRITES = /\b(?:presented|expressed|reported|shown|given|summari[sz]ed|described|displayed|written)\s+(?:here\s+)?(?:as|using|by|with|in)\b|\b(?:data|values|variables|numbers|results|characteristics)\s+(?:are|were)\s+(?:the\s+)?(?:means?|medians?)\b/i;
export function saidOfNumbers(pages) {
  const l = readSentences(pages).filter(s => s.section !== 'intro' && s.section !== 'discussion' && s.section !== 'end' && s.text.length < 420 && WRITES.test(s.text) && /\b(?:means?|medians?)\b/i.test(s.text) && /\bSDs?\b|\bS\.D\.|standard (?:deviation|error)|\bSEM?\b|IQR|quartile|\branges?\b/i.test(s.text) && (s.text.match(/\d+/g) || []).length < 5 && !/\bdifferences?\b[^.;]{0,30}\b(?:presented|expressed|reported|shown|given|described)|mean differences?|et al\b|\b(?:tables?|fig(?:ure)?s?)\s*S?\d/i.test(s.text));
  return [...new Set(l.map(s => s.text))].slice(0, 6).join(' … ');
}

// ---- 2. the results in a sentence
const N = '(?<![\\p{L}\\d.,·/])[−–-]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:[.·]\\d+)?', PM = '\\s?(?:±|\\+\\s?/?\\s?[-−–])\\s?', W = '(?!(?:and|or|in|of|the|with|for|to|was|were|at|vs|versus|than|by|had|is|are)\\b)[%°\\p{L}µμ][\\p{L}µμ%²³/·⁻¹]{0,18}', UNITS = `(?:\\s?${W})?(?: ${W}){0,3}?`;
const SHAPES = [
  ['pm', new RegExp(`${N}${UNITS}${PM}\\d+(?:[.·]\\d+)?(?:\\s?%)?`, 'gu')],
  ['of', new RegExp(`${N}\\s?[([]\\s?\\d+(?:[.·]\\d+)?\\s?%\\s?[)\\]] (?:\\p{L}+ )?(?:out )?of (?:the )?\\d+(?![.·]\\d|\\d)|${N}\\s?(?:/|(?:out )?of(?: the)?)\\s?\\d+(?![.·]\\d|\\d)(?:(?: \\p{L}+)?\\s?[([]\\s?\\d+(?:[.·]\\d+)?\\s?%?\\s?[)\\]]|, \\d+(?:[.·]\\d+)?\\s?%(?!\\s?CI))?`, 'gu')],
  ['bracket', new RegExp(`${N}${UNITS}\\s?[([](?=[^()[\\]]*\\d)[^()[\\]]{1,90}(?:\\[[^()[\\]]*\\][^()[\\]]*|\\([^()[\\]]*\\)[^()[\\]]*)?[)\\]]`, 'gu')],
  ['pct', new RegExp(`${N}\\s?%(?!\\s?(?:CI|C\\.I|confidence|credible|power|limits?|[:(]?\\s?[−–-]?\\d+[.·]?\\d*\\s?(?:[–,-]|to)))`, 'gu')],
];
const RATIO2 = /\b(?:a?[HOR]R|IRR|W?MD|SMD|AUC)\b[^.;]{0,60}$/;
const RATIO = /\b(?:(?:hazard|odds|risk|rate) ratios?|relative risks?|mean differences?|differences?|Cohen|effect size|β|regression|coefficient|correlation|r\s?=|kappa|sensitivity|specificity|reduction of|estimate[ds]?)\b[^.;]{0,60}$/i;
const JUNK = /\b(?:sample size|powered?|alpha|type I|two-sided|significance level|drop-?out rate|attrition|assum(?:ed|ing|ption)|calculated that|previous(?:ly)? (?:stud|report|publish)|G\*Power|considered (?:statistically )?significant|statistically significant (?:at|if|when))/i;
const STATWORDS = /\b(?:SDs?|SEM?|IQR|CI|confidence|credible|intervals?|inter-?quartile|range|standard|deviations?|errors?|means?|medians?|min(?:imum)?|max(?:imum)?|from|to|and|of|out|n|no|patients|participants|people|women|men|years?|months?|weeks?|days?|hours?|min|points?|mm|cm|mg|kg|ml)\b/gi;
// "a reduction of 27% (95% CI …)": how much something changed, or a survival estimate. Neither is a number of people.
const CHANGE = /\b(?:reductions?|decreas\w+|increas\w+|declin\w+|improvements?|chang\w+|gain|loss)\b[^().;]{0,45}$/i;
const notPeople = (s, p) => /%/.test(p.text) && !/±/.test(p.text) && (/^\s*[−–-]/.test(p.text) || /\bmargins?\b[^.;]{0,30}$/i.test(s.slice(0, p.from)) || BY.test(s.slice(Math.max(0, p.from - 70), p.from)) || CHANGE.test(s.slice(Math.max(0, p.from - 60), p.from)) || /\d\s?%?\s*(?:to|–)\s*$/.test(s.slice(0, p.from))
  || /^\s*(?:\p{L}+ )?(?:reduction|decrease|increase|decline|improvement|change|higher|lower|more|less|greater|fewer|margin)\b/iu.test(s.slice(p.to)) || /^\s*[([]\s*(?:\d+\s?%\s?CI|\d+ events?\b)/i.test(s.slice(p.to)));
const BY = /\b(?:by|less than|more than|greater than|at least|threshold of|reduction\b.{0,40}\bof|increase\b.{0,40}\bof)(?: (?:about|almost|nearly|around|approximately|up to|more than|at least|over))?\s*$/i;
const cites = s => /\bet al\b|\[\d+(?:\s?[,–-]\s?\d+)*\]/.test(s);
const VS = /\b(?:vs\.?|versus|compared (?:with|to)|than|as against|whereas|while|and|in contrast to|but|karşı)\b|[,;]/i;
const nums = s => (s.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/·/g, '.').match(/\d+(?:\.\d+)?/g) || []).map(Number);

function spansIn(s) {
  const got = [];
  for (const [shape, re] of SHAPES) for (const m of s.matchAll(re)) {
    const from = m.index, to = from + m[0].length, inside = /[([]([^()[\]].*)[)\]]$/.exec(m[0])?.[1] || '';
    if (got.some(g => from < g.to && to > g.from)) continue;
    if (shape === 'bracket') {
      // A CI or a range belongs to what stands in front of it: its limits are never results of their own.
      const ci = /\bCIs?\b|C\.I\.|confidence|credible/i.test(inside), pct = /%/.test(m[0].replace(/\b\d\d(?:\.\d)?\s?%\s?(?=CI|C\.I|confidence|credible)/gi, ' '));
      if (/^\d\d\s?%\s?(?:CI|C\.I|confidence|credible)/i.test(m[0])) { got.push({ from, to, shape: 'skip' }); continue; } if (/\b(?:vs|versus)\b/i.test(inside)) continue;   // "(8% vs. 14%, RR 0.57, 95% CI …)": the two results stand inside
      if (pct ? (ci || /\d\s?%?\s?[–-]\s?\d|\d\s?%? to /.test(inside)) && !LIMITS.test(m[0]) : ci && centreOf(s.slice(0, from)) !== 'mean' && !/\bmean/i.test(m[0])) { got.push({ from, to, shape: 'skip' }); continue; }
      const rest = inside.replace(STATWORDS, ' '); if (letters(rest) > 3 || /\b(?:vs|versus)\b/i.test(inside) || !/(?<![\p{L}\d])[−–-]?\d/u.test(rest)) continue;
      if (/\b(?:tables?|fig(?:ure)?s?|supplement\w*|appendix|ref|version|NCT|day|week|month|visit|group|step)\b/i.test(inside) || /^\s*(?:p|P)\s*(?:-?value)?\s*[=<>≤≥]/.test(inside) || /^\s*n\s*=\s*\d+\s*$/i.test(inside) && !/%/.test(m[0]) || (/^\s*\d+(?:\s?[,–-]\s?\d+)*\s*$/.test(inside) && m[0].trimEnd().endsWith(']')) || /[<>≤≥]/.test(inside) && !/\d\s?%|CI|IQR|SD/.test(inside)) continue;
      if (/^\s*(?:19|20)\d\d/.test(m[0]) || /^\s*(?:19|20)\d\d\s*$/.test(inside) || (/^\s*\d+\s*$/.test(inside) && !/%/.test(m[0]) && !/\b(?:mean|median|SD)\b/i.test(s.slice(0, from)))) continue;
    }
    if (shape === 'of' && (/^\s*\d+\s?\/\s?\d+/.test(m[0]) && /^\s*(\d+)\s?\/\s?(\d+)/.exec(m[0]).slice(1).reduce((a, b) => +a > +b) || /^\d+\/\d+\/\d+/.test(s.slice(from)))) continue;
    got.push({ from, to, shape, text: m[0] });
  }
  return got.filter(g => g.shape !== 'skip').sort((a, b) => a.from - b.from);
}
// What stands before a result: is it a mean, a median, a comparison of two groups?
const centreOf = before => { const l = [...before.matchAll(/\b(means?|averaged?|medians?)\b(?!\s+(?:follow|age\b|duration of follow))/gi)].at(-1); return l ? (/^med/i.test(l[1]) ? 'median' : 'mean') : ''; };
const LIMITS = /^([−–-]?[\d.·]+)\s?%\s?[([]\s?(?:(?:9\d\s?%\s?(?:CIs?|C\.I\.|confidence intervals?)|IQRs?|inter-?quartile range|range)\s?[:,=]?\s?)?([−–-]?[\d.·]+)\s?%?(?:\s?[,;–-]\s?|\s+to\s+)([−–-]?[\d.·]+)\s?%?\s?[)\]]$/i;
function readSpan(s, x, answers, n, after, known = n) {
  const before = s.slice(0, x.from), centre = /\bmean|median/i.test(x.text) ? '' : centreOf(before), limits = LIMITS.exec(x.text);
  // "39.9% (39.2%, 40.6%)" is a mean or a median that is measured in percent, with its CI or IQR. Without either word it could be a rate from a model, so it is not turned into people.
  if (limits) { if (!centre) return { kind: 'event', no: 'none' }; const level = /\b(9\d)\s?%\s?(?:CIs?\b|C\.I|confidence)/i.exec(s)?.[1]; return settle(readPaper(`${centre} ${limits[1]} (${centre === 'median' ? (/\brange\b/i.test(s) && !/inter-?quartile|IQR/i.test(s) ? '' : 'IQR ') : level ? `${level}% CI ` : ''}${limits[2]}, ${limits[3]})`, { answers: { comma: 'thousand', ...answers } }), false, n); }
  // "Mean HbA1c was 7.5%" is not a number of people; "a mean of 12 weeks, 14% of patients …" is.
  if (x.shape === 'pct' && centre && !/\b(?:patients|participants|people|persons|women|men|children|infants|subjects|cases|occurred|incidence|rates?|proportion|events?|responders?)\b/i.test(before.slice(before.search(/\b(?:mean|average|median)\w*\b(?!.*\b(?:mean|average|median))/i)))) return { kind: 'mean', no: 'spread' };
  const event = x.shape === 'of' || x.shape === 'pct' || (/%/.test(x.text) && !/±|\bCI\b|IQR|SD/.test(x.text));
  const label = !event && !/\b(?:SD|SE|SEM|CI|IQR|range)\b/i.test(x.text) ? /[([]\s*(?:mean|median)?\s*(?:±|[(,/])?\s*(SD|SEM?|IQR|range|95% CI)\s*[)\]]/i.exec(s)?.[1] || (/±/.test(x.text) && (/±\s*(SD|SEM?)\b/i.exec(after) || /±\s*(SD|SEM?)\b/.exec(s))?.[1]) : '';
  const sure = isShare(x.text.replace(/%/g, ''), known), text = `${!event && centre ? `${centre}${label ? ` (${label})` : ''} ` : ''}${(/±/.test(x.text) ? x.text.replace(/%/g, '') : x.text).replace(/^(\S+)\s?[([]\s?([\d.·]+)\s?%\s?[)\]].* of (?:the )?(\d+)$/, '$1/$3 ($2%)').replace(/, ([\d.·]+\s?%)$/, ' ($1)')}`;
  const r = readPaper(text, { answers: { comma: 'thousand', ...answers, ...(sure ? { par: 'pct' } : {}) } });
  return settle(r, event, n);
}
function settle(r, event, n) {
  if (r.state !== 'ok') return r.state === 'ask' ? { kind: 'mean', ask: r } : { kind: event ? 'event' : 'mean', no: r.code };
  const kind = ['event', 'count', 'pct'].includes(r.type) ? 'event' : 'mean', c = toCell(r, kind, n), y = asPrinted(r, kind, n), keep = y.cell?.raw ? { keep: { cell: y.cell, how: [], by: '', notes: y.notes } } : {};
  if (y.code && c.needs) return { kind, no: y.code };
  return c.cell ? { kind, cell: c.cell, how: c.how, by: c.by, notes: c.notes, ...keep } : c.needs ? { kind, needs: 'n', about: c.about, ...keep } : { kind, no: c.code };
}

// ---- 3. whose result it is
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GENERIC = /^(?:study|treatment|treated|intervention|experimental|active|standard|test|case|usual|routine|new|the)$/i;
function armFinder(arms) {
  const words = arms.map(a => {
    const short = tidy(a.name).split(' ').slice(0, 2).join(' '), alone = short !== a.name && short.length > 3 && !GENERIC.test(short) && arms.every(b => b === a || !armKey(b.name).startsWith(armKey(short)));
    // "the drug group" is the group "New drug", when no other group has that word.
    const tail = /\s(\p{L}{4,})$/u.exec(a.name)?.[1], own = tail && arms.every(b => b === a || !b.name.toLowerCase().includes(tail.toLowerCase())) ? [new RegExp(`(?<!\\p{L})${tail} (?:groups?|arms?)\\b`, 'giu')] : [];
    const base = tidy(a.name.replace(/\b(?:the|groups?|arm)\b/gi, ' ')), names = [a.name, base, ...(alone ? [short] : [])].filter(x => x.length > 1 || /^[A-Z\d]$/.test(x));
    // One letter or a number needs "group" beside it.
    return { ...a, res: [...[...new Set(names)].map(x => (/^[A-Z\dIV]{1,3}$/.test(x) && x.length < 2 || /^\d+$/.test(x) ? new RegExp(`\\b(?:group|arm)s?\\s+${escape(x)}\\b`, 'gi') : GENERIC.test(x) ? new RegExp(`\\b${escape(x)}(?: (?:groups?|arms?)\\b|(?= and (?:the )?\\p{L}+ (?:groups|arms)\\b))`, 'giu') : new RegExp(`(?<![\\p{L}\\d])${escape(x).replace(/[-\s]+/g, '[-\\s]*')}(?![\\p{L}\\d])`, /^[A-Z\d+-]{2,6}$/.test(x) ? 'gu' : 'giu'))), ...own] };
  });
  const plain = [['control', /\bcontrols?(?: (?:group|arm|participants|patients))?\b/gi], ['placebo', /\bplacebo(?: (?:group|arm))?\b/gi], ['intervention', /\b(?:intervention|experimental|treatment|study) (?:group|arm)\b/gi]].filter(([k]) => !arms.some(a => armKey(a.name) === k));
  return s => {
    const hits = []; for (const a of words) for (const re of a.res) for (const m of s.matchAll(re)) hits.push({ from: m.index, to: m.index + m[0].length, arm: a.name, key: armKey(a.name), n: a.n });
    if (!hits.length) for (const [k, re] of plain) for (const m of s.matchAll(re)) hits.push({ from: m.index, to: m.index + m[0].length, arm: tidy(m[0]), key: k, n: '' });
    return hits.sort((a, b) => a.from - b.from || b.to - a.to).filter((h, i, l) => !l.slice(0, i).some(g => h.from < g.to && h.to > g.from));
  };
}
// The results that belong together: "12% vs 5%", or as many as the groups the sentence names.
function together(s, spans, hits, usual, inner = false) {
  const kinds = new Set(hits.map(h => h.key)).size, out = []; let cur = [];
  const shape = x => (x.shape === 'pm' ? 'pm' : /%/.test(x.text) || x.shape === 'of' ? 'share' : 'bracket');
  // "30.4 ± 13.8 U (0.38 ± 0.15 U/kg)": the same result again in another unit. Those in brackets belong together.
  const again = spans.filter((x, i) => i && /^\s?[^\s()[\].,;]{0,12}(?: [^\s()[\].,;]{1,10})?\s?[([]\s*$/.test(s.slice(spans[i - 1].to, x.from)) && shape(spans[i - 1]) === shape(x));
  if (again.length && !inner) return [...together(s, spans.filter(x => !again.includes(x)), hits, usual, true), ...together(s, again, hits, usual, true)].sort((a, b) => a[0].from - b[0].from);
  spans.forEach(x => {
    const p = cur.at(-1), mid = p && s.slice(p.to, x.from), linked = p && shape(p) === shape(x) && mid.length < 170 && VS.test(mid) && cur.length < Math.max(2, kinds, usual) && !/;\s/.test(mid.replace(/;\s*p\s?[=<].*/i, '')); if (linked) cur.push(x); else { if (cur.length) out.push(cur); cur = [x]; }
  });
  if (cur.length) out.push(cur); return out;
}
function whose(s, group, hits, groups) {
  const all = group.length, first = group[0].from, last = group.at(-1).to, prev = Math.max(0, ...groups.filter(g => g.at(-1).to <= first).map(g => g.at(-1).to)), next = Math.min(s.length, ...groups.filter(g => g[0].from >= last).map(g => g[0].from));
  const seq = l => l.filter((h, i) => h.key !== l[i - 1]?.key), near = seq(hits.filter(h => h.from >= prev && h.to <= (groups.length > 1 ? next : s.length)));
  const fits = l => l.length === all && new Set(l.map(h => h.key)).size === all;
  if (all === 1) { const only = new Set(hits.map(h => h.key)).size === 1 && !/\b(?:than|compared|versus|vs)\b/i.test(s) ? hits[0] : null; return [only]; }
  if (fits(near)) return near; const before = seq(hits.filter(h => h.to <= first)); if (fits(before)) return before; const whole = seq(hits); if (fits(whole)) return whole;
  return group.map(() => null);
}

// "The incidence of hypotension was lower in …" → "incidence of hypotension", to start the outcome's name from.
function nameFrom(s, from, hits) {
  const lead = s.slice(0, from).split(/[;:]\s|\)\s*,?\s*(?:and|while|whereas)\s/).at(-1).replace(/^(?:\s*(?:however|moreover|in addition|additionally|furthermore|overall|finally|similarly|also|and|results|at|after|in|on|during|among|by|for)\b[^,]{0,70},)+\s*/i, '');
  const m = /^\s*(?:there (?:was|were) (?:an? |no )?)?(?:the )?((?:[^\s,()]+ ){0,8}?[^\s,()]+)\s+(?:was|were|is|are|occurred|did|decreased|increased|improved|dropped|rose|fell|reduced|had been|differed|averaged)\b/i.exec(lead); if (!m) return '';
  const x = tidy(m[1]).replace(/^(?:(?:LS|least[- ]squares?|mean|median|average|total|overall)\s(?!score)|(?:±|\(?\s?SDs?\b\)?|\(?\s?SEM?\b\)?)\s?)+/i, '').replace(/^(?:means?|medians?)?\s?(?:at|after|in|for|of|on)\b.*/i, '').replace(/\s+(?:in|of) (?:the )?(?:patients|participants|both groups)$/i, ''); return x.length > 2 && x.length < 70 && letters(x) > 2 && !hits.some(h => armKey(x).includes(h.key)) && !/^(?:this|that|these|those|most|corresponding|all|both)\b|\b(?:who|which|that)$/i.test(x) && !/^(?:we|they|it|this|these|which|who|that|patients|participants|there|significant\w*)$/i.test(x) ? x[0].toUpperCase() + x.slice(1) : '';
}

// "at 3 months", nearest to the result.
const WHEN = /\b(?:at|after|within|by|until) (?:the )?(?:\d+(?:st|nd|rd|th)?|one|two|three|four|six|eight|twelve|baseline|discharge|follow-?up)(?:[ -](?:h|hours?|min(?:utes)?|days?|weeks?|months?|years?)\b)?(?: (?:after|follow-?up|post)\b)?|\b(?:at )?(?:baseline|discharge)\b/gi;
function timeIn(s, from, to) { const l = [...s.matchAll(WHEN)].filter(m => !/\d$/.test(m[0]) || /\d(?:st|nd|rd|th)$/.test(m[0])).map(m => [Math.min(Math.abs(m.index - to), Math.abs(from - m.index)), m[0].replace(/^(?:at|after|within|by|until) (?:the )?/i, '')]).sort((a, b) => a[0] - b[0]); return l[0]?.[0] < 140 ? l[0][1] : ''; }

export function findInText(pages, read, answers = {}) {
  const tables = read.tables, find = armFinder(read.arms), out = [], cells = tables.flatMap(t => t.rows.flatMap(r => [...r.cells.filter(Boolean).map(c => new Set(nums(c.text))), new Set(r.cells.filter(Boolean).flatMap(c => nums(c.text)))]));
  const many = tables.flatMap(t => t.results.map(r => r.arms.filter(a => !a.all).length)).filter(n => n > 1).sort((a, b) => a - b), usual = Math.min(many[many.length >> 1] || 2, 6);
  const rowSets = tables.flatMap(t => t.rows.map(r => r.cells.filter(Boolean).map(c => new Set(nums(c.text)))));
  for (const [k, x] of readSentences(pages, tables).entries()) {
    const s = x.text; if (['intro', 'end', 'side'].includes(x.section) || JUNK.test(s) || s.length > 1500 || letters(s) < 30 || /\btable\s\d+\s?[:.|]\s?\p{Lu}/iu.test(s) || nums(s).length * 7 > letters(s) + 28 || (x.section === 'discussion' && cites(s))) continue;
    const hits = find(s), masked = hits.reduce((t, h) => t.slice(0, h.from) + '¤'.repeat(h.to - h.from) + t.slice(h.to), s), spans = spansIn(masked).filter(p => (/^[\s)]*(?:vs\b|versus\b)/i.test(s.slice(p.to)) || ![RATIO, RATIO2].some(q => q.test(s.slice(Math.max(0, p.from - 70), p.from)))) && !notPeople(s, p) && !/^\s*(?:Hz|mmHg|m[lL]|mg)\b/.test(s.slice(p.to)) && !/\b(?:Hz|mmHg)\b/.test(p.text) && (p.shape !== 'pct' || hits.length || /\bvs\.?|versus|compared/i.test(s)));
    // Results with nothing but a space between them are a table or a figure, not a sentence.
    if (!spans.length || spans.some((p, i) => i && !s.slice(spans[i - 1].to, p.from).trim()) || (x.section === 'methods' && !hits.length)) continue; const groups = together(s, spans, hits, usual);
    for (const g of groups) {
      const who = whose(s, g, hits, groups), said = g.map((p, i) => readSpan(s, p, answers, '', s.slice(p.to), who[i]?.n || '').cell?.n || who[i]?.n || ''), arms = g.map((p, i) => ({ arm: who[i]?.arm || '', key: who[i]?.key || '', n: said[i], text: p.text, from: p.from, to: p.to, ...readSpan(s, p, answers, said[i], s.slice(p.to), who[i]?.n || ''), with: n => readSpan(s, p, answers, n, s.slice(p.to), who[i]?.n || '') }));
      const page = x.at[g[0].from]?.page ?? x.page, no = /^(\d+)\s?(?:\/|of)\s?(\d+)$/.exec(g[0].text); if (no && +no[2] === pages.length && Math.abs(no[1] - page - 1) < 2) continue;   // "8 / 15", a page number
      if (arms.every(a => a.no) || (x.section === 'methods' && !(arms.length > 1 && arms.every(a => a.arm)))) continue;
      const list = arms.map(a => nums(a.text)), inTable = rowSets.some(row => list.every(l => row.some(c => l.every(v => c.has(v))))) || (list.every(l => l.length > 1) && list.every(l => cells.some(c => l.every(v => c.has(v)))));
      out.push({ id: k, text: s, at: x.at, page, section: x.section, inTable, name: nameFrom(s, g[0].from, hits), time: timeIn(s, g[0].from, g.at(-1).to), kind: arms.find(a => !a.no).kind, arms });
    }
  }
  return once(out);
}
// The abstract, the results and the discussion often repeat a result. It is shown once, where most of its groups are known.
function once(list) {
  const by = new Map(), known = f => f.arms.filter(a => a.arm).length;
  for (const f of list) {
    const k = f.arms.length < 2 && !f.arms[0].arm && nums(f.arms[0].text).length < 2 ? `${f.id}|${f.arms[0].from}` : f.arms.map(a => nums(a.text).join(',')).join('|'), was = by.get(k); if (!was) { by.set(k, { ...f, also: [] }); continue; }
    const [keep, drop] = known(f) > known(was) || (known(f) === known(was) && !was.name && f.name) ? [f, was] : [was, f]; by.set(k, { ...keep, inTable: keep.inTable || drop.inTable, also: [...new Set([...was.also, drop.page])].filter(p => p !== keep.page) });
  }
  return [...by.values()].sort((a, b) => a.id - b.id || a.arms[0].from - b.arms[0].from);
}
