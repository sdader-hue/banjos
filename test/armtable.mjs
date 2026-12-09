// Table des poses de bras (mesurées dans la simulation) : direction du bras + pli du coude -> position de la main (repère du buste)
import R from '@dimforge/rapier3d-compat';
import { writeFileSync } from 'fs';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const sim = new Sim(R, {}); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 } }); h.drunkExtra = -0.6;
const arm = h.arms.find((a) => a.side === 'L'), c = h.parts.chest.rb;
const rows = [];
for (let i = 0; i < 60; i++) sim.tick();
for (let az = -100; az <= 120; az += 15) for (let elv = -90; elv <= 60; elv += 15) for (const el of [0.1, 0.45, 0.8, 1.15, 1.5, 1.85, 2.2, 2.5]) {
  const a = az * Math.PI / 180, e = elv * Math.PI / 180;   // azimut : 0 = devant, + = vers sa gauche (dehors)
  const dir = { x: Math.sin(a) * Math.cos(e), y: Math.sin(e), z: Math.cos(a) * Math.cos(e) };
  let acc = { x: 0, y: 0, z: 0 }, n = 0;
  for (let k = 0; k < 45; k++) { h.input.armPose = { L: { dir, el, g: 2.8 } }; h.input.upright = 1; sim.tick();
    if (k >= 36) { const hp = sim.handPos(arm), v = M.qrot(M.qconj(c.rotation()), M.vsub(hp, c.translation())); acc = M.vadd(acc, v); n++; } }
  const p = M.vscale(acc, 1 / n); rows.push([+dir.x.toFixed(3), +dir.y.toFixed(3), +dir.z.toFixed(3), el, +p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)]);
}
writeFileSync('shared/sim/armtable.js', `// Poses du bras gauche mesurées dans la simulation : [dir x, y, z, pli du coude, main x, y, z] (repère du buste, x > 0 = sa gauche).\n// Le bras droit utilise la même table en miroir. Sert à poser une main sur un point précis (banjo, comptoir...).\nexport const ARM_TABLE = ${JSON.stringify(rows)};\n`);
console.log(rows.length, 'poses, état', h.state, 'chutes', h.falls);
