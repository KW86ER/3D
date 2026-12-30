#!/usr/bin/env python3
"""Builds the guide pages and sitemap.xml from the help text in index.html and the presets.

    python tools/build_guides.py            rebuild the pages (after a wiki or preset change)
    python tools/build_guides.py --images   rebuild the pictures too
    python tools/build_guides.py --check    fail if the pages are out of date

Needs Playwright, like the tests. The help text lives only in index.html: edit it there, never in guides/.
"""
import datetime, functools, html, http.server, json, pathlib, re, sys, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'guides'
SITE = 'https://kw86er.github.io/3D/'
TODAY = datetime.date.today().isoformat()


class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

    def log_message(self, *a): pass


class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, address): pass


# slug, short name, title tag, description, heading, introduction, wiki, section of that wiki, size tables, picture
PAGES = [
    ('butt-hinge-router-template', 'Butt hinges',
     'Butt Hinge Router Template: Free 3D Printed Jig (STL) | Dark Horse Design',
     'Make a 3D printed butt hinge mortising template for 3-1/2" to 5" and metric hinges. One jig for door and jamb, used with a guide bushing. Free STL.',
     'Butt hinge router template',
     'A butt hinge mortise has to be the same depth, the same backset and the same spacing on the door and on the jamb. '
     'This template sets backset off the fence and, with a story backer, carries your spacing from one to the other.',
     'hi', 'Butt hinges', ['butt'], 'butt'),
    ('hidden-hinge-router-template', 'Hidden hinges',
     'Hidden (Concealed) Hinge Router Template: Two-Step STL Jig | Dark Horse Design',
     'Print a two-step router template for concealed door hinges. Shallow and deep pockets share the same screw holes. Sizes, depths and a free STL.',
     'Hidden hinge router template',
     'Concealed hinges leave nowhere to hide a sloppy mortise. They are cut in two steps, and the two templates must land on '
     'exactly the same spot, so they share their screw holes.',
     'hi', 'Hidden hinges', ['hidden'], 'hidden'),
    ('door-edge-mortise-template', 'Door edge',
     'Door Latch, Faceplate and Mortise Lock Router Template (STL) | Dark Horse Design',
     'Router templates for the door edge: latch and deadbolt faceplates, edge pulls, pocket door locks and mortise locks, with edge bevel. Free STL.',
     'Door edge mortise template: faceplates, pulls and locks',
     'Hardware on the door edge is small, visible every time the door swings, and often on a bevel. These templates centre on the '
     'edge and can lean the fence to match.',
     'de', None, ['edge', 'lock'], 'edge'),
    ('strike-plate-router-template', 'Strikes',
     'Strike Plate Router Template for Door Jambs (T-Strike, Deadbolt) | Dark Horse Design',
     'Print a jamb strike mortising template for T-strikes, full lip, deadbolt, UK/EU latch and pocket door strikes. Works with a guide bushing. Free STL.',
     'Strike plate router template for jambs',
     'A strike that is let in cleanly is the mark of a hung door that was finished properly. These templates register off the jamb '
     'edge or the stop, and handle strikes that run out past the edge.',
     'st', None, ['strike'], 'strike'),
    ('flush-pull-router-template', 'Flush pulls',
     'Flush Pull Router Template for Sliding and Pocket Doors (STL) | Dark Horse Design',
     'Make a 3D printed router template for flush pulls on sliding, pocket and closet doors. Common sizes or your own, square or round ends. Free STL.',
     'Flush pull router template',
     'A flush pull sits on the face of the door, where every ragged fibre shows. A template held to the door edge keeps the '
     'backset the same from one leaf to the next.',
     'fp', None, ['pull'], 'pull'),
]
INDEX = ('', 'All guides', 'How to Make a Door Hardware Router Template (3D Printed) | Dark Horse Design',
         'A finish carpenter’s guide to 3D printed door hardware router templates: setup, printing, calibration, layout and routing with a guide bushing.',
         'How to make a door hardware router template')

