import { SCENARIOS, RATIO, TAU, THEMES, PLOT_DEFAULTS, PLOT_LANGS, LOO_FROM_FOREST, AUTO, AUTO_DRIVER, withAuto, dataFrameCode, modelCode, forestCode, funnelCode, looCode, looForestCode, fullScript, looHasP } from './scenarios.js';
import { LANGS, t, getLang, isRTL, loadLang, chosenLang, rememberLang, translateStatic, restoreStatic } from './i18n.js';
import { previewFit } from './preview.js';
import { startEngine, onEngine, engineState, engineVersions, fitModel, results as runR, forestSVG, plotSVG, plotPDF } from './engine.js';
import { svgToCanvas, canvasToTIFF } from './raster.js';
import { initAccount, saveToAccount, renderLibrary, renderProfile, accountsOn } from './account.js';

{
// ---------------------------------------------------------------- helpers
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const clone = o => JSON.parse(JSON.stringify(o));
const isNum = v => v !== '' && v != null && !Number.isNaN(+v) && Number.isFinite(+v);
// Numbers, intervals and study names keep left-to-right order inside Arabic text.
const ltr = s => `<bdi dir="ltr">${s}</bdi>`;
const lower = s => s.toLocaleLowerCase(getLang());
const ICON = {
  err: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5"/></svg>',
  warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8l6.6 12H1.4z"/><path d="M8 6.5v3.2M8 11.6v.4"/></svg>',
  info: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 7.2v4M8 4.8v.4"/></svg>',
  ok: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M5 8.3l2 2 4-4.3"/></svg>',
  x: '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg>',
  arrow: '<svg class="ar" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
};

// The language: load its words and translate the page's fixed text before anything is drawn.
await loadLang(chosenLang());
translateStatic();
const onLang = [];   // redraws to run when the language changes

let toastT;
function toast(msg, action) {
  const t = $('toast'), a = $('toast-a');
  $('toast-t').textContent = msg;
  a.hidden = !action; t.classList.toggle('act', !!action);
  a.onclick = action ? () => { t.classList.remove('on', 'act'); action.fn(); } : null;
  if (action) a.textContent = action.label;
  t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on', 'act'), action ? 8000 : 2600);
}

// downloads: the claude.ai capability when present, a normal download elsewhere
let dlCap = null;
try { window.claude?.use?.('downloads').then(d => { dlCap = d; }).catch(() => {}); } catch { /* not in claude.ai */ }
async function saveFile(name, data, mime, altName) {
  if (dlCap) {
    try { await dlCap.save({ filename: name, data }); toast(t('Saved {name}', { name })); return; }
    catch (e) {
      if (e?.code === 'declined') return;
      if (e?.code === 'rejected_extension' && altName) return saveFile(altName, data, mime);
      if (e?.code === 'rate_limited') { toast(t('Another save is waiting for your answer.')); return; }
      if (typeof data === 'string') return textFallback(name, data);
      toast(t('This view cannot save files. Open Pooled in a browser tab to export.')); return;
    }
  }
  try {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch { if (typeof data === 'string') textFallback(name, data); }
}
function textFallback(name, text) {
  $('dlg-text-h').textContent = t('Copy {name}', { name });
  $('dlg-text-area').value = text;
  $('dlg-text').showModal();
}
$('dlg-text-copy').addEventListener('click', () => copyText($('dlg-text-area').value));
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast(t('Copied to the clipboard')); }
  catch { toast(t('Select the text and copy it with Ctrl+C or Cmd+C')); }
}

// ---------------------------------------------------------------- formatting
const SM_NAME = { OR: 'Odds ratio', RR: 'Risk ratio', RD: 'Risk difference', MD: 'Mean difference', SMD: 'Standardised mean difference', HR: 'Hazard ratio', PLOGIT: 'Proportion', PFT: 'Proportion', PAS: 'Proportion', PLN: 'Proportion', PRAW: 'Proportion', MRAW: 'Mean', MLN: 'Mean' };
const SM_ABBR = { OR: 'OR', RR: 'RR', RD: 'RD', MD: 'MD', SMD: 'SMD', HR: 'HR', PLOGIT: '', PFT: '', PAS: '', PLN: '', PRAW: '', MRAW: '', MLN: '' };
function fmt(x, d = 2) {
  if (x == null || !Number.isFinite(x)) return 'NA';
  const a = Math.abs(x);
  if (a !== 0 && a < 10 ** -d * 5) return x.toPrecision(2);
  return x.toFixed(d).replace(/^-(0\.0+)$/, '$1');
}
function fmtP(p) {
  if (p == null || !Number.isFinite(p)) return 'NA';
  if (p < 0.0001) return '< 0.0001';
  if (p < 0.001) return p.toFixed(4);
  return p.toFixed(p < 0.01 ? 3 : 2).replace(/\.?0+$/, m => m.startsWith('.') ? '' : m) || '0';
}
const pText = p => (p != null && p < 0.0001) ? 'p < 0.0001' : `p = ${fmtP(p)}`;
const range = (lo, hi, d = 2) => t('{lo} to {hi}', { lo: fmt(lo, d), hi: fmt(hi, d) });
const smName = sm => t(SM_NAME[sm] || sm);

// ---------------------------------------------------------------- state
const SKEYS = Object.keys(SCENARIOS);
function defaultsFor(scn) {
  const S = SCENARIOS[scn];
  return {
    sm: S.smDefault, method: S.methodDefault || '', common: false, random: true,
    method_tau: 'REML', hk: false, prediction: true,
    labels: { e: '', c: '', xlab: '', left: '', right: '', smlab: '' },
  };
}
function exampleRows(scn) {
  const S = SCENARIOS[scn];
  return S.example.rows.map(r => Object.fromEntries(S.cols.map((c, i) => [c.key, r[i] ?? ''])));
}
function freshState() {
  const st = { v: 1, scn: 'binary', auto: true, tab: 'summary', plot: { ...PLOT_DEFAULTS }, data: {}, model: {}, customOpen: true, looCustomOpen: true, layout: 'stack', inW: 440, pv: 2 };
  for (const k of SKEYS) {
    st.data[k] = exampleRows(k);
    st.model[k] = defaultsFor(k);
    Object.assign(st.model[k].labels, SCENARIOS[k].example.labels);
  }
  return st;
}
let S0 = freshState();
const KEY = 'pooled.v1';
// Plot settings from outside (an opened file, a theme file, this browser's storage) are checked here:
// known keys only, the same type as the default, colours as #rrggbb, sane lengths. Anything else is dropped,
// so a crafted file can neither break the page's HTML nor slip text into R where a number belongs.
const HEX = /^#[0-9a-fA-F]{6}$/;
function cleanPlot(obj, { keepRaw = false } = {}) {
  const out = {};
  for (const [k, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
    if (!(k in PLOT_DEFAULTS)) continue;
    const d = PLOT_DEFAULTS[k];
    if (typeof v !== typeof d) continue;
    if (typeof v === 'number' && !Number.isFinite(v)) continue;
    if (typeof v === 'string') {
      if (v.length >= 2000) continue;
      if (HEX.test(d) && !HEX.test(v)) continue;
    }
    if ((k === 'extra' || k === 'loo_extra') && !keepRaw) continue;
    if (k === 'plot_lang' && !PLOT_LANGS.some(([l]) => l === v)) continue;
    out[k] = v;
  }
  return out;
}
function loadSaved() {
  try {
    const hot = window.claude?.hot?.data;
    const raw = hot && hot.pooled ? hot.pooled : JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw && raw.v === 1) {
      const base = freshState();
      for (const k of SKEYS) {
        if (Array.isArray(raw.data?.[k])) base.data[k] = raw.data[k];
        if (raw.model?.[k]) base.model[k] = { ...base.model[k], ...raw.model[k], labels: { ...base.model[k].labels, ...(raw.model[k].labels || {}) } };
      }
      base.plot = { ...PLOT_DEFAULTS, ...cleanPlot(raw.plot, { keepRaw: true }) };
      // Before v1.2 the colour pickers showed #808080 while meta drew its default grey (#bebebe).
      for (const k of ['col_square', 'col_square_lines', 'col_diamond']) if (base.plot[k] === '#808080') base.plot[k] = PLOT_DEFAULTS[k];
      if (raw.pv !== 2) {
        // Before v1.3 some sliders started at values meta never used (they were not written to R until moved).
        // Keep each plot exactly as it was drawn: replace those never-applied values with what meta really used.
        const P = base.plot, keepVals = {};
        if (P.squaresize !== 0.8) keepVals.squaresize = 1;
        if (P.plotwidth !== 8) keepVals.plotwidth = 1;
        if (P.fs_heading !== 12) keepVals.fs_heading = 1;
        if (P.colgap === 0.5) P.colgap = PLOT_DEFAULTS.colgap;
        withAuto(P, keepVals);
      }
      if (SKEYS.includes(raw.scn)) base.scn = raw.scn;
      base.auto = raw.auto !== false; base.customOpen = raw.customOpen !== false; base.looCustomOpen = raw.looCustomOpen !== false;
      if (raw.layout === 'side' || raw.layout === 'stack') base.layout = raw.layout;
      if (Number.isFinite(raw.inW)) base.inW = raw.inW;
      if (raw.cloud && typeof raw.cloud === 'object') for (const k of SKEYS) { const l = raw.cloud[k]; if (l && typeof l.id === 'string' && typeof l.title === 'string' && typeof l.user === 'string') (base.cloud ||= {})[k] = l; }
      return base;
    }
  } catch { /* storage unavailable */ }
  return null;
}
let st = loadSaved() || S0;
const persist = debounce(() => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* fine */ } }, 400);
try { window.claude?.hot?.snapshot?.(() => ({ pooled: st })); } catch { /* not in claude.ai */ }

const cur = () => st.model[st.scn];
const cfg = () => ({ ...cur(), plot: st.plot, scn: st.scn });
const rows = () => st.data[st.scn];

// ---------------------------------------------------------------- router
const VIEWS = ['home', 'analyze', 'learn', 'about', 'library', 'profile', 'privacy'];
const viewTitle = v => v === 'home' ? 'Pooled' : `${t({ library: 'My analyses', profile: 'Profile', privacy: 'Privacy' }[v] || v[0].toUpperCase() + v.slice(1))} · Pooled`;
function route() {
  const h = location.hash.slice(1);
  const view = VIEWS.includes(h) ? h : 'home';
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== view; });
  document.querySelectorAll('[data-nav]').forEach(a => { if (a.dataset.nav === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  document.title = viewTitle(view);
  if (view === 'library') renderLibrary();
  if (view === 'profile') renderProfile();
  if (view === 'analyze') { startEngine().catch(() => {}); if (!lastFit) schedule(0); requestAnimationFrame(showActiveTab); }
  if (view !== 'home' || window.scrollY > 0) window.scrollTo({ top: 0 });
}
addEventListener('hashchange', route);
document.addEventListener('click', e => {
  const ex = e.target.closest('[data-example]');
  if (ex) { unlinkType(ex.dataset.example); setScenario(ex.dataset.example, true); }
  const to = e.target.closest('[data-to]');
  if (to) { e.preventDefault(); if (location.hash !== '#learn') location.hash = 'learn'; requestAnimationFrame(() => $(to.dataset.to)?.scrollIntoView({ behavior: 'smooth' })); }
  const lr = e.target.closest('[data-learn]');
  if (lr) { e.preventDefault(); location.hash = 'learn'; setTimeout(() => $(lr.dataset.learn)?.scrollIntoView(), 30); }
});
// ?still: a static capture for the sharing image (no engine pill).
if (new URLSearchParams(location.search).has('still')) document.documentElement.classList.add('still');
// Keep R and its packages after the first visit (see sw.js).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Start R once a visitor scrolls to the data types: they are about to analyse.
if ('IntersectionObserver' in window) {
  const kindsSeen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { kindsSeen.disconnect(); startEngine().catch(() => {}); } }, { rootMargin: '0px 0px -20% 0px' });
  kindsSeen.observe($('kind-list'));
}
// warm the engine when someone shows intent to analyse
document.querySelectorAll('[data-intent]').forEach(a => ['pointerenter', 'focus'].forEach(ev => a.addEventListener(ev, () => startEngine().catch(() => {}), { once: true })));

