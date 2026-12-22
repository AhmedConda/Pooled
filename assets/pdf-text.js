// Finds the numbers on a page of a PDF: what each one is, where it is, and the words around it.
// It works on the pieces of text PDF.js gives (page.getTextContent), in points from the top left of the page as shown.
// No browser needed here; the page people see is in pdf-page.js, and its tests are in tests/pdf.html.

// Rough letter widths. They only share out the true width of a piece among its letters.
const wide = c => /[.,:;'|!·∙ilIjtfr()[\]/\s-]/.test(c) ? .3 : /[mwMW%±+=<>−–]/.test(c) ? .75 : /[A-Z]/.test(c) ? .68 : .54;
const letters = s => (s.match(/\p{L}/gu) || []).length;
const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

// Equations often draw a decimal point apart from its number: "0 71", and "." or "ln( ." over the gap. Puts such points back.
function points(items) {
  const places = it => { let sum = 0; const at = [0, ...[...it.str].map(c => sum += wide(c))]; return at.map(w => it.transform[4] + it.width * w / sum); }, high = it => Math.hypot(it.transform[2], it.transform[3]);
  const split = items.filter(it => /\d \d/.test(it.str)), out = new Map(); if (!split.length) return items;
  for (const it of items) {
    const m = /(^|\s)[.·∙]\s*$/.exec(it.str ?? ''); if (!m) continue; const i = m.index + m[1].length, x = places(it), mid = (x[i] + x[i + 1]) / 2;
    for (const n of split) {
      const h = high(n); if (n === it || Math.abs(n.transform[5] - it.transform[5]) > .15 * h) continue; const s = out.get(n) ?? n.str, at = places(n);
      const k = [...s].findIndex((c, k) => c === ' ' && /\d/.test(s[k - 1]) && /\d/.test(s[k + 1]) && mid > at[k] - .15 * h && mid < at[k + 1] + .15 * h); if (k < 0) continue;
      out.set(n, `${s.slice(0, k)}.${s.slice(k + 1)}`); out.set(it, it.str.slice(0, i)); break;
    }
  }
  return items.map(it => out.has(it) ? { ...it, str: out.get(it) } : it);
}

// content: page.getTextContent(). view: page.getViewport({ scale: 1, rotation }).
// → { runs, numbers, chars, sideways, turn }, turn being how far to turn the page when most of its text is sideways. A run is a stretch of text on one line: { str, x, y, w, h, at }, y its baseline, at[i] where letter i starts.
export function read(content, view) {
  const runs = []; let chars = 0, sideways = 0, up = 0;
  for (const it of points(content.items)) {
    if (typeof it.str !== 'string' || !it.str.trim()) continue;   // spaces show as gaps
    const [a, b, c, d, x, y] = times(view.transform, it.transform), h = Math.hypot(c, d), n = it.str.length; chars += n;
    if (a <= 0 || Math.abs(b) > .05 * a) { sideways += n; if (b < 0) up += n; continue; }
    let sum = 0; const part = [0, ...[...Array(n)].map((_, i) => sum += wide(it.str[i]))], at = part.map(p => x + it.width * p / sum), last = runs.at(-1), end = last?.at.at(-1), gap = x - end;
    if (last && Math.abs(last.y - y) < .1 * h && Math.abs(last.h - h) < .1 * h && gap > -.3 * h && gap < .9 * h) {
      const space = gap > .15 * h && !/\s$/.test(last.str) && !/^\s/.test(it.str);
      last.str += (space ? ' ' : '') + it.str; last.at.pop(); if (space) last.at.push(end); last.at.push(...at); last.w = last.at.at(-1) - last.x;
    } else runs.push({ str: it.str, x, y, w: it.width, h, at });
  }
  return { runs, numbers: runs.flatMap(numbersIn), chars, sideways, turn: sideways > chars / 2 ? (up > sideways / 2 ? 90 : 270) : 0, width: view.width, height: view.height };
}

const NUMBER = /(?:\d{1,3}(?:[\u2009\u202f]\d{3})+|\d+)(?:[.,·∙]\d+)*|(?<![\d\p{L}])[.·]\d+/gu, SIGN = /[-−–‐‑]/, LOST = /[\u0000-\u001f\ufffd\ue000-\uf8ff]/;
function numbersIn(r, run) {
  const out = [], s = r.str;
  for (const m of s.matchAll(NUMBER)) {
    let from = m.index, minus = false, odd = false; const to = from + m[0].length, left = s[from - 1] ?? '', before = s.slice(0, Math.max(0, from - 1)), p = before.at(-1) ?? '';
    const v = m[0].replace(/[\u2009\u202f]/g, '').replace(/[·∙]/g, '.');
    if (/[\p{L}_]/u.test(left) || (v.match(/\./g) || []).length > 1 || ((v.match(/,/g) || []).length > 1 && !/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v))) continue;
    if (SIGN.test(left)) {
      if (/\p{L}/u.test(p)) { if (/[-‐‑]/.test(left)) continue; }   // COVID-19, IL-6
      else if (!/[\d%).\]]/.test(p)) { const digit = /\s/.test(p) && /\d$/.test(before.trimEnd()); minus = !(digit && left === '–'); odd = minus && digit && left !== '−'; if (minus) from--; }
    } else if (/\s/.test(left) && /(?:^|[([])\s*[-−–]$/.test(before)) { minus = true; from = before.length - 1; }   // a sign set apart from its number
    else if (LOST.test(left)) odd = true;
    out.push({ v: (minus ? '-' : '') + v, run, from, to, x: r.at[from], y: r.y - .78 * r.h, w: r.at[to] - r.at[from], h: r.h, pct: /^\s?%/.test(s.slice(to)), odd });
  }
  // "28 0": two numbers with no more than a space between them may be one that lost its decimal point.
  out.forEach((n, i) => { const p = out[i - 1]; if (p && n.from === p.to + 1 && s[p.to] === ' ' && /^\d+$/.test(n.v) && r.at[n.from] - r.at[p.to] < .4 * r.h) p.odd = n.odd = true; });
  return out;
}

