// Pooled engine: starts R (webR) in a background worker, installs meta,
// and runs the generated script. Nothing leaves the browser.

// webR 0.6.1 (R 4.6). The runtime comes from jsDelivr's copy of the npm package. The R packages are files of this site
// (assets/r/, made by tools/rfiles/build.mjs): one with what every analysis needs, and one for each package that only
// some analyses need, fetched when it is first used. Any other package, or all of them if those files cannot be read,
// comes from the webR project's own repository.
import { KEEP_META8 } from './scenarios.js';
import { ON_PAGE, NAMES_APART, NETWORK } from './ggforest.js';
import PACKAGES from './r/index.js';

const local = ['localhost', '127.0.0.1'].includes(location.hostname) && !new URLSearchParams(location.search).has('cdn');
const CDN = 'https://cdn.jsdelivr.net/npm/webr@0.6.1/dist/';
const REPO = 'https://repo.r-wasm.org/';
// R's own fonts have no Arabic letters. Arabic plot labels need this font, and R only
// sees fonts that are in place before it first draws text, so it is added at startup.
const AR_FONTS = { Regular: 400, Bold: 700 };
const arFontURL = w => `https://cdn.jsdelivr.net/fontsource/fonts/noto-sans-arabic@5.3.1/arabic-${w}-normal.ttf`;
// On a local preview we serve a vendored copy (fast, offline); hosted, the public CDNs.
const VENDOR = new URL('../webr/webr.js', import.meta.url).href;
// Use the vendored copy only when it is really there; otherwise fall back to the CDNs.
const hasVendor = () => local ? fetch(VENDOR, { method: 'HEAD' }).then(r => r.ok, () => false) : Promise.resolve(false);

// webR fetches its fonts one by one, when R first needs them, and takes the size the server reports as the size of the
// file. Public servers compress fonts, so that size is too small and R gets the first third of each font: every letter
// is then 0 high, and titles, axis numbers and superscripts land on top of each other. So they are fetched here, whole,
// and put in place before R looks for fonts.
const FONTS = ['Sans-Regular', 'Sans-Bold', 'Sans-Italic', 'Sans-BoldItalic', 'Serif-Regular', 'Serif-Bold', 'Serif-Italic', 'Serif-BoldItalic', 'SansMono-Regular', 'SansMono-Bold'].map(f => `/usr/share/fonts/Noto${f}.ttf`);
const FONT_FILES = [...FONTS, '/etc/fonts/fonts.conf', '/var/cache/fontconfig/3830d5c3ddfd5cd38a049b759396e72e-le32d8.cache-9'];
const getFile = url => fetch(url).then(r => (r.ok ? r.arrayBuffer() : null), () => null);

const R_FILES = new URL('./r/', import.meta.url).href;
// The packages every analysis needs, unpacked by the browser while R itself is still loading. Null if that is not possible.
async function startFile() {
  try {
    const url = R_FILES + PACKAGES.start, [data, list] = await Promise.all([fetch(url + '.data.gz'), fetch(url + '.js.metadata')]);
    if (!data.ok || !list.ok) return null;
    const blob = await new Response(data.body.pipeThrough(new DecompressionStream('gzip'))).blob(), metadata = await list.json();
    return blob.size === metadata.remote_package_size ? { blob, metadata: { ...metadata, gzip: false } } : null;
  } catch { return null; }
}
// In R: pooled.need(packages) makes sure they are there. meta calls it by itself, through assets/r/, when a function it
// uses comes from a package that is not loaded yet.
const rList = o => Object.entries(o).map(([p, v]) => `${JSON.stringify(p)} = ${v}`).join(', ');
const NEED = useFiles => `options(pooled.need = local({
  files <- c(${useFiles ? rList(Object.fromEntries(Object.entries(PACKAGES.later).map(([p, l]) => [p, `"${l.file}"`]))) : ''})
  deps <- list(${rList(Object.fromEntries(Object.entries(PACKAGES.later).filter(([, l]) => l.deps.length).map(([p, l]) => [p, `c(${l.deps.map(d => `"${d}"`).join(', ')})`])))})
  need <- function(pkgs) for (p in pkgs) if (!nzchar(system.file(package = p))) {
    ok <- p %in% names(files) && tryCatch({
      need(deps[[p]])
      webr::mount(file.path(.libPaths()[1], p), paste0("${R_FILES}", files[[p]], ".data.gz"))
      nzchar(system.file(package = p))
    }, error = function(e) FALSE)
    if (!ok) webr::install(p, repos = "${REPO}", quiet = TRUE)
  }
  need
}))`;

