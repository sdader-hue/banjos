globalThis.FLAT_BOWL = 1;
import R from '@dimforge/rapier3d-compat';
const { Sim } = await import('../shared/sim/world.js');
await R.init();
const arena = process.argv[2] || 'bowling', dir = process.argv[3] === 'x' ? { x: 1, z: 0 } : { x: 0, z: 1 };
const sim = new Sim(R, { arena });
const p0 = arena === 'town' ? { x: -20, y: 0.02, z: 8 } : { x: -10, y: 0.02, z: 2 };
const h = sim.addHuman({ position: p0, heading: Math.atan2(dir.x, dir.z), color: 0x884422, seed: 7 }); h.noFight = true; h.drunkExtra = 0; h.sprintCost = 0;
for (let i = 0; i < 8 * 60; i++) { h.input.x = dir.x; h.input.z = dir.z; h.input.sprint = true; h.energy = 100; sim.tick(1 / 60);
  if (i % 6 === 0) { const t = h.parts.trunk.rb.translation(); console.log((i / 60).toFixed(1), h.state, 'y', t.y.toFixed(2), 'v', Math.hypot(h.parts.trunk.rb.linvel().x, h.parts.trunk.rb.linvel().z).toFixed(2), 'feet', h.legs.map((l) => (l.contact ? 'C' : '-') + l.foot.rb.translation().y.toFixed(2)).join(' '), 'drunk', (h.dk?.() ?? 0).toFixed(2)); } }
