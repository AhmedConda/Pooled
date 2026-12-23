// The extraction report: where every number in the extraction table came from, as a Word file for the Methods section
// and for reviewers. It says only what the table holds. What was not recorded is called not recorded.
// No page code here; assets/extract-page.js has the button, and tests/report.html the cases.
//
// provenance(p, opts) → { summary: [sentences], unsourced: [rows], outcomes: [{ label, rows }] }
//   A row is one arm at one time point: { outcome, study, time, arm, numbers: [[name, value]], page, place, quote, sourced, method, assumptions, checks, dates }
// opts: { arm: an arm's name for the reader, t: translate, lang, today: 'YYYY-MM-DD' }
import { KEYS, filled, sourced, refOf, today } from './extract.js';
import { readNumber } from './convert-page.js';
import { CHECKS, runChecks } from './checks.js';
import { zip, xmlText as x, labelOf } from './export.js';
import { waiting, rawText } from './printed.js';

export const REPORT_NAME = 'pooled-extraction-report.docx';
const LABEL = { mean: 'Mean', sd: 'SD', n: 'n', event: 'Events', lower: 'Lower 95% CI', upper: 'Upper 95% CI', raw: 'As printed' };
const plain = s => String(s ?? '').replace(/[\u2066-\u2069\u200e\u200f]/g, '').trim();
const opt = o => { const t = o?.t || ((s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m))); return { arm: a => a.name, lang: 'en', today: today(), ...o, sep: o?.lang === 'ar' ? '، ' : ', ', t: (s, v) => plain(t(s, v)) }; };

export function provenance(p, opts) {
  const { arm, t, sep, ...rest } = opt(opts), flags = runChecks(p, { arm, t, ...rest }), all = [], outcomes = [];
  const entry = (r, a, k) => { const e = p.dated?.[`${r.id}/${a.id}/${k}`]; return e && e.v === (k === 'raw' ? rawText(r.cells[a.id].raw) : r.cells[a.id][k]) ? e : null; };
  const day = e => (/^\d{4}-\d\d-\d\d$/.test(e?.on) ? e.on : null);
  for (const o of p.outcomes) {
    const label = plain(labelOf(p, o, t)), ref = refOf(p, o), rows = [];
    for (const r of p.rows.filter(r => r.outcome === o.id)) for (const a of p.arms.filter(a => filled(r.cells[a.id]))) {
      const c = r.cells[a.id], s = c.src || {}, wait = waiting(c), keys = [...(wait ? ['raw'] : []), ...KEYS[o.kind].filter(k => c[k])]; if (!keys.length) continue;
      const name = k => (k === 'est' ? o.sm : t(LABEL[k])), shown = k => plain(k === 'raw' ? rawText(c.raw, t) : c[k]), days = keys.map(k => day(entry(r, a, k))), odd = keys.filter(k => k !== 'raw' && typeof readNumber(c[k], k === 'n' || k === 'event') !== 'number' || !Number.isFinite(readNumber(c[k], k === 'n' || k === 'event')));
      rows.push({
        outcome: label, study: plain(r.study) || t('No study name'), time: plain(r.time), arm: ref ? t('{e} vs {c}', { e: plain(arm(a)), c: plain(arm(ref)) }) : plain(arm(a)), ratio: o.kind === 'ratio', numbers: keys.map(k => [name(k), shown(k)]), wait,
        page: plain(s.page), place: plain(s.place), quote: plain(s.quote), sourced: sourced(c), by: plain(s.by), graph: !!s.fig, r: s.ra ? plain(s.r) : null, days,
        method: [c.raw && !wait ? t('The paper prints: {x}.', { x: rawText(c.raw, t) }) : '', plain(s.how) || (s.by ? plain(s.by) : ''), s.r && s.s0 && s.s1 ? t('Baseline: mean {m0}, SD {s0}. Final: mean {m1}, SD {s1}. r = {r}.', { m0: s.m0, s0: s.s0, m1: s.m1, s1: s.s1, r: s.r }) : '', plain(s.agreed)].filter(Boolean),
        assumptions: [s.ra && t('r = {r} was assumed, not taken from a study.', { r: s.r }), /^Luo/.test(s.by || '') && t('These formulas assume data that are close to a normal distribution.'), s.skew && t('The median and its limits looked skewed (Shi 2023 test).'), s.by === '% × n' && t('The number of events was rounded to a whole number.')].filter(Boolean),
        checks: [...flags.filter(f => f.cells.some(q => q[0] === r.id && (!q[1] || q[1] === a.id))).map(f => `${t(CHECKS[f.code].title)}: ${t(...f.text)} ${f.kept ? t('Kept: {reason}', { reason: f.kept }) : t('Still open.')}`), ...(odd.length ? [t('Pooled could not read: {list}', { list: odd.map(k => c[k]).join('; ') })] : [])],
        dates: days.every(d => !d) ? [t('Not recorded')] : new Set(days).size === 1 ? [days[0]] : keys.map((k, i) => `${name(k)}: ${days[i] || t('not recorded')}`),
      });
    }
    if (rows.length) { outcomes.push({ label, rows }); all.push(...rows); }
  }
  return { outcomes, unsourced: all.filter(r => !r.sourced), summary: all.length ? summary(p, all, outcomes, flags, t, sep) : [] };
}

