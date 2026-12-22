// Pooled: the pictures on the Learn page, one for each note. The parts of a picture are numbered, and the words
// sit beside it as ordinary text (see picture() in learn.js), so they translate and wrap. A picture that shows
// an analysis shows a published one, named under it; its numbers were worked out with R's meta package or are
// worked out here from the studies. Only the pictures of an idea (models, tau, medians, baseline) are drawings.
import { SCENARIOS } from './scenarios.js';

const REACT = SCENARIOS.binary.example.rows, STROKE = SCENARIOS.continuous.example.rows, GLP1 = SCENARIOS.generic.example.rows;
// Magnesium after a heart attack, 22 trials (Li et al., Cochrane review CD002755, 2007): log odds ratio of death and its SE.
const MAGNESIUM = [[-0.83, 1.247], [-1.11, 0.598], [-1.298, 0.816], [-0.043, 1.43], [-1.281, 1.194], [-2.305, 1.074], [-0.675, 0.534], [0.223, 0.489], [-0.593, 0.922], [-0.298, 0.147], [-1.163, 0.55],
  [-0.793, 0.626], [-1.574, 0.576], [0.058, 0.032], [-0.056, 0.85], [1.099, 1.653], [-1.099, 0.484], [0.003, 0.071], [-1.792, 0.804], [-1.112, 1.641], [-0.443, 0.137], [-1.099, 1.165]];
// Coaching for the SAT exam, 38 results on the verbal part (Kalaian and Raudenbush, Psychological Methods 1996): standardised mean difference and its SE.
const COACHING = [[0.22, 0.29], [0.09, 0.23], [0.14, 0.32], [0.14, 0.21], [-0.01, 0.23], [0.14, 0.24], [0.18, 0.24], [0.01, 0.34], [0.13, 0.12], [0.25, 0.15], [0.31, 0.15], [0, 0.39], [0.01, 0.22],
  [0.67, 0.37], [-0.38, 0.4], [-0.24, 0.37], [0.29, 0.25], [0.13, 0.35], [0.5, 0.29], [0.74, 0.29], [-0.23, 0.5], [0.13, 0.31], [0.13, 0.21], [0.06, 0.23], [0.09, 0.2], [-0.1, 0.33],
  [-0.14, 0.32], [-0.16, 0.33], [-0.07, 0.33], [-0.02, 0.14], [0.06, 0.1], [0.06, 0.12], [0.15, 0.08], [0.17, 0.32], [0.02, 0.2], [-0.04, 0.18], [0.4, 0.41], [0.54, 0.28]];
