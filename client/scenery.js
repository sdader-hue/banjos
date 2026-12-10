// Décors low poly détaillés : rochers à facettes, mesas striées, cactus, arbres, sapins, bâtiments western en planches,
// porches, châteaux d'eau, éoliennes, poteaux télégraphiques, fanions de foire, tentes, tribunes, chevalement de mine...
// Tout est purement visuel (la physique ne change pas). Chaque élément est construit en un seul maillage à couleurs par
// sommet (une couleur par facette, légèrement variée : le côté « peint à la main » du jeu), avec un seul matériau commun,
// puis fusionné avec le reste du décor fixe : très peu d'appels de dessin, même avec des centaines d'éléments.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rngOf } from './art.js';

export const SCENERY_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
export const GLOW_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });
const _c = new THREE.Color(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

// ---------- Kit : on empile des pièces colorées, puis on en fait un maillage ----------
class Kit {
  constructor(seed = 1) { this.r = rngOf(seed); this.geos = []; this.glow = []; }
  // geo : géométrie (indexée ou non) ; color : couleur de base ; o : position / rotation / échelle et variations
  put(geo, color, { p = [0, 0, 0], rot = [0, 0, 0], s = [1, 1, 1], jit = 0.07, top = 0, bottom = 0, glow = false, per = 1, strata = 0 } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    _e.set(rot[0], rot[1], rot[2]); _q.setFromEuler(_e); _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
    g.applyMatrix4(_m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.computeVertexNormals();
    const pos = g.attributes.position, nrm = g.attributes.normal, n = pos.count, col = new Float32Array(n * 3), base = new THREE.Color(color);
    let k = 1;
    for (let i = 0; i < n; i += 3) {
      if ((i / 3) % per === 0) k = 1 + (this.r() - 0.5) * 2 * jit;
      const ny = nrm.getY(i), y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      _c.copy(base).multiplyScalar(k * (1 + (ny > 0.55 ? top : 0) - (ny < -0.3 ? bottom : 0)));
      if (strata) _c.multiplyScalar(1 + strata * Math.sin(y * 2.3 + Math.sin(y * 0.7) * 2));
      for (let v = 0; v < 3; v++) col.set([_c.r, _c.g, _c.b], (i + v) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (glow ? this.glow : this.geos).push(g); return this;
  }
  box(w, h, d, color, o = {}) { return this.put(new THREE.BoxGeometry(w, h, d), color, { per: 2, ...o }); }
  cyl(rt, rb, h, seg, color, o = {}) { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1); g.rotateY(Math.PI / seg); return this.put(g, color, { per: 2, ...o }); }
  cone(r, h, seg, color, o = {}) { const g = new THREE.ConeGeometry(r, h, seg, 1); g.rotateY(this.r() * 3); return this.put(g, color, o); }
  ico(r, color, o = {}) { return this.put(new THREE.IcosahedronGeometry(r, 0), color, o); }
  // poutre d'un point à un autre (section carrée)
  beam(a, b, t, color, o = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), g = new THREE.BoxGeometry(t, L, t);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / L, dy / L, dz / L));
    g.applyQuaternion(q); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); return this.put(g, color, { per: 2, ...o });
  }
  mesh(d) {
    const out = new THREE.Group();
    if (this.geos.length) { const m = new THREE.Mesh(mergeGeometries(this.geos, false), SCENERY_MAT); m.castShadow = d?.shadow !== false; m.receiveShadow = true; out.add(m); }
    if (this.glow.length) out.add(new THREE.Mesh(mergeGeometries(this.glow, false), GLOW_MAT));
    if (d) { if (d.pos) out.position.set(...d.pos); if (d.yaw) out.rotation.y = d.yaw; if (d.rot) out.rotation.set(...d.rot); if (d.s) out.scale.setScalar(d.s); }
    return out;
  }
}
const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const darker = (c, k) => new THREE.Color(c).multiplyScalar(k).getHex();

// ---------- Rocher : un cube arrondi à facettes, cabossé (il remplit la boîte de collision sans trop en sortir) ----------
const ICO1 = mergeVertices(new THREE.IcosahedronGeometry(1, 1));
function rockGeo(hx, hy, hz, seed, round = 0.55) {
  const g = ICO1.clone(), p = g.attributes.position, r = rngOf(seed), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const cube = 1 / Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)), k = (1 - round) * cube + round;
    const j = 1 - r() * 0.14;
    p.setXYZ(i, v.x * k * j * hx, Math.max(-1, v.y * k * j) * hy, v.z * k * j * hz);
  }
  return g;
}
export function rockMesh(size, color, seed = 1, o = {}) {
  const K = new Kit(seed);
  K.put(rockGeo(size[0], size[1], size[2], seed, o.round ?? 0.5), color, { jit: 0.09, top: 0.16, bottom: 0.2, strata: o.strata ?? 0.07 });
  return K.mesh();
}

// ---------- Éléments naturels ----------
const KINDS = {};
KINDS.rock = (d) => { const K = new Kit(d.seed || 3); K.put(rockGeo(...d.size, d.seed || 3, d.round ?? 0.45), d.color ?? 0x9a7a62, { jit: 0.09, top: 0.18, bottom: 0.2, strata: 0.06 }); return K.mesh(d); };
// amas de rochers (pierriers)
KINDS.rocks = (d) => { const K = new Kit(d.seed || 5), r = K.r, n = d.n || 4, S = d.size || 1;
  for (let i = 0; i < n; i++) { const s = S * (0.35 + r() * 0.65), a = r() * 6.28, rr = S * r() * 0.9; K.put(rockGeo(s, s * (0.5 + r() * 0.4), s * (0.7 + r() * 0.4), (d.seed || 5) + i), lerpC(d.color ?? 0x9a7a62, 0x6a5a4a, r() * 0.4), { p: [Math.cos(a) * rr, s * 0.3, Math.sin(a) * rr], rot: [0, r() * 3, 0], jit: 0.1, top: 0.15, bottom: 0.2 }); }
  return K.mesh(d); };
// mesa / butte : couches de roche striées, empilées, de plus en plus étroites (horizon du désert)
KINDS.mesa = (d) => { const K = new Kit(d.seed || 7), r = K.r, [w, h, dd] = d.size, c = d.color ?? 0xb0644a;
  K.put(rockGeo(w / 2, h * 0.32, dd / 2, (d.seed || 7) + 1, 0.2), c, { p: [0, h * 0.3, 0], jit: 0.05, top: 0.12, strata: 0.1 });
  K.put(rockGeo(w * 0.42, h * 0.3, dd * 0.42, (d.seed || 7) + 2, 0.15), darker(c, 1.06), { p: [(r() - 0.5) * w * 0.1, h * 0.62, (r() - 0.5) * dd * 0.1], jit: 0.05, top: 0.14, strata: 0.12 });
  K.put(rockGeo(w * 0.36, h * 0.08, dd * 0.38, (d.seed || 7) + 3, 0.1), lerpC(c, 0xd8a070, 0.3), { p: [0, h * 0.92, 0], jit: 0.04, top: 0.1 });
  K.put(rockGeo(w * 0.62, h * 0.08, dd * 0.62, (d.seed || 7) + 4, 0.4), darker(c, 0.85), { p: [0, h * 0.04, 0], jit: 0.08 });   // éboulis au pied
  return K.mesh({ ...d, shadow: false }); };
