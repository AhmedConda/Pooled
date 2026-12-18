// Pooled: the five kinds of data, their example sets, and the R script each one becomes.
// The page runs exactly the script built here, so what you export is what ran.

export const SCENARIOS = {
  binary: {
    name: 'Two groups, events',
    short: 'Events / total in two arms',
    fn: 'metabin',
    cols: [
      { key: 'studlab', label: 'Study', type: 'text' },
      { key: 'event.e', label: 'Events (exp.)', type: 'int' },
      { key: 'n.e', label: 'Total (exp.)', type: 'int' },
      { key: 'event.c', label: 'Events (ctrl)', type: 'int' },
      { key: 'n.c', label: 'Total (ctrl)', type: 'int' },
    ],
    sm: [['OR', 'Odds ratio'], ['RR', 'Risk ratio'], ['RD', 'Risk difference']],
    smDefault: 'RR',
    methods: [['MH', 'Mantel-Haenszel'], ['Inverse', 'Inverse variance'], ['Peto', 'Peto (odds ratio only)']],
    methodDefault: 'MH',
    arms: true,
    example: {
      title: 'Acute kidney injury after TAVR vs SAVR',
      labels: { e: 'TAVR', c: 'SAVR', xlab: 'Acute kidney injury' },
      rows: [
        ['Elbadawi 2020', 145, 530, 215, 530],
        ['Fox 2013', 0, 8, 2, 18],
        ['Voudris 2019', 70, 219, 358, 950],
        ['Malik 2020', 213, 800, 345, 690],
        ['Abdelfattah 2020', 187, 762, 538, 1278],
      ],
    },
  },
  continuous: {
    name: 'Two groups, means',
    short: 'Mean, SD and n in two arms',
    fn: 'metacont',
    cols: [
      { key: 'studlab', label: 'Study', type: 'text' },
      { key: 'n.e', label: 'N (exp.)', type: 'int' },
      { key: 'mean.e', label: 'Mean (exp.)', type: 'num' },
      { key: 'sd.e', label: 'SD (exp.)', type: 'num' },
      { key: 'n.c', label: 'N (ctrl)', type: 'int' },
      { key: 'mean.c', label: 'Mean (ctrl)', type: 'num' },
      { key: 'sd.c', label: 'SD (ctrl)', type: 'num' },
    ],
    sm: [['MD', 'Mean difference'], ['SMD', 'Standardised mean difference (Hedges’ g)']],
    smDefault: 'MD',
    arms: true,
    example: {
      title: 'QRS duration with LBBAP vs BVP',
      labels: { e: 'LBBAP', c: 'BVP', xlab: 'QRS duration (ms)' },
      rows: [
        ['Jin Guo et al 2020', 21, 111.7, 12.3, 21, 130.1, 14],
        ['Kai Gu et al 2020', 10, 122.8, 17.24, 30, 141.6, 15.38],
        ['Sheng Wu et al 2020', 32, 110.8, 11.1, 54, 135.8, 20.2],
        ['Xiaofei Li et al 2020', 37, 121.8, 10.8, 54, 158.2, 21.5],
        ['Yao Wang et al 2022', 20, 131.5, 12.5, 20, 136.6, 12.9],
      ],
    },
  },
  proportion: {
    name: 'One group, proportions',
    short: 'Events / total in one arm',
    fn: 'metaprop',
    cols: [
      { key: 'studlab', label: 'Study', type: 'text' },
      { key: 'event', label: 'Events', type: 'int' },
      { key: 'n', label: 'Total', type: 'int' },
    ],
    sm: [['PLOGIT', 'Logit (default)'], ['PFT', 'Freeman-Tukey double arcsine'], ['PAS', 'Arcsine'], ['PLN', 'Log'], ['PRAW', 'Raw proportions']],
    smDefault: 'PLOGIT',
    methods: [['GLMM', 'Random intercept logistic model (GLMM)'], ['Inverse', 'Inverse variance']],
    methodDefault: 'GLMM',
    example: {
      title: 'Event rate across ten cohorts',
      labels: { xlab: 'Event rate' },
      rows: [
        ['Elbadawi 2020', 145, 530], ['Fox 2013', 0, 8], ['Voudris 2019', 70, 219],
        ['Malik 2020', 213, 800], ['Abdelfattah 2020', 187, 762], ['Mohamed 2023', 588, 830],
        ['Abdelfattah 2022', 147, 589], ['Attia 2011', 392, 943], ['Shahien 2022', 35, 319],
        ['Attia 2022', 211, 801],
      ],
    },
  },
  mean: {
    name: 'One group, means',
    short: 'Mean, SD and n in one arm',
    fn: 'metamean',
    cols: [
      { key: 'studlab', label: 'Study', type: 'text' },
      { key: 'n', label: 'N', type: 'int' },
      { key: 'mean', label: 'Mean', type: 'num' },
      { key: 'sd', label: 'SD', type: 'num' },
    ],
    sm: [['MRAW', 'Raw mean'], ['MLN', 'Log mean (skewed, positive data)']],
    smDefault: 'MRAW',
    example: {
      title: 'Mean change in a pain score',
      labels: { xlab: 'Mean change in pain score' },
      rows: [
        ['Alam et al 2019', 55, -0.5, 18.8], ['Xu et al 2018', 60, 3, 23.54],
        ['Ozbay et al 2022', 35, 6, 33.94], ['Mornos et al 2013a', 74, 2, 19.2],
        ['Mornos et al 2013b', 59, 2, 20], ['Sawaya et al 2011', 45, 2, 15.26],
      ],
    },
  },
  generic: {
    name: 'Ratios from papers',
    short: 'HR, OR or RR with its 95% CI',
    fn: 'metagen',
    cols: [
      { key: 'studlab', label: 'Study', type: 'text' },
      { key: 'est', label: 'Estimate', type: 'num' },
      { key: 'lower', label: 'Lower 95% CI', type: 'num' },
      { key: 'upper', label: 'Upper 95% CI', type: 'num' },
    ],
    sm: [['HR', 'Hazard ratio'], ['OR', 'Odds ratio'], ['RR', 'Risk ratio'], ['MD', 'Mean difference'], ['RD', 'Risk difference']],
    smDefault: 'HR',
    example: {
      title: 'Mortality, hazard ratios from five cohorts',
      labels: { xlab: 'Mortality' },
      rows: [
        ['Essien et al 2018', 0.9, 0.85, 0.95], ['Bhave et al 2012', 0.84, 0.83, 0.86],
        ['Golwala et al 2011', 0.8, 0.54, 1.17], ['Tedla et al 2017', 0.69, 0.58, 0.83],
        ['Durrani et al 2013', 0.92, 0.85, 0.99],
      ],
    },
  },
};

