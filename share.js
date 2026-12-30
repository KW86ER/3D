// Share links are a short code: 3 characters for a stock preset, about 6 more per changed value.
// The code holds the preset's number and only what differs from that preset.
//
// CODE RULES (a printed or saved code must always build the same template)
// 1. PRESETS, FIELD_IDS and PRINTER_IDS are append-only. Never reorder, remove or reuse an entry.
// 2. A code means "this preset, plus these changes". So changing START, a preset size, apply() or
//    VERSIONS[1] changes what existing codes build. tests/codes.py fails when that happens: add the
//    corrected size as a new preset, or a new code version, instead.
// 3. Lengths are mm, bevel is degrees.
// Bits: version(1) inch(1) changed(1) preset(7), then field(7)+value per change, then field 0 to end.
// The end marker is what makes a cut-off code detectable. A version bit of 1 is reserved for a new format.
// The long form (#v=1&w=28&...) is no longer written but still opens.
import { START, SIZES, PULLS, PLATES, BEVEL, STRIKES, PRINTERS, apply, isLock, isTwoStep } from './presets.js';
import { DATA } from './presets-data.js';

export const LATEST = 1;

const KEYS = {
  w: 'width',
  h: 'height',
  r: 'inside_radius',
  t: 'template_thick',
  fd: 'fence_depth',
  bk: 'back_set',
  bit: 'bit_diameter',
  bush: 'bush_diameter',
  fs: 'face_screws',
  vs: 'fence_screws',
  fb: 'fence_bevel',
  bd: 'template_face',
  pt: 'tolerance',
  mc: 'clearance',
  sx: 'screw_x',
  ds: 'dados',
  ra: 'r_top_far',
  rb: 'r_top_fence',
  rc: 'r_bottom_fence',
  rd: 'r_bottom_far',
  dt: 'step_pos',
  sh: 'rabbet_depth',
  so: 'ledge_width',
  tl: 'template_length',
  jc: 'jamb_clearance',
  sp: 'story_pole',
  sw: 'story_width',
  of: 'open_fence',
  eb: 'end_face',
  nk: 'neck',
  nd: 'neck_depth',
  tw: 'double_stop'
};

export const VERSIONS = {
  1: Object.freeze({
    width: 76.2,
    height: 152.4,
    inside_radius: 15.875,
    template_thick: 19.05,
    fence_depth: 44.45,
    back_set: 76.2,
    bit_diameter: 12.7,
    bush_diameter: 15.875,
    face_screws: true,
    fence_screws: true,
    fence_bevel: 0,
    template_face: 38.1,
    tolerance: 0.25,
    dados: false,
    r_top_far: 0,
    r_top_fence: 0,
    r_bottom_fence: 0,
    r_bottom_far: 0,
    step_pos: 0,
    rabbet_depth: 0,
    ledge_width: 25,
    template_length: 0,
    jamb_clearance: 1.5875,
    clearance: 0,
    screw_x: 0,
    story_pole: false,
    story_width: 19.05,
    open_fence: false,
    end_face: 0,
    neck: 0,
    neck_depth: 0,
    double_stop: false
  })
};

const round = n => +n.toFixed(4);

// In a pocket field -1 means the user typed 0: 0 itself is "use the preset".
export const QUICK = {
  c: 'cat',
  hs: 'size',
  da: 'door',
  cr: 'corner',
  db: 'back',
  lw: 'recess',
  sg: 'stop',
  ty: 'type',
  pl: 'plate',
  bv: 'bevel',
  st: 'strike',
  ta: 'ta',
  tb: 'tb',
  td: 'td',
  sb: 'sb',
  lb: 'lb',
  dp: 'depth',
  fu: 'pull',
  pw: 'pw',
  ph: 'ph',
  pb: 'pb',
  pr: 'printer',
  bx: 'bed_x',
  by: 'bed_y',
  ht: 'htype',
  hm: 'hmodel',
  ps: 'pocket',
  mw: 'hw',
  md: 'hdw',
  rd: 'hdr',
  ls: 'hl',
  ld: 'hd',
  rr: 'hr',
  hb: 'hbs',
  hg: 'hstop',
  zs: 'hds',
  zd: 'hdd',
  hp: 'hsp',
  ch: 'chisel'
};

