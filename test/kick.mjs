// Coups de pied / genou : deux persos face à face, A frappe une fois. On mesure le recul de B, ses chutes, l'équilibre de A.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
for (const drunk of [0.3, 1.2]) for (const dist of [0.6, 0.95, 1.15, 1.35]) {
  const r = { hit: 0, J: [], push: 0, bFall: 0, aFall: 0, gap: 0, dmg: 0, kind: '' };
  for (let seed = 1; seed <= 3; seed++) {
    const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed }), b = sim.addHuman({ position: { x: 0, y: 0, z: dist }, heading: Math.PI, seed: seed + 7 });
    a.drunkExtra = drunk - CFG.drunk; b.input.aimYaw = Math.PI;
    for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
    const b0 = { ...b.parts.trunk.rb.translation() }, hp0 = b.hp;
    for (let i = 0; i < 120; i++) { a.input.kick = i < 3; sim.tick(); for (const e of sim.events) if (e.type === 'slap' && e.kick) { r.hit++; r.J.push(Math.round(e.J)); r.kind = e.kick; } sim.events.length = 0; if (i === 2 && a.kick) r.kind ||= a.kick.type; }
    const b1 = b.parts.trunk.rb.translation(), a1 = a.parts.trunk.rb.translation();
    r.push += (b1.z - b0.z) / 3; r.bFall += b.falls ? 1 : 0; r.aFall += a.falls ? 1 : 0; r.gap += (b1.z - a1.z) / 3; r.dmg += (hp0 - b.hp) / 3;
  }
  console.log(`ivresse ${drunk} · distance ${dist} m · ${r.kind || '?'} · touché ${r.hit}/3 J ${JSON.stringify(r.J)} · recul de B ${r.push.toFixed(2)} m · écart final ${r.gap.toFixed(2)} m · dégâts ${r.dmg.toFixed(0)} · B tombe ${r.bFall}/3 · A tombe ${r.aFall}/3`);
}
