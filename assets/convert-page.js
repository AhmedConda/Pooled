// The Convert page: one card per conversion. This file is the form around assets/convert.js:
// it reads what is typed, says what is wrong and where, and shows the result as you type.
// tests/convert-page.html drives it with R's test cases. “Many at once” swaps the boxes for a table (many-rows.js).
import * as C from './convert.js';
import { readPaper, toCard } from './paper.js';
import { paperBox } from './paper-box.js';
import { initMany, columnsOf, isSetting } from './many-rows.js';

// ---- reading numbers as people type them: 4.2, 4,2, 1,234.5, −3, ٤٫٥
// null for an empty box, NaN for something that is not a number, 'ambiguous' for 1,234
// (one and a bit, or over a thousand?). whole: a count of people, where a comma can only mean thousands.
export function readNumber(raw, whole = false) {
  let s = String(raw ?? '').replace(/[\u200e\u200f\u061c\u2066-\u2069]/g, '').trim()
    .replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 0x6f0)
    .replace(/٫/g, '.').replace(/٬/g, ',').replace(/^[−–]/, '-');
  if (!s) return null;
  if (/^[+-]?\d{1,3}(\s\d{3})+([.,]\d+)?$/.test(s)) s = s.replace(/\s/g, '');
  if (/^[+-]?\d{1,3}(,\d{3})+\.\d+$/.test(s) || /^[+-]?\d{1,3}(,\d{3}){2,}$/.test(s)) s = s.replace(/,/g, '');
  else if (/^[+-]?[1-9]\d{0,2},\d{3}$/.test(s)) { if (!whole) return 'ambiguous'; s = s.replace(',', ''); }
  else if (!s.includes('.')) s = s.replace(',', '.');
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN;
}
// A pasted list. Spaces, tabs, line breaks and semicolons separate; so do commas, unless a
// value has just one, which is then a decimal comma (3,5).
function readList(raw) {
  const parts = String(raw ?? '').split(/[;\s]+|,(?=\s|$)/).filter(Boolean).flatMap(p => (p.match(/,/g) || []).length > 1 || /\..*,/.test(p) ? p.split(',').filter(Boolean) : [p]);
  return parts.map(p => [p, readNumber(p)]);
}
// The list in a box. In a list of percentages the signs only separate: 10%,20%.
const listOf = (box, raw) => readList(box[3]?.pct ? String(raw).replace(/[%٪]\s*,?/g, ' ') : raw);
const WHOLE = ['n', 'n1', 'n0'];
// Shown and copied to 6 significant digits.
const show = x => String(Number(x.toPrecision(6)));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---- methods for medians
const R_METHODS = ['qe', 'bc', 'cai'];
const NAMES = {
  luo: 'Luo 2018', wan: 'Wan 2014', bland: 'Bland 2015', shi: 'Shi 2020', cochrane: 'IQR / 1.35', hozo: 'Hozo 2005',
  qe: 'McGrath 2020, QE', bc: 'McGrath 2020, Box-Cox', cai: 'Cai 2021',
};
const BY = {   // the first is the default
  iqr: { mean: ['luo', 'wan'], sd: ['wan', 'cochrane'] },
  range: { mean: ['luo', 'wan'], sd: ['wan', 'hozo', 'hozo_rule'] },
  five: { mean: ['luo', 'wan'], sd: ['shi', 'wan', 'bland'] },
};
const WHY = {
  mean: {
    luo: 'The mean uses Luo 2018, the default: it weighs the numbers by sample size and had the smallest error in simulations.',
    wan: 'The mean uses Wan 2014, a simple weighted average of the numbers. It is widely used, but Luo 2018 is usually closer.',
  },
  sd: {
    wan: 'The SD uses Wan 2014, which divides the IQR or range by a number that depends on the sample size. It stays close to the true SD in small and large studies.',
    shi: 'The SD uses Shi 2020, the default when a paper gives both the IQR and the range: it combines the two, weighted by sample size.',
    cochrane: 'The SD is the IQR divided by 1.35, as in the Cochrane Handbook. This suits large, symmetrical samples; in small ones the SD comes out too low.',
    hozo: 'The SD uses the Hozo 2005 formula, which ignores the sample size: it comes out too low in small studies and too high in large ones.',
    hozo_rule: 'The SD uses the Hozo 2005 rule of thumb: the formula up to 15 people, range / 4 up to 70, and range / 6 above that. It is a rough guide.',
    bland: 'The SD uses Bland 2015, which takes all five numbers but ignores the sample size.',
  },
  both: {
    qe: 'Quantile estimation (McGrath 2020) tries several shapes, some of them skewed, and keeps the one that fits best. It gives the mean and SD together.',
    bc: 'Box-Cox (McGrath 2020) looks for a transformation that makes the numbers symmetrical, then converts back. It gives the mean and SD together and needs numbers above 0.',
    cai: 'Cai 2021 is a likelihood version of the Box-Cox method. It gives the mean and SD together, needs numbers above 0, and can be far off, so compare it with Wan 2014.',
  },
};

// ---- the cards
// A box is [key, label, kind, options]. Kinds: n (people), n1 (1 or more), n0 (0 or more), sd (0 or more), pos (above 0), num, p, r, pct, list, a select, or a tick ('1' or '').
const LEVEL = ['level', 'CI level', 'select', { options: [['95', '95%'], ['90', '90%'], ['99', '99%']] }];
const DIST = ['dist', 'Method', 'select', { options: [['t', 't distribution (default)', 1], ['z', 'z (1.96 for a 95% CI)', 1]] }];
const TAILS = ['tails', 'Type of test', 'select', { options: [['2', 'Two-tailed', 1], ['1', 'One-tailed', 1]] }];
const LIMITS = (s = '') => [['lower' + s, 'Lower limit', 'num'], ['upper' + s, 'Upper limit', 'num']];
const MEDIAN = { iqr: ['q1', 'med', 'q3'], range: ['min', 'med', 'max'], five: ['min', 'q1', 'med', 'q3', 'max'] };
const LABEL = { q1: 'Q1', med: 'Median', q3: 'Q3', min: 'Minimum', max: 'Maximum' };
const medians = (kind, s = '') => MEDIAN[kind].map(k => [k + s, LABEL[k], 'num']);
const methods = (kind, withR) => {
  const name = (part, m) => m === 'hozo_rule' ? ['Hozo 2005, range / 4 or / 6', 1] : m === 'wan' && part === 'mean' && kind !== 'iqr' ? [kind === 'range' ? 'Wan 2014 / Hozo 2005' : 'Wan 2014 / Bland 2015'] : [NAMES[m]];
  const list = part => [...BY[kind][part].map(m => [m, ...name(part, m)]), ...(withR ? R_METHODS.map(m => [m, NAMES[m], 0, 'For skewed data (runs in R)']) : [])];
  return [['mean_by', 'Mean by', 'select', { options: list('mean'), mark: 1 }], ['sd_by', 'SD by', 'select', { options: list('sd'), mark: 1 }]];
};
const whyMedian = raw => R_METHODS.includes(raw.mean_by) ? [WHY.both[raw.mean_by]] : [WHY.mean[raw.mean_by], WHY.sd[raw.sd_by]];
const PEOPLE = [['n1', 'n, group 1', 'n'], ['n2', 'n, group 2', 'n']];
const SAME_SD = ['info', 'This assumes both groups have the same SD, so use it for both.'];
const NO_SKEW = 'The skewness test (Shi 2023) finds no clear sign of skew.';
const NO_DIFF = 'This p value means no difference at all, so it cannot give an SD.';
const dec = raw => (String(raw).match(/[.,٫]([\d٠-٩۰-۹]+)/)?.[1] || '').length;
const level = v => Number(v.level) / 100;

const medianCard = (id, title, lead, eg) => ({
  id, group: 'Medians', title, to: 'mean and SD', lead, eg, r: id,
  boxes: () => [{ f: [['n', 'n', 'n'], ...medians(id)] }], methods: () => methods(id, true), why: whyMedian,
  chains: () => [MEDIAN[id]],
  run: (v, raw) => { const m = C.fromMedian(v); return m.error ? m : { ...m, mean: m.mean[raw.mean_by], sd: m.sd[raw.sd_by], wan: m.sd.wan }; },
  out: () => [['mean', 'Mean'], ['sd', 'SD']], copy: ['mean', 'sd', 'n'],
  notes: (r, v, raw) => {
    const inR = R_METHODS.includes(raw.mean_by), out = [];
    if (r.skew.skewed) out.push(['warn', inR ? 'These numbers look skewed (Shi 2023 test), so a mean and SD describe them poorly. Consider repeating the analysis without this study.' : 'These numbers look skewed (Shi 2023 test), so a mean and SD describe them poorly. Try a method for skewed data, or repeat the analysis without this study.']);
    else if (r.skew.skewed === false) out.push(['info', NO_SKEW]);
    if (r.sd === 0) out.push(['warn', 'An SD of 0 cannot be used in a meta-analysis. Check these numbers against the paper.']);
    else if (inR && !(r.sd < 2 * r.wan && r.sd > r.wan / 2)) out.push(['warn', 'This SD is far from the one by Wan 2014 ({sd}). These methods can go badly wrong in small or very skewed samples, so do not use it unless you can explain the gap.', { sd: show(r.wan) }]);
    return out;
  },
});

