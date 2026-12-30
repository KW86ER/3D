"""Preset editor server. Run preset-editor.bat (or python tools/editor.py). Only this computer can reach it.

It serves the app, lets the editor page preview an unsaved preset in it, and writes two files:
presets-data.js (the presets) and tests/codes.json (pins what each new code builds).
"""
import functools, http.server, json, pathlib, sys, webbrowser

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA, PINS = ROOT / 'presets-data.js', ROOT / 'tests' / 'codes.json'
BACKUP = ROOT / 'tools' / 'backup.json'
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8001
HEADER = ('// Presets made with the preset editor (preset-editor.bat). The editor rewrites this file.\n'
          '// Entries are only ever added: a code on a saved link must keep building the same template.\n')
TABLES = ('sizes', 'hinges', 'plates', 'strikes', 'pulls')
draft = None  # data being previewed, not yet saved

def source(data):
    return HEADER + 'export const DATA = ' + json.dumps(data, indent=1, ensure_ascii=False) + ';\n'

def load():
    text = DATA.read_text(encoding='utf-8')
    return json.loads(text[text.index('export const DATA = ') + 20:text.rindex(';')])

def write(path, text):
    part = path.with_suffix(path.suffix + '.part')
    part.write_text(text, encoding='utf-8', newline='\r\n')
    part.replace(path)

def only_adds(old, new):
    """Nothing already saved may change or disappear."""
    for table in TABLES:
        for key, row in old[table].items():
            if new[table].get(key) != row:
                return f'{table} {key} was changed or removed'
    for table, pairs in old['replaced'].items():
        for key, value in pairs.items():
            if new['replaced'].get(table, {}).get(key) != value:
                return f'replacement of {table} {key} was changed'
    if new['codes'][:len(old['codes'])] != old['codes']:
        return 'code numbers were moved'
    return None

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def local(self):
        return self.headers.get('Host') in (f'localhost:{PORT}', f'127.0.0.1:{PORT}')

    def reply(self, status, body, kind='application/json'):
        raw = body.encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', kind + '; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if not self.local():
            return self.reply(403, '{}')
        path = self.path.split('?')[0].split('#')[0]
        if path == '/presets-data.js' and draft is not None:
            return self.reply(200, source(draft), 'text/javascript')
        if path == '/api/data':
            return self.reply(200, json.dumps({'data': load(), 'canUndo': BACKUP.exists()}))
        super().do_GET()

    def do_POST(self):
        global draft
        # a web page elsewhere cannot send JSON here without permission, which is never given
        if not self.local() or self.headers.get('Content-Type') != 'application/json':
            return self.reply(403, '{}')
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])) or 'null')
        try:
            if self.path == '/api/draft':
                draft = body
            elif self.path == '/api/save':
                old = load()
                problem = only_adds(old, body['data'])
                if problem:
                    return self.reply(409, json.dumps({'error': problem}))
                pins = PINS.read_text(encoding='utf-8')
                BACKUP.write_text(json.dumps({'data': old, 'pins': pins}), encoding='utf-8')
                merged = {**json.loads(pins), **body['pins']}
                write(DATA, source(body['data']))
                write(PINS, json.dumps(merged, indent=1, sort_keys=True) + '\n')
                draft = None
            elif self.path == '/api/undo':
                saved = json.loads(BACKUP.read_text(encoding='utf-8'))
                write(DATA, source(saved['data']))
                write(PINS, saved['pins'])
                BACKUP.unlink()
                draft = None
            else:
                return self.reply(404, '{}')
        except (OSError, ValueError, KeyError) as error:
            return self.reply(500, json.dumps({'error': str(error)}))
        self.reply(200, '{}')

if __name__ == '__main__':
    handler = functools.partial(Handler, directory=str(ROOT))
    with http.server.ThreadingHTTPServer(('127.0.0.1', PORT), handler) as server:
        print(f'Preset editor on http://localhost:{PORT}/tools/editor.html\nClose this window to stop it.')
        if len(sys.argv) <= 1:
            webbrowser.open(f'http://localhost:{PORT}/tools/editor.html')
        server.serve_forever()
