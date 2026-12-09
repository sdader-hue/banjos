// Diagnostic : d'où viennent les gros scores (~1 400) ? On fait jouer des bagarres d'IA et on relève chaque impact
// au-dessus d'un seuil avec sa composition (type de coup, puissance, vitesse du poing, élan, ivresse, objet lancé…).
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { npcThink } from '../shared/sim/bot.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const T = +(process.argv[2] || 90), runs = +(process.argv[3] || 3), all = [];
for (let k = 0; k < runs; k++) {
  const sim = new Sim(R), players = Array.from({ length: 6 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, 'IA' + i) }));
  const round = createRound(sim, R, { mode: 'dm', players });
  while (!round.over && round.t < T) { for (const h of sim.humans) { if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, 1 / 60, Math.random); else npcThink(h, sim, 1 / 60, Math.random, null); }
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60);
    for (const e of sim.events) if (!e._d && (e.type === 'slap' || e.type === 'push') && e.J) { e._d = 1; const h = sim.humans[e.from]; all.push({ J: e.J, type: e.kick || e.projectile || e.type, power: e.power, dk: h?.dk?.() ?? 0, drunkPow: h?.drunkPower?.() ?? 1, diag: e.diag }); }
    sim.events.length = 0; }
}
all.sort((a, b) => b.J - a.J);
const by = {}; for (const e of all) { const k = e.type; by[k] ||= { n: 0, max: 0, over800: 0 }; by[k].n++; by[k].max = Math.max(by[k].max, e.J); if (e.J > 800) by[k].over800++; }
console.log('impacts :', all.length, '· par type :', JSON.stringify(by, (k, v) => typeof v === 'number' ? Math.round(v) : v));
for (const e of all.slice(0, 12)) console.log(Math.round(e.J), e.type, 'puissance', e.power?.toFixed(2), 'ivresse', e.dk.toFixed(2), '×force', e.drunkPow.toFixed(2), e.diag ? JSON.stringify(e.diag) : '');
