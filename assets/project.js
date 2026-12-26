// A saved project: the extraction table with its graph figures, as one document for the account, and its pictures.
// No page code here; assets/project-page.js shows it. The database side is supabase/projects.sql.
//
// The document is { pooledProject: 1, p, figures: [{ id, name, changed, file, f }] }: p as in extract.js, f as in graph.js,
// file: the name of the picture in the bucket, its SHA-256. Rebuilt patients are not in it: they are worked out again from f,
// the same way each time. Papers are never in it, only where each number was (p.marks).
import { valid as validTable } from './extract.js';
import { valid as validFigure } from './graph.js';
import { toCanvas } from './graph-store.js';

export const LIMITS = { projects: 50, figures: 100, picture: 5242880 };
const BUCKET = 'figures', DAY = 864e5, EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/bmp': 'bmp', 'image/avif': 'avif' };
// why: a short code the page turns into words.
const stop = (why, cause) => Object.assign(new Error(why), { why, cause });

// ---- comparing two copies. The database gives keys back in another order, so they are sorted first.
const sorted = x => Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x;
const hex = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
export const mark = async x => hex(new TextEncoder().encode(JSON.stringify(sorted(JSON.parse(JSON.stringify(x))))));
// Text from a PDF can hold characters that Postgres refuses.
const tidy = s => s.replace(/\u0000/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '\ufffd');
export const clean = x => typeof x === 'string' ? tidy(x) : Array.isArray(x) ? x.map(clean) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [tidy(k), clean(v)])) : x;

// ---- the figures of a table: those its numbers came from, those saved with it before, and new ones that belong to no other table
const spots = f => [...f.y, ...f.x, ...f.items.flatMap(i => Object.values(i.p)), ...(f.km?.curves || []).flatMap(c => c || []), ...(f.km?.hid || []).flatMap(l => (l || []).flat())].filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
export function belongs(p, recs) {
  const linked = new Set(p.rows.flatMap(r => Object.values(r.cells).map(c => c.src?.fig)).filter(Boolean));
  return recs.filter(r => (linked.has(r.id) || !r.project || r.project === p.key) && !(r.f.sheet && !spots(r.f).length)).sort((a, b) => (a.id < b.id ? -1 : 1));
}
const bare = ({ key, ...p }) => p;
// What is in this browser now, as one short text: it changes when anything that would be saved changes.
export const state = async (p, recs) => mark([bare(p), belongs(p, recs).map(r => [r.id, r.name, r.f])]);

// ---- packing
// The part of a paper's page around the graph, in steps of 64 so that moving a point seldom makes a new picture.
function around(f, w, h) {
  const l = spots(f), xs = l.map(p => p.x), ys = l.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), mx = Math.max(60, .12 * (x1 - x0)), my = Math.max(60, .12 * (y1 - y0));
  const lo = v => Math.max(0, Math.floor(v / 64) * 64), x = lo(x0 - mx), y = lo(y0 - my); return { x, y, w: Math.min(w, Math.ceil((x1 + mx) / 64) * 64) - x, h: Math.min(h, Math.ceil((y1 + my) / 64) * 64) - y };
}
function moved(old, dx, dy) { const f = JSON.parse(JSON.stringify(old)); for (const p of spots(f)) { p.x -= dx; p.y -= dy; } delete f.sheet; return f; }
const blobOf = (c, type, q) => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(stop('picture'))), type, q));
async function ready(r, most) {
  let f = r.f, image = r.image; if (!image) return { f, file: r.file, blob: null };
  if (f.sheet) { const all = await toCanvas(image), b = around(f, all.width, all.height), c = document.createElement('canvas'); c.width = b.w; c.height = b.h; c.getContext('2d').drawImage(all, -b.x, -b.y); image = await blobOf(c, 'image/png'); f = moved(f, b.x, b.y); }
  for (const q of [.92, .7]) if (image.size > most || !EXT[image.type]) image = await blobOf(await toCanvas(r.f.sheet ? image : r.image), 'image/webp', q);
  if (image.size > most) throw stop('picture'); return { f, file: `${await hex(await image.arrayBuffer())}.${EXT[image.type]}`, blob: image };
}
export async function pack(p, recs, { most = LIMITS.picture } = {}) {
  const own = belongs(p, recs), figures = [], pictures = []; if (own.length > LIMITS.figures) throw stop('figures');
  for (const r of own) { const x = await ready(r, most); figures.push(clean({ id: r.id, name: r.name || '', changed: r.changed || 0, ...(x.file ? { file: x.file } : {}), f: x.f })); if (x.blob && !pictures.some(q => q.file === x.file)) pictures.push({ file: x.file, blob: x.blob }); }
  return { doc: { pooledProject: 1, p: clean(bare(p)), figures }, files: [...new Set(figures.map(x => x.file).filter(Boolean))].sort(), pictures, counts: { studies: p.studies.length, outcomes: p.outcomes.length, figures: figures.length }, own };
}
// What was saved, or a reason it cannot be opened.
export function checkDoc(d) {
  const id = x => typeof x === 'string' && /^[\w-]{1,80}$/.test(x); if (d?.pooledProject > 1) throw stop('newer');
  const ok = d?.pooledProject === 1 && validTable(d.p) && [...d.p.arms, ...d.p.outcomes, ...d.p.rows].every(x => id(x.id)) && Array.isArray(d.figures) && d.figures.every(x => id(x?.id) && typeof x.name === 'string' && (x.file === undefined || /^[0-9a-f]{64}\.\w{3,4}$/.test(x.file)) && validFigure(x.f));
  if (!ok) throw stop('damaged'); return d;
}

