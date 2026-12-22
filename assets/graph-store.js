// Where the graph reader keeps its figures: the browser's own database, which has room for pictures.
// A record: { id, name, changed, image: Blob, f } (f: see graph.js). Nothing leaves this browser.
export function figureStore(name = 'pooled-figures') {
  let db = null;
  const open = () => db ??= new Promise((ok, no) => {
    const q = indexedDB.open(name, 1); q.onupgradeneeded = () => q.result.createObjectStore('figures', { keyPath: 'id' });
    q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); db = null; }; ok(q.result); }; q.onerror = () => { db = null; no(q.error); };
  });
  const run = async (mode, fn) => { const tx = (await open()).transaction('figures', mode), q = fn(tx.objectStore('figures')); return new Promise((ok, no) => { tx.oncomplete = () => ok(q.result); tx.onerror = tx.onabort = () => no(tx.error); }); };
  return {
    list: async () => (await run('readonly', s => s.getAll())).map(({ id, name, changed }) => ({ id, name, changed })).sort((a, b) => b.changed - a.changed),
    get: id => run('readonly', s => s.get(id)), put: async r => { await run('readwrite', s => s.put(r)); }, remove: async id => { await run('readwrite', s => s.delete(id)); },
  };
}
