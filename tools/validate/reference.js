// Independent reference implementation of the meta-analysis methods Pooled offers.
// Written from the published formulas, not from meta's or Pooled's code, so that the
// numbers Pooled shows (computed by R's meta package) can be checked against it.
//
// Conventions follow meta 8.5.0's documented defaults (settings.meta()):
//   incr = 0.5 added to all cells of studies with a zero cell (method.incr = "only0");
//   double-zero studies excluded for OR and RR; MH.exact = FALSE; Q.Cochrane = TRUE;
//   Hedges' g with exact.smd = TRUE; method.ci.prop = "CP"; method.predict = "V";
//   method.I2 = "Q"; level 0.95.

// ------------------------------------------------------------------ distributions
function lgamma(x) {                       // Lanczos, g = 7, n = 9 (relative error ~1e-15)
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
// Regularised incomplete gamma P(a, x) and Q(a, x) (series / Lentz continued fraction).
function gammaPQ(a, x) {
  if (x <= 0) return [0, 1];
  const lf = -x + a * Math.log(x) - lgamma(a);
  if (x < a + 1) {
    let sum = 1 / a, del = sum, ap = a;
    for (let n = 0; n < 1000; n++) { ap += 1; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-16) break; }
    const p = sum * Math.exp(lf);
    return [p, 1 - p];
  }
  const tiny = 1e-300;
  let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a); b += 2;
    d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  const q = Math.exp(lf) * h;
  return [1 - q, q];
}
// Regularised incomplete beta I_x(a, b).
function betaI(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const cf = (x, a, b) => {
    const tiny = 1e-300;
    let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < tiny) d = tiny; d = 1 / d; let h = d;
    for (let m = 1; m < 2000; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
      d = 1 + aa * d; if (Math.abs(d) < tiny) d = tiny; c = 1 + aa / c; if (Math.abs(c) < tiny) c = tiny; d = 1 / d;
      const del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-16) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? Math.exp(lbt) * cf(x, a, b) / a : 1 - Math.exp(lbt) * cf(1 - x, b, a) / b;
}
// Root of a monotone function by bisection to full double precision.
function bisect(f, lo, hi, it = 200) {
  let flo = f(lo);
  for (let i = 0; i < it; i++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if (mid === lo || mid === hi) break;
    if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else hi = mid;
  }
  return (lo + hi) / 2;
}
export const pnormUpper = z => (z >= 0 ? 0.5 * gammaPQ(0.5, z * z / 2)[1] : 1 - 0.5 * gammaPQ(0.5, z * z / 2)[1]);
export const p2norm = z => gammaPQ(0.5, z * z / 2)[1];
export const qnorm = p => {                // p in (0,1): inverse of the lower tail
  const up = p > 0.5, q = up ? 1 - p : p;  // find z >= 0 with upper tail q
  const z = bisect(z => pnormUpper(z) - q, 0, 40);
  return up ? z : -z;
};
export const pchisqUpper = (x, df) => gammaPQ(df / 2, x / 2)[1];
export const qchisq = (p, df) => bisect(x => (1 - pchisqUpper(x, df)) - p, 0, 1e4);
export const p2t = (t, df) => betaI(df / (df + t * t), df / 2, 0.5);
export const qt = (p, df) => {             // lower-tail quantile, p > 0.5
  const two = 2 * (1 - p);
  return bisect(t => p2t(t, df) - two, 0, 1e6);
};
const Z975 = qnorm(0.975);
// Inverse of the regularised incomplete beta (for Clopper-Pearson limits).
const qbeta = (p, a, b) => bisect(x => betaI(x, a, b) - p, 0, 1);

const sum = a => a.reduce((s, x) => s + x, 0);

