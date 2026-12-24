# Pooled: helpers the web page calls after running the user's script.
# They only read results from meta objects and draw plots to files;
# every statistic comes from the meta package itself.

.pooled_bt <- function(m, x, n = NULL) {
  if (is.null(x)) return(NA_real_)
  # Freeman-Tukey needs a sample size: pooled values use the harmonic mean (as meta does);
  # callers pass each study's own n, or each leave-one-out row's harmonic mean.
  if (is.null(n)) n <- if (!is.null(m$n)) 1 / mean(1 / m$n, na.rm = TRUE) else NA
  if (length(n) == 1 && length(x) > 1) n <- rep(n, length(x))
  suppressWarnings(as.numeric(meta:::backtransf(x, m$sm, n = n))) * .pooled_per(m)
}

# Rates are shown for a round amount of time (irscale), such as events per 1,000 days.
.pooled_per <- function(m) if (m$sm %in% c("IR", "IRLN", "IRS", "IRD") && isTRUE(m$irscale > 0)) m$irscale else 1

.pooled_num <- function(x) if (is.null(x) || length(x) == 0) NA_real_ else as.numeric(x[1])

# The variance between rates that are pooled as they are, for the amount of time they are shown for: per day it would read
# 0.0000. The interval is worked out on that scale too, because on tiny numbers metafor stops too early to find it.
.pooled_tau_scale <- function(m) { p <- .pooled_per(m); if (m$sm %in% c("IR", "IRD")) p else if (identical(m$sm, "IRS")) sqrt(p) else 1 }
.pooled_raw_tau <- function(m, h) {
  if (!m$sm %in% c("IR", "IRS", "IRD")) return(h)
  f <- .pooled_tau_scale(m)
  h$tau2 <- h$tau2 * f^2; h$tau <- h$tau * f
  if (!is.na(h$tau2_lower)) {
    ok <- is.finite(m$TE) & is.finite(m$seTE)
    ci <- try(suppressWarnings(stats::confint(metafor::rma.uni(yi = m$TE[ok] * f, sei = m$seTE[ok] * f, method = "DL"), type = "QP")$random), silent = TRUE)
    b <- if (inherits(ci, "try-error")) rep(NA_real_, 2) else as.numeric(ci["tau^2", c("ci.lb", "ci.ub")])
    h$tau2_lower <- b[1]; h$tau2_upper <- b[2]; h$tau_lower <- sqrt(b[1]); h$tau_upper <- sqrt(b[2])
  }
  h
}

pooled_results <- function(m) {
  bt <- function(x) .pooled_bt(m, x)
  w_c <- if (!is.null(m$w.common)) 100 * m$w.common / sum(m$w.common, na.rm = TRUE) else NA
  w_r <- if (!is.null(m$w.random)) 100 * m$w.random / sum(m$w.random, na.rm = TRUE) else NA
  out <- list(
    k = m$k, k_all = m$k.all, sm = m$sm,
    method = m$method, method_tau = m$method.tau,
    # With adhoc.hakn.ci = "ci", meta keeps the name HK but gives the classic interval, without df, where HK is narrower.
    method_random_ci = if (is.null(m$method.random.ci)) NA else if (identical(m$method.random.ci[1], "HK") && is.na(.pooled_num(m$df.random))) "classic" else m$method.random.ci[1],
    common = isTRUE(m$common[1]), random = isTRUE(m$random[1]),
    prediction = isTRUE(m$prediction[1]),
    log_scale = meta:::is_relative_effect(m$sm),
    null_effect = if (meta:::is_relative_effect(m$sm)) 1 else 0,
    studies = list(
      studlab = m$studlab,
      # As in meta's print and forest: proportions show events/n with each study's own CI.
      est = if (inherits(m, "metaprop")) as.numeric(m$event / m$n) else bt(m$TE),
      lower = if (inherits(m, "metaprop")) .pooled_bt(m, m$lower, m$n) else bt(m$lower),
      upper = if (inherits(m, "metaprop")) .pooled_bt(m, m$upper, m$n) else bt(m$upper),
      w_common = w_c, w_random = w_r
    ),
    pooled_common = list(
      est = bt(m$TE.common), lower = bt(m$lower.common), upper = bt(m$upper.common),
      stat = .pooled_num(m$statistic.common), p = .pooled_num(m$pval.common)
    ),
    pooled_random = list(
      est = bt(m$TE.random), lower = bt(m$lower.random), upper = bt(m$upper.random),
      stat = .pooled_num(m$statistic.random), p = .pooled_num(m$pval.random),
      df = .pooled_num(m$df.random)
    ),
    predict = list(lower = bt(m$lower.predict), upper = bt(m$upper.predict)),
    het = .pooled_raw_tau(m, list(
      Q = .pooled_num(m$Q), df_Q = .pooled_num(m$df.Q), p_Q = .pooled_num(m$pval.Q),
      tau2 = .pooled_num(m$tau2), tau2_lower = .pooled_num(m$lower.tau2), tau2_upper = .pooled_num(m$upper.tau2),
      tau = .pooled_num(m$tau), tau_lower = .pooled_num(m$lower.tau), tau_upper = .pooled_num(m$upper.tau),
      I2 = .pooled_num(m$I2), I2_lower = .pooled_num(m$lower.I2), I2_upper = .pooled_num(m$upper.I2),
      H = .pooled_num(m$H)
    ))
  )
  if (!is.null(m$subgroup)) out$subgroup <- .pooled_subgroup(m)
  out
}

