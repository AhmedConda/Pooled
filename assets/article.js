// The "Interpretation for your article" under each analysis: plain sentences to paste into a Results section, made only
// from the numbers on the page. They give the interval and p value and never say "significant" (Cochrane Handbook 15.3.2).
// No page code here; app.js and more.js put them on the page, and tests/article.html has the cases.
//
// Each function returns the text. h: { t, fmt, pText, show: a pooled value as the page writes it, measure: "risk ratio", single: one group only }
const ci = (P, h) => h.t('{est} (95% CI {lo} to {hi})', { est: h.show(P.est), lo: h.show(P.lower), hi: h.show(P.upper) });
const join = list => list.filter(Boolean).join(' ');
const names = (list, h) => new Intl.ListFormat(h.lang, { type: 'conjunction' }).format(list);

// G: pooled_subgroup() in pooled.R
export function subgroupText(G, name, h) {
  const { t, fmt, pText, measure } = h;
  const list = G.levels.map((group, i) => Number.isFinite(G.est[i]) && t(G.k[i] === 1 ? '{group}: {est} (95% CI {lo} to {hi}; 1 study)' : '{group}: {est} (95% CI {lo} to {hi}; {k} studies)', { group, k: G.k[i], est: h.show(G.est[i]), lo: h.show(G.lower[i]), hi: h.show(G.upper[i]) })).filter(Boolean).join(t('; '));
  return join([
    t(name ? 'A subgroup analysis by {name} gave these pooled results ({measure}): {list}.' : 'A subgroup analysis gave these pooled results ({measure}): {list}.', { name, measure, list }),
    G.p_b != null && t('The test for subgroup differences gave Q = {q} (df = {df}, {p}).', { q: fmt(G.Q_b, 2), df: G.df_b, p: pText(G.p_b) }),
    G.p_b != null && t(G.p_b < 0.05 ? 'This suggests that the {measure} differs between the subgroups. The subgroups contain different studies, so other differences between those studies may also explain it.' : 'This gave no clear evidence that the {measure} differs between the subgroups.', { measure }),
  ]);
}

// R: pooled_metareg(). scale: the name of the scale the coefficient is on, when it has no plain meaning.
export function metaregText(R, cov, scale, h) {
  const { t, fmt, pText, measure } = h, i = R.term.findIndex(x => x !== 'intrcpt'), out = x => fmt(R.log_scale ? Math.exp(x) : x, 3);
  return join([
    t(R.log_scale ? 'In a meta-regression of {k} studies, the {measure} was multiplied by {x} (95% CI {lo} to {hi}; {p}) for each 1-unit increase in {cov}.'
      : scale ? 'In a meta-regression of {k} studies, the {measure} changed by {x} on the {scale} scale (95% CI {lo} to {hi}; {p}) for each 1-unit increase in {cov}.'
      : 'In a meta-regression of {k} studies, the {measure} changed by {x} (95% CI {lo} to {hi}; {p}) for each 1-unit increase in {cov}.', { k: R.k, measure, cov, scale, x: out(R.est[i]), lo: out(R.lower[i]), hi: out(R.upper[i]), p: pText(R.p[i]) }),
    R.R2 != null && t('The covariate explained about {r2}% of the between-study variance.', { r2: fmt(R.R2, 0) }),
    t(R.p[i] < 0.05 ? 'This is an association between studies, so it does not show that {cov} causes the difference.' : 'This gave no clear evidence that the {measure} changes with {cov}.', { cov, measure }),
    R.k < 10 && t('With fewer than 10 studies, the analysis had little power.'),
  ]);
}

// T: pooled_trimfill(). k: the studies that were pooled.
export function trimfillText(T, k, h) {
  const { t, measure } = h, v = { k0: T.k0, k, measure, side: t(T.side), adj: ci(T.adjusted, h), orig: ci(T.original, h) };
  return join([
    T.k0 > 0 ? t(T.k0 === 1 ? 'The trim-and-fill method added 1 hypothetical study on the {side} of the funnel plot.' : 'The trim-and-fill method added {k0} hypothetical studies on the {side} of the funnel plot.', v)
      : t('The trim-and-fill method added no studies, so the pooled {measure} stayed at {orig}.', v),
    T.k0 > 0 && t('The adjusted pooled {measure} was {adj}, compared with {orig} from the {k} studies included.', v),
    t('This is a sensitivity analysis: it assumes that any asymmetry comes from missing studies, which the method cannot confirm.'),
  ]);
}

