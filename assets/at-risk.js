// The table "Number at risk" printed under survival curves, read from the picture. Tesseract finds the words. The rest is checks:
// a number counts only when it stands under a time on the axis, and a row only when its numbers never go up.
// The picture stays in the browser: only the program and its English letter shapes are downloaded.
const NPM = 'https://cdn.jsdelivr.net/npm/', FROM = { lib: `${NPM}tesseract.js@7.0.0/dist/tesseract.esm.min.js`, workerPath: `${NPM}tesseract.js@7.0.0/dist/worker.min.js`, corePath: `${NPM}tesseract.js-core@7.0.0`, langPath: `${NPM}@tesseract.js-data/eng@1.0.0/4.0.0_best_int` };
// Three looks at different sizes and layouts. They seldom make the same mistake, so two that agree are trusted.
const LOOKS = [['6', 1], ['11', 1], ['6', .7]];

// The words below y in the picture. → one list for each look: [{ text, x0, x1, y0, y1 }] in the picture's own pixels
export async function readWords(pic, y) {
  const top = Math.max(0, Math.floor(y)), h = pic.height - top; if (h < 8) return [];
  const { default: T } = await import(FROM.lib), worker = await T.createWorker('eng', 1, { workerPath: FROM.workerPath, corePath: FROM.corePath, langPath: FROM.langPath });
  try {
    const out = [], full = Math.min(4, Math.max(1, 2400 / pic.width));
    for (const [layout, part] of LOOKS) {
      const k = full * part, c = document.createElement('canvas'); c.width = Math.round(pic.width * k); c.height = Math.round(h * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, top, pic.width, h, 0, 0, c.width, c.height);
      await worker.setParameters({ tessedit_pageseg_mode: layout }); const { data } = await worker.recognize(c, {}, { blocks: true });
      out.push((data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words).map(({ text, bbox: b }) => ({ text, x0: b.x0 / k, x1: b.x1 / k, y0: top + b.y0 / k, y1: top + b.y1 / k })));
    }
    return out;
  } finally { worker.terminate(); }
}

const middle = l => [...l].sort((a, b) => a - b)[l.length >> 1], cy = w => (w.y0 + w.y1) / 2;
// Words side by side make a line.
function linesOf(words) {
  const high = middle(words.map(w => w.y1 - w.y0)), out = [];
  for (const w of [...words].sort((a, b) => cy(a) - cy(b))) { const l = out.find(l => Math.abs(l.y - cy(w)) < .5 * high); if (l) { l.words.push(w); l.y = l.words.reduce((s, x) => s + cy(x), 0) / l.words.length; } else out.push({ y: cy(w), words: [w] }); }
  return out.map(l => ({ ...l, high, words: l.words.sort((a, b) => a.x0 - b.x0) }));
}
// A time on the axis, such as 12 or 0·5. A count, such as 1,065, or 1065 before its events in brackets: "1065(4)".
const clock = s => /^\d+([.,·]\d+)?$/.test(s) ? Number(s.replace(/[,·]/, '.')) : null;
const count = s => { const m = /^(\d{1,3}(?:[,.]\d{3})+|\d{1,6})(\(.*)?$/.exec(s); return m && { n: Number(m[1].replace(/[,.]/g, '')), part: m[1].length / s.length }; };

// looks: from readWords. axis: the time axis (graph.js, scales). → null, or { t: times, rows: [{ label, box, n: a number or null for each time, unsure: places in n }] }
export function riskTable(looks, axis) {
  const all = looks.filter(l => l.length).map(linesOf); if (!all.length) return null;
  // The line of times: its numbers stand where the axis says they should.
  const right = l => l.words.flatMap(w => { const v = clock(w.text), p = { x: (w.x0 + w.x1) / 2, y: l.y }; return v !== null && Math.abs(axis.value(p) - v) < Math.max(6, 1.2 * l.high) * axis.per(p) ? [{ v, x: p.x }] : []; });
  const heads = all.map(ls => ls.map(l => ({ l, at: right(l) })).reduce((a, b) => b.at.length > a.at.length ? b : a)), best = heads.reduce((a, b) => b.at.length > a.at.length ? b : a); if (best.at.length < 2) return null;
  const places = new Map(); for (const h of heads) if (Math.abs(h.l.y - best.l.y) < best.l.high) for (const { v, x } of h.at) places.set(v, [...(places.get(v) || []), x]);
  const cols = [...places].map(([v, l]) => ({ v, x: middle(l) })).sort((a, b) => a.v - b.v), gap = Math.min(...cols.slice(1).map((c, i) => c.x - cols[i].x)); if (!(gap > 4)) return null;

  // The whole table may stand a little to the left or right of the ticks, by the same distance in every row.
  const under = all.map(ls => ls.filter(l => l.y > best.l.y + .6 * l.high).map(l => ({ ...l, nums: l.words.flatMap(w => { const c = count(w.text); return c ? [{ n: c.n, x: w.x0 + c.part * (w.x1 - w.x0) / 2, w }] : []; }) })));
  const full = under.flat().filter(l => l.nums.length >= Math.max(2, .6 * cols.length)), off = x => { const c = cols.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a); return x - c.x; };
  let shift = 0, hits = -1; for (let k = 0; k <= 9; k++) for (const s of k ? [.05 * k * gap, -.05 * k * gap] : [0]) { const n = full.flatMap(l => l.nums).filter(c => Math.abs(off(c.x - s)) < .15 * gap).length; if (n > hits) { hits = n; shift = s; } }

  // The same row in each look, with a vote for every number.
  const rows = [];
  for (const l of under.flat()) {
    const cells = l.nums.flatMap(c => { const i = cols.findIndex(o => Math.abs(c.x - shift - o.x) < .3 * gap); return i < 0 ? [] : [{ ...c, i }]; }); if (cells.length < 2) continue;
    let r = rows.find(r => Math.abs(r.y - l.y) < .5 * l.high); if (!r) rows.push(r = { y: l.y, votes: cols.map(() => new Map()), names: [] });
    for (const c of cells) r.votes[c.i].set(c.n, (r.votes[c.i].get(c.n) || 0) + 1);
    const before = l.words.filter(w => w.x1 < cols[0].x + shift - .2 * gap && !cells.some(c => c.w === w) && /[\p{L}\p{N}]/u.test(w.text)); if (before.length) r.names.push({ label: before.map(w => w.text).join(' '), box: [before[0].x0, Math.min(...before.map(w => w.y0)), before.at(-1).x1, Math.max(...before.map(w => w.y1))] });
  }
  const good = rows.sort((a, b) => a.y - b.y).map(r => {
    const n = falling(r.votes), seen = n.filter(x => x !== null).length; if (seen < Math.max(2, .6 * cols.length) || !n.some(x => x > 0)) return null;
    const lost = r.votes.filter((v, i) => v.size && n[i] === null).length; if (lost > .2 * cols.length) return null;
    return { ...(r.names.sort((a, b) => b.label.length - a.label.length)[0] || { label: '', box: null }), n, unsure: n.flatMap((x, i) => x !== null && all.length > 1 && r.votes[i].get(x) < 2 ? [i] : []) };
  }).filter(Boolean);
  return good.length ? { t: cols.map(c => c.v), rows: good } : null;
}
// The numbers with the most votes that never go up along the row. null: none fits there.
function falling(votes) {
  let ways = [{ last: Infinity, score: 0, n: [] }];
  for (const v of votes) {
    const next = new Map(), keep = w => { const o = next.get(w.last); if (!o || w.score > o.score) next.set(w.last, w); };
    for (const w of ways) { keep({ ...w, n: [...w.n, null] }); for (const [n, k] of v) if (n <= w.last) keep({ last: n, score: w.score + k, n: [...w.n, n] }); }
    ways = [...next.values()];
  }
  return ways.reduce((a, b) => b.score > a.score ? b : a).n;
}

