// Turns the extraction table into analyses, and those into a CSV file, an Excel file, an R script and
// rows for the Analyze page. No page code here; assets/extract-page.js has the buttons.
//
// analyses(p, opts) → [{ outcome, label, e, c, comparison, scn, rows: [{ row, study, time, use, why }] }]
//   One for each outcome and each arm compared with the control. c is null when there is one arm.
//   use: whether the row goes into the analysis. A study counts once; when it has several rows, the one
//   marked in the table (row.use) is taken, else the first.
//   why: what keeps a row out: 'time' (another row of the study is used), 'convert' (still as the paper prints it), 'missing', 'unread', 'sd0', 'small', 'events' or 'limits'
// opts: { arm: an arm's name for the reader, t: translate, control: the arm to compare with, subgroup: a study detail, csv: the name of the CSV file the R script reads }
import { KEYS, same, armOf, filled, refOf, infoOf, fieldsOf } from './extract.js';
import { readNumber } from './convert-page.js';
import { CHECKS, runChecks, rIn } from './checks.js';
import { change } from './convert.js';
import { waiting, rawText } from './printed.js';
import { modelCode, defaultsFor, KEEP_META8 } from './scenarios.js';

export const RS = [0.2, 0.5, 0.8];
export const CSV_NAME = 'pooled-extraction.csv';
const fill = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const plain = s => String(s ?? '').replace(/[\u2066-\u2069\u200e\u200f]/g, '').replace(/\s+/g, ' ').trim();
const num = (raw, k) => { const x = readNumber(raw ?? '', k === 'n' || k === 'event'); return typeof x === 'number' && Number.isFinite(x) ? x : null; };
const opt = o => ({ arm: a => a.name, t: fill, control: null, subgroup: '', csv: CSV_NAME, ...o });

const problem = (c, kind) => {
  if (waiting(c)) return 'convert';
  const v = {}; for (const k of KEYS[kind]) { const raw = String(c?.[k] ?? '').trim(); if (!raw) return 'missing'; v[k] = num(raw, k); if (v[k] === null) return 'unread'; }
  if (kind === 'ratio') return Object.values(v).some(x => x <= 0) ? 'unread' : v.lower >= v.upper || v.est < v.lower || v.est > v.upper ? 'limits' : null;
  if (!Number.isInteger(v.n) || v.n < 1 || v.sd < 0 || v.event < 0 || (kind === 'event' && !Number.isInteger(v.event))) return 'unread';
  if (kind === 'event') return v.event > v.n ? 'events' : null;
  return v.sd === 0 ? 'sd0' : v.n < 2 ? 'small' : null;
};
// An outcome's name, with its file when another file has the same one, and with what it holds when another outcome has the same name.
export function labelOf(p, o, t) {
  if (o.file && p.outcomes.some(x => x.file !== o.file && same(x.name) === same(o.name))) return `${labelOf({ ...p, outcomes: p.outcomes.filter(x => x.file === o.file) }, o, t)} (${o.file})`;
  const twin = o.kind !== 'mean' && p.outcomes.some(x => x !== o && same(x.name) === same(o.name)); return !twin ? o.name : o.kind === 'ratio' ? `${o.name} (${o.sm})` : t('{name} (events)', { name: o.name });
}
// arms: those with numbers
export function controlArm(arms, control) { return arms.find(a => a.id === control) || arms.find(a => armOf(a.name) === 1) || arms[1] || null; }

