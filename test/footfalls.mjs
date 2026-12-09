// Chutes « sans explication » à pied : le joueur se déplace comme au téléphone (joystick qui change toutes les 0,4–2 s,
// sprint par moments, demi-tours, arrêts) dans une vraie manche (Dernier debout, saloon meublé, IA). On classe chaque chute :
// « après un coup » (coup / projectile reçu dans les 1,5 s) ou « sans coup » (avec sa cause). Le but : 0 chute sans coup.
// Usage : node test/footfalls.mjs [secondes=60] [graines=1,2,3]   (env P=cle=valeur pour essayer des réglages, IA=0 : sans adversaires)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
if (process.env.D) globalThis.DBG_FALL = (h, d) => { if (h.role !== 'player') return; const v = h.parts.trunk.rb.linvel();
  console.log('  chute', h.fallCause, 'h', (d.hCom / h.comRest).toFixed(2), 'tilt', d.tilt.toFixed(0), 'contacts', d.nContact, 'lowT', (h.lowT || 0).toFixed(2), 'v', Math.hypot(v.x, v.z).toFixed(1), 'vy', v.y.toFixed(1), 'énergie', (h.energy ?? 0).toFixed(0), 'ctrlLoss', (h.ctrlLoss || 0).toFixed(2), 'floor', d.floorY?.toFixed?.(2), 'ground', d.groundY.toFixed(2), JSON.stringify(d.legs)); };
for (const k of (process.env.P || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; }
const T = +(process.argv[2] || 60), seeds = (process.argv[3] || '1,2,3').split(',').map(Number), NB = process.env.IA == null ? 3 : +process.env.IA;
const tot = { coup: 0, sans: 0, causes: {}, ou: [] };
for (const seed of seeds) {
  let s = seed * 7919 + 13; const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const players = [{ id: 'moi', bot: false, outfit: randomOutfit(rng, 'Moi') }, ...Array.from({ length: NB }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }))];
  const sim = new Sim(R); const round = createRound(sim, R, { mode: 'dm', players, rng, lite: true });
  const me = round.players[0], h = me.h; h.aimAssist = false; h.manualGetup = true; h.role = 'player';
  let next = 0, dir = { x: 0, z: 0 }, sprint = false, wasDown = false;
  for (let i = 0; i < 60 * T && !round.over; i++) {
    for (const r of round.players) if (r !== me) modeBotThink(r.h, sim, round, 1 / 60, rng);
    for (const c of round.crowd || []) { /* foule immobile si présente */ }
    if (i >= next) { next = i + Math.round(60 * (0.4 + rng() * 1.6)); const t = h.parts.trunk.rb.translation(), far = Math.hypot(t.x, t.z) > 5;
      const a = far ? Math.atan2(-t.x, -t.z) + (rng() - 0.5) * 1.2 : rng() * Math.PI * 2, m = rng() < 0.15 ? 0 : 1; dir = { x: Math.sin(a) * m, z: Math.cos(a) * m }; sprint = rng() < 0.35; }
    Object.assign(h.input, { x: dir.x, z: dir.z, sprint, getup: h.state === 'au sol' && h.stateTime > 1.2 });
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng); sim.events.length = 0;
    const down = h.state === 'au sol';
    if (down && !wasDown) { const hit = h.lastImpact && h.t - h.lastImpact.t < 1.5 && h.lastImpact.J > 20;
      if (hit) tot.coup++; else { tot.sans++; tot.causes[h.fallCause] = (tot.causes[h.fallCause] || 0) + 1; const t = h.parts.trunk.rb.translation(); tot.ou.push(`${h.fallCause}@${round.t.toFixed(0)}s(${t.x.toFixed(1)},${t.y.toFixed(1)},${t.z.toFixed(1)}${sprint ? ' sprint' : ''})`); } }
    wasDown = down;
  }
}
console.log(process.env.P || 'actuel', `· ${seeds.length}×${T} s · chutes après un coup : ${tot.coup} · SANS coup : ${tot.sans}`, JSON.stringify(tot.causes)); if (process.env.V) console.log(tot.ou.join(' '));
