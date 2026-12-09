// Stabilité de la marche : escaliers, petits objets au sol, foule serrée. Compte les chutes (passages « au sol »).
import R from '@dimforge/rapier3d-compat';
import { Sim, STAIRS, FLOOR } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const k of (process.env.P || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; }
const ONLY = process.env.ONLY || 'ABC'; const causes = {};
globalThis.DBG_FALL = (h, d) => { const c = h.fallCause + (h.sim?.time - (h.lastHitT ?? -9) < 1 ? '+coup' : ''); causes[c] = (causes[c] || 0) + 1; if (process.env.D) { const t = h.parts.trunk.rb.translation(); console.log(h.fallCause, JSON.stringify({ p: [+t.x.toFixed(2), +t.y.toFixed(2), +t.z.toFixed(2)], hCom: +d.hCom.toFixed(2), g: +d.groundY.toFixed(2), f: +d.floorY.toFixed(2), tilt: +d.tilt.toFixed(0), n: d.nContact, low: +(h.lowT||0).toFixed(2), legs: d.legs, sp: !!h.input.sprint, vy: +h.parts.trunk.rb.linvel().y.toFixed(2) })); } };
const goto = (h, p, sprint) => { const t = h.parts.trunk.rb.translation(), dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz); h.input.x = d > 0.2 ? dx / d : 0; h.input.z = d > 0.2 ? dz / d : 0; h.input.sprint = sprint; return d; };
const fallsOf = (hs) => hs.reduce((s, h) => s + (h.falls || 0), 0);
const out = {};
// A. escalier gauche : monter / descendre, en marchant et en courant
if (ONLY.includes('A')) { let falls = 0, trips = 0, stuck = 0;
  for (const sprint of [false, true]) for (let s = 0; s < 3; s++) {
    const sim = new Sim(R), S = STAIRS[0]; const h = sim.addHuman({ position: { x: S.cx + 0.4, y: 0, z: S.z0 - 1.6 }, heading: 0, seed: 10 + s }); h.drunkExtra = 0;
    for (let i = 0; i < 40; i++) sim.tick();
    const path = [{ x: S.cx, z: S.z0 - 0.8 }, { x: S.cx, z: S.z1 + 0.6 }, { x: S.cx + 1.6, z: S.z1 + 0.9 }, { x: S.cx, z: S.z1 + 0.6 }, { x: S.cx, z: S.z0 - 0.8 }, { x: S.cx + 1.2, z: S.z0 - 1.8 }];
    for (let lap = 0; lap < 2; lap++) { let k = 0, t = 0;
      while (k < path.length && t < 60 * 30) { if (h.state === 'au sol') { h.input.getup = true; } else h.input.getup = false; if (goto(h, path[k], sprint) < 0.45) k++; sim.tick(); t++; }
      if (k < path.length) stuck++; trips++; }
    falls += h.falls; }
  out.escalier = { chutes: falls, allersRetours: trips, bloques: stuck }; }
// B. petits objets au sol (verres, bouteilles, crachoirs) : traverser au pas et en courant
if (ONLY.includes('B')) { let falls = 0, runs = 0;
  for (const sprint of [false, true]) for (let s = 0; s < 4; s++) {
    const sim = new Sim(R, { arena: 'town' }); let sd = 7 + s; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 18; i++) { const x = 20 + rnd() * 1.4 - 0.7, z = 2 + rnd() * 9, k = i % 3;
      if (k === 0) sim.addBody({ kind: 'verre', pos: { x, y: 0.06, z }, mass: 0.25, cols: [{ shape: 'cyl', size: [0.06, 0.04], color: 0xc8e0e8 }] });
      else if (k === 1) { const b = sim.addBody({ kind: 'bouteille', pos: { x, y: 0.05, z }, mass: 0.6, cols: [{ shape: 'cyl', size: [0.11, 0.04], color: 0x6b4a1e }] }); b.rb.setRotation({ x: 0.7071, y: 0, z: 0, w: 0.7071 }, true); }
      else sim.addBody({ kind: 'crachoir', pos: { x, y: 0.1, z }, mass: 2.5, cols: [{ shape: 'cyl', size: [0.1, 0.13], color: 0xb08a3a }] }); }
    const h = sim.addHuman({ position: { x: 20, y: 0, z: 0 }, heading: 0, seed: 30 + s }); h.drunkExtra = 0;
    for (let i = 0; i < 30; i++) sim.tick();
    for (let lap = 0; lap < 3; lap++) { const tg = { x: 20, z: lap % 2 ? 0 : 13 }; let t = 0; while (goto(h, tg, sprint) > 0.5 && t < 60 * 20) { h.input.getup = h.state === 'au sol'; sim.tick(); t++; } runs++; }
    falls += h.falls; }
  out.petitsObjets = { chutes: falls, traversees: runs }; }
// C. foule : 8 personnages serrés qui se croisent pendant 40 s
if (ONLY.includes('C')) { let falls = 0; const NS = +(process.env.S || 2);
  for (let s = 0; s < NS; s++) {
    const sim = new Sim(R, { arena: 'town' }); let sd = 3 + s; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    const hs = Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2; const h = sim.addHuman({ position: { x: 20 + Math.cos(a) * 1.6, y: 0, z: 6 + Math.sin(a) * 1.6 }, heading: a + Math.PI, seed: 50 + i + 10 * s }); h.drunkExtra = 0; h.noFight = true; h._f0 = 0; return h; });
    const tg = hs.map(() => ({ x: 20, z: 6 }));
    for (let i = 0; i < 60 * 40; i++) { hs.forEach((h, k) => { if (i % 120 === k * 10) tg[k] = { x: 20 + (rnd() - 0.5) * 3, z: 6 + (rnd() - 0.5) * 3 }; h.input.getup = h.state === 'au sol'; goto(h, tg[k], k % 3 === 0); }); sim.tick(); hs.forEach((h) => { if (h.falls !== h._f0) { if (!['low', 'tilt'].includes(h.fallCause)) causes[h.fallCause] = (causes[h.fallCause] || 0) + 1; h._f0 = h.falls; } }); }
    falls += fallsOf(hs); }
  out.foule = { chutes: falls, minutesPerso: NS * 8 * 40 / 60 }; }
console.log(JSON.stringify(out), JSON.stringify(causes));
