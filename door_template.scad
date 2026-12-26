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

// Fence inside face to far edge of template (0 = automatic from template_face)
far_edge         = 0;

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

half_template_height = height / 2 + template_face + bit_offset;

left_x = far_edge > 0
    ? back_set + tolerance - far_edge
    : - (width / 2 + template_face + bit_offset);
right_x = back_set + fence_thickness + tolerance;

template_height = half_template_height * 2;

// ===============================
// Helper modules
// ===============================

module hollow_with_fillet() {
    $fn = 64;
    offset(r = hollow_fillet_radius)
        square(
            [
                max(0.001, (width + 2 * bit_offset) - 2 * hollow_fillet_radius),
                max(0.001, (height + 2 * bit_offset) - 2 * hollow_fillet_radius)
            ],
            center = true
        );
}

// ===============================
// Main router template module with debug dados visible
// ===============================

module router_template(debug_dados = false) {
    outer_polygon = [
        [left_x, -half_template_height],
        [right_x, -half_template_height],
        [right_x, half_template_height],
        [left_x, half_template_height]
    ];

    difference() {
        // Outer template shape
        linear_extrude(height = template_thick)
            polygon(outer_polygon);

        // Hollow cutout with fillets
        linear_extrude(height = template_thick + 2)
            hollow_with_fillet();
        
        // Fence volume
        translate([back_set + tolerance, -template_height / 2, -fence_depth])
            cube([fence_thickness, template_height, fence_depth]);

        if (!debug_dados) {
            dado_length = (right_x - left_x) + fence_thickness + 20;
            dado_thick = 12.7;
            dado_depth = 12.7;
            penetration = 2; // extra depth to cut through skin
            dado_offset = half_template_height - 6.35 - dado_thick;

            translate([left_x - 10, dado_offset, -dado_depth + template_thick + penetration])
                cube([dado_length, dado_thick, dado_depth + penetration]);

            translate([left_x - 10, -dado_offset - dado_thick, -dado_depth + template_thick + penetration])
                cube([dado_length, dado_thick, dado_depth + penetration]);
        }
    }

    // Fence solid (always visible) with V centre mark at Y = 0
    difference() {
        translate([back_set + tolerance, -template_height / 2, -fence_depth])
            cube([fence_thickness, template_height, fence_depth]);

        v = min(v_depth, fence_depth / 2);
        translate([back_set + tolerance - 1, 0, -fence_depth])
            rotate([90, 0, 90])
                linear_extrude(height = fence_thickness + 2)
                    polygon([[-v - 1, -1], [v + 1, -1], [0, v]]);
    }

    if (debug_dados) {
        dado_length = (right_x - left_x) + fence_thickness + 20;
        dado_thick = 12.7;
        dado_depth = 12.7;
        penetration = 2; // extra depth
        dado_offset = half_template_height - 6.35 - dado_thick;

        color("red", 0.4)
            translate([left_x - 10, dado_offset, -dado_depth + template_thick + penetration])
                cube([dado_length, dado_thick, dado_depth + penetration]);

        color("red", 0.4)
            translate([left_x - 10, -dado_offset - dado_thick, -dado_depth + template_thick + penetration])
                cube([dado_length, dado_thick, dado_depth + penetration]);
    }
}

// ===============================
// Run the model with debug dados ON or OFF
// ===============================

router_template(debug_dados = false);