export function analyses(p, opts) {
  const { arm, control, t } = opt(opts), out = [];
  for (const o of p.outcomes) {
    const mine = p.rows.filter(r => r.outcome === o.id && r.study), has = (r, a) => filled(r.cells[a.id]), withData = p.arms.filter(a => mine.some(r => has(r, a)));
    const ratio = o.kind === 'ratio', paired = mine.some(r => p.arms.filter(a => has(r, a)).length > 1), base = ratio ? refOf(p, o) : paired ? controlArm(withData, control) : null, label = labelOf(p, o, t);
    for (const e of withData) {
      if (e === base) continue;
      const rows = mine.filter(r => has(r, e) || (base && !ratio && withData.length === 2 && has(r, base))); if (!rows.length) continue;
      const seen = new Map(); for (const r of rows) if (!seen.has(r.study) || (r.use && !seen.get(r.study).use)) seen.set(r.study, r);
      out.push({
        outcome: o, label: plain(label), e, c: base, comparison: plain(base ? t('{e} vs {c}', { e: arm(e), c: arm(base) }) : withData.length > 1 ? arm(e) : ''),
        scn: ratio ? 'generic' : base ? (o.kind === 'event' ? 'binary' : 'continuous') : o.kind === 'event' ? 'proportion' : 'mean',
        rows: rows.map(row => { const why = seen.get(row.study) !== row ? 'time' : problem(row.cells[e.id], o.kind) || (base && !ratio && problem(row.cells[base.id], o.kind)) || null; return { row, study: row.study, time: row.time, use: !why, why }; }),
      });
    }
  }
  return out;
}
// The studies with more than one row, to choose from.
export function choices(a) {
  const by = new Map(); for (const r of a.rows) by.set(r.study, [...(by.get(r.study) || []), r]);
  return [...by].filter(([, l]) => l.length > 1).map(([study, rows]) => ({ study, rows, at: rows.find(r => r.why !== 'time') }));
}
export function choose(p, id) {
  const row = p.rows.find(r => r.id === id); if (!row) return;
  for (const r of p.rows) if (r.outcome === row.outcome && r.study === row.study) delete r.use;
  row.use = 'yes';
}
// The columns of its sheet, and details of the studies, that split the studies of an analysis into groups: short, and shared by some.
export function groupings(p, a) {
  const rows = a.rows.filter(r => r.use).map(r => r.row);
  return fieldsOf(p, [a.outcome]).filter(f => { const v = rows.map(r => plain(infoOf(p, r, f))); const n = new Set(v.filter(Boolean)).size; return n > 1 && n < v.filter(Boolean).length && v.every(x => x.length <= 40); });
}

// ---- change scores whose r was assumed: the SD again at other values of r
const assumed = c => !!(c?.src?.ra && c.src.s0 && c.src.s1);
export const varies = a => a.outcome.kind === 'mean' && a.rows.some(r => [a.e, a.c].some(x => x && assumed(r.row.cells[x.id])));
function sdAt(c, r) {
  if (r == null || !assumed(c)) return num(c?.sd, 'sd');
  const x = change({ mean_base: 0, mean_final: 0, sd_base: num(c.src.s0), sd_final: num(c.src.s1), r }); return x.error ? num(c.sd, 'sd') : Number(x.sd.toPrecision(6));
}

