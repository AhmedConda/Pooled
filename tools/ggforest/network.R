# A network meta-analysis in colour: the network graph, the forest plot against the reference, and direct beside indirect
# evidence, from a result of netmeta(). Everything comes from nm, so the plots and summary(nm) always agree.
#   paper, ink, mute: the page, the words, and the axis and small print. words: the words in another language.
network_look <- function(nm, paper, ink, mute, font, words) {
  mix <- function(a, b, share) grDevices::rgb(t(grDevices::col2rgb(a) * (1 - share) + grDevices::col2rgb(b) * share), maxColorValue = 255)
  dark <- sum(grDevices::col2rgb(paper) * c(0.2126, 0.7152, 0.0722)) < 110
  hues <- if (dark) c("#5b8def", "#d98a1f", "#1fa37a", "#c65bd0", "#e5605f", "#1f9fbd", "#7fa82f", "#9a7bf0")
          else c("#1d4ed8", "#d97706", "#059669", "#c026d3", "#b91c1c", "#0891b2", "#65a30d", "#7c3aed")
  # On a tinted page a colour moves towards the words until it stands out (contrast 3 to 1).
  light <- function(v) { v <- grDevices::col2rgb(v)[, 1] / 255; sum(c(0.2126, 0.7152, 0.0722) * ifelse(v <= 0.03928, v / 12.92, ((v + 0.055) / 1.055)^2.4)) + 0.05 }
  clear <- function(v) { step <- 0; new <- v; while (step < 1 && max(light(new), light(paper)) / min(light(new), light(paper)) < 3) { step <- step + 0.05; new <- mix(v, ink, step) }; new }
  hues <- vapply(hues, clear, "", USE.NAMES = FALSE); grey <- clear(mix(mute, paper, 0.4)); trts <- nm$trts
  # A treatment has the same colour in every plot, whatever the reference is. After eight, the names have to do.
  col <- stats::setNames(c(hues, rep(grey, length(trts)))[seq_along(trts)], trts)
  say <- utils::modifyList(list(study = "%s study", studies = "%s studies", indirect_only = "Compared only indirectly", treatment = "Treatment",
    against = "Compared with %s", random = "random effects model", common = "common effect model", ci = "95% CI", vs = "%s vs %s", comparison = "Comparison",
    direct = "Direct estimate", indirect = "Indirect estimate", network = "Network estimate", k = "Studies", share = "Direct evidence"), as.list(words))
  gp <- function(size, col = ink, face = "plain") grid::gpar(fontsize = size, col = col, fontface = face, fontfamily = font, lineheight = 1.05)
  wide <- function(x, size, face = "plain") max(0, vapply(x, function(s) grid::convertWidth(grid::grobWidth(grid::textGrob(s, gp = gp(size, face = face))), "inches", valueOnly = TRUE), 0))
  list(mix = mix, hues = hues, grey = grey, col = col, say = say, gp = gp, wide = wide, font = font, paper = paper, ink = ink, mute = mute,
    deep = function(x) if (x == grey) mute else mix(x, ink, 0.3), pale = function(x) mix(paper, x, if (dark) 0.2 else 0.09),   # words in a colour, and the shade behind them
    text = function(s, x, y, size, col = ink, h = 0, face = "plain") grid::grid.text(s, grid::unit(x, "inches"), grid::unit(y, "inches"), hjust = h, vjust = 0.5, gp = gp(size, col, face)),
    line = function(x, y, col, lwd = 1, lty = 1, arrow = NULL) grid::grid.lines(grid::unit(x, "inches"), grid::unit(y, "inches"), arrow = arrow, gp = grid::gpar(col = col, fill = col, lwd = lwd, lty = lty, lineend = "butt")),
    box = function(x, y, w, h, fill, col = NA) grid::grid.rect(grid::unit(x, "inches"), grid::unit(y, "inches"), grid::unit(w, "inches"), grid::unit(h, "inches"), gp = grid::gpar(fill = fill, col = col, lwd = 0.8)),
    shape = function(x, y, fill) grid::grid.polygon(grid::unit(x, "inches"), grid::unit(y, "inches"), gp = grid::gpar(fill = fill, col = fill, lwd = 0.5)))
}
# Lines are thicker the more studies compare two treatments. A line to the reference has the colour of the other treatment.
#   n: the number of people under each name. indirect: dashed lines between treatments that no study compared.
network_graph <- function(nm, n = FALSE, indirect = TRUE, font = "sans", paper = "#ffffff", ink = "#1e293b", mute = "#475569", words = list()) {
  L <- network_look(nm, paper, ink, mute, font, words); ref <- nm$reference.group; trts <- c(ref, setdiff(nm$trts, ref)); N <- length(trts)
  grid::grid.newpage(); W <- grid::convertWidth(grid::unit(1, "npc"), "inches", valueOnly = TRUE); H <- grid::convertHeight(grid::unit(1, "npc"), "inches", valueOnly = TRUE)
  grid::grid.rect(gp = grid::gpar(fill = paper, col = NA))
  k <- nm$A.matrix[trts, trts]; two <- which(upper.tri(k), arr.ind = TRUE); two <- data.frame(a = two[, 1], b = two[, 2], k = k[two])
  dashes <- indirect && any(two$k == 0)
  # The names stand outside the ring, and the ring takes the room they leave.
  size <- if (N > 12) 9 else 10.5; r <- min(0.2, 2.6 / N); name <- vapply(trts, function(s) paste(strwrap(s, if (N > 8) 14 else 18), collapse = "\n"), "")
  if (n) name <- paste0(name, "\n(n = ", format(nm$n.trts[match(trts, nm$trts)], trim = TRUE, scientific = FALSE), ")")
  angle <- pi / 2 - 2 * pi * (seq_len(N) - 1) / N; cx <- cos(angle); cy <- sin(angle); side <- if (N == 3) 0 * cx else sign(round(cx, 6)) * pmin(1, 1.6 * abs(cx))
  lift <- if (N == 3) sign(cy) else cy * sqrt(pmax(0, 1 - side^2 * cx^2)); tw <- vapply(name, L$wide, 0, size = size); th <- (lengths(strsplit(name, "\n"))) * size * 1.1 / 72
  gap <- r + 0.08; foot <- if (dashes) 0.35 else 0
  right <- side * gap + (side + 1) / 2 * tw; left <- side * gap + (side - 1) / 2 * tw; up <- lift * gap + (lift + 1) / 2 * th; down <- lift * gap + (lift - 1) / 2 * th
  room <- function(half, at, from, to) { x <- c((half - pmax(to, r))[at > 0.05] / at[at > 0.05], (half + pmin(from, -r))[at < -0.05] / -at[at < -0.05]); max(0.6, min(x)) }
  Rx <- room(W / 2 - 0.12, cx, left, right); Ry <- room((H - foot) / 2 - 0.12, cy, down, up); R <- c(min(Rx, 1.3 * Ry), min(Ry, 1.3 * Rx))
  x <- W / 2 + R[1] * cx; y <- (H + foot) / 2 + R[2] * cy; y <- y + ((H + foot) / 2 - (max(y + pmax(up, r)) + min(y + pmin(down, -r))) / 2)
  faint <- L$mix(L$grey, paper, if (sum(two$k == 0) > 15) 0.6 else 0)   # many dashed lines stay in the background
  if (dashes) for (i in which(two$k == 0)) L$line(x[c(two$a[i], two$b[i])], y[c(two$a[i], two$b[i])], faint, 1, "44")
  e <- two[two$k > 0, ]; e$col <- ifelse(e$a == 1, L$col[trts[e$b]], L$grey); e <- e[order(e$a == 1, e$k), ]   # those to the reference on top
  for (i in seq_len(nrow(e))) L$line(x[c(e$a[i], e$b[i])], y[c(e$a[i], e$b[i])], e$col[i], 1.5 + 5 * e$k[i] / max(e$k, 5))
  # The number of studies in a box on each line, at the free place nearest to its middle; only the number if there is no room for the word.
  over <- function(a, b) sum(pmax(0, pmin(a[1] + a[3] / 2, b[, 1] + b[, 3] / 2) - pmax(a[1] - a[3] / 2, b[, 1] - b[, 3] / 2)) * pmax(0, pmin(a[2] + a[4] / 2, b[, 2] + b[, 4] / 2) - pmax(a[2] - a[4] / 2, b[, 2] - b[, 4] / 2)))
  names_at <- cbind(x + (left + right) / 2, y + (down + up) / 2, tw, th)
  along <- seq(0.02, 0.98, 0.02); path <- lapply(seq_len(nrow(e)), function(i) cbind(x[e$a[i]] + along * (x[e$b[i]] - x[e$a[i]]), y[e$a[i]] + along * (y[e$b[i]] - y[e$a[i]])))
  for (long in c(TRUE, FALSE)) {
    lab <- if (long) sprintf(ifelse(e$k == 1, L$say$study, L$say$studies), e$k) else as.character(e$k)
    small <- if (N > 8) 8 else 9; taken <- rbind(cbind(x, y, 2 * r, 2 * r), names_at); at <- NULL; clash <- 0
    for (i in rev(seq_len(nrow(e)))) {
      a <- e$a[i]; b <- e$b[i]; w <- L$wide(lab[i], small) + 0.14; h <- small / 72 + 0.1
      spots <- lapply(c(0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7, 0.25, 0.75), function(t) c(x[a] + t * (x[b] - x[a]), y[a] + t * (y[b] - y[a]), w + 0.05, h + 0.05))
      cost <- vapply(spots, over, 0, b = taken); others <- do.call(rbind, path[-i])   # better not where another line passes
      on <- if (is.null(others)) 0 * cost else vapply(spots, function(s) any(abs(others[, 1] - s[1]) < s[3] / 2 & abs(others[, 2] - s[2]) < s[4] / 2) * 0.001, 0)
      best <- which.min(round(cost + on, 4)); clash <- clash + cost[best]
      taken <- rbind(taken, spots[[best]]); at <- rbind(data.frame(i = i, x = spots[[best]][1], y = spots[[best]][2], w = w, h = h), at)
    }
    if (clash < 0.002) break
  }
  for (j in seq_len(nrow(at))) with(at[j, ], { L$box(x, y, w, h, L$pale(e$col[i]), L$mix(e$col[i], paper, 0.45)); L$text(lab[i], x, y, small, L$deep(e$col[i]), 0.5) })
  grid::grid.circle(grid::unit(x, "inches"), grid::unit(y, "inches"), grid::unit(r, "inches"), gp = grid::gpar(fill = L$col[trts], col = paper, lwd = 1.5))
  for (i in seq_len(N)) grid::grid.text(name[i], grid::unit(names_at[i, 1], "inches"), grid::unit(names_at[i, 2], "inches"), gp = L$gp(size))
  if (dashes) { w <- L$wide(L$say$indirect_only, 9); L$line(W / 2 - w / 2 + c(-0.28, 0.12), c(0.22, 0.22), L$grey, 1, "44"); L$text(L$say$indirect_only, W / 2 - w / 2 + 0.2, 0.22, 9, mute) }
  invisible(nm)
}
# The table of the two forest plots: a shaded band over each part, a colour for each row, the results on the right.
#   d: one row for each line, with band (its heading) or est, lower, upper, col and mark. cols: more columns, as text. rel: ratios.
network_rows <- function(L, d, rel, head, cols = NULL, xlab = "", left = "", right = "") {
  f <- function(v) { s <- sprintf("%.2f", v); ifelse(s == "-0.00", "0.00", s) }; is_row <- !is.na(d$est)
  bt <- if (rel) exp else identity; res <- ifelse(is_row, f(bt(d$est)), ""); ci <- ifelse(is_row, paste0("[", f(bt(d$lower)), "; ", f(bt(d$upper)), "]"), "")
  # The axis: wide enough for the results, without letting one very uncertain result set the scale. Such an interval ends in an arrow.
  v <- d[is_row, ]; span <- max(diff(range(v$est)), stats::median(v$upper - v$lower), 1e-6)
  lim <- range(max(min(v$lower), min(v$est) - 1.5 * span), min(max(v$upper), max(v$est) + 1.5 * span), 0); lim <- lim + c(-0.04, 0.04) * diff(lim)
  if (rel) {
    ticks <- if (diff(lim) <= 6 * log(2)) 2^(-10:10) else if (diff(lim) <= 3 * log(10)) c(outer(c(1, 2, 5), 10^(-5:5))) else 10^(-9:9)
    if (sum(log(ticks) >= lim[1] & log(ticks) <= lim[2]) < 3) ticks <- c(outer(c(1, 1.2, 1.5, 2, 3, 5, 7), 10^(-3:3)))
    ticks <- sort(ticks); if (sum(log(ticks) >= lim[1] & log(ticks) <= lim[2]) < 3) ticks <- pretty(exp(lim), 4)
    ticks <- ticks[ticks > 0]; pos <- log(ticks)
  } else pos <- ticks <- pretty(lim, 5)
  in_it <- pos >= lim[1] - 1e-9 & pos <= lim[2] + 1e-9; pos <- pos[in_it]; ticks <- format(ticks[in_it], trim = TRUE, drop0trailing = TRUE, scientific = FALSE)
  if (length(ticks)) ticks <- vapply(ticks, function(s) if (grepl(".", s, fixed = TRUE)) sub("\\.?0+$", "", s) else s, "")
  s <- 10; line <- 0.27; pad <- 0.12; plot <- 3.7; col_w <- vapply(names(cols), function(h) max(L$wide(h, s, "bold"), L$wide(cols[[h]], s)), 0)
  # Room for the names, and for a heading that runs on over the empty part of the columns beside it.
  band_w <- L$wide(d$label[!is_row], s, "bold"); names_w <- max(L$wide(c(head[1], d$label[is_row]), s, "bold"), if (!length(cols)) min(band_w, 0) else 0)
  est_w <- max(L$wide(head[2], s, "bold"), L$wide(res, s)); ci_w <- max(L$wide(head[3], s, "bold"), L$wide(ci, s))
  x0 <- pad + names_w + sum(col_w + 0.22) + 0.25; W <- x0 + plot + 0.25 + est_w + 0.12 + ci_w + pad; if (pad * 2 + band_w > W) { plot <- plot + pad * 2 + band_w - W; W <- pad * 2 + band_w }
  under <- 0.24 + nzchar(xlab) * 0.22 + (nzchar(left) || nzchar(right)) * 0.22; H <- line * (nrow(d) + 1.2) + under
  X <- function(v) x0 + plot * (v - lim[1]) / diff(lim)
  grid::grid.newpage(); grid::grid.rect(gp = grid::gpar(fill = L$paper, col = NA))
  grid::pushViewport(grid::viewport(width = grid::unit(W, "inches"), height = grid::unit(H, "inches"))); on.exit(grid::popViewport())
  y <- H - line * (seq_len(nrow(d)) + 0.7); top <- H - line * 0.5; end <- under; ends <- cumsum(col_w + 0.22)
  L$text(head[1], pad, top, s, L$mute, 0, "bold"); L$text(head[2], x0 + plot + 0.25 + est_w, top, s, L$mute, 1, "bold"); L$text(head[3], W - pad, top, s, L$mute, 1, "bold")
  for (i in seq_along(cols)) L$text(names(cols)[i], pad + names_w + ends[i], top, s, L$mute, 1, "bold")
  L$line(X(c(0, 0)), c(end, H - 1.3 * line), L$mute, 1, "42")
  for (i in which(!is_row)) L$box(W / 2, y[i], W, line * 0.92, L$pale(L$hues[1]))
  for (i in which(!is_row)) L$text(d$label[i], pad, y[i], s, L$ink, 0, "bold")
  for (i in which(is_row)) {
    a <- max(d$lower[i], lim[1]); b <- min(d$upper[i], lim[2]); e <- d$est[i]; cl <- d$col[i]; cut <- c(d$lower[i] < lim[1], d$upper[i] > lim[2])
    L$text(d$label[i], pad, y[i], s); for (j in seq_along(cols)) if (nzchar(cols[[j]][i])) L$text(cols[[j]][i], pad + names_w + ends[j], y[i], s, L$ink, 1)
    if (d$mark[i] == "wide") L$shape(X(pmin(pmax(c(d$lower[i], e, d$upper[i], e), lim[1]), lim[2])), y[i] + c(0, 0.075, 0, -0.075), cl)
    else if (b > a) {
      L$line(X(c(a, b)), y[c(i, i)], cl, 1.6, 1, if (any(cut)) grid::arrow(length = grid::unit(0.07, "inches"), type = "closed", ends = if (all(cut)) "both" else if (cut[1]) "first" else "last"))
      for (z in c(a, b)[!cut]) L$line(X(c(z, z)), y[i] + c(-0.045, 0.045), cl, 1.6)
      if (e >= lim[1] && e <= lim[2]) if (d$mark[i] == "square") L$box(X(e), y[i], 0.115, 0.115, cl) else L$shape(X(e) + c(-0.075, 0, 0.075, 0), y[i] + c(0, 0.075, 0, -0.075), cl)
    }
    L$text(res[i], x0 + plot + 0.25 + est_w, y[i], s, L$deep(cl), 1); L$text(ci[i], W - pad, y[i], s, L$deep(cl), 1)
  }
  L$line(c(x0, x0 + plot), c(end, end), L$mute, 1)
  for (i in seq_along(pos)) { L$line(X(pos[c(i, i)]), end - c(0, 0.05), L$mute, 1); L$text(ticks[i], X(pos[i]), end - 0.15, 9, L$mute, 0.5) }
  if (nzchar(xlab)) L$text(xlab, x0 + plot / 2, end - 0.36, s, L$ink, 0.5)
  if (nzchar(left)) L$text(left, X(0) - 0.12, 0.1, 9, L$mute, 1); if (nzchar(right)) L$text(right, X(0) + 0.12, 0.1, 9, L$mute, 0)
}
# Every treatment against the reference, best P-score first.
network_forest <- function(nm, xlab = "", left = "", right = "", font = "sans", paper = "#ffffff", ink = "#1e293b", mute = "#475569", words = list()) {
  L <- network_look(nm, paper, ink, mute, font, words); model <- if (isTRUE(nm$random)) "random" else "common"; ref <- nm$reference.group
  best <- sort(netmeta::netrank(nm, small.values = nm$small.values)[[paste0("ranking.", model)]], decreasing = TRUE); who <- setdiff(names(best), ref)
  get <- function(what) nm[[paste0(what, ".", model)]][who, ref]
  d <- rbind(data.frame(label = paste0(sprintf(L$say$against, ref), " (", L$say[[model]], ")"), est = NA, lower = NA, upper = NA, col = NA, mark = NA),
             data.frame(label = who, est = get("TE"), lower = get("lower"), upper = get("upper"), col = unname(L$col[who]), mark = "square"))
  network_rows(L, d, nm$sm %in% c("OR", "RR", "HR", "IRR", "ROM"), c(L$say$treatment, nm$sm, L$say$ci), NULL, xlab, left, right)
}
# Direct beside indirect evidence, for every comparison that has both, and the result of the whole network under them.
network_split <- function(nm, font = "sans", paper = "#ffffff", ink = "#1e293b", mute = "#475569", words = list()) {
  L <- network_look(nm, paper, ink, mute, font, words); model <- if (isTRUE(nm$random)) "random" else "common"; s <- netmeta::netsplit(nm)
  from <- lapply(c(direct = "direct.", indirect = "indirect.", network = ""), function(p) s[[paste0(p, model)]])
  both <- which(!is.na(from$direct$TE) & !is.na(from$indirect$TE)); if (!length(both)) stop("No comparison has both direct and indirect evidence.")
  d <- do.call(rbind, lapply(both, function(i) rbind(
    data.frame(label = do.call(sprintf, c(L$say$vs, as.list(strsplit(s$comparison[i], s$sep.trts, fixed = TRUE)[[1]]))), est = NA, lower = NA, upper = NA, col = NA, mark = NA),
    do.call(rbind, Map(function(e, name, col, mark) data.frame(label = L$say[[name]], est = e$TE[i], lower = e$lower[i], upper = e$upper[i], col = col, mark = mark),
      from, names(from), L$hues[1:3], c("square", "diamond", "wide"))))))
  at <- seq(2, nrow(d), 4); put <- function(v) { x <- rep("", nrow(d)); x[at] <- v; x }; I2 <- from$direct$I2[both]
  cols <- list(put(s$k[both]), put(sprintf("%.2f", s[[paste0("prop.", model)]][both])), put(ifelse(is.na(I2), "", sprintf("%.1f%%", 100 * I2))))
  names(cols) <- c(L$say$k, L$say$share, "I\u00b2")
  network_rows(L, d, nm$sm %in% c("OR", "RR", "HR", "IRR", "ROM"), c(paste0(L$say$comparison, " (", L$say[[model]], ")"), nm$sm, L$say$ci), cols)
}
