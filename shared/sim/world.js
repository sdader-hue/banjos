// Monde physique partagé (utilisé par la page locale maintenant, par le serveur à l'étape 2).
import { CFG, GROUP, groups } from './config.js';
import { Humanoid } from './humanoid.js';
import * as M from './math.js';
import { ARENAS } from './arenas.js';

export const ROOM = { half: 7.5, wallH: 3.2, wallT: 0.2 };   // (wallH = demi-hauteur : plafond à 6,4 m, salle haute pour bien voir les combats)
// Étage : balcon le long du mur du fond (z > z0), à h mètres ; escalier le long du mur gauche (x0..x1, de z0s à z1s)
export const FLOOR = { h: 2.6, z0: 4.9, sx0: -7.5, sx1: -6.3, sz0: -1.0, sz1: 4.9 };
// deux escaliers : le long du mur gauche et le long du mur droit (open = côté salle, où passe la rampe)
export const STAIRS = [
  { x0: -7.5, x1: -6.3, z0: -1.0, z1: 4.9, open: 'x1', cx: -6.9 },
  { x0: 6.3, x1: 7.5, z0: 0.1, z1: 4.9, open: 'x0', cx: 6.9 },
];
export const levelOf = (p) => (p.y > FLOOR.h * 0.7 + 0.6 ? 1 : 0);
export const stairsAt = (p) => STAIRS.find((S) => p.x > S.x0 - 0.15 && p.x < S.x1 + 0.15 && p.z > S.z0 - 0.2 && p.z < S.z1 + 0.1) || null;
export const onStairs = (p) => !!stairsAt(p);

// Matières : décident du son et de la réaction au choc (verre et céramique éclatent, métal rebondit, bois casse en morceaux)
export const MATERIAL = { verre: 'glass', bouteille: 'glass', chope: 'glass', lampe: 'glass', assiette: 'ceramic', cruche: 'ceramic', crachoir: 'metal', chandelier: 'metal', lanterne: 'metal', caisse_enreg: 'metal', poubelle: 'metal', 'fer à cheval': 'metal', cartes: 'paper', chapeau: 'cloth', plante: 'ceramic', 'débris': 'wood' };

