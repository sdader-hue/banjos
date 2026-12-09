// Muscles = f(énergie, ivresse) : debout 10 s / marche 10 s à différents états -> chutes, relevés, tenue
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const [label, energy, drinks] of [['frais, sobre', 100, 0], ['énergie 30 %', 30, 0], ['énergie 5 %', 5, 0], ['4 verres', 100, 4], ['8 verres', 100, 8], ['8 verres, énergie 20 %', 20, 8]]) {
  let falls = 0, fallsW = 0, ups = 0, mus = 0, h0 = 0, n = 0;
  for (let s = 0; s < 3; s++) {
    for (const walk of [false, true]) {
      const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
      const h = sim.addHuman({ position: { x: -3, y: 0, z: -3 }, seed: 4 + s, heading: 0.8 });
      h.drunkExtra = drinks * CFG.drinkDrunk;
      for (let i = 0; i < 60 * 10; i++) {
        h.energy = Math.min(h.energy, energy + 0.0001); if (i === 0) h.energy = energy;
        if (walk) { const a = i / 60 * 0.6; h.input.x = Math.sin(a); h.input.z = Math.cos(a); }
        const st = h.state; sim.tick(); if (st === 'se relève' && h.state === 'debout') ups++;
        if (h.state === 'debout') { mus += h.muscle; h0 += h.debug.h; n++; }
      }
      if (walk) fallsW += h.falls; else falls += h.falls;
    }
  }
  console.log(label.padEnd(24), `muscles ${(mus / n * 100).toFixed(0)}% | chutes debout ${falls}/3, en marchant ${fallsW}/3 | relevés réussis ${ups} | bassin ${(h0 / n).toFixed(2)} m`);
}
