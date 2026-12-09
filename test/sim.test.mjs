// Tests physiques sans affichage : node test/sim.test.mjs
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { STATE } from '../shared/sim/humanoid.js';

await R.init();
const DEF = { ...CFG };
const log = (...a) => console.log(...a);
const results = [];
const check = (name, ok, info = '') => { results.push(ok); log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${info}`); };
const make = (seed = 1, pos = { x: 0, y: 0, z: 0 }) => { const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: pos, seed }); return { sim, h, W: h.mass * CFG.gravity }; };
const run = (sim, secs, fn) => { let maxV = 0, nan = false; for (let i = 0; i < Math.round(secs * 60); i++) { fn?.(i / 60); sim.tick(); for (const hh of sim.humans) for (const p of hh.list) { const v = p.rb.linvel(); const s = Math.hypot(v.x, v.y, v.z); if (!isFinite(s)) nan = true; maxV = Math.max(maxV, s); } } return { maxV, nan }; };
const pos = (h) => h.parts.trunk.rb.translation();

function scenario(drunk) {
  Object.assign(CFG, DEF); CFG.drunk = drunk;
  log(`\n=== Ivresse ${drunk} ===`);
  // 1. Debout : ce sont les pieds qui portent le poids
  {
    const { sim, h, W } = make(); let sum = 0, n = 0, minL = 9, maxL = 0;
    run(sim, 1);
    const r = run(sim, 15, () => { if (h.state === STATE.STAND) { const t = (h.legs[0].loadS + h.legs[1].loadS) / W; sum += t; n++; } });
    const p = pos(h);
    check('debout 15 s, poids porté par les pieds', h.falls <= (drunk >= 1 ? 1 : 0) && Math.abs(sum / n - 1) < 0.12, `chutes=${h.falls} charge pieds moy=${(sum / n * 100).toFixed(0)}% du poids, dérive=${Math.hypot(p.x, p.z).toFixed(2)}m`);
    check('stable (pas d\'explosion)', !r.nan && r.maxV < 15, `vMax=${r.maxV.toFixed(1)}`);
  }
  // 2. Marche 6 s : transfert de masse d'une jambe à l'autre
  {
    const { sim, h, W } = make(21, { x: 0, y: 0, z: -5 }); run(sim, 0.5);
    const p0 = pos(h); let peaks = [], cur = null, steps = 0;
    run(sim, 6, () => {
      h.input.z = 1;
      const st = h.legs.filter((l) => !l.swing);
      if (st.length === 1) { const l = st[0]; if (cur?.side !== l.side) { if (cur) peaks.push(cur.peak); cur = { side: l.side, peak: 0 }; steps++; } cur.peak = Math.max(cur.peak, l.loadS / W); }
    });
    const p1 = pos(h); const avgPeak = peaks.reduce((a, b) => a + b, 0) / Math.max(1, peaks.length);
    check('marche sans tomber', h.falls <= (drunk >= 1 ? 1 : 0) && Math.hypot(p1.z - p0.z, p1.x - p0.x) > 2.5, `distance=${(p1.z - p0.z).toFixed(2)}m chutes=${h.falls} pas=${steps}`);
    check('transfert de masse en appui simple', avgPeak > 0.85, `charge max moyenne sur la jambe d'appui = ${(avgPeak * 100).toFixed(0)}% du poids`);
    const pa = pos(h); run(sim, 3, () => { h.input.z = 0; }); const pb = pos(h); const sd = Math.hypot(pb.z - pa.z, pb.x - pa.x);
    check('s\'arrête vite mais avec un peu d\'inertie (sans tomber)', sd > 0.02 && sd < (drunk >= 1 ? 2.5 : 0.9) && h.falls <= (drunk >= 1 ? 1 : 0), `continue sur ${sd.toFixed(2)}m après relâchement, chutes=${h.falls}`);
  }
  // 3. Poussées
  for (const [name, imp, expectFall] of [['petite poussée', CFG.pushSmall, false], ['grosse poussée', CFG.pushBig, true]]) {
    let falls = 0; const N = 8;
    for (let k = 0; k < N; k++) {
      const { sim, h } = make(k + 3); run(sim, 1.5);
      const a = k * 0.785; h.push({ x: Math.cos(a) * imp, y: 0, z: Math.sin(a) * imp });
      run(sim, 2.5); if (h.falls > 0) falls++;
    }
    check(name, expectFall ? falls >= N - 1 : falls <= 2, `${falls}/${N} chutes`);
  }
  // 4. Chute puis relevé
  {
    const { sim, h } = make(); run(sim, 1); h.push({ x: CFG.pushBig * 1.3, y: 0, z: 0 });
    // (la chute peut être immédiate : la poussée elle-même fait passer en ragdoll)
    let fellAt = h.state === STATE.FALLEN ? 0 : -1, upAt = -1, last = h.state;
    run(sim, 14, (t) => { if (h.state !== last) { if (h.state === STATE.FALLEN && fellAt < 0) fellAt = t; if (last === STATE.GETUP && h.state === STATE.STAND && upAt < 0) upAt = t; last = h.state; } });
    check('chute puis se relève', fellAt >= 0 && upAt > 0, `tombé à ${fellAt.toFixed(2)}s, debout à ${upAt.toFixed(2)}s, état final=${h.state}`);
  }
  // 5. Saut et énergie
  {
    const { sim, h } = make(); run(sim, 1.5); const y0 = pos(h).y; let maxY = y0;
    run(sim, 1.2, (t) => { h.input.jump = t < 0.05; maxY = Math.max(maxY, pos(h).y); });
    check('saut (poussée des jambes)', maxY - y0 > 0.12, `hauteur=${(maxY - y0).toFixed(2)}m énergie=${h.energy.toFixed(0)} état=${h.state}`);
    let jumps = 0, prev = h.energy;
    run(sim, 4, () => { h.input.jump = true; if (h.energy < prev - 5) jumps++; prev = h.energy; });
    check('énergie limite les sauts', jumps <= 3, `${jumps} sauts en 4 s en matraquant (chutes=${h.falls})`);
  }
}
scenario(0); scenario(0.6); scenario(1.0);

