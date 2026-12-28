"""Short link codes must never change meaning, and must reopen exactly what was on screen.

    python tests/codes.py            # check
    python tests/codes.py record     # only after ADDING presets or cases; existing codes must not change
"""
import functools, http.server, json, pathlib, re, sys, threading
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
PIN = HERE / 'codes.json'

class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}
    def log_message(self, *a): pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(HERE.parent)))
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{server.server_port}'
errors, failed = [], []

def check(ok, label):
    if not ok:
        failed.append(label)
        print('FAIL', label)

def screen(page):
    # 1.75in is 44.449999999999996 until it has been through a link: compare to 6 places
    tidy = lambda t: re.sub(r'\d+\.\d+', lambda m: str(round(float(m[0]), 6)), t)
    return [tidy(page.inner_html('#' + k)) for k in ('finish', 'drawing', 'section')] + [page.inner_text('#info'), page.inner_text('#msg')]

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    def fresh(hash=''):
        context = browser.new_context(viewport={'width': 1400, 'height': 1000})
        page = context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(URL + '/' + hash)
        page.wait_for_selector('#form input, #form select', state='attached')
        page.wait_for_timeout(300 if hash else 1500)
        return page

    g = fresh()
    # 1. every preset has a code, and it expands to the same settings as when it was recorded
    stock = g.evaluate("""async () => {
        const s = await import('./share.js'), pre = await import('./presets.js');
        const out = {};
        for (const sel of s.PRESETS) {
            const q = { ...pre.START, ...sel };
            if (sel.plate) q.type = pre.PLATES[sel.plate].type;
            const p = { ...s.VERSIONS[1] };
            if (q.cat !== 'cu') pre.apply(q, p);
            const code = s.encode(p, 1, q);
            out[code] = { preset: Object.values(sel).join('.'), ...s.decode(code) };
        }
        const listed = (key, value) => s.PRESETS.some(x => x[key] === value);
        const missing = [['size', pre.SIZES], ['hmodel', pre.HINGES], ['plate', pre.PLATES], ['strike', pre.STRIKES], ['pull', pre.PULLS]]
            .flatMap(([key, table]) => Object.keys(table).filter(v => !listed(key, v)).map(v => key + ':' + v));
        return { out, missing };
    }""")
    check(not stock['missing'], f"presets with no code number: {stock['missing']}")
    codes = stock['out']
    for code, row in codes.items():
        check(not row['warning'], f'{row["preset"]} {code} {row["warning"]}')
    if sys.argv[1:] == ['record']:
        PIN.write_text(json.dumps(codes, indent=1, sort_keys=True) + '\n')
        print('recorded', len(codes), 'codes')
    else:
        for code, row in json.loads(PIN.read_text()).items():
            now = g.evaluate("async c => (await import('./share.js')).decode(c)", code)
            check(all(now[k] == row[k] for k in ('quick', 'values', 'unit', 'warning')), f'code {code} ({row["preset"]}) changed meaning')

    # 2. what is on screen reopens the same from its address
    def roundtrip(label):
        g.wait_for_timeout(300)  # let the address bar catch up with the last keystroke
        link = g.url.split('#', 1)[1]
        print('opening', label, '#' + link, flush=True)
        other = fresh('#' + link)
        # corner numbers only show while Advanced is open: match the two windows
        advanced = g.evaluate("!!document.getElementById('adv')?.open")
        other.evaluate("o => { const a = document.getElementById('adv'); if (a) a.open = o }", advanced)
        other.wait_for_timeout(300)
        a, b = screen(g), screen(other)
        same = a == b
        for x, y in zip(a, b):
            if x != y:
                i = next((i for i in range(min(len(x), len(y))) if x[i] != y[i]), min(len(x), len(y)))
                print('  shown   :', x[max(i - 60, 0):i + 60].replace('\n', ' '), '\n  reopened:', y[max(i - 60, 0):i + 60].replace('\n', ' '))
                break
        check(same, f'{label}: #{link} reopens differently')
        other.context.close()
        print(label, '#' + link, 'ok' if same else '')

    options = lambda sel: g.eval_on_selector_all(sel + ' option', 'os => os.map(o => o.value)')
    def type_in(name, value):
        box = g.locator(f'#form [name="{name}"], #shop [name="{name}"]').first
        if box.count() and box.is_visible():
            box.fill(str(value))
    pick = g.select_option
    for cat in [c for c in options('#cat') if c]:
        pick('#cat', cat)
        kinds = options('#type') if g.is_visible('#type') else ['']
        for kind in kinds:
            pick('#cat', cat)
            if kind:
                pick('#type', kind)
            roundtrip(f'{cat} {kind}')
            for name, value in (('q_door', 41.275), ('q_hr', 0), ('q_back', 7.3), ('bit_diameter', 9.525),
                                ('bush_diameter', 12), ('tolerance', 0.1), ('q_corner', None)):
                if value is not None:
                    type_in(name, value)
            roundtrip(f'{cat} {kind} edited')
            g.evaluate("document.getElementById('adv') && (document.getElementById('adv').open = true)")
            type_in('template_thick', 18)
            type_in('template_face', 45.5)
            roundtrip(f'{cat} {kind} advanced')
    pick('#cat', 'hi')
    pick('#units', '25.4')
    type_in('q_door', 1.75)
    roundtrip('inches')
    link_edited = g.url.split('#', 1)[1]

    # 3. damaged codes are refused, and old long links still open
    code = next(iter(codes))[1:]
    wrong = code[:-1] + ('0' if code[-1] != '0' else '1')
    long = link_edited
    cut = [long[:n] for n in range(1, len(long))]  # a link cut off anywhere
    for bad in (wrong, code[:-1], 'ZZZZZZ', *cut):
        result = g.evaluate("async c => (await import('./share.js')).decode(c)", '#' + bad)
        check(result and 'not a valid code' in result['warning'], f'bad code #{bad} accepted')
    old = g.evaluate("async () => (await import('./share.js')).decode('#v=1&w=28&h=160&r=14&bk=18')")
    check(old['values']['width'] == 28, 'old long link')
    browser.close()

check(not errors, f'page errors: {errors[:3]}')
print(f'{len(failed)} failed')
sys.exit(1 if failed else 0)
