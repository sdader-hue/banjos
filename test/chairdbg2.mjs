import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { npcThink } from '../shared/sim/bot.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const sim0 = null;
const sim = new Sim(R), players = Array.from({ length: 6 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'chairs', players });
const rp = sim.removeProp.bind(sim); sim.removeProp = (o) => { if (o.musical) console.log('RETRAIT chaise', round.phase, round.t.toFixed(1), new Error().stack.split('\n')[2]); rp(o); }; const TICK = 1 / 60;
let last = '';
while (!round.over && round.t < 75) {
  for (const h of sim.humans) { if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, TICK, Math.random); else npcThink(h, sim, TICK, Math.random, null); }
  sim.tick(TICK); tickRound(round, sim, TICK); sim.events.length = 0;
  if (round.phase === 'stop' && Math.round(round.phaseT * 60) % 30 === 0) {
    const out = round.players.filter((r) => round.alive.has(r.pid)).map((r) => { const h = r.h, S = h.seat; if (!S) return `${r.name}:debout(${h.state}) d=${(() => { let bd = 9; for (const c of round.chairs) if (!c.removed) { const p = c.rb.translation(); bd = Math.min(bd, Math.hypot(p.x - h.parts.trunk.rb.translation().x, p.z - h.parts.trunk.rb.translation().z)); } return bd.toFixed(2); })()} occ=${round.chairs.filter((c) => c.occupant).length}`;
      const t = h.parts.trunk.rb.translation(), q = S.chair.rb.rotation(), sp = M.vadd(S.chair.rb.translation(), M.qrot(q, S.chair.seatTop)), up = M.qrot(h.parts.trunk.rb.rotation(), { x: 0, y: 1, z: 0 });
      const th = h.legs.map((l) => (h.jointWorld(l.knee).y - h.jointWorld(l.hip).y).toFixed(2));
      return `${r.name}:assis flat=${Math.hypot(t.x - sp.x, t.z - sp.z).toFixed(2)} dy=${(t.y - sp.y - 0.1).toFixed(2)} anc=${M.vlen(S.anchor).toFixed(2)} up=${up.y.toFixed(2)} th=${th} v=${M.vlen(h.parts.trunk.rb.linvel()).toFixed(2)} ok=${(h.sitOk || 0).toFixed(2)}`; });
    console.log(round.phaseT.toFixed(1), out.join(' | ')); if (round.phaseT < 0.01) console.log('   chaises', round.chairs.filter((c) => !c.removed).map((c) => { const q = c.rb.rotation(), p = c.rb.translation(); return `up=${(1 - 2 * (q.x * q.x + q.z * q.z)).toFixed(2)} r=${Math.hypot(p.x, p.z + 0.6).toFixed(2)}`; }).join(', '));
  }
}
