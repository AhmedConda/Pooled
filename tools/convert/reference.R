# Writes the Convert page's reference values: the right answers its JavaScript is tested against.
#
#   Rscript tools/convert/reference.R        (run from the repository's folder)
#   Rscript tools/convert/check.R            (works them out a second way)
#
# Needs meta, estmeansd, survival, IPDfromKM and jsonlite. Where an answer comes from, best first:
#   1. an R package that does the conversion itself (meta, estmeansd);
#   2. raw data built to have exactly the given summaries, then summarised or tested by base R
#      (t.test, sd, cor), so the right answer is known without using a conversion formula;
#   3. the published formula, where no package has it (Hozo 2005, Bland 2015, Shi 2023, Tierney 2007).
# The files hold no dates, so running this again changes nothing unless an answer changes.
suppressWarnings(suppressPackageStartupMessages({ library(meta); library(jsonlite) }))
out_dir <- Sys.getenv("CONVERT_OUT", "tests/convert")
dir.create(out_dir, showWarnings = FALSE, recursive = TRUE)
SEED <- 1   # Box-Cox and Cai draw random numbers, so the page and this script must use the same seed

save_cases <- function(file, about, cases) {
  ids <- vapply(cases, function(x) x$id, ""); stopifnot(!anyDuplicated(ids))
  doc <- list(about = about, seed = SEED, cases = cases)
  con <- file(file.path(out_dir, paste0(file, ".json")), "wb"); on.exit(close(con))
  writeLines(toJSON(doc, auto_unbox = TRUE, digits = NA, pretty = TRUE, null = "null", na = "null"), con, sep = "\n", useBytes = TRUE)
  message(sprintf("%-9s %3d cases", file, length(cases)))
}
case <- function(id, kind, input, out, source) list(id = id, kind = kind, "in" = input, out = out, source = source)
# n numbers with exactly this mean and SD (a little skewed, so nothing relies on symmetry).
exact <- function(n, mean, sd) { x <- qgamma(ppoints(n), shape = 4); mean + sd * (x - base::mean(x)) / stats::sd(x) }
# Two measurements on the same n people with exactly these means, SDs and correlation.
exact_pair <- function(n, m1, s1, m2, s2, r) {
  a <- exact(n, 0, 1); b <- residuals(lm(cos(seq_len(n) * 1.7) ~ a)); b <- b / sd(b)
  list(base = m1 + s1 * a, final = m2 + s2 * (r * a + sqrt(1 - r^2) * b))
}

# ---------------------------------------------------------------- medians
by_meta <- function(i, mean, sd) {
  m <- suppressWarnings(do.call(metamean, c(list(n = i$n, median = i$med, q1 = i$q1, q3 = i$q3, min = i$min, max = i$max, method.mean = mean, method.sd = sd))))
  list(mean = unname(m$mean), sd = unname(m$sd))
}
by_estmeansd <- function(i, fun) {
  a <- list(min.val = i$min, q1.val = i$q1, med.val = i$med, q3.val = i$q3, max.val = i$max, n = i$n); a <- a[!vapply(a, is.null, NA)]
  if (fun != "qe.mean.sd" && min(unlist(a)) <= 0) return(list(error = "needs positive values"))
  set.seed(SEED)
  tryCatch({ r <- suppressMessages(suppressWarnings(do.call(getExportedValue("estmeansd", fun), a))); if (!is.finite(r$est.mean) || !is.finite(r$est.sd)) stop("no finite estimate"); list(mean = r$est.mean, sd = r$est.sd) },
    error = function(e) list(error = conditionMessage(e)))
}
skew <- function(i) {   # Shi 2023, sections 3.1 to 3.3
  t1 <- if (!is.null(i$min)) abs(i$min + i$max - 2 * i$med) / (i$max - i$min); t2 <- if (!is.null(i$q1)) abs(i$q1 + i$q3 - 2 * i$med) / (i$q3 - i$q1); n <- i$n
  r <- if (is.null(t1)) c(t2, 2.65 / sqrt(n) - 6 / n^2) else if (is.null(t2)) c(t1, 1 / log(n + 9) + 2.5 / (n + 1)) else c(max(2.65 * log(0.6 * n) / sqrt(n) * t1, t2), 3 / sqrt(n) - 40 / n^3)
  list(stat = r[1], cut = r[2], skewed = r[1] > r[2])
}
median_case <- function(id, kind, i) {
  luo <- by_meta(i, "Luo", if (kind == "five") "Shi" else "Wan"); wan <- by_meta(i, "Wan", "Wan")
  mean <- list(luo = luo$mean, wan = wan$mean); sd <- list(wan = wan$sd); error <- list()
  if (kind == "iqr") sd$cochrane <- (i$q3 - i$q1) / 1.35
  if (kind == "range") {
    mean$hozo <- (i$min + 2 * i$med + i$max) / 4 + (i$min - 2 * i$med + i$max) / (4 * i$n)
    sd$hozo <- sqrt(1 / 12 * ((i$min - 2 * i$med + i$max)^2 / 4 + (i$max - i$min)^2))
    sd$hozo_rule <- if (i$n <= 15) sd$hozo else if (i$n <= 70) (i$max - i$min) / 4 else (i$max - i$min) / 6
  }
  if (kind == "five") {
    sd$shi <- luo$sd
    mean$bland <- (i$min + 2 * i$q1 + 2 * i$med + 2 * i$q3 + i$max) / 8
    sd$bland <- sqrt((i$min^2 + 2 * i$q1^2 + 2 * i$med^2 + 2 * i$q3^2 + i$max^2) / 16 + (i$min * i$q1 + i$q1 * i$med + i$med * i$q3 + i$q3 * i$max) / 8 - (i$min + 2 * i$q1 + 2 * i$med + 2 * i$q3 + i$max)^2 / 64)
  }
  for (k in c("qe", "bc", "cai")) {
    r <- by_estmeansd(i, c(qe = "qe.mean.sd", bc = "bc.mean.sd", cai = "mln.mean.sd")[[k]])
    if (is.null(r$error)) { mean[[k]] <- r$mean; sd[[k]] <- r$sd } else error[[k]] <- r$error
  }
  o <- list(mean = mean, sd = sd, skew = skew(i)); if (length(error)) o$error <- error
  case(id, kind, i, o, "meta (Luo, Wan, Shi 2020); estmeansd (QE, BC, Cai); formulas for the rest")
}
q <- function(n, q1, med, q3) list(n = n, q1 = q1, med = med, q3 = q3)
r <- function(n, min, med, max) list(n = n, min = min, med = med, max = max)
f <- function(n, min, q1, med, q3, max) list(n = n, min = min, q1 = q1, med = med, q3 = q3, max = max)
IQR_IN <- list("plan example, very skewed" = q(21, 0.04, 0.1, 0.56), "median 4, IQR 2 to 6, n 30" = q(30, 2, 4, 6), "tiny n" = q(10, 12, 15, 19),
  "last n in Wan's table" = q(201, 55, 62, 70), "first n past Wan's table" = q(202, 55, 62, 70), "large n" = q(640, 1.2, 1.9, 2.5),
  "negative change" = q(56, -48, -35, -20), "crosses zero" = q(44, -3.5, 0.5, 4), "small decimals" = q(75, 0.0021, 0.0034, 0.0049), "right skew" = q(120, 3, 5, 14))
