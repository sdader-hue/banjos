// Effets de combat burlesques : sang, têtes qui s'écrasent, onomatopées de bande dessinée.
import * as THREE from 'three';
import { starburst, rngOf } from './art.js';

// ---------- Vocabulaire ----------
const WORDS = {
  small: ['Pif !', 'Paf !', 'Bim !'],
  mid: ['Bam !', 'Vlan !', 'Paf !', 'Bim !'],
  big: ['Boum !', 'Bam !', 'Vlan !'],
  react: ['Ouf !', 'Dah !', 'Gloups !', 'Areuh !'],
  comic: ['Schling !', 'Stonks !'],
  combat: ['C\'est le crochet !', 'La châtaigne !', 'Le marron !', 'Le bourre-pif !', 'Coup de gnole !', 'C\'est la zipette !'],
};
const recent = [];
// tirage sans répéter les dernières expressions (un peu d'imprévu)
export function pickWord(list, rng = Math.random) {
  const pool = list.filter((w) => !recent.includes(w));
  const w = (pool.length ? pool : list)[Math.floor(rng() * (pool.length || list.length))];
  recent.push(w); if (recent.length > 5) recent.shift();
  return w;
}

export class Fx {
  constructor(scene, floorAt) {
    this.scene = scene; this.floorAt = floorAt;
    this.drops = []; this.decals = []; this.bubbles = []; this.pending = [];
    this.dropGeo = new THREE.OctahedronGeometry(1, 0);
    this.dropMat = [0x9a0808, 0xb01010, 0x7a0606].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, flatShading: true }));
    this.decalMat = [0x6a0505, 0x7e0808, 0x5a0404].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.splinterGeo = new THREE.BoxGeometry(1, 1, 1);
    this.rng = rngOf(12345);
    this.comic = false;          // (onomatopées BD désactivées)
    this.emitters = [];
    this.H = 7.5;                // demi-largeur de la salle (murs)
    this.vomitMat = [0xb8a858, 0x9a9a3a, 0xc8b070].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, flatShading: true }));
    this.vomitDecal = [0x8a8a32, 0xa09048].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.stainMat = [0x7a0606, 0x5a0404, 0x900a0a].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide }));
  }
  // un jet (sang d'une plaie, vomi) : des gouttes émises pendant un moment depuis un point qui bouge
  stream(getPos, getDir, dur, rate, power, kind = 'blood') { this.emitters.push({ getPos, getDir, t: 0, dur, rate, power, kind, acc: 0 }); }
  drop(pos, v, s, kind = 'blood') {
    if (this.drops.length > 420) return;
    const m = new THREE.Mesh(this.dropGeo, kind === 'vomit' ? this.vomitMat[Math.floor(this.rng() * 3)] : this.dropMat[Math.floor(this.rng() * 3)]); m.scale.setScalar(s); m.position.copy(pos);
    this.scene.add(m); this.drops.push({ m, v, s, t: 0, kind });
  }
  // tache de sang collée sur un perso (repère local de la partie du corps : elle suit les mouvements)
  stain(group, localP, localN, size) {
    if (!group) return;
    const list = (group.userData.stains ||= []);
    const k = 5 + Math.floor(this.rng() * 3), shape = new THREE.Shape();
    for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2, r = size * (0.5 + this.rng() * 0.8); i ? shape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), this.stainMat[Math.floor(this.rng() * 3)]);
    const n = localN.clone().normalize(); m.position.copy(localP).addScaledVector(n, 0.012);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); m.rotateZ(this.rng() * 6);
    m.renderOrder = 2; group.add(m); list.push(m);
    if (list.length > 14) { const o = list.shift(); group.remove(o); o.geometry.dispose(); }
  }
  // ---------- Sang : la quantité et la vitesse suivent la puissance du coup ----------
  blood(pos, dir, power, head = false) {
    const n = Math.round((8 + 60 * power * power) * (head ? 1.5 : 0.8));
    const d = dir.clone(); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); d.normalize();
    for (let i = 0; i < n; i++) {
      const s = 0.008 + this.rng() * 0.022 * (0.6 + power);
      // gerbe dans le sens du coup (rapide, serrée) + éclaboussures plus lentes
      const fast = this.rng() < 0.6, sp = fast ? 2.5 + this.rng() * (3 + 7 * power) : 0.8 + this.rng() * 2.5, spread = fast ? 0.7 : 1.6;
      const v = new THREE.Vector3(d.x + (this.rng() - 0.5) * spread, d.y + 0.3 + this.rng() * 0.8, d.z + (this.rng() - 0.5) * spread).normalize().multiplyScalar(sp);
      this.drop(pos, v, s);
    }
  }
  splat(p, s, kind = 'blood', normal = null) {
    const k = 5 + Math.floor(this.rng() * 4), shape = new THREE.Shape();
    for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2, r = s * (0.6 + this.rng() * 0.8); i ? shape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), kind === 'vomit' ? this.vomitDecal[Math.floor(this.rng() * 2)] : this.decalMat[Math.floor(this.rng() * 3)]);
    if (normal) { m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal); m.rotateZ(this.rng() * 6); m.position.set(p.x + normal.x * 0.01, p.y, p.z + normal.z * 0.01); m.scale.set(1, 1.6, 1); }   // sur un mur : coulure allongée
    else { m.rotation.x = -Math.PI / 2; m.rotation.z = this.rng() * 6; m.position.set(p.x, p.y + 0.004 + this.decals.length * 0.00002, p.z); }
    m.renderOrder = 1;
    this.scene.add(m); this.decals.push(m);
    if (this.decals.length > 400) { const o = this.decals.shift(); this.scene.remove(o); o.geometry.dispose(); }
  }
  // échardes de bois (rambarde, chaise...)
  splinters(pos, color = 0x6b4226, n = 14) {
    const mat = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9 });
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.splinterGeo, mat); m.scale.set(0.02 + this.rng() * 0.03, 0.015, 0.08 + this.rng() * 0.15); m.position.copy(pos);
      const v = new THREE.Vector3((this.rng() - 0.5) * 5, 1 + this.rng() * 3, (this.rng() - 0.5) * 5);
      this.scene.add(m); this.drops.push({ m, v, s: 0, t: 0, wood: true, spin: new THREE.Vector3(this.rng() * 12, this.rng() * 12, this.rng() * 12) });
    }
  }
  // ---------- Score d'un coup : badge low poly à facettes, taille et couleur selon la puissance réelle ----------
  score(value, pos, { follow = null } = {}) {
    const tier = value < 120 ? 0 : value < 300 ? 1 : 2;
    const W = 256, H = 160, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const r = rngOf(Math.floor(this.rng() * 1e6) + 7);
    const base = [[232, 226, 200], [240, 150, 40], [215, 40, 30]][tier];
    // polygone irrégulier découpé en facettes (chaque triangle d'une teinte un peu différente, comme un modèle low poly éclairé)
    const n = 7 + Math.floor(r() * 3), cx = W / 2, cy = H / 2, R = [H * 0.36, H * 0.42, H * 0.47][tier], pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r() * 0.3, rr = R * (0.85 + r() * 0.3); pts.push([cx + Math.cos(a) * rr * 1.45, cy + Math.sin(a) * rr]); }
    const hub = [cx + (r() - 0.5) * 14, cy - 6 + (r() - 0.5) * 10];
    for (let i = 0; i < n; i++) {
      const p0 = pts[i], p1 = pts[(i + 1) % n], k = 0.72 + 0.45 * (0.5 + 0.5 * Math.cos((i / n) * Math.PI * 2 - 2.2)) + (r() - 0.5) * 0.1;
      g.beginPath(); g.moveTo(hub[0], hub[1]); g.lineTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); g.closePath();
      g.fillStyle = `rgb(${Math.min(255, base[0] * k) | 0},${Math.min(255, base[1] * k) | 0},${Math.min(255, base[2] * k) | 0})`; g.fill();
    }
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.lineWidth = 7; g.strokeStyle = '#140804'; g.stroke();
    // chiffres : gras, contour, léger décalage d'ombre
    const txt = String(value), fs = [58, 70, 84][tier];
    g.font = `900 ${fs}px Impact, "Arial Black", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = 10; g.strokeStyle = '#140804'; g.strokeText(txt, cx, cy + 3);
    g.fillStyle = tier === 2 ? '#fff3c0' : tier === 1 ? '#fff8e8' : '#3a2010'; g.fillText(txt, cx, cy + 3);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    const size = [0.28, 0.4, 0.58][tier];
    sp.userData.size = size; sp.material.rotation = (r() - 0.5) * 0.3;
    const off = new THREE.Vector3((r() - 0.5) * 0.3, 0.35 + r() * 0.15, (r() - 0.5) * 0.3);
    sp.position.copy(pos).add(off); sp.renderOrder = 41; this.scene.add(sp);
    this.bubbles.push({ sp, t: 0, T: [0.9, 1.1, 1.5][tier], drift: new THREE.Vector3((r() - 0.5) * 0.25, 0.45 + 0.15 * tier, (r() - 0.5) * 0.25), follow, off: off.clone(), score: true, tier });
    // coup énorme : éclats de facettes qui partent du badge
    if (tier === 2) for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(this.shardGeo ||= new THREE.TetrahedronGeometry(1, 0), this.shardMat ||= [0xff4020, 0xffb030, 0xfff0a0].map((c) => new THREE.MeshBasicMaterial({ color: c })));
      m.material = this.shardMat[i % 3]; m.scale.setScalar(0.025 + this.rng() * 0.025); m.position.copy(sp.position);
      const v = new THREE.Vector3((this.rng() - 0.5) * 4, 1 + this.rng() * 2.5, (this.rng() - 0.5) * 4);
      this.scene.add(m); this.drops.push({ m, v, s: 0, t: 0, wood: true, spin: new THREE.Vector3(this.rng() * 15, this.rng() * 15, 0), shard: true });
    }
    return tier;
  }
  // ---------- Bulles de BD ----------
  // kind : 'impact' (étoile jaune/rouge), 'react' (bulle blanche au-dessus de la tête), 'combat' (cartouche), 'shout'
  bubble(text, pos, { kind = 'impact', power = 0.5, color = null, delay = 0, follow = null } = {}) {
    if (!this.comic) return;
    if (delay > 0) { this.pending.push({ t: delay, args: [text, pos, { kind, power, color, follow }] }); return; }
    const W = 384, H = 220, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
    const r = rngOf(Math.floor(this.rng() * 1e6) + 1);
    const long = text.length > 9;
    let fill = color, stroke = '#111', txt = '#111';
    if (kind === 'impact') { fill ||= power > 0.7 ? '#ff3b1f' : power > 0.35 ? '#ffb000' : '#ffe14a'; txt = power > 0.7 ? '#fff6c0' : '#2a0a00'; starburst(g, W / 2, H / 2, H * 0.47, H * 0.3, 11 + Math.floor(r() * 5), r); }
    else if (kind === 'combat') { fill ||= '#fff2c8'; g.beginPath(); g.moveTo(14, 26); g.lineTo(W - 10, 12); g.lineTo(W - 22, H - 30); g.lineTo(22, H - 16); g.closePath(); }
    else { fill ||= '#ffffff'; g.beginPath(); g.ellipse(W / 2, H * 0.44, W * 0.42, H * 0.34, 0, 0, Math.PI * 2); g.moveTo(W * 0.42, H * 0.7); g.lineTo(W * 0.36, H * 0.97); g.lineTo(W * 0.55, H * 0.72); g.closePath(); }
    g.fillStyle = fill; g.fill(); g.lineWidth = 9; g.strokeStyle = stroke; g.stroke();
    // texte : gras, légèrement penché, contour noir
    const fs = long ? (text.length > 16 ? 40 : 50) : kind === 'impact' ? 92 : 70;
    g.save(); g.translate(W / 2, H * (kind === 'react' || kind === 'shout' ? 0.47 : 0.52)); g.rotate((r() - 0.5) * 0.18); g.transform(1, 0, -0.18, 1, 0, 0);
    g.font = `900 ${fs}px Impact, "Arial Black", "Helvetica Neue", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = kind === 'impact' ? 12 : 8; g.strokeStyle = kind === 'impact' ? '#111' : '#fff'; g.strokeText(text, 0, 0);
    g.fillStyle = txt; g.fillText(text, 0, 0); g.restore();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    const sz = (kind === 'impact' ? 0.55 + 0.55 * power : long ? 0.95 : 0.6);
    sp.userData.size = sz; sp.material.rotation = kind === 'impact' ? (r() - 0.5) * 0.7 : (r() - 0.5) * 0.25;
    // placement dynamique : à côté du point d'impact, jamais exactement au même endroit
    const off = new THREE.Vector3((r() - 0.5) * 0.5, 0.25 + r() * 0.25, (r() - 0.5) * 0.5);
    sp.position.copy(pos).add(off); sp.renderOrder = 40; this.scene.add(sp);
    this.bubbles.push({ sp, t: 0, T: kind === 'combat' ? 1.5 : kind === 'impact' ? 0.9 + 0.3 * power : 1.1, drift: new THREE.Vector3((r() - 0.5) * 0.3, 0.35 + r() * 0.2, (r() - 0.5) * 0.3), follow, off: off.clone() });
  }
  update(dt) {
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i]; e.t += dt; e.acc += e.rate * dt * (1 - e.t / e.dur);
      const p = e.getPos(), dir = e.getDir();
      while (e.acc >= 1 && p) { e.acc -= 1;
        const sp = (e.kind === 'vomit' ? 1.6 : 2.2) * e.power * (0.6 + this.rng() * 0.6);
        const v = new THREE.Vector3(dir.x + (this.rng() - 0.5) * 0.25, dir.y + (this.rng() - 0.5) * 0.25, dir.z + (this.rng() - 0.5) * 0.25).normalize().multiplyScalar(sp);
        this.drop(p.clone(), v, (e.kind === 'vomit' ? 0.014 : 0.009) + this.rng() * 0.01, e.kind); }
      if (e.t >= e.dur) this.emitters.splice(i, 1);
    }
    for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; p.t -= dt; if (p.t <= 0) { this.pending.splice(i, 1); this.bubble(...p.args); } }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]; d.t += dt; d.v.y -= 9.8 * dt; d.m.position.addScaledVector(d.v, dt);
      if (d.spin) { d.m.rotation.x += d.spin.x * dt; d.m.rotation.y += d.spin.y * dt; }
      // contre un mur : la goutte s'écrase et coule
      const P = d.m.position, H = this.H - 0.11;
      if (!d.wood && (Math.abs(P.x) > H || Math.abs(P.z) > H)) {
        const n = Math.abs(P.x) > H ? new THREE.Vector3(-Math.sign(P.x), 0, 0) : new THREE.Vector3(0, 0, -Math.sign(P.z));
        const q = { x: Math.abs(P.x) > H ? Math.sign(P.x) * H : P.x, y: P.y, z: Math.abs(P.z) > H ? Math.sign(P.z) * H : P.z };
        this.splat(q, d.s * 2.6 + 0.012, d.kind, n); this.scene.remove(d.m); this.drops.splice(i, 1); continue;
      }
      const fy = this.floorAt(d.m.position);
      if (d.m.position.y <= fy + 0.01 && d.v.y < 0) {
        if (d.shard) { this.scene.remove(d.m); this.drops.splice(i, 1); continue; }
        if (d.wood) { d.m.position.y = fy + 0.01; d.v.multiplyScalar(0.25); d.v.y = Math.abs(d.v.y) * 0.3; d.spin.multiplyScalar(0.3); if (d.t > 3) { this.scene.remove(d.m); this.drops.splice(i, 1); } continue; }
        this.splat({ x: d.m.position.x, y: fy, z: d.m.position.z }, d.s * 3.4 + 0.015, d.kind);
        this.scene.remove(d.m); this.drops.splice(i, 1); continue;
      }
      if (d.t > 4) { this.scene.remove(d.m); this.drops.splice(i, 1); }
    }
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i]; b.t += dt; const u = b.t / b.T;
      // apparition qui "claque" (grossit, dépasse, revient), petit flottement, puis disparition
      const pop = u < 0.12 ? (u / 0.12) * 1.3 : u < 0.22 ? 1.3 - (u - 0.12) / 0.1 * 0.3 : 1;
      const s = b.sp.userData.size * pop; b.sp.scale.set(s * 1.75, s, 1);
      if (b.follow) { const p = b.follow(); if (p) b.sp.position.set(p.x + b.off.x, p.y + b.off.y, p.z + b.off.z); }
      b.sp.position.addScaledVector(b.drift, dt * (u > 0.2 ? 1 : 0.2)); if (!b.follow) b.drift.multiplyScalar(1 - dt * 1.5);
      if (b.score) { b.sp.material.rotation += Math.sin(b.t * 9) * dt * 0.4 * (1 + b.tier); if (b.tier === 2 && u < 0.25) b.sp.position.x += (this.rng() - 0.5) * 0.02; }
      b.sp.material.opacity = u > 0.7 ? Math.max(0, 1 - (u - 0.7) / 0.3) : 1;
      if (u >= 1) { this.scene.remove(b.sp); b.sp.material.map.dispose(); b.sp.material.dispose(); this.bubbles.splice(i, 1); }
    }
  }
}

