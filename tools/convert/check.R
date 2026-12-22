# Checks the Convert page's reference values (tests/convert/*.json).
# reference.R gets its answers from R packages and from raw data built to have exact summaries.
# This file works the same answers out a second way, from the published formulas, so a mistake
# would have to be made twice, differently, to pass.
#
#   Rscript tools/convert/check.R            (run from the repository's folder)
suppressWarnings(suppressPackageStartupMessages(library(jsonlite)))
dir <- "tests/convert"
fails <- 0; n_ok <- 0
ok <- function(label, cond) { if (isTRUE(cond)) n_ok <<- n_ok + 1 else { fails <<- fails + 1; cat("FAIL ", label, "\n", sep = "") } }
near <- function(label, got, want, tol = 1e-9) {
  same <- length(got) == 1 && length(want) == 1 && is.finite(got) && is.finite(want) && abs(got - want) <= tol * max(1e-3, abs(want))
  if (!isTRUE(same)) label <- sprintf("%s: got %s, expected %s", label, format(got, digits = 12), format(want, digits = 12))
  ok(label, same)
}
cases <- function(f) { p <- file.path(dir, paste0(f, ".json")); if (!file.exists(p)) { ok(paste(p, "exists"), FALSE); return(list()) }; fromJSON(p, simplifyVector = FALSE)$cases }
has <- function(cs, kinds, f) { got <- unique(vapply(cs, function(x) x$kind, "")); for (k in kinds) ok(sprintf("%s.json has cases of '%s'", f, k), k %in% got) }

# ---- medians
M <- cases("median"); has(M, c("iqr", "range", "five"), "median")
z_iqr <- function(n) qnorm((0.75 * n - 0.125) / (n + 0.25)); z_rng <- function(n) qnorm((n - 0.375) / (n + 0.25))
for (x in M) {
  i <- x[["in"]]; o <- x$out; n <- i$n; id <- x$id
  if (x$kind == "iqr") {
    near(paste(id, "Luo mean"), o$mean$luo, (0.7 + 0.39 / n) * (i$q1 + i$q3) / 2 + (0.3 - 0.39 / n) * i$med)
    near(paste(id, "Wan mean"), o$mean$wan, (i$q1 + i$med + i$q3) / 3)
    # The printed tables are rounded and stepped, so they sit near the formula, not on it.
    near(paste(id, "Wan SD against its formula"), o$sd$wan, (i$q3 - i$q1) / (2 * z_iqr(n)), if (n > 201) 1e-9 else if (n < 20) 0.06 else 0.01)
    near(paste(id, "IQR/1.35"), o$sd$cochrane, (i$q3 - i$q1) / 1.35)
    near(paste(id, "skewness statistic"), o$skew$stat, abs(i$q1 + i$q3 - 2 * i$med) / (i$q3 - i$q1)); near(paste(id, "skewness cut-off"), o$skew$cut, 2.65 / sqrt(n) - 6 / n^2)
  }
  if (x$kind == "range") {
    w <- 4 / (4 + n^0.75); near(paste(id, "Luo mean"), o$mean$luo, w * (i$min + i$max) / 2 + (1 - w) * i$med)
    near(paste(id, "Wan mean is Hozo's mean"), o$mean$wan, o$mean$hozo)   # meta uses the same formula, small-sample term included
    near(paste(id, "Wan SD against its formula"), o$sd$wan, (i$max - i$min) / (2 * z_rng(n)), if (n > 50) 1e-9 else 0.01)
    near(paste(id, "Hozo SD formula"), o$sd$hozo, sqrt(((i$min - 2 * i$med + i$max)^2 / 4 + (i$max - i$min)^2) / 12))
    near(paste(id, "Hozo SD rule"), o$sd$hozo_rule, if (n <= 15) o$sd$hozo else (i$max - i$min) / (if (n <= 70) 4 else 6))
    near(paste(id, "Hozo mean"), o$mean$hozo, (i$min + 2 * i$med + i$max) / 4 + (i$min - 2 * i$med + i$max) / (4 * n))
    near(paste(id, "skewness cut-off"), o$skew$cut, 1 / log(n + 9) + 2.5 / (n + 1))
  }
  if (x$kind == "five") {
    w1 <- 2.2 / (2.2 + n^0.75); w2 <- 0.7 - 0.72 / n^0.55
    near(paste(id, "Luo mean"), o$mean$luo, w1 * (i$min + i$max) / 2 + w2 * (i$q1 + i$q3) / 2 + (1 - w1 - w2) * i$med)
    near(paste(id, "Wan mean"), o$mean$wan, (i$min + 2 * i$q1 + 2 * i$med + 2 * i$q3 + i$max) / 8)
    near(paste(id, "Shi SD"), o$sd$shi, (i$max - i$min) / ((2 + 0.14 * n^0.6) * z_rng(n)) + (i$q3 - i$q1) / ((2 + 2 / (0.07 * n^0.6)) * z_iqr(n)))
    mid <- c(i$min + i$q1, i$q1 + i$med, i$med + i$q3, i$q3 + i$max) / 2   # Bland's SD is the spread of the four segments' midpoints
    near(paste(id, "Bland mean"), o$mean$bland, mean(mid)); near(paste(id, "Bland SD"), o$sd$bland, sqrt(mean((mid - mean(mid))^2)))
    near(paste(id, "skewness cut-off"), o$skew$cut, 3 / sqrt(n) - 40 / n^3)
  }
  ok(paste(id, "skewed flag follows the statistic"), identical(o$skew$skewed, o$skew$stat > o$skew$cut))
  for (k in c("qe", "bc", "cai")) ok(paste(id, k, "has a result or a reason"), is.numeric(o$mean[[k]]) || is.character(o$error[[k]]))
}
sizes <- vapply(M, function(x) as.numeric(x[["in"]]$n), 0); ok("median.json covers both sides of the table limits (201/202 and 50/51)", all(c(50, 51, 201, 202) %in% sizes))
ok("median.json has skewed and unskewed cases", length(unique(vapply(M, function(x) isTRUE(x$out$skew$skewed), NA))) == 2)

