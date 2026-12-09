// Cheval seul : arrêt → pas → trot → galop → virages → freinage. Mesure vitesse, allure, inclinaison, chutes.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createHorse, stepHorse } from '../shared/sim/horse.js';
await R.init();
const sim = new Sim(R, { arena: 'joute' });
const H = createHorse(sim, { x: -30, y: 0, z: 4 }, Math.PI / 2);
sim.substepHooks.push((dt) => stepHorse(H, sim, dt));
const plan = [[3, 0, 0], [2, 0.5, 0], [3, 0.6, 0], [6, 1, 0], [4, 0, 1], [4, 0, -1], [3, -1, 0], [4, 0, 0.6]];
let t = 0, falls = 0; const dt = 1 / 60;
for (const [dur, thr, st] of plan) {
  let maxTilt = 0, vmax = 0, hmin = 9, hmax = 0, n = 0; const yaw0 = H.heading;
  for (let k = 0; k < dur * 60; k++) {
    H.input.throttle = thr; H.input.steer = st; sim.tick(dt); t += dt;
    for (const e of sim.events) if (e.type === 'horseFall') { falls++; console.log('  CHUTE', e.why, t.toFixed(1)); } sim.events.length = 0;
    const p = H.body.rb.translation(), q = H.body.rb.rotation(), uy = 1 - 2 * (q.x * q.x + q.z * q.z);
    maxTilt = Math.max(maxTilt, Math.acos(Math.min(1, uy)) * 57.3); vmax = Math.max(vmax, H.speed); hmin = Math.min(hmin, p.y); hmax = Math.max(hmax, p.y);
  }
  const p = H.body.rb.translation();
  console.log(`t=${t.toFixed(1)} gaz=${thr} dir=${st} | v=${H.speed.toFixed(2)} vmax=${vmax.toFixed(2)} voulu=${H.vWant.toFixed(1)} allure=${H.gait} | cap +${((H.heading - yaw0) * 57.3).toFixed(0)}° | incl max ${maxTilt.toFixed(0)}° | h ${hmin.toFixed(2)}–${hmax.toFixed(2)} | pos ${p.x.toFixed(1)},${p.z.toFixed(1)} ${H.fallen ? 'AU SOL' : ''}`);
}
console.log('chutes', falls);
