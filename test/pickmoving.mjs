// Pioche lancée en vue large sur un cavalier qui galope en travers (10 essais, viseur à ±0.25 rad du cavalier) : taux de réussite
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
import { placeHorse, mount } from '../shared/game/joute.js';
await R.init();
let hits = 0, falls = 0; const N = 10;
for (let k = 0; k < N; k++) {
  let s = 11 + k; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = [{ id: 'moi', bot: false, outfit: randomOutfit(rng, 'Moi') }, { id: 'cav', bot: true, outfit: randomOutfit(rng, 'Cav') }];
  const sim = new Sim(R, { arena: ARENA_OF.lasso }); const round = createRound(sim, R, { mode: 'lasso', players, rng, mi: 1 });
  const me = round.players.find((r) => r.team === 'pied'), cav = round.players.find((r) => r.team === 'cav');
  placeHorse(cav.horse, { x: -28, y: 0, z: 0 }, Math.PI / 2); mount(sim, cav); me.h.respawn({ x: 0, y: 1, z: -6 - rng() * 6 }); const off = (rng() - 0.5) * 0.5, dist = 6 + rng() * 8; let hit = false, fell = false;
  for (let i = 0; i < 60 * 5; i++) { const t = i / 60;
    cav.horse.input.throttle = t < 4 ? 1 : 0; cav.horse.input.steer = 0; cav.h.input.lasso = false;
    const q = cav.h.parts.head.rb.translation(), tp = me.h.parts.trunk.rb.translation();
    me.h.input.aimYaw = Math.atan2(q.x - tp.x, q.z - tp.z) + off; me.h.input.aimPitch = 0.1; me.h.input.x = me.h.input.z = 0;
    me.h.input.pickThrow = me._rel ? false : Math.hypot(q.x - tp.x, q.z - tp.z) < dist && t > 1.2 ? (me._held = (me._held || 0) + 1 / 60) < 0.3 : false; if (me._held >= 0.3) me._rel = true;
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (e.type === 'teamHit' && e.thrown) hit = true; if (e.type === 'riderFall') fell = true; } sim.events.length = 0; }
  hits += hit; falls += fell;
}
console.log(`réussite ${hits}/${N} · chutes provoquées ${falls}/${N}`);
