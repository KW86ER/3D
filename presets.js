import { DATA } from './presets-data.js';

// Butt hinge data (mm). New sizes go in through the preset editor (presets-data.js).
export const SIZES = {
  na35: { group: 'North America', name: '3-1/2"', length: 88.9 },
  na4: { group: 'North America', name: '4"', length: 101.6 },
  na45: { group: 'North America', name: '4-1/2"', length: 114.3 },
  na5: { group: 'North America', name: '5"', length: 127 },
  uk75: { group: 'UK / metric', name: '75 × 50', length: 75, recess: 22 },
  uk100: { group: 'UK / metric', name: '100 × 75', length: 100, recess: 32 },
  uk102: { group: 'UK / metric', name: '102 × 76', length: 102, recess: 32 }
};
export const RULES = { na: { backset: 6.35, jamb: 1.5875 }, uk: { jamb: 2 } };
export const CORNERS = [
  [0, 'Square (chisel after)'],
  [6.35, '1/4"'],
  [15.875, '5/8"']
];
export const START = {
  cat: '',
  printer: 'b256',
  bed_x: 256,
  bed_y: 256,
  size: 'na45',
  door: 44.45,
  corner: 6.35,
  back: 0,
  recess: 32,
  stop: 12.7,
  type: 'face',
  plate: 'f1',
  bevel: 3,
  strike: 't',
  ta: 28.575,
  tb: 69.85,
  td: 38.1 /* T-strike A, B, D */,
  lb: 57.15 /* full lip height */,
  depth: 0 /* full lip depth, 0 = backset + LIP_BEHIND */,
  sb: 0 /* strike backset, 0 = half the door */,
  pull: 'n1',
  pw: 44.45,
  ph: 101.6,
  pb: 60.325 /* flush pull size, width, length, backset */,
  chisel: 0 /* T-strike: rout the lip narrow and chisel it to size */,
  htype: 'butt',
  hmodel: 't340',
  pocket: 'shallow',
  hw: 0,
  hdw: 0,
  hl: 0,
  hd: 0,
  hr: 0,
  hdr: 0,
  hbs: 0,
  hds: 0,
  hdd: 0,
  hsp: 0 /* story backer, hidden hinge */,
  hstop: 12.7 /* hidden hinge; 0 = the hinge's own figure, or no stop step */
};
// Hidden hinges (mm). Two pockets: a long shallow one for the plates, a short deep one for the body.
// ds = shallow depth, dd = deep depth in the door, dj = deep depth in the jamb, min = thinnest door.
export const HINGES = {
  t340: {
    name: '28 × 160 mm',
    width: 28,
    shallow: 160,
    deep: 131,
    r: 14,
    deepR: 14,
    ds: 10,
    dd: 34,
    dj: 32,
    min: 38,
    sb: 4 /* door or jamb face to the near side of the mortise; none = centred */
  },
  s218: {
    name: '28.6 × 117.5 mm',
    width: 28.575,
    shallow: 117.475,
    deep: 61.91,
    r: 14.2875,
    deepR: 6.35,
    ds: 10.319,
    dd: 42.069,
    dj: 42.069,
    min: 44.45,
    sb: 6.35
  }
};
// Mortise lock on the door edge (common US case): shallow pocket for the faceplate, deep one for the lock case.
// Depth 4" suits a 2-3/4" lock backset (3-3/4" for 2-1/2").
export const LOCK = {
  name: 'Mortise lock',
  width: 31.75,
  deepWidth: 22.225,
  shallow: 203.2,
  deep: 161.925,
  r: 0,
  deepR: 0,
  ds: 6.35,
  dd: 101.6,
  dj: 101.6,
  min: 44.45
};
export const isLock = q => q.cat === 'de' && q.type === 'mortise';
export const isTwoStep = q => isLock(q) || (q.cat === 'hi' && q.htype === 'hidden');
// your own figures, cleared when you change what you are routing
export const NO_OVERRIDES = { hw: 0, hdw: 0, hl: 0, hd: 0, hr: 0, hdr: 0, hbs: 0, hds: 0, hdd: 0 };
export const pockets = q => {
  const s = isLock(q) ? LOCK : HINGES[q.hmodel] || HINGES.t340;
  // your figures: 0 = use the preset, -1 = you typed 0 (a square corner; refused for sizes)
  const mine = (v, preset) => (v > 0 ? v : preset),
    radius = (v, preset) => (v < 0 ? 0 : v || preset);
  return {
    ...s,
    width: mine(q.hw, s.width),
    deepWidth: mine(q.hdw, s.deepWidth || s.width),
    shallow: mine(q.hl, s.shallow),
    deep: mine(q.hd, s.deep),
    r: radius(q.hr, s.r),
    deepR: radius(q.hdr, s.deepR),
    ds: mine(q.hds, s.ds),
    dd: mine(q.hdd, s.dd),
    dj: mine(q.hdd, s.dj)
  };
};
// Schlage 10-026 full lip: 1-5/8" wide less a 1-1/8" lip leaves this much plate behind the screw centres
export const LIP_BEHIND = 12.7;
// Door edge bevel presets (degrees). Positive leans the fence in, for the face that meets the edge at less than 90°.
export const BEVEL = { face: 3, pull: 0, pocket: 0, mortise: 0 }; // pocket doors have square edges
const END_CLAMP = 65; // most we leave beyond each end of the mortise for clamps (mm)

