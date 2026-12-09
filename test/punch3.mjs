// Réactivité du poing : taps d'une seule frame (compteur d'appuis), délai appui -> départ du coup, enchaînement.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const TICK = 1 / 60;
for (const gap of [0.5, 0.25, 0.15, 0.1, 0.07]) {
  let presses = 0, strikes = 0, hits = 0, lat = [], falls = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed }), b = sim.addHuman({ position: { x: 0, y: 0, z: 0.85 }, heading: Math.PI, seed: seed + 7 });
    a.input.attackSeq = 0; b.input.aimYaw = Math.PI; b.manualGetup = true;
    for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
    let next = 0, pend = [], sc0 = a.strikeCount || 0;
    for (let i = 0; i < Math.round(3 / TICK); i++) {
      const t = i * TICK; a.input.aimYaw = 0;
      a.input.attack = false;
      if (t >= next && presses < 1e9) { a.input.attackSeq++; a.input.attack = true; presses++; pend.push(t); next = t + gap; }
      sim.tick();
      const sc = a.strikeCount || 0; if (sc > sc0) { strikes += sc - sc0; sc0 = sc; const p0 = pend.shift(); if (p0 !== undefined) lat.push(t - p0); }
      for (const e of sim.events) if (e.type === 'slap' && !e.kick && e.from === a.index) hits++; sim.events.length = 0;
    }
    falls += a.falls ? 1 : 0;
  }
  lat.sort((x, y) => x - y);
  console.log(`un tap toutes les ${gap}s : appuis ${presses} · coups partis ${strikes} · touches ${hits} · délai médian ${(lat[lat.length >> 1] * 1000).toFixed(0)} ms (max ${(lat[lat.length - 1] * 1000).toFixed(0)}) · A tombe ${falls}/3`);
}
