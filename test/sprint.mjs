import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
for (const d of [0.4, 0.7]) { let falls = 0, vmax = 0, t90 = 0, stopD = 0, stopF = 0;
  for (let s = 0; s < 6; s++) { Object.assign(CFG, DEF, p, { drunk: d }); const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -6.5 }, seed: 70 + s }); for (let i = 0; i < 30; i++) sim.tick();
    let reach = 4;
    for (let i = 0; i < 60 * 4; i++) { h.input.z = 1; h.input.sprint = true; sim.tick(); const v = h.debug.speed || 0; vmax = Math.max(vmax, v); if (reach === 4 && v > 0.85 * CFG.walkSpeed * CFG.sprintMul) reach = i / 60; }
    t90 += reach / 6; falls += h.falls; const f0 = h.falls, p0 = h.parts.trunk.rb.translation();
    for (let i = 0; i < 60 * 3; i++) { h.input.z = 0; h.input.sprint = false; sim.tick(); }
    const p1 = h.parts.trunk.rb.translation(); stopD += Math.hypot(p1.x - p0.x, p1.z - p0.z) / 6; stopF += h.falls - f0; }
  console.log((process.argv[2] || 'défaut').padEnd(22), `ivresse ${d} sprint : chutes ${falls}/6, vMax ${vmax.toFixed(2)}, temps à 85% ${t90.toFixed(1)}s | arrêt depuis sprint ${stopD.toFixed(2)}m chutes ${stopF}`); }
