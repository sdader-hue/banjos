// Train de la mine : le wagonnet. Une caisse (corps rigide) posée sur quatre roues simulées par rayons (contrôleur de
// véhicule de Rapier : suspension, adhérence longitudinale et latérale de chaque roue, direction des roues avant).
// Le pilote est un vrai personnage assis : il est tenu sur le siège par une force limitée, il penche, il peut être éjecté.
// Tous les réglages sont dans MINE (modifiables sans toucher au code : panneau de réglages du jeu, gardé dans le navigateur).
import { GROUP, groups } from './config.js';
import * as M from './math.js';

export const MINE_DEFAULTS = {
  grip: 1.5,            // adhérence des pneus (glissement max avant décrochage : bas = dérapages faciles)
  sideGrip: 0.85,       // raideur latérale des pneus (bas = la caisse chasse en virage)
  steerMax: 0.42,       // rad : braquage max des roues avant
  steerRate: 1.1,       // rad/s : vitesse à laquelle le volant tourne (sensibilité)
  steerRamp: 2.2,       // /s : montée progressive de la commande (une touche n'est pas un coup de volant)
  steerReturn: 2.2,     // rad/s : retour du volant au centre quand on lâche
  steerSpeedK: 0.05,    // moins de braquage à haute vitesse (par m/s)
  maxSpeed: 15.5,       // m/s : vitesse de pointe (la résistance de l'air monte au-delà)
  pushForce: 520,       // N : poussée du départ (et petite poussée de relance à l'arrêt)
  brake: 20,            // force de freinage par roue
  brakeRamp: 1.6,       // /s : le frein se serre progressivement (on garde l'inertie du wagonnet)
  drag: 0.9,            // résistance à l'avancement
  comHeight: -0.35,      // m : centre de gravité (négatif = plus bas, plus stable ; positif = bascule plus facile)
  frontWeight: 0.5,     // répartition du poids avant / arrière (0.5 = équilibré)
  suspStiff: 34,        // raideur de suspension
  suspComp: 2.6,        // amortissement en compression
  suspRelax: 3.2,       // amortissement en détente
  suspTravel: 0.22,     // m : débattement
  antiRoll: 420,        // N·m/rad : stabilité latérale (barre anti-roulis : retient le roulis, pas la chute)
  leanTorque: 160,      // N·m : roulis donné par le pilote qui se penche
  seatHold: 1400,       // N : force qui tient le pilote sur son siège (résistance à l'éjection)
  ejectDist: 0.5,       // m : écart au siège au-delà duquel le pilote est éjecté
  impactResist: 6.5,    // m/s : choc (variation brusque de vitesse) au-delà duquel une roue s'abîme
  landResist: 5.5,      // m/s : réception (vitesse verticale) au-delà de laquelle une roue s'abîme
  damageK: 0.22,        // part de dégât par m/s au-delà du seuil
};
export const MINE = { ...MINE_DEFAULTS };
// réglages gardés dans le navigateur (client) : on les relit au démarrage
export function loadMineSettings(store) { try { const s = JSON.parse(store?.getItem('banjos.mine') || 'null'); if (s) for (const k in MINE_DEFAULTS) if (typeof s[k] === 'number' && isFinite(s[k])) MINE[k] = s[k]; } catch { /* rien */ } }
export function saveMineSettings(store) { try { store?.setItem('banjos.mine', JSON.stringify(MINE)); } catch { /* rien */ } }