export const RATIO = new Set(['OR', 'RR', 'HR', 'PLN', 'MLN', 'ROM']);

export const TAU = [
  ['REML', 'Restricted maximum likelihood (REML)'],
  ['DL', 'DerSimonian-Laird'],
  ['PM', 'Paule-Mandel'],
  ['ML', 'Maximum likelihood'],
  ['SJ', 'Sidik-Jonkman'],
  ['HE', 'Hedges'],
  ['EB', 'Empirical Bayes'],
];

// Plot themes. "meta" is the package default; the others set only what differs.
export const THEMES = {
  meta: { name: 'meta default' },
  navy: {
    name: 'Navy and green',
    plot: { col_square: '#07398f', col_square_lines: '#07398f', col_diamond: '#055925', col_diamond_lines: '#055925', fontsize: 16, fs_heading: 16, squaresize: 0.8, plotwidth: 10, colgap: 1.1, spacing: 1.4 },
  },
  journal: {
    name: 'Journal ink',
    plot: { col_square: '#1b1d22', col_square_lines: '#1b1d22', col_study: '#1b1d22', col_diamond: '#8c1c24', col_diamond_lines: '#8c1c24', col_predict: '#8c1c24', font: 'serif', fontsize: 11, squaresize: 0.7, spacing: 1.1 },
  },
  revman: { name: 'RevMan 5', plot: { layout: 'RevMan5', col_square: '#2a7a2a', col_square_lines: '#2a7a2a', col_diamond: '#000000', col_diamond_lines: '#000000' } },
  jama: { name: 'JAMA', plot: { layout: 'JAMA', font: 'sans', fontsize: 10 } },
};