# size tables, read from the presets so they cannot drift from the app. Each row links to the app with that preset.
TABLES = """async () => {
  const s = await import('/share.js'), P = await import('/presets.js');
  const len = v => `${+v.toFixed(2)} <small>(${+(v / 25.4).toFixed(3)}″)</small>`;
  const link = want => {
    const id = s.PRESETS.findIndex(x => x && Object.entries(want).every(([k, v]) => x[k] === v));
    return id < 0 ? '' : s.stockCode(id);
  };
  const rows = (name, table) => Object.entries(table).filter(([k]) => P.shown(name, k));
  const code = {
    butt: rows('sizes', P.SIZES).map(([k, v]) => [v.name, len(v.length), v.recess ? len(v.recess) : 'door less backset',
      link({ cat: 'hi', htype: 'butt', size: k })]),
    hidden: rows('hinges', P.HINGES).map(([k, v]) => [v.name,
      `${len(v.width)} × ${len(v.shallow)}, radius ${len(v.r)}, depth ${len(v.ds)}`,
      `${len(v.deepWidth || v.width)} × ${len(v.deep)}, radius ${len(v.deepR)}, depth ${len(v.dd)}`,
      link({ cat: 'hi', htype: 'hidden', hmodel: k, pocket: 'shallow' })]),
    edge: rows('plates', P.PLATES).map(([k, v]) => [P.EDGE_TYPES[v.type], v.name, len(v.width), len(v.length), link({ cat: 'de', plate: k })]),
    lock: [['Faceplate', len(P.LOCK.width), len(P.LOCK.shallow), len(P.LOCK.ds), link({ cat: 'de', type: 'mortise', pocket: 'shallow' })],
           ['Case', len(P.LOCK.deepWidth), len(P.LOCK.deep), len(P.LOCK.dd), link({ cat: 'de', type: 'mortise', pocket: 'deep' })]],
    strike: rows('strikes', P.STRIKES).map(([k, v]) => [v.name, v.width ? len(v.width) : 'you enter', v.length ? len(v.length) : 'you enter',
      link({ cat: 'st', strike: k })]),
    pull: rows('pulls', P.PULLS).map(([k, v]) => [v.name, len(v.width), len(v.length), link({ cat: 'fp', pull: k })]),
  };
  return code;
}"""
HEADS = {
    'butt': ('Butt hinge sizes (mm)', ['Hinge', 'Leaf length', 'Mortise width']),
    'hidden': ('Hidden hinge presets (mm)', ['Plate', 'Shallow pocket', 'Deep pocket']),
    'edge': ('Plate sizes (mm)', ['Type', 'Plate', 'Width', 'Length']),
    'lock': ('Mortise lock starting figures (mm)', ['Cut', 'Width', 'Length', 'Depth']),
    'strike': ('Strike sizes (mm)', ['Strike', 'Width', 'Length']),
    'pull': ('Flush pull sizes (mm)', ['Pull', 'Width', 'Length']),
}


def table(key, rows):
    title, heads = HEADS[key]
    body = ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r[:-1]) +
                   (f'<td><a href="../{r[-1]}">Open</a></td>' if r[-1] else '<td></td>') + '</tr>\n' for r in rows)
    return (f'<h2>{title}</h2>\n<div class="scroll"><table>\n<tr>{"".join(f"<th>{h}</th>" for h in heads)}<th>Template</th></tr>\n'
            f'{body}</table></div>\n<p><small>Starting points, not maker’s data: check them against the hardware in your hand. '
            'Each link opens the app set for a 1/2″ bit and 5/8″ bushing, so change those to yours.</small></p>\n')


