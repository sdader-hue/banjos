import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const tilt = (h, pn) => (Math.acos(M.qrot(h.parts[pn].rb.rotation(), { x: 0, y: 1, z: 0 }).y) * 57.3).toFixed(0);
for (const sitT of [0, 30, 120]) {
  const sim = new Sim(R); const ch = sim.props.find((o) => o.kind === 'chaise' && o.seatTop);
  ch.rb.setTranslation({ x: 0, y: 0, z: 2.5 }, true); ch.rb.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); ch.seatYaw = 0;
  const h = sim.addHuman({ position: { x: 0, y: 0, z: 2.55 + 0.45 }, heading: 0 });
  for (let i = 0; i < 30; i++) sim.tick();
  if (sitT) { h.sitOn(ch, sim.world, R); for (let i = 0; i < sitT; i++) sim.tick(); h.standUp(); }
  for (let i = 0; i < 400; i++) sim.tick();
  console.log('assis', sitT, 'ticks → buste', tilt(h, 'chest'), 'bassin', tilt(h, 'trunk'), h.state);
}
