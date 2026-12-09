globalThis.FLAT_BOWL = 1; globalThis.BOX_FLOOR = !!process.env.BOX; globalThis.SOLID_HALF = +(process.argv[2] ?? 0);
import R from '@dimforge/rapier3d-compat';
const { Sim } = await import('../shared/sim/world.js');
await R.init();
for (const [dir, p0] of [[{ x: 0, z: 1 }, { x: 0, z: -6 }], [{ x: 1, z: 0 }, { x: -3.5, z: 10 }], [{ x: 0.7071, z: 0.7071 }, { x: -3.5, z: 4 }]]) {
  let falls = 0;
  for (let k = 0; k < 6; k++) { const sim = new Sim(R, { arena: 'bowling' });
    const h = sim.addHuman({ position: { ...p0, y: 0.02, z: p0.z + k * 0.37 }, heading: Math.atan2(dir.x, dir.z), color: 0x884422, seed: 7 + k }); h.noFight = true; h.drunkExtra = 0; h.sprintCost = 0;
    let prev = 'debout'; for (let i = 0; i < (dir.z === 1 ? 6 : 1.4) * 60; i++) { h.input.x = dir.x; h.input.z = dir.z; h.input.sprint = true; h.energy = 100; sim.tick(1 / 60); if (h.state === 'au sol' && prev !== 'au sol') falls++; prev = h.state; } }
  console.log('dir', JSON.stringify(dir), 'chutes', falls);
}
