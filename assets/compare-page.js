// Extraction Comparison: two people's files or tables side by side. Choose them, say which names are the same, settle each
// difference, and take the agreed one. Everything stays in this browser, and neither file is changed. Two sheets are compared
// column by column (sheets.js). As soon as one side is a Pooled table, both are compared as tables (compare.js).
// A side is { title, book: [sheet], on: [names] } for a file, or { title, table, on: [outcome ids] } for a Pooled table; on: what is chosen to compare.
// Two files make one comparison, a job, for each pair of sheets, with choices of its own under st.work. Two tables are one job, with st.links and st.choices.
import { compare, agreed, part, unsettled, settled, ownWrong } from './compare.js';
import { tableFile, readTable, sizeOf, grid, WHY } from './table-file.js';
import { today, same } from './extract.js';
import { readFile, WHY as FILE_WHY } from './xlsx.js';
import { compareSheets, agreedSheet, differences, layout, letter, pairBooks, bookTable } from './sheets.js';
import { workbook } from './export.js';
import { initArticles } from './articles.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LABEL = { mean: 'Mean', sd: 'SD', n: 'n', event: 'Events', lower: 'Lower 95% CI', upper: 'Upper 95% CI', min: 'Lowest possible score', max: 'Highest possible score', raw: 'As printed' }, STEP = 200, ROWS = 100, SEE = 200, HERE = 'My Pooled table', XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NO_ROOM = 'This browser has no room to keep the comparison. Finish it before you close the page.', ASKS = { arm: 'Arm', outcome: 'Outcome', study: 'Study', row: 'Time point', column: 'Column' }, fresh = () => ({ sides: [null, null], links: {}, choices: {}, work: {}, same: {} }), base = s => s.replace(/\.\w+$/, '');

