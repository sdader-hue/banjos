// Coup violent contre la rambarde : elle casse, on tombe du balcon, réception en ragdoll.
import R from '@dimforge/rapier3d-compat';
import { Sim, FLOOR } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const pos = (h) => h.parts.trunk.rb.translation();
let broke = 0, fell = 0, fallen = 0, dmg = 0, n = 0, evs = {};
for (let s = 0; s < 8; s++) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: -2 + s * 0.9, y: FLOOR.h, z: +(process.env.Z || 5.6) }, seed: 3 + s, heading: Math.PI });
  for (let i = 0; i < 40; i++) sim.tick();
  const hp0 = h.hp; let minY = 9, stAtLand = null;
  for (let i = 0; i < 4 * 60; i++) {
    if (i === 10) { const P = process.env.PART || 'chest'; h.receiveHit(P, { x: (s % 3 - 1) * 30, y: 25, z: -(+process.env.J || 230) }, h.parts[P].rb.translation(), 10, 0.95); }
    sim.tick(); minY = Math.min(minY, pos(h).y);
    if (stAtLand === null && pos(h).y < 0.7) stAtLand = h.state;
  }
  for (const e of sim.events) evs[e.type] = (evs[e.type] || 0) + 1;
  const b = sim.rails.filter((r) => !r.rail).length; broke += b ? 1 : 0; fell += minY < 1.2 ? 1 : 0; fallen += stAtLand === 'au sol' ? 1 : 0; dmg += hp0 - h.hp; n++;
  console.log(`essai ${s}: ${b} tronçon(s) cassé(s), plus bas ${minY.toFixed(2)} m, état à l'arrivée ${stAtLand}, PV perdus ${hp0 - h.hp}, cause ${h.fallCause}`);
}
console.log(`rambarde cassée ${broke}/${n} · tombé ${fell}/${n} · au sol à l'arrivée ${fallen}/${fell} · PV perdus moy ${(dmg / n).toFixed(0)} · évènements ${JSON.stringify(evs)}`);