// Survival results: what the paper may give (a tick and its boxes), and what each method is called and does.
const GIVES = [['hr', 'Hazard ratio (HR)', 1], ['ci', 'CI of the HR', 1], ['p', 'p value'], ['ev', 'Number of events'], ['n', 'People analysed'], ['ex', 'Expected events'], ['oe', 'Log-rank O − E or V']];
const ticked = (raw, ...ks) => ks.every(k => raw['t_' + k] === '1');
const Z_WHY = 'The p value gives z, and ln(HR) = z / √V.';
const V_EACH = 'V = events in one group × events in the other / all events, and SE = 1 / √V.', V_ALL = 'V = all events / 4, and SE = 1 / √V.', V_SIZES = 'V = all events × n1 × n2 / (n1 + n2)², where n1 and n2 are the people analysed in each group, and SE = 1 / √V.';
const HR_WAYS = {
  1: ['Observed and expected events', 'V = 1 / (1 / E1 + 1 / E2), where E1 and E2 are the expected events in each group, and ln(HR) = (O − E) / V.'],
  '2a': ['O − E and V', 'ln(HR) = (O − E) / V, and SE = 1 / √V.'],
  '2b': ['HR and O − E', 'V = (O − E) / ln(HR), and SE = 1 / √V.'],
  '2c': ['HR and V', 'SE = 1 / √V.'],
  3: ['HR and its CI', 'SE = (ln of the upper limit − ln of the lower limit) / (2 × 1.96) for a 95% CI.'],
  4: ['HR and events in each group', V_EACH], 5: ['HR and all events', V_ALL], 6: ['HR, all events and group sizes', V_SIZES],
  7: ['p value and events in each group', V_EACH, Z_WHY], 8: ['p value and all events', V_ALL, Z_WHY], 9: ['p value, all events and group sizes', V_SIZES, Z_WHY],
  p: ['HR and its p value', 'The p value gives z, and SE = ln(HR) / z, without its sign.'],
};