// save(name, data, type): download a file. at: the address of the extraction table. lang(): the language of the page. table(): { read(), replace(p) }, the extraction table. projects(): { list(), table(id) } when signed in, else null. analyses(): { list(), sheet(id) }, the same for saved analyses.
// account: { signIn(i), when(date) }, or none where there are no accounts. signIn opens the sign-in window; after it, app.js starts this page again for the
// account and calls choose(i) for the side being filled. Without i, it is for opening the agreed table.
export function initCompare({ host, t, toast, go, save, store, table, projects, analyses = async () => null, account = null, graph = null, at: home = 'data', lang = () => document.documentElement.lang }) {
  const T = (s, v) => esc(t(s, v)), B = s => `<bdi${/\p{L}/u.test(s) ? '' : ' dir="ltr"'}>${esc(s)}</bdi>`, $ = s => host.querySelector(s);
  const keyOf = (x, y) => JSON.stringify([x.name, y.name]);
  let st = fresh(), errors = ['', ''], pick = [null, null], see = [null, null], shown = STEP, asking = false, all = false, r = null, jobs = [], cur = null, seen = [null, null], fold = [null, null], room = true, view = 'all', rows = ROWS, sel = null, note = '';
  try { const old = store.read(); if (Array.isArray(old?.sides)) { st = { ...fresh(), ...old }; st.sides = [0, 1].map(i => { const s = old.sides[i]; if (!s) return null; const book = s.book || (s.sheet && [s.sheet]), title = String(s.title); if (book) return { title, book: book.map(x => ({ ...x, name: String(x.name ?? ''), rows: x.rows.map(r => r.map(String)) })), on: s.on || [String(book[0].name ?? '')] }; const table = readTable(s.table); return { title, table, on: s.on || table.outcomes.map(o => o.id) }; }); if (old.sides.every(s => s?.sheet)) { st.work = { [keyOf(st.sides[0].book[0], st.sides[1].book[0])]: { links: st.links, choices: st.choices } }; st.links = {}; st.choices = {}; } } } catch { st = fresh(); }
  // With no room for a whole file, only its chosen sheets are kept.
  const keep = () => { const put = few => store.write({ ...st, sides: st.sides.map(s => s && (s.book ? { ...s, book: few ? s.book.filter(x => s.on.includes(x.name)) : s.book } : { ...s, table: tableFile(s.table) })) }); room = true; try { put(); } catch { try { put(true); } catch { room = false; } } const el = $('.cp-save'); if (el) el.textContent = room ? '' : t(NO_ROOM); };
  const named = i => st.sides[i].title.trim() || t('Table {n}', { n: i + 1 }), title = i => (st.sides.every(Boolean) && named(0) === named(1) ? `${named(i)} (${'AB'[i]})` : named(i));
  const sheets = () => st.sides.every(s => s?.book), W = () => jobs.find(j => j.key === cur)?.w || st, colName = c => (c.bare ? t('Column {x}', { x: letter(c.id) }) : c.name);
  // A sheet next to a Pooled table is read the way a pasted one is. null: there is nothing in it Pooled can use.
  const made = new WeakMap(), asTable = (s, name) => { const key = JSON.stringify([name, s.on]), old = made.get(s.book); if (old?.key === key) return old.is; const is = bookTable(s, { name, file: base(s.title) }); made.set(s.book, { key, is }); return is; };
  // A sheet that does not name its outcome takes the name of the only one in the other table, or that of its file.
  const loneOf = i => { const q = st.sides[1 - i], o = q?.table?.outcomes.filter(o => q.on.includes(o.id)); return o?.length === 1 ? o[0].name : ''; }, readBook = i => { const s = st.sides[i]; return asTable(s, (s.book.length === 1 && loneOf(i)) || base(s.title)); };
  const tableOf = i => {
    const s = st.sides[i]; if (s.table) return part(s.table, s.on, s.on.length === s.table.outcomes.length); const lone = loneOf(i), x = readBook(i); if (x.none.length === s.on.length) return null;
    const p = part(x.p, s.on.flatMap(n => x.ids[n] || []), x.details); return lone && p.outcomes.length === 1 ? { ...p, outcomes: [{ ...p.outcomes[0], name: s.book.length === 1 ? p.outcomes[0].name : lone }] } : p;
  };
  const units = () => [...r.units, ...r.others].filter(u => u.is !== 'same'), left = (j = null) => (j ? [j] : jobs).reduce((n, j) => n + unsettled(j.r, j.w.choices).length, 0), open = () => r.questions.filter(q => q.open).length, asks = j => j.r.questions.filter(q => q.open).length, total = j => [...j.r.units, ...j.r.others].filter(u => u.is !== 'same').length;

  // ---- which sheets of a file, or outcomes of a table, are compared
  const partsOf = s => (s.book ? s.book.map(x => ({ key: x.name, name: x.name || s.title, about: x.hidden ? T('Hidden in Excel') : '', hidden: x.hidden })) : s.table.outcomes.map(o => { const n = new Set(s.table.rows.filter(r => r.outcome === o.id).map(r => r.study)).size; return { key: o.id, name: o.name, file: o.file || '', about: T(n === 1 ? '1 study' : '{n} studies', { n }) }; }));
  const some = s => !partsOf(s).length || !!s.on.length, chosen = s => s.book.filter(x => s.on.includes(x.name)), bySheet = s => !!s.book || s.table.outcomes.every(o => o.file);
  // At first all of them, but not those the other side has and left out.
  function firstOn(s, i) {
    const l = partsOf(s), seen = l.filter(x => !x.hidden), q = st.sides[1 - i], out = q ? partsOf(q).filter(x => !q.on.includes(x.key)).map(x => same(x.name)) : [], hit = seen.filter(x => !out.includes(same(x.name)));
    return (hit.length ? hit : seen.length ? seen : l).map(x => x.key);
  }
  function partsHTML(s, id) {
    const l = partsOf(s), files = [...new Set(l.map(x => x.file || ''))], n = s.on.length, one = (x, i) => `<li><label class="cp-pick"><input type="checkbox" id="${id}-s${i}" data-part="${esc(x.key)}"${s.on.includes(x.key) ? ' checked' : ''}><span>${B(x.name)}${x.about ? `<small>${x.about}</small>` : ''}</span></label></li>`; if (l.length < 2) return '';
    return `<label class="cp-pick cp-all"><input type="checkbox" id="${id}-all" data-all${n === l.length ? ' checked' : ''}><span>${T(bySheet(s) ? 'All sheets' : 'All outcomes')}</span></label>${files.map(f => `${files.length > 1 ? `<h3>${f ? B(f) : T('Other outcomes')}</h3>` : ''}<ul class="cp-parts">${l.map((x, i) => ((x.file || '') === f ? one(x, i) : '')).join('')}</ul>`).join('')}${n ? '' : `<p class="cv-err" role="alert">${T(bySheet(s) ? 'Choose at least one sheet.' : 'Choose at least one outcome.')}</p>`}`;
  }
  const partsName = s => `${T(bySheet(s) ? 'Sheets to compare' : 'Outcomes to compare')} <span class="cp-who">(${T('{k} of {n}', { k: s.on.length, n: partsOf(s).length })})</span>`;
  const unfolded = () => !st.sides.every(s => s && some(s)), foldHTML = (i, id) => { const s = st.sides[i]; return partsOf(s).length < 2 ? '' : `<details class="cv-why" data-fold${fold[i] ?? unfolded() ? ' open' : ''}><summary>${partsName(s)}</summary>${partsHTML(s, id)}</details>`; };
  function tick(i, el) {
    const s = pick[i]?.got || st.sides[i], l = partsOf(s).map(x => x.key); s.on = el.matches('[data-all]') ? (el.checked ? l : []) : l.filter(k => (k === el.dataset.part ? el.checked : s.on.includes(k))); if (!pick[i]) { fold[i] = true; asking = false; note = ''; keep(); } draw(`#${el.id}`);
  }
  // The sheet of a file that is shown: the one being compared, or one chosen to look at.
  const shownOf = i => { const s = st.sides[i], l = chosen(s), j = sheets() && jobs.find(j => j.key === cur); return j ? j.pair[i] : l.find(x => x.name === seen[i]) || l[0]; };

  // ---- the rows of one table or sheet, to look at
  const HEAD = { study: 'Study', outcome: 'Outcome', time: 'Time point' };
  function rowsOf(s) {
    if (s.table) { const g = grid(part(s.table, s.on, s.on.length === s.table.outcomes.length), t); return { rows: g.rows, cols: g.cols.map(c => [c.over || '', c.kind === 'num' ? (c.name === 'est' ? g.sm || t('Ratio') : t(LABEL[c.name])) : c.kind === 'info' ? c.name : t(HEAD[c.kind])]) }; }
    const L = layout(s.sheet), cols = [...L.cols].sort((a, b) => (b.id === L.who) - (a.id === L.who)); return { rows: L.items.map(r => cols.map(c => r.cells[c.id])), cols: cols.map(c => { const l = colName(c).split(' · '), end = l.pop(); return [l.join(' · '), end]; }) };
  }
  function rowsHTML(s) {
    const g = rowsOf(s), n = g.rows.length, cell = v => `<span class="cp-t">${v ? B(v) : ''}</span>`;
    return `<div class="cp-see" tabindex="0" role="region" aria-label="${T('Rows of {name}', { name: s.title })}"><table class="cp-grid"><thead><tr>${g.cols.map(([over, name], i) => `<th scope="col"${i ? '' : ' class="cp-first"'}>${over ? `<small>${B(over)}</small>` : ''}${B(name)}</th>`).join('')}</tr></thead><tbody>${
      g.rows.slice(0, SEE).map(r => `<tr>${r.map((v, i) => (i ? `<td>${cell(v)}</td>` : `<th scope="row" class="cp-first">${v ? cell(v) : T('No study name')}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>${n > SEE ? `<p class="hint">${T('The first {k} of {n} rows are shown.', { k: SEE, n })}</p>` : ''}`;
  }
  // The same rows for the check against the articles: each with its side, its study with the year, and its other cells.
  const checked = i => {
    const s = st.sides[i], side = 'AB'[i]; if (!s || !some(s)) return []; if (s.table) { const g = rowsOf(s); return g.rows.map(r => ({ side, sheet: '', study: r[0], cells: r.slice(1).map((v, k) => ({ name: g.cols[k + 1].filter(Boolean).join(' · '), v: v || '' })) })); }
    const l = chosen(s); return l.flatMap(x => { const L = layout(x), cols = L.cols.filter(c => c.id !== L.who && c.id !== L.year); return L.items.map(r => ({ side, sheet: l.length > 1 ? x.name : '', study: r.study, cells: cols.map(c => ({ name: colName(c), v: r.cells[c.id] || '' })) })); });
  };
  const articles = initArticles({ host, t, T, B, save, today, graph, names: { all: () => (st.names ??= {}), keep }, draw: to => draw(to), rows: () => { const l = [...checked(0), ...checked(1)]; return st.sides.every(Boolean) ? l : l.map(r => ({ ...r, side: '' })); } });
  // A Pooled table can hold only the names of the studies, before anyone has typed a result.
  const bareNote = s => (s.table && !sizeOf(s.table).numbers ? `<p class="cv-note warn">${T('This table has no results yet, only its studies. Add results to it, or choose another table.')} <a href="#${home}">${T('Open My Data')}</a></p>` : '');
  // Two sheets are shown as one table further down, so there each one is folded away.
  const seeHTML = i => { const s = st.sides[i].book ? { sheet: shownOf(i) } : st.sides[i], open = see[i] ?? !sheets(); return `<details class="cv-why cp-look" data-look${open ? ' open' : ''}><summary>${T('The table')}</summary>${rowsHTML({ ...s, title: title(i) })}</details>`; };

  // ---- choosing a Pooled table: the one in this browser, or one saved to the account
  function pickHTML(i, id) {
    const P = pick[i], row = (key, name, about) => `<li><label class="cp-pick"><input type="radio" name="${id}-p" data-tbl="${esc(key)}"${P.at === key ? ' checked' : ''}><span>${name}${about ? `<small>${about}</small>` : ''}</span></label></li>`;
    const studies = n => T(n === 1 ? '1 study' : '{n} studies', { n }), day = x => (account?.when && x.updated_at ? B(account.when(x.updated_at)) : ''), join = l => l.filter(Boolean).join(' · '), group = (h, l) => (l.length ? `<h3>${T(h)}</h3><ul>${l.join('')}</ul>` : '');
    const here = P.here ? [row('here', T('The table in this browser'), studies(P.here.studies.length))] : [], saved = [...P.projects, ...P.analyses].length;
    return `<div class="cp-choose" role="group" aria-label="${T('Choose a Pooled table')}"><h2>${T('Choose a Pooled table')}</h2><div class="cp-tables">${here.length ? `<ul>${here.join('')}</ul>` : ''}${
      group('Projects in your account', P.projects.map(x => row(`p/${x.id}`, B(x.title), join([x.studies != null && studies(x.studies), day(x)]))))}${group('Analyses in your account', P.analyses.map(x => row(`a/${x.id}`, B(x.title), join([x.k != null && studies(x.k), day(x)]))))}</div>${
      P.wait ? `<p role="status"><span class="spin" aria-hidden="true"></span>${T('Loading your saved tables…')}</p>` : P.lost ? `<p class="cv-err" role="alert">${T('Your saved tables could not be loaded. Check your connection and try again.')}</p><button class="btn sm" type="button" data-act="pick-again">${T('Try again')}</button>` : P.out ? `<p class="hint">${T('Sign in to choose from the tables saved to your account.')}</p><button class="btn sm" type="button" data-act="sign-in">${T('Sign in')}</button>` : !saved && account ? `<p class="hint">${T('Nothing is saved to your account yet.')}</p>` : ''}${
      !here.length && !P.wait && !P.out ? `<p class="hint">${T('The table in this browser is empty.')}</p>` : ''}${P.busy ? `<p role="status"><span class="spin" aria-hidden="true"></span>${T('Opening…')}</p>` : ''}${P.got ? `${partsOf(P.got).length > 1 ? `<fieldset class="cp-which"><legend>${partsName(P.got)}</legend>${partsHTML(P.got, id)}</fieldset>` : ''}${rowsHTML(P.got.book ? { title: P.got.title, sheet: P.got.book[0] } : P.got)}${bareNote(P.got)}` : ''}<p class="cv-err" role="alert">${esc(P.err)}</p><div class="tools"><button class="btn primary" type="button" data-act="use-it"${P.got && some(P.got) ? '' : ' disabled'}>${T('Use this table')}</button><button class="btn quiet" type="button" data-act="pick-no">${T('Cancel')}</button></div></div>`;
  }
  // The list, then the first table in it, so that there is something to look at. What arrives after the list was closed is dropped.
  async function choose(i) {
    const P = pick[i] = { at: '', here: null, projects: [], analyses: [], wait: true, lost: false, out: false, got: null, busy: false, err: '' }, on = () => pick[i] === P;
    errors[i] = ''; try { const p = (await table()).read(); if (full(p)) P.here = p; } catch { /* the saved ones can still be chosen */ } if (!on()) return;
    draw(`[data-side="${i}"] ${P.here ? '[data-tbl="here"]' : '[data-act="pick-no"]'}`); if (P.here) await look(i, 'here'); if (!on()) return;
    try { const [x, y] = await Promise.all([projects(), analyses()]); P.out = !!account && !x && !y; [P.projects, P.analyses] = await Promise.all([x?.list() ?? [], y?.list() ?? []]); } catch { P.lost = true; }
    P.wait = false; if (on()) draw();
  }
  async function look(i, key) {
    const P = pick[i], on = () => pick[i] === P && P.at === key, id = key.slice(2); Object.assign(P, { at: key, got: null, err: '', busy: true }); draw(`[data-side="${i}"] [data-tbl="${CSS.escape(key)}"]`);
    try {
      const x = [...P.projects, ...P.analyses].find(q => q.id === id), got = key === 'here' ? { title: t(HERE), table: P.here } : key[0] === 'p' ? { title: x.title, table: await (await projects()).table(id) } : { title: x.title, sheet: await (await analyses()).sheet(id) };
      if (!on()) return; if (got.sheet && got.sheet.rows.length < 2) throw { why: 'none' }; P.got = got.sheet ? { title: got.title, book: [got.sheet], on: [got.sheet.name] } : got; P.got.on ??= firstOn({ ...got, on: [] }, i);
    } catch (e) { if (!on()) return; P.err = e?.why === 'none' ? t('This analysis has no studies in its table.') : t(WHY[e?.why] || 'This could not be opened. Check your connection and try again.'); }
    P.busy = false; draw();
  }

  // ---- choosing the two tables
  const TAG = i => `<b class="cp-tag" aria-hidden="true">${'AB'[i]}</b>`;
  function sheetHTML(i, id) {
    const s = st.sides[i], x = shownOf(i), L = x && layout(x), l = chosen(s), blanks = l.reduce((n, x) => n + (x.blanks || 0), 0), none = st.sides[1 - i]?.table ? readBook(i).none : [];
    return `<div class="cp-card">${TAG(i)}<div><b class="cp-name">${B(s.title)}</b>${x?.name && s.book.length < 2 && !s.title.startsWith(x.name) ? `<small>${T('Sheet')}: ${B(x.name)}</small>` : ''}</div><button class="btn sm quiet" type="button" data-act="other">${T('Change')}</button></div>${foldHTML(i, id)}${none.length && none.length < l.length ? `<p class="cv-note warn">${T('Pooled finds no results it knows in these sheets, so they are not compared: {l}', { l: none.join(', ') })}</p>` : ''}${
      l.length > 1 && !(sheets() && jobs.length) ? `<div class="f"><label for="${id}-k">${T('Sheet shown below')}</label><select id="${id}-k" data-sheet>${l.map(k => `<option${k === x ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select></div>` : ''}${
      blanks ? `<p class="cv-note warn">${T('Formulas in this file without a saved result: {n}. Their cells look empty here. Open the file in Excel, save it, then open it again.', { n: blanks })}</p>` : ''}${!x ? '' : `${seeHTML(i)}<details class="cv-why" data-how${how[i] ? ' open' : ''}><summary>${T('How this sheet is read')}</summary><div class="cv-row"><div class="f"><label for="${id}-b">${T('First row with a study')}</label><input id="${id}-b" type="number" inputmode="numeric" min="2" max="${x.rows.length}" data-body value="${L.body + 1}"></div><div class="f"><label for="${id}-w">${T('Column with the study names')}</label><select id="${id}-w" data-who>${L.cols.map(c => `<option value="${c.id}"${c.id === L.who ? ' selected' : ''}>${esc(colName(c))}</option>`).join('')}</select></div></div></details>`}`;
  }
  const how = [false, false];
  const sideHTML = i => {
    const s = st.sides[i], id = `cp-${i}`;
    return `<section class="cp-side" data-side="${i}" aria-labelledby="${id}-h"><h2 id="${id}-h"${s ? ' class="sr"' : ''}>${T(i ? 'The other person’s file' : 'Your file')}</h2>${pick[i] ? pickHTML(i, id) : s?.book ? sheetHTML(i, id) : s ? `<div class="cp-card">${TAG(i)}<div><b class="cp-name">${B(title(i))}</b></div><button class="btn sm quiet" type="button" data-act="other">${T('Change')}</button></div><div class="f"><label for="${id}-t">${T('Name of this table')}</label><input id="${id}-t" type="text" data-title maxlength="80" autocomplete="off" value="${esc(s.title)}"></div>${foldHTML(i, id)}${bareNote(s)}${some(s) ? seeHTML(i) : ''}`
      : `<div class="cp-drop"><div class="tools"><label class="btn primary cp-file">${T('Open a file')}<input class="sr" type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt,.json"></label><button class="btn" type="button" data-act="here">${T('Use my Pooled table')}</button></div><p class="hint">${T('Excel or CSV. You can also drop the file here.')}</p></div>`}<p class="cv-err" role="alert">${esc(errors[i])}</p></section>`;
  };

  // ---- names that may be the same
  const nth = (name, n) => `${name || t(sheets() ? 'No name' : 'No time point')}${n ? ` (${n})` : ''}`;
  const askHTML = (q, i) => `<li><div class="f"><label for="cp-q${i}">${T(q.kind === 'row' && sheets() ? 'Row' : ASKS[q.kind])}: ${B(nth(q.a, q.n))}${q.where ? ` <span>${B(q.where)}</span>` : ''}</label><select id="cp-q${i}" data-ask="${esc(q.id)}"><option value="">${T('Choose')}</option>${[...q.options].sort((x, y) => q.likely.includes(y.id) - q.likely.includes(x.id)).map(o => `<option value="${esc(o.id)}"${o.id === q.answer ? ' selected' : ''}>${esc(nth(o.name, o.n))}</option>`).join('')}<option value="-"${q.answer === '-' ? ' selected' : ''}>${T('Not in the other table')}</option></select></div></li>`;
  // Sheets whose names are not the same, asked from the file with fewer sheets. What is left over is not compared, and that is said.
  function matchHTML() {
    if (!sheets() || !st.sides.every(some)) return ''; const l = st.sides.map(chosen), i = l[0].length <= l[1].length ? 0 : 1, q = l[1 - i], pairs = jobs.map(j => j.pair), mate = x => pairs.find(p => p[i] === x)?.[1 - i], free = q.filter(y => !pairs.some(p => p[1 - i] === y)), ask = l[i].length > 1 || q.length > 1 ? l[i].filter(x => st.same[`${i}/${x.name}`] || (!mate(x) && free.length)) : [];
    return !ask.length ? '' : `<section class="cp-names" aria-labelledby="cp-m"><h2 id="cp-m">${T('Match the sheets')}</h2><p class="hint">${T('These sheets in {a} have no sheet of the same name in {b}. Choose what each one is there.', { a: title(i), b: title(1 - i) })}</p><ul class="cp-asks">${ask.map((x, k) => `<li><div class="f"><label for="cp-m${k}">${T('Sheet')}: ${B(x.name || title(i))}</label><select id="cp-m${k}" data-mate="${esc(`${i}/${x.name}`)}"><option value="">${T('Choose')}</option>${q.filter(y => y === mate(x) || free.includes(y)).map(y => `<option value="${esc(`=${y.name}`)}"${y === mate(x) ? ' selected' : ''}>${esc(y.name || title(1 - i))}</option>`).join('')}<option value="-"${st.same[`${i}/${x.name}`] === '-' ? ' selected' : ''}>${T('Not in the other file')}</option></select></div></li>`).join('')}</ul></section>`;
  }
  const apartHTML = () => (sheets() && st.sides.every(some) ? [0, 1].map(i => [i, chosen(st.sides[i]).filter(x => !jobs.some(j => j.pair[i] === x)).map(x => x.name || title(i))]).filter(([, l]) => l.length).map(([i, l]) => `<p class="cv-note warn">${T('Sheets in {x} without a match, so not compared and not in the agreed file: {l}', { x: 'AB'[i], l: l.join(', ') })}</p>`).join('') : '');
  // One button for each pair of sheets, with what is left to do in it.
  const jobName = j => { const [x, y] = j.pair.map((s, i) => s.name || title(i)); return same(x) === same(y) ? x : `${x} / ${y}`; }, jobSays = j => (asks(j) ? t('Names to match: {n}', { n: asks(j) }) : left(j) ? t('To settle: {n}', { n: left(j) }) : total(j) ? `✓ ${t('settled')}` : `✓ ${t('Nothing differs.')}`);
  function jobsHTML() {
    if (jobs.length < 2) return ''; const c = { both: 0, same: 0 }; for (const { r } of jobs) for (const k in c) c[k] += r.counts[k];
    return `<section class="cp-all-jobs" aria-labelledby="cp-j"><h2 id="cp-j">${T('Agreement')}</h2>${c.both ? `<p class="cp-sum"><b>${T('{k} of {n} values that both files have are the same ({p}).', { k: c.same, n: c.both, p: pct(c) })}</b></p>` : ''}<div class="cp-jobs" role="group" aria-label="${T('Sheet')}">${jobs.map(j => `<button type="button" data-job="${esc(j.key)}" aria-pressed="${j.key === cur}">${B(jobName(j))}<small>${esc(jobSays(j))}</small></button>`).join('')}</div></section>`;
  }
  function goJob(key) { cur = key; sel = null; shown = STEP; rows = ROWS; }
  function namesHTML() {
    const must = r.questions.filter(q => q.open || (q.answer && q.likely.length)), rest = r.questions.filter(q => !must.includes(q)), n = open(); if (!r.questions.length) return '';
    const lone = rest.length ? `<details class="cv-why"${all ? ' open' : ''} data-rest><summary>${T(sheets() ? 'Names only in A: {n}' : 'Names only in the first table: {n}', { n: rest.length })}</summary><ul class="cp-asks">${rest.map((q, i) => askHTML(q, must.length + i)).join('')}</ul></details>` : ''; if (sheets() && !must.length) return `<div class="cp-names">${lone}</div>`;
    return `<section class="cp-names" aria-labelledby="cp-n"><h2 id="cp-n">${T('Match the names')}</h2><p class="hint">${must.length ? T('These names in {a} have no exact match in {b}. Choose what each one is there.', { a: title(0), b: title(1) }) : T('Every name that looks alike is matched.')}</p>${must.length ? `<ul class="cp-asks">${must.map(askHTML).join('')}</ul>` : ''}${n ? `<p class="cv-note warn">${T('Still to match: {n}. Their numbers count as missing from the other table until you choose.', { n })}</p>` : ''}${lone}</section>`;
  }

  // ---- the differences
  const from = s => { const at = s && [s.page && t('p. {n}', { n: s.page }), s.place].filter(Boolean).join(', '); return s && (at || s.quote || s.how) ? `<small>${[at && B(at), s.quote && `“${B(s.quote)}”`, s.how && B(s.how)].filter(Boolean).join('<br>')}</small>` : `<small>${T('No source recorded')}</small>`; };
  const nameOf = u => (u.type === 'num' && u.key === 'est' ? u.sm : LABEL[u.key] && u.type !== 'info' ? t(LABEL[u.key]) : u.type === 'row' ? t('Row') : u.type === 'cell' && !u.key ? t('Column {x}', { x: letter(u.at) }) : u.key);
  const unitHTML = (u, i, more = '') => {
    const row = u.type === 'row';
    const c = W().choices[u.id] || {}, about = [u.study || (['num', 'cell', 'row'].includes(u.type) ? t('No study name') : ''), u.outcome, u.time, u.vs ? t('{e} vs {c}', { e: u.arm, c: u.vs }) : u.arm].filter(Boolean), bad = c.pick === 'own' && ownWrong(u, c.v);
    const pick = (v, label, small = '') => `<label class="cp-pick"><input type="radio" name="cp-u${i}" value="${v}"${c.pick === v ? ' checked' : ''}><span>${label}${small}</span></label>`;
    const side = (k, n) => (u[k] ? pick(k, row ? `${T('Keep this row')} <span class="cp-who">${B(title(n))}</span>` : `<b>${B((k === 'a' ? u.sayA : u.sayB) || u[k])}</b> <span class="cp-who">${B(title(n))}</span>`, (u.type === 'num' ? from(k === 'a' ? u.srcA : u.srcB) : '') + (row ? '' : articles.say(u.study, nameOf(u), u[k]))) : '');
    return `<fieldset class="cp-unit${settled(u, c) ? ' ok' : ''}" data-unit="${esc(u.id)}"><legend><b>${B(nameOf(u))}</b> ${about.map(B).join(' · ')}</legend><div class="cp-picks">${side('a', 0)}${side('b', 1)}${row || u.key === 'raw' ? '' : pick('own', T('Another value'))}${pick('none', T('Leave it out'))}</div><div class="cv-row"><div class="f cp-own"${c.pick === 'own' ? '' : ' hidden'}><label for="cp-v${i}">${T('Agreed value')}</label><input id="cp-v${i}" type="text" data-own autocomplete="off"${['info', 'cell'].includes(u.type) ? '' : ' dir="ltr"'} value="${esc(c.v)}"><span class="cv-err" role="status">${bad ? T(...bad) : ''}</span></div>${
      ['num', 'cell', 'row'].includes(u.type) ? `<div class="f"><label for="cp-w${i}">${T('Reason (optional)')}</label><input id="cp-w${i}" type="text" data-why maxlength="500" autocomplete="off" value="${esc(c.why)}"></div>` : ''}</div>${row ? `<p class="hint">${B(u.a || u.b)}</p>` : ''}${more}</fieldset>`;
  };
  const countsHTML = () => { const c = r.counts, d = r.others.filter(u => u.is !== 'same').length; return `<dl class="ex-dl cp-counts"><div><dt>${T('The same')}</dt><dd>${T('{k} of {n} numbers that both tables have', { k: c.same, n: c.both })}${c.both ? ` (<bdi>${Math.floor(1000 * c.same / c.both) / 10}%</bdi>)` : ''}</dd></div><div><dt>${T('Different')}</dt><dd>${c.differ}</dd></div>${[['a', 0], ['b', 1]].map(([k, i]) => `<div><dt>${t('Only in {name}', { name: '\u0000' }).split('\u0000').map(esc).join(B(title(i)))}</dt><dd>${c[k]}</dd></div>`).join('')}${d ? `<div><dt>${T('Different study details and scales')}</dt><dd>${d}</dd></div>` : ''}</dl>`; };
  const doneText = () => { const l = jobs.filter(asks), n = jobs.reduce((n, j) => n + total(j), 0); if (l.length) return `${t('Match the names first.')}${jobs.length > 1 ? ` ${l.map(jobName).join(', ')}` : ''}`; return n ? t('{k} of {n} settled', { k: n - left(), n }) : t('Nothing differs.'); };
  function diffHTML() {
    const l = units(), only = k => l.filter(u => u.is === k && !settled(u, W().choices[u.id])).length;
    return `<section aria-labelledby="cp-d"><h2 id="cp-d">${T('Agreement')}</h2>${countsHTML()}${l.length && !open() ? `<h2>${T('Settle each difference')}</h2><p class="hint">${T('Look at the paper together, then choose the right value. Nothing is chosen for you.')}</p>${only('a') || only('b') ? `<div class="tools">${[['a', 0], ['b', 1]].filter(([k]) => only(k)).map(([k, i]) => `<button class="btn sm" type="button" data-act="all-${k}">${T('Take everything only {name} has ({n})', { name: title(i), n: only(k) })}</button>`).join('')}</div>` : ''}<ol class="cp-list">${l.slice(0, shown).map((u, i) => `<li>${unitHTML(u, i)}</li>`).join('')}</ol>${l.length > shown ? `<button class="btn sm" type="button" data-act="more">${T('Show more ({n})', { n: l.length - shown })}</button>` : ''}` : ''}</section>`;
  }

  // ---- two sheets: the whole table with the differences in it, or only those
  const pct = c => `${Math.floor(1000 * c.same / c.both) / 10}%`, unitAt = () => new Map(r.units.filter(u => u.is !== 'same').map(u => [`${u.line}/${u.col ?? 'row'}`, u])), done = u => settled(u, W().choices[u.id]);
  const took = u => { const c = W().choices[u.id] || {}; return c.pick === 'a' ? u.a : c.pick === 'b' ? u.b : c.pick === 'own' ? c.v : ''; };
  function cellHTML(u) {
    const ok = done(u), row = u.type === 'row', side = (k, n) => `<span><i aria-hidden="true">${n}</i><span class="cp-t">${u[k] ? B(u[k]) : `<em>${T('empty')}</em>`}</span></span>`, on = u.id === sel;
    const say = [nameOf(u), u.study, u.arm, row ? '' : `A: ${u.a || t('empty')}`, row ? '' : `B: ${u.b || t('empty')}`, ok ? t('settled') : t('not settled')].filter(Boolean).join(', ');
    return `<button type="button" class="cp-cell${ok ? ' ok' : ''}${on ? ' on' : ''}" data-cell="${esc(u.id)}" aria-label="${esc(say)}" aria-pressed="${on}">${row ? (ok ? T(took(u) ? 'Row kept' : 'Row left out') : T('Only in {x}', { x: u.is.toUpperCase() })) : ok ? `<span class="cp-t">${took(u) ? B(took(u)) : '–'}</span>` : side('a', 'A') + side('b', 'B')}</button>`;
  }
  function gridHTML() {
    const at = unitAt(), first = r.cols[0]?.[0] && r.cols[0][1] ? 1 : 0;
    const head = ([a, b], i) => { const c = a || b, l = colName(c).split(' · '), end = l.pop(); return `<th scope="col"${i ? '' : ' class="cp-first"'}>${l.length ? `<small>${B(l.join(' · '))}</small>` : ''}${B(end)}${a && b ? '' : `<small class="cp-one">${T('Only in {x}', { x: a ? 'A' : 'B' })}</small>`}</th>`; };
    const line = ([x, y], n) => { const lone = at.get(`${n}/row`), name = (x || y).study || t('No study name'); return `<tr${lone ? ' class="cp-lone"' : ''}><th scope="row" class="cp-first">${B(name)}${y && x && y.study !== x.study ? `<small>B: ${B(y.study)}</small>` : ''}${lone ? cellHTML(lone) : ''}</th>${r.cols.slice(first).map(([a, b]) => { const u = a && b && at.get(`${n}/${a.id}`), v = (a && x?.cells[a.id]) || (b && y?.cells[b.id]) || ''; return u ? `<td class="cp-d">${cellHTML(u)}</td>` : `<td${a && b ? '' : ' class="cp-one"'}>${v ? `<span class="cp-t"${v.length > 60 ? ` title="${esc(v)}"` : ''}>${B(v)}</span>` : ''}</td>`; }).join('')}</tr>`; };
    return `<div class="cp-wrap" tabindex="0" role="region" aria-label="${T('Whole table')}"><table class="cp-grid"><thead><tr>${first ? '' : `<th scope="col" class="cp-first">${T('Study')}</th>`}${r.cols.map((c, i) => head(c, first ? i : 1)).join('')}</tr></thead><tbody>${r.lines.slice(0, rows).map(line).join('')}</tbody></table></div>${r.lines.length > rows ? `<button class="btn sm" type="button" data-act="rows">${T('Show more rows ({n})', { n: r.lines.length - rows })}</button>` : ''}`;
  }
  const settleHTML = () => { const u = sel && units().find(x => x.id === sel); return `<div class="cp-settle"${u ? '' : ' hidden'}>${u ? unitHTML(u, 's', `<div class="tools"><button class="btn sm" type="button" data-act="next">${T('Next difference')}</button><button class="btn sm quiet" type="button" data-act="shut">${T('Close')}</button></div>`) : ''}</div>`; };
  function sheetsHTML() {
    const c = r.counts, l = units(), n = l.length, lone = k => l.filter(u => u.is === k && !done(u)).length, names = k => r.only[k].map(colName).join(', ');
    const bits = [c.both ? `<b>${T('{k} of {n} values that both files have are the same ({p}).', { k: c.same, n: c.both, p: pct(c) })}</b>` : `<b>${T('The two files have no value in common.')}</b> ${T('Open “How this sheet is read” and check the first row and the column with the study names.')}`,
      c.differ ? T('Different: {n}.', { n: c.differ }) : '', c.a ? T('Filled in only in A: {n}.', { n: c.a }) : '', c.b ? T('Filled in only in B: {n}.', { n: c.b }) : '', c.rowsA ? T('Rows only in A: {n}.', { n: c.rowsA }) : '', c.rowsB ? T('Rows only in B: {n}.', { n: c.rowsB }) : ''].filter(Boolean);
    return `<section class="cp-sheets" aria-labelledby="cp-d"><h2 id="cp-d">${jobs.length > 1 ? B(jobName(jobs.find(j => j.key === cur))) : T('Agreement')}</h2><p class="cp-sum">${bits.join(' ')}</p>${r.only.a.length ? `<p class="cv-note">${T('Columns only in A, kept in the agreed file: {l}', { l: names('a') })}</p>` : ''}${r.only.b.length ? `<p class="cv-note">${T('Columns only in B, kept in the agreed file: {l}', { l: names('b') })}</p>` : ''}
      <div class="cp-bar"><div class="seg" role="group" aria-label="${T('What to show')}"><button type="button" data-act="view-all" aria-pressed="${view === 'all'}">${T('Whole table')}</button><button type="button" data-act="view-diff" aria-pressed="${view === 'diff'}">${T('Only differences ({n})', { n })}</button></div>${lone('a') || lone('b') ? `<div class="tools">${['a', 'b'].filter(lone).map(k => `<button class="btn sm" type="button" data-act="all-${k}">${T('Take everything only {name} has ({n})', { name: k.toUpperCase(), n: lone(k) })}</button>`).join('')}</div>` : ''}</div>${
      view === 'all' ? `${n ? `<p class="hint">${T('Press a marked cell and look at the paper together, then choose the right value. Nothing is chosen for you.')}</p>` : ''}<div>${gridHTML()}${settleHTML()}</div>` : n ? `<ol class="cp-list">${l.slice(0, shown).map((u, i) => `<li>${unitHTML(u, i)}</li>`).join('')}</ol>${n > shown ? `<button class="btn sm" type="button" data-act="more">${T('Show more ({n})', { n: n - shown })}</button>` : ''}` : `<p>${T('Nothing differs.')}</p>`}</section>`;
  }
  // With several sheets, each has its own in the Excel file, and the two lists name the sheet.
  const agreeTab = () => {
    const only = (j, k) => j.r.only[k].map(colName).join(', '), sum = { r: { counts: {} } }, many = jobs.length > 1; for (const { r } of jobs) for (const [k, n] of Object.entries(r.counts)) sum.r.counts[k] = (sum.r.counts[k] || 0) + n;
    const of = f => (many ? [...jobs, sum] : jobs).map(j => f(j.r.counts)), blank = many ? [''] : [];
    return [t('Agreement'), [[t('Agreement'), ...(many ? [...jobs.map(jobName), t('All sheets')] : [''])], ['A', title(0)], ['B', title(1)], [t('Values that both files have'), ...of(c => c.both)], [t('The same'), ...of(c => c.same)], [t('Different'), ...of(c => c.differ)], [t('Agreement (%)'), ...of(c => (c.both ? Math.floor(1000 * c.same / c.both) / 10 : ''))], [t('Filled in only in A'), ...of(c => c.a)], [t('Filled in only in B'), ...of(c => c.b)], [t('Rows only in A'), ...of(c => c.rowsA)], [t('Rows only in B'), ...of(c => c.rowsB)], [t('Columns only in A'), ...jobs.map(j => only(j, 'a')), ...blank], [t('Columns only in B'), ...jobs.map(j => only(j, 'b')), ...blank]]];
  };
  const diffTab = () => { const many = jobs.length > 1; return [t('Differences'), [[...(many ? [t('Sheet')] : []), t('Study'), t('Row'), t('Column'), `A: ${title(0)}`, `B: ${title(1)}`, t('Agreed value'), t('Reason')], ...jobs.flatMap(j => differences(j.r, j.w.choices, { row: t('Whole row'), left: t('Left out') }).map(l => [...(many ? [jobName(j)] : []), ...l.map(typed)]))]]; };
  const typed = v => (typeof v === 'string' && v.length < 16 && String(Number(v)) === v ? Number(v) : v);
  const agreedOf = j => agreedSheet(...j.pair, j.w.links, j.w.choices), agreedTabs = () => jobs.map(j => { const g = agreedOf(j); return [jobs.length > 1 ? j.pair[0].name : t('Agreed'), g.rows.map(l => l.map(typed)), { heads: Math.max(1, g.heads), merges: g.merges }]; });
  // Excel refuses two sheets of one name, whatever their capitals.
  const report = tabs => { const used = new Set(), free = n => { let k = n, i = 2; while (used.has(k.toLowerCase())) k = `${n} (${i++})`; used.add(k.toLowerCase()); return k; }; return workbook(tabs.map(([n, ...x]) => [free(n), ...x])); };

  const endHTML = () => { const off = jobs.some(asks) || left() || !jobs.some(j => j.r.units.length || j.r.others.length) ? ' disabled' : '', two = sheets(); return `<section class="cp-end" aria-labelledby="cp-e"><h2 id="cp-e">${T(two ? 'The agreed file' : 'The agreed table')}</h2>${apartHTML()}<p class="cp-done" role="status">${esc(doneText())}</p>${
    asking ? `<div class="xp-ask" role="alert"><p>${T('The agreed table takes the place of your Pooled table. Undo there brings it back, until you leave the page.')}</p><div class="tools"><button class="btn sm primary" type="button" data-act="open-yes">${T('Replace it')}</button><button class="btn sm" type="button" data-act="keep-here">${T('Download my Pooled table first')}</button><button class="btn sm quiet" type="button" data-act="open-no">${T('Cancel')}</button></div></div>`
      : two ? `<div class="tools"><button class="btn primary" type="button" data-act="save"${off}>${T('Download the agreed Excel file')}</button><button class="btn" type="button" data-act="diffs">${T('Download the list of differences')}</button><button class="btn" type="button" data-act="open"${off}>${T('Open it as my Pooled table')}</button></div><p class="cv-err" role="alert">${esc(note)}</p><p class="hint">${T('The agreed file has the columns of file A, a list of every decision with its reason, and how often you agreed. Your two files stay as they are.')}</p>`
      : `<div class="tools"><button class="btn primary" type="button" data-act="open"${off}>${T('Open the agreed table')}</button><button class="btn" type="button" data-act="save"${off}>${T('Download it')}</button></div><p class="hint">${T('It keeps the sources of both tables and writes each decision next to its number. Your two tables stay as they are.')}</p>`}</section>`; };

  // ---- drawing
  const at = () => { const e = document.activeElement; if (!host.contains(e)) return null; const u = e.closest('[data-unit]'), s = e.closest('[data-side]'); return e.dataset.job ? `[data-job="${CSS.escape(e.dataset.job)}"]` : e.dataset.tbl ? `[data-side="${s.dataset.side}"] [data-tbl="${CSS.escape(e.dataset.tbl)}"]` : e.dataset.ask ? `[data-ask="${CSS.escape(e.dataset.ask)}"]` : u ? `[data-unit="${CSS.escape(u.dataset.unit)}"] ${e.value && e.type === 'radio' ? `[value="${e.value}"]` : 'input'}` : e.dataset.cell ? `[data-cell="${CSS.escape(e.dataset.cell)}"]` : e.dataset.act ? `${s ? `[data-side="${s.dataset.side}"] ` : ''}[data-act="${e.dataset.act}"]` : e.id ? `#${e.id}` : null; };
  const cached = new WeakMap(), sheetJob = ([a, b], links) => { const m = cached.get(a) || cached.set(a, new Map()).get(a), said = JSON.stringify(links), old = m.get(b); if (old?.said === said) return old.r; const r = compareSheets(a, b, links); m.set(b, { said, r }); return r; };
  function draw(to = at()) {
    const two = sheets(), set = st.sides.every(s => s && some(s)), pair = set && !two ? [0, 1].map(tableOf) : null, wrap = $('.cp-wrap'), was = wrap && [wrap.scrollLeft, wrap.scrollTop], lists = [0, 1].map(i => $(`[data-side="${i}"] .cp-tables`)?.scrollTop);
    jobs = two && set ? pairBooks(...st.sides.map(chosen), st.same).map(p => { const key = keyOf(...p), w = st.work[key] ??= { links: {}, choices: {} }; return { key, pair: p, w, r: sheetJob(p, w.links) }; }) : pair?.every(Boolean) ? [{ key: null, w: st, r: compare(...pair, st.links, { t }) }] : [];
    if (!jobs.some(j => j.key === cur)) goJob(jobs[0]?.key ?? null); r = jobs.find(j => j.key === cur)?.r || null; if (r && sel && !units().some(u => u.id === sel)) sel = null;
    host.innerHTML = `<div class="cp"><p class="cp-save cv-err" role="status">${room ? '' : T(NO_ROOM)}</p><div class="cp-sides">${sideHTML(0)}${sideHTML(1)}</div>${st.sides.every(Boolean) ? '' : `<p class="hint">${T('From Google Sheets: choose File, Download, Microsoft Excel, then open that file here. Your files are not sent anywhere.')}</p>`}${matchHTML()}${pair && !r ? `<p class="cv-note warn">${T('Pooled finds no results it knows in this sheet, so it cannot be compared with a Pooled table. Open a file on both sides, or check how the sheet is read.')}</p>` : ''}${r ? jobsHTML() + namesHTML() + (two ? sheetsHTML() : diffHTML()) : ''}${st.sides.some(s => s && some(s)) ? articles.html() : ''}${r ? endHTML() : ''}${st.sides.some(Boolean) ? `<button class="btn sm quiet" type="button" data-act="restart">${T('Start again')}</button>` : ''}</div>`;
    host.querySelectorAll('[data-all]').forEach(e => { const l = [...e.closest('details,fieldset').querySelectorAll('[data-part]')]; e.indeterminate = !e.checked && l.some(x => x.checked); });
    if (was && $('.cp-wrap')) [$('.cp-wrap').scrollLeft, $('.cp-wrap').scrollTop] = was;
    lists.forEach((y, i) => { const l = y && $(`[data-side="${i}"] .cp-tables`); if (l) l.scrollTop = y; });
    if (to) $(to)?.focus();
  }
  // Only what a choice changes, so that typing is never interrupted.
  function paint(box) {
    const u = units().find(x => x.id === box.dataset.unit), c = W().choices[u.id] || {}, bad = c.pick === 'own' && ownWrong(u, c.v); box.classList.toggle('ok', settled(u, c)); box.querySelector('.cp-own').hidden = c.pick !== 'own'; box.querySelector('.cv-err').textContent = bad ? t(...bad) : '';
    const cell = $(`[data-cell="${CSS.escape(u.id)}"]`); if (cell) cell.outerHTML = cellHTML(u); $('.cp-done').textContent = doneText(); const tab = $('.cp-jobs [aria-pressed="true"] small'); if (tab) tab.textContent = jobSays(jobs.find(j => j.key === cur)); const off = !!(jobs.some(asks) || left()); for (const a of ['open', 'save']) { const b = $(`[data-act="${a}"]`); if (b) b.disabled = off; }
  }
  const reset = () => { st.links = {}; st.choices = {}; st.work = {}; st.same = {}; cur = null; asking = false; shown = STEP; rows = ROWS; sel = null; note = ''; };
  function use(i, name, p, on) { errors[i] = ''; pick[i] = see[i] = seen[i] = fold[i] = null; const table = readTable(tableFile(p)), s = { title: name.slice(0, 80), table, on: [] }; s.on = on || firstOn(s, i); st.sides[i] = s; reset(); keep(); draw(`[data-side="${i}"] [data-title]`); }
  function useBook(i, name, book) { errors[i] = ''; pick[i] = see[i] = seen[i] = fold[i] = null; how[i] = false; const s = { title: name.slice(0, 120), book, on: [] }; s.on = firstOn(s, i); st.sides[i] = s; reset(); keep(); draw(`[data-side="${i}"] [data-act="other"]`); }
  // A sheet read in another way. What was settled in the other sheets stays.
  function reread(i, x, how, to) { const s = st.sides[i], k = cur; st.sides[i] = { ...s, book: s.book.map(y => (y === x ? { ...x, ...how } : y)) }; for (const key of Object.keys(st.work)) if (JSON.parse(key)[i] === x.name) delete st.work[key]; st.links = {}; st.choices = {}; goJob(k); asking = false; note = ''; keep(); draw(to); }
  async function openFile(i, f) {
    try {
      if (f.size > 3e7) throw { why: 'size' }; if (/\.json$/i.test(f.name)) return use(i, f.name.replace(/(\.pooled)?\.json$/i, ''), readTable(await f.text()));
      const book = await readFile(f.name, await f.arrayBuffer(), { lang: lang() });
      useBook(i, f.name, book);
    } catch (x) { errors[i] = t((/\.json$/i.test(f.name) ? WHY : FILE_WHY)[x?.why] || FILE_WHY.kind); draw(`[data-side="${i}"] input[type="file"]`); }
  }
  const fail = (i, e, to) => { errors[i] = t(WHY[e?.why] || 'This could not be opened. Check your connection and try again.'); draw(`[data-side="${i}"] ${to}`); };
  const result = () => agreed(tableOf(0), tableOf(1), st.links, st.choices, { titles: [title(0), title(1)], today: today(), t });
  const full = p => p.rows.length || p.studies.length || p.outcomes.length;
  // For two sheets, null when there is nothing in the agreed one that Pooled knows.
  const pooled = () => { if (!sheets()) return { p: result(), skipped: [] }; const book = jobs.map(j => ({ ...agreedOf(j), name: j.pair[0].name })), on = book.map(x => x.name), x = bookTable({ book, on }, { name: t('Outcome'), file: base(title(0)) }); return x.none.length === on.length ? null : { p: x.p, skipped: [...new Set([...x.none, ...x.skipped])] }; };
  const finish = async () => {
    const x = pooled(); asking = false; if (!x) { note = t('Pooled finds no results it knows in this sheet. Download the Excel file instead.'); return draw('[data-act="open"]'); }
    (await table()).replace(x.p); draw(null); go(home); toast(`${t('The agreed table is open. Undo brings back the one before.')}${x.skipped.length ? ` ${t('Not used: {l}', { l: x.skipped.slice(0, 6).join(', ') })}` : ''}`);
  };

  const ACT = {
    here: choose, 'pick-again': choose, 'sign-in': i => account.signIn(i), 'pick-no'(i) { pick[i] = null; draw(`[data-side="${i}"] [data-act="here"]`); },
    'use-it'(i) { const g = pick[i].got; try { if (g.book) useBook(i, g.title, g.book); else use(i, g.title, g.table, g.on); } catch (e) { pick[i] = null; fail(i, e, '[data-act="here"]'); } },
    other(i) { st.sides[i] = null; how[i] = false; fold[1 - i] = null; reset(); keep(); draw(`[data-side="${i}"] input[type="file"]`); },
    'all-a': () => take('a'), 'all-b': () => take('b'), more() { const n = shown; shown += STEP; draw(null); host.querySelectorAll('[data-unit]')[n]?.querySelector('input')?.focus(); },
    save() { if (sheets()) return save(`pooled-agreed-extraction-${today()}.xlsx`, report([...agreedTabs(), diffTab(), agreeTab(), ...(articles.on() ? [articles.tab()] : [])]), XLSX); save(`pooled-agreed-table-${today()}.json`, tableFile(result()), 'application/json'); }, diffs() { save(`pooled-extraction-differences-${today()}.xlsx`, report([diffTab(), agreeTab()]), XLSX); },
    async open() { if (!pooled()) return finish(); const x = await table(); if (!x) return account.signIn(); if (!full(x.read())) return finish(); asking = true; draw('[data-act="open-yes"]'); },
    'open-no'() { asking = false; draw('[data-act="open"]'); }, 'open-yes': finish, async 'keep-here'() { save(`pooled-table-${today()}.json`, tableFile((await table()).read()), 'application/json'); },
    'view-all'() { view = 'all'; draw(); }, 'view-diff'() { view = 'diff'; shown = STEP; draw(); }, rows() { const n = rows; rows += ROWS; draw(null); host.querySelectorAll('.cp-wrap tbody tr')[n]?.querySelector('button')?.focus(); },
    next() { const l = units(), i = l.findIndex(u => u.id === sel), u = [...l.slice(i + 1), ...l.slice(0, i)].find(x => !done(x)); if (u) return show1(u); const j = jobs.findIndex(x => x.key === cur), next = [...jobs.slice(j + 1), ...jobs.slice(0, j)].find(x => left(x)); if (next) { goJob(next.key); draw(); show1(units().find(x => !done(x))); } else { sel = null; draw('[data-act="save"]:not([disabled])'); } }, shut() { const id = sel; sel = null; draw(`[data-cell="${CSS.escape(id)}"]`); },
    restart() { const was = st, back = articles.clear(); st = fresh(); seen = [null, null]; fold = [null, null]; pick = [null, null]; see = [null, null]; errors = ['', '']; view = 'all'; reset(); keep(); draw('[data-side="0"] input[type="file"]'); toast(t('Comparison cleared'), { label: t('Undo'), fn: () => { st = was; back(); keep(); draw(); } }); },
  };
  // One difference of the table, opened under it. The cell is brought into view inside the table, not the whole page.
  function show1(u) { sel = u.id; while (u.line >= rows) rows += ROWS; draw(`.cp-settle input`); const w = $('.cp-wrap'), c = $(`[data-cell="${CSS.escape(u.id)}"]`); if (!w || !c) return; const a = w.getBoundingClientRect(), b = c.getBoundingClientRect(), side = $('.cp-wrap .cp-first').offsetWidth, rtl = getComputedStyle(w).direction === 'rtl'; if (b.top < a.top + 60 || b.bottom > a.bottom) w.scrollTop += b.top - a.top - a.height / 2; if (b.left < a.left + (rtl ? 0 : side) || b.right > a.right - (rtl ? side : 0)) w.scrollLeft += b.left - a.left - a.width / 2;
    const hid = c.getBoundingClientRect().bottom + 12 - $('.cp-settle').getBoundingClientRect().top; if (hid > 0) scrollBy({ top: hid }); }   // the panel must not cover the cell it is about
  function take(k) { for (const u of units()) if (u.is === k && !settled(u, W().choices[u.id])) W().choices[u.id] = { ...W().choices[u.id], pick: k }; keep(); draw('[data-act="open"]:not([disabled])'); }

  host.addEventListener('click', e => { if (articles.click(e)) return; const c = e.target.closest('[data-cell]'); if (c) return show1(units().find(u => u.id === c.dataset.cell)); const j = e.target.closest('[data-job]'); if (j) { goJob(j.dataset.job); return draw(); } const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act]?.(Number(b.closest('[data-side]')?.dataset.side ?? 0)); });
  host.addEventListener('toggle', e => { if (e.target.matches?.('[data-rest]')) all = e.target.open; else if (e.target.matches?.('[data-look]')) { const i = e.target.closest('[data-side]').dataset.side; if (e.target.open !== (see[i] ?? !sheets())) see[i] = e.target.open; } else if (e.target.matches?.('[data-fold]')) { const i = e.target.closest('[data-side]').dataset.side; if (e.target.open !== (fold[i] ?? unfolded())) fold[i] = e.target.open; } else if (e.target.matches?.('[data-how]')) how[e.target.closest('[data-side]').dataset.side] = e.target.open; }, true);
  host.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) articles.enter(e.target); });
  host.addEventListener('input', e => {
    if (articles.input(e.target)) return;
    const el = e.target, box = el.closest('[data-unit]'), side = el.closest('[data-side]');
    if (box) { const c = W().choices[box.dataset.unit] ??= {}; if (el.matches('[data-own]')) c.v = el.value; else if (el.matches('[data-why]')) c.why = el.value; else return; keep(); paint(box); } else if (el.matches('[data-title]')) { st.sides[side.dataset.side].title = el.value; keep(); }
  });
  host.addEventListener('change', async e => {
    if (articles.change(e.target)) return; const el = e.target, box = el.closest('[data-unit]'), i = Number(el.closest('[data-side]')?.dataset.side ?? 0);
    if (box && el.type === 'radio') { (W().choices[box.dataset.unit] ??= {}).pick = el.value; keep(); paint(box); if (el.value === 'own') box.querySelector('[data-own]').focus(); } else if (el.dataset.ask) { if (el.value) W().links[el.dataset.ask] = el.value; else delete W().links[el.dataset.ask]; el.focus(); keep(); draw(); } else if (el.matches('[data-title]')) draw(document.activeElement === el ? undefined : at());
    else if (el.type === 'file' && el.files[0]) await openFile(i, el.files[0]);
    else if (el.matches('[data-part],[data-all]')) tick(i, el);
    else if (el.dataset.mate) { if (el.value) st.same[el.dataset.mate] = el.value.replace(/^=/, ''); else delete st.same[el.dataset.mate]; keep(); draw(); }
    else if (el.matches('[data-sheet]')) { seen[i] = el.value; draw(); }
    else if (el.matches('[data-body],[data-who]')) { const s = shownOf(i), n = Math.min(s.rows.length, Math.max(2, Math.round(Number(el.value)) || 2)); reread(i, s, el.matches('[data-body]') ? { body: n - 1 } : { who: Number(el.value) }, `#${el.id}`); }
    else if (el.dataset.tbl) await look(i, el.dataset.tbl);
  });

  const over = (e, on) => { const d = e.target.closest?.('.cp-drop'); host.querySelectorAll('.cp-drop').forEach(x => x.classList.toggle('on', on && x === d)); return d; };
  host.addEventListener('dragover', e => { if (over(e, true)) e.preventDefault(); }); host.addEventListener('dragleave', e => over(e, false));
  host.addEventListener('drop', e => { const d = over(e, false), f = e.dataTransfer?.files[0]; if (!d) return; e.preventDefault(); if (f && d.matches('[data-articles]')) articles.add(e.dataTransfer.files); else if (f) openFile(Number(d.closest('[data-side]').dataset.side), f); });

  async function show() { draw(); }
  return { show, redraw: () => draw(), choose(i) { if (!st.sides[i]) choose(i); } };
}
