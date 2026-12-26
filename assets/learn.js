import { drawPictures } from './learn-pictures.js';

// Pooled: the Learn page's contents. A numbered eyebrow and a "Next" link on each note, its pictures,
// sources and Try it button, and a side index (a pill on narrow screens) that follows your reading.

// "Try it": the example each note opens. [data type, results tab, analysis under More], ['convert', calculator] or ['page', address, name of the page].
export const TRY = {
  reading: ['binary', 'forest'], models: ['binary', 'summary'], het: ['binary', 'summary'], pi: ['binary', 'forest'], tau: ['binary', 'summary'],
  measures: ['continuous', 'summary'], funnel: ['mean', 'funnel'], loo: ['binary', 'loo'],
  correlations: ['cor', 'forest'], rates: ['inc', 'forest'], baujat: ['continuous', 'more', 'bau'], galbraith: ['continuous', 'more', 'gal'], labbe: ['binary', 'more', 'lab'],
  subgroups: ['binary', 'more', 'sub'], metareg: ['mean', 'more', 'reg'], trimfill: ['mean', 'more', 'tf'], cumulative: ['binary', 'more', 'cum'], tsa: ['binary', 'more', 'tsa'],
  nma: ['netbin', 'netgraph'],
  medians: ['convert', 'iqr'], baseline: ['convert', 'change'], hazard: ['convert', 'hr'], several: ['convert', 'combine'],
  'from-paper': ['page', 'data', 'My Data'], 'from-graph': ['page', 'graph', 'Graph Reader'], 'many-studies': ['convert', 'iqr'], 'survival-at': ['page', 'graph', 'Graph Reader'], 'two-people': ['page', 'compare', 'Extraction Comparison'], 'figure-data': ['binary', 'forest'],
  'risk-numbers': ['page', 'graph', 'Graph Reader'], 'in-articles': ['page', 'compare', 'Extraction Comparison'], wording: ['binary', 'summary'],
};
// The tour (tours.js) that shows the tool a note is about.
const TOUR = { reading: 'forest', models: 'model', funnel: 'funnel', loo: 'loo', correlations: 'cor', rates: 'inc', baujat: 'bau', galbraith: 'gal', labbe: 'lab', subgroups: 'sub', metareg: 'reg', trimfill: 'tf', cumulative: 'cum', tsa: 'tsa', nma: 'network', medians: 'calculator', hazard: 'curves',
  'from-paper': 'extract', 'from-graph': 'graph', 'many-studies': 'calculator', 'survival-at': 'curves', 'two-people': 'compare', 'figure-data': 'figure', 'risk-numbers': 'curves' };
