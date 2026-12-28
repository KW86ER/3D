# Source for the OpenSCAD engine in this folder

`openscad.js` is the unmodified `dist/openscad.js` from the npm package `openscad-wasm-prebuilt` 1.2.0
(GPL-2.0-or-later). It contains OpenSCAD 2025.01.19 compiled to WebAssembly.

- Package: https://www.npmjs.com/package/openscad-wasm-prebuilt/v/1.2.0
- Build scripts and patches, at the released commit:
  https://github.com/lorenzowritescode/openscad-wasm/tree/1ba53f14259ed72aeb256df1cba739de2517c8fb
- OpenSCAD source: https://github.com/openscad/openscad/tree/ea72a808bdce90fa28add6472135f548f748fc16

The build scripts do not pin the OpenSCAD commit. The one linked is the latest on the main branch for the
engine's version date. If you need something that is missing here, open an issue at
https://github.com/kw86er/3D/issues.

Licence text: `OPENSCAD-COPYING.txt`.
