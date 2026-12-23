// Comparing two people's extraction tables: choose them, say which names are the same, settle each difference, and take the
// agreed table. Everything stays in this browser, and neither table is changed. The comparison itself is in compare.js.
import { compare, agreed, unsettled, settled, ownWrong } from './compare.js';
import { tableFile, readTable, sizeOf, WHY } from './table-file.js';
import { today } from './extract.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const LABEL = { mean: 'Mean', sd: 'SD', n: 'n', event: 'Events', lower: 'Lower 95% CI', upper: 'Upper 95% CI', min: 'Lowest possible score', max: 'Highest possible score' }, STEP = 200, HERE = 'The table open here';
const ASKS = { arm: 'Arm', outcome: 'Outcome', study: 'Study', row: 'Time point' }, fresh = () => ({ sides: [null, null], links: {}, choices: {} });

// save(name, text): download a file. table(): { read(), replace(p) }, the extraction table. projects(): { list(), table(id) } when signed in, else null.
export function initCompare({ host, t, toast, go, save, store, table, projects }) {
  const T = (s, v) => esc(t(s, v)), B = s => `<bdi${/\p{L}/u.test(s) ? '' : ' dir="ltr"'}>${esc(s)}</bdi>`, $ = s => host.querySelector(s);
  let st = fresh(), errors = ['', ''], mine = null, shown = STEP, asking = false, all = false, r = null, room = true;
  try { const old = store.read(); if (Array.isArray(old?.sides)) { st = { ...fresh(), ...old }; st.sides = [0, 1].map(i => { const s = old.sides[i]; return s ? { title: String(s.title), table: readTable(s.table) } : null; }); } } catch { st = fresh(); }
  const keep = () => { try { store.write({ ...st, sides: st.sides.map(s => s && { title: s.title, table: tableFile(s.table) }) }); room = true; } catch { room = false; } const el = $('.cp-save'); if (el) el.textContent = room ? '' : t('This browser has no room to keep the comparison. Finish it before you close the page.'); };
  const title = i => st.sides[i].title.trim() || t('Table {n}', { n: i + 1 }), size = p => { const n = sizeOf(p); return [['Studies', n.studies], ['Outcomes', n.outcomes], ['Numbers', n.numbers]].map(([l, k]) => `${T(l)}: <bdi>${k}</bdi>`).join(' · '); };
  const units = () => [...r.units, ...r.others].filter(u => u.is !== 'same'), left = () => unsettled(r, st.choices).length, open = () => r.questions.filter(q => q.open).length;

  // ---- choosing the two tables
  const sideHTML = i => {
    const s = st.sides[i], id = `cp-${i}`;
    return `<section class="cp-side" data-side="${i}" aria-labelledby="${id}-h"><h2 id="${id}-h">${T(i ? 'Second table' : 'First table')}</h2>${s ? `<div class="f"><label for="${id}-t">${T('Name of this table')}</label><input id="${id}-t" type="text" data-title maxlength="80" autocomplete="off" value="${esc(s.title)}"></div><p class="hint">${B(s.title)} · ${size(s.table)}</p><button class="btn sm quiet" type="button" data-act="other">${T('Choose another table')}</button>`
      : `<div class="tools"><button class="btn sm" type="button" data-act="here">${T('Use the table open here')}</button><label class="btn sm cp-file">${T('Open a table file')}<input class="sr" type="file" accept=".json,application/json"></label></div>${
        mine?.length ? `<div class="f"><label for="${id}-s">${T('Or one of your saved projects')}</label><select id="${id}-s" data-saved><option value="">${T('Choose')}</option>${mine.map(x => `<option value="${esc(x.id)}">${esc(x.title)}</option>`).join('')}</select></div>` : ''}<p class="cv-err" role="alert">${esc(errors[i])}</p>`}</section>`;
  };

  // ---- names that may be the same
  const nth = (name, n) => `${name || t('No time point')}${n ? ` (${n})` : ''}`;
  const askHTML = (q, i) => `<li><div class="f"><label for="cp-q${i}">${T(ASKS[q.kind])}: ${B(nth(q.a, q.n))}${q.where ? ` <span>${B(q.where)}</span>` : ''}</label><select id="cp-q${i}" data-ask="${esc(q.id)}"><option value="">${T('Choose')}</option>${[...q.options].sort((x, y) => q.likely.includes(y.id) - q.likely.includes(x.id)).map(o => `<option value="${esc(o.id)}"${o.id === q.answer ? ' selected' : ''}>${esc(nth(o.name, o.n))}</option>`).join('')}<option value="-"${q.answer === '-' ? ' selected' : ''}>${T('Not in the other table')}</option></select></div></li>`;
  function namesHTML() {
    const must = r.questions.filter(q => q.open || (q.answer && q.likely.length)), rest = r.questions.filter(q => !must.includes(q)), n = open(); if (!r.questions.length) return '';
    return `<section class="cp-names" aria-labelledby="cp-n"><h2 id="cp-n">${T('Match the names')}</h2><p class="hint">${must.length ? T('These names in {a} have no exact match in {b}. Choose what each one is there.', { a: title(0), b: title(1) }) : T('Every name that looks alike is matched.')}</p>${must.length ? `<ul class="cp-asks">${must.map(askHTML).join('')}</ul>` : ''}${n ? `<p class="cv-note warn">${T('Still to match: {n}. Their numbers count as missing from the other table until you choose.', { n })}</p>` : ''}${
      rest.length ? `<details class="cv-why"${all ? ' open' : ''} data-rest><summary>${T('Names only in the first table: {n}', { n: rest.length })}</summary><ul class="cp-asks">${rest.map((q, i) => askHTML(q, must.length + i)).join('')}</ul></details>` : ''}</section>`;
  }

  // ---- the differences
  const from = s => { const at = s && [s.page && t('p. {n}', { n: s.page }), s.place].filter(Boolean).join(', '); return s && (at || s.quote || s.how) ? `<small>${[at && B(at), s.quote && `“${B(s.quote)}”`, s.how && B(s.how)].filter(Boolean).join('<br>')}</small>` : `<small>${T('No source recorded')}</small>`; };
  const nameOf = u => (u.type === 'num' && u.key === 'est' ? u.sm : LABEL[u.key] && u.type !== 'info' ? t(LABEL[u.key]) : u.key);
  const unitHTML = (u, i) => {
    const c = st.choices[u.id] || {}, about = [u.study || (u.type === 'num' ? t('No study name') : ''), u.outcome, u.time, u.vs ? t('{e} vs {c}', { e: u.arm, c: u.vs }) : u.arm].filter(Boolean), bad = c.pick === 'own' && ownWrong(u, c.v);
    const pick = (v, label, more = '') => `<label class="cp-pick"><input type="radio" name="cp-u${i}" value="${v}"${c.pick === v ? ' checked' : ''}><span>${label}${more}</span></label>`;
    const side = (k, n) => (u[k] ? pick(k, `<b>${B(u[k])}</b> <span class="cp-who">${B(title(n))}</span>`, u.type === 'num' ? from(k === 'a' ? u.srcA : u.srcB) : '') : '');
    return `<li><fieldset class="cp-unit${settled(u, c) ? ' ok' : ''}" data-unit="${esc(u.id)}"><legend><b>${B(nameOf(u))}</b> ${about.map(B).join(' · ')}</legend><div class="cp-picks">${side('a', 0)}${side('b', 1)}${pick('own', T('Another value'))}${pick('none', T('Leave it out'))}</div><div class="cv-row"><div class="f cp-own"${c.pick === 'own' ? '' : ' hidden'}><label for="cp-v${i}">${T('Agreed value')}</label><input id="cp-v${i}" type="text" data-own autocomplete="off"${u.type === 'info' ? '' : ' dir="ltr"'} value="${esc(c.v)}"><span class="cv-err" role="status">${bad ? T(...bad) : ''}</span></div>${
      u.type === 'num' ? `<div class="f"><label for="cp-w${i}">${T('Reason (optional)')}</label><input id="cp-w${i}" type="text" data-why maxlength="500" autocomplete="off" value="${esc(c.why)}"></div>` : ''}</div></fieldset></li>`;
  };
  const countsHTML = () => { const c = r.counts, d = r.others.filter(u => u.is !== 'same').length; return `<dl class="ex-dl cp-counts"><div><dt>${T('The same')}</dt><dd>${T('{k} of {n} numbers that both tables have', { k: c.same, n: c.both })}${c.both ? ` (<bdi>${Math.floor(1000 * c.same / c.both) / 10}%</bdi>)` : ''}</dd></div><div><dt>${T('Different')}</dt><dd>${c.differ}</dd></div>${[['a', 0], ['b', 1]].map(([k, i]) => `<div><dt>${t('Only in {name}', { name: '\u0000' }).split('\u0000').map(esc).join(B(title(i)))}</dt><dd>${c[k]}</dd></div>`).join('')}${d ? `<div><dt>${T('Different study details and scales')}</dt><dd>${d}</dd></div>` : ''}</dl>`; };
  const doneText = () => { if (open()) return t('Match the names first.'); const n = units().length; return n ? t('{k} of {n} settled', { k: n - left(), n }) : t('Nothing differs.'); };
  function diffHTML() {
    const l = units(), only = k => l.filter(u => u.is === k && !settled(u, st.choices[u.id])).length;
    return `<section aria-labelledby="cp-d"><h2 id="cp-d">${T('Agreement')}</h2>${countsHTML()}${l.length && !open() ? `<h2>${T('Settle each difference')}</h2><p class="hint">${T('Look at the paper together, then choose the right value. Nothing is chosen for you.')}</p>${only('a') || only('b') ? `<div class="tools">${[['a', 0], ['b', 1]].filter(([k]) => only(k)).map(([k, i]) => `<button class="btn sm" type="button" data-act="all-${k}">${T('Take everything only {name} has ({n})', { name: title(i), n: only(k) })}</button>`).join('')}</div>` : ''}<ol class="cp-list">${l.slice(0, shown).map(unitHTML).join('')}</ol>${l.length > shown ? `<button class="btn sm" type="button" data-act="more">${T('Show more ({n})', { n: l.length - shown })}</button>` : ''}` : ''}</section>`;
  }
  const endHTML = () => { const off = open() || left() || !(r.units.length || r.others.length) ? ' disabled' : ''; return `<section class="cp-end" aria-labelledby="cp-e"><h2 id="cp-e">${T('The agreed table')}</h2><p class="cp-done" role="status">${esc(doneText())}</p>${
    asking ? `<div class="xp-ask" role="alert"><p>${T('The agreed table takes the place of the table open here. Undo there brings it back, until you leave the page.')}</p><div class="tools"><button class="btn sm primary" type="button" data-act="open-yes">${T('Replace it')}</button><button class="btn sm" type="button" data-act="keep-here">${T('Download the one open here first')}</button><button class="btn sm quiet" type="button" data-act="open-no">${T('Cancel')}</button></div></div>`
      : `<div class="tools"><button class="btn primary" type="button" data-act="open"${off}>${T('Open the agreed table')}</button><button class="btn" type="button" data-act="save"${off}>${T('Download it')}</button></div><p class="hint">${T('It keeps the sources of both tables and writes each decision next to its number. Your two tables stay as they are.')}</p>`}</section>`; };

  // ---- drawing
  const at = () => { const e = document.activeElement; if (!host.contains(e)) return null; const u = e.closest('[data-unit]'), s = e.closest('[data-side]'); return e.dataset.ask ? `[data-ask="${CSS.escape(e.dataset.ask)}"]` : u ? `[data-unit="${CSS.escape(u.dataset.unit)}"] ${e.value && e.type === 'radio' ? `[value="${e.value}"]` : 'input'}` : e.dataset.act ? `${s ? `[data-side="${s.dataset.side}"] ` : ''}[data-act="${e.dataset.act}"]` : e.id ? `#${e.id}` : null; };
  function draw(to = at()) {
    r = st.sides.every(Boolean) ? compare(st.sides[0].table, st.sides[1].table, st.links) : null;
    host.innerHTML = `<div class="cp"><p class="hint">${T('Two people extract the same studies, each in a table of their own. Pooled shows where they agree and where they differ, and you settle each difference. To share a table, choose Download under it, then Table file.')}</p><p class="cp-save cv-err" role="status">${room ? '' : T('This browser has no room to keep the comparison. Finish it before you close the page.')}</p><div class="cp-sides">${sideHTML(0)}${sideHTML(1)}</div>${r ? namesHTML() + diffHTML() + endHTML() : ''}${st.sides.some(Boolean) ? `<button class="btn sm quiet" type="button" data-act="restart">${T('Start again')}</button>` : ''}</div>`;
    if (to) $(to)?.focus();
  }
  // Only what a choice changes, so that typing is never interrupted.
  function paint(box) {
    const u = units().find(x => x.id === box.dataset.unit), c = st.choices[u.id] || {}, bad = c.pick === 'own' && ownWrong(u, c.v); box.classList.toggle('ok', settled(u, c)); box.querySelector('.cp-own').hidden = c.pick !== 'own'; box.querySelector('.cv-err').textContent = bad ? t(...bad) : '';
    $('.cp-done').textContent = doneText(); const off = !!(open() || left()); for (const a of ['open', 'save']) { const b = $(`[data-act="${a}"]`); if (b) b.disabled = off; }
  }
  function use(i, name, p) { errors[i] = ''; st.sides[i] = { title: name.slice(0, 80), table: readTable(tableFile(p)) }; st.links = {}; st.choices = {}; asking = false; shown = STEP; keep(); draw(`[data-side="${i}"] [data-title]`); }
  const fail = (i, e, to) => { errors[i] = t(WHY[e?.why] || 'This could not be opened. Check your connection and try again.'); draw(`[data-side="${i}"] ${to}`); };
  const result = () => agreed(st.sides[0].table, st.sides[1].table, st.links, st.choices, { titles: [title(0), title(1)], today: today(), t });
  const full = p => p.rows.length || p.studies.length || p.outcomes.length;
  const finish = async () => { const p = result(); (await table()).replace(p); asking = false; draw(null); go('convert/table'); toast(t('The agreed table is open. Undo brings back the one before.')); };

  const ACT = {
    async here(i) { const p = (await table()).read(); if (!full(p)) { errors[i] = t('The table open here is empty.'); return draw(); } try { use(i, t(HERE), p); } catch (e) { fail(i, e, '[data-act="here"]'); } },
    other(i) { st.sides[i] = null; st.links = {}; st.choices = {}; asking = false; keep(); draw(`[data-side="${i}"] [data-act="here"]`); },
    'all-a': () => take('a'), 'all-b': () => take('b'), more() { const n = shown; shown += STEP; draw(null); host.querySelectorAll('[data-unit]')[n]?.querySelector('input')?.focus(); },
    save() { save(`pooled-agreed-table-${today()}.json`, tableFile(result()), 'application/json'); }, async open() { if (!full((await table()).read())) return finish(); asking = true; draw('[data-act="open-yes"]'); },
    'open-no'() { asking = false; draw('[data-act="open"]'); }, 'open-yes': finish, async 'keep-here'() { save(`pooled-table-${today()}.json`, tableFile((await table()).read()), 'application/json'); },
    restart() { const was = st; st = fresh(); errors = ['', '']; asking = false; shown = STEP; keep(); draw('[data-side="0"] [data-act="here"]'); toast(t('Comparison cleared'), { label: t('Undo'), fn: () => { st = was; keep(); draw(); } }); },
  };
  function take(k) { for (const u of units()) if (u.is === k && !settled(u, st.choices[u.id])) st.choices[u.id] = { ...st.choices[u.id], pick: k }; keep(); draw('[data-act="open"]:not([disabled])'); }

  host.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act]?.(Number(b.closest('[data-side]')?.dataset.side ?? 0)); });
  host.addEventListener('toggle', e => { if (e.target.matches?.('[data-rest]')) all = e.target.open; }, true);
  host.addEventListener('input', e => {
    const el = e.target, box = el.closest('[data-unit]'), side = el.closest('[data-side]');
    if (box) { const c = st.choices[box.dataset.unit] ??= {}; if (el.matches('[data-own]')) c.v = el.value; else if (el.matches('[data-why]')) c.why = el.value; else return; keep(); paint(box); } else if (el.matches('[data-title]')) { st.sides[side.dataset.side].title = el.value; keep(); }
  });
  host.addEventListener('change', async e => {
    const el = e.target, box = el.closest('[data-unit]'), i = Number(el.closest('[data-side]')?.dataset.side ?? 0);
    if (box && el.type === 'radio') { (st.choices[box.dataset.unit] ??= {}).pick = el.value; keep(); paint(box); if (el.value === 'own') box.querySelector('[data-own]').focus(); } else if (el.dataset.ask) { if (el.value) st.links[el.dataset.ask] = el.value; else delete st.links[el.dataset.ask]; el.focus(); keep(); draw(); } else if (el.matches('[data-title]')) draw(document.activeElement === el ? undefined : at());
    else if (el.type === 'file' && el.files[0]) { const f = el.files[0]; try { if (f.size > 2e7) throw { why: 'size' }; use(i, f.name.replace(/(\.pooled)?\.json$/i, ''), readTable(await f.text())); } catch (x) { fail(i, x?.why ? x : { why: 'kind' }, 'input[type="file"]'); } }
    else if (el.matches('[data-saved]') && el.value) { const x = mine.find(q => q.id === el.value); try { use(i, x.title, await (await projects()).table(x.id)); } catch (q) { fail(i, q, '[data-saved]'); } }
  });

  async function show() { draw(); try { const x = await projects(); mine = x ? await x.list() : null; } catch { mine = null; } if (mine?.length && !st.sides.every(Boolean)) draw(); }
  return { show, redraw: () => draw() };
}
