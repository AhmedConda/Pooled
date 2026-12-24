// "Your own curve" on the graph reader: values typed or pasted, the Kaplan-Meier curve they make, and how it compares with the
// curve read off the study's figure. The sums are in own-curve.js. What is typed stays in this browser and is not part of a saved
// project, because it can be a list of patients.
import { read, boxes, readPatients, readRows, rowsFrom, curveOf, valueAt, compare, hazard, half, sure, ticks, draw } from './own-curve.js';
import { readAt, list, letter } from './graph.js';
import { svgToCanvas } from './raster.js';
import { UNITS, unitOf, ratio, write } from './time-unit.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Kept by figure; the key '' is the curve drawn without one. uid: the account they belong to. Values typed beside a figure before accounts had
// their own, or signed out, are found by whoever may open that figure, until they change them.
export const ownStore = (uid = '', base = 'pooled.own-curve') => {
  const mine = uid ? `${base}.${uid}` : base, all = n => { try { return JSON.parse(localStorage.getItem(n)) || {}; } catch { return {}; } };
  const set = (n, k, v) => { const a = all(n); if (v) a[k] = v; else delete a[k]; localStorage.setItem(n, JSON.stringify(a)); };
  return {
    get: k => all(mine)[k] || (k && all(base)[k]) || null, clear: () => localStorage.removeItem(mine),
    put(k, v) { try { set(mine, k, v); if (uid && k && all(base)[k]) set(base, k, null); return true; } catch { return false; } },
  };
};
const none = (n = 2) => ({ t: '', g: Array.from({ length: n }, () => ({ name: '', v: '' })) }), nobody = (n = 2) => Array.from({ length: n }, () => ({ name: '', e: '', c: '' })), blank = n => ({ how: 'points', rows: none(n), who: nobody(n), out: [], unit: '', at: '', match: {} });
const rowsOK = r => !!r && typeof r.t === 'string' && Array.isArray(r.g) && r.g.length > 0 && r.g.length <= MOST && r.g.every(g => typeof g?.name === 'string' && typeof g.v === 'string');
const whoOK = w => Array.isArray(w) && w.length > 0 && w.length <= MOST && w.every(g => ['name', 'e', 'c'].every(k => typeof g?.[k] === 'string'));
// What a table of patients had besides the times in the boxes.
const rest = r => ({ bad: r.bad, notes: r.notes }), pair = w => w.length < 2 ? [...w, ...nobody(1)] : w;
// Before there were boxes, survival was typed as one line for each time, and patients as one line for each.
const renew = o => {
  if (o && !rowsOK(o.rows)) { o.rows = rowsFrom(o.text?.points) || none(); if (o.how === 'points') o.out = []; }
  if (o && !whoOK(o.who)) { const old = String(o.text?.patients || ''), r = read(old); o.who = pair(r.groups.length ? boxes(r.groups) : [{ name: '', e: old.trim(), c: '' }]); o.came = rest(r); if (o.how === 'patients') o.out = []; }
  return o;
};
const sound = o => !!o && typeof o === 'object' && ['patients', 'points'].includes(o.how) && Array.isArray(o.out) && typeof o.unit === 'string' && typeof o.at === 'string' && !!o.match && typeof o.match === 'object';
const MOST = 8, HOW = {
  points: ['Survival at certain times', 'Type or paste each row, with spaces between the numbers. A whole table from Excel can go into the first box.', '0 12 24 36'],
  patients: ['Each patient', 'Type one number for each patient: how long after the start, with spaces between. The event is what the study counts, such as death. A table from Excel (group, time, 1 or 0) can go into any box.', ['6 7 10 13', '6 9 11 17']],
};
const BAD = { time: 'the time is not a number of 0 or more', event: 'the event has to be 1 or 0', percent: 'survival has to be between 0 and 100%' };
const ERROR = { long: 'This is too long. Use at most 400,000 characters.', columns: 'There are more than three columns. Add a first line that names them: group, time, event.', two: 'Each line needs a time, and 1 or 0 for the event.', groups: 'There are more than 8 groups. Is the first column a patient number? Leave it out, or add a first line that names the columns: group, time, event.', times: 'Type the times too, in the first row.', none: 'None of these values can be used.' };
// The leukaemia trial that most textbooks use to teach this curve: weeks in remission, where the event is a relapse.
const EXAMPLE = [{ name: '6-MP', e: '6 6 6 7 10 13 16 22 23', c: '6 9 10 11 17 19 20 25 32 32 34 35' }, { name: 'Placebo', e: '1 1 2 2 3 4 4 5 5 8 8 8 8 11 11 12 12 15 17 22 23', c: '' }];
const SOURCE = ['Freireich et al., Blood 1963;21:699-716', 'https://doi.org/10.1182/blood.V21.6.699.699'];

