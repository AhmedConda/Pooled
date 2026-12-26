// Pooled: the pictures on the Learn page, one for each note. The parts of a picture are numbered, and the words
// sit beside it as ordinary text (see picture() in learn.js), so they translate and wrap. A picture that shows
// an analysis shows a published one, named under it; its numbers were worked out with R's meta package or are
// worked out here from the studies. Only the pictures of an idea (models, tau, rates, medians, baseline, paper) are drawings.
import { SCENARIOS } from './scenarios.js';
import { fromMedian } from './convert.js';
import { EXAMPLES } from './many-rows.js';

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
// [effect, SE] of a study: log odds ratio from events and totals, mean difference from mean, SD and n, log ratio from its interval.
const logOR = ([, a, n, c, m]) => [Math.log(a * (m - c) / ((n - a) * c)), Math.sqrt(1 / a + 1 / (n - a) + 1 / c + 1 / (m - c))];
const meanDiff = ([, m, s, n, c, d, k]) => [m - c, Math.sqrt(s * s / n + d * d / k)];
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
function correlations() {
  const R = SCENARIOS.cor.example.rows, X = v => 208 + v * 188, y = i => 12 + i * 14, z = r => [Math.atanh(r[1]), 1 / Math.sqrt(r[2] - 3)], at = n => R.findIndex(r => r[0] === n);
  const s = line('null', X(0), 4, X(0), 246) + R.map((r, i) => { const [e, se] = z(r); return word(4, y(i) + 4, /^Axelsson/.test(r[0]) ? r[0] : r[0].replace(/ \d{4}$/, ''), 'nm sm') + line('ci', X(Math.tanh(e - 1.96 * se)), y(i), X(Math.tanh(e + 1.96 * se)), y(i)) + square(X(r[1]), y(i), Math.sqrt(r[2]) / 3.4 + 2); }).join('')
    + diamond(X(0.0878), X(0.1488), X(0.2087), 236) + line('ax', X(-0.4), 250, X(0.6), 250) + [-0.4, -0.2, 0, 0.2, 0.4, 0.6].map(v => line('ax', X(v), 250, X(v), 254) + word(X(v), 266, String(v).replace('-', '−'), 'tk')).join('');   // the diamond is from meta
  return { svg: svg(340, 270, s + badge(1, X(0.0805) + 16, y(at('Jerant 2011'))) + badge(2, X(0.5552) + 14, y(at('Bruce 2010'))) + badge(3, X(0.2087) + 18, 234)),
    lines: ['This study has 771 people, so its interval is narrow.', 'This one has 55 people, so its interval is wide.', 'The pooled correlation is 0.15. It is small, but its interval, 0.09 to 0.21, leaves out 0, which means no correlation.'],
    foot: 'How conscientious people are and whether they take their medication as prescribed, 16 studies (Molloy et al., Annals of Behavioral Medicine 2014).' };
}
function rates() {
  const P = [[5, 1.4, 3.8], [2], [4, 2.7], [1], [3]], X = v => 30 + v * 56, y = i => 26 + i * 27;   // years followed, then the years in which the events came
  const s = P.map(([end, ...ev], i) => line('ci', X(0), y(i), X(end), y(i)) + line('ci', X(end), y(i) - 5, X(end), y(i) + 5) + ev.map(v => dot(X(v), y(i), 5.5, 'pa')).join('')).join('')
    + line('ax', X(0), 156, X(5), 156) + [0, 1, 2, 3, 4, 5].map(v => line('ax', X(v), 156, X(v), 160) + word(X(v), 172, v, 'tk')).join('') + word(170, 200, '3 ÷ (5 + 2 + 4 + 1 + 3) = 3 ÷ 15 = 0.2', 'big');
  return { svg: svg(340, 208, s + badge(1, X(2) + 18, y(1)) + badge(2, X(2.6), y(0) - 13) + badge(3, 26, 196)),
    lines: ['Each line is one person, for as long as they were followed. This one was followed for 2 years.', 'A dot is an event. This person had two, and both count.', 'All together, 3 events in 15 years of follow-up: 20 per 100 person-years.'],
    foot: 'Drawn to show the idea. A real result: in nine trials there were 4.3 bloodstream infections per 1,000 days with standard catheters, and the rate ratio for anti-infective catheters was 0.67, 95% CI 0.43 to 1.05 (Niel-Weise et al., Journal of Hospital Infection 2008).' };
}
function baujat() {
  // From meta, around the random-effects result: what each study adds to the heterogeneity, and how far the result moves without it.
  const D = [[0.59, 0.0025], [82.56, 0.0321], [101.38, 0.4952], [20.8, 0.6261], [7.13, 0.0225], [222.22, 0.0481], [7.21, 0.0997], [4.13, 0.0057], [24.63, 0.0871]], X = v => 30 + v * 1.24, Y = v => 172 - v * 232;
  const s = line('ax', 24, 178, 326, 178) + line('ax', 24, 8, 24, 178) + D.map(([x, y]) => dot(X(x), Y(y), 5, 'bub')).join('')
    + word(X(D[2][0]) + 12, Y(D[2][1]) + 4, 'Orpington-Moderate') + word(X(D[3][0]) + 12, Y(D[3][1]) + 4, 'Orpington-Severe') + word(X(D[5][0]) - 104, Y(D[5][1]) + 4, 'Montreal-Transfer');
  return { svg: svg(340, 186, s + badge(1, X(D[5][0]) + 18, Y(D[5][1])) + badge(2, X(D[3][0]) + 120, Y(D[3][1])) + badge(3, X(D[2][0]) + 132, Y(D[2][1]))),
    lines: ['This study adds almost half of the heterogeneity, because it is very precise. Leaving it out changes little.', 'Leaving out this study changes the pooled result the most.', 'This study does both: it adds a lot to the heterogeneity and moves the result. Look at it first.'],
    foot: 'Left to right: what the study adds to the heterogeneity. Bottom to top: how much the result changes without it. Days in hospital after a stroke, nine studies (Normand, Statistics in Medicine 1999).' };
}
function galbraith() {
  const S = STROKE.map(meanDiff), slope = pool(S).e, X = v => 30 + v * 290, Y = v => 34 - v * 10, g = d => line(d ? 'null' : 'fit', X(0), Y(d), X(1), Y(slope + d));
  const at = n => { const [e, se] = S[STROKE.findIndex(r => r[0] === n)]; return [X(1 / se), Y(e / se)]; }, far = at('Orpington-Moderate'), big = at('Montreal-Transfer');
  const s = line('ax', X(0), 8, X(0), 182) + line('ax', X(0), 182, X(1), 182) + g(0) + g(1.96) + g(-1.96) + S.map(([e, se]) => dot(X(1 / se), Y(e / se), 4.4)).join('') + word(far[0] + 12, far[1] + 4, 'Orpington-Moderate') + word(big[0] - 104, big[1] - 5, 'Montreal-Transfer');
  return { svg: svg(340, 188, s + badge(1, X(0.6), Y(slope * 0.6)) + badge(2, X(0.8), Y(slope * 0.8 - 1.96)) + badge(3, far[0] - 18, far[1]) + badge(4, big[0] + 18, big[1])),
    lines: ['The middle line is the common-effect result.', 'If only chance made the studies differ, about 95 of 100 would lie between the dashed lines.', 'This study is far below the lines. With specialist care its patients went home 55 days earlier. The common-effect result is only 3 to 4 days.', 'The most precise study is furthest right. It is above the lines, because it found almost no difference.'],
    foot: 'Six of the nine studies lie outside the lines, so chance alone does not explain the differences. Days in hospital after a stroke (Normand, Statistics in Medicine 1999).' };
}
function labbe() {
  const X = v => 40 + v * 3.9, Y = v => 172 - v * 2.5, S = REACT.map(([n, a, m, c, k]) => [n, 100 * c / k, 100 * a / m, Math.sqrt(1 / a - 1 / m + 1 / c - 1 / k)]), w = pool(S.map(r => [0, r[3]])).w, top = Math.max(...w);
  const at = n => S.find(r => r[0] === n), big = at('RECOVERY'), small = at('COVID STEROID');
  const s = line('ax', X(0), 8, X(0), 172) + line('ax', X(0), 172, X(70), 172) + [0, 20, 40, 60].map(v => line('ax', X(v), 172, X(v), 176) + word(X(v), 188, `${v}%`, 'tk') + line('ax', X(0) - 4, Y(v), X(0), Y(v)) + word(20, Y(v) + 4, `${v}%`, 'tk')).join('')
    + line('null', X(0), Y(0), X(65), Y(65)) + line('fit', X(0), Y(0), X(70), Y(70 * 0.8086)) + S.map((r, i) => dot(X(r[1]), Y(r[2]), 4 + 9 * Math.sqrt(w[i] / top), 'bub')).join('');   // the line is meta's random-effects risk ratio
  return { svg: svg(340, 194, s + badge(1, X(45), Y(45)) + badge(2, X(70) + 12, Y(56.6)) + badge(3, X(big[1]) + 12, Y(big[2]) + 22) + badge(4, X(small[1]) - 4, Y(small[2]) - 18)),
    lines: ['On the dashed diagonal the death rate is the same in both groups.', 'The line of the pooled result, a risk ratio of 0.81. It lies below the diagonal, so fewer patients died with steroids.', 'The largest trial, RECOVERY: 41% died without steroids and 29% with them.', 'A trial of only 29 patients. With so few, chance can move the circle a long way.'],
    foot: 'Left to right: deaths without steroids. Bottom to top: deaths with steroids. Critically ill COVID-19 patients, seven trials (WHO REACT, JAMA 2020).' };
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
// Survival every 3 months in the trial of Moertel et al. (1990), from its data (colon, in R's survival package): with chemotherapy, and without.
const every3 = L => L.map((v, i) => [3 * (i + 1), v]);
const CHEMO = every3([0.984, 0.97, 0.957, 0.918, 0.895, 0.872, 0.836, 0.803, 0.783, 0.76, 0.747, 0.743, 0.734, 0.711, 0.697, 0.681, 0.667, 0.657, 0.651, 0.634, 0.627, 0.623, 0.616, 0.607, 0.602, 0.597, 0.597, 0.577, 0.577, 0.561, 0.561, 0.561]);
const NONE = every3([1, 0.984, 0.946, 0.924, 0.879, 0.838, 0.803, 0.761, 0.736, 0.704, 0.672, 0.653, 0.628, 0.599, 0.577, 0.564, 0.554, 0.554, 0.542, 0.526, 0.509, 0.505, 0.494, 0.485, 0.474, 0.455, 0.455, 0.435, 0.435, 0.435, 0.408, 0.408]);
const fall = (X, Y, S, c) => { let d = `M${X(0).toFixed(1)} ${Y(1).toFixed(1)}`; for (const [t, v] of S) d += `H${X(t).toFixed(1)}V${Y(v).toFixed(1)}`; return `<path class="${c}" d="${d}"/>`; };
function hazard() {
  const X = v => 34 + v * 2.7, Y = v => 142 - v * 126;
  const risk = [[304, 244, 205, 128, 12], [315, 239, 177, 101, 7]].map((r, j) => `<line class="${j ? 'zz' : 'km'}" x1="2" x2="14" y1="${171 + j * 16}" y2="${171 + j * 16}"/>` + r.map((n, i) => word(X(i * 24), 175 + j * 16, n, 'tk')).join('')).join('');
  const s = line('ax', X(0), 12, X(0), 142) + line('ax', X(0), 142, X(96), 142) + [0, 24, 48, 72, 96].map(v => line('ax', X(v), 142, X(v), 146) + word(X(v), 157, v, 'tk')).join('') + fall(X, Y, CHEMO, 'km') + fall(X, Y, NONE, 'zz') + risk;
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
function paper() {
  const grey = (x, y, w) => `<rect class="tx" x="${x}" y="${y}" width="${w}" height="4" rx="2"/>`, mark = (x, y, w, h) => `<rect class="hl" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`;
  const page = `<rect class="bx" x="24" y="6" width="142" height="190" rx="5"/>` + [[36, 18, 96], [36, 28, 118], [36, 38, 80]].map(a => grey(...a)).join('')
    + [56, 72, 88, 104].map(y => line('ax', 36, y, 154, y)).join('') + [62, 78, 94].map((y, i) => grey(38, y, 34) + grey(i ? 88 : 84, y, i ? 18 : 26) + grey(i ? 128 : 124, y, i ? 18 : 26)).join('') + mark(82, 74, 30, 12)
    + [[36, 122, 118], [36, 134, 110], [36, 146, 118], [36, 158, 64]].map(a => grey(...a)).join('') + mark(70, 130, 80, 12);
  const row = (y, w) => `<rect class="bx hot" x="222" y="${y}" width="112" height="34" rx="5"/>` + grey(232, y + 11, w) + grey(232, y + 21, 28);
  const s = page + line('br', 113, 80, 221, 80) + line('br', 151, 136, 221, 136) + row(63, 62) + row(119, 78);
  return { svg: svg(340, 202, s + badge(1, 97, 62) + badge(2, 110, 120) + badge(3, 318, 84) + badge(3, 318, 140)),
    lines: ['A result in a table. The heading of its column and the notes under the table say which group it belongs to and what ± means.', 'A result that only a sentence gives. It is easy to miss when you read only the tables.', 'Keep the page of every result, so anyone can find it in the paper again.'], foot: 'Drawn to show the idea.' };
}
function graph() {
  // Means and SEs of 52 patients, from the trial's data (BtheB, in R's HSAUR package); the same figure is the example in Graph Reader.
  const M = [0, 2, 4, 6, 8], X = v => 48 + v * 32, Y = v => 172 - v * 5.2, off = 1.6;
  const G = [[[22, 2.1], [10.85, 1.26], [10.33, 1.33], [9.48, 1.55], [8.85, 1.17]], [[24.12, 1.61], [20.08, 2.3], [17.84, 2.43], [15.92, 2.56], [13.6, 2.29]]];
  const s = line('ax', 36, Y(30), 36, 172) + line('ax', 36, 172, 316, 172) + [0, 10, 20, 30].map(v => line('ax', 31, Y(v), 36, Y(v)) + word(20, Y(v) + 4, v, 'tk')).join('') + M.map(v => line('ax', X(v), 172, X(v), 176) + word(X(v), 188, v, 'tk')).join('')
    + G.map((S, g) => { const x = i => X(M[i]) + (g ? off : -off); return path(g ? 'km' : 'zz', S.map(([m], i) => [x(i), Y(m)])) + S.map(([m, e], i) => [line('ci', x(i), Y(m - e), x(i), Y(m + e)), line('ci', x(i) - 4, Y(m - e), x(i) + 4, Y(m - e)), line('ci', x(i) - 4, Y(m + e), x(i) + 4, Y(m + e)), dot(x(i), Y(m), 4, g ? 'pt' : 'pa')].join('')).join(''); }).join('');
  return { svg: svg(340, 196, s + badge(1, 50, Y(30) + 2) + badge(1, 50, 160) + badge(2, X(2) - 18, Y(10.85) + 6) + badge(3, X(2) + 16, Y(9.59) + 6)),
    lines: ['Two numbers on the axis, here 0 and 30, set the scale.', 'The centre of the point is the mean: 10.9 after 2 months.', 'The end of its error bar gives the SE, 1.26. For 27 people that is an SD of 6.5, because SD = SE × √n.'],
    foot: 'Depression score by month, with a computer programme for depression (lower line) and with usual care. The bars show the SE (Proudfoot et al., Psychological Medicine 2003).' };
}
// A long heading goes on two lines.
const lines2 = s => { const i = s.indexOf(' '); return s.length > 13 && i > 0 ? [s.slice(0, i), s.slice(i + 1)] : [s]; };
function many(T) {
  // Worked out by the calculator's own code (Luo 2018, Wan 2014, and the skewness test of Shi 2023).
  const rows = [0, 1, 2, 4].map(i => EXAMPLES.iqr[1][i]).map(([name, q1, med, q3, n]) => { const r = fromMedian({ q1, med, q3, n }); return [name, `${med} (${q1}–${q3})`, n, r.mean.luo.toFixed(1), r.sd.wan.toFixed(1), r.skew.skewed]; });
  const at = [124, 180, 236, 291], y = i => 58 + i * 30;
  const s = `<rect class="hl" x="206" y="2" width="112" height="160" rx="5"/>` + ['Median (IQR)', 'n', 'Mean', 'SD'].map((h, i) => (h === 'n' ? [h] : lines2(T(h))).map((w, k, l) => word(at[i], 29 - (l.length - 1 - k) * 12, w, 'bk')).join('')).join('') + line('ax', 4, 36, 316, 36)
    + rows.map((r, i) => word(4, y(i), r[0]) + r.slice(1, 5).map((v, j) => word(at[j], y(i), v, j > 1 ? 'bk' : 'tv')).join('') + (i < 3 ? line('rl', 4, y(i) + 11, 316, y(i) + 11) : '')).join('');
  return { svg: svg(340, 194, s + badge(1, 124, 180) + badge(2, 262, 180) + badge(3, 330, y(rows.findIndex(r => r[5])) - 4)),
    lines: ['What the papers report, one row per study.', 'The mean and SD, worked out in the same way for every row.', 'A row to check. These numbers look skewed, so a mean and SD describe them poorly.'],
    foot: 'Depression scores (PHQ-9) in four of the studies in McGrath et al., Statistical Methods in Medical Research 2020.' };
}
function survival() {
  const X = v => 14 + v * 1.36, Y = v => 132 - v * 112, at = (S, t) => S.find(p => p[0] === t)[1];
  const axes = line('ax', X(0), Y(1), X(0), 132) + line('ax', X(0), 132, X(96), 132) + [0, 24, 48, 72, 96].map(v => line('ax', X(v), 132, X(v), 136) + word(X(v), 148, v, 'tk')).join('');
  const a = axes + line('null', X(18), Y(1) - 8, X(18), 132) + fall(X, Y, CHEMO, 'km') + fall(X, Y, NONE, 'zz') + dot(X(18), Y(at(CHEMO, 18)), 3.4) + dot(X(18), Y(at(NONE, 18)), 3.4, 'pa') + `<ellipse class="gap" cx="${X(91)}" cy="${Y(0.485)}" rx="11" ry="21"/>`;
  // One place read too low: the line stays there until the curve has really fallen that far.
  let low = 1; const held = NONE.map(([t, v]) => [t, low = Math.min(low, t === 24 ? 0.5 : v)]);
  const b = axes + fall(X, Y, NONE, 'gh') + fall(X, Y, held, 'zz') + dot(X(24), Y(0.5), 4, 'pa');
  return { two: [['Any time can be read', svg(160, 154, a + badge(1, X(18), 98) + badge(2, X(91) - 4, Y(0.485) + 32))], ['One point too low', svg(160, 154, b + badge(3, X(24) - 4, Y(0.5) + 18))]],
    lines: ['At 18 months, which has no mark on this axis, 87% are alive with chemotherapy and 84% without.', 'At 96 months only 12 and 7 people are still followed, so this end of the curves is uncertain.', 'This point was read too low on purpose. The line stays down until the real curve, dashed, has fallen that far.'],
    foot: 'Survival in months after surgery for colon cancer, with chemotherapy (upper curve on the left) and without (Moertel et al., N Engl J Med 1990).' };
}
const ASTHMA = [['Heard', 2.09, 5.93, 97, 2.66, 4.95, 94, 34, 36], ['Lahdensuo', 2.8, 9, 56, 4.8, 7.2, 59, 13, 25], ['Neri', 2.1, 8, 32, 5.1, 14, 33]];
function compare(T) {
  // The headings stay in English, as in most people's files.
  const tab = (x, y, title, sd, hot) => word(x + 69, y + 12, title, 'bk') + ['Mean', 'SD', 'n'].map((h, i) => word(x + 72 + i * 28, y + 30, h, 'tk')).join('') + line('ax', x, y + 36, x + 138, y + 36)
    + `<rect class="${hot ? 'bx hot' : 'hl'}" x="${x + 86}" y="${y + 58}" width="28" height="18" rx="3"/>` + ASTHMA.map((r, i) => word(x, y + 52 + i * 20, r[0]) + [r[1], i === 1 ? sd : r[2], r[3]].map((v, j) => word(x + 72 + j * 28, y + 52 + i * 20, v, i === 1 && j === 1 ? 'bk' : 'tv')).join('')).join('');
  const s = tab(4, 0, T('File A'), 9, 1) + tab(198, 0, T('File B'), 1.2, 1) + tab(101, 116, T('The agreed table'), 9, 0);
  return { svg: svg(340, 214, s + badge(1, 170, 67) + badge(2, 256, 183) + badge(3, 170, 34)),
    lines: ['One value differs. Person B took the standard error, 9 ÷ √56 = 1.2, for the SD.', 'Both look at the paper again. The agreed table keeps the SD, 9, with the reason.', 'The other 8 of the 9 values are the same: 89%. That says how often the two agree, not that both are right.'],
    foot: 'Days off work with asthma education, three trials (Gibson et al., Cochrane review, 2002). The slip in file B was made up.' };
}
function figure(T) {
  const lrr = r => [Math.log(r[7] / r[3] / (r[8] / r[6])), Math.sqrt(1 / r[7] - 1 / r[3] + 1 / r[8] - 1 / r[6])], md = r => [r[1] - r[4], Math.sqrt(r[2] ** 2 / r[3] + r[5] ** 2 / r[6])];
  const panel = (y, letter, title, S, cell, X, ticks, name) => { const p = pool(S.map(x => x[1]), true), end = y + 34 + S.length * 18;
    return word(8, y + 12, letter, 'nl') + word(24, y + 11, title) + line('null', X(0), y + 22, X(0), end + 18)
      + S.map(([r, e], i) => { const yy = y + 34 + i * 18; return word(4, yy + 4, r[0]) + cell(r).map((c, j) => word(98 + j * 64, yy + 4, c, 'tv')).join('') + rowOf(X, yy, e, 8); }).join('') + pooledRow(X, end + 2, p) + word(4, end + 6, `I² = ${Math.round(100 * p.i2)}%`, 'nm sm')
      + line('ax', X(ticks[0]), end + 18, X(ticks.at(-1)), end + 18) + ticks.map((v, i) => line('ax', X(v), end + 18, X(v), end + 22) + word(X(v), end + 33, name[i], 'tk')).join(''); };
  const A = panel(0, 'A', T('Any day off work, risk ratio'), ASTHMA.slice(0, 2).map(r => [r, lrr(r)]), r => [`${r[7]}/${r[3]}`, `${r[8]}/${r[6]}`], v => 290 + v * 44, [0.25, 0.5, 1, 2].map(Math.log), [0.25, 0.5, 1, 2]);
  const B = panel(112, 'B', T('Days off work, mean difference'), ASTHMA.map(r => [r, md(r)]), r => [`${r[1]} (${r[2]})`, `${r[4]} (${r[5]})`], v => 290 + v * 8.6, [-8, -4, 0, 4], [-8, -4, 0, 4]);
  return { svg: svg(340, 238, A + B + badge(1, 208, 43) + badge(2, 62, 70 + 2) + badge(3, 326, 102) + badge(3, 326, 226)),
    lines: ['Each study’s own numbers, first with the education and then without, so readers can check the plot.', 'How much the studies disagree. With so few studies this is very uncertain.', 'Each panel has its own axis: a ratio, with no effect at 1, and a difference in days, with no effect at 0.'],
    foot: 'Days off work with and without asthma education (Gibson et al., Cochrane review, 2002), pooled with random effects.' };
}
// Numbers at risk are not survival, and a line that was followed wrongly.
function riskNumbers() {
  const X = v => 16 + v * 1.34, Y = v => 112 - v * 100, at = (S, t) => S.find(p => p[0] === t)[1];
  const axes = line('ax', X(0), Y(1), X(0), 112) + line('ax', X(0), 112, X(96), 112) + [0, 24, 48, 72, 96].map(v => line('ax', X(v), 112, X(v), 116) + word(X(v), 128, v, 'tk')).join('');
  const a = `<rect class="hl" x="${X(72) - 13}" y="137" width="26" height="18" rx="3"/>` + axes + fall(X, Y, CHEMO, 'km') + line('null', X(72), Y(at(CHEMO, 72)), X(72), 112) + dot(X(72), Y(at(CHEMO, 72)), 3.6, 'pa') + [304, 244, 205, 128, 12].map((n, i) => word(X(i * 24), 150, n, 'tk')).join('');
  // From month 12, where the curves touch, to month 54 the line follows the other curve.
  const wrong = NONE.map(([t, v]) => [t, t > 12 && t < 54 ? at(CHEMO, t) : v]);
  const b = axes + fall(X, Y, CHEMO, 'km') + fall(X, Y, NONE, 'gh') + fall(X, Y, wrong, 'zz');
  return { two: [['Numbers at risk', svg(160, 176, a + badge(1, X(72), Y(at(CHEMO, 72)) - 17) + badge(2, X(72), 166))], ['A line that jumped', svg(160, 176, b + badge(3, X(33), Y(0.77) - 17) + badge(4, X(36), Y(0.6) + 14))]],
    lines: ['At 72 months, survival with chemotherapy is 61%.', 'Only 128 of the 304 people are left, which is 42%. Some of the others had died, and the rest were alive when their follow-up ended.', 'Two lines touch at the start, and the coloured one jumped to the wrong curve. We did this on purpose.', 'The right line, dashed. Draw a part again brings the coloured one back to it.'],
    foot: 'Survival in months after surgery for colon cancer. Left: with chemotherapy. Right: with (upper curve) and without (Moertel et al., N Engl J Med 1990).' };
}
function inArticles(T) {
  // The means and SDs come from the calculator's own code (Luo 2018, Wan 2014). In the last row two digits of n are swapped.
  const rows = [1, 2, 0].map(i => EXAMPLES.iqr[1][i]).map(([name, q1, med, q3, n], i) => { const r = fromMedian({ q1, med, q3, n }); return [name.replace(/ \d{4}$/, ''), r.mean.luo.toFixed(1), r.sd.wan.toFixed(1), i === 2 ? 137 : n, `${med} (${q1}–${q3})`, n]; });
  const at = [92, 132, 172, 246, 310], y = i => 66 + i * 34;
  const s = word(98, 16, T('Your sheet'), 'bk') + word(272, 16, T('The article'), 'bk') + ['Mean', 'SD', 'n', 'Median (IQR)', 'n'].map((h, i) => word(at[i], 38, h === 'n' || h === 'SD' ? h : T(h), 'tk')).join('') + line('ax', 4, 46, 196, 46) + line('ax', 208, 46, 336, 46)
    + `<rect class="hl" x="74" y="${y(0) - 15}" width="76" height="22" rx="4"/><rect class="hl" x="210" y="${y(0) - 15}" width="72" height="22" rx="4"/><rect class="hl" x="156" y="${y(1) - 15}" width="32" height="22" rx="4"/><rect class="hl" x="294" y="${y(1) - 15}" width="32" height="22" rx="4"/><rect class="bx hot" x="156" y="${y(2) - 15}" width="32" height="22" rx="4"/>`
    + rows.map((r, i) => word(4, y(i), r[0]) + r.slice(1).map((v, j) => word(at[j], y(i), v, 'tv')).join('')).join('');
  return { svg: svg(340, 156, s + badge(1, 199, y(0) - 4) + badge(2, 199, y(1) - 4) + badge(3, 199, y(2) - 4)),
    lines: ['The article prints a median, and the sheet has a mean and SD. Converted, the median gives these two numbers, so Pooled shows you where they may come from.', 'The article prints this number of people. Pooled finds it and opens the place.', 'This number is not in the article. Two digits were swapped: 137 for 173.'],
    foot: 'Depression scores (PHQ-9) in three studies, with the medians as listed in McGrath et al., Statistical Methods in Medical Research 2020. The slip was made up.' };
}
function wording(T) {
  // One small trial, one very large trial (ISIS-4, in MAGNESIUM above) and eight trials together.
  const g = pool(GLP1.map(logRatio), true), of = ([e, se]) => ({ e, lo: e - 1.96 * se, hi: e + 1.96 * se }), small = REACT.find(r => /^DEXA/.test(r[0]));
  const X = v => 20 + (v - Math.log(0.25)) / Math.log(16) * 300, y = i => 40 + i * 50, f = v => Math.exp(v).toFixed(2);
  const row = (i, name, p) => word(4, y(i) - 14, name) + `<text class="tk" style="text-anchor:end" x="336" y="${y(i) - 14}">${f(p.e)} (${f(p.lo)}–${f(p.hi)})</text>` + (p.hi > Math.log(4) ? line('ci', X(p.lo), y(i), 320, y(i)) + square(X(p.e), y(i), 8) + `<path class="sq" d="M323 ${y(i)}l-7-4v8z"/>` : ciRow(X, y(i), p));
  const s = [0, 1, 2].map(i => line('null', X(0), y(i) - 8, X(0), i < 2 ? y(i) + 24 : 168)).join('') + row(0, T('GLP-1 drugs, eight trials'), g) + row(1, T('Steroids, one small trial'), of([Math.log(small[1] / small[2] / (small[3] / small[4])), Math.sqrt(1 / small[1] - 1 / small[2] + 1 / small[3] - 1 / small[4])])) + row(2, T('Magnesium, one very large trial'), of(MAGNESIUM[13]))
    + line('ax', 20, 168, 320, 168) + [0.25, 0.5, 1, 2, 4].map(v => line('ax', X(Math.log(v)), 168, X(Math.log(v)), 172) + word(X(Math.log(v)), 184, v, 'tk')).join('');
  return { svg: svg(340, 190, s + [0, 1, 2].map(i => badge(i + 1, [X(g.lo) - 16, 38, X(0) - 16][i], y(i))).join('')),
    lines: ['The interval leaves out 1, which is no effect. You can say that these drugs lowered the risk, and by how much.', 'The interval includes 1 and is very wide. The trial cannot tell whether the treatment helps or harms, so do not write that it had no effect.', 'The interval is narrow and close to 1. Here you can say that the treatment made little or no difference to deaths.'],
    foot: 'Left of 1 is better. Hazard ratio of cardiovascular events (Giugliano et al., 2021), risk ratio of death (DEXA-COVID 19, in WHO REACT, JAMA 2020) and odds ratio of death (ISIS-4, in Li et al., Cochrane review, 2007).' };
}

export function drawPictures(hero, T) {
  return {
    reading: { title: 'The parts of a forest plot', svg: forestPicture(hero), foot: STEROIDS,
      lines: ['A square is one study’s estimate. A bigger square carries more weight.', 'The line through it is the study’s 95% confidence interval.', 'The dashed line marks no effect, which is 1 for a ratio.', 'The diamond is the pooled estimate. Its width is the 95% confidence interval.', 'The bar is the prediction interval: where the true effect in a new study would probably fall.'] },
    models: models(), het: het(), pi: pi(), tau: tau(), measures: measures(), zero: zero(T),
    funnel: { title: 'Two funnel plots: one symmetrical, one with an empty corner', two: [['Symmetrical', funnelPicture(COACHING, 0.119, 0.55)], ['An empty corner', funnelPicture(MAGNESIUM, -0.013, 1.67, true)]],
      foot: 'Left: coaching for the SAT exam, 38 results (Kalaian and Raudenbush, Psychological Methods 1996). Right: magnesium after a heart attack, 22 trials (Li et al., Cochrane review, 2007).',
      lines: ['Each dot is a study. The largest, most precise studies are at the top.', 'The middle line is the pooled estimate.', 'Small studies are at the bottom, where chance spreads them more widely.', 'A gap here may mean that small studies are missing. It can also have other causes.'] },
    loo: loo(), correlations: correlations(), rates: rates(), baujat: baujat(), galbraith: galbraith(), labbe: labbe(), subgroups: subgroups(), metareg: metareg(), trimfill: trimfill(), cumulative: cumulative(), tsa: tsa(), nma: nma(),
    medians: medians(), baseline: baseline(), hazard: hazard(), several: several(),
    'from-paper': paper(), 'from-graph': graph(), 'many-studies': many(T), 'survival-at': survival(), 'two-people': compare(T), 'figure-data': figure(T),
    'risk-numbers': riskNumbers(), 'in-articles': inArticles(T), wording: wording(T),
  };
}
