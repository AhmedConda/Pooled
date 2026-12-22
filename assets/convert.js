// Convert page: the conversions, as plain functions with no page or network access.
// Each takes one object of numbers and returns its results, or { error: code } when the input
// cannot be right: a wrong number is worse than no number. Blank inputs are null, undefined or ''.
// tests/convert.html checks every function against R (tools/convert/reference.R).
//
// Codes: missing, n (sample size), order (numbers in the wrong order), negative, positive (must be
// above zero), level (0.95, not 95), p, r (-1 to 1), tails, direction, percent, decimals,
// zero (a difference of 0), impossible (no correlation or risk fits these numbers), method,
// events (none, more than the people, or not whole), risk (a control risk of 0.2, not 20).

// ---- checking the input
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isBlank = v => v === null || v === undefined || v === '';
const missing = (i, keys) => !i || keys.some(k => !isNum(i[k]));
const badN = (n, least = 2) => !Number.isInteger(n) || n < least;
const badLevel = v => !(v > 0 && v < 1);
const fail = error => ({ error });

// ---- t and normal quantiles. "Upper" is the area above the value, so 0.025 gives about 1.96;
// working with the small area keeps tiny p values exact.
// Gamma(a + 1/2) / Gamma(a): a series that is exact to 15 digits once a is 50 or more.
function gammaRatio(a) {
  let k = 1; for (; a < 50; a++) k *= a / (a + 0.5);
  return k * Math.sqrt(a) * (1 + (-1 / 8 + (1 / 128 + (5 / 1024 + (-21 / 32768 - 399 / 262144 / a) / a) / a) / a) / a);
}
function betaFraction(a, b, x) {             // continued fraction of the incomplete beta function (Lentz)
  let c = 1, d = 1 / (1 - (a + b) * x / (a + 1)), h = d;
  for (let m = 1; m < 1e4; m++) {
    const even = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), odd = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / (1 + even * d); c = 1 + even / c; h *= d * c;
    d = 1 / (1 + odd * d); c = 1 + odd / c; h *= d * c;
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return h;
}
function tCurve(df) {
  const a = df / 2, g = gammaRatio(a) / Math.sqrt(Math.PI);
  return {
    density: t => g / Math.sqrt(df) * Math.exp(-(a + 0.5) * Math.log1p(t * t / df)),
    area: t => {
      const x = df / (df + t * t), y = t * t / (df + t * t), front = g * Math.exp(-a * Math.log1p(t * t / df)) * Math.sqrt(y);
      return x < (a + 1) / (a + 2.5) ? front * betaFraction(a, 0.5, x) / a / 2 : 0.5 - front * betaFraction(0.5, a, y);
    },
  };
}
const NORMAL = {
  density: z => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI),
  area: z => {
    if (z < 3) { let sum = z, term = z; for (let k = 3; k < 120; k += 2) sum += term *= z * z / k; return 0.5 - NORMAL.density(z) * sum; }
    let f = z; for (let k = 200; k > 0; k--) f = z + k / f;
    return NORMAL.density(z) / f;
  },
};
function upper(curve, area) {                // Newton's method on the log of the area, kept inside a bracket
  if (area > 0.5) return -upper(curve, 1 - area);
  if (area === 0.5) return 0;
  let lo = 0, hi = Infinity, t = 0;
  for (let i = 0; i < 400; i++) {
    const p = curve.area(t); if (p > area) lo = t; else hi = t;
    let next = t + Math.log(p / area) * p / curve.density(t);
    if (!(next >= lo && next <= hi)) next = hi === Infinity ? 2 * t + 1 : (lo + hi) / 2;
    if (Math.abs(next - t) <= 1e-14 * next) return next;
    t = next;
  }
  return t;
}
export const tUpper = (area, df) => upper(tCurve(df), area);
export const zUpper = area => upper(NORMAL, area);
// How many standard errors a CI reaches either side: t with these degrees of freedom, or z.
const reach = (level, df, dist) => dist === 'z' ? zUpper((1 - level) / 2) : tUpper((1 - level) / 2, df);