// montagne : cône cabossé, neige au sommet (optionnelle)
KINDS.mountain = (d) => { const K = new Kit(d.seed || 9), [rad, h] = d.size, g = mergeVertices(new THREE.ConeGeometry(rad, h, 9, 4)), p = g.attributes.position, r = K.r;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y > h / 2 - 0.01 ? 0 : 1; p.setXYZ(i, p.getX(i) * (1 + (r() - 0.5) * 0.35 * k), y + (r() - 0.5) * h * 0.08 * k, p.getZ(i) * (1 + (r() - 0.5) * 0.35 * k)); }
  g.translate(0, h / 2, 0); const ng = g.toNonIndexed(), pp = ng.attributes.position;
  K.put(ng, d.color ?? 0x7a8696, { jit: 0.06, top: 0.1 });
  if (d.snow) { // calotte de neige : les facettes hautes repeintes
    const col = K.geos[K.geos.length - 1].attributes.color, snow = new THREE.Color(0xeef2f6);
    for (let i = 0; i < pp.count; i += 3) { const y = (pp.getY(i) + pp.getY(i + 1) + pp.getY(i + 2)) / 3; if (y > h * (0.68 + 0.08 * Math.sin(i))) for (let v = 0; v < 3; v++) col.setXYZ(i + v, snow.r, snow.g, snow.b); } }
  return K.mesh({ ...d, shadow: false }); };
// cactus saguaro : tronc côtelé, deux ou trois bras coudés
KINDS.cactus = (d) => { const K = new Kit(d.seed || 11), r = K.r, h = d.h || 2.4, g0 = d.color ?? 0x4e7a3a, rt = h * 0.065;
  K.cyl(rt * 0.85, rt, h, 8, g0, { p: [0, h / 2, 0], jit: 0.05, top: 0.15 }); K.cone(rt * 0.85, rt * 0.9, 8, lerpC(g0, 0x8aa05a, 0.3), { p: [0, h + rt * 0.4, 0] });
  const na = d.arms ?? 1 + Math.floor(r() * 2.5);
  for (let i = 0; i < na; i++) { const a = (i % 2 ? Math.PI : 0) + (r() - 0.5) * 0.8, y = h * (0.35 + r() * 0.3), L = rt * (2.2 + r()), up = h * (0.22 + r() * 0.2), ca = Math.cos(a), sa = Math.sin(a), ra = rt * 0.7;
    K.beam([ca * rt * 0.5, y, sa * rt * 0.5], [ca * L, y + ra * 0.5, sa * L], ra * 1.6, g0);
    K.cyl(ra * 0.85, ra, up, 7, g0, { p: [ca * L, y + up / 2 + ra * 0.3, sa * L] }); K.cone(ra * 0.85, ra, 7, lerpC(g0, 0x8aa05a, 0.3), { p: [ca * L, y + up + ra * 0.6, sa * L] });
    if (r() < 0.4) K.ico(ra * 0.5, 0xe8c040, { p: [ca * L, y + up + ra * 1.1, sa * L] }); }
  return K.mesh(d); };
// figuier de barbarie : raquettes aplaties
KINDS.prickly = (d) => { const K = new Kit(d.seed || 13), r = K.r, s = d.s0 || 0.5;
  const pad = (x, y, z, a, k) => { K.put(new THREE.SphereGeometry(s * 0.5 * k, 6, 4), 0x5a8a42, { p: [x, y, z], rot: [0, a, (r() - 0.5) * 0.6], s: [1, 1.2, 0.3], jit: 0.08 }); };
  pad(0, s * 0.55, 0, 0, 1); pad(s * 0.4, s * 1.1, 0.05, 0.4, 0.8); pad(-s * 0.35, s * 1.0, -0.05, -0.5, 0.75); pad(0.1, s * 1.55, 0, 0.2, 0.6);
  return K.mesh(d); };
// buisson sec (armoise) : boules facettées
KINDS.shrub = (d) => { const K = new Kit(d.seed || 15), r = K.r, s = d.size || 0.5, c = d.color ?? 0x8a8a52;
  for (let i = 0; i < 4 + (d.dense ? 3 : 0); i++) K.ico(s * (0.45 + r() * 0.4), lerpC(c, 0x8a9a58, r() * 0.6), { p: [(r() - 0.5) * s * 1.2, s * (0.35 + r() * 0.3), (r() - 0.5) * s * 1.2], rot: [r() * 3, r() * 3, 0], s: [1, 0.75, 1], jit: 0.1 });
  return K.mesh(d); };
// touffe d'herbe sèche
KINDS.grass = (d) => { const K = new Kit(d.seed || 17), r = K.r, s = d.size || 0.3, c = d.color ?? 0xb0a058;
  for (let i = 0; i < 6; i++) K.cone(0.03 * s * 3, s * (0.6 + r() * 0.8), 3, lerpC(c, 0x8a8a40, r() * 0.6), { p: [(r() - 0.5) * s, s * 0.35, (r() - 0.5) * s], rot: [(r() - 0.5) * 0.7, 0, (r() - 0.5) * 0.7] });
  return K.mesh({ ...d, shadow: false }); };
// arbre mort : tronc noueux, branches tordues
KINDS.deadtree = (d) => { const K = new Kit(d.seed || 19), r = K.r, h = d.h || 3, c = d.color ?? 0x6a5444;
  K.cyl(h * 0.035, h * 0.07, h * 0.62, 6, c, { p: [0, h * 0.31, 0] });
  const br = (a, y, L, up, t) => { const ca = Math.cos(a), sa = Math.sin(a), b = [ca * L, y + up, sa * L]; K.beam([0, y, 0], b, t, c); if (L > h * 0.15) { K.beam(b, [b[0] + ca * L * 0.45 + sa * L * 0.3, b[1] + up * 0.5, b[2] + sa * L * 0.45 - ca * L * 0.3], t * 0.6, c); K.beam(b, [b[0] + ca * L * 0.3 - sa * L * 0.35, b[1] + up * 0.7, b[2] + sa * L * 0.3 + ca * L * 0.35], t * 0.55, c); } };
  br(r() * 6, h * 0.55, h * 0.3, h * 0.25, h * 0.05); br(r() * 6, h * 0.62, h * 0.26, h * 0.3, h * 0.045); br(r() * 6, h * 0.45, h * 0.18, h * 0.15, h * 0.04); br(0, h * 0.6, 0.01, h * 0.35, h * 0.05);
  return K.mesh(d); };
// sapin : trois étages de cônes décalés, tronc
KINDS.pine = (d) => { const K = new Kit(d.seed || 21), r = K.r, h = d.h || 5, c = d.color ?? 0x2e4a2a;
  K.cyl(h * 0.035, h * 0.05, h * 0.3 + 1, 6, 0x4a3420, { p: [0, h * 0.15 - 0.5, 0] });
  for (let i = 0; i < 4; i++) { const t = i / 4, rr = h * (0.3 - 0.06 * i), hh = h * (0.36 - 0.03 * i); K.cone(rr, hh, 7, lerpC(c, 0x3e6236, r() * 0.4 + t * 0.2), { p: [(r() - 0.5) * 0.08 * h, h * (0.22 + 0.19 * i) + hh / 2, (r() - 0.5) * 0.08 * h], rot: [(r() - 0.5) * 0.08, 0, (r() - 0.5) * 0.08], jit: 0.08, bottom: 0.3 }); }
  if (d.snow) K.cone(h * 0.07, h * 0.12, 6, 0xeef2f6, { p: [0, h * 0.97, 0] });
  return K.mesh(d); };
