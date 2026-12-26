// Runs Pooled's test pages in a hidden browser and prints one line per page, plus only the checks that failed.
//   node tools/test.mjs                  the quick pages (no R)
//   node tools/test.mjs convert extract  only these pages
//   node tools/test.mjs "plots?cdn"      a page with options
// Needs Playwright: npm i -g playwright, or set PLAYWRIGHT to its folder.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const quick = ['article', 'articles', 'checks', 'compare', 'convert', 'convert-page', 'extract', 'feedback', 'graph', 'many-rows', 'own', 'owner', 'pages', 'paper', 'patients', 'pdf', 'projects', 'reader', 'results', 'sheets', 'tour'];
const args = process.argv.slice(2), pages = args.length ? args : quick;
const minutes = Number(process.env.MINUTES || 10), atOnce = Number(process.env.AT_ONCE || 3), showFails = 10;

const loadPlaywright = () => {
  const places = [process.env.PLAYWRIGHT, root, () => execSync('npm root -g').toString().trim()];
  for (const p of places) {
    try { const dir = typeof p === 'function' ? p() : p; if (dir) return createRequire(path.join(dir, 'x.js'))('playwright'); } catch { /* try the next place */ }
  }
  console.error('Playwright is missing: npm i -g playwright && npx playwright install chromium'); process.exit(2);
};

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.pdf': 'application/pdf' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const base = `http://localhost:${server.address().port}`;
const cut = s => String(s).replace(/\s+/g, ' ').slice(0, 200);
let bad = 0;

const run = async (browser, name) => {
  const [file, query = ''] = name.split('?'), t0 = Date.now(), errors = [];
  const where = file === 'all' ? 'tests.html' : `tests/${file}.html`;
  if (!fs.existsSync(path.join(root, where))) { bad++; return console.log(`✗ ${name}: there is no ${where}`); }
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }), page = await context.newPage();
  page.on('pageerror', e => errors.push(cut(e.message)));
  let sum = '', fails = [];
  try {
    await page.goto(`${base}/${where}${query && '?' + query}`);
    // tests.html counts up as it goes and says DONE at the end; convert.html?r has a second line for the methods that run in R.
    await page.waitForFunction(() => {
      const text = id => document.getElementById(id)?.textContent || '', sum = text('sum'), r = text('r');
      return /\d+ passed, \d+ failed/.test(sum) && (/DONE/.test(sum) || !/failed of \d/.test(sum)) && (!/^R methods/.test(r) || /DONE|open with/.test(r));
    }, null, { timeout: minutes * 60e3 });
  } catch { errors.unshift(`did not finish in ${minutes} minutes`); }
  sum = await page.evaluate(() => ['sum', 'r'].map(id => document.getElementById(id)?.textContent || '').filter(t => /\d+ passed/.test(t)).join(' ')).catch(() => '');
  fails = await page.evaluate(() => [...(window.convertR?.fails ?? []), ...(window.pageResult?.fails ?? [...document.querySelectorAll('#t tr')].filter(r => r.querySelector('td') && r.cells[r.cells.length - 1].textContent.trim() !== 'pass').map(r => [...r.cells].map(c => c.textContent)))].map(f => [].concat(f).join(' | '))).catch(() => []);
  const failed = sum ? [...sum.matchAll(/(\d+) failed/g)].reduce((n, m) => n + Number(m[1]), 0) : 1, ok = !failed && !/did not finish/.test(errors[0] || '');
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}: ${cut(sum) || 'no result'} (${Math.round((Date.now() - t0) / 1000)} s)`);
  if (!ok) { for (const e of errors.slice(0, 3)) console.log(`    error: ${e}`); for (const f of fails.slice(0, showFails)) console.log(`    ${cut(f)}`); if (fails.length > showFails) console.log(`    … and ${fails.length - showFails} more`); }
  await context.close();
};

const browser = await loadPlaywright().chromium.launch(), queue = [...pages];
await Promise.all(Array.from({ length: Math.min(atOnce, queue.length) }, async () => { while (queue.length) await run(browser, queue.shift()); }));
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