def page(slug, title, desc, heading, main, first_code, date):
    url = SITE + 'guides/' + (slug + '.html' if slug else '')
    pic = f'img/{slug}.jpg' if slug else 'img/social.jpg'
    crumbs = [('Template maker', SITE), ('Guides', SITE + 'guides/')] + ([(heading, url)] if slug else [])
    org = {'@type': 'Organization', 'name': 'Dark Horse Design', 'url': SITE, 'logo': SITE + 'logo.png'}
    data = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'TechArticle', 'headline': heading, 'description': desc, 'url': url, 'image': SITE + 'guides/' + pic,
         'dateModified': date, 'author': org, 'publisher': org, 'inLanguage': 'en'},
        {'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(crumbs)]}]}
    e = html.escape
    nav = ''.join(f'<a href="{s}.html"' + (' aria-current="page"' if s == slug else '') + f'>{n}</a>' for s, n, *_ in PAGES)
    return f'''<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Dark Horse Design">
<meta property="og:title" content="{e(heading)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}guides/{pic}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{json.dumps(data, ensure_ascii=False)}</script>
<link rel="stylesheet" href="guide.css">
<script>try{{document.documentElement.dataset.theme=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')}}catch{{}}</script>
<script type="module" src="../analytics.js"></script>
</head><body>
<header><a href="../"><img src="../logo.png" alt="Dark Horse Design"></a></header>
<nav aria-label="Guides"><a href="./"{' aria-current="page"' if not slug else ''}>All guides</a>{nav}<a href="../">Open the template maker</a></nav>
<main>
<h1>{e(heading)}</h1>
{main}
<p><a class="go" href="../{first_code}">Make this template</a></p>
</main>
<footer>
<p>Dark Horse Design. Updated {date}. Free beta tool: use at your own risk, check every dimension and test on scrap.
<a href="../#terms">Terms of use</a></p>
<p>This site uses Google Analytics, which sets cookies, to count visits (<a href="https://policies.google.com/technologies/partner-sites">how Google uses Analytics data</a>).</p>
</footer>
</body></html>
'''


def build():
    server = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        g = browser.new_page()
        g.goto(f'http://127.0.0.1:{server.server_port}/guides/none')  # just an origin to import from
        wikis = g.evaluate("""async () => {
          const doc = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
          doc.querySelectorAll('.tostart, .guidelink').forEach(e => e.closest('p').remove());
          const out = {};
          doc.querySelectorAll('[data-wiki]').forEach(a => {
            a.querySelector('h2').remove();
            const parts = { '': a.innerHTML };
            a.querySelectorAll('h3').forEach(h => {
              let s = '';
              for (let n = h.nextElementSibling; n && n.tagName !== 'H3'; n = n.nextElementSibling) s += n.outerHTML + '\\n';
              parts[h.textContent] = s;
            });
            out[a.dataset.wiki] = parts;
          });
          const start = doc.getElementById('start');
          start.querySelector('h2').remove();
          start.lastElementChild.remove(); // the note about the menu only makes sense in the app
          out.start = { '': start.innerHTML };
          return out;
        }""")
        tables = g.evaluate(TABLES)
        browser.close()
    server.shutdown()

    pages = {}
    for slug, name, title, desc, heading, intro, wiki, section, keys, pic in PAGES:
        notes = wikis[wiki][section or ''].strip()
        first = tables[keys[0]][0][-1]
        main = (f'<p class="lede">{intro}</p>\n'
                f'<img class="pic" src="img/{slug}.jpg" width="810" height="540" alt="3D printed {heading.lower()}">\n'
                f'<h2>Setting it up</h2>\n{notes}\n' + ''.join(table(k, tables[k]) for k in keys) +
                '<h2>Printing and routing</h2>\n<p>Print top face down, check the window with calipers, line the V notches up with '
                'your centre line and make a test cut in scrap. <a href="./">The full method is here</a>.</p>')
        pages[slug] = (title, desc, heading, main, first)
    links = ''.join(f'<li><a href="{s}.html"><b>{h}</b></a>: {html.escape(d)}</li>\n' for s, n, t, d, h, *_ in PAGES)
    main = (wikis['start'][''].strip() + f'\n<h2>Custom templates</h2>\n{wikis["cu"][""].strip()}\n<h2>Guides by hardware</h2>\n<ul>\n{links}</ul>')
    pages[''] = (INDEX[2], INDEX[3], INDEX[4], main, '')
    return pages


def write(check):
    OUT.mkdir(exist_ok=True)
    stale, dates = [], {}
    for slug, (title, desc, heading, main, first) in build().items():
        path = OUT / (slug + '.html' if slug else 'index.html')
        old = path.read_text(encoding='utf-8') if path.exists() else ''
        was = re.search(r'"dateModified": "([\d-]+)"', old)
        same = was and page(slug, title, desc, heading, main, first, was[1]) == old
        date = was[1] if same else TODAY
        dates[slug] = date
        if not same:
            stale.append(path.name)
            if not check:
                path.write_text(page(slug, title, desc, heading, main, first, date), encoding='utf-8', newline='\r\n')
    if not check:
        urls = [(SITE, max(dates.values()))] + [(SITE + 'guides/' + (s + '.html' if s else ''), d) for s, d in dates.items()]
        (ROOT / 'sitemap.xml').write_text(
            '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
            ''.join(f'<url><loc>{u}</loc><lastmod>{d}</lastmod></url>\n' for u, d in urls) + '</urlset>\n',
            encoding='utf-8', newline='\r\n')
    return stale


def images():
    """A picture of each template, taken from the app itself, and the card shown when the site is shared."""
    (OUT / 'img').mkdir(parents=True, exist_ok=True)
    server = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/'
    codes = {}
    for slug, *_ in PAGES:
        text = (OUT / f'{slug}.html').read_text(encoding='utf-8')
        codes[slug] = re.search(r'class="go" href="\.\./(#\w+)"', text)[1]
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for slug, code in codes.items():
            g = browser.new_page(viewport={'width': 1500, 'height': 700}, color_scheme='light', device_scale_factor=1.5)
            g.goto(url + code)
            g.wait_for_function("!document.getElementById('gen').disabled")
            g.add_style_tag(content='main{display:block}main>section:not(:last-child){display:none}header{display:none}'
                                    'body{height:auto;display:block}main>section{padding:0;border:0;width:900px;height:600px}'
                                    '#view{width:900px;height:600px;min-height:0}#bedwarn{display:none!important}')
            g.wait_for_timeout(300)
            g.click('#gen', force=True) if g.is_visible('#gen') else g.evaluate("document.getElementById('gen').click()")
            g.wait_for_function("!document.getElementById('dl').disabled", timeout=180000)
            g.wait_for_timeout(700)
            at = g.locator('#view').bounding_box()  # the middle of the view, where the template sits
            g.screenshot(path=str(OUT / 'img' / f'{slug}.jpg'), type='jpeg', quality=88,
                         clip={'x': at['x'] + 180, 'y': at['y'] + 120, 'width': 540, 'height': 360})
            g.close()
        card = browser.new_page(viewport={'width': 1200, 'height': 630})
        card.goto(url + 'guides/none')
        card.set_content(f'''<base href="{url}"><body style="margin:0;width:1200px;height:630px;background:#0f2447;color:#fff;font-family:system-ui,Arial,sans-serif;display:flex">
<div style="width:500px;padding:48px;display:flex;flex-direction:column;justify-content:center;gap:24px">
<img src="logo.png" style="width:400px"><div style="font-size:52px;font-weight:700;line-height:1.1">Door hardware router templates</div>
<div style="font-size:28px;color:#9fb4d8">Size it, print it, rout it. Free STL.</div></div>
<div style="flex:1;background:#eef0f3;display:flex;align-items:center"><img src="guides/img/butt-hinge-router-template.jpg" style="width:700px"></div></body>''')
        card.wait_for_load_state('networkidle')
        card.screenshot(path=str(OUT / 'img' / 'social.jpg'), type='jpeg', quality=90)
        browser.close()
    server.shutdown()


if __name__ == '__main__':
    check = '--check' in sys.argv
    stale = write(check)
    if check:
        print('out of date: ' + ', '.join(stale) if stale else 'guides are up to date')
        sys.exit(1 if stale else 0)
    if '--images' in sys.argv:
        images()
    print('written', len(stale), 'changed page(s)')
