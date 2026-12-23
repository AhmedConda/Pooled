// Reads the tables of a paper: finds each one by its heading, then works out its columns, its rows and what stands above them.
// It works on the pages pdf-text.js gives (runs of text with their places). No page code, no guessing of missing numbers:
// what cannot be placed stays out, and a table that does not look like one is left out whole. Tests: tests/pdf-table.html.
//
// findTables(pages) → [{ name, title, page, notes, head, cols, rows }], page counted from 0
//   cols: [{ x0, x1, head: [text, …] }] without the column of row names, head from the top line down
//   lost: numbers that stood under no column, which are not in rows
//   rows: [{ label, section, y, cells: [null | { text, box: { x, y, w, h } }] }], cells in the order of cols
const letters = s => (s.match(/\p{L}/gu) || []).length, tidy = s => s.replace(/\s+/g, ' ').trim();
const median = l => { const s = [...l].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const end = r => r.x + r.w, mid = r => r.x + r.w / 2;

// "Table 1", "T A B L E 1", "Supplementary Table 3", "Table: Baseline"
const NAME = /^((?:supplement(?:ary|al)\s+)?)(e?)(t\s?a\s?b\s?l\s?e|tablo)(?:\s+(S?\d+[a-z]?|[IVX]+)(?![\p{L}\d])\s*[.:|–—]?|\s*:)\s*/iu;
// Words that go on a sentence: "Table 1 summarizes the characteristics" is not a heading.
const VERB = /^(?:(?:also|then|further|clearly)\s+)?(?:shows?|showed|presents?|presented|summari[sz]e[sd]?|lists?|listed|provides?|provided|gives?|gave|describes?|described|displays?|displayed|reports?|reported|contains?|demonstrates?|demonstrated|illustrates?|illustrated|depicts?|details?|indicates?|outlines?|reveals?|revealed|compares?|highlights?|includes?|represents?|reflects?|suggests?|is|are|was|were|has|have|had|can|and|to|for|in|that|which|we|there|göster|özet|sun|ver)(?![\p{L}-])/iu;
const NOTE = { test: s => /^(?:abbreviations?|notes?|data (?:are|is|were)|values? (?:are|is|were)|results (?:are|were)|numbers? (?:are|in)|source|legend|footnotes?|plus[–-]minus|©|\(?continue[sd]|kısaltmalar|not:|veriler)(?!\p{L})/iu.test(s) || /^(?:[*†‡§¶#]+\s*(?:[pP]\b|\p{L}{3,})|[a-e]\s?(?:\p{Lu}\p{Ll}{2,}|P\s?[<=>])|[\p{Lu}\d-]{2,}(?:,|:| =)\s\p{Ll}{3,}.*[;,].*(?:,|:| =))/u.test(s) };
// A cell that holds a number, or stands where one would.
const NUM = /^[\s([<>=≤≥~±+−–-]*(?:p\s*[=<>]\s*)?[.·]?\d[\d.,·∙\s%()[\]/±+–—−:;<>=≤≥*†‡§¶#a-e|-]*(?:to\s+[−–-]?[\d.,·)\]\s%]+)?(?:years?|yrs?|days?|h|min|kg|mg|cm|mm|ml)?[*†‡§¶#\s]*$/i, BLANK = /^(?:[-–—−]+|n\/?[as]\.?|nr|ref(?:erence)?\.?|\.{2,3}|…|ns)$/i;
const isNum = s => NUM.test(s) || BLANK.test(s);

// The lines of text inside a box: [{ y, h, runs }], each from left to right. Raised marks join the line they stand on.
function linesOf(runs) {
  const lines = [], small = [], main = median(runs.map(r => r.h));
  for (const r of [...runs].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (r.h < .87 * main && r.str.trim().length <= 4) { small.push(r); continue; }
    const l = lines.findLast(l => Math.abs(l.y - r.y) < .42 * Math.min(l.h, r.h)); if (l) l.runs.push(r); else lines.push({ y: r.y, h: r.h, runs: [r] });
  }
  for (const r of small) { const l = lines.filter(l => r.y <= l.y + .5 * l.h && r.y > l.y - .95 * l.h).sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))[0]; if (l) l.runs.push({ ...r, raised: true }); }
  for (const l of lines) l.runs.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => a.y - b.y);
}
// A line as cells: runs that nearly touch belong to one cell. A raised mark sticks to what it follows.
function cellsOf(line) {
  const out = [];
  for (const r of line.runs) {
    const last = out.at(-1), gap = last ? r.x - last.x1 : Infinity;
    if (last && gap < (r.raised || last.raised ? .6 : .55) * line.h) {
      const mark = r.raised && !/^\d+$/.test(r.str.trim()) || r.raised && /[\p{L})]$/u.test(last.text) && !/(?:m|cm)$/.test(last.text);
      if (!(r.raised && mark && /^[\d,*†‡§¶#a-z\s]+$/i.test(r.str))) last.text += (gap > .12 * line.h && !/\s$/.test(last.text) ? ' ' : '') + r.str;
      last.x1 = Math.max(last.x1, end(r)); last.parts.push(r);
    } else if (!(r.raised && !out.length)) out.push({ text: r.str, x: r.x, x1: end(r), y: line.y, h: line.h, parts: [r], raised: r.raised });
  }
  return out.filter(c => c.text.trim()).map(c => ({ ...c, text: tidy(c.text) }));
}

// How many brackets are still open: "79.5 (73.3," has 1, "86.0)" has -1.
export const brackets = s => (s.match(/[([]/g) || []).length - (s.match(/[)\]]/g) || []).length;
// A cell with its next line.
const grow = (a, c) => { const x = Math.min(a.box.x, c.box.x), y = Math.min(a.box.y, c.box.y); return { text: `${a.text} ${c.text}`, box: { x, y, w: Math.max(a.box.x + a.box.w, c.box.x + c.box.w) - x, h: Math.max(a.box.y + a.box.h, c.box.y + c.box.h) - y } }; };

// Rows named twice, "rPMS | Mild", "| Moderate": the first name holds for its whole group. It may stand beside any row of the group.
function twoNames(data, h) {
  const all = data.flatMap(d => d.names.map(c => c.x)).sort((a, b) => a - b); if (!all.length) return; const x0 = all[0], second = all.filter(x => x > x0 + 4 * h), x2 = second[0], rows = data.filter(d => d.rest.length);
  const in2 = d => d.names.find(c => c.x >= x2 - 1), named = rows.filter(in2); if (x2 === undefined || named.length < 3 || named.length < .5 * rows.length || named.filter(d => Math.abs(in2(d).x - x2) < 2 * h).length < .8 * named.length || data.filter(d => d.names.some(c => c.x < x2 - 1 && c.x1 > x2)).length > 2) return;
  const starts = [], first = in2(named[0]).text, again = named.filter(d => in2(d).text === first).length > 1; let g = null;
  for (const d of data) { const one = d.names.filter(c => c.x < x2 - 1), two = in2(d); if (two && (again ? two.text === first : one.length)) starts.push(g = { name: [], y: d.y }); else if (!g) starts.push(g = { name: [], y: d.y }); if (one.length) g.name.push(...one.map(c => c.text)); d.group = g; d.label = two ? tidy(d.names.filter(c => c.x >= x2 - 1).map(c => c.text).join(' ')) : ''; d.lx = x2; }
  for (const d of data) d.group = tidy(d.group.name.join(' ').replace(/(\p{Ll})[-‐] (?=\p{Ll})/gu, '$1'));
}

// ---- the heading, and the part of the page that belongs to it
export function headings(page) {
  const out = [];
  page.runs.forEach((r, i) => {
    let s = r.str.trim(); const m = NAME.exec(s) || (/^t\s?a\s?b\s?l\s?e$/i.test(s) && page.runs[i + 1] && Math.abs(page.runs[i + 1].y - r.y) < 2 ? NAME.exec(s = `${s} ${page.runs[i + 1].str.trim()}`) : null); if (!m) return;
    const spaced = /t\sa/i.test(m[3]), rest = s.slice(m[0].length), next = page.runs.find(q => q !== r && Math.abs(q.y - r.y) < 1.5 && q.x >= end(r) - 1 && q.x - end(r) < 3 * r.h), after = rest || next?.str || '';
    if (!spaced && (VERB.test(after.trim()) || /^[,;)]/.test(after.trim()))) return;
    if (/[\p{L},(]\s*$/u.test(page.runs.filter(q => q !== r && Math.abs(q.y - r.y) < 1.5 && end(q) <= r.x + 1 && r.x - end(q) < 1.2 * r.h).at(-1)?.str || '')) return;   // in the middle of a sentence
    const word = /tablo/i.test(m[3]) ? 'Tablo' : 'Table', name = `${m[1] ? 'Supplementary ' : ''}${m[2] ? 'e' : ''}${word}${m[4] ? ` ${m[4].toUpperCase()}` : ''}`;
    out.push({ name, x: r.x, y: r.y, h: r.h, run: i });
  });
  return out;
}
// Long lines one under the other: a paragraph, beside or below the table.
function paragraphs(page) {
  const long = page.runs.filter(r => letters(r.str) >= 24), out = [];
  for (const r of [...long].sort((a, b) => a.y - b.y)) {
    const b = out.find(b => r.y - b.y1 < 2.1 * r.h && r.y > b.y1 && Math.abs(r.h - b.h) < .12 * r.h && Math.abs(r.x - b.x) < 2.2 * r.h);
    if (b) { b.y1 = r.y; b.x = Math.min(b.x, r.x); b.x1 = Math.max(b.x1, end(r)); b.n++; b.w.push(r.w); } else out.push({ x: r.x, x1: end(r), y: r.y, y1: r.y, h: r.h, n: 1, w: [r.w] });
  }
  return out.filter(b => b.n >= 3 && median(b.w) > 18 * b.h);
}

// The lines that may hold a table, below its heading first. Some journals print the heading beside the table or under it.
const WAYS = {
  below(page, t, all, paras) {
    const next = all.filter(o => o !== t && o.y > t.y + t.h && o.x < t.x + 200 && o.x > t.x - 60).map(o => o.y - o.h), bottom = Math.min(page.height, ...next);
    // Text that starts well to the right of the heading and runs beside the table is another column of the page.
    const beside = paras.filter(b => b.x > t.x + 100 && b.y1 > t.y - 2 * t.h && b.y < t.y + 300), right = Math.min(page.width, ...all.filter(o => o !== t && Math.abs(o.y - t.y) < 60 && o.x > t.x + 100).map(o => o.x - 4));
    // A heading set in the middle: the table starts to its left, unless a paragraph or another table stands there.
    const taken = paras.some(b => b.x < t.x - 3 * t.h && b.x1 < t.x + 60 && b.y < t.y + 25 * t.h && b.y1 > t.y - 3 * t.h) || all.some(o => o.x < t.x - 100 && Math.abs(o.y - t.y) < 60);
    const left = !taken && page.runs.some(r => r.y > t.y + 2 && r.y < t.y + 14 * t.h && r.x < t.x - 1.2 * t.h) ? 0 : t.x - 1.2 * t.h;
    const runs = page.runs.filter(r => r.y >= t.y - .5 * t.h && r.y < bottom && r.x >= left && end(r) <= right + 4 && !beside.some(b => r.x >= b.x - 3 * b.h && r.y >= b.y - 2.2 * b.h && r.y <= b.y1 + 2.2 * b.h));
    const lines = textLines(runs), own = page.runs[t.run], first = lines.findIndex(l => l.runs.some(r => r.x === own.x && r.y === own.y)); if (first < 0) return null;
    const at = lines[first].cells.findIndex(c => c.parts.some(r => r.x === own.x)); return { title: tidy(lines[first].cells.slice(at).map(c => c.text).join(' ')).replace(NAME, ''), lines: lines.slice(first + 1), y: lines[first].y };
  },
  left: (page, t) => near(page, t, r => end(r) < t.x - 3), right: (page, t) => near(page, t, r => r.x > t.x + 60 && !(r.x < t.x + 300 && Math.abs(r.y - t.y) < 3)),
  above(page, t) { return near(page, t, r => r.y < t.y - t.h); },
};
const textLines = runs => linesOf(runs).map(l => ({ ...l, cells: cellsOf(l).flatMap(twins) })).filter(l => l.cells.length);
const isData = l => l.cells.length >= 2 && l.cells.slice(1).some(c => isNum(c.text) && /\d/.test(c.text));
// The stretch of rows nearest to the heading, with up to six lines above it.
function near(page, t, ok) {
  const lines = textLines(page.runs.filter(ok)), blocks = []; let b = null;
  lines.forEach((l, i) => { if (!isData(l)) return; if (b && l.y - lines[b.to].y < 6 * l.h && i - b.to < 6) { b.to = i; b.n++; } else blocks.push(b = { from: i, to: i, n: 1 }); });
  const far = b => Math.max(0, lines[b.from].y - 40 - t.y, t.y - lines[b.to].y - 60), best = blocks.filter(b => b.n >= 3 && far(b) < 40).sort((a, b) => far(a) - far(b) || b.n - a.n)[0]; if (!best) return null;
  let from = best.from; while (from > 0 && best.from - from < 6 && lines[from].y - lines[from - 1].y < 2.6 * lines[from].h && lines[from - 1].cells.length > 1) from--;
  const words = textLines(page.runs.filter(r => r.x >= t.x - 2 && r.y >= t.y - 1 && r.y < t.y + 5 * t.h && Math.abs(r.h - t.h) < .1 * t.h)); let title = ''; words.forEach((l, i) => { if (!i || (l.y - words[i - 1].y < 1.7 * l.h && title.length < 200)) title += ` ${l.cells.map(c => c.text).join(' ')}`; });
  return { title: tidy(title).replace(NAME, ''), lines: lines.slice(from), y: lines[from].y - lines[from].h, side: true };
}

// ---- columns: where the numbers of the rows stand
function columns(rows, h) {
  // The first piece of a line is its name, unless it stands among the numbers.
  const names = rows.map(cells => cells[0]).filter(c => !isNum(c.text)).map(c => c.x), edge = median(names), leftmost = Math.min(...rows.flatMap(cells => cells.slice(1).filter(c => isNum(c.text)).map(c => c.x)), names.length > 1 ? edge + 5 * h : Infinity), spans = rows.flatMap(cells => cells.filter((c, i) => isNum(c.text) && (i || c.x >= leftmost - 2)).map(c => [c.x, c.x1]));
  if (!spans.length) return [];
  const edges = spans.flatMap(([a, b]) => [[a, 1], [b, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), out = [], least = Math.max(0, Math.floor(rows.length * .04));
  let n = 0, from = null;
  for (const [x, d] of edges) { n += d; if (from === null && n > least) from = x; else if (from !== null && n <= least) { out.push([from, x]); from = null; } }
  // Two pieces with hardly any gap are one column whose numbers differ in width.
  const cols = []; for (const [a, b] of out) { const last = cols.at(-1); if (last && a - last.x1 < .35 * h) last.x1 = b; else cols.push({ x0: a, x1: b }); }
  return cols;
}
// A line above the numbers: which columns each of its cells stands over. A cell over several is centred on them, or starts with them.
// below: for each column, whether a lower line has a cell of its own for it. A heading that only starts with its columns needs that.
function over(cells, cols, below) {
  const k = cells.length, m = cols.length, cost = Array.from({ length: k + 1 }, () => Array(m + 1).fill(Infinity)), from = Array.from({ length: k + 1 }, () => Array(m + 1).fill(null)); cost[0][0] = 0;
  const skip = (j) => { const c = cols[j]; return cells.some(q => q.x < c.x1 && q.x1 > c.x0) ? 60 : 14; };
  for (let i = 0; i <= k; i++) for (let j = 0; j <= m; j++) {
    if (cost[i][j] === Infinity) continue;
    if (j < m && cost[i][j] + skip(j) < cost[i][j + 1]) { cost[i][j + 1] = cost[i][j] + skip(j); from[i][j + 1] = [i, j, false]; }
    if (i < k) for (let e = j + 1; e <= m; e++) {
      const c = cells[i], a = cols[j].x0, b = cols[e - 1].x1, wide = e - j > 1, own = !wide || below.slice(j, e).every(Boolean), off = Math.min(Math.abs((c.x + c.x1) / 2 - (a + b) / 2) + (own ? 0 : 6), own ? Math.abs(c.x - a) + .5 : 99, own ? Math.abs(c.x1 - b) + 2 : 99), out = Math.max(0, a - c.x1, c.x - b);
      const x = cost[i][j] + off + 6 * out + (e - j) ** 2 * .5; if (x < cost[i + 1][e]) { cost[i + 1][e] = x; from[i + 1][e] = [i, j, true]; }
    }
  }
  const out = Array(m).fill(null); if (cost[k][m] === Infinity) return out;
  for (let i = k, j = m; i || j;) { const [a, b, used] = from[i][j]; if (used) for (let q = b; q < j; q++) out[q] = a; [i, j] = [a, b]; }
  return out;
}
// A piece of text that runs over a gap between two columns holds two cells: it is cut at its space nearest to that gap.
function cut(c, cols) {
  const hit = cols.filter(k => c.x < k.x1 - 1 && c.x1 > k.x0 + 1); if (hit.length < 2 || !/\d/.test(c.text)) return [c];
  const out = []; let rest = c;
  for (let i = 0; i < hit.length - 1; i++) {
    const gap = (hit[i].x1 + hit[i + 1].x0) / 2, places = rest.parts.flatMap(r => [...r.str].map((ch, j) => (/\s/.test(ch) ? { r, j, x: (r.at[j] + r.at[j + 1]) / 2 } : null)).filter(Boolean)), at = places.sort((a, b) => Math.abs(a.x - gap) - Math.abs(b.x - gap))[0];
    if (!at || Math.abs(at.x - gap) > 1.2 * c.h) return out.length ? [...out, rest] : [c];
    const k = rest.parts.indexOf(at.r), a = { ...at.r, str: at.r.str.slice(0, at.j), at: at.r.at.slice(0, at.j + 1), w: at.r.at[at.j] - at.r.x }, x = at.r.at[at.j + 1], b = { ...at.r, str: at.r.str.slice(at.j + 1), at: at.r.at.slice(at.j + 1), x, w: end(at.r) - x };
    const make = parts => ({ ...c, text: tidy(parts.map(q => q.str).join(' ')), x: parts[0].x, x1: end(parts.at(-1)), parts });
    const l = [...rest.parts.slice(0, k), a].filter(q => q.str.trim()), r = [b, ...rest.parts.slice(k + 1)].filter(q => q.str.trim()); if (!l.length || !r.length) return out.length ? [...out, rest] : [c];
    out.push(make(l)); rest = make(r);
  }
  return [...out, rest];
}
// "136 (51.5) 119 (47.6)": the same kind of result twice, so two cells that the PDF holds in one piece.
function twins(c) {
  if (c.parts.length > 1 || !/[^\d\s]/.test(c.text)) return [c]; const shape = c.parts[0].str.trim().replace(/[-−–](?=[\d.])/g, '').replace(/\d+/g, '9').split(/\s+/), n = shape.length;
  for (const k of [2, 3, 4]) { const u = n / k; if (!Number.isInteger(u) || !shape.every((x, i) => x === shape[i % u])) continue; if (u === 1 && !/9[.(]/.test(shape[0])) break;
    const r = c.parts[0], gaps = [...r.str.matchAll(/\S\s+(?=\S)/g)].map(m => ({ a: m.index + 1, b: m.index + m[0].length })), at = [...Array(k - 1)].map((_, i) => gaps[(i + 1) * u - 1]); if (at.some(x => !x)) break;
    let from = 0; return [...at, null].map(g => { const to = g ? g.a : r.str.length, part = { ...r, str: r.str.slice(from, to), at: r.at.slice(from, to + 1), x: r.at[from], w: r.at[to] - r.at[from] }; from = g?.b; return { ...c, text: tidy(part.str), x: part.x, x1: end(part), parts: [part] }; });
  }
  return [c];
}
const boxOf = c => ({ x: c.x, y: c.y - .78 * c.h, w: c.x1 - c.x, h: c.h });

function readTable(t, got) {
  // Down to the notes, a paragraph or a wide gap.
  const body = [], notes = [], title = [got.title], lines = got.lines; let stop = false, prev = { y: got.y }, seen = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], text = tidy(l.cells.map(c => c.text).join(' ')), gap = l.y - prev.y;
    if (stop) { if (gap < 2.2 * l.h && notes.length < 14 && !/^(?:fig|table)\b/i.test(text)) { notes.push(text); prev = l; continue; } break; }
    if (seen) {
      if (gap > 4.5 * l.h) break; const goesOn = lines.slice(i + 1, i + 4).filter(isData).length > 1 && !/\.$/.test(text);
      if (!isData(l) && NOTE.test(text) || (!goesOn && l.cells.length === 1 && letters(text) >= 45 && l.cells[0].x1 - l.cells[0].x > 25 * l.h)) { stop = true; notes.push(text); prev = l; continue; }
    } else if (gap > 9 * l.h) break;
    seen ||= isData(l); body.push(l); prev = l;
  }
  const start = body.findIndex(isData); if (start < 0) return null;
  // The size of the letters in the rows tells the table from what is beside it.
  const h = median(body.slice(start).flatMap(l => l.cells.map(c => c.h)));
  let cols = columns(body.filter(isData).map(l => l.cells), h); if (!cols.length) return null;
  // Cells that ran together are cut, then the columns are found again.
  for (const l of body) l.cells = l.cells.flatMap(c => cut(c, cols)); cols = columns(body.filter(isData).map(l => l.cells), h);
  // Two headings over one column whose cells all have a space there: two columns, printed close together.
  cols = cols.flatMap(c => {
    for (const l of body.slice(Math.max(0, start - 5), start).reverse()) {
      const over = l.cells.filter(q => q.x < c.x1 + h && q.x1 > c.x0 - h && (q.x + q.x1) / 2 > c.x0 - h && (q.x + q.x1) / 2 < c.x1 + h); if (over.length !== 2) continue; const gap = (over[0].x1 + over[1].x) / 2, two = [{ x0: c.x0, x1: gap - .1 }, { x0: gap + .1, x1: c.x1 }];
      const all = body.slice(start).flatMap(l => l.cells).filter(q => isNum(q.text) && q.x < c.x1 && q.x1 > c.x0), ok = all.filter(q => cut(q, two).length === 2); if (all.length && ok.length > .6 * all.length) return two;
    }
    return [c];
  });
  for (const l of body) l.cells = l.cells.flatMap(c => cut(c, cols));
  // "45 | (32.1)" and "4.1 | ± 1.2": the second piece belongs to the number before it.
  cols = cols.reduce((out, c) => {
    const l = body.filter(isData).flatMap(l => l.cells).filter(q => q.x < c.x1 && q.x1 > c.x0), last = out.at(-1), gap = last ? c.x0 - last.x1 : Infinity;
    if (last && l.length > 1 && gap < 4 * h && !body.slice(0, start).some(x => x.cells.some(q => q.x < c.x1 && q.x1 > c.x0 && q.x > last.x1)) && l.every(q => /^(?:[(±]|\[)/.test(q.text)) && l.some(q => /\d/.test(q.text))) last.x1 = c.x1; else out.push({ ...c }); return out;
  }, []);
  const labelEnd = cols[0].x0 - .3 * h, isLabel = c => c.x < labelEnd && (c.x1 <= cols[0].x0 + .5 * h || !isNum(c.text));
  // ---- the lines above the first row
  let from = start;
  const heads = [];
  for (let i = 0; i < start; i++) { const l = body[i], c = l.cells.filter(c => !isLabel(c) || (c.x + c.x1) / 2 > labelEnd); if (!c.length) { if (i < start && l.cells.length) heads.push({ l, c: [] }); continue; } heads.push({ l, c }); }
  // A first "row" such as "(n = 200) (n = 200)" or "Mean SD n" is still a heading.
  while (from < body.length) { const l = body[from], c = l.cells.filter(c => !isLabel(c)); if (!c.length || !c.every(c => /^\(?\s*(?:n|N)\s*[=:]?\s*\d|^\(?\s*%\s*\)?$/.test(c.text))) break; heads.push({ l, c }); from++; }
  // Lines of the title that wrapped stand before the headings: long, or starting where the title starts.
  const cap = heads.filter(x => !x.c.length || (x.l.cells.length === 1 && x.l.cells[0].x < labelEnd && x.l.cells[0].x1 > cols[0].x0)); let k = 0;
  while (k < heads.length && cap.includes(heads[k]) && heads[k].l.cells.length === 1 && heads[k].l.cells[0].x < labelEnd && heads[k].l.y - (k ? heads[k - 1].l.y : got.y) < 2.2 * heads[k].l.h && k < heads.length - 1 && letters(heads[k].l.cells[0].text) > 8) { title.push(heads[k].l.cells[0].text); k++; }
  const head = cols.map(() => []), corner = [], below = cols.map(() => false), above = heads.slice(k), last = above.findLastIndex(x => x.c.length);
  above.forEach(({ l, c }, i) => { if (i <= last) corner.push(...l.cells.filter(x => !c.includes(x)).map(x => x.text)); });
  for (const { c } of above.slice(0, last + 1).reverse()) { if (!c.length) continue; const at = over(c, cols, below); at.forEach((q, j) => { head[j].unshift(q === null ? '' : c[q].text); if (q !== null && at.indexOf(q) === at.lastIndexOf(q)) below[j] = true; }); at.forEach((q, j) => { if (q !== null) below[j] = true; }); }
  // ---- the rows
  const rows = [], lost = [], group = above.slice(last + 1).map(x => x.l.cells[0]); let section = tidy(group.map(c => c.text).join(' ')), open = section ? { head: true, label: section, x: group[0].x } : null, lastY = null;
  const pitch = median(body.slice(from).map((l, i, a) => (i ? l.y - a[i - 1].y : 0)).filter(Boolean)) || 1.4 * h;
  const data = body.slice(from).map(l => { const label = l.cells.filter(isLabel), rest = l.cells.filter(c => !isLabel(c)); return { l, names: label, label: tidy(label.map(c => c.text).join(' ')), lx: label[0]?.x ?? null, rest, y: l.y }; });
  twoNames(data, h);
  const place = c => { let best = -1, most = 0; cols.forEach((k, j) => { const o = Math.min(c.x1, k.x1) - Math.max(c.x, k.x0); if (o > most) { most = o; best = j; } }); if (best < 0) { const d = cols.map(k => Math.max(k.x0 - c.x1, c.x - k.x1)), m = Math.min(...d); if (m < 1.5 * h) best = d.indexOf(m); } return best; };
  const minX = Math.min(...data.filter(d => d.lx !== null).map(d => d.lx), Infinity);
  // A name beside the middle of cells that have two lines: the lines above and below it are as near as makes no other sense.
  data.forEach((d, i) => { const a = data[i - 1], b = data[i + 1], up = a && d.y - a.y, down = b && b.y - d.y; if (!d.label || d.group !== undefined || !a || !b || a.label || b.label || a.gone || !a.rest.length || !b.rest.length || up > .8 * h || down > .8 * h || Math.abs(up - down) > .15 * h) return; d.rest = [...a.rest, ...d.rest, ...b.rest]; a.gone = b.gone = true; });
  // A name on two lines with its numbers between them.
  data.forEach((d, i) => { const a = data[i - 1], b = data[i + 1]; if (d.label || d.group !== undefined || !a || !b || !d.rest.length || a.rest.length || b.rest.length || !a.label || !b.label || d.y - a.y > .95 * h || b.y - d.y > .95 * h) return; d.label = tidy(`${a.label} ${b.label}`); d.lx = a.lx; a.gone = b.gone = true; });
  data.splice(0, data.length, ...data.filter(d => !d.gone));
  data.forEach((d, i) => {
    const gap = lastY === null ? pitch : d.y - lastY, next = data[i + 1], tight = gap < .85 * pitch || gap < 1.32 * h; lastY = d.y;
    if (d.group !== undefined) { section = d.group; if (!d.rest.length) return; }
    else if (!d.rest.length) {
      // Only words: the rest of the name above, the start of the name below, or the name of a group of rows.
      const goesOn = open && (/^[\p{Ll}(),%/]/u.test(d.label) || /[,–\-/(]$/.test(open.label) || /^(?:SD|SE|IQR|CI|n|%)\b/.test(d.label)) && gap < 1.7 * h;
      if (goesOn && !open.closed) { open.label = tidy(open.label.replace(/(\p{Ll})[-‐]$/u, '$1') + (/(\p{Ll})[-‐]$/u.test(open.label) ? '' : ' ') + d.label); if (open.head) section = open.label; return; }
      open = { head: true, label: d.label, x: d.lx }; section = d.label; return;
    }
    const cells = cols.map(() => null);
    for (const c of d.rest) { const j = place(c); if (j < 0) { if (/\d/.test(c.text)) lost.push(c.text); continue; } if (cells[j]) { cells[j].text += ` ${c.text}`; const b = cells[j].box, e = Math.max(b.x + b.w, c.x1); b.x = Math.min(b.x, c.x); b.w = e - b.x; } else cells[j] = { text: c.text, box: boxOf(c) }; }
    if (!cells.some(Boolean)) return;
    const row = rows.at(-1);
    // "79.5 (73.3," with "86.0)" on the next line: the line that closes a bracket belongs to the cell that opened it, whatever stands beside it.
    const closes = (c, j) => c && row.cells[j] && brackets(row.cells[j].text) > 0 && brackets(c.text) < 0, joins = (c, j) => { if (c) row.cells[j] = row.cells[j] ? grow(row.cells[j], c) : c; };
    if (row && open === row && gap < 2.2 * h && d.group === undefined) {
      const some = cells.some(closes), more = /^[\p{Ll}([%]|^(?:SD|SE|IQR|CI)\b/u.test(d.label) || /[,–\-‐/(]$/.test(row.label);   // more: the name goes on as well
      if ((some && !d.label) || (more && cells.every((c, j) => !c || !row.cells[j] || closes(c, j) || /[,;]$/.test(row.cells[j].text)) && (some || cells.every((c, j) => !c || row.cells[j])))) {
        cells.forEach(joins); if (d.label) row.label = tidy(/\p{Ll}[-‐]$/u.test(row.label) ? row.label.slice(0, -1) + d.label : `${row.label} ${d.label}`); return;
      }
      if (some) { cells.forEach((c, j) => { if (closes(c, j)) { joins(c, j); cells[j] = null; } }); if (!cells.some(Boolean)) { open = { head: true, label: d.label, x: d.lx }; section = d.label; return; } }   // the next row begins beside the end of this one
    }
    // No name in front: the second line of the cells above.
    if (!d.label) { if (row && open === row && gap < 1.7 * h && cells.every((c, j) => !c || !row.cells[j] || !isNum(c.text) || /^[([±–-]/.test(c.text) || /(?:[–\-,(±]|\bto)$/.test(row.cells[j].text) || brackets(row.cells[j].text) > 0)) { cells.forEach((c, j) => { if (c) row.cells[j] = row.cells[j] ? grow(row.cells[j], c) : c; }); return; } rows.push(open = { label: '', section, y: d.y, cells }); return; }
    // The name began on the line above, which had no numbers of its own.
    let label = d.label, sec = section;
    if (d.group !== undefined) { rows.push(open = { label, section, y: d.y, x: d.lx, cells }); return; }
    if (open?.head && gap < 1.7 * h && (/^\p{Ll}|^[(%]/u.test(d.label) || /[,–\-/(]$|\b(?:of|the|and|to|in|with|for|at|on|by|from|or|patients|taking)$/i.test(open.label)) && !/[:]$/.test(open.label) && Math.abs((open.x ?? 0) - d.lx) < 2 * h && !rows.some(r => r.section === open.label)) { label = tidy(`${open.label} ${d.label}`); sec = open.over || ''; section = sec; }
    // A name back at the edge ends a group whose rows were set in.
    else if (open && rows.length && section && row?.section === section && row.x > minX + 2 && d.lx < row.x - 2) { sec = section = ''; }
    rows.push(open = { label, section: sec, y: d.y, x: d.lx, cells });
  });
  const good = rows.filter(r => r.cells.some(c => c && /\d/.test(c.text))); if (good.length < 1 || cols.length < 1 || (good.length < 2 && cols.length < 2)) return null;
  return { name: t.name, title: tidy(title.join(' ')), page: null, notes: tidy(notes.join(' ')), corner: tidy(corner.join(' ')), lost, cols: cols.map((c, j) => ({ ...c, head: head[j] })), rows: rows.map(({ label, section, y, cells }) => ({ label, section, y, cells })) };
}
export function tablesOn(page) {
  const all = headings(page), paras = paragraphs(page);
  return all.map(t => { for (const way of ['below', 'left', 'above', 'right']) { const got = WAYS[way](page, t, all, paras), x = got && readTable(t, got); if (x && (way === 'below' ? x.cols.at(-1).x1 > t.x : x.rows.length > 2)) return x; } return null; }).filter(Boolean);
}
// A table that goes on over the page, "Table 4 (Continued)", is one table.
export function findTables(pages) {
  const out = [];
  pages.forEach((p, i) => { for (const t of tablesOn(p)) {
    t.page = i; t.rows.forEach(r => { r.page = i; }); const last = out.findLast(o => o.name === t.name);
    if (last && last.cols.length === t.cols.length && (/continue|devam/i.test(t.title) || !t.title || t.title === last.title) && i - last.rows.at(-1).page === 1) { last.rows.push(...t.rows); last.notes = tidy(`${last.notes} ${t.notes}`); } else out.push(t);
  } });
  return out;
}
