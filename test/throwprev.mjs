// Lancer : la courbe affichée (previewThrow) annonce-t-elle bien où l'objet retombe ? Petit objet (bouteille) et
// gros objet porté (tonneau), à plusieurs charges et inclinaisons de visée. Écart mesuré au point de chute.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const land = (from, vel, damp, Y = 0.12) => { let p = { ...from }, v = { ...vel }; const dt = 1 / 60;
  for (let i = 0; i < 400; i++) { v.y -= CFG.gravity * dt; const k = 1 / (1 + dt * damp); v = { x: v.x * k, y: v.y * k, z: v.z * k }; p = { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt }; if (p.y < Y && v.y < 0) return p; } return p; };
function trial(kind, c, pitch) {
  const sim = new Sim(R, { arena: 'town' }); const a = sim.addHuman({ position: { x: 20, y: 0, z: 6 }, heading: Math.PI / 2, seed: 3 }); a.role = 'player'; a.aimAssist = false; a.drunkExtra = 0;
  for (let i = 0; i < 30; i++) sim.tick();
  let o;
  o = kind === 'bouteille' ? sim.addBody({ kind: 'bouteille', pos: { x: 20.45, y: 0.9, z: 5.85 }, mass: 0.6, cols: [{ shape: 'cyl', size: [0.11, 0.04], off: [0, 0.11, 0], color: 0x6b4a1e }] })
    : sim.addBody({ kind: 'caisse', pos: { x: 20.7, y: 0.25, z: 6 }, mass: 10, cols: [{ shape: 'box', size: [0.28, 0.24, 0.28], color: 0xa07840 }] });
  if (kind === 'bouteille') o.rb.setBodyType(R.RigidBodyType.Fixed, true);
  for (let i = 0; i < 90 && !(a.carry || a.arms.some((x) => x.hold)); i++) { a.input.grab = kind === 'bouteille' ? i % 10 < 3 : i < 60; sim.tick(); }
  if (kind === 'bouteille') o.rb.setBodyType(R.RigidBodyType.Dynamic, true);
  a.input.grab = false; for (let i = 0; i < 90; i++) sim.tick(); if (!(a.carry || a.arms.some((x) => x.hold))) return 'pas saisi';
  const key = kind === 'bouteille' ? (a.arms[1].hold ? 'slapR' : 'slapL') : 'attack';
  const hold = Math.round(c * (kind === 'bouteille' ? CFG.slapChargeTime : CFG.throw2ChargeTime) * 60) + 2;
  let pre = null, rel = null, landP = null;
  for (let i = 0; i < 300; i++) { a.input.aimYaw = Math.PI / 2; a.input.aimPitch = pitch; a.input[key] = i < hold; a.energy = 100;
    const pr = a.previewThrow(); if (pr) pre = { from: { ...pr.from }, vel: { ...pr.vel }, damp: pr.damp };
    sim.tick(); for (const e of sim.events) if (e.type === 'throw') rel = { p: { ...o.rb.translation() }, v: { ...o.rb.linvel() } }; sim.events.length = 0;
    const p = o.rb.translation(), vy = o.rb.linvel().y; if (rel && rel.pvy != null && vy > rel.pvy + 1.5) { landP = rel.lastP; break; } if (rel) { rel.pvy = vy; rel.lastP = { ...p }; } }
  if (!pre || !rel || !landP) return { err: `pre ${!!pre} rel ${!!rel} land ${!!landP}` };
  const lp = land(pre.from, pre.vel, pre.damp ?? 0, landP.y), d0 = Math.hypot(lp.x - 20, lp.z - 6), d1 = Math.hypot(landP.x - 20, landP.z - 6);
  if (process.env.V) console.log(JSON.stringify(pre), JSON.stringify(rel.p), JSON.stringify(rel.v), JSON.stringify(lp), JSON.stringify(landP));
  return { prevu: d0.toFixed(2), reel: d1.toFixed(2), ecart: (d1 - d0).toFixed(2), dep: `Δdépart x ${(rel.p.x - pre.from.x).toFixed(2)} y ${(rel.p.y - pre.from.y).toFixed(2)} z ${(rel.p.z - pre.from.z).toFixed(2)}`, vit: `v prévue ${Math.hypot(pre.vel.x, pre.vel.y, pre.vel.z).toFixed(2)} réelle ${Math.hypot(rel.v.x, rel.v.y, rel.v.z).toFixed(2)} (vy ${pre.vel.y.toFixed(2)}/${rel.v.y.toFixed(2)})` };
}
for (const kind of ['bouteille', 'caisse']) for (const c of [0.3, 1]) for (const pitch of [-0.3, 0, 0.4, 0.8]) { const r = trial(kind, c, pitch); console.log(kind, 'charge', c, 'visée', pitch, JSON.stringify(r)); }
