// Pooled: the "Several outcomes in one figure" section under the forest plot.
// The figure itself (what is in it, the R that draws it) is in figure.js; this file is the page around it.
import { add, move, canShare, figureCode, figureScript, MAX } from './figure.js';

export function initFigure(h) {
  const { $, t, esc, toast, persist } = h;
  const box = $('fig');
  let plot = null, seq = 0, busy = false;
  const F = () => h.figure();
  const ICON = { up: 'M8 13V3M3.5 7.5L8 3l4.5 4.5', down: 'M8 3v10M3.5 8.5L8 13l4.5-4.5', remove: 'M4 4l8 8M12 4l-8 8' };
  const icon = (act, i, label, off = false) => `<button type="button" class="fig-i" data-fig="${act}" data-i="${i}" aria-label="${esc(label)}" title="${esc(label)}"${off ? ' disabled' : ''}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${ICON[act]}"/></svg></button>`;

  function list() {
    const f = F(), n = f.panels.length, share = canShare(f.panels);
    const item = (p, i) => `<li><span class="fig-n" aria-hidden="true">${f.letters ? String.fromCharCode(65 + i) : i + 1}</span>
      <input type="text" dir="auto" data-title="${i}" value="${esc(p.title)}" maxlength="200" aria-label="${esc(t('Title of panel {n}', { n: i + 1 }))}" autocomplete="off">
      <span class="fig-k">${esc(t('{measure}, studies: {k}', { measure: h.smName(p.model.sm), k: p.rows.length }))}</span>
      <span class="fig-b">${icon('up', i, t('Move {name} up', { name: p.title }), i === 0)}${icon('down', i, t('Move {name} down', { name: p.title }), i === n - 1)}${icon('remove', i, t('Remove {name} from the figure', { name: p.title }))}</span></li>`;
    const chk = (k, label, off = false) => `<label class="chk"><input type="checkbox" data-opt="${k}"${f[k] && !off ? ' checked' : ''}${off ? ' disabled' : ''}> ${esc(t(label))}</label>`;
    $('fig-count').textContent = n ? String(n) : '';
    $('fig-list').innerHTML = !n ? '' : `<ol class="fig-list">${f.panels.map(item).join('')}</ol>` + (n < 2 ? `<p class="hint">${esc(t('Now run your next outcome above and add its plot too.'))}</p>` : `
      <div class="fig-opts"><label class="f"><span>${esc(t('Arrange'))}</span><select data-opt="columns"><option value="1"${f.columns === 1 ? ' selected' : ''}>${esc(t('One under another'))}</option><option value="2"${f.columns === 2 ? ' selected' : ''}>${esc(t('In two columns'))}</option></select></label>
      ${chk('letters', 'Letters (A, B, C)')}${chk('same_axis', 'Same x-axis for all', !share)}</div>
      ${share ? '' : `<p class="hint">${esc(t('These results are on different scales, so each keeps its own x-axis.'))}</p>`}`);
    $('fig-draw').hidden = n < 2;
  }
  function frame() {
    $('fig-body').innerHTML = `<p class="hint">${esc(t('Collect the plots of your outcomes here and get one figure, drawn with ggplot2. Each panel is a copy: change an analysis and add it again to update it.'))}</p>
      <div class="tools"><button type="button" class="btn sm" data-fig="add">${esc(t('Add this plot'))}</button><button type="button" class="linkish" data-tour="figure">${esc(t('Show me how'))}</button></div>
      <div id="fig-list"></div>
      <div class="tools"><button type="button" class="btn sm primary" data-fig="draw" id="fig-draw">${esc(t('Draw the figure'))}</button></div>
      <div id="fig-out" aria-live="polite"></div>`;
    $('fig-t').textContent = t('Several outcomes in one figure');
    list(); if (plot) out();
  }
  function out() {
    if (!$('fig-host')) $('fig-out').innerHTML = `<figure class="plate result-plate"><div class="plot-host" id="fig-host"><p class="ph">${esc(t('Drawing…'))}</p></div></figure>
      <div class="tools dl">${['PNG', 'SVG', 'PDF', 'TIFF'].map(x => `<button class="btn sm" type="button" data-fig="save" data-fmt="${x.toLowerCase()}">${x}</button>`).join('')}<button class="btn sm" type="button" data-fig="script">${esc(t('R script'))}</button></div>`;
    if (plot?.raw) plot.svg = h.mountSVG($('fig-host'), plot.raw, plot.size, t('Several outcomes in one figure'));
  }
  // Draws the figure as it is now; a newer request replaces an older one.
  async function draw() {
    const f = F(); if (f.panels.length < 2) { plot = null; $('fig-out').innerHTML = ''; return; }
    const mine = ++seq; busy = true; out(); $('fig-host').closest('.plate').classList.add('stale');
    let r;
    try { await h.ensurePackages(['patchwork']); r = await h.panelSVG(figureCode(f, h.plot())); }
    catch (e) { r = { ok: false, error: String(e?.message || e) }; }
    if (mine !== seq) return;
    busy = false; const host = $('fig-host'); if (!host) return;
    host.closest('.plate').classList.remove('stale');
    if (!r.ok) { plot = null; host.innerHTML = `<p class="ph">${esc(t('R could not draw the figure: {error}', { error: r.error }))}</p>`; return; }
    plot = { raw: r.value, size: r.size, call: r.call }; out();
  }
  // A drawn figure follows changes, after the forest plot itself and only while this section is open.
  let later, behind = false;
  const redraw = () => { if (!plot && !busy) return; if (!box.open) { behind = true; return; } clearTimeout(later); later = setTimeout(draw, 1000); };
  box.addEventListener('toggle', () => { if (box.open && behind) { behind = false; redraw(); } });
  const changed = () => { persist(); list(); redraw(); };

  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-fig]'); if (!b) return;
    const f = F(), i = +b.dataset.i, act = b.dataset.fig;
    if (act === 'add') {
      const p = h.current(); if (!p) { toast(t('Run the analysis first, then add its plot.')); return; }
      if (!p.title) { let n = 1; const name = () => t('Outcome {n}', { n }); while (f.panels.some(x => x.title === name())) n++; p.title = name(); }
      const did = add(f, p); if (did === 'full') { toast(t('A figure holds up to {n} plots.', { n: MAX })); return; }
      changed(); toast(t(did === 'updated' ? 'Updated in the figure: {name}' : 'Added to the figure: {name}', { name: p.title }));
    }
    if (act === 'up' || act === 'down') {
      const by = act === 'up' ? -1 : 1; if (!move(f, i, by)) return; changed();
      const next = box.querySelector(`[data-fig="${act}"][data-i="${i + by}"]`); (next?.disabled ? box.querySelector(`[data-fig="${act === 'up' ? 'down' : 'up'}"][data-i="${i + by}"]`) : next)?.focus();
    }
    if (act === 'remove') {
      const [gone] = f.panels.splice(i, 1); changed(); (box.querySelector(`[data-fig="remove"][data-i="${Math.min(i, f.panels.length - 1)}"]`) || box.querySelector('[data-fig="add"]')).focus();
      toast(t('Removed from the figure: {name}', { name: gone.title }), { label: t('Undo'), fn: () => { F().panels.splice(i, 0, gone); changed(); } });
    }
    if (act === 'draw') draw();
    if (act === 'script') h.saveFile('pooled-figure.R', figureScript(f, h.plot()), 'text/plain', 'pooled-figure.R.txt');
    if (act === 'save' && plot?.svg && !busy) { b.disabled = true; try { await h.downloadPlot(plot, 'pooled-figure', b.dataset.fmt); } finally { b.disabled = false; } }
  });
  box.addEventListener('change', e => {
    const k = e.target.dataset.opt, f = F();
    if (k) { f[k] = k === 'columns' ? +e.target.value : e.target.checked; changed(); box.querySelector(`[data-opt="${k}"]`)?.focus(); return; }
    if (e.target.dataset.title != null) { const p = f.panels[+e.target.dataset.title]; p.title = e.target.value.trim() || p.title; e.target.value = p.title; persist(); redraw(); }
  });
  frame();
  return { relabel: frame, restyle: redraw, now: () => h.current(), reset: () => { seq++; plot = null; busy = false; frame(); }, show: on => { box.hidden = !on; } };
}