// ---------------------------------------------------------------- home
const HERO = {
  studies: [
    ['Elbadawi 2020', 0.6744, 0.5674, 0.8016, 24.48],
    ['Fox 2013', 0.4353, 0.0233, 8.1173, 0.42],
    ['Voudris 2019', 0.8482, 0.6877, 1.0462, 22.35],
    ['Malik 2020', 0.5325, 0.4643, 0.6108, 26.45],
    ['Abdelfattah 2020', 0.5830, 0.5067, 0.6706, 26.29],
  ],
  pooled: [0.6406, 0.5294, 0.7751], pi: [0.3669, 1.1187],
};
function drawHero() {
  const svg = $('hero-plot');
  const c = matchMedia('(max-width: 600px)').matches;   // compact layout for phones
  const W = c ? 470 : 760, H = c ? 470 : 470;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const x0 = c ? 150 : 236, x1 = c ? 340 : 500, numX = c ? 466 : 672;
  const lo = Math.log10(0.2), hi = Math.log10(2);
  const X = v => x0 + (Math.log10(Math.min(Math.max(v, 0.2), 2)) - lo) / (hi - lo) * (x1 - x0);
  const ry = i => 118 + i * 38;
  const f2 = v => v.toFixed(2);
  const ciTxt = (e, l, u) => c ? f2(e) : `${f2(e)} [${f2(l)}; ${f2(u)}]`;
  let s = '';
  s += `<text class="head" x="8" y="84">${t('Study')}</text><text class="head" x="${(x0 + x1) / 2}" y="84" text-anchor="middle">${t('Risk ratio (95% CI)')}</text><text class="head" x="${numX}" y="84" text-anchor="end">${c ? 'RR' : 'RR [95% CI]'}</text>`;
  if (!c) s += `<text class="head" x="752" y="84" text-anchor="end">${t('Weight')}</text>`;
  s += `<line x1="0" x2="${W}" y1="94" y2="94" stroke="#ddd"/>`;
  s += `<line class="null" x1="${X(1)}" x2="${X(1)}" y1="98" y2="352"/>`;
  HERO.studies.forEach(([n, e, l, u, w], i) => {
    const y = ry(i), sz = Math.max(3, Math.sqrt(w) * 3.3);
    s += `<text class="lab" x="8" y="${y + 4}">${esc(c ? n.replace(/ 20\d\d$/, '') : n)}</text>`;
    s += `<line class="ci" style="--i:${i}" x1="${X(l)}" x2="${X(u)}" y1="${y}" y2="${y}"/>`;
    if (l < 0.2) s += `<path class="sq" style="--i:${i}" d="M${x0 - 1} ${y}l7 -4v8z"/>`;
    if (u > 2) s += `<path class="sq" style="--i:${i}" d="M${x1 + 1} ${y}l-7 -4v8z"/>`;
    s += `<rect class="sq" style="--i:${i}" x="${X(e) - sz / 2}" y="${y - sz / 2}" width="${sz}" height="${sz}"/>`;
    s += `<text class="num" x="${numX}" y="${y + 4}" text-anchor="end">${ciTxt(e, l, u)}</text>`;
    if (!c) s += `<text class="num" x="752" y="${y + 4}" text-anchor="end">${w.toFixed(1)}%</text>`;
  });
  const [pe, pl, pu] = HERO.pooled, py = 312;
  s += `<line x1="0" x2="${W}" y1="292" y2="292" stroke="#eee"/>`;
  s += `<text class="lab" x="8" y="${py + 4}" font-weight="600">${c ? t('Pooled') : t('Random effects')}</text>`;
  s += `<path class="dia" d="M${X(pl)} ${py}L${X(pe)} ${py - 9}L${X(pu)} ${py}L${X(pe)} ${py + 9}Z"/>`;
  s += `<text class="num" x="${numX}" y="${py + 4}" text-anchor="end" font-weight="600">${ciTxt(pe, pl, pu)}</text>`;
  if (!c) s += `<text class="num" x="752" y="${py + 4}" text-anchor="end">100%</text>`;
  s += `<text class="lab" x="8" y="${py + 30}" fill="#666">${c ? t('Prediction') : t('Prediction interval')}</text><line class="pi" x1="${X(HERO.pi[0])}" x2="${X(HERO.pi[1])}" y1="${py + 26}" y2="${py + 26}"/>`;
  if (!c) s += `<text class="num" x="${numX}" y="${py + 30}" text-anchor="end">[${f2(HERO.pi[0])}; ${f2(HERO.pi[1])}]</text>`;
  s += `<line class="axis" x1="${x0}" x2="${x1}" y1="358" y2="358"/>`;
  [0.25, 0.5, 1, 2].forEach(t => { s += `<line class="axis" x1="${X(t)}" x2="${X(t)}" y1="358" y2="363"/><text class="tick" x="${X(t)}" y="377" text-anchor="middle">${t}</text>`; });
  s += `<text class="tick" x="${X(1) - 8}" y="396" text-anchor="end">${t('Favours {x}', { x: 'TAVR' })}</text><text class="tick" x="${X(1) + 8}" y="396">${t('Favours {x}', { x: 'SAVR' })}</text>`;
  const call = (i, tx, ty, px, py2, text, anchor = 'start') => `<g class="callout" style="--i:${i}"><path class="lead" d="M${tx} ${ty + (ty < py2 ? 6 : -16)}L${px} ${py2}"/><circle class="dot" cx="${px}" cy="${py2}" r="2.6"/><text class="call" x="${tx}" y="${ty}" text-anchor="${anchor}">${text}</text></g>`;
  if (c) {
    s += call(0, 150, 40, X(0.5325), ry(3) - 9, t('Each square is a study, sized by weight'));
    s += call(1, 220, 440, X(pe), py + 9, t('Pooled risk ratio, {v}', { v: '0.64' }), 'end');
  } else {
    s += call(0, 300, 40, X(0.5325), ry(3) - 9, t('Each square is a study, sized by its weight'));
    s += call(1, 230, 446, X(pe), py + 9, t('The pooled risk ratio, {v}', { v: '0.64' }), 'end');
    s += call(2, 520, 446, X(1.05), py + 26, t('Where a new study would likely fall'));
  }
  svg.innerHTML = s;
}
matchMedia('(max-width: 600px)').addEventListener('change', () => drawHero());function renderKinds() {
  const glyph = {
    binary: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><rect x="8" y="10" width="16" height="16" fill="none" stroke-width="1.6"/><rect x="11" y="17" width="10" height="9" stroke="none"/><rect x="40" y="10" width="16" height="16" fill="none" stroke-width="1.6"/><rect x="43" y="13" width="10" height="13" stroke="none"/></svg>',
    continuous: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M4 30C14 30 14 8 22 8s8 22 18 22" fill="none" stroke-width="1.6"/><path d="M24 30C34 30 34 6 42 6s8 24 18 24" fill="none" stroke-width="1.6" stroke-dasharray="3 2"/></svg>',
    proportion: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><circle cx="32" cy="18" r="13" fill="none" stroke-width="1.6"/><path d="M32 18V5a13 13 0 0 1 11.3 19.4z" stroke="none"/></svg>',
    mean: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M8 18h48" stroke-width="1.6"/><path d="M8 13v10M56 13v10" stroke-width="1.6"/><circle cx="32" cy="18" r="5" stroke="none"/></svg>',
    generic: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M4 30C18 30 22 6 32 6h28" fill="none" stroke-width="1.6"/><path d="M4 30C18 30 26 16 34 16h26" fill="none" stroke-width="1.6" stroke-dasharray="3 2"/></svg>',
  };
  $('kind-list').innerHTML = SKEYS.map(k => {
    const S = SCENARIOS[k];
    return `<li><a href="#analyze" data-example="${k}" data-intent="kind">${glyph[k]}<span class="kn">${esc(t(S.name))}</span><span class="kd">${esc(t(S.short))}</span><span class="kf">${S.fn}()</span>${ICON.arrow}</a></li>`;
  }).join('');
}
function highlightR(code) {
  return code.split('\n').map(line => {
    const ci = line.indexOf('#'); let body = line, com = '';
    if (ci >= 0 && (line.slice(0, ci).split('"').length % 2 === 1)) { body = line.slice(0, ci); com = line.slice(ci); }
    const parts = body.split(/("(?:[^"\\]|\\.)*")/);
    const html = parts.map((p, i) => i % 2 ? `<span class="s">${esc(p)}</span>` :
      esc(p).replace(/\b(library|function|TRUE|FALSE|NA|NULL|c)\b/g, '<span class="k">$1</span>').replace(/(?<![\w.])(-?\d+\.?\d*)(?![\w.])/g, '<span class="n">$1</span>')).join('');
    return html + (com ? `<span class="c">${esc(com)}</span>` : '');
  }).join('\n');
}

// ---------------------------------------------------------------- analyze: scenario + grid
function renderScnTabs() {
  $('scn-tabs').innerHTML = SKEYS.map(k => `<button role="tab" type="button" data-scn="${k}" aria-selected="${k === st.scn}" tabindex="${k === st.scn ? 0 : -1}">${esc(t(SCENARIOS[k].name))}</button>`).join('');
  showActiveTab();
}
// On narrow screens the tab row scrolls: bring the active data type into view.
function showActiveTab() {
  const box = $('scn-tabs'), on = box.querySelector('[aria-selected=true]');
  if (on && box.scrollWidth > box.clientWidth) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - 8;
}
$('scn-tabs').addEventListener('click', e => { const b = e.target.closest('[data-scn]'); if (b) setScenario(b.dataset.scn); });
$('scn-tabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const fwd = (e.key === 'ArrowRight') !== isRTL();
  const i = SKEYS.indexOf(st.scn), n = SKEYS[(i + (fwd ? 1 : SKEYS.length - 1)) % SKEYS.length];
  setScenario(n); $('scn-tabs').querySelector(`[data-scn="${n}"]`).focus();
});
function setScenario(k, example = false) {
  if (!SCENARIOS[k]) return;
  st.scn = k;
  if (example) { st.data[k] = exampleRows(k); st.model[k] = defaultsFor(k); Object.assign(st.model[k].labels, SCENARIOS[k].example.labels); }
  undoStack.length = 0; updateUndo();
  renderScnTabs(); renderGrid(); renderModel(); renderCustom(); persist(); paintCloud();
  lastFit = null; plots = {}; markDirty();
  ['forest-host', 'funnel-host', 'loo-host'].forEach(h => plotPlaceholder($(h), t('Drawing…')));
  $('loo-read').textContent = ''; $('loo-table').innerHTML = ''; $('egger').textContent = ''; $('forest-meta').textContent = '';
  schedule(0);
}

const undoStack = [];
function pushHistory() { undoStack.push(clone(rows())); if (undoStack.length > 60) undoStack.shift(); updateUndo(); }
function updateUndo() { $('b-undo').disabled = !undoStack.length; }
$('b-undo').addEventListener('click', () => { if (!undoStack.length) return; st.data[st.scn] = undoStack.pop(); updateUndo(); renderGrid(); changed(); });

function renderGrid() {
  const S = SCENARIOS[st.scn];
  const head = `<thead><tr>${S.cols.map(c => `<th scope="col">${esc(t(c.label))}</th>`).join('')}<th><span class="sr" hidden>${t('Remove')}</span></th></tr></thead>`;
  const body = rows().map((r, i) => `<tr data-r="${i}">${S.cols.map((c, j) =>
    `<td class="${c.type === 'text' ? 't' : ''}"><input id="g-${i}-${j}" data-r="${i}" data-c="${c.key}" type="text" inputmode="${c.type === 'text' ? 'text' : 'decimal'}" autocomplete="off" spellcheck="false" aria-label="${esc(t('{col}, row {n}', { col: t(c.label), n: i + 1 }))}" value="${esc(r[c.key])}"></td>`).join('')}
    <td class="x"><button type="button" data-del="${i}" aria-label="${esc(t('Remove row {n}', { n: i + 1 }))}">${ICON.x}</button></td></tr>`).join('');
  $('grid').innerHTML = head + `<tbody>${body}</tbody>`;
  $('paste-cols').textContent = S.cols.map(c => t(c.label)).join(isRTL() ? '، ' : ', ');
  validate();
}
let editSnap = null;
$('grid').addEventListener('focusin', e => { if (e.target.matches('input')) editSnap = clone(rows()); });
$('grid').addEventListener('input', e => {
  const t = e.target; if (!t.matches('input')) return;
  rows()[+t.dataset.r][t.dataset.c] = t.value;
  changed();
});
$('grid').addEventListener('change', e => {
  if (!e.target.matches('input') || !editSnap) return;
  undoStack.push(editSnap); editSnap = clone(rows()); if (undoStack.length > 60) undoStack.shift(); updateUndo();
});
$('grid').addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  pushHistory(); rows().splice(+b.dataset.del, 1); renderGrid(); changed();
});
$('grid').addEventListener('keydown', e => {
  const t = e.target; if (!t.matches('input')) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    const r = +t.dataset.r + (e.shiftKey ? -1 : 1), c = t.dataset.c;
    if (r >= rows().length) { addRow(); }
    $('grid').querySelector(`input[data-r="${r}"][data-c="${CSS.escape(c)}"]`)?.focus();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && undoStack.length) { e.preventDefault(); $('b-undo').click(); }
});
$('grid').addEventListener('paste', e => {
  const t = e.target; if (!t.matches('input')) return;
  const text = e.clipboardData?.getData('text/plain') || '';
  if (!/[\t\n]/.test(text.trim())) return;
  e.preventDefault();
  const S = SCENARIOS[st.scn];
  pushHistory();
  fillFrom(parseTable(text), +t.dataset.r, S.cols.findIndex(c => c.key === t.dataset.c));
});
function addRow() {
  const S = SCENARIOS[st.scn];
  rows().push(Object.fromEntries(S.cols.map(c => [c.key, ''])));
  renderGrid();
}
$('b-add').addEventListener('click', () => { pushHistory(); addRow(); changed(); const n = rows().length - 1; $(`g-${n}-0`)?.focus(); });
$('b-clear').addEventListener('click', () => {
  pushHistory();
  const S = SCENARIOS[st.scn];
  st.data[st.scn] = [0, 1, 2].map(() => Object.fromEntries(S.cols.map(c => [c.key, ''])));
  renderGrid(); changed(); toast(t('Table cleared. Undo brings it back.'));
});
$('b-example').addEventListener('click', () => {
  pushHistory(); st.data[st.scn] = exampleRows(st.scn);
  Object.assign(cur().labels, SCENARIOS[st.scn].example.labels);
  renderGrid(); renderModel(); changed(); toast(t('Example loaded: {title}', { title: t(SCENARIOS[st.scn].example.title) }));
});

