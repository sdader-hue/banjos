// Dernier debout sans le joueur : la manche va jusqu'au vrai vainqueur. Coût d'un pas de calcul et durée restante.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { npcThink } from '../shared/sim/bot.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
import { CFG } from '../shared/sim/config.js';
const hz = process.argv.find((a) => a.startsWith('hz='));
if (hz) CFG.physicsHz = +hz.slice(3);
const lite = process.argv[2] === 'lite', ff = process.argv.includes('ff');
for (let s = 1; s <= (+process.env.N || 3); s++) {
  const sim = new Sim(R), players = [{ id: 'moi', bot: true, outfit: randomOutfit(Math.random, 'Moi') }, ...Array.from({ length: 5 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, 'B' + i) }))];
  const round = createRound(sim, R, { mode: 'dm', players, lite });
  let ms = 0, n = 0; const TICK = 1 / 60;
  if (ff) sim.ffActive = (h) => { const r = round.byIdx.get(h.index); return !!r && !r.h.ko; };
  while (!round.over && round.t < 200) {
    if (process.argv.includes('rush') && round.t > 20) round.rush = true;
    for (const h of sim.humans) { if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, TICK, Math.random); else npcThink(h, sim, TICK, Math.random, null); }
    const t0 = performance.now(); sim.tick(TICK); tickRound(round, sim, TICK); ms += performance.now() - t0; n++;
  }
  const up = round.players.filter((r) => !r.h.ko);
  console.log(`manche ${s}${lite ? ' (léger)' : ''}${ff ? ' (figurants en sommeil)' : ''}${process.argv.includes('rush') ? ' (emballement après 20 s)' : ''} · gelés ${sim.humans.filter((h) => h.frozen).length}/${sim.humans.length} : finie à ${round.t.toFixed(0)} s · debout ${up.map((r) => r.name).join(', ') || 'personne'} · ${(ms / n).toFixed(2)} ms par pas -> en accéléré ×6 il faut ${(round.t * 60 * ms / n / 1000).toFixed(0)} s de calcul au total`);
}
