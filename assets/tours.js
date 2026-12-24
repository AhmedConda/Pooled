// Pooled: what each guided tour shows. One tour per kind of data, played from the home page, and a short one per tool, opened
// by "Show me how" beside that tool. tour.js runs them; every caption here has Turkish and Arabic in tools/i18n/19-tours.txt.
//
// A tour: { title, scn, data, sub, cov, more, tab, auto, steps }, or on Convert { title, tool, at, source, steps } (see there)
//   scn: the data type it opens. data: a table from TABLES, else that type's own example. sub, cov: with that column filled in.
//   more: the analysis open under More analyses. auto: plays by itself.
// A step: { el, cap, tab, wait, do, open, links, view }
//   el: what is lit up (a selector or a function). tab: the results tab to open first. wait: what must be on the page before the
//   step is complete; true means R's own result. do: something the tour does for you when the step opens; it may run twice.
//   links: tours offered under the caption.
import { SCENARIOS } from './scenarios.js';

// 13 trials of the BCG vaccine against tuberculosis (Colditz 1994, as in metadat::dat.bcg): cases and people, vaccinated then
// not; the distance from the equator; how people were allocated. In order of publication, so a timeline reads as one.
const A = ['Random', 'Alternate', 'Systematic'];
const BCG = [
  ['Aronson 1948', 4, 123, 11, 139, 44, 0], ['Ferguson & Simes 1949', 6, 306, 29, 303, 55, 0], ['Stein & Aronson 1953', 180, 1541, 372, 1451, 44, 1],
  ['Rosenthal 1960', 3, 231, 11, 220, 42, 0], ['Rosenthal 1961', 17, 1716, 65, 1665, 42, 2], ['Coetzee & Berjak 1968', 29, 7499, 45, 7277, 27, 0],
  ['Comstock & Webster 1969', 5, 2498, 3, 2341, 33, 2], ['Frimodt-Moller 1973', 33, 5069, 47, 5808, 13, 1], ['Vandiviere 1973', 8, 2545, 10, 629, 19, 0],
  ['Comstock 1974', 186, 50634, 141, 27338, 18, 2], ['Comstock 1976', 27, 16913, 29, 17854, 33, 2], ['Hart & Sutherland 1977', 62, 13598, 248, 12867, 52, 0],
  ['TPT Madras 1980', 505, 88391, 499, 88391, 13, 0],
];
export const TABLES = {
  bcg: {
    rows: BCG.map(([studlab, a, b, c, d, lat, how]) => ({ studlab, 'event.e': a, 'n.e': b, 'event.c': c, 'n.c': d, subgroup: A[how], cov: lat })),
    labels: { e: 'BCG vaccine', c: 'No vaccine', xlab: 'Tuberculosis', sub: 'Allocation', cov: 'Latitude (degrees)' },
    source: ['Colditz et al., JAMA 1994;271:698-702', 'https://doi.org/10.1001/jama.1994.03510330076038'],
  },
};
export const sourceOf = T => T.source || TABLES[T.data]?.source || SCENARIOS[T.scn].example.source;

const $ = s => document.querySelector(s);
const field = id => () => document.getElementById(id)?.closest('.f, .chk');
const drawn = id => () => $(`#${id} svg`);
const click = s => $(s)?.click();