RANGE_IN <- list("Hozo formula limit" = r(15, 2, 6, 11), "first n past Hozo's formula" = r(16, 2, 6, 11), "last n in Wan's table" = r(50, 20, 34, 61),
  "first n past Wan's table" = r(51, 20, 34, 61), "last range/4" = r(70, 20, 41, 61), "first range/6" = r(71, 20, 41, 61), "large n" = r(500, 0.5, 4.1, 9.8), "crosses zero" = r(38, -12, -1, 9), "right skew" = r(90, 1, 3, 40))
FIVE_IN <- list("symmetric" = f(41, 2, 7, 10, 13, 18), "small n" = f(13, 4, 6, 7.5, 10, 13), "last n in Wan's range table" = f(50, 18, 33, 41, 52, 70), "first n past it" = f(51, 18, 33, 41, 52, 70),
  "past both tables" = f(202, 18, 33, 41, 52, 70), "right skew" = f(97, 0.2, 1.1, 2, 4.8, 21), "crosses zero" = f(60, -9, -2, 0.5, 3, 8))
save_cases("median", "Median with IQR, range or both, to mean and SD", c(
  Map(function(id, i) median_case(paste0("iqr: ", id), "iqr", i), names(IQR_IN), IQR_IN),
  Map(function(id, i) median_case(paste0("range: ", id), "range", i), names(RANGE_IN), RANGE_IN),
  Map(function(id, i) median_case(paste0("five: ", id), "five", i), names(FIVE_IN), FIVE_IN)) |> unname())

