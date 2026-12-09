import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
export const DEF = JSON.parse(JSON.stringify(CFG));
const yawOf = (h) => { const q = h.parts.trunk.rb.rotation(); const f = { x: 2 * (q.x * q.z + q.w * q.y), z: 1 - 2 * (q.x * q.x + q.y * q.y) }; return Math.atan2(f.x, f.z); };
const hipTwist = (h) => Math.max(...h.legs.map((l) => { const a = l.hip.parent.rb.rotation(), b = l.thigh.rb.rotation();
  const q = { w: a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z, y: a.w * b.y - a.y * b.w - a.z * b.x + a.x * b.z }; return Math.abs(2 * Math.atan2(q.y, q.w)); }));
export function metrics(params = {}, seeds = 3) {
  Object.assign(CFG, DEF, params);
  const m = { idleFalls: 0, idleSteps: 0, idleYaw: 0, twist: 0, walkFalls: 0, dev: 0, speed: 0, t80: 0, stopDist: 0, stopFalls: 0, heading: 0 };
  for (let s = 0; s < seeds; s++) {
    // Repos 25 s
    { const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, seed: 100 + s }); let prev = [null, null], y0 = null, ymax = 0;
      for (let i = 0; i < 60 * 25; i++) { sim.tick(); h.legs.forEach((l, k) => { if (l.swing && !prev[k]) m.idleSteps++; prev[k] = l.swing; });
        if (i === 60) y0 = yawOf(h); if (i > 60 && !h.falls) { let d = yawOf(h) - y0; d = Math.atan2(Math.sin(d), Math.cos(d)); ymax = Math.max(ymax, Math.abs(d)); m.twist = Math.max(m.twist, hipTwist(h)); } }
      m.idleFalls += h.falls; m.idleYaw += ymax / seeds; }
    // Marche droit 8 s puis lâcher 4 s
    { const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -6 }, seed: 200 + s }); for (let i = 0; i < 30; i++) sim.tick();
      let lat = 0, n = 0, t80 = 8, sp = 0, spn = 0;
      for (let i = 0; i < 60 * 8; i++) { h.input.z = 1; sim.tick(); const p = h.parts.trunk.rb.translation(); lat += p.x * p.x; n++;
        if (t80 === 8 && h.debug.speed > 0.8 * CFG.walkSpeed) t80 = i / 60; if (i > 180) { sp += h.debug.speed; spn++; } m.twist = Math.max(m.twist, hipTwist(h)); }
      m.walkFalls += h.falls; m.dev += Math.sqrt(lat / n) / seeds; m.speed += sp / spn / seeds; m.t80 += t80 / seeds;
      m.heading += Math.abs(yawOf(h)) / seeds;
      const f0 = h.falls, p0 = h.parts.trunk.rb.translation();
      for (let i = 0; i < 60 * 4; i++) { h.input.z = 0; sim.tick(); }
      const p1 = h.parts.trunk.rb.translation(); m.stopDist += Math.hypot(p1.x - p0.x, p1.z - p0.z) / seeds; m.stopFalls += h.falls - f0; }
  }
  return m;
}
export const fmt = (m) => `repos: chutes ${m.idleFalls} pas ${m.idleSteps} rotation tronc ${(m.idleYaw * 57.3).toFixed(0)}° | marche: chutes ${m.walkFalls} déviation ${m.dev.toFixed(2)}m vitesse ${m.speed.toFixed(2)} t80% ${m.t80.toFixed(1)}s cap ${(m.heading * 57.3).toFixed(0)}° | arrêt: ${m.stopDist.toFixed(2)}m chutes ${m.stopFalls} | torsion hanche max ${(m.twist * 57.3).toFixed(0)}°`;
if ((process.argv[1] || '').endsWith('metrics.mjs')) {
  const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
  for (const d of [0.5, 0.8]) console.log('ivresse', d, fmt(metrics({ ...p, drunk: d })));
}
