globalThis.FLAT_BOWL = 1;
import R from '@dimforge/rapier3d-compat';
const { Sim } = await import('../shared/sim/world.js');
await R.init();
const sim = new Sim(R, { arena: process.argv[2] || 'bowling' });
const x0 = +(process.argv[3] || 0);
const h = sim.addHuman({ position: { x: x0, y: 0.02, z: 2 }, heading: 0, color: 0x884422, seed: 7 }); h.noFight = true; h.drunkExtra = 0; h.sprintCost = 0;
const name = new Map(); for (const s of sim.statics) for (const c of (s.colliders || [s.collider])) name.set(c.handle, s.kind);
let prev = 'debout', seen = new Set();
for (let i = 0; i < 10 * 60; i++) { h.input.x = 0; h.input.z = 1; h.input.sprint = true; h.energy = 100; sim.tick(1 / 60);
  for (const p of h.list) for (const c of p.colliders) sim.world.contactPairsWith(c, (c2) => { const k = p.name + '>' + (name.get(c2.handle) || (h.list.some((q) => q.colliders.includes(c2)) ? 'self' : 'h' + c2.handle)); if (!seen.has(k)) { seen.add(k); console.log((i / 60).toFixed(2), 'contact', k); } });
  if (h.state === 'au sol' && prev !== 'au sol') console.log((i / 60).toFixed(2), 'CHUTE', h.fallCause, h.parts.trunk.rb.translation().z.toFixed(1)); prev = h.state; }