function encodeLong(p, unit, quick) {
  const base = VERSIONS[LATEST],
    q = new URLSearchParams({ v: LATEST });
  for (const [key, name] of Object.entries(KEYS)) {
    const val = p[name];
    if (typeof val === 'boolean') {
      if (val !== base[name]) q.set(key, val ? 1 : 0);
    } else if (round(val) !== round(base[name])) q.set(key, round(val));
  }
  if (unit !== 1) q.set('u', 'in');
  if (quick.cat)
    for (const [key, name] of Object.entries(QUICK))
      q.set(key, typeof quick[name] === 'number' ? round(quick[name]) : quick[name]);
  return '#' + q;
}

// ---- short codes ----------------------------------------------------------------------------------
// Append only. The position in the list is the number stored in the code.
export const PRESETS = [
  ...['na35', 'na4', 'na45', 'na5', 'uk75', 'uk100', 'uk102'].map(size => ({ cat: 'hi', htype: 'butt', size })),
  ...['t340', 's218'].flatMap(hmodel => ['shallow', 'deep'].map(pocket => ({ cat: 'hi', htype: 'hidden', hmodel, pocket }))),
  ...['shallow', 'deep'].map(pocket => ({ cat: 'de', type: 'mortise', pocket })),
  ...['k1', 'k2', 'k3', 'k4', 'f1', 'f2', 'f3', 'p1', 'p2', 'p3'].map(plate => ({ cat: 'de', plate })),
  ...['t', 'lip', 'dead', 'uk', 'pk1', 'pk2', 'pk3', 'pk4'].map(strike => ({ cat: 'st', strike })),
  ...['n1', 'n2', 'n3', 'n4', 's1', 's2', 'e1', 'e2', 'e3', 'custom'].map(pull => ({ cat: 'fp', pull })),
  { cat: 'cu' }
];
// Presets from the editor are numbered from 48, so built-in ones can still be added without moving them.
export const FIRST_ADDED = 48;
DATA.codes.forEach((sel, i) => (PRESETS[FIRST_ADDED + i] = sel));
// Append only. Template settings are written as p.name, quick answers as their own name.
const FIELD_IDS = [
  ...['door', 'corner', 'back', 'recess', 'stop', 'bevel', 'ta', 'tb', 'td', 'sb', 'lb', 'depth', 'pw', 'ph', 'pb'],
  ...['printer', 'bed_x', 'bed_y', 'hw', 'hdw', 'hl', 'hd', 'hr', 'hdr', 'hbs', 'hstop', 'hds', 'hdd', 'hsp', 'chisel'],
  ...['width', 'height', 'inside_radius', 'template_thick', 'fence_depth', 'back_set', 'bit_diameter', 'bush_diameter'],
  ...['face_screws', 'fence_screws', 'fence_bevel', 'template_face', 'tolerance', 'clearance', 'screw_x', 'dados'],
  ...['r_top_far', 'r_top_fence', 'r_bottom_fence', 'r_bottom_far', 'step_pos', 'rabbet_depth', 'ledge_width'],
  ...['template_length', 'jamb_clearance', 'story_pole', 'story_width', 'open_fence', 'end_face', 'neck', 'neck_depth'],
  'double_stop'
].map((name, i) => (i < 30 ? name : 'p.' + name));
const PRINTER_IDS = [
  ...['custom', 'bmini', 'b256', 'bh2d', 'bh2s', 'pmk4', 'pcore', 'pcorel', 'pxl', 'cender', 'ck2', 'ck2pro', 'ck2plus'],
  ...['en4', 'ecc', 'en4plus', 'en4max', 'ak3']
];
// quick answers that only one kind of hardware reads: leftovers from another category are not stored
const ONLY = {
  hi: ['back', 'recess'],
  de: ['bevel'],
  st: ['ta', 'tb', 'td', 'sb', 'lb', 'depth', 'chisel'],
  fp: ['pw', 'ph', 'pb'],
  two: ['hw', 'hdw', 'hl', 'hd', 'hr', 'hdr', 'hbs', 'hstop', 'hds', 'hdd', 'hsp']
};
const unused = (name, q) =>
  Object.entries(ONLY).some(([k, list]) => list.includes(name)) &&
  !(ONLY[q.cat] || []).includes(name) &&
  !(isTwoStep(q) && ONLY.two.includes(name));

