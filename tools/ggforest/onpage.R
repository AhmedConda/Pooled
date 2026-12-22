# Draws a plot made with grid (meta's forest(), or ggplot2) on a page of another colour. Black, white and grey that the
# plot has of itself become the text colour (ink), the colour of axes and thin lines (mute) and the page (paper);
# colours given as "#rrggbb" stay as they are.
#   accent: for a plot whose colours cannot be chosen (RTSA's). Then every colour changes: red becomes the accent, and
#   the others move towards the text colour until they stand out from the page.
#   keep: colours that stay all the same, because they were chosen.
on_page <- function(plot, paper, ink, mute, accent = NULL, keep = NULL) {
  size <- grDevices::dev.size(); here <- grDevices::dev.cur()
  grDevices::pdf(NULL, width = size[1], height = size[2])   # drawn out of sight first, so that only one page is made
  drawn <- suppressWarnings(tryCatch({ force(plot); grid::grid.grab() }, finally = grDevices::dev.off()))
  grDevices::dev.set(here)
  light <- function(v) { v <- v / 255; sum(c(0.2126, 0.7152, 0.0722) * ifelse(v <= 0.03928, v / 12.92, ((v + 0.055) / 1.055)^2.4)) }
  contrast <- function(a, b) { l <- sort(c(light(a), light(b))); (l[2] + 0.05) / (l[1] + 0.05) }
  page <- grDevices::col2rgb(paper)[, 1]
  swap <- function(col, base, fill = FALSE) vapply(col, function(x) {
    if (is.na(x) || x == "transparent" || tolower(substr(x, 1, 7)) %in% tolower(keep) || (is.null(accent) && grepl("^#[0-9A-Fa-f]{6}$", x))) return(as.character(x))
    v <- grDevices::col2rgb(x, alpha = TRUE)[, 1]; rgb <- v[1:3]
    if (v[4] == 0) return(as.character(x))
    if (diff(range(rgb)) <= 3) {
      grey <- v[1] / 255
      if (!is.null(accent) && !fill && grey < 0.95) grey <- min(grey, 0.25)   # grey lines and words stay easy to see
      new <- grDevices::colorRamp(c(base, paper))(grey)
    } else if (is.null(accent)) return(as.character(x))
    else if (rgb[1] > 150 && max(rgb[2:3]) < 90) new <- t(grDevices::col2rgb(accent))
    else {
      new <- t(rgb); step <- 0
      while (!fill && step < 1 && contrast(new, page) < 4.5) { step <- step + 0.1; new <- grDevices::colorRamp(c(x, ink))(step) }
    }
    grDevices::rgb(new, alpha = v[4], maxColorValue = 255)
  }, "", USE.NAMES = FALSE)
  recolour <- function(g) {
    if (is.null(g$gp)) g$gp <- grid::gpar()
    if (inherits(g, "gTree")) {
      axis <- inherits(g, c("xaxis", "yaxis"))
      if (!is.null(g$gp$col)) g$gp$col <- swap(g$gp$col, if (axis) mute else ink) else if (axis) g$gp$col <- mute
      for (i in names(g$children)) g$children[[i]] <- recolour(g$children[[i]])
      for (i in seq_along(g$grobs)) g$grobs[[i]] <- recolour(g$grobs[[i]])   # ggplot2 keeps the parts of a plot here
      return(g)
    }
    base <- if (inherits(g, c("text", "titleGrob", "rect", "polygon", "points"))) ink else mute
    if (!is.null(g$gp$col)) g$gp$col <- swap(g$gp$col, base)
    else if (!inherits(g, c("text", "titleGrob"))) g$gp$col <- base
    if (is.character(g$gp$fill)) g$gp$fill <- swap(g$gp$fill, ink, fill = TRUE)
    g
  }
  drawn <- recolour(drawn); drawn$gp <- grid::gpar(col = ink)
  grid::grid.newpage()
  grid::grid.rect(gp = grid::gpar(fill = paper, col = NA))
  grid::grid.draw(drawn)
}