// ------------------------------------------------------------------ study effect sizes
// Returns { TE, seTE, excluded } per study on the analysis scale, plus study CIs used for display.
export function binaryEffects(rows, sm, method) {
  return rows.map(r => {
    let a = r['event.e'], n1 = r['n.e'], c = r['event.c'], n2 = r['n.c'];
    let b = n1 - a, d = n2 - c;
    const dz = (a === 0 && c === 0) || (b === 0 && d === 0);
    if (method === 'Peto') {
      const N = n1 + n2, m1 = a + c, m2 = b + d;
      const O = a, E = n1 * m1 / N, V = n1 * n2 * m1 * m2 / (N * N * (N - 1));
      if (V === 0) return { excluded: true };
      return { TE: (O - E) / V, seTE: 1 / Math.sqrt(V), V, OE: O - E };
    }
    // Excluded: double-zero studies for OR and RR; studies with all events in both arms for OR only.
    if ((sm === 'OR' && dz) || (sm === 'RR' && a === 0 && c === 0)) return { excluded: true };
    const zero = a === 0 || b === 0 || c === 0 || d === 0;
    const raw = { a, b, c, d, n1, n2 };
    if (zero) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; n1 += 1; n2 += 1; }
    let TE, v;
    if (sm === 'OR') { TE = Math.log(a * d / (b * c)); v = 1 / a + 1 / b + 1 / c + 1 / d; }
    else if (sm === 'RR') {
      // meta's default (RR.Cochrane = FALSE): add 0.5 to the events and 0.5 (not 1) to the totals.
      // RevMan adds 1 to the totals (meta's RR.Cochrane = TRUE).
      const ea = raw.a + (zero ? 0.5 : 0), ec = raw.c + (zero ? 0.5 : 0), m1 = raw.n1 + (zero ? 0.5 : 0), m2 = raw.n2 + (zero ? 0.5 : 0);
      TE = Math.log((ea / m1) / (ec / m2)); v = 1 / ea - 1 / m1 + 1 / ec - 1 / m2;
    }
    else {
      // Risk difference: estimate from the observed counts; variance from the corrected counts.
      TE = raw.a / raw.n1 - raw.c / raw.n2;
      const p1 = a / n1, p2 = c / n2;
      v = p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2;
    }
    return { TE, seTE: Math.sqrt(v), cells: { a, b, c, d, n1, n2 }, raw };
  });
}

// Mantel-Haenszel common effect (with the 0.5 correction for zero-cell studies, as MH.exact = FALSE).
export function mantelHaenszel(rows, sm) {
  const S = [];
  for (const r of rows) {
    let a = r['event.e'], n1 = r['n.e'], c = r['event.c'], n2 = r['n.c'];
    let b = n1 - a, d = n2 - c;
    if (sm === 'OR' && ((a === 0 && c === 0) || (b === 0 && d === 0))) continue;
    if (sm === 'RR' && a === 0 && c === 0) continue;
    const rd = a / n1 - c / n2;
    if (a === 0 || b === 0 || c === 0 || d === 0) { a += 0.5; b += 0.5; c += 0.5; d += 0.5; n1 += 1; n2 += 1; }
    S.push({ a, b, c, d, n1, n2, N: n1 + n2, rd });
  }
  if (sm === 'OR') {
    // Robins, Breslow and Greenland (1986) variance of log OR_MH.
    const R = S.map(s => s.a * s.d / s.N), Sx = S.map(s => s.b * s.c / s.N);
    const P = S.map(s => (s.a + s.d) / s.N), Q = S.map(s => (s.b + s.c) / s.N);
    const sR = sum(R), sS = sum(Sx);
    const v = sum(P.map((p, i) => p * R[i])) / (2 * sR * sR) + sum(P.map((p, i) => p * Sx[i] + Q[i] * R[i])) / (2 * sR * sS) + sum(Q.map((q, i) => q * Sx[i])) / (2 * sS * sS);
    return { TE: Math.log(sR / sS), seTE: Math.sqrt(v), w: Sx };
  }
  if (sm === 'RR') {
    // Greenland and Robins (1985) variance of log RR_MH.
    const R = S.map(s => s.a * s.n2 / s.N), Sx = S.map(s => s.c * s.n1 / s.N);
    const P = S.map(s => (s.n1 * s.n2 * (s.a + s.c) - s.a * s.c * s.N) / (s.N * s.N));
    return { TE: Math.log(sum(R) / sum(Sx)), seTE: Math.sqrt(sum(P) / (sum(R) * sum(Sx))), w: Sx };
  }
  // Risk difference: weights n1 n2 / N; Greenland and Robins (1985) and Sato (1989) variances.
  const W = S.map(s => s.n1 * s.n2 / s.N);
  const RD = sum(S.map((s, i) => W[i] * s.rd)) / sum(W);
  const vGR = sum(S.map(s => (s.a * s.b * s.n2 ** 3 + s.c * s.d * s.n1 ** 3) / (s.n1 * s.n2 * s.N ** 2))) / sum(W) ** 2;
  const Ps = sum(S.map(s => (s.n1 ** 2 * s.c - s.n2 ** 2 * s.a + s.n1 * s.n2 * (s.n2 - s.n1) / 2) / s.N ** 2));
  const Qs = sum(S.map(s => (s.a * (s.n2 - s.c) + s.c * (s.n1 - s.a)) / (2 * s.N)));
  const vSato = (RD * Ps + Qs) / sum(W) ** 2;
  return { TE: RD, seTE: Math.sqrt(vGR), seTE_Sato: Math.sqrt(vSato), w: W };
}