# ---- spread: SE, CI, correlation, change scores
S <- cases("spread"); has(S, c("se", "ci_t", "ci_z", "r", "change", "change_ci", "change_se", "change_iqr", "change_range", "percent"), "spread")
sdc <- function(a, b, r) sqrt(a^2 + b^2 - 2 * r * a * b)
for (x in S) { i <- x[["in"]]; o <- x$out; id <- x$id; q <- function(n, level) qt(1 - (1 - level) / 2, n - 1)
  switch(x$kind,
    se = near(id, o$sd, i$se * sqrt(i$n)),
    ci_t = near(id, o$sd, sqrt(i$n) * (i$upper - i$lower) / (2 * q(i$n, i$level))),
    ci_z = near(id, o$sd, sqrt(i$n) * (i$upper - i$lower) / (2 * qnorm(1 - (1 - i$level) / 2))),
    r = near(id, o$r, (i$sd_base^2 + i$sd_final^2 - i$sd_change^2) / (2 * i$sd_base * i$sd_final)),
    change = { near(id, o$sd, sdc(i$sd_base, i$sd_final, i$r)); near(paste(id, "mean"), o$mean, i$mean_final - i$mean_base) },
    change_ci = near(id, o$sd, sdc(sqrt(i$n) * (i$base_upper - i$base_lower) / (2 * q(i$n, i$level)), sqrt(i$n) * (i$final_upper - i$final_lower) / (2 * q(i$n, i$level)), i$r)),
    change_se = near(id, o$sd, sdc(i$se_base * sqrt(i$n), i$se_final * sqrt(i$n), i$r)),
    change_iqr = , change_range = { near(id, o$sd, sdc(o$sd_base, o$sd_final, i$r)); near(paste(id, "mean"), o$mean, o$mean_final - o$mean_base) },
    percent = { near(id, o$mean, i$base * (1 + i$pct / 100)); near(paste(id, "lower"), o$lower, i$base * (1 + i$pct_lower / 100)); near(paste(id, "upper"), o$upper, i$base * (1 + i$pct_upper / 100)) },
    ok(paste("known kind", x$kind), FALSE)) }