# Results per subgroup and the test for subgroup differences, from meta's own fields.
.pooled_subgroup <- function(m) {
  bt <- function(x) .pooled_bt(m, x, m$n.harmonic.mean.w)   # each subgroup's own sample size, for Freeman-Tukey
  rnd <- isTRUE(m$random[1])
  list(
    name = if (!is.null(m$subgroup.name)) m$subgroup.name else "",
    levels = as.character(m$subgroup.levels), k = as.numeric(m$k.w),
    est = bt(if (rnd) m$TE.random.w else m$TE.common.w),
    lower = bt(if (rnd) m$lower.random.w else m$lower.common.w),
    upper = bt(if (rnd) m$upper.random.w else m$upper.common.w),
    I2 = as.numeric(m$I2.w), tau2 = as.numeric(m$tau2.w) * .pooled_tau_scale(m)^2,
    Q_b = .pooled_num(if (rnd) m$Q.b.random else m$Q.b.common),
    df_b = .pooled_num(if (rnd) m$df.Q.b.random else m$df.Q.b.common),
    p_b = .pooled_num(if (rnd) m$pval.Q.b.random else m$pval.Q.b.common)
  )
}

pooled_loo <- function(mi, m) {
  # meta 8.x keeps the all-studies result in the *.pooled fields, not as a last row.
  # The page expects that row last, so add it here.
  te <- mi$TE; lo <- mi$lower; up <- mi$upper; p <- mi$pval; i2 <- mi$I2; t2 <- mi$tau2
  lab <- mi$studlab; nh <- mi$n.harmonic.mean
  if (!is.null(mi$TE.pooled) && length(te) == length(lab)) {
    te <- c(te, mi$TE.pooled); lo <- c(lo, mi$lower.pooled); up <- c(up, mi$upper.pooled)
    p <- c(p, if (is.null(mi$pval.pooled)) NA else mi$pval.pooled)
    i2 <- c(i2, mi$I2.pooled); t2 <- c(t2, mi$tau2.pooled); lab <- c(lab, "Pooled")
    nh <- if (!is.null(nh) && !is.null(mi$n.harmonic.mean.pooled)) c(nh, mi$n.harmonic.mean.pooled) else NULL
  }
  if (!is.null(nh) && length(nh) != length(te)) nh <- NULL
  bt <- function(x) .pooled_bt(m, x, nh)
  list(
    studlab = lab, est = bt(te), lower = bt(lo), upper = bt(up),
    p = as.numeric(p), I2 = as.numeric(i2), tau2 = as.numeric(t2) * .pooled_tau_scale(m)^2
  )
}

# The test for funnel plot asymmetry that suits the effect measure: see biasMethod() in scenarios.js.
pooled_bias <- function(m, method) {
  if (m$k < 10) return(list(ran = FALSE, k = m$k))
  m$subgroup <- NULL   # with subgroups metabias() returns nothing; the test is about all studies together
  b <- metabias(m, method.bias = method)
  list(ran = TRUE, k = m$k, stat = .pooled_num(b$statistic), p = .pooled_num(b$pval),
       bias = .pooled_num(b$estimate[1]), se_bias = .pooled_num(b$estimate[2]),
       df = .pooled_num(b$df))
}