// ---- median with quartiles, range or both, to mean and SD
// Wan 2014 prints these two tables for small samples and a formula for larger ones. R's meta
// uses the tables, so the page does too. The first is for n = 1 to 50, the second for n = 4Q + 1, Q = 1 to 50.
const WAN_RANGE = [
  0, 1.128, 1.693, 2.059, 2.326, 2.534, 2.704, 2.847, 2.97, 3.078, 3.173, 3.259, 3.336, 3.407, 3.472, 3.532, 3.588, 3.64, 3.689, 3.735, 3.778, 3.819,
  3.858, 3.895, 3.931, 3.964, 3.997, 4.027, 4.057, 4.086, 4.113, 4.139, 4.165, 4.189, 4.213, 4.236, 4.259, 4.28, 4.301, 4.322, 4.341, 4.361, 4.379,
  4.398, 4.415, 4.433, 4.45, 4.466, 4.482, 4.498
];
const WAN_IQR = [
  0.99, 1.144, 1.206, 1.239, 1.26, 1.274, 1.284, 1.292, 1.298, 1.303, 1.307, 1.311, 1.313, 1.316, 1.318, 1.32, 1.322, 1.323, 1.324, 1.326, 1.327,
  1.328, 1.329, 1.33, 1.33, 1.331, 1.332, 1.332, 1.333, 1.333, 1.334, 1.334, 1.335, 1.335, 1.336, 1.336, 1.336, 1.337, 1.337, 1.337, 1.338, 1.338,
  1.338, 1.338, 1.339, 1.339, 1.339, 1.339, 1.339, 1.34
];
const wanRange = n => n > 50 ? 2 * zUpper(1 - (n - 0.375) / (n + 0.25)) : WAN_RANGE[n - 1];
const wanIQR = n => n > 201 ? 2 * zUpper(1 - (0.75 * n - 0.125) / (n + 0.25)) : WAN_IQR[Math.ceil((n - 1) / 4) - 1];

// The method the page picks unless the user chooses another.
export const DEFAULTS = { iqr: { mean: 'luo', sd: 'wan' }, range: { mean: 'luo', sd: 'wan' }, five: { mean: 'luo', sd: 'shi' } };

function readMedian(i) {
  const given = k => !isBlank(i?.[k]), hasIQR = given('q1') || given('q3'), hasRange = given('min') || given('max');
  const keys = [...(hasRange ? ['min'] : []), ...(hasIQR ? ['q1'] : []), 'med', ...(hasIQR ? ['q3'] : []), ...(hasRange ? ['max'] : [])];
  if (keys.length === 1 || missing(i, ['n', ...keys])) return fail('missing');
  if (badN(i.n)) return fail('n');
  if (keys.some((k, j) => j && i[k] < i[keys[j - 1]])) return fail('order');
  return { kind: hasIQR && hasRange ? 'five' : hasIQR ? 'iqr' : 'range', keys };
}