# ---- between groups
B <- cases("between"); has(B, c("p_sd", "ci_sd_t", "ci_sd_z", "p_smd", "smd"), "between")
for (x in B) { i <- x[["in"]]; o <- x$out; id <- x$id; N <- i$n1 + i$n2; df <- N - 2; h <- sqrt(1 / i$n1 + 1 / i$n2)
  vd <- function(d) sqrt(N / (i$n1 * i$n2) + d^2 / (2 * N)); tp <- function() qt(1 - i$p / i$tails, df)
  switch(x$kind,
    p_sd = near(id, o$sd, abs(i$md) / tp() / h, 1e-7),
    ci_sd_t = near(id, o$sd, (i$upper - i$lower) / (2 * qt(1 - (1 - i$level) / 2, df)) / h),
    ci_sd_z = near(id, o$sd, (i$upper - i$lower) / (2 * qnorm(1 - (1 - i$level) / 2)) / h),
    p_smd = { d <- i$direction * tp() * h; near(id, o$d, d, 1e-7); near(paste(id, "SE"), o$se, vd(d), 1e-7) },
    smd = { sp <- sqrt(((i$n1 - 1) * i$sd1^2 + (i$n2 - 1) * i$sd2^2) / df); d <- (i$mean1 - i$mean2) / sp; J <- exp(lgamma(df / 2) - lgamma((df - 1) / 2)) / sqrt(df / 2)
      near(paste(id, "d"), o$d, d); near(paste(id, "SE of d"), o$se_d, vd(d))
      near(paste(id, "g, exact J"), o$g, J * d); near(paste(id, "g, approximate J"), o$g_approx, d * (1 - 3 / (4 * df - 1)))
      near(paste(id, "SE of g"), o$se_g, sqrt(1 / i$n1 + 1 / i$n2 + (J * d)^2 * (1 - (df - 2) / (df * J^2)))) },
    ok(paste("known kind", x$kind), FALSE)) }

# ---- groups, lists and percentages
G <- cases("groups"); has(G, c("combine", "combine_events", "list", "percent_events"), "groups")
join <- function(a, b) { N <- a$n + b$n; list(n = N, mean = (a$n * a$mean + b$n * b$mean) / N, sd = sqrt(((a$n - 1) * a$sd^2 + (b$n - 1) * b$sd^2 + a$n * b$n / N * (a$mean - b$mean)^2) / (N - 1))) }
for (x in G) { i <- x[["in"]]; o <- x$out; id <- x$id
  if (x$kind == "combine") { w <- Reduce(join, i$groups); near(paste(id, "n"), o$n, w$n); near(paste(id, "mean"), o$mean, w$mean); near(paste(id, "SD"), o$sd, w$sd) }
  if (x$kind == "combine") { m <- sum(vapply(i$groups, function(g) g$n * g$mean, 0)) / o$n
    near(paste(id, "within"), o$within, sum(vapply(i$groups, function(g) (g$n - 1) * g$sd^2, 0))); near(paste(id, "between"), 1 + o$between, 1 + sum(vapply(i$groups, function(g) g$n * (g$mean - m)^2, 0))) }
  if (grepl("StatsToDo", id)) ok("StatsToDo's combined n 45, mean 12.2222, SD 4.5028", o$n == 45 && sprintf("%.4f %.4f", o$mean, o$sd) == "12.2222 4.5028")
  if (x$kind == "combine_events") { near(paste(id, "events"), o$events, sum(vapply(i$groups, function(g) g$events, 0))); near(paste(id, "n"), o$n, sum(vapply(i$groups, function(g) g$n, 0))) }
  if (x$kind == "list") { v <- unlist(i$values); near(paste(id, "n"), o$n, length(v)); near(paste(id, "mean"), o$mean, sum(v) / length(v)); near(paste(id, "SD"), o$sd, sqrt((sum(v^2) - sum(v)^2 / length(v)) / (length(v) - 1))) }
  if (x$kind == "percent_events") { near(paste(id, "events"), o$events, floor(i$pct * i$n / 100 + 0.5)); ok(paste(id, "fits flag"), identical(o$fits, abs(100 * o$events / i$n - i$pct) <= 0.5 * 10^-i$decimals + 1e-9)) } }