// Genou qui lâche : le genou plie et le poids bascule sur l'autre jambe
{
  Object.assign(CFG, DEF); CFG.drunk = 0;
  const { sim, h, W } = make(); run(sim, 2);
  const kang = (l) => { const a = l.thigh.rb.rotation(), b = l.shin.rb.rotation(); return 2 * Math.acos(Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w))); };
  const k0 = kang(h.legs[0]); const leg = h.legs[0]; leg.buckleDur = 0.4; leg.buckle = 0.4; let kMax = 0, otherMax = 0;
  run(sim, 0.6, () => { kMax = Math.max(kMax, kang(h.legs[0])); otherMax = Math.max(otherMax, h.legs[1].loadS / W); });
  check('genou qui lâche', kMax - k0 > 0.15 && otherMax > 0.85, `le genou plie de ${((kMax - k0) * 57.3).toFixed(0)}°, l'autre jambe prend ${(otherMax * 100).toFixed(0)}% du poids, chutes=${h.falls}`);
}
// Baffes
{
  const { duel } = await import('./slap.mjs');
  for (const [c, expect] of [[0.25, 'léger'], [1, 'fort']]) {
    let hits = 0, falls = 0, dmg = 0;
    for (let s = 1; s <= 6; s++) { Object.assign(CFG, DEF); CFG.drunk = 0.3; const r = await duel(c, 0.72, s % 2 ? 'L' : 'R', s); if (r.ev) { hits++; dmg += r.ev.dmg; } if (r.bFell) falls++; }
    if (expect === 'léger') check('baffe légère : touche sans faire tomber', hits >= 3 && falls <= 1, `${hits}/6 touchées, ${falls}/6 chutes, dégâts moy ${(dmg / Math.max(1, hits)).toFixed(0)}`);
    else check('baffe chargée : fait tomber', hits >= 3 && falls >= hits - 1, `${hits}/6 touchées, ${falls}/6 chutes, dégâts moy ${(dmg / Math.max(1, hits)).toFixed(0)}`);
  }
}
// Objets : attraper, boire, lancer, porter
{
  Object.assign(CFG, DEF); CFG.drunk = 0.4;
  const put = (sim, h, arm, o) => { const hp = sim.handPos(arm); o.rb.setTranslation({ x: hp.x, y: hp.y - 0.1, z: hp.z + 0.05 }, true); o.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); };
  { const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 } }); run(sim, 0.7);
    const o = sim.props.find((x) => x.kind === 'verre'); put(sim, h, h.arms[1], o); run(sim, 0.05);
    run(sim, 0.3, (t) => { h.input.grab = t < 0.05; });
    const got = h.arms.some((a) => a.hold?.obj === o);
    h.energy = 20; const d0 = h.dk(); run(sim, 2, () => { h.input.drink = true; }); h.input.drink = false;
    check('attraper (E) puis boire (B)', got && h.drinks === 1 && h.energy > 50 && h.dk() > d0, `attrapé ${got}, verres bus ${h.drinks || 0}, énergie ${h.energy.toFixed(0)}, ivresse ${d0.toFixed(2)} -> ${h.dk().toFixed(2)}`); }
  { let hits = 0;
    for (let k = 0; k < 4; k++) { const sim = new Sim(R, { noStage: true }); const a = sim.addHuman({ position: { x: 0, y: 0, z: -1.5 }, heading: 0, seed: k + 1 }); const b = sim.addHuman({ position: { x: 0, y: 0, z: 1.3 }, heading: Math.PI, seed: 9 });
      run(sim, 0.7); const o = sim.props.find((x) => x.kind === 'bouteille' && x.home.y > 1.5); put(sim, a, a.arms[k % 2], o); sim.grab(a, o); run(sim, 0.5);
      const key = k % 2 ? 'slapR' : 'slapL'; let hit = false; run(sim, 3, (t) => { a.input[key] = t < 1.1; for (const e of sim.events.splice(0)) if (e.type === 'slap' && e.projectile) hit = true; }); if (hit) hits++; }
    check('lancer de bouteille pleine charge à 2,8 m (visée auto)', hits >= 3, `${hits}/4 touchées`); }
  { let falls = 0; for (let k = 0; k < 4; k++) { const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 }, seed: 40 + k }); run(sim, 0.7);
      const o = sim.props.find((x) => x.kind === 'chaise'); put(sim, h, h.arms[k % 2], o); sim.grab(h, o);
      run(sim, 5, (t) => { h.input.z = t > 1 ? 1 : 0; }); falls += h.falls; }
    check('porter une chaise en marchant', falls <= 1, `${falls}/4 chutes`); }
}
// Perf
{ Object.assign(CFG, DEF); const sim = new Sim(R, { noStage: true }); for (let i = 0; i < 6; i++) sim.addHuman({ position: { x: (i - 2.5) * 1.5, y: 0, z: 0 } });
  const t0 = performance.now(); run(sim, 5); log(`perf: ${((performance.now() - t0) / 300).toFixed(2)} ms par tick (6 humains)`); }
log(`\n${results.filter(Boolean).length}/${results.length} tests OK`);
