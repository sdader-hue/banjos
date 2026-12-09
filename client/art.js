// Direction artistique low poly : facettes franches, textures basse résolution peintes "à l'aérographe"
// (bords de chaque facette assombris, pixels visibles), visages peints projetés sur des têtes en bloc.
import * as THREE from 'three';
import { faceImage, FACE_W, FACE_H } from './face.js';

export function rngOf(seed) { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const css = (c) => '#' + new THREE.Color(c).getHexString();
const shade = (c, k) => { const o = new THREE.Color(c); o.multiplyScalar(k); return '#' + o.getHexString(); };
const mix = (a, b, k) => { const o = new THREE.Color(a).lerp(new THREE.Color(b), k); return '#' + o.getHexString(); };

export function canvasTex(w, h, draw, { pixel = true, repeat = null } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  if (pixel) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; }
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4; t.userData = { canvas: cv, g };
  return t;
}
// Ombrage "aérographe" : bords sombres et flous, petit reflet, grain de pixels
export function airbrush(g, w, h, base, { edge = 0.5, hi = 0.22, noise = 0.07, seed = 1, x = 0, y = 0, W = w, H = h } = {}) {
  const r = rngOf(seed);
  g.fillStyle = css(base); g.fillRect(x, y, W, H);
  const dark = shade(base, 0.35);
  const grad = (x0, y0, x1, y1, a) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, hexA(dark, a)); gr.addColorStop(1, hexA(dark, 0)); g.fillStyle = gr; g.fillRect(x, y, W, H); };
  const e = Math.min(W, H) * 0.42;
  grad(x, y, x + e, y, edge * 0.8); grad(x + W, y, x + W - e, y, edge); grad(x, y + H, x, y + H - e, edge); grad(x, y, x, y + e, edge * 0.55);
  if (hi > 0) { const rg = g.createRadialGradient(x + W * 0.38, y + H * 0.34, 0, x + W * 0.38, y + H * 0.34, Math.max(W, H) * 0.55); rg.addColorStop(0, `rgba(255,245,225,${hi})`); rg.addColorStop(1, 'rgba(255,245,225,0)'); g.fillStyle = rg; g.fillRect(x, y, W, H); }
  if (noise > 0) for (let i = 0; i < W * H * 0.35; i++) { const px = x + Math.floor(r() * W), py = y + Math.floor(r() * H), k = (r() - 0.5) * noise * 2; g.fillStyle = k > 0 ? `rgba(255,255,255,${k})` : `rgba(0,0,0,${-k})`; g.fillRect(px, py, 1, 1); }
}
function hexA(hex, a) { const c = new THREE.Color(hex); return `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${a})`; }

// ---------- Géométrie : UV par facette (chaque facette reçoit toute la texture, d'où l'ombrage aérographe par facette) ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Vector3();
function triN(pos, i, out) { _a.fromBufferAttribute(pos, i); _b.fromBufferAttribute(pos, i + 1); _c.fromBufferAttribute(pos, i + 2); return out.subVectors(_c, _b).cross(_m.subVectors(_a, _b)).normalize(); }
export function facetUV(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, n = pos.count, uv = new Float32Array(n * 2);
  const N0 = new THREE.Vector3(), N1 = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), p = new THREE.Vector3();
  let i = 0;
  while (i < n) {
    triN(pos, i, N0); let j = i + 3;
    while (j < n && triN(pos, j, N1).dot(N0) > 0.999) {
      // même plan ?
      _a.fromBufferAttribute(pos, i); _b.fromBufferAttribute(pos, j); if (Math.abs(_b.sub(_a).dot(N0)) > 1e-4) break; j += 3;
    }
    (Math.abs(N0.y) < 0.95 ? U.set(0, 1, 0) : U.set(0, 0, 1)); V.copy(U); U.crossVectors(V, N0).normalize(); V.crossVectors(N0, U).normalize();
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (let k = i; k < j; k++) { p.fromBufferAttribute(pos, k); const a = p.dot(U), b = p.dot(V); u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b); }
    for (let k = i; k < j; k++) { p.fromBufferAttribute(pos, k); uv[k * 2] = (p.dot(U) - u0) / (u1 - u0 || 1); uv[k * 2 + 1] = (p.dot(V) - v0) / (v1 - v0 || 1); }
    i = j;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
