# Pooled: helpers the web page calls after running the user's script.
# They only read results from meta objects and draw plots to files;
# every statistic comes from the meta package itself.

.pooled_bt <- function(m, x, n = NULL) {
  if (is.null(x)) return(NA_real_)
  # Freeman-Tukey needs a sample size: pooled values use the harmonic mean (as meta does);
  # callers pass each study's own n, or each leave-one-out row's harmonic mean.
  if (is.null(n)) n <- if (!is.null(m$n)) 1 / mean(1 / m$n, na.rm = TRUE) else NA
  if (length(n) == 1 && length(x) > 1) n <- rep(n, length(x))
  suppressWarnings(as.numeric(meta:::backtransf(x, m$sm, n = n)))
}

.pooled_num <- function(x) if (is.null(x) || length(x) == 0) NA_real_ else as.numeric(x[1])

pooled_results <- function(m) {
  bt <- function(x) .pooled_bt(m, x)
  w_c <- if (!is.null(m$w.common)) 100 * m$w.common / sum(m$w.common, na.rm = TRUE) else NA
  w_r <- if (!is.null(m$w.random)) 100 * m$w.random / sum(m$w.random, na.rm = TRUE) else NA
  out <- list(
    k = m$k, k_all = m$k.all, sm = m$sm,
    method = m$method, method_tau = m$method.tau,
    method_random_ci = if (!is.null(m$method.random.ci)) m$method.random.ci[1] else NA,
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
    het = list(
      Q = .pooled_num(m$Q), df_Q = .pooled_num(m$df.Q), p_Q = .pooled_num(m$pval.Q),
      tau2 = .pooled_num(m$tau2), tau2_lower = .pooled_num(m$lower.tau2), tau2_upper = .pooled_num(m$upper.tau2),
      tau = .pooled_num(m$tau),
      I2 = .pooled_num(m$I2), I2_lower = .pooled_num(m$lower.I2), I2_upper = .pooled_num(m$upper.I2),
      H = .pooled_num(m$H)
    )
  )
  out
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
    p = as.numeric(p), I2 = as.numeric(i2), tau2 = as.numeric(t2)
  )
}

pooled_egger <- function(m) {
  if (m$k < 10) return(list(ran = FALSE, k = m$k))
  b <- tryCatch(metabias(m, method.bias = "Egger"), error = function(e) NULL)
  if (is.null(b)) return(list(ran = FALSE, k = m$k, error = TRUE))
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

# Size a forest plot the way meta does when it saves to a file:
# meta works out width and height itself when given a filename.
pooled_forest_size <- function(call_text) {
  f <- tempfile(fileext = ".pdf")
  txt <- sub("\\)\\s*$", paste0(", filename = \"", f, "\")"), call_text)
  eval(parse(text = txt), envir = globalenv())
  x <- readLines(f, warn = FALSE, encoding = "latin1")
  mb <- regmatches(x, regexpr("/MediaBox \\[[^]]+\\]", x))[1]
  v <- as.numeric(strsplit(gsub("[^0-9. ]", "", mb), " +")[[1]])
  v <- v[!is.na(v)]
  size <- list(w = v[3] / 72, h = v[4] / 72)
  # forest() works out the page width with R's standard PDF device, which cannot
  # measure Arabic or Turkish letters, so labels in those languages can spill past
  # the edges. Draw once, measure the spill, and widen the page to fit.
  if (any(utf8ToInt(enc2utf8(call_text)) > 255)) {
    spill <- pooled_text_spill(call_text, size$w, size$h)
    if (spill > 0) size$w <- size$w + 2 * spill / 72 + 0.05
  }
  size
}

# How far (in points) the widest text of a plot reaches past the left or right edge.
pooled_text_spill <- function(call_text, w, h) {
  svg <- pooled_svg(call_text, w, h)
  tags <- regmatches(svg, gregexpr("<text [^>]*>", svg))[[1]]
  if (!length(tags)) return(0)
  num <- function(re) as.numeric(sub(paste0(".*", re, ".*"), "\\1", tags))
  x <- num("x='([-0-9.]+)'")
  len <- ifelse(grepl("textLength=", tags), num("textLength='([0-9.]+)px'"), 0)
  anchor <- ifelse(grepl("text-anchor: middle", tags), 0.5, ifelse(grepl("text-anchor: end", tags), 1, 0))
  left <- x - anchor * len
  right <- left + len
  max(0, -min(left, na.rm = TRUE), max(right, na.rm = TRUE) - w * 72)
}

pooled_svg <- function(call_text, w, h) {
  f <- tempfile(fileext = ".svg")
  svglite::svglite(f, width = w, height = h, bg = "white")
  ok <- tryCatch({ eval(parse(text = call_text), envir = globalenv()); TRUE },
                 finally = grDevices::dev.off())
  paste(readLines(f, warn = FALSE, encoding = "UTF-8"), collapse = "\n")
}

pooled_pdf <- function(call_text, w, h, path) {
  # R's standard PDF device only knows Western European letters; Turkish and Arabic
  # labels need the Cairo device, which embeds the fonts.
  if (any(utf8ToInt(enc2utf8(call_text)) > 255)) grDevices::cairo_pdf(path, width = w, height = h)
  else grDevices::pdf(path, width = w, height = h)
  tryCatch(eval(parse(text = call_text), envir = globalenv()), finally = grDevices::dev.off())
  path
}