// ---------- Tête qui s'écrase (effet cartoon, ressort amorti qui revient à la forme initiale) ----------
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Matrix4(), _r = new THREE.Matrix4(), _x = new THREE.Vector3(1, 0, 0);
export function headHit(hv, dirLocal, power) {
  // squash : on enfonce le long de la direction du coup ; la tête pivote aussi un peu
  const d = dirLocal.clone().normalize();
  hv.sqDir = d; hv.sqV = (hv.sqV || 0) + (1.5 + 9 * power * power);
  hv.twV = (hv.twV || 0) + (Math.random() < 0.5 ? -1 : 1) * (1.5 + 9 * power * power);
  hv.dentV = (hv.dentV || 0) + 0.6 * power;
}
export function headUpdate(hv, dt, node) {
  const K = 150, C = 7.5;
  hv.sq = hv.sq || 0; hv.sqV = hv.sqV || 0; hv.tw = hv.tw || 0; hv.twV = hv.twV || 0; hv.dent = hv.dent || 0; hv.dentV = hv.dentV || 0;
  for (let i = 0; i < 2; i++) {
    const h = dt / 2;
    hv.sqV += (-K * hv.sq - C * hv.sqV) * h; hv.sq += hv.sqV * h;
    hv.twV += (-110 * hv.tw - 6 * hv.twV) * h; hv.tw += hv.twV * h;
    hv.dentV += (-90 * hv.dent - 9 * hv.dentV) * h; hv.dent += hv.dentV * h;
  }
  hv.sq = THREE.MathUtils.clamp(hv.sq, -0.35, 0.55); hv.tw = THREE.MathUtils.clamp(hv.tw, -0.6, 0.6); hv.dent = THREE.MathUtils.clamp(hv.dent, -0.05, 0.08);
  const d = hv.sqDir || _x;
  // matrice : rotation qui amène X sur d, mise à l'échelle (écrasé sur d, gonflé autour), rotation inverse
  _q.setFromUnitVectors(_x, d); _r.makeRotationFromQuaternion(_q);
  const a = 1 - hv.sq, b = 1 + hv.sq * 0.55;
  _s.makeScale(a, b, b); _m.copy(_r).multiply(_s).multiply(_r.clone().transpose());
  // pivot (la tête tourne sous le choc) et enfoncement
  const tw = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 1, 0).cross(d).lengthSq() > 1e-4 ? new THREE.Vector3(0, 1, 0).cross(d).normalize() : _x, hv.tw * 0.6)
    .multiply(new THREE.Matrix4().makeRotationY(hv.tw * 0.5));
  _m.premultiply(tw);
  _m.setPosition(d.x * hv.dent, d.y * hv.dent, d.z * hv.dent);
  node.matrix.copy(_m); node.matrixWorldNeedsUpdate = true;
}

export { WORDS };
