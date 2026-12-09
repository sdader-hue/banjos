// Saut avec élan : distance (du décollage à la réception) et hauteur des pieds.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
for (const [lab, mag, sprint] of [['arrêté', 0, false], ['marche', 1, false], ['course', 1, true]]) {
  const res = [];
  for (let seed = 1; seed <= 4; seed++) {
    const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: -4, y: 0, z: -6 }, heading: 0, seed }); h.energy = 100; h.jumpCost = 5;
    for (let i = 0; i < 30; i++) sim.tick();
    let air = null, ymax = 0, land = null, fell = false;
    for (let i = 0; i < 260; i++) { h.input.z = mag; h.input.sprint = sprint; h.input.aimYaw = 0; h.input.jump = i >= 120 && i < 126 && !air; sim.tick();
      const p = h.parts.trunk.rb.translation(), ft = Math.min(...h.legs.map((l) => l.foot.rb.translation().y));
      if (i >= 120 && h.state === 'en l\'air' && !air) air = { z: p.z, y: p.y, i };
      if (air && !land) { ymax = Math.max(ymax, p.y - air.y); if (h.state !== 'en l\'air') { land = { z: p.z, i }; fell = h.state === 'au sol'; } } }
    res.push(land ? `${(land.z - air.z).toFixed(2)}m +${ymax.toFixed(2)} ${((land.i - air.i) / 60).toFixed(2)}s${fell ? ' CHUTE' : ''}` : 'pas de saut');
  }
  console.log(lab.padEnd(8), res.join(' | '));
}
