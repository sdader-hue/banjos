import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { botThink } from '../shared/sim/bot.js';
import * as M from '../shared/sim/math.js';
await R.init();
const sim = new Sim(R); let rs = 1000; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.5, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: i + 1 }));
const h = H[0]; const W = h.mass * 9.81; const hist = []; let n = 0;
const kang = (l) => M.qlog(M.qmul(M.qconj(l.thigh.rb.rotation()), l.shin.rb.rotation())).x;
for (let i = 0; i < 60 * 60; i++) {
  H.forEach((x, k) => botThink(x, H[(k + 1) % 3], 1 / 60, rng));
  const f0 = h.falls; sim.tick(); sim.events.length = 0;
  hist.push(`${(i / 60).toFixed(2)} ${h.state.slice(0, 5)} ${h.bot.mode.padEnd(8)} in ${Math.hypot(h.input.x, h.input.z).toFixed(1)} v ${h.debug.speed?.toFixed(2)} h ${h.debug.h?.toFixed(2)} tilt ${h.debug.tilt?.toFixed(0)} ld ${(h.legs[0].loadS / W).toFixed(2)}/${(h.legs[1].loadS / W).toFixed(2)} k ${kang(h.legs[0]).toFixed(2)}/${kang(h.legs[1]).toFixed(2)} str ${h.legs[0].strength.toFixed(2)}/${h.legs[1].strength.toFixed(2)} w ${h.legs[0].w.toFixed(2)}/${h.legs[1].w.toFixed(2)} c ${+h.legs[0].contact}${+h.legs[1].contact} Fy ${(h.debug.F?.y / W || 0).toFixed(2)} sw ${(h.legs[0].swing ? "L" : "-") + (h.legs[1].swing ? "R" : "-")} stun ${(h.stunT || 0).toFixed(1)} arms ${h.arms.map((a) => a.phase[0]).join('')}`);
  if (hist.length > 50) hist.shift();
  if (h.falls > f0 && h.fallCause === 'low') { console.log('=== chute', h.fallCause); console.log(hist.filter((_, k) => k % 4 === 0).join('\n')); if (++n >= 2) break; }
}
