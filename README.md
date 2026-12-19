# Pooled

Meta-analysis in the browser. Pooled runs R's `meta` package (8.5.0, R 4.6 via webR 0.6.1) and returns the pooled estimate, heterogeneity statistics, forest, funnel and leave-one-out plots, and the R script that reproduces every number.

## What is where

| Path | What it is |
|---|---|
| `index.html` | The whole site: Home, Analyze, Learn, About, My analyses and Privacy (hash routes). |
| `assets/account.js` | Accounts: sign-in, sign-up, password reset, saving to the account, My analyses. Off unless `assets/config.js` names a Supabase project. |
| `assets/config.js` | The Supabase project address, its publishable key, and whether Google sign-in is shown. |
| `supabase/schema.sql` | The database: tables, access rules (row-level security), per-plan limits, account deletion. Run once in Supabase (not uploaded). |
| `assets/app.js` | The interface: data table, checks, results, plot settings, exports. |
| `assets/scenarios.js` | The five data types, example data, plot themes and the R code builders. |
| `assets/engine.js` | Starts webR, installs meta, runs R. |
| `assets/pooled.R` | R helpers that return results as JSON and draw plots to SVG and PDF. |
| `assets/preview.js` | Instant approximate results in JavaScript while R loads; R's exact numbers replace them. |
| `assets/i18n.js` | Languages: picks English, Turkish or Arabic, translates the page and switches Arabic to right to left. |
| `assets/i18n/tr.js`, `assets/i18n/ar.js` | The Turkish and Arabic dictionaries. Generated: edit `tools/i18n/*.txt` instead. |
| `tools/i18n/*.txt`, `tools/build_i18n.py` | Every string in English, Turkish and Arabic, three lines each, and the script that builds the dictionaries from them (not uploaded). |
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
- **Language:** the globe in the header switches between English, Türkçe and العربية (right to left). Pooled remembers the choice; `?lang=tr` or `?lang=ar` in the address picks one directly. The first visit follows the browser's language.
- **Plot language:** in the Labels card. It sets the words R draws in the plots (Study, Weight, Random effects model…) and the comments in the R script, independently of the site language, and defaults to English for journal submission. Arabic plots load a free Arabic font (Noto Sans Arabic, OFL) into R when R starts; PDF exports with Turkish or Arabic text are drawn with R's Cairo device so the letters are embedded.
- **Colour mode:** the button in the header cycles through *match device*, *light* and *dark*, and is remembered.
- **Save and open:** *Save analysis* (Ctrl+S) writes one `.pooled.json` file with the data type, studies, model, labels, plot settings and the R script. *Open analysis* (Ctrl+O), or dropping the file on the page, restores it; Undo in the message puts back what was there. Pooled checks every field, and never applies the two *Extra forest() arguments* boxes from a file, because they are R code.
- **Plot settings:** the forest, funnel and leave-one-out plots each have their own Customise panel. Every setting is written into the R script, so the exported script redraws the same plot.

## Editing translations

Each string lives in `tools/i18n/*.txt` as three lines: the exact English (the key), then Turkish, then Arabic. Keep `{placeholders}` and HTML tags as they are in the English. Then rebuild:

```powershell
py -3 tools/build_i18n.py
```

The build stops if a translation drops or adds a placeholder or tag. A string with no entry simply shows in English. The statistical terms were translated without a native-speaker review; have one check them before relying on them in teaching.

## Run it locally

```powershell
py -3 serve.py 8765 .
```

Then open http://localhost:8765/. On localhost, Pooled uses the local `webr/` and `repo/` copies when they are there.

## Accounts (Supabase)

Accounts are optional for visitors: the whole tool works signed out. When `assets/config.js` names a Supabase project, a Sign in button appears in the header, **Save to account** appears on the Analyze page, and **My analyses** lists what each person saved (open, rename, delete with Undo, delete account).

A saved analysis is the same document as a `.pooled.json` file, one row per analysis in the `analyses` table, plus a title, data type, number of studies and the result line (for example `RR 0.64 [0.53; 0.78]`). Opening one goes through the same checks as opening a file, so raw R code (`extra`, `loo_extra`) is never applied from the account either.

Who can see what is enforced by the database (`supabase/schema.sql`), not by the page: each signed-in person can only read, change and delete their own rows; signed-out visitors can do nothing. The `plan` column (`free` or `pro`) can only be changed from the Supabase dashboard or a server function with the secret key; the free plan keeps up to 200 analyses, pro 5,000 (change the numbers in `analyses_quota`).

Setting up a project:

1. Create a project at supabase.com (the free plan is enough to start; free projects pause after a week without visits).
2. SQL Editor › New query: paste `supabase/schema.sql` and run it.
3. Authentication › URL Configuration: Site URL `https://ahmedconda.github.io/Pooled/`; Redirect URLs `https://ahmedconda.github.io/Pooled/**` and `http://localhost:8765/**`.
4. Authentication › Sign In / Providers › Email: keep **Confirm email** on and set the minimum password length to 8.
5. Project Settings › API Keys: put the Project URL and the **Publishable** key in `assets/config.js`. Never the secret or `service_role` key.
6. Optional, Google: create an OAuth client (type Web application) in Google Cloud Console with the redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, enter its ID and secret under Authentication › Sign In / Providers › Google, then set `GOOGLE_SIGN_IN = true`.
7. Before real users arrive: Supabase's built-in mailer sends only a few emails an hour. Connect a mail service (for example Resend) under Authentication › Emails › SMTP Settings.

Charging later: give paying users `plan = 'pro'` from a server function that your payment provider calls (a webhook), and check `plan` in the page for paid features.

## Put it online

The live site is https://ahmedconda.github.io/Pooled/ (GitHub Pages, from `main`). To host elsewhere, upload `pooled-site.zip` to any static host, such as Netlify, Cloudflare Pages or GitHub Pages. Hosted, Pooled loads webR from cdn.jsdelivr.net and the R packages from repo.r-wasm.org; the first visit took about 45 seconds in testing, later visits about 15 seconds, with an instant preview meanwhile.

It does not run inside a claude.ai artifact: the artifact sandbox blocks the downloads webR needs.