// Every method for the numbers given. Hozo's mean is the same formula as Wan's, so both are returned but the page shows one.
export function fromMedian(i) {
  const { kind, error } = readMedian(i); if (error) return fail(error);
  const { n, min, q1, med, q3, max } = i, mean = {}, sd = {};
  const lean = (lo, hi) => hi > lo ? Math.abs(lo + hi - 2 * med) / (hi - lo) : null;   // 0 when the median is in the middle
  let stat, cut;                             // Shi 2023: skewed when the statistic is above the cut-off
  if (kind === 'iqr') {
    mean.luo = (0.7 + 0.39 / n) * (q1 + q3) / 2 + (0.3 - 0.39 / n) * med;
    mean.wan = (q1 + med + q3) / 3;
    sd.wan = (q3 - q1) / wanIQR(n);
    sd.cochrane = (q3 - q1) / 1.35;
    stat = lean(q1, q3); cut = 2.65 / Math.sqrt(n) - 6 / n ** 2;
  } else if (kind === 'range') {
    const w = 4 / (4 + n ** 0.75), bend = min - 2 * med + max;
    mean.luo = w * (min + max) / 2 + (1 - w) * med;
    mean.wan = mean.hozo = (min + 2 * med + max) / 4 + bend / (4 * n);
    sd.wan = (max - min) / wanRange(n);
    sd.hozo = Math.sqrt((bend ** 2 / 4 + (max - min) ** 2) / 12);
    sd.hozo_rule = n <= 15 ? sd.hozo : (max - min) / (n <= 70 ? 4 : 6);
    stat = lean(min, max); cut = 1 / Math.log(n + 9) + 2.5 / (n + 1);
  } else {
    const w1 = 2.2 / (2.2 + n ** 0.75), w2 = 0.7 - 0.72 / n ** 0.55;
    mean.luo = w1 * (min + max) / 2 + w2 * (q1 + q3) / 2 + (1 - w1 - w2) * med;
    mean.wan = mean.bland = (min + 2 * q1 + 2 * med + 2 * q3 + max) / 8;
    sd.wan = ((max - min) / wanRange(n) + (q3 - q1) / wanIQR(n)) / 2;
    sd.shi = (max - min) / ((2 + 0.14 * n ** 0.6) * zUpper(1 - (n - 0.375) / (n + 0.25))) + (q3 - q1) / ((2 + 2 / (0.07 * n ** 0.6)) * zUpper(1 - (0.75 * n - 0.125) / (n + 0.25)));
    const middles = [min + q1, q1 + med, med + q3, q3 + max].map(x => x / 2);
    sd.bland = Math.sqrt(middles.reduce((s, x) => s + (x - mean.bland) ** 2, 0) / 4);
    const outer = lean(min, max), inner = lean(q1, q3);
    stat = outer === null || inner === null ? null : Math.max(2.65 * Math.log(0.6 * n) / Math.sqrt(n) * outer, inner); cut = 3 / Math.sqrt(n) - 40 / n ** 3;
  }
  return { kind, mean, sd, skew: { stat, cut, skewed: stat === null ? null : stat > cut } };
}

// Quantile estimation, Box-Cox (McGrath 2020) and Cai 2021 run in R's estmeansd package. This writes
// the call. Box-Cox and Cai draw random numbers, so the seed is fixed to give the same answer every time.
const IN_R = { qe: 'qe.mean.sd', bc: 'bc.mean.sd', cai: 'mln.mean.sd' };
export function rMedianCode(i, method) {
  if (!Object.hasOwn(IN_R, method)) return fail('method');
  const { keys, error } = readMedian(i); if (error) return fail(error);
  if (method !== 'qe' && i[keys[0]] <= 0) return fail('positive');
  return `local({ set.seed(1); r <- estmeansd::${IN_R[method]}(${keys.map(k => `${k}.val = ${i[k]}`).join(', ')}, n = ${i.n}); list(mean = r$est.mean, sd = r$est.sd) })`;
}

// ---- SE and CI of one group's mean
export function sdFromSE(i) {
  if (missing(i, ['se', 'n'])) return fail('missing');
  if (badN(i.n)) return fail('n');
  return i.se < 0 ? fail('negative') : { sd: i.se * Math.sqrt(i.n) };
}
export function seFromSD(i) {
  if (missing(i, ['sd', 'n'])) return fail('missing');
  if (badN(i.n)) return fail('n');
  return i.sd < 0 ? fail('negative') : { se: i.sd / Math.sqrt(i.n) };
}
export function sdFromCI(i) {
  const level = i?.level ?? 0.95;
  if (missing(i, ['lower', 'upper', 'n'])) return fail('missing');
  if (badN(i.n)) return fail('n');
  if (badLevel(level)) return fail('level');
  if (i.lower >= i.upper) return fail('order');
  return { mean: (i.lower + i.upper) / 2, sd: Math.sqrt(i.n) * (i.upper - i.lower) / 2 / reach(level, i.n - 1, i.dist) };
}