export function continuousEffects(rows, sm) {
  return rows.map(r => {
    const n1 = r['n.e'], n2 = r['n.c'], m1 = r['mean.e'], m2 = r['mean.c'], s1 = r['sd.e'], s2 = r['sd.c'];
    if (sm === 'MD') return { TE: m1 - m2, seTE: Math.sqrt(s1 * s1 / n1 + s2 * s2 / n2) };
    // Hedges' g with the exact small-sample correction J and its unbiased variance
    // (Hedges 1981; Viechtbauer 2007; metafor escalc vtype "UB").
    const N = n1 + n2, df = N - 2;
    const sp = Math.sqrt(((n1 - 1) * s1 * s1 + (n2 - 1) * s2 * s2) / df);
    const J = Math.exp(lgamma(df / 2) - Math.log(Math.sqrt(df / 2)) - lgamma((df - 1) / 2));
    const g = J * (m1 - m2) / sp;
    const K = 1 - (df - 2) / (df * J * J);
    return { TE: g, seTE: Math.sqrt(1 / n1 + 1 / n2 + g * g * K) };
  });
}

// Proportions: transformation, variance, and the Clopper-Pearson interval shown for each study.
const asin = Math.asin, sqrt = Math.sqrt;
export function propTransform(p, sm, n) {          // proportion -> analysis scale
  if (sm === 'PLOGIT') return Math.log(p / (1 - p));
  if (sm === 'PLN') return Math.log(p);
  if (sm === 'PAS') return asin(sqrt(p));
  if (sm === 'PRAW') return p;
  // Freeman-Tukey of a proportion, given n (used for transforming CI limits)
  const x = p * n;
  return 0.5 * (asin(sqrt(x / (n + 1))) + asin(sqrt((x + 1) / (n + 1))));
}
export function propBack(y, sm, n) {                // analysis scale -> proportion
  const clamp = p => Math.min(1, Math.max(0, p));
  if (sm === 'PLOGIT') return 1 / (1 + Math.exp(-y));
  if (sm === 'PLN') return clamp(Math.exp(y));
  if (sm === 'PAS') return Math.sin(Math.min(Math.PI / 2, Math.max(0, y))) ** 2;
  if (sm === 'PRAW') return clamp(y);
  // Freeman-Tukey inverse (Miller 1978), with n the harmonic mean for pooled values.
  // Values beyond the transform of 0/n or n/n are set to 0 or 1 (as meta's asin2p does).
  const minimum = 0.5 * (Math.asin(0) + Math.asin(Math.sqrt(1 / (n + 1))));
  const maximum = 0.5 * (Math.asin(Math.sqrt(n / (n + 1))) + Math.PI / 2);
  if (y < minimum) return 0;
  if (y > maximum) return 1;
  const t = 2 * y;
  const s = Math.sin(t), c = Math.cos(t);
  const v = 0.5 * (1 - Math.sign(c) * Math.sqrt(1 - (s + (s - 1 / s) / n) ** 2));
  return Math.min(1, Math.max(0, v));
}
export function propEffects(rows, sm) {
  return rows.map(r => {
    let x = r.event, n = r.n;
    const cpL = x === 0 ? 0 : qbeta(0.025, x, n - x + 1), cpU = x === n ? 1 : qbeta(0.975, x + 1, n - x);
    const p0 = x / n;
    let TE, v;
    if (sm === 'PFT') { TE = 0.5 * (asin(sqrt(x / (n + 1))) + asin(sqrt((x + 1) / (n + 1)))); v = 1 / (4 * n + 2); }
    else if (sm === 'PAS') { TE = asin(sqrt(p0)); v = 1 / (4 * n); }
    else {
      const zero = x === 0 || x === n;
      const xc = zero ? x + 0.5 : x, nc = zero ? n + 1 : n;
      if (sm === 'PLOGIT') { TE = Math.log(xc / (nc - xc)); v = 1 / xc + 1 / (nc - xc); }
      else if (sm === 'PLN') {
        // meta: log((x + 0.5) / (n + 0.5)); when x = n the variance uses the uncorrected events.
        const i = zero ? 0.5 : 0;
        TE = Math.log((x + i) / (n + i)); v = x === n ? 1 / x - 1 / (n + i) : 1 / (x + i) - 1 / (n + i);
      }
      else { TE = p0; const pc = xc / nc; v = pc * (1 - pc) / nc; }
    }
    return { TE, seTE: Math.sqrt(v), p: p0, cpL, cpU, n, x };
  });
}

