// Score des coups = dégâts : une manche de Dernier debout entre IA ; score affiché, ancien score (élan) et dégâts
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let s = +(process.argv[2] || 9); const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const sim = new Sim(R), players = Array.from({ length: 6 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'dm', players, rng, turn: 0 }); const ev = [];
while (!round.over && round.t < 90) { for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng); for (const e of sim.events) if (e.type === 'slap' && !e.projectile && e.score != null) ev.push(e); sim.events.length = 0; }
const corr = (a, b) => { const n = a.length, ma = a.reduce((x, y) => x + y) / n, mb = b.reduce((x, y) => x + y) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb); };
const d = ev.map((e) => e.dmg), sc = ev.map((e) => e.score), J = ev.map((e) => e.J);
console.log(ev.length, 'coups (poing, pied) · corrélation dégâts / score', corr(d, sc).toFixed(3), '· dégâts / ancien score (élan)', corr(d, J).toFixed(3));
const big = [...ev].sort((a, b) => b.J - a.J).slice(0, 4).map((e) => `élan ${Math.round(e.J)} -> ${e.dmg} PV${e.head ? ' (tête)' : ''}, score ${e.score}`); console.log('plus gros élans :', big.join(' | '));
const hd = [...ev].sort((a, b) => b.dmg - a.dmg).slice(0, 4).map((e) => `${e.dmg} PV${e.head ? ' (tête)' : ''} : élan ${Math.round(e.J)}, score ${e.score}`); console.log('plus gros dégâts :', hd.join(' | '));
console.log('score max', Math.max(...sc), 'moyen', Math.round(sc.reduce((a, b) => a + b) / sc.length), '· rouges (≥300)', sc.filter((x) => x >= 300).length, '· oranges', sc.filter((x) => x >= 120 && x < 300).length);