// prisme à n pans (une facette tournée vers l'avant), pour bras, jambes, buste
export function prism(rTop, rBot, h, seg = 6, sz = 1) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1); g.rotateY(Math.PI / seg); if (sz !== 1) g.scale(1, 1, sz); return facetUV(g);
}
export function block(x, y, z) { return facetUV(new THREE.BoxGeometry(x, y, z)); }

// ---------- Matériaux (mis en cache par couleur) ----------
const matCache = new Map();
export function facetMat(color, { edge = 0.5, hi = 0.2, noise = 0.07, rough = 0.88, metal = 0, emissive = null, res = 32, pattern = null, seed = 0 } = {}) {
  const key = [color, edge, hi, noise, rough, metal, emissive, res, pattern, seed].join('|');
  let m = matCache.get(key); if (m) return m;
  const map = canvasTex(res, res, (g, w, h) => { airbrush(g, w, h, color, { edge, hi, noise, seed: seed || (color & 0xffff) }); if (pattern) pattern(g, w, h); });
  m = new THREE.MeshStandardMaterial({ map, flatShading: true, roughness: rough, metalness: metal });
  if (emissive !== null) { m.emissive = new THREE.Color(emissive); m.emissiveIntensity = 1; }
  matCache.set(key, m); return m;
}

// ---------- Personnages ----------
const SKINS = [0xe2b48e, 0xcf9a72, 0xb07a52, 0x8c5c3c, 0xf0c8a4, 0xd8a47c, 0x6e4630];
const HAIRS = [0x2a1a10, 0x4a2e18, 0x1a1a1a, 0x7a5a32, 0x9a8a7a, 0x5a3010, 0xc89a5a];
const PANTS = [0x2f4466, 0x3a4a6a, 0x5a4632, 0x3e3a34, 0x29324a, 0x6a5238];
const VESTS = [0x3a2616, 0x2a2a30, 0x5a1e1e, 0x4a3a22, 0x22301e, null, null];

export function makeLook(h) {
  if (h.outfit) return lookFromOutfit(h.outfit, h.index);
  const r = rngOf(h.index * 7 + 3);
  const pick = (a) => a[Math.floor(r() * a.length) % a.length];
  return {
    skin: h.role === 'player' ? 0xe0ae86 : pick(SKINS), hair: pick(HAIRS), pants: pick(PANTS), vest: h.role === 'player' ? 0x4a2c16 : pick(VESTS),
    shirt: h.color, plaid: r() < 0.35, mustache: r() < 0.55, beard: r() < 0.25, stubble: r() < 0.7, brows: 0.8 + r() * 0.8, bald: r() < 0.12,
    eyeGap: 0.9 + r() * 0.25, nose: 0.8 + r() * 0.5, seed: (h.index + 1) * 977, boots: pick([0x3a2414, 0x2a1a10, 0x5a3a20]), angry: r() < 0.5,
  };
}

// tenue personnalisée -> aspect (mêmes champs que le tirage aléatoire, plus le style des vêtements)
export function lookFromOutfit(o, idx = 0) {
  const r = rngOf(idx * 7 + 3 + (o.name || '').length * 31);
  return { skin: o.skin, hair: o.hair, pants: o.bottomColor, vest: o.top === 'gilet' ? o.vestColor : null, shirt: o.topColor, plaid: o.pattern === 'carreaux', stripes: o.pattern === 'rayures',
    mustache: o.face === 'moustache' || o.face === 'barbe', beard: o.face === 'barbe', stubble: o.face !== 'rase', sideburns: o.face === 'favoris', brows: 0.8 + r() * 0.8, bald: false,
    eyeGap: 0.9 + r() * 0.25, nose: 0.8 + r() * 0.5, seed: (idx + 1) * 977, boots: o.boots, angry: r() < 0.5,
    photo: o.photo || null, top: o.top, jacket: o.top === 'veste' ? o.vestColor : null, poncho: o.top === 'poncho' ? o.vestColor : null, bottom: o.bottom, bandana: o.bandana === 'cou' ? o.bandanaColor : null, hatStyle: o.hat, hatColor: o.hatColor };
}

