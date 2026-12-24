// Extraction Comparison: two people's files or tables side by side. Choose them, say which names are the same, settle each
// difference, and take the agreed one. Everything stays in this browser, and neither file is changed. Two sheets are compared
// column by column (sheets.js). As soon as one side is a Pooled table, both are compared as tables (compare.js).
import { compare, agreed, unsettled, settled, ownWrong } from './compare.js';
import { tableFile, readTable, sizeOf, grid, WHY } from './table-file.js';
import { today, empty, merge, readSheet } from './extract.js';
import { readFile, WHY as FILE_WHY } from './xlsx.js';
import { compareSheets, agreedSheet, differences, layout, asText, letter } from './sheets.js';
import { workbook } from './export.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LABEL = { mean: 'Mean', sd: 'SD', n: 'n', event: 'Events', lower: 'Lower 95% CI', upper: 'Upper 95% CI', min: 'Lowest possible score', max: 'Highest possible score', raw: 'As printed' }, STEP = 200, ROWS = 100, SEE = 200, HERE = 'My Pooled table', XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NO_ROOM = 'This browser has no room to keep the comparison. Finish it before you close the page.', ASKS = { arm: 'Arm', outcome: 'Outcome', study: 'Study', row: 'Time point', column: 'Column' }, fresh = () => ({ sides: [null, null], links: {}, choices: {} });