// Printer plate sizes (mm), maker's nominal build area
export const PRINTERS = Object.fromEntries(
  [
    ['bmini', 'Bambu Lab', 'A1 mini', 180, 180],
    ['b256', 'Bambu Lab', 'A1 / P1S / P2S / X1C', 256, 256],
    ['bh2d', 'Bambu Lab', 'H2D', 325, 320],
    ['bh2s', 'Bambu Lab', 'H2S', 340, 320],
    ['pmk4', 'Prusa', 'MK4S', 250, 210],
    ['pcore', 'Prusa', 'CORE One+', 250, 220],
    ['pcorel', 'Prusa', 'CORE One L', 300, 300],
    ['pxl', 'Prusa', 'XL', 360, 360],
    ['cender', 'Creality', 'Ender-3 V3 / K1C', 220, 220],
    ['ck2', 'Creality', 'K2', 260, 260],
    ['ck2pro', 'Creality', 'K2 Pro', 300, 300],
    ['ck2plus', 'Creality', 'K2 Plus', 350, 350],
    ['en4', 'Elegoo', 'Neptune 4 / 4 Pro', 225, 225],
    ['ecc', 'Elegoo', 'Centauri Carbon', 256, 256],
    ['en4plus', 'Elegoo', 'Neptune 4 Plus', 320, 320],
    ['en4max', 'Elegoo', 'Neptune 4 Max', 420, 420],
    ['ak3', 'Anycubic', 'Kobra 3', 250, 250]
  ].map(([k, brand, name, x, y]) => [k, { brand, name, x, y }])
);

// End length for clamps: as long as the plate allows, between `min` and END_CLAMP
export const bedEnd = (q, p, length, min) => {
  const o = (p.bush_diameter - p.bit_diameter) / 2 + p.tolerance;
  return Math.max(min, Math.min(END_CLAMP, Math.floor((Math.max(q.bed_x, q.bed_y) - 4 - length) / 2 - o)));
};

// Door edge plates (mm), centred on the door edge. All fit a 256 mm printer bed.
export const EDGE_TYPES = { face: 'Faceplate', pull: 'Edge pull', pocket: 'Pocket door lock', mortise: 'Mortise lock' };
export const PLATES = {
  k1: { type: 'pocket', group: 'Lock faceplate', name: '1" × 5-1/4"', width: 25.4, length: 133.35 },
  k2: { type: 'pocket', group: 'Lock faceplate', name: '25 × 155 mm', width: 25, length: 155 },
  k3: { type: 'pocket', group: 'Lock faceplate', name: '26 × 174 mm', width: 26, length: 174 },
  k4: { type: 'pocket', group: 'Lock faceplate', name: '7/8" × 8-1/16"', width: 22.225, length: 204.7875 },
  f1: { type: 'face', group: 'North America', name: '1" × 2-1/4"', width: 25.4, length: 57.15 },
  f2: { type: 'face', group: 'North America', name: '1-1/8" × 2-1/4"', width: 28.575, length: 57.15 },
  f3: { type: 'face', group: 'UK / Europe', name: '25 × 57 mm', width: 25, length: 57 },
  p1: { type: 'pull', group: 'North America', name: '3/4" × 3-7/8"', width: 19.05, length: 98.425 },
  p2: { type: 'pull', group: 'North America', name: '3/4" × 4"', width: 19.05, length: 101.6 },
  p3: { type: 'pull', group: 'North America', name: '1" × 4-1/2"', width: 25.4, length: 114.3 }
};
export const EDGE_CORNERS = [
  [0, 'Square (chisel after)'],
  [6.35, '1/4"'],
  [-1, 'Full round']
];