// ---- change from baseline
export function correlation(i) {
  if (missing(i, ['sd_base', 'sd_final', 'sd_change'])) return fail('missing');
  if (i.sd_base < 0 || i.sd_final < 0 || i.sd_change < 0) return fail('negative');
  if (!i.sd_base || !i.sd_final) return fail('positive');
  const r = (i.sd_base ** 2 + i.sd_final ** 2 - i.sd_change ** 2) / (2 * i.sd_base * i.sd_final);
  return Math.abs(r) > 1 + 1e-9 ? fail('impossible') : { r: Math.max(-1, Math.min(1, r)) };
}
export function change(i) {
  if (missing(i, ['mean_base', 'sd_base', 'mean_final', 'sd_final', 'r'])) return fail('missing');
  if (i.sd_base < 0 || i.sd_final < 0) return fail('negative');
  if (Math.abs(i.r) > 1) return fail('r');
  // Cochrane's a² + b² - 2rab, arranged so that rounding cannot push it below zero.
  return { mean: i.mean_final - i.mean_base, sd: Math.sqrt((i.sd_base - i.sd_final) ** 2 + 2 * (1 - i.r) * i.sd_base * i.sd_final) };
}
export function changeFromMedians(i) {
  const out = {};
  for (const when of ['base', 'final']) {
    const m = fromMedian(i[when]); if (m.error) return m;
    const mean = i.mean ?? DEFAULTS[m.kind].mean, sd = i.sd ?? DEFAULTS[m.kind].sd;
    if (!Object.hasOwn(m.mean, mean) || !Object.hasOwn(m.sd, sd)) return fail('method');
    out[`mean_${when}`] = m.mean[mean]; out[`sd_${when}`] = m.sd[sd];
  }
  const c = change({ ...out, r: i.r });
  return c.error ? c : { ...out, ...c };
}
// Approximate: it ignores the spread of the baseline values.
export function percentChange(i) {
  const ci = !isBlank(i?.pct_lower) || !isBlank(i?.pct_upper);
  if (missing(i, ['base', 'pct', ...(ci ? ['pct_lower', 'pct_upper'] : [])])) return fail('missing');
  if (i.base <= 0) return fail('positive');
  if (ci && !(i.pct_lower <= i.pct && i.pct <= i.pct_upper)) return fail('order');
  const scale = pct => i.base * (1 + pct / 100);
  return { mean: scale(i.pct), ...(ci ? { lower: scale(i.pct_lower), upper: scale(i.pct_upper) } : {}) };
}

// ---- between two groups. These assume both groups have the same SD.
const perSE = i => Math.sqrt(1 / i.n1 + 1 / i.n2);
function badP(i) {
  if (badN(i.n1) || badN(i.n2)) return 'n';
  if (i.tails !== 1 && i.tails !== 2) return 'tails';
  return i.p > 0 && i.p <= 1 && i.p < i.tails ? null : 'p';   // two-tailed p = 1 means no difference; one-tailed p = 1 has no answer
}
export function sdFromP(i) {
  if (missing(i, ['md', 'p', 'tails', 'n1', 'n2'])) return fail('missing');
  const bad = badP(i); if (bad) return fail(bad);
  if (!i.md) return fail('zero');
  const t = tUpper(i.p / i.tails, i.n1 + i.n2 - 2);
  return t ? { sd: Math.abs(i.md / t) / perSE(i) } : fail('p');
}
export function sdFromDiffCI(i) {
  const level = i?.level ?? 0.95;
  if (missing(i, ['lower', 'upper', 'n1', 'n2'])) return fail('missing');
  if (badN(i.n1) || badN(i.n2)) return fail('n');
  if (badLevel(level)) return fail('level');
  if (i.lower >= i.upper) return fail('order');
  return { sd: (i.upper - i.lower) / 2 / reach(level, i.n1 + i.n2 - 2, i.dist) / perSE(i) };
}
const seOfD = (d, n1, n2) => Math.sqrt((n1 + n2) / (n1 * n2) + d ** 2 / (2 * (n1 + n2)));
// direction is 1 or -1 and has to come from the user: a p value has no sign.
export function smdFromP(i) {
  if (missing(i, ['p', 'tails', 'direction', 'n1', 'n2'])) return fail('missing');
  const bad = badP(i); if (bad) return fail(bad);
  if (Math.abs(i.direction) !== 1) return fail('direction');
  const d = i.direction * tUpper(i.p / i.tails, i.n1 + i.n2 - 2) * perSE(i);
  return { d, se: seOfD(d, i.n1, i.n2) };
}
// Hedges' g with the exact correction, as R's meta does it. g_approx uses 1 - 3 / (4 df - 1).
export function hedges(i) {
  if (missing(i, ['d', 'n1', 'n2'])) return fail('missing');
  if (badN(i.n1) || badN(i.n2)) return fail('n');
  const df = i.n1 + i.n2 - 2, J = gammaRatio((df - 1) / 2) / Math.sqrt(df / 2), g = J * i.d;
  return { g, se_g: Math.sqrt(1 / i.n1 + 1 / i.n2 + g ** 2 * (1 - (df - 2) / (df * J ** 2))), g_approx: i.d * (1 - 3 / (4 * df - 1)) };
}
export function smd(i) {
  if (missing(i, ['n1', 'mean1', 'sd1', 'n2', 'mean2', 'sd2'])) return fail('missing');
  if (badN(i.n1) || badN(i.n2)) return fail('n');
  if (i.sd1 < 0 || i.sd2 < 0) return fail('negative');
  if (!i.sd1 && !i.sd2) return fail('positive');
  const d = (i.mean1 - i.mean2) / Math.sqrt(((i.n1 - 1) * i.sd1 ** 2 + (i.n2 - 1) * i.sd2 ** 2) / (i.n1 + i.n2 - 2));
  return { d, se_d: seOfD(d, i.n1, i.n2), ...hedges({ d, n1: i.n1, n2: i.n2 }) };
}

