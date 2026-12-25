// Reads the articles people add to the Extraction Comparison page: PDF, and Word (.docx). Everything happens in the browser.
//
// readArticle(file) → { name, pages, study, scan, cut, pdf }. Throws { why } for the page to say.
//   pages: what read() of pdf-text.js gives for each page; a Word file is one page. scan: the text was recognised from a picture.
//   study: a guess such as "Smith 2020". cut: only the first pages were read. pdf: its pages can be shown.
import { library } from './pdf-page.js';
import { read } from './pdf-text.js';
import { mend } from './pdf-glyph.js';
import { aboutPaper } from './pdf-about.js';
import { parts, xml } from './xlsx.js';

const stop = why => Object.assign(new Error(why), { why }), MOST = 300, SIZE = 1e8;
export const WHY = {
  kind: 'Pooled can read PDF and Word (.docx) articles only.', old: 'This is an old Word file (.doc) or it has a password. In Word, save it as .docx or PDF without a password, then add it here.', locked: 'This PDF is locked with a password. Save a copy without one, then open the copy.',
  damaged: 'This file is damaged and cannot be opened.', size: 'This file is too large to open.', library: 'The PDF reader could not load. Check your connection and try again.',
};

export async function openPdf(file) {
  let L; try { L = await library(); } catch { throw stop('library'); } const from = L.GlobalWorkerOptions.workerSrc.replace(/legacy\/.*/, '');
  try { return { L, doc: await L.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: `${from}cmaps/`, cMapPacked: true, standardFontDataUrl: `${from}standard_fonts/`, wasmUrl: `${from}wasm/`, iccUrl: `${from}iccs/`, enableXfa: false, isEvalSupported: false }).promise }; } catch (e) { throw stop(e?.name === 'PasswordException' ? 'locked' : 'damaged'); }
}
export const viewOf = (page, turn = 0, scale = 1) => page.getViewport({ scale, rotation: (page.rotate + turn) % 360 });

// A scanned paper has all its text unseen, under a picture of the page.
async function unseen(page, L) {
  const { fnArray: f, argsArray: a } = await page.getOperatorList(); let mode = 0, hidden = 0, seen = 0;
  f.forEach((op, i) => { if (op === L.OPS.setTextRenderingMode) mode = a[i][0]; else if (op === L.OPS.showText) mode === 3 ? hidden++ : seen++; }); return hidden > 0 && !seen;
}
async function pdf(file) {
  const { L, doc } = await openPdf(file), pages = [], signs = new Map(), n = Math.min(doc.numPages, MOST); let scan = null;
  try {
    for (let i = 1; i <= n; i++) {
      let x = { runs: [], numbers: [], chars: 0, width: 600, height: 800 };
      try { const p = await doc.getPage(i), c = await mend(p, await p.getTextContent(), signs); x = read(c, viewOf(p)); if (x.turn) x = { ...read(c, viewOf(p, x.turn)), turn: x.turn }; if (scan === null && x.chars > 100) scan = await unseen(p, L); } catch { /* this page stays empty, and is named as one that could not be read */ }
      pages.push(x);
    }
    const info = (await doc.getMetadata().catch(() => null))?.info || {}; return { pages, info, scan: !!scan, cut: doc.numPages > n, pdf: true };
  } finally { doc.loadingTask.destroy(); }
}

// Letters of the Symbol font, which Word keeps apart from the text.
const SYMBOL = { 0x2d: '−', 0xb1: '±', 0xb4: '×', 0xb7: '·', 0xa3: '≤', 0xb3: '≥', 0x3d: '=', 0x3c: '<', 0x3e: '>', 0x2b: '+', 0x25: '%', 0x2e: '.', 0x2c: ',' }, sign = c => SYMBOL[c & 0xff] || ((c & 0xff) >= 48 && (c & 0xff) < 58 ? String.fromCharCode(c & 0xff) : '\ufffd');
const wordText = p => {
  let s = ''; const go = x => { for (const e of x.children) switch (e.localName) {
    case 't': { const up = e.parentNode.getElementsByTagNameNS('*', 'vertAlign')[0]; s += (up && /script$/.test([...up.attributes].find(a => a.localName === 'val')?.value || '') ? ' ' : '') + e.textContent; break; }   // a raised "1" is a footnote, not one more digit
    case 'tab': case 'br': case 'cr': s += ' '; break; case 'noBreakHyphen': s += '-'; break; case 'sym': s += sign(parseInt([...e.attributes].find(a => a.localName === 'char')?.value, 16)); break;
    case 'Fallback': case 'pPr': case 'rPr': case 'instrText': case 'delText': break; default: go(e);
  } }; go(p); return s.replace(/[\uf020-\uf0ff]/g, c => sign(c.charCodeAt(0))).replace(/\s+/g, ' ').trim();
};
// The text is laid out as PDF.js would give it, so that the same code reads both: a line for each paragraph and each row of a table.
async function word(b) {
  const get = parts(b), main = await get('word/document.xml'); if (main === null) throw stop('kind'); const items = []; let y = 0;
  const line = (cells, gap) => { y += gap; cells.forEach((str, i) => { if (str) items.push({ str, transform: [10, 0, 0, 10, 50 + 300 * i, -y], width: Math.min(280, 5 * str.length) }); }); };
  const go = x => { for (const e of x.children) if (e.localName === 'p') { line([wordText(e)], 25); for (const box of e.getElementsByTagNameNS('*', 'txbxContent')) if (!box.closest('Fallback')) go(box); } else if (e.localName === 'tr') line([...e.children].filter(c => c.localName === 'tc').map(wordText), 12); else if (!/Pr$|^Fallback$/.test(e.localName)) go(e); };
  go(xml(main).documentElement); for (const part of ['footnotes', 'endnotes']) { const s = await get(`word/${part}.xml`); if (s) go(xml(s).documentElement); }
  return { pages: [read({ items }, { transform: [1, 0, 0, 1, 0, 0].map((v, i) => (i === 3 ? -1 : v)), width: 1000, height: y + 50 })], info: {}, scan: false, cut: false, pdf: false };
}

export async function readArticle(file) {
  if (file.size > SIZE) throw stop('size'); const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer()), starts = (...x) => x.every((v, i) => head[i] === v); let got;
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw stop('old');
  if (new TextDecoder('latin1').decode(head).includes('%PDF-')) got = await pdf(file);
  else if (starts(0x50, 0x4b)) { try { got = await word(new Uint8Array(await file.arrayBuffer())); } catch (e) { throw stop(e?.why === 'kind' || e?.why === 'size' ? e.why : 'damaged'); } } else throw stop('kind');
  return { ...got, name: file.name, study: aboutPaper(got.pages, { name: file.name, info: got.info }).study };
}
