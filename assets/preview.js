// Instant preview while R loads: inverse-variance meta-analysis in plain JavaScript.
// It returns the same shape as pooled_results() in pooled.R, flagged preview: true.
// The numbers are approximate (for example, meta uses Mantel-Haenszel weights for
// binary data and a GLMM for proportions by default); R's result replaces them.

import { ONE_GROUP, perOf } from './scenarios.js';

const REL = new Set(['OR', 'RR', 'HR', 'IRR']);

// ---- distributions
function lgamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
  let s = 1.000000000190015; for (const c of g) s += c / ++y;
  return -t + Math.log(2.5066282746310005 * s / x);
}
function gammaP(a, x) {                      // regularised lower incomplete gamma
  if (x <= 0) return 0;
  if (x < a + 1) { let s = 1 / a, d = s, ap = a; for (let i = 0; i < 300; i++) { d *= x / ++ap; s += d; if (Math.abs(d) < Math.abs(s) * 1e-14) break; } return s * Math.exp(-x + a * Math.log(x) - lgamma(a)); }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 300; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break; }
  return 1 - Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}
function betacf(a, b, x) {
  let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d;
  for (let m = 1; m < 300; m++) {
    const m2 = 2 * m;
    let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break;
  }
  return h;
}
function betai(a, b, x) {                    // regularised incomplete beta
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
function gammaQ(a, x) { return 1 - gammaP(a, x); }
const p2norm = z => gammaQ(0.5, z * z / 2);                    // two-sided normal p
const p2t = (t, df) => betai(df / 2, 0.5, df / (df + t * t)); // two-sided t p
const pchisqUpper = (q, df) => gammaQ(df / 2, q / 2);
function qt975(df) {                                           // 97.5% t quantile by bisection
  let lo = 0, hi = 100;
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (p2t(mid, df) > 0.05) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
const Z = 1.959963984540054;

// ---- per-study effect sizes on the analysis scale
const logit = p => Math.log(p / (1 - p)), expit = x => 1 / (1 + Math.exp(-x));
function effects(scn, rows, sm) {
  const out = [];
  for (const r of rows) {
    let te, v;
    if (scn === 'binary') {
      let a = r['event.e'], n1 = r['n.e'], c = r['event.c'], n2 = r['n.c'];
      if (a === 0 && c === 0 && sm !== 'RD') { out.push({ lab: r.studlab, skip: true }); continue; }
      const raw = a / n1 - c / n2;            // meta keeps the uncorrected risk difference
      if (a === 0 || c === 0 || a === n1 || c === n2) { a += 0.5; c += 0.5; n1 += 1; n2 += 1; }
      const b = n1 - a, d = n2 - c;
      if (sm === 'OR') { te = Math.log((a * d) / (b * c)); v = 1 / a + 1 / b + 1 / c + 1 / d; }
      else if (sm === 'RR') { te = Math.log((a / n1) / (c / n2)); v = 1 / a - 1 / n1 + 1 / c - 1 / n2; }
      else { const p1 = a / n1, p2 = c / n2; te = raw; v = p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2; }
    } else if (scn === 'continuous') {
      const n1 = r['n.e'], n2 = r['n.c'], m1 = r['mean.e'], m2 = r['mean.c'], s1 = r['sd.e'], s2 = r['sd.c'];
      if (sm === 'SMD') {
        const N = n1 + n2, sp = Math.sqrt(((n1 - 1) * s1 * s1 + (n2 - 1) * s2 * s2) / (N - 2));
        const J = 1 - 3 / (4 * N - 9), g = J * (m1 - m2) / sp;
        te = g; v = N / (n1 * n2) + g * g / (2 * (N - 3.94));
      } else { te = m1 - m2; v = s1 * s1 / n1 + s2 * s2 / n2; }
    } else if (scn === 'proportion') {
      let x = r.event, n = r.n;
      if (sm === 'PRAW') { const p = x / n; te = p; v = Math.max(p * (1 - p), 0.25 / n) / n; }
      else { if (x === 0 || x === n) { x += 0.5; n += 1; } te = logit(x / n); v = 1 / x + 1 / (n - x); }
    } else if (scn === 'mean') {
      if (sm === 'MLN') { te = Math.log(r.mean); v = (r.sd * r.sd) / (r.n * r.mean * r.mean); }
      else { te = r.mean; v = (r.sd * r.sd) / r.n; }
    } else if (scn === 'cor') {
      if (sm === 'ZCOR') { te = Math.atanh(r.cor); v = 1 / (r.n - 3); }
      else { te = r.cor; v = (1 - r.cor * r.cor) ** 2 / (r.n - 1); }
    } else if (scn === 'rate') {
      const x = r.event, t = r.time;
      if (sm === 'IRS') { te = Math.sqrt(x / t); v = 1 / (4 * t); }
      else { const y = x || 0.5; te = sm === 'IR' ? y / t : Math.log(y / t); v = sm === 'IR' ? y / (t * t) : 1 / y; }
    } else if (scn === 'inc') {
      let a = r['event.e'], c = r['event.c']; const t1 = r['time.e'], t2 = r['time.c'], raw = a / t1 - c / t2;
      if (a === 0 || c === 0) { a += 0.5; c += 0.5; }
      if (sm === 'IRR') { te = Math.log((a / t1) / (c / t2)); v = 1 / a + 1 / c; }
      else { te = raw; v = a / (t1 * t1) + c / (t2 * t2); }
    } else {
      if (REL.has(sm)) { te = Math.log(r.est); const se = (Math.log(r.upper) - Math.log(r.lower)) / (2 * Z); v = se * se; }
      else { te = r.est; const se = (r.upper - r.lower) / (2 * Z); v = se * se; }
    }
    out.push({ lab: r.studlab, te, v });
  }
  return out;
}

// ---- between-study variance
function tau2Of(y, v, method) {
  const k = y.length, w = v.map(x => 1 / x), sw = w.reduce((a, b) => a + b, 0);
  const mu = y.reduce((s, yi, i) => s + w[i] * yi, 0) / sw;
  const Q = y.reduce((s, yi, i) => s + w[i] * (yi - mu) ** 2, 0);
  const c = sw - w.reduce((s, x) => s + x * x, 0) / sw;
  const dl = Math.max(0, (Q - (k - 1)) / c);
  if (method === 'DL' || k < 3) return dl;
  if (method === 'PM') {
    const Qt = t => { const ww = v.map(x => 1 / (x + t)), s = ww.reduce((a, b) => a + b, 0), m = y.reduce((a, yi, i) => a + ww[i] * yi, 0) / s; return y.reduce((a, yi, i) => a + ww[i] * (yi - m) ** 2, 0); };
    if (Qt(0) <= k - 1) return 0;
    let lo = 0, hi = Math.max(1, dl * 10); while (Qt(hi) > k - 1) hi *= 2;
    for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (Qt(mid) > k - 1) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  // REML (default) and ML by Fisher scoring; other estimators fall back to REML here.
  let t = dl;
  for (let it = 0; it < 200; it++) {
    const ww = v.map(x => 1 / (x + t)), s = ww.reduce((a, b) => a + b, 0), s2 = ww.reduce((a, b) => a + b * b, 0);
    const m = y.reduce((a, yi, i) => a + ww[i] * yi, 0) / s;
    const num = y.reduce((a, yi, i) => a + ww[i] * ww[i] * ((yi - m) ** 2 - v[i]), 0);
    const next = Math.max(0, method === 'ML' ? num / s2 : num / s2 + 1 / s);
    if (Math.abs(next - t) < 1e-10) { t = next; break; }
    t = next;
  }
  return t;
}

// ---- pooling, returned in the same shape as pooled_results()
export function previewFit(scn, rows, m) {
  const sm = m.sm, eff = effects(scn, rows, sm);
  const used = eff.filter(e => !e.skip && Number.isFinite(e.te) && Number.isFinite(e.v) && e.v > 0);
  const k = used.length;
  if (k < 2) return null;
  // Rates pooled as they are: for the time they are shown for, so that the numbers are not tiny.
  const f = sm === 'IRS' ? Math.sqrt(perOf(m)) : sm === 'IR' || sm === 'IRD' ? perOf(m) : 1;
  for (const e of eff) if (!e.skip) { e.te *= f; e.v *= f * f; }
  const y = used.map(e => e.te), v = used.map(e => e.v);
  const glmm = scn === 'proportion' && m.method === 'GLMM';
  const tau2 = tau2Of(y, v, glmm ? 'ML' : m.method_tau);
  const wC = v.map(x => 1 / x), wR = v.map(x => 1 / (x + tau2));
  const sum = a => a.reduce((s, x) => s + x, 0);
  const muC = sum(y.map((yi, i) => wC[i] * yi)) / sum(wC), seC = 1 / Math.sqrt(sum(wC));
  const muR = sum(y.map((yi, i) => wR[i] * yi)) / sum(wR);
  let seR = 1 / Math.sqrt(sum(wR)), crit = Z, df = null;
  const hk = m.hk && m.random && k > 2 && tau2 > 1e-10;   // as in modelCode()
  if (hk) {
    const q = sum(y.map((yi, i) => wR[i] * (yi - muR) ** 2)) / (k - 1);
    seR = Math.sqrt(q / sum(wR)); df = k - 1; crit = qt975(df);
  }
  const Q = sum(y.map((yi, i) => wC[i] * (yi - muC) ** 2)), dfQ = k - 1;
  const I2 = Q > dfQ ? (Q - dfQ) / Q : 0;
  const isProp = scn === 'proportion';
  const bt = x => {
    if (x == null || !Number.isFinite(x)) return null;
    if (REL.has(sm) || sm === 'MLN') return Math.exp(x);
    if (sm === 'ZCOR') return Math.tanh(x);
    if (sm === 'IRLN') return perOf(m) * Math.exp(x);
    if (sm === 'IRS') return Math.max(0, x) ** 2;
    if (isProp && sm !== 'PRAW') return expit(x);
    return x;
  };
  let piLo = null, piHi = null;
  if (m.random && m.prediction && k >= 3) {
    // meta's default prediction interval (method.predict = "V", meta 8 and later) uses a
    // t distribution with k - 1 degrees of freedom; the older HTS method used k - 2.
    const tp = qt975(k - 1), s = Math.sqrt(tau2 + seR * seR);
    piLo = bt(muR - tp * s); piHi = bt(muR + tp * s);
  }
  const zC = muC / seC, zR = muR / seR, one = ONE_GROUP.includes(scn);   // one group: nothing to test against, so no p value, as in R
  const idx = new Map(used.map((e, i) => [e, i]));
  const pct = (w, i) => i == null ? null : 100 * w[i] / sum(w);
  return {
    preview: true,
    k, k_all: eff.length, sm, method: m.method || 'Inverse', method_tau: glmm ? 'ML' : m.method_tau,
    method_random_ci: hk ? 'HK' : 'classic',
    common: !!m.common, random: !!m.random, prediction: !!m.prediction,
    log_scale: REL.has(sm), null_effect: REL.has(sm) ? 1 : 0,
    studies: {
      studlab: eff.map(e => e.lab),
      est: eff.map(e => e.skip ? null : bt(e.te)),
      lower: eff.map(e => e.skip ? null : bt(e.te - Z * Math.sqrt(e.v))),
      upper: eff.map(e => e.skip ? null : bt(e.te + Z * Math.sqrt(e.v))),
      w_common: eff.map(e => pct(wC, idx.get(e))),
      w_random: eff.map(e => pct(wR, idx.get(e))),
    },
    pooled_common: { est: bt(muC), lower: bt(muC - Z * seC), upper: bt(muC + Z * seC), stat: zC, p: one ? null : p2norm(zC) },
    pooled_random: { est: bt(muR), lower: bt(muR - crit * seR), upper: bt(muR + crit * seR), stat: zR, p: one ? null : hk ? p2t(zR, df) : p2norm(zR), df },
    predict: { lower: piLo, upper: piHi },
    het: { Q, df_Q: dfQ, p_Q: pchisqUpper(Q, dfQ), tau2, tau2_lower: null, tau2_upper: null, tau: Math.sqrt(tau2), tau_lower: null, tau_upper: null, I2, I2_lower: null, I2_upper: null, H: Math.sqrt(Math.max(1, Q / dfQ)) },
  };
}