# Run code, collecting warnings and messages, and return a JSON string.
pooled_json <- function(expr) {
  notes <- character(0)
  value <- withCallingHandlers(
    tryCatch(expr, error = function(e) structure(list(msg = conditionMessage(e)), class = "pooled_error")),
    warning = function(w) { notes <<- c(notes, conditionMessage(w)); invokeRestart("muffleWarning") },
    message = function(mm) { notes <<- c(notes, trimws(conditionMessage(mm))); invokeRestart("muffleMessage") }
  )
  res <- if (inherits(value, "pooled_error")) list(ok = FALSE, error = value$msg, notes = unique(notes))
         else list(ok = TRUE, value = value, notes = unique(notes))
  as.character(jsonlite::toJSON(res, auto_unbox = TRUE, digits = NA, na = "null", null = "null"))
}

# Draw a forest plot on a page that fits it. forest() has no size of its own and only centres the plot on the page it gets,
# so it is drawn once on any page and measured, and then played back on a page with a small margin around what was drawn.
# Playing back takes a third of the time of drawing again, and gives the very same plot.
pooled_forest_svg <- function(call_text) {
  paper <- pooled_paper(call_text); w <- 9; h <- 6; plot <- NULL
  svg <- pooled_draw({
    grDevices::dev.control("enable")
    eval(parse(text = call_text), envir = globalenv())
    plot <- grDevices::recordPlot()
  }, w, h, paper)
  ink <- pooled_ink(svg, w, h)
  if (!is.null(ink)) {
    w <- w + 2 * (12 - min(ink$left, ink$right)) / 72
    h <- h + 2 * (10 - min(ink$top, ink$bottom)) / 72
    svg <- pooled_draw(grDevices::replayPlot(plot), w, h, paper)
  }
  list(w = w, h = h, svg = svg)
}

# The empty space (in points) at each edge of a drawing: negative where something falls off the page. NULL if it cannot be read.
pooled_ink <- function(svg, w, h) {
  tags <- regmatches(svg, gregexpr("<(text|rect|line|circle|polygon|polyline) [^>]*>", svg))[[1]]
  tags <- tags[!grepl("rotate\\(|width='100%'", tags)]
  num <- function(tag, re, def = 0) { hit <- regmatches(tag, regexpr(re, tag)); if (length(hit)) as.numeric(gsub("[^-0-9.]", "", sub("^[^=:]*[=:]", "", hit))) else def }
  box <- lapply(tags, function(g) switch(sub("^<([a-z]+) .*", "\\1", g),
    text = { len <- num(g, "textLength='[0-9.]+"); fs <- num(g, "font-size: [0-9.]+", 12); x <- num(g, " x='[-0-9.]+"); y <- num(g, " y='[-0-9.]+")
      x <- x - len * (if (grepl("text-anchor(: |=')middle", g)) 0.5 else if (grepl("text-anchor(: |=')end", g)) 1 else 0)
      c(x, x + len, y - 0.8 * fs, y + 0.25 * fs) },
    rect = { x <- num(g, " x='[-0-9.]+"); y <- num(g, " y='[-0-9.]+"); r <- c(x, x + num(g, " width='[0-9.]+"), y, y + num(g, " height='[0-9.]+")); if (r[2] - r[1] > 72 * w - 2 && r[4] - r[3] > 72 * h - 2) NULL else r },
    line = c(range(num(g, "x1='[-0-9.]+"), num(g, "x2='[-0-9.]+")), range(num(g, "y1='[-0-9.]+"), num(g, "y2='[-0-9.]+"))),
    circle = { x <- num(g, "cx='[-0-9.]+"); y <- num(g, "cy='[-0-9.]+"); r <- num(g, " r='[0-9.]+"); c(x - r, x + r, y - r, y + r) },
    { xy <- as.numeric(strsplit(trimws(sub(".*points='([^']*)'.*", "\\1", g)), "[ ,]+")[[1]]); i <- seq_along(xy) %% 2 == 1; c(range(xy[i]), range(xy[!i])) }))
  box <- do.call(rbind, box)
  if (!is.null(box)) box <- box[stats::complete.cases(box), , drop = FALSE]
  if (is.null(box) || !nrow(box)) return(NULL)
  list(left = min(box[, 1]), right = 72 * w - max(box[, 2]), top = min(box[, 3]), bottom = 72 * h - max(box[, 4]))
}

