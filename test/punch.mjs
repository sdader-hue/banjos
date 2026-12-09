// Coup de poing (commande unique) : choix du poing par le corps, puissance par la chaîne cinétique
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
function duel({ hold = 1.0, dist = 1.0, aimSweep = 0, lean = 0, seed = 1, jump = false }) {
  const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
  const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed }), b = sim.addHuman({ position: { x: 0, y: 0, z: dist }, heading: Math.PI, seed: seed + 7 });
  b.input.aimYaw = Math.PI;
  for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
  // préparation : on tourne la visée d'un côté (le buste suit avec retard), ou pas de côté
  let ev = null; const n = Math.round(hold * 60), P = 24;   // 0,4 s de préparation avant le clic
  for (let i = 0; i < 60 * 3; i++) {
    a.input.aimYaw = aimSweep ? (i < P ? aimSweep * (i / P) : i < P + n ? aimSweep : aimSweep * Math.max(0, 1 - (i - P - n) / 6)) : 0;
    a.input.x = lean && i < P + n ? lean * Math.cos(a.heading) : 0; a.input.z = lean && i < P + n ? -lean * Math.sin(a.heading) : 0;
    a.input.attack = i >= P && i < P + n; a.input.jump = jump && i === P + n - 8;
    sim.tick(); for (const e of sim.events) if (e.type === 'slap' && !ev) ev = e; sim.events.length = 0;
  }
  return { fist: a.fistInfo?.side, S: a.fistInfo?.S, ev, bFell: b.falls > 0, aFell: a.falls > 0 };
}
const fmt = (r) => `poing ${r.fist} (S ${r.S?.toFixed(2)}) | ${r.ev ? `touché ${r.ev.head ? 'tête' : 'corps'} puissance ${r.ev.power.toFixed(2)} [appuis ${r.ev.chain.ground.toFixed(2)} bassin ${r.ev.chain.hip.toFixed(1)} buste ${r.ev.chain.chest.toFixed(1)} main ${r.ev.chain.hand.toFixed(1)} m/s sync ${r.ev.chain.sync.toFixed(2)}] dégâts ${r.ev.dmg}` : 'raté'} | cible tombe ${r.bFell} | frappeur tombe ${r.aFell}`;
const cases = [
  ['tape rapide (0,1 s)', { hold: 0.1 }],
  ['charge 0,5 s, immobile', { hold: 0.5 }],
  ['charge 1 s, immobile', { hold: 1.0 }],
  ['charge 1 s, visée à droite puis ramenée vers la cible', { hold: 1.0, aimSweep: -0.7 }],
  ['charge 1 s, visée à gauche puis ramenée vers la cible', { hold: 1.0, aimSweep: 0.7 }],
  ['charge 1 s, pas chassé à droite', { hold: 1.0, lean: -1 }],
  ['charge 1 s, en sautant', { hold: 1.0, jump: true }],
];
for (const [name, o] of cases) { const r = [1, 2].map((s) => duel({ ...o, seed: s })); console.log(name.padEnd(48), '\n   ', fmt(r[0]), '\n   ', fmt(r[1])); }
