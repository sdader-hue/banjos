// Changements de direction rapides (sobre) : on change de cap toutes les 0,2 à 0,7 s (demi-tours, pas de côté, diagonales),
// au pas, en courant et au sprint, dans le saloon vide de meubles. Compte les chutes (et leur cause).
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const k of (process.env.P || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; }
const T = +(process.argv[2] || 60), out = {}, causes = {};
globalThis.DBG_FALL = (h, d) => { causes[h.fallCause] = (causes[h.fallCause] || 0) + 1; const v = h.parts.trunk.rb.linvel(); console.log(h.fallCause, JSON.stringify({ hCom: +d.hCom.toFixed(2), rest: +h.comRest.toFixed(2), tilt: +d.tilt.toFixed(0), n: d.nContact, v: +Math.hypot(v.x, v.z).toFixed(2), vy: +v.y.toFixed(2), vDes: +Math.hypot(h.vDes.x, h.vDes.z).toFixed(2), legs: d.legs, sk: +(h.sprintK || 0).toFixed(2), en: Math.round(h.energy), lowT: +(h.lowT || 0).toFixed(2) })); };
for (const [mode, sprint, mag] of [['pas', false, 0.6], ['course', false, 1], ['sprint', true, 1]]) {
  let falls = 0;
  for (const seed of [1, 2, 3]) {
    let s = seed * 7 + 3; const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: 0, y: 0, z: -1 }, heading: 0, seed: 10 + seed }); if (process.env.SOBER !== "0") { h.drunkExtra = -CFG.drunk; h.drunk = 0; }
    for (let i = 0; i < 40; i++) sim.tick();
    let next = 0, dir = { x: 0, z: 1 };
    for (let i = 0; i < 60 * T; i++) {
      if (i >= next) { next = i + Math.round(60 * (0.2 + rng() * 0.5)); const t = h.parts.trunk.rb.translation(), home = Math.hypot(t.x, t.z + 1) > 3;
        const a = home ? Math.atan2(-t.x, -1 - t.z) + (rng() - 0.5) : rng() * Math.PI * 2; dir = { x: Math.sin(a) * mag, z: Math.cos(a) * mag }; }
      h.input.x = dir.x; h.input.z = dir.z; h.input.sprint = sprint; h.input.getup = h.state === 'au sol'; sim.tick(); }
    falls += h.falls;
  }
  out[mode] = falls;
}
console.log(process.env.P || 'actuel', 'chutes en', 3 * T, 's par allure :', JSON.stringify(out), 'causes', JSON.stringify(causes));