# ---------------------------------------------------------------- spread
RAW <- "raw data with exact summaries, then base R"
S <- list(); add <- function(...) S[[length(S) + 1]] <<- case(...)
for (a in list(c(8, 5.2, 1.1), c(30, -12.4, 6.35), c(250, 0.034, 0.0121))) {
  x <- exact(a[1], a[2], a[3]); n <- a[1]
  add(sprintf("SE of a mean, n %d", n), "se", list(se = sd(x) / sqrt(n), n = n), list(sd = sd(x)), RAW)
  for (lv in c(0.90, 0.95, 0.99)) {
    ci <- t.test(x, conf.level = lv)$conf.int; h <- qnorm(1 - (1 - lv) / 2) * sd(x) / sqrt(n)
    add(sprintf("%g%% CI by t, n %d", 100 * lv, n), "ci_t", list(lower = ci[1], upper = ci[2], level = lv, n = n), list(sd = sd(x)), RAW)
    add(sprintf("%g%% CI by z, n %d", 100 * lv, n), "ci_z", list(lower = mean(x) - h, upper = mean(x) + h, level = lv, n = n), list(sd = sd(x)), RAW)
  }
}
for (rr in c(-0.3, 0, 0.2, 0.5, 0.8, 0.95)) {
  p <- exact_pair(24, 62, 9.5, 48, 11.2, rr); d <- p$final - p$base; sb <- sd(p$base); sf <- sd(p$final)
  add(sprintf("change score, r %g", rr), "change", list(mean_base = mean(p$base), sd_base = sb, mean_final = mean(p$final), sd_final = sf, r = rr), list(mean = mean(d), sd = sd(d)), RAW)
  add(sprintf("correlation back from the SDs, r %g", rr), "r", list(sd_base = sb, sd_final = sf, sd_change = sd(d)), list(r = cor(p$base, p$final)), RAW)
  cb <- t.test(p$base)$conf.int; cf <- t.test(p$final)$conf.int
  add(sprintf("change from two CIs, r %g", rr), "change_ci", list(n = 24, level = 0.95, base_lower = cb[1], base_upper = cb[2], final_lower = cf[1], final_upper = cf[2], r = rr), list(sd = sd(d)), RAW)
  add(sprintf("change from two SEs, r %g", rr), "change_se", list(n = 24, se_base = sb / sqrt(24), se_final = sf / sqrt(24), r = rr), list(sd = sd(d)), RAW)
}
two_medians <- function(id, kind, b, fin, rr) {
  B <- by_meta(b, "Luo", "Wan"); F <- by_meta(fin, "Luo", "Wan"); p <- exact_pair(b$n, B$mean, B$sd, F$mean, F$sd, rr); d <- p$final - p$base
  add(id, kind, list(base = b, final = fin, r = rr), list(mean_base = B$mean, sd_base = B$sd, mean_final = F$mean, sd_final = F$sd, mean = mean(d), sd = sd(d)), "meta for each time point, then raw data")
}
two_medians("change from median and IQR, r 0.5", "change_iqr", q(32, 40, 52, 66), q(32, 18, 25, 38), 0.5)
two_medians("change from median and IQR, r 0.2", "change_iqr", q(32, 40, 52, 66), q(32, 18, 25, 38), 0.2)
two_medians("change from median and range, r 0.5", "change_range", r(28, 10, 52, 95), r(28, 4, 25, 70), 0.5)
# Percent change is arithmetic; the CI is scaled from the baseline mean (approximate by design).
for (a in list(c(50, -20, -30, -10), c(7.4, 12.5, 4, 21))) add(sprintf("percent change %g%%", a[2]), "percent", list(base = a[1], pct = a[2], pct_lower = a[3], pct_upper = a[4]),
  list(mean = a[1] + a[1] * a[2] / 100, lower = a[1] + a[1] * a[3] / 100, upper = a[1] + a[1] * a[4] / 100), "arithmetic")
save_cases("spread", "SE, CI, correlation and change scores to SD", S)

# ---------------------------------------------------------------- between groups
S <- list()
for (a in list(c(20, 20, 6.1, 4.9, 2), c(15, 34, 41, 47.5, 9.3), c(120, 95, 0.52, 0.47, 0.11))) {
  n1 <- a[1]; n2 <- a[2]; x <- exact(n1, a[3], a[5]); y <- exact(n2, a[4], a[5]); tag <- sprintf("n %d and %d", n1, n2)   # equal SDs, as the method assumes
  tt <- t.test(x, y, var.equal = TRUE); md <- mean(x) - mean(y)
  add(paste("p value to SD,", tag), "p_sd", list(md = md, p = tt$p.value, tails = 2, n1 = n1, n2 = n2), list(sd = sd(x)), RAW)
  for (lv in c(0.95, 0.99)) {
    ci <- t.test(x, y, var.equal = TRUE, conf.level = lv)$conf.int; h <- qnorm(1 - (1 - lv) / 2) * sd(x) * sqrt(1 / n1 + 1 / n2)
    add(sprintf("%g%% CI of a difference by t, %s", 100 * lv, tag), "ci_sd_t", list(lower = ci[1], upper = ci[2], level = lv, n1 = n1, n2 = n2), list(sd = sd(x)), RAW)
    add(sprintf("%g%% CI of a difference by z, %s", 100 * lv, tag), "ci_sd_z", list(lower = md - h, upper = md + h, level = lv, n1 = n1, n2 = n2), list(sd = sd(x)), RAW)
  }
  coh <- metacont(n1, mean(x), sd(x), n2, mean(y), sd(y), sm = "SMD", method.smd = "Cohen", exact.smd = FALSE)
  one <- t.test(x, y, var.equal = TRUE, alternative = if (md > 0) "greater" else "less")$p.value
  for (tl in 1:2) add(sprintf("%s p value to SMD, %s", c("one-tailed", "two-tailed")[tl], tag), "p_smd", list(p = if (tl == 1) one else tt$p.value, tails = tl, direction = sign(md), n1 = n1, n2 = n2), list(d = coh$TE, se = coh$seTE), "raw data, t.test and meta")
}
for (a in list(c(12, 5.2, 1.1, 10, 4.1, 1.4), c(56, -35, 26.87, 55, -1, 49.5177), c(400, 12.1, 3.3, 380, 12.4, 3.1))) {
  g <- function(...) metacont(a[1], a[2], a[3], a[4], a[5], a[6], sm = "SMD", ...)
  d <- g(method.smd = "Cohen", exact.smd = FALSE); h <- g(method.smd = "Hedges", exact.smd = TRUE); ha <- g(method.smd = "Hedges", exact.smd = FALSE)
  add(sprintf("means and SDs to SMD, n %d and %d", a[1], a[4]), "smd", list(n1 = a[1], mean1 = a[2], sd1 = a[3], n2 = a[4], mean2 = a[5], sd2 = a[6]),
    list(d = d$TE, se_d = d$seTE, g = h$TE, se_g = h$seTE, g_approx = ha$TE), "meta (g uses its default, the exact correction)")
}
save_cases("between", "Differences between groups to SDs and standardised mean differences", S)

