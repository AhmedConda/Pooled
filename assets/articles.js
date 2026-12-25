// "Check against the articles" on the Extraction Comparison page: people add the articles, and Pooled shows where each number of their
// sheets is printed, or that it is not. It never calls a number wrong. source-check.js does the looking up, article-files.js the reading.
// The articles are kept only while the page is open. compare-page.js puts html() on the page and passes its events here.
import { index, lookUp, named, namesOf, numbersOf, trouble, within } from './source-check.js';
import { convertedPairs, couples, printedForms } from './converted.js';
import { initGraphCheck } from './graph-check.js';
import { quote, place } from './pdf-text.js';
import { readArticle, openPdf, viewOf, WHY } from './article-files.js';
import { same } from './extract.js';
import { workbook } from './export.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), LIST = 60;
// Columns whose numbers name the study and are not its results.
const NOT_VALUES = /\b(?:year|doi|pmid|pmcid|nct|registration|reference|ref|id|no\.?|page|date)\b|^#$|yıl|tarih|سنة|عام|تاريخ/iu;
const RANK = { missing: 0, away: 1, elsewhere: 2, found: 3 }, year = s => /(?:19|20)\d\d/.exec(s)?.[0] || '', family = s => (/[\p{L}'’-]{2,}/u.exec(s)?.[0] || '').toLowerCase();

// Which studies of the sheets an article is about: the same first name and year, or the same name where only one study has it.
export function studiesOf(article, studies) {
  const text = [article.study, article.name].map(s => String(s).toLowerCase()), has = (s, w) => new RegExp(`(?<![\\p{L}])${w.replace(/[^\p{L}'’-]/gu, '')}(?![\\p{L}])`, 'iu').test(s), named = studies.filter(s => family(s) && text.some(x => has(x.replace(/_/g, ' '), family(s))));
  const exact = named.filter(s => year(s) && text.some(x => x.includes(year(s)))); if (exact.length) return exact;
  return named.length === 1 && !(year(named[0]) && year(article.name)) ? named : [];
}

// What a column holds, by its heading, and the group it is about: "Drug · Mean", "sd.e". Both, for one column with "3.1 ± 1.2".
const edge = s => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, 'iu'), SD = edge('sd|s\\.d\\.|std\\.?(?:\\s?dev(?:iation)?\\.?)?|standard deviations?|ss|standart sapma|الانحراف المعياري|انحراف معياري'), MEAN = edge('means?|average|ortalama|المتوسط|متوسط'), SIZE = edge('n|total|sample size|toplam|العدد|المجموع|العدد الكلي');
const kindOf = name => { let k = [['sd', SD], ['mean', MEAN]].filter(([, x]) => x.test(name)); if (!k.length) k = SIZE.test(name) ? [['n', SIZE]] : []; const rest = k.reduce((s, [, x]) => s.replace(x, ' '), name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return { is: k.map(x => x[0]).join('+'), group: rest }; };
// The means and SDs of one study in one sheet that belong together, ready for convertedPairs(). cells: as checkRows() makes them.
function pairsOf(cells, sizes) {
  const rows = new Map(), out = []; for (const c of cells) rows.set(c.r, [...(rows.get(c.r) || []), { c, ...kindOf(c.c.name) }]);
  for (const [r, l] of rows) {
    const all = l.filter(x => x.is === 'n').flatMap(x => x.c.numbers[0].v[0]), here = [];
    for (const x of l) {
      const two = x.is === 'sd+mean' && x.c.numbers.length === 2, sd = !two && x.is === 'mean' && x.c.numbers.length === 1 ? l.find(y => y.is === 'sd' && y.group === x.group && y.c.numbers.length === 1) : null; if (!two && !sd) continue;
      const own = l.find(y => y.is === 'n' && y.group === x.group); here.push({ r, mean: x.c.numbers[0], sd: two ? x.c.numbers[1] : sd.c.numbers[0], cells: two ? [x.c] : [x.c, sd.c], n: own ? [own.c.numbers[0].v[0]] : [...new Set(all.length ? all : sizes)] });
    }
    out.push(...here);
  }
  return out.map((p, i) => { const others = out.map((q, j) => j).filter(j => j !== i), row = others.filter(j => out[j].r === p.r); return { ...p, mates: row.length ? row : others }; });
}
const sizesOf = a => a.sizes ??= [...new Set(a.pages.flatMap(p => p.runs.flatMap(r => [...r.str.matchAll(/\bn\s*=\s*(\d{1,5})\b/gi)].map(m => Number(m[1])))))].filter(n => n > 2).slice(0, 8);

// rows: [{ side, sheet, study, cells: [{ name, v }] }]. articlesOf(study): the articles to look in. namesFor(study, sheet): what people say the article
// calls these rows. → { got: one entry for each cell with a number, spots: for each study and sheet, where those names are, pairs: and its means with
// their SDs, as graph-check.js takes them }.
export const spotKey = (study, sheet) => JSON.stringify([same(study), sheet]);
export function checkRows(rows, articlesOf, namesFor = () => []) {
  const out = new Map(), spots = new Map(), pairs = new Map(), groups = new Map(); for (const r of rows) { const k = JSON.stringify([r.side, r.sheet, same(r.study)]); groups.set(k, [...(groups.get(k) || []), r]); }
  for (const l of groups.values()) {
    const arts = articlesOf(l[0].study); if (!arts.length) continue;
    // What tells the rows of one study apart: their words that are not the same in all of them.
    const words = l.length < 2 ? [] : l[0].cells.map((c, i) => i).filter(i => new Set(l.map(r => r.cells[i]?.v)).size > 1 && l.some(r => r.cells[i]?.v && !numbersOf(r.cells[i].v).length && r.cells[i].v.length < 40)).slice(0, 2);
    const cells = l.flatMap(r => r.cells.flatMap(c => { const numbers = NOT_VALUES.test(c.name) ? [] : numbersOf(c.v).map(n => ({ ...n, size: kindOf(c.name).is === 'n' })); if (!numbers.length) return []; const row = words.map(i => r.cells[i].v).filter(Boolean).join(', '); return [{ r, c, numbers, row, key: JSON.stringify([r.sheet, same(r.study), row, c.name, c.v]) }]; })), flat = cells.flatMap(c => c.numbers);
    const names = namesFor(l[0].study, l[0].sheet), places = arts.map(a => named(a.index, names)), areas = arts.flatMap((article, k) => places[k].areas.map(a => ({ ...a, article }))); spots.set(spotKey(l[0].study, l[0].sheet), { areas, none: names.filter(n => places.every(p => p.none.includes(n))), also: [...new Set(places.flatMap(p => p.also))] });
    const found = arts.map((a, k) => lookUp(flat, a.index, places[k].areas)), own = pairsOf(cells, arts.flatMap(sizesOf)), turned = new Map(); let at = 0;
    // What is not printed as a mean and SD may be printed in another form.
    const open = new Set(flat.filter((n, i) => found.every(f => f[i].state !== 'found'))); const all = pairs.get(spotKey(l[0].study, l[0].sheet)) || []; pairs.set(spotKey(l[0].study, l[0].sheet), all);
    for (const p of own) { const keys = p.cells.map(c => c.key); if (!all.some(q => String(q.keys) === String(keys))) all.push({ name: [p.cells[0].row, p.cells[0].c.name].filter(Boolean).join(' · '), nth: words.length && !own.some(q => q !== p && q.r === p.r) ? own.indexOf(p) : own.filter(q => q.r === p.r).indexOf(p), mean: p.mean, sd: p.sd, keys }); }
    if (own.some(p => open.has(p.mean) || open.has(p.sd))) for (const [k, a] of arts.entries()) {
      a.forms ??= printedForms(a.pages); a.couples ??= couples(a.forms); const area = places[k].areas;
      convertedPairs(own, a.forms, f => !area.length || within(area, f), a.couples).forEach((h, i) => { if (h) for (const c of own[i].cells) if (c.numbers.some(n => open.has(n)) && turned.get(c)?.is !== 'converted') turned.set(c, { ...h, article: a }); });
    }
    for (const cell of cells) {
      const { r, c, numbers, row, key } = cell, turn = turned.get(cell); let each = numbers.map(n => { const i = at++; return found.map((f, k) => ({ ...f[i], text: n.text, article: arts[k] })).sort((x, y) => RANK[y.state] - RANK[x.state] || !!x.sign - !!y.sign)[0]; }), worst = [...each].sort((x, y) => RANK[x.state] - RANK[y.state])[0];
      if (turn) each = turn.forms.map(f => ({ state: turn.is, hit: { page: f.page, n: f.n }, article: turn.article }));
      const blind = arts.flatMap(a => a.blind.map(p => p.page)), is = turn ? turn.is : worst.state === 'missing' && blind.length ? 'unread' : worst.state, seen = each.find(x => x.hit) || null;
      const old = out.get(key); if (old) { if (!old.sides.includes(r.side)) old.sides.push(r.side); continue; }
      out.set(key, { key, study: r.study, sheet: r.sheet, row, col: c.name, v: c.v, sides: [r.side], is, lost: each.filter(x => !x.hit).map(x => x.text), sign: each.some(x => x.sign), unclear: each.some(x => x.unclear), each, seen, arts, turn, blind: [...new Set(blind)] });
    }
  }
  return { got: [...out.values()], spots, pairs };
}

// host: the page. rows(): the rows of the chosen sheets. draw(focus): draws the whole page again. save, today, t, T and B as on the page.
// names: { all(): what people typed for each study and sheet, keep(): keeps it }. graph: opens Graph Reader (graph-check.js); without it graphs are not read.
export function initArticles({ host, t, T, B, draw, rows, save, today, names, graph = null }) {
  const byGraph = new Map(), checker = graph && initGraphCheck({ t, T, B, graph });   // what was read from graphs, by the key of its value
  let list = [], errors = [], busy = '', view = 'look', most = LIST, memo = null, next = 1;
  const studies = l => [...new Map(l.map(r => [same(r.study), r.study])).values()].filter(Boolean), forStudy = (a, all) => (a.pick === undefined ? a.auto(all) : all.filter(s => same(s) === a.pick));
  const page = p => t('p. {n}', { n: p }), where = x => x.hit && [x.article.pdf ? page(x.hit.page + 1) : '', place(x.article.pages[x.hit.page], x.hit.n)].filter(Boolean).join(', ');
  const wrong = x => !['found', 'converted', 'graph'].includes(x.is) || x.sign || x.unclear;
  // Names typed for one study stand in the other studies of that sheet too, until others are typed there.
  const typed = (study, sheet) => String(names.all()[spotKey(study, sheet)] ?? names.all()[spotKey('', sheet)] ?? '');
  function results() {
    const l = rows(), said = JSON.stringify([l, list.map(a => [a.id, a.pick]), names.all(), byGraph.size, [...byGraph.values()].map(g => g.at)]); if (memo?.said === said) return memo; const all = studies(l), of = new Map(list.map(a => [a, forStudy(a, all).map(same)]));
    const { got, spots, pairs } = checkRows(l, s => list.filter(a => of.get(a).includes(same(s))), (s, sheet) => namesOf(typed(s, sheet)));
    for (const x of got) { const g = byGraph.get(x.key); if (g && wrong(x)) Object.assign(x, { graph: g, turn: null, seen: null, each: [], lost: [], sign: false, unclear: false, is: g.ok ? 'graph' : 'offgraph' }); }
    return memo = { said, all, of, got, spots, pairs, without: all.filter(s => !list.some(a => of.get(a).includes(same(s)))) };
  }
  // How a printed result becomes the mean and SD of the sheet.
  const turnOf = ({ forms: [a, b], way, n, r, back }) => {
    const ltr = x => document.documentElement.dir === 'rtl' ? `\u2066${x}\u2069` : x;   // or a minus lands behind its number
    const v = { x: ltr(a.text), y: ltr(b?.text), n, r, m: ltr(Number(way.mean.toFixed(3))), s: Number(way.sd.toFixed(3)) };
    return [b ? t('The change from {x} to {y}, with a correlation of {r} and n = {n}, gives a mean of {m} and an SD of {s}.', v) : t('The article prints {x}.', v), t({ quartiles: 'Read as a median with quartiles.', range: 'Read as a median with the lowest and highest value.', ci: 'Read as a mean with its 95% CI.', se: 'Read as a mean with its standard error.', sd: 'Read as a mean with its SD.' }[way.as]),
      b ? '' : t('With n = {n}, that gives a mean of {m} and an SD of {s}.', v), way.by ? t('Method: {by}.', { by: way.by }) : '', back ? t('The sheet has the change the other way round, the first minus the second.') : '', b && !r ? t('A correlation of 0 usually makes the SD of a change too large.') : ''].filter(Boolean).join(' ');
  };
  const graphOf = ({ name, page: p, a, b, says, r, back }) => [t('Read by hand from {f}: {l}.', { f: [name, p ? page(p) : ''].filter(Boolean).join(', '), l: says }), a ? t('This is the change from {a} to {b}.', { a, b }) : b, r === null ? '' : t('Correlation used for the SD of the change: {r}.', { r }), r === 0 ? t('A correlation of 0 usually makes the SD of a change too large.') : '', back ? t('The sheet has the change the other way round, the first minus the second.') : ''].filter(Boolean).join(' ');
  const saysOf = x => [{ graph: t('Fits the graph'), offgraph: t('Differs from the graph'), converted: t('Found after conversion'), possible: t('Possibly there in another form. Check it by eye.'), elsewhere: t('Printed, but not in the rows you named'), found: t('Found'), away: t('Printed, but not beside the other numbers of this study'), missing: t('Not found'), unread: t('Not found, but part of the article could not be read: {l}', { l: x.blind.map(page).join(', ') }) }[x.is], x.turn ? turnOf(x.turn) : x.graph ? graphOf(x.graph) : '', x.lost.length && x.each.length > 1 ? t('Not there: {l}', { l: x.lost.join(', ') }) : '', x.sign ? t('The article prints it with the other sign, plus or minus.') : '', x.unclear ? t('A sign or point beside it is unclear in the file. Check it by eye.') : '', x.seen?.article.scan ? t('Read from a scan, so check it by eye.') : ''].filter(Boolean);
  const twin = (x, y) => x.turn && y?.turn && x.is === y.is && x.turn.forms === y.turn.forms;   // the SD beside its mean
  const itemHTML = (x, i, l) => `<li class="cp-find${wrong(x) ? '' : ' ok'}"><div><b>${B(x.v)}</b>${x.sides.length < 2 && !x.sides.includes('') ? ` <span class="cp-who">${T('Only in {name}', { name: x.sides[0] })}</span>` : ''}<small>${[x.row, x.col].filter(Boolean).map(B).join(' · ')}</small></div><div>${twin(x, l[i - 1]) ? `${esc(saysOf(x)[0])}<br>${T('From the same numbers as the value above.')}` : saysOf(x).map(esc).join('<br>')}${twin(x, l[i - 1]) ? '' : (x.turn ? x.each : x.seen ? [x.seen] : []).map(s => `<small>${[where(s) && B(where(s)), B(`“${quote(s.article.pages[s.hit.page], s.hit.n).slice(0, 180)}”`)].filter(Boolean).join('<br>')}</small>`).join('')}</div>${x.seen || x.arts.some(a => a.pdf) ? `<button class="btn sm" type="button" data-find="${esc(x.key)}">${T(x.seen ? 'Show it in the article' : 'Open the article')}<span class="sr"> ${B(x.study)} ${B(x.v)}</span></button>` : ''}</li>`;
  const canRead = x => !!checker && !!results().pairs.get(spotKey(x.study, x.sheet))?.length;
  // Asks what the article calls the rows of this study and sheet, and shows what is printed there while a value is still open.
  function namesHTML(g, m, i) {
    const { study, sheet } = g[0], id = `cp-n${i}`, { areas, none, also } = m.spots.get(spotKey(study, sheet)), lines = new Map(), put = (a, ns, v) => { const { article, name, figure } = a, q = quote(article.pages[a.page], ns[0]), each = ns.map(n => ({ article, hit: { page: a.page, n } })); if (!lines.has(q)) lines.set(q, { q, figure, rank: a.text ? (figure ? 1 : 2) : 0, x: { study, sheet, v: name, figure, seen: each[0], each, arts: [article] } }); };
    if (g.some(wrong)) for (const a of areas) {
      const p = a.article.pages[a.page], rows = new Map(); for (const n of p.numbers) if (within([a], { page: a.page, n })) rows.set(Math.round(n.y), [...(rows.get(Math.round(n.y)) || []), n]);
      if (a.text) { if (rows.size || a.figure) put(a, [a.n]); } else for (const ns of rows.values()) put(a, ns);
    }
    const list = [...lines.values()].sort((a, b) => a.rank - b.rank).slice(0, 30).map(({ q, figure, x }) => { m.lines.push(x); const { article, hit } = x.seen, at = [article.pdf ? page(hit.page + 1) : '', figure].filter(Boolean).join(', '); return `<li><span>${at ? `${B(at)} ` : ''}${B(`“${q.slice(0, 180)}”`)}</span> <button class="btn sm" type="button" data-line="${m.lines.length - 1}">${T('Show it in the article')}<span class="sr"> ${B(q.slice(0, 60))}</span></button>${figure && canRead(x) ? ` <button class="btn sm" type="button" data-line="${m.lines.length - 1}" data-graph>${T('Read this graph')}<span class="sr"> ${B(q.slice(0, 60))}</span></button>` : ''}</li>`; });
    return `<div class="cp-names"><div class="f"><label for="${id}">${T('What does the article call these rows?')}</label><input id="${id}" type="text" autocomplete="off" maxlength="300" data-names="${esc(spotKey(study, sheet))}" data-sheet-names="${esc(spotKey('', sheet))}" value="${esc(typed(study, sheet))}"></div><button class="btn sm" type="button" data-finds="names">${T('Look there')}<span class="sr"> ${B(study)}</span></button></div><p class="hint">${T('Type the names of the rows in its tables, with commas between them. Pooled then looks in those rows first.')}</p>${none.length ? `<p class="cv-note warn">${T('The article does not have these words: {l}', { l: none.join(', ') })}</p>` : ''}${also.length ? `<p class="hint">${T('Also looked for the article’s own short form: {l}', { l: also.join(', ') })}</p>` : ''}${lines.size ? `<details class="cv-why"${lines.size < 7 ? ' open' : ''}><summary>${T('What the article prints in those rows')} (${lines.size})</summary><ul class="cp-lines">${list.join('')}</ul></details>` : ''}`;
  }
  function articleHTML(a, m) {
    const on = m.of.get(a), auto = a.auto(m.all), id = `cp-p${a.id}`, note = [a.scan ? T('This is a scanned article. Its text was recognised from a picture, so some digits or signs may be wrong. Check its numbers by eye.') : '', a.blind.some(b => b.why === 'damaged') ? T('The text of these pages is damaged, so numbers on them may be missed: {l}. If you have a newer PDF or a Word copy, use that.', { l: a.blind.filter(b => b.why === 'damaged').map(b => page(b.page)).join(', ') }) : '',
      a.blind.some(b => b.why === 'picture') ? T(a.blind.length === a.pages.length ? 'This article is a picture without text, so Pooled cannot look for numbers in it. Use a copy whose text can be selected.' : 'These pages have no text, only a picture or nothing: {l}.', { l: a.blind.filter(b => b.why === 'picture').map(b => page(b.page)).join(', ') }) : '', a.cut ? T('Only the first {n} pages were read.', { n: a.pages.length }) : ''].filter(Boolean);
    return `<li><div class="cp-paper"><b class="cp-name">${B(a.name)}</b><button class="btn sm quiet" type="button" data-drop="${a.id}">${T('Remove')}<span class="sr"> ${B(a.name)}</span></button></div><div class="f"><label for="${id}">${T('Study in your sheets')}</label><select id="${id}" data-paper="${a.id}">${auto.length > 1 ? `<option value="*"${a.pick === undefined ? ' selected' : ''}>${esc(auto.join(', '))}</option>` : ''}<option value=""${on.length ? '' : ' selected'}>${T('Choose the study')}</option>${m.all.map(s => `<option value="${esc(same(s))}"${on.length === 1 && on[0] === same(s) ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>${note.map(n => `<p class="cv-note warn">${n}</p>`).join('')}</li>`;
  }
  function html() {
    const m = list.length ? results() : null, l = m?.got || [], look = l.filter(wrong), show = view === 'look' ? look : l, some = show.slice(0, most), groups = new Map(); if (m) m.lines = []; for (const x of some) { const k = spotKey(x.study, x.sheet); groups.set(k, [...(groups.get(k) || []), x]); }
    return `<section class="cp-arts" aria-labelledby="cp-a"><h2 id="cp-a">${T('Check against the articles')}</h2><p class="hint">${T('Add the articles, and Pooled looks in them for every number of your sheets and shows where each one is printed. It cannot tell whether a number belongs to the right group or outcome, so open the place and look.')}</p>
      ${list.length ? `<ul class="cp-papers">${list.map(a => articleHTML(a, m)).join('')}</ul>` : ''}<div class="cp-drop" data-articles><div class="tools"><label class="btn${list.length ? '' : ' primary'} cp-file">${T('Add articles')}<input class="sr" type="file" id="cp-add" multiple accept=".pdf,.docx"></label></div><p class="hint">${T('PDF or Word (.docx), several at once, or drop them here. They are not sent anywhere, and Pooled forgets them when you close or reload the page.')}</p></div>
      <p class="cp-busy" role="status">${esc(busy)}</p><div class="cv-err" role="alert">${errors.map(e => `<p><b>${B(e.name)}</b>: ${T(e.why)}</p>`).join('')}</div>${m?.without.length && m.without.length < m.all.length ? `<p class="cv-note">${T('Studies without an article yet: {l}', { l: m.without.join(', ') })}</p>` : ''}${
      l.length ? `<p class="cp-sum"><b>${T('{k} of {n} values are printed in the articles beside the other numbers of their study.', { k: l.filter(x => x.is === 'found').length, n: l.length })}</b> ${l.some(x => x.is === 'converted') ? T('Found after conversion: {n}.', { n: l.filter(x => x.is === 'converted').length }) : ''} ${l.some(x => x.is === 'graph') ? T('Fits a graph: {n}.', { n: l.filter(x => x.is === 'graph').length }) : ''} ${look.length ? T('A value that is not found can be right: it may be worked out, rounded, read from a figure or written in words.') : ''}</p><div class="cp-bar"><div class="seg" role="group" aria-label="${T('What to show')}"><button type="button" data-finds="look" aria-pressed="${view === 'look'}">${T('To look at ({n})', { n: look.length })}</button><button type="button" data-finds="all" aria-pressed="${view === 'all'}">${T('All values ({n})', { n: l.length })}</button></div><div class="tools"><button class="btn sm" type="button" data-finds="save">${T('Download this check')}</button></div></div>${
        [...groups.values()].map((g, i) => `<h3>${[g[0].study, g[0].sheet].filter(Boolean).map(B).join(' · ')}</h3>${namesHTML(g, m, i)}<ul class="cp-finds">${g.map(itemHTML).join('')}</ul>`).join('') || `<p>${T('Nothing to look at. Every value was found.')}</p>`}${show.length > most ? `<button class="btn sm" type="button" data-finds="more">${T('Show more ({n})', { n: show.length - most })}</button>` : ''}` : m && !busy ? `<p class="cv-note">${T(m.all.length === m.without.length ? 'Choose the study of each article to start the check.' : 'There are no numbers to look for in these studies.')}</p>` : ''}</section>`;
  }
  const tab = () => [t('Articles'), [[t('Study'), t('Row'), t('Column'), t('Sheet'), t('File'), t('Value'), t('In the article'), t('Article'), t('Page'), t('Table'), t('Text')], ...results().got.map(x => { const s = x.seen, p = s && s.article.pages[s.hit.page]; return [x.study, x.row, x.col, x.sheet, x.sides.join(', '), x.v, saysOf(x).join(' '), (s ? [s.article] : x.arts).map(a => a.name).join(', '), s?.article.pdf ? s.hit.page + 1 : '', s ? place(p, s.hit.n) : '', (x.turn ? x.each : s ? [s] : []).map(s => quote(s.article.pages[s.hit.page], s.hit.n)).join(' / ')]; })]];

  // ---- adding articles, one after the other
  let queue = Promise.resolve();
  const status = s => { busy = s; const el = host.querySelector('.cp-busy'); if (el) el.textContent = s; };
  function add(files) {
    errors = []; const l = [...files]; return queue = queue.then(async () => {
      for (const [i, f] of l.entries()) {
        status(t('Reading article {k} of {n}…', { k: i + 1, n: l.length })); if (list.some(a => a.name === f.name && a.file.size === f.size)) continue;
        try { const a = await readArticle(f); list.push({ ...a, id: next++, file: f, index: index(a.pages), blind: a.pages.flatMap((p, i) => { const why = trouble(p); return why ? [{ page: i + 1, why }] : []; }), auto: all => (all.length === 1 ? all : studiesOf(a, all)) }); } catch (e) { errors.push({ name: f.name, why: WHY[e?.why] || WHY.damaged }); }
      }
      busy = ''; draw();
    });
  }

  // ---- the page of the article, with the number marked
  // A graph on a page of the article: a box is drawn around it, and that part of the page opens in Graph Reader.
  function read(x, picture, p = 0) {
    const { study, sheet } = x, name = [study, x.figure || (p ? page(p) : '')].filter(Boolean).join(', ');
    checker.open({ title: name, picture, pairs: results().pairs.get(spotKey(study, sheet)), done(l, figure) {
      const at = Date.now(), n = v => String(Number(v.toPrecision(3)));
      for (const { pair, fit, a, b } of l) for (const key of pair.keys) {
        const both = pair.keys.length < 2, mean = both || key === pair.keys[0], sd = both || !mean, ok = (mean ? fit.fits.mean : true) && (sd ? fit.fits.sd : true); if (sd && !both && fit.sd === null) { byGraph.delete(key); continue; }
        byGraph.set(key, { at, ok: !!ok, name: figure || name, page: p, a, b, r: sd && fit.sd !== null ? fit.r : null, back: fit.back, says: [mean ? t('mean {v}, give or take {e}', { v: n(fit.mean), e: n(fit.off) }) : '', sd && fit.sd !== null ? t('SD {v}, give or take {e}', { v: n(fit.sd), e: n(fit.offSD) }) : ''].filter(Boolean).join('; ') });
      }
      draw(`[data-finds="${view}"]`);
    } });
  }
  async function cut() {
    const { q, doc, a, at, x } = shown, p = await doc.getPage(at), turn = a.pages[at - 1].turn || 0, size = viewOf(p, turn), w = q.w * size.width, h = q.h * size.height, k = Math.min(8, 1800 / w, 1800 / h), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    await p.render({ canvas: c, viewport: viewOf(p, turn, k), transform: [1, 0, 0, 1, -q.x * size.width * k, -q.y * size.height * k] }).promise; const blob = await new Promise(ok => c.toBlob(ok, 'image/png')); box.close(); read(x, new File([blob], `${[x.study, x.figure || page(at)].filter(Boolean).join(', ')}.png`, { type: 'image/png' }), at);
  }
  // Drawing the box. shown.q: where it is, as parts of the page.
  function tools() {
    const s = shown, el = box.querySelector('.cp-cut'); if (!el || !s) return; box.classList.toggle('cutting', !!s.cut);
    el.innerHTML = !s.cut ? `<button class="btn sm" type="button" data-see="cut">${T('Read a graph on this page')}</button>` : `<p>${T('Drag a box around the graph, with the numbers of its axis inside.')}</p><button class="btn sm primary" type="button" data-see="go"${s.q ? '' : ' disabled'}>${T('Open this part in Graph Reader')}</button><button class="btn sm" type="button" data-see="whole">${T('Use the whole page')}</button><button class="btn sm" type="button" data-see="saved">${T('Use a saved figure or a screenshot')}</button><button class="btn sm quiet" type="button" data-see="uncut">${T('Cancel')}</button>`;
  }
  function frame() { const sheet = box.querySelector('.cp-sheet'), q = shown?.cut && shown.q; sheet?.querySelector('b')?.remove(); if (!sheet || !q) return; const b = document.createElement('b'); b.style.cssText = `left:${100 * q.x}%;top:${100 * q.y}%;width:${100 * q.w}%;height:${100 * q.h}%`; sheet.append(b); }

  let shown = null, from = null; document.getElementById('cp-paper')?.remove(); const box = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'cp-paper', className: 'pv' })); box.setAttribute('aria-labelledby', 'cp-paper-h');
  box.addEventListener('close', () => { shown?.doc?.loadingTask.destroy(); shown = null; box.innerHTML = ''; });
  const spot = e => { const r = box.querySelector('.cp-sheet').getBoundingClientRect(), in1 = v => Math.min(1, Math.max(0, v)); return { x: in1((e.clientX - r.left) / r.width), y: in1((e.clientY - r.top) / r.height) }; };
  box.addEventListener('pointerdown', e => { if (!shown?.cut || e.button || !e.target.closest('.cp-sheet')) return; e.preventDefault(); from = spot(e); box.querySelector('.cp-sheet').setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => { if (!from || !shown) return; const p = spot(e); shown.q = { x: Math.min(from.x, p.x), y: Math.min(from.y, p.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) }; frame(); });
  for (const k of ['pointerup', 'pointercancel']) box.addEventListener(k, () => { if (!from) return; from = null; if (shown?.q && (shown.q.w < .03 || shown.q.h < .02)) shown.q = null; frame(); tools(); });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-see]')?.dataset.see; if (shown && ['cut', 'uncut'].includes(b)) { shown.cut = b === 'cut'; shown.q = null; tools(); return paper().then(() => box.querySelector(shown?.cut ? '[data-see="whole"]' : '[data-see="cut"]')?.focus()); }
    if (shown && ['go', 'whole'].includes(b)) { if (b === 'whole') shown.q = { x: 0, y: 0, w: 1, h: 1 }; if (shown.doc) cut(); return; } if (shown && b === 'saved') { const { x, at } = shown; box.close(); return read(x, null, at); }
    if (b === 'shut') box.close(); else if (b && shown) { shown.at = Math.min(shown.n, Math.max(1, shown.at + Number(b))); shown.q = null; tools(); paper(); }
  });
  async function open(x, cutting = false) {
    const a = x.seen?.article || x.arts.find(a => a.pdf), spot = (results().spots.get(spotKey(x.study, x.sheet))?.areas || []).filter(z => z.article === a), inSpot = z => a.pages[z.page].numbers.find(n => within([z], { page: z.page, n })), first = spot.find(inSpot), by = x.seen || (first && { hit: { page: first.page, n: inSpot(first) } }) || results().got.find(y => y.seen?.article === a && same(y.study) === same(x.study) && y.row === x.row && y.sheet === x.sheet)?.seen, mine = shown = { x, a, by, spot, cut: cutting, q: null, at: x.graph?.page || (by?.hit.page ?? 0) + 1, n: a.pages.length, doc: null }, btn = (see, label, sign) => `<button class="btn sm" type="button" data-see="${see}" aria-label="${T(label)}" title="${T(label)}">${sign}</button>`;
    box.innerHTML = `<div class="pv-head"><h2 id="cp-paper-h">${B(x.study)} · ${B(x.v)}</h2><div class="pv-tools">${a.pdf ? `${btn(-1, 'Previous page', '‹')}<span class="pv-pct" aria-live="polite"></span>${btn(1, 'Next page', '›')}` : ''}<button class="btn sm" type="button" data-see="shut">${T('Close')}</button></div></div><div class="pv-stage cp-stage" tabindex="0" role="region" aria-label="${T('The page of the article')}"></div><div class="cp-pf"><p class="pv-hint">${[x.row, x.col].filter(Boolean).map(B).join(' · ')}${x.seen ? '' : ` ${esc(saysOf(x)[0])}`}</p>${a.pdf && canRead(x) ? '<div class="cp-cut"></div>' : ''}</div>`; tools(); if (!box.open) box.showModal();
    if (!a.pdf) { const n = x.seen.hit.n, q = quote(a.pages[0], n), s = a.pages[0].runs[n.run].str.slice(n.from, n.to), i = q.indexOf(s); box.querySelector('.cp-stage').innerHTML = `<p class="cp-quote" dir="auto">${i < 0 ? esc(q) : `${esc(q.slice(0, i))}<mark>${esc(s)}</mark>${esc(q.slice(i + s.length))}`}</p>`; return; }
    try { const { doc } = await openPdf(a.file); if (shown !== mine) return doc.loadingTask.destroy(); mine.doc = doc; await paper(); } catch (e) { if (shown === mine) box.querySelector('.cp-stage').innerHTML = `<p class="cp-quote cv-err">${T(WHY[e?.why] || WHY.damaged)}</p>`; }
  }
  async function paper() {
    const s = shown, { a, at, x } = s; if (!s.doc) return; const stage = box.querySelector('.cp-stage'), job = s.job = {}; box.querySelector('.pv-pct').textContent = `${at} / ${s.n}`; box.querySelector('[data-see="-1"]').disabled = at < 2; box.querySelector('[data-see="1"]').disabled = at >= s.n;
    const p = await s.doc.getPage(at), turn = a.pages[at - 1].turn || 0, size = viewOf(p, turn), k = s.cut ? Math.min((stage.clientWidth - 24) / size.width, (stage.clientHeight - 24) / size.height) : Math.max(720, Math.min(1100, stage.clientWidth - 32)) / size.width, v = viewOf(p, turn, k * Math.min(2, devicePixelRatio || 1)), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
    await p.render({ canvas: c, viewport: v }).promise; if (shown !== s || s.job !== job) return;
    const hits = x.each.filter(y => y.hit && y.article === a && y.hit.page === at - 1), pct = (v, of) => `${100 * v / of}%`, sheet = document.createElement('div'); sheet.className = 'cp-sheet'; sheet.style.width = `${size.width * k}px`; sheet.append(c);
    for (const { hit: { n } } of hits) { const m = document.createElement('i'); m.style.cssText = `left:${pct(n.x - 2, size.width)};top:${pct(n.y - 2, size.height)};width:${pct(n.w + 4, size.width)};height:${pct(n.h + 4, size.height)}`; sheet.append(m); }
    for (const z of s.spot) if (z.page === at - 1) { const q = a.pages[z.page].runs[z.run], m = document.createElement('u'); m.style.cssText = `left:${pct(q.x - 3, size.width)};top:${pct(q.y - .85 * q.h, size.height)};width:${pct(q.w + 6, size.width)};height:${pct(1.15 * q.h, size.height)}`; sheet.append(m); }   // the rows people named
    stage.replaceChildren(sheet); frame(); const m = sheet.querySelector('i'); if (m) { stage.scrollTop = m.offsetTop - stage.clientHeight / 2; stage.scrollLeft = m.offsetLeft - stage.clientWidth / 2; } else stage.scrollTop = s.by?.hit.page === at - 1 ? s.by.hit.n.y * k - stage.clientHeight / 2 : 0;   // not found: where the rest of its row is
  }

  return {
    html, add, tab, on: () => !!list.length && !!results().got.length,
    // Where the value of a difference stands in the article, for the panel that settles it.
    say(study, col, v) { if (!list.length || !v) return ''; const l = results().got.filter(x => same(x.study) === same(study) && x.v === v), x = l.find(x => x.col === col) || l[0]; return x ? `<small>${T('In the article:')} ${esc(saysOf(x)[0])}${x.seen && where(x.seen) ? ` (${B(where(x.seen))})` : ''}</small>` : ''; },
    click(e) {
      const f = e.target.closest('[data-find]'), d = e.target.closest('[data-drop]'), b = e.target.closest('[data-finds]')?.dataset.finds; const line = e.target.closest('[data-line]'); if (line) { const x = results().lines?.[line.dataset.line], g = 'graph' in line.dataset; if (x) if (g && !x.arts[0].pdf) read(x, null); else open(x, g); return true; }
      if (f) { const x = results().got.find(x => x.key === f.dataset.find); if (x) open(x); return true; }
      if (d) { list = list.filter(a => String(a.id) !== d.dataset.drop); draw('#cp-add'); return true; } if (!b) return false;
      if (b === 'save') save(`pooled-article-check-${today()}.xlsx`, workbook([tab()]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); else if (b === 'names') { most = LIST; draw(`#${e.target.closest('.cp-names').querySelector('input').id}`); } else if (b === 'more') { most += LIST; draw(); } else { view = b; most = LIST; draw(`[data-finds="${b}"]`); } return true;
    },
    input(el) { if (!el.dataset.names) return false; Object.assign(names.all(), { [el.dataset.names]: el.value, [el.dataset.sheetNames]: el.value }); names.keep(); return true; },
    enter(el) { if (el.dataset.names) draw(`#${el.id}`); },
    change(el) { if (el.id === 'cp-add') { if (el.files.length) add(el.files); return true; } if (!el.dataset.paper) return false; const a = list.find(a => String(a.id) === el.dataset.paper); if (el.value === '*') delete a.pick; else a.pick = el.value; draw(`#${el.id}`); return true; },
    clear() { const was = list, read = new Map(byGraph); byGraph.clear(); list = []; errors = []; view = 'look'; return () => { list = was; for (const [k, v] of read) byGraph.set(k, v); }; },
  };
}
