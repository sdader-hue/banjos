// Étage : monter / descendre l'escalier, casser une rambarde, tomber du balcon.
// usage : node test/stairs.mjs "cle=val" [drunk]
import R from '@dimforge/rapier3d-compat';
import { Sim, FLOOR } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const drunk = process.argv[3] !== undefined ? +process.argv[3] : DEF.drunk;
const N = +(process.env.N || 4);
const pos = (h) => h.parts.trunk.rb.translation();
const steer = (h, tx, tz, k = 1) => { const t = pos(h), dx = tx - t.x, dz = tz - t.z, d = Math.hypot(dx, dz) || 1; h.input.x = dx / d * k; h.input.z = dz / d * k; h.input.aimYaw = null; return d; };
const res = { up: 0, upT: 0, down: 0, downT: 0, fallsUp: 0, fallsDown: 0, walkRail: 0, sprintRail: 0, offFall: 0, landV: 0, airborne: 0, n: 0 };
for (let s = 0; s < N; s++) {
  Object.assign(CFG, DEF, p, { drunk });
  // 1) monter
  const SX = +(process.env.SX || -6.9), Z0 = SX > 0 ? 0.1 : -1.0;   // SX=6.9 : escalier de droite
  let sim = new Sim(R); let h = sim.addHuman({ position: { x: SX, y: 0, z: Z0 - 1.4 }, seed: 5 + s, heading: 0 });
  for (let i = 0; i < 30; i++) sim.tick();
  let t = 0, ok = false;
  for (; t < 12 * 60; t++) { const d = pos(h).z < 4.6 ? steer(h, SX, 6.0) : steer(h, SX - Math.sign(SX) * 1.4, 6.0); sim.tick(); if (pos(h).y > FLOOR.h + 0.6 && pos(h).z > 5.0) { ok = true; break; } void d; }
  res.up += ok ? 1 : 0; res.upT += t / 60; res.fallsUp += h.falls;
  if (!ok) console.log('  montée ratée', s, JSON.stringify(pos(h)), h.state, h.fallCause);
  // 2) redescendre
  if (ok) {
    const f0 = h.falls; let okD = false, td = 0;
    for (; td < 12 * 60; td++) { if (Math.abs(pos(h).x) < 6.5 && pos(h).z > 4.6) steer(h, SX, 5.6); else steer(h, SX, Z0 - 1.2); sim.tick(); if (pos(h).y < 1.3 && pos(h).z < Z0 - 0.4) { okD = true; break; } }
    res.down += okD ? 1 : 0; res.downT += td / 60; res.fallsDown += h.falls - f0;
    if (!okD) console.log('  descente ratée', s, JSON.stringify(pos(h)), h.state, h.fallCause);
  }
  // 3) marcher contre la rambarde (doit tenir), puis sprinter dedans (doit casser)
  sim = new Sim(R); h = sim.addHuman({ position: { x: 1.0, y: FLOOR.h, z: 6.3 }, seed: 9 + s, heading: Math.PI });
  for (let i = 0; i < 40; i++) sim.tick();
  for (let i = 0; i < 3 * 60; i++) { h.input.x = 0; h.input.z = -1; sim.tick(); }
  res.walkRail += sim.rails.filter((r) => !r.rail).length ? 1 : 0;
  h.input.z = 0; for (let i = 0; i < 60; i++) { h.input.z = 1; sim.tick(); } for (let i = 0; i < 40; i++) { h.input.z = 0; sim.tick(); }
  let maxY = 9, vmin = 0;
  for (let i = 0; i < 4 * 60; i++) { h.input.x = 0; h.input.z = -1; h.input.sprint = true; sim.tick(); maxY = Math.min(maxY, pos(h).y); vmin = Math.min(vmin, h.parts.trunk.rb.linvel().y); }
  const broke = sim.rails.filter((r) => !r.rail).length;
  res.sprintRail += broke ? 1 : 0; res.offFall += maxY < 1.4 ? 1 : 0; res.landV += -vmin;
  console.log(`  essai ${s}: monté ${ok} en ${(t / 60).toFixed(1)} s · rambarde en marchant ${res.walkRail ? 'cassée' : 'tient'} · sprint: ${broke} tronçon(s) cassé(s) · plus bas ${maxY.toFixed(2)} m · état ${h.state} (${h.fallCause}) · PV ${h.hp}`);
  res.n++;
}
const n = res.n;
console.log(`iv ${drunk} | montée ${res.up}/${n} (${(res.upT / n).toFixed(1)} s, chutes ${res.fallsUp}) | descente ${res.down}/${n} (${(res.downT / n).toFixed(1)} s, chutes ${res.fallsDown}) | rambarde cassée en marchant ${res.walkRail}/${n} | en sprint ${res.sprintRail}/${n} | tombé du balcon ${res.offFall}/${n} | vitesse de chute ${(res.landV / n).toFixed(1)} m/s`);