# ---- ratios with a CI
R <- cases("ratio"); has(R, c("ratio_ci"), "ratio")
for (x in R) { i <- x[["in"]]; near(paste(x$id, "log"), x$out$te, log(i$est)); near(paste(x$id, "SE"), x$out$se, (log(i$upper) - log(i$lower)) / (2 * qnorm(1 - (1 - i$level) / 2))) }
ok("ratio.json covers HR, OR and RR", all(c("HR", "OR", "RR") %in% vapply(R, function(x) x[["in"]]$sm, "")))

# ---- absolute effects, Fisher's z, ratio of means, diagnostic tables
E <- cases("effects"); has(E, c("absolute", "fisher", "fisher_back", "rom", "diagnostic"), "effects")
for (x in E) { i <- x[["in"]]; o <- x$out; id <- x$id
  if (x$kind == "absolute") { a <- i$acr; rr <- if (i$sm == "OR") i$est / (1 - a + a * i$est) else i$est; or <- if (i$sm == "OR") i$est else i$est * (1 - a) / (1 - i$est * a); rd <- a * (rr - 1)
    near(paste(id, "RR"), o$rr, rr); near(paste(id, "OR"), o$or, or); near(paste(id, "RD"), 1 + o$rd, 1 + rd)
    if (i$est == 1) ok(paste(id, "has no NNT"), is.null(o$nnt) && is.null(o$side)) else { near(paste(id, "NNT"), o$nnt, 1 / abs(rd), 1e-8); ok(paste(id, "side"), o$side == (if (rd < 0) "benefit" else "harm")) } }
  if (x$kind == "fisher") { near(paste(id, "z"), o$z, 0.5 * log((1 + i$r) / (1 - i$r))); near(paste(id, "SE"), o$se, 1 / sqrt(i$n - 3)) }
  if (x$kind == "fisher_back") near(id, o$r, tanh(i$z))
  if (x$kind == "rom") { near(paste(id, "ln"), o$te, log(i$mean1 / i$mean2)); near(paste(id, "ratio"), o$rom, i$mean1 / i$mean2); near(paste(id, "SE"), o$se, sqrt(i$sd1^2 / (i$n1 * i$mean1^2) + i$sd2^2 / (i$n2 * i$mean2^2))) }
  if (x$kind == "diagnostic") { tp <- floor(i$sens * i$n_dis / 100 + 0.5); tn <- floor(i$spec * i$n_nondis / 100 + 0.5); fn <- i$n_dis - tp; fp <- i$n_nondis - tn
    ok(paste(id, "counts"), all(c(o$tp, o$fp, o$fn, o$tn) == c(tp, fp, fn, tn))); near(paste(id, "sens"), o$sens, 100 * tp / i$n_dis); near(paste(id, "spec"), o$spec, 100 * tn / i$n_nondis)
    ok(paste(id, "flag"), identical(o$fits, max(abs(100 * tp / i$n_dis - i$sens), abs(100 * tn / i$n_nondis - i$spec)) <= 0.5))
    same <- function(what, got, top, bottom) if (bottom == 0) ok(paste(id, what, "left out"), is.null(got)) else near(paste(id, what), got, top / bottom)
    same("LR+", o$lr_pos, tp * i$n_nondis, fp * i$n_dis); same("LR-", o$lr_neg, fn * i$n_nondis, tn * i$n_dis); same("PPV", o$ppv, tp, tp + fp); same("NPV", o$npv, tn, tn + fn) } }
ok("effects.json has tables that fit and ones that do not", length(unique(vapply(Filter(function(x) x$kind == "diagnostic", E), function(x) x$out$fits, NA))) == 2)

# ---- survival summaries (Tierney 2007 methods 1 to 9)
V <- cases("survival"); has(V, c("m1", "m2a", "m2b", "m2c", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "mp"), "survival")
for (x in V) { i <- x[["in"]]; o <- x$out; id <- x$id; z <- if (!is.null(i$p)) qnorm(1 - i$p / if (is.null(i$tails)) 2 else i$tails)
  v <- switch(x$kind, m1 = i$er * i$ec / (i$er + i$ec), m2a = i$v, m2b = i$oe / log(i$hr), m2c = i$v,
    m3 = (2 * qnorm(1 - (1 - i$level) / 2) / log(i$upper / i$lower))^2,
    m4 = , m7 = i$or * i$oc / (i$or + i$oc), m5 = , m8 = i$events / 4, m6 = , m9 = i$events * i$nr * i$nc / (i$nr + i$nc)^2, mp = (z / log(i$hr))^2)
  lhr <- switch(x$kind, m1 = (i$or - i$er) / v, m2a = i$oe / i$v, m2b = , m2c = , m3 = , m4 = , m5 = , m6 = , mp = log(i$hr), i$direction * z / sqrt(v))
  near(paste(id, "V"), o$v, v); near(paste(id, "ln(HR)"), o$lnhr, lhr); near(paste(id, "SE"), o$se, 1 / sqrt(v)); near(paste(id, "O-E"), o$oe, lhr * v); near(paste(id, "HR"), o$hr, exp(lhr)) }