const listeners = new Set();
let state = { phase: 'idle', step: 0, steps: 3, label: 'Waiting', detail: '' };
export const engineState = () => state;
export const onEngine = fn => { listeners.add(fn); fn(state); return () => listeners.delete(fn); };
const emit = patch => { state = { ...state, ...patch }; listeners.forEach(f => f(state)); };

let webR = null, ready = null, versions = null, queue = Promise.resolve();
export const engineVersions = () => versions;

export function startEngine() {
  if (ready) return ready;
  ready = (async () => {
    const t0 = performance.now();
    emit({ phase: 'loading', step: 1, label: 'Starting R', detail: 'Downloading the R runtime (about 25 MB, cached after the first visit)' });
    const fontsP = Promise.all(Object.entries(AR_FONTS).map(([name, w]) =>
      getFile(arFontURL(w)).then(b => [name, b])));
    const startP = startFile();
    const useVendor = await hasVendor(), base = useVendor ? new URL('../webr/', import.meta.url).href : CDN;
    const filesP = Promise.all(FONT_FILES.map(f => getFile(`${base}vfs${f}`).then(b => [f, b])));
    const { WebR } = await import(useVendor ? VENDOR : CDN + 'webr.js');
    webR = new WebR({ baseUrl: base, repoUrl: useVendor ? new URL('../repo/', import.meta.url).href : REPO, interactive: false });
    await webR.init();
    for (const [f, b] of await filesP) if (b?.byteLength) { try { await webR.FS.unlink(f); } catch { /* not there */ } await webR.FS.writeFile(f, new Uint8Array(b)); }
    // The Arabic font goes in a fonts folder that has no prebuilt font index (the one in
    // /usr/share/fonts would hide it), before R first looks up fonts.
    try { await webR.FS.mkdir('/home/web_user/fonts'); } catch { /* already there */ }
    for (const [name, b] of await fontsP) if (b) await webR.FS.writeFile(`/home/web_user/fonts/NotoSansArabic-${name}.ttf`, new Uint8Array(b));
    emit({ step: 2, label: 'Installing meta', detail: 'Fetching the meta package and its dependencies' });
    const start = await startP;
    if (start) {
      // Packages fetched later go in a folder of their own: the one that is mounted cannot be written to.
      await webR.FS.mkdir('/usr/lib/R/start'); await webR.FS.mkdir('/usr/lib/R/later');
      await webR.FS.mount('WORKERFS', { packages: [start] }, '/usr/lib/R/start');
      await webR.evalRVoid('.libPaths(c("/usr/lib/R/later", "/usr/lib/R/start"))');
    }
    await webR.evalRVoid(NEED(!!start));
    let n = 0;
    void (async () => {
      for (;;) {
        const out = await webR.read();
        if (out.type === 'stdout' || out.type === 'stderr') {
          const m = /Downloading webR package: (\S+)/.exec(out.data);
          if (m && state.phase === 'loading') { n++; emit({ detail: `Package ${n} of about 62: ${m[1]}` }); }
        }
        if (out.type === 'closed') break;
      }
    })();
    if (!start) await webR.installPackages(['meta', 'svglite', 'jsonlite'], { quiet: false });
    emit({ step: 3, label: 'Loading meta', detail: 'Loading the package into R' });
    const helpers = await (await fetch(new URL('./pooled.R', import.meta.url))).text();
    await webR.evalRVoid('suppressPackageStartupMessages(library(meta))');
    await webR.evalRVoid(KEEP_META8);
    await webR.evalRVoid(ON_PAGE);
    await webR.evalRVoid(NAMES_APART);
    await webR.evalRVoid(NETWORK);
    await webR.evalRVoid(helpers);
    const v = await webR.evalRString('paste(as.character(packageVersion("meta")), R.version.string, sep = "|")');
    const [meta, R] = v.split('|');
    versions = { meta, R: R.replace(/ \(.*\)$/, '') };
    emit({ phase: 'ready', step: 3, label: 'Ready', detail: `meta ${meta} in ${versions.R}, ready in ${((performance.now() - t0) / 1000).toFixed(0)} s` });
    return webR;
  })().catch(err => {
    emit({ phase: 'error', label: 'R could not start', detail: String(err && err.message || err) });
    ready = null;
    throw err;
  });
  return ready;
}