const CARDS = [
  medianCard('iqr', 'Median and IQR', 'For a median with its quartiles, such as 4 (2 to 6).', { n: '30', q1: '2', med: '4', q3: '6' }),
  medianCard('range', 'Median and range', 'For a median with the smallest and largest value.', { n: '40', min: '1', med: '5', max: '11' }),
  medianCard('five', 'Median, IQR and range', 'For a median with both its quartiles and the smallest and largest value.', { n: '41', min: '2', q1: '7', med: '10', q3: '14', max: '19' }),
  {
    id: 'se', group: 'One group', title: 'Standard error', to: 'SD', lead: 'For a mean ± SE (also written SEM). It works the other way round too.', eg: { se: '0.42', sd: '2.3', n: '30' },
    boxes: raw => [{ f: [['dir', 'Convert', 'select', { options: [['sd', 'SE to SD', 1], ['se', 'SD to SE', 1]] }], raw.dir === 'se' ? ['sd', 'SD', 'sd'] : ['se', 'SE', 'sd'], ['n', 'n', 'n']] }],
    run: (v, raw) => raw.dir === 'se' ? C.seFromSD(v) : C.sdFromSE(v), out: raw => raw.dir === 'se' ? [['se', 'SE']] : [['sd', 'SD']],
    why: raw => [raw.dir === 'se' ? 'SE = SD / √n.' : 'SD = SE × √n.'],
  },
  {
    id: 'ci', group: 'One group', title: 'CI of a mean', to: 'mean and SD', lead: 'For the confidence interval of one group’s mean, not of a difference between groups.', eg: { n: '25', lower: '4.1', upper: '6.3' },
    boxes: () => [{ f: [['n', 'n', 'n'], ...LIMITS(), LEVEL] }], methods: () => [DIST], limits: () => [['lower', 'upper']],
    run: v => C.sdFromCI({ ...v, level: level(v) }), out: () => [['mean', 'Mean'], ['sd', 'SD']], copy: ['mean', 'sd', 'n'],
    why: () => ['The t distribution is right at every sample size, and the same as z in large samples. Choose z only if the paper says it used 1.96.'],
    notes: () => [['info', 'The mean is the middle of the interval.']],
  },
  {
    id: 'change', group: 'One group', title: 'Baseline and final values', to: 'change from baseline', lead: 'For one group measured twice, when the paper gives no SD for the change.',
    eg: { gives: 'sd', n: '24', mean_base: '62', sd_base: '9.5', mean_final: '48', sd_final: '11.2', r: '0.5' },
    boxes: raw => {
      const g = raw.gives, each = s => g === 'ci' ? LIMITS(s) : g === 'iqr' || g === 'range' ? medians(g, s) : [['mean' + s, 'Mean', 'num'], g === 'se' ? ['se' + s, 'SE', 'sd'] : ['sd' + s, 'SD', 'sd']];
      return [
        { f: [['gives', 'Each time, the paper gives', 'select', { options: [['sd', 'Mean and SD', 1], ['ci', 'Mean with its CI', 1], ['se', 'Mean and SE', 1], ['iqr', 'Median and IQR', 1], ['range', 'Median and range', 1]] }], ...(g === 'sd' ? [] : [['n', 'n', 'n']]), ...(g === 'ci' ? [LEVEL] : [])] },
        { legend: 'Baseline', f: each('_base') }, { legend: 'Final', f: each('_final') },
        { f: [['r', 'Correlation (r)', 'r', { value: '0.5', hint: 'Between the two measurements. Take it from a study in your review if one gives it; 0.5 is a common assumption.' }]] },
      ];
    },
    methods: raw => raw.gives === 'iqr' || raw.gives === 'range' ? methods(raw.gives) : raw.gives === 'ci' ? [DIST] : [],
    chains: raw => raw.gives === 'iqr' || raw.gives === 'range' ? ['_base', '_final'].map(s => MEDIAN[raw.gives].map(k => k + s)) : [],
    limits: raw => raw.gives === 'ci' ? [['lower_base', 'upper_base'], ['lower_final', 'upper_final']] : [],
    run: (v, raw) => {
      const at = s => Object.fromEntries(['q1', 'med', 'q3', 'min', 'max', 'lower', 'upper', 'mean', 'sd', 'se'].map(k => [k, v[k + s]]));
      if (raw.gives === 'iqr' || raw.gives === 'range') return C.changeFromMedians({ base: { n: v.n, ...at('_base') }, final: { n: v.n, ...at('_final') }, r: v.r, mean: raw.mean_by, sd: raw.sd_by });
      const one = s => { const x = at(s); return raw.gives === 'ci' ? C.sdFromCI({ ...x, n: v.n, level: level(v), dist: v.dist }) : raw.gives === 'se' ? { mean: x.mean, ...C.sdFromSE({ se: x.se, n: v.n }) } : x; };
      const b = one('_base'), f = one('_final'); if (b.error || f.error) return b.error ? b : f;
      const i = { mean_base: b.mean, sd_base: b.sd, mean_final: f.mean, sd_final: f.sd }; return { ...i, ...C.change({ ...i, r: v.r }) };
    },
    out: () => [['mean', 'Mean change'], ['sd', 'SD of the change']], copy: ['mean', 'sd', 'n'],
    why: raw => [...(raw.gives === 'iqr' || raw.gives === 'range' ? whyMedian(raw) : []), 'The SD of a change depends on how strongly the two measurements go together (r): the higher r is, the smaller the SD. This is the Cochrane Handbook formula.'],
    many: { notes: () => [['info', 'The change is final minus baseline.'], ['warn', 'Unless a study reported its r, that r is an assumption. State it in your methods, and repeat the analysis with a lower and a higher one.']], about: () => ['An empty r counts as 0.5, a common assumption.'] },
    notes: (r, v) => [['info', 'The change is final minus baseline.'], ['warn', 'Unless a study reported it, r = {r} is an assumption. State it in your methods and repeat the analysis with the SDs below.', { r: show(v.r) }]],
    extra: (r, v, tt) => `<table class="data cv-sens"><caption>${tt('If r were different')}</caption><thead><tr><th scope="col">r</th><th scope="col">${tt('SD of the change')}</th></tr></thead><tbody>${[0.2, 0.5, 0.8].map(x => `<tr><th scope="row">${x}</th><td data-r="${x}">${show(C.change({ ...r, r: x }).sd)}</td></tr>`).join('')}</tbody></table>`,
  },
  {
    id: 'corr', group: 'One group', title: 'Correlation from three SDs', to: 'r', lead: 'For a study that gives the SD at baseline, at the end and of the change. Use its r for the studies that leave the change SD out.', eg: { sd_base: '9.5', sd_final: '11.2', sd_change: '10.4' },
    boxes: () => [{ f: [['sd_base', 'SD at baseline', 'pos'], ['sd_final', 'Final SD', 'pos'], ['sd_change', 'SD of the change', 'sd']] }],
    run: v => C.correlation(v), out: () => [['r', 'Correlation (r)']], why: () => ['This is the Cochrane Handbook formula for a change SD, solved for r.'],
    wrong: v => C.correlation(v).error === 'impossible' ? ['sd_change', 'No correlation fits these three SDs. Check them, for example that none of them is an SE.'] : null,
  },
  {
    id: 'pct', group: 'One group', title: 'Percent change', to: 'final mean', lead: 'For a baseline mean and a percent change. Type a reduction as a negative number.', eg: { base: '50', pct: '-20', pct_lower: '-30', pct_upper: '-10' },
    boxes: () => [{ f: [['base', 'Baseline mean', 'pos'], ['pct', 'Change, %', 'num']] }, { legend: 'CI of the change (optional)', f: [['pct_lower', 'Lower limit, %', 'num'], ['pct_upper', 'Upper limit, %', 'num']] }], limits: () => [['pct_lower', 'pct_upper', 'pct']],
    many: { out: () => [['mean', 'Final mean'], ['lower', 'Lower limit'], ['upper', 'Upper limit']] },
    run: v => C.percentChange(v), out: (raw, r) => [['mean', 'Final mean'], ...(r && 'lower' in r ? [['lower', 'Lower limit'], ['upper', 'Upper limit']] : [])],
    why: () => ['Final mean = baseline × (1 + change / 100). The limits are scaled the same way.'], notes: () => [['warn', 'This is approximate, because it ignores how much baseline values vary between people.']],
  },
  {
    id: 'p_sd', group: 'Two groups', title: 'Difference and its p value', to: 'SD', lead: 'For a difference between two means with a p value from a t test.', eg: { md: '1.2', p: '0.03', n1: '20', n2: '22' },
    boxes: () => [{ f: [['md', 'Difference in means', 'num'], ['p', 'p value', 'p', { hint: 'For “p < 0.001”, type 0.001. The SD then comes out a little too large, which is the cautious side.' }], TAILS] }, { f: PEOPLE }],
    run: v => C.sdFromP({ ...v, tails: Number(v.tails) }), out: () => [['sd', 'SD in each group']], notes: () => [SAME_SD],
    why: () => ['The p value gives t, t gives the standard error of the difference, and that gives the SD. This is the Cochrane Handbook method.'],
    wrong: (v, raw) => v.md === 0 ? ['md', 'With a difference of 0, the p value says nothing about the SD.'] : v.p === 1 || (raw.tails === '1' && v.p === 0.5) ? ['p', NO_DIFF] : null,
  },
  {
    id: 'ci_sd', group: 'Two groups', title: 'CI of a difference', to: 'SD', lead: 'For the confidence interval of the difference between two means.', eg: { lower: '0.2', upper: '2.6', n1: '20', n2: '22' },
    boxes: () => [{ f: [...LIMITS(), LEVEL] }, { f: PEOPLE }], methods: () => [DIST], limits: () => [['lower', 'upper']],
    run: v => C.sdFromDiffCI({ ...v, level: level(v) }), out: () => [['sd', 'SD in each group']], notes: () => [SAME_SD],
    why: () => ['The t distribution is right at every sample size, and the same as z in large samples. Choose z only if the paper says it used 1.96.'],
  },
  {
    id: 'p_smd', group: 'Two groups', title: 'p value only', to: 'SMD', lead: 'For a t test’s p value when the paper gives no means. A p value has no direction, so you have to say which group was higher.', eg: { p: '0.03', direction: '1', n1: '20', n2: '22' },
    boxes: () => [{ f: [['p', 'p value', 'p', { hint: 'For “p < 0.001”, type 0.001. The SMD then comes out a little too small, which is the cautious side.' }], TAILS, ['direction', 'Which group was higher?', 'select', { options: [['', 'Choose…', 1], ['1', 'Group 1', 1], ['-1', 'Group 2', 1]] }]] }, { f: PEOPLE }],
    run: v => C.smdFromP({ ...v, tails: Number(v.tails), direction: v.direction === '' ? null : Number(v.direction) }), out: () => [['d', 'SMD (Cohen’s d)'], ['se', 'SE']],
    why: () => ['The p value gives t, and t with the group sizes gives d. Pool it with its SE as a generic effect.'], notes: () => [['info', 'A positive SMD means group 1 was higher.'], ['info', 'To get Hedges’ g, take this d to the “Cohen’s d” card.']],
    wrong: (v, raw) => v.p === 1 && raw.tails === '1' ? ['p', 'A p value lies between 0 and 1.'] : null,
  },
  {
    id: 'smd', group: 'Two groups', title: 'Means and SDs', to: 'SMD', lead: 'For two groups measured on a scale that differs between studies.', eg: { n1: '12', mean1: '5.2', sd1: '1.1', n2: '10', mean2: '4.1', sd2: '1.4' },
    boxes: () => [1, 2].map(g => ({ legend: 'Group {n}', n: g, f: [['n' + g, 'n', 'n'], ['mean' + g, 'Mean', 'num'], ['sd' + g, 'SD', 'sd']] })),
    methods: () => [['kind', 'Type of SMD', 'select', { options: [['g', 'Hedges’ g (default)', 1], ['d', 'Cohen’s d', 1]] }]],
    run: v => C.smd(v), out: raw => raw.kind === 'd' ? [['d', 'Cohen’s d'], ['se_d', 'SE']] : [['g', 'Hedges’ g'], ['se_g', 'SE']],
    why: raw => [raw.kind === 'd' ? 'Cohen’s d comes out a little too large in small studies. Hedges’ g corrects this, so it is the default.' : 'Hedges’ g is the default because it corrects the small-sample bias in Cohen’s d. It uses the exact correction, as R’s meta package does.'],
    notes: () => [['info', 'A positive SMD means group 1 was higher.']], wrong: v => v.sd1 === 0 && v.sd2 === 0 ? ['sd1', 'At least one SD has to be above 0.'] : null,
  },
  {
    id: 'rom', group: 'Two groups', title: 'Means and SDs, as a ratio', to: 'ratio of means', lead: 'For an outcome that is always above 0, such as weight, time or a blood level. It lets you pool studies that used different units.', eg: { n1: '12', mean1: '5.2', sd1: '1.1', n2: '10', mean2: '4.1', sd2: '1.4' },
    boxes: () => [1, 2].map(g => ({ legend: 'Group {n}', n: g, f: [['n' + g, 'n', 'n'], ['mean' + g, 'Mean', 'pos'], ['sd' + g, 'SD', 'sd']] })),
    run: v => C.ratioOfMeans(v), out: () => [['te', 'ln(RoM)', 1], ['se', 'SE'], ['rom', 'RoM']], copy: ['te', 'se'],
    why: () => ['ln(RoM) is the log of mean 1 / mean 2, as R’s meta package works it out. Its variance is SD² / (n × mean²), added up over the two groups.'],
    notes: () => [['info', 'A ratio above 1 means group 1 was higher. Pool ln(RoM) with its SE.'], ['info', 'Do not use it for change scores or for scales that can be 0 or below.']],
    wrong: v => v.sd1 === 0 && v.sd2 === 0 ? ['sd1', 'At least one SD has to be above 0.'] : null,
  },
  {
    id: 'g', group: 'Two groups', title: 'Cohen’s d', to: 'Hedges’ g', lead: 'For a paper that gives Cohen’s d, to match the Hedges’ g of your other studies.', eg: { d: '0.62', n1: '20', n2: '22' },
    boxes: () => [{ f: [['d', 'Cohen’s d', 'num'], ...PEOPLE] }], run: v => C.hedges(v), out: () => [['g', 'Hedges’ g'], ['se_g', 'SE']],
    why: () => ['Hedges’ g is d times a small-sample correction. This uses the exact correction, as R’s meta package does.'],
  },
  {
    id: 'ratio', group: 'Ratios and correlations', title: 'HR, OR or RR with its CI', to: 'log effect and SE', lead: 'For pooling ratios as a generic effect.', eg: { sm: 'HR', est: '0.72', lower: '0.55', upper: '0.94' },
    boxes: () => [{ f: [['sm', 'Ratio', 'select', { options: [['HR', 'HR'], ['OR', 'OR'], ['RR', 'RR'], ['IRR', 'IRR'], ['GMR', 'GMR']] }], ['est', 'Estimate', 'pos'], ['lower', 'Lower limit', 'pos'], ['upper', 'Upper limit', 'pos'], LEVEL] }], limits: () => [['lower', 'upper', 'est']],
    run: v => C.logRatio({ ...v, level: level(v) }), out: raw => [['te', `ln(${raw.sm})`, 1], ['se', 'SE']],
    why: () => ['SE = (ln of the upper limit − ln of the lower limit) / (2 × 1.96) for a 95% CI.'], notes: () => [['info', 'Pooled’s “Ratios from papers” data type takes the ratio and its CI directly, so you only need this for other software.']],
  },
  {
    id: 'absolute', group: 'Ratios and correlations', title: 'OR or RR with a control risk', to: 'RD and NNT', lead: 'For a Summary of findings table: what a pooled OR or RR means in people, at the control risks you choose.', eg: { sm: 'OR', est: '0.4', acr: '10 20 35', event: 'bad' },
    boxes: () => [{ f: [['sm', 'Ratio', 'select', { options: [['OR', 'OR'], ['RR', 'RR']] }], ['est', 'Estimate', 'pos'], ['event', 'The event is', 'select', { options: [['bad', 'Unwanted, such as nausea', 1], ['good', 'Wanted, such as recovery', 1]] }]] },
      { f: [['acr', 'Control risk, %', 'list', { least: 1, pct: 1, rows: 2, hint: 'One or more, with spaces between. Take them from the control groups in your review, or from a large study of people like your patients.' }]] }],
    run: (v, raw) => {
      const rows = v.acr.map(x => ({ acr: x, ...C.absoluteEffect({ sm: raw.sm, est: v.est, acr: x / 100 }) })), bad = rows.find(x => x.error); if (bad) return bad;
      return { rows: rows.map(x => ({ ...x, risk: x.acr + 100 * x.rd, rd: 100 * x.rd, nnt: x.nnt && Math.ceil(x.nnt - 1e-6), side: x.side && (raw.event === 'good') === (x.side === 'benefit') ? 'harm' : x.side && 'benefit' })) };
    },
    many: {   // one control risk in each row
      get: r => r.rows[0], wrong: v => (v.acr?.length > 1 ? ['acr', 'Type one control risk in each row.'] : null),
      out: raw => [raw.sm === 'OR' ? ['rr', 'RR', 1] : ['or', 'OR', 1], ['risk', 'Treated risk, %'], ['rd', 'RD, % points'], ['nnt', 'NNT', 1, (n, r, tt) => tt(r.side === 'benefit' ? '{n} to benefit' : '{n} to harm', { n })]],
    },
    out: () => [], text: (r, raw) => r.rows.map(x => [x.acr, x[raw.sm === 'OR' ? 'rr' : 'or'], x.risk, x.rd, x.nnt].map(y => y === null ? '' : show(y)).join('\t')).join('\n'),
    why: raw => [raw.sm === 'OR' ? 'RR = OR / (1 − CR + CR × OR), where CR is the control risk as a proportion.' : 'OR = RR × (1 − CR) / (1 − RR × CR), where CR is the control risk as a proportion.', 'The risk difference is RD = CR × (RR − 1), and NNT = 1 / RD without its sign.'],
    wrong: (v, raw) => {
      if (v.acr.some(x => !(x > 0 && x < 100))) return ['acr', 'A control risk lies between 0 and 100%.'];
      const over = raw.sm === 'RR' && v.acr.find(x => C.absoluteEffect({ sm: 'RR', est: v.est, acr: x / 100 }).error);
      return over ? ['acr', 'With an RR of {rr}, a control risk of {x}% would give a risk of 100% or more. Choose a lower one.', { rr: show(v.est), x: show(over) }] : null;
    },
    notes: (r, v) => { const low = v.acr.find(x => x < 1); return [...(low ? [['warn', 'A control risk of {x}% is under 1 in 100. If you meant the proportion {x}, type {y}.', { x: show(low), y: show(100 * low) }]] : []), ['info', 'NNT is the number of people to treat for one more person to benefit or be harmed, rounded up.']]; },
    extra: (r, v, tt, raw) => {
      const other = raw.sm === 'OR' ? 'rr' : 'or', cell = (k, j, x) => `<td data-out="${k}_${j}" dir="ltr">${Number(x.toPrecision(4))}</td>`;   // Copy gives 6 digits
      return `<table class="data cv-sens cv-abs"><thead><tr><th scope="col">${tt('Control risk, %')}</th><th scope="col">${other.toUpperCase()}</th><th scope="col">${tt('Treated risk, %')}</th><th scope="col">${tt('RD, % points')}</th><th scope="col">NNT</th></tr></thead><tbody>${
        r.rows.map((x, j) => `<tr>${cell('acr', j, x.acr)}${cell(other, j, x[other])}${cell('risk', j, x.risk)}${cell('rd', j, x.rd)}<td data-out="nnt_${j}">${x.nnt === null ? '–' : tt(x.side === 'benefit' ? '{n} to benefit' : '{n} to harm', { n: x.nnt })}</td></tr>`).join('')}</tbody></table>`;
    },
  },
  {
    id: 'fisher', group: 'Ratios and correlations', title: 'Correlation (r)', to: 'Fisher’s z', lead: 'For pooling correlations. Turn each r into Fisher’s z, pool the z values, then turn the pooled z back into r.', eg: { dir: 'z', r: '0.5', z: '0.55', n: '30' },
    boxes: raw => [{ f: [['dir', 'Convert', 'select', { options: [['z', 'r to Fisher’s z', 1], ['r', 'Fisher’s z to r', 1]] }], ...(raw.dir === 'r' ? [['z', 'Fisher’s z', 'num']] : [['r', 'Correlation (r)', 'r'], ['n', 'n', 'n']])] }],
    run: (v, raw) => raw.dir === 'r' ? C.fromFisherZ(v) : C.fisherZ(v), out: raw => raw.dir === 'r' ? [['r', 'Correlation (r)']] : [['z', 'Fisher’s z'], ['se', 'SE']],
    why: raw => raw.dir === 'r' ? ['r = tanh(z), which undoes Fisher’s z. The limits of a pooled CI are turned back the same way.'] : ['z = ½ × ln((1 + r) / (1 − r)), and SE = 1 / √(n − 3). This is what R’s meta package does.'],
    wrong: (v, raw) => raw.dir === 'r' ? null : Math.abs(v.r) === 1 ? ['r', 'A correlation of exactly 1 or −1 has no Fisher’s z.'] : v.n !== null && v.n < 4 ? ['n', 'Fisher’s z needs at least 4 people.'] : null,
  },
  {
    id: 'hr', group: 'Survival', title: 'Survival results', to: 'hazard ratio', lead: 'For time to an event, such as death or relapse, when the paper does not give a ready HR with its CI. Tick everything it gives, and Pooled compares every method that fits.',
    eg: { t_hr: '1', t_ci: '1', t_ev: '1', hr: '0.72', lower: '0.55', upper: '0.94', or: '90', oc: '122' },
    boxes: raw => [
      { legend: 'What does the paper give?', ticks: 1, f: GIVES.map(([k, label, on]) => ['t_' + k, label, 'tick', { value: on ? '1' : '' }]) },
      ...(ticked(raw, 'hr') || ticked(raw, 'ci') ? [{ legend: 'Hazard ratio', f: [...(ticked(raw, 'hr') ? [['hr', 'HR', 'pos']] : []), ...(ticked(raw, 'ci') ? [['lower', 'Lower limit', 'pos'], ['upper', 'Upper limit', 'pos'], LEVEL] : [])] }] : []),
      ...(ticked(raw, 'p') ? [{ legend: 'p value', f: [['p', 'p value', 'p', { hint: 'For “p < 0.001”, type 0.001. The result then errs on the cautious side.' }], TAILS,
        ...(ticked(raw, 'hr') ? [] : [['direction', 'Which group had the event less often?', 'select', { options: [['', 'Choose…', 1], ['-1', 'Intervention', 1], ['1', 'Control', 1]] }]])] }] : []),
      ...(ticked(raw, 'ev') ? [{ legend: 'Number of events', f: [['or', 'Intervention', 'n0'], ['oc', 'Control', 'n0'], ['events', 'Or both together', 'n1']] }] : []),
      ...(ticked(raw, 'n') ? [{ legend: 'People analysed', f: [['nr', 'Intervention', 'n1'], ['nc', 'Control', 'n1']] }] : []),
      ...(ticked(raw, 'ex') ? [{ legend: 'Expected events (log-rank test)', f: [['er', 'Intervention', 'pos'], ['ec', 'Control', 'pos']] }] : []),
      ...(ticked(raw, 'oe') ? [{ legend: 'Log-rank O − E or V', f: [['oe', 'O − E', 'num'], ['v', 'V', 'pos']] }] : []),
    ],
    limits: () => [['lower', 'upper', 'hr']],
    many: { out: () => [['hr', 'HR', 1], ['lower', '95% CI, lower'], ['upper', '95% CI, upper'], ['lnhr', 'ln(HR)', 1], ['se', 'SE'], ['method', 'Method']], get: (r, tt) => ({ ...r, method: tt(HR_WAYS[r.id][0]) }), about: () => ['Each row uses the most direct method that its numbers allow.'] },
    run: (v, raw) => {
      const r = C.hazard({ ...v, level: raw.level && ticked(raw, 'ci') ? level(v) : 0.95, tails: Number(v.tails || 2), direction: v.direction ? Number(v.direction) : null });
      return r.error ? r : { ...(r.methods.find(m => m.id === raw.use) || r.methods[0]), methods: r.methods, uneven: r.uneven };
    },
    out: () => [['hr', 'HR'], ['lower', '95% CI, lower'], ['upper', '95% CI, upper'], ['lnhr', 'ln(HR)', 1], ['se', 'SE']], copy: ['hr', 'lower', 'upper'],
    why: (raw, r) => [...(r ? HR_WAYS[r.id].slice(1) : []), 'Pooled starts with the most direct numbers: an HR with its CI, then the log-rank numbers, then the HR with events, then a p value (Tierney 2007).'],
    // What to say while there is no result: do the ticks lead anywhere at all?
    need: raw => ['ci', 'p', 'ev', 'oe'].some(k => ticked(raw, 'hr', k)) || ticked(raw, 'p', 'ev') || ticked(raw, 'ev', 'ex') || ticked(raw, 'oe') ? null
      : ticked(raw, 'hr') ? 'An HR on its own has no SE. Tick what else the paper gives: its CI, a p value or the number of events.' : 'These do not give an HR yet. Tick what else the paper gives, such as the HR, a p value or the number of events.',
    wrong: (v, raw) => {
      const n = isNum(v.or) && isNum(v.oc) ? v.or + v.oc : null, all = n ?? v.events, more = 'There are more events than people here.';
      return n !== null && isNum(v.events) && v.events !== n ? ['events', 'The events in the two groups add up to {n}.', { n }]
        : n === 0 ? ['or', 'With no events there is no HR.']
          : isNum(v.nr) && v.or > v.nr ? ['or', more] : isNum(v.nc) && v.oc > v.nc ? ['oc', more] : isNum(v.nr) && isNum(v.nc) && all > v.nr + v.nc ? ['events', more]
            : isNum(v.hr) && isNum(v.oe) && Math.sign(Math.log(v.hr)) !== Math.sign(v.oe) ? ['oe', 'O − E and the HR point in opposite directions. An HR below 1 goes with a negative O − E.']
              : v.p === 1 && raw.tails === '1' ? ['p', 'A p value lies between 0 and 1.'] : null;
    },
    notes: (r, v) => {
      const fair = r.methods.filter(m => !(m.equal && r.uneven)), spread = k => Math.max(...fair.map(m => m[k])) / Math.min(...fair.map(m => m[k]));
      const seen = v.or + v.oc, due = v.er + v.ec, out = [];
      if (r.equal && r.uneven) out.push(['warn', 'The groups were not the same size, and this method assumes they were. Choose one that uses the group sizes.']);
      if (r.equal && r.uneven === null) out.push(['info', 'This assumes the two groups were about the same size. If they were not, tick “People analysed” and type the numbers.']);
      if (fair.length > 1 && (spread('hr') > 1.1 || spread('se') > 1.25)) out.push(['warn', 'These methods do not agree closely, so check the numbers against the paper. An HR adjusted for other factors can also cause this.']);
      if (Math.abs(seen - due) > 1) out.push(['warn', 'Observed and expected events should have the same total: {a} and {b} here.', { a: show(seen), b: show(due) }]);
      return [...out, ['info', 'To pool it here, copy the HR and its limits into the “Ratios from papers” data type.'], ['info', 'For the Peto method: O − E = {oe} and V = {v}.', { oe: show(r.oe), v: show(r.v) }]];
    },
    extra: (r, v, tt) => r.methods.length < 2 ? '' : `<table class="data cv-ways"><caption>${tt('Every method that fits these numbers')}</caption><thead><tr><th scope="col">${tt('Method')}</th><th scope="col">${tt('HR (95% CI)')}</th><th scope="col">${tt('SE')}</th><th scope="col"><span class="sr">${tt('Choose')}</span></th></tr></thead><tbody>${
      r.methods.map(m => `<tr data-way="${m.id}"${m.id === r.id ? ' aria-current="true"' : ''}><th scope="row">${tt(HR_WAYS[m.id][0])}${m.equal && r.uneven !== false ? `<small>${tt('Assumes groups of the same size')}</small>` : ''}</th><td dir="ltr">${m.hr.toFixed(2)} <span>(${m.lower.toFixed(2)}–${m.upper.toFixed(2)})</span></td><td dir="ltr">${m.se.toFixed(3)}</td><td>${
        m.id === r.id ? `<b tabindex="-1">${tt('In use')}</b>` : `<button class="btn sm" type="button" data-use="${m.id}" aria-label="${tt('Use: {method}', { method: [HR_WAYS[m.id][0]] })}">${tt('Use')}</button>`}</td></tr>`).join('')}</tbody></table>`,
  },
  {
    id: 'combine', group: 'Other', title: 'Several subgroups', to: 'one group', lead: 'For an arm split into parts, such as two doses or men and women, that your review counts as one group.', eg: { gives: 'means', rows: '2', n_0: '18', mean_0: '5.1', sd_0: '1.2', n_1: '25', mean_1: '6.4', sd_1: '1.9' },
    boxes: raw => [{ f: [['gives', 'The paper gives', 'select', { options: [['means', 'Means and SDs', 1], ['events', 'Events and totals', 1]] }]] },
      ...Array.from({ length: rowsOf(raw) }, (_, j) => ({ legend: 'Group {n}', n: j + 1, row: j, f: raw.gives === 'events' ? [['events_' + j, 'Events', 'n0'], ['n_' + j, 'Total (n)', 'n1']] : [['n_' + j, 'n', 'n'], ['mean_' + j, 'Mean', 'num'], ['sd_' + j, 'SD', 'sd']] }))],
    run: (v, raw) => (raw.gives === 'events' ? C.combineEvents : C.combineGroups)(Array.from({ length: rowsOf(raw) }, (_, j) => ({ n: v['n_' + j], mean: v['mean_' + j], sd: v['sd_' + j], events: v['events_' + j] }))),
    out: raw => raw.gives === 'events' ? [['events', 'Events'], ['n', 'n']] : [['mean', 'Mean'], ['sd', 'SD'], ['n', 'n']],
    why: raw => raw.gives === 'events' ? ['Events and totals are simply added up.'] : ['This is the Cochrane Handbook formula. It gives the same mean and SD as putting everyone in one group.', 'Mean = sum of n × mean / total n. SD = √((within + between) / (total n − 1)).'],
    many: {   // a study with fewer groups than the others leaves some empty
      about: raw => (rowsOf(raw) > 2 ? ['A study with fewer groups can leave the rest empty.'] : []),
      fit: raw => {
        const parts = ['events_', 'mean_', 'sd_', 'n_'], own = raw.gives === 'events' ? ['events_', 'n_'] : ['mean_', 'sd_', 'n_'], on = Array.from({ length: rowsOf(raw) }, (_, j) => j).filter(j => own.some(p => raw[p + j]?.trim())), out = { ...raw, rows: String(Math.max(2, on.length)) };
        for (let j = 0; j < rowsOf(raw); j++) for (const p of parts) out[p + j] = j < on.length ? raw[p + on[j]] ?? '' : '';
        return { raw: out, box: k => { const [, p, j] = /^(\w+_)(\d+)$/.exec(k) || []; return p && on[j] !== undefined ? p + on[j] : k; } };
      },
    },
    wrong: (v, raw) => { const j = raw.gives === 'events' ? Array.from({ length: rowsOf(raw) }, (_, k) => k).find(k => v['n_' + k] !== null && v['events_' + k] > v['n_' + k]) : undefined; return j === undefined ? null : ['events_' + j, 'There cannot be more events than people.']; },
    notes: () => [['info', 'With several active arms and one control group, you can also keep the arms apart and split the control group: divide its n and events by the number of comparisons, and keep its mean and SD.']],
    extra: (r, v, tt, raw) => raw.gives === 'events' ? '' : `<table class="data cv-sens"><caption>${tt('Step by step')}</caption><tbody>${[['sum', 'Sum of n × mean', r.n * r.mean], ['within', 'Within: sum of (n − 1) × SD²', r.within], ['between', 'Between: sum of n × (mean − combined mean)²', r.between]].map(([k, label, x]) => `<tr><th scope="row">${tt(label)}</th><td data-out="${k}" dir="ltr">${show(x)}</td></tr>`).join('')}</tbody></table>`,
  },
  {
    id: 'list', group: 'Other', title: 'Individual values', to: 'mean and SD', lead: 'For a table that lists every person’s value.', eg: { values: '3, 5, 4, 8, 6, 5, 7' },
    boxes: () => [{ f: [['values', 'Values', 'list', { hint: 'Paste a column, or type them with spaces or commas between.' }]] }],
    run: v => C.summarise(v.values), out: () => [['mean', 'Mean'], ['sd', 'SD'], ['n', 'n']], copy: ['mean', 'sd', 'n'], why: () => ['This is the sample SD, which divides by n − 1.'],
  },
  {
    id: 'events', group: 'Other', title: 'Percentage of people', to: 'number of events', lead: 'For a paper that gives “30% of 40” instead of 12/40.', eg: { pct: '30', n: '40' },
    boxes: () => [{ f: [['pct', 'Percentage', 'pct', { hint: 'Type it as printed: 12.0 and 12 are checked differently.' }], ['n', 'Total (n)', 'n1']] }],
    run: (v, raw) => C.eventsFromPercent({ ...v, decimals: dec(raw.pct) }), out: () => [['events', 'Events']], copy: ['events', 'n'],
    why: () => ['Events = percentage × n / 100, rounded to a whole number.'],
    notes: (r, v) => r.fits ? [['info', '{k} of {n} is {p}%, which matches.', { k: r.events, n: v.n, p: show(100 * r.events / v.n) }]] : [['warn', 'No whole number of people gives this percentage: {k} of {n} is {p}%. The paper may have used a different total.', { k: r.events, n: v.n, p: show(100 * r.events / v.n) }]],
  },
  {
    id: 'diagnostic', group: 'Other', title: 'Sensitivity and specificity', to: '2×2 table', lead: 'For a diagnostic study that gives sensitivity, specificity and how many people had the condition, but not the 2×2 table.', eg: { sens: '85', spec: '90', n_dis: '100', n_nondis: '200' },
    boxes: () => [{ f: [['sens', 'Sensitivity, %', 'pct'], ['spec', 'Specificity, %', 'pct']] }, { f: [['n_dis', 'People with the condition', 'n1'], ['n_nondis', 'People without it', 'n1']] }],
    run: v => C.diagnosticTable(v), out: () => [['tp', 'TP'], ['fp', 'FP'], ['fn', 'FN'], ['tn', 'TN']],
    why: () => ['TP = sensitivity × people with the condition, and TN = specificity × people without it, rounded to whole people. FN and FP are the rest.'],
    wrong: v => { const k = ['sens', 'spec'].find(x => v[x] > 0 && v[x] <= 1); return k ? [k, 'Type a percentage: {a}, not {b}.', { a: show(100 * v[k]), b: show(v[k]) }] : null; },
    notes: r => [r.fits ? ['info', 'This table gives a sensitivity of {a}% and a specificity of {b}%.', { a: show(r.sens), b: show(r.spec) }] : ['warn', 'In whole people, sensitivity becomes {a}% and specificity {b}%. That is more than 0.5 points from the paper, so check the group sizes.', { a: show(r.sens), b: show(r.spec) }],
      ['info', 'The predictive values hold only where the condition is as common as in this study.']],
    extra: (r, v, tt) => `<table class="data cv-sens"><caption>${tt('From this table')}</caption><tbody>${[['lr_pos', 'Positive likelihood ratio', r.lr_pos], ['lr_neg', 'Negative likelihood ratio', r.lr_neg], ['ppv', 'Positive predictive value, %', r.ppv === null ? null : 100 * r.ppv], ['npv', 'Negative predictive value, %', r.npv === null ? null : 100 * r.npv]].map(([k, label, x]) => `<tr><th scope="row">${tt(label)}</th><td data-out="${k}" dir="ltr">${x === null ? '–' : show(x)}</td></tr>`).join('')}</tbody></table>`,
  },
];
const GROUPS = [...new Set(CARDS.map(c => c.group))];
const rowsOf = raw => Math.max(2, Math.min(20, parseInt(raw.rows, 10) || 2));
const allBoxes = (card, raw) => [...card.boxes(raw).flatMap(b => b.f), ...(card.methods?.(raw) || [])];
const isNum = x => typeof x === 'number' && Number.isFinite(x);

