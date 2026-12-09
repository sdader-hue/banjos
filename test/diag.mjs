import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
CFG.drunk = +(process.argv[2] ?? 0);
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const mx = {};
for (let i = 0; i < 600; i++) {
  sim.tick();
  for (const p of h.list) { const v = p.rb.linvel(), w = p.rb.angvel(); const s = Math.hypot(v.x,v.y,v.z), a = Math.hypot(w.x,w.y,w.z);
    mx[p.name] = mx[p.name] || { v: 0, w: 0, tv: 0 }; if (s > mx[p.name].v) { mx[p.name].v = s; mx[p.name].tv = i/60; } mx[p.name].w = Math.max(mx[p.name].w, a); }
  if (i % 30 === 0) console.log((i/60).toFixed(1), 'tilt', h.debug.tilt.toFixed(1), 'h', h.debug.h.toFixed(2), 'spd', h.debug.speed.toFixed(2), h.state);
}
for (const [k, v] of Object.entries(mx)) console.log(k, 'vmax', v.v.toFixed(1), '@', v.tv.toFixed(2), 'wmax', v.w.toFixed(1));