// Jamb strikes (mm). The screw centres sit at the backset: jamb edge (door face side) to screw line,
// half the door thickness unless overridden. width = main body, centred on the screws; length = along the jamb.
// The full lip is set by its depth alone: jamb edge to the back of the plate.
// open = the lip runs out past the jamb edge. neck = length of the narrower T-strike lip section.
export const STRIKES = {
  t: { name: 'T-strike', open: true }, // body width, height and lip height are quick inputs (ta, tb, td)
  lip: { name: 'Full lip', open: true }, // height and depth are quick inputs
  dead: { name: 'Deadbolt', width: 28.575, length: 69.85, open: false },
  uk: { name: 'UK / EU latch', width: 25, length: 57, open: true, uk: true },
  // pocket door strikes: closed plates on a split jamb with a stop both sides; listed by plate size
  pk1: { name: 'Pocket 1-1/8" × 2-1/4"', width: 28.575, length: 57.15, open: false, pocket: true },
  pk2: { name: 'Pocket 1-1/16" × 2-1/2"', width: 26.9875, length: 63.5, open: false, pocket: true },
  pk3: { name: 'Pocket 1" × 4-1/2"', width: 25.4, length: 114.3, open: false, pocket: true },
  pk4: { name: 'Pocket 25 × 110 mm', width: 25, length: 110, open: false, pocket: true }
};

// Flush pulls (mm): outline of the plate on the door face. Over about 210 mm won't fit a 256 mm bed.
export const PULLS = {
  n1: { group: 'North America', name: '1-3/4" × 4"', width: 44.45, length: 101.6 },
  n2: { group: 'North America', name: '1-3/4" × 6"', width: 44.45, length: 152.4 },
  n3: { group: 'North America', name: '2" × 4-1/4"', width: 50.8, length: 107.95 },
  n4: { group: 'North America', name: '2-1/4" × 6"', width: 57.15, length: 152.4 },
  s1: { group: 'Slim', name: '35 × 190 mm', width: 35, length: 190 },
  s2: { group: 'Slim', name: '36 × 170 mm', width: 36, length: 170 },
  e1: { group: 'UK / Europe', name: '40 × 120 mm', width: 40, length: 120 },
  e2: { group: 'UK / Europe', name: '50 × 120 mm', width: 50, length: 120 },
  e3: { group: 'UK / Europe', name: '50 × 150 mm', width: 50, length: 150 }
};

// Presets added with the editor. A replaced preset stays here so its links still open, but leaves the menu.
for (const [name, table] of Object.entries({ sizes: SIZES, hinges: HINGES, plates: PLATES, strikes: STRIKES, pulls: PULLS })) {
  const rows = { ...table, ...DATA[name] },
    after = Object.fromEntries(Object.entries(DATA.replaced[name] || {})), // old key -> its replacement
    moved = new Set(Object.values(after)),
    place = key => {
      table[key] = rows[key];
      if (after[key]) place(after[key]); // a replacement sits where the old one was
    };
  Object.keys(table).forEach(key => delete table[key]);
  Object.keys(rows).filter(key => !moved.has(key)).forEach(place);
}
export const shown = (name, key, selected) => key === selected || !DATA.replaced[name]?.[key];
// the preset that has taken this one's place (itself if none)
export const current = (name, key) => {
  for (let i = 0; i < 99 && DATA.replaced[name]?.[key]; i++) key = DATA.replaced[name][key];
  return key;
};

