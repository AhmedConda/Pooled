// Saving the extraction table and its figures to the account: the line above the table, the questions when two copies differ,
// and the list of projects under My analyses. What is saved, and how, is in project.js.
import * as P from './project.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WHY = {
  size: 'This project is too large to save. The limit is 4 MB, without its pictures.', figures: 'A project can hold up to 100 figures. Remove some under “From a graph”, then save again.',
  picture: 'A picture is too large to save. Use a smaller screenshot of the figure.', room: 'There is no room left for pictures in your account. Delete a project you no longer need, then try again in a minute.',
  quota: 'You have reached the limit of 50 saved projects. Delete some in My analyses to save more.', missing: 'Saved projects are not available yet.',
  damaged: 'This project is damaged and cannot be opened.', newer: 'This project was saved by a newer Pooled. Reload the page, then open it again.', gone: 'This project is no longer in your account.', store: 'This browser had no room for the figures, so the project was not opened.',
};
const GRACE = 10000;   // how long the pictures of a deleted project wait: longer than Undo is offered (toast in app.js)
const EVERY = 60000;   // how often, at most, to ask whether another computer saved a newer version

// bar, list: elements to fill. table(): the extraction table (extract-page.js), loaded when needed. figures: the store (graph-store.js).
// graph(): the graph reader if it is loaded, else null. links: { read, write } remembers which saved project each table is.
// account: { user(), client(), needUser(why, then), askName(heading, button, name), explain(error), when(date) }
export function initProjects({ bar, list, t, toast, go, table, figures, graph, links, account, grace = GRACE }) {
  const T = (s, v) => esc(t(s, v)); let all = {}; try { all = links.read() || {}; } catch { /* nothing saved */ }
  const keep = () => { try { links.write(all); } catch { /* it asks again next time */ } }, me = () => account.user()?.id || null;
  const linkOf = p => { const l = p?.key && all[p.key]; return l && l.user === me() ? l : null; };
  let busy = '', dirty = false, newer = null, looked = 0, shown = null, swept = '', timer = 0, queue = Promise.resolve(), drawn = '';
  const words = e => WHY[e?.why] ? t(WHY[e.why]) : account.explain(e?.cause || e), say = e => toast(words(e));
  // One thing at a time, so that a save and an opening never mix.
  const run = fn => { const job = queue.then(fn); queue = job.catch(() => {}); return job; };
  const cloud = async () => { const c = await account.client(), u = me(); if (!u) throw new Error('signed out'); return P.cloud(c, u); };
  const everything = async () => { await (await graph())?.flush(); return figures.all(); };

  // ---- the line above the table
  async function look() {
    const x = await table(), p = x.read(), link = linkOf(p), full = p.outcomes.length || p.studies.length; if (link) dirty = await P.state(p, await everything()) !== link.mark; else dirty = false;
    if (newer && (!link || newer.key !== p.key)) newer = null; draw(p, link, full);
  }
  function draw(p, link, full) {
    const b = (act, label, cls = '') => `<button class="btn sm${cls}" type="button" data-pj="${act}"${busy ? ' disabled' : ''}>${T(label)}</button>`;
    const html = busy ? `<p role="status"><span class="spin" aria-hidden="true"></span>${T(busy)}</p>` : link ? `<p role="status">${t('In My analyses as {title}', { title: `<a href="#library"><bdi>${esc(link.title)}</bdi></a>` })} · <span${dirty ? ' class="pj-un"' : ''}>${T(dirty ? 'Unsaved changes' : 'All changes saved')}</span></p><div class="tools">${dirty ? b('save', 'Save changes', ' primary') : ''}${b('new', 'Save as a new project', ' quiet')}</div>${
      newer ? `<p class="cv-note warn">${T(dirty ? 'A newer version was saved on another computer, and this copy has changes of its own.' : 'A newer version was saved on another computer.')} ${dirty ? b('differ', 'Choose which to keep') : b('newer', 'Open the newer version')}</p>` : ''}`
      : full ? `<p>${T('This table is only in this browser.')}</p><div class="tools">${b('save', 'Save to account')}</div>` : me() ? `<p><a href="#library">${T('Open a saved project')}</a></p>` : '';
    bar.hidden = !html; if (html === drawn) return; const at = bar.contains(document.activeElement) && document.activeElement.dataset.pj; bar.innerHTML = drawn = html; if (at) (bar.querySelector(`[data-pj="${at}"]`) || bar.querySelector('button,a'))?.focus();
  }
  const refresh = () => run(look).catch(() => {});
  const changed = () => { clearTimeout(timer); timer = setTimeout(() => { timer = 0; refresh(); }, 250); };
  const working = async (label, fn) => { busy = label; await look(); try { return await fn(); } catch (e) { say(e); return null; } finally { busy = ''; await look(); } };

  // ---- questions
  const ask = (heading, text, options) => new Promise(ok => {
    const d = document.createElement('dialog'); d.className = 'pj-ask'; d.setAttribute('aria-labelledby', 'pj-ask-h');
    d.innerHTML = `<div class="dlg"><h2 id="pj-ask-h">${T(heading)}</h2><p>${T(text)}</p><ul>${options.map(([v, label, about], i) => `<li><button class="btn${i ? '' : ' primary'}" type="button" data-choose="${v}">${T(label)}</button>${about ? `<span>${T(about)}</span>` : ''}</li>`).join('')}</ul><div class="dlg-row"><button class="btn quiet" type="button" data-choose="cancel">${T('Cancel')}</button></div></div>`;
    d.onclick = e => { const v = e.target.closest('[data-choose]')?.dataset.choose; if (v) { d.returnValue = v; d.close(); } }; d.addEventListener('cancel', () => { d.returnValue = 'cancel'; }); d.addEventListener('close', () => { d.remove(); ok(d.returnValue || 'cancel'); }); document.body.append(d); d.showModal();
  });
  const differ = () => ask('Two versions of this project', 'Another computer saved this project after you opened it here. Nothing has been overwritten.', [['both', 'Keep both', 'Saves this copy as a new project.'], ['theirs', 'Open the saved one', 'It takes the place of this copy. Undo brings this copy back.'], ['mine', 'Replace the saved one', 'The version from the other computer is lost.']]);

  // ---- saving
  // now: the mark of what was saved, so that anything changed since, even while it was being saved, still counts as unsaved.
  const link = async (x, title, version, now) => { all[x.read().key] = { user: me(), title, version, mark: now }; keep(); shown = null; newer = null; };
  // What each figure looked like when it was saved, here and in the account, so that opening never overwrites a change nobody saved.
  const stamp = async (key, own, doc) => { for (const r of own) await figures.put({ id: r.id, project: key, sent: { here: await P.mark(r.f), there: await P.mark(doc.figures.find(f => f.id === r.id).f) } }); };
  // → true once it is in the account.
  async function send(x, { fresh = false, title = '', version } = {}) {
    let p = x.read(), l = fresh ? null : linkOf(p); const was = p.key;
    if (!l && (fresh || !p.key || all[p.key])) { x.setKey(crypto.randomUUID()); p = x.read(); }   // a table someone else saved from this browser gets a key of its own too
    const back = () => { if (p.key !== was) x.setKey(was); };
    try {
      const recs = await everything(), take = was && was !== p.key ? recs.map(r => (r.project === was ? { ...r, project: p.key } : r)) : recs, mine = structuredClone(p); let pack = await P.pack(mine, take), r;
      const api = await cloud(); try { r = await api.save(p.key, title || l?.title, pack, version || l?.version || null); } catch (e) { if (e.why !== 'taken') throw e; x.setKey(crypto.randomUUID()); p = x.read(); r = await api.save(p.key, title, pack, null); }
      if (r.theirs) { back(); return conflict(x, r.theirs); }
      await stamp(p.key, pack.own, pack.doc); await link(x, r.title, r.version, await P.state(mine, take));
      toast(t('Saved to your account as “{title}”', { title: r.title })); return true;
    } catch (e) { back(); throw e; }
  }
  async function conflict(x, theirs) {
    const v = await differ();
    if (v === 'both') return send(x, { fresh: true, title: t('{title} (copy)', { title: theirs.title.slice(0, 180) }) });
    if (v === 'mine') return send(x, { version: theirs.version }); if (v === 'theirs') { await put(x, theirs); return false; } return false;
  }
  async function save(fresh = false) {
    if (!await account.needUser(t('Sign in or create a free account to keep this project.'), () => save(fresh))) return;
    const x = await table(), p = x.read(); let title = '';
    if (fresh || !linkOf(p)) { title = await account.askName(t('Save to your account'), t('Save'), fresh ? t('{title} (copy)', { title: linkOf(p)?.title.slice(0, 180) || '' }) : p.outcomes.map(o => o.name).filter(Boolean).slice(0, 2).join(', ')); if (!title) return; }
    await run(() => working('Saving…', () => send(x, { fresh, title })));
  }

  // ---- opening
  // The figures go in first. If that fails, the table is left as it was.
  async function put(x, row) {
    const api = await cloud(), doc = P.checkDoc(row.doc), recs = await everything(), here = new Map(recs.map(r => [r.id, r])), rename = {}, writes = []; let lost = 0;
    for (const f of doc.figures) {
      const old = here.get(f.id), there = await P.mark(f.f), now = old && await P.mark(old.f), safe = old && old.sent?.here === now;
      if (safe && old.sent.there === there && old.image) { writes.push({ id: f.id, name: f.name, project: row.id }); continue; }   // already here, perhaps with the whole page around it
      const same = old && now === there; let id = f.id; if (old && !safe && !same) id = rename[f.id] = crypto.randomUUID();
      const image = same && old.image ? old.image : f.file ? await api.picture(f.file) : null; if (!image) lost++;
      writes.push({ id, name: f.name, changed: f.changed || Date.now(), image, f: f.f, file: f.file, project: row.id, sent: { here: there, there } });
    }
    const p = structuredClone(doc.p); p.key = row.id; for (const r of p.rows) for (const c of Object.values(r.cells)) if (rename[c.src?.fig]) c.src.fig = rename[c.src.fig];
    const old = x.read(); if (!old.key && (old.outcomes.length || old.studies.length)) x.setKey(crypto.randomUUID());
    const was = x.read().key || 'loose', ids = new Set(writes.map(w => w.id)); await (await graph())?.close();
    try {
      for (const w of writes) await figures.put(w);
      // Figures that came with no table stay with the one that was open. Ones that left this project stay in the list, on their own.
      for (const r of recs) if (!ids.has(r.id) && (!r.project || r.project === row.id)) await figures.put({ id: r.id, project: r.project || was !== row.id ? (r.project === row.id ? 'loose' : was) : 'loose' });
    } catch (e) { throw Object.assign(new Error('store'), { why: 'store', cause: e }); }
    x.load(p); await link(x, row.title, row.version, await P.state(x.read(), await everything())); return { lost };
  }
  async function open(id) {
    const x = await table(); await run(look); const p = x.read(), l = linkOf(p), full = p.outcomes.length || p.studies.length;
    if (full && p.key !== id && (!l || dirty) || (full && p.key === id && dirty)) {
      const v = await ask('Keep the table you have now?', 'Your extraction table has changes that are not saved to your account.', [['save', 'Save it first'], ['replace', 'Open the other one without saving', 'Undo brings this table back, until you leave the page.']]); if (v === 'cancel') return;
      if (v === 'save') { await save(); if (!linkOf(x.read()) || await P.state(x.read(), await everything()) !== linkOf(x.read()).mark) return; }
    }
    await run(() => working('Opening…', async () => {
      const row = await (await cloud()).row(id); if (!row) throw Object.assign(new Error('gone'), { why: 'gone' }); const { lost } = await put(x, row); go('convert/table');
      toast(lost ? t('Opened “{title}”. Some pictures could not be found, so those figures show only their numbers.', { title: row.title }) : t('Opened “{title}”', { title: row.title }), { label: t('Undo'), fn: () => { x.undo(); changed(); } });
    }));
  }
  // Has another computer saved since?
  async function news(force) {
    const p = (await table()).read(), l = linkOf(p); if (!l || (!force && Date.now() - looked < EVERY)) return; looked = Date.now();
    try { const r = await (await cloud()).version(p.key); if (!r) { delete all[p.key]; keep(); } else { newer = r.version !== l.version ? { key: p.key } : null; if (l.title !== r.title) { l.title = r.title; keep(); } } } catch { /* offline: ask again later */ }
  }

  // ---- the list, under My analyses
  let drawing = 0;
  async function renderList(again) {
    if (!me()) { list.innerHTML = ''; return; } if (again) shown = null; const mine = ++drawing; if (!shown) list.innerHTML = `<h2>${T('Projects')}</h2><div class="lib-load" role="status"><span class="spin" aria-hidden="true"></span>${T('Loading your projects…')}</div>`;
    try { if (!shown) { const api = await cloud(), l = await api.list(); if (mine !== drawing) return; shown = l; if (swept !== me()) { swept = me(); api.sweep(l).catch(() => {}); } } } catch (e) {
      if (mine === drawing) list.innerHTML = `<h2>${T('Projects')}</h2><div class="lib-empty"><p>${esc(WHY[e.why] ? t(WHY[e.why]) : account.explain(e.cause || e))}</p>${e.why === 'missing' ? '' : `<button class="btn" type="button" data-pj="retry">${T('Try again')}</button>`}</div>`; return;
    }
    const icon = (act, label, title, d) => `<button class="ico" type="button" data-pj="${act}" aria-label="${T(label, { title })}" title="${T(act === 'rename' ? 'Rename' : 'Delete')}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg></button>`, n = (label, k) => `<span>${T(label)}: <bdi>${k}</bdi></span>`;
    list.innerHTML = `<h2>${T('Projects')}</h2><p class="lib-count">${T('Extraction tables with their figures.')} ${T('{n} of {cap} saved', { n: shown.length, cap: P.LIMITS.projects })}</p>${shown.length ? `<ol class="lib-list">${shown.map(r => `<li class="lib-row" data-id="${esc(r.id)}"><button class="lib-open" type="button" data-pj="open"><span class="lib-title"><bdi>${esc(r.title)}</bdi></span><span class="lib-meta">${n('Studies', r.studies)}${n('Outcomes', r.outcomes)}${n('Figures', r.figures)}</span></button><span class="lib-date">${esc(account.when(r.updated_at))}</span><span class="lib-acts">${
      icon('rename', 'Rename {title}', r.title, 'M4 16l1-4 8-8 3 3-8 8zM11.5 5.5l3 3')}${icon('delete', 'Delete {title}', r.title, 'M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10')}</span></li>`).join('')}</ol>` : `<div class="lib-empty"><p>${T('No projects yet. Open your extraction table and choose Save to account.')}</p><a class="btn" href="#convert/table">${T('Open the extraction table')}</a></div>`}`;
  }
  async function rename(id) {
    const r = shown.find(r => r.id === id), v = await account.askName(t('Rename project'), t('Rename'), r.title); if (!v || v === r.title) return;
    try { await (await cloud()).rename(id, v); r.title = v; if (all[id]) { all[id].title = v; keep(); } await renderList(); refresh(); } catch (e) { say(e); }
  }
  async function remove(id) {
    try {
      const api = await cloud(), row = await api.row(id), was = all[id]; if (row) await api.remove(id); delete all[id]; keep(); await renderList(true); refresh(); if (!row) return;
      // If the page is closed before this runs, or it fails, sweep() removes them another day.
      const later = setTimeout(() => run(() => api.drop(row.files)).catch(() => {}), grace);
      const undo = async () => {
        clearTimeout(later);
        try { const r = await api.restore(row); if (was) { all[id] = { ...was, version: was.version === row.version ? r.version : was.version }; keep(); } await renderList(true); refresh(); toast(t('Restored “{title}”', { title: row.title })); } catch (e) { toast(words(e), { label: t('Undo'), fn: undo }); }
      };
      toast(t('Deleted “{title}”', { title: row.title }), { label: t('Undo'), fn: undo });
    } catch (e) { say(e); }
  }

  bar.addEventListener('click', e => {
    const a = e.target.closest('[data-pj]')?.dataset.pj; if (!a || busy) return;
    if (a === 'save') save(); else if (a === 'new') save(true); else if (a === 'differ' || a === 'newer') run(() => working('Opening…', async () => { const x = await table(), row = await (await cloud()).row(x.read().key); if (!row) throw Object.assign(new Error('gone'), { why: 'gone' }); if (a === 'differ') await conflict(x, row); else await put(x, row); }));
  });
  list.addEventListener('click', e => { const b = e.target.closest('[data-pj]'), id = b?.closest('.lib-row')?.dataset.id; if (b) ({ open, rename, delete: remove, retry: () => renderList(true) })[b.dataset.pj]?.(id); });

  return {
    // Another tab saved, opened or renamed a project.
    relink: () => run(() => { try { all = links.read() || {}; } catch { /* keep what is known */ } }).then(refresh),
    // For comparing two tables (compare-page.js): this person's projects, and the table of one, without opening it.
    mine: async () => (me() ? { list: async () => (await cloud()).list(), table: async id => { const r = await (await cloud()).row(id); if (!r) throw Object.assign(new Error('gone'), { why: 'gone' }); return P.checkDoc(r.doc).p; } } : null),
    changed, refresh, renderList, redraw() { drawn = ''; refresh(); if (shown) renderList(); },
    // The table is on screen: look for a newer version now and then.
    show: async force => { await refresh(); await run(() => news(force)); await refresh(); },
    // The table is about to be cleared: its new figures stay with it. Without a key it gets one.
    leaving: key => run(async () => { for (const r of await everything()) if (!r.project) await figures.put({ id: r.id, project: key }); }).catch(() => {}),
    // Everything asked for so far is done.
    async idle() { do { await queue; await new Promise(r => setTimeout(r, 5)); } while (timer || busy); await queue; },
    // Before an account is deleted: its pictures, which the database cannot remove by itself. It waits for a save that is under way.
    wipe: () => run(async () => (await cloud()).wipe()), signedOut() { shown = null; swept = ''; newer = null; refresh(); if (!me()) list.innerHTML = ''; },
  };
}