// ---- one tour per kind of data
const DATA = {
  binary: 'One row per study: the events and the number of patients in each arm. Paste straight from Excel, upload an Excel or CSV file, or type.',
  continuous: 'One row per study: the mean, the SD and the number of patients (N) in each arm.',
  proportion: 'One row per study: the events and the total. Pooled works on the logit scale and shows proportions.',
  mean: 'One row per study: the mean, the SD and the number of patients (N).',
  generic: 'One row per study: the ratio and its 95% confidence interval, exactly as the paper reports them.',
  cor: 'One row per study: the correlation (r) and the number of people (N).',
  rate: 'One row per study: the events and the time at risk, such as person-years. Set the unit of the time under Model.',
  inc: 'One row per study: the events and the time at risk, such as person-years, in each arm.',
  netbin: 'One row per arm, not per study: each study has a row for every treatment it compared, with events and totals.',
  netcont: 'One row per arm, not per study: each study has a row for every treatment it compared, with mean, SD and N.',
};
function kindTour(k) {
  const net = Boolean(SCENARIOS[k].network);
  return {
    title: SCENARIOS[k].name, scn: k, auto: true,
    steps: [
      { el: `#scn-tabs [data-scn="${k}"]`, cap: 'Choose the kind of data your studies report. This tour uses the example for {name}.', vars: { name: SCENARIOS[k].name } },
      { el: '#inputs .table-wrap', cap: DATA[k] },
      { el: '#checks', cap: 'Pooled checks every number as you type and says exactly what to fix, row by row.' },
      { el: '#card-model', open: true, cap: net ? 'Choose the effect measure, the reference treatment and whether smaller values are better. That sets the ranking.' : 'Choose the effect measure and the model. Every choice is written into the R script.' },
      { el: '#p-summary', tab: 'summary', wait: true, cap: net ? 'Treatments ranked by P-score, every estimate against the reference, and heterogeneity and inconsistency in plain words.' : 'The pooled result in plain words, with heterogeneity, τ² and the prediction interval beside it.' },
      ...(net ? [
        { el: '#p-netgraph .plate', tab: 'netgraph', wait: drawn('netgraph-host'), cap: 'The network graph shows which treatments were compared head-to-head, and by how many studies.' },
        { el: '#league-table', tab: 'league', wait: () => $('#league-table td'), cap: 'The league table gives every pair of treatments; Consistency checks direct against indirect evidence.', links: ['network'] },
      ] : [
        { el: '#forest-plate', tab: 'forest', wait: drawn('forest-host'), cap: 'The forest plot is drawn by meta, ready for a journal. Customise colours, columns and layout beside it.', links: ['forest'] },
        { el: '#more .more-pick', tab: 'more', wait: () => $('#more .more-pick'), cap: 'Eight more analyses and plots use the same table. Each has its own short tour:', links: ['sub', 'reg', 'tf', 'cum', 'tsa', 'bau', 'gal', 'lab'] },
      ]),
      { el: '#export', tab: 'export', wait: true, cap: 'Export plots at journal resolution, the results as CSV, and the exact R script that produced them.' },
    ],
  };
}

