# Draws the test figures for the graph reader (assets/graph.js), and writes down what they show.
# R works out where each true value lies in the picture, so the answers do not come from Pooled.
#   Rscript tools/graph/figures.R        (from the repo root)
# Writes tests/graph/*.png, tests/graph/figures.json and assets/graph-example.png. The data are made up.
out <- list(); W <- 900; H <- 600
px <- function(x, y) list(x = grconvertX(x, "user", "ndc") * W, y = (1 - grconvertY(y, "user", "ndc")) * H)
json <- function(x) {
  if (is.list(x)) { b <- vapply(x, json, ""); if (is.null(names(x))) paste0("[", paste(b, collapse = ","), "]") else paste0("{", paste0('"', names(x), '":', b, collapse = ","), "}") }
  else if (length(x) > 1) paste0("[", paste(vapply(x, json, ""), collapse = ","), "]")
  else if (is.character(x)) paste0('"', x, '"') else if (is.na(x)) "null" else format(x, digits = 10, scientific = FALSE)
}
fig <- function(name, file, draw, w = 900, h = 600, res = 110) {
  W <<- w; H <<- h; png(file, w, h, res = res, type = "cairo"); par(mar = c(4.2, 4.4, 1, 1), las = 1, family = "sans")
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
fig("example", "assets/graph-example.png", line, 760, 500, 95)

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
writeLines(json(out), "tests/graph/figures.json", useBytes = TRUE)