# The page colour written in a plot call: on_page(paper = ), forest_panel(paper = ) or par(bg = ).
pooled_paper <- function(call_text) {
  hit <- regmatches(call_text, regexpr("(paper|par\\(bg) = \"#[0-9a-fA-F]{6}", call_text))
  if (length(hit)) sub(".*\"", "", hit) else "white"
}

# Whatever `code` draws, as SVG.
pooled_draw <- function(code, w, h, paper) {
  f <- tempfile(fileext = ".svg"); on.exit(unlink(f))
  svglite::svglite(f, width = w, height = h, bg = paper)
  tryCatch(force(code), finally = grDevices::dev.off())
  paste(readLines(f, warn = FALSE, encoding = "UTF-8"), collapse = "\n")
}

pooled_svg <- function(call_text, w, h, paper = pooled_paper(call_text))
  pooled_draw(eval(parse(text = call_text), envir = globalenv()), w, h, paper)

pooled_pdf <- function(call_text, w, h, path) {
  # R's standard PDF device only knows Western European letters; Turkish and Arabic
  # labels need the Cairo device, which embeds the fonts.
  # The ggplot2 figures add letters of their own (tau, dashes, arrows).
  if (grepl("forest_(panel|figure)\\(", call_text) || any(utf8ToInt(enc2utf8(call_text)) > 255)) grDevices::cairo_pdf(path, width = w, height = h, bg = pooled_paper(call_text))
  else grDevices::pdf(path, width = w, height = h, bg = pooled_paper(call_text))
  tryCatch(eval(parse(text = call_text), envir = globalenv()), finally = grDevices::dev.off())
  path
}

# ---------------------------------------------------------------- more analyses (pairwise)

# Meta-regression on one covariate (metafor through meta::metareg).
pooled_metareg <- function(mr, m) {
  per <- if (m$sm %in% c("IR", "IRD")) .pooled_per(m) else 1   # rates as they are pooled go with the time they are shown for
  b <- as.numeric(mr$beta) * per
  list(
    k = mr$k, test = mr$test,
    term = rownames(mr$beta), est = b, se = as.numeric(mr$se) * per,
    lower = as.numeric(mr$ci.lb) * per, upper = as.numeric(mr$ci.ub) * per, p = as.numeric(mr$pval),
    QM = .pooled_num(mr$QM), QMdf = .pooled_num(mr$QMdf[1]), QMp = .pooled_num(mr$QMp),
    tau2 = .pooled_num(mr$tau2), I2 = .pooled_num(mr$I2), R2 = .pooled_num(mr$R2),
    log_scale = meta:::is_relative_effect(m$sm) || m$sm %in% c("IRLN", "PLN", "MLN")
  )
}

# Trim-and-fill: how many studies were imputed and the adjusted estimate.
pooled_trimfill <- function(tf, m) {
  rnd <- isTRUE(m$random[1])
  P <- function(o, bt = function(x) .pooled_bt(o, x)) list(   # with the filled studies' sizes for the filled result
    est = bt(if (rnd) o$TE.random else o$TE.common),
    lower = bt(if (rnd) o$lower.random else o$lower.common),
    upper = bt(if (rnd) o$upper.random else o$upper.common))
  list(k0 = .pooled_num(tf$k0), side = if (isTRUE(tf$left)) "left" else "right",
       k = tf$k, adjusted = P(tf), original = P(m))
}

# Cumulative meta-analysis, one row per study added in table order.
pooled_cum <- function(mc, m) {
  n <- length(m$studlab)
  te <- mc$TE[seq_len(n)]; lo <- mc$lower[seq_len(n)]; up <- mc$upper[seq_len(n)]
  nh <- mc$n.harmonic.mean
  bt <- function(x) .pooled_bt(m, x, if (length(nh) >= n) nh[seq_len(n)] else NULL)
  # The names as they were added: with sortvar that is not the order of the table.
  list(studlab = sub(" \\(k=[0-9]+\\)$", "", sub("^Adding ", "", mc$studlab[seq_len(n)])), est = bt(te), lower = bt(lo), upper = bt(up),
       p = as.numeric(mc$pval[seq_len(n)]), I2 = as.numeric(mc$I2[seq_len(n)]))
}

# What the Baujat plot shows, worked out as baujat() does: how far each study is from the pooled result (its share of the
# heterogeneity) and how much the result moves without it.
pooled_baujat <- function(m, pooled) {
  all <- if (pooled == "random") m$TE.random else m$TE.common
  inf <- metainf(m, pooled = pooled)
  n <- seq_along(m$TE)
  x <- (m$TE - all)^2 / m$seTE^2
  y <- (inf$TE[n] - all)^2 / inf$seTE[n]^2
  list(studlab = as.character(m$studlab), x = as.numeric(x), y = as.numeric(y))
}

