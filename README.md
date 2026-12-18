# Pooled

Meta-analysis in the browser. Pooled runs R's `meta` package (8.5.0, R 4.6 via webR 0.6.1) and returns the pooled estimate, heterogeneity statistics, forest, funnel and leave-one-out plots, and the R script that reproduces every number.

## What is where

| Path | What it is |
|---|---|
| `index.html` | The whole site: Home, Analyze, Learn and About (hash routes). |
| `assets/app.js` | The interface: data table, checks, results, plot settings, exports. |
| `assets/scenarios.js` | The five data types, example data, plot themes and the R code builders. |
| `assets/engine.js` | Starts webR, installs meta, runs R. |
| `assets/pooled.R` | R helpers that return results as JSON and draw plots to SVG and PDF. |
| `assets/raster.js` | SVG to PNG and TIFF at 150, 300 or 600 dpi. |
| `assets/site.css` | All styles, light and dark. |
| `serve.py` | A small local web server that asks the browser to recheck files, for testing. |
| `tests.html` | 60 checks: Pooled's numbers against hand-written meta calls, and each exported script rerun. |
| `pooled-site.zip` | `index.html` and `assets/`, ready to upload to a static host. |
| `webr/`, `repo/` | A local copy of webR and the R packages, for fast offline testing on localhost only. Do not upload. |

## Run it locally

```powershell
py -3 serve.py 8765 .
```

Then open http://localhost:8765/. On localhost, Pooled uses the local `webr/` and `repo/` copies when they are there.

## Put it online

Upload `pooled-site.zip` (or `index.html` with `assets/`) to any static host, such as Netlify, Cloudflare Pages or GitHub Pages. Hosted, Pooled loads webR from cdn.jsdelivr.net and the R packages from repo.r-wasm.org; the first visit took about 45 seconds in testing.

It does not run inside a claude.ai artifact: the artifact sandbox blocks the downloads webR needs.