const presetOf = q => PRESETS.findIndex(s => s && Object.entries(s).every(([k, v]) => q[k] === v));

// the quick answers as the form has them right after choosing this preset
function stock(sel) {
  const q = { ...START, ...sel };
  if (q.plate && sel.plate) q.type = PLATES[q.plate].type;
  if (q.cat === 'hi' && SIZES[q.size].recess) q.recess = SIZES[q.size].recess;
  if (PULLS[sel.pull]) Object.assign(q, { pw: PULLS[sel.pull].width, ph: PULLS[sel.pull].length });
  if (q.cat === 'de') q.bevel = BEVEL[q.type];
  if (isLock(q) || (q.cat === 'de' && q.type === 'pocket')) q.corner = q.type === 'pocket' ? 0 : START.corner;
  if (q.cat === 'fp' || (q.cat === 'st' && (q.strike === 't' || STRIKES[q.strike].pocket))) q.corner = 0;
  return q;
}
const setPrinter = q => {
  const s = PRINTERS[q.printer];
  if (s) Object.assign(q, { bed_x: s.x, bed_y: s.y });
};
// template settings for quick answers q, with your own template values on top
function settings(q, own) {
  const p = { ...VERSIONS[1], ...own };
  if (q.cat !== 'cu') apply(q, p);
  else {
    // the same steps as makeBlank() in app.js
    apply({ ...q, cat: 'fp', corner: 0 }, p);
    Object.assign(p, { width: 0, height: 0, inside_radius: START.corner, dados: false });
  }
  return Object.assign(p, own);
}

// the code of preset number id, exactly as choosing it from the menus gives it
export function stockCode(id) {
  const q = stock(PRESETS[id]);
  return encode(settings(q, {}), 1, q);
}

// Crockford base32: no I, L, O or U, so a code can be read off a jig
const DIGITS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SCALES = [1, 100, 64 / 25.4 /* 1/64 inch */, 10000];
const checkDigit = text => [...text].reduce((sum, c, i) => (sum + DIGITS.indexOf(c) * (2 * i + 1)) % 32, 0);