// Visage peint (64 px de large : pixels visibles), avec les marques des coups
export function drawFace(g, W, H, L, st = {}) {
  if (L.photo) return drawPhotoFace(g, W, H, L, st);
  const r = rngOf(L.seed);
  airbrush(g, W, H, L.skin, { edge: 0.55, hi: 0.18, noise: 0.06, seed: L.seed });
  const skinD = shade(L.skin, 0.55), skinDD = shade(L.skin, 0.35);
  const cx = W / 2, eyeY = H * 0.47, gap = W * 0.17 * L.eyeGap;
  // cheveux (racine en dents de scie, coupe courte)
  if (!L.bald) { g.fillStyle = css(L.hair); const top = H * (0.16 + r() * 0.06); g.fillRect(0, 0, W, top); for (let x = 0; x < W; x += 2) g.fillRect(x, top, 2, Math.floor(r() * 4)); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 40; i++) g.fillRect(Math.floor(r() * W), Math.floor(r() * top), 1, 2); }
  // orbites et arcade : ombres douces
  for (const s of [-1, 1]) { const rg = g.createRadialGradient(cx + s * gap, eyeY, 1, cx + s * gap, eyeY, W * 0.16); rg.addColorStop(0, hexA(skinDD, 0.55)); rg.addColorStop(1, hexA(skinDD, 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H); }
  // joues rouges d'ivrogne + nez rouge
  for (const s of [-1, 1]) { const rg = g.createRadialGradient(cx + s * W * 0.22, H * 0.64, 0, cx + s * W * 0.22, H * 0.64, W * 0.14); rg.addColorStop(0, `rgba(200,60,50,${0.25 + 0.35 * (st.drunk || 0)})`); rg.addColorStop(1, 'rgba(200,60,50,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H); }
  // nez : ombre latérale + narines
  g.fillStyle = hexA(skinD, 0.6); g.fillRect(cx - 4 * L.nose, eyeY + 2, 2, H * 0.17); g.fillStyle = hexA(skinDD, 0.8); g.fillRect(cx - 4, eyeY + H * 0.18, 3, 2); g.fillRect(cx + 1, eyeY + H * 0.18, 3, 2);
  g.fillStyle = `rgba(190,50,40,${0.2 + 0.5 * (st.drunk || 0)})`; g.fillRect(cx - 3, eyeY + H * 0.12, 6, 5);
  // yeux
  for (const s of [-1, 1]) {
    const ex = cx + s * gap;
    if (st.ko) { g.strokeStyle = '#1a0a05'; g.lineWidth = 2; g.beginPath(); g.moveTo(ex - 4, eyeY - 3); g.lineTo(ex + 4, eyeY + 3); g.moveTo(ex + 4, eyeY - 3); g.lineTo(ex - 4, eyeY + 3); g.stroke(); continue; }
    g.fillStyle = '#e8e0d0'; g.fillRect(ex - 4, eyeY - 2, 8, 4);
    g.fillStyle = '#2a1a10'; g.fillRect(ex - 1 + Math.round((st.look || 0) * 2), eyeY - 2, 3, 4);
    // paupières lourdes (ivresse)
    g.fillStyle = hexA(skinD, 1); g.fillRect(ex - 5, eyeY - 3, 10, 1 + Math.round(2 * (st.drunk || 0)));
  }
  // sourcils
  g.fillStyle = css(shade(L.hair, 0.8));
  for (const s of [-1, 1]) { const ex = cx + s * gap, tilt = L.angry ? 2 : 0; const bh = Math.max(1, Math.round(2 * L.brows)); g.save(); g.translate(ex, eyeY - 6); g.rotate(s * (L.angry ? 0.25 : -0.05)); g.fillRect(-5, -bh / 2 - tilt * 0.2, 10, bh); g.restore(); }
  // barbe de 3 jours
  if (L.stubble || L.beard) { g.fillStyle = hexA(L.hair, L.beard ? 0.7 : 0.3); for (let i = 0; i < (L.beard ? 420 : 160); i++) { const a = r() * Math.PI, rr = W * (0.24 + r() * 0.2); const x = cx + Math.cos(a) * rr * 1.1, y = H * 0.66 + Math.sin(a) * rr * 0.75; if (y > H * 0.62) g.fillRect(Math.floor(x), Math.floor(y), 1, 1); } }
  // bouche
  const my = H * 0.79;
  g.fillStyle = '#6a2a22'; g.fillRect(cx - 7, my, 14, 2); g.fillStyle = hexA('#3a0a08', 0.8); g.fillRect(cx - 6, my, 12, 1);
  if (st.ouch > 0.3) { g.fillStyle = '#2a0805'; g.fillRect(cx - 4, my - 1, 8, 4); }
  // moustache
  if (L.sideburns) { g.fillStyle = css(L.hair); g.fillRect(2, H * 0.38, 5, H * 0.28); g.fillRect(W - 7, H * 0.38, 5, H * 0.28); }
  if (L.mustache) { g.fillStyle = css(L.hair); g.fillRect(cx - 9, my - 4, 18, 3); g.fillRect(cx - 10, my - 2, 3, 3); g.fillRect(cx + 7, my - 2, 3, 3); }
  // ---- marques des coups ----
  const b = st.blood || 0;
  if (st.blackEye) { const s = st.blackEye > 0 ? 1 : -1, rg = g.createRadialGradient(cx + s * gap, eyeY, 1, cx + s * gap, eyeY, W * 0.13); rg.addColorStop(0, 'rgba(70,20,70,0.75)'); rg.addColorStop(1, 'rgba(70,20,70,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H); }
  if (b > 0.15) { // saignement de nez
    g.fillStyle = '#9a0c0c'; const n = Math.round(1 + b * 3);
    for (let i = 0; i < n; i++) { const x = cx - 3 + i * 2, len = H * (0.06 + b * 0.22) * (0.6 + r() * 0.6); g.fillRect(x, eyeY + H * 0.19, 2, len); g.fillRect(x - 1, eyeY + H * 0.19 + len - 2, 3, 3); }
  }
  if (b > 0.45) { g.fillStyle = '#b01010'; g.fillRect(cx + gap - 2, eyeY - 10, 6, 2); g.fillRect(cx + gap, eyeY - 8, 2, H * 0.12 * b); }   // arcade ouverte
  if (b > 0.7) { g.fillStyle = 'rgba(150,10,10,0.55)'; for (let i = 0; i < 60; i++) g.fillRect(Math.floor(cx - 12 + r() * 24), Math.floor(my + r() * H * 0.18), 1, 2); }
}

// visage photo (low poly, figé) : seules les marques des coups s'y ajoutent, dessinées à l'échelle du visage peint
function drawPhotoFace(g, W, H, L, st) {
  const e = faceImage(L.photo);
  if (e.ready) g.drawImage(e.el, 0, 0, W, H); else { g.fillStyle = css(L.skin); g.fillRect(0, 0, W, H); }
  g.save(); g.scale(W / 64, H / 80);
  const w = 64, h = 80, cx = w / 2, eyeY = h * 0.47, gap = w * 0.17, my = h * 0.79, b = st.blood || 0;
  if (st.drunk > 0.3) for (const s of [-1, 1]) { const rg = g.createRadialGradient(cx + s * w * 0.22, h * 0.64, 0, cx + s * w * 0.22, h * 0.64, w * 0.14); rg.addColorStop(0, `rgba(200,60,50,${0.3 * st.drunk})`); rg.addColorStop(1, 'rgba(200,60,50,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); }
  if (st.ko) { g.strokeStyle = '#1a0a05'; g.lineWidth = 2; for (const s of [-1, 1]) { const ex = cx + s * gap; g.beginPath(); g.moveTo(ex - 4, eyeY - 3); g.lineTo(ex + 4, eyeY + 3); g.moveTo(ex + 4, eyeY - 3); g.lineTo(ex - 4, eyeY + 3); g.stroke(); } }
  if (st.blackEye) { const s = st.blackEye > 0 ? 1 : -1, rg = g.createRadialGradient(cx + s * gap, eyeY, 1, cx + s * gap, eyeY, w * 0.13); rg.addColorStop(0, 'rgba(70,20,70,0.7)'); rg.addColorStop(1, 'rgba(70,20,70,0)'); g.fillStyle = rg; g.fillRect(0, 0, w, h); }
  if (b > 0.15) { g.fillStyle = '#9a0c0c'; for (let i = 0; i < Math.round(1 + b * 3); i++) g.fillRect(cx - 3 + i * 2, eyeY + h * 0.19, 2, h * (0.06 + b * 0.2)); }
  if (b > 0.45) { g.fillStyle = '#b01010'; g.fillRect(cx + gap - 2, eyeY - 10, 6, 2); g.fillRect(cx + gap, eyeY - 8, 2, h * 0.12 * b); }
  if (st.ouch > 0.3) { g.fillStyle = 'rgba(40,8,5,.8)'; g.fillRect(cx - 4, my - 1, 8, 4); }
  g.restore();
}

function hatGroup(color, style = 'stetson') {
  const hm = facetMat(color, { edge: 0.45, hi: 0.18, seed: 5 }), band = facetMat(0x2a1a0a, { seed: 6 });
  const g = new THREE.Group(), M = (geo, m, y = 0) => { const o = new THREE.Mesh(geo, m); o.position.y = y; g.add(o); return o; };
  if (style === 'melon') { M(prism(0.15, 0.16, 0.015, 8), hm, 0); M(prism(0.11, 0.115, 0.12, 8, 1.1), hm, 0.065); M(prism(0.09, 0.11, 0.04, 8), hm, 0.14); M(prism(0.117, 0.117, 0.025, 8, 1.1), band, 0.02); }
  else if (style === 'sombrero') { M(prism(0.33, 0.35, 0.02, 10), hm, 0); const rim = M(prism(0.35, 0.33, 0.05, 10), hm, 0.03); rim.scale.y = 0.6; M(prism(0.07, 0.11, 0.2, 8), hm, 0.11); M(prism(0.113, 0.113, 0.03, 8), band, 0.03); }
  else if (style === 'plat') { M(prism(0.19, 0.2, 0.016, 8), hm, 0); M(prism(0.11, 0.115, 0.09, 8), hm, 0.05); M(prism(0.117, 0.117, 0.028, 8), band, 0.022); }
  else { M(prism(0.205, 0.215, 0.018, 8), hm, 0); M(prism(0.085, 0.115, 0.14, 6, 1.15), hm, 0.075); const dent = M(block(0.03, 0.02, 0.17), band, 0.145); void dent; M(prism(0.117, 0.117, 0.03, 6, 1.15), band, 0.025); }
  for (const m of g.children) m.castShadow = true;
  return g;
}

// Tête en bloc : avant (visage peint, projeté), côtés/arrière (peau + cheveux), dessus (cheveux)
function headGeoms() {
  const g = new THREE.CylinderGeometry(0.098, 0.088, 0.25, 8, 1); g.rotateY(Math.PI / 8); g.scale(1.0, 1, 1.12);
  // menton un peu en avant, front légèrement penché : on déforme les sommets
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); if (z > 0.05 && y < 0) p.setZ(i, z + 0.012); if (y > 0 && z > 0.05) p.setZ(i, z - 0.012); }
  const ng = g.toNonIndexed(); const pos = ng.attributes.position;
  const parts = { front: [], side: [], top: [] }, N = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) { triN(pos, i, N); const k = N.y > 0.8 ? 'top' : N.z > 0.3 ? 'front' : 'side'; for (let j = 0; j < 3; j++) parts[k].push(pos.getX(i + j), pos.getY(i + j), pos.getZ(i + j)); }
  const mk = (arr) => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); return b; };
  const front = mk(parts.front), side = facetUV(mk(parts.side)), top = facetUV(mk(parts.top));
  // visage : projection plane depuis l'avant (il "enveloppe" les joues comme les vieux jeux)
  const fp = front.attributes.position, uv = new Float32Array(fp.count * 2);
  for (let i = 0; i < fp.count; i++) { uv[i * 2] = fp.getX(i) / 0.21 + 0.5; uv[i * 2 + 1] = (fp.getY(i) + 0.125) / 0.25; }
  front.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); front.computeVertexNormals(); side.computeVertexNormals(); top.computeVertexNormals();
  return { front, side, top };
}
let HEADG = null;