# ---------------------------------------------------------------- groups
S <- list()
combine <- function(id, gs) {   # the sums of squares, shown on the page as steps, come from an analysis of variance
  x <- unlist(lapply(gs, function(g) exact(g$n, g$mean, g$sd))); ss <- anova(lm(x ~ factor(rep(seq_along(gs), vapply(gs, `[[`, 0, "n")))))[["Sum Sq"]]
  add(id, "combine", list(groups = gs), list(n = length(x), mean = mean(x), sd = sd(x), between = ss[1], within = ss[2]), RAW)
}
g <- function(n, mean, sd) list(n = n, mean = mean, sd = sd)
combine("two subgroups", list(g(18, 5.1, 1.2), g(25, 6.4, 1.9)))
combine("three subgroups", list(g(18, 5.1, 1.2), g(25, 6.4, 1.9), g(9, 2.2, 0.8)))
combine("same mean", list(g(40, -3, 2), g(40, -3, 2)))
combine("five subgroups", list(g(6, 10, 1), g(11, 12, 2), g(30, 9, 3), g(8, 14, 1.5), g(21, 11, 2.2)))
combine("StatsToDo's worked example", list(g(10, 11.8, 2.4), g(20, 15.3, 3.2), g(15, 8.4, 4.1)))   # it gives n 45, mean 12.2222, SD 4.5028
for (a in list(list(c(7, 12), c(56, 60)), list(c(0, 3, 9), c(20, 25, 31)))) { x <- unlist(Map(function(k, n) rep(1:0, c(k, n - k)), a[[1]], a[[2]]))
  add(sprintf("events of %d subgroups", length(a[[1]])), "combine_events", list(groups = Map(function(k, n) list(events = k, n = n), a[[1]], a[[2]])), list(events = sum(x), n = length(x)), RAW) }
for (v in list(c(3, 5, 4, 8, 6), c(-1.5, 0, 2.25, 0.4), c(120.5, 118, 131, 127.2, 140, 99.9, 125))) add(sprintf("list of %d values from %g", length(v), v[1]), "list", list(values = v), list(n = length(v), mean = mean(v), sd = sd(v)), "base R")
# "fits": does the whole number of events give back the percentage as printed, to its own decimals?
for (a in list(c(30, 40, 0), c(33, 40, 0), c(31, 40, 0), c(12.5, 56, 1), c(36.4, 55, 1), c(36.8, 55, 1), c(0, 29, 0), c(100, 27, 0))) {
  k <- which.min(abs(100 * (0:a[2]) / a[2] - a[1])) - 1
  add(sprintf("%s%% of %d", format(a[1]), a[2]), "percent_events", list(pct = a[1], decimals = a[3], n = a[2]), list(events = k, fits = abs(100 * k / a[2] - a[1]) <= 0.5 * 10^-a[3] + 1e-9), "search over every possible count")
}
save_cases("groups", "Combining subgroups, lists of values, and percentages to events", S)

# ---------------------------------------------------------------- ratios
S <- list()
for (a in list(list("HR", 0.72, 0.55, 0.94, 0.95), list("HR", 0.52, 0.30, 0.92, 0.95), list("OR", 2.41, 1.02, 5.69, 0.95), list("RR", 0.9, 0.81, 1, 0.90), list("RR", 1.35, 0.88, 2.07, 0.99))) {
  m <- metagen(TE = log(a[[2]]), lower = log(a[[3]]), upper = log(a[[4]]), level.ci = a[[5]], level = a[[5]], sm = a[[1]])
  add(sprintf("%s %g (%g%% CI %g to %g)", a[[1]], a[[2]], 100 * a[[5]], a[[3]], a[[4]]), "ratio_ci", list(sm = a[[1]], est = a[[2]], lower = a[[3]], upper = a[[4]], level = a[[5]]), list(te = m$TE, se = m$seTE), "meta (metagen)")
}
save_cases("ratio", "HR, OR or RR with a CI to the log effect and its SE", S)

