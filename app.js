// Door Machining Template Generator: the page logic. See DEVELOPER.md for the overview.
//   q  the short answers in the main form (hinge size, door thickness ...)
//   p  every template setting the OpenSCAD model receives, in mm
// presets.js turns q into p; Advanced inputs then edit p directly. Drawings are made here from p,
// the STL is made from p by door_template.scad, and audit.js checks one against the other.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { STLLoader } from './vendor/STLLoader.js';
import { encode, decode } from './share.js';
import { track } from './analytics.js';
import {
  SIZES,
  CORNERS,
  START,
  PLATES,
  EDGE_TYPES,
  EDGE_CORNERS,
  BEVEL,
  STRIKES,
  LIP_BEHIND,
  PULLS,
  shown,
  current,
  PRINTERS,
  HINGES,
  bedEnd,
  pockets,
  setback,
  isLock,
  isTwoStep,
  NO_OVERRIDES,
  apply
} from './presets.js';
import { auditSource, auditResult, sameHoles, outsideCorners } from './audit.js';
import { logEvent, live } from './log.js';
import { svgImage, makePdf } from './pdf.js';

const FIELDS = [
  ['width', 'Mortise width', 76.2],
  ['height', 'Mortise length', 152.4],
  ['inside_radius', 'Mortise corner radius', 15.875],
  ['template_thick', 'Template thickness', 19.05],
  ['fence_depth', 'Fence depth', 44.45],
  ['back_set', 'Fence to mortise centre', 76.2],
  ['bit_diameter', 'Bit diameter', 12.7],
  ['bush_diameter', 'Bushing diameter', 15.875],
  ['fence_bevel', 'Fence bevel (°)', 0],
  ['template_face', 'Template border', 38.1],
  ['tolerance', 'Print tolerance', 0.25],
  ['clearance', 'Mortise clearance', 0],
  ['screw_x', 'Top screw offset', 0],
  ['face_screws', 'Top screw holes', true],
  ['fence_screws', 'Fence screw holes', true],
  ['dados', 'Clamp slots', false],
  ['r_top_far', 'Corner 1', 0],
  ['r_top_fence', 'Corner 2 (fence side)', 0],
  ['r_bottom_fence', 'Corner 3 (fence side)', 0],
  ['r_bottom_far', 'Corner 4', 0],
  ['step_pos', 'Door thickness', 0],
  ['jamb_clearance', 'Jamb clearance', 1.5875],
  ['rabbet_depth', 'Stop height', 0],
  ['ledge_width', 'Stop overhang', 25],
  ['story_pole', 'Story backer', false],
  ['story_width', 'Story backer width', 19.05],
  ['open_fence', 'Open window to fence', false],
  ['end_face', 'End length past mortise', 0],
  ['template_length', 'Template length', 0]
];
const SIMPLE = ['width', 'height', 'inside_radius', 'template_thick', 'fence_depth', 'back_set', 'bit_diameter', 'bush_diameter'];
const SHOP = ['bit_diameter', 'bush_diameter', 'tolerance'];
const ADVANCED = FIELDS.filter(f => !SHOP.includes(f[0]) && !SIMPLE.includes(f[0]));
let q = { ...START },
  m = null; // quick answers and lettered measurements
let base = null; // values the current preset produced, to count user overrides
const isPreset = () => ['hi', 'de', 'st', 'fp'].includes(q.cat);
const isHidden = () => isTwoStep(q); // two templates: hidden hinge or mortise lock
const changed = f => {
  const was = base ? base[f[0]] : f[2];
  return typeof was === 'number' ? Math.abs(p[f[0]] - was) > 0.001 : p[f[0]] !== was;
};
// door edge asks for these up front, so they are not repeated under Advanced
const asked = k => q.cat === 'de' && ['fence_bevel', 'template_length'].includes(k);
// two-pocket templates take these per pocket up front; a single Advanced value could not serve both
const PER_POCKET = [
  'width',
  'height',
  'inside_radius',
  'back_set',
  'r_top_far',
  'r_top_fence',
  'r_bottom_far',
  'r_bottom_fence',
  'step_pos',
  'rabbet_depth',
  'end_face'
];
const extras = () =>
  FIELDS.filter(
    f =>
      !SHOP.includes(f[0]) &&
      !(
        p.double_stop && ['fence_depth', 'fence_screws', 'fence_bevel', 'story_pole', 'story_width', 'open_fence'].includes(f[0])
      ) &&
      !asked(f[0]) &&
      !(isHidden() && PER_POCKET.includes(f[0])) &&
      !(isHidden() && !isLock(q) && ['story_pole', 'open_fence'].includes(f[0])) &&
      (isPreset() || !SIMPLE.includes(f[0]))
  );
const overridden = () =>
  isPreset() && base
    ? extras()
        .filter(changed)
        .map(f => f[0])
    : [];
// which template settings each main control works out, so an Advanced change to one can be traced back
function drives(k) {
  if (!isPreset() || isHidden()) return [];
  const R = ['inside_radius', ...RADII],
    side = ['width', 'back_set', 'screw_x'];
  return (
    ({
      de: { plate: ['width', 'height', 'end_face'], corner: R, door: ['back_set', 'step_pos'] },
      fp: { pull: ['width', 'height', 'end_face'], pw: ['width'], ph: ['height', 'end_face'], corner: R, pb: ['back_set'] },
      st: {
        ta: ['width'],
        tb: ['height'],
        lb: ['height'],
        depth: side,
        sb: ['back_set', 'screw_x'],
        door: ['back_set', 'screw_x', 'step_pos'],
        stop: ['rabbet_depth', 'step_pos']
      },
      hi: {
        size: ['height', 'end_face'],
        corner: R,
        door: [...side, 'step_pos'],
        back: side,
        recess: side,
        stop: ['rabbet_depth', 'step_pos']
      }
    }[q.cat] || {})[k] || []
  );
}
// shade a main control that Advanced has taken over, and the Advanced value doing it
function shade() {
  const over = overridden();
  let any = false;
  for (const el of $('form').querySelectorAll('input, select')) {
    const main = el.name.startsWith('q_'),
      on = main ? drives(el.name.slice(2)).some(x => over.includes(x)) : over.includes(el.name);
    el.closest('label')?.classList.toggle('over', on);
    any ||= main && on;
  }
  if ($('overnote')) $('overnote').hidden = !any;
}
// door edge shows the preset length until you type your own
function showLength() {
  const depth = $('form').elements.q_depth; // show what a blank depth works out to
  if (depth) depth.placeholder = show((q.sb || q.door / 2) + LIP_BEHIND);
  const t = q.cat === 'de' && $('form').elements.template_length;
  if (t && document.activeElement !== t) t.value = show(p.template_length || 2 * derive(true).half);
}
// hold-down and fence choices: preset defaults that a later quick or shop change must not undo
const KEEP = ['dados', 'face_screws', 'fence_screws', 'fence_depth', 'story_pole', 'open_fence', 'fence_bevel', 'end_face'];
function usePreset(keep = []) {
  if (!isPreset()) {
    base = null;
    return;
  }
  // the hidden hinge has its own story backer switch up front
  if (isHidden() && !isLock(q)) keep = keep.filter(k => !['story_pole', 'open_fence'].includes(k));
  const saved = keep.map(k => [k, p[k]]),
    was = p.double_stop;
  apply(q, p);
  base = { ...p };
  // a fence setting must not carry into or out of a split jamb template
  saved.forEach(([k, v]) => {
    if (!((was || p.double_stop) && ['fence_depth', 'fence_screws'].includes(k))) p[k] = v;
  });
}
// C is measured from the door face (fence) to the closed side of the mortise
const measure = () => {
  const A = p.step_pos || q.door,
    C = p.back_set + p.width / 2;
  return { A, B: p.height, C, D: A - C - p.clearance, F: radius('r_top_far') };
};
// show preset-calculated values in the Advanced inputs without rebuilding the form
function refresh() {
  for (const [k] of FIELDS) {
    const el = $('form').elements[k] || $('shop').querySelector(`[name=${k}]`);
    if (!el) continue;
    if (el.type === 'checkbox') el.checked = p[k];
    else el.value = AUTO.includes(k) && !p[k] ? '' : DEG.includes(k) ? p[k] : show(p[k]);
  }
}
const RADII = ['r_top_far', 'r_top_fence', 'r_bottom_far', 'r_bottom_fence'];
const AUTO = ['step_pos', 'end_face', 'template_length', ...RADII];
const HINTS = {
  end_face: 'Room for clamps. Blank = same as the template border.',
  template_length: 'Blank = automatic. Use the same length to reuse screw holes.',
  step_pos: 'Leave blank for automatic size.',
  open_fence: 'Lets the bit travel past the door edge into the story backer. Requires the story backer.',
  rabbet_depth: 'For jambs only. 0 = no stop step. Requires clamp slots off.'
};
const $ = id => document.getElementById(id);
const p = Object.fromEntries(FIELDS.map(f => [f[0], f[2]]));
Object.assign(p, { screw_diameter: 4.5, head_diameter: 9 }); // #8 flat head wood screw (mm)
// set only by presets, no inputs of their own
const HIDDEN = { neck: 0, neck_depth: 0, double_stop: false };
Object.assign(p, HIDDEN);
let unit = 1,
  stl = null,
  worker = null;
const show = mm => {
  const k = unit === 1 ? 100 : 1e4;
  return Math.round((mm / unit) * k + 1e-6) / k; // 28.575 reads 28.58, the same as the drawing
};
const DEG = ['fence_bevel'],
  SIGNED = ['fence_bevel', 'screw_x'];