// The number at a point, or the nearest one that is as good as touched.
export function at(page, x, y, near = 3) {
  let best = null, least = Infinity;
  for (const n of page.numbers) { const d = Math.hypot(Math.max(n.x - x, 0, x - n.x - n.w), Math.max(n.y - y, 0, y - n.y - n.h)); if (d <= near && d < least) { best = n; least = d; } }
  return best;
}

const rowOf = (page, r) => page.runs.filter(q => Math.abs(q.y - r.y) < .35 * r.h && q.h > .75 * r.h).sort((a, b) => a.x - b.x);
// Is this run part of a paragraph, not a cell of a table?
const long = r => letters(r.str) >= 30, above = (a, b) => b.y > a.y && b.y - a.y < 1.9 * b.h && Math.abs(a.h - b.h) < .1 * b.h;
const prose = (page, i) => { const r = page.runs[i], q = page.runs[i - 1]; return long(r) || !!(q && long(q) && above(q, r) && Math.abs(q.x - r.x) < 2 * r.h && rowOf(page, r).filter(x => Math.abs(x.x - r.x) < 12 * r.h).length < 2); };

// The words a number stands in: its sentence, or its row of a table with the cells set apart.
export function quote(page, n) {
  const r = page.runs[n.run];
  if (!prose(page, n.run)) {
    const row = rowOf(page, r), i = row.indexOf(r); let a = i, b = i;
    if (letters(r.str) < 2 || /\d/.test(r.str)) while (a > 0 && !(a < i && letters(row[a].str) > 1 && !/^[\d(<]/.test(row[a].str))) a--;
    while (b < row.length - 1 && letters(row[b + 1].str) < 25) b++;
    return row.slice(a, b + 1).map(q => q.str.trim()).join(' | ').slice(0, 400);
  }
  let text = r.str, pos = n.from, i = n.run; const join = (a, b) => /\p{Ll}[-‐]$/u.test(a) && /^\p{Ll}/u.test(b) ? [a.slice(0, -1), b] : [`${a} `, b];
  const near = (a, b) => a && b && Math.abs(a.h - b.h) < .1 * b.h && (above(a, b) || (Math.abs(a.y - b.y) < .1 * b.h && b.x > a.x));
  for (let k = 0; k < 6 && near(page.runs[i - 1], page.runs[i]); k++) { const [a, b] = join(page.runs[--i].str, text); text = a + b; pos += a.length; }
  i = n.run; for (let k = 0; k < 6 && near(page.runs[i], page.runs[i + 1]); k++) text = join(text, page.runs[++i].str).join('');
  let from = 0, to = text.length;
  for (const m of text.matchAll(/(?<!\b(?:vs|al|Fig|No|Dr|approx|e\.g|i\.e))[.!?][)\]]?\s+(?=[\p{Lu}(])/gu)) { const end = m.index + m[0].length; if (end <= pos) from = end; else { to = Math.min(to, m.index + m[0].trimEnd().length); } }
  return text.slice(from, to).replace(/\s+/g, ' ').trim().slice(0, 400);
}

// The headings of the tables on this page: [{ name, x, y }].
const TABLE = /^((?:supplement(?:ary|al)\s+)?)(e?)(table|tablo)\s+(S?\d+[a-z]?|[IVX]+)(?![\p{L}\d])/iu;
export function tables(page) {
  return page.runs.flatMap(r => {
    const m = TABLE.exec(r.str.trim()); if (!m || !/^$|^\s*[.:|–—]|^\s+[\p{Lu}\d(]/u.test(r.str.trim().slice(m[0].length))) return [];
    const word = m[3][0].toUpperCase() + m[3].slice(1).toLowerCase(); return [{ name: `${m[1] ? 'Supplementary ' : ''}${m[2] ? 'e' : ''}${word} ${m[4].toUpperCase()}`, x: r.x, y: r.y, h: r.h }];
  });
}
// The table a number is in, or '' when that is not clear.
export function place(page, n) {
  if (prose(page, n.run)) return ''; const r = page.runs[n.run];
  const t = tables(page).filter(t => t.y < r.y - .5 * r.h && t.x <= r.x + 2).sort((a, b) => (Math.abs(b.y - a.y) < 3 ? b.x - a.x : b.y - a.y))[0]; if (!t) return '';
  const text = page.runs.filter((q, i) => long(q) && q.y > t.y + 5 * t.h && q.y < r.y - .5 * r.h && q.x < r.x + r.w && q.x + q.w > t.x && prose(page, i)); return text.length >= 3 ? '' : t.name;
}

// The words between two places, each [run, letter], in the order of the text.
export function words(page, a, b) {
  if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) [a, b] = [b, a];
  return page.runs.slice(a[0], b[0] + 1).map((r, i, l) => r.str.slice(i ? 0 : a[1], i === l.length - 1 ? b[1] : undefined)).join(' ').replace(/\s+/g, ' ').trim();
}