// What is wrong with the numbers so far, box by box. Checks what is filled in, so a mistake
// shows up before the rest of the card is done.
function problems(card, raw, v) {
  const out = {}, put = (k, ...msg) => { out[k] ??= msg; }, boxes = allBoxes(card, raw), name = Object.fromEntries(boxes.map(b => [b[0], b[1]]));
  for (const box of boxes) {
    const [k, , kind, o = {}] = box;
    const x = v[k]; if (kind === 'select' || kind === 'tick' || x === null) continue;
    if (kind === 'list') {
      const bad = listOf(box, raw[k]).find(([, n]) => !isNum(n));
      if (bad) put(k, bad[1] === 'ambiguous' ? AMBIGUOUS : '“{x}” is not a number.', bad[1] === 'ambiguous' ? clash(bad[0]) : { x: bad[0] });
      else if (x.length < (o.least || 2)) put(k, 'Type at least two values.');
      continue;
    }
    if (x === 'ambiguous') put(k, AMBIGUOUS, clash(raw[k]));
    else if (!isNum(x)) put(k, 'Type a number, such as 4.2.');
    else if (kind === 'n' && !(Number.isInteger(x) && x >= 2)) put(k, 'Type a whole number, 2 or more.');
    else if (kind === 'n1' && !(Number.isInteger(x) && x >= 1)) put(k, 'Type a whole number, 1 or more.');
    else if (kind === 'n0' && !(Number.isInteger(x) && x >= 0)) put(k, 'Type a whole number, 0 or more.');
    else if (kind === 'sd' && x < 0) put(k, 'This cannot be negative.');
    else if (kind === 'pos' && x <= 0) put(k, 'This has to be above 0.');
    else if (kind === 'p' && !(x > 0 && x <= 1)) put(k, 'A p value lies between 0 and 1.');
    else if (kind === 'r' && Math.abs(x) > 1) put(k, 'A correlation lies between -1 and 1.');
    else if (kind === 'pct' && !(x >= 0 && x <= 100)) put(k, 'A percentage lies between 0 and 100.');
  }
  for (const chain of card.chains?.(raw) || []) { let last = null; for (const k of chain) if (isNum(v[k])) { if (last && v[k] < v[last]) put(k, '{a} cannot be smaller than {b}.', { a: [name[k]], b: [name[last]] }); last = k; } }
  for (const [lo, hi, est] of card.limits?.(raw) || []) {
    if (!isNum(v[lo]) || !isNum(v[hi])) continue;
    if (v[lo] >= v[hi]) put(hi, 'The upper limit has to be larger than the lower limit.');
    else if (est && isNum(v[est]) && (v[est] < v[lo] || v[est] > v[hi])) put(est, 'This has to lie between the two limits.');
  }
  if (!Object.keys(out).length && !boxes.some(b => b[2] === 'list' && !v[b[0]])) { const w = card.wrong?.(v, raw); if (w) put(...w); }
  return out;
}
const AMBIGUOUS = 'Is this a decimal or a thousand? Type {a} or {b}.';
const clash = s => ({ a: String(s).trim().replace(',', '.'), b: String(s).trim().replace(',', '') });

