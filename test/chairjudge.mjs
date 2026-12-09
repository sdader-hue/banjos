import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { npcThink } from '../shared/sim/bot.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (let run = 0; run < 3; run++) {
const sim = new Sim(R), players = Array.from({ length: 6 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'chairs', players }); const TICK = 1 / 60; let prev = ''; var ev = {};
while (!round.over && round.t < 120) {
  for (const h of sim.humans) { if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, TICK, Math.random); else npcThink(h, sim, TICK, Math.random, null); }
  const ph = round.phase, pt = round.phaseT;
  if (false) console.log('   à 6 s :', round.players.filter((r) => round.alive.has(r.pid) && !r.h.seat).map((r) => { const h = r.h, me = h.parts.trunk.rb.translation(), c = h.bot.chair; const cp = c && c.rb.translation(); return `${r.name} ${h.state} chaise=${c ? (c.removed ? 'retirée' : c.occupant ? 'prise' : 'libre') : 'aucune'} d=${c ? Math.hypot(cp.x - me.x, cp.z - me.z).toFixed(2) : '-'} inp=(${h.input.x.toFixed(2)},${h.input.z.toFixed(2)}) v=${Math.hypot(h.parts.trunk.rb.linvel().x, h.parts.trunk.rb.linvel().z).toFixed(2)} sit=${!!h.input.sit}`; }).join(' | '));
  sim.tick(TICK); tickRound(round, sim, TICK); for (const e of sim.events) { ev[e.type] = (ev[e.type] || 0) + 1; } sim.events.length = 0;
  if (ph === 'stop' && round.phase === 'judge') {
    const ch = round.chairs.filter((c) => !c.removed);
    const E = ev; ev = {}; console.log(`[poussées ${E.claim || 0}, délogés ${E.seatLost || 0}, validées ${E.seatOk || 0}] fin de course à ${pt.toFixed(1)} s · chaises ${ch.length} (occupées ${ch.filter((c) => c.occupant).length}, renversées ${ch.filter((c) => { const q = c.rb.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z) < 0.8; }).length}) · éliminés ${round.lastOut.join(', ')} · ` + round.players.filter((r) => r.h.seat || r.validT != null).map((r) => `${r.name}:${r.h.seat ? 'assis' : '-'}/${r.validT != null ? 'ok' : 'non'}`).join(' '));
  }
}
}