const badge = (n, x, y) => `<g class="nb"><circle cx="${x}" cy="${y}" r="10"/><text x="${x}" y="${y + 4}">${n}</text></g>`;
function forestPicture(hero) {
  const lo = Math.log(0.25), hi = Math.log(4), X = v => 112 + (Math.log(Math.min(Math.max(v, 0.25), 4)) - lo) / (hi - lo) * 208, R = i => 42 + i * 27;
  let s = `<line class="null" x1="${X(1)}" x2="${X(1)}" y1="22" y2="262"/>`;
  hero.studies.forEach(([name, e, l, u, w], i) => {
    const y = R(i), z = Math.max(3, Math.sqrt(w) * 2.6);
    s += `<text class="nm" x="4" y="${y + 4}">${name}</text><line class="ci" x1="${X(l)}" x2="${X(u)}" y1="${y}" y2="${y}"/><rect class="sq" x="${X(e) - z / 2}" y="${y - z / 2}" width="${z}" height="${z}"/>`;
    if (l < 0.25) s += `<path class="sq" d="M${X(l) - 3} ${y}l7-4v8z"/>`;
    if (u > 4) s += `<path class="sq" d="M${X(u) + 3} ${y}l-7-4v8z"/>`;
  });
  const [e, l, u] = hero.pooled, y = 234;
  s += `<path class="dia" d="M${X(l)} ${y}L${X(e)} ${y - 8}L${X(u)} ${y}L${X(e)} ${y + 8}Z"/><line class="pi" x1="${X(hero.pi[0])}" x2="${X(hero.pi[1])}" y1="254" y2="254"/><line class="ax" x1="112" x2="320" y1="270" y2="270"/>`;
  [0.25, 0.5, 1, 2, 4].forEach(v => { s += `<line class="ax" x1="${X(v)}" x2="${X(v)}" y1="270" y2="275"/><text class="tk" x="${X(v)}" y="288">${v}</text>`; });
  s += badge(1, X(0.7076) - 13, R(2) - 20) + badge(2, X(1.6019) + 16, R(6)) + badge(3, X(1), 12) + badge(4, X(l) - 18, 232) + badge(5, X(hero.pi[1]) + 18, 254);
  return `<svg viewBox="0 0 340 294" aria-hidden="true">${s}</svg>`;
}
// A funnel plot of [effect, SE] pairs around their pooled estimate, with room for SEs up to top.
function funnelPicture(S, centre, top, gap) {
  const b = 150, X = v => 80 + (v - centre) * 38 / top * 1.17, Y = se => 8 + se * (b - 8) / top, half = top * 1.96;
  const cone = `<path class="cone" d="M${X(centre)} 8L${X(centre - half)} ${b}M${X(centre)} 8L${X(centre + half)} ${b}"/><line class="null" x1="80" x2="80" y1="6" y2="${b}"/><line class="ax" x1="2" x2="158" y1="${b}" y2="${b}"/>`;
  const dots = S.map(([e, se]) => dot(X(e), Y(se), 3.2)).join('');
  return `<svg viewBox="0 0 160 158" aria-hidden="true">${cone}${dots}${gap ? `<ellipse class="gap" cx="111" cy="98" rx="22" ry="34"/>${badge(4, 111, 98)}` : badge(1, 100, 13) + badge(2, 80, b - 10) + badge(3, 146, 112)}</svg>`;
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
// The same, cut off at the edges of the picture with an arrowhead.
const cutRow = (X, y, [e, se], z, x0, x1) => {
  const a = X(e - 1.96 * se), b = X(e + 1.96 * se);
  return line('ci', Math.max(a, x0), y, Math.min(b, x1), y) + square(X(e), y, z) + (a < x0 ? `<path class="sq" d="M${x0 - 3} ${y}l7-4v8z"/>` : '') + (b > x1 ? `<path class="sq" d="M${x1 + 3} ${y}l-7-4v8z"/>` : '');
};
// [effect, SE] of a study: log odds ratio from events and totals, mean difference from n, mean and SD, log ratio from its interval.
const logOR = ([, a, n, c, m]) => [Math.log(a * (m - c) / ((n - a) * c)), Math.sqrt(1 / a + 1 / (n - a) + 1 / c + 1 / (m - c))];
const meanDiff = ([, n, m, s, k, c, d]) => [m - c, Math.sqrt(s * s / n + d * d / k)];
const logRatio = ([, e, l, u]) => [Math.log(e), Math.log(u / l) / 3.92];
// [ratio, lower, upper] on the log scale, as pooledRow and rowOf want it.
const logs = ([e, l, u]) => ({ e: Math.log(e), lo: Math.log(l), hi: Math.log(u) });
const ciRow = (X, y, p, z = 8) => line('ci', X(p.lo), y, X(p.hi), y) + square(X(p.e), y, z);

// ---- one function for each note
const STEROIDS = 'Deaths in critically ill COVID-19 patients, steroids vs no steroids, seven trials, random-effects risk ratio (WHO REACT, JAMA 2020).';
const IDEA = 'A drawing of the idea. True effects cannot be seen in real data.';
function models() {
  const X = v => 80 + v * 62, S = [-0.55, 0.35, -0.2, 0.6, -0.05];
  const common = line('null', 80, 16, 80, 150) + S.map((e, i) => rowOf(X, 34 + i * 24, [e * 0.7, 0.42])).join('') + badge(1, 80, 10);
  const own = [-0.62, 0.42, -0.3, 0.58, -0.1], off = [0.22, -0.2, -0.24, 0.16, 0.2];
  const random = curve(bell(0.03, 0.5), -1.2, 1.25, X, 178, 24) + line('ax', 6, 178, 154, 178)
    + own.map((e, i) => rowOf(X, 34 + i * 24, [e + off[i], 0.42]) + dot(X(e), 34 + i * 24, 5, 'ring')).join('') + badge(2, X(own[3]) + 2, 88) + badge(3, 80, 168);
  return { two: [['Common effect', svg(160, 184, common)], ['Random effects', svg(160, 184, random)]],
    foot: IDEA, lines: ['Every study aims at the same true effect. They differ only by chance.', 'Each study has a true effect of its own, shown by a ring.', 'The curve shows how those true effects spread. The model estimates their average.'] };
}
function het() {
  const A = REACT.map(logOR), B = STROKE.map(meanDiff);
  const draw = (S, X, step, more) => { const p = pool(S, true); return svg(160, 180, S.map((s, i) => cutRow(X, 12 + i * step, s, 7, 5, 155)).join('') + pooledRow(X, 134, p) + word(80, 176, `I² = ${Math.round(100 * p.i2)}%`, 'big') + more(p, X)); };
  return { two: [['The studies agree', draw(A, v => 75 + v * 42, 17, () => badge(1, 142, 46))], ['The studies disagree', draw(B, v => 118 + v * 0.95, 13, (p, X) => { const t = Math.sqrt(p.t2); return span(X(p.e), X(p.e + t), 153) + badge(3, X(p.e + t) + 16, 151) + badge(2, 16, 92); })]],
    lines: ['The intervals overlap. Chance alone could explain most of these differences, so I² is low.', 'The squares lie far apart and many intervals do not even touch. Chance cannot explain that, so I² is high.', 'τ measures how far the studies’ true effects typically lie from their average.'],
    foot: 'Left: steroids for COVID-19, seven trials (WHO REACT, JAMA 2020). Right: days in hospital after a stroke, nine studies (Normand, Statistics in Medicine 1999).' };
}
function pi() {
  const X = v => 278 + v * 280, p = logs([0.861, 0.787, 0.942]), [lo, hi] = [0.718, 1.035].map(Math.log);   // from meta; the same as in the paper
  const s = line('null', X(0), 6, X(0), 196) + GLP1.map((r, i) => word(4, 20 + i * 18, r[0].replace(/ 20\d\d$/, '')) + rowOf(X, 16 + i * 18, logRatio(r), 8)).join('') + pooledRow(X, 164, p) + line('pi', X(lo), 186, X(hi), 186);
  return { svg: svg(340, 202, s + badge(1, X(p.lo) - 18, 164) + badge(2, X(lo) - 16, 186) + badge(3, X(0) + 26, 186)),
    lines: ['The diamond shows where the average effect probably lies.', 'The bar shows where the true effect in a new study would probably fall. It is wider because the studies differ.', 'Here the bar crosses the no-effect line and the diamond does not. The average effect is clear, but a new study could still show no effect.'],
    foot: 'GLP-1 drugs for diabetes and major cardiovascular events, hazard ratios from eight trials (Giugliano et al., Cardiovascular Diabetology 2021).' };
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
  return { two: [['No steroids', people(41, 1)], ['Steroids', people(29, 2)]],
    lines: ['Without steroids, 283 of 683 patients died: 41 of every 100.', 'With steroids, 95 of 324 died: 29 of every 100.'],
    foot: 'Risk ratio: 29 ÷ 41 = 0.71. Odds ratio: (29 ÷ 71) ÷ (41 ÷ 59) = 0.59. Risk difference: 12 fewer per 100. The same result, told in three ways. Data: COVID-19 patients on a ventilator in the RECOVERY trial (WHO REACT, JAMA 2020).' };
}
function zero(T) {
  const tab = (a, b, n) => `<table class="lf-tab" dir="auto"><thead><tr><td></td><th scope="col">${T('Events')}</th><th scope="col">${T('No events')}</th></tr></thead><tbody><tr><th scope="row">${T('Treatment')}</th><td class="hot">${a[0]}</td><td>${a[1]}</td></tr><tr><th scope="row">${T('Control')}</th><td>${b[0]}</td><td>${b[1]}</td></tr></tbody></table>${svg(160, 24, badge(n, 80, 12))}`;
  return { two: [['As reported', tab([0, 75], [1, 74], 1)], ['With 0.5 added', tab([0.5, 75.5], [1.5, 74.5], 2)]],
    lines: ['No one in the treatment group had the event. The ratio is 0, which has no logarithm, so it cannot be pooled as it is.', 'meta adds 0.5 to all four cells. Now there is a ratio to pool, with a wide interval.'],
    foot: 'Deaths in the trial by Santoro (2000), one of 22 trials of magnesium after a heart attack (Li et al., Cochrane review, 2007).' };
}
function loo() {
  // Random-effects risk ratios from meta, each with one trial left out.
  const S = [['DEXA-COVID 19', 0.8029, 0.6797, 0.9484], ['CoDEX', 0.7447, 0.6348, 0.8737], ['RECOVERY', 0.8825, 0.7424, 1.0489], ['CAPE COVID', 0.8318, 0.6970, 0.9926], ['COVID STEROID', 0.7949, 0.6749, 0.9362], ['REMAP-CAP', 0.8164, 0.6701, 0.9947], ['Steroids-SARI', 0.7955, 0.6637, 0.9533]];
  const X = v => 304 + v * 300, all = logs([0.8086, 0.6847, 0.9549]);
  const s = line('null', X(0), 6, X(0), 190) + S.map(([n, ...r], i) => word(28, 22 + i * 23, `− ${n}`) + ciRow(X, 18 + i * 23, logs(r))).join('') + pooledRow(X, 180, all);
  return { svg: svg(340, 194, s + badge(1, 12, 18) + badge(2, X(0) + 24, 64 - 14) + badge(3, X(all.lo) - 18, 180)),
    lines: ['Each row is the pooled result with one study left out. In the first row it is DEXA-COVID 19.', 'Without RECOVERY, the largest trial, the interval crosses the no-effect line, so the conclusion depends on that trial.', 'The diamond is the result with all seven studies.'],
    foot: STEROIDS };
}
function subgroups() {
  const low = [2, 3, 4, 5], G = [low, [0, 1, 6]].map(g => g.map(i => logOR(REACT[i]))), P = G.map(g => pool(g)), X = v => 190 + v * 92, Y0 = [16, 116];
  const s = line('null', X(0), 6, X(0), 192) + G.map((g, j) => g.map((r, i) => cutRow(X, Y0[j] + i * 18, r, 8, 12, 328)).join('') + pooledRow(X, Y0[j] + g.length * 18 + 4, P[j])).join('') + span(X(P[0].e), X(P[1].e), 200);
  return { svg: svg(340, 226, s + badge(1, X(P[0].lo) - 18, 92) + badge(2, X(P[1].hi) + 20, 174) + badge(3, (X(P[0].e) + X(P[1].e)) / 2, 213)),
    lines: ['The pooled effect in the four trials that gave low doses.', 'The pooled effect in the three trials that gave high doses.', 'The test for subgroup differences asks whether chance alone could explain this gap. Here it could (p = 0.21).'],
    foot: 'Steroids for critically ill COVID-19 patients, odds ratios of death (WHO REACT, JAMA 2020).' };
}
function metareg() {
  // Distance from the equator in degrees, log risk ratio of tuberculosis, random-effects weight (%). The line is meta's meta-regression.
  const D = [[44, -0.8893, 5.06], [55, -1.5854, 6.36], [42, -1.3481, 4.44], [52, -1.4416, 9.7], [13, -0.2175, 8.87], [44, -0.7861, 10.1], [19, -1.6209, 6.03], [13, 0.012, 10.19], [27, -0.4694, 8.74], [42, -1.3713, 8.37], [18, -0.3394, 9.93], [33, 0.4459, 3.82], [33, -0.0173, 8.4]];
  const at = x => 0.2515 - 0.0291 * x, X = v => 28 + (v - 8) * 5.8, Y = v => 46 - v * 72;
  const s = line('ax', 24, 176, 324, 176) + line('ax', 24, 6, 24, 176) + line('null', 24, Y(0), 324, Y(0)) + [10, 20, 30, 40, 50].map(v => line('ax', X(v), 176, X(v), 180) + word(X(v), 192, `${v}°`, 'tk')).join('')
    + D.map(([x, y, w]) => dot(X(x), Y(y), Math.sqrt(w) * 2.6, 'bub')).join('') + line('fit', X(10), Y(at(10)), X(57), Y(at(57)));
  return { svg: svg(340, 196, s + badge(1, X(52) - 20, Y(-1.4416) + 14) + badge(2, X(57) + 6, Y(at(57)) - 16) + badge(3, X(19), Y(-1.6209) - 20)),
    lines: ['Each bubble is a study. A bigger bubble carries more weight.', 'The line shows how the effect changes as the study-level number, along the bottom, goes up. Here it is the distance from the equator: the vaccine protected better further away.', 'The further the bubbles lie from the line, the less that number explains.'],
    foot: 'BCG vaccine against tuberculosis, 13 trials, log risk ratios (Colditz et al., JAMA 1994).' };
}
function trimfill() {
  // The ten studies that meta's trim-and-fill adds, and the random-effects estimate before and after.
  const added = [[1.123, 0.484], [1.123, 1.165], [1.134, 0.598], [1.136, 1.641], [1.188, 0.55], [1.305, 1.194], [1.323, 0.816], [1.599, 0.576], [1.816, 0.804], [2.329, 1.074]], from = Math.log(0.579), to = Math.log(0.909);
  const X = v => 160 + (v - to) * 48, Y = se => 8 + se * 86, b = 156, half = (b - 8) / 86 * 1.96;
  const s = path('cone', [[X(to), 8], [X(to - half), b]]) + path('cone', [[X(to), 8], [X(to + half), b]]) + line('ax', 6, b, 314, b) + line('null', X(from), 6, X(from), b) + line('fit', X(to), 6, X(to), b)
    + MAGNESIUM.map(([e, se]) => dot(X(e), Y(se), 4)).join('') + added.map(([e, se]) => dot(X(e), Y(se), 4, 'ring')).join('');
  return { svg: svg(320, 164, s + badge(1, 32, 78) + badge(2, 288, 78) + badge(3, X(to) + 24, 14)),
    lines: ['Many of the small studies on this side have no partners on the other side.', 'Trim-and-fill adds the partners, drawn as open circles.', 'The pooled estimate moves from the dashed line to the solid one: the odds ratio goes from 0.58 to 0.91.'],
    foot: 'Magnesium after a heart attack, 22 trials, odds ratios of death (Li et al., Cochrane review, 2007).' };
}
function cumulative() {
  // Common-effect odds ratios from meta, each with one more trial, in the order they were published.
  const S = [['MRC-1 1974', 0.7197, 0.4890, 1.0593], ['CDP 1976', 0.7005, 0.5309, 0.9242], ['MRC-2 1979', 0.7491, 0.6151, 0.9123], ['GASP 1979', 0.7558, 0.6293, 0.9079], ['PARIS 1980', 0.7639, 0.6484, 0.8999], ['AMIS 1980', 0.9020, 0.7965, 1.0214], ['ISIS-2 1988', 0.8969, 0.8405, 0.9570]];
  const X = v => 306 + v * 235, last = logs(S[6].slice(1));
  const s = line('null', X(0), 6, X(0), 172) + S.map(([n, ...r], i) => word(28, 20 + i * 23, i ? `+ ${n}` : n) + (i < 6 ? ciRow(X, 16 + i * 23, logs(r)) : pooledRow(X, 16 + i * 23, last))).join('');
  return { svg: svg(340, 178, s + badge(1, 12, 16) + badge(2, 12, 62) + badge(3, X(last.lo) - 18, 154)),
    lines: ['The first row is the first study alone.', 'Each row adds one more study. The interval usually gets narrower.', 'The last row is the result with all the studies.'],
    foot: 'Aspirin after a heart attack, odds ratios of death from seven trials (Fleiss, Statistical Methods in Medical Research 1993).' };
}
function tsa() {
  // From RTSA: common effect, 5% alpha, 90% power, a 10% lower risk. Share of the information, Z, boundary (not reachable before the third trial).
  const D = [[0.038, 1.67], [0.084, 2.51], [0.135, 2.87, 6.38], [0.154, 2.99, 5.62], [0.191, 3.22, 5.01], [0.328, 1.63, 3.75]], K = [...D.filter(d => d[2]).map(d => [d[0], d[2]]), [1, 1.96]];
  // Between the points it was worked out for, the boundary follows its usual shape, c / √t.
  const B = t => { const i = Math.max(1, K.findIndex(k => k[0] >= t)), [[a, p], [b, q]] = [K[i - 1], K[i]], c = p * Math.sqrt(a) + (q * Math.sqrt(b) - p * Math.sqrt(a)) * (t - a) / (b - a); return c / Math.sqrt(t); };
  const X = v => 30 + v * 270, Y = z => 178 - z * 26;
  const s = line('ax', 30, 178, 326, 178) + line('ax', 30, 8, 30, 178) + line('null', 30, Y(1.96), 326, Y(1.96)) + path('cv', Array.from({ length: 60 }, (_, i) => { const t = 0.135 + 0.865 * i / 59; return [X(t), Y(B(t))]; }))
    + line('ci', X(1), 14, X(1), 178) + path('zz', [[X(0), Y(0)], ...D.map(d => [X(d[0]), Y(d[1])])]) + D.map(d => dot(X(d[0]), Y(d[1]), 3.4)).join('');
  return { svg: svg(340, 188, s + badge(1, X(0.328) + 16, Y(1.63) + 12) + badge(2, X(0.62), Y(1.96) + 14) + badge(3, X(0.36), Y(B(0.36)) - 18) + badge(4, X(1) + 16, 30)),
    lines: ['The Z-curve gains a point each time a study is added.', 'The dashed line is the usual cut-off, p = 0.05. Here the curve crosses it, then falls back.', 'The monitoring boundary is strict at first and relaxes as information builds up. This curve has not reached it.', 'The required information size: how many participants a conclusive answer needs. Here it is about 33,000.'],
    foot: 'Aspirin after a heart attack, the six trials published by 1980 (Fleiss, Statistical Methods in Medical Research 1993). Set to detect a 10% lower risk of death.' };
}
function nma() {
  const N = { Placebo: [64, 36], Pramipexole: [276, 36], Ropinirole: [40, 122], Bromocriptine: [170, 154], Cabergoline: [300, 122] };
  const edge = (a, b, w, c = 'ed') => `<line class="${c}" style="stroke-width:${w}" x1="${N[a][0]}" y1="${N[a][1]}" x2="${N[b][0]}" y2="${N[b][1]}"/>`;
  const s = edge('Placebo', 'Cabergoline', 2, 'dash') + edge('Placebo', 'Pramipexole', 7) + edge('Placebo', 'Ropinirole', 3) + edge('Placebo', 'Bromocriptine', 3) + edge('Pramipexole', 'Bromocriptine', 3) + edge('Ropinirole', 'Bromocriptine', 7) + edge('Bromocriptine', 'Cabergoline', 7)
    + Object.entries(N).map(([k, [x, y]]) => dot(x, y, 11, 'node') + word(x, y + (y < 60 ? -18 : 28), k, 'bk')).join('');
  return { svg: svg(340, 192, s + badge(1, 170, 36) + badge(2, 52, 79) + badge(3, 170, 75)),
    lines: ['Two trials compared pramipexole with placebo, so this line is thick.', 'One trial compared ropinirole with placebo, so this line is thin.', 'No trial compared cabergoline with placebo. The network estimates that difference indirectly, through bromocriptine.'],
    foot: 'Drugs for Parkinson’s disease, seven trials (Franchini et al., Research Synthesis Methods 2012).' };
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
    lines: ['Each line is one person, from the start to the end. Here everyone changes by about the same amount, so the SD of the change is small.', 'Here the changes differ a lot from person to person, so the SD of the change is large.'], foot: 'Drawn to show the idea.' };
}
function hazard() {
  // Survival every 3 months, from the trial's data (colon, in R's survival package).
  const every3 = L => L.map((v, i) => [3 * (i + 1), v]), X = v => 34 + v * 2.7, Y = v => 142 - v * 126;
  const A = every3([0.984, 0.97, 0.957, 0.918, 0.895, 0.872, 0.836, 0.803, 0.783, 0.76, 0.747, 0.743, 0.734, 0.711, 0.697, 0.681, 0.667, 0.657, 0.651, 0.634, 0.627, 0.623, 0.616, 0.607, 0.602, 0.597, 0.597, 0.577, 0.577, 0.561, 0.561, 0.561]);
  const B = every3([1, 0.984, 0.946, 0.924, 0.879, 0.838, 0.803, 0.761, 0.736, 0.704, 0.672, 0.653, 0.628, 0.599, 0.577, 0.564, 0.554, 0.554, 0.542, 0.526, 0.509, 0.505, 0.494, 0.485, 0.474, 0.455, 0.455, 0.435, 0.435, 0.435, 0.408, 0.408]);
  const steps = (S, c) => { let d = `M${X(0)} ${Y(1)}`; for (const [t, v] of S) d += `H${X(t).toFixed(1)}V${Y(v).toFixed(1)}`; return `<path class="${c}" d="${d}"/>`; };
  const risk = [[304, 244, 205, 128, 12], [315, 239, 177, 101, 7]].map((r, j) => `<line class="${j ? 'zz' : 'km'}" x1="2" x2="14" y1="${171 + j * 16}" y2="${171 + j * 16}"/>` + r.map((n, i) => word(X(i * 24), 175 + j * 16, n, 'tk')).join('')).join('');
  const s = line('ax', X(0), 12, X(0), 142) + line('ax', X(0), 142, X(96), 142) + [0, 24, 48, 72, 96].map(v => line('ax', X(v), 142, X(v), 146) + word(X(v), 157, v, 'tk')).join('') + steps(A, 'km') + steps(B, 'zz') + risk;
  return { svg: svg(340, 198, s + badge(1, X(39) + 8, Y(0.74) - 16) + badge(2, X(54), Y(0.55) + 20) + badge(3, X(96) + 26, 179)),
    lines: ['Each step down means that one or more people had the event.', 'The lower curve falls faster. The hazard ratio compares the speed of the two falls. Here it is 0.69.', 'The numbers at risk: how many people were still being followed. Pooled uses them to rebuild the patients.'],
    foot: 'Survival in months after surgery for colon cancer, with chemotherapy (upper curve) and without (Moertel et al., N Engl J Med 1990), drawn every 3 months.' };
}
function several() {
  const box = (x, y, k, n, c = '') => `<rect class="bx ${c}" x="${x}" y="${y}" width="62" height="36" rx="5"/>` + word(x + 31, y + 16, k, 'bk') + word(x + 31, y + 30, `n = ${n}`, 'tk');
  const a = box(4, 14, 'A', 71) + box(94, 14, 'C', 76, 'hot') + line('ci', 66, 32, 94, 32) + box(4, 76, 'B', 81) + box(94, 76, 'C', 76, 'hot') + line('ci', 66, 94, 94, 94);
  const b = box(4, 45, 'A + B', 152) + box(94, 45, 'C', 76, 'hot') + line('ci', 66, 63, 94, 63);
  return { two: [['Counted twice', svg(160, 142, a + badge(1, 125, 63))], ['Counted once', svg(160, 142, b + badge(2, 80, 100))]],
    lines: ['A is pramipexole, B is bromocriptine and C is placebo. Two separate comparisons use the same 76 placebo patients twice.', 'With A and B combined into one group, every patient counts once.'],
    foot: 'n is the number of patients. A trial in Parkinson’s disease (Guttman 1997, from Franchini et al., Research Synthesis Methods 2012).' };
}

