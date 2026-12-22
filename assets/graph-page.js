// The "From a graph" tab of the Convert page: open a picture of a graph, mark its axis, click its points,
// and send the numbers to the extraction table. The sums are in graph.js; graph-store.js keeps the figures.
import * as G from './graph.js';
import { readNumber } from './convert-page.js';
import { take } from './extract.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STEPS = [['plot', 'The plot'], ['axis', 'The axis'], ['points', 'The points']];
const OPTIONS = {
  kind: ['What kind of plot is it?', [['xy', 'Points or lines'], ['bar', 'Bars'], ['box', 'Box plot']]],
  err: ['What do the error bars show?', [['sd', 'SD'], ['se', 'SE (also called SEM)'], ['ci', '95% CI'], ['iqr', 'IQR, around a median'], ['unsure', 'The paper does not say'], ['none', 'There are no error bars']], 'Look under the figure or in the methods. An SE taken for an SD makes a study look far more certain than it is.'],
  ends: ['How much of each bar can you see?', [['2', 'Both ends'], ['1', 'One end']]],
  whisk: ['What do the whiskers show?', [['range', 'The lowest and highest value'], ['other', 'Something else, or the paper does not say']], 'If there are separate dots beyond the whiskers, choose “Something else”. Pooled then uses only the box.'],
};
const ASK = {
  y0: 'Click a mark on the axis with the values, such as its lowest number.', y1: 'Now click another mark on the same axis, as far from the first as you can.',
  x0: 'Now the other axis: click a mark on it, such as 0.', x1: 'Click another mark on that axis, far from the first.', typed: 'Type the value of each mark.', ready: 'The axis is set. Go on to the points.', plot: 'First, say what kind of plot this is.', next: 'Check the answers, then go on to the axis.',
  m: '{group}: click the point, at its centre.', bar: '{group}: click the end of the bar, without its error bar.', hi: '{group}: click the upper end of the error bar.', one: '{group}: click the end of the error bar.', lo: '{group}: click the lower end of the error bar.',
  min: '{group}: click the end of the lower whisker.', q1: '{group}: click the lower edge of the box.', med: '{group}: click the line inside the box.', q3: '{group}: click the upper edge of the box.', max: '{group}: click the end of the upper whisker.',
};
const AXIS = { same: 'The two marks have the same value.', log: 'A log scale has no 0 or negative values.', close: 'The two marks are too close together. Click one further away.', level: 'The two marks are not on the same axis. Click one of them again.' };
const NEED = { n: 'Type n', err: 'Not known', order: 'Out of order: click again' };
const PICTURE = /^image\/(png|jpeg|webp|gif|bmp|avif)$/, BIG = 3000;

