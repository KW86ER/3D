import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { STLLoader } from './vendor/STLLoader.js';
import { encode, decode } from './share.js';

const FIELDS = [
  ['width', 'Mortise width', 76.2], ['height', 'Mortise length', 152.4], ['inside_radius', 'Mortise corner radius', 15.875],
  ['template_thick', 'Template thickness', 19.05], ['fence_depth', 'Fence depth', 44.45], ['back_set', 'Backset (fence to mortise centre)', 76.2],
  ['bit_diameter', 'Bit diameter', 12.7], ['bush_diameter', 'Bushing diameter', 15.875],
  ['fence_bevel', 'Fence bevel (°)', 0], ['template_face', 'Template border', 38.1],
  ['tolerance', 'Clearance per side', 0.25],
  ['face_screws', 'Top screw holes', true], ['fence_screws', 'Fence screw holes', true], ['dados', 'Clamp slots', false],
  ['r_top_far', 'Corner A', 0], ['r_top_fence', 'Corner B (fence side)', 0], ['r_bottom_fence', 'Corner C (fence side)', 0], ['r_bottom_far', 'Corner D', 0],
  ['step_pos', 'Door thickness', 0], ['jamb_clearance', 'Jamb clearance', 1.5875], ['rabbet_depth', 'Stop height', 0], ['ledge_width', 'Stop overhang', 25],
  ['story_pole', 'Story pole', false], ['story_width', 'Story pole width', 19.05],
  ['template_length', 'Template length', 0]];
const SIMPLE = ['width', 'height', 'inside_radius', 'template_thick', 'fence_depth', 'back_set', 'bit_diameter', 'bush_diameter'];
const ADVANCED = FIELDS.filter(f => !SIMPLE.includes(f[0]));
const RADII = ['r_top_far', 'r_top_fence', 'r_bottom_far', 'r_bottom_fence'];
const AUTO = ['step_pos', 'template_length', ...RADII];
const HINTS = { template_length: 'Blank = automatic. Use the same length to reuse screw holes.',
  step_pos: 'Leave blank for automatic size.', rabbet_depth: 'For jambs only. 0 = no stop step. Requires clamp slots off.' };
const $ = id => document.getElementById(id);
const p = Object.fromEntries(FIELDS.map(f => [f[0], f[2]]));
Object.assign(p, { screw_diameter: 4.5, head_diameter: 9 }); // #8 flat head wood screw (mm)
let unit = 1, stl = null, worker = null;
const show = mm => +(mm / unit).toFixed(unit === 1 ? 2 : 4);
const DEG = ['fence_bevel'];

function buildForm() {
  const field = ([k, name]) => ({ face_screws: '<h3>Hold-down</h3>', r_top_far: '<h3>Corner radii</h3>', step_pos: '<h3>Jamb settings</h3>', story_pole: '<h3>Story pole</h3>', template_length: '<h3>Screw hole reuse</h3>' }[k] || '') + (typeof p[k] === 'boolean'
    ? `<label>${name}<input type="checkbox" name="${k}" ${p[k] ? 'checked' : ''}></label>`
    : `<label>${name}<input type="number" step="any" name="${k}" value="${AUTO.includes(k) && !p[k] ? '' : DEG.includes(k) ? p[k] : show(p[k])}" ${AUTO.includes(k) ? 'placeholder="auto"' : ''}></label>`) + (k === 'template_length' ? `<button type="button" id="lockLen">${p[k] ? 'Unlock length' : 'Lock current length'}</button><br>` : '') + (HINTS[k] ? `<small>${HINTS[k]}</small>` : '');
  const open = $('adv')?.open;
  $('form').innerHTML = FIELDS.filter(f => SIMPLE.includes(f[0])).map(field).join('')
    + `<details id="adv" ${open ? 'open' : ''}><summary id="advsum"></summary><button type="button" id="reset">Reset advanced settings</button>${ADVANCED.map(field).join('')}</details>`;
  $('lockLen').onclick = () => { p.template_length = p.template_length ? 0 : +(2 * derive().half).toFixed(2); buildForm(); update(); sync(); };
  $('reset').onclick = () => { ADVANCED.forEach(f => p[f[0]] = f[2]); buildForm(); update(); sync(); };
  lock();
}
const lock = () => {
  $('form').elements.story_width.disabled = !p.story_pole;
  ['rabbet_depth', 'ledge_width'].forEach(k => { $('form').elements[k].disabled = p.dados; });
  const n = ADVANCED.filter(f => p[f[0]] !== f[2]).length;
  $('advsum').textContent = n ? `Advanced (${n} changed)` : 'Advanced';
};
const radius = k => p[k] || p.inside_radius;

