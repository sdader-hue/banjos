import { ARM_TABLE } from './armtable.js';
// Humain ragdoll ACTIF ivre — v2 : ce sont les JAMBES qui portent le corps.
//
// Principes (SIMBICON, Yin et al. 2007 ; Generalized Biped Walking Control, Coros et al. 2010) :
//  - Aucune force extérieure quand il est debout : le poids passe par les couples de cheville,
//    genou et hanche des jambes en appui ("force virtuelle" via la jacobienne transposée).
//  - La charge est répartie entre les jambes selon la force de contact mesurée au sol
//    -> transfert de masse réel d'une jambe à l'autre.
//  - Le tronc est tenu droit par les HANCHES d'appui (pas par une force magique) : le couple
//    nécessaire est renvoyé dans la jambe d'appui, donc jusqu'au sol.
//  - L'équilibre se rattrape en posant le pied sur le "point de capture" (pas de rattrapage).
//  - L'ivresse : tension des jambes qui varie, genoux qui lâchent, pieds mal placés, cap qui dérive.
import { CFG, JOINTS, GROUP, groups } from './config.js';
import * as M from './math.js';

export const STATE = { STAND: 'debout', AIR: 'en l\'air', FALLEN: 'au sol', GETUP: 'se relève' };
const L1 = 0.43, L2 = 0.42, FOOT_HALF = 0.11;
const UP = { x: 0, y: 1, z: 0 };
// Torsion max autour de l'os (rad) : hanche ~35°, épaule ~75°, cou ~60°
const TWIST = { hip: 0.6, shoulder: 1.3, neck: 1.0, spine: 0.75 };
// Flexion max (cône, hors torsion) : colonne ~35°, cou ~45°
const SWING = { spine: 0.7, neck: 0.8 };

function skeleton() {
  const P = [];
  // Bassin ("trunk") : reçoit les couples des hanches, c'est le moteur stable du bas du corps.
  // Buste ("chest") : relié au bassin par une colonne motorisée plus souple (il suit avec un léger retard).
  // (inertie de rotation du bassin augmentée : il reçoit les gros couples des hanches, il doit rester un appui stable)
  P.push({ name: 'trunk', pos: [0, 1.0, 0], cols: [{ shape: 'box', size: [0.15, 0.1, 0.1], mass: 14, color: 'pelvis' }], extraI: [0.9, 0.5, 0.9] });
  P.push({ name: 'chest', pos: [0, 1.34, 0], cols: [{ shape: 'capsule', size: [0.09, 0.15], mass: 24 }], parent: 'trunk', joint: 'spine', jpos: [0, 1.13, 0] });
  P.push({ name: 'head', cols: [{ shape: 'ball', size: [0.11], mass: 5 }], pos: [0, 1.72, 0], parent: 'chest', joint: 'neck', jpos: [0, 1.6, 0] });
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    // Grands bras (jeu de baffes) : bras 0.38 m, avant-bras 0.34 m, grosse main
    P.push({ name: 'uarm' + side, cols: [{ shape: 'capsule', size: [0.13, 0.06], mass: 3.2 }], pos: [0.26 * s, 1.31, 0], parent: 'chest', joint: 'shoulder', jpos: [0.26 * s, 1.5, 0], side: s });
    P.push({ name: 'farm' + side, cols: [{ shape: 'capsule', size: [0.12, 0.05], mass: 2.0 }, { shape: 'ball', size: [0.08], off: [0, -0.21, 0], mass: 1.1, color: 'hand' }],
      pos: [0.26 * s, 0.95, 0], parent: 'uarm' + side, joint: 'elbow', jpos: [0.26 * s, 1.12, 0], hinge: [-2.4, 0.05], side: s });
    P.push({ name: 'thigh' + side, cols: [{ shape: 'capsule', size: [0.15, 0.07], mass: 8 }], pos: [0.1 * s, 0.72, 0], parent: 'trunk', joint: 'hip', jpos: [0.1 * s, 0.93, 0], side: s });
    P.push({ name: 'shin' + side, cols: [{ shape: 'capsule', size: [0.15, 0.055], mass: 4 }], pos: [0.1 * s, 0.29, 0], parent: 'thigh' + side, joint: 'knee', jpos: [0.1 * s, 0.5, 0], hinge: [-0.05, 2.5], side: s });
    P.push({ name: 'foot' + side, cols: [{ shape: 'box', size: [0.05, 0.035, FOOT_HALF], mass: 1.2, friction: 1.3 }], pos: [0.1 * s, 0.035, 0.05], parent: 'shin' + side, joint: 'ankle', jpos: [0.1 * s, 0.08, 0], hinge: [-0.8, 0.6], side: s });
  }
  for (const p of P) for (const c of p.cols) c.mass *= CFG.massScale;   // corps plus lourds
  return P;
}

// Inertie approximative d'un segment, par axe local, autour d'un point (repos)
function inertiaAbout(part, jp) {
  const out = [0, 0, 0];
  if (part.approx) {
    const [a, b, c] = part.approx, m = part.mass;
    const d = [part.pos[0] - jp[0], part.pos[1] - jp[1], part.pos[2] - jp[2]];
    return [m / 3 * (b * b + c * c) + m * (d[1] ** 2 + d[2] ** 2), m / 3 * (a * a + c * c) + m * (d[0] ** 2 + d[2] ** 2), m / 3 * (a * a + b * b) + m * (d[0] ** 2 + d[1] ** 2)];
  }
  for (const col of part.cols) {
    const m = col.mass; let I;
    if (col.shape === 'box') { const [a, b, c] = col.size; I = [m / 3 * (b * b + c * c), m / 3 * (a * a + c * c), m / 3 * (a * a + b * b)]; }
    else if (col.shape === 'ball') { const i = 0.4 * m * col.size[0] ** 2; I = [i, i, i]; }
    else { const r = col.size[1], L = 2 * col.size[0] + r, ix = m * (3 * r * r + L * L) / 12; I = [ix, 0.5 * m * r * r, ix]; }
    const o = col.off || [0, 0, 0];
    const d = [part.pos[0] + o[0] - jp[0], part.pos[1] + o[1] - jp[1], part.pos[2] + o[2] - jp[2]];
    out[0] += I[0] + m * (d[1] ** 2 + d[2] ** 2); out[1] += I[1] + m * (d[0] ** 2 + d[2] ** 2); out[2] += I[2] + m * (d[0] ** 2 + d[1] ** 2);
  }
  if (part.extraI) for (let k = 0; k < 3; k++) out[k] += part.extraI[k] * CFG.massScale;
  return out;
}

// Quaternion depuis une base orthonormée (colonnes x, y, z)
function qFromBasis(x, y, z) {
  const m00 = x.x, m01 = y.x, m02 = z.x, m10 = x.y, m11 = y.y, m12 = z.y, m20 = x.z, m21 = y.z, m22 = z.z;
  const tr = m00 + m11 + m22;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; return { w: 0.25 * s, x: (m21 - m12) / s, y: (m02 - m20) / s, z: (m10 - m01) / s }; }
  if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; return { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s }; }
  if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; return { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s }; }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2; return { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s };
}
const vnorm = (v) => { const l = M.vlen(v) || 1; return M.vscale(v, 1 / l); };

