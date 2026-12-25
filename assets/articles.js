// "Check against the articles" on the Extraction Comparison page: people add the articles, and Pooled shows where each number of their
// sheets is printed, or that it is not. It never calls a number wrong. source-check.js does the looking up, article-files.js the reading.
// The articles are kept only while the page is open. compare-page.js puts html() on the page and passes its events here.
import { index, lookUp, numbersOf, trouble } from './source-check.js';
import { quote, place } from './pdf-text.js';
import { readArticle, openPdf, viewOf, WHY } from './article-files.js';
import { same } from './extract.js';
import { workbook } from './export.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), LIST = 60;
// Columns whose numbers name the study and are not its results.
const NOT_VALUES = /\b(?:year|doi|pmid|pmcid|nct|registration|reference|ref|id|no\.?|page|date)\b|^#$|yıl|tarih|سنة|عام|تاريخ/iu;
const RANK = { missing: 0, away: 1, found: 2 }, year = s => /(?:19|20)\d\d/.exec(s)?.[0] || '', family = s => (/[\p{L}'’-]{2,}/u.exec(s)?.[0] || '').toLowerCase();

// Which studies of the sheets an article is about: the same first name and year, or the same name where only one study has it.
export function studiesOf(article, studies) {
  const text = [article.study, article.name].map(s => String(s).toLowerCase()), has = (s, w) => new RegExp(`(?<![\\p{L}])${w.replace(/[^\p{L}'’-]/gu, '')}(?![\\p{L}])`, 'iu').test(s), named = studies.filter(s => family(s) && text.some(x => has(x.replace(/_/g, ' '), family(s))));
  const exact = named.filter(s => year(s) && text.some(x => x.includes(year(s)))); if (exact.length) return exact;
  return named.length === 1 && !(year(named[0]) && year(article.name)) ? named : [];
}

// rows: [{ side, sheet, study, cells: [{ name, v }] }]. articlesOf(study): the articles to look in. → one entry for each cell with a number.
export function checkRows(rows, articlesOf) {
  const out = new Map(), groups = new Map(); for (const r of rows) { const k = JSON.stringify([r.side, r.sheet, same(r.study)]); groups.set(k, [...(groups.get(k) || []), r]); }
  for (const l of groups.values()) {
    const arts = articlesOf(l[0].study); if (!arts.length) continue;
    // What tells the rows of one study apart: their words that are not the same in all of them.
    const words = l.length < 2 ? [] : l[0].cells.map((c, i) => i).filter(i => new Set(l.map(r => r.cells[i]?.v)).size > 1 && l.some(r => r.cells[i]?.v && !numbersOf(r.cells[i].v).length && r.cells[i].v.length < 40)).slice(0, 2);
    const cells = l.flatMap(r => r.cells.flatMap(c => { const numbers = NOT_VALUES.test(c.name) ? [] : numbersOf(c.v); return numbers.length ? [{ r, c, numbers, row: words.map(i => r.cells[i].v).filter(Boolean).join(', ') }] : []; })), flat = cells.flatMap(c => c.numbers);
    const found = arts.map(a => lookUp(flat, a.index)); let at = 0;
    for (const { r, c, numbers, row } of cells) {
      const each = numbers.map(n => { const i = at++; return found.map((f, k) => ({ ...f[i], text: n.text, article: arts[k] })).sort((x, y) => RANK[y.state] - RANK[x.state] || !!x.sign - !!y.sign)[0]; }), worst = [...each].sort((x, y) => RANK[x.state] - RANK[y.state])[0];
      const blind = arts.flatMap(a => a.blind.map(p => p.page)), is = worst.state === 'missing' && blind.length ? 'unread' : worst.state, seen = each.find(x => x.hit) || null;
      const key = JSON.stringify([r.sheet, same(r.study), row, c.name, c.v]), old = out.get(key); if (old) { if (!old.sides.includes(r.side)) old.sides.push(r.side); continue; }
      out.set(key, { key, study: r.study, sheet: r.sheet, row, col: c.name, v: c.v, sides: [r.side], is, lost: each.filter(x => !x.hit).map(x => x.text), sign: each.some(x => x.sign), unclear: each.some(x => x.unclear), each, seen, arts, blind: [...new Set(blind)] });
    }
  }
  return [...out.values()];
}

// host: the page. rows(): the rows of the chosen sheets. draw(focus): draws the whole page again. save, today, t, T and B as on the page.
export function initArticles({ host, t, T, B, draw, rows, save, today }) {
  let list = [], errors = [], busy = '', view = 'look', most = LIST, memo = null, next = 1;
  const studies = l => [...new Map(l.map(r => [same(r.study), r.study])).values()].filter(Boolean), forStudy = (a, all) => (a.pick === undefined ? a.auto(all) : all.filter(s => same(s) === a.pick));
  const page = p => t('p. {n}', { n: p }), where = x => x.hit && [x.article.pdf ? page(x.hit.page + 1) : '', place(x.article.pages[x.hit.page], x.hit.n)].filter(Boolean).join(', ');
  const wrong = x => x.is !== 'found' || x.sign || x.unclear;
  function results() {
    const l = rows(), said = JSON.stringify([l, list.map(a => [a.id, a.pick])]); if (memo?.said === said) return memo; const all = studies(l), of = new Map(list.map(a => [a, forStudy(a, all).map(same)]));
    const got = checkRows(l, s => list.filter(a => of.get(a).includes(same(s)))); return memo = { said, all, of, got, without: all.filter(s => !list.some(a => of.get(a).includes(same(s)))) };
  }
  const saysOf = x => [{ found: t('Found'), away: t('Printed, but not beside the other numbers of this study'), missing: t('Not found'), unread: t('Not found, but part of the article could not be read: {l}', { l: x.blind.map(page).join(', ') }) }[x.is], x.lost.length && x.each.length > 1 ? t('Not there: {l}', { l: x.lost.join(', ') }) : '', x.sign ? t('The article prints it with the other sign, plus or minus.') : '', x.unclear ? t('A sign or point beside it is unclear in the file. Check it by eye.') : '', x.seen?.article.scan ? t('Read from a scan, so check it by eye.') : ''].filter(Boolean);
  const itemHTML = (x, i) => `<li class="cp-find${wrong(x) ? '' : ' ok'}"><div><b>${B(x.v)}</b>${x.sides.length < 2 && !x.sides.includes('') ? ` <span class="cp-who">${T('Only in {name}', { name: x.sides[0] })}</span>` : ''}<small>${[x.row, x.col, x.sheet].filter(Boolean).map(B).join(' · ')}</small></div><div>${saysOf(x).map(esc).join('<br>')}${x.seen ? `<small>${[where(x.seen) && B(where(x.seen)), `“${B(quote(x.seen.article.pages[x.seen.hit.page], x.seen.hit.n).slice(0, 180))}”`].filter(Boolean).join('<br>')}</small>` : ''}</div>${x.seen || x.arts.some(a => a.pdf) ? `<button class="btn sm" type="button" data-find="${esc(x.key)}">${T(x.seen ? 'Show it in the article' : 'Open the article')}<span class="sr"> ${B(x.study)} ${B(x.v)}</span></button>` : ''}</li>`;
  function articleHTML(a, m) {
    const on = m.of.get(a), auto = a.auto(m.all), id = `cp-p${a.id}`, note = [a.scan ? T('This is a scanned article. Its text was recognised from a picture, so some digits or signs may be wrong. Check its numbers by eye.') : '', a.blind.some(b => b.why === 'damaged') ? T('The text of these pages is damaged, so numbers on them may be missed: {l}. If you have a newer PDF or a Word copy, use that.', { l: a.blind.filter(b => b.why === 'damaged').map(b => page(b.page)).join(', ') }) : '',
      a.blind.some(b => b.why === 'picture') ? T(a.blind.length === a.pages.length ? 'This article is a picture without text, so Pooled cannot look for numbers in it. Use a copy whose text can be selected.' : 'These pages have no text, only a picture or nothing: {l}.', { l: a.blind.filter(b => b.why === 'picture').map(b => page(b.page)).join(', ') }) : '', a.cut ? T('Only the first {n} pages were read.', { n: a.pages.length }) : ''].filter(Boolean);
    return `<li><div class="cp-paper"><b class="cp-name">${B(a.name)}</b><button class="btn sm quiet" type="button" data-drop="${a.id}">${T('Remove')}<span class="sr"> ${B(a.name)}</span></button></div><div class="f"><label for="${id}">${T('Study in your sheets')}</label><select id="${id}" data-paper="${a.id}">${auto.length > 1 ? `<option value="*"${a.pick === undefined ? ' selected' : ''}>${esc(auto.join(', '))}</option>` : ''}<option value=""${on.length ? '' : ' selected'}>${T('Choose the study')}</option>${m.all.map(s => `<option value="${esc(same(s))}"${on.length === 1 && on[0] === same(s) ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>${note.map(n => `<p class="cv-note warn">${n}</p>`).join('')}</li>`;
  }
  function html() {
    const m = list.length ? results() : null, l = m?.got || [], look = l.filter(wrong), show = view === 'look' ? look : l, some = show.slice(0, most), groups = new Map(); for (const x of some) groups.set(same(x.study), [...(groups.get(same(x.study)) || []), x]);
    return `<section class="cp-arts" aria-labelledby="cp-a"><h2 id="cp-a">${T('Check against the articles')}</h2><p class="hint">${T('Add the articles, and Pooled looks in them for every number of your sheets and shows where each one is printed. It cannot tell whether a number belongs to the right group or outcome, so open the place and look.')}</p>
      ${list.length ? `<ul class="cp-papers">${list.map(a => articleHTML(a, m)).join('')}</ul>` : ''}<div class="cp-drop" data-articles><div class="tools"><label class="btn${list.length ? '' : ' primary'} cp-file">${T('Add articles')}<input class="sr" type="file" id="cp-add" multiple accept=".pdf,.docx"></label></div><p class="hint">${T('PDF or Word (.docx), several at once, or drop them here. They are not sent anywhere, and Pooled forgets them when you close or reload the page.')}</p></div>
      <p class="cp-busy" role="status">${esc(busy)}</p><div class="cv-err" role="alert">${errors.map(e => `<p><b>${B(e.name)}</b>: ${T(e.why)}</p>`).join('')}</div>${m?.without.length && m.without.length < m.all.length ? `<p class="cv-note">${T('Studies without an article yet: {l}', { l: m.without.join(', ') })}</p>` : ''}${
      l.length ? `<p class="cp-sum"><b>${T('{k} of {n} values are printed in the articles beside the other numbers of their study.', { k: l.filter(x => x.is === 'found').length, n: l.length })}</b> ${look.length ? T('A value that is not found can be right: it may be worked out, rounded, read from a figure or written in words.') : ''}</p><div class="cp-bar"><div class="seg" role="group" aria-label="${T('What to show')}"><button type="button" data-finds="look" aria-pressed="${view === 'look'}">${T('To look at ({n})', { n: look.length })}</button><button type="button" data-finds="all" aria-pressed="${view === 'all'}">${T('All values ({n})', { n: l.length })}</button></div><div class="tools"><button class="btn sm" type="button" data-finds="save">${T('Download this check')}</button></div></div>${
        [...groups.values()].map(g => `<h3>${B(g[0].study)}</h3><ul class="cp-finds">${g.map(itemHTML).join('')}</ul>`).join('') || `<p>${T('Nothing to look at. Every value was found.')}</p>`}${show.length > most ? `<button class="btn sm" type="button" data-finds="more">${T('Show more ({n})', { n: show.length - most })}</button>` : ''}` : m && !busy ? `<p class="cv-note">${T(m.all.length === m.without.length ? 'Choose the study of each article to start the check.' : 'There are no numbers to look for in these studies.')}</p>` : ''}</section>`;
  }
  const tab = () => [t('Articles'), [[t('Study'), t('Row'), t('Column'), t('Sheet'), t('File'), t('Value'), t('In the article'), t('Article'), t('Page'), t('Table'), t('Text')], ...results().got.map(x => { const s = x.seen, p = s && s.article.pages[s.hit.page]; return [x.study, x.row, x.col, x.sheet, x.sides.join(', '), x.v, saysOf(x).join(' '), (s ? [s.article] : x.arts).map(a => a.name).join(', '), s?.article.pdf ? s.hit.page + 1 : '', s ? place(p, s.hit.n) : '', s ? quote(p, s.hit.n) : '']; })]];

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
  let shown = null; document.getElementById('cp-paper')?.remove(); const box = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'cp-paper', className: 'pv' })); box.setAttribute('aria-labelledby', 'cp-paper-h');
  box.addEventListener('close', () => { shown?.doc?.loadingTask.destroy(); shown = null; box.innerHTML = ''; });
  box.addEventListener('click', e => { const b = e.target.closest('[data-see]')?.dataset.see; if (b === 'shut') box.close(); else if (b && shown) { shown.at = Math.min(shown.n, Math.max(1, shown.at + Number(b))); paper(); } });
  async function open(x) {
    const a = x.seen?.article || x.arts.find(a => a.pdf), by = x.seen || results().got.find(y => y.seen?.article === a && same(y.study) === same(x.study) && y.row === x.row && y.sheet === x.sheet)?.seen, mine = shown = { x, a, by, at: (by?.hit.page ?? 0) + 1, n: a.pages.length, doc: null }, btn = (see, label, sign) => `<button class="btn sm" type="button" data-see="${see}" aria-label="${T(label)}" title="${T(label)}">${sign}</button>`;
    box.innerHTML = `<div class="pv-head"><h2 id="cp-paper-h">${B(x.study)} · ${B(x.v)}</h2><div class="pv-tools">${a.pdf ? `${btn(-1, 'Previous page', '‹')}<span class="pv-pct" aria-live="polite"></span>${btn(1, 'Next page', '›')}` : ''}<button class="btn sm" type="button" data-see="shut">${T('Close')}</button></div></div><div class="pv-stage cp-stage" tabindex="0" role="region" aria-label="${T('The page of the article')}"></div><p class="pv-hint">${[x.row, x.col].filter(Boolean).map(B).join(' · ')}${x.seen ? '' : ` ${T('Not found')}`}</p>`; if (!box.open) box.showModal();
    if (!a.pdf) { const n = x.seen.hit.n, q = quote(a.pages[0], n), s = a.pages[0].runs[n.run].str.slice(n.from, n.to), i = q.indexOf(s); box.querySelector('.cp-stage').innerHTML = `<p class="cp-quote" dir="auto">${i < 0 ? esc(q) : `${esc(q.slice(0, i))}<mark>${esc(s)}</mark>${esc(q.slice(i + s.length))}`}</p>`; return; }
    try { const { doc } = await openPdf(a.file); if (shown !== mine) return doc.loadingTask.destroy(); mine.doc = doc; await paper(); } catch (e) { if (shown === mine) box.querySelector('.cp-stage').innerHTML = `<p class="cp-quote cv-err">${T(WHY[e?.why] || WHY.damaged)}</p>`; }
  }
  async function paper() {
    const s = shown, { a, at, x } = s; if (!s.doc) return; const stage = box.querySelector('.cp-stage'), job = s.job = {}; box.querySelector('.pv-pct').textContent = `${at} / ${s.n}`; box.querySelector('[data-see="-1"]').disabled = at < 2; box.querySelector('[data-see="1"]').disabled = at >= s.n;
    const p = await s.doc.getPage(at), turn = a.pages[at - 1].turn || 0, size = viewOf(p, turn), k = Math.max(720, Math.min(1100, stage.clientWidth - 32)) / size.width, v = viewOf(p, turn, k * Math.min(2, devicePixelRatio || 1)), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
    await p.render({ canvas: c, viewport: v }).promise; if (shown !== s || s.job !== job) return;
    const hits = x.each.filter(y => y.hit && y.article === a && y.hit.page === at - 1), pct = (v, of) => `${100 * v / of}%`, sheet = document.createElement('div'); sheet.className = 'cp-sheet'; sheet.style.width = `${size.width * k}px`; sheet.append(c);
    for (const { hit: { n } } of hits) { const m = document.createElement('i'); m.style.cssText = `left:${pct(n.x - 2, size.width)};top:${pct(n.y - 2, size.height)};width:${pct(n.w + 4, size.width)};height:${pct(n.h + 4, size.height)}`; sheet.append(m); }
    stage.replaceChildren(sheet); const m = sheet.querySelector('i'); if (m) { stage.scrollTop = m.offsetTop - stage.clientHeight / 2; stage.scrollLeft = m.offsetLeft - stage.clientWidth / 2; } else stage.scrollTop = s.by?.hit.page === at - 1 ? s.by.hit.n.y * k - stage.clientHeight / 2 : 0;   // not found: where the rest of its row is
  }

  return {
    html, add, tab, on: () => !!list.length && !!results().got.length,
    // Where the value of a difference stands in the article, for the panel that settles it.
    say(study, col, v) { if (!list.length || !v) return ''; const l = results().got.filter(x => same(x.study) === same(study) && x.v === v), x = l.find(x => x.col === col) || l[0]; return x ? `<small>${T('In the article:')} ${esc(saysOf(x)[0])}${x.seen && where(x.seen) ? ` (${B(where(x.seen))})` : ''}</small>` : ''; },
    click(e) {
      const f = e.target.closest('[data-find]'), d = e.target.closest('[data-drop]'), b = e.target.closest('[data-finds]')?.dataset.finds; if (f) { const x = results().got.find(x => x.key === f.dataset.find); if (x) open(x); return true; }
      if (d) { list = list.filter(a => String(a.id) !== d.dataset.drop); draw('#cp-add'); return true; } if (!b) return false;
      if (b === 'save') save(`pooled-article-check-${today()}.xlsx`, workbook([tab()]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); else if (b === 'more') { most += LIST; draw(); } else { view = b; most = LIST; draw(`[data-finds="${b}"]`); } return true;
    },
    change(el) { if (el.id === 'cp-add') { if (el.files.length) add(el.files); return true; } if (!el.dataset.paper) return false; const a = list.find(a => String(a.id) === el.dataset.paper); if (el.value === '*') delete a.pick; else a.pick = el.value; draw(`#${el.id}`); return true; },
    clear() { const was = list; list = []; errors = []; view = 'look'; return () => { list = was; }; },
  };
}
