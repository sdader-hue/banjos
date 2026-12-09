// Quilles : trajectoire d'un tonneau lâché en haut de la piste (vitesse, sauts aux ruptures de pente, déviations)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { bowlY, laneX } from '../shared/sim/arenas.js';
import * as M from '../shared/sim/math.js';
await R.init();
for (const [x0, sp] of [[0, 5], [1.5, 7], [-1.5, 4]]) {
  const sim = new Sim(R, { arena: 'bowling' });
  const C_ = (x, y, z, hh, r) => ({ shape: 'cyl', size: [hh, r], off: [x, y, z], color: 0 });
  const o = sim.addBody({ kind: 'tonneau', mass: 22, friction: 0.55, restitution: 0.25, damping: 0.03, cols: [C_(0, 0, 0, 0.42, 0.3)], pos: { x: x0, y: bowlY(x0, 55) + 0.35, z: 55 }, q: M.qaxis(0, 0, 1, Math.PI / 2) });
  o.rb.setAngularDamping(0.02); o.rb.setLinvel({ x: 0, y: 0, z: -sp }, true); o.rb.setAngvel({ x: -sp / 0.3, y: 0, z: 0 }, true);
  let air = 0, maxAir = 0, out = [];
  for (let i = 0; i < 60 * 14; i++) { sim.tick(1 / 60); const p = o.rb.translation(), v = o.rb.linvel(), g = bowlY(p.x, p.z), h = p.y - 0.3 - g;
    if (h > 0.12) { air++; maxAir = Math.max(maxAir, h); }
    if (i % 30 === 0) out.push(`z${p.z.toFixed(1)} x${(p.x - laneX(p.z)).toFixed(1)} v${Math.hypot(v.x, v.z).toFixed(1)} h${h.toFixed(2)}`); if (p.z < -1) break; }
  console.log(`départ x=${x0} v=${sp} : temps en l'air ${(air / 60).toFixed(2)} s, plus haut ${maxAir.toFixed(2)} m\n  ` + out.join(' | '));
}
