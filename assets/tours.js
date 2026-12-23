// Pooled: what each guided tour shows. One tour per kind of data, played from the home page, and a short one per tool, opened
// by "Show me how" beside that tool. tour.js runs them; every caption here has Turkish and Arabic in tools/i18n/19-tours.txt.
//
// A tour: { title, scn, data, sub, cov, more, tab, auto, steps }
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
export const sourceOf = T => TABLES[T.data]?.source || SCENARIOS[T.scn].example.source;

const $ = s => document.querySelector(s);
const field = id => () => document.getElementById(id)?.closest('.f, .chk');
const drawn = id => () => $(`#${id} svg`);
const click = s => $(s)?.click();

// ---- one tour per kind of data
const DATA = {
  binary: 'One row per study: the events and the number of patients in each arm. Paste straight from Excel, upload a CSV or type.',
  continuous: 'One row per study: the number of patients, mean and SD in each arm.',
  proportion: 'One row per study: the events and the total. Pooled works on the logit scale and shows proportions.',
  mean: 'One row per study: the number of patients, the mean and the SD.',
  generic: 'One row per study: the ratio and its 95% confidence interval, exactly as the paper reports them.',
  netbin: 'One row per arm, not per study: each study has a row for every treatment it compared, with events and totals.',
  netcont: 'One row per arm, not per study: each study has a row for every treatment it compared, with N, mean and SD.',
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
        { el: '#more .more-pick', tab: 'more', wait: () => $('#more .more-pick'), cap: 'Five more analyses run on the same table. Each has its own short tour:', links: ['sub', 'reg', 'tf', 'cum', 'tsa'] },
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
      { el: '#inputs .card-h .tools', cap: 'Paste takes a whole table and Upload CSV reads a file. Template downloads a file with the right columns, filled with the example, for you to type over.' },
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
  network: {
    title: 'Network results', scn: 'netbin', tab: 'netgraph', steps: [
      { el: '#p-netgraph .plate', tab: 'netgraph', wait: drawn('netgraph-host'), cap: 'Each dot is a treatment. A line joins two that were compared directly, and the number on it counts the studies.' },
      { el: '#p-summary', tab: 'summary', wait: true, cap: 'Treatments are ranked by P-score, from 0 to 1, and higher is better. Look at the intervals too: a high rank can still be uncertain.' },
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

export const TOURS = { ...Object.fromEntries(Object.keys(SCENARIOS).map(k => [k, kindTour(k)])), ...TOOLS };
// The tour that explains what is open: a results tab, the analysis chosen under More analyses, and the kind of data.
export function tourFor(tab, scn, more) {
  if (SCENARIOS[scn].network) return { summary: scn, code: 'export', export: 'export' }[tab] || 'network';
  return { summary: scn, more: more || null, code: 'export' }[tab] ?? (tab === 'more' ? null : tab);
}