// Construit le visuel d'un perso : un groupe par corps physique
export function buildHumanParts(h) {
  const L = h.look || (h.look = makeLook(h));
  HEADG ||= headGeoms();
  const skin = facetMat(L.skin, { edge: 0.55, hi: 0.2, seed: L.seed });
  const stripes = L.stripes ? (g, w, hh) => { g.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < w; i += 6) g.fillRect(i, 0, 2, hh); g.fillStyle = 'rgba(0,0,0,0.15)'; for (let i = 3; i < w; i += 6) g.fillRect(i, 0, 1, hh); } : null;
  const plaid = L.plaid ? (g, w, hh) => { g.fillStyle = 'rgba(0,0,0,0.22)'; for (let i = 0; i < w; i += 8) { g.fillRect(i, 0, 3, hh); g.fillRect(0, i, w, 3); } g.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 4; i < w; i += 8) g.fillRect(i, 0, 1, hh); } : null;
  const shirt = facetMat(L.shirt, { edge: 0.5, hi: 0.2, noise: 0.1, seed: L.seed + 1, pattern: plaid || stripes });
  const pants = facetMat(L.pants, { edge: 0.5, hi: 0.15, noise: 0.14, seed: L.seed + 2, pattern: L.bottom === 'jean' ? (g, w, hh) => { g.fillStyle = 'rgba(255,255,255,0.1)'; for (let i = 0; i < 60; i++) g.fillRect((i * 37) % w, (i * 23) % hh, 1, 2); g.fillStyle = 'rgba(230,180,90,0.55)'; g.fillRect(Math.floor(w * 0.5), 0, 1, hh); } : null });
  const boots = facetMat(L.boots, { edge: 0.6, hi: 0.35, noise: 0.05, rough: 0.6, seed: L.seed + 3 });
  const vest = L.vest !== null ? facetMat(L.vest, { edge: 0.6, hi: 0.15, seed: L.seed + 4 }) : null;
  const hairM = facetMat(L.bald ? L.skin : L.hair, { edge: 0.4, hi: 0.1, noise: 0.25, seed: L.seed + 5 });
  const sideMat = facetMat(L.skin, { edge: 0.55, hi: 0.15, seed: L.seed + 6, pattern: L.bald ? null : (g, w, hh) => { g.fillStyle = css(L.hair); g.fillRect(0, 0, w, hh * 0.42); for (let x = 0; x < w; x += 2) g.fillRect(x, hh * 0.42, 2, (x * 7) % 3); } });
  // visage photo : texture plus fine (128 x 160), redessinée quand l'image est décodée
  const faceTex = L.photo ? canvasTex(FACE_W, FACE_H, (g, w, hh) => drawFace(g, w, hh, L), { pixel: false }) : canvasTex(64, 80, (g, w, hh) => drawFace(g, w, hh, L));
  if (L.photo) faceImage(L.photo, () => { drawFace(faceTex.userData.g, FACE_W, FACE_H, L); faceTex.needsUpdate = true; });
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, flatShading: true, roughness: 0.85 });
  const fistLines = (g, w, hh) => { g.fillStyle = 'rgba(60,25,10,0.45)'; for (let i = 1; i < 4; i++) g.fillRect(Math.round(i * w / 4), 0, 1, hh); g.fillStyle = 'rgba(60,25,10,0.35)'; for (let i = 0; i < 4; i++) g.fillRect(Math.round((i + 0.3) * w / 4), hh * 0.15, 2, 2); };
  const fingers = facetMat(L.skin, { edge: 0.6, hi: 0.2, seed: L.seed + 7, pattern: fistLines });
  const belt = facetMat(0x2a1a0e, { seed: 11 }), gold = facetMat(0xd0a040, { rough: 0.35, metal: 0.6, hi: 0.5, seed: 12 });
  const out = {}, mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o; };
  // bassin : jean + ceinture + boucle
  out.trunk = [mesh(block(0.33, 0.23, 0.22), pants), mesh(block(0.34, 0.05, 0.23), belt, 0, 0.09, 0), mesh(block(0.06, 0.045, 0.02), gold, 0, 0.09, 0.118)];
  // buste : prisme évasé vers les épaules, chemise, gilet, col, cou
  const torso = [mesh(prism(0.215, 0.165, 0.5, 6, 0.62), shirt)];
  if (vest) { for (const s of [-1, 1]) { const v = mesh(block(0.15, 0.36, 0.03), vest, s * 0.085, -0.05, 0.095); v.rotation.y = -s * 0.25; torso.push(v); } const vb = mesh(prism(0.205, 0.17, 0.36, 6, 0.64), vest, 0, -0.05, -0.01); vb.scale.set(1.01, 1, 1.0); torso.push(vb); }
  if (L.jacket != null) { const jk = facetMat(L.jacket, { edge: 0.6, hi: 0.15, seed: L.seed + 8 }); const jb = mesh(prism(0.225, 0.2, 0.62, 6, 0.64), jk, 0, -0.08, -0.01); torso.push(jb); for (const s of [-1, 1]) { const lap = mesh(block(0.07, 0.3, 0.02), jk, s * 0.075, 0.02, 0.118); lap.rotation.z = s * 0.2; torso.push(lap); } }
  if (L.poncho != null) { const pm = facetMat(L.poncho, { edge: 0.6, hi: 0.12, seed: L.seed + 9, pattern: (g, w, hh) => { g.fillStyle = 'rgba(255,240,200,0.45)'; for (let y = 6; y < hh; y += 14) g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 10; y < hh; y += 14) g.fillRect(0, y, w, 2); } }); const po = mesh(prism(0.2, 0.33, 0.34, 8), pm, 0, 0.04, 0); torso.push(po); }
  torso.push(mesh(prism(0.075, 0.09, 0.06, 6), shirt, 0, 0.255, 0), mesh(prism(0.045, 0.05, 0.1, 6), skin, 0, 0.29, 0));
  if (L.bandana != null) { const bm = facetMat(L.bandana, { edge: 0.5, hi: 0.15, seed: L.seed + 10 }); torso.push(mesh(prism(0.085, 0.095, 0.05, 6), bm, 0, 0.27, 0)); const tri = mesh(new THREE.ConeGeometry(0.06, 0.09, 3), bm, 0, 0.21, 0.08); tri.rotation.x = Math.PI; tri.geometry = facetUV(tri.geometry); torso.push(tri); }
  out.chest = torso;
  // tête
  const head = [new THREE.Mesh(HEADG.front, faceMat), new THREE.Mesh(HEADG.side, sideMat), new THREE.Mesh(HEADG.top, hairM)];
  for (const s of [-1, 1]) head.push(mesh(block(0.025, 0.06, 0.04), skin, s * 0.1, 0.0, -0.005));
  if (!L.photo) { const nose = mesh(new THREE.ConeGeometry(0.024 * L.nose, 0.055, 3), skin, 0, -0.005, 0.125); nose.rotation.x = Math.PI / 2 + 0.35; nose.geometry = facetUV(nose.geometry); head.push(nose); }
  for (const m of head) m.castShadow = true;
  out.head = head;
  // bras : manche de chemise ; avant-bras : manche retroussée + peau ; poing en bloc (doigts repliés, pouce)
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    out['uarm' + side] = [mesh(prism(0.075, 0.062, 0.4, 6), shirt)];
    out['farm' + side] = [mesh(prism(0.052, 0.045, 0.3, 6), skin, 0, 0.0, 0), mesh(prism(0.066, 0.062, 0.09, 6), shirt, 0, 0.12, 0),
      mesh(block(0.1, 0.1, 0.11), skin, 0, -0.2, -0.005), mesh(block(0.105, 0.06, 0.1), fingers, 0, -0.262, 0.012), mesh(block(0.035, 0.07, 0.04), skin, -s * 0.0, -0.215, 0.063)];
    out['farm' + side].fist = out['farm' + side].slice(2);
    out['thigh' + side] = [mesh(prism(0.085, 0.07, 0.42, 6), pants)];
    if (L.bottom === 'chaps') out['thigh' + side].push(mesh(prism(0.092, 0.078, 0.4, 6), facetMat(0x6a4426, { edge: 0.6, hi: 0.2, seed: L.seed + 11, pattern: (g, w, hh) => { g.fillStyle = 'rgba(255,230,180,0.3)'; for (let y = 2; y < hh; y += 5) g.fillRect(s > 0 ? w - 3 : 0, y, 3, 2); } }), s * 0.012, 0, 0));
    out['shin' + side] = [mesh(prism(0.068, 0.058, 0.2, 6), pants, 0, 0.1, 0), mesh(prism(0.072, 0.066, 0.22, 6), boots, 0, -0.08, 0)];
    out['foot' + side] = [mesh(block(0.11, 0.075, 0.25), boots, 0, 0.005, 0.03), mesh(block(0.1, 0.035, 0.06), boots, 0, -0.035, -0.07)];
  }
  return { out, faceTex, hat: h.hat !== undefined ? hatGroup(L.hatColor ?? h.hat, L.hatStyle) : null, look: L };
}