export const PLOT_DEFAULTS = {
  layout: 'meta', font: 'sans', fontsize: 12, fs_heading: 12,
  squaresize: 0.8, spacing: 1, plotwidth: 6, colgap: 0.2,
  col_square: '#bebebe', col_square_lines: '#bebebe', col_study: '#000000',
  col_diamond: '#bebebe', col_diamond_lines: '#000000', col_predict: '#ff0000',
  lwd: 1, xlim_lo: '', xlim_hi: '', at: '', ref: '',
  digits: 2, digits_pval: 4, show_weights: true, show_het: true, test_overall: true,
  sort: 'entered', extra: '',
  funnel_contour: false, funnel_studlab: false, funnel_col: '#1b1d22', funnel_pch: 21, funnel_cex: 1.2,
  export_dpi: 300, export_scale: 1,
  plot_lang: 'en',
  // Leave-one-out plot. Defaults are meta's own, so nothing is written to R until changed.
  loo_sort: 'entered', loo_type: 'square', loo_prediction: true,
  loo_show_pval: true, loo_show_tau2: true, loo_show_tau: true, loo_show_I2: true,
  loo_smlab: '', loo_font: 'sans', loo_fontsize: 12, loo_digits: 2,
  loo_col_bg: '#bebebe', loo_col_border: '#bebebe', loo_col: '#000000',
  loo_col_diamond: '#bebebe', loo_col_diamond_lines: '#000000', loo_col_predict: '#ff0000',
  loo_squaresize: 0.8, loo_lwd: 1, loo_spacing: 1, loo_plotwidth: 6,
  loo_xlim_lo: '', loo_xlim_hi: '', loo_at: '', loo_ref: '', loo_extra: '',
};

// Settings whose meta default depends on another setting. The sliders show these values, and a value
// is written to R only when it differs from what meta would use anyway.
export const AUTO = {
  squaresize: p => +(0.8 / (+p.spacing || 1)).toFixed(2),
  plotwidth: p => (p.layout === 'JAMA' ? 8 : 6),
  fs_heading: p => +p.fontsize,
  loo_squaresize: p => +(0.8 / (+p.loo_spacing || 1)).toFixed(2),
};
// Which setting each automatic one follows.
export const AUTO_DRIVER = { spacing: 'squaresize', layout: 'plotwidth', fontsize: 'fs_heading', loo_spacing: 'loo_squaresize' };
const isAuto = (p, k) => Math.abs(+p[k] - AUTO[k](p)) < 0.006;
// Fill every automatic setting not named in `given` from the settings it follows.
export function withAuto(p, given = {}) { for (const k of Object.keys(AUTO)) if (!(k in given)) p[k] = AUTO[k](p); return p; }

// Leave-one-out settings that mirror a forest plot setting (used by themes and "Match the forest plot").
export const LOO_FROM_FOREST = {
  loo_col_bg: 'col_square', loo_col_border: 'col_square_lines', loo_col: 'col_study',
  loo_col_diamond: 'col_diamond', loo_col_diamond_lines: 'col_diamond_lines', loo_col_predict: 'col_predict',
  loo_font: 'font', loo_fontsize: 'fontsize', loo_digits: 'digits',
};

