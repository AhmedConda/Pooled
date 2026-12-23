// Pooled: the practice copy of the Convert tools that a guided tour shows (tours.js). The same tools as on the page, each with a
// store that lives only as long as the tour, so a tour never reads or changes the table, figures or papers you have open.
// box: an empty element; app.js moves it to the page of the tool. A tour names what it opens in T.tool.
const mem = v => ({ read: () => v, write: s => { v = structuredClone(s); } });
const shelf = () => {   // as figureStore in graph-store.js
  const m = new Map(), short = ({ id, name, changed }) => ({ id, name, changed });
  return { list: async () => [...m.values()].map(short), all: async () => [...m.values()], get: async k => m.get(k), put: async r => { m.set(r.id, { ...m.get(r.id), ...r }); }, remove: async k => { m.delete(k); } };
};
const BAD = 'This page could not load. Check your connection and reload.';

export function initPractice({ box, t, note, toast, copy, save, runR }) {
  let on = false, turn = 0, done = false, bad = false, tools = [], tab = 'table', go = () => {};   // tab: table or studies
  const quiet = () => {}, $ = s => box.querySelector(s);
  const yours = () => toast(t('This is the tour’s own copy. Close the tour to work on your table.'));

  // The table the tours use: three published trials, as the Example button loads them.
  async function example() {
    const [X, { EXAMPLE }] = await Promise.all([import('./extract.js'), import('./extract-page.js')]); let p = X.empty();
    for (const s of EXAMPLE) p = X.merge(p, X.readSheet(s)).p;
    for (const a of p.arms) p.rows[0].cells[a.id].src = { page: '5', place: 'Table 2' };
    return { X, p };
  }
  const host = name => { const el = document.createElement('div'); el.dataset.part = name; return el; };
  const show = which => { for (const el of box.querySelectorAll('[data-part]')) if (el.dataset.part !== 'paper') el.hidden = el.dataset.part !== which; };

  async function table(p, extra = {}) {
    const { initExtract } = await import('./extract-page.js'), split = document.createElement('div'), el = host('table'), side = host('paper');
    split.className = 'ex-split'; side.hidden = true; split.append(el, side); box.append(split);
    const x = initExtract({ host: el, t, note, toast: quiet, save, analyze: () => { yours(); return 0; }, project: null, store: mem({ p }), paper: { isOpen: () => false, refresh: quiet, open: yours }, go: to => { if (/^(table|studies)$/.test(to)) go(to); }, ...extra });
    x.show('table'); go = to => { if (tab === to) return; tab = to; x.show(to); }; return { x, el, split, side };
  }
  const OPEN = {
    async calc() {
      const { initConvert } = await import('./convert-page.js'), el = host('calc'); box.append(el);
      return [initConvert({ host: el, t, copy, save, note, runR, store: mem({}) })];
    },
    async table() { return [(await table((await example()).p)).x]; },
    // One made-up study with empty boxes, and the made-up paper beside it.
    async paper() {
      const [X, { initPaper }] = await Promise.all([import('./extract.js'), import('./pdf-page.js')]);
      const p = X.merge(X.empty(), X.readSheet('Study\t\tBlood pressure for intervention\t\t\tBlood pressure for control\t\t\n\t\tMean\tSD\tTotal\tMean\tSD\tTotal\nExample paper\t\t1\t1\t9\t1\t1\t9')).p;
      p.outcomes[0].name = t('Change in blood pressure'); for (const c of Object.values(p.rows[0].cells)) for (const k of ['mean', 'sd', 'n']) c[k] = '';
      let paper = null; const { x, split, side } = await table(p, { paper: { isOpen: () => !!paper?.isOpen(), refresh: () => paper?.refresh(), open: m => paper?.open(m) } });
      paper = initPaper({ host: side, split, t, toast: quiet, store: shelf(), table: x, graph: yours });
      paper.open(); side.querySelector('[data-pd="example"]').click(); return [x, paper];
    },
    async graph(eg = 'xy') {
      const { initGraph } = await import('./graph-page.js'), el = host('graph'); box.append(el); let p = (await example()).p;
      const g = initGraph({ host: el, t, note, toast: quiet, copy, save, openTable: quiet, store: shelf(), own: { get: () => null, put: () => true }, table: { read: async () => p, take: async () => yours() } });
      await g.show(); el.querySelector(eg === 'km' ? '[data-eg="km"]' : '[data-act="example"]:not([data-eg="km"])').click(); return [g];
    },
    curves() { return OPEN.graph('km'); },
    // Two people's sheets of the published trials. Two numbers in the second are changed on purpose.
    async compare() {
      const [{ EXAMPLE }, { parseTable }, { initCompare }] = await Promise.all([import('./extract-page.js'), import('./table.js'), import('./compare-page.js')]), el = host('compare'); box.append(el);
      const [a, b] = [0, 1].map(() => parseTable(EXAMPLE[0])), row = name => b.find(r => r[0] === name); a[0][1] = b[0][1] = 'Time'; row('Lahdensuo 1996')[4] = '65'; row('Neri 1996')[6] = '1.4';
      const c = initCompare({ host: el, t, toast: quiet, go: quiet, save, projects: async () => null, table: async () => ({ read: () => ({ rows: [], studies: [], outcomes: [], arms: [], fields: [] }), replace: yours }),
        store: mem({ sides: [['First person', a], ['Second person', b]].map(([who, rows]) => ({ title: t(who), sheet: { name: '', rows, merges: [], blanks: 0 } })) }) });
      await c.show(); return [c];
    },
  };

  return {
    get on() { return on; }, ready: () => done, failed: () => bad, part: to => go(to), tab: () => tab,
    async open(tool) {
      const mine = ++turn; box.replaceChildren(); box.hidden = false; on = true; done = bad = false; tools = []; tab = 'table'; go = quiet;
      document.documentElement.classList.add('practising');
      try { const x = await OPEN[tool](); if (mine === turn) { tools = x; done = true; } } catch { if (mine === turn) { bad = true; const el = document.createElement('p'); el.className = 'ph'; el.textContent = t(BAD); box.replaceChildren(el); } }
    },
    close() { turn++; on = false; tools = []; box.replaceChildren(); box.hidden = true; document.documentElement.classList.remove('practising'); },
    redraw() { for (const x of tools) x.redraw?.(); },
  };
}