function derive() {
  const o = (p.bush_diameter - p.bit_diameter) / 2 + p.tolerance;
  const d = { o, w: p.width + 2 * o, h: p.height + 2 * o, r: p.inside_radius + o,
    half: p.template_length ? p.template_length / 2 : p.height / 2 + p.template_face + o, fence: p.back_set + p.tolerance + (p.story_pole ? p.story_width : 0) };
  d.right = d.fence + p.template_thick;
  d.step = p.step_pos ? p.step_pos + p.jamb_clearance - 2 * p.tolerance - p.back_set : p.width / 2 + p.template_face + o;
  d.rabbet = !p.dados && p.rabbet_depth > 0;
  d.depth = d.rabbet ? p.rabbet_depth + p.tolerance : 0;
  d.left = -(d.step + (d.rabbet ? p.ledge_width : 0));
  return d;
}

function problem(d) {
  const zeroOk = ['tolerance', 'jamb_clearance', 'rabbet_depth', 'fence_depth', ...AUTO];
  if (Object.entries(p).some(([k, v]) => typeof v === 'number' && !DEG.includes(k) && !(v > 0) && !(v === 0 && zeroOk.includes(k)))) return 'Values must be positive (fence depth, stop height and clearance may be 0).';
  const n = v => `${show(v)} ${unit === 1 ? 'mm' : 'in'}`;
  if (Object.values(p).some(v => v > 1000)) return 'Values must be 1000 mm or less.';
  if (Math.abs(p.fence_bevel) > 5) return 'Fence bevel must be between -5 and 5 degrees.';
  if (p.bush_diameter <= p.bit_diameter) return 'Bushing must be larger than the bit.';
  const [a, b, c, e] = RADII.map(radius), over = (x, y) => x + y > 0.01;
  if ([a, b, c, e].some(r => r + p.tolerance < p.bit_diameter / 2)) return 'Corner radius cannot be smaller than the bit radius.';
  if (over(a + b - p.width, 0) || over(c + e - p.width, 0) || over(a + c - p.height, 0) || over(b + e - p.height, 0)) return 'Two neighbouring corner radii are too large for that side of the mortise.';
  const end = Math.max(6, p.dados ? 19.05 : 0, p.face_screws ? 13.7 + p.head_diameter / 2 : 0);
  if (d.half - d.h / 2 < end - 0.01) return p.template_length
    ? `Template length too short for this mortise. Minimum ${n(d.h + 2 * end)}.`
    : `Template border too narrow. Minimum ${n(end + d.o - p.tolerance * 0)}.`;
  if (p.dados && p.template_thick <= 10.7) return 'Thickness must be more than 10.7 mm (clamp slot depth).';
  if (d.w / 2 - d.fence > 0.01) return `Mortise too wide for this backset. Maximum mortise width ${show(2 * (d.fence - d.o))} ${unit === 1 ? 'mm' : 'in'}.`;
  if (p.template_thick < 6) return `Template thickness must be at least ${n(6)}.`;
  const minStep = d.w / 2 + (d.rabbet ? 0 : 6);
  if (d.step < minStep - 0.01) return `${d.rabbet ? 'Door thickness' : 'Template inside width'} must be at least ${n(p.step_pos ? minStep - p.jamb_clearance + 2 * p.tolerance + p.back_set : minStep + d.fence)}.`;
  if (d.rabbet && p.template_thick - d.depth < 5.99) return `Stop height too large. Maximum ${n(p.template_thick - 6 - p.tolerance)} at this template thickness.`;
  if (p.face_screws || p.fence_screws) {
    if (p.head_diameter <= p.screw_diameter || p.head_diameter > 14) return 'Screw head must be larger than the hole and no more than 14 mm.';
    if (p.fence_screws && p.fence_depth > 0 && p.fence_depth < p.head_diameter + 6) return `Fence screws need a fence at least ${n(p.head_diameter + 6)} deep.`;
  }
  return '';
}