// host: the element to fill. t: translate. toast: a short message. go(tab): open another tab. save(name, data, type): download a file.
// store: { list, get, put, remove } keeps the figures. table: { read, take } is the extraction table (both async).
export function initGraph({ host, t, toast, go, save, store, table }) {
  const T = (s, v) => esc(t(s, v)), $ = s => host.querySelector(s);
  let f = null, id = null, image = null, pic = null;   // the open figure, its key in the store, its file, and the picture on a canvas
  let step = 'plot', sel = null, zoom = 1, tried = {}, problem = '', list = [], asking = null, adding = false, kept = null, sent = false, past = [], timer = 0, turn = 0;
  const groupName = g => ['Intervention', 'Control'].includes(g.name) ? t(g.name) : g.name;

  const me = host.graph = {}, here = () => host.graph === me && !!host.offsetParent;   // only the newest reader in this place listens to the whole page

  // ---- saving
  async function flush() {
    if (!timer) return; clearTimeout(timer); timer = 0; const r = { id, name: f.name, changed: Date.now(), image, f: structuredClone(f) }; let bad = false; try { await store.put(r); } catch { bad = true; }
    const el = $('.gr-save'); if (el) el.textContent = bad ? t('This browser could not save the figure. Use “Save to a file” to keep it.') : '';
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(flush, 300); };
  addEventListener('pagehide', flush);
  // Every change goes through here. Nudges of one point count as one step for Undo.
  let lastWhy = '';
  function change(fn, why = '') { if (!why || why !== lastWhy) { past.push(JSON.stringify(f)); if (past.length > 200) past.shift(); } lastWhy = why; fn(); sent = false; later(); }

  // ---- opening a figure
  async function toCanvas(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('kind')); img.src = url; }); const w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) throw new Error('empty');
      const k = Math.min(1, BIG / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.className = 'gr-pic';
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); return c;
    } finally { URL.revokeObjectURL(url); }
  }
  const stepOf = () => !f.kind || !(f.kind === 'box' ? f.whisk : f.err) ? 'plot' : axisOK() ? 'points' : 'axis';
  async function use(blob, figure, key) {
    const mine = ++turn, c = await toCanvas(blob); if (mine !== turn) return;
    await flush(); [f, id, image, pic, sel, zoom, tried, problem, past, lastWhy, sent, adding] = [figure, key, blob, c, null, 1, {}, '', [], '', false, false]; step = stepOf(); f.to ??= { study: '', outcome: '', place: /fig|şek|شكل/i.test(f.name) ? f.name : '', page: '' };
    try { kept = await table.read(); } catch { kept = null; } draw();
  }
  const fresh = () => crypto.randomUUID?.() || `f${Date.now()}`;
  async function read(file) {
    problem = '';
    try {
      if (/json/.test(file.type) || /\.json$/i.test(file.name)) {
        const d = JSON.parse(await file.text()), m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(d.image || ''), figure = d.pooledFigure === 1 && G.valid(d.f); if (!figure || !m || !PICTURE.test(m[1])) throw new Error('file');
        await use(new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }), figure, fresh()); return later();
      }
      if (!PICTURE.test(file.type)) throw new Error('kind');
      const figure = G.empty(); figure.name = file.name && !/^image\.\w+$/i.test(file.name) ? file.name.replace(/\.\w+$/, '').slice(0, 200) : t('Pasted figure');
      try { const arms = (await table.read())?.arms; if (arms?.length) figure.groups = arms.map(a => ({ name: a.name, n: '' })); } catch { /* the usual two groups will do */ }
      await use(file, figure, fresh());
    } catch (e) { problem = e.message === 'file' || e instanceof SyntaxError ? 'This is not a figure saved by Pooled.' : 'This file could not be opened as a picture. Use a PNG or JPEG, or take a screenshot of the figure and paste it.'; if (f) { toast(t(problem)); problem = ''; } else drawStart(); }
  }
  async function reopen(key) {
    problem = ''; let r = null; try { r = await store.get(key); } catch { /* no storage */ }
    const figure = r && G.valid(r.f); if (!figure) { problem = r ? 'This figure is damaged and cannot be opened.' : 'This figure is not in this browser.'; await flush(); f = null; return start(); }
    try { await use(r.image, figure, key); } catch { problem = 'This figure is damaged and cannot be opened.'; f = null; return start(); }
  }
  async function example() {
    const figure = { ...G.empty(), name: 'Figure 2', kind: 'xy', err: 'se', y: EXAMPLE.map(m => ({ ...m })), now: { g: 0, time: '0 h' } }; figure.groups.forEach(g => { g.n = '40'; });
    try { const r = await fetch(new URL('graph-example.png', import.meta.url)); if (!r.ok) throw new Error('missing'); await use(await r.blob(), figure, fresh()); } catch { problem = 'The example could not load. Check your connection and try again.'; drawStart(); }
  }

  // ---- the first screen
  async function start() { try { list = await store.list(); } catch { list = []; } if (!f) drawStart(); }
  const file = (label, primary) => `<label class="btn file${primary ? ' primary' : ' sm'}">${T(label)}<input type="file" data-file accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,.json,application/json"></label>`;
  function drawStart() {
    host.innerHTML = `<section class="card gr gr-start"><h2>${T('Read numbers off a graph')}</h2><p class="hint">${T('For results a paper shows only in a figure. Open a picture of the graph, mark two numbers on its axis, then click the points.')}</p>
      <div class="gr-drop"><div class="tools">${file('Choose a picture', 1)}<button class="btn" type="button" data-act="example">${T('Example')}</button></div><p>${T('Or take a screenshot of the figure and paste it here with Ctrl+V. The picture stays in this browser.')}</p></div>
      <p class="cv-err gr-no" role="alert">${problem ? T(problem) : ''}</p>
      ${list.length ? `<h3>${T('Your figures')}</h3><ul class="gr-list">${list.map(r => `<li data-id="${esc(r.id)}"><b><bdi>${esc(r.name || t('No name'))}</bdi></b>${asking === r.id ? `<span>${T('Remove this figure and its points?')}</span><span class="tools"><button class="btn sm danger" type="button" data-act="remove-yes">${T('Remove')}</button><button class="btn sm quiet" type="button" data-act="remove-no">${T('Cancel')}</button></span>`
        : `<span class="tools"><button class="btn sm" type="button" data-act="open" aria-label="${esc(`${t('Open')}: ${r.name}`)}">${T('Open')}</button><button class="btn sm quiet" type="button" data-act="remove" aria-label="${esc(`${t('Remove')}: ${r.name}`)}">${T('Remove')}</button></span>`}</li>`).join('')}</ul>` : ''}</section>`;
  }

  // ---- the open figure
  const axisOK = () => { const s = G.scales(f); return !s.y.error && !s.x?.error; };
  const complete = i => G.complete(f, i), done = () => f.items.map((it, i) => [it, i]).filter(([it]) => complete(it));
  const placing = () => { if (step === 'plot') return null; const n = G.next(f); return step === 'axis' ? (n.axis ? n : null) : n.axis ? null : n; };
  function draw() {
    if (!f) return drawStart();
    host.innerHTML = `<section class="card gr"><div class="gr-top"><div class="f"><label for="gr-name">${T('Name of this figure')}</label><input id="gr-name" type="text" dir="auto" data-name maxlength="200" autocomplete="off" value="${esc(f.name)}"></div>
      <div class="tools"><button class="btn sm" type="button" data-act="back">${T('All figures')}</button><button class="btn sm" type="button" data-act="file">${T('Save to a file')}</button></div></div><p class="cv-err gr-save" role="status"></p>
      <ol class="gr-steps">${STEPS.map(([k, l], i) => `<li><button type="button" data-act="step" data-step="${k}"${k === step ? ' aria-current="step"' : ''}><i>${i + 1}</i>${T(l)}</button></li>`).join('')}</ol>
      <div class="gr-work"><div class="gr-fig"><p class="gr-ask" role="status"></p><div class="gr-view"><div class="gr-stage" tabindex="0" role="application" aria-label="${T('The figure. Press Enter to place a point, then move it with the arrow keys.')}"><div class="gr-in"><div class="gr-dots" aria-hidden="true"></div></div></div><canvas class="gr-lens" width="300" height="300" hidden aria-hidden="true"></canvas></div>
        <div class="gr-tools"></div></div><div class="gr-side"></div></div><div class="gr-out"></div></section>`;
    $('.gr-in').prepend(pic); size(); side(); results(); marks();
  }
  function size() { const i = $('.gr-in'); i.style.width = `${zoom * 100}%`; i.style.maxWidth = `${pic.width * 2 * zoom}px`; }
  const ICON = { up: 'M8 13V3M3.5 7.5L8 3l4.5 4.5', down: 'M8 3v10M3.5 8.5L8 13l4.5-4.5', left: 'M13 8H3M7.5 3.5L3 8l4.5 4.5', right: 'M3 8h10M8.5 3.5L13 8l-4.5 4.5', minus: 'M3 8h10', plus: 'M3 8h10M8 3v10' };
  const icon = (act, i, label, off) => `<button class="btn sm gr-i" type="button" data-act="${act}" aria-label="${T(label)}" title="${T(label)}"${off ? ' disabled' : ''}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${ICON[i]}"/></svg></button>`;
  function tools() {
    const n = placing(), bar = step === 'points' && n?.key && ['hi', 'lo'].includes(n.key) && f.err !== 'iqr';
    $('.gr-tools').innerHTML = `<span>${icon('zoom-out', 'minus', 'Make the figure smaller', zoom <= 1)}${icon('zoom-in', 'plus', 'Make the figure larger', zoom >= 4)}</span>${sel ? `<span>${['left', 'up', 'down', 'right'].map(d => icon(`nudge-${d}`, d, { left: 'Move the point left', up: 'Move the point up', down: 'Move the point down', right: 'Move the point right' }[d])).join('')}</span>` : ''}
      <button class="btn sm quiet" type="button" data-act="undo"${past.length ? '' : ' disabled'}>${T('Undo')}</button>${bar ? `<button class="btn sm" type="button" data-act="no-bar">${T('This one has no error bar')}</button>` : ''}`;
  }
  function ask() {
    const n = placing(), g = f.groups[n?.item !== undefined && f.items[n.item] ? f.items[n.item].g : f.now.g], time = f.items[n?.item]?.time || f.now.time; let s;
    if (step === 'plot') s = wanted().every(k => f[k]) ? ASK.next : ASK.plot; else if (step === 'axis') s = n ? ASK[n.axis + n.i] : axisOK() ? ASK.ready : ASK.typed; else s = n ? (n.key === 'm' && f.kind === 'bar' ? ASK.bar : n.key === 'hi' && f.ends === 1 && f.err !== 'iqr' ? ASK.one : ASK[n.key]) : ASK.y0;
    const text = t(s, { group: `\u2068${groupName(g)}\u2069${time ? `, \u2068${time}\u2069` : ''}` }), el = $('.gr-ask'); if (el.textContent !== text) el.textContent = text; $('.gr-stage').classList.toggle('on', !!n);
  }
  const spotOf = s => s && (s.axis ? f[s.axis][s.i] : f.items[s.item]?.p[s.key]);
  // The dots, the line of help and the numbers: everything a click or a nudge changes.
  function marks() {
    const dot = (s, p, kind) => p?.x === undefined ? '' : `<i class="gr-dot ${kind}${sel && JSON.stringify(s) === JSON.stringify(sel) ? ' on' : ''}" data-at="${esc(JSON.stringify(s))}" style="left:${p.x / pic.width * 100}%;top:${p.y / pic.height * 100}%"></i>`;
    if (!spotOf(sel)) sel = null;
    $('.gr-dots').innerHTML = [...(f.xon ? ['y', 'x'] : ['y']).flatMap(a => f[a].map((m, i) => dot({ axis: a, i }, m, 'ax'))), ...f.items.flatMap((it, item) => G.parts(f, it).map(key => dot({ item, key }, it.p[key], key === 'm' || key === 'med' ? 'mid' : 'end')))].join('');
    ask(); tools(); fill();
  }
  const select = (id, label, options, value, hint, bad) => `<div class="f"><label for="gr-${id}">${T(label)}</label><select id="gr-${id}" data-o="${id}"${bad ? ' aria-invalid="true"' : ''} aria-describedby="gr-${id}-e">${value ? '' : `<option value="">${T('Choose one')}</option>`}${options.map(([v, l]) => `<option value="${v}"${String(value) === v ? ' selected' : ''}>${T(l)}</option>`).join('')}</select>${hint ? `<small class="cv-hint">${T(hint)}</small>` : ''}<small class="cv-err" id="gr-${id}-e">${bad ? T('Choose one.') : ''}</small></div>`;
  const tick = (k, label) => `<label class="chk"><input type="checkbox" data-tick="${k}"${f[k] ? ' checked' : ''}> ${T(label)}</label>`;
  const wanted = () => ['kind', ...(f.kind === 'box' ? ['whisk'] : f.kind ? ['err'] : [])];
  function side() {
    const el = $('.gr-side');
    if (step === 'plot') {
      const opt = k => select(k, OPTIONS[k][0], OPTIONS[k][1], f[k], OPTIONS[k][2], tried.plot && !f[k]);
      el.innerHTML = `${wanted().map(opt).join('')}${f.kind && f.kind !== 'box' && ['sd', 'se', 'ci', 'unsure'].includes(f.err) ? opt('ends') : ''}${f.kind ? `<div class="gr-ticks">${f.kind === 'xy' ? tick('xon', 'Read the other axis too, such as time') : ''}${tick('tilt', 'The picture is tilted, like a crooked scan')}</div>` : ''}<button class="btn primary" type="button" data-act="to-axis">${T('Next: the axis')}</button>`;
    } else if (step === 'axis') {
      const row = (a, i) => `<div class="f gr-mark"><label for="gr-${a}${i}">${T(i ? 'Value of the second mark' : 'Value of the first mark')}</label><div><input id="gr-${a}${i}" type="text" dir="ltr" data-mark="${a}${i}" autocomplete="off" spellcheck="false" value="${esc(f[a][i]?.v ?? '')}" aria-describedby="gr-${a}${i}-e"><button class="btn sm quiet" type="button" data-act="again" data-at="${a}${i}">${T('Click again')}</button></div><small class="cv-err" id="gr-${a}${i}-e" data-err="${a}${i}"></small></div>`;
      const set = (a, title, log) => `<fieldset class="gr-set"><legend>${T(title)}</legend>${row(a, 0)}${row(a, 1)}<p class="cv-err gr-bad" data-bad="${a}" role="status"></p>${tick(log, 'This is a log scale, such as 1, 10, 100')}</fieldset>`;
      el.innerHTML = `${set('y', 'Axis with the values', 'log')}${f.xon ? set('x', 'Other axis', 'xlog') : ''}<button class="btn primary" type="button" data-act="to-points">${T('Next: the points')}</button>`; axisErrors();
    } else {
      el.innerHTML = `<div class="f"><label for="gr-g">${T('Group you are reading')}</label><select id="gr-g" data-now="g">${f.groups.map((g, i) => `<option value="${i}"${i === f.now.g && !adding ? ' selected' : ''}>${esc(groupName(g))}</option>`).join('')}<option value="+"${adding ? ' selected' : ''}>${T('Another group…')}</option></select></div>
        ${adding ? `<div class="f"><label for="gr-new">${T('Name of the group')}</label><div class="gr-mark"><div><input id="gr-new" type="text" dir="auto" data-new maxlength="80" autocomplete="off"><button class="btn sm" type="button" data-act="add-group">${T('Add')}</button></div></div></div>` : ''}
        <div class="f"><label for="gr-time">${T('Time point')}</label><input id="gr-time" type="text" dir="auto" data-now="time" maxlength="80" autocomplete="off" value="${esc(f.now.time)}" aria-describedby="gr-time-h"><small class="cv-hint" id="gr-time-h">${T('Such as 24 h. Leave it empty if there is only one.')}</small></div>
        <p class="cv-hint gr-keys">${T('A point in the wrong place? Drag it, or move it with the arrow keys.')}</p>`;
    }
  }
  function axisErrors() {
    if (step !== 'axis') return; const s = G.scales(f);
    for (const e of host.querySelectorAll('[data-mark]')) {
      const [a, i] = e.dataset.mark, v = f[a][i]?.v ?? '', x = readNumber(v), bad = x === null ? (tried.axis ? t('Type its value.') : '') : x === 'ambiguous' ? t('Is this a decimal or a thousand? Type {a} or {b}.', { a: v.trim().replace(',', '.'), b: v.trim().replace(',', '') }) : Number.isNaN(x) ? t('This is not a number.') : '';
      host.querySelector(`[data-err="${a}${i}"]`).textContent = bad; if (bad) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid');
    }
    for (const e of host.querySelectorAll('[data-bad]')) { const code = s[e.dataset.bad]?.error; e.textContent = AXIS[code] ? t(AXIS[code]) : ''; }
  }

  // ---- the numbers
  function results() {
    const l = done(), el = $('.gr-out'); if (!l.length) { el.innerHTML = ''; return; }
    const cell = (k, label, inner, cls = '') => `<td data-l="${T(label)}"${cls ? ` class="${cls}"` : ''}>${inner}</td>`, name = it => `${groupName(f.groups[it.g])}${it.time ? `, ${it.time}` : ''}`;
    el.innerHTML = `<h3>${T('What the graph shows')}</h3><div class="table-wrap scroll"><table class="grid gr-table"><thead><tr><th scope="col">${T('Group')}</th><th scope="col">${T('Time point')}</th>${f.xon ? `<th scope="col">${T('Other axis')}</th>` : ''}<th scope="col">${T('Read from the graph')}</th><th scope="col">${T('n')}</th><th scope="col">${T('Mean')}</th><th scope="col">${T('SD')}</th><th><span class="sr">${T('Remove')}</span></th></tr></thead><tbody>${
      l.map(([it, i]) => `<tr data-item="${i}">${cell('g', 'Group', `<select data-i="g" aria-label="${esc(`${t('Group')}: ${name(it)}`)}">${f.groups.map((g, j) => `<option value="${j}"${j === it.g ? ' selected' : ''}>${esc(groupName(g))}</option>`).join('')}</select>`)}${cell('t', 'Time point', `<input type="text" dir="auto" data-i="time" maxlength="80" autocomplete="off" aria-label="${esc(`${t('Time point')}: ${name(it)}`)}" value="${esc(it.time)}">`)}${f.xon ? cell('x', 'Other axis', '<span data-v="x" dir="ltr"></span>') : ''}${
        cell('r', 'Read from the graph', `<button type="button" class="gr-see" data-act="see" title="${T('Show its points')}" aria-label="${esc(`${t('Show its points')}: ${name(it)}`)}"><bdi dir="ltr" data-read></bdi></button>`)}${cell('n', 'n', `<input type="text" data-i="n" dir="ltr" inputmode="numeric" autocomplete="off" aria-label="${esc(`${t('n')}: ${groupName(f.groups[it.g])}`)}" value="${esc(f.groups[it.g].n)}">`, 'gr-n')}${cell('m', 'Mean', '<span data-v="mean" dir="ltr"></span>')}${cell('s', 'SD', '<span data-v="sd" dir="ltr"></span><small class="gr-need"></small>')
      }<td class="x"><button type="button" data-act="del" aria-label="${esc(`${t('Remove this reading')}: ${name(it)}`)}" title="${T('Remove this reading')}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button></td></tr>`).join('')}</tbody></table></div><div class="gr-notes" role="status"></div>
      <section class="gr-send" aria-label="${T('Add to the extraction table')}"><h3>${T('Add to the extraction table')}</h3><div class="cv-row">${[['study', 'Study', 'gr-studies'], ['outcome', 'Outcome', 'gr-outcomes'], ['place', 'Table or figure'], ['page', 'Page']].map(([k, label, dl]) => `<div class="f"><label for="gr-s-${k}">${T(label)}</label><input id="gr-s-${k}" type="text" dir="auto" data-s="${k}" maxlength="200" autocomplete="off"${dl ? ` list="${dl}" aria-describedby="gr-s-${k}-e"` : ''} value="${esc(f.to[k])}">${dl ? `<small class="cv-err" id="gr-s-${k}-e"></small>` : ''}</div>`).join('')}</div>
      <datalist id="gr-studies">${(kept?.studies || []).map(s => `<option value="${esc(s.name)}"></option>`).join('')}</datalist><datalist id="gr-outcomes">${(kept?.outcomes || []).filter(o => o.kind === 'mean').map(o => `<option value="${esc(o.name)}"></option>`).join('')}</datalist>
      <p class="cv-err gr-over" role="status"></p><div class="tools"><button class="btn primary" type="button" data-act="send">${T('Add to the extraction table')}</button><button class="btn" type="button" data-act="csv">${T('Download CSV')}</button><button class="btn quiet" type="button" data-act="table">${T('Open the extraction table')}</button></div></section>`;
  }
  function fill() {
    const l = done(), shown = [...host.querySelectorAll('tr[data-item]')]; if (shown.length !== l.length || shown.some((r, k) => +r.dataset.item !== l[k][1])) results(); if (!l.length) return;
    const twice = G.twice(f), notes = []; let per = 0;
    for (const [it, i] of l) {
      const r = G.measure(f, it), row = $(`tr[data-item="${i}"]`), s = r.show; per = Math.max(per, f.log ? 0 : r.per || 0);
      for (const e of row.querySelectorAll('[data-v]')) e.textContent = s[e.dataset.v] ?? '';
      row.querySelector('[data-read]').textContent = f.kind === 'box' ? G.BOX.map(k => s[k]).filter(x => x !== undefined).join(' | ') : `${s.m ?? ''}${s.hi === undefined ? '' : s.lo === undefined ? ` | ${s.hi}` : ` (${s.lo} – ${s.hi})`}`;
      const need = r.error === 'order' ? NEED.order : r.need ? NEED[r.need] : ''; row.querySelector('.gr-need').textContent = need ? t(need) : ''; row.classList.toggle('ck-on', !!r.flags.length || r.error === 'order' || twice.includes(i));
      for (const x of r.flags) notes.push(`<p class="cv-note warn"><b><bdi>${esc(groupName(f.groups[it.g]))}</bdi>${it.time ? `, <bdi>${esc(it.time)}</bdi>` : ''}</b> ${T(...x.text)}</p>`);
    }
    if (twice.length) notes.push(`<p class="cv-note warn gr-twice">${T('Some readings have the same group and time point. Change one of them before you add these to the table.')}</p>`);
    if (f.err === 'unsure' && f.kind !== 'box') notes.push(`<p class="cv-note">${T('Without knowing what the error bars show, there is no SD. Look in the methods, or ask the authors.')}</p>`);
    if (per) notes.push(`<p class="cv-note">${T('One pixel of this picture is worth {x}, so expect readings to be off by about that much. A sharper picture gives closer numbers.', { x: Number(per.toPrecision(2)) })}</p>`);
    const html = notes.join(''), box = $('.gr-notes'); if (box.innerHTML !== html) box.innerHTML = html;
    over();
  }
  function over() { const el = $('.gr-over'); if (!el) return; let n = 0; if (kept && f.to.study.trim() && f.to.outcome.trim()) n = take(kept, { ...f.to, rows: G.rows(f, t) }).replaced; el.textContent = n && !sent ? t('This replaces numbers already in the table: {n}.', { n }) : ''; }
  async function send() {
    const miss = ['study', 'outcome'].filter(k => !f.to[k].trim()); for (const k of ['study', 'outcome']) { const e = $(`[data-s="${k}"]`), bad = miss.includes(k); if (bad) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid'); $(`#gr-s-${k}-e`).textContent = bad ? t(k === 'study' ? 'Type the study’s name.' : 'Type the outcome’s name.') : ''; }
    if (miss.length) return $(`[data-s="${miss[0]}"]`).focus(); if (G.twice(f).length) return $('.gr-twice')?.scrollIntoView({ block: 'center' });
    const rows = G.rows(f, t); if (!rows.length) return toast(t('There is no finished reading to add yet.'));
    const src = Object.fromEntries(['place', 'page'].filter(k => f.to[k].trim()).map(k => [k, f.to[k].trim()])); later(); await flush();
    await table.take({ study: f.to.study.trim(), outcome: f.to.outcome.trim(), rows: rows.map(r => ({ ...r, src: { ...r.src, ...src, fig: id } })) }); kept = await table.read(); sent = true; over(); toast(t('Added to the extraction table.'));
  }

  // ---- the magnifier
  function lens(p) {
    const c = $('.gr-lens'); if (!c) return; if (!p || step === 'plot') { c.hidden = true; return; }
    const r = pic.getBoundingClientRect(), v = $('.gr-view').getBoundingClientRect(), k = Math.max(3, 3.5 * r.width / pic.width) * 2, n = 300 / k, x = c.getContext('2d'); c.hidden = false;
    x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 300); x.imageSmoothingEnabled = k < 12; x.drawImage(pic, p.x - n / 2, p.y - n / 2, n, n, 0, 0, 300, 300);
    x.strokeStyle = '#8c1c24'; x.lineWidth = 2; x.beginPath(); x.moveTo(150, 0); x.lineTo(150, 135); x.moveTo(150, 165); x.lineTo(150, 300); x.moveTo(0, 150); x.lineTo(135, 150); x.moveTo(165, 150); x.lineTo(300, 150); x.stroke();
    const px = r.left + p.x / pic.width * r.width - v.left, py = r.top + p.y / pic.height * r.height - v.top; c.classList.toggle('at-left', px > v.width / 2 || (px > v.width - 190 && py < 190));
  }
  const placeOf = e => { const r = pic.getBoundingClientRect(); return { x: Math.min(pic.width, Math.max(0, (e.clientX - r.left) / r.width * pic.width)), y: Math.min(pic.height, Math.max(0, (e.clientY - r.top) / r.height * pic.height)) }; };
  function put(p, byHand) {
    const n = placing(); if (!n) return; const g = f.now.time; change(() => G.place(f, p)); sel = n.axis ? { axis: n.axis, i: n.i } : { item: n.item, key: n.key };
    if (g !== f.now.time) { const e = $('[data-now="time"]'); if (e) e.value = f.now.time; } marks(); lens(p); axisErrors();
    if (n.axis && byHand && !matchMedia('(pointer:coarse)').matches) $(`[data-mark="${n.axis}${n.i}"]`)?.focus({ preventScroll: true });
  }
  function nudge(dx, dy) { if (!sel) return; change(() => { const p = spotOf(sel); p.x = Math.min(pic.width, Math.max(0, p.x + dx)); p.y = Math.min(pic.height, Math.max(0, p.y + dy)); }, `nudge ${JSON.stringify(sel)}`); const was = document.activeElement?.dataset?.act; marks(); axisErrors(); lens(spotOf(sel)); if (/^nudge/.test(was || '')) $(`[data-act="${was}"]`)?.focus(); }
  const goStep = (s, focus) => { step = s; adding = false; host.querySelectorAll('[data-step]').forEach(b => { if (b.dataset.step === s) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }); lens(null); side(); marks(); if (focus) $('.gr-ask').scrollIntoView({ block: 'nearest' }); };
  // The step asked for, or the first one before it that still needs something.
  function toStep(s) {
    if (s !== 'plot' && wanted().some(k => !f[k])) { tried.plot = true; goStep('plot'); return $('[aria-invalid]')?.focus(); }
    if (s === 'points' && !axisOK()) { tried.axis = true; goStep('axis'); return $('[aria-invalid]')?.focus(); }
    goStep(s, true);
  }

  // ---- events
  const ACT = {
    example, 'to-axis': () => toStep('axis'), 'to-points': () => toStep('points'), step: b => toStep(b.dataset.step), undo() { if (!past.length) return; f = JSON.parse(past.pop()); lastWhy = ''; later(); side(); results(); marks(); lens(null); $('[data-act="undo"]')?.focus(); },
    open: b => reopen(b.closest('[data-id]').dataset.id), remove(b) { asking = b.closest('[data-id]').dataset.id; drawStart(); $('[data-act="remove-no"]')?.focus(); }, 'remove-no'() { asking = null; drawStart(); },
    async 'remove-yes'() { const k = asking; asking = null; try { await store.remove(k); } catch { problem = 'This figure could not be removed. Try again.'; } await start(); },
    async back() { await flush(); f = null; problem = ''; await start(); $('[data-file]')?.focus(); },
    async file() { const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(image); }); save(`${(f.name || 'figure').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'figure'}.pooled.json`, JSON.stringify({ pooledFigure: 1, f, image: data }), 'application/json'); },
    csv: () => save('pooled-graph.csv', `\ufeff${G.toCSV(f, t)}`, 'text/csv'), table: () => go('table'), send,
    again(b) { const [a, i] = b.dataset.at; change(() => { f[a][i] = { v: f[a][i]?.v ?? '' }; }); marks(); axisErrors(); $('.gr-stage').focus(); }, 'no-bar'() { const n = G.next(f); change(() => { const it = f.items[n.item]; it.skip = true; delete it.p.hi; delete it.p.lo; }); marks(); },
    del(b) { const i = +b.closest('[data-item]').dataset.item; change(() => f.items.splice(i, 1)); sel = null; results(); marks(); ($(`tr[data-item] [data-act="del"]`) || $('.gr-stage')).focus(); },
    see(b) { const item = +b.closest('[data-item]').dataset.item, keys = G.parts(f, f.items[item]), at = sel?.item === item ? keys.indexOf(sel.key) : -1; sel = { item, key: keys[(at + 1) % keys.length] }; if (step !== 'points') goStep('points'); marks(); lens(spotOf(sel)); $('.gr-view').scrollIntoView({ block: 'nearest' }); $('.gr-stage').focus({ preventScroll: true }); },
    'add-group'() { const name = $('[data-new]').value.replace(/\s+/g, ' ').trim(); if (!name) return $('[data-new]').focus(); let i = f.groups.findIndex(g => groupName(g).toLowerCase() === name.toLowerCase()); change(() => { if (i < 0) i = f.groups.push({ name, n: '' }) - 1; G.turn(f, i); }); adding = false; side(); results(); marks(); $('[data-now="g"]').focus(); },
    'zoom-in': () => scale(1.5), 'zoom-out': () => scale(1 / 1.5), 'nudge-up': () => nudge(0, -.5), 'nudge-down': () => nudge(0, .5), 'nudge-left': () => nudge(-.5, 0), 'nudge-right': () => nudge(.5, 0),
  };
  function scale(k) { const s = $('.gr-stage'), cx = (s.scrollLeft + s.clientWidth / 2) / s.scrollWidth, cy = (s.scrollTop + s.clientHeight / 2) / s.scrollHeight, was = k > 1 ? 'zoom-in' : 'zoom-out'; zoom = Math.min(4, Math.max(1, zoom * k)); if (zoom < 1.1) zoom = 1; size(); s.scrollLeft = cx * s.scrollWidth - s.clientWidth / 2; s.scrollTop = cy * s.scrollHeight - s.clientHeight / 2; tools(); lens(null); ($(`[data-act="${was}"]:not([disabled])`) || s).focus(); }
  let drag = null, dragged = false;
  host.onclick = e => {
    const b = e.target.closest('button'); if (b?.dataset.act) return ACT[b.dataset.act]?.(b);
    if (!f || !e.target.closest('.gr-stage')) return; if (dragged) { dragged = false; return; }
    if (placing()) return put(placeOf(e), true); const d = e.target.closest('.gr-dot'); if (d && step !== 'plot') { sel = JSON.parse(d.dataset.at); marks(); lens(spotOf(sel)); }
  };
  host.onpointerdown = e => { dragged = false; const d = e.target.closest?.('.gr-dot'); if (d && step !== 'plot' && e.button === 0) drag = { s: JSON.parse(d.dataset.at), x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; };
  addEventListener('pointermove', e => {
    if (!f || !here()) return;
    if (drag && e.pointerId === drag.id) { if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return; if (!drag.on) { drag.on = true; sel = drag.s; lastWhy = ''; } e.preventDefault(); change(() => Object.assign(spotOf(sel), placeOf(e)), 'drag'); marks(); axisErrors(); return lens(spotOf(sel)); }
    if (e.pointerType === 'mouse' && e.target.closest?.('.gr-stage')) lens(placing() ? placeOf(e) : null);
  });
  const drop = () => { if (drag?.on) { dragged = true; lastWhy = ''; setTimeout(() => { dragged = false; }, 0); } drag = null; }; addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  host.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && e.target.closest?.('.gr-stage') && !e.relatedTarget?.closest?.('.gr-stage') && !drag) lens(null); });
  host.onkeydown = e => {
    if (e.target.closest('.gr-stage')) {
      const by = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key], far = e.shiftKey ? 5 : .5;
      if (by && sel) { e.preventDefault(); nudge(by[0] * far, by[1] * far); } else if (e.key === 'Enter') { e.preventDefault(); const p = spotOf(sel); put(p ? { x: p.x, y: p.y } : { x: pic.width / 2, y: pic.height / 2 }); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); ACT.undo(); $('.gr-stage').focus(); }
    } else if (e.key === 'Enter' && 'new' in e.target.dataset) { e.preventDefault(); ACT['add-group'](); } else if (e.key === 'Enter' && e.target.dataset.mark && !e.isComposing) { e.preventDefault(); if (axisOK()) toStep('points'); }
  };
  host.oninput = e => {
    const d = e.target.dataset, v = e.target.value; if (!f || e.target.tagName === 'SELECT' || e.target.type === 'checkbox' || e.target.type === 'file') return;
    if ('name' in d) change(() => { f.name = v; }, 'name'); else if (d.mark) { const [a, i] = d.mark; change(() => { (f[a][i] ??= { v: '' }).v = v; }, d.mark); ask(); fill(); if (axisOK()) axisErrors(); }
    else if (d.now === 'time') change(() => { f.now.time = v; const n = G.next(f), it = f.items[n.item]; if (it && it.g === f.now.g) it.time = v; }, 'time'), ask(); else if (d.s) { change(() => { f.to[d.s] = v; }, d.s); over(); }
    else if (d.i === 'time') { change(() => { f.items[+e.target.closest('[data-item]').dataset.item].time = v; }, 'item time'); fill(); }
    else if (d.i === 'n') { const g = f.items[+e.target.closest('[data-item]').dataset.item].g; change(() => { f.groups[g].n = v; }, `n${g}`); for (const r of host.querySelectorAll('tr[data-item]')) if (f.items[+r.dataset.item].g === g) { const i = r.querySelector('[data-i="n"]'); if (i !== e.target) i.value = v; } fill(); }
  };
  host.onchange = e => {
    const d = e.target.dataset, v = e.target.value; if ('file' in d) { const x = e.target.files[0]; e.target.value = ''; if (x) read(x); return; } if (!f) return;
    if (d.o) { change(() => { f[d.o] = d.o === 'ends' ? +v : v; if (d.o === 'kind') { tried.plot = false; f.ends = v === 'bar' ? 1 : 2; if (v !== 'xy') f.xon = false; } }); side(); results(); marks(); $(`[data-o="${d.o}"]`)?.focus(); }
    else if (d.tick) { change(() => { f[d.tick] = e.target.checked; }); side(); results(); marks(); $(`[data-tick="${d.tick}"]`)?.focus(); }
    else if (d.now === 'g') { if (v === '+') { adding = true; side(); return $('[data-new]').focus(); } adding = false; change(() => G.turn(f, +v)); side(); marks(); $('[data-now="g"]').focus(); }
    else if (d.i === 'g') { const i = +e.target.closest('[data-item]').dataset.item; change(() => { f.items[i].g = +v; }); results(); marks(); $(`tr[data-item="${i}"] [data-i="g"]`).focus(); } else if (d.mark) axisErrors();
  };
  document.addEventListener('paste', e => { if (!here()) return; const x = [...(e.clipboardData?.files || [])].find(x => PICTURE.test(x.type)); if (x) { e.preventDefault(); read(x); } });
  host.ondragover = e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); host.classList.add('gr-over-it'); } }; host.ondragleave = () => host.classList.remove('gr-over-it');
  host.ondrop = e => { host.classList.remove('gr-over-it'); const x = e.dataTransfer?.files?.[0]; if (x) { e.preventDefault(); read(x); } };
  return {
    // key: a figure to open, from a source in the extraction table.
    async show(key) { if (key && key !== id) return reopen(key); if (key && f) return; if (!f) return start(); try { kept = await table.read(); } catch { /* keep the last one */ } results(); marks(); },
    redraw: () => draw(),
  };
}
// Where 0 and 10 lie on the axis of the example (tools/graph/figures.R).
const EXAMPLE = [{ x: 83.6, y: 405.3, v: '0' }, { x: 83.6, y: 33.9, v: '10' }];
