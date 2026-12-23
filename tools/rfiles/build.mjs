// Makes assets/r/: the R packages Pooled uses, without their help pages, so R starts fast.
//   npm i --prefix <folder> webr@0.6.1      (once, anywhere outside the repository)
//   node tools/rfiles/build.mjs <folder>
// One file holds what every analysis needs; each other package is a file of its own, fetched when first used.
// Run it to move to newer packages, then run every test page: the numbers may change with them.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const WEBR = path.resolve(process.argv[2] || '.', 'node_modules/webr/dist');
if (!fs.existsSync(WEBR)) { console.error('Say where webr is: node tools/rfiles/build.mjs <folder with node_modules/webr>'); process.exit(2); }
const REPO = 'https://repo.r-wasm.org/bin/emscripten/contrib/4.6/', OUT = path.resolve(import.meta.dirname, '../../assets/r');
const BUILT_IN = new Set('R base compiler datasets grDevices graphics grid methods parallel splines stats stats4 tcltk tools utils webr'.split(' '));
// What lazy.R leaves out is not a dependency any more, except what a common analysis reaches anyway (START).
const CUT = { meta: ['metabook', 'metafor'], netmeta: ['meta', 'metafor'], textshaping: ['lifecycle', 'systemfonts'] };
const START = ['meta', 'metafor', 'svglite', 'jsonlite', 'purrr', 'dplyr', 'CompQuadForm'];
const LATER = ['ggplot2', 'lme4', 'stringr', 'netmeta', 'RTSA', 'patchwork', 'estmeansd', 'igraph', 'colorspace', 'ggrepel', 'magic', 'MASS', 'mvtnorm', 'reshape2', 'tidyr'];
// Bigger than all the rest together and needs no other package, so it comes from the webR project's server when asked for.
const ELSEWHERE = new Set(['stringi']);
const DROP = new Set(['help', 'html', 'doc', 'docs', 'tests', 'testdata', 'include', 'man', 'demo', 'po', 'examples', 'build']);
const DROP_FILES = new Set(['NEWS', 'NEWS.md', 'INDEX', 'SHA256']);

const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return Buffer.from(await r.arrayBuffer()); };
const about = new Map();
for (const block of (await get(REPO + 'PACKAGES')).toString().split('\n\n')) {
  const f = Object.fromEntries([...block.replace(/\n\s+/g, ' ').matchAll(/^(\S+): (.*)$/gm)].map(m => [m[1], m[2]]));
  if (f.Package) about.set(f.Package, { version: f.Version, deps: [f.Depends, f.Imports].join(',').split(',').map(d => d.trim().split(/[\s(]/)[0]).filter(d => d && !BUILT_IN.has(d)) });
}
const needs = p => CUT[p] || about.get(p).deps.filter(d => about.has(d)), depsOf = p => needs(p).filter(d => !ELSEWHERE.has(d));
const closure = (list, have = new Set()) => { for (const p of list) if (!have.has(p)) { have.add(p); closure(depsOf(p), have); } return have; };
const core = closure(START), all = closure(LATER, new Set(core));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pooled-r-')), lib = path.join(tmp, 'lib'), raw = path.join(tmp, 'raw');
fs.mkdirSync(lib); fs.mkdirSync(raw);
await Promise.all([...all].map(async p => fs.writeFileSync(path.join(tmp, p + '.tgz'), await get(`${REPO}${p}_${about.get(p).version}.tgz`))));
for (const p of all) {
  execFileSync('tar', ['-xzf', path.join(tmp, p + '.tgz'), '-C', raw]);
  fs.cpSync(path.join(raw, p), path.join(lib, p), { recursive: true, filter: f => {
    const [top, ...rest] = path.relative(path.join(raw, p), f).split(path.sep);
    return !DROP.has(top) && !(top && !rest.length && DROP_FILES.has(top)) && !f.endsWith('.a');
  } });
}

const { WebR } = await import(pathToFileURL(path.join(WEBR, 'webr.mjs')).href);
const webR = new WebR({ baseUrl: WEBR + path.sep, interactive: false });
await webR.init();
await webR.evalRVoid(`webr::mount("/mnt/lib", ${JSON.stringify(lib)}, "nodefs"); lib <- "/mnt/lib"`);
console.log(await webR.evalRString(fs.readFileSync(path.join(import.meta.dirname, 'lazy.R'), 'utf8')));

// The format webR mounts by itself: every file in one compressed block, and a list of where each starts and ends.
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const pack = (name, dirs) => {
  const files = [], parts = []; let at = 0;
  const walk = (dir, as) => { for (const f of fs.readdirSync(dir).sort()) { const p = path.join(dir, f), to = `${as}/${f}`; if (fs.statSync(p).isDirectory()) walk(p, to); else { const b = fs.readFileSync(p); files.push({ filename: to, start: at, end: at += b.length }); parts.push(b); } } };
  for (const [dir, as] of dirs) walk(dir, as);
  const data = Buffer.concat(parts), file = `${name}-${createHash('sha256').update(data).update(JSON.stringify(files)).digest('hex').slice(0, 10)}`;
  fs.writeFileSync(path.join(OUT, file + '.data.gz'), zlib.gzipSync(data, { level: 9 }));
  fs.writeFileSync(path.join(OUT, file + '.js.metadata'), JSON.stringify({ files, gzip: true, remote_package_size: at }));
  return file;
};
const start = pack('start', [...core].sort().map(p => [path.join(lib, p), '/' + p]));
const later = {};
for (const p of [...all].filter(p => !core.has(p)).sort()) later[p] = { file: pack(p, [[path.join(lib, p), '']]), deps: needs(p).filter(d => !core.has(d)) };
const versions = Object.fromEntries([...all].sort().map(p => [p, about.get(p).version]));
fs.writeFileSync(path.join(OUT, 'index.js'), `// Generated by tools/rfiles/build.mjs: do not edit by hand.\nexport default ${JSON.stringify({ start, later, versions }, null, 1)};\n`);
fs.writeFileSync(path.join(OUT, 'README.txt'), `Generated by tools/rfiles/build.mjs: do not edit by hand.

R packages compiled for the browser by the webR project (${REPO}), packed without help pages, vignettes and tests.
Each keeps its own licence, named in its DESCRIPTION file; the source code is at https://cran.r-project.org.
In meta, metafor and netmeta, tools/rfiles/lazy.R changed when imported packages load. No function was changed.
`);
const kb = f => Math.round(fs.statSync(path.join(OUT, f + '.data.gz')).size / 1024);
console.log(`start ${kb(start)} KB: ${[...core].sort().join(' ')}`);
console.log(Object.entries(later).map(([p, l]) => `${p} ${kb(l.file)}`).join(', '));
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(0);
