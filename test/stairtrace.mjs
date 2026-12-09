import R from '@dimforge/rapier3d-compat';
import { Sim, FLOOR } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const seed = +(process.argv[3] || 6);
const pos = (h) => h.parts.trunk.rb.translation();
const sim = new Sim(R); const h = sim.addHuman({ position: { x: -6.9, y: 0, z: -2.4 }, seed, heading: 0 });
for (let i = 0; i < 30; i++) sim.tick();
for (let t = 0; t < 9 * 60; t++) {
  const P = pos(h); const tx = P.z < 4.6 ? -6.9 : -5.5, tz = 6; const dx = tx - P.x, dz = tz - P.z, d = Math.hypot(dx, dz); h.input.x = dx / d; h.input.z = dz / d;
  sim.tick();
  if (t % 15 === 0) { const f = h.legs.map((l) => l.foot.rb.translation()); console.log((t/60).toFixed(2), 'z', P.z.toFixed(2), 'x', P.x.toFixed(2), 'y', P.y.toFixed(2), 'gY', h.groundY.toFixed(2), 'hC', h.debug.h?.toFixed(2), h.state, 'tilt', h.debug.tilt?.toFixed(0), 'v', h.debug.speed?.toFixed(2), 'feet', f.map((q) => q.y.toFixed(2) + '/' + q.z.toFixed(2)).join(' '), 'c', h.legs.map((l) => +l.contact).join(''), 'sw', h.legs.map((l) => l.swing ? 'S' : '-').join(''), 'ctrl', (h.ctrl||0).toFixed(2), 'mus', (h.muscle||0).toFixed(2), 'Fy', (h.debug.F?.y||0).toFixed(0), 'lift', ((h.dbgLift||0)/0.25).toFixed(0), 'ld', h.legs.map(l=>l.loadS.toFixed(0)).join('/'), h.fallCause || ''); h.dbgLift=0; }
}
