// Humain ragdoll ACTIF ivre.
// Le joueur ne contrôle pas le corps : il donne une intention (direction, saut, relevé),
// et des contrôleurs PD imparfaits essaient de l'exécuter.
import { CFG, JOINTS, GROUP, groups } from './config.js';
import * as M from './math.js';

export const STATE = { STAND: 'debout', AIR: 'en l\'air', FALLEN: 'au sol', GETUP: 'se relève' };

// Squelette au repos (personnage face à +Z, gauche = +X). y=0 = sol.
function skeleton() {
  const P = [];
  P.push({ name: 'pelvis', shape: 'box', size: [0.15, 0.09, 0.1], pos: [0, 1.0, 0], mass: 12 });
  P.push({ name: 'torso', shape: 'capsule', size: [0.1, 0.15], pos: [0, 1.33, 0], mass: 26, parent: 'pelvis', joint: 'spine', jpos: [0, 1.1, 0] });
  P.push({ name: 'head', shape: 'ball', size: [0.11], pos: [0, 1.72, 0], mass: 5, parent: 'torso', joint: 'neck', jpos: [0, 1.6, 0] });
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    P.push({ name: 'uarm' + side, shape: 'capsule', size: [0.1, 0.05], pos: [0.24 * s, 1.35, 0], mass: 2.5, parent: 'torso', joint: 'shoulder', jpos: [0.24 * s, 1.49, 0], side: s });
    P.push({ name: 'farm' + side, shape: 'capsule', size: [0.09, 0.045], pos: [0.24 * s, 1.08, 0], mass: 1.8, parent: 'uarm' + side, joint: 'elbow', jpos: [0.24 * s, 1.21, 0], hinge: [-2.4, 0.05], side: s });
    P.push({ name: 'thigh' + side, shape: 'capsule', size: [0.15, 0.07], pos: [0.1 * s, 0.72, 0], mass: 8, parent: 'pelvis', joint: 'hip', jpos: [0.1 * s, 0.93, 0], side: s });
    P.push({ name: 'shin' + side, shape: 'capsule', size: [0.15, 0.055], pos: [0.1 * s, 0.29, 0], mass: 4, parent: 'thigh' + side, joint: 'knee', jpos: [0.1 * s, 0.5, 0], hinge: [-0.05, 2.5], side: s });
    P.push({ name: 'foot' + side, shape: 'box', size: [0.05, 0.035, 0.11], pos: [0.1 * s, 0.035, 0.05], mass: 1.2, parent: 'shin' + side, joint: 'ankle', jpos: [0.1 * s, 0.08, 0], side: s, friction: 1.2 });
  }
  return P;
}
const LEG = 0.85; // longueur hanche -> sol
const L1 = 0.43, L2 = 0.42; // cuisse, tibia
// IK de jambe : pour une distance hanche-cheville D, renvoie l'angle du genou et la flexion de hanche
// qui gardent la cheville sous la hanche.
function legIK(D) {
  D = M.clamp(D, 0.3, L1 + L2 - 0.002);
  const ck = M.clamp((D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1);
  const k = Math.acos(ck);
  const a = Math.asin(M.clamp(L2 * Math.sin(k) / D, -1, 1));
  return { k, a };
}

export class Humanoid {
  constructor(R, world, { index = 0, position = { x: 0, y: 0, z: 0 }, heading = 0, seed = 1, color = 0xd08050 } = {}) {
    this.R = R; this.world = world; this.index = index; this.color = color;
    this.bit = GROUP.charBit(index);
    this.groups = groups(this.bit, 0xffff & ~this.bit);
    this.rayGroups = groups(GROUP.STATIC, 0xffff & ~this.bit & ~GROUP.BALL);
    this.parts = {}; this.list = []; this.joints = [];
    this.build(position, heading);

    const rng = M.makeRng(seed * 9301 + 49297);
    this.rng = rng;
    this.n = { leanX: M.makeNoise(rng, 0.35), leanZ: M.makeNoise(rng, 0.3), head: M.makeNoise(rng, 0.25), speed: M.makeNoise(rng, 0.4), wobble: M.makeNoise(rng, 0.5), arms: M.makeNoise(rng, 0.6), neck: M.makeNoise(rng, 0.5) };
    this.input = { x: 0, z: 0, jump: false, getup: false };
    this.state = STATE.STAND; this.stateTime = 0; this.t = rng() * 100;
    this.heading = heading; this.vDes = { x: 0, z: 0 };
    this.energy = CFG.energyMax; this.phase = 0; this.jumpLock = 0;
    this.getupFail = false; this.falls = 0;
    this.debug = {};
  }

  build(pos, heading) {
    const R = this.R, W = this.world;
    const qy = M.qaxis(0, 1, 0, heading);
    const skel = skeleton();
    const world = (p) => M.vadd(pos, M.qrot(qy, { x: p[0], y: p[1], z: p[2] }));
    for (const p of skel) {
      const wp = world(p.pos);
      const rb = W.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(wp.x, wp.y, wp.z).setRotation(qy)
        .setLinearDamping(0.05).setAngularDamping(0.6).setCanSleep(false));
      let cd;
      if (p.shape === 'box') cd = R.ColliderDesc.cuboid(...p.size);
      else if (p.shape === 'capsule') cd = R.ColliderDesc.capsule(p.size[0], p.size[1]);
      else cd = R.ColliderDesc.ball(p.size[0]);
      cd.setMass(p.mass).setFriction(p.friction ?? 0.7).setRestitution(0.05).setCollisionGroups(this.groups);
      W.createCollider(cd, rb);
      const part = { ...p, rb, children: [] };
      this.parts[p.name] = part; this.list.push(part);
    }
    // Articulations
    for (const p of skel) {
      if (!p.parent) continue;
      const parent = this.parts[p.parent], child = this.parts[p.name];
      const a1 = { x: p.jpos[0] - parent.pos[0], y: p.jpos[1] - parent.pos[1], z: p.jpos[2] - parent.pos[2] };
      const a2 = { x: p.jpos[0] - p.pos[0], y: p.jpos[1] - p.pos[1], z: p.jpos[2] - p.pos[2] };
      const jd = p.hinge ? R.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(a1, a2);
      const j = W.createImpulseJoint(jd, parent.rb, child.rb, true);
      if (p.hinge) j.setLimits(p.hinge[0], p.hinge[1]);
      j.setContactsEnabled(false);
      parent.children.push(child);
      this.joints.push({ name: p.name, type: p.joint, parent, child, jpos: p.jpos, target: M.qid(), ieff: 0, side: p.side || 0 });
    }
    // Inertie par axe (repère local, au repos) autour de chaque articulation :
    //  - sub : sous-arbre entier (pour la raideur visée)
    //  - own : segment seul (borne pour la stabilité numérique)
    const inertia = (b) => {
      const m = b.mass, [a, c, e] = b.shape === 'box' ? b.size : [0, 0, 0];
      if (b.shape === 'box') return [m / 3 * (c * c + e * e), m / 3 * (a * a + e * e), m / 3 * (a * a + c * c)];
      if (b.shape === 'ball') { const i = 0.4 * m * b.size[0] ** 2; return [i, i, i]; }
      const r = b.size[1], L = 2 * b.size[0] + r; const ix = m * (3 * r * r + L * L) / 12; return [ix, 0.5 * m * r * r, ix];
    };
    const about = (b, jp) => {
      const d = [b.pos[0] - jp[0], b.pos[1] - jp[1], b.pos[2] - jp[2]], I = inertia(b);
      return [I[0] + b.mass * (d[1] ** 2 + d[2] ** 2), I[1] + b.mass * (d[0] ** 2 + d[2] ** 2), I[2] + b.mass * (d[0] ** 2 + d[1] ** 2)];
    };
    const subtree = (part, acc = []) => { acc.push(part); part.children.forEach((c) => subtree(c, acc)); return acc; };
    for (const j of this.joints) {
      j.iown = about(j.child, j.jpos);
      j.isub = [0, 0, 0];
      for (const b of subtree(j.child)) { const I = about(b, j.jpos); for (let k = 0; k < 3; k++) j.isub[k] += I[k]; }
    }
    this.mass = this.list.reduce((s, p) => s + p.mass, 0);
  }

  // --- Lecture d'état ---
  com() {
    let x = 0, y = 0, z = 0, vx = 0, vy = 0, vz = 0;
    for (const p of this.list) { const t = p.rb.translation(), v = p.rb.linvel(); x += t.x * p.mass; y += t.y * p.mass; z += t.z * p.mass; vx += v.x * p.mass; vy += v.y * p.mass; vz += v.z * p.mass; }
    const m = this.mass; return { p: { x: x / m, y: y / m, z: z / m }, v: { x: vx / m, y: vy / m, z: vz / m } };
  }
  groundHeight() {
    const t = this.parts.pelvis.rb.translation();
    const ray = new this.R.Ray({ x: t.x, y: t.y, z: t.z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, 3, true, undefined, this.rayGroups);
    return hit ? hit.timeOfImpact : 99;
  }

  // Raccourcissement de la jambe en phase de balancier (lève le pied)
  swingLift(sd) {
    const ph = this.phase + (sd > 0 ? 0 : Math.PI);
    return Math.max(0, Math.cos(ph)) * Math.min(1, this._speed * 0.8) * CFG.kneeLift * 0.25;
  }

  setState(s) { this.state = s; this.stateTime = 0; if (s === STATE.FALLEN) this.falls++; }

  // --- Boucle de contrôle, appelée à chaque sous-pas physique ---
  step(dt) {
    this.t += dt; this.stateTime += dt;
    const d = CFG.drunk, t = this.t;
    this.energy = Math.min(CFG.energyMax, this.energy + CFG.energyRegen * dt);
    this.jumpLock = Math.max(0, this.jumpLock - dt);

    const pel = this.parts.pelvis.rb, tor = this.parts.torso.rb;
    const qT = tor.rotation(), qP = pel.rotation();
    const upT = M.qrot(qT, { x: 0, y: 1, z: 0 });
    const tilt = Math.acos(M.clamp(upT.y, -1, 1)) * 57.2958;
    const h = this.groundHeight();
    const grounded = h < CFG.standHeight + 0.12;
    const { v: vCom } = this.com();
    const vH = { x: vCom.x, z: vCom.z };

    // --- Intention lissée + bruit d'ivresse ---
    let ix = this.input.x, iz = this.input.z; const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
    const hn = this.n.head(t) * CFG.headingNoise * d;
    const c = Math.cos(hn), s = Math.sin(hn);
    const spd = CFG.walkSpeed * (1 + 0.3 * d * this.n.speed(t));
    const want = { x: (ix * c + iz * s) * spd, z: (-ix * s + iz * c) * spd };
    const k = Math.min(1, dt / CFG.inputLag);
    this.vDes.x += (want.x - this.vDes.x) * k; this.vDes.z += (want.z - this.vDes.z) * k;
    if (il > 0.1) {
      const target = Math.atan2(want.x, want.z);
      let dh = target - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      this.heading += dh * Math.min(1, dt * 3.0);
    }

    // --- Machine à états ---
    const st = this.state;
    // Décalage horizontal centre de masse / pieds : au-delà, l'équilibre est perdu
    const fl = this.parts.footL.rb.translation(), fr = this.parts.footR.rb.translation();
    const comP = this.com().p;
    const off = Math.hypot(comP.x - (fl.x + fr.x) / 2, comP.z - (fl.z + fr.z) / 2);
    const verr = Math.hypot(vH.x - this.vDes.x, vH.z - this.vDes.z);
    this.lossT = (off > CFG.fallOffset || verr > CFG.fallSpeed) && grounded ? (this.lossT || 0) + dt : 0;
    if (st === STATE.STAND || st === STATE.AIR) {
      if (tilt > CFG.fallTilt || (grounded && h < CFG.fallHeight) || this.lossT > CFG.fallLossTime) this.setState(STATE.FALLEN);
      else if (st === STATE.AIR && grounded && this.jumpLock <= 0) this.setState(STATE.STAND);
      else if (st === STATE.STAND && !grounded && this.stateTime > 0.2 && h > CFG.standHeight + 0.35) this.setState(STATE.AIR);
      else if (st === STATE.STAND && this.input.jump && grounded && this.energy >= CFG.jumpCost && this.jumpLock <= 0) {
        this.energy -= CFG.jumpCost; this.jumpLock = 0.35;
        for (const p of this.list) { const v = p.rb.linvel(); p.rb.setLinvel({ x: v.x, y: Math.max(v.y, 0) + CFG.jumpSpeed, z: v.z }, true); }
        this.setState(STATE.AIR);
      }
    } else if (st === STATE.FALLEN) {
      const pv = pel.linvel(); const still = Math.hypot(pv.x, pv.y, pv.z) < 1.2;
      const quick = this.input.getup && this.stateTime > 0.6 && this.energy >= CFG.getupCost + CFG.quickGetupCost;
      if (quick || (this.stateTime > CFG.fallenMinTime && still && this.energy >= CFG.getupCost)) {
        this.energy -= CFG.getupCost + (quick && this.stateTime <= CFG.fallenMinTime ? CFG.quickGetupCost : 0);
        this.getupFail = this.rng() < CFG.getupFailChance * d;
        this.failAt = 0.35 + this.rng() * 0.35;
        this.heading = Math.atan2(M.qrot(qP, { x: 0, y: 0, z: 1 }).x, M.qrot(qP, { x: 0, y: 0, z: 1 }).z);
        this.setState(STATE.GETUP);
      }
    } else if (st === STATE.GETUP) {
      const u = this.stateTime / CFG.getupTime;
      if (this.getupFail && u > this.failAt) { this.setState(STATE.FALLEN); this.stateTime = CFG.fallenMinTime * 0.4; }
      else if (u >= 1) this.setState(tilt < CFG.fallTilt ? STATE.STAND : STATE.FALLEN);
      else if (u > 0.75 && tilt > CFG.fallTilt + 15) this.setState(STATE.FALLEN);
    }

    // --- Force d'équilibre selon l'état ---
    let bal = 1, crouch = 0, hTarget = CFG.standHeight, gain = 1;
    if (this.state === STATE.FALLEN) { bal = 0; gain = CFG.fallenStiffness; }
    else if (this.state === STATE.AIR) { bal = 0.5; }
    else if (this.state === STATE.GETUP) {
      const u = M.clamp(this.stateTime / CFG.getupTime, 0, 1);
      bal = M.smooth(u * 1.6) * (1 - 0.3 * d * Math.abs(this.n.wobble(t * 3)));
      crouch = u < 0.5 ? 1 : 1 - M.smooth((u - 0.5) / 0.5);
      hTarget = M.lerp(0.5, CFG.standHeight, M.smooth((u - 0.25) / 0.75));
      gain = M.lerp(CFG.fallenStiffness, 1, M.smooth(u * 2));
    }
    // Bousculé : l'équilibre s'effondre quand on va beaucoup plus vite que voulu
    const errNow = Math.hypot(vH.x - this.vDes.x, vH.z - this.vDes.z);
    bal *= 1 - M.clamp((errNow - CFG.stumbleSpeed) / 1.5, 0, 0.75);
    // Ivresse : l'équilibre "flanche" par moments
    bal *= 1 - 0.35 * d * (0.5 + 0.5 * this.n.wobble(t));

    // Titubements brusques
    if (this.state === STATE.STAND && this.rng() < CFG.staggerRate * d * dt) {
      const a = this.rng() * 6.283, sv = CFG.staggerForce * d * (0.5 + this.rng());
      const v = tor.linvel(); tor.setLinvel({ x: v.x + Math.cos(a) * sv, y: v.y, z: v.z + Math.sin(a) * sv }, true);
    }

    // --- Cibles des articulations ---
    const qH = M.qaxis(0, 1, 0, this.heading);
    const qHi = M.qconj(qH);
    const vLoc = M.qrot(qHi, { x: vH.x, y: 0, z: vH.z }); // vitesse dans le repère du cap
    const speed = Math.hypot(vH.x, vH.z); this._speed = speed;
    const err = Math.hypot(vH.x - this.vDes.x, vH.z - this.vDes.z);
    const legsActive = this.state === STATE.STAND || this.state === STATE.AIR;
    if (legsActive && grounded) this.phase += dt * 6.283 * Math.min(2.6, CFG.strideRate * speed + (speed > 0.15 ? 0.5 : 0));

    for (const j of this.joints) {
      let q = M.qid();
      const sd = j.side;
      switch (j.type) {
        case 'spine': q = M.qmul(M.qaxis(1, 0, 0, 0.12 * d * this.n.leanZ(t * 1.3) + crouch * 0.5), M.qaxis(0, 0, 1, 0.1 * d * this.n.leanX(t * 1.2))); break;
        case 'neck': q = M.qmul(M.qaxis(1, 0, 0, 0.35 * d * this.n.neck(t)), M.qaxis(0, 0, 1, 0.3 * d * this.n.neck(t + 17))); break;
        case 'hip': {
          if (this.state === STATE.FALLEN) { q = M.qaxis(1, 0, 0, -0.2); break; }
          const ph = this.phase + (sd > 0 ? 0 : Math.PI);
          const sw = Math.sin(ph);
          const dir = speed > 0.05 ? { x: vLoc.x / speed, z: vLoc.z / speed } : { x: 0, z: 0 };
          const amp = Math.min(0.32, CFG.strideAmp * speed);
          let fx = vLoc.x * CFG.catchGain + dir.x * amp * sw;
          let fz = vLoc.z * CFG.catchGain + dir.z * amp * sw;
          if (this.state === STATE.AIR) { fz = 0.1; fx = 0; }
          const ik = legIK((crouch > 0 ? Math.min(h, hTarget) : h) - 0.15 - this.swingLift(sd));
          const pitch = M.clamp(Math.atan2(fz, LEG), -0.8, 1.2) + ik.a + crouch * 0.5;
          const roll = M.clamp(Math.atan2(fx, LEG), -0.5, 0.5) + sd * 0.04;
          const des = M.qmul(qH, M.qmul(M.qaxis(1, 0, 0, -pitch), M.qaxis(0, 0, 1, roll)));
          q = M.qmul(M.qconj(this.parts.pelvis.rb.rotation()), des);
          break;
        }
        case 'knee': {
          if (this.state === STATE.FALLEN) { q = M.qaxis(1, 0, 0, 0.4); break; }
          const ik = legIK((crouch > 0 ? Math.min(h, hTarget) : h) - 0.15 - this.swingLift(sd));
          const k = ik.k + crouch * 0.6 + (this.state === STATE.AIR ? 0.5 : 0);
          q = M.qaxis(1, 0, 0, k);
          break;
        }
        case 'ankle': {
          if (this.state === STATE.FALLEN) { q = M.qid(); break; }
          q = M.qmul(M.qconj(j.parent.rb.rotation()), qH);
          break;
        }
        case 'shoulder': {
          // Bras ballants + balancier + moulinets quand ça part de travers
          const flail = M.clamp((tilt - 8) / 30 + (err - 0.4) * 0.6, 0, 1) * (this.state === STATE.FALLEN ? 0 : 1);
          const swing = -Math.sin(this.phase + (sd > 0 ? Math.PI : 0)) * Math.min(0.4, speed * 0.3);
          const out = 0.12 + flail * (1.3 + 0.5 * this.n.arms(t * 4 + sd * 3)) + 0.1 * d * this.n.arms(t + sd * 10);
          const fwd = swing + crouch * 0.9 + flail * 0.5 * this.n.arms(t * 5 + sd);
          q = M.qmul(M.qaxis(0, 0, 1, sd * out), M.qaxis(1, 0, 0, -fwd));
          break;
        }
        case 'elbow': q = M.qaxis(1, 0, 0, -0.25 - 0.3 * d * (0.5 + 0.5 * this.n.arms(t * 2 + sd * 5))); break;
      }
      j.target = q;
    }

    // --- Moteurs PD des articulations ---
    const legWeak = 1 - 0.25 * d;
    for (const j of this.joints) {
      const jp = JOINTS[j.type];
      let g = gain * (j.type === 'hip' || j.type === 'knee' || j.type === 'ankle' ? legWeak : 1);
      if (this.state === STATE.FALLEN && j.type === 'neck') g = Math.max(g, 0.3);
      const w = 6.283 * jp.f * CFG.jointFreqScale * Math.sqrt(g);
      const qp = j.parent.rb.rotation(), qc = j.child.rb.rotation(), qci = M.qconj(qc);
      const e = M.qrot(qci, M.qlog(M.qmul(M.qmul(qp, j.target), qci)));       // erreur, repère local enfant
      const wp = j.parent.rb.angvel(), wc = j.child.rb.angvel();
      const wr = M.qrot(qci, { x: wc.x - wp.x, y: wc.y - wp.y, z: wc.z - wp.z }); // vitesse relative, repère local
      const el = [e.x, e.y, e.z], wl = [wr.x, wr.y, wr.z], tl = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        // Raideur visée sur le sous-arbre, plafonnée par l'inertie du segment seul (stabilité)
        const kp = Math.min(j.isub[k] * w * w, 0.4 * j.iown[k] / (dt * dt));
        const kd = Math.min(2 * jp.z * j.isub[k] * w, 0.7 * j.iown[k] / dt);
        tl[k] = kp * el[k] - kd * wl[k];
      }
      let tq = M.qrot(qc, { x: tl[0], y: tl[1], z: tl[2] });
      tq = M.vclampLen(tq, jp.max * Math.max(g, 0.05));
      j.child.rb.applyTorqueImpulse(M.vscale(tq, dt), true);
      // Réaction sur le parent pour les membres (genou, cheville, coude) : évite d'injecter de l'élan
      // dans le corps. Pas pour le bassin/torse (instable car ils reçoivent trop de couples).
      const react = j.parent.name === 'pelvis' || j.parent.name === 'torso' ? CFG.jointReaction : 1;
      if (react > 0) j.parent.rb.applyTorqueImpulse(M.vscale(tq, -dt * react), true);
    }

    if (bal <= 0.001) { this.debug = { tilt, h, speed, bal }; return; }

    // --- Redressement (torse + bassin) vers une verticale qui tangue ---
    const lean = CFG.leanNoise * d;
    const acc = { x: (this.vDes.x - vH.x), z: (this.vDes.z - vH.z) };
    const upTarget = (() => { const x = lean * this.n.leanX(t) + 0.05 * acc.x, z = lean * this.n.leanZ(t) + 0.05 * acc.z; const n = Math.hypot(x, 1, z); return { x: x / n, y: 1 / n, z: z / n }; })();
    const uprightOn = (rb, K, D, max) => {
      const up = M.qrot(rb.rotation(), { x: 0, y: 1, z: 0 });
      const ax = M.vcross(up, upTarget);
      const av = rb.angvel();
      let tq = { x: K * ax.x - D * av.x, y: 0, z: K * ax.z - D * av.z };
      tq = M.vclampLen(M.vscale(tq, bal), max * bal);
      rb.applyTorqueImpulse(M.vscale(tq, dt), true);
    };
    uprightOn(tor, CFG.uprightK, CFG.uprightD, CFG.uprightMax);
    uprightOn(pel, CFG.pelvisUprightK, CFG.pelvisUprightD, CFG.uprightMax * 0.7);
    // Cap (lacet)
    {
      const f = M.qrot(qP, { x: 0, y: 0, z: 1 });
      let dh = this.heading - Math.atan2(f.x, f.z); dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const ty = M.clamp(CFG.yawK * dh - CFG.yawD * pel.angvel().y, -200, 200) * bal;
      pel.applyTorqueImpulse({ x: 0, y: ty * dt, z: 0 }, true);
    }

    // --- Support vertical ---
    if (h < hTarget + CFG.supportReach && this.jumpLock <= 0) {
      const vy = pel.linvel().y;
      let F = this.mass * CFG.gravity * CFG.supportFF + CFG.supportK * (hTarget - h) - CFG.supportD * vy;
      F = M.clamp(F, 0, this.mass * CFG.gravity * 2.2) * bal;
      pel.applyImpulse({ x: 0, y: F * 0.55 * dt, z: 0 }, true);
      tor.applyImpulse({ x: 0, y: F * 0.45 * dt, z: 0 }, true);
    }

    // --- Déplacement horizontal (force limitée = inertie) ---
    const ctrl = this.state === STATE.STAND ? 1 : this.state === STATE.AIR ? CFG.airControl : 0.3;
    let F = { x: (this.vDes.x - vH.x) * this.mass * 4, y: 0, z: (this.vDes.z - vH.z) * this.mass * 4 };
    F = M.vclampLen(F, this.mass * CFG.moveAccel * ctrl * bal);
    pel.applyImpulse({ x: F.x * 0.5 * dt, y: 0, z: F.z * 0.5 * dt }, true);
    tor.applyImpulse({ x: F.x * 0.5 * dt, y: 0, z: F.z * 0.5 * dt }, true);

    this.debug = { tilt, h, speed, bal };
  }

  push(impulse, point, partName = 'torso') {
    const rb = this.parts[partName].rb;
    if (point) rb.applyImpulseAtPoint(impulse, point, true); else rb.applyImpulse(impulse, true);
  }

  reset(position, heading = 0) {
    const qy = M.qaxis(0, 1, 0, heading);
    for (const p of this.list) {
      const wp = M.vadd(position, M.qrot(qy, { x: p.pos[0], y: p.pos[1], z: p.pos[2] }));
      p.rb.setTranslation(wp, true); p.rb.setRotation(qy, true);
      p.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.heading = heading; this.vDes = { x: 0, z: 0 }; this.energy = CFG.energyMax;
    this.setState(STATE.STAND); this.falls = 0;
  }
}