// tronc couché
KINDS.log = (d) => { const K = new Kit(d.seed || 23), L = d.len || 3, rr = d.r || 0.22; K.cyl(rr, rr * 1.1, L, 7, 0x5a4030, { rot: [0, 0, Math.PI / 2], p: [0, rr, 0] }); K.cyl(rr * 0.85, rr * 0.85, 0.02, 7, 0xc8a070, { rot: [0, 0, Math.PI / 2], p: [L / 2 + 0.01, rr, 0], jit: 0.02 }); K.cyl(rr * 0.9, rr * 0.9, 0.02, 7, 0xb89060, { rot: [0, 0, Math.PI / 2], p: [-L / 2 - 0.01, rr, 0], jit: 0.02 }); return K.mesh(d); };
// crâne de vache (longhorn) posé au sol
KINDS.skull = (d) => { const K = new Kit(d.seed || 25), b = 0xe8e0cc; K.box(0.22, 0.12, 0.34, b, { p: [0, 0.07, 0] }); K.box(0.14, 0.09, 0.16, b, { p: [0, 0.05, 0.22] }); for (const s of [-1, 1]) { K.beam([s * 0.1, 0.12, -0.08], [s * 0.42, 0.22, -0.06], 0.05, 0xd8ccb0); K.beam([s * 0.42, 0.22, -0.06], [s * 0.52, 0.36, -0.02], 0.035, 0xd8ccb0); K.box(0.06, 0.04, 0.02, 0x2a2018, { p: [s * 0.06, 0.1, 0.06] }); } return K.mesh(d); };
// virevoltant (boule d'herbes sèches)
KINDS.tumbleweed = (d) => { const K = new Kit(d.seed || 27), r = K.r, s = d.size || 0.45; for (let i = 0; i < 9; i++) { const a = r() * 6.28, b = r() * 3.14; K.beam([0, s, 0], [Math.cos(a) * Math.sin(b) * s, s + Math.cos(b) * s, Math.sin(a) * Math.sin(b) * s], 0.025, lerpC(0xb8a070, 0x8a7448, r())); } K.ico(s * 0.55, 0xa89060, { p: [0, s, 0], s: [1, 0.9, 1] }); return K.mesh({ ...d, shadow: false }); };

// ---------- Objets de western ----------
const WOOD = 0x6a4a2c, WOOD_D = 0x4a3020, WOOD_L = 0x9a7048, IRON = 0x3a3634;
KINDS.barrel = (d) => { const K = new Kit(d.seed || 31), h = d.h || 0.85, rr = h * 0.36; K.cyl(rr * 0.9, rr * 0.9, h * 0.25, 10, WOOD, { p: [0, h * 0.125, 0] }); K.cyl(rr, rr * 0.9, h * 0.25, 10, WOOD, { p: [0, h * 0.375, 0] }); K.cyl(rr * 0.9, rr, h * 0.25, 10, WOOD, { p: [0, h * 0.625, 0] }); K.cyl(rr * 0.9, rr * 0.9, h * 0.25, 10, WOOD, { p: [0, h * 0.875, 0] });
  for (const y of [0.12, 0.5, 0.88]) K.cyl(rr * (y === 0.5 ? 1.02 : 0.93), rr * (y === 0.5 ? 1.02 : 0.93), 0.04, 10, IRON, { p: [0, h * y, 0] }); K.cyl(rr * 0.86, rr * 0.86, 0.01, 10, WOOD_L, { p: [0, h, 0] }); return K.mesh(d); };
KINDS.crate = (d) => { const K = new Kit(d.seed || 33), s = d.size || 0.6; K.box(s, s, s, 0xa07840, { p: [0, s / 2, 0] }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(0.06, s + 0.01, 0.06, 0x6a4a28, { p: [sx * s / 2, s / 2, sz * s / 2] }); for (const sz of [-1, 1]) K.beam([-s / 2, 0.03, sz * (s / 2 + 0.01)], [s / 2, s - 0.03, sz * (s / 2 + 0.01)], 0.05, 0x6a4a28); return K.mesh(d); };
KINDS.hay = (d) => { const K = new Kit(d.seed || 35), [w, h, dd] = d.size || [1.1, 0.5, 0.6]; K.box(w, h, dd, 0xd8b450, { p: [0, h / 2, 0], jit: 0.1, per: 1 }); for (const x of [-w * 0.3, w * 0.3]) K.box(0.025, h + 0.01, dd + 0.01, 0x8a6a30, { p: [x, h / 2, 0] }); for (let i = 0; i < 6; i++) K.cone(0.02, 0.18, 3, 0xe0c060, { p: [(K.r() - 0.5) * w, h + 0.03, (K.r() - 0.5) * dd], rot: [K.r() - 0.5, 0, K.r() - 0.5] }); return K.mesh(d); };
KINDS.wheel = (d) => { const K = new Kit(d.seed || 37), R = d.r || 0.5; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, a2 = a + Math.PI / 6; K.beam([Math.cos(a) * R, Math.sin(a) * R, 0], [Math.cos(a2) * R, Math.sin(a2) * R, 0], 0.07, WOOD_D); } for (let i = 0; i < 6; i++) { const a = i * Math.PI / 6; K.beam([Math.cos(a) * R, Math.sin(a) * R, 0], [-Math.cos(a) * R, -Math.sin(a) * R, 0], 0.035, WOOD); } K.cyl(0.08, 0.08, 0.12, 8, IRON, { rot: [Math.PI / 2, 0, 0] }); return K.mesh(d); };
KINDS.trough = (d) => { const K = new Kit(d.seed || 39), L = d.len || 2; K.box(L, 0.08, 0.6, WOOD_D, { p: [0, 0.3, 0] }); for (const s of [-1, 1]) { K.box(L, 0.4, 0.06, WOOD, { p: [0, 0.48, s * 0.3] }); K.box(0.06, 0.4, 0.6, WOOD, { p: [s * L / 2, 0.48, 0] }); K.box(0.1, 0.3, 0.7, WOOD_D, { p: [s * (L / 2 - 0.2), 0.15, 0] }); } K.box(L - 0.1, 0.02, 0.5, 0x4a7a92, { p: [0, 0.6, 0], jit: 0.02 }); return K.mesh(d); };
KINDS.hitch = (d) => { const K = new Kit(d.seed || 41), L = d.len || 2.4; for (const s of [-1, 1]) K.box(0.1, 1.0, 0.1, WOOD_D, { p: [s * L / 2, 0.5, 0] }); K.cyl(0.04, 0.04, L + 0.2, 6, WOOD, { rot: [0, 0, Math.PI / 2], p: [0, 0.95, 0] }); return K.mesh(d); };
KINDS.bench = (d) => { const K = new Kit(d.seed || 43), L = d.len || 1.6; K.box(L, 0.05, 0.36, WOOD_L, { p: [0, 0.45, 0] }); K.box(L, 0.3, 0.04, WOOD, { p: [0, 0.75, -0.16] }); for (const s of [-1, 1]) K.box(0.06, 0.45, 0.32, WOOD_D, { p: [s * (L / 2 - 0.1), 0.22, 0] }); return K.mesh(d); };
KINDS.sack = (d) => { const K = new Kit(d.seed || 45); K.put(new THREE.SphereGeometry(0.25, 6, 4), 0xc8b088, { p: [0, 0.24, 0], s: [1, 1.2, 0.8] }); K.cyl(0.05, 0.1, 0.12, 6, 0xb09870, { p: [0, 0.55, 0] }); return K.mesh(d); };
KINDS.wagon = (d) => { const K = new Kit(d.seed || 47); K.box(2.6, 0.12, 1.3, WOOD, { p: [0, 0.75, 0] }); for (const s of [-1, 1]) { K.box(2.6, 0.35, 0.05, WOOD_L, { p: [0, 0.98, s * 0.63] }); K.box(0.05, 0.35, 1.3, WOOD_L, { p: [s * 1.28, 0.98, 0] }); }
  K.beam([-1.3, 0.75, 0], [-2.6, 0.55, 0], 0.07, WOOD_D); K.box(0.08, 0.08, 1.6, IRON, { p: [-0.85, 0.48, 0] }); K.box(0.08, 0.08, 1.6, IRON, { p: [0.85, 0.48, 0] });
  const m = K.mesh(d); for (const [x, z] of [[-0.85, 0.8], [0.85, 0.8], [-0.85, -0.8], [0.85, -0.8]]) { const w = KINDS.wheel({ r: 0.46 }); w.position.set(x, 0.47, z); m.add(w); }
  if (d.cover) { const K2 = new Kit(3); for (let i = 0; i < 4; i++) { const x = -1.0 + i * 0.66; K2.put(new THREE.TorusGeometry(0.66, 0.025, 3, 8, Math.PI), WOOD_D, { p: [x, 1.15, 0], rot: [0, Math.PI / 2, 0] }); } K2.put(new THREE.CylinderGeometry(0.66, 0.66, 2.1, 8, 1, true, -Math.PI / 2, Math.PI), 0xe8dcc0, { p: [0, 1.15, 0], rot: [0, 0, Math.PI / 2], jit: 0.04 }); m.add(K2.mesh()); }
  if (d.hay) { const h = KINDS.hay({ size: [2.3, 0.4, 1.1] }); h.position.y = 0.8; m.add(h); }
  return m; };