// géométrie du wagonnet (modèle client/models/wagonnet-mine.glb, repère : origine au sol sous le centre, z vers l'avant,
// x vers la gauche, y vers le haut). Les boîtes ci-dessous ne servent qu'aux collisions : l'affichage vient du modèle.
export const CART = { hw: 0.31, hl: 0.86, floorY: 0.335, wallTop: 0.83, wheelR: 0.354, wheelX: 0.407, wheelZ: 0.61, wheelY: 0.356, suspY: 0.576, seat: { y: 0.49, z: -0.28 }, comBase: 0.57, mass: 90 };
const WOOD = 0x6a4424, DARK = 0x3e2614;
export function cartCols() {
  const { hw, hl, floorY: f, wallTop: top } = CART, h = (top - f) / 2;
  const g = { shape: 'box', friction: 0.2, color: DARK, hidden: true };
  return [
    { shape: 'box', size: [hw, 0.04, hl], off: [0, f - 0.04, 0], color: DARK, hidden: true },          // plancher
    { shape: 'box', size: [0.03, h, hl], off: [hw - 0.03, f + h, 0], color: WOOD, hidden: true },      // ridelles
    { shape: 'box', size: [0.03, h, hl], off: [-hw + 0.03, f + h, 0], color: WOOD, hidden: true },
    { shape: 'box', size: [hw, 0.04, 0.03], off: [0, 0.77, hl - 0.03], color: WOOD, hidden: true },    // traverses avant / arrière
    { shape: 'box', size: [hw, 0.04, 0.03], off: [0, 0.77, -hl + 0.03], color: WOOD, hidden: true },
    { shape: 'box', size: [0.22, 0.03, 0.11], off: [0, CART.seat.y - 0.03, CART.seat.z], color: DARK, hidden: true },   // banc
    // gardes de roues : les roues (simulées par rayons) se heurtent quand même d'un wagonnet à l'autre
    ...[[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => ({ ...g, size: [0.06, 0.24, 0.28], off: [sx * CART.wheelX, CART.wheelY + 0.07, sz * CART.wheelZ] })),
  ];
}
// roues : 0 avant gauche, 1 avant droite, 2 arrière gauche, 3 arrière droite (avant = direction)
export const WHEELS = [[CART.wheelX, CART.wheelZ], [-CART.wheelX, CART.wheelZ], [CART.wheelX, -CART.wheelZ], [-CART.wheelX, -CART.wheelZ]];
const REST = 0.3;

export function createCart(sim, pos, yaw, color) {
  const R = sim.R;
  const o = sim.addBody({ kind: 'wagonnet', pos, rotY: yaw, mass: CART.mass, friction: 0.5, restitution: 0.15, damping: 0.02, cols: cartCols(color) });
  o.noGrab = true; o.cart = true; o.rb.setAngularDamping(0.4); o.rb.enableCcd?.(true);
  const vc = sim.world.createVehicleController(o.rb);
  vc.indexUpAxis = 1; vc.setIndexForwardAxis = 2;
  for (const [x, z] of WHEELS) vc.addWheel({ x, y: CART.suspY, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, REST, CART.wheelR);
  // le siège (pour sitOn) : siège souple de véhicule
  Object.assign(o, { seatTop: { x: 0, y: CART.seat.y, z: CART.seat.z }, seatYaw: yaw, vehicle: true, softSeat: true, sitRate: 6, holdForce: MINE.seatHold, ejectErr: MINE.ejectDist });
  const C = { o, vc, steer: 0, steerIn: 0, brakeIn: 0, dmg: [0, 0, 0, 0], toe: [0, 0, 0, 0], camber: [0, 0, 0, 0], prevV: null, lastHitT: -9, flipT: 0, airT: 0, maxFallV: 0, push: 0, brake: 0, input: { steer: 0, brake: 0, push: 0, lean: 0 } };
  applySettings(C);
  return C;
}
export function applySettings(C) {
  const { vc, o } = C; o.holdForce = MINE.seatHold; o.ejectErr = MINE.ejectDist;
  for (let i = 0; i < 4; i++) {
    const d = C.dmg[i];
    vc.setWheelSuspensionStiffness(i, MINE.suspStiff * (1 - 0.35 * d));
    vc.setWheelSuspensionCompression(i, MINE.suspComp); vc.setWheelSuspensionRelaxation(i, MINE.suspRelax);
    vc.setWheelMaxSuspensionTravel(i, MINE.suspTravel); vc.setWheelMaxSuspensionForce(i, 9000);
    vc.setWheelFrictionSlip(i, MINE.grip * (1 - 0.5 * d)); vc.setWheelSideFrictionStiffness(i, MINE.sideGrip * (1 - 0.45 * d));
  }
  // centre de gravité : hauteur et répartition avant / arrière (masse ajoutée décalée : le reste de la caisse ne change pas)
  const cy = CART.comBase + MINE.comHeight, cz = (MINE.frontWeight - 0.5) * 2 * CART.wheelZ;
  // (inerties d'une caisse de 0,8 m x 0,5 m x 1,7 m, roues comprises)
  const ix = CART.mass * (0.5 * 0.5 + 1.7 * 1.7) / 12, iz = CART.mass * (0.8 * 0.8 + 0.5 * 0.5) / 12 * 1.2, iy = CART.mass * (0.8 * 0.8 + 1.7 * 1.7) / 12;
  for (const c of o.colliders) c.setMass(0.0001);
  o.rb.setAdditionalMassProperties(CART.mass, { x: 0, y: cy, z: cz }, { x: ix, y: iy, z: iz }, { x: 0, y: 0, z: 0, w: 1 }, true);
}
const up = (q) => M.qrot(q, { x: 0, y: 1, z: 0 }), fwdOf = (q) => M.qrot(q, { x: 0, y: 0, z: 1 });

// un pas de simulation du wagonnet (avant world.step) : volant, freins, poussée, traînée, anti-roulis, dégâts des roues
export function stepCart(C, sim, dt) {
  const { vc, o } = C, rb = o.rb, I = C.input, q = rb.rotation(), v = rb.linvel(), u = up(q), f = fwdOf(q);
  const vF = v.x * f.x + v.y * f.y + v.z * f.z, sp = Math.hypot(v.x, v.y, v.z);
  // volant : il tourne à vitesse limitée (inertie du volant), revient au centre quand on le lâche, braque moins vite à haute vitesse
  // commandes lissées : la direction et le frein montent progressivement (clavier tout-ou-rien compris), et relâchent vite
  const si = M.clamp(I.steer, -1, 1), more = Math.abs(si) > Math.abs(C.steerIn) && Math.sign(si || 1) === Math.sign(C.steerIn || si || 1);
  C.steerIn += M.clamp(si - C.steerIn, -(more ? MINE.steerRamp : 4) * dt, (more ? MINE.steerRamp : 4) * dt);
  C.brakeIn += M.clamp((I.brake || 0) - C.brakeIn, -4 * dt, MINE.brakeRamp * dt);
  const lim = MINE.steerMax / (1 + MINE.steerSpeedK * Math.max(0, sp - 4)), want = Math.sign(C.steerIn) * Math.abs(C.steerIn) ** 1.4 * lim;
  const rate = Math.abs(C.steerIn) > 0.05 ? MINE.steerRate : MINE.steerReturn;
  C.steer += M.clamp(want - C.steer, -rate * dt, rate * dt);
  for (let i = 0; i < 4; i++) {
    const front = i < 2;
    vc.setWheelSteering(i, (front ? C.steer : 0) + C.toe[i]);
    vc.setWheelBrake(i, C.brakeIn > 0.01 ? MINE.brake * (front ? 0.8 : 1.2) * C.brakeIn : 0);
    vc.setWheelEngineForce(i, i >= 2 ? (I.push || 0) * MINE.pushForce / 2 : 0);
  }
  // résistance de l'air, plus forte au-delà de la vitesse de pointe
  const over = Math.max(0, sp - MINE.maxSpeed), dk = MINE.drag * 0.012 * sp + over * 1.6;
  if (sp > 0.1) rb.applyImpulse({ x: -v.x / sp * dk * CART.mass * dt, y: 0, z: -v.z / sp * dk * CART.mass * dt }, true);
  // anti-roulis (stabilité latérale) et pilote qui se penche : un couple autour de l'axe avant de la caisse
  const r = f, rollErr = Math.atan2(u.x * (-f.z) + u.z * f.x, u.y);   // roulis approx. (signe : vers la droite +)
  const contact = [0, 1, 2, 3].filter((i) => vc.wheelIsInContact(i)).length;
  const tq = (-MINE.antiRoll * rollErr * (contact ? 1 : 0.2) + (I.lean || 0) * MINE.leanTorque) * dt;
  rb.applyTorqueImpulse({ x: r.x * tq, y: r.y * tq, z: r.z * tq }, true);
  vc.updateVehicle(dt, undefined, groups(GROUP.STATIC, GROUP.STATIC), (c) => !c.parent() || c.parent().handle !== rb.handle);
  // chocs : une variation brusque de vitesse (collision) ou une réception trop dure abîment les roues du côté du choc
  if (C.prevV) {
    const dv = { x: v.x - C.prevV.x, y: v.y - C.prevV.y + 9.81 * dt, z: v.z - C.prevV.z }, J = Math.hypot(dv.x, dv.y, dv.z);
    if (J > MINE.impactResist && sim.time - C.lastHitT > 0.3) {
      C.lastHitT = sim.time; const loc = M.qrot(M.qconj(q), dv);
      // roue la plus exposée : du côté d'où vient le choc
      // (le choc pousse la caisse : il vient du côté opposé à la variation de vitesse ; x+ = gauche, z+ = avant)
      const w = (loc.x < 0 ? 0 : 1) + (loc.z < 0 ? 0 : 2); damageWheel(C, w, (J - MINE.impactResist) * MINE.damageK, sim);
    }
  }
  C.prevV = { ...v };
  if (!contact) { C.airT += dt; C.maxFallV = Math.max(C.maxFallV, -v.y); }
  else { if (C.airT > 0.25 && C.maxFallV > MINE.landResist) { const k = (C.maxFallV - MINE.landResist) * MINE.damageK;
      // réception : les roues qui touchent les premières prennent le plus
      for (let i = 0; i < 4; i++) if (vc.wheelIsInContact(i)) damageWheel(C, i, k * (0.6 + 0.4 * Math.random()), sim); }
    C.airT = 0; C.maxFallV = 0; }
  // retourné : compteur (la caisse sur le flanc ou à l'envers)
  C.flipT = u.y < 0.25 ? C.flipT + dt : 0;
  C.speed = vF; C.contact = contact;
}
export function damageWheel(C, i, k, sim) {
  if (k <= 0.02) return;
  const d0 = C.dmg[i]; C.dmg[i] = Math.min(1, d0 + k);
  // la roue se tord : pincement (elle ne roule plus droit) et carrossage (elle penche) - au hasard, mais dans un sens fixe
  const s = C.toe[i] === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(C.toe[i]);
  C.toe[i] = s * 0.16 * C.dmg[i]; C.camber[i] = s * 0.35 * C.dmg[i];
  applySettings(C);
  sim.events.push({ type: 'cartDamage', who: C.owner?.index, wheel: i, dmg: C.dmg[i], t: sim.time, pos: { ...C.o.rb.translation() } });
}
export function repairCart(C) { C.dmg = [0, 0, 0, 0]; C.toe = [0, 0, 0, 0]; C.camber = [0, 0, 0, 0]; applySettings(C); }
// position / rotation d'une roue (pour l'affichage)
export function wheelPose(C, i) {
  const { vc, o } = C, q = o.rb.rotation(), p = o.rb.translation();
  const cp = vc.wheelChassisConnectionPointCs(i), L = vc.wheelSuspensionLength(i) ?? REST;
  const loc = { x: cp.x, y: cp.y - L, z: cp.z };
  const steer = vc.wheelSteering(i) || 0, rot = vc.wheelRotation(i) || 0;
  return { p: M.vadd(p, M.qrot(q, loc)), q: M.qmul(q, M.qmul(M.qaxis(0, 1, 0, steer), M.qmul(M.qaxis(0, 0, 1, C.camber[i]), M.qaxis(1, 0, 0, rot)))) };
}
