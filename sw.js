// Pooled service worker: keeps R (webR) and its packages after the first visit,
// so later visits skip the download. The site's other files are always
// fetched fresh first, with the cached copy used only when offline.

const R_CACHE = 'pooled-r-v1';      // webR runtime + R packages (versioned files)
const SITE_CACHE = 'pooled-site-v1';
const KEEP = [R_CACHE, SITE_CACHE];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!KEEP.includes(k)) await caches.delete(k);
  // Before December 2026 every package came from the webR project's server: those 68 MB are not used any more.
  const c = await caches.open(R_CACHE);
  for (const r of await c.keys()) if (new URL(r.url).host === 'repo.r-wasm.org') await c.delete(r);
  await self.clients.claim();
})()));

async function cacheFirst(req, name) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.status === 200) c.put(req, res.clone()).catch(() => {});
  return res;
}

// The packages in assets/r/ have a code in their name that changes with their content (netmeta-1a2b3c4d5e.data.gz), so a
// kept file is never out of date. When a new one arrives, the one it replaces goes.
async function packageFile(req) {
  const c = await caches.open(R_CACHE), split = url => /^(.*\/assets\/r\/.+-)[0-9a-f]{10}(\..+)$/.exec(url), name = split(req.url);
  if (!await c.match(req)) for (const r of await c.keys()) { const other = split(r.url); if (other && other[1] === name[1] && other[2] === name[2]) await c.delete(r); }
  return cacheFirst(req, R_CACHE);
}

async function networkFirst(req, name) {
  const c = await caches.open(name);
  try {
    // 'no-cache' = always ask the server whether the file changed (a tiny 304 if not).
    // Without it the browser reuses its own copy for up to 10 minutes (GitHub Pages
    // sends max-age=600), so a just-published fix would not show up on reload.
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.status === 200) c.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await c.match(req);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const u = new URL(req.url);
  if (u.host === 'cdn.jsdelivr.net' && (u.pathname.startsWith('/npm/webr@0.6.1/') || u.pathname.startsWith('/npm/pdfjs-dist@6.5.438/') || u.pathname.startsWith('/fontsource/fonts/noto-sans-arabic@5.3.1/'))) {
    e.respondWith(cacheFirst(req, R_CACHE));
  } else if (u.host === 'repo.r-wasm.org') {
    // Package files carry their version in the name; the index can change.
    e.respondWith(/\/PACKAGES/.test(u.pathname) ? networkFirst(req, R_CACHE) : cacheFirst(req, R_CACHE));
  } else if (u.origin === self.location.origin && /\/assets\/r\/.+-[0-9a-f]{10}\./.test(u.pathname)) {
    e.respondWith(packageFile(req));
  } else if (u.origin === self.location.origin && !/\/(webr|repo)\//.test(u.pathname)) {
    e.respondWith(networkFirst(req, SITE_CACHE));
  }
});
