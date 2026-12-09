import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const k of (process.env.P || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; }
const sim = new Sim(R); const h = sim.addHuman({ position: { x: +(process.env.X || 0), y: 0, z: +(process.env.Z || -6) }, seed: 200 }); for (let i = 0; i < 30; i++) sim.tick();
for (let i = 0; i < 60 * 6; i++) { h.input.z = 1; sim.tick(); }
const p = h.parts.trunk.rb.translation(); console.log('z', p.z.toFixed(2), 'state', h.state, 'falls', h.falls, 'onStairs', h.onStairs, 'speed', h.debug?.speed);