// Needs a scale where 0 means none and every value is above it, such as weight or time.
export function ratioOfMeans(i) {
  if (missing(i, ['n1', 'mean1', 'sd1', 'n2', 'mean2', 'sd2'])) return fail('missing');
  if (badN(i.n1) || badN(i.n2)) return fail('n');
  if (i.sd1 < 0 || i.sd2 < 0) return fail('negative');
  if (i.mean1 <= 0 || i.mean2 <= 0 || (!i.sd1 && !i.sd2)) return fail('positive');
  const rom = i.mean1 / i.mean2;
  return { te: Math.log(rom), se: Math.sqrt((i.sd1 / i.mean1) ** 2 / i.n1 + (i.sd2 / i.mean2) ** 2 / i.n2), rom };
}

// ---- subgroups, lists and percentages
export function combineGroups(groups) {
  if (!groups?.length || groups.some(g => missing(g, ['n', 'mean', 'sd']))) return fail('missing');
  if (groups.some(g => badN(g.n))) return fail('n');
  if (groups.some(g => g.sd < 0)) return fail('negative');
  const n = groups.reduce((s, g) => s + g.n, 0), mean = groups.reduce((s, g) => s + g.n * g.mean, 0) / n;
  const within = groups.reduce((s, g) => s + (g.n - 1) * g.sd ** 2, 0), between = groups.reduce((s, g) => s + g.n * (g.mean - mean) ** 2, 0);
  return { n, mean, sd: Math.sqrt((within + between) / (n - 1)), within, between };   // the sums of squares are the steps the page shows
}
export function combineEvents(groups) {
  if (!groups?.length || groups.some(g => missing(g, ['events', 'n']))) return fail('missing');
  if (groups.some(g => badN(g.n, 1))) return fail('n');
  if (groups.some(g => badN(g.events, 0) || g.events > g.n)) return fail('events');
  return { events: groups.reduce((s, g) => s + g.events, 0), n: groups.reduce((s, g) => s + g.n, 0) };
}
export function summarise(values) {
  if (!(values?.length >= 2)) return fail('n');
  if (!values.every(isNum)) return fail('missing');
  const n = values.length, mean = values.reduce((s, x) => s + x, 0) / n;
  return { n, mean, sd: Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) };
}
// decimals is how many the paper printed. fits is false when no whole number of people gives that percentage.
export function eventsFromPercent(i) {
  if (missing(i, ['pct', 'n', 'decimals'])) return fail('missing');
  if (badN(i.n, 1)) return fail('n');
  if (i.pct < 0 || i.pct > 100) return fail('percent');
  if (badN(i.decimals, 0)) return fail('decimals');
  const events = Math.round(i.pct * i.n / 100);
  return { events, fits: Math.abs(100 * events / i.n - i.pct) <= 0.5 * 10 ** -i.decimals + 1e-9 };
}

