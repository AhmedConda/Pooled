// Pooled: the "More analyses" tab for two-group and one-group data. Each analysis runs in R
// on the model the page has just fitted (m, dat), and every number comes from meta,
// metafor (meta-regression) or RTSA (trial sequential analysis).
import { subgroupText, metaregText, trimfillText, cumulativeText, settledAt, tsaText, baujatTop, baujatText, galbraithText, labbeText } from './article.js';
import { ONE_GROUP, metaregCode, bubbleCode, trimfillCode, trimfillFunnelCode, cumCode, cumForestCode, tsaCode, tsaPlotCode, tsaMC, tsaAvailable, cumSort, baujatCode, galbraithCode, labbeCode, pooledBy, TSA_DEFAULTS } from './scenarios.js';

export function initMore(h) {
  const { $, t, esc, fmt, fmtP, pText, ltr, smName } = h;
  const plots = {};
  let tsaOn = false;   // once you run a TSA, it reruns with the results
  // One analysis at a time: the cards at the top pick it, and only that one is shown and run in R.
  const KINDS = [
    ['sub', 'Subgroup analysis', 'Does the effect differ between groups of studies?'],
    ['reg', 'Meta-regression', 'Does a study-level number explain the differences?'],
    ['tf', 'Trim-and-fill', 'What if small studies are missing?'],
    ['cum', 'Cumulative meta-analysis', 'How did the evidence build up, study by study?'],
    ['tsa', 'Trial sequential analysis', 'Is there enough evidence to be conclusive?'],
    ['bau', 'Baujat plot', 'Which studies cause the differences?'],
    ['gal', 'Galbraith plot', 'Which studies lie outside what chance explains?'],
    ['lab', 'L’Abbé plot', 'Does the effect change with the event rate?'],
  ];
  const NOTE = { sub: 'subgroups', reg: 'metareg', tf: 'trimfill', cum: 'cumulative', tsa: 'tsa', bau: 'baujat', gal: 'galbraith', lab: 'labbe' };   // its note on the Learn page
  let pick = null;
  try { const p = localStorage.getItem('pooled.more'); if (KINDS.some(([k]) => k === p)) pick = p; } catch { /* storage unavailable */ }

  const dl = key => `<div class="tools dl" data-plot="${key}">${['PNG', 'SVG', 'PDF'].map(f => `<button class="btn sm" type="button" data-fmt="${f.toLowerCase()}">${f}</button>`).join('')}</div>`;
  const sec = (id, title, body) => `<section class="more-sec" id="more-${id}" aria-labelledby="more-${id}-h"><h3 id="more-${id}-h">${esc(t(title))}</h3>${body}<div id="more-text"></div>${NOTE[id] ? h.note(NOTE[id]) : ''}</section>`;
  // The plot, with its settings beside it. The panel belongs to app.js, which owns the plot settings.
  const plate = key => `<div class="plot-bench"><div class="plot-col"><div class="plot-bar"><span class="plot-meta"></span><button class="btn sm" type="button" id="b-more-custom" aria-controls="more-custom">${esc(t('Customise'))}</button></div>
      <figure class="plate result-plate"><div class="plot-host" id="more-${key}-host"><p class="ph">${esc(t('Drawing…'))}</p></div></figure>${dl(key)}</div>
      <aside class="custom" id="more-custom" aria-label="${esc(t('Plot settings'))}"></aside></div>`;
  const say = text => { const e = $('more-text'); if (e) e.innerHTML = h.article(text); };   // its interpretation, to copy; empty until there is a result
  function panel() {
    const box = $('more-custom'); if (!box) return;
    box.innerHTML = h.custom(pick);
    box.closest('.plot-bench').classList.toggle('closed', !h.customOpen());
    $('b-more-custom').setAttribute('aria-expanded', String(h.customOpen()));
  }

  function frame() {
    const f = h.fit(), m = h.cur(), scn = h.scn();
    const tsaOk = tsaAvailable(scn, m.sm);
    const T = { ...TSA_DEFAULTS, ...(m.tsa || {}) };
    const ratio = ['RR', 'OR'].includes(m.sm);
    const mcPh = ratio ? '0.8' : m.sm === 'RD' ? '-0.05' : '5';
    const cards = KINDS.map(([k, title, d]) => `<button type="button" class="mp" data-pick="${k}" aria-pressed="${pick === k}">${h.glyphs[k] || ''}<span class="mp-t">${esc(t(title))}</span><span class="mp-d">${esc(t(d))}</span></button>`);
    // The test is part of the Funnel plot tab. People look for it here too, so this card opens it there.
    cards.splice(3, 0, `<button type="button" class="mp" data-act="funnel">${h.glyphs.egg}<span class="mp-t">${esc(t('Egger’s test'))}</span><span class="mp-d">${esc(t('Is the funnel plot lopsided? Opens the Funnel plot tab.'))}</span></button>`);
    const S = {
      sub: () => sec('sub', 'Subgroup analysis', m.use_sub ? `<div id="more-sub-body"></div>` :
        `<p>${t('Compares the pooled effect between groups of studies, such as trial design or region, and tests whether the difference is more than chance.')}</p><button class="btn" type="button" data-act="add-sub">${esc(t('Add a subgroup column'))}</button>`),
      reg: () => sec('reg', 'Meta-regression', m.use_cov ? `<div id="more-reg-body"><p class="ph">${esc(t('Running in R…'))}</p></div>${plate('bubble')}` :
        `<p>${t('Tests whether a study-level number, such as publication year or mean age, explains differences between the studies’ effects.')}</p><button class="btn" type="button" data-act="add-cov">${esc(t('Add a covariate column'))}</button>`),
      tf: () => sec('tf', 'Trim-and-fill', `<div id="more-tf-body"><p class="ph">${esc(t('Running in R…'))}</p></div>${plate('tf')}`),
      cum: () => sec('cum', 'Cumulative meta-analysis', `<div id="more-cum-body"><p class="ph">${esc(t('Running in R…'))}</p></div>${plate('cum')}`),
      tsa: () => sec('tsa', 'Trial sequential analysis', tsaOk ? `
        <p>${t('Asks whether the meta-analysis has enough participants to be conclusive, allowing for repeated testing as trials accumulate. It needs the smallest effect worth detecting.')}</p>
        <div class="fields tsa-f">
          <label class="f"><span>${esc(t(ratio ? 'Smallest effect worth detecting ({sm})' : 'Smallest effect worth detecting ({sm})', { sm: m.sm }))}</span><input id="tsa-mc" type="text" inputmode="decimal" autocomplete="off" value="${esc(T.mc)}" placeholder="${mcPh}"></label>
          <label class="f"><span>${esc(t('Type I error (alpha)'))}</span><select id="tsa-alpha">${[[0.05, '5%'], [0.01, '1%']].map(([v, l]) => `<option value="${v}"${+T.alpha === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="f"><span>${esc(t('Power'))}</span><select id="tsa-power">${[[0.8, '80%'], [0.9, '90%']].map(([v, l]) => `<option value="${v}"${+T.power === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="f"><span>${esc(t('Heterogeneity correction'))}</span><select id="tsa-adj">${[['D2', 'D² (diversity)'], ['I2', 'I²'], ['tau2', 'τ²']].map(([v, l]) => `<option value="${v}"${T.adj === v ? ' selected' : ''}>${esc(t(l))}</option>`).join('')}</select></label>
        </div>
        <p class="hint">${esc(ratio ? t('For example 0.8 for a 20% relative reduction. Leave empty to use {d}.', { d: mcPh }) : m.sm === 'RD' ? t('As a proportion: -0.05 is 5 fewer events per 100 patients. Leave empty to use {d}.', { d: mcPh }) : t('Required: the smallest difference that matters to patients, in the units of the outcome.'))}</p>
        <button class="btn primary" type="button" data-act="tsa">${esc(t(tsaOn ? 'Run again' : 'Run trial sequential analysis'))}</button>
        <div id="more-tsa-body"></div><div id="more-tsa-plot" hidden>${plate('tsa')}</div>` :
        `<p>${t('Trial sequential analysis needs two-group data with a risk ratio, odds ratio, risk difference or mean difference.')}</p>`),
      bau: () => sec('bau', 'Baujat plot', `<div id="more-bau-body"><p class="ph">${esc(t('Running in R…'))}</p></div>${plate('bau')}`),
      gal: () => sec('gal', 'Galbraith plot', `<div id="more-gal-body"><p class="ph">${esc(t('Running in R…'))}</p></div>${plate('gal')}`),
      lab: () => sec('lab', 'L’Abbé plot', scn === 'binary' ? `<div id="more-lab-body"><p class="ph">${esc(t('Running in R…'))}</p></div>${plate('lab')}` :
        `<p>${t('The L’Abbé plot compares the event rates of two groups, so it needs two-group data with events.')}</p>`),
    };
    $('more').innerHTML = `
      <p class="readout">${t('Choose an analysis. It runs in R on the same studies and model.')}</p>
      <div class="more-pick" role="group" aria-label="${esc(t('More analyses'))}">${cards.join('')}</div>
      ${pick ? S[pick]() : `<p class="ph more-none">${esc(t('Pick one of the analyses above to see it here.'))}</p>`}`;
    panel();
    void f;
  }

  async function draw(key, call, w, hgt, label, forest = false) {
    const host = $(`more-${key}-host`); if (!host) return;
    const r = forest ? await h.forestSVG(call) : await h.plotSVG(call, w, hgt);
    if (!r.ok) { host.innerHTML = `<p class="ph">${esc(t('R could not draw the plot: {error}', { error: r.error }))}</p>`; plots[key] = null; return; }
    plots[key] = { svg: h.mountSVG(host, r.value, r.size, label), size: r.size, call };
  }

  const drawBubble = () => draw('bubble', bubbleCode(h.cfg()), 7, 5.6, t('Bubble plot'));
  const drawFilled = () => draw('tf', trimfillFunnelCode(h.cfg()), 7, 5.6, t('Funnel plot with filled studies'));
  const drawTsa = () => draw('tsa', tsaPlotCode(h.cfg()), 9, 5.5, t('Trial sequential analysis plot'));
  const drawBaujat = () => draw('bau', baujatCode(h.cfg()), 6.4, 6.4, t('Baujat plot'));
  const drawGalbraith = () => draw('gal', galbraithCode(h.cfg()), 7, 5.6, t('Galbraith plot'));
  const drawLabbe = () => draw('lab', labbeCode(h.cfg()), 6.4, 6.4, t('L’Abbé plot'));
  // A setting of the plot has changed: draw it again and leave the rest of the tab, and the slider in your hand, alone.
  async function restyle() {
    if (!h.fit() || h.fit().net || h.fit().preview) return;
    if (pick === 'cum') await cumulative();   // the order of the studies is one of its settings
    else if (pick === 'reg' && plots.bubble) await drawBubble();
    else if (pick === 'tf' && plots.tf) await drawFilled();
    else if (pick === 'tsa' && plots.tsa) await drawTsa();
    else if (pick === 'bau' && plots.bau) await drawBaujat();
    else if (pick === 'gal' && plots.gal) await drawGalbraith();
    else if (pick === 'lab' && plots.lab) await drawLabbe();
  }

  // ---- each analysis
  function subgroup() {
    const f = h.fit(), box = $('more-sub-body'); if (!box) return;
    if (!f.subgroup) { box.innerHTML = `<p>${esc(t('Run the analysis to see the subgroups.'))}</p>`; return; }
    const G = f.subgroup;
    box.innerHTML = `<p class="readout">${t('<b>Test for subgroup differences:</b> Q = {q}, df = {df}, {p}.', { q: fmt(G.Q_b, 2), df: G.df_b, p: pText(G.p_b) })} ${t(G.p_b < 0.05 ? 'The pooled effect differs between subgroups more than chance would explain.' : 'No clear evidence that the effect differs between subgroups.')}</p>
      <p>${t('Each subgroup’s pooled estimate is in Summary, and the forest plot shows the studies grouped by subgroup. You can customise it there.')} <button class="linkish" type="button" data-act="forest">${esc(t('Open the forest plot'))}</button></p>`;
    say(subgroupText(G, h.cur().labels.sub || '', h.words()));
  }

  async function metareg() {
    const f = h.fit(), m = h.cur(), box = $('more-reg-body'); if (!box) return; say('');
    const r = await h.runR(`${metaregCode(m)}\nmr <<- mr\npooled_metareg(mr, m)`);
    if (!box.isConnected) return;
    if (!r.ok) { box.innerHTML = `<p class="err-box">${esc(t('R could not run the meta-regression: {error}', { error: r.error }))}</p>`; return; }
    const R = r.value, name = m.labels.cov || t('the covariate');
    const i = R.term.findIndex(x => x !== 'intrcpt');
    const b = R.est[i], lo = R.lower[i], hi = R.upper[i];
    const rel = R.log_scale, other = { ZCOR: 'Fisher’s z', IRS: 'square root', PLOGIT: 'logit', PAS: 'arcsine', PFT: 'Freeman-Tukey' }[m.sm];   // pooled on a scale of its own, that has no units to speak of
    const eff = other ? t('Each 1-unit increase in {cov} changes the {measure} by <b>{x}</b> (95% CI {lo} to {hi}) on the {scale} scale, {p}.', { cov: esc(name), measure: esc(smName(m.sm).toLocaleLowerCase()), scale: t(other), x: fmt(b, 3), lo: fmt(lo, 3), hi: fmt(hi, 3), p: pText(R.p[i]) }) : rel ? t('Each 1-unit increase in {cov} multiplies the {measure} by <b>{x}</b> (95% CI {lo} to {hi}), {p}.', { cov: esc(name), measure: esc(smName(m.sm).toLocaleLowerCase()), x: fmt(Math.exp(b), 3), lo: fmt(Math.exp(lo), 3), hi: fmt(Math.exp(hi), 3), p: pText(R.p[i]) })
      : t('Each 1-unit increase in {cov} changes the {measure} by <b>{x}</b> (95% CI {lo} to {hi}), {p}.', { cov: esc(name), measure: esc(smName(m.sm).toLocaleLowerCase()), x: fmt(b, 3), lo: fmt(lo, 3), hi: fmt(hi, 3), p: pText(R.p[i]) });
    const H = [t('Term'), t('Estimate'), t('SE'), t('95% CI'), 'p'].map(esc);
    const rows = R.term.map((term, j) => `<tr><td data-l="${H[0]}">${ltr(esc(term === 'intrcpt' ? t('Intercept') : name))}</td><td data-l="${H[1]}">${ltr(fmt(R.est[j], 4))}</td><td data-l="${H[2]}">${ltr(fmt(R.se[j], 4))}</td><td data-l="${H[3]}">${ltr(`[${fmt(R.lower[j], 4)}; ${fmt(R.upper[j], 4)}]`)}</td><td data-l="${H[4]}">${ltr(fmtP(R.p[j]))}</td></tr>`).join('');
    box.innerHTML = `<p class="readout">${eff} ${R.R2 != null ? t('The covariate explains about {r2}% of the between-study variance (R²); τ² left over is {tau2}.', { r2: fmt(R.R2, 0), tau2: fmt(R.tau2, 4) }) : ''} ${R.k < 10 ? t('With {k} studies, meta-regression has little power; the Cochrane Handbook suggests at least 10 per covariate.', { k: R.k }) : ''}</p>
      <div class="scroll"><table class="data stack"><thead><tr>${H.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
      <p class="plot-meta">${esc(t(rel ? 'Coefficients are on the log scale.' : other ? 'Coefficients are on the scale the studies are pooled on, not in the units of the effect measure.' : 'Coefficients are in the units of the effect measure.'))} ${esc(t('Test of the covariate: {test} = {v}, {p}.', { test: R.test === 't' ? 'F' : 'QM', v: fmt(R.QM, 2), p: pText(R.QMp) }))}</p>`;
    say(metaregText(R, name, other && t(other), h.words()));
    await drawBubble();
    void f;
  }

  async function trimfill() {
    const m = h.cur(), f = h.fit(), box = $('more-tf-body'); if (!box) return; say('');
    const cannot = text => { box.innerHTML = `<p class="readout">${text}</p>`; $('more-tf').querySelectorAll('.plot-bench').forEach(x => { x.hidden = true; }); plots.tf = null; };
    if (f.k < 3) return cannot(t('Trim-and-fill needs at least 3 studies that can be pooled, and there are {k}.', { k: f.k }));
    const r = await h.runR(`${trimfillCode()}\ntf <<- tf\npooled_trimfill(tf, m)`);
    if (!box.isConnected) return;
    if (!r.ok) { box.innerHTML = `<p class="err-box">${esc(t('R could not run trim-and-fill: {error}', { error: r.error }))}</p>`; $('more-tf-host').innerHTML = ''; return; }
    const T = r.value, A = T.adjusted, O = T.original, W = h.words();
    if (T.k0 == null || A.est == null) return cannot(t('Trim-and-fill gave no answer for these studies, so it says nothing about asymmetry.'));
    const ci = P => `${W.show(P.est)} [${W.show(P.lower)}; ${W.show(P.upper)}]`;
    box.innerHTML = `<p class="readout">${T.k0 > 0
      ? t('Trim-and-fill added <b>{k0}</b> hypothetical studies on the {side} of the funnel plot (open circles). The adjusted estimate is {adj}, against {orig} from the studies you entered.', { k0: T.k0, side: t(T.side === 'left' ? 'left' : 'right'), adj: ltr(ci(A)), orig: ltr(ci(O)) })
      : t('Trim-and-fill found no asymmetry to fill, so the estimate is unchanged: {orig}.', { orig: ltr(ci(O)) })} ${t('It is a sensitivity analysis: it shows what the result might be if small-study effects come from missing studies, not a corrected answer.')}</p>`;
    say(trimfillText(T, f.k, W));
    await drawFilled();
  }

  async function cumulative() {
    const m = h.cur(), f = h.fit(), box = $('more-cum-body'); if (!box) return; say('');
    const r = await h.runR(`${cumCode(h.cfg())}\nm.cum <<- m.cum\npooled_cum(m.cum, m)`);
    if (!box.isConnected) return;
    if (!r.ok) { box.innerHTML = `<p class="err-box">${esc(t('R could not run the cumulative meta-analysis: {error}', { error: r.error }))}</p>`; return; }
    const C = r.value, first = settledAt(C, f.null_effect), sort = cumSort(h.cfg());
    box.innerHTML = `<p class="readout">${t({ seTE: 'Studies are added one at a time, the most precise first.', 'dat$cov': 'Studies are added one at a time in the order of {covariate}, lowest first.' }[sort] || 'Studies are added one at a time in the order of your table, so sort the table by year first for a timeline.', { covariate: esc(m.labels.cov || t('the covariate')) })} ${ONE_GROUP.includes(h.scn()) ? '' : first >= 0
      ? t('The pooled result has excluded no effect since <b>{study}</b> was added ({n} of {k} studies).', { study: esc(C.studlab[first]), n: first + 1, k: C.studlab.length })
      : t('The pooled result does not yet clearly exclude no effect.')}</p>`;
    say(cumulativeText(C, { seTE: 'precision', 'dat$cov': 'cov' }[sort] || '', m.labels.cov || t('the covariate'), f.null_effect, h.words()));
    await draw('cum', cumForestCode(h.cfg()), 0, 0, t('Cumulative forest plot'), true);
  }

  async function tsa(run = false) {
    const box = $('more-tsa-body'); if (!box) return;
    if (!run && !tsaOn) return;
    tsaOn = true; say('');
    const m = h.cur(), scn = h.scn();
    if (tsaMC(scn, h.cfg()) == null) { box.innerHTML = `<p class="err-box">${esc(t('Enter the smallest difference worth detecting first. Trial sequential analysis needs it, and only you can judge it for this outcome.'))}</p>`; $('tsa-mc').focus(); return; }
    box.innerHTML = `<p class="ph">${esc(t('Loading the RTSA package (first time only) and running…'))}</p>`;
    try { await h.ensurePackages(['RTSA']); } catch (e) { box.innerHTML = `<p class="err-box">${esc(t('The RTSA package could not be loaded: {error}', { error: String(e?.message || e) }))}</p>`; return; }
    const r = await h.runR(`${tsaCode(scn, h.cfg())}\ntsa <<- tsa\npooled_tsa(tsa, random = ${m.random ? 'TRUE' : 'FALSE'})`);
    if (!box.isConnected) return;
    if (!r.ok) {
      const why = /opposite sign/.test(r.error) ? t('RTSA could not work out a required information size for this effect. The smallest effect worth detecting is probably too small for these data; try a larger one.')
        : /reached already at the first study/.test(r.error) ? t('The required information size is already reached by the first study, so there is nothing to monitor. The smallest effect worth detecting may be too large; try a smaller one.')
        : t('R could not run the trial sequential analysis: {error}', { error: r.error });
      box.innerHTML = `<p class="err-box">${esc(why)}</p>`; $('more-tsa-plot').hidden = true; return;
    }
    if (!m.tsa.ran) { m.tsa.ran = true; h.persist(); h.renderCode(); }
    const T = r.value, pct = T.ris > 0 ? Math.round(100 * T.ais / T.ris) : null;
    const verdict = T.crossed ? t('The cumulative Z-curve <b>crossed the monitoring boundary</b>: the evidence supports an effect, even allowing for repeated testing. That does not settle risk of bias or differences between the studies.')
      : T.ais >= T.ris ? t('The required information size is reached without crossing the boundary: an effect as large as the one you set is unlikely.')
      : t('The Z-curve has not crossed the boundary and only <b>{pct}%</b> of the required information is in, so the evidence is <b>not yet conclusive</b>; more trials are needed.', { pct });
    const ci = T.lower == null ? '' : t(T.unadjusted
      ? '95% CI: {est} [{lo}; {hi}], not adjusted for repeated testing, because there is already more information than required. RTSA estimates this with its own model, so it can differ slightly from the main result.'
      : 'TSA-adjusted 95% CI: {est} [{lo}; {hi}]. RTSA estimates this with its own model, so it can differ slightly from the main result.', { est: fmt(T.est, 2), lo: fmt(T.lower, 2), hi: fmt(T.upper, 2) });
    box.innerHTML = `<div class="stats tsa-stats">
        <div class="stat"><div class="t">${esc(t('Required information size'))}</div><div class="n">${ltr(Math.round(T.ris).toLocaleString())}</div><p>${esc(t('Participants needed, adjusted for heterogeneity and repeated testing.'))}</p></div>
        <div class="stat"><div class="t">${esc(t('Accrued information'))}</div><div class="n">${ltr(Math.round(T.ais).toLocaleString())}</div><p>${esc(t('{pct}% of the required size.', { pct: pct ?? '—' }))}</p></div>
      </div>
      <p class="readout">${verdict} ${ci}</p>
      ${T.warnings?.length ? `<div class="notes"><p><b>${esc(t('Notes from RTSA'))}</b></p>${T.warnings.map(w => `<p dir="ltr">${esc(w)}</p>`).join('')}</div>` : ''}`;
    const set = { ...TSA_DEFAULTS, ...m.tsa };
    say(tsaText(T, { ...set, effect: `${m.sm} ${tsaMC(scn, h.cfg())}`, adj: m.random ? t({ D2: 'D² (diversity)', I2: 'I²', tau2: 'τ²' }[set.adj]) : '' }, h.words()));
    $('more-tsa-plot').hidden = false;
    await drawTsa();
    const again = $('more').querySelector('[data-act="tsa"]'); if (again) again.textContent = t('Run again');   // gone if another analysis was picked meanwhile
  }

  // The three plots of single studies: what R read from them in words, then the plot.
  async function studies(key, code, words, text, paint) {
    const box = $(`more-${key}-body`); if (!box) return; say('');
    if (h.fit().k < 3 && key !== 'lab') {
      box.innerHTML = `<p class="readout">${t('This plot needs at least 3 studies that can be pooled, and there are {k}.', { k: h.fit().k })}</p>`;
      box.parentElement.querySelector('.plot-bench').hidden = true; plots[key] = null; return;
    }
    const r = await h.runR(code);
    if (!box.isConnected) return;
    box.innerHTML = r.ok ? `<p class="readout">${words(r.value)}</p>` : `<p class="err-box">${esc(t('R could not draw the plot: {error}', { error: r.error }))}</p>`;
    if (r.ok) say(text(r.value, h.words()));
    await paint();
  }
  const list = x => (Array.isArray(x) ? x : [x]), bold = x => `<b>${ltr(esc(x))}</b>`;
  const baujat = () => studies('bau', `pooled_baujat(m, "${pooledBy(h.cfg())}")`, B => {
    const { right, high, same, pct } = baujatTop(B);
    return `${pct != null ? t('{study} adds the most to the heterogeneity: {pct}% of the total.', { study: bold(right), pct: fmt(pct, 0) }) : ''} ${same
      ? t('Leaving it out also changes the pooled result the most.') : t('Leaving out {study} changes the pooled result the most.', { study: bold(high) })} ${t('Studies further right differ more from the pooled result, and studies higher up move it more. Look first at the methods and the data of a study at the top right, before you think of leaving it out.')}`;
  }, baujatText, drawBaujat);
  const outside = G => list(G.studlab).filter((_, i) => list(G.outside)[i]);
  const galbraith = () => studies('gal', 'pooled_galbraith(m)', G => {
    const out = outside(G), some = out.slice(0, 8).map(bold).join(t(', ')) + (out.length > 8 ? '…' : '');
    return `${out.length ? t('Outside the 95% lines: {n} of {k} studies ({names}).', { n: out.length, k: G.k, names: some }) : t('All {k} studies lie inside the 95% lines.', { k: G.k })} ${t('If the studies differed only by chance, about 1 in 20 would lie outside. The middle line is the common effect, and larger studies are further right.')}`;
  }, (G, W) => galbraithText(outside(G), G.k, W), drawGalbraith);
  const labbe = () => studies('lab', 'pooled_labbe(m)', V => {
    const m = h.cur(), e = esc(m.labels.e || t('the experimental group')), both = m.common && m.random;
    return `${t('The event rate was lower with {e} in {a} of {k} studies, and higher in {b}.', { e, a: V.lower, b: V.higher, k: V.k })} ${t('Studies below the diagonal had fewer events with {e}, and larger circles weigh more.', { e })} ${both
      ? t('The solid line is the random effects result and the dashed line the common effect result.') : t('The line is the pooled result.')} ${t('If the studies follow it from left to right, the effect is much the same at low and high event rates.')}`;
  }, (V, W) => labbeText(V, h.cur().labels.e || t('the experimental group'), h.cur().labels.c || t('the control group'), W), drawLabbe);

  async function render() {
    if (!h.fit() || h.fit().net) return;
    frame();
    await run();
  }
  async function run() {
    if (pick === 'sub') subgroup();
    else if (pick === 'reg' && h.cur().use_cov) await metareg();
    else if (pick === 'tf') await trimfill();
    else if (pick === 'cum') await cumulative();
    else if (pick === 'tsa') await tsa(false);
    else if (pick === 'bau') await baujat();
    else if (pick === 'gal') await galbraith();
    else if (pick === 'lab' && h.scn() === 'binary') await labbe();
  }

  // ---- events
  const saveTsa = () => {
    const m = h.cur(); m.tsa = { ...TSA_DEFAULTS, ...(m.tsa || {}) };
    const mc = $('tsa-mc').value.trim().replace(',', '.');
    m.tsa.mc = mc === '' || !Number.isFinite(+mc) ? '' : +mc;
    m.tsa.alpha = +$('tsa-alpha').value; m.tsa.power = +$('tsa-power').value; m.tsa.adj = $('tsa-adj').value;
    h.persist(); h.renderCode();
  };
  $('more').addEventListener('change', e => { if (e.target.closest('.tsa-f')) saveTsa(); });
  $('more').addEventListener('click', async e => {
    const c = e.target.closest('[data-pick]');
    if (c) {
      if (pick === c.dataset.pick) return;
      pick = c.dataset.pick;
      try { localStorage.setItem('pooled.more', pick); } catch { /* fine */ }
      h.picked(); frame();
      $('more').querySelector(`[data-pick="${pick}"]`)?.focus();
      await run();
      return;
    }
    const a = e.target.closest('[data-act]');
    if (a) {
      const act = a.dataset.act;
      if (act === 'add-sub') h.toggleExtra('sub');
      else if (act === 'add-cov') h.toggleExtra('cov');
      else if (act === 'forest' || act === 'funnel') h.selectTab(act);
      else if (act === 'tsa') { saveTsa(); a.disabled = true; try { await tsa(true); } finally { a.disabled = false; } }
      return;
    }
    const b = e.target.closest('[data-fmt]'); if (!b) return;
    const key = b.closest('[data-plot]').dataset.plot, P = plots[key];
    if (!P) { h.toast(t('That plot is not available.')); return; }
    b.disabled = true;
    try { await h.downloadPlot(P, `pooled-${{ bubble: 'meta-regression', tf: 'trim-and-fill', cum: 'cumulative', tsa: 'trial-sequential-analysis', bau: 'baujat', gal: 'galbraith', lab: 'labbe' }[key]}`, b.dataset.fmt); }
    finally { b.disabled = false; }
  });

  const choose = k => { pick = k; try { if (k) localStorage.setItem('pooled.more', k); else localStorage.removeItem('pooled.more'); } catch { /* fine */ } };   // the next render shows it
  return { render, restyle, panel, choose, picked: () => pick, reset: () => { tsaOn = false; } };
}
