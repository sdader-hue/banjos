// Quilles : des coureurs montent / descendent / zigzaguent sur la piste SANS tonneaux. Toute chute = défaut de locomotion.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { bowlY, laneX, BOWL } from '../shared/sim/arenas.js';
await R.init(); { const { CFG } = await import('../shared/sim/config.js'); for (const k of (process.env.P || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; } }
const mode = process.argv[2] || 'all', T = +(process.argv[3] || 30);
const plans = { walk: { sprint: false, zig: 0 }, run: { sprint: true, zig: 0 }, zig: { sprint: true, zig: 1 }, down: { sprint: false, zig: 0, down: true } };
let tot = 0;
for (const [name, P] of Object.entries(plans)) { if (mode !== 'all' && mode !== name) continue;
  const sim = new Sim(R, { arena: 'bowling' }), hs = [];
  for (let k = 0; k < 4; k++) { const x = -1.8 + k * 1.2, z = P.down ? 52 : 2; const h = sim.addHuman({ position: { x, y: bowlY(x, z) + 0.02, z }, heading: P.down ? Math.PI : 0, color: 0x884422, seed: 7 + k }); h.role = 'fighter'; h.noFight = true; h.drunkExtra = 0; h.sprintCost = 0; hs.push(h); }
  const falls = hs.map(() => []), prev = hs.map(() => 'debout'); let stubs = 0, swingT = 0, spd = 0, spdN = 0;
  for (let i = 0; i < T * 60; i++) {
    for (const [k, h] of hs.entries()) { const t = h.parts.trunk.rb.translation(), inp = h.input; let gz = P.down ? -1 : 1, gx = (laneX(t.z + gz * 2) + (k - 1.5) * 1.2 - t.x) * 0.5;
      if (P.zig) gx += Math.sin(sim.time * 1.3 + k) * 1.6;
      const l = Math.hypot(gx, gz); inp.x = gx / l; inp.z = gz / l; inp.sprint = P.sprint; h.energy = 100;
      if ((P.down && t.z < 4) || (!P.down && t.z > 54)) { h.heading = P.down ? Math.PI : 0; h.respawn({ x: t.x, y: bowlY(t.x, P.down ? 52 : 2) + 0.02, z: P.down ? 52 : 2 }); } }
    sim.tick(1 / 60);
    for (const h of hs) { h.input.getup = h.state === 'au sol'; if (h.state === 'debout') { const v = h.parts.trunk.rb.linvel(); spd += Math.hypot(v.x, v.z); spdN++; } for (const l of h.legs) if (l.swing) { swingT += 1 / 60; const u = l.swing.t / l.swing.T; if (u > 0.2 && u < 0.7) { const fp = l.foot.rb.translation(), r = h.rayN({ x: fp.x, y: fp.y + 0.3, z: fp.z }, 1.5); const clr = r ? r.toi - 0.335 : 1; if (clr < 0.015) stubs += 1 / 60; } } }
    for (const [k, h] of hs.entries()) { if (h.state === 'au sol' && prev[k] !== 'au sol') { const t = h.parts.trunk.rb.translation(); falls[k].push(`${h.fallCause || '?'}@z${t.z.toFixed(1)}`); } prev[k] = h.state; }
  }
  const n = falls.reduce((a, f) => a + f.length, 0); tot += n;
  console.log(`${name}: ${n} chutes en ${T} s × 4 coureurs · pied qui accroche ${(100 * stubs / Math.max(1e-6, swingT)).toFixed(1)} % du temps en l'air · vitesse ${(spd / Math.max(1, spdN)).toFixed(2)} m/s`, falls.flat().slice(0, 8).join(' '));
}
console.log('TOTAL', tot);
