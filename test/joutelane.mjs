// Conduite à la joute : le joueur ne touche pas à la direction (ou zigzague) : dérive, oscillations, contact avec la lice
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const style of ['tout droit', 'petites corrections', 'à fond à gauche 1 s']) {
  let s = 4; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = [{ id: 'moi', bot: false, outfit: randomOutfit(rng, 'Moi') }, { id: 'ia', bot: true, outfit: randomOutfit(rng, 'IA') }];
  const sim = new Sim(R, { arena: ARENA_OF.joute }); const round = createRound(sim, R, { mode: 'joute', players, rng });
  const me = round.duel[0]; let minGap = 9, maxLat = 0, t = 0;
  while (round.joute.n < 1 && t < 40) { t += 1 / 60;
    modeBotThink(round.duel[1].h, sim, round, 1 / 60, rng);
    const st = style === 'tout droit' ? 0 : style === 'petites corrections' ? 0.25 * Math.sin(t * 3) : (t % 6 < 1 ? 1 : 0);
    me.h.input.cart = { push: 1, brake: 0, steer: st, lean: 0 };
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    if (round.joute.phase === 'charge' && round.joute.crossT == null) { const p = me.horse.body.rb.translation(); if (Math.abs(p.x) < 26) minGap = Math.min(minGap, Math.abs(p.z)); maxLat = Math.max(maxLat, Math.abs(p.z - me.lane)); }
    sim.events.length = 0;
  }
  console.log(style, ': écart mini à la lice', minGap.toFixed(2), 'm (cheval : 0,35 de demi-largeur) · écart max au couloir', maxLat.toFixed(2), 'm');
}
