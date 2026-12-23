// Pooled: guided tours. A tour opens the Analyze page on a published example and walks through the real interface, one
// highlighted part at a time, with a caption for each step. What each tour shows is in tours.js. The tours of a kind of data play
// by themselves (pausable); the short ones wait for Next. All work by keyboard: arrows, Escape.
import { TOURS, sourceOf } from './tours.js';

export function initTour(h) {
  const { t, esc } = h;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let T = null, steps = [], i = 0, timer = null, waitT = null, playing = false, active = false, from = null;
  let page = '';   // the address the tour is on: going elsewhere ends it
  const DUR = 6500, head = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--mast')) + 15;   // the part of the site's header that stays, and a little air
  const find = x => (typeof x === 'function' ? x() : typeof x === 'string' ? document.querySelector(x) : null);
  const partOf = s => { const el = find(s?.el); return el && el.getClientRects().length ? el : null; };
  // Is what this step points at on the page yet? R's own result, and then the plot or text it names.
  const there = s => !s.wait || (h.ready(T) && (s.wait === true || Boolean(s.wait())));

  // ---- the overlay
  const root = document.createElement('div');
  root.className = 'tour'; root.hidden = true;
  root.innerHTML = `<div class="tour-spot" aria-hidden="true"></div>
    <div class="tour-card" role="dialog" aria-modal="false" aria-labelledby="tour-title">
      <div class="tour-top"><p class="tour-k" id="tour-title"></p><button class="tour-x" type="button" data-t="close" aria-label="${esc(t('Close the tour'))}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button></div>
      <p class="tour-cap" aria-live="polite"></p>
      <p class="tour-more" hidden></p>
      <p class="tour-src" hidden></p>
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
    const el = partOf(steps[i]), narrow = innerWidth < 640;
    card.classList.toggle('dock', narrow);
    if (narrow) card.style.top = card.style.left = '';
    const cw = card.offsetWidth, ch = card.offsetHeight, gap = 14, pad = 8;
    if (!el) { spot.style.opacity = '0'; if (!narrow) { card.style.top = `${innerHeight - ch - 16}px`; card.style.left = `${(innerWidth - cw) / 2}px`; } return; }
    const r = el.getBoundingClientRect(), floor = narrow ? innerHeight - ch - 24 : innerHeight - 4;
    const top = Math.max(r.top - pad, 4), left = Math.max(r.left - pad, 4);
    const bottom = Math.min(r.bottom + pad, floor), right = Math.min(r.right + pad, innerWidth - 4);
    Object.assign(spot.style, { opacity: '1', top: `${top}px`, left: `${left}px`, width: `${Math.max(right - left, 0)}px`, height: `${Math.max(bottom - top, 0)}px` });
    if (narrow) return;
    // The caption goes below the lit part, else above it, else beside it. If there is no room, it goes to the
    // roomier side of the window and covers as little of that part as it can.
    let y = bottom + gap, x = document.dir === 'rtl' ? right - cw : left;
    if (y + ch > innerHeight - 8) y = top - gap - ch;
    if (y < 8) {
      y = Math.min(Math.max(top, head()), innerHeight - ch - 16);
      if (right + gap + cw < innerWidth - 8) x = right + gap;
      else if (left - gap - cw > 8) x = left - gap - cw;
      else { y = innerHeight - ch - 16; x = innerWidth - right >= left ? innerWidth - cw - 12 : 12; }
    }
    card.style.top = `${y}px`; card.style.left = `${Math.min(Math.max(x, 12), innerWidth - cw - 12)}px`;
  }
  // Bring the lit part into view: in the middle if it fits beside its caption, else from its top.
  function aim(jump = false) {
    const el = partOf(steps[i]); if (!el) return;
    const fits = innerWidth >= 640 && el.offsetHeight + card.offsetHeight + head() + 40 < innerHeight;
    const far = Math.abs(el.getBoundingClientRect().top) > innerHeight * 1.5;   // a long glide is slow, and a plot arriving on the way stops it
    el.style.scrollMargin = `${head() + 10}px 12px 12px`;
    el.scrollIntoView({ block: fits ? 'center' : 'start', inline: 'nearest', behavior: reduce.matches || far || jump ? 'auto' : 'smooth' });
    requestAnimationFrame(() => { el.style.scrollMargin = ''; });
  }
  addEventListener('resize', place);
  // Any scrolling, of the page or of a scrolling strip such as the tab bars, moves the highlight with it.
  document.addEventListener('scroll', () => requestAnimationFrame(place), { capture: true, passive: true });

  function paintButtons() {
    root.querySelector('[data-t="prev"]').disabled = i === 0; root.querySelector('[data-t="play"]').hidden = !T.auto;
    root.querySelector('[data-t="next"]').textContent = t(i === steps.length - 1 ? 'Finish' : 'Next');
    const pb = root.querySelector('[data-t="play"]');
    pb.textContent = t(playing ? 'Pause' : 'Play');
    pb.setAttribute('aria-pressed', String(playing));
  }
  const caption = (s, waiting) => { root.querySelector('.tour-cap').textContent = [t(s.cap, s.vars && Object.fromEntries(Object.entries(s.vars).map(([k, v]) => [k, t(v)]))), waiting].filter(Boolean).join(' '); };
  function show(n) {
    clearTimeout(timer); clearInterval(waitT);
    const back = n < i; i = Math.max(0, Math.min(n, steps.length - 1));
    const s = steps[i], at = i;
    root.querySelector('.tour-k').textContent = t('Tour: {name}', { name: t(T.title) });
    root.querySelector('.tour-n').textContent = t('{n} of {k}', { n: i + 1, k: steps.length });
    const links = root.querySelector('.tour-more'), src = root.querySelector('.tour-src'), [ref, url] = sourceOf(T);
    links.hidden = !s.links; links.innerHTML = (s.links || []).map(id => `<button class="linkish" type="button" data-tour="${id}">${esc(t(TOURS[id].title))}</button>`).join(' ');
    src.hidden = i > 0; src.innerHTML = url ? `${esc(t('Published data from'))} <a href="${esc(url)}" target="_blank" rel="noopener"><bdi>${esc(ref)}</bdi></a>` : esc(t(ref));
    paintButtons();
    if (s.tab) h.selectTab(s.tab);
    if (s.open) { const d = s.open === true ? partOf(s) : find(s.open); if (d?.tagName === 'DETAILS') d.open = true; }
    if (s.openAll) { const d = find(s.el); h.openPanel(); if (d) d.open = true; }
    if (!s.wait || h.ready(T)) s.do?.(h, back);
    const settle = () => { aim(); place(); setTimeout(place, reduce.matches ? 0 : 380); setTimeout(() => { if (!active || i !== at) return; const top = partOf(s)?.getBoundingClientRect().top; if (top < 0 || top > innerHeight * .7) aim(true); place(); }, 900); };
    // Wait for R before pointing at its results; the caption says why while it waits.
    let ready = there(s), did = !s.wait || h.ready(T);
    caption(s, ready ? '' : t(T.tool ? '(The example is opening.)' : '(R is still working; the result appears here in a moment.)'));
    if (!ready) waitT = setInterval(() => {
      if (!active || i !== at) { clearInterval(waitT); return; }
      if (h.failed(T)) { clearInterval(waitT); caption(s, t(T.tool ? '(The example could not open. Check your connection and reload.)' : '(R could not start, so this part stays empty. Check your connection and reload.)')); place(); return; }
      if (!did && h.ready(T)) { did = true; if (s.tab) h.selectTab(s.tab); s.do?.(h, back); }
      if (!there(s)) return;
      clearInterval(waitT); ready = true; caption(s); settle(); restartBar(); if (playing) arm();
    }, 300);
    settle(); restartBar();
    if (playing && ready) arm();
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

  // id: a tour in tours.js. opener: the button that started it, which gets the focus back.
  function start(id, opener) {
    const chained = active && from; close(true);   // a tour already open first puts your data back
    T = TOURS[id]; if (!T) return;
    steps = T.steps; i = 0; active = true; playing = Boolean(T.auto) && !reduce.matches;
    const was = location.hash, y = scrollY;
    h.openExample(T); page = location.hash;
    from = chained || (T.auto || was !== page ? {} : { y, id: opener?.dataset.tour });
    document.documentElement.classList.add('touring');
    const mine = T;
    setTimeout(() => { if (!active || T !== mine) return; root.hidden = false; show(0); card.querySelector('[data-t="next"]').focus({ preventScroll: true }); }, 350);
  }
  function close(next = false) {
    if (!active) return; // restore only once
    active = false; playing = false; clearTimeout(timer); clearInterval(waitT);
    root.hidden = true; document.documentElement.classList.remove('touring');
    h.restore();
    if (next || from?.y == null || location.hash !== page) return;
    const { y, id } = from; from = null;
    requestAnimationFrame(() => { scrollTo({ top: y }); [...document.querySelectorAll(`[data-tour="${id}"]`)].find(b => b.getClientRects().length)?.focus({ preventScroll: true }); });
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
    else if (/^Arrow(Left|Right)$/.test(e.key) && !e.target.closest?.('input,select,textarea,[role=tab],[role=separator]')) {
      e.preventDefault();
      if ((e.key === 'ArrowRight') !== (document.dir === 'rtl')) { if (i < steps.length - 1) show(i + 1); } else { pause(); show(i - 1); }
    }
  });
  // Leaving the page ends the tour.
  addEventListener('hashchange', () => { if (active && location.hash !== page) close(); });

  return { start, close, get active() { return active; } };
}