// ---- one short tour per tool
const pick = (k, cap) => ({ el: `#more [data-pick="${k}"]`, tab: 'more', wait: () => $(`#more [data-pick="${k}"]`), cap });
const TOOLS = {
  data: {
    title: 'Entering your data', scn: 'binary', steps: [
      { el: '#inputs .table-wrap', cap: 'One row per study. Type the numbers, or copy the cells in Excel, click the first cell here and paste.' },
      { el: '#inputs .card-h .tools', cap: 'Upload Excel or CSV reads your file. Download saves the studies in the table. If the table is empty, you get the example, with the right columns for you to type over.' },
      { el: '#inputs .row-tools', cap: 'Undo takes back your last change, even a cleared table. The two column buttons add a column for subgroup analysis or meta-regression.' },
      { el: '#checks', cap: 'Pooled checks the numbers as you type. If something is wrong, it names the study here and marks the cell.' },
      { el: '#card-labels', open: true, cap: 'Name the two groups and the outcome. Pooled uses these words in the plots and in its explanations.' },
    ],
  },
  model: {
    title: 'Choosing the model', scn: 'binary', steps: [
      { el: field('s-sm'), open: '#card-model', cap: 'Start with the effect measure. Use the one your protocol names; for events, risk ratios and odds ratios are the usual choice.' },
      { el: '#card-model .checks-row', open: '#card-model', cap: 'Random effects lets the true effect differ between studies. Common effect assumes it is the same in all of them. Choose before you see the result, not because of it.' },
      { el: field('s-tau'), open: '#card-model', cap: 'This is how R estimates the spread of the true effects between studies (τ²). REML is the default here and in meta.' },
      { el: field('c-hk'), open: '#card-model', cap: 'Hartung-Knapp allows for the uncertainty in that spread. It often widens the interval, most of all with few studies.' },
      { el: field('c-pred'), open: '#card-model', cap: 'The prediction interval shows where the true effect of a new, similar study is likely to lie. Read it with caution when there are fewer than about five studies.' },
      { el: '#p-summary', tab: 'summary', wait: true, cap: 'Pooled runs the analysis again after every change, and explains the new result here.' },
    ],
  },
  forest: {
    title: 'Forest plot', scn: 'binary', tab: 'forest', steps: [
      { el: '#forest-plate', tab: 'forest', wait: drawn('forest-host'), cap: 'Each square is one study and its line is the confidence interval. A larger square carries more weight. The diamond is the pooled result, as wide as its interval.' },
      { el: '#forest-plate', tab: 'forest', wait: drawn('forest-host'), cap: 'The upright line at 1 means no effect. When an interval crosses it, that result is compatible with no difference between the groups.' },
      { el: '#custom [data-g="theme"]', tab: 'forest', openAll: true, cap: 'Pick a theme here. It changes how the plot looks, never its numbers. Save theme keeps your settings for the next plot.' },
      { el: '#custom [data-g="data"]', tab: 'forest', openAll: true, cap: 'Under Data shown, tick the columns you want, and the lines under the plot.' },
      { el: '#custom', tab: 'forest', cap: 'The other groups set the layout, text, colours, sizes and axis. Each has its own Reset.' },
      { el: '#t-export', tab: 'forest', cap: 'When the plot is ready, download it under Export.', links: ['export'] },
    ],
  },
  figure: {
    title: 'Several outcomes in one figure', scn: 'binary', tab: 'forest', steps: [
      { el: '#fig', tab: 'forest', wait: drawn('forest-host'), open: '#fig', do: h => h.figure('empty'), cap: 'This part joins the forest plots of several outcomes in one figure. Run your first outcome, then press Add this plot.' },
      { el: '#fig-list', tab: 'forest', open: '#fig', do: h => h.figure('two'), cap: 'Next, run your second outcome above and add it too. Here the tour has added two published examples, so you can see the list. Change the title or the order of each panel here.' },
      { el: '#fig-list .fig-opts', tab: 'forest', open: '#fig', do: h => h.figure('two'), cap: 'Place the panels one under another or side by side, add letters, and give them the same axis.' },
      { el: '#fig-out', tab: 'forest', open: '#fig', do: h => { h.figure('two'); if (!$('#fig-host')) click('#fig-draw'); }, wait: drawn('fig-host'), cap: 'Draw the figure makes one picture of them all. Its download buttons are under it.' },
    ],
  },
  funnel: {
    title: 'Funnel plot', scn: 'binary', data: 'bcg', tab: 'funnel', steps: [
      { el: '#p-funnel .plate', tab: 'funnel', wait: drawn('funnel-host'), cap: 'Each dot is one study. Precise studies sit at the top. Smaller ones sit lower down, where chance spreads them out.' },
      { el: '#p-funnel .plate', tab: 'funnel', wait: drawn('funnel-host'), cap: 'Without bias, the dots spread evenly around the middle. If one lower corner is empty, small studies may be missing, or may differ from the large ones.' },
      { el: '#egger', tab: 'funnel', wait: () => $('#egger')?.textContent.trim(), cap: 'With ten studies or more, Pooled tests whether the funnel is lopsided and explains the answer here. With fewer, it tells you why it does not.' },
      { el: '#funnel-custom', tab: 'funnel', cap: 'Contour-enhanced shades the plot by p value. If the gaps are where results would not be significant, unpublished studies are a likelier reason.' },
    ],
  },
  loo: {
    title: 'Leave-one-out', scn: 'binary', tab: 'loo', steps: [
      { el: '#loo-read', tab: 'loo', wait: () => $('#loo-read')?.textContent.trim(), cap: 'Pooled takes out one study at a time and pools the rest. This sentence says whether your conclusion depends on a single study.' },
      { el: '#p-loo .plate', tab: 'loo', wait: drawn('loo-host'), cap: 'Each row is the pooled result without the study it names. A row that stands apart shows a study that moves the result.' },
      { el: '#loo-table', tab: 'loo', wait: () => $('#loo-table td'), cap: 'If I² falls a lot when one study is out, that study differs from the others. Look for the reason; do not drop it for that alone.' },
    ],
  },
  sub: {
    title: 'Subgroup analysis', scn: 'binary', data: 'bcg', sub: true, more: 'sub', steps: [
      { el: '#b-col-sub', cap: 'Subgroup column adds a column to the table. The tour has already pressed it, so the button now removes the column.' },
      { el: '#inputs .table-wrap', cap: 'Write the group of each study. Here it is how the trial divided people: at random, in turn or by a system.' },
      pick('sub', 'Then open More analyses and choose Subgroup analysis.'),
      { el: '#more-sub-body', tab: 'more', wait: () => $('#more-sub-body .readout'), cap: 'This test asks whether the effect differs between the groups by more than chance. Judge by this test, not by comparing the groups’ own p values.' },
      { el: '#forest-plate', tab: 'forest', wait: drawn('forest-host'), cap: 'The forest plot now shows each group with its own pooled result.' },
    ],
  },
  reg: {
    title: 'Meta-regression', scn: 'binary', data: 'bcg', cov: true, more: 'reg', steps: [
      { el: '#b-col-cov', cap: 'Covariate column adds a column of numbers to the table. The tour has already pressed it, so the button now removes the column.' },
      { el: '#inputs .table-wrap', cap: 'Write one number for each study, such as its year or the mean age. Here it is the latitude of the trial: how far from the equator it took place.' },
      pick('reg', 'Then open More analyses and choose Meta-regression.'),
      { el: '#more-reg-body', tab: 'more', wait: () => $('#more-reg-body .readout'), cap: 'The first sentence says how the effect changes with each unit of your number, with its interval and p value.' },
      { el: '#more-reg .plate', tab: 'more', wait: drawn('more-bubble-host'), cap: 'Each bubble is a study, and larger ones weigh more. The line is the trend across the studies.' },
      { el: '#more-reg-body', tab: 'more', wait: () => $('#more-reg-body .readout'), cap: 'Have about ten studies for each number you test. A trend between studies does not prove a cause.' },
    ],
  },
  tf: {
    title: 'Trim-and-fill', scn: 'binary', data: 'bcg', more: 'tf', steps: [
      pick('tf', 'Open More analyses and choose Trim-and-fill. It asks what would happen if some small studies were missing.'),
      { el: '#more-tf .plate', tab: 'more', wait: drawn('more-tf-host'), cap: 'Filled circles are your studies. Open circles are made-up ones, added until both sides of the funnel match.' },
      { el: '#more-tf-body', tab: 'more', wait: () => $('#more-tf-body .readout'), cap: 'Compare the adjusted result with yours. Report it as a check beside your main result, never in its place.' },
    ],
  },
  cum: {
    title: 'Cumulative meta-analysis', scn: 'binary', data: 'bcg', more: 'cum', steps: [
      pick('cum', 'Open More analyses and choose Cumulative meta-analysis. It shows how the evidence built up.'),
      { el: '#more-cum .plate', tab: 'more', wait: drawn('more-cum-host'), cap: 'Studies are added one at a time. Each row is the pooled result of that study and all those above it.' },
      { el: '#more-cum-body', tab: 'more', wait: () => $('#more-cum-body .readout'), cap: 'This sentence says after which study the interval stopped including no effect, and stayed that way.' },
      { el: '#more-custom [data-g="cum-rows"]', tab: 'more', openAll: true, cap: 'Choose the order here. For a timeline, put your table in order of year, as in this example, or use the year as a covariate.' },
    ],
  },
  tsa: {
    title: 'Trial sequential analysis', scn: 'binary', data: 'bcg', more: 'tsa', steps: [
      pick('tsa', 'Open More analyses and choose Trial sequential analysis. It asks whether there is enough evidence yet.'),
      { el: () => $('#tsa-mc')?.closest('.f'), tab: 'more', cap: 'Give the smallest effect that would matter to patients. Decide it from clinical knowledge, not from your result.' },
      { el: '#more .tsa-f', tab: 'more', cap: 'Then set the error rates you accept and how to allow for differences between the studies. The values shown are a common choice.' },
      { el: '#more-tsa-body', tab: 'more', do: () => { if (!$('#more-tsa-host svg')) click('#more [data-act="tsa"]'); }, wait: () => $('#more-tsa-host svg') && $('#more-tsa-body').textContent.trim(), cap: 'The tour has pressed Run. Pooled compares the people you have with the number you would need, and says what follows.' },
      { el: '#more-tsa-plot .plate', tab: 'more', wait: drawn('more-tsa-host'), cap: 'The line follows the evidence as trials were added. If it crosses an outer boundary, the result holds even after repeated testing.' },
      { el: '#more-tsa .note-links', tab: 'more', cap: 'Cochrane advises against basing main conclusions on this analysis. Use it as extra information.' },
    ],
  },
  bau: {
    title: 'Baujat plot', scn: 'binary', data: 'bcg', more: 'bau', steps: [
      pick('bau', 'Open More analyses and choose Baujat plot. It shows which studies cause the differences.'),
      { el: '#more-bau .plate', tab: 'more', wait: drawn('more-bau-host'), cap: 'Studies on the right differ most from the pooled result. Studies at the top change it most when they are left out.' },
      { el: '#more-bau-body', tab: 'more', wait: () => $('#more-bau-body .readout'), cap: 'The names are written out here. Read those studies again, but do not remove one only because of this plot.' },
    ],
  },
  gal: {
    title: 'Galbraith plot', scn: 'binary', data: 'bcg', more: 'gal', steps: [
      pick('gal', 'Open More analyses and choose Galbraith plot. It is also called a radial plot.'),
      { el: '#more-gal .plate', tab: 'more', wait: drawn('more-gal-host'), cap: 'The middle line is the common effect. Larger studies are further right. The studies outside the dashed lines have their names on them.' },
      { el: '#more-gal-body', tab: 'more', wait: () => $('#more-gal-body .readout'), cap: 'By chance alone, about 1 study in 20 falls outside. More than that is a sign that the studies differ.' },
    ],
  },
  lab: {
    title: 'L’Abbé plot', scn: 'binary', data: 'bcg', more: 'lab', steps: [
      pick('lab', 'Open More analyses and choose L’Abbé plot. It works for two groups with events.'),
      { el: '#more-lab .plate', tab: 'more', wait: drawn('more-lab-host'), cap: 'Each circle is a study: the event rate of one group across, and of the other group up. On the diagonal both are the same.' },
      { el: '#more-lab-body', tab: 'more', wait: () => $('#more-lab-body .readout'), cap: 'This counts the studies on each side of the diagonal and says how to read the line of the pooled result.' },
    ],
  },
  network: {
    title: 'Network results', scn: 'netbin', tab: 'netgraph', steps: [
      { el: '#p-netgraph .plate', tab: 'netgraph', wait: drawn('netgraph-host'), cap: 'Each dot is a treatment. A line joins two that were compared directly, and the number on it counts the studies.' },
      { el: '#p-summary .h3 + *', tab: 'summary', wait: () => $('#p-summary .h3 + *'), cap: 'Treatments are ranked by P-score, from 0 to 1, and higher is better. Look at the intervals too: a high rank can still be uncertain.' },
      { el: '#league-table', tab: 'league', wait: () => $('#league-table td'), cap: 'The league table compares every pair. Results from the whole network are below the diagonal, and those from direct studies only are above it.' },
      { el: '#split-read', tab: 'split', wait: () => $('#split-read')?.textContent.trim(), cap: 'Consistency compares direct with indirect evidence. If they disagree, look for the reason before you trust the ranking.' },
      { el: '#split-table', tab: 'split', wait: () => $('#split-table td'), cap: 'Each row is one pair of treatments. These tests have little power, so a high p value does not prove that the two agree.' },
    ],
  },
  export: {
    title: 'Saving and exporting', scn: 'binary', tab: 'export', steps: [
      { el: '#export .ex-opts', tab: 'export', wait: true, cap: 'Choose the resolution first. Most journals ask for 300 dpi.' },
      { el: '#export .ex-sec', tab: 'export', wait: true, cap: 'PNG and TIFF are pictures. SVG and PDF stay sharp at any size.' },
      { el: '#export .ex-sec:nth-of-type(2)', tab: 'export', wait: true, cap: 'Here you get the numbers as CSV, and the R script. Anyone can run the script in R and get the same results.' },
      { el: '#code', tab: 'code', wait: true, cap: 'This is the script. The R script tab always shows exactly what Pooled ran.' },
      { el: '.an-title .file-tools', cap: 'Download analysis keeps your data and settings in one file, and Import analysis opens it again on any computer. With a free account you can also save it online.' },
    ],
  },
};