// Sentences to paste into a Methods section, with counts taken from the table.
function summary(p, all, outcomes, flags, t, sep) {
  const count = l => l.reduce((n, r) => n + r.numbers.length, 0), n = count(all), of = all.length, by = new Map(), out = [];
  const studies = new Set(p.rows.filter(r => r.study && p.arms.some(a => filled(r.cells[a.id]))).map(r => r.study)).size;
  out.push(t('Outcome data were recorded in the Pooled extraction table (studies: {s}; outcomes: {o}; numbers: {n}).', { s: studies, o: outcomes.length, n }), t('A source (page, table, figure or quoted text) was recorded for {k} of {n} numbers.', { k: count(all.filter(r => r.sourced)), n }));
  for (const r of all) if (r.by) { const k = /^r = /.test(r.by) ? t('change from baseline and final values') : r.by; by.set(k, (by.get(k) || 0) + 1); }
  const worked = all.filter(r => r.by).length, graphs = all.filter(r => r.graph).length, assumed = all.filter(r => r.r !== null), days = all.flatMap(r => r.days).filter(Boolean).sort(), kept = flags.filter(f => f.kept).length;
  if (worked) out.push(t(all.some(r => r.ratio) ? 'A result here is the data of one arm, or one ratio between two arms, at one time point. Pooled worked out {k} of {n} results from other statistics: {list}.' : 'A result here is the data of one arm at one time point. Pooled worked out {k} of {n} results from other statistics: {list}.', { k: worked, n: of, list: [...by].map(([m, k]) => `${m} (${k})`).join(sep) }));
  const wait = all.filter(r => r.wait).length; if (wait) out.push(t('Results kept as the paper prints them, not converted and not in an analysis: {k} of {n}.', { k: wait, n: of }));
  if (graphs) out.push(t('Results read from a graph: {k} of {n}.', { k: graphs, n: of }));
  if (assumed.length) out.push(t('The correlation between baseline and final values was assumed for {k} of {n} results ({list}).', { k: assumed.length, n: of, list: [...new Set(assumed.map(r => `r = ${r.r}`))].join(sep) }));
  out.push(flags.length ? t('Warnings from the automatic checks in Pooled: {n} (kept with a written reason: {k}; still open: {o}).', { n: flags.length, k: kept, o: flags.length - kept }) : t('The automatic checks in Pooled gave no warnings.'));
  if (days.length) out.push(days[0] === days.at(-1) ? t('Numbers were entered or last changed on {a}.', { a: days[0] }) : t('Numbers were entered or last changed from {a} to {b}.', { a: days[0], b: days.at(-1) }));
  if (days.length < n) out.push(t('No date was recorded for {k} of {n} numbers.', { k: n - days.length, n }));
  return out;
}

