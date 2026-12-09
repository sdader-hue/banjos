import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { STATE } from '../shared/sim/humanoid.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
Object.assign(CFG, DEF, p);
let ok = 0, times = [], fails = {}, N = 16;
for (let s = 0; s < N; s++) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, seed: 300 + s });
  for (let i = 0; i < 60; i++) sim.tick();
  const a = s * 0.7; h.push({ x: Math.cos(a) * 300, y: 0, z: Math.sin(a) * 300 });
  let fellT = -1, upT = -1, attempts = 0, last = h.state, stillMax = 0;
  for (let i = 0; i < 60 * 20; i++) { sim.tick(); const t = i / 60;
    if (h.state !== last) { if (h.state === STATE.GETUP) attempts++; if (h.state === STATE.FALLEN && fellT < 0) fellT = t; if (last === STATE.GETUP && h.state === STATE.STAND) { upT = t; break; } last = h.state; }
    if (h.state === STATE.FALLEN) { const v = h.parts.trunk.rb.linvel(); stillMax = Math.max(stillMax, Math.hypot(v.x, v.y, v.z)); } }
  if (upT > 0) { ok++; times.push(upT - fellT); } else { const k = `${h.state} tentatives=${attempts} E=${h.energy.toFixed(0)} ko=${h.ko}`; fails[k] = (fails[k] || 0) + 1; }
}
times.sort((a, b) => a - b);
console.log((process.argv[2] || 'défaut').padEnd(30), `relevés ${ok}/${N}, temps médian ${times[times.length >> 1]?.toFixed(1)}s max ${times.at(-1)?.toFixed(1)}s`, JSON.stringify(fails));
