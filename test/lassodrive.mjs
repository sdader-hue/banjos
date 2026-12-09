// Conduite du cheval du lasso : plein gaz, slalom (direction alternée), freinage ; mesure des à-coups (dérivée de l'accélération, de la vitesse de rotation)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createHorse, stepHorse, HORSE } from '../shared/sim/horse.js';
import { LASSO_HORSE } from '../shared/game/lasso.js';
await R.init();
for (const [name, cfg] of [['joute', HORSE], ['lasso', LASSO_HORSE]]) {
  const sim = new Sim(R, { arena: 'joute' }), H = createHorse(sim, { x: -40, y: 0, z: 6 }, Math.PI / 2); H.cfg = cfg;
  sim.substepHooks.push((dt) => stepHorse(H, sim, dt));
  let pv = 0, pa = 0, pw = 0, jerk = 0, yawJ = 0, maxA = 0, maxW = 0, out = [], brakeD = 0;
  for (let i = 1; i <= 60 * 14; i++) { const t = i / 60;
    H.input.throttle = t < 9 ? 1 : -1; H.input.steer = t > 4 && t < 9 ? 0.7 * Math.cos(2 * Math.PI * (t - 4) / 2.5) : 0;
    sim.tick(1 / 60); const v = H.speed, a = (v - pv) * 60, w = H.body.rb.angvel().y;
    if (i > 5) { jerk = Math.max(jerk, Math.abs(a - pa) * 60); yawJ = Math.max(yawJ, Math.abs(w - pw) * 60); maxA = Math.max(maxA, Math.abs(a)); maxW = Math.max(maxW, Math.abs(w)); }
    if (t >= 9) brakeD += v / 60;
    pv = v; pa = a; pw = w; if (i % 60 === 0) { const p = H.body.rb.translation(); out.push(`${t}s ${v.toFixed(1)}(${p.x.toFixed(0)},${p.z.toFixed(1)})`); };
  }
  console.log(name, out.join(' '), `| acc max ${maxA.toFixed(1)} m/s² · rotation max ${maxW.toFixed(2)} rad/s · à-coup rotation max ${yawJ.toFixed(1)} rad/s² · freinage sur ${brakeD.toFixed(1)} m`, H.fallen ? 'TOMBÉ' : '');
}
