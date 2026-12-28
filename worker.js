// Runs OpenSCAD off the main thread: makes the STL, and (svg: true) runs the CAM check in audit.js.
import { createOpenSCAD } from './vendor/openscad.js';
onmessage = async ({ data }) => {
  const log = [];
  try {
    const scad = (await createOpenSCAD({ print: t => log.push(t), printErr: t => log.push(t) })).getInstance();
    scad.FS.writeFile('/in.scad', data.source);
    Object.entries(data.files || {}).forEach(([name, bytes]) => scad.FS.writeFile(name, bytes));
    const defs = Object.entries(data.params).flatMap(([k, v]) => ['-D', `${k}=${v}`]);
    const out = data.svg ? '/out.svg' : '/out.stl';
    const code = scad.callMain([
      '/in.scad',
      '--backend=manifold',
      ...(data.svg ? [] : ['--export-format=binstl']),
      ...defs,
      '-o',
      out
    ]);
    if (code !== 0) throw new Error('OpenSCAD failed');
    if (data.svg) return postMessage({ svg: scad.FS.readFile(out, { encoding: 'utf8' }) });
    const stl = scad.FS.readFile(out);
    postMessage({ stl }, [stl.buffer]);
  } catch (e) {
    postMessage({ error: `${e.message || e}\n${log.slice(-6).join('\n')}` });
  }
};