function buildForm() {
  const field = ([k, name]) =>
    (({
      face_screws: '<h3>Hold-down</h3>',
      r_top_far: '<h3>Corner radii</h3>',
      step_pos: '<h3>Jamb settings</h3>',
      story_pole: '<h3>Story backer</h3>',
      template_length: '<h3>Screw hole reuse</h3>'
    })[k] || '') +
    (typeof p[k] === 'boolean'
      ? `<label>${name}<input type="checkbox" name="${k}" ${p[k] ? 'checked' : ''}></label>`
      : `<label>${name}<input type="number" step="any" name="${k}" value="${AUTO.includes(k) && !p[k] ? '' : DEG.includes(k) ? p[k] : show(p[k])}" ${AUTO.includes(k) ? 'placeholder="auto"' : ''}></label>`) +
    (k === 'template_length'
      ? `<button type="button" id="lockLen">${p[k] ? 'Unlock length' : 'Lock current length'}</button><br>`
      : '') +
    (HINTS[k] ? `<small>${HINTS[k]}</small>` : '');
  const open = $('adv')?.open;
  const preset = isPreset(),
    uk = !!SIZES[q.size].recess;
  const num = (k, name, v) =>
    `<label>${name}<input type="number" step="any" name="q_${k}" value="${v ? show(v) : ''}" ${['back', 'sb', 'depth'].includes(k) ? 'placeholder="auto"' : ''}></label>`;
  const opts = (list, cur) =>
    list.map(([v, t]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${t}</option>`).join('');
  const plates = Object.entries(PLATES).filter(e => e[1].type === q.type && shown('plates', e[0], q.plate));
  const edgeQuick = () =>
    `<label>Plate size<select name="q_plate">${[...new Set(plates.map(e => e[1].group))]
      .map(
        g =>
          `<optgroup label="${g}">${opts(
            plates.filter(e => e[1].group === g).map(([k, v]) => [k, v.name.replaceAll('"', '&quot;')]),
            q.plate
          )}</optgroup>`
      )
      .join('')}</select></label>` +
    num('door', 'Door thickness', q.door) +
    `<label>Corners<select name="q_corner">${opts(EDGE_CORNERS, q.corner)}</select></label>` +
    `<label>Edge bevel (°)<input type="number" step="any" name="q_bevel" value="${q.bevel}"></label><small>Positive = fence on the high side, negative = low side, 0 = square.</small>` +
    `<label>Template length<input type="number" step="any" name="template_length"></label><small>Clear it to return to the preset length.</small>`;
  const hingeQuick = () =>
    `<label>Hinge size<select name="q_size">${['North America', 'UK / metric']
      .map(
        g =>
          `<optgroup label="${g}">${opts(
            Object.entries(SIZES)
              .filter(e => e[1].group === g && shown('sizes', e[0], q.size))
              .map(([k, v]) => [k, v.name]),
            q.size
          )}</optgroup>`
      )
      .join('')}</select></label>` +
    num('door', 'Door thickness', q.door) +
    `<label>Corners<select name="q_corner">${opts(CORNERS, q.corner)}</select></label>` +
    (uk
      ? num('recess', 'Width', q.recess)
      : num('back', 'Backset', q.back) +
        `<small>Stop-side door face to the mortise, usually ${unit === 1 ? '6.35 mm' : '1/4"'}. A jamb gets ${unit === 1 ? '1.59 mm' : '1/16"'} more from the stop.</small>`) +
    `<label>Stop height<input type="number" step="any" name="q_stop" value="${show(q.stop)}"></label><small>0 = door only, no stop step.</small>`;
  const strikeQuick = () =>
    (q.strike === 't' ? num('ta', 'Body width', q.ta) + num('tb', 'Height', q.tb) + num('td', 'Lip height', q.td) : '') +
    (q.strike === 'lip'
      ? num('lb', 'Height', q.lb) +
        num('depth', 'Depth', q.depth) +
        '<small>Jamb edge to back of plate. Blank = backset + 1/2".</small>'
      : '') +
    num('door', 'Door thickness', q.door) +
    num('sb', 'Backset', q.sb) +
    '<small>Jamb edge to screw centres. Blank = half the door.</small>' +
    `<label>Corners<select name="q_corner">${opts(CORNERS, q.corner)}</select></label>` +
    `<label>Stop height<input type="number" step="any" name="q_stop" value="${show(q.stop)}"></label><small>${STRIKES[q.strike].pocket ? 'Split jamb: a step over each stop. 0 = flat jamb, with a fence.' : '0 = no stop step.'}</small>`;
  const pullQuick = () =>
    `<label>Size<select name="q_pull">${['North America', 'Slim', 'UK / Europe']
      .map(
        g =>
          `<optgroup label="${g}">${opts(
            Object.entries(PULLS)
              .filter(e => e[1].group === g && shown('pulls', e[0], q.pull))
              .map(([k, v]) => [k, v.name.replaceAll('"', '&quot;')]),
            q.pull
          )}</optgroup>`
      )
      .join('')}${opts([['custom', 'Custom']], q.pull)}</select></label>` +
    num('pw', 'Width', q.pw) +
    num('ph', 'Length', q.ph) +
    `<label>Corners<select name="q_corner">${opts(EDGE_CORNERS, q.corner)}</select></label>` +
    num('pb', 'Backset', q.pb) +
    '<small>Door edge to the centre of the pull.</small>';
  const h = pockets(q);
  const hiddenQuick = () =>
    `<label>Plate size<select name="q_hmodel">${opts(
      Object.entries(HINGES)
        .filter(e => shown('hinges', e[0], q.hmodel))
        .map(([k, v]) => [k, v.name]),
      q.hmodel
    )}</select></label>` +
    num('door', 'Door thickness', q.door) +
    num('hbs', 'Backset', setback(q, p)) +
    '<small>Door or jamb face to the near side of the mortise.</small>' +
    num('hw', 'Shallow width', h.width) +
    num('hl', 'Shallow length', h.shallow) +
    num('hr', 'Shallow radius', h.r) +
    num('hdw', 'Deep width', h.deepWidth) +
    num('hd', 'Deep length', h.deep) +
    num('hdr', 'Deep radius', h.deepR) +
    '<small>Filled in from the hinge. Check them against the hinge in your hand.</small>' +
    num('hstop', 'Stop height', q.hstop) +
    '<small>Blank or 0 = no stop step.</small>' +
    `<label>Story backer<input type="checkbox" name="q_hsp" ${q.hsp ? 'checked' : ''}></label><small>Screw several templates to one story pole.</small>`;
  const lockQuick = () =>
    '<small>Starts from a 1-1/4" × 8" faceplate. Change any figure to suit your lock.</small>' +
    num('door', 'Door thickness', q.door) +
    num('hbs', 'Faceplate to face', setback(q, p)) +
    '<small>Door face to the near side of the faceplate.</small>' +
    num('hw', 'Faceplate width', h.width) +
    num('hl', 'Faceplate length', h.shallow) +
    num('hds', 'Faceplate depth', h.ds) +
    num('hr', 'Faceplate radius', h.r) +
    num('hdw', 'Case width', h.deepWidth) +
    num('hd', 'Case length', h.deep) +
    num('hdd', 'Case depth', h.dd) +
    num('hdr', 'Case radius', h.deepR) +
    '<small>Radius 0 = square. Case depth: 4" suits a 2-3/4" lock backset, 3-3/4" suits 2-1/2".</small>';
  const quick = isLock(q)
    ? lockQuick()
    : q.cat === 'de'
      ? edgeQuick()
      : q.cat === 'st'
        ? strikeQuick()
        : q.cat === 'fp'
          ? pullQuick()
          : isHidden()
            ? hiddenQuick()
            : hingeQuick();
  $('steps').hidden = !isHidden();
  $('type').innerHTML =
    q.cat === 'fp'
      ? '<option>Flush pull</option>'
      : q.cat === 'de'
        ? opts(Object.entries(EDGE_TYPES), q.type)
        : q.cat === 'st'
          ? [
              ['Strikes', false],
              ['Pocket door strikes', true]
            ]
              .map(
                ([g, pocket]) =>
                  `<optgroup label="${g}">${opts(
                    Object.entries(STRIKES)
                      .filter(e => !!e[1].pocket === pocket && shown('strikes', e[0], q.strike))
                      .map(([k, v]) => [k, v.name.replaceAll('"', '&quot;')]),
                    q.strike
                  )}</optgroup>`
              )
              .join('')
          : opts(
              [
                ['butt', 'Butt hinge'],
                ['hidden', 'Hidden hinge']
              ],
              q.htype
            );
  $('subrow').hidden = !preset;
  $('cat').value = landing ? '' : q.cat;
  document.querySelectorAll('[data-wiki]').forEach(e => (e.hidden = e.dataset.wiki !== q.cat));
  $('form').hidden = !q.cat;
  const printers = Object.entries(PRINTERS);
  $('shop').innerHTML =
    FIELDS.filter(f => SHOP.includes(f[0]))
      .map(field)
      .join('') +
    `<label>Printer plate<select name="q_printer">${[...new Set(printers.map(e => e[1].brand))]
      .map(
        b =>
          `<optgroup label="${b}">${opts(
            printers.filter(e => e[1].brand === b).map(([k, v]) => [k, `${v.name} · ${v.x}×${v.y}`]),
            q.printer
          )}</optgroup>`
      )
      .join('')}${opts([['custom', 'Custom size…']], q.printer)}</select></label>`;
  $('form').innerHTML =
    (preset
      ? quick
      : FIELDS.filter(f => SIMPLE.includes(f[0]) && !SHOP.includes(f[0]))
          .map(field)
          .join('')) +
    `<small id="overnote" hidden>Shaded: an Advanced setting is overriding this. Change it here to cancel.</small><details id="adv" ${open ? 'open' : ''}><summary id="advsum"></summary><button type="button" id="reset">Reset advanced settings</button>${extras().filter(f => f[0] === 'clearance').map(f => field(f) + `<small>Added to each side of the mortise. Use it when you measured the hardware yourself (start at ${unit === 1 ? '0.25 mm' : '0.01 in'}). Leave at 0 when using the maker’s mortise sizes.</small>`).join('')}${(q.cat === 'hi' && !isHidden()) || (q.cat === 'st' && STRIKES[q.strike].open) ? '<br><small>With the window open to the fence, mortise width and backset set only the closed side.</small>' : ''}${extras().filter(f => f[0] !== 'clearance').map(field).join('')}<h3>Printer plate (custom)</h3>${num('bed_x', 'Plate width', q.bed_x)}${num('bed_y', 'Plate depth', q.bed_y)}</details>`;
  showLength();
  if ($('lockLen'))
    $('lockLen').onclick = () => {
      p.template_length = p.template_length ? 0 : +(2 * derive(true).half).toFixed(2);
      buildForm();
      update();
      sync();
    };
  $('reset').onclick = () => {
    extras().forEach(f => (p[f[0]] = f[2]));
    usePreset();
    buildForm();
    update();
    sync();
  };
  lock();
}
// Settings in Advanced that differ from a fresh preset. base alone misses the ones a preset never sets
// (template thickness, say), because it takes them from whatever is loaded, such as an opened link.
function edited() {
  const blankLink = q.cat === 'cu' && !base;
  if (!isPreset() && !blankLink) return extras().filter(changed);
  const fresh = Object.assign(Object.fromEntries(FIELDS.map(f => [f[0], f[2]])), HIDDEN);
  apply(blankLink ? { ...q, cat: 'fp', corner: 0 } : q, fresh);
  // an opened custom (blank) link: compare with what makeBlank() starts from
  if (blankLink) return extras().filter(f => (f[0] === 'dados' ? p.dados : Math.abs(p[f[0]] - fresh[f[0]]) > 0.001));
  return extras().filter(f => changed(f) || (fresh[f[0]] === f[2] && p[f[0]] !== f[2]));
}
const lock = () => {
  ['story_width', 'open_fence'].forEach(k => {
    const el = $('form').elements[k];
    if (el) el.disabled = !p.story_pole;
  });
  ['rabbet_depth', 'ledge_width'].forEach(k => {
    const el = $('form').elements[k];
    if (el) el.disabled = p.dados;
  });
  const n = edited().length;
  $('advsum').textContent = n ? `Advanced (${n} changed)` : 'Advanced';
  shade();
};
const SQUARE = 0.001; // typed 0: square corner, routed at the bit radius
const wanted = k => p[k] || p.inside_radius;
const radius = k => Math.max(wanted(k), p.bit_diameter / 2 - p.clearance);

// The drawing's own version of the maths in door_template.scad (bit_offset, step_x, fence position).
// The repetition is deliberate (see the top of audit.js). If you change one, change the other: the CAM
// check will complain when they disagree.
// goal = true gives the sizes the print should measure (used for every drawing). goal = false gives the sizes
// to model, which allow for the print growing by the tolerance.
function derive(goal = false) {
  const t = goal ? 0 : p.tolerance,
    o = (p.bush_diameter - p.bit_diameter) / 2 + t + p.clearance;
  // no window: a solid blank, sized as if for the default flush pull
  const blank = !(p.width > 0 && p.height > 0),
    W = blank ? START.pw : p.width,
    H = blank ? START.ph : p.height;
  const d = {
    o,
    blank,
    w: W + 2 * o,
    h: H + 2 * o,
    r: p.inside_radius + o,
    half: p.template_length ? p.template_length / 2 : H / 2 + (p.end_face || p.template_face) + o,
    fence: p.back_set + (p.story_pole ? p.story_width : 0)
  };
  d.open = p.open_fence && p.story_pole;
  d.xr = d.open ? d.fence : d.w / 2; // fence-side edge of the window
  // T-strike blocks: where the body of the T ends and the half height of the lip window
  d.neck =
    d.open && p.neck > 0 && p.neck < p.height && p.neck_depth > 0
      ? { x: p.back_set - p.neck_depth + o, y: p.neck / 2 + o, r: Math.min(radius('inside_radius') + o, (p.height - p.neck) / 2) }
      : null;
  d.step = p.step_pos
    ? p.step_pos + p.jamb_clearance - p.back_set - (p.double_stop ? t : 0)
    : W / 2 + p.template_face + o;
  d.stepFar = p.back_set + p.jamb_clearance - t; // second stop on a split jamb
  d.rabbet = !p.dados && p.rabbet_depth > 0;
  d.depth = d.rabbet ? p.rabbet_depth + t : 0;
  d.left = -(d.step + (d.rabbet ? p.ledge_width : 0));
  d.right = p.double_stop ? d.stepFar + (d.rabbet ? p.ledge_width : 0) : d.fence + p.template_thick;
  return d;
}

function problem(d) {
  if (isHidden() && Object.keys(NO_OVERRIDES).some(k => k !== 'hr' && k !== 'hdr' && q[k] < 0))
    return 'Backset and pocket sizes must be above 0. Clear the field to use the preset.';
  if (q.cat === 'st') {
    if (q.sb < 0) return 'Backset cannot be negative.';
    if (q.strike === 'lip' && !(q.lb > 0 && q.depth >= 0)) return 'Enter the strike height. Depth cannot be negative.';
  }
  if (q.cat === 'st' && q.strike === 't') {
    if (!(q.ta > 0 && q.tb > 0 && q.td > 0)) return 'Enter the strike body width, height and lip height.';
    if (q.td >= q.tb) return 'Lip height must be less than the strike height.';
  }
  const zeroOk = [
    ...(q.cat === 'cu' ? ['width', 'height'] : []),
    'tolerance',
    'clearance',
    'jamb_clearance',
    'rabbet_depth',
    'fence_depth',
    'neck',
    'neck_depth',
    ...AUTO
  ];
  if (
    Object.entries(p).some(
      ([k, v]) => typeof v === 'number' && !SIGNED.includes(k) && !(v > 0) && !(v === 0 && zeroOk.includes(k))
    )
  )
    return 'Values must be positive (fence depth, stop height and clearance may be 0).';
  const n = v => `${show(v)} ${unit === 1 ? 'mm' : 'in'}`;
  if (Object.values(p).some(v => v > 1000)) return 'Values must be 1000 mm or less.';
  if (Math.abs(p.fence_bevel) > 5) return 'Fence bevel must be between -5 and 5 degrees.';
  if (p.bush_diameter <= p.bit_diameter) return 'Bushing must be larger than the bit.';
  const [a, b, c, e] = RADII.map(radius),
    over = (x, y) => x + y > 0.01;
  if (
    !d.blank &&
    (over(a + b - p.width, 0) || over(c + e - p.width, 0) || over(a + c - p.height, 0) || over(b + e - p.height, 0))
  )
    return 'Two neighbouring corner radii are too large for that side of the mortise.';
  if (isHidden() && pockets(q).deep >= pockets(q).shallow) return 'The deep pocket must be shorter than the shallow pocket.';
  const end = Math.max(6, p.dados ? 19.05 : 0, p.face_screws ? 13.7 + p.head_diameter / 2 : 0);
  if (d.half - d.h / 2 < end - 0.01)
    return p.template_length
      ? `Template length too short for this mortise. Minimum ${n(d.h + 2 * end)}.`
      : `Template border too narrow. Minimum ${n(end + d.o - p.tolerance * 0)}.`;
  if (p.dados && p.template_thick <= 10.7) return 'Thickness must be more than 10.7 mm (clamp slot depth).';
  if (q.cat === 'de' && d.w / 2 - d.fence > 0.01) return `Door is too thin for this plate. Minimum door thickness ${n(d.w)}.`;
  if (!d.open && d.w / 2 - d.fence > 0.01)
    return `Mortise too wide for this backset. Maximum mortise width ${show(2 * (d.fence - d.o))} ${unit === 1 ? 'mm' : 'in'}.`;
  if (p.template_thick < 6) return `Template thickness must be at least ${n(6)}.`;
  const minStep = d.w / 2 + (d.rabbet ? 0 : 6);
  if (p.double_stop && d.stepFar < minStep - 0.01)
    return 'This strike is too close to the stop. Check the backset and door thickness.';
  if (d.step < minStep - 0.01)
    return `${d.rabbet ? 'Door thickness' : 'Template inside width'} must be at least ${n(p.step_pos ? minStep - p.jamb_clearance + p.back_set : minStep + d.fence)}.`;
  // judged on the printed thickness: the tolerance cut into the model grows back, so it must not block a stop height
  if (d.rabbet && p.template_thick - p.rabbet_depth < 5.99)
    return `Stop height too large. Maximum ${n(p.template_thick - 6)} at this template thickness.`;
  if (p.face_screws || p.fence_screws) {
    if (p.head_diameter <= p.screw_diameter || p.head_diameter > 14)
      return 'Screw head must be larger than the hole and no more than 14 mm.';
    if (p.fence_screws && p.fence_depth > 0 && p.fence_depth < p.head_diameter + 6)
      return `Fence screws need a fence at least ${n(p.head_diameter + 6)} deep.`;
  }
  return '';
}

// The window in the template (the drawing's version of hollow_with_fillet in the .scad).
function windowPath(d) {
  // order: top-left, top-right, bottom-right, bottom-left (SVG)
  let [a, b, c, e] = ['r_top_far', 'r_top_fence', 'r_bottom_fence', 'r_bottom_far'].map(k => radius(k) + d.o);
  const x = d.w / 2,
    xr = d.xr ?? x,
    y = d.h / 2,
    arc = (r, px, py) => `A${r} ${r} 0 0 1 ${px} ${py}`;
  if (d.neck) {
    const { x: xs, y: yn, r } = d.neck;
    const top = Math.min(b, yn),
      bot = Math.min(c, yn);
    return `M${-x + a} ${-y}H${xs - r}${arc(r, xs, -y + r)}V${-yn}H${xr - top}${arc(top, xr, -yn + top)}V${yn - bot}${arc(bot, xr - bot, yn)}H${xs}V${y - r}${arc(r, xs - r, y)}H${-x + e}${arc(e, -x, y - e)}V${-y + a}${arc(a, -x + a, -y)}Z`;
  }
  return `M${-x + a} ${-y}H${xr - b}${arc(b, xr, -y + b)}V${y - c}${arc(c, xr - c, y)}H${-x + e}${arc(e, -x, y - e)}V${-y + a}${arc(a, -x + a, -y)}Z`;
}

const lean = () => p.fence_depth * Math.tan((p.fence_bevel * Math.PI) / 180);

function corners(d, f) {
  // numbered to match the Corner 1-4 fields, so only shown where those are in reach
  if (q.cat !== 'cu' && !$('adv')?.open) return '';
  const x = d.w / 2 - 1.5 * f,
    y = d.h / 2 - 1.5 * f;
  return [
    ['1', -x, -y],
    ...(d.neck
      ? []
      : [
          ['2', d.xr - 1.5 * f, -y],
          ['3', d.xr - 1.5 * f, y]
        ]),
    ['4', -x, y]
  ]
    .map(([t, cx, cy]) => `<text x="${cx}" y="${cy + f / 2}" font-weight="bold">${t}</text>`)
    .join('');
}

const span = (d, f) => [d.left - 7 * f, d.right - d.left + 11.2 * f + Math.abs(lean())];

// Arrow callout for the story backer; text ends left of the arrow
function callout(d, x, y, tx, f) {
  const text = (t, dy) =>
    `<text x="${x - f / 2}" y="${y + dy}" text-anchor="end" stroke="none" style="fill:#9a7550" font-size="${f * 1.2}">${t}</text>`;
  return `<path d="M${x} ${y}H${tx}" fill="none" stroke="#9a7550" stroke-width="${f / 10}" marker-end="url(#p)"/>
    ${text('Story backer', d.open ? -f * 0.2 : f * 0.4)}${d.open ? text('0 clearance', f * 1.2) : ''}`;
}

function section(d, f, dim) {
  // Cut through the middle of the jig; drawing y = -model z
  const { left: L, right: R } = d,
    T = p.template_thick,
    D = p.fence_depth,
    F = d.fence,
    W = d.w / 2,
    k = lean();
  const poly = pts => `<polygon points="${pts.map(q => q.join(',')).join(' ')}"/>`;
  const rd = d.depth;
  const farPart = d.blank
    ? [
        [L, -T],
        [R, -T],
        [R, 0],
        [L, 0]
      ]
    : d.rabbet
      ? [
          [L, -T],
          [-W, -T],
          [-W, 0],
          [-d.step, 0],
          [-d.step, -rd],
          [L, -rd]
        ]
      : [
          [L, -T],
          [-W, -T],
          [-W, 0],
          [L, 0]
        ];
  const pole = p.story_pole ? 38.1 : 0,
    low = Math.max(D, pole),
    [x0, width] = span(d, f); // pole shown 1.5in long
  const top = Math.max(T + 4 * f, T / 2 + 10 * f),
    bottom = Math.max(low + 5 * f, low / 2 + 9 * f); // room for rotated labels
  $('section').setAttribute('viewBox', `${x0} ${-top} ${width} ${top + bottom}`);
  $('section').innerHTML = `<g fill="#e8d3a6" stroke="#17252b" stroke-width="${f / 8}">
    ${poly(farPart)}${
      d.blank
        ? ''
        : poly(
            p.double_stop && rd
              ? [
                  [d.xr, -T],
                  [R, -T],
                  [R, -rd],
                  [d.stepFar, -rd],
                  [d.stepFar, 0],
                  [d.xr, 0]
                ]
              : [
                  [d.xr, -T],
                  [R, -T],
                  [R, 0],
                  [d.xr, 0]
                ]
          )
    }
    ${pole ? `<rect x="${F - p.story_width}" y="0" width="${p.story_width}" height="${pole}" fill="#c5ac95" fill-opacity=".25" stroke="#a98763" stroke-opacity=".85" stroke-dasharray="${f / 2}"/><text transform="translate(${F - p.story_width / 2} ${pole / 2}) rotate(-90)" text-anchor="middle" dominant-baseline="central" stroke="none" style="fill:#a08466" font-size="${Math.min(f * 1.2, p.story_width * 0.8)}">${unit === 1 ? `${show(p.story_width)} mm` : frac(p.story_width)}</text>` : ''}
    ${
      D
        ? poly([
            [F, 0],
            [R, 0],
            [R - k, D],
            [F - k, D]
          ])
        : ''
    }
    ${p.dados ? `<path d="${d.blank ? `M${L} ${-T + 10.7}H${R}` : `M${L} ${-T + 10.7}H${-W}M${W} ${-T + 10.7}H${R}`}" stroke-dasharray="${f / 2}"/>` : ''}</g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    ${dim(L - (rd ? 4.6 : 2) * f, -T, L - (rd ? 4.6 : 2) * f, 0, 'Template thickness')}
    ${rd ? dim(L - 1.4 * f, -rd, L - 1.4 * f, 0, 'Stop height') + dim(L, -T - 2.4 * f, -d.step, -T - 2.4 * f, 'Stop overhang') : ''}
    ${D ? dim(R + 2 * f, 0, R + 2 * f, D, 'Fence depth') : ''}
    ${dim(-d.step, low + 3 * f, p.double_stop ? d.stepFar : F, low + 3 * f, p.double_stop ? 'Centre width' : p.step_pos ? 'Fence to stop' : 'Template inside width')}
    ${D && p.fence_bevel ? `<text x="${F - 4 * f}" y="${D}">Fence bevel ${p.fence_bevel}°</text>` : ''}</g>
    ${pole ? callout(d, F - p.story_width - 2.5 * f, pole * 0.6, F - p.story_width, f) : ''}`;
}

// Millimetres as a fraction of an inch to the nearest 1/64 (plain number in mm mode)
function frac(mm) {
  if (unit === 1) return show(mm);
  const n = Math.round((Math.abs(mm) / 25.4) * 64),
    whole = Math.floor(n / 64);
  let num = n % 64,
    den = 64;
  while (num && num % 2 === 0) {
    num /= 2;
    den /= 2;
  }
  return `${mm < 0 && n ? '-' : ''}${[whole || '', num ? `${num}/${den}` : ''].filter(Boolean).join(' ') || 0}"`;
}

// FINISHED-MORTISE DRAWINGS. These show what ends up in the door, not the template: no bushing offset.
// Each one must draw its outline with class="cut", because that outline is what audit.js checks the STL
// against. If a drawing already warns about its own outside corners, put data-outside on that mark.
// Corners chosen sharper than the bit can cut: the drawing keeps the router's arc and these red dotted
// lines show what is left to chisel. Each diagram lists its corners; (sx, sy) points into the mortise.
let squared = [];
const corner = (x, y, sx, sy, wantedR) => {
  if (wantedR + p.clearance < p.bit_diameter / 2 - 0.01) squared.push({ x, y, sx, sy, r: wantedR > 0.01 ? wantedR + p.clearance : 0 });
};
function chiselLines(f) {
  if (!squared.length) return;
  const svg = $('finish'),
    [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
  const path = squared
    .map(({ x, y, sx, sy, r }) => {
      const R = p.bit_diameter / 2,
        bend = r ? `A${r} ${r} 0 0 ${sx * sy > 0 ? 0 : 1} ${x} ${y + sy * r}` : '';
      return `M${x + sx * R} ${y}H${x + sx * r}${bend}V${y + sy * R}`;
    })
    .join('');
  svg.setAttribute('viewBox', `${x} ${y} ${w} ${h + 2.6 * f}`);
  svg.insertAdjacentHTML(
    'beforeend',
    `<path class="chisel" d="${path}" fill="none" stroke="#d0021b" stroke-width="${f / 5}" stroke-dasharray="${f / 3} ${f / 5}"/>
    <text x="${x + w / 2}" y="${y + h + 1.2 * f}" text-anchor="middle" font-size="${f * 1.2}" font-weight="bold" stroke="none" style="fill:#d0021b">Red dotted corners: chisel to the line.</text>`
  );
}

// The finished cut as seen on the door or jamb; the fence edge is on the right, ends left open.
// Dimensions from the mortise centre line out to each edge, above a mortise view
function fromCentre(cx, edges, y, end, f, dim, label = '') {
  return (
    `<path d="M${cx} ${y - f}V${end}" stroke="#b8431f" stroke-width="${f / 12}" stroke-dasharray="${f} ${f / 3} ${f / 5} ${f / 3}" fill="none"/>` +
    edges.map(x => dim(Math.min(x, cx), y, Math.max(x, cx), y, label, frac)).join('')
  );
}

function finished(d, f, dim) {
  const tol = p.clearance,
    W = p.width / 2 + tol,
    H = p.height / 2 + tol,
    [x0, width] = span(d, f);
  const edge = p.back_set,
    other = p.step_pos ? edge - p.step_pos : null;
  const stop = p.step_pos && p.rabbet_depth > 0 ? other - p.jamb_clearance : null;
  const top = -H - 3 * f,
    bottom = H + 3 * f,
    left = stop ?? other ?? x0;
  const line = (x, dash = '') => `<path d="M${x} ${top}V${bottom}" ${dash}/>`;
  const r = radius('r_top_far') + tol;
  const shape = d.open
    ? `M${edge} ${-H}H${-W + r}A${r} ${r} 0 0 0 ${-W} ${-H + r}V${H - r}A${r} ${r} 0 0 0 ${-W + r} ${H}H${edge}`
    : windowPath({ o: tol, w: 2 * W, h: 2 * H });
  corner(-W, -H, 1, 1, wanted('r_top_far'));
  corner(-W, H, 1, -1, wanted(d.open ? 'r_top_far' : 'r_bottom_far'));
  if (!d.open) {
    corner(W, -H, -1, 1, wanted('r_top_fence'));
    corner(W, H, -1, -1, wanted('r_bottom_fence'));
  }
  const rows = [
    ...(d.open
      ? [['Depth', -W, edge]]
      : [
          ['Edge', W, edge],
          ['Width', -W, W]
        ]),
    ...(other === null ? [] : [['To door edge', other, -W]]),
    ...(stop === null ? [] : [['To stop', stop, -W]])
  ];
  const cx = d.open ? (edge - W) / 2 : 0,
    height = bottom - top + (rows.length * 3.4 + 7) * f;
  $('finish').setAttribute('viewBox', `${x0} ${top - 7 * f} ${width} ${height}`);
  $('finish').innerHTML =
    `<rect x="${left}" y="${top}" width="${edge - left}" height="${bottom - top}" fill="#e8d3a6" opacity=".35"/>
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}">
    ${d.open ? `<path d="M${edge} ${top}V${-H}M${edge} ${H}V${bottom}"/>` : line(edge)}${other === null ? '' : line(other)}${stop === null ? '' : line(stop, `stroke-dasharray="${f / 2}"`)}
    <path class="cut" d="${shape}" style="fill:var(--panel)"/></g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    <text x="0" y="${top - 4.8 * f}" font-weight="bold">Finished mortise</text>
    ${fromCentre(cx, other === null ? [edge] : [other, edge], top - 0.8 * f, -H, f, dim, other === null ? 'Backset' : '')}
    ${dim(-W / 3, -H, -W / 3, H, q.cat === 'fp' ? 'Length' : 'Height', frac)}
    ${rows.map(([label, a, b], i) => (Math.abs(b - a) > 0.05 ? dim(a, bottom + (i * 3.4 + 1.6) * f, b, bottom + (i * 3.4 + 1.6) * f, label, frac) : '')).join('')}</g>`;
}

function hingeDiagram(f, dim) {
  const c = p.clearance,
    [x0, width] = span(derive(true), f),
    edge = p.back_set,
    face = edge - m.A,
    jamb = p.step_pos > 0 && p.rabbet_depth > 0,
    stop = face - p.jamb_clearance;
  const left = edge - m.C - c,
    H = m.B / 2 + c,
    r = Math.min(m.F + c, m.C + c, H),
    top = -H - 3 * f,
    bottom = H + 3 * f;
  const shape = `M${edge} ${-H}H${left + r}A${r} ${r} 0 0 0 ${left} ${-H + r}V${H - r}A${r} ${r} 0 0 0 ${left + r} ${H}H${edge}`;
  corner(left, -H, 1, 1, wanted('r_top_far'));
  corner(left, H, 1, -1, wanted('r_top_far'));
  const rows = [
    [face, left, 'Backset'],
    [left, edge, 'Width'],
    ...(jamb ? [[stop, left, 'To stop']] : []),
    [face, edge, 'Door thickness']
  ];
  const cx = (left + edge) / 2,
    head = jamb ? 9 : 6.5;
  $('finish').setAttribute('viewBox', `${x0} ${top - head * f} ${width} ${bottom - top + (rows.length * 3.4 + 2 + head) * f}`);
  $('finish').innerHTML =
    `<rect x="${face}" y="${top}" width="${edge - face}" height="${bottom - top}" fill="#e8d3a6" opacity=".35"/>
    <path d="${shape}" style="fill:var(--panel)"/>
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}"><path class="cut" d="${shape}"/><path d="M${face} ${top}V${bottom}M${edge} ${top}V${-H}M${edge} ${H}V${bottom}"/>
    ${jamb ? `<path d="M${stop} ${top}V${bottom}" stroke-dasharray="${f / 2}"/>` : ''}</g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    <text x="0" y="${top - (head - 2) * f}" font-weight="bold">Finished hinge mortise</text>
    ${fromCentre(cx, [face, edge], top - 0.8 * f, -H, f, dim)}${jamb ? fromCentre(cx, [stop], top - 3.6 * f, -H, f, dim) : ''}
    <text x="${left + r + 2.5 * f}" y="${-H + r}">R ${frac(Math.min(m.F, m.C, m.B / 2))}</text>
    ${dim(left + 0.75 * (edge - left), -H, left + 0.75 * (edge - left), H, 'Height', frac)}
    ${rows.map(([a, b, t], i) => dim(a, bottom + (i * 3.4 + 1.6) * f, b, bottom + (i * 3.4 + 1.6) * f, t, frac)).join('')}</g>`;
}

// Jamb face with the jamb edge on the right. The centre line is the strike's screw line.
function strikeDiagram(f, dim) {
  const c = p.clearance,
    d = derive(),
    [x0, width] = span(d, f),
    A = p.step_pos || q.door;
  const edge = p.back_set,
    face = edge - A,
    cx = edge - (q.sb || q.door / 2),
    jamb = p.step_pos > 0 && p.rabbet_depth > 0,
    stop = face - p.jamb_clearance;
  const left = -p.width / 2 - c,
    right = d.open ? edge : p.width / 2 + c,
    H = p.height / 2 + c,
    top = -H - 3 * f,
    bottom = H + 3 * f;
  const r = Math.min(radius('r_top_far') + c, d.open && !d.neck ? Math.min(right - left, H) : (right - left) / 2);
  const xs = d.neck ? edge - p.neck_depth + c : right,
    yn = d.neck ? p.neck / 2 + c : H,
    rs = Math.min(r, H - yn);
  const nr = d.neck ? (p.bush_diameter - p.bit_diameter) / 2 + p.tolerance : 0,
    chisel = d.neck && q.chisel;
  const open = d.neck
    ? `M${edge} ${-yn}H${xs + nr}A${nr} ${nr} 0 0 1 ${xs} ${-yn - nr}V${-H + rs}A${rs} ${rs} 0 0 0 ${xs - rs} ${-H}H${left + r}A${r} ${r} 0 0 0 ${left} ${-H + r}V${H - r}A${r} ${r} 0 0 0 ${left + r} ${H}H${xs - rs}A${rs} ${rs} 0 0 0 ${xs} ${H - rs}V${yn + nr}A${nr} ${nr} 0 0 1 ${xs + nr} ${yn}H${edge}`
    : `M${edge} ${-H}H${left + r}A${r} ${r} 0 0 0 ${left} ${-H + r}V${H - r}A${r} ${r} 0 0 0 ${left + r} ${H}H${edge}`;
  const shape = d.open
    ? open
    : `M${left + r} ${-H}H${right - r}A${r} ${r} 0 0 1 ${right} ${-H + r}V${H - r}A${r} ${r} 0 0 1 ${right - r} ${H}H${left + r}A${r} ${r} 0 0 1 ${left} ${H - r}V${-H + r}A${r} ${r} 0 0 1 ${left + r} ${-H}Z`;
  // open strikes: the two closed-end corners, plus the body corners beside a narrow lip; closed: all four
  for (const x of d.open ? (d.neck ? [left, xs] : [left]) : [left, right]) {
    const sx = x === left ? 1 : -1;
    corner(x, -H, sx, 1, wanted('r_top_far'));
    corner(x, H, sx, -1, wanted('r_top_far'));
  }
  const edgeLine = d.open ? `M${edge} ${top}V${-yn}M${edge} ${yn}V${bottom}` : `M${edge} ${top}V${bottom}`;
  const rows = [
    [face, left, p.double_stop ? 'To far face' : 'To stop-side face'],
    [left, xs, d.neck ? 'Body width' : STRIKES[q.strike].open ? 'Depth' : 'Width'],
    ...(d.neck ? [[xs, edge, 'Neck']] : []),
    ...(jamb && !p.double_stop ? [[stop, left, 'To stop']] : []),
    [face, edge, 'Door thickness'],
    ...(jamb && p.double_stop ? [[stop, edge + p.jamb_clearance, 'Between stops']] : [])
  ];
  const head = jamb ? 9 : 6.5;
  $('finish').setAttribute(
    'viewBox',
    `${x0} ${top - head * f} ${width} ${bottom - top + (rows.length * 3.4 + (d.neck ? 3.5 : 2) + head) * f}`
  );
  $('finish').innerHTML = `<rect x="${face}" y="${top}" width="${A}" height="${bottom - top}" fill="#e8d3a6" opacity=".35"/>
    <path d="${shape}" style="fill:var(--panel)"/>
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}"><path class="cut" d="${shape}"/><path d="M${face} ${top}V${bottom}${edgeLine}"/>
    ${chisel ? `<path data-outside d="M${xs} ${-yn - nr}H${edge}M${xs} ${yn + nr}H${edge}" stroke="#d0021b" stroke-width="${f / 5}" stroke-dasharray="${f / 2} ${f / 4}"/>` : ''}
    ${d.neck && !chisel ? `<path data-outside d="M${xs + nr} ${-yn}A${nr} ${nr} 0 0 1 ${xs} ${-yn - nr}M${xs} ${yn + nr}A${nr} ${nr} 0 0 1 ${xs + nr} ${yn}" stroke="#d0021b" stroke-width="${f / 2.5}" stroke-linecap="round"/>` : ''}
    ${jamb ? `<path d="M${stop} ${top}V${bottom}${p.double_stop ? `M${edge + p.jamb_clearance} ${top}V${bottom}` : ''}" stroke-dasharray="${f / 2}"/>` : ''}</g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    <text x="0" y="${top - (head - 2) * f}" font-weight="bold">Finished strike mortise</text>
    ${fromCentre(cx, [face, edge], top - 0.8 * f, -H, f, dim)}${jamb ? fromCentre(cx, [stop], top - 3.6 * f, -H, f, dim) : ''}
    <text x="${left + r + 2.5 * f}" y="${-H + Math.max(r, 1.5 * f)}">R ${frac(r)}</text>
    ${d.neck && !chisel ? `<text x="${xs + 2.8 * f}" y="${-yn - 0.8 * f}" style="fill:#d0021b" font-weight="bold">R ${frac(nr)}</text>` : ''}
    ${dim(left + 0.3 * (xs - left), -H, left + 0.3 * (xs - left), H, 'Height', frac)}
    ${d.neck ? dim(left + 0.75 * (xs - left), chisel ? -yn - nr : -yn, left + 0.75 * (xs - left), chisel ? yn + nr : yn, 'Lip height', frac) : ''}
    ${rows.map(([a, b, t], i) => dim(a, bottom + (i * 3.4 + 1.6) * f, b, bottom + (i * 3.4 + 1.6) * f, t, frac)).join('')}
    ${d.neck ? `<text x="${(face + edge) / 2}" y="${bottom + (rows.length * 3.4 + 2.6) * f}" style="fill:#d0021b" font-weight="bold">${chisel ? `Router leaves ${frac(2 * yn)}. Chisel to the red lines.` : 'Red corners are cut away for good'}</text>` : ''}</g>`;
}

// Door edge with both pockets: the one this template cuts is solid, the other dashed
function hiddenDiagram(f, dim) {
  const names = isLock(q) ? ['Faceplate', 'Case'] : ['Shallow', 'Deep'];
  const h = pockets(q),
    c = p.clearance,
    [x0, width] = span(derive(true), f),
    A = q.door;
  const C = h.width + 2 * c,
    W = h.deepWidth + 2 * c,
    S = h.shallow + 2 * c,
    D = h.deep + 2 * c,
    r = q.pocket === 'deep' ? h.deepR : h.r,
    cutRadius = v => Math.max(v, p.bit_diameter / 2 - c) + c, // a square corner still comes out at the bit radius
    F = Math.min(cutRadius(r), (q.pocket === 'deep' ? W : C) / 2);
  const edge = p.back_set,
    other = edge - A,
    top = -S / 2 - 3 * f,
    bottom = S / 2 + 3 * f,
    deep = q.pocket === 'deep';
  const round = (w, r) => Math.min(cutRadius(r), w / 2);
  const shape = (w, len, r, on) =>
    `<rect ${on ? 'class="cut"' : ''} x="${-w / 2}" y="${-len / 2}" width="${w}" height="${len}" rx="${round(w, r)}" fill="${on ? '#e8d3a6' : 'none'}" ${on ? '' : `stroke-dasharray="${f / 2}"`}/>`;
  const [pw, pl] = deep ? [W, D] : [C, S];
  for (const sx of [1, -1])
    for (const sy of [1, -1]) corner((-sx * pw) / 2, (-sy * pl) / 2, sx, sy, r);
  const jamb = p.step_pos > 0 && p.rabbet_depth > 0,
    stop = other - p.jamb_clearance,
    head = jamb ? 9 : 6.5;
  const rows = [
    [C / 2, edge, isLock(q) ? 'Faceplate to face' : 'Backset'],
    [-C / 2, C / 2, `${names[0]} width`],
    [-W / 2, W / 2, `${names[1]} width`],
    ...(jamb ? [[stop, -C / 2, 'To stop']] : []),
    [other, edge, 'Door thickness']
  ];
  $('finish').setAttribute('viewBox', `${x0} ${top - head * f} ${width} ${bottom - top + (rows.length * 3.4 + 2 + head) * f}`);
  $('finish').innerHTML = `<rect x="${other}" y="${top}" width="${A}" height="${bottom - top}" fill="#e8d3a6" opacity=".35"/>
    <rect x="${-C / 2}" y="${-S / 2}" width="${C}" height="${S}" rx="${round(C, h.r)}" style="fill:var(--panel)"/>
    <g stroke="#17252b" stroke-width="${f / 8}">${shape(C, S, h.r, !deep)}${shape(W, D, h.deepR, deep)}<path d="M${other} ${top}V${bottom}M${edge} ${top}V${bottom}" fill="none"/>${jamb ? `<path d="M${stop} ${top}V${bottom}" fill="none" stroke-dasharray="${f / 2}"/>` : ''}</g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    <text x="0" y="${top - (head - 2) * f}" font-weight="bold">Step ${deep ? 2 : 1}: ${q.pocket} pocket</text>
    ${fromCentre(0, [other, edge], top - 0.8 * f, -S / 2, f, dim)}${jamb ? fromCentre(0, [stop], top - 3.6 * f, -S / 2, f, dim) : ''}
    <text x="${edge + 2.5 * f}" y="${-S / 2 + 2 * f}">R ${frac(F)}</text>
    ${dim(other - 2 * f, -S / 2, other - 2 * f, S / 2, `${names[0]} length`, frac)}
    ${dim(0, -D / 2, 0, D / 2, `${names[1]} length`, frac)}
    ${rows.map(([a, b, t], i) => dim(a, bottom + (i * 3.4 + 1.6) * f, b, bottom + (i * 3.4 + 1.6) * f, t, frac)).join('')}</g>`;
}

// depth is set on the router, so say what to set it to
function routeNote(u) {
  const h = pockets(q),
    deep = q.pocket === 'deep',
    depth = deep ? h.dd : h.ds;
  const jamb = deep && h.dj !== h.dd ? ` (jamb ${show(h.dj)} ${u})` : '';
  return `<br><b>Route depth:</b> ${show(depth)} ${u}${jamb}<br><b>Plunge from template top:</b> ${show(p.template_thick + depth)} ${u}<br>Both templates use the same screw holes: shallow first, then deep.${p.template_thick + depth > 63.5 ? '<br><b>Deep cut:</b> check your bit reaches. If not, rout as deep as it goes to set the walls, then drill and chisel out the rest.' : ''}`;
}

// Door edge seen square on: the door face that carries the fence is on the right
function edgeDiagram(f, dim) {
  const c = p.clearance,
    [x0, width] = span(derive(true), f),
    A = q.door,
    C = p.width + 2 * c,
    B = p.height + 2 * c,
    F = radius('r_top_far') + c;
  const edge = p.back_set,
    other = edge - A,
    H = B / 2,
    top = -H - 3 * f,
    bottom = H + 3 * f;
  const rows = [
    [C / 2, edge, 'To fence face'],
    [-C / 2, C / 2, 'Width'],
    [other, edge, 'Door thickness']
  ];
  for (const sx of [1, -1])
    for (const sy of [1, -1]) corner((-sx * C) / 2, -sy * H, sx, sy, wanted('r_top_far'));
  $('finish').setAttribute('viewBox', `${x0} ${top - 6.5 * f} ${width} ${bottom - top + (rows.length * 3.4 + 8.5) * f}`);
  $('finish').innerHTML = `<rect x="${other}" y="${top}" width="${A}" height="${bottom - top}" fill="#e8d3a6" opacity=".35"/>
    <rect x="${-C / 2}" y="${-H}" width="${C}" height="${B}" rx="${Math.min(F, C / 2)}" style="fill:var(--panel)"/>
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}"><rect class="cut" x="${-C / 2}" y="${-H}" width="${C}" height="${B}" rx="${Math.min(F, C / 2)}"/>
    <path d="M${other} ${top}V${bottom}M${edge} ${top}V${bottom}"/></g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    <text x="0" y="${top - 4.5 * f}" font-weight="bold">Finished edge mortise</text>
    ${fromCentre(0, [other, edge], top - 0.8 * f, -H, f, dim)}
    <text x="${C / 2}" y="${-H - f}">R ${frac(F)}</text>
    ${dim(0, -H, 0, H, 'Length', frac)}
    ${rows.map(([a, b, t], i) => dim(a, bottom + (i * 3.4 + 1.6) * f, b, bottom + (i * 3.4 + 1.6) * f, t, frac)).join('')}</g>`;
}

// angle in degrees at which an x by y footprint fits the plate corner to corner, or 0 if it never does
function diagonal(x, y) {
  for (let a = 45, step = 0; a > 0 && a < 90; step++, a = 45 + (step % 2 ? 1 : -1) * Math.ceil(step / 2)) {
    const c = Math.cos((a * Math.PI) / 180),
      s = Math.sin((a * Math.PI) / 180);
    if (x * c + y * s <= q.bed_x && x * s + y * c <= q.bed_y) return a;
  }
  return 0;
}
// either way round on the plate; a warning only, the STL can still be made
function printSize(x, y, u) {
  const warn = !(x <= q.bed_x + 0.01 && y <= q.bed_y + 0.01) && !(y <= q.bed_x + 0.01 && x <= q.bed_y + 0.01);
  $('bedwarn').hidden = !warn;
  if (warn) {
    const a = diagonal(x, y);
    $('bedwarn').innerHTML =
      `<b>Too big for your print bed</b><br>Template ${show(x)} × ${show(y)} ${u}, bed ${show(q.bed_x)} × ${show(q.bed_y)} ${u}.${a ? ` Fits diagonally: turn it ${a}°.` : ''}`;
  }
  const size = `<b>Print size:</b> ${show(x)} × ${show(y)} × ${show(p.template_thick + p.fence_depth)} ${u}`;
  const fits = (a, b) => a <= q.bed_x + 0.01 && b <= q.bed_y + 0.01;
  if (fits(x, y)) return size;
  if (fits(y, x)) return `${size}<br><small>Turn it 90° in your slicer to fit the plate.</small>`;
  return `<span style="color:var(--warn)">${size}<br><b>Too big for a ${show(q.bed_x)} × ${show(q.bed_y)} ${u} plate.</b>${diagonal(x, y) ? `<br>It fits diagonally: turn it ${diagonal(x, y)}° in your slicer.` : ''}</span>`;
}

function draw(model) {
  const d = derive(true), // finished sizes; model is only used for how big the print is
    { half: H, left: L, right: R } = d,
    printed = [model.right - model.left + Math.max(0, -lean()), 2 * model.half];
  const f = Math.max(R - L, 2 * H) / 40;
  const rect = (x, y, w, h, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`;
  const dim = (x1, y1, x2, y2, label, fmt = show) => {
    const x = (x1 + x2) / 2,
      y = (y1 + y2) / 2,
      vertical = x1 === x2;
    const flip = label && (vertical ? x1 < 0 : y1 < 0); // value on the drawing side, descriptor outside
    return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#b8431f" marker-start="url(#a)" marker-end="url(#a)"/>
      <text x="${x}" y="${flip ? y + f * 1.35 : y - f / 3}" ${vertical ? `transform="rotate(-90 ${x} ${y})"` : ''}>${fmt(Math.hypot(x2 - x1, y2 - y1))}</text>
      <text x="${x}" y="${flip ? y - f / 3 : y + f * 1.35}" ${vertical ? `transform="rotate(-90 ${x} ${y})"` : ''}>${label}</text>`;
  };
  const slot = H - 19.05;
  const [x0, width] = span(d, f);
  const past = p.story_pole ? 38.1 : 0; // story backer runs 1.5in past each end
  const above = Math.max(past ? 8 * f : 5 * f, past + f),
    below = Math.max(8 * f, past + f);
  $('drawing').setAttribute('viewBox', `${x0} ${-H - above} ${width} ${2 * H + above + below}`);
  $('drawing').innerHTML =
    `<defs><marker id="a" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6"><path d="M4 0V8M1 4H7.0484" stroke="#b8431f"/></marker><marker id="p" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6"><path d="M0 1L7 4L0 7Z" fill="#9a7550"/></marker></defs>
    ${past ? rect(d.fence - p.story_width, -H - past, p.story_width, 2 * (H + past), `fill="#c5ac95" fill-opacity=".19" stroke="#a98763" stroke-opacity=".8" stroke-width="${f / 10}" stroke-dasharray="${f / 2}"`) : ''}
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}" vector-effect="non-scaling-stroke">
    ${rect(L, -H, R - L, 2 * H)}${d.blank ? '' : `<path d="${windowPath(d)}"/>`}
    ${p.fence_depth ? rect(d.fence, -H, p.template_thick, 2 * H, `stroke-dasharray="${f / 2}"`) : ''}
    ${d.rabbet ? `<path d="M${-d.step} ${-H}V${H}${p.double_stop ? `M${d.stepFar} ${-H}V${H}` : ''}" stroke-dasharray="${f / 2}"/>` : ''}
    ${p.face_screws ? [-1, 1].map(i => `<circle cx="${p.screw_x}" cy="${i * (H - 12.7)}" r="${p.head_diameter / 2}"/>`).join('') : ''}
    ${p.dados ? rect(L, -slot - 12.7, R - L, 12.7, 'opacity=".35"') + rect(L, slot, R - L, 12.7, 'opacity=".35"') : ''}
    <path d="M${-f} 0H${f}M0 ${-f}V${f}"/></g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    ${dim(L, -H - 2 * f, R, -H - 2 * f, 'Overall')}
    ${dim(L - 2 * f, -H, L - 2 * f, H, 'Overall')}
    ${
      d.blank
        ? ''
        : dim(-d.w / 2, d.neck ? d.neck.y / 2 : d.h / 4, d.xr, d.neck ? d.neck.y / 2 : d.h / 4, '') +
          dim(-d.w / 4, -d.h / 2, -d.w / 4, d.h / 2, '') +
          corners(d, f)
    }
    ${
      p.double_stop
        ? dim(-d.step, H + 2 * f, d.stepFar, H + 2 * f, 'Centre width')
        : dim(0, H + 2 * f, d.fence, H + 2 * f, p.story_pole ? 'Fence to centre + backer' : 'Fence to centre') +
          dim(-d.step, H + 5.4 * f, d.fence, H + 5.4 * f, p.step_pos ? 'Fence to stop' : 'Template inside width')
    }</g>
    ${past ? callout(d, d.fence - p.story_width - 2.5 * f, -H - 5.8 * f, d.fence - p.story_width, f) : ''}`;
  section(d, f, dim);
  $('finish').style.display = d.blank ? 'none' : '';
  $('lipfix').hidden = !(q.cat === 'st' && q.strike === 't' && d.neck);
  $('lipfix').textContent = q.chisel
    ? 'Undo: rout the full lip, with rounded corners'
    : 'Solve it: narrow the lip and chisel to size';
  squared = [];
  if (d.blank) $('finish').innerHTML = '';
  else if (isHidden()) hiddenDiagram(f, dim);
  else if (q.cat === 'de') edgeDiagram(f, dim);
  else if (q.cat === 'st') strikeDiagram(f, dim);
  else if (m) hingeDiagram(f, dim);
  else finished(d, f, dim);
  if (!d.blank) chiselLines(f);
  const u = unit === 1 ? 'mm' : 'in';
  $('info').innerHTML = d.blank
    ? `<b>Blank template:</b> no window yet. Enter a mortise width and length to cut one.<br>${printSize(...printed, u)}`
    : `<b>Mortise size:</b> ${show(d.open ? p.back_set + p.width / 2 + p.clearance : p.width + 2 * p.clearance)} × ${show(p.height + 2 * p.clearance)} ${u}, corner radius ${[...new Set(RADII.map(k => show(radius(k) + p.clearance)))].join(' / ')}<br>
    ${d.open || p.double_stop ? '' : `<b>Mortise to fence:</b> ${show(p.back_set - p.width / 2)} ${u}${p.back_set - p.width / 2 < 3.99 ? ' <span style="color:#a11">(under 4 mm: fragile)</span>' : ''}<br>`}
    ${d.rabbet ? `<b>Stop overhang:</b> ${show(p.ledge_width)} ${u}, ${show(p.template_thick - d.depth)} thick<br>` : ''}
    ${printSize(...printed, u)}${isHidden() ? routeNote(u) : ''}`;
  // on screen: only what the drawings don't show
  const thin = !d.blank && !d.open && !p.double_stop && p.back_set - p.width / 2 < 3.99;
  $('cutnote').innerHTML = d.blank
    ? '<b>Blank template:</b> no window yet. Enter a mortise width and length to cut one.'
    : [thin ? `<b style="color:#a11">Under 4 mm from mortise to fence: fragile.</b>` : '', isHidden() ? routeNote(u).replace(/^<br>/, '') : '']
        .filter(Boolean)
        .join('<br>');
}

function update() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  stl = null;
  $('dl').disabled = true;
  if (mesh) mesh.visible = false;
  if (grid) grid.visible = false;
  m = q.cat === 'hi' && !isHidden() ? measure() : null;
  // keep a custom template on the printer bed as its window changes
  if (q.cat === 'cu' && p.end_face === autoEnd) {
    autoEnd = p.end_face = bedEnd(q, p, p.height > 0 ? p.height : START.ph, 25);
    if (base) base.end_face = autoEnd;
    const el = $('form').elements.end_face;
    if (el && el !== document.activeElement) el.value = show(p.end_face);
  }
  const d = derive(),
    err = q.cat ? problem(d) : 'Choose a category to start.';
  lock();
  $('msg').textContent = err;
  if ($('lockLen')) $('lockLen').textContent = p.template_length ? 'Unlock length' : 'Lock current length';
  showLength();
  const tight = RADII.some(k => wanted(k) + p.clearance < p.bit_diameter / 2 - 0.01);
  $('warn').textContent = [
    p.dados && p.rabbet_depth > 0
      ? 'Stop step unavailable with clamp slots on. The stop overhang is removed; turn clamp slots off to use it.'
      : '',
    tight
      ? `Corners smaller than the bit are cut at the bit radius (${show(p.bit_diameter / 2)} ${unit === 1 ? 'mm' : 'in'}). Chisel them to finish.`
      : ''
  ]
    .filter(Boolean)
    .join(' ');
  $('gen').disabled = !!err;
  $('gen').textContent = 'Generate STL';
  $('bedwarn').hidden = true;
  $('lipfix').hidden = true;
  if (!err) draw(d);
  else {
    $('finish').innerHTML = '';
    $('section').innerHTML = '';
    $('drawing').innerHTML = '';
    $('info').textContent = '';
    $('cutnote').textContent = '';
  }
  if (isHidden()) {
    const h = pockets(q);
    if (q.door < h.min - 0.01)
      $('warn').textContent +=
        ` ${isLock(q) ? 'This lock' : `The ${h.name} hinge`} needs a door at least ${show(h.min)} ${unit === 1 ? 'mm' : 'in'} thick.`;
    $('steps')
      .querySelectorAll('button')
      .forEach(b => b.setAttribute('aria-pressed', b.dataset.step === q.pocket));
    // both templates were generated together, so switching shows the other without waiting
    const made = !err && cache.get(JSON.stringify(p));
    if (made) {
      stl = made;
      $('dl').disabled = false;
      preview();
    }
  }
  $('dl').textContent = isHidden() ? `Download STL (${q.pocket})` : 'Download STL';
  showCheck();
}

const box = $('view'),
  scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(40, 1, 1, 10000);
let mesh = null,
  renderer = null,
  controls;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  box.append(renderer.domElement);
  camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.5));
  const resize = () => {
    renderer.setSize(box.clientWidth, box.clientHeight);
    camera.aspect = box.clientWidth / box.clientHeight;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(box);
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
} catch {
  box.textContent = '3D preview is unavailable in this browser.';
}

