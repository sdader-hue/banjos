import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const put = (sim, h, arm, o) => { const hp = sim.handPos(arm); o.rb.setTranslation({ x: hp.x, y: hp.y - 0.1, z: hp.z + 0.05 }, true); o.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); o.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); sim.grab(h, arm, sim.nearestGrabbable(h, arm)); };
const res = [];
for (const kind of ['verre', 'bouteille', 'chaise', 'caisse']) for (const d of [0.4, 0.8]) {
  let falls = 0, drops = 0, dist = 0, drunk = 0;
  for (let s = 0; s < 4; s++) {
    Object.assign(CFG, DEF, p, { drunk: d });
    const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 }, heading: 0, seed: 40 + s });
    for (let i = 0; i < 40; i++) sim.tick();
    const o = sim.props.find((x) => x.kind === kind && !x.heldBy); put(sim, h, h.arms[s % 2], o);
    for (let i = 0; i < 30; i++) sim.tick();
    const p0 = h.parts.trunk.rb.translation();
    for (let i = 0; i < 60 * 6; i++) { h.input.z = 1; h.input.x = Math.sin(i / 90) * 0.6; sim.tick(); }
    h.input.z = 0; h.input.x = 0;
    if (kind === 'verre' || kind === 'bouteille') { for (let i = 0; i < 100; i++) { h.input.drink = true; sim.tick(); } h.input.drink = false; drunk += h.drinks || 0; }
    const p1 = h.parts.trunk.rb.translation(); dist += Math.hypot(p1.x - p0.x, p1.z - p0.z) / 4;
    falls += h.falls; if (!h.arms.some((a) => a.hold)) drops++;
  }
  res.push(`${kind} ivresse ${d}: chutes ${falls}/4, lâché ${drops}/4, distance ${dist.toFixed(1)}m${kind === 'verre' || kind === 'bouteille' ? `, bu ${drunk}/4` : ''}`);
}
console.log((process.argv[2] || 'défaut') + '\n  ' + res.join('\n  '));
