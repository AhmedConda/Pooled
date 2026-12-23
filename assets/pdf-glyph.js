// Some papers print −, ± and the like from a font that does not say which sign each shape is. PDF.js then gives a code such as
// U+0001, and "−2.35" would be read as "2.35". This looks at the shape itself: the sign is drawn and compared with known ones.
// What still cannot be told becomes U+FFFD, which the readers show and refuse to treat as a plain number.
export const LOST = /[\u0000-\u0008\u000b-\u001f\ufffd\ue000-\uf8ff]/;
const EVERY = new RegExp(LOST.source, 'g'), SIGNS = [...'×<>·~≈†‡*•°αβχμΔ§¶/'], SIZE = 24;

function shapeOf(char, font) {
  const c = document.createElement('canvas'); c.width = c.height = 240; const x = c.getContext('2d', { willReadFrequently: true }); x.font = `100px ${font}`; x.textBaseline = 'alphabetic'; x.fillText(char, 60, 150);
  const d = x.getImageData(0, 0, 240, 240).data; let x0 = 240, x1 = -1, y0 = 240, y1 = -1;
  for (let j = 0; j < 240; j++) for (let i = 0; i < 240; i++) if (d[4 * (j * 240 + i) + 3] > 100) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j); }
  if (x1 < 0) return null; const w = x1 - x0 + 1, h = y1 - y0 + 1, bits = [];
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) bits.push(d[4 * (Math.floor(y0 + (j + .5) * h / SIZE) * 240 + Math.floor(x0 + (i + .5) * w / SIZE)) + 3] > 100 ? 1 : 0);
  // Which rows are a bar from side to side, and how much of the middle is a stem. Bars and stems tell −, +, ±, =, ≤ and ≥ apart in any font.
  const on = (i, j) => d[4 * (j * 240 + i) + 3] > 100, bars = []; let last = -9;
  for (let j = y0; j <= y1; j++) { let n = 0; for (let i = x0; i <= x1; i++) n += on(i, j); if (n < .8 * w) continue; if (j - last > 1) bars.push({ from: j, to: j }); else bars.at(-1).to = j; last = j; }
  const third = Math.max(1, Math.round(w / 6)), cx = Math.round((x0 + x1) / 2); let stem = 0; for (let j = y0; j <= y1; j++) { let hit = false; for (let i = cx - Math.max(2, third >> 1); i <= cx + Math.max(2, third >> 1); i++) hit ||= on(i, j); let far = false; for (let i = x0; i < cx - 2 * third; i++) far ||= on(i, j); stem += hit && !far; }
  const upper = side => { let n = 0; const j = Math.round(y0 + .33 * h); for (let i = side ? cx + 1 : x0; side ? i <= x1 : i < cx; i++) n += on(i, j); return n; };
  return { bits, w, h, stem: stem / h, bars: bars.map(b => ({ at: ((b.from + b.to) / 2 - y0) / h, thick: (b.to - b.from + 1) / h })), left: upper(false), right: upper(true) };
}
const grown = b => b.map((v, i) => v || (i % SIZE && b[i - 1]) || ((i + 1) % SIZE && b[i + 1]) || b[i - SIZE] || b[i + SIZE] ? 1 : 0);
const alike = (a, b) => { const x = grown(a.bits), y = grown(b.bits); let both = 0, any = 0; x.forEach((v, i) => { both += v & y[i]; any += v | y[i]; }); return both / any - .5 * Math.abs(Math.log((a.w / a.h) / (b.w / b.h))); };
let known = null;
export function signOf(char, font) {
  const s = shapeOf(char, font); if (!s) return null; const [a, b] = s.bars, n = s.bars.length;
  if (n === 1 && a.thick > .8 && s.w > 3 * s.h && s.w > 25) return '−';
  if (n === 2 && s.w > 25 && s.stem > .45 && b.at > .85 && a.at > .25 && a.at < .6) return '±';
  if (n === 2 && s.stem < .1 && a.at < .3 && b.at > .7 && s.w > s.h) return '=';
  if (n === 1 && s.w > 25 && s.stem > .6 && a.at > .35 && a.at < .65 && Math.abs(Math.log(s.w / s.h)) < .3) return '+';
  if (n === 1 && a.at > .85 && s.stem < .3 && s.w > .6 * s.h && s.left !== s.right && !(s.left && s.right)) return s.left ? '≤' : '≥';
  if (n) return null;
  known ??= ['serif', 'sans-serif'].flatMap(f => SIGNS.map(c => ({ c, s: shapeOf(c, f) }))).filter(k => k.s);
  const all = known.map(k => ({ c: k.c, d: alike(s, k.s) })).sort((x, y) => y.d - x.d), other = all.find(k => k.c !== all[0].c); return all[0].d > .6 && all[0].d - other.d > .05 ? all[0].c : null;
}

// page: a page of PDF.js. content: its getTextContent(). signs: a Map kept for the whole paper. → content with its signs put back.
export async function mend(page, content, signs) {
  const bad = content.items.filter(it => LOST.test(it.str || '')); if (!bad.length) return content;
  if (bad.some(it => (it.str.match(EVERY) || []).some(c => !signs.has(it.fontName + c)))) {
    let list = null; try { list = await page.getOperatorList(); } catch { /* the signs stay unknown */ }
    const glyphs = (list?.argsArray || []).flatMap((a, i) => (Array.isArray(a?.[0]) && a[0].some?.(g => g?.fontChar !== undefined) ? [i] : []));
    let font = ''; const setFont = new Map(); (list?.argsArray || []).forEach((a, i) => { if (typeof a?.[0] === 'string' && typeof a[1] === 'number' && /_f\d+$/.test(a[0])) font = a[0]; setFont.set(i, font); });
    for (const i of glyphs) for (const g of list.argsArray[i][0]) if (g?.fontChar !== undefined && LOST.test(g.unicode || '')) { const key = setFont.get(i) + g.unicode; if (!signs.has(key)) signs.set(key, signOf(g.fontChar, `"${setFont.get(i)}"`)); }
  }
  // A sign set as its own word before a number, "− 2.35" with no more than a hair between them, joins it again.
  return { ...content, items: content.items.map(it => (LOST.test(it.str || '') ? { ...it, str: it.str.replace(EVERY, (c, i, all) => (/\p{L}/u.test(all[i - 1] || '') || /\p{L}/u.test(all[i + 1] || '') ? null : signs.get(it.fontName + c)) || '\ufffd') } : it)) };
}
