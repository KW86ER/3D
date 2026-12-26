// ===============================
// Router Template Parameters
// ===============================

// Dimensions of the hollow cutout (before offsets)
width          = 76.2;      // Inside width of hollow
height         = 152.4;     // Inside height of hollow
inside_radius  = 15.875;      // Radius for inside fillets on hollow corners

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

// Extra room for the door in the jamb (1/16")
jamb_clearance   = 1.5875;

// Story pole space between the door edge and the fence
story_pole       = false;
story_width      = 19.05;    // 3/4"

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
// ===============================

bit_offset = (bush_diameter - bit_diameter) / 2 + tolerance;

hollow_fillet_radius = inside_radius + bit_offset;

half_template_height = template_length > 0
    ? template_length / 2
    : height / 2 + template_face + bit_offset;

// Fence-to-stop = door thickness + jamb clearance - print clearance (+ story pole)
step_x = step_pos > 0 ? step_pos + jamb_clearance - 2 * tolerance - back_set : width / 2 + template_face + bit_offset;
rabbet = !dados && rabbet_depth > 0;
step_depth = rabbet ? rabbet_depth + tolerance : 0;
fence_x = back_set + tolerance + (story_pole ? story_width : 0); // fence inside face
left_x = -(step_x + (rabbet ? ledge_width : 0));
right_x = fence_x + fence_thickness;

template_height = half_template_height * 2;

// ===============================
// Helper modules
// ===============================

module hollow_with_fillet() {
    $fn = 64;
    // [x side, y side, radius]
    corners = [[-1, 1, r_top_far], [1, 1, r_top_fence], [-1, -1, r_bottom_far], [1, -1, r_bottom_fence]];
    hull()
        for (c = corners) {
            r = (c[2] > 0 ? c[2] : inside_radius) + bit_offset;
            translate([c[0] * (width / 2 + bit_offset - r),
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

module router_template() {
    difference() {
        translate([left_x, -half_template_height, 0])
            cube([right_x - left_x, template_height, template_thick]);

        translate([0, 0, -1])
            linear_extrude(height = template_thick + 2)
                hollow_with_fillet();

        if (dados)
            for (y = [half_template_height - 19.05, -half_template_height + 6.35])
                translate([left_x - 10, y, template_thick - 10.7])
                    cube([right_x - left_x + 20, 12.7, 14.7]);

        if (rabbet)
            translate([left_x - 1, -half_template_height - 1, -1])
                cube([-step_x - left_x + 1, template_height + 2, step_depth + 1]);

        if (face_screws)
            for (y = [-screw_y, screw_y]) translate([0, y, 0]) {
                translate([0, 0, -1]) cylinder(d = screw_diameter, h = template_thick + 2, $fn = 48);
                if (!dados) translate([0, 0, template_thick - sink])
                    cylinder(d1 = screw_diameter, d2 = head_diameter + 0.02, h = sink + 0.01, $fn = 48);
            }

        // Upright centre V grooves in the mortise walls, from the routed surface up
        translate([width / 2 + bit_offset, 0, 0]) v_mark(-90);
        translate([-(width / 2 + bit_offset), 0, 0]) v_mark(90);
        translate([0, height / 2 + bit_offset, 0]) v_mark(0);
        translate([0, -(height / 2 + bit_offset), 0]) v_mark(180);

        // Far edge (under the overhang if there is one)
        translate([left_x, 0, step_depth]) v_mark(-90);

        // Without a fence, mark the fence-side edge too
        if (fence_depth == 0)
            translate([right_x, 0, 0]) v_mark(90);
    }

    if (fence_depth > 0)
        // Shear about the underside (z = 0): the root stays at the backset
        multmatrix([[1, 0, tan(fence_bevel), 0], [0, 1, 0, 0], [0, 0, 1, 0]])
        difference() {
            translate([fence_x, -half_template_height, -fence_depth])
                cube([fence_thickness, template_height, fence_depth]);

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
