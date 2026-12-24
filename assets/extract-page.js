// The extraction table on the PDF Reader page, "Your data": all studies at once with their details and results, or one outcome at
// a time with a source for each arm's numbers, and pasting from a spreadsheet. The data and the reader are in extract.js.
import * as X from './extract.js';
import { readPaper } from './paper.js';
import { waiting, partsOf, rawText, cellFor, convertCell, printCell } from './printed.js';
import { paperBox } from './paper-box.js';
import { readNumber } from './convert-page.js';
import { tableFile, readTable, WHY as FILE_WHY } from './table-file.js';
import { CHECKS, runChecks, keep, unkeep } from './checks.js';
import * as E from './export.js';
import { REPORT_NAME, toDOCX } from './report.js';
import { change as changeOf, correlation } from './convert.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LABEL = { mean: 'Mean', sd: 'SD', n: 'n', event: 'Events', lower: 'Lower 95% CI', upper: 'Upper 95% CI' }, RATIO_HINT = 'Paste the result as printed, such as HR 0.72 (95% CI 0.55–0.94). Pooled reads the numbers and keeps your words.';
const SOURCE = [
  ['quote', 'What the paper says', 'textarea', 'Paste the result as printed, such as 4 (2–6) or 12/40 (30%). Pooled reads the numbers and keeps your words.'],
  ['page', 'Page', 'input'], ['place', 'Table or figure', 'input'], ['how', 'How you got these numbers', 'textarea', 'Such as “from median and IQR, Luo and Wan” or “r = 0.5 assumed”.'],
];
// Why a row stays out of the analysis. Those that only wait to be converted have a line and a button of their own.
const OUT = { missing: 'numbers are missing', unread: 'a number cannot be read', sd0: 'an SD is 0', small: 'an arm has only 1 person', events: 'more events than people', limits: 'the ratio is not inside its CI' };
// Three trials from a Cochrane review of teaching adults to manage their asthma: Gibson et al. 2002, CD001117
// (dat.gibson2002 in R's metadat package). One outcome as means, the other as the number of people.
export const EXAMPLE = [
  'Study\t\tDays off work for intervention\t\t\tDays off work for control\t\t\n\t\tMean\tSD\tTotal\tMean\tSD\tTotal\nHeard 1999\tLast visit\t2.09\t5.93\t97\t2.66\t4.95\t94\nLahdensuo 1996\tLast visit\t2.8\t9\t56\t4.8\t7.2\t59\nNeri 1996\tLast visit\t2.1\t8\t32\t5.1\t14\t33',
  'Study\t\tAny day off work for intervention\t\tAny day off work for control\t\n\t\tEvent\tTotal\tEvent\tTotal\nHeard 1999\tLast visit\t34\t97\t36\t94\nLahdensuo 1996\tLast visit\t13\t56\t25\t59',
  'Study\tCountry\tDesign\nHeard 1999\tAustralia\tRCT\nLahdensuo 1996\tFinland\tRCT\nNeri 1996\tItaly\tRCT',
];