// save(name, data, type): download a file. at: the address of the extraction table. lang(): the language of the page. table(): { read(), replace(p) }, the extraction table. projects(): { list(), table(id) } when signed in, else null. analyses(): { list(), sheet(id) }, the same for saved analyses.
// account: { signIn(then), when(date) }, or none where there are no accounts.
export function initCompare({ host, t, toast, go, save, store, table, projects, analyses = async () => null, account = null, at: home = 'data', lang = () => document.documentElement.lang }) {
  const T = (s, v) => esc(t(s, v)), B = s => `<bdi${/\p{L}/u.test(s) ? '' : ' dir="ltr"'}>${esc(s)}</bdi>`, $ = s => host.querySelector(s);
  let st = fresh(), errors = ['', ''], pick = [null, null], see = [null, null], shown = STEP, asking = false, all = false, r = null, room = true, books = [null, null], view = 'all', rows = ROWS, sel = null, note = '';
  try { const old = store.read(); if (Array.isArray(old?.sides)) { st = { ...fresh(), ...old }; st.sides = [0, 1].map(i => { const s = old.sides[i]; return !s ? null : s.sheet ? { title: String(s.title), sheet: { ...s.sheet, rows: s.sheet.rows.map(r => r.map(String)) } } : { title: String(s.title), table: readTable(s.table) }; }); } } catch { st = fresh(); }
  const keep = () => { try { store.write({ ...st, sides: st.sides.map(s => s && (s.sheet ? s : { title: s.title, table: tableFile(s.table) })) }); room = true; } catch { room = false; } const el = $('.cp-save'); if (el) el.textContent = room ? '' : t(NO_ROOM); };
  const named = i => st.sides[i].title.trim() || t('Table {n}', { n: i + 1 }), title = i => (st.sides.every(Boolean) && named(0) === named(1) ? `${named(i)} (${'AB'[i]})` : named(i));
  const sheets = () => st.sides.every(s => s?.sheet), colName = c => (c.bare ? t('Column {x}', { x: letter(c.id) }) : c.name);
  // A sheet next to a Pooled table is read the way a pasted one is. null: there is nothing in it Pooled can use.
  const made = new WeakMap(), asTable = (sheet, name) => { const read = readSheet(asText(sheet)); return read.kind ? { p: merge(empty(), read, { name }).p, skipped: read.skipped } : null; };
  // A sheet that does not name its outcome takes the name of the only one in the other table, or that of its file.
  const tableOf = i => { const s = st.sides[i], o = st.sides[1 - i].table?.outcomes, name = o?.length === 1 ? o[0].name : s.title.replace(/\.\w+$/, ''); if (s.table) return s.table; const old = made.get(s.sheet); if (old?.name !== name) made.set(s.sheet, { name, is: asTable(s.sheet, name) }); return made.get(s.sheet).is?.p || null; };
  const units = () => [...r.units, ...r.others].filter(u => u.is !== 'same'), left = () => unsettled(r, st.choices).length, open = () => r.questions.filter(q => q.open).length;

  // ---- the rows of one table or sheet, to look at
  const HEAD = { study: 'Study', outcome: 'Outcome', time: 'Time point' };
  function rowsOf(s) {
    if (s.table) { const g = grid(s.table, t); return { rows: g.rows, cols: g.cols.map(c => [c.over || '', c.kind === 'num' ? (c.name === 'est' ? g.sm || t('Ratio') : t(LABEL[c.name])) : c.kind === 'info' ? c.name : t(HEAD[c.kind])]) }; }
    const L = layout(s.sheet), cols = [...L.cols].sort((a, b) => (b.id === L.who) - (a.id === L.who)); return { rows: L.items.map(r => cols.map(c => r.cells[c.id])), cols: cols.map(c => { const l = colName(c).split(' · '), end = l.pop(); return [l.join(' · '), end]; }) };
  }
  function rowsHTML(s) {
    const g = rowsOf(s), n = g.rows.length, cell = v => `<span class="cp-t">${v ? B(v) : ''}</span>`;
    return `<div class="cp-see" tabindex="0" role="region" aria-label="${T('Rows of {name}', { name: s.title })}"><table class="cp-grid"><thead><tr>${g.cols.map(([over, name], i) => `<th scope="col"${i ? '' : ' class="cp-first"'}>${over ? `<small>${B(over)}</small>` : ''}${B(name)}</th>`).join('')}</tr></thead><tbody>${
      g.rows.slice(0, SEE).map(r => `<tr>${r.map((v, i) => (i ? `<td>${cell(v)}</td>` : `<th scope="row" class="cp-first">${v ? cell(v) : T('No study name')}</th>`)).join('')}</tr>`).join('')}</tbody></table></div>${n > SEE ? `<p class="hint">${T('The first {k} of {n} rows are shown.', { k: SEE, n })}</p>` : ''}`;
  }
  // A Pooled table can hold only the names of the studies, before anyone has typed a result.
  const bareNote = s => (s.table && !sizeOf(s.table).numbers ? `<p class="cv-note warn">${T('This table has no results yet, only its studies. Add results to it, or choose another table.')} <a href="#${home}">${T('Open your data')}</a></p>` : '');
  // Two sheets are shown as one table further down, so there each one is folded away.
  const seeHTML = i => { const s = st.sides[i], open = see[i] ?? !sheets(); return `<details class="cv-why cp-look" data-look${open ? ' open' : ''}><summary>${T('The table')}</summary>${rowsHTML({ ...s, title: title(i) })}</details>`; };

  // ---- choosing a Pooled table: the one in this browser, or one saved to the account
  function pickHTML(i, id) {
    const P = pick[i], row = (key, name, about) => `<li><label class="cp-pick"><input type="radio" name="${id}-p" data-tbl="${esc(key)}"${P.at === key ? ' checked' : ''}><span>${name}${about ? `<small>${about}</small>` : ''}</span></label></li>`;
    const studies = n => T(n === 1 ? '1 study' : '{n} studies', { n }), day = x => (account?.when && x.updated_at ? B(account.when(x.updated_at)) : ''), join = l => l.filter(Boolean).join(' · '), group = (h, l) => (l.length ? `<h3>${T(h)}</h3><ul>${l.join('')}</ul>` : '');
    const here = P.here ? [row('here', T('The table in this browser'), studies(P.here.studies.length))] : [], saved = [...P.projects, ...P.analyses].length;
    return `<div class="cp-choose" role="group" aria-label="${T('Choose a Pooled table')}"><h2>${T('Choose a Pooled table')}</h2><div class="cp-tables">${here.length ? `<ul>${here.join('')}</ul>` : ''}${
      group('Projects in your account', P.projects.map(x => row(`p/${x.id}`, B(x.title), join([x.studies != null && studies(x.studies), day(x)]))))}${group('Analyses in your account', P.analyses.map(x => row(`a/${x.id}`, B(x.title), join([x.k != null && studies(x.k), day(x)]))))}</div>${
      P.wait ? `<p role="status"><span class="spin" aria-hidden="true"></span>${T('Loading your saved tables…')}</p>` : P.lost ? `<p class="cv-err" role="alert">${T('Your saved tables could not be loaded. Check your connection and try again.')}</p><button class="btn sm" type="button" data-act="pick-again">${T('Try again')}</button>` : P.out ? `<p class="hint">${T('Sign in to choose from the tables saved to your account.')}</p><button class="btn sm" type="button" data-act="sign-in">${T('Sign in')}</button>` : !saved && account ? `<p class="hint">${T('Nothing is saved to your account yet.')}</p>` : ''}${
      !here.length && !P.wait ? `<p class="hint">${T('The table in this browser is empty.')}</p>` : ''}${P.busy ? `<p role="status"><span class="spin" aria-hidden="true"></span>${T('Opening…')}</p>` : ''}${P.got ? `${rowsHTML(P.got)}${bareNote(P.got)}` : ''}<p class="cv-err" role="alert">${esc(P.err)}</p><div class="tools"><button class="btn primary" type="button" data-act="use-it"${P.got ? '' : ' disabled'}>${T('Use this table')}</button><button class="btn quiet" type="button" data-act="pick-no">${T('Cancel')}</button></div></div>`;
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
      if (!on()) return; if (got.sheet && got.sheet.rows.length < 2) throw { why: 'none' }; P.got = got;
    } catch (e) { if (!on()) return; P.err = e?.why === 'none' ? t('This analysis has no studies in its table.') : t(WHY[e?.why] || 'This could not be opened. Check your connection and try again.'); }
    P.busy = false; draw();
  }

  // ---- choosing the two tables
  const TAG = i => `<b class="cp-tag" aria-hidden="true">${'AB'[i]}</b>`;
  function sheetHTML(i, id) {
    const s = st.sides[i], x = s.sheet, L = layout(x), book = books[i];
    return `<div class="cp-card">${TAG(i)}<div><b class="cp-name">${B(s.title)}</b>${x.name && !s.title.startsWith(x.name) ? `<small>${T('Sheet')}: ${B(x.name)}</small>` : ''}</div><button class="btn sm quiet" type="button" data-act="other">${T('Change')}</button></div>${
      book?.length > 1 ? `<div class="f"><label for="${id}-k">${T('Sheet to compare')}</label><select id="${id}-k" data-sheet>${book.map((k, j) => `<option value="${j}"${k.name === x.name ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select></div>` : ''}${
      x.blanks ? `<p class="cv-note warn">${T('Formulas in this file without a saved result: {n}. Their cells look empty here. Open the file in Excel, save it, then open it again.', { n: x.blanks })}</p>` : ''}${seeHTML(i)}<details class="cv-why" data-how${how[i] ? ' open' : ''}><summary>${T('How this sheet is read')}</summary><div class="cv-row"><div class="f"><label for="${id}-b">${T('First row with a study')}</label><input id="${id}-b" type="number" inputmode="numeric" min="2" max="${x.rows.length}" data-body value="${L.body + 1}"></div><div class="f"><label for="${id}-w">${T('Column with the study names')}</label><select id="${id}-w" data-who>${L.cols.map(c => `<option value="${c.id}"${c.id === L.who ? ' selected' : ''}>${esc(colName(c))}</option>`).join('')}</select></div></div></details>`;
  }
  const how = [false, false];
  const sideHTML = i => {
    const s = st.sides[i], id = `cp-${i}`;
    return `<section class="cp-side" data-side="${i}" aria-labelledby="${id}-h"><h2 id="${id}-h"${s ? ' class="sr"' : ''}>${T(i ? 'The other person’s file' : 'Your file')}</h2>${pick[i] ? pickHTML(i, id) : s?.sheet ? sheetHTML(i, id) : s ? `<div class="cp-card">${TAG(i)}<div><b class="cp-name">${B(title(i))}</b></div><button class="btn sm quiet" type="button" data-act="other">${T('Change')}</button></div><div class="f"><label for="${id}-t">${T('Name of this table')}</label><input id="${id}-t" type="text" data-title maxlength="80" autocomplete="off" value="${esc(s.title)}"></div>${bareNote(s)}${seeHTML(i)}`
      : `<div class="cp-drop"><div class="tools"><label class="btn primary cp-file">${T('Open a file')}<input class="sr" type="file" accept=".xlsx,.xlsm,.csv,.tsv,.txt,.json"></label><button class="btn" type="button" data-act="here">${T('Use my Pooled table')}</button></div><p class="hint">${T('Excel or CSV. You can also drop the file here.')}</p></div>`}<p class="cv-err" role="alert">${esc(errors[i])}</p></section>`;
  };

  // ---- names that may be the same
  const nth = (name, n) => `${name || t(sheets() ? 'No name' : 'No time point')}${n ? ` (${n})` : ''}`;
  const askHTML = (q, i) => `<li><div class="f"><label for="cp-q${i}">${T(q.kind === 'row' && sheets() ? 'Row' : ASKS[q.kind])}: ${B(nth(q.a, q.n))}${q.where ? ` <span>${B(q.where)}</span>` : ''}</label><select id="cp-q${i}" data-ask="${esc(q.id)}"><option value="">${T('Choose')}</option>${[...q.options].sort((x, y) => q.likely.includes(y.id) - q.likely.includes(x.id)).map(o => `<option value="${esc(o.id)}"${o.id === q.answer ? ' selected' : ''}>${esc(nth(o.name, o.n))}</option>`).join('')}<option value="-"${q.answer === '-' ? ' selected' : ''}>${T('Not in the other table')}</option></select></div></li>`;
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
    const c = st.choices[u.id] || {}, about = [u.study || (['num', 'cell', 'row'].includes(u.type) ? t('No study name') : ''), u.outcome, u.time, u.vs ? t('{e} vs {c}', { e: u.arm, c: u.vs }) : u.arm].filter(Boolean), bad = c.pick === 'own' && ownWrong(u, c.v);
    const pick = (v, label, small = '') => `<label class="cp-pick"><input type="radio" name="cp-u${i}" value="${v}"${c.pick === v ? ' checked' : ''}><span>${label}${small}</span></label>`;
    const side = (k, n) => (u[k] ? pick(k, row ? `${T('Keep this row')} <span class="cp-who">${B(title(n))}</span>` : `<b>${B((k === 'a' ? u.sayA : u.sayB) || u[k])}</b> <span class="cp-who">${B(title(n))}</span>`, u.type === 'num' ? from(k === 'a' ? u.srcA : u.srcB) : '') : '');
    return `<fieldset class="cp-unit${settled(u, c) ? ' ok' : ''}" data-unit="${esc(u.id)}"><legend><b>${B(nameOf(u))}</b> ${about.map(B).join(' · ')}</legend><div class="cp-picks">${side('a', 0)}${side('b', 1)}${row || u.key === 'raw' ? '' : pick('own', T('Another value'))}${pick('none', T('Leave it out'))}</div><div class="cv-row"><div class="f cp-own"${c.pick === 'own' ? '' : ' hidden'}><label for="cp-v${i}">${T('Agreed value')}</label><input id="cp-v${i}" type="text" data-own autocomplete="off"${['info', 'cell'].includes(u.type) ? '' : ' dir="ltr"'} value="${esc(c.v)}"><span class="cv-err" role="status">${bad ? T(...bad) : ''}</span></div>${
      ['num', 'cell', 'row'].includes(u.type) ? `<div class="f"><label for="cp-w${i}">${T('Reason (optional)')}</label><input id="cp-w${i}" type="text" data-why maxlength="500" autocomplete="off" value="${esc(c.why)}"></div>` : ''}</div>${row ? `<p class="hint">${B(u.a || u.b)}</p>` : ''}${more}</fieldset>`;
  };
  const countsHTML = () => { const c = r.counts, d = r.others.filter(u => u.is !== 'same').length; return `<dl class="ex-dl cp-counts"><div><dt>${T('The same')}</dt><dd>${T('{k} of {n} numbers that both tables have', { k: c.same, n: c.both })}${c.both ? ` (<bdi>${Math.floor(1000 * c.same / c.both) / 10}%</bdi>)` : ''}</dd></div><div><dt>${T('Different')}</dt><dd>${c.differ}</dd></div>${[['a', 0], ['b', 1]].map(([k, i]) => `<div><dt>${t('Only in {name}', { name: '\u0000' }).split('\u0000').map(esc).join(B(title(i)))}</dt><dd>${c[k]}</dd></div>`).join('')}${d ? `<div><dt>${T('Different study details and scales')}</dt><dd>${d}</dd></div>` : ''}</dl>`; };
  const doneText = () => { if (open()) return t('Match the names first.'); const n = units().length; return n ? t('{k} of {n} settled', { k: n - left(), n }) : t('Nothing differs.'); };
  function diffHTML() {
    const l = units(), only = k => l.filter(u => u.is === k && !settled(u, st.choices[u.id])).length;
    return `<section aria-labelledby="cp-d"><h2 id="cp-d">${T('Agreement')}</h2>${countsHTML()}${l.length && !open() ? `<h2>${T('Settle each difference')}</h2><p class="hint">${T('Look at the paper together, then choose the right value. Nothing is chosen for you.')}</p>${only('a') || only('b') ? `<div class="tools">${[['a', 0], ['b', 1]].filter(([k]) => only(k)).map(([k, i]) => `<button class="btn sm" type="button" data-act="all-${k}">${T('Take everything only {name} has ({n})', { name: title(i), n: only(k) })}</button>`).join('')}</div>` : ''}<ol class="cp-list">${l.slice(0, shown).map((u, i) => `<li>${unitHTML(u, i)}</li>`).join('')}</ol>${l.length > shown ? `<button class="btn sm" type="button" data-act="more">${T('Show more ({n})', { n: l.length - shown })}</button>` : ''}` : ''}</section>`;
  }

  // ---- two sheets: the whole table with the differences in it, or only those
  const pct = c => `${Math.floor(1000 * c.same / c.both) / 10}%`, unitAt = () => new Map(r.units.filter(u => u.is !== 'same').map(u => [`${u.line}/${u.col ?? 'row'}`, u])), done = u => settled(u, st.choices[u.id]);
  const took = u => { const c = st.choices[u.id] || {}; return c.pick === 'a' ? u.a : c.pick === 'b' ? u.b : c.pick === 'own' ? c.v : ''; };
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
    return `<section class="cp-sheets" aria-labelledby="cp-d"><h2 id="cp-d">${T('Agreement')}</h2><p class="cp-sum">${bits.join(' ')}</p>${r.only.a.length ? `<p class="cv-note">${T('Columns only in A, kept in the agreed file: {l}', { l: names('a') })}</p>` : ''}${r.only.b.length ? `<p class="cv-note">${T('Columns only in B, kept in the agreed file: {l}', { l: names('b') })}</p>` : ''}
      <div class="cp-bar"><div class="seg" role="group" aria-label="${T('What to show')}"><button type="button" data-act="view-all" aria-pressed="${view === 'all'}">${T('Whole table')}</button><button type="button" data-act="view-diff" aria-pressed="${view === 'diff'}">${T('Only differences ({n})', { n })}</button></div>${lone('a') || lone('b') ? `<div class="tools">${['a', 'b'].filter(lone).map(k => `<button class="btn sm" type="button" data-act="all-${k}">${T('Take everything only {name} has ({n})', { name: k.toUpperCase(), n: lone(k) })}</button>`).join('')}</div>` : ''}</div>${
      view === 'all' ? `${n ? `<p class="hint">${T('Press a marked cell and look at the paper together, then choose the right value. Nothing is chosen for you.')}</p>` : ''}<div>${gridHTML()}${settleHTML()}</div>` : n ? `<ol class="cp-list">${l.slice(0, shown).map((u, i) => `<li>${unitHTML(u, i)}</li>`).join('')}</ol>${n > shown ? `<button class="btn sm" type="button" data-act="more">${T('Show more ({n})', { n: n - shown })}</button>` : ''}` : `<p>${T('Nothing differs.')}</p>`}</section>`;
  }
  const agreeTab = () => { const c = r.counts; return [t('Agreement'), [[t('Agreement'), ''], ['A', title(0)], ['B', title(1)], [t('Values that both files have'), c.both], [t('The same'), c.same], [t('Different'), c.differ], [t('Agreement (%)'), c.both ? Math.floor(1000 * c.same / c.both) / 10 : ''], [t('Filled in only in A'), c.a], [t('Filled in only in B'), c.b], [t('Rows only in A'), c.rowsA], [t('Rows only in B'), c.rowsB], [t('Columns only in A'), r.only.a.map(colName).join(', ')], [t('Columns only in B'), r.only.b.map(colName).join(', ')]]]; };
  const diffTab = () => [t('Differences'), [[t('Study'), t('Row'), t('Column'), `A: ${title(0)}`, `B: ${title(1)}`, t('Agreed value'), t('Reason')], ...differences(r, st.choices, { row: t('Whole row'), left: t('Left out') })].map(l => l.map(typed))];
  const typed = v => (typeof v === 'string' && v.length < 16 && String(Number(v)) === v ? Number(v) : v);
  const agreedTab = () => { const g = agreedSheet(st.sides[0].sheet, st.sides[1].sheet, st.links, st.choices); return [t('Agreed'), g.rows.map(l => l.map(typed)), { heads: Math.max(1, g.heads), merges: g.merges }]; };

  const endHTML = () => { const off = open() || left() || !(r.units.length || r.others.length) ? ' disabled' : '', two = sheets(); return `<section class="cp-end" aria-labelledby="cp-e"><h2 id="cp-e">${T(two ? 'The agreed file' : 'The agreed table')}</h2><p class="cp-done" role="status">${esc(doneText())}</p>${
    asking ? `<div class="xp-ask" role="alert"><p>${T('The agreed table takes the place of your Pooled table. Undo there brings it back, until you leave the page.')}</p><div class="tools"><button class="btn sm primary" type="button" data-act="open-yes">${T('Replace it')}</button><button class="btn sm" type="button" data-act="keep-here">${T('Download my Pooled table first')}</button><button class="btn sm quiet" type="button" data-act="open-no">${T('Cancel')}</button></div></div>`
      : two ? `<div class="tools"><button class="btn primary" type="button" data-act="save"${off}>${T('Download the agreed Excel file')}</button><button class="btn" type="button" data-act="diffs">${T('Download the list of differences')}</button><button class="btn" type="button" data-act="open"${off}>${T('Open it as my Pooled table')}</button></div><p class="cv-err" role="alert">${esc(note)}</p><p class="hint">${T('The agreed file has the columns of file A, a list of every decision with its reason, and how often you agreed. Your two files stay as they are.')}</p>`
      : `<div class="tools"><button class="btn primary" type="button" data-act="open"${off}>${T('Open the agreed table')}</button><button class="btn" type="button" data-act="save"${off}>${T('Download it')}</button></div><p class="hint">${T('It keeps the sources of both tables and writes each decision next to its number. Your two tables stay as they are.')}</p>`}</section>`; };

  // ---- drawing
  const at = () => { const e = document.activeElement; if (!host.contains(e)) return null; const u = e.closest('[data-unit]'), s = e.closest('[data-side]'); return e.dataset.tbl ? `[data-side="${s.dataset.side}"] [data-tbl="${CSS.escape(e.dataset.tbl)}"]` : e.dataset.ask ? `[data-ask="${CSS.escape(e.dataset.ask)}"]` : u ? `[data-unit="${CSS.escape(u.dataset.unit)}"] ${e.value && e.type === 'radio' ? `[value="${e.value}"]` : 'input'}` : e.dataset.cell ? `[data-cell="${CSS.escape(e.dataset.cell)}"]` : e.dataset.act ? `${s ? `[data-side="${s.dataset.side}"] ` : ''}[data-act="${e.dataset.act}"]` : e.id ? `#${e.id}` : null; };
  function draw(to = at()) {
    const two = sheets(), pair = st.sides.every(Boolean) && !two ? [0, 1].map(tableOf) : null, wrap = $('.cp-wrap'), was = wrap && [wrap.scrollLeft, wrap.scrollTop], lists = [0, 1].map(i => $(`[data-side="${i}"] .cp-tables`)?.scrollTop);
    r = two ? compareSheets(st.sides[0].sheet, st.sides[1].sheet, st.links) : pair?.every(Boolean) ? compare(...pair, st.links, { t }) : null; if (r && sel && !units().some(u => u.id === sel)) sel = null;
    host.innerHTML = `<div class="cp"><p class="cp-save cv-err" role="status">${room ? '' : T(NO_ROOM)}</p><div class="cp-sides">${sideHTML(0)}${sideHTML(1)}</div>${st.sides.every(Boolean) ? '' : `<p class="hint">${T('From Google Sheets: choose File, Download, Microsoft Excel, then open that file here. Your files are not sent anywhere.')}</p>`}${pair && !r ? `<p class="cv-note warn">${T('Pooled finds no results it knows in this sheet, so it cannot be compared with a Pooled table. Open a file on both sides, or check how the sheet is read.')}</p>` : ''}${r ? namesHTML() + (two ? sheetsHTML() : diffHTML()) + endHTML() : ''}${st.sides.some(Boolean) ? `<button class="btn sm quiet" type="button" data-act="restart">${T('Start again')}</button>` : ''}</div>`;
    if (was && $('.cp-wrap')) [$('.cp-wrap').scrollLeft, $('.cp-wrap').scrollTop] = was;
    lists.forEach((y, i) => { const l = y && $(`[data-side="${i}"] .cp-tables`); if (l) l.scrollTop = y; });
    if (to) $(to)?.focus();
  }
  // Only what a choice changes, so that typing is never interrupted.
  function paint(box) {
    const u = units().find(x => x.id === box.dataset.unit), c = st.choices[u.id] || {}, bad = c.pick === 'own' && ownWrong(u, c.v); box.classList.toggle('ok', settled(u, c)); box.querySelector('.cp-own').hidden = c.pick !== 'own'; box.querySelector('.cv-err').textContent = bad ? t(...bad) : '';
    const cell = $(`[data-cell="${CSS.escape(u.id)}"]`); if (cell) cell.outerHTML = cellHTML(u); $('.cp-done').textContent = doneText(); const off = !!(open() || left()); for (const a of ['open', 'save']) { const b = $(`[data-act="${a}"]`); if (b) b.disabled = off; }
  }
  const reset = () => { st.links = {}; st.choices = {}; asking = false; shown = STEP; rows = ROWS; sel = null; note = ''; };
  function use(i, name, p) { errors[i] = ''; pick[i] = see[i] = null; st.sides[i] = { title: name.slice(0, 80), table: readTable(tableFile(p)) }; books[i] = null; reset(); keep(); draw(`[data-side="${i}"] [data-title]`); }
  function useSheet(i, name, s, to) { errors[i] = ''; pick[i] = null; if (!to) see[i] = null; how[i] = how[i] && !!to; st.sides[i] = { title: name.slice(0, 120), sheet: s }; reset(); keep(); draw(to || `[data-side="${i}"] [data-act="other"]`); }
  async function openFile(i, f) {
    try {
      if (f.size > 3e7) throw { why: 'size' }; if (/\.json$/i.test(f.name)) return use(i, f.name.replace(/(\.pooled)?\.json$/i, ''), readTable(await f.text()));
      const book = await readFile(f.name, await f.arrayBuffer(), { lang: lang() }), other = st.sides[1 - i]?.sheet?.name, s = book.find(x => x.name === other) || book.find(x => !x.hidden) || book[0];   // the sheet of the same name, if the other file has one
      books[i] = book; useSheet(i, f.name, s);
    } catch (x) { errors[i] = t((/\.json$/i.test(f.name) ? WHY : FILE_WHY)[x?.why] || FILE_WHY.kind); draw(`[data-side="${i}"] input[type="file"]`); }
  }
  const fail = (i, e, to) => { errors[i] = t(WHY[e?.why] || 'This could not be opened. Check your connection and try again.'); draw(`[data-side="${i}"] ${to}`); };
  const result = () => agreed(tableOf(0), tableOf(1), st.links, st.choices, { titles: [title(0), title(1)], today: today(), t });
  const full = p => p.rows.length || p.studies.length || p.outcomes.length;
  // For two sheets, null when there is nothing in the agreed one that Pooled knows.
  const pooled = () => { if (!sheets()) return { p: result(), skipped: [] }; return asTable(agreedSheet(st.sides[0].sheet, st.sides[1].sheet, st.links, st.choices), t('Outcome')); };
  const finish = async () => {
    const x = pooled(); asking = false; if (!x) { note = t('Pooled finds no results it knows in this sheet. Download the Excel file instead.'); return draw('[data-act="open"]'); }
    (await table()).replace(x.p); draw(null); go(home); toast(`${t('The agreed table is open. Undo brings back the one before.')}${x.skipped.length ? ` ${t('Not used: {l}', { l: x.skipped.slice(0, 6).join(', ') })}` : ''}`);
  };

  const ACT = {
    here: choose, 'pick-again': choose, 'sign-in': i => account.signIn(() => { if (pick[i]) choose(i); }), 'pick-no'(i) { pick[i] = null; draw(`[data-side="${i}"] [data-act="here"]`); },
    'use-it'(i) { const g = pick[i].got; try { if (g.sheet) useSheet(i, g.title, g.sheet); else use(i, g.title, g.table); } catch (e) { pick[i] = null; fail(i, e, '[data-act="here"]'); } },
    other(i) { st.sides[i] = null; books[i] = null; how[i] = false; reset(); keep(); draw(`[data-side="${i}"] input[type="file"]`); },
    'all-a': () => take('a'), 'all-b': () => take('b'), more() { const n = shown; shown += STEP; draw(null); host.querySelectorAll('[data-unit]')[n]?.querySelector('input')?.focus(); },
    save() { if (sheets()) return save(`pooled-agreed-extraction-${today()}.xlsx`, workbook([agreedTab(), diffTab(), agreeTab()]), XLSX); save(`pooled-agreed-table-${today()}.json`, tableFile(result()), 'application/json'); }, diffs() { save(`pooled-extraction-differences-${today()}.xlsx`, workbook([diffTab(), agreeTab()]), XLSX); },
    async open() { if (!pooled()) return finish(); if (!full((await table()).read())) return finish(); asking = true; draw('[data-act="open-yes"]'); },
    'open-no'() { asking = false; draw('[data-act="open"]'); }, 'open-yes': finish, async 'keep-here'() { save(`pooled-table-${today()}.json`, tableFile((await table()).read()), 'application/json'); },
    'view-all'() { view = 'all'; draw(); }, 'view-diff'() { view = 'diff'; shown = STEP; draw(); }, rows() { const n = rows; rows += ROWS; draw(null); host.querySelectorAll('.cp-wrap tbody tr')[n]?.querySelector('button')?.focus(); },
    next() { const l = units(), i = l.findIndex(u => u.id === sel), u = [...l.slice(i + 1), ...l.slice(0, i)].find(x => !done(x)); if (u) show1(u); else { sel = null; draw('[data-act="save"]:not([disabled])'); } }, shut() { const id = sel; sel = null; draw(`[data-cell="${CSS.escape(id)}"]`); },
    restart() { const was = st, old = books; st = fresh(); books = [null, null]; pick = [null, null]; see = [null, null]; errors = ['', '']; view = 'all'; reset(); keep(); draw('[data-side="0"] input[type="file"]'); toast(t('Comparison cleared'), { label: t('Undo'), fn: () => { st = was; books = old; keep(); draw(); } }); },
  };
  // One difference of the table, opened under it. The cell is brought into view inside the table, not the whole page.
  function show1(u) { sel = u.id; while (u.line >= rows) rows += ROWS; draw(`.cp-settle input`); const w = $('.cp-wrap'), c = $(`[data-cell="${CSS.escape(u.id)}"]`); if (!w || !c) return; const a = w.getBoundingClientRect(), b = c.getBoundingClientRect(), side = $('.cp-wrap .cp-first').offsetWidth, rtl = getComputedStyle(w).direction === 'rtl'; if (b.top < a.top + 60 || b.bottom > a.bottom) w.scrollTop += b.top - a.top - a.height / 2; if (b.left < a.left + (rtl ? 0 : side) || b.right > a.right - (rtl ? side : 0)) w.scrollLeft += b.left - a.left - a.width / 2;
    const hid = c.getBoundingClientRect().bottom + 12 - $('.cp-settle').getBoundingClientRect().top; if (hid > 0) scrollBy({ top: hid }); }   // the panel must not cover the cell it is about
  function take(k) { for (const u of units()) if (u.is === k && !settled(u, st.choices[u.id])) st.choices[u.id] = { ...st.choices[u.id], pick: k }; keep(); draw('[data-act="open"]:not([disabled])'); }

  host.addEventListener('click', e => { const c = e.target.closest('[data-cell]'); if (c) return show1(units().find(u => u.id === c.dataset.cell)); const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act]?.(Number(b.closest('[data-side]')?.dataset.side ?? 0)); });
  host.addEventListener('toggle', e => { if (e.target.matches?.('[data-rest]')) all = e.target.open; else if (e.target.matches?.('[data-look]')) { const i = e.target.closest('[data-side]').dataset.side; if (e.target.open !== (see[i] ?? !sheets())) see[i] = e.target.open; } else if (e.target.matches?.('[data-how]')) how[e.target.closest('[data-side]').dataset.side] = e.target.open; }, true);
  host.addEventListener('input', e => {
    const el = e.target, box = el.closest('[data-unit]'), side = el.closest('[data-side]');
    if (box) { const c = st.choices[box.dataset.unit] ??= {}; if (el.matches('[data-own]')) c.v = el.value; else if (el.matches('[data-why]')) c.why = el.value; else return; keep(); paint(box); } else if (el.matches('[data-title]')) { st.sides[side.dataset.side].title = el.value; keep(); }
  });
  host.addEventListener('change', async e => {
    const el = e.target, box = el.closest('[data-unit]'), i = Number(el.closest('[data-side]')?.dataset.side ?? 0);
    if (box && el.type === 'radio') { (st.choices[box.dataset.unit] ??= {}).pick = el.value; keep(); paint(box); if (el.value === 'own') box.querySelector('[data-own]').focus(); } else if (el.dataset.ask) { if (el.value) st.links[el.dataset.ask] = el.value; else delete st.links[el.dataset.ask]; el.focus(); keep(); draw(); } else if (el.matches('[data-title]')) draw(document.activeElement === el ? undefined : at());
    else if (el.type === 'file' && el.files[0]) await openFile(i, el.files[0]);
    else if (el.matches('[data-sheet]')) { const { title: name } = st.sides[i]; useSheet(i, name, books[i][el.value], `#${el.id}`); }
    else if (el.matches('[data-body],[data-who]')) { const { title: name, sheet: s } = st.sides[i], n = Math.min(s.rows.length, Math.max(2, Math.round(Number(el.value)) || 2)); useSheet(i, name, { ...s, ...(el.matches('[data-body]') ? { body: n - 1 } : { who: Number(el.value) }) }, `#${el.id}`); }
    else if (el.dataset.tbl) await look(i, el.dataset.tbl);
  });

  const over = (e, on) => { const d = e.target.closest?.('.cp-drop'); host.querySelectorAll('.cp-drop').forEach(x => x.classList.toggle('on', on && x === d)); return d; };
  host.addEventListener('dragover', e => { if (over(e, true)) e.preventDefault(); }); host.addEventListener('dragleave', e => over(e, false));
  host.addEventListener('drop', e => { const d = over(e, false), f = e.dataTransfer?.files[0]; if (!d) return; e.preventDefault(); if (f) openFile(Number(d.closest('[data-side]').dataset.side), f); });

  async function show() { draw(); }
  return { show, redraw: () => draw() };
}
