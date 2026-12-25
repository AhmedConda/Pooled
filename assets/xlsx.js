// Reads the files people keep their extraction in: Excel (.xlsx, also what Google Sheets downloads) and CSV. No page code here.
//
// readFile(name, bytes, { lang }) → [{ name, rows, merges, hidden, blanks }], one for each sheet. Throws { why } for the page to say.
//   rows: every row from the top of the sheet, as texts the way a person reads them: 4.77, 2023-08-17, 50%. Empty ones stay, so that
//     a row here is a row there. merges: [top, left, bottom, right], counted from 0; only the first cell of a merge has its text.
//   hidden: the sheet is hidden in Excel. blanks: formulas whose result the file does not hold; they come out empty.
import { parseTable } from './table.js';

const stop = why => Object.assign(new Error(why), { why });
export const WHY = {
  kind: 'Pooled cannot read this kind of file. Open an Excel file (.xlsx) or a CSV file.', old: 'This is an old Excel file (.xls) or it has a password. In Excel, save it as .xlsx without a password, then open it here.',
  damaged: 'This file is damaged and cannot be opened.', size: 'This file is too large to open.', empty: 'This file has no table in it.', shut: 'This browser is too old to read Excel files. Save the sheet as CSV, or update the browser.',
};
const FILE = 3e7, PART = 1.5e8, ROWS = 20000, COLS = 1000, CELLS = 1e6;

export async function readFile(name, bytes, { lang = 'en' } = {}) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); if (b.length > FILE) throw stop('size'); if (!b.length) throw stop('empty');
  const starts = (...x) => x.every((v, i) => b[i] === v);
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw stop('old');
  const sheets = starts(0x50, 0x4b) ? await workbook(b) : [plain(name, b, lang)], full = sheets.filter(s => s.rows.some(r => r.some(Boolean)));
  if (!full.length) throw stop('empty'); return full;
}

// ---- CSV
function plain(name, b, lang) {
  let text;
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) text = new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b);
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text = new TextDecoder({ tr: 'windows-1254', ar: 'windows-1256' }[lang] || 'windows-1252').decode(b); }   // what Excel writes when it is not asked for UTF-8
  text = text.replace(/^\ufeff/, ''); if (/[\0-\x08\x0e-\x1a]/.test(text.slice(0, 5000)) || /^\s*(<(!doctype|html|\?xml)|%PDF|\{\\rtf)/i.test(text)) throw stop('kind');
  const said = /^sep=(.)\r?\n/i.exec(text); if (said) text = text.slice(said[0].length);
  const rows = parseTable(text); if (rows.length > ROWS || rows.some(r => r.length > COLS)) throw stop('size');
  return { name: String(name).replace(/\.\w+$/, ''), rows, merges: [], hidden: false, blanks: 0 };
}