// host: the element to fill. t: translate. toast: a short message. go('graph/…'): open a figure in Graph Reader.
// store: { read, write } keeps the table for the next visit. save(name, data, type): download a file.
// paper: { open(mark), isOpen(), refresh() }, the PDF beside the table (pdf-page.js).
// analyze(handOver, replace): fill the Analyze page; returns how many studies are in the way, or 0 when done.
// auto: { read, write } keeps whether a printed median, SE, CI or percentage is converted as soon as it is added. Off unless someone turns it on.
// project: { changed(), leaving(key) }, told when the table changes and before it is cleared (project-page.js).
export function initExtract({ host, t, note = () => '', toast, go, store, auto: pref, save: download, analyze, paper, project }) {
  const T = (s, v) => esc(t(s, v)), $ = s => host.querySelector(s);
  let st = null; try { st = store.read(); } catch { /* nothing saved */ }
  let kept = JSON.stringify(st?.p);   // the table in the browser's storage, as this tab last saw it
  let p = X.valid(st?.p) || X.empty();
  let was = X.numbersOf(p);   // the numbers at the last save, to see which are new (extract.js, stamp)
  let at = { outcome: st?.at?.outcome ?? null, control: st?.at?.control ?? null, sub: st?.at?.sub ?? '' };
  let tab = '', fresh = '', panel = null, open = null, sets = false, allFields = false, typing = false, saveFailed = false;   // tab: what is open in the list. 'studies': all studies and outcomes, 'table': one outcome, '': nothing. fresh: the row just added from a paper. panel: { paste, as, name }, { add }, or for an Excel file { file, base, book } with several sheets and { file, base, heads, paste } with one
  const past = [];
  let group = null, naming = null;   // with 'studies' open: null for everything, else the file whose outcomes are shown. naming: { kind, key }, the heading being renamed
  const box = paperBox(t); let ask = null, reading = null;   // ask: { answers, n, needN, on } for the open source form; reading: what its words come to

  let auto = false; try { auto = pref?.read() === true; } catch { /* off */ }
  let xp = { left: false, times: false, cmp: 0, r: '', ask: 0, of: '' };   // the export part: what is open, the comparison and r in use, and the studies Analyze would replace with those of an outcome (of)
  let chg = null;   // the boxes of the open baseline and final form

  let ck = { open: null, key: null };   // the check whose list is open, and the flag being given a reason

  const outcome = () => p.outcomes.find(o => o.id === at.outcome) || p.outcomes[0] || null;
  const rows = () => { const o = outcome(); return o ? p.rows.filter(r => r.outcome === o.id) : []; };
  const snap = () => { past.push(JSON.stringify({ p, at })); if (past.length > 50) past.shift(); const b = $('[data-act="undo"]'); if (b) b.disabled = false; };
  function save() {
    was = X.stamp(p, was, X.today());
    try { store.write({ p, at }); saveFailed = false; kept = JSON.stringify(p); } catch { saveFailed = true; }
    project?.changed(); const el = $('.ex-save'); if (el) el.textContent = saveFailed ? t('This browser could not save your last change. Its storage may be full or switched off, so keep a copy elsewhere.') : '';
  }
  // Another tab changed the table: show that one here, so that the next save does not put the old one back. The steps for Undo
  // go, because they hold the table as it was before the other tab's change.
  function sync() {
    if (saveFailed) return; let s = null; try { s = store.read(); } catch { return; } const now = JSON.stringify(s?.p), q = now && now !== kept && X.valid(s.p); if (!q) return;
    kept = now; p = q; was = X.numbersOf(p); past.length = 0; typing = false; xp.ask = 0; ck.key = null; if (open && !p.rows.some(r => r.id === open.split('/')[0] && p.arms.some(a => a.id === open.split('/')[1]))) open = chg = null; draw(); project?.changed();
  }
  const change = fn => { snap(); fn(); save(); draw(); };
  const newRow = (name = '') => { const r = { id: X.nextId(p, 'r'), study: name, outcome: outcome().id, time: '', cells: {} }; p.rows.push(r); return r; };
  // A study nobody uses any more, with nothing written about it, goes. all: also when something is, because it came with the file.
  const prune = (name, all) => { const s = p.studies.find(x => x.name === name); if (s && !p.rows.some(r => r.study === name) && (all || !Object.values(s.info).some(Boolean))) p.studies.splice(p.studies.indexOf(s), 1); };
  function setStudy(row, name) {
    const was = row.study, clean = name.replace(/\s+/g, ' ').trim(), hit = clean && X.findStudy(p, clean);
    if (clean && !hit) p.studies.push({ name: clean, info: {} });
    row.study = hit ? hit.name : clean; if (was !== row.study) prune(was);
  }

  // The arm names Pooled gives are translated; the ones you type are not.
  const armName = a => (a.name === 'Intervention' || a.name === 'Control' ? t(a.name) : /^Arm \d+$/.test(a.name) ? t('Arm {n}', { n: a.name.slice(4) }) : a.name);

  // What a column holds, and for a ratio the two arms it compares.
  const keyName = (o, k) => (k === 'est' ? o.sm : t(LABEL[k])), sideName = (o, a) => { const ref = X.refOf(p, o); return ref ? t('{e} vs {c}', { e: armName(a), c: armName(ref) }) : armName(a); }, outName = o => (o.kind === 'ratio' ? `${o.name} (${o.sm})` : o.name);

  // ---- the cell a click in the paper fills: at.cell = { r, a, k }
  const cells = () => { const o = outcome(); return o ? rows().flatMap(r => X.armsShown(p, o).flatMap(a => X.KEYS[o.kind].filter(k => k === 'n' || !waiting(r.cells[a.id])).map(k => ({ r: r.id, a: a.id, k })))) : []; };
  const isAt = c => at.cell && c.r === at.cell.r && c.a === at.cell.a && c.k === at.cell.k, here = () => (tab === 'table' && !panel && cells().find(isAt)) || null;
  const free = c => !p.rows.find(r => r.id === c.r).cells[c.a]?.[c.k];
  // After a number: the next empty cell of this row, then of the study's other rows.
  const nextFree = c => { const all = cells(), i = all.findIndex(x => x.r === c.r && x.a === c.a && x.k === c.k), name = p.rows.find(r => r.id === c.r).study, l = [...all.slice(i + 1), ...all.slice(0, i)].filter(free); return l.find(x => x.r === c.r) || (name && l.find(x => p.rows.find(r => r.id === x.r).study === name)) || null; };
  const aboutCell = c => { const r = p.rows.find(x => x.id === c.r), o = p.outcomes.find(x => x.id === r.outcome); return { study: r.study, time: r.time, arm: sideName(o, p.arms.find(a => a.id === c.a)), label: keyName(o, c.k) }; };
  function aimed() {
    for (const el of host.querySelectorAll('.pd-at')) el.classList.remove('pd-at'); if (!paper?.isOpen()) return; const c = here(), el = c && $(`[data-row="${c.r}"] [data-f="${c.a}.${c.k}"]`);
    if (el) { el.classList.add('pd-at'); const w = $('.ex-wrap'), b = el.getBoundingClientRect(), v = w.getBoundingClientRect(), left = v.left + 180; if (w.scrollWidth > w.clientWidth + 4 && document.dir !== 'rtl') { if (b.right > v.right) w.scrollLeft += b.right - v.right + 20; else if (b.left < left) w.scrollLeft -= left - b.left + 10; } }
    paper.refresh();
  }

  // ---- drawing
  function draw() {
    const none = !p.outcomes.length && !p.studies.length, was = $('.ex-wrap'), y = was?.scrollTop || 0, x = was?.scrollLeft || 0;
    flags = runChecks(p, { arm: armName, t });
    host.innerHTML = `<section class="card ex"><h2 class="sr">${T('Your data')}</h2>${panel ? panelHTML() : ''}${none ? (panel ? '' : emptyHTML()) : listHTML()}<p class="cv-err ex-save" role="status"></p></section>`;
    const wrap = $('.ex-wrap'); if (wrap) { wrap.scrollTop = y; wrap.scrollLeft = x; }
    if (saveFailed) save();
    if (panel?.paste !== undefined) found();
    marks(); readQuote(); drawChecks(); drawChange(); drawExport(); aimed();
  }
  // What the checks found for this outcome: one closed line for each kind, with the numbers marked in the table.
  let flags = [], shown = '';
  function drawChecks() {
    const el = $('.ck-box'), o = outcome(); if (!el || !o) return;
    flags = runChecks(p, { arm: armName, t }); const mine = flags.filter(f => f.outcomes.includes(o.id)), todo = mine.filter(f => !f.kept), done = mine.filter(f => f.kept);
    const words = f => `<b><bdi>${esc(f.study)}</bdi></b> <span>${T(...f.text)}</span>`, one = f => {
      const more = todo.filter(x => x.code === f.code).length, show = `<button class="btn sm quiet" type="button" data-act="ck-show" data-key="${esc(f.key)}" aria-label="${esc(`${t('Show in the table')}: ${f.study}`)}">${T('Show in the table')}</button>`;
      return `<li>${words(f)}${ck.key === f.key ? `<div class="ck-form f"><label for="ck-why">${T('Why are these numbers right?')}</label><input id="ck-why" type="text" data-why autocomplete="off" aria-describedby="ck-e"><small class="cv-err" id="ck-e"></small>${more > 1 ? `<label class="ck-all"><input type="checkbox" data-all> ${T('Use this reason for all {n} in this list', { n: more })}</label>` : ''}<div class="tools"><button class="btn primary sm" type="button" data-act="ck-save">${T('Keep them')}</button><button class="btn sm quiet" type="button" data-act="ck-no">${T('Cancel')}</button></div></div>`
        : `<div class="tools">${show}<button class="btn sm quiet" type="button" data-act="ck-keep" data-key="${esc(f.key)}" aria-label="${esc(`${t('Keep, with a reason')}: ${f.study}`)}">${T('Keep, with a reason')}</button></div>`}</li>`;
    };
    const kinds = Object.keys(CHECKS).filter(c => todo.some(f => f.code === c));
    const score = o.kind === 'mean' && !o.min && !o.max && /score|severity|scale|\b(vas|nrs|apgar)\b|pain|skor|şiddet|ağrı|مقياس|شدة|درجة|ألم/i.test(o.name) && rows().some(r => p.arms.some(a => X.filled(r.cells[a.id])));
    const any = p.rows.some(r => p.arms.some(a => X.filled(r.cells[a.id])));
    const html = !any ? '' : `<h3 class="ck-n${todo.length ? ' some' : ''}">${todo.length ? T('{n} to check', { n: todo.length }) : T('Nothing to check')}</h3>${
      kinds.map(c => { const l = todo.filter(f => f.code === c); return `<details class="ck" data-code="${c}"${ck.open === c ? ' open' : ''}><summary>${T(CHECKS[c].title)} <b>${l.length}</b></summary><p>${T(CHECKS[c].why)}</p>${c === 'shared' ? note('several') : ''}<ul>${l.map(one).join('')}</ul></details>`; }).join('')
    }${done.length ? `<details class="ck-kept"${ck.kept ? ' open' : ''}><summary>${T('Kept with a reason ({n})', { n: done.length })}</summary><ul>${done.map(f => `<li>${words(f)}<q><bdi>${esc(f.kept)}</bdi></q><div class="tools"><button class="btn sm quiet" type="button" data-act="ck-back" data-key="${esc(f.key)}" aria-label="${esc(`${t('Check again')}: ${f.study}`)}">${T('Check again')}</button></div></li>`).join('')}</ul></details>` : ''}${
      score ? `<p class="ck-hint">${T('Is this a score, such as 0 to 10? Set its lowest and highest value, and Pooled checks that the numbers fit.')} <button class="btn sm quiet" type="button" data-act="ck-scale">${T('Set the scale')}</button></p>` : ''}`;
    if (html !== shown || !el.firstChild) {   // redrawn only when something changed, so a click on it is never lost
      const why = $('[data-why]')?.value, all = $('[data-all]')?.checked; el.innerHTML = shown = html;
      if (why && $('[data-why]')) { $('[data-why]').value = why; if (all && $('[data-all]')) $('[data-all]').checked = true; }
    }
    const on = new Set(todo.filter(f => f.code !== 'times' && f.code !== 'shared').flatMap(f => f.cells.map(c => c.join('/'))));
    for (const i of host.querySelectorAll('[data-f*="."]')) i.classList.toggle('ck-on', on.has(`${rowOf(i)?.id}/${i.dataset.f.replace('.', '/')}`));
  }
  const flagOf = b => flags.find(f => f.key === b.dataset.key);
  // What the pasted words mean for this cell, shown before anything changes. A cell that already has its numbers is left alone until you type.
  function readQuote() {
    const el = $('.pb'); if (!el) return;
    const [rid, aid] = open.split('/'), row = p.rows.find(r => r.id === rid), c = row?.cells[aid] || {}, o = outcome();
    reading = null; if (ask?.id !== open) ask = { id: open, answers: {}, n: '', on: !X.filled(c) };
    const r = ask.on ? readPaper(c.src?.quote, { answers: ask.answers, want: o.kind, sm: o.sm }) : { state: 'empty' }; if (r.state === 'empty') { el.innerHTML = ''; return; }
    if (r.state !== 'ok') { el.innerHTML = (r.state === 'ask' ? box.ask(r) : box.no(r.code, r.vars)) + box.again(ask.answers); return; }
    const x = cellFor(r, o.kind, ask.needN ? ask.n : c.n, o.sm, auto); if (x.needs) ask.needN = true; if (x.about) ask.about = x.about;
    const keys = X.KEYS[o.kind], old = x.cell && keys.filter(k => c[k] && (x.cell[k] ? c[k] !== x.cell[k] : waiting(x.cell) && k !== 'n'));
    const nBox = ask.needN ? `<div class="f pb-pn"><label for="pb-n">${T('n, the people in this arm')}</label><input id="pb-n" type="text" inputmode="numeric" dir="ltr" data-pn autocomplete="off" value="${esc(ask.n)}">${ask.about ? `<small class="cv-hint">${T('By the percentage, about {n}.', { n: ask.about })}</small>` : ''}</div>` : '';
    if (x.cell) reading = x;
    el.innerHTML = `${box.numbers(r.v, r.v.sm)}${nBox}${x.code ? box.no(x.code, x.vars) : ''}${x.cell ? `<div class="pb-to">${x.how.length ? `<p>${x.how.map(([s, v]) => T(s, v)).join(' ')}</p>${box.numbers(x.cell, o.sm)}` : ''}${box.notes(x.notes)}${old.length ? `<p class="cv-note">${T('Replaces: {list}.', { list: box.list(Object.fromEntries(old.map(k => [k, c[k]])), o.sm) })}</p>` : ''}</div>` : ''}<div class="tools">${x.cell ? `<button class="btn primary sm" type="button" data-act="paper-use">${T('Use these numbers')}</button>` : ''}${box.again(ask.answers)}</div>`;
  }
  const undoBtn = () => `<button class="btn sm quiet" type="button" data-act="undo"${past.length ? '' : ' disabled'}>${T('Undo')}</button>`;
  const fileBtn = cls => `<button class="${cls}" type="button" data-act="table-file">${T('Open a file')}</button><input type="file" data-tablefile accept=".xlsx,.csv,.tsv,.json" aria-label="${T('Open an Excel, CSV or Pooled table file')}" hidden>`;
  const emptyHTML = () => `<div class="ex-empty"><p class="hint">${T('Paste a sheet you already have, or add an outcome and type the numbers yourself.')}</p>
    <div class="tools"><button class="btn" type="button" data-act="paste">${T('Paste from a sheet')}</button><button class="btn" type="button" data-act="add-outcome">${T('Add an outcome')}</button><button class="btn quiet" type="button" data-act="example">${T('Example')}</button>${fileBtn('btn quiet')}${past.length ? undoBtn() : ''}</div></div>`;

  function panelHTML() {
    if (panel.add) return `<div class="ex-panel ex-add"><h2>${T('Add an outcome')}</h2><div class="cv-row">
      <div class="f"><label for="ex-new">${T('Outcome name')}</label><input id="ex-new" type="text" data-new autocomplete="off" aria-describedby="ex-new-e" value="${esc(panel.name || '')}"><small class="cv-err" id="ex-new-e">${panel.error ? T(panel.error) : ''}</small></div>
      <div class="f"><label for="ex-kind">${T('What the papers give')}</label><select id="ex-kind" data-newkind><option value="mean">${T('Mean and SD')}</option><option value="event"${panel.kind === 'event' ? ' selected' : ''}>${T('Number of events')}</option>${Object.entries(X.RATIOS).map(([k, l]) => `<option value="${k}"${panel.kind === k ? ' selected' : ''}>${T(l)}</option>`).join('')}</select></div></div>
      <div class="tools"><button class="btn primary sm" type="button" data-act="add-ok">${T('Add')}</button><button class="btn sm quiet" type="button" data-act="panel-no">${T('Cancel')}</button></div></div>`;
    const tools = off => `<div class="tools"><button class="btn primary sm" type="button" data-act="paste-ok"${off ? ' disabled' : ''}>${T('Add to the table')}</button><button class="btn sm quiet" type="button" data-act="paste-no">${T('Cancel')}</button></div>`;
    if (panel.book) return `<div class="ex-panel"><h2><bdi>${esc(panel.file)}</bdi></h2><p class="hint">${T('Each sheet becomes an outcome under this file.')}${files().includes(panel.base) ? ` ${T('A file with this name is already here, so its numbers are updated.')}` : ''}</p><ul class="ex-tabs">${panel.book.map((x, i) => { const r = x.read, l = v => v.map(y => `<bdi>${esc(y)}</bdi>`).join(' · ');
      return `<li><label><input type="checkbox" data-tab="${i}"${x.on ? ' checked' : ''}${r.kind ? '' : ' disabled'}> <b><bdi>${esc(x.name)}</bdi></b> <small>${esc(!r.kind ? t('No table found in this sheet.') : [r.kind === 'studies' ? t('Study details') : [...new Set(r.outcomes.map(o => kindName(o)))].join(', '), count(r.studies.length, '1 study', '{n} studies')].join(' · '))}</small></label>${
        r.looks ? `<p class="cv-note warn">${T('These headings look like results, but Pooled could not match them to arms, so they go under Study details as text:')} ${l(r.looks)}</p>` : ''}${r.skipped.length ? `<p class="cv-note warn">${T('Left out, because Pooled could not tell what they are:')} ${l(r.skipped)}</p>` : ''}</li>`; }).join('')}</ul>${tools(!panel.book.some(x => x.on))}</div>`;
    if (panel.file) return `<div class="ex-panel"><h2><bdi>${esc(panel.file)}</bdi></h2><div class="ex-found" aria-live="polite"></div>${tools(true)}</div>`;
    return `<div class="ex-panel"><h2>${T('Paste from a sheet')}</h2><p class="hint">${T('In Excel or Google Sheets, select one whole tab with its headings, copy it, and paste it below. Do one tab at a time.')}</p>
      <div class="f"><label for="ex-paste">${T('Copied cells')}</label><textarea id="ex-paste" data-paste rows="6" dir="ltr" spellcheck="false">${esc(panel.paste)}</textarea></div>
      <div class="ex-found" aria-live="polite"></div>
      ${tools(true)}</div>`;
  }
  const kindName = o => t(o.kind === 'ratio' ? X.RATIOS[o.sm] : o.kind === 'event' ? 'Number of events' : 'Mean and SD');
  // The other columns of a sheet in the order they have there. heads: its headings (sheets.js, headsOf)
  function inOrder(r, heads) {
    if (!r.order || !heads) return r; const order = []; for (const h of heads) { const f = r.fields.find(x => X.same(x) === h && !order.includes(x)); if (f) order.push(f); else if (!order.includes('')) order.push(''); }
    if (!order.includes('')) order.push(''); return { ...r, order: [...order, ...r.fields.filter(f => !order.includes(f))] };
  }
  // What the pasted sheet holds, before anything is added.
  let read = null;
  const ready = () => !!read?.kind && (read.outcomes.every(o => o.name) || !!panel.name?.trim());
  function found() {
    const box = $('.ex-found'), ok = $('[data-act="paste-ok"]'); read = panel.paste.trim() ? inOrder(X.readSheet(panel.paste, panel.as), panel.heads) : null; ok.disabled = !ready();
    if (!read) { box.innerHTML = ''; return; }
    const pick = `<div class="f ex-as"><label for="ex-as">${T('Read this as')}</label><select id="ex-as" data-as><option value="outcomes"${(panel.as || read.kind) === 'outcomes' ? ' selected' : ''}>${T('Results for each arm')}</option><option value="studies"${(panel.as || read.kind) === 'studies' ? ' selected' : ''}>${T('Study details')}</option></select></div>`;
    if (!read.kind) { box.innerHTML = `${panel.as ? pick : ''}<p class="cv-note warn">${T('No table found here. Results need two heading rows: the outcome and arm on top, then Mean, SD and Total, or Event and Total. One row also works, such as Events drug, N drug, Events placebo, N placebo. Ratios need HR, OR or RR, then Lower and Upper.')}</p>`; return; }
    const m = X.merge(p, read, { name: panel.name || '', file: panel.base }), got = read.outcomes.map(o => X.outcomeLike(m.p, { ...o, name: o.name || panel.name || '', file: panel.base })), names = l => l.map(x => `<bdi>${esc(x)}</bdi>`).join(' · ');
    const line = (label, html) => `<div><dt>${T(label)}</dt><dd>${html}</dd></div>`, unnamed = read.outcomes.some(o => !o.name);
    box.innerHTML = `${pick}${unnamed ? `<div class="f"><label for="ex-name">${T('Outcome name')}</label><input id="ex-name" type="text" data-name autocomplete="off" value="${esc(panel.name || '')}"></div>` : ''}<dl class="ex-dl">${
      read.kind === 'outcomes' ? line('Outcomes', `${read.outcomes.length}${read.outcomes.length && !unnamed ? `: ${names(read.outcomes.map(outName))}` : ''}`) + line(...(read.outcomes.every(o => o.kind === 'ratio') ? ['Comparison', names([...new Set(read.outcomes.map(o => { const q = got[read.outcomes.indexOf(o)], ref = X.refOf(m.p, q), e = armName(X.armsOf(m.p, q)[0]); return ref ? t('{e} vs {c}', { e, c: armName(ref) }) : e; }))])] : ['Arms', names(m.p.arms.filter(a => got.some(o => X.armsShown(m.p, o).includes(a))).map(armName))])) + line('Numbers', m.numbers) : line('Details', `${read.fields.length}: ${names(read.fields)}`)
    }${line('Studies', read.studies.length)}${p.studies.length && m.newStudies.length ? line('Studies not in your table yet', names(m.newStudies)) : ''}${m.replaced ? line('Values that will be replaced', m.replaced) : ''}</dl>${
      read.looks ? `<p class="cv-note warn">${T('These headings look like results, but Pooled could not match them to arms, so they go under Study details as text:')} ${names(read.looks)}<br>${T('To add them as results, give each arm a count or mean, an SD if there is a mean, and an N, such as Events drug, N drug, Events placebo, N placebo.')}</p>` : ''}${
      p.studies.length && m.newStudies.length ? `<p class="cv-note">${T('If one of the new studies is already in your table under another spelling, cancel and make the names match first.')}</p>` : ''}${
      read.folded ? `<p class="cv-note warn">${T('This sheet names {n} different arms. In each study, placebo, waiting list or usual care goes under Control and the other arm under Intervention. Check them: each arm’s own name is under Study details.', { n: read.folded })}</p>` : ''}${
      read.skipped.length ? `<p class="cv-note warn">${T('Left out, because Pooled could not tell what they are:')} ${names(read.skipped)}</p>` : ''}`;
  }

  // ---- using the table: files to download, and the Analyze page
  const opts = () => ({ arm: armName, t, control: at.control });
  function current(o = outcome()) {
    const list = o ? E.analyses(p, opts()).filter(a => a.outcome === o) : [], mine = o === outcome(); if (mine && !list[xp.cmp]) xp.cmp = 0;
    const a = list[mine ? xp.cmp : 0], groups = a ? E.groupings(p, a) : []; return { list, a, groups, sub: groups.includes(at.sub) ? at.sub : '' };
  }
  function drawExport() {
    const el = $('.xp-box'); if (!el) return; freshLine(); const { list, a, groups, sub } = current();
    if (!a) { el.innerHTML = ''; return; }
    const left = a.rows.filter(r => r.why && r.why !== 'time' && r.why !== 'convert'), wait = a.rows.filter(r => r.why === 'convert').length, multi = E.choices(a);
    const pick = (k, label, options, val, hint) => `<div class="f"><label for="xp-${k}">${T(label)}</label><select id="xp-${k}" data-xp="${k}">${options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>${hint ? `<small class="cv-hint">${T(hint)}</small>` : ''}</div>`;
    const picks = [list.length > 1 && pick('cmp', 'Comparison', list.map((x, i) => [i, x.comparison]), xp.cmp), a.c && a.scn !== 'generic' && X.armsShown(p, outcome()).length > 2 && pick('control', 'Compare with', X.armsShown(p, outcome()).map(x => [x.id, armName(x)]), a.c.id),
      groups.length && pick('sub', 'Subgroups', [['', t('No groups')], ...groups.map(g => [g, g])], sub), E.varies(a) && pick('r', 'Assumed correlation (r)', [['', t('As in the table')], ...E.RS.map(r => [r, `r = ${r}`])], xp.r, 'The files also hold the SDs at each of these.')].filter(Boolean).join('');
    const html = `${picks ? `<div class="cv-row">${picks}</div>` : ''}${
      wait ? `<div class="xp-wait"><p>${wait === 1 ? T('1 study is not in the analysis yet, because its numbers are still as the paper prints them.') : T('{n} studies are not in the analysis yet, because their numbers are still as the paper prints them.', { n: wait })}</p><button class="btn sm" type="button" data-act="xp-conv">${T(a.outcome.kind === 'event' ? 'Convert into events' : 'Convert into mean and SD')}</button></div>` : ''}${
      multi.length ? `<details class="cv-why xp-times"${xp.times ? ' open' : ''}><summary>${multi.length === 1 ? T('1 study has more than one row. Choose which counts') : T('{n} studies have more than one row. Choose which count', { n: multi.length })}</summary><p>${T('An analysis uses each study once. Pooled takes its first row unless you choose another.')}</p><div class="cv-row">${
        multi.map((m, i) => `<div class="f"><label for="xp-u${i}"><bdi>${esc(m.study)}</bdi></label><select id="xp-u${i}" data-use>${m.rows.map((r, j) => `<option value="${r.row.id}"${r === m.at ? ' selected' : ''}>${esc(r.time || t('Row {n}', { n: j + 1 }))}</option>`).join('')}</select></div>`).join('')}</div></details>` : ''}${
      left.length ? `<details class="cv-why xp-left"${xp.left ? ' open' : ''}><summary>${left.length === 1 ? T('1 study is left out') : T('{n} studies are left out', { n: left.length })}</summary><ul>${left.map(r => `<li><bdi>${esc(r.study)}</bdi>: ${T(OUT[r.why])}</li>`).join('')}</ul></details>` : ''}`;
    el.innerHTML = html && `<section class="xp" aria-label="${T('Use these results')}">${html}</section>`;
  }
  const send = (force, o) => {
    const { a, sub } = current(o); if (!a) return; const n = analyze(E.handOver(p, a, { ...opts(), subgroup: sub, r: xp.r && E.varies(a) ? Number(xp.r) : null }), force), asked = xp.ask;
    xp.ask = n || 0; xp.of = o.id; if (n || asked) draw(); if (n) focus('[data-act="xp-yes"]');
  };
  // The file a line is for: its place in the list, because a name can hold anything.
  const fileAt = id => (id?.startsWith('file:') ? files()[+id.slice(5)] : undefined);
  // A file with the whole table, or with the outcome or the Excel file of the line it was asked on.
  function file(b, name, ext, type, make, alt = '') {
    const o = p.outcomes.find(x => x.id === b.dataset.out), f = fileAt(b.dataset.out), title = o ? outName(o) : f, q = o ? X.only(p, [o.id]) : f === undefined ? p : X.only(p, outsOf(f).map(x => x.id)), own = title !== undefined ? `pooled-${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'outcome'}` : '';
    const all = E.analyses(q, opts()), sub = all.some(a => E.groupings(q, a).includes(at.sub)) ? at.sub : '', m = b.closest('.ex-more'); if (m) { m.open = false; m.querySelector('summary').focus(); }
    download(`${own ? `${own}${name.replace(/^pooled-(extraction|table)/, '')}` : name}${ext}`, make(q, { ...opts(), subgroup: sub, ...(own ? { csv: `${own}.csv` } : {}) }), type, ...(alt ? [`${own || name}${ext}${alt}`] : []));
  }

  // ---- a change from baseline and final values, inside the source form
  const own = c => { const s = c?.src; if (!s?.s0 || !s.s1 || s.r || !c.sd) return null; const x = correlation({ sd_base: readNumber(s.s0), sd_final: readNumber(s.s1), sd_change: readNumber(c.sd) }); return x.error ? null : x.r; };
  const known = () => rows().flatMap(r => p.arms.map(a => ({ r: own(r.cells[a.id]), study: r.study, arm: armName(a), id: `${r.id}/${a.id}` }))).filter(x => x.r !== null && x.id !== open);
  const chgHTML = () => { const box = (k, l) => `<div class="f"><label for="ch-${k}">${T(l)}</label><input id="ch-${k}" type="text" data-c="${k}" dir="ltr" autocomplete="off" value="${esc(chg[k])}"></div>`;
    return `<details class="cv-why ex-chg"${chg.open ? ' open' : ''}><summary>${T('Work out the change from baseline and final values')}</summary><div class="cv-row">${box('m0', 'Baseline mean')}${box('s0', 'Baseline SD')}${box('m1', 'Final mean')}${box('s1', 'Final SD')}${box('r', 'Correlation (r)')}</div><label class="ck-all"><input type="checkbox" data-c="ra"${chg.ra ? ' checked' : ''}>${T('This r is assumed, not taken from a study')}</label><div class="ex-chg-r"></div><button class="btn sm" type="button" data-act="chg-use">${T('Use this change')}</button><p class="cv-err" role="alert"></p></details>`; };
  const chgNow = () => changeOf({ mean_base: readNumber(chg.m0), sd_base: readNumber(chg.s0), mean_final: readNumber(chg.m1), sd_final: readNumber(chg.s1), r: readNumber(chg.r) });
  const tidy = (x, n) => String(Number(x.toPrecision(n)));
  const readable = keys => keys.every(k => Number.isFinite(readNumber(chg[k]) ?? NaN));
  function drawChange() {
    const el = $('.ex-chg-r'); if (!el || !chg) return; const c = srcCell(), out = [];
    if (readable(['m0', 's0', 'm1', 's1', 'r'])) { const x = chgNow(); if (!x.error) out.push(`<p class="ex-chg-n">${T('Change {mean}, SD {sd}', { mean: tidy(x.mean, 10), sd: tidy(x.sd, 6) })}</p>`); }
    if (!c.src?.r && c.sd && readable(['s0', 's1'])) { const x = correlation({ sd_base: readNumber(chg.s0), sd_final: readNumber(chg.s1), sd_change: readNumber(c.sd) }); if (!x.error) out.push(`<p>${T('With the SD already in the table, {sd}, this study’s own correlation is r = {r}.', { sd: c.sd, r: x.r.toFixed(2) })}</p>${c.src?.s0 ? '' : `<button class="btn sm" type="button" data-act="chg-keep">${T('Keep it for the other studies')}</button>`}`); }
    for (const k of known()) out.push(`<button class="btn sm" type="button" data-act="chg-r" data-id="${k.id}">${T('Use r = {r} from {study}, {arm}', { r: k.r.toFixed(2), study: k.study, arm: k.arm })}</button>`);
    el.innerHTML = out.join('');
  }
  const chgStart = () => { const c = p.rows.find(r => r.id === open?.split('/')[0])?.cells[open.split('/')[1]], s = c?.src || {}; chg = { m0: s.m0 || '', s0: s.s0 || '', m1: s.m1 || '', s1: s.s1 || '', r: s.r || '0.5', ra: s.r ? !!s.ra : true, from: '', open: false, id: open }; };

  // Outcomes from an Excel file stand under it, and the ones typed or pasted here ('') under a line of their own.
  const fileOf = o => o.file ?? '', files = () => [...new Set(p.outcomes.map(fileOf))], outsOf = f => p.outcomes.filter(o => fileOf(o) === f), grouped = () => p.outcomes.some(o => o.file), scope = () => (tab === 'table' ? [outcome()] : group === null ? p.outcomes : outsOf(group));
  // The columns an outcome shows: only what holds something or was asked for (o.cols).
  const columnsOf = o => { const l = p.rows.filter(r => r.outcome === o.id), f = o.fields || [''], i = f.indexOf(''); return { arms: X.armsShown(p, o), time: o.cols?.time ?? l.some(r => r.time), src: o.cols?.src ?? l.some(r => Object.values(r.cells).some(c => c.src && Object.keys(c.src).length)), lead: f.slice(0, i), tail: f.slice(i + 1) }; };

  const placeOf = (r, a) => ['mean', 'event', 'sd', 'n', ...X.KEYS.ratio, 'quote'].map(k => X.markOf(p, r, a, k)).find(Boolean);
  const srcText = c => { const s = c?.src || {}; return [s.page && t('p. {n}', { n: s.page }), s.place].filter(Boolean).join(', ') || s.quote || ''; };
  const srcBtn = (r, a) => { const c = r.cells[a.id], has = X.sourced(c); return `<button class="ex-sb${has ? ' has' : ''}" type="button" data-act="source" data-arm="${a.id}" aria-expanded="${open === `${r.id}/${a.id}`}" aria-label="${esc(`${t('Source')}, ${sideName(outcome(), a)}, ${r.study}: ${has ? srcText(c) : t('none yet')}`)}"><span>${has ? esc(srcText(c)) : T(X.filled(c) ? 'Add source' : 'From the paper')}</span>${c?.src?.by && X.filled(c) ? `<em>${esc(c.src.by)}</em>` : ''}</button>`; };
  const countText = () => { const all = rows().flatMap(r => X.armsOf(p, outcome()).map(a => r.cells[a.id])).filter(X.filled); return all.length && columnsOf(outcome()).src ? t('{k} of {n} results have a source.', { k: all.filter(X.sourced).length, n: all.length }) : ''; };
  // The handle a line, a row or a study is dragged by, n being how many there are to change places with.
  const grip = (kind, n, name) => `<button class="ex-grip" type="button" data-grab="${kind}" aria-label="${esc(t('Move {name}', { name }))}" title="${T('Drag to move, or use the arrow keys')}"${n > 1 ? '' : ' disabled'}><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M5 2.5v0M9 2.5v0M5 7v0M9 7v0M5 11.5v0M9 11.5v0"/></svg></button>`;
  // A heading that can be renamed and removed.
  const headTools = (kind, key, name, del, label) => `<span class="ex-ht"><button class="ex-x" type="button" data-act="rename" data-kind="${kind}" data-key="${esc(key)}" aria-label="${esc(`${t('Rename')}: ${name}`)}" title="${T('Rename')}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 11.5l.6-2.6L9.6 2.4l2 2-6.5 6.5z"/></svg></button>${del ? `<button class="ex-x" type="button" data-act="${del}" data-name="${esc(key)}" data-out="${esc(key)}" aria-label="${esc(`${t(label)}: ${name}`)}" title="${T(label)}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button>` : ''}</span>`;
  const headName = (kind, key, name, plain = `<bdi>${esc(name)}</bdi>`) => (naming?.kind === kind && naming.key === key ? `<input class="ex-rn" type="text" data-rename value="${esc(name)}" aria-label="${T('Column name')}" autocomplete="off" spellcheck="false">` : plain);
  const fieldHead = f => `<th rowspan="2" scope="col" class="ex-fh">${headTools('field', f, f, 'del-field', 'Remove this column')}${headName('field', f, f)}</th>`;
  function rowHTML(r, o, n) {
    if (open?.startsWith(`${r.id}/`) && chg?.id !== open) chgStart();
    const keys = X.KEYS[o.kind], { arms, time, src, lead, tail } = columnsOf(o), box = (f, label, val, num) => `<input type="text" data-f="${f}"${num ? ' dir="ltr" inputmode="text"' : ''} aria-label="${esc(label)}" value="${esc(val)}" autocomplete="off" spellcheck="false"${f === 'study' ? ' list="ex-studies"' : ''}${num ? '' : ` title="${esc(val)}"`}>`;
    const [rid, aid] = (open || '').split('/'), arm = rid === r.id && arms.find(a => a.id === aid);
    const info = f => `<td class="ex-fi" data-l="${esc(f)}"><textarea data-rf="${esc(f)}" rows="1" dir="auto" aria-label="${esc(`${f}: ${r.study}`)}">${esc(r.info?.[f] || '')}</textarea></td>`;
    return `<tr data-row="${r.id}"><td class="t ex-st" data-l="${T('Study')}"><div class="ex-who">${grip('row', n, r.study || '–')}${box('study', t('Study'), r.study)}</div></td>${time ? `<td class="t" data-l="${T('Time point')}">${box('time', t('Time point'), r.time)}</td>` : ''}${lead.map(info).join('')}${
      arms.map(a => `<th class="ex-arm" scope="rowgroup" aria-hidden="true">${esc(sideName(o, a))}</th>${keys.map(k => waiting(r.cells[a.id]) && k !== 'n' ? (k === keys[0] ? `<td class="ex-raw"${keys.length > 2 ? ' colspan="2"' : ''} data-l="${T('As printed')}"><div><bdi>${esc(rawText(r.cells[a.id].raw, t))}</bdi><button class="btn sm" type="button" data-act="conv" data-arm="${a.id}" aria-label="${esc(`${t('Convert')}: ${r.study}, ${sideName(o, a)}`)}">${T('Convert')}</button></div></td>` : '') : `<td class="ex-n${k === 'n' ? ' ex-c' : ''}" data-l="${esc(keyName(o, k))}">${box(`${a.id}.${k}`, `${keyName(o, k)}, ${sideName(o, a)}`, r.cells[a.id]?.[k] ?? '', 1)}</td>`).join('')}${src ? `<td class="ex-s">${srcBtn(r, a)}</td>` : ''}`).join('')
    }${tail.map(info).join('')}<td class="x"><button type="button" data-act="del-row" aria-label="${esc(`${t('Remove this row')}: ${r.study}`)}" title="${T('Remove this row')}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button></td></tr>${
      arm ? `<tr class="ex-srow"><td colspan="${2 + time + lead.length + tail.length + arms.length * (keys.length + src)}"><div class="ex-src"><h3>${T('Source')}: <bdi>${esc(r.study || '–')}</bdi>${r.time ? ` · <bdi>${esc(r.time)}</bdi>` : ''} · <bdi>${esc(sideName(o, arm))}</bdi></h3><div class="cv-row">${
        SOURCE.map(([k, label, tag, said]) => { const hint = k === 'quote' && o.kind === 'ratio' ? RATIO_HINT : said, v = esc(r.cells[arm.id]?.src?.[k] ?? ''), id = `ex-s-${k}`, d = hint ? ` aria-describedby="${id}-h"` : ''; return `<div class="f ex-f-${k}"><label for="${id}">${T(label)}</label>${tag === 'input' ? `<input id="${id}" type="text" data-s="${k}" value="${v}" autocomplete="off"${d}>` : `<textarea id="${id}" data-s="${k}" rows="2"${d}>${v}</textarea>`}${hint ? `<small class="cv-hint" id="${id}-h">${T(hint)}</small>` : ''}</div>${k === 'quote' ? '<div class="pb" aria-live="polite"></div>' : ''}`; }).join('')
      }</div>${r.cells[arm.id]?.src?.agreed ? `<p class="cv-note ex-agreed"><b>${T('Agreed after comparing two tables')}</b> <bdi>${esc(r.cells[arm.id].src.agreed)}</bdi></p>` : ''}${printedHTML(o, r.cells[arm.id])}${o.kind === 'mean' ? chgHTML() : ''}<button class="btn sm" type="button" data-act="src-done">${T('Done')}</button>${r.cells[arm.id]?.src?.fig ? ` <button class="btn sm quiet" type="button" data-act="src-fig">${T('Open the figure')}</button>` : ''}${paper && placeOf(r.id, arm.id) ? ` <button class="btn sm quiet" type="button" data-act="src-pdf">${T('Show in the paper')}</button>` : ''}</div></td></tr>` : ''}`;
  }
  // In the source form: the printed numbers, to correct or convert, or the way back to them once they are converted.
  const PART = { med: 'Median', q1: 'Q1', q3: 'Q3', min: 'Minimum', max: 'Maximum', mean: 'Mean', se: 'SE', lower: 'Lower limit', upper: 'Upper limit', level: 'CI level', pct: 'Percentage' };
  const printedHTML = (o, c) => (!c?.raw ? '' : waiting(c) ? `<fieldset class="ex-pr"><legend>${T('As the paper prints it')}</legend><div class="ex-pn">${partsOf(c.raw).map(k => `<div class="f"><label for="ex-r-${k}">${T(PART[k])}</label><input id="ex-r-${k}" type="text" dir="ltr" data-raw="${k}" autocomplete="off" value="${esc(c.raw[k])}"></div>`).join('')}</div><div class="tools"><button class="btn sm primary" type="button" data-act="conv">${T(o.kind === 'event' ? 'Convert into events' : 'Convert into mean and SD')}</button><button class="btn sm quiet" type="button" data-act="raw-off">${T('Type the numbers myself')}</button></div></fieldset>`
    : `<div class="ex-pr"><p>${T('The paper prints: {x}.', { x: rawText(c.raw, t) })}</p><button class="btn sm" type="button" data-act="raw-back">${T('Go back to the printed numbers')}</button></div>`);
  // The switch, and a button for the results that wait. all: in every outcome, or only in the one shown.
  const waits = all => (all ? p.rows : rows()).flatMap(r => { const o = p.outcomes.find(x => x.id === r.outcome); return Object.values(r.cells).filter(waiting).map(c => ({ c, o, r })); });
  const autoHTML = all => { const n = waits(all).length; return !n && !auto ? '' : `<div class="ex-auto"><label class="rd-only"><input type="checkbox" data-auto${auto ? ' checked' : ''}> ${T('Convert into mean and SD automatically')}</label>${n ? `<button class="btn sm" type="button" data-act="conv-all">${n === 1 ? T('Convert 1 printed result') : T('Convert {n} printed results', { n })}</button>` : ''}</div>`; };
  function convert(list) {
    const before = JSON.stringify({ p, at }), why = []; let done = 0;
    for (const { c, o } of list) { const x = convertCell(c, o.kind, t, readNumber); if (x) why.push(x); else done++; }
    if (done) { past.push(before); if (past.length > 50) past.shift(); save(); draw(); }
    const n = why.filter(x => x === 'n').length, odd = why.length - n; toast([done === 1 ? t('1 result converted. Undo brings back the printed numbers.') : done ? t('{n} results converted. Undo brings back the printed numbers.', { n: done }) : '', n ? t('Without n, the number of people, a result cannot be converted. Still missing: {n}.', { n }) : '', odd ? t('These printed numbers do not fit together. Check them against the paper: {n}.', { n: odd }) : ''].filter(Boolean).join(' '));
    return { done, n };
  }
  function setAuto(on) { auto = !!on; try { pref?.write(auto); } catch { /* for this visit only */ } }
  // ---- the list of what is in the table: a line for all studies and one for each outcome. The open one shows its table under its line.
  const isOpen = (o, f = null) => (o ? tab === 'table' && o === outcome() : tab === 'studies' && group === f);
  const count = (n, one, many) => (n === 1 ? t(one) : t(many, { n }));
  // What a line says about an outcome, and whether it can go to Analyze.
  function about(o) {
    const { a } = current(o), used = a ? a.rows.filter(r => r.use).length : 0, all = new Set(p.rows.filter(r => r.outcome === o.id && Object.values(r.cells).some(X.filled)).map(r => r.study || r.id)).size;
    return { can: used > 0, words: [kindName(o), !all ? t('No results yet') : used < all ? t('{k} of {n} studies ready', { k: used, n: all }) : count(all, '1 study', '{n} studies')].join(' · ') };
  }
  const todoOf = o => flags.filter(f => !f.kept && f.outcomes.includes(o.id)).length;
  const FILES = [['xlsx', 'Excel file', 'The results with their sources, and the study details.'], ['csv', 'CSV file', 'With the column names R’s meta package expects.'], ['r', 'R script', 'Runs the analysis. Keep it in one folder with the CSV file.'], ['docx', 'Extraction report', 'A Word file that says where each number came from.'], ['table', 'Table file', 'To open again in Pooled, or to share with a colleague.']];
  // o: an outcome. Without it, f: a file with its outcomes under it, or null for the line of everything.
  function lineHTML(o, f = null) {
    const on = isOpen(o, f), mine = f === null ? p.outcomes : outsOf(f), ids = new Set(mine.map(x => x.id)), name = o ? outName(o) : f === null ? t('All studies') : f || t('Other outcomes'), id = o?.id || (f === null ? '' : `file:${files().indexOf(f)}`), n = o ? todoOf(o) : 0;
    const x = o ? about(o) : { words: [f === null && grouped() && count(files().length, '1 file', '{n} files'), count(mine.length, '1 outcome', '{n} outcomes'), count(f === null ? p.studies.length : new Set(p.rows.filter(r => ids.has(r.outcome) && r.study).map(r => r.study)).size, '1 study', '{n} studies')].filter(Boolean).join(' · ') };
    const left = flags.filter(q => !q.kept && (o ? q.outcomes.includes(id) : f === null || q.outcomes.some(k => ids.has(k)))).length;
    return `<li class="ex-it${on ? ' on' : ''}" data-it="${id}"><div class="ex-line">${o ? grip('outcome', outsOf(fileOf(o)).length, name) : f === null ? '' : grip('file', files().length, name)}<h3><button class="ex-name" type="button" data-act="pick" data-out="${id}" aria-expanded="${on}"><b><bdi>${esc(name)}</bdi></b> <small>${esc(x.words)}</small></button></h3><div class="ex-do">${
      o ? `<button class="ex-todo" type="button" data-act="ck-go" data-out="${id}"${n ? '' : ' hidden'}>${T('{n} to check', { n })}</button><button class="btn sm" type="button" data-act="xp-go" data-out="${id}" aria-label="${esc(`${t('Analyze')}: ${name}`)}"${x.can ? '' : ' disabled'}>${T('Analyze')}</button>` : ''
    }<details class="ex-more ex-get"><summary class="btn sm" aria-label="${esc(`${t('Download')}: ${name}`)}">${T('Download')}</summary><div>${FILES.map(([k, l, d]) => `<button type="button" data-act="xp-${k}" data-out="${id}">${T(l)}<small>${T(d)}</small></button>`).join('')}${left ? `<p>${left === 1 ? T('1 check is still open in your table. It is noted in the files, next to its numbers.') : T('{n} checks are still open in your table. They are noted in the files, next to their numbers.', { n: left })}</p>` : ''}</div></details>${
      o || f !== null ? `<button class="ex-bin" type="button" data-act="${o ? 'del-outcome' : 'del-file'}" data-out="${id}" aria-label="${esc(`${t(o ? 'Delete this outcome' : 'Delete this file')}: ${name}`)}" title="${T(o ? 'Delete this outcome' : 'Delete this file')}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 3.5h10M5 3.5v-2h4v2M3.2 3.5l.6 9h6.4l.6-9M5.8 6v4M8.2 6v4"/></svg></button>` : ''
    }</div></div>${
      o && xp.ask && xp.of === id ? `<div class="xp-ask" role="alert"><p>${xp.ask === 1 ? T('Analyze already holds a table with 1 study of this kind of data. Replace it?') : T('Analyze already holds a table with {n} studies of this kind of data. Replace it?', { n: xp.ask })}</p><div class="tools"><button class="btn sm primary" type="button" data-act="xp-yes">${T('Replace it')}</button><button class="btn sm" type="button" data-act="xp-no">${T('Cancel')}</button></div></div>` : ''}${
      on ? `<div class="ex-body">${o ? tableHTML() : studiesHTML()}</div>` : ''}${o || f === null ? '' : `<ul class="ex-list ex-sub">${mine.map(x => lineHTML(x)).join('')}</ul>`}</li>`;
  }
  const listHTML = () => `<div class="ex-top"><p>${T('Press a name to open it.')}</p><div class="tools">${undoBtn()}<details class="ex-more ex-new"><summary class="btn sm">${T('Add data')}</summary><div><button type="button" data-act="add-outcome">${T('Add an outcome')}</button><button type="button" data-act="paste">${T('Paste from a sheet')}</button>${fileBtn('')}<button class="danger" type="button" data-act="clear-all">${T('Clear everything')}</button></div></details></div></div>
    <ul class="ex-list">${lineHTML()}${(grouped() ? files().map(f => lineHTML(null, f)) : p.outcomes.map(o => lineHTML(o))).join('')}</ul>`;
  // While you type: only the line of the open outcome, so the table and your place in it stay.
  function freshLine() {
    const o = outcome(), li = o && tab === 'table' && $(`[data-it="${o.id}"]`); if (!li) return; const x = about(o), n = todoOf(o), b = li.querySelector('.ex-todo');
    li.querySelector('.ex-name small').textContent = x.words; li.querySelector('[data-act="xp-go"]').disabled = !x.can; b.hidden = !n; b.textContent = t('{n} to check', { n });
  }
  // Opening or closing a line keeps it where it was on the screen, also when a table above it closes.
  function openLine(id, to) {
    const top = () => $(`[data-it="${id}"]`)?.getBoundingClientRect().top, y = top(); const f = fileAt(id); tab = to; group = f ?? null; if (id && f === undefined) at.outcome = id; open = naming = null; ck = { open: null, key: null }; xp.ask = xp.cmp = 0; save(); draw();
    if (y !== undefined) scrollBy(0, top() - y); focus(`[data-it="${id}"] .ex-name`);
  }
  // ---- moving a file, an outcome, a row or a study to another place among its own kind
  const kin = g => { const el = g.closest(/row|study/.test(g.dataset.grab) ? 'tr' : 'li'); return { el, list: [...el.parentNode.children].filter(x => x.querySelector(':scope > .ex-line > .ex-grip, :scope > .ex-st .ex-grip')) }; };
  function moveBy(g, d) {
    const { el, list } = kin(g), i = list.indexOf(el), kind = g.dataset.grab, by = Math.sign(d); if (!d || !list[i + d]) return;
    const o = kind === 'outcome' && p.outcomes.find(x => x.id === el.dataset.it), f = kind === 'file' ? fileAt(el.dataset.it) : null, r = kind === 'row' && rowOf(g), s = kind === 'study' && studyOf(g), among = kind === 'study' && list.map(x => p.studies[+x.dataset.i]), outs = scope();
    change(() => { for (let k = 0; k < Math.abs(d); k++) {
      if (o) X.step(p.outcomes, o, by, x => fileOf(x) === fileOf(o)); else if (r) X.step(p.rows, r, by, x => x.outcome === r.outcome); else if (s) X.stepStudy(p, s, by, among, outs);
      else { const l = files(); X.step(l, f, by); p.outcomes = l.flatMap(outsOf); }
    } });
    const now = $(`${o ? `[data-it="${o.id}"]` : r ? `[data-row="${r.id}"]` : s ? `[data-i="${p.studies.indexOf(s)}"]` : `[data-it="file:${files().indexOf(f)}"]`} .ex-grip`); now.focus({ preventScroll: true }); now.scrollIntoView({ block: 'nearest' });
  }
  // Dragging only shifts what is seen. The table changes once, when it is let go.
  host.addEventListener('pointerdown', e => {
    const g = e.target.closest?.('.ex-grip'); if (!g || g.disabled || e.button) return; e.preventDefault(); g.focus({ preventScroll: true }); g.setPointerCapture(e.pointerId);
    const { el, list } = kin(g), i0 = list.indexOf(el), body = el.parentNode, top = () => body.getBoundingClientRect().top, b0 = top(), tail = x => (x.nextElementSibling?.matches('.ex-srow') ? x.nextElementSibling : null), size = (tail(el) || el).getBoundingClientRect().bottom - el.getBoundingClientRect().top;
    const mids = list.map(x => { const r = (x.querySelector(':scope > .ex-line') || x).getBoundingClientRect(); return (r.top + r.bottom) / 2 - b0; }), start = e.clientY - b0, stop = new AbortController(); let y = e.clientY, to = i0, frame = 0;
    const set = (x, v) => { for (const n of [x, tail(x)]) if (n) n.style.transform = v ? `translateY(${v}px)` : ''; };
    const place = () => { const now = y - top(); to = mids.filter((m, i) => i !== i0 && m < now).length; list.forEach((x, i) => set(x, i === i0 ? now - start : i > i0 && i <= to ? -size : i < i0 && i >= to ? size : 0)); };
    const tick = () => { const edge = y < 110 ? -10 : y > innerHeight - 60 ? 10 : 0; if (edge) scrollBy({ top: edge, behavior: 'instant' }); if (edge || y !== e.clientY) place(); frame = requestAnimationFrame(tick); };
    const end = ok => { stop.abort(); cancelAnimationFrame(frame); list.forEach(x => set(x, 0)); el.classList.remove('ex-lift'); body.classList.remove('ex-moving'); if (ok && g.isConnected) moveBy(g, to - i0); };
    const on = (type, fn, at = g) => at.addEventListener(type, fn, { signal: stop.signal, capture: true });
    el.classList.add('ex-lift'); body.classList.add('ex-moving'); frame = requestAnimationFrame(tick);
    on('pointermove', x => { y = x.clientY; }); on('pointerup', x => { y = x.clientY; place(); end(true); }); on('pointercancel', () => end(false)); on('lostpointercapture', () => end(false)); on('keydown', x => { if (x.key === 'Escape') { x.preventDefault(); x.stopPropagation(); end(false); } }, window);
  });
  function tableHTML() {
    const o = outcome(), conv = o.kind === 'ratio' ? '' : autoHTML(false);
    const keys = X.KEYS[o.kind], { arms, time, src, lead, tail } = columnsOf(o), ref = X.refOf(p, o), can = o.kind === 'ratio' ? p.arms.filter(a => X.canCompare(p, o, a.id)) : [], typed = rows().some(r => arms.some(a => X.filled(r.cells[a.id])));
    return `<div class="xp-box"></div>${conv}<div class="table-wrap scroll ex-wrap"><table class="grid ex-grid"><thead><tr><th rowspan="2" scope="col">${T('Study')}</th>${time ? `<th rowspan="2" scope="col">${T('Time point')}</th>` : ''}${lead.map(fieldHead).join('')}${arms.map(a => `<th class="ex-ah" colspan="${keys.length + src}" scope="colgroup" data-arm="${a.id}">${ref ? esc(sideName(o, a)) : `${headName('arm', a.id, armName(a))}${headTools('arm', a.id, armName(a), arms.length > 1 ? 'del-arm' : '', 'Remove this column')}`}</th>`).join('')}${tail.map(fieldHead).join('')}<th rowspan="2"><span class="sr">${T('Delete')}</span></th></tr>
      <tr>${arms.map(() => `${keys.map(k => `<th scope="col">${esc(keyName(o, k))}</th>`).join('')}${src ? `<th scope="col">${T('Source')}</th>` : ''}`).join('')}</tr></thead><tbody>${rows().map((r, i, l) => rowHTML(r, o, l.length)).join('')}</tbody></table></div>
      <datalist id="ex-studies">${p.studies.map(s => `<option value="${esc(s.name)}"></option>`).join('')}</datalist>
      <p class="cv-err ex-bad" role="status"></p>
      <div class="ex-foot"><div class="tools"><button class="btn sm" type="button" data-act="add-row">${T('Add a row')}</button><details class="ex-more ex-cols"><summary class="btn sm">${T('Columns')}</summary><div><button type="button" data-act="col-new">${T('Add a column')}</button><button type="button" data-act="add-arm"${arms.length >= 6 ? ' disabled' : ''}>${T('Add an arm')}</button><button type="button" data-act="col-time">${T(time ? 'Hide the time points' : 'Show the time points')}</button><button type="button" data-act="col-src">${T(src ? 'Hide the sources' : 'Show the sources')}</button></div></details></div><span class="ex-count">${esc(countText())}</span></div>
      <section class="ck-box" aria-label="${T('Checks')}"></section>
      <details class="cv-why ex-set"${sets ? ' open' : ''}><summary>${T('Names and scale')}</summary><div class="cv-row"><div class="f"><label for="ex-on">${T('Outcome name')}</label><input id="ex-on" type="text" data-outname value="${esc(o.name)}" autocomplete="off"></div>${
        o.kind === 'mean' ? [['min', 'Lowest possible score'], ['max', 'Highest possible score']].map(([k, l]) => `<div class="f"><label for="ex-${k}">${T(l)}</label><input id="ex-${k}" type="text" data-scale="${k}" dir="ltr" value="${esc(o[k] || '')}" autocomplete="off" aria-describedby="ex-sc-h">${k === 'min' ? `<small class="cv-hint" id="ex-sc-h">${T('Only for scores, such as 0 to 10.')}</small>` : ''}</div>`).join('') : ''}${
        o.kind === 'ratio' && p.arms.length > 1 ? `<div class="f"><label for="ex-ref">${T('Compare with')}</label><select id="ex-ref" data-ref aria-describedby="ex-ref-h">${ref ? '' : `<option value="">${T('Choose')}</option>`}${p.arms.filter(a => a === ref || arms.includes(a) || !p.rows.some(r => X.filled(r.cells[a.id]))).map(a => `<option value="${a.id}"${a === ref ? ' selected' : ''}${can.includes(a) ? '' : ' disabled'}>${esc(armName(a))}</option>`).join('')}</select><small class="cv-hint" id="ex-ref-h">${!typed ? T('Below 1 means less of the outcome than in this arm.') : ref && can.length === 1 ? T('This cannot change while the outcome has numbers.') : T('The numbers stay as they are. Only the direction they are read in changes.')}</small></div>` : ''}${
        ref ? p.arms.filter(a => a === ref || arms.includes(a)).map((a, i) => `<div class="f"><label for="ex-a${i}">${T('Arm {n}', { n: i + 1 })}</label><div class="ex-with"><input id="ex-a${i}" type="text" data-armname="${a.id}" value="${esc(armName(a))}" autocomplete="off">${a !== ref && arms.length > 1 ? `<button class="btn sm quiet" type="button" data-act="del-arm" data-out="${a.id}" aria-label="${esc(`${t('Remove')}: ${armName(a)}`)}">${T('Remove')}</button>` : ''}</div></div>`).join('') : ''
      }</div></details>`;
  }
  // Every study in one row: its details, then its results for each outcome. A result opens its outcome, where it can be changed.
  const cellText = (o, c) => (waiting(c) ? `${rawText(c.raw, t)}${c.n ? `, n = ${c.n}` : ''}` : o.kind === 'mean' ? `${c.mean || '?'} (${c.sd || '?'})${c.n ? `, ${c.n}` : ''}` : o.kind === 'event' ? `${c.event || '?'} / ${c.n || '?'}` : `${c.est || '?'} (${c.lower || '?'}, ${c.upper || '?'})`);
  const holds = { mean: 'Mean (SD), n', event: 'Events / n', ratio: '95% CI' };
  function studiesHTML() {
    const mine = scope(), of = group === null ? null : new Set(mine.map(o => o.id)), list = of ? p.studies.filter(s => p.rows.some(r => r.study === s.name && of.has(r.outcome))) : p.studies, fields = X.fieldsOf(p, mine);
    // Where the sheets say different things about a study, their column is only in the table of each outcome.
    const differ = fields.filter(f => list.some(s => X.infoIn(p, s, f, mine).length > 1)), free = fields.filter(f => !differ.includes(f)), shown = free.filter(f => allFields || list.some(s => f in s.info)), hidden = free.length - shown.length, outs = mine.map(o => [o, X.armsShown(p, o)]);
    if (!p.studies.length) return `<p class="hint">${T('No studies yet. They appear here as you add them.')}</p>${outs.length ? `<button class="btn sm" type="button" data-act="add-row">${T('Add a row')}</button>` : ''}`;
    const cell = (s, o, a) => { const l = p.rows.filter(r => r.study === s.name && r.outcome === o.id), full = l.filter(r => X.filled(r.cells[a.id])); return `<td class="ex-r"><button type="button" data-act="all-go" data-out="${o.id}" data-id="${full[0]?.id || l[0]?.id || ''}" data-arm="${a.id}" aria-label="${esc(`${s.name}, ${outName(o)}, ${sideName(o, a)}: ${full.map(r => cellText(o, r.cells[a.id])).join('; ') || t('Empty')}`)}">${full.map(r => `<span${r.id === fresh ? ' class="new"' : ''}>${l.length > 1 && r.time ? `<small><bdi>${esc(r.time)}</bdi></small> ` : ''}<bdi dir="ltr">${esc(cellText(o, r.cells[a.id])).replace(' / ', '&nbsp;/&nbsp;')}</bdi></span>`).join('') || '<span class="no">–</span>'}</button></td>`; };
    return `${p.outcomes.length ? autoHTML(true) : ''}<div class="table-wrap scroll ex-wrap"><table class="grid ex-all"><thead><tr><th rowspan="2" scope="col">${T('Study')}</th>${shown.map(fieldHead).join('')}${
      outs.map(([o, l]) => `<th class="ex-ah" colspan="${l.length}" scope="colgroup">${headName('outcome', o.id, o.name, `<button class="linkish" type="button" data-act="all-out" data-out="${o.id}"><bdi>${esc(outName(o))}</bdi></button>`)}${headTools('outcome', o.id, outName(o), 'del-outcome', 'Delete this outcome')} <small>${T(p.rows.some(r => r.outcome === o.id && Object.values(r.cells).some(c => X.filled(c) && !waiting(c))) || !p.rows.some(r => r.outcome === o.id && Object.values(r.cells).some(waiting)) ? holds[o.kind] : 'As printed')}</small></th>`).join('')}<th rowspan="2"><span class="sr">${T('Delete')}</span></th></tr>
      <tr>${outs.map(([o, l]) => l.map((a, i) => `<th scope="col"${i ? '' : ' class="ex-first"'}>${esc(sideName(o, a))}</th>`).join('')).join('')}</tr></thead><tbody>${list.map(s => `<tr data-i="${p.studies.indexOf(s)}"><td class="ex-st"><div class="ex-who">${grip('study', list.length, s.name)}<input type="text" data-studyname aria-label="${T('Study name')}" value="${esc(s.name)}" autocomplete="off" spellcheck="false"></div></td>${
        shown.map(f => `<td class="ex-fi"><textarea data-field="${esc(f)}" rows="1" dir="auto" aria-label="${esc(`${f}: ${s.name}`)}" placeholder="${T('Type it in')}">${esc(X.infoIn(p, s, f, mine)[0] || '')}</textarea></td>`).join('')}${outs.map(([o, l]) => l.map(a => cell(s, o, a)).join('')).join('')}<td class="x"><button type="button" data-act="del-study" aria-label="${esc(`${t('Delete this study')}: ${s.name}`)}" title="${T('Delete this study')}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button></td></tr>`).join('')}</tbody></table></div>
      <p class="cv-err ex-bad" id="ex-sn-e" role="status"></p>
      ${differ.length ? `<p class="cv-note">${T('The sheets differ here, so look in the table of each outcome:')} ${differ.map(f => `<bdi>${esc(f)}</bdi>`).join(' · ')}</p>` : ''}
      <div class="ex-foot">${group === null ? `<div class="f"><label for="ex-nf">${T('Add a column, such as Funding')}</label><div class="ex-with"><input id="ex-nf" type="text" data-newfield autocomplete="off"><button class="btn sm" type="button" data-act="add-field">${T('Add')}</button></div></div>` : ''}${hidden || allFields ? `<button class="btn sm quiet" type="button" data-act="all-fields">${allFields ? T('Hide empty columns') : T('Show empty columns ({n})', { n: hidden })}</button>` : ''}</div>`;
  }
  // Marks numbers that cannot be right and explains the first one under the table.
  function marks() {
    const out = $('.ex-bad'); if (!out) return; let first = '';
    for (const el of host.querySelectorAll('[data-f*="."]')) {
      const [aid, k] = el.dataset.f.split('.'), bad = X.wrong(k, el.value);
      el.classList.toggle('bad', !!bad); if (bad) { el.setAttribute('aria-invalid', 'true'); el.title = t(...bad); } else { el.removeAttribute('aria-invalid'); el.removeAttribute('title'); }
      if (bad && !first) first = `${rowOf(el)?.study || '–'}, ${sideName(outcome(), p.arms.find(a => a.id === aid))}, ${keyName(outcome(), k)}: ${t(...bad)}`;
    }
    if (out.textContent !== first) out.textContent = first;
  }

  // ---- a new name for a heading: false when it is empty, the same or taken
  function rename({ kind, key }, name) {
    const o = kind === 'outcome' && p.outcomes.find(x => x.id === key), a = kind === 'arm' && p.arms.find(x => x.id === key), now = o ? o.name : a ? armName(a) : key, before = JSON.stringify({ p, at }); if (!name || name === now) return false;
    const done = o ? !X.outcomeLike(p, { ...o, name, file: o.file }, o) && !!(o.name = name) : a ? !X.armsOf(p, outcome()).some(x => x !== a && X.armsShown(p, outcome()).includes(x) && X.same(armName(x)) === X.same(name)) && X.renameArm(p, key, name, outcome().file) : X.renameField(p, key, name, scope());
    if (!done) { toast(t('Another column already has this name.')); return false; } past.push(before); if (past.length > 50) past.shift(); save(); draw(); return true;
  }
  function named(el, keep) { const n = naming, name = el.value.replace(/\s+/g, ' ').trim(); naming = null; if (!keep || !rename(n, name)) draw(); return n; }
  const renameBtn = n => [...host.querySelectorAll('[data-act="rename"]')].find(b => b.dataset.kind === n.kind && b.dataset.key === n.key);
  host.addEventListener('focusout', e => { if (naming && e.target.matches('[data-rename]')) named(e.target, true); });

  // ---- events
  const studyOf = el => p.studies[+el.closest('tr').dataset.i];
  const rowOf = el => p.rows.find(r => r.id === el.closest('tr')?.dataset.row);
  const srcCell = () => { const [rid, aid] = open.split('/'); return p.rows.find(r => r.id === rid).cells[aid] ??= {}; };
  const backTo = act => focus($('.ex-new') ? '.ex-new summary' : `[data-act="${act}"]`);
  const focus = s => { const el = $(s); el?.focus(); return el; };
  host.addEventListener('input', e => {
    const el = e.target, d = el.dataset;
    if ('paste' in d) { panel.paste = el.value; panel.as = undefined; panel.name = ''; return found(); }
    if ('pn' in d) { ask.n = el.value; const at = el.selectionStart; readQuote(); const b = $('[data-pn]'); b?.focus(); b?.setSelectionRange(at, at); return; }
    if ('name' in d) { panel.name = el.value; $('[data-act="paste-ok"]').disabled = !ready(); return; }
    if (d.raw) { const c = srcCell(); if (!typing) { snap(); typing = true; } c.raw[d.raw] = el.value.trim(); el.toggleAttribute('aria-invalid', !Number.isFinite(readNumber(el.value) ?? NaN)); const b = host.querySelector(`[data-row="${open.split('/')[0]}"] [data-act="conv"][data-arm="${open.split('/')[1]}"]`)?.previousElementSibling; if (b) b.textContent = rawText(c.raw, t); return save(); }
    if (d.c) { chg[d.c] = d.c === 'ra' ? el.checked : el.value; if (d.c === 'r') { chg.from = ''; } $('.ex-chg .cv-err').textContent = ''; return drawChange(); }
    if (!(d.f || d.s || d.field || d.rf)) return;
    if (!typing) { snap(); typing = true; }
    if (d.s) { const c = srcCell(); (c.src ??= {})[d.s] = el.value; if (d.s === 'quote') { ask = { id: open, answers: {}, n: '', on: true }; delete c.src.read; readQuote(); } }
    else if (d.field) X.setInfo(p, studyOf(el), d.field, el.value, scope());
    else if (d.rf) { const r = rowOf(el); X.setInfo(p, X.findStudy(p, r.study), d.rf, el.value, scope(), r); }
    else if (d.f === 'time') rowOf(el).time = el.title = el.value;
    else if (d.f !== 'study') { const [a, k] = d.f.split('.'); const c = rowOf(el).cells[a] ??= {}; c[k] = el.value.trim(); const by = c.src?.by; X.typedOver(c, k); if (by && !c.src.by) { host.querySelector(`[data-row="${rowOf(el).id}"] [data-arm="${a}"] em`)?.remove(); } marks(); }
    if (d.f !== 'study') { save(); drawChecks(); drawExport(); if (open) drawChange(); paper?.refresh(); }
  });
  host.addEventListener('change', e => {
    const el = e.target, d = el.dataset; const was = typing; typing = false;
    if ('auto' in d) { setAuto(el.checked); draw(); paper?.refresh(); return focus('[data-auto]'); }
    if ('as' in d) { panel.as = el.value; found(); return focus('[data-as]'); }
    if (d.f === 'study') { if (!was) snap(); const r = rowOf(el); setStudy(r, el.value); el.value = el.title = r.study; save(); drawChecks(); return drawExport(); }
    if ('use' in d) { const id = el.id; xp.times = true; change(() => E.choose(p, el.value)); return focus(`#${id}`); }
    if (d.xp) { const id = el.id; xp.ask = 0; if (d.xp === 'cmp') xp.cmp = Number(el.value); else if (d.xp === 'r') xp.r = el.value; else { at[d.xp] = el.value; if (d.xp === 'control') xp.cmp = 0; save(); } drawExport(); return focus(`#${id}`); }
    if (d.c) return;
    if (d.f || d.s) {
      const c = $('.ex-count'); if (c) c.textContent = countText();
      if (d.s) { const [rid, aid] = open.split('/'), r = p.rows.find(x => x.id === rid), b = host.querySelector(`[data-row="${rid}"] [data-arm="${aid}"]`); if (b) b.outerHTML = srcBtn(r, p.arms.find(a => a.id === aid)); }
      return;
    }
    const name = el.value.replace(/\s+/g, ' ').trim();
    if (d.scale) { const x = readNumber(name); if (x !== null && !Number.isFinite(x)) return el.setAttribute('aria-invalid', 'true'); return change(() => { const o = outcome(); if (name) o[d.scale] = name; else delete o[d.scale]; }); }
    if ('ref' in d) { sets = true; change(() => X.compareWith(p, outcome(), el.value)); open = null; draw(); return focus('[data-ref]'); }
    if ('outname' in d) { const o = outcome(); if (!name || name === o.name || X.outcomeLike(p, { ...o, name, file: o.file }, o)) { el.value = o.name; return; } change(() => { o.name = name; }); }
    if ('armname' in d) { if (!rename({ kind: 'arm', key: d.armname }, name)) el.value = armName(p.arms.find(x => x.id === d.armname)); return; }
    if ('studyname' in d) {
      const s = studyOf(el); if (name === s.name) return;
      const before = JSON.stringify({ p, at });
      if (X.renameStudy(p, s.name, name)) { past.push(before); save(); draw(); } else { el.setAttribute('aria-invalid', 'true'); $('#ex-sn-e').textContent = name ? t('Another study already has this name.') : t('A study needs a name.'); }
    }
  });
  host.addEventListener('focusin', e => { const f = e.target.dataset?.f; if (!f?.includes('.')) return; const [a, k] = f.split('.'); at.cell = { r: rowOf(e.target).id, a, k }; aimed(); });
  // The key goes into the earlier steps of this table too, so Undo never loses which project it is.
  function setKey(key) { const old = p.key, set = q => { if (key) q.key = key; else delete q.key; }; for (let i = past.length - 1; i >= 0; i--) { const x = JSON.parse(past[i]); if (x.p.key !== old) break; set(x.p); past[i] = JSON.stringify(x); } set(p); save(); }
  const back = () => { const x = past.pop(); if (!x) return; ({ p, at } = JSON.parse(x)); was = X.numbersOf(p); open = null; typing = false; xp.ask = 0; chg = null; save(); draw(); };
  const ACT = {
    'src-pdf'() { const [r, a] = open.split('/'); paper.open(placeOf(r, a)); },
    paste() { panel = { paste: '' }; draw(); focus('[data-paste]'); },
    'paste-no'() { panel = null; draw(); backTo('paste'); }, 'panel-no'() { panel = null; draw(); backTo('add-outcome'); },
    'paste-ok'() {
      if (panel.book) {   // every sheet that is ticked, named after the sheet
        const { base, book } = panel; let q = p; for (const x of book) if (x.on) { const many = x.read.outcomes.length > 1; q = X.merge(q, { ...x.read, outcomes: x.read.outcomes.map(o => ({ ...o, name: many ? [x.name, o.name].filter(Boolean).join(' · ') : x.name })) }, { file: x.read.kind === 'outcomes' ? base : undefined }).p; }
        snap(); p = q; panel = open = null; tab = ''; save(); draw(); focus(`[data-it="file:${files().indexOf(base)}"] .ex-name`); return toast(t('Results added. Undo takes them out again.'));
      }
      if (!ready()) return; const kind = read.kind, m = X.merge(p, read, { name: panel.name || '', file: kind === 'outcomes' ? panel.base : undefined });
      snap(); p = m.p; if (m.first) at.outcome = m.first; panel = open = group = null; tab = kind === 'studies' ? 'studies' : 'table'; save(); draw();
      toast(kind === 'studies' ? t('Study details added. Undo takes them out again.') : t('Results added. Undo takes them out again.'));
    },
    'add-outcome'() { panel = { add: true }; draw(); focus('[data-new]'); },
    'add-ok'() {
      const name = $('[data-new]').value.replace(/\s+/g, ' ').trim(), pick = $('[data-newkind]').value, sm = X.RATIOS[pick] ? pick : undefined, kind = sm ? 'ratio' : pick;
      const error = !name ? 'An outcome needs a name.' : X.outcomeLike(p, { name, kind, sm, file: undefined }) ? 'This outcome is already in your table.' : null;
      if (error) { panel = { add: true, name, kind: pick, error }; draw(); focus('[data-new]').setAttribute('aria-invalid', 'true'); return; }
      snap(); const o = X.newOutcome(p, { name, kind, sm }); at.outcome = o.id; o.cols = { time: true, src: true, ...Object.fromEntries(X.armsShown(p, o).map(a => [a.id, true])) }; panel = open = null; tab = 'table'; newRow(); save(); draw(); focus('[data-f="study"]');
    },
    'add-row'() { let r; tab = 'table'; change(() => { r = newRow(); }); focus(`[data-row="${r.id}"] [data-f="study"]`); },
    'del-row'(b) { const r = rowOf(b); change(() => { p.rows.splice(p.rows.indexOf(r), 1); prune(r.study, !!outcome().file); if (open?.startsWith(`${r.id}/`)) open = null; }); focus('[data-act="add-row"]'); toast(t('Row removed. Undo brings it back.')); },
    source(b) { const id = `${rowOf(b).id}/${b.dataset.arm}`, was = open === id; open = was ? null : id; draw(); if (was) focus(`[data-row="${id.split('/')[0]}"] [data-arm="${b.dataset.arm}"]`); else focus(X.filled(p.rows.find(r => r.id === id.split('/')[0]).cells[b.dataset.arm]) ? '[data-s="page"]' : '[data-s="quote"]'); },
    conv(b) {
      const [r, a] = b.dataset.arm ? [rowOf(b).id, b.dataset.arm] : open.split('/'), row = p.rows.find(x => x.id === r), { done } = convert([{ c: row.cells[a], o: outcome(), r: row }]);
      focus(`[data-row="${r}"] [data-f="${a}.${done ? X.KEYS[outcome().kind][0] : 'n'}"]`);
    },
    'conv-all'() { convert(waits(tab === 'studies')); focus('[data-act="conv-all"]') || focus('[data-act="undo"]'); }, 'xp-conv'() { const { a } = current(), ids = new Set(a.rows.filter(x => x.why === 'convert').map(x => x.row.id)); convert(waits(true).filter(x => ids.has(x.r.id))); focus('[data-act="xp-conv"]') || focus('.ex-it.on [data-act="xp-go"]'); },
    'raw-back'() { change(() => printCell(srcCell(), outcome().kind, t, readNumber)); focus('.ex-pr input'); }, 'raw-off'() { const [r, a] = open.split('/'); change(() => { delete srcCell().raw; }); focus(`[data-row="${r}"] [data-f="${a}.${X.KEYS[outcome().kind][0]}"]`); },
    'paper-again'() { ask.answers = {}; readQuote(); focus('.pb [data-ask]'); },
    'paper-use'() {
      if (!reading) return; const x = reading;
      change(() => { const c = srcCell(); delete c.raw; if (waiting(x.cell)) for (const k of ['mean', 'sd', 'event']) delete c[k]; Object.assign(c, x.cell); if (x.how.length) c.src.how = x.how.map(([s, v]) => t(s, v)).join(' '); else if (c.src.by) delete c.src.how; X.typedOver(c); X.renew(p, was, ...open.split('/'), Object.keys(x.cell)); if (x.by) c.src.by = x.by; if (outcome().kind === 'mean') c.src.read = 'yes'; if (x.notes.some(([k]) => k === 'skewed')) c.src.skew = 'yes'; ask = { id: open, answers: {}, n: '', on: false }; if (paper?.isOpen()) { const [r, a] = open.split('/'); at.cell = nextFree({ r, a, k: X.KEYS[outcome().kind].at(-1) }); } });
      focus('[data-s="page"]'); toast(t('Numbers filled in. Undo takes them out again.'));
    },
    'ck-show'(b) { const f = flagOf(b), [r, a, k] = f.cells.find(c => rows().some(x => x.id === c[0])), el = $(`[data-row="${r}"] [data-f="${a ? `${a}.` : ''}${k}"]`); el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); el.select?.(); },
    'ck-keep'(b) { ck.key = b.dataset.key; ck.open = flagOf(b).code; drawChecks(); focus('[data-why]'); },
    'ck-no'() { const k = ck.key; ck.key = null; drawChecks(); [...host.querySelectorAll('[data-act="ck-keep"]')].find(b => b.dataset.key === k)?.focus(); },
    'ck-save'() {
      const el = $('[data-why]'), f = flags.find(x => x.key === ck.key), all = $('[data-all]')?.checked, why = el.value;
      if (!why.trim()) { el.setAttribute('aria-invalid', 'true'); $('#ck-e').textContent = t('Write a short reason, such as “checked against Table 2”.'); return el.focus(); }
      const keys = all ? flags.filter(x => !x.kept && x.code === f.code && x.outcomes.includes(outcome().id)).map(x => x.key) : [f.key];
      ck.key = null; change(() => keep(p, keys, why)); (focus(`.ck[data-code="${f.code}"] [data-act="ck-keep"]`) || focus('.ck summary') || focus('.ck-kept summary')); toast(t('Kept, with your reason. Undo takes it back.'));
    },
    'ck-back'(b) { const k = b.dataset.key, c = flagOf(b).code; ck.open = c; ck.kept = true; change(() => unkeep(p, k)); [...host.querySelectorAll('[data-act="ck-keep"]')].find(x => x.dataset.key === k)?.focus(); },
    pick(b) { const id = b.dataset.out; openLine(id, b.getAttribute('aria-expanded') === 'true' ? '' : id && fileAt(id) === undefined ? 'table' : 'studies'); },
    'ck-go'(b) { openLine(b.dataset.out, 'table'); $('.ck-box').scrollIntoView({ block: 'nearest' }); },
    'ck-scale'() { sets = true; $('.ex-set').open = true; focus('[data-scale="min"]'); },
    'xp-csv'(b) { file(b, 'pooled-extraction', '.csv', 'text/csv;charset=utf-8', E.toCSV); }, 'xp-r'(b) { file(b, 'pooled-extraction', '.R', 'text/plain;charset=utf-8', E.toR, '.txt'); },
    'xp-xlsx'(b) { file(b, 'pooled-extraction', '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', E.toXLSX); },
    'xp-table'(b) { file(b, `pooled-table-${X.today()}`, '.json', 'application/json', tableFile); }, 'xp-docx'(b) { file(b, REPORT_NAME.replace('.docx', ''), '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', q => toDOCX(q, { arm: armName, t, lang: document.documentElement.lang })); },
    // Where there is something to choose first, the outcome opens at its choices, and Analyze is pressed again.
    'xp-go'(b) {
      const o = p.outcomes.find(x => x.id === b.dataset.out), { list, a } = current(o); if (isOpen(o) || (list.length < 2 && !E.choices(a).length)) return send(false, o);
      xp.times = true; openLine(o.id, 'table'); focus('.xp select'); toast(t('There is a choice to make first. Check it here, then press Analyze again.'));
    },
    'xp-yes'() { send(true, p.outcomes.find(x => x.id === xp.of)); }, 'xp-no'() { xp.ask = 0; draw(); focus(`[data-it="${xp.of}"] [data-act="xp-go"]`); },
    'chg-use'() {
      const x = readable(['m0', 's0', 'm1', 's1', 'r']) ? chgNow() : { error: 'missing' };
      if (x.error) { $('.ex-chg .cv-err').textContent = x.error === 'r' ? t('r has to be between −1 and 1.') : x.error === 'negative' ? t('An SD cannot be negative.') : t('Fill in both means, both SDs and r with plain numbers.'); return focus('[data-c="m0"]'); }
      const r = tidy(readNumber(chg.r), 6), keep = { m0: chg.m0, s0: chg.s0, m1: chg.m1, s1: chg.s1, r, by: `r = ${r}`, how: chg.ra ? t('Change from baseline and final values, r = {r} assumed', { r }) : chg.from ? t('Change from baseline and final values, r = {r} from {study}', { r, study: chg.from }) : t('Change from baseline and final values, r = {r}', { r }) };
      change(() => { const c = srcCell(); X.typedOver(c); delete c.raw; X.renew(p, was, ...open.split('/'), ['mean', 'sd']); c.mean = tidy(x.mean, 10); c.sd = tidy(x.sd, 6); c.src = { ...c.src, ...keep, ...(chg.ra ? { ra: 'yes' } : {}) }; chg.open = true; }); focus('[data-act="chg-use"]'); toast(t('Numbers filled in. Undo takes them out again.'));
    },
    'chg-keep'() { change(() => { const c = srcCell(); c.src = { ...c.src, m0: chg.m0, s0: chg.s0, m1: chg.m1, s1: chg.s1 }; chg.open = true; }); focus('[data-act="chg-use"]'); },
    'chg-r'(b) { const k = known().find(x => x.id === b.dataset.id); chg.r = k.r.toFixed(2); chg.ra = false; chg.from = k.study; $('[data-c="r"]').value = chg.r; $('[data-c="ra"]').checked = false; drawChange(); focus('[data-act="chg-use"]'); },
    'src-fig'() { go(`graph/${srcCell().src.fig}`); },
    'src-done'() { const [r, a] = open.split('/'); open = null; draw(); focus(`[data-row="${r}"] [data-arm="${a}"]`); },
    // An arm the outcome does not show yet comes first, then a new one.
    'add-arm'() {
      const o = outcome(), on = X.armsShown(p, o), idle = X.armsOf(p, o).find(a => !on.includes(a) && !p.rows.some(r => X.filled(r.cells[a.id]) && fileOf(p.outcomes.find(x => x.id === r.outcome)) !== fileOf(o))); let id = idle?.id;
      change(() => { if (!id) { id = X.nextId(p, 'a'); let n = on.length + (X.refOf(p, o) ? 2 : 1); while (p.arms.some(a => a.name === `Arm ${n}`)) n++; p.arms.push({ id, name: `Arm ${n}` }); } o.cols = { ...o.cols, ...Object.fromEntries([...on.map(a => a.id), id].map(k => [k, true])) }; }); focus(`[data-f^="${id}."]`);
    },
    'del-arm'(b) {
      const o = outcome(), id = b.dataset.out, on = X.armsShown(p, o); change(() => { for (const r of rows()) delete r.cells[id]; o.cols = { ...o.cols, ...Object.fromEntries(on.map(a => [a.id, true])) }; delete o.cols[id]; open = null; }); focus('[data-act="undo"]'); toast(t('Column removed. Undo brings it back.'));
    },
    'col-time'() { const o = outcome(), v = !columnsOf(o).time; change(() => { o.cols = { ...o.cols, time: v }; }); focus('.ex-cols summary'); },
    'col-src'() { const o = outcome(), v = !columnsOf(o).src; change(() => { o.cols = { ...o.cols, src: v }; if (!v) open = null; }); focus('.ex-cols summary'); },
    'col-new'() {
      const o = outcome(), taken = f => p.fields.some(x => X.same(x) === X.same(f)); let f = t('New column'), n = 2; while (taken(f)) f = `${t('New column')} ${n++}`;
      naming = { kind: 'field', key: f }; change(() => { p.fields.push(f); o.fields = [...(o.fields || ['']), f]; }); focus('[data-rename]').select();
    },
    rename(b) { naming = { kind: b.dataset.kind, key: b.dataset.key }; draw(); focus('[data-rename]').select(); },
    'del-outcome'(b) { const o = p.outcomes.find(x => x.id === b.dataset.out), on = isOpen(o); xp.ask = 0; change(() => { const names = p.rows.filter(r => r.outcome === o.id).map(r => r.study); p.rows = p.rows.filter(r => r.outcome !== o.id); p.outcomes.splice(p.outcomes.indexOf(o), 1); names.forEach(x => prune(x, !!o.file)); if (group !== null && !outsOf(group).length) group = null; if (on) { at.outcome = open = null; tab = ''; } }); focus('[data-act="undo"]'); toast(t('Outcome deleted. Undo brings it back.')); },
    'del-file'(b) { const outs = outsOf(fileAt(b.dataset.out)); xp.ask = 0; change(() => { const names = p.rows.filter(r => outs.some(o => o.id === r.outcome)).map(r => r.study); p.rows = p.rows.filter(r => !outs.some(o => o.id === r.outcome)); p.outcomes = p.outcomes.filter(o => !outs.includes(o)); names.forEach(x => prune(x, true)); at.outcome = open = group = null; tab = ''; }); focus('[data-act="undo"]'); toast(t('File deleted, with its outcomes. Undo brings it back.')); },
    'table-file'() { $('[data-tablefile]').click(); },
    'clear-all'() { leave(); change(() => { p = X.empty(); at = { outcome: null, control: null, sub: '' }; open = null; sets = false; }); focus('[data-act="undo"]'); toast(t('Table cleared. Undo brings it back.')); },
    undo() { back(); focus('[data-act="undo"]:not([disabled])') || focus('[data-act="paste"]'); },
    example() {
      tab = ''; change(() => { for (const s of EXAMPLE) p = X.merge(p, X.readSheet(s)).p; at.outcome = p.outcomes[0].id; const c = p.rows[0].cells; for (const a of p.arms) c[a.id].src = { page: '5', place: 'Table 2' }; });
      toast(t('Example loaded: three trials from a Cochrane review of asthma education (Gibson 2002).'));
    },
    'all-fields'() { allFields = !allFields; draw(); focus('[data-act="all-fields"]'); },
    'add-field'() {
      const el = $('[data-newfield]'), name = el.value.replace(/\s+/g, ' ').trim(); if (!name) return el.focus();
      const f = p.fields.find(x => X.same(x) === X.same(name)) || name; change(() => { if (!p.fields.includes(f)) p.fields.push(f); for (const s of p.studies) s.info[f] ??= ''; });
      [...host.querySelectorAll('[data-field]')].find(x => x.dataset.field === f)?.focus();
    },
    'del-field'(b) { const f = b.dataset.name; change(() => X.dropField(p, f, scope())); focus('[data-act="undo"]'); toast(t('Column removed. Undo brings it back.')); },
    'all-out'(b) { openLine(b.dataset.out, 'table'); $('.ex-it.on').scrollIntoView({ block: 'nearest' }); },
    'all-go'(b) { const s = studyOf(b), o = b.dataset.out; tab = 'table'; at.outcome = o; let r = p.rows.find(x => x.id === b.dataset.id); if (!r) { snap(); r = newRow(s.name); } save(); draw(); const el = focus(`[data-row="${r.id}"] [data-f="${b.dataset.arm}.${X.KEYS[outcome().kind][0]}"]`); el?.select(); (el || focus(`[data-row="${r.id}"] [data-act="conv"][data-arm="${b.dataset.arm}"]`))?.scrollIntoView({ block: 'nearest' }); },
    'del-study'(b) { const s = studyOf(b); const ids = scope().map(o => o.id); change(() => { p.rows = p.rows.filter(r => r.study !== s.name || !ids.includes(r.outcome)); if (group === null) p.studies.splice(p.studies.indexOf(s), 1); else prune(s.name, true); open = null; }); focus('[data-act="undo"]'); toast(t('Study deleted, with its results. Undo brings it back.')); },
  };
  host.addEventListener('click', e => { const q = e.target.closest('[data-ask]'); if (!q) return; ask.answers[q.dataset.ask] = q.dataset.val; readQuote(); focus('.pb [data-ask], .pb [data-pn], .pb .primary') || focus('[data-s="quote"]'); });
  host.addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) ACT[b.dataset.act]?.(b); });
  const shut = e => { const m = $('.ex-more[open]'); if (m && !(e.target instanceof Node && m.contains(e.target))) m.open = false; };
  document.addEventListener('click', shut);
  host.addEventListener('toggle', e => {
    const d = e.target; if (d.matches('.ex-set')) sets = d.open; if (d.matches('.ck-kept')) ck.kept = d.open; if (d.matches('.xp-left')) xp.left = d.open; if (d.matches('.xp-times')) xp.times = d.open; if (d.matches('.ex-chg') && chg) chg.open = d.open;
    if (d.matches('.ck')) { if (d.open) { ck.open = d.dataset.code; for (const x of host.querySelectorAll('.ck[open]')) if (x !== d) x.open = false; } else if (ck.open === d.dataset.code) ck.open = null; }
  }, true);
  host.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('.ex-more[open]')) { const m = $('.ex-more[open]'); m.open = false; return m.querySelector('summary').focus(); }
    if (e.key === 'Escape' && open && e.target.closest('.ex-src')) { e.preventDefault(); return ACT['src-done'](); }
    if (e.key === 'Escape' && e.target.matches('[data-why]')) { e.preventDefault(); return ACT['ck-no'](); }
    if (e.target.matches('.ex-grip') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); return moveBy(e.target, e.key === 'ArrowUp' ? -1 : 1); }
    if (e.key === 'Escape' && naming && e.target.matches('[data-rename]')) { e.preventDefault(); return renameBtn(named(e.target, false))?.focus(); }
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.matches('[data-rename]')) { e.preventDefault(); const l = [...host.querySelectorAll('[data-act="rename"]')], i = l.indexOf(renameBtn(naming)); named(e.target, true); return host.querySelectorAll('[data-act="rename"]')[i]?.focus(); }
    if (e.target.matches('[data-why]')) { e.preventDefault(); return ACT['ck-save'](); }
    if (e.target.matches('[data-new]')) { e.preventDefault(); return ACT['add-ok'](); }
    if (e.target.matches('[data-newfield]')) { e.preventDefault(); return ACT['add-field'](); }
    if (e.target.matches('[data-f]')) {   // down the column, as in the Analyze table
      e.preventDefault(); const f = e.target.dataset.f, all = [...host.querySelectorAll(`[data-f="${f}"]`)], to = all[all.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; to?.focus();
    }
  });
  // Cells copied from a spreadsheet fill the grid from the box you are in. A whole sheet with headings opens the paste panel.
  host.addEventListener('paste', e => {
    const el = e.target; if (!el.matches?.('[data-f]')) return;
    const text = e.clipboardData?.getData('text/plain') || ''; if (!/[\t\n]/.test(text.trim())) return;
    e.preventDefault();
    if (X.readSheet(text).kind === 'outcomes') { panel = { paste: text }; draw(); return $('[data-act="paste-ok"]').focus(); }
    const o = outcome(), c = columnsOf(o), cols = ['study', ...(c.time ? ['time'] : []), ...c.lead.map(f => `/${f}`), ...c.arms.flatMap(a => X.KEYS[o.kind].map(k => `${a.id}.${k}`)), ...c.tail.map(f => `/${f}`)], c0 = cols.indexOf(el.dataset.f), list = rows(), r0 = list.indexOf(rowOf(el));
    const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').map(l => l.split('\t').map(x => x.trim()));
    change(() => lines.forEach((cells, i) => {
      const r = list[r0 + i] || (list[r0 + i] = newRow());
      cells.forEach((v, j) => { const f = cols[c0 + j]; if (!f) return; if (f === 'study') setStudy(r, v); else if (f === 'time') r.time = v; else if (f[0] === '/') X.setInfo(p, X.findStudy(p, r.study), f.slice(1), v, [o], r); else { const [a, k] = f.split('.'); const c = r.cells[a] ??= {}; c[k] = v; X.typedOver(c, k); } });
    }));
    focus(`[data-row="${list[r0].id}"] [data-f="${el.dataset.f}"]`);
  });

  // Another table takes the place of this one, which stays in Undo. Its figures stay with it.
  function leave() { if (project && (p.outcomes.length || p.studies.length)) { if (!p.key) setKey(crypto.randomUUID()); project.leaving(p.key); } }
  function replace(q) { leave(); api.load(q); }
  host.addEventListener('change', async e => {
    if (e.target.matches('[data-tab]')) { panel.book[+e.target.dataset.tab].on = e.target.checked; $('[data-act="paste-ok"]').disabled = !panel.book.some(x => x.on); return; }
    const f = e.target.matches('[data-tablefile]') && e.target.files[0]; if (!f) return; e.target.value = '';
    if (!/\.json$/i.test(f.name)) {   // a spreadsheet: read like a pasted one
      let why = {}; try {
        const [{ readFile, WHY }, { asText, headsOf }] = await Promise.all([import('./xlsx.js'), import('./sheets.js')]); why = WHY; const book = (await readFile(f.name, await f.arrayBuffer(), { lang: document.documentElement.lang })).filter(s => !s.hidden).map(s => { let text = '', heads = null; try { text = asText(s); heads = headsOf(s); } catch { /* nothing to read */ } return { name: s.name, text, heads, read: inOrder(X.readSheet(text), heads) }; });
        const base = f.name.replace(/\.[^.]+$/, ''), full = book.filter(x => x.read.kind === 'outcomes'), one = full[0] || book.find(x => x.read.kind) || book[0];
        panel = full.length > 1 ? { file: f.name, base, book: book.map(x => ({ ...x, on: x.read.kind === 'outcomes' })) } : { file: f.name, base, heads: one?.heads, paste: one?.text || ' ', name: !one?.name || /^\p{L}+ ?\d+$/u.test(one.name) ? base : one.name }; draw(); focus('[data-act="paste-ok"]:not([disabled])');
      } catch (x) { toast(t(why[x?.why] || 'This file could not be opened.')); } return;
    }
    let q; try { q = readTable(f.size > 2e7 ? ' '.repeat(6e6) : await f.text()); } catch (x) { toast(t(FILE_WHY[x?.why] || FILE_WHY.kind)); return; }
    replace(q); toast(t('Table opened. Undo brings back the one before.')); focus('[data-act="undo"]');
  });

  draw();
  const api = { show(which) { if (which !== undefined) { tab = which; group = null; } panel = naming = null; open = null; xp.ask = 0; draw(); }, redraw: draw,
    // For the paper beside the table. aim(): the cell the next number goes to, or null. marks(doc): the numbers taken from that paper.
    refresh: aimed, undo: back, aim: () => { const c = here(); return c && aboutCell(c); }, marks: doc => X.marksIn(p, doc).filter(m => p.arms.some(a => a.id === m.arm)).map(m => { const { study, arm, label } = aboutCell({ r: m.row, a: m.arm, k: m.key === 'quote' ? 'n' : m.key }); return { ...m, study, arm, label: m.key === 'quote' ? t('What the paper says') : label }; }),
    step(d) { const all = cells(), i = all.findIndex(isAt); at.cell = all[(i + d + all.length) % all.length] || null; aimed(); },
    // One number: { v, arm, label } when it went in, or { error: [text, vars] }.
    put(v, pct, mark) {
      const c = here(), whole = c.k === 'n' || c.k === 'event'; if (pct && whole) return { error: ['This is a percentage, not a number of people. Select the whole result, such as 12/40 (30%), and Pooled reads it.'] };
      const bad = X.wrong(c.k, v); if (bad) return { error: bad }; const text = whole ? String(readNumber(v, true)) : v, about = aboutCell(c);
      change(() => { X.capture(p, { row: c.r, arm: c.a, key: c.k }, text, mark); X.renew(p, was, c.r, c.a, [c.k]); at.cell = nextFree(c); }); return { v: text, ...about };
    },
    // A whole result, read in the source form, where Pooled asks what it cannot tell.
    words(text, mark) { const c = here(); if (!c) return; snap(); X.captureWords(p, { row: c.r, arm: c.a }, text, mark); open = `${c.r}/${c.a}`; ask = { id: open, answers: {}, n: '', on: true }; save(); draw(); (focus('.pb [data-ask], .pb [data-pn], .pb .primary') || focus('[data-s="quote"]')).scrollIntoView({ block: 'center' }); },
    // For the graph reader: the table as it is, and results to add to it (extract.js, take).
    // sync: another tab may have changed the table.
    sync, read: () => p, setKey, replace, load(q) { change(() => { tab = ''; group = naming = null; p = q; was = X.numbersOf(p); at = { outcome: null, control: null, sub: '' }; open = panel = chg = null; xp.ask = xp.cmp = 0; }); }, take(x) { const r = X.take(p, x); change(() => { p = r.p; at.outcome = r.outcome; tab = 'table'; }); return r; },
    auto: () => auto, setAuto(on) { setAuto(on); draw(); },
    // For the list of results beside a paper: one more result (extract.js, addResult). It says clash when other numbers are in the way.
    add(x) { const r = X.addResult(p, x); if (r.clash) return r; const s = X.findStudy(p, x.study)?.name; change(() => { p = r.p; at.outcome = r.outcome; fresh = r.row; if (panel) panel = null; }); return { ...r, study: s }; } };
  return api;
}
