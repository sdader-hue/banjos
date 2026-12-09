// Parcours : détail d'une prise au fil (positions, vitesses) pour régler le balancement
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let s = +(process.argv[2] || 1); const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'a', bot: true, outfit: randomOutfit(rng, 'A') }], rng });
const t0 = +(process.argv[3] || 28), t1 = +(process.argv[4] || 34);
while (!round.over && round.t < t1) { for (const h of sim.humans) modeBotThink(h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60);
  const A = round.pk.A; if (A && round.t > t0 && Math.round(round.t * 60) % 3 === 0) { const h = A.rec.h, t = h.parts.trunk.rb.translation(), v = h.parts.trunk.rb.linvel(); let ms=0,mx=0,mvx=0,mvy=0; for (const p of h.list){const m=p.rb.mass(),pv=p.rb.linvel(); ms+=m; mx+=p.rb.translation().x*m; mvx+=pv.x*m; mvy+=pv.y*m;} console.log("com", (mx/ms).toFixed(2), (mvx/ms).toFixed(1), (mvy/ms).toFixed(1)); console.log(round.t.toFixed(2), A.phase, h.state, h.hang ? 'H' + h.hang.grips.length : '-', 'in', !!h.input.hang, 'p', t.x.toFixed(2), t.y.toFixed(2), t.z.toFixed(2), 'v', v.x.toFixed(1), v.y.toFixed(1), v.z.toFixed(1), A.hint ? 'd' + A.hint.d.toFixed(2) + (A.hint.can ? '+' : '') : ''); } }