export function meanEffects(rows, sm) {
  return rows.map(r => sm === 'MLN'
    ? { TE: Math.log(r.mean), seTE: Math.sqrt(r.sd * r.sd / (r.n * r.mean * r.mean)) }
    : { TE: r.mean, seTE: Math.sqrt(r.sd * r.sd / r.n) });
}

export function genericEffects(rows, sm) {
  const log = ['HR', 'OR', 'RR'].includes(sm);
  return rows.map(r => {
    const e = log ? Math.log(r.est) : r.est, L = log ? Math.log(r.lower) : r.lower, U = log ? Math.log(r.upper) : r.upper;
    return { TE: e, seTE: (U - L) / (2 * Z975) };
  });
}

// ------------------------------------------------------------------ between-study variance
const ivMean = (y, v, t) => { const w = v.map(x => 1 / (x + t)); return sum(w.map((wi, i) => wi * y[i])) / sum(w); };
const Qgen = (y, v, t) => { const m = ivMean(y, v, t); return sum(y.map((yi, i) => (yi - m) ** 2 / (v[i] + t))); };

export function tau2(y, v, method) {
  const k = y.length;
  if (k < 2) return 0;
  const w = v.map(x => 1 / x), sw = sum(w);
  const Q = Qgen(y, v, 0);
  if (method === 'DL') return Math.max(0, (Q - (k - 1)) / (sw - sum(w.map(x => x * x)) / sw));
  if (method === 'HE') {
    const ybar = sum(y) / k;
    return Math.max(0, (sum(y.map(yi => (yi - ybar) ** 2)) - (1 - 1 / k) * sum(v)) / (k - 1));
  }
  if (method === 'SJ') {
    const ybar = sum(y) / k, t0 = sum(y.map(yi => (yi - ybar) ** 2)) / k;
    return t0 * Qgen(y, v, t0) / (k - 1);
  }
  if (method === 'PM' || method === 'EB') {
    // Paule-Mandel: generalised Q equals its expectation k - 1. (The empirical Bayes
    // estimator solves the same equation in the intercept-only model.)
    if (Q <= k - 1) return 0;
    let hi = 1; while (Qgen(y, v, hi) > k - 1) hi *= 2;
    return bisect(t => Qgen(y, v, t) - (k - 1), 0, hi);
  }
  // ML and REML: maximise the (restricted) log-likelihood over tau^2 >= 0.
  const ll = t => {
    const wt = v.map(x => 1 / (x + t)), m = ivMean(y, v, t);
    let s = -0.5 * sum(v.map(x => Math.log(x + t))) - 0.5 * sum(y.map((yi, i) => wt[i] * (yi - m) ** 2));
    if (method === 'REML') s -= 0.5 * Math.log(sum(wt));
    return s;
  };
  // Score equation, solved by bisection on its sign (the likelihood is unimodal here).
  const score = t => {
    const wt = v.map(x => 1 / (x + t)), sw = sum(wt), m = ivMean(y, v, t);
    let s = sum(wt.map((wi, i) => wi * wi * (y[i] - m) ** 2)) - sw;
    if (method === 'REML') s += sum(wt.map(wi => wi * wi)) / sw;
    return s;
  };
  // The likelihood need not be unimodal: search a wide grid, then refine the best bracket.
  const scale = Math.max(...v) * 100 + Math.max(...y.map(yi => (yi - ivMean(y, v, 0)) ** 2));
  const grid = [0];
  for (let e = -10; e <= 0; e += 0.02) grid.push(scale * 10 ** e);
  let bi = 0, best = ll(0);
  grid.forEach((t, i) => { const L = ll(t); if (L > best) { best = L; bi = i; } });
  if (bi === 0 && score(0) <= 0) return 0;
  let lo = grid[Math.max(0, bi - 1)], hi = grid[Math.min(grid.length - 1, bi + 1)];
  if (score(lo) > 0 && score(hi) < 0) return bisect(score, lo, hi);
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 200; i++) { const a = hi - g * (hi - lo), b = lo + g * (hi - lo); if (ll(a) > ll(b)) hi = b; else lo = a; }
  return (lo + hi) / 2;
}

