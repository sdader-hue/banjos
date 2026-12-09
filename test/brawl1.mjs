import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
const sim = new Sim(R); let rs = 1000; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.5, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: i + 1 }));
const h = H[0]; let last = '';
for (let i = 0; i < 60 * 30; i++) {
  H.forEach((x, k) => botThink(x, H[(k + 1) % 3], 1 / 60, rng));
  sim.tick(); sim.events.length = 0;
  const tag = h.state + (h.bot?.mode ? ':' + h.bot.mode : '');
  if (tag !== last) { const others = H.filter((o) => o !== h).map((o) => { const a = o.parts.trunk.rb.translation(), b = h.parts.trunk.rb.translation(); return Math.hypot(a.x - b.x, a.z - b.z).toFixed(2); });
    console.log((i / 60).toFixed(2), tag.padEnd(22), 'h', h.debug.h?.toFixed(2), 'tilt', h.debug.tilt?.toFixed(0), 'v', h.debug.speed?.toFixed(2), 'cause', h.fallCause, 'dist autres', others.join(','), 'arms', h.arms.map((a) => a.phase).join('/')); last = tag; }
}