// lampadaire à pétrole (la lanterne brille)
KINDS.lamppost = (d) => { const K = new Kit(d.seed || 49), h = d.h || 3; K.cyl(0.05, 0.07, h, 6, IRON, { p: [0, h / 2, 0] }); K.box(0.4, 0.05, 0.05, IRON, { p: [0.15, h - 0.1, 0] }); K.box(0.16, 0.2, 0.16, 0x2a2420, { p: [0.32, h - 0.32, 0] }); K.box(0.12, 0.16, 0.12, 0xffc860, { p: [0.32, h - 0.32, 0], glow: true }); K.cone(0.14, 0.1, 4, IRON, { p: [0.32, h - 0.17, 0] }); return K.mesh(d); };
// poteau télégraphique (les fils sont ajoutés par le niveau, de poteau en poteau)
KINDS.pole = (d) => { const K = new Kit(d.seed || 51), h = d.h || 6; K.cyl(0.09, 0.12, h + 0.5, 6, 0x5a4434, { p: [0, h / 2 - 0.25, 0] }); K.box(1.3, 0.1, 0.1, 0x5a4434, { p: [0, h - 0.4, 0] }); for (const x of [-0.55, -0.2, 0.2, 0.55]) K.cyl(0.035, 0.035, 0.1, 5, 0x6a9aa0, { p: [x, h - 0.3, 0] }); return K.mesh(d); };
// fil tendu (chaînette) entre deux points
KINDS.wire = (d) => { const K = new Kit(1), [a, b] = d.ends, sag = d.sag ?? 0.4, n = 8; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; K.beam(P(t0), P(t1), d.t || 0.02, d.color ?? 0x1e1a18); } return K.mesh({ shadow: false }); };
// guirlande de fanions (foire) : une corde et des triangles de couleur
KINDS.bunting = (d) => { const K = new Kit(d.seed || 53), [a, b] = d.ends, sag = d.sag ?? 0.8, cols = d.colors || [0xc03028, 0xe8c040, 0x2a5a9a, 0xe8e0d0, 0x3a7a3a], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(4, Math.round(L / 0.55));
  const P = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
  for (let i = 0; i < n; i++) { const p0 = P(i / n), p1 = P((i + 1) / n); K.beam(p0, p1, 0.02, 0x3a2a1a);
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.17, 0, 0, 0.17, 0, -0.38, 0, 0, 0, 0.17, 0, 0, -0.17, 0, -0.38, 0], 3));
    K.put(tri, cols[i % cols.length], { p: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.01, (p0[2] + p1[2]) / 2], rot: [0, yaw, 0], jit: 0.05 }); }
  return K.mesh({ shadow: false }); };
// mât avec oriflamme
KINDS.flagpole = (d) => { const K = new Kit(d.seed || 55), h = d.h || 6, c = d.color ?? 0xc03028; K.cyl(0.04, 0.06, h, 6, WOOD_D, { p: [0, h / 2, 0] }); K.ico(0.08, 0xd8b040, { p: [0, h + 0.05, 0] });
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1.4, -0.25, 0, 0, -0.7, 0, 0, 0, 0, 0, -0.7, 0, 1.4, -0.25, 0], 3)); K.put(f, c, { p: [0.03, h - 0.1, 0], jit: 0.04 });
  return K.mesh(d); };
// tente de foire rayée (stand)
KINDS.tent = (d) => { const K = new Kit(d.seed || 57), [w, dd] = d.size || [3, 2.5], h = d.h || 2.4, c1 = d.color ?? 0xc03028, c2 = 0xf0e6d0;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.box(0.08, h, 0.08, WOOD_D, { p: [sx * w / 2, h / 2, sz * dd / 2] });
  const n = 8; for (let i = 0; i < n; i++) { const x0 = -w / 2 + i * w / n; const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([x0, h, dd / 2, x0 + w / n, h, dd / 2, 0, h + 1.0, 0, x0 + w / n, h, -dd / 2, x0, h, -dd / 2, 0, h + 1.0, 0], 3)); K.put(tri, i % 2 ? c1 : c2, { jit: 0.03 }); }
  for (let i = 0; i < 2; i++) { const zz = i ? dd / 2 : -dd / 2; for (let k = 0; k < n; k++) { const x0 = -w / 2 + k * w / n; const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([x0, h, zz, x0 + w / n, h, zz, (x0 + x0 + w / n) / 2, h - 0.25, zz], 3)); K.put(tri, k % 2 ? c1 : c2, { jit: 0.03 }); } }
  for (const sx of [-1, 1]) { const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([sx * w / 2, h, -dd / 2, sx * w / 2, h, dd / 2, 0, h + 1.0, 0], 3)); K.put(tri, c1, { jit: 0.03 }); }
  K.box(w * 0.9, 0.9, 0.5, WOOD, { p: [0, 0.45, dd / 2 - 0.3] }); K.box(w * 0.92, 0.05, 0.6, WOOD_L, { p: [0, 0.92, dd / 2 - 0.3] });   // comptoir
  return K.mesh(d); };
// tribune en gradins (bois), pour le public de la joute
KINDS.stand = (d) => { const K = new Kit(d.seed || 59), L = d.len || 8, rows = d.rows || 4;
  for (let i = 0; i < rows; i++) { const y = 0.45 + i * 0.45, z = -i * 0.6; K.box(L, 0.06, 0.4, WOOD_L, { p: [0, y, z] }); K.box(L, 0.45 + i * 0.45, 0.05, WOOD_D, { p: [0, (0.45 + i * 0.45) / 2, z + 0.2] }); }
  for (let x = -L / 2; x <= L / 2 + 0.01; x += L / Math.ceil(L / 2)) { K.box(0.1, 0.45 * rows + 1.2, 0.1, WOOD_D, { p: [x, (0.45 * rows + 1.2) / 2, -rows * 0.6 + 0.2] }); K.beam([x, 0, 0.2], [x, 0.45 * rows, -rows * 0.6 + 0.2], 0.08, WOOD_D); }
  K.box(L + 0.4, 0.06, rows * 0.6 + 0.6, d.roof ?? 0x8a2a20, { p: [0, 0.45 * rows + 1.2, -rows * 0.3 + 0.1], rot: [-0.12, 0, 0], jit: 0.05 });
  return K.mesh(d); };
