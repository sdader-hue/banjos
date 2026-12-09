// Saut du cheval : hauteur, longueur, réception, chutes ; au pas, au trot, au galop
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createHorse, stepHorse } from '../shared/sim/horse.js';
await R.init();
for (const thr of [3]) {
  const sim = new Sim(R, { arena: 'rodeo' }), H = createHorse(sim, { x: -35, y: 0, z: 0 }, Math.PI / 2);
  sim.substepHooks.push((dt) => stepHorse(H, sim, dt));
  const ev = []; let t = 0, y0 = 0, ymax = 0, x0 = 0, jumped = 0;
  while (t < 14) { t += 1 / 60;
    H.input.throttle = H.vWant < thr * 2.8 ? 1 : 0; H.input.jump = t > 5 && t < 5.1 || t > 9 && t < 9.1;
    sim.tick(1 / 60); const p = H.body.rb.translation();
    for (const e of sim.events) { if (e.type === 'horseJump') { y0 = p.y; ymax = p.y; x0 = p.x; } if (e.type === 'horseLand') ev.push(`réception ${e.hard ? 'DURE' : 'ok'} v${e.v.toFixed(1)} haut ${(ymax - y0).toFixed(2)} long ${(p.x - x0).toFixed(1)}`); if (e.type === 'horseFall') ev.push('CHUTE ' + e.why); }
    sim.events.length = 0; ymax = Math.max(ymax, p.y); if (t > 5 && t < 7.5 && Math.round(t * 60) % 6 === 0) { const q = H.body.rb.rotation(), uy = 1 - 2 * (q.x * q.x + q.z * q.z); console.log(t.toFixed(2), H.jumpPh, 'incl', (Math.acos(Math.min(1, uy)) * 57.3).toFixed(0), 'vy', H.body.rb.linvel().y.toFixed(1), 'stag', (H.stagger || 0).toFixed(2), 'sp', H.speed.toFixed(1)); }
  }
  console.log('vitesse', H.speed.toFixed(1), 'm/s :', ev.join(' | '));
}
