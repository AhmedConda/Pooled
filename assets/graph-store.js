// Where the graph reader keeps its figures: the browser's own database, which has room for pictures.
// A record: { id, name, changed, image: Blob, f } (f: see graph.js). Nothing leaves this browser, unless you save the project it
// belongs to in your account: then it also has { project, sent, file } (project-page.js). Saving a record keeps what it does not name.
// owner(): the id of the account in use. A figure it saves is its own (by); no other account sees it. One made signed out has no owner until an
// account changes it: list() and get() show it to everyone who uses this browser, all() does not give it to an account.
export function figureStore(name = 'pooled-figures', owner = () => '') {
  let db = null;
  const open = () => db ??= new Promise((ok, no) => {
    const q = indexedDB.open(name, 1); q.onupgradeneeded = () => q.result.createObjectStore('figures', { keyPath: 'id' });
    q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); db = null; }; ok(q.result); }; q.onerror = () => { db = null; no(q.error); };
  });
  const run = async (mode, fn) => { const tx = (await open()).transaction('figures', mode), q = fn(tx.objectStore('figures')); return new Promise((ok, no) => { tx.oncomplete = () => ok(q.result); tx.onerror = tx.onabort = () => no(tx.error); }); };
  const mine = r => (r.by || '') === (owner() || ''), seen = r => !!r && (!r.by || mine(r));
  return {
    list: async () => (await run('readonly', s => s.getAll())).filter(seen).map(({ id, name, changed }) => ({ id, name, changed })).sort((a, b) => b.changed - a.changed),
    all: async () => (await run('readonly', s => s.getAll())).filter(mine), get: async id => { const r = await run('readonly', s => s.get(id)); return seen(r) ? r : undefined; }, put: async r => { const by = owner(); await run('readwrite', s => { const q = s.get(r.id); q.onsuccess = () => s.put({ ...(by ? { by } : {}), ...q.result, ...r }); return q; }); }, remove: async id => { await run('readwrite', s => s.delete(id)); },
  };
}
// A picture as the graph reader works on it: at most BIG pixels a side, on white. Clicks are places in this.
const BIG = 3000;
export async function toCanvas(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('kind')); img.src = url; }); const w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) throw new Error('empty');
    const k = Math.min(1, BIG / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.className = 'gr-pic';
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); return c;
  } finally { URL.revokeObjectURL(url); }
}
