// Relevé après une chute dans une direction quelconque (+ option ramper avant) : réussite au 1er essai, temps
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; }
const CRAWL = !!process.env.CRAWL;
let first = 0, ok = 0, tt = 0, n = 0;
for (let s = 0; s < 12; s++) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0.5, y: 0, z: -1.0 }, seed: 3 + s }); h.manualGetup = true;
  for (let i = 0; i < 30; i++) sim.tick();
  const a = s / 12 * Math.PI * 2;
  h.receiveHit('chest', { x: Math.sin(a) * 320, y: 20, z: Math.cos(a) * 320 }, h.parts.chest.rb.translation(), 5, 0.9);
  for (let i = 0; i < 150; i++) sim.tick();
  if (CRAWL) { const b = a + 2; for (let i = 0; i < 180; i++) { h.input.x = Math.sin(b); h.input.z = Math.cos(b); sim.tick(); } h.input.x = h.input.z = 0; for (let i = 0; i < 60; i++) sim.tick(); }
  let tries = 0, up = false, t = 0;
  for (; t < 900; t++) { const ask = h.state === 'au sol' && t % 30 === 0; if (ask) tries++; h.input.getup = ask; sim.tick(); if (h.state === 'debout') { up = true; break; } }
  if (up && tries === 1) first++; if (up) { ok++; tt += t / 60; } n++;
}
console.log(`${CRAWL ? 'après avoir rampé' : 'chute'} : relevé ${ok}/${n} · du premier coup ${first}/${n} · temps moyen ${(tt / Math.max(1, ok)).toFixed(1)} s`);