// ---- paste / CSV parsing with header detection
function parseTable(text) {
  const sep = text.includes('\t') ? '\t' : (text.split('\n')[0].split(';').length > text.split('\n')[0].split(',').length ? ';' : ',');
  const out = []; let row = [], cell = '', q = false;
  const s = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"' && cell === '') { q = true; continue; }
    if (ch === sep) { row.push(cell); cell = ''; continue; }
    if (ch === '\n') { row.push(cell); out.push(row); row = []; cell = ''; continue; }
    cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out.map(r => r.map(c => c.trim())).filter(r => r.some(c => c !== ''));
}
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const ALIASES = {
  studlab: ['studlab', 'study', 'studyname', 'studyid', 'author', 'id', 'name', 'trial'],
  'event.e': ['evente', 'eventse', 'ee', 'eventsexp', 'eventsexperimental', 'xe'],
  'n.e': ['ne', 'totale', 'nexp', 'totalexp', 'ntreatment'],
  'event.c': ['eventc', 'eventsc', 'ec', 'eventsctrl', 'eventscontrol', 'xc'],
  'n.c': ['nc', 'totalc', 'nctrl', 'totalctrl', 'ncontrol'],
  'mean.e': ['meane', 'meanexp'], 'sd.e': ['sde', 'sdexp'],
  'mean.c': ['meanc', 'meanctrl'], 'sd.c': ['sdc', 'sdctrl'],
  event: ['event', 'events', 'x', 'cases', 'r'], n: ['n', 'total', 'samplesize', 'size'],
  mean: ['mean', 'm'], sd: ['sd', 'standarddeviation'],
  est: ['est', 'estimate', 'hr', 'or', 'rr', 'ratio', 'md', 'rd', 'effect'],
  lower: ['lower', 'lci', 'lcl', 'll', 'lowerci', 'lower95ci', 'cilb', 'lo'],
  upper: ['upper', 'hci', 'uci', 'ucl', 'ul', 'upperci', 'upper95ci', 'ciub', 'hi'],
};
function headerMap(hdr, cols) {
  const nh = hdr.map(norm);
  const map = cols.map(c => {
    const al = new Set([norm(c.key), norm(c.label), ...(ALIASES[c.key] || [])]);
    return nh.findIndex(h => al.has(h));
  });
  return map.filter(i => i >= 0).length >= Math.min(2, cols.length) ? map : null;
}
function looksLikeHeader(r, cols) {
  return cols.some((c, j) => c.type !== 'text' && r[j] !== undefined && r[j] !== '' && !isNum(r[j]));
}
function fillFrom(table, r0 = 0, c0 = 0) {
  const S = SCENARIOS[st.scn];
  if (!table.length) return;
  let map = null;
  if (looksLikeHeader(table[0], S.cols) || headerMap(table[0], S.cols)) {
    map = headerMap(table[0], S.cols);
    table = table.slice(1);
    if (map) { r0 = 0; c0 = 0; }
  }
  const R = rows();
  table.forEach((tr, i) => {
    const ri = r0 + i;
    while (R.length <= ri) R.push(Object.fromEntries(S.cols.map(c => [c.key, ''])));
    if (map) S.cols.forEach((c, j) => { if (map[j] >= 0) R[ri][c.key] = tr[map[j]] ?? ''; });
    else tr.forEach((v, j) => { const c = S.cols[c0 + j]; if (c) R[ri][c.key] = v; });
  });
  if (map) st.data[st.scn] = R.slice(0, Math.max(table.length, 1));
  renderGrid(); changed();
  toast(t(table.length === 1 ? (map ? 'Filled 1 row, matched by column names' : 'Filled 1 row') : (map ? 'Filled {n} rows, matched by column names' : 'Filled {n} rows'), { n: table.length }));
}
$('b-paste').addEventListener('click', () => { $('paste-area').value = ''; $('dlg-paste').showModal(); $('paste-area').focus(); });
$('dlg-paste').addEventListener('close', () => {
  if ($('dlg-paste').returnValue !== 'ok') return;
  const t = parseTable($('paste-area').value); if (!t.length) return;
  pushHistory(); st.data[st.scn] = []; fillFrom(t, 0, 0);
});
$('f-csv').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const tb = parseTable(await f.text()); e.target.value = '';
  if (!tb.length) { toast(t('That file looks empty')); return; }
  pushHistory(); st.data[st.scn] = []; fillFrom(tb, 0, 0);
});
$('b-template').addEventListener('click', () => {
  const S = SCENARIOS[st.scn];
  const q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const csv = [S.cols.map(c => c.key).join(','), ...S.example.rows.map(r => r.map(q).join(','))].join('\n') + '\n';
  saveFile(`pooled-template-${st.scn}.csv`, csv, 'text/csv');
});

// ---- save and open a whole analysis (one data type: table, model, labels and plot settings)
const APP_VERSION = '1.3';
function analysisFile() {
  const S = SCENARIOS[st.scn], m = cur(), v = engineVersions();
  return {
    pooled_analysis: 1,
    app: `Pooled ${APP_VERSION}`,
    saved: new Date().toISOString(),
    ...(v ? { meta: v.meta, R: v.R } : {}),
    type: st.scn,
    type_name: S.name,
    studies: rows(),
    model: m,
    plot: Object.fromEntries(Object.entries(st.plot).filter(([k, val]) => PLOT_DEFAULTS[k] !== val && !k.startsWith('export_'))),
    // extra / loo_extra are saved for your own reference; Pooled does not apply them when the file is opened.
    r_script: currentScript(),
  };
}
function saveAnalysis() {
  const m = cur();
  const stem = (m.labels.xlab || SCENARIOS[st.scn].name).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'analysis';
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  saveFile(`${stem}-${day}.pooled.json`, JSON.stringify(analysisFile(), null, 2), 'application/json', `${stem}-${day}.json`);
}
// Read a saved analysis, keeping only fields Pooled knows, with the right types. Throws a message for the user.
function readAnalysis(j) {
  if (!j || typeof j !== 'object') throw t('That file is not a Pooled analysis.');
  if (j.pooled_theme === 1) throw t('That is a plot theme file. Load it under Forest plot › Customise › Theme.');
  if (j.pooled_analysis !== 1) throw t('That file is not a Pooled analysis.');
  const S = SCENARIOS[j.type];
  if (!S) throw t('That analysis uses a data type this version of Pooled does not know.');
  if (!Array.isArray(j.studies)) throw t('That analysis file has no study table.');
  if (j.studies.length > 2000) throw t('That analysis has more than 2,000 studies, which Pooled does not support.');
  const cell = (c, x) => {
    if (c.type === 'text') return typeof x === 'string' || typeof x === 'number' ? String(x).slice(0, 300) : '';
    if (typeof x === 'number' && Number.isFinite(x)) return x;
    return typeof x === 'string' && x.length < 40 ? x : '';
  };
  const studies = j.studies.filter(r => r && typeof r === 'object').map(r => Object.fromEntries(S.cols.map(c => [c.key, cell(c, r[c.key])])));
  const model = defaultsFor(j.type), M = j.model && typeof j.model === 'object' ? j.model : {};
  const pick = (k, list) => { if (typeof M[k] === 'string' && list.some(o => String(o[0]) === M[k])) model[k] = M[k]; };
  pick('sm', S.sm); if (S.methods) pick('method', S.methods); pick('method_tau', TAU);
  for (const k of ['common', 'random', 'hk', 'prediction']) if (typeof M[k] === 'boolean') model[k] = M[k];
  if (!model.common && !model.random) model.random = true;
  if (M.labels && typeof M.labels === 'object') for (const k of Object.keys(model.labels)) if (typeof M.labels[k] === 'string') model.labels[k] = M.labels[k].slice(0, 300);
  const P = j.plot && typeof j.plot === 'object' ? j.plot : {};
  // Raw R code is never taken from a file: someone else's file could otherwise run code in this browser.
  const dropped = ['extra', 'loo_extra'].filter(k => typeof P[k] === 'string' && P[k].trim());
  const given = cleanPlot(P);
  return { type: j.type, studies, model, given, dropped };
}
function openAnalysis(text, name, link = null) {
  let A;
  try { A = readAnalysis(typeof text === 'string' ? JSON.parse(text) : text); }
  catch (e) { toast(typeof e === 'string' ? e : t('That file is not a Pooled analysis.')); return; }
  const before = { scn: st.scn, data: clone(st.data[A.type]), model: clone(st.model[A.type]), plot: clone(st.plot), link: st.cloud?.[A.type] || null };
  (st.cloud ||= {})[A.type] = link || undefined;
  st.data[A.type] = A.studies.length ? A.studies : [];
  st.model[A.type] = A.model;
  st.plot = withAuto({ ...PLOT_DEFAULTS, ...A.given, export_dpi: st.plot.export_dpi }, A.given);
  setScenario(A.type);
  if (!st.data[A.type].length) renderGrid();
  changed();
  const n = A.studies.length, file = name || t('the analysis');
  const msg = t(n === 1 ? 'Opened {file}: 1 study' : 'Opened {file}: {n} studies', { file, n }) +
    (A.dropped.length ? ' ' + t('Its extra forest() arguments were not applied: they are R code, so add them yourself if you trust them.') : '');
  toast(msg, {
    label: t('Undo'), fn: () => {
      st.data[A.type] = before.data; st.model[A.type] = before.model; st.plot = before.plot;
      st.cloud[A.type] = before.link || undefined;
      setScenario(before.scn); changed(); paintCloud(); toast(t('Back to your previous analysis'));
    },
  });
}
$('b-save').addEventListener('click', saveAnalysis);