// Turn the quick answers into template settings
// backset of a hidden hinge: yours, else the hinge's, else centred in the door
export const setback = (q, p) => {
  const h = pockets(q);
  return (q.hbs > 0 && q.hbs) || h.sb || q.door / 2 - h.width / 2 - (p.clearance || 0);
};
// Turns the short answers (q) into template settings (p), one branch per kind of hardware.
// A new template type needs: a branch here, its inputs in buildForm, and a finished-mortise drawing.
export function apply(q, p) {
  p.double_stop = false;
  if (isTwoStep(q)) {
    const h = pockets(q),
      deep = q.pocket === 'deep',
      length = deep ? h.deep : h.shallow,
      width = deep ? h.deepWidth : h.width,
      stop = !isLock(q) && q.hstop > 0;
    Object.assign(p, {
      width,
      height: length,
      inside_radius: Math.min(deep ? h.deepR : h.r, width / 2) || 0.001,
      r_top_far: 0,
      r_bottom_far: 0,
      r_top_fence: 0,
      r_bottom_fence: 0,
      back_set: setback(q, p) + h.width / 2 + (p.clearance || 0),
      story_pole: !isLock(q) && !!q.hsp,
      open_fence: false,
      dados: false,
      face_screws: true,
      fence_screws: true,
      fence_bevel: 0,
      // both templates come out the same length, so the second drops onto the first one's screw holes
      end_face: bedEnd(q, p, h.shallow, isLock(q) ? 20 : 30) + (h.shallow - length) / 2,
      screw_x: 0,
      jamb_clearance: RULES.na.jamb,
      step_pos: stop ? q.door : 0,
      rabbet_depth: stop ? q.hstop : 0,
      neck: 0,
      neck_depth: 0
    });
    if (!isLock(q)) p.fence_depth = 38.1; // 1.5in like the other hinges, and matches a 1x2
    return;
  }
  if (q.cat === 'de') {
    const s = PLATES[q.plate];
    Object.assign(p, {
      width: s.width,
      height: s.length,
      inside_radius: q.corner < 0 ? s.width / 2 : q.corner || 0.001,
      r_top_far: 0,
      r_bottom_far: 0,
      r_top_fence: 0,
      r_bottom_fence: 0,
      back_set: q.door / 2,
      story_pole: false,
      open_fence: false,
      dados: false,
      face_screws: false,
      fence_screws: false /* would mark the door face */,
      fence_bevel: q.bevel,
      end_face: bedEnd(q, p, s.length, 20),
      screw_x: 0,
      step_pos: 0,
      rabbet_depth: 0,
      neck: 0,
      neck_depth: 0
    });
    return;
  }
  if (q.cat === 'fp') {
    Object.assign(p, {
      width: q.pw,
      height: q.ph,
      inside_radius: q.corner < 0 ? q.pw / 2 : q.corner || 0.001,
      r_top_far: 0,
      r_bottom_far: 0,
      r_top_fence: 0,
      r_bottom_fence: 0,
      back_set: q.pb,
      story_pole: false,
      open_fence: false,
      dados: true /* clamp grooves */,
      face_screws: false,
      fence_screws: true,
      fence_bevel: 0,
      end_face: bedEnd(q, p, q.ph, 25),
      screw_x: 0,
      step_pos: 0,
      rabbet_depth: 0,
      neck: 0,
      neck_depth: 0
    });
    return;
  }
  if (q.cat === 'st') {
    const s =
        q.strike === 't'
          ? { ...STRIKES.t, width: q.ta, length: q.tb, neck: q.td }
          : q.strike === 'lip'
            ? { ...STRIKES.lip, length: q.lb, reach: q.depth || (q.sb || q.door / 2) + LIP_BEHIND }
            : STRIKES[q.strike],
      rule = s.uk ? RULES.uk : RULES.na,
      jamb = q.stop > 0,
      split = jamb && !!s.pocket;
    const min = p.bit_diameter / 2,
      over = min + 0.5;
    const sb = q.sb || q.door / 2;
    const reach = s.reach ?? sb + s.width / 2; // far side of the mortise, from the jamb edge
    const back_set = s.open ? (reach - over) / 2 : sb;
    const depth = sb - s.width / 2,
      neck = s.neck && depth > 0.01;
    Object.assign(p, {
      width: s.open ? reach + over : s.width,
      height: s.length,
      inside_radius: q.corner || 0.001,
      r_top_far: 0,
      r_bottom_far: 0,
      r_top_fence: s.open ? min : 0,
      r_bottom_fence: s.open ? min : 0,
      back_set,
      story_pole: s.open,
      open_fence: s.open,
      jamb_clearance: rule.jamb,
      dados: false,
      face_screws: true,
      fence_screws: true,
      fence_depth: 38.1,
      screw_x: back_set - sb,
      step_pos: jamb ? q.door : 0,
      rabbet_depth: jamb ? q.stop : 0,
      // narrowed by the bushing-to-bit gap each side, so the rounding stops at the finished lip line
      neck: neck ? s.neck - (q.chisel ? 2 * ((p.bush_diameter - p.bit_diameter) / 2 + p.tolerance) : 0) : 0,
      neck_depth: neck ? depth : 0
    });
    // the two stops locate the template, so it needs no fence
    if (split) Object.assign(p, { double_stop: true, fence_depth: 0, fence_screws: false, screw_x: 0 });
    return;
  }
  const s = SIZES[q.size],
    uk = !!s.recess,
    rule = uk ? RULES.uk : RULES.na;
  const width = uk ? q.recess : q.door - (q.back || rule.backset);
  const min = p.bit_diameter / 2,
    over = min + 0.5,
    jamb = q.stop > 0;
  const r = q.corner || 0.001,
    cut = width + over,
    back_set = (width - over) / 2;
  Object.assign(p, {
    width: cut,
    height: s.length,
    inside_radius: r,
    r_top_far: 0,
    r_bottom_far: 0,
    r_top_fence: min,
    r_bottom_fence: min,
    back_set,
    story_pole: true,
    open_fence: true,
    jamb_clearance: rule.jamb,
    dados: false,
    face_screws: true,
    fence_screws: true,
    fence_depth: 38.1 /* matches a 1x2 */,
    screw_x: back_set - q.door / 2,
    step_pos: jamb ? q.door : 0,
    rabbet_depth: jamb ? q.stop : 0,
    neck: 0,
    neck_depth: 0
  });
  return { A: q.door, B: s.length, C: width, D: q.door - width, E: q.door - width + rule.jamb, F: r, uk };
}