// ---------- Décor ----------
export function plankTex(base, n = 8, res = 64, vertical = false, seed = 1) {
  return canvasTex(res, res, (g, w, h) => {
    const r = rngOf(seed);
    for (let i = 0; i < n; i++) {
      const k = 0.78 + r() * 0.34, c = new THREE.Color(base).multiplyScalar(k), x = vertical ? i * w / n : 0, y = vertical ? 0 : i * h / n, W = vertical ? w / n : w, H = vertical ? h : h / n;
      airbrush(g, w, h, c.getHex(), { edge: 0.35, hi: 0.08, noise: 0.12, seed: seed * 31 + i, x: Math.floor(x), y: Math.floor(y), W: Math.ceil(W), H: Math.ceil(H) });
      g.fillStyle = 'rgba(0,0,0,0.55)'; if (vertical) g.fillRect(Math.floor(x), 0, 1, h); else g.fillRect(0, Math.floor(y), w, 1);
      g.fillStyle = 'rgba(0,0,0,0.4)'; const o = Math.floor(r() * (vertical ? h : w)); if (vertical) g.fillRect(Math.floor(x), o, Math.ceil(W), 1); else g.fillRect(o, Math.floor(y), 1, Math.ceil(H));
      g.fillStyle = 'rgba(30,15,5,0.45)'; const nx = Math.floor(r() * (vertical ? W : w)), ny = Math.floor(r() * (vertical ? h : H)); g.fillRect(Math.floor(x) + (vertical ? nx : 0) + (vertical ? 0 : nx), Math.floor(y) + ny, 2, 2);
    }
  });
}
// mur : lambris en bas, cimaise, papier peint damassé, bande à hauteur de l'étage, papier peint, corniche
export function wallTex(seed = 1, H = 5.2) {
  return canvasTex(64, 128, (g, w, h) => {
    const r = rngOf(seed), y = (m) => Math.round(h - m / H * h);
    // papier peint vert sombre, motif damassé en pixels
    g.fillStyle = '#2c3a26'; g.fillRect(0, 0, w, h);
    for (let yy = 0; yy < h; yy += 16) for (let xx = (yy / 16) % 2 ? 8 : 0; xx < w; xx += 16) {
      g.fillStyle = '#3e4f30'; g.fillRect(xx + 3, yy + 2, 2, 8); g.fillRect(xx + 1, yy + 4, 6, 2); g.fillRect(xx + 2, yy + 1, 4, 1); g.fillRect(xx + 2, yy + 9, 4, 1);
      g.fillStyle = '#5a5a2a'; g.fillRect(xx + 3, yy + 5, 2, 1);
    }
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.18})`; g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1); }
    // lambris (bas, 1 m) : panneaux en relief
    const lb = y(1.0); g.fillStyle = '#4a2a14'; g.fillRect(0, lb, w, h - lb);
    for (let xx = 0; xx < w; xx += 16) { airbrush(g, w, h, 0x5a3418, { edge: 0.5, hi: 0.12, noise: 0.1, seed: xx + 3, x: xx + 2, y: lb + 3, W: 12, H: h - lb - 6 }); }
    g.fillStyle = '#2a1608'; g.fillRect(0, lb - 2, w, 3); g.fillStyle = '#6a4220'; g.fillRect(0, lb - 3, w, 1);
    // bandeau à la hauteur du plancher de l'étage + bas de l'étage lambrissé
    const fb = y(2.62), fl = y(3.4); g.fillStyle = '#4a2a14'; g.fillRect(0, fl, w, fb - fl);
    for (let xx = 0; xx < w; xx += 16) airbrush(g, w, h, 0x5a3418, { edge: 0.5, hi: 0.1, noise: 0.1, seed: xx + 9, x: xx + 2, y: fl + 2, W: 12, H: fb - fl - 4 });
    g.fillStyle = '#2a1608'; g.fillRect(0, fb, w, 3); g.fillRect(0, fl - 1, w, 2);
    // corniche
    g.fillStyle = '#3a2010'; g.fillRect(0, 0, w, 3); g.fillStyle = '#6a4220'; g.fillRect(0, 3, w, 1);
  });
}
// rideau de scène (velours rouge plissé, low poly)
export function curtainGeom(w, h, folds = 9, depth = 0.12) {
  const g = new THREE.PlaneGeometry(w, h, folds * 2, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), k = Math.round((x + w / 2) / (w / (folds * 2))); p.setZ(i, (k % 2) * depth); }
  return facetUV(g);
}
// étoile de BD (bulle d'onomatopée)
export function starburst(g, cx, cy, R, r, n, rng) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 + rng() * 0.15, rr = (i % 2 ? r : R) * (0.85 + rng() * 0.3); const x = cx + Math.cos(a) * rr * 1.25, y = cy + Math.sin(a) * rr; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.closePath();
}
export { css, shade, mix, hexA };
