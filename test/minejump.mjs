// tremplins : temps de vol et longueur du saut selon la vitesse d'arrivée
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createCart, stepCart, CART } from '../shared/sim/minecart.js';
import * as M from '../shared/sim/math.js';
await R.init();
const sim = new Sim(R, { arena: 'mine' }); const T = sim.track;
for (const B of T.BUMPS) for (const v0 of [12, 16, 19]) {
  const s0 = B.s - 14, A = T.at(s0), yaw = Math.atan2(A.tx, A.tz);
  const C = createCart(sim, { x: A.x, y: T.roadY(s0, 0) + 0.4, z: A.z }, yaw);
  sim.substepHooks.length = 0; sim.substepHooks.push((dt) => stepCart(C, sim, dt));
  for (let i = 0; i < 20; i++) sim.tick();
  C.o.rb.setLinvel({ x: A.tx * v0, y: 0, z: A.tz * v0 }, true); C.prevV = null; for (let i = 0; i < 4; i++) sim.tick(); C.dmg = [0, 0, 0, 0]; C.toe = [0, 0, 0, 0];
  let air = 0, airMax = 0, take = null, land = null, hmax = 0;
  for (let i = 0; i < 240; i++) { const p = C.o.rb.translation(), N = T.nearest(p.x, p.z);
    const q = C.o.rb.rotation(), f = M.qrot(q, { x: 0, y: 0, z: 1 }), A1 = T.at(Math.min(T.L, N.s + 4)); const ang = Math.atan2(f.x * A1.tz - f.z * A1.tx, f.x * A1.tx + f.z * A1.tz); C.input.steer = M.clamp(-ang * 3 - N.lat * 0.3, -1, 1);
    sim.tick(); const c = [0, 1, 2, 3].some((k) => C.vc.wheelIsInContact(k));
    if (!c) { air += 1 / 60; if (!take) take = N.s; hmax = Math.max(hmax, p.y - T.roadY(N.s, N.lat)); } else { if (air > airMax) { airMax = air; land = N.s; } air = 0; }
    if (N.s > B.s + 30) break; }
  console.log('tremplin', B.s, 'h', B.h, '· arrivée', v0, 'm/s · vol', airMax.toFixed(2), 's · saut', take && land ? (land - take).toFixed(1) + ' m' : '-', '· envol', take?.toFixed(1), 'pose', land?.toFixed(1), '· dégâts', C.dmg.map((d) => d.toFixed(2)).join('/'));
  sim.world.removeRigidBody(C.o.rb); sim.props.splice(sim.props.indexOf(C.o), 1);
}