// --- Plot language ----------------------------------------------------------
// The words meta draws in the plots, for the plot language the user picks.
// English writes nothing extra: meta's own labels are English.
export const PLOT_LANGS = [['en', 'English'], ['tr', 'Türkçe'], ['ar', 'العربية']];
const PT = {
  tr: {
    study: 'Çalışma', source: 'Kaynak', events: 'Olay', total: 'Toplam', mean: 'Ortalama', sd: 'SS',
    ci: '%95 GA', cipi: '%95 GA/TA', weight: 'Ağırlık', wC: 'Ağırlık\n(ortak)', wR: 'Ağırlık\n(rastgele)',
    exp: 'Deney', ctrl: 'Kontrol', common: 'Ortak etki modeli', random: 'Rastgele etkiler modeli', predict: 'Tahmin aralığı',
    het: 'Heterojenite: ', overall: 'Genel etki testi: ', overallC: 'Genel etki testi (ortak etki): ', overallR: 'Genel etki testi (rastgele etkiler): ',
    tot: 'Toplam', totC: 'Toplam (ortak etki)', totR: 'Toplam (rastgele etkiler)',
    totCI: 'Toplam (%95 GA)', totCCI: 'Toplam (ortak etki, %95 GA)', totRCI: 'Toplam (rastgele etkiler, %95 GA)',
    pval: 'P değeri', se: 'Standart hata', omitting: 'Hariç: ', loo: 'Birini dışarıda bırakma', prop: 'Oran',
    fixed: 'Sabit', rnd: 'Rastgele', fixrnd: 'Sabit + Rastgele',
    sm: { OR: 'Odds oranı', RR: 'Risk oranı', RD: 'Risk farkı', MD: 'Ortalama fark', SMD: 'Standartlaştırılmış ortalama fark', HR: 'Hazard oranı' },
    funnel: { PLOGIT: 'Logit dönüşümlü oran', PFT: 'Freeman-Tukey dönüşümlü oran', PAS: 'Arksinüs dönüşümlü oran', PLN: 'Log dönüşümlü oran', PRAW: 'Oran', MRAW: 'Ortalama', MLN: 'Log dönüşümlü ortalama' },
    script: ['Pooled tarafından {date} tarihinde yazılan meta-analiz betiği', '{name}: meta paketinden {fn}(){ver}', 'Aynı sonuçları ve grafikleri almak için R veya RStudio’da çalıştırın.', 'bir kez', 'Orman grafiği (dosyaya kaydetmek için filename = "forest.pdf" ekleyin)', 'Huni grafiği', 'Huni grafiği asimetrisi için Egger testi', 'Egger testi en az 10 çalışma gerektirir (sizde {k} var), bu yüzden çalıştırılmadı.', 'Birini dışarıda bırakma duyarlılık analizi'],
    names: { binary: 'İki grup, olaylar', continuous: 'İki grup, ortalamalar', proportion: 'Tek grup, oranlar', mean: 'Tek grup, ortalamalar', generic: 'Makalelerden oranlar' },
  },
  ar: {
    study: 'الدراسة', source: 'المصدر', events: 'الأحداث', total: 'المجموع', mean: 'المتوسط', sd: 'الانحراف المعياري',
    ci: 'فترة الثقة 95%', cipi: 'فترة الثقة/التنبؤ 95%', weight: 'الوزن', wC: 'الوزن\n(المشترك)', wR: 'الوزن\n(العشوائي)',
    exp: 'التجريبية', ctrl: 'الضابطة', common: 'نموذج التأثير المشترك', random: 'نموذج التأثيرات العشوائية', predict: 'فترة التنبؤ',
    het: 'عدم التجانس: ', overall: 'اختبار التأثير الكلي: ', overallC: 'اختبار التأثير الكلي (المشترك): ', overallR: 'اختبار التأثير الكلي (العشوائي): ',
    tot: 'المجموع', totC: 'المجموع (التأثير المشترك)', totR: 'المجموع (التأثيرات العشوائية)',
    totCI: 'المجموع (فترة الثقة 95%)', totCCI: 'المجموع (المشترك، فترة الثقة 95%)', totRCI: 'المجموع (العشوائي، فترة الثقة 95%)',
    pval: 'القيمة الاحتمالية', se: 'الخطأ المعياري', omitting: 'باستثناء ', loo: 'حذف دراسة في كل مرة', prop: 'النسبة',
    fixed: 'ثابت', rnd: 'عشوائي', fixrnd: 'ثابت + عشوائي',
    sm: { OR: 'نسبة الأرجحية', RR: 'نسبة الخطر', RD: 'فرق الخطر', MD: 'فرق المتوسطات', SMD: 'الفرق المعياري بين المتوسطات', HR: 'نسبة المخاطر' },
    funnel: { PLOGIT: 'النسبة بتحويل اللوجيت', PFT: 'النسبة بتحويل فريمان-توكي', PAS: 'النسبة بتحويل الجيب العكسي', PLN: 'النسبة بالتحويل اللوغاريتمي', PRAW: 'النسبة', MRAW: 'المتوسط', MLN: 'المتوسط بالتحويل اللوغاريتمي' },
    script: ['نص تحليل تلوي كتبه Pooled بتاريخ {date}', '{name}: الدالة {fn}() من حزمة meta{ver}', 'شغّله في R أو RStudio للحصول على النتائج والرسوم نفسها.', 'مرة واحدة', 'مخطط الغابة (أضف filename = "forest.pdf" لحفظه في ملف)', 'مخطط القمع', 'اختبار إيغر لعدم تماثل مخطط القمع', 'يحتاج اختبار إيغر إلى 10 دراسات على الأقل (لديك {k})، لذا لم يُشغَّل.', 'تحليل الحساسية بحذف دراسة في كل مرة'],
    names: { binary: 'مجموعتان، أحداث', continuous: 'مجموعتان، متوسطات', proportion: 'مجموعة واحدة، نسب', mean: 'مجموعة واحدة، متوسطات', generic: 'نسب من الأبحاث' },
  },
};
const plotText = p => PT[p?.plot_lang] || null;
const PROP = new Set(['PLOGIT', 'PFT', 'PAS', 'PLN', 'PRAW']);
// The columns forest() draws for each data type and layout (checked against meta in tests).
export function forestCols(scn, st) {
  const lay = st.plot?.layout || 'meta';
  const data = { binary: ['event.e', 'n.e', 'event.c', 'n.c'], continuous: ['n.e', 'mean.e', 'sd.e', 'n.c', 'mean.c', 'sd.c'], proportion: ['event.e', 'n.e'], mean: ['n.e', 'mean.e', 'sd.e'], generic: ['TE', 'seTE'] }[scn];
  const rev = { continuous: ['mean.e', 'sd.e', 'n.e', 'mean.c', 'sd.c', 'n.c'], mean: ['mean.e', 'sd.e', 'n.e'] }[scn] || data;
  const w = scn === 'proportion' && st.method === 'GLMM' ? [] : [...(st.common ? ['w.common'] : []), ...(st.random ? ['w.random'] : [])];
  if (lay === 'JAMA') return { left: ['studlab', 'effect.ci'], right: [] };
  if (lay === 'RevMan5') return { left: ['studlab', ...rev, ...w, 'effect.ci'], right: [] };
  return { left: ['studlab', ...data], right: ['effect', 'ci', ...w] };
}
const rVec = labs => (labs.some(x => x != null) ? `c(${labs.map(x => (x == null ? 'NA' : rStr(x))).join(', ')})` : null);
function forestLangArgs(scn, st) {
  const p = st.plot, L = plotText(p); if (!L) return [];
  const a = [], lay = p.layout, both = st.common && st.random, sm = st.sm;
  const smName = PROP.has(sm) ? L.prop : L.sm[sm];
  const abbr = PROP.has(sm) ? L.prop : (['MRAW', 'MLN'].includes(sm) ? L.mean : sm);
  const method = { MH: 'MH', Peto: 'Peto', GLMM: 'GLMM' }[st.method] || 'IV';
  const revHead = smName ? `${smName}\n${method}, ${both ? L.fixrnd : st.random ? L.rnd : L.fixed}, ${L.ci}` : null;
  const lab = c => {
    if (c === 'studlab') return lay === 'JAMA' ? L.source : L.study;
    if (/^event/.test(c)) return L.events;
    if (/^n(\.|$)/.test(c)) return L.total;
    if (/^mean/.test(c)) return L.mean;
    if (/^sd/.test(c)) return L.sd;
    if (c === 'ci') return L.ci;
    if (c === 'w.common') return both ? L.wC : L.weight;
    if (c === 'w.random') return both ? L.wR : L.weight;
    if (c === 'effect') return PROP.has(sm) ? L.prop : null;
    if (c === 'effect.ci') return lay === 'JAMA' ? `${abbr} (${L.ci})` : revHead;
    return null;
  };
  // Your own leftcols / rightcols in the extra arguments win: labels would no longer line up.
  if (!/\b(left|right)(cols|labs)\b/.test(p.extra || '')) {
    const { left, right } = forestCols(scn, st);
    const l = rVec(left.map(lab)), r = rVec(right.map(lab));
    if (l) a.push(`leftlabs = ${l}`);
    if (r) a.push(`rightlabs = ${r}`);
  }
  const SC = SCENARIOS[scn];
  if (SC.arms && !st.labels?.e) a.push(`label.e = ${rStr(L.exp)}`);
  if (SC.arms && !st.labels?.c) a.push(`label.c = ${rStr(L.ctrl)}`);
  if (!st.labels?.smlab && lay !== 'JAMA') { const h = lay === 'RevMan5' ? revHead : smName; if (h) a.push(`smlab = ${rStr(h)}`); }
  const txt = lay === 'RevMan5' ? [both ? L.totCCI : L.totCI, both ? L.totRCI : L.totCI] : lay === 'JAMA' ? [both ? L.totC : L.tot, both ? L.totR : L.tot] : [L.common, L.random];
  if (st.common) a.push(`text.common = ${rStr(txt[0])}`);
  if (st.random) a.push(`text.random = ${rStr(txt[1])}`);
  if (st.random && st.prediction) a.push(`text.predict = ${rStr(L.predict)}`);
  if (p.show_het) a.push(`hetlab = ${rStr(L.het)}`);
  if (p.test_overall) {
    if (st.common) a.push(`label.test.overall.common = ${rStr(both ? L.overallC : L.overall)}`);
    if (st.random) a.push(`label.test.overall.random = ${rStr(both ? L.overallR : L.overall)}`);
  }
  return a;
}

