// trace d'un coureur sur la piste : hauteur du bassin au-dessus du sol, juste avant chaque chute
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { bowlY, laneX } from '../shared/sim/arenas.js';
await R.init();
const sim = new Sim(R, { arena: 'bowling' }), seed = +(process.argv[2] || 7);
const h = sim.addHuman({ position: { x: 0, y: bowlY(0, 2) + 0.02, z: 2 }, heading: 0, color: 0x884422, seed }); h.noFight = true; h.drunkExtra = 0; h.sprintCost = 0;
const hist = []; let prev = 'debout', n = 0;
globalThis.DBG_FALL = (hh, d) => { console.log('   au moment :', JSON.stringify(d, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v)); };
for (let i = 0; i < 40 * 60 && n < 4; i++) { const t = h.parts.trunk.rb.translation(); const zx = process.argv[3] ? Math.sin(sim.time * 1.3) * 1.6 : 0; { const gx = (laneX(t.z + 2) - t.x) * 0.3 + zx, l = Math.hypot(gx, 1); h.input.x = gx / l; h.input.z = 1 / l; } h.input.sprint = true; h.energy = 100;
  if (t.z > 38) { h.respawn({ x: 0, y: bowlY(0, 2) + 0.02, z: 2 }); }
  sim.tick(1 / 60); const t2 = h.parts.trunk.rb.translation();
  hist.push(`${h.state[0]} z${t2.z.toFixed(1)} h${(t2.y - bowlY(t2.x, t2.z)).toFixed(2)} v${h.parts.trunk.rb.linvel().z.toFixed(1)} c${h.legs.map((l) => l.contact ? 1 : 0).join('')} L${h.legs.map((l) => Math.round(l.loadS)).join('/')}`); if (hist.length > 50) hist.shift();
  if (h.state === 'au sol' && prev !== 'au sol') { n++; console.log('CHUTE', h.fallCause); console.log(hist.filter((_, k) => k % 4 === 0).join(' | ')); } prev = h.state; }
