import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
let falls = 0, causes = {}, maxV = 0;
for (let s = 0; s < 16; s++) { Object.assign(CFG, DEF, p);
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, seed: 50 + s });
  let tgt = { x: 3, z: 0 }, rs = s + 1; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  for (let i = 0; i < 60 * 20; i++) {
    const me = h.parts.trunk.rb.translation(); const dx = tgt.x - me.x, dz = tgt.z - me.z, d = Math.hypot(dx, dz);
    if (d < 0.5 || i % 180 === 0) tgt = { x: (rng() - 0.5) * 8, z: (rng() - 0.5) * 8 };
    h.input.x = dx / d; h.input.z = dz / d; sim.tick(); maxV = Math.max(maxV, h.debug.speed || 0);
    if (h.state === 'au sol' && h.stateTime < 0.02) { causes[h.fallCause] = (causes[h.fallCause] || 0) + 1; }
  }
  falls += h.falls; }
console.log((process.argv[2] || 'défaut').padEnd(30), `16×20 s de marche avec virages : chutes ${falls} ${JSON.stringify(causes)} vMax ${maxV.toFixed(2)}`);
