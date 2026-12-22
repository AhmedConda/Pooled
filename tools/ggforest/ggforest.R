# A forest plot in ggplot2 from a result of the meta package. The numbers come from m, so the plot,
# the text beside it and summary(m) always agree.
#   xlim, breaks, ref: the axis; left out, they are worked out from the results.
#   order: a number (or name) for each study to sort by; left out, the order of the data.
#   paper, ink, mute: the page, the words, and the axis and small print; left out, black on white.
#   plain: thin intervals without end caps, and names that are not bold.
#   width: the plotting area in cm. The size of the whole figure is in attr(p, "forest").
forest_panel <- function(m, title = NULL, xlab = NULL, measure = NULL, xlim = NULL, breaks = NULL, ref = NULL,
                         order = NULL, show_xlab = TRUE, het = TRUE, test = TRUE, by_weight = TRUE,
                         digits = 2, digits_p = 3, base_size = 11, font = "", square = 1, line = 1, spacing = 1,
                         width = 10.5, col_study = "#1B3A5C", col_line = col_study, col_pooled = "#A62626",
                         col_predict = col_pooled, paper = "white", ink = NULL, mute = NULL, plain = FALSE, words = list()) {
  args <- as.list(environment())
  tone <- function(given, usual) if (is.null(given)) usual else given
  say <- utils::modifyList(list(random = "Random effects model", common = "Common effect model", predict = "Prediction interval",
                                ci = "95% CI", p = "P", subgroups = "Test for subgroup differences"), words)
  # Arabic and Hebrew words turn what follows them around. So in the subtitle the numbers come before the words,
  # and the two sides of the axis get marks that keep the left one on the left.
  rtl <- function(x) { code <- utf8ToInt(enc2utf8(x)); any(code >= 0x590 & code <= 0x8ff) }
  sm <- m$sm
  ratio <- sm %in% c("OR", "RR", "HR", "IRR", "ROM", "DOR", "MLN")
  one_group <- sm %in% c("MRAW", "MLN", "PLOGIT", "PFT", "PAS", "PLN", "PRAW")   # nothing to test against
  prop <- sm %in% c("PLOGIT", "PFT", "PAS", "PLN", "PRAW")
  if (is.null(measure)) measure <- if (prop) "Proportion" else if (sm %in% c("MRAW", "MLN")) "Mean" else sm
  if (is.null(xlab)) {
    long <- c(OR = "Odds Ratio", RR = "Risk Ratio", HR = "Hazard Ratio", RD = "Risk Difference", MD = "Mean Difference",
              SMD = "Standardised Mean Difference", IRR = "Incidence Rate Ratio", ROM = "Ratio of Means")
    xlab <- paste0(if (sm %in% names(long) && measure == sm) long[[sm]] else measure, " (", say$ci, ")")
  }
  if (is.null(ref)) ref <- if (prop || sm %in% c("MRAW", "MLN")) NA else if (ratio) 1 else 0
  # Freeman-Tukey proportions go back with each study's size; pooled ones with the harmonic mean, as in meta.
  harmonic <- function(n) if (is.null(n)) NULL else 1 / mean(1 / n, na.rm = TRUE)
  n_pool <- harmonic(m$n)
  back <- function(x, n = n_pool) as.numeric(utils::getFromNamespace("backtransf", "meta")(x, sm, n = if (is.null(n)) NULL else rep_len(n, length(x))))
  row <- function(label, est, lower, upper, weight = NA, type = "pooled", n = n_pool)
    data.frame(label = label, est = back(est, n), lower = back(lower, n), upper = back(upper, n), weight = weight, type = type)

  # ---- the rows, from top to bottom
  w <- if (isTRUE(m$random[1])) m$w.random else m$w.common
  if (is.null(w) || all(is.na(w)) || sum(w, na.rm = TRUE) == 0) w <- rep(NA_real_, length(m$TE))
  studies <- row(m$studlab, m$TE, m$lower, m$upper, 100 * w / sum(w, na.rm = TRUE), "study", m$n)
  if (inherits(m, "metaprop")) studies$est <- as.numeric(m$event / m$n)   # as in meta: events/n, so no events is 0
  full <- if (all(is.na(w))) NA else 100
  pooled <- function(random, common, rl, ru, cl, cu, weights = c(if (isTRUE(m$random[1])) NA else full, full), n = n_pool) rbind(
    if (isTRUE(m$common[1])) row(say$common, common, cl, cu, weights[1], n = n),
    if (isTRUE(m$random[1])) row(say$random, random, rl, ru, weights[2], n = n))
  o <- if (is.null(order)) seq_along(m$TE) else base::order(order)
  if (!is.null(m$subgroup)) {
    lev <- m$subgroup.levels
    d <- do.call(rbind, lapply(seq_along(lev), function(i) {
      here <- o[as.character(m$subgroup)[o] == as.character(lev[i])]
      p <- pooled(m$TE.random.w[i], m$TE.common.w[i], m$lower.random.w[i], m$upper.random.w[i],
                  m$lower.common.w[i], m$upper.common.w[i],
                  c(if (isTRUE(m$random[1])) NA else 1, 1) * sum(studies$weight[here]), harmonic(m$n[here]))
      p$type <- "group"
      rbind(row(as.character(lev[i]), NA, NA, NA, type = "head"), studies[here, ], p)
    }))
  } else d <- studies[o, ]
  d <- rbind(d, pooled(m$TE.random, m$TE.common, m$lower.random, m$upper.random, m$lower.common, m$upper.common))
  if (isTRUE(m$prediction[1]) && is.finite(m$lower.predict[1]))
    d <- rbind(d, row(say$predict, NA, m$lower.predict[1], m$upper.predict[1], type = "predict"))
  d$y <- rev(seq_len(nrow(d)))
  num <- function(x) formatC(x, format = "f", digits = digits)
  sep <- if (any(d$lower < 0, na.rm = TRUE)) " to " else "\u2013"
  d$text <- ifelse(d$type == "head", "", ifelse(d$type == "predict", paste0("(", num(d$lower), sep, num(d$upper), ")"),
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
    if (prop) r <- pmin(pmax(r, 0), 1)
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
  diamond <- do.call(rbind, lapply(seq_len(nrow(tip)), function(i) with(tip[i, ], data.frame(
    id = i, type = type, x = pmin(pmax(c(lower, est, upper, est), xlim[1]), xlim[2]), y = y + c(0, 0.3, 0, -0.3)))))
  gap <- d[d$type == "predict", ]

  # ---- the words above and below
  p_text <- function(p) if (p < 10^-digits_p) paste0(say$p, " < ", formatC(10^-digits_p, format = "f", digits = digits_p))
                        else paste0(say$p, " = ", formatC(p, format = "f", digits = digits_p))
  rnd <- isTRUE(m$random[1])
  est <- back(if (rnd) c(m$TE.random, m$lower.random, m$upper.random) else c(m$TE.common, m$lower.common, m$upper.common))
  pval <- if (rnd) m$pval.random else m$pval.common
  tau <- if (rnd && length(m$method.tau) && nzchar(m$method.tau[1])) paste0(m$method.tau[1], " ") else ""
  subtitle <- paste0(tau, measure, " ", num(est[1]), " (", if (!rtl(say$ci)) paste0(say$ci, ", "), num(est[2]), sep, num(est[3]), if (rtl(say$ci)) paste0(", ", say$ci, "\u200f"), ")",
    if (test && !one_group && isTRUE(is.finite(pval[1]))) paste0("; ", p_text(pval[1])),
    if (het && isTRUE(is.finite(m$I2[1]))) sprintf(" | I\u00b2 = %.1f%%, \u03c4\u00b2 = %s", 100 * m$I2[1], formatC(m$tau2[1], format = "f", digits = 3)))
  p_sub <- if (rnd) m$pval.Q.b.random else m$pval.Q.b.common
  caption <- if (test && !is.null(m$subgroup) && isTRUE(is.finite(p_sub[1]))) paste0(say$subgroups, ": ", p_text(p_sub[1]))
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
  arrow <- function(ends) grid::arrow(length = grid::unit(0.07, "inches"), ends = ends, type = "closed")
  # A title or subtitle can be wider than the plot; both start where the plot does.
  width <- width / 2.54
  over <- max(inches(subtitle, 0.727 * base_size, FALSE), if (!is.null(title)) inches(title, 0.955 * base_size, TRUE), if (show_xlab) inches(strsplit(xlab, "\n")[[1]], pt, FALSE)) - width + 0.1
  right <- max(right, over)
  high <- (nrow(d) + 0.2) * 0.27 * spacing * base_size / 11
  tall <- high + 0.28 + base_size / 11 * (0.5 + (if (show_xlab) 0.25 + 0.17 * grepl("\n", xlab) else 0) + (if (!is.null(title)) 0.22 else 0) + (if (!is.null(caption)) 0.2 else 0))
  p <- ggplot2::ggplot(d, ggplot2::aes(y = .data$y)) +
    (if (!is.na(ref) && ref >= xlim[1] && ref <= xlim[2]) ggplot2::geom_vline(xintercept = ref, linetype = "dashed", colour = tone(mute, "grey45"), linewidth = if (plain) 0.4 else 0.6)) +
    ggplot2::geom_errorbar(data = bar[!(bar$y %in% c(cut_lo$y, cut_hi$y)), ], ggplot2::aes(xmin = .data$from, xmax = .data$to), orientation = "y", width = if (plain) 0 else 0.22, linewidth = thick, colour = col_line) +
    (if (nrow(cut_lo) + nrow(cut_hi)) lapply(split(rbind(cut_lo, cut_hi), seq_len(nrow(cut_lo) + nrow(cut_hi))), function(z) ggplot2::geom_segment(data = z, ggplot2::aes(x = .data$from, xend = .data$to, yend = .data$y),
      linewidth = thick, colour = col_line, arrow = arrow(if (z$lower < xlim[1] && z$upper > xlim[2]) "both" else if (z$lower < xlim[1]) "first" else "last")))) +
    (if (nrow(dot)) ggplot2::geom_point(data = dot, ggplot2::aes(x = .data$est), shape = 15, size = dot$size, colour = col_study)) +
    (if (nrow(gap)) ggplot2::geom_segment(data = gap, ggplot2::aes(x = .data$from, xend = .data$to, yend = .data$y), linewidth = (if (plain) 2.8 else 1.6) * thick, colour = col_predict)) +
    (if (NROW(diamond)) ggplot2::geom_polygon(data = diamond, ggplot2::aes(x = .data$x, y = .data$y, group = .data$id), fill = col_pooled, colour = col_pooled, linewidth = 0.3, alpha = ifelse(diamond$type == "group", 0.6, 1))) +
    ggplot2::geom_text(x = -Inf, label = paste0(d$label, "  "), hjust = 1, size = pt / ggplot2::.pt, family = font, colour = names_col, fontface = ifelse(d$type == "predict" | (plain & d$type == "study"), "plain", "bold")) +
    ggplot2::geom_text(x = Inf, label = paste0("  ", d$text), hjust = 0, size = pt / ggplot2::.pt, family = font, colour = side, fontface = ifelse(strong, "bold", "plain")) +
    (if (ratio) ggplot2::scale_x_log10(breaks = breaks, labels = format(breaks, trim = TRUE, drop0trailing = TRUE, scientific = FALSE))
     else ggplot2::scale_x_continuous(breaks = breaks, labels = format(breaks, trim = TRUE, drop0trailing = TRUE))) +
    ggplot2::scale_y_continuous(breaks = NULL, expand = ggplot2::expansion(add = 0.6)) +
    ggplot2::coord_cartesian(xlim = xlim, expand = TRUE, clip = "off") +
    ggplot2::labs(title = title, subtitle = subtitle, x = if (show_xlab) xlab, y = NULL, caption = caption) +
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
      plot.margin = ggplot2::margin(10, 72 * right, 10, 72 * left))
  attr(p, "forest") <- list(width = left + width + right, height = tall, left = left, plot = width, right = right, high = high,
    xlim = xlim, axis = paste(ratio, ref), rows = d, paper = paper,
    again = function(...) do.call(forest_panel, utils::modifyList(args, list(...), keep.null = TRUE)))
  p
}

# Several panels in one figure: one under another, or in columns. Needs the patchwork package.
#   same_axis: one x-axis for all of them, with its title under the last.
forest_figure <- function(panels, columns = 1, same_axis = FALSE) {
  n <- length(panels); info <- function(what) vapply(panels, function(p) attr(p, "forest")[[what]], 0)
  if (same_axis) {
    if (length(unique(vapply(panels, function(p) attr(p, "forest")$axis, ""))) > 1) stop("These results are not on the same scale, so they cannot share an x-axis.")
    xlim <- range(vapply(panels, function(p) attr(p, "forest")$xlim, c(0, 0)))
    panels <- lapply(seq_len(n), function(i) attr(panels[[i]], "forest")$again(xlim = xlim, show_xlab = i > n - columns))
  }
  line <- (seq_len(n) - 1) %/% columns; column <- (seq_len(n) - 1) %% columns
  most <- function(x, by) as.numeric(tapply(x, by, max))
  high <- info("high"); rest <- info("height") - high
  p <- patchwork::wrap_plots(panels, ncol = columns, heights = most(high, line), widths = most(info("plot"), column)) +
    patchwork::plot_annotation(theme = ggplot2::theme(plot.background = ggplot2::element_rect(fill = attr(panels[[1]], "forest")$paper, colour = NA)))
  attr(p, "forest") <- list(width = sum(most(info("left"), column) + most(info("plot"), column) + most(info("right"), column)),
                            height = sum(most(high, line) + most(rest, line)), xlim = unlist(lapply(panels, function(p) attr(p, "forest")$xlim)), paper = attr(panels[[1]], "forest")$paper)
  p
}