# ---------------------------------------------------------------- effects
# Absolute effects from an OR or RR, Fisher's z, the ratio of means, and a diagnostic 2x2 table.
S <- list()
absolute <- function(sm, est, acr, risk) {   # risk: the treated group's, found without the conversion formula
  rd <- risk - acr; add(sprintf("%s %g at a control risk of %g%%", sm, est, 100 * acr), "absolute", list(sm = sm, est = est, acr = acr),
    list(or = exp(qlogis(risk) - qlogis(acr)), rr = risk / acr, rd = rd, nnt = if (est == 1) NULL else 1 / abs(rd), side = if (est < 1) "benefit" else if (est > 1) "harm" else NULL), "log-odds in base R")
}
for (o in c(0.4, 0.72, 1, 2.5)) for (a in c(0.02, 0.2, 0.65)) absolute("OR", o, a, if (o == 1) a else plogis(qlogis(a) + log(o)))
for (a in c(0.02, 0.2, 0.55)) for (rr in c(0.6, 1.4)) absolute("RR", rr, a, a * rr)
for (a in list(c(12, 80, 24, 80), c(45, 120, 30, 118))) { m <- metabin(a[1], a[2], a[3], a[4], sm = "OR"); f2 <- function(sm) metabin(a[1], a[2], a[3], a[4], sm = sm)$TE   # a real 2x2 table, by meta
  add(sprintf("table %d/%d and %d/%d", a[1], a[2], a[3], a[4]), "absolute", list(sm = "OR", est = exp(m$TE), acr = a[3] / a[4]), list(or = exp(m$TE), rr = exp(f2("RR")), rd = f2("RD"), nnt = 1 / abs(f2("RD")), side = if (f2("RD") < 0) "benefit" else "harm"), "meta (metabin)") }
for (a in list(c(0.5, 30), c(-0.82, 12), c(0, 50), c(0.03, 4), c(0.995, 210))) { m <- metacor(a[1], a[2], sm = "ZCOR")
  add(sprintf("r %g, n %d, to Fisher's z", a[1], a[2]), "fisher", list(r = a[1], n = a[2]), list(z = m$TE, se = m$seTE), "meta (metacor)")
  add(sprintf("Fisher's z of r %g, back", a[1]), "fisher_back", list(z = m$TE), list(r = a[1]), "meta (metacor)") }
for (a in list(c(12, 5.2, 1.1, 10, 4.1, 1.4), c(56, 35, 26.87, 55, 61, 49.5177), c(400, 0.0121, 0.0033, 380, 0.0124, 0.0031), c(20, 8, 0, 25, 10, 3))) {
  m <- suppressWarnings(metacont(a[1], a[2], a[3], a[4], a[5], a[6], sm = "ROM")); if (is.na(m$seTE)) next
  add(sprintf("ratio of means, %g and %g", a[2], a[5]), "rom", list(n1 = a[1], mean1 = a[2], sd1 = a[3], n2 = a[4], mean2 = a[5], sd2 = a[6]), list(te = m$TE, se = m$seTE, rom = exp(m$TE)), "meta (metacont)") }
for (a in list(c(85, 90, 100, 200), c(87, 78.3, 23, 60), c(85, 90, 23, 41), c(100, 100, 12, 30), c(91.7, 0, 36, 5), c(0, 95, 9, 40))) {
  near <- function(pct, n) which.min(abs(100 * (0:n) / n - pct)) - 1; tp <- near(a[1], a[3]); tn <- near(a[2], a[4])
  sick <- rep(c(TRUE, FALSE), c(a[3], a[4])); test <- c(rep(c(TRUE, FALSE), c(tp, a[3] - tp)), rep(c(FALSE, TRUE), c(tn, a[4] - tn)))   # one row per person
  part <- function(x) if (length(x) && is.finite(mean(x))) mean(x) else NULL; se <- mean(test[sick]); fpr <- mean(test[!sick])
  add(sprintf("sensitivity %g%% of %d, specificity %g%% of %d", a[1], a[3], a[2], a[4]), "diagnostic", list(sens = a[1], spec = a[2], n_dis = a[3], n_nondis = a[4]),
    list(tp = sum(test & sick), fp = sum(test & !sick), fn = sum(!test & sick), tn = sum(!test & !sick), sens = 100 * se, spec = 100 * (1 - fpr), fits = abs(100 * se - a[1]) <= 0.5 && abs(100 * (1 - fpr) - a[2]) <= 0.5,
      lr_pos = if (fpr > 0) se / fpr else NULL, lr_neg = if (fpr < 1) (1 - se) / (1 - fpr) else NULL, ppv = part(sick[test]), npv = part(!sick[!test])), "one row per person, counted in base R") }
save_cases("effects", "Absolute effects, Fisher's z, ratio of means and diagnostic 2x2 tables", S)

