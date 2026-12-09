import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const res = [];
for (const dist of [0.8, 0.95, 1.1, 1.25]) for (const hold of [0.15, 0.6, 1.1]) { let pw = 0, sp = 0, n = 0, hits = 0, falls = 0;
  for (let seed = 1; seed <= 3; seed++) {
    const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed }), b = sim.addHuman({ position: { x: 0, y: 0, z: dist }, heading: Math.PI, seed: seed + 7 });
    b.input.aimYaw = Math.PI; for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
    let ev = null; const N = Math.round(hold * 60);
    for (let i = 0; i < 150; i++) { a.input.attack = i < N; sim.tick(); for (const e of sim.events) if (e.type === 'slap' && !ev) ev = e; sim.events.length = 0; }
    if (ev) { (globalThis.J ||= {})[dist + '/' + hold] = ((globalThis.J[dist + '/' + hold]) || []).concat([Math.round(ev.J)]); (globalThis.TR ||= {})[dist + '/' + hold] = (globalThis.TR[dist + '/' + hold] || []).concat([+(ev.chain?.travel || 0).toFixed(2)]); }
    if (ev) { hits++; pw += ev.power; sp += ev.chain.hand; } if (b.falls) falls++; }
  res.push(`dist ${dist} charge ${hold}s : impulsion ${JSON.stringify(globalThis.J?.[dist + '/' + hold] || [])} course ${JSON.stringify(globalThis.TR?.[dist + '/' + hold] || [])} · touché ${hits}/3 puissance ${(pw / Math.max(1, hits)).toFixed(2)} main ${(sp / Math.max(1, hits)).toFixed(1)} m/s chutes ${falls}`); }
console.log(res.join('\n'));
