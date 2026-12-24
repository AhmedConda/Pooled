# Writes the names of the studies beside their points and keeps them apart: each name takes the free place nearest to its
# point, and one that has to move further away gets a thin line to it. If there is no room for all, they overlap as little as possible.
#   names: "" for a point without a name. size: the size (cex) of the points. side: the place to try first, 1 below, 2 left, 3 above, 4 right.
names_apart <- function(x, y, names, cex = 0.8, size = 1, side = 2, line = "gray55") {
  use <- is.finite(x) & is.finite(y); size <- rep_len(size, length(x))[use]; names <- as.character(names)[use]
  px <- grconvertX(x[use], "user", "inches"); py <- grconvertY(y[use], "user", "inches"); r <- 0.0625 * size
  who <- which(!is.na(names) & nzchar(names)); if (!length(who)) return(invisible())
  X <- grconvertX(0:1, "npc", "inches"); Y <- grconvertY(0:1, "npc", "inches")   # the edges of the plot
  w <- strwidth(names, "inches", cex = cex) * 0.53 + 0.02; h <- strheight("Mg", "inches", cex = cex) * 0.6
  # The places to try: eight directions, and further and further away.
  try <- expand.grid(way = 1:8, far = c(0.03, 0.08, 0.14, 0.2, 0.28, 0.4, 0.56, 0.75, 1, 1.3))
  dx <- c(0, -1, 0, 1, -1, 1, -1, 1)[try$way]; dy <- c(-1, 0, 1, 0, 1, 1, -1, -1)[try$way]; long <- sqrt(dx^2 + dy^2)
  # What it costs when boxes lie over each other. x1, y1: the middles of the places to try. x2, y2: of everything in the way.
  over <- function(x1, y1, w1, x2, y2, w2, h2) {
    a <- pmax(outer(x1 + w1, x2 + w2, pmin) - outer(x1 - w1, x2 - w2, pmax), 0) * pmax(outer(y1 + h, y2 + h2, pmin) - outer(y1 - h, y2 - h2, pmax), 0)
    rowSums((a > 1e-6) * 4 + 100 * a / h^2)
  }
  # Five spots along the line from a point to the box of its name, as columns.
  along <- c(0.1, 0.3, 0.5, 0.7, 0.9)
  line_x <- function(i, cx) { e <- pmin(pmax(px[i], cx - w[i]), cx + w[i]); px[i] + outer(e - px[i], along) }
  line_y <- function(i, cy) { e <- pmin(pmax(py[i], cy - h), cy + h); py[i] + outer(e - py[i], along) }
  at <- lapply(who, function(i) {
    cx <- px[i] + dx / long * (r[i] + try$far) + dx * w[i]; cy <- py[i] + dy / long * (r[i] + try$far) + dy * h
    out <- pmax(0, X[1] - cx + w[i]) + pmax(0, cx + w[i] - X[2]) + pmax(0, Y[1] - cy + h) + pmax(0, cy + h - Y[2])
    cost <- 12 * try$far + ifelse(try$way == side, 0, ifelse(try$way > 4, 0.9, 0.6)) + 1e5 * (out > 1e-6) + 1e5 * out + over(cx, cy, w[i], px, py, r, r)
    list(x = cx, y = cy, lx = line_x(i, cx), ly = line_y(i, cy), cost = cost, now = which.min(cost))
  })
  X2 <- sapply(at, function(o) o$x[o$now]); Y2 <- sapply(at, function(o) o$y[o$now])
  LX <- sapply(at, function(o) o$lx[o$now, ]); LY <- sapply(at, function(o) o$ly[o$now, ]); W <- w[who]
  for (round in 1:30) {
    moved <- FALSE
    for (i in if (length(at) > 1) seq_along(at)) {
      o <- at[[i]]; lx <- c(LX[, -i]); ly <- c(LY[, -i])
      cost <- o$cost + over(o$x, o$y, W[i], X2[-i], Y2[-i], W[-i], h) +
        2 * rowSums(abs(outer(o$x, lx, "-")) < W[i] & abs(outer(o$y, ly, "-")) < h)   # lines of the others under this name
      for (s in seq_along(along)) cost <- cost + 2 * rowSums(sweep(abs(outer(o$lx[, s], X2[-i], "-")), 2, W[-i], "<") & abs(outer(o$ly[, s], Y2[-i], "-")) < h)
      best <- which.min(cost)
      if (cost[best] < cost[o$now] - 1e-9) { at[[i]]$now <- best; X2[i] <- o$x[best]; Y2[i] <- o$y[best]; LX[, i] <- o$lx[best, ]; LY[, i] <- o$ly[best, ]; moved <- TRUE }
    }
    if (!moved) break
  }
  ux <- function(v) grconvertX(v, "inches", "user"); uy <- function(v) grconvertY(v, "inches", "user")
  for (k in seq_along(at)) {
    i <- who[k]; cx <- at[[k]]$x[at[[k]]$now]; cy <- at[[k]]$y[at[[k]]$now]
    ex <- min(max(px[i], cx - w[i]), cx + w[i]); ey <- min(max(py[i], cy - h), cy + h); d <- sqrt((ex - px[i])^2 + (ey - py[i])^2)   # the end of the line at the name
    if (d > r[i] + 0.1) segments(ux(px[i] + (ex - px[i]) * r[i] / d), uy(py[i] + (ey - py[i]) * r[i] / d), ux(ex), uy(ey), col = line, lwd = 0.7)
    text(ux(cx), uy(cy), names[i], cex = cex)
  }
}
