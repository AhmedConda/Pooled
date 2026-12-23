// Pooled: guided tours. One per data type: it opens the Analyze page on that type's example and
// walks through the real interface, one highlighted part at a time, with a caption for each step.
// It plays by itself (pausable) or step by step, and works by keyboard: arrows, Space, Escape.

export function initTour(h) {
  const { $, t, esc } = h;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let steps = [], i = 0, timer = null, waitT = null, playing = false, active = false, kind = '';
  const DUR = 6500;

  // ---- the steps for each kind of data
  const DATA = {
    binary: 'One row per study: the events and the number of patients in each arm. Paste straight from Excel, upload a CSV or type.',
    continuous: 'One row per study: the number of patients, mean and SD in each arm.',
    proportion: 'One row per study: the events and the total. Pooled works on the logit scale and shows proportions.',
    mean: 'One row per study: the number of patients, the mean and the SD.',
    generic: 'One row per study: the ratio and its 95% confidence interval, exactly as the paper reports them.',
    netbin: 'One row per arm, not per study: each study has a row for every treatment it compared, with events and totals.',
    netcont: 'One row per arm, not per study: each study has a row for every treatment it compared, with N, mean and SD.',
  };
  function build(k) {
    const net = h.isNet(k);
    const S = [
      { el: () => document.querySelector(`#scn-tabs [data-scn="${k}"]`), cap: t('Choose the kind of data your studies report. This tour uses the example for {name}.', { name: t(h.name(k)) }) },
      { el: () => $('grid'), cap: t(DATA[k]) },
      { el: () => $('checks'), cap: t('Pooled checks every number as you type and says exactly what to fix, row by row.') },
      { el: () => $('model-h')?.closest('details'), open: true, cap: net ? t('Choose the effect measure, the reference treatment and whether smaller values are better. That sets the ranking.') : t('Choose the effect measure and the model. Every choice is written into the R script.') },
      { el: () => $('results'), tab: 'summary', wait: true, cap: net ? t('Treatments ranked by P-score, every estimate against the reference, and heterogeneity and inconsistency in plain words.') : t('The pooled result in plain words, with heterogeneity, τ² and the prediction interval beside it.') },
    ];
    if (net) S.push(
      { el: () => $('res-tabs'), tab: 'netgraph', wait: true, cap: t('The network graph shows which treatments were compared head-to-head, and by how many studies.') },
      { el: () => $('res-tabs'), tab: 'league', wait: true, cap: t('The league table gives every pair of treatments; Consistency checks direct against indirect evidence.') },
    );
    else S.push(
      { el: () => $('res-tabs'), tab: 'forest', wait: true, cap: t('The forest plot is drawn by meta, ready for a journal. Customise colours, columns and layout beside it.') },
      { el: () => $('res-tabs'), tab: 'more', wait: true, cap: t('More analyses: subgroups, meta-regression, trim-and-fill, cumulative meta-analysis and trial sequential analysis.') },
    );
    S.push({ el: () => $('res-tabs'), tab: 'export', wait: true, cap: t('Export plots at journal resolution, the results as CSV, and the exact R script that produced them.') });
    return S;
  }

  // ---- the overlay
  const root = document.createElement('div');
  root.className = 'tour'; root.hidden = true;
  root.innerHTML = `<div class="tour-spot" aria-hidden="true"></div>
    <div class="tour-card" role="dialog" aria-modal="false" aria-labelledby="tour-title">
      <div class="tour-top"><p class="tour-k" id="tour-title"></p><button class="tour-x" type="button" data-t="close" aria-label="${esc(t('Close the tour'))}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button></div>
      <p class="tour-cap" aria-live="polite"></p>
      <div class="tour-bar" aria-hidden="true"><i></i></div>
      <div class="tour-foot">
        <span class="tour-n"></span>
        <span class="tour-btns">
          <button class="btn sm quiet" type="button" data-t="prev">${esc(t('Back'))}</button>
          <button class="btn sm" type="button" data-t="play"></button>
          <button class="btn sm primary" type="button" data-t="next"></button>
        </span>
      </div>
    </div>`;
  document.body.appendChild(root);
  const spot = root.querySelector('.tour-spot'), card = root.querySelector('.tour-card');

  function place() {
    if (!active) return;
    const s = steps[i], el = s?.el?.();
    if (!el) { spot.style.opacity = '0'; return; }
    const r = el.getBoundingClientRect(), pad = 8;
    const top = Math.max(r.top - pad, 4), left = Math.max(r.left - pad, 4);
    const bottom = Math.min(r.bottom + pad, innerHeight - 4), right = Math.min(r.right + pad, innerWidth - 4);
    Object.assign(spot.style, { opacity: '1', top: `${top}px`, left: `${left}px`, width: `${Math.max(right - left, 0)}px`, height: `${Math.max(bottom - top, 0)}px` });
    // The caption sits below the highlighted part if there is room, else above, else docked at the bottom.
    const cw = card.offsetWidth, ch = card.offsetHeight, gap = 14;
    if (innerWidth < 640) { card.classList.add('dock'); card.style.top = card.style.left = ''; return; }
    card.classList.remove('dock');
    let y = bottom + gap;
    if (y + ch > innerHeight - 8) y = top - gap - ch;
    if (y < 8) y = innerHeight - ch - 16;
    const x = Math.min(Math.max(left, 12), innerWidth - cw - 12);
    card.style.top = `${y}px`; card.style.left = `${x}px`;
  }
  addEventListener('resize', place);
  // Any scrolling, of the page or of a scrolling strip such as the tab bars, moves the highlight with it.
  document.addEventListener('scroll', () => requestAnimationFrame(place), { capture: true, passive: true });

  function paintButtons() {
    root.querySelector('[data-t="prev"]').disabled = i === 0;
    root.querySelector('[data-t="next"]').textContent = t(i === steps.length - 1 ? 'Finish' : 'Next');
    const pb = root.querySelector('[data-t="play"]');
    pb.textContent = t(playing ? 'Pause' : 'Play');
    pb.setAttribute('aria-pressed', String(playing));
  }
  async function show(n) {
    clearTimeout(timer);
    i = Math.max(0, Math.min(n, steps.length - 1));
    const s = steps[i];
    root.querySelector('.tour-k').textContent = t('Tour: {name}', { name: t(h.name(kind)) });
    root.querySelector('.tour-n').textContent = t('{n} of {k}', { n: i + 1, k: steps.length });
    root.querySelector('.tour-cap').textContent = s.cap;
    paintButtons();
    if (s.open) { const d = s.el(); if (d && d.tagName === 'DETAILS') d.open = true; }
    if (s.tab) h.selectTab(s.tab);
    const el = s.el();
    el?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
    // Wait for R's results before pointing at them; the caption says why while it waits.
    clearInterval(waitT);
    if (s.wait && !h.ready()) {
      root.querySelector('.tour-cap').textContent = `${s.cap} ${t('(R is still starting; the results appear here in a moment.)')}`;
      const at = i;
      waitT = setInterval(() => {
        if (!active || i !== at) { clearInterval(waitT); return; }
        if (h.ready()) { clearInterval(waitT); root.querySelector('.tour-cap').textContent = s.cap; if (s.tab) h.selectTab(s.tab); place(); restartBar(); if (playing) arm(); }
      }, 500);
    }
    place(); setTimeout(place, reduce.matches ? 0 : 380); setTimeout(place, 900);
    restartBar();
    if (playing && !(s.wait && !h.ready())) arm();
  }
  // Move on after a while when playing; a step that waits for R starts its clock once R is done.
  function arm() { clearTimeout(timer); timer = setTimeout(() => (i < steps.length - 1 ? show(i + 1) : pause()), DUR); }
  function restartBar() {
    const bar = root.querySelector('.tour-bar i');
    bar.style.transition = 'none'; bar.style.width = playing ? '0%' : `${((i + 1) / steps.length) * 100}%`;
    if (playing && !reduce.matches) { void bar.offsetWidth; bar.style.transition = `width ${DUR}ms linear`; bar.style.width = '100%'; }
  }
  function pause() { playing = false; clearTimeout(timer); paintButtons(); restartBar(); }
  function play() { playing = true; show(i); }

  function start(k) {
    close();   // a tour already open first puts your data back
    kind = k; steps = build(k); i = 0; active = true; playing = !reduce.matches;
    h.openExample(k);
    root.hidden = false; document.documentElement.classList.add('touring');
    setTimeout(() => { show(0); card.querySelector('[data-t="next"]').focus({ preventScroll: true }); }, 350);
  }
  function close() {
    if (!active) return; // restore only once
    active = false; playing = false; clearTimeout(timer); clearInterval(waitT);
    root.hidden = true; document.documentElement.classList.remove('touring');
    h.restore();
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const a = b.dataset.t;
    if (a === 'close') close();
    else if (a === 'prev') { pause(); show(i - 1); }
    else if (a === 'next') { if (i === steps.length - 1) close(); else { show(i + 1); } }
    else if (a === 'play') { if (playing) pause(); else play(); }
  });
  addEventListener('keydown', e => {
    if (!active) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight' && !e.target.closest('input,select,textarea')) { e.preventDefault(); if (i < steps.length - 1) show(i + 1); }
    else if (e.key === 'ArrowLeft' && !e.target.closest('input,select,textarea')) { e.preventDefault(); pause(); show(i - 1); }
  });
  // Leaving the Analyze page ends the tour.
  addEventListener('hashchange', () => { if (active && location.hash !== '#analyze') close(); });

  return { start, close, get active() { return active; } };
}