// IK 2 segments : orientation monde de la cuisse + angle du genou pour amener la cheville en A
function legIK(H, A, fwd) {
  const D = M.vsub(A, H); let d = M.vlen(D);
  d = M.clamp(d, 0.25, L1 + L2 - 0.003);
  const u = vnorm(D);
  const k = Math.acos(M.clamp((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1));
  const a = Math.asin(M.clamp(L2 * Math.sin(k) / d, -1, 1));
  let n = M.vsub(fwd, M.vscale(u, M.vdot(fwd, u)));
  if (M.vlen(n) < 1e-3) n = { x: 0, y: 0, z: 1 };
  n = vnorm(n);
  const t = M.vadd(M.vscale(u, Math.cos(a)), M.vscale(n, Math.sin(a)));     // direction de la cuisse (vers le bas)
  const z = M.vsub(M.vscale(n, Math.cos(a)), M.vscale(u, Math.sin(a)));     // avant du segment
  const y = M.vscale(t, -1);
  const x = M.vcross(y, z);
  return { q: qFromBasis(x, y, z), k };
}

export class Humanoid {
  constructor(R, world, { index = 0, position = { x: 0, y: 0, z: 0 }, heading = 0, seed = 1, color = 0xd08050, env = [] } = {}) {
    this.R = R; this.world = world; this.index = index; this.color = color; this.env = env;
    // 13 premiers persos : un canal de collision chacun ; au-delà, un canal partagé (et un filtre qui évite qu'un perso se cogne lui-même)
    this.shared = index >= 13;
    this.bit = this.shared ? (1 << 15) : GROUP.charBit(index);
    this.groups = this.shared ? groups(this.bit, 0xffff) : groups(this.bit, 0xffff & ~this.bit);
    // (rayons de sol : seulement le décor et les objets, jamais un autre personnage - un bras ou un pied voisin sous soi faisait croire à un sol surélevé, donc à une chute « trop bas »)
    this.rayGroups = groups(GROUP.STATIC, GROUP.STATIC);
    this.parts = {}; this.list = []; this.joints = []; this.J = {};
    this.build(position, heading);

    const rng = M.makeRng(seed * 9301 + 49297);
    this.rng = rng;
    const N = (f) => M.makeNoise(rng, f);
    this.n = { leanX: N(0.3), leanZ: N(0.25), head: N(0.09), speed: N(0.4), legL: N(0.35), legR: N(0.35), arms: N(0.6), neck: N(0.5) };
    this.input = { x: 0, z: 0, jump: false, getup: false, slapL: false, slapR: false, sprint: false, push: false, aimYaw: null };
    this.carry = null; this.shove = null; this.foe = null;
    this.hp = CFG.hpMax; this.ko = false; this.hits = [];
    this.arms = [1, -1].map((sd) => ({ s: sd, side: sd > 0 ? 'L' : 'R', phase: 'idle', c: 0, t: 0, hit: false,
      shoulder: this.J['uarm' + (sd > 0 ? 'L' : 'R')], elbow: this.J['farm' + (sd > 0 ? 'L' : 'R')], hand: this.parts['farm' + (sd > 0 ? 'L' : 'R')] }));
    this.heading = heading; this.vDes = { x: 0, z: 0 };
    this.energy = CFG.energyMax; this.t = rng() * 100;
    this.legs = [this.makeLeg(1), this.makeLeg(-1)];
    this.lastSwing = -1; this.dsTimer = 0; this.transfer = null; this.jumpT = 0;
    this.falls = 0; this.debug = {}; this.assistT = 0;
    this.setState(STATE.STAND); this.falls = 0;
  }

  // Bras « fantômes » envers les autres personnages (retour du 9 déc. : de très près, les bras se prenaient dans l'adversaire
  // et restaient coincés). Le bras (épaule) ne touche jamais les autres ; l'avant-bras seulement quand il frappe, pousse ou tient
  // quelque chose — les baffes et poussées se jugent sur son contact. Décor et objets : toujours en collision.
  armPass() {
    if (globalThis.NO_ARMPASS) return;
    const pass = groups(this.bit, GROUP.STATIC | GROUP.BALL);
    for (const a of this.arms) {
      const active = a.phase === 'strike' || !!a.hold || !!this.shove || !!this.drag || !!this.carry;
      for (const [p, g] of [[this.parts['uarm' + a.side], pass], [a.hand, active ? this.groups : pass]]) {
        // (un bras géré ailleurs — membre arraché de la joute : autre appartenance — n'est pas touché)
        for (const c of p.colliders) { const cur = c.collisionGroups() >>> 0; if ((cur >>> 16) !== this.bit || cur === g) continue; c.setCollisionGroups(g); } }
    }
  }

  makeLeg(s) {
    const side = s > 0 ? 'L' : 'R';
    return { s, side, thigh: this.parts['thigh' + side], shin: this.parts['shin' + side], foot: this.parts['foot' + side],
      hip: this.J['thigh' + side], knee: this.J['shin' + side], ankle: this.J['foot' + side],
      swing: null, contact: false, load: 0, loadS: 0, w: 0.5, buckle: 0, strength: 1 };
  }

  build(pos, heading) {
    const R = this.R, W = this.world;
    const qy = M.qaxis(0, 1, 0, heading);
    const toW = (p) => M.vadd(pos, M.qrot(qy, { x: p[0], y: p[1], z: p[2] }));
    const skel = skeleton();
    for (const p of skel) {
      const wp = toW(p.pos);
      const rb = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(wp.x, wp.y, wp.z).setRotation(qy)
        .setLinearDamping(0.05).setAngularDamping(0.4).setCanSleep(false).setCcdEnabled(true));
      const colliders = [];
      for (const c of p.cols) {
        let cd = c.shape === 'box' ? R.ColliderDesc.cuboid(...c.size) : c.shape === 'capsule' ? R.ColliderDesc.capsule(c.size[0], c.size[1]) : R.ColliderDesc.ball(c.size[0]);
        if (c.off) cd = cd.setTranslation(...c.off);
        cd.setMass(c.mass).setFriction(c.friction ?? (/^foot/.test(p.name) ? 0.7 : CFG.bodyFriction)).setRestitution(0.05).setCollisionGroups(this.groups);
        colliders.push(W.createCollider(cd, rb));
      }
      if (p.extraI) rb.setAdditionalMassProperties(0, { x: 0, y: 0, z: 0 }, { x: p.extraI[0] * CFG.massScale, y: p.extraI[1] * CFG.massScale, z: p.extraI[2] * CFG.massScale }, { x: 0, y: 0, z: 0, w: 1 }, true);
      const mass = p.cols.reduce((s, c) => s + c.mass, 0);
      const part = { ...p, rb, colliders, mass, children: [] };
      this.parts[p.name] = part; this.list.push(part);
    }
    for (const p of skel) {
      if (!p.parent) continue;
      const parent = this.parts[p.parent], child = this.parts[p.name];
      const a1 = { x: p.jpos[0] - parent.pos[0], y: p.jpos[1] - parent.pos[1], z: p.jpos[2] - parent.pos[2] };
      const a2 = { x: p.jpos[0] - p.pos[0], y: p.jpos[1] - p.pos[1], z: p.jpos[2] - p.pos[2] };
      const jd = p.hinge ? R.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(a1, a2);
      const rj = W.createImpulseJoint(jd, parent.rb, child.rb, true);
      if (p.hinge) rj.setLimits(p.hinge[0], p.hinge[1]);
      rj.setContactsEnabled(false);
      parent.children.push(child);
      const j = { name: p.name, type: p.joint, parent, child, jpos: p.jpos, a1, target: M.qid(), side: p.side || 0, mode: 'pd', gain: 1, freq: null };
      this.joints.push(j); this.J[p.name] = j;
    }
    const sub = (part, acc = []) => { acc.push(part); part.children.forEach((c) => sub(c, acc)); return acc; };
    for (const j of this.joints) {
      const ic = inertiaAbout(j.child, j.jpos);
      // colonne : le bassin est tenu par les jambes, le "côté parent" est tout le bas du corps
      let ip = inertiaAbout(j.parent, j.jpos);
      if (j.type === 'spine') { const up = new Set(sub(j.child)); ip = [0, 0, 0]; for (const b of this.list) if (!up.has(b)) { const I = inertiaAbout(b, j.jpos); for (let k = 0; k < 3; k++) ip[k] += I[k]; } }
      j.mu = ic.map((c, k) => (c * ip[k]) / (c + ip[k]));
      j.isub = [0, 0, 0];
      for (const b of sub(j.child)) { const I = inertiaAbout(b, j.jpos); for (let k = 0; k < 3; k++) j.isub[k] += I[k]; }
    }
    this.mass = this.list.reduce((s, p) => s + p.mass, 0);
    // Hauteur du centre de masse au repos
    this.comRest = this.list.reduce((s, p) => s + p.mass * p.pos[1], 0) / this.mass;
  }

  // Ivresse de ce perso : base de la soirée + ce qu'il a bu
  dk() { return M.clamp(CFG.drunk + (this.drunkExtra || 0), 0, 1.3); }
  // Ivresse "ressentie" : presque rien à jeun, puis ça monte vite (courbe) -> contraste sobre / ivre
  dEff() { const D = this.dk(); return CFG.drunkLinear * D + (1 - CFG.drunkLinear) * D * D; }
  // Bonus de force de l'alcool (coups, poussées) : plus on a bu, plus ça cogne
  drunkPower() { return CFG.soberPower + CFG.drunkPowerK * M.clamp((this.dk() - CFG.drunkPowerFrom) / (1.3 - CFG.drunkPowerFrom), 0, 1); }
  // phase d'ivresse : 0 sobre, 1 légère, 2 avancée, 3 extrême
  drunkPhase() { const D = this.dk(); return D < 0.3 ? 0 : D < 0.65 ? 1 : D < 1.0 ? 2 : 3; }
  heldMass() { return this.arms.reduce((m, a) => m + (a.hold ? a.hold.obj.mass : 0), 0) + (this.carry ? this.carry.obj.mass : 0); }

  // Réapparition (sortie du monde) : on replace le squelette debout, sans changer les PV
  respawn(pos) {
    if (this.hang) this.releaseBars();
    this.floorY = pos.y; this.groundY = pos.y; this.groundVy = 0;
    const qy = M.qaxis(0, 1, 0, this.heading);
    for (const p of this.list) {
      const wp = M.vadd(pos, M.qrot(qy, { x: p.pos[0], y: p.pos[1], z: p.pos[2] }));
      p.rb.setTranslation(wp, true); p.rb.setRotation(qy, true); p.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    for (const l of this.legs) l.swing = null; this.transfer = null; this.vDes = { x: 0, z: 0 };
    this.setState(STATE.STAND); this.assistT = 1.2; this.respawns = (this.respawns || 0) + 1;
  }

  // ---------- Capteurs ----------
  com() {
    let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0;
    for (const p of this.list) { const t = p.rb.worldCom ? p.rb.worldCom() : p.rb.translation(), v = p.rb.linvel(); x += t.x * p.mass; y += t.y * p.mass; z += t.z * p.mass; vx += v.x * p.mass; vy += v.y * p.mass; vz += v.z * p.mass; }
    let m = this.mass;
    // un objet porté compte dans l'équilibre (on se penche pour compenser une chaise à bout de bras)
    for (const a of this.arms || []) if (a.hold) { const o = a.hold.obj, t = o.rb.translation(), v = o.rb.linvel(), mo = o.mass;
      x += t.x * mo; y += t.y * mo; z += t.z * mo; vx += v.x * mo; vy += v.y * mo; vz += v.z * mo; m += mo; }
    if (this.carry) { const o = this.carry.obj, t = o.rb.translation(), v = o.rb.linvel(), mo = Math.min(o.mass, CFG.carryFeelMass);
      x += t.x * mo; y += t.y * mo; z += t.z * mo; vx += v.x * mo; vy += v.y * mo; vz += v.z * mo; m += mo; }
    return { p: { x: x / m, y: y / m, z: z / m }, v: { x: vx / m, y: vy / m, z: vz / m } };
  }
  jointWorld(j) { const t = j.parent.rb.translation(); return M.vadd(t, M.qrot(j.parent.rb.rotation(), j.a1)); }
  // rayon vers le bas qui rend aussi la normale du sol (pente de l'escalier)
  rayN(from, len) {
    const hit = this.world.castRayAndGetNormal(new this.R.Ray(from, { x: 0, y: -1, z: 0 }), len, true, undefined, this.rayGroups);
    return hit ? { toi: hit.timeOfImpact, n: hit.normal } : null;
  }
  // orientation "pied à plat" sur un sol de normale n (le pied suit la pente)
  footQ(qH, n) {
    if (!n || n.y > 0.995 || n.y < 0.5) return qH;
    const ax = M.vcross(UP, n), sn = M.vlen(ax); if (sn < 1e-4) return qH;
    return M.qmul(M.qaxis(ax.x / sn, ax.y / sn, ax.z / sn, Math.asin(M.clamp(sn, -1, 1))), qH);
  }
  ray(from, len) {
    const hit = this.world.castRay(new this.R.Ray(from, { x: 0, y: -1, z: 0 }), len, true, undefined, this.rayGroups);
    return hit ? hit.timeOfImpact : Infinity;
  }
  // Force de contact réelle sous chaque pied (lue après le pas physique)
  measureLoads(dt) {
    for (const leg of this.legs) {
      let imp = 0;
      const fc = leg.foot.colliders[0];
      if (this.terrainLoads) {
        // (sol naturel fait de nombreuses pièces : on lit les contacts réels du pied, hors autres personnages)
        this.world.contactPairsWith(fc, (c2) => { if (this.isHumanCol?.(c2.handle)) return; this.world.contactPair(fc, c2, (m) => { for (let i = 0; i < m.numContacts(); i++) imp += m.contactImpulse(i); }); });
      } else for (const ec of this.env) this.world.contactPair(fc, ec, (m) => { for (let i = 0; i < m.numContacts(); i++) imp += m.contactImpulse(i); });
      leg.load = imp / dt;
      leg.loadS += (leg.load - leg.loadS) * Math.min(1, dt / 0.04);
    }
  }

  setState(s) { if (s === STATE.FALLEN && this.noRagdoll) return;   // (personnage tenu debout : lanceur des Quilles)
    this.state = s; this.stateTime = 0; if (s === STATE.STAND && this.stateTimePrev !== undefined) this.getupFails = 0; this.stateTimePrev = 0; if (s !== STATE.STAND) this.kick = null; if (s === STATE.FALLEN) { this.falls++; this.crawlT = 0; for (const l of this.legs) l.swing = null; this.transfer = null; } }

  // ---------- Couples articulaires ----------
  // Couple interne : +tq sur l'enfant, -tq sur le parent (action/réaction : rien n'est injecté de l'extérieur)
  applyJoint(j, tq, dt) {
    j.child.rb.applyTorqueImpulse(M.vscale(tq, dt), true);
    j.parent.rb.applyTorqueImpulse(M.vscale(tq, -dt), true);
  }
  pd(j, target, dt, g = 1, jp = JOINTS[j.type], worldTarget = false, twist = 1) {
    const w = 6.283 * jp.f * CFG.jointFreqScale * Math.sqrt(Math.max(g, 0.001));
    const qp = j.parent.rb.rotation(), qc = j.child.rb.rotation(), qci = M.qconj(qc);
    const qDes = worldTarget ? target : M.qmul(qp, target);
    const e = M.qrot(qci, M.qlog(M.qmul(qDes, qci)));
    const wp = j.parent.rb.angvel(), wc = j.child.rb.angvel();
    const wr = M.qrot(qci, worldTarget ? wc : { x: wc.x - wp.x, y: wc.y - wp.y, z: wc.z - wp.z });
    const el = [e.x, e.y, e.z], wl = [wr.x, wr.y, wr.z], tl = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      // fréquence limitée pour que l'amortissement reste atteignable (stabilité numérique)
      const wk = Math.min(w, (CFG.kdCap * j.mu[k] / dt) / (2 * jp.z * j.isub[k]), Math.sqrt(0.3 * j.mu[k] / (dt * dt) / j.isub[k]));
      const kp = j.isub[k] * wk * wk, kd = 2 * jp.z * j.isub[k] * wk;
      tl[k] = (kp * el[k] - kd * wl[k]) * (k === 1 ? twist : 1);
    }
    return M.vclampLen(M.qrot(qc, { x: tl[0], y: tl[1], z: tl[2] }), jp.max * Math.max(g, 0.05));
  }

  // ---------- Boucle de contrôle (chaque sous-pas) ----------
  step(dt) {
    if (this.seat?.net) this.seat = null;   // (siège « affiché » du jeu en ligne : si cette simulation se remet à calculer, ce n'est pas un vrai siège)
    this.t += dt; this.stateTime += dt;
    // (muscles fatigués : les titubements de l'ivresse sont plus forts et moins rattrapés)
    const d = Math.min(2.4, this.dEff() * (1 + CFG.weakSway * (1 - (this.muscle ?? 1))) + 0.25 * (1 - (this.muscle ?? 1))), t = this.t, g = CFG.gravity;
    // Dégradé vertical : l'ivresse touche peu les jambes, beaucoup le haut du corps
    this.dizzyT = Math.max(0, (this.dizzyT || 0) - dt);
    const dz = (this.dizzyAmt || 0) * (this.dizzyT / CFG.dizzyTime);   // (un verre qui monte à la tête, puis ça redescend)
    const dLeg = (d + dz * 0.5) * CFG.drunkLegShare, dUp = (d + dz) * CFG.drunkUpShare; this.dLeg = dLeg; this.dUp = dUp;
    // l'énergie revient lentement (plus vite quand on ne fait rien) ; on s'use en restant debout longtemps
    const resting = Math.hypot(this.input.x || 0, this.input.z || 0) < 0.1 && !this.input.attack && !this.input.sprint;
    this.energy = Math.min(CFG.energyMax, this.energy + (resting ? CFG.energyRegen : CFG.energyRegenMove) * dt);
    // ---------- Muscles : l'énergie et l'ivresse décident de la tenue du corps ----------
    // Plus d'énergie -> contrôle musculaire franc. Énergie basse et/ou ivresse forte -> les muscles lâchent
    // progressivement jusqu'à un ragdoll presque complet : les pertes d'équilibre et les chutes viennent de la physique.
    const eF = M.clamp(this.energy / (CFG.energyMax * CFG.muscleFullEnergy), 0, 1);
    this.drunkExtra = Math.max(0, (this.drunkExtra || 0) - CFG.soberRate * dt);   // on dessoûle lentement
    const dF = M.smooth(M.clamp((CFG.drunk + (this.drunkExtra || 0) - CFG.drunkMuscleFrom) / (CFG.drunkMuscleTo - CFG.drunkMuscleFrom), 0, 1));
    const muscleT = M.clamp((CFG.muscleMin + (1 - CFG.muscleMin) * M.smooth(eF)) * (1 - CFG.drunkMuscleLoss * dF), CFG.muscleMin * 0.6, 1);
    this.muscle = (this.muscle ?? 1) + ((this.t < (this.limpUntil || 0) ? Math.min(muscleT, 0.08) : muscleT) - (this.muscle ?? 1)) * Math.min(1, dt * 2);   // (limpUntil : corps de chiffon un moment, après un très gros choc)
    const trunk = this.parts.trunk.rb;
    const qT = trunk.rotation(), wT = trunk.angvel();
    // ---------- Vomir (ivresse extrême) : on perd le contrôle quelques secondes, plié en deux ----------
    if ((this.vomitT || 0) > 0) { this.vomitT -= dt; this.stunT = Math.max(this.stunT || 0, 0.1); if (this.vomitT <= 0) { this.drunkExtra = Math.max(0, (this.drunkExtra || 0) - CFG.vomitRelief); this.vomitCD = CFG.vomitCooldown; } }
    else { this.vomitCD = Math.max(0, (this.vomitCD || 0) - dt);
      const over = this.dk() - CFG.vomitAt;
      // franchir le seuil : ça remonte (dans la seconde ou deux) ; au-delà, ça peut recommencer
      if (this.vomitPending !== undefined) { this.vomitPending -= dt; if (this.vomitPending <= 0 && !this.seat && (this.state === STATE.STAND || this.state === STATE.FALLEN)) { this.vomitPending = undefined; this.vomitT = CFG.vomitTime; this.vomitStart = this.t; } }
      else if (over > 0 && this.vomitCD <= 0 && !this.seat && this.state === STATE.STAND && this.rng() < CFG.vomitRate * (0.3 + over / (1.3 - CFG.vomitAt)) * dt) { this.vomitT = CFG.vomitTime; this.vomitStart = this.t; } }
    this.armPass();
    if (this.seat) { this.stepSeated(dt, d, t); return; }
    if (this.hang) { this.stepHang(dt, d, t); return; }
    const upT = M.qrot(qT, UP);
    const tilt = Math.acos(M.clamp(upT.y, -1, 1)) * 57.2958;
    const { p: com, v: vcom } = this.com();
    const vH = { x: vcom.x, y: 0, z: vcom.z };

    // Sol sous le bassin (étage, escalier, rez-de-chaussée) : sert quand les pieds ne touchent plus rien
    { const tp0 = trunk.translation(), fd = this.ray(tp0, 6); this.floorY = isFinite(fd) ? tp0.y - fd : (this.floorY ?? 0); }
    // Grande chute (balcon, escalier) : on retient le point le plus haut ; à l'arrivée, dégâts selon la hauteur et la vitesse
    { const tp1 = trunk.translation(), above = tp1.y - (this.floorY ?? 0), vy = trunk.linvel().y;
      if (above > CFG.dropStart) { this.dropTop = Math.max(this.dropTop ?? tp1.y, tp1.y); this.dropVy = Math.min(this.dropVy || 0, vy); }
      else if (this.dropTop !== undefined) {
        const h = this.dropTop - tp1.y, v = -(this.dropVy || 0); this.dropTop = undefined; this.dropVy = 0;
        if (h > CFG.dropSafe) { const dmg = Math.round((h - CFG.dropSafe) * CFG.dropDamage + Math.max(0, v - 5) * 2);
          this.hp = Math.max(0, this.hp - dmg); this.fallHits = (this.fallHits || []); this.fallHits.push({ dmg, part: 'trunk', pos: tp1, drop: h });
          this.lastDrop = { h, dmg, t: this.t };
          if (this.state !== STATE.FALLEN) { this.fallCause = 'chute'; this.setState(STATE.FALLEN); }
          if (this.hp <= 0 && !this.ko) { this.ko = true; this.koCount = (this.koCount || 0) + 1; this.stateTime = 0; } } } }
    // Retard des décisions : les commandes d'action passent par une file d'attente d'autant plus longue qu'on est ivre
    { const lagA = CFG.drunkActLag * d; this._ih ||= []; this._ih.push({ t: this.t, a: !!this.input.attack, s: this.input.attackSeq | 0 });
      while (this._ih.length > 1 && this._ih[1].t <= this.t - lagA) this._ih.shift();
      // (un clic très bref ne doit pas se perdre dans la file : on garde un "appui" s'il y en a eu un dans la fenêtre)
      this.atkLagged = lagA > 0.02 ? this._ih[0].a : null; this.seqLagged = lagA > 0.02 ? this._ih[0].s : null; }
    // Dégâts de chute : choc brutal de la tête ou du tronc (vitesse qui s'annule d'un coup près du sol)
    for (const pn of ['head', 'trunk']) {
      const rb = this.parts[pn].rb, v = rb.linvel(), y = rb.translation().y - (this.floorY ?? 0), key = '_pv' + pn;
      const prev = this[key];
      if (prev && y < (pn === 'head' ? 0.45 : 0.5) && prev.y < -CFG.fallSafeSpeed && v.y - prev.y > CFG.fallSafeSpeed) {
        const dmg = Math.round((-prev.y - CFG.fallSafeSpeed) * CFG.fallDamage * (pn === 'head' ? 1.5 : 1));
        if (dmg > 0 && !this.noFallDmg) { this.hp = Math.max(0, this.hp - dmg); this.fallHits = (this.fallHits || []); this.fallHits.push({ dmg, part: pn, pos: rb.translation() });
          if (this.hp <= 0 && !this.ko) { this.ko = true; this.koCount = (this.koCount || 0) + 1; if (this.state !== STATE.FALLEN) { this.fallCause = 'ko'; this.setState(STATE.FALLEN); } this.stateTime = 0; } }
      }
      this[key] = { y: v.y };
    }

    // Contacts des pieds
    let nContact = 0, groundY = 0, nG = 0;
    for (const leg of this.legs) {
      const fp = leg.foot.rb.translation();
      const rh = this.rayN({ x: fp.x, y: fp.y + 0.05, z: fp.z }, 0.3), dist = rh ? rh.toi : Infinity;
      leg.gn = rh ? rh.n : null;
      leg.contact = dist < 0.05 + 0.035 + 0.03 || leg.loadS > 30;
      leg.groundY = isFinite(dist) ? fp.y + 0.05 - dist : (this.groundY ?? 0);
      if (leg.contact) nContact++;
      if (leg.contact && isFinite(dist)) { nG++; groundY += leg.groundY; }
    }
    // (en l'air : le sol est celui qu'on voit sous soi - on tombe du balcon, on ne "tient" plus la hauteur de l'étage)
    groundY = nG ? groundY / nG : nContact ? (this.groundY ?? 0) : (this.floorY ?? this.groundY ?? 0);
    this.groundY = groundY;
    // escalier / pente : la hauteur se tient par rapport au sol SOUS le bassin (sinon le corps reste "assis" sur le pied arrière)
    this.onSlope = this.legs.some((l) => l.contact && l.gn && l.gn.y < (this.terrainLoads ? 0.996 : 0.975));
    const hCom = com.y - (this.onSlope ? Math.max(groundY, this.floorY ?? groundY) : groundY);

    // Intention lissée + dérive d'ivresse
    this.stunT = Math.max(0, (this.stunT || 0) - dt);
    let ix = this.input.x, iz = this.input.z; if (this.stunT > 0) { ix = 0; iz = 0; }   // sonné : n'écoute plus les commandes
    const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const hn = this.n.head(t) * CFG.headingNoise * Math.max(dLeg, d * 0.8), c = Math.cos(hn), s = Math.sin(hn);
    // Sprint (Maj) : on se penche en avant et on accélère progressivement, ça coûte de l'énergie
    const wantSprint = this.input.sprint && il > 0.1 && this.state === STATE.STAND && this.energy > (this.sprintFloor ?? 1);   // (sprintFloor : le sprint s'arrête avant l'épuisement — sinon les muscles lâchent et on s'écroule)
    this.sprintK = (this.sprintK || 0) + ((wantSprint ? 1 : 0) - (this.sprintK || 0)) * Math.min(1, dt / (wantSprint ? CFG.sprintRamp : 0.4));
    if (wantSprint) this.energy = Math.max(0, this.energy - (this.sprintCost ?? CFG.sprintCost) * dt);
    const combat = !this.noFight && this.input.aimYaw != null && (this.input.attack || this.arms.some((a) => a.phase !== 'idle' || a.hold) || this.carry || this.shove || (this.foe && this.foe.dist < CFG.combatDist));
    let spd = Math.min(CFG.walkSpeed * (1 + (CFG.sprintMul - 1) * this.sprintK), Math.max(CFG.walkSpeed, CFG.sprintMax)) * (1 + 0.3 * d * this.n.speed(t));
    // un gros meuble dans les bras : on avance plus lentement (mais on avance)
    if (this.carry) spd = Math.min(spd, CFG.walkSpeed * 1.6) / (1 + this.carry.obj.mass / CFG.carrySlowK);
    // en garde : pas chassés et recul plus lents que la marche avant
    if (combat && il > 0.1) { const fwdIn = (ix * Math.sin(this.heading) + iz * Math.cos(this.heading)) / il; spd *= fwdIn > 0 ? M.lerp(CFG.strafeSpeed, 1, fwdIn) : M.lerp(CFG.strafeSpeed, CFG.backSpeed, -fwdIn); }
    // en montée, on ralentit naturellement (une pente raide se monte à petites foulées, sans s'affaisser)
    if (this.terrainLoads && il > 0.1) { let nx = 0, ny = 0, nz = 0; for (const l of this.legs) if (l.contact && l.gn) { nx += l.gn.x; ny += l.gn.y; nz += l.gn.z; }
      if (ny > 0.5) { const dx = (ix * c + iz * s) / il, dz = (-ix * s + iz * c) / il, up = -(nx * dx + nz * dz) / ny; this.upSlope = (this.upSlope ?? 0) + (up - (this.upSlope ?? 0)) * Math.min(1, dt * 6); }
      spd *= M.clamp(1 - 2.6 * Math.max(0, (this.upSlope ?? 0) - 0.04), 0.55, 1); }
    // dans un escalier : on ne dévale pas les marches au sprint (petites foulées sûres, on garde l'appui à chaque marche)
    if (this.onStairs) spd = Math.min(spd, CFG.stairSpeed);
    const want = { x: (ix * c + iz * s) * spd, z: (-ix * s + iz * c) * spd };
    const kl = Math.min(1, dt / (CFG.inputLag * (1 + CFG.drunkLag * d)));
    // la vitesse voulue change vite, mais dans les limites de ce que des jambes peuvent faire :
    // accélération, freinage et virage (accélération latérale) plafonnés -> pas de virage impossible en sprint
    let dvx = (want.x - this.vDes.x) * kl, dvz = (want.z - this.vDes.z) * kl;
    const vl = Math.hypot(this.vDes.x, this.vDes.z);
    if (vl > 0.3) {
      const ux = this.vDes.x / vl, uz = this.vDes.z / vl;
      let along = dvx * ux + dvz * uz, lat = -dvx * uz + dvz * ux;
      const aAcc = CFG.runAccel * (1 + (CFG.sprintAccelMul - 1) * (this.sprintK || 0));
      along = M.clamp(along, -CFG.runBrake * dt, aAcc * dt * (this.leadK ?? 1)); lat = M.clamp(lat, -CFG.runTurnAcc * dt, CFG.runTurnAcc * dt);
      dvx = along * ux - lat * uz; dvz = along * uz + lat * ux;
    }
    this.vDes.x += dvx; this.vDes.z += dvz;
    // repoussé par un coup de pied : quelques pas en arrière, titubants (les jambes rattrapent le corps)
    if (this.pushedBack) { const age = this.t - this.pushedBack.t; if (age > CFG.kickBackTime) this.pushedBack = null;
      else { const k = CFG.kickBackSpeed * this.pushedBack.p * (1 - age / CFG.kickBackTime); this.vDes.x = this.pushedBack.dir.x * k; this.vDes.z = this.pushedBack.dir.z * k; } }
    // coup de pied de loin : on avance d'un pas glissé sur la jambe d'appui pour aller chercher l'adversaire
    if (this.kick && this.kick.type === 'kick' && this.kick.phase !== 'recover' && this.kick.foeD < 2) { const K = this.kick, k = M.clamp((K.foeD - CFG.kickStepFrom) / 0.35, 0, CFG.kickStepV);
      if (k > 0) { this.vDes.x = K.fwd.x * k; this.vDes.z = K.fwd.z * k; } }
    // coup en cours : le corps "rentre" dans le coup (la vitesse voulue part vers l'avant, les jambes suivent)
    this.lungeV = 0;
    // (plus l'adversaire est loin, plus on avance pour l'atteindre)
    const reachK = this.foe && this.foe.dist < CFG.punchAssistDist ? M.clamp((this.foe.dist - 0.7) / 0.45, 0.3, 1.8) : 0.6;
    for (const a of this.arms) if (a.phase === 'strike' && !a.hold && a.t < a.T) this.lungeV = Math.max(this.lungeV, CFG.punchStep * (0.7 + 0.3 * a.c) * reachK);
    if (this.shove?.phase === 'strike') this.lungeV = Math.max(this.lungeV, CFG.punchStep * 1.2);
    // Orientation : en vue TPS le perso regarde là où vise la caméra (on peut se déplacer de côté / à reculons) ;
    // sans visée (ancien mode), il se tourne vers où il va
    // Hors combat, on se tourne vers où l'on va (comme dans un TPS) ; en combat (attaque, objet en main, adversaire proche)
    // on fait face à la visée et on se déplace en pas chassés
    if (this.input.aimYaw !== null && this.input.aimYaw !== undefined && this.state !== STATE.FALLEN && !combat && il > 0.1) {
      let dh = Math.atan2(want.x, want.z) - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this.heading += M.clamp(dh * 8, -CFG.aimTurnRate, CFG.aimTurnRate) * (1 - 0.5 * (this.sprintK || 0)) * dt;
    } else if (this.input.aimYaw !== null && this.input.aimYaw !== undefined && this.state !== STATE.FALLEN && combat) {
      // aide à la visée des coups : si un adversaire est à portée à peu près dans la visée, on se cale sur lui
      let yawT = this.input.aimYaw;
      const attacking = this.punchArm || this.shove || this.input.attack;
      if (attacking && this.foe && this.foe.dist < CFG.punchAssistDist) { const fy = this.foeYaw(); let df = fy - yawT; df = Math.atan2(Math.sin(df), Math.cos(df)); if (Math.abs(df) < CFG.punchAssistCone) yawT = fy; }
      let dh = yawT - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      // un meuble dans les bras : on pivote moins vite (l'inertie de l'objet ne nous fait pas tomber)
      const rate = CFG.aimTurnRate * (1 - 0.6 * (this.sprintK || 0)) / (this.carry ? 1 + this.carry.obj.mass / CFG.carryTurnK : 1);
      this.heading += M.clamp(dh * 12, -rate, rate) * dt;
    } else if (this.input.faceYaw != null && il < 0.3) { let dh = this.input.faceYaw - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.heading += M.clamp(dh * 3, -2.5, 2.5) * dt;
    } else if (il > 0.1) { let dh = Math.atan2(want.x, want.z) - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      // (lancé, le buste tourne moins vite : les jambes ont le temps de replacer les appuis sous le nouveau cap)
      const tr = CFG.turnRate + (CFG.turnRateSprint - CFG.turnRate) * M.clamp(this.sprintK || 0, 0, 1);
      this.heading += M.clamp(dh * 2.5, -tr, tr) * dt; }
    const qH = M.qaxis(0, 1, 0, this.heading);
    const fwd = M.qrot(qH, { x: 0, y: 0, z: 1 }), right = M.qrot(qH, { x: -1, y: 0, z: 0 });

    // ---------- Machine à états ----------
    const st = this.state;
    if (st === STATE.AIR) this.airVy = Math.min(this.airVy || 0, vcom.y); else if (st !== STATE.FALLEN) this.airVy = 0;
    if (st === STATE.STAND || st === STATE.AIR) {
      // accroupi très bas : chute seulement si ça dure (on peut se ré-étendre)
      // (on descend une marche : le pied d'appui est encore sur la marche du dessus ; « trop bas » se juge alors par rapport au sol sous le bassin)
      const fy = this.floorY ?? groundY, hFall = fy < groundY - 0.06 && groundY - fy < 0.8 ? Math.max(hCom, com.y - fy) : hCom;
      this.lowT = hFall < this.comRest * CFG.fallHeight && nContact > 0 ? (this.lowT || 0) + dt : 0;
      // (sur ses deux pieds et droit : écrasé dans une foule, on plie mais on se redresse - on ne tombe que si ça dure, ou bien plus bas)
      const braced = nContact >= 2 && tilt < 30;
      // (en l'air sans appui — saut par-dessus une table : le « sol » vu sous le bassin est le plateau, ce n'est pas un affaissement)
      // (idem au début d'un saut contre une table / le comptoir : aucun pied en appui et des pieds qui pendent sous ce « sol »)
      const hanging = nContact === 0 && (st === STATE.AIR || this.legs.some((l) => l.foot.rb.translation().y < (this.floorY ?? 0) - 0.05));
      const lowCom = !hanging && (this.lowT > (braced ? 0.9 : 0.5) || hFall < this.comRest * CFG.fallHeight * (braced ? 0.55 : 0.75));
      // (juste après avoir lâché une barre, en plein vol : le corps penché n'est pas une chute, on peut encore rattraper la suivante)
      const flying = st === STATE.AIR && nContact === 0 && this.t < (this.releasedT ?? -9) + 0.7;
      if (!flying && (tilt > CFG.fallTilt || lowCom)) { this.fallCause = tilt > CFG.fallTilt ? 'tilt' : 'low'; if (globalThis.DBG_FALL) globalThis.DBG_FALL(this, { hCom, comY: com.y, groundY, floorY: this.floorY, tilt, nContact, legs: this.legs.map((l) => [l.contact, +l.groundY.toFixed(2), +(l.loadS||0).toFixed(0), +l.foot.rb.translation().y.toFixed(2)]) }); this.setState(STATE.FALLEN); }
      else if (st === STATE.STAND && nContact === 0 && this.stateTime > 0.15) this.setState(STATE.AIR);
      else if (st === STATE.AIR && nContact > 0 && this.jumpT <= 0 && this.stateTime > 0.1 && this.t > (this.airLockT || 0)) {
        // réception : plus on tombe de haut, plus les jambes encaissent ; trop haut = on s'écroule (ragdoll)
        const vImp = -(this.airVy || 0); this.airVy = 0; this.lastLandV = vImp;
        if (vImp > CFG.crashLand) { this.fallCause = 'chute'; this.setState(STATE.FALLEN); this.landed = { v: vImp, t: this.t }; }
        else { this.setState(STATE.STAND); for (const l of this.legs) l.swing = null;
          if (vImp > CFG.hardLand) { const k = (vImp - CFG.hardLand) / (CFG.crashLand - CFG.hardLand); this.ctrlLoss = Math.max(this.ctrlLoss || 0, 0.4 + 0.6 * k); for (const l of this.legs) { l.buckleDur = CFG.buckleTime * (0.6 + k); l.buckle = l.buckleDur; } this.landed = { v: vImp, t: this.t }; } }
      }
      else if (st === STATE.STAND && this.input.jump && this.jumpT <= 0 && this.energy >= (this.jumpCost ?? CFG.jumpCost) && nContact >= 1 && Math.hypot(trunk.linvel().x, trunk.linvel().z) > 1.3 && (this.t - (this.lastJumpT ?? -9)) > 0.5) {
        // saut avec élan : la jambe d'appui pousse tout de suite (pas de flexion), on garde la vitesse acquise
        this.energy -= this.jumpCost ?? CFG.jumpCost; this.lastJumpT = this.t;
        const v = trunk.linvel(), sp = Math.hypot(v.x, v.z), ux = v.x / sp, uz = v.z / sp, vy = CFG.runJumpVy;
        for (const p of this.list) { const pv = p.rb.linvel(); p.rb.applyImpulse({ x: ux * CFG.runJumpFwd * p.mass, y: (vy - pv.y) * p.mass, z: uz * CFG.runJumpFwd * p.mass }, true); }
        this.jumpT = 0; this.airLockT = this.t + 0.2; this.jumpPhase = 'push'; this.setState(STATE.AIR); for (const l of this.legs) l.swing = null;
      }
      else if (st === STATE.STAND && this.input.jump && nContact === 2 && this.energy >= (this.jumpCost ?? CFG.jumpCost) && this.jumpT <= 0 && !this.legs.some((l) => l.swing)) {
        this.energy -= this.jumpCost ?? CFG.jumpCost; this.jumpT = CFG.jumpTime + CFG.jumpCrouch; this.jumpPhase = 'crouch'; this.lastJumpT = this.t;
      }
    } else if (st === STATE.FALLEN) {
      const pv = trunk.linvel(), still = Math.hypot(pv.x, pv.y, pv.z) < 1.2;
      // se relever est gratuit en énergie (seules l'ivresse et la fatigue des muscles peuvent le faire rater)
      // le joueur se relève dès qu'il le demande (clic, toucher), et tout seul au bout d'un court moment s'il ne rampe pas
      const crawling = Math.hypot(this.input.x || 0, this.input.z || 0) > 0.3; if (crawling) this.crawlT = this.stateTime;
      const quick = (this.input.getup || (this.manualGetup && !crawling && this.stateTime - Math.max(this.crawlT || 0, 0) > (this.getupAuto ?? CFG.getupAuto))) && this.stateTime > CFG.getupMinTime;
      // K.O. : on reste au sol pour le reste de la partie (le corps reste un ragdoll qu'on peut pousser)
      if (this.ko) { if (!CFG.koPermanent && !this.dead && this.stateTime > CFG.koTime) { this.ko = false; this.hp = CFG.hpMax; this.stateTime = CFG.fallenMinTime; } }
      else if (quick || (!this.manualGetup && this.stateTime > CFG.fallenMinTime && still)) {
        // (le joueur ne rate jamais son relevé : c'est réservé aux figurants ivres)
        this.getupFail = !this.manualGetup && (this.getupFails || 0) < 2 && this.rng() < CFG.getupFailChance * d;
        this.manualGetupAsked = false; this.failAt = 0.35 + this.rng() * 0.3;
        // direction dans laquelle on se relève : sur le dos -> vers les pieds (on s'assoit), sur le ventre -> vers la tête
        const f = M.qrot(qT, { x: 0, y: 0, z: 1 }), ua = M.qrot(qT, UP);
        const dir = { x: f.x, z: f.z };
        this.heading = Math.atan2(dir.x, dir.z);
        this.setState(STATE.GETUP);
      }
    } else if (st === STATE.GETUP) {
      const u = this.stateTime / CFG.getupTime;
      if (this.getupFail && u > this.failAt) { this.setState(STATE.FALLEN); this.stateTime = CFG.fallenMinTime * 0.4; this.getupFails = (this.getupFails || 0) + 1; }
      else if (u >= 1) {
        // fin du relevé : debout si le tronc est à peu près droit (les pieds finissent de se poser), sinon on prolonge un peu
        // fin du relevé seulement si on est vraiment en place : tronc droit, assez haut, pieds posés sous les hanches
        const under = this.legs.every((l) => { const hp = this.jointWorld(l.hip), fp = l.foot.rb.translation(); return l.contact && Math.hypot(hp.x - fp.x, hp.z - fp.z) < 0.3; });
        const loaded = (this.legs[0].loadS + this.legs[1].loadS) > this.mass * g * 0.7;
        if (tilt < CFG.fallTilt * 0.6 && hCom > this.comRest * 0.8 && (under || loaded)) {
          this.setState(STATE.STAND); this.assistT = 1.2; this.fixStanceUntil = this.t + 2; this.stunT = Math.max(this.stunT || 0, 0.6); this.vDes = { x: 0, z: 0 };
          for (const l of this.legs) l.swing = null; this.transfer = null; this.lastSwing = -1;
        } else if (u > CFG.getupMaxU) { this.getupWhy = { tilt: tilt < CFG.fallTilt * 0.5, h: hCom > this.comRest * 0.85, hc: +(hCom / this.comRest).toFixed(2), under, loaded }; this.setState(STATE.FALLEN); }
      }
    }
    this.jumpT = Math.max(0, this.jumpT - dt);
    this.assistT = Math.max(0, this.assistT - dt);

    // ---------- Bras, tête (communs) ----------
    const err = Math.hypot(vH.x - this.vDes.x, vH.z - this.vDes.z);
    const fallen = this.state === STATE.FALLEN;
    const mus = this.muscle ?? 1;
    const gAll = (fallen ? CFG.fallenStiffness : 1) * (0.35 + 0.65 * mus);
    const flail = fallen ? 0 : M.clamp((tilt - 6) / 25 + (err - 0.35) * 0.7, 0, 1);
    // boire : on renverse la tête et le buste en arrière (geste de soiffard)
    { const da = this.arms.find((a) => a.phase === 'drink'), want = da && !fallen ? M.smooth(M.clamp((da.t - 0.25) / 0.45, 0, 1)) : 0; this.drinkK = (this.drinkK || 0) + (want - (this.drinkK || 0)) * Math.min(1, dt * 6); }
    // Tête
    const neck = this.J.head;
    // le regard reste vers l'avant : le cou compense l'inclinaison du buste (sprint, coups)
    const fcN = M.qrot(this.parts.chest.rb.rotation(), { x: 0, y: 0, z: 1 }), chestPitch = fallen ? 0 : Math.asin(M.clamp(-fcN.y, -1, 1));
    this.applyJoint(neck, this.pd(neck, M.qmul(M.qaxis(1, 0, 0, 0.3 * dUp * this.n.neck(t) - CFG.headLevel * chestPitch + (this.vomitT > 0 ? 0.6 : 0) - CFG.drinkHead * (this.drinkK || 0)), M.qaxis(0, 0, 1, 0.25 * dUp * this.n.neck(t + 17))), dt, (fallen ? 0.3 : 1) * (1 - 0.5 * Math.min(1, dUp * 0.5))), dt);
    // Colonne : le buste suit le bassin (moteur souple -> léger retard, il encaisse les transferts de poids).
    // Elle porte l'essentiel de la torsion des coups ; en sprint, le buste se penche en avant.
    const spine = this.J.chest;
    // le tronc se gaine pendant un coup (sinon le buste souple absorberait toute la chaîne)
    const brace = !fallen && (this.shove || this.arms.some((a) => a.phase === 'strike' || (a.phase === 'charge' && !a.hold)));
    const spLean = (CFG.spineLean + CFG.spineSprintLean * (this.sprintK || 0)) * (fallen ? 0 : 1) + (this.crouchK || 0) * 0.25 + ((this.vomitT || 0) > 0 && !fallen ? 0.85 : 0) - CFG.drinkLean * (this.drinkK || 0)
      + (fallen ? 0 : 0.25 * dUp * this.n.neck(t * 0.7 + 5));   // ivre : le buste pique du nez et repart
    const spSoft = 1 - CFG.drunkSpineLoss * Math.min(1, dUp / 1.4);
    let spTw = (this.twist || 0) * CFG.spineTwistShare;
    // en marchant, les épaules tournent à l'inverse du bassin (contre-rotation de la foulée)
    if (this.gaitPh !== undefined) spTw += CFG.spineGaitTwist * (1 + (this.sprintK || 0)) * Math.sin(2 * Math.PI * this.gaitPh);
    // le buste se penche vers la jambe qui porte (transfert de poids visible)
    const lw = (this.legs[0].loadS - this.legs[1].loadS) / (this.mass * g);   // >0 : poids sur la gauche (+X local)
    const spRoll = fallen ? 0 : -M.clamp(lw, -1, 1) * CFG.spineSway * (1 + dUp) + 0.2 * dUp * this.n.neck(t * 0.6 + 31);
    this.applyJoint(spine, this.pd(spine, M.qmul(M.qaxis(0, 1, 0, spTw), M.qmul(M.qaxis(1, 0, 0, spLean), M.qaxis(0, 0, 1, spRoll))), dt, fallen ? 0.15 : (this.state === STATE.GETUP ? 0.6 : 1), { f: CFG.spineF * (brace ? CFG.spineBrace : spSoft * (1 + (CFG.spineBrace - 1) * CFG.sprintBrace * (this.sprintK || 0))), z: brace ? 0.7 : CFG.spineZ + 0.3 * (this.sprintK || 0), max: JOINTS.spine.max }), dt);
    const qC = this.parts.chest.rb.rotation();
    // Bras : ballants, coups, objets (repère du buste)
    this.stepUpper(dt, { fallen, gAll: gAll * (1 - CFG.drunkArmLoss * Math.min(1, dUp / 1.4)), flail, d: dUp, t, qT: qC });
    if (fallen && !this.ko) this.stepCrawl(dt, { qT, gAll });
    // Limites anatomiques : torsion (hanches, colonne, épaules, cou) et flexion (colonne, cou), butées douces
    for (const j of this.joints) { const lim = TWIST[j.type]; if (lim) this.limitTwist(j, lim, dt); const sw = SWING[j.type]; if (sw) this.limitSwing(j, sw, dt); }

    if (fallen) {
      for (const leg of this.legs) {
        this.applyJoint(leg.hip, this.pd(leg.hip, M.qaxis(1, 0, 0, -0.2), dt, gAll), dt);
        this.applyJoint(leg.knee, this.pd(leg.knee, M.qaxis(1, 0, 0, 0.4), dt, gAll), dt);
        this.applyJoint(leg.ankle, this.pd(leg.ankle, M.qid(), dt, gAll), dt);
      }
      this.debug = { tilt, h: hCom, speed: Math.hypot(vH.x, vH.z) };
      return;
    }

    if (this.state === STATE.GETUP) { this.stepGetup(dt, { qT, wT, tilt, com, qH, fwd }); this.debug = { tilt, h: hCom, speed: Math.hypot(vH.x, vH.z) }; return; }

    // Sol glissant (vomi) : les pieds partent, l'équilibre aussi
    if (this.slip > 0) {
      this.slip = Math.max(0, this.slip - dt * 2);
      if (this.state === STATE.STAND && this.rng() < CFG.slipRate * this.slip * (0.4 + Math.hypot(vH.x, vH.z)) * dt) {
        const leg = this.legs[this.rng() < 0.5 ? 0 : 1], a = Math.atan2(vH.x, vH.z) + (this.rng() - 0.5) * 2, k = CFG.slipKick * (0.6 + this.rng() * 0.8);
        leg.foot.rb.applyImpulse({ x: Math.sin(a) * k, y: 0, z: Math.cos(a) * k }, true);
        this.ctrlLoss = Math.max(this.ctrlLoss || 0, 0.5 + 0.4 * this.rng()); leg.buckleDur = CFG.buckleTime * 0.8; leg.buckle = leg.buckleDur; this.slipped = this.t;
      }
    }
    // Titubements brusques
    if (this.state === STATE.STAND && this.rng() < CFG.staggerRate * dLeg * dt) {
      const a = this.rng() * 6.283, sv = CFG.staggerForce * dLeg * (0.5 + this.rng());
      const v = trunk.linvel(); trunk.setLinvel({ x: v.x + Math.cos(a) * sv, y: v.y, z: v.z + Math.sin(a) * sv }, true);
    }

    // ---------- Force des jambes (ivresse : tension qui varie, genou qui lâche) ----------
    for (const leg of this.legs) {
      const wob = (leg.s > 0 ? this.n.legL : this.n.legR)(t);
      leg.strength = CFG.legStrength * (1 - Math.min(0.9, dLeg * CFG.legWobble * (0.5 + 0.5 * wob)));
      if (leg.buckle > 0) { leg.buckle -= dt; const u = leg.buckle / leg.buckleDur; leg.strength *= M.lerp(1, CFG.buckleDepth, Math.sin(Math.PI * (1 - u))); }
    }
    if (this.state === STATE.STAND && this.rng() < (CFG.buckleRate * dLeg + CFG.weakBuckle * Math.max(0, 0.5 - (this.muscle ?? 1))) * dt) {
      const leg = this.legs[0].loadS > this.legs[1].loadS ? this.legs[0] : this.legs[1];
      if (leg.buckle <= 0 && !leg.swing) { leg.buckleDur = CFG.buckleTime * (0.6 + this.rng() * 0.8); leg.buckle = leg.buckleDur; }
    }

    // ---------- Pas : point de capture ----------
    const Tc = Math.sqrt(Math.max(hCom, 0.3) / g);
    const cp = { x: com.x + vH.x * Tc, y: 0, z: com.z + vH.z * Tc };
    const fp = this.legs.map((l) => l.foot.rb.translation());
    const stanceLegs = this.legs.filter((l) => !l.swing && l.contact);
    const swinging = this.legs.find((l) => l.swing);
    // Distance du point de capture à la zone d'appui (segment entre les pieds, élargi par la taille du pied)
    const segDist = (p, a, b) => { const ab = { x: b.x - a.x, z: b.z - a.z }, ap = { x: p.x - a.x, z: p.z - a.z }; const L = ab.x * ab.x + ab.z * ab.z; const u = L > 1e-6 ? M.clamp((ap.x * ab.x + ap.z * ab.z) / L, 0, 1) : 0; return Math.hypot(ap.x - ab.x * u, ap.z - ab.z * u); };
    let cpOut = 0;
    if (stanceLegs.length === 2) cpOut = segDist(cp, fp[0], fp[1]);
    else if (stanceLegs.length === 1) { const f = stanceLegs[0].foot.rb.translation(); cpOut = Math.hypot(cp.x - f.x, cp.z - f.z); }
    const walking = Math.hypot(this.vDes.x, this.vDes.z) > 0.2;
    // gros choc : les pieds restent "collés" un instant (on ne fait pas le pas de rattrapage tout de suite)
    const feetStuck = (this.ctrlLoss || 0) > CFG.stuckFeet;
    // ---------- Horloge de foulée (marche / course) ----------
    // Chaque jambe a une phase (décalée d'une demi-foulée). Phase < part d'envol : pied en l'air, sinon au sol.
    // La cadence suit la vitesse : les pieds sont toujours synchrones avec le déplacement (jamais de jambe qui traîne).
    const spdG = Math.max(Math.hypot(vH.x, vH.z), Math.hypot(this.vDes.x, this.vDes.z));
    const gaitOn = CFG.gaitClock && this.state === STATE.STAND && !this.kick && this.jumpT <= 0 && !feetStuck && !this.transfer &&
      (walking || (this.gaitPh !== undefined && spdG > 0.35));
    if (gaitOn) {
      const f = M.clamp(CFG.cadence0 + CFG.cadenceK * spdG, CFG.cadence0, CFG.cadenceMax);     // foulées / s
      const sf = M.clamp(CFG.swingFrac0 + CFG.swingFracK * spdG, CFG.swingFrac0, CFG.swingFracMax);  // part d'envol
      if (this.gaitPh === undefined) {
        // démarrage : la jambe la moins chargée part la première
        const first = this.legs[0].loadS < this.legs[1].loadS ? 0 : 1;
        this.gaitPh = first === 0 ? 0 : 0.5;
      }
      this.gaitPh = (this.gaitPh + f * dt) % 1;
      this.gaitF = f; this.gaitSF = sf;
      this.legs.forEach((leg, i) => {
        const ph = (this.gaitPh + 0.5 * i) % 1, inSwing = ph < sf;
        if (inSwing && !leg.swing) { this.startSwing(leg); if (leg.swing) leg.swing.gait = true; }
        if (leg.swing && leg.swing.gait) {
          if (inSwing) { leg.swing.T = sf / f; leg.swing.t = ph / f; }
          else { leg.swing = null; this.lastSwing = i; this.dsTimer = 0; this.lastStepEnd = this.t; }
        }
      });
    } else if (this.gaitPh !== undefined) {
      this.gaitPh = undefined;
      for (const l of this.legs) if (l.swing && l.swing.gait) l.swing.gait = false;   // le pas en cours se termine normalement
    }
    if (!gaitOn && this.state === STATE.STAND && !swinging && this.jumpT <= 0 && !feetStuck) {
      this.dsTimer += dt;
      // En marche/course : alternance stricte. Le pied suivant part dès que l'autre a repris le poids,
      // ou tout de suite s'il traîne trop loin derrière la hanche (ou s'il a déjà décollé).
      let gaitStarted = false;
      if (walking && !this.transfer && this.lastSwing !== null && this.lastSwing >= 0) {
        const leg = this.legs[this.lastSwing === 0 ? 1 : 0], oth = this.legs[this.lastSwing];
        // (un pied qui a décollé repart en pas même si l'autre est en l'air : phase de vol de la course)
        if (!leg.swing && (!oth.swing || !leg.contact)) {
          const sp = Math.hypot(vH.x, vH.z), f = leg.foot.rb.translation(), hp = this.jointWorld(leg.hip);
          const behind = sp > 0.3 ? -((f.x - hp.x) * vH.x + (f.z - hp.z) * vH.z) / sp : 0;
          const hand = CFG.gaitHandoff * M.clamp(1 - (sp - 1.5) / 1.5, 0, 1);
          const otherReady = oth.contact && oth.loadS > this.mass * g * hand;
          if ((this.dsTimer > this.gaitDS() && otherReady) || behind > CFG.liftBehind || !leg.contact) { this.startSwing(leg); gaitStarted = true; }
        }
      }
      const need = !walking && cpOut > CFG.stepTrigger || (walking && (this.lastSwing === null || this.lastSwing < 0) && this.dsTimer > this.gaitDS());
      if (!gaitStarted && need && stanceLegs.length === 2 && this.dsTimer > CFG.doubleSupport * 0.5) {
        // Quelle jambe ? côté latéral du point de capture, sinon alternance / la moins chargée
        const mid = { x: (fp[0].x + fp[1].x) / 2, z: (fp[0].z + fp[1].z) / 2 };
        const lat = (cp.x - mid.x) * -right.x + (cp.z - mid.z) * -right.z; // >0 vers la gauche (+X local)
        const lon = (cp.x - mid.x) * fwd.x + (cp.z - mid.z) * fwd.z;
        let leg;
        // on fait le pas avec la jambe libre (la moins chargée) ; en marche ou en rafale de pas, on alterne
        const recent = this.t - (this.lastStepEnd ?? -9) < 0.7;
        if ((walking || recent) && this.lastSwing !== null && this.lastSwing >= 0) leg = this.legs[this.lastSwing === 0 ? 1 : 0];
        else leg = this.legs[0].loadS < this.legs[1].loadS ? this.legs[0] : this.legs[1];
        void lat; void lon;
        if (!this.transfer) {
          // en marche : on ne lève un pied que si l'autre est bien posé et prend le poids (sinon le pied levé traînerait au sol)
          const oth = this.legs.find((l) => l !== leg);
          const hand = CFG.gaitHandoff * M.clamp(1 - (Math.hypot(vH.x, vH.z) - 1.5) / 1.5, 0, 1);   // en course rapide il y a des phases sans appui
          const otherReady = hand <= 0 || (oth.contact && oth.loadS > this.mass * g * hand);
          if (walking) { if (otherReady || cpOut > CFG.stepTrigger * 3) this.startSwing(leg); }
          else if (cpOut > CFG.stepTrigger * 2.2) this.startSwing(leg);   // urgence : pas de transfert
          else this.transfer = { leg, t: 0 };
        }
      }
    } else this.dsTimer = 0;
    // Transfert de masse avant de lever le pied : le CdM passe au-dessus de la jambe d'appui
    if (this.transfer) {
      const tr = this.transfer; tr.t += dt;
      const other = this.legs.find((l) => l !== tr.leg);
      const of = other.foot.rb.translation();
      const latOff = Math.abs((com.x - of.x) * right.x + (com.z - of.z) * right.z);
      const ready = other.loadS > this.mass * g * CFG.transferLoad || latOff < 0.035;
      if (this.state !== STATE.STAND || this.jumpT > 0) this.transfer = null;
      else if (ready || tr.t > CFG.transferTime || cpOut > CFG.stepTrigger * 2.2) { this.startSwing(tr.leg); this.transfer = null; }
    }

    // ---------- Répartition de la charge (mesurée) ----------
    const sup = this.legs.filter((l) => !l.swing && (l.contact || this.jumpT > 0));
    const totLoad = sup.reduce((s, l) => s + Math.max(l.loadS, 0), 0);
    for (const l of this.legs) l.w = 0;
    if (sup.length === 1) sup[0].w = 1;
    else if (sup.length === 2) {
      // Règle du levier : chaque jambe porte la part du poids qui correspond à la position du CdM
      // entre les deux pieds (ce qui est physiquement possible). La charge MESURÉE suit d'elle-même.
      const a = sup[0].foot.rb.translation(), b = sup[1].foot.rb.translation();
      const ab = { x: b.x - a.x, z: b.z - a.z }, L2 = ab.x * ab.x + ab.z * ab.z;
      const u = L2 > 1e-4 ? M.clamp(((com.x - a.x) * ab.x + (com.z - a.z) * ab.z) / L2, 0, 1) : 0.5;
      sup[0].w = 1 - u; sup[1].w = u;
    }

    // ---------- Force virtuelle : ce que les jambes doivent pousser sur le CdM ----------
    let hDes = this.comRest - CFG.crouch - ((this.vomitT || 0) > 0 ? 0.12 : 0) - 0.06 * dLeg * (0.5 + 0.5 * this.n.legL(t * 0.5));
    const crouching = this.jumpT > CFG.jumpTime;                 // saut : d'abord on plie les genoux...
    if (crouching) hDes -= 0.32;
    const mTot = this.mass + this.heldMass();
    // (en pente, le sol monte ou descend sous nos pas : on n'amortit que la vitesse verticale PAR RAPPORT au sol,
    //  sinon courir dans une montée est freiné vers le bas et le corps s'affaisse jusqu'à la chute)
    let gnx = 0, gny = 0, gnz = 0; for (const l of this.legs) if (l.contact && l.gn) { gnx += l.gn.x; gny += l.gn.y; gnz += l.gn.z; }
    const groundVy = gny > 0.5 ? M.clamp(-(gnx * vcom.x + gnz * vcom.z) / gny, -2.5, 2.5) : 0;
    this.groundVy = (this.groundVy ?? 0) + (groundVy - (this.groundVy ?? 0)) * Math.min(1, dt * 12);
    let Fy = mTot * g + CFG.heightK * (hDes - hCom) - CFG.heightD * (vcom.y - this.groundVy);
    // jambes plus motorisées : affaissé bien sous la hauteur voulue (foule, choc, charge), elles poussent plus fort pour se redresser
    if (!crouching) Fy += CFG.heightK * CFG.sagBoost * Math.max(0, hDes - 0.08 - hCom);
    if (this.jumpT > 0 && !crouching) Fy = mTot * g * (1 + CFG.jumpPush);   // ...puis les jambes poussent
    // Horizontal : suivre la vitesse voulue + ramener le CdM au-dessus des appuis (stratégie de cheville)
    let cx = 0, cz = 0; for (const l of sup) { const f = l.foot.rb.translation(); cx += f.x * l.w; cz += f.z * l.w; }
    let centering = sup.length && !walking ? CFG.centerK : 0;
    if (this.transfer) {
      const of = this.legs.find((l) => l !== this.transfer.leg).foot.rb.translation();
      cx = of.x; cz = of.z; centering = CFG.transferK;
    }
    const kv = this.transfer ? CFG.transferD : walking ? 2.5 : CFG.centerD;
    let Fh = { x: ((this.vDes.x - vH.x) * kv + centering * (cx - com.x)) * this.mass, y: 0, z: ((this.vDes.z - vH.z) * kv + centering * (cz - com.z)) * this.mass };
    // freiner est plus dur qu'accélérer : une fois lancé, il a du mal à s'arrêter
    if (il > 0.1) this.lastWalkT = this.t;
    // freinage lent seulement quand on a lâché les commandes après avoir marché (pas en cas d'emballement)
    const braking = this.t - (this.lastWalkT ?? -9) < CFG.brakeMemory && il < 0.1 && M.vdot(Fh, vH) < 0 && Math.hypot(vH.x, vH.z) < CFG.walkSpeed * 1.3;
    Fh = M.vclampLen(Fh, this.mass * (braking ? CFG.brakeForce : CFG.moveForce * (1 + CFG.sprintLegPush * (this.sprintK || 0))));
    // le bassin ne doit pas partir trop loin devant les appuis : au-delà d'une avance, la poussée faiblit et les jambes rattrapent
    { const vhl = Math.hypot(vH.x, vH.z); let lk = 1;
      if (sup.length && vhl > 1.5) { const ux = vH.x / vhl, uz = vH.z / vhl, lead = (com.x - cx) * ux + (com.z - cz) * uz; this.lead = lead; lk = M.clamp(1 - (lead - CFG.leadMax) / CFG.leadSoft, 0.15, 1); }
      this.leadK = (this.leadK ?? 1) + (lk - (this.leadK ?? 1)) * Math.min(1, dt * 12);
      if (this.leadK < 1 && vhl > 0.5) { const ux = vH.x / vhl, uz = vH.z / vhl, al = Fh.x * ux + Fh.z * uz; if (al > 0) { Fh.x -= ux * al * (1 - this.leadK); Fh.z -= uz * al * (1 - this.leadK); } } }
    const F = { x: Fh.x, y: Math.max(0, Fy), z: Fh.z };

    // ---------- Tronc tenu par les hanches d'appui (SIMBICON) ----------
    // torsion du buste : on arme en tournant les épaules, on frappe en les relançant
    let twist = 0;
    for (const a of this.arms) { if (a.phase === 'charge') twist += a.s * CFG.slapTwist * M.smooth(a.c); else if (a.phase === 'strike') twist -= a.s * CFG.slapTwist * 1.2 * a.c * M.smooth(Math.min(1, a.t / a.T)); }
    const striking = this.arms.some((a) => a.phase === 'strike');
    this.twist = (this.twist || 0) + (twist - (this.twist || 0)) * Math.min(1, dt * (striking ? 30 : 10));
    const qHt = M.qaxis(0, 1, 0, this.heading + this.twist * (1 - CFG.spineTwistShare));
    const lean = CFG.leanNoise * (dLeg + dUp) * 0.5;
    // penché vers l'avant selon la vitesse voulue, et encore plus en sprint (c'est ce qui fait accélérer)
    // course : légère inclinaison selon la vitesse ; SPRINT : tout le corps bascule vers l'avant (c'est ce qui lance la course)
    const vdl = Math.hypot(this.vDes.x, this.vDes.z) || 1;
    const leanA = Math.min(CFG.leanMax, CFG.leanVel * vdl) + CFG.sprintLeanAng * (this.sprintK || 0) * Math.min(1, vdl / 1.5);
    const lvx = { x: this.vDes.x / vdl * leanA, y: 0, z: this.vDes.z / vdl * leanA };
    const lx = lean * this.n.leanX(t) + lvx.x, lz = lean * this.n.leanZ(t) + lvx.z;
    const upDes = vnorm({ x: lx, y: 1, z: lz });
    const qUp = (() => { const ax = M.vcross(UP, upDes), sn = M.vlen(ax); return sn < 1e-6 ? M.qid() : M.qaxis(ax.x / sn, ax.y / sn, ax.z / sn, Math.asin(M.clamp(sn, -1, 1))); })();
    const qTdes = M.qmul(qUp, qHt);
    const eT = M.qlog(M.qmul(qTdes, M.qconj(qT)));
    let tauT = { x: CFG.trunkK * eT.x - CFG.trunkD * wT.x, y: CFG.trunkK * 0.5 * eT.y - CFG.trunkD * 0.5 * wT.y, z: CFG.trunkK * eT.z - CFG.trunkD * wT.z };
    tauT = M.vclampLen(tauT, CFG.trunkMax);

    // ---------- Tenue droite demandée (musicien qui joue debout) : le buste est ramené vers la verticale ----------
    if (this.input.upright) { const ch = this.parts.chest.rb, qc = ch.rotation(), up = M.qrot(qc, UP), w = ch.angvel(), k = this.input.upright;
      const ax = M.vcross(up, UP), mus = this.muscle ?? 1;
      ch.applyTorqueImpulse(M.vscale(M.vclampLen({ x: 420 * ax.x - 45 * w.x, y: 0, z: 420 * ax.z - 45 * w.z }, 380 * mus * k), dt), true); }
    // ---------- Pieds trop serrés ou corps décalé des appuis (en se levant d'une chaise...) : un petit pas pour se recaler ----------
    if (this.t < (this.fixStanceUntil || 0) && !this.kick && !this.legs.some((l) => l.swing) && this.legs.every((l) => l.contact) && Math.hypot(this.vDes.x, this.vDes.z) < 0.2 && this.t - (this._fixT || 0) > 0.9 && this.stateTime > 0.4 && this.t - (this.lastImpact?.t ?? -9) > 2 && !(this.ctrlLoss > 0.05)) {
      const fa = this.legs[0].foot.rb.translation(), fb = this.legs[1].foot.rb.translation(), rx = Math.cos(this.heading), rz = -Math.sin(this.heading);
      const lat = Math.abs((fa.x - fb.x) * rx + (fa.z - fb.z) * rz), cx = (fa.x + fb.x) / 2 - com.x, cz = (fa.z + fb.z) / 2 - com.z;
      if (lat < CFG.stanceMinWidth || Math.hypot(cx, cz) > CFG.stanceMaxOffset) { this._fixT = this.t; const lg = this.legs[0].loadS < this.legs[1].loadS ? this.legs[0] : this.legs[1]; this.startSwing(lg); if (lg.swing) lg.swing.fix = true; }
    }
    // ---------- Coup de pied / coup de genou ----------
    this.updateKick(dt, fwd);
    // ---------- Jambes ----------
    let tauSwing = { x: 0, y: 0, z: 0 };
    for (const leg of this.legs) {
      const hipW = this.jointWorld(leg.hip);
      if (this.kick && leg === this.kick.leg) { this.stepKickLeg(leg, hipW, qT, qH, fwd, dt, groundY); continue; }
      if (leg.swing) {
        // Jambe en l'air : suit une trajectoire vers la cible de pas (cible mise à jour en continu)
        const sw = leg.swing; if (!sw.gait) sw.t += dt;
        // jambe censée partir mais qui porte encore le corps : on annule le pas (elle redevient jambe d'appui)
        if (!sw.gait && sw.t / sw.T < 0.45 && leg.loadS > this.mass * g * CFG.swingAbortLoad) { leg.swing = null; this.dsTimer = 0; this.aborts = (this.aborts || 0) + 1; continue; }
        const u = M.clamp(sw.t / sw.T, 0, 1);
        const tgt = this.stepTarget(leg, com, vH, Tc, fwd, right, fp);
        sw.target = tgt;
        // hauteur du sol là où le pied va se poser (marches, palier) : le pied monte ou descend en chemin
        if (sw.gTt === undefined || this.t - sw.gTt > 0.03) { const rT = this.rayN({ x: tgt.x, y: hipW.y, z: tgt.z }, 2.2); let gT = rT ? hipW.y - rT.toi : groundY; sw.gN = rT ? rT.n : null; if (Math.abs(gT - groundY) > 0.38) { gT = groundY; sw.gN = null; } sw.gT = gT; sw.gTt = this.t;
          // relief SUR LE CHEMIN du pied (bosse, rebord, pente qui monte) : le sol le plus haut entre le pied et la cible
          if (this.terrainLoads || CFG.pathClear) { const fq = leg.foot.rb.translation(); let gP = Math.max(groundY, gT);
            for (const k of [0.35, 0.7]) { const r2 = this.rayN({ x: M.lerp(fq.x, tgt.x, k), y: hipW.y, z: M.lerp(fq.z, tgt.z, k) }, 2.2); if (r2) { const g2 = hipW.y - r2.toi; if (g2 - groundY < 0.45) gP = Math.max(gP, g2); } }
            sw.gP = gP; } else sw.gP = null; }
        // (pointe relevée au milieu du pas sur un sol naturel : elle n'accroche pas le relief)
        const qFs = this.terrainLoads ? M.qmul(this.footQ(qH, sw.gN), M.qaxis(1, 0, 0, -CFG.toeLift * Math.sin(Math.PI * M.clamp(sw.t / sw.T, 0, 1)))) : this.footQ(qH, sw.gN);
        const gyS = M.lerp(groundY, sw.gT, M.smooth(Math.min(1, u / 0.7))), climb = Math.max(0, sw.gT - groundY, (sw.gP ?? -9) - groundY);
        // hauteur du pas adaptée à la pente (on monte : genou plus haut ; on descend : un peu aussi, le pied ne racle pas)
        const slopeLift = this.terrainLoads ? CFG.slopeLift * Math.min(0.45, Math.abs(this.upSlope ?? 0)) : 0;
        // plancher de trajectoire : au milieu du pas, le pied passe au-dessus du relief rencontré, avec une marge
        const floorP = sw.gP != null ? sw.gP + 0.08 + CFG.swingClear * Math.sin(Math.PI * M.clamp((u - 0.1) / 0.75, 0, 1)) : -9;
        const e = M.smooth(u / 0.8);
        // trajectoire exprimée par rapport à la HANCHE (sinon, en course, le départ "reste au sol derrière" et la jambe traîne)
        if (!sw.startRel) sw.startRel = { x: sw.start.x - hipW.x, z: sw.start.z - hipW.z };
        const sx = hipW.x + sw.startRel.x, sz = hipW.z + sw.startRel.z;
        // (Bézier : en course rapide, le pied passe haut sous la hanche - genou levé - avant d'aller chercher l'appui devant)
        const sK = Math.min(1, Math.max(0, (Math.hypot(vH.x, vH.z) - 1.5) / 2.5));
        if (sK > 0.05) {
          const ub = M.smooth(Math.min(1, u / 0.9)), cx = hipW.x + vH.x * 0.02, cz = hipW.z + vH.z * 0.02;
          const bx = (1 - ub) * (1 - ub) * sx + 2 * ub * (1 - ub) * cx + ub * ub * tgt.x;
          const bz = (1 - ub) * (1 - ub) * sz + 2 * ub * (1 - ub) * cz + ub * ub * tgt.z;
          const by = Math.max(floorP, gyS + 0.08 + (CFG.stepHeight + CFG.sprintKnee * sK + climb * 0.6 + slopeLift) * Math.sin(Math.PI * Math.min(u, 0.85) / 0.85));
          const ikS = legIK(hipW, { x: bx, y: by, z: bz }, fwd);
          // (en course, l'élan de la jambe qui revient devant est équilibré par l'autre jambe et les bras : on ne le renvoie
          // pas entièrement sur le bassin, sinon chaque foulée freine le corps)
          const reactS = CFG.steerReact * (1 - CFG.sprintSwingReact * sK);
          this.steer(leg.hip, this.clampTwistWorld(ikS.q, qT, TWIST.hip * 0.8), dt, 1, CFG.swingMaxW * (1 + 0.6 * sK), CFG.swingTau, CFG.steerMaxTorque, reactS);
          this.steer(leg.knee, M.qmul(ikS.q, M.qaxis(1, 0, 0, ikS.k)), dt, 1, CFG.swingMaxW * (1 + 0.6 * sK), CFG.swingTau, CFG.steerMaxTorque, reactS);
          this.steer(leg.ankle, qFs, dt, 0.5);
          sw.sprintPath = true;
        } else sw.sprintPath = false;
        const ank = { x: M.lerp(sx, tgt.x, e), y: Math.max(floorP, gyS + 0.08 + (CFG.stepHeight * (1 + 1.2 * (this.sprintK || 0)) + climb * 0.6 + slopeLift) * Math.sin(Math.PI * Math.min(u, 0.85) / 0.85) - 0.015 * M.smooth((u - 0.8) / 0.2)), z: M.lerp(sz, tgt.z, e) };
        if (!sw.sprintPath) {
          const ik = legIK(hipW, ank, fwd);
          // Jambe en l'air : pilotée en vitesse (stable même très raide), elle reste un corps physique
          this.steer(leg.hip, this.clampTwistWorld(ik.q, qT, TWIST.hip * 0.8), dt);
          this.steer(leg.knee, M.qmul(ik.q, M.qaxis(1, 0, 0, ik.k)), dt);
          this.steer(leg.ankle, qFs, dt, 0.5);
        }
        // Fin du pas : contact après la moitié, ou temps dépassé
        const fpS = leg.foot.rb.translation(), spdS = Math.hypot(vH.x, vH.z);
        const ahead = spdS < 0.5 || ((fpS.x - hipW.x) * vH.x + (fpS.z - hipW.z) * vH.z) / spdS > -(CFG.landBehind + CFG.landBehindV * Math.max(0, spdS - 2));
        const minU = 0.6 + CFG.sprintMinU * (this.sprintK || 0);   // en sprint, le pied finit son geste avant de se poser
        if (!sw.gait && ((u > minU && ahead && (leg.contact || leg.loadS > this.mass * g * 0.15)) || sw.t > sw.T * 1.6)) { leg.swing = null; this.lastSwing = this.legs.indexOf(leg); this.dsTimer = 0; this.lastStepEnd = this.t; }
      }
    }
    // Pied d'appui ancré : il ne glisse pas tant que le sol peut le retenir (frottement statique, borné par la charge)
    for (const leg of this.legs) {
      if (leg.swing || !leg.contact || (this.kick && leg === this.kick.leg)) { leg.anchor = null; continue; }
      const fb = leg.foot.rb, fpos = fb.translation(), fv = fb.linvel();
      // fin d'appui (pied derrière la hanche) : on relâche, le pied doit pouvoir rouler et décoller
      { const sp = Math.hypot(vH.x, vH.z), hp = this.jointWorld(leg.hip);
        if (sp > 0.4 && -((fpos.x - hp.x) * vH.x + (fpos.z - hp.z) * vH.z) / sp > CFG.footLockBehind) { leg.anchor = null; continue; } }
      if (!leg.anchor) leg.anchor = { x: fpos.x, z: fpos.z };
      const ex = leg.anchor.x - fpos.x, ez = leg.anchor.z - fpos.z;
      // trop loin de l'ancre (vraie glissade) : on ré-ancre
      if (Math.hypot(ex, ez) > 0.08) { leg.anchor = { x: fpos.x, z: fpos.z }; continue; }
      const mEff = leg.foot.mass + leg.shin.mass * 0.5;
      let J = { x: (ex * CFG.footLockK - fv.x) * mEff, z: (ez * CFG.footLockK - fv.z) * mEff };
      // (une partie du poids peut être tenue par l'aide au contrôle : on garde une adhérence minimale)
      // (pleine adhérence à l'arrêt et en marche lente ; en course, on laisse le pied rouler et décoller naturellement)
      const gripK = M.clamp(1 - (Math.hypot(vH.x, vH.z) - CFG.footLockSpeed) / 0.8, 0, 1);
      const Jmax = CFG.footGrip * gripK * Math.max(leg.loadS, CFG.footMinLoad * this.mass * g * (this.ctrl || 0)) * dt;
      const jl = Math.hypot(J.x, J.z); if (jl > Jmax) J = { x: J.x * Jmax / jl, z: J.z * Jmax / jl };
      fb.applyImpulse({ x: J.x, y: 0, z: J.z }, true);
    }
    for (const leg of this.legs) {
      if (leg.swing || (this.kick && leg === this.kick.leg)) continue;
      const hipW = this.jointWorld(leg.hip), kneeW = this.jointWorld(leg.knee), ankW = this.jointWorld(leg.ankle);
      const sgain = leg.strength * (0.45 + 0.55 * (this.muscle ?? 1));
      // Posture : genou légèrement fléchi (faible), cheville vers pied à plat
      const kTarget = CFG.kneeBend * (1 - 0.5 * (this.sprintK || 0)) + (crouching ? 1.4 : 0) + (leg.buckle > 0 ? 0.6 : 0);   // la faiblesse réduit la force sans plier activement le genou (sauf un vrai lâcher)
      this.applyJoint(leg.knee, this.pd(leg.knee, M.qaxis(1, 0, 0, kTarget), dt, sgain, JOINTS.kneeStance), dt);
      if (!leg.contact) {
        // pied d'appui décollé (ex. pendant un saut) : on garde la jambe sous la hanche
        const ik = legIK(hipW, { x: hipW.x, y: hipW.y - 0.8, z: hipW.z }, fwd);
        this.applyJoint(leg.hip, this.pd(leg.hip, ik.q, dt, 0.6, JOINTS.hip, true), dt);
        this.applyJoint(leg.ankle, this.pd(leg.ankle, qH, dt, 0.6, JOINTS.ankle, true), dt);
        continue;
      }
      this.applyJoint(leg.ankle, this.pd(leg.ankle, this.footQ(qH, leg.gn), dt, 0.4, JOINTS.ankle, true), dt);
      // Jambe posée peu chargée : la hanche la maintient en place (sinon elle part en vrille)
      const hold = 1 - Math.min(1, leg.w * 2.2);
      if (hold > 0.02) {
        const ik = legIK(hipW, ankW, fwd);
        this.applyJoint(leg.hip, this.pd(leg.hip, ik.q, dt, hold * 0.6, JOINTS.hip, true, 0.15), dt);
      }
      if (leg.w <= 0) continue;
      // 1) Force virtuelle -> couples de cheville et genou (J^T) : la jambe POUSSE sa hanche vers le haut
      const Fi = M.vscale(F, leg.w * sgain);
      leg.dbgFy = Fi.y; leg.dbgAxisY = M.vsub(hipW, ankW).y;
      // La jambe pousse le long de la ligne cheville -> hanche (comme un vérin) : pas de couple de cheville
      // nécessaire, donc pas de glissement parasite du pied. Composante verticale = part du poids.
      const axis = M.vsub(hipW, ankW);
      // poussée le long de la jambe, mais sa composante horizontale est plafonnée (sinon une jambe très inclinée
      // propulse le corps et la marche s'emballe)
      let Fleg = M.vscale(axis, Math.max(Fi.y, 0) / Math.max(axis.y, 0.3));
      // (en sprint : la poussée vers l'avant est libérée, le freinage à la pose du pied est limité - on "roule" sur l'appui)
      const brakingL = Fleg.x * vH.x + Fleg.z * vH.z < 0;
      const fhl = Math.hypot(Fleg.x, Fleg.z), fhMax = Fleg.y * (brakingL ? CFG.legPushTan * (1 - CFG.sprintNoBrake * (this.sprintK || 0)) : CFG.legPushTan + CFG.sprintPushTan * (this.sprintK || 0));
      if (fhl > fhMax) { Fleg = { x: Fleg.x * fhMax / fhl, y: Fleg.y, z: Fleg.z * fhMax / fhl }; }
      const tK = M.vcross(M.vsub(hipW, kneeW), Fleg);
      // + petit couple de cheville (dans les limites du pied) pour l'équilibre fin
      let tA = M.vcross(M.vsub(hipW, ankW), M.vscale(Fh, leg.w * sgain * CFG.ankleHoriz));
      const qF = leg.foot.rb.rotation(), tAl = M.qrot(M.qconj(qF), tA), fy = Math.max(Math.min(Fi.y, leg.loadS), 0) * CFG.ankleShare;
      tA = M.qrot(qF, { x: M.clamp(tAl.x, -fy * FOOT_HALF, fy * FOOT_HALF), y: 0, z: M.clamp(tAl.z, -fy * 0.05, fy * 0.05) });
      this.applyJoint(leg.ankle, M.vscale(tA, -1), dt);
      this.applyJoint(leg.knee, M.vscale(tK, -1), dt);
      // 2) SIMBICON : la hanche d'appui tient le tronc (et compense la jambe en l'air)
      const tauHip = M.vscale(M.vadd(tauT, M.vscale(M.vclampLen(tauSwing, 300), CFG.swingComp)), -leg.w);

      // pas plus que ce que le pied peut transmettre au sol sans glisser
      // lacet (rotation du pied) : le pied ne peut transmettre qu'un petit couple vertical
      const ld = Math.max(leg.loadS, 0);
      const yawMax = 5 + 0.05 * ld, tyaw = M.clamp(M.vdot(tauHip, UP), -yawMax, yawMax);
      const th = M.vadd(M.vsub(tauHip, M.vscale(UP, M.vdot(tauHip, UP))), M.vscale(UP, tyaw));
      this.applyJoint(leg.hip, M.vclampLen(th, 30 + CFG.hipGrip * ld), dt);
    }

    // Aide à l'équilibre ("ressort de racine faible", cf. Dynamo) : ne PORTE PAS le poids,
    // elle aide seulement à garder le tronc droit et à déplacer le bassin au-dessus du pied d'appui.
    // Assez faible pour qu'une vraie poussée ou un genou qui lâche fasse tomber.
    const assist = Math.min(1.5, CFG.assist + Math.min(1, this.assistT) * 0.5) * (sup.length ? 1 : 0.3);
    if (assist > 0) {
      const ax = M.vcross(upT, upDes);
      trunk.applyTorqueImpulse(M.vscale(M.vclampLen({ x: 900 * ax.x - 90 * wT.x, y: 0, z: 900 * ax.z - 90 * wT.z }, 400), assist * dt), true);
      // composante horizontale : la part de Fh que les chevilles (pied trop étroit) n'ont pas pu donner
      // emballement (beaucoup plus vite que voulu) : l'aide freine plus fort
      const over = Math.max(0, Math.hypot(vH.x, vH.z) - Math.max(Math.hypot(this.vDes.x, this.vDes.z), 0.3) * 1.5);
      const Fx = M.vclampLen({ x: Fh.x, y: 0, z: Fh.z }, this.mass * (braking ? Math.min(CFG.assistPush, CFG.brakeForce) : CFG.assistPush) * (1 + 2 * Math.min(1, over)));
      // lacet : le tronc suit le cap sans tourner sur lui-même
      const ft = M.qrot(qT, { x: 0, y: 0, z: 1 }); let dy = this.heading + (this.twist || 0) * (1 - CFG.spineTwistShare) - Math.atan2(ft.x, ft.z); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      trunk.applyTorqueImpulse({ x: 0, y: M.clamp(CFG.yawK * dy - CFG.yawD * wT.y, -120, 120) * assist * dt, z: 0 }, true);
      trunk.applyImpulse(M.vscale(Fx, assist * dt), true);
      // secours : si les jambes s'effondrent alors qu'on est debout, petite aide verticale (n'agit qu'en dessous de la hauteur normale)
      const deficit = this.comRest - CFG.crouch - 0.08 - hCom;
      if (deficit > 0 && this.jumpT <= 0 && sup.length) { const Fy = Math.min(this.mass * g * CFG.rescueLift, deficit * this.mass * 40 - vcom.y * this.mass * 4) * assist; trunk.applyImpulse({ x: 0, y: Fy * dt, z: 0 }, true); this.dbgRescue = (this.dbgRescue || 0) + Fy * dt; }
    }

    // ---------- Contrôle "arcade" ----------
    // Le joueur doit SENTIR qu'il pilote : un gyroscope maintient le buste droit et le bassin suit la vitesse voulue.
    // Il s'efface quand on est sonné (baffe, impact) et quand on penche trop : c'est là que le ragdoll reprend la main.
    this.ctrlLoss = Math.max(0, (this.ctrlLoss || 0) - dt);
    const tiltFade = 1 - M.clamp((tilt - CFG.ctrlTiltFade) / 20, 0, 1);
    // bousculé (vitesse très différente de celle voulue, sans l'avoir demandé) : on lâche aussi le contrôle
    // (pas pendant nos propres attaques : l'élan d'un coup ou d'une poussée qui touche n'est pas une bousculade)
    const ownAttack = this.shove || this.arms.some((a) => a.phase === 'strike' || (a.phase === 'recover' && a.t < 0.3));
    const shoved = ownAttack ? 0 : M.clamp((Math.hypot(vH.x - this.vDes.x, vH.z - this.vDes.z) - CFG.ctrlShoveTol) / CFG.ctrlShoveTol, 0, 1);
    if (shoved > 0.5) this.ctrlLoss = Math.max(this.ctrlLoss || 0, 0.3 * shoved);
    // bloqué ou bousculé : la vitesse voulue "accepte" la vitesse réelle (sinon on lutte indéfiniment contre un mur)
    if (shoved > 0) { const k = Math.min(1, dt * 10) * shoved; this.vDes.x += (vH.x - this.vDes.x) * k; this.vDes.z += (vH.z - this.vDes.z) * k; }
    const ctrl = CFG.control * (1 - CFG.drunkCtrlLoss * M.clamp((d - 0.6) / 1.2, 0, 1)) * Math.pow(this.muscle ?? 1, CFG.muscleCtrlPow) * tiltFade * (1 - shoved) * (1 - Math.min(1, this.ctrlLoss / 0.4)) * (sup.length ? 1 : 0.35) * (1 - 0.5 * Math.min(1, (this.stunT || 0)));
    this.ctrl = ctrl;
    if (ctrl > 0 && this.jumpT <= 0) {
      const ax = M.vcross(upT, upDes);
      trunk.applyTorqueImpulse(M.vscale(M.vclampLen({ x: CFG.ctrlUpK * ax.x - CFG.ctrlUpD * wT.x, y: 0, z: CFG.ctrlUpK * ax.z - CFG.ctrlUpD * wT.z }, CFG.ctrlUpMax), ctrl * dt), true);
      const ft = M.qrot(qT, { x: 0, y: 0, z: 1 }); let dy = this.heading + (this.twist || 0) * (1 - CFG.spineTwistShare) - Math.atan2(ft.x, ft.z); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      trunk.applyTorqueImpulse({ x: 0, y: M.clamp(CFG.ctrlYawK * dy - CFG.ctrlYawD * wT.y, -400, 400) * ctrl * dt, z: 0 }, true);
      const mT = this.mass + this.heldMass();
      const lv2 = this.lungeV || 0, lfx = Math.sin(this.heading) * lv2, lfz = Math.cos(this.heading) * lv2;
      const kvC = CFG.ctrlVelK * (1 - (1 - CFG.sprintCtrlV) * (this.sprintK || 0));
      const Fv = M.vclampLen({ x: (this.vDes.x + lfx - vH.x) * kvC * mT, y: 0, z: (this.vDes.z + lfz - vH.z) * kvC * mT }, mT * CFG.ctrlAccel);
      { const vhl = Math.hypot(vH.x, vH.z); if ((this.leadK ?? 1) < 1 && vhl > 0.5) { const ux = vH.x / vhl, uz = vH.z / vhl, al = Fv.x * ux + Fv.z * uz; if (al > 0) { Fv.x -= ux * al * (1 - this.leadK); Fv.z -= uz * al * (1 - this.leadK); } } }
      trunk.applyImpulse(M.vscale(Fv, ctrl * dt), true);
      // les jambes portent, mais on les aide à tenir la hauteur (sinon elles plient sous la vitesse)
      // seulement en dessous d'une marge : au repos et en marche, ce sont les jambes qui portent tout le poids
      const def = hDes - hCom - (this.onSlope ? 0 : CFG.ctrlLiftMargin);
      if (def > 0) { const Fy = M.clamp(def * mT * 60 - vcom.y * mT * 6, 0, mT * g * CFG.ctrlLift * (this.onSlope ? 1.4 : 1)) * ctrl; trunk.applyImpulse({ x: 0, y: Fy * dt, z: 0 }, true); this.dbgLift = (this.dbgLift || 0) + Fy * dt; }
    }

    this.debug = { tilt, h: hCom, speed: Math.hypot(vH.x, vH.z), cp, cpOut, F, ctrl };
  }

  // ---------- Haut du corps : poussée à deux mains, objet lourd porté à deux mains, ou bras indépendants ----------
  stepUpper(dt, ctx) {
    const { fallen } = ctx;
    const canAct = this.state === STATE.STAND || this.state === STATE.AIR;
    const inp = this.input;
    // (ivre : le bras obéit en retard - l'ordre "frapper" arrive après un délai qui grandit avec l'ivresse)
    // chaque appui compte : un compteur d'appuis (attackSeq) ne perd jamais un tap très bref entre deux pas de simulation
    const atk = !!(this.atkLagged ?? inp.attack), seq = (this.seqLagged ?? inp.attackSeq) | 0;
    const seqN = this._seqPrev !== undefined ? Math.max(0, Math.min(4, seq - this._seqPrev)) : 0, seqDown = seqN > 0; this._seqPrev = seq;
    const atkDown = (inp.attackSeq !== undefined ? seqDown : atk && !this._atkPrev); this._atkPrev = atk;
    if (!atk) this._atkUsed = false;   // un clic qui a servi à boire ne lance pas le verre en même temps
    const press = this._press = { L: !!inp.slapL, R: !!inp.slapR };   // (commande directe d'un bras : tests / ancien mode)
    const anyHold = this.arms.some((a) => a.hold);
    if (this.shove && (!canAct || fallen)) this.shove = null;
    // Poussée : en sprint, l'attaque devient une poussée à deux mains (ou commande dédiée)
    const v = this.parts.trunk.rb.linvel(), spd = Math.hypot(v.x, v.z);
    const sprintFast = (this.sprintK || 0) > 0.5 && spd > CFG.shoveSpeed;
    const armsFree = this.arms.every((a) => a.phase === 'idle' || (a.phase === 'charge' && a.t < 0.3));
    if (!this.shove && canAct && !this.carry && !anyHold && armsFree && (inp.push || (press.L && press.R) || (atkDown && sprintFast))) {
      for (const a of this.arms) { if (a.phase === 'charge') this.energy += a.c * CFG.slapCost; a.phase = 'push'; a.t = 0; a.c = 0; a.hit = false; }
      this.shove = { phase: 'charge', t: 0, c: 0, hit: false }; this.punchArm = null;
    }
    if (this.shove) { this.stepPush(dt, ctx, !!inp.push || (press.L && press.R) || atk); return; }
    if (this.carry) { this.stepCarry(dt, ctx, atk || press.L || press.R); return; }
    if (this.drag) { this.stepDrag(dt, ctx, atk); return; }
    // Attaque (commande unique) : lancer si une main tient un objet, sinon coup de poing.
    // Le poing engagé est choisi par le corps (rotation et inclinaison du buste), pas par le joueur.
    const holdArm = this.arms.find((a) => a.hold && a.phase !== 'drink');
    if (atk && holdArm) {
      const drinkable = holdArm.hold.obj.full && (holdArm.hold.obj.kind === 'verre' || holdArm.hold.obj.kind === 'bouteille');
      // verre plein : le clic fait boire ; verre vide (ou autre objet) : le clic le lance
      if (drinkable) { if (atkDown && !this.autoDrink) this.autoDrink = holdArm; this._atkUsed = true; }
      else if (!this._atkUsed) press[holdArm.side] = true;
    } else if (!holdArm) {
      // Coup de poing : chaque appui est mis en file (quelques dixièmes de seconde) et part dès qu'un poing est libre.
      // Enchaînement : pendant qu'un poing frappe ou revient, l'autre peut déjà partir (un-deux).
      // (deux taps plus rapprochés qu'une image comptent pour deux coups)
      if (atkDown) { this.punchQ = this.t + CFG.punchBuffer; this.punchQn = Math.min(3, (this.punchQ > this.t ? this.punchQn || 0 : 0) + (inp.attackSeq !== undefined ? seqN : 1)); }
      const free = (a) => a.phase === 'idle' || (a.phase === 'recover' && a.t > CFG.punchRecoverMin);
      if (!canAct) { this.punchArm = null; this.punchQ = 0; this.punchQn = 0; }
      if (this.punchQ > this.t && !this.punchArm && canAct
        && this.arms.every((a) => a.phase !== 'charge' && a.phase !== 'drink' && !(a.phase === 'strike' && a.t < a.T * CFG.punchChainAt))) {
        let a = this.chooseFist(); if (!free(a)) a = this.arms.find((x) => x !== a && free(x));
        if (a) { this.punchArm = a; this.punchQn = Math.max(0, (this.punchQn || 1) - 1); if (!this.punchQn) this.punchQ = 0; else this.punchQ = this.t + CFG.punchBuffer; if (a.phase === 'recover') { a.phase = 'idle'; a.t = 1; } }
      }
      // le poing choisi est tenu au moins un instant (un tap très court donne quand même un vrai coup) ; tenir = charger
      const P = this.punchArm;
      if (P) press[P.side] = atk || P.phase === 'idle' || (P.phase === 'charge' && P.t < CFG.punchMinHold);
    } else this.punchQ = 0;
    if (this.punchArm && this.punchArm.phase !== 'idle' && this.punchArm.phase !== 'charge') this.punchArm = null;
    for (const arm of this.arms) this.stepArm(arm, dt, ctx);
  }

  fistPreview() { this._previewOnly = true; const r = this.chooseFist(); this._previewOnly = false; return r; }
  // Quel poing part ? Celui que le corps a "armé" : buste tourné de son côté, poids sur ce côté,
  // ou rotation en cours dans le sens qui le lance. Sinon, on alterne (gauche-droite).
  chooseFist() {
    const qC = this.parts.chest.rb.rotation(), fc = M.qrot(qC, { x: 0, y: 0, z: 1 }), upC = M.qrot(qC, UP);
    let rel = this.heading - Math.atan2(fc.x, fc.z); rel = Math.atan2(Math.sin(rel), Math.cos(rel));   // >0 : buste tourné vers la droite
    const right = { x: -Math.cos(this.heading), y: 0, z: Math.sin(this.heading) };
    const leanR = M.vdot(upC, right);                                   // >0 : penché à droite
    const yawRate = this.parts.trunk.rb.angvel().y;                     // >0 : on tourne vers la gauche (le bras droit part)
    const v = this.parts.trunk.rb.linvel(), latR = v.x * right.x + v.z * right.z;
    const S = CFG.fistTwistK * rel + CFG.fistLeanK * leanR + CFG.fistTurnK * yawRate - CFG.fistStepK * latR;
    if (this._previewOnly) return Math.abs(S) < CFG.fistDead ? (this.lastFist === 'R' ? 'L' : 'R') : S > 0 ? 'R' : 'L';
    let side;
    if (Math.abs(S) < CFG.fistDead) side = this.lastFist === 'R' ? 'L' : 'R';
    else side = S > 0 ? 'R' : 'L';
    this.lastFist = side; this.fistInfo = { S, side, rel, leanR, yawRate, t: this.t };
    return this.arms.find((a) => a.side === side);
  }

  // repère "cap" (horizontal) : les gestes ne dépendent pas de l'inclinaison du buste
  qHead() { return M.qaxis(0, 1, 0, this.heading + (this.twist || 0)); }
  // tourne doucement vers un cap voulu (aide à la visée)
  turnToward(yaw, rate, dt) { let dh = yaw - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.heading += M.clamp(dh, -rate * dt, rate * dt); }
  foeYaw() { if (!this.foe) return null; const me = this.parts.chest.rb.translation(); return Math.atan2(this.foe.chest.x - me.x, this.foe.chest.z - me.z); }
  angTo(yaw) { let dh = yaw - this.heading; return Math.abs(Math.atan2(Math.sin(dh), Math.cos(dh))); }

  stepPush(dt, ctx, held) {
    const P = this.shove; P.t += dt;
    if (P.phase === 'charge') {
      // (en pleine course, arrivé sur l'adversaire : les bras partent d'eux-mêmes, même bouton maintenu - sinon on le percute
      //  sans pousser et tout l'élan est perdu ; c'est ce que faisaient les IA en tapant le bouton au bon moment)
      const vT = this.parts.trunk.rb.linvel(), runIn = Math.hypot(vT.x, vT.z) > CFG.shoveSpeed && this.foe && this.foe.dist < 1.3 && P.t > 0.04;
      if (held && !runIn) { const dc = Math.min(dt / CFG.pushChargeTime, 1 - P.c, this.energy / CFG.pushCost); if (dc > 0) { P.c += dc; this.energy -= dc * CFG.pushCost; } }
      else { P.phase = 'strike'; P.t = 0; P.c = Math.max(P.c, 0.2); }
      // aide à la visée : on se tourne vers l'adversaire proche
      const fy = this.foeYaw(); if (this.input.aimYaw == null && fy !== null && this.foe.dist < 2.5 && this.angTo(fy) < 1.0) this.turnToward(fy, 3, dt);
    } else if (P.phase === 'strike' && (P.hit || P.t > CFG.pushTime + 0.12)) { P.phase = 'recover'; P.t = 0; }
    else if (P.phase === 'recover' && P.t > 0.3) { this.shove = null; for (const a of this.arms) { a.phase = 'idle'; a.t = 0; } return; }
    for (const a of this.arms) a.phase = P.phase === 'strike' ? 'push' : 'pushc';
    const qH = this.qHead();
    for (const arm of this.arms) {
      const sd = arm.s;
      let dir, elbow, speed;
      if (P.phase === 'charge') { const k = M.smooth(Math.min(1, P.t / 0.2)); dir = vnorm({ x: sd * 0.45, y: -0.35 - 0.2 * (1 - k), z: 0.35 - 0.25 * P.c }); elbow = 2.0; speed = 9; }
      else if (P.phase === 'strike') { dir = vnorm({ x: sd * 0.17, y: -0.08, z: 1 }); elbow = 0.05; speed = CFG.slapSpeedMin + 8 * P.c; }
      else { dir = vnorm({ x: sd * 0.3, y: -0.6, z: 0.6 }); elbow = 0.8; speed = 5; }
      this.steerArm(arm, dir, elbow, speed, qH, dt, P.phase === 'strike' ? 1 + P.c : 0.6, 0.3);
    }
    // tout le corps se jette dans la poussée
    if (P.phase === 'strike' && P.t < CFG.pushTime) {
      const fw = M.qrot(qH, { x: 0, y: 0, z: 1 });
      this.parts.trunk.rb.applyImpulse(M.vscale({ x: fw.x, y: 0, z: fw.z }, this.mass * CFG.pushLunge * (0.4 + 0.6 * P.c) * dt), true);
    }
  }

  // Objet lourd tenu à deux mains : il est fixé devant la poitrine (stable), les mains vont sur ses côtés.
  // Clic maintenu = on le monte au-dessus de la tête (charge), un coup de souris oriente le lancer, relâcher = lancer.
  stepCarry(dt, { fallen, qT }, held) {
    const C = this.carry, inp = this.input;
    C.t += dt;
    const canAct = this.state === STATE.STAND || this.state === STATE.AIR;
    if (C.phase === 'lift') { held = false; }
    if (C.phase === 'hold' && held && canAct) { C.phase = 'charge'; C.t = 0; C.c = 0; C.aimYaw = null; }
    if (C.phase === 'charge') {
      if (!canAct) { C.phase = 'hold'; C.t = 0; }
      else if (held) {
        const dc = Math.min(dt / CFG.throw2ChargeTime, 1 - C.c, this.energy / CFG.throw2Cost); if (dc > 0) { C.c += dc; this.energy -= dc * CFG.throw2Cost; }
        if (inp.aimYaw !== null && inp.aimYaw !== undefined) C.aimYaw = inp.aimYaw;
        // on pivote vers la direction choisie (sinon vers l'adversaire s'il est à peu près devant)
        let y = C.aimYaw; if (y === null) { const fy = this.foeYaw(); if (fy !== null && this.foe.dist < 9 && this.angTo(fy) < 0.8) y = fy; }
        if (y !== null) this.turnToward(y, 4, dt);
        C.yaw = y;
      } else { C.phase = 'throw'; C.t = 0; C.c = Math.max(C.c, 0.25); }
    }
    // position de l'objet (repère du tronc) : devant la poitrine -> au-dessus de la tête -> projeté vers l'avant
    const hold = C.hold0 || { x: 0, y: -0.24, z: 0.5 }, over = { x: 0, y: 0.61, z: -0.05 }, fwdP = { x: 0, y: 0.41, z: 0.55 };
    let tgt = hold;
    if (C.phase === 'charge') tgt = M.vadd(M.vscale(hold, 1 - M.smooth(Math.min(1, C.t / 0.35))), M.vscale(over, M.smooth(Math.min(1, C.t / 0.35))));
    if (C.phase === 'throw') { const u = M.smooth(Math.min(1, C.t / CFG.throw2Time)); tgt = M.vadd(M.vscale(over, 1 - u), M.vscale(fwdP, u)); }
    // l'ancre suit doucement (le solveur déplace l'objet ; la réaction pousse le corps)
    C.anchor = M.vadd(C.anchor, M.vscale(M.vsub(tgt, C.anchor), Math.min(1, dt * (C.phase === 'throw' ? 40 : 14))));
    if (C.joint) C.joint.setAnchor1(C.anchor);
    if (C.phase === 'throw' && C.t >= CFG.throw2Time * 0.8 && !C.released) {
      C.released = true;
      const mk = Math.pow(Math.max(1, C.obj.mass), CFG.throw2MassExp), sp = CFG.throw2Speed * (0.35 + 0.65 * C.c) / mk;
      // visée au réticule : départ = centre de masse réel du meuble à l'instant du lâcher (au-dessus de la tête, en avant)
      const rb = C.obj.rb, from = rb.worldCom ? rb.worldCom() : rb.translation();
      const vel = this.aimedVel(from, sp, CFG.throw2Speed * 1.1 / mk, rb.linearDamping()) || this.throwVel(sp, C.yaw ?? this.heading, CFG.throw2Loft);
      this.releaseReq = { carry: true, vel, c: C.c };
    }
    // bras : chaque main va sur un côté de l'objet
    const o = C.obj, oq = o.rb.rotation(), op = o.rb.translation();
    for (const arm of this.arms) {
      const g = M.vadd(op, M.qrot(oq, C.lat === 'z' ? { x: 0, y: C.gy, z: arm.s * C.gx * (C.sgn || 1) } : { x: arm.s * C.gx * (C.sgn || 1), y: C.gy, z: 0 }));
      const sh = this.jointWorld(arm.shoulder);
      const dl = M.qrot(M.qconj(qT), M.vsub(g, sh)), L = M.vlen(dl);
      arm.phase = 'carry';
      this.armPose(arm, vnorm(dl), M.clamp((0.72 - L) * 4, 0.15, 1.9), qT, dt, fallen ? 0.3 : 3);
    }
  }

  // ---------- Assis (client attablé) ----------
  // Le bassin est relié à l'assise de la chaise par une rotule ; les muscles tiennent le buste droit, les jambes pliées,
  // les pieds au sol. Tout reste physique : une chaise renversée ou un gros choc et le client tombe.
  sitOn(chair, world, R) {
    // on part de la position actuelle du bassin, et l'ancre descend doucement jusqu'à l'assise (on s'assoit)
    // (ancre fixe à la place de l'assise : une chaise de 6 kg ne peut pas porter le client sans s'envoler)
    const cq = chair.rb.rotation(), cp = chair.rb.translation(), tp = this.parts.trunk.rb.translation();
    const seatW = M.vadd(cp, M.qrot(cq, chair.seatTop));
    const start = M.vsub({ x: tp.x, y: tp.y + 0.1, z: tp.z }, seatW);
    // siège « souple » (Chaise musicale) : pas de liaison rigide, le bassin est tenu sur l'assise par une force limitée
    // (le poids du corps repose sur la chaise) : on peut être poussé, délogé, faire basculer la chaise
    let anchorBody = null, j = null;
    if (!chair.softSeat) { anchorBody = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(seatW.x, seatW.y, seatW.z));
      j = world.createImpulseJoint(R.JointData.spherical(start, { x: 0, y: -0.1, z: 0 }), anchorBody, this.parts.trunk.rb, true); j.setContactsEnabled(false); }
    // la chaise ne cogne pas les jambes / le bassin de son occupant
    for (const c of chair.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff & ~this.bit));
    chair.occupant = this;
    // (tabouret de scène : calé tant que le musicien joue dessus)
    if (chair.stage) chair.rb.setBodyType(R.RigidBodyType.Fixed, true);
    this.seat = { chair, joint: j, world, yaw: chair.seatYaw, anchor: start, top: { x: 0, y: 0, z: 0 }, body: anchorBody, seatW, chair0: { ...cp } };
    this.heading = chair.seatYaw; this.setState(STATE.STAND); this.state = 'assis';
  }
  standUp(dislodged = false) {
    const S = this.seat; if (!S) return;
    if (dislodged) { if (S.joint) { S.world.removeImpulseJoint(S.joint, true); S.world.removeRigidBody(S.body); } if (!S.chair.removed) for (const c of S.chair.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff));
      S.chair.occupant = null; this.seat = null; this.fallCause = 'délogé'; this.setState(STATE.FALLEN); this.dislodgedT = this.t; return; }
    if (S.joint) { S.world.removeImpulseJoint(S.joint, true); S.world.removeRigidBody(S.body); }
    if (!S.chair.removed) for (const c of S.chair.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff));
    S.chair.occupant = null; this.seat = null;
    if (S.chair.stage && !S.chair.removed) S.chair.rb.setBodyType(this.R.RigidBodyType.Dynamic, true);
    // on se lève vers l'avant (petite poussée pour se mettre au-dessus des pieds)
    const f = { x: Math.sin(this.heading), z: Math.cos(this.heading) };
    this.parts.trunk.rb.applyImpulse({ x: f.x * this.mass * 0.6, y: this.mass * 1.2, z: f.z * this.mass * 0.6 }, true);
    this.getupFail = false; this.setState(STATE.GETUP); this.stateTime = CFG.getupTime * (this.standUpFrom ?? 0.7);
    this.fixStanceUntil = this.t + 5;   // (en sortant d'une chaise, les pieds sont mal placés : quelques pas pour se recaler)
  }
  stepSeated(dt, d, t) {
    const S = this.seat, trunk = this.parts.trunk.rb;
    S.anchor = M.vadd(S.anchor, M.vscale(M.vsub(S.top, S.anchor), Math.min(1, dt * (S.chair.sitRate || 2.5)))); S.joint?.setAnchor1(S.anchor);
    if (!S.joint) {
      // siège souple : ressort amorti entre le bassin et l'assise (qui bouge avec la chaise), force plafonnée ; le poids passe dans la chaise
      const ch = S.chair.rb, cq = ch.rotation(), seatW = M.vadd(ch.translation(), M.qrot(cq, S.chair.seatTop)), tp = trunk.translation();
      const tgt = M.vadd(seatW, { x: S.anchor.x, y: S.anchor.y + 0.1, z: S.anchor.z }), err = M.vsub(tgt, tp), vr = M.vsub(trunk.linvel(), ch.linvel());
      S.err = M.vlen(err);
      const hold = S.chair.holdForce ?? CFG.seatHoldForce, Fmax = this.input.sit || this.input.holdSeat ? hold * 1.25 : hold;
      let F = { x: err.x * 4200 - vr.x * 420, y: this.mass * 9.81 * 0.75 + err.y * 4200 - vr.y * 420, z: err.z * 4200 - vr.z * 420 };
      F = S.locked ? F : M.vclampLen(F, Fmax);
      trunk.applyImpulse(M.vscale(F, dt), true); ch.applyImpulse({ x: -F.x * dt * 0.35, y: -F.y * dt, z: -F.z * dt * 0.35 }, true);   // (le poids passe dans la chaise, une part des poussées aussi)
      const up = M.qrot(cq, { x: 0, y: 1, z: 0 });
      if (!S.locked && (S.err > (S.chair.ejectErr ?? 0.34) || up.y < (S.chair.vehicle ? -2 : 0.45)) && t - (S.t0 ?? t) > 0.15) { this.standUp(true); return; }
      S.t0 ??= t;
    }
    // (wagonnet : le siège tourne, penche et monte avec le véhicule)
    let qV = null;
    if (S.chair.vehicle) { qV = S.chair.rb.rotation(); const f = M.qrot(qV, { x: 0, y: 0, z: 1 }); S.yaw = Math.atan2(f.x, f.z) + (S.chair.seatYawOff || 0); }
    // tourner le buste (pas le bassin) vers ce qu'on regarde
    let look = S.yaw;
    if (this.input.lookAt) { const tp = trunk.translation(); look = Math.atan2(this.input.lookAt.x - tp.x, this.input.lookAt.z - tp.z); }
    let dl = look - S.yaw; dl = Math.atan2(Math.sin(dl), Math.cos(dl)); dl = M.clamp(dl, -1.2, 1.2);
    this.heading = S.yaw + dl;
    // bassin droit, face à la table
    const qT = trunk.rotation(), qD = qV ? M.qmul(qV, M.qaxis(0, 0, 1, -(this.input.seatLean || 0) * 0.5)) : M.qaxis(0, 1, 0, S.yaw + dl * 0.25), e = M.qlog(M.qmul(qD, M.qconj(qT))), w = trunk.angvel();
    const mus = this.muscle ?? 1;
    trunk.applyTorqueImpulse(M.vscale(M.vclampLen({ x: 900 * e.x - 90 * w.x, y: 300 * e.y - 40 * w.y, z: 900 * e.z - 90 * w.z }, 900 * mus), dt), true);
    // colonne : le haut du corps se tourne vers ce qu'on regarde (+ penché pour boire / encourager)
    const lean = this.input.emote === 'cheer' ? -0.1 : this.input.emote === 'cover' ? 0.35 : 0.08 + 0.05 * Math.sin(t * 0.7);
    this.applyJoint(this.J.chest, this.pd(this.J.chest, M.qmul(M.qmul(M.qaxis(0, 1, 0, dl * 0.65), M.qaxis(1, 0, 0, lean)), M.qaxis(0, 0, 1, -(this.input.seatLean || 0) * 0.7)), dt, 0.9 * mus, { f: 3, z: 0.7, max: JOINTS.spine.max }), dt);
    const neck = this.J.head;
    this.applyJoint(neck, this.pd(neck, M.qmul(M.qaxis(0, 1, 0, dl * 0.3), M.qaxis(1, 0, 0, 0.15 * Math.sin(t * 1.3 + this.index) * (this.input.emote === 'chat' ? 1 : 0.3))), dt, mus), dt);
    // jambes : cuisses horizontales, pieds posés devant la chaise
    const fw = { x: Math.sin(S.yaw), y: 0, z: Math.cos(S.yaw) };
    for (const leg of this.legs) {
      leg.swing = null;
      const hp = this.jointWorld(leg.hip);
      // (à cheval : jambes de part et d'autre du tronc, pieds un peu en avant, sous le ventre)
      const sx = S.chair.straddle ? Math.sign(M.qrot(M.qconj(qV), M.vsub(hp, trunk.translation())).x || leg.s || 1) : 0;
      const ank = S.chair.straddle ? M.vadd(hp, M.qrot(qV, { x: sx * 0.3, y: -0.62, z: 0.12 })) : qV ? M.vadd(hp, M.qrot(qV, { x: 0, y: -0.28, z: 0.45 })) : { x: hp.x + fw.x * 0.42, y: (S.chair0.y || 0) + 0.1, z: hp.z + fw.z * 0.42 };   // (sur une scène : les pieds sur les planches de la scène ; en wagonnet : calés devant)
      const ik = legIK(hp, ank, fw);
      this.steer(leg.hip, ik.q, dt, 0.6, 6, 0.08, 300 * mus, 0);
      this.steer(leg.knee, M.qmul(ik.q, M.qaxis(1, 0, 0, ik.k)), dt, 0.6, 6, 0.08, 200 * mus, 0);
      this.steer(leg.ankle, M.qaxis(0, 1, 0, S.yaw), dt, 0.5, 6, 0.08, 80, 0);
    }
    // bras : gestes (boire, discuter, encourager...)
    for (const arm of this.arms) this.stepArm(arm, dt, { fallen: false, gAll: mus, flail: 0, d, t, qT: this.parts.chest.rb.rotation() });
    // la chaise s'est renversée : on tombe avec
    // chaise cassée (objet lancé, bagarre) : elle n'existe plus, on tombe
    if (S.chair.broken || S.chair.removed) { this.standUp(); this.fallCause = 'chaise cassée'; this.setState(STATE.FALLEN); return; }
    const cq = S.chair.rb.rotation(), cup = 1 - 2 * (cq.x * cq.x + cq.z * cq.z), cpn = S.chair.rb.translation();
    if (S.joint && (cup < 0.6 || Math.hypot(cpn.x - S.chair0.x, cpn.z - S.chair0.z) > 0.3)) {   // chaise renversée ou arrachée
      this.standUp(); this.fallCause = 'chaise renversée'; this.setState(STATE.FALLEN); }
    else if (this.input.standUp) this.standUp();
    this.debug = { tilt: 0, h: 0.6, speed: 0, ctrl: 0 }; this.ctrl = 0;
  }

  // ---------- Suspendu à une barre, une poutre ou un fil (Parcours sur les toits) ----------
  // La main se ferme sur le support : une rotule relie l'avant-bras à un point fixe du support. Le poids tire le corps vers
  // le bas, il se balance (pendule) ; les jambes et le buste qui battent d'avant en arrière entretiennent le balancement.
  // En lâchant, le corps part avec la vitesse qu'il avait : rien n'est ajouté.
  // (from : là où est la main quand elle se ferme ; la prise glisse en un instant jusqu'au support : pas de saut brutal)
  grabBar(arm, point, world, R, from = point) {
    const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(from.x, from.y, from.z));
    const j = world.createImpulseJoint(R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: -0.21, z: 0 }), body, arm.hand.rb, true); j.setContactsEnabled(false);
    if (!this.hang) { this.hang = { grips: [], world, t0: this.t, yaw: this.heading }; this.setState(STATE.AIR); this.state = 'suspendu'; for (const l of this.legs) l.swing = null; }
    this.hang.grips.push({ arm, body, joint: j, point, at: { ...from } });
  }
  releaseBars() {
    const H = this.hang; if (!H) return;
    for (const g of H.grips) { H.world.removeImpulseJoint(g.joint, true); H.world.removeRigidBody(g.body); g.arm.phase = 'idle'; g.arm.t = 0; }
    for (const a of this.arms) if (a.phase === 'carry' && !a.hold) { a.phase = 'idle'; a.t = 0; }
    this.hang = null; this.setState(STATE.AIR); this.airLockT = this.t + 0.15; this.releasedT = this.t;
  }
  stepHang(dt, d, t) {
    const H = this.hang, inp = this.input, trunk = this.parts.trunk.rb, mus = this.muscle ?? 1;
    if (!inp.hang) { this.releaseBars(); return; }
    for (const g of H.grips) { const d = M.vsub(g.point, g.at), L = M.vlen(d); if (L > 1e-4) { g.at = M.vadd(g.at, M.vscale(d, Math.min(1, 4.5 * dt / L))); g.body.setNextKinematicTranslation(g.at); } }
    // balancement : la commande avant/arrière (dans le sens du parcours) lance les jambes et le buste
    const f = { x: Math.sin(H.yaw), z: Math.cos(H.yaw) }, push = M.clamp((inp.x || 0) * f.x + (inp.z || 0) * f.z, -1, 1);
    H.pump = (H.pump ?? 0) + (push - (H.pump ?? 0)) * Math.min(1, dt * 8);
    const qT = trunk.rotation(), qD = M.qmul(M.qaxis(0, 1, 0, H.yaw), M.qaxis(1, 0, 0, -0.25 * H.pump)), e = M.qlog(M.qmul(qD, M.qconj(qT))), w = trunk.angvel();
    trunk.applyTorqueImpulse(M.vscale(M.vclampLen({ x: 90 * e.x - 12 * w.x, y: 160 * e.y - 20 * w.y, z: 90 * e.z - 12 * w.z }, 260 * mus), dt), true);
    // (on ne se balance que dans le sens du parcours : le mouvement de côté est amorti par le gainage)
    { const r = { x: Math.cos(H.yaw), z: -Math.sin(H.yaw) }; for (const p of [trunk, this.parts.pelvis?.rb].filter(Boolean)) { const v = p.linvel(), vl = v.x * r.x + v.z * r.z; p.applyImpulse({ x: -vl * r.x * 160 * dt, y: 0, z: -vl * r.z * 160 * dt }, true); } }
    this.applyJoint(this.J.chest, this.pd(this.J.chest, M.qaxis(1, 0, 0, -0.2 * H.pump), dt, 0.8 * mus, { f: 3, z: 0.7, max: JOINTS.spine.max }), dt);
    for (const leg of this.legs) {
      leg.swing = null;
      const hip = M.qmul(M.qaxis(0, 1, 0, H.yaw), M.qaxis(1, 0, 0, -0.85 * H.pump - 0.15));
      this.steer(leg.hip, hip, dt, 0.7, 8, 0.06, 380 * mus, 0);
      this.steer(leg.knee, M.qmul(hip, M.qaxis(1, 0, 0, 0.35 + 0.35 * Math.max(0, -H.pump))), dt, 0.7, 8, 0.06, 260 * mus, 0);
      this.steer(leg.ankle, M.qaxis(0, 1, 0, H.yaw), dt, 0.5, 6, 0.08, 60, 0);
    }
    // bras : tendus vers la prise (l'autre bras aussi, s'il est libre il cherche le support)
    const qC = this.parts.chest.rb.rotation();
    for (const arm of this.arms) {
      const g = H.grips.find((x) => x.arm === arm), tgt = g ? g.point : H.grips[0].point;
      const ik = this.armIK(arm, tgt, qC); arm.phase = 'carry'; this.armPose(arm, ik.dir, g ? 0.12 : ik.el, qC, dt, (g ? 3 : 1.6) * mus);
    }
    this.heading = H.yaw; this.debug = { tilt: 0, h: 0, speed: 0, ctrl: 0 }; this.ctrl = 0;
  }

  // Objet traîné : l'ancre se rapproche doucement d'une position devant le bassin, les mains sur le bord.
  // Clic maintenu : on s'arc-boute (bras tendus) en attendant le geste de souris qui donne la poussée.
  stepDrag(dt, { fallen, qT }, bracing) {
    const D = this.drag; D.t += dt;
    const tgt = bracing ? { x: 0, y: -0.25, z: 0.62 } : { x: 0, y: -0.3, z: 0.5 };
    D.anchor = M.vadd(D.anchor, M.vscale(M.vsub(tgt, D.anchor), Math.min(1, dt * 3)));
    D.joint.setAnchor1(D.anchor);
    const o = D.obj, gp = M.vadd(o.rb.translation(), M.qrot(o.rb.rotation(), D.gL));
    for (const arm of this.arms) {
      const sh = this.jointWorld(arm.shoulder);
      const g = M.vadd(gp, M.qrot(this.parts.chest.rb.rotation(), { x: arm.s * 0.22, y: 0, z: 0 }));
      const dl = M.qrot(M.qconj(qT), M.vsub(g, sh)), L = M.vlen(dl);
      arm.phase = 'carry';
      this.armPose(arm, vnorm(dl), M.clamp((0.72 - L) * 4, bracing ? 0.05 : 0.2, 1.8), qT, dt, fallen ? 0.3 : 3);
    }
  }

  // pilotage d'un bras vers une direction (repère qF), coude plié de "elbow"
  steerArm(arm, dir, elbow, speed, qF, dt, torqueMul, react) {
    const sd = arm.s, dW = M.qrot(qF, dir);
    const fwdT = M.qrot(qF, { x: 0, y: 0, z: 1 }), medial = M.qrot(qF, { x: -sd, y: 0, z: 0 });
    const y = M.vscale(dW, -1);
    let z = M.vcross(UP, dW); if (M.vlen(z) < 1e-3) z = fwdT; z = vnorm(z);
    if (M.vdot(z, M.vadd(fwdT, medial)) < 0) z = M.vscale(z, -1);
    z = vnorm(M.vsub(z, M.vscale(y, M.vdot(z, y))));
    const qU = qFromBasis(M.vcross(y, z), y, z);
    this.steer(arm.shoulder, qU, dt, 1, speed, 0.03, CFG.armMaxTorque * torqueMul, react);
    this.steer(arm.elbow, M.qmul(qU, M.qaxis(1, 0, 0, -elbow)), dt, 1, speed * 1.3, 0.03, CFG.armMaxTorque * 0.6 * torqueMul, react);
  }

  // ---------- Baffes ----------
  stepArm(arm, dt, { fallen, gAll, flail, d, t, qT }) {
    // bras piloté de l'extérieur (Joute : la main qui tient la pioche, celle qui s'agrippe au pommeau)
    if (arm.override && !fallen) { const o = arm.override; if (o.tw) { const ik = this.armIK(arm, o.tw, qT); this.armPose(arm, ik.dir, ik.el, qT, dt, o.g); } else this.armPose(arm, o.dir, o.el, qT, dt, o.g); return; }
    const sd = arm.s, pressed = !!(this._press && this._press[arm.side]);
    const canAct = this.state === STATE.STAND || this.state === STATE.AIR;
    arm.t += dt;
    // --- Boire : la main qui tient un verre plein monte à la bouche ---
    // (un relâchement très bref de la touche, ou un petit déséquilibre, n'interrompt pas la gorgée)
    // (clic gauche avec un verre plein : on boit jusqu'au bout tout seul ; B maintenu marche aussi)
    const auto = this.autoDrink === arm;
    if (this.input.drink || auto) arm.drinkHeld = 0; else arm.drinkHeld = (arm.drinkHeld || 0) + dt;
    const wantDrink = arm.hold && arm.hold.obj.full && arm.drinkHeld < 0.15 && this.state !== STATE.FALLEN && this.state !== STATE.GETUP;
    if (wantDrink && (arm.phase === 'idle' || arm.phase === 'drink') && (this.input.drink || auto || arm.phase === 'drink')) {
      if (arm.phase !== 'drink') { arm.phase = 'drink'; arm.t = 0; }
      if (arm.t > CFG.drinkTime) { this.drinkDone = arm; arm.phase = 'idle'; arm.t = 0; if (auto) this.autoDrink = null; }
    } else { if (arm.phase === 'drink') { arm.phase = 'idle'; arm.t = 0; } if (auto) this.autoDrink = null; }
    if (arm.phase === 'drink') {
      // le verre monte à la bouche, puis bien plus haut : on vide tout d'un trait, coude en l'air
      const k = M.smooth(Math.min(1, arm.t / 0.45)), k2 = M.smooth(M.clamp((arm.t - 0.35) / 0.5, 0, 1));
      let dir = M.vadd(M.vscale({ x: sd * 0.3, y: -0.6, z: 0.8 }, 1 - k), M.vscale({ x: sd * 0.25, y: -0.15, z: 0.9 }, k));
      dir = vnorm(M.vadd(M.vscale(dir, 1 - k2), M.vscale({ x: sd * CFG.drinkUpX, y: CFG.drinkUpY, z: 0.95 }, k2)));
      this.armPose(arm, dir, M.lerp(M.lerp(1.2, 2.3, k), CFG.drinkUpEl, k2), qT, dt, 3.2);
      return;
    }
    // l'autre main vient tenir le verre aussi (à deux mains, comme un assoiffé)
    { const dr = this.arms.find((a) => a !== arm && a.phase === 'drink' && a.hold);
      if (CFG.drinkTwoHands && dr && !arm.hold && !fallen && (arm.phase === 'idle' || arm.phase === 'recover') && dr.t > 0.15) {
        const cq = this.parts.chest.rb.rotation(), hp = M.vadd(dr.hand.rb.translation(), M.qrot(dr.hand.rb.rotation(), { x: 0, y: -0.2, z: 0 }));
        const tw = M.vadd(hp, M.qrot(cq, { x: -dr.s * 0.05, y: -0.06, z: 0.0 }));
        // boucle fermée (comme les poses de bras imposées) : l'écart restant main / verre est corrigé en continu
        const ah = M.vadd(arm.hand.rb.translation(), M.qrot(arm.hand.rb.rotation(), { x: 0, y: -0.21, z: 0 }));
        const eL = M.qrot(M.qconj(cq), M.vsub(tw, ah)); arm.atC = M.vclampLen(M.vadd(arm.atC || { x: 0, y: 0, z: 0 }, M.vscale(eL, Math.min(1, dt * CFG.drinkSupLoop))), 0.2);
        const ik = this.armIK(arm, M.vadd(tw, M.qrot(cq, arm.atC)), cq); this.armPose(arm, ik.dir, ik.el, cq, dt, CFG.drinkSupG * (this.muscle ?? 1)); return; } }
    if (arm.phase === 'idle' && pressed && canAct && arm.t > CFG.punchIdleGate) { arm.phase = 'charge'; arm.t = 0; arm.c = 0; }
    if (arm.phase === 'charge') {
      if (!canAct) { arm.phase = 'idle'; arm.t = 0; }
      else if (pressed) {
        // la charge monte tant qu'on tient le bouton et qu'il reste de l'énergie
        const dc = Math.min(dt / CFG.slapChargeTime, 1 - arm.c, this.energy / CFG.slapCost);
        if (dc > 0) { arm.c += dc; this.energy -= dc * CFG.slapCost; }
      } else { arm.phase = 'strike'; arm.t = 0; arm.hit = false; arm.T = (arm.hold ? CFG.slapTime : CFG.punchTime) * (1 - 0.35 * arm.c); this.strikeCount = (this.strikeCount || 0) + 1;
        arm.realHit = false; { const hp = arm.hand.rb.translation(); arm.start = { x: hp.x, y: hp.y, z: hp.z }; arm.travel = 0; arm.lastP = arm.start; }
        // gros coup : tout le corps tourne et part avec (transfert de poids) ; plus on est ivre, plus ça embarque
        if (!arm.hold && arm.c > 0.3) { const k = (arm.c - 0.3) / 0.7 * this.drunkPower(), sdd = arm.s, hx = Math.sin(this.heading), hz = Math.cos(this.heading);
          this.parts.chest.rb.applyTorqueImpulse({ x: 0, y: -sdd * CFG.punchBodyTwist * k, z: 0 }, true);
          this.parts.chest.rb.applyImpulse({ x: hx * CFG.punchBodyLunge * k * this.parts.chest.mass, y: 0, z: hz * CFG.punchBodyLunge * k * this.parts.chest.mass }, true); }
        // départ du coup : poussée de la jambe arrière, le corps entre dans le coup (seulement avec des appuis)
        if (!arm.hold) { const ground = M.clamp((this.legs[0].loadS + this.legs[1].loadS) / (this.mass * CFG.gravity) - 0.2, 0, 1);
          const reachK = this.foe && this.foe.dist < CFG.punchAssistDist ? M.clamp((this.foe.dist - 0.7) / 0.45, 0.2, 1.6) : 0.5;
          const dv = CFG.punchStepKick * reachK * ground, hx = Math.sin(this.heading), hz = Math.cos(this.heading);
          for (const pn of ['trunk', 'chest']) { const b = this.parts[pn]; b.rb.applyImpulse({ x: hx * dv * b.mass, y: 0, z: hz * dv * b.mass }, true); } } }
    }
    // après l'impact, le bras n'est plus piloté : il rebondit physiquement (sinon il traverserait la cible avec une force infinie)
    // course du poing (distance parcourue depuis le départ du coup)
    if (arm.phase === 'strike' && arm.lastP) { const hp = arm.hand.rb.translation(); arm.travel += Math.hypot(hp.x - arm.lastP.x, hp.y - arm.lastP.y, hp.z - arm.lastP.z); arm.lastP = { x: hp.x, y: hp.y, z: hp.z }; }
    if (arm.phase === 'strike' && (arm.hit || arm.t > arm.T + CFG.slapFollow)) {
      // coup dans le vide : l'élan emporte le corps (déséquilibre, d'autant plus qu'on est ivre)
      if (!arm.hit && !arm.hold && arm.c > 0.45) { const k = (arm.c - 0.45) / 0.55 * (0.5 + 0.5 * this.drunkPower()); this.ctrlLoss = Math.max(this.ctrlLoss || 0, CFG.missStumble * k);
        const hx = Math.sin(this.heading), hz = Math.cos(this.heading); for (const pn of ['chest', 'trunk']) { const b = this.parts[pn]; b.rb.applyImpulse({ x: hx * 1.2 * k * b.mass, y: 0, z: hz * 1.2 * k * b.mass }, true); }
        if (k > 0.8 && this.rng() < 0.5) { const l = this.legs[this.rng() < 0.5 ? 0 : 1]; l.buckleDur = CFG.buckleTime; l.buckle = l.buckleDur; } }
      arm.phase = 'recover'; arm.t = 0; }
    if (arm.phase === 'recover' && arm.t > (arm.hold ? 0.35 : CFG.punchRecover)) { arm.phase = 'idle'; arm.t = 0; }
    if (fallen && arm.phase !== 'idle') { arm.phase = 'idle'; arm.t = 0; }

    if ((arm.phase === 'idle' || arm.phase === 'recover') && arm.hold && !fallen) {
      // porter : avant-bras devant soi, plus l'objet est lourd plus le bras descend
      const heavy = Math.min(1, arm.hold.obj.mass / CFG.grabMaxMass);
      this.armPose(arm, vnorm({ x: sd * 0.25, y: -0.55 - 0.4 * heavy, z: 0.8 - 0.3 * heavy }), 1.2 - 0.5 * heavy, qT, dt, 2.5 + 2 * heavy);
      return;
    }
    // pose de bras imposée (barman qui verse, pianiste au clavier...) : direction dans le repère du buste
    const ap = this.input.armPose?.[arm.side];
    if (ap && (arm.phase === 'idle' || arm.phase === 'recover') && !arm.hold && this.state !== STATE.FALLEN) {
      // (cible donnée comme un point du repère du buste : la main va exactement là, coude plié selon la distance)
      if (ap.at) { const ch = this.parts.chest.rb, cq = ch.rotation(), ct = ch.translation(), tw = M.vadd(ct, M.qrot(cq, ap.at));
        // boucle fermée : l'écart restant entre la main et la cible (pesanteur, butées, modèle approché) est corrigé en continu
        const hp = M.vadd(arm.hand.rb.translation(), M.qrot(arm.hand.rb.rotation(), { x: 0, y: -0.21, z: 0 }));
        const eL = M.qrot(M.qconj(cq), M.vsub(tw, hp)); arm.atC = M.vclampLen(M.vadd(arm.atC || { x: 0, y: 0, z: 0 }, M.vscale(eL, Math.min(1, dt * 1.5))), 0.12); arm.atT = this.t;
        const ik = this.armIK(arm, M.vadd(tw, M.qrot(cq, arm.atC)), cq); this.armPose(arm, ik.dir, ik.el, cq, dt, (ap.g ?? 2.6) * (this.muscle ?? 1)); return; }
      arm.atC = null;
      this.armPose(arm, vnorm(ap.dir), ap.el, qT, dt, (ap.g ?? 2.2) * (this.muscle ?? 1)); return; }
    // gestes d'expression (PNJ) : encourager, se protéger, boire, discuter, montrer du doigt
    const emo = this.input.emote;
    if (emo && (arm.phase === 'idle' || arm.phase === 'recover') && !arm.hold && this.state !== STATE.FALLEN) {
      const ph = t * 6 + (sd > 0 ? 0 : 1.7) + this.index;
      let dir, el;
      if (emo === 'cheer') { const pump = 0.5 + 0.5 * Math.sin(ph * 1.3); dir = { x: sd * 0.35, y: 0.75 + 0.2 * pump, z: 0.25 }; el = 0.4 + 0.8 * pump; if (sd < 0 && this.index % 2) { dir = { x: sd * 0.4, y: -0.8, z: 0.2 }; el = 0.3; } }
      else if (emo === 'cover') { dir = { x: sd * 0.15, y: 0.45, z: 0.85 }; el = 2.3; }
      else if (emo === 'drink') { if (sd > 0) { const k = 0.5 + 0.5 * Math.sin(t * 0.9 + this.index); dir = { x: sd * 0.2, y: -0.4 + 0.35 * k, z: 0.9 }; el = 1.4 + 0.8 * k; } else { dir = { x: sd * 0.3, y: -0.6, z: 0.6 }; el = 1.2; } }
      else if (emo === 'chat') { const k = Math.sin(t * 2.2 + this.index * 2 + (sd > 0 ? 0 : 1)); dir = { x: sd * (0.35 + 0.15 * k), y: -0.45 + 0.2 * k, z: 0.75 }; el = 1.2 + 0.4 * k; }
      else if (emo === 'point') { if (sd < 0) { dir = { x: -0.05, y: 0.15, z: 1 }; el = 0.05; } else { dir = { x: sd * 0.3, y: -0.9, z: 0.1 }; el = 0.3; } }
      else { dir = { x: sd * 0.3, y: -0.9, z: 0.15 }; el = 0.3; }
      this.armPose(arm, vnorm(dir), el, qT, dt, 1.2 * (this.muscle ?? 1));
      return;
    }
    // garde : poings levés quand un adversaire est proche (les coups partent de là)
    if ((arm.phase === 'idle' || (arm.phase === 'recover' && arm.t > 0.12)) && this.state === STATE.STAND && this.foe && this.foe.dist < CFG.guardDist) {
      this.armPose(arm, vnorm({ x: sd * 0.3, y: -0.5, z: 0.8 }), 2.1, qT, dt, 2.2);
      return;
    }
    if (arm.phase === 'idle' || arm.phase === 'recover') {
      const out = 0.12 + flail * (1.2 + 0.5 * this.n.arms(t * 4 + sd * 3)) + 0.1 * d * this.n.arms(t + sd * 10);
      // balancier des bras opposé aux jambes en marche/course (bras gauche avec jambe droite)
      const gaitArm = this.gaitPh !== undefined ? CFG.armSwing * (1 + 1.2 * (this.sprintK || 0)) * Math.sin(2 * Math.PI * this.gaitPh) * (sd > 0 ? -1 : 1) : 0;
      const fw = flail * 0.5 * this.n.arms(t * 5 + sd) * (this.state === STATE.GETUP ? 0.2 : 1) + (this.state === STATE.GETUP ? 0.5 : 0) + gaitArm;
      this.applyJoint(arm.shoulder, this.pd(arm.shoulder, M.qmul(M.qaxis(0, 0, 1, sd * out), M.qaxis(1, 0, 0, -fw)), dt, gAll), dt);
      this.applyJoint(arm.elbow, this.pd(arm.elbow, M.qaxis(1, 0, 0, -0.25 - 0.3 * d * (0.5 + 0.5 * this.n.arms(t * 2 + sd * 5))), dt, gAll), dt);
      return;
    }
    // Gestes dans le repère du CAP (horizontal) : la baffe part en crochet à plat, quelle que soit l'inclinaison du buste
    const c = arm.c;
    const throwing = !!arm.hold;
    const qH = this.qHead();
    // hauteur visée : la tête de l'adversaire proche (sinon hauteur de tête standard)
    const sh = this.jointWorld(arm.shoulder);
    let y0 = 0.32;
    if (this.foe && this.foe.dist < 1.9) y0 = M.clamp((this.foe.head.y - sh.y) / 0.6, -0.45, 0.6);
    // (sans visée caméra - bots / ancien mode - on se tourne un peu vers l'adversaire pendant la charge)
    if (arm.phase === 'charge' && this.foe && this.input.aimYaw == null) { const fy = this.foeYaw(); const near = throwing ? this.foe.dist < 12 : this.foe.dist < 2.2; if (near && this.angTo(fy) < (throwing ? 1.2 : 0.9)) this.turnToward(fy, 3, dt); }
    let dir, elbow, speed;
    if (throwing) {
      const back = vnorm({ x: sd * 0.35, y: 0.45 + 0.3 * c, z: -0.6 - 0.3 * c }), front = vnorm({ x: sd * 0.1, y: 0.1, z: 1.0 });
      if (arm.phase === 'charge') { const k = M.smooth(Math.min(1, arm.t / 0.18)); dir = vnorm(M.vadd(M.vscale({ x: sd * 0.35, y: -1, z: 0.15 }, 1 - k), M.vscale(back, k))); elbow = 0.4 + 1.3 * k; speed = 9; }
      else { const u = M.smooth(Math.min(1, arm.t / arm.T)), side = vnorm({ x: sd * 0.25, y: 0.9, z: 0.3 });
        dir = u < 0.5 ? vnorm(M.vadd(M.vscale(back, 1 - u * 2), M.vscale(side, u * 2))) : vnorm(M.vadd(M.vscale(side, 2 - u * 2), M.vscale(front, u * 2 - 1)));
        elbow = M.lerp(1.7, 0.2, Math.min(1, u * 1.6)); speed = CFG.slapSpeedMin + (CFG.slapSpeedMax - CFG.slapSpeedMin) * c; }
    } else {
      // Coup de poing : garde -> armé (poing près de l'épaule, coude derrière) -> le bras se déplie vers la cible.
      // La vitesse finale de la main vient de toute la chaîne (jambes, bassin, buste) : le bras n'en est que le bout.
      const guard = vnorm({ x: sd * 0.3, y: -0.5, z: 0.8 });
      const cocked = vnorm(M.vadd(M.vscale(guard, 1 - c), M.vscale({ x: sd * 0.75, y: y0 - 0.25, z: -0.3 - 0.3 * c }, c)));
      let hit = vnorm({ x: -sd * 0.12, y: y0, z: 1.0 });
      // le poing va vers la tête de l'adversaire s'il est à portée devant (repère du cap)
      if (this.foe && this.foe.dist < CFG.punchAssistDist) { const dl = M.qrot(M.qconj(qH), M.vsub({ x: this.foe.head.x, y: this.foe.head.y - CFG.punchAimDrop, z: this.foe.head.z }, sh)); if (dl.z > 0.2 && Math.abs(Math.atan2(dl.x, dl.z)) < 0.8) hit = vnorm(dl); }
      const mid = vnorm({ x: sd * 0.45 + hit.x * 0.3, y: hit.y, z: 0.55 });
      if (arm.phase === 'charge') { const k = M.smooth(Math.min(1, arm.t / 0.12)); dir = vnorm(M.vadd(M.vscale(guard, 1 - k), M.vscale(cocked, k))); elbow = 2.1; speed = 12; }
      else { const u = M.smooth(M.clamp((arm.t / arm.T - CFG.punchArmDelay) / (1 - CFG.punchArmDelay), 0, 1));   // le bras part APRÈS le bassin et le buste
        dir = u < 0.45 ? vnorm(M.vadd(M.vscale(cocked, 1 - u / 0.45), M.vscale(mid, u / 0.45))) : vnorm(M.vadd(M.vscale(mid, 1 - (u - 0.45) / 0.55), M.vscale(hit, (u - 0.45) / 0.55)));
        elbow = M.lerp(2.1, 0.03, M.smooth(Math.min(1, u * 1.2)));
        speed = CFG.slapSpeedMin + (CFG.slapSpeedMax - CFG.slapSpeedMin) * c; }
    }
    const strike = arm.phase === 'strike';
    this.steerArm(arm, dir, elbow, speed, qH, dt, strike ? 1 + c : 0.6, strike ? CFG.slapReact : 0.3);
    // lancer d'un petit objet : visée automatique sur l'adversaire devant soi
    if (strike && arm.hold && arm.t > arm.T * 0.38) {
      const hp = M.vadd(arm.hand.rb.translation(), M.qrot(arm.hand.rb.rotation(), { x: 0, y: -0.21, z: 0 }));
      // (un objet léger part plus vite qu'un lourd : même élan du bras, masse différente)
      const sp = CFG.throwSpeed * (0.55 + 0.45 * Math.max(c, 0.15)) * M.clamp(Math.pow(0.6 / Math.max(0.1, arm.hold.obj.mass), 0.22), 0.7, 1.25);
      let vel = null;
      const fy = this.foeYaw();
      // PNJ : visée automatique sur l'adversaire ; joueur : on lance là où regarde la caméra (direction ET hauteur)
      if (this.input.aimPoint) { const rb = arm.hold.obj.rb; vel = this.aimedVel(rb.worldCom ? rb.worldCom() : rb.translation(), sp, CFG.throwSpeed * 1.25, rb.linearDamping()); }   // (souris : là où est le réticule)
      else if (this.aimAssist !== false && this.foe && this.foe.dist < CFG.autoAimRange && this.angTo(fy) < CFG.autoAimCone) vel = ballistic(hp, this.foe.chest, this.foe.vel, sp, CFG.gravity);
      if (!vel) vel = this.throwVel(sp);
      this.releaseReq = { arm, vel, c: Math.max(c, 0.15) };
      arm.hit = true;   // passe en "recover"
    }
    // tout le corps part avec la baffe : élan vers l'avant / le côté de la frappe
    // poussée des jambes au départ du coup : seulement si on a des appuis (en l'air ou déséquilibré, rien)
    if (strike && arm.t < arm.T * 0.6) {
      const ground = M.clamp((this.legs[0].loadS + this.legs[1].loadS) / (this.mass * CFG.gravity) - 0.2, 0, 1);
      const fd = M.qrot(qH, vnorm({ x: -sd * 0.3, y: 0, z: 1 }));
      this.parts.trunk.rb.applyImpulse(M.vscale({ x: fd.x, y: 0, z: fd.z }, this.mass * CFG.slapLunge * c * ground * dt), true);
      // le bassin pivote (rotation des hanches) dans le sens du coup
      this.parts.trunk.rb.applyTorqueImpulse({ x: 0, y: -sd * CFG.punchHipTorque * (0.3 + 0.7 * c) * ground * dt, z: 0 }, true);
    }
  }

  // vitesse de lancer : direction de visée (caméra) et hauteur (inclinaison de la caméra)
  throwVel(sp, yaw = null, loft0 = CFG.throwLoft0) {
    const y = yaw ?? (this.input.aimYaw != null ? this.input.aimYaw : this.heading);
    const lo = M.clamp(loft0 + CFG.throwPitchK * (this.input.aimPitch || 0), -0.35, 1.1);
    return { x: Math.sin(y) * sp * Math.cos(lo), y: sp * Math.sin(lo), z: Math.cos(y) * sp * Math.cos(lo) };
  }
  // Lancer visé (réticule) : trajectoire balistique du point de départ réel (centre de masse de l'objet) jusqu'au point visé.
  // La charge règle la tension : peu chargé = lancer en cloche qui retombe sur le point, à fond = tir tendu et plus fort.
  // Hors de portée (même à fond), l'objet part à pleine vitesse et retombe court : aucune correction en vol, rien n'est téléporté.
  // L'amortissement linéaire de l'objet (il freine un peu en vol) est compensé : sans ça, les gros meubles tombaient court ou,
  // avec l'ancien angle fixe + inclinaison caméra, passaient bien au-dessus du réticule.
  aimedVel(from, sp, spMax, damp = 0) {
    const P = this.input.aimPoint; if (!P) return null;
    const g = CFG.gravity, dx = P.x - from.x, dz = P.z - from.z, dy = P.y - from.y, x = Math.hypot(dx, dz);
    if (x < 0.4) return null;
    const vMin = Math.sqrt(Math.max(0, g * (dy + Math.hypot(dy, x)))) * 1.02;   // (vitesse minimale pour atteindre le point : tir optimal)
    const v = vMin > spMax ? spMax : Math.max(sp, vMin);
    const vel = ballistic(from, P, null, v, g);
    // amortissement d (v ← v·e^(−d·t)) : même durée de vol T, on résout x(T) et y(T) exactement
    if (damp > 1e-3) { const vh = Math.hypot(vel.x, vel.z), T = x / Math.max(0.5, vh), e = 1 - Math.exp(-damp * T);
      if (e > 1e-4) { const vh2 = x * damp / e; vel.x *= vh2 / Math.max(0.5, vh); vel.z *= vh2 / Math.max(0.5, vh); vel.y = (dy + g * T / damp) * damp / e - g / damp; } }
    return vel;
  }
  // trajectoire prévue (pour l'affichage pendant qu'on prépare un lancer)
  previewThrow() {
    // (même calcul que le vrai lâcher : même vitesse, charge plancher incluse, et point de départ là où l'objet part vraiment)
    if (this.carry && this.carry.phase === 'charge') { const C = this.carry, o = C.obj.rb.worldCom ? C.obj.rb.worldCom() : C.obj.rb.translation(), c = Math.max(C.c, 0.25), y = C.yaw ?? this.heading;
      const mk = Math.pow(Math.max(1, C.obj.mass), CFG.throw2MassExp), sp = CFG.throw2Speed * (0.35 + 0.65 * c) / mk;
      // l'objet part du dessus de la tête, un peu en avant : on le place là où l'ancre du lâcher l'amène (mesuré)
      const up = 0.5 - (C.anchor?.y ?? 0.26), from = { x: o.x + Math.sin(y) * 0.22, y: o.y + up, z: o.z + Math.cos(y) * 0.22 }, damp = C.obj.rb.linearDamping();
      return { from, vel: this.aimedVel(from, sp, CFG.throw2Speed * 1.1 / mk, damp) || this.throwVel(sp, y, CFG.throw2Loft), damp }; }
    const arm = this.arms.find((a) => a.hold && a.phase === 'charge'); if (!arm) return null;
    const sh = this.jointWorld(arm.shoulder), sp = CFG.throwSpeed * (0.55 + 0.45 * Math.max(arm.c, 0.15)) * M.clamp(Math.pow(0.6 / Math.max(0.1, arm.hold.obj.mass), 0.22), 0.7, 1.25);
    // la main part de derrière l'épaule (bras armé) : on recule le départ selon la charge, et la main passe devant le buste (mesuré)
    const c0 = Math.max(arm.c, 0.15), yw = this.input.aimYaw != null ? this.input.aimYaw : this.heading, fx = Math.sin(yw), fz = Math.cos(yw);
    const ct = this.parts.chest.rb.translation(); let lx = sh.x - ct.x, lz = sh.z - ct.z; const ld = lx * fx + lz * fz; lx -= ld * fx; lz -= ld * fz; const ll = Math.hypot(lx, lz) || 1;
    const back = 0.1 + 0.45 * (1 - c0), side = -(0.15 + 0.15 * c0);
    const from = { x: sh.x - fx * back + lx / ll * side, y: sh.y + 0.25, z: sh.z - fz * back + lz / ll * side };
    // visée assistée (tactile) : la courbe montre le vrai tir, vers l'adversaire
    let vel = this.input.aimPoint ? this.aimedVel(from, sp, CFG.throwSpeed * 1.25, arm.hold.obj.rb.linearDamping()) : null; const fy = this.foeYaw?.();
    if (!vel && this.aimAssist !== false && this.foe && this.foe.dist < CFG.autoAimRange && fy != null && this.angTo(fy) < CFG.autoAimCone) vel = ballistic(from, this.foe.chest, this.foe.vel, sp, CFG.gravity);
    return { from, vel: vel || this.throwVel(sp), damp: arm.hold.obj.rb.linearDamping() };
  }
  // Pose de bras par PD (porter, boire)
  // « IK » du bras par table : poses mesurées dans la simulation (main <- direction du bras + pli du coude), on mélange les
  // plus proches de la cible. Le bras droit lit la même table en miroir. (cible tw en monde ; repère du buste qC)
  armIK(arm, tw, qC) {
    const ct = this.parts.chest.rb.translation(), l = M.qrot(M.qconj(qC), M.vsub(tw, ct)), mx = arm.s > 0 ? 1 : -1, tx = l.x * mx;
    let best = [];
    for (const r of ARM_TABLE) { const d = (r[4] - tx) ** 2 + (r[5] - l.y) ** 2 + (r[6] - l.z) ** 2; if (!best.length || d < best[0].d) best = [{ r, d }]; }
    let wS = 0, dx = 0, dy = 0, dz = 0, el = 0;
    for (const { r, d } of best) { const w = 1 / (d + 1e-4); wS += w; dx += r[0] * w; dy += r[1] * w; dz += r[2] * w; el += r[3] * w; }
    return { dir: vnorm({ x: dx / wS * mx, y: dy / wS, z: dz / wS }), el: el / wS };
  }
  armPose(arm, dir, elbow, qT, dt, g) {
    const sd = arm.s, dW = M.qrot(qT, dir);
    const fwdT = M.qrot(qT, { x: 0, y: 0, z: 1 }), upTr = M.qrot(qT, UP), medial = M.qrot(qT, { x: -sd, y: 0, z: 0 });
    const y = M.vscale(dW, -1);
    let z = M.vcross(upTr, dW); if (M.vlen(z) < 1e-3) z = fwdT; z = vnorm(z);
    if (M.vdot(z, M.vadd(fwdT, medial)) < 0) z = M.vscale(z, -1);
    z = vnorm(M.vsub(z, M.vscale(y, M.vdot(z, y))));
    const qU = qFromBasis(M.vcross(y, z), y, z);
    this.applyJoint(arm.shoulder, this.pd(arm.shoulder, qU, dt, g, JOINTS.shoulder, true), dt);
    this.applyJoint(arm.elbow, this.pd(arm.elbow, M.qaxis(1, 0, 0, -elbow), dt, g), dt);
  }

  // Coup reçu (appelé par le monde)
  // ---------- Au sol : ramper / se traîner / pivoter (force au bassin, le reste suit en ragdoll) ----------
  stepCrawl(dt, { qT, gAll }) {
    const inp = this.input, trunk = this.parts.trunk.rb, chest = this.parts.chest.rb;
    let ix = inp.x || 0, iz = inp.z || 0; const il = Math.hypot(ix, iz);
    this.crawlK = (this.crawlK || 0) + ((il > 0.1 ? 1 : 0) - (this.crawlK || 0)) * Math.min(1, dt * 4);
    if (il < 0.1 || this.stateTime < 0.35) return;
    ix /= Math.max(1, il); iz /= Math.max(1, il);
    const tp = trunk.translation(); if (tp.y - (this.floorY ?? 0) > 0.7) return;     // encore en l'air : pas d'appui
    const v = trunk.linvel(), vc = chest.linvel(), sp = CFG.crawlSpeed * (0.5 + 0.5 * (this.muscle ?? 1)) * (1 - 0.3 * Math.min(1, this.dEff()));
    // la reptation avance par à-coups (une traction par bras)
    this.crawlPh = ((this.crawlPh || 0) + dt * CFG.crawlRate) % 1;
    const pulse = 0.45 + 0.55 * Math.max(0, Math.sin(this.crawlPh * Math.PI * 2 * 2));
    // (force rapportée à tout le corps : il faut vaincre le frottement de tout ce qui traîne au sol ;
    //  à chaque traction le buste se soulève un peu, comme quand on pousse sur les bras)
    const m = this.mass, vx = 0.6 * v.x + 0.4 * vc.x, vz = 0.6 * v.z + 0.4 * vc.z;
    const fx = M.clamp((ix * sp - vx) * CFG.crawlForce, -CFG.crawlForceMax, CFG.crawlForceMax) * pulse, fz = M.clamp((iz * sp - vz) * CFG.crawlForce, -CFG.crawlForceMax, CFG.crawlForceMax) * pulse;
    const lift = CFG.crawlLift * CFG.gravity * pulse;
    trunk.applyImpulse({ x: fx * m * 0.55 * dt, y: lift * m * 0.2 * dt, z: fz * m * 0.55 * dt }, true);
    chest.applyImpulse({ x: fx * m * 0.45 * dt, y: lift * m * 0.3 * dt, z: fz * m * 0.45 * dt }, true);
    // pivoter : le bassin tourne vers la direction voulue
    const ax = M.qrot(qT, { x: 0, y: 1, z: 0 }), axH = Math.hypot(ax.x, ax.z) > 0.3 ? { x: ax.x, z: ax.z } : M.qrot(qT, { x: 0, y: 0, z: 1 });
    let dy = Math.atan2(ix, iz) - Math.atan2(axH.x, axH.z); dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const w = trunk.angvel(); trunk.applyTorqueImpulse({ x: 0, y: (M.clamp(dy * 3, -2.5, 2.5) - w.y) * CFG.crawlTurn * dt, z: 0 }, true);
    // animation de reptation (bras qui tirent tour à tour, jambes qui poussent) - elle accompagne la physique
    const ph = this.crawlPh * Math.PI * 2;
    for (const arm of this.arms) {
      const a = Math.sin(ph * 2 + (arm.s > 0 ? 0 : Math.PI));
      const dir = vnorm({ x: arm.s * 0.35, y: 0.25 + 0.75 * a, z: 0.55 - 0.3 * a });
      this.armPose(arm, dir, a > 0 ? 0.3 : 1.3, chest.rotation(), dt, 0.9 * this.crawlK);
    }
    for (const leg of this.legs) {
      const a = Math.sin(ph * 2 + (leg.s > 0 ? Math.PI : 0));
      // (jambes un peu écartées : elles ne se croisent pas, on peut se relever ensuite)
      this.applyJoint(leg.hip, this.pd(leg.hip, M.qmul(M.qaxis(0, 0, 1, leg.s * 0.18), M.qaxis(1, 0, 0, -0.35 - 0.35 * a)), dt, gAll * 1.8 * this.crawlK), dt);
      this.applyJoint(leg.knee, this.pd(leg.knee, M.qaxis(1, 0, 0, 0.5 + 0.45 * a), dt, gAll * 1.8 * this.crawlK), dt);
    }
  }
  receiveHit(part, impulse, point, dmg, power) {
    // une partie sur la zone touchée (la tête part en arrière), le reste emporte le corps (surtout le buste)
    const loc = CFG.slapLocal;
    this.parts[part].rb.applyImpulseAtPoint(M.vscale(impulse, loc), point, true);
    this.parts.chest.rb.applyImpulse(M.vscale(impulse, (1 - loc) * 0.6), true);
    this.parts.trunk.rb.applyImpulse(M.vscale(impulse, (1 - loc) * 0.4), true);
    // réaction brusque : le buste vrille autour de l'axe du coup, la tête claque
    { const Jh = Math.hypot(impulse.x, impulse.z) || 1, k = CFG.hitTwist * Math.min(1, Jh / 300), sgn = this.rng() < 0.5 ? -1 : 1;
      this.parts.chest.rb.applyTorqueImpulse({ x: impulse.z / Jh * k * 6, y: sgn * k * 4, z: -impulse.x / Jh * k * 6 }, true);
      if (part === 'head') this.parts.head.rb.applyTorqueImpulse({ x: impulse.z / Jh * k * 1.2, y: sgn * k * 0.8, z: -impulse.x / Jh * k * 1.2 }, true); }
    this.hp = Math.max(this.noKO ? 1 : 0, this.hp - dmg);   // (noKO : on peut tomber, jamais être assommé — coureurs des Quilles)
    this.energy = Math.max(0, this.energy - dmg * CFG.hitEnergyLoss);   // encaisser fatigue
    const J = Math.hypot(impulse.x, impulse.y, impulse.z);
    this.lastImpact = { J, t: this.t };
    if (this.seat && !this.seat.chair.vehicle && J >= CFG.imbalanceImpulse) { this.standUp(); if (J >= CFG.ragdollImpulse) { this.fallCause = 'impact'; this.setState(STATE.FALLEN); } }
    this.stunT = 0.2 + power;
    if (this.hp <= 0 && !this.ko) { this.ko = true; this.koCount = (this.koCount || 0) + 1; if (this.state !== STATE.FALLEN) { this.fallCause = 'ko'; this.setState(STATE.FALLEN); } this.stateTime = 0; return; }
    // (une baffe vraiment chargée fait tomber même un peu en dessous du seuil : la charge compte, pas seulement l'élan)
    const knock = J >= CFG.ragdollImpulse || (power >= CFG.chargedKnockPower && J >= CFG.ragdollImpulse * CFG.chargedKnockK);
    if (knock && (this.state === STATE.STAND || this.state === STATE.AIR || this.state === STATE.GETUP)) {
      // gros impact : les muscles lâchent, tout le corps part en ragdoll avec l'élan reçu
      this.fallCause = 'impact'; this.setState(STATE.FALLEN); return;
    }
    if (J >= CFG.imbalanceImpulse) {
      // impact moyen : déséquilibre (contrôle perdu un instant, genoux qui fléchissent, pieds qui restent plantés)
      const k = (J - CFG.imbalanceImpulse) / (CFG.ragdollImpulse - CFG.imbalanceImpulse);
      if (k > 0.5) for (const l of this.legs) { l.buckleDur = 0.1 + 0.3 * (k - 0.5); l.buckle = l.buckleDur; }
      this.ctrlLoss = Math.max(this.ctrlLoss || 0, 0.25 + 0.6 * k);   // (au-delà de stuckFeet, les pieds restent plantés un instant)
    } else this.ctrlLoss = Math.max(this.ctrlLoss || 0, 0.2);
  }

  // Limite la torsion (autour de l'axe Y local) d'une orientation monde voulue, relative au parent
  clampTwistWorld(qDes, qParent, lim) {
    const qr = M.qmul(M.qconj(qParent), qDes);
    const n = Math.hypot(qr.y, qr.w) || 1;
    const tw = { x: 0, y: qr.y / n, z: 0, w: qr.w / n };
    let a = 2 * Math.atan2(tw.y, tw.w); a = Math.atan2(Math.sin(a), Math.cos(a));
    const ac = M.clamp(a, -lim, lim);
    if (ac === a) return qDes;
    const swing = M.qmul(qr, M.qconj(tw));
    return M.qmul(qParent, M.qmul(swing, M.qaxis(0, 1, 0, ac)));
  }

  // Butée douce de torsion autour de l'axe de l'os (repère enfant, axe Y local)
  limitTwist(j, lim, dt) {
    const qr = M.qmul(M.qconj(j.parent.rb.rotation()), j.child.rb.rotation());
    let tw = 2 * Math.atan2(qr.y, qr.w); tw = Math.atan2(Math.sin(tw), Math.cos(tw));
    const ex = tw > lim ? tw - lim : tw < -lim ? tw + lim : 0;
    if (!ex) return;
    const ax = M.qrot(j.child.rb.rotation(), UP);
    const wr = M.vdot(M.vsub(j.child.rb.angvel(), j.parent.rb.angvel()), ax);
    const I = j.isub[1] + j.mu[1];
    const k = 0.25 * j.mu[1] / (dt * dt), dmp = 0.5 * j.mu[1] / dt; void I;
    this.applyJoint(j, M.vscale(ax, -k * ex - dmp * wr * (ex * wr > 0 ? 1 : 0.3)), dt);
  }

  // Butée douce de flexion (cône autour de l'axe de repos, torsion exclue)
  limitSwing(j, lim, dt) {
    const qr = M.qmul(M.qconj(j.parent.rb.rotation()), j.child.rb.rotation());
    const n = Math.hypot(qr.y, qr.w) || 1, tw = { x: 0, y: qr.y / n, z: 0, w: qr.w / n };
    const sw = M.qmul(qr, M.qconj(tw));              // partie "flexion"
    const ang = 2 * Math.acos(M.clamp(Math.abs(sw.w), 0, 1));
    if (ang <= lim) return;
    const sgn = sw.w < 0 ? -1 : 1, sl = Math.hypot(sw.x, sw.z) || 1;
    const axL = { x: sw.x * sgn / sl, y: 0, z: sw.z * sgn / sl };   // axe de flexion dans le repère parent
    const ax = M.qrot(j.parent.rb.rotation(), axL);
    const ex = ang - lim, wr = M.vdot(M.vsub(j.child.rb.angvel(), j.parent.rb.angvel()), ax);
    const mu = (j.mu[0] + j.mu[2]) * 0.5;
    this.applyJoint(j, M.vscale(ax, -0.25 * mu / (dt * dt) * ex - 0.5 * mu / dt * wr * (ex * wr > 0 ? 1 : 0.3)), dt);
  }

  // ---------- Coups de jambe ----------
  // Genou si l'adversaire est collé (moins de kneeDist), sinon coup de pied de face qui repousse.
  // Tout est physique : la jambe est pilotée vers une trajectoire (armé, détente, retour), la jambe d'appui porte
  // le corps, le bassin s'engage dans le coup. Ivre : geste plus lent et l'équilibre est plus fragile.
  updateKick(dt, fwd) {
    const want = !!this.input.kick, down = want && !this._kickPrev; this._kickPrev = want;
    const K = this.kick;
    if (K) {
      K.t += dt; const P = K.P; let acc = 0;
      let found = false; for (const [name, T] of P) { if (K.t < acc + T) { K.phase = name; K.u = (K.t - acc) / T; found = true; break; } acc += T; }
      if (!found) { this.kick = null; return; }
      // le bassin s'engage : on avance dans le coup (pied) ou on se colle et on tire l'adversaire (genou)
      // armé : le poids passe sur la jambe d'appui (sinon la jambe qui frappe ne peut pas décoller)
      if (K.phase === 'chamber' || K.phase === 'strike') { const st = this.legs.find((l) => l !== K.leg), sf = st.foot.rb.translation(), { p: c, v: vc } = this.com();
        const ex = sf.x - c.x, ez = sf.z - c.z, tr = this.parts.trunk.rb, k = this.mass * dt;
        tr.applyImpulse({ x: (ex * CFG.kickShiftK - vc.x * 4) * k * (K.phase === 'chamber' ? 1 : 0.4), y: 0, z: (ez * CFG.kickShiftK - vc.z * 4) * k * (K.phase === 'chamber' ? 1 : 0.4) }, true); }
      if (K.phase === 'strike') { const tr = this.parts.trunk.rb, far = K.type === 'kick' && K.foeD < 2 ? M.clamp((K.foeD - 0.8) / 0.4, 0.6, 2.2) : 1, k = (K.type === 'kick' ? CFG.kickLunge * far : CFG.kneeLunge) * this.mass * dt;
        tr.applyImpulse({ x: K.fwd.x * k, y: K.type === 'knee' ? this.mass * 1.5 * dt : 0, z: K.fwd.z * k }, true); }
      return;
    }
    if (down && globalThis.DBG_KICK) globalThis.DBG_KICK(this, { state: this.state, seat: !!this.seat, carry: !!this.carry, drag: !!this.drag, shove: !!this.shove, stun: +(this.stunT || 0).toFixed(2), energy: Math.round(this.energy), contact: this.legs.filter((l) => l.contact).length });
    if (!down || this.state !== STATE.STAND || this.seat || this.carry || this.drag || this.shove || (this.stunT || 0) > 0.15) return;
    // (9 déc. : seuil 6 → 2 ; en pleine bagarre la jauge passait sous 6 et la touche ne faisait plus rien, « les coups de pied ne marchent pas »)
    if (this.energy < 2) return;
    const contact = this.legs.filter((l) => l.contact).length; if (!contact) return;
    const foeD = this.foe ? this.foe.dist : 9, type = foeD < CFG.kneeDist ? 'knee' : 'kick';
    // la jambe qui frappe : celle qui porte le moins (ou celle déjà en l'air)
    const leg = this.legs.find((l) => l.swing) || (this.legs[0].loadS <= this.legs[1].loadS ? this.legs[0] : this.legs[1]);
    for (const l of this.legs) l.swing = null; this.transfer = null; leg.anchor = null;
    const slow = 1 + 0.35 * (this.dLeg ?? 0);
    const P = type === 'kick' ? [['chamber', 0.2 * slow], ['strike', 0.15 * slow], ['recover', 0.32 * slow]] : [['chamber', 0.14 * slow], ['strike', 0.15 * slow], ['recover', 0.28 * slow]];
    // direction du coup : vers l'adversaire s'il est devant, sinon droit devant
    let f = { x: fwd.x, z: fwd.z };
    if (this.foe && foeD < 2.2) { const fy = this.foeYaw(); if (fy !== null) { const df = Math.atan2(Math.sin(fy - this.heading), Math.cos(fy - this.heading)); if (Math.abs(df) < 0.9) f = { x: Math.sin(fy), z: Math.cos(fy) }; } }
    this.kick = { type, leg, side: leg === this.legs[0] ? 1 : -1, t: 0, P, phase: 'chamber', u: 0, hit: false, fwd: f, prev: null, foeD };
    this.energy = Math.max(0, this.energy - CFG.kickCost);
  }
  stepKickLeg(leg, hipW, qT, qH, fwd, dt, groundY) {
    const K = this.kick, f = K.fwd, side = { x: f.z * K.side, z: -f.x * K.side };   // (petit écart latéral vers l'extérieur)
    const drop = hipW.y - groundY;
    // positions de la cheville (repère hanche : avant / haut), par phase
    const KEY = K.type === 'kick'
      ? { chamber: { f: 0.3, y: -0.4 }, strike: { f: K.foeD < 2 ? M.clamp(K.foeD - 0.2, 0.75, 1.1) : 0.98, y: -CFG.kickHeight }, recover: { f: 0.15, y: -(drop - 0.1) } }
      : { chamber: { f: -0.18, y: -(drop - 0.12) }, strike: { f: M.clamp((K.foeD ?? 0.7) - 0.45, 0.18, 0.42), y: -0.4 }, recover: { f: 0.05, y: -(drop - 0.1) } };
    const order = ['chamber', 'strike', 'recover'], i = order.indexOf(K.phase);
    const fromK = i === 0 ? { f: 0, y: -(drop - 0.08) } : KEY[order[i - 1]], toK = KEY[K.phase];
    const e = M.smooth(Math.min(1, K.u * (K.phase === 'strike' ? 1.4 : 1.5)));
    const a = { f: M.lerp(fromK.f, toK.f, e), y: M.lerp(fromK.y, toK.y, e) };
    const ank = { x: hipW.x + f.x * a.f + side.x * 0.06, y: Math.max(groundY + 0.08, hipW.y + a.y), z: hipW.z + f.z * a.f + side.z * 0.06 };
    const fw3 = { x: f.x, y: 0, z: f.z };
    const ik = legIK(hipW, ank, fw3);
    const fast = K.phase === 'strike' ? CFG.kickSpeed : K.phase === 'chamber' ? 1.8 : 1;
    const mw = CFG.swingMaxW * fast, mt = CFG.steerMaxTorque * (K.phase === 'strike' ? 1.6 : 1.1);
    this.steer(leg.hip, this.clampTwistWorld(ik.q, qT, TWIST.hip), dt, 1, mw, CFG.swingTau * 0.7, mt, CFG.steerReact * 0.6);
    this.steer(leg.knee, M.qmul(ik.q, M.qaxis(1, 0, 0, ik.k)), dt, 1, mw, CFG.swingTau * 0.7, mt, CFG.steerReact * 0.6);
    // pied : pointe tendue pour le coup de pied, pied relâché pour le genou
    const qF = M.qmul(M.qaxis(0, 1, 0, Math.atan2(f.x, f.z)), M.qaxis(1, 0, 0, K.type === 'kick' && K.phase === 'strike' ? -0.5 : 0.3));
    this.steer(leg.ankle, qF, dt, 0.5);
    K.knee = this.jointWorld(leg.knee);
  }

  // Cadence : plus on va vite, plus le pas est court dans le temps (et long dans l'espace)
  gaitSpeed() { const v = this.parts.trunk.rb.linvel(); return Math.max(Math.hypot(v.x, v.z), Math.hypot(this.vDes.x, this.vDes.z)); }
  gaitT() { return M.clamp(CFG.gaitT0 - CFG.gaitTk * this.gaitSpeed(), CFG.gaitTmin, CFG.gaitT0); }
  gaitDS() { return M.clamp(CFG.doubleSupport * (1 - this.gaitSpeed() / 2), 0, CFG.doubleSupport); }
  startSwing(leg) {
    if (this.kick) return;   // (pendant un coup de pied, l'autre jambe reste plantée)
    const f = leg.foot.rb.translation();
    const walking = Math.hypot(this.vDes.x, this.vDes.z) > 0.2;
    const T0 = walking ? this.gaitT() : CFG.swingTime;
    leg.anchor = null;
    leg.swing = { t: 0, T: T0 * (1 + this.dk() * 0.2 * (this.rng() - 0.3)), start: { x: f.x, z: f.z },
      noise: { x: (this.rng() - 0.5) * 2 * CFG.stepNoise * (this.dLeg ?? this.dk()), z: (this.rng() - 0.5) * 2 * CFG.stepNoise * (this.dLeg ?? this.dk()) } };
  }

  // Où poser le pied : point de capture, écartement latéral garanti, longueur max
  stepTarget(leg, com, vH, Tc, fwd, right, fp) {
    const other = this.legs.find((l) => l !== leg);
    const of = other.foot.rb.translation();
    const ev = { x: vH.x - this.vDes.x, z: vH.z - this.vDes.z };
    let x, z;
    if (CFG.useRaibert && Math.hypot(this.vDes.x, this.vDes.z) > 0.2) {
      // en marche/course : le pied se pose devant la hanche de la moitié du chemin parcouru pendant l'appui
      // (+ correction si on va plus vite ou moins vite que voulu) -> les pieds suivent exactement le déplacement
      const hp = this.jointWorld(leg.hip), Ts = leg.swing.T, rem = Math.max(0, Ts - leg.swing.t);
      // durée d'appui à venir : celle de l'horloge de foulée (sinon ~ durée du pas)
      const Tst = leg.swing.gait && this.gaitF ? (1 - this.gaitSF) / this.gaitF : Ts;
      x = hp.x + vH.x * (rem + Tst * CFG.raibertK) + ev.x * CFG.raibertV + leg.swing.noise.x;
      z = hp.z + vH.z * (rem + Tst * CFG.raibertK) + ev.z * CFG.raibertV + leg.swing.noise.z;
    } else {
      x = com.x + vH.x * Tc * CFG.stepGain + ev.x * CFG.stepVelGain + leg.swing.noise.x;
      z = com.z + vH.z * Tc * CFG.stepGain + ev.z * CFG.stepVelGain + leg.swing.noise.z;
    }
    // écartement : le pied gauche reste à GAUCHE du pied droit dans le repère du bassin (les jambes ne se croisent jamais,
    // même en pas chassé ou à reculons)
    const qP = this.parts.trunk.rb.rotation(), lx = M.qrot(qP, { x: 1, y: 0, z: 0 }), ll = Math.hypot(lx.x, lx.z) || 1;
    const left = { x: lx.x / ll, z: lx.z / ll };
    // pas de recalage : le pied revient sous sa hanche, de son côté (largeur de garde normale)
    if (leg.swing.fix) { x = com.x + left.x * leg.s * CFG.stanceFixWidth; z = com.z + left.z * leg.s * CFG.stanceFixWidth; }
    // poutre étroite : les pieds se posent l'un devant l'autre sur la ligne de la poutre (presque sans écart)
    if (this.narrowLine) { const L = this.narrowLine, dx = x - L.p.x, dz = z - L.p.z, al = dx * L.u.x + dz * L.u.z, lat = M.clamp(-dx * L.u.z + dz * L.u.x, -0.03, 0.03) + leg.s * 0.015;
      x = L.p.x + L.u.x * al - L.u.z * lat; z = L.p.z + L.u.z * al + L.u.x * lat;
      const hip = this.jointWorld(leg.hip), ddx = x - hip.x, ddz = z - hip.z, dl = Math.hypot(ddx, ddz); if (dl > 0.42) { x = hip.x + ddx / dl * 0.42; z = hip.z + ddz / dl * 0.42; } return { x, z }; }
    const latRel = (x - of.x) * left.x + (z - of.z) * left.z;
    const walkingNow = Math.hypot(this.vDes.x, this.vDes.z) > 0.2;
    const minLat = walkingNow ? CFG.stanceWidth * 1.6 * leg.s : leg.s * -0.04;   // rattrapage : on peut croiser un peu les jambes
    if (leg.s > 0 ? latRel < minLat : latRel > minLat) { x += (minLat - latRel) * left.x; z += (minLat - latRel) * left.z; }
    // longueur max depuis la hanche
    const hip = this.jointWorld(leg.hip);
    const dx = x - hip.x, dz = z - hip.z, dl = Math.hypot(dx, dz), maxL = CFG.maxStep + CFG.maxStepRun * Math.min(1, this.gaitSpeed() / 4);
    if (dl > maxL) { x = hip.x + dx / dl * maxL; z = hip.z + dz / dl * maxL; }
    return { x, z };
  }

  // Relevé : aidé (comme quasiment tous les jeux), puis les jambes reprennent le poids
  stepGetup(dt, { qT, wT, tilt, com, qH, fwd }) {
    const trunk = this.parts.trunk.rb, u = M.clamp(this.stateTime / CFG.getupTime, 0, 1), d = this.dk();
    const bal = M.smooth(u * CFG.getupBalK) * (1 - 0.3 * d * Math.abs(this.n.legL(this.t * 3)));
    const crouch = u < 0.5 ? 1 : 1 - M.smooth((u - 0.5) / 0.5);
    const tp = trunk.translation();
    const h = this.ray(tp, 3);
    const hT = M.lerp(0.38, 0.95, M.smooth((u - 0.25) / 0.75));
    // fin du relevé : l'aide qui soulève diminue et les jambes reprennent le poids progressivement
    const handoff = M.clamp((this.stateTime / CFG.getupTime - 0.9) / 0.5, 0, 1);
    const F = M.clamp(this.mass * CFG.gravity * 0.9 * (1 - handoff * 0.85) + 2500 * (hT - h) * (1 - handoff * 0.7) - 250 * trunk.linvel().y, 0, this.mass * CFG.gravity * 2) * bal * (0.35 + 0.65 * (this.muscle ?? 1));
    // on ne glisse pas en se relevant : amortissement horizontal
    const tv = trunk.linvel();
    trunk.applyImpulse({ x: -tv.x * this.mass * 4 * bal * dt, y: F * dt, z: -tv.z * this.mass * 4 * bal * dt }, true);
    const up = M.qrot(qT, UP), ax = M.vcross(up, UP);
    const tq = M.vclampLen({ x: (CFG.getupTorque * ax.x - CFG.getupTorque * 0.12 * wT.x) * bal, y: 0, z: (CFG.getupTorque * ax.z - CFG.getupTorque * 0.12 * wT.z) * bal }, CFG.getupTorque * 0.7);
    trunk.applyTorqueImpulse(M.vscale(tq, dt), true);
    // peu de ragdoll pendant le relevé : on calme les rotations du tronc et des membres
    { const k = Math.max(0, 1 - CFG.getupCalm * dt * bal); for (const p of this.list) { const w = p.rb.angvel(); p.rb.setAngvel({ x: w.x * k, y: w.y * k, z: w.z * k }, true); } }
    const g = M.lerp(CFG.fallenStiffness, 1, M.smooth(u * 3));
    for (const leg of this.legs) {
      const hip = this.jointWorld(leg.hip);
      const D = M.lerp(0.45, 0.82, 1 - crouch);
      const ik = legIK(hip, { x: hip.x + leg.s * 0.02, y: hip.y - D, z: hip.z + 0.05 * crouch }, fwd);
      this.applyJoint(leg.hip, this.pd(leg.hip, ik.q, dt, g, JOINTS.hip, true), dt);
      this.applyJoint(leg.knee, this.pd(leg.knee, M.qaxis(1, 0, 0, ik.k), dt, g), dt);
      this.applyJoint(leg.ankle, this.pd(leg.ankle, qH, dt, g, JOINTS.ankle, true), dt);
    }
  }

  // Pilotage en vitesse angulaire vers une orientation monde (moteur implicite, toujours stable)
  steer(j, qDes, dt, k = 1, maxW = CFG.swingMaxW, tau = CFG.swingTau, maxT = CFG.steerMaxTorque, react = CFG.steerReact) {
    const rb = j.child.rb, pr = j.parent.rb;
    const e = M.qlog(M.qmul(qDes, M.qconj(rb.rotation())));
    const w = rb.angvel(), wp = pr.angvel(), v0 = rb.linvel();
    // vitesse voulue = vitesse du parent + correction (relative), plafonnée
    const wd = M.vadd(wp, M.vclampLen(M.vscale(e, 1 / tau), maxW));
    const a = Math.min(1, CFG.swingBlend * k * dt * 240);
    // moteur à couple LIMITÉ : un obstacle (le sol, un autre corps) arrête le membre au lieu d'être poussé avec une force infinie
    const I = (j.isub[0] + j.isub[2]) * 0.5;
    const dw = M.vclampLen({ x: (wd.x - w.x) * a, y: (wd.y - w.y) * a, z: (wd.z - w.z) * a }, maxT * dt / I);
    const wn = M.vadd(w, dw);
    rb.setAngvel(wn, true);
    // vitesse linéaire cohérente avec une rotation autour de l'articulation (sinon le solveur l'annule)
    const jw = this.jointWorld(j), pc = pr.translation(), vp = pr.linvel();
    const vj = M.vadd(vp, M.vcross(wp, M.vsub(jw, pc)));
    const vn = M.vadd(vj, M.vcross(wn, M.vsub(rb.translation(), jw)));
    rb.setLinvel(vn, true);
    // réaction : l'élan donné au membre est repris au corps (conservation de la quantité de mouvement)
    if (react > 0) {
      const m = j.child.mass, dv = M.vsub(vn, v0);
      // jambes : seulement l'élan horizontal, appliqué au centre du tronc (sinon il bascule) ; bras : complet
      if (j.type === 'hip' || j.type === 'knee' || j.type === 'ankle') pr.applyImpulse({ x: -dv.x * m * react, y: 0, z: -dv.z * m * react }, true);
      else { pr.applyImpulseAtPoint(M.vscale(dv, -m * react), jw, true); pr.applyTorqueImpulse(M.vscale(dw, -I * react * 0.5), true); }
    }
  }


  push(impulse, point, partName = 'trunk') {
    const rb = this.parts[partName].rb;
    if (point) rb.applyImpulseAtPoint(impulse, point, true); else rb.applyImpulse(impulse, true);
    // une poussée extérieure fait perdre le contrôle en proportion
    const J = Math.hypot(impulse.x, impulse.z), pw = Math.min(1, J / (this.mass * 2.5));
    this.ctrlLoss = Math.max(this.ctrlLoss || 0, CFG.hitCtrlLoss * pw);
    if (pw > 0.6) for (const l of this.legs) { l.buckleDur = 0.2 + 0.4 * pw; l.buckle = l.buckleDur; }
    // même règle que pour un coup reçu : au-delà du seuil de ragdoll, on part au sol avec l'élan
    if (J >= CFG.ragdollImpulse && (this.state === STATE.STAND || this.state === STATE.AIR || this.state === STATE.GETUP) && !this.noRagdoll) { this.fallCause = 'impact'; this.setState(STATE.FALLEN); }
  }
}

// Vitesse initiale pour toucher une cible (tir tendu), avec anticipation de son déplacement
function ballistic(from, to, tv, speed, g) {
  let tgt = { ...to };
  for (let it = 0; it < 3; it++) {
    const dx = tgt.x - from.x, dz = tgt.z - from.z, dy = tgt.y - from.y, x = Math.hypot(dx, dz);
    const s2 = speed * speed, disc = s2 * s2 - g * (g * x * x + 2 * dy * s2);
    const th = disc >= 0 ? Math.atan2(s2 - Math.sqrt(disc), g * x) : Math.PI / 4;
    const T = x / Math.max(0.1, speed * Math.cos(th));
    if (it === 2 || !tv) return { x: dx / (x || 1) * speed * Math.cos(th), y: speed * Math.sin(th), z: dz / (x || 1) * speed * Math.cos(th) };
    tgt = { x: to.x + tv.x * T, y: to.y, z: to.z + tv.z * T };
  }
}
