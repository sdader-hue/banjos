// Les musiciens reviennent toujours à leur poste : bousculés, frappés, mis K.O., ou provoqués en duel
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink, populateSaloon } from '../shared/sim/bot.js';
await R.init();
let seed = 3; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (const scen of ['projeté', 'K.O.', 'frappé (riposte)']) {
  const sim = new Sim(R); const npcs = populateSaloon(sim, R, rng, { spectators: 0, seated: 0, fighters: 0 }); const ms = npcs.filter((h) => h.isMusician), m = ms[0];
  const brute = sim.addHuman({ position: { x: 0, y: 0, z: -3.5 } }); brute.role = 'player';
  for (let i = 0; i < 120; i++) { sim.musicT = 10 + i / 60; for (const h of npcs) npcThink(h, sim, 1 / 60, rng); sim.tick(); }
  m.receiveHit('chest', { x: 0, y: 60, z: 420 }, m.parts.chest.rb.translation(), scen === 'K.O.' ? 999 : 8, 1);
  if (scen !== 'projeté') { m.lastHitBy = brute; m.lastHitT = sim.time; }
  let back = null, played = 0, maxD = 0;
  for (let i = 0; i < 60 * 40; i++) { sim.musicT = 10 + i / 60; for (const h of npcs) npcThink(h, sim, 1 / 60, rng); sim.tick();
    const t = m.parts.trunk.rb.translation(), d = Math.hypot(t.x - m.bench.home.x, t.z - m.bench.home.z); maxD = Math.max(maxD, d);
    if (m.role === 'musician' && m.banjo && d < 0.8 && back === null && i > 30) back = i / 60; if (m.banjo) played++; if (process.env.V && i % 120 === 0) console.log('  ', (i / 60).toFixed(0), m.state, m.role, d.toFixed(2), JSON.stringify(m.input.x?.toFixed?.(2)), m.ko, m.bot?.standPlay, t.y.toFixed(2)); }
  console.log(`${scen} : écarté jusqu'à ${maxD.toFixed(1)} m · de retour à son poste en ${back === null ? 'jamais' : back.toFixed(1) + ' s'} · assis à la fin : ${!!m.seat} · rôle ${m.role} · K.O. ${m.ko}`);
}