// ---- HR, OR or RR with a CI
export function logRatio(i) {
  const level = i?.level ?? 0.95;
  if (missing(i, ['est', 'lower', 'upper'])) return fail('missing');
  if (i.est <= 0 || i.lower <= 0 || i.upper <= 0) return fail('positive');
  if (badLevel(level)) return fail('level');
  if (i.lower >= i.upper || i.est < i.lower || i.est > i.upper) return fail('order');
  return { te: Math.log(i.est), se: Math.log(i.upper / i.lower) / 2 / zUpper((1 - level) / 2) };
}
// An OR or RR as absolute effects, for an assumed control risk (acr, 0 to 1). side is for an unwanted event:
// fewer of them is a benefit. With no effect at all there is no NNT.
export function absoluteEffect(i) {
  if (missing(i, ['est', 'acr'])) return fail('missing');
  if (i.sm !== 'OR' && i.sm !== 'RR') return fail('method');
  if (i.est <= 0) return fail('positive');
  if (!(i.acr > 0 && i.acr < 1)) return fail('risk');
  if (i.est === 1) return { or: 1, rr: 1, rd: 0, nnt: null, side: null };
  if (i.sm === 'RR' && i.est * i.acr >= 1) return fail('impossible');   // the treated group's risk would be 100% or more
  const rr = i.sm === 'RR' ? i.est : i.est / (1 - i.acr + i.acr * i.est), or = i.sm === 'OR' ? i.est : i.est * (1 - i.acr) / (1 - i.est * i.acr);
  const rd = i.acr * (rr - 1);
  return { or, rr, rd, nnt: 1 / Math.abs(rd), side: rd < 0 ? 'benefit' : 'harm' };
}

// ---- survival results: a hazard ratio from whatever the paper reports (Tierney 2007, methods 1 to 9)
// or, oc: events seen in the intervention and control groups. er, ec: events expected there by the log-rank test.
// events: all events. nr, nc: people analysed. oe, v: the log-rank O - E and its variance. direction: -1 when the
// intervention group did better (an HR below 1); only needed when there is no HR to take it from.
// Returns every method these numbers allow, the most direct first. equal marks the ones that assume groups of
// the same size; they move down when the sizes are known to differ (uneven).
export function hazard(i) {
  const has = (...keys) => keys.every(k => isNum(i?.[k])), level = i?.level ?? 0.95, tails = i?.tails ?? 2;
  if (['hr', 'lower', 'upper', 'v', 'er', 'ec'].some(k => has(k) && i[k] <= 0)) return fail('positive');
  if (['or', 'oc', 'events'].some(k => has(k) && badN(i[k], 0))) return fail('events');
  if (['nr', 'nc'].some(k => has(k) && badN(i[k], 1))) return fail('n');
  if (badLevel(level)) return fail('level');
  if (has('lower', 'upper') && (i.lower >= i.upper || (has('hr') && (i.hr < i.lower || i.hr > i.upper)))) return fail('order');
  if (tails !== 1 && tails !== 2) return fail('tails');
  if (has('p') && !(i.p > 0 && i.p <= 1 && i.p < tails)) return fail('p');
  if (has('direction') && Math.abs(i.direction) !== 1) return fail('direction');
  const arms = has('or', 'oc'), total = arms ? i.or + i.oc : i?.events, sizes = has('nr', 'nc');
  if ((arms && has('events') && i.events !== total) || (sizes && ((has('or') && i.or > i.nr) || (has('oc') && i.oc > i.nc) || total > i.nr + i.nc))) return fail('events');
  const ln = has('hr') ? Math.log(i.hr) : null;
  if (has('hr', 'oe') && Math.sign(ln) !== Math.sign(i.oe)) return fail('impossible');

  const R = sizes ? i.nr / i.nc : null, uneven = R === null ? null : Math.max(R, 1 / R) > 1.5;
  const z = has('p') ? zUpper(i.p / tails) * (ln === null ? i.direction ?? NaN : Math.sign(ln)) : NaN;
  const vArms = arms ? i.or * i.oc / total : NaN, vTotal = total / 4, vSizes = sizes ? total * R / (1 + R) ** 2 : NaN;
  const methods = [], add = (id, lnhr, v, equal = false, printed = {}) => {
    if (!isNum(lnhr) || !(v > 0) || !isNum(v)) return;
    const se = 1 / Math.sqrt(v), half = zUpper(0.025) * se;
    methods.push({ id, equal, hr: Math.exp(lnhr), lnhr, se, lower: Math.exp(lnhr - half), upper: Math.exp(lnhr + half), oe: lnhr * v, v, ...printed });
  };
  const byEvents = (ids, lnhr) => {          // ids: events in each group, all events with the sizes, all events
    const each = () => add(ids[0], lnhr(vArms), vArms, true), withSizes = () => add(ids[1], lnhr(vSizes), vSizes);
    if (uneven) { withSizes(); each(); } else { each(); withSizes(); }
    add(ids[2], lnhr(vTotal), vTotal, true);
  };
  if (has('hr', 'lower', 'upper')) add('3', ln, (2 * zUpper((1 - level) / 2) / Math.log(i.upper / i.lower)) ** 2, false, level === 0.95 ? { lower: i.lower, upper: i.upper } : {});   // a 95% CI stays as the paper prints it
  if (arms && has('er', 'ec')) { const v = i.er * i.ec / (i.er + i.ec); add('1', (i.or - i.er) / v, v); }
  if (has('oe', 'v')) add('2a', i.oe / i.v, i.v);
  if (has('hr', 'oe')) add('2b', ln, i.oe / ln);
  if (has('hr', 'v')) add('2c', ln, i.v);
  if (ln !== null) byEvents(['4', '6', '5'], () => ln);
  if (ln) add('p', ln, (z / ln) ** 2);
  if (ln !== 0 || has('direction')) byEvents(['7', '9', '8'], v => z / Math.sqrt(v));
  if (methods.length) return { methods, uneven };
  return fail(total === 0 ? 'events' : ln && has('p') ? 'p' : 'missing');   // no events at all, or an HR with a p value of 1
}

