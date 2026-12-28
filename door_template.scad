// ===============================
// Router Template Parameters
// ===============================

// Dimensions of the hollow cutout (before offsets)
width          = 76.2;      // Inside width of hollow
height         = 152.4;     // Inside height of hollow
inside_radius  = 15.875;      // Radius for inside fillets on hollow corners

// A width or height of 0 leaves a solid blank, sized as if for this window
blank_width    = 44.45;
blank_height   = 101.6;
has_window     = width > 0 && height > 0;

// Template (bearing surface) parameters
template_face    = 38.1;    // Material thickness around hollow on all sides
template_thick   = 19.05;   // Thickness of the template along Z axis

// Fence parameters
fence_depth      = 44.45;   // Height/depth of fence along Z axis
back_set         = 76.2;    // Distance from center X to fence inside edge
fence_thickness  = template_thick; // Thickness of fence (X dimension)

// Clamp slots
dados            = false;

// Individual corner radii (0 = use inside_radius). "fence" = fence side, "top" = +Y
r_top_far = 0;
r_top_fence = 0;
r_bottom_far = 0;
r_bottom_fence = 0;
template_length = 0;        // Lock overall length (0 = automatic)

// Fence inside face to far step / outer edge, e.g. door thickness (0 = automatic)
step_pos         = 0;
rabbet_depth     = 0;       // Underside step; ignored when dados are on
ledge_width      = 25;      // Plate beyond the step

// Fence bevel in degrees; positive leans the fence in towards the cutout
fence_bevel      = 0;

// Height of the centre V marks above the routed surface
mark_height      = 6;
mark_depth       = 2;       // 90 degree V, so the mouth is twice this

// Engraved on the top face above the fence, e.g. "DHD 12.7/15.88" (blank = none)
label            = "";

// Split jamb: a stop on both sides of the door, so a step on each side and no fence
double_stop      = false;

// Extra room for the door in the jamb (1/16")
jamb_clearance   = 1.5875;

// Story pole space between the door edge and the fence
story_pole       = false;
story_width      = 19.05;    // 3/4"
// Run the window out to the fence (0 clearance, bit passes the door edge). Needs the story pole.
open_fence      = false;
// T-strike lip section: its length along the jamb (0 = none) and how far it runs in from the jamb edge.
// Blocks fill the two fence-side corners around it. Only used with the open window.
neck             = 0;
neck_depth       = 0;
// Plate beyond each end of the mortise (0 = template_face); extra room for clamps
end_face        = 0;

// Extra mortise size per side for hardware fit (tolerance above is print tolerance)
clearance        = 0;
screw_x          = 0;       // Top screw position across the template

// Screw holes for #8 flat head wood screws (90 degree countersink)
face_screws      = true;
fence_screws     = true;
screw_diameter   = 4.5;
head_diameter    = 9;

// Centre mark: 90 degree V in the bottom edge of the fence
v_depth          = 8;

// Router bit and bushing parameters
bit_diameter     = 12.7;    // Router bit diameter
bush_diameter    = 15.875;  // Bushing diameter

// Tolerance parameter
tolerance        = 0.25;   // Extra clearance added to hollow and fence offsets

// ===============================
// Derived/calculated parameters
// The template window is larger than the finished mortise by bit_offset, because the bushing rides the
// window edge and the bit sits inside the bushing. app.js repeats this maths for the drawings on purpose,
// so that audit.js has two independent answers to compare. Change one, change the other.
// ===============================

bit_offset = (bush_diameter - bit_diameter) / 2 + tolerance + clearance;

hollow_fillet_radius = inside_radius + bit_offset;

half_template_height = template_length > 0
    ? template_length / 2
    : (has_window ? height : blank_height) / 2 + (end_face > 0 ? end_face : template_face) + bit_offset;

// Fence-to-stop = door thickness + jamb clearance - print clearance (+ story pole)
step_x = step_pos > 0 ? step_pos + jamb_clearance - back_set - (double_stop ? tolerance : 0) : (has_window ? width : blank_width) / 2 + template_face + bit_offset;
step_far = back_set + jamb_clearance - tolerance; // second stop, only with double_stop
rabbet = !dados && rabbet_depth > 0;
step_depth = rabbet ? rabbet_depth + tolerance : 0;
fence_x = back_set + (story_pole ? story_width : 0); // fence inside face, where it should print
// Printed faces grow by the tolerance, so the fence face and a single stop face are modelled back by that much.
// (The window already is, through bit_offset; the two stops of a split jamb are, in step_x and step_far.)
fence_face = fence_x + tolerance;
stop_x = step_pos > 0 && !double_stop ? step_x - tolerance : step_x;
left_x = -(step_x + (rabbet ? ledge_width : 0));
right_x = double_stop ? step_far + (rabbet ? ledge_width : 0) : fence_x + fence_thickness;

