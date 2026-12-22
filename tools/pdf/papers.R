# Writes the test papers for the PDF reader (assets/pdf-text.js, assets/pdf-page.js), and where each number is.
# R places the text, so the answers do not come from Pooled.
#   Rscript tools/pdf/papers.R        (from the repo root)
# Writes assets/paper-example.pdf, tests/pdf/odd.pdf and tests/pdf/answers.json. The papers and data are made up.
W <- 595; H <- 842; out <- list(); page <- 0
esc <- function(s) gsub('"', '\\\\"', gsub("\\\\", "\\\\\\\\", enc2utf8(s)))
open <- function(file) { cairo_pdf(file, W / 72, H / 72, onefile = TRUE, pointsize = 10, family = "Arial"); page <<- 0 }
sheet <- function() { par(mar = c(0, 0, 0, 0), xaxs = "i", yaxs = "i"); plot.new(); plot.window(c(0, W), c(H, 0)); page <<- page + 1 }
put <- function(x, y, s, size = 10, bold = FALSE, right = FALSE, turn = 0) text(x, y, s, adj = c(if (right) 1 else 0, 0), cex = size / 10, font = if (bold) 2 else 1, srt = turn, xpd = NA)
wide <- function(s, size = 10) strwidth(s, cex = size / 10)
# A number to find: its value, its page, its middle in points from the top left, and what else is known about it.
note <- function(file, v, x, y, ...) out[[length(out) + 1]] <<- c(list(file = file, v = v, page = page, x = x, y = y), list(...))
cell <- function(file, x, y, s, v = NULL, size = 10, ...) { put(x, y, s, size); if (is.null(v)) return(invisible())
  for (one in names(v)) { from <- regexpr(one, s, fixed = TRUE); note(file, v[[one]], x + wide(substr(s, 1, from - 1), size) + wide(one, size) / 2, y - .35 * size, ...) } }

# ---- 1. the example: two pages, the second with the results
open("assets/paper-example.pdf"); e <- "example"
sheet(); put(50, 70, "An example trial (made up)", 18, TRUE); put(50, 92, "This paper was written for trying Pooled. Its patients and results do not exist.", 10)
left <- c("We randomly assigned 84 adults to the new drug or to", "placebo before surgery. Pain was scored from 0 to 10.", "The median pain score at 6 h was 4 (IQR 2\u20136) with the", "new drug and 5 (IQR 3\u20137) with placebo. Fewer people", "needed rescue medicine.")
right <- c("Nausea occurred in 6/42 (14.3%) of the drug group and", "in 13/42 (31.0%) of the placebo group. No serious harm", "was seen, and COVID-19 did not affect recruitment.")
put(50, 130, "Results", 12, TRUE); for (i in seq_along(left)) put(50, 134 + 14 * i, left[i], 9); for (i in seq_along(right)) put(315, 134 + 14 * i, right[i], 9)
at <- function(lines, i, x, one, v, skip = 0) { s <- lines[i]; from <- regexpr(one, s, fixed = TRUE); note(e, v, x + wide(substr(s, 1, from - 1 + skip), 9) + wide(substr(one, 1 + skip, nchar(one)), 9) / 2, 134 + 14 * i - 3.2, prose = TRUE) }
at(left, 3, 50, "was 4", "4", 4); at(left, 1, 50, "84", "84"); at(right, 1, 315, "14.3", "14.3")
sheet(); put(50, 70, "Table 1. The people in the trial", 10, TRUE); segments(50, 76, 545, 76)
put(50, 92, "Characteristic"); put(300, 92, "New drug (n = 42)"); put(430, 92, "Placebo (n = 42)"); put(50, 110, "Age, years, mean \u00b1 SD")
cell(e, 300, 110, "44.2 \u00b1 11.3", c("44.2" = "44.2"), place = "Table 1"); cell(e, 430, 110, "45.7 \u00b1 10.9", c("10.9" = "10.9"), place = "Table 1"); segments(50, 118, 545, 118)
put(50, 170, "Table 2. Results", 10, TRUE); segments(50, 176, 545, 176); put(300, 192, "New drug"); put(430, 192, "Placebo")
for (k in 1:2) { x <- c(300, 430)[k]; put(x, 208, "Mean", 9); put(x + 42, 208, "SD", 9); put(x + 78, 208, "n", 9) }
rows <- list(list("Pain score at 24 h", c("3.1", "1.2", "42"), c("4.2", "1.4", "41")), list("Change in blood pressure, mmHg", c("\u22128.4", "6.25", "42"), c("\u22122.1", "5.90", "41")))
for (i in 1:2) { y <- 208 + 18 * i; r <- rows[[i]]; put(50, y, r[[1]]); for (k in 1:2) for (j in 1:3) { s <- r[[1 + k]][j]; cell(e, c(300, 430)[k] + c(0, 42, 78)[j], y, s, setNames(sub("\u2212", "-", s), s), place = "Table 2", row = r[[1]]) } }
segments(50, 252, 545, 252); invisible(dev.off())

# ---- 2. a paper with everything that goes wrong
open("tests/pdf/odd.pdf"); o <- "odd"
sheet(); cell(o, 50, 100, "Mean 3\u00b71 (1\u00b72)", c("3\u00b71" = "3.1", "1\u00b72" = "1.2"))                         # the Lancet's raised decimal point
cell(o, 50, 130, "12.5", c("12.5" = "12.5")); put(50 + wide("12.5"), 126, "1", 6)                                          # a footnote mark right behind a number
cell(o, 50, 160, "range 2\u20136", c("6" = "6", "2" = "2")); cell(o, 50, 190, "(\u22124.5, -0.3)", c("\u22124.5" = "-4.5", "-0.3" = "-0.3"))
cell(o, 50, 220, "1,204", c("1,204" = "1,204")); cell(o, 50, 250, "38.5%", c("38.5" = "38.5"), pct = TRUE); cell(o, 50, 280, "p<0.001", c("0.001" = "0.001")); cell(o, 50, 310, "n=57", c("57" = "57"))
put(50, 340, "IL-6 and COVID-19 and T2"); cell(o, 50, 370, "7/52", c("7" = "7", "52" = "52")); cell(o, 50, 400, "5.4\u00b10.9", c("5.4" = "5.4", "0.9" = "0.9"))
sheet(); put(200, 700, "Table 3. Printed sideways", 10, TRUE, turn = 90); put(230, 700, "Vomiting", turn = 90)                 # a wide table, turned to fit the page
put(230, 500, "9", turn = 90); note(o, "9", 230 - 3.5, 500 - wide("9") / 2, turned = TRUE, place = "Table 3"); put(230, 420, "61.5", turn = 90); note(o, "61.5", 230 - 3.5, 420 - wide("61.5") / 2, turned = TRUE, place = "Table 3")
sheet(); m <- matrix(rep(c(.95, .6, .95, .8), 600), 40); rasterImage(as.raster(m), 100, 500, 400, 200)                       # a scanned page: a picture, no words
invisible(dev.off())

one <- function(r) paste0("{", paste(vapply(names(r), function(k) paste0('"', k, '":', if (is.character(r[[k]])) paste0('"', esc(r[[k]]), '"') else if (is.logical(r[[k]])) tolower(r[[k]]) else format(round(r[[k]], 2))), ""), collapse = ","), "}")
con <- file("tests/pdf/answers.json", "wb"); writeLines(enc2utf8(paste0("[\n", paste(vapply(out, one, ""), collapse = ",\n"), "\n]")), con, useBytes = TRUE); close(con); cat(length(out), "numbers\n")
