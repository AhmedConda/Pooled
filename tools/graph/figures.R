# Draws the test figures for the graph reader (assets/graph.js), and writes down what they show.
# R works out where each true value lies in the picture, so the answers do not come from Pooled.
#   Rscript tools/graph/figures.R        (from the repo root)
# Writes tests/graph/*.png, tests/graph/figures.json and the two examples on the page
# (assets/graph-example.png and assets/km-example.png). The test figures show made-up data; the two examples show published trials.
out <- list(); W <- 900; H <- 600
px <- function(x, y) list(x = grconvertX(x, "user", "ndc") * W, y = (1 - grconvertY(y, "user", "ndc")) * H)
json <- function(x) {
  if (is.list(x)) { b <- vapply(x, json, ""); if (is.null(names(x))) paste0("[", paste(b, collapse = ","), "]") else paste0("{", paste0('"', names(x), '":', b, collapse = ","), "}") }
  else if (length(x) > 1) paste0("[", paste(vapply(x, json, ""), collapse = ","), "]")
  else if (is.character(x)) paste0('"', x, '"') else if (is.na(x)) "null" else format(x, digits = 10, scientific = FALSE)
}
fig <- function(name, file, draw, w = 900, h = 600, res = 110) {
  W <<- w; H <<- h; if (grepl("jpg$", file)) jpeg(file, w, h, res = res, quality = 80, type = "cairo") else png(file, w, h, res = res, type = "cairo"); par(mar = c(4.2, 4.4, 1, 1), las = 1, family = "sans")
  out[[name]] <<- draw(); dev.off()
}
marks <- function(at, y = TRUE) lapply(at, function(v) c(px(if (y) grconvertX(0, "npc", "user") else v, if (y) v else grconvertY(0, "npc", "user")), v = v))
whisk <- function(x, lo, hi, ...) arrows(x, lo, x, hi, angle = 90, code = 3, length = .05, ...)

# 1. Two groups over time, mean and SE, both axes with numbers
line <- function() {
  tm <- c(0, 6, 12, 24); m <- list(Intervention = c(6.8, 4.1, 3.2, 2.45), Control = c(6.9, 5.6, 4.9, 4.3)); se <- list(Intervention = c(.31, .28, .26, .24), Control = c(.33, .35, .3, .29)); off <- c(-.25, .25)
  plot(NA, xlim = c(-1, 25), ylim = c(0, 10), xlab = "Hours after surgery", ylab = "Pain score (0 to 10)", xaxt = "n", bty = "l"); axis(1, tm)
  pts <- list()
  for (g in 1:2) { x <- tm + off[g]; lines(x, m[[g]], lty = g); whisk(x, m[[g]] - se[[g]], m[[g]] + se[[g]]); points(x, m[[g]], pch = c(19, 21)[g], bg = "white", cex = 1.2)
    for (i in 1:4) pts[[length(pts) + 1]] <- list(g = names(m)[g], x = x[i], m = m[[g]][i], err = se[[g]][i], at = list(m = px(x[i], m[[g]][i]), hi = px(x[i], m[[g]][i] + se[[g]][i]), lo = px(x[i], m[[g]][i] - se[[g]][i]))) }
  legend("topright", names(m), pch = c(19, 21), lty = 1:2, bty = "n")
  list(y = marks(c(0, 10)), x = marks(c(0, 24), FALSE), points = pts)
}
fig("line", "tests/graph/line.png", line)
# The page's own example: a published trial. Means and SEs of the 52 patients who answered at every visit, worked out from the
# trial's data as given in the R package HSAUR (BtheB): Proudfoot et al. 2003, Psychological Medicine 33:217-227.
beat <- function() {
  par(mar = c(5.6, 4.4, 1, 1))
  tm <- c(0, 2, 4, 6, 8); off <- c(-.08, .08)
  m <- list("Beat the Blues" = c(22.00, 10.85, 10.33, 9.48, 8.85), "Usual care" = c(24.12, 20.08, 17.84, 15.92, 13.60)); se <- list(c(2.10, 1.26, 1.33, 1.55, 1.17), c(1.61, 2.30, 2.43, 2.56, 2.29))
  plot(NA, xlim = c(-.3, 8.3), ylim = c(0, 30), xlab = "Months", ylab = "Depression score (BDI-II)", xaxt = "n", bty = "l"); axis(1, tm)
  pts <- list()
  for (g in 1:2) { x <- tm + off[g]; lines(x, m[[g]], lty = g); whisk(x, m[[g]] - se[[g]], m[[g]] + se[[g]]); points(x, m[[g]], pch = c(19, 21)[g], bg = "white", cex = 1.2)
    for (i in seq_along(tm)) pts[[length(pts) + 1]] <- list(g = names(m)[g], x = x[i], m = m[[g]][i], err = se[[g]][i], at = list(m = px(x[i], m[[g]][i]), hi = px(x[i], m[[g]][i] + se[[g]][i]), lo = px(x[i], m[[g]][i] - se[[g]][i]))) }
  legend("topright", paste0(names(m), " (n = ", c(27, 25), ")"), pch = c(19, 21), lty = 1:2, bty = "n")
  mtext("Mean and SE. Drawn from the data of Proudfoot et al., Psychological Medicine 2003", 1, 4.4, adj = 0, cex = .75, col = "grey35")
  list(y = marks(c(0, 30)), x = marks(c(0, 8), FALSE), points = pts)
}
fig("example", "assets/graph-example.png", beat, 760, 520, 95)

