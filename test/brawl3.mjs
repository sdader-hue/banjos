import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
const stats = { near: 0, far: 0, hit: 0 }; const ctx = {};
for (let s = 0; s < 3; s++) {
  const sim = new Sim(R); let rs = 1000 + s; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.5, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: s * 10 + i + 1 }));
  const lastHit = H.map(() => -9);
  for (let i = 0; i < 60 * 60; i++) {
    H.forEach((x, k) => botThink(x, H[(k + 1) % 3], 1 / 60, rng, sim));
    H.forEach((h) => { h.prevStand = h.state === 'debout' ? h.stateTime : 0; });
    const f0 = H.map((h) => h.falls); sim.tick();
    for (const e of sim.events.splice(0)) lastHit[e.to] = i / 60;
    H.forEach((h, k) => { if (h.falls > f0[k]) {
      const me = h.parts.trunk.rb.translation(); const dmin = Math.min(...H.filter((o) => o !== h).map((o) => { const a = o.parts.trunk.rb.translation(); return Math.hypot(a.x - me.x, a.z - me.z); }));
      const lastAct = h.arms.some((a) => a.phase === 'strike' || a.phase === 'recover') ? 'pendant sa baffe' : h.bot.mode;
      const key = `${h.fallCause}|${i / 60 - lastHit[k] < 1.5 ? 'touché' : dmin < 0.8 ? 'contact' : 'seul'}|${lastAct}|${h.prevStand < 2 ? '<2s' : '>2s'}`; ctx[key] = (ctx[key] || 0) + 1; } });
  }
}
console.log(ctx);
