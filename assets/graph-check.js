// Compares a mean and SD of an extraction sheet with a graph that someone reads by hand in Graph Reader (graph-page.js), for the Extraction
// Comparison page. fitGraph() does the sums; initGraphCheck() is the window with Graph Reader in it. A reading by hand is never exact, so it
// says that a value fits the graph or differs from it, not that it was found.
import { complete, measure, readings, scales } from './graph.js';
import { R } from './converted.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// How far off a change or an SD read from a graph can be, as a part of the distance between the two marks on its axis.
// In 10,000 simulated graphs, 280 pixels between the marks and each read by two people whose clicks were off by one pixel (SD), 96% of the
// right changes lay within this.
export const SLIP = .015;

// One reading of a figure. → { mean, sd, off: how far off it can be, offSD, need } (need: see measure() in graph.js), or null.
export function reading(f, i) {
  const item = f.items[i], x = item && measure(f, item); if (!x || x.error || (!Number.isFinite(x.mean) && !x.need)) return null;
  const [a, b] = f.y, off = SLIP * Math.hypot(a.x - b.x, a.y - b.y) * scales(f).y.per(item.p.m || item.p.med), half = x.half ?? (x.q3 === undefined ? x.hi - x.lo : x.q3 - x.q1) / 2, sd = x.sd > 0 ? x.sd : null;
  return { mean: Number.isFinite(x.mean) ? x.mean : null, sd, off, offSD: off * (sd && half > 0 ? sd / half : 1), need: x.need };
}
const round = n => .5 * 10 ** -(/\.(\d+)/.exec(n.text)?.[1] || '').length, near = (x, n, off) => n.v.some(v => Math.abs(x - v) <= off + round(n));
// pair: { mean, sd } of the sheet, as numbersOf() gives them. a: the reading before, or null when the sheet holds one reading and not a change. b: the
// reading after. r: the correlation for the SD of a change. → { mean, sd, off, offSD, r, fits: { mean, sd }, back: the sheet has before minus after }. sd is null when the graph has none.
export function fitGraph(pair, a, b, r = 0) {
  if (!b || b.mean === null || (a && a.mean === null)) return null; const d = a ? b.mean - a.mean : b.mean, off = a ? Math.max(a.off, b.off) : b.off, back = !!a && !near(d, pair.mean, off) && near(-d, pair.mean, off), mean = back ? -d : d;
  const out = { mean, off, back, sd: null, offSD: null, r: a ? r : null, fits: { mean: near(mean, pair.mean, off), sd: null } }; if (b.sd === null || (a && a.sd === null)) return out;
  const offSD = a ? Math.max(a.offSD, b.offSD) : b.offSD, sd = a ? Math.sqrt(a.sd ** 2 + b.sd ** 2 - 2 * r * a.sd * b.sd) : b.sd;
  return { ...out, sd, offSD, fits: { ...out.fits, sd: near(sd, pair.sd, offSD) } };
}
// The changes of one sheet were most likely worked out with one correlation, so all are compared with the one that fits the most of them.
// l: [{ pair, a, b }] → what fitGraph() gives for each.
export function fitAll(l) { return R.map(r => l.map(x => fitGraph(x.pair, x.a, x.b, r))).map(fit => ({ fit, n: fit.filter(x => x?.fits.sd).length })).sort((x, y) => y.n - x.n)[0].fit; }