// château d'eau sur pilotis
KINDS.watertower = (d) => { const K = new Kit(d.seed || 61), h = d.h || 6; for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.beam([sx * 1.3, 0, sz * 1.3], [sx * 0.9, h, sz * 0.9], 0.18, WOOD_D);
  for (const y of [h * 0.35, h * 0.7]) { const k = 1.3 - 0.4 * y / h; for (const s of [-1, 1]) { K.beam([-k, y, s * k], [k, y, s * k], 0.08, WOOD); K.beam([s * k, y, -k], [s * k, y, k], 0.08, WOOD); } }
  K.cyl(1.4, 1.4, 2.0, 10, 0x7a5a3a, { p: [0, h + 1.0, 0] }); for (const y of [0.3, 1.0, 1.7]) K.cyl(1.43, 1.43, 0.07, 10, IRON, { p: [0, h + y, 0] }); K.cone(1.6, 0.9, 10, 0x5a3a24, { p: [0, h + 2.45, 0] });
  K.beam([1.4, h + 0.2, 0], [1.9, h - 0.6, 0], 0.12, IRON); return K.mesh(d); };
// éolienne de ranch
KINDS.windmill = (d) => { const K = new Kit(d.seed || 63), h = d.h || 8; for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.beam([sx * 1.0, 0, sz * 1.0], [sx * 0.15, h, sz * 0.15], 0.09, 0x8a8a84);
  for (const y of [h * 0.3, h * 0.6]) { const k = 1.0 - 0.85 * y / h; for (const s of [-1, 1]) { K.beam([-k, y, s * k], [k, y, s * k], 0.05, 0x8a8a84); K.beam([s * k, y, -k], [s * k, y, k], 0.05, 0x8a8a84); } }
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; K.box(0.22, 1.1, 0.03, i % 2 ? 0xd8d0c0 : 0xb0a898, { p: [Math.cos(a) * 0.75, h + 0.3 + Math.sin(a) * 0.75, 0.45], rot: [0, 0.3, a - Math.PI / 2] }); }
  K.box(0.25, 0.25, 0.6, IRON, { p: [0, h + 0.3, 0.1] }); K.box(0.04, 0.9, 1.3, 0xc8a040, { p: [0, h + 0.4, -0.9] }); return K.mesh(d); };
// grande croix de pierre/bois au cimetière, tombes
KINDS.grave = (d) => { const K = new Kit(d.seed || 65); K.box(0.08, 0.9, 0.06, WOOD_L, { p: [0, 0.45, 0] }); K.box(0.45, 0.07, 0.06, WOOD_L, { p: [0, 0.68, 0] }); K.box(0.6, 0.12, 1.6, 0x8a6a4a, { p: [0, 0.06, 0.85], jit: 0.12, per: 1 }); return K.mesh(d); };
// palissade (de p0 à p1) : poteaux et deux lisses
KINDS.fence = (d) => { const K = new Kit(d.seed || 67), [a, b] = d.ends, h = d.h || 1.1, L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / 2.2)), r = K.r;
  for (let i = 0; i <= n; i++) { const t = i / n; K.box(0.1, h, 0.1, WOOD_D, { p: [a[0] + (b[0] - a[0]) * t, (a[1] || 0) + h / 2, a[2] + (b[2] - a[2]) * t], rot: [(r() - 0.5) * 0.08, r(), (r() - 0.5) * 0.08] }); }
  for (const y of [h * 0.45, h * 0.85]) K.beam([a[0], (a[1] || 0) + y, a[2]], [b[0], (b[1] || 0) + y + (r() - 0.5) * 0.08, b[2]], 0.06, WOOD);
  return K.mesh(); };

// lice de joute : planches peintes en bandes, poteaux, lisse du haut
KINDS.lice = (d) => { const K = new Kit(d.seed || 69), L = d.len || 52, h = d.h || 1.15;
  for (let x = -L / 2; x < L / 2 - 0.01; x += 1.5) K.box(1.5, h - 0.15, 0.1, Math.round((x + L / 2) / 1.5) % 2 ? 0xc03028 : 0xe8dcc0, { p: [x + 0.75, (h - 0.15) / 2, 0], jit: 0.03 });
  for (let x = -L / 2; x <= L / 2 + 0.01; x += 3) K.box(0.16, h + 0.15, 0.16, WOOD_D, { p: [x, (h + 0.15) / 2, 0] });
  K.box(L + 0.2, 0.1, 0.18, WOOD, { p: [0, h, 0] });
  return K.mesh(); };

// enclos de validation (lasso) : uniquement un marquage au sol, aucun obstacle (cercle de chaux, sable ratissé plus clair, flèches d'entrée)
KINDS.corral = (d) => { const K = new Kit(d.seed || 71), R = d.r || 3.4, flat = (g) => { g.rotateX(-Math.PI / 2); return g; };
  K.put(flat(new THREE.CircleGeometry(R, 40)), 0xe0c288, { p: [0, 0.045, 0], jit: 0 });
  K.put(flat(new THREE.RingGeometry(R - 0.16, R + 0.06, 48)), 0xf4eee0, { p: [0, 0.07, 0], jit: 0 });
  for (let i = 0; i < 24; i++) if (i % 2) { const a0 = i / 24 * Math.PI * 2; K.put(flat(new THREE.RingGeometry(R - 0.62, R - 0.52, 4, 1, a0, Math.PI * 2 / 24)), 0xf4eee0, { p: [0, 0.07, 0], jit: 0 }); }
  // flèches peintes tout autour, pointées vers le centre
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8, c = Math.cos(a), s = Math.sin(a), r0 = R + 0.9, f = new THREE.BufferGeometry();
    const P = (u, v) => [c * (r0 - u) - s * v, 0, s * (r0 - u) + c * v];   // (u : vers le centre, v : de côté)
    f.setAttribute('position', new THREE.Float32BufferAttribute([...P(0.55, 0), ...P(0, 0.35), ...P(0.12, 0), ...P(0.55, 0), ...P(0.12, 0), ...P(0, -0.35)], 3));
    K.put(f, 0xf4eee0, { p: [0, 0.07, 0], jit: 0 }); }
  return K.mesh(d); };

// ligne d'arrivée (Quilles) : damier peint au sol (deux rangées) qui suit les points donnés, poteaux aux deux bouts
KINDS.finishline = (d) => { const K = new Kit(d.seed || 79), P = d.pts || [];
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], w = Math.hypot(b[0] - a[0], b[2] - a[2]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, mz = (a[2] + b[2]) / 2, tilt = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const [r, dz] of [[0, -0.15], [1, 0.15]]) K.box(w, 0.03, 0.3, (i + r) % 2 ? 0x1c1612 : 0xf4eee0, { p: [mx, my + 0.05, mz + dz], rot: [0, 0, tilt], jit: 0 }); }
  if (P.length) for (const e of [P[0], P[P.length - 1]]) { K.box(0.14, 3.4, 0.14, WOOD_D, { p: [e[0], e[1] + 1.7, e[2]] }); K.box(0.22, 0.12, 0.22, 0xc03028, { p: [e[0], e[1] + 3.45, e[2]] }); }
  return K.mesh(); };

// ---------- Mine ----------
// chevalement (tour de puits en bois avec sa molette)
KINDS.headframe = (d) => { const K = new Kit(d.seed || 71), h = d.h || 9;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) K.beam([sx * 1.6, 0, sz * 1.6], [sx * 0.7, h, sz * 0.7], 0.25, WOOD_D);
  for (let y = 2; y < h; y += 2.2) { const k = 1.6 - 0.9 * y / h; for (const s of [-1, 1]) { K.beam([-k, y, s * k], [k, y, s * k], 0.14, WOOD); K.beam([s * k, y, -k], [s * k, y, k], 0.14, WOOD); } }
  for (const s of [-1, 1]) { K.beam([-1.6, 0, s * 1.6], [1.0, 2.2, s * 1.2], 0.12, WOOD); }
  K.box(1.8, 0.3, 1.8, WOOD_D, { p: [0, h, 0] });
  const w = KINDS.wheel({ r: 1.0 }); const m = K.mesh(d); w.position.set(0, h + 1.0, 0); w.rotation.y = Math.PI / 2; m.add(w);
  const sh = new Kit(3); sh.box(3.4, 2.4, 3.0, 0x6a4a34, { p: [0, 1.2, 3.4] }); sh.box(3.8, 0.12, 3.4, 0x4a3022, { p: [0, 2.6, 3.4], rot: [0.12, 0, 0] }); sh.box(0.9, 1.8, 0.05, 0x2a1a10, { p: [0, 0.9, 1.88] }); const s2 = sh.mesh(); m.add(s2);
  return m; };
