// The Graph Reader page: open a picture of a graph, mark its axis, click its points,
// and send the numbers to the extraction table. The sums are in graph.js; graph-store.js keeps the figures.
import { initOwn, ownStore } from './own-page.js';
import { median } from './patients.js';
import * as G from './graph.js';
import { riskTable, match, hueOf } from './at-risk.js';
import { readNumber } from './convert-page.js';
import { take } from './extract.js';
import { toCanvas } from './graph-store.js';
import { UNITS, split, write } from './time-unit.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STEPS = [['plot', 'The plot'], ['axis', 'The axis'], ['points', 'The points']];
const OPTIONS = {
  kind: ['What kind of plot is it?', [['xy', 'Points or lines'], ['bar', 'Bars'], ['box', 'Box plot'], ['km', 'Survival curves (Kaplan-Meier)']]],
  dir: ['What does the curve show?', [['down', 'Survival, going down from 100%'], ['up', 'Events, going up from 0%']]],
  err: ['What do the error bars show?', [['sd', 'SD'], ['se', 'SE (also called SEM)'], ['ci', '95% CI'], ['iqr', 'IQR, around a median'], ['unsure', 'The paper does not say'], ['none', 'There are no error bars']], 'Look under the figure or in the methods. An SE taken for an SD makes a study look far more certain than it is.'],
  ends: ['How much of each bar can you see?', [['2', 'Both ends'], ['1', 'One end']]],
  whisk: ['What do the whiskers show?', [['range', 'The lowest and highest value'], ['other', 'Something else, or the paper does not say']], 'If there are separate dots beyond the whiskers, choose “Something else”. Pooled then uses only the box.'],
};
const ASK = {
  y0: 'Click a mark on the axis with the values, such as its lowest number.', y1: 'Now click another mark on the same axis, as far from the first as you can.',
  x0: 'Now the other axis: click a mark on it, such as 0.', x1: 'Click another mark on that axis, far from the first.', typed: 'Type the value of each mark.', ready: 'The axis is set. Go on to the points.', plot: 'First, say what kind of plot this is.', next: 'Check the answers, then go on to the axis.',
  m: '{group}: click the point, at its centre.', bar: '{group}: click the end of the bar, without its error bar.', hi: '{group}: click the upper end of the error bar.', one: '{group}: click the end of the error bar.', lo: '{group}: click the lower end of the error bar.',
  min: '{group}: click the end of the lower whisker.', q1: '{group}: click the lower edge of the box.', med: '{group}: click the line inside the box.', q3: '{group}: click the upper edge of the box.', max: '{group}: click the end of the upper whisker.',
  line: '{group}: click the line, at a place where it is clear of other lines.', mend: '{group}: drag a point to move it, or click where one is missing.', pen: '{group}: drag along the right line, from where the error starts to where it ends.', draw: '{group}: drag along the line, from its start to its end.', drawn: '{group}: drag on to finish the line, or draw a part again. Then choose the next group.', drop: '{group}: click the bottom of each drop, from left to right, then the end of the line.', traced: 'Check that each coloured line follows its curve. The results are below.',
};
const AXIS = { same: 'The two marks have the same value.', log: 'A log scale has no 0 or negative values.', close: 'The two marks are too close together. Click one further away.', level: 'The two marks are not on the same axis. Click one of them again.' };
// The methods for a hazard ratio from two curves (Tierney 2007): a name, and what it does.
const WAYS = {
  km: ['Patients rebuilt from the curves', 'The method of Guyot 2012: the curves and the numbers at risk are turned back into a list of patients, each with a time and with or without the event. A Cox model on that list gives the HR.'],
  11: ['Curves and numbers at risk', 'Method 11 (Williamson 2002): the numbers at risk show how many people left between two times, so the curves give the events. V comes from the numbers at risk.'],
  12: ['The same, with V from the events', 'Method 12 (Williamson 2002): as method 11, but V comes from the events in each group alone.'],
  10: ['Curves and length of follow-up', 'Method 10 (Parmar 1998): people are taken to leave at a steady rate between the shortest and the longest follow-up.'],
};
const NEED = { n: 'Type n', err: 'Not known', order: 'Out of order: click again' };
// What each place in a reading is, in the list of points.
const SPOT = { m: 'Point', hi: 'Upper end', lo: 'Lower end', min: 'Minimum', q1: 'Q1', med: 'Median', q3: 'Q3', max: 'Maximum' };
const PICK = ['Pick the first mark on the figure', 'Pick the second mark on the figure'];
const spotName = (f, k) => k === 'm' && f.kind === 'bar' ? 'Bar' : k === 'm' && f.err === 'iqr' ? 'Median' : k === 'hi' && f.ends === 1 && f.err !== 'iqr' ? 'Error bar' : SPOT[k];
// The magnifier: how many times larger than the figure on the screen, and the colour of its centre. Kept in this browser for every figure.
const TIMES = [5, 10, 15, 20], CENTRES = [['#d1121b', 'Red'], ['#0a5aa8', 'Blue'], ['#0a8f3c', 'Green'], ['#f07c00', 'Orange'], ['#e5007d', 'Pink']], GLASS = 'pooled.magnifier';
const glass = () => { let g = null; try { g = JSON.parse(localStorage.getItem(GLASS)); } catch { /* storage unavailable */ } return { times: TIMES.includes(g?.times) ? g.times : 5, colour: /^#[0-9a-f]{6}$/.test(g?.colour) ? g.colour : CENTRES[0][0] }; };
const PICTURE = /^image\/(png|jpeg|webp|gif|bmp|avif)$/;

// host: the element to fill. t: translate. toast: a short message. openTable(): go to the extraction table. save(name, data, type): download a file.
// copy(text): put text on the clipboard. store: { list, get, put, remove } keeps the figures. table: { read, take } is the extraction table (both async); take gives false when nothing was added, because someone has to sign in first.
// own: gives where the values of someone's own curves are kept (own-page.js). words(canvas, y): the words printed below y (at-risk.js, readWords); without it the numbers at risk are only typed.
export function initGraph({ host, t, note = () => '', toast, openTable, save, store, table, copy, own = () => ownStore(), words: ocr = null }) {
  const T = (s, v) => esc(t(s, v)), $ = s => host.querySelector(s);
  let f = null, id = null, image = null, pic = null;   // the open figure, its key in the store, its file, and the picture on a canvas
  let step = 'plot', sel = null, zoom = 1, tried = {}, problem = '', list = [], asking = null, kept = null, sent = false, past = [], timer = 0, unsaved = false, turn = 0, mag = glass(), looked = null, yours = null, alone = false, reading = '', tried1 = null, mend = '', way = null;   // mend: how the line of this group is being corrected, 'points' or 'pen'. way: the places the pen has passed.
  // yours: your own curve, beside the open figure or, when alone, without one
  const groupName = g => ['Intervention', 'Control'].includes(g.name) ? t(g.name) : g.name;

  const me = host.graph = {}, here = () => host.graph === me && !!host.offsetParent;   // only the newest reader in this place listens to the whole page

  // ---- saving
  // → whether everything is saved.
  async function flush() {
    if (!f || (!timer && !unsaved)) return true; clearTimeout(timer); timer = 0; const r = { id, name: f.name, changed: Date.now(), image, f: structuredClone(f) }; let bad = false; try { await store.put(r); } catch { bad = true; } unsaved = bad;
    const el = $('.gr-save'); if (el) el.textContent = bad ? t('This browser could not save the figure. Use “Save to a file” to keep it.') : ''; return !bad;
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(flush, 300); };
  addEventListener('pagehide', flush);
  // Every change goes through here. Nudges of one point count as one step for Undo.
  let lastWhy = '';
  function change(fn, why = '') { if (!why || why !== lastWhy) { past.push(JSON.stringify(f)); if (past.length > 200) past.shift(); } lastWhy = why; fn(); sent = false; later(); }

  // ---- opening a figure
  const stepOf = () => !f.kind || !wanted().every(answer) ? 'plot' : axisOK() ? 'points' : 'axis';
  async function use(blob, figure, key) {
    const mine = ++turn, c = await toCanvas(blob); if (mine !== turn) return;
    await flush(); yours?.flush(); alone = false; [f, id, image, pic, sel, zoom, tried, problem, past, lastWhy, sent, looked, reading, tried1, mend, way] = [figure, key, blob, c, null, 1, {}, '', [], '', false, null, '', null, '', null]; unsaved = false; step = stepOf(); f.to ??= { study: '', outcome: '', place: /fig|şek|شكل/i.test(f.name) ? f.name : '', page: '' };
    try { kept = await table.read(); } catch { kept = null; } draw();
  }
  const fresh = () => crypto.randomUUID?.() || `f${Date.now()}`;
  async function read(file) {
    problem = ''; if (!(await flush())) return toast(t('This browser could not save the figure. Use “Save to a file” to keep it.'));   // the open figure comes first
    try {
      if (/json/.test(file.type) || /\.json$/i.test(file.name)) {
        const d = JSON.parse(await file.text()), m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(d.image || ''), figure = d.pooledFigure === 1 && G.valid(d.f); if (!figure || !m || !PICTURE.test(m[1])) throw new Error('file');
        await use(new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }), figure, fresh()); return later();
      }
      if (!PICTURE.test(file.type)) throw new Error('kind');
      const figure = G.empty(); figure.name = file.name && !/^image\.\w+$/i.test(file.name) ? file.name.replace(/\.\w+$/, '').slice(0, 200) : t('Pasted figure');
      try { const arms = (await table.read())?.arms; if (arms?.length) figure.groups = arms.map(a => ({ name: a.name, n: '' })); } catch { /* the usual two groups will do */ }
      await use(file, figure, fresh()); later();   // kept before anything is marked, too
    } catch (e) { problem = e.message === 'file' || e instanceof SyntaxError ? 'This is not a figure saved by Pooled.' : 'This file could not be opened as a picture. Use a PNG or JPEG, or take a screenshot of the figure and paste it.'; if (f || alone) { toast(t(problem)); problem = ''; } else drawStart(); }
  }
  async function reopen(key) {
    problem = ''; let r = null; try { r = await store.get(key); } catch { /* no storage */ }
    const figure = r && G.valid(r.f); if (!figure) { problem = r ? 'This figure is damaged and cannot be opened.' : 'This figure is not in this browser.'; await flush(); f = null; return start(); }
    try { await use(r.image, figure, key); } catch { problem = 'This figure is damaged and cannot be opened.'; f = null; return start(); }
  }
  async function example(b) {
    const curves = b?.dataset.eg === 'km', figure = curves ? { ...G.empty(), name: 'Moertel 1990', kind: 'km', xon: true, unit: 'months', ...structuredClone(CURVES) } : { ...G.empty(), name: 'Proudfoot 2003', kind: 'xy', err: 'se', y: EXAMPLE.map(m => ({ ...m })), groups: [{ name: 'Beat the Blues', n: '27' }, { name: 'Usual care', n: '25' }], unit: 'months', now: { g: 0, time: write('0', 'months') } };
    try { const r = await fetch(new URL(curves ? 'km-example.png' : 'graph-example.png', import.meta.url)); if (!r.ok) throw new Error('missing'); await use(await r.blob(), figure, fresh()); } catch { problem = 'The example could not load. Check your connection and try again.'; drawStart(); }
  }

  // ---- the first screen
  async function start() { try { list = await store.list(); } catch { list = []; } if (!f) drawStart(); }
  const file = (label, primary) => `<label class="btn file${primary ? ' primary' : ' sm'}">${T(label)}<input type="file" data-file accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,.json,application/json"></label>`;
  // "New figure", beside "All figures": opens another one without leaving this page. What is open stays under "All figures".
  const newButton = () => `<button class="btn sm" type="button" data-act="new" aria-expanded="false" aria-controls="gr-new-fig">${T('New figure')}</button>`;
  const newBox = () => `<div class="gr-drop gr-new" id="gr-new-fig" hidden><div class="tools">${file('Choose a picture', 1)}<button class="btn quiet" type="button" data-act="new">${T('Cancel')}</button></div><p>${T('Or take a screenshot of the figure and paste it here with Ctrl+V. The picture stays in this browser.')}${f ? ` ${T('The figure you have open is kept under “All figures”.')}` : ''}</p></div>`;
  function drawAlone() {
    host.innerHTML = `<section class="card gr"><div class="tools gr-back"><button class="btn sm" type="button" data-act="back">${T('All figures')}</button>${newButton()}</div>${newBox()}<div class="own"></div></section>`;
    yours = initOwn({ el: $('.own'), key: '', t, save, copy, toast, store: own });
  }
  function drawStart() {
    if (alone) return drawAlone();
    host.innerHTML = `<section class="card gr gr-start"><h2>${T('Open a figure')}</h2><p class="hint">${T('Open a picture of the graph, mark two numbers on its axis, then click the points. Survival curves can be followed by their colour.')}</p>
      <div class="gr-drop"><div class="tools">${file('Choose a picture', 1)}<button class="btn" type="button" data-act="example">${T('Example')}</button><button class="btn" type="button" data-act="example" data-eg="km">${T('Example: survival curves')}</button></div><p>${T('Or take a screenshot of the figure and paste it here with Ctrl+V. The picture stays in this browser.')}</p></div>
      <p class="gr-alone">${T('Do you have the values and not a picture?')} <button class="btn sm" type="button" data-act="alone">${T('Draw a Kaplan-Meier curve')}</button></p>
      <p class="cv-err gr-no" role="alert">${problem ? T(problem) : ''}</p>
      ${list.length ? `<h3>${T('Your figures')}</h3><ul class="gr-list">${list.map(r => `<li data-id="${esc(r.id)}"><b><bdi>${esc(r.name || t('No name'))}</bdi></b>${asking === r.id ? `<span>${T('Remove this figure and its points?')}</span><span class="tools"><button class="btn sm danger" type="button" data-act="remove-yes">${T('Remove')}</button><button class="btn sm quiet" type="button" data-act="remove-no">${T('Cancel')}</button></span>`
        : `<span class="tools"><button class="btn sm" type="button" data-act="open" aria-label="${esc(`${t('Open')}: ${r.name}`)}">${T('Open')}</button><button class="btn sm quiet" type="button" data-act="remove" aria-label="${esc(`${t('Remove')}: ${r.name}`)}">${T('Remove')}</button></span>`}</li>`).join('')}</ul>` : ''}</section>`;
  }

  // ---- the open figure
  const axisOK = () => { const s = G.scales(f); return !s.y.error && !s.x?.error; };
  const complete = i => G.complete(f, i), done = () => G.readings(f).filter(r => complete(r.item)).map(r => [r.item, r.i, r.label]);
  const isKM = () => f.kind === 'km', read1 = g => !!f.km.curves[g]?.length, mending = () => !f || !isKM() || step !== 'points' ? '' : read1(f.now.g) ? mend || { hand: 'points', pen: 'pen' }[f.km.pick] || '' : f.km.pick === 'pen' ? 'pen' : '', answer = k => k === 'dir' ? f.km?.dir : f[k];
  const placing = () => { if (step === 'plot') return null; const n = G.next(f); if ('curve' in n) return step === 'points' && (mending() || !read1(n.curve)) ? n : null; return step === 'axis' ? (n.axis ? n : null) : n.axis ? null : n; };
  function draw() {
    if (!f) return drawStart();
    host.innerHTML = `<section class="card gr"><div class="gr-top"><div class="f"><label for="gr-name">${T('Name of this figure')}</label><input id="gr-name" type="text" dir="auto" data-name maxlength="200" autocomplete="off" value="${esc(f.name)}"></div>
      <div class="tools"><button class="btn sm" type="button" data-act="back">${T('All figures')}</button>${newButton()}<button class="btn sm" type="button" data-act="file">${T('Save to a file')}</button></div></div>${newBox()}<p class="cv-err gr-save" role="status"></p>
      <ol class="gr-steps">${STEPS.map(([k, l], i) => `<li><button type="button" data-act="step" data-step="${k}"${k === step ? ' aria-current="step"' : ''}><i>${i + 1}</i><span>${T(l)}</span></button></li>`).join('')}</ol>
      <div class="gr-work"><div class="gr-fig"><p class="gr-ask" role="status"></p><div class="gr-view"><div class="gr-stage" tabindex="0" role="application" aria-label="${T('The figure. Press Enter to place a point, then move it with the arrow keys.')}"><div class="gr-in"><svg class="gr-lines" aria-hidden="true" preserveAspectRatio="none"></svg><div class="gr-ats" aria-hidden="true"></div><div class="gr-dots" aria-hidden="true"></div></div></div><canvas class="gr-lens" width="360" height="360" hidden aria-hidden="true"></canvas></div>
        <div class="gr-tools"></div><div class="gr-mag" hidden></div></div><div class="gr-side"></div></div><div class="gr-out"></div><div class="own" hidden></div></section>`;
    yours = null;
    $('.gr-in').prepend(pic); size(); glassTools(); side(); results(); marks();
  }
  function size() { const i = $('.gr-in'); i.style.width = `${zoom * 100}%`; i.style.maxWidth = `${pic.width * 2 * zoom}px`; }
  const ICON = { up: 'M8 13V3M3.5 7.5L8 3l4.5 4.5', down: 'M8 3v10M3.5 8.5L8 13l4.5-4.5', left: 'M13 8H3M7.5 3.5L3 8l4.5 4.5', right: 'M3 8h10M8.5 3.5L13 8l-4.5 4.5', minus: 'M3 8h10', plus: 'M3 8h10M8 3v10' };
  const icon = (act, i, label, off) => `<button class="btn sm gr-i" type="button" data-act="${act}" aria-label="${T(label)}" title="${T(label)}"${off ? ' disabled' : ''}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${ICON[i]}"/></svg></button>`;
  function tools() {
    const n = placing(), bar = step === 'points' && n?.key && ['hi', 'lo'].includes(n.key) && f.err !== 'iqr';
    const point = sel && 'curve' in sel;
    $('.gr-tools').innerHTML = `<span>${icon('zoom-out', 'minus', 'Make the figure smaller', zoom <= 1)}${icon('zoom-in', 'plus', 'Make the figure larger', zoom >= 4)}</span>${sel ? `<span>${['left', 'up', 'down', 'right'].map(d => icon(`nudge-${d}`, d, { left: 'Move the point left', up: 'Move the point up', down: 'Move the point down', right: 'Move the point right' }[d])).join('')}</span>` : ''}
      <button class="btn sm quiet" type="button" data-act="undo"${past.length ? '' : ' disabled'}>${T('Undo')}</button>${bar ? `<button class="btn sm" type="button" data-act="no-bar">${T('This one has no error bar')}</button>` : ''}${point ? `<button class="btn sm" type="button" data-act="drop-point">${T('Remove this point')}</button><button class="btn sm" type="button" data-act="drop-after">${T('Remove the points after it')}</button>` : ''}`;
  }
  // The magnifier's settings. They stay the same from one figure to the next.
  function glassTools() {
    const own = !CENTRES.some(([c]) => c === mag.colour);
    $('.gr-mag').innerHTML = `<div role="group" aria-labelledby="gr-mag-t"><span id="gr-mag-t">${T('Magnifier')}</span><div class="seg" dir="ltr">${TIMES.map(x => `<button type="button" data-act="mag" data-x="${x}" aria-pressed="${x === mag.times}">${x}×</button>`).join('')}</div></div>
      <div role="group" aria-labelledby="gr-mag-c"><span id="gr-mag-c">${T('Colour of its centre')}</span><div class="gr-cols">${CENTRES.map(([c, l]) => `<button type="button" class="gr-col" data-act="centre" data-c="${c}" style="--c:${c}" aria-pressed="${c === mag.colour}" aria-label="${T(l)}" title="${T(l)}"></button>`).join('')}<label class="gr-col any${own ? ' on' : ''}" style="--c:${mag.colour}" title="${T('Another colour')}"><input type="color" data-centre value="${mag.colour}" aria-label="${T('Another colour')}"></label></div></div>`;
  }
  function setGlass(o) {
    Object.assign(mag, o); try { localStorage.setItem(GLASS, JSON.stringify(mag)); } catch { /* fine */ }
    const own = !CENTRES.some(([c]) => c === mag.colour); for (const b of host.querySelectorAll('[data-act="mag"]')) b.setAttribute('aria-pressed', +b.dataset.x === mag.times); for (const b of host.querySelectorAll('[data-act="centre"]')) b.setAttribute('aria-pressed', b.dataset.c === mag.colour);
    const e = $('[data-centre]'); e.value = mag.colour; e.parentElement.classList.toggle('on', own); e.parentElement.style.setProperty('--c', mag.colour); lens(spotOf(sel) || looked || { x: pic.width / 2, y: pic.height / 2 });
  }
  function ask() {
    const n = placing(), g = f.groups[n?.item !== undefined && f.items[n.item] ? f.items[n.item].g : f.now.g], time = f.items[n?.item]?.time || f.now.time; let s;
    if (step === 'plot') s = wanted().every(answer) ? ASK.next : ASK.plot; else if (step === 'axis') s = n ? ASK[n.axis + n.i] : axisOK() ? ASK.ready : ASK.typed; else if (isKM()) s = !axisOK() ? ASK.y0 : !n ? ASK.traced : mend && mending() ? ASK[mend === 'pen' ? 'pen' : 'mend'] : f.km.pick === 'hand' ? ASK.drop : f.km.pick === 'pen' ? read1(f.now.g) ? ASK.drawn : ASK.draw : ASK.line; else s = n ? (n.key === 'm' && f.kind === 'bar' ? ASK.bar : n.key === 'hi' && f.ends === 1 && f.err !== 'iqr' ? ASK.one : ASK[n.key]) : ASK.y0;
    const text = t(s, { group: `\u2068${groupName(g)}\u2069${time ? `, \u2068${time}\u2069` : ''}` }), el = $('.gr-ask'); if (el.textContent !== text) el.textContent = text; $('.gr-stage').classList.toggle('on', !!n); $('.gr-stage').classList.toggle('pen', mending() === 'pen');
  }
  const spotOf = s => s && (s.axis ? f[s.axis][s.i] : 'curve' in s ? f.km?.curves[s.curve]?.[s.i] : f.items[s.item]?.p[s.key]);
  // The dots, the line of help and the numbers: everything a click or a nudge changes.
  function marks() {
    const dot = (s, p, kind, tag = '') => p?.x === undefined ? '' : `<i class="gr-dot ${kind}${sel && JSON.stringify(s) === JSON.stringify(sel) ? ' on' : ''}" data-at="${esc(JSON.stringify(s))}" style="left:${p.x / pic.width * 100}%;top:${p.y / pic.height * 100}%">${tag}</i>`;
    // The label stands on the left for one group and on the right for the next, so that two lines close together stay readable.
    const wide = pic.getBoundingClientRect().width || pic.width, tag = (r, s, p, head) => { if (!p) return ''; const x = p.x / pic.width * wide, room = sel?.item === r.i && sel.key === s.key ? 84 : 34, right = x < room || (r.item.g % 2 === 1 && x < wide - 84); return `<b class="gr-tag${right ? ' right' : ''}${head ? ' head' : ''}">${r.label}${s.value === null ? '' : `<span> ${esc(s.value.replace('-', '−'))}</span>`}</b>`; };
    if (spotOf(sel)?.x === undefined) sel = null;   // a mark waiting to be clicked again has a value but no place
    const by = isKM() && step === 'points';
    $('.gr-dots').innerHTML = [...(f.xon ? ['y', 'x'] : ['y']).flatMap(a => f[a].map((m, i) => dot({ axis: a, i }, m, `ax ${a}`))), ...(by ? f.km.curves.flatMap((c, g) => { const odd = new Set(G.strays(f, g).flatMap(x => x.i)), hand = mending() === 'points' && g === f.now.g; return (c || []).map((p, i) => hand || odd.has(i) || p.off ? dot({ curve: g, i }, p, `step${p.off ? ' off' : odd.has(i) ? ' odd' : ''}`) : ''); }) : []), ...(isKM() ? [] : G.readings(f)).flatMap(r => { const mid = r.spots.find(s => ['m', 'med'].includes(s.key) && r.item.p[s.key]) || r.spots.find(s => r.item.p[s.key]); return r.spots.map(s => dot({ item: r.i, key: s.key }, r.item.p[s.key], s.key === 'm' || s.key === 'med' ? 'mid' : 'end', tag(r, s, r.item.p[s.key], s === mid))); })].join('');
    for (const b of host.querySelectorAll('.gr-pick')) { const s = JSON.parse(b.dataset.at); b.disabled = spotOf(s)?.x === undefined; if (b.dataset.at === JSON.stringify(sel)) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
    $('.gr-mag').hidden = step === 'plot'; lines(); ask(); tools(); points(); fill();
  }
  const least = () => isKM() ? 2 : 1;   // a hazard ratio compares two groups
  // The list beside the figure: each group with its letter and its name, and the value of every point under it.
  function points() {
    const el = $('.gr-pts-l'); if (!el) return; const all = isKM() ? [] : G.readings(f);
    const spot = (r, s) => { const p = r.item.p[s.key], on = sel?.item === r.i && sel.key === s.key; return `<button type="button" data-act="pick" data-at="${esc(JSON.stringify({ item: r.i, key: s.key }))}"${on ? ' aria-current="true"' : ''}${p ? '' : ' disabled'}><small>${T(spotName(f, s.key))}</small><b dir="ltr">${s.value === null ? '–' : esc(s.value.replace('-', '−'))}</b></button>`; };
    const html = f.groups.map((g, i) => `<div class="gr-ln"><div class="gr-ln-h">${isKM() ? `<label class="gr-let" style="--l:${G.colour(f, i)}" title="${T('Colour of {letter}', { letter: G.letter(i) })}">${G.letter(i)}<input type="color" data-gcol="${i}" value="${G.colour(f, i)}" aria-label="${T('Colour of {letter}', { letter: G.letter(i) })}"></label>` : `<b class="gr-let">${G.letter(i)}</b>`}<input type="text" dir="auto" data-gname="${i}" maxlength="80" autocomplete="off" aria-label="${T('Name of {letter}', { letter: G.letter(i) })}" aria-describedby="gr-gn${i}" value="${esc(groupName(g))}">${f.groups.length > least() ? `<button class="gr-x" type="button" data-act="drop-group" data-g="${i}" aria-label="${T('Remove {letter}', { letter: G.letter(i) })}" title="${T('Remove {letter}', { letter: G.letter(i) })}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button>` : ''}</div><small class="cv-err" id="gr-gn${i}" role="status"></small>${
      all.filter(r => r.item.g === i).map(r => `<div class="gr-rd" role="group" aria-label="${esc(`${r.label}${r.item.time ? `, ${r.item.time}` : ''}`)}"><p><b dir="ltr">${r.label}</b>${r.item.time ? ` <bdi>${esc(r.item.time)}</bdi>` : ''}</p><div class="gr-vals">${r.spots.map(s => spot(r, s)).join('')}${f.xon ? `<span><small>${T('Other axis')}</small><b dir="ltr">${r.x === null ? '–' : esc(r.x.replace('-', '−'))}</b></span>` : ''}</div></div>`).join('')}</div>`).join('');
    if (el.was !== html) { const at = el.scrollTop; el.innerHTML = el.was = html; el.scrollTop = at; }
    const on = el.querySelector('[aria-current]')?.closest('.gr-rd'); if (on && el.scrollHeight > el.clientHeight) { const a = on.getBoundingClientRect(), b = el.getBoundingClientRect(); if (a.top < b.top) el.scrollTop += a.top - b.top; else if (a.bottom > b.bottom) el.scrollTop += a.bottom - b.bottom; }
  }
  const same = (g, name) => [groupName(g), g.name].some(n => n.toLowerCase() === name.toLowerCase()), badName = (v, i) => !v ? 'Type a name.' : f.groups.some((g, j) => j !== i && same(g, v)) ? 'Another group has this name.' : '';
  // A new name shows everywhere at once. An empty one, or one another group has, is not kept.
  function rename(e) {
    const i = +e.dataset.gname, v = e.value.replace(/\s+/g, ' ').trim(), bad = badName(v, i);
    $(`#gr-gn${i}`).textContent = bad ? t(bad) : ''; if (bad) { e.setAttribute('aria-invalid', 'true'); return; } e.removeAttribute('aria-invalid');
    change(() => { f.groups[i].name = ['Intervention', 'Control'].find(n => t(n) === v) || v; }, `name${i}`); const o = $(`#gr-g option[value="${i}"]`); if (o) o.textContent = option(f.groups[i], i); ask(); tools(); results(); fill();
  }
  const option = (g, i) => `${G.letter(i)}: \u2068${groupName(g)}\u2069`;
  function lines() {
    const by = isKM() && step === 'points', svg = $('.gr-lines'); svg.setAttribute('viewBox', `0 0 ${pic.width} ${pic.height}`); svg.innerHTML = by ? f.km.curves.map((c, g) => c?.length ? `<path style="stroke:${G.colour(f, g)}" d="${stairs(c.filter(p => !p.off))}"/>` : '').join('') + again() + (way ? `<path class="way" d="M${way.map(p => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}"/>` : '') : ''; when(by, svg);
  }
  // The times asked for: a line down the figure at each, and the survival where it crosses a curve.
  function when(by, svg) {
    const el = $('.gr-ats'), at = by && String(f.km.at || '').trim() ? G.placeOn(f) : null, l = at ? G.lookup(f) : null, few = l?.times.length <= 4; if (!l || l.bad) { el.innerHTML = ''; return; }
    const line = l.times.filter(v => l.rows.some(r => r.t === v && !r.past)).map(v => { const a = at(v, 1), b = at(v, 0); return `<path class="at" d="M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}"/>`; }); svg.innerHTML += line.join('');
    el.innerHTML = l.times.map(v => l.rows.filter(r => r.t === v && !r.past).map(r => ({ ...r, p: at(v, r.s) })).sort((a, b) => a.p.y - b.p.y).map((r, i, all) => `<i class="gr-at" style="background:${G.colour(f, r.g)};left:${r.p.x / pic.width * 100}%;top:${r.p.y / pic.height * 100}%">${few ? `<b class="${i && i === all.length - 1 ? 'low' : ''}">${share(r.s)}%</b>` : ''}</i>`).join('')).join('');
  }
  const share = s => (100 * (f.km.dir === 'up' ? 1 - s : s)).toFixed(1);
  // For own-page.js: what was read off this figure.
  const study = () => ({ unit: G.unit(f), names: f.groups.map(groupName), colors: f.groups.map(g => g.color), curves: f.groups.map((_, g) => { const c = G.curve(f, g); return c.error ? null : c; }), at: G.lookup(f).bad ? '' : f.km.at, up: f.km.dir === 'up', main: G.survival(f).main, pair: f.km.pair });
  // The rebuilt patients' own curves, drawn over the lines they come from.
  const again = () => { const r = G.survival(f); return r.main?.id === 'km' ? r.patients.map(x => G.rebuiltPath(f, x)).filter(Boolean).map(l => `<path class="re" d="${stairs(l)}"/>`).join('') : ''; };
  const stairs = c => [...c].sort((a, b) => a.x - b.x).map((p, i) => i ? `H${p.x.toFixed(1)}V${p.y.toFixed(1)}` : `M${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
  const select = (id, label, options, value, hint, bad) => `<div class="f"><label for="gr-${id}">${T(label)}</label><select id="gr-${id}" data-o="${id}"${bad ? ' aria-invalid="true"' : ''} aria-describedby="gr-${id}-e">${value ? '' : `<option value="">${T('Choose one')}</option>`}${options.map(([v, l]) => `<option value="${v}"${String(value) === v ? ' selected' : ''}>${T(l)}</option>`).join('')}</select>${hint ? `<small class="cv-hint">${T(hint)}</small>` : ''}<small class="cv-err" id="gr-${id}-e">${bad ? T('Choose one.') : ''}</small></div>`;
  const tick = (k, label) => `<label class="chk"><input type="checkbox" data-tick="${k}"${f[k] ? ' checked' : ''}> ${T(label)}</label>`;
  const wanted = () => ['kind', ...(f.kind === 'box' ? ['whisk'] : f.kind === 'km' ? ['dir'] : f.kind ? ['err'] : [])];
  // The unit of time: one for the figure. id: the same choice stands beside the time axis and beside the times to read.
  const unitBox = id => `<select id="${id}" data-unit>${[['', 'No unit'], ...UNITS.map(u => [u, u])].map(([v, l]) => `<option value="${v}"${v === G.unit(f) ? ' selected' : ''}>${T(l)}</option>`).join('')}</select>`;
  const inUnit = label => { const u = G.unit(f); return u ? `${t(label)} (${t(u)})` : t(label); }, span = x => { const u = G.unit(f); return u ? write(short(x), u) : short(x); };
  // A time point in its box: the number alone when the choice beside it says the unit.
  const inBox = time => { const s = split(time); return s?.unit && s.unit === G.unit(f) ? s.n : time; };
  function side() {
    const el = $('.gr-side'); $('[data-step="points"] span').textContent = t(isKM() ? 'The curves' : 'The points');
    if (step === 'plot') {
      const opt = k => select(k, OPTIONS[k][0], OPTIONS[k][1], answer(k), OPTIONS[k][2], tried.plot && !answer(k));
      el.innerHTML = `${wanted().map(opt).join('')}${f.kind && f.kind !== 'box' && !isKM() && ['sd', 'se', 'ci', 'unsure'].includes(f.err) ? opt('ends') : ''}${f.kind ? `<div class="gr-ticks">${f.kind === 'xy' ? tick('xon', 'Read the other axis too, such as time') : ''}${tick('tilt', 'The picture is tilted, like a crooked scan')}</div>` : ''}<button class="btn primary" type="button" data-act="to-axis">${T('Next: the axis')}</button>`;
    } else if (step === 'axis') {
      const row = (a, i) => `<div class="f gr-mark"><label for="gr-${a}${i}">${T(i ? 'Value of the second mark' : 'Value of the first mark')}</label><div><button class="gr-pick" type="button" data-act="pick" data-at="${esc(JSON.stringify({ axis: a, i }))}" aria-label="${T(PICK[i])}" title="${T(PICK[i])}"><i class="${a}"></i></button><input id="gr-${a}${i}" type="text" dir="ltr" data-mark="${a}${i}" autocomplete="off" spellcheck="false" value="${esc(f[a][i]?.v ?? '')}" aria-describedby="gr-${a}${i}-e"><button class="btn sm quiet" type="button" data-act="again" data-at="${a}${i}">${T('Click again')}</button></div><small class="cv-err" id="gr-${a}${i}-e" data-err="${a}${i}"></small></div>`;
      const set = (a, title, log) => `<fieldset class="gr-set"><legend>${T(title)}</legend>${row(a, 0)}${row(a, 1)}${a === 'x' && isKM() ? `<div class="f"><label for="gr-xu">${T('Unit of time')}</label>${unitBox('gr-xu')}</div>` : ''}<p class="cv-err gr-bad" data-bad="${a}" role="status"></p>${isKM() ? '' : tick(log, 'This is a log scale, such as 1, 10, 100')}</fieldset>`;
      el.innerHTML = `${set('y', 'Axis with the values', 'log')}${f.xon ? set('x', isKM() ? 'Time axis' : 'Other axis', 'xlog') : ''}<p class="cv-hint gr-keys">${T('To move a mark, press its coloured shape here. Then drag it on the figure, or use the arrows.')}</p><button class="btn primary" type="button" data-act="to-points">${T(isKM() ? 'Next: the curves' : 'Next: the points')}</button>`; axisErrors();
    } else {
      el.innerHTML = `<div class="f"><label for="gr-g">${T('Group you are reading')}</label><select id="gr-g" data-now="g">${f.groups.map((g, i) => `<option value="${i}"${i === f.now.g ? ' selected' : ''}>${esc(option(g, i))}</option>`).join('')}</select></div>
        ${isKM() && read1(f.now.g) ? `<div class="gr-mend">${mending() ? `<div class="seg" role="group" aria-label="${T('Correct this line')}">${[['points', 'Move its points'], ['pen', 'Draw a part again']].map(([k, l]) => `<button type="button" data-act="mend" data-k="${k}" aria-pressed="${k === mending()}">${T(l)}</button>`).join('')}</div>` : ''}<p class="cv-hint">${T(!mending() ? 'If two lines have the same colour, check the places where they touch.' : mending() === 'pen' ? 'Drag along the right line. The part you pass over is replaced. It can also go on past the end.' : 'Drag a point to move it. Press one to move it with the arrow keys, or to remove it. Click where one is missing.')}</p>
          <div class="tools">${mending() ? mend ? `<button class="btn sm" type="button" data-act="mend" data-k="">${T('Done')}</button>` : '' : `<button class="btn sm" type="button" data-act="mend" data-k="points">${T('Correct this line')}</button>`}<button class="btn sm quiet" type="button" data-act="curve-again">${T('Read this line again')}</button></div></div>` : isKM() ? `<div class="f"><label for="gr-pick">${T('How to read the line')}</label><select id="gr-pick" data-pick>${[['auto', 'Follow it by its colour'], ['hand', 'Click each drop myself'], ['pen', 'Draw it myself']].map(([v, l]) => `<option value="${v}"${f.km.pick === v ? ' selected' : ''}>${T(l)}</option>`).join('')}</select></div>` : `<div class="gr-tp"><div class="f"><label for="gr-time">${T('Time point')}</label><input id="gr-time" type="text" dir="auto" data-now="time" maxlength="80" autocomplete="off" value="${esc(inBox(f.now.time))}" aria-describedby="gr-time-h"></div><div class="f"><label for="gr-tu">${T('Unit of time')}</label>${unitBox('gr-tu')}</div><small class="cv-hint" id="gr-time-h">${T('Such as 24. Leave it empty if there is only one time point.')}</small></div>
        <p class="cv-hint gr-keys">${T('A point in the wrong place? Drag it, or move it with the arrow keys.')}</p>`}
        <section class="gr-pts" aria-labelledby="gr-pts-t"><h3 id="gr-pts-t">${T(isKM() ? 'Names of the curves' : 'Names and values')}</h3><p class="cv-hint">${T(isKM() ? 'Type over a name to change it. Press its letter to change its colour.' : 'Type over a name to change it. Press a value to see its point.')}</p><div class="gr-pts-l"></div><div class="f gr-mark gr-add"><label for="gr-new">${T('Add another name')}</label><div><input id="gr-new" type="text" dir="auto" data-new maxlength="80" autocomplete="off" aria-describedby="gr-new-e"><button class="btn sm" type="button" data-act="add-group">${T('Add')}</button></div><small class="cv-err" id="gr-new-e" role="status"></small></div></section>`;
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
    if (isKM()) return curves(); const l = done(), el = $('.gr-out'); if (!l.length) { el.innerHTML = ''; return; }
    const cell = (k, label, inner, cls = '') => `<td data-l="${T(label)}"${cls ? ` class="${cls}"` : ''}>${inner}</td>`, name = it => `${groupName(f.groups[it.g])}${it.time ? `, ${it.time}` : ''}`;
    el.innerHTML = `<h3>${T('What the graph shows')}</h3><div class="table-wrap scroll"><table class="grid gr-table"><thead><tr><th scope="col">${T('Point')}</th><th scope="col">${T('Group')}</th><th scope="col">${T('Time point')}</th>${f.xon ? `<th scope="col">${T('Other axis')}</th>` : ''}<th scope="col">${T('Read from the graph')}</th><th scope="col">${T('n')}</th><th scope="col">${T('Mean')}</th><th scope="col">${T('SD')}</th><th><span class="sr">${T('Remove')}</span></th></tr></thead><tbody>${
      l.map(([it, i]) => `<tr data-item="${i}">${cell('p', 'Point', '<b class="gr-lab" dir="ltr"></b>')}${cell('g', 'Group', `<select data-i="g" aria-label="${esc(`${t('Group')}: ${name(it)}`)}">${f.groups.map((g, j) => `<option value="${j}"${j === it.g ? ' selected' : ''}>${esc(groupName(g))}</option>`).join('')}</select>`)}${cell('t', 'Time point', `<input type="text" dir="auto" data-i="time" maxlength="80" autocomplete="off" aria-label="${esc(`${t('Time point')}: ${name(it)}`)}" value="${esc(it.time)}">`)}${f.xon ? cell('x', 'Other axis', '<span data-v="x" dir="ltr"></span>') : ''}${
        cell('r', 'Read from the graph', `<button type="button" class="gr-see" data-act="see" title="${T('Show its points')}" aria-label="${esc(`${t('Show its points')}: ${name(it)}`)}"><bdi dir="ltr" data-read></bdi></button>`)}${cell('n', 'n', `<input type="text" data-i="n" dir="ltr" inputmode="numeric" autocomplete="off" aria-label="${esc(`${t('n')}: ${groupName(f.groups[it.g])}`)}" value="${esc(f.groups[it.g].n)}">`, 'gr-n')}${cell('m', 'Mean', '<span data-v="mean" dir="ltr"></span>')}${cell('s', 'SD', '<span data-v="sd" dir="ltr"></span><small class="gr-need"></small>')
      }<td class="x"><button type="button" data-act="del" aria-label="${esc(`${t('Remove this reading')}: ${name(it)}`)}" title="${T('Remove this reading')}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button></td></tr>`).join('')}</tbody></table></div><div class="gr-notes" role="status"></div>
      <section class="gr-send" aria-label="${T('Add to the extraction table')}"><h3>${T('Add to the extraction table')}</h3><div class="cv-row">${[['study', 'Study', 'gr-studies'], ['outcome', 'Outcome', 'gr-outcomes'], ['place', 'Table or figure'], ['page', 'Page']].map(([k, label, dl]) => `<div class="f"><label for="gr-s-${k}">${T(label)}</label><input id="gr-s-${k}" type="text" dir="auto" data-s="${k}" maxlength="200" autocomplete="off"${dl ? ` list="${dl}" aria-describedby="gr-s-${k}-e"` : ''} value="${esc(f.to[k])}">${dl ? `<small class="cv-err" id="gr-s-${k}-e"></small>` : ''}</div>`).join('')}</div>
      <datalist id="gr-studies">${(kept?.studies || []).map(s => `<option value="${esc(s.name)}"></option>`).join('')}</datalist><datalist id="gr-outcomes">${(kept?.outcomes || []).filter(o => o.kind === 'mean').map(o => `<option value="${esc(o.name)}"></option>`).join('')}</datalist>
      <p class="cv-err gr-over" role="status"></p><div class="tools"><button class="btn primary" type="button" data-act="send">${T('Add to the extraction table')}</button><button class="btn" type="button" data-act="csv">${T('Download CSV')}</button><button class="btn quiet" type="button" data-act="table">${T('Open the extraction table')}</button></div></section>`;
  }
  // Survival curves: what else the paper gives, and the hazard ratio.
  function curves() {
    const el = $('.gr-out'), k = f.km; if (step !== 'points' && !el.firstChild) return; if (!f.km.curves.some(c => c?.length)) { el.innerHTML = ''; $('.own').hidden = true; return; }
    const box = (id, label, v, at, hint) => `<div class="f"><label for="gr-${id}">${label}</label><input id="gr-${id}" type="text" dir="ltr" ${at} maxlength="600" autocomplete="off" spellcheck="false" value="${esc(v)}" aria-describedby="${hint ? `gr-${id}-h ` : ''}gr-${id}-e">${hint ? `<small class="cv-hint" id="gr-${id}-h">${T(hint)}</small>` : ''}<small class="cv-err" id="gr-${id}-e" data-kerr="${id}"></small></div>`;
    const name = g => `<bdi>${esc(groupName(f.groups[g]))}</bdi>`, who = (i, label) => `<div class="f"><label for="gr-p${i}">${T(label)}</label><select id="gr-p${i}" data-pair="${i}">${f.groups.map((g, j) => `<option value="${j}"${j === k.pair[i] ? ' selected' : ''}>${esc(groupName(g))}</option>`).join('')}</select></div>`;
    el.innerHTML = `<div class="gr-odd" aria-live="polite"></div><section class="gr-when"><h3>${T(k.dir === 'up' ? 'Events by any time' : 'Survival at any time')}</h3><div class="cv-row gr-when-in">${box('at', T('Times to read'), k.at || '', 'data-k="at"', 'Type any time, also one with no mark on the axis, such as 18. For more than one, put a space between them.')}<div class="f"><label for="gr-wu">${T('Unit of time')}</label>${unitBox('gr-wu')}</div></div><div class="gr-seen" aria-live="polite"></div></section>
      <h3>${T('Hazard ratio from the curves')}</h3>${f.groups.length > 2 ? `<div class="cv-row gr-pair">${who(0, 'Compare group')}${who(1, 'Against')}</div>` : ''}
      <fieldset class="cv-set gr-risk"><legend>${T('Numbers at risk')}</legend><p class="cv-hint">${T('Usually printed under the curves. Type or paste each row, with spaces between.')}</p>${ocr ? `<div class="gr-print"><p role="status"></p><button class="btn sm" type="button" data-act="print">${T('Read them from the picture')}</button><button class="btn sm" type="button" data-act="turn-rows" hidden>${T('Swap the two rows')}</button></div>` : ''}${box('t', T('Times'), k.t, 'data-k="t"')}${k.pair.map(g => box(`r${g}`, name(g), k.r[g] || '', `data-k="r${g}"`)).join('')}</fieldset>
      <details class="cv-why gr-more"${k.hr || k.e?.some(Boolean) ? ' open' : ''}><summary>${T('Does the paper give more? Total events, or its own HR')}</summary><div class="cv-row">${k.pair.map(g => box(`e${g}`, `${name(g)}: ${T('total events')}`, k.e?.[g] || '', `data-k="e${g}" inputmode="numeric"`)).join('')}${box('hr', T('HR in the paper'), k.hr || '', 'data-k="hr" inputmode="decimal"')}</div>
        <p class="cv-hint">${T('All optional. Total events make the rebuilt patients more exact after the last number at risk. The HR in the paper is only compared with the result.')}</p></details>
      <details class="cv-why gr-follow"${k.min || k.max ? ' open' : ''}><summary>${T('No numbers at risk? Use the length of follow-up')}</summary><div class="cv-row">${k.pair.map(g => box(`n${g}`, `${name(g)}: ${T('n')}`, f.groups[g].n, `data-gn="${g}" inputmode="numeric"`)).join('')}${box('min', T('Shortest follow-up'), k.min, 'data-k="min"')}${box('max', T('Longest follow-up'), k.max, 'data-k="max"')}</div>
        <p class="cv-hint">${T('In the same unit as the time axis, and counting only people without the event. If the curves have tick marks, the first and last tick are a good guess. With a median follow-up and a recruitment period, take the median minus and plus half that period.')}</p></details>
      <div class="gr-hr" aria-live="polite"></div>`;
    fillCurves();
  }
  function fillCurves() {
    const el = $('.gr-hr'); if (!el) { if (f.km.curves.some(c => c?.length) && step === 'points') curves(); return; } if (!f.km.curves.some(c => c?.length)) { curves(); return; }
    const r = G.survival(f), seen = G.lookup(f, r), k = f.km, name = g => groupName(f.groups[g]), words = (s, v = {}) => t(s, { ...v, ...('group' in v ? { group: `\u2068${name(v.group)}\u2069` } : {}) }), notes = [];
    for (const e of host.querySelectorAll('[data-kerr]')) { const b = [...(r.bad || []), ...(seen.bad ? [seen.bad] : [])].find(b => b.field === e.dataset.kerr), i = e.parentElement.querySelector('input'); e.textContent = b && (tried[e.dataset.kerr] || document.activeElement !== i) ? t(...b.text) : ''; if (e.textContent) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
    k.pair.forEach(g => { const c = G.curve(f, g), odd = G.strays(f, g).length; for (const x of (c.flags || []).filter(x => !odd || x.code !== 'up')) notes.push(['warn', `${esc(name(g))}: ${T(...x.text)}`]); for (const [a, b] of G.gaps(f, g)) if (b - a > 0.02 * c.end) notes.push(['warn', T('{group}: this line is hidden behind another one between {a} and {b}. Check it there.', { group: `\u2068${name(g)}\u2069`, a: span(a), b: span(b) })]); });
    printed(name); if (ocr && k.print === undefined && tried1 !== id && !filled() && k.pair.every(g => { const c = G.curve(f, g); return !c.error && c.end >= .5 * Math.max(...f.x.map(m => readNumber(m.v))); })) print();
    oddOnes(r, name); atTimes(seen, name); yours ??= initOwn({ el: $('.own'), key: id, t, save, copy, toast, store: own, study, move: takeRisk }); $('.own').hidden = step !== 'points'; yours.update();
    for (const n of r.notes) notes.push(['warn', esc(words(...n.text))]);
    const m = r.main, NEEDS = { curves: 'Read a line for both groups to get the hazard ratio.', follow: 'Now add the numbers at risk, or the length of follow-up.', n: 'Type how many people were in each group.', events: 'There are not enough events in both groups for a hazard ratio.' };
    if (m?.low) notes.unshift(['warn', T('Low confidence: without the numbers at risk, who left the study and when is a guess. Use the numbers at risk if the paper prints them.')]);
    if (m) notes.push(['info', T('An HR below 1 means the event came less often in {a} than in {b}.', { a: `\u2068${name(k.pair[0])}\u2069`, b: `\u2068${name(k.pair[1])}\u2069` })], ['info', T('If the paper reports an HR with its CI, use that instead: it is more exact than any reading of a curve.')], ['info', T('To pool it here, copy the HR and its limits into the “Ratios from papers” data type.')]);
    const pct = x => Number((100 * x).toFixed(1)), one = x => Number(x.toFixed(1));
    const who = r.patients ? `<div class="table-wrap scroll"><table class="data gr-who"><thead><tr><th scope="col">${T('Group')}</th><th scope="col">${T('Patients')}</th><th scope="col">${T('Events')}</th><th scope="col">${T('Left without the event')}</th><th scope="col">${T('Median time to the event')}</th></tr></thead><tbody>${r.patients.map((x, i) => { const half = x.start.t ? null : median(x.time, x.event); return `<tr><th scope="row">${esc(name(k.pair[i]))}</th><td dir="ltr">${x.time.length}</td><td dir="ltr">${x.events}</td><td dir="ltr">${x.censored}</td><td>${half === null ? T('Not reached') : esc(span(half))}</td></tr>`; }).join('')}</tbody></table></div>` : '';
    if (m?.id === 'km') notes.push(['info', T('The dashed lines on the figure are the curves of the rebuilt patients. They should lie on the lines that were read.')]);
    const html = `${m ? `<p class="gr-main"><b dir="ltr">HR ${m.hr.toFixed(2)} <span>(${m.lower.toFixed(2)}–${m.upper.toFixed(2)})</span></b><small>${T('95% CI')}. ${T(WAYS[m.id][0])}.</small></p><div class="tools"><button class="btn primary" type="button" data-act="copy-hr">${T('Copy')}</button><button class="btn" type="button" data-act="swap">${T('Swap the groups')}</button><button class="btn" type="button" data-act="csv">${T('Download CSV')}</button>${r.patients ? `<button class="btn" type="button" data-act="patients">${T('Download the patients (CSV)')}</button>` : ''}</div>` : `<p class="gr-wait">${T(r.bad ? 'Correct the numbers marked above.' : NEEDS[r.need])}</p>${r.need === 'curves' ? '' : `<div class="tools"><button class="btn" type="button" data-act="csv">${T('Download CSV')}</button></div>`}`}
      ${r.methods.length > 1 ? `<table class="data cv-ways"><caption>${T('Every method that fits these numbers')}</caption><thead><tr><th scope="col">${T('Method')}</th><th scope="col">${T('HR (95% CI)')}</th><th scope="col">${T('SE')}</th><th scope="col"><span class="sr">${T('Choose')}</span></th></tr></thead><tbody>${r.methods.map(x => `<tr data-way="${x.id}"${x.id === m.id ? ' aria-current="true"' : ''}><th scope="row">${T(WAYS[x.id][0])}${x.low ? `<small>${T('Low confidence')}</small>` : ''}${x.far ? `<small class="gr-far">${T('Far from the first one')}</small>` : ''}</th><td dir="ltr">${x.hr.toFixed(2)} <span>(${x.lower.toFixed(2)}–${x.upper.toFixed(2)})</span></td><td dir="ltr">${x.se.toFixed(3)}</td><td>${x.id === m.id ? `<b tabindex="-1">${T('In use')}</b>` : `<button class="btn sm" type="button" data-act="use-way" data-id="${x.id}" aria-label="${T('Use: {method}', { method: t(WAYS[x.id][0]) })}">${T('Use')}</button>`}</td></tr>`).join('')}</tbody></table>` : ''}
      <div class="gr-notes">${notes.map(([c, s]) => `<p class="cv-note${c === 'warn' ? ' warn' : ''}">${s}</p>`).join('')}</div>${m ? note('hazard') : ''}
      ${m ? `<details class="cv-why gr-sums"><summary>${T('How it is worked out')}</summary><p>${T(WAYS[m.id][1])} ${m.id === 'km' ? T('It is not the paper’s own data: who left the study, and when, is an estimate.') : T('Then ln(HR) = sum of (O − E) / sum of V, and SE = 1 / √(sum of V) (Tierney 2007). Here O − E = {oe} and V = {v}.', { oe: m.oe.toFixed(2).replace('-', '−'), v: m.v.toFixed(2) })}</p>${m.id === 'km' ? who : r.rows.length ? `<div class="table-wrap scroll"><table class="data"><thead><tr><th scope="col" rowspan="2">${esc(inUnit('Time'))}</th>${k.pair.map(g => `<th scope="colgroup" colspan="3">${esc(name(g))}</th>`).join('')}</tr><tr>${k.pair.map(() => `<th scope="col">${T('Survival at the end, %')}</th><th scope="col">${T('At risk')}</th><th scope="col">${T('Events')}</th>`).join('')}</tr></thead><tbody>${r.rows.map(x => `<tr><th scope="row" dir="ltr">${short(x.from)}–${short(x.to)}</th>${[0, 1].map(i => `<td dir="ltr">${pct(x.s[i])}</td><td dir="ltr">${one(x.risk[i])}</td><td dir="ltr">${one(x.d[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}</details>` : ''}`;
    // Redrawn only when something changed: leaving a box must not replace the button that is being pressed.
    if (el.was === html) return; const open = el.querySelector('details')?.open; el.innerHTML = el.was = html; if (open && el.querySelector('details')) el.querySelector('details').open = true;
  }
  const short = x => Number(x.toPrecision(3)), put1 = (el, html) => { if (el && el.was !== html) el.innerHTML = el.was = html; };
  // ---- the numbers at risk printed under the curves
  // Read once by itself, when both lines are there and the boxes are empty. The boxes stay the person's: nothing typed is replaced unless they ask.
  const filled = () => !!f.km.t.trim() || f.km.r.some(x => x?.trim());
  async function print(asked) {
    const mine = turn, fig = id; if (reading === 'on') return; tried1 = fig; reading = 'on'; printed(); let l = null, bad = false;
    try { l = riskTable(await ocr(pic, Math.min(Math.max(...f.y.map(m => m.y)), ...f.x.map(m => m.y))), G.scales(f).x); } catch { bad = true; }
    if (mine !== turn || id !== fig || !f || !isKM()) return; reading = bad ? 'failed' : ''; if (bad || (filled() && !asked)) return fillCurves();
    const way = l && whose(l); if (!way || f.km.pair.some(g => way[g] === null) || !putRisk(l, way)) { f.km.print = false; reading = 'none'; later(); return fillCurves(); }
  }
  // Numbers at risk typed as survival, in own-page.js. Which row belongs to which line is decided as for those in the picture.
  function takeRisk(l) { reading = ''; putRisk(l, whose(l), true); $('.gr-risk').scrollIntoView({ block: 'center' }); $('#gr-t').focus({ preventScroll: true }); }
  // l: { t, rows }. way: the row of each group, or null. → whether there was enough to fill the boxes
  function putRisk(l, way, typed = false) {
    const rows = way.map(i => i === null ? null : l.rows[i]), ends = l.t.findLastIndex((_, k) => rows.every(r => !r || r.n[k] !== null)) + 1; if (ends < 2) return false;
    // A column with a number missing at the end is left off. One missing in the middle is marked with ? for the person to fill in.
    change(() => { f.km.t = l.t.slice(0, ends).join(' '); rows.forEach((r, g) => { if (r) f.km.r[g] = r.n.slice(0, ends).map(n => n ?? '?').join(' '); }); for (let g = 0; g < f.groups.length; g++) f.km.r[g] ??= ''; f.km.print = { who: rows.flatMap((r, g) => r ? [[g, r.label.slice(0, 80)]] : []), check: rows.flatMap((r, g) => (r?.unsure || []).filter(k => k < ends).map(k => [g, l.t[k]])), ...(typed ? { typed } : {}) }; });
    showRows(); return true;
  }
  function showRows() { for (const e of host.querySelectorAll('.gr-risk [data-k]')) { const g = /^r(\d+)$/.exec(e.dataset.k)?.[1]; e.value = (g === undefined ? f.km.t : f.km.r[+g]) || ''; } fill(); lines(); tools(); }
  function whose(l) {
    const img = pic.getContext('2d').getImageData(0, 0, pic.width, pic.height), box = ([x0, y0, x1, y1]) => { const p = []; for (let y = Math.max(0, y0); y <= Math.min(pic.height - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(pic.width - 1, x1); x++) p.push([x, y]); return p; };
    const along = c => c.filter(p => !p.off).sort((a, b) => a.x - b.x).flatMap((p, i, all) => i && p.x - all[i - 1].x > 2 ? [-1, 0, 1].map(d => [(p.x + all[i - 1].x) / 2, all[i - 1].y + d]) : []).filter(([x, y]) => x >= 0 && y >= 0 && x < pic.width - 1 && y < pic.height - 1);
    return match(l, f.groups.map((g, j) => { const c = G.curve(f, j); return { names: [g.name, groupName(g)], hue: c.error ? null : hueOf(img, along(f.km.curves[j])), at: t => c.error || t > c.end ? null : G.readAt(c, t) }; }), l.rows.map(r => r.box && hueOf(img, box(r.box))));
  }
  function printed(name = g => groupName(f.groups[g])) {
    const el = $('.gr-print p'); if (!el) return; const p = f.km.print, on = !!p && filled(), iso = x => `\u2068${x}\u2069`;
    const s = reading === 'on' ? t('Reading the numbers at risk from the picture…') : reading === 'failed' ? t('The numbers could not be read. Check your connection, or type them.') : reading === 'none' ? t('No numbers at risk were found in the picture. Type them if the paper gives them.') : on ? `${t(p.typed ? 'Moved from your own values. Check that each row is with its group.' : 'Read from the picture. Check the numbers, and that each row is with its group.')} ${p.who.filter(([g, l]) => l && f.km.pair.includes(g)).map(([g, l]) => t('{group}: the row “{label}”.', { group: iso(name(g)), label: iso(l) })).join(' ')}${p.check.length ? ` ${t('Look at these first: {a}.', { a: p.check.map(([g, x]) => iso(`${name(g)}, ${span(x)}`)).join('; ') })}` : ''}` : '';
    if (el.textContent !== s) el.textContent = s; el.className = on && reading !== 'on' ? 'cv-note warn' : 'cv-hint'; $('[data-act="print"]').disabled = reading === 'on'; $('[data-act="turn-rows"]').hidden = !on || reading === 'on';
  }
  // Places that do not fit with the rest of their line. They count until the person leaves them out, and what that changes is said.
  let found = [];
  function oddOnes(r, name) {
    found = f.groups.flatMap((_, g) => G.strays(f, g).map(x => ({ ...x, g }))); const off = f.km.curves.flatMap((c, g) => { const n = (c || []).filter(p => p.off).length; return n ? [{ g, n }] : []; }), iso = x => `\u2068${x}\u2069`;
    const other = x => { const c = structuredClone(f); x.i.forEach(i => { c.km.curves[x.g][i].off = true; }); return G.survival(c).main; }, one = s => iso(`${share(s)}%`);
    put1($('.gr-odd'), found.length || off.length ? `<h3>${T('Points that do not fit')}</h3><ul>${found.slice(0, 8).map((x, i) => { const m = found.length <= 3 && r.main ? other(x) : null, two = x.i.length > 1, v = { group: iso(name(x.g)), a: iso(short(x.t[0])), b: iso(short(x.t[1])), n: x.i.length, s: one(x.s[0]), before: one(x.before), after: x.after === null ? '' : one(x.after) };
      return `<li><span>${two ? T('{group}: {n} points between {a} and {b} do not fit with the rest of the line.', v) : x.after === null ? T('{group} at {a}: this point is at {s}, but the line before it is at {before}.', v) : T('{group} at {a}: this point is at {s}, but the line is at {before} before it and {after} after it.', v)}${m && m.hr.toFixed(2) !== r.main.hr.toFixed(2) ? ` ${T('Without it, the HR is {x} instead of {y}.', { x: iso(m.hr.toFixed(2)), y: iso(r.main.hr.toFixed(2)) })}` : ''}</span><span class="tools"><button class="btn sm" type="button" data-act="odd-show" data-i="${i}">${T('Show')}</button><button class="btn sm" type="button" data-act="odd-out" data-i="${i}">${T('Leave it out')}</button></span></li>`; }).join('')}${
      off.map(({ g, n }) => `<li class="off"><span>${T('{group}: points left out: {n}.', { group: iso(name(g)), n })}</span><span class="tools"><button class="btn sm" type="button" data-act="odd-back" data-g="${g}">${T('Put back')}</button></span></li>`).join('')}</ul>${found.length ? `<p class="cv-hint">${T('One wrong point can hold the rest of its curve down. Look at each on the figure: leave it out, or drag it to its place. Until then it counts.')}</p>` : ''}` : '');
  }
  function atTimes(l, name) {
    const up = f.km.dir === 'up', sc = G.scales(f), any = l.rows.some(r => r.risk !== undefined), few = l.rows.filter(r => r.few), lim = r => r.lower === undefined ? '–' : `${share(up ? r.upper : r.lower)}–${share(up ? r.lower : r.upper)}`, per = l.rows.length ? Math.abs(sc.y.per({ x: 0, y: 0 })) / (Math.max(...f.y.map(m => Math.abs(readNumber(m.v)))) > 1.5 ? 1 : .01) : 0;
    put1($('.gr-seen'), l.rows.length ? `<div class="table-wrap scroll"><table class="data gr-when-t"><thead><tr><th scope="col">${esc(inUnit('Time'))}</th><th scope="col">${T('Group')}</th><th scope="col">${T(up ? 'With the event, %' : 'Survival, %')}</th>${any ? `<th scope="col">${T('95% CI')}</th><th scope="col">${T('Still followed')}</th>` : ''}</tr></thead><tbody>${
      l.times.map(v => l.rows.filter(r => r.t === v).map((r, i, all) => `<tr>${i ? '' : `<th scope="row" rowspan="${all.length}" dir="ltr">${v}</th>`}<td><bdi>${esc(name(r.g))}</bdi></td>${r.past ? `<td colspan="${any ? 3 : 1}">${T('This line ends at {a}.', { a: `\u2068${span(r.end)}\u2069` })}</td>` : `<td><b dir="ltr">${share(r.s)}</b></td>${any ? `<td><bdi dir="ltr">${lim(r)}</bdi></td><td><bdi dir="ltr">${r.risk ?? '–'}</bdi></td>` : ''}`}</tr>`).join('')).join('')}</tbody></table></div><div class="tools"><button class="btn" type="button" data-act="copy-at">${T('Copy the table')}</button></div>
      <p class="cv-hint">${T('One pixel of this picture is worth {x} percentage points.', { x: `\u2068${Number(per.toPrecision(2))}\u2069` })} ${T(any ? 'The interval and the number still followed come from the rebuilt patients, so they are estimates.' : 'With the numbers at risk, Pooled also gives a 95% CI and how many people are still followed.')}</p>${few.length ? `<p class="cv-note warn">${T('Fewer than one in ten people are still followed at: {a}. Survival there rests on few people.', { a: [...new Set(few.map(r => `\u2068${name(r.g)}, ${span(r.t)}\u2069`))].join('; ') })}</p>` : ''}` : '');
  }
  // Follow the line under a click.
  function follow(p) {
    const g = f.now.g, r = G.trace(pic.getContext('2d').getImageData(0, 0, pic.width, pic.height), p, f); if (r.error) return toast(t('There is no line at that place. Click right on the line.'));
    change(() => { f.km.curves[g] = r.pts; (f.km.hid ??= [])[g] = r.gaps; const next = f.groups.findIndex((_, i) => !read1(i)); if (next >= 0) f.now.g = next; }); sel = null; side(); marks(); lens(null);
  }
  function fill() {
    if (isKM()) return fillCurves();
    const l = done(), shown = [...host.querySelectorAll('tr[data-item]')]; if (shown.length !== l.length || shown.some((r, k) => +r.dataset.item !== l[k][1])) results(); if (!l.length) return;
    const twice = G.twice(f), notes = []; let per = 0;
    for (const [it, i, label] of l) {
      const r = G.measure(f, it), row = $(`tr[data-item="${i}"]`), s = r.show; row.querySelector('.gr-lab').textContent = label; per = Math.max(per, f.log ? 0 : r.per || 0);
      for (const e of row.querySelectorAll('[data-v]')) e.textContent = s[e.dataset.v] ?? '';
      row.querySelector('[data-read]').textContent = f.kind === 'box' ? G.BOX.map(k => s[k]).filter(x => x !== undefined).join(' | ') : `${s.m ?? ''}${s.hi === undefined ? '' : s.lo === undefined ? ` | ${s.hi}` : ` (${s.lo} – ${s.hi})`}`;
      const need = r.error === 'order' ? NEED.order : r.need ? NEED[r.need] : ''; row.querySelector('.gr-need').textContent = need ? t(need) : ''; row.classList.toggle('ck-on', !!r.flags.length || r.error === 'order' || twice.includes(i));
      for (const x of r.flags) notes.push(`<p class="cv-note warn"><b><span dir="ltr">${label}</span> <bdi>${esc(groupName(f.groups[it.g]))}</bdi>${it.time ? `, <bdi>${esc(it.time)}</bdi>` : ''}</b> ${T(...x.text)}</p>`);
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
    if (await table.take({ study: f.to.study.trim(), outcome: f.to.outcome.trim(), rows: rows.map(r => ({ ...r, src: { ...r.src, ...src, fig: id } })) }) === false) return; kept = await table.read(); sent = true; over(); toast(t('Added to the extraction table.'));
  }

  // ---- the magnifier
  function lens(p) {
    const c = $('.gr-lens'); if (!c) return; if (!p || step === 'plot') { c.hidden = true; return; } const shown = !c.hidden;
    const r = pic.getBoundingClientRect(), v = $('.gr-view').getBoundingClientRect(), S = c.width, h = S / 2, x = c.getContext('2d'); c.hidden = false; looked = { x: p.x, y: p.y };
    const one = S / c.clientWidth, k = mag.times * r.width / pic.width * one, n = S / k;   // one: a screen pixel on this canvas
    x.fillStyle = '#fff'; x.fillRect(0, 0, S, S); x.imageSmoothingEnabled = k < 12; x.drawImage(pic, p.x - n / 2, p.y - n / 2, n, n, 0, 0, S, S);
    // The lines and the points of the figure, thin and open, so that the picture shows through.
    const u = S / 180, css = e => getComputedStyle(e), X = q => (q.x - p.x) * k + h, Y = q => (q.y - p.y) * k + h;
    for (const e of $('.gr-lines').querySelectorAll('path:not(.at)')) { const d = new Path2D(); d.addPath(new Path2D(e.getAttribute('d')), new DOMMatrix([k, 0, 0, k, h - p.x * k, h - p.y * k])); x.strokeStyle = css(e).stroke; x.lineWidth = 1.5 * one; x.setLineDash(e.matches('.re') ? [5 * one, 4 * one] : []); x.stroke(d); } x.setLineDash([]);
    for (const e of host.querySelectorAll('.gr-dot')) { const q = spotOf(JSON.parse(e.dataset.at)); if (!q || Math.hypot(X(q) - h, Y(q) - h) > h + 8 * one) continue; const d = new Path2D(); d.arc(X(q), Y(q), (e.matches('.on') ? 8 : 6) * u, 0, 7); x.strokeStyle = '#fff'; x.lineWidth = 4 * u; x.stroke(d); x.strokeStyle = css(e).borderTopColor; x.lineWidth = 2 * u; x.stroke(d); }
    // The cross and its centre, with a pale edge so that they show on dark lines too.
    const gap = 10 * one, cross = new Path2D(`M${h} 0V${h - gap}M${h} ${h + gap}V${S}M0 ${h}H${h - gap}M${h + gap} ${h}H${S}`), centre = new Path2D(); centre.arc(h, h, 2.5 * one, 0, 7);
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 3 * one; x.stroke(cross); x.stroke(centre); x.strokeStyle = x.fillStyle = mag.colour; x.lineWidth = 1.25 * one; x.stroke(cross); x.fill(centre);
    const px = r.left + p.x / pic.width * r.width - v.left, py = r.top + p.y / pic.height * r.height - v.top; c.near = { x: px, y: py }; if (!shown || matchMedia('(prefers-reduced-motion: reduce)').matches) drift(c, Infinity); else if (!c.moving) { c.moving = performance.now(); requestAnimationFrame(now => drift(c, now)); }
  }
  // It makes way for the pointer slowly, so that the eye can stay with it. now: Infinity puts it there at once.
  function drift(c, now) {
    if (c.hidden || !c.isConnected) { c.moving = 0; return; }
    const v = $('.gr-view'), R = c.offsetWidth / 2, w = v.clientWidth, h = v.clientHeight, l = c.at || { x: w, y: 0 }, to = G.aside(l, c.near, R, w, h), d = Math.hypot(to.x - l.x, to.y - l.y), s = Math.max(0, Math.min(50, now - c.moving)) / 1000, go = now === Infinity ? d : Math.min(d, Math.max(20, Math.min(280, 3 * d)) * s);
    c.at = d ? { x: l.x + (to.x - l.x) * go / d, y: l.y + (to.y - l.y) * go / d } : l; c.style.transform = `translate(${c.at.x - R}px,${c.at.y - R}px)`; c.classList.toggle('over', Math.hypot(c.at.x - c.near.x, c.at.y - c.near.y) < R);
    c.moving = now !== Infinity && d - go > .5 ? now : 0; if (c.moving) requestAnimationFrame(n => drift(c, n));
  }
  const placeOf = e => { const r = pic.getBoundingClientRect(); return { x: Math.min(pic.width, Math.max(0, (e.clientX - r.left) / r.width * pic.width)), y: Math.min(pic.height, Math.max(0, (e.clientY - r.top) / r.height * pic.height)) }; };
  function put(p, byHand) {
    const n = placing(); if (!n) return; if ('curve' in n && f.km.pick === 'auto' && !read1(n.curve)) return follow(p);
    if ('curve' in n) { change(() => { sel = { curve: n.curve, i: G.place(f, p).i }; }); if (f.km.curves[n.curve].length === 1) side(); marks(); return lens(p); } const g = f.now.time; change(() => G.place(f, p)); sel = n.axis ? { axis: n.axis, i: n.i } : { item: n.item, key: n.key };
    if (g !== f.now.time) { const e = $('[data-now="time"]'); if (e) e.value = inBox(f.now.time); } marks(); lens(p); axisErrors();
    if (n.axis && byHand && !matchMedia('(pointer:coarse)').matches) $(`[data-mark="${n.axis}${n.i}"]`)?.focus({ preventScroll: true });
  }
  function nudge(dx, dy) { if (!sel) return; change(() => { const p = spotOf(sel); p.x = Math.min(pic.width, Math.max(0, p.x + dx)); p.y = Math.min(pic.height, Math.max(0, p.y + dy)); }, `nudge ${JSON.stringify(sel)}`); const was = document.activeElement?.dataset?.act; marks(); axisErrors(); lens(spotOf(sel)); if (/^nudge/.test(was || '')) $(`[data-act="${was}"]`)?.focus(); }
  const goStep = (s, focus) => { step = s; host.querySelectorAll('[data-step]').forEach(b => { if (b.dataset.step === s) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }); lens(null); side(); if (isKM()) results(); marks(); if (focus) $('.gr-ask').scrollIntoView({ block: 'nearest' }); };
  // The step asked for, or the first one before it that still needs something.
  function toStep(s) {
    if (s !== 'plot' && wanted().some(k => !answer(k))) { tried.plot = true; goStep('plot'); return $('[aria-invalid]')?.focus(); }
    if (s === 'points' && !axisOK()) { tried.axis = true; goStep('axis'); return $('[aria-invalid]')?.focus(); }
    goStep(s, true); if (!host.contains(document.activeElement)) $('.gr-stage').focus({ preventScroll: true });   // the button pressed is gone
  }

  // ---- events
  const ACT = {
    print: () => print(true), 'turn-rows'() { const [a, b] = f.km.pair, to = g => g === a ? b : g === b ? a : g; change(() => { const k = f.km; [k.r[a], k.r[b]] = [k.r[b], k.r[a]]; for (const l of [k.print.who, k.print.check]) for (const x of l) x[0] = to(x[0]); }); showRows(); },
    'copy-at'() { const r = G.survival(f), l = G.lookup(f, r), up = f.km.dir === 'up'; copy([[inUnit('Time'), t('Group'), t(up ? 'With the event, %' : 'Survival, %'), t('95% CI, lower'), t('95% CI, upper'), t('Still followed')], ...l.rows.filter(x => !x.past).map(x => [x.t, groupName(f.groups[x.g]), share(x.s), ...(x.lower === undefined ? ['', ''] : [share(up ? x.upper : x.lower), share(up ? x.lower : x.upper)]), x.risk ?? ''])].map(x => x.join('\t')).join('\n')); },
    'odd-show'(b) { const x = found[+b.dataset.i]; sel = { curve: x.g, i: x.i[0] }; if (step !== 'points') goStep('points'); marks(); lens(spotOf(sel)); $('.gr-view').scrollIntoView({ block: 'nearest' }); $('.gr-stage').focus({ preventScroll: true }); },
    'odd-out'(b) { const x = found[+b.dataset.i]; change(() => x.i.forEach(i => { f.km.curves[x.g][i].off = true; })); sel = null; marks(); ($('.gr-odd button') || $('.gr-stage')).focus(); },
    'odd-back'(b) { change(() => f.km.curves[+b.dataset.g].forEach(p => { delete p.off; })); marks(); ($('.gr-odd button') || $('.gr-stage')).focus(); },
    'copy-hr'() { const m = G.survival(f).main; if (m) copy([m.hr, m.lower, m.upper].map(x => String(Number(x.toPrecision(5)))).join('\t')); }, swap() { change(() => { f.km.pair.reverse(); }); results(); $('[data-act="swap"]')?.focus(); },
    'use-way'(b) { const id = b.dataset.id; change(() => { f.km.use = id; }); fill(); lines(); $(`[data-way="${id}"] b`)?.focus(); }, 'curve-again'() { const g = f.now.g; change(() => { f.km.curves[g] = null; if (f.km.hid) f.km.hid[g] = null; }); sel = null; mend = ''; side(); marks(); $('.gr-stage').focus(); },
    'drop-point'() { change(() => { f.km.curves[sel.curve].splice(sel.i, 1); }); sel = null; side(); marks(); $('.gr-stage').focus(); }, 'drop-after'() { const c = f.km.curves[sel.curve], x = c[sel.i].x; change(() => { f.km.curves[sel.curve] = c.filter(p => p.x <= x); }); sel = null; marks(); $('.gr-stage').focus(); },
    mend(b) { mend = b.dataset.k; sel = null; side(); marks(); lens(null); ($('.gr-mend [aria-pressed="true"]') || $('.gr-mend .btn')).focus(); },
    new() { const el = $('.gr-new'), on = el.hidden, b = $('.gr-top [data-act="new"], .gr-back [data-act="new"]'); el.hidden = !on; b.setAttribute('aria-expanded', on); (on ? $('.gr-new [data-file]') : b).focus(); },
    async alone() { alone = true; drawStart(); $('.own #own-t').focus(); },
    example, 'to-axis': () => toStep('axis'), 'to-points': () => toStep('points'), step: b => toStep(b.dataset.step), undo() { if (!past.length) return; f = JSON.parse(past.pop()); lastWhy = ''; later(); side(); results(); marks(); lens(null); $('[data-act="undo"]')?.focus(); },
    open: b => reopen(b.closest('[data-id]').dataset.id), remove(b) { asking = b.closest('[data-id]').dataset.id; drawStart(); $('[data-act="remove-no"]')?.focus(); }, 'remove-no'() { asking = null; drawStart(); },
    async 'remove-yes'() { const k = asking; asking = null; try { await store.remove(k); own().put(k, null); } catch { problem = 'This figure could not be removed. Try again.'; } await start(); },
    async back() { await flush(); yours?.flush(); alone = false; f = null; problem = ''; await start(); $('[data-file]')?.focus(); },
    async file() { const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(image); }); save(`${(f.name || 'figure').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'figure'}.pooled.json`, JSON.stringify({ pooledFigure: 1, f, image: data }), 'application/json'); },
    csv: () => save('pooled-graph.csv', `\ufeff${G.toCSV(f, t)}`, 'text/csv'), patients: () => save('pooled-patients.csv', `\ufeff${G.patientsCSV(f, t)}`, 'text/csv'), table: () => openTable(), send,
    again(b) { const [a, i] = b.dataset.at; change(() => { f[a][i] = { v: f[a][i]?.v ?? '' }; }); marks(); axisErrors(); $('.gr-stage').focus(); }, 'no-bar'() { const n = G.next(f); change(() => { const it = f.items[n.item]; it.skip = true; delete it.p.hi; delete it.p.lo; }); marks(); },
    del(b) { const i = +b.closest('[data-item]').dataset.item; change(() => f.items.splice(i, 1)); sel = null; results(); marks(); ($(`tr[data-item] [data-act="del"]`) || $('.gr-stage')).focus(); },
    see(b) { const item = +b.closest('[data-item]').dataset.item, keys = G.parts(f, f.items[item]), at = sel?.item === item ? keys.indexOf(sel.key) : -1; sel = { item, key: keys[(at + 1) % keys.length] }; if (step !== 'points') goStep('points'); marks(); lens(spotOf(sel)); $('.gr-view').scrollIntoView({ block: 'nearest' }); $('.gr-stage').focus({ preventScroll: true }); },
    pick(b) { sel = JSON.parse(b.dataset.at); marks(); lens(spotOf(sel)); $('.gr-view').scrollIntoView({ block: 'nearest' }); $('.gr-stage').focus({ preventScroll: true }); },
    mag: b => setGlass({ times: +b.dataset.x }), centre: b => setGlass({ colour: b.dataset.c }),
    // The new group is read next only when the one being read already has points.
    'add-group'() {
      const e = $('[data-new]'), name = e.value.replace(/\s+/g, ' ').trim(), bad = badName(name); if (bad) { $('#gr-new-e').textContent = t(bad); e.setAttribute('aria-invalid', 'true'); return e.focus(); }
      change(() => { const i = f.groups.push({ name, n: '' }) - 1; if (isKM() ? read1(f.now.g) : f.items.some(x => x.g === f.now.g)) G.turn(f, i); }); side(); results(); marks(); $('[data-new]').focus();
    },
    'drop-group'(b) { const g = +b.dataset.g; change(() => G.drop(f, g)); sel = null; side(); results(); marks(); lens(null); (host.querySelectorAll('.gr-ln .gr-x')[Math.min(g, f.groups.length - 1)] || $('[data-new]')).focus(); toast(t('Name removed, with anything read for it. Undo brings it back.')); },
    'zoom-in': () => scale(1.5), 'zoom-out': () => scale(1 / 1.5), 'nudge-up': () => nudge(0, -.5), 'nudge-down': () => nudge(0, .5), 'nudge-left': () => nudge(-.5, 0), 'nudge-right': () => nudge(.5, 0),
  };
  function scale(k) { const s = $('.gr-stage'), cx = (s.scrollLeft + s.clientWidth / 2) / s.scrollWidth, cy = (s.scrollTop + s.clientHeight / 2) / s.scrollHeight, was = k > 1 ? 'zoom-in' : 'zoom-out'; zoom = Math.min(4, Math.max(1, zoom * k)); if (zoom < 1.1) zoom = 1; size(); s.scrollLeft = cx * s.scrollWidth - s.clientWidth / 2; s.scrollTop = cy * s.scrollHeight - s.clientHeight / 2; tools(); lens(null); ($(`[data-act="${was}"]:not([disabled])`) || s).focus(); }
  let drag = null, dragged = false, pressed = false;   // pressed: the mouse was used since the last Tab
  host.onclick = e => {
    const b = e.target.closest('button'); if (b?.dataset.act) return ACT[b.dataset.act]?.(b);
    if (!f || !e.target.closest('.gr-stage')) return; if (dragged) { dragged = false; return; }
    const m = mending(), d = e.target.closest('.gr-dot'); if (m === 'pen') return; if (placing() && !(m && d)) return put(placeOf(e), true); if (d && step !== 'plot') { sel = JSON.parse(d.dataset.at); marks(); lens(spotOf(sel)); }
  };
  host.onpointerdown = e => { dragged = false; pressed = true; if (mending() === 'pen') { if (e.button === 0 && e.target.closest?.('.gr-in')) { e.preventDefault(); $('.gr-stage').focus({ preventScroll: true }); way = [placeOf(e)]; way.id = e.pointerId; } return; } const d = e.target.closest?.('.gr-dot'); if (d && step !== 'plot' && e.button === 0) drag = { s: JSON.parse(d.dataset.at), x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; };
  addEventListener('pointermove', e => {
    if (!f || !here()) return;
    if (way && e.pointerId === way.id) { way.push(placeOf(e)); lines(); return lens(way.at(-1)); }
    if (drag && e.pointerId === drag.id) { if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return; if (!drag.on) { drag.on = true; sel = drag.s; lastWhy = ''; } e.preventDefault(); change(() => Object.assign(spotOf(sel), placeOf(e)), 'drag'); marks(); axisErrors(); return lens(spotOf(sel)); }
    if (e.pointerType === 'mouse' && e.target.closest?.('.gr-stage')) lens(placing() ? placeOf(e) : null);
  });
  const drop = e => {
    if (way && e.pointerId === way.id) { const l = way, w = l.map(p => p.x); way = null; if (e.type === 'pointerup' && Math.max(...w) - Math.min(...w) >= 3) { const first = !read1(f.now.g); change(() => G.redraw(pic.getContext('2d').getImageData(0, 0, pic.width, pic.height), l, f, f.now.g, Math.max(3, 7 * pic.width / pic.getBoundingClientRect().width))); if (first) side(); marks(); } else lines(); lens(null); return; }
    if (drag?.on) { dragged = true; lastWhy = ''; setTimeout(() => { dragged = false; }, 0); } drag = null; }; addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  host.addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && e.target.closest?.('.gr-stage') && !e.relatedTarget?.closest?.('.gr-stage') && !drag) lens(null); });
  // Tab goes from one text box to the next. The buttons and choices between them come after the last box, so the keyboard still reaches them all.
  function tab(e) {
    const all = [...host.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')].filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length && !x.closest('details:not([open]) > :not(summary)')), isBox = x => x.matches('input[type="text"], textarea');
    const boxes = all.filter(isBox), at = all.indexOf(e.target), mouse = pressed; pressed = false; if (!boxes.length || at < 0) return;
    const first = all.indexOf(boxes[0]), last = all.indexOf(boxes.at(-1)), rest = l => l.filter(x => !isBox(x)), order = [...all.slice(0, first), ...boxes, ...rest(all.slice(last)), ...rest(all.slice(first, last))];
    // After a click on the figure or a button, the next text box, whatever stands between.
    const near = mouse && !isBox(e.target) && (e.shiftKey ? all.slice(0, at).findLast(isBox) : all.slice(at).find(isBox)), to = near || order[order.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (!to) { (e.shiftKey ? all[0] : all.at(-1)).focus({ preventScroll: true }); return; }   // the browser goes on from there, out of the reader
    e.preventDefault(); to.focus(); if (to.matches('input[type="text"]')) to.select();
  }
  host.onkeydown = e => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing) return tab(e);
    if (e.target.closest('.gr-stage')) {
      const by = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key], far = e.shiftKey ? 5 : .5;
      if (by && sel) { e.preventDefault(); nudge(by[0] * far, by[1] * far); } else if (e.key === 'Enter') { e.preventDefault(); const p = spotOf(sel); put(p ? { x: p.x, y: p.y } : { x: pic.width / 2, y: pic.height / 2 }); }
      else if (['Delete', 'Backspace'].includes(e.key) && sel && 'curve' in sel) { e.preventDefault(); ACT['drop-point'](); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); ACT.undo(); $('.gr-stage').focus(); }
    } else if (e.key === 'Enter' && 'new' in e.target.dataset) { e.preventDefault(); ACT['add-group'](); } else if (e.key === 'Enter' && e.target.dataset.mark && !e.isComposing) { e.preventDefault(); if (axisOK()) toStep('points'); }
  };
  host.oninput = e => {
    const d = e.target.dataset, v = e.target.value; if (!f || e.target.tagName === 'SELECT' || e.target.type === 'checkbox' || e.target.type === 'file') return;
    if ('centre' in d) return setGlass({ colour: v.toLowerCase() }); if (d.gname) return rename(e.target);
    if (d.gcol) { change(() => { f.groups[+d.gcol].color = v.toLowerCase(); }, `colour ${d.gcol}`); e.target.parentElement.style.setProperty('--l', v); fill(); return lines(); }
    if ('name' in d) change(() => { f.name = v; }, 'name'); else if (d.k) { change(() => { const [, row, g] = /^([re])(\d+)$/.exec(d.k) || []; if (row) (f.km[row] ??= [])[+g] = v; else f.km[d.k] = v; if (row === 'r' || d.k === 't') { if (f.km.print) f.km.print = false; reading &&= reading === 'on' ? 'on' : ''; } }, d.k); tried[d.k] = false; fill(); lines(); } else if (d.gn) { change(() => { f.groups[+d.gn].n = v; }, `n${d.gn}`); fill(); } else if (d.mark) { const [a, i] = d.mark; change(() => { (f[a][i] ??= { v: '' }).v = v; }, d.mark); ask(); fill(); if (axisOK()) axisErrors(); }
    else if (d.now === 'time') change(() => { const n = G.next(f), it = f.items[n.item], time = G.stamp(f, v); f.now.time = time; if (it && it.g === f.now.g) it.time = time; }, 'time'), ask(); else if (d.s) { change(() => { f.to[d.s] = v; }, d.s); over(); }
    else if (d.i === 'time') { change(() => { f.items[+e.target.closest('[data-item]').dataset.item].time = v; }, 'item time'); fill(); }
    else if (d.i === 'n') { const g = f.items[+e.target.closest('[data-item]').dataset.item].g; change(() => { f.groups[g].n = v; }, `n${g}`); for (const r of host.querySelectorAll('tr[data-item]')) if (f.items[+r.dataset.item].g === g) { const i = r.querySelector('[data-i="n"]'); if (i !== e.target) i.value = v; } fill(); }
  };
  host.onchange = e => {
    const d = e.target.dataset, v = e.target.value; if ('file' in d) { const x = e.target.files[0]; e.target.value = ''; if (x) read(x); return; } if (!f) return;
    if (d.k) { tried[d.k] = true; return fill(); }
    if ('unit' in d) { const at = e.target.id; change(() => G.setUnit(f, v)); side(); results(); marks(); return $(`#${at}`)?.focus(); }
    // "24 h" typed in full: the unit moves to the choice beside the box, unless the figure has another one.
    if (d.now === 'time') { const u = split(v)?.unit; if (u && !f.unit) { f.unit = u; later(); } e.target.value = inBox(f.now.time); const s = $('#gr-tu'); if (s) s.value = G.unit(f); return; }
    if (d.i === 'time') { const it = f.items[+e.target.closest('[data-item]').dataset.item], time = G.stamp(f, v); if (time !== v) { change(() => { it.time = time; }, 'item time'); e.target.value = time; fill(); } return; }
    if (d.gname) { const n = groupName(f.groups[+d.gname]), why = $(`#gr-gn${d.gname}`); if (why.textContent) toast(why.textContent); why.textContent = ''; e.target.removeAttribute('aria-invalid'); e.target.value = n; return; }
    if ('pick' in d) { change(() => { f.km.pick = v; }); sel = null; side(); marks(); return $('[data-pick]').focus(); }
    if (d.pair) { change(() => { const i = +d.pair, was = f.km.pair[i]; f.km.pair[i] = +v; if (f.km.pair[1 - i] === +v) f.km.pair[1 - i] = was; }); results(); return $(`[data-pair="${d.pair}"]`).focus(); }
    if (d.o) { change(() => { if (d.o === 'dir') { f.km.dir = v; return; } f[d.o] = d.o === 'ends' ? +v : v; if (d.o === 'kind') { tried.plot = false; f.ends = v === 'bar' ? 1 : 2; f.xon = v === 'km'; if (v === 'km') { f.km ??= G.km(); if (f.groups.length < 2) { f.groups.push({ name: ['Control', 'Intervention'].find(n => !same(f.groups[0], n)), n: '' }); f.km.pair = [0, 1]; } } } }); side(); results(); marks(); $(`[data-o="${d.o}"]`)?.focus(); }
    else if (d.tick) { change(() => { f[d.tick] = e.target.checked; }); side(); results(); marks(); $(`[data-tick="${d.tick}"]`)?.focus(); }
    else if (d.now === 'g') { change(() => G.turn(f, +v)); sel = null; mend = ''; side(); marks(); $('[data-now="g"]').focus(); }
    else if (d.i === 'g') { const i = +e.target.closest('[data-item]').dataset.item; change(() => { f.items[i].g = +v; }); results(); marks(); $(`tr[data-item="${i}"] [data-i="g"]`).focus(); } else if (d.mark) axisErrors();
  };
  document.addEventListener('paste', e => { if (!here()) return; const x = [...(e.clipboardData?.files || [])].find(x => PICTURE.test(x.type)); if (x) { e.preventDefault(); read(x); } });
  host.ondragover = e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); host.classList.add('gr-over-it'); } }; host.ondragleave = () => host.classList.remove('gr-over-it');
  host.ondrop = e => { host.classList.remove('gr-over-it'); const x = e.dataTransfer?.files?.[0]; if (x) { e.preventDefault(); read(x); } };
  return {
    // key: a figure to open, from a source in the extraction table.
    async show(key) { if (key && key !== id) return reopen(key); if (key && f) return; if (!f) return alone && $('.own') ? undefined : start(); try { kept = await table.read(); } catch { /* keep the last one */ } results(); marks(); },
    redraw: () => draw(),
    // A page of a paper, from pdf-page.js.
    // sheet: this is a whole page, so only the part with the graph goes to an account (project.js).
    async add(file, from) { await read(file); if (f && from) { f.to.page = from; f.sheet = true; later(); } },
    // For project-page.js: write what is waiting, and put the open figure away.
    async flush() { yours?.flush(); await flush(); }, async close() { await flush(); if (!f) return; f = null; id = null; if (here()) await start(); },
    // Someone signed out: nothing of theirs stays on the page.
    async clear() { yours?.flush(); await flush(); f = id = kept = null; list = []; alone = false; host.innerHTML = ''; if (here()) await start(); },
  };
}
// Where 0 and 30 lie on the axis of the example (tools/graph/figures.R): depression scores in the Beat the Blues trial.
const EXAMPLE = [{ x: 83.6, y: 399, v: '0' }, { x: 83.6, y: 33.6, v: '30' }];
// The same for the survival example, a trial in colon cancer: its axes, and the numbers at risk printed under it.
const CURVES = { y: [{ x: 178.6, y: 377.1, v: '0' }, { x: 178.6, y: 32.8, v: '100' }], x: [{ x: 199.4, y: 390.9, v: '0' }, { x: 720.2, y: 390.9, v: '96' }],
  groups: [{ name: '5-FU + levamisole', n: '304' }, { name: 'Observation', n: '315' }], km: { ...G.km(), dir: 'down', t: '0 12 24 36 48 60 72 84 96', r: ['304 279 244 226 205 187 128 52 12', '315 291 239 205 177 160 101 41 7'] } };