// ---- the tours of Convert, PDF Reader, Graph Reader and Extraction Comparison. Each shows a copy of the tool (practice.js) with an example in it.
//   tool: what practice.js opens. at: the tool's place (TOOL_AT in app.js). source: where the numbers come from, or [a line that says they are made up].
const $$ = s => [...document.querySelectorAll(`#practice ${s}`)], one = s => $$(s)[0];
const part = s => () => $$(s).find(e => e.getClientRects().length);
const press = s => one(s)?.click();
// Click a picture where a person would. spots: places in its own pixels, w by h; skip those already done.
const tap = (el, spots, w, h, skip = 0) => { for (const [x, y] of spots.slice(skip)) { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x / w * r.width, clientY: r.top + y / h * r.height })); } };
const set = (s, v, type) => { const el = one(s); if (el && el.value !== v) { el.value = v; el.dispatchEvent(new Event(type, { bubbles: true })); } };
const tapGraph = n => {
  press('[data-step="points"]'); const el = one('.gr-pic'), at = $$('.gr-dot:not(.ax)').length; if (!el || at >= n) return;
  tap(el, POINTS.slice(0, 3), el.width, el.height, at);
  if (n > 3) { set('[data-now="g"]', '1', 'change'); set('[data-now="time"]', $$('.gr-out [data-i="time"]')[0]?.value.split(' ')[0] || '', 'input'); tap(el, POINTS.slice(3), el.width, el.height); }
};
// The first visit of the example figure (Proudfoot 2003): the point and both ends of its error bar, in each group.
const POINTS = [[123.5, 131], [123.5, 105.5], [123.5, 156.6], [134.8, 105.2], [134.8, 85.6], [134.8, 124.8]];
const LINES = [[702.6, 184.1], [675.3, 227.4]];   // a clear place on each curve of Moertel 1990
// Survival in the same trial, worked out from its patients (colon, in R's survival package).
const OWN = ['12 24 36 48 60', '91.8 80.3 74.3 68.1 63.4', '92.4 76.1 65.3 56.4 52.6'];
const tapLines = () => { press('[data-step="points"]'); const el = one('.gr-pic'); if (el && !one('.gr-main')) tap(el, LINES, el.width, el.height); };
// The change in blood pressure, the last row of the last table in the example paper.
const LAST = '.rd-t:last-of-type', BP = `${LAST} tr[data-key]:last-child`;
const point = () => { if (!one(`${BP}.on`)) press(`${BP} [data-rd="show"]`); };
const sourceForm = show => { if (Boolean(one('.ex-src')) !== show) press(show ? '.ex-grid [data-act="source"]' : '[data-act="src-done"]'); };
const settle = () => { for (let n = $$('.cp-cell:not(.ok)').length; n > 0; n--) { one('.cp-cell:not(.ok)').click(); press('.cp-settle input[value="a"]'); } };
const ASTHMA = ['Gibson et al., Cochrane Database Syst Rev 2002, CD001117', 'https://doi.org/10.1002/14651858.CD001117'];