# The same methods on a real trial's patients (survival::colon, two arms of about 300), where a Cox model gives the answer.
# They are approximations: with groups of the same size they should land within 2% of it.
if (requireNamespace("survival", quietly = TRUE)) { S <- survival::Surv
  d <- subset(survival::colon, etype == 2 & rx != "Lev"); d$g <- as.integer(d$rx == "Lev+5FU")
  cox <- summary(survival::coxph(S(time, status) ~ g, d))$coefficients; lr <- survival::survdiff(S(time, status) ~ g, d)
  o <- rev(lr$obs); e <- rev(lr$exp); n <- rev(as.numeric(lr$n)); z <- sign(o[1] - e[1]) * sqrt(lr$chisq); all <- sum(o)
  v <- c(m1 = e[1] * e[2] / sum(e), m4 = o[1] * o[2] / all, m5 = all / 4, m6 = all * n[1] * n[2] / sum(n)^2)
  for (k in names(v)) near(paste("colon trial: SE by", k), 1 / sqrt(v[[k]]), cox[3], 0.02)
  near("colon trial: ln(HR) by m1", (o[1] - e[1]) / v[["m1"]], cox[1], 0.02)
  for (k in c("m4", "m5", "m6")) near(paste("colon trial: ln(HR) from the p value, V as in", k), z / sqrt(v[[k]]), cox[1], 0.02) }

# ---- survival curves (Tierney 2007 methods 10 to 12)
U <- cases("curve"); has(U, c("follow", "atrisk"), "curve"); by_id <- function(id) Filter(function(x) x$id == id, U)[[1]]$out
# What the paper itself prints for its worked example.
o <- by_id("10: bladder cancer trial"); near("paper: HR by 10", o$hr, 0.88, 0.005); near("paper: V by 10", o$v, 128.81, 5e-5); near("paper: O-E by 10", o$oe, -16.35, 5e-4)
near("paper: at risk, months 15 to 18", unlist(o$risk1)[6], 350.41, 2e-5); near("paper: events, months 15 to 18", unlist(o$d0)[6], 33.19, 2e-4)
near("paper: V with no censoring", by_id("10: bladder cancer trial, nobody censored before 60 months")$v, 136.23, 5e-5)
o <- by_id("11 and 12: bladder cancer trial"); near("paper: HR by 11", o$m11$hr, 0.88, 0.005); near("paper: V by 11", o$m11$v, 119.80, 5e-5); near("paper: events in year 1", unlist(o$d0)[1], 120, 1e-9)
# Each interval again, solved from what defines it: everyone at risk at its start has the event, is censored or goes on.
for (x in U) { i <- lapply(x[["in"]], unlist); o <- x$out; k <- seq_len(length(i$t) - 1); d1 <- unlist(o$d1); d0 <- unlist(o$d0); n1 <- unlist(o$risk1); n0 <- unlist(o$risk0)
  for (g in 1:2) { s <- list(i$s1, i$s0)[[g]]; d <- list(d1, d0)[[g]]; n <- list(n1, n0)[[g]]
    for (j in k) if (s[j] > 0) near(paste(x$id, "fall in interval", j, "group", g), n[j] * s[j + 1], (n[j] - d[j]) * s[j], 1e-6 + 1e-9)
    if (x$kind == "atrisk") { r <- list(i$r1, i$r0)[[g]]; for (j in k) if (s[j] > 0) { cens <- r[j] - r[j + 1] - d[j]; near(paste(x$id, "half the censored leave the risk set", j, g), n[j], r[j] - cens / 2, 1e-6) } }
    else { free <- c(i$n1, i$n0)[g]; for (j in k) { lost <- if (i$t[j] < i$min) 0 else (i$t[j + 1] - i$t[j]) / (i$max - i$t[j]) / 2; near(paste(x$id, "at risk", j, g), n[j], free * (1 - lost), 1e-6); free <- free * (1 - lost) - d[j] } } }
  if (x$kind == "atrisk") { E <- (d1 + d0) * n1 / (n1 + n0); E[n1 + n0 == 0] <- 0; near(paste(x$id, "O-E"), o$m11$oe, sum(d1 - E)); near(paste(x$id, "same O-E"), o$m12$oe, o$m11$oe)
    near(paste(x$id, "V by 12"), 1 / o$m12$se^2, sum(ifelse(d1 * d0 > 0, 1 / (1 / d1 + 1 / d0), 0))) } }

