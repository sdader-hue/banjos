// Reproduit la page : 3 persos aux positions de départ, le joueur avance avec la visée caméra.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const SPAWNS = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.2, h: -2.2 }];
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
let tot = 0;
for (const dir of [0, Math.PI, Math.PI / 2, -Math.PI / 2, 0.8]) {
  const sim = new Sim(R); const H = SPAWNS.map((s) => sim.addHuman({ position: { x: s.x, y: 0, z: s.z }, heading: s.h })); const pl = H[0];
  let log = [];
  for (let i = 0; i < 60 * 5; i++) {
    pl.input.aimYaw = dir; pl.input.x = i > 30 && i < 200 ? Math.sin(dir) : 0; pl.input.z = i > 30 && i < 200 ? Math.cos(dir) : 0;
    const f0 = pl.falls; sim.tick(); if (pl.falls > f0) log.push(`chute à ${(i / 60).toFixed(2)}s cause ${pl.fallCause} v ${pl.debug.speed?.toFixed(2)} h ${pl.debug.h?.toFixed(2)} tilt ${pl.debug.tilt?.toFixed(0)}`);
  }
  tot += pl.falls; console.log('direction', dir.toFixed(2), 'chutes', pl.falls, log.join(' | '));
}