export class Sim {
  constructor(R, opts = {}) {
    this.opts = opts;
    this.R = R;
    this.world = new R.World({ x: 0, y: -CFG.gravity, z: 0 });
    this.world.timestep = 1 / CFG.physicsHz;
    this.world.numSolverIterations = CFG.solverIterations;
    this.statics = []; this.props = []; this.humans = [];
    this.time = 0; this.events = [];
    this.breakCol = new Map(); this.breakables = new Set(); this.lightBodies = new Set(); this.footCols = new Set(); this.kickCols = new Set(); this.sharedCols = new Set(); this.colOwner = new Map(); this.debris = [];
    this.eq = new R.EventQueue(true);
    // Les pieds et tibias ne s'accrochent pas dans les petits meubles (chaises, tabourets, débris) : ils les écartent
    this.hooks = {
      filterContactPair: (c1, c2, b1, b2) => {
        if ((this.footCols.has(c1) && this.lightBodies.has(b2) && !this.kickCols.has(c1)) || (this.footCols.has(c2) && this.lightBodies.has(b1) && !this.kickCols.has(c2))) return null;   // (sauf un vrai coup de pied)
        // (persos du canal partagé : pas de collision entre les parties d'un même corps)
        if (this.sharedCols.has(c1) && this.sharedCols.has(c2) && this.colOwner.get(c1) === this.colOwner.get(c2)) return null;
        return R.SolverFlags.COMPUTE_IMPULSE;
      },
      filterIntersectionPair: () => true,
    };
    this.arena = opts.arena || 'saloon'; this.bigArena = this.arena !== 'saloon';   // (réseau : positions au cm près sur les grandes cartes)
    this.bounds = { x0: -ROOM.half - 0.5, x1: ROOM.half + 0.5, z0: -ROOM.half - 0.5, z1: ROOM.half + 0.5, y0: -0.5, y1: ROOM.wallH * 2 + 0.5 };
    this.substepHooks = [];
    if (this.arena === 'saloon') this.buildRoom();
    else { Object.assign(this, { barSlots: [], counterSegs: [], bandStools: [], ropes: [], decor: [], rails: [], railBodies: new Set(), stage: null }); ARENAS[this.arena](this); }
    this.setupBreakables();
  }
  // ---------- Vomi : une flaque qui grandit pendant qu'il vomit, sur laquelle on glisse ----------
  startPuddle(h) {
    const hd = h.parts.head.rb.translation(), q = h.parts.head.rb.rotation(), f = M.qrot(q, { x: 0, y: 0, z: 1 }), fl = Math.hypot(f.x, f.z) || 1;
    const x = hd.x + f.x / fl * 0.45, z = hd.z + f.z / fl * 0.45;
    const ray = new this.R.Ray({ x, y: hd.y, z }, { x: 0, y: -1, z: 0 }), hit = this.world.castRay(ray, 4, true, undefined, groups(GROUP.STATIC, GROUP.STATIC));
    const y = hit ? hd.y - hit.timeOfImpact : 0;
    (this.puddles ||= []).push({ x, y, z, r: 0.12, rMax: CFG.puddleRadius * (0.8 + Math.random() * 0.4), t: 0, grow: CFG.vomitTime * 0.75, id: Math.random() });
    if (this.puddles.length > 12) this.puddles.shift();
  }
  updatePuddles(dt) {
    const P = this.puddles || [];
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.t += dt; if (p.t < p.grow) p.r = 0.12 + (p.rMax - 0.12) * (p.t / p.grow); if (p.t > CFG.puddleTime) P.splice(i, 1); }
    for (const h of this.humans) {
      let on = false;
      for (const leg of h.legs) { const fp = leg.foot.rb.translation(); for (const p of P) if (Math.abs(fp.y - p.y) < 0.2 && Math.hypot(fp.x - p.x, fp.z - p.z) < p.r) on = true; }
      if (on) h.slip = 1;
      // pieds sans adhérence sur la flaque
      if (on !== !!h._slipFric) { h._slipFric = on; for (const leg of h.legs) for (const c of leg.foot.colliders) c.setFriction(on ? 0.08 : (leg.foot.fric ?? 1.3)); }
    }
  }
  // Touché indirectement (un corps projeté qui percute, un meuble ou un débris lancé) : on sait d'où ça vient
  indirectHits() {
    for (const h of this.humans) {
      if (h.role === 'fighter' || h.role === 'player' || h.ko) continue;
      const t = h.parts.chest.rb.translation();
      for (const o of this.humans) {
        if (o === h) continue; const v = o.parts.trunk.rb.linvel(); if (Math.hypot(v.x, v.y, v.z) < 2.8) continue;
        // seul un corps projeté compte (renversé, sonné, ou qui vient d'encaisser) : marcher ou courir dans la foule ne déclenche rien
        const thrown = o.state === 'au sol' || (o.ctrlLoss || 0) > 0.4 || this.time - (o.lastHitT || -9) < 0.8; if (!thrown) continue;
        const p = o.parts.chest.rb.translation(); if (Math.hypot(p.x - t.x, p.z - t.z) > 0.6 || Math.abs(p.y - t.y) > 0.9) continue;
        const src = o.lastHitBy && this.time - (o.lastHitT || -9) < 3 && o.lastHitBy !== h ? o.lastHitBy : o;
        h.lastHitBy = src; h.lastHitT = this.time; h.indT = this.time;
      }
      for (const o of this.props) {
        if (o.fixedBreak || o.isRail || o.broken) continue; const v = o.rb.linvel(); if (Math.hypot(v.x, v.y, v.z) < 3) continue;
        const p = o.rb.translation(); if (Math.hypot(p.x - t.x, p.z - t.z) > 0.55 || Math.abs(p.y - t.y) > 0.9) continue;
        const src = o.thrown?.by || o.owner || o.breaker; if (!src || src === h || !this.humans.includes(src)) continue;
        h.lastHitBy = src; h.lastHitT = this.time; h.indT = this.time;
      }
    }
  }
  // Les pieds écartent ce qui traîne par terre (chaise, tabouret, débris) au lieu de s'y prendre
  kickSmall(dt) {
    for (const h of this.humans) {
      if (h.state !== 'debout' && h.state !== 'se relève') continue;
      for (const leg of h.legs) {
        const fp = leg.foot.rb.translation(), fv = leg.foot.rb.linvel(), sp = Math.hypot(fv.x, fv.z);
        for (const o of this.props) {
          if (!this.lightBodies.has(o.rb.handle) || o.heldBy || o.broken) continue;
          const t = o.rb.translation(); if (t.y - fp.y > 0.7 || fp.y - t.y > 0.5) continue;
          const b = this.bbox(o), r = Math.max(b.max[0], -b.min[0], b.max[2], -b.min[2]) * 0.8 + 0.08;
          const dx = t.x - fp.x, dz = t.z - fp.z, d = Math.hypot(dx, dz); if (d > r || d < 1e-4) continue;
          // on l'écarte doucement (à peu près à la vitesse du pied, plafonnée) : il glisse, il ne s'envole pas
          const ux = dx / d, uz = dz / d, ov = o.rb.linvel(), vd = ov.x * ux + ov.z * uz, want = Math.min(CFG.kickMaxV, 0.35 + sp * 0.5);
          if (vd < want) { const k = o.mass * (want - vd) * 0.5; o.rb.applyImpulse({ x: ux * k, y: 0, z: uz * k }, true); }
        }
      }
    }
  }
  // ---------- Mobilier destructible ----------
  setupBreakables() {
    for (const o of [...this.props]) {
      const J = CFG.breakJ[o.kind];
      if (J && !o.isRail) this.makeBreakable(o, J);
      this.updateLight(o);
    }
  }
  updateLight(o) { if (!o.fixedBreak && !o.isRail && o.mass < CFG.footIgnoreMass) this.lightBodies.add(o.rb.handle); }
  makeBreakable(o, J) {
    o.breakJ = J; o.bk = { acc: 0, hitter: null };
    for (const c of o.colliders) { c.setActiveEvents(this.R.ActiveEvents.CONTACT_FORCE_EVENTS); c.setContactForceEventThreshold(CFG.breakEventF); this.breakCol.set(c.handle, o); }
    this.breakables.add(o);
  }
  // un meuble encaisse : impulsion pondérée par la vitesse du choc (un corps projeté casse, quelqu'un qui marche ne casse pas)
  hitBreakable(o, otherH, j) {
    if (o.removed) return;
    const oc = this.world.getCollider(otherH), ob = oc?.parent(); if (!ob) return;
    const hum = this.colOwner?.get(otherH);
    if (hum && (hum.seat || hum.state === 'assis')) return;     // un client assis contre sa table ne la casse pas
    const lv = ob.linvel(), vo = hum ? Math.max(hum.debug?.speed || 0, Math.hypot(lv.x, lv.y, lv.z)) : (ob.isFixed() ? 0 : Math.hypot(lv.x, lv.y, lv.z) * 1.3);
    const vs = o.vPrev ? Math.hypot(o.vPrev.x, o.vPrev.y, o.vPrev.z) : 0;
    // (pression lente = 0 : un client assis contre sa table, quelqu'un coincé contre le comptoir ne cassent rien)
    const k = M.clamp((Math.max(vo, vs) - 0.6) / 2.0, 0, 1.8);
    o.bk.acc += j * k; if (!o.bk.hitter || j * k > (o.bk.best || 0)) { o.bk.hitter = hum || null; o.bk.best = j * k; }
  }
  // en morceaux : chaque pièce devient un objet physique indépendant (tombe, rebondit, cogne, peut en casser d'autres)
  breakProp(o) {
    if (o.removed) return;
    // (le comptoir du saloon ne casse jamais, quel que soit le mode ; les autres meubles restent destructibles)
    // (un meuble qu'on tient, ou qu'on vient de saisir, ne casse pas : la prise, le soulèvement et les chocs en main ne le brisent plus ;
    //  une fois lancé, il redevient cassable à l'impact)
    if (o.heldBy || this.time - (o.grabT ?? -9) < 0.8) { if (o.bk) o.bk.acc = 0; return; }
    if (o.kind === 'comptoir' || this.unbreakable?.(o)) { if (o.bk) o.bk.acc = 0; return; }   // (Chaise musicale : les chaises et tabourets ne cassent jamais)
    for (const h of this.humans) if (h.seat?.chair === o) { h.standUp(); h.fallCause = 'chaise cassée'; h.setState('au sol'); }   // (assis sur la chaise qui casse : on tombe)
    for (const h of this.humans) {
      for (const a of h.arms) if (a.hold?.obj === o) this.release(h, a, null);
      if (h.carry?.obj === o) this.releaseCarry(h); if (h.drag?.obj === o) this.releaseDrag(h);
      if (h.seat === o) h.standUp();
    }
    const t = o.rb.translation(), q = o.rb.rotation(), v = o.fixedBreak ? { x: 0, y: 0, z: 0 } : (o.vPrev || o.rb.linvel()), J = o.bk?.acc || 0;
    const cols = o.cols.filter((c) => !c.vis && !c.hidden);
    const vol = (c) => c.shape === 'box' ? 8 * c.size[0] * c.size[1] * c.size[2] : c.shape === 'cyl' ? 2 * Math.PI * c.size[1] ** 2 * c.size[0] : 4.19 * c.size[0] ** 3;
    // gros morceaux coupés en deux (plateau de table, panneau du comptoir...)
    const pieces = [];
    for (const c of cols) {
      if (c.shape === 'box' && Math.max(...c.size) > 0.3) {
        const ax = c.size.indexOf(Math.max(...c.size)), hs = [...c.size]; hs[ax] /= 2;
        for (const sgn of [-1, 1]) { const off = [...(c.off || [0, 0, 0])]; off[ax] += sgn * hs[ax]; pieces.push({ ...c, size: [...hs], off }); }
      } else if (c.shape === 'cyl' && c.size[1] > 0.28) {
        const r = c.size[1];
        for (const sgn of [-1, 1]) { const off = [...(c.off || [0, 0, 0])]; off[2] += sgn * r * 0.5; pieces.push({ shape: 'box', size: [r * 0.85, c.size[0], r * 0.48], off, color: c.color, rotY: c.rotY }); }
      } else pieces.push({ ...c });
    }
    // on retire le meuble
    this.world.removeRigidBody(o.rb); o.removed = true; o.broken = true;
    const i = this.props.indexOf(o); if (i >= 0) this.props.splice(i, 1);
    if (this.netTrack) this.netRemove.push(o.nid);
    for (const c of o.colliders) this.breakCol.delete(c.handle);
    this.breakables.delete(o); this.lightBodies.delete(o.rb.handle);
    const totV = pieces.reduce((a, c) => a + vol(c), 0) || 1;
    for (const c of pieces) {
      const off = c.off || [0, 0, 0], wp = M.qrot(q, { x: off[0], y: off[1], z: off[2] });
      const qc = c.rotY ? M.qmul(q, M.qaxis(0, 1, 0, c.rotY)) : q;
      const m = Math.max(0.3, o.mass * vol(c) / totV);
      const d = this.addBody({ kind: 'débris', pos: { x: t.x + wp.x, y: t.y + wp.y, z: t.z + wp.z }, q: qc, mass: m, friction: 0.7, restitution: 0.15, cols: [{ shape: c.shape, size: c.size, off: [0, 0, 0], color: c.color }] });
      d.debris = true; d.bornT = this.time; d.fromKind = o.kind; d.breaker = o.bk?.hitter || o.owner || null;
      const ol = Math.hypot(wp.x, 0.3, wp.z) || 1, out = { x: wp.x / ol, y: 0.3 / ol, z: wp.z / ol }, sp = 1 + Math.min(4, J / 60);
      d.rb.setLinvel({ x: v.x * 0.7 + out.x * sp + (Math.random() - 0.5) * 1.5, y: v.y * 0.5 + 1 + Math.random() * 1.5, z: v.z * 0.7 + out.z * sp + (Math.random() - 0.5) * 1.5 }, true);
      d.rb.setAngvel({ x: (Math.random() - 0.5) * 10, y: (Math.random() - 0.5) * 10, z: (Math.random() - 0.5) * 10 }, true);
      // (un débris lancé par l'explosion n'est pas un projectile : il ne compte pas comme un coup de quelqu'un)
      this.updateLight(d); this.debris.push(d);
    }
    this.events.push({ type: 'furnBreak', pos: { x: t.x, y: t.y + 0.4, z: t.z }, kind: o.kind, J, n: pieces.length, who: o.bk?.hitter ? o.bk.hitter.index : -1, t: this.time });
    // pas trop de débris : les plus anciens disparaissent
    while (this.debris.length > CFG.maxDebris) { const old = this.debris.shift(); if (old.heldBy) { this.debris.push(old); break; } this.removeProp(old); }
  }
  removeProp(o) {
    if (o.removed) return;
    for (const h of this.humans) if (h.seat?.chair === o) { h.standUp(); h.fallCause = 'chaise cassée'; h.setState('au sol'); }   // (assis sur la chaise qui casse : on tombe)
    for (const h of this.humans) { for (const a of h.arms) if (a.hold?.obj === o) this.release(h, a, null); if (h.carry?.obj === o) this.releaseCarry(h); if (h.drag?.obj === o) this.releaseDrag(h); }
    this.lightBodies.delete(o.rb.handle); for (const c of o.colliders) this.breakCol.delete(c.handle); this.breakables.delete(o);
    this.world.removeRigidBody(o.rb); o.removed = true; o.broken = true;
    const i = this.props.indexOf(o); if (i >= 0) this.props.splice(i, 1);
    if (this.netTrack) this.netRemove.push(o.nid);
  }

  addStatic(hx, hy, hz, x, y, z, kind = 'wall') {
    const R = this.R;
    const rb = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, y, z));
    const collider = this.world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.9).setCollisionGroups(groups(GROUP.STATIC, 0xffff)), rb);
    this.statics.push({ rb, collider, size: [hx, hy, hz], kind });
  }

  // Objet composé de primitives (box / cyl / ball). fixed = décor immobile (comptoir, étagères).
  // kinematic : corps piloté par le code (wagons du Train fou), qui pousse les objets et les personnages sans être poussé
  addBody({ pos, rotY = 0, mass = 5, fixed = false, kinematic = false, cols, friction = 0.6, restitution = 0.1, kind = 'objet', drag = false, damping = 0.1, rotZ = 0, q: qIn = null }) {
    const R = this.R;
    let q = { x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) };
    if (rotZ) q = M.qmul(q, { x: 0, y: 0, z: Math.sin(rotZ / 2), w: Math.cos(rotZ / 2) });
    if (qIn) q = qIn;
    const allCols = cols; cols = cols.filter((c) => !c.vis);   // (formes purement visuelles : pas de collision)
    const rb = this.world.createRigidBody((fixed ? R.RigidBodyDesc.fixed() : kinematic ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.dynamic().setLinearDamping(damping).setAngularDamping(0.3).setCcdEnabled(mass < 2))
      .setTranslation(pos.x, pos.y, pos.z).setRotation(q));
    const vol = cols.reduce((v, c) => v + (c.shape === 'box' ? 8 * c.size[0] * c.size[1] * c.size[2] : c.shape === 'cyl' ? 2 * Math.PI * c.size[1] ** 2 * c.size[0] : 4.19 * c.size[0] ** 3), 0);
    const colliders = cols.map((c) => {
      let d = c.shape === 'box' ? R.ColliderDesc.cuboid(...c.size) : c.shape === 'cyl' ? R.ColliderDesc.cylinder(c.size[0], c.size[1]) : R.ColliderDesc.ball(c.size[0]);
      if (c.off) d = d.setTranslation(...c.off);
      if (c.rotX || c.rotZ) { const qx = { x: Math.sin((c.rotX || 0) / 2), y: 0, z: 0, w: Math.cos((c.rotX || 0) / 2) }, qy = { x: 0, y: Math.sin((c.rotY || 0) / 2), z: 0, w: Math.cos((c.rotY || 0) / 2) }, qz = { x: 0, y: 0, z: Math.sin((c.rotZ || 0) / 2), w: Math.cos((c.rotZ || 0) / 2) };
        d = d.setRotation(M.qmul(M.qmul(qx, qy), qz)); }   // (même ordre que l'affichage : Euler XYZ de Three.js)
      else if (c.rotY) d = d.setRotation({ x: 0, y: Math.sin(c.rotY / 2), z: 0, w: Math.cos(c.rotY / 2) });
      if (!fixed) { const v = c.shape === 'box' ? 8 * c.size[0] * c.size[1] * c.size[2] : c.shape === 'cyl' ? 2 * Math.PI * c.size[1] ** 2 * c.size[0] : 4.19 * c.size[0] ** 3; d.setMass(mass * v / vol); }
      d.setFriction(friction).setRestitution(restitution).setCollisionGroups(groups(GROUP.STATIC, 0xffff));
      return this.world.createCollider(d, rb);
    });
    const o = { rb, colliders, collider: colliders[0], cols: allCols, fixed, home: { ...pos }, homeQ: q, mass, kind, drag, full: kind === 'bouteille' || kind === 'verre' || kind === 'chope', mat: MATERIAL[kind] || 'wood' };
    // réseau : identifiant stable (même ordre de création des deux côtés) et description pour recréer l'objet chez les clients
    o.nid = this._nid = (this._nid ?? 0) + 1;
    if (this.netTrack && !fixed) { o.def = { pos: { ...pos }, q, mass, cols: allCols, friction, restitution, kind, drag, damping, kinematic }; this.netSpawn.push(o); }
    (fixed ? this.statics : this.props).push(o); return o;
  }

  buildRoom() {
    const { half, wallH, wallT } = ROOM;
    // sol et murs ÉPAIS (1 m) : rien ne peut les traverser même à grande vitesse
    this.addStatic(half + 2, 1, half + 2, 0, -1, 0, 'floor');
    const T = 0.5;
    this.addStatic(half + 1, wallH, T, 0, wallH, half + T, 'wall');
    this.addStatic(half + 1, wallH, T, 0, wallH, -half - T, 'wall');
    this.addStatic(T, wallH, half + 1, half + T, wallH, 0, 'wall');
    this.addStatic(T, wallH, half + 1, -half - T, wallH, 0, 'wall');
    this.buildBar();
    this.buildUpper();
  }

  buildBar() {
    const B = (x, y, z, hx, hy, hz, color, more = {}) => ({ shape: 'box', size: [hx, hy, hz], off: [x, y, z], color, ...more });
    const C = (x, y, z, hh, r, color) => ({ shape: 'cyl', size: [hh, r], off: [x, y, z], color });
    const wood = 0x6b4226, dark = 0x3e2614, light = 0x9a6a3c, metal = 0x8a8a8a, red = 0x8a2020;
    const H = ROOM.half;
    // Comptoir (fixe) le long du mur du fond, avec un retour
    // (en 5 tronçons fixes tant qu'ils tiennent : un gros choc peut en casser un)
    this.counterSegs = [];
    for (let i = 0; i < 5; i++) this.counterSegs.push(this.addFixedBreakable('comptoir', { x: -1 - 3.6 + 0.72 + i * 1.44, y: 0, z: H - 1.6 }, 80, [
      B(0, 0.5, 0, 0.72, 0.5, 0.32, dark), B(0, 1.04, -0.05, i === 0 || i === 4 ? 0.75 : 0.72, 0.04, 0.45, light), B(0, 0.08, -0.36, 0.72, 0.08, 0.05, metal)]));
    this.addFixedBreakable('comptoir', { x: 2.9, y: 0, z: H - 2.6 }, 40, [B(0, 0.5, 0, 0.32, 0.5, 0.75, dark), B(0, 1.04, 0, 0.45, 0.04, 0.85, light)]);
    // Étagères derrière le comptoir (3 tronçons par étage)
    for (const yy of [1.15, 1.55, 1.95]) for (let i = 0; i < 3; i++) this.addFixedBreakable('étagère', { x: -1 - 3.4 + 1.1333 + i * 2.2667, y: yy, z: H - 0.2 }, 10, [B(0, 0, 0, 1.13, 0.025, 0.14, wood)]);
    // Bouteilles sur les étagères et le comptoir (légères, elles tombent)
    const bottleCols = [0x2e6b2e, 0x6b4a1e, 0x8a8a2a, 0x2a4a7a, 0x7a2a2a, 0xdddddd];
    let k = 0;
    const bottle = (x, y, z) => this.addBody({ kind: 'bouteille', pos: { x, y, z }, mass: 0.6, restitution: 0.2, cols: [C(0, 0.11, 0, 0.11, 0.04, bottleCols[k++ % 6]), C(0, 0.27, 0, 0.05, 0.015, bottleCols[(k + 2) % 6])] });
    const glass = (x, y, z) => this.addBody({ kind: 'verre', pos: { x, y, z }, mass: 0.25, restitution: 0.15, cols: [C(0, 0.06, 0, 0.06, 0.04, 0xc8e0e8)] });
    for (const yy of [1.175, 1.575, 1.975]) for (let i = 0; i < 9; i++) bottle(-4.1 + i * 0.75 + (yy * 7 % 0.3), yy, H - 0.2);
    // emplacements de verres sur le comptoir (côté salle) : le barman les remplit
    this.barSlots = [];
    for (let i = 0; i < 9; i++) { const x = -4.2 + i * 0.85, g = glass(x, 1.08, H - 1.85); const sl = { i, x, y: 1.08, z: H - 1.85, glass: g, seg: Math.min(4, Math.max(0, Math.floor((x + 4.6) / 1.44))) }; g.slot = sl; this.barSlots.push(sl); }
    for (let i = 0; i < 3; i++) bottle(-3.0 + i * 2.1, 1.08, H - 1.55);
    // sur le comptoir : caisse enregistreuse (lourde, métal), cruche, lanterne ; crachoir au pied du comptoir
    this.addBody({ kind: 'caisse_enreg', pos: { x: 2.25, y: 1.08, z: H - 1.6 }, rotY: Math.PI, mass: 7, restitution: 0.3, cols: [B(0, 0.12, 0, 0.17, 0.12, 0.15, 0x8a6a2a), B(0, 0.3, -0.06, 0.14, 0.07, 0.06, 0x6a4a1a)] });
    this.addBody({ kind: 'cruche', pos: { x: -4.4, y: 1.08, z: H - 1.55 }, mass: 1.3, restitution: 0.15, cols: [C(0, 0.12, 0, 0.12, 0.08, 0xb06a3a), C(0, 0.27, 0, 0.04, 0.045, 0xb06a3a)] });
    this.addBody({ kind: 'lanterne', pos: { x: -1.6, y: 1.08, z: H - 1.55 }, mass: 1.5, restitution: 0.35, cols: [B(0, 0.12, 0, 0.07, 0.12, 0.07, 0x3a3a3a), C(0, 0.27, 0, 0.03, 0.03, 0x3a3a3a)] });
    for (const x of [-3.6, 0.6]) this.addBody({ kind: 'crachoir', pos: { x, y: 0, z: H - 2.75 }, mass: 2.5, restitution: 0.45, cols: [C(0, 0.1, 0, 0.1, 0.13, 0xb08a3a), C(0, 0.21, 0, 0.012, 0.16, 0xb08a3a)] });
    // Tabourets de bar
    for (let i = 0; i < 6; i++) this.addBody({ kind: 'tabouret', pos: { x: -4 + i * 1.2, y: 0, z: H - 2.35 }, mass: 7, cols: [C(0, 0.72, 0, 0.04, 0.2, red), C(0, 0.36, 0, 0.33, 0.035, metal), C(0, 0.02, 0, 0.02, 0.18, metal)] });
    // Tables rondes + chaises
    const tables = [[-4.5, -1.5], [-1.8, -4.3], [2.2, -4.5], [4.8, -1.2], [4.6, 2.2]];
    tables.forEach(([tx, tz], ti) => {
      const tbo = this.addBody({ kind: 'table', pos: { x: tx, y: 0, z: tz }, mass: 11, cols: [C(0, 0.74, 0, 0.025, 0.45, light), C(0, 0.37, 0, 0.35, 0.05, dark), C(0, 0.02, 0, 0.02, 0.28, dark)] });
      for (let c = 0; c < 3; c++) {
        const a = ti * 1.3 + c * 2.1, cx = tx + Math.cos(a) * 0.8, cz = tz + Math.sin(a) * 0.8;
        // la chaise regarde la table
        const ch = this.addBody({ kind: 'chaise', pos: { x: cx, y: 0, z: cz }, rotY: Math.atan2(tx - cx, tz - cz), mass: 6, cols: [
          B(0, 0.45, 0, 0.2, 0.025, 0.2, wood), B(0, 0.75, -0.18, 0.2, 0.28, 0.02, wood),
          B(0.17, 0.22, 0.17, 0.02, 0.22, 0.02, dark), B(-0.17, 0.22, 0.17, 0.02, 0.22, 0.02, dark), B(0.17, 0.22, -0.17, 0.02, 0.22, 0.02, dark), B(-0.17, 0.22, -0.17, 0.02, 0.22, 0.02, dark)] });
        ch.seatTop = { x: 0, y: 0.5, z: -0.02 }; ch.seatYaw = Math.atan2(tx - cx, tz - cz); ch.table = ti; ch.tableObj = tbo;
      }
      if (ti % 2 === 0) bottle(tx + 0.1, 0.77, tz); glass(tx - 0.15, 0.77, tz + 0.1); glass(tx + 0.12, 0.77, tz - 0.18);
      // petits objets de table : chope, assiette, chandelier, jeu de cartes (à lancer)
      this.addBody({ kind: 'chope', pos: { x: tx - 0.25, y: 0.77, z: tz - 0.12 }, mass: 0.7, restitution: 0.15, cols: [C(0, 0.08, 0, 0.08, 0.05, 0xd8c890), B(0.065, 0.08, 0, 0.015, 0.045, 0.01, 0xd8c890)] });
      if (ti % 2 === 1) this.addBody({ kind: 'assiette', pos: { x: tx + 0.2, y: 0.77, z: tz + 0.15 }, mass: 0.5, restitution: 0.25, cols: [C(0, 0.012, 0, 0.012, 0.11, 0xe8e2d0)] });
      if (ti % 2 === 0) this.addBody({ kind: 'chandelier', pos: { x: tx, y: 0.77, z: tz + 0.25 }, mass: 1.2, restitution: 0.4, cols: [C(0, 0.015, 0, 0.015, 0.06, 0x8a7a4a), C(0, 0.09, 0, 0.07, 0.012, 0x8a7a4a), C(0, 0.2, 0, 0.05, 0.013, 0xf0e8d0)] });
      if (ti === 1 || ti === 4) this.addBody({ kind: 'cartes', pos: { x: tx - 0.05, y: 0.77, z: tz - 0.25 }, mass: 0.15, restitution: 0.05, friction: 0.9, cols: [B(0, 0.015, 0, 0.045, 0.015, 0.065, 0xf4f0e6)] });
    });
    // Tonneaux, caisses, poubelle, plante, jukebox
    for (const [x, z] of [[-6.6, 5.6], [-6.7, 6.6], [-5.8, 6.3]]) this.addBody({ kind: 'tonneau', drag: true, pos: { x, y: 0, z }, mass: 30, cols: [C(0, 0.45, 0, 0.45, 0.33, wood), C(0, 0.75, 0, 0.03, 0.34, metal), C(0, 0.15, 0, 0.03, 0.34, metal)] });
    for (const [x, y, z] of [[6.5, 0.25, 6.4], [6.5, 0.25, 5.8], [6.5, 0.75, 6.1], [3.4, 0.25, -6.9]]) this.addBody({ kind: 'caisse', pos: { x, y, z }, mass: 8, cols: [B(0, 0, 0, 0.28, 0.24, 0.28, 0xa07840)] });
    this.addBody({ fixed: true, pos: { x: 7.05, y: 0, z: -4.2 }, cols: [B(0, 0.95, 0, 0.3, 0.95, 0.55, 0x4a2c16), B(-0.31, 1.3, 0, 0.01, 0.45, 0.45, 0x2a1a0c), B(-0.32, 0.5, 0, 0.01, 0.02, 0.5, 0x9a7a3c)] });   // armoire
    this.addBody({ kind: 'poubelle', pos: { x: 6.7, y: 0, z: -5.5 }, mass: 4, cols: [C(0, 0.25, 0, 0.25, 0.2, 0x555555)] });                                                       // poubelle
    this.addBody({ kind: 'plante', pos: { x: 6.7, y: 0, z: -6.6 }, mass: 10, cols: [C(0, 0.2, 0, 0.2, 0.22, 0x8a4a2a), { shape: 'ball', size: [0.4], off: [0, 0.75, 0], color: 0x2f7a3a }] });   // plante
    // ---------- Scène (fixe, surélevée de 40 cm), centrée contre le mur de la façade, face au comptoir ----------
    // piano droit à gauche, les deux joueurs de banjo assis sur des tabourets, tournés vers la salle
    const SX0 = -2.1, SX1 = 2.1, SZ0 = -7.5, SZ1 = -5.2, SH = 0.4;
    const scx = (SX0 + SX1) / 2, scz = (SZ0 + SZ1) / 2;
    this.addBody({ fixed: true, kind: 'scène', pos: { x: scx, y: 0, z: scz }, friction: 0.9, cols: [B(0, SH / 2, 0, (SX1 - SX0) / 2, SH / 2, (SZ1 - SZ0) / 2, 0x4a2a18), B(0, SH + 0.005, 0, (SX1 - SX0) / 2 - 0.05, 0.005, (SZ1 - SZ0) / 2 - 0.05, 0x7a1a1a)] });
    // marches devant et sur les côtés (on peut aussi tomber de la scène)
    this.addBody({ fixed: true, pos: { x: -0.9, y: 0, z: SZ1 + 0.22 }, cols: [B(0, 0.1, 0, 0.55, 0.1, 0.22, 0x5a3420)] });
    this.addBody({ fixed: true, pos: { x: SX0 - 0.22, y: 0, z: SZ1 - 0.7 }, cols: [B(0, 0.1, 0, 0.22, 0.1, 0.5, 0x5a3420)] });
    this.addBody({ fixed: true, pos: { x: SX1 + 0.22, y: 0, z: SZ1 - 0.7 }, cols: [B(0, 0.1, 0, 0.22, 0.1, 0.5, 0x5a3420)] });
    // piano droit : très lourd, sur petites roulettes (il glisse), on peut le traîner et le pousser
    this.addBody({ kind: 'piano', drag: true, pos: { x: -1.25, y: SH, z: -7.05 }, mass: 180, friction: 0.07, damping: 0.05, cols: [
      B(0, 0.62, 0, 0.75, 0.56, 0.28, 0x1a1a1a), B(0, 0.78, 0.36, 0.72, 0.03, 0.1, 0xf2f2f2), B(0, 0.75, 0.37, 0.72, 0.012, 0.1, 0x111111),
      B(-0.66, 0.36, 0.3, 0.06, 0.32, 0.08, 0x1a1a1a), B(0.66, 0.36, 0.3, 0.06, 0.32, 0.08, 0x1a1a1a), B(0, 0.04, 0, 0.75, 0.04, 0.28, 0x333333)] });
    // tabouret de piano (à deux mains), pied de micro (léger), enceinte
    this.addBody({ kind: 'banc de piano', pos: { x: -1.25, y: SH, z: -6.35 }, mass: 9, cols: [B(0, 0.45, 0, 0.35, 0.05, 0.17, 0x2a1a10), B(-0.3, 0.2, 0, 0.03, 0.2, 0.14, 0x2a1a10), B(0.3, 0.2, 0, 0.03, 0.2, 0.14, 0x2a1a10)] });
    this.addBody({ kind: 'pied de micro', pos: { x: 0.45, y: SH, z: -5.55 }, mass: 1.8, cols: [C(0, 0.02, 0, 0.02, 0.18, metal), C(0, 0.75, 0, 0.73, 0.012, metal), { shape: 'ball', size: [0.045], off: [0, 1.5, 0], color: 0x222222 }] });
    this.addBody({ kind: 'enceinte', pos: { x: 1.75, y: SH, z: -7.15 }, mass: 11, cols: [B(0, 0.45, 0, 0.25, 0.45, 0.22, 0x202020), C(0, 0.6, 0.225, 0.006, 0.13, 0x555555)] });
    // les deux tabourets des joueurs de banjo (assez écartés pour que les manches ne se croisent pas), légèrement tournés l'un vers l'autre
    this.bandStools = [];
    for (const [x, yaw] of [[-0.25, 0.22], [1.15, -0.22]]) {
      const st = this.addBody({ kind: 'tabouret', pos: { x, y: SH, z: -6.25 }, mass: 7, cols: [C(0, 0.6, 0, 0.04, 0.19, 0x6a3a1a), C(0, 0.3, 0, 0.28, 0.035, 0x3e2614), C(0, 0.02, 0, 0.02, 0.17, 0x3e2614)] });
      st.seatTop = { x: 0, y: 0.63, z: 0 }; st.seatYaw = yaw; st.stage = true; this.bandStools.push(st);
    }
    // ---------- Plus d'objets physiques dans la salle ----------
    // mange-debout (hautes tables, lourdes, on les traîne / renverse)
    for (const [x, z] of [[-3.2, 3.5], [1.7, 3.3]]) {
      this.addBody({ kind: 'mange-debout', drag: true, pos: { x, y: 0, z }, mass: 26, cols: [C(0, 1.06, 0, 0.025, 0.32, light), C(0, 0.53, 0, 0.52, 0.04, metal), C(0, 0.02, 0, 0.02, 0.24, metal)] });
      bottle(x + 0.05, 1.09, z); glass(x - 0.12, 1.09, z + 0.08);
      this.addBody({ kind: 'cendrier', pos: { x: x + 0.12, y: 1.09, z: z - 0.12 }, mass: 0.5, cols: [C(0, 0.02, 0, 0.02, 0.06, 0x777777)] });
    }
    // banquette le long du mur gauche (lourde, à traîner)
    this.addBody({ kind: 'banquette', drag: true, pos: { x: -6.95, y: 0, z: -4.0 }, mass: 34, cols: [B(0, 0.22, 0, 0.27, 0.22, 0.95, 0x5a1f1f), B(-0.22, 0.6, 0, 0.05, 0.2, 0.95, 0x5a1f1f)] });
    // fûts de bière couchés : ils ROULENT quand on les pousse
    for (const [x, z] of [[-5.6, 4.2], [-4.9, 4.5]]) this.addBody({ kind: 'fût', drag: true, pos: { x, y: 0.25, z }, rotZ: Math.PI / 2, rotY: 0.3, mass: 16, friction: 0.5, damping: 0.02, cols: [C(0, 0, 0, 0.3, 0.25, 0x9a9a9a), C(0, 0.27, 0, 0.03, 0.26, 0x666666), C(0, -0.27, 0, 0.03, 0.26, 0x666666)] });
    // portemanteau (à deux mains : une vraie massue), ardoise, seau à glace
    this.addBody({ kind: 'portemanteau', pos: { x: 5.6, y: 0, z: 7.0 }, mass: 6, cols: [C(0, 0.03, 0, 0.03, 0.22, dark), C(0, 0.9, 0, 0.88, 0.025, dark), B(0, 1.72, 0, 0.18, 0.015, 0.015, dark), B(0, 1.72, 0, 0.015, 0.015, 0.18, dark)] });
    this.addBody({ kind: 'ardoise', pos: { x: 5.2, y: 0, z: -6.9 }, mass: 4.5, cols: [B(0, 0.5, 0.12, 0.3, 0.45, 0.015, 0x1e2a1e), B(0, 0.5, -0.12, 0.3, 0.45, 0.015, 0x1e2a1e)] });
    this.addBody({ kind: 'seau à glace', pos: { x: 0.8, y: 1.08, z: H - 1.5 }, mass: 1.5, cols: [C(0, 0.1, 0, 0.1, 0.11, 0xbfc7cf)] });
    for (let i = 0; i < 2; i++) this.addBody({ kind: 'tabouret', pos: { x: -3.2 + i * 0.55, y: 0, z: 2.8 + i * 0.1 }, mass: 7, cols: [C(0, 0.72, 0, 0.04, 0.2, red), C(0, 0.36, 0, 0.33, 0.035, metal), C(0, 0.02, 0, 0.02, 0.18, metal)] });
    for (const [x, z] of [[-4.5, -1.5], [2.2, -4.5], [4.6, 2.2]]) this.addBody({ kind: 'cendrier', pos: { x: x - 0.2, y: 0.77, z: z - 0.1 }, mass: 0.5, cols: [C(0, 0.02, 0, 0.02, 0.06, 0x777777)] });
    this.stage = { x0: SX0, x1: SX1, z0: SZ0, z1: SZ1, h: SH };

    // ---------- Saloon : lustres suspendus, crachoirs, poker ----------
    const R = this.R; this.ropes = [];
    // lustres en roue de chariot, suspendus par une corde (ils se balancent quand on les touche)
    for (const [lx, lz] of [[0.2, 0.2], [-2.6, -2.8], [2.8, -2.4]]) {
      const top = { x: lx, y: ROOM.wallH * 2 - 0.05, z: lz }, L = ROOM.wallH * 2 - 3.15;   // (le lustre reste à ~3,1 m : la corde s'allonge avec le plafond)
      const anchor = this.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(top.x, top.y, top.z));
      const spokes = []; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; spokes.push({ shape: 'box', size: [0.55, 0.02, 0.02], off: [0, 0, 0], color: 0x3e2614, rotY: a }); }
      const rim = []; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; rim.push(B(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55, 0.03, 0.03, 0.16, 0x3e2614, { rotY: -a })); }
      const candles = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.26; candles.push(C(Math.cos(a) * 0.55, 0.09, Math.sin(a) * 0.55, 0.06, 0.025, 0xfff0c8)); }
      const ch = this.addBody({ kind: 'lustre', pos: { x: lx, y: top.y - L, z: lz }, mass: 14, damping: 0.05, cols: [C(0, 0, 0, 0.05, 0.09, 0x2a1a0c), ...spokes, ...rim, ...candles] });
      ch.noGrab = true; ch.lamp = true;
      const joint = this.world.createImpulseJoint(R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: L, z: 0 }), anchor, ch.rb, true);
      this.ropes.push({ top, obj: ch, local: { x: 0, y: 0.05, z: 0 }, joint });
    }
    // crachoirs en laiton (on peut les ramasser et les lancer)
    for (const [x, z] of [[-3.9, 4.9], [-0.6, 4.9], [2.4, 4.9], [5.6, -2.8]]) this.addBody({ kind: 'crachoir', pos: { x, y: 0, z }, mass: 1.4, cols: [C(0, 0.08, 0, 0.08, 0.13, 0xb08a2a), C(0, 0.18, 0, 0.02, 0.09, 0xc89a30)] });
    // table de poker : cartes et jetons (légers, ils volent)
    const pk = tables[1];
    for (let i = 0; i < 6; i++) this.addBody({ kind: 'cartes', pos: { x: pk[0] - 0.25 + i * 0.1, y: 0.775, z: pk[1] + 0.12 * Math.sin(i) }, rotY: i * 0.7, mass: 0.05, cols: [B(0, 0.002, 0, 0.045, 0.002, 0.065, i % 2 ? 0xf4f0e6 : 0xe8e2d0)] });
    for (let i = 0; i < 3; i++) this.addBody({ kind: 'jetons', pos: { x: pk[0] + 0.2, y: 0.775, z: pk[1] - 0.2 + i * 0.08 }, mass: 0.2, cols: [C(0, 0.03, 0, 0.03, 0.025, [0xc02020, 0x2050c0, 0x20a040][i])] });
    // chapeau de cow-boy sur le portemanteau (il tombe si on bouscule)
    this.addBody({ kind: 'chapeau', pos: { x: 5.6, y: 1.76, z: 7.0 }, mass: 0.3, cols: [C(0, 0, 0, 0.008, 0.2, 0x6a4a2a), C(0, 0.06, 0, 0.06, 0.11, 0x6a4a2a)] });

    // Décor mural purement visuel (pas de physique) : cible de fléchettes, lampes, tapis
    this.decor = [
      { shape: 'cyl', size: [0.02, 0.25], pos: [2.3, 1.6, -7.47], rot: [Math.PI / 2, 0, 0], color: 0x222222 },
      { shape: 'cyl', size: [0.021, 0.16], pos: [2.3, 1.6, -7.46], rot: [Math.PI / 2, 0, 0], color: 0xbb2222 },
      { kind: 'rug', size: [3.6, 2.4], pos: [0.3, 0.006, -2.1] },
      ...tables.map(([x, z]) => ({ shape: 'cyl', size: [0.07, 0.07], pos: [x, 3.05, z], color: 0xffe2a0, light: true })),
      ...[-3.5, -1, 1.5].map((x) => ({ shape: 'cyl', size: [0.07, 0.07], pos: [x, 2.3, H - 1.6], color: 0xffe2a0, light: true })),
      { shape: 'cyl', size: [0.1, 0.2], pos: [0.2, 2.45, -5.9], color: 0xffd080, light: true },   // projecteur de la scène
      // enseignes et affiches
      { kind: 'sign', text: 'SALOON', sub: '— Whiskey · Poker · Piano —', size: [2.4, 0.6], pos: [H - 0.04, 3.25, -1.0], rot: [0, -Math.PI / 2, 0], bg: '#3a2010', fg: '#f0c860' },
      { kind: 'sign', text: 'WANTED', sub: 'DEAD OR ALIVE · $500', poster: true, size: [0.55, 0.75], pos: [-H + 0.03, 1.7, -1.6], rot: [0, Math.PI / 2, 0] },
      { kind: 'sign', text: 'WANTED', sub: 'BILLY "LA BAFFE" · $300', poster: true, size: [0.55, 0.75], pos: [-H + 0.03, 1.7, -2.4], rot: [0, Math.PI / 2, 0] },
      { kind: 'sign', text: 'WANTED', sub: 'CALAMITY JOE · $1000', poster: true, size: [0.55, 0.75], pos: [H - 0.03, 1.7, 2.2], rot: [0, -Math.PI / 2, 0] },
      { kind: 'sign', text: 'NO GUNS', sub: 'Les bagarres, oui.', size: [0.9, 0.35], pos: [H - 0.03, 2.5, -1.0], rot: [0, -Math.PI / 2, 0], bg: '#2a1a0c', fg: '#e8d8b0' },
      { kind: 'sign', text: 'TONIGHT', sub: 'Piano & Rixe', poster: true, size: [0.6, 0.8], pos: [-2.6, 1.6, -H + 0.03], rot: [0, 0, 0] },
      // miroir derrière le comptoir
      { shape: 'box', size: [2.6, 0.45, 0.01], pos: [-1, 1.9, H - 0.06], color: 0x9fb4bf, metal: true },
      // poutres du plafond (au-dessus de l'étage)
      ...[-5, -2.5, 0, 2.5, 5].map((x) => ({ shape: 'box', size: [0.14, 0.14, H], pos: [x, ROOM.wallH * 2 - 0.15, 0], color: 0x3e2614 })),
      // lambris (bas des murs) et plinthes
      { shape: 'box', size: [H, 0.5, 0.02], pos: [0, 0.5, -H + 0.02], color: 0x4a2c16 }, { shape: 'box', size: [0.02, 0.5, H], pos: [-H + 0.02, 0.5, 0], color: 0x4a2c16 }, { shape: 'box', size: [0.02, 0.5, H], pos: [H - 0.02, 0.5, 0], color: 0x4a2c16 },
      // crâne de longhorn au-dessus de l'estrade, roue de chariot au mur, fusils croisés
      { shape: 'box', size: [0.12, 0.1, 0.06], pos: [0, 3.0, -H + 0.08], color: 0xe8e0cc }, { shape: 'box', size: [0.45, 0.03, 0.03], pos: [-0.37, 3.08, -H + 0.08], rot: [0, 0, 0.35], color: 0xe8e0cc }, { shape: 'box', size: [0.45, 0.03, 0.03], pos: [0.37, 3.08, -H + 0.08], rot: [0, 0, -0.35], color: 0xe8e0cc },
      { shape: 'cyl', size: [0.04, 0.6], pos: [5.8, 2.4, -H + 0.05], rot: [Math.PI / 2, 0, 0], color: 0x5a3416 },
      { shape: 'box', size: [0.9, 0.025, 0.04], pos: [-H + 0.06, 2.35, -3.4], rot: [0.4, Math.PI / 2, 0], color: 0x3a2a1a }, { shape: 'box', size: [0.9, 0.025, 0.04], pos: [-H + 0.06, 2.35, -3.4], rot: [-0.4, Math.PI / 2, 0], color: 0x3a2a1a },
      // mur de droite (sous l'enseigne) : grand tableau du désert, appliques, étagère de livres, fers à cheval
      { kind: 'painting', size: [1.5, 0.95], pos: [H - 0.05, 1.5, -1.0], yaw: -Math.PI / 2, seed: 3 },
      { kind: 'sconce', pos: [H - 0.03, 1.75, -2.05], yaw: -Math.PI / 2 }, { kind: 'sconce', pos: [H - 0.03, 1.75, 0.05], yaw: -Math.PI / 2 },
      { kind: 'wallshelf', len: 1.1, pos: [H - 0.02, 1.45, -3.2], yaw: -Math.PI / 2, seed: 5 },
      ...[-2.9, -2.6, -2.3].map((z, i) => ({ kind: 'horseshoe', pos: [H - 0.03, 2.05 + (i % 2) * 0.06, z], yaw: -Math.PI / 2 })),
      // autres murs : trophées, fusils au râtelier, tableaux, appliques
      { kind: 'antlers', pos: [-1, 2.6, H - 0.05], yaw: Math.PI }, { kind: 'rifles', pos: [-H + 0.04, 1.5, -3.6], yaw: Math.PI / 2 },
      { kind: 'painting', size: [0.9, 0.65], pos: [-H + 0.05, 1.75, -5.4], yaw: Math.PI / 2, seed: 7 }, { kind: 'painting', size: [0.8, 0.6], pos: [4.2, 1.95, -H + 0.05], yaw: 0, seed: 9 },
      { kind: 'sconce', pos: [-H + 0.03, 1.8, -6.4], yaw: Math.PI / 2 }, { kind: 'sconce', pos: [3.0, 1.8, -H + 0.03], yaw: 0 }, { kind: 'sconce', pos: [5.4, 1.8, -H + 0.03], yaw: 0 },
      { kind: 'wallshelf', len: 0.9, pos: [-4.6, 1.5, -H + 0.02], yaw: 0, seed: 11 }, { kind: 'antlers', pos: [-H + 0.05, 4.3, 2.0], yaw: Math.PI / 2, seed: 2 }, { kind: 'painting', size: [1.0, 0.7], pos: [H - 0.05, 4.4, 2.6], yaw: -Math.PI / 2, seed: 13 },
      // lanternes murales
      ...[[-H + 0.12, 2.2, -4.4], [-H + 0.12, 3.9, 6.2], [H - 0.12, 4.0, 6.2], [H - 0.12, 2.2, -5.6], [-0.9, 2.2, -H + 0.12], [-2.2, 4.1, H - 0.12], [3.2, 4.1, H - 0.12]].map((p) => ({ shape: 'box', size: [0.07, 0.11, 0.07], pos: p, color: 0xffc860, light: true, nolight: true })),
      { kind: 'curtain' },
    ];
  }

  // Fin de partie : il ne reste qu'un combattant debout
  checkWinner() {
    if (this.over || this.series) return;   // (en série, c'est le mode de jeu qui décide de la fin)
    const cs = this.humans.filter((h) => h.contestant || h.role === 'player'), alive = cs.filter((h) => !h.ko);
    if (cs.length >= 2 && alive.length <= 1) { this.over = { winner: alive[0] || null, t: this.time }; this.events.push({ type: 'gameOver', who: alive[0] ? alive[0].index : -1, t: this.time }); }
  }
  // ---------- Étage : balcon, escalier, rambardes qui cassent ----------
  buildUpper() {
    const R = this.R, F = FLOOR, H = ROOM.half;
    const B = (x, y, z, hx, hy, hz, color, more = {}) => ({ shape: 'box', size: [hx, hy, hz], off: [x, y, z], color, ...more });
    const C = (x, y, z, hh, r, color) => ({ shape: 'cyl', size: [hh, r], off: [x, y, z], color });
    // plancher du balcon (dalle fixe de 15 cm)
    const depth = H - F.z0;
    this.addStatic(H, 0.075, depth / 2, 0, F.h - 0.075, F.z0 + depth / 2, 'balcony');
    // poteaux qui portent le balcon
    this.balconyPosts = [-4.6, -1.0, 3.5, 6.6];
    for (const x of this.balconyPosts) this.addBody({ fixed: true, kind: 'poteau', pos: { x, y: 0, z: F.z0 + 0.08 }, cols: [B(0, (F.h - 0.15) / 2, 0, 0.09, (F.h - 0.15) / 2, 0.09, 0x4a2c16), B(0, 0.08, 0, 0.13, 0.08, 0.13, 0x3e2614), B(0, F.h - 0.3, 0, 0.13, 0.08, 0.13, 0x3e2614)] });
    // escaliers : un coin plein (plan incliné sous les marches) le long de chaque mur latéral
    this.stairs = [];
    const railCols = (lh, spindles) => {
      const cols = [B(0, 0.5, 0, lh, 0.46, 0.025, 0xe8dcc4, { vis: false, hidden: true }), B(0, 0.98, 0, lh + 0.02, 0.045, 0.06, 0x5a3416), B(0, 0.1, 0, lh, 0.035, 0.045, 0x5a3416, { vis: true })];
      for (let i = 0; i < spindles; i++) cols.push(B(-lh + (i + 0.5) * 2 * lh / spindles, 0.54, 0, 0.022, 0.4, 0.022, 0xe8dcc4, { vis: true }));
      return cols;
    };
    this.rails = [];
    for (const S of STAIRS) {
      const L = S.z1 - S.z0, th = Math.atan2(F.h, L);
      this.stairs.push({ ...S, h: F.h, angle: th });
      const pts = new Float32Array([S.x0, 0, S.z0, S.x1, 0, S.z0, S.x0, 0, S.z1, S.x1, 0, S.z1, S.x0, F.h, S.z1, S.x1, F.h, S.z1]);
      const srb = this.world.createRigidBody(R.RigidBodyDesc.fixed());
      const scol = this.world.createCollider(R.ColliderDesc.convexHull(pts).setFriction(1.0).setCollisionGroups(groups(GROUP.STATIC, 0xffff)), srb);
      this.statics.push({ rb: srb, collider: scol, kind: 'stairs', size: [0, 0, 0] });
      // rampe (côté salle), inclinée comme les marches
      const xr = S.open === 'x1' ? S.x1 + 0.03 : S.x0 - 0.03;
      const nS = 4, Ls = Math.hypot(L, F.h) / nS, qS = M.qaxis(1, 0, 0, -th), qSy = M.qmul(qS, M.qaxis(0, 1, 0, Math.PI / 2));
      for (let i = 0; i < nS; i++) {
        const u = (i + 0.5) / nS, cols = [B(0, 0.5, 0, Ls / 2 - 0.01, 0.46, 0.025, 0xe8dcc4, { hidden: true }), B(0, 0.98, 0, Ls / 2, 0.045, 0.06, 0x5a3416)];
        for (let k = 0; k < 3; k++) cols.push(B(-Ls / 2 + (k + 0.5) * Ls / 3, 0.52, 0, 0.022, 0.42, 0.022, 0xe8dcc4, { vis: true, rotZ: th }));
        this.addRail({ x: xr, y: u * F.h + 0.01, z: S.z0 + u * L }, qSy, cols);
      }
      // marches (visuelles, sur le plan incliné) et flanc
      const nStep = Math.round(L / 0.45), rise = F.h / nStep, run = L / nStep;
      for (let i = 0; i < nStep; i++) this.decor.push({ shape: 'box', size: [(S.x1 - S.x0) / 2, rise / 2 + 0.01, run / 2 + 0.01], pos: [(S.x0 + S.x1) / 2, rise * (i + 0.5), S.z0 + run * (i + 0.5)], color: i % 2 ? 0x6b4226 : 0x72482a, wood: true, step: true });
      this.decor.push({ kind: 'wedge', x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1, h: F.h, open: S.open, color: 0x4a2c16 });
    }
    // ---------- Rambardes du balcon : chaque tronçon est fixe tant qu'il tient, puis devient un objet libre quand il casse ----------
    const nSeg = 13, x0 = STAIRS[0].x1, x1 = STAIRS[1].x0, seg = (x1 - x0) / nSeg;
    for (let i = 0; i < nSeg; i++) this.addRail({ x: x0 + (i + 0.5) * seg, y: F.h, z: F.z0 + 0.04 }, { x: 0, y: 0, z: 0, w: 1 }, railCols(seg / 2 - 0.005, 4));
    // ---------- Mobilier de l'étage ----------
    const wood = 0x6b4226, dark = 0x3e2614, light = 0x9a6a3c, Y = F.h;
    const tb = this.addBody({ kind: 'table', pos: { x: 3.9, y: Y, z: 6.5 }, mass: 11, cols: [C(0, 0.74, 0, 0.025, 0.4, light), C(0, 0.37, 0, 0.35, 0.05, dark), C(0, 0.02, 0, 0.02, 0.26, dark)] });
    void tb;
    for (const [cx, cz, yaw] of [[3.1, 6.6, Math.PI / 2], [4.7, 6.4, -Math.PI / 2]]) this.addBody({ kind: 'chaise', pos: { x: cx, y: Y, z: cz }, rotY: yaw, mass: 6, cols: [
      B(0, 0.45, 0, 0.2, 0.025, 0.2, wood), B(0, 0.75, -0.18, 0.2, 0.28, 0.02, wood), B(0.17, 0.22, 0.17, 0.02, 0.22, 0.02, dark), B(-0.17, 0.22, 0.17, 0.02, 0.22, 0.02, dark), B(0.17, 0.22, -0.17, 0.02, 0.22, 0.02, dark), B(-0.17, 0.22, -0.17, 0.02, 0.22, 0.02, dark)] });
    this.addBody({ kind: 'bouteille', pos: { x: 3.95, y: Y + 0.77, z: 6.45 }, mass: 0.6, restitution: 0.2, cols: [C(0, 0.11, 0, 0.11, 0.04, 0x6b4a1e), C(0, 0.27, 0, 0.05, 0.015, 0x2e6b2e)] });
    this.addBody({ kind: 'verre', pos: { x: 3.7, y: Y + 0.77, z: 6.6 }, mass: 0.25, restitution: 0.15, cols: [C(0, 0.06, 0, 0.06, 0.04, 0xc8e0e8)] });
    this.addBody({ kind: 'tonneau', drag: true, pos: { x: 6.7, y: Y, z: 6.8 }, mass: 30, cols: [C(0, 0.45, 0, 0.45, 0.33, wood), C(0, 0.75, 0, 0.03, 0.34, 0x8a8a8a), C(0, 0.15, 0, 0.03, 0.34, 0x8a8a8a)] });
    this.addBody({ kind: 'caisse', pos: { x: -5.4, y: Y + 0.25, z: 7.0 }, mass: 8, cols: [B(0, 0, 0, 0.28, 0.24, 0.28, 0xa07840)] });
    this.addBody({ kind: 'malle', drag: true, pos: { x: 0.6, y: Y, z: 7.05 }, mass: 22, cols: [B(0, 0.25, 0, 0.45, 0.25, 0.26, 0x6a3a1a), B(0, 0.52, 0, 0.47, 0.03, 0.28, 0x3a2010)] });
    this.addBody({ kind: 'chaise à bascule', pos: { x: -2.6, y: Y, z: 6.6 }, rotY: 0.4, mass: 7, cols: [B(0, 0.42, 0, 0.22, 0.03, 0.22, wood), B(0, 0.8, -0.2, 0.22, 0.35, 0.02, wood), B(0.2, 0.08, 0, 0.02, 0.06, 0.32, dark), B(-0.2, 0.08, 0, 0.02, 0.06, 0.32, dark), B(0.2, 0.25, 0, 0.02, 0.15, 0.02, dark), B(-0.2, 0.25, 0, 0.02, 0.15, 0.02, dark)] });
    // décor : portes des chambres, bordure du balcon
    this.decor.push({ shape: 'box', size: [H, 0.09, 0.05], pos: [0, F.h - 0.08, F.z0 - 0.03], color: 0x5a3416 });           // bordure moulurée
    for (const dx of [-3.0, 1.0, 5.2]) {
      this.decor.push({ kind: 'door', pos: [dx, Y + 1.05, H - 0.04], size: [0.9, 2.1] });
    }
  }
  // Tir au pigeon : l'étage des tireurs est verrouillé. Une paroi invisible le long du balcon (et en haut des deux escaliers)
  // n'arrête QUE les tireurs ; les rambardes deviennent incassables et laissent passer les objets lancés.
  lockUpper(mask) {
    const R = this.R, F = FLOOR, rb = this.world.createRigidBody(R.RigidBodyDesc.fixed());
    this.world.createCollider(R.ColliderDesc.cuboid(ROOM.half, 1.3, 0.05).setTranslation(0, F.h + 1.3, F.z0 + 0.02).setCollisionGroups(groups(GROUP.STATIC, mask)), rb);
    this.upperLocked = true;
    for (const o of this.rails) if (o.rail) for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff & ~GROUP.STATIC & ~GROUP.BALL));
  }
  // meuble fixe tant qu'il tient (comptoir, étagères) : il casse sous un gros choc
  addFixedBreakable(kind, pos, mass, cols) {
    const o = this.addBody({ kind, pos, mass, cols, friction: 0.7 });
    o.rb.setBodyType(this.R.RigidBodyType.Fixed, false); o.noGrab = true; o.fixedBreak = true;
    return o;
  }
  addRail(pos, q, cols) {
    const R = this.R;
    const o = this.addBody({ kind: 'rambarde', pos, q, mass: 9, friction: 0.7, cols });
    o.rb.setBodyType(R.RigidBodyType.Fixed, false);
    o.rail = { acc: 0, dir: { x: 0, y: 0, z: 0 }, max: 0 }; o.noGrab = true; o.isRail = true;
    (this.railBodies ||= new Set()).add(o.rb.handle);
    this.rails.push(o); return o;
  }
  // Une rambarde casse quand elle encaisse un gros choc (somme des impulsions de contact sur un court instant)
  checkRails(dt) {
    const decay = Math.exp(-dt / CFG.railMemory);
    for (const o of this.rails) {
      if (!o.rail) continue;
      const rl = o.rail; rl.acc *= decay; rl.dir.x *= decay; rl.dir.z *= decay;
      const ct = o.rb.translation(); let J = 0, hitter = null, best = 0;
      for (const c of o.colliders) this.world.contactPairsWith(c, (c2) => {
        const prb = c2.parent(); if (!prb || prb.isFixed() || this.railBodies.has(prb.handle)) return;   // (pas d'effet domino entre tronçons)
        let j = 0; this.world.contactPair(c, c2, (m) => { for (let i = 0; i < m.numContacts(); i++) j += m.contactImpulse(i); });
        if (j <= 0) return;
        // un corps lancé casse, un corps qui s'appuie ou marche ne casse pas : on pondère par la vitesse de celui qui cogne
        const hum = this.colOwner?.get(c2.handle), lv = prb.linvel();
        const v = hum ? Math.max(hum.debug?.speed || 0, Math.hypot(lv.x, lv.z)) : Math.hypot(lv.x, lv.y, lv.z) * 1.3;
        j *= M.clamp(v / 2.2, 0.55, 1.7);
        const t = prb.translation(), dx = ct.x - t.x, dz = ct.z - t.z, dl = Math.hypot(dx, dz) || 1;
        rl.dir.x += dx / dl * j; rl.dir.z += dz / dl * j; J += j;
        if (j > best) { best = j; hitter = c2; }
      });
      rl.acc += J; rl.max = Math.max(rl.max, rl.acc); this.railMax = Math.max(this.railMax || 0, rl.acc);
      if (rl.acc > CFG.railBreakJ && !this.upperLocked) this.breakRail(o, hitter);
    }
  }
  breakRail(o, hitter) {
    const R = this.R, rl = o.rail; o.rail = null;
    o.rb.setBodyType(R.RigidBodyType.Dynamic, true);
    const n = Math.hypot(rl.dir.x, rl.dir.z) || 1, k = Math.min(CFG.railFly, rl.acc * 0.35);
    o.rb.applyImpulse({ x: rl.dir.x / n * k, y: k * 0.15, z: rl.dir.z / n * k }, true);
    o.rb.setAngvel({ x: (Math.random() - 0.5) * 3, y: (Math.random() - 0.5) * 2, z: (Math.random() - 0.5) * 3 }, true);
    o.noGrab = false; o.snapped = true;
    const who = hitter ? this.colOwner?.get(hitter.handle) || null : null;
    // la rambarde cède : ce qu'elle avait arrêté repart (le corps passe à travers au lieu de s'écraser contre)
    const back = Math.min(CFG.railPassThrough * rl.acc, 260), dx = rl.dir.x / n, dz = rl.dir.z / n;
    if (who) { for (const part of who.list) part.rb.applyImpulse({ x: dx * back * part.mass / who.mass, y: 0, z: dz * back * part.mass / who.mass }, true); who.ctrlLoss = Math.max(who.ctrlLoss || 0, 0.8); }
    else if (hitter && hitter.parent() && !hitter.parent().isFixed()) { const b = hitter.parent(); b.applyImpulse({ x: dx * back * 0.3, y: 0, z: dz * back * 0.3 }, true); }
    const p = o.rb.translation();
    this.events.push({ type: 'railBreak', pos: { x: p.x, y: p.y + 0.7, z: p.z }, J: rl.acc, who: who ? who.index : -1, t: this.time });
    // elle vole en morceaux (main courante, barreaux) qui partent dans le sens du choc
    o.vPrev = { x: rl.dir.x / n * k / Math.max(1, o.mass), y: 0.5, z: rl.dir.z / n * k / Math.max(1, o.mass) }; o.bk = { acc: rl.acc, hitter: who };
    this.breakProp(o);
  }

  // colliders du décor proches d'un perso (pour mesurer la charge sous ses pieds sans tout parcourir)
  envNear(h) {
    const t = h.parts.trunk.rb.translation(), out = [];
    for (const o of this.statics) for (const c of (o.colliders || [o.collider])) out.push(c);
    for (const o of this.props) { if (o.broken) continue; const p = o.rb.translation(); if (Math.abs(p.x - t.x) < 1.6 && Math.abs(p.z - t.z) < 1.6) for (const c of o.colliders || [o.collider]) out.push(c); }
    return out;
  }

  addHuman(opts) {
    const env = [];
    const h = new Humanoid(this.R, this.world, { index: this.humans.length, seed: this.humans.length + 1, env, ...opts });
    this.colOwner ||= new Map(); for (const part of h.list) for (const c of part.colliders) this.colOwner.set(c.handle, h);
    for (const part of h.list) if (/^(foot|shin)/.test(part.name)) for (const c of part.colliders) { c.setActiveHooks(this.R.ActiveHooks.FILTER_CONTACT_PAIRS); this.footCols.add(c.handle); }
    if (h.shared) for (const part of h.list) for (const c of part.colliders) { c.setActiveHooks(this.R.ActiveHooks.FILTER_CONTACT_PAIRS); this.sharedCols.add(c.handle); }
    // sol naturel (surface sans épaisseur) : détection continue des collisions pour les pieds, sinon un pied peut passer dessous
    // sol naturel (canyon) : la charge des pieds se lit sur les contacts réels (le sol est fait de nombreuses pièces)
    if (this.terrain) { h.terrainLoads = true; h.isHumanCol = (hd) => this.colOwner.has(hd); }
    this.humans.push(h); return h;
  }

  // Un tick de jeu (1/60 s) = plusieurs sous-pas physiques
  tick(dtTick = 1 / 60) {
    this.world.gravity = { x: 0, y: -CFG.gravity, z: 0 };
    this.world.numSolverIterations = CFG.solverIterations;
    const sub = Math.max(1, Math.round(CFG.physicsHz * dtTick));
    const dt = dtTick / sub;
    this.world.timestep = dt;
    if (this.ffActive) this.ffFreeze();
    for (const h of this.humans) {
      if (h.frozen) continue;
      // sécurité : un perso sorti du monde (ou au plafond) revient au centre
      const t = h.parts.trunk.rb.translation();
      const B = this.bounds; if (t.y < B.y0 || t.y > B.y1 || t.x < B.x0 || t.x > B.x1 || t.z < B.z0 || t.z > B.z1) h.respawn(this.respawnAt?.(h) || { x: 0, y: 0, z: 0 });
      if (h.lockT > this.time) { const i = h.input; i.x = i.z = 0; i.jump = i.sprint = i.hang = i.bowl = false; }
      if (h.noFight) { const i = h.input; i.attack = i.kick = i.grab = i.push = i.slapL = i.slapR = i.drink = false; i.grabTarget = null; }
      if (h.punchOnly) { const i = h.input; i.kick = i.grab = i.push = i.drink = false; i.grabTarget = null; }   // (coureurs des Quilles : coups de poing seulement)
      if (h.onlyThrow) { const i = h.input; i.kick = i.push = i.slapL = i.slapR = i.drink = false; if (!h.carry) i.attack = false; if (h.noDrop) i.grab = false; }
      if (h.latRail) { const i = h.input; h._lat = M.clamp(i.lat ?? i.x ?? 0, -1, 1); i.x = i.z = 0; i.sprint = i.jump = false; }   // (lanceur des Quilles : le côté se fait directement, sans marcher)
      h.env = this.envNear(h); this.handleObjects(h);
    }
    this.updateFoes(); this.refill(dtTick); this.kickSmall(dtTick); this.checkWinner(); this.updatePuddles(dtTick); this.indirectHits();
    // jambes en train de frapper : elles touchent aussi les petits meubles
    this.kickCols.clear(); for (const h of this.humans) if (h.kick && h.kick.phase !== 'recover') for (const p of [h.kick.leg.foot, h.kick.leg.shin]) for (const c of p.colliders) this.kickCols.add(c.handle);
    for (let i = 0; i < sub; i++) {
      for (const h of this.humans) if (!h.frozen) { if (!this.arena || this.arena === 'saloon') h.onStairs = !!stairsAt(h.parts.trunk.rb.translation()); h.step(dt); }
      // vitesse de la main AVANT le pas physique (après le choc, le solveur l'a déjà freinée)
      for (const h of this.humans) for (const a of h.arms) if (a.phase === 'strike') { a.vPre = a.hand.rb.linvel(); a.wPre = a.hand.rb.angvel(); }
      for (const o of this.breakables) if (!o.fixedBreak) o.vPrev = o.rb.linvel();
      for (const f of this.substepHooks) f(dt);
      this.world.step(this.eq, this.hooks);
      // chocs sur les meubles
      this.eq.drainContactForceEvents((e) => { const h1 = e.collider1(), h2 = e.collider2(), j = e.totalForceMagnitude() * dt; const o1 = this.breakCol.get(h1), o2 = this.breakCol.get(h2); if (o1) this.hitBreakable(o1, h2, j); if (o2) this.hitBreakable(o2, h1, j); });
      { const dec = Math.exp(-dt / CFG.breakMemory), grace = this.time < CFG.breakGrace; const toBreak = []; for (const o of this.breakables) { o.bk.acc = grace ? 0 : o.bk.acc * dec; if (o.bk.acc > o.breakJ) toBreak.push(o); } for (const o of toBreak) this.breakProp(o); }   // (pas de casse pendant que tout se met en place au début)
      for (const h of this.humans) if (!h.frozen) h.measureLoads(dt);
      this.checkSlaps();
      this.checkKicks();
      this.checkPushes();
      this.holdObjects(dt);
      this.checkProjectiles(dt);
      this.checkRails(dt);
      for (const h of this.humans) if (h.vomitStart !== undefined && h.vomitStart !== h._vomitSeen) { h._vomitSeen = h.vomitStart; this.events.push({ type: 'vomit', who: h.index, t: this.time }); this.startPuddle(h); }
      this.time += dt;
    }
    this.propImpacts(dtTick);
    // mémoire courte des actions (pour que les PNJ réagissent) : coups, poussées, objets lancés
    this.recentEvents = (this.recentEvents || []).filter((e) => this.time - e.t < 1.5);
    for (const e of this.events) if (!e._seen && (e.type === 'slap' || e.type === 'push' || e.type === 'shoveObj' || e.type === 'break')) { e._seen = true; this.recentEvents.push(e); }
  }

  // Manche jouée en accéléré (le joueur éliminé est passé aux résultats) : les figurants loin de la bagarre sont mis en
  // sommeil (ni contrôle ni physique) tant qu'aucun combattant n'approche ; dès qu'un combattant passe près d'eux, ils se réveillent.
  ffFreeze() {
    if ((this._ffN = (this._ffN || 0) + 1) % 6) return;
    const act = this.humans.filter((h) => this.ffActive(h)).map((h) => h.parts.trunk.rb.translation());
    for (const h of this.humans) {
      if (this.ffActive(h)) { if (h.frozen) this.thaw(h); continue; }
      const p = h.parts.trunk.rb.translation(), near = act.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < (h.dead || h.ko ? 1.6 : 3.2)) || h.parts.trunk.rb.linvel().y < -1;
      if (near && h.frozen) this.thaw(h);
      else if (!near && !h.frozen && Math.hypot(h.parts.trunk.rb.linvel().x, h.parts.trunk.rb.linvel().z) < 0.4) { h.frozen = true; for (const q of h.list) q.rb.sleep(); }
    }
  }
  thaw(h) { h.frozen = false; for (const q of h.list) q.rb.wakeUp(); }
  stopFF() { this.ffActive = null; for (const h of this.humans) if (h.frozen) this.thaw(h); }

  // ---------- Objets : attraper / lâcher / lancer / boire ----------
  handPos(arm) { const rb = arm.hand.rb, t = rb.translation(); const q = rb.rotation(); const o = { x: 0, y: -0.21, z: 0 };
    const tx = 2 * (q.y * o.z - q.z * o.y), ty = 2 * (q.z * o.x - q.x * o.z), tz = 2 * (q.x * o.y - q.y * o.x);
    return { x: t.x + o.x + q.w * tx + (q.y * tz - q.z * ty), y: t.y + o.y + q.w * ty + (q.z * tx - q.x * tz), z: t.z + o.z + q.w * tz + (q.x * ty - q.y * tx) }; }
  // point le plus proche de l'objet (boîte englobante de ses formes, repère local)
  localOf(o, p) { const t = o.rb.translation(), q = o.rb.rotation(); const d = { x: p.x - t.x, y: p.y - t.y, z: p.z - t.z };
    const qi = { x: -q.x, y: -q.y, z: -q.z, w: q.w }; const tx = 2 * (qi.y * d.z - qi.z * d.y), ty = 2 * (qi.z * d.x - qi.x * d.z), tz = 2 * (qi.x * d.y - qi.y * d.x);
    return { x: d.x + qi.w * tx + (qi.y * tz - qi.z * ty), y: d.y + qi.w * ty + (qi.z * tx - qi.x * tz), z: d.z + qi.w * tz + (qi.x * ty - qi.y * tx) }; }
  bbox(o) { if (o._bb) return o._bb; const b = { min: [9, 9, 9], max: [-9, -9, -9] };
    for (const c of o.cols) { const off = c.off || [0, 0, 0]; const ext = c.shape === 'box' ? c.size : c.shape === 'cyl' ? [c.size[1], c.size[0], c.size[1]] : [c.size[0], c.size[0], c.size[0]];
      for (let k = 0; k < 3; k++) { b.min[k] = Math.min(b.min[k], off[k] - ext[k]); b.max[k] = Math.max(b.max[k], off[k] + ext[k]); } }
    return (o._bb = b); }
  // Choix simple : d'abord les petits objets (verres, bouteilles) autour du buste ; sinon un objet lourd juste devant.
  pickObject(h, pref = null) {
    const t = h.parts.trunk.rb.translation(), fw = { x: Math.sin(h.heading), z: Math.cos(h.heading) };
    let small = null, ss = 1e9, big = null, bs = 1e9, drink = null, ds = 1e9;
    for (const o of this.props) {
      if (o.broken || o.heldBy || o.noGrab || (o.mass > CFG.grabMaxMass && !o.drag)) continue;
      if (this.grabFilter && !this.grabFilter(h, o)) continue;
      if (pref && o !== pref) continue;
      if (this.bigOnly && o.mass < 3) continue;   // (Tir au pigeon : seulement le gros mobilier)
      const p = o.rb.translation(), dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz);
      const front = (dx * fw.x + dz * fw.z) / (d || 1);   // 1 = droit devant
      if (o.mass < 2) {
        const py = p.y - (h.floorY ?? 0);   // (hauteur par rapport au sol sous ses pieds : balcon, scène...)
        if (py < -0.2 || py > 1.75 || d > CFG.grabReachSmall * (h.reachK || 1)) continue;
        const sc = d * (1.4 - 0.4 * front) + (o.full ? 0 : 0.25);   // on préfère devant soi, et plein
        if (sc < ss) { ss = sc; small = o; }
        // verre de boisson plein (verre, chope ; pas la bouteille entière), un peu plus loin qu'un petit objet ordinaire
        if (o.full && o.kind !== 'bouteille' && sc < ds) { ds = sc; drink = o; }
      } else {
        // objet lourd : distance au bord de sa boîte (une chaise est large)
        const b = this.bbox(o), r = Math.max(b.max[0], -b.min[0], b.max[2], -b.min[2]);
        const de = Math.max(0, d - r);
        // (portée un peu plus large qu'avant, et sur les côtés aussi : le gros mobilier doit passer avant les accessoires à côté)
        if (de > CFG.grabReachBig * (h.reachK || 1) + 0.25 - (o.drag ? 0.05 : 0) || front < -0.35) continue;   // (portée élargie : le gros mobilier est prioritaire)
        const sc = de - 0.3 * front;
        if (sc < bs) { bs = sc; big = o; }
      }
    }
    if (pref) return small || big;
    // sélection selon l'endroit : accoudé au comptoir, un verre plein à portée passe avant tout ;
    // partout ailleurs, le gros mobilier (table, chaise, tabouret, tonneau...) passe avant les petits accessoires
    if (drink && this.nearCounter(h) && !(big && bs < 0.15)) return drink;   // (sauf si un meuble est collé devant soi)
    if (h.arms.some((a) => a.hold)) return small || big;   // (une main déjà prise : on ne peut saisir qu'un petit objet de plus)
    return big || small;
  }
  // près du comptoir (à moins de 1,2 m de son bord) ?
  nearCounter(h) {
    if (!this.counterSegs?.length) return false;
    const t = h.parts.trunk.rb.translation();
    for (const c of this.counterSegs) { if (c.broken) continue; const b = this.bbox(c), q = this.localOf(c, t);
      const dx = Math.max(0, b.min[0] - q.x, q.x - b.max[0]), dz = Math.max(0, b.min[2] - q.z, q.z - b.max[2]); if (Math.hypot(dx, dz) < 1.2) return true; }
    return false;
  }
  // gros objet devant soi (pour l'appui long)
  pickBig(h) {
    const t = h.parts.trunk.rb.translation(), fw = { x: Math.sin(h.heading), z: Math.cos(h.heading) };
    let best = null, bs = 1e9;
    for (const o of this.props) {
      if (o.broken || o.heldBy || o.noGrab || o.mass < 2 || (o.mass > CFG.grabMaxMass && !o.drag)) continue;
      if (this.grabFilter && !this.grabFilter(h, o)) continue;
      const p = o.rb.translation(), dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz), front = (dx * fw.x + dz * fw.z) / (d || 1);
      const b = this.bbox(o), r = Math.max(b.max[0], -b.min[0], b.max[2], -b.min[2]), de = Math.max(0, d - r);
      if (de > CFG.grabReachBig * (h.reachK || 1) - 0.1 || front < -0.15) continue;
      const sc = de - 0.2 * front - (o.drag ? CFG.dragPrefer : 0); if (sc < bs) { bs = sc; best = o; }
    }
    return best;
  }
  // pour l'affichage de l'objet visé
  nearestGrabbable(h) { const o = this.pickObject(h); return o ? { o } : null; }
  grab(h, o) {
    const R = this.R;
    for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff & ~h.bit));   // l'objet ne cogne pas son porteur
    o.rb.wakeUp(); o.heldBy = h; o.thrown = null; o.restoreT = 0; o.grabT = this.time; if (o.bk) o.bk.acc = 0;
    if (o.drag && o.mass > CFG.carryMaxMass) {
      // Objet trop lourd pour être porté (table, piano, tonneau...) : on l'agrippe et on le traîne.
      // Liaison rotule entre le buste et le bord de l'objet : il glisse, bascule ou roule selon la physique.
      const ch = h.parts.chest.rb, qC = ch.rotation(), cp = ch.translation();
      const want = M.vadd(cp, M.qrot(qC, { x: 0, y: -0.3, z: 0.5 }));
      const b = this.bbox(o), lw = this.localOf(o, want);
      const gL = { x: M.clamp(lw.x, b.min[0], b.max[0]), y: M.clamp(lw.y, b.min[1], b.max[1]), z: M.clamp(lw.z, b.min[2], b.max[2]) };
      const gW = M.vadd(o.rb.translation(), M.qrot(o.rb.rotation(), gL));
      const a1 = M.qrot(M.qconj(qC), M.vsub(gW, cp));
      const j = this.world.createImpulseJoint(R.JointData.spherical(a1, gL), ch, o.rb, true);
      j.setContactsEnabled(false);
      h.drag = { obj: o, joint: j, anchor: a1, gL, t: 0 };
    } else if (o.mass < 2) {
      // petit objet : il vient dans la main libre la plus proche (on ne cherche pas à viser sa main)
      const free = h.arms.filter((a) => !a.hold); if (!free.length) { o.heldBy = null; return; }
      const op = o.rb.translation();
      const arm = free.reduce((a, b) => (M.vlen(M.vsub(this.handPos(a), op)) < M.vlen(M.vsub(this.handPos(b), op)) ? a : b));
      const hp = this.handPos(arm), b = this.bbox(o), grip = { x: 0, y: (b.min[1] + b.max[1]) * 0.5 + 0.02, z: 0 };
      const q = o.homeQ || { x: 0, y: 0, z: 0, w: 1 };
      o.rb.setRotation(q, true); o.rb.setTranslation(M.vsub(hp, M.qrot(q, grip)), true);
      o.rb.setLinvel(arm.hand.rb.linvel(), true); o.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const a1 = this.localOf({ rb: arm.hand.rb }, hp);
      const j = this.world.createImpulseJoint(R.JointData.spherical(a1, grip), arm.hand.rb, o.rb, true);
      j.setContactsEnabled(false);
      arm.hold = { obj: o, joint: j };
    } else {
      // objet lourd : tenu à deux mains, fixé devant la poitrine
      // objet tenu à deux mains (chaise, table, banc, tonneau...) : on le soulève d'abord (mouvement guidé, 0,2 à 0,4 s,
      // qui ne tire pas sur le corps et ne passe pas par un mur), puis il est fixé devant la poitrine
      const b = this.bbox(o), ctr = { x: (b.min[0] + b.max[0]) / 2, y: (b.min[1] + b.max[1]) / 2, z: (b.min[2] + b.max[2]) / 2 };
      const heavy = o.mass > CFG.grabMaxMass, hold0 = heavy ? { x: 0, y: -0.26, z: 0.48 } : { x: 0, y: -0.24, z: 0.5 };
      // un objet long se porte en travers (sa grande longueur de gauche à droite)
      const rot90 = (b.max[2] - b.min[2]) > (b.max[0] - b.min[0]) * 1.15;
      const half = rot90 ? Math.max(b.max[2], -b.min[2]) : Math.max(b.max[0], -b.min[0]);
      // porté, un gros meuble ne pèse pas de tout son poids sur le corps (sinon il cloue le porteur sur place) ;
      // sa vraie masse revient dès qu'on le lâche ou qu'on le lance (dégâts et chocs selon son vrai poids)
      const feel = Math.min(o.mass, CFG.carryFeelMass) / o.mass;
      if (feel < 1) for (const c of o.colliders) { c._m0 = c.mass(); c.setMass(c._m0 * feel); }
      o.rb.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
      h.carry = { obj: o, joint: null, anchor: { ...hold0 }, hold0, phase: 'lift', t: 0, c: 0, ctr, rot90, lat: rot90 ? 'z' : 'x', gx: Math.min(half * 0.95, 0.32), gy: ctr.y + 0.05, heavy, sgn: 1,
        lift: { p0: { ...o.rb.translation() }, q0: { ...o.rb.rotation() }, dur: heavy ? 0.4 : 0.22 } };
    }
    this.events.push({ type: 'grab', who: h.index, kind: o.kind, t: this.time });
  }
  release(h, arm, vel) {
    const o = arm.hold.obj;
    this.world.removeImpulseJoint(arm.hold.joint, true);
    arm.hold = null; this.freeObj(h, o, vel);
  }
  releaseDrag(h) {
    const D = h.drag; if (!D) return;
    this.world.removeImpulseJoint(D.joint, true);
    h.drag = null; for (const a of h.arms) { a.phase = 'idle'; a.t = 0; }
    this.freeObj(h, D.obj, null);
  }
  // Poussée violente de l'objet traîné : direction et force données par le geste de souris
  shoveDrag(h, g) {
    const D = h.drag; if (!D) return;
    const o = D.obj, gp = M.vadd(o.rb.translation(), M.qrot(o.rb.rotation(), D.gL));
    const n = Math.hypot(g.x, g.z) || 1, dir = { x: g.x / n, z: g.z / n };
    const v = CFG.shoveVmax * Math.sqrt(Math.max(0, g.amp)) * Math.max(0, g.speed);
    const J = Math.min(CFG.shoveJmax * (0.4 + 0.6 * Math.min(1, h.energy / 40)) * h.drunkPower(), o.mass * v);
    this.releaseDrag(h);
    o.rb.applyImpulseAtPoint({ x: dir.x * J, y: J * 0.08, z: dir.z * J }, gp, true);
    o.thrown = { by: h, t: this.time }; o.owner = h;
    // on encaisse la réaction (on pousse contre un objet lourd)
    h.parts.trunk.rb.applyImpulse({ x: -dir.x * J * CFG.shoveRecoil, y: 0, z: -dir.z * J * CFG.shoveRecoil }, true);
    h.energy = Math.max(0, h.energy - J * CFG.shoveCost);
    this.events.push({ type: 'shoveObj', who: h.index, kind: o.kind, J, t: this.time, pos: { ...gp } });
  }
  releaseCarry(h, vel) {
    const C = h.carry; if (!C) return;
    if (C.joint) this.world.removeImpulseJoint(C.joint, true);
    else C.obj.rb.setBodyType(this.R.RigidBodyType.Dynamic, true);
    for (const c of C.obj.colliders) { if (c._m0) { c.setMass(c._m0); c._m0 = 0; } if (c._f0 !== undefined) { c.setFriction(c._f0); c._f0 = undefined; } }   // le meuble retrouve son vrai poids
    h.carry = null; for (const a of h.arms) { a.phase = 'idle'; a.t = 0; }
    this.freeObj(h, C.obj, vel);
  }
  freeObj(h, o, vel) {
    o.heldBy = null; o.restoreT = 1.5; o.owner = h;
    if (vel) { o.rb.setLinvel(vel, true); o.rb.setAngvel({ x: (Math.random() - 0.5) * 4, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 4 }, true); o.thrown = { by: h, t: this.time }; }
  }
  // levée d'un objet porté : il monte des mains de son point de départ jusque devant la poitrine, puis on l'y fixe
  stepLift(h) {
    const C = h.carry, o = C.obj, L = C.lift, R = this.R; C.t += 1 / 60;
    const ch = h.parts.chest.rb, qT = ch.rotation(), tp = ch.translation();
    const qO = C.rot90 ? M.qmul(M.qaxis(0, 1, 0, h.heading), M.qaxis(0, 1, 0, Math.PI / 2)) : M.qaxis(0, 1, 0, h.heading);
    const target = M.vsub(M.vadd(tp, M.qrot(qT, C.hold0)), M.qrot(qO, C.ctr));
    const u = Math.min(1, C.t / L.dur), k = u * u * (3 - 2 * u);
    o.rb.setNextKinematicTranslation(M.vadd(L.p0, M.vscale(M.vsub(target, L.p0), k)));
    o.rb.setNextKinematicRotation(M.qslerp(L.q0, qO, k));
    if (u >= 1) {
      o.rb.setBodyType(R.RigidBodyType.Dynamic, true);
      o.rb.setTranslation(target, true); o.rb.setRotation(qO, true);
      o.rb.setLinvel(ch.linvel(), true); o.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
      const j = this.world.createImpulseJoint(R.JointData.fixed(C.hold0, M.qmul(M.qconj(qT), qO), C.ctr, { x: 0, y: 0, z: 0, w: 1 }), ch, o.rb, true);
      j.setContactsEnabled(false);
      C.joint = j; C.anchor = { ...C.hold0 }; C.phase = 'hold'; C.t = 0;
    }
  }
  handleObjects(h) {
    const inp = h.input;
    if (h.hang) return;   // (suspendu : la main tient le support)
    if (h.carry?.phase === 'lift') this.stepLift(h);
    // E : lâcher ce qu'on tient (l'objet lourd d'abord), sinon attraper
    // Appui court : on prend le petit objet visé (verre, bouteille...) ou on lâche ce qu'on tient.
    // Appui long (0,3 s) : on agrippe le gros objet devant soi (table, piano...) même s'il y a des verres dessus.
    const holding = h.arms.filter((a) => a.hold);
    const canGrab = h.state === 'debout' || h.state === "en l'air";
    if (inp.grab && !h._grabPrev) {
      h._grabT = 0; h._grabDone = false;
      if (h.carry) { this.releaseCarry(h); h._grabDone = true; }
      else if (h.drag) { this.releaseDrag(h); h._grabDone = true; }
      else if (holding.length && !inp.grabTarget && !this.pickBig(h)) { this.release(h, holding[holding.length - 1]); h._grabDone = true; }
      else if (canGrab) {
        const o = this.pickObject(h, inp.grabTarget || null);
        // pas de petit objet en vue (ou bot qui vise un objet précis) : on prend tout de suite
        if (o && (inp.grabTarget || o.mass >= 2) && (o.mass < 2 ? holding.length < 2 : !holding.length)) { this.grab(h, o); h._grabDone = true; }
      }
    }
    if (inp.grab && !h._grabDone) {
      h._grabT += 1 / 60;
      if (h._grabT >= CFG.grabLongPress && canGrab) { const big = this.pickBig(h); if (big && !holding.length) this.grab(h, big); h._grabDone = true; }
    }
    if (!inp.grab && h._grabPrev && !h._grabDone && canGrab) {
      // relâché vite : petit objet (ou on lâche ce qu'on tient)
      if (holding.length) this.release(h, holding[holding.length - 1]);
      else { const o = this.pickObject(h); if (o && (o.mass < 2 ? holding.length < 2 : !holding.length)) this.grab(h, o); }
    }
    h._grabPrev = inp.grab;
    // au sol : on lâche tout
    if (h.state === 'au sol') { for (const a of h.arms) if (a.hold) this.release(h, a); if (h.carry) this.releaseCarry(h); if (h.drag) this.releaseDrag(h); }
    if (h.drag && inp.shove) { this.shoveDrag(h, inp.shove); }
    inp.shove = null;
    // trop loin de l'objet (il est parti, ou on a été bousculé) : on le lâche
    if (h.drag) { const D = h.drag, gp = M.vadd(D.obj.rb.translation(), M.qrot(D.obj.rb.rotation(), D.gL)), c = h.parts.chest.rb.translation(); if (M.vlen(M.vsub(gp, c)) > 1.5) this.releaseDrag(h); }
    // lancer demandé par le perso
    if (h.releaseReq) {
      const { arm, vel, c, carry } = h.releaseReq; h.releaseReq = null;
      if (carry && h.carry) {
        const o = h.carry.obj; this.releaseCarry(h, vel); this.onCarryThrow?.(h, o, vel, c);
        // recul : on est poussé dans l'autre sens (léger, on a les deux pieds au sol)
        h.parts.trunk.rb.applyImpulse({ x: -vel.x * Math.min(o.mass, 12) * 0.25, y: 0, z: -vel.z * Math.min(o.mass, 12) * 0.25 }, true);
        this.events.push({ type: 'throw', who: h.index, kind: o.kind, power: c, t: this.time });
      } else if (arm && arm.hold) {
        const o = arm.hold.obj;
        this.release(h, arm, vel);
        this.events.push({ type: 'throw', who: h.index, kind: o.kind, power: c, t: this.time });
      }
    }
    // boire terminé
    if (h.drinkDone) {
      const arm = h.drinkDone; h.drinkDone = null;
      if (arm.hold && arm.hold.obj.full) {
        arm.hold.obj.full = false;
        h.energy = Math.min(CFG.energyMax, h.energy + CFG.drinkEnergy);
        h.hp = Math.min(CFG.hpMax, h.hp + CFG.drinkHeal);
        // un verre isolé fait de l'effet ; plusieurs à la suite s'additionnent de plus en plus fort
        h.drinkLog = (h.drinkLog || []).filter((tt) => this.time - tt < CFG.bingeWindow);
        const binge = 1 + CFG.bingeK * h.drinkLog.length, dose = CFG.drinkDrunk * (arm.hold.obj.kind === 'bouteille' ? CFG.drinkBottleK : 1) * binge;
        const before = h.dk(); h.drunkExtra = (h.drunkExtra || 0) + dose; h.drinkLog.push(this.time);
        if (before < CFG.vomitAt && h.dk() >= CFG.vomitAt && !(h.vomitT > 0)) h.vomitPending = 1 + Math.random() * 1.5;   // le verre de trop
        h.dizzyAmt = Math.min(1.2, (h.dizzyT > 0 ? h.dizzyAmt * (h.dizzyT / CFG.dizzyTime) : 0) + CFG.drinkDizzy * binge); h.dizzyT = CFG.dizzyTime;
        h.drinks = (h.drinks || 0) + 1;
        this.events.push({ type: 'drink', who: h.index, pos: h.parts.head.rb.translation(), t: this.time, dose, binge });
      }
    }
  }
  // objets portés : restent à peu près droits ; collisions rétablies après un lâcher
  holdObjects(dt) {
    for (const o of this.props) {
      if (o.broken) continue;
      if (o.restoreT > 0) {
        o.restoreT -= dt;
        // on rétablit les collisions avec l'ancien porteur dès que l'objet s'est éloigné de lui (il ne le cogne pas en partant)
        let far = true; if (o.owner) { const t = o.owner.parts.trunk.rb.translation(), p = o.rb.translation(); far = Math.hypot(p.x - t.x, p.y - t.y, p.z - t.z) > 1.1; }
        if (o.restoreT <= 0 || (far && o.restoreT < 1.3)) { o.restoreT = 0; for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff)); }
      }
      if (!o.heldBy || o.heldBy.carry?.obj === o || o.heldBy.drag?.obj === o) continue;
      const q = o.rb.rotation(), w = o.rb.angvel();
      const up = { x: 2 * (q.x * q.y - q.w * q.z), y: 1 - 2 * (q.x * q.x + q.z * q.z), z: 2 * (q.y * q.z + q.w * q.x) };
      const drinking = o.heldBy.arms.some((a) => a.phase === 'drink' && a.hold?.obj === o);
      const k = CFG.holdUpright * o.mass * (drinking ? 0.1 : 1);
      // axe = up x Y
      o.rb.applyTorqueImpulse({ x: (up.z * k - w.x * k * 0.15) * dt, y: -w.y * k * 0.1 * dt, z: (-up.x * k - w.z * k * 0.15) * dt }, true);
    }
  }
  // projectiles : blessent qui ils touchent, les bouteilles se cassent
  checkProjectiles(dt) {
    // un objet lancé qui frappe un lustre assez fort casse sa corde : le lustre tombe (et blesse qui est dessous, au crédit du lanceur)
    for (const R0 of this.ropes || []) { if (R0.cut || R0.obj.removed) continue; const c = R0.obj.rb.translation(), vc = R0.obj.rb.linvel();
      for (const o of this.props) { if (!o.thrown || o.broken || o === R0.obj || (o.mass ?? 0) < 0.8) continue; const p = o.rb.translation(), dx = p.x - c.x, dy = p.y - c.y, dz = p.z - c.z;
        if (Math.abs(dy) > 0.45 || Math.hypot(dx, dz) > 0.8) continue; const v = o.rb.linvel(), rel = Math.hypot(v.x - vc.x, v.y - vc.y, v.z - vc.z);
        if (rel * (o.mass ?? 1) < 9) continue;
        this.world.removeImpulseJoint(R0.joint, true); R0.cut = true; R0.obj.lamp = true; R0.obj.rb.applyImpulse({ x: v.x * (o.mass ?? 1) * 0.3, y: 0, z: v.z * (o.mass ?? 1) * 0.3 }, true);
        R0.obj.thrown = { by: o.thrown.by, t: this.time }; R0.obj.longThrow = 2.5;
        this.events.push({ type: 'chandelierFall', pos: { x: c.x, y: c.y, z: c.z }, by: o.thrown.by?.index ?? null, t: this.time }); break; } }
    for (const o of this.props) {
      if (!o.thrown || o.broken) continue;
      const v = o.rb.linvel(), sp = Math.hypot(v.x, v.y, v.z);
      const age = this.time - o.thrown.t;
      if (age > (o.longThrow || 3) || (sp < 0.5 && age > 0.3)) { o.thrown = null; continue; }
      const prev = o._psp ?? sp; o._psp = sp;
      for (const hum of this.humans) {
        if (hum === o.thrown.by) continue;
        let hitPart = null;
        for (const part of hum.list) { for (const hc of part.colliders) for (const oc of o.colliders) this.world.contactPair(oc, hc, (m) => { if (m.numContacts() > 0) hitPart = part; }); if (hitPart) break; }
        if (hitPart && prev > 2.5) {
          const mom = o.mass * prev, head = hitPart.name === 'head';
          // dégâts selon la masse, la vitesse (au-delà du linéaire : un lancer appuyé fait bien plus mal) et la matière
          const matK = { metal: 1.3, glass: 1.1, ceramic: 1.1, wood: 1.0 }[o.mat] ?? 0.7;
          const raw = CFG.throwDmgK * Math.pow(o.mass, 0.7) * Math.pow(prev, 1.3) * matK * (head ? 1.5 : 1);
          const dmg = Math.round(Math.min(o.mass >= 2 ? CFG.throwDmgCapL : CFG.throwDmgCapS, raw) * (this.projDamageK || 1));
          const J = mom * CFG.throwPush * (o.mass >= 2 ? CFG.throwHeavyPush : 1) * (this.projPushK ?? 1), n = prev || 1;
          const p = o.rb.translation();
          hum.receiveHit(hitPart.name, { x: v.x / n * J, y: 0.1 * J, z: v.z / n * J }, p, dmg, Math.min(1, mom / 14)); hum.lastHitBy = o.thrown.by; hum.lastHitT = this.time;
          this.events.push({ type: 'slap', J, score: Math.round(Math.min(o.mass >= 2 ? CFG.throwDmgCapL : CFG.throwDmgCapS, raw) * (this.projDamageK || 1) * CFG.scorePerDamage), pos: { x: p.x, y: p.y, z: p.z }, power: Math.min(1, mom / 14), dmg, head, from: o.thrown.by.index, to: hum.index, t: this.time, projectile: o.kind, dir: { x: v.x / n, y: v.y / n, z: v.z / n }, ko: hum.ko,
            diag: { coup: 'objet lancé : ' + o.kind, masse: o.mass, vitesse: prev, 'quantité de mouvement': mom, multiplicateur: CFG.throwPush * (o.mass >= 2 ? CFG.throwHeavyPush : 1) } });
          o.thrown = null; if ((o.mat === 'glass' || o.mat === 'ceramic') && prev > CFG.breakSpeed * 0.7) this.breakObj(o);
          break;
        }
      }
      // choc contre le décor : la vitesse chute brutalement
      if (o.thrown && (o.mat === 'glass' || o.mat === 'ceramic') && prev > CFG.breakSpeed && sp < prev * 0.5) this.breakObj(o);
    }
  }
  // Chocs des objets : la vitesse chute d'un coup -> un son selon la matière ; verre et céramique éclatent au-delà d'une vitesse
  propImpacts(dt) {
    for (const o of this.props) {
      if (o.broken || o.removed || o.fixedBreak || o.heldBy || o.isRail) continue;
      const v = o.rb.linvel(), sp = Math.hypot(v.x, v.y, v.z), prev = o._isp ?? sp; o._isp = sp;
      const drop = prev - sp; if (drop < CFG.impactDrop || this.time - (o._impT || -9) < 0.12) continue;
      o._impT = this.time; const p = o.rb.translation();
      if ((o.mat === 'glass' || o.mat === 'ceramic') && prev > CFG.shatterSpeed && o.mass < 3) { this.breakObj(o); continue; }
      this.events.push({ type: 'impact', pos: { x: p.x, y: p.y, z: p.z }, mat: o.mat, kind: o.kind, v: drop, mass: o.mass, t: this.time });
    }
  }
  breakObj(o) {
    if (o.broken) return;
    o.broken = true; o.thrown = null;
    const p = o.rb.translation();
    this.events.push({ type: 'break', pos: { x: p.x, y: p.y, z: p.z }, color: o.cols[0].color, mat: o.mat, kind: o.kind, t: this.time });
    o.rb.setEnabled(false); o.brokenT = 0;
  }
  // l'adversaire le plus proche devant soi (sert à la visée auto et à la hauteur des baffes)
  updateFoes() {
    for (const h of this.humans) {
      const me = h.parts.trunk.rb.translation(); let best = null, bs = 1e9;
      for (const o of this.humans) {
        if (o === h || o.state === 'au sol' || o.ko) continue;
        const t = o.parts.trunk.rb.translation(), dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz);
        let a = Math.atan2(dx, dz) - h.heading; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
        const sc = d * (1 + 1.5 * a);   // on préfère ce qui est devant
        if (sc < bs) { bs = sc; best = { h: o, dist: d, head: o.parts.head.rb.translation(), chest: o.parts.chest.rb.translation(), vel: o.parts.trunk.rb.linvel() }; }
      }
      h.foe = best;
    }
  }
  // ---------- Service au comptoir ----------
  slotNeeds(sl) {
    if (this.counterSegs?.[sl.seg]?.removed) return false;          // comptoir cassé à cet endroit
    const g = sl.glass; if (!g || g.removed || g.broken || g.heldBy || !g.full) return true;
    const t = g.rb.translation(); return Math.hypot(t.x - sl.x, t.y - sl.y, t.z - sl.z) > 0.35;
  }
  serveSlot(sl) {
    if (!this.slotNeeds(sl)) return false;
    let g = sl.glass;
    if (g && (g.heldBy || g.removed)) { g.slot = null; g.home = null; g = null; }      // quelqu'un l'a emporté : on en sert un autre
    if (!g) {
      g = this.addBody({ kind: 'verre', pos: { x: sl.x, y: sl.y, z: sl.z }, mass: 0.25, restitution: 0.15, cols: [{ shape: 'cyl', size: [0.06, 0.04], off: [0, 0.06, 0], color: 0xc8e0e8 }] });
      this.updateLight(g); this.events.push({ type: 'propAdd', t: this.time });
      // trop de verres qui traînent : on retire les vides et les cassés
      const loose = this.props.filter((o) => o.kind === 'verre' && !o.slot && !o.heldBy && (o.broken || !o.full));
      const total = this.props.filter((o) => o.kind === 'verre').length;
      for (let k = 0; k < Math.min(loose.length, total - CFG.maxGlasses); k++) this.removeProp(loose[k]);
    }
    if (g.broken) { g.broken = false; g.rb.setEnabled(true); }
    g.slot = sl; sl.glass = g; g.home = { x: sl.x, y: sl.y, z: sl.z }; g.full = true; g.emptyT = 0; g.owner = null; g.reservedBy = null;
    g.rb.setTranslation(g.home, true); g.rb.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); g.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); g.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.events.push({ type: 'serve', pos: { ...g.home }, t: this.time });
    return true;
  }
  barmanActive() { return this.humans.some((h) => h.role === 'barman' && !h.ko && h.state !== 'au sol'); }
  // verres vides ou cassés : reviennent pleins à leur place au bout d'un moment
  refill(dt) {
    const served = this.barmanActive();
    for (const o of this.props) {
      if (o.kind !== 'verre' && o.kind !== 'bouteille') continue;
      if (o.slot && served) continue;                 // les verres du comptoir : c'est le barman qui sert
      if (!o.home) { if (o.broken && !o.removed) (this._rm ||= []).push(o); continue; }   // verre emporté puis cassé : il disparaît
      if (o.heldBy || o.thrown) { o.emptyT = 0; continue; }
      if (!o.broken && o.full) { o.emptyT = 0; continue; }
      o.emptyT = (o.emptyT || 0) + dt;
      if (o.emptyT < CFG.refillTime) continue;
      // place libre ?
      let busy = false; for (const h of this.humans) { const t = h.parts.trunk.rb.translation(); if (Math.hypot(t.x - o.home.x, t.z - o.home.z) < 0.6) busy = true; }
      if (busy) continue;
      if (o.broken) { o.broken = false; o.rb.setEnabled(true); this.events.push({ type: 'refill', t: this.time }); }
      o.full = true; o.emptyT = 0; o.owner = null;
      o.rb.setTranslation(o.home, true); o.rb.setRotation(o.homeQ || { x: 0, y: 0, z: 0, w: 1 }, true); o.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); o.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    if (this._rm) { for (const o of this._rm) this.removeProp(o); this._rm = null; }
  }

  // Poussée à deux mains : on envoie l'autre valser dans la direction où l'on pousse
  checkPushes() {
    for (const h of this.humans) {
      const P = h.shove; if (!P || P.phase !== 'strike' || P.hit || P.t < 0.03) continue;
      for (const o of this.humans) {
        if (o === h || P.hit) continue;
        let touch = null;
        for (const arm of h.arms) for (const hc of arm.hand.colliders) for (const part of o.list) for (const oc of part.colliders) {
          if (touch) break; this.world.contactPair(hc, oc, (m) => { if (m.numContacts() > 0) touch = { part, p: hc.translation() }; });
        }
        if (!touch) continue;
        const fw = { x: Math.sin(h.heading), z: Math.cos(h.heading) };
        const v = h.parts.trunk.rb.linvel(), ov = o.parts.trunk.rb.linvel();
        const closing = Math.max(0, (v.x - ov.x) * fw.x + (v.z - ov.z) * fw.z);
        // la charge, plus l'élan du pousseur (en sprint, c'est énorme)
        const J = (CFG.pushImpulse * (0.3 + 0.7 * P.c) + h.mass * closing * CFG.pushMomentum) * h.drunkPower();   // (l'alcool donne de la force)
        const power = Math.min(1, J / (CFG.pushImpulse * 1.3));
        const imp = { x: fw.x * J, y: J * 0.12, z: fw.z * J };
        // la poussée porte sur le buste (pas de coup localisé) ; même règle de seuil que les coups
        o.receiveHit('chest', imp, o.parts.chest.rb.translation(), Math.round(2 + 6 * power), power);
        if (o.state === 'au sol' && o.fallCause === 'impact') o.fallCause = 'poussé';
        // il lâche ce qu'il porte s'il est poussé fort
        if (power > 0.5) { if (o.carry) this.releaseCarry(o); }
        P.hit = true; o.lastHitBy = h; o.lastHitT = this.time;
        // on encaisse un peu le contrecoup
        h.parts.trunk.rb.applyImpulse({ x: -fw.x * J * 0.1, y: 0, z: -fw.z * J * 0.1 }, true);
        // on freine après l'impact (on a transmis son élan)
        h.vDes = { x: h.vDes.x * 0.3, z: h.vDes.z * 0.3 };
        this.events.push({ type: 'push', J, pos: { ...touch.p }, power, from: h.index, to: o.index, t: this.time, dir: { x: fw.x, y: 0.1, z: fw.z },
          diag: { coup: 'poussée', charge: P.c, 'part de la charge': CFG.pushImpulse * (0.3 + 0.7 * P.c), 'vitesse de rapprochement': closing, 'part de l’élan': h.mass * closing * CFG.pushMomentum, 'force (ivresse)': h.drunkPower() } });
      }
    }
  }

  // Baffes : la main (ou l'avant-bras) d'un bras en pleine frappe touche un autre personnage
  checkSlaps() {
    for (const h of this.humans) for (const arm of h.arms) {
      if (arm.phase !== 'strike' || arm.hit || arm.t < 0.02) continue;
      const hcols = arm.hand.colliders;
      for (const o of this.humans) {
        if (o === h || arm.hit) continue;
        for (const part of o.list) {
          if (arm.hit) break;
          for (const oc of part.colliders) {
            let touch = null;
            for (const hc of hcols) this.world.contactPair(hc, oc, (m) => { if (m.numContacts() > 0) touch = hc; });
            if (!touch) continue;
            const rb = arm.hand.rb, p = touch.translation(), c = rb.translation(), w = arm.wPre || rb.angvel(), v = arm.vPre || rb.linvel();
            const r = { x: p.x - c.x, y: p.y - c.y, z: p.z - c.z };
            const vh = { x: v.x + w.y * r.z - w.z * r.y, y: v.y + w.z * r.x - w.x * r.z, z: v.z + w.x * r.y - w.y * r.x };
            const ov = part.rb.linvel();
            const rel = { x: vh.x - ov.x, y: (vh.y - ov.y) * 0.3, z: vh.z - ov.z };
            const sp = Math.hypot(rel.x, rel.y, rel.z) || 1;
            // Puissance = chaîne cinétique : vitesse réelle de la main, x synchronisation du corps au moment de l'impact
            // (appuis au sol, bassin qui tourne dans le sens du coup, buste qui tourne), x préparation (charge)
            const dirS = -arm.s;
            const ground = Math.min(1, Math.max(0, (h.legs[0].loadS + h.legs[1].loadS) / (h.mass * CFG.gravity) - 0.15));
            const wHip = h.parts.trunk.rb.angvel().y * dirS, wChest = h.parts.chest.rb.angvel().y * dirS;
            const sync = Math.min(1, 0.3 * ground + 0.35 * Math.min(1, Math.max(0, wHip / 3)) + 0.35 * Math.min(1, Math.max(0, wChest / 6)));
            // puissance = vitesse réelle du poing x course d'accélération x coordination du corps (la charge seule ne suffit pas)
            const speedK = Math.pow(M.clamp((sp - CFG.punchSpeedMin) / (CFG.punchSpeedRef - CFG.punchSpeedMin), 0, 1.25), 1.2);
            const travelK = M.clamp((arm.travel || 0) / CFG.punchTravelRef, 0.2, 1);
            // bras encore plié au moment du choc (collé à l'adversaire) : le coup n'a pas pu se déployer
            const shp = h.jointWorld(arm.shoulder), hp2 = arm.hand.rb.translation(), ext = Math.hypot(hp2.x - shp.x, hp2.y - shp.y, hp2.z - shp.z);
            const extK = M.clamp((ext - 0.25) / 0.33, 0.3, 1);
            const power = Math.min(1, speedK * travelK * extK * (0.4 + 0.6 * sync) * (0.8 + 0.2 * arm.c));
            const chain = { ground, hip: Math.max(0, wHip), chest: Math.max(0, wChest), hand: sp, sync, travel: arm.travel || 0, ext };
            const dp = h.drunkPower(), J = (CFG.slapImpulse * Math.pow(power, CFG.slapCurve) + 12) * dp;   // (l'alcool donne de la force)   // courbe : petite baffe = petite poussée, pleine charge = on s'envole
            const imp = { x: rel.x / sp * J, y: rel.y / sp * J + J * 0.1, z: rel.z / sp * J };
            const head = part.name === 'head';
            const dmgRaw = (2 + CFG.slapDamage * power) * (head ? 1.6 : 1) * (0.5 + 0.5 * dp), dmg = Math.round(dmgRaw);
            // score affiché = dégâts du coup (x10) : un coup qui fait mal marque gros, un coup spectaculaire mais léger, non
            const score = Math.round(dmgRaw * CFG.scorePerDamage);
            o.receiveHit(part.name, imp, p, dmg, power);
            if (power > 0.6 && o.carry) this.releaseCarry(o);
            arm.hit = true;
            h.lastChain = chain; o.lastHitBy = h; o.lastHitT = this.time;
            this.events.push({ type: 'slap', J, score, pos: { x: p.x, y: p.y, z: p.z }, power, dmg, head, from: h.index, to: o.index, t: this.time, chain, dir: { x: imp.x / J, y: imp.y / J, z: imp.z / J }, ko: o.ko,
              diag: { coup: 'poing', 'vitesse du poing': sp, 'facteur vitesse': speedK, 'course du bras': travelK, 'bras tendu': extK, 'appuis au sol': ground, bassin: Math.max(0, wHip), buste: Math.max(0, wChest), synchronisation: sync, charge: arm.c, puissance: power, base: CFG.slapImpulse * Math.pow(power, CFG.slapCurve) + 12, 'force (ivresse)': dp } });
            break;
          }
        }
      }
    }
  }

  // Coups de pied (pied + tibia) et coups de genou (cuisse + tibia) : puissance = vitesse de la jambe au contact
  checkKicks() {
    for (const h of this.humans) {
      // (coup de pied : la jambe qui se détend en fin d'armé compte déjà - de près, le pied rencontre l'adversaire avant la pleine détente)
      const K = h.kick; if (!K || K.hit || !(K.phase === 'strike' || (K.type === 'kick' && K.phase === 'chamber' && K.u > 0.6))) continue;
      const Ku = K.phase === 'strike' ? K.u : 0.3;
      const parts = K.type === 'kick' ? [K.leg.foot, K.leg.shin] : [K.leg.thigh, K.leg.shin];
      for (const o of this.humans) {
        if (o === h || K.hit) continue;
        for (const part of o.list) {
          if (K.hit) break;
          for (const oc of part.colliders) {
            let touch = null, src = null;
            for (const lp of parts) for (const hc of lp.colliders) this.world.contactPair(hc, oc, (m) => { if (m.numContacts() > 0) { touch = hc; src = lp; } });
            // (tolérance : un pied qui frôle le tronc ou le buste en pleine détente compte comme touché)
            if (!touch && Ku > 0.35 && (part.name === 'trunk' || part.name === 'chest')) { const pp = part.rb.translation();
              for (const lp of parts) { const lt = lp.rb.translation(); if (Math.hypot(lt.x - pp.x, lt.y - pp.y, lt.z - pp.z) < CFG.kickReachTol) { touch = lp.colliders[0]; src = lp; break; } } }
            if (!touch) continue;
            const v = src.rb.linvel(), ov = part.rb.linvel(), rel = { x: v.x - ov.x, y: v.y - ov.y, z: v.z - ov.z };
            const sp = Math.hypot(rel.x, rel.y, rel.z);
            const ref = K.type === 'kick' ? CFG.kickSpeedRef : CFG.kneeSpeedRef;
            // (coup de pied de face bloqué contre le corps : c'est la détente de la jambe qui pousse ; on attend qu'elle se déploie)
            const speedP = M.clamp((sp - CFG.kickSpeedMin) / (ref - CFG.kickSpeedMin), 0.15, 1.2), pushP = K.type === 'kick' ? 0.9 * M.smooth(Ku) : 0.6 * M.smooth(Ku);
            if (speedP < 0.45 && Ku < 0.55) continue;
            const power = Math.max(speedP, pushP);
            const dp = h.drunkPower();
            const J = ((K.type === 'kick' ? CFG.kickImpulse : CFG.kneeImpulse) * power + 15) * dp;
            // le coup repousse dans l'axe du coup (pied : vers l'arrière de l'adversaire ; genou : vers le haut et l'arrière)
            const a = h.parts.trunk.rb.translation(), b = o.parts.trunk.rb.translation(), dx = b.x - a.x, dz = b.z - a.z, dl = Math.hypot(dx, dz) || 1;
            const ux = (dx / dl) * 0.6 + K.fwd.x * 0.4, uz = (dz / dl) * 0.6 + K.fwd.z * 0.4, ul = Math.hypot(ux, uz) || 1;
            const up = K.type === 'kick' ? 0.12 : 0.4;
            const imp = { x: ux / ul * J, y: up * J, z: uz / ul * J };
            const p = touch.translation(), head = part.name === 'head';
            const dmgRaw = ((K.type === 'kick' ? CFG.kickDamage : CFG.kneeDamage) * power + 2) * (head ? 1.5 : 1) * (0.5 + 0.5 * dp), dmg = Math.round(dmgRaw), score = Math.round(dmgRaw * CFG.scorePerDamage);
            o.receiveHit(part.name, imp, p, dmg, Math.min(1, power));
            if (K.type === 'knee') o.ctrlLoss = Math.max(o.ctrlLoss || 0, 0.5 * power);   // (plié en deux)
            else { // coup de pied de face : le bassin part en arrière, il recule en titubant (les pieds suivent)
              o.parts.trunk.rb.applyImpulse({ x: imp.x * CFG.kickPelvis, y: 0, z: imp.z * CFG.kickPelvis }, true);
              o.ctrlLoss = Math.min(o.ctrlLoss || 0, CFG.stuckFeet * 0.6); o.pushedBack = { t: o.t, p: Math.min(1, power), dir: { x: ux / ul, z: uz / ul } }; }
            if (power > 0.5 && o.carry) this.releaseCarry(o);
            // Deux corps collés : le genou / le pied crée de l'espace. Tout le corps de la cible est chassé en arrière
            // (pas seulement la partie touchée), et celui qui frappe recule aussi -> on se retrouve à distance de frappe.
            if (dl < CFG.kickSepDist) {
              const close = M.clamp(1 - (dl - 0.55) / (CFG.kickSepDist - 0.55), 0.45, 1), nx = dx / dl, nz = dz / dl;
              const sv = (K.type === 'kick' ? CFG.kickSepV : CFG.kneeSepV) * close * Math.max(0.6, Math.min(1, power)) * Math.min(1.3, 0.6 + 0.4 * dp);
              for (const q of o.list) q.rb.applyImpulse({ x: nx * sv * q.mass, y: 0.12 * sv * q.mass, z: nz * sv * q.mass }, true);
              for (const q of h.list) q.rb.applyImpulse({ x: -nx * sv * CFG.kickSepSelf * q.mass, y: 0, z: -nz * sv * CFG.kickSepSelf * q.mass }, true);
              o.pushedBack = { t: o.t, p: Math.min(1, Math.max(power, 0.7)), dir: { x: nx, z: nz } };
              h.pushedBack = { t: h.t, p: 0.5, dir: { x: -nx, z: -nz } };
            }
            // réaction : celui qui frappe recule aussi (le coup de pied écarte les deux)
            h.parts.trunk.rb.applyImpulse({ x: -ux / ul * J * CFG.kickRecoil, y: 0, z: -uz / ul * J * CFG.kickRecoil }, true);
            K.hit = true; o.lastHitBy = h; o.lastHitT = this.time;
            this.events.push({ type: 'slap', kick: K.type, J, score, pos: { x: p.x, y: p.y, z: p.z }, power: Math.min(1, power), dmg, head, from: h.index, to: o.index, t: this.time, dir: { x: imp.x / J, y: imp.y / J, z: imp.z / J }, ko: o.ko,
              diag: { coup: K.type === 'kick' ? 'pied' : 'genou', 'vitesse du pied': sp, 'facteur vitesse': speedP, 'détente': pushP, puissance: power, base: (K.type === 'kick' ? CFG.kickImpulse : CFG.kneeImpulse) * power + 15, 'force (ivresse)': dp } });
            break;
          }
        }
      }
    }
  }

  resetProps() {
    for (const p of this.props) { if (p.broken) continue; p.rb.setTranslation(p.home, true); p.rb.setRotation(p.homeQ || { x: 0, y: 0, z: 0, w: 1 }, true); p.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); }
  }
}
