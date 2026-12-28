// Share-link format:  #v=1&w=28&h=160&r=14&bk=18&u=in
//
// VERSION RULES (keep every old link working)
// 1. A key's name, meaning and unit never change or get reused. Lengths are mm, bevel is degrees.
// 2. A published VERSIONS table is frozen. Links omit values equal to it.
// 3. New setting: add a new key. Its default in app.js must reproduce the old result.
// 4. Changing a default, or what a key means: add VERSIONS[2] (and a new key if the meaning
//    changed), set LATEST = 2, and convert old values in decode(). Never edit VERSIONS[1].
// 5. A link reproduces settings, not the model: after geometry changes, re-check old presets.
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

export function encode(p, unit, quick) {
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

// Returns null when the hash is not a share link.
export function decode(hash) {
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
