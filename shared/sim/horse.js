// Joute à la pioche : le cheval. Même idée que les personnages (active ragdoll) : un vrai corps physique articulé
// (tronc, encolure, tête, quatre jambes à deux segments), des moteurs aux articulations qui suivent une allure (pas,
// trot, galop), et un contrôle qui le tient debout tant qu'il a ses sabots au sol. Un gros choc ou un virage trop
// serré lancé à pleine vitesse peut le faire tomber : alors plus rien ne le tient, il s'effondre, puis se relève.
// Repère du cheval : +Z vers l'avant, +X vers la gauche, Y vers le haut. Tous les réglages sont dans HORSE.
import { GROUP, groups } from './config.js';
import * as M from './math.js';

export const HORSE = {
  bodyH: 1.3,          // m : hauteur du centre du tronc au-dessus du sol
  walk: 1.8, trot: 4.6, gallop: 15.5,   // m/s : vitesses des allures (la plus haute = vitesse max : ~47 km/h, une vraie charge)
  accel: 4.9,          // m/s² : accélération max (moins forte près de la vitesse max : voir accelTop)
  accelTop: 0.5,      // part de l'accélération qui reste à pleine vitesse (on s'élance fort, on finit de prendre de la vitesse plus doucement)
  brake: 5.8,          // m/s² : freinage max
  jerk: 5,             // m/s³ : l'accélération / le freinage s'installent progressivement (pas d'à-coup)
  throttleRate: 5, brakeRate: 4.5,   // m/s par seconde de touche : la vitesse voulue monte / descend progressivement
  inputTau: 0.3,      // s : les commandes (gaz, direction) sont lissées comme des mains sur les rênes
  turnWalk: 1.5,       // rad/s : virage max au pas
  turnGallop: 0.55,    // rad/s : virage max au galop (plus on va vite, plus le virage est large)
  turnAcc: 2.6,        // rad/s² : le virage s'installe progressivement (inertie)
  turnSlow: 0.62,      // part de l'adhérence acceptée en virage : au-delà, le cheval ralentit de lui-même pour tenir la courbe
  grip: 0.75,          // adhérence latérale (x g) : au-delà, le cheval glisse dans le virage
  supportK: 5200, supportD: 560,      // ressort qui porte le tronc au-dessus des sabots (souple : le corps rebondit à chaque foulée)
  uprightK: 3300, uprightD: 540, uprightMax: 5200,   // tronc tenu droit, mais souple : il tangue, roule et encaisse
  yawK: 2300, yawD: 620,
  fallTilt: 54,        // degrés : au-delà, le cheval tombe
  fallImpulse: 900,    // N·s : un choc plus fort le fait tomber
  getUpT: 3.2,         // s au sol avant de se relever
  jumpCrouch: 0.2, jumpV: 4.3, jumpVk: 0.1, jumpFwd: 0.8, jumpCD: 0.7,   // saut : flexion (s), élan vertical (m/s, + par m/s de vitesse), poussée avant, temps de récupération
  landHard: 5.6, landFall: 7.6, landTilt: 24, landTiltFall: 34,   // réception : vitesse de chute (m/s) et inclinaison (°) qui font tituber / tomber
  legK: 1400, legD: 60,    // moteurs des jambes (souples : elles plient sous la charge)
  crashDv: 4.2, crashV: 5.0, crashRam: 6.5,   // collision : vitesse perdue d'un coup (m/s, en ~0.1 s) qui fait s'écrouler le cheval lancé (au-dessus de crashV), ou n'importe quel cheval percuté (crashRam)
  crashLimpT: 1.8, crashGetUpT: 4.6,         // après un crash : jambes molles (vrai ragdoll) pendant crashLimpT, debout après crashGetUpT
};
const BROWN = [0xa8683a, 0x8a5634, 0xd0a868, 0xb8b0a4, 0x5a4030, 0xc07a40], MANE = 0x2a1c12, HOOF = 0x2a2420;
const NECK_A = 0.62, HEAD_A = 1.5;   // inclinaison de l'encolure (vers l'avant), et de la tête par rapport à l'encolure
// géométrie (repère du cheval)
const G = { bodyHalf: [0.3, 0.3, 0.88], hipY: -0.24, hips: [[0.19, 0.64], [-0.19, 0.64], [0.19, -0.66], [-0.19, -0.66]], upL: 0.5, loL: 0.52, neckL: 0.85 };
// jambes : 0 avant gauche, 1 avant droite, 2 arrière gauche, 3 arrière droite
const NAMES = ['avant_gauche', 'avant_droite', 'arriere_gauche', 'arriere_droite'];
// décalages de phase des allures (fraction de cycle) et part de l'appui
const GAITS = {
  pas: { off: [0.25, 0.75, 0, 0.5], duty: 0.65, f: (v) => 0.9 + 0.25 * v },
  trot: { off: [0, 0.5, 0.5, 0], duty: 0.5, f: (v) => 1.15 + 0.12 * v },
  galop: { off: [0.42, 0.52, 0, 0.1], duty: 0.34, f: (v) => 1.45 + 0.12 * v },   // (foulée plus rapide et plus longue à pleine vitesse : les jambes suivent le sol)
};

