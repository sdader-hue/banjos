import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
import { populateSaloon, npcThink } from '../shared/sim/bot.js';
await R.init();
for (const mode of ['sol libre', 'posé sur scène', 'scène sans musique']) {
  const sim = new Sim(R); let h;
  if (mode === 'sol libre') { h = sim.addHuman({ position: { x: 0, y: 0, z: -2 } }); h.drunkExtra = -0.35; }
  else if (mode === 'posé sur scène') { h = sim.addHuman({ position: { x: 0.5, y: 0.4, z: -6.0 } }); h.drunkExtra = -0.35; }
  else { populateSaloon(sim, R, Math.random, { spectators: 0, seated: 0, fighters: 0 }); h = sim.humans.find((x) => x.isMusician); h.standUp(); }
  for (let i = 0; i < 400; i++) { if (mode === 'scène avec musique') { sim.musicT = 150 + i / 60; npcThink(h, sim, 1 / 60, Math.random); } sim.tick(); }
  const tilt = (pn) => (Math.acos(M.qrot(h.parts[pn].rb.rotation(), { x: 0, y: 1, z: 0 }).y) * 57.3).toFixed(0);
  console.log(mode, 'bassin', tilt('trunk'), 'buste', tilt('chest'), 'tête', tilt('head'), 'état', h.state, 'role', h.role);
}
{ const sim = new Sim(R); populateSaloon(sim, R, Math.random, { spectators: 0, seated: 0, fighters: 0 }); const h = sim.humans.find((x) => x.isMusician); h.standUp();
  for (let i = 0; i < 400; i++) sim.tick();
  for (const part of h.list) for (const c of part.colliders) sim.world.contactPairsWith(c, (o) => { const own = sim.colOwner.get(o.handle); const pr = sim.props.find((p) => p.colliders?.includes(o)); sim.world.contactPair(c, o, (m) => { if (m.numContacts()) console.log('contact', part.name, '↔', own ? 'humain ' + own.index + ' ' + own.list.find((pt) => pt.colliders.includes(o))?.name : pr ? pr.kind : 'statique'); }); });
  console.log('spine target lean?', h.J.chest ? 'ok' : '-', 'state', h.state, 'stateTime', h.stateTime.toFixed(1), 'getupFail', h.getupFail, 'seat', !!h.seat); }
