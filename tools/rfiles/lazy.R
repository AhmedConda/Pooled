# Run by build.mjs inside webR, with the unpacked packages in `lib`.
#
# meta names about 60 packages that R has to load before meta itself, though a normal analysis uses few of them.
# Here the names meta imports from the others are bound to a promise instead: the package loads when one of them is
# first used. No function of any package is changed, so every number stays the same.

q <- function(x) encodeString(x, quote = '"')
imports <- function(pkg) readRDS(file.path(lib, pkg, "Meta", "nsInfo.rds"))
code <- function(pkg, ...) cat("\n", ..., "\n", sep = "", file = file.path(lib, pkg, "R", pkg), append = TRUE)
own <- function(pkg) { e <- new.env(); lazyLoad(file.path(lib, pkg, "R", pkg), e); ls(e, all.names = TRUE) }

# pkg: the package to change; from: the packages it should load on first use; also: single functions to treat the same way.
lazy_imports <- function(pkg, from, also = character()) {
  info <- imports(pkg)
  hit <- vapply(info$imports, function(i) i[[1]] %in% from || (is.list(i) && all(i[[2]] %in% also)), NA)
  whole <- !vapply(info$imports[hit], is.list, NA)
  if (any(whole)) stop(pkg, " imports a whole package: ", paste(unlist(info$imports[hit][whole]), collapse = ", "))
  names <- do.call(rbind, lapply(info$imports[hit], function(i) data.frame(pkg = i[[1]], name = i[[2]], as = if (length(names(i[[2]]))) names(i[[2]]) else i[[2]])))
  names <- names[!names$as %in% own(pkg), ]
  info$imports <- info$imports[!hit]
  saveRDS(info, file.path(lib, pkg, "Meta", "nsInfo.rds"))
  code(pkg, "# Pooled: these load on first use, not at the start. Written by tools/rfiles/lazy.R.\n",
    "local({\n  ns <- .getNamespace(as.name(loadingNamespaceInfo()$pkgname))\n",
    "  get <- function(p, f) {\n    need <- getOption('pooled.need')\n    if (is.function(need)) need(if (f == 'rma.glmm') c('lme4', p) else p)\n    getExportedValue(p, f)\n  }\n",
    paste0("  delayedAssign(", q(names$as), ", get(", q(names$pkg), ", ", q(names$name), "), assign.env = ns)", collapse = "\n"), "\n})")
  nrow(names)
}

# metafor imports all of Matrix, which takes two seconds to load and is only used for multilevel models. Matrix also has
# its own version of functions such as solve() and diag(), for its own kind of matrix. Nobody can hold such a matrix before
# Matrix is loaded, so until then metafor gets R's own functions, and from then on Matrix's, as in the original package.
lazy_matrix <- function() {
  info <- imports("metafor"); hit <- vapply(info$imports, function(i) i[[1]] == "Matrix", NA)
  stopifnot(sum(hit) == 1)
  info$imports <- info$imports[!hit]
  ex <- getNamespaceExports("Matrix"); ex <- sort(setdiff(ex[!startsWith(ex, ".__")], own("metafor")))
  home <- vapply(ex, function(e) { for (p in c("base", "methods", "stats", "utils", "graphics", "grDevices")) if (e %in% getNamespaceExports(p) || (p == "base" && exists(e, baseenv(), inherits = FALSE))) return(p); "" }, "")
  # rankMatrix() runs in every random-effects model. It is Matrix's own code, and for an ordinary matrix it needs nothing else from there.
  rank <- deparse(get("rankMatrix", asNamespace("Matrix")), control = c("keepInteger", "keepNA", "digits17"))
  saveRDS(info, file.path(lib, "metafor", "Meta", "nsInfo.rds"))
  code("metafor", "# Pooled: Matrix loads on first use, not at the start. Written by tools/rfiles/lazy.R.\n",
    "local({\n  ns <- .getNamespace(as.name(loadingNamespaceInfo()$pkgname))\n",
    "  only <- ", paste(deparse(unname(ex[home == "" & ex != "rankMatrix"])), collapse = "\n"), "\n",
    "  for (f in only) local({ g <- f; delayedAssign(g, getExportedValue('Matrix', g), assign.env = ns) })\n",
    "  until_loaded <- function(name, f) { force(name); force(f); makeActiveBinding(name, function() if (isNamespaceLoaded('Matrix')) getExportedValue('Matrix', name) else f, ns) }\n",
    "  home <- ", paste(deparse(home[home != ""]), collapse = "\n"), "\n",
    "  for (f in names(home)) until_loaded(f, getExportedValue(home[[f]], f))\n",
    "  rank <- ", paste(rank, collapse = "\n"), "\n  environment(rank) <- ns\n  until_loaded('rankMatrix', rank)\n})")
  length(ex)
}

# textshaping asks for stringi (14 MB) by name, in one function that Pooled's plots do not call.
lazy_stringi <- function() code("textshaping", "# Pooled: stringi is fetched if it is ever asked for. Written by tools/rfiles/lazy.R.\n",
  "assign('::', function(pkg, name) {\n  pkg <- as.character(substitute(pkg)); name <- as.character(substitute(name)); need <- getOption('pooled.need')\n",
  "  if (is.function(need)) need(pkg)\n  getExportedValue(pkg, name)\n}, envir = .getNamespace(as.name(loadingNamespaceInfo()$pkgname)))")

local({
  .libPaths(c(lib, .libPaths()))
  n <- lazy_imports("meta", c("cli", "CompQuadForm", "dplyr", "ggplot2", "lme4", "magrittr", "purrr", "readr", "rlang", "scales", "stringr", "tibble", "xml2"), also = "rma.glmm")
  k <- lazy_imports("netmeta", c("colorspace", "dplyr", "ggplot2", "ggrepel", "igraph", "magic", "magrittr", "MASS", "Matrix", "mvtnorm", "reshape2", "stringr", "tidyr"))
  m <- lazy_matrix()
  lazy_stringi()
  sprintf("%d names from meta, %d from netmeta and %d from metafor now load on first use", n, k, m)
})
