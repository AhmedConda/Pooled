// Whose work is whose in one browser. Every account has its own My Data table, Analyze page, calculators and comparison, each under a
// key that ends in the account's id, and its own figures (`by` in graph-store.js) and curves (ownStore in own-page.js). Work done signed out has no owner. Nothing here leaves the browser.
import { figureStore } from './graph-store.js';

const TABLE = 'pooled.extract', COMPARE = 'pooled.compare', HELD = 'pooled.compare-held', REFUSED = 'pooled.not-mine', ANALYZE = 'pooled.v1', CONVERT = 'pooled.convert', LEFT = 'pooled.not-mine-analyze', DONE = 'pooled.owners', COLORS = 'pooled.colors';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const keyOf = (name, uid) => (uid ? `${name}.${uid}` : name);
const holds = s => !!(s?.p?.studies?.length || s?.p?.outcomes?.length), compares = s => !!s?.sides?.some(Boolean);
// The old copy goes first, because a browser may not have room for two. If the new one does not fit, the old one is put back.
function move(from, to) {
  const s = localStorage.getItem(from); if (s === null) return false; const was = localStorage.getItem(to); localStorage.removeItem(from);
  try { localStorage.setItem(to, s); return true; } catch { if (was !== null) localStorage.setItem(to, was); localStorage.setItem(from, s); return false; }
}

// { read, write } for one account's table, Analyze page, calculators or comparison, or for work done signed out (uid '').
const kept = name => uid => ({ read: () => read(keyOf(name, uid)), write: s => write(keyOf(name, uid), s) });
export const tableStore = kept(TABLE), compareStore = kept(COMPARE), analyzeStore = kept(ANALYZE), convertStore = kept(CONVERT);
export const isTable = key => !!key?.startsWith(TABLE);

// Until 24 December 2026 a browser had one table and one set of figures for everybody. What was saved to an account goes to that account.
// The rest is offered to whoever signs in (unowned, claim), because nobody can tell whose it is.
export async function settle() {
  if (read(DONE)) return; const links = read('pooled.projects') || {}, old = read(TABLE), user = links[old?.p?.key]?.user;
  if (read(COMPARE)?.sides?.some(s => s?.table) && holds(old)) move(COMPARE, HELD);   // it has copies of that table
  if (user && holds(old)) give(user); write(DONE, 1);
  if (Object.keys(links).length) { const s = figureStore(); for (const r of await s.all()) if (links[r.project]) await s.put({ id: r.id, by: links[r.project].user }); }
}
// The same for the Analyze page, before app.js reads it. Only someone signed in could link a table there to a saved analysis, so with a link it is theirs.
export function settleAnalyze() { const user = Object.values(read(ANALYZE)?.cloud || {}).find(l => l?.user)?.user, to = user && keyOf(ANALYZE, user); if (user && localStorage.getItem(to) === null) move(ANALYZE, to); }
// What someone signed in was asked about on Analyze or Convert and left there: work is its text, so newer work is offered again.
export const leave = (uid, work) => write(LEFT, { ...read(LEFT), [uid]: hash(work) }), left = (uid, work) => read(LEFT)?.[uid] === hash(work);
// The work done signed out is taken away from there; back() returns it.
const take = name => () => { const s = localStorage.getItem(name); localStorage.removeItem(name); return () => { if (s !== null) localStorage.setItem(name, s); }; };
export const takeAnalyze = take(ANALYZE), takeConvert = take(CONVERT);
const mayHave = (from, to, full) => !full(read(to)) && move(from, to);
function give(uid) { if (!mayHave(TABLE, keyOf(TABLE, uid), holds)) return false; mayHave(HELD, keyOf(COMPARE, uid), compares); return true; }

export const hasUnowned = () => holds(read(TABLE));
// The table nobody owns, unless this account said it is not theirs.
export const unowned = uid => { const s = read(TABLE); return holds(s) && !read(REFUSED)?.includes(uid) ? s.p : null; };
export const refuse = uid => write(REFUSED, [...(read(REFUSED) || []), uid]);
// The table goes to this account, with its figures. false: the account has a table already, or there is no room.
export async function claim(uid) {
  const p = unowned(uid); if (!p || !give(uid)) return false;
  const { belongs } = await import('./project.js'), s = figureStore(); for (const r of belongs(p, await s.all())) await s.put({ id: r.id, by: uid }); return true;
}
// Someone signed in: the comparison they were making goes with them, unless their account has one.
export const bring = uid => { if (compares(read(COMPARE))) mayHave(COMPARE, keyOf(COMPARE, uid), compares); };
// The account was deleted.
export async function forget(uid) {
  for (const name of [TABLE, COMPARE, ANALYZE, CONVERT]) localStorage.removeItem(keyOf(name, uid));
  const s = figureStore(undefined, () => uid), own = (await import('./own-page.js')).ownStore(uid); for (const r of await s.all()) { await s.remove(r.id); own.put(r.id, null); } own.clear();
}

// The color of an account's circle, 0 to 7 (site.css). It comes from the id, so it is usually the same on every computer. When another account
// used in this browser has that color, the next free one is taken.
// shortcut: with more than 8 accounts in one browser, colors repeat; add colors here and in site.css if that ever matters.
const COLOR_COUNT = 8;
export function colorOf(uid) {
  const l = read(COLORS) || {}; if (l[uid] !== undefined) return l[uid];
  const start = hash(uid) % COLOR_COUNT, used = Object.values(l), free = [...Array(COLOR_COUNT).keys()].map(i => (start + i) % COLOR_COUNT).find(c => !used.includes(c));
  l[uid] = free ?? start; try { write(COLORS, l); } catch { /* the same color comes out next time, unless accounts are used in another order */ } return l[uid];
}
