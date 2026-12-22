// Pooled: the pictures on the Learn page, one for each note. The parts of a picture are numbered, and the words
// sit beside it as ordinary text (see picture() in learn.js), so they translate and wrap. Intervals, pooled
// results and curves are worked out from the made-up numbers here, not placed by eye.
const badge = (n, x, y) => `<g class="nb"><circle cx="${x}" cy="${y}" r="10"/><text x="${x}" y="${y + 4}">${n}</text></g>`;
function forestPicture(hero) {
  const lo = Math.log(0.2), hi = Math.log(2), X = v => 112 + (Math.log(Math.min(Math.max(v, 0.2), 2)) - lo) / (hi - lo) * 208;
  let s = `<line class="null" x1="${X(1)}" x2="${X(1)}" y1="14" y2="232"/>`;
  hero.studies.forEach(([name, e, l, u, w], i) => {
    const y = 34 + i * 32, z = Math.max(3, Math.sqrt(w) * 2.6);
    s += `<text class="nm" x="4" y="${y + 4}">${name}</text><line class="ci" x1="${X(l)}" x2="${X(u)}" y1="${y}" y2="${y}"/><rect class="sq" x="${X(e) - z / 2}" y="${y - z / 2}" width="${z}" height="${z}"/>`;
    if (l < 0.2) s += `<path class="sq" d="M${X(l) - 3} ${y}l7-4v8z"/>`;
    if (u > 2) s += `<path class="sq" d="M${X(u) + 3} ${y}l-7-4v8z"/>`;
  });
  const [e, l, u] = hero.pooled, y = 202;
  s += `<path class="dia" d="M${X(l)} ${y}L${X(e)} ${y - 8}L${X(u)} ${y}L${X(e)} ${y + 8}Z"/><line class="pi" x1="${X(hero.pi[0])}" x2="${X(hero.pi[1])}" y1="222" y2="222"/><line class="ax" x1="112" x2="320" y1="238" y2="238"/>`;
  [0.25, 0.5, 1, 2].forEach(v => { s += `<line class="ax" x1="${X(v)}" x2="${X(v)}" y1="238" y2="243"/><text class="tk" x="${X(v)}" y="256">${v}</text>`; });
  s += badge(1, X(0.5325), 109) + badge(2, X(1.0462) + 16, 98) + badge(3, X(1) + 18, 20) + badge(4, X(l) - 18, 198) + badge(5, X(hero.pi[1]) + 18, 222);
  return `<svg viewBox="0 0 340 262" aria-hidden="true">${s}</svg>`;
}
const DOTS = [[0, 14], [-5, 24], [6, 30], [-11, 46], [10, 52], [1, 60], [-19, 74], [20, 80], [-9, 90], [12, 98], [-33, 108], [34, 112], [-22, 126], [24, 130], [-47, 136], [48, 140], [2, 104]];
function funnelPicture(gap) {
  const cone = '<path class="cone" d="M80 6L10 150M80 6L150 150"/><line class="null" x1="80" x2="80" y1="6" y2="150"/><line class="ax" x1="6" x2="154" y1="150" y2="150"/>';
  const dots = DOTS.filter(([x, y]) => !(gap && x > 5 && y > 70)).map(([x, y]) => `<circle class="pt" cx="${80 + x}" cy="${y + 6}" r="3.6"/>`).join('');
  return `<svg viewBox="0 0 160 158" aria-hidden="true">${cone}${dots}${gap ? `<ellipse class="gap" cx="113" cy="121" rx="27" ry="24"/>${badge(4, 113, 121)}` : badge(1, 97, 16) + badge(2, 80, 150 - 12) + badge(3, 22, 104)}</svg>`;
}