const plain = s => s.toLowerCase().replace(/0/g, 'o').replace(/[^\p{L}\p{N}]/gu, '');
// Which row belongs to which group. groups: [{ names: [what it is called], hue: of its line or null, at(t): the share still without the event, or null }],
// hues: of the rows' names. First the curve itself: a share still followed cannot be above it. Then the name, the colour, and last the order.
// → [the row of each group, or null]
export function match(table, groups, hues = []) {
  const rows = table.rows.slice(0, 6), fit = groups.map((g, j) => rows.map((r, i) => {
    const start = r.n[0], over = start ? Math.max(0, ...table.t.map((t, k) => { const s = g.at(t); return s === null || r.n[k] === null ? 0 : r.n[k] / start - s - .04; })) : 0;
    const label = plain(r.label), named = g.names.map(plain).some(n => n.length > 2 && label.length > 2 && (label.includes(n) || n.includes(label))), a = g.hue, b = hues[i] ?? null, d = a === null || b === null ? null : Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
    return (over ? -20 - 100 * over : 0) + (named ? 6 : 0) + (d === null ? 0 : d < 30 ? 4 : -2) - .1 * Math.abs(i - j);
  }));
  let best = null; const go = (j, used, score, way) => { if (j === groups.length) { if (!best || score > best.score) best = { score, way }; return; } rows.forEach((_, i) => { if (!used.includes(i)) go(j + 1, [...used, i], score + fit[j][i], [...way, i]); }); if (groups.length - j > rows.length - used.length) go(j + 1, used, score, [...way, null]); };
  go(0, [], 0, []); return best.way;
}
// The hue of the coloured pixels at these places, or null when they are black, grey or white.
export function hueOf(img, places) {
  let x = 0, y = 0, n = 0;
  for (const [px, py] of places) { const i = 4 * (Math.round(py) * img.width + Math.round(px)), [r, g, b] = [img.data[i], img.data[i + 1], img.data[i + 2]], top = Math.max(r, g, b), d = top - Math.min(r, g, b); if (!(d > 50)) continue; const h = (top === r ? (g - b) / d : top === g ? 2 + (b - r) / d : 4 + (r - g) / d) * Math.PI / 3; x += d * Math.cos(h); y += d * Math.sin(h); n++; }
  return n >= Math.max(3, .03 * places.length) ? (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 : null;
}