// cabane en planches (toit à deux pans, cheminée)
KINDS.shack = (d) => { const K = new Kit(d.seed || 73), [w, dd] = d.size || [4, 3], h = d.h || 2.6, c = d.color ?? 0x6a4a34;
  for (let y = 0.15; y < h; y += 0.3) K.box(w, 0.28, dd, lerpC(c, 0x4a3022, K.r() * 0.4), { p: [0, y + 0.1, 0], jit: 0.02 });
  for (const s of [-1, 1]) K.box(w + 0.5, 0.1, dd / 2 + 0.5, 0x4a3022, { p: [0, h + 0.55, s * dd / 4 + s * 0.05], rot: [s * 0.5, 0, 0] });
  for (const s of [-1, 1]) { const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([s * w / 2, h, -dd / 2, s * w / 2, h, dd / 2, s * w / 2, h + 0.9, 0], 3)); K.put(tri, c); }
  K.box(0.8, 1.7, 0.05, 0x2a1a10, { p: [0, 0.85, dd / 2 + 0.03] }); K.box(0.6, 0.5, 0.05, 0x1a2030, { p: [w * 0.3, 1.5, dd / 2 + 0.03] }); K.box(0.4, 1.6, 0.4, 0x7a6a5a, { p: [-w * 0.35, h + 0.6, -dd * 0.2] });
  return K.mesh(d); };
// tas de minerai et wagonnet décoratif sur un bout de rails
KINDS.rails = (d) => { const K = new Kit(d.seed || 75), L = d.len || 6; for (const s of [-0.36, 0.36]) K.box(0.06, 0.08, L, 0x5a5650, { p: [s, 0.12, 0] }); for (let z = -L / 2 + 0.3; z < L / 2; z += 0.6) K.box(1.0, 0.08, 0.16, 0x4a3424, { p: [0, 0.05, z], rot: [0, (K.r() - 0.5) * 0.1, 0] }); return K.mesh(d); };
// voie ferrée à écartement normal (carte du désert) : ballast, traverses, deux rails ; tronçon de len m en pente (pitch)
KINDS.railway = (d) => { const K = new Kit(d.seed || 76), L = d.len || 8, tp = Math.tan(d.pitch || 0), y = (z) => z * tp;
  K.put(new THREE.BoxGeometry(3.4, 0.3, L).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0, tp, 0, 0)), 0x8a7a68, { p: [0, -0.32, 0], jit: 0.05 });
  for (let z = -L / 2 + 0.33; z < L / 2; z += 0.66) K.box(2.6, 0.14, 0.24, lerpC(0x4a3424, 0x5e4430, K.r()), { p: [0, y(z) - 0.12, z], rot: [0, (K.r() - 0.5) * 0.06, 0] });
  for (const s of [-0.72, 0.72]) K.beam([s, y(-L / 2) + 0.02, -L / 2], [s, y(L / 2) + 0.02, L / 2], 0.09, 0x6a6660);
  const g = K.mesh({ pos: d.pos }); g.rotation.y = d.yaw || 0; return g; };
// pont à chevalets (une travée de len m à partir de pos, rails à pos.y) : tablier, longerons, palée de poteaux évasés jusqu'au sol (h m)
KINDS.trestle = (d) => { const K = new Kit(d.seed || 78), L = d.len || 8, h = d.h || 10, tp = Math.tan(d.pitch || 0), W0 = 1.7;
  for (const s of [-1, 1]) K.beam([s * 1.2, -0.55, 0], [s * 1.2, L * tp - 0.55, L], 0.32, WOOD_D);
  K.beam([0, -0.5, 0], [0, L * tp - 0.5, L], 0.3, WOOD);
  for (const s of [-1, 1]) K.beam([s * 1.75, 0.35, 0], [s * 1.75, L * tp + 0.35, L], 0.08, WOOD_L);
  for (const s of [-1, 1]) for (let z = 0; z < L; z += 2) K.box(0.08, 0.5, 0.08, WOOD_L, { p: [s * 1.75, z * tp + 0.1, z] });
  const spread = (y) => W0 + (y / h) * h * 0.14;
  if (d.noLegs) { const g = K.mesh({ pos: d.pos }); g.rotation.y = d.yaw || 0; return g; }
  for (const s of [-1, 1]) for (const k of [0.35, 1]) K.beam([s * W0 * k, -0.7, 0], [s * spread(h) * k, -h, 0], 0.26, WOOD_D);
  for (let y = 3; y < h - 0.5; y += 3.5) { K.beam([-spread(y), -y, 0], [spread(y), -y, 0], 0.16, WOOD); if (y + 3.5 < h) for (const s of [-1, 1]) K.beam([s * spread(y), -y, 0], [-s * spread(y + 3.5), -y - 3.5, 0], 0.12, WOOD); }
  K.box(2 * spread(h) + 0.8, 0.5, 1.0, 0x8a8478, { p: [0, -h + 0.1, 0] });
  const g = K.mesh({ pos: d.pos }); g.rotation.y = d.yaw || 0; return g; };
// portail de tunnel taillé dans la roche : piédroits et linteau en moellons, cadre de bois, bouche noire (le train et les joueurs passent dessous)
KINDS.portal = (d) => { const K = new Kit(d.seed || 80), w = d.w || 5.6, h = d.h || 6.6, S = 0x9a8a78;
  for (const s of [-1, 1]) { K.box(1.4, h + 1, 1.6, S, { p: [s * (w / 2 + 0.7), (h + 1) / 2 - 0.5, 0], jit: 0.08 }); K.box(2.6, h * 0.7, 2.4, 0x9a5a3c, { p: [s * (w / 2 + 2.6), h * 0.35 - 0.5, -0.6], jit: 0.1 }); }
  K.box(w + 2.8, 1.4, 1.6, S, { p: [0, h + 0.7, 0], jit: 0.08 }); K.box(w + 6, 2.6, 3, 0x9a5a3c, { p: [0, h + 2.6, -0.8], jit: 0.1 });
  for (const s of [-1, 1]) K.box(0.3, h, 0.3, WOOD_D, { p: [s * (w / 2 - 0.15), h / 2, 0.85] }); K.box(w, 0.32, 0.34, WOOD_D, { p: [0, h - 0.16, 0.85] });
  K.box(w, h, 0.2, 0x0c0806, { p: [0, h / 2, -1.6], jit: 0 }); K.box(w, 0.2, 3.4, 0x0c0806, { p: [0, h, -0.2], jit: 0 });
  for (const s of [-1, 1]) K.box(0.2, h, 3.4, 0x14100c, { p: [s * w / 2, h / 2, -0.2], jit: 0 });
  const g = K.mesh({ pos: d.pos }); g.rotation.y = d.yaw || 0; return g; };
