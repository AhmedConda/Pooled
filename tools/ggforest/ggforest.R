# A forest plot in ggplot2 from a result of the meta package. The numbers come from m, so the plot,
# the text beside it and summary(m) always agree.
#   xlim, breaks, ref: the axis; left out, they are worked out from the results.
#   order: a number (or name) for each study to sort by; left out, the order of the data.
#   paper, ink, mute: the page, the words, and the axis and small print; left out, black on white.
#   plain: thin intervals without end caps, and names that are not bold.
#   table: the columns forest() of the meta package draws (events, totals, means, weights) and its lines under the plot,
#   instead of one column of results. hide: columns to leave out, from events (or means, or effects as entered), sd, total, effect, weight.
#   het, test, test_sub: the lines about heterogeneity, the overall effect and the difference between subgroups.
#   width: the plotting area in cm. room: at least this much space, in inches, on its left and right. The size of the whole figure is in attr(p, "forest").
forest_panel <- function(m, title = NULL, xlab = NULL, measure = NULL, xlim = NULL, breaks = NULL, ref = NULL,
                         order = NULL, show_xlab = TRUE, het = TRUE, test = TRUE, test_sub = TRUE, by_weight = TRUE,
                         digits = 2, digits_p = 4, base_size = 11, font = "", square = 1, line = 1, spacing = 1,
                         width = if (table) 8 else 10.5, room = c(0, 0), table = FALSE, hide = character(0), col_study = "#1B3A5C", col_line = col_study, col_pooled = "#A62626",
                         col_predict = col_pooled, paper = "white", ink = NULL, mute = NULL, plain = FALSE, words = list()) {
  force(width); args <- as.list(environment())
  tone <- function(given, usual) if (is.null(given)) usual else given
  say <- utils::modifyList(list(random = "Random effects model", common = "Common effect model", predict = "Prediction interval",
                                ci = "95% CI", p = if (table) "p" else "P", subgroups = "Test for subgroup differences",
                                study = "Study", events = "Events", total = "Total", time = "Time", mean = "Mean", sd = "SD", weight = "Weight",
                                weight_common = "Weight\n(common)", weight_random = "Weight\n(random)", exp = "Experimental", ctrl = "Control",
                                het = "Heterogeneity: ", none = "not applicable", overall = "Test for overall effect: ",
                                overall_common = "Test for overall effect (common effect): ", overall_random = "Test for overall effect (random effects): "), words)
  # Arabic and Hebrew words turn what follows them around. So in the subtitle the numbers come before the words,
  # and the two sides of the axis get marks that keep the left one on the left.
  rtl <- function(x) { code <- utf8ToInt(enc2utf8(x)); any(code >= 0x590 & code <= 0x8ff) }
  sm <- m$sm
  ratio <- sm %in% c("OR", "RR", "HR", "IRR", "ROM", "DOR", "MLN")
  rate <- sm %in% c("IR", "IRLN", "IRS"); cor <- sm %in% c("ZCOR", "COR")
  one_group <- rate || sm %in% c("MRAW", "MLN", "PLOGIT", "PFT", "PAS", "PLN", "PRAW")   # nothing to test against
  prop <- sm %in% c("PLOGIT", "PFT", "PAS", "PLN", "PRAW")
  if (is.null(measure)) measure <- if (prop) "Proportion" else if (sm %in% c("MRAW", "MLN")) "Mean" else if (rate) "Rate" else if (cor) "Correlation" else sm
  if (is.null(xlab)) {
    long <- c(OR = "Odds Ratio", RR = "Risk Ratio", HR = "Hazard Ratio", RD = "Risk Difference", MD = "Mean Difference",
              SMD = "Standardised Mean Difference", IRR = "Incidence Rate Ratio", IRD = "Incidence Rate Difference", ROM = "Ratio of Means")
    xlab <- paste0(if (sm %in% names(long) && measure == sm) long[[sm]] else measure, " (", say$ci, ")")
  }
  if (is.null(ref)) ref <- if (one_group) NA else if (ratio) 1 else 0
  # Freeman-Tukey proportions go back with each study's size; pooled ones with the harmonic mean, as in meta.
  harmonic <- function(n) if (is.null(n)) NULL else 1 / mean(1 / n, na.rm = TRUE)
  n_pool <- harmonic(m$n)
  per <- if ((rate || sm == "IRD") && isTRUE(m$irscale > 0)) m$irscale else 1   # rates for a round amount of time
  back <- function(x, n = n_pool) per * as.numeric(utils::getFromNamespace("backtransf", "meta")(x, sm, n = if (is.null(n)) NULL else rep_len(n, length(x))))
  # i: which study; who: which model; g: which subgroup (0 is all of them)
  row <- function(label, est, lower, upper, weight = NA, type = "pooled", n = n_pool, i = NA_integer_, who = "", g = 0)
    data.frame(label = label, est = back(est, n), lower = back(lower, n), upper = back(upper, n), weight = weight, type = type, i = i, who = who, g = g)
  fixed <- function(x, k) formatC(x, format = "f", digits = k)
  p_text <- function(p) if (p < 10^-digits_p) paste0(say$p, " < ", fixed(10^-digits_p, digits_p)) else paste0(say$p, " = ", fixed(p, digits_p))
  het_text <- function(i2, tau2, p) paste0(say$het, if (!isTRUE(is.finite(i2[1]))) say$none else paste0(
    "I\u00b2 = ", if (i2[1] == 0) "0" else fixed(100 * i2[1], 1), "%",
    if (isTRUE(is.finite(tau2[1]))) paste0(", \u03c4\u00b2 ", if (tau2[1] == 0) "= 0" else if (tau2[1] < 1e-4) "< 0.0001" else paste("=", fixed(tau2[1], 4))),
    if (isTRUE(is.finite(p[1]))) paste0(", ", p_text(p[1]))))

  # ---- the rows, from top to bottom
  w <- if (isTRUE(m$random[1])) m$w.random else m$w.common
  if (is.null(w) || all(is.na(w)) || sum(w, na.rm = TRUE) == 0) w <- rep(NA_real_, length(m$TE))
  studies <- row(m$studlab, m$TE, m$lower, m$upper, 100 * w / sum(w, na.rm = TRUE), "study", m$n, seq_along(m$TE))
  if (inherits(m, "metaprop")) studies$est <- as.numeric(m$event / m$n)   # as in meta: events/n, so no events is 0
  full <- if (all(is.na(w))) NA else 100
  pooled <- function(random, common, rl, ru, cl, cu, weights = c(if (isTRUE(m$random[1])) NA else full, full), n = n_pool) rbind(
    if (isTRUE(m$common[1])) row(say$common, common, cl, cu, weights[1], n = n, who = "common"),
    if (isTRUE(m$random[1])) row(say$random, random, rl, ru, weights[2], n = n, who = "random"))
  o <- if (is.null(order)) seq_along(m$TE) else base::order(order)
  if (!is.null(m$subgroup)) {
    lev <- m$subgroup.levels
    d <- do.call(rbind, lapply(seq_along(lev), function(i) {
      here <- o[as.character(m$subgroup)[o] == as.character(lev[i])]
      p <- pooled(m$TE.random.w[i], m$TE.common.w[i], m$lower.random.w[i], m$upper.random.w[i],
                  m$lower.common.w[i], m$upper.common.w[i],
                  c(if (isTRUE(m$random[1])) NA else 1, 1) * sum(studies$weight[here]), harmonic(m$n[here]))
      p$type <- "group"; p$g <- i
      name <- if (table && isTRUE(m$print.subgroup.name[1]) && isTRUE(nzchar(m$subgroup.name[1]))) paste0(m$subgroup.name[1], m$sep.subgroup[1], lev[i]) else as.character(lev[i])
      rbind(row(name, NA, NA, NA, type = "head"), studies[here, ], p,
            if (table && het) row(het_text(m$I2.w[i], m$tau2.w[i], m$pval.Q.w[i]), NA, NA, NA, type = "note"))
    }))
  } else d <- studies[o, ]
  d <- rbind(d, pooled(m$TE.random, m$TE.common, m$lower.random, m$upper.random, m$lower.common, m$upper.common))
  if (isTRUE(m$prediction[1]) && is.finite(m$lower.predict[1]))
    d <- rbind(d, row(say$predict, NA, m$lower.predict[1], m$upper.predict[1], type = "predict"))
  d$y <- rev(seq_len(nrow(d)))
  num <- function(x) formatC(x, format = "f", digits = digits)
  sep <- if (any(d$lower < 0, na.rm = TRUE)) " to " else "\u2013"
  d$text <- ifelse(d$type %in% c("head", "note"), "", ifelse(d$type == "predict", paste0("(", num(d$lower), sep, num(d$upper), ")"),
    ifelse(is.na(d$est), "\u2013", paste0(num(d$est), " (", num(d$lower), sep, num(d$upper), ")",
      ifelse(is.na(d$weight), "", sprintf(" [%.1f%%]", d$weight))))))

  # ---- the axis: wide enough for the results, without letting one very uncertain study set the scale
  scale <- if (ratio) log else identity
  unscale <- if (ratio) exp else identity
  if (is.null(xlim)) {
    e <- scale(d$est); e <- e[is.finite(e)]
    lo <- scale(d$lower); up <- scale(d$upper); lo <- lo[is.finite(lo)]; up <- up[is.finite(up)]
    span <- max(diff(range(e)), stats::median(up - lo), 1e-6)
    r <- c(max(min(lo), min(e) - 1.5 * span), min(max(up), max(e) + 1.5 * span))
    if (!is.na(ref)) r <- range(r, scale(ref))
    r <- r + c(-0.04, 0.04) * diff(r)
    if (prop) r <- pmin(pmax(r, 0), 1) else if (rate) r <- pmax(r, 0) else if (cor) r <- pmin(pmax(r, -1), 1)
    xlim <- unscale(r)
  }
  if (is.null(breaks)) {
    if (ratio) {
      doubling <- 2^(-10:10); decades <- c(outer(c(1, 2, 5), 10^(-5:5)))
      breaks <- if (diff(log2(xlim)) <= 6) doubling else if (diff(log10(xlim)) <= 3) decades else 10^(-6:6)
      breaks <- sort(breaks[breaks >= xlim[1] & breaks <= xlim[2]])
      if (length(breaks) < 3) { breaks <- sort(c(outer(c(1, 1.5, 2, 3, 5, 7), 10^(-6:6)))); breaks <- breaks[breaks >= xlim[1] & breaks <= xlim[2]] }
      if (length(breaks) < 3) breaks <- pretty(xlim, 4)
    } else breaks <- pretty(xlim, 5)
  }
  breaks <- breaks[breaks >= xlim[1] - 1e-9 & breaks <= xlim[2] + 1e-9]
  d$from <- pmax(d$lower, xlim[1]); d$to <- pmin(d$upper, xlim[2])
  bar <- d[d$type == "study" & !is.na(d$est) & d$to >= d$from, ]
  cut_lo <- bar[bar$lower < xlim[1], ]; cut_hi <- bar[bar$upper > xlim[2], ]
  dot <- bar[bar$est >= xlim[1] & bar$est <= xlim[2], ]
  rel <- if (by_weight && any(is.finite(dot$weight))) sqrt(dot$weight / max(dot$weight, na.rm = TRUE)) else rep(0.75, nrow(dot))
  dot$size <- square * pmax(1.2, 5 * ifelse(is.finite(rel), rel, 0.3))
  # A true diamond: its points are the estimate and the ends of the confidence interval.
  tip <- d[d$type %in% c("pooled", "group") & !is.na(d$est), ]
  diamond <- do.call(rbind, lapply(seq_len(nrow(tip)), function(k) with(tip[k, ], data.frame(
    id = k, type = type, x = pmin(pmax(c(lower, est, upper, est), xlim[1]), xlim[2]), y = y + c(0, 0.3, 0, -0.3)))))
  gap <- d[d$type == "predict", ]

  # ---- the words above and below
  rnd <- isTRUE(m$random[1])
  est <- back(if (rnd) c(m$TE.random, m$lower.random, m$upper.random) else c(m$TE.common, m$lower.common, m$upper.common))
  pval <- if (rnd) m$pval.random else m$pval.common
  tau <- if (rnd && length(m$method.tau) && nzchar(m$method.tau[1])) paste0(m$method.tau[1], " ") else ""
  subtitle <- paste0(tau, measure, " ", num(est[1]), " (", if (!rtl(say$ci)) paste0(say$ci, ", "), num(est[2]), sep, num(est[3]), if (rtl(say$ci)) paste0(", ", say$ci, "\u200f"), ")",
    if (test && !one_group && isTRUE(is.finite(pval[1]))) paste0("; ", p_text(pval[1])),
    if (het && isTRUE(is.finite(m$I2[1]))) sprintf(" | I\u00b2 = %.1f%%, \u03c4\u00b2 = %s", 100 * m$I2[1], formatC(m$tau2[1], format = "f", digits = 3)))
  p_sub <- if (rnd) m$pval.Q.b.random else m$pval.Q.b.common
  caption <- if (test_sub && !is.null(m$subgroup) && isTRUE(is.finite(p_sub[1]))) paste0(say$subgroups, ": ", p_text(p_sub[1]))
  # Under a table: the same lines as forest() of the meta package writes.
  models <- c("common", "random")[c(isTRUE(m$common[1]), rnd)]
  foot <- if (table) c(
    if (het) het_text(m$I2, m$tau2, m$pval.Q),
    if (test && !one_group) unlist(lapply(models, function(k) {
      stat <- m[[paste0("statistic.", k)]][1]; pv <- m[[paste0("pval.", k)]][1]; if (!isTRUE(is.finite(stat)) || !isTRUE(is.finite(pv))) return(NULL)
      t <- if (k == "random" && !identical(as.character(m$method.random.ci[1]), "classic")) "t" else "z"
      paste0(say[[if (length(models) == 2) paste0("overall_", k) else "overall"]], t, " = ", fixed(stat, 2), " (", p_text(pv), ")") })),
    if (test_sub && !is.null(m$subgroup)) unlist(lapply(models, function(k) {
      q <- m[[paste0("Q.b.", k)]][1]; pv <- m[[paste0("pval.Q.b.", k)]][1]; if (!isTRUE(is.finite(q)) || !isTRUE(is.finite(pv))) return(NULL)
      df <- m[[paste0("df.Q.b.", k)]]; if (is.null(df)) df <- m$df.Q.b
      paste0(say$subgroups, if (length(models) == 2) sub("^.*?( ?\\([^)]*\\)).*$", "\\1", say[[paste0("overall_", k)]]), ": \u03c7\u00b2 = ", fixed(q, 2), ", df = ", df[1], " (", p_text(pv), ")") })))
  if (table) subtitle <- caption <- NULL
  favours <- c(m$label.left, m$label.right)
  mark <- if (any(vapply(favours, rtl, NA))) "\u200e" else ""
  if (length(favours) == 2 && any(nzchar(favours)))
    xlab <- paste0(xlab, "\n", mark, if (nzchar(favours[1])) paste0("\u2190 ", favours[1], mark), if (all(nzchar(favours))) "    |    ", if (nzchar(favours[2])) paste0(favours[2], mark, " \u2192"))

  # ---- room for the names and numbers, estimated from their letters
  pt <- 0.8 * base_size
  inches <- function(s, size, bold) vapply(strsplit(enc2utf8(s), ""), function(ch)
    sum(ifelse(grepl("[A-Z%MWmw]", ch), 0.74, ifelse(grepl("[ .,;:()|Iil'-]", ch), 0.34, ifelse(grepl("[\u0600-\u06ff]", ch), 0.45, 0.57)))), 0) * size / 72 * ifelse(bold, 1.07, 1)
  strong <- d$type %in% c("pooled", "group", "head")
  left <- max(inches(d$label, pt, TRUE)) + 0.2
  right <- max(inches(d$text, pt, strong)) + 0.25
  names_col <- ifelse(d$type == "pooled", col_pooled, ifelse(d$type == "predict", col_predict, tone(ink, "grey15")))
  side <- ifelse(d$type %in% c("pooled"), col_pooled, ifelse(d$type == "predict", col_predict, tone(ink, "grey35")))
  thick <- (if (plain) 0.55 else 0.8) * line
  small <- 0.727 * base_size; words_at <- NULL; heads <- 0; below <- 0; top <- 10 / 72
  if (table) {
    # ---- the columns: for each a name (in one or two lines), the words of every row, and the group it belongs to
    studies_in <- function(g) if (g == 0) rep(TRUE, length(m$TE)) else as.character(m$subgroup) == as.character(m$subgroup.levels[g])
    whole <- function(x) ifelse(is.na(x), "", format(x, trim = TRUE, scientific = FALSE, drop0trailing = TRUE))
    first <- if (length(models)) models[1] else ""
    column <- function(name, x, group = "", sum = FALSE) {
      out <- rep("", nrow(d)); s <- !is.na(d$i); out[s] <- x[d$i[s]]
      if (!identical(sum, FALSE)) for (r in which(d$type %in% c("pooled", "group") & d$who == first)) out[r] <- whole(base::sum(sum[studies_in(d$g[r])], na.rm = TRUE))
      list(name = name, text = out, group = group)
    }
    n_col <- function(n, group = "", name = say$total) column(name, whole(n), group, n)
    given <- function(x, usual, word) if (isTRUE(nzchar(x[1])) && x[1] != usual) x[1] else word   # the names meta fills in by itself are translated
    label_e <- given(m$label.e, "Experimental", say$exp); label_c <- given(m$label.c, "Control", say$ctrl)
    # means with 2 decimals, SDs with your own number and ready-made results with 4, as forest() of the meta package has them
    dec <- function(x, k) ifelse(is.na(x), "", fixed(x, k))
    cols <- if (inherits(m, "metabin")) list(column(say$events, whole(m$event.e), label_e), n_col(m$n.e, label_e), column(say$events, whole(m$event.c), label_c), n_col(m$n.c, label_c))
      else if (inherits(m, "metacont")) list(column(say$mean, dec(m$mean.e, 2), label_e), column(say$sd, dec(m$sd.e, digits), label_e), n_col(m$n.e, label_e),
                                             column(say$mean, dec(m$mean.c, 2), label_c), column(say$sd, dec(m$sd.c, digits), label_c), n_col(m$n.c, label_c))
      else if (inherits(m, "metainc")) list(column(say$events, whole(m$event.e), label_e), n_col(m$time.e, label_e, say$time), column(say$events, whole(m$event.c), label_c), n_col(m$time.c, label_c, say$time))
      else if (inherits(m, "metarate")) list(column(say$events, whole(m$event)), n_col(m$time, name = say$time))
      else if (inherits(m, "metacor")) list(n_col(m$n))
      else if (inherits(m, "metaprop")) list(column(say$events, whole(m$event)), n_col(m$n))
      else if (inherits(m, "metamean")) list(column(say$mean, dec(m$mean, 2)), column(say$sd, dec(m$sd, digits)), n_col(m$n))
      else { te <- if (ratio) paste0("ln", sm) else sm; list(column(te, dec(m$TE, 4)), column(paste0("SE(", te, ")"), dec(m$seTE, 4))) }
    kind <- if (inherits(m, "metabin") || inherits(m, "metainc")) c("events", "total", "events", "total") else if (inherits(m, "metacont")) rep(c("events", "sd", "total"), 2)
      else if (inherits(m, "metaprop") || inherits(m, "metarate")) c("events", "total") else if (inherits(m, "metacor")) "total" else if (inherits(m, "metamean")) c("events", "sd", "total") else c("events", "sd")
    cols <- cols[!kind %in% hide]
    n_left <- length(cols)
    shown <- !is.na(d$est); span <- is.finite(d$lower) & is.finite(d$upper)
    if (!"effect" %in% hide) cols <- c(cols, list(list(name = measure, text = ifelse(shown, num(d$est), ""), group = ""),
                         list(name = say$ci, text = ifelse(span, paste0("[", num(d$lower), "; ", num(d$upper), "]"), ""), group = "")))
    if (!"weight" %in% hide) for (k in models) {
      weight <- m[[paste0("w.", k)]]; if (is.null(weight) || all(is.na(weight)) || base::sum(weight, na.rm = TRUE) == 0) next
      weight <- 100 * weight / base::sum(weight, na.rm = TRUE); out <- rep("", nrow(d)); s <- !is.na(d$i); out[s] <- sprintf("%.1f%%", weight[d$i[s]])
      for (r in which(d$who == k)) out[r] <- sprintf("%.1f%%", base::sum(weight[studies_in(d$g[r])], na.rm = TRUE))
      cols <- c(cols, list(list(name = say[[if (length(models) == 2) paste0("weight_", k) else "weight"]], text = out, group = "")))
    }
    names2 <- lapply(cols, function(z) { x <- strsplit(z$name, "\n", fixed = TRUE)[[1]]; if (length(x) > 1) x[1:2] else c("", x) })
    group <- vapply(cols, function(z) z$group, ""); heads <- if (any(nzchar(group)) || any(vapply(names2, function(x) nzchar(x[1]), NA))) 2 else 1; on_left <- seq_along(cols) <= n_left
    space <- 0.17 * base_size / 11
    wide <- vapply(seq_along(cols), function(j) max(inches(c(cols[[j]]$text, names2[[j]]), pt, TRUE)), 0) + space
    # a group name can be wider than its columns; and a line of words under a subgroup wider than all of them
    for (g in unique(group[nzchar(group)])) { j <- which(group == g); wide[j[1]] <- wide[j[1]] + max(0, inches(g, pt, TRUE) + space - base::sum(wide[j])) }
    note <- d$type == "note"
    name_wide <- max(inches(c(d$label[!note], say$study), pt, TRUE))
    left <- 0.1 + max(name_wide + base::sum(wide[on_left]), if (any(note)) inches(d$label[note], small, FALSE)) + space
    right <- 0.05 + base::sum(wide[!on_left]) + 0.1; away <- max(0, room[2] - right)   # results end at the right edge, as the names start at the left one
    left <- max(left, room[1]); right <- right + away
    ends <- c(if (n_left) -space - rev(cumsum(rev(c(wide[on_left][-1], 0)))), 0.05 + away + cumsum(wide[!on_left]))
    total <- nrow(d) + heads + 0.2; dark <- tone(ink, "grey15")
    put <- function(label, y, x, just, bold = FALSE, colour = dark, size = pt, base = unit_y(y)) if (any(keep <- nzchar(label))) grid::textGrob(
      label[keep], x = grid::unit(if (x > 0) 1 else 0, "npc") + grid::unit(x, "inches"), y = base[keep], just = c(just, "centre"),
      gp = grid::gpar(fontsize = size, fontfamily = font, fontface = rep_len(ifelse(bold, "bold", "plain"), length(label))[keep], col = rep_len(colour, length(label))[keep]))
    unit_y <- function(y) grid::unit((y - 0.4) / total, "npc")
    heavy <- d$type %in% c("pooled", "group", "head"); top_y <- nrow(d) + heads
    words_at <- c(
      list(put(ifelse(note, "", d$label), d$y, -left + 0.1, "left", heavy | d$type == "predict", names_col), put(ifelse(note, d$label, ""), d$y, -left + 0.1, "left", FALSE, tone(mute, "grey35"), small),
           put(say$study, nrow(d) + 1, -left + 0.1, "left", TRUE)),
      unlist(lapply(seq_along(cols), function(j) list(put(cols[[j]]$text, d$y, ends[j], "right", heavy, side), put(names2[[j]], c(top_y, nrow(d) + 1), ends[j], "right", TRUE))), recursive = FALSE),
      lapply(unique(group[nzchar(group)]), function(g) put(g, top_y, ends[max(which(group == g))], "right", TRUE)),
      list(grid::segmentsGrob(x0 = grid::unit(0, "npc") - grid::unit(left - 0.1, "inches"), x1 = grid::unit(1, "npc") + grid::unit(right - 0.1, "inches"),
        y0 = unit_y(nrow(d) + 0.5), y1 = unit_y(nrow(d) + 0.5), gp = grid::gpar(col = tone(mute, "grey60"), lwd = if (plain) 0.6 else 0.8))))
    # ---- the lines below: beside the axis if they fit there, else under it
    step <- 1.5 * small / 72; axis_high <- base_size / 11 * (0.27 + if (show_xlab) 0.25 + 0.17 * grepl("\n", xlab) else 0)
    start <- if (length(foot) && max(inches(foot, small, FALSE)) + 0.1 > left - 0.15) axis_high + 0.05 else 0.12
    if (length(foot)) words_at <- c(words_at, list(put(foot, NULL, -left + 0.1, "left", FALSE, tone(mute, "grey25"), small, grid::unit(0, "npc") - grid::unit(start + step * (seq_along(foot) - 0.5), "inches"))))
    below <- if (length(foot)) max(0, start + step * length(foot) + 0.08 - axis_high) else 0
    right <- max(right, if (length(foot)) max(inches(foot, small, FALSE)) - left - width / 2.54 + 0.2)
    if (!is.null(title)) { top <- top + 0.3 * base_size / 11; words_at <- c(words_at, list(put(title, NULL, -left + 0.1, "left", TRUE, tone(ink, "grey10"), 0.955 * base_size, grid::unit(1, "npc") + grid::unit(0.16 * base_size / 11, "inches")))) }
  }
  # The words go straight on the page. annotation_custom() would put them on the axis, and loses them on a log axis.
  if (length(words_at <- Filter(Negate(is.null), words_at))) words_at <- ggplot2::layer(
    geom = ggplot2::ggproto(NULL, ggplot2::GeomCustomAnn, draw_panel = function(data, panel_params, coord, grob) grob), stat = "identity", position = "identity",
    data = d[1, ], inherit.aes = FALSE, show.legend = FALSE, params = list(grob = do.call(grid::grobTree, words_at)))
  arrow <- function(ends) grid::arrow(length = grid::unit(0.07, "inches"), ends = ends, type = "closed")
  # A title or subtitle can be wider than the plot; both start where the plot does.
  width <- width / 2.54
  over <- max(if (!table) inches(subtitle, small, FALSE), if (!is.null(title)) inches(title, 0.955 * base_size, TRUE) - if (table) left - 0.1 else 0, if (show_xlab) inches(strsplit(xlab, "\n")[[1]], pt, FALSE)) - width + 0.1
  left <- max(left, room[1]); right <- max(right, over, room[2])
  high <- (nrow(d) + heads + 0.2) * 0.27 * spacing * base_size / 11
  tall <- high + 0.28 + base_size / 11 * (0.5 + (if (show_xlab) 0.25 + 0.17 * grepl("\n", xlab) else 0) + (if (!is.null(title)) 0.22 else 0) + (if (!is.null(caption)) 0.2 else 0))
  if (table) tall <- high + top + 10 / 72 + axis_high + below
  p <- ggplot2::ggplot(d, ggplot2::aes(y = .data$y)) +
    (if (!is.na(ref) && ref >= xlim[1] && ref <= xlim[2]) ggplot2::annotate("segment", x = ref, xend = ref, y = if (table) 0.4 else -Inf, yend = if (table) nrow(d) + 0.5 else Inf, linetype = "dashed", colour = tone(mute, "grey45"), linewidth = if (plain) 0.4 else 0.6)) +
    ggplot2::geom_errorbar(data = bar[!(bar$y %in% c(cut_lo$y, cut_hi$y)), ], ggplot2::aes(xmin = .data$from, xmax = .data$to), orientation = "y", width = if (plain) 0 else 0.22, linewidth = thick, colour = col_line) +
    (if (nrow(cut_lo) + nrow(cut_hi)) lapply(split(rbind(cut_lo, cut_hi), seq_len(nrow(cut_lo) + nrow(cut_hi))), function(z) ggplot2::geom_segment(data = z, ggplot2::aes(x = .data$from, xend = .data$to, yend = .data$y),
      linewidth = thick, colour = col_line, arrow = arrow(if (z$lower < xlim[1] && z$upper > xlim[2]) "both" else if (z$lower < xlim[1]) "first" else "last")))) +
    (if (nrow(dot)) ggplot2::geom_point(data = dot, ggplot2::aes(x = .data$est), shape = 15, size = dot$size, colour = col_study)) +
    (if (nrow(gap)) ggplot2::geom_segment(data = gap, ggplot2::aes(x = .data$from, xend = .data$to, yend = .data$y), linewidth = (if (plain) 2.8 else 1.6) * thick, colour = col_predict)) +
    (if (NROW(diamond)) ggplot2::geom_polygon(data = diamond, ggplot2::aes(x = .data$x, y = .data$y, group = .data$id), fill = col_pooled, colour = col_pooled, linewidth = 0.3, alpha = ifelse(diamond$type == "group", 0.6, 1))) +
    words_at +
    (if (!table) ggplot2::geom_text(x = -Inf, label = paste0(d$label, "  "), hjust = 1, size = pt / ggplot2::.pt, family = font, colour = names_col, fontface = ifelse(d$type == "predict" | (plain & d$type == "study"), "plain", "bold"))) +
    (if (!table) ggplot2::geom_text(x = Inf, label = paste0("  ", d$text), hjust = 0, size = pt / ggplot2::.pt, family = font, colour = side, fontface = ifelse(strong, "bold", "plain"))) +
    (if (ratio) ggplot2::scale_x_log10(breaks = breaks, labels = format(breaks, trim = TRUE, drop0trailing = TRUE, scientific = FALSE))
     else ggplot2::scale_x_continuous(breaks = breaks, labels = format(breaks, trim = TRUE, drop0trailing = TRUE))) +
    (if (table) ggplot2::scale_y_continuous(breaks = NULL, limits = c(0.4, nrow(d) + heads + 0.6), expand = c(0, 0)) else ggplot2::scale_y_continuous(breaks = NULL, expand = ggplot2::expansion(add = 0.6))) +
    ggplot2::coord_cartesian(xlim = xlim, expand = TRUE, clip = "off") +
    ggplot2::labs(title = if (!table) title, subtitle = subtitle, x = if (show_xlab) xlab, y = NULL, caption = caption) +
    ggplot2::theme_classic(base_size = base_size, base_family = font) +
    ggplot2::theme(
      axis.line.y = ggplot2::element_blank(),
      axis.line.x = ggplot2::element_line(colour = tone(mute, "grey15"), linewidth = if (plain) 0.4 else 0.6),
      axis.ticks.x = ggplot2::element_line(colour = tone(mute, "grey15"), linewidth = if (plain) 0.4 else 0.5),
      axis.text.x = ggplot2::element_text(colour = tone(mute, "grey25"), size = 0.75 * base_size),
      axis.title.x = ggplot2::element_text(colour = tone(ink, "grey20"), size = pt, margin = ggplot2::margin(t = 6), lineheight = 1.25),
      plot.title = ggplot2::element_text(face = "bold", colour = tone(ink, "grey10"), size = 0.955 * base_size, margin = ggplot2::margin(b = 2)),
      plot.subtitle = ggplot2::element_text(colour = tone(mute, "grey45"), size = 0.727 * base_size, margin = ggplot2::margin(b = 8)),
      plot.caption = ggplot2::element_text(colour = tone(mute, "grey35"), size = 0.727 * base_size, hjust = 0),
      plot.background = ggplot2::element_rect(fill = paper, colour = NA), panel.background = ggplot2::element_rect(fill = paper, colour = NA),
      plot.margin = ggplot2::margin(72 * top, 72 * right, 10 + 72 * below, 72 * left))
  attr(p, "forest") <- list(width = left + width + right, height = tall, left = left, plot = width, right = right, high = high,
    xlim = xlim, xlab = xlab, margin = c(top, right, 10 / 72 + below, left), axis = paste(ratio, ref), rows = d, paper = paper,
    again = function(...) do.call(forest_panel, utils::modifyList(args, list(...), keep.null = TRUE)))
  p
}

