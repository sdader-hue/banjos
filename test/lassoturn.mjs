// virage franc au galop : temps pour atteindre 90 % de la rotation voulue, rayon, et à-coups
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createHorse, stepHorse, HORSE } from '../shared/sim/horse.js';
import { LASSO_HORSE } from '../shared/game/lasso.js';
await R.init();
for (const [name, cfg] of [['joute', HORSE], ['lasso', LASSO_HORSE]]) {
  const sim = new Sim(R, { arena: 'joute' }), H = createHorse(sim, { x: -40, y: 0, z: 6 }, Math.PI / 2); H.cfg = cfg;
  sim.substepHooks.push((dt) => stepHorse(H, sim, dt));
  let t90 = null, wMax = 0, pw = 0, yawJ = 0, slide = 0, vAt = 0;
  for (let i = 1; i <= 60 * 8; i++) { const t = i / 60; H.input.throttle = 1; H.input.steer = t > 6 ? 1 : 0; sim.tick(1 / 60);
    const w = Math.abs(H.body.rb.angvel().y); if (t > 6) { if (!vAt) vAt = H.speed; wMax = Math.max(wMax, w); yawJ = Math.max(yawJ, Math.abs(w - pw) * 60); if (H.slide) slide++; } pw = w;
    if (t > 6 && t90 == null && w > 0.9 * (cfg.turnGallop + (cfg.turnWalk - cfg.turnGallop) * 0)) t90 = t - 6; }
  console.log(name, `vitesse ${vAt.toFixed(1)} m/s · rotation max ${wMax.toFixed(2)} rad/s (rayon ${(H.speed / Math.max(wMax, .01)).toFixed(1)} m, vitesse en courbe ${H.speed.toFixed(1)}) · 90 % atteint en ${t90?.toFixed(2)} s · à-coup ${yawJ.toFixed(1)} rad/s² · glisse ${(slide / 60).toFixed(1)} s`, H.fallen ? 'TOMBÉ' : '');
}
