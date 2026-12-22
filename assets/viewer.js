// Full-size plot viewer. Every plot gets a "Full size" button (and the plot itself can be clicked):
// it opens in a dialog fitted to the screen, with zoom (buttons, Ctrl + wheel, + and - keys) and drag to pan.
import { pageColour } from './raster.js';
export function initViewer({ t }) {
  const d = document.getElementById('plot-viewer');
  const stage = d.querySelector('.pv-stage'), canvas = d.querySelector('.pv-canvas');
  const title = document.getElementById('pv-title'), pct = d.querySelector('.pv-pct');
  let svg = null, natW = 0, natH = 0, zoom = 1, fitted = true;
  const MIN = 0.1, MAX = 4;
  const clamp = z => Math.min(MAX, Math.max(MIN, z));

  // Set the zoom; `at` is a point of the stage (in its own pixels) that stays put, such as the mouse pointer.
  function apply(z, at) {
    if (!svg) return; // closed before a delayed fit ran
    const old = zoom;
    zoom = clamp(z);
    svg.style.width = `${Math.round(natW * zoom)}px`;
    svg.style.height = `${Math.round(natH * zoom)}px`;
    pct.textContent = `${Math.round(zoom * 100)}%`;
    if (at) {
      const r = zoom / old;
      stage.scrollLeft = (stage.scrollLeft + at.x) * r - at.x;
      stage.scrollTop = (stage.scrollTop + at.y) * r - at.y;
    }
    requestAnimationFrame(() => stage.classList.toggle('pannable', stage.scrollWidth > stage.clientWidth + 1 || stage.scrollHeight > stage.clientHeight + 1));
  }
  function fitZoom() {
    const pad = 48; // the white plate's padding and a little air
    return clamp(Math.min((stage.clientWidth - pad) / natW, (stage.clientHeight - pad) / natH, 1.5));
  }
  const fit = () => { fitted = true; apply(fitZoom()); stage.scrollTo(0, 0); };
  const centre = () => ({ x: stage.clientWidth / 2, y: stage.clientHeight / 2 });
  const zoomBy = (f, at = centre()) => { fitted = false; apply(zoom * f, at); };

  function open(src, label) {
    const vb = src.viewBox?.baseVal;
    if (!vb || !vb.width) return;
    // svglite measures in points; show the plot at 96 pixels to the inch, as the page does.
    natW = vb.width * 96 / 72; natH = vb.height * 96 / 72;
    svg = src.cloneNode(true);
    svg.removeAttribute('style');
    svg.removeAttribute('id');
    canvas.replaceChildren(svg); canvas.style.background = pageColour(src);
    title.textContent = label || src.getAttribute('aria-label') || t('Plot');
    if (!d.open) d.showModal();
    requestAnimationFrame(fit);
  }

  d.addEventListener('click', e => {
    const b = e.target.closest('[data-pv]');
    if (b) {
      const a = b.dataset.pv;
      if (a === 'in') zoomBy(1.25);
      else if (a === 'out') zoomBy(1 / 1.25);
      else if (a === 'fit') fit();
      else if (a === 'actual') { fitted = false; apply(1, centre()); }
      else if (a === 'close') d.close();
      return;
    }
    if (e.target === d) d.close(); // a click on the backdrop
  });
  d.addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea')) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomBy(1.25); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomBy(1 / 1.25); }
    else if (e.key === '0') { e.preventDefault(); fit(); }
    else if (e.key === '1') { e.preventDefault(); fitted = false; apply(1, centre()); }
  });
  stage.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, { x: e.clientX - r.left, y: e.clientY - r.top });
  }, { passive: false });
  // Drag to pan when the plot is larger than the window.
  let drag = null;
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !stage.classList.contains('pannable')) return;
    drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
    stage.setPointerCapture(e.pointerId); stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove', e => {
    if (!drag) return;
    stage.scrollLeft = drag.l - (e.clientX - drag.x);
    stage.scrollTop = drag.t - (e.clientY - drag.y);
  });
  const endDrag = () => { drag = null; stage.classList.remove('dragging'); };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  addEventListener('resize', () => { if (d.open && fitted) fit(); });
  d.addEventListener('close', () => { canvas.replaceChildren(); svg = null; });

  // The "Full size" button on every plot, and a click on the plot itself.
  document.addEventListener('click', e => {
    const b = e.target.closest('.plate-zoom');
    const host = b ? b.closest('.plate')?.querySelector('.plot-host') : e.target.closest('.plot-host');
    if (!host || (!b && e.target.closest('a,button'))) return;
    const s = host.querySelector(':scope > svg');
    if (s) open(s, s.getAttribute('aria-label'));
  });

  return { open };
}
