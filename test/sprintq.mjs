// Qualité du sprint en ligne droite (12 m) : vitesse, accélération, inclinaison, foulées (cadence / longueur),
// hauteur du bassin et des genoux (à genoux ?), buste plié, pieds qui traînent, chutes.
// usage : node test/sprintq.mjs "cle=val,..."
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const N = +(process.env.N || 3);
const tilt = (q) => Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)))) * 57.3;
const relAng = (a, b) => { const d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; return 2 * Math.acos(Math.min(1, Math.abs(d))) * 57.3; };
let S = { vlo: 0, vlon: 0, vmax: 0, t3: 0, lean: 0, bend: 0, hmin: 9, hmean: 0, knee: 9, cad: 0, step: 0, trail: 0, falls: 0, n: 0, steps: 0, tt: 0, v: 0 };
for (let s = 0; s < N; s++) {
  Object.assign(CFG, DEF, p);
  const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
  const h = sim.addHuman({ position: { x: -2.9, y: 0, z: -5.0 }, seed: 11 + s, heading: Math.PI / 4 });
  for (let i = 0; i < 40; i++) sim.tick();
  let vm = 0, t3 = -1, lastLand = [null, null], wasSw = [false, false], stepL = [], landT = [];
  for (let i = 0; i < 60 * 4.5; i++) {
    h.input.x = 0.707; h.input.z = 0.707; h.input.sprint = true; h.input.aimYaw = Math.PI / 4; sim.tick();
    const tr = h.parts.trunk.rb.translation(); if (tr.x > 4.4) break;
    const v = h.parts.trunk.rb.linvel(), sp = (v.x + v.z) * 0.707, t = i / 60;
    vm = Math.max(vm, sp); if (t3 < 0 && sp > 3) t3 = t;
    if (t > 1.3 && h.state === 'debout') { S.vlo += sp; S.vlon++; S.vmin = Math.min(S.vmin ?? 9, sp); S.vsq = (S.vsq || 0) + sp * sp; }
    if (h.state !== 'debout') continue;
    const cruise = sp > 2.5;
    h.legs.forEach((l, k) => { const sw = !!l.swing; if (wasSw[k] && !sw) { const f = l.foot.rb.translation(); if (lastLand[k]) stepL.push(Math.hypot(f.x - lastLand[k].x, f.z - lastLand[k].z) / 2); lastLand[k] = { x: f.x, z: f.z }; if (cruise) landT.push(t); } wasSw[k] = sw;
      const kn = h.jointWorld(l.knee); S.knee = Math.min(S.knee, kn.y);
      const f = l.foot.rb.translation(), hp = h.jointWorld(l.hip); if (cruise && !sw && -((f.x - hp.x) * v.x + (f.z - hp.z) * v.z) / Math.max(sp, 0.1) > 0.6) S.trail++; });
    if (cruise) { S.lean += tilt(h.parts.trunk.rb.rotation()); S.bend += relAng(h.parts.trunk.rb.rotation(), h.parts.chest.rb.rotation()); S.hmean += h.debug.h; S.hmin = Math.min(S.hmin, h.debug.h); S.n++; S.v += sp; }
  }
  landT.sort((a, b) => a - b); if (landT.length > 2) { S.cad += (landT.length - 1) / (landT[landT.length - 1] - landT[0]); S.tt++; }
  // longueur de pas = moitié de la distance entre deux appuis du même pied (≈ distance entre appuis successifs)
  const sl = stepL.slice(2); if (sl.length) { S.step += sl.reduce((a, b) => a + b, 0) / sl.length; S.steps++; }
  S.vmax += vm; S.t3 += t3 < 0 ? 4.5 : t3; S.falls += h.falls;
}
const n = Math.max(1, S.n);
const vm_ = S.vlo / S.vlon, vsd = Math.sqrt(Math.max(0, S.vsq / S.vlon - vm_ * vm_));
console.log((process.argv[2] || 'défaut').slice(0, 90), `\n  après 1,3 s : v moy ${vm_.toFixed(2)} ± ${vsd.toFixed(2)} (min ${S.vmin.toFixed(2)})\n  sprint : vmax ${(S.vmax / N).toFixed(2)} m/s, v croisière ${(S.v / n).toFixed(2)} | 3 m/s en ${(S.t3 / N).toFixed(2)} s | bassin penché ${(S.lean / n).toFixed(0)}° | buste plié ${(S.bend / n).toFixed(0)}° | bassin h moy ${(S.hmean / n).toFixed(2)} min ${S.hmin.toFixed(2)} | genou min ${S.knee.toFixed(2)} m | ${(S.cad / Math.max(1, S.tt)).toFixed(1)} pas/s de ${(S.steps ? S.step / S.steps : 0).toFixed(2)} m | pied traîné ${(100 * S.trail / (2 * n)).toFixed(0)}% | chutes ${S.falls}/${N}`);