// --- R code builders -------------------------------------------------------

const rStr = s => JSON.stringify(String(s ?? ''));
const rNum = v => (v === '' || v == null || Number.isNaN(+v)) ? 'NA' : String(+v);

export function dataFrameCode(scn, rows) {
  const S = SCENARIOS[scn];
  const lines = S.cols.map(c => {
    const vals = rows.map(r => c.type === 'text' ? rStr(r[c.key]) : rNum(r[c.key]));
    return `  ${c.key.includes('.') ? '`' + c.key + '`' : c.key} = c(${vals.join(', ')})`;
  });
  return `dat <- data.frame(\n${lines.join(',\n')},\n  check.names = FALSE\n)`;
}

export function modelCode(scn, st) {
  const S = SCENARIOS[scn];
  const a = [];
  const rel = RATIO.has(st.sm);
  if (scn === 'binary') a.push('event.e, n.e, event.c, n.c');
  if (scn === 'continuous') a.push('n.e, mean.e, sd.e, n.c, mean.c, sd.c');
  if (scn === 'proportion') a.push('event, n');
  if (scn === 'mean') a.push('n, mean, sd');
  if (scn === 'generic') a.push(rel ? 'TE = log(est), lower = log(lower), upper = log(upper)' : 'TE = est, lower = lower, upper = upper');
  a.push('studlab = studlab', 'data = dat', `sm = ${rStr(st.sm)}`);
  if (S.methods && st.method && st.method !== S.methodDefault) a.push(`method = ${rStr(st.method)}`);
  if (scn === 'binary' && st.method === 'MH' && st.sm !== 'RD') { /* meta default */ }
  a.push(`common = ${st.common ? 'TRUE' : 'FALSE'}`, `random = ${st.random ? 'TRUE' : 'FALSE'}`);
  if (st.random) {
    a.push(`prediction = ${st.prediction ? 'TRUE' : 'FALSE'}`);
    const glmm = scn === 'proportion' && st.method === 'GLMM';
    if (!glmm) a.push(`method.tau = ${rStr(st.method_tau)}`);
    a.push(`method.random.ci = ${rStr(st.hk ? 'HK' : 'classic')}`);
  }
  if (scn === 'continuous' && st.sm === 'SMD') a.push('method.smd = "Hedges"');
  const L = st.labels || {};
  if (S.arms) {
    if (L.e) a.push(`label.e = ${rStr(L.e)}`);
    if (L.c) a.push(`label.c = ${rStr(L.c)}`);
  }
  if (L.left) a.push(`label.left = ${rStr(L.left)}`);
  if (L.right) a.push(`label.right = ${rStr(L.right)}`);
  return `m <- ${S.fn}(${a.join(',\n' + ' '.repeat(S.fn.length + 6))})`;
}