// ---- the account (assets/account.js): save to it, and which saved analysis each data type's table came from
const exactWaiters = [];   // run once R's exact result is in (a save made while only the preview was showing)
function unlinkType(k) { if (st.cloud?.[k]) { delete st.cloud[k]; persist(); paintCloud(); } }
function cloudSummary() {
  const f = lastFit;
  if (!f || f.preview || f.scn !== st.scn) return '';
  const P = f.random ? f.pooled_random : f.pooled_common, d = st.plot.digits ?? 2;
  const isProp = SM_NAME[f.sm] === 'Proportion', show = x => isProp ? fmt(x, Math.max(d, 2)) : fmt(x, d);
  return `${SM_ABBR[f.sm] || (isProp ? 'p' : 'μ')} ${show(P.est)} [${show(P.lower)}; ${show(P.upper)}]`;
}
function cloudTitle() {
  const L = cur().labels;
  const vs = L.e && L.c ? `${L.e} vs ${L.c}` : '';
  return [L.xlab, vs].filter(Boolean).join(': ') || t(SCENARIOS[st.scn].name);
}
function paintCloud(state) {
  if (!accountsOn()) return;
  const l = st.cloud?.[st.scn], b = $('b-cloud'), p = $('cloud-state');
  b.disabled = state === 'saving';
  $('b-cloud-t').textContent = state === 'saving' ? t('Saving…') : l ? t('Save changes') : t('Save to account');
  p.hidden = !l;
  if (l) p.innerHTML = `${t('In My analyses as {title}', { title: `<a href="#library">${esc(l.title)}</a>` })} · <button class="linkish" type="button" id="b-cloud-new">${esc(t('Save as new'))}</button>`;
}
$('b-cloud').addEventListener('click', () => saveToAccount(false));
$('cloud-state').addEventListener('click', e => { if (e.target.id === 'b-cloud-new') saveToAccount(true); });
initAccount({
  toast, onLang: fn => onLang.push(fn),
  analysis: analysisFile,
  k: () => lastFit && !lastFit.preview ? lastFit.k : clean.rows.length,
  summary: cloudSummary,
  defaultTitle: cloudTitle,
  typeNames: () => Object.fromEntries(SKEYS.map(k => [k, t(SCENARIOS[k].name)])),
  getLink: uid => { const l = st.cloud?.[st.scn]; return l && l.user === uid ? l : null; },
  setLink: l => { (st.cloud ||= {})[st.scn] = l; persist(); paintCloud(); },
  clearLinks: () => { st.cloud = {}; persist(); paintCloud(); },
  unlink: id => { for (const k of SKEYS) if (st.cloud?.[k]?.id === id) delete st.cloud[k]; persist(); paintCloud(); },
  renameLink: (id, title) => { for (const k of SKEYS) if (st.cloud?.[k]?.id === id) st.cloud[k].title = title; persist(); paintCloud(); },
  openDoc: (doc, title, link) => openAnalysis(doc, title, link),
  whenExact: fn => exactWaiters.push(fn),
  scn: () => st.scn,
  paintCloud,
});
$('f-open').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (f.size > 5e6) { toast(t('That file is too large to be a Pooled analysis.')); return; }
  openAnalysis(await f.text(), f.name);
});
addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || location.hash.split('?')[0] !== '#analyze') return;
  const k = e.key.toLowerCase();
  if (k === 's') { e.preventDefault(); saveAnalysis(); }
  else if (k === 'o') { e.preventDefault(); $('f-open').click(); }
});
// Drop a saved analysis, or a CSV of studies, anywhere on the Analyze page.
{
  let depth = 0;
  const onAnalyze = () => location.hash.split('?')[0] === '#analyze';
  const hasFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragenter', e => { if (!onAnalyze() || !hasFile(e)) return; depth++; $('drop').hidden = false; });
  addEventListener('dragleave', () => { if (depth && --depth === 0) $('drop').hidden = true; });
  addEventListener('dragover', e => { if (onAnalyze() && hasFile(e)) e.preventDefault(); });
  addEventListener('drop', async e => {
    if (!onAnalyze() || !hasFile(e)) return;
    e.preventDefault(); depth = 0; $('drop').hidden = true;
    const f = e.dataTransfer.files[0]; if (!f) return;
    if (f.size > 5e6) { toast(t('That file is too large.')); return; }
    const text = await f.text();
    if (/\.json$/i.test(f.name) || /^\s*\{/.test(text)) { openAnalysis(text, f.name); return; }
    const tb = parseTable(text);
    if (!tb.length) { toast(t('That file looks empty')); return; }
    pushHistory(); st.data[st.scn] = []; fillFrom(tb, 0, 0); toast(t('Loaded {file} into the table', { file: f.name }));
  });
}

// ---- input checks
let clean = { ok: false, rows: [] };
function validate() {
  const S = SCENARIOS[st.scn], m = cur();
  const msgs = []; const bad = new Set(); const out = [];
  const seen = new Map();
  rows().forEach((r, i) => {
    const filled = S.cols.some(c => String(r[c.key] ?? '').trim() !== '');
    if (!filled) return;
    const name = String(r.studlab ?? '').trim() || t('Row {n}', { n: i + 1 });
    const v = {}; let okRow = true;
    for (const c of S.cols) {
      const raw = String(r[c.key] ?? '').trim().replace(/,(?=\d{1,2}$)/, '.');
      if (c.type === 'text') { v[c.key] = raw; if (!raw) { msgs.push(['err', t('Row {n} has no study name.', { n: i + 1 })]); bad.add(`${i}|${c.key}`); okRow = false; } continue; }
      if (!isNum(raw)) { msgs.push(['err', raw ? t('{name}: “{col}” is not a number (“{value}”).', { name, col: t(c.label), value: raw }) : t('{name}: “{col}” is empty.', { name, col: t(c.label) })]); bad.add(`${i}|${c.key}`); okRow = false; continue; }
      v[c.key] = +raw;
      if (c.type === 'int' && (v[c.key] < 0 || !Number.isInteger(v[c.key]))) { msgs.push(['err', t('{name}: “{col}” must be a whole number of 0 or more.', { name, col: t(c.label) })]); bad.add(`${i}|${c.key}`); okRow = false; }
    }
    if (!okRow) return;
    if (seen.has(name)) msgs.push(['warn', t('“{name}” appears twice. If these are different studies, give them different names (for example 2013a and 2013b).', { name })]);
    seen.set(name, i);
    const flag = (k, msg, sev = 'err') => { msgs.push([sev, t('{name}: {problem}', { name, problem: msg })]); if (sev === 'err') { bad.add(`${i}|${k}`); okRow = false; } };
    if (st.scn === 'binary') {
      if (v['n.e'] === 0) flag('n.e', t('the experimental total is 0.'));
      if (v['n.c'] === 0) flag('n.c', t('the control total is 0.'));
      if (v['event.e'] > v['n.e']) flag('event.e', t('{events} events but only {n} patients in the experimental group.', { events: v['event.e'], n: v['n.e'] }));
      if (v['event.c'] > v['n.c']) flag('event.c', t('{events} events but only {n} patients in the control group.', { events: v['event.c'], n: v['n.c'] }));
      if (okRow) {
        const z1 = v['event.e'] === 0 || v['event.e'] === v['n.e'], z2 = v['event.c'] === 0 || v['event.c'] === v['n.c'];
        if (v['event.e'] === 0 && v['event.c'] === 0) msgs.push(['info', t('{name} has no events in either group. meta leaves it out of odds and risk ratio pooling.', { name })]);
        else if (z1 || z2) msgs.push(['info', t('{name} has a zero cell, so meta adds 0.5 to each of its cells (continuity correction).', { name })]);
      }
    }
    if (st.scn === 'continuous') {
      if (v['sd.e'] <= 0) flag('sd.e', t('the experimental SD must be above 0.'));
      if (v['sd.c'] <= 0) flag('sd.c', t('the control SD must be above 0.'));
      if (v['n.e'] < 2) flag('n.e', t('needs at least 2 patients in the experimental group.'));
      if (v['n.c'] < 2) flag('n.c', t('needs at least 2 patients in the control group.'));
    }
    if (st.scn === 'proportion') {
      if (v.n === 0) flag('n', t('the total is 0.'));
      if (v.event > v.n) flag('event', t('{events} events but only {n} patients.', { events: v.event, n: v.n }));
    }
    if (st.scn === 'mean') {
      if (v.sd <= 0) flag('sd', t('the SD must be above 0.'));
      if (v.n < 2) flag('n', t('needs at least 2 patients.'));
      if (m.sm === 'MLN' && v.mean <= 0) flag('mean', t('a log mean needs a mean above 0.'));
    }
    if (st.scn === 'generic') {
      const rel = RATIO.has(m.sm);
      if (rel && (v.est <= 0 || v.lower <= 0 || v.upper <= 0)) flag('est', t('ratios must be above 0. Enter the ratio itself, not its logarithm.'));
      else if (v.lower >= v.upper) flag('lower', t('the lower limit must be below the upper limit.'));
      else if (v.est < v.lower || v.est > v.upper) flag('est', t('the estimate lies outside its confidence interval.'), 'warn');
      else if (rel) {
        const a = Math.log(v.est) - Math.log(v.lower), b = Math.log(v.upper) - Math.log(v.est);
        if (a > 0.05 && b > 0.05 && Math.max(a, b) / Math.min(a, b) > 1.35) msgs.push(['warn', t('{name}: the interval is not symmetric on the log scale. Check that the numbers are a ratio and its 95% CI.', { name })]);
      }
    }
    if (okRow) out.push(v);
  });
  if (out.length < 2 && !msgs.some(x => x[0] === 'err')) msgs.unshift(['err', t('A meta-analysis needs at least 2 studies; the table has {n}.', { n: out.length })]);
  if (st.scn === 'binary' && m.method === 'Peto' && m.sm !== 'OR') msgs.push(['err', t('The Peto method works only with the odds ratio. Choose odds ratio or another method.')]);
  const nErr = msgs.filter(x => x[0] === 'err').length;
  if (!nErr) msgs.unshift(['ok', t('{n} studies ready.', { n: out.length })]);
  // paint
  $('grid').querySelectorAll('input').forEach(inp => inp.classList.toggle('bad', bad.has(`${inp.dataset.r}|${inp.dataset.c}`)));
  const shown = msgs.slice(0, 8);
  $('checks').innerHTML = shown.map(([k, t]) => `<li class="${k}">${ICON[k]}<span>${esc(t)}</span></li>`).join('') +
    (msgs.length > 8 ? `<li class="info">${ICON.info}<span>${esc(t(msgs.length - 8 === 1 ? '1 more note.' : '{n} more notes.', { n: msgs.length - 8 }))}</span></li>` : '');
  clean = { ok: !nErr, rows: out };
  return clean;
}

// ---- model settings
const opt = (pairs, v) => pairs.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(t(String(l)))}</option>`).join('');
function renderModel() {
  const S = SCENARIOS[st.scn], m = cur();
  $('s-sm').innerHTML = opt(S.sm, m.sm);
  $('w-method').hidden = !S.methods;
  if (S.methods) $('s-method').innerHTML = opt(S.methods, m.method);
  $('s-tau').innerHTML = opt(TAU, m.method_tau);
  $('c-random').checked = m.random; $('c-common').checked = m.common;
  $('c-hk').checked = m.hk; $('c-pred').checked = m.prediction; $('c-auto').checked = st.auto;
  const glmm = st.scn === 'proportion' && m.method === 'GLMM';
  $('w-tau').hidden = !m.random || glmm;
  $('w-hk').hidden = !m.random; $('w-pred').hidden = !m.random;
  document.querySelectorAll('.f.arm').forEach(el => { el.hidden = !S.arms; });
  const L = m.labels;
  $('l-e').value = L.e || ''; $('l-c').value = L.c || ''; $('l-xlab').value = L.xlab || '';
  $('l-left').value = L.left || ''; $('l-right').value = L.right || '';
  updateSums();
  $('an-sub').textContent = t('{short}. {fn}() from the meta package.', { short: t(S.short), fn: S.fn });
  $('s-plotlang').value = st.plot.plot_lang || 'en';
  // The leave-one-out panel depends on the model (prediction row, no-effect value).
  if ($('loo-custom').childElementCount) reopen(renderLooCustom);
}
const bindSel = (id, key) => $(id).addEventListener('change', e => { cur()[key] = e.target.value; renderModel(); changed(); });
bindSel('s-sm', 'sm'); bindSel('s-method', 'method'); bindSel('s-tau', 'method_tau');
[['c-random', 'random'], ['c-common', 'common'], ['c-hk', 'hk'], ['c-pred', 'prediction']].forEach(([id, k]) =>
  $(id).addEventListener('change', e => {
    cur()[k] = e.target.checked;
    if (!cur().random && !cur().common) { cur()[k === 'random' ? 'common' : 'random'] = true; toast(t('At least one model must be shown.')); }
    renderModel(); changed();
  }));
$('c-auto').addEventListener('change', e => { st.auto = e.target.checked; persist(); });
[['l-e', 'e'], ['l-c', 'c'], ['l-xlab', 'xlab'], ['l-left', 'left'], ['l-right', 'right']].forEach(([id, k]) =>
  $(id).addEventListener('input', e => { cur().labels[k] = e.target.value; updateSums(); changed(); }));
// One-line summaries shown when the Labels and Model cards are folded.
function updateSums() {
  const m = cur(), L = m.labels, S = SCENARIOS[st.scn];
  const arms = S.arms && (L.e || L.c) ? t('{e} vs {c}', { e: L.e || t('Experimental'), c: L.c || t('control') }) : '';
  $('labels-sum').textContent = [arms, L.xlab, st.plot.plot_lang !== 'en' ? PLOT_LANGS.find(([k]) => k === st.plot.plot_lang)?.[1] : ''].filter(Boolean).join(' · ') || t('Default labels');
  const glmm = st.scn === 'proportion' && m.method === 'GLMM';
  const parts = [SM_NAME[m.sm] === 'Proportion' ? t('Proportion') : (SM_ABBR[m.sm] || m.sm)];
  if (m.random) parts.push(glmm ? 'GLMM' : m.method_tau + (m.hk ? ' + HK' : ''));
  if (m.common) parts.push(m.random ? t('+ common') : t('Common effect'));
  if (m.random && m.prediction) parts.push(t('PI'));
  $('model-sum').textContent = parts.join(' · ');
}
// On narrow screens the settings start folded, so the results sit right under the data.
if (matchMedia('(max-width: 1040px)').matches) { $('card-labels').open = false; $('card-model').open = false; }
// A chip with the pooled estimate that jumps to the results while they are off screen
// (narrow screens, and the stacked layout on wide ones).
function updateChip() {
  const r = $('results').getBoundingClientRect();
  const away = r.top > innerHeight - 140 || r.bottom < 140;
  const fits = matchMedia('(max-width: 1040px)').matches || st.layout === 'stack';
  $('res-chip').hidden = !lastFit || !away || !fits;
}
let chipFrame = 0;
const chipSoon = () => { if (!chipFrame) chipFrame = requestAnimationFrame(() => { chipFrame = 0; updateChip(); }); };
addEventListener('scroll', chipSoon, { passive: true });
addEventListener('resize', chipSoon);
$('res-chip').addEventListener('click', () => {
  $('results').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  (document.querySelector('#res-tabs [aria-selected=true]') || $('t-summary')).focus({ preventScroll: true });
});

// ---------------------------------------------------------------- colour mode: match device, light or dark
{
  const MODES = ['auto', 'light', 'dark'];
  const NAMES = { auto: 'match device', light: 'light', dark: 'dark' };
  const label = m => t(NAMES[m]);
  const PAPER = { light: '#fbf9f5', dark: '#121317' };
  const btn = $('b-mode');
  const metas = [...document.querySelectorAll('meta[name=theme-color]')];
  const show = mode => {
    if (mode === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = mode;
    btn.dataset.mode = mode;
    const next = MODES[(MODES.indexOf(mode) + 1) % 3];
    btn.setAttribute('aria-label', t('Colour mode: {mode}. Switch to {next}.', { mode: label(mode), next: label(next) }));
    btn.title = t('Colour mode: {mode}', { mode: label(mode) });
    metas.forEach((m, i) => m.setAttribute('content', mode === 'auto' ? Object.values(PAPER)[i] : PAPER[mode]));
  };
  let mode = 'auto';
  try { const m = localStorage.getItem('pooled.mode'); if (MODES.includes(m)) mode = m; } catch { /* storage unavailable */ }
  show(mode);
  onLang.push(() => show(mode));
  btn.addEventListener('click', () => {
    mode = MODES[(MODES.indexOf(mode) + 1) % 3];
    show(mode);
    try { if (mode === 'auto') localStorage.removeItem('pooled.mode'); else localStorage.setItem('pooled.mode', mode); } catch { /* fine */ }
    toast(t(mode === 'auto' ? 'Colours match your device' : mode === 'light' ? 'Light mode' : 'Dark mode'));
  });
}

// ---------------------------------------------------------------- layout: stacked, or side by side with a divider
const bench = document.querySelector('.bench');
const IN_MIN = 320, IN_DEFAULT = 440;
const inMax = () => Math.max(IN_MIN, Math.min(900, bench.clientWidth - 560));
const clampW = w => Math.round(Math.min(inMax(), Math.max(IN_MIN, w)));
function applyLayout() {
  bench.classList.toggle('stacked', st.layout === 'stack');
  document.querySelectorAll('[data-layout]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.layout === st.layout)));
  const w = clampW(st.inW || IN_DEFAULT);
  bench.style.setProperty('--in-w', w + 'px');
  const g = $('gutter');
  g.setAttribute('aria-valuemax', inMax()); g.setAttribute('aria-valuenow', w);
  g.setAttribute('aria-valuetext', t('Data panel {w} pixels wide', { w }));
  chipSoon();
}
$('lay').addEventListener('click', e => {
  const b = e.target.closest('[data-layout]'); if (!b || b.dataset.layout === st.layout) return;
  st.layout = b.dataset.layout; applyLayout(); persist();
  toast(t(st.layout === 'stack' ? 'Stacked: data above, results below' : 'Side by side: drag the divider to resize'));
});
{
  const g = $('gutter');
  g.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); g.setPointerCapture(e.pointerId); g.classList.add('drag'); document.body.classList.add('resizing');
    // The data panel's outer edge: its left side, or its right side in Arabic.
    const box = $('inputs').getBoundingClientRect(), rtl = isRTL();
    const move = ev => { st.inW = clampW(rtl ? box.right - ev.clientX - 9 : ev.clientX - box.left - 9); applyLayout(); };
    const up = () => { g.classList.remove('drag'); document.body.classList.remove('resizing'); g.removeEventListener('pointermove', move); persist(); };
    g.addEventListener('pointermove', move);
    g.addEventListener('pointerup', up, { once: true });
    g.addEventListener('pointercancel', up, { once: true });
  });
  g.addEventListener('keydown', e => {
    const step = e.shiftKey ? 96 : 24;
    const now = clampW(st.inW || IN_DEFAULT);
    const grow = isRTL() ? 'ArrowLeft' : 'ArrowRight', shrink = isRTL() ? 'ArrowRight' : 'ArrowLeft';
    const next = { [shrink]: now - step, [grow]: now + step, Home: IN_MIN, End: inMax() }[e.key];
    if (next == null) return;
    e.preventDefault(); st.inW = clampW(next); applyLayout(); persist();
  });
  g.addEventListener('dblclick', () => { st.inW = IN_DEFAULT; applyLayout(); persist(); });
  addEventListener('resize', debounce(applyLayout, 120));
}
applyLayout();
$('b-run').addEventListener('click', () => schedule(0, true));

// ---------------------------------------------------------------- running
let lastFit = null, runId = 0, dirty = { forest: true, funnel: true, loo: true }, plots = {};
const markDirty = () => { dirty = { forest: true, funnel: true, loo: true }; };
function changed() { persist(); validate(); markDirty(); renderCode(); if (st.auto) schedule(500); }
let schedT;
function schedule(ms, force = false) {
  clearTimeout(schedT);
  schedT = setTimeout(() => { if (st.auto || force) run(); }, ms);
}
// The status line; kept as a function so it can be redrawn in another language.
let statusFn = () => '', statusBusy = false;
function setStatus(msg, busy = false) {
  statusFn = typeof msg === 'function' ? msg : () => msg; statusBusy = busy;
  const el = $('res-status'); el.textContent = statusFn(); el.classList.toggle('busy', busy);
}
onLang.push(() => setStatus(statusFn, statusBusy));
function stale(on) { document.querySelectorAll('#results .panel').forEach(p => p.classList.toggle('stale', on)); }

async function run() {
  if (location.hash !== '#analyze') return;
  const v = validate();
  if (!v.ok) { setStatus(() => t('Fix the items marked in red to run the analysis.')); if (!lastFit) renderEmpty(); return; }
  const id = ++runId;
  const scn = st.scn, m = clone(cur());
  stale(true);
  setStatus(() => t('Running in R…'), true);
  const t0 = performance.now();
  // While R is still loading, show an approximate answer computed in JavaScript at once.
  if (engineState().phase !== 'ready') {
    let pf = null;
    try { pf = previewFit(scn, v.rows, m); } catch (e) { console.warn('preview failed', e); }
    if (pf) {
      lastFit = { ...pf, notes: [], scn, m, rows: v.rows };
      stale(false); renderSummary(); markDirty();
      ['forest-host', 'funnel-host', 'loo-host'].forEach(h => plotPlaceholder($(h), t('R draws this plot as soon as it has loaded.')));
      setStatus(() => t('Preview computed in your browser. R is loading to compute the exact result…'), true);
    }
  }
  try {
    await startEngine();
    const fit = await fitModel(dataFrameCode(scn, v.rows), modelCode(scn, m));
    if (id !== runId) return;
    stale(false);
    if (!fit.ok) { lastFit = null; renderError(fit.error, fit.notes); setStatus(() => t('R stopped with an error.')); return; }
    lastFit = { ...fit.value, notes: fit.notes, scn, m, rows: v.rows };
    if (exactWaiters.length) setTimeout(() => exactWaiters.splice(0).forEach(fn => fn(scn)), 0);
    renderSummary(); renderCode(); renderExport();
    markDirty();
    const vv = engineVersions();
    const secs = ((performance.now() - t0) / 1000).toFixed(1), k = lastFit.k;
    setStatus(() => t('Computed by meta {v} in {s} s · {k} studies', { v: vv?.meta ?? '', s: secs, k }));
    await renderVisiblePlot();
  } catch (err) {
    if (id !== runId) return;
    stale(false);
    setStatus(() => t('R is not available.'));
    console.error(err);
  }
}

// ---------------------------------------------------------------- summary
const modelName = f => t(f.random && !f.common ? 'Random-effects model' : f.common && !f.random ? 'Common-effect model' : 'Random- and common-effect models');
function renderEmpty() {
  $('p-summary').innerHTML = `<div class="empty"><h2>${t('Results appear here')}</h2><p>${t('Enter at least two studies in the Data table. The pooled estimate, heterogeneity and plots update as you type.')}</p></div>`;
}
function renderError(msg, notes = []) {
  $('p-summary').innerHTML = `<div class="err-box" role="alert"><b>${t('R could not fit this model')}</b>${esc(msg)}</div>` +
    (notes?.length ? `<div class="notes">${notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>` : '');
  selectTab('summary');
}
function interpret(f) {
  const P = f.random ? f.pooled_random : f.pooled_common;
  const sm = f.sm, L = lastFit.m.labels || {};
  // Each sentence is one whole string per direction, so translations can order the words freely.
  const e = esc(L.e || t('the experimental group')), c = esc(L.c || t('the control group'));
  const out = esc(L.xlab ? lower(L.xlab) : t('the outcome'));
  const sig = f.log_scale ? (P.lower > 1 || P.upper < 1) : (P.lower > 0 || P.upper < 0);
  const down = P.est < 1, pct = (Math.abs(1 - P.est) * 100).toFixed(0);
  const p = pText(P.p);
  let main = '';
  if (['OR', 'RR', 'HR'].includes(sm) && f.scn === 'generic') {
    const k = { OR: ['A pooled odds ratio of {est} means <b>{pct}% lower odds</b> of {out} in the exposed or treated group.', 'A pooled odds ratio of {est} means <b>{pct}% higher odds</b> of {out} in the exposed or treated group.'],
      RR: ['A pooled risk ratio of {est} means a <b>{pct}% lower risk</b> of {out} in the exposed or treated group.', 'A pooled risk ratio of {est} means a <b>{pct}% higher risk</b> of {out} in the exposed or treated group.'],
      HR: ['A pooled hazard ratio of {est} means a <b>{pct}% lower hazard</b> of {out} in the exposed or treated group.', 'A pooled hazard ratio of {est} means a <b>{pct}% higher hazard</b> of {out} in the exposed or treated group.'] }[sm];
    main = t(k[down ? 0 : 1], { est: fmt(P.est), pct, out });
  } else if (['OR', 'RR', 'HR'].includes(sm)) {
    const k = { OR: ['The odds of {out} were <b>{pct}% lower</b> with {e} than with {c}.', 'The odds of {out} were <b>{pct}% higher</b> with {e} than with {c}.'],
      RR: ['The risk of {out} was <b>{pct}% lower</b> with {e} than with {c}.', 'The risk of {out} was <b>{pct}% higher</b> with {e} than with {c}.'],
      HR: ['The hazard of {out} was <b>{pct}% lower</b> with {e} than with {c}.', 'The hazard of {out} was <b>{pct}% higher</b> with {e} than with {c}.'] }[sm];
    main = t(k[down ? 0 : 1], { out, pct, e, c });
  } else if (sm === 'RD') {
    main = t(P.est < 0 ? 'About <b>{n} fewer</b> patients per 100 had {out} with {e} than with {c}.' : 'About <b>{n} more</b> patients per 100 had {out} with {e} than with {c}.', { n: Math.abs(P.est * 100).toFixed(1), out, e, c });
  } else if (sm === 'MD') {
    main = t(P.est < 0 ? '{outcome} was <b>{d} lower</b> on average with {e} than with {c}.' : '{outcome} was <b>{d} higher</b> on average with {e} than with {c}.', { outcome: esc(L.xlab || t('The outcome')), d: fmt(Math.abs(P.est)), e, c });
  } else if (sm === 'SMD') {
    const a = Math.abs(P.est);
    main = t(a < 0.2 ? 'A standardised difference of {d} is <b>smaller than small</b> by Cohen’s rough guide (0.2 small, 0.5 medium, 0.8 large).' : a < 0.5 ? 'A standardised difference of {d} is <b>small</b> by Cohen’s rough guide (0.2 small, 0.5 medium, 0.8 large).' : a < 0.8 ? 'A standardised difference of {d} is <b>medium</b> by Cohen’s rough guide (0.2 small, 0.5 medium, 0.8 large).' : 'A standardised difference of {d} is <b>large</b> by Cohen’s rough guide (0.2 small, 0.5 medium, 0.8 large).', { d: fmt(P.est) });
  } else if (SM_NAME[sm] === 'Proportion') {
    const v = { est: (P.est * 100).toFixed(1), lo: (P.lower * 100).toFixed(1), hi: (P.upper * 100).toFixed(1), out: esc(L.xlab ? lower(L.xlab) : '') };
    return t(L.xlab ? 'The pooled proportion is <b>{est}%</b> (95% CI {lo}% to {hi}%) for {out}.' : 'The pooled proportion is <b>{est}%</b> (95% CI {lo}% to {hi}%).', v);
  } else {
    return t('The pooled mean is <b>{est}</b> (95% CI {lo} to {hi}).', { est: fmt(P.est), lo: fmt(P.lower), hi: fmt(P.upper) });
  }
  return main + ' ' + t(sig ? 'The confidence interval excludes no effect ({p}).' : 'The confidence interval includes no effect, so the data are also compatible with no difference ({p}).', { p });
}
function i2band(i2) {
  const p = i2 * 100;
  return t(p < 30 ? 'Might not be important' : p < 50 ? 'May be moderate' : p < 75 ? 'May be substantial' : 'Considerable');
}
function renderSummary() {
  const f = lastFit; const P = f.random ? f.pooled_random : f.pooled_common;
  const d = st.plot.digits ?? 2;
  const abbr = SM_ABBR[f.sm];
  const het = f.het;
  const piOk = f.random && f.prediction && f.predict.lower != null && Number.isFinite(f.predict.lower);
  const nullV = f.null_effect;
  const piCross = piOk && f.predict.lower < nullV && f.predict.upper > nullV;
  const methodLine = [modelName(f), f.random && !(f.scn === 'proportion' && f.method === 'GLMM') ? t('{m} estimate of τ²', { m: f.method_tau }) : null, f.random && f.method_random_ci === 'HK' ? t('Hartung-Knapp confidence interval') : null, `k = ${f.k}`].filter(Boolean).join(' · ');
  const isProp = SM_NAME[f.sm] === 'Proportion';
  const show = x => isProp ? fmt(x, Math.max(d, 2)) : fmt(x, d);
  const other = f.random && f.common ? `<p class="p">${t('Common effect: {est} {ci}, {p}', { est: show(f.pooled_common.est), ci: `[${show(f.pooled_common.lower)}; ${show(f.pooled_common.upper)}]`, p: pText(f.pooled_common.p) })}</p>` : '';
  const wKey = f.random ? 'w_random' : 'w_common';
  const S = f.studies; const n = S.studlab.length;
  const maxW = Math.max(...S[wKey].map(x => x || 0));
  const H = [t('Study'), smName(f.sm), t('95% CI'), t('Weight')].map(esc);
  const studyRows = S.studlab.map((s, i) => `<tr><td data-l="${H[0]}">${ltr(esc(s))}</td><td data-l="${H[1]}">${show(S.est[i])}</td><td data-l="${H[2]}">${ltr(`[${show(S.lower[i])}; ${show(S.upper[i])}]`)}</td><td data-l="${H[3]}"><span class="wbar" style="width:${(S[wKey][i] / maxW * 60).toFixed(1)}px"></span>${ltr(fmt(S[wKey][i], 1) + '%')}</td></tr>`).join('');
  const i2 = het.I2 ?? 0;
  $('res-chip-v').textContent = `${abbr || (isProp ? t('Proportion') : smName(f.sm))} \u2066${show(P.est)} [${show(P.lower)}; ${show(P.upper)}]\u2069${f.preview ? ' · ' + t('preview') : ''}`;
  $('res-chip').querySelector('.go').textContent = t('See results');
  updateChip();
  $('p-summary').innerHTML = `
    ${f.preview ? `<p class="preview-note">${t('<b>Preview.</b> Approximate numbers computed in your browser while R loads. R’s exact result replaces them in a moment.')}</p>` : ''}
    <div class="key">
      <div>
        <div class="lbl">${esc(t(f.random ? '{measure}, random effects' : '{measure}, common effect', { measure: smName(f.sm) }))}</div>
        <div class="big">${ltr(show(P.est))}${abbr ? `<small>${abbr}</small>` : ''}</div>
        <div class="ci">${t('95% CI {lo} to {hi}', { lo: show(P.lower), hi: show(P.upper) })}</div>
        ${P.p != null && Number.isFinite(P.p) ? `<p class="p">${ltr(pText(P.p) + (f.random && f.method_random_ci === 'HK' ? ` · t = ${fmt(P.stat)}, df = ${P.df}` : ` · z = ${fmt(P.stat)}`))}</p>` : ''}
        ${other}
      </div>
      <p class="read">${interpret(f)}</p>
    </div>
    <div class="stats">
      <div class="stat"><div class="t">${t('I², inconsistency')}</div><div class="n">${ltr(fmt(i2 * 100, 1) + '%')}</div>
        <div class="ibar" aria-hidden="true"><i style="width:${(i2 * 100).toFixed(1)}%"></i>${het.I2_lower != null ? `<b style="left:${(het.I2_lower * 100).toFixed(1)}%;width:${((het.I2_upper - het.I2_lower) * 100).toFixed(1)}%"></b>` : ''}</div>
        <p>${het.I2_lower != null ? t('{band} (95% CI {lo}% to {hi}%).', { band: i2band(i2), lo: fmt(het.I2_lower * 100, 0), hi: fmt(het.I2_upper * 100, 0) }) : i2band(i2) + '.'}</p></div>
      <div class="stat"><div class="t">${t('τ², between-study variance')}</div><div class="n">${fmt(het.tau2, 4)}</div>
        <p>${t(het.tau2_lower != null ? (f.log_scale ? 'τ = {tau}; 95% CI {lo} to {hi}, on the log scale.' : 'τ = {tau}; 95% CI {lo} to {hi}.') : (f.log_scale ? 'τ = {tau}, on the log scale.' : 'τ = {tau}.'), { tau: fmt(het.tau, 4), lo: fmt(het.tau2_lower, 4), hi: fmt(het.tau2_upper, 4) })}</p></div>
      <div class="stat"><div class="t">${t('Cochran’s Q')}</div><div class="n">${fmt(het.Q, 2)}<small>${t('df {n}', { n: het.df_Q })}</small></div>
        <p>${ltr(pText(het.p_Q))}. ${t(het.p_Q < 0.1 ? 'The studies differ more than chance would explain.' : 'No clear evidence that the studies differ, though this test has little power with few studies.')}</p></div>
      <div class="stat"><div class="t">${t('Prediction interval')}</div><div class="n">${piOk ? `${ltr(show(f.predict.lower))}<small>${t('to')}</small> ${ltr(show(f.predict.upper))}` : '—'}</div>
        <p>${t(piOk ? (piCross ? 'A new study’s true effect could fall on either side of no effect.' : 'A new study’s true effect would likely fall on the same side as the pooled result.') : (f.random ? (f.k < 3 ? 'Needs at least 3 studies.' : 'Turn on the prediction interval in Model.') : 'Shown with random effects only.'))}</p></div>
    </div>
    <h3 class="h3">${t('Studies')}</h3>
    <div class="scroll"><table class="data stack"><thead><tr>${H.map(h => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${studyRows}<tr class="pooled"><td data-l="${H[0]}">${t(f.random ? 'Random effects' : 'Common effect')}</td><td data-l="${H[1]}">${show(P.est)}</td><td data-l="${H[2]}">${ltr(`[${show(P.lower)}; ${show(P.upper)}]`)}</td><td data-l="${H[3]}">${ltr('100%')}</td></tr></tbody></table></div>
    <p class="plot-meta" style="margin-top:10px">${esc(methodLine)}${n !== f.k ? ' · ' + esc(t(n - f.k === 1 ? '1 study not pooled' : '{n} studies not pooled', { n: n - f.k })) : ''}</p>
    ${f.notes?.length ? `<div class="notes"><p><b>${t('Notes from meta')}</b></p>${f.notes.map(x => `<p dir="ltr">${esc(x)}</p>`).join('')}</div>` : ''}`;
}

// ---------------------------------------------------------------- tabs
const TABS = ['summary', 'forest', 'funnel', 'loo', 'code', 'export'];
function selectTab(t) {
  st.tab = t;
  TABS.forEach(k => {
    const b = $(`t-${k}`), p = $(`p-${k}`);
    b.setAttribute('aria-selected', k === t); b.tabIndex = k === t ? 0 : -1; p.hidden = k !== t;
  });
  renderVisiblePlot();
}
$('res-tabs').addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) selectTab(b.id.slice(2)); });
$('res-tabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const fwd = (e.key === 'ArrowRight') !== isRTL();
  const i = TABS.indexOf(st.tab), n = TABS[(i + (fwd ? 1 : TABS.length - 1)) % TABS.length];
  selectTab(n); $(`t-${n}`).focus();
});

// ---------------------------------------------------------------- plots
const FONT_STACK = {
  sans: 'Helvetica, Arial, "Liberation Sans", "Noto Sans", sans-serif',
  serif: '"Times New Roman", Times, "Liberation Serif", "Noto Serif", serif',
  mono: '"Courier New", Courier, "Liberation Mono", "Noto Sans Mono", monospace',
};
function cleanSVG(txt) {
  const doc = new DOMParser().parseFromString(txt, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.nodeName !== 'svg') return null;
  svg.querySelectorAll('script,foreignObject,iframe').forEach(n => n.remove());
  svg.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || /javascript:/i.test(a.value)) n.removeAttribute(a.name); }));
  const fix = s => s.replace(/font-family:\s*"?Noto Sans Mono"?/g, `font-family: ${FONT_STACK.mono}`).replace(/font-family:\s*"?Noto Serif"?/g, `font-family: ${FONT_STACK.serif}`).replace(/font-family:\s*"?Noto Sans"?/g, `font-family: ${FONT_STACK.sans}`);
  svg.querySelectorAll('[style]').forEach(n => n.setAttribute('style', fix(n.getAttribute('style'))));
  svg.querySelectorAll('style').forEach(n => { n.textContent = fix(n.textContent); });
  svg.removeAttribute('width'); svg.removeAttribute('height');
  return svg;
}
function mountSVG(host, txt, size, label) {
  const svg = cleanSVG(txt);
  if (!svg) { host.innerHTML = `<p class="ph">${t('The plot could not be drawn.')}</p>`; return null; }
  svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', label);
  const ser = new XMLSerializer().serializeToString(svg);
  host.replaceChildren(document.importNode(svg, true));
  const px = size.w * 96;
  host.classList.toggle('wide', px > host.clientWidth);
  if (px > host.clientWidth) host.firstChild.style.width = `${Math.round(px)}px`;
  return ser;
}
function plotPlaceholder(host, t) { host.innerHTML = `<p class="ph">${esc(t)}</p>`; }

async function renderVisiblePlot() {
  if (!lastFit || lastFit.preview) return;
  const t = st.tab;
  if (t === 'forest' && dirty.forest) await drawForest();
  else if (t === 'funnel' && dirty.funnel) await drawFunnel();
  else if (t === 'loo' && dirty.loo) await drawLoo();
  else if (t === 'summary' && dirty.forest) { /* warm the most-used plot quietly */ drawForest(true); }
}
async function drawForest(quiet = false) {
  dirty.forest = false;
  const host = $('forest-host');
  if (!quiet) host.closest('.plate').classList.add('stale');
  const call = forestCode(cfg());
  const r = await forestSVG(call);
  host.closest('.plate').classList.remove('stale');
  if (!r.ok) { plotPlaceholder(host, t('R could not draw the forest plot: {error}', { error: r.error })); plots.forest = null; return; }
  plots.forest = { svg: mountSVG(host, r.value, r.size, t('Forest plot')), size: r.size, call };
  $('forest-meta').textContent = t('{w} × {h} in, sized by meta', { w: r.size.w.toFixed(1), h: r.size.h.toFixed(1) });
}
async function drawFunnel() {
  dirty.funnel = false;
  const host = $('funnel-host');
  const call = funnelCode(cfg());
  const [r, eg] = [await plotSVG(call, 7, 5.6), await runR('pooled_egger(m)')];
  if (!r.ok) { plotPlaceholder(host, t('R could not draw the funnel plot: {error}', { error: r.error })); plots.funnel = null; }
  else plots.funnel = { svg: mountSVG(host, r.value, r.size, t('Funnel plot')), size: r.size, call };
  const E = eg.ok ? eg.value : null;
  $('egger').innerHTML = !E ? '' : E.ran
    ? `<p class="readout">${t('<b>Egger’s test:</b> bias {bias} (SE {se}), {stats}.', { bias: fmt(E.bias), se: fmt(E.se_bias), stats: `t = ${fmt(E.stat)}, df = ${E.df}, ${pText(E.p)}` })} ${t(E.p < 0.1 ? 'The funnel plot looks asymmetric; consider small-study effects and publication bias in your discussion.' : 'No clear evidence of funnel plot asymmetry.')}</p>`
    : `<p class="readout">${t('Egger’s test is not run with {k} studies. The Cochrane Handbook advises at least 10, because with fewer the test cannot tell chance from real asymmetry.', { k: E.k })}</p>`;
}
async function drawLoo() {
  dirty.loo = false;
  const m = cur();
  const r = await runR(`${looCode(cfg())}\nm.inf <<- m.inf\npooled_loo(m.inf, m)`);
  if (!r.ok) { $('loo-read').textContent = t('R could not run the leave-one-out analysis: {error}', { error: r.error }); return; }
  const L = r.value, f = lastFit, d = st.plot.digits ?? 2;
  const isProp = SM_NAME[f.sm] === 'Proportion';
  const show = x => isProp ? fmt(x, Math.max(d, 2)) : fmt(x, d);
  const k = L.studlab.length - 1;
  const n = L.est.slice(0, k);
  const nv = f.null_effect;
  const sigAll = (lo, hi) => lo > nv || hi < nv;
  const base = sigAll(L.lower[k], L.upper[k]);
  const strip = s => s.replace(/^Omitting /, '');
  const flips = L.studlab.slice(0, k).filter((s, i) => sigAll(L.lower[i], L.upper[i]) !== base).map(strip);
  $('loo-read').innerHTML = t('Leaving out one study at a time gives pooled estimates from <b>{lo}</b> to <b>{hi}</b>.', { lo: show(Math.min(...n)), hi: show(Math.max(...n)) }) + ' ' +
    (flips.length ? t(flips.length === 1 ? 'Leaving out <b>{studies}</b> changes whether the result is statistically significant, so the conclusion depends on that study.' : 'Leaving out <b>{studies}</b> changes whether the result is statistically significant, so the conclusion depends on those studies.', { studies: flips.map(esc).join(isRTL() ? '، ' : ', ') }) : t('No single study changes whether the result is statistically significant.'));
  const H = [t('Omitting'), smName(f.sm), t('95% CI'), 'p', 'I²', 'τ²'].map(esc);
  const td = (j, v) => `<td data-l="${H[j]}">${v}</td>`;
  $('loo-table').innerHTML = `<thead><tr>${H.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>` +
    L.studlab.map((s, i) => `<tr${i === k ? ' class="pooled"' : ''}>${td(0, i === k ? esc(t('None (all studies)')) : ltr(esc(strip(s))))}${td(1, show(L.est[i]))}${td(2, ltr(`[${show(L.lower[i])}; ${show(L.upper[i])}]`))}${td(3, ltr(fmtP(L.p[i])))}${td(4, L.I2[i] == null ? '' : ltr(fmt(L.I2[i] * 100, 1) + '%'))}${td(5, L.tau2[i] == null ? '' : fmt(L.tau2[i], 4))}</tr>`).join('') + '</tbody>';
  const call = looForestCode(cfg());
  const p = await forestSVG(call);
  if (!p.ok) { plotPlaceholder($('loo-host'), t('R could not draw the plot: {error}', { error: p.error })); plots.loo = null; return; }
  plots.loo = { svg: mountSVG($('loo-host'), p.value, p.size, t('Leave-one-out forest plot')), size: p.size, call: `${looCode(cfg())}\n${call}` };
  $('loo-meta').textContent = t('{w} × {h} in, sized by meta', { w: p.size.w.toFixed(1), h: p.size.h.toFixed(1) });
}

// ---------------------------------------------------------------- customise panel
const COLOR_KEYS = [['col_square', 'Study squares'], ['col_square_lines', 'Square borders'], ['col_study', 'Confidence interval lines'], ['col_diamond', 'Summary diamond'], ['col_diamond_lines', 'Diamond border'], ['col_predict', 'Prediction interval']];
const GROUPS = [
  { id: 'theme', title: 'Theme', keys: [] },
  { id: 'layout', title: 'Layout', keys: ['layout', 'sort', 'show_weights'] },
  { id: 'text', title: 'Text', keys: ['font', 'fontsize', 'fs_heading'] },
  { id: 'colours', title: 'Colours', keys: COLOR_KEYS.map(c => c[0]) },
  { id: 'shapes', title: 'Shapes and spacing', keys: ['squaresize', 'lwd', 'spacing', 'plotwidth', 'colgap'] },
  { id: 'axis', title: 'Axis', keys: ['xlim_lo', 'xlim_hi', 'at', 'ref'] },
  { id: 'numbers', title: 'Numbers and statistics', keys: ['digits', 'digits_pval', 'show_het', 'test_overall'] },
  { id: 'advanced', title: 'Advanced', keys: ['extra'] },
];
const rng = (k, label, min, max, step, unit = '') => `<label class="f"><span>${t(label)}</span><div class="rng"><input type="range" id="p-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${esc(st.plot[k])}"><output for="p-${k}">${esc(st.plot[k])}${unit}</output></div></label>`;
const chk = (k, label) => `<label class="chk"><input type="checkbox" id="p-${k}" data-k="${k}"${st.plot[k] ? ' checked' : ''}> ${t(label)}</label>`;
const txt = (k, label, ph = '') => `<label class="f"><span>${t(label)}</span><input type="text" id="p-${k}" data-k="${k}" value="${esc(st.plot[k])}" placeholder="${esc(t(ph))}" autocomplete="off"></label>`;
const sel = (k, label, pairs) => `<label class="f"><span>${t(label)}</span><select id="p-${k}" data-k="${k}">${opt(pairs, st.plot[k])}</select></label>`;
const hint = s => `<p class="hint" style="margin:0">${t(s)}</p>`;
const groupHTML = (g, i, body, reset = true) => `<details${i < 2 ? ' open' : ''} data-g="${g.id}"><summary>${t(g.title)}</summary><div class="grp">${body}${reset ? `<button type="button" class="reset" data-reset="${g.id}">${t('Reset {group}', { group: lower(t(g.title)) })}</button>` : ''}</div></details>`;
const LOO_COLOURS = [['loo_col_bg', 'Marker fill'], ['loo_col_border', 'Marker border'], ['loo_col', 'Confidence interval lines'], ['loo_col_diamond', 'Overall diamond'], ['loo_col_diamond_lines', 'Diamond border'], ['loo_col_predict', 'Prediction interval']];
const LOO_GROUPS = [
  { id: 'loo-rows', title: 'Order and rows', keys: ['loo_sort', 'loo_type', 'loo_prediction'] },
  { id: 'loo-cols', title: 'Title and columns', keys: ['loo_smlab', 'loo_show_pval', 'loo_show_tau2', 'loo_show_tau', 'loo_show_I2'] },
  { id: 'loo-text', title: 'Text and numbers', keys: ['loo_font', 'loo_fontsize', 'loo_digits'] },
  { id: 'loo-colours', title: 'Colours', keys: LOO_COLOURS.map(c => c[0]) },
  { id: 'loo-shapes', title: 'Shapes and spacing', keys: ['loo_squaresize', 'loo_lwd', 'loo_spacing', 'loo_plotwidth'] },
  { id: 'loo-axis', title: 'Axis', keys: ['loo_xlim_lo', 'loo_xlim_hi', 'loo_at', 'loo_ref'] },
  { id: 'loo-advanced', title: 'Advanced', keys: ['loo_extra'] },
];
function renderLooCustom() {
  const p = st.plot, m = cur();
  const body = {
    'loo-rows': sel('loo_sort', 'Study order', [['entered', 'As entered'], ['loo', 'By pooled estimate'], ['effect', 'By study effect'], ['precision', 'By precision']]) +
      sel('loo_type', 'Marker', [['square', 'Squares'], ['diamond', 'Diamonds']]) +
      (m.prediction && m.random ? chk('loo_prediction', 'Prediction intervals') : hint('Turn on the prediction interval in Model to show it here.')),
    'loo-cols': txt('loo_smlab', 'Title above the estimates', 'Leave-One-Out Meta-Analysis') +
      `<fieldset class="f"><legend>${t('Columns on the right')}</legend><div class="chk-grid">${looHasP(cfg()) ? chk('loo_show_pval', 'p value') : ''}${chk('loo_show_I2', 'I²')}${chk('loo_show_tau2', 'τ²')}${chk('loo_show_tau', 'τ')}</div></fieldset>`,
    'loo-text': sel('loo_font', 'Font', [['sans', 'Sans serif (Helvetica)'], ['serif', 'Serif (Times)'], ['mono', 'Monospace (Courier)']]) +
      rng('loo_fontsize', 'Text size', 7, 20, 0.5, ' pt') + sel('loo_digits', 'Decimals', [0, 1, 2, 3, 4].map(n => [n, String(n)])),
    'loo-colours': LOO_COLOURS.map(([k, l]) => `<label class="col"><span>${t(l)}</span><input type="color" id="p-${k}" data-k="${k}" value="${esc(p[k])}"></label>`).join('') +
      `<button class="btn sm" type="button" id="b-loo-match">${t('Match the forest plot')}</button>${hint('Copies the forest plot’s colours, font, text size and decimals.')}`,
    'loo-shapes': rng('loo_squaresize', 'Marker size', 0.3, 1.5, 0.01) + rng('loo_lwd', 'Line width', 0.5, 3, 0.25) + rng('loo_spacing', 'Row spacing', 0.8, 2, 0.05) + rng('loo_plotwidth', 'Plot width', 4, 16, 0.5, ' cm'),
    'loo-axis': `<div class="two">${txt('loo_xlim_lo', 'Axis from', 'auto')}${txt('loo_xlim_hi', 'Axis to', 'auto')}</div>` + txt('loo_at', 'Tick marks', 'e.g. 0.5, 0.75, 1') + txt('loo_ref', 'No-effect line at', RATIO.has(m.sm) ? '1' : '0'),
    'loo-advanced': `<label class="f"><span>${t('Extra forest() arguments')}</span><textarea id="p-loo_extra" data-k="loo_extra" rows="3" dir="ltr" placeholder='e.g. leftlabs = c("Omitted study")'>${esc(p.loo_extra)}</textarea></label>${hint('Added to the leave-one-out forest() call as written.')}`,
  };
  $('loo-custom').innerHTML = LOO_GROUPS.map((g, i) => groupHTML(g, i, body[g.id])).join('');
}
function renderCustom() {
  const p = st.plot;
  const body = {
    theme: `<div class="themes">${Object.entries(THEMES).map(([k, th]) => `<button type="button" data-theme-k="${k}"><i style="background:${th.plot?.col_diamond || '#808080'}"></i>${esc(t(th.name))}</button>`).join('')}</div>
      <div class="two"><button class="btn sm" type="button" id="b-theme-save">${t('Save theme')}</button><label class="btn sm file">${t('Load theme')}<input type="file" id="f-theme" accept=".json,application/json"></label></div>
      ${hint('A saved theme keeps every plot in your paper looking the same.')}`,
    layout: sel('layout', 'Layout', [['meta', 'meta default'], ['RevMan5', 'RevMan 5'], ['JAMA', 'JAMA']]) +
      sel('sort', 'Study order', [['entered', 'As entered'], ['effect', 'By effect size'], ['weight', 'By weight'], ['se', 'By standard error'], ['name', 'By study name']]) +
      chk('show_weights', 'Size squares by weight'),
    text: `<label class="f"><span>${t('Summary label (column heading)')}</span><input type="text" id="p-smlab" value="${esc(cur().labels.smlab || '')}" placeholder="${esc(smName(cur().sm))}" autocomplete="off"></label>` +
      sel('font', 'Font', [['sans', 'Sans serif (Helvetica)'], ['serif', 'Serif (Times)'], ['mono', 'Monospace (Courier)']]) +
      rng('fontsize', 'Text size', 7, 20, 0.5, ' pt') + rng('fs_heading', 'Heading size', 7, 20, 0.5, ' pt'),
    colours: COLOR_KEYS.map(([k, l]) => `<label class="col"><span>${t(l)}</span><input type="color" id="p-${k}" data-k="${k}" value="${esc(p[k])}"></label>`).join(''),
    shapes: rng('squaresize', 'Square size', 0.3, 1.5, 0.01) + rng('lwd', 'Line width', 0.5, 3, 0.25) + rng('spacing', 'Row spacing', 0.8, 2, 0.05) + rng('plotwidth', 'Plot width', 4, 16, 0.5, ' cm') + rng('colgap', 'Column gap', 0.1, 2, 0.1, ' cm'),
    axis: `<div class="two">${txt('xlim_lo', 'Axis from', 'auto')}${txt('xlim_hi', 'Axis to', 'auto')}</div>` + txt('at', 'Tick marks', 'e.g. 0.25, 0.5, 1, 2') + txt('ref', 'No-effect line at', RATIO.has(cur().sm) ? '1' : '0'),
    numbers: `<div class="two">${sel('digits', 'Decimals', [0, 1, 2, 3, 4].map(n => [n, String(n)]))}${sel('digits_pval', 'p value decimals', [1, 2, 3, 4, 5].map(n => [n, String(n)]))}</div>` + chk('show_het', 'Heterogeneity line') + chk('test_overall', 'Test for overall effect'),
    advanced: `<label class="f"><span>${t('Extra forest() arguments')}</span><textarea id="p-extra" data-k="extra" rows="3" dir="ltr" placeholder='e.g. leftcols = c("studlab", "effect", "ci")'>${esc(p.extra)}</textarea></label>${hint('Added to the forest() call as written; see the meta documentation for all 283 arguments.')}`,
  };
  $('custom').innerHTML = GROUPS.map((g, i) => groupHTML(g, i, body[g.id], g.keys.length > 0)).join('');
  $('funnel-custom').innerHTML = `<details open><summary>${t('Funnel plot')}</summary><div class="grp">${chk('funnel_contour', 'Contour-enhanced (90, 95, 99%)')}${chk('funnel_studlab', 'Label studies')}<label class="col"><span>${t('Point colour')}</span><input type="color" id="p-funnel_col" data-k="funnel_col" value="${esc(p.funnel_col)}"></label>${sel('funnel_pch', 'Point shape', [[21, 'Circle'], [22, 'Square'], [23, 'Diamond'], [24, 'Triangle']])}${rng('funnel_cex', 'Point size', 0.5, 3, 0.1)}<button type="button" class="reset" data-reset="funnel">${t('Reset funnel plot')}</button></div></details>`;
  renderLooCustom();
}
const replot = debounce(() => { markDirty(); renderCode(); persist(); renderVisiblePlot(); }, 350);
const unitOf = k => (/(plotwidth|colgap)/.test(k) ? ' cm' : /fontsize|fs_/.test(k) ? ' pt' : '');
function onPlotInput(e) {
  const t = e.target;
  if (t.id === 'p-smlab') { cur().labels.smlab = t.value; replot(); return; }
  const k = t.dataset.k; if (!k) return;
  let v = t.type === 'checkbox' ? t.checked : t.value;
  if (t.type === 'range' || ['digits', 'digits_pval', 'funnel_pch', 'loo_digits'].includes(k)) v = +v;
  // A setting that follows this one (e.g. square size follows row spacing) moves with it while untouched.
  const dep = AUTO_DRIVER[k], follows = dep && Math.abs(+st.plot[dep] - AUTO[dep](st.plot)) < 0.006;
  st.plot[k] = v;
  if (t.type === 'range') t.nextElementSibling.textContent = v + unitOf(k);
  if (follows) {
    st.plot[dep] = AUTO[dep](st.plot);
    const el = $('p-' + dep);
    if (el) { el.value = st.plot[dep]; if (el.nextElementSibling?.tagName === 'OUTPUT') el.nextElementSibling.textContent = st.plot[dep] + unitOf(dep); }
  }
  replot();
}
['custom', 'funnel-custom', 'loo-custom'].forEach(id => {
  $(id).addEventListener('input', onPlotInput);
  $(id).addEventListener('change', e => { if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') onPlotInput(e); });
  $(id).addEventListener('click', e => {
    const r = e.target.closest('[data-reset]');
    if (r) {
      const g = r.dataset.reset;
      const keys = g === 'funnel' ? Object.keys(PLOT_DEFAULTS).filter(k => k.startsWith('funnel_')) : [...GROUPS, ...LOO_GROUPS].find(x => x.id === g).keys;
      keys.forEach(k => { st.plot[k] = PLOT_DEFAULTS[k]; });
      keys.forEach(k => { if (AUTO[k]) st.plot[k] = AUTO[k](st.plot); });
      if (r.dataset.reset === 'text') cur().labels.smlab = '';
      reopen(() => renderCustom()); replot(); return;
    }
    const th = e.target.closest('[data-theme-k]');
    if (th) {
      const keep = Object.fromEntries(Object.entries(st.plot).filter(([k]) => /^(funnel_|export_|loo_|plot_lang$|xlim|at$|ref$|sort$|extra$)/.test(k)));
      const given = { ...(THEMES[th.dataset.themeK].plot || {}), ...keep };
      st.plot = withAuto({ ...PLOT_DEFAULTS, ...given }, given);
      for (const [l, f] of Object.entries(LOO_FROM_FOREST)) st.plot[l] = st.plot[f];
      reopen(() => renderCustom()); replot(); toast(t('Theme: {name}', { name: t(THEMES[th.dataset.themeK].name) }));
    }
    if (e.target.id === 'b-loo-match') {
      for (const [l, f] of Object.entries(LOO_FROM_FOREST)) st.plot[l] = st.plot[f];
      reopen(() => renderCustom()); replot(); toast(t('Leave-one-out plot now matches the forest plot')); return;
    }
    if (e.target.id === 'b-theme-save') {
      const diff = Object.fromEntries(Object.entries(st.plot).filter(([k, v]) => PLOT_DEFAULTS[k] !== v));
      saveFile('pooled-theme.json', JSON.stringify({ pooled_theme: 1, plot: diff }, null, 2), 'application/json');
    }
  });
  $(id).addEventListener('change', async e => {
    if (e.target.id !== 'f-theme') return;
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || j.pooled_theme !== 1 || typeof j.plot !== 'object') throw 0;
      const safe = cleanPlot(j.plot);
      st.plot = withAuto({ ...PLOT_DEFAULTS, ...safe }, safe);
      reopen(() => renderCustom()); replot(); toast(t('Theme loaded'));
    } catch { toast(t('That file is not a Pooled theme.')); }
  });
});
function reopen(fn) {
  const open = [...document.querySelectorAll('.custom details[open]')].map(d => d.dataset.g).filter(Boolean);
  fn();
  document.querySelectorAll('.custom details[data-g]').forEach(d => { d.open = open.includes(d.dataset.g); });
}
function syncCustomToggles() {
  for (const [btn, panel, key] of [['b-custom', 'p-forest', 'customOpen'], ['b-loo-custom', 'p-loo', 'looCustomOpen']]) {
    $(btn).setAttribute('aria-expanded', String(st[key]));
    $(panel).querySelector('.plot-bench').classList.toggle('closed', !st[key]);
  }
}
$('b-custom').addEventListener('click', () => { st.customOpen = !st.customOpen; persist(); syncCustomToggles(); });
$('b-loo-custom').addEventListener('click', () => { st.looCustomOpen = !st.looCustomOpen; persist(); syncCustomToggles(); });

// ---------------------------------------------------------------- R script
function currentScript() {
  const v = clean.ok ? clean.rows : [];
  return fullScript(st.scn, v, cfg(), engineVersions());
}
function renderCode() { $('code').innerHTML = highlightR(currentScript()); }
$('b-copy').addEventListener('click', () => copyText(currentScript()));
$('b-dl-r').addEventListener('click', () => saveFile('pooled-analysis.R', currentScript(), 'text/plain', 'pooled-analysis.R.txt'));

// ---------------------------------------------------------------- export
function renderExport() {
  const row = (title, sub, btns) => `<div class="ex-row"><div><b>${t(title)}</b><span>${t(sub)}</span></div><div class="tools">${btns}</div></div>`;
  const b = (act, l) => `<button class="btn sm" type="button" data-ex="${act}">${t(l)}</button>`;
  const plotBtns = k => b(`${k}:png`, 'PNG') + b(`${k}:svg`, 'SVG') + b(`${k}:pdf`, 'PDF') + b(`${k}:tiff`, 'TIFF');
  $('export').innerHTML = `
    <div class="ex-sec"><h3>${t('Plots')}</h3>
      <div class="ex-opts">${sel('export_dpi', 'PNG and TIFF resolution', [[150, '150 dpi (screen)'], [300, '300 dpi (most journals)'], [600, '600 dpi (line art)']])}</div>
      ${row('Forest plot', 'Sized the way meta sizes it; PDF is drawn by R itself.', plotBtns('forest'))}
      ${row('Funnel plot', '7 × 5.6 inches.', plotBtns('funnel'))}
      ${row('Leave-one-out plot', 'Forest plot of the leave-one-out results.', plotBtns('loo'))}
    </div>
    <div class="ex-sec"><h3>${t('Numbers and code')}</h3>
      ${row('Results table', 'Study estimates, weights, pooled results and heterogeneity as CSV.', b('csv', 'CSV'))}
      ${row('R script', 'The exact script that produced these results.', b('r', 'R script'))}
      ${row('Plot theme', 'Your plot settings, to load again for the next figure.', b('theme', 'JSON'))}
      ${row('Whole analysis', 'Data, model, labels and plot settings in one file. Open it again here, or send it to a co-author.', b('analysis', 'Save analysis'))}
    </div>`;
}
$('export').addEventListener('change', e => { if (e.target.dataset.k === 'export_dpi') { st.plot.export_dpi = +e.target.value; persist(); } });
$('export').addEventListener('click', async e => {
  const btn = e.target.closest('[data-ex]');
  if (btn?.dataset.ex === 'analysis') { saveAnalysis(); return; }
  if (!btn || !lastFit) return;
  if (lastFit.preview) { toast(t('Exports are ready once R has computed the exact result.')); return; }
  const [what, fmtx] = btn.dataset.ex.split(':');
  btn.disabled = true;
  try {
    if (what === 'csv') return saveFile('pooled-results.csv', resultsCSV(), 'text/csv');
    if (what === 'r') return saveFile('pooled-analysis.R', currentScript(), 'text/plain', 'pooled-analysis.R.txt');
    if (what === 'theme') return saveFile('pooled-theme.json', JSON.stringify({ pooled_theme: 1, plot: Object.fromEntries(Object.entries(st.plot).filter(([k, v]) => PLOT_DEFAULTS[k] !== v)) }, null, 2), 'application/json');
    if (dirty[what] || !plots[what]) { toast(t('Drawing the plot first…')); if (what === 'forest') await drawForest(true); if (what === 'funnel') await drawFunnel(); if (what === 'loo') await drawLoo(); }
    const P = plots[what]; if (!P) { toast(t('That plot is not available.')); return; }
    const name = `pooled-${what === 'loo' ? 'leave-one-out' : what}`;
    if (fmtx === 'svg') return saveFile(`${name}.svg`, P.svg, 'image/svg+xml');
    if (fmtx === 'pdf') {
      const call = what === 'loo' ? `${looCode(cfg())}\n${looForestCode(cfg())}` : P.call;
      const r = await plotPDF(call, P.size.w, P.size.h);
      if (!r.ok) { toast(t('R could not write the PDF: {error}', { error: r.error })); return; }
      return saveFile(`${name}.pdf`, new Blob([r.bytes], { type: 'application/pdf' }), 'application/pdf');
    }
    const dpi = st.plot.export_dpi || 300;
    const canvas = await svgToCanvas(P.svg, P.size.w * dpi, P.size.h * dpi);
    if (fmtx === 'png') { const blob = await new Promise(r => canvas.toBlob(r, 'image/png')); return saveFile(`${name}.png`, blob, 'image/png'); }
    if (fmtx === 'tiff') return saveFile(`${name}.tiff`, new Blob([canvasToTIFF(canvas, dpi)], { type: 'image/tiff' }), 'image/tiff');
  } finally { btn.disabled = false; }
});
function resultsCSV() {
  const f = lastFit, q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
  const lines = [['study', 'estimate', 'lower', 'upper', 'weight_common_pct', 'weight_random_pct'].join(',')];
  f.studies.studlab.forEach((s, i) => lines.push([q(s), f.studies.est[i], f.studies.lower[i], f.studies.upper[i], f.studies.w_common?.[i] ?? '', f.studies.w_random?.[i] ?? ''].join(',')));
  if (f.common) lines.push(['Common effect', f.pooled_common.est, f.pooled_common.lower, f.pooled_common.upper, 100, ''].join(','));
  if (f.random) lines.push(['Random effects', f.pooled_random.est, f.pooled_random.lower, f.pooled_random.upper, '', 100].join(','));
  lines.push('', 'statistic,value');
  const h = f.het;
  [['effect_measure', f.sm], ['k', f.k], ['tau2_method', f.method_tau], ['random_ci', f.method_random_ci], ['p_common', f.pooled_common.p], ['p_random', f.pooled_random.p], ['prediction_lower', f.predict.lower], ['prediction_upper', f.predict.upper], ['Q', h.Q], ['df_Q', h.df_Q], ['p_Q', h.p_Q], ['tau2', h.tau2], ['tau', h.tau], ['I2', h.I2], ['I2_lower', h.I2_lower], ['I2_upper', h.I2_upper], ['H', h.H]]
    .forEach(([k, v]) => lines.push(`${k},${v ?? ''}`));
  return lines.join('\n') + '\n';
}

// ---------------------------------------------------------------- engine status
const PHASE_TEXT = { idle: 'R not started', loading: 'Starting R', ready: 'R ready', error: 'R failed' };
// The engine reports in English; these are the forms it uses.
function engineDetail(d = '') {
  let m;
  if ((m = /^Package (\d+) of about (\d+): (\S+)$/.exec(d))) return t('Package {n} of about {total}: {pkg}', { n: m[1], total: m[2], pkg: m[3] });
  if ((m = /^meta (\S+) in (.+), ready in (\d+) s$/.exec(d))) return t('meta {v} in {R}, ready in {s} s', { v: m[1], R: m[2], s: m[3] });
  return t(d);
}
function showEngine(s) {
  const pill = $('eng-pill');
  pill.dataset.phase = s.phase;
  $('eng-pill-text').textContent = s.phase === 'loading' ? `${t(s.label)}…` : t(PHASE_TEXT[s.phase]);
  pill.title = s.detail ? engineDetail(s.detail) : t(PHASE_TEXT[s.phase]);
  const boot = $('boot');
  boot.hidden = s.phase === 'ready' || s.phase === 'idle';
  if (s.phase === 'loading' || s.phase === 'error') {
    $('boot-detail').textContent = s.phase === 'error' ? t('R could not start: {error}. Check your connection and reload the page.', { error: s.detail }) : engineDetail(s.detail);
    boot.querySelectorAll('[data-s]').forEach(li => { const n = +li.dataset.s; li.classList.toggle('done', n < s.step); li.classList.toggle('on', n === s.step); });
    const m = /Package (\d+) of about (\d+)/.exec(s.detail || '');
    const pct = s.step === 1 ? 12 : s.step === 2 ? 15 + (m ? Math.min(1, +m[1] / +m[2]) * 70 : 0) : 92;
    boot.querySelector('.boot-bar i').style.width = `${pct}%`;
    $('boot-bar').setAttribute('aria-valuenow', Math.round(pct));
  }
  if (s.phase === 'ready') {
    const v = engineVersions();
    $('about-versions').textContent = t('Running meta {v} in {R} (webR).', { v: v.meta, R: v.R });
    renderCode();
  }
}
onEngine(showEngine);
onLang.push(() => showEngine(engineState()));
$('eng-pill').addEventListener('click', () => { location.hash = 'analyze'; });

// ---------------------------------------------------------------- languages
// Site language: everything around the plots. Plot language: the words R draws (Labels card).
{
  const wrap = $('lang'), btn = $('b-lang'), code = $('lang-code');
  const items = [...wrap.querySelectorAll('.ln')];
  const show = () => {
    const l = getLang();
    code.textContent = l.toUpperCase();
    let names = null;
    try { names = new Intl.DisplayNames([l], { type: 'language' }); } catch { /* older browser: native names only */ }
    for (const it of items) {
      const k = it.dataset.lang;
      it.setAttribute('aria-checked', String(k === l));
      const sub = names ? names.of(k) : '';
      // Each language in its own script, with its name in the current language underneath.
      it.querySelector('.ln-sub').textContent = sub && sub.toLowerCase() !== LANGS[k].toLowerCase() ? sub[0].toLocaleUpperCase(l) + sub.slice(1) : '';
    }
  };
  show();
  const isOpen = () => wrap.classList.contains('open');
  const focusItem = i => items[(i + items.length) % items.length].focus();
  const open = at => {
    wrap.classList.add('open'); btn.setAttribute('aria-expanded', 'true');
    const cur = items.findIndex(x => x.dataset.lang === getLang());
    requestAnimationFrame(() => focusItem(at ?? cur));
  };
  const close = refocus => {
    if (!isOpen()) return;
    wrap.classList.remove('open'); btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus();
  };
  btn.addEventListener('click', () => (isOpen() ? close(true) : open()));
  btn.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); open(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); open(items.length - 1); }
  });
  wrap.addEventListener('keydown', e => {
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    const keys = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 };
    if (e.key in keys) { e.preventDefault(); focusItem(keys[e.key]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') close(false);
  });
  document.addEventListener('pointerdown', e => { if (!wrap.contains(e.target)) close(false); });
  addEventListener('hashchange', () => close(false));
  items.forEach(it => it.addEventListener('click', () => {
    close(true);
    if (it.dataset.lang !== getLang()) setLang(it.dataset.lang);
  }));

  async function setLang(l) {
    restoreStatic();
    await loadLang(l);
    rememberLang(l);
    if (l === 'ar' && !document.getElementById('ar-fonts')) {
      const k = document.createElement('link');
      k.rel = 'stylesheet'; k.id = 'ar-fonts';
      k.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Noto+Naskh+Arabic:wght@400;500;600&display=swap';
      document.head.append(k);
    }
    translateStatic();
    show();
    // Redraw everything built in code.
    drawHero(); renderKinds(); renderScnTabs(); renderGrid(); renderModel(); renderCustom(); renderCode(); renderExport();
    if (lastFit) renderSummary(); else renderEmpty();
    $('egger').innerHTML = ''; $('loo-read').textContent = ''; $('loo-table').innerHTML = '';
    markDirty(); renderVisiblePlot();
    applyLayout();
    const v = location.hash.slice(1);
    document.title = viewTitle(VIEWS.includes(v) ? v : 'home');
    onLang.forEach(fn => fn());
    toast(t('Language: {name}', { name: LANGS[l] }));
  }
  $('s-plotlang').addEventListener('change', e => {
    st.plot.plot_lang = e.target.value;
    updateSums(); replot();
  });
}

// ---------------------------------------------------------------- boot
drawHero();
renderKinds();
$('home-code').innerHTML = highlightR(fullScript('binary', exampleRows('binary').map(r => ({ ...r })), (() => { const m = defaultsFor('binary'); Object.assign(m.labels, SCENARIOS.binary.example.labels); return { ...m, plot: { ...PLOT_DEFAULTS } }; })()).split('\n').slice(4, 40).join('\n'));
renderScnTabs(); renderGrid(); renderModel(); renderCustom(); renderEmpty(); renderCode(); renderExport();
syncCustomToggles();
selectTab(st.tab && TABS.includes(st.tab) ? st.tab : 'summary');
route();
document.documentElement.classList.remove('i18n-wait');
addEventListener('claude:export', e => {
  const S = SCENARIOS[st.scn];
  e.detail?.setRows?.('#grid', rows().map(r => Object.fromEntries(S.cols.map(c => [c.label, String(r[c.key] ?? '')]))));
});
}
