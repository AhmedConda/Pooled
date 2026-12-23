// Patients rebuilt from a survival curve, and the hazard ratio from them. Plain sums: no page, no network.
//
// rebuild() follows the method of Guyot 2012 (BMC Med Res Methodol 12:9), written here from the paper's description.
// Between two times with a number at risk, the curve says what share of the people had the event. Whoever is missing after
// that was censored, and those are spread evenly over the stretch. The number censored is adjusted until the number at risk
// at the end of the stretch is the printed one. tests/patients.html checks it against trials whose patients are known.
// Like convert.js, each function takes one object and returns its results, or { error: code }.
import { zUpper } from './convert.js';

const fail = error => ({ error }), num = v => typeof v === 'number' && Number.isFinite(v), nums = l => Array.isArray(l) && l.length > 0 && l.every(num), whole = v => Number.isInteger(v) && v >= 0;
const rising = l => l.every((x, i) => (i ? x > l[i - 1] : x >= 0));

// One group. t and s: the curve's steps, s from 1 down to 0, each holding until the next step or the end.
// at and r: times and the numbers at risk then. events: the total, if the paper gives it.
// → { time, event (1 or 0), events, censored, risk: rebuilt numbers at risk, fit: the largest gap to the curve,
//     conflict: the stretches where more people stay at risk than the curve allows, start: { t, s } where it begins }
export function rebuild(i) {
  if (!i || ![i.t, i.s, i.at, i.r].every(nums) || i.t.length !== i.s.length || i.at.length !== i.r.length || !num(i.end)) return fail('missing');
  if (!rising(i.t) || !rising(i.at) || i.end < i.t.at(-1) || i.at[0] >= i.end) return fail('times');
  if (i.s.some(x => x < 0 || x > 1)) return fail('percent');
  if (i.s.some((x, k) => k && x > i.s[k - 1])) return fail('up');
  if (!i.r.every(whole) || i.r[0] < 1) return fail('n');
  if (i.r.some((x, k) => k && x > i.r[k - 1])) return fail('atrisk');
  if (i.events != null && (!whole(i.events) || i.events > i.r[0])) return fail('events');
  const at = i.at.filter(x => x <= i.end), last = at.length - 1, steps = i.t.map((t, k) => ({ t, s: i.s[k] })).filter(x => x.t > 0 && x.t >= at[0]);
  const before = i.t.reduce((s, t, k) => (t < at[0] || t === 0 ? i.s[k] : s), 1);
  // People from time a to b, when `lost` of them are censored on the way. An event at b belongs to the next stretch.
  const walk = (from, a, b, stretch, lost) => {
    let { n, km } = from, j = 1; const time = [], event = [], gap = (b - a) / (lost + 1); let events = 0, fit = 0;
    const leave = until => { for (; j <= lost && n > 0 && a + j * gap < until; j++) { time.push(a + j * gap); event.push(0); n--; } };
    for (const x of stretch) {
      leave(x.t); if (n < 1) break;
      const d = km > 0 ? Math.min(n, Math.max(0, Math.round(n * (1 - x.s / km)))) : 0;
      for (let k = 0; k < d; k++) { time.push(x.t); event.push(1); }
      km *= 1 - d / n; n -= d; events += d; fit = Math.max(fit, Math.abs(km - x.s));
    }
    leave(Infinity); return { n, km, time, event, events, fit, lost };
  };
  // Try a number censored, look at how far off the result is, and correct by that much, keeping the best try.
  const search = (guess, most, run, miss) => {
    let lost = Math.min(most, Math.max(0, guess)), best = null; const tried = new Set();
    while (!tried.has(lost) && tried.size < 60) { tried.add(lost); const w = run(lost), off = miss(w); if (!best || Math.abs(off) < Math.abs(best.off)) best = { ...w, off }; if (!off) break; lost = Math.min(most, Math.max(0, lost + off)); }
    return best;
  };
  const out = { time: [], event: [], events: 0, censored: 0, risk: [], fit: 0, conflict: [], start: { t: at[0], s: before } }, take = w => { for (let k = 0; k < w.time.length; k++) { out.time.push(w.time[k]); out.event.push(w.event[k]); } out.events += w.events; out.fit = Math.max(out.fit, w.fit); };
  let now = { n: i.r[0], km: before }, gone = 0;
  at.forEach((a, k) => {
    const b = k < last ? at[k + 1] : i.end, stretch = steps.filter(x => x.t >= a && (k < last ? x.t < b : x.t <= b)), run = lost => walk(now, a, b, stretch, lost), most = a < b ? now.n : 0; out.risk.push(now.n);
    if (k < last) {
      const kept = now.km > 0 ? (stretch.at(-1)?.s ?? now.km) / now.km : 0, w = search(Math.round(now.n * kept) - i.r[k + 1], now.n, run, x => x.n - i.r[k + 1]);
      if (i.r[k + 1] - w.n > Math.max(1, 0.03 * now.n)) out.conflict.push(k);
      take(w); gone += w.lost; now = { n: w.n, km: w.km };
    } else {
      // Nothing is printed after the last time, so (unless that is where the curve ends) people leave at the rate they did before it, or as the total of events asks.
      const rate = k ? Math.round(gone * (b - a) / (a - at[0])) : 0, w = i.events == null ? run(Math.min(most, rate)) : search(rate, most, run, x => out.events + x.events - i.events);
      take(w); for (let p = 0; p < w.n; p++) { out.time.push(b); out.event.push(0); }
    }
  });
  out.censored = out.time.length - out.events; return out;
}

