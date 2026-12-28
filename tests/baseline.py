"""Regression test: proves a code change did not alter what the app produces.

For every preset it records the three drawings, the info text, the share link, the CAM check result
and the STL bytes, as short hashes in baseline.json.

    pip install playwright && playwright install chromium
    python tests/baseline.py record    # before a change you expect to alter output (then commit the json)
    python tests/baseline.py           # compare the current code with baseline.json

After an intended output change, compare first, check that only the expected entries differ, then record.
Takes several minutes. An optional second argument writes the results to that file instead of baseline.json.
"""
import functools, hashlib, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
mode = sys.argv[1] if len(sys.argv) > 1 else 'compare'
target = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / 'baseline.json'

class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}
    def log_message(self, *a): pass

class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, address): pass  # the browser drops connections when it closes

server = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(HERE.parent)))
threading.Thread(target=server.serve_forever, daemon=True).start()
short = lambda data: hashlib.sha256(data if isinstance(data, bytes) else data.encode()).hexdigest()[:12]
results, errors = {}, []

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    g = browser.new_page(viewport={'width': 1400, 'height': 1000}, accept_downloads=True)
    g.add_init_script("localStorage.setItem('dhd-terms', '1')")  # downloads ask for this once
    g.on('pageerror', lambda e: errors.append(str(e)))
    g.goto(f'http://127.0.0.1:{server.server_port}')

    def run(tag):
        row = {k: short(g.inner_html('#' + k)) for k in ('finish', 'drawing', 'section')}
        row['info'] = short(g.inner_text('#info'))
        if g.is_disabled('#gen'):
            row['blocked'] = g.inner_text('#msg')
        else:
            g.click('#gen')
            g.wait_for_function("!document.getElementById('dl').disabled", timeout=180000)
            if g.is_visible('#finish'):  # a blank has no mortise, so no check
                g.wait_for_function("['ok','bad','skip'].includes(document.getElementById('audit').className) && !document.getElementById('audit').hidden", timeout=180000)
                row['check'] = g.get_attribute('#audit', 'class')
            with g.expect_download() as download:
                g.click('#dl')
            row['stl'] = short(pathlib.Path(download.value.path()).read_bytes())
        row['link'] = short(g.url.split('#', 1)[-1])
        results[tag] = row
        print(tag, row.get('check', row.get('blocked', '-')), flush=True)

    options = lambda sel: g.eval_on_selector_all(sel + ' option', 'os => os.map(o => o.value)')
    pick = g.select_option
    pick('#cat', 'hi'); pick('#type', 'butt')
    for size in options('[name=q_size]'):
        pick('[name=q_size]', size)
        for corner in options('[name=q_corner]'):
            pick('[name=q_corner]', corner); run(f'butt {size} r{corner}')
    pick('#type', 'hidden')
    for hinge in options('[name=q_hmodel]'):
        pick('[name=q_hmodel]', hinge); run(f'hidden {hinge}')
        g.click('#steps [data-step=deep]'); run(f'hidden {hinge} deep'); g.click('#steps [data-step=shallow]')
        g.check('[name=q_hsp]'); run(f'hidden {hinge} backer'); g.uncheck('[name=q_hsp]')
        g.fill('[name=q_hstop]', '0'); run(f'hidden {hinge} nostop'); g.fill('[name=q_hstop]', '12.7')
    pick('#cat', 'de')
    for kind in options('#type'):
        pick('#type', kind)
        if kind == 'mortise':
            run('mortise lock'); continue
        for plate in options('[name=q_plate]'):
            pick('[name=q_plate]', plate); run(f'edge {kind} {plate}')
        pick('[name=q_corner]', '0'); run(f'edge {kind} square')
        pick('[name=q_corner]', '-1'); run(f'edge {kind} round')
    pick('#cat', 'st')
    for kind in options('#type'):
        pick('#type', kind); run(f'jamb {kind}')
    pick('#type', 't'); g.click('#lipfix'); run('jamb t chisel'); g.click('#lipfix')
    pick('#cat', 'fp')
    for size in options('[name=q_pull]'):
        if size != 'custom':
            pick('[name=q_pull]', size); run(f'pull {size}')
    pick('[name=q_corner]', '-1'); run('pull round')
    pick('#cat', 'cu'); run('custom blank')
    pick('#units', '25.4'); pick('#cat', 'st'); run('inch strike')
    browser.close()

if errors:
    sys.exit(f'Page errors: {errors[:3]}')
if mode == 'record' or len(sys.argv) > 2:
    target.write_text(json.dumps(results, indent=1) + '\n')
    print(f'Recorded {len(results)} cases to {target}')
if mode != 'record':
    old = json.loads((HERE / 'baseline.json').read_text())
    diff = {t: sorted(k for k in {*old.get(t, {}), *results.get(t, {})} if old.get(t, {}).get(k) != results.get(t, {}).get(k))
            for t in {*old, *results} if old.get(t) != results.get(t)}
    bad = [t for t, r in results.items() if r.get('check') not in (None, 'ok')]
    print(f'{len(results)} cases, {len(diff)} differ, {len(bad)} fail the CAM check')
    for t, keys in sorted(diff.items()):
        print('  ', t, keys)
    sys.exit(1 if diff or bad else 0)
