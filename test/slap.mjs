import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init(); CFG.drunk = +(process.env.D || 0.3);
export async function duel(charge, dist, side = 'L', seed = 1) {
  const sim = new Sim(R);
  const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed });
  const b = sim.addHuman({ position: { x: 0, y: 0, z: dist }, heading: Math.PI, seed: seed + 7 });
  for (let i = 0; i < 60; i++) sim.tick();
  const key = side === 'L' ? 'slapL' : 'slapR';
  const holdTicks = Math.round(charge * CFG.slapChargeTime * 60) + 1;
  let ev = null;
  for (let i = 0; i < 60 * 4; i++) { a.input[key] = i < holdTicks; sim.tick(); if (!ev && sim.events.length) ev = sim.events[0]; }
  return { ev, bFell: b.falls > 0, aFell: a.falls > 0, hp: b.hp };
}
if ((process.argv[1] || '').endsWith('slap.mjs')) {
  for (const dist of [0.75, 0.9, 1.05]) for (const c of [0.15, 0.5, 1]) for (const side of ['L', 'R']) {
    const r = await duel(c, dist, side);
    console.log(`dist ${dist} charge ${c} ${side}:`, r.ev ? `touché (${r.ev.head ? 'tête' : 'corps'}) puissance ${r.ev.power.toFixed(2)} dégâts ${r.ev.dmg}` : 'raté', '| cible tombe', r.bFell, '| frappeur tombe', r.aFell, '| PV', r.hp);
  }
}
