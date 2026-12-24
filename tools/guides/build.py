"""Writes the guide pages (<slug>/, tr/<slug>/, ar/<slug>/) and sitemap.xml from the words in text.py.

    python3 tools/guides/build.py           write them
    python3 tools/guides/build.py --check   only say whether they are up to date
"""
import sys
from html import escape
from pathlib import Path
sys.dont_write_bytecode = True   # no __pycache__ in the repository
from text import GUIDES, LABELS  # noqa: E402

ROOT, SITE = Path(__file__).resolve().parents[2], 'https://pooled-app.github.io'
LANGS = [('en', 'English', ''), ('tr', 'Türkçe', 'tr/'), ('ar', 'العربية', 'ar/')]
FONTS = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Newsreader:opsz,wght@6..72,500&display=swap'
FONTS_AR = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Newsreader:opsz,wght@6..72,500&family=Noto+Naskh+Arabic:wght@500&display=swap'

for g in GUIDES:   # a missing translation or step stops the build
    for v in [g[k] for k in ('link', 'title', 'desc', 'h1', 'lede', 'steps')] + [g['go'][1], g['out'][1]] + [x for m in g['more'] for x in m]:
        assert len(v) == 3 and all(v), (g['slug'], v)
    assert len({len(s) for s in g['steps']}) == 1, g['slug']


def alternates(slug, tag='<link rel="alternate" hreflang="{}" href="{}">'):
    return '\n'.join(tag.format(c, f'{SITE}/{d}{slug}/') for c, d in [(c, d) for c, _, d in LANGS] + [('x-default', '')])


def page(g, i):
    code, _, folder = LANGS[i]
    L = {k: v[i] for k, v in LABELS.items()}
    title, desc, slug = f"{g['title'][i]} | Pooled", escape(g['desc'][i]), g['slug']
    url = f'{SITE}/{folder}{slug}/'
    figure = ''
    if 'img' in g:
        src, w, h = g['img']
        figure = f'\n<figure><img src="/assets/{src}" width="{w}" height="{h}" alt="{escape(g["alt"][i])}"><figcaption>{g["cap"][i]}</figcaption></figure>'
    here = lambda n: ' aria-current="page"' if n == i else ''
    langs = ''.join(f'<a href="/{d}{slug}/" lang="{c}" hreflang="{c}"{here(n)}>{name}</a>' for n, (c, name, d) in enumerate(LANGS))
    steps = '\n'.join(f'<li>{s}</li>' for s in g['steps'][i])
    more = '\n'.join(f'<h2>{h[i]}</h2>\n<p>{p[i].replace("{L}", code)}</p>' for h, p in g['more'])
    others = ''.join(f'<li><a href="/{folder}{o["slug"]}/">{o["link"][i]}</a></li>' for o in GUIDES if o is not g)
    return f'''<!DOCTYPE html>
<!-- Written by tools/guides/build.py from tools/guides/text.py: do not edit by hand. -->
<html lang="{code}" dir="{'rtl' if code == 'ar' else 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)}</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{escape(g['title'][i])}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Pooled">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="{url}">
{alternates(slug)}
<meta name="theme-color" content="#fbf9f5" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#121317" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="{escape(FONTS_AR if code == 'ar' else FONTS)}">
<link rel="stylesheet" href="/assets/guides/guide.css">
<script>
/* Light or dark: apply the saved choice before the page draws, so it never flashes. */
(function () {{ try {{ var m = localStorage.getItem('pooled.mode'); if (m === 'light' || m === 'dark') document.documentElement.dataset.theme = m; }} catch (e) {{}} }})();
</script>
</head>
<body>
<header>
<a class="brand" href="/?lang={code}"><svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 4l10 10-10 10L4 14z"/></svg>Pooled</a>
<nav aria-label="{L['lang']}">{langs}</nav>
</header>
<main>
<h1>{g['h1'][i]}</h1>
<p class="lede">{g['lede'][i]}</p>
<a class="btn" href="/?lang={code}{g['go'][0]}">{g['go'][1][i]}</a>
<p class="fine">{L['free']}</p>{figure}
<p class="out"><b><bdi>{g['out'][0]}</bdi></b> <span>{g['out'][1][i]}</span></p>
<h2>{L['how']}</h2>
<ol>
{steps}
</ol>
{more}
<h2>{L['more']}</h2>
<ul class="next">{others}</ul>
</main>
<footer><a href="/?lang={code}">{L['foot']}</a><a href="/?lang={code}#about">{L['about']}</a></footer>
</body>
</html>
'''


def sitemap():
    tag = '<xhtml:link rel="alternate" hreflang="{}" href="{}"/>'
    urls = [f'<url><loc>{SITE}/</loc></url>'] + [f"<url><loc>{SITE}/{d}{g['slug']}/</loc>\n{alternates(g['slug'], tag)}</url>" for g in GUIDES for _, _, d in LANGS]
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + '\n'.join(urls) + '\n</urlset>\n'


files = {ROOT / d / g['slug'] / 'index.html': page(g, i) for g in GUIDES for i, (_, _, d) in enumerate(LANGS)}
files[ROOT / 'sitemap.xml'] = sitemap()
old = [f for f, s in files.items() if not f.exists() or f.read_text('utf-8') != s]
if '--check' in sys.argv:
    sys.exit(f'Not up to date: {", ".join(str(f.relative_to(ROOT)) for f in old)}' if old else 0)
for f in old:
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(files[f], 'utf-8', newline='\n')
print(f'{len(old)} of {len(files)} files written')