export function createHorse(sim, pos, yaw, coat = 0) {
  const R = sim.R, W = sim.world, H = HORSE, q0 = M.qaxis(0, 1, 0, yaw), col = BROWN[coat % BROWN.length];
  const at = (l) => M.vadd(pos, M.qrot(q0, l));
  const parts = {};
  const add = (name, local, cols, mass, q = q0, kind = 'cheval') => {
    const o = sim.addBody({ kind, pos: at(local), q, mass, friction: 0.7, restitution: 0.05, damping: 0.05, cols });
    o.noGrab = true; o.horsePart = name; o.rb.setAngularDamping(0.6); parts[name] = o; return o;
  };
  const by = H.bodyH;
  add('tronc', { x: 0, y: by, z: 0 }, [
    { shape: 'box', size: G.bodyHalf, color: col },
    { shape: 'box', size: [0.26, 0.05, 0.3], off: [0, 0.33, -0.07], color: 0x5a2a18, vis: true },   // selle
    { shape: 'box', size: [0.07, 0.08, 0.1], off: [0, 0.2, -0.9], color: MANE, vis: true },          // queue
    { shape: 'box', size: [0.07, 0.34, 0.06], off: [0, -0.12, -0.98], color: MANE, vis: true },
    { shape: 'box', size: [0.32, 0.02, 0.36], off: [0, 0.305, -0.05], color: 0x8a2a20, vis: true },     // tapis de selle
    { shape: 'box', size: [0.33, 0.04, 0.04], off: [0, 0.38, -0.36], color: 0x3a1a0c, vis: true }, { shape: 'box', size: [0.2, 0.06, 0.04], off: [0, 0.42, 0.22], color: 0x3a1a0c, vis: true },   // troussequin, pommeau
  ], 320);
  // encolure (penchée vers l'avant) et tête
  const qN = M.qmul(q0, M.qaxis(1, 0, 0, NECK_A)), nBase = { x: 0, y: by + 0.12, z: 0.76 }, nDir = M.qrot(M.qaxis(1, 0, 0, NECK_A), { x: 0, y: 1, z: 0 });
  const nC = M.vadd(nBase, M.vscale(nDir, G.neckL / 2));
  add('encolure', nC, [{ shape: 'box', size: [0.13, G.neckL / 2, 0.19], color: col }, { shape: 'box', size: [0.04, G.neckL / 2, 0.05], off: [0, 0.02, -0.2], color: MANE, vis: true }], 30, qN);
  const hBase = M.vadd(nBase, M.vscale(nDir, G.neckL)), qH = M.qmul(q0, M.qaxis(1, 0, 0, NECK_A + HEAD_A));
  const hC = M.vadd(hBase, M.qrot(M.qaxis(1, 0, 0, NECK_A + HEAD_A), { x: 0, y: 0.26, z: 0 }));
  add('tete', hC, [{ shape: 'box', size: [0.12, 0.3, 0.13], color: col }, { shape: 'box', size: [0.035, 0.07, 0.03], off: [0.07, -0.26, -0.06], color: MANE, vis: true }, { shape: 'box', size: [0.035, 0.07, 0.03], off: [-0.07, -0.26, -0.06], color: MANE, vis: true }, { shape: 'box', size: [0.1, 0.06, 0.12], off: [0, 0.3, 0], color: 0x2a1a10, vis: true }], 18, qH);
  // jambes
  const legs = G.hips.map(([x, z], i) => {
    const hip = { x, y: by + G.hipY, z }, uC = { x, y: hip.y - G.upL / 2, z }, lC = { x, y: hip.y - G.upL - G.loL / 2, z };
    const up = add(`cuisse_${NAMES[i]}`, uC, [{ shape: 'cyl', size: [G.upL / 2, i < 2 ? 0.075 : 0.09], color: col }], 14);
    const lo = add(`canon_${NAMES[i]}`, lC, [{ shape: 'cyl', size: [G.loL / 2 - 0.03, 0.045], color: col }, { shape: 'ball', size: [0.065], off: [0, -G.loL / 2 + 0.04, 0], color: HOOF }], 6);
    return { i, front: i < 2, up, lo, hipLocal: { x, y: G.hipY, z }, contact: false };
  });
  const T = parts.tronc;
  const rev = (a, la, b, lb, lim) => { const j = W.createImpulseJoint(R.JointData.revolute(la, lb, { x: 1, y: 0, z: 0 }), a.rb, b.rb, true); j.setContactsEnabled(false); if (lim) j.setLimits(lim[0], lim[1]); return j; };
  for (const L of legs) {
    L.hipJ = rev(T, L.hipLocal, L.up, { x: 0, y: G.upL / 2, z: 0 }, [-1.1, 1.1]);
    L.kneeJ = rev(L.up, { x: 0, y: -G.upL / 2, z: 0 }, L.lo, { x: 0, y: G.loL / 2, z: 0 }, L.front ? [-0.1, 1.7] : [-1.7, 0.1]);
  }
  // (l'angle d'une charnière se compte depuis l'alignement des deux corps : l'encolure et la tête démarrent déjà inclinées)
  const neckJ = rev(T, { x: 0, y: 0.12, z: 0.76 }, parts.encolure, { x: 0, y: -G.neckL / 2, z: 0 }, [NECK_A - 0.5, NECK_A + 0.6]);
  const headJ = rev(parts.encolure, { x: 0, y: G.neckL / 2, z: 0 }, parts.tete, { x: 0, y: -0.26, z: 0 }, [HEAD_A - 0.6, HEAD_A + 0.6]);
  neckJ.configureMotorPosition(NECK_A, 3000, 250); headJ.configureMotorPosition(HEAD_A, 1200, 100);
  // contacts : aucune partie du cheval ne cogne une autre partie du même cheval
  const own = new Set(); for (const o of Object.values(parts)) for (const c of o.colliders) own.add(c.handle);
  const Hs = { id: ++horseIds, parts, body: T, legs, neckJ, headJ, own, heading: yaw, yawRate: 0, vWant: 0, phase: 0, gait: 'pas', fallen: false, fallT: 0, airT: 0,
    input: { throttle: 0, steer: 0 }, coat, speed: 0, mass: Object.values(parts).reduce((m, o) => m + o.rb.mass(), 0), hits: [] };
  T.horse = Hs; for (const o of Object.values(parts)) o.horse = Hs;
  // pose de repos (repère du cheval, sol à y = 0) : sert à le replacer proprement entre deux manches, quelle que soit la
  // pose (jambe coincée, encolure tordue) dans laquelle il a fini la manche précédente
  { const qi = M.qconj(q0), base = { x: pos.x, y: pos.y, z: pos.z }; Hs.rest = {};
    for (const [name, o] of Object.entries(parts)) Hs.rest[name] = { p: M.qrot(qi, M.vsub(o.rb.translation(), base)), q: M.qmul(qi, o.rb.rotation()) }; }
  // le tronc sert de « siège » au cavalier (siège souple : il peut être désarçonné)
  Object.assign(T, { seatTop: { x: 0, y: 0.42, z: -0.08 }, seatYaw: yaw, vehicle: true, straddle: true, softSeat: true, sitRate: 6, holdForce: 1300, ejectErr: 0.45 });
  // pour sitOn : toutes les parties du cheval ignorent les jambes de son cavalier
  T.colliders = Object.values(parts).flatMap((o) => o.colliders); T.ownCols = T.colliders;
  return Hs;
}