export function encode(p, unit, quick) {
  const id = presetOf(quick);
  if (id < 0) return quick.cat ? encodeLong(p, unit, quick) : '#';
  let bits = '';
  const put = (n, width) => (bits += n.toString(2).padStart(width, '0'));
  const q0 = stock(PRESETS[id]),
    own = {};
  const changes = [];
  if (quick.printer !== q0.printer) changes.push(['printer', quick.printer]);
  Object.assign(q0, { printer: quick.printer });
  setPrinter(q0);
  for (const name of FIELD_IDS.slice(0, 30)) {
    if (name === 'printer' || unused(name, quick)) continue;
    if (round(quick[name]) !== round(q0[name])) changes.push([name, quick[name]]);
    q0[name] = quick[name];
  }
  // template settings: keep only what the preset would not work out by itself
  const names = Object.values(KEYS),
    differs = (a, b) => (typeof a === 'boolean' ? a !== b : round(a) !== round(b));
  let again = true;
  while (again) {
    const base = settings(q0, own);
    again = false;
    for (const name of names)
      if (!(name in own) && differs(p[name], base[name])) {
        own[name] = typeof p[name] === 'boolean' ? p[name] : round(p[name]);
        again = true;
      }
  }
  // drop anything that now follows from the rest (the backset follows from the bit and bushing, and so on)
  const same = () => {
    const base = settings(q0, own);
    return names.every(name => !differs(p[name], base[name]));
  };
  for (const name of Object.keys(own).reverse()) {
    const value = own[name];
    delete own[name];
    if (!same()) own[name] = value;
  }
  for (const [name, value] of Object.entries(own)) changes.push(['p.' + name, value]);
  for (const [name, value] of changes) {
    put(FIELD_IDS.indexOf(name) + 1, 7); // 0 marks the end
    if (name === 'printer') put(PRINTER_IDS.indexOf(value), 6);
    else if (typeof value === 'boolean') put(value ? 1 : 0, 1);
    else {
      const v = round(value);
      let scale = SCALES.findIndex(s => round(Math.round(v * s) / s) === v);
      if (scale < 0) scale = 3;
      const n = Math.round(Math.abs(v) * SCALES[scale]);
      put(scale, 2);
      put(v < 0 ? 1 : 0, 1);
      put(n.toString(2).length, 5);
      put(n, n.toString(2).length);
    }
  }
  const changed = changes.length > 0;
  bits = `0${unit === 1 ? 0 : 1}${changed ? 1 : 0}${id.toString(2).padStart(7, '0')}` + bits + (changed ? '0000000' : '');
  let text = '';
  for (let i = 0; i < bits.length; i += 5) text += DIGITS[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return '#' + text + DIGITS[checkDigit(text)];
}

const BAD_CODE = {
  quick: { cat: '' },
  values: { ...VERSIONS[1] },
  unit: 1,
  warning: 'This link is not a valid code. Check it was copied in full.'
};

function decodeShort(text) {
  const body = text.slice(0, -1);
  if (checkDigit(body) !== DIGITS.indexOf(text.slice(-1))) return BAD_CODE;
  const bits = [...body].map(c => DIGITS.indexOf(c).toString(2).padStart(5, '0')).join('');
  let at = 0;
  const take = width => {
    if (at + width > bits.length) throw new Error('short');
    return parseInt(bits.slice(at, (at += width)), 2);
  };
  try {
    const version = take(1),
      unit = take(1) ? 25.4 : 1,
      changed = take(1),
      sel = PRESETS[take(7)];
    if (version || !sel) return BAD_CODE;
    const q = stock(sel),
      own = {};
    while (changed) {
      const index = take(7); // runs out, and is refused, if the code was cut off
      if (!index) break;
      const full = FIELD_IDS[index - 1];
      if (!full) return BAD_CODE;
      const mine = full.startsWith('p.'),
        name = mine ? full.slice(2) : full;
      if (name === 'printer') {
        q.printer = PRINTER_IDS[take(6)];
        setPrinter(q);
      } else if (mine && typeof VERSIONS[1][name] === 'boolean') own[name] = take(1) === 1;
      else {
        const scale = SCALES[take(2)],
          sign = take(1) ? -1 : 1,
          value = round((sign * take(take(5))) / scale);
        if (Math.abs(value) > 1000) return BAD_CODE;
        (mine ? own : q)[name] = value;
      }
    }
    if (!/^0{0,4}$/.test(bits.slice(at))) return BAD_CODE;
    const p = settings(q, own),
      values = Object.fromEntries(Object.keys(VERSIONS[1]).map(k => [k, p[k]]));
    return { quick: q, values, unit, warning: '' };
  } catch {
    return BAD_CODE;
  }
}

// Returns null when the hash is not a share link.
export function decode(hash) {
  // capitals and digits only, so page anchors such as #terms are not read as codes
  const short = /^#([0-9A-HJKMNP-TV-Z]+)$/.exec(hash);
  if (short) return decodeShort(short[1]);
  const q = new URLSearchParams(hash.replace(/^#/, ''));
  if (!q.has('v')) return null;
  const version = Number(q.get('v')),
    problems = [];
  const values = { ...(VERSIONS[version] || VERSIONS[LATEST]) };
  if (!VERSIONS[version]) problems.push('This link is from a different version of the app.');
  for (const [key, text] of q) {
    if (key === 'v' || key === 'u' || QUICK[key]) continue;
    const name = KEYS[key],
      isFlag = name && typeof values[name] === 'boolean';
    const n = Number(text),
      ok = name && text !== '' && (isFlag ? n === 0 || n === 1 : Number.isFinite(n) && Math.abs(n) <= 1000);
    if (ok) values[name] = isFlag ? n === 1 : n;
    else problems.push(`Ignored "${key}".`);
  }
  const quick = {};
  for (const [key, name] of Object.entries(QUICK))
    if (q.has(key))
      quick[name] = ['cat', 'size', 'type', 'plate', 'strike', 'pull', 'printer', 'htype', 'hmodel', 'pocket'].includes(name)
        ? q.get(key)
        : Number(q.get(key));
  return {
    quick,
    values,
    unit: q.get('u') === 'in' ? 25.4 : 1,
    warning: problems.length ? problems.join(' ') + ' Check every dimension.' : ''
  };
}
