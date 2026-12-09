// Saloon vivant : 14 persos (joueur passif + 3 combattants + 4 spectateurs + 6 clients attablés), 60 s
import R from '@dimforge/rapier3d-compat';
import { Sim, FLOOR, levelOf } from '../shared/sim/world.js';
import { npcThink, populateSaloon } from '../shared/sim/bot.js';
await R.init();
const T = +(process.env.T || 60);
let seed = 7; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sim = new Sim(R);
const UP = !!process.env.UP;   // UP=1 : le joueur attend au balcon (les combattants doivent prendre l'escalier)
const player = sim.addHuman({ position: UP ? { x: 2.0, y: FLOOR.h, z: 6.2 } : { x: 0.3, y: 0, z: -2.6 }, heading: 0 }); player.role = 'player'; player.contestant = true;
const npcs = populateSaloon(sim, R, rng);
const stat = {}; const inc = (k, n = 1) => (stat[k] = (stat[k] || 0) + n);
const pos0 = new Map(npcs.map((h) => [h, { ...h.parts.trunk.rb.translation() }]));
const moved = new Map(npcs.map((h) => [h, 0])); const roleT = {};
const t0 = performance.now();
for (let i = 0; i < 60 * T; i++) {
  for (const h of npcs) npcThink(h, sim, 1 / 60, rng, player);
  sim.tick();
  for (const e of sim.events.splice(0)) { if (e.type === 'slap' || e.type === 'push') { const a = sim.humans[e.from], b = sim.humans[e.to]; inc(`coups ${a.role}→${b.role}`); } if (e.type === 'shout') inc('cris ' + e.kind); if (e.type === 'shoveObj') inc('objets poussés'); if (e.type === 'railBreak') inc('rambardes cassées'); if (e.type === 'furnBreak') inc('casse ' + e.kind); if (e.type === 'serve') inc('verres servis'); if (e.type === 'drink') inc('verres bus · ' + (sim.humans[e.who].role)); }
  for (const h of sim.humans) { const y = h.parts.trunk.rb.translation().y; if (h._prevY > FLOOR.h + 0.3 && y < 1.4 && !h._fell) { h._fell = true; inc('chutes du balcon'); } if (y > FLOOR.h + 0.5) h._fell = false; h._prevY = y; if (i % 60 === 0) inc('persos·s à l’étage', levelOf(h.parts.trunk.rb.translation())); if (i % 60 === 0 && h.role === 'fighter') inc('combattant vise ' + (h.bot?.target?.role || '-')); if (i % 60 === 0 && h.role === 'fighter' && levelOf(h.parts.trunk.rb.translation())) inc('combattant·s à l’étage'); if (i % 60 === 0 && h.bot?.purpose === 'drink' && h.bot.mode === 'fetch') inc('combattant·s en route vers un verre'); }
  if (i % 30 === 0) for (const h of npcs) { const p = h.parts.trunk.rb.translation(), q = pos0.get(h); moved.set(h, moved.get(h) + Math.hypot(p.x - q.x, p.z - q.z)); pos0.set(h, { ...p }); roleT[h.role + ':' + (h.input.emote || (h.seat ? 'assis' : '-'))] = (roleT[h.role + ':' + (h.input.emote || (h.seat ? 'assis' : '-'))] || 0) + 1; }
}
const ms = (performance.now() - t0) / (60 * T);
const by = (r) => npcs.filter((h) => h.role === r);
console.log(`${sim.humans.length} persos, ${T} s : ${ms.toFixed(1)} ms par tick`);
console.log('rôles à la fin :', JSON.stringify(Object.fromEntries(['fighter', 'spectator', 'seated', 'musician', 'barman'].map((r) => [r, by(r).length]))), '| encore assis :', npcs.filter((h) => h.seat).length);
console.log('distance parcourue moyenne :', ['fighter', 'spectator', 'seated'].map((r) => `${r} ${(by(r).reduce((a, h) => a + moved.get(h), 0) / Math.max(1, by(r).length)).toFixed(1)} m`).join(' · '));
console.log('chutes :', ['fighter', 'spectator', 'seated'].map((r) => `${r} ${by(r).reduce((a, h) => a + h.falls, 0)}`).join(' · '));
console.log('événements :', JSON.stringify(stat));
console.log('gestes observés (échantillons) :', JSON.stringify(roleT));
console.log('vainqueur :', sim.over ? (sim.winner?.name || sim.winner?.role) : '-', '· en lice :', sim.humans.filter((h) => h.contestant && !h.ko).length);
