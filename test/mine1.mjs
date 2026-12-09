import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createCart, stepCart, MINE } from '../shared/sim/minecart.js';
await R.init();
const t0 = Date.now();
const sim = new Sim(R, { arena: 'mine' }); const T = sim.track;
console.log('construit en', Date.now() - t0, 'ms ; longueur', T.L, 'dénivelé', (T.Y[0] - T.Y[T.n - 1]).toFixed(1));
const A = T.at(T.startS), yaw = Math.atan2(A.tx, A.tz);
const C = createCart(sim, { x: A.x, y: T.roadY(T.startS, 0) + 0.6, z: A.z }, yaw);
const h = sim.addHuman({ position: { x: A.x, y: T.roadY(T.startS, 0) + 0.7, z: A.z }, heading: yaw, seed: 1 });
h.sitOn(C.o, sim.world, R); C.owner = h;
sim.substepHooks.push((dt) => stepCart(C, sim, dt));
for (let i = 0; i < 60 * 40; i++) {
  const p = C.o.rb.translation(), N = T.nearest(p.x, p.z);
  // pilote simple : suivre le centre
  if (N) { const ah = T.at(Math.min(T.L, N.s + 7)), dx = ah.x - p.x, dz = ah.z - p.z, q = C.o.rb.rotation(); const f = { x: 2 * (q.x * q.z + q.w * q.y), z: 1 - 2 * (q.x * q.x + q.y * q.y) };
    const ang = Math.atan2(f.x * dz - f.z * dx, f.x * dx + f.z * dz); C.input.steer = Math.max(-1, Math.min(1, -ang * 2.5)); C.input.push = i < 180 ? 1 : 0; C.input.brake = C.speed > 12 && Math.abs(T.at(N.s + 12).k) > 0.03 ? 1 : 0; }
  sim.tick(); if (h.seat && i < 200 && i % 10 === 0) console.log('  err', h.seat.err?.toFixed(2), 'trunk y-cart', (h.parts.trunk.rb.translation().y - C.o.rb.translation().y).toFixed(2));
  if (i % 120 === 0) { const v = C.o.rb.linvel(); console.log((i / 60).toFixed(0), 's', N?.s.toFixed(0), 'lat', N?.lat.toFixed(1), 'v', Math.hypot(v.x, v.y, v.z).toFixed(1), 'roues', [0, 1, 2, 3].map((k) => C.vc.wheelIsInContact(k) ? 1 : 0).join(''), 'assis', !!h.seat, 'dégâts', C.dmg.map((d) => d.toFixed(2)).join(','), 'retourné', C.flipT.toFixed(1)); }
}
