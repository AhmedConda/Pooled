import { defaultsFor, SCENARIOS, netColour, ONE_GROUP, PER, scaled, perOf, RATES, CORS, RATIO, TAU, NET_TAU, THEMES, PLOT_DEFAULTS, PLOT_LANGS, LOO_FROM_FOREST, CUM_FROM_FOREST, moreLook, fillMore, plotDiff, pageOf, AUTO, AUTO_DRIVER, withAuto, relayout, startOf, applyTheme, dataOf, dataChoices, axisOf, dataFrameCode, modelCode, forestCode, funnelCode, looCode, looForestCode, fullScript, biasMethod, looHasP, colsOf, EXTRA_EXAMPLE, TSA_DEFAULTS, netCode, netgraphCode, netForestCode, netsplitForestCode, netTreatments, netRef } from './scenarios.js';
import { LANGS, t, getLang, isRTL, loadLang, chosenLang, rememberLang, translateStatic, restoreStatic } from './i18n.js';
import { previewFit } from './preview.js';
import { startEngine, onEngine, engineState, engineVersions, fitModel, results as runR, forestSVG, plotSVG, panelSVG, plotPDF, ensurePackages } from './engine.js';
import { initFigure } from './figure-page.js';
import { valid as validFigure, empty as emptyFigure, AXIS as FIG_AXIS } from './figure.js';
import { initMore } from './more.js';
import { biasText, netText, netgraphText, leagueText, splitText, looText } from './article.js';
import { initTour } from './tour.js';
import { TOURS, TABLES, tourFor, toolTours, toursByPage } from './tours.js';
import { initPractice } from './practice.js';
import { initViewer } from './viewer.js';
import { initLearn, TRY } from './learn.js';
import { svgToCanvas, canvasToTIFF, pageColour } from './raster.js';
import { parseTable, isHeader, namedGroups, plainNumber, unclearComma, sameNames, linkedGroups } from './table.js';
import { initAccount, saveToAccount, renderLibrary, renderProfile, renderFeedback, dataGate, accountsOn, accountKit, storedUser } from './account.js';
import * as Own from './owner.js';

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
const SM_NAME = { OR: 'Odds ratio', RR: 'Risk ratio', RD: 'Risk difference', MD: 'Mean difference', SMD: 'Standardised mean difference', HR: 'Hazard ratio', PLOGIT: 'Proportion', PFT: 'Proportion', PAS: 'Proportion', PLN: 'Proportion', PRAW: 'Proportion', MRAW: 'Mean', MLN: 'Mean', ZCOR: 'Correlation', COR: 'Correlation', IRLN: 'Rate', IRS: 'Rate', IR: 'Rate', IRR: 'Incidence rate ratio', IRD: 'Incidence rate difference' };
const SM_ABBR = { OR: 'OR', RR: 'RR', RD: 'RD', MD: 'MD', SMD: 'SMD', HR: 'HR', PLOGIT: '', PFT: '', PAS: '', PLN: '', PRAW: '', MRAW: '', MLN: '', ZCOR: 'r', COR: 'r', IRLN: '', IRS: '', IR: '', IRR: 'IRR', IRD: 'IRD' };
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
// The time a rate is for, such as "per 1,000 catheter days", from the model that was fitted. Empty for the other measures.
const tauScale = f => (f.log_scale || f.sm === 'IRLN' ? 'log' : f.sm === 'IRS' ? 'root' : ['IR', 'IRD'].includes(f.sm) ? 'per' : '');   // what τ is measured on
const perVars = (m, sm = m.sm) => ({ n: getLang() === 'en' ? perOf({ ...m, sm }).toLocaleString('en') : String(perOf({ ...m, sm })), unit: (m.labels?.unit || '').trim() || t('person-years') });
const perWords = (m, sm = m.sm) => (scaled(sm) ? ' ' + t('per {n} {unit}', perVars(m, sm)) : '');