KINDS.orecart = (d) => { const K = new Kit(d.seed || 77); K.box(0.9, 0.6, 1.3, 0x5a4a3a, { p: [0, 0.6, 0] }); K.box(0.95, 0.06, 1.35, IRON, { p: [0, 0.92, 0] }); for (const s of [-1, 1]) for (const z of [-0.4, 0.4]) K.cyl(0.18, 0.18, 0.08, 8, IRON, { p: [s * 0.4, 0.2, z], rot: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 6; i++) K.ico(0.2, lerpC(0x6a625a, 0xa08040, K.r() * 0.5), { p: [(K.r() - 0.5) * 0.5, 0.95 + K.r() * 0.1, (K.r() - 0.5) * 0.9] }); return K.mesh(d); };
KINDS.timber = (d) => { const K = new Kit(d.seed || 79), w = d.w || 3, h = d.h || 3; for (const s of [-1, 1]) K.box(0.28, h, 0.28, WOOD_D, { p: [s * w / 2, h / 2, 0] }); K.box(w + 0.6, 0.3, 0.32, WOOD_D, { p: [0, h + 0.15, 0] }); for (const s of [-1, 1]) K.beam([s * w / 2, h - 0.6, 0], [s * (w / 2 - 0.6), h, 0], 0.16, WOOD); K.box(0.2, 0.28, 0.2, 0x2a2420, { p: [0, h - 0.2, 0.22] }); K.box(0.14, 0.2, 0.14, 0xffc860, { p: [0, h - 0.2, 0.22], glow: true }); return K.mesh(d); };

// ---------- Saloon : décoration murale (plate contre le mur : rien ne dépasse dans la salle) ----------
KINDS.painting = (d) => { const K = new Kit(d.seed || 81), [w, h] = d.size || [1.4, 0.9], fr = 0x8a6a2a;
  K.box(w + 0.16, 0.08, 0.06, fr, { p: [0, h / 2 + 0.04, 0] }); K.box(w + 0.16, 0.08, 0.06, fr, { p: [0, -h / 2 - 0.04, 0] }); K.box(0.08, h, 0.06, fr, { p: [-w / 2 - 0.04, 0, 0] }); K.box(0.08, h, 0.06, fr, { p: [w / 2 + 0.04, 0, 0] });
  // paysage peint en facettes : ciel, montagnes, prairie, soleil
  K.box(w, h * 0.55, 0.02, 0xe8a868, { p: [0, h * 0.22, -0.01], jit: 0.03 }); K.box(w, h * 0.45, 0.02, 0x8a7a40, { p: [0, -h * 0.27, -0.01], jit: 0.04 });
  for (let i = 0; i < 4; i++) { const x = -w / 2 + (i + 0.5) * w / 4, hh = h * (0.25 + K.r() * 0.2); const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([x - w * 0.18, -h * 0.05, 0, x + w * 0.18, -h * 0.05, 0, x, -h * 0.05 + hh, 0], 3)); K.put(tri, lerpC(0x7a4a5a, 0x9a5a4a, K.r()), { p: [0, 0, 0.002] }); }
  K.ico(h * 0.08, 0xfff0b0, { p: [w * 0.3, h * 0.3, 0.005], s: [1, 1, 0.2] });
  return K.mesh({ ...d, shadow: false }); };
KINDS.antlers = (d) => { const K = new Kit(d.seed || 83), b = 0xe0d4b8; K.box(0.32, 0.4, 0.05, 0x5a3a20, { p: [0, 0, -0.02] }); K.box(0.16, 0.12, 0.1, b, { p: [0, 0.05, 0.05] });
  for (const s of [-1, 1]) { K.beam([s * 0.06, 0.1, 0.06], [s * 0.35, 0.35, 0.08], 0.04, b); K.beam([s * 0.35, 0.35, 0.08], [s * 0.55, 0.6, 0.06], 0.03, b); K.beam([s * 0.22, 0.25, 0.07], [s * 0.2, 0.5, 0.08], 0.025, b); K.beam([s * 0.42, 0.45, 0.07], [s * 0.38, 0.68, 0.06], 0.025, b); }
  return K.mesh({ ...d, shadow: false }); };
KINDS.wallshelf = (d) => { const K = new Kit(d.seed || 85), L = d.len || 1.2; K.box(L, 0.04, 0.22, WOOD_L, { p: [0, 0, 0.11] }); for (const s of [-1, 1]) K.beam([s * (L / 2 - 0.1), -0.25, 0.01], [s * (L / 2 - 0.1), 0, 0.2], 0.04, WOOD_D);
  let x = -L / 2 + 0.08; while (x < L / 2 - 0.08) { const w = 0.04 + K.r() * 0.03, h = 0.16 + K.r() * 0.08; K.box(w, h, 0.15, [0x6a2018, 0x2a3a5a, 0x3a5a2a, 0x7a5a2a, 0x4a2a3a][Math.floor(K.r() * 5)], { p: [x + w / 2, 0.02 + h / 2, 0.1], rot: [0, 0, K.r() < 0.15 ? 0.3 : 0] }); x += w + 0.005; }
  return K.mesh({ ...d, shadow: false }); };
KINDS.horseshoe = (d) => { const K = new Kit(d.seed || 87); K.put(new THREE.TorusGeometry(0.08, 0.018, 3, 7, Math.PI * 1.3), 0x6a6460, { rot: [0, 0, -Math.PI * 0.15 + Math.PI] }); return K.mesh({ ...d, shadow: false }); };
KINDS.rifles = (d) => { const K = new Kit(d.seed || 89); K.box(1.1, 0.06, 0.04, WOOD_D, { p: [0, 0.12, 0] }); K.box(1.1, 0.06, 0.04, WOOD_D, { p: [0, -0.12, 0] }); for (const y of [0.22, 0.02]) { K.box(0.9, 0.025, 0.03, 0x2a2a2a, { p: [0.1, y, 0.04] }); K.box(0.32, 0.07, 0.04, 0x6a4020, { p: [-0.4, y - 0.02, 0.04], rot: [0, 0, -0.1] }); } return K.mesh({ ...d, shadow: false }); };
KINDS.sconce = (d) => { const K = new Kit(d.seed || 91); K.box(0.12, 0.2, 0.03, 0x8a6a2a, { p: [0, 0, 0] }); K.beam([0, -0.04, 0], [0, 0.02, 0.14], 0.02, 0x8a6a2a); K.cyl(0.035, 0.035, 0.12, 6, 0xf4ecd0, { p: [0, 0.08, 0.14] }); K.cone(0.025, 0.05, 4, 0xffd070, { p: [0, 0.17, 0.14], glow: true }); return K.mesh({ ...d, shadow: false }); };

