// Qualité de la foulée : hauteur du bassin (moy / min), jambe qui traîne, pieds sans appui ni pas, charge des pieds, chutes
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const out = [];
for (const mode of ['course', 'sprint']) { let hs = 0, hmin = 9, n = 0, limbo = 0, trail = 0, load = 0, falls = 0, v = 0, N = 3;
  for (let s = 0; s < N; s++) { Object.assign(CFG, DEF, p);
    const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: -2.9, y: 0, z: -5.0 }, seed: 5 + s, heading: Math.PI / 4 });
    for (let i = 0; i < 60 * 3.2; i++) {
      if (mode === 'côté') { h.input.aimYaw = -Math.PI / 4; h.input.attack = false; h.foe = { dist: 1, head: { x: 0, y: 0, z: 0 }, chest: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 } }; }
      else h.input.aimYaw = Math.PI / 4;
      h.input.x = 0.707; h.input.z = 0.707; h.input.sprint = mode === 'sprint'; sim.tick();
      if (mode === 'côté') h.foe = { dist: 1, head: { x: 99, y: 0, z: 99 }, chest: { x: 99, y: 0, z: 99 }, vel: { x: 0, y: 0, z: 0 } };
      if (i < 60 || h.state !== 'debout') continue;
      const hh = h.debug.h; hs += hh; hmin = Math.min(hmin, hh); n++;
      const vv = h.parts.trunk.rb.linvel(), sp = Math.hypot(vv.x, vv.z); v += sp;
      load += (h.legs[0].loadS + h.legs[1].loadS) / (h.mass * 9.81);
      for (const l of h.legs) { if (!l.swing && !l.contact) limbo++;
        const f = l.foot.rb.translation(), hp = h.jointWorld(l.hip); const dd = sp > 0.3 ? ((f.x - hp.x) * vv.x + (f.z - hp.z) * vv.z) / sp : 0; if (dd < -0.45 || (!l.swing && dd > 0.55)) trail++; }
    }
    falls += h.falls; }
  out.push(`${mode.padEnd(6)} v ${(v / n).toFixed(2)} | bassin moy ${(hs / n).toFixed(2)} min ${hmin.toFixed(2)} (repos 0.99) | pied en l'air sans pas ${(50 * limbo / n).toFixed(0)}% | pied hors place ${(50 * trail / n).toFixed(0)}% | pieds portent ${(100 * load / n).toFixed(0)}% | chutes ${falls}/${N}`); }
console.log((process.argv[2] || 'défaut'), '\n  ' + out.join('\n  '));