// ---------------------------------------------------------------- state
const SKEYS = Object.keys(SCENARIOS);
function exampleRows(scn) {
  const S = SCENARIOS[scn];
  return S.example.rows.map(r => Object.fromEntries(S.cols.map((c, i) => [c.key, r[i] ?? ''])));
}
// A new table starts blank; the example is one click away (Example, or Try an example on the home page).
const BLANK_ROWS = 5;
function blankRows(scn, m) { return Array.from({ length: BLANK_ROWS }, () => Object.fromEntries(colsOf(scn, m || {}).map(c => [c.key, '']))); }
// Is the table still exactly the example? Extra columns and labels may differ.
function isExample(k = st.scn, s = st) {
  const cols = SCENARIOS[k].cols, text = L => JSON.stringify(L.map(r => cols.map(c => String(r[c.key] ?? ''))));
  return text(s.data[k].filter(r => !isBlank([r], cols))) === text(exampleRows(k));
}
// Under the example table: what it is and the paper it comes from. Gone once the table is yours.
function drawSource() {
  const el = $('example-src'), X = SCENARIOS[st.scn].example; el.hidden = !isExample();
  if (!el.hidden) el.innerHTML = `${esc(t('Example: {title}.', { title: t(X.title) }))} ${esc(t('Published data from'))} <a href="${esc(X.source[1])}" target="_blank" rel="noopener"><bdi>${esc(X.source[0])}</bdi></a>`;
}
// Put the example into a type's table: its rows, labels, network settings, and any extra columns switched on.
function applyExample(k) {
  const X = SCENARIOS[k].example, m = st.model[k];
  st.data[k] = exampleRows(k);
  Object.assign(m.labels, X.labels);
  if (X.ref) { m.ref = X.ref; m.small = X.small; }
  if (X.per) m.per = X.per;
  const ex = EXTRA_EXAMPLE[k];
  if (ex) for (const [on, col, lab, name] of [['use_sub', 'subgroup', 'sub', 'sub'], ['use_cov', 'cov', 'cov', 'covName']]) if (m[on]) { st.data[k].forEach((r, i) => { r[col] = ex[col][i] ?? ''; }); m.labels[lab] = ex[name]; }
}
const isBlank = (R, cols) => R.every(r => cols.every(c => String(r[c.key] ?? '').trim() === ''));
// Take a type back to a clean start: no extra columns, and no labels or reference treatment left from the example.
function cleanStart(k, m) {
  const X = SCENARIOS[k].example;
  m.use_sub = false; m.use_cov = false; m.labels.sub = ''; m.labels.cov = '';
  for (const [key, v] of Object.entries(X.labels || {})) if (m.labels[key] === v) m.labels[key] = '';
  if (X.ref && m.ref === X.ref) { const d = defaultsFor(k); m.ref = d.ref; m.small = d.small; }
}
// The columns of the current table, including any extra ones switched on.
const COLS = () => colsOf(st.scn, cur());
const isNet = (scn = st.scn) => Boolean(SCENARIOS[scn]?.network);
function freshState() {
  const st = { v: 1, scn: 'binary', auto: true, tab: 'summary', plot: { ...PLOT_DEFAULTS }, data: {}, model: {}, customOpen: true, looCustomOpen: true, moreCustomOpen: true, layout: 'stack', inW: 440, pv: 3, figure: emptyFigure() };
  for (const k of SKEYS) {
    st.model[k] = defaultsFor(k);
    st.data[k] = blankRows(k, st.model[k]);
  }
  return st;
}
// Plot settings from outside (an opened file, a theme file, this browser's storage) are checked here:
// known keys only, the same type as the default, colours as #rrggbb, sane lengths. Anything else is dropped,
// so a crafted file can neither break the page's HTML nor slip text into R where a number belongs.
const HEX = /^#[0-9a-fA-F]{6}$/;
const RAW = ['extra', 'loo_extra', 'cum_extra'];   // settings that are R code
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
    if (RAW.includes(k) && !keepRaw) continue;
    if (k === 'plot_lang' && !PLOT_LANGS.some(([l]) => l === v)) continue;
    out[k] = v;
  }
  return out;
}
// raw: an Analyze page as persist() saved it. null when there is none.
function loadSaved(raw) {
  try {
    if (raw && raw.v === 1) {
      const base = freshState();
      for (const k of SKEYS) {
        if (Array.isArray(raw.data?.[k])) base.data[k] = raw.data[k];
        if (raw.model?.[k]) base.model[k] = { ...base.model[k], ...raw.model[k], labels: { ...base.model[k].labels, ...(raw.model[k].labels || {}) } };
        // An empty table opens clean, without columns or labels left over from an earlier example.
        if (isBlank(base.data[k], colsOf(k, base.model[k]))) { cleanStart(k, base.model[k]); base.data[k] = blankRows(k, base.model[k]); }
      }
      const given = cleanPlot(raw.plot, { keepRaw: true }); base.plot = fillMore({ ...PLOT_DEFAULTS, ...given }, given);
      // Before v1.2 the colour pickers showed #808080 while meta drew its default grey (#bebebe).
      for (const k of ['col_square', 'col_square_lines', 'col_diamond']) if (base.plot[k] === '#808080') base.plot[k] = PLOT_DEFAULTS[k];
      // Before the ggplot2 plots had the full table, they drew p values with 3 decimals and a wider plot by themselves.
      if (raw.pv === 2 && base.plot.layout === 'ggplot') { if (base.plot.digits_pval === 3) base.plot.digits_pval = PLOT_DEFAULTS.digits_pval; if (base.plot.plotwidth === 10.5) base.plot.plotwidth = AUTO.plotwidth(base.plot); }
      if (!(raw.pv >= 2)) {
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
      base.figure = validFigure(raw.figure, p => {
        const A = readAnalysis({ pooled_analysis: 1, type: p.scn, studies: p.rows, model: p.model });
        return { title: p.title.slice(0, 200), scn: p.scn, rows: A.studies, model: A.model, axis: Object.fromEntries(Object.entries(cleanPlot(p.axis)).filter(([k]) => FIG_AXIS.includes(k))) };
      });
      base.auto = raw.auto !== false; base.customOpen = raw.customOpen !== false; base.looCustomOpen = raw.looCustomOpen !== false; base.moreCustomOpen = raw.moreCustomOpen !== false;
      if (raw.layout === 'side' || raw.layout === 'stack') base.layout = raw.layout;
      if (Number.isFinite(raw.inW)) base.inW = raw.inW;
      if (raw.cloud && typeof raw.cloud === 'object') for (const k of SKEYS) { const l = raw.cloud[k]; if (l && typeof l.id === 'string' && typeof l.title === 'string' && typeof l.user === 'string') (base.cloud ||= {})[k] = l; }
      return base;
    }
  } catch { /* storage unavailable */ }
  return null;
}
// The account whose work the page holds, '' when signed out. The Analyze page, My Data, the figures and the comparison are each account's own (owner.js).
let owner = '';
if (accountsOn()) { try { Own.settleAnalyze(); } catch { /* storage unavailable */ } owner = storedUser()?.id || ''; }
let st = loadSaved(window.claude?.hot?.data?.pooled || Own.analyzeStore(owner).read()) || freshState();
// While a guided tour shows its example, your own table is kept here, and it is what gets saved: a reload in the middle of
// a tour must bring back your data, not the example.
let tourSaved = null;
const toKeep = () => { if (!tourSaved) return st; const { k, data, model, pick, ...own } = tourSaved; return { ...st, ...own, data: { ...st.data, [k]: data }, model: { ...st.model, [k]: model } }; };
const saveNow = () => { try { Own.analyzeStore(owner).write(toKeep()); return true; } catch { return false; } }, persist = debounce(saveNow, 400);
try { window.claude?.hot?.snapshot?.(() => ({ pooled: toKeep() })); } catch { /* not in claude.ai */ }

const cur = () => st.model[st.scn];
const cfg = () => ({ ...cur(), plot: st.plot, scn: st.scn });
const rows = () => st.data[st.scn];

// ---------------------------------------------------------------- router
const VIEWS = ['home', 'analyze', 'convert', 'data', 'graph', 'compare', 'learn', 'about', 'library', 'profile', 'feedback', 'privacy'];
const viewTitle = v => v === 'home' ? t('Pooled: meta-analysis in your browser') : `${t({ data: 'My Data', graph: 'Graph Reader', compare: 'Extraction Comparison', library: 'My analyses', profile: 'Profile', privacy: 'Privacy' }[v] || v[0].toUpperCase() + v.slice(1))} · Pooled`;
// A Learn note has its own address, #learn/funnel, and its own title.
const noteAt = () => { const [h, id] = location.hash.slice(1).split('/'); return h === 'learn' && id ? document.querySelector(`.doc article[id="${CSS.escape(id)}"]`) : null; };
function pageTitle() {
  const v = location.hash.slice(1).split('/')[0], h2 = noteAt()?.querySelector('h2');
  return h2 ? `${h2.textContent} · Pooled` : viewTitle(VIEWS.includes(v) ? v : 'home');
}
// Old addresses, in people's bookmarks: tools that used to be tabs of Convert, and the PDF Reader, whose table is now a page of its own.
const MOVED = [['#convert/graph', '#graph'], ['#convert/table', '#data'], ['#convert/studies', '#data'], ['#pdf', '#data'], ['#convert/compare', '#compare']];
// Back and Forward open a page where you left it. Each step in the browser's history has a number, and how far down you were is kept for each.
// A step without a number is a new one: it opens at the top, or at its note.
const places = new Map(); let left;
const numberStep = () => { if (!history.state?.at) history.replaceState({ ...history.state, at: Date.now() + Math.random() }, ''); };
addEventListener('scroll', () => { if (history.state?.at) places.set(history.state.at, scrollY); }, { passive: true });
addEventListener('popstate', e => { left = places.get(e.state?.at); });   // before the pages change, which can scroll
function route(e) {
  for (const [was, now] of MOVED) if (location.hash === was || location.hash.startsWith(`${was}/`)) history.replaceState(history.state, '', now + location.hash.slice(was.length));
  const stay = !document.querySelector('[data-view=learn]').hidden;   // moving between notes glides; arriving jumps
  const [h, part, key] = location.hash.slice(1).split('/');
  const view = VIEWS.includes(h) ? h : 'home';
  if (e && document.querySelector(`.view[data-view=${view}]`).hidden) document.documentElement.classList.add('moved');   // from now on a page fades in (site.css); the first one does not
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== view; });
  document.querySelectorAll('[data-nav]').forEach(a => { if (a.dataset.nav === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  showNavLink(); paintToolTours();
  document.title = pageTitle();
  if (view === 'library') renderLibrary();
  if (view === 'profile') renderProfile();
  if (view === 'feedback') renderFeedback();
  if (view === 'convert') showConvert(key);
  if (view === 'data') showData();
  if (view === 'graph') showGraph(part);
  if (view === 'compare') showCompare();
  if (view === 'analyze' && SCENARIOS[part]) { history.replaceState(history.state, '', '#analyze'); openType(part, key === 'example'); }   // #analyze/netbin/example, from the pages in tools/guides
  if (view === 'analyze') { startEngine().catch(() => {}); if (!lastFit) schedule(0); requestAnimationFrame(showActiveTab); }
  const y = left; left = undefined; numberStep();
  if (y !== undefined) { scrollTo(0, y); requestAnimationFrame(() => scrollTo(0, y)); return; }   // twice: a page can draw itself again just after it opens
  const note = noteAt();
  if (note) { showNote(note, stay && view === 'learn'); return; }
  if (view !== 'home' || window.scrollY > 0) window.scrollTo({ top: 0 });
}
// On a narrow screen the menu is a line of its own that can scroll sideways: keep the open page's link in sight.
function showNavLink() {
  const a = document.querySelector('.mast nav [aria-current]'); if (!a) return;
  const nav = a.parentElement, n = nav.getBoundingClientRect(), r = a.getBoundingClientRect();
  if (r.left < n.left) nav.scrollBy({ left: r.left - n.left - 12 }); else if (r.right > n.right) nav.scrollBy({ left: r.right - n.right + 12 });
}
// Go to a note. When you arrive from outside, fonts that load late move the text, so it lines up once more unless you have scrolled.
function showNote(note, glide) {
  note.scrollIntoView({ behavior: glide && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  if (glide) return;
  const at = scrollY;
  document.fonts?.ready.then(() => { if (Math.abs(scrollY - at) < 2 && noteAt() === note) note.scrollIntoView(); });
}
addEventListener('hashchange', route);
const signedOut = () => accountsOn() && !owner;
// Someone signed in or out. The table and the comparison start again for the new person, in new elements: what the old ones still have to
// save goes to the person it belongs to.
function switchOwner() {
  const was = owner, now = accountKit.user()?.id || ''; if (was === now) return;
  if (tour.active) tour.close();   // it holds the table of the person who started it
  saveNow(); owner = now; if (!was) Own.bring(owner);
  st = loadSaved(Own.analyzeStore(owner).read()) || freshState(); showState();
  extractor = comparer = null; for (const id of ['extract', 'cp-host']) $(id).replaceWith($(id).cloneNode(false));
  restartConvert(); if (was) grapher?.then(x => x?.clear()); project?.then(x => x?.switched());
  const open = v => !document.querySelector(`[data-view=${v}]`).hidden;
  if (open('data')) showData(); if (open('compare')) showCompare(); if (open('graph') && !was) showGraph();
}
// Saved projects (project-page.js): the extraction table and its figures in the account. Loaded with the table.
let project = null;
const saved = fn => { if (!accountsOn()) return Promise.resolve(); project ??= Promise.all([import('./project-page.js'), import('./graph-store.js')]).then(([m, s]) => m.initProjects({
  bar: $('project'), list: $('lib-projects'), t, toast, go: to => { location.hash = to; scrollTo({ top: 0 }); }, table: extraction, figures: s.figureStore(undefined, () => owner), graph: async () => (await grapher) || null, account: accountKit,
  links: { read: () => JSON.parse(localStorage.getItem('pooled.projects')), write: l => localStorage.setItem('pooled.projects', JSON.stringify(l)) },
})).catch(() => { project = null; }); return project.then(x => x && fn(x)); };
// The tools on Convert, My Data and Graph Reader. Each part loads the first time it is opened.
let tryCard = null;   // a calculator opened from a note's Try it button, which fills in its example
let converter = null, extractor = null, grapher = null, comparer = null;
// null when signed out: the table belongs to an account.
const extraction = () => { if (signedOut()) return Promise.resolve(null); const host = $('extract'), store = Own.tableStore(owner); return extractor ??= import('./extract-page.js').then(m => m.initExtract({
  host, store, t, note: noteLink, toast, go: to => { location.hash = to; }, save: saveFile, analyze: fromExtraction, project: accountsOn() ? { changed: () => project?.then(x => x?.changed()), leaving: k => saved(x => x.leaving(k)) } : null,
  auto: { read: () => localStorage.getItem('pooled.convert-auto') === 'on', write: on => localStorage.setItem('pooled.convert-auto', on ? 'on' : 'off') },
})).catch(() => { extractor = null; $('extract').innerHTML = `<p class="ph">${esc(t('This page could not load. Check your connection and reload.'))}</p>`; }); };
// The Graph Reader page (graph-page.js). key: a saved figure to open. Its numbers go to the extraction table, wherever that is (TABLE_AT).
const TABLE_AT = 'data';
function showGraph(key) {
  const signIn = () => accountKit.needUser(t('Sign in or create a free account to add this to My Data. The figure stays open here.'), () => {});   // then Add is pressed again, and says first which numbers it would replace
  const table = async fn => { const x = await extraction(); if (!x) throw new Error('no table'); return fn(x); };
  grapher ??= Promise.all([import('./graph-page.js'), import('./graph-store.js'), import('./own-page.js')]).then(([m, s, o]) => m.initGraph({
    host: $('gr-host'), t, note: noteLink, toast, copy: copyText, openTable: () => { location.hash = TABLE_AT; }, save: saveFile, store: s.figureStore(undefined, () => owner), own: () => o.ownStore(owner), table: { read: () => table(x => x.read()), take: async r => (signedOut() ? signIn() : table(x => x.take(r))) }, words: (...a) => import('./at-risk.js').then(x => x.readWords(...a)),
  })).catch(() => { grapher = null; $('gr-host').innerHTML = `<p class="ph">${esc(t('This page could not load. Check your connection and reload.'))}</p>`; });
  grapher.then(x => x?.show(key));
}
// The My Data page: the extraction table.
function showData() {
  const out = signedOut(), gate = $('data-gate'); gate.hidden = !out; $('data-in').hidden = out; gate.innerHTML = out ? dataGate(Own.hasUnowned()) : ''; if (out) return;
  offerUnowned(); extraction().then(x => { x?.show(); if (x) saved(y => { y.renderList(); return y.show(); }); });
}
// A table from before accounts had their own: whoever signs in says whether it is theirs.
function offerUnowned() {
  const box = $('data-old'), p = owner && Own.unowned(owner), n = p?.studies?.length || 0; box.hidden = !p;
  box.innerHTML = p ? `<p>${esc(t(n === 1 ? 'Is this yours? A table with 1 study was made in this browser before each account had its own My Data.' : 'Is this yours? A table with {n} studies was made in this browser before each account had its own My Data.', { n }))}</p><div class="tools"><button class="btn sm primary" type="button" data-old="yes">${esc(t('Yes, add it to my account'))}</button><button class="btn sm quiet" type="button" data-old="no">${esc(t('Not mine'))}</button></div>` : '';
}
$('data-old').addEventListener('click', async e => {
  const a = e.target.closest('[data-old]')?.dataset.old; if (!a) return;
  if (a === 'no') Own.refuse(owner);
  else if (await Own.claim(owner)) { extractor = comparer = null; $('extract').replaceWith($('extract').cloneNode(false)); $('cp-host').replaceWith($('cp-host').cloneNode(false)); }
  else if (Own.unowned(owner)) { toast(t('Your My Data already has a table. Download it or save it to your account and clear it, then add this one.')); return; }
  showData();
});
// The analyses saved to the account, and the table of one as a sheet, without opening it.
async function savedAnalyses() {
  if (!accountsOn() || !accountKit.user()) return null;
  const rows = async f => { const { data, error } = await f((await accountKit.client()).from('analyses')); if (error) throw error; return data; };
  return {
    list: () => rows(q => q.select('id,title,type,k,updated_at').order('updated_at', { ascending: false })),
    sheet: async id => { const A = readAnalysis((await rows(q => q.select('doc').eq('id', id).single())).doc); return (await import('./sheets.js')).dataSheet(colsOf(A.type, A.model), A.studies, t); },
  };
}
// The Extraction Comparison page (compare-page.js). The agreed table can take the place of the extraction table.
function showCompare() {
  const host = $('cp-host'), store = Own.compareStore(owner);
  comparer ??= import('./compare-page.js').then(m => m.initCompare({
    host, store, t, toast, at: TABLE_AT, go: to => { location.hash = to; }, save: saveFile, table: async () => { const x = await extraction(); if (!x && !signedOut()) throw new Error('no table'); return x; }, projects: async () => (await saved(x => x.mine())) || null, analyses: savedAnalyses,
    // Graph Reader in a window of this page. The one on its own page puts its figure away first, so that the same figure is never open twice.
    graph: async (el, watch, say) => {
      const [g, s, o] = await Promise.all([import('./graph-page.js'), import('./graph-store.js'), import('./own-page.js')]), rest = async () => { await (await grapher)?.close(); $('gr-host').innerHTML = ''; }, x = g.initGraph({ host: el, t, note: noteLink, toast: say, copy: copyText, save: saveFile, openTable: () => {}, store: watch(s.figureStore(undefined, () => owner)), own: () => o.ownStore(owner), table: { read: async () => null, take: async () => false } });
      return { ...x, add: async f => { await rest(); return x.add(f); }, show: async () => { await rest(); return x.show(); } };
    },
    account: accountsOn() ? { when: accountKit.when, signIn: i => accountKit.needUser(t(i === undefined ? 'Sign in or create a free account to open this table in My Data.' : 'Sign in to choose from the tables saved to your account.'), () => { if (i !== undefined) comparer?.then(x => x?.choose(i)); }) } : null,
  })).catch(() => { comparer = null; $('cp-host').innerHTML = `<p class="ph">${esc(t('This page could not load. Check your connection and reload.'))}</p>`; });
  comparer.then(x => x?.show());
}
let typed = null;   // convert-page.js: are there numbers in what was kept?
function showConvert(key) {
  const host = $('convert'), store = Own.convertStore(owner);
  converter ??= import('./convert-page.js').then(m => { typed = m.typed; return m.initConvert({
    host, store, t, copy: copyText, save: saveFile, note: noteLink, runR: code => ensurePackages(['estmeansd']).then(() => runR(code)),
  }); }).catch(() => { converter = null; $('convert').innerHTML = `<p class="ph">${esc(t('This page could not load. Check your connection and reload.'))}</p>`; });
  if (key) { const eg = tryCard === key; tryCard = null; converter.then(c => c?.open(key, eg)); }   // #convert/calc/hr opens that calculator
  offerNumbers(); if (!typed) converter.then(offerNumbers);
}
// The calculators start again with what this person typed, in a new element.
function restartConvert() {
  converter = null; $('convert').replaceWith($('convert').cloneNode(false)); $('cv-old').hidden = true;
  if (!document.querySelector('[data-view=convert]').hidden) showConvert(location.hash.split('/')[2]);
}
// Numbers typed signed out: whoever signs in says whether they are theirs, as on Analyze (offerWork).
function offerNumbers() {
  const s = owner && typed ? Own.convertStore('').read() : null, on = !!s && typed(s) && !Own.left(`${owner}/convert`, JSON.stringify([s.v, s.rows])); $('cv-old').hidden = !on;
  $('cv-old').innerHTML = on ? askWhose(t('Is this yours? There are numbers in the calculators in this browser that were typed without signing in.'), typed(Own.convertStore(owner).read())) : ''; return s;
}
$('cv-old').addEventListener('click', e => {
  const a = e.target.closest('[data-old]')?.dataset.old, said = $('cv-old').textContent, s = a && offerNumbers(); if (!s) return;
  if (a === 'no') { Own.leave(`${owner}/convert`, JSON.stringify([s.v, s.rows])); offerNumbers(); return; }
  if ($('cv-old').textContent !== said) return;   // something was typed since: now it says what would be replaced
  const id = owner, mine = Own.convertStore(owner), before = mine.read(), back = Own.takeConvert();
  try { mine.write(s); } catch { back(); return; }
  restartConvert(); toast(t('Added to your calculators'), { label: t('Undo'), fn: () => { if (owner === id) { mine.write(before || {}); back(); restartConvert(); } } });
});
onLang.push(offerNumbers);
// Once the open page is ready, fetch the code of the other pages, so that going to one does not wait for the network.
const fetchPages = () => { if (!navigator.connection?.saveData) for (const f of ['convert-page', 'extract-page', 'graph-page', 'compare-page', ...(accountsOn() ? ['project-page'] : [])]) import(`./${f}.js`).catch(() => {}); };
const whenIdle = () => (window.requestIdleCallback || setTimeout)(fetchPages);
if (document.readyState === 'complete') whenIdle(); else addEventListener('load', whenIdle, { once: true });
// The site in two tabs: each takes over what the other saved, or its next save would undo it. Coming back to a tab checks again,
// because a sleeping tab can miss the message.
const otherTab = () => extractor?.then(x => x?.sync());
addEventListener('storage', e => { if (Own.isTable(e.key)) otherTab(); if (e.key === 'pooled.projects') project?.then(x => x?.relink()); });
for (const e of ['focus', 'pageshow']) addEventListener(e, otherTab); document.addEventListener('visibilitychange', () => { if (!document.hidden) otherTab(); });
onLang.push(() => { converter?.then(c => c?.redraw()); extractor?.then(x => x?.redraw()); grapher?.then(x => x?.redraw()); comparer?.then(x => x?.redraw()); project?.then(x => x?.redraw()); });
document.addEventListener('click', e => {
  const ex = e.target.closest('[data-example]');
  if (ex) { setScenario(ex.dataset.example); if (ex.dataset.intent === 'example') { loadExample(); showPlot(); } }
  const to = e.target.closest('[data-to]');
  if (to && !(e.ctrlKey || e.metaKey || e.shiftKey)) {   // the address changes; route() goes there
    e.preventDefault();
    const id = to.dataset.to;
    if (id === 'learn-toc') { if (location.hash !== '#learn') { history.pushState(null, '', '#learn'); numberStep(); document.title = pageTitle(); } showNote($(id), true); }
    else if (location.hash === `#learn/${id}`) showNote($(id), true);
    else location.hash = `learn/${id}`;
  }
  const tr = e.target.closest('[data-try]');
  if (tr) { e.preventDefault(); tryNote(tr.dataset.try); }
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
// The binary example (WHO REACT Working Group, JAMA 2020), as meta pools it: estimate, 95% CI and random-effects weight.
const HERO = {
  studies: [
    ['DEXA-COVID 19', 1.7143, 0.3057, 9.6129, 0.92],
    ['CoDEX', 0.9079, 0.7323, 1.1256, 33.36],
    ['RECOVERY', 0.7076, 0.5845, 0.8567, 37.76],
    ['CAPE COVID', 0.5353, 0.2763, 1.0372, 5.83],
    ['COVID STEROID', 2.8000, 0.6735, 11.6414, 1.34],
    ['REMAP-CAP', 0.7856, 0.5012, 1.2311, 11.59],
    ['Steroids-SARI', 0.9583, 0.5733, 1.6019, 9.20],
  ],
  pooled: [0.8086, 0.6847, 0.9549], pi: [0.5891, 1.1099],
};
function drawHero() {
  const svg = $('hero-plot');
  const c = matchMedia('(max-width: 600px)').matches;   // compact layout for phones
  const W = c ? 360 : 760, H = c ? 408 : 460;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const x0 = c ? 110 : 236, x1 = c ? 290 : 500, numX = c ? 356 : 672;
  const lo = Math.log10(0.25), hi = Math.log10(4), big = HERO.studies[2][1];   // the callout points at RECOVERY, the largest study
  const X = v => x0 + (Math.log10(Math.min(Math.max(v, 0.25), 4)) - lo) / (hi - lo) * (x1 - x0);
  const ry = i => 116 + i * 26;
  const words = x => (isRTL() ? `\u2067${x}\u2069` : x);   // Arabic is isolated, as the plot itself is left to right
  const f2 = v => v.toFixed(2);
  const ciTxt = (e, l, u) => c ? f2(e) : `${f2(e)} [${f2(l)}; ${f2(u)}]`;
  let s = '';
  s += `<text class="head" x="8" y="84">${t('Study')}</text>${c ? '' : `<text class="head" x="${X(big) + 12}" y="84">${t('Risk ratio (95% CI)')}</text>`}<text class="head" x="${numX}" y="84" text-anchor="end">${c ? 'RR' : 'RR [95% CI]'}</text>`;
  if (!c) s += `<text class="head" x="752" y="84" text-anchor="end">${t('Weight')}</text>`;
  s += `<line x1="0" x2="${W}" y1="94" y2="94" stroke="#ddd"/>`;
  s += `<line class="null" x1="${X(1)}" x2="${X(1)}" y1="98" y2="352"/>`;
  HERO.studies.forEach(([n, e, l, u, w], i) => {
    const y = ry(i), sz = Math.max(3, Math.sqrt(w) * 3.3);
    s += `<text class="lab" x="8" y="${y + 4}">${esc(n)}</text>`;
    s += `<line class="ci" style="--i:${i}" x1="${X(l)}" x2="${X(u)}" y1="${y}" y2="${y}"/>`;
    if (l < 0.25) s += `<path class="sq" style="--i:${i}" d="M${x0 - 1} ${y}l7 -4v8z"/>`;
    if (u > 4) s += `<path class="sq" style="--i:${i}" d="M${x1 + 1} ${y}l-7 -4v8z"/>`;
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
  [0.25, 0.5, 1, 2, 4].forEach(t => { s += `<line class="axis" x1="${X(t)}" x2="${X(t)}" y1="358" y2="363"/><text class="tick" x="${X(t)}" y="377" text-anchor="middle">${t}</text>`; });
  const side = x => words(t('Favours {x}', { x: t(x) }));
  s += `<text class="tick" x="${X(1) - (c ? 8 : 18)}" y="396" text-anchor="end">${side('steroids')}</text><text class="tick" x="${X(1) + 8}" y="396">${side('no steroids')}</text>`;
  // Notes on the plot. Their lines run straight down so that they cross no text; the last one passes between the two “Favours”.
  const call = (i, tx, ty, lead, dot, text, anchor = 'start') => `<g class="callout" style="--i:${i}">${lead ? `<path class="lead" d="${lead}"/>` : ''}${dot ? `<circle class="dot" cx="${dot[0]}" cy="${dot[1]}" r="2.6"/>` : ''}<text class="call" x="${tx}" y="${ty}" text-anchor="${anchor}">${words(text)}</text></g>`;
  const mx = X(big), my = ry(2) - 10, ix = X(1) - 10, iy = py + 26;
  if (c) s += call(0, mx, 40, `M${mx} 48V${my}`, [mx, my], t('Each square is a study, sized by weight'), 'middle');
  else {
    s += call(0, mx, 40, `M${mx} 48V${my}`, [mx, my], t('Each square is a study, sized by its weight'), 'middle');
    s += call(1, X(pl) - 12, py + 5, '', null, t('The pooled risk ratio, {v}', { v: f2(pe) }), 'end');
    s += call(2, ix, 436, `M${ix} ${iy}V418`, [ix, iy], t('Where a new study would likely fall'), 'middle');
  }
  svg.innerHTML = s;
}
matchMedia('(max-width: 600px)').addEventListener('change', () => drawHero());const GLYPH = {
    binary: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><rect x="8" y="10" width="16" height="16" fill="none" stroke-width="1.6"/><rect x="11" y="17" width="10" height="9" stroke="none"/><rect x="40" y="10" width="16" height="16" fill="none" stroke-width="1.6"/><rect x="43" y="13" width="10" height="13" stroke="none"/></svg>',
    continuous: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M4 30C14 30 14 8 22 8s8 22 18 22" fill="none" stroke-width="1.6"/><path d="M24 30C34 30 34 6 42 6s8 24 18 24" fill="none" stroke-width="1.6" stroke-dasharray="3 2"/></svg>',
    proportion: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><circle cx="32" cy="18" r="13" fill="none" stroke-width="1.6"/><path d="M32 18V5a13 13 0 0 1 11.3 19.4z" stroke="none"/></svg>',
    mean: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M8 18h48" stroke-width="1.6"/><path d="M8 13v10M56 13v10" stroke-width="1.6"/><circle cx="32" cy="18" r="5" stroke="none"/></svg>',
    generic: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M4 30C18 30 22 6 32 6h28" fill="none" stroke-width="1.6"/><path d="M4 30C18 30 26 16 34 16h26" fill="none" stroke-width="1.6" stroke-dasharray="3 2"/></svg>',
    cor: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M8 32L56 5" fill="none" stroke-width="1.6"/><circle cx="14" cy="24" r="2.6" stroke="none"/><circle cx="23" cy="28" r="2.6" stroke="none"/><circle cx="29" cy="15" r="2.6" stroke="none"/><circle cx="39" cy="20" r="2.6" stroke="none"/><circle cx="44" cy="7" r="2.6" stroke="none"/><circle cx="53" cy="12" r="2.6" stroke="none"/></svg>',
    rate: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M6 24h52M6 19v10M58 19v10" fill="none" stroke-width="1.6"/><path d="M18 24V10M31 24V10M49 24V10" stroke-width="1.6"/><circle cx="18" cy="9" r="3.4" stroke="none"/><circle cx="31" cy="9" r="3.4" stroke="none"/><circle cx="49" cy="9" r="3.4" stroke="none"/></svg>',
    inc: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M6 14h52M6 32h52" fill="none" stroke-width="1.6"/><path d="M20 14V7M44 14V7M14 32v-7M27 32v-7M37 32v-7M52 32v-7" stroke-width="1.4"/><circle cx="20" cy="6" r="3" stroke="none"/><circle cx="44" cy="6" r="3" stroke="none"/><circle cx="14" cy="24" r="3" stroke="none"/><circle cx="27" cy="24" r="3" stroke="none"/><circle cx="37" cy="24" r="3" stroke="none"/><circle cx="52" cy="24" r="3" stroke="none"/></svg>',
    netbin: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M14 8L50 8L32 30Z" fill="none" stroke-width="1.6"/><circle cx="14" cy="8" r="4.5" stroke="none"/><circle cx="50" cy="8" r="4.5" stroke="none"/><circle cx="32" cy="30" r="4.5" stroke="none"/></svg>',
    netcont: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M10 18L28 6L54 12L44 31L28 6M10 18L44 31" fill="none" stroke-width="1.6"/><circle cx="10" cy="18" r="4" stroke="none"/><circle cx="28" cy="6" r="4" stroke="none"/><circle cx="54" cy="12" r="4" stroke="none"/><circle cx="44" cy="31" r="4" stroke="none"/></svg>',
};
// The advanced analyses: name, drawing (also used by the More analyses tab) and Learn article.
const ADVANCED = [
  ['subgroups', 'Subgroup analysis', '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M8 7h20M14 12h20M8 17h16M34 24h20M30 29h20" stroke-width="1.6"/><path d="M22 22l4-2.6 4 2.6-4 2.6zM42 13l4-2.6 4 2.6-4 2.6z" stroke="none"/></svg>', 'subgroups'],
  ['metareg', 'Meta-regression', '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M6 30L58 8" fill="none" stroke-width="1.6"/><circle cx="12" cy="24" r="4" stroke="none" opacity=".55"/><circle cx="24" cy="25" r="2.5" stroke="none" opacity=".55"/><circle cx="33" cy="15" r="5" stroke="none" opacity=".55"/><circle cx="46" cy="16" r="3" stroke="none" opacity=".55"/><circle cx="53" cy="8" r="3.5" stroke="none" opacity=".55"/></svg>', 'metareg'],
  ['trimfill', 'Trim-and-fill', '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M32 3L10 33M32 3l22 30M32 3v30" fill="none" stroke-width="1.2"/><circle cx="34" cy="10" r="2.4" stroke="none"/><circle cx="38" cy="20" r="2.4" stroke="none"/><circle cx="44" cy="28" r="2.4" stroke="none"/><circle cx="26" cy="20" r="2.4" fill="none" stroke-width="1.2"/><circle cx="20" cy="28" r="2.4" fill="none" stroke-width="1.2"/></svg>', 'trimfill'],
  ['cumulative', 'Cumulative meta-analysis', '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M8 5h44M14 12h34M18 19h24M22 26h16M25 33h10" stroke-width="1.6"/><path d="M32 2v34" stroke-width="1" stroke-dasharray="2 2"/></svg>', 'cumulative'],
  ['tsa', 'Trial sequential analysis', '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M6 4C20 14 40 18 58 19" fill="none" stroke-width="1.2" stroke-dasharray="3 2"/><path d="M6 32L16 26 26 24 36 14 46 10 56 6" fill="none" stroke-width="1.8"/></svg>', 'tsa'],
];
// The three plots of single studies are not among the topics of the home page.
const LOOKS = {
  egg: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M32 3L10 33M32 3l22 30" fill="none" stroke-width="1.2"/><path d="M30 3L42 33" fill="none" stroke-width="1.8"/><circle cx="32" cy="10" r="2.4" stroke="none"/><circle cx="30" cy="18" r="2.4" stroke="none"/><circle cx="40" cy="22" r="2.4" stroke="none"/><circle cx="36" cy="30" r="2.4" stroke="none"/><circle cx="47" cy="29" r="2.4" stroke="none"/></svg>',
  bau: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M8 3v29h50" fill="none" stroke-width="1.2"/><circle cx="14" cy="27" r="2.4" stroke="none"/><circle cx="19" cy="24" r="2.4" stroke="none"/><circle cx="23" cy="28" r="2.4" stroke="none"/><circle cx="31" cy="22" r="2.4" stroke="none"/><circle cx="51" cy="9" r="3.4" stroke="none"/></svg>',
  gal: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M8 24L58 12" fill="none" stroke-width="1.6"/><path d="M8 16L58 4M8 32L58 20" fill="none" stroke-width="1.2" stroke-dasharray="3 2"/><circle cx="17" cy="24" r="2.2" stroke="none"/><circle cx="26" cy="17" r="2.2" stroke="none"/><circle cx="36" cy="20" r="2.2" stroke="none"/><circle cx="50" cy="14" r="2.2" stroke="none"/><circle cx="43" cy="30" r="2.8" stroke="none"/></svg>',
  lab: '<svg class="glyph" viewBox="0 0 64 36" aria-hidden="true"><path d="M16 2v31h34" fill="none" stroke-width="1.2"/><path d="M16 33L50 3" fill="none" stroke-width="1" stroke-dasharray="2 2"/><path d="M16 33L50 14" fill="none" stroke-width="1.6"/><circle cx="24" cy="29" r="2.4" stroke="none" opacity=".6"/><circle cx="31" cy="23" r="4" stroke="none" opacity=".6"/><circle cx="42" cy="20" r="3" stroke="none" opacity=".6"/></svg>',
};
function renderKinds() {
  const play = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z"/></svg>';
  $('kind-list').innerHTML = SKEYS.map(k => {
    const S = SCENARIOS[k], name = t(S.name);
    return `<li>${GLYPH[k]}<a class="kn" href="#analyze" data-example="${k}" data-intent="kind">${esc(name)}</a><span class="kd">${esc(t(S.short))}</span><button type="button" class="kt" data-tour="${k}">${play}<span class="kt-l">${esc(t('Take the tour'))}</span><span class="kt-s">${esc(t('Tour'))}</span><span class="kt-n">: ${esc(name)}</span></button>${ICON.arrow}</li>`;
  }).join('');
  $('kind-more').innerHTML = ADVANCED.map(([, title, , art]) => `<a href="#learn/${art}">${esc(t(title))}</a>`).join(' ');
  $('tours-by-page').innerHTML = toursByPage().map(([on, ids]) => `<p class="kind-more"><span>${esc(t(on))}</span> <span>${ids.map(id => `<button class="linkish" type="button" data-tour="${id}">${esc(t(TOURS[id].title))}</button>`).join(' ')}</span></p>`).join('');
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
  if (example) { st.model[k] = defaultsFor(k); applyExample(k); }
  if (isNet(k)) renderNetWaiting();
  undoStack.length = 0; updateUndo();
  renderScnTabs(); renderGrid(); renderModel(); renderCustom(); persist(); paintCloud();
  lastFit = noPool = null; plots = {}; markDirty();
  ['forest-host', 'funnel-host', 'loo-host', 'netgraph-host', 'split-host'].forEach(h => plotPlaceholder($(h), t('Drawing…')));
  $('loo-read').textContent = ''; $('loo-table').innerHTML = ''; $('egger').textContent = ''; $('funnel-text').innerHTML = $('loo-text').innerHTML = ''; $('forest-meta').textContent = '';
  ['netgraph-read', 'league-read', 'split-read', 'netgraph-text', 'league-text', 'split-text', 'league-table', 'split-table', 'more'].forEach(id => { $(id).innerHTML = ''; });
  syncTabs(); selectTab(st.tab); renderExport();
  schedule(0);
}

const undoStack = [];
// Each undo step keeps the table and its settings (labels, extra columns), so undoing an example or a clear is exact.
const snap = () => clone({ rows: rows(), model: cur() });
function pushHistory() { undoStack.push(snap()); if (undoStack.length > 60) undoStack.shift(); updateUndo(); }
function updateUndo() { $('b-undo').disabled = !undoStack.length; }
// ---- the Analyze page of each account (owner.js)
// Another Analyze page takes the place of this one.
function showState() {
  $('toast').classList.remove('on', 'act');   // its Undo could bring back someone else's table
  runId++; renderEmpty(); applyLayout(); syncCustomToggles(); more.reset(); figure.reset(); setScenario(st.scn); if (document.querySelector('[data-view=analyze]').hidden) clearTimeout(schedT);   // route() starts R when the page is opened
  offerWork();
}
const filled = (s, k) => !isBlank(s.data[k], colsOf(k, s.model[k])), works = (s, k) => filled(s, k) && !isExample(k, s);
// What was done signed out: { s, types, figure, text }, or null. Whoever signs in says whether it is theirs.
function workLeft() {
  const s = owner && loadSaved(Own.analyzeStore('').read()); if (!s) return null;
  const types = SKEYS.filter(k => works(s, k)), figure = s.figure.panels.length > 0; return { s, types, figure, text: JSON.stringify([types.map(k => s.data[k]), figure && s.figure]) };
}
const clash = (w, types) => types.some(k => works(st, k)) || (w.figure && st.figure.panels.length > 0);
function offerWork() {
  const w = workLeft(), box = $('an-old'), on = !!w && (w.types.length > 0 || w.figure) && !Own.left(owner, w.text); box.hidden = !on;
  box.innerHTML = on ? askWhose(t('Is this yours? There is work on Analyze in this browser that was done without signing in.'), clash(w, w.types)) : '';
}
function askWhose(text, replaces) {
  return `<p>${esc(text)}${replaces ? ` ${esc(t('Adding it replaces the work you have here now.'))}` : ''}</p><div class="tools"><button class="btn sm primary" type="button" data-old="yes">${esc(t('Yes, add it to my account'))}</button><button class="btn sm quiet" type="button" data-old="no">${esc(t('Not mine'))}</button></div>`;
}
// Only the data types with work in them come; the others stay as this account had them.
function takeWork(w, types) {
  const of = (a, b) => ({ ...a, ...Object.fromEntries(types.map(k => [k, b?.[k]])) }), s = w.s, before = st, back = Own.takeAnalyze();
  st = { ...st, scn: types.includes(s.scn) || !types.length ? s.scn : types[0], plot: s.plot, data: of(st.data, s.data), model: of(st.model, s.model), cloud: of(st.cloud, s.cloud), figure: w.figure ? s.figure : st.figure };
  if (!saveNow()) back(); showState(); return () => { st = before; saveNow(); back(); showState(); };
}
$('an-old').addEventListener('click', e => {
  const a = e.target.closest('[data-old]')?.dataset.old, w = a && workLeft(); if (!w) return;
  if (a === 'no') { Own.leave(owner, w.text); offerWork(); return; }
  const said = $('an-old').textContent; offerWork(); if ($('an-old').textContent !== said) return;   // something was typed since: now it says what would be replaced
  const id = owner, undo = takeWork(w, w.types); toast(t('Added to your Analyze page'), { label: t('Undo'), fn: () => { if (owner === id) undo(); } });
});
// Someone pressed Save to account and then signed in: the table that was on screen comes with them. false: there is nothing to save, or the account has one already.
function takeOpen() {
  const w = workLeft(), k = w?.s.scn; if (!w || !filled(w.s, k)) return false; const types = [...new Set([k, ...w.types])];
  if (clash(w, types)) { toast(t('Your account already has work on Analyze in this browser, so nothing was saved yet.')); return false; }
  takeWork(w, types); setScenario(k); return true;
}
onLang.push(offerWork);

$('b-undo').addEventListener('click', () => {
  if (!undoStack.length) return;
  const s = undoStack.pop(); st.data[st.scn] = s.rows; Object.assign(cur(), s.model);
  updateUndo(); renderGrid(); renderModel(); changed();
});

// A column's heading: the name you gave an extra column, else its standard label.
const colLabel = c => (c.key === 'subgroup' && cur().labels.sub) || (c.key === 'cov' && cur().labels.cov) || t(c.label);
function renderGrid() {
  const cols = COLS(), m = cur();
  const head = `<thead><tr>${cols.map(c => `<th scope="col"${c.extra ? ` class="xcol" id="th-${c.key}"` : ''}>${esc(colLabel(c))}</th>`).join('')}<th><span class="sr" hidden>${t('Remove')}</span></th></tr></thead>`;
  const body = rows().map((r, i) => `<tr data-r="${i}">${cols.map((c, j) =>
    `<td class="${c.type === 'text' ? 't' : ''}"><input id="g-${i}-${j}" data-r="${i}" data-c="${c.key}" type="text" inputmode="${c.type === 'text' ? 'text' : 'decimal'}" autocomplete="off" spellcheck="false" aria-label="${esc(t('{col}, row {n}', { col: colLabel(c), n: i + 1 }))}" value="${esc(r[c.key])}"></td>`).join('')}
    <td class="x"><button type="button" data-del="${i}" aria-label="${esc(t('Remove row {n}', { n: i + 1 }))}">${ICON.x}</button></td></tr>`).join('');
  $('grid').innerHTML = head + `<tbody>${body}</tbody>`;
  // Extra columns exist for the two-group and one-group data types only.
  $('col-tools').hidden = isNet();
  drawSource();
  $('b-col-sub').setAttribute('aria-pressed', String(Boolean(m.use_sub)));
  $('b-col-cov').setAttribute('aria-pressed', String(Boolean(m.use_cov)));
  $('b-col-sub').querySelector('span').textContent = t(m.use_sub ? 'Remove subgroup column' : 'Subgroup column');
  $('b-col-cov').querySelector('span').textContent = t(m.use_cov ? 'Remove covariate column' : 'Covariate column');
  validate();
}
// Switch an extra column on or off. Turned on over the example table, it fills in example values.
function toggleExtra(which) {
  const m = cur(), key = which === 'sub' ? 'use_sub' : 'use_cov', col = which === 'sub' ? 'subgroup' : 'cov';
  pushHistory();
  m[key] = !m[key];
  const ex = EXTRA_EXAMPLE[st.scn], R = rows(), E = SCENARIOS[st.scn].example.rows;
  if (m[key] && ex && R.length === E.length && R.every((r, i) => String(r.studlab) === String(E[i][0])) && R.every(r => String(r[col] ?? '').trim() === '')) {
    R.forEach((r, i) => { r[col] = ex[col][i] ?? ''; });
    if (which === 'sub' && !m.labels.sub) m.labels.sub = ex.sub;
    if (which === 'cov' && !m.labels.cov) m.labels.cov = ex.covName;
  }
  renderGrid(); renderModel(); changed();
  if (m[key]) toast(t(which === 'sub' ? 'Subgroup column added. Results now show each subgroup and the test for subgroup differences.' : 'Covariate column added. See More analyses for the meta-regression.'));
}
$('b-col-sub').addEventListener('click', () => toggleExtra('sub'));
$('b-col-cov').addEventListener('click', () => toggleExtra('cov'));
let editSnap = null;
$('grid').addEventListener('focusin', e => { if (e.target.matches('input')) editSnap = snap(); });
$('grid').addEventListener('input', e => {
  const t = e.target; if (!t.matches('input')) return;
  rows()[+t.dataset.r][t.dataset.c] = t.value;
  changed();
});
$('grid').addEventListener('change', e => {
  if (!e.target.matches('input') || !editSnap) return;
  undoStack.push(editSnap); editSnap = snap(); if (undoStack.length > 60) undoStack.shift(); updateUndo();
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
  const table = parseTable(text), r = +t.dataset.r, c = COLS().findIndex(c => c.key === t.dataset.c); if (!table.length) return;
  pushHistory();
  // Pasted into the first cell of the example or an empty table, your table takes its place: no example study may stay below your own.
  if (!r && !c && (isExample() || isBlank(rows(), COLS()))) st.data[st.scn] = [];
  fillFrom(table, r, c);
});
function addRow() {
  rows().push(Object.fromEntries(COLS().map(c => [c.key, ''])));
  renderGrid();
}
$('b-add').addEventListener('click', () => { pushHistory(); addRow(); changed(); const n = rows().length - 1; $(`g-${n}-0`)?.focus(); });
$('b-clear').addEventListener('click', () => {
  pushHistory();
  cleanStart(st.scn, cur()); st.data[st.scn] = blankRows(st.scn, cur());
  renderGrid(); renderModel(); changed(); toast(t('Table cleared. Undo brings it back.'));
});
// Load the example into the current table. Undo puts back what was there.
// Rows sent here by the extraction table. Returns the number of studies already in that table, if they
// are your own and replace is not set; then nothing changes.
function fromExtraction({ scn, sm, labels, sub, rows: list }, replace) {
  const was = st.data[scn] || [], cols = colsOf(scn, st.model[scn]), full = r => !isBlank([r], cols), text = l => JSON.stringify(l.map(r => SCENARIOS[scn].cols.map(c => String(r[c.key] ?? ''))));
  const mine = was.filter(full); if (mine.length && !replace && text(mine) !== text(list) && text(mine) !== text(exampleRows(scn))) return mine.length;
  setScenario(scn); pushHistory(); unlinkType(scn);
  const m = cur(); if (sm) m.sm = sm; m.use_sub = !!sub; m.use_cov = false; Object.assign(m.labels, { left: '', right: '', smlab: '', cov: '' }, labels);
  st.data[scn] = list.map(r => Object.fromEntries(colsOf(scn, m).map(c => [c.key, String(r[c.key] ?? '')])));
  renderGrid(); renderModel(); changed(); location.hash = 'analyze';
  toast(t(list.length === 1 ? '1 study added from your extraction table' : '{n} studies added from your extraction table', { n: list.length })); return 0;
}
function loadExample() {
  pushHistory(); unlinkType(st.scn); applyExample(st.scn);
  renderGrid(); renderModel(); changed(); toast(t('Example loaded: {title}', { title: t(SCENARIOS[st.scn].example.title) }));
}
// The example from the home page or from a link (#analyze/binary/example) opens on its plot, the reward for trying it.
const toResults = () => setTimeout(() => $('results').scrollIntoView(), 60);   // after route() has shown the page
function showPlot() { selectTab(isNet() ? 'netgraph' : 'forest'); toResults(); }
function openType(k, example) {
  if (st.scn !== k) setScenario(k);
  if (!example) return;
  if (isExample(k)) schedule(0);
  else if (isBlank(rows(), SCENARIOS[k].cols)) loadExample();
  else { toast(t('Your own table is open, so the example was not loaded')); return; }
  showPlot();
}
// While R loads, the example's forest plot is the quick drawing from the home page: same studies, same numbers.
function quickForest(f) {
  const same = f.scn === 'binary' && isExample('binary') && f.sm === 'RR' && f.random && Math.abs(f.pooled_random.est - HERO.pooled[0]) < 0.01;
  if (!same) return;
  const svg = $('hero-plot').cloneNode(true); svg.removeAttribute('id'); svg.setAttribute('aria-labelledby', 'forest-quick');
  $('forest-host').innerHTML = `<div class="quick"></div><p class="ph" id="forest-quick">${esc(t('A quick drawing. R draws the finished plot in a few seconds.'))}</p>`;
  $('forest-host').firstChild.append(svg);
}
$('b-example').addEventListener('click', loadExample);
document.addEventListener('click', e => { if (e.target.closest('[data-load-example]')) loadExample(); });

// ---- paste / CSV parsing with header detection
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
  treat: ['treat', 'treatment', 'intervention', 'arm', 'drug', 'group'],
  subgroup: ['subgroup', 'group', 'subgroups', 'category'],
  cov: ['cov', 'covariate', 'moderator', 'year', 'age'],
  cor: ['cor', 'corr', 'r', 'ri', 'correlation', 'pearson', 'pearsonr', 'pearsonsr'],
  time: ['time', 't', 'exposure', 'followup', 'timeatrisk', 'persontime', 'personyears', 'patientyears', 'persondays', 'patientdays', 'personmonths', 'patientmonths', 'pyears', 'py'],
  'time.e': ['timee', 'timeexp', 'te', 't1', 't1i', 'personyearse', 'patientyearse'], 'time.c': ['timec', 'timectrl', 'tc', 't2', 't2i', 'personyearsc', 'patientyearsc'],
};
function headerMap(hdr, cols) {
  const nh = hdr.map(norm);
  const map = cols.map(c => {
    const al = new Set([norm(c.key), norm(c.label), ...(ALIASES[c.key] || [])]);
    return nh.findIndex(h => al.has(h));
  });
  // Names written in other ways, such as "N drug" or the same names once for each group.
  const nums = cols.filter(c => !c.extra && c.type !== 'text');
  if (nums.some(c => map[cols.indexOf(c)] < 0)) {
    const two = nums.some(c => c.key.endsWith('.c')), kinds = [...new Set(nums.map(c => c.key.split('.')[0]))], found = namedGroups(hdr, kinds, two ? 2 : 1);
    if (found) {
      cols.forEach((c, j) => { if (nums.includes(c)) map[j] = found[c.key.endsWith('.c') ? 1 : 0][c.key.split('.')[0]]; });
      const taken = found.flatMap(g => Object.values(g)); cols.forEach((c, j) => { if (!nums.includes(c) && taken.includes(map[j])) map[j] = -1; });
      if (map[0] < 0 && !map.includes(0)) map[0] = 0;   // the first column holds the studies, whatever it is called
    }
  }
  return map.filter(i => i >= 0).length >= Math.min(2, cols.length) ? map : null;
}
function fillFrom(table, r0 = 0, c0 = 0) {
  const S = { cols: COLS() };
  if (!table.length) return;
  let map = null;
  if (isHeader(table[0], S.cols.slice(c0)) || headerMap(table[0], S.cols)) {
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
// An Excel or CSV file of studies, from the button or dropped on the page.
async function openStudies(f) {
  let X, book;
  try { X = await import('./xlsx.js'); } catch { toast(t('This could not be opened. Check your connection and try again.')); return; }
  try { book = await X.readFile(f.name, await f.arrayBuffer(), { lang: getLang() }); } catch (e) { toast(t(X.WHY[e?.why] || X.WHY.kind)); return; }
  const seen = book.filter(s => !s.hidden), list = (seen.length ? seen : book).map(s => ({ ...s, ...studyRows(s.rows) }));
  const s = list.length > 1 ? await chooseSheet(list) : list[0]; if (!s) return;
  pushHistory(); st.data[st.scn] = []; fillFrom(s.table, 0, 0);
  if (s.blanks) toast(t('Some formulas in this file have no saved result, so their cells are empty. Open the file in Excel, save it, then upload it again.'));
}
// The studies in a sheet: from the row of column names down. Titles and names of groups often stand above it.
function studyRows(rows) {
  const full = rows.filter(r => r.some(x => String(x).trim())), cols = COLS();
  let at = -1, found = 0;
  full.slice(0, 20).forEach((r, i) => { const n = (headerMap(r, cols) || []).filter(x => x >= 0).length; if (n > found) { at = i; found = n; } });
  if (at < 0) at = Math.max(0, full.findIndex(r => r.filter(x => String(x).trim()).length > 1));   // no names we know: only titles are skipped
  return { table: full.slice(at), found };
}
const chooseSheet = list => new Promise(ok => {
  const best = list.reduce((b, s, i) => (s.found > list[b].found ? i : b), 0), d = $('dlg-sheet');
  $('sheet-list').innerHTML = list.map((s, i) => `<li><button class="btn${i === best ? ' primary' : ''}" type="submit" value="${i}"${i === best ? ' autofocus' : ''}><bdi>${esc(s.name)}</bdi></button><span>${esc(t(s.table.length === 1 ? '1 row' : '{n} rows', { n: s.table.length }))}</span></li>`).join('');
  d.returnValue = ''; d.addEventListener('close', () => ok(list[d.returnValue === '' ? -1 : +d.returnValue]), { once: true });
  d.showModal();
});
$('f-csv').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  await openStudies(f); e.target.value = '';
});
// Download saves the studies in the table, in columns that the upload button reads back. An empty table gives the example, to type over.
$('b-template').addEventListener('click', async () => {
  const S = SCENARIOS[st.scn], cols = COLS(), ex = EXTRA_EXAMPLE[st.scn];
  const q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const extra = (r, i) => cols.slice(S.cols.length).map(c => ex?.[c.key]?.[i] ?? '');
  const mine = rows().filter(r => !isBlank([r], cols)).map(r => cols.map(c => r[c.key] ?? ''));
  const list = mine.length ? mine : S.example.rows.map((r, i) => [...r, ...extra(r, i)]);
  const csv = `\ufeff${[cols.map(c => c.key), ...list].map(r => r.map(q).join(',')).join('\n')}\n`;   // the mark at the start makes Excel read ş and ع correctly
  await saveFile(`pooled-${mine.length ? 'data' : 'example'}-${st.scn}.csv`, csv, 'text/csv');
  if (!mine.length) toast(t('The table is empty, so the file holds the example.'));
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
    plot: Object.fromEntries(Object.entries(plotDiff(st.plot)).filter(([k]) => !k.startsWith('export_'))),
    // extra, loo_extra and cum_extra are saved for your own reference; Pooled does not apply them when the file is opened.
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
  const model = defaultsFor(j.type), M = j.model && typeof j.model === 'object' ? j.model : {};
  const pick = (k, list) => { if (typeof M[k] === 'string' && list.some(o => String(o[0]) === M[k])) model[k] = M[k]; };
  pick('sm', S.sm); if (S.methods) pick('method', S.methods); pick('method_tau', S.network ? NET_TAU : TAU);
  for (const k of ['common', 'random', 'hk', 'prediction', 'use_sub', 'use_cov']) if (typeof M[k] === 'boolean') model[k] = M[k];
  if ('per' in model && PER.includes(M.per)) model.per = M.per;
  if (S.network) {
    if (typeof M.ref === 'string') model.ref = M.ref.slice(0, 300);
    pick('small', [['desirable'], ['undesirable']]);
  }
  if (M.tsa && typeof M.tsa === 'object') for (const k of Object.keys(TSA_DEFAULTS)) {
    const v = M.tsa[k];
    if (k === 'adj') { if (['D2', 'tau2', 'I2'].includes(v)) model.tsa.adj = v; }
    else if (k === 'ran') { if (typeof v === 'boolean') model.tsa.ran = v; }
    else if (k === 'mc') { if (v === '' || (typeof v === 'number' && Number.isFinite(v))) model.tsa.mc = v; }
    else if (typeof v === 'number' && v > 0 && v < 1) model.tsa[k] = v;
  }
  const studies = j.studies.filter(r => r && typeof r === 'object').map(r => Object.fromEntries(colsOf(j.type, model).map(c => [c.key, cell(c, r[c.key])])));
  if (!model.common && !model.random) model.random = true;
  if (M.labels && typeof M.labels === 'object') for (const k of Object.keys(model.labels)) if (typeof M.labels[k] === 'string') model.labels[k] = M.labels[k].slice(0, 300);
  const P = j.plot && typeof j.plot === 'object' ? j.plot : {};
  // Raw R code is never taken from a file: someone else's file could otherwise run code in this browser.
  const dropped = RAW.filter(k => typeof P[k] === 'string' && P[k].trim());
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
  if (f.net) return `${f.n} ${t('treatments')} · ${t('best')}: ${netBest(f)}`;
  const P = f.random ? f.pooled_random : f.pooled_common, d = st.plot.digits ?? 2;
  const isProp = SM_NAME[f.sm] === 'Proportion', show = x => isProp ? fmt(x, Math.max(d, 2)) : fmt(x, d);
  return `${SM_ABBR[f.sm] || (isProp ? 'p' : RATES.has(f.sm) ? smName(f.sm) : 'μ')} ${show(P.est)} [${show(P.lower)}; ${show(P.upper)}]${perWords(f.m, f.sm)}`;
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
if (accountsOn()) Own.settle().catch(() => {}).then(() => { if (owner) Own.bring(owner); });
initAccount({
  toast, onLang: fn => onLang.push(fn),
  analysis: analysisFile,
  k: () => lastFit && !lastFit.preview ? lastFit.k : clean.rows.length,
  summary: cloudSummary,
  defaultTitle: cloudTitle,
  typeNames: () => Object.fromEntries(SKEYS.map(k => [k, t(SCENARIOS[k].name)])),
  getLink: uid => { const l = st.cloud?.[st.scn]; return l && l.user === uid ? l : null; },
  setLink: l => { (st.cloud ||= {})[st.scn] = l; persist(); paintCloud(); },
  takeOpen,
  unlink: id => { for (const k of SKEYS) if (st.cloud?.[k]?.id === id) delete st.cloud[k]; persist(); paintCloud(); },
  renameLink: (id, title) => { for (const k of SKEYS) if (st.cloud?.[k]?.id === id) st.cloud[k].title = title; persist(); paintCloud(); },
  openDoc: (doc, title, link) => openAnalysis(doc, title, link),
  whenExact: fn => exactWaiters.push(fn),
  scn: () => st.scn,
  paintCloud,
  accountChanged: switchOwner, deleted: uid => { Own.forget(uid).catch(() => {}); },
  // Fails when the code for it could not load, so that the account is not deleted without its pictures.
  beforeDelete: async () => { let ran = false; const any = await saved(x => { ran = true; return x.wipe(); }); if (!ran) throw new Error('not loaded'); return any; },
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
// Drop a saved analysis, or a file of studies, anywhere on the Analyze page.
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
    if (/\.json$/i.test(f.name) || /^\s*\{/.test(await f.slice(0, 200).text())) {
      if (f.size > 5e6) toast(t('That file is too large to be a Pooled analysis.')); else openAnalysis(await f.text(), f.name);
    } else await openStudies(f);
  });
}

// ---- input checks
let clean = { ok: false, rows: [] };
function validate() {
  const S = SCENARIOS[st.scn], m = cur(), cols = COLS(), net = isNet();
  const msgs = []; const bad = new Set(); const out = [];
  const seen = new Map();
  const blank = isBlank(rows(), cols);
  $('empty-hint').hidden = !blank;
  $('b-example').classList.toggle('primary', blank);
  rows().forEach((r, i) => {
    const filled = cols.some(c => String(r[c.key] ?? '').trim() !== '');
    if (!filled) return;
    const name = String(r.studlab ?? '').trim() || t('Row {n}', { n: i + 1 });
    const v = {}; let okRow = true;
    for (const c of cols) {
      const raw = c.type === 'text' ? String(r[c.key] ?? '').trim() : plainNumber(r[c.key]);
      if (c.type === 'text') {
        v[c.key] = raw;
        if (!raw) { msgs.push(['err', c.key === 'studlab' ? t('Row {n} has no study name.', { n: i + 1 }) : t('{name}: “{col}” is empty.', { name, col: colLabel(c) })]); bad.add(`${i}|${c.key}`); okRow = false; }
        continue;
      }
      if (!isNum(raw)) { msgs.push(['err', unclearComma(raw) ? t('{name}: “{col}” is “{value}”, which could mean {a} or {b}. Write it without the comma, or with a decimal point.', { name, col: t(c.label), value: raw, a: raw.replace(',', ''), b: raw.replace(',', '.') }) : raw ? t('{name}: “{col}” is not a number (“{value}”).', { name, col: t(c.label), value: raw }) : t('{name}: “{col}” is empty.', { name, col: t(c.label) })]); bad.add(`${i}|${c.key}`); okRow = false; continue; }
      v[c.key] = +raw;
      if (c.type === 'int' && (v[c.key] < 0 || !Number.isInteger(v[c.key]))) { msgs.push(['err', t('{name}: “{col}” must be a whole number of 0 or more.', { name, col: t(c.label) })]); bad.add(`${i}|${c.key}`); okRow = false; }
    }
    if (!okRow) return;
    if (!net && seen.has(name)) msgs.push(['warn', t('“{name}” appears twice. If these are different studies, give them different names (for example 2013a and 2013b).', { name })]);
    seen.set(name, i);
    const flag = (k, msg, sev = 'err') => { msgs.push([sev, t('{name}: {problem}', { name, problem: msg })]); if (sev === 'err') { bad.add(`${i}|${k}`); okRow = false; } };
    if (st.scn === 'binary') {
      if (v['n.e'] === 0) flag('n.e', t('the experimental total is 0.'));
      if (v['n.c'] === 0) flag('n.c', t('the control total is 0.'));
      if (v['event.e'] > v['n.e']) flag('event.e', t('{events} events but only {n} patients in the experimental group.', { events: v['event.e'], n: v['n.e'] }));
      if (v['event.c'] > v['n.c']) flag('event.c', t('{events} events but only {n} patients in the control group.', { events: v['event.c'], n: v['n.c'] }));
      if (okRow) {
        const z1 = v['event.e'] === 0 || v['event.e'] === v['n.e'], z2 = v['event.c'] === 0 || v['event.c'] === v['n.c'];
        // What meta does with a zero cell depends on the measure: odds ratios lose studies where everyone had the event as well,
        // Peto adds nothing, and a risk difference needs 0.5 only for its standard error.
        if (v['event.e'] === 0 && v['event.c'] === 0 && m.sm !== 'RD') msgs.push(['info', t('{name} has no events in either group. meta leaves it out of odds and risk ratio pooling.', { name })]);
        else if (v['event.e'] === v['n.e'] && v['event.c'] === v['n.c'] && m.sm === 'OR') msgs.push(['info', t('{name}: every patient in both groups had the event. meta leaves it out of odds ratio pooling.', { name })]);
        else if ((z1 || z2) && m.sm === 'RD') msgs.push(['info', t('{name} has a zero cell, so meta adds 0.5 to its cells for the standard error. The risk difference itself does not change.', { name })]);
        else if ((z1 || z2) && !(m.sm === 'OR' && m.method === 'Peto')) msgs.push(['info', t('{name} has a zero cell, so meta adds 0.5 to each of its cells (continuity correction).', { name })]);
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
    if (st.scn === 'cor') {
      if (Math.abs(v.cor) >= 1) flag('cor', t(Math.abs(v.cor) === 1 ? 'a correlation of exactly 1 or -1 cannot be pooled.' : 'a correlation lies between -1 and 1.'));
      if (v.n < 4) flag('n', t('needs at least 4 people.'));
    }
    if (st.scn === 'rate') {
      if (v.time <= 0) flag('time', t('the time must be above 0.'));
      if (okRow && v.event === 0 && m.sm === 'IRLN') msgs.push(['info', t('{name} has no events, so meta counts half an event for it (continuity correction).', { name })]);
    }
    if (st.scn === 'inc') {
      if (v['time.e'] <= 0) flag('time.e', t('the time in the experimental group must be above 0.'));
      if (v['time.c'] <= 0) flag('time.c', t('the time in the control group must be above 0.'));
      if (okRow && m.sm === 'IRR') {
        if (v['event.e'] === 0 && v['event.c'] === 0) msgs.push(['info', t('{name} has no events in either group, so it says nothing about a ratio. The random effects result still counts it, with half an event added to each group. Consider leaving it out, or use the incidence rate difference.', { name })]);
        else if (v['event.e'] === 0 || v['event.c'] === 0) msgs.push(['info', t('{name} has a group without events, so meta adds half an event to each group (continuity correction).', { name })]);
      }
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
    if (st.scn === 'netbin') {
      if (v.n === 0) flag('n', t('the total is 0.'));
      if (v.event > v.n) flag('event', t('{events} events but only {n} patients.', { events: v.event, n: v.n }));
    }
    if (st.scn === 'netcont') {
      if (v.sd <= 0) flag('sd', t('the SD must be above 0.'));
      if (v.n < 2) flag('n', t('needs at least 2 patients.'));
    }
    if (okRow) out.push(v);
  });
  const last = cols.filter(c => /^n(\.|$)/.test(c.key)).map(c => [c.key, c.key.replace(/^n/, 'mean')]), whole = x => Number.isInteger(+plainNumber(x)) && +plainNumber(x) >= 2;
  if (cols.some(c => /^mean/.test(c.key)) && rows().some(r => last.some(([n, m]) => isNum(plainNumber(r[n])) && !Number.isInteger(+plainNumber(r[n])) && whole(r[m]))))
    msgs.unshift(['warn', t('The order in each group is mean, SD, N. These numbers look like N came first. Undo, add a row of column names above your data (Study, N, Mean, SD…) and paste again: Pooled then puts each column in its place.')]);
  if (net && blank) return paintChecks([], bad, out, 1);
  if (net) {
    // A network needs every study to compare at least two different treatments, and three treatments in all.
    const by = new Map();
    out.forEach(v => { const k = v.studlab; if (!by.has(k)) by.set(k, []); by.get(k).push(v); });
    const links = [], ratio = st.scn === 'netbin' && m.sm !== 'RD';
    // As in two groups: where nobody (or, for odds ratios, everybody) had the event, a comparison says nothing and links nothing.
    const silent = (a, b) => ratio && ((a.event === 0 && b.event === 0) || (m.sm === 'OR' && a.event === a.n && b.event === b.n));
    for (const [study, arms] of by) {
      const tr = arms.map(v => v.treat);
      arms.forEach((a, i) => arms.slice(i + 1).forEach(b => { if (!silent(a, b)) links.push([a.treat, b.treat]); }));
      if (arms.length > 1 && ratio && arms.every(a => a.event === 0)) msgs.push(['info', t('{name} has no events in any group, so it is left out of odds and risk ratio networks.', { name: study })]);
      if (tr.length < 2) msgs.push(['err', t('{name}: a study needs at least two arms (one row per treatment).', { name: study })]);
      else if (new Set(tr).size < tr.length) msgs.push(['err', t('{name}: the same treatment appears twice. Combine those arms or name them differently.', { name: study })]);
    }
    const names = out.map(v => v.treat), nT = new Set(names).size, groups = linkedGroups(names, links);
    for (const same of sameNames(names)) msgs.push(['warn', t('{names} are counted as different treatments. If they are the same, write them the same way.', { names: new Intl.ListFormat(getLang(), { type: 'conjunction' }).format(same.map(x => `“${x}”`)) })]);
    if (by.size < 2 && !msgs.some(x => x[0] === 'err')) msgs.unshift(['err', t('A network meta-analysis needs at least 2 studies; the table has {n}.', { n: by.size })]);
    else if (nT < 3 && !msgs.some(x => x[0] === 'err')) msgs.push(['err', t('A network needs at least 3 treatments; the table has {n}. With 2, use Two groups instead.', { n: nT })]);
    else if (groups.length > 1 && !msgs.some(x => x[0] === 'err')) msgs.unshift(['err', t('These treatments are not connected to each other, so one network cannot compare them: {groups}. Add a study that links them, or analyse each group on its own.', { groups: groups.map(g => `(${g.join(', ')})`).join(', ') })]);
    const nErr = msgs.filter(x => x[0] === 'err').length;
    if (!nErr) msgs.unshift(['ok', t('{k} studies, {a} arms and {n} treatments ready.', { k: by.size, a: out.length, n: nT })]);
    return paintChecks(msgs, bad, out, nErr);
  }
  if (blank) return paintChecks([], bad, out, 1);
  if (m.use_sub && out.length && new Set(out.map(v => v.subgroup)).size < 2) msgs.push(['err', t('Subgroup analysis needs at least 2 different subgroups. Fill in the subgroup column, or remove it.')]);
  if (m.use_cov && out.length >= 2 && new Set(out.map(v => v.cov)).size < 2) msgs.push(['err', t('The covariate has the same value in every study, so meta-regression cannot use it.')]);
  if (out.length < 2 && !msgs.some(x => x[0] === 'err')) msgs.unshift(['err', t('A meta-analysis needs at least 2 studies; the table has {n}.', { n: out.length })]);
  if (st.scn === 'binary' && m.method === 'Peto' && m.sm !== 'OR') msgs.push(['err', t('The Peto method works only with the odds ratio. Choose odds ratio or another method.')]);
  const nErr = msgs.filter(x => x[0] === 'err').length;
  if (!nErr) msgs.unshift(['ok', t('{n} studies ready.', { n: out.length })]);
  return paintChecks(msgs, bad, out, nErr);
}
function paintChecks(msgs, bad, out, nErr) {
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
  const S = SCENARIOS[st.scn], m = cur(), net = isNet();
  $('s-sm').innerHTML = opt(S.sm, m.sm);
  $('w-method').hidden = !S.methods;
  if (S.methods) $('s-method').innerHTML = opt(S.methods, m.method);
  if (net && !NET_TAU.some(([k]) => k === m.method_tau)) m.method_tau = 'REML';
  $('s-tau').innerHTML = opt(net ? NET_TAU : TAU, m.method_tau);
  document.querySelectorAll('.net-only').forEach(el => { el.hidden = !net; });
  document.querySelectorAll('.rate-only').forEach(el => { el.hidden = !scaled(m.sm); });
  if ('per' in m) { $('s-per').innerHTML = PER.map(n => `<option value="${n}"${n === perOf(m) ? ' selected' : ''}>${getLang() === 'en' ? n.toLocaleString('en') : n}</option>`).join(''); $('l-unit').value = m.labels.unit || ''; }
  if (net) {
    const T = netTreatments(rows()), ref = netRef(rows(), m);
    $('s-ref').innerHTML = T.map(x => `<option value="${esc(x)}"${x === ref ? ' selected' : ''}>${esc(x)}</option>`).join('');
    $('s-small').value = m.small || 'desirable';
  }
  renderDataChoices();
  document.querySelector('.extra-sub').hidden = net || !m.use_sub;
  document.querySelector('.extra-cov').hidden = net || !m.use_cov;
  $('l-sub').value = m.labels.sub || ''; $('l-cov').value = m.labels.cov || '';
  $('c-random').checked = m.random; $('c-common').checked = m.common;
  $('c-hk').checked = m.hk; $('c-pred').checked = m.prediction; $('c-auto').checked = st.auto;
  const glmm = st.scn === 'proportion' && m.method === 'GLMM';
  $('w-tau').hidden = !m.random || glmm;
  $('w-hk').hidden = !m.random || net; $('w-pred').hidden = !m.random || net;
  document.querySelectorAll('.f.arm').forEach(el => { el.hidden = !S.arms; });
  const L = m.labels;
  $('l-e').value = L.e || ''; $('l-c').value = L.c || ''; $('l-xlab').value = L.xlab || '';
  $('l-left').value = L.left || ''; $('l-right').value = L.right || '';
  updateSums();
  $('an-sub').textContent = t(S.network ? '{short}. {fn}() from the netmeta package.' : '{short}. {fn}() from the meta package.', { short: t(S.short), fn: S.fn });
  $('s-plotlang').value = st.plot.plot_lang || 'en';
  // The leave-one-out panel depends on the model (prediction row, no-effect value).
  if ($('loo-custom').childElementCount) reopen(renderLooCustom);
  refreshAxisNotes();
}
const bindSel = (id, key) => $(id).addEventListener('change', e => { cur()[key] = e.target.value; renderModel(); changed(); });
bindSel('s-sm', 'sm'); bindSel('s-method', 'method'); bindSel('s-tau', 'method_tau'); bindSel('s-ref', 'ref'); bindSel('s-small', 'small');
$('s-per').addEventListener('change', e => { cur().per = +e.target.value; updateSums(); changed(); });
// The names of the extra columns: shown in the table heading, the plots and the R script.
[['l-sub', 'sub', 'subgroup'], ['l-cov', 'cov', 'cov']].forEach(([id, k, col]) => $(id).addEventListener('input', e => {
  cur().labels[k] = e.target.value;
  const th = $(`th-${col}`); if (th) th.textContent = colLabel(colsOf(st.scn, cur()).find(c => c.key === col));
  changed();
}));
[['c-random', 'random'], ['c-common', 'common'], ['c-hk', 'hk'], ['c-pred', 'prediction']].forEach(([id, k]) =>
  $(id).addEventListener('change', e => {
    cur()[k] = e.target.checked;
    if (!cur().random && !cur().common) { cur()[k === 'random' ? 'common' : 'random'] = true; toast(t('At least one model must be shown.')); }
    renderModel(); changed();
  }));
$('c-auto').addEventListener('change', e => { st.auto = e.target.checked; persist(); });
[['l-e', 'e'], ['l-c', 'c'], ['l-xlab', 'xlab'], ['l-left', 'left'], ['l-right', 'right'], ['l-unit', 'unit']].forEach(([id, k]) =>
  $(id).addEventListener('input', e => { cur().labels[k] = e.target.value; updateSums(); changed(); }));
// One-line summaries shown when the Labels and Model cards are folded.
function updateSums() {
  const m = cur(), L = m.labels, S = SCENARIOS[st.scn];
  const arms = S.arms && (L.e || L.c) ? t('{e} vs {c}', { e: L.e || t('Experimental'), c: L.c || t('control') }) : '';
  $('labels-sum').textContent = [arms, L.xlab, st.plot.plot_lang !== 'en' ? PLOT_LANGS.find(([k]) => k === st.plot.plot_lang)?.[1] : ''].filter(Boolean).join(' · ') || t('Default labels');
  const glmm = st.scn === 'proportion' && m.method === 'GLMM';
  if (isNet()) {
    const ref = netRef(rows(), m);
    $('model-sum').textContent = [SM_ABBR[m.sm] || m.sm, m.random ? m.method_tau : t('Common effect'), ref ? t('vs {ref}', { ref }) : ''].filter(Boolean).join(' · ');
    return;
  }
  const parts = [SM_NAME[m.sm] === 'Proportion' ? t('Proportion') : RATES.has(m.sm) || CORS.has(m.sm) ? smName(m.sm) + perWords(m) : (SM_ABBR[m.sm] || m.sm) + perWords(m)];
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
  $('res-chip').hidden = !lastFit || !away || !fits || !$('res-old').hidden;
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
let lastFit = null, noPool = null, runId = 0, dirty = {}, plots = {};
const markDirty = () => { dirty = { forest: true, funnel: true, loo: true, more: true, netgraph: true, split: true }; };
markDirty();
// The reference treatment list follows the treatments typed into a network table.
function refreshRef() {
  if (!isNet()) return;
  const T = netTreatments(rows()), ref = netRef(rows(), cur()), sel = $('s-ref');
  const html = T.map(x => `<option value="${esc(x)}"${x === ref ? ' selected' : ''}>${esc(x)}</option>`).join('');
  if (sel.innerHTML !== html) sel.innerHTML = html;
}
function changed() { persist(); drawSource(); validate(); refreshRef(); markDirty(); renderCode(); if (st.auto) schedule(500); }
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
// old: the results stay, but belong to data from before an error.
function stale(on, old = false) { document.querySelectorAll('#results .panel').forEach(p => p.classList.toggle('stale', on)); $('res-old').hidden = !old; updateChip(); }

// An empty table: no results, just the invitation to add studies or load the example.
function clearResults() {
  runId++; stale(false);
  setStatus(() => t('Waiting for your studies.'));
  renderEmpty();
  clearPlots(t('Add your studies to draw this plot.'), t('Add your studies to see these analyses.'));
}
// Takes away the last result's plots and tables.
function clearPlots(plotText, moreText) {
  lastFit = noPool = null; plots = {};
  ['forest-host', 'funnel-host', 'loo-host', 'netgraph-host', 'split-host'].forEach(h => plotPlaceholder($(h), plotText));
  $('loo-read').textContent = ''; $('loo-table').innerHTML = ''; $('egger').textContent = ''; $('funnel-text').innerHTML = $('loo-text').innerHTML = ''; $('forest-meta').textContent = '';
  ['netgraph-read', 'league-read', 'split-read', 'netgraph-text', 'league-text', 'split-text', 'league-table', 'split-table'].forEach(id => { $(id).innerHTML = ''; });
  $('more').innerHTML = `<p class="ph">${esc(moreText)}</p>`;
}
async function run() {
  if (location.hash !== '#analyze') return;
  const v = validate();
  if (!v.ok && isBlank(rows(), COLS())) { clearResults(); if (isNet()) warmNet(); return; }
  if (!v.ok) { setStatus(() => t('Fix the items marked in red to run the analysis.')); runId++; stale(!!lastFit, !!lastFit); if (!lastFit) renderEmpty(); return; }
  const id = ++runId;
  const scn = st.scn, m = clone(cur());
  stale(true);
  setStatus(() => t('Running in R…'), true);
  const t0 = performance.now();
  if (isNet(scn)) return runNet(id, scn, m, v, t0);
  // While R is still loading, show an approximate answer computed in JavaScript at once.
  if (engineState().phase !== 'ready') {
    let pf = null;
    try { pf = previewFit(scn, v.rows, m); } catch (e) { console.warn('preview failed', e); }
    if (pf) {
      lastFit = { ...pf, notes: [], scn, m, rows: v.rows };
      stale(false); renderSummary(); markDirty();
      ['forest-host', 'funnel-host', 'loo-host'].forEach(h => plotPlaceholder($(h), t('R draws this plot as soon as it has loaded.')));
      quickForest(lastFit);
      setStatus(() => t('Preview computed in your browser. R is loading to compute the exact result…'), true);
    }
  }
  try {
    await startEngine();
    const fit = await fitModel(dataFrameCode(scn, v.rows, m), modelCode(scn, m));
    if (id !== runId) return;
    stale(false); noPool = null;
    if (!fit.ok) { lastFit = null; renderError(fit.error, fit.notes); setStatus(() => t('R stopped with an error.')); return; }
    if (!(fit.value.k >= 2)) { renderNoPool(fit.value, v.rows.length); renderCode(); selectTab('summary'); return; }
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

// An empty network table: load what the first analysis needs while the person fills it in. Matrix alone takes two seconds.
const warmNet = () => ensurePackages(['netmeta']).then(() => runR('loadNamespace("Matrix"); TRUE')).catch(() => {});   // runNet says what went wrong
// A network: netmeta loads the first time, then the model runs like any other.
async function runNet(id, scn, m, v, t0) {
  try {
    if (!lastFit || lastFit.scn !== scn) renderNetWaiting();
    await startEngine();
    setStatus(() => t('Loading the netmeta package (first time only)…'), true);
    await ensurePackages(['netmeta']);
    if (id !== runId) return;
    setStatus(() => t('Running in R…'), true);
    const code = `${dataFrameCode(scn, v.rows, m)}\npooled_once({\n${netCode(scn, m, v.rows)}\nnm <<- nm\ndat <<- dat\npooled_net(nm)\n})`;
    const fit = await runR(code);
    if (id !== runId) return;
    stale(false);
    if (!fit.ok) { lastFit = null; renderError(fit.error, fit.notes); setStatus(() => t('R stopped with an error.')); return; }
    lastFit = { ...fit.value, notes: fit.notes, scn, model: m, rows: v.rows };
    renderSummary(); renderCode(); renderExport(); markDirty();
    const secs = ((performance.now() - t0) / 1000).toFixed(1), F = lastFit;
    setStatus(() => t('Computed by netmeta {v} in {s} s · {k} studies, {n} treatments', { v: F.version ?? '', s: secs, k: F.k, n: F.n }));
    await renderVisiblePlot();
  } catch (err) {
    if (id !== runId) return;
    stale(false);
    setStatus(() => t('R is not available.'));
    console.error(err);
  }
}
function renderNetWaiting() {
  $('p-summary').innerHTML = `<div class="empty"><h2>${t('Network meta-analysis')}</h2><p>${t('The first network analysis loads the netmeta package into R, which takes a few seconds. After that, results update as you type.')}</p></div>`;
}

// ---------------------------------------------------------------- summary
const modelName = f => t(f.random && !f.common ? 'Random-effects model' : f.common && !f.random ? 'Common-effect model' : 'Random- and common-effect models');
function renderEmpty() {
  $('p-summary').innerHTML = `<div class="empty"><h2>${t('Results appear here')}</h2><p>${t('Enter at least two studies in the Data table. The pooled estimate, heterogeneity and plots update as you type.')}</p></div>`;
}
// R ran, but fewer than two studies carry information about this effect measure, so there is no pooled result to describe.
function renderNoPool(f, n) {
  const none = t('There is no pooled result to draw.');
  clearPlots(none, none); noPool = { f, n };
  setStatus(() => t('Nothing to pool.'));
  const events = st.scn === 'binary' && ['OR', 'RR'].includes(f.sm);
  $('p-summary').innerHTML = `<div class="err-box" role="alert"><b>${t('There is nothing to pool')}</b>${esc(t(f.k === 1 ? 'Only 1 of the {n} studies can be pooled, and a meta-analysis needs at least 2.' : 'None of the {n} studies can be pooled.', { n }))} ${esc(events ? t('A study with no events in either group says nothing about a ratio. The risk difference can use such studies, but its intervals are too wide when events are rare.') : t('Check the numbers in the table.'))}</div>`;
}
function renderError(msg, notes = []) {
  $('p-summary').innerHTML = `<div class="err-box" role="alert"><b>${t('R could not fit this model')}</b>${esc(msg)}</div>` +
    (notes?.length ? `<div class="notes">${notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>` : '');
  selectTab('summary');
}
// One group: a proportion, a mean or a rate, with no "no effect" to compare it with.
const single = f => ONE_GROUP.includes(f.scn);
function interpret(f) {
  const P = f.random ? f.pooled_random : f.pooled_common;
  const sm = f.sm, L = lastFit.m.labels || {};
  // Each sentence is one whole string per direction, so translations can order the words freely.
  const e = esc(L.e || t('the experimental group')), c = esc(L.c || t('the control group'));
  // "The risk of {out}" with an outcome named "Risk of aspiration" would read "risk of risk of",
  // so drop a leading measure word that the sentence already supplies.
  const MEASURE = { RR: /^(the\s+)?risks?\s+of\s+/i, OR: /^(the\s+)?odds\s+of\s+/i, HR: /^(the\s+)?hazards?\s+of\s+/i, IRR: /^(the\s+)?(incidence\s+)?(rates?|incidence)\s+of\s+/i, IRD: /^(the\s+)?(incidence\s+)?(rates?|incidence)\s+of\s+/i };
  const outName = L.xlab ? lower(L.xlab).replace(MEASURE[sm] || /^$/, '').trim() || lower(L.xlab) : '';
  const out = esc(outName || t('the outcome'));
  const sig = f.log_scale ? (P.lower > 1 || P.upper < 1) : (P.lower > 0 || P.upper < 0);
  const down = P.est < 1, pct = (Math.abs(1 - P.est) * 100).toFixed(0);
  const p = pText(P.p);
  if (CORS.has(sm)) {
    const r = +P.est.toFixed(st.plot.digits ?? 2), size = Math.abs(r);
    const how = t(size < 0.1 ? 'A pooled correlation of {r} is <b>smaller than small</b> by Cohen’s rough guide (0.1 small, 0.3 medium, 0.5 large).' : size < 0.3 ? 'A pooled correlation of {r} is <b>small</b> by Cohen’s rough guide (0.1 small, 0.3 medium, 0.5 large).' : size < 0.5 ? 'A pooled correlation of {r} is <b>medium</b> by Cohen’s rough guide (0.1 small, 0.3 medium, 0.5 large).' : 'A pooled correlation of {r} is <b>large</b> by Cohen’s rough guide (0.1 small, 0.3 medium, 0.5 large).', { r: ltr(fmt(P.est)) });
    return [how, r === 0 ? '' : t(r > 0 ? 'Where one of the two is higher, the other tends to be higher too.' : 'Where one of the two is higher, the other tends to be lower.'), t(sig ? 'The confidence interval excludes 0 ({p}).' : 'The confidence interval includes 0, so the data are also compatible with no correlation ({p}).', { p })].filter(Boolean).join(' ');
  }
  if (RATES.has(sm)) return t(L.xlab ? 'The pooled rate of {out} is <b>{est} per {n} {unit}</b> (95% CI {lo} to {hi}).' : 'The pooled rate is <b>{est} per {n} {unit}</b> (95% CI {lo} to {hi}).', { est: fmt(P.est), lo: fmt(P.lower), hi: fmt(P.upper), out: esc(L.xlab ? lower(L.xlab).replace(MEASURE.IRR, '') : ''), n: perVars(lastFit.m, sm).n, unit: esc(perVars(lastFit.m, sm).unit) });
  // 1.00, or a difference of 0.00, is neither higher nor lower.
  if (!single(f) && sm !== 'SMD' && (f.log_scale ? pct === '0' : +(sm === 'RD' ? (P.est * 100).toFixed(1) : P.est.toFixed(st.plot.digits ?? 2)) === 0))
    return t('The pooled {measure} is {est}, which means almost no difference between the groups. The 95% CI runs from {lo} to {hi} ({p}).', { measure: esc(lower(smName(sm))), est: fmt(P.est), lo: fmt(P.lower), hi: fmt(P.upper), p });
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
  } else if (sm === 'IRR') {
    main = t(down ? 'The rate of {out} was <b>{pct}% lower</b> with {e} than with {c}.' : 'The rate of {out} was <b>{pct}% higher</b> with {e} than with {c}.', { out, pct, e, c });
  } else if (sm === 'IRD') {
    const u = perVars(lastFit.m, sm); main = t(P.est < 0 ? 'The rate of {out} was <b>{d} lower per {n} {unit}</b> with {e} than with {c}.' : 'The rate of {out} was <b>{d} higher per {n} {unit}</b> with {e} than with {c}.', { out, d: fmt(Math.abs(P.est)), n: u.n, unit: esc(u.unit), e, c });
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
  if (lastFit?.net) return renderNetSummary();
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
  const other = f.random && f.common ? `<p class="p">${t(Number.isFinite(f.pooled_common.p) ? 'Common effect: {est} {ci}, {p}' : 'Common effect: {est} {ci}', { est: show(f.pooled_common.est), ci: `[${show(f.pooled_common.lower)}; ${show(f.pooled_common.upper)}]`, p: pText(f.pooled_common.p) })}</p>` : '';
  const wKey = f.random ? 'w_random' : 'w_common';
  const S = f.studies; const n = S.studlab.length;
  const maxW = Math.max(...S[wKey].map(x => x || 0));
  const H = [t('Study'), smName(f.sm), t('95% CI'), t('Weight')].map(esc);
  const studyRows = S.studlab.map((s, i) => `<tr><td data-l="${H[0]}">${ltr(esc(s))}</td><td data-l="${H[1]}">${ltr(show(S.est[i]))}</td><td data-l="${H[2]}">${ltr(`[${show(S.lower[i])}; ${show(S.upper[i])}]`)}</td><td data-l="${H[3]}"><span class="wbar" style="width:${(S[wKey][i] / maxW * 60).toFixed(1)}px"></span>${ltr(fmt(S[wKey][i], 1) + '%')}</td></tr>`).join('');
  const i2 = het.I2 ?? 0;
  $('res-chip-v').textContent = `${abbr || (isProp ? t('Proportion') : smName(f.sm))} \u2066${show(P.est)} [${show(P.lower)}; ${show(P.upper)}]\u2069${f.preview ? ' · ' + t('preview') : ''}`;
  $('res-chip').querySelector('.go').textContent = t('See results');
  updateChip();
  $('p-summary').innerHTML = `
    ${f.preview ? `<p class="preview-note">${t('<b>Preview.</b> Approximate numbers computed in your browser while R loads. R’s exact result replaces them in a moment.')}</p>` : ''}
    <div class="key">
      <div>
        <div class="lbl">${esc(t(f.random ? '{measure}, random effects' : '{measure}, common effect', { measure: smName(f.sm) + perWords(f.m, f.sm) }))}</div>
        <div class="big">${ltr(show(P.est))}${abbr ? `<small>${abbr}</small>` : ''}</div>
        <div class="ci">${t('95% CI {lo} to {hi}', { lo: show(P.lower), hi: show(P.upper) })}</div>
        ${f.random && f.m.hk && f.method_random_ci !== 'HK' ? `<p class="plot-meta">${t(f.k < 3 ? 'Hartung-Knapp was not used: it needs at least 3 studies. This is the classic interval.' : 'Hartung-Knapp was not used: the studies agree so closely that its interval would be too narrow. This is the classic interval.')}</p>` : ''}
        ${P.p != null && Number.isFinite(P.p) ? `<p class="p">${ltr(pText(P.p) + (f.random && f.method_random_ci === 'HK' ? ` · t = ${fmt(P.stat)}, df = ${P.df}` : ` · z = ${fmt(P.stat)}`))}</p>` : ''}
        ${other}
      </div>
      <p class="read">${interpret(f)}</p>
    </div>
    <div class="stats">
      <div class="stat"><div class="t">${t('I², heterogeneity')}</div><div class="n">${ltr(fmt(i2 * 100, 1) + '%')}</div>
        <div class="ibar" aria-hidden="true"><i style="width:${(i2 * 100).toFixed(1)}%"></i>${het.I2_lower != null ? `<b style="left:${(het.I2_lower * 100).toFixed(1)}%;width:${((het.I2_upper - het.I2_lower) * 100).toFixed(1)}%"></b>` : ''}</div>
        <p>${het.I2_lower != null ? t('{band} (95% CI {lo}% to {hi}%).', { band: i2band(i2), lo: fmt(het.I2_lower * 100, 0), hi: fmt(het.I2_upper * 100, 0) }) : i2band(i2) + '.'}</p></div>
      <div class="stat"><div class="t">${t('τ², between-study variance')}</div><div class="n">${fmt(het.tau2, 4)}</div>
        <p>${t(het.tau_lower != null ? { log: 'τ = {tau}; 95% CI {lo} to {hi}, on the log scale.', root: 'τ = {tau}; 95% CI {lo} to {hi}, on the square root scale.', per: 'τ = {tau}; 95% CI {lo} to {hi}, per {n} {unit}.' }[tauScale(f)] || 'τ = {tau}; 95% CI {lo} to {hi}.' : { log: 'τ = {tau}, on the log scale.', root: 'τ = {tau}, on the square root scale.', per: 'τ = {tau}, per {n} {unit}.' }[tauScale(f)] || 'τ = {tau}.', { ...perVars(cur(), f.sm), tau: fmt(het.tau, 4), lo: fmt(het.tau_lower, 4), hi: fmt(het.tau_upper, 4) })}</p></div>
      <div class="stat"><div class="t">${t('Cochran’s Q')}</div><div class="n">${fmt(het.Q, 2)}<small>${t('df {n}', { n: het.df_Q })}</small></div>
        <p>${ltr(pText(het.p_Q))}. ${t(het.p_Q < 0.05 ? 'The studies differ more than chance would explain.' : het.p_Q < 0.1 ? 'Weak evidence that the studies differ: p is below the 0.10 cut-off often used for this low-power test, but not below 0.05.' : 'No clear evidence that the studies differ, though this test has little power with few studies.')}</p></div>
      <div class="stat"><div class="t">${t('Prediction interval')}</div><div class="n">${piOk ? `${ltr(show(f.predict.lower))}<small>${t('to')}</small> ${ltr(show(f.predict.upper))}` : '—'}</div>
        <p>${t(piOk ? (single(f) ? 'A new study’s true value would likely fall in this range.' : piCross ? 'A new study’s true effect could fall on either side of no effect.' : 'A new study’s true effect would likely fall on the same side as the pooled result.') : (f.random ? (f.k < 3 ? 'Needs at least 3 studies.' : 'Turn on the prediction interval in Model.') : 'Shown with random effects only.'))}</p></div>
    </div>
    ${noteLink(...(TYPE_NOTE[f.scn] ? [TYPE_NOTE[f.scn]] : []), 'models', 'het', 'pi')}
    ${f.subgroup ? subgroupHTML(f, show) : ''}
    ${interpretHTML(f, show, piOk, piCross)}
    <h3 class="h3">${t('Studies')}</h3>
    <div class="scroll"><table class="data stack"><thead><tr>${H.map(h => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${studyRows}<tr class="pooled"><td data-l="${H[0]}">${t(f.random ? 'Random effects' : 'Common effect')}</td><td data-l="${H[1]}">${ltr(show(P.est))}</td><td data-l="${H[2]}">${ltr(`[${show(P.lower)}; ${show(P.upper)}]`)}</td><td data-l="${H[3]}">${ltr('100%')}</td></tr></tbody></table></div>
    <p class="plot-meta" style="margin-top:10px">${esc(methodLine)}${n !== f.k ? ' · ' + esc(t(n - f.k === 1 ? '1 study not pooled' : '{n} studies not pooled', { n: n - f.k })) : ''}</p>
    ${f.notes?.length ? `<div class="notes"><p><b>${t('Notes from meta')}</b></p>${f.notes.map(x => `<p dir="ltr">${esc(x)}</p>`).join('')}</div>` : ''}`;
}

// What article.js needs to write about the result on screen as the page does.
// A p value that would round onto 0.05 or 0.10 keeps more decimals, so that the text never seems to contradict itself.
const pExact = p => { const d = [0.05, 0.1].some(c => p !== c && Math.abs(p - c) < 0.005) ? (Math.abs(p - 0.05) < 0.0005 || Math.abs(p - 0.1) < 0.0005 ? 4 : 3) : 0; return d ? `p = ${fmt(p, d)}` : pText(p); };
const wordsFor = f => ({ t, fmt, pText: pExact, lang: getLang(), single: single(f), measure: lower(smName(f.sm)) + perWords(f.m, f.sm), show: x => fmt(x, SM_NAME[f.sm] === 'Proportion' ? Math.max(st.plot.digits ?? 2, 2) : st.plot.digits ?? 2) });
// Text to copy into a paper, with its button. Nothing at all when there is no text.
const copyBox = (title, text) => (text ? `<div class="rtext"><div class="rtext-h"><b>${esc(t(title))}</b><button class="btn sm" type="button" data-copy-results>${t('Copy paragraph')}</button></div><p>${esc(text)}</p></div>` : '');
const articleBox = text => copyBox('Interpretation for your article', text);
// Interpretation: what the whole result means in plain words, and a results paragraph to copy into a paper.
function interpretHTML(f, show, piOk, piCross) {
  const i2 = (f.het.I2 ?? 0) * 100, i2s = fmt(i2, 0);
  // A low I² shows agreement only if its interval stays low too; from few studies it often reaches far up.
  const top = f.het.I2_upper, unsure = i2 < 30 && !f.preview && (top == null || top >= 0.5);
  const pts = [t(unsure ? (top == null ? '<b>Too few studies to judge consistency.</b> I² is {i2}%, but from so few studies it says little about whether they agree.' : '<b>Little inconsistency seen, but it is uncertain.</b> I² is {i2}%, though its 95% CI goes as high as {hi}%, so real differences between the studies cannot be ruled out.')
    : i2 < 30 ? '<b>Consistent results.</b> The studies agree well: I² is {i2}%, so little of the spread between them goes beyond chance.'
    : i2 < 50 ? '<b>Some inconsistency.</b> I² is {i2}%: part of the spread between the studies may come from real differences in patients, settings or methods.'
    : i2 < 75 ? '<b>Substantial inconsistency.</b> I² is {i2}%: the studies differ more than chance explains. Look for reasons, for example with a subgroup column or a covariate.'
    : '<b>Considerable inconsistency.</b> I² is {i2}%: the studies disagree a lot, so one pooled number may hide important differences. Look for the reasons before relying on it.', { i2: i2s, hi: fmt((top ?? 0) * 100, 0) })];
  if (piOk) pts.push(t(single(f) ? '<b>In a new study</b>, the true value would likely lie between {lo} and {hi}.'
    : piCross ? '<b>In a new study</b>, the true effect would likely lie between {lo} and {hi}. That range includes no effect, so in some settings the effect may be absent or reversed.'
    : '<b>In a new study</b>, the true effect would likely lie between {lo} and {hi}, on the same side of no effect as the pooled result.', { lo: ltr(show(f.predict.lower)), hi: ltr(show(f.predict.upper)) }));
  if (f.random && f.k < 5) pts.push(t('<b>Few studies.</b> With {k} studies the variation between them is hard to estimate, so read the random-effects result with caution.', { k: f.k })
    + (!f.m.hk && f.k > 2 && f.het.tau2 > 0 ? ' ' + t('The Hartung-Knapp option in Model usually gives a more cautious confidence interval.') : ''));
  pts.push(t('<b>Check the result.</b> The Leave-one-out tab shows whether one study drives it, and the Funnel plot tab looks for small-study effects.'));
  return `<h3 class="h3">${t('Interpretation')}</h3>
    <ul class="interp">${pts.map(p => `<li>${p}</li>`).join('')}</ul>
    ${copyBox('Results paragraph', resultsText(f, show))}`;
}
// Plain text, so it pastes cleanly into a manuscript. In Arabic, numbers are isolated so a minus sign stays in front.
function resultsText(f, show) {
  const P = f.random ? f.pooled_random : f.pooled_common, het = f.het;
  const n = s => isRTL() ? `\u2066${s}\u2069` : s;
  const pOk = P.p != null && Number.isFinite(P.p);
  const ci = t('95% CI {lo} to {hi}', { lo: n(show(P.lower)), hi: n(show(P.upper)) }) + (pOk ? '; ' + n(pText(P.p)) : '');
  const v = { k: f.k, m: f.method_tau, measure: lower(smName(f.sm)), est: n(show(P.est)) + perWords(f.m, f.sm), ci };
  const glmm = f.scn === 'proportion' && f.method === 'GLMM';
  const out = [t(!f.random ? 'A common-effect meta-analysis of {k} studies gave a pooled {measure} of {est} ({ci}).'
    : glmm ? 'A random-effects meta-analysis of {k} studies gave a pooled {measure} of {est} ({ci}).'
    : f.method_random_ci === 'HK' ? 'A random-effects meta-analysis of {k} studies ({m} estimator of τ², Hartung-Knapp confidence interval) gave a pooled {measure} of {est} ({ci}).'
    : 'A random-effects meta-analysis of {k} studies ({m} estimator of τ²) gave a pooled {measure} of {est} ({ci}).', v)];
  const h = { i2: n(fmt((het.I2 ?? 0) * 100, 1)), lo: n(fmt((het.I2_lower ?? 0) * 100, 0)), hi: n(fmt((het.I2_upper ?? 0) * 100, 0)), tau2: n(fmt(het.tau2, 4)), q: n(fmt(het.Q, 2)), df: het.df_Q, p: n(pText(het.p_Q)) };
  out.push(t(het.I2_lower != null ? 'Heterogeneity: I² = {i2}% (95% CI {lo}% to {hi}%), τ² = {tau2}, Q = {q} (df = {df}, {p}).' : 'Heterogeneity: I² = {i2}%, τ² = {tau2}, Q = {q} (df = {df}, {p}).', h));
  if (f.random && f.prediction && Number.isFinite(f.predict?.lower)) out.push(t('The 95% prediction interval was {lo} to {hi}.', { lo: n(show(f.predict.lower)), hi: n(show(f.predict.upper)) }));
  if (f.subgroup) out.push(t('The test for subgroup differences gave Q = {q} (df = {df}, {p}).', { q: n(fmt(f.subgroup.Q_b, 2)), df: f.subgroup.df_b, p: n(pText(f.subgroup.p_b)) }));
  return out.join(' ');
}
document.addEventListener('click', e => { const b = e.target.closest('[data-copy-results]'); if (b) copyText(b.closest('.rtext').querySelector('p').textContent); });

// Subgroups: each subgroup's pooled estimate and the test for subgroup differences.
function subgroupHTML(f, show) {
  const G = f.subgroup, name = cur().labels.sub || t('Subgroup');
  const H = [name, 'k', smName(f.sm), t('95% CI'), 'I²'].map(esc);
  const sig = G.p_b < 0.05;
  const rowsH = G.levels.map((g, i) => `<tr><td data-l="${H[0]}">${ltr(esc(g))}</td><td data-l="${H[1]}">${G.k[i]}</td><td data-l="${H[2]}">${ltr(show(G.est[i]))}</td><td data-l="${H[3]}">${ltr(`[${show(G.lower[i])}; ${show(G.upper[i])}]`)}</td><td data-l="${H[4]}">${G.I2[i] == null ? '—' : ltr(fmt(G.I2[i] * 100, 1) + '%')}</td></tr>`).join('');
  return `<h3 class="h3">${t('Subgroups')}</h3>
    <p class="readout">${t('<b>Test for subgroup differences:</b> Q = {q}, df = {df}, {p}.', { q: fmt(G.Q_b, 2), df: G.df_b, p: pText(G.p_b) })} ${t(sig ? 'The pooled effect differs between subgroups more than chance would explain.' : 'No clear evidence that the effect differs between subgroups.')} ${G.k.some(k => k < 2) ? t('Some subgroups have a single study, so their estimates are that study alone.') : ''}</p>
    <div class="scroll"><table class="data stack"><thead><tr>${H.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rowsH}</tbody></table></div>`;
}

// ---------------------------------------------------------------- network summary
const netShow = f => x => fmt(x, st.plot.digits ?? 2);
function netBest(f) {
  const ps = Object.entries(f.pscore).sort((a, b) => b[1] - a[1]);
  return ps[0]?.[0] || '';
}
function renderNetSummary() {
  const f = lastFit, show = netShow(f), het = f.het, abbr = SM_ABBR[f.sm];
  const ps = Object.entries(f.pscore).sort((a, b) => b[1] - a[1]);
  const best = ps[0];
  $('res-chip-v').textContent = `${t('Best by P-score')}: ${best ? best[0] : ''}`;
  $('res-chip').querySelector('.go').textContent = t('See results');
  updateChip();
  const H = [t('Treatment'), `${smName(f.sm)} ${t('vs {ref}', { ref: f.reference })}`, t('95% CI'), 'p', t('P-score')].map(esc);
  const order = ps.map(x => x[0]);
  const idx = tr => f.vs_ref.treat.indexOf(tr);
  const rowsH = order.map(tr => {
    const i = idx(tr), isRef = tr === f.reference, sc = f.pscore[tr];
    const eff = isRef ? `<td data-l="${H[1]}">${t('reference')}</td><td data-l="${H[2]}"></td><td data-l="${H[3]}"></td>` :
      `<td data-l="${H[1]}">${ltr(show(f.vs_ref.est[i]))}</td><td data-l="${H[2]}">${ltr(`[${show(f.vs_ref.lower[i])}; ${show(f.vs_ref.upper[i])}]`)}</td><td data-l="${H[3]}">${ltr(fmtP(f.vs_ref.p[i]))}</td>`;
    return `<tr${isRef ? ' class="pooled"' : ''}><td data-l="${H[0]}">${ltr(esc(tr))}</td>${eff}<td data-l="${H[4]}"><span class="wbar" style="width:${(sc * 60).toFixed(1)}px"></span>${ltr(fmt(sc, 2))}</td></tr>`;
  }).join('');
  const i2 = het.I2 ?? 0;
  const incSig = het.p_inc != null && het.p_inc < 0.05;
  const smallTxt = f.small_values === 'desirable' ? t('smaller values were treated as better') : t('larger values were treated as better');
  $('p-summary').innerHTML = `
    <div class="key">
      <div>
        <div class="lbl">${esc(t('Ranked first by P-score'))}</div>
        <div class="big net-best">${ltr(esc(best ? best[0] : ''))}</div>
        <div class="ci">${t('P-score {p}', { p: fmt(best ? best[1] : NaN, 2) })}</div>
        <p class="p">${esc(t('{k} studies · {n} treatments · {m} comparisons', { k: f.k, n: f.n, m: f.m }))}</p>
      </div>
      <p class="read">${t('P-scores run from 0 to 1: the probability-like certainty that a treatment is better than the others, averaged over them ({small}). They rank treatments; they do not say how large the differences are, so read them with the estimates below.', { small: smallTxt })}</p>
    </div>
    <div class="stats">
      <div class="stat"><div class="t">${t('I², heterogeneity')}</div><div class="n">${ltr(fmt(i2 * 100, 1) + '%')}</div>
        <div class="ibar" aria-hidden="true"><i style="width:${(i2 * 100).toFixed(1)}%"></i>${het.I2_lower != null ? `<b style="left:${(het.I2_lower * 100).toFixed(1)}%;width:${((het.I2_upper - het.I2_lower) * 100).toFixed(1)}%"></b>` : ''}</div>
        <p>${het.I2_lower != null ? t('{band} (95% CI {lo}% to {hi}%).', { band: i2band(i2), lo: fmt(het.I2_lower * 100, 0), hi: fmt(het.I2_upper * 100, 0) }) : i2band(i2) + '.'}</p></div>
      <div class="stat"><div class="t">${t('τ², between-study variance')}</div><div class="n">${fmt(het.tau2, 4)}</div>
        <p>${t(f.log_scale || f.sm === 'IRLN' ? 'τ = {tau}, on the log scale.' : 'τ = {tau}.', { tau: fmt(het.tau, 4) })}</p></div>
      <div class="stat"><div class="t">${t('Heterogeneity within designs')}</div><div class="n">${het.Q_het == null ? '—' : fmt(het.Q_het, 2)}<small>${het.df_het == null ? '' : t('df {n}', { n: het.df_het })}</small></div>
        <p>${het.p_het == null ? t('No design has more than one study.') : ltr(pText(het.p_het)) + '.'}</p></div>
      <div class="stat"><div class="t">${t('Inconsistency between designs')}</div><div class="n">${het.Q_inc == null ? '—' : fmt(het.Q_inc, 2)}<small>${het.df_inc ? t('df {n}', { n: het.df_inc }) : ''}</small></div>
        <p>${het.p_inc == null || !het.df_inc ? t('The network has no closed loops, so consistency cannot be tested.') : ltr(pText(het.p_inc)) + '. ' + t(incSig ? 'Direct and indirect evidence disagree somewhere; see Consistency.' : 'No clear evidence that direct and indirect evidence disagree.') + (het.inc_random ? ' ' + t('This test allows for heterogeneity, as the random-effects model does.') : '')}</p></div>
    </div>
    ${noteLink('nma')}
    <h3 class="h3">${t('Treatments, best first')}</h3>
    <div class="scroll"><table class="data stack"><thead><tr>${H.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rowsH}</tbody></table></div>
    ${articleBox(netText(f, wordsFor(f)))}
    <p class="plot-meta" style="margin-top:10px">${esc([t(f.random ? 'Random-effects model' : 'Common-effect model'), f.random ? t('{m} estimate of τ²', { m: f.method_tau }) : null, abbr || smName(f.sm), `k = ${f.k}`].filter(Boolean).join(' · '))}</p>
    ${f.notes?.length ? `<div class="notes"><p><b>${t('Notes from netmeta')}</b></p>${f.notes.map(x => `<p dir="ltr">${esc(x)}</p>`).join('')}</div>` : ''}`;
}

// ---------------------------------------------------------------- more analyses
const more = initMore({
  $, t, esc, fmt, fmtP, pText, ltr, smName, toast, persist, renderCode, cfg, mountSVG, ensurePackages, forestSVG, plotSVG, runR,
  fit: () => lastFit, cur, scn: () => st.scn, words: () => wordsFor(lastFit), article: articleBox,
  glyphs: { ...Object.fromEntries(ADVANCED.map(([, , g], i) => [['sub', 'reg', 'tf', 'cum', 'tsa'][i], g])), ...LOOKS },
  toggleExtra: w => toggleExtra(w), selectTab: k => selectTab(k), note: (...ids) => noteLink(...ids), downloadPlot: (...a) => downloadPlot(...a),
  custom: kind => moreCustom(kind), customOpen: () => st.moreCustomOpen, picked: () => paintTourHere(),
});

// ---------------------------------------------------------------- learn page contents
const learn = initLearn({ $, t, esc, hero: HERO });
// A link to a note, named after it: "Learn: Prediction intervals".
const TYPE_NOTE = { cor: 'correlations', rate: 'rates', inc: 'rates' };   // data types with a Learn note of their own
function noteLink(...ids) { return `<p class="note-links">${ids.map(id => `<a href="#learn/${id}">${esc(learn.name(id))}</a>`).join(' ')}</p>`; }
// "Try it" under a note: the matching example, on the tab the note is about. Your own table is never replaced.
function tryNote(id) {
  const [k, tab, pick] = TRY[id];
  if (k === 'convert') { tryCard = tab; location.hash = `convert/calc/${tab}`; return; }
  if (st.scn !== k) setScenario(k);
  const cols = SCENARIOS[k].cols, R = rows().filter(r => !isBlank([r], cols));
  if (R.length && !isExample(k)) toast(t('Your own table is open, so the example was not loaded'));
  else {
    if (!R.length) loadExample();
    if (pick === 'sub' && !cur().use_sub) toggleExtra('sub');
    if (pick === 'reg' && !cur().use_cov) toggleExtra('cov');
  }
  if (tab === 'more') { more.choose(pick); dirty.more = true; }
  selectTab(tab); location.hash = 'analyze'; toResults();
}
onLang.push(() => learn.relabel());

// ---------------------------------------------------------------- guided tours
// A tour of a Convert tool shows a copy of it (practice.js), so your own table, figures and papers are never touched.
const practice = initPractice({ box: $('practice'), t, note: noteLink, toast, copy: copyText, save: saveFile, runR: code => ensurePackages(['estmeansd']).then(() => runR(code)) });
onLang.push(practice.redraw);
// The tool that is open, or null.
const toolAt = () => { const h = location.hash.slice(1).split('/')[0]; return ['data', 'graph', 'compare'].includes(h) ? h : h === 'convert' ? 'calc' : null; };
const TOOL_AT = { calc: 'convert', data: 'data', graph: 'graph', compare: 'compare' };   // where a tour finds its tool
// "Show me how" above a tool: the tours of the one that is open.
const toursLine = () => document.querySelector(`[data-view="${location.hash.slice(1).split('/')[0]}"] .cv-tours`);
function paintToolTours() {
  const at = toolAt(), line = toursLine(); if (!at || !line) return;
  const ids = toolTours(at), b = (id, label) => `<button class="linkish" type="button" data-tour="${id}">${esc(label)}</button>`;
  line.innerHTML = ids.length === 1 ? b(ids[0], t('Show me how')) : ids.length ? `<span>${esc(t('Show me how:'))}</span> ${ids.map(id => b(id, t(TOURS[id].title))).join(' ')}` : '';
}
// The guides in the footer are pages of their own (tools/guides), one set for each language.
const paintGuides = () => document.querySelectorAll('#foot-guides a').forEach(a => a.setAttribute('href', (getLang() === 'en' ? '' : `${getLang()}/`) + a.getAttribute('href').replace(/^(tr|ar)\//, '')));
onLang.push(paintGuides); paintGuides();
onLang.push(paintToolTours, showNavLink, () => { if (!document.querySelector('[data-view=data]').hidden) showData(); });   // and route(), whenever another page opens
// A tour shows the example for its data type; whatever you had there comes back when it closes.
const tour = initTour({
  t, esc, selectTab: k => selectTab(k),
  ready: T => (T.tool ? practice.ready() : Boolean(lastFit && !lastFit.preview)),
  failed: T => (T.tool ? practice.failed() : engineState().phase === 'error'),
  // T: a tour from tours.js. The plots start from the default look, so a tour never shows what you have switched off.
  openExample: T => {
    if (T.tool) { if (toolAt() !== T.at) location.hash = TOOL_AT[T.at]; (T.at === 'data' && signedOut() ? $('data-gate') : toursLine()).after($('practice')); practice.open(T.tool); return; }
    const k = T.scn, own = ['scn', 'tab', 'plot', 'figure', 'cloud', 'auto', 'customOpen', 'looCustomOpen', 'moreCustomOpen'];
    tourSaved = { ...Object.fromEntries(own.map(x => [x, st[x]])), k, data: st.data[k], model: st.model[k], pick: more.picked() };
    if (st.cloud?.[k]) { st.cloud = { ...st.cloud }; delete st.cloud[k]; }   // "Save changes" must not put the example over your saved analysis
    Object.assign(st, { tab: T.tab || 'summary', plot: { ...PLOT_DEFAULTS, plot_lang: st.plot.plot_lang }, figure: { ...st.figure, panels: [] }, auto: true });
    if (location.hash !== '#analyze') location.hash = 'analyze';
    more.choose(T.more || null); more.reset(); figure.reset();
    const m = st.model[k] = { ...defaultsFor(k), use_sub: Boolean(T.sub), use_cov: Boolean(T.cov) };
    if (T.data) { st.data[k] = clone(TABLES[T.data].rows); Object.assign(m.labels, TABLES[T.data].labels); } else applyExample(k);
    setScenario(k);
  },
  part: to => practice.part(to),   // all studies or one outcome, in a tour's copy of the extraction table
  openPanel: () => { st.customOpen = st.looCustomOpen = st.moreCustomOpen = true; syncCustomToggles(); more.panel(); },
  // The figure of a tour: none, or two published examples.
  figure: want => {
    const n = want === 'two' ? 2 : 0; if (st.figure.panels.length === n) return;
    const p = figure.now(); if (n && !p) return;
    const B = TABLES.bcg, bcg = { title: B.labels.xlab, scn: 'binary', rows: clone(B.rows), model: { ...defaultsFor('binary'), labels: { ...B.labels } }, axis: {} };
    st.figure.panels = n ? [p, bcg] : []; figure.reset();
  },
  restore: () => {
    if (practice.on) { practice.close(); }
    if (!tourSaved) return;
    const { k, data, model, pick, ...own } = tourSaved; tourSaved = null;
    Object.assign(st, own); st.data[k] = data; st.model[k] = model;
    more.choose(pick); more.reset(); figure.reset(); setScenario(st.scn);
  },
});
// "Show me how", beside the tabs: the tour of the tab that is open.
function paintTourHere() {
  const id = tourFor(st.tab, st.scn, more.picked()), b = $('tour-here');
  b.hidden = !id; b.dataset.tour = id || '';
  b.textContent = t(id === st.scn ? 'Take the tour' : 'Show me how');
}
onLang.push(paintTourHere);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tour]');
  if (b) { e.preventDefault(); tour.start(b.dataset.tour, b); }
});

// ---------------------------------------------------------------- tabs
const PAIR_TABS = ['summary', 'forest', 'funnel', 'loo', 'more', 'code', 'export'];
const NET_TABS = ['summary', 'netgraph', 'forest', 'league', 'split', 'code', 'export'];
const ALL_TABS = [...new Set([...PAIR_TABS, ...NET_TABS])];
const tabList = () => (isNet() ? NET_TABS : PAIR_TABS);
// Show the tabs this kind of analysis has, in its order.
function syncTabs() {
  const list = tabList(), bar = $('res-tabs');
  ALL_TABS.forEach(k => { $(`t-${k}`).hidden = !list.includes(k); });
  list.forEach(k => bar.appendChild($(`t-${k}`)));
  // A network's forest plot has no customise panel (netmeta draws it with its own settings).
  $('b-custom').hidden = isNet();
  $('custom').hidden = isNet();
  $('forest-look').hidden = !isNet();
}
function selectTab(t) {
  if (!tabList().includes(t)) t = 'summary';
  st.tab = t;
  ALL_TABS.forEach(k => {
    const b = $(`t-${k}`), p = $(`p-${k}`), on = k === t;
    b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; p.hidden = !on;
  });
  paintTourHere(); renderVisiblePlot();
}
$('res-tabs').addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) selectTab(b.id.slice(2)); });
$('res-tabs').addEventListener('keydown', e => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const fwd = (e.key === 'ArrowRight') !== isRTL();
  const L = tabList(), i = L.indexOf(st.tab), n = L[(i + (fwd ? 1 : L.length - 1)) % L.length];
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
  // The plot is scaled to the width of its panel, so all of it is always in view;
  // "Full size" (or a click on the plot) opens it larger, with zoom.
  host.replaceChildren(document.importNode(svg, true));
  const plate = host.closest('.plate');
  // The sheet around the plot has the plot's own page colour.
  if (plate) plate.style.background = pageColour(svg);
  if (plate && !plate.querySelector('.plate-zoom')) plate.insertAdjacentHTML('afterbegin', zoomBtn());
  return ser;
}
const zoomBtn = () => `<button type="button" class="plate-zoom" title="${esc(t('Open the plot full size, with zoom'))}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9"/></svg><span>${esc(t('Full size'))}</span></button>`;
// Redraw the button labels in a new language.
onLang.push(() => document.querySelectorAll('.plate-zoom').forEach(b => b.outerHTML = zoomBtn()));
initViewer({ t });
function plotPlaceholder(host, t) { host.innerHTML = `<p class="ph">${esc(t)}</p>`; }

async function renderVisiblePlot() {
  $('fig').hidden = isNet();
  if (!lastFit || lastFit.preview) return;
  if (Boolean(lastFit.net) !== isNet()) return;
  const t = st.tab;
  if (t === 'forest' && dirty.forest) await drawForest();
  else if (t === 'funnel' && dirty.funnel) await drawFunnel();
  else if (t === 'loo' && dirty.loo) await drawLoo();
  else if (t === 'more' && dirty.more) { dirty.more = false; await more.render(); }
  else if (t === 'netgraph' && dirty.netgraph) await drawNetgraph();
  else if (t === 'league') drawLeague();
  else if (t === 'split' && dirty.split) await drawSplit();
  else if (t === 'summary' && dirty.forest) { /* warm the most-used plot quietly */ drawForest(true); }
}
async function drawForest(quiet = false) {
  dirty.forest = false;
  const host = $('forest-host');
  if (!quiet) host.closest('.plate').classList.add('stale');
  const call = isNet() ? netForestCode(cfg()) : forestCode(cfg());
  const gg = !isNet() && st.plot.layout === 'ggplot';   // drawn by ggplot2, which gives its own size
  const r = await (gg ? panelSVG(call) : forestSVG(call));
  host.closest('.plate').classList.remove('stale');
  if (!lastFit) return;   // the result went away while R was drawing
  if (!r.ok) { plotPlaceholder(host, t('R could not draw the forest plot: {error}', { error: r.error })); $('forest-meta').textContent = ''; plots.forest = null; return; }
  plots.forest = { svg: mountSVG(host, r.value, r.size, t('Forest plot')), size: r.size, call: r.call || call };
  $('forest-meta').textContent = t(gg ? '{w} × {h} in, drawn with ggplot2' : isNet() && netColour(st.plot) ? '{w} × {h} in' : '{w} × {h} in, sized by meta', { w: r.size.w.toFixed(1), h: r.size.h.toFixed(1) });
}
// ---- network plots and tables
async function drawNetgraph() {
  dirty.netgraph = false;
  const f = lastFit, host = $('netgraph-host');
  $('netgraph-text').innerHTML = articleBox(netgraphText(f, wordsFor(f)));
  const call = netgraphCode(cfg(), rows());
  const r = await plotSVG(call, 7, 6.2);
  if (!r.ok) { plotPlaceholder(host, t('R could not draw the network graph: {error}', { error: r.error })); plots.netgraph = null; return; }
  plots.netgraph = { svg: mountSVG(host, r.value, r.size, t('Network graph')), size: r.size, call };
  $('netgraph-read').innerHTML = (netColour(st.plot) ? t('Each circle is a treatment; each solid line joins two treatments compared head-to-head, and is thicker the more studies compare them. Lines to {ref}, the reference, have the colour of the other treatment; the rest are grey.', { ref: ltr(esc(f.reference)) }) +
    ' ' + t(st.plot.net_dashes ? 'A dashed line joins two treatments that are compared only indirectly, through the rest of the network.' : 'Treatments with no line between them are compared only indirectly, through the rest of the network.') : t('Each point is a treatment; each line joins two treatments compared head-to-head, and is thicker the more studies compare them. The numbers on the lines are those study counts. Treatments with no line between them are compared only indirectly, through the rest of the network.')) +
    ' ' + t(f.d > 1 ? 'The network has {k} studies, {m} pairwise comparisons and {d} different designs.' : 'The network has {k} studies and {m} pairwise comparisons.', { k: f.k, m: f.m, d: f.d });
}
function drawLeague() {
  const f = lastFit; if (!f?.league) return;
  const L = f.league, n = L.trts.length;
  const cell = (i, j) => (Array.isArray(L.cells[0]) ? L.cells[i][j] : L.cells[i + j * n]);
  const head = `<thead><tr><th></th>${L.trts.map(x => `<th scope="col">${ltr(esc(x))}</th>`).join('')}</tr></thead>`;
  const body = L.trts.map((r, i) => `<tr><th scope="row">${ltr(esc(r))}</th>${L.trts.map((c, j) => i === j ? `<td class="diag">${ltr(esc(r))}</td>` : `<td class="${i > j ? 'lo' : 'up'}">${ltr(esc(String(cell(i, j) ?? '').replace(/\s+/g, ' ')))}</td>`).join('')}</tr>`).join('');
  $('league-table').innerHTML = head + `<tbody>${body}</tbody>`;
  $('league-text').innerHTML = articleBox(leagueText(f, wordsFor(f)));
  $('league-read').innerHTML = t('Every pair of treatments ({measure}, 95% CI). <b>Below the diagonal:</b> estimates from the whole network, each the treatment in its column against the treatment in its row. <b>Above the diagonal:</b> direct estimates from head-to-head studies only, each the treatment in its row against the treatment in its column; a dot means no study compared that pair directly.', { measure: smName(f.sm) });
}
async function drawSplit() {
  dirty.split = false;
  const f = lastFit, S = f.split, show = netShow(f);
  $('split-text').innerHTML = articleBox(splitText(f, wordsFor(f)));
  if (!S || !S.comparison?.length) {
    $('split-read').innerHTML = t('No comparison has both direct and indirect evidence, so there is nothing to split. That happens when the network has no closed loops.');
    $('split-table').innerHTML = ''; plotPlaceholder($('split-host'), t('No plot: no comparison has both kinds of evidence.')); plots.split = null; return;
  }
  const H = [t('Comparison'), t('Studies'), t('Direct'), t('Indirect'), t('p (difference)')].map(esc);
  const flag = S.p.map(p => p != null && p < 0.05);
  $('split-table').innerHTML = `<thead><tr>${H.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>` + S.comparison.map((c, i) =>
    `<tr${flag[i] ? ' class="warn-row"' : ''}><td data-l="${H[0]}">${ltr(esc(c.split(S.sep || ':').join(' vs ')))}</td><td data-l="${H[1]}">${S.k[i]}</td><td data-l="${H[2]}">${ltr(`${show(S.direct[i])} [${show(S.direct_lower[i])}; ${show(S.direct_upper[i])}]`)}</td><td data-l="${H[3]}">${ltr(`${show(S.indirect[i])} [${show(S.indirect_lower[i])}; ${show(S.indirect_upper[i])}]`)}</td><td data-l="${H[4]}">${ltr(fmtP(S.p[i]))}</td></tr>`).join('') + '</tbody>';
  const nBad = flag.filter(Boolean).length;
  $('split-read').innerHTML = t('Node-splitting compares, for each pair of treatments, the estimate from studies that compared them directly with the estimate the rest of the network implies.') + ' ' +
    (nBad ? t(nBad === 1 ? '<b>1 comparison</b> shows a difference at p < 0.05 (highlighted), a sign of inconsistency worth discussing.' : '<b>{n} comparisons</b> show a difference at p < 0.05 (highlighted), a sign of inconsistency worth discussing.', { n: nBad }) : t('No comparison shows a clear difference between direct and indirect evidence.'));
  const call = netsplitForestCode(cfg());
  const r = await forestSVG(call);
  if (!r.ok) { plotPlaceholder($('split-host'), t('R could not draw the plot: {error}', { error: r.error })); plots.split = null; return; }
  plots.split = { svg: mountSVG($('split-host'), r.value, r.size, t('Direct and indirect estimates')), size: r.size, call };
}
const BIAS_TEST = { Egger: 'Egger’s test', Harbord: 'Harbord’s test', Pustejovsky: 'Pustejovsky’s test' };
async function drawFunnel() {
  dirty.funnel = false;
  const host = $('funnel-host');
  const call = funnelCode(cfg()), sm = lastFit.sm, test = biasMethod(st.scn, sm);
  const [r, eg] = [await plotSVG(call, 7, 5.6), test ? await runR(`pooled_bias(m, "${test}")`) : null];
  if (!lastFit) return;
  if (!r.ok) { plotPlaceholder(host, t('R could not draw the funnel plot: {error}', { error: r.error })); plots.funnel = null; }
  else plots.funnel = { svg: mountSVG(host, r.value, r.size, t('Funnel plot')), size: r.size, call };
  $('funnel-text').innerHTML = '';
  if (!test) { $('egger').innerHTML = `<h3 class="h3">${esc(t('Egger’s test'))}</h3><p class="readout">${t(sm === 'COR' ? 'Pooled does not run a funnel plot test on untransformed correlations, because the standard error of a correlation depends on the correlation itself. Choose Fisher’s z as the effect measure to run it.' : 'Pooled does not run a funnel plot test on odds ratios taken from papers. Egger’s test can show asymmetry that is not real for odds ratios, and the tests made for them need the number of events in each group.')}</p>`; return; }
  const E = eg.ok ? eg.value : { error: eg.error }, name = t(BIAS_TEST[test]);
  const why = { Harbord: 'For odds ratios Pooled uses this test, because Egger’s test can show asymmetry that is not real.', Pustejovsky: 'For standardised mean differences Pooled uses this test, because Egger’s test can show asymmetry that is not real.' }[test];
  $('funnel-text').innerHTML = E.error ? '' : articleBox(biasText(E, name, wordsFor(lastFit)));
  $('egger').innerHTML = `<h3 class="h3">${esc(name)}</h3><p class="readout">${E.error ? esc(t('R could not run the funnel plot test: {error}', { error: E.error })) : E.ran
    ? `${t('<b>{test}:</b> bias {bias} (SE {se}), {stats}.', { test: name, bias: fmt(E.bias), se: fmt(E.se_bias), stats: `t = ${fmt(E.stat)}, df = ${E.df}, ${pExact(E.p)}` })} ${t(E.p < 0.1 ? 'The funnel plot looks asymmetric; consider small-study effects and publication bias in your discussion.' : 'No clear evidence of funnel plot asymmetry.')}${why ? ' ' + t(why) : ''}`
    : t('{test} is not run with {k} studies. The Cochrane Handbook advises at least 10, because with fewer the test cannot tell chance from real asymmetry.', { test: name, k: E.k })}</p>`;
}
async function drawLoo() {
  dirty.loo = false;
  const m = cur();
  const r = await runR(`${looCode(cfg())}\nm.inf <<- m.inf\npooled_loo(m.inf, m)`);
  if (!lastFit) return;
  $('loo-text').innerHTML = '';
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
    (single(f) ? '' : flips.length ? t(flips.length === 1
      ? (base ? 'Leaving out <b>{studies}</b> makes the pooled result no longer statistically significant, so the conclusion depends on that study.' : 'Leaving out <b>{studies}</b> makes the pooled result statistically significant, so the conclusion depends on that study.')
      : (base ? 'Leaving out any one of these studies on its own makes the pooled result no longer statistically significant: <b>{studies}</b>. The conclusion depends on each of them.' : 'Leaving out any one of these studies on its own makes the pooled result statistically significant: <b>{studies}</b>. The conclusion depends on each of them.'),
    { studies: new Intl.ListFormat(getLang(), { type: 'conjunction' }).format(flips.map(esc)) }) : t('No single study changes whether the result is statistically significant.'));
  $('loo-text').innerHTML = articleBox(looText([Math.min(...n), Math.max(...n)], flips, base, wordsFor(f)));
  const H = [t('Omitting'), smName(f.sm), t('95% CI'), 'p', 'I²', 'τ²'].map(esc), withP = looHasP(f);   // one group has no p value
  const td = (j, v) => `<td data-l="${H[j]}">${v}</td>`;
  $('loo-table').innerHTML = `<thead><tr>${H.filter((_, j) => j !== 3 || withP).map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>` +
    L.studlab.map((s, i) => `<tr${i === k ? ' class="pooled"' : ''}>${td(0, i === k ? esc(t('None (all studies)')) : ltr(esc(strip(s))))}${td(1, show(L.est[i]))}${td(2, ltr(`[${show(L.lower[i])}; ${show(L.upper[i])}]`))}${withP ? td(3, ltr(fmtP(L.p[i]))) : ''}${td(4, L.I2[i] == null ? '' : ltr(fmt(L.I2[i] * 100, 1) + '%'))}${td(5, L.tau2[i] == null ? '' : fmt(L.tau2[i], 4))}</tr>`).join('') + '</tbody>';
  const call = looForestCode(cfg());
  const p = await forestSVG(call);
  if (!lastFit) return;
  if (!p.ok) { plotPlaceholder($('loo-host'), t('R could not draw the plot: {error}', { error: p.error })); $('loo-meta').textContent = ''; plots.loo = null; return; }
  plots.loo = { svg: mountSVG($('loo-host'), p.value, p.size, t('Leave-one-out forest plot')), size: p.size, call: `${looCode(cfg())}\n${call}` };
  $('loo-meta').textContent = t('{w} × {h} in, sized by meta', { w: p.size.w.toFixed(1), h: p.size.h.toFixed(1) });
}

// ---------------------------------------------------------------- customise panel
const COLOR_KEYS = [['col_paper', 'Background'], ['col_ink', 'Text'], ['col_mute', 'Axis and small print'], ['col_square', 'Study squares'], ['col_square_lines', 'Square borders'], ['col_study', 'Confidence interval lines'], ['col_diamond', 'Summary diamond'], ['col_diamond_lines', 'Diamond border'], ['col_predict', 'Prediction interval']];
const GROUPS = [
  { id: 'theme', title: 'Theme', keys: [] },
  { id: 'data', title: 'Data shown', keys: ['show_events', 'show_total', 'show_sd', 'show_effect', 'show_wcol', 'show_het', 'test_overall', 'show_subtest'] },
  { id: 'layout', title: 'Layout', keys: ['layout', 'sort', 'show_weights'] },
  { id: 'text', title: 'Text', keys: ['font', 'fontsize', 'fs_heading'] },
  { id: 'colours', title: 'Colours', keys: COLOR_KEYS.map(c => c[0]) },
  { id: 'shapes', title: 'Shapes and spacing', keys: ['squaresize', 'lwd', 'spacing', 'plotwidth', 'colgap', 'plain'] },
  { id: 'axis', title: 'Axis', keys: ['xlim_lo', 'xlim_hi', 'at', 'ref'] },
  { id: 'numbers', title: 'Numbers', keys: ['digits', 'digits_pval'] },
  { id: 'advanced', title: 'Advanced', keys: ['extra'] },
];
const rng = (k, label, min, max, step, unit = '') => `<label class="f"><span>${t(label)}</span><div class="rng"><input type="range" id="p-${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${esc(st.plot[k])}"><output for="p-${k}">${esc(st.plot[k])}${unit}</output></div></label>`;
const chk = (k, label) => `<label class="chk"><input type="checkbox" id="p-${k}" data-k="${k}"${st.plot[k] ? ' checked' : ''}> ${t(label)}</label>`;
const txt = (k, label, ph = '') => `<label class="f"><span>${t(label)}</span><input type="text" id="p-${k}" data-k="${k}" value="${esc(st.plot[k])}" placeholder="${esc(t(ph))}" autocomplete="off"></label>`;
const sel = (k, label, pairs) => `<label class="f"><span>${t(label)}</span><select id="p-${k}" data-k="${k}">${opt(pairs, st.plot[k])}</select></label>`;
const hint = s => `<p class="hint" style="margin:0">${t(s)}</p>`;
// Under the axis settings: says when some of them cannot be drawn and are left out.
const AXIS_NOTE = { ratio: 'A ratio is always above 0, so axis values of 0 or less are not used.', proportion: 'A proportion lies between 0 and 1, so axis values outside that are not used.', correlation: 'A correlation lies between -1 and 1, so axis values outside that are not used.', rate: 'A rate is never below 0, so axis values below 0 are not used.', order: 'Axis from must be smaller than Axis to, so R chooses the axis itself.' };
const axisNote = pre => { const u = axisOf(st.plot, cur().sm, pre).unused; return u ? t(AXIS_NOTE[u]) : ''; };
const axisHint = pre => `<p class="hint" id="${pre}axis-note" style="margin:0"${axisNote(pre) ? '' : ' hidden'}>${axisNote(pre)}</p>`;
function refreshAxisNotes() { for (const pre of ['', 'loo_', 'cum_']) { const e = $(`${pre}axis-note`); if (e) { e.textContent = axisNote(pre); e.hidden = !e.textContent; } } }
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
// The plots under More analyses. The cumulative plot has the settings of the leave-one-out plot.
const CUM_GROUPS = LOO_GROUPS.map(g => ({ ...g, id: g.id.replace('loo-', 'cum-'), keys: g.keys.map(k => k.replace('loo_', 'cum_')) }));
const MORE_GROUPS = {
  cum: CUM_GROUPS,
  tf: [
    { id: 'tf-points', title: 'Points', keys: ['tf_col', 'tf_col_fill', 'tf_pch', 'tf_cex', 'tf_studlab'] },
    { id: 'tf-plot', title: 'Background and text', keys: ['tf_contour', 'tf_text'] },
  ],
  reg: [
    { id: 'bub-points', title: 'Bubbles', keys: ['bub_col', 'bub_max', 'bub_studlab', 'bub_pos', 'bub_labsize'] },
    { id: 'bub-lines', title: 'Lines', keys: ['bub_regline', 'bub_col_line', 'bub_lwd', 'bub_ref'] },
    { id: 'bub-axis', title: 'Axis', keys: ['bub_ylab', 'bub_xlim_lo', 'bub_xlim_hi', 'bub_ylim_lo', 'bub_ylim_hi', 'bub_text'] },
  ],
  tsa: [
    { id: 'tsa-colours', title: 'Colours', keys: ['tsa_col_z', 'tsa_col_bound', 'tsa_col_naive'] },
    { id: 'tsa-text', title: 'Lines and text', keys: ['tsa_lwd', 'tsa_text', 'tsa_head', 'tsa_note'] },
  ],
  bau: [
    { id: 'bau-points', title: 'Points', keys: ['bau_col', 'bau_pch', 'bau_cex', 'bau_names', 'bau_labsize'] },
    { id: 'bau-plot', title: 'Background and text', keys: ['bau_grid', 'bau_text'] },
  ],
  gal: [
    { id: 'gal-points', title: 'Points', keys: ['gal_col', 'gal_pch', 'gal_cex', 'gal_names', 'gal_labsize'] },
    { id: 'gal-plot', title: 'Lines and text', keys: ['gal_band', 'gal_text'] },
  ],
  lab: [
    { id: 'lab-points', title: 'Bubbles', keys: ['lab_col', 'lab_cex', 'lab_studlab', 'lab_labsize'] },
    { id: 'lab-lines', title: 'Lines and text', keys: ['lab_col_line', 'lab_lwd', 'lab_ref', 'lab_text'] },
  ],
};
const col = (k, l) => `<label class="col"><span>${t(l)}</span><input type="color" id="p-${k}" data-k="${k}" value="${esc(st.plot[k])}"></label>`;
// The settings of a forest plot of results: leave-one-out (loo) or cumulative (cum).
function resultsCustom(w, o) {
  const p = st.plot, m = cur(), k = x => `${w}_${x}`;
  const body = {
    rows: sel(k('sort'), 'Study order', o.sort) +
      sel(k('type'), 'Marker', [['square', 'Squares'], ['diamond', 'Diamonds']]) +
      (m.prediction && m.random ? chk(k('prediction'), 'Prediction intervals') : hint('Turn on the prediction interval in Model to show it here.')),
    cols: txt(k('smlab'), 'Title above the estimates', o.title) +
      `<fieldset class="f"><legend>${t('Columns on the right')}</legend><div class="chk-grid">${looHasP(cfg()) ? chk(k('show_pval'), 'p value') : ''}${chk(k('show_I2'), 'I²')}${chk(k('show_tau2'), 'τ²')}${chk(k('show_tau'), 'τ')}</div></fieldset>`,
    text: sel(k('font'), 'Font', [['sans', 'Sans serif (Helvetica)'], ['serif', 'Serif (Times)'], ['mono', 'Monospace (Courier)']]) +
      rng(k('fontsize'), 'Text size', 7, 20, 0.5, ' pt') + sel(k('digits'), 'Decimals', [0, 1, 2, 3, 4].map(n => [n, String(n)])),
    colours: LOO_COLOURS.map(([x, l]) => col(x.replace('loo', w), l)).join('') +
      `<button class="btn sm" type="button" id="b-${w}-match">${t('Match the forest plot')}</button>${hint('Copies the forest plot’s colours, font, text size and decimals.')}`,
    shapes: rng(k('squaresize'), 'Marker size', 0.3, 1.5, 0.01) + rng(k('lwd'), 'Line width', 0.5, 3, 0.25) + rng(k('spacing'), 'Row spacing', 0.8, 2, 0.05) + rng(k('plotwidth'), 'Plot width', 4, 16, 0.5, ' cm'),
    axis: `<div class="two">${txt(k('xlim_lo'), 'Axis from', 'auto')}${txt(k('xlim_hi'), 'Axis to', 'auto')}</div>` + txt(k('at'), 'Tick marks', 'e.g. 0.5, 0.75, 1') + txt(k('ref'), 'No-effect line at', RATIO.has(m.sm) ? '1' : '0') + axisHint(k('')),
    advanced: `<label class="f"><span>${t('Extra forest() arguments')}</span><textarea id="p-${k('extra')}" data-k="${k('extra')}" rows="3" dir="ltr" placeholder='${o.eg}'>${esc(p[k('extra')])}</textarea></label>${hint(o.added)}`,
  };
  return (w === 'cum' ? CUM_GROUPS : LOO_GROUPS).map((g, i) => groupHTML(g, i, body[g.id.slice(4)])).join('');
}
function renderLooCustom() {
  $('loo-custom').innerHTML = resultsCustom('loo', { sort: [['entered', 'As entered'], ['loo', 'By pooled estimate'], ['effect', 'By study effect'], ['precision', 'By precision']], title: 'Leave-One-Out Meta-Analysis', eg: 'e.g. leftlabs = c("Omitted study")', added: 'Added to the leave-one-out forest() call as written.' });
}
const SHAPES = [[21, 'Circle'], [22, 'Square'], [23, 'Diamond'], [24, 'Triangle']];
// The panel beside the plot of one of the more analyses.
function moreCustom(kind) {
  const m = cur();
  if (kind === 'cum') return resultsCustom('cum', { sort: [['entered', 'As entered'], ['precision', 'Most precise first'], ...(m.use_cov ? [['cov', t('By {covariate}, lowest first', { covariate: m.labels.cov || t('the covariate') })]] : [])], title: 'Cumulative Meta-Analysis', eg: 'e.g. leftlabs = c("Study added")', added: 'Added to the cumulative forest() call as written.' });
  const two = (k, l) => `<div class="two">${txt(k + '_lo', l[0], 'auto')}${txt(k + '_hi', l[1], 'auto')}</div>`;
  const body = {
    'tf-points': col('tf_col', 'Point colour') + col('tf_col_fill', 'Colour of the added studies') + sel('tf_pch', 'Point shape', SHAPES) + rng('tf_cex', 'Point size', 0.5, 3, 0.1) + chk('tf_studlab', 'Label studies'),
    'tf-plot': chk('tf_contour', 'Contour-enhanced (90, 95, 99%)') + rng('tf_text', 'Size of the axis text', 0.6, 2, 0.1, '×'),
    'bub-points': col('bub_col', 'Bubble colour') + rng('bub_max', 'Largest bubble', 2, 12, 0.5) + chk('bub_studlab', 'Label studies') + sel('bub_pos', 'Place of the labels', [[2, 'Left'], [3, 'Above'], [4, 'Right'], [1, 'Below']]) + rng('bub_labsize', 'Size of the labels', 0.4, 1.5, 0.1, '×'),
    'bub-lines': chk('bub_regline', 'Regression line') + col('bub_col_line', 'Colour of the regression line') + rng('bub_lwd', 'Line width', 0.5, 5, 0.5) + chk('bub_ref', 'No-effect line'),
    'bub-axis': txt('bub_ylab', 'Label of the vertical axis', smName(m.sm)) + two('bub_xlim', ['Horizontal axis from', 'Horizontal axis to']) + two('bub_ylim', ['Vertical axis from', 'Vertical axis to']) + rng('bub_text', 'Size of the axis text', 0.6, 2, 0.1, '×'),
    'tsa-colours': col('tsa_col_z', 'Z-curve') + col('tsa_col_bound', 'Monitoring boundaries') + col('tsa_col_naive', 'Conventional limits'),
    'tsa-text': rng('tsa_lwd', 'Width of the Z-curve', 0.25, 2, 0.25) + rng('tsa_text', 'Text size', 0.6, 1.6, 0.1, '×') + chk('tsa_head', 'Result above the plot') + chk('tsa_note', 'Settings below the plot'),
    'bau-points': col('bau_col', 'Point colour') + sel('bau_pch', 'Point shape', SHAPES) + rng('bau_cex', 'Point size', 0.5, 3, 0.1) + sel('bau_names', 'Label studies', [['most', 'Only those that stand out'], ['all', 'All studies'], ['none', 'No studies']]) + rng('bau_labsize', 'Size of the labels', 0.4, 1.5, 0.1, '×'),
    'bau-plot': chk('bau_grid', 'Grid lines') + rng('bau_text', 'Size of the axis text', 0.6, 2, 0.1, '×'),
    'gal-points': col('gal_col', 'Point colour') + sel('gal_pch', 'Point shape', SHAPES) + rng('gal_cex', 'Point size', 0.5, 3, 0.1) + sel('gal_names', 'Label studies', [['outside', 'Only those outside the lines'], ['all', 'All studies'], ['none', 'No studies']]) + rng('gal_labsize', 'Size of the labels', 0.4, 1.5, 0.1, '×'),
    'gal-plot': chk('gal_band', '95% lines') + rng('gal_text', 'Size of the axis text', 0.6, 2, 0.1, '×'),
    'lab-points': col('lab_col', 'Bubble colour') + rng('lab_cex', 'Bubble size', 0.3, 2, 0.1, '×') + chk('lab_studlab', 'Label studies') + rng('lab_labsize', 'Size of the labels', 0.4, 1.5, 0.1, '×'),
    'lab-lines': col('lab_col_line', 'Colour of the pooled line') + rng('lab_lwd', 'Line width', 0.5, 5, 0.5) + chk('lab_ref', 'No-effect line') + rng('lab_text', 'Size of the axis text', 0.6, 2, 0.1, '×'),
  };
  return (MORE_GROUPS[kind] || []).map((g, i) => groupHTML(g, i, body[g.id])).join('');
}
// The columns and lines of the forest plot this data type has. Every theme follows them.
function dataHTML() {
  const { columns, lines } = dataChoices(st.scn, cur()), part = (title, list) => `<div role="group" aria-label="${esc(t(title))}" class="grp" style="padding:0">${hint(title)}${list.map(([k, l]) => chk(k, l)).join('')}</div>`;
  return part('Columns', columns) + part('Lines under the plot', lines);
}
function renderDataChoices() { const e = $('data-choices'); if (e && !isNet()) e.innerHTML = dataHTML(); }
function renderCustom() {
  const p = st.plot, gg = p.layout === 'ggplot';   // ggplot2 has no use for a few of the forest() settings
  const body = {
    theme: `<div class="themes">${Object.entries(THEMES).map(([k, th]) => `<button type="button" data-theme-k="${k}"><i style="background:${th.plot?.col_diamond || '#808080'}${th.plot?.col_paper ? `;box-shadow:0 0 0 3px ${th.plot.col_paper},0 0 0 4px var(--mute);margin-inline:5px 4px` : ''}"></i>${esc(t(th.name))}</button>`).join('')}</div>
      <div class="two"><button class="btn sm" type="button" id="b-theme-save">${t('Save theme')}</button><label class="btn sm file">${t('Load theme')}<input type="file" id="f-theme" accept=".json,application/json"></label></div>
      ${hint('A saved theme keeps every plot in your paper looking the same.')}`,
    data: `<div id="data-choices" class="grp" style="padding:0">${dataHTML()}</div>`,
    layout: sel('layout', 'Layout', [['meta', 'meta default'], ['RevMan5', 'RevMan 5'], ['JAMA', 'JAMA'], ['ggplot', 'ggplot2']]) +
      sel('sort', 'Study order', [['entered', 'As entered'], ['effect', 'By effect size'], ['weight', 'By weight'], ['se', 'By standard error'], ['name', 'By study name']]) +
      chk('show_weights', 'Size squares by weight'),
    text: `<label class="f"><span>${t(gg ? 'Axis label' : 'Summary label (column heading)')}</span><input type="text" id="p-smlab" value="${esc(cur().labels.smlab || '')}" placeholder="${esc(smName(cur().sm))}" autocomplete="off"></label>` +
      sel('font', 'Font', [['sans', 'Sans serif (Helvetica)'], ['serif', 'Serif (Times)'], ['mono', 'Monospace (Courier)']]) +
      rng('fontsize', 'Text size', 7, 20, 0.5, ' pt') + (gg ? '' : rng('fs_heading', 'Heading size', 7, 20, 0.5, ' pt')),
    colours: COLOR_KEYS.filter(([k]) => !(gg && /_lines$/.test(k))).map(([k, l]) => `<label class="col"><span>${t(l)}</span><input type="color" id="p-${k}" data-k="${k}" value="${esc(p[k])}"></label>`).join(''),
    shapes: rng('squaresize', 'Square size', 0.3, 1.5, 0.01) + rng('lwd', 'Line width', 0.5, 3, 0.25) + rng('spacing', 'Row spacing', 0.8, 2, 0.05) + rng('plotwidth', 'Plot width', 4, 16, 0.5, ' cm') + (gg ? chk('plain', 'Plain style: thin lines, names not bold') : rng('colgap', 'Column gap', 0.1, 2, 0.1, ' cm')),
    axis: `<div class="two">${txt('xlim_lo', 'Axis from', 'auto')}${txt('xlim_hi', 'Axis to', 'auto')}</div>` + txt('at', 'Tick marks', 'e.g. 0.25, 0.5, 1, 2') + txt('ref', 'No-effect line at', RATIO.has(cur().sm) ? '1' : '0') + axisHint(''),
    numbers: `<div class="two">${sel('digits', 'Decimals', [0, 1, 2, 3, 4].map(n => [n, String(n)]))}${sel('digits_pval', 'p value decimals', [1, 2, 3, 4, 5].map(n => [n, String(n)]))}</div>`,
    advanced: `<label class="f"><span>${t('Extra forest() arguments')}</span><textarea id="p-extra" data-k="extra" rows="3" dir="ltr" placeholder='e.g. leftcols = c("studlab", "effect", "ci")'>${esc(p.extra)}</textarea></label>${hint('Added to the forest() call as written; see the meta documentation for all 283 arguments.')}`,
  };
  $('custom').innerHTML = GROUPS.filter(g => !(gg && g.id === 'advanced')).map((g, i) => groupHTML(g, i, body[g.id], g.keys.length > 0)).join('');
  $('funnel-custom').innerHTML = `<details open><summary>${t('Funnel plot')}</summary><div class="grp">${chk('funnel_contour', 'Contour-enhanced (90, 95, 99%)')}${chk('funnel_studlab', 'Label studies')}<label class="col"><span>${t('Point colour')}</span><input type="color" id="p-funnel_col" data-k="funnel_col" value="${esc(p.funnel_col)}"></label>${sel('funnel_pch', 'Point shape', SHAPES)}${rng('funnel_cex', 'Point size', 0.5, 3, 0.1)}<button type="button" class="reset" data-reset="funnel">${t('Reset funnel plot')}</button></div></details>`;
  renderLooCustom(); renderNetLook(); more.panel();
}
// The network plots have two looks, chosen above any of them; what the graph shows is chosen above the graph.
const NET_LOOKS = [['meta', 'Plain', '#8c1c24'], ['colour', 'Colourful', 'linear-gradient(90deg,#1d4ed8 34%,#d97706 34% 67%,#059669 67%)']];
function renderNetLook() {
  const looks = `<div class="themes" role="group" aria-label="${esc(t('Theme'))}"><span>${esc(t('Theme'))}</span>${NET_LOOKS.map(([k, l, c]) => `<button type="button" data-net-look="${k}" aria-pressed="${netColour(st.plot) === (k === 'colour')}"><i style="background:${c}"></i>${esc(t(l))}</button>`).join('')}</div>`;
  for (const k of ['netgraph', 'forest', 'split']) $(`${k}-look`).innerHTML = looks + (k === 'netgraph' ? chk('net_n', 'People in each treatment (n)') + (netColour(st.plot) ? chk('net_dashes', 'Dashed lines for indirect comparisons') : '') : '');
}
const replot = debounce(() => { refreshAxisNotes(); markDirty(); renderCode(); persist(); if (st.tab === 'more' && $('more-custom')) { dirty.more = false; more.restyle(); } else renderVisiblePlot(); figure.restyle(); }, 350);
// Several outcomes in one figure: a copy of the analysis on screen becomes a panel.
const figure = initFigure({
  $, t, esc, toast, persist, smName, mountSVG, ensurePackages, panelSVG, saveFile, figure: () => st.figure, plot: () => st.plot,
  current: () => (isNet() || !clean.ok || !lastFit || lastFit.preview ? null : { title: (cur().labels.xlab || '').trim(), scn: st.scn, rows: clean.rows, model: cur(), axis: Object.fromEntries(FIG_AXIS.map(k => [k, st.plot[k]])) }),
  downloadPlot: (...a) => downloadPlot(...a),
});
onLang.push(() => figure.relabel());
const unitOf = k => (/(plotwidth|colgap)/.test(k) ? ' cm' : /fontsize|fs_/.test(k) ? ' pt' : /_(text|labsize)$/.test(k) ? '×' : '');
function onPlotInput(e) {
  const t = e.target;
  if (t.id === 'p-smlab') { cur().labels.smlab = t.value; replot(); return; }
  const k = t.dataset.k; if (!k) return;
  let v = t.type === 'checkbox' ? t.checked : t.value;
  if (t.type === 'range' || ['digits', 'digits_pval', 'funnel_pch', 'loo_digits', 'cum_digits', 'tf_pch', 'bub_pos', 'bau_pch', 'gal_pch'].includes(k)) v = +v;
  if (k === 'layout') {
    if (v === st.plot.layout) return;
    const own = st.plot.plotwidth !== AUTO.plotwidth(st.plot);
    st.plot = relayout(st.plot, v); if (!own) st.plot.plotwidth = AUTO.plotwidth(st.plot);
    reopen(() => renderCustom()); $('p-layout').focus(); replot(); return;
  }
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
['custom', 'funnel-custom', 'loo-custom', 'more', 'netgraph-look', 'forest-look', 'split-look'].forEach(id => {
  $(id).addEventListener('input', onPlotInput);
  $(id).addEventListener('change', e => { if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') onPlotInput(e); });
  $(id).addEventListener('click', e => {
    const r = e.target.closest('[data-reset]');
    if (r) {
      const g = r.dataset.reset;
      const keys = g === 'funnel' ? Object.keys(PLOT_DEFAULTS).filter(k => k.startsWith('funnel_')) : [...GROUPS, ...LOO_GROUPS, ...Object.values(MORE_GROUPS).flat()].find(x => x.id === g).keys;
      if (g === 'layout') st.plot = relayout(st.plot, PLOT_DEFAULTS.layout);
      // On a page of another colour these plots go back to the theme, not to black on white; without it, they follow.
      const page = pageOf(st.plot), look = () => ({ ...Object.fromEntries(Object.entries(LOO_FROM_FOREST).map(([l, f]) => [l, st.plot[f]])), ...moreLook(st.plot) });
      const start = { ...startOf(st.plot.layout), ...(page && g !== 'funnel' && !GROUPS.some(x => x.id === g) ? look() : {}) };
      keys.forEach(k => { st.plot[k] = start[k]; });
      if (page && g === 'colours') Object.assign(st.plot, look());
      [...keys, ...(g === 'layout' ? ['plotwidth'] : [])].forEach(k => { if (AUTO[k]) st.plot[k] = AUTO[k](st.plot); });
      if (r.dataset.reset === 'text') cur().labels.smlab = '';
      reopen(() => renderCustom()); replot(); return;
    }
    const nl = e.target.closest('[data-net-look]');
    if (nl) { st.plot.net_look = nl.dataset.netLook; renderNetLook(); $(id).querySelector(`[data-net-look="${st.plot.net_look}"]`).focus(); replot(); return; }
    const th = e.target.closest('[data-theme-k]');
    if (th) {
      st.plot = applyTheme(st.plot, th.dataset.themeK);
      reopen(() => renderCustom()); replot(); toast(t('Theme: {name}', { name: t(THEMES[th.dataset.themeK].name) }));
    }
    if (e.target.id === 'b-loo-match') {
      for (const [l, f] of Object.entries(LOO_FROM_FOREST)) st.plot[l] = st.plot[f];
      reopen(() => renderCustom()); replot(); toast(t('Leave-one-out plot now matches the forest plot')); return;
    }
    if (e.target.id === 'b-cum-match') {
      for (const [c, f] of Object.entries(CUM_FROM_FOREST)) st.plot[c] = st.plot[f];
      reopen(() => renderCustom()); replot(); toast(t('The cumulative plot now matches the forest plot')); return;
    }
    if (e.target.closest('#b-more-custom')) { st.moreCustomOpen = !st.moreCustomOpen; persist(); more.panel(); return; }
    if (e.target.id === 'b-theme-save') {
      const diff = plotDiff(st.plot);
      saveFile('pooled-theme.json', JSON.stringify({ pooled_theme: 1, plot: diff }, null, 2), 'application/json');
    }
  });
  $(id).addEventListener('change', async e => {
    if (e.target.id !== 'f-theme') return;
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j || j.pooled_theme !== 1 || typeof j.plot !== 'object') throw 0;
      const safe = { ...dataOf(st.plot), ...cleanPlot(j.plot) };   // what the file does not name about the data stays yours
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
  const vv = engineVersions();
  return fullScript(st.scn, v, cfg(), vv && isNet() ? { ...vv, netmeta: lastFit?.net ? lastFit.version : '' } : vv);
}
function renderCode() { $('code').innerHTML = highlightR(currentScript()); }
$('b-copy').addEventListener('click', () => copyText(currentScript()));
$('b-dl-r').addEventListener('click', () => saveFile('pooled-analysis.R', currentScript(), 'text/plain', 'pooled-analysis.R.txt'));

// ---------------------------------------------------------------- export
function renderExport() {
  const row = (title, sub, btns) => `<div class="ex-row"><div><b>${t(title)}</b><span>${t(sub)}</span></div><div class="tools">${btns}</div></div>`;
  const b = (act, l) => `<button class="btn sm" type="button" data-ex="${act}">${t(l)}</button>`;
  const plotBtns = k => b(`${k}:png`, 'PNG') + b(`${k}:svg`, 'SVG') + b(`${k}:pdf`, 'PDF') + b(`${k}:tiff`, 'TIFF');
  const dpiSel = `<div class="ex-opts">${sel('export_dpi', 'PNG and TIFF resolution', [[150, '150 dpi (screen)'], [300, '300 dpi (most journals)'], [600, '600 dpi (line art)']])}</div>`;
  if (isNet()) {
    $('export').innerHTML = `
    <div class="ex-sec"><h3>${t('Plots')}</h3>${dpiSel}
      ${row('Network graph', 'Treatments and the comparisons between them, 7 × 6.2 inches.', plotBtns('netgraph'))}
      ${row('Forest plot', 'Every treatment against the reference, sized by meta; PDF is drawn by R itself.', plotBtns('forest'))}
      ${row('Direct and indirect estimates', 'Forest plot of the node-splitting results.', plotBtns('split'))}
    </div>
    <div class="ex-sec"><h3>${t('Numbers and code')}</h3>
      ${row('Results table', 'Each treatment against the reference, P-scores and heterogeneity as CSV.', b('csv', 'CSV'))}
      ${row('League table', 'Every pair of treatments as CSV.', b('league', 'CSV'))}
      ${row('R script', 'The exact script that produced these results.', b('r', 'R script'))}
      ${row('Whole analysis', 'Data, model, labels and plot settings in one file. Import it again here, or send it to a co-author.', b('analysis', 'Download analysis'))}
    </div>`;
    return;
  }
  $('export').innerHTML = `
    <div class="ex-sec"><h3>${t('Plots')}</h3>
      ${dpiSel}
      ${row('Forest plot', 'At the size R gives it; PDF is drawn by R itself.', plotBtns('forest'))}
      ${row('Funnel plot', '7 × 5.6 inches.', plotBtns('funnel'))}
      ${row('Leave-one-out plot', 'Forest plot of the leave-one-out results.', plotBtns('loo'))}
    </div>
    <div class="ex-sec"><h3>${t('Numbers and code')}</h3>
      ${row('Results table', 'Study estimates, weights, pooled results and heterogeneity as CSV.', b('csv', 'CSV'))}
      ${row('R script', 'The exact script that produced these results.', b('r', 'R script'))}
      ${row('Plot theme', 'Your plot settings, to load again for the next figure.', b('theme', 'JSON'))}
      ${row('Whole analysis', 'Data, model, labels and plot settings in one file. Import it again here, or send it to a co-author.', b('analysis', 'Download analysis'))}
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
    if (what === 'csv') return saveFile('pooled-results.csv', lastFit.net ? netCSV() : resultsCSV(), 'text/csv');
    if (what === 'league') return saveFile('pooled-league-table.csv', leagueCSV(), 'text/csv');
    if (what === 'r') return saveFile('pooled-analysis.R', currentScript(), 'text/plain', 'pooled-analysis.R.txt');
    if (what === 'theme') return saveFile('pooled-theme.json', JSON.stringify({ pooled_theme: 1, plot: plotDiff(st.plot) }, null, 2), 'application/json');
    if (dirty[what] || !plots[what]) {
      toast(t('Drawing the plot first…'));
      const draw = { forest: () => drawForest(true), funnel: drawFunnel, loo: drawLoo, netgraph: drawNetgraph, split: drawSplit }[what];
      if (draw) await draw();
    }
    const P = plots[what]; if (!P) { toast(t('That plot is not available.')); return; }
    const name = `pooled-${{ loo: 'leave-one-out', netgraph: 'network-graph', split: 'direct-indirect' }[what] || what}`;
    await downloadPlot(P, name, fmtx, what === 'loo' ? `${looCode(cfg())}\n${looForestCode(cfg())}` : P.call);
  } finally { btn.disabled = false; }
});
// Save a drawn plot as SVG, PDF (drawn again by R), PNG or TIFF.
async function downloadPlot(P, name, fmtx, call = P.call) {
    if (fmtx === 'svg') return saveFile(`${name}.svg`, P.svg, 'image/svg+xml');
    if (fmtx === 'pdf') {
      const r = await plotPDF(call, P.size.w, P.size.h);
      if (!r.ok) { toast(t('R could not write the PDF: {error}', { error: r.error })); return; }
      return saveFile(`${name}.pdf`, new Blob([r.bytes], { type: 'application/pdf' }), 'application/pdf');
    }
    const dpi = st.plot.export_dpi || 300;
    const canvas = await svgToCanvas(P.svg, P.size.w * dpi, P.size.h * dpi);
    if (fmtx === 'png') { const blob = await new Promise(r => canvas.toBlob(r, 'image/png')); return saveFile(`${name}.png`, blob, 'image/png'); }
    if (fmtx === 'tiff') return saveFile(`${name}.tiff`, new Blob([canvasToTIFF(canvas, dpi)], { type: 'image/tiff' }), 'image/tiff');
}
function netCSV() {
  const f = lastFit, q = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? '');
  const lines = [['treatment', `estimate_vs_${f.reference}`, 'lower', 'upper', 'p', 'p_score'].map(q).join(',')];
  f.trts.forEach(tr => {
    const i = f.vs_ref.treat.indexOf(tr);
    lines.push([q(tr), i < 0 ? '' : f.vs_ref.est[i], i < 0 ? '' : f.vs_ref.lower[i], i < 0 ? '' : f.vs_ref.upper[i], i < 0 ? '' : f.vs_ref.p[i], f.pscore[tr]].join(','));
  });
  lines.push('', 'statistic,value');
  const h = f.het;
  [['effect_measure', f.sm], ['model', f.random ? 'random' : 'common'], ['tau2_method', f.method_tau], ['reference', f.reference], ['studies', f.k], ['treatments', f.n], ['comparisons', f.m], ['designs', f.d], ['tau2', h.tau2], ['tau', h.tau], ['I2', h.I2], ['I2_lower', h.I2_lower], ['I2_upper', h.I2_upper], ['Q', h.Q], ['df_Q', h.df_Q], ['p_Q', h.p_Q], ['Q_within_designs', h.Q_het], ['p_within_designs', h.p_het], ['Q_between_designs', h.Q_inc], ['p_between_designs', h.p_inc]]
    .forEach(([k, v]) => lines.push(`${k},${q(v)}`));
  return lines.join('\n') + '\n';
}
function leagueCSV() {
  const L = lastFit.league, n = L.trts.length, q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const cell = (i, j) => (Array.isArray(L.cells[0]) ? L.cells[i][j] : L.cells[i + j * n]);
  return [['', ...L.trts].map(q).join(','), ...L.trts.map((r, i) => [r, ...L.trts.map((c, j) => cell(i, j))].map(q).join(','))].join('\n') + '\n';
}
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
    if (lastFit) renderSummary(); else if (noPool) renderNoPool(noPool.f, noPool.n); else renderEmpty();
    $('egger').innerHTML = $('funnel-text').innerHTML = $('loo-text').innerHTML = ''; $('loo-read').textContent = ''; $('loo-table').innerHTML = '';
    markDirty(); renderVisiblePlot();
    applyLayout();
    onLang.forEach(fn => fn());
    document.title = pageTitle();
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
syncTabs();
selectTab(st.tab || 'summary');
offerWork();
route();
document.documentElement.classList.remove('i18n-wait');
addEventListener('claude:export', e => {
  e.detail?.setRows?.('#grid', rows().map(r => Object.fromEntries(COLS().map(c => [colLabel(c), String(r[c.key] ?? '')]))));
});
}
