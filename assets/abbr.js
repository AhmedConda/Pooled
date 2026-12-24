// Abbreviations on the Convert page: their full names appear when the mouse points at them, on a tap, or when the Tab key
// reaches the box they belong to. A translation gives its own language's abbreviation too: 'SD = standard deviation' is
// 'SS = standart sapma' in Turkish.
const FULL = [
  'SD = standard deviation', 'SE = standard error', 'SEM = standard error of the mean', 'CI = confidence interval', 'IQR = interquartile range',
  'Q1 = first quartile', 'Q3 = third quartile', 'n = number of people', 'r = correlation coefficient', 'p = probability of a result at least this extreme if there were no real effect',
  'HR = hazard ratio', 'OR = odds ratio', 'RR = risk ratio', 'IRR = incidence rate ratio', 'GMR = geometric mean ratio', 'RoM = ratio of means',
  'SMD = standardised mean difference', 'RD = risk difference', 'NNT = number needed to treat', 'CR = control risk', 'ln = natural logarithm',
  'O − E = observed minus expected events', 'V = variance of O − E', 'TP = true positives', 'FP = false positives', 'FN = false negatives', 'TN = true negatives',
  'CSV = comma-separated values, a table that Excel opens',
];
// Arabic joins “and” to the word after it (وHR), so only Latin letters and digits around an abbreviation make it part of a longer word.
const finder = names => new RegExp(`(?<![\\p{Script=Latin}\\d])(?:${[...names.keys()].join('|')})s?(?![\\p{Script=Latin}\\d])`, 'gu');

export function abbreviations(t) {
  const names = () => new Map(FULL.map(s => { const x = t(s), i = x.indexOf(' = '); return [x.slice(0, i), x.slice(i + 3)]; }));
  return {
    // Marks the abbreviations in HTML: only in its text, not in tags or menus.
    mark(html) { const find = finder(names()).source; return html.replace(new RegExp(`<select[\\s\\S]*?</select>|<[^>]*>|${find}`, 'gu'), m => (m[0] === '<' ? m : `<abbr>${m}</abbr>`)); },
    // The abbreviations in a text, each once: [['CI', 'confidence interval']]
    list(text) { const all = names(), found = new Set((text.match(finder(all)) || []).map(m => (all.has(m) ? m : m.slice(0, -1)))); return [...found].map(k => [k, all.get(k)]); },
  };
}

// One tip for the whole site. at: the element it is about.
let tip = null, at = null, byTab = false, touch = false;
const hide = () => { if (at) { at = null; tip.classList.remove('on'); tip.replaceChildren(); } };
function place() {
  if (!at) return; if (!at.isConnected) return hide();
  const a = at.getBoundingClientRect(), b = tip.getBoundingClientRect(), above = a.top - b.height - 8;
  tip.style.left = `${Math.max(8, Math.min(a.left + a.width / 2 - b.width / 2, document.documentElement.clientWidth - b.width - 8))}px`;
  tip.style.top = `${above < 8 ? a.bottom + 8 : above}px`;
}
function show(el, list) {
  if (!list.length) return hide();
  tip.replaceChildren(...list.map(([k, name]) => { const p = document.createElement('p'), b = document.createElement('b'), s = document.createElement('bdi'); b.dir = 'ltr'; b.textContent = k; s.textContent = name; p.append(b, ' = ', s); return p; }));
  at = el; tip.classList.add('on'); place();
}
function start() {
  tip = document.body.appendChild(document.createElement('div')); tip.className = 'abbr-tip'; tip.setAttribute('role', 'status'); tip.setAttribute('data-no-i18n', '');
  addEventListener('scroll', place, { capture: true, passive: true }); addEventListener('resize', place);
  addEventListener('keydown', e => { byTab = e.key === 'Tab'; if (e.key === 'Escape') hide(); }, true);
  addEventListener('pointerdown', e => { byTab = false; touch = e.pointerType === 'touch'; hide(); }, true);
}
// host: the part of the page whose abbreviations show their names. list: from abbreviations().
export function abbrTips(host, list) {
  if (!tip) start();
  const chosen = el => (el.tagName === 'SELECT' ? el.selectedOptions[0]?.textContent || '' : '');
  host.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const el = e.target.closest('abbr, select'); if (el) show(el, list(chosen(el) || el.textContent)); else hide(); });
  host.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hide(); });
  host.addEventListener('click', e => {
    const el = touch && e.target.closest('abbr'); if (!el || el.closest('button, a, summary')) return;
    if (el.closest('label:not(.chk)')) e.preventDefault();   // or the box below takes the focus, and the phone's keyboard covers the name
    show(el, list(el.textContent));
  });
  host.addEventListener('focusin', e => {
    if (!byTab) return; const el = e.target, label = el.labels?.[0];
    show(label?.querySelector('abbr') || el, list(`${label?.textContent || el.getAttribute('aria-label') || (el.tagName === 'SELECT' ? '' : el.textContent)} ${chosen(el)}`));
  });
  host.addEventListener('focusout', () => { if (byTab) hide(); });
  host.addEventListener('input', e => { if (e.target.type !== 'checkbox') hide(); });
}
