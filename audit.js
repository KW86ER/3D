// WHY THIS EXISTS, AND WHY THE GEOMETRY IS DUPLICATED
// The drawing (app.js) and the printed model (door_template.scad) each work out the mortise on their own.
// This file compares the two, so a mistake in either one shows up before a door is cut.
// Do NOT "simplify" by generating the drawing and the model from shared geometry, or by feeding this check
// from the settings instead of the drawn outline and the finished STL: it would then agree with its own
// mistakes and prove nothing.
//
// What it catches: wrong mortise size, position or radius, wrong stop steps, a missing fence, two-step
// templates whose screw holes differ, and outside corners the drawing does not warn about.
// What it cannot catch: a wrong hardware dimension (both sides would agree), printer accuracy, or anything
// about how the router is used. A physical test cut is still needed.
// Independent check of a generated template. It reads the STL that would be printed (not the settings
// that made it), rolls a virtual bushing and bit round the window in a second OpenSCAD run, and compares
// the cut with the mortise on the drawing.
const LIMIT = 0.35; // mm of difference before we call it wrong
const BAND = 1500; // the separate results are laid out this far apart in one 2D file
const n = v => +v.toFixed(3);

// Outside corners of the finished mortise, found from the drawing's outline so new shapes are covered too.
// A round bit and bushing always round these off, and that wood can't be put back.
// The T-strike is the case that taught us this. Its drawing marks those corners itself (data-outside)
// and offers a fix; any new shape gets generic red arcs and a warning until it has its own.
export function outsideCorners(p, drawn) {
  const round = (p.bush_diameter - p.bit_diameter) / 2 + p.tolerance,
    pts = drawn.slice();
  if (pts.length > 1 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.05) pts.pop();
  const N = pts.length,
    at = i => pts[((i % N) + N) % N];
  const dir = i => {
    const [ax, ay] = at(i),
      [bx, by] = at(i + 1),
      l = Math.hypot(bx - ax, by - ay) || 1;
    return [(bx - ax) / l, (by - ay) / l];
  };
  const turn = i => {
    const a = dir(i - 1),
      b = dir(i);
    return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]);
  };
  const way = Math.sign(pts.reduce((s, [x, y], i) => s + x * at(i + 1)[1] - at(i + 1)[0] * y, 0));
  const against = i => turn(i) * way < -0.02,
    found = [];
  let start = 0;
  while (start < N && against(start)) start++; // don't begin in the middle of a corner
  for (let i = start; i < start + N; i++) {
    if (!against(i)) continue;
    let j = i,
      angle = turn(i);
    while (j + 1 < start + N && against(j + 1)) angle += turn(++j);
    const length = (j - i) * 0.5,
      a = dir(i - 3),
      b = dir(j + 2);
    // sharp, or drawn with the router's own rounding; a bigger radius than that is part of the design
    if (Math.abs(angle) > 0.5 && length / Math.abs(angle) < round + 0.5) {
      const p1 = at(i - 2),
        p2 = at(j + 2),
        den = a[0] * b[1] - a[1] * b[0];
      const t = ((p2[0] - p1[0]) * b[1] - (p2[1] - p1[1]) * b[0]) / den;
      const x = p1[0] + a[0] * t,
        y = p1[1] + a[1] * t,
        d = round * Math.tan(Math.abs(angle) / 2);
      found.push({
        x,
        y,
        r: round,
        from: [x - a[0] * d, y - a[1] * d],
        to: [x + b[0] * d, y + b[1] * d],
        sweep: angle > 0 ? 1 : 0
      });
    }
    i = j;
  }
  return found;
}

// drawn: the drawing's mortise outline [[x, y], …]; x is from the mortise centre towards the fence
export function auditSource(p, drawn) {
  const open = p.open_fence && p.story_pole,
    edge = p.back_set,
    br = p.bit_diameter / 2 - 0.01;
  const round = (p.bush_diameter - p.bit_diameter) / 2 + p.tolerance;
  const ys = [drawn[0][1], drawn[drawn.length - 1][1]];
  const stop = !p.dados && p.rabbet_depth > 0 && p.step_pos > 0;
  const slice = z => `projection(cut = true) translate([0, 0, ${n(-z)}]) import("/m.stl");`;
  return `$fn = 96;
module plate() ${slice(Math.min(7.3, p.template_thick - 0.6))}
// what the bit removes: bushing centre stays half a bushing inside the window, the bit reaches half a bit beyond
offset(r = ${n(-p.tolerance)}) offset(r = ${n(p.bit_diameter / 2)}) offset(r = ${n(-p.bush_diameter / 2)})
  difference() { hull() plate(); plate(); }
// the drawn mortise, as closely as a round bit and bushing can cut it: inside corners take the bit radius, and
// outside corners (T-strike neck) stay rounded by the gap between bushing and bit
translate([0, ${BAND}]) offset(r = ${n(br)}) offset(r = ${n(-br)}) offset(r = ${n(-round)}) offset(r = ${n(round)}) union() {
  polygon(${JSON.stringify(drawn.map(([x, y]) => [n(x), n(y)]))});
  ${open ? `translate([${n(edge - 0.5)}, ${n(Math.min(...ys))}]) square([20, ${n(Math.abs(ys[1] - ys[0]))}]);` : ''}
}
${p.fence_depth > 0 ? `translate([0, ${2 * BAND}]) ${slice(-0.3)}` : ''}
${stop ? `translate([0, ${3 * BAND}]) ${slice((p.rabbet_depth + p.tolerance) / 2)}` : ''}
translate([0, ${4 * BAND}]) plate();
`;
}