// ---- the Word file
export function toDOCX(p, opts) {
  const o = opt(opts), { t, sep } = o, rtl = o.lang === 'ar', d = provenance(p, o), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org', W = `xmlns:w="${M}/wordprocessingml/2006/main"`, R = `${M}/officeDocument/2006/relationships`;
  // In an Arabic file, Latin words and numbers are runs of their own, so a minus sign or a study name keeps its direction.
  const arabic = s => /\p{Script=Arabic}/u.test(s), split = s => (rtl && arabic(s) ? s.split(/((?:[-−](?=\d))?[%A-Za-z0-9](?:(?:(?![.,:;] )[^\p{Script=Arabic}،؛()])*[A-Za-z0-9%√])?)/u).filter(Boolean) : [s]);
  const run = (s, b) => split(String(s).replace(/[\u2066-\u2069\u200e\u200f]/g, '')).map(q => { const right = rtl && (arabic(q) || !/[\p{L}\p{N}]/u.test(q)); return `<w:r>${b || right ? `<w:rPr>${b ? '<w:b/><w:bCs/>' : ''}${right ? '<w:rtl/>' : ''}</w:rPr>` : ''}${q.split(/\r?\n/).map(l => `<w:t xml:space="preserve">${x(l)}</w:t>`).join('<w:br/>')}</w:r>`; }).join('');
  const para = (runs, style = '', b = false) => `<w:p>${style || rtl ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${rtl ? '<w:bidi/>' : ''}</w:pPr>` : ''}${[runs].flat().map(s => run(s, b)).join('')}</w:p>`;
  const table = (cols, rows) => `<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/>${rtl ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${cols.reduce((n, c) => n + c[1], 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${cols.map(c => `<w:gridCol w:w="${c[1]}"/>`).join('')}</w:tblGrid>${
    [cols.map(c => [t(c[0])]), ...rows].map((cells, i) => `<w:tr><w:trPr><w:cantSplit/>${i ? '' : '<w:tblHeader/>'}</w:trPr>${cells.map((c, j) => `<w:tc><w:tcPr><w:tcW w:w="${cols[j][1]}" w:type="dxa"/>${i ? '' : '<w:shd w:val="clear" w:color="auto" w:fill="EDEFF2"/>'}</w:tcPr>${(c.length ? c : ['']).map(q => para(q, 'Cell', !i)).join('')}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>${para('')}`;
  const numbers = r => r.numbers.map(([k, v]) => [`${k}: `, v]), time = r => [r.time || '–'];
  const source = r => (r.sourced ? [[r.page && t('p. {n}', { n: r.page }), r.place].filter(Boolean).join(sep), r.quote && `“${r.quote}”`].filter(Boolean) : [t('No source recorded')]);
  const body = [para(t('Data extraction report'), 'Title'), para(t('Made with Pooled on {date}', { date: o.today }), 'Note'), para(t('Summary for the Methods section'), 'Heading1')];
  if (!d.summary.length) body.push(para(t('The extraction table has no numbers yet.')));
  else {
    body.push(para(d.summary.join(' ')), para(t('Pooled does not record who extracted the data, or whether a second person checked it. Add that yourself.'), 'Note'), para(t('Numbers with no source'), 'Heading1'));
    body.push(d.unsourced.length ? para(t('No page, table, figure or quoted text was recorded for these numbers.')) + table([['Outcome', 3800], ['Study', 3200], ['Time point', 2600], ['Arm', 2600], ['Numbers', 2638]], d.unsourced.map(r => [[r.outcome], [r.study], time(r), [r.arm], numbers(r)])) : para(t('Every number has a recorded source.')));
    body.push(para(t('Every number and its source'), 'Heading1'), para(t('Dates are the day a number was entered or last changed. Numbers saved before Pooled kept dates have none.'), 'Note'));
    for (const g of d.outcomes) body.push(para(g.label, 'Heading2'), table([['Study', 1800], ['Time point', 1300], ['Arm', 1400], ['Numbers', 1500], ['Source', 2800], ['Method and assumptions', 2800], ['Checks', 1938], ['Entered or last changed', 1300]], g.rows.map(r => [[r.study], time(r), [r.arm], numbers(r), source(r), [...r.method, ...r.assumptions], r.checks, r.dates])));
  }
  const style = (id, name, ppr, rpr, base = 'Normal') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${base}"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`, size = n => `<w:sz w:val="${n}"/><w:szCs w:val="${n}"/>`, bold = '<w:b/><w:bCs/>';
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml', edge = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(e => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="B8BEC7"/>`).join('');
  return zip({
    '[Content_Types].xml': `${H}<Types xmlns="${M}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${type}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${type}.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="${type}.footer+xml"/></Types>`,
    '_rels/.rels': `${H}<Relationships xmlns="${M}/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${H}<Relationships xmlns="${M}/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${R}/footer" Target="footer1.xml"/></Relationships>`,
    'word/document.xml': `${H}<w:document ${W} xmlns:r="${R}"><w:body>${body.join('')}<w:sectPr><w:footerReference w:type="default" r:id="rId2"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/>${rtl ? '<w:bidi/>' : ''}</w:sectPr></w:body></w:document>`,
    'word/footer1.xml': `${H}<w:ftr ${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`,
    'word/styles.xml': `${H}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Arial"/>${size(22)}<w:lang w:val="${o.lang === 'tr' ? 'tr-TR' : 'en-GB'}" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${
      style('Title', 'Title', '<w:spacing w:after="60"/>', bold + size(36))}${style('Heading1', 'heading 1', '<w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/>', bold + size(28))}${style('Heading2', 'heading 2', '<w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/>', bold + size(24))}${style('Note', 'Note', '', `<w:color w:val="59616E"/>${size(20)}`)}${style('Cell', 'Cell', '<w:spacing w:before="20" w:after="20"/>', size(18))
      }<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="table" w:styleId="Grid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${edge}</w:tblBorders></w:tblPr></w:style></w:styles>`,
  });
}