// Sources: a chapter and section of the Cochrane Handbook, or a paper or package with its address.
const HB = 'https://www.cochrane.org/authors/handbooks-and-manuals/handbook/current/chapter-';
const SOURCES = {
  reading: [['10', '10.2.1']], models: [['10', '10.10.4']], het: [['10', '10.10.2']], pi: [['10', '10.10.4.3']], tau: [['10', '10.10.4.4']],
  measures: [['10', '10.4.3'], ['10', '10.5.1'], ['Schwarzer 2019', 'https://doi.org/10.1002/jrsm.1348']],
  zero: [['10', '10.4.4']], funnel: [['13', '13.3.4']], loo: [['10', '10.14']], subgroups: [['10', '10.11.3']], metareg: [['10', '10.11.4']],
  correlations: [['Quintana 2015', 'https://doi.org/10.3389/fpsyg.2015.01549']], rates: [['06', '6.7.1'], ['10', '10.8'], ['Rose 2025', 'https://doi.org/10.1002/cesm.70022']],
  baujat: [['Baujat 2002', 'https://doi.org/10.1002/sim.1221'], ['10', '10.10.3']], galbraith: [['Galbraith 1988', 'https://doi.org/10.1002/sim.4780070807']],
  labbe: [['L’Abbé 1987', 'https://doi.org/10.7326/0003-4819-107-2-224'], ['Sharp 1996', 'https://doi.org/10.1136/bmj.313.7059.735']],
  trimfill: [['Duval, Tweedie 2000', 'https://doi.org/10.1111/j.0006-341X.2000.00455.x']],
  cumulative: [['Lau 1992', 'https://doi.org/10.1056/NEJM199207233270406'], ['10', '10.15.1']],
  tsa: [['10', '10.15.3'], ['Wetterslev 2017', 'https://doi.org/10.1186/s12874-017-0315-7']],
  nma: [['11', '11.2.2'], ['11', '11.4.4']],
  medians: [['06', '6.5.2']], baseline: [['06', '6.5.2.8'], ['10', '10.5.2']], hazard: [['06', '6.8.2'], ['Tierney 2025', 'https://doi.org/10.1186/s13643-025-02752-z']], several: [['06', '6.2.4'], ['23', '23.3.4']],
  'from-paper': [['05', '5.5.4']], 'from-graph': [['05', '5.5.8'], ['06', '6.5.2.2']], 'many-studies': [['06', '6.5.2'], ['10', '10.14']],
  'survival-at': [['06', '6.8.1'], ['Morris 2019', 'https://doi.org/10.1136/bmjopen-2019-030215']], 'two-people': [['05', '5.5.2'], ['05', '5.5.5'], ['PRISMA 2020', 'https://doi.org/10.1136/bmj.n71']],
  'figure-data': [['PRISMA 2020', 'https://doi.org/10.1136/bmj.n71']], wording: [['15', '15.3.2'], ['15', '15.6.4']],
  'risk-numbers': [['Guyot 2012', 'https://doi.org/10.1186/1471-2288-12-9']], 'in-articles': [['05', '5.4.3'], ['Mathes 2017', 'https://doi.org/10.1186/s12874-017-0431-4']],
};

