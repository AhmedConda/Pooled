// Follows one line of a survival curve through a picture, by its colour. Nothing here knows about axes or numbers:
// graph.js turns the places it returns into times and survival. tests/graph.html checks it against curves drawn by R.
//
// The idea: the line of a step curve is thin where it runs level and tall where it drops. So walk along the picture one
// column at a time from the place clicked, stay on the piece of ink that touches the last level, and note each new level.
// A tall piece that comes back to the same level is a censoring tick, not a drop.
const THIN = 0.35;                          // how much of the line's colour a pixel needs to count as part of it

// img: { data, width, height } as from getImageData. at: the place clicked. box: { left, right, top, bottom }, the
// plot area. rising: the curve goes up from left to right. only: 1 for each pixel that may hold the line, when a part is drawn again. → { pts: [{ x, y }], hidden: [[from, to]] } or { error }
// pts: from x on, the line runs at height y. The last one is where the line ends.
export function traceLine(img, at, { left, right, top, bottom, rising = false, only = null }) {
  let paper = null; const { data, width: W, height: H } = img, px = (x, y) => { if (paper && !only[y * W + x]) return paper; const i = 4 * (y * W + x); return [data[i], data[i + 1], data[i + 2]]; };
  const x0 = Math.max(0, Math.floor(left)), x1 = Math.min(W - 1, Math.ceil(right)), y0 = Math.max(0, Math.floor(top)), y1 = Math.min(H - 1, Math.ceil(bottom)), high = y1 - y0;
  if (!(x1 - x0 > 10 && high > 10)) return { error: 'background' };
  const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], size = a => Math.sqrt(dot(a, a));

  // ---- the colours: the paper's, the line's, and every other ink in the plot
  const count = new Map(); for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const [r, g, b] = px(x, y), k = (r >> 4) << 8 | (g >> 4) << 4 | b >> 4; count.set(k, (count.get(k) || 0) + 1); }
  const common = [...count].sort((a, b) => b[1] - a[1])[0][0]; let n = 0, bg = [0, 0, 0];
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const p = px(x, y); if (((p[0] >> 4) << 8 | (p[1] >> 4) << 4 | p[2] >> 4) === common) { n++; bg = bg.map((v, i) => v + p[i]); } } bg = bg.map(v => v / n); if (only) paper = bg;
  const near = Math.max(4, Math.round(W / 220)), cx = Math.floor(at.x), cy = Math.floor(at.y), spots = [];
  for (let y = Math.max(0, cy - near); y <= Math.min(H - 1, cy + near); y++) for (let x = Math.max(0, cx - near); x <= Math.min(W - 1, cx + near); x++) spots.push({ x, y, c: px(x, y), ink: size(minus(px(x, y), bg)), far: Math.hypot(x - cx, y - cy) });
  const first = spots.filter(s => s.ink > 45).sort((a, b) => a.far - b.far)[0]; if (!first) return { error: 'background' };
  const tally = new Map(), slant = (v, o) => { const k = dot(v, o) / dot(o, o); return size(minus(v, o.map(q => q * k))) / size(v); };   // 0 when one is a lighter version of the other
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const p = px(x, y); if (size(minus(p, bg)) < 90) continue; const k = (p[0] >> 5) << 6 | (p[1] >> 5) << 3 | p[2] >> 5, t = tally.get(k) || [0, 0, 0, 0]; t[0]++; t[1] += p[0]; t[2] += p[1]; t[3] += p[2]; tally.set(k, t); }
  const main = [...tally.values()].filter(t => t[0] >= 0.12 * (x1 - x0)).sort((a, b) => b[0] - a[0]).slice(0, 16).map(([c, r, g, b]) => minus([r / c, g / c, b / c], bg));
  // The line's colour: follow the ink a little way to both sides of the click and take the middle value, because one
  // pixel may be the line's soft edge or a spot where two lines cross. Then use the plot's main colour closest to that.
  const ink = (x, y) => y < 0 || y >= H ? 0 : size(minus(px(x, y), bg)), core = (x, y) => { for (let i = 0; i < 4; i++) { const up = ink(x, y - 1), down = ink(x, y + 1); if (Math.max(up, down) <= ink(x, y)) break; y += up > down ? -1 : 1; } return y; };
  const seen = [], path = []; for (const dx of [1, -1]) for (let x = first.x, y = core(x, first.y), k = 0; k < 3 * near && x >= 0 && x < W; k++, x += dx) { y = core(x, y); if (ink(x, y) < 45) break; seen.push(px(x, y)); path.push([x, y]); }
  const soft = minus([0, 1, 2].map(i => seen.map(c => c[i]).sort((a, b) => a - b)[seen.length >> 1]), bg), kin = main.map(v => ({ v, slant: slant(soft, v) })).sort((a, b) => a.slant - b.slant), best = kin[0] && kin[0].slant < 0.25 ? kin.filter(k => k.slant < kin[0].slant + 0.05).sort((a, b) => size(b.v) - size(a.v))[0].v : null;
  const line = best || soft, full = dot(line, line), inks = [];
  for (const v of main) if (![line, ...inks].some(o => slant(v, o) < 0.2)) inks.push(v);
  // How much of the line's colour a pixel holds (0 to 1), when the line explains the pixel better than any other ink does.
  const off = (v, o) => { const k = Math.max(0, dot(v, o) / dot(o, o)); return size(minus(v, o.map(q => q * k))); };
  const own = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return 0; const v = minus(px(x, y), bg), a = dot(v, line) / full; if (a < THIN) return 0; const miss = off(v, line); return miss > 0.35 * Math.sqrt(full) || inks.some(o => off(v, o) < miss) ? 0 : Math.min(1, a); };
  // Papers often draw the confidence limits beside a curve in a paler shade of its colour. So measure how strong the line
  // is near the click, over two pixels because a thin line may lie across both, and leave out ink much weaker than that.
  const pair = (x, y) => own(x, y) + Math.max(own(x, y - 1), own(x, y + 1)), usual = path.map(p => pair(...p)).sort((a, b) => a - b)[path.length >> 1], strong = (x, y) => own(x, y) && pair(x, y) >= 0.58 * usual ? own(x, y) : 0;
  const inked = (x, y) => size(minus(px(Math.min(W - 1, Math.max(0, x)), Math.min(H - 1, Math.max(0, Math.round(y)))), bg)) > 60;

  // ---- the pieces of the line in each column, top to bottom
  const cols = []; const column = x => cols[x] ??= (() => {
    const out = []; let run = null;
    for (let y = y0; y <= y1 + 1; y++) { const a = y <= y1 ? strong(x, y) : 0; if (a) { run ??= { from: y, to: y, sum: 0, at: 0 }; run.to = y; run.sum += a; run.at += a * y; } else if (run) { out.push({ ...run, mid: run.at / run.sum, tall: run.to - run.from + 1 }); run = null; } }
    return out.filter(r => r.tall < 0.7 * high);          // not the frame or an axis
  })();
  const heights = []; for (let x = x0; x <= x1; x++) for (const r of column(x)) heights.push(r.tall); if (!heights.length) return { error: 'background' };
  heights.sort((a, b) => a - b); const w = Math.max(1, heights[Math.floor(heights.length * 0.35)]), thin = r => r.tall <= 1.5 * w + 1, half = (w - 1) / 2;
  const seed = (() => { for (let d = 0; d <= near * 2; d++) for (const x of d ? [cx - d, cx + d] : [cx]) { if (x < x0 || x > x1) continue; const r = column(x).filter(r => thin(r) && Math.abs(r.mid - at.y) <= 3 * near).sort((a, b) => Math.abs(a.mid - at.y) - Math.abs(b.mid - at.y))[0]; if (r) return { x, y: r.mid }; } return null; })();
  if (!seed) return { error: 'background' };

  // ---- walk one way from the seed. side: the way the level may move, 1 down the picture or -1 up it
  const level = new Float64Array(W).fill(NaN), hidden = [], wide = x1 - x0;
  const beside = (x, y) => { for (let k = 0; k <= w; k++) for (let j = -2 * w; j <= 2 * w; j++) if (inked(x - k, y + j)) return true; return false; };
  function walk(dx, side) {
    let y = seed.y, x = seed.x, tall = [];                // tall: columns since the level was last clear
    const beyond = r => side > 0 ? r.to : r.from, before = r => side > 0 ? r.from : r.to, past = (a, b) => (a - b) * side;   // past > 0: a lies further on than b
    const touches = (r, a, b) => r.to >= Math.min(a, b) - half - 0.75 && r.from <= Math.max(a, b) + half + 0.75;
    const settle = (to, end) => {                         // the level is clear again: share the drop out over the tall columns
      if (Math.abs(to - y) > 0.5 && past(to, y) > 0) { let now = y; for (const c of tall) { const reach = past(now, before(c.r)) > half + 1.2 ? (c.r.from + c.r.to) / 2 : beyond(c.r) - side * half;   // ink on both sides of the level is a tick
        if (past(reach, now) > 0) now = past(reach, to) > 0 ? to : reach; const xx = Math.round(c.x + dx * half); if (xx >= 0 && xx < W) level[xx] = now; if (now === to) break; } }
      for (let i = 0, v = y; i < tall.length; i++) { const xx = tall[i].x; if (Number.isNaN(level[xx])) level[xx] = v; else if (past(level[xx], v) >= 0) v = level[xx]; else level[xx] = v; }
      tall = []; y = to; if (end !== undefined) level[end] = to;
    };
    for (x += dx; x >= x0 && x <= x1; x += dx) {
      const reach = tall.length ? beyond(tall.at(-1).r) - side * half : y, runs = column(x).filter(r => touches(r, y, reach) && past(beyond(r), y) > -3 * w);
      const r = runs.length < 2 ? runs[0] : (() => {      // two pieces: the arm of a tick soon stops, the line goes on
        const gap = r => Math.max(0, r.from - y, y - r.to), on = r => { let n = 0; for (let k = 1; k <= 3 * w + 4; k++) { const xx = x + k * dx; if (xx >= x0 && xx <= x1 && column(xx).some(q => touches(q, r.mid, r.mid))) n++; } return n; };
        const l = runs.map(r => ({ r, n: on(r) })), top = Math.max(...l.map(q => q.n)); return l.filter(q => q.n >= 0.7 * top).sort((a, b) => gap(a.r) - gap(b.r))[0].r;
      })();
      if (r) { if (thin(r)) { const to = past(r.mid, y) < 0 && Math.abs(r.mid - y) > 1 ? y : r.mid; settle(to, x); } else tall.push({ x, r }); continue; }
      // The line has stopped. Look ahead: a dash, a line on top of this one, or its end?
      const under = tall.length && [1, 2, 3].some(k => inked(tall.at(-1).x, beyond(tall.at(-1).r) + side * k));          // a drop that runs in under another line
      if (tall.length) { const l = tall.at(-1).r; settle(past(before(l), y) >= -half - 1.2 ? beyond(l) - side * half : y); level[x - dx] = y; }
      const covered = under || [0, 1, 2].some(k => inked(x + k * dx, y)), most = Math.max(8, wide * (covered ? 0.12 : 0.03)); let go = null, lower = null, cost = Infinity;
      for (let k = 0; k <= most && !go; k++) { const xx = x + k * dx; if (xx < x0 || xx > x1) break; for (const r of column(xx)) { if (touches(r, y, y) && (thin(r) || k > 1)) { go = { x: xx, r }; break; } const by = past(r.mid, y); if (by > 0 && by < 3 * w + 0.09 * high && by + k / 2 < cost) { lower = { x: xx, r }; cost = by + k / 2; } } }
      go ??= lower; if (!go) { if (dx < 0 && x - x0 > Math.max(4, 2 * w) && beside(x, y)) hidden.push([x0, x]); break; }   // it begins under another line
      const same = touches(go.r, y, y), mid = Math.round((x + go.x) / 2); for (let xx = x; xx !== go.x; xx += dx) level[xx] = y;
      if (covered && Math.abs(go.x - x) > 0.02 * wide) hidden.push(dx > 0 ? [x, go.x] : [go.x, x]);
      if (!same && thin(go.r)) { for (let xx = mid; xx !== go.x; xx += dx) level[xx] = go.r.mid; y = go.r.mid; level[go.x] = y; } else if (thin(go.r)) level[go.x] = y; else if (same) tall.push(go); else { y = past(before(go.r), y) > 0 ? before(go.r) + side * half : y; tall.push(go); }
      x = go.x;
    }
    // The picture ends within a drop. When the drop went on from column to column it is a steep stretch of the curve itself.
    const steep = tall.filter((c, i) => i && past(beyond(c.r), beyond(tall[i - 1].r)) > 0).length >= 3;
    if (tall.length) { const l = tall.at(-1).r; if (steep) settle(beyond(l) - side * half); else if (tall.length <= 3 * w + 2 && past(before(l), y) >= -half - 1.2 && l.tall < 0.5 * high) settle(beyond(l) - side * half); else for (const c of tall) level[c.x] = y; }
  }
  level[seed.x] = seed.y; walk(1, rising ? -1 : 1); walk(-1, rising ? 1 : -1);

  // ---- the levels as steps
  const pts = [], xs = []; for (let x = x0; x <= x1; x++) if (!Number.isNaN(level[x])) xs.push(x); if (xs.length < 5) return { error: 'background' };
  let sum = 0, k = 0; const close = () => { if (k) pts.at(-1).y = sum / k + 0.5; };
  for (const x of xs) { if (!k || Math.abs(level[x] - sum / k) > 0.6) { close(); pts.push({ x: x + (pts.length ? 0 : 0.5), y: 0 }); sum = level[x]; k = 1; } else { sum += level[x]; k++; } } close();
  pts.push({ x: Math.max(pts.at(-1).x, xs.at(-1) + 1 - half), y: pts.at(-1).y });
  return { pts, hidden };
}
