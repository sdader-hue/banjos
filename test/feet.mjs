// Pieds : glisse du pied d'appui, temps sans appui, vitesse réelle ; marche et sprint, avec virages.
// usage : node test/feet.mjs "cle=val,..." [ivresse]
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const drunk = process.argv[3] !== undefined ? +process.argv[3] : DEF.drunk;
const N = +(process.env.N || 4);
const res = {};
for (const mode of ['course', 'sprint']) {
  const causes = {}; let slip = 0, slipN = 0, air = 0, tot = 0, v = 0, vn = 0, falls = 0, acc = 0;
  for (let s = 0; s < N; s++) {
    Object.assign(CFG, DEF, p, { drunk });
    const sim = new Sim(R);
    for (const o of sim.props) if (Math.abs(o.home.x) < 5 && Math.abs(o.home.z) < 5) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: 0, y: 0, z: -4 }, seed: 21 + s, heading: 0 });
    for (let i = 0; i < 60; i++) sim.tick();
    let tAcc = -1;
    for (let i = 0; i < 60 * 7; i++) {
      const tt = i / 60, a = tt < 2.5 ? 0 : Math.sin((tt - 2.5) * 1.2) * 1.3;   // tout droit puis virages
      h.input.x = Math.sin(a); h.input.z = Math.cos(a); h.input.sprint = mode === 'sprint';
      const pos = h.parts.trunk.rb.translation(); if (Math.hypot(pos.x, pos.z + 1) > 4.2) { h.input.x = -pos.x; h.input.z = -pos.z; }
      const f0 = h.falls; sim.tick(); if (h.falls > f0) causes[h.fallCause] = (causes[h.fallCause] || 0) + 1;
      if (h.state !== 'debout') continue;
      tot++;
      const sp = Math.hypot(h.parts.trunk.rb.linvel().x, h.parts.trunk.rb.linvel().z);
      if (tAcc < 0 && sp > 0.9 * (CFG.walkSpeed * (mode === 'sprint' ? CFG.sprintMul : 1))) tAcc = tt;
      if (tt > 1.5) { v += sp; vn++; }
      let anyC = false;
      for (const l of h.legs) {
        if (l.contact) anyC = true;
        // glissement : chemin parcouru par le pied pendant qu'il porte (> 30 % du poids), par appui
        const fp = l.foot.rb.translation();
        if (l.contact && !l.swing && l.loadS > h.mass * 9.81 * 0.3) { if (!l._st) { l._st = { x: fp.x, z: fp.z, d: 0 }; } else { l._st.d += Math.hypot(fp.x - l._st.x, fp.z - l._st.z); l._st.x = fp.x; l._st.z = fp.z; } }
        else if (l._st) { slip += l._st.d; slipN++; l._st = null; }
      }
      if (!anyC) air++;
    }
    falls += h.falls; acc += tAcc < 0 ? 3 : tAcc;
  }
  res[mode] = `v ${(v / vn).toFixed(2)} m/s | 90% en ${(acc / N).toFixed(2)} s | glisse ${(100 * slip / slipN).toFixed(1)} cm/appui | sans appui ${(100 * air / tot).toFixed(1)}% | chutes ${falls}/${N} ${JSON.stringify(causes)}`;
}
console.log((process.argv[2] || 'défaut').slice(0, 50).padEnd(50), `iv ${drunk}`, '\n  course :', res.course, '\n  sprint :', res.sprint);
