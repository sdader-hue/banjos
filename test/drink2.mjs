// Boire à deux mains : chutes, distance main d'appui / verre, hauteur du verre, inclinaison de la tête
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
for (let s = 0; s < 4; s++) {
  const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 11 + s }); for (let i = 0; i < 40; i++) sim.tick();
  const gl = sim.props.find((o) => o.full && !o.broken); const t = h.parts.trunk.rb.translation(); gl.rb.setTranslation({ x: t.x + 0.25, y: t.y + 0.2, z: t.z + 0.3 }, true); sim.grab(h, gl);
  for (let i = 0; i < 30; i++) sim.tick();
  const arm = h.arms.find((a) => a.hold), other = h.arms.find((a) => a !== arm); h.autoDrink = arm;
  let dmin = 9, dsum = 0, n = 0, ymax = -9, f0 = h.falls, drank = 0;
  for (let i = 0; i < 150; i++) { sim.tick(); for (const e of sim.events) if (e.type === 'drink') drank++; sim.events.length = 0;
    if (arm.phase === 'drink' && arm.t > 0.5) { const g = gl.rb.translation(), oh = other.hand.rb.translation(); const d = Math.hypot(g.x - oh.x, g.y - oh.y, g.z - oh.z); dmin = Math.min(dmin, d); dsum += d; n++;
      ymax = Math.max(ymax, g.y - h.parts.head.rb.translation().y); } }
  console.log(`essai ${s} : chutes ${h.falls - f0} · bu ${drank || (gl.full ? 0 : 1)} · main d'appui ↔ verre moy ${(dsum / Math.max(1, n)).toFixed(2)} m (min ${dmin.toFixed(2)}) · verre au-dessus de la tête ${ymax.toFixed(2)} m · drinkK ${(h.drinkK || 0).toFixed(2)}`);
}