// ---- one row, as named values
const COLS = { continuous: ['mean.e', 'sd.e', 'n.e', 'mean.c', 'sd.c', 'n.c'], binary: ['event.e', 'n.e', 'event.c', 'n.c'], mean: ['mean', 'sd', 'n'], proportion: ['event', 'n'], generic: ['est', 'lower', 'upper'] };
const ORDER = ['mean.e', 'sd.e', 'event.e', 'n.e', 'mean.c', 'sd.c', 'event.c', 'n.c', 'mean', 'sd', 'event', 'n', 'est', 'lower', 'upper'];
const numbers = (a, row, r) => Object.fromEntries(COLS[a.scn].map(k => { const [f, side] = k.split('.'), c = row.cells[(side === 'c' ? a.c : a.e).id]; return [k, f === 'sd' ? sdAt(c, r) : num(c?.[f], f)]; }));
const group = (p, row, field, t) => (field ? plain(infoOf(p, row, field)) || t('Not reported') : '');
function record(p, a, r, flags, o) {
  const { arm, t } = o, arms = [a.e, a.scn !== 'generic' && a.c].filter(Boolean), cell = x => r.row.cells[x.id] || {}, src = x => cell(x).src || {};
  const both = of => { const l = arms.map(of).map(plain); return l.length === 1 || l[0] === l[1] ? l[0] : arms.map((x, i) => l[i] && `${plain(arm(x))}: ${l[i]}`).filter(Boolean).join('; '); };
  const mine = flags.filter(f => f.cells.some(c => c[0] === r.row.id && (!c[1] || arms.some(x => x.id === c[1])))).map(f => `${t(CHECKS[f.code].title)}: ${t(...f.text)}${f.kept ? ` ${t('Kept: {reason}', { reason: f.kept })}` : ''}`);
  const odd = arms.flatMap(x => KEYS[a.outcome.kind].map(k => cell(x)[k]).filter((raw, i) => raw && num(raw, KEYS[a.outcome.kind][i]) === null)); if (odd.length) mine.push(t('Not read, left empty: {list}', { list: odd.join('; ') }));
  const out = { outcome: a.label, timepoint: plain(r.time), comparison: a.comparison, studlab: plain(r.study), ...(a.outcome.sm ? { sm: a.outcome.sm } : {}), ...numbers(a, r.row), subgroup: group(p, r.row, o.subgroup, t), analysis: r.use, ...(arms.some(x => cell(x).raw) ? { as_printed: both(x => (cell(x).raw ? rawText(cell(x).raw, t) : '')) } : {}),
    method: both(x => src(x).how || src(x).by), r_used: both(x => (a.outcome.kind === 'mean' ? src(x).r || rIn(`${src(x).how || ''} ${src(x).quote || ''}`) || '' : '')), flags: mine.map(plain).join(' | '),
    source: both(x => [src(x).page && t('p. {n}', { n: src(x).page }), src(x).place, src(x).quote && `"${src(x).quote}"`].filter(Boolean).join(', ')) };
  if (varies(a)) for (const v of RS) { const n = numbers(a, r.row, v); for (const k of COLS[a.scn]) if (/^sd/.test(k)) out[`${k}_r${v}`] = n[k]; }
  return out;
}
const records = (p, o) => { const flags = runChecks(p, o); return analyses(p, o).map(a => ({ a, list: a.rows.map(r => record(p, a, r, flags, o)) })); };
const INFO = ['subgroup', 'analysis', 'method', 'r_used', 'flags', 'source'];
const printed = all => (all.some(r => 'as_printed' in r) ? ['as_printed'] : []);
const extras = all => [...new Set(all.flatMap(Object.keys))].filter(k => /_r0/.test(k));
const columns = (all, scns) => ['outcome', 'timepoint', 'comparison', 'studlab', ...(scns.includes('generic') ? ['sm'] : []), ...ORDER.filter(k => scns.some(s => COLS[s].includes(k))), ...extras(all), ...printed(all), ...INFO];

// ---- CSV: one long table. Blank means no value.
export function toCSV(p, opts) {
  const o = opt(opts), l = records(p, o), all = l.flatMap(x => x.list), cols = columns(all, l.map(x => x.a.scn));
  const q = v => { if (v === null || v === undefined) return ''; if (typeof v !== 'string') return typeof v === 'boolean' ? String(v).toUpperCase() : String(v); const s = /^[=+@]/.test(v) ? `'${v}` : v; return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(','), ...all.map(r => cols.map(c => q(r[c])).join(','))].join('\n') + '\n';
}

// ---- rows for the Analyze page
export function handOver(p, a, opts) {
  const { arm, t, subgroup, r } = opt(opts);
  const two = a.c && a.scn !== 'generic';   // sm: which ratio it is
  return { scn: a.scn, ...(a.outcome.sm ? { sm: a.outcome.sm } : {}), labels: { e: two ? arm(a.e) : '', c: two ? arm(a.c) : '', xlab: a.outcome.name, sub: subgroup }, sub: !!subgroup,
    rows: a.rows.filter(x => x.use).map(x => ({ studlab: x.study, ...numbers(a, x.row, r), ...(subgroup ? { subgroup: group(p, x.row, subgroup, t) } : {}) })) };
}