export function drawPictures(hero, T) {
  return {
    reading: { title: 'The parts of a forest plot', svg: forestPicture(hero), foot: STEROIDS,
      lines: ['A square is one study’s estimate. A bigger square carries more weight.', 'The line through it is the study’s 95% confidence interval.', 'The dashed line marks no effect, which is 1 for a ratio.', 'The diamond is the pooled estimate. Its width is the 95% confidence interval.', 'The bar is the prediction interval: where the true effect in a new study would probably fall.'] },
    models: models(), het: het(), pi: pi(), tau: tau(), measures: measures(), zero: zero(T),
    funnel: { title: 'Two funnel plots: one symmetrical, one with an empty corner', two: [['Symmetrical', funnelPicture(COACHING, 0.119, 0.55)], ['An empty corner', funnelPicture(MAGNESIUM, -0.013, 1.67, true)]],
      foot: 'Left: coaching for the SAT exam, 38 results (Kalaian and Raudenbush, Psychological Methods 1996). Right: magnesium after a heart attack, 22 trials (Li et al., Cochrane review, 2007).',
      lines: ['Each dot is a study. The largest, most precise studies are at the top.', 'The middle line is the pooled estimate.', 'Small studies are at the bottom, where chance spreads them more widely.', 'A gap here may mean that small studies are missing. It can also have other causes.'] },
    loo: loo(), subgroups: subgroups(), metareg: metareg(), trimfill: trimfill(), cumulative: cumulative(), tsa: tsa(), nma: nma(),
    medians: medians(), baseline: baseline(), hazard: hazard(), several: several(),
  };
}