let grid = null;
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function paint() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('theme').textContent = dark ? 'Light mode' : 'Dark mode';
  if (grid) {
    scene.remove(grid);
    grid.geometry.dispose();
    grid = null;
  }
  if (!mesh) return;
  mesh.material.color.set(css('--model'));
  mesh.children[0].material.color.set(css('--edge'));
  const box = mesh.geometry.boundingBox,
    size = Math.ceil(mesh.geometry.boundingSphere.radius / 25) * 100;
  grid = new THREE.GridHelper(size, size / 25, css('--dim'), css(dark ? '--grid' : '--border'));
  grid.rotation.x = Math.PI / 2;
  grid.position.z = box.min.z - 0.5;
  grid.visible = mesh.visible;
  scene.add(grid);
}
$('theme').onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {}
  paint();
};
paint();

function preview() {
  if (!renderer) return;
  if (mesh) {
    scene.remove(mesh);
    mesh.geometry.dispose();
  }
  const g = new STLLoader().parse(stl.buffer);
  g.computeBoundingBox();
  const mid = g.boundingBox.getCenter(new THREE.Vector3());
  g.center();
  g.computeBoundingSphere();
  mesh = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  );
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), new THREE.LineBasicMaterial()));
  if (p.story_pole) {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(p.story_width, 2 * derive().half + 2 * 38.1, 38.1) /* 1.5in past each end */,
      new THREE.MeshStandardMaterial({ color: 0xc5ac95, emissive: 0x4a3b2e, transparent: true, opacity: 0.38, depthWrite: false })
    );
    box.position.set(p.back_set + p.story_width / 2 - mid.x, -mid.y, -19.05 - mid.z);
    mesh.add(box);
  }
  scene.add(mesh);
  paint();
  const r = g.boundingSphere.radius + (p.story_pole ? 38.1 : 0); // keep the backer ends in view
  camera.position.set(-r * 2.3, -r * 2.3, r * 2.5);
  controls.target.set(0, 0, 0);
  controls.update();
}

