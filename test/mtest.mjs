import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R, { noStage: true }); const o = sim.props.find((p) => p.kind === 'banquette');
console.log('avant', o.rb.mass(), o.colliders.map((c) => c.mass()));
for (const c of o.colliders) c.setMass(c.mass() * 0.2); sim.tick();
console.log('après', o.rb.mass(), o.colliders.map((c) => c.mass()));
