// Parcours : amplitude des planches en balancier et de la passerelle à bascule pendant le passage d'une IA
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let s = 3; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'a', bot: true, outfit: randomOutfit(rng, 'A') }], rng });
const mx = [0, 0], after = [0, 0]; let see = [9, -9], seq = '';
while (!round.over && round.t < 45) { for (const h of sim.humans) modeBotThink(h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60);
  const x = round.pk.A?.rec.h.parts.trunk.rb.translation().x ?? 0;
  sim.rollers.forEach((r, i) => { mx[i] = Math.max(mx[i], Math.abs(r.ang || 0)); if (x > r.x1 + 1.5) after[i] = Math.max(after[i], Math.abs(r.ang || 0)); });
  const q = sim.seesaw.o.rb.rotation(), a = 2 * Math.atan2(q.z, q.w); see = [Math.min(see[0], a), Math.max(see[1], a)];
  if (Math.round(round.t * 60) % 30 === 0 && x > 34 && x < 41) seq += `${x.toFixed(1)}:${a.toFixed(2)} `; }
console.log('planches : roulis max', mx.map((v) => (v * 57.3).toFixed(1) + '°').join(' / '), '· encore en mouvement après passage', after.map((v) => (v * 57.3).toFixed(1) + '°').join(' / '));
console.log('bascule : de', (see[0] * 57.3).toFixed(1), 'à', (see[1] * 57.3).toFixed(1), '°  ', seq);
