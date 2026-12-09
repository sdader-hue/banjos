// Joute : IA0 joue comme un humain pressé (style passé en argument) contre une IA normale. Combien de coups portent ?
//  tot : appuie et relâche 1.5 s avant le croisement ; garde : appuie tôt et garde appuyé tout du long ; tard : relâche 0.05 s après le croisement
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const style = process.argv[2] || 'tot';
let tot = { swings: 0, hits: 0, ej: 0, hf: 0, crash: 0 };
for (const seed0 of [3, 5, 7, 11]) {
  let s = seed0; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = Array.from({ length: 2 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
  const sim = new Sim(R, { arena: ARENA_OF.joute }); const round = createRound(sim, R, { mode: 'joute', players, rng, difficulty: 'normal' });
  const me = round.players[0];
  while (!round.over && round.t < 200) {
    modeBotThink(round.players[1].h, sim, round, 1 / 60, rng);
    modeBotThink(me.h, sim, round, 1 / 60, rng);   // (conduite de l'IA) ; on remplace sa pioche
    const ttc = me.ttc, ch = round.joute.phase === 'charge';
    me.h.input.aimPitch = 0.2;
    me.h.input.pick = ch && (style === 'tot' ? ttc < 3 && ttc > 1.5 : style === 'garde' ? ttc < 3 && ttc > -0.3 : ttc < 2 && ttc > -0.05 && ttc !== 99);
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (e.type === 'pickSwing' && e.who === me.h.index) { tot.swings++; (tot.ttc ||= []).push(+e.ttc.toFixed(2)); } if (e.type === 'jouteHit' && e.from === me.h.index) { tot.hits++; } if (e.type === 'pickEnd' && e.who === me.h.index) (tot.end ||= []).push((e.minD ?? 9).toFixed(2) + (e.hit ? '!' : '') + '/a' + e.ang.toFixed(0) + '/l' + e.lat.toFixed(1)); if (e.type === 'eject') tot.ej++; if (e.type === 'horseFall') tot.hf++; if (e.type === 'horseCrash') tot.crash++; }
    sim.events.length = 0;
  }
}
console.log(style, JSON.stringify(tot));