// ---- R script: reads the CSV and runs one analysis after another, with the settings Analyze starts with
export function toR(p, opts) {
  const o = opt(opts), { t, arm } = o, list = analyses(p, o), str = s => JSON.stringify(plain(s)), note = (s, v) => `# ${plain(t(s, v))}`;
  const safe = s => (/^[=+@]/.test(s) ? `'${s}` : s);   // as in the CSV
  const out = [note('Meta-analysis script written by Pooled from your extraction table'), note('Keep it in one folder with {file}, and set that as the working directory.', { file: o.csv }), note('The column “analysis” is TRUE for the rows used: each study once in an outcome.'), '',
    '# install.packages("meta")', 'library(meta)', KEEP_META8, '', `dat <- read.csv("${o.csv}", encoding = "UTF-8", colClasses = c(outcome = "character", comparison = "character", studlab = "character"))`];
  list.forEach((a, i) => {
    const n = i + 1, k = a.rows.filter(r => r.use).length, many = list.filter(x => x.label === a.label).length > 1;
    out.push('', `# ---- ${n}. ${a.label}${a.comparison ? `: ${a.comparison}` : ''}`);
    if (k < 2) { out.push(note(k ? 'Left out: only one study, so there is nothing to pool.' : 'Left out: no study has all the numbers.')); return; }
    const model = { ...defaultsFor(a.scn), ...(a.outcome.sm ? { sm: a.outcome.sm } : {}), labels: { e: a.c ? plain(arm(a.e)) : '', c: a.c ? plain(arm(a.c)) : '', sub: o.subgroup }, use_sub: !!o.subgroup }, code = (name, data) => modelCode(a.scn, model).replace(/^m <- /, `${name} <- `).replace('data = dat', `data = ${data}`);
    out.push(`d${n} <- subset(dat, outcome == ${str(safe(a.label))}${many ? ` & comparison == ${str(safe(a.comparison))}` : ''} & analysis)`, code(`m${n}`, `d${n}`), `summary(m${n})`, `forest(m${n}, xlab = ${str(a.label)}${a.scn === 'continuous' || a.scn === 'mean' ? `, leftcols = c(${['studlab', ...COLS[a.scn]].map(str).join(', ')})${a.scn === 'mean' ? '' : ', label.e.attach = "n.e", label.c.attach = "n.c"'}` : ''})`);
    if (varies(a)) out.push('', note('Some r values were assumed. The same analysis with each of them at 0.2, 0.5 and 0.8:'), `for (r in c(${RS.join(', ')})) {`, `  s <- d${n}`, ...COLS[a.scn].filter(c => /^sd/.test(c)).map(c => `  s$${c} <- s[[paste0("${c}_r", r)]]`), `  ${code('v', 's').replace(/\n/g, '\n  ')}`, '  cat(sprintf("r = %.1f: %.2f (95%% CI %.2f to %.2f)\\n", r, v$TE.random, v$lower.random, v$upper.random))', '}');
  });
  return out.join('\n') + '\n';
}