// ---- a hazard ratio from a survival curve (Tierney 2007, methods 10 to 12)
// t: times, starting at the first reading. s1, s0: the share still event-free at each of them, in the intervention
// and control groups (as proportions or percentages). Each stretch between two times gives its own O - E and V.
const pool = (oe, v) => { const lnhr = oe / v, se = 1 / Math.sqrt(v), half = zUpper(0.025) * se; return { hr: Math.exp(lnhr), lnhr, se, lower: Math.exp(lnhr - half), upper: Math.exp(lnhr + half), oe, v }; };
function badCurve(i, also) {
  const lists = ['t', 's1', 's0', ...also]; if (!lists.every(k => Array.isArray(i?.[k]) && i[k].length === i.t.length && i[k].every(isNum)) || i.t.length < 2) return 'missing';
  if (i.t.some((x, j) => j ? x <= i.t[j - 1] : x < 0)) return 'times';
  const top = Math.max(...i.s1, ...i.s0) > 1 ? 100 : 1;
  if ([...i.s1, ...i.s0].some(x => x < 0 || x > top * (1 + 1e-9))) return 'percent';
  return [i.s1, i.s0].some(s => s.some((x, j) => j && x > s[j - 1] * (1 + 1e-9))) ? 'up' : null;
}
// Method 10 (Parmar 1998): n1 and n0 people at the start, and the shortest and longest follow-up (min, max).
// Between those two, people are taken to leave at a steady rate, and on average halfway through a stretch.
export function curveFollow(i) {
  const bad = missing(i, ['n1', 'n0', 'min', 'max']) ? 'missing' : badCurve(i, []) || (badN(i.n1, 1) || badN(i.n0, 1) ? 'n' : i.min < 0 || i.min > i.max || i.max < i.t.at(-1) ? 'followup' : null); if (bad) return fail(bad);
  const arm = (s, n) => {
    let free = n; const d = [], risk = [];
    for (let j = 0; j + 1 < s.length; j++) {
      const lost = i.t[j] >= i.min ? free * (i.t[j + 1] - i.t[j]) / (2 * (i.max - i.t[j])) : 0; risk[j] = free - lost;
      d[j] = s[j] > 0 ? risk[j] * (s[j] - s[j + 1]) / s[j] : 0; free = risk[j] - d[j];
    }
    return { d, risk };
  };
  const a = arm(i.s1, i.n1), b = arm(i.s0, i.n0); let oe = 0, v = 0;
  a.d.forEach((d, j) => { if (!(d > 0 && b.d[j] > 0)) return; const w = 1 / (1 / d - 1 / a.risk[j] + 1 / b.d[j] - 1 / b.risk[j]); if (!isNum(w)) return; v += w; oe += w * Math.log(d / a.risk[j] / (b.d[j] / b.risk[j])); });
  return v > 0 ? { ...pool(oe, v), d1: a.d, d0: b.d, risk1: a.risk, risk0: b.risk } : fail('events');
}
// Methods 11 and 12 (Williamson 2002): r1 and r0 people at risk at each time. They share O - E;
// V comes from the numbers at risk (m11), or from the events alone (m12).
// conflict: stretches where more people are at risk at the end than the curve leaves room for.
export function curveAtRisk(i) {
  const bad = badCurve(i, ['r1', 'r0']) || ([...i.r1, ...i.r0].some(x => badN(x, 0)) ? 'n' : [i.r1, i.r0].some(r => r.some((x, j) => j && x > r[j - 1])) ? 'atrisk' : null); if (bad) return fail(bad);
  const conflict = new Set(), arm = (s, r) => {
    const d = [], risk = [];
    for (let j = 0; j + 1 < s.length; j++) {
      const both = s[j] + s[j + 1], k = both > 0 ? (r[j] + r[j + 1]) / both : 0; risk[j] = k * s[j]; d[j] = k * (s[j] - s[j + 1]);
      if (r[j + 1] - r[j] * (s[j] > 0 ? s[j + 1] / s[j] : 1) > Math.max(1, 0.03 * r[j])) conflict.add(j);
    }
    return { d, risk };
  };
  const a = arm(i.s1, i.r1), b = arm(i.s0, i.r0); let oe = 0, v11 = 0, v12 = 0;
  a.d.forEach((d, j) => { const D = d + b.d[j], N = a.risk[j] + b.risk[j]; if (!(D > 0 && N > 0)) return; oe += d - D * a.risk[j] / N; v11 += D * a.risk[j] * b.risk[j] / N ** 2; v12 += d * b.d[j] / D; });
  return v11 > 0 ? { m11: pool(oe, v11), m12: v12 > 0 ? pool(oe, v12) : null, d1: a.d, d0: b.d, risk1: a.risk, risk0: b.risk, conflict: [...conflict].sort((x, y) => x - y) } : fail('events');
}

