// Pooled: the Learn page's contents. A numbered eyebrow and a "Next" link on each note,
// and a side index (a pill on narrow screens) that follows your reading.
export function initLearn({ $, t, esc }) {
  const toc = $('learn-toc'), rail = $('learn-rail'), pill = $('learn-pill');
  if (!toc || !rail) return { relabel() {} };
  const links = [...toc.querySelectorAll('a[data-to]')];
  const ids = links.map(a => a.dataset.to);
  const arts = ids.map(id => $(id)).filter(Boolean);
  const view = toc.closest('.view');

  // Text that depends on the language: run once now and again after every language change.
  function relabel() {
    links.forEach((a, i) => {
      const art = arts[i]; if (!art) return;
      const group = a.closest('.tg').querySelector('.tg-h').textContent;
      let eb = art.querySelector(':scope > .eyebrow');
      if (!eb) { eb = document.createElement('p'); eb.className = 'eyebrow'; eb.setAttribute('data-no-i18n', ''); art.prepend(eb); }
      eb.innerHTML = `<span class="tn">${a.querySelector('.tn').textContent}</span><span>${esc(group)}</span>`;
      let nx = art.querySelector(':scope > .next');
      if (!nx) { nx = document.createElement('a'); nx.className = 'next'; nx.href = '#learn'; nx.setAttribute('data-no-i18n', ''); art.append(nx); }
      const next = links[i + 1];
      nx.dataset.to = next ? next.dataset.to : 'learn-toc';
      nx.innerHTML = next
        ? `<span class="nx-k">${esc(t('Next'))}</span><span class="nx-t"><span class="tn">${next.querySelector('.tn').textContent}</span> ${esc(next.querySelector('.tt').textContent)}</span>`
        : `<span class="nx-t">${esc(t('Back to the contents'))}</span>`;
    });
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
  return { relabel: () => { relabel(); spy(); } };
}