let horseIds = 0;
// franchissement : pendant le saut, les jambes / l'encolure / la tête ne cognent plus les obstacles marqués du bit sim.horsePassBit
export function setJumpPass(Hs, sim, on) {
  const bit = sim?.horsePassBit || Hs._passBit; if (!bit || !!Hs._pass === on) return; Hs._pass = on; Hs._passBit = bit;
  const parts = [...Hs.legs.flatMap((L) => [L.up, L.lo]), Hs.parts.encolure, Hs.parts.tete];
  for (const o of parts) for (const c of o.colliders) { const g = c.collisionGroups(); c.setCollisionGroups((on ? (g & ~bit) : (g | bit)) >>> 0); }
}
// le tronc aussi, mais seulement une fois décollé (vol, début de réception) : un cheval qui fonce dans la clôture sans sauter s'y cogne toujours
export function setTrunkPass(Hs, sim, on) {
  const bit = sim?.horsePassBit || Hs._passBit; if (!bit || !!Hs._tpass === on) return; Hs._tpass = on; Hs._passBit = bit;
  // (le cavalier en selle passe avec lui : ses jambes pendent sous la lisse et l'auraient arraché de la selle ; on rend ensuite
  //  exactement les mêmes collisionneurs, même s'il a quitté la selle entre-temps)
  const cols = on ? [...Hs.body.colliders, ...(Hs.body.occupant?.seat ? (Hs.body.occupant.list || []).flatMap((q) => q.colliders || []) : [])] : (Hs._tpassCols || Hs.body.colliders);
  Hs._tpassCols = on ? cols : null;
  for (const c of cols) { if (!c.isValid || c.isValid()) { const g = c.collisionGroups(); c.setCollisionGroups((on ? (g & ~bit) : (g | bit)) >>> 0); } }
}
// replacer un cheval debout, en pose de repos, à pos (au sol) et cap yaw : toutes les parties reprennent leur place d'origine
// (jamais la pose du moment, qui peut être tordue après une chute ou un coincement), vitesses nulles, tout l'état remis à zéro
export function resetHorse(Hs, pos, yaw) {
  const q0 = M.qaxis(0, 1, 0, yaw);
  setJumpPass(Hs, null, false); setTrunkPass(Hs, null, false);
  for (const [name, o] of Object.entries(Hs.parts)) { const rs = Hs.rest?.[name]; if (!rs) continue; const rb = o.rb;
    rb.setTranslation(M.vadd(pos, M.qrot(q0, rs.p)), true); rb.setRotation(M.qmul(q0, rs.q), true);
    rb.setLinvel({ x: 0, y: 0, z: 0 }, true); rb.setAngvel({ x: 0, y: 0, z: 0 }, true); rb.resetForces?.(true); rb.resetTorques?.(true); rb.wakeUp(); }
  for (const L of Hs.legs) { L.hipJ.configureMotorPosition(0, HORSE.legK, HORSE.legD); L.kneeJ.configureMotorPosition(0, HORSE.legK * 0.6, HORSE.legD * 0.6); L.contact = false; }
  Hs.neckJ.configureMotorPosition(NECK_A, 900, 55); Hs.headJ.configureMotorPosition(HEAD_A, 350, 25);
  Object.assign(Hs, { heading: yaw, yawRate: 0, vWant: 0, speed: 0, phase: 0, gait: 'pas', fallen: false, fallT: 0, fallWhy: null, airT: 0, thrS: 0, steerS: 0, aF: 0,
    stagger: 0, staggerK: 1, bigHit: 0, crashed: false, slide: false, jumpPh: null, jumpT: 0, jumpReq: 0, jumpCD: 0, rear: null, rearDone: false, rearReq: false, rearCD: 0,
    _vh: null, _dvAcc: 0, _spH: 0, _vPrevDir: null, _dvDir: null, hits: [] });
  Hs.input.throttle = 0; Hs.input.steer = 0; Hs.input.jump = false;
  Hs.body.seatYaw = yaw;
}
const tiltOf = (q) => { const u = M.qrot(q, { x: 0, y: 1, z: 0 }); return Math.acos(M.clamp(u.y, -1, 1)) * 57.3; };
function groundBelow(sim, Hs, p, len) {
  const R = sim.R, ray = new R.Ray({ x: p.x, y: p.y, z: p.z }, { x: 0, y: -1, z: 0 });
  const h = sim.world.castRay(ray, len, true, undefined, groups(GROUP.STATIC, GROUP.STATIC), undefined, undefined, (c) => !Hs.own.has(c.handle));
  return h ? p.y - h.timeOfImpact : null;
}
// un pas de simulation du cheval (avant world.step)
// cabrage : durées (montée, tenue, fin), angle du tronc nez en l'air, montée du garrot, coup de reins, élan à la retombée, marge de bascule
const REAR = { up: 0.42, hold: 0.85, end: 1.3, pitch: 0.72, rise: 0.22, lift: 9, lunge: 1.6, tiltSlack: 30 };
const sstep = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
export function stepHorse(Hs, sim, dt) {
  const H = Hs.cfg || HORSE, T = Hs.body.rb, p = T.translation(), q = T.rotation(), v = T.linvel(), w = T.angvel(), I = Hs.input, m = Hs.mass;
  const fw = { x: Math.sin(Hs.heading), z: Math.cos(Hs.heading) }, vF = v.x * fw.x + v.z * fw.z, vL = -v.x * fw.z + v.z * fw.x;
  Hs.speed = vF;
  // sabots au sol ?
  let nDown = 0;
  for (const L of Hs.legs) { const hp = M.vadd(L.lo.rb.translation(), M.qrot(L.lo.rb.rotation(), { x: 0, y: -G.loL / 2 + 0.04, z: 0 }));
    const g = groundBelow(sim, Hs, { x: hp.x, y: hp.y + 0.1, z: hp.z }, 0.35); L.contact = g != null && hp.y - g < 0.14; if (L.contact) nDown++; }
  const tilt = tiltOf(q);
  // ---- collision à pleine vitesse (autre cheval, mur, lice, gros obstacle) : vitesse perdue d'un coup → le cheval s'écroule en vrai ragdoll ----
  { const pv = Hs._vh || { x: v.x, z: v.z }, dvx = v.x - pv.x, dvz = v.z - pv.z, dv = Math.hypot(dvx, dvz);
    { const ps = Math.hypot(pv.x, pv.z); if (ps > 1.5 && ps >= 0.8 * (Hs._spH || 0)) Hs._vPrevDir = { x: pv.x / ps, z: pv.z / ps }; }
    Hs._vh = { x: v.x, z: v.z }; Hs._spH = Math.max((Hs._spH || 0) * Math.exp(-dt / 0.3), Math.hypot(pv.x, pv.z));   // (vitesse qu'il avait juste avant)
    Hs._dvAcc = (Hs._dvAcc || 0) * Math.exp(-dt / 0.1) + dv; Hs._dvDir = dv > 0.05 ? { x: dvx / dv, z: dvz / dv } : Hs._dvDir;
    if (!Hs.fallen && !((Hs.noCrashUntil || 0) > sim.time) && ((Hs._dvAcc > H.crashDv && Hs._spH > H.crashV) || Hs._dvAcc > H.crashRam)) crashHorse(Hs, sim, Hs._spH, Hs._dvDir, Hs._dvAcc); }
  // ---- chute : trop penché, gros choc, ou plus d'appui ----
  if (!Hs.fallen) {
    // (au grand galop, les sabots touchent peu : tant que le corps reste à sa hauteur au-dessus du sol, il n'est pas « en l'air »)
    const gB = nDown ? null : groundBelow(sim, Hs, { x: p.x, y: p.y, z: p.z }, 3), lowEnough = gB != null && p.y - gB < H.bodyH + 0.3;
    Hs.airT = nDown || (lowEnough && !Hs.jumpPh) ? 0 : Hs.airT + dt;
    if (tilt > H.fallTilt + (Hs.rear ? REAR.tiltSlack : 0) || Hs.airT > (Hs.jumpPh ? 1.8 : 1.2) || Hs.bigHit) { Hs.jumpPh = null; Hs.fallen = true; Hs.fallT = 0; Hs.fallWhy = Hs.bigHit ? 'choc' : tilt > H.fallTilt ? 'déséquilibre' : 'en l’air'; Hs.crashed = Hs.bigHit > 1; Hs.bigHit = 0; /* (gros coup : il s'écroule mou, comme un crash) */ sim.events.push({ type: 'horseFall', why: Hs.fallWhy, pos: { ...p }, t: sim.time }); }
  }
  if (Hs.fallen) {
    Hs.fallT += dt; Hs.vWant = 0; Hs.yawRate = 0; Hs.rear = null;
    setJumpPass(Hs, sim, false); setTrunkPass(Hs, sim, false); if (Hs.body.occupant?.seat) Hs.body.occupant.seat.locked = false;
    // (à terre : les jambes se replient mollement sous le corps, la masse continue son mouvement)
    if (Hs.crashed && Hs.fallT < H.crashLimpT) {   // crash : tout est mou, les jambes battent l'air, l'encolure ballotte (vrai ragdoll)
      for (const L of Hs.legs) { L.hipJ.configureMotorPosition(0, 6, 2); L.kneeJ.configureMotorPosition(0, 4, 1.5); }
      Hs.neckJ.configureMotorPosition(NECK_A, 60, 8); Hs.headJ.configureMotorPosition(HEAD_A, 40, 6);
    } else {
      const fold = Math.min(1, (Hs.fallT - (Hs.crashed ? H.crashLimpT : 0)) / 0.5); for (const L of Hs.legs) { L.hipJ.configureMotorPosition(L.front ? -0.4 * fold : 0.5 * fold, 90, 25); L.kneeJ.configureMotorPosition((L.front ? 1.3 : -1.1) * fold, 70, 18); }
      Hs.neckJ.configureMotorPosition(NECK_A, 200, 40);
    }
    if (Hs.fallT > (Hs.crashed ? H.crashGetUpT : H.getUpT) && Hs.body.rb.linvel().y ** 2 + Hs.body.rb.angvel().y ** 2 < 4) { // se relever : on le redresse doucement au-dessus du sol
      const g = groundBelow(sim, Hs, { x: p.x, y: p.y + 2, z: p.z }, 6) ?? 0;
      const qD = M.qaxis(0, 1, 0, Hs.heading), e = M.qlog(M.qmul(qD, M.qconj(q)));
      T.applyTorqueImpulse(M.vscale({ x: e.x * 6000 - w.x * 1500, y: e.y * 2000 - w.y * 600, z: e.z * 6000 - w.z * 1500 }, dt), true);
      T.applyImpulse({ x: -v.x * m * 2 * dt, y: (m * 9.81 + (g + H.bodyH - p.y) * 6000 - v.y * 1500) * dt, z: -v.z * m * 2 * dt }, true);
      if (tilt < 12 && Math.abs(g + H.bodyH - p.y) < 0.15) { Hs.fallen = false; Hs.crashed = false; Hs.airT = 0; Hs._dvAcc = 0; Hs._spH = 0; Hs._vh = null; sim.events.push({ type: 'horseUp', pos: { ...p }, t: sim.time }); }
    }
    return;
  }
  // ---- commandes lissées (comme des mains sur les rênes) : gaz / frein et direction se fondent les uns dans les autres ----
  const kIn = Math.min(1, dt / H.inputTau);
  Hs.thrS = (Hs.thrS || 0) + (M.clamp(I.throttle || 0, -1, 1) - (Hs.thrS || 0)) * kIn;
  Hs.steerS = (Hs.steerS || 0) + (M.clamp(I.steer || 0, -1, 1) - (Hs.steerS || 0)) * kIn;
  const sp = Math.max(0, vF), k = M.clamp((sp - H.walk) / (H.gallop - H.walk), 0, 1);
  Hs.vWant = M.clamp(Hs.vWant + Hs.thrS * (Hs.thrS > 0 ? H.throttleRate : H.brakeRate) * dt, 0, H.gallop);
  // virage : la vitesse de rotation suit la direction en douceur (montée et relâche en courbe en S)
  let maxTurn0 = H.turnWalk + (H.turnGallop - H.turnWalk) * k;
  // turnRadius (attelage long et lourd) : on ne tourne pas plus vite que ce que la vitesse réelle permet sur ce rayon
  // (à faible vitesse, plus de pivot brusque sur place : le cap change au rythme où l'attelage avance)
  if (H.turnRadius) maxTurn0 = Math.min(maxTurn0, Math.max(sp, H.turnMinV ?? 1.2) / H.turnRadius);
  const maxTurn = H.turnGripCap ? Math.min(maxTurn0, H.turnGripCap * H.grip * 9.81 / Math.max(sp, 1)) : maxTurn0, wantRate = Hs.steerS * maxTurn;
     // (turnGripCap : on ne demande jamais un virage que les sabots ne peuvent pas tenir : pas de dérapage)
  Hs.yawRate += M.clamp((wantRate - Hs.yawRate) * Math.min(1, dt * (H.turnSmooth || 3.5)), -H.turnAcc * dt, H.turnAcc * dt);
  Hs.heading += Hs.yawRate * dt;
  // dans une courbe trop serrée pour sa vitesse, le cheval ralentit de lui-même (au lieu de glisser) ; il repart en sortie de virage
  const latCap = H.turnSlow * H.grip * 9.81, vTurn = Math.abs(Hs.yawRate) > 0.08 ? latCap / Math.abs(Hs.yawRate) : 99;
  const vAim = Math.min(Hs.vWant, Math.max(H.trot + 1.2, vTurn));   // (jamais en dessous d'un bon trot : on ralentit, on ne cale pas)
  // ---- saut : flexion des jambes, impulsion, vol jambes repliées, réception (bonne ou mauvaise selon chute et équilibre) ----
  Hs.jumpCD = Math.max(0, (Hs.jumpCD || 0) - dt);
  if (I.jump) Hs.jumpReq = 0.35; Hs.jumpReq = Math.max(0, (Hs.jumpReq || 0) - dt);   // (appui mémorisé un instant)
  if (Hs.jumpReq > 0 && !Hs.jumpPh && nDown >= 1 && Hs.jumpCD <= 0) { Hs.jumpReq = 0; Hs.jumpPh = 'flexion'; Hs.jumpT = 0; sim.events.push({ type: 'horseJump', pos: { ...p }, t: sim.time }); }
  if (Hs.jumpPh) Hs.jumpT += dt;
  // (flexion plus brève à grande vitesse : au galop, 0.2 s = plus de 2 m parcourus, le poitrail arrivait sur l'obstacle avant d'avoir décollé)
  const crouchT = H.jumpCrouch * M.clamp(1 - sp / 22, 0.5, 1);
  if (Hs.jumpPh === 'flexion' && Hs.jumpT > crouchT) {
    // (jumpBoost : élan avant supplémentaire, pour un saut pris presque à l'arrêt, au pied d'une clôture)
    const vUp = H.jumpV + H.jumpVk * sp + (Hs.jumpBoost ? 0.6 : 0), fwd = H.jumpFwd + (Hs.jumpBoost || 0); Hs.jumpBoost = 0;
    for (const o of Object.values(Hs.parts)) { const mo = o.rb.mass(); o.rb.applyImpulse({ x: fw.x * fwd * mo, y: mo * Math.max(0, vUp - v.y), z: fw.z * fwd * mo }, true); }
    // le cavalier saute AVEC son cheval (même élan) : sinon la selle part sans lui, il reste en arrière et passe seul l'obstacle
    const occ = Hs.body.occupant; if (occ?.seat && occ.list) { for (const q of occ.list) { const mo = q.rb.mass(), vq = q.rb.linvel(); q.rb.applyImpulse({ x: fw.x * fwd * mo, y: mo * Math.max(0, vUp - vq.y), z: fw.z * fwd * mo }, true); } }
    Hs.jumpPh = 'vol'; Hs.jumpT = 0;
  }
  // obstacles « à sauter » (clôtures, bit sim.horsePassBit) : jambes, encolure et tête repliées les franchissent pendant le saut ;
  // le tronc, lui, doit vraiment passer au-dessus (sinon il percute, comme avant)
  setJumpPass(Hs, sim, !!Hs.jumpPh && Hs.jumpPh !== 'réception' || (Hs.jumpPh === 'réception' && Hs.jumpT < 0.2));
  setTrunkPass(Hs, sim, Hs.jumpPh === 'vol' || (Hs.jumpPh === 'flexion' && sp > 2) || (Hs.jumpPh === 'réception' && Hs.jumpT < 0.2));   // (flexion lancée : saut un peu tardif, le poitrail ne s'écrase pas sur la lisse)
  if (Hs.body.occupant?.seat) Hs.body.occupant.seat.locked = !!Hs.jumpPh || !!Hs.rear;   // (en saut ou cabré : bien calé en selle, pas éjecté par l'élan)
  if (Hs.jumpPh === 'vol' && Hs.jumpT > 0.18 && nDown >= 2) {
    const fallV = Math.max(0, -v.y), sk = 0.1 * sp, bad = fallV > H.landHard - sk || tilt > H.landTilt - sk * 3, awful = fallV > H.landFall - sk || tilt > H.landTiltFall - sk * 3;   // (plus on arrive vite, plus la réception est délicate)
    if (awful) Hs.bigHit = 1; else if (bad) { Hs.vWant *= 0.6; Hs.aF = 0; const kick = (fallV - (H.landHard - sk)) * 0.5 + 0.4; T.applyTorqueImpulse(M.qrot(q, { x: m * kick * 0.6, y: 0, z: m * kick * 0.25 * Math.sign(Hs.yawRate || 1) }), true); }   // (réception dure : il pique du nez, roule un peu, ralentit net)
    sim.events.push({ type: 'horseLand', pos: { ...p }, hard: bad || awful, v: fallV, t: sim.time });
    Hs.jumpPh = 'réception'; Hs.jumpT = 0; Hs.jumpCD = H.jumpCD;
  }
  if (Hs.jumpPh === 'réception' && Hs.jumpT > 0.35) Hs.jumpPh = null;
  // ---- cabrage (départ de joute : Hs.rearReq) : le cheval se dresse sur les postérieurs, antérieurs qui battent l'air, puis retombe et s'élance ----
  // (rien d'animé : le tronc est amené nez en l'air par le même contrôle d'orientation que d'habitude, les jambes par leurs moteurs ; il reste
  //  sensible aux coups et aux chocs, et peut basculer pour de bon s'il est poussé au mauvais moment)
  Hs.rearCD = Math.max(0, (Hs.rearCD || 0) - dt);
  if (Hs.rearReq && !Hs.rear && !Hs.jumpPh && nDown >= 2 && Hs.rearCD <= 0) { Hs.rear = { t: 0 }; sim.events.push({ type: 'horseRear', hid: Hs.id, pos: { ...p }, t: sim.time }); }
  Hs.rearReq = false;
  let rr = 0;
  if (Hs.rear) {
    const R = Hs.rear; R.t += dt; Hs.vWant = 0;
    rr = R.t < REAR.up ? sstep(R.t / REAR.up) : R.t < REAR.hold ? 1 : 1 - sstep((R.t - REAR.hold) / (REAR.end - REAR.hold));
    // poussée des postérieurs au début : un coup de reins vers le haut, sous le poitrail (le tronc bascule autour des hanches)
    if (R.t < REAR.up * 0.7) { const chest = M.vadd(p, M.qrot(q, { x: 0, y: 0, z: 0.75 })); T.applyImpulseAtPoint({ x: 0, y: m * REAR.lift * dt, z: 0 }, chest, true); }
    if (R.t >= REAR.end) {   // retombée : il s'élance aussitôt (premier bond, puis l'accélération normale prend le relais)
      Hs.rear = null; Hs.rearCD = 3; Hs.vWant = Math.max(Hs.vWant, H.trot + 2); Hs.aF = H.accel;
      for (const o of Object.values(Hs.parts)) { const mo = o.rb.mass(); o.rb.applyImpulse({ x: fw.x * REAR.lunge * mo, y: 0, z: fw.z * REAR.lunge * mo }, true); }
      sim.events.push({ type: 'horseRearEnd', hid: Hs.id, pos: { ...p }, t: sim.time });
    }
  }
  const jp = Hs.jumpPh, sag = rr * REAR.rise + (jp === 'flexion' ? -0.28 * Math.min(1, Hs.jumpT / (H.jumpCrouch * M.clamp(1 - Math.max(0, Hs.speed || 0) / 22, 0.5, 1))) : jp === 'réception' ? -0.18 * Math.sin(Math.PI * Math.min(1, Hs.jumpT / 0.35)) : 0);
  // ---- appui : le tronc est porté au-dessus des sabots au sol (avec le rebond de la foulée) ----
  const g = groundBelow(sim, Hs, { x: p.x, y: p.y, z: p.z }, 3), ph = Hs.phase * Math.PI * 2;
  const bob = Hs.gait === 'galop' ? 0.09 * Math.sin(ph + 0.6) : Hs.gait === 'trot' ? 0.05 * Math.abs(Math.sin(ph * 2)) - 0.025 : 0.018 * Math.sin(ph * 2);
  // (au galop, il y a des instants sans aucun sabot au sol : la foulée continue, l'appui aussi, tant que le corps reste à hauteur normale)
  const glide = !nDown && g != null && sp > H.trot && p.y - g < H.bodyH + 0.18, nEff = glide ? 2 : nDown;
  if (nEff && g != null && jp !== 'vol') {
    const share = Math.max(Math.min(1, 0.35 + 0.25 * nEff), Hs.gait === 'galop' ? 0.95 : Hs.gait === 'trot' ? 0.8 : 0), hErr = g + H.bodyH + bob + sag - p.y, rider = Hs.body.occupant ? Hs.body.occupant.mass * 0.75 : 0;
    const Fy = share * ((m + rider) * 9.81 + H.supportK * hErr) - H.supportD * v.y;
    T.applyImpulse({ x: 0, y: Math.max(0, Fy) * dt, z: 0 }, true);
    // avancer / freiner : l'effort voulu change progressivement (jerk limité), et on accélère moins fort en tournant
    const aTop = 1 - (1 - H.accelTop) * M.clamp(vF / H.gallop, 0, 1), aWant = M.clamp(((Hs.rear ? 0 : vAim) - vF) * 1.8, -H.brake, H.accel * aTop * (1 - 0.45 * Math.abs(Hs.steerS) * k));
    Hs.aF = (Hs.aF || 0) + M.clamp(aWant - (Hs.aF || 0), -H.jerk * dt, H.jerk * dt);
    const aF = Hs.aF * Math.min(1, nEff / (Hs.gait === 'galop' ? 1 : 2));
    // tenir la trajectoire (adhérence latérale limitée : au-delà, glissade)
    const latMax = H.grip * 9.81, aL = M.clamp(-vL * 5, -latMax, latMax) * Math.min(1, nEff / (Hs.gait === 'galop' ? 1 : 2));
    T.applyImpulse({ x: (fw.x * aF - fw.z * aL) * m * dt, y: 0, z: (fw.z * aF + fw.x * aL) * m * dt }, true);
    Hs.slide = Math.abs(vL) > 1.2;
  }
  // ---- tronc tourné vers le cap, souple : il penche dans le virage, se cabre un peu en freinant, plonge en accélérant, tangue au galop ----
  const lean = M.clamp(-Hs.yawRate * sp * 0.075, -0.42, 0.42);
  const rock = Hs.gait === 'galop' ? 0.11 * Math.sin(ph) : Hs.gait === 'trot' ? 0.035 * Math.sin(ph * 2) : 0.015 * Math.sin(ph * 2);
  const pitch = jp === 'vol' ? M.clamp(-v.y * 0.07, -0.32, 0.32) : M.clamp(-(Hs.aF || 0) * 0.042, -0.2, 0.2) + rock - REAR.pitch * rr;   // (cabré : nez en l'air)   // (en vol : nez en l'air à la montée, vers le sol à la descente)
  const qD = M.qmul(M.qaxis(0, 1, 0, Hs.heading), M.qmul(M.qaxis(0, 0, 1, lean), M.qaxis(1, 0, 0, pitch)));
  Hs.stagger = Math.max(0, (Hs.stagger || 0) - dt); if (Hs.stagger <= 0) Hs.staggerK = 1;
  const stK = Hs.stagger > 0 ? (Hs.staggerK ?? 0.45) : 1;   // (sonné par un coup : il se tient beaucoup moins bien, il peut basculer pour de bon)
  const e = M.qlog(M.qmul(qD, M.qconj(q))), kk = (nEff ? 1 : jp === 'vol' ? 0.55 : 0.25) * stK;
  T.applyTorqueImpulse(M.vscale(M.vclampLen({ x: (e.x * H.uprightK - w.x * H.uprightD) * kk, y: e.y * H.yawK - w.y * H.yawD, z: (e.z * H.uprightK - w.z * H.uprightD) * kk }, H.uprightMax), dt), true);
  // ---- allure et jambes ----
  Hs.gait = sp < (H.walk + H.trot) / 2 ? 'pas' : sp < (H.trot + Math.min(H.gallop, 10)) / 2 ? 'trot' : 'galop';   // (on passe au galop vers 7 m/s, quelle que soit la vitesse max)
  const GA = GAITS[Hs.gait], moving = sp > 0.25 || Math.abs(Hs.yawRate) > 0.2;
  Hs.phase = (Hs.phase + (moving ? GA.f(sp) : 0) * dt) % 1;
  const A0 = moving ? M.clamp(0.16 + 0.052 * sp, 0.16, 0.78) : 0;
  for (const L of Hs.legs) {
    let hipA = 0, kneeA = 0;
    // en virage : les jambes de l'intérieur font des pas plus courts, celles de l'extérieur plus longs (le cheval tourne avec ses jambes, sans patiner)
    const A = A0 * (1 - M.clamp(Hs.yawRate * Math.sign(L.hipLocal.x) * 0.4, -0.3, 0.3));
    if (moving) { const u = (Hs.phase + GA.off[L.i]) % 1;
      if (u < GA.duty) { hipA = A * (1 - 2 * u / GA.duty); kneeA = 0.05 + 0.12 * A * Math.sin(Math.PI * u / GA.duty); }   // (le genou cède un peu au milieu de l'appui)                     // appui : la jambe passe d'avant en arrière
      else { const s = (u - GA.duty) / (1 - GA.duty); hipA = -A + 2 * A * (s * s * (3 - 2 * s)); kneeA = (0.5 + 0.9 * A) * Math.sin(Math.PI * s); }   // en l'air : genou plié, la jambe revient devant
    }
    // saut : jambes fléchies avant l'impulsion, repliées en vol (antérieurs sous le poitrail, postérieurs vers l'arrière)
    if (jp === 'flexion') { const f = Math.min(1, Hs.jumpT / (H.jumpCrouch * M.clamp(1 - Math.max(0, Hs.speed || 0) / 22, 0.5, 1))); hipA = (L.front ? -0.35 : 0.45) * f; kneeA = (L.front ? 0.7 : 0.9) * f; }
    else if (rr > 0) { const pw = Math.sin(Hs.rear.t * 11 + (L.hipLocal.x > 0 ? 0 : Math.PI));   // cabré : antérieurs repliés qui battent l'air, postérieurs ramenés sous le corps
      if (L.front) { hipA = (-0.55 + 0.3 * pw) * rr; kneeA = (1.2 + 0.25 * pw) * rr; } else { hipA = -0.75 * rr; kneeA = 0.25 * rr; } }
    else if (jp === 'vol') { hipA = L.front ? (Hs.jumpT < 0.35 ? -0.7 : -0.35) : (Hs.jumpT < 0.35 ? 0.55 : 0.15); kneeA = L.front ? 1.45 : 0.6; }
    // (angle positif autour de X : le sabot part vers l'arrière ; genou de devant plié vers l'arrière, jarret de derrière vers l'avant)
    const lk = 0.35 + 0.65 * stK;   // (sonné : les jambes fléchissent et trébuchent)
    L.hipJ.configureMotorPosition(-hipA, H.legK * lk, H.legD * lk);
    L.kneeJ.configureMotorPosition((L.front ? kneeA : -kneeA) + (stK < 1 ? (L.front ? 0.25 : -0.25) * (1 - stK) : 0), H.legK * 0.6 * lk, H.legD * 0.6 * lk);
  }
  // encolure qui balance au galop
  Hs.neckJ.configureMotorPosition(NECK_A + 0.1 * Math.sin(ph - 0.8) * (Hs.gait === 'galop' ? 1 : Hs.gait === 'trot' ? 0.4 : 0.6) + M.clamp(-(Hs.aF || 0) * 0.045, -0.18, 0.18), 900, 55);
  Hs.headJ.configureMotorPosition(HEAD_A, 350, 25);   // (tête souple : elle ballotte un peu)
}
// coup reçu (pioche, collision) : au-delà d'un seuil, le cheval tombe
// crash : le cheval lancé percute quelque chose (ou se fait percuter). Il part en culbute (nez vers le sol, roulis, vrille), jambes molles ;
// le cavalier est catapulté par-dessus l'encolure (ou roule avec sa monture si ça va moins vite). Variante tirée au hasard à chaque fois.
export function crashHorse(Hs, sim, sp, nHit, dvAcc = 0) {
  const T = Hs.body.rb, p = T.translation(), v = T.linvel(), hv = Math.hypot(Hs._vh?.x ?? v.x, Hs._vh?.z ?? v.z);
  let d = Hs._vPrevDir || null;
  if (!d) { const fw = { x: Math.sin(Hs.heading), z: Math.cos(Hs.heading) }; d = fw; }
  const rnd = mulberry(Math.floor(sim.time * 1000) + Hs.id * 7919), r = () => rnd() * 2 - 1, e = Math.max(sp, dvAcc), k = M.clamp(e / 10, 0.45, 1.6);
  Hs.fallen = true; Hs.crashed = true; Hs.fallT = 0; Hs.fallWhy = 'collision'; Hs.jumpPh = null; Hs.bigHit = 0; Hs.vWant = 0; Hs.aF = 0; Hs.stagger = 0;
  // culbute : tangage nez vers le sol (axe = haut × avance), roulis et vrille au hasard ; petit décollage de l'arrière-train
  const pitchAx = { x: d.z, y: 0, z: -d.x }, Lp = 330 * k * (0.7 + 0.5 * rnd()), Lr = 260 * k * r(), Ly = 180 * k * r();
  T.applyTorqueImpulse({ x: pitchAx.x * Lp + d.x * Lr, y: Ly, z: pitchAx.z * Lp + d.z * Lr }, true);
  const mT = T.mass(); T.applyImpulseAtPoint({ x: (nHit?.x || 0) * mT * 0.8, y: mT * (1.2 + 0.25 * e) * (0.6 + 0.6 * rnd()), z: (nHit?.z || 0) * mT * 0.8 }, M.vadd(p, M.vscale({ x: d.x, y: 0, z: d.z }, -0.7)), true);
  for (const L of Hs.legs) L.lo.rb.applyImpulse({ x: r() * 6 * k, y: 4 * k * rnd(), z: r() * 6 * k }, true);   // (les jambes partent dans tous les sens)
  // le cavalier : catapulté (au-dessus de 7 m/s presque toujours), sinon il reste en selle et part avec le cheval
  const occ = Hs.body.occupant; let ejected = false;
  if (occ && occ.seat && (e > 7 ? rnd() < 0.85 : rnd() < 0.45)) {
    ejected = true; occ.standUp?.(true); occ.fallCause = 'chute de cheval'; occ.setState?.('au sol'); occ.muscle = 0.15;
    const up = 2.2 + 0.28 * e * (0.6 + 0.7 * rnd()), fwd = e * (0.35 + 0.3 * rnd());
    for (const [name, kk] of [['chest', 1], ['trunk', 0.9], ['head', 1.1]]) { const b = occ.parts?.[name]?.rb; if (!b) continue; const mm = b.mass(); b.applyImpulse({ x: d.x * fwd * mm * kk + r() * mm, y: up * mm * kk, z: d.z * fwd * mm * kk + r() * mm }, true); }
    occ.parts?.chest?.rb.applyTorqueImpulse({ x: pitchAx.x * 18 * k + r() * 8, y: r() * 10, z: pitchAx.z * 18 * k + r() * 8 }, true);   // (il fait des tours en l'air)
  } else if (occ?.seat) occ.muscle = 0.25;
  sim.events.push({ type: 'horseCrash', hid: Hs.id, v: e, ejected, rider: occ?.index ?? null, pos: { x: p.x, y: p.y, z: p.z }, t: sim.time });
  sim.events.push({ type: 'horseFall', why: 'collision', pos: { ...p }, t: sim.time });
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function hitHorse(Hs, J) { if (J > (Hs.cfg || HORSE).fallImpulse) Hs.bigHit = J; }
// coup qui déséquilibre (pioche, choc) : poussée sur le tronc, le cheval titube, ralentit, et tombe si c'est trop fort
export function shakeHorse(Hs, J, dir, at, fallJ = 85) {
  const T = Hs.body.rb, k = 6.5;
  if (at) T.applyImpulseAtPoint({ x: dir.x * J * k, y: Math.abs(dir.y) * J * 0.6, z: dir.z * J * k }, at, true); else T.applyImpulse({ x: dir.x * J * k, y: 0, z: dir.z * J * k }, true);
  // un coup sur l'encolure / la tête fait aussi pivoter tout le corps (il fait un écart)
  T.applyTorqueImpulse({ x: 0, y: (dir.x * 0.7 - dir.z * 0.7) * J * 2.2, z: 0 }, true);
  Hs.stagger = Math.max(Hs.stagger || 0, Math.min(2.2, 0.5 + J / 45)); Hs.staggerK = Math.min(Hs.stagger > 0 ? (Hs.staggerK ?? 1) : 1, M.clamp(1 - J / 95, 0.1, 0.6)); Hs.vWant *= M.clamp(1 - J / 140, 0.25, 1);
  if (J > fallJ) { Hs.bigHit = J; T.applyTorqueImpulse({ x: dir.z * J * 3.2, y: 0, z: -dir.x * J * 3.2 }, true); }   // (il bascule du côté du coup)
}