# The Galbraith (radial) plot: which studies lie outside its 95% lines around the common effect.
pooled_galbraith <- function(m) {
  x <- 1 / m$seTE; z <- m$TE / m$seTE; ok <- is.finite(x) & is.finite(z)
  slope <- sum(x[ok] * z[ok]) / sum(x[ok]^2)
  list(k = sum(ok), studlab = as.character(m$studlab), outside = ok & abs(z - slope * x) > qnorm(0.975))
}

# The L'Abbe plot: in how many studies the first group had the lower event rate, the higher one, or the same.
pooled_labbe <- function(m) {
  d <- m$event.e / m$n.e - m$event.c / m$n.c; d <- d[!is.na(d)]
  list(k = length(d), lower = sum(d < 0), higher = sum(d > 0))
}

# Trial sequential analysis (RTSA). Reads the numbers the page explains.
pooled_tsa <- function(x, random = TRUE) {
  r <- x$results; df <- r$results_df
  z <- if (random) df$z_random else df$z_fixed
  both <- !is.na(z) & !is.na(df$upper)
  crossed <- any(both & (z >= df$upper | z <= df$lower))
  lo <- if (random) df$TSAadjCIrandom_lower else df$TSAadjCIfixed_lower
  up <- if (random) df$TSAadjCIrandom_upper else df$TSAadjCIfixed_upper
  est <- if (random) df$outcome_random else df$outcome_fixed
  last <- function(x) .pooled_num(utils::tail(x[!is.na(x)], 1))
  # With more information than needed, RTSA stops adjusting before the last studies, so its adjusted interval belongs to
  # fewer of them than the estimate. Its own plot and print() then give the ordinary interval, and so does this.
  over <- isTRUE(r$seq_inf$overrun)
  if (over) { lo <- if (random) df$naiveCIrandom_lower else df$naiveCIfixed_lower; up <- if (random) df$naiveCIrandom_upper else df$naiveCIfixed_upper }
  list(
    ais = .pooled_num(r$AIS),
    ris = .pooled_num(if (!is.null(r$SMA_HARIS)) r$SMA_HARIS else r$SMA_RIS),
    ris_unadj = .pooled_num(r$SMA_RIS),
    crossed = crossed, last_z = last(z),
    est = last(est), lower = last(lo), upper = last(up), unadjusted = over,
    D2 = .pooled_num(x$ris$settings$D2), warnings = unname(unlist(x$warnings))
  )
}

# ---------------------------------------------------------------- network meta-analysis (netmeta)
# netmeta() repeats the same small metagen() fits dozens of times, and meta looks up its settings hundreds of times: 11 of 12
# seconds in the browser. While `expr` runs, each answer is kept and given again when the same question comes back, so every
# number stays the one netmeta gives. The exported R script does not use this.
pooled_once <- function(expr) {
  swap <- function(name, make, env) {
    old <- get(name, env); put <- function(f) { unlockBinding(name, env); assign(name, f, env); lockBinding(name, env) }
    put(make(old)); function() put(old)
  }
  settings <- function(gs) { kept <- list(); function(x = NULL, unname = NULL) {
    if (!is.character(x) || length(x) != 1 || !is.null(unname)) return(gs(x, unname))
    if (is.null(kept[[x]])) kept[[x]] <<- list(gs(x))
    kept[[x]][[1]]
  } }
  fits <- function(metagen) { asked <- got <- list(); function(...) {
    a <- list(...)
    for (i in seq_along(asked)) if (identical(asked[[i]], a)) return(got[[i]])
    fit <- metagen(...); n <- length(asked) + 1; asked[[n]] <<- a; got[[n]] <<- fit; fit
  } }
  back <- list(); on.exit(for (f in back) f())
  meta <- asNamespace("meta"); net <- parent.env(asNamespace("netmeta"))   # netmeta sees meta through its imports
  back[[1]] <- swap("gs", settings, meta); back[[2]] <- swap("gs", settings, net); back[[3]] <- swap("metagen", fits, net)
  expr
}