function windowPath(d) {
  // order: top-left, top-right, bottom-right, bottom-left (SVG)
  let [a, b, c, e] = ['r_top_far', 'r_top_fence', 'r_bottom_fence', 'r_bottom_far'].map(k => radius(k) + d.o);
  const x = d.w / 2, y = d.h / 2, arc = (r, px, py) => `A${r} ${r} 0 0 1 ${px} ${py}`;
  return `M${-x + a} ${-y}H${x - b}${arc(b, x, -y + b)}V${y - c}${arc(c, x - c, y)}H${-x + e}${arc(e, -x, y - e)}V${-y + a}${arc(a, -x + a, -y)}Z`;
}

const lean = () => p.fence_depth * Math.tan(p.fence_bevel * Math.PI / 180);

function corners(d, f) {
  // A top left, B top right, C bottom right, D bottom left
  const x = d.w / 2 - 1.5 * f, y = d.h / 2 - 1.5 * f;
  return [['A', -x, -y], ['B', x, -y], ['C', x, y], ['D', -x, y]]
    .map(([t, cx, cy]) => `<text x="${cx}" y="${cy + f / 2}" font-weight="bold">${t}</text>`).join('');
}

const span = (d, f) => [d.left - 7 * f, d.right - d.left + 11.2 * f + Math.abs(lean())];

function section(d, f, dim) {
  // Cut through the middle of the jig; drawing y = -model z
  const { left: L, right: R } = d, T = p.template_thick, D = p.fence_depth, F = d.fence, W = d.w / 2, k = lean();
  const poly = pts => `<polygon points="${pts.map(q => q.join(',')).join(' ')}"/>`;
  const rd = d.depth;
  const farPart = d.rabbet ? [[L, -T], [-W, -T], [-W, 0], [-d.step, 0], [-d.step, -rd], [L, -rd]] : [[L, -T], [-W, -T], [-W, 0], [L, 0]];
  const pole = p.story_pole ? 38.1 : 0, low = Math.max(D, pole), [x0, width] = span(d, f); // pole shown 1.5in long
  const top = Math.max(T + 4 * f, T / 2 + 10 * f), bottom = Math.max(low + 5 * f, low / 2 + 9 * f); // room for rotated labels
  $('section').setAttribute('viewBox', `${x0} ${-top} ${width} ${top + bottom}`);
  $('section').innerHTML = `<g fill="#e8d3a6" stroke="#17252b" stroke-width="${f / 8}">
    ${poly(farPart)}${poly([[W, -T], [R, -T], [R, 0], [W, 0]])}
    ${pole ? `<rect x="${F - p.story_width}" y="0" width="${p.story_width}" height="${pole}" fill="#8b5a2b" stroke="none"/><path d="M${F - p.story_width} ${pole}V0H${F}V${pole}" fill="none"/><text transform="translate(${F - p.story_width / 2} ${pole / 2}) rotate(-90)" text-anchor="middle" dominant-baseline="central" stroke="none" style="fill:#fff" font-size="${Math.min(f * 1.2, p.story_width * 0.8)}">${unit === 1 ? `${show(p.story_width)} mm` : frac(p.story_width)}</text>` : ''}
    ${D ? poly([[F, 0], [R, 0], [R - k, D], [F - k, D]]) : ''}
    ${p.dados ? `<path d="M${L} ${-T + 10.7}H${-W}M${W} ${-T + 10.7}H${R}" stroke-dasharray="${f / 2}"/>` : ''}</g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    ${dim(L - (rd ? 5.6 : 2) * f, -T, L - (rd ? 5.6 : 2) * f, 0, 'Template thickness')}
    ${rd ? dim(L - 2 * f, -rd, L - 2 * f, 0, 'Stop') + dim(L, -T - 2.4 * f, -d.step, -T - 2.4 * f, 'Stop overhang') : ''}
    ${D ? dim(R + 2 * f, 0, R + 2 * f, D, 'Fence depth') : ''}
    ${dim(-d.step, low + 3 * f, F, low + 3 * f, p.step_pos ? 'Fence to stop' : 'Template inside width')}
    ${D && p.fence_bevel ? `<text x="${F - 4 * f}" y="${D}">Fence bevel ${p.fence_bevel}°</text>` : ''}</g>`;
}