// ---- correlations
export function fisherZ(i) {
  if (missing(i, ['r', 'n'])) return fail('missing');
  if (Math.abs(i.r) >= 1) return fail('r');
  if (badN(i.n, 4)) return fail('n');
  return { z: Math.atanh(i.r), se: 1 / Math.sqrt(i.n - 3) };
}
export const fromFisherZ = i => missing(i, ['z']) ? fail('missing') : { r: Math.tanh(i.z) };

// ---- diagnostic accuracy: the 2x2 table behind a sensitivity and specificity (both in %)
// sens and spec come back as the whole numbers of people give them; fits is false when either moved by
// more than half a point. A ratio with nothing below the line is null.
export function diagnosticTable(i) {
  if (missing(i, ['sens', 'spec', 'n_dis', 'n_nondis'])) return fail('missing');
  if (badN(i.n_dis, 1) || badN(i.n_nondis, 1)) return fail('n');
  if ([i.sens, i.spec].some(x => x < 0 || x > 100)) return fail('percent');
  const tp = Math.round(i.sens * i.n_dis / 100), tn = Math.round(i.spec * i.n_nondis / 100), fn = i.n_dis - tp, fp = i.n_nondis - tn;
  const sens = 100 * tp / i.n_dis, spec = 100 * tn / i.n_nondis, over = (a, b) => b ? a / b : null;
  return {
    tp, fp, fn, tn, sens, spec, fits: Math.max(Math.abs(sens - i.sens), Math.abs(spec - i.spec)) <= 0.5 + 1e-9,
    lr_pos: over(tp * i.n_nondis, fp * i.n_dis), lr_neg: over(fn * i.n_nondis, tn * i.n_dis), ppv: over(tp, tp + fp), npv: over(tn, tn + fn),
  };
}