# 2. Bars with one-sided SD whiskers
fig("bar", "tests/graph/bar.png", function() {
  m <- rbind(c(42.5, 31.2, 18.7), c(44.1, 39.6, 35.3)); s <- rbind(c(8.4, 7.1, 6.6), c(9.2, 8.8, 9.7)); g <- c("Drug", "Placebo"); tm <- c("Baseline", "Week 4", "Week 12")
  b <- barplot(m, beside = TRUE, ylim = c(0, 60), names.arg = tm, col = c("grey35", "grey80"), ylab = "Score"); arrows(b, m, b, m + s, angle = 90, length = .06)
  pts <- list(); for (j in 1:3) for (i in 1:2) pts[[length(pts) + 1]] <- list(g = g[i], time = tm[j], m = m[i, j], err = s[i, j], at = list(m = px(b[i, j], m[i, j]), hi = px(b[i, j], m[i, j] + s[i, j])))
  list(y = marks(c(0, 60)), points = pts)
})

# 3. Box plots drawn from their five numbers, some below zero
fig("box", "tests/graph/box.png", function() {
  five <- cbind(c(-4.2, 1.5, 4.8, 8.1, 14.6), c(-1.1, 5.2, 9.4, 12.7, 19.3)); g <- c("Intervention", "Control")
  bxp(list(stats = five, n = c(40, 42), conf = five[3:4, ], out = numeric(), group = numeric(), names = g), ylim = c(-5, 20), ylab = "Change from baseline")
  list(y = marks(c(-5, 20)), points = lapply(1:2, function(i) list(g = g[i], five = five[, i], at = setNames(lapply(1:5, function(k) px(i, five[k, i])), c("min", "q1", "med", "q3", "max")))))
})

# 4. A log axis: means with a 95% CI
fig("log", "tests/graph/log.png", function() {
  m <- c(12, 85, 430); lo <- c(9.1, 66, 310); hi <- c(14.9, 104, 550); tm <- c("Day 0", "Day 14", "Day 28")
  plot(1:3, m, log = "y", ylim = c(1, 1000), xlim = c(.5, 3.5), xaxt = "n", pch = 19, xlab = "", ylab = "Titre"); axis(1, 1:3, tm); whisk(1:3, lo, hi)
  list(y = marks(c(1, 1000)), points = lapply(1:3, function(i) list(g = "Vaccine", time = tm[i], m = m[i], lo = lo[i], hi = hi[i], at = list(m = px(i, m[i]), hi = px(i, hi[i]), lo = px(i, lo[i])))))
})

