import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { botThink } from '../shared/sim/bot.js';
import * as M from '../shared/sim/math.js';
await R.init();
const sim = new Sim(R); let rs = 1000; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.5, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: i + 1 }));
const kang = (l) => M.qlog(M.qmul(M.qconj(l.thigh.rb.rotation()), l.shin.rb.rotation())).x;
let shown = 0; const W = H[0].mass * 9.81;
const buf = H.map(() => []);
for (let i = 0; i < 60 * 60 && shown < 2; i++) {
  H.forEach((x, k) => botThink(x, H[(k + 1) % 3], 1 / 60, rng, sim));
  H.forEach((h) => { h.prevStand = h.state === 'debout' ? h.stateTime : 0; });
  const f0 = H.map((h) => h.falls); sim.tick(); sim.events.length = 0;
  H.forEach((h, k) => {
    buf[k].push(`${(i / 60).toFixed(2)} ${h.state.slice(0, 5)} ${h.bot.mode.slice(0, 5)} in ${Math.hypot(h.input.x, h.input.z).toFixed(1)} v ${h.debug.speed?.toFixed(2)} h ${h.debug.h?.toFixed(2)} tilt ${h.debug.tilt?.toFixed(0)} ld ${(h.legs[0].loadS / W).toFixed(2)}/${(h.legs[1].loadS / W).toFixed(2)} k ${kang(h.legs[0]).toFixed(2)}/${kang(h.legs[1]).toFixed(2)} w ${h.legs[0].w.toFixed(1)}/${h.legs[1].w.toFixed(1)} c ${+h.legs[0].contact}${+h.legs[1].contact} sw ${(h.legs[0].swing ? 'L' : '-') + (h.legs[1].swing ? 'R' : '-')}${h.transfer ? 'T' : ' '} cpo ${(h.debug.cpOut ?? 0).toFixed(2)}`);
    if (buf[k].length > 150) buf[k].shift();
    if (h.falls > f0[k] && h.prevStand < 2 && h.fallCause === 'low') { console.log('=== perso', k, 'chute low', h.prevStand.toFixed(2), 's après relevé'); console.log(buf[k].filter((_, j) => j % 5 === 0).join('\n')); shown++; }
  });
}