template_height = half_template_height * 2;
open_side = open_fence && story_pole;

// ===============================
// Helper modules
// ===============================

has_neck = open_side && neck > 0 && neck < height && neck_depth > 0;

module hollow_with_fillet() {
    if (has_neck) t_hollow();
    else plain_hollow();
}

// Body of the T with rounded corners, plus the narrower lip section out to the fence.
// Only the outside corners of the blocks stay sharp: the bushing rolls round them.
module t_hollow() {
    $fn = 64;
    least = bit_diameter / 2 - clearance;
    x0 = -(width / 2 + bit_offset);
    x1 = back_set - neck_depth + bit_offset;
    y1 = height / 2 + bit_offset;
    yn = neck / 2 + bit_offset;
    far = [max(r_top_far > 0 ? r_top_far : inside_radius, least) + bit_offset,
           max(r_bottom_far > 0 ? r_bottom_far : inside_radius, least) + bit_offset];
    shoulder = min(max(inside_radius, least) + bit_offset, (height - neck) / 2);
    hull() {
        translate([x0 + far[0], y1 - far[0]]) circle(r = far[0]);
        translate([x0 + far[1], -y1 + far[1]]) circle(r = far[1]);
        for (s = [-1, 1]) translate([x1 - shoulder, s * (y1 - shoulder)]) circle(r = shoulder);
    }
    // lip window: its two inside corners at the fence follow the same rule as every other corner
    end = [min(max(r_top_fence > 0 ? r_top_fence : inside_radius, least) + bit_offset, yn),
           min(max(r_bottom_fence > 0 ? r_bottom_fence : inside_radius, least) + bit_offset, yn)];
    hull() {
        translate([x1 - shoulder, -yn]) square([0.01, 2 * yn]);
        translate([fence_face - end[0], yn - end[0]]) circle(r = end[0]);
        translate([fence_face - end[1], -yn + end[1]]) circle(r = end[1]);
    }
}

module plain_hollow() {
    $fn = 64;
    // [x side, y side, radius]
    corners = [[-1, 1, r_top_far], [1, 1, r_top_fence], [-1, -1, r_bottom_far], [1, -1, r_bottom_fence]];
    hull()
        for (c = corners) {
            // a radius under the bit's (entered as 0 = square) is cut at the bit radius
            r = max(c[2] > 0 ? c[2] : inside_radius, bit_diameter / 2 - clearance) + bit_offset;
            translate([c[0] > 0 && open_side ? fence_face - r : c[0] * (width / 2 + bit_offset - r),
                       c[1] * (height / 2 + bit_offset - r)])
                circle(r = r);
        }
}

// ===============================
// Main router template
// ===============================

screw_y = half_template_height - 12.7;
sink = (head_diameter - screw_diameter) / 2;

module v_notch(v, len) {
    linear_extrude(height = len)
        polygon([[-v - 1, -1], [v + 1, -1], [0, v]]);
}

// V groove pointing +Y before rotation
module v_mark(angle) {
    rotate([0, 0, angle])
        translate([0, 0, -1])
            linear_extrude(height = mark_height + 1)
                polygon([[-mark_depth - 0.5, -0.5], [mark_depth + 0.5, -0.5], [0, mark_depth]]);
}

// Single-stroke lettering on a 4 x 6 grid, so no font is needed
glyph_keys = "0123456789./-|DH";
glyphs = [
    [[[1,0],[0,1],[0,5],[1,6],[3,6],[4,5],[4,1],[3,0],[1,0]]],
    [[[1,4.984],[2,6],[2,0]], [[1,0],[3,0]]],
    [[[0,5],[1,6],[3,6],[4,5],[4,4],[0,0],[4,0]]],
    [[[0,6],[4,6],[2,3.5],[3,3.5],[4,2.5],[4,1],[3,0],[1,0],[0,1]]],
    [[[3,0],[3,6],[0,2],[4,2]]],
    [[[4,6],[0,6],[0,3.5],[3,3.5],[4,2.5],[4,1],[3,0],[0,0]]],
    [[[3,6],[1,6],[0,4],[0,1],[1,0],[3,0],[4,1],[4,2.5],[3,3.5],[0,3.5]]],
    [[[0,6],[4,6],[1.5,0]]],
    [[[1,3],[0,4],[0,5],[1,6],[3,6],[4,5],[4,4],[3,3],[1,3],[0,2],[0,1],[1,0],[3,0],[4,1],[4,2],[3,3]]],
    [[[1,0],[3,0],[4,2],[4,5],[3,6],[1,6],[0,5],[0,3.5],[1,2.5],[4,2.5]]],
    [[[2,0],[2,0.01]]],
    [[[0,0],[4,6]]],
    [[[1,3],[3,3]]],
    [[[2,-0.5],[2,6.5]]],
    [[[0,0],[0,6],[2.5,6],[4,4.5],[4,1.5],[2.5,0],[0,0]]],
    [[[0,0],[0,6]], [[4,0],[4,6]], [[0,3],[4,3]]]
];

