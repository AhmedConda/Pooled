// Pooled: several outcomes in one figure. Each panel is a copy of an analysis (its table, model and axis);
// the look is shared. The figure is drawn in R by forest_figure() (ggforest.js), with the patchwork package.
import GGFOREST from './ggforest.js';
import { SCENARIOS, THEMES, PLOT_DEFAULTS, withAuto, dataOf, dataFrameCode, modelCode, panelCode, panelScript, pageOf, perText, scaled, KEEP_META8 } from './scenarios.js';

export const MAX = 8;
export const AXIS = ['xlim_lo', 'xlim_hi', 'at', 'ref', 'sort'];
export const empty = () => ({ panels: [], columns: 1, same_axis: true, letters: true });

// The same outcome and kind of data again replaces the earlier copy.
export function add(f, panel) {
  const p = JSON.parse(JSON.stringify(panel)), i = f.panels.findIndex(x => x.title === p.title && x.scn === p.scn);
  if (i >= 0) { f.panels[i] = p; return 'updated'; }
  if (f.panels.length >= MAX) return 'full';
  f.panels.push(p); return 'added';
}
export function move(f, i, by) {
  const j = i + by; if (j < 0 || j >= f.panels.length) return false;
  [f.panels[i], f.panels[j]] = [f.panels[j], f.panels[i]]; return true;
}
// One x-axis only makes sense for results of the same nature: ratios with ratios, and otherwise the same measure.
const kind = p => { const sm = p.model.sm; return ['OR', 'RR', 'HR', 'IRR', 'ROM'].includes(sm) ? 'ratio' : ['proportion', 'cor'].includes(p.scn) ? p.scn : scaled(sm) ? perText(p.scn, p.model, null) : sm; };
export const canShare = panels => panels.length > 1 && new Set(panels.map(kind)).size === 1 && new Set(panels.map(p => String(p.axis?.ref ?? ''))).size === 1;

// Under another theme on the page, the figure takes the ggplot2 look. The data shown, the decimals and the language stay as
// they are for the plot alone.
const looks = plot => (plot.layout === 'ggplot' ? plot : withAuto({ ...PLOT_DEFAULTS, ...dataOf(plot), ...THEMES.ggplot.plot }, THEMES.ggplot.plot));
export function figureCode(f, plot) {
  const look = looks(plot), share = f.same_axis && canShare(f.panels);
  const none = Object.fromEntries(AXIS.map(k => [k, PLOT_DEFAULTS[k]])), pad = s => s.replace(/^/gm, '    ');
  const panels = f.panels.map((p, i) => {
    const st = { ...p.model, scn: p.scn, plot: { ...look, ...none, ...p.axis } }, title = (f.letters ? `${String.fromCharCode(65 + i)}. ` : '') + p.title;
    return `  local({\n${pad([dataFrameCode(p.scn, p.rows, st), modelCode(p.scn, st), panelCode(st, title, true)].join('\n'))}\n  })`;
  });
  return `forest_figure(list(\n${panels.join(',\n')}\n), columns = ${Math.min(f.columns, f.panels.length)}${share ? ', same_axis = TRUE' : ''})`;
}
export function figureScript(f, plot) {
  return ['# Forest plots of several outcomes in one figure, written by Pooled', '# install.packages(c("meta", "ggplot2", "patchwork"))   once', 'library(meta)', KEEP_META8, '', GGFOREST, '', ...panelScript(figureCode(f, plot), 'figure', pageOf(looks(plot))?.paper), ''].join('\n');
}

// A saved figure, checked. `read` turns a stored panel into a clean one, or throws.
export function valid(raw, read = p => p) {
  const f = empty(); if (!raw || typeof raw !== 'object') return f;
  if (raw.columns === 2) f.columns = 2;
  for (const k of ['same_axis', 'letters']) if (typeof raw[k] === 'boolean') f[k] = raw[k];
  for (const p of (Array.isArray(raw.panels) ? raw.panels : []).slice(0, MAX)) {
    try { if (p && typeof p.title === 'string' && SCENARIOS[p.scn] && !SCENARIOS[p.scn].network && Array.isArray(p.rows) && p.rows.length && p.model) f.panels.push(read(p)); } catch { /* not a panel this version knows */ }
  }
  return f;
}