// Run R code serially; resolves with the parsed JSON from pooled_json().
function serial(fn) {
  const p = queue.then(fn, fn);
  queue = p.catch(() => {});
  return p;
}

const rq = s => JSON.stringify(String(s));

export function runJSON(code) {
  return serial(async () => {
    await startEngine();
    const txt = await webR.evalRString(`pooled_json({\n${code}\n})`);
    return JSON.parse(txt);
  });
}

// Evaluate the data + model part of the script in the global environment.
export function fitModel(dataCode, modelCode) {
  return runJSON(`${dataCode}\n${modelCode}\nm <<- m\ndat <<- dat\nrm(list = intersect(ls(globalenv()), c("m.inf")), envir = globalenv())\npooled_results(m)`);
}

export function results(code) { return runJSON(code); }

// Extra packages (netmeta for networks, RTSA for trial sequential analysis) load the first time
// they are needed, so everyone else starts as fast as before.
const extra = new Map();
export function ensurePackages(pkgs) {
  const key = pkgs.join(',');
  if (!extra.has(key)) {
    const p = serial(async () => {
      await startEngine();
      await webR.evalRVoid(`getOption("pooled.need")(c(${pkgs.map(rq).join(', ')}))`);
      for (const x of pkgs) await webR.evalRVoid(`suppressPackageStartupMessages(library(${x}))`);
      return true;
    });
    extra.set(key, p);
    p.catch(() => extra.delete(key));
  }
  return extra.get(key);
}

// Measured and drawn in one go: a new analysis running in between would be cut to the size of the old one.
export async function forestSVG(call) {
  const r = await runJSON(`pooled_forest_svg(${rq(call)})`);
  if (!r.ok) return r;
  const { w, h, svg } = r.value;
  return Object.assign(r, { value: svg, size: { w, h } });
}

// A plot from forest_panel() or forest_figure(), which know their own size. `call` in the result draws it again.
let panels = null;
export async function panelSVG(code) {
  panels ||= import('./ggforest.js').then(g => runJSON(`getOption("pooled.need")("ggplot2")\neval(parse(text = ${rq(g.default)}), envir = globalenv())\nTRUE`));
  const got = await panels.catch(e => { panels = null; throw e; }); if (!got.ok) { panels = null; return got; }
  // Built once: its size is read, then it is drawn. Nothing else can run in between.
  const r = await runJSON(`{ p <- ${code}; assign(".pooled_panel", p, envir = globalenv()); s <- attr(p, "forest")\nlist(w = s$width, h = s$height, svg = pooled_svg("print(.pooled_panel)", s$width, s$height, s$paper)) }`);
  if (!r.ok) return r;
  const { w, h, svg } = r.value;
  Object.assign(r, { value: svg, size: { w, h }, call: `print(${code})` });
  return r;
}

export function plotSVG(call, w, h) {
  return runJSON(`pooled_svg(${rq(call)}, ${w}, ${h})`).then(r => { if (r.ok) r.size = { w, h }; return r; });
}

export function plotPDF(call, w, h) {
  return serial(async () => {
    await startEngine();
    const path = `/tmp/pooled-${Date.now()}.pdf`;
    const r = JSON.parse(await webR.evalRString(`pooled_json(pooled_pdf(${rq(call)}, ${w}, ${h}, ${rq(path)}))`));
    if (!r.ok) return r;
    const bytes = await webR.FS.readFile(path);
    return { ok: true, bytes, notes: r.notes };
  });
}