// ---- small parts the pictures share
const svg = (w, h, s) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${s}</svg>`;
const line = (c, x1, y1, x2, y2) => `<line class="${c}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
const square = (x, y, z) => `<rect class="sq" x="${(x - z / 2).toFixed(1)}" y="${(y - z / 2).toFixed(1)}" width="${z.toFixed(1)}" height="${z.toFixed(1)}"/>`;
const diamond = (l, x, u, y, h = 7) => `<path class="dia" d="M${l.toFixed(1)} ${y}L${x.toFixed(1)} ${y - h}L${u.toFixed(1)} ${y}L${x.toFixed(1)} ${y + h}Z"/>`;
const dot = (x, y, r = 3.6, c = 'pt') => `<circle class="${c}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
const word = (x, y, s, c = 'nm') => `<text class="${c}" x="${x}" y="${y}">${s}</text>`;
const path = (c, P) => `<path class="${c}" d="M${P.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L')}"/>`;
// A bracket under or over a distance.
const span = (x1, x2, y, up = 5) => `<path class="br" d="M${x1.toFixed(1)} ${y - up}V${y}H${x2.toFixed(1)}V${y - up}"/>`;
const curve = (f, x0, x1, X, y, h) => path('cv', Array.from({ length: 61 }, (_, i) => { const v = x0 + (x1 - x0) * i / 60; return [X(v), y - h * f(v)]; }));
const bell = (m, sd) => v => Math.exp(-((v - m) ** 2) / (2 * sd * sd));
// Pool [effect, SE] pairs: inverse variance, with DerSimonian-Laird's τ² when random is set.
function pool(S, random = false) {
  const run = t2 => { const w = S.map(s => 1 / (s[1] ** 2 + t2)), W = w.reduce((a, b) => a + b), e = S.reduce((a, s, i) => a + w[i] * s[0], 0) / W; return { e, se: Math.sqrt(1 / W), w, W }; };
  const f = run(0), Q = S.reduce((a, s, i) => a + f.w[i] * (s[0] - f.e) ** 2, 0), df = S.length - 1;
  const t2 = Math.max(0, (Q - df) / (f.W - f.w.reduce((a, w) => a + w * w, 0) / f.W));
  const r = random ? run(t2) : f;
  return { ...r, lo: r.e - 1.96 * r.se, hi: r.e + 1.96 * r.se, t2, i2: Q > df ? (Q - df) / Q : 0 };
}
const rowOf = (X, y, [e, se], z = 9) => line('ci', X(e - 1.96 * se), y, X(e + 1.96 * se), y) + square(X(e), y, z);
const pooledRow = (X, y, p) => diamond(X(p.lo), X(p.e), X(p.hi), y);

// ---- one function for each note
function models() {
  const X = v => 80 + v * 62, S = [-0.55, 0.35, -0.2, 0.6, -0.05];
  const common = line('null', 80, 16, 80, 150) + S.map((e, i) => rowOf(X, 34 + i * 24, [e * 0.7, 0.42])).join('') + badge(1, 80, 10);
  const own = [-0.62, 0.42, -0.3, 0.58, -0.1], off = [0.22, -0.2, -0.24, 0.16, 0.2];
  const random = curve(bell(0.03, 0.5), -1.2, 1.25, X, 178, 24) + line('ax', 6, 178, 154, 178)
    + own.map((e, i) => rowOf(X, 34 + i * 24, [e + off[i], 0.42]) + dot(X(e), 34 + i * 24, 5, 'ring')).join('') + badge(2, X(own[3]) + 2, 88) + badge(3, 80, 168);
  return { two: [['Common effect', svg(160, 184, common)], ['Random effects', svg(160, 184, random)]],
    lines: ['Every study aims at the same true effect. They differ only by chance.', 'Each study has a true effect of its own, shown by a ring.', 'The curve shows how those true effects spread. The model estimates their average.'] };
}
function het() {
  const X = v => 80 + v * 52, A = [[0.1, 0.24], [-0.12, 0.24], [0.16, 0.24], [-0.05, 0.24], [0.04, 0.24]], B = [[-0.75, 0.24], [0.62, 0.24], [-0.3, 0.24], [0.95, 0.24], [-0.45, 0.24]];
  const draw = (S, n) => { const p = pool(S, true), tau = Math.sqrt(p.t2); return svg(160, 180, S.map((s, i) => rowOf(X, 16 + i * 22, s)).join('') + pooledRow(X, 130, p) + word(80, 176, `I² = ${Math.round(100 * p.i2)}%`, 'big') + (n === 2 ? span(X(p.e), X(p.e + tau), 151) + badge(3, X(p.e + tau) + 16, 149) + badge(2, 16, 60) : badge(1, 16, 60))); };
  return { two: [['The studies agree', draw(A, 1)], ['The studies disagree', draw(B, 2)]],
    lines: ['The intervals overlap. Chance alone could explain these differences, so I² is low.', 'The intervals are just as wide, but the squares lie far apart. Chance cannot explain that, so I² is high.', 'τ measures how far the studies’ true effects typically lie from their average.'] };
}
function pi() {
  const X = v => 206 + v * 118, S = [[-0.95, 0.2], [-0.2, 0.18], [-0.75, 0.2], [-0.1, 0.17], [-0.55, 0.16], [-0.7, 0.2]], p = pool(S, true);
  const half = 2.571 * Math.sqrt(p.t2 + p.se ** 2);   // t with k - 1 = 5 degrees of freedom
  const s = line('null', X(0), 8, X(0), 192) + S.map((r, i) => rowOf(X, 20 + i * 21, r)).join('') + pooledRow(X, 154, p) + line('pi', X(p.e - half), 180, X(p.e + half), 180);
  return { svg: svg(340, 198, s + badge(1, X(p.lo) - 18, 154) + badge(2, X(p.e - half) - 16, 180) + badge(3, X(0) + 18, 160)),
    lines: ['The diamond shows where the average effect probably lies.', 'The bar shows where the true effect in a new study would probably fall. It is wider because the studies differ.', 'Here the bar crosses the no-effect line and the diamond does not. The average effect is clear, but a new study could still show no effect.'] };
}
function tau() {
  const X = v => 200 + v * 28, T = [[3, 4.303], [5, 2.776], [10, 2.262]];   // t for a 95% interval with k - 1 degrees of freedom
  const s = T.map(([k, q], i) => { const y = 24 + i * 54; return word(6, y + 14, `k = ${k}`) + line('ci', X(-1.96), y, X(1.96), y) + dot(X(0), y, 4) + line('hk', X(-q), y + 18, X(q), y + 18) + dot(X(0), y + 18, 4, 'pa'); }).join('');
  return { svg: svg(340, 164, s + badge(1, X(1.96) + 18, 22) + badge(2, X(-4.303) - 16, 42) + badge(3, X(2.262) + 22, 142)),
    lines: ['The classic interval multiplies the standard error by 1.96, however few studies there are.', 'Hartung-Knapp uses a larger number when studies are few, so its interval is wider.', 'With more studies, the two come closer together.'],
    foot: 'k is the number of studies. Drawn with the same standard error throughout; in real data Hartung-Knapp also works that out in its own way.' };
}
function measures() {
  const people = (n, b) => svg(160, 180, Array.from({ length: 100 }, (_, i) => dot(12 + (i % 10) * 15, 12 + Math.floor(i / 10) * 15, 5.2, i < n ? 'pa' : 'po')).join('') + badge(b, 80, 168));
  return { two: [['Control', people(20, 1)], ['Treatment', people(10, 2)]],
    lines: ['20 of 100 people have the event.', '10 of 100 people have it.'],
    foot: 'Risk ratio: 10 ÷ 20 = 0.50. Odds ratio: (10 ÷ 90) ÷ (20 ÷ 80) = 0.44. Risk difference: 10 fewer per 100. The same result, told in three ways.' };
}
function zero(T) {
  const tab = (a, b, n) => `<table class="lf-tab" dir="auto"><thead><tr><td></td><th scope="col">${T('Events')}</th><th scope="col">${T('No events')}</th></tr></thead><tbody><tr><th scope="row">${T('Treatment')}</th><td class="hot">${a[0]}</td><td>${a[1]}</td></tr><tr><th scope="row">${T('Control')}</th><td>${b[0]}</td><td>${b[1]}</td></tr></tbody></table>${svg(160, 24, badge(n, 80, 12))}`;
  return { two: [['As reported', tab([0, 20], [4, 16], 1)], ['With 0.5 added', tab([0.5, 20.5], [4.5, 16.5], 2)]],
    lines: ['No one in the treatment group had the event. The ratio is 0, which has no logarithm, so it cannot be pooled as it is.', 'meta adds 0.5 to all four cells. Now there is a ratio to pool, with a wide interval.'] };
}
function loo() {
  const S = [['A', -0.12, 0.13], ['B', -0.05, 0.12], ['C', -0.16, 0.14], ['D', -0.62, 0.13], ['E', -0.1, 0.13]], X = v => 236 + v * 260, all = pool(S.map(s => s.slice(1)));
  const s = line('null', X(0), 8, X(0), 164) + S.map(([n], i) => { const p = pool(S.filter(x => x[0] !== n).map(x => x.slice(1))), y = 20 + i * 26; return word(6, y + 4, `− ${n}`) + rowOf(X, y, [p.e, p.se], 8); }).join('') + pooledRow(X, 152, all);
  return { svg: svg(340, 170, s + badge(1, 42, 20) + badge(2, X(0) + 34, 98) + badge(3, X(all.lo) - 18, 152)),
    lines: ['Each row is the pooled result with one study left out. In the first row it is study A.', 'Without study D the interval crosses the no-effect line, so the conclusion depends on that study.', 'The diamond is the result with all five studies.'] };
}
function subgroups() {
  const X = v => 190 + v * 120, G = [[[-0.75, 0.2], [-0.5, 0.18], [-0.68, 0.22]], [[0.05, 0.2], [-0.12, 0.18], [0.12, 0.22]]], P = G.map(g => pool(g));
  const s = line('null', X(0), 8, X(0), 186) + G.map((g, j) => g.map((r, i) => rowOf(X, 18 + j * 88 + i * 20, r)).join('') + pooledRow(X, 80 + j * 88, P[j])).join('') + span(X(P[0].e), X(P[1].e), 196);
  return { svg: svg(340, 214, s + badge(1, X(P[0].lo) - 18, 80) + badge(2, X(P[1].hi) + 18, 168) + badge(3, (X(P[0].e) + X(P[1].e)) / 2, 202)),
    lines: ['The pooled effect in the first group of studies.', 'The pooled effect in the second group.', 'The test for subgroup differences asks whether chance alone could explain this gap.'] };
}
function metareg() {
  const D = [[1, -0.1, 5], [2, -0.32, 8], [3, -0.2, 6], [4, -0.52, 11], [5, -0.42, 7], [6, -0.72, 12], [7.4, -0.62, 6], [8.4, -0.98, 9]];   // number, effect, radius (its square stands for the weight)
  const W = D.reduce((a, d) => a + d[2] ** 2, 0), mx = D.reduce((a, d) => a + d[2] ** 2 * d[0], 0) / W, my = D.reduce((a, d) => a + d[2] ** 2 * d[1], 0) / W;
  const b = D.reduce((a, d) => a + d[2] ** 2 * (d[0] - mx) * (d[1] - my), 0) / D.reduce((a, d) => a + d[2] ** 2 * (d[0] - mx) ** 2, 0), at = x => my + b * (x - mx);
  const X = v => 28 + v * 32, Y = v => 22 - v * 135;
  const s = line('ax', 24, 176, 324, 176) + line('ax', 24, 10, 24, 176) + D.map(([x, y, r]) => dot(X(x), Y(y), r, 'bub')).join('') + line('fit', X(0.4), Y(at(0.4)), X(9), Y(at(9)));
  return { svg: svg(340, 186, s + badge(1, X(4) + 4, Y(-0.52) + 24) + badge(2, X(9) + 4, Y(at(9)) - 16) + badge(3, X(7.4), Y(-0.62) - 20)),
    lines: ['Each bubble is a study. A bigger bubble carries more weight.', 'The line shows how the effect changes as the study-level number, along the bottom, goes up.', 'The further the bubbles lie from the line, the less that number explains.'] };
}
function trimfill() {
  const C = 160, kept = [[0, 16], [-7, 30], [8, 38], [-14, 54], [13, 62], [-22, 80], [21, 86]], alone = [[-44, 104], [-58, 122], [-34, 134]];
  const s = path('cone', [[C, 6], [C - 84, 156]]) + path('cone', [[C, 6], [C + 84, 156]]) + line('ax', 40, 156, 280, 156) + line('null', C - 15, 6, C - 15, 156) + line('fit', C, 6, C, 156)
    + kept.map(([x, y]) => dot(C + x, y, 4)).join('') + alone.map(([x, y]) => dot(C + x, y, 4) + dot(C - x, y, 4, 'ring')).join('');
  return { svg: svg(320, 164, s + badge(1, C - 84, 112) + badge(2, C + 84, 112) + badge(3, C + 24, 14)),
    lines: ['These small studies have no partners on the other side.', 'Trim-and-fill adds the partners, drawn as open circles.', 'The pooled estimate moves from the dashed line to the solid one.'] };
}
function cumulative() {
  const S = [[-0.7, 0.42], [0.1, 0.34], [-0.45, 0.26], [-0.2, 0.22], [-0.38, 0.17], [-0.3, 0.14]], X = v => 226 + v * 120;
  const s = line('null', X(0), 6, X(0), 172) + S.map((_, i) => { const p = pool(S.slice(0, i + 1)), y = 18 + i * 25; return word(6, y + 4, i ? `+ ${'ABCDEF'[i]}` : 'A') + (i < 5 ? rowOf(X, y, [p.e, p.se], 8) : pooledRow(X, y, p)); }).join('');
  const last = pool(S);
  return { svg: svg(340, 176, s + badge(1, 42, 18) + badge(2, 42, 68) + badge(3, X(last.lo) - 18, 143)),
    lines: ['The first row is the first study alone.', 'Each row adds one more study. The interval usually gets narrower.', 'The last row is the result with all the studies.'] };
}
function tsa() {
  const X = v => 30 + v * 270, Y = z => 178 - z * 25, B = t => 2.0 / Math.sqrt(t), Z = [[0, 0], [0.1, 0.9], [0.2, 1.5], [0.3, 2.25], [0.42, 1.7], [0.54, 2.1], [0.66, 1.8]];
  const s = line('ax', 30, 178, 326, 178) + line('ax', 30, 8, 30, 178) + line('null', 30, Y(1.96), 326, Y(1.96)) + path('cv', Array.from({ length: 50 }, (_, i) => { const t = 0.09 + 0.91 * i / 49; return [X(t), Y(B(t))]; }))
    + line('ci', X(1), 14, X(1), 178) + path('zz', Z.map(([t, z]) => [X(t), Y(z)])) + Z.slice(1).map(([t, z]) => dot(X(t), Y(z), 3.4)).join('');
  return { svg: svg(340, 188, s + badge(1, X(0.66) + 16, Y(1.8) + 14) + badge(2, X(0.12), Y(1.96) - 12) + badge(3, X(0.32), Y(B(0.32)) - 18) + badge(4, X(1) + 16, 30)),
    lines: ['The Z-curve gains a point each time a study is added.', 'The dashed line is the usual cut-off, p = 0.05. Here the curve crosses it, then falls back.', 'The monitoring boundary is strict at first and relaxes as information builds up. This curve has not reached it.', 'The required information size: how many participants a conclusive answer needs.'],
    foot: 'Invented data. The boundary is a sketch of its usual shape, not a calculation.' };
}
function nma() {
  const N = { A: [170, 30], B: [60, 160], C: [280, 160] }, edge = (a, b, w, c = 'ed') => `<line class="${c}" style="stroke-width:${w}" x1="${N[a][0]}" y1="${N[a][1]}" x2="${N[b][0]}" y2="${N[b][1]}"/>`;
  const s = edge('A', 'B', 9) + edge('A', 'C', 3) + edge('B', 'C', 2, 'dash') + Object.entries(N).map(([k, [x, y]]) => dot(x, y, 19, 'node') + word(x, y + 6, k, 'nl')).join('');
  return { svg: svg(340, 190, s + badge(1, 98, 88) + badge(2, 243, 88) + badge(3, 170, 160)),
    lines: ['Many trials compared A with B, so this line is thick.', 'Fewer trials compared A with C.', 'No trial compared B with C. The network estimates that difference indirectly, through A.'] };
}
function medians() {
  const X = v => 80 + v * 24, a = curve(bell(0, 1), -3, 3, X, 140, 96) + curve(bell(0, 0.2), -0.8, 0.8, X, 140, 118) + line('ax', 6, 140, 154, 140) + span(X(0), X(1), 150) + span(X(-0.2), X(0), 150);
  const sg = 0.7, f = v => (v <= 0 ? 0 : Math.exp(-(Math.log(v) ** 2) / (2 * sg * sg)) / v), top = f(Math.exp(-sg * sg)), L = v => 10 + v * 36, mean = Math.exp(sg * sg / 2);
  const b = curve(v => f(v) / top, 0, 4, L, 140, 108) + line('ax', 6, 140, 156, 140) + line('ci', L(1), 34, L(1), 140) + line('fit', L(mean), 34, L(mean), 140);
  return { two: [['SD and standard error', svg(160, 166, a + badge(1, X(1) + 14, 154) + badge(2, X(-0.2) - 14, 154))], ['A skewed outcome', svg(160, 166, b + badge(3, L(1) - 4, 22) + badge(4, L(mean) + 14, 22))]],
    lines: ['The wide curve is the people. The SD measures its width.', 'The narrow curve is where the mean probably lies. The SE measures its width. With 25 people it is one fifth of the SD.', 'The median: half of the people lie on each side.', 'A few high values pull the mean away from the median, so one cannot simply stand in for the other.'],
    foot: 'Drawn to show the idea.' };
}
function baseline() {
  const draw = (P, n) => svg(160, 160, line('ax', 34, 10, 34, 150) + line('ax', 126, 10, 126, 150) + P.map(([a, b]) => line('ci', 34, a, 126, b) + dot(34, a, 4) + dot(126, b, 4, 'pa')).join('') + badge(n, 80, 14));
  return { two: [['High r', draw([[40, 60], [58, 80], [76, 95], [94, 114], [112, 131], [126, 147]], 1)], ['Low r', draw([[40, 116], [58, 62], [76, 140], [94, 82], [112, 100], [126, 52]], 2)]],
    lines: ['Each line is one person, from the start to the end. Here everyone changes by about the same amount, so the SD of the change is small.', 'Here the changes differ a lot from person to person, so the SD of the change is large.'] };
}
function hazard() {
  const X = v => 34 + v * 10.8, Y = v => 142 - v * 126, A = [[2, 0.94], [5, 0.88], [8, 0.8], [12, 0.74], [16, 0.66], [21, 0.6]], B = [[1, 0.9], [3, 0.8], [5, 0.68], [8, 0.56], [11, 0.46], [14, 0.38], [18, 0.3], [22, 0.25]];
  const steps = (S, c) => { let y = 1, d = `M${X(0)} ${Y(1)}`; for (const [t, v] of S) { d += `H${X(t).toFixed(1)}V${Y(v).toFixed(1)}`; y = v; } return `<path class="${c}" d="${d}H${X(24)}"/>`; };
  const risk = [[50, 40, 28, 14], [50, 27, 17, 8]].map((r, j) => `<line class="${j ? 'zz' : 'km'}" x1="8" x2="20" y1="${171 + j * 16}" y2="${171 + j * 16}"/>` + r.map((n, i) => word(X(i * 8), 175 + j * 16, n, 'tk')).join('')).join('');
  const s = line('ax', X(0), 12, X(0), 142) + line('ax', X(0), 142, X(24), 142) + [0, 8, 16, 24].map(v => line('ax', X(v), 142, X(v), 146) + word(X(v), 157, v, 'tk')).join('') + steps(A, 'km') + steps(B, 'zz') + risk;
  return { svg: svg(340, 198, s + badge(1, X(8) + 14, Y(0.8) - 14) + badge(2, X(14) + 14, Y(0.53)) + badge(3, X(24) + 22, 179)),
    lines: ['Each step down means that one or more people had the event.', 'The lower curve falls faster. The hazard ratio compares the speed of the two falls.', 'The numbers at risk: how many people were still being followed. Pooled uses them to rebuild the patients.'] };
}
function several() {
  const box = (x, y, k, n, c = '') => `<rect class="bx ${c}" x="${x}" y="${y}" width="58" height="36" rx="5"/>` + word(x + 29, y + 16, k, 'bk') + word(x + 29, y + 30, `n = ${n}`, 'tk');
  const a = box(6, 14, 'A', 50) + box(96, 14, 'C', 50, 'hot') + line('ci', 64, 32, 96, 32) + box(6, 76, 'B', 50) + box(96, 76, 'C', 50, 'hot') + line('ci', 64, 94, 96, 94);
  const b = box(6, 45, 'A + B', 100) + box(96, 45, 'C', 50, 'hot') + line('ci', 64, 63, 96, 63);
  return { two: [['Counted twice', svg(160, 142, a + badge(1, 125, 63))], ['Counted once', svg(160, 142, b + badge(2, 80, 100))]],
    lines: ['A and B are treatments and C is the control group. Two separate comparisons use the same 50 control patients twice.', 'With A and B combined into one group, every patient counts once.'],
    foot: 'n is the number of patients. Invented data.' };
}

export function drawPictures(hero, T) {
  return {
    reading: { title: 'The parts of a forest plot', svg: forestPicture(hero), foot: 'Acute kidney injury after TAVR vs SAVR, five studies, random-effects risk ratio. Example data.',
      lines: ['A square is one study’s estimate. A bigger square carries more weight.', 'The line through it is the study’s 95% confidence interval.', 'The dashed line marks no effect, which is 1 for a ratio.', 'The diamond is the pooled estimate. Its width is the 95% confidence interval.', 'The bar is the prediction interval: where the true effect in a new study would probably fall.'] },
    models: models(), het: het(), pi: pi(), tau: tau(), measures: measures(), zero: zero(T),
    funnel: { title: 'Two funnel plots: one symmetrical, one with an empty corner', two: [['Symmetrical', funnelPicture(false)], ['An empty corner', funnelPicture(true)]], foot: 'Invented data, drawn to show the two shapes.',
      lines: ['Each dot is a study. The largest, most precise studies are at the top.', 'The middle line is the pooled estimate.', 'Small studies are at the bottom, where chance spreads them more widely.', 'A gap here may mean that small studies are missing. It can also have other causes.'] },
    loo: loo(), subgroups: subgroups(), metareg: metareg(), trimfill: trimfill(), cumulative: cumulative(), tsa: tsa(), nma: nma(),
    medians: medians(), baseline: baseline(), hazard: hazard(), several: several(),
  };
}