# Several panels in one figure: one under another, or in columns. Needs the patchwork package.
#   same_axis: one x-axis for all of them; its title is written once where the next panel below has the same.
forest_figure <- function(panels, columns = 1, same_axis = FALSE) {
  n <- length(panels); info <- function(what) vapply(panels, function(p) attr(p, "forest")[[what]], 0)
  line <- (seq_len(n) - 1) %/% columns; column <- (seq_len(n) - 1) %% columns
  most <- function(x, by) as.numeric(tapply(x, by, max))
  again <- function(i, ...) attr(panels[[i]], "forest")$again(...)
  if (same_axis) {
    if (length(unique(vapply(panels, function(p) attr(p, "forest")$axis, ""))) > 1) stop("These results are not on the same scale, so they cannot share an x-axis.")
    xlim <- range(vapply(panels, function(p) attr(p, "forest")$xlim, c(0, 0))); xlab <- vapply(panels, function(p) attr(p, "forest")$xlab, "")
    panels <- lapply(seq_len(n), function(i) again(i, xlim = xlim, show_xlab = i + columns > n || xlab[i] != xlab[i + columns]))
  }
  # The names, the plots and the results of the panels in a column stand under each other.
  room <- cbind(most(info("left"), column), most(info("right"), column))
  panels <- lapply(seq_len(n), function(i) again(i, room = room[column[i] + 1, ]))
  high <- info("high"); rest <- info("height") - high; beside <- 0.3; above <- 0.15
  size <- list(width = sum(most(info("left"), column) + most(info("plot"), column) + most(info("right"), column)) + beside * max(column),
               height = sum(most(high, line) + most(rest, line)) + above * max(line), xlim = unlist(lapply(panels, function(p) attr(p, "forest")$xlim)), paper = attr(panels[[1]], "forest")$paper)
  widths <- most(info("plot"), column)
  panels <- lapply(seq_len(n), function(i) { edge <- 72 * (attr(panels[[i]], "forest")$margin + c(above * (line[i] > 0), beside * (column[i] < columns - 1), 0, 0))
    panels[[i]] + ggplot2::theme(plot.margin = ggplot2::margin(edge[1], edge[2], edge[3], edge[4])) })
  p <- patchwork::wrap_plots(panels, ncol = columns, heights = most(high, line), widths = widths) +
    patchwork::plot_annotation(theme = ggplot2::theme(plot.background = ggplot2::element_rect(fill = size$paper, colour = NA)))
  attr(p, "forest") <- size
  p
}