# 5. Bars lying down: the value axis is at the bottom
fig("flat", "tests/graph/flat.png", function() {
  m <- c(23.4, 17.9); s <- c(2.1, 1.8); g <- c("Intervention", "Control"); b <- barplot(m, horiz = TRUE, xlim = c(0, 30), names.arg = g, xlab = "Minutes", col = "grey70"); arrows(m, b, m + s, b, angle = 90, length = .06)
  list(y = marks(c(0, 30), FALSE), points = lapply(1:2, function(i) list(g = g[i], m = m[i], err = s[i], at = list(m = px(m[i], b[i]), hi = px(m[i] + s[i], b[i])))))
})
# 6 to 9. Survival curves. Made-up patients, so survival::survfit knows every step and coxph the hazard ratio.
library(survival)
km <- function(n1, n0, hr, seed, months = 36, visits = 0, early = 0) {
  set.seed(seed); arm <- rep(1:0, c(n1, n0)); t <- rexp(n1 + n0, 0.045 * ifelse(arm == 1, hr, 1)); cens <- runif(n1 + n0, 9, months + 6)
  if (early) t <- ifelse(runif(n1 + n0) < early, rexp(n1 + n0, 2.5), t)       # many events in the first weeks
  if (visits) { t <- ceiling(t / visits) * visits; cens <- floor(cens / visits) * visits + .5 }      # events found only at visits: fewer, larger drops
  data.frame(arm, time = pmin(t, cens, months), event = as.integer(t <= pmin(cens, months)))
}
curves <- function(d, scale = 100, up = FALSE, col = c("#c0392b", "#1f5fa8"), lty = c(1, 1), lwd = 2, ticks = TRUE, every = 6, months = 36, title = "Overall survival (%)", names = c("Intervention", "Control"), legend = "bottomleft", bty = "l", table = FALSE, ci = "", credit = "") function() {
  if (table) par(mar = c(if (credit == "") 7.6 else 8.9, 9.4, 1, 1))
  sh <- function(s) scale * if (up) 1 - s else s
  plot(NA, xlim = c(0, months), ylim = c(0, scale), xlab = "Months", ylab = title, xaxt = "n", bty = bty); axis(1, seq(0, months, every)); arms <- list(NULL, NULL)
  if (ci != "") { abline(h = pretty(c(0, scale)), col = "#e3eef0"); for (g in 1:2) { x <- d[d$arm == 2 - g, ]; f <- survfit(Surv(time, event) ~ 1, x); at <- c(0, f$time); lo <- sh(c(1, f$lower)); hi <- sh(c(1, f$upper)); lo[is.na(lo)] <- sh(0); hi[is.na(hi)] <- sh(1)   # confidence limits, paler than the curve
    if (ci == "lines") for (v in list(lo, hi)) lines(at, v, type = "s", col = adjustcolor(col[g], .5), lty = 3, lwd = lwd) else { k <- length(at); sx <- c(at[1], rep(at[-1], each = 2)); st <- function(v) c(rep(v[-k], each = 2), v[k]); polygon(c(sx, rev(sx)), c(st(lo), rev(st(hi))), col = adjustcolor(col[g], .25), border = NA) } } }
  for (g in 1:2) { x <- d[d$arm == 2 - g, ]; f <- survfit(Surv(time, event) ~ 1, x); hit <- f$n.event > 0; at <- c(0, f$time[hit]); s <- c(1, f$surv[hit]); end <- max(x$time)
    lines(c(at, end), sh(c(s, s[length(s)])), type = "s", col = col[g], lty = lty[g], lwd = lwd)
    if (ticks) { w <- f$n.censor > 0 & f$time < end; points(f$time[w], sh(f$surv[w]), pch = 3, col = col[g], cex = .7) }
    grid <- seq(0, months, every); wide <- which.max(diff(c(at, end)))
    arms[[g]] <- list(g = names[g], n = nrow(x), t = at, s = s, end = end, risk = vapply(grid, function(v) sum(x$time >= v), 0), on = px((c(at, end)[wide] + c(at, end)[wide + 1]) / 2, sh(s[wide]))) }
  if (table) { mtext("Number at risk", 1, 3.6, at = 0, adj = .5, cex = .85, font = 2); for (g in 1:2) { mtext(arms[[g]]$risk, 1, 4.1 + g, at = seq(0, months, every), cex = .85); mtext(names[g], 1, 4.1 + g, at = -2.6 * months / 36, adj = 1, cex = .85) }
    if (credit != "") mtext(credit, 1, 7.6, at = months, adj = 1, cex = .75, col = "grey35") }
  legend(legend, names, col = col, lty = lty, lwd = lwd, bty = "n"); cx <- summary(coxph(Surv(time, event) ~ arm, d))$coefficients
  list(y = marks(c(0, scale)), x = marks(c(0, months), FALSE), every = every, min = min(d$time[d$event == 0]), max = max(d$time), cox = list(lnhr = cx[1], se = cx[3]), arms = arms)
}
fig("km", "tests/graph/km.png", curves(km(160, 155, .62, 11)))                                         # two colours, censoring ticks
fig("km_black", "tests/graph/km-black.png", curves(km(48, 45, .55, 5), scale = 1, col = c("black", "black"), lty = c(1, 2), ticks = FALSE, title = "Survival"))   # one colour: a solid and a dashed line
fig("km_up", "tests/graph/km-up.jpg", curves(km(300, 150, .75, 8), up = TRUE, title = "Relapse (%)", legend = "topleft", col = c("#e67e22", "#27ae60"), ticks = FALSE))   # events going up, and a JPEG
fig("km_ci", "tests/graph/km-ci.png", curves(km(150, 150, .45, 14, visits = 2), scale = 1, col = c("#90353b", "#1a476f"), lwd = 2.5, ticks = FALSE, ci = "lines", title = "Proportion without relapse"))   # pale dashed confidence limits beside each curve, and grid lines
fig("km_band", "tests/graph/km-band.png", curves(km(150, 150, .55, 17), col = c("#00a1d5", "#e64b35"), ci = "band"))   # shaded confidence bands that overlap
fig("km_steep", "tests/graph/km-steep.png", curves(km(700, 700, .8, 9, early = .4), scale = 1, ticks = FALSE, title = "Survival"), 1800, 1200, 220)   # a near-vertical start, in a large picture
# The page's own example: a published trial. Deaths in the colon cancer trial of Moertel et al. (N Engl J Med 1990;322:352-358),
# from the survival package (colon), fluorouracil plus levamisole against observation, followed here for up to 8 years.
moertel <- local({ d <- subset(colon, etype == 2 & rx != "Lev"); t <- d$time / 30.4375; data.frame(arm = as.integer(d$rx == "Lev+5FU"), time = pmin(t, 96), event = as.integer(d$status == 1 & t <= 96)) })
fig("km_example", "assets/km-example.png", curves(moertel, table = TRUE, months = 96, every = 12, names = c("5-FU + levamisole", "Observation"), credit = "Drawn from the data of Moertel et al., N Engl J Med 1990"), 760, 560, 95)
fig("km_small", "tests/graph/km-small.png", curves(km(90, 90, .8, 21), title = "Survival (%)", lwd = 1.4, col = c("#7b3fa0", "#111111"), bty = "o"), 460, 320, 62)   # a small picture with a frame, one line black like the axes
writeLines(json(out), "tests/graph/figures.json", useBytes = TRUE)