// outlines from OpenSCAD's SVG, sorted back into their bands
function bands(svg) {
  const out = [[], [], [], [], []];
  for (const part of (svg.match(/ d="([^"]*)"/s)?.[1] || '').split(/z/i)) {
    const nums = (part.match(/-?\d+(\.\d+)?(e-?\d+)?/g) || []).map(Number),
      pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], -nums[i + 1]]); // SVG y points down
    if (pts.length < 3) continue;
    const k = Math.round(pts[0][1] / BAND);
    out[k]?.push(pts.map(([x, y]) => [x, y - k * BAND]));
  }
  return out;
}
const box = pts => {
  const xs = pts.map(q => q[0]),
    ys = pts.map(q => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};
const area = b => (b.x1 - b.x0) * (b.y1 - b.y0);
const largest = loops => loops.slice().sort((a, b) => area(box(b)) - area(box(a)))[0];

// furthest any point of one outline is from the other
function gap(a, b, keep) {
  let worst = 0;
  for (let i = 0; i < a.length; i++) {
    const [x1, y1] = a[i],
      [x2, y2] = a[(i + 1) % a.length],
      steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.5) || 1;
    for (let s = 0; s < steps; s++) {
      const x = x1 + ((x2 - x1) * s) / steps,
        y = y1 + ((y2 - y1) * s) / steps;
      if (!keep(x)) continue;
      let best = Infinity;
      for (let j = 0; j < b.length; j++) {
        const [ax, ay] = b[j],
          [bx, by] = b[(j + 1) % b.length],
          dx = bx - ax,
          dy = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
      }
      worst = Math.max(worst, best);
    }
  }
  return worst;
}

export function auditResult(p, svg, corners = []) {
  const [cuts, wanted, fence, stop, plate] = bands(svg),
    issues = [];
  const holes = (plate || [])
    .map(box)
    .filter(b => b.x1 - b.x0 < 10 && b.y1 - b.y0 < 10)
    .map(b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]);
  if (!cuts.length || !wanted.length) return { issues: ['The bushing and bit cannot cut this window.'], worst: null, holes };
  if (cuts.length > 1) issues.push('The window cuts as more than one pocket.');
  const want = largest(wanted),
    pole = p.story_pole ? p.story_width : 0;
  // where the door face really sits, going by the fence on the model
  let shift = 0;
  if (p.fence_depth > 0) {
    if (!fence.length) issues.push('The fence is missing from the model.');
    else {
      const face = box(largest(fence)).x0 - p.tolerance; // as it will print
      shift = p.back_set - (face - pole);
      if (stop.length) {
        const got = face - pole - (box(largest(stop)).x0 - p.tolerance),
          set = p.step_pos + p.jamb_clearance;
        if (Math.abs(got - set) > LIMIT)
          issues.push(`Door face to stop step is ${got.toFixed(2)} mm, expected ${set.toFixed(2)} mm.`);
      }
    }
  }
  // split jamb: no fence, so check the two steps themselves
  if (p.double_stop && stop.length) {
    const b = box(largest(stop)),
      near = p.step_pos - p.back_set + p.jamb_clearance - p.tolerance,
      far = p.back_set + p.jamb_clearance - p.tolerance;
    if (Math.abs(b.x0 + near) > LIMIT || Math.abs(b.x1 - far) > LIMIT)
      issues.push(
        `The stop steps are ${(b.x1 - b.x0).toFixed(2)} mm apart or off centre, expected ${(near + far).toFixed(2)} mm.`
      );
  }
  const cut = largest(cuts).map(([x, y]) => [x + shift, y]);
  const keep = p.open_fence && p.story_pole ? x => x < p.back_set - 0.6 : () => true; // past the door edge is air
  const worst = Math.max(gap(cut, want, keep), gap(want, cut, keep));
  if (worst > LIMIT) {
    const trim = pts => box(p.open_fence && p.story_pole ? pts.map(([x, y]) => [Math.min(x, p.back_set), y]) : pts); // stop at the door edge
    const c = trim(cut),
      w = trim(want),
      size = b => `${(b.x1 - b.x0).toFixed(2)} × ${(b.y1 - b.y0).toFixed(2)}`;
    const same = Math.abs(c.x1 - c.x0 - w.x1 + w.x0) <= LIMIT && Math.abs(c.y1 - c.y0 - w.y1 + w.y0) <= LIMIT;
    issues.push(
      `The cut differs from the drawing by up to ${worst.toFixed(2)} mm ` +
        (same ? '(overall size matches, so check the position and corner radii).' : `(cut ${size(c)}, drawn ${size(w)} mm).`)
    );
  }
  // corners the drawing does not warn about: confirm on the simulated cut that the wood really goes
  const lost = corners.filter(c => Math.min(...cut.map(([x, y]) => Math.hypot(x - c.x, y - c.y))) > 0.2);
  if (lost.length)
    issues.push(
      `${lost.length} outside corner${lost.length > 1 ? 's are' : ' is'} cut away (rounded to R ${corners[0].r.toFixed(2)} mm), marked red on the drawing.`
    );
  return { issues, worst, holes, lost };
}

// two-step templates must share screw holes, or the second pocket lands in the wrong place
export function sameHoles(a, b) {
  return a.length === b.length && a.every(([x, y]) => b.some(([u, v]) => Math.hypot(x - u, y - v) < 0.1));
}
