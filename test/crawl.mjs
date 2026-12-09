// Au sol : ramper avec ZQSD (force au bassin), pivoter, puis se relever sur demande (relevé manuel du joueur)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
import { CFG } from '../shared/sim/config.js';
for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; }
const pos = (h) => h.parts.trunk.rb.translation();
let dist = 0, n = 0, upOk = 0, stayDown = 0, turned = 0;
for (let s = 0; s < 6; s++) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 }, seed: 3 + s }); h.manualGetup = true;
  for (let i = 0; i < 30; i++) sim.tick();
  h.receiveHit('chest', { x: 0, y: 20, z: -320 }, h.parts.chest.rb.translation(), 5, 0.9);
  for (let i = 0; i < 120; i++) sim.tick();
  const p0 = { ...pos(h) };
  // ramper vers +x pendant 4 s
  for (let i = 0; i < 240; i++) { h.input.x = 1; h.input.z = 0; sim.tick(); }
  const p1 = pos(h), d = p1.x - p0.x; dist += d;
  // tourner : ramper vers +z
  for (let i = 0; i < 180; i++) { h.input.x = 0; h.input.z = 1; sim.tick(); }
  const p2 = pos(h); if (p2.z - p1.z > 0.4) turned++;
  h.input.x = 0; h.input.z = 0;
  // reste au sol sans demande
  for (let i = 0; i < 240; i++) sim.tick(); if (h.state === 'au sol') stayDown++;
  // demande de relevé
  let up = false; for (let i = 0; i < 360; i++) { h.input.getup = i % 90 < 10; sim.tick(); if (h.state === 'debout') { up = true; break; } }
  upOk += up ? 1 : 0; n++;
  console.log(`essai ${s}: rampé ${d.toFixed(2)} m en 4 s · tourné ${(p2.z - p1.z).toFixed(2)} m · reste au sol sans clic ${h.state !== 'debout'} · relevé ${up} ${up ? "" : JSON.stringify(h.getupWhy)}`);
}
console.log(`ramper : ${(dist / n).toFixed(2)} m en 4 s · changement de direction ${turned}/${n} · reste au sol sans demande ${stayDown}/${n} · relevé sur demande ${upOk}/${n}`);