// Study names such as "Hart 1977" in order of their years: the table is a timeline.
export function byYear(labels) {
  const y = labels.map(s => +(String(s).match(/(?:19|20)\d\d(?!\d)/g) || []).at(-1));
  return y.every(Boolean) && y[0] < y.at(-1) && y.every((x, i) => !i || x >= y[i - 1]);
}
// From which study on the interval has left out "no effect" and kept doing so; -1 if it does not at the end.
export function settledAt(C, nullEffect) {
  const out = C.est.map((x, i) => Number.isFinite(x) && (C.lower[i] > nullEffect || C.upper[i] < nullEffect)), last = out.lastIndexOf(false);
  return last === out.length - 1 ? -1 : last + 1;
}
// C: pooled_cum(). order: 'precision', 'cov' or '' (as in the table).
export function cumulativeText(C, order, cov, nullEffect, h) {
  const { t, measure } = h, k = C.studlab.length, at = settledAt(C, nullEffect), P = i => ci({ est: C.est[i], lower: C.lower[i], upper: C.upper[i] }, h), a = C.est.findIndex(Number.isFinite);
  return join([
    t(order === 'precision' ? 'In a cumulative meta-analysis, studies were added one at a time, the most precise first.' : order === 'cov' ? 'In a cumulative meta-analysis, studies were added one at a time in order of {cov}, lowest first.'
      : byYear(C.studlab) ? 'In a cumulative meta-analysis, studies were added one at a time in order of publication year.' : 'In a cumulative meta-analysis, studies were added one at a time, starting with {study}.', { cov, study: C.studlab[0] }),
    t('The pooled {measure} was {first} with the first study and {last} with all {k} studies.', { measure, k, first: P(Math.max(a, 0)), last: P(k - 1) }),
    !h.single && (at >= 0 ? t('The 95% CI excluded the null value once {study} was added (study {n} of {k}), and continued to do so.', { study: C.studlab[at], n: at + 1, k }) : t('With all {k} studies, the 95% CI included the null value.', { k })),
    !h.single && t('These intervals are not adjusted for repeated testing.'),
  ]);
}

// T: pooled_tsa(). set: { alpha, power, effect: "RR 0.8", adj: "D² (diversity)" or '' }
export function tsaText(T, set, h) {
  const { t, fmt, measure } = h, n = x => Math.round(x).toLocaleString(), v = { alpha: fmt(set.alpha * 100, 0), power: fmt(set.power * 100, 0), effect: set.effect, adj: set.adj };
  return join([
    t(set.adj ? 'Trial sequential analysis used O’Brien-Fleming type monitoring boundaries, a two-sided alpha of {alpha}%, {power}% power, {effect} as the smallest effect worth detecting, and a heterogeneity correction by {adj}.'
      : 'Trial sequential analysis used O’Brien-Fleming type monitoring boundaries, a two-sided alpha of {alpha}%, {power}% power and {effect} as the smallest effect worth detecting.', v),
    t('The required information size was {ris} participants, and the studies included {ais} ({pct}%).', { ris: n(T.ris), ais: n(T.ais), pct: Math.round(100 * T.ais / T.ris) }),
    t(T.crossed ? 'The cumulative Z-curve crossed the monitoring boundary, so the evidence supports an effect even after allowing for repeated testing.'
      : T.ais >= T.ris ? 'The cumulative Z-curve did not cross the monitoring boundary although the required information size was reached, so an effect as large as the one set is unlikely.'
      : 'The cumulative Z-curve did not cross the monitoring boundary and the required information size was not reached, so the evidence is not yet conclusive.'),
    T.lower != null && t(T.unadjusted ? 'The pooled {measure} was {est} (95% CI {lo} to {hi}, not adjusted for repeated testing because there was more information than required).' : 'The pooled {measure} was {est} (TSA-adjusted 95% CI {lo} to {hi}).', { measure, est: fmt(T.est, 2), lo: fmt(T.lower, 2), hi: fmt(T.upper, 2) }),
  ]);
}