# ---------------------------------------------------------------- survival summaries
# Tierney 2007, methods 1 to 9. The curve methods (10 to 12) are further down.
S <- list(); TI <- "Tierney 2007 (formula)"
surv <- function(id, kind, i, v, lnhr, source = TI) add(id, kind, i, list(hr = exp(lnhr), lnhr = lnhr, se = sqrt(1 / v), oe = lnhr * v, v = v), source)
half_z <- function(p) sqrt(qchisq(1 - p, 1))   # the z of a two-sided p value
for (a in list(c(34, 41.2, 48, 40.8), c(110, 98.5, 87, 98.5))) surv(sprintf("1: observed %g/%g, expected %g/%g", a[1], a[3], a[2], a[4]), "m1", list(or = a[1], er = a[2], oc = a[3], ec = a[4]), 1 / (1 / a[2] + 1 / a[4]), (a[1] - a[2]) * (1 / a[2] + 1 / a[4]))
surv("2a: O-E and V", "m2a", list(oe = -7.2, v = 20.4), 20.4, -7.2 / 20.4)
surv("2b: HR and O-E", "m2b", list(hr = 0.7, oe = -7.2), -7.2 / log(0.7), log(0.7))
surv("2c: HR and V", "m2c", list(hr = 0.7, v = 20.4), 20.4, log(0.7))
for (a in list(c(0.72, 0.55, 0.94, 0.95), c(1.3, 0.97, 1.74, 0.90))) { m <- metagen(TE = log(a[1]), lower = log(a[2]), upper = log(a[3]), level.ci = a[4], level = a[4], sm = "HR")
  surv(sprintf("3: HR %g and its %g%% CI", a[1], 100 * a[4]), "m3", list(hr = a[1], lower = a[2], upper = a[3], level = a[4]), 1 / m$seTE^2, m$TE, "meta (metagen)") }
for (e in list(c(0.7, 34, 48), c(1.25, 61, 50))) surv(sprintf("4: HR %g, events %d and %d", e[1], e[2], e[3]), "m4", list(hr = e[1], or = e[2], oc = e[3]), 1 / (1 / e[2] + 1 / e[3]), log(e[1]))
surv("5: HR 0.7, 82 events, 1:1", "m5", list(hr = 0.7, events = 82), 82 / 4, log(0.7))
for (a in list(c(0.7, 82, 200, 100), c(0.7, 82, 150, 150))) { R <- a[3] / a[4]; surv(sprintf("6: HR %g, %d events, n %d and %d", a[1], a[2], a[3], a[4]), "m6", list(hr = a[1], events = a[2], nr = a[3], nc = a[4]), a[2] * R / (1 + R)^2, log(a[1])) }
for (p in c(0.03, 0.0004)) for (dr in c(-1, 1)) {
  tag <- sprintf("p %g, %s", p, if (dr < 0) "favours research" else "favours control")
  v <- 1 / (1 / 34 + 1 / 48); surv(paste("7:", tag, "events 34 and 48"), "m7", list(p = p, direction = dr, or = 34, oc = 48), v, dr * half_z(p) / sqrt(v))
  v <- 82 / 4; surv(paste("8:", tag, "82 events, 1:1"), "m8", list(p = p, direction = dr, events = 82), v, dr * half_z(p) / sqrt(v))
  v <- 82 * 2 / 9; surv(paste("9:", tag, "82 events, n 200 and 100"), "m9", list(p = p, direction = dr, events = 82, nr = 200, nc = 100), v, dr * half_z(p) / sqrt(v))
}
# Not one of Tierney's: an HR with a p value and nothing else. meta works the SE out itself.
for (a in list(c(0.7, 0.03, 2), c(1.4, 0.2, 2), c(0.7, 0.015, 1))) { m <- metagen(TE = log(a[1]), pval = a[2] * if (a[3] == 1) 2 else 1, sm = "HR")
  surv(sprintf("HR %g and p %g, %s", a[1], a[2], if (a[3] == 1) "one-tailed" else "two-tailed"), "mp", list(hr = a[1], p = a[2], tails = a[3]), 1 / m$seTE^2, m$TE, "meta (metagen)") }
save_cases("survival", "Tierney 2007 methods 1 to 9, and an HR with its p value: hazard ratio, ln(HR), SE, O-E and V", S)

