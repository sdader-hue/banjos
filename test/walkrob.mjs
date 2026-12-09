import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const out = [];
for (const d of [0.6, 0.9]) { Object.assign(CFG, DEF, p, { drunk: d }); let wf = 0, sf = 0, causes = {}, dist = 0;
  for (let s = 0; s < 10; s++) { const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -6 }, seed: 21 + s * 13 }); for (let i = 0; i < 30; i++) sim.tick();
    const p0 = h.parts.trunk.rb.translation();
    for (let i = 0; i < 360; i++) { h.input.z = 1; sim.tick(); } if (h.falls) { wf++; causes[h.fallCause] = (causes[h.fallCause] || 0) + 1; }
    const p1 = h.parts.trunk.rb.translation(); dist += Math.hypot(p1.x - p0.x, p1.z - p0.z) / 10;
    const f0 = h.falls; for (let i = 0; i < 180; i++) { h.input.z = 0; sim.tick(); } if (h.falls > f0) sf++; }
  out.push(`d${d}: marche chutes ${wf}/10 ${JSON.stringify(causes)} dist ${dist.toFixed(1)} | arrêt chutes ${sf}/10`); }
console.log((process.argv[2] || 'défaut').padEnd(40), out.join('  ||  '));