// ---- the window
const SHOW = 60;
// t, T and B as on the page. graph(host, watch, toast): Graph Reader (initGraph) in host, with its store passed through watch(store).
export function initGraphCheck({ t, T, B, graph }) {
  document.getElementById('cp-graph')?.remove(); const box = document.createElement('dialog'); box.id = 'cp-graph'; box.className = 'pv cp-graph'; box.setAttribute('aria-labelledby', 'cp-graph-h');
  document.body.prepend(box);   // first in the page: Graph Reader has fixed ids, and the ones in this window have to come before its own page's
  box.innerHTML = `<div class="pv-head"><h2 id="cp-graph-h"></h2><div class="pv-tools"><button class="btn sm" type="button" data-gc="shut">${T('Close')}</button></div></div><div class="pv-stage cp-stage"><div class="cp-reader"></div></div><div class="cp-gp"></div>`;
  const host = box.querySelector('.cp-reader'), foot = box.querySelector('.cp-gp'); let reader = null, figure = null, job = null, said = '';
  const watch = store => ({ ...store, get: async k => { const r = await store.get(k); figure = r || null; return r; }, put: r => { figure = r; panel(); return store.put(r); } });
  new MutationObserver(() => panel()).observe(host, { childList: true });   // a figure was opened or put away
  // The finished readings of the open figure, in the order of the graph.
  const readAll = () => { const f = figure?.f; if (!f || f.kind === 'km' || !host.querySelector('.gr-work') || scales(f).y.error) return []; return readings(f).filter(r => complete(f, r.item)).map(r => ({ i: r.i, g: r.item.g, x: reading(f, r.i), name: [r.label, t(f.groups[r.item.g].name), r.item.time].filter(Boolean).join(' · ') })).filter(r => r.x); };
  const num = (v, off) => { const d = Math.max(0, Math.min(6, 1 - Math.floor(Math.log10(off)))); return `${v.toFixed(d)} ± ${off.toFixed(d)}`.replace(/-/g, '−'); }, ltr = s => document.documentElement.dir === 'rtl' ? `\u2066${s}\u2069` : s;   // or a minus lands behind its number
  // Which readings belong to each mean of the sheet: what was chosen, or the first and the last one of its group.
  function chosen(l) {
    const groups = [...new Set(l.map(r => r.g))]; return job.pairs.map((p, k) => {
      const of = l.filter(r => r.g === (groups[p.nth] ?? -1)), c = job.pick[k] || {}, has = i => l.find(r => String(r.i) === String(i)), b = 'b' in c ? has(c.b) : of.at(-1), a = 'a' in c ? has(c.a) : of.length > 1 ? of[0] : null; return { pair: p, a, b };
    });
  }
  const results = l => { const c = chosen(l), fit = fitAll(c.map(x => ({ pair: x.pair, a: x.a?.x ?? null, b: x.b?.x }))); return c.map((x, i) => ({ ...x, fit: fit[i] })); };
  function panel() {
    if (!job) return; const l = readAll(), c = l.length ? results(l) : [], need = l.find(r => r.x.need)?.x.need;
    const options = (now, none) => `<option value="">${T(none)}</option>${l.map(r => `<option value="${r.i}"${r.i === now?.i ? ' selected' : ''}>${esc(r.name)}</option>`).join('')}`, say = (ok, what) => ok === null ? '' : `<span class="${ok ? 'cp-fits' : 'cp-off'}">${T(ok ? 'Fits the graph' : 'Differs from the graph')}</span>`;
    const html = !l.length ? `<p>${T('For each group, click its point before treatment and its point after treatment, with the end of the error bar. If your sheet has one value and not a change, click only that point. Then Pooled compares them with your sheet here.')}</p>` : `${need ? `<p class="cv-note warn">${T(need === 'n' ? 'Type n in the table above. Pooled needs it to work out the SD.' : 'The error bars are not known, so only the means can be compared.')}</p>` : ''}
      <ul>${c.slice(0, SHOW).map((x, k) => `<li><b>${B(x.pair.name)}</b><div class="f"><label for="cp-ga${k}">${T('Before')}</label><select id="cp-ga${k}" data-ga="${k}">${options(x.a, 'None: my sheet has one value')}</select></div><div class="f"><label for="cp-gb${k}">${T('After')}</label><select id="cp-gb${k}" data-gb="${k}">${options(x.b, 'Not in this graph')}</select></div>
        <div class="cp-gv">${x.fit ? [['Mean: sheet {s}, graph {g}', x.pair.mean.text, x.fit.mean, x.fit.off, x.fit.fits.mean], ['SD: sheet {s}, graph {g}', x.pair.sd.text, x.fit.sd, x.fit.offSD, x.fit.fits.sd]].map(([w, s, v, off, ok]) => `<p>${T(w, { s: ltr(s), g: v === null ? '–' : ltr(num(v, off)) })} ${say(ok)}</p>`).join('') : ''}</div></li>`).join('')}</ul>
      <div class="tools"><button class="btn primary" type="button" data-gc="use"${c.some(x => x.fit) ? '' : ' disabled'}>${T('Use this in the check')}</button><p class="hint">${c.some(x => x.fit?.r !== null && x.fit?.sd !== null && x.fit) ? T('Correlation used for the SD of the change: {r}.', { r: c.find(x => x.fit && x.fit.r !== null).fit.r }) : ''} ${T('± is how far off a reading by hand can be.')}</p></div>`;
    if (said !== html) { const at = document.activeElement?.id; foot.innerHTML = said = html; if (at?.startsWith('cp-g')) document.getElementById(at)?.focus(); }
  }
  const toast = s => { box.querySelector('h2').title = s; const p = box.querySelector('.cp-gs') || box.querySelector('.pv-head').appendChild(Object.assign(document.createElement('p'), { className: 'cp-gs cv-err' })); p.setAttribute('role', 'status'); p.textContent = s; clearTimeout(p.off); p.off = setTimeout(() => { p.textContent = ''; }, 6000); };
  box.addEventListener('change', e => { const { ga, gb } = e.target.dataset, k = ga ?? gb; if (k === undefined) return; (job.pick[k] ??= {})[ga === undefined ? 'b' : 'a'] = e.target.value; panel(); });
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-gc]')?.dataset.gc; if (b === 'shut') return box.close(); if (b !== 'use') return;
    await reader.flush(); const got = results(readAll()).filter(x => x.fit).map(({ pair, a, b, fit }) => ({ pair, fit, a: a?.name || '', b: b.name })); job.done(got, figure?.name || ''); box.close();
  });
  box.addEventListener('close', async () => { job = null; await reader?.close(); if (!box.open) { host.innerHTML = ''; figure = null; } });
  return {
    // title; picture: a file, or null to choose a saved figure or another picture; pairs: [{ name, nth: which group of its row, mean, sd, keys }].
    async open({ title, picture, pairs, done }) {
      job = { pairs, done, pick: {} }; said = ''; figure = null; foot.innerHTML = ''; box.querySelector('h2').innerHTML = B(title); if (!box.open) box.showModal();
      try { reader ??= await graph(host, watch, toast); if (!job) return; if (picture) await reader.add(picture); else await reader.show(); panel(); } catch { reader = null; host.innerHTML = `<p class="cp-quote cv-err">${T('This page could not load. Check your connection and reload.')}</p>`; }
    },
  };
}