# ---- patients rebuilt from curves: Cox again by the slope of Efron's likelihood, written out event time by event time
Q <- cases("patients"); has(Q, c("cox", "rebuild"), "patients")
for (x in Q) { i <- lapply(x[["in"]], unlist); o <- x$out
  if (x$kind == "cox") {
    t <- c(i$t1, i$t0); e <- c(i$e1, i$e0); g <- rep(1:0, c(length(i$t1), length(i$t0)))
    slope <- function(b) sum(vapply(unique(t[e == 1]), function(u) { r <- t >= u; d <- t == u & e == 1; m <- sum(d); w <- exp(b * g); f <- (seq_len(m) - 1) / m; sum(g[d]) - sum((sum((w * g)[r]) - f * sum((w * g)[d])) / (sum(w[r]) - f * sum(w[d]))) }, 0))
    b <- uniroot(slope, c(-5, 5), tol = 1e-12)$root; near(paste(x$id, "ln(HR)"), o$lnhr, b, 1e-7); near(paste(x$id, "SE"), o$se, 1 / sqrt((slope(b - 1e-4) - slope(b + 1e-4)) / 2e-4), 1e-5)
  } else for (k in 1:0) { s <- i[[paste0("s", k)]]; r <- i[[paste0("r", k)]]; ok(paste(x$id, "curve and numbers at risk only fall, group", k), !is.unsorted(rev(s)) && !is.unsorted(rev(r)) && s[1] == 1 && all(diff(i[[paste0("t", k)]]) > 0)) } }

# ---- Wan's printed tables at every sample size, and the t and normal quantiles
L <- cases("lookup"); has(L, c("wan_iqr", "wan_range", "t", "z"), "lookup")
for (x in L) { i <- x[["in"]]; o <- x$out; v <- unlist(o)
  if (x$kind == "wan_iqr") { n <- unlist(i$n); ok("Wan IQR covers every n from 2 to 205", identical(as.numeric(n), as.numeric(2:205)))
    # The table is for n = 4Q + 1, so compare there; between those it holds the next step's value.
    for (k in which(n %% 4 == 1 & n >= 9)) near(paste("Wan IQR SD at n", n[k]), v[k], (i$q3 - i$q1) / (2 * z_iqr(n[k])), 0.006) }
  if (x$kind == "wan_range") { n <- unlist(i$n); ok("Wan range covers every n from 2 to 55", identical(as.numeric(n), as.numeric(2:55)))
    for (k in seq_along(n)) near(paste("Wan range SD at n", n[k]), v[k], (i$max - i$min) / integrate(function(x) 1 - pnorm(x)^n[k] - (1 - pnorm(x))^n[k], -Inf, Inf, rel.tol = 1e-10)$value, if (n[k] > 50) 0.01 else 6e-4) }
  if (x$kind == "t") { tail <- unlist(i$tail); near(paste(x$id, "covers"), length(v), length(tail)); for (k in seq_along(v)) near(paste(x$id, "tail", tail[k]), pt(v[k], i$df, lower.tail = FALSE), tail[k], 1e-9) }
  if (x$kind == "z") { tail <- unlist(i$tail); near(paste(x$id, "covers"), length(v), length(tail)); for (k in seq_along(v)) near(paste("z, tail", tail[k]), pnorm(v[k], lower.tail = FALSE), tail[k], 1e-9) } }

cat(sprintf("%d checks passed, %d failed\n", n_ok, fails))
quit(status = if (fails) 1 else 0)
