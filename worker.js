import { createOpenSCAD } from './vendor/openscad.js';
onmessage = async ({ data }) => {
  const log = [];
  try {
    const scad = (await createOpenSCAD({ print: t => log.push(t), printErr: t => log.push(t) })).getInstance();
    scad.FS.writeFile('/in.scad', data.source);
    const defs = Object.entries(data.params).flatMap(([k, v]) => ['-D', `${k}=${v}`]);
    const code = scad.callMain(['/in.scad', '--backend=manifold', '--export-format=binstl', ...defs, '-o', '/out.stl']);
    if (code !== 0) throw new Error('OpenSCAD failed');
    const stl = scad.FS.readFile('/out.stl');
    postMessage({ stl }, [stl.buffer]);
  } catch (e) {
    postMessage({ error: `${e.message || e}\n${log.slice(-6).join('\n')}` });
  }
};
