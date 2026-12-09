// Allures : marche (joystick à mi-course / au bord), sprint (bouton Courir). Vitesse stable et chutes.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
for (const [lab, mag, sprint] of [['joystick à moitié', 0.5, false], ['joystick au bord', 1, false], ['Courir activé', 1, true]]) {
  let v = 0, falls = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const sim = new Sim(R, { noStage: true }); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: -4, y: 0, z: -5 }, heading: 0, seed });
    for (let i = 0; i < 30; i++) sim.tick();
    let p0, p1x; for (let i = 0; i < 150; i++) { h.input.z = mag; h.input.x = 0; h.input.sprint = sprint; h.input.aimYaw = 0; sim.tick(); if (i === 90) p0 = { ...h.parts.trunk.rb.translation() }; if (i === 149) p1x = { ...h.parts.trunk.rb.translation() }; }
    const p1 = p1x; v += Math.hypot(p1.x - p0.x, p1.z - p0.z) / 1 / 3; falls += h.falls ? 1 : 0;
  }
  console.log(`${lab} : ${v.toFixed(2)} m/s · chutes ${falls}/3`);
}