const csv = s => String(s).split(/[\s,;]+/).filter(Boolean).map(Number).filter(n => !Number.isNaN(n));

export function forestCode(st, obj = 'm', scn = st.scn) {
  const p = st.plot, d = PLOT_DEFAULTS, a = [obj];
  const set = (k, code) => { if (p[k] !== d[k] && p[k] !== '' && p[k] != null) a.push(code); };
  if (p.layout !== 'meta') a.push(`layout = ${rStr(p.layout)}`);
  if (st.labels?.xlab) a.push(`xlab = ${rStr(st.labels.xlab)}`);
  if (st.labels?.smlab) a.push(`smlab = ${rStr(st.labels.smlab)}`);
  const sorts = { effect: 'TE', weight: st.random ? '-w.random' : '-w.common', se: 'seTE', name: 'studlab' };
  if (obj === 'm' && sorts[p.sort]) a.push(`sortvar = ${sorts[p.sort]}`);
  if (p.xlim_lo !== '' && p.xlim_hi !== '' && !Number.isNaN(+p.xlim_lo) && !Number.isNaN(+p.xlim_hi)) a.push(`xlim = c(${+p.xlim_lo}, ${+p.xlim_hi})`);
  const at = csv(p.at); if (at.length > 1) a.push(`at = c(${at.join(', ')})`);
  if (p.ref !== '' && !Number.isNaN(+p.ref)) a.push(`ref = ${+p.ref}`);
  if (p.font !== 'sans') a.push(`fontfamily = ${rStr(p.font)}`);
  set('fontsize', `fontsize = ${p.fontsize}`);
  if (!isAuto(p, 'fs_heading')) a.push(`fs.heading = ${p.fs_heading}`);
  if (!isAuto(p, 'squaresize')) a.push(`squaresize = ${p.squaresize}`);
  set('spacing', `spacing = ${p.spacing}`);
  if (!isAuto(p, 'plotwidth')) a.push(`plotwidth = "${p.plotwidth}cm"`);
  set('colgap', `colgap = "${p.colgap}cm"`);
  set('lwd', `lwd = ${p.lwd}`);
  set('col_square', `col.square = ${rStr(p.col_square)}`);
  set('col_square_lines', `col.square.lines = ${rStr(p.col_square_lines)}`);
  set('col_study', `col.study = ${rStr(p.col_study)}`);
  set('col_diamond', `col.diamond = ${rStr(p.col_diamond)}`);
  set('col_diamond_lines', `col.diamond.lines = ${rStr(p.col_diamond_lines)}`);
  if (st.prediction) set('col_predict', `col.predict = ${rStr(p.col_predict)}`);
  set('digits', `digits = ${p.digits}`);
  set('digits_pval', `digits.pval = ${p.digits_pval}`);
  if (!p.show_weights && obj === 'm') a.push(st.random && !st.common ? 'weight.study = "same"' : 'weight.study = "same"');
  if (!p.show_het) a.push('hetstat = FALSE');
  if (p.test_overall) a.push('test.overall = TRUE');
  if (obj === 'm' && scn) a.push(...forestLangArgs(scn, st));
  if (p.extra && p.extra.trim()) a.push(p.extra.trim().replace(/^,|,$/g, ''));
  return `forest(${a.join(',\n       ')})`;
}

