// Poussée à deux mains, chaise à deux mains + lancer visé, petits objets avec visée auto.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const N = +(process.env.N || 5);
const tr = (h) => h.parts.trunk.rb.translation();
const run = (sim, n, f) => { for (let i = 0; i < n; i++) { f && f(i); sim.tick(); } };
const out = {};
const add = (k, v) => { (out[k] = out[k] || []).push(v); };
// on enlève le décor du milieu de la salle pour des mesures propres
function clearSim(seed) {
  const sim = new Sim(R);
  for (const o of sim.props) if (Math.abs(o.home.x) < 3.5 && Math.abs(o.home.z) < 3.5) { o.rb.setTranslation({ x: 20 + Math.random(), y: -5, z: 20 }, true); o.rb.setEnabled(false); o.broken = true; }
  return sim;
}
function propNear(sim, kind) { return sim.props.find((o) => o.kind === kind && !o.broken); }

for (let s = 0; s < N; s++) {
  // 1) poussée sur place (charge 0.5 s)
  { const sim = clearSim(); const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 3 + s }), b = sim.addHuman({ position: { x: 0, y: 0, z: 0.85 }, heading: Math.PI, seed: 9 + s });
    run(sim, 60); const b0 = tr(b);
    run(sim, 150, (i) => { a.input.push = i < 30; });
    const b1 = tr(b); add('poussée sur place : recul cible (m)', Math.hypot(b1.x - b0.x, b1.z - b0.z)); add('poussée sur place : cible tombe', b.falls); add('poussée sur place : pousseur tombe', a.falls); }
  // 2) poussée en sprint
  { const sim = clearSim(); const a = sim.addHuman({ position: { x: 0, y: 0, z: -3 }, heading: 0, seed: 3 + s }), b = sim.addHuman({ position: { x: 0, y: 0, z: 0.5 }, heading: Math.PI, seed: 9 + s });
    run(sim, 60); const b0 = tr(b); let pushed = false;
    run(sim, 240, (i) => { const d = tr(b).z - tr(a).z; a.input.z = d > 0.3 ? 1 : 0; a.input.sprint = true; a.input.push = !pushed && d < 1.5 && d > 0.3 ? (a.shove?.phase !== 'strike' && (a.shove?.t || 0) < 0.15) : false; if (a.shove?.phase === 'strike') pushed = true; });
    const b1 = tr(b); add('poussée en sprint : recul cible (m)', Math.hypot(b1.x - b0.x, b1.z - b0.z)); add('poussée en sprint : cible tombe', b.falls); add('poussée en sprint : pousseur tombe', a.falls); }
  // 3) chaise : attraper, marcher 4 s, lancer visé à 90° à gauche
  { const sim = clearSim(); const ch = sim.props.find((o) => o.kind === 'chaise');
    ch.broken = false; ch.rb.setEnabled(true); ch.rb.setTranslation({ x: 0, y: 0.02, z: 0.75 }, true); ch.rb.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 3 + s });
    run(sim, 40); run(sim, 4, (i) => { a.input.grab = i < 2; });
    add('chaise : attrapée à 2 mains', a.carry ? 1 : 0);
    run(sim, 240, () => { a.input.z = 1; }); a.input.z = 0; run(sim, 30);
    add('chaise : chutes en la portant 4 s', a.falls);
    const yaw = Math.PI / 2; let p0 = null;
    run(sim, 120, (i) => { a.input.slapL = i < 50; a.input.aimYaw = i > 10 && i < 50 ? yaw : null; if (!p0 && !a.carry) p0 = { ...ch.rb.translation() }; });
    let land = null; run(sim, 120, () => { const p = ch.rb.translation(); if (!land && p.y < 0.6 && p0) land = { ...p }; });
    if (p0 && land) { add('chaise : distance du lancer (m)', Math.hypot(land.x - p0.x, land.z - p0.z)); const ang = Math.atan2(land.x - p0.x, land.z - p0.z); add('chaise : erreur de direction (°)', Math.abs(Math.atan2(Math.sin(ang - yaw), Math.cos(ang - yaw))) * 57.3); }
    else add('chaise : distance du lancer (m)', 0);
    add('chaise : lanceur tombe en lançant', a.falls); }
  // 4) verre : attraper, lancer sur une cible à 5 m décalée de 30°
  { const sim = clearSim(); const g = sim.props.find((o) => o.kind === 'verre'); g.broken = false; g.rb.setEnabled(true); g.rb.setTranslation({ x: 0.35, y: 0.05, z: 0.4 }, true);
    const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 3 + s });
    const ang = (s % 2 ? 1 : -1) * 0.5, dist = 3 + s;
    const b = sim.addHuman({ position: { x: Math.sin(ang) * dist, y: 0, z: Math.cos(ang) * dist }, heading: Math.PI, seed: 9 + s });
    run(sim, 40); run(sim, 4, (i) => { a.input.grab = i < 2; });
    add('verre : attrapé', a.arms.some((x) => x.hold) ? 1 : 0);
    const hp0 = b.hp; let hit = 0; const n0 = sim.events.length;
    run(sim, 150, (i) => { const arm = a.arms.find((x) => x.hold) || a.arms[0]; a.input[arm.s > 0 ? 'slapL' : 'slapR'] = i < 30; });
    for (const e of sim.events.slice(n0)) if (e.type === 'slap' && e.projectile) hit = 1;
    add(`verre : touche la cible (3 à ${2 + N} m, ±29°)`, hit); }
}
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(48), (v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), '  [' + v.map((x) => +x.toFixed(2)).join(' ') + ']');