# ---------------------------------------------------------------- survival curves
# Tierney 2007, methods 10 to 12: survival read off a Kaplan-Meier curve at set times (s1 research, s0 control, in %).
# 10 has the shortest and longest follow-up (Parmar 1998). 11 and 12 have the numbers at risk (Williamson 2002);
# they share O - E, and differ in V: from the numbers at risk, or from the events alone.
S <- list(); CU <- "Tierney 2007, appendix 1 (formula)"
pooled <- function(oe, v) list(hr = exp(sum(oe) / sum(v)), lnhr = sum(oe) / sum(v), se = sqrt(1 / sum(v)), oe = sum(oe), v = sum(v))
follow <- function(id, t, s1, s0, n1, n0, min, max, source = CU) {
  arm <- function(s, n) { free <- n; o <- NULL
    for (i in seq_len(length(t) - 1)) { cens <- if (t[i] >= min) free * (t[i + 1] - t[i]) / (2 * (max - t[i])) else 0
      risk <- free - cens; d <- if (s[i] > 0) risk * (s[i] - s[i + 1]) / s[i] else 0; o <- rbind(o, data.frame(risk, d, cens)); free <- free - cens - d }
    o }
  a <- arm(s1, n1); b <- arm(s0, n0); on <- a$d > 0 & b$d > 0   # an interval needs events in both groups
  v <- (1 / (1 / a$d - 1 / a$risk + 1 / b$d - 1 / b$risk))[on]; l <- log((a$d / a$risk) / (b$d / b$risk))[on]
  add(id, "follow", list(t = t, s1 = s1, s0 = s0, n1 = n1, n0 = n0, min = min, max = max), c(pooled(l * v, v), list(d1 = I(a$d), d0 = I(b$d), risk1 = I(a$risk), risk0 = I(b$risk))), source)
}
atrisk <- function(id, t, s1, s0, r1, r0, source = CU) {
  i <- seq_len(length(t) - 1); j <- i + 1
  arm <- function(s, r) { sum <- s[i] + s[j]; k <- ifelse(sum > 0, (r[i] + r[j]) / sum, 0); data.frame(n = k * s[i], d = k * (s[i] - s[j])) }
  a <- arm(s1, r1); b <- arm(s0, r0); D <- a$d + b$d; N <- a$n + b$n; oe <- a$d - ifelse(N > 0, D * a$n / N, 0)
  add(id, "atrisk", list(t = t, s1 = s1, s0 = s0, r1 = r1, r0 = r0), list(m11 = pooled(oe, ifelse(N > 0, D * a$n * b$n / N^2, 0)), m12 = pooled(oe, ifelse(D > 0, a$d * b$d / D, 0)), d1 = I(a$d), d0 = I(b$d), risk1 = I(a$n), risk0 = I(b$n)), source)
}
# The bladder cancer trial the paper works through: it prints HR 0.88 and V 128.81 for 10, and HR 0.88 and V 119.80 for 11.
bt <- c(0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 42, 48, 54, 60); yr <- bt %in% seq(0, 60, 12)
b1 <- c(100, 97, 92, 86, 78, 73, 68, 65, 62, 60, 58, 56, 54, 52, 51, 49, 49); b0 <- c(100, 97, 92, 84, 75, 70, 63, 60, 58, 56, 54, 52, 51, 49, 46, 44, 43)
follow("10: bladder cancer trial", bt, b1, b0, 491, 485, 14, 82)
follow("10: bladder cancer trial, nobody censored before 60 months", bt, b1, b0, 491, 485, 60, 82)
atrisk("11 and 12: bladder cancer trial", bt[yr], b1[yr], b0[yr], c(491, 372, 283, 200, 139, 93), c(485, 355, 257, 187, 132, 80))
follow("10: small trial, one interval with no events in a group, the curve ends at 0", c(0, 4, 8, 12, 20), c(100, 90, 90, 60, 25), c(100, 70, 55, 30, 0), 20, 22, 4, 21)
atrisk("11 and 12: small trial, one group runs out", c(0, 4, 8, 12, 20), c(100, 90, 90, 60, 25), c(100, 70, 55, 0, 0), c(20, 17, 14, 7, 1), c(22, 15, 10, 0, 0))
save_cases("curve", "Tierney 2007 methods 10 to 12: a hazard ratio from readings of a Kaplan-Meier curve", S)

# ---------------------------------------------------------------- patients rebuilt from curves
# cox: a hazard ratio, its SE and the medians from a list of patients, by survival::coxph and survfit.
# rebuild: the curves and numbers at risk of real or made-up patients, as someone would read them off a figure.
# "real" is the Cox model on the patients themselves, so the right answer is known. "package" is what
# IPDfromKM rebuilds from the same readings: another program's answer, not an exact target.
suppressWarnings(suppressPackageStartupMessages({ library(survival); library(IPDfromKM) }))
S <- list(); real <- function(d) { d <- d[complete.cases(d), ]; rownames(d) <- NULL; d }
cox <- function(d) { m <- coxph(Surv(time, event) ~ arm, d); list(lnhr = unname(coef(m)), se = sqrt(m$var[1, 1])) }
med <- function(d, g) { v <- unname(summary(survfit(Surv(time, event) ~ 1, d[d$arm == g, ]))$table["median"]); if (is.na(v)) NULL else v }
ds <- list(
  veteran = real(with(veteran, data.frame(time, event = status, arm = as.integer(trt == 2)))),
  colon = real(with(subset(colon, etype == 2 & rx != "Lev"), data.frame(time = time / 30.4375, event = status, arm = as.integer(rx == "Lev+5FU")))),
  lung = real(with(lung, data.frame(time = time / 30.4375, event = status - 1, arm = as.integer(sex == 2)))),
  ovarian = real(with(ovarian, data.frame(time = fustat * 0 + futime / 30.4375, event = fustat, arm = as.integer(rx == 2)))))