// Cox model with one yes-or-no factor: t1, e1 the research group's times and events (1 or 0), t0, e0 the control group's.
// Tied events are handled by Efron's method, as survival::coxph does. → { hr, lnhr, se, lower, upper }
export function cox(i) {
  if (!i || ![i.t1, i.e1, i.t0, i.e0].every(nums) || i.t1.length !== i.e1.length || i.t0.length !== i.e0.length) return fail('missing');
  const all = [...i.t1.map((t, k) => [t, i.e1[k], 1]), ...i.t0.map((t, k) => [t, i.e0[k], 0])].sort((a, b) => b[0] - a[0]), sets = []; let n1 = 0, n0 = 0;
  for (let k = 0; k < all.length;) { const t = all[k][0]; let d1 = 0, d0 = 0; for (; k < all.length && all[k][0] === t; k++) { const [, e, g] = all[k]; if (g) { n1++; d1 += e; } else { n0++; d0 += e; } } if (d1 + d0) sets.push([n1, n0, d1, d0]); }
  // With no event in a group while the other is at risk, the ratio is 0 or endless, and there is nothing to fit.
  if (!sets.some(([, b, d]) => d && b) || !sets.some(([a, , , d]) => d && a)) return fail('events');
  let lnhr = 0, info = 0;
  for (let round = 0; round < 50; round++) {
    let score = 0; info = 0; const w = Math.exp(lnhr);
    for (const [a, b, d1, d0] of sets) { const d = d1 + d0; score += d1; for (let l = 0; l < d; l++) { const x = (a - l * d1 / d) * w, p = x / (x + b - l * d0 / d); score -= p; info += p * (1 - p); } }
    const move = Math.max(-1, Math.min(1, score / info)); if (!num(move)) return fail('events'); lnhr += move; if (Math.abs(move) < 1e-12) break;
  }
  const se = 1 / Math.sqrt(info), half = zUpper(0.025) * se; if (Math.abs(lnhr) > 15) return fail('events');
  return { hr: Math.exp(lnhr), lnhr, se, lower: Math.exp(lnhr - half), upper: Math.exp(lnhr + half) };
}

// The Kaplan-Meier curve of a list of patients: { t, s } at every time with an event.
export function steps(time, event) {
  const all = time.map((t, k) => [t, event[k]]).sort((a, b) => a[0] - b[0]), out = []; let s = 1;
  for (let k = 0; k < all.length;) { const t = all[k][0], n = all.length - k; let d = 0; for (; k < all.length && all[k][0] === t; k++) d += all[k][1]; if (d) { s *= 1 - d / n; out.push({ t, s }); } }
  return out;
}
// The time by which half have had the event, or null if the curve stays above 50%. Exactly 50% for a while: the middle of it.
export function median(time, event) {
  const l = steps(time, event), k = l.findIndex(x => x.s < 0.5 + 1e-9); if (k < 0) return null;
  return l[k].s < 0.5 - 1e-9 || !l[k + 1] ? l[k].t : (l[k].t + l[k + 1].t) / 2;
}
// How sure the curve is at time t, from a list of patients: Greenwood's variance and a 95% interval on the log scale, as
// survival::survfit gives. → { s, risk: people still followed just before t, lower, upper (null when the curve is at 0) }
export function survivalAt(time, event, t) {
  const all = time.map((x, k) => [x, event[k]]).sort((a, b) => a[0] - b[0]); let s = 1, v = 0;
  for (let k = 0; k < all.length && all[k][0] <= t;) { const x = all[k][0], n = all.length - k; let d = 0; for (; k < all.length && all[k][0] === x; k++) d += all[k][1]; s *= 1 - d / n; v += d / (n * (n - d)); }
  const w = zUpper(0.025) * Math.sqrt(v), risk = all.filter(p => p[0] >= t).length;
  return s > 0 ? { s, risk, lower: s * Math.exp(-w), upper: Math.min(1, s * Math.exp(w)) } : { s: 0, risk, lower: null, upper: null };
}
// Survival can only fall. The places in the list s that do not fit with the rest: what is left without them is the longest
// list that never rises by more than tol. Of two equally long ones, the one with the smaller drops is kept.
export function misfits(s, tol = 1e-9) {
  const best = [], from = []; let end = -1;
  s.forEach((x, j) => { best[j] = 1 - 0.5 * (1 - x) ** 2; from[j] = -1; for (let i = 0; i < j; i++) if (x <= s[i] + tol) { const v = best[i] + 1 - 0.5 * (s[i] - x) ** 2; if (v > best[j]) { best[j] = v; from[j] = i; } } if (end < 0 || best[j] > best[end]) end = j; });
  const kept = new Set(); for (let j = end; j >= 0; j = from[j]) kept.add(j); return s.map((_, i) => i).filter(i => !kept.has(i));
}
