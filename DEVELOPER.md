# Developer notes

A static web page (no server code, no build step). The user answers a few questions, sees dimensioned
drawings, and OpenSCAD (WebAssembly, in the browser) makes a router template STL.

## Flow

    form answers (q) --presets.js apply()--> template settings (p, mm)
    p --app.js--> drawings          p --door_template.scad (worker.js)--> STL
    drawn outline + STL --audit.js--> pass, or a "don't cut a door with this" warning

| File | What it does |
|---|---|
| index.html | Page layout and styles |
| app.js | Form, drawings, 3D preview, generate and download |
| presets-data.js | Presets added with the preset editor. Entries are only added, never changed |
| tools/ + preset-editor.bat | Local preset editor: copy a preset, check it in the app, save |
| presets.js | Hardware sizes, printer plates, and the q-to-p rules |
| door_template.scad | The printed template |
| audit.js | The CAM check (users see it as the "virtual cut test") |
| share.js | Short link codes (and reading old long links). Read its code rules before changing a preset |
| analytics.js | Google Analytics on the live site only; nothing is sent from a local preview |
| pdf.js | Minimal PDF writer for the check sheet (sheet and savePdf in app.js build its content) |
| log.js | Sends failed checks and failed generations to a Baserow form (live site only) |

## Decisions that look odd but are on purpose

- **The geometry is written twice** (app.js drawings and door_template.scad). The CAM check is only worth
  something because the two are independent. Do not merge them.
- **The template needs a guide bushing**, not a bearing bit: a bearing can melt the plastic.
- **Outside corners** of a mortise are always rounded by a bushing setup and cannot be chiselled back, so
  they are marked red. Inside corners can be squared with a chisel.
- **Presets are named by dimensions, not hardware brand or model**, so users check their own hardware.
- **Two-step hardware** makes two templates of the same length that share screw holes.

- **Print tolerance belongs to the printer operator.** Drawings and the check sheet show the finished sizes
  to aim for, `derive(true)` in app.js. The STL and printed size use `derive(false)`, which adds or removes
  the tolerance. Do not show the compensated sizes to the user.
- **A typed 0 in a preset pocket field** is stored as -1 in `q`, because 0 means "use the preset".
  The form refuses it for sizes and backset, and accepts it for radius (square corners).
- **Terms of use:** if the wording in index.html changes, raise `TERMS` in app.js (and the version and date
  shown in index.html) so users are asked to accept again.

## Before you push a change

    python tests/behaviour.py
    python tests/codes.py
    python tests/baseline.py

It must report `0 differ, 0 fail`. If you meant to change the output, check that only the cases you expect
differ, then run `python tests/baseline.py record` and commit tests/baseline.json with the change.
The test only covers the cases listed in it, so add one for anything new, and click through the site.
It does not replace printing a template and cutting a test mortise.

## Adding a hardware type

1. A branch in `apply()` (presets.js) and its sizes.
2. Its inputs in `buildForm()` (app.js).
3. A finished-mortise drawing whose outline has `class="cut"`.
4. A case in tests/baseline.py.

## Keep the wiki current

Every change a user can see updates the help in index.html in the same commit: the Get started page (#start)
and the category notes under the drawings ([data-wiki]: hi, de, st, fp, cu).
Write it the way a finish carpenter would say it (Fine Woodworking, Fine Homebuilding), and stay technical.

## Guide pages

guides/*.html and sitemap.xml are built from the help text in index.html and from the presets. Never edit them by hand.
After a wiki or preset change run `python tools/build_guides.py` (add `--images` if a template looks different).
`python tools/build_guides.py --check` fails when they are out of date.
