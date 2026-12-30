"""Behaviour checks for things baseline.py does not see: typed zeros, downloads, saved settings, the terms
pop-up, the PDF and the phone layout.

    python tests/behaviour.py        # exits with an error if anything fails
"""
import functools, http.server, pathlib, re, shutil, sys, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent

class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}
    def log_message(self, *a): pass

class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, address): pass

def serve(folder):
    s = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{s.server_port}/'

failed = []
def expect(name, ok, detail=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else detail, flush=True)
    if not ok:
        failed.append(name)

def checked(g):
    g.wait_for_function("['ok','bad','skip'].includes(document.getElementById('audit').className) && !document.getElementById('audit').hidden", timeout=180000)
    return g.get_attribute('#audit', 'class')

def generate(g):
    g.click('#gen')
    g.wait_for_function("!document.getElementById('dl').disabled", timeout=180000)
    return checked(g)

text = lambda g, sel: re.sub(r'\s+', ' ', g.text_content(sel))
URL = serve(ROOT)

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    context = lambda **kw: browser.new_context(accept_downloads=True, viewport={'width': 1440, 'height': 780}, **kw)
    errors = []

    def page(ctx, hash=''):
        g = ctx.new_page()
        g.on('pageerror', lambda e: errors.append(str(e)))
        g.goto(URL + hash)
        if not hash:
            g.select_option('#cat', 'hi')
        return g

    # typed zeros
    g = page(context())
    for field in ('hr', 'hdr'):
        g.fill(f'[name=q_{field}]', '0')
    expect('typed 0 radius is square, cut at bit radius', 'corner radius 6.35' in text(g, '#info'), text(g, '#info'))
    expect('typed 0 radius passes the check', generate(g) == 'ok')
    link = g.url
    again = page(context(), '#' + link.split('#', 1)[1])
    expect('typed 0 radius survives the share link', 'corner radius 6.35' in text(again, '#info'), link)
    old = page(context(), '#v=1&w=28&h=160&r=14&fd=38.1&bk=18&dt=44.45&sh=12.7&eb=44&c=hi&hs=na45&da=44.45&cr=6.35&db=0&lw=32&sg=12.7&ty=face&pl=f1&bv=3&st=t&ta=28.575&tb=69.85&td=38.1&sb=0&lb=57.15&dp=0&fu=n1&pw=44.45&ph=101.6&pb=60.325&pr=b256&bx=256&by=256&ht=hidden&hm=t340&ps=shallow&mw=0&md=0&rd=0&ls=0&ld=0&rr=0&hb=0&hg=12.7&zs=0&zd=0&hp=0&ch=0')  # the long form, as made before short codes
    expect('old long link opens, rr=0 keeps the preset radius', 'corner radius 14' in text(old, '#info'), text(old, '#info'))
    for field in ('hbs', 'hw', 'hl'):
        g.fill(f'[name=q_{field}]', '0')
        expect(f'typed 0 {field} is refused', 'must be above 0' in text(g, '#msg') and g.is_disabled('#gen'), text(g, '#msg'))
        g.fill(f'[name=q_{field}]', '')
        expect(f'cleared {field} uses the preset', not text(g, '#msg'), text(g, '#msg'))

    # the landing page: everything but the category menu is out of reach until one is picked
    g = context().new_page()
    g.on('pageerror', lambda e: errors.append(str(e)))
    g.goto(URL)
    g.wait_for_function("!document.getElementById('dl').disabled", timeout=180000)
    expect('first visit: get started, sample, sidebar locked', g.is_visible('#start') and g.is_visible('#sample') and g.input_value('#cat') == ''
           and g.evaluate("document.getElementById('form').inert && document.querySelector('.actions').inert") and not g.is_visible('#drawing'))
    g.select_option('#cat', 'de')
    expect('picking a category unlocks and shows its wiki', not g.is_visible('#start') and not g.is_visible('#sample') and g.is_visible('[data-wiki=de]')
           and not g.is_visible('[data-wiki=hi]') and not g.evaluate("document.getElementById('form').inert"))
    g.click('#advsum')
    expect('clearance leads Advanced', g.eval_on_selector('#adv input', 'e => e.name') == 'clearance')
    g.click('[data-wiki=de] .tostart'); g.wait_for_selector('#start', state='visible')
    expect('Get started link returns to the landing page', '#' not in g.url)

    # print tolerance changes the model, not the drawings
    ctx = context()
    ctx.add_init_script("localStorage.setItem('dhd-terms','1')")
    g = page(ctx)
    g.select_option('#cat', 'hi'); g.select_option('#type', 'butt')
    shots, stls = [], []
    for tol in ('0.25', '0.1'):
        g.fill('[name=tolerance]', tol)
        shots.append([g.inner_html('#' + k) for k in ('finish', 'drawing', 'section')])
        expect(f'check passes at tolerance {tol}', generate(g) == 'ok')
        with g.expect_download() as d:
            g.click('#dl')
        stls.append(pathlib.Path(d.value.path()).read_bytes())
    expect('tolerance leaves the drawings alone', shots[0] == shots[1])
    expect('tolerance changes the STL', stls[0] != stls[1])
    expect('file name is hardware and mortise size', d.value.suggested_filename == 'butt-hinge_38.1x114.3mm.stl', d.value.suggested_filename)

    # a misplaced fence must be caught
    with tempfile.TemporaryDirectory() as tmp:
        shutil.copytree(ROOT, tmp, dirs_exist_ok=True)
        scad = pathlib.Path(tmp, 'door_template.scad')
        source = scad.read_text()
        scad.write_text(source.replace('fence_face = fence_x + tolerance;', 'fence_face = fence_x + tolerance + 0.8;'))
        bad = context().new_page()
        bad.goto(serve(tmp))
        bad.select_option('#cat', 'st'); bad.select_option('#type', 'dead')
        expect('planted fence error is caught', scad.read_text() != source and generate(bad) == 'bad')

    # form rounding
    g.select_option('#cat', 'st'); g.select_option('#type', 't')
    expect('form and drawing round alike', g.input_value('[name=q_ta]') == '28.58', g.input_value('[name=q_ta]'))

    # terms pop-up, shop settings, links
    ctx = context()
    g = page(ctx)
    generate(g)
    g.click('#dl')
    expect('first download asks to accept terms', g.is_visible('#agree') and g.is_disabled('#agreego'))
    g.click('#agreeno')
    g.click('#dl'); g.check('#agreebox')
    with g.expect_download():
        g.click('#agreego')
    with g.expect_download():
        g.click('#dl')
    expect('asked only once', not g.is_visible('#agree'))
    expect('acceptance is not in the share link', 'terms' not in g.url and 'agree' not in g.url)
    g.evaluate("localStorage.setItem('dhd-terms','0')")
    g.reload(); g.goto(URL); g.select_option('#cat', 'hi'); generate(g); g.click('#dl')
    expect('a new terms version asks again', g.is_visible('#agree'))
    g.click('#agreeno')
    shared = g.url.split('#', 1)[1]
    g.select_option('#units', '25.4'); g.fill('[name=bit_diameter]', '0.25'); g.fill('[name=tolerance]', '0.01')
    g.goto('about:blank'); g.goto(URL)
    expect('shop settings survive a revisit', g.input_value('#units') == '25.4' and g.input_value('[name=bit_diameter]') == '0.25', g.input_value('[name=bit_diameter]'))
    saved = g.evaluate("localStorage.getItem('dhd-shop')")
    g.goto('about:blank'); g.goto(URL + '#' + shared)
    expect('a share link wins over saved settings', g.input_value('#units') == '1' and g.input_value('[name=bit_diameter]') == '12.7')
    expect('a share link saves nothing', g.evaluate("localStorage.getItem('dhd-shop')") == saved)

    # PDF, for a two-step template
    ctx = context()
    ctx.add_init_script("localStorage.setItem('dhd-terms','1')")
    g = page(ctx)
    generate(g)
    before = g.url
    with g.expect_download() as d:
        g.click('#pdf')
    data = pathlib.Path(d.value.path()).read_bytes()
    expect('PDF has both templates', data.startswith(b'%PDF') and data.count(b'Quality check') == 2 and b'deep pocket' in data, len(data))
    expect('PDF leaves the page as it was', g.url == before and not g.is_disabled('#dl'))
    if len(sys.argv) > 1:
        d.value.save_as(sys.argv[1])

    # layout
    g = page(context())
    g.select_option('#cat', 'st'); g.select_option('#type', 't')
    warn = g.locator('#warn').bounding_box()
    expect('corner warning is on screen at 1440x780', warn and warn['y'] + warn['height'] <= 780 and text(g, '#warn') != '', warn)
    phone = browser.new_page(viewport={'width': 390, 'height': 844})
    phone.goto(URL)
    top = lambda sel: phone.locator(sel).bounding_box()['y']
    expect('phone: warnings above Generate', top('.notices') < top('#gen'), (top('.notices'), top('#gen')))
    expect('no page errors', not errors, errors[:3])
    browser.close()

sys.exit(f'{len(failed)} failed: {failed}' if failed else 0)