made <- function(n1, n0, hr, seed, rate = .045, months = 36) { set.seed(seed); arm <- rep(1:0, c(n1, n0)); t <- rexp(n1 + n0, rate * ifelse(arm == 1, hr, 1)); cens <- runif(n1 + n0, 9, months + 6); data.frame(time = pmin(t, cens, months), event = as.integer(t <= pmin(cens, months)), arm) }
ds$big <- made(600, 600, .8, 31); ds$rare <- made(400, 400, .7, 32, rate = .004); ds$visits <- transform(made(150, 150, .5, 33), time = ceiling(time / 3) * 3)
for (k in names(ds)) { d <- ds[[k]]; x <- function(g, v) I(d[d$arm == g, v]); add(paste("cox:", k), "cox", list(t1 = x(1, "time"), e1 = x(1, "event"), t0 = x(0, "time"), e0 = x(0, "event")), c(cox(d), list(median1 = med(d, 1), median0 = med(d, 0))), "survival::coxph and survfit") }
read_off <- function(id, d, at, total = FALSE, digits = 3) {
  arm <- function(g) { x <- d[d$arm == g, ]; f <- survfit(Surv(time, event) ~ 1, x); hit <- f$n.event > 0; list(t = c(0, round(f$time[hit], 4)), s = c(1, round(f$surv[hit], digits)), end = round(max(x$time), 4), r = vapply(at, function(v) sum(x$time >= v), 0), e = sum(x$event)) }
  a <- arm(1); b <- arm(0); pack <- function(x, g) { p <- suppressWarnings(preprocess(data.frame(c(x$t, x$end), c(x$s, x$s[length(x$s)])), at, x$r, maxy = 1)); getIPD(p, g, if (total) x$e)$IPD }
  z <- rbind(pack(a, 1), pack(b, 0)); names(z) <- c("time", "event", "arm")
  inp <- list(at = I(at), t1 = I(a$t), s1 = I(a$s), end1 = a$end, r1 = I(a$r), t0 = I(b$t), s0 = I(b$s), end0 = b$end, r0 = I(b$r)); if (total) inp <- c(inp, list(e1 = a$e, e0 = b$e))
  add(id, "rebuild", inp, list(real = c(cox(d), list(events1 = a$e, events0 = b$e)), package = c(cox(z), list(events1 = sum(z$event[z$arm == 1]), events0 = sum(z$event[z$arm == 0])))), "the patients themselves, and IPDfromKM")
}
for (k in names(ds)) for (total in c(FALSE, TRUE)) read_off(paste0("rebuild: ", k, if (total) ", total events known"), ds[[k]], switch(k, veteran = seq(0, 900, 100), colon = seq(0, 96, 12), lung = seq(0, 30, 6), ovarian = seq(0, 36, 6), seq(0, 36, 6)), total)
read_off("rebuild: big, survival read to the nearest 1%", ds$big, seq(0, 36, 6), digits = 2)
read_off("rebuild: colon, at risk only at the start", ds$colon, 0, TRUE)
save_cases("patients", "Patients rebuilt from survival curves, and a Cox model on a list of patients", S)

# ---------------------------------------------------------------- lookups
# Wan's printed tables at every sample size they cover (and just past them), and the quantiles
# JavaScript has no functions for. Tails are upper-tail areas, so tiny p values keep their precision.
S <- list(); n1 <- 2:205; n2 <- 2:55
add("Wan 2014 SD from an IQR of 1 at every n", "wan_iqr", list(n = n1, q1 = 0, med = 0.5, q3 = 1), list(sd = vapply(n1, function(n) by_meta(q(n, 0, 0.5, 1), "Luo", "Wan")$sd, 0)), "meta")
add("Wan 2014 SD from a range of 1 at every n", "wan_range", list(n = n2, min = 0, med = 0.5, max = 1), list(sd = vapply(n2, function(n) by_meta(r(n, 0, 0.5, 1), "Luo", "Wan")$sd, 0)), "meta")
TAILS <- c(1e-12, 1e-6, 0.0002, 0.005, 0.025, 0.05, 0.1, 0.3, 0.49, 0.5, 0.6, 0.975)
for (df in c(1, 2, 3, 7, 23, 58, 340, 5000, 1e6)) add(sprintf("t quantiles, df %d", as.integer(df)), "t", list(df = df, tail = TAILS), list(t = qt(TAILS, df, lower.tail = FALSE)), "base R")
add("normal quantiles", "z", list(tail = TAILS), list(z = qnorm(TAILS, lower.tail = FALSE)), "base R")
save_cases("lookup", "Wan 2014's tables at every sample size, and t and normal quantiles", S)