const CONVERT = {
  calculator: {
    title: 'Calculator', tool: 'calc', at: 'calc', source: ['The numbers here are samples, not from a study.'], steps: [
      { el: part('.cv-paper'), wait: part('.cv-paper'), do: () => set('[data-paper]', '4 (2–6)', 'input'), cap: 'Type or paste a result as the paper prints it, such as 4 (2–6). Pooled reads it, and asks when it could mean two things.' },
      { el: () => part('.cv-menu')() || part('.cv-pick')(), wait: part('.cv-main'), cap: 'Or choose a calculator yourself. Each one says what the paper gives and what you get.' },
      { el: part('.cv-card'), wait: part('.cv-card'), do: () => { if (!one('.cv-card input[data-k]').value) press('.cv-card [data-act="example"]'); }, cap: 'Fill in what the paper gives. Here the Example button has filled in sample numbers.' },
      { el: part('.cv-out'), wait: part('.cv-out'), cap: 'The result changes as you type. Copy takes it to your table, and a note appears when the numbers do not fit together.' },
      { el: part('.cv-mode'), wait: part('.cv-mode'), cap: 'Several studies to convert? Choose Many at once and paste them from Excel. Every row gets its result beside it.' },
      { el: part('.cv-why'), wait: part('.cv-why'), open: true, cap: 'Open this to see how the result is worked out and which paper the method comes from. You can cite it in your methods.' },
    ],
  },
  paper: {
    title: 'Reading a paper', tool: 'paper', at: 'pdf', source: ['The paper here is made up, to try this with.'], steps: [
      { el: part('.pd'), wait: part('.pd-page'), cap: 'Open the PDF of a study. It stays in this browser and is not uploaded.' },
      { el: part('.rd-set'), wait: part('.rd-set'), cap: 'Pooled suggests the name of the study, and which group is the intervention and which the control. Check both, and change them here if needed.' },
      { el: part(LAST), wait: part('.rd-tabs'), do: () => { press('[data-rd="tab"][data-k="tables"]'); point(); }, cap: 'These are the results in the tables of the paper. Press one, and the paper beside it shows where it is.' },
      { el: part('.rd-text'), wait: part('.rd-tabs'), do: () => press('[data-rd="tab"][data-k="text"]'), cap: 'These come from the sentences. “Not in a table” marks a result you would miss if you read only the tables.' },
      { el: part('.ex-all'), wait: part('.rd-tabs'), do: () => { press('[data-rd="tab"][data-k="tables"]'); if (!one('.ex-all')) press(`${BP} [data-rd="add"]`); }, cap: 'Add puts a result in your data, with its page and its place in the paper as the source. Here the change in blood pressure was added.' },
      { el: part('[data-pd="graph"]'), wait: part('[data-pd="graph"]'), cap: 'If the result is only in a figure, this button sends the page to Graph Reader.' },
    ],
  },
  extract: {
    title: 'Your data', tool: 'table', at: 'pdf', source: ASTHMA, steps: [
      { el: part('.ex-wrap'), wait: part('.ex-wrap'), do: h => h.part('studies'), cap: 'One row per study: its details first, such as the country and the design, and then its results. Press a result to change it or to see where it came from.' },
      { el: part('.ex-top'), wait: part('.ex-top'), do: h => { h.part('table'); sourceForm(false); }, cap: 'Show one outcome to type its numbers yourself. More has the rest, such as pasting a sheet you already have.' },
      { el: part('.ex-src'), wait: part('.ex-src'), do: h => { h.part('table'); sourceForm(true); }, cap: 'Source keeps where a number came from: the page, the table and the words of the paper. The person who checks your work can find it at once.' },
      { el: part('.ck-box'), wait: part('.ck-box'), do: h => { h.part('table'); sourceForm(false); }, cap: 'Pooled checks the numbers while you work, for example for an SE entered as an SD. If something looks wrong, it is listed here with the reason.' },
      { el: part('.xp'), wait: part('.xp'), do: h => { h.part('table'); sourceForm(false); }, cap: 'When an outcome is ready, one click sends it to the Analyze page. Download gives you a spreadsheet, an R script or a report in Word.' },
    ],
  },
  graph: {
    title: 'Numbers from a graph', tool: 'graph', at: 'graph', source: ['Proudfoot et al., Psychol Med 2003;33:217-227', 'https://doi.org/10.1017/S0033291702007225'], steps: [
      { el: part('.gr-steps'), wait: part('.gr-steps'), cap: 'Open a picture of the figure, or paste a screenshot. Then there are three steps: say what kind of plot it is, set the axis, and click the points.' },
      { el: part('.gr-side'), wait: part('.gr-side'), do: () => press('[data-step="axis"]'), cap: 'For the axis, click two marks on it and type their values. Here they are 0 and 30.' },
      { el: part('.gr-fig'), wait: part('.gr-pic'), do: () => tapGraph(3), cap: 'Now click a point and then the ends of its error bar. The line above the picture always says what to click next.' },
      { el: part('.gr-side'), wait: part('.gr-side'), do: () => tapGraph(6), cap: 'Choose the group and the time point here. Below are the names, which you can change, and the value of each point. To correct a click, drag the point or use the arrow keys.' },
      { el: part('.gr-out table'), wait: part('.gr-out table'), do: () => tapGraph(6), cap: 'The clicks become a mean and an SD. The error bars in this figure are standard errors, so Pooled turns them into SDs with the n of each group.' },
      { el: part('.gr-send'), wait: part('.gr-send'), do: () => tapGraph(6), cap: 'Name the study and the outcome, and add the numbers to your extraction table. The figure is kept as their source.' },
    ],
  },
  curves: {
    title: 'Survival curves', tool: 'curves', at: 'graph', source: ['Moertel et al., N Engl J Med 1990;322:352-358', 'https://doi.org/10.1056/NEJM199002083220602'], steps: [
      { el: part('.gr-fig'), wait: part('.gr-pic'), do: () => tapLines(), cap: 'Set both axes, then click each curve once. Pooled follows the line by its colour and draws over it, so you can check it.' },
      { el: part('.gr-side'), wait: part('.gr-side'), do: () => tapLines(), cap: 'If a line went wrong, press “Correct this line” here. You can move its points, or draw a part of it again.' },
      { el: part('.gr-when'), wait: part('.gr-when'), do: () => { tapLines(); set('.gr-when input', '18', 'input'); }, cap: 'Type any time here, such as 18 months. Pooled reads each curve there, even where the axis has no mark, and shows the place on the figure.' },
      { el: part('.gr-risk'), wait: part('.gr-risk'), do: () => tapLines(), cap: 'Pooled reads the numbers at risk from the picture when it can, so check them here, or type them. They show how many people were still followed at each time.' },
      { el: part('.gr-main'), wait: part('.gr-main'), do: () => tapLines(), cap: 'This is the hazard ratio with its interval, by the best method your numbers allow. It is an estimate, so use the paper’s own hazard ratio if it gives one.' },
      { el: part('.cv-ways'), wait: part('.cv-ways'), do: () => tapLines(), cap: 'Here is every method that fits these numbers. When they agree, you can trust the estimate more.' },
      { el: part('.own-plate'), wait: part('.own-plate'), do: () => { tapLines(); press('[data-own="how"][data-k="points"][aria-pressed="false"]'); ['t', 0, 1].forEach((k, i) => set(`.own [data-own-row="${k}"]`, OWN[i], 'input')); }, cap: 'If you have values of your own, type them here. Pooled draws their Kaplan-Meier curve over the study’s and shows how far apart they are.' },
    ],
  },
  compare: {
    title: 'Comparing two files', tool: 'compare', at: 'compare', source: ASTHMA, steps: [
      { el: part('.cp-sides'), wait: part('.cp-sides'), cap: 'Two people extract the same studies, each in their own Excel, Google Sheets or CSV file. Open both here. Here, two numbers in the second file were changed on purpose.' },
      { el: part('.cp-sum'), wait: part('.cp-sum'), cap: 'This is how often the two files agree, counted over the values that both have.' },
      { el: part('.cp-wrap'), wait: part('.cp-wrap'), do: () => { if (!one('.cp-cell.on')) $$('.cp-cell').at(-1)?.click(); }, cap: 'Every value that differs is marked. Press one, look at the paper together, and choose the right value below the table. Here a decimal point is in the wrong place.' },
      { el: part('.cp-end'), wait: part('.cp-end'), do: settle, cap: 'When every difference is settled, download the agreed file. It also lists what was decided, and why.' },
    ],
  },
};

export const TOURS = { ...Object.fromEntries(Object.keys(SCENARIOS).map(k => [k, kindTour(k)])), ...TOOLS, ...CONVERT };
// The tour that explains what is open: a results tab, the analysis chosen under More analyses, and the kind of data.
export function tourFor(tab, scn, more) {
  if (SCENARIOS[scn].network) return { summary: scn, code: 'export', export: 'export' }[tab] || 'network';
  return { summary: scn, more: more || null, code: 'export' }[tab] ?? (tab === 'more' ? null : tab);
}
// The tours of a tool: calc, pdf, graph or compare.
export const toolTours = at => ({ calc: ['calculator'], pdf: ['paper', 'extract'], graph: ['graph', 'curves'], compare: ['compare'] }[at] || []);