export function initLearn({ $, t, esc, hero }) {
  const toc = $('learn-toc'), rail = $('learn-rail'), pill = $('learn-pill');
  if (!toc || !rail) return { relabel() {}, name: () => '' };
  const links = [...toc.querySelectorAll('a[data-to]')];
  const ids = links.map(a => a.dataset.to);
  const arts = ids.map(id => $(id)).filter(Boolean);
  const view = toc.closest('.view'), foot = document.querySelector('.foot');

  const name = id => links[ids.indexOf(id)]?.querySelector('.tt').textContent || '';
  const linkText = id => t('Learn: {note}', { note: name(id) });
  // The part of a note drawn here rather than written in the page: made once, filled in again for each language.
  function part(art, tag, cls, before) {
    let el = art.querySelector(`:scope > .${cls}`);
    if (!el) { el = document.createElement(tag); el.className = cls; el.setAttribute('data-no-i18n', ''); before ? before.before(el) : art.append(el); }
    return el;
  }
  // One picture, or two side by side with a title each. Its numbered lines and the small print are ordinary text.
  function picture(id, { title, svg, two, lines, foot }) {
    const art = $(id); if (!art) return;
    const el = part(art, 'figure', 'lf', art.querySelector(':scope > p:not(.eyebrow)'));
    el.setAttribute('aria-label', title ? t(title) : name(id));
    el.innerHTML = `<div class="lf-d" dir="ltr">${two ? two.map(([x, d]) => `<div><p dir="auto">${esc(t(x))}</p>${d}</div>`).join('') : svg}</div><div class="lf-t"><ol>${lines.map(x => `<li>${esc(t(x))}</li>`).join('')}</ol><p>${esc(t(foot))}</p></div>`;
  }
  function extras(art) {
    const id = art.id, src = SOURCES[id] || [];
    if (TRY[id]) part(art, 'p', 'try').innerHTML = `${TRY[id][0] === 'page' ? `<a class="btn" href="#${TRY[id][1]}">${esc(t('Open {page}', { page: t(TRY[id][2]) }))}</a>` : `<button class="btn" type="button" data-try="${id}">${esc(t(TRY[id][0] === 'convert' ? 'Try it in the calculator' : 'Try it with published data'))}</button>`}${TOUR[id] ? ` <button class="linkish" type="button" data-tour="${TOUR[id]}">${esc(t('Take the tour'))}</button>` : ''}`;
    if (src.length) part(art, 'p', 'src').innerHTML = `<b>${esc(t('Sources'))}</b> ${src.map(([a, b]) => b.startsWith('http') ? `<a href="${b}" target="_blank" rel="noopener"><bdi>${esc(a)}</bdi></a>` : `<a href="${HB}${a}" target="_blank" rel="noopener">${esc(t('Cochrane Handbook, {x}', { x: b }))}</a>`).join(' ')}`;
  }

  // Text that depends on the language: run once now and again after every language change.
  function relabel() {
    links.forEach((a, i) => {
      const art = arts[i]; if (!art) return;
      const group = a.closest('.tg').querySelector('.tg-h').textContent;
      let eb = art.querySelector(':scope > .eyebrow');
      if (!eb) { eb = document.createElement('p'); eb.className = 'eyebrow'; eb.setAttribute('data-no-i18n', ''); art.prepend(eb); }
      eb.innerHTML = `<span class="tn">${a.querySelector('.tn').textContent}</span><span>${esc(group)}</span>`;
      extras(art);
      let nx = art.querySelector(':scope > .next');
      if (!nx) { nx = document.createElement('a'); nx.className = 'next'; nx.setAttribute('data-no-i18n', ''); art.append(nx); }
      const next = links[i + 1];
      nx.dataset.to = next ? next.dataset.to : 'learn-toc'; nx.href = next ? `#learn/${next.dataset.to}` : '#learn';
      nx.innerHTML = next
        ? `<span class="nx-k">${esc(t('Next'))}</span><span class="nx-t"><span class="tn">${next.querySelector('.tn').textContent}</span> ${esc(next.querySelector('.tt').textContent)}</span>`
        : `<span class="nx-t">${esc(t('Back to the contents'))}</span>`;
    });
    for (const [id, p] of Object.entries(drawPictures(hero, x => esc(t(x))))) picture(id, p);
    document.querySelectorAll('a[data-note]').forEach(a => { a.textContent = linkText(a.dataset.note); });
  }

  // Which note you are reading: the last one whose top has passed a line a third of the way down.
  let ticking = false;
  function spy() {
    ticking = false;
    if (!view || view.hidden) return;
    const line = innerHeight * 0.33;
    let cur = -1;
    arts.forEach((art, i) => { if (art.getBoundingClientRect().top <= line) cur = i; });
    const tocBottom = toc.getBoundingClientRect().bottom;
    const past = tocBottom < 0;
    rail.classList.toggle('on', past);
    // The side index is fixed to the window, so it ends where the footer begins.
    if (foot) rail.style.setProperty('--end', `${Math.round(foot.getBoundingClientRect().top)}px`);
    pill?.classList.toggle('on', past);
    rail.querySelectorAll('a').forEach((a, i) => { if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    if (pill && cur >= 0) $('learn-pill-n').textContent = links[cur].querySelector('.tn').textContent;
    // Progress through the notes, for the line beside the side index.
    const first = arts[0].getBoundingClientRect().top + scrollY, last = arts[arts.length - 1];
    const end = last.getBoundingClientRect().bottom + scrollY - innerHeight;
    const p = Math.min(1, Math.max(0, (scrollY - first + line) / Math.max(1, end - first + line)));
    rail.style.setProperty('--p', p.toFixed(4));
    // Keep the current entry visible when the side index scrolls.
    const on = rail.querySelector('[aria-current]');
    if (on && past) { const r = on.getBoundingClientRect(), R = rail.getBoundingClientRect(); if (r.top < R.top) rail.scrollTop += r.top - R.top - 8; else if (r.bottom > R.bottom) rail.scrollTop += r.bottom - R.bottom + 8; }
  }
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(spy); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  addEventListener('hashchange', () => setTimeout(spy, 50));

  relabel(); spy();
  return { relabel: () => { relabel(); spy(); }, name: linkText };
}
