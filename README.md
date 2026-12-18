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
| `assets/preview.js` | Instant approximate results in JavaScript while R loads; R's exact numbers replace them. |
| `assets/raster.js` | SVG to PNG and TIFF at 150, 300 or 600 dpi. |
| `assets/site.css` | All styles, light and dark. |
| `sw.js` | Service worker: keeps R and its packages after the first visit (about 45 s first visit, about 15 s after). |
| `404.html` | Styled page for addresses that do not exist. |
| `og.png`, `icon.svg`, `apple-touch-icon.png` | Link-preview image (1200 × 630, a capture of the home page at `?still`), tab icon and home-screen icon. |
| `serve.py` | A small local web server that asks the browser to recheck files, for testing. |
| `tests.html` | 60 checks: Pooled's numbers against hand-written meta calls, and each exported script rerun. |
| `pooled-site.zip` | The site files, ready to upload to a static host (not in git). |
| `webr/`, `repo/` | A local copy of webR and the R packages, for fast offline testing on localhost only. Do not upload. |

## Using the Analyze page

- **Layout:** *Stacked* (data above, results below; the default) or *Side by side*. In side by side, drag the divider between the two, or focus it and use the arrow keys (Shift for bigger steps, Home and End for the limits); double-click resets it. Pooled remembers the choice.
- **Colour mode:** the button in the header cycles through *match device*, *light* and *dark*, and is remembered.
- **Save and open:** *Save analysis* (Ctrl+S) writes one `.pooled.json` file with the data type, studies, model, labels, plot settings and the R script. *Open analysis* (Ctrl+O), or dropping the file on the page, restores it; Undo in the message puts back what was there. Pooled checks every field, and never applies the two *Extra forest() arguments* boxes from a file, because they are R code.
- **Plot settings:** the forest, funnel and leave-one-out plots each have their own Customise panel. Every setting is written into the R script, so the exported script redraws the same plot.

## Run it locally

```powershell
py -3 serve.py 8765 .
```

Then open http://localhost:8765/. On localhost, Pooled uses the local `webr/` and `repo/` copies when they are there.

## Put it online

The live site is https://ahmedconda.github.io/Pooled/ (GitHub Pages, from `main`). To host elsewhere, upload `pooled-site.zip` to any static host, such as Netlify, Cloudflare Pages or GitHub Pages. Hosted, Pooled loads webR from cdn.jsdelivr.net and the R packages from repo.r-wasm.org; the first visit took about 45 seconds in testing, later visits about 15 seconds, with an instant preview meanwhile.

It does not run inside a claude.ai artifact: the artifact sandbox blocks the downloads webR needs.
