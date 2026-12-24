# Pooled

README.md says what each file is. Open only the section you need; it is long.

## Check your work
- While working, run only the pages for what you changed: `node tools/test.mjs convert extract`
- Before publishing, run the quick pages once: `node tools/test.mjs` (about 7,000 checks in half a minute). It prints one line per page and only the checks that failed.
- In a cloud thread, put `PLAYWRIGHT=/opt/node-tools` in front of it.
- To run R too: `"convert?r&cdn=1"`, `"export?r&cdn=1"`. `themes?cdn` takes over two minutes. The full check against `meta` is `"all?part=1/3&cdn=1"`, then `2/3` and `3/3`: over 4 minutes each, so run it only when a calculation changes.
- A statistic counts as right only when it matches R or a published result.

## Do not edit by hand (generated)
- `assets/i18n/*.js`: edit `tools/i18n/*.txt`, then run `tools/build_i18n.py`
- `sitemap.xml` and the guide pages (`forest-plot-maker/`, `tr/`, `ar/` and the like): edit `tools/guides/text.py`, then run `tools/guides/build.py`
- `assets/ggforest.js`: edit `tools/ggforest/ggforest.R`, then run `tools/ggforest/build.py`
- `assets/r/*`: run `tools/rfiles/build.mjs` (it also moves to newer R packages, so run the full check after it)
- `tests/convert/*.json`, `tests/graph/*`, `tests/pdf/*`

## Easy to miss
- Every visible text needs English, Turkish and Arabic, and has to work right to left, in dark mode and at phone width.
- Outside code and addresses, and scripts written inside `index.html`, must match the rule at its top (README, "What the page may load"), or the live site refuses them.
- `app.js`, `site.css` and the `i18n` files are 100 to 300 KB. Search them and read the lines around a match, not the whole file.
- `main` is the live site: a push to it publishes at once. Work on a branch.
- This repository is public. No review data, papers, names or secrets.