// Millimetres as a fraction of an inch to the nearest 1/64 (plain number in mm mode)
function frac(mm) {
  if (unit === 1) return show(mm);
  const n = Math.round(Math.abs(mm) / 25.4 * 64), whole = Math.floor(n / 64);
  let num = n % 64, den = 64;
  while (num && num % 2 === 0) { num /= 2; den /= 2; }
  return `${mm < 0 && n ? '-' : ''}${[whole || '', num ? `${num}/${den}` : ''].filter(Boolean).join(' ') || 0}"`;
}

// The finished cut as seen on the door or jamb; the fence edge is on the right, ends left open.
function finished(d, f, dim) {
  const tol = p.tolerance, W = p.width / 2 + tol, H = p.height / 2 + tol, [x0, width] = span(d, f);
  const edge = p.back_set + tol, other = p.step_pos ? edge - p.step_pos : null;
  const stop = p.step_pos && p.rabbet_depth > 0 ? other - p.jamb_clearance : null;
  const top = -H - 3 * f, bottom = H + 3 * f, left = stop ?? other ?? x0;
  const line = (x, dash = '') => `<path d="M${x} ${top}V${bottom}" ${dash}/>`;
  const rows = [['Edge', W, edge], ['', -W, W], ...(other === null ? [] : [['To door edge', other, -W]]), ...(stop === null ? [] : [['To stop', stop, -W]])];
  const height = bottom - top + (rows.length * 3.4 + 2) * f;
  $('finish').setAttribute('viewBox', `${x0} ${top - 2 * f} ${width} ${height}`);
  $('finish').innerHTML = `<rect x="${left}" y="${top}" width="${edge - left}" height="${bottom - top}" fill="#e8d3a6" opacity=".35"/>
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}">
    ${line(edge)}${other === null ? '' : line(other)}${stop === null ? '' : line(stop, `stroke-dasharray="${f / 2}"`)}
    <path d="${windowPath({ o: tol, w: 2 * W, h: 2 * H })}" style="fill:var(--panel)"/></g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    <text x="0" y="${top - f / 2}" font-weight="bold">Finished mortise</text>
    ${dim(-W / 3, -H, -W / 3, H, '', frac)}
    ${rows.map(([label, a, b], i) => Math.abs(b - a) > 0.05 ? dim(a, bottom + (i * 3.4 + 1.6) * f, b, bottom + (i * 3.4 + 1.6) * f, label, frac) : '').join('')}</g>`;
}