export function funnelCode(st) {
  const p = st.plot, a = ['m'];
  if (p.funnel_contour) a.push('contour = c(0.9, 0.95, 0.99)', 'col.contour = c("#d9d3c7", "#e7e2d8", "#f3f0ea")');
  if (p.funnel_studlab) a.push('studlab = TRUE');
  a.push(`pch = ${p.funnel_pch}`, `bg = ${rStr(p.funnel_col)}`, `col = ${rStr(p.funnel_col)}`, `cex = ${p.funnel_cex}`);
  if (st.labels?.xlab) a.push(`xlab = ${rStr(st.labels.xlab)}`);
  const L = plotText(p);
  if (L) {
    const x = L.funnel[st.sm] || L.sm[st.sm];
    if (!st.labels?.xlab && x) a.push(`xlab = ${rStr(x)}`);
    a.push(`ylab = ${rStr(L.se)}`);
  }
  if (p.font !== 'sans') a.push(`family = ${rStr(p.font)}`);
  return `funnel(${a.join(', ')})`;
}

export function looCode(st) {
  const pooled = st.random ? 'random' : 'common';
  const sorts = {
    effect: 'TE',
    precision: 'seTE',
    // order by the pooled estimate left after omitting each study
    loo: `metainf(m, pooled = "${pooled}")$TE[seq_along(m$TE)]`,
  };
  const sv = sorts[st.plot?.loo_sort];
  return `m.inf <- metainf(m, pooled = "${pooled}"${sv ? `, sortvar = ${sv}` : ''})`;
}

