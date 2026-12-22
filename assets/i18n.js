// Pooled's languages: English (the source text), Turkish and Arabic (right to left).
// Every string is keyed by its English text, so English needs no dictionary and a
// missing translation shows the English rather than a blank.

export const LANGS = { en: 'English', tr: 'Türkçe', ar: 'العربية' };
const KEY = 'pooled.lang';

// ?lang=tr in the address wins, then the visitor's own choice, then the browser's language.
export function chosenLang() {
  const q = new URLSearchParams(location.search).get('lang');
  if (q && q in LANGS) return q;
  try { const s = localStorage.getItem(KEY); if (s && s in LANGS) return s; } catch { /* storage unavailable */ }
  for (const l of navigator.languages || [navigator.language || '']) {
    const b = String(l).slice(0, 2).toLowerCase();
    if (b in LANGS) return b;
  }
  return 'en';
}
export function rememberLang(l) { try { localStorage.setItem(KEY, l); } catch { /* fine */ } }

let lang = 'en', dict = {};
export const getLang = () => lang;
export const isRTL = () => lang === 'ar';
const LOAD = { tr: () => import('./i18n/tr.js'), ar: () => import('./i18n/ar.js') };

let full = false; // the whole dictionary has been asked for
export async function loadLang(l) {
  if (!(l in LANGS)) l = 'en';
  full = true;
  dict = l === 'en' ? {} : (await LOAD[l]()).default;
  lang = l;
  const h = document.documentElement;
  h.lang = l;
  h.dir = l === 'ar' ? 'rtl' : 'ltr';
}

// t('{n} studies ready.', { n: 5 }). In Arabic each inserted value is wrapped in
// Unicode isolates, so numbers and Latin study names keep their own direction.
export function t(s, vars) {
  let out = lang === 'en' ? s : (dict[s] ?? s);
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? (lang === 'ar' ? `\u2068${vars[k]}\u2069` : String(vars[k])) : m));
  return out;
}

// ---- the page's fixed text (index.html)
// A "unit" is an element that holds text itself and contains only inline markup
// (b, i, a, code…): it is translated whole, so word order can change freely.
// Anything else is walked into, and its bare text nodes are translated one by one.
const INLINE = new Set(['A', 'ABBR', 'B', 'BDI', 'BR', 'CITE', 'CODE', 'EM', 'I', 'KBD', 'MARK', 'Q', 'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'PRE', 'TEXTAREA', 'TEMPLATE', 'svg', 'SVG']);
const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
const norm = s => s.replace(/\s+/g, ' ').trim();
const changed = [];

function isUnit(el) {
  let own = false;
  for (const n of el.childNodes) if (n.nodeType === 3 && n.data.trim()) { own = true; break; }
  if (!own) return false;
  for (const d of el.querySelectorAll('*')) if (!INLINE.has(d.tagName)) return false;
  return true;
}
function walk(el, visit) {
  if (el.hasAttribute('data-no-i18n')) return;
  visit.attrs(el); // a code listing or text box still has a label to translate
  if (SKIP.has(el.tagName)) return;
  if (isUnit(el) && visit.unit(el)) return;
  for (const n of [...el.childNodes]) {
    if (n.nodeType === 1) walk(n, visit);
    else if (n.nodeType === 3 && n.data.trim()) visit.text(n);
  }
}

export function translateStatic(root = document.body) {
  if (lang === 'en') return;
  walk(root, {
    attrs: el => ATTRS.forEach(a => {
      const v = el.getAttribute(a);
      if (v && dict[norm(v)] != null) { el.setAttribute(a, dict[norm(v)]); changed.push([el, 'attr', a, v, el.getAttribute(a)]); }
    }),
    unit: el => {
      const k = norm(el.innerHTML);
      if (dict[k] == null) return false;
      const was = el.innerHTML; el.innerHTML = dict[k]; changed.push([el, 'html', null, was, el.innerHTML]); return true;
    },
    text: n => {
      const k = norm(n.data);
      if (dict[k] == null) return;
      const was = n.data;
      n.data = n.data.replace(/^(\s*)[\s\S]*?(\s*)$/, (m, a, b) => a + dict[k] + b);
      changed.push([n, 'text', null, was, n.data]);
    },
  });
}
// The first screen in Turkish or Arabic, before app.js and the whole dictionary arrive (called from index.html).
const HOME = { tr: () => import('./i18n/home-tr.js'), ar: () => import('./i18n/home-ar.js') };
export async function translateHome() {
  const l = chosenLang();
  if (!(l in HOME) || location.hash.length > 1) return; // other pages need the app anyway
  const d = await HOME[l]().then(m => m.default, () => null);
  if (!d || full && lang === l) return;
  const was = [dict, lang];
  [dict, lang] = [d, l];
  document.querySelectorAll('.skip, .mast, [data-view=home], .foot').forEach(el => translateStatic(el));
  [dict, lang] = was;
  document.documentElement.classList.remove('i18n-wait');
}
// Put the English back (before switching to another language). Text the app has
// redrawn since is left alone: it is no longer what was translated here.
export function restoreStatic() {
  while (changed.length) {
    const [node, kind, a, v, set] = changed.pop();
    if (!node.isConnected) continue;
    const now = kind === 'attr' ? node.getAttribute(a) : kind === 'html' ? node.innerHTML : node.data;
    if (now !== set) continue;
    if (kind === 'attr') node.setAttribute(a, v);
    else if (kind === 'html') node.innerHTML = v;
    else node.data = v;
  }
}
// Every key translateStatic would look up (used to build the dictionaries).
export function collectStatic(root = document.body) {
  const keys = new Set();
  walk(root, {
    attrs: el => ATTRS.forEach(a => { const v = el.getAttribute(a); if (v && /[A-Za-z]{2}/.test(v)) keys.add(norm(v)); }),
    unit: el => { keys.add(norm(el.innerHTML)); return true; },
    text: n => { if (/[A-Za-z]{2}/.test(n.data)) keys.add(norm(n.data)); },
  });
  return [...keys];
}