const cache = new Map();

// The check reads the outline from the screen, not from p, so it tests what the user is actually shown.
// Background check of each STL against the drawing (see audit.js)
const sending = new Set(),
  sent = new Set(); // failed checks logged this visit, by link
let checker = null,
  checked = null; // checked: { keys, state, issues }
// the mortise outline exactly as it is drawn
function outline() {
  const el = $('finish').querySelector('.cut'),
    length = el.getTotalLength(),
    steps = Math.ceil(length / 0.5);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const at = el.getPointAtLength((length * i) / steps);
    return [at.x, at.y];
  });
}
// each template's settings with the drawing that goes with them
function snapshot(jobs) {
  const keep = { ...p },
    pocket = q.pocket,
    first = jobs.length > 1 ? pocket : null;
  let shots = null;
  if (!derive().blank)
    try {
      shots = jobs.map((job, i) => {
        Object.assign(p, job);
        if (first) q.pocket = i ? (first === 'deep' ? 'shallow' : 'deep') : first;
        draw(derive());
        const drawn = outline(); // data-outside: the drawing already deals with its outside corners
        return {
          p: job,
          drawn,
          pocket: q.pocket,
          corners: $('finish').querySelector('[data-outside]') ? [] : outsideCorners(job, drawn)
        };
      });
    } catch (e) {
      console.warn(e);
    }
  Object.assign(p, keep);
  q.pocket = pocket;
  draw(derive());
  return shots;
}
function showCheck() {
  const here = checked && checked.keys.includes(JSON.stringify(p)) && !$('dl').disabled ? checked : null;
  $('audit').hidden = !here;
  $('failnote').hidden = here?.state !== 'bad';
  markLost(here);
  if (!here) return;
  $('audit').className = here.state;
  $('audit').innerHTML =
    here.state === 'ok'
      ? '✓ Virtual cut test passed: the STL cuts what the drawing shows.'
      : here.state === 'wait'
        ? 'Running the virtual cut test…'
        : here.state === 'skip'
          ? 'The virtual cut test could not run. Measure the print and test on scrap.'
          : `<b>Something isn’t right with this template. Don’t cut a door with it.</b><br>${sent.has(here.link) ? 'A report was sent for review.' : 'Copy the report and send it in for review.'}<ul></ul><button type="button" id="report">Copy report</button>`;
  if (here.state !== 'bad') return;
  here.issues.forEach(t =>
    $('audit')
      .querySelector('ul')
      .append(Object.assign(document.createElement('li'), { textContent: t }))
  );
  const text = `Template check failed (v0.9)\n${here.issues.join('\n')}\n${here.link}`;
  $('report').onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      $('report').textContent = 'Report copied';
    } catch {
      prompt('Copy this report:', text);
    }
  };
}
// red arcs on the drawing where the check found wood lost that the drawing didn't warn about
function markLost(here) {
  $('finish')
    .querySelectorAll('.lost')
    .forEach(e => e.remove());
  const cut = $('finish').querySelector('.cut');
  if (!cut) return;
  for (const c of here?.lost?.[here.keys.indexOf(JSON.stringify(p))] || []) {
    const arc = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    arc.setAttribute('class', 'lost');
    arc.setAttribute('d', `M${c.from}A${c.r} ${c.r} 0 0 ${c.sweep} ${c.to}`);
    arc.setAttribute('style', 'fill:none;stroke:#d0021b;stroke-width:1.4');
    cut.parentNode.append(arc);
  }
}
function check(shots, stls) {
  if (checker) checker.terminate();
  sync();
  const run = (checked = { keys: shots.map(s => JSON.stringify(s.p)), state: 'wait', issues: [], link: location.href });
  const results = [];
  const done = state => {
    run.state = state;
    checker?.terminate();
    checker = null;
    showCheck();
  };
  const next = i => {
    checker = new Worker('worker.js', { type: 'module' });
    checker.onerror = () => done('skip');
    checker.onmessage = ({ data }) => {
      if (data.error) {
        console.warn(data.error);
        return done('skip');
      }
      results.push(auditResult(shots[i].p, data.svg, shots[i].corners));
      checker.terminate();
      if (i + 1 < shots.length) return next(i + 1);
      run.worst = Math.max(...results.map(r => r.worst ?? 0));
      run.issues = results.flatMap((r, k) => r.issues.map(t => (shots.length > 1 ? `Template ${k + 1}: ` : '') + t));
      run.lost = results.map(r => r.lost || []);
      if (results.length > 1 && !sameHoles(results[0].holes, results[1].holes))
        run.issues.push('The two templates do not share screw holes.');
      console.info(`Template check: ${run.worst.toFixed(3)} mm`, run.issues);
      $('audit').dataset.worst = run.worst.toFixed(3);
      done(run.issues.length ? 'bad' : 'ok');
      if (live && run.issues.length && !sending.has(run.link)) {
        sending.add(run.link);
        logEvent('Conflict', run.issues.join('\n'), run.link)
          .then(ok => {
            if (ok) sent.add(run.link);
            showCheck();
          })
          .catch(e => {
            sending.delete(run.link);
            console.warn(e);
          });
      }
    };
    checker.postMessage({ source: auditSource(shots[i].p, shots[i].drawn), params: {}, files: { '/m.stl': stls[i] }, svg: true });
  };
  showCheck();
  try {
    next(0);
  } catch (e) {
    console.warn(e);
    done('skip');
  }
}
// Two-step hardware (hidden hinge, mortise lock): both STLs are made at once and must share screw holes.
// the template for the other pocket, with the same hold-down and fence choices
function paramsFor(pocket) {
  const other = { ...p };
  apply({ ...q, pocket }, other);
  [...plateKeep(), ...overridden()].filter(k => k !== 'story_pole').forEach(k => (other[k] = p[k]));
  return other;
}
$('gen').onclick = async () => {
  update();
  if ($('gen').disabled) return;
  $('gen').disabled = true;
  $('gen').textContent = 'Generating…';
  const fail = text => {
    update();
    $('msg').textContent = text;
  };
  try {
    const res = await fetch('door_template.scad', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Could not load the model file.');
    const source = await res.text();
    if ($('gen').textContent !== 'Generating…') return;
    const jobs = isHidden() ? [{ ...p }, paramsFor(q.pocket === 'deep' ? 'shallow' : 'deep')] : [{ ...p }],
      done = [];
    const run = i => {
      worker = new Worker('worker.js', { type: 'module' });
      worker.onerror = () => fail('The render engine could not start.');
      worker.onmessage = ({ data }) => {
        if (data.error) {
          // bad input is refused before this point, so a failure here is worth a look
          if (live && !sending.has(location.href)) {
            sending.add(location.href);
            logEvent('Generate failed', String(data.error).slice(0, 2000), location.href).catch(e => console.warn(e));
          }
          return fail(data.error);
        }
        done.push(data.stl);
        worker.terminate();
        worker = null;
        if (i + 1 < jobs.length) return run(i + 1);
        if (isHidden()) {
          cache.clear();
          jobs.forEach((j, k) => cache.set(JSON.stringify(j), done[k]));
        }
        const shots = snapshot(jobs);
        stl = done[0];
        $('gen').disabled = false;
        $('gen').textContent = 'Generate STL';
        $('dl').disabled = false;
        preview();
        if (shots && !derive().blank) check(shots, done);
      };
      worker.postMessage({ source, params: { ...jobs[i], label: JSON.stringify(markText()) } });
    };
    run(0);
  } catch (e) {
    fail(e.message);
  }
};
// engraved on the template so it is never used with the wrong bit or bushing
function markText() {
  const size = v => (unit === 1 ? show(v) : frac(v).replace('"', ''));
  return `DHD ${size(p.bit_diameter)}${unit === 1 ? '/' : ' | '}${size(p.bush_diameter)}`;
}
// hardware and finished mortise size in mm, e.g. butt-hinge_38.1x114.3mm
function fileName() {
  const mm = v => +v.toFixed(1),
    c = p.clearance;
  if (isHidden())
    return `${isLock(q) ? 'mortise-lock' : 'hidden-hinge'}_${mm(pockets(q).width)}x${mm(pockets(q).shallow)}mm_${q.pocket === 'deep' ? '2-deep' : '1-shallow'}-pocket`;
  const kind = {
    hi: 'butt-hinge',
    de: { face: 'faceplate', pull: 'edge-pull', pocket: 'pocket-lock' }[q.type],
    fp: 'flush-pull',
    st:
      { t: 't-strike', lip: 'full-lip-strike', dead: 'deadbolt-strike', uk: 'latch-strike' }[STRIKES[q.strike].like || q.strike] ||
      'pocket-strike',
    cu: 'custom'
  }[q.cat];
  if (!(p.width > 0 && p.height > 0)) return 'blank-template';
  const width = derive().open ? p.back_set + p.width / 2 + c : p.width + 2 * c;
  return `${kind || 'door-template'}_${mm(width)}x${mm(p.height + 2 * c)}mm`;
}
function downloadStl() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([stl], { type: 'model/stl' }));
  a.download = `${fileName()}.stl`;
  a.click();
  track('stl_download', { design: fileName() });
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('dl').onclick = () => agreed(downloadStl);
document.querySelector('.coffee').addEventListener('click', () => track('coffee_click'));
const sync2 = () => sync();
// Downloads ask you to accept the terms once per browser, and again if the terms change. Never in a share link.
const TERMS = '1';
let accepted = false,
  pending = null;
