// A paper beside the extraction table: click a number to put it in the chosen cell, or select a result to have it read.
// The numbers are found by pdf-text.js and kept, with their source, by extract.js. PDF.js draws the page. It is loaded from the
// public server only when someone opens a paper; the paper itself stays in this browser.
import * as D from './pdf-text.js';
import { mend } from './pdf-glyph.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/';
let lib = null;
export const library = () => lib ??= import(`${PDFJS}legacy/build/pdf.min.mjs`).then(L => { L.GlobalWorkerOptions.workerSrc = `${PDFJS}legacy/build/pdf.worker.min.mjs`; return L; }).catch(e => { lib = null; throw e; });

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICON = { prev: 'M9 3L5 7l4 4', next: 'M5 3l4 4-4 4', back: 'M9 3L5 7l4 4', skip: 'M5 3l4 4-4 4', out: 'M3 7h8', in: 'M7 3v8M3 7h8', turn: 'M11 7a4 4 0 1 1-1.3-3M10 1.5V4H7.5', close: 'M3 3l8 8M11 3l-8 8' };
const SPREAD = 12e6;   // the most pixels one page is drawn with

// split: holds the table and the paper. table: what initExtract returns. graph({ file, name, page }): send a picture of the page to the graph reader.
// reader: what initReader returns (reader-page.js). It gets the text of every page and lists the results in it.
export function initPaper({ host, split, t, toast, store, table, graph, reader = null }) {
  const T = (s, v) => esc(t(s, v)), $ = s => host.querySelector(s);
  let shown = false, doc = null, id = null, name = '', labels = null, at = 1, zoom = 1, turns = {}, view = null, page = null;   // the open paper; page: what pdf-text.js read on it
  let list = [], asking = null, problem = '', busy = false, unsaved = false, signs = new Map(), spot = null, say = null, cur = -1, chosen = null, lit = null, turn = 0, drawing = null, going = null;
  const icon = k => `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="${ICON[k]}"/></svg>`, tool = (k, label, off) => `<button class="btn sm quiet gr-i" type="button" data-pd="${k}" aria-label="${T(label)}" title="${T(label)}"${off ? ' disabled' : ''}>${icon(k)}</button>`;
  const labelOf = n => labels?.[n - 1] || String(n);

  // ---- the first screen
  async function shelf() { try { list = (await store.list()); } catch { list = []; } if (!doc && shown) draw(); }
  const startHTML = () => `<div class="pd-top"><h2>${T('Open a study')}</h2></div><p class="hint">${T('Pooled reads the whole paper and lists the results in its tables and in its sentences. You choose which ones to add to your data.')}</p>
    <div class="gr-drop"><div class="tools"><label class="btn file primary">${T('Choose a PDF')}<input type="file" data-file accept="application/pdf,.pdf"></label><button class="btn" type="button" data-pd="example">${T('Example')}</button></div><p>${T('The PDF stays in this browser. It is not uploaded.')}</p></div>
    <p class="cv-err pd-no" role="alert">${busy ? '' : problem ? T(problem, { name }) : ''}</p>${busy ? `<p class="pd-busy" role="status">${T('Opening the paper…')}</p>` : ''}
    ${list.length ? `<h3>${T('Your papers')}</h3><ul class="gr-list pd-list">${list.map(r => `<li data-id="${esc(r.id)}"><b><bdi>${esc(r.name)}</bdi></b>${asking === r.id ? `<span>${T('Remove this paper from this browser? Your table keeps its numbers.')}</span><span class="tools"><button class="btn sm danger" type="button" data-pd="remove-yes">${T('Remove')}</button><button class="btn sm quiet" type="button" data-pd="remove-no">${T('Cancel')}</button></span>`
      : `<span class="tools"><button class="btn sm" type="button" data-pd="open" aria-label="${esc(`${t('Open')}: ${r.name}`)}">${T('Open')}</button><button class="btn sm quiet" type="button" data-pd="remove" aria-label="${esc(`${t('Remove')}: ${r.name}`)}">${T('Remove')}</button></span>`}</li>`).join('')}</ul>` : ''}`;

  // ---- opening
  const keyOf = async bytes => { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)); return [...h.slice(0, 12)].map(b => b.toString(16).padStart(2, '0')).join(''); };
  async function open(file, title, mark) {
    const mine = ++turn; busy = true; problem = ''; name = title; close(); draw(); let L;
    try { L = await library(); } catch { if (mine !== turn) return; busy = false; problem = 'The PDF reader could not load. Check your connection and try again.'; return draw(); }
    try {
      const bytes = await file.arrayBuffer(), key = await keyOf(bytes);
      const d = await L.getDocument({ data: new Uint8Array(bytes), cMapUrl: `${PDFJS}cmaps/`, cMapPacked: true, standardFontDataUrl: `${PDFJS}standard_fonts/`, wasmUrl: `${PDFJS}wasm/`, iccUrl: `${PDFJS}iccs/`, enableXfa: false, isEvalSupported: false }).promise;
      if (mine !== turn) return d.destroy();
      [doc, id, name, at, zoom, turns, signs, spot, say, chosen, busy, lit] = [d, key, title, mark?.page || 1, 1, {}, new Map(), null, null, null, false, mark || null]; if (mark) turns[mark.page] = mark.turn;
      labels = await d.getPageLabels().catch(() => null); if (mine !== turn) return;
      try { await store.put({ id: key, name, changed: Date.now(), image: file }); unsaved = false; } catch { unsaved = true; } if (mine !== turn) return;
      split.classList.add('on'); draw(); goTo(at); table.refresh(); readAll(d);
    } catch (e) {
      if (mine !== turn) return; busy = false; doc = null; problem = e?.name === 'PasswordException' ? 'This PDF is locked with a password. Save a copy without one, then open the copy.' : 'This file could not be opened as a PDF.'; shelf(); draw();
    }
  }
  function close() { drawing?.cancel(); drawing = null; doc?.loadingTask?.destroy().catch(() => {}); if (doc) reader?.stop(); doc = page = view = null; }
  async function reopen(key, mark) {
    let r = null; try { r = await store.get(key); } catch { /* no storage */ }
    if (r) return open(r.image, r.name, mark); turn++; close(); busy = false; name = mark?.name || ''; problem = name ? 'This paper is not in this browser any more. Open “{name}” again to see where the number is.' : 'This paper is not in this browser any more.'; lit = mark || null; draw(); shelf();
  }
  const read = f => open(f, (f.name || '').replace(/\.pdf$/i, '').slice(0, 200) || t('Paper'), lit);
  // The text of a page, with the signs its fonts lost put back (pdf-glyph.js).
  const textOf = async (p, d = signs) => mend(p, await p.getTextContent(), d);
  // Every page is read once, for the list of results beside the paper.
  async function readAll(d) {
    if (!reader) return; const pages = [], n = Math.min(d.numPages, 80), known = signs; reader.start({ id, name, pages: n });
    for (let i = 1; i <= n; i++) {
      let x = { runs: [], numbers: [], chars: 0, turn: 0, width: 600, height: 800 };
      try { const p = await d.getPage(i), c = await textOf(p, known), v = r => p.getViewport({ scale: 1, rotation: (p.rotate + r) % 360 }); if (d !== doc) return; x = D.read(c, v(0)); if (x.turn) x = { ...D.read(c, v(x.turn)), turn: x.turn }; } catch { if (d !== doc) return; }
      pages.push(x); if (i % 4 === 0) { reader.step(i); await new Promise(r => setTimeout(r)); if (d !== doc) return; }
    }
    const meta = await d.getMetadata().catch(() => null); if (d !== doc) return; reader.read({ pages, labels, info: meta?.info || {}, cut: d.numPages > n });
  }

  // ---- the open paper
  function draw() {
    if (!shown) return; host.innerHTML = `<section class="card pd" aria-label="${T('Paper')}">${doc ? paperHTML() : startHTML()}</section>`; if (doc) { refresh(); if (page) lay(); }
  }
  const paperHTML = () => `<div class="pd-top"><b class="pd-name"><bdi>${esc(name)}</bdi></b><button class="btn sm quiet" type="button" data-pd="shelf">${T('Other papers')}</button></div>
    <div class="pd-aim"></div><p class="pd-say" role="status"></p><p class="cv-err pd-keep">${unsaved ? T('This browser had no room to keep the paper, so open it again next time. Your numbers are safe.') : ''}</p>
    <div class="pd-tools"><span>${tool('prev', 'Previous page', at <= 1)}<select data-go aria-label="${T('Page')}">${Array.from({ length: doc.numPages }, (_, i) => `<option value="${i + 1}"${i + 1 === at ? ' selected' : ''}>${esc(labelOf(i + 1) === String(i + 1) ? `${i + 1} / ${doc.numPages}` : `${labelOf(i + 1)} (${i + 1} / ${doc.numPages})`)}</option>`).join('')}</select>${tool('next', 'Next page', at >= doc.numPages)}</span><span>${tool('out', 'Zoom out', zoom <= 1)}${tool('in', 'Zoom in', zoom >= 4)}${tool('turn', 'Turn the page')}</span><button class="btn sm quiet" type="button" data-pd="graph">${T('Read a graph on this page')}</button></div>
    <div class="pd-view"><div class="pd-stage" tabindex="0" role="group" aria-label="${T('The page. Arrow keys move from number to number, and Enter puts one in the table.')}"></div><div class="pd-pick" hidden></div></div><p class="pd-none cv-note" hidden></p><p class="sr pd-now" aria-live="polite"></p>`;

  async function goTo(n, keep) {
    if (!doc) return; const mine = doc, job = going = {}; at = n; const box = $('.pd-page'); if (box) box.dataset.ready = '';
    let p, c; try { p = await mine.getPage(n); c = await textOf(p); } catch { if (going === job) { problem = 'This page could not be read.'; toast(t(problem)); } return; } if (going !== job || mine !== doc) return;
    const look = r => p.getViewport({ scale: 1, rotation: (p.rotate + r) % 360 }); if (!(n in turns)) turns[n] = D.read(c, look(0)).turn;
    view = { p, look: look(turns[n]) }; page = D.read(c, view.look); cur = -1; chosen = null; if (!keep) draw(); else lay();
  }
  // Lays out the page at the current size: the picture, the words over it, then the marks.
  let width = 0;
  function lay() {
    const st = $('.pd-stage'); if (!st || !view) return; drawing?.cancel(); drawing = null;
    width = st.clientWidth; const w = Math.max(200, width) * zoom, k = w / view.look.width, h = view.look.height * k, dpr = Math.min(3, devicePixelRatio || 1, Math.sqrt(SPREAD / (w * h)));
    st.innerHTML = `<div class="pd-page drawing" data-at="${at}" data-w="${Math.round(view.look.width)}" data-ready="" style="width:${w}px;height:${h}px"><canvas></canvas><div class="pd-found"></div><div class="pd-marks"></div><div class="pd-words"></div></div>`;
    const c = st.querySelector('canvas'), v = view.p.getViewport({ scale: k * dpr, rotation: view.look.rotation }); c.width = Math.round(v.width); c.height = Math.round(v.height);
    drawing = view.p.render({ canvas: c, viewport: v }); drawing.promise.then(() => st.querySelector('canvas') === c && c.parentNode.classList.remove('drawing'), () => {});
    const x = document.createElement('canvas').getContext('2d'); x.font = '100px sans-serif';
    st.querySelector('.pd-words').innerHTML = page.runs.map((r, i) => `<span data-r="${i}" style="left:${(r.x * k).toFixed(1)}px;top:${((r.y - .85 * r.h) * k).toFixed(1)}px;font-size:${(r.h * k).toFixed(2)}px;transform:scaleX(${(r.w / (x.measureText(r.str).width * r.h / 100 || 1)).toFixed(4)})">${esc(r.str)}</span>`).join('');
    const no = $('.pd-none'); no.hidden = page.chars > 20; no.textContent = no.hidden ? '' : t('This page is a picture, so there are no numbers to click. Type them into the table, or use “Read a graph on this page” for a figure.');
    refresh(); found(); if (lit?.doc === id && lit.page === at) { const m = $('.pd-mark.on'); if (m) { st.scrollTop = Math.max(0, m.offsetTop - st.clientHeight / 3); st.scrollLeft = Math.max(0, m.offsetLeft - st.clientWidth / 2); } }
    st.firstChild.dataset.ready = 'yes';
  }
  // The result chosen in the list beside the paper: its words are marked, and the page moves to them.
  function found(move = true) {
    const st = $('.pd-stage'), el = st?.querySelector('.pd-found'); if (!el || !view) return; const on = spot && spot.page === at && (spot.turn || 0) === (turns[at] || 0);
    el.innerHTML = on ? spot.boxes.map(b => `<i style="${boxStyle(b, 2)}"></i>`).join('') : ''; if (on && move) { const i = el.firstChild; if (i) { st.scrollTop = Math.max(0, i.offsetTop - st.clientHeight / 3); st.scrollLeft = Math.max(0, i.offsetLeft - st.clientWidth / 4); } }
  }
  const boxStyle = (m, pad = 1.5) => { const { width: w, height: h } = view.look; return `left:${100 * (m.x - pad) / w}%;top:${100 * (m.y - pad) / h}%;width:${100 * (m.w + 2 * pad) / w}%;height:${100 * (m.h + 2 * pad) / h}%`; };
  // What follows the table: the cell being filled, and the marks of numbers already taken.
  function refresh() {
    if (!shown || !doc) return; const a = table.aim(), el = $('.pd-aim'); if (!el) return; const every = table.marks(), all = every.filter(m => m.doc === id), mine = m => m.study === a.study;
    // Numbers of one study from two papers, or two studies from one paper, are more often a slip than meant.
    const other = a?.study && !all.some(mine) && (every.find(mine) || all.find(m => m.study));
    el.innerHTML = a ? `<div><small>${T('Click a number for')}</small><b><bdi>${esc(a.study || '–')}</bdi>${a.time ? ` · <bdi>${esc(a.time)}</bdi>` : ''}</b> <span><bdi>${esc(a.arm)}</bdi> · <strong>${esc(a.label)}</strong></span></div><span class="pd-step">${tool('back', 'Previous cell')}${tool('skip', 'Next cell')}</span>${other ? `<p class="cv-note warn">${other.study === a.study ? T('The other numbers of {a} came from another paper, “{name}”. Check that the right one is open.', { a: a.study, name: other.name || '' }) : T('This paper was used for another study, {b}. Check that it is the right one for {a}.', { a: a.study, b: other.study })}</p>` : ''}` : '';
    const s = $('.pd-say'); if (s) s.innerHTML = say ? `<span${say.bad ? ' class="cv-err"' : ''}>${esc(say.text)}</span>${say.undo ? ` <button class="btn sm quiet" type="button" data-pd="undo">${T('Undo')}</button>` : ''}` : '';
    const m = $('.pd-marks'); if (m && view) m.innerHTML = all.filter(m => m.page === at && m.turn === turns[at]).map(m => `<i class="pd-mark${lit && lit.x === m.x && lit.y === m.y && lit.page === m.page ? ' on' : ''}" style="${boxStyle(m)}" title="${esc(`${m.study}, ${m.arm}, ${m.label}`)}"></i>`).join('') + (cur >= 0 ? `<i class="pd-cur" style="${boxStyle(page.numbers[cur], 2.5)}"></i>` : '');
  }
  const tell = (text, o = {}) => { say = { text, undo: say?.undo, ...o }; refresh(); };   // a click that put nothing in leaves the last Undo
  const markFor = (b, place, line) => ({ doc: id, name, page: at, label: labelOf(at), turn: turns[at], x: b.x, y: b.y, w: b.w, h: b.h, place, line });
  function use(n) {
    if (!table.aim()) return tell(t('Choose a cell in the table first.'), { bad: 1 }); lit = null;
    const r = table.put(n.v, n.pct, markFor(n, D.place(page, n), D.quote(page, n))); if (r.error) return tell(t(...r.error), { bad: 1 });
    tell(`${t('{x} went into {arm}, {label}.', { x: r.v, arm: r.arm, label: r.label })}${n.odd ? ` ${t('The PDF lost or blurred something beside this number, such as −, ± or a decimal point. Check it on the page.')}` : ''}`, { undo: 1, bad: n.odd });
  }

  // ---- selecting words
  function picked() {
    const s = getSelection(), st = $('.pd-words'); if (!s.rangeCount || s.isCollapsed || !st || !page) return null; const r = s.getRangeAt(0); if (!st.contains(r.commonAncestorContainer) && !r.commonAncestorContainer.contains?.(st)) return null;
    const l = [...st.children].filter(x => r.intersectsNode(x)); if (!l.length) return null; const a = l[0], b = l.at(-1), from = r.startContainer === a.firstChild ? r.startOffset : 0, to = r.endContainer === b.firstChild ? r.endOffset : b.textContent.length;
    const text = D.words(page, [+a.dataset.r, from], [+b.dataset.r, to]); if (!/\d/.test(text) || text.length > 600) return null;
    const boxes = l.map((x, i) => { const q = page.runs[+x.dataset.r], x0 = q.at[i ? 0 : from], x1 = q.at[i === l.length - 1 ? to : q.str.length]; return [x0, q.y - .78 * q.h, x1, q.y + .22 * q.h]; }), x = Math.min(...boxes.map(q => q[0])), y = Math.min(...boxes.map(q => q[1]));
    const n = page.numbers.find(q => q.run === +a.dataset.r && q.to > from); return { text, box: { x, y, w: Math.max(...boxes.map(q => q[2])) - x, h: Math.max(...boxes.map(q => q[3])) - y }, place: n ? D.place(page, n) : '' };
  }
  document.addEventListener('selectionchange', () => {
    const el = $('.pd-pick'); if (!el || !shown) return; const now = picked(); if (!now && host.contains(document.activeElement) && document.activeElement.dataset.pd === 'words') return; chosen = now; const a = table.aim();
    el.hidden = !chosen; el.innerHTML = chosen ? `<q><bdi>${esc(chosen.text.length > 90 ? `${chosen.text.slice(0, 88)}…` : chosen.text)}</bdi></q>${a ? `<button class="btn primary sm" type="button" data-pd="words" aria-label="${esc(`${t('Read this for {study}, {arm}', { study: a.study || '–', arm: a.arm })}: ${chosen.text}`)}">${T('Read this for {study}, {arm}', { study: a.study || '–', arm: a.arm })} </button>` : `<span>${T('Choose a cell in the table first.')}</span>`}` : '';
  });

  // ---- events
  const point = e => { const b = $('.pd-page').getBoundingClientRect(), k = view.look.width / b.width; return [(e.clientX - b.left) * k, (e.clientY - b.top) * k, Math.max(3, (e.pointerType === 'touch' ? 14 : 4) * k)]; };
  const ACT = {
    shelf() { turn++; close(); split.classList.remove('on'); problem = ''; lit = spot = null; draw(); table.refresh(); shelf(); $('[data-file]')?.focus(); },
    async example() { try { const r = await fetch(new URL('paper-example.pdf', import.meta.url)); if (!r.ok) throw new Error('missing'); await open(await r.blob(), t('Example paper (made up)')); } catch { busy = false; problem = 'The example could not load. Check your connection and try again.'; draw(); } },
    open(b) { reopen(b.closest('li').dataset.id); }, remove(b) { asking = b.closest('li').dataset.id; draw(); $('[data-pd="remove-no"]').focus(); }, 'remove-no'() { asking = null; draw(); $('[data-pd="open"]')?.focus(); },
    async 'remove-yes'() { const k = asking; asking = null; try { await store.remove(k); } catch { /* it stays in the list */ } await shelf(); $('[data-file]')?.focus(); },
    prev() { step(-1); }, next() { step(1); }, 
    out() { zoom = Math.max(1, zoom / 1.35); size('out'); }, in() { zoom = Math.min(4, zoom * 1.35); size('in'); }, turn() { turns[at] = ((turns[at] || 0) + 90) % 360; goTo(at); },
    back() { table.step(-1); }, skip() { table.step(1); }, undo() { table.undo(); tell(t('Taken out again.'), { undo: 0 }); },
    words() { if (!chosen) return; const c = chosen; getSelection().removeAllRanges(); chosen = null; $('.pd-pick').hidden = true; say = null; lit = null; table.words(c.text, markFor(c.box, c.place, c.text)); },
    async graph() {
      const b = $('[data-pd="graph"]'); b.disabled = true; const k = Math.min(3, 2400 / view.look.width), v = view.p.getViewport({ scale: k, rotation: view.look.rotation }), c = document.createElement('canvas'), [n, label] = [name, labelOf(at)]; c.width = Math.round(v.width); c.height = Math.round(v.height);
      try { await view.p.render({ canvas: c, viewport: v, intent: 'print' }).promise; const blob = await new Promise(r => c.toBlob(r, 'image/png')), title = `${n}, ${t('p. {n}', { n: label })}`; graph({ file: new File([blob], `${title}.png`, { type: 'image/png' }), page: label }); } catch { toast(t('This page could not be read.')); } b.disabled = false;
    },
  };
  const step = d => { const n = at + d; if (n >= 1 && n <= doc.numPages) { goTo(n).then(() => ($(`[data-pd="${d < 0 ? 'prev' : 'next'}"]:not([disabled])`) || $('.pd-stage'))?.focus({ preventScroll: true })); } };
  const size = k => { const s = $('.pd-stage'), mid = (s.scrollTop + s.clientHeight / 2) / s.scrollHeight, across = (s.scrollLeft + s.clientWidth / 2) / s.scrollWidth; $('[data-pd="out"]').disabled = zoom <= 1; $('[data-pd="in"]').disabled = zoom >= 4; lay(); s.scrollTop = mid * s.scrollHeight - s.clientHeight / 2; s.scrollLeft = across * s.scrollWidth - s.clientWidth / 2; $(`[data-pd="${k}"]`).focus(); };
  host.addEventListener('click', e => {
    const b = e.target.closest('[data-pd]'); if (b) { if (!b.disabled) ACT[b.dataset.pd]?.(b); return; }
    if (!e.target.closest('.pd-page') || !page || e.detail > 1 || picked()) return; const n = D.at(page, ...point(e)); if (n) { cur = -1; use(n); }
  });
  host.addEventListener('mousemove', e => { const p = e.target.closest('.pd-page'); if (!p || !page) return; const n = D.at(page, ...point(e)); let h = p.querySelector('.pd-hov'); if (!n) { h?.remove(); p.classList.remove('over'); return; } if (!h) { h = document.createElement('i'); h.className = 'pd-hov'; p.append(h); } h.style.cssText = boxStyle(n, 2.5); p.classList.add('over'); });
  host.addEventListener('change', e => { const d = e.target.dataset; if ('file' in d && e.target.files[0]) read(e.target.files[0]); if ('go' in d) goTo(+e.target.value).then(() => $('[data-go]')?.focus()); });
  host.addEventListener('keydown', e => {
    if (!e.target.matches('.pd-stage') || !page) return; const N = page.numbers, by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], line = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); return step(e.key === 'PageDown' ? 1 : -1); } if (e.key === 'Enter' && cur >= 0) { e.preventDefault(); return use(N[cur]); } if (!(by || line) || !N.length) return; e.preventDefault();
    if (cur < 0) cur = 0; else if (by) cur = Math.min(N.length - 1, Math.max(0, cur + by));
    else { const c = N[cur], far = N.map((n, i) => [i, line * (n.y - c.y), Math.abs(n.x - c.x)]).filter(x => x[1] > .5 * c.h).sort((a, b) => a[1] + a[2] / 4 - b[1] - b[2] / 4)[0]; if (far) cur = far[0]; }
    refresh(); const n = N[cur], el = $('.pd-cur'), st = $('.pd-stage'), y = el.offsetTop; if (y < st.scrollTop + 20 || y > st.scrollTop + st.clientHeight - 40) st.scrollTop = y - st.clientHeight / 2; $('.pd-now').textContent = `${n.v}${n.pct ? '%' : ''}: ${D.quote(page, n).slice(0, 160)}`;
  });
  host.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); host.classList.add('gr-over-it'); } }); host.addEventListener('dragleave', e => { if (!host.contains(e.relatedTarget)) host.classList.remove('gr-over-it'); });
  host.addEventListener('drop', e => { host.classList.remove('gr-over-it'); const f = e.dataTransfer?.files?.[0]; if (f) { e.preventDefault(); read(f); } });
  let wait = 0; new ResizeObserver(() => { clearTimeout(wait); wait = setTimeout(() => { const s = $('.pd-stage'); if (s?.clientWidth && Math.abs(s.clientWidth - width) > 3) lay(); }, 150); }).observe(host);

  return {
    isOpen: () => !!doc, refresh, redraw: draw, id: () => id, labelOf,
    // A result in the list: { page (from 1), turn, boxes }. go: also scroll to the paper, where it stands above the list.
    show(x, go) { spot = x; lit = null; if (!doc || !x) return found(false); if (go && host.getBoundingClientRect().bottom < 120) host.scrollIntoView(); if (x.page === at && view && page) return found(); if (x.turn) turns[x.page] = x.turn; goTo(x.page); },
    // mark: a number's place, to open the paper there.
    open(mark) {
      const was = shown; shown = true; host.hidden = false; if (mark) { spot = null; say = null; } lit = mark || null;
      if (mark && doc && mark.doc === id) { turns[mark.page] = mark.turn; goTo(mark.page); host.scrollIntoView({ block: 'nearest' }); } else if (mark) { reopen(mark.doc, mark); host.scrollIntoView({ block: 'nearest' }); } else if (!was) { draw(); if (!doc) shelf(); }
    },
  };
}