// host: the element to fill. t: translate. copy: put text on the clipboard. runR: run R code, as engine.js results().
// store: { read, write } keeps what was typed for the next visit.
// The Learn note behind each calculator.
const NOTE = { iqr: 'medians', range: 'medians', five: 'medians', se: 'medians', ci: 'medians', change: 'baseline', corr: 'baseline', smd: 'measures', ratio: 'hazard', absolute: 'measures', hr: 'hazard', combine: 'several' };

// maxRows: how many rows the table for many studies holds.
export function initConvert({ host, t, copy, runR, store, note = () => '', save: saveFile = () => {}, maxRows }) {
  const T = (s, vars) => esc(t(s, vars && Object.fromEntries(Object.entries(vars).map(([k, x]) => [k, Array.isArray(x) ? t(x[0]) : x]))));
  const $ = s => host.querySelector(s);
  let st = {}; try { st = store.read() || {}; } catch { /* nothing saved */ }
  if (!st.v || typeof st.v !== 'object') st.v = {};
  let card = CARDS.find(c => c.id === st.card) || CARDS[0];
  const done = new Set();                    // boxes you have left at least once: only these show messages
  const box = paperBox(t); let said = '', answers = {}, reading = { state: 'empty' };   // the words from the paper, and what was answered about them
  const fromR = new Map(); let running = null, starting = true, offline = false; const failed = new Set();

  // What is typed in a card. Anything saved that no longer makes sense falls back to the default.
  const optionsOf = b => b[3].options.map(o => o[0]);
  function rawOf(c) {
    const kept = st.v[c.id] && typeof st.v[c.id] === 'object' ? st.v[c.id] : (st.v[c.id] = {});
    for (let pass = 0; pass < 2; pass++) for (const b of allBoxes(c, kept)) {   // twice: a select can change which boxes there are
      if (typeof kept[b[0]] !== 'string' || (b[2] === 'select' && !optionsOf(b).includes(kept[b[0]]))) kept[b[0]] = b[2] === 'select' ? optionsOf(b)[0] : b[3]?.value || '';
    }
    return kept;
  }
  const save = () => { st.card = card.id; try { store.write(st); } catch { /* storage unavailable */ } };
  const values = raw => Object.fromEntries(allBoxes(card, raw).map(b => { const [k, , kind] = b; return [k, kind === 'select' || kind === 'tick' ? raw[k] : kind === 'list' ? (raw[k].trim() ? listOf(b, raw[k]).map(x => x[1]) : null) : readNumber(raw[k], WHOLE.includes(kind))]; }));

  // ---- drawing
  function boxHTML([k, label, kind, o = {}], raw) {
    if (kind === 'tick') return `<label class="chk"><input type="checkbox" value="1" data-k="${k}"${raw[k] === '1' ? ' checked' : ''}> ${T(label)}</label>`;
    const id = `cv-${k}`, about = `${o.hint ? `${id}-h ` : ''}${id}-e`;
    let field;
    if (kind === 'select') {
      const opt = ([val, text, tr], i) => `<option value="${val}"${raw[k] === val ? ' selected' : ''}>${tr ? T(text) : esc(text)}${o.mark && !i ? ` (${T('default')})` : ''}</option>`;
      const plain = o.options.filter(x => !x[3]), more = o.options.filter(x => x[3]);
      field = `<select id="${id}" data-k="${k}">${plain.map(opt).join('')}${more.length ? `<optgroup label="${T(more[0][3])}">${more.map(x => opt(x, 1)).join('')}</optgroup>` : ''}</select>`;
    } else if (kind === 'list') field = `<textarea id="${id}" data-k="${k}" rows="${o.rows || 5}" dir="ltr" spellcheck="false" aria-describedby="${about}">${esc(raw[k])}</textarea>`;
    // A plain text box: phones' number pads have no minus sign, so only counts ask for one.
    else field = `<input id="${id}" data-k="${k}" type="text" dir="ltr"${WHOLE.includes(kind) ? ' inputmode="numeric"' : ['sd', 'pos', 'p', 'pct'].includes(kind) ? ' inputmode="decimal"' : ''} autocomplete="off" spellcheck="false" value="${esc(raw[k])}" aria-describedby="${about}">`;
    return `<div class="f cv-f cv-${kind}"><label for="${id}">${T(label)}</label>${field}${o.hint ? `<small class="cv-hint" id="${id}-h">${T(o.hint)}</small>` : ''}${kind === 'select' ? '' : `<small class="cv-err" id="${id}-e" data-err="${k}"></small>`}</div>`;
  }
  // ---- many rows at once: the table is in many-rows.js, and each of its rows goes through the same checks and formulas as the boxes
  if (!st.rows || typeof st.rows !== 'object') st.rows = {};
  function listOfRows() {
    const kept = st.rows[card.id], text = x => (typeof x === 'string' ? x : '');
    if (!Array.isArray(kept) || kept.some(r => typeof r?.s !== 'string' || !r.c || typeof r.c !== 'object')) st.rows[card.id] = (Array.isArray(kept) ? kept : []).map(r => ({ s: text(r?.s), c: Object.fromEntries(Object.entries(r?.c || {}).filter(([, x]) => typeof x === 'string')) }));
    return st.rows[card.id];
  }
  function workRow(cells) {
    const fit = card.many?.fit?.({ ...rawOf(card), ...cells }) || { raw: { ...rawOf(card), ...cells, use: '' }, box: k => k }, raw = fit.raw, v = values(raw), wrong = problems(card, raw, v), one = card.many?.wrong?.(v);
    if (one && !Object.keys(wrong).length) wrong[one[0]] = one.slice(1);
    const a = answer(raw, v, wrong), bad = Object.fromEntries(Object.entries(wrong).map(([k, m]) => [fit.box(k), T(...m)]));
    if (Object.keys(bad).length) return { state: 'bad', bad }; if (a.bad) return { state: 'bad', text: T(a.bad), retry: a.retry }; if (a.wait) return { state: 'wait' }; if (!a.r) return { state: 'need' };
    const r = card.many?.get?.(a.r, t) || a.r, out = Object.fromEntries(Object.entries({ ...v, ...r }).filter(([, x]) => isNum(x) || typeof x === 'string').map(([k, x]) => [k, isNum(x) ? show(x) : x]));
    return { state: 'ok', out, notes: ((card.many?.notes || card.notes)?.(a.r, v, raw) || []).map(([kind, text, vars]) => ({ kind, text: T(text, vars), minor: kind === 'info' && (!!vars || text === NO_SKEW) })) };   // minor: only worth saying when it is true of every row
  }
  const many = initMany({ t, esc, copy, save: saveFile, store: () => save(), max: maxRows, now: () => {
    const raw = rawOf(card), outs = card.many?.out?.(raw) || card.out(raw);
    return { card, raw, rows: listOfRows(), outs, copy: card.many?.out && !card.copy ? outs.map(o => o[0]) : card.copy || outs.map(o => o[0]), settings: allBoxes(card, raw).filter(b => b[2] === 'select' && isSetting(b)), need: card.need?.(raw), about: card.many?.about?.(raw) || [], work: workRow, starting };
  } });
  // The first time a table is opened, the numbers in the boxes become its first row.
  function toMany() {
    st.many = true; const raw = rawOf(card), cols = columnsOf(card, raw), l = listOfRows(), typed = cols.filter(c => raw[c.k]?.trim() && raw[c.k] !== c.def);
    if (!l.some(r => r.s || Object.values(r.c).some(Boolean)) && typed.length && typed.some(c => raw[c.k] !== card.eg[c.k])) l.splice(0, l.length, { s: '', c: Object.fromEntries(cols.filter(c => raw[c.k]).map(c => [c.k, raw[c.k]])) });
  }
  function manyExample() {
    const raw = rawOf(card); for (const k of Object.keys(raw)) if (/^t_/.test(k)) raw[k] = card.eg[k] || '';   // the choices of the example, not its numbers
    for (const b of card.boxes({ ...raw, ...card.eg }).flatMap(b => b.f)) if (b[2] === 'select' && isSetting(b)) raw[b[0]] = card.eg[b[0]] || optionsOf(b)[0];
    if (card.eg.rows) raw.rows = card.eg.rows; rawOf(card); many.example();
  }

  function drawCard() {
    const raw = rawOf(card), rows = card.id === 'combine' ? rowsOf(raw) : 0, how = card.methods?.(raw) || [];
    const boxes = !st.many ? card.boxes(raw) : card.boxes(raw).map(b => ({ ...b, f: b.f.filter(isSetting) })).filter(b => b.f.length);
    const set = b => {
      const inner = `<div class="${b.ticks ? 'cv-ticks' : 'cv-row'}">${b.f.map(x => boxHTML(x, raw)).join('')}</div>`;
      if (!b.legend) return inner;
      return `<fieldset class="cv-set"${b.row === undefined ? '' : ` data-row="${b.row}"`}><legend>${T(b.legend, b.n ? { n: b.n } : undefined)}</legend>${inner}${rows > 2 ? `<button class="btn sm quiet" type="button" data-act="remove" data-j="${b.row}" aria-label="${T('Remove group {n}', { n: b.n })}">${T('Remove')}</button>` : ''}</fieldset>`;
    };
    $('.cv-main').innerHTML = `<section class="card cv-card" data-id="${card.id}" aria-labelledby="cv-h">
      <div class="card-h"><h2 id="cv-h">${T(card.title)} <span class="cv-to"><i aria-hidden="true"></i>${T(card.to)}</span></h2><div class="tools"><button class="btn sm" type="button" data-act="example">${T('Example')}</button>${st.many ? `<button class="btn sm quiet" type="button" data-mr="undo" data-act="undo">${T('Undo')}</button>` : ''}<button class="btn sm quiet" type="button" data-act="clear">${T('Clear')}</button></div></div>
      <p class="hint">${T(card.lead)}</p>${NOTE[card.id] ? note(NOTE[card.id]) : ''}
      <div class="seg cv-mode" role="group" aria-label="${T('How many to convert')}">${[['one', 'One at a time'], ['many', 'Many at once']].map(([m, label]) => `<button type="button" data-mode="${m}" aria-pressed="${(m === 'many') === !!st.many}">${T(label)}</button>`).join('')}</div>
      ${boxes.map(set).join('')}
      ${rows ? `<div class="tools cv-groups"><button class="btn sm" type="button" data-act="add"${rows >= 20 ? ' disabled' : ''}>${T('Add a group')}</button>${st.many && rows > 2 ? `<button class="btn sm quiet" type="button" data-act="remove" data-j="${rows - 1}">${T('Remove group {n}', { n: rows })}</button>` : ''}</div>` : ''}
      ${how.length ? `<div class="cv-row cv-how">${how.map(x => boxHTML(x, raw)).join('')}</div>` : ''}
      ${st.many ? `${boxes.length || how.length ? `<p class="cv-hint">${T('These choices count for every row.')}</p>` : ''}<div class="mr"></div>` : ''}
      <details class="cv-why"${st.why ? ' open' : ''}><summary>${T(how.length ? 'Why this method?' : 'How it is worked out')}</summary><div class="cv-why-t"></div></details>
      ${st.many ? '' : '<div class="cv-out" aria-live="polite"></div>'}</section>`;
    host.querySelectorAll('button[data-card]').forEach(b => { if (b.dataset.card === card.id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    $('[data-pick]').value = card.id;
    if (st.many) { many.draw($('.mr')); many.tools(); whyText(raw); } else update();
  }
  function draw() {
    host.innerHTML = `<section class="card cv-paper"><div class="f"><label for="cv-paper">${T('What the paper says')}</label><textarea id="cv-paper" data-paper rows="1" dir="ltr" spellcheck="false" autocomplete="off" aria-describedby="cv-paper-h">${esc(said)}</textarea>
      <small class="cv-hint" id="cv-paper-h">${T('Type or paste a result, such as 4 (2–6) or HR 0.72 (95% CI 0.55–0.94). Pooled finds the right calculator and fills it in. Or choose one yourself below.')}</small></div><div class="pb" aria-live="polite"></div></section>
      <div class="cv">
      <nav class="cv-menu" aria-label="${T('Conversions')}">${GROUPS.map(g => `<p class="tg-h">${T(g)}</p>${CARDS.filter(c => c.group === g).map(c => `<button type="button" data-card="${c.id}"><span>${T(c.title)}</span><small>${T(c.to)}</small></button>`).join('')}`).join('')}</nav>
      <div class="f cv-pick"><label for="cv-pick">${T('What does the paper give?')}</label><select id="cv-pick" data-pick>${GROUPS.map(g => `<optgroup label="${T(g)}">${CARDS.filter(c => c.group === g).map(c => `<option value="${c.id}">${T(c.title)}</option>`).join('')}</optgroup>`).join('')}</select></div>
      <div class="cv-main"></div></div>`;
    drawCard(); readSaid();
  }
  // What the words from the paper say, or the question they leave open.
  function readSaid() {
    const r = reading = readPaper(said, { answers }), k = r.state === 'ok' ? toCard(r) : null, el = $('.pb');
    const same = r.type === 'meansd' ? 'This is already a mean and SD, so there is nothing to convert.' : r.type === 'event' ? 'This is already events and a total, so there is nothing to convert.' : 'This is a number of events. All it still needs is the group’s total.';
    el.innerHTML = r.state === 'empty' ? '' : r.state === 'ask' ? box.ask(r) + box.again(answers) : r.state === 'no' ? box.no(r.code, r.vars) + box.again(answers)
      : `${box.numbers(r.v, r.v.sm)}${k ? '' : `<p class="cv-note">${T(same)}</p>`}<div class="tools">${k ? `<button class="btn primary sm" type="button" data-act="paper-fill">${T('Fill in the calculator')}</button>` : ''}${box.again(answers)}</div>`;
  }
  function fillCard() {
    const k = toCard(reading); if (!k) return;
    st.many = false; card = CARDS.find(c => c.id === k.id); reset({ ...k.raw }); rawOf(card); markAll(); save(); drawCard();
    const empty = [...host.querySelectorAll('.cv-card input[data-k]')].find(e => !e.value); (empty || $('[data-act="copy"]') || $('.cv-card input'))?.focus({ preventScroll: true });
    $('.cv-main').scrollIntoView({ block: 'nearest' });
  }

  // The answer for what is typed now: { r } or { wait } or { bad: message } or nothing yet.
  function answer(raw, v, wrong) {
    if (Object.keys(wrong).length || allBoxes(card, raw).some(b => b[2] === 'list' && v[b[0]] === null)) return {};
    const r = card.run(v, raw);
    if (r.error) return r.error === 'missing' ? {} : { bad: 'These numbers do not fit together. Check them against the paper.' };
    if (!card.r || !R_METHODS.includes(raw.mean_by)) return { r };
    const code = C.rMedianCode(v, raw.mean_by);
    if (code.error) return { bad: code.error === 'positive' ? 'This method needs every number to be above 0. Choose another one.' : 'These numbers do not fit together. Check them against the paper.' };
    if (fromR.has(code)) return { r: { ...r, ...fromR.get(code) } };
    if (failed.has(code) || offline) return { bad: 'R could not work this out. Check your connection and try again, or choose another method.', retry: true };
    if (!running) {                          // one at a time; the newest numbers go next
      running = code;
      Promise.resolve().then(() => runR(code)).then(x => { if (x?.ok && isNum(x.value?.mean) && isNum(x.value?.sd)) { fromR.set(code, { mean: x.value.mean, sd: x.value.sd }); starting = false; } else failed.add(code); }, () => { failed.add(code); offline = !!st.many; })   // R did not start: do not ask again for every row
        .then(() => { running = null; update(); });
    }
    return { wait: true };
  }
  const whyText = (raw, r) => { $('.cv-why-t').innerHTML = card.why(raw, r).map(x => `<p>${T(x)}</p>`).join(''); };
  function update() {
    if (st.many) return many.update();
    const raw = rawOf(card), v = values(raw), wrong = problems(card, raw, v), a = answer(raw, v, wrong);
    for (const el of host.querySelectorAll('[data-err]')) {
      const k = el.dataset.err, msg = wrong[k] && done.has(k) ? T(...wrong[k]) : '', box = $(`[data-k="${k}"]`);
      if (el.innerHTML !== msg) el.innerHTML = msg;
      if (msg) box.setAttribute('aria-invalid', 'true'); else box.removeAttribute('aria-invalid');
    }
    whyText(raw, a.r);
    const cells = card.out(raw, a.r).map(([k, label, plain]) => `<div><dt>${plain ? `<bdi dir="ltr">${esc(label)}</bdi>` : T(label)}</dt><dd data-out="${k}" dir="ltr">${a.r ? show(a.r[k]) : ''}</dd></div>`).join('');
    const say = a.wait ? `<p class="cv-wait">${T(starting ? 'Working in R… The first time takes up to a minute.' : 'Working in R…')}</p>` : a.bad ? `<p class="cv-note warn">${T(a.bad)}</p>${a.retry ? `<button class="btn sm" type="button" data-act="retry">${T('Try again')}</button>` : ''}` : a.r ? '' : `<p class="cv-wait">${T(card.need?.(raw) || 'The result appears here once the boxes are filled in.')}</p>`;
    const notes = () => (card.notes?.(a.r, v, raw) || []).map(([kind, text, vars]) => `<p class="cv-note ${kind}">${T(text, vars)}</p>`).join(''), more = () => card.extra?.(a.r, v, T, raw) || '';   // a card whose answer is a table shows it first
    const html = `<div class="cv-res${a.r ? '' : ' cv-none'}">${cells ? `<dl>${cells}</dl>` : ''}${a.r ? `<button class="btn sm" type="button" data-act="copy">${T('Copy')}</button>` : ''}</div>${say}${a.r ? (card.text ? more() + notes() : notes() + more()) : ''}`;
    if ($('.cv-out').innerHTML !== html) $('.cv-out').innerHTML = html;
    latest = a.r && card.text ? card.text(a.r, raw) : a.r ? (card.copy || card.out(raw, a.r).map(o => o[0])).map(k => a.r[k] ?? v[k]).filter(isNum).map(show).join('\t') : '';
  }
  let latest = '';                           // what Copy copies: the numbers with tabs between, to paste into a table

  // ---- events
  const markAll = () => allBoxes(card, rawOf(card)).forEach(b => done.add(b[0]));
  const go = id => {
    card = CARDS.find(c => c.id === id) || card; many.quiet(); done.clear(); markAll(); save(); drawCard();
    if ($('.cv-card').getBoundingClientRect().top < 70) $('.cv-main').scrollIntoView();   // 70: under the site's header
  };
  const redraw = focus => { save(); drawCard(); $(focus)?.focus(); };
  const reset = raw => { st.v[card.id] = raw; done.clear(); };
  host.oninput = e => {
    if ('paper' in e.target.dataset) { said = e.target.value; answers = {}; return readSaid(); }
    const k = e.target.dataset.k; if (!k || e.target.tagName === 'SELECT' || e.target.type === 'checkbox') return;
    rawOf(card)[k] = e.target.value; done.delete(k); save(); update();
  };
  host.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && 'paper' in e.target.dataset) { e.preventDefault(); fillCard(); } };
  host.onchange = e => {
    if (e.target.matches('[data-pick]')) return go(e.target.value);
    const k = e.target.dataset.k; if (!k) return;
    const raw = rawOf(card); raw[k] = e.target.type === 'checkbox' && !e.target.checked ? '' : e.target.value; done.add(k);
    if (e.target.type === 'checkbox') return redraw(`[data-k="${k}"]`);
    if (e.target.tagName !== 'SELECT') { save(); return update(); }
    if (k === 'mean_by' || k === 'sd_by') {  // the R methods give both numbers, so the two menus move together
      const other = k === 'mean_by' ? 'sd_by' : 'mean_by';
      if (R_METHODS.includes(raw[k])) raw[other] = raw[k]; else if (R_METHODS.includes(raw[other])) raw[other] = BY[card.r][other === 'mean_by' ? 'mean' : 'sd'][0];
    }
    failed.clear(); offline = false; redraw(`[data-k="${k}"]`);
  };
  host.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.card) return go(b.dataset.card);
    if (b.dataset.ask || b.dataset.act === 'paper-again') {
      if (b.dataset.ask) answers[b.dataset.ask] = b.dataset.val; else answers = {};
      readSaid(); return ($('.pb [data-ask], .pb .primary') || $('[data-paper]')).focus();
    }
    if (b.dataset.act === 'paper-fill') return fillCard();
    if (b.dataset.mode) { if ((b.dataset.mode === 'many') === !!st.many) return; if (b.dataset.mode === 'many') toMany(); else st.many = false; many.quiet(); markAll(); return redraw(`[data-mode="${b.dataset.mode}"]`); }
    const raw = rawOf(card), n = rowsOf(raw), act = b.dataset.act;
    if (st.many && ['example', 'clear', 'undo'].includes(act)) { if (act === 'undo') return many.back(); if (act === 'example') manyExample(); else many.clear(); return redraw(`[data-act="${act}"]`); }
    if (act === 'example') { reset({ ...card.eg }); rawOf(card); markAll(); redraw('[data-act="example"]'); }
    if (act === 'clear') { reset({}); redraw('[data-act="clear"]'); }
    if (act === 'add') { raw.rows = String(Math.min(20, n + 1)); redraw(`[data-k="n_${n}"]`); }
    if (act === 'remove') {
      for (let j = +b.dataset.j; j < n; j++) for (const k of ['n_', 'mean_', 'sd_', 'events_']) if (j < n - 1) raw[k + j] = raw[k + (j + 1)]; else delete raw[k + j];
      raw.rows = String(n - 1); redraw('[data-act="add"]');
    }
    if (act === 'copy' && latest) copy(latest);
    if (b.dataset.use) { raw.use = b.dataset.use; save(); update(); $('.cv-ways [aria-current] b')?.focus(); }
    if (act === 'retry') { failed.clear(); offline = false; update(); }
  };
  host.addEventListener('toggle', e => { if (e.target.matches('.cv-why') && !!st.why !== e.target.open) { st.why = e.target.open; save(); } }, true);
  markAll(); draw();
  // Open a calculator from its address. With eg, an empty one is filled with its example.
  const openCard = (id, eg) => {
    if (!CARDS.some(c => c.id === id)) return;
    if (eg) st.many = false;
    go(id);
    const raw = rawOf(card);
    if (eg && allBoxes(card, raw).every(b => ['select', 'tick'].includes(b[2]) || raw[b[0]] === (b[3]?.value || ''))) { reset({ ...card.eg }); rawOf(card); markAll(); save(); drawCard(); }
  };
  return { redraw: draw, open: openCard };
}