try {
  accepted = localStorage.getItem('dhd-terms') === TERMS;
} catch {}
function agreed(then) {
  if (accepted) return then();
  pending = then;
  $('agreebox').checked = false;
  $('agreego').disabled = true;
  $('agree').showModal();
}
$('agreebox').onchange = e => ($('agreego').disabled = !e.target.checked);
$('agreeno').onclick = () => $('agree').close();
$('agreego').onclick = () => {
  accepted = true;
  try {
    localStorage.setItem('dhd-terms', TERMS);
  } catch {}
  $('agree').close();
  pending?.();
};
$('termslink').onclick = $('readterms').onclick = e => {
  e.preventDefault();
  if ($('agree').open) $('agree').close();
  $('terms').open = true;
  $('terms').scrollIntoView({ block: 'start' });
};
// on a phone the columns stack, so the warnings move up to sit above the Generate button
const narrow = matchMedia('(max-width:1000px)');
function placeNotices() {
  const n = document.querySelector('.notices');
  if (narrow.matches) document.querySelector('.actions').before(n);
  else $('steps').before(n);
}
narrow.addEventListener('change', placeNotices);
placeNotices();
// PDF CHECK SHEET: isometric, drawings and a caliper table for whoever prints the template.
// Allowed error by size, borrowed from the ISO 2768 medium general tolerance (mm).
const limitFor = v => (v <= 30 ? 0.2 : v <= 120 ? 0.3 : v <= 400 ? 0.5 : 0.8);
// What to measure on the print. Targets are finished sizes (no print tolerance); each is marked on the top view.
function checks(d) {
  if (d.blank) return [];
  const rows = [],
    add = (name, from, to, at) => rows.push({ name, from, to, at, value: Math.abs(to - from) });
  if (d.open) add('Window: far edge to fence face', -d.w / 2, d.fence, d.neck ? d.neck.y / 2 : d.h / 4);
  else add('Window width', -d.w / 2, d.w / 2, d.h / 4);
  rows.at(-1).inside = true; // inside sizes show how much the print grew: the calibration uses them
  add('Window length', -d.h / 2, d.h / 2, -d.w / 4);
  Object.assign(rows.at(-1), { upright: true, inside: true });
  if (d.neck) add('Lip window length', -d.neck.y, d.neck.y, (d.neck.x + d.fence) / 2), Object.assign(rows.at(-1), { upright: true, inside: true });
  if (!d.open && !p.double_stop && p.fence_depth > 0) add('Window edge to fence face', d.w / 2, d.fence, -d.h * 0.25);
  if (d.rabbet && p.double_stop) add('Between the two stop faces', -d.step, d.stepFar, d.h * 0.38), (rows.at(-1).inside = true);
  else if (d.rabbet && p.step_pos && p.fence_depth > 0) add('Fence face to stop face', -d.step, d.fence, d.h * 0.38);
  rows.forEach((r, i) => (r.mark = 'ABCDEFGH'[i]));
  if (d.rabbet) rows.push({ mark: 'ABCDEFGH'[rows.length], name: 'Stop height (see section)', value: p.rabbet_depth, over: 0.25 });
  return rows;
}
const PRINT_STYLE = `svg{--line:#0d0f14;--dim:#1d5fc4;--solid:#d3ddec;--panel:#fff;font-family:Helvetica,Arial,sans-serif}
svg [stroke="#17252b"]{stroke:var(--line)}svg [fill="#17252b"],svg text{fill:var(--line)}
svg [stroke="#b8431f"]{stroke:var(--dim)}svg [fill="#e8d3a6"]{fill:var(--solid)}`;
// a copy of an on-screen drawing that stands alone, in the light colours, ready to turn into a picture
function printable(id, rows = []) {
  const svg = $(id).cloneNode(true),
    el = (name, attrs, text = '') => {
      const e = document.createElementNS('http://www.w3.org/2000/svg', name);
      Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
      e.textContent = text;
      return e;
    };
  const [, , w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
  const style = el('style', {}, PRINT_STYLE);
  svg.prepend(style);
  if (id !== 'drawing') svg.prepend($('drawing').querySelector('defs').cloneNode(true));
  const f = w / 48;
  for (const r of rows.filter(r => r.mark && 'from' in r)) {
    const [x1, y1, x2, y2] = r.upright ? [r.at, r.from, r.at, r.to] : [r.from, r.at, r.to, r.at];
    svg.append(el('path', { d: `M${x1} ${y1}L${x2} ${y2}`, style: `stroke:#d0021b;stroke-width:${f / 8};stroke-dasharray:${f / 2}` }));
    const x = x1 + (x2 - x1) * 0.12, // near one end, clear of the dimension figure
      y = y1 + (y2 - y1) * 0.12;
    svg.append(el('circle', { cx: x, cy: y, r: f * 0.75, style: `fill:#fff;stroke:#d0021b;stroke-width:${f / 8}` }));
    svg.append(el('text', { x, y: y + f * 0.36, 'font-size': f, 'font-weight': 'bold', 'text-anchor': 'middle', style: 'fill:#d0021b' }, r.mark));
  }
  const width = 1600,
    height = Math.round((width * h) / w);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  svg.setAttribute('width', width);
  svg.setAttribute('height', height);
  svg.removeAttribute('style');
  return [new XMLSerializer().serializeToString(svg), width, height];
}
// an undimensioned isometric of the model on screen, for looks
function isometric() {
  if (!mesh) return null;
  try {
    const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    gl.setSize(1400, 900);
    gl.setClearColor(0xffffff);
    const r = mesh.geometry.boundingSphere.radius * 1.05,
      cam = new THREE.OrthographicCamera((-r * 14) / 9, (r * 14) / 9, r, -r, 1, 10000);
    cam.up.set(0, 0, 1);
    cam.position.set(-r * 3, -r * 3, r * 3);
    cam.lookAt(0, 0, 0);
    const was = [mesh.material.color.getHex(), mesh.children[0].material.color.getHex()];
    mesh.material.color.set('#aebbd0');
    mesh.children[0].material.color.set('#0f2447');
    if (grid) grid.visible = false;
    gl.render(scene, cam);
    const image = { url: gl.domElement.toDataURL('image/jpeg', 0.9), w: 1400, h: 900 };
    mesh.material.color.setHex(was[0]);
    mesh.children[0].material.color.setHex(was[1]);
    if (grid) grid.visible = true;
    gl.dispose();
    gl.forceContextLoss();
    return image;
  } catch (e) {
    console.warn(e);
    return null;
  }
}
function switchPocket(step) {
  q.pocket = step;
  usePreset([...plateKeep(), ...overridden()]);
  buildForm();
  update();
  sync();
}
// everything for one template, gathered from the page before any waiting
function sheet() {
  const d = derive(true),
    rows = checks(d);
  return {
    title: isHidden() ? `Template: ${q.pocket} pocket` : 'Template',
    name: fileName().replace(/_/g, ' '),
    info: [...$('info').innerText.split('\n')].filter(Boolean),
    notes: [$('warn').textContent, $('bedwarn').hidden ? '' : $('bedwarn').innerText.replace(/\n/g, '. ')].filter(Boolean),
    check: $('audit').hidden ? 'The drawing check had not finished.' : $('audit').innerText.replace(/\s+/g, ' ').replace('Copy report', '').replace('✓ ', '').trim(),
    iso: isometric(),
    top: printable('drawing', rows),
    section: printable('section'),
    finish: d.blank ? null : printable('finish'),
    rows
  };
}
async function savePdf() {
  if (!stl) return;
  const sheets = [],
    first = q.pocket;
  if (isHidden()) {
    for (const step of ['shallow', 'deep']) {
      switchPocket(step);
      sheets.push(sheet());
    }
    switchPocket(first);
  } else sheets.push(sheet());
  const u = unit === 1 ? 'mm' : 'in',
    num = mm => (unit === 1 ? mm.toFixed(2) : (mm / 25.4).toFixed(3));
  const blocks = [];
  for (const [i, s] of sheets.entries()) {
    if (i) blocks.push({ page: true });
    blocks.push(
      { text: 'Dark Horse Design: door machining template check sheet', size: 15, bold: true },
      { text: `${s.title}. ${s.name}. Made ${new Date().toLocaleDateString('en-CA')}.` },
      {
        text: `Bit ${num(p.bit_diameter)} ${u}, guide bushing ${num(p.bush_diameter)} ${u}. Engraved "${markText()}". Use a guide bushing, not a bearing bit.`,
        bold: true
      },
      { text: s.info.join('.  '), size: 9 }
    );
    if (s.iso) blocks.push({ image: s.iso, height: 165 });
    blocks.push({ text: 'Top view (red letters match the table)', bold: true, gap: 6 }, { image: await svgImage(...s.top), height: 410 });
    blocks.push({ page: true }, { text: 'Section', bold: true }, { image: await svgImage(...s.section), height: 150 });
    if (s.finish) blocks.push({ text: 'Finished mortise', bold: true, gap: 4 }, { image: await svgImage(...s.finish), height: 270 });
    if (s.rows.length) {
      blocks.push(
        { text: 'Quality check: measure the print with good calipers', size: 12, bold: true, gap: 8 },
        {
          text: `Targets are the finished sizes. The ${num(p.tolerance)} ${u} print tolerance is already in the STL, so do not add it.`,
          gap: 2
        },
        {
          table: [
            ['Mark', 'Measure', `Target (${u})`, `Allowed (${u})`, 'Measured', 'Pass'],
            ...s.rows.map(r => [
              r.mark,
              r.name,
              num(r.value),
              r.over ? `+${num(r.over)} / -${num(limitFor(r.value))}` : `+/- ${num(limitFor(r.value))}`,
              '',
              ''
            ])
          ],
          widths: [36, 200, 70, 96, 80, 50]
        }
      );
    }
    blocks.push(
      { text: s.check, gap: 4 },
      ...s.notes.map(text => ({ text: `Warning: ${text}`, bold: true })),
      {
        text: 'Use at your own risk. No warranty. Check all dimensions against your hardware and test on scrap. Selling templates, prints or STL files needs written permission.',
        size: 9,
        gap: 6
      }
    );
  }
  sync();
  blocks.push({ text: 'Open this design in the app (click here)', bold: true, gap: 8, link: location.href });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(makePdf(blocks));
  a.download = `${fileName().replace(/_[12]-(shallow|deep)-pocket$|_(1-shallow|2-deep)-pocket$/, '')}_check-sheet.pdf`;
  a.click();
  track('pdf_download', { design: fileName() });
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('pdf').onclick = () => agreed(savePdf);
// available whenever the STL is
new MutationObserver(() => ($('pdf').disabled = $('dl').disabled)).observe($('dl'), { attributes: true, attributeFilter: ['disabled'] });

// flush pulls, T-strikes and pocket door hardware start square; everything else starts at the usual radius
// choosing from the menus always lands on the preset that is current; a saved link keeps the one it names
function freshen() {
  q.size = current('sizes', q.size);
  q.hmodel = current('hinges', q.hmodel);
  q.strike = current('strikes', q.strike);
  q.plate = current('plates', q.plate);
  if (SIZES[q.size].recess) q.recess = SIZES[q.size].recess;
  if (q.pull !== 'custom') {
    q.pull = current('pulls', q.pull);
    Object.assign(q, { pw: PULLS[q.pull].width, ph: PULLS[q.pull].length });
  }
}
const cornerFor = () =>
  q.cat === 'fp' || (q.cat === 'st' && (q.strike === 't' || STRIKES[q.strike].pocket)) || (q.cat === 'de' && q.type === 'pocket')
    ? 0
    : START.corner;
$('type').onchange = e => {
  closeAdv();
  if (q.cat === 'de' && (q.type === 'mortise' || e.target.value === 'mortise')) {
    q.type = e.target.value;
    q.plate = Object.keys(PLATES).find(k => PLATES[k].type === q.type && shown('plates', k)) || q.plate;
    q.bevel = BEVEL[q.type];
    q.corner = cornerFor();
    q.pocket = 'shallow';
    Object.assign(q, NO_OVERRIDES);
    FIELDS.forEach(f => {
      if (!SHOP.includes(f[0])) p[f[0]] = f[2];
    });
    Object.assign(p, HIDDEN);
    usePreset();
    buildForm();
    update();
    sync();
    return;
  }
  if (q.cat === 'hi') {
    q.htype = e.target.value;
    Object.assign(q, NO_OVERRIDES);
    FIELDS.forEach(f => {
      if (!SHOP.includes(f[0])) p[f[0]] = f[2];
    });
    Object.assign(p, HIDDEN);
    usePreset();
    buildForm();
    update();
    sync();
    return;
  }
  if (q.cat === 'st') {
    q.strike = e.target.value;
    q.corner = cornerFor();
    usePreset(KEEP.filter(x => !['fence_bevel', 'story_pole', 'open_fence'].includes(x)));
    buildForm();
    update();
    sync();
    return;
  }
  if (q.cat !== 'de') return;
  q.type = e.target.value;
  q.plate = Object.keys(PLATES).find(k => PLATES[k].type === q.type && shown('plates', k));
  q.bevel = BEVEL[q.type];
  q.corner = cornerFor();
  usePreset(plateKeep().filter(x => x !== 'fence_bevel'));
  buildForm();
  update();
  sync();
};
$('cat').onchange = e => {
  if (!e.target.value) return goStart();
  setLanding(false);
  closeAdv();
  q.cat = e.target.value;
  freshen();
  Object.assign(q, NO_OVERRIDES);
  q.pocket = 'shallow';
  q.corner = cornerFor();
  q.bevel = BEVEL[q.type];
  FIELDS.forEach(f => {
    if (!SHOP.includes(f[0])) p[f[0]] = f[2];
  });
  Object.assign(p, HIDDEN);
  if (q.cat === 'cu') makeBlank();
  usePreset();
  if (q.cat === 'cu') base = { ...p };
  buildForm();
  update();
  sync2();
};
// Advanced starts closed for each new preset or link; its summary still counts what is changed
const closeAdv = () => {
  if ($('adv')) $('adv').open = false;
};
// a different plate size changes how much clamp room fits, so the end length is worked out again
const plateKeep = () => KEEP.filter(x => x !== 'end_face');
$('shop').oninput = e => {
  if (e.target.name === 'q_printer') {
    q.printer = e.target.value;
    const s = PRINTERS[q.printer];
    if (s) {
      q.bed_x = s.x;
      q.bed_y = s.y;
    }
    usePreset([...plateKeep(), ...overridden()]);
    remember({ printer: q.printer, bed_x: q.bed_x, bed_y: q.bed_y });
    buildForm();
    update();
    sync();
    if (!s && q.cat) {
      $('adv').open = true;
      $('form').elements.q_bed_x.focus();
    }
    return;
  }
  p[e.target.name] = +e.target.value * unit;
  if (e.target.value !== '') remember({ [e.target.name]: p[e.target.name] });
  usePreset([...(isHidden() ? plateKeep() : KEEP), ...overridden()]);
  update();
  sync();
};
$('form').oninput = e => {
  if (e.target.name.startsWith('q_')) {
    const k = e.target.name.slice(2);
    q[k] =
      e.target.type === 'checkbox'
        ? +e.target.checked
        : ['size', 'plate', 'pull', 'hmodel'].includes(k)
          ? e.target.value
          : +e.target.value * (k === 'corner' || k === 'bevel' ? 1 : unit);
    // clearing a field means "use the preset" (0); typing 0 is something else (-1)
    if (k in NO_OVERRIDES && e.target.value !== '' && +e.target.value <= 0) q[k] = -1;
    if (k === 'pull' && PULLS[q.pull]) {
      q.pw = PULLS[q.pull].width;
      q.ph = PULLS[q.pull].length;
    }
    if (k === 'bed_x' || k === 'bed_y') {
      q.printer = 'custom';
      $('shop').querySelector('[name=q_printer]').value = 'custom';
      if (q[k] > 0) remember({ printer: 'custom', bed_x: q.bed_x, bed_y: q.bed_y });
    }
    if (k === 'hmodel') Object.assign(q, NO_OVERRIDES);
    if (k === 'pw' || k === 'ph') {
      q.pull = 'custom';
      $('form').elements.q_pull.value = 'custom';
    }
    if (k === 'size' && SIZES[q.size].recess) q.recess = SIZES[q.size].recess;
    // a new pull length needs its end length worked out again
    const keep =
      k === 'bevel'
        ? KEEP.filter(x => x !== 'fence_bevel')
        : isHidden() || ['pull', 'ph', 'plate', 'bed_x', 'bed_y'].includes(k)
          ? plateKeep()
          : KEEP;
    usePreset([...keep, ...overridden().filter(x => !drives(k).includes(x))]);
    if (['size', 'plate', 'pull', 'hmodel'].includes(k)) {
      closeAdv();
      buildForm();
    } else refresh();
    update();
    sync();
    return;
  }
  const t = e.target;
  p[t.name] = t.type === 'checkbox' ? t.checked : +t.value * (DEG.includes(t.name) ? 1 : unit);
  if ([...RADII, 'inside_radius'].includes(t.name) && t.value !== '' && +t.value === 0) p[t.name] = SQUARE;
  update();
  sync();
};
$('form').onsubmit = e => e.preventDefault();
$('form').addEventListener(
  'toggle',
  () => {
    const d = derive();
    if (q.cat && !problem(d)) draw(d);
  },
  true
); // corner numbers follow Advanced
$('form').onfocusout = () => setTimeout(showLength);
$('steps').onclick = e => {
  const step = e.target.dataset.step;
  if (!step || step === q.pocket) return;
  q.pocket = step;
  usePreset([...plateKeep(), ...overridden()]);
  buildForm();
  update();
  sync();
};
$('lipfix').onclick = () => {
  q.chisel = q.chisel ? 0 : 1;
  usePreset([...KEEP, ...overridden()]);
  buildForm();
  update();
  sync();
};
$('units').onchange = e => {
  unit = +e.target.value;
  remember({ unit });
  cache.clear();
  buildForm();
  update();
  sync(); // the engraving follows the units
};
// Shop settings are kept on this device. Only what you edit is saved, so opening someone's link never overwrites them.
const SHOP_KEY = 'dhd-shop';
function stored() {
  try {
    return JSON.parse(localStorage.getItem(SHOP_KEY)) || {};
  } catch {
    return {};
  }
}
function remember(values) {
  try {
    localStorage.setItem(SHOP_KEY, JSON.stringify({ ...stored(), ...values }));
  } catch {}
}
function restoreShop() {
  const s = stored();
  SHOP.forEach(k => {
    if (s[k] >= 0 && s[k] <= 1000) p[k] = s[k];
  });
  if (s.unit === 25.4) $('units').value = String((unit = 25.4));
  if (PRINTERS[s.printer]) Object.assign(q, { printer: s.printer, bed_x: PRINTERS[s.printer].x, bed_y: PRINTERS[s.printer].y });
  else if (s.printer === 'custom' && s.bed_x > 0 && s.bed_y > 0)
    Object.assign(q, { printer: 'custom', bed_x: s.bed_x, bed_y: s.bed_y });
}

// Share links: the address bar follows your edits; an opened link is left as-is until you change something.
const sync = () => {
  $('linknote').textContent = '';
  history.replaceState(null, '', encode(p, unit, q));
};

// a flush pull template with the window left out
function makeBlank() {
  const shop = SHOP.map(k => [k, p[k]]);
  apply({ ...q, cat: 'fp', corner: 0 }, p);
  shop.forEach(([k, v]) => (p[k] = v));
  Object.assign(p, { width: 0, height: 0, inside_radius: START.corner, dados: false });
  autoEnd = p.end_face;
}
let autoEnd = null; // the custom plate's end length, while it is still ours to adjust

// LANDING PAGE: a first visit shows a sample with everything but the category menu greyed out.
let landing = false;
function setLanding(on) {
  landing = on;
  document.body.classList.toggle('landing', on);
  ['start', 'sample', 'coachcat'].forEach(id => ($(id).hidden = !on));
  [$('subrow'), $('form'), $('info'), document.querySelector('.actions')].forEach(e => (e.inert = on));
  if (on) $('cat').value = '';
}

let opened = false,
  loaded = false;
function loadLink() {
  const link = decode(location.hash),
    first = !opened && !link;
  opened = true;
  // first visit without a shared link: open on a hidden hinge, to show what the app does
  if (first) {
    freshen();
    Object.assign(q, { cat: 'hi', htype: 'hidden' });
  }
  if (link) {
    FIELDS.forEach(f => (p[f[0]] = f[2])); // settings newer than the link keep their defaults
    Object.assign(p, HIDDEN);
    Object.assign(p, link.values);
    q = { ...START, cat: 'cu', ...link.quick };
    if (q.cat === 'he' || q.cat === 'jb') q.cat = 'hi';
    unit = link.unit;
    $('units').value = String(unit);
  }
  if (!link && !loaded) restoreShop();
  loaded = true;
  base = null;
  if (first) usePreset();
  else if (isPreset()) {
    base = { ...p };
    apply(q, base);
  } // keep the link's values; just note the preset's
  setLanding(first);
  closeAdv();
  buildForm();
  update();
  if (first && !$('gen').disabled) $('gen').click(); // show the 3D model straight away
  $('linknote').textContent = link ? link.warning : '';
}

$('share').onclick = async () => {
  sync();
  try {
    await navigator.clipboard.writeText(location.href);
    $('linknote').textContent = 'Link copied.';
  } catch {
    $('linknote').textContent = 'Copy the link from the address bar.';
  }
};
// PRINTER CALIBRATION: every face of the model is set back by the print tolerance, so an inside size prints
// off target by twice the difference between the tolerance used and the one this printer and filament need.
let calRows = [],
  calNew = null;
const calNum = mm => (unit === 1 ? mm.toFixed(2) : (mm / 25.4).toFixed(3));
function calOpen() {
  const d = derive(true),
    u = unit === 1 ? 'mm' : 'in';
  calRows = problem(derive()) ? [] : checks(d).filter(r => r.inside);
  $('caldesign').textContent = calRows.length
    ? `This design: ${fileName().replace(/_/g, ' ')}`
    : 'This design has no window to measure. Choose a template with a mortise window.';
  $('calwas').value = calNum(p.tolerance);
  $('calwas').disabled = !calRows.length;
  $('calrows').replaceChildren(
    ...calRows.map(r => {
      const label = document.createElement('label'),
        input = Object.assign(document.createElement('input'), { type: 'number', step: 'any', min: 0, placeholder: 'measured' });
      label.append(`${r.mark}. ${r.name}: target ${calNum(r.value)} ${u}`, input);
      return label;
    })
  );
  calWork();
  $('cal').showModal();
}
function calWork() {
  const u = unit === 1 ? 'mm' : 'in',
    was = $('calwas').value === '' ? NaN : +$('calwas').value * unit,
    inputs = [...$('calrows').querySelectorAll('input')],
    got = calRows.flatMap((r, i) => (+inputs[i].value > 0 ? [{ ...r, measured: +inputs[i].value * unit }] : []));
  const say = text => ($('calresult').textContent = text);
  calNew = null;
  $('calsave').hidden = true;
  $('calnote').textContent = '';
  if (!got.length || !(was >= 0)) return say('');
  const wrong = got.find(r => Math.abs(r.measured - r.value) > 2);
  if (wrong) return say(`${wrong.mark} is more than ${calNum(2)} ${u} from its target. Check the figure, the units and that this is the design you printed.`);
  const each = got.map(r => was + (r.value - r.measured) / 2),
    need = each.reduce((a, b) => a + b, 0) / each.length,
    good = Math.abs(need - was) < 0.05;
  calNew = good ? was : Math.min(1, Math.max(0, +(Math.round(need * 20) / 20).toFixed(2)));
  const text = good
    ? `Congratulations, your printer setting is correct. Keep print tolerance at ${calNum(was)} ${u}.`
    : `Set print tolerance to ${calNum(calNew)} ${u} (it was ${calNum(was)} ${u}). The window printed ${need > was ? 'small' : 'large'}. Print again and re-check.`;
  const extra = [
    Math.max(...each) - Math.min(...each) > 0.1
      ? 'Your measurements disagree with each other. Measure again. If they still do, the cause is shrinkage or printer axis calibration, which tolerance cannot fix.'
      : '',
    need < -0.025 || need > 0.6 ? 'That is outside the usual range. Check your filament flow setting.' : '',
    got.length < calRows.length ? 'Fill in every size for a better result.' : ''
  ];
  say([text, ...extra].filter(Boolean).join(' '));
  $('calsave').hidden = false;
  $('caluse').textContent = `Use ${calNum(calNew)} ${u}`;
}
function calUse() {
  p.tolerance = calNew;
  remember({ tolerance: p.tolerance });
  usePreset([...(isHidden() ? plateKeep() : KEEP), ...overridden()]);
  buildForm();
  update();
  sync();
  $('calnote').textContent = 'Saved on this device. Generate the STL again before printing.';
}
$('calopen').onclick = calOpen;
$('cal').oninput = calWork;
$('caluse').onclick = calUse;
$('callink').onclick = async () => {
  calUse();
  try {
    await navigator.clipboard.writeText(location.href);
    $('calnote').textContent = 'Link copied. Generate the STL again before printing.';
  } catch {
    $('calnote').textContent = `Copy this link: ${location.href}`;
  }
};
// back to the landing page: a fresh load without the design in the address
function goStart() {
  history.replaceState(null, '', location.pathname + location.search);
  location.reload();
}
document.querySelectorAll('.tostart').forEach(b => (b.onclick = goStart));
$('simwhat').onclick = () => $('simhelp').showModal();
$('failnote').onclick = () => $('audit').scrollIntoView({ block: 'center', behavior: 'smooth' });
addEventListener('hashchange', loadLink);
loadLink();