// Q-profile confidence interval for tau^2 (Viechtbauer 2007).
export function tau2CI_QP(y, v, tau2hat = 0) {
  const k = y.length, lo = qchisq(0.975, k - 1), hi = qchisq(0.025, k - 1);
  // metafor (used by meta) searches tau^2 only up to max(100, 10 * tau^2 estimate).
  const cap = Math.max(100, 10 * tau2hat);
  const f = target => {
    if (Qgen(y, v, 0) < target) return 0;
    if (Qgen(y, v, cap) > target) return cap;
    return bisect(t => Qgen(y, v, t) - target, 0, cap);
  };
  return [f(lo), f(hi)];
}

// I^2 and H with the Higgins and Thompson (2002) test-based interval for H.
export function heterogeneity(Q, k) {
  const df = k - 1;
  const H = Math.sqrt(Math.max(1, Q / df));
  let se;
  if (Q > k) se = 0.5 * (Math.log(Q) - Math.log(df)) / (Math.sqrt(2 * Q) - Math.sqrt(2 * k - 3));
  else se = Math.sqrt(1 / (2 * (k - 2)) * (1 - 1 / (3 * (k - 2) ** 2)));
  const Hl = Math.max(1, Math.exp(Math.log(H) - Z975 * se)), Hu = Math.max(1, Math.exp(Math.log(H) + Z975 * se));
  const I2 = x => Math.max(0, (x * x - 1) / (x * x));
  return { I2: Math.max(0, (Q - df) / Q), H, I2_lower: I2(Hl), I2_upper: I2(Hu), H_lower: Hl, H_upper: Hu, p_Q: pchisqUpper(Q, df) };
}

