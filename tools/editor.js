// Copy a preset, change its figures, check it in the real app, save it. Nothing saved is ever altered.
const $ = id => document.getElementById(id);
const FIRST_ADDED = 48,
  LAST_CODE = 127;
// [key, label, kind]. Kinds: text, mm, mm? (may be blank), flag, or a list of choices
const FIELDS = {
  sizes: [
    ['group', 'Menu group', ['North America', 'UK / metric']],
    ['name', 'Menu name', 'text'],
    ['length', 'Hinge length', 'mm'],
    ['recess', 'Leaf width (UK only)', 'mm?']
  ],
  hinges: [
    ['name', 'Menu name', 'text'],
    ['width', 'Shallow width', 'mm'],
    ['shallow', 'Shallow length', 'mm'],
    ['deep', 'Deep length', 'mm'],
    ['r', 'Shallow radius', 'mm'],
    ['deepR', 'Deep radius', 'mm'],
    ['ds', 'Shallow depth', 'mm'],
    ['dd', 'Deep depth, door', 'mm'],
    ['dj', 'Deep depth, jamb', 'mm'],
    ['min', 'Thinnest door', 'mm'],
    ['sb', 'Backset (blank = centred)', 'mm?']
  ],
  plates: [
    ['type', 'Kind', ['face', 'pull', 'pocket']],
    ['group', 'Menu group', ['North America', 'UK / Europe', 'Lock faceplate']],
    ['name', 'Menu name', 'text'],
    ['width', 'Width', 'mm'],
    ['length', 'Length', 'mm']
  ],
  strikes: [
    ['name', 'Menu name', 'text'],
    ['width', 'Width', 'mm'],
    ['length', 'Length', 'mm'],
    ['open', 'Lip runs past the jamb edge', 'flag'],
    ['uk', 'UK / EU clearances', 'flag'],
    ['pocket', 'Pocket door strike', 'flag']
  ],
  pulls: [
    ['group', 'Menu group', ['North America', 'Slim', 'UK / Europe']],
    ['name', 'Menu name', 'text'],
    ['width', 'Width', 'mm'],
    ['length', 'Length', 'mm']
  ]
};
// the T-strike and full lip take their sizes from the form in the app, so there is nothing to copy
const usable = (table, key) => !(table === 'strikes' && (key === 't' || key === 'lip'));

let data, canUndo, probe, ready = null;

async function api(path, body) {
  const res = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `The editor server refused (${res.status}).`);
  return json;
}
const say = (text, kind = '') => {
  $('status').textContent = text;
  $('status').className = kind;
};
const until = async (test, ms = 120000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 200))) {
    const value = test();
    if (value) return value;
  }
  throw new Error('The app took too long to answer.');
};
async function frame(el, url) {
  el.src = 'about:blank';
  await new Promise(r => (el.onload = r));
  el.src = url;
  await new Promise(r => (el.onload = r));
  return el.contentWindow;
}
async function readProbe() {
  const w = await frame($('probe'), 'probe.html');
  return until(() => w.probe, 10000);
}

async function start() {
  await api('/api/draft', null);
  ({ data, canUndo } = await api('/api/data'));
  probe = await readProbe();
  $('undo').disabled = !canUndo;
  $('slots').textContent = `${LAST_CODE - FIRST_ADDED + 1 - data.codes.length} code numbers left (a hidden hinge uses 2).`;
  listPresets();
}

function listPresets(selected) {
  const table = $('table').value;
  $('from').replaceChildren(
    ...Object.entries(probe.tables[table])
      .filter(([key]) => usable(table, key))
      .map(([key, row]) => {
        const old = data.replaced[table]?.[key] ? ' (replaced)' : '';
        return new Option(`${row.group ? row.group + ': ' : ''}${row.name}${old}`, key, false, key === selected);
      })
  );
  showFields();
}

function showFields() {
  const table = $('table').value,
    row = probe.tables[table][$('from').value];
  $('fields').replaceChildren(
    ...FIELDS[table].map(([key, label, kind]) => {
      const wrap = document.createElement('label');
      wrap.append(label);
      let input;
      if (Array.isArray(kind)) {
        input = document.createElement('select');
        input.append(...kind.map(v => new Option(v, v, false, v === row[key])));
      } else {
        input = document.createElement('input');
        input.type = kind === 'flag' ? 'checkbox' : kind === 'text' ? 'text' : 'number';
        input.step = 'any';
        if (kind === 'flag') input.checked = !!row[key];
        else input.value = row[key] ?? '';
      }
      input.name = key;
      wrap.append(input);
      return wrap;
    })
  );
  stale();
}

// any edit means the preview no longer shows what would be saved
function stale() {
  ready = null;
  $('save').disabled = true;
}

