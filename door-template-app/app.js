import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { STLLoader } from './vendor/STLLoader.js';

const FIELDS = [
  ['width', 'Cutout width', 76.2], ['height', 'Cutout height', 152.4], ['inside_radius', 'Corner radius', 15.875],
  ['template_face', 'Border around cutout', 38.1], ['template_thick', 'Template thickness', 19.05],
  ['fence_depth', 'Fence depth', 44.45], ['back_set', 'Backset (centre to fence)', 76.2],
  ['far_edge', 'Fence to far edge', 0], ['bit_diameter', 'Bit diameter', 12.7], ['bush_diameter', 'Bushing diameter', 15.875], ['tolerance', 'Clearance', 0.25]];
const $ = id => document.getElementById(id);
const p = Object.fromEntries(FIELDS.map(f => [f[0], f[2]]));
let unit = 1, stl = null, worker = null;
const show = mm => +(mm / unit).toFixed(unit === 1 ? 2 : 4);

function buildForm() {
  $('form').innerHTML = FIELDS.map(([k, name]) =>
    `<label>${name}<input type="number" step="any" name="${k}" value="${k === 'far_edge' && !p[k] ? '' : show(p[k])}" ${k === 'far_edge' ? 'placeholder="auto"' : ''}></label>`).join('');
}

function derive() {
  const o = (p.bush_diameter - p.bit_diameter) / 2 + p.tolerance;
  const d = { o, w: p.width + 2 * o, h: p.height + 2 * o, r: p.inside_radius + o,
    half: p.height / 2 + p.template_face + o, fence: p.back_set + p.tolerance };
  d.right = d.fence + p.template_thick;
  d.left = p.far_edge ? d.fence - p.far_edge : -(p.width / 2 + p.template_face + o);
  return d;
}

function problem(d) {
  if (Object.entries(p).some(([k, v]) => !(v > 0) && !((k === 'tolerance' || k === 'far_edge') && v === 0))) return 'Every value must be a positive number.';
  if (Object.values(p).some(v => v > 1000)) return 'Values must be 1000 mm or less.';
  if (p.bush_diameter <= p.bit_diameter) return 'Bushing must be larger than the bit.';
  if (2 * p.inside_radius > Math.min(p.width, p.height) + 0.01) return 'Corner radius is too large for this cutout.';
  if (d.r - (p.bush_diameter - p.bit_diameter) / 2 < p.bit_diameter / 2) return 'Corner radius cannot be smaller than the bit radius.';
  if (p.template_face + d.o < 19.05) return 'Border is too narrow: the clamp slots would break into the cutout.';
  if (p.template_thick <= 10.7) return 'Thickness must be more than 10.7 mm (clamp slot depth).';
  if (d.w / 2 - d.fence > 0.01) return `Too wide for this backset. Maximum width ${show(2 * (d.fence - d.o))} ${unit === 1 ? 'mm' : 'in'}.`;
  if (d.left > -d.w / 2 - 6) return `Fence to far edge must be at least ${show(d.fence + d.w / 2 + 6)} ${unit === 1 ? 'mm' : 'in'} (or blank for auto).`;
  return '';
}

function draw(d) {
  const { half: H, left: L, right: R } = d;
  const f = Math.max(R - L, 2 * H) / 40;
  const rect = (x, y, w, h, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`;
  const dim = (x1, y1, x2, y2, label) => {
    const x = (x1 + x2) / 2, y = (y1 + y2) / 2, vertical = x1 === x2;
    return `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="#b8431f" marker-start="url(#a)" marker-end="url(#a)"/>
      <text x="${x}" y="${y - f / 3}" ${vertical ? `transform="rotate(-90 ${x} ${y})"` : ''}>${label} ${show(Math.hypot(x2 - x1, y2 - y1))}</text>`;
  };
  const slot = H - 19.05;
  $('drawing').setAttribute('viewBox', `${L - 5 * f} ${-H - 5 * f} ${R - L + 8 * f} ${2 * H + 11 * f}`);
  $('drawing').innerHTML = `<defs><marker id="a" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="6" markerHeight="6"><path d="M4 0V8M1 4H7" stroke="#b8431f"/></marker></defs>
    <g fill="none" stroke="#17252b" stroke-width="${f / 8}" vector-effect="non-scaling-stroke">
    ${rect(L, -H, R - L, 2 * H)}${rect(-d.w / 2, -d.h / 2, d.w, d.h, `rx="${d.r}"`)}
    ${rect(d.fence, -H, p.template_thick, 2 * H, `stroke-dasharray="${f / 2}"`)}
    ${rect(L, -slot - 12.7, R - L, 12.7, 'opacity=".35"')}${rect(L, slot, R - L, 12.7, 'opacity=".35"')}
    <path d="M${-f} 0H${f}M0 ${-f}V${f}"/></g>
    <g stroke-width="${f / 10}" font-size="${f * 1.2}" text-anchor="middle" fill="#17252b">
    ${dim(L, -H - 2 * f, R, -H - 2 * f, 'Overall')}
    ${dim(L - 2 * f, -H, L - 2 * f, H, 'Overall')}
    ${dim(-d.w / 2, d.h / 4, d.w / 2, d.h / 4, 'Window')}
    ${dim(-d.w / 4, -d.h / 2, -d.w / 4, d.h / 2, 'Window')}
    ${dim(0, H + 2 * f, d.fence, H + 2 * f, 'Centre to fence')}
    ${dim(L, H + 4 * f, d.fence, H + 4 * f, 'Fence to far edge')}</g>`;
  const u = unit === 1 ? 'mm' : 'in';
  $('info').innerHTML = `<b>Finished cut:</b> ${show(p.width + 2 * p.tolerance)} × ${show(p.height + 2 * p.tolerance)} ${u}, corner radius ${show(d.r - (p.bush_diameter - p.bit_diameter) / 2)}<br>
    <b>Wood left at fence side:</b> ${show(p.back_set - p.width / 2)} ${u}${p.back_set - p.width / 2 < 3.99 ? ' <span style="color:#a11">(under 4 mm: fragile)</span>' : ''}<br>
    <b>Print size:</b> ${show(R - L)} × ${show(2 * H)} × ${show(p.template_thick + p.fence_depth)} ${u}`;
}

function update() {
  if (worker) { worker.terminate(); worker = null; }
  stl = null; $('dl').disabled = true; if (mesh) mesh.visible = false;
  const d = derive(), err = problem(d);
  $('msg').textContent = err; $('gen').disabled = !!err; $('gen').textContent = 'Generate STL';
  if (!err) draw(d); else { $('drawing').innerHTML = ''; $('info').textContent = ''; }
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

function preview() {
  if (!renderer) return;
  if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
  const g = new STLLoader().parse(stl.buffer);
  g.center(); g.computeBoundingSphere();
  mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd9a441, flatShading: true }));
  scene.add(mesh);
  const r = g.boundingSphere.radius;
  camera.position.set(-r * 1.8, -r * 1.8, r * 2); controls.target.set(0, 0, 0); controls.update();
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
$('form').oninput = e => { p[e.target.name] = +e.target.value * unit; update(); };
$('form').onsubmit = e => e.preventDefault();
$('units').onchange = e => { unit = +e.target.value; buildForm(); };
buildForm(); update();