// ------------------------------------------------------------------ inverse-variance pooling
export function pool(y, v, opt) {
  const k = y.length;
  const w = v.map(x => 1 / x), sw = sum(w);
  const muC = sum(w.map((wi, i) => wi * y[i])) / sw, seC = 1 / Math.sqrt(sw);
  const t2 = opt.tau2_fixed ?? tau2(y, v, opt.method_tau);
  const wr = v.map(x => 1 / (x + t2)), swr = sum(wr);
  const muR = sum(wr.map((wi, i) => wi * y[i])) / swr, seRc = 1 / Math.sqrt(swr);
  let seR = seRc, crit = Z975, pR = p2norm(muR / seRc), df = null;
  if (opt.hk && k > 2 && t2 > 1e-10) {
    // Hartung and Knapp (2001) / Sidik and Jonkman (2002), t with k - 1 df. Pooled keeps the classic interval with two
    // studies, when tau^2 is zero, and where this one would be narrower.
    const seHK = Math.sqrt(sum(wr.map((wi, i) => wi * (y[i] - muR) ** 2)) / ((k - 1) * swr));
    if (qt(0.975, k - 1) * seHK >= Z975 * seRc) { seR = seHK; df = k - 1; crit = qt(0.975, df); pR = p2t(muR / seR, df); }
  }
  // Prediction interval, method "V": t with k - 1 df on sqrt(se_classic^2 + tau^2).
  const tp = k >= 2 ? qt(0.975, k - 1) : NaN, sp = Math.sqrt(seRc * seRc + t2);
  const Q = sum(w.map((wi, i) => wi * (y[i] - muC) ** 2));
  return {
    TE_common: muC, se_common: seC, lower_common: muC - Z975 * seC, upper_common: muC + Z975 * seC, p_common: p2norm(muC / seC),
    tau2: t2, tau: Math.sqrt(t2),
    TE_random: muR, se_random: seR, lower_random: muR - crit * seR, upper_random: muR + crit * seR, p_random: pR, df_random: df,
    lower_predict: muR - tp * sp, upper_predict: muR + tp * sp,
    Q, w_common: w.map(x => 100 * x / sw), w_random: wr.map(x => 100 * x / swr),
  };
}