function draw(d) {
  const { half: H, left: L, right: R } = d;
  const f = Math.max(R - L, 2 * H) / 40;
  const rect = (x, y, w, h, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`;
  const dim = (x1, y1, x2, y2, label, fmt = show) => {
    const x = (x1 + x2) / 2, y = (y1 + y2) / 2, vertical = x1 === x2;
    const flip = label && (vertical ? x1 < 0 : y1 < 0); // value on the drawing side, descriptor outside
    return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#b8431f" marker-start="url(#a)" marker-end="url(#a)"/>
      <text x="${x}" y="${flip ? y + f * 1.35 : y - f / 3}" ${vertical ? `transform="rotate(-90 ${x} ${y})"` : ''}>${fmt(Math.hypot(x2 - x1, y2 - y1))}</text>
      <text x="${x}" y="${flip ? y - f / 3 : y + f * 1.35}" ${vertical ? `transform="rotate(-90 ${x} ${y})"` : ''}>${label}</text>`;
  };
  const slot = H - 19.05;
  const [x0, width] = span(d, f);
  $('drawing').setAttribute('viewBox', `${x0} ${-H - 5 * f} ${width} ${2 * H + 13 * f}`);
  $('drawing').innerHTML = `<defs><marker id="a" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6"><path d="M4 0V8M1 4H7" stroke="#b8431f"/></marker></defs>
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}" vector-effect="non-scaling-stroke">
    ${rect(L, -H, R - L, 2 * H)}<path d="${windowPath(d)}"/>
    ${p.fence_depth ? rect(d.fence, -H, p.template_thick, 2 * H, `stroke-dasharray="${f / 2}"`) : ''}
    ${d.rabbet ? `<path d="M${-d.step} ${-H}V${H}" stroke-dasharray="${f / 2}"/>` : ''}
    ${p.face_screws ? [-1, 1].map(i => `<circle cx="0" cy="${i * (H - 12.7)}" r="${p.head_diameter / 2}"/>`).join('') : ''}
    ${p.dados ? rect(L, -slot - 12.7, R - L, 12.7, 'opacity=".35"') + rect(L, slot, R - L, 12.7, 'opacity=".35"') : ''}
    <path d="M${-f} 0H${f}M0 ${-f}V${f}"/></g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    ${dim(L, -H - 2 * f, R, -H - 2 * f, 'Overall')}
    ${dim(L - 2 * f, -H, L - 2 * f, H, 'Overall')}
    ${dim(-d.w / 2, d.h / 4, d.w / 2, d.h / 4, '')}
    ${dim(-d.w / 4, -d.h / 2, -d.w / 4, d.h / 2, '')}
    ${corners(d, f)}
    ${dim(0, H + 2 * f, d.fence, H + 2 * f, p.story_pole ? 'Backset + story pole' : 'Backset')}
    ${dim(-d.step, H + 5.4 * f, d.fence, H + 5.4 * f, p.step_pos ? 'Fence to stop' : 'Template inside width')}</g>`;
  section(d, f, dim);
  finished(d, f, dim);
  const u = unit === 1 ? 'mm' : 'in';
  $('info').innerHTML = `<b>Mortise size:</b> ${show(p.width + 2 * p.tolerance)} × ${show(p.height + 2 * p.tolerance)} ${u}, corner radius ${[...new Set(RADII.map(k => show(radius(k) + p.tolerance)))].join(' / ')}<br>
    <b>Mortise to fence:</b> ${show(p.back_set - p.width / 2)} ${u}${p.back_set - p.width / 2 < 3.99 ? ' <span style="color:#a11">(under 4 mm: fragile)</span>' : ''}<br>
    ${d.rabbet ? `<b>Stop overhang:</b> ${show(p.ledge_width)} ${u}, ${show(p.template_thick - d.depth)} thick<br>` : ''}
    <b>Print size:</b> ${show(R - L + Math.max(0, -lean()))} × ${show(2 * H)} × ${show(p.template_thick + p.fence_depth)} ${u}`;
}

function update() {
  if (worker) { worker.terminate(); worker = null; }
  stl = null; $('dl').disabled = true; if (mesh) mesh.visible = false; if (grid) grid.visible = false;
  const d = derive(), err = problem(d);
  lock(); $('msg').textContent = err;
  $('lockLen').textContent = p.template_length ? 'Unlock length' : 'Lock current length';
  $('warn').textContent = p.dados && p.rabbet_depth > 0 ? 'Stop step unavailable with clamp slots on. The stop overhang is removed; turn clamp slots off to use it.' : ''; $('gen').disabled = !!err; $('gen').textContent = 'Generate STL';
  if (!err) draw(d); else { $('finish').innerHTML = ''; $('section').innerHTML = ''; $('drawing').innerHTML = ''; $('info').textContent = ''; }
}