// ---- the account. sb: the Supabase client. Every call is refused by the database unless the row or picture is the person's own.
const COLS = 'id,title,studies,outcomes,figures,files,version,created_at,updated_at';
export function cloud(sb, uid) {
  const rows = () => sb.from('projects'), bucket = () => sb.storage.from(BUCKET), path = f => `${uid}/${f}`;
  const fail = e => { const c = String(e.code || ''); throw stop(c === 'P0001' ? (/account room/.test(e.message) ? 'full' : 'quota') : c === '23514' ? 'size' : c === 'PGRST205' || c === '42P01' ? 'missing' : 'other', e); };
  const get = async q => { const { data, error } = await q; if (error) fail(error); return data; };
  const status = e => String(e?.statusCode ?? e?.status ?? '');
  const stored = async () => { const out = []; for (let i = 0; ; i += 100) { const { data, error } = await bucket().list(uid, { limit: 100, offset: i }); if (error) throw stop(/not found/i.test(error.message) ? 'missing' : 'other', error); out.push(...data); if (data.length < 100) return out; } };
  const row = id => get(rows().select(`${COLS},doc`).eq('id', id).maybeSingle());
  return {
    list: async () => (await get(rows().select(COLS).order('updated_at', { ascending: false }))) || [],
    row, version: id => get(rows().select('version,title').eq('id', id).maybeSingle()),
    // version: the one this copy came from, or null for a new project. → { version, title }, or { theirs } when the saved one is another.
    async save(id, title, x, version) {
      if (x.pictures.length) {
        const have = new Set((await stored()).map(f => f.name));
        for (const { file, blob } of x.pictures) if (!have.has(file)) { const { error } = await bucket().upload(path(file), blob, { contentType: blob.type, upsert: false, cacheControl: '31536000' }); if (error && status(error) !== '409' && !/already exists/i.test(error.message)) throw stop(/row-level security/i.test(error.message) || status(error) === '403' ? 'room' : status(error) === '413' ? 'picture' : 'other', error); }
      }
      const data = { doc: x.doc, files: x.files, ...x.counts };
      if (version) { const [r] = await get(rows().update(data).eq('id', id).eq('version', version).select('version,title')); if (r) return r; }
      const there = async () => { const r = await row(id); return !r ? null : await mark([r.doc, r.files]) === await mark([x.doc, x.files]) ? { version: r.version, title: r.title } : { theirs: r }; };   // the same contents: an earlier save whose answer got lost
      const now = version ? await there() : null; if (now) return now;
      const { data: made, error } = await rows().insert({ id, title, ...data }).select('version,title').single(); if (!error) return made;
      if (error.code !== '23505') fail(error); const r = await there(); if (r) return r; throw stop('taken');
    },
    // → the picture, or null when it is gone.
    async picture(file) { const { data, error } = await bucket().download(path(file)); if (!error) return data; if (status(error) === '404' || /not found/i.test(error.message)) return null; throw stop('other', error); },
    rename: (id, title) => get(rows().update({ title }).eq('id', id)), remove: id => get(rows().delete().eq('id', id)),
    restore: ({ id, title, studies, outcomes, figures, files, doc }) => get(rows().insert({ id, title, studies, outcomes, figures, files, doc }).select('version,title').single()),
    // Pictures no project uses. A day old at least, so one that another computer is saving right now stays.
    async sweep(list) { const used = new Set(list.flatMap(r => r.files)), old = (await stored()).filter(f => !used.has(f.name) && Date.now() - Date.parse(f.created_at) > DAY).map(f => path(f.name)); if (old.length) await bucket().remove(old); },
    // The pictures of a project that was just deleted, except those another project has.
    async drop(files) { const used = new Set((await get(rows().select('files'))).flatMap(r => r.files)), l = files.filter(f => !used.has(f)).map(path); if (l.length) await bucket().remove(l); },
    // Every picture of this person. It stops with an error unless a second look finds none left. → whether there were any
    async wipe() {
      const l = await stored(); for (let i = 0; i < l.length; i += 100) { const { error } = await bucket().remove(l.slice(i, i + 100).map(f => path(f.name))); if (error) throw stop('other', error); }
      if (l.length && (await stored()).length) throw stop('other', new Error('some pictures are still there')); return l.length > 0;
    },
  };
}