// ------------------------------------------------------------------ GLMM for proportions
// Random-intercept logistic model, maximum likelihood with adaptive Gauss-Hermite quadrature.
const GH = (() => {                               // Golub-Welsch for physicists' Hermite nodes
  const cache = {};
  return n => {
    if (cache[n]) return cache[n];
    // Nodes by Newton on H_n, weights 2^(n-1) n! sqrt(pi) / (n^2 H_{n-1}(x)^2)
    const nodes = [], weights = [];
    const herm = (n, x) => { let h0 = 1, h1 = 2 * x; if (n === 0) return [h0, 0]; for (let i = 2; i <= n; i++) { const h2 = 2 * x * h1 - 2 * (i - 1) * h0; h0 = h1; h1 = h2; } return [h1, h0]; };
    for (let i = 0; i < n; i++) {
      let x = Math.sqrt(2 * n + 1) * Math.cos(Math.PI * (i + 0.75) / (n + 0.5));
      for (let it = 0; it < 200; it++) { const [hn, hm] = herm(n, x); const d = 2 * n * hm; const dx = hn / d; x -= dx; if (Math.abs(dx) < 1e-15) break; }
      const [, hm] = herm(n, x);
      const lw = (n - 1) * Math.log(2) + lgamma(n + 1) + 0.5 * Math.log(Math.PI) - 2 * Math.log(n) - 2 * Math.log(Math.abs(hm));
      nodes.push(x); weights.push(Math.exp(lw));
    }
    return (cache[n] = { nodes, weights });
  };
})();
// Exact marginal likelihood by composite Simpson integration over u ~ N(0, 1) on [-10, 10]
// (adaptive Gauss-Hermite with few nodes overstates it at large tau for 0/n and n/n studies).
const SIMP = (() => { const m = 1600, h = 20 / m, u = [], w = []; for (let j = 0; j <= m; j++) { u.push(-10 + j * h); w.push((j === 0 || j === m ? 1 : j % 2 ? 4 : 2) * h / 3); } return { u, w }; })();
function glmmLogLikExact(x, n, mu, tau) {
  let tot = 0;
  for (let i = 0; i < x.length; i++) {
    const terms = SIMP.u.map((u, j) => { const e = mu + tau * u; return Math.log(SIMP.w[j]) - 0.5 * u * u - 0.5 * Math.log(2 * Math.PI) + x[i] * e - n[i] * (e > 0 ? e + Math.log1p(Math.exp(-e)) : Math.log1p(Math.exp(e))); });
    const mx = Math.max(...terms);
    tot += lchoose(n[i], x[i]) + mx + Math.log(terms.reduce((a, t) => a + Math.exp(t - mx), 0));
  }
  return tot;
}
function glmmLogLik(x, n, mu, tau, nq) {
  if (nq === 0 && tau > 0) return glmmLogLikExact(x, n, mu, tau);
  if (tau <= 0) return sum(x.map((xi, i) => xi * mu - n[i] * Math.log1p(Math.exp(mu)) + lchoose(n[i], xi)));
  const { nodes, weights } = GH(nq);
  let tot = 0;
  for (let i = 0; i < x.length; i++) {
    // mode and curvature of the integrand in b (adaptive quadrature)
    const f = b => x[i] * (mu + b) - n[i] * Math.log1p(Math.exp(mu + b)) - b * b / (2 * tau * tau);
    let b = 0;
    for (let it = 0; it < 100; it++) { const p = 1 / (1 + Math.exp(-(mu + b))); const g = x[i] - n[i] * p - b / (tau * tau); const h = -n[i] * p * (1 - p) - 1 / (tau * tau); const st = g / h; b -= st; if (Math.abs(st) < 1e-13) break; }
    const p = 1 / (1 + Math.exp(-(mu + b))), h = n[i] * p * (1 - p) + 1 / (tau * tau), s = 1 / Math.sqrt(h);
    const fmax = f(b);
    let acc = 0;
    for (let j = 0; j < nodes.length; j++) { const bb = b + Math.SQRT2 * s * nodes[j]; acc += weights[j] * Math.exp(f(bb) - fmax + nodes[j] * nodes[j]); }
    tot += lchoose(n[i], x[i]) + fmax + Math.log(acc * Math.SQRT2 * s) - 0.5 * Math.log(2 * Math.PI * tau * tau);
  }
  return tot;
}
const lchoose = (n, k) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
export function glmmProp(rows, nq = 0) {
  const x = rows.map(r => r.event), n = rows.map(r => r.n);
  const X = sum(x), Nn = sum(n);
  const common = { TE: Math.log(X / (Nn - X)), se: Math.sqrt(1 / X + 1 / (Nn - X)) };
  // Profile likelihood: for each tau maximise over mu (golden section), then golden-section over log tau.
  // (A joint Nelder-Mead stalled here: the likelihood is very flat in tau for extreme data.)
  const golden = (fn, a, b, it = 120) => { const g = (Math.sqrt(5) - 1) / 2; let c = b - g * (b - a), d = a + g * (b - a), fc = fn(c), fd = fn(d);
    for (let i = 0; i < it; i++) { if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = fn(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = fn(d); } } return (a + b) / 2; };
  const muAt = lt => golden(m => -glmmLogLik(x, n, m, Math.exp(lt), nq), common.TE - 8, common.TE + 8, 90);
  const prof = lt => -glmmLogLik(x, n, muAt(lt), Math.exp(lt), nq);
  const grid = []; for (let lt = -7; lt <= 3; lt += 0.25) grid.push([lt, prof(lt)]);
  let bi = 0; grid.forEach((g, i) => { if (g[1] < grid[bi][1]) bi = i; });
  const ltHat = golden(prof, grid[Math.max(0, bi - 1)][0], grid[Math.min(grid.length - 1, bi + 1)][0], 80);
  const simplex = [[muAt(ltHat), ltHat]];
  const [mu, lt] = simplex[0], tau = Math.exp(lt);
  // Standard error of mu from the observed information of (mu, tau^2) by finite differences.
  const ll2 = (m, t2) => glmmLogLik(x, n, m, Math.sqrt(Math.max(t2, 1e-12)), nq);
  const t2 = tau * tau, hm = 1e-4, ht = Math.max(1e-5, t2 * 1e-3);
  const fmm = (ll2(mu + hm, t2) - 2 * ll2(mu, t2) + ll2(mu - hm, t2)) / (hm * hm);
  const ftt = (ll2(mu, t2 + ht) - 2 * ll2(mu, t2) + ll2(mu, t2 - ht)) / (ht * ht);
  const fmt = (ll2(mu + hm, t2 + ht) - ll2(mu + hm, t2 - ht) - ll2(mu - hm, t2 + ht) + ll2(mu - hm, t2 - ht)) / (4 * hm * ht);
  const det = fmm * ftt - fmt * fmt;
  const se = Math.sqrt(-ftt / det);
  return { common, TE_random: mu, tau2: t2, se_random: se, se_random_tauFixed: 1 / Math.sqrt(-fmm) };
}