export const looHasP = st => !['proportion', 'mean'].includes(st.scn);
export function looForestCode(st) {
  const p = st.plot, d = PLOT_DEFAULTS, a = ['m.inf'];
  const set = (k, code) => { if (p[k] !== d[k] && p[k] !== '' && p[k] != null) a.push(code); };
  if (st.labels?.xlab) a.push(`xlab = ${rStr(st.labels.xlab)}`);
  if (p.loo_smlab && p.loo_smlab.trim()) a.push(`smlab = ${rStr(p.loo_smlab.trim())}`);
  // metainf() has no p value column for one-group data (no null hypothesis to test).
  const cols = looHasP(st) ? ['pval', 'tau2', 'tau', 'I2'] : ['tau2', 'tau', 'I2'];
  const extra = cols.filter(c => p['loo_show_' + c] !== false);
  if (extra.length < cols.length) a.push(`rightcols = c(${['effect', 'ci', ...extra].map(rStr).join(', ')})`);
  if (st.prediction && p.loo_prediction === false) a.push('prediction = FALSE');
  if (p.loo_type === 'diamond') a.push('type = "diamond"');
  if (p.loo_xlim_lo !== '' && p.loo_xlim_hi !== '' && !Number.isNaN(+p.loo_xlim_lo) && !Number.isNaN(+p.loo_xlim_hi)) a.push(`xlim = c(${+p.loo_xlim_lo}, ${+p.loo_xlim_hi})`);
  const at = csv(p.loo_at); if (at.length > 1) a.push(`at = c(${at.join(', ')})`);
  if (p.loo_ref !== '' && !Number.isNaN(+p.loo_ref)) a.push(`ref = ${+p.loo_ref}`);
  if (p.loo_font && p.loo_font !== 'sans') a.push(`fontfamily = ${rStr(p.loo_font)}`);
  set('loo_fontsize', `fontsize = ${p.loo_fontsize}`);
  set('loo_digits', `digits = ${p.loo_digits}`);
  if (!isAuto(p, 'loo_squaresize')) a.push(`squaresize = ${p.loo_squaresize}`);
  set('loo_lwd', `lwd = ${p.loo_lwd}`);
  set('loo_spacing', `spacing = ${p.loo_spacing}`);
  set('loo_plotwidth', `plotwidth = "${p.loo_plotwidth}cm"`);
  set('loo_col_bg', `col.bg = ${rStr(p.loo_col_bg)}`);
  set('loo_col_border', `col.border = ${rStr(p.loo_col_border)}`);
  set('loo_col', `col = ${rStr(p.loo_col)}`);
  set('loo_col_diamond', `col.diamond = ${rStr(p.loo_col_diamond)}`);
  set('loo_col_diamond_lines', `col.diamond.lines = ${rStr(p.loo_col_diamond_lines)}`);
  if (p.loo_col_predict !== d.loo_col_predict) a.push(`col.bg.predict = ${rStr(p.loo_col_predict)}`, `col.border.predict = ${rStr(p.loo_col_predict)}`);
  const L = plotText(p);
  let pre = '';
  if (L) {
    // metainf() names each row "Omitting <study>"; say it in the plot language.
    pre = `m.inf$studlab <- sub("^Omitting ", ${rStr(L.omitting)}, m.inf$studlab)\n`;
    if (!/\b(left|right)(cols|labs)\b/.test(p.loo_extra || '')) {
      a.push(`leftlabs = ${rStr(L.study)}`);
      a.push(`rightlabs = ${rVec(['effect', 'ci', ...extra].map(c => (c === 'ci' ? L.cipi : c === 'pval' ? L.pval : null)))}`);
    }
    if (!(p.loo_smlab && p.loo_smlab.trim())) a.push(`smlab = ${rStr(L.loo)}`);
    a.push(st.random ? `text.random = ${rStr(L.random)}` : `text.common = ${rStr(L.common)}`);
    if (st.random && st.prediction && p.loo_prediction !== false) a.push(`text.predict = ${rStr(L.predict)}`);
  }
  if (p.loo_extra && p.loo_extra.trim()) a.push(p.loo_extra.trim().replace(/^,|,$/g, ''));
  return pre + (a.length > 2 ? `forest(${a.join(',\n       ')})` : `forest(${a.join(', ')})`);
}

const SCRIPT_EN = ['Meta-analysis script written by Pooled on {date}', '{name}: {fn}() from the meta package{ver}', 'Run it in R or RStudio to get the same results and plots.', 'once', 'Forest plot (add filename = "forest.pdf" to save it to a file)', 'Funnel plot', 'Egger\'s test for funnel plot asymmetry', 'Egger\'s test needs at least 10 studies (you have {k}), so it is not run.', 'Leave-one-out sensitivity analysis'];
export function fullScript(scn, rows, st, versions) {
  const S = SCENARIOS[scn], L = plotText(st.plot);
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const k = rows.length;
  // The comments follow the plot language too.
  const c = (i, v = {}) => '# ' + (L ? L.script : SCRIPT_EN)[i].replace(/\{(\w+)\}/g, (m, x) => v[x] ?? m);
  return [
    c(0, { date }),
    c(1, { name: L ? L.names[scn] : S.name, fn: S.fn, ver: versions ? ` (meta ${versions.meta}, ${versions.R})` : '' }),
    c(2),
    '',
    `# install.packages("meta")   ${c(3)}`,
    'library(meta)',
    '',
    dataFrameCode(scn, rows),
    '',
    modelCode(scn, st),
    'summary(m)',
    '',
    c(4),
    forestCode(st, 'm', scn),
    '',
    c(5),
    funnelCode(st),
    '',
    k >= 10 ? `${c(6)}\nmetabias(m, method.bias = "Egger")` :
      `${c(7, { k })}\n# metabias(m, method.bias = "Egger")`,
    '',
    c(8),
    looCode(st),
    'm.inf',
    looForestCode(st),
    '',
  ].join('\n');
}