// ---- Excel: a zip file of XML parts
function parts(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), list = new Map(); let end = b.length - 22;
  while (end >= 0 && end > b.length - 65600 && d.getUint32(end, true) !== 0x06054b50) end--; if (end < 0 || d.getUint32(end, true) !== 0x06054b50) throw stop('damaged');
  let at = d.getUint32(end + 16, true);
  for (let i = d.getUint16(end + 10, true); i > 0; i--) {
    if (d.getUint32(at, true) !== 0x02014b50) throw stop('damaged'); const n = d.getUint16(at + 28, true);
    list.set(new TextDecoder().decode(b.subarray(at + 46, at + 46 + n)).replace(/^\//, '').toLowerCase(), { how: d.getUint16(at + 10, true), size: d.getUint32(at + 20, true), at: d.getUint32(at + 42, true), locked: d.getUint16(at + 8, true) & 1 });
    at += 46 + n + d.getUint16(at + 30, true) + d.getUint16(at + 32, true);
  }
  return async name => {
    const f = list.get(name.toLowerCase()); if (!f) return null; if (f.locked) throw stop('old');
    const from = f.at + 30 + d.getUint16(f.at + 26, true) + d.getUint16(f.at + 28, true), body = b.subarray(from, from + f.size);
    if (f.how === 0) return new TextDecoder().decode(body); if (f.how !== 8) throw stop('damaged');
    let raw; try { raw = new DecompressionStream('deflate-raw'); } catch { throw stop('shut'); }
    const out = new Blob([body]).stream().pipeThrough(raw).getReader(), dec = new TextDecoder(); let text = '', total = 0;   // read bit by bit: a small file can unpack to an endless one
    for (;;) { const { done, value } = await out.read(); if (done) return text + dec.decode(); total += value.length; if (total > PART) { out.cancel(); throw stop('size'); } text += dec.decode(value, { stream: true }); }
  };
}
export { parts, xml };   // for Word files too (article-files.js)
const all = (x, tag) => [...x.getElementsByTagNameNS('*', tag)], xml = text => { const x = new DOMParser().parseFromString(text, 'application/xml'); if (x.getElementsByTagName('parsererror').length) throw stop('damaged'); return x; };
const words = x => all(x, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');   // rPh: how a Japanese word is said
const place = ref => { const m = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(ref || ''); return m && [Number(m[2]) - 1, [...m[1].toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1]; };

async function workbook(b) {
  try {
    const get = parts(b), read = async name => { const s = await get(name); return s === null ? null : xml(s); };
    const top = await read('_rels/.rels'), of = (rels, type) => rels && all(rels, 'Relationship').find(r => r.getAttribute('Type')?.endsWith(`/${type}`))?.getAttribute('Target');
    const main = (of(top, 'officeDocument') || 'xl/workbook.xml').replace(/^\//, ''), dir = main.replace(/[^/]*$/, ''), book = await read(main); if (!book || !all(book, 'sheets').length) throw stop('kind');
    const rels = await read(`${dir}_rels/${main.slice(dir.length)}.rels`), path = to => (to.startsWith('/') ? to.slice(1) : dir + to), side = async (type, usual) => read(path(of(rels, type) || usual));
    const [said, styles] = [await side('sharedStrings', 'sharedStrings.xml'), await side('styles', 'styles.xml')], strings = said ? all(said, 'si').map(words) : [], looks = formats(styles), from1904 = ['1', 'true'].includes(all(book, 'workbookPr')[0]?.getAttribute('date1904')), out = [];
    for (const s of all(book, 'sheet')) {
      const id = [...s.attributes].find(a => a.localName === 'id')?.value, rel = rels && all(rels, 'Relationship').find(r => r.getAttribute('Id') === id); if (!rel || !/\/worksheet$/.test(rel.getAttribute('Type'))) continue;   // a chart on a sheet of its own. Rows and cells that are only coloured can be a million, so they go before the rest is read
      const text = await get(path(rel.getAttribute('Target'))), x = text && xml(text.replace(/<(?:c|row) r="[^"]*"[^<>]*\/>/g, '')); if (x) out.push({ name: s.getAttribute('name') || '', hidden: /hidden/i.test(s.getAttribute('state') || ''), ...sheet(x, strings, looks, from1904) });
    }
    return out;
  } catch (e) { throw e?.why ? e : stop('damaged'); }
}
function sheet(x, strings, looks, from1904) {
  const rows = [], merges = []; let r = -1, blanks = 0, cells = 0;
  for (const row of all(x, 'row')) {
    r = row.hasAttribute('r') ? Number(row.getAttribute('r')) - 1 : r + 1; let c = -1;
    for (const e of row.children) {
      if (e.localName !== 'c') continue; const at = place(e.getAttribute('r')); c = at ? at[1] : c + 1; const text = value(e); if (!text) continue;
      if (r >= ROWS || c >= COLS || ++cells > CELLS) throw stop('size'); while (rows.length <= r) rows.push([]); while (rows[r].length < c) rows[r].push(''); rows[r][c] = text;
    }
  }
  for (const m of all(x, 'mergeCell')) { const [a, z] = (m.getAttribute('ref') || '').split(':').map(place); if (a && z) merges.push([...a, ...z]); }
  return { rows, merges, blanks };

  function value(e) {
    const type = e.getAttribute('t') || 'n', kids = [...e.children], v = kids.find(k => k.localName === 'v')?.textContent ?? '', tidy = s => s.replace(/\r\n?/g, '\n').replace(/_x000D_/g, '').trim();
    if (type === 'inlineStr') return tidy(kids.filter(k => k.localName === 'is').map(words).join('')); if (v === '') { if (kids.some(k => k.localName === 'f')) blanks++; return ''; }
    if (type === 's') return tidy(strings[Number(v)] ?? ''); if (type === 'b') return v === '1' ? 'TRUE' : 'FALSE'; if (type === 'd') return v.replace(/T00:00:00(\.0+)?Z?$/, ''); if (type !== 'n') return tidy(v);
    const n = Number(v); return Number.isFinite(n) ? shown(n, looks[Number(e.getAttribute('s') || 0)], from1904) : tidy(v);
  }
}
// How a number is meant to be read: 'date', 'time', '%' or as it is.
function formats(x) {
  if (!x) return []; const own = new Map(all(x, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') || ''])), list = all(x, 'cellXfs')[0];
  return !list ? [] : [...list.children].map(f => {
    const id = f.getAttribute('numFmtId') || '0', n = Number(id), code = own.get(id)?.replace(/"[^"]*"|\\.|\[(?!h|m|s)[^\]]*\]|_.|\*./gi, '').split(';')[0];
    if (code === undefined) return (n >= 14 && n <= 17) || n === 22 || (n >= 27 && n <= 36) || (n >= 50 && n <= 58) ? 'date' : (n >= 18 && n <= 21) || (n >= 45 && n <= 47) ? 'time' : n === 9 || n === 10 ? '%' : '';
    return /general/i.test(code) ? '' : /[yd]/i.test(code) || /^m+$/i.test(code) ? 'date' : /[hs]/i.test(code) ? 'time' : code.includes('%') ? '%' : '';
  });
}
const clean = n => String(Number(n.toPrecision(15))), two = n => String(n).padStart(2, '0');   // 4.7699999999999996 is 4.77
function shown(n, look, from1904) {
  if (look === '%') return `${clean(n * 100)}%`; if (!look || n < 0 || n > 2958465) return clean(n);
  const days = Math.floor(n), secs = Math.round((n - days) * 86400), clock = `${two(Math.floor(secs / 3600))}:${two(Math.floor(secs / 60) % 60)}${secs % 60 ? `:${two(secs % 60)}` : ''}`;
  if (look === 'time' && !days) return clock; const d = new Date(Date.UTC(1899, 11, days < 60 && !from1904 ? 31 : 30) + (days + (from1904 ? 1462 : 0)) * 864e5);   // Excel counts a 29 February 1900 that never was
  return look === 'time' ? clean(n) : `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}${secs ? ` ${clock}` : ''}`;
}
