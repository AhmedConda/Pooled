// The list beside an open paper on the PDF Reader page: every result in its tables and in its sentences, each with an Add button.
// The tables are read by pdf-table.js, their results by pdf-results.js and the sentences by pdf-prose.js. What is added goes to the
// extraction table (extract-page.js), with the page, the table or sentence it came from, and its place in the paper.
import { findTables } from './pdf-table.js';
import { armKey, readResults } from './pdf-results.js';
import { findInText, saidOfNumbers } from './pdf-prose.js';
import { aboutPaper } from './pdf-about.js';
import { armOf, outcomeLike } from './extract.js';
import { waiting } from './printed.js';
import { paperBox } from './paper-box.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TABS = [['all', 'Everything found'], ['tables', 'Tables'], ['text', 'In the text']], HARD = ['which', 'n_is', 'pair', 'ci_of'];   // questions about one result only, better answered in the paper
const LABEL = { mean: 'Mean', sd: 'SD', n: 'n', event: 'Events' }, tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim();

// host: the element to fill. table: () => what initExtract returns. show(spot, go): mark a place in the paper (pdf-page.js); go: bring the paper into view.
export function initReader({ host, t, toast, table, show }) {
  const T = (s, v) => esc(t(s, v)), $ = s => host.querySelector(s), box = paperBox(t);
  let odd = new Set(), said = '';   // odd: the results whose number in brackets is something else. said: what the paper's text says of its numbers
  let drawn = false;   // the switch as it was last drawn: it can also be turned in the table below
  let doc = null, step = 0, pages = null, labels = null, cut = false, about = null, raw = [], res = null, text = [];   // the open paper and what was read in it
  let tab = 'all', only = false, study = '', map = {}, ans = { tables: {}, text: {} }, form = null, last = '', at = null, setup = false;   // map: group → arm, 'new:name' or ''. form: { key, … } while an Add form is open

  const label = n => labels?.[n] || String(n + 1), p = () => table().read();
  const armName = a => (['Intervention', 'Control'].includes(a.name) ? t(a.name) : /^Arm \d+$/.test(a.name) ? t('Arm {n}', { n: a.name.slice(4) }) : a.name);

  // ---- reading
  function start(d) { odd = new Set(); said = ''; [doc, step, pages, res, text, tab, only, form, last, at, ans, setup] = [d, 0, null, null, [], 'all', false, null, '', null, { tables: {}, text: {} }, false]; host.hidden = false; draw(); }
  function read(x) {
    ({ pages, labels, cut } = x); try { raw = findTables(pages); } catch { raw = []; } try { said = saidOfNumbers(pages); } catch { said = ''; } again();
    about = aboutPaper(pages, { name: doc.name, info: x.info }); const known = p().marks && table().marks(doc.id).find(m => m.study); study = known ? known.study : about.study; guess(); draw();
  }
  function again() {
    res = readResults(raw, ans.tables, said); for (const x of res.tables) for (const r of x.results) for (const a of r.arms) if (a.ask && HARD.includes(a.ask.id)) { a.no = a.ask.id; delete a.ask; }
    text = findInText(pages, res, ans.text); for (const f of text) for (const a of f.arms) if (a.ask && HARD.includes(a.ask.id)) { a.no = a.ask.id; delete a.ask; } drop();
  }
  const drop = () => { for (const k of odd) { const r = get(k); if (r) for (const a of r.arms) if (!a.no) { delete a.ask; delete a.cell; a.no = 'other'; } } };
  // The groups of the paper: those of the tables whose results can be used, then those only the sentences name.
  const groups = () => { const m = new Map(); for (const a of [...res.tables.flatMap(x => x.results.flatMap(r => r.arms.filter(a => !a.no && !a.all))), ...text.flatMap(f => f.arms.filter(a => a.key && !a.no))]) m.set(a.key, { key: a.key, name: m.get(a.key)?.name || a.arm, n: (m.get(a.key)?.n || 0) + 1 }); const all = [...m.values()], big = Math.max(0, ...all.map(g => g.n)); return all.filter(g => g.n >= big / 6).sort((a, b) => b.n - a.n).slice(0, 6); };
  // The two groups go to the two arms of the table. A placebo or a control is the control; otherwise the order of the paper counts, and the person checks it.
  function guess() {
    const l = groups(), arms = p().arms, by = new Map(l.map(g => [g.key, arms.find(a => armKey(a.name) === g.key)?.id])), order = l.map(g => g.key).sort((a, b) => first(a) - first(b)), control = l.find(g => armOf(g.name) === 1 || /\b(?:control|placebo|sham|usual|standard)\b/i.test(g.name))?.key ?? (order.length === 2 ? order[1] : null);
    const free = arms.filter(a => ![...by.values()].includes(a.id)), ctl = free.find(a => armOf(a.name) === 1) || free[1];
    if (control && !by.get(control) && ctl) { by.set(control, ctl.id); free.splice(free.indexOf(ctl), 1); } let n = arms.length;
    for (const k of order) if (!by.get(k)) { const a = free.find(a => armOf(a.name) !== 1); if (a) { by.set(k, a.id); free.splice(free.indexOf(a), 1); } else by.set(k, `new:Arm ${++n}`); }
    map = Object.fromEntries(by);
  }
  const first = key => { for (const x of res.tables) for (const r of x.results) { const i = r.arms.findIndex(a => a.key === key); if (i >= 0) return i; } return 9; };

  // ---- what is listed
  const key = r => (r.table === undefined ? `s${text.indexOf(r)}` : `t${r.table}.${res.tables[r.table].results.indexOf(r)}`);
  const get = k => (k[0] === 's' ? text[+k.slice(1)] : (([a, b]) => res.tables[a]?.results[b])(k.slice(1).split('.')));
  const usable = r => r.arms.filter(a => !a.no && !a.all), can = r => usable(r).length > 0;
  const spotOf = (r, arms = r.arms) => {
    if (r.table !== undefined) return { page: r.page + 1, turn: pages[r.page].turn, boxes: arms.map(a => a.box) };
    const boxes = []; for (const a of arms) { let b = null; for (const c of r.at.slice(a.from, a.to)) { if (!c || c.page !== r.page) continue; if (b && Math.abs(b.y - c.y) < .5 * c.h && c.x > b.x - 1) { b.w = c.x + c.w - b.x; b.h = Math.max(b.h, c.h); } else boxes.push(b = { x: c.x, y: c.y, w: c.w, h: c.h }); } }
    return { page: r.page + 1, turn: pages[r.page].turn, boxes };
  };
  const near = (a, b) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
  const taken = r => { const l = table().marks(doc.id); return l.length > 0 && usable(r).some(a => { const s = spotOf(r, [a]), b = s.boxes[0]; return b && l.some(m => m.page === s.page && near(m, b)); }); };
  const counts = () => { const a = res.tables.reduce((n, x) => n + x.results.filter(can).length, 0), b = text.length; return { all: a + b, tables: a, text: b }; };

  // A result as it will be added: as the paper prints it, or converted when that is turned on (extract-page.js, auto).
  const shown = a => (!a.keep ? a : !table().auto() ? { ...a, no: undefined, needs: undefined, about: undefined, ...a.keep } : a.cell ? { ...a, cell: { ...a.cell, raw: a.keep.cell.raw } } : a);
  const numbersOf = c => (waiting(c) ? { ...c.raw, ...(c.n ? { n: c.n } : {}) } : c);

  // ---- drawing
  function draw() {
    if (!doc) return; const y = $('.rd-list')?.scrollTop || 0; drawn = table().auto();
    host.innerHTML = `<section class="card rd" aria-label="${T('What the paper reports')}">${pages ? listHTML() : `<p class="pd-busy" role="status">${T('Reading the paper: page {a} of {b}…', { a: Math.max(1, step), b: doc.pages })}</p>`}</section>`; const l = $('.rd-list'); if (l) l.scrollTop = y;
  }
  function listHTML() {
    const n = counts(), scan = pages.reduce((s, x) => s + x.chars, 0) < 200;
    if (scan) return `<h2>${T('This paper is a scan')}</h2><p class="hint">${T('Its pages are pictures, so there is no text to read. Type the numbers into your data below, or look for a copy with text you can select.')}</p>`;
    if (!n.all) return `<h2>${T('No results found')}</h2><p class="hint">${T('Pooled could not read a result in this paper. You can still click its numbers: choose a box in your data below, then click the number in the paper.')}</p>`;
    const news = text.filter(f => !f.inTable).length;
    return `${setupHTML()}<div class="cv-tabs rd-tabs" role="group" aria-label="${T('What to show')}">${TABS.map(([k, l]) => `<button type="button" data-rd="tab" data-k="${k}" aria-pressed="${tab === k}">${T(l)} <span>${n[k]}</span></button>`).join('')}</div>
      <p class="cv-note rd-check">${T('Pooled reads by fixed rules and can be wrong. Check each result against the paper before you add it.')}${cut ? ` ${T('Only the first {n} pages were read.', { n: pages.length })}` : ''}</p>
      <div class="rd-list" tabindex="-1">${tab !== 'text' ? res.tables.map((x, i) => tableHTML(x, i)).join('') : ''}${tab !== 'tables' && text.length ? `<div class="rd-h"><h3>${T('In the text')}</h3>${news && news < text.length ? `<label class="rd-only"><input type="checkbox" data-only${only ? ' checked' : ''}> ${T('Only those in no table ({n})', { n: news })}</label>` : ''}</div>${askHTML(textAsks(), 'text')}<ul class="rd-text">${text.filter(f => !only || !f.inTable).map(textHTML).join('')}</ul>` : ''}</div>`;
  }
  // The study this paper is, and which of its groups is which arm of the table.
  function setupHTML() {
    const l = groups(), arms = p().arms, more = Object.values(map).filter(x => x.startsWith('new:')), opts = v => `${arms.map(a => `<option value="${a.id}"${v === a.id ? ' selected' : ''}>${esc(armName(a))}</option>`).join('')}${[...new Set([...more, `new:Arm ${arms.length + 1}`])].map(x => `<option value="${esc(x)}"${v === x ? ' selected' : ''}>${esc(armName({ name: x.slice(4) }))}</option>`).join('')}<option value=""${v === '' ? ' selected' : ''}>${T('Leave out')}</option>`;
    return `<div class="rd-set"><div class="f"><label for="rd-study">${T('Study name')}</label><input id="rd-study" type="text" data-study autocomplete="off" value="${esc(study)}" list="ex-studies"></div>${l.map((g, i) => `<div class="f"><label for="rd-g${i}"><bdi>${esc(g.name)}</bdi></label><select id="rd-g${i}" data-group="${esc(g.key)}">${opts(map[g.key] ?? '')}</select></div>`).join('')}</div><div class="rd-auto"><label class="rd-only"><input type="checkbox" data-auto aria-describedby="rd-auto-h"${table().auto() ? ' checked' : ''}> ${T('Convert into mean and SD automatically')}</label><small class="cv-hint" id="rd-auto-h">${T(table().auto() ? 'A median, SE or CI is added as a mean and SD, and a percentage as a number of people. The printed numbers are kept too.' : 'Results are added as the paper prints them. You can convert them later in your data.')}</small></div>`;
  }
  const askHTML = (list, where) => list.map(a => `<div class="rd-ask" data-where="${where}">${box.ask(a)}</div>`).join('') + (Object.keys(where === 'text' ? ans.text : ans.tables[where] || {}).length || [...odd].some(k => (where === 'text' ? k[0] === 's' : k.startsWith(`t${where}.`))) ? `<p class="rd-again">${box.again({ x: 1 }).replace('<button', `<button data-where="${where}"`)}</p>` : '');
  const asksIn = arms => { const m = new Map(); for (const a of arms) if (a.ask && !m.has(a.ask.id)) m.set(a.ask.id, a.ask); return [...m.values()]; }, textAsks = () => asksIn(text.flatMap(f => f.arms));
  function tableHTML(x, i) {
    if (!x.results.some(can)) return ''; const heads = []; for (const r of x.results) for (const a of r.arms) if (!heads.some(h => h.key === a.key)) heads.push({ key: a.key, name: a.arm, n: a.nFrom ? '' : a.n });
    let group = null; const span = heads.length + 2;
    const rows = x.results.map(r => {
      const k = key(r), top = r.group && r.group !== group ? `<tr class="rd-g"><th scope="rowgroup" colspan="${span}"><bdi>${esc(r.group)}</bdi></th></tr>` : ''; group = r.group;
      return `${top}<tr data-key="${k}"${at === k ? ' class="on"' : ''}><th scope="row"><button class="rd-go" type="button" data-rd="show"><bdi>${esc((can(r) ? r.name : r.label) || '–')}</bdi>${r.time ? ` <small><bdi>${esc(r.time)}</bdi></small>` : ''}</button></th>${heads.map(h => { const a = r.arms.find(a => a.key === h.key); return `<td>${a ? `<bdi dir="ltr">${esc(a.pieces.map(q => q.text).join(' · '))}</bdi>` : ''}</td>`; }).join('')}<td class="rd-b">${can(r) ? addBtn(r) : ''}</td></tr>${form?.key === k ? `<tr class="rd-f"><td colspan="${span}">${formHTML(r)}</td></tr>` : ''}`;
    }).join('');
    return `<section class="rd-t"><h3><button class="rd-go" type="button" data-rd="page" data-p="${x.page}"><bdi>${esc(tidy(`${x.name}. ${x.title}`))}</bdi> <small>${T('p. {n}', { n: label(x.page) })}</small></button></h3>${askHTML(asksIn(x.results.flatMap(r => r.arms)), String(i))}
      <div class="table-wrap scroll"><table class="grid rd-grid"><thead><tr><th scope="col"></th>${heads.map(h => `<th scope="col"><bdi>${esc(h.name)}</bdi>${h.n ? ` <small>n = ${esc(h.n)}</small>` : ''}</th>`).join('')}<th><span class="sr">${T('Add')}</span></th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }
  const addBtn = r => { const done = taken(r), name = r.name || r.text || ''; return `<button class="btn sm${done ? ' quiet rd-done' : ''}" type="button" data-rd="add" aria-label="${esc(`${t(done ? 'Added' : 'Add')}: ${name.slice(0, 80)}`)}"${form?.key === key(r) ? ' aria-expanded="true"' : ''}>${done ? `<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.5l3 3 6-7"/></svg>${T('Added')}` : T('Add')}</button>`; };
  function textHTML(f) {
    const k = key(f); let s = '', i = Math.max(0, f.arms[0].from - 170); if (i) { const c = f.text.slice(i).search(/\s/); i += c + 1; s = '… '; } const end = Math.min(f.text.length, f.arms.at(-1).to + 150);
    for (const a of f.arms) { s += `${esc(f.text.slice(i, a.from))}<mark>${esc(a.text)}</mark>`; i = a.to; } s += esc(f.text.slice(i, end)) + (end < f.text.length ? ' …' : '');
    return `<li data-key="${k}"${at === k ? ' class="on"' : ''}><p><button class="rd-go" type="button" data-rd="show"><bdi>${s}</bdi></button></p><div class="rd-m"><small>${T('p. {n}', { n: label(f.page) })}</small>${f.inTable ? '' : `<em>${T('Not in a table')}</em>`}${f.section === 'discussion' ? `<em class="q" title="${T('It may be about another study.')}">${T('From the discussion')}</em>` : ''}${addBtn(f)}</div>${form?.key === k ? `<div class="rd-f">${formHTML(f)}</div>` : ''}</li>`;
  }

  // ---- adding
  const reread = (a, n) => ({ ...a.cell, ...(n ? { n } : {}) });
  // What the open form holds, worked out again each time from the result, so an answered question shows its numbers at once.
  function lines(r) { return usable(r).map(shown).map((a, i) => { const f = form.arms[i], to = f.to ?? map[a.key] ?? '', n = f.n ?? (a.cell?.n || a.n || ''); return { a, i, to, n, cell: a.cell ? { ...a.cell, ...(n ? { n } : {}) } : null }; }); }
  function open(r) {
    const same = p().outcomes.find(o => o.kind === r.kind && armKey(o.name) === armKey(r.name || '')); form = { key: key(r), arms: usable(r).map(() => ({})), outcome: same ? same.id : '', name: same ? same.name : r.name || '', time: r.time || '', clash: false, error: '' };
  }
  function formHTML(r) {
    const asks = asksIn(usable(r)); if (asks.length) return `<div class="rd-ask" data-where="${r.table ?? 'text'}">${box.ask(asks[0])}</div><div class="tools"><button class="btn sm quiet" type="button" data-rd="no">${T('Cancel')}</button></div>`;
    const outs = p().outcomes.filter(o => o.kind === r.kind), arms = p().arms, l = lines(r), ids = [...arms.map(a => [a.id, armName(a)]), ...[...new Set(Object.values(map).filter(x => x.startsWith('new:')))].map(x => [x, armName({ name: x.slice(4) })])];
    return `<div class="cv-row"><div class="f"><label for="rd-out">${T('Outcome')}</label>${outs.length ? `<select id="rd-out" data-f="outcome">${outs.map(o => `<option value="${o.id}"${form.outcome === o.id ? ' selected' : ''}>${esc(o.name)}</option>`).join('')}<option value=""${form.outcome ? '' : ' selected'}>${T('A new outcome')}</option></select>` : ''}${form.outcome ? '' : `<input id="rd-name" type="text" data-f="name" autocomplete="off" aria-label="${T('Outcome name')}" value="${esc(form.name)}">`}</div>
      <div class="f"><label for="rd-time">${T('Time point')}</label><input id="rd-time" type="text" data-f="time" autocomplete="off" value="${esc(form.time)}"></div></div>
      <ul class="rd-arms">${l.map(x => `<li><div class="f"><label for="rd-a${x.i}"><bdi>${x.a.arm ? esc(x.a.arm) : T('Which group is {x}?', { x: x.a.text })}</bdi></label><select id="rd-a${x.i}" data-arm="${x.i}"><option value="">${x.a.arm ? T('Leave out') : T('Choose')}</option>${ids.map(([v, s]) => `<option value="${esc(v)}"${x.to === v ? ' selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
        <div class="rd-v">${x.cell ? box.numbers(numbersOf(x.cell)) : ''}${x.a.how?.length ? `<p class="cv-hint">${x.a.how.map(([s, v]) => T(s, v)).join(' ')}</p>` : ''}${x.a.notes?.length ? box.notes(x.a.notes) : ''}${x.a.needs || !(x.a.cell?.n || (x.a.cell && x.a.n)) || x.a.nFrom ? `<div class="f"><label for="rd-n${x.i}">${T('n, the people in this arm')}</label><input id="rd-n${x.i}" type="text" inputmode="numeric" dir="ltr" data-n="${x.i}" autocomplete="off" value="${esc(x.n)}">${x.a.about ? `<small class="cv-hint">${T('By the percentage, about {n}.', { n: x.a.about })}</small>` : waiting(x.cell) && !x.a.nFrom ? `<small class="cv-hint">${T('You can leave this empty now. Converting needs it.')}</small>` : x.a.nFrom ? `<small class="cv-hint">${T('From {table}. Check that nobody is missing here.', { table: x.a.nFrom })}</small>` : ''}</div>` : ''}</div></li>`).join('')}</ul>${unread(r).map(a => `<p class="cv-note warn">${T('Pooled could not read “{x}” safely ({group}). Check it in the paper and type it in yourself.', { x: a.pieces ? a.pieces.map(q => q.text).join(' · ') : a.text, group: a.arm || '?' })}</p>`).join('')}
      <p class="cv-err" role="alert">${form.error ? T(form.error) : ''}</p>
      ${form.clash ? `<p class="cv-note warn">${T('This study already has other numbers for this outcome and time point.')}</p><div class="tools"><button class="btn sm primary" type="button" data-rd="replace">${T('Replace them')}</button><button class="btn sm" type="button" data-rd="row">${T('Add as another row')}</button><button class="btn sm quiet" type="button" data-rd="no">${T('Cancel')}</button></div>`
        : `<div class="tools"><button class="btn sm primary" type="button" data-rd="ok">${T('Add to your data')}</button><button class="btn sm quiet" type="button" data-rd="no">${T('Cancel')}</button></div>`}`;
  }
  // The number of people can change how a cell is worked out (an SE, a CI, a percentage), so it is read again with it.
  function numbers(x, r) { const n = tidy(x.n).replace(/[,\s]/g, ''); if (n && !(/^\d+$/.test(n) && +n > 0)) return { error: 'n has to be a whole number of people.' }; const c = shown(x.a.with(n)); return c.cell ? { cell: { ...c.cell, ...(n ? { n } : {}) }, how: c.how, by: c.by, skew: c.notes?.some(([k]) => k === 'skewed') ? 'yes' : '' } : { error: c.needs ? 'Type how many people are in each group.' : 'These numbers do not fit this many people. Check them against the paper.' }; }
  function add(r, as) {
    const l = lines(r).filter(x => x.to), name = tidy(form.outcome ? p().outcomes.find(o => o.id === form.outcome)?.name : form.name), fail = (error, s) => { form.error = error; draw(); $(s)?.focus(); return false; };
    if (!tidy(study)) return fail('Type the study’s name at the top of this list first.', '[data-study]'); if (!name) return fail('Give the outcome a name.', '[data-f="name"]');
    if (!l.length) return fail('Choose which group each result belongs to.', '[data-arm]'); if (new Set(l.map(x => x.to)).size < l.length) return fail('Two results cannot go to the same arm.', '[data-arm]');
    const got = l.map(x => numbers(x, r)), bad = got.findIndex(x => x.error); if (bad >= 0) return fail(got[bad].error, `[data-n="${l[bad].i}"]`);
    const x = r.table === undefined ? null : res.tables[r.table], place = x ? tidy(`${x.name}, ${r.label}`) : '', line = x ? null : quote(r), names = Object.fromEntries(l.filter(y => y.a.arm && armKey(y.a.arm) !== armKey(armOfTable(y.to))).map(y => [armName({ name: armOfTable(y.to) }), y.a.arm])), info = { [t('Country')]: '', ...Object.fromEntries(Object.entries(about.info).map(([k, v]) => [t(k), k === 'Design' && v ? t(v) : v])) };
    const cells = l.map((y, i) => { const s = spotOf(r, [y.a]), b = s.boxes[0], q = line ?? `${tidy([r.section && r.section !== r.name ? r.section : '', r.label].filter(Boolean).join(', '))}: ${y.a.text.replace(/ \| /g, ' · ')}`, nf = y.a.nFrom && y.n === y.a.n ? t('n from {table}', { table: y.a.nFrom }) : '';
      return { to: y.to, cell: got[i].cell, src: { quote: q, page: label(r.page), place, how: [...(got[i].how || []).map(([s, v]) => t(s, v)), nf].filter(Boolean).join(' '), by: got[i].by || '', skew: got[i].skew || '' }, mark: { doc: doc.id, name: doc.name, page: s.page, label: label(r.page), turn: s.turn || 0, x: b.x, y: b.y, w: b.w, h: b.h, place } }; });
    const out = table().add({ study: tidy(study), info: { ...info, ...names }, name, kind: r.kind, time: form.time, cells, as }); if (out.clash) { form.clash = true; draw(); $('[data-rd="replace"]')?.focus(); return false; }
    last = key(r); form = null; draw(); host.querySelector(`[data-key="${last}"] [data-rd="add"]`)?.focus({ preventScroll: true }); toast(t('Added to your data as {name}.', { name })); return true;
  }
  const armOfTable = id => { const a = p().arms.find(x => x.id === id); return a ? a.name : id.slice(4); };
  const quote = f => { const a = Math.max(0, f.arms[0].from - 160), b = Math.min(f.text.length, f.arms.at(-1).to + 100); return `${a ? '… ' : ''}${f.text.slice(a, b).trim()}${b < f.text.length ? ' …' : ''}`; };
  // One click is enough when nothing is open: every group and number is known, and the outcome is this study's own or already in the table.
  const unread = r => r.arms.filter(a => a.no && !a.all);
  const sure = r => { const l = lines(r), q = p(); return form.name && !asksIn(usable(r)).length && !unread(r).length && l.every(x => x.a.arm && x.cell?.n && !x.a.notes?.length && !x.a.nFrom && !x.a.how?.length) && l.every(x => x.to) && new Set(l.map(x => x.to)).size === l.length && (form.outcome || q.rows.every(y => !y.study || armKey(y.study) === armKey(study))); };

  const see = (r, go) => { at = key(r); show(spotOf(r), go); for (const el of host.querySelectorAll('[data-key]')) el.classList.toggle('on', el.dataset.key === at); };
  const ACT = {
    tab(b) { tab = b.dataset.k; form = null; draw(); $(`[data-k="${tab}"]`).focus(); $('.rd-list').scrollTop = 0; }, page(b) { show({ page: +b.dataset.p + 1, boxes: [] }, true); }, show(b) { see(get(b.closest('[data-key]').dataset.key), true); },
    add(b) { const k = b.closest('[data-key]').dataset.key, r = get(k); see(r); if (form?.key === k) { form = null; draw(); return $(`[data-key="${k}"] [data-rd="add"]`)?.focus(); } open(r); if (!taken(r) && sure(r)) { if (add(r)) return; } draw(); ($('.rd-f [data-ask]') || $('.rd-f input, .rd-f select'))?.focus({ preventScroll: true }); $('.rd-f')?.scrollIntoView({ block: 'nearest' }); },
    ok() { form.error = ''; add(get(form.key)); }, replace() { add(get(form.key), 'replace'); }, row() { add(get(form.key), 'row'); }, no() { const k = form.key; form = null; draw(); $(`[data-key="${k}"] [data-rd="add"]`)?.focus({ preventScroll: true }); },
  };
  host.addEventListener('click', e => {
    const q = e.target.closest('[data-ask], [data-act="paper-again"]'); if (q) {
      const w = q.closest('[data-where]').dataset.where, one = form && q.dataset.val === 'other' && q.closest('.rd-f'), mine = k => (w === 'text' ? k[0] === 's' : k.startsWith(`t${w}.`));
      if (one) { odd.add(form.key); toast(box.why('other')); }   // "Something else" is said of this result alone; the other answers count for the whole table
      else if (q.dataset.ask) (w === 'text' ? ans.text : ans.tables[w] ??= {})[q.dataset.ask] = q.dataset.val; else { if (w === 'text') ans.text = {}; else delete ans.tables[w]; odd = new Set([...odd].filter(k => !mine(k))); }
      const f = form; again(); form = f; if (form && !(get(form.key) && can(get(form.key)))) form = null; draw(); return ($('.rd-f [data-ask], .rd-f select, .rd-f input') || host.querySelector(`[data-where="${w}"]`) || $('.rd-list'))?.focus({ preventScroll: true });
    }
    const b = e.target.closest('[data-rd]'); if (b) ACT[b.dataset.rd](b);
  });
  host.addEventListener('input', e => { const d = e.target.dataset, v = e.target.value; if ('study' in d) study = v; if (!form) return; if (d.f && d.f !== 'outcome') { form[d.f] = v; form.clash = false; } if (d.n) { form.arms[d.n].n = v; const r = get(form.key), x = lines(r)[d.n], el = e.target.closest('.rd-v').querySelector('.pb-n'), g = numbers(x, r); if (g.cell) { const now = box.numbers(numbersOf(g.cell)); if (el) el.outerHTML = now; else e.target.closest('.rd-v').insertAdjacentHTML('afterbegin', now); } } });
  host.addEventListener('change', e => {
    const el = e.target, d = el.dataset; if ('auto' in d) { table().setAuto(el.checked); draw(); return $('[data-auto]').focus(); } if ('only' in d) { only = el.checked; draw(); return $('[data-only]').focus(); } if (d.group) { map[d.group] = el.value; if (form) draw(); return; }
    if (d.f === 'outcome') { form.outcome = el.value; form.clash = false; draw(); return $('#rd-out').focus(); }
    // With two groups, choosing one settles the other.
    if (d.arm) { const i = +d.arm, r = get(form.key), arms = usable(r); form.arms[i].to = el.value; form.clash = false; const o = 1 - i; if (arms.length === 2 && p().arms.length === 2 && el.value && !arms[o].arm && !form.arms[o].to) form.arms[o].to = p().arms.find(a => a.id !== el.value).id; draw(); $(`[data-arm="${i}"]`).focus(); }
  });
  host.addEventListener('keydown', e => { if (e.key === 'Escape' && form) { e.preventDefault(); ACT.no(); } if (e.key === 'Enter' && form && e.target.matches('.rd-f input') && !e.isComposing) { e.preventDefault(); ACT.ok(); } });

  return { start, step(n) { step = n; if (!pages) draw(); }, read, stop() { doc = pages = res = null; host.hidden = true; host.innerHTML = ''; }, redraw: draw, refresh() { if (doc && pages && (!form || drawn !== table().auto())) draw(); }, found: () => ({ res, text, study, map, about }) };
}