// ---------- Bâtiment western (le volume de collision ne change pas : on l'habille) ----------
// d : { x0, x1, z0, z1, h, color, front (+1 / -1 : côté rue en z), course (toit praticable du parcours), seed, kind }
KINDS.house = (d) => {
  const K = new Kit(d.seed || 101), r = K.r, { x0, x1, z0, z1, h } = d, w = x1 - x0, dd = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sg = d.front || 1, zf = sg > 0 ? z1 : z0;
  const base = d.color ?? 0x8a6a4a, trim = lerpC(base, 0x2a1a10, 0.55), paint = r() < 0.4 ? lerpC(base, [0xc8b090, 0x7a8a8a, 0xa85a3a, 0xd8c8a0][Math.floor(r() * 4)], 0.45) : base;
  // murs en planches horizontales (bardage) : chaque planche légèrement d'une autre teinte
  for (let y = 0; y < h - 0.01; y += 0.32) { const hh = Math.min(0.31, h - y); K.box(w, hh, dd, lerpC(paint, trim, r() * 0.25), { p: [cx, y + hh / 2, cz], jit: 0.03 }); }
  // poteaux d'angle, corniche du toit, toit en planches
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) K.box(0.16, h, 0.16, trim, { p: [cx + sx * (w / 2 + 0.01), h / 2, cz + sz * (dd / 2 + 0.01)] });
  K.box(w + 0.1, 0.12, dd + 0.1, trim, { p: [cx, h - 0.06, cz] });
  for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.42) K.box(0.4, 0.03, dd - 0.12, lerpC(0x8a6a4a, 0x6a4a30, r() * 0.5), { p: [x + 0.2, h + 0.015, cz], jit: 0.03 });
  for (const s of [-1, 1]) K.box(w + 0.06, 0.24, 0.12, 0x3e2a1c, { p: [cx, h + 0.12, cz + s * (dd / 2 - 0.06)] });
  // fenêtres : encadrement, vitre sombre, petits bois, volets, appui
  const win = (x, y, z, ww, wh, out) => {
    K.box(ww, wh, 0.04, 0x1e2430, { p: [x, y, z + out * 0.02], jit: 0.08 });
    K.box(ww + 0.14, 0.08, 0.08, 0xd8c8a0, { p: [x, y + wh / 2 + 0.04, z + out * 0.04] }); K.box(ww + 0.22, 0.06, 0.14, 0xd8c8a0, { p: [x, y - wh / 2 - 0.03, z + out * 0.06] });
    for (const s of [-1, 1]) K.box(0.06, wh, 0.06, 0xd8c8a0, { p: [x + s * (ww / 2 + 0.03), y, z + out * 0.04] });
    K.box(0.03, wh, 0.05, 0xd8c8a0, { p: [x, y, z + out * 0.04] }); K.box(ww, 0.03, 0.05, 0xd8c8a0, { p: [x, y + wh * 0.1, z + out * 0.04] });
    if (r() < 0.55) for (const s of [-1, 1]) K.box(ww * 0.48, wh, 0.04, lerpC(0x3a5a3a, 0x6a2a1a, r() < 0.5 ? 1 : 0), { p: [x + s * (ww * 0.78), y, z + out * 0.05], rot: [0, s * out * 0.35, 0] });
  };
  const floors = Math.max(1, Math.floor((h - 0.6) / 2.6));
  for (let f = 0; f < floors; f++) { const y = 1.5 + f * 2.6; if (y > h - 0.7) break;
    for (let x = x0 + 1.0; x < x1 - 0.7; x += 1.7) { if (f === 0 && Math.abs(x - cx) < 0.9 && !d.course) continue; win(x, y, zf, 0.7, 1.0, sg); }
    if (dd > 4) for (let z = z0 + 1.2; z < z1 - 0.9; z += 2.2) for (const s of [-1, 1]) { const xs = s > 0 ? x1 : x0; K.box(0.04, 0.9, 0.6, 0x1e2430, { p: [xs + s * 0.02, y, z] }); K.box(0.08, 0.06, 0.76, 0xd8c8a0, { p: [xs + s * 0.04, y - 0.48, z] }); K.box(0.08, 0.06, 0.76, 0xd8c8a0, { p: [xs + s * 0.04, y + 0.48, z] }); } }
  // porte d'entrée (rez-de-chaussée, côté rue) et marche
  if (!d.course || r() < 0.7) { const dx = d.course ? x0 + 0.9 : cx; K.box(1.0, 2.1, 0.05, 0x4a2a18, { p: [dx, 1.12, zf + sg * 0.03] }); K.box(1.2, 0.1, 0.1, trim, { p: [dx, 2.22, zf + sg * 0.05] }); for (const s of [-1, 1]) K.box(0.08, 2.2, 0.08, trim, { p: [dx + s * 0.55, 1.1, zf + sg * 0.05] }); K.box(0.06, 0.06, 0.06, 0xc8a040, { p: [dx + 0.35, 1.1, zf + sg * 0.08] }); }
  // trottoir de planches (bas : on marche « dedans » sans le sentir), poteaux et auvent
  const porch = 1.6;
  if (!d.noPorch) {
    for (let x = x0 - 0.1; x < x1 + 0.05; x += 0.36) K.box(0.34, 0.08, porch, lerpC(WOOD_L, WOOD, r() * 0.6), { p: [x + 0.17, 0.04, zf + sg * porch / 2], jit: 0.02 });
    if (d.awning !== false) { const ay = Math.min(2.85, h - 0.3);
      for (let x = x0 + 0.1; x <= x1 - 0.05; x += Math.max(1.6, (w - 0.2) / Math.max(1, Math.round((w - 0.2) / 2.4)))) K.box(0.11, ay, 0.11, trim, { p: [x, ay / 2, zf + sg * (porch - 0.1)] });
      K.box(0.11, ay, 0.11, trim, { p: [x1 - 0.1, ay / 2, zf + sg * (porch - 0.1)] });
      K.box(w + 0.2, 0.06, porch + 0.2, lerpC(0x5a3a22, 0x7a4a2a, r()), { p: [cx, ay + 0.12, zf + sg * porch / 2], rot: [sg * 0.12, 0, 0] });
      K.box(w + 0.2, 0.14, 0.08, trim, { p: [cx, ay - 0.02, zf + sg * (porch - 0.05)] });
      if (r() < 0.6) K.box(w * 0.7, 0.05, 0.05, trim, { p: [cx, 1.0, zf + sg * (porch - 0.1)] });   // garde-corps
    } }
  // fronton de western au-dessus du toit (pas sur les toits du parcours : on y court)
  if (!d.course && d.front !== 0) {
    const fh = d.falseFront ?? 0.9 + r() * 0.9, style = Math.floor(r() * 3), zz = zf - sg * 0.06;
    K.box(w + 0.1, fh, 0.14, paint, { p: [cx, h + fh / 2, zz], jit: 0.04 });
    if (style === 1) K.box(w * 0.4, 0.5, 0.14, paint, { p: [cx, h + fh + 0.25, zz] });
    if (style === 2) for (const s of [-1, 1]) K.box(w * 0.22, 0.35, 0.14, paint, { p: [cx + s * w * 0.39, h + fh + 0.17, zz] });
    K.box(w + 0.3, 0.12, 0.3, trim, { p: [cx, h + fh + (style === 1 ? 0.5 : 0) + 0.06, zz] });
    for (let x = x0 + 0.3; x < x1; x += 0.9) K.box(0.08, 0.2, 0.16, trim, { p: [x, h + fh - 0.08, zz + sg * 0.12] });
    // balcon à l'étage (bâtiments hauts)
    if (h > 5 && r() < 0.6) { const by = 2.9; K.box(w * 0.8, 0.08, 1.0, WOOD, { p: [cx, by, zf + sg * 0.5] }); for (let x = cx - w * 0.4; x <= cx + w * 0.4 + 0.01; x += 0.25) K.box(0.03, 0.8, 0.03, 0xd8c8a0, { p: [x, by + 0.4, zf + sg * 0.98] }); K.box(w * 0.8, 0.06, 0.08, trim, { p: [cx, by + 0.82, zf + sg * 0.98] }); }
  }
  // détails de toit : cheminée, tuyau de poêle, réservoir
  if (!d.course) { if (r() < 0.6) K.box(0.5, 1.0, 0.5, 0x8a5a4a, { p: [x0 + w * (0.2 + r() * 0.6), h + 0.5, cz - sg * dd * 0.25] }); if (r() < 0.5) K.cyl(0.08, 0.08, 1.2, 6, IRON, { p: [x0 + w * (0.2 + r() * 0.6), h + 0.6, cz] }); }
  else if (r() < 0.5) K.cyl(0.07, 0.07, 0.7, 6, IRON, { p: [x0 + 0.3, h + 0.35, z0 + 0.3] });
  // arrière-cour : quelques planches plus sombres au pied du mur (soubassement)
  K.box(w + 0.04, 0.3, dd + 0.04, lerpC(trim, 0x2a1a10, 0.3), { p: [cx, 0.15, cz] });
  return K.mesh({ shadow: true, pos: d.base != null ? [0, d.base, 0] : undefined });   // (base : altitude du sol, carte du désert)
};

export function sceneryMesh(d) { const f = KINDS[d.kind]; return f ? f(d) : null; }
export const hasScenery = (k) => !!KINDS[k];