// ---- Excel: a tab for each analysis with the rows it uses, then every row, then the study details
export function toXLSX(p, opts) {
  const o = opt(opts), l = records(p, o), tabs = [], used = new Set(), grid = (cols, list) => [cols, ...list.map(r => cols.map(c => r[c]))];
  const name = raw => { const s = plain(raw).replace(/[[\]:*?/\\]/g, '').replace(/^'+|'+$/g, '').trim() || 'Outcome'; let x = s.slice(0, 31).trim(), i = 2; while (used.has(x.toLowerCase()) || x.toLowerCase() === 'history') { const end = ` (${i++})`; x = s.slice(0, 31 - end.length).trim() + end; } used.add(x.toLowerCase()); return x; };
  const last = [name(o.t('All results')), name(o.t('Study details'))];
  for (const { a, list } of l) {
    const rows = list.filter(r => r.analysis); if (!rows.length) continue;
    const many = l.filter(x => x.a.outcome === a.outcome).length > 1;
    tabs.push([name(many ? `${a.comparison} ${a.label}` : a.label), grid(['studlab', ...(a.outcome.sm ? ['sm'] : []), ...COLS[a.scn], ...extras(rows), ...printed(rows), ...(o.subgroup ? ['subgroup'] : []), 'timepoint', 'method', 'r_used', 'flags', 'source'], rows)]);
  }
  const all = l.flatMap(x => x.list);
  tabs.push([last[0], grid(columns(all, l.map(x => x.a.scn)), all)], [last[1], [['studlab', ...p.fields], ...p.studies.map(s => [s.name, ...p.fields.map(f => s.info[f] || null)])]]);
  return workbook(tabs);
}
// Text for an Office file: characters XML does not allow are dropped, and nothing typed can become markup.
export const xmlText = s => String(s).replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').slice(0, 32000).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// A tab is [name, rows, { heads, merges }]: how many rows are headings, one unless said, and which cells are merged.
export function workbook(tabs) {
  const x = xmlText;
  const col = i => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26), H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org', S = `${M}/spreadsheetml/2006/main`, R = `${M}/officeDocument/2006/relationships`;
  const cell = (v, r, c, heads) => { const at = `${col(c)}${r + 1}`, s = r >= heads ? '' : ' s="1"'; if (v === null || v === undefined || v === '') return ''; if (typeof v === 'number') return `<c r="${at}"${s}><v>${v}</v></c>`; if (typeof v === 'boolean') return `<c r="${at}" t="b"${s}><v>${v ? 1 : 0}</v></c>`; return `<c r="${at}" t="inlineStr"${s}><is><t xml:space="preserve">${x(v)}</t></is></c>`; };
  const sheet = (rows, { heads = 1, merges = [] } = {}) => `${H}<worksheet xmlns="${S}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${heads}" topLeftCell="A${heads + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${rows[0].map((_, c) => `<col min="${c + 1}" max="${c + 1}" width="${Math.min(44, Math.max(9, ...rows.slice(0, 60).map(r => String(r[c] ?? '').split('\n')[0].length + 2)))}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c, heads)).join('')}</row>`).join('')}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(([t, l, b, r]) => `<mergeCell ref="${col(l)}${t + 1}:${col(r)}${b + 1}"/>`).join('')}</mergeCells>` : ''}</worksheet>`;
  const files = {
    '[Content_Types].xml': `${H}<Types xmlns="${M}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${tabs.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${H}<Relationships xmlns="${M}/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${H}<workbook xmlns="${S}" xmlns:r="${R}"><sheets>${tabs.map(([n], i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${H}<Relationships xmlns="${M}/package/2006/relationships">${tabs.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${tabs.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${H}<styleSheet xmlns="${S}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    ...Object.fromEntries(tabs.map(([, rows, how], i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(rows, how)])),
  };
  return zip(files);
}
// A zip file with nothing compressed: simple, and every spreadsheet program opens it.
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export const crc32 = b => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const enc = new TextEncoder(), parts = [], index = []; let at = 0;
  const bytes = (...f) => { const b = new Uint8Array(f.reduce((n, [s]) => n + s, 0)), d = new DataView(b.buffer); let i = 0; for (const [s, v] of f) { s === 2 ? d.setUint16(i, v, true) : d.setUint32(i, v, true); i += s; } return b; };
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), body = enc.encode(text), about = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc32(body)], [4, body.length], [4, body.length], [2, n.length], [2, 0]];
    parts.push(bytes([4, 0x04034b50], ...about), n, body); index.push(bytes([4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), n); at += 30 + n.length + body.length;
  }
  const size = index.reduce((s, b) => s + b.length, 0), all = [...parts, ...index, bytes([4, 0x06054b50], [2, 0], [2, 0], [2, index.length / 2], [2, index.length / 2], [4, size], [4, at], [2, 0])], out = new Uint8Array(all.reduce((s, b) => s + b.length, 0));
  let i = 0; for (const b of all) { out.set(b, i); i += b.length; } return out;
}
