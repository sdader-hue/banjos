import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
for (let s = 0; s < 3; s++) {
  const sim = new Sim(R); let rs = 77 + s; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.2, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: s * 10 + i + 1 }));
  const down = H.map(() => 0), info = H.map(() => ({}));
  for (let i = 0; i < 60 * 90; i++) {
    H.forEach((h, k) => botThink(h, H[(k + 1) % 3], 1 / 60, rng, sim)); sim.tick(); sim.events.length = 0;
    H.forEach((h, k) => {
      if ((h.state === 'au sol' || h.state === 'se relève') && !h.ko) {
        down[k] += 1 / 60; const st = h.state; info[k][st] = (info[k][st] || 0) + 1;
        if (down[k] > 20 && !h._s) { h._s = 1; const t = h.parts.trunk.rb.translation();
          console.log(`seed ${s} perso ${k} au sol depuis 20 s : pos ${t.x.toFixed(2)},${t.y.toFixed(2)},${t.z.toFixed(2)} énergie ${h.energy.toFixed(0)} tentatives ${JSON.stringify(info[k])} échecs ${h.getupFails} tilt ${h.debug.tilt?.toFixed(0)} h ${h.debug.h?.toFixed(2)} pieds contact ${h.legs.map(l => +l.contact).join('')} charge ${h.legs.map(l => (l.loadS / (h.mass * 9.81)).toFixed(2)).join('/')}`); }
      } else { down[k] = 0; h._s = 0; info[k] = {}; }
    });
  }
}
