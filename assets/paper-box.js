// Shows what assets/paper.js made of the words from a paper: the numbers it read, the question it has,
// or why it cannot use them. Used by the Convert page's calculator and by the extraction table.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LABEL = {
  mean: 'Mean', sd: 'SD', se: 'SE', med: 'Median', min: 'Minimum', q1: 'Q1', q3: 'Q3', max: 'Maximum', lower: 'Lower limit', upper: 'Upper limit', level: 'CI level',
  event: 'Events', events: 'Events', pct: 'Percentage', md: 'Difference in means', p: 'p value', n: 'n',
};
const ORDER = ['est', 'mean', 'med', 'md', 'sd', 'se', 'min', 'q1', 'q3', 'max', 'lower', 'upper', 'level', 'event', 'events', 'pct', 'n', 'p'];
const ASK = {
  iv: ['What is {a} to {b}?', { iqr: 'IQR (first and third quartiles)', range: 'Range', ci: '95% CI', other: 'Something else' }, 1],
  pm: ['What is ± {x}?', { sd: 'SD', se: 'SE', ci: 'Half of a 95% CI', other: 'Something else' }, 1],
  par: ['What is the {x} in brackets?', { sd: 'SD', se: 'SE', pct: 'A percentage', other: 'Something else' }, 1],
  ci_of: ['What is this CI for?', { mean: 'One group’s mean', diff: 'A difference between two groups' }],
  n_is: ['What is n = {n}?', { events: 'People with the event', total: 'Everyone in the group' }],
  comma: ['Is {x} a decimal or a thousand?', { decimal: v => v.a, thousand: v => v.b }],
  count: ['What is {x}?', { people: 'A number of people', other: 'Something else' }],
  pair: ['Is {x} one number or two?', { decimal: v => v.a, two: v => v.b }],
  which: ['There is more than one result here. Which one do you want?'],
};
const NO = {
  none: 'No result found here. Paste the numbers with the words around them, such as “median 4 (IQR 2–6)”.',
  lost: 'A sign was lost when this was copied. Put it back, such as ± or –.',
  extra: 'Some numbers here have no clear place. Paste one result only, such as 5.2 ± 1.1.',
  ratio_ci: 'A ratio needs its CI as well, such as HR 0.72 (95% CI 0.55–0.94).',
  order: 'These numbers are in an impossible order. Check them against the paper.',
  level: 'Pooled can convert 90%, 95% and 99% CIs, not {x}%.',
  smd: 'This is an SMD, so there is nothing to convert. Pool it with its SE as a generic effect.',
  geometric: 'This is a geometric mean, so its CI and SD belong on a log scale. Pooled cannot turn it into an ordinary mean and SD.',
  rd: 'This is a difference in risks or percentages between two groups, so it has no SD. Type the events and people of each group instead, or pool it with its CI in the “Ratios from papers” data type.',
  median_diff: 'This is a difference between medians. No method here turns it into means and SDs.',
  median_ci: 'This is the CI of a median. No method here turns it into a mean and SD, so look for the IQR or range.',
  mean_iv: 'This is a mean with an IQR or range. The methods here need the median, so check which one the paper gives.',
  width: 'This gives only the width of the IQR or range. Pooled needs both ends, such as 2 to 6.',
  centre: 'The median is missing. Add it, such as “median 4 (IQR 2–6)”.',
  spread: 'Only {x} was found. Add what the paper gives with it, such as an SD, an IQR or a percentage.',
  other: 'Pooled cannot use a result without its SD, SE, IQR, range or CI. Look for one of them elsewhere in the paper.',
  cut: 'A part of this result is missing here, so it cannot be read safely.',
  frac: '{k} of {n} is not possible: there cannot be more events than people.',
  pct_change: 'A negative percentage is a change, not a share of people. Use the “Percent change” card.',
  pct_high: 'A percentage of people cannot be above 100%.',
  is_event: 'This is a number of events, but this outcome needs a mean and SD.',
  is_mean: 'This is a mean or median, but this outcome needs a number of events.',
  is_ratio: 'This outcome needs a ratio with its CI, such as HR 0.72 (95% CI 0.55–0.94).',
  other_ratio: 'The paper gives the {a}, but this outcome holds the {b}. They are different measures, so keep them in separate outcomes.',
  effect_ratio: 'This compares two groups, so it does not belong to one arm. To keep it, add an outcome that holds the {sm} with its 95% CI.',
  effect: 'This compares two groups, so it does not belong to one arm. Use the Calculator for it.',
};
const NOTES = {
  n_differs: 'The paper says n = {a}, but the table has {b}. The paper’s number will be used.',
  sd_zero: 'An SD of 0 cannot be used in a meta-analysis. Check these numbers against the paper.',
  skewed: 'These numbers look skewed (Shi 2023 test), so a mean and SD describe them poorly. The Calculator has methods for skewed data.',
  pct_off: '{k} of {n} is {p}%, not {q}%. Check the numbers against the paper.',
};

export function paperBox(t) {
  const T = (s, v) => esc(t(s, v));
  const box = {
    // The numbers, each under its name.
    numbers: (v, sm) => `<dl class="pb-n">${ORDER.filter(k => v[k] !== undefined && v[k] !== null).map(k => `<div><dt>${k === 'est' ? esc(sm) : T(LABEL[k])}</dt><dd><bdi dir="ltr">${k === 'p' && v.p_op !== '=' && v.p_op ? `${esc(v.p_op)} ` : ''}${esc(v[k])}${k === 'pct' || k === 'level' ? '%' : ''}</bdi></dd></div>`).join('')}</dl>`,
    list: (v, sm) => ORDER.filter(k => v[k]).map(k => `${k === 'est' ? sm : t(LABEL[k])} ${v[k]}`).join(', '),
    why: (code, vars) => t(NO[code], vars),
    no: (code, vars) => `<p class="cv-note warn">${T(NO[code], vars)}</p>`,
    notes: l => l.map(([code, vars]) => `<p class="cv-note warn">${T(NOTES[code], vars)}</p>`).join(''),
    ask(r) {
      const [text, names, hint] = ASK[r.id], name = (o, i) => !names ? `<bdi dir="ltr">${esc(o)}</bdi>` : typeof names[o] === 'function' ? `<bdi dir="ltr">${esc(names[o](r.vars))}</bdi>` : T(names[o]);
      return `<div class="pb-ask" role="group" aria-labelledby="pb-q"><p id="pb-q">${T(text, r.vars)}</p><div class="tools">${r.options.map((o, i) => `<button class="btn sm" type="button" data-ask="${r.id}" data-val="${names ? o : i}">${name(o, i)}</button>`).join('')}</div>${hint ? `<small class="cv-hint">${T('The notes under the table or the methods section usually say.')}</small>` : ''}</div>`;
    },
    again: answers => (Object.keys(answers).length ? `<button class="btn sm quiet" type="button" data-act="paper-again">${T('Change my answer')}</button>` : ''),
  };
  return box;
}