module lettering(s) {
    for (i = [0 : len(s) - 1]) {
        k = search(s[i], glyph_keys);
        if (len(k) > 0)
            for (line = glyphs[k[0]], j = [0 : len(line) - 2])
                translate([i * 5.5, 0]) hull() {
                    translate(line[j]) circle(d = 1, $fn = 12);
                    translate(line[j + 1]) circle(d = 1, $fn = 12);
                }
    }
}

// runs along the solid strip above the fence (or over the far stop on a split jamb)
module label_cut() {
    w = len(label) * 5.5 - 1.5;
    fit = min(1, (template_height - 46) / w); // clear of the end screws and clamp slots
    x = double_stop ? (step_far + right_x) / 2 : fence_x + fence_thickness / 2;
    translate([x, 0, template_thick - 0.8])
        rotate([0, 0, -90]) // reads upright in the preview
            linear_extrude(height = 2)
                scale(fit) translate([-w / 2, -3]) lettering(label);
}

module router_template() {
    difference() {
        translate([left_x, -half_template_height, 0])
            cube([right_x - left_x, template_height, template_thick]);

        if (len(label) > 0 && (!double_stop || right_x - step_far > 8)) label_cut();

        if (has_window)
            translate([0, 0, -1])
                linear_extrude(height = template_thick + 2)
                    hollow_with_fillet();

        if (dados)
            for (y = [half_template_height - 19.05, -half_template_height + 6.35])
                translate([left_x - 10, y, template_thick - 10.7])
                    cube([right_x - left_x + 20, 12.7, 14.7]);

        if (rabbet)
            translate([left_x - 1, -half_template_height - 1, -1])
                cube([-stop_x - left_x + 1, template_height + 2, step_depth + 1]);

        if (rabbet && double_stop)
            translate([step_far, -half_template_height - 1, -1])
                cube([right_x - step_far + 1, template_height + 2, step_depth + 1]);

        if (face_screws)
            for (y = [-screw_y, screw_y]) translate([screw_x, y, 0]) {
                translate([0, 0, -1]) cylinder(d = screw_diameter, h = template_thick + 2, $fn = 48);
                if (!dados) translate([0, 0, template_thick - sink])
                    cylinder(d1 = screw_diameter, d2 = head_diameter + 0.02, h = sink + 0.01, $fn = 48);
            }

        // Upright centre V grooves in the mortise walls, from the routed surface up
        if (has_window) {
            if (!open_side) translate([width / 2 + bit_offset, 0, 0]) v_mark(-90);
            translate([-(width / 2 + bit_offset), 0, 0]) v_mark(90);
            translate([0, height / 2 + bit_offset, 0]) v_mark(0);
            translate([0, -(height / 2 + bit_offset), 0]) v_mark(180);
        }

        // Far edge (under the overhang if there is one)
        translate([left_x, 0, step_depth]) v_mark(-90);

        // Without a fence, mark the fence-side edge too
        if (fence_depth == 0)
            translate([right_x, 0, double_stop ? step_depth : 0]) v_mark(90);
    }

    if (fence_depth > 0 && !double_stop)
        // Shear about the underside (z = 0): the root stays at the backset
        multmatrix([[1, 0, tan(fence_bevel), 0], [0, 1, 0, 0], [0, 0, 1, 0]])
        difference() {
            translate([fence_face, -half_template_height, -fence_depth])
                cube([right_x - fence_face, template_height, fence_depth]);

            translate([fence_x - 1, 0, -fence_depth])
                rotate([90, 0, 90])
                    v_notch(min(v_depth, fence_depth / 2), fence_thickness + 2);

            if (fence_screws)
                for (y = [-screw_y, screw_y])
                    translate([fence_x - 1, y, -fence_depth / 2]) rotate([0, 90, 0]) {
                        cylinder(d = screw_diameter, h = fence_thickness + 2, $fn = 48);
                        translate([0, 0, fence_thickness + 1 - sink])
                            cylinder(d1 = screw_diameter, d2 = head_diameter + 0.02, h = sink + 0.01, $fn = 48);
                    }
        }
}

router_template();