// el: an empty element. key: the figure's key, or ''. study: null when there is no figure, or a function giving { names, colors: chosen for its lines, curves: read off the figure or null, at: the times
// typed there, unit: of its time axis or '', up, main: its HR, pair }.
// move({ t, rows }): put numbers at risk into the boxes of the figure's hazard ratio.
// store: gives the ownStore of whoever is signed in now. What was typed goes to the one who typed it, also when they sign out at once.
export function initOwn({ el, key, t, save, copy, toast, store, study = null, move = null }) {
  const T = (s, v) => esc(t(s, v)), $ = s => el.querySelector(s), iso = s => `\u2068${s}\u2069`, short = x => String(Number(x.toPrecision(3))), pc = s => (100 * s).toFixed(1);
  let o = renew(store().get(key)); if (!sound(o)) o = blank(Math.min(MOST, study?.().names.length || 2)); let svg = '', eg = false, table = '', timer = 0;
  const has = o => [...o.who.flatMap(g => [g.e, g.c]), o.rows.t, ...o.rows.g.map(g => g.v)].some(x => x.trim()), groups = () => o.how === 'points' ? o.rows.g : o.who, group = j => S()?.names[j] || t('Group {letter}', { letter: letter(j) });
  let to = null; const keep = () => { clearTimeout(timer); to = store(); timer = setTimeout(flush, 300); }, flush = () => { clearTimeout(timer); if (!timer) return; timer = 0; const ok = to.put(key, has(o) ? o : null), e = $('.own-save'); if (e) e.textContent = ok ? '' : t('This browser could not keep these values. They are gone when you close the page.'); };
  const S = () => { const s = study?.(); return s?.curves.some(Boolean) ? s : null; };

  // o.unit is a key of time-unit.js. Before there was a choice it was typed by hand, so other words stay as one more choice.
  const mine = () => unitOf(o.unit) || o.unit.trim(), said = u => UNITS.includes(u) ? t(u) : u;
  const unitBox = () => `<select id="own-u" data-own-unit>${[['', t(study ? 'As in the figure' : 'No unit')], ...UNITS.map(u => [u, t(u)]), ...(mine() && !UNITS.includes(mine()) ? [[mine(), mine()]] : [])].map(([v, l]) => `<option value="${esc(v)}"${v === mine() ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  // Beside a figure everything is shown in the figure's unit. k: what your times are multiplied by to get there.
  function units(s) { const a = mine(), b = s?.unit || '', turn = UNITS.includes(a) && UNITS.includes(b) && a !== b; return { a, b, turn, k: turn ? ratio(a, b) : 1, unit: b || a }; }

  function form() {
    const alone = !study, [, hint, sample] = HOW[o.how], before = !alone && !has(o) ? renew(store().get('')) : null;
    el.innerHTML = `<h3>${T(alone ? 'Draw a Kaplan-Meier curve' : 'Compare with your own curve')}</h3><p class="cv-hint own-lead">${T(alone ? 'Type or paste your values to see their curve. To compare it with a study’s curve, open the picture of that figure and read its lines first.' : 'Type or paste your own values. Pooled draws their curve over the one it read from this figure, and shows how far apart they are.')}</p>
      <div class="seg own-how" role="group" aria-label="${T('What do you have?')}">${Object.entries(HOW).map(([k, [l]]) => `<button type="button" data-own="how" data-k="${k}" aria-pressed="${k === o.how}">${T(l)}</button>`).join('')}</div>
      <div class="f own-text"><b class="own-l">${T('Your values')}</b><small class="cv-hint" id="own-h">${T(hint)}</small><div class="own-rows">${o.how === 'points' ? rowBoxes(sample) : whoBoxes(sample)}</div>${groups().length < MOST ? `<div class="own-more"><button class="btn sm" type="button" data-own="more">${T('Add another group')}</button></div>` : ''}<small class="cv-err" id="own-e" role="status"></small><small class="cv-err own-save" role="status"></small></div>
      <div class="tools"><label class="btn file">${T('Open a CSV file')}<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" data-own-file></label>${alone ? `<button class="btn" type="button" data-own="example">${T('Example')}</button>` : ''}${sound(before) ? `<button class="btn" type="button" data-own="before">${T('Use the values I typed without a figure')}</button>` : ''}</div>
      <p class="cv-hint own-eg"></p>
      <div class="cv-row own-opts"><div class="f"><label for="own-u">${T('Unit of time')}</label>${unitBox()}</div>${alone ? `<div class="f"><label for="own-at">${T('Times to read')}</label><input id="own-at" type="text" dir="ltr" maxlength="200" autocomplete="off" data-own-in="at" value="${esc(o.at)}" aria-describedby="own-at-h own-at-e"><small class="cv-hint" id="own-at-h">${T('Such as 18. For more than one, put a space between them.')}</small><small class="cv-err" id="own-at-e"></small></div>` : ''}</div>
      <div class="own-out"></div>`; update();
  }

  const nameBox = (g, j) => `<input type="text" dir="auto" data-own-name="${j}" maxlength="80" autocomplete="off" aria-label="${T('Name of {letter}', { letter: letter(j) })}" value="${esc(g.name || group(j))}">`;
  const lessBox = j => groups().length > 1 ? `<button class="gr-x" type="button" data-own="less" data-j="${j}" aria-label="${T('Remove {letter}', { letter: letter(j) })}" title="${T('Remove {letter}', { letter: letter(j) })}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 3l8 8M11 3l-8 8"/></svg></button>` : '';
  // Each patient: for each group, the times with the event and the times without it.
  const whoBoxes = sample => o.who.map((g, j) => `<div class="own-arm" role="group" aria-label="${T('Group {letter}', { letter: letter(j) })}">${nameBox(g, j)}${lessBox(j)}${[['e', 'Had the event', 'When it happened'], ['c', 'Did not have the event', 'How long they were followed (censored)']].map(([k, l, what], i) => { const id = j || i ? `own-${k}${j}` : 'own-t'; return `<div><label for="${id}">${T(l)}<small>${T(what)}</small></label><textarea id="${id}" rows="2" dir="ltr" data-own-who="${j}" data-box="${k}" spellcheck="false" autocomplete="off" aria-describedby="own-h own-e" placeholder="${j ? '' : sample[i]}">${esc(g[k])}</textarea></div>`; }).join('')}<p class="cv-hint" data-own-say="${j}"></p></div>`).join('');
  // Survival at certain times: a row of times, then a row for each group.
  const rowBoxes = sample => {
    const box = (id, k, label, v, eg) => `<input ${id} type="text" dir="ltr" data-own-row="${k}" autocomplete="off" spellcheck="false" ${label} value="${esc(v)}" placeholder="${eg}">`;
    return `<div class="own-row"><label for="own-t">${T('Times')}</label>${box('id="own-t"', 't', 'aria-describedby="own-h own-e"', o.rows.t, sample)}<small class="cv-err" data-own-short="t"></small></div>${o.rows.g.map((g, j) => `<div class="own-row">${nameBox(g, j)}${box('', j, `aria-label="${T('Survival of {letter}, %', { letter: letter(j) })}" aria-describedby="own-s${j}"`, g.v, ['100 92 80 71', '100 91 76 60'][j] || '')}${lessBox(j)}<small class="cv-err" id="own-s${j}" data-own-short="${j}"></small></div>`).join('')}`;
  };

  // ---- everything that follows from the values
  function update() {
    const out = $('.own-out'); if (!out) return; const s = S(), alone = !study;
    const r = latest(), K = units(s), curves = r.groups.map(g => curveOf(K.k === 1 ? g : { ...g, rows: g.rows.map(x => ({ ...x, t: x.t * K.k })) }, o.how)), up = s ? s.up : r.notes.includes('up');
    for (const x of el.querySelectorAll('[data-own-short]')) { const j = x.dataset.ownShort, b = r.short?.find(b => String(b.g) === j), i = $(`[data-own-row="${j}"]`); x.textContent = b ? t('There are {a} times and {b} numbers here. Each time needs one.', b) : ''; if (b) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); }
    const e = $('#own-e'); e.textContent = r.error && r.error !== 'empty' ? t(ERROR[r.error]) : ''; if (e.textContent) $('#own-t').setAttribute('aria-invalid', 'true'); else $('#own-t').removeAttribute('aria-invalid');
    $('.own-eg').innerHTML = eg ? `${T('Weeks in remission in a trial of 42 patients with leukaemia. The event is a relapse.')} <a href="${SOURCE[1]}" target="_blank" rel="noopener" dir="ltr">${SOURCE[0]}</a>` : '';
    // What the numbers in the boxes say, in words.
    for (const x of el.querySelectorAll('[data-own-say]')) {
      const j = +x.dataset.ownSay, g = r.groups.find(g => g.g === j), own = K.a || K.b, long = v => iso(UNITS.includes(own) ? write(short(v), own) : short(v)), [a, b] = [1, 0].map(e => g?.rows.filter(y => y.e === e) || []);
      const s = !g ? '' : [t('Patients: {n}. With the event: {a}. Without it: {b}.', { n: g.rows.length, a: a.length, b: b.length }), ...(g !== r.groups[0] ? [] : [a[0] && t('Each {x} in the first box is one patient whose event came after {t}.', { x: iso(a[0].text), t: long(a[0].t) }), b[0] && t('Each {x} in the second box is one patient followed for {t} without the event.', { x: iso(b[0].text), t: long(b[0].t) })].filter(Boolean))].join(' '); if (x.textContent !== s) x.textContent = s;
    }
    const html = body(r, curves, s, up, alone, K); if (out.was !== html) { const f = out.contains(document.activeElement) ? document.activeElement.dataset : null, back = f && (f.match !== undefined ? `[data-match="${CSS.escape(f.match)}"]` : f.own ? `[data-own="${f.own}"]` : ''); out.innerHTML = out.was = html; if (back) (out.querySelector(back) || $('#own-t')).focus(); }
  }
  function body(r, curves, s, up, alone, K) {
    const { unit } = K, said1 = said(unit), clock = unit ? t('Time ({unit})', { unit: said1 }) : t('Time'), long = x => iso(UNITS.includes(unit) ? write(short(x), unit) : short(x));
    svg = table = ''; const parts = [], row = o.how === 'points', line = b => `<li>${b.name === undefined ? T(row ? 'Time {n}: {why}.' : 'Line {n}: {why}.', { n: b.line + 1, why: t(BAD[b.code]) }) : row ? T('{group}, value {n}: {why}.', { group: iso(b.name), n: b.line + 1, why: t(BAD[b.code]) }) : T('{group}: “{x}” is not a time of 0 or more.', { group: iso(b.name), x: iso(b.text) })}</li>`, unused = (says, l) => l.length ? `<div class="cv-note warn"><p>${T(says, { n: l.length })}</p><ul>${l.slice(0, 5).map(line).join('')}${l.length > 5 ? '<li>…</li>' : ''}</ul></div>` : '', word = x => iso(short(x));
    if (r.risk) parts.push(`<div class="cv-note warn own-risk"><p>${T('These look like numbers at risk, not survival. They also fall when people leave the study without the event, so dividing them by the starting number does not give survival.')} ${T(s && move ? 'The hazard ratio can use them as they are.' : 'To use them, open the picture of the study’s curves and read its lines. Then type them under “Numbers at risk”.')}</p>${s && move ? `<div class="tools"><button class="btn sm primary" type="button" data-own="risk">${T('Move them to the hazard ratio')}</button></div>` : ''}</div>`);
    else if (o.moved && row) parts.push(`<div class="cv-note own-risk"><p>${T('Your numbers are now under “Numbers at risk”, above.')}</p><div class="tools"><button class="btn sm" type="button" data-own="unmove">${T('Put them back here')}</button></div></div>`);
    // What does not fit comes first, and stays in until the person says otherwise.
    if (r.odd.length || r.out.length) parts.push(`<div class="own-odd"><h4>${T('Values that may not fit')}</h4><ul>${r.odd.slice(0, 20).map((x, i) => `<li><span>${x.code === 'far' ? T('{group}: the time {t} is far beyond the next one, {next}. Is it a slip?', { group: iso(x.name), t: word(x.t), next: word(x.next) }) : T('{group}: the survival at {t} does not fit with the values around it, because survival cannot rise.', { group: iso(x.name), t: word(x.t) })}</span><button class="btn sm" type="button" data-own="leave" data-i="${i}">${T('Leave it out')}</button></li>`).join('')}${r.out.map((x, i) => `<li class="off"><span>${T('{group}: a value is left out.', { group: iso(x.name) })} <bdi dir="ltr">${esc(x.text)}</bdi></span><button class="btn sm" type="button" data-own="back" data-i="${i}">${T('Put it back')}</button></li>`).join('')}</ul>${r.odd.length ? `<p class="cv-hint">${T('They are used until you leave them out. Check them against your source first.')}</p>` : ''}</div>`);
    const came = !row && o.came; parts.push(unused('These values are not used: {n}.', r.bad), unused('These lines are not used: {n}.', came?.bad || []));
    if (came?.notes?.includes('two')) parts.push(`<p class="cv-note">${T('The event is written as 1 and 2, so 2 is read as the event and 1 as leaving without it, as in R.')}</p>`);
    if (r.notes.includes('up')) parts.push(`<p class="cv-note">${T('These numbers go up, so they are read as the share with the event.')}</p>`);
    if (!curves.length) return parts.join('');
    if (K.turn) parts.push(`<p class="cv-note">${T('Your times are in {a} and the figure’s are in {b}. Yours are turned into {b} here, so that the two can be compared.', { a: iso(said(K.a)), b: iso(said(K.b)) })}</p>`);
    else if (s && K.a && !K.b) parts.push(`<p class="cv-note">${T('The figure has no unit of time yet, so its times are taken to be in {a} too. You can choose its unit beside “Times to read”.', { a: iso(said(K.a)) })}</p>`);

    // Which of your groups goes with which of the study's: the one chosen, else the same name, else the same place in the list.
    const low = x => x.trim().toLowerCase(), names = s?.names || [], to = curves.map((c, i) => { if (!s) return i; const k = low(c.name), m = o.match[k]; if (m === '') return null; if (Number.isInteger(m) && m < names.length) return m; const same = names.findIndex(n => low(n) === k); return same >= 0 ? same : curves.some(x => names.some(n => low(n) === low(x.name))) ? null : i < names.length ? i : null; });
    if (s) parts.push(`<div class="cv-row own-match">${curves.map((c, i) => `<div class="f"><label for="own-m${i}">${T('Compare {group} with', { group: iso(c.name) })}</label><select id="own-m${i}" data-match="${esc(low(c.name))}">${names.map((n, j) => `<option value="${j}"${to[i] === j ? ' selected' : ''}>${esc(`${letter(j)}: ${iso(n)}`)}</option>`).join('')}<option value=""${to[i] === null ? ' selected' : ''}>${T('None')}</option></select></div>`).join('')}</div>`);

    const free = [0, 1, 2, 3].filter(k => !to.includes(k)), shade = i => to[i] ?? free[i % Math.max(1, free.length)] ?? i, typed = list(alone ? o.at : s?.at), wrong = typed.some(x => x === null || x < 0), at = wrong ? [] : [...new Set(typed)].slice(0, 20), err = $('#own-at-e'); if (err) err.textContent = wrong ? t('Type the times as numbers, such as 18 or 6 18 30.') : '';
    const used = s ? names.map((n, j) => ({ c: s.curves[j], j, n })).filter(x => x.c && to.includes(x.j)) : [];
    svg = draw([...curves.map((c, i) => ({ c, own: true, k: shade(i), color: s?.colors?.[to[i]], label: s ? t('{group}, your values', { group: iso(c.name) }) : c.name })), ...used.map(x => ({ c: { ...x.c, exact: true }, own: false, k: x.j, color: s.colors?.[x.j], label: t('{group}, read from the figure', { group: iso(x.n) }) }))], { up, at, words: { y: t(up ? 'With the event (%)' : 'Survival (%)'), x: clock, risk: t('Number at risk') } });
    parts.push(`<figure class="plate own-plate" role="img" aria-label="${T(used.length ? 'Your curve and the study’s on the same axes' : 'Your Kaplan-Meier curve')}">${svg}</figure>${o.how === 'points' ? `<p class="cv-hint">${T('The dots are your values. Between them survival is not known, so the line only joins them.')}</p>` : ''}<div class="tools"><button class="btn" type="button" data-own="png">${T('Download the picture (PNG)')}</button><button class="btn" type="button" data-own="svg">${T('Download SVG')}</button></div>`);

    // ---- the numbers
    const show = x => pc(up ? 1 - x : x), head = l => `<thead><tr>${l.map(x => `<th scope="col">${x === 'Time' ? esc(clock) : T(x)}</th>`).join('')}</tr></thead>`, wrap = x => `<div class="table-wrap scroll">${x}</div>`, last = Math.max(...curves.map(c => c.end)), signed = d => { const x = pc(Math.abs(d)); return `${x === '0.0' ? '' : d > 0 ? '+' : '−'}${x}`; };
    const times = at.length ? at : o.how === 'points' ? [...new Set(curves.flatMap(c => c.t.slice(1)))].sort((a, b) => a - b).slice(0, 20) : ticks(last).slice(1).filter(x => x <= last), lines = [], pairs = curves.map((c, i) => ({ c, i, study: s && to[i] !== null ? s.curves[to[i]] : null }));
    const ci = c => o.how === 'patients' && !s ? x => { const a = sure(c, x); return a?.lower ? (up ? [1 - a.upper, 1 - a.lower] : [a.lower, a.upper]).map(pc).join('–') : '–'; } : null;
    if (times.length) {
      const cols = ['Time', 'Group', ...(s ? ['Your curve', 'The study’s curve', 'Difference'] : [up ? 'With the event, %' : 'Survival, %', ...(o.how === 'patients' ? ['95% CI', 'At risk'] : [])])], rows = [];
      for (const x of times) pairs.forEach(({ c, study: z }, i) => {
        const v = valueAt(c, x), w = z && x <= z.end * 1.01 ? readAt(z, x) : null, mine = !v ? '–' : v.from !== undefined ? [show(v.to), show(v.from)].sort((a, b) => a - b).join('–') : show(v.s);
        const d = !v || w === null ? '–' : v.from !== undefined ? w > v.from + .005 ? signed(up ? w - v.from : v.from - w) : w < v.to - .005 ? signed(up ? w - v.to : v.to - w) : t('Fits') : signed(up ? w - v.s : v.s - w);
        rows.push([i ? null : short(x), c.name, mine, ...(s ? [w === null ? '–' : show(w), d] : o.how === 'patients' ? [v ? ci(c)(x) : '–', v ? String(sure(c, x).risk) : '–'] : [])]); lines.push([short(x), c.name, ...rows.at(-1).slice(2)]);
      });
      table = [cols.map(x => x === 'Time' ? clock : t(x)), ...lines].map(l => l.join('\t')).join('\n');
      parts.push(`<h4>${T(s ? 'The two curves at the same times' : 'Your curve at these times')}</h4>${wrap(`<table class="data own-table">${head(cols)}<tbody>${rows.map(l => `<tr>${l[0] === null ? '' : `<th scope="row" rowspan="${pairs.length}" dir="ltr">${l[0]}</th>`}<td><bdi>${esc(l[1])}</bdi></td>${l.slice(2).map(x => `<td><bdi dir="ltr">${esc(x)}</bdi></td>`).join('')}</tr>`).join('')}</tbody></table>`)}${s ? `<p class="cv-hint">${T('In %, and the difference in percentage points. A plus means your curve is higher.')}${at.length ? '' : ` ${T(up ? 'To choose the times, type them under “Events by any time”.' : 'To choose the times, type them under “Survival at any time”.')}`}</p>` : ''}<div class="tools"><button class="btn" type="button" data-own="copy">${T('Copy the table')}</button></div>`);
    }
    if (s) {
      const far = pairs.filter(x => x.study).map(x => ({ ...x, d: compare(x.c, x.study) })).filter(x => x.d);
      if (far.length) parts.push(`<div class="own-far">${far.map(({ c, d }) => `<p><b><bdi>${esc(c.name)}</bdi></b> ${T('Furthest apart: {d} points, at {t}. On average: {m} points.', { d: iso(pc(Math.abs(d.most.d))), t: long(d.most.t), m: iso(pc(d.mean)) })}</p>`).join('')}<p class="cv-hint">${T(o.how === 'points' ? 'Compared at the times you gave, up to where the study’s curve ends.' : 'Compared up to where the shorter curve ends. A drop that is early or late by less than 1% of that time is not counted as a gap.')}</p></div>`);
    }
    if (o.how === 'patients') {
      const [a, b] = s ? s.pair.map(j => curves[to.indexOf(j)]) : curves.length === 2 ? curves : [], h = hazard(a, b), say = m => `${m.hr.toFixed(2)} (${m.lower.toFixed(2)}–${m.upper.toFixed(2)})`, mid = curves.map(half);
      parts.push(wrap(`<table class="data own-who">${head(['Group', 'Patients', 'Events', 'Left without the event', 'Median time to the event'])}<tbody>${curves.map((c, i) => `<tr><th scope="row"><bdi>${esc(c.name)}</bdi></th><td>${c.n}</td><td>${c.events}</td><td>${c.n - c.events}</td><td>${mid[i] === null ? T('Not reached') : esc(long(mid[i]))}</td></tr>`).join('')}</tbody></table>`));
      if (h) parts.push(`<p class="own-hr">${T('HR of {a} against {b}, from your patients:', { a: iso(a.name), b: iso(b.name) })} <b dir="ltr">${say(h)}</b>${s?.main ? `<br>${T('From the study’s figure:')} <b dir="ltr">${say(s.main)}</b>` : ''}</p>`);
      const few = curves.map(c => ({ c, t: ticks(c.end).concat(c.end).find(x => c.time.filter(v => v >= x).length < .1 * c.n) })).filter(x => x.c.n >= 10 && x.t < x.c.end); for (const { c, t: x } of few) parts.push(`<p class="cv-note">${T('{group}: from {t} on, fewer than one in ten patients are still followed. The end of this curve rests on few people.', { group: iso(c.name), t: long(x) })}</p>`);
    }
    return parts.join('');
  }

  // ---- events
  function latest() { const names = Array.from({ length: MOST }, (_, j) => group(j)); return o.how === 'points' ? readRows(o.rows, { out: o.out, names }) : readPatients(o.who, { out: o.out, names }); }
  // One group goes into the boxes it was meant for, a table with more takes the place of them all.
  const patients = (r, j) => { const g = boxes(r.groups); if (g.length > 1) o.who = g; else o.who[j] = { ...g[0], name: g[0].name || o.who[j].name }; o.came = rest(r); o.out = []; eg = false; keep(); form(); };
  const rows = r => { o.rows = { ...r, g: r.g.slice(0, MOST) }; while (o.rows.g.length < 2) o.rows.g.push({ name: '', v: '' }); o.out = []; eg = false; keep(); form(); };
  const first = j => $(`[data-own-row="${j}"],[data-own-who="${j}"]`);
  const ACT = {
    how(b) { o.how = b.dataset.k; o.out = []; eg = false; keep(); form(); $(`[data-own="how"][data-k="${o.how}"]`).focus(); },
    example() { o.how = 'patients'; o.who = structuredClone(EXAMPLE); o.came = null; o.out = []; o.unit = 'weeks'; eg = true; keep(); form(); $('[data-own="example"]').focus(); },
    before() { const x = renew(store().get('')); o = { ...blank(), ...structuredClone(x), match: {} }; keep(); form(); $('#own-t').focus(); },
    leave(b) { const x = latest().odd[+b.dataset.i]; o.out.push({ line: x.line, text: x.text, g: x.g, e: x.e }); keep(); update(); }, back(b) { const x = latest().out[+b.dataset.i]; o.out = o.out.filter(y => y.line !== x.line || y.g !== x.g || y.e !== x.e); keep(); update(); },
    more() { groups().push(o.how === 'points' ? { name: '', v: '' } : nobody(1)[0]); keep(); form(); first(groups().length - 1).focus(); },
    less(b) { const j = +b.dataset.j; groups().splice(j, 1); o.out = []; keep(); form(); first(Math.min(j, groups().length - 1)).focus(); },
    risk() { const { t: at, rows: l } = latest().risk, { k } = units(S()); o.moved = o.rows; o.rows = { t: '', g: o.rows.g.map(g => ({ name: g.name, v: '' })) }; o.out = []; keep(); form(); move({ t: at.map(x => Number((x * k).toPrecision(6))), rows: l }); },
    unmove() { o.rows = o.moved; o.moved = null; keep(); form(); $('#own-t').focus(); },
    copy: () => copy(table), svg: () => save('pooled-kaplan-meier.svg', svg, 'image/svg+xml'),
    async png() { const now = svg, h = Number(/viewBox="0 0 760 ([\d.]+)"/.exec(now)[1]); try { const c = await svgToCanvas(now, 2280, 3 * h), blob = await new Promise(ok => c.toBlob(ok, 'image/png')); save('pooled-kaplan-meier.png', blob, 'image/png'); } catch { toast(t('The picture could not be made. Download the SVG instead.')); } },
  };
  el.onclick = e => { const b = e.target.closest('[data-own]'); if (b) { e.stopPropagation(); ACT[b.dataset.own](b); } };
  el.oninput = e => { const d = e.target.dataset; if (d.ownRow !== undefined || d.ownName !== undefined || d.ownWho !== undefined) { e.stopPropagation(); if (d.ownName !== undefined) groups()[+d.ownName].name = e.target.value; else { if (d.ownWho !== undefined) { o.who[+d.ownWho][d.box] = e.target.value; o.came = null; eg = false; } else if (d.ownRow === 't') o.rows.t = e.target.value; else o.rows.g[+d.ownRow].v = e.target.value; o.out = []; o.moved = null; } keep(); update(); } else if (d.ownIn) { e.stopPropagation(); o[d.ownIn] = e.target.value; keep(); update(); } };
  el.onchange = async e => {
    e.stopPropagation(); const d = e.target.dataset; if ('ownUnit' in d) { o.unit = e.target.value; keep(); return update(); } if (d.match !== undefined) { o.match[d.match] = e.target.value === '' ? '' : +e.target.value; keep(); return update(); }
    if ('ownFile' in d) { const f = e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 4e6) return toast(t(ERROR.long)); const v = await f.text(); if (o.how === 'patients') { const r = read(v); return r.groups.length ? patients(r, 0) : toast(t(ERROR[r.error] || ERROR.none)); } const r = rowsFrom(v); if (r) rows(r); else toast(t('This is not a table of times and survival.')); }
  };
  // A box holds one row. What is pasted from a sheet can be a whole table, or a row or column of cells.
  el.onpaste = e => {
    const { ownRow: k, ownWho: w } = e.target.dataset, v = e.clipboardData?.getData('text/plain') || ''; if (k === undefined && w === undefined || !/[\t\n]/.test(v.trim())) return; e.stopPropagation();
    if (w !== undefined) {
      // Times alone go into the box. With 1 or 0 beside them they are a table of patients.
      const lines = v.trim().split(/\r?\n/), r = lines.length > 1 && lines.some(l => /\S[\t;, ]+\S/.test(l)) ? read(v) : null; if (!r) return;
      if (r.groups.length && (v.includes('\t') || r.bad.length < lines.length / 2)) { e.preventDefault(); patients(r, +w); $('#own-t').focus(); } else if (v.includes('\t') && ERROR[r.error]) { e.preventDefault(); toast(t(ERROR[r.error])); } return;
    }
    e.preventDefault();
    const all = v.replace(/[\r\n]+$/, '').split(/\r?\n/).map(l => l.split('\t').map(x => x.trim())), table = all.length > 1 && all.some(l => l.filter(Boolean).length > 1) && k === 't' ? rowsFrom(v) : null; if (table) return rows(table), $('#own-t').focus();
    const one = all.flat(), name = one.length > 1 && /\p{L}/u.test(one[0]) ? one.shift() : '', i = e.target; i.value = one.map(x => x.replace(/\s+/g, '') || '-').join(' '); if (name && k !== 't') { o.rows.g[+k].name = name; $(`[data-own-name="${k}"]`).value = name; } i.dispatchEvent(new Event('input', { bubbles: true }));
  };
  addEventListener('pagehide', flush); form();
  return { update, redraw: form, flush };
}