function readEntry() {
  const table = $('table').value,
    entry = {};
  for (const [key, label, kind] of FIELDS[table]) {
    const input = $('fields').querySelector(`[name="${key}"]`); // form.elements.length is something else
    if (kind === 'flag') {
      if (input.checked) entry[key] = true;
      else if (key === 'open') entry[key] = false;
      continue;
    }
    const text = input.value.trim();
    if (kind === 'mm' || kind === 'mm?') {
      if (!text && kind === 'mm?') continue;
      if (!(+text > 0 && +text <= 1000)) throw new Error(`${label} must be a number above 0.`);
      entry[key] = +text;
    } else {
      if (!text) throw new Error(`${label} is empty.`);
      if (/[<>&\\]/.test(text)) throw new Error(`${label} cannot contain < > & or \\.`);
      entry[key] = text;
    }
  }
  if (table === 'sizes') {
    if (entry.group === 'UK / metric' && !entry.recess) throw new Error('A UK hinge needs its leaf width.');
    if (entry.group !== 'UK / metric') delete entry.recess;
  }
  if (table === 'hinges' && (entry.r > entry.width / 2 || entry.deepR > entry.width / 2))
    throw new Error('A radius cannot be more than half the width.');
  const from = $('from').value;
  if (table === 'strikes') entry.like = probe.tables.strikes[from].like || from;
  return { table, from, entry };
}

// the saved data plus this one preset
function withEntry({ table, from, entry }, replace) {
  const next = structuredClone(data),
    key = `u${next.codes.length + 1}`,
    sels = {
      sizes: [{ cat: 'hi', htype: 'butt', size: key }],
      hinges: ['shallow', 'deep'].map(pocket => ({ cat: 'hi', htype: 'hidden', hmodel: key, pocket })),
      plates: [{ cat: 'de', plate: key }],
      strikes: [{ cat: 'st', strike: key }],
      pulls: [{ cat: 'fp', pull: key }]
    }[table];
  if (FIRST_ADDED + next.codes.length + sels.length - 1 > LAST_CODE) throw new Error('No code numbers are left. Ask for a new code version.');
  next[table][key] = entry;
  next.codes.push(...sels);
  if (replace) {
    if (data.replaced[table]?.[from]) throw new Error('That one is already replaced. Start from the current preset.');
    (next.replaced[table] ||= {})[from] = key;
  }
  return { next, key, sels };
}

async function preview() {
  stale();
  const made = readEntry(),
    replace = $('f').elements.mode.value === 'replace',
    { next, key, sels } = withEntry(made, replace);
  // same figures as a preset already in the menu is almost always a slip
  const figures = row => JSON.stringify(FIELDS[made.table].filter(f => f[2] !== 'text').map(f => row[f[0]] || 0));
  const twin = Object.entries(probe.tables[made.table]).find(
    ([k, row]) => usable(made.table, k) && !data.replaced[made.table]?.[k] && figures(row) === figures(made.entry)
  );
  if (twin) throw new Error(`Every figure matches "${twin[1].name}". Change something first.`);
  say('Loading the app…');
  await api('/api/draft', next);
  const fresh = await readProbe(),
    // the new numbers are the last ones
    pins = Object.fromEntries(Object.entries(fresh.pins()).slice(-sels.length));
  const app = await frame($('view'), `/index.html${Object.keys(pins)[0]}`),
    el = id => app.document.getElementById(id);
  await until(() => app.document.querySelector('#form input, #form select'), 20000);
  await new Promise(r => setTimeout(r, 500));
  const blocked = el('msg').textContent;
  if (blocked) throw new Error(`The app will not build this: ${blocked}`);
  say('Building the STL and checking it against the drawing…');
  if (el('dl').disabled && !el('gen').disabled) el('gen').click();
  const state = await until(() => {
    if (el('msg').textContent) return 'failed';
    const audit = el('audit');
    return !audit.hidden && ['ok', 'bad', 'skip'].includes(audit.className) && audit.className;
  });
  if (state !== 'ok') throw new Error(el('msg').textContent || el('audit').innerText);
  ready = { data: next, pins, key, table: made.table };
  $('save').disabled = false;
  const warning = el('bedwarn').hidden ? '' : `\nNote: ${el('bedwarn').innerText}`;
  say(`Check passed. Look over the drawings, compare them with the hardware, then Save.${warning}`, 'ok');
}

const act = job => async () => {
  try {
    await job();
  } catch (e) {
    say(e.message, 'bad');
  }
};
$('preview').onclick = act(async () => {
  $('preview').disabled = true;
  try {
    await preview();
  } finally {
    $('preview').disabled = false;
  }
});
$('save').onclick = act(async () => {
  const { data: next, pins, key, table } = ready;
  await api('/api/save', { data: next, pins });
  await start();
  listPresets(key);
  $('table').value = table;
  say(`Saved. Code ${Object.keys(pins).join(' and ')}.\nCommit and push in GitHub Desktop to publish it.`, 'ok');
});
$('undo').onclick = act(async () => {
  if (!confirm('Undo the last save? Do this only if you have not pushed it: a shared link to it would stop working.')) return;
  await api('/api/undo', {});
  await start();
  say('Last save undone.', 'ok');
});
$('table').onchange = () => listPresets();
$('from').onchange = showFields;
$('fields').oninput = stale;
document.querySelectorAll('[name=mode]').forEach(r => (r.onchange = stale));
act(start)();