const box = $('view'), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 1, 10000);
let mesh = null, renderer = null, controls;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  box.append(renderer.domElement);
  camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.5));
  const resize = () => { renderer.setSize(box.clientWidth, box.clientHeight); camera.aspect = box.clientWidth / box.clientHeight; camera.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(box);
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
} catch { box.textContent = '3D preview is unavailable in this browser.'; }

let grid = null;
const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function paint() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('theme').textContent = dark ? 'Light mode' : 'Dark mode';
  if (grid) { scene.remove(grid); grid.geometry.dispose(); grid = null; }
  if (!mesh) return;
  mesh.material.color.set(css('--model'));
  mesh.children[0].material.color.set(css('--edge'));
  const box = mesh.geometry.boundingBox, size = Math.ceil(mesh.geometry.boundingSphere.radius / 25) * 100;
  grid = new THREE.GridHelper(size, size / 25, css('--dim'), css(dark ? '--grid' : '--border'));
  grid.rotation.x = Math.PI / 2; grid.position.z = box.min.z - 0.5; grid.visible = mesh.visible;
  scene.add(grid);
}
$('theme').onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  paint();
};
paint();

function preview() {
  if (!renderer) return;
  if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
  const g = new STLLoader().parse(stl.buffer);
  g.center(); g.computeBoundingSphere();
  mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), new THREE.LineBasicMaterial()));
  scene.add(mesh);
  paint();
  const r = g.boundingSphere.radius;
  camera.position.set(-r * 2.3, -r * 2.3, r * 2.5); controls.target.set(0, 0, 0); controls.update();
}

$('gen').onclick = async () => {
  update(); if ($('gen').disabled) return;
  $('gen').disabled = true; $('gen').textContent = 'Generating…';
  const fail = text => { update(); $('msg').textContent = text; };
  try {
    const res = await fetch('door_template.scad', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Could not load the model file.');
    const source = await res.text();
    if ($('gen').textContent !== 'Generating…') return;
    worker = new Worker('worker.js', { type: 'module' });
    worker.onerror = () => fail('The render engine could not start.');
    worker.onmessage = ({ data }) => {
      if (data.error) return fail(data.error);
      stl = data.stl; worker.terminate(); worker = null;
      $('gen').disabled = false; $('gen').textContent = 'Generate STL'; $('dl').disabled = false;
      preview();
    };
    worker.postMessage({ source, params: p });
  } catch (e) { fail(e.message); }
};
$('dl').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([stl], { type: 'model/stl' }));
  a.download = `door-template_${p.width}x${p.height}mm.stl`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('form').oninput = e => { const t = e.target; p[t.name] = t.type === 'checkbox' ? t.checked : +t.value * (DEG.includes(t.name) ? 1 : unit); update(); sync(); };
$('form').onsubmit = e => e.preventDefault();
$('units').onchange = e => { unit = +e.target.value; buildForm(); sync(); };
// Share links: the address bar follows your edits; an opened link is left as-is until you change something.
const sync = () => { $('linknote').textContent = ''; history.replaceState(null, '', encode(p, unit)); };

function loadLink() {
  const link = decode(location.hash);
  if (link) {
    FIELDS.forEach(f => p[f[0]] = f[2]); // settings newer than the link keep their defaults
    Object.assign(p, link.values);
    unit = link.unit; $('units').value = String(unit);
  }
  buildForm(); update();
  $('linknote').textContent = link ? link.warning : '';
  if (link && ADVANCED.some(f => p[f[0]] !== f[2])) $('adv').open = true; // never hide loaded settings
}

$('share').onclick = async () => {
  sync();
  try { await navigator.clipboard.writeText(location.href); $('linknote').textContent = 'Link copied.'; }
  catch { $('linknote').textContent = 'Copy the link from the address bar.'; }
};
addEventListener('hashchange', loadLink);
loadLink();