pooled_net <- function(nm) {
  rnd <- isTRUE(nm$random[1])
  rel <- meta:::is_relative_effect(nm$sm)
  bt <- function(x) if (rel) exp(x) else x
  ref <- nm$reference.group
  TE <- if (rnd) nm$TE.random else nm$TE.common
  LO <- if (rnd) nm$lower.random else nm$lower.common
  UP <- if (rnd) nm$upper.random else nm$upper.common
  PV <- if (rnd) nm$pval.random else nm$pval.common
  rk <- netrank(nm, small.values = nm$small.values)
  ps <- if (rnd) rk$ranking.random else rk$ranking.common
  others <- setdiff(nm$trts, ref)
  # Do designs disagree? The Q in nm assumes no heterogeneity, so with random effects it finds disagreement that heterogeneity
  # explains. decomp.design() also gives the test that allows for it (full design-by-treatment interaction, Higgins 2012).
  dd <- if (rnd) tryCatch(decomp.design(nm)$Q.inc.random, error = function(e) NULL)
  inc_random <- !is.null(dd) && is.finite(.pooled_num(dd$pval))
  inc <- if (inc_random) list(Q = dd$Q, df = dd$df, p = dd$pval) else list(Q = nm$Q.inconsistency, df = nm$df.Q.inconsistency, p = nm$pval.Q.inconsistency)
  ns <- tryCatch(netsplit(nm), error = function(e) NULL)
  split <- NULL
  if (!is.null(ns)) {
    D <- if (rnd) ns$direct.random else ns$direct.common
    I <- if (rnd) ns$indirect.random else ns$indirect.common
    C <- if (rnd) ns$compare.random else ns$compare.common
    keep <- !is.na(D$TE) & !is.na(I$TE)
    split <- lapply(list(comparison = ns$comparison[keep], k = ns$k[keep],
      direct = bt(D$TE[keep]), direct_lower = bt(D$lower[keep]), direct_upper = bt(D$upper[keep]),
      indirect = bt(I$TE[keep]), indirect_lower = bt(I$lower[keep]), indirect_upper = bt(I$upper[keep]),
      p = C$p[keep]), I)   # I(): a single comparison stays a list
    split$sep <- ns$sep.trts
  }
  # Every pair of treatments once: the estimate from the whole network, and how many studies compared the two directly.
  two <- which(upper.tri(TE), arr.ind = TRUE); a <- rownames(TE)[two[, 1]]; b <- colnames(TE)[two[, 2]]; ab <- cbind(a, b)
  pairs <- lapply(list(a = a, b = b, k = nm$A.matrix[ab], est = bt(TE[ab]), lower = bt(LO[ab]), upper = bt(UP[ab])), I)
  lg <- netleague(nm, digits = 2, bracket = "[", separator = "; ", common = !rnd, random = rnd)
  L <- if (rnd) lg$random else lg$common
  list(
    net = TRUE, version = as.character(utils::packageVersion("netmeta")), sm = nm$sm, log_scale = rel, null_effect = if (rel) 1 else 0,
    random = rnd, common = isTRUE(nm$common[1]), method_tau = nm$method.tau,
    k = nm$k, n = nm$n, m = nm$m, d = nm$d, trts = nm$trts, reference = ref,
    small_values = nm$small.values,
    vs_ref = lapply(list(treat = others, est = bt(TE[others, ref]), lower = bt(LO[others, ref]),
                         upper = bt(UP[others, ref]), p = as.numeric(PV[others, ref])), I),
    pairs = pairs,
    pscore = as.list(ps),
    het = list(tau2 = .pooled_num(if (isTRUE(nm$tau2 < 1e-8)) 0 else nm$tau2), tau = .pooled_num(if (isTRUE(nm$tau2 < 1e-8)) 0 else nm$tau), I2 = .pooled_num(nm$I2),
               I2_lower = .pooled_num(nm$lower.I2), I2_upper = .pooled_num(nm$upper.I2),
               Q = .pooled_num(nm$Q), df_Q = .pooled_num(nm$df.Q), p_Q = .pooled_num(nm$pval.Q),
               Q_het = .pooled_num(nm$Q.heterogeneity), df_het = .pooled_num(nm$df.Q.heterogeneity), p_het = .pooled_num(nm$pval.Q.heterogeneity),
               Q_inc = .pooled_num(inc$Q), df_inc = .pooled_num(inc$df), p_inc = .pooled_num(inc$p), inc_random = inc_random),
    league = list(trts = colnames(L), cells = unname(as.matrix(L))),
    split = split
  )
}