// What stands out in pooled_baujat(): the study furthest right, the one highest up, and the first one's share of the heterogeneity.
export function baujatTop(B) {
  const top = v => v.reduce((best, x, i) => (x != null && (best < 0 || x > v[best]) ? i : best), -1), a = top(B.x), b = top(B.y), sum = B.x.reduce((s, x) => s + (x || 0), 0);
  return { right: B.studlab[a], high: B.studlab[b], same: a === b, pct: sum > 0 ? 100 * B.x[a] / sum : null };
}
export function baujatText(B, h) {
  const { t, fmt, measure } = h, { right, high, same, pct } = baujatTop(B), v = { a: right, b: high, pct: pct == null ? '' : fmt(pct, 0), measure };
  return t(pct == null ? 'In a Baujat plot, leaving out {b} changed the pooled {measure} the most.'
    : same ? 'In a Baujat plot, {a} contributed the most to the heterogeneity ({pct}% of the total), and leaving it out also changed the pooled {measure} the most.'
    : 'In a Baujat plot, {a} contributed the most to the heterogeneity ({pct}% of the total), and leaving out {b} changed the pooled {measure} the most.', v);
}

// out: the names of the studies outside the lines, of k
export function galbraithText(out, k, h) {
  const { t } = h;
  return join([out.length ? t('In a Galbraith plot, {n} of {k} studies lay outside the 95% limits around the common effect ({names}).', { n: out.length, k, names: names(out, h) }) : t('In a Galbraith plot, all {k} studies lay inside the 95% limits around the common effect.', { k }),
    t('If the studies differed only by chance, about 1 in 20 would be expected to lie outside.')]);
}

// V: pooled_labbe(). e, c: the names of the groups.
export function labbeText(V, e, c, h) {
  const { t } = h, same = V.k - V.lower - V.higher;
  return join([t('In a L’Abbé plot of {k} studies, the event rate was lower with {e} than with {c} in {a} and higher in {b}.', { k: V.k, e, c, a: V.lower, b: V.higher }), same > 0 && t('It was the same in both groups in {n}.', { n: same })]);
}

// E: pooled_bias(). test: its name for the reader.
export function biasText(E, test, h) {
  const { t, fmt, pText } = h;
  if (!E.ran) return t('{test} for funnel plot asymmetry was not run, because only {k} studies could be pooled and at least 10 are advised.', { test, k: E.k });
  return join([
    t('{test} for funnel plot asymmetry ({k} studies) gave a bias coefficient of {bias} (SE {se}; {stats}).', { test, k: E.k, bias: fmt(E.bias), se: fmt(E.se_bias), stats: `t = ${fmt(E.stat)}, df = ${E.df}, ${pText(E.p)}` }),
    t(E.p < 0.1 ? 'With p < 0.10 taken as a sign of asymmetry, this suggests small-study effects. Publication bias is one possible cause; real differences between small and large studies are another.' : 'With p < 0.10 taken as a sign of asymmetry, this gave no clear evidence of small-study effects, but the test has limited power.'),
  ]);
}

// range: the lowest and highest pooled result; flips: the studies whose removal changes the answer; excludes: with all studies, the interval leaves out no effect
export function looText(range, flips, excludes, h) {
  const { t, measure } = h;
  return join([
    t('In a leave-one-out analysis, the pooled {measure} ranged from {lo} to {hi}.', { measure, lo: h.show(range[0]), hi: h.show(range[1]) }),
    !h.single && (!flips.length ? t(excludes ? 'The 95% CI excluded the null value whichever study was left out.' : 'The 95% CI included the null value whichever study was left out.')
      : t(flips.length === 1
        ? (excludes ? 'With all studies the 95% CI excluded the null value, but it included the null value when {studies} was left out.' : 'With all studies the 95% CI included the null value, but it excluded the null value when {studies} was left out.')
        : (excludes ? 'With all studies the 95% CI excluded the null value, but it included the null value when any one of these was left out: {studies}.' : 'With all studies the 95% CI included the null value, but it excluded the null value when any one of these was left out: {studies}.'), { studies: names(flips, h) })),
  ]);
}
