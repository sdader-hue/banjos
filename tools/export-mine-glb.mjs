// Exporte le terrain du Train de la mine en .glb (mètres, Y vers le haut, comme dans le jeu) :
//   chaussee   : la piste (terre battue), couleurs par sommet
//   talus      : les bords qui remontent de chaque côté
//   axe_piste  : la ligne centrale du tracé (repère, sens de la descente)
//   obstacles  : rochers, tonneaux, caisses, bottes de paille (positions du jeu)
//   decor      : poteaux, sapins, rochers des talus, portiques (indicatif)
//   reperes    : départ et arrivée
// Usage : node tools/export-mine-glb.mjs [sortie.glb]
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const out = process.argv[2] || 'train-de-la-mine-terrain.glb';
const sim = new Sim(R, { arena: 'mine' }), T = sim.track, RB = sim.ribbon;

// ---------- petit écrivain glTF binaire ----------
const bin = [], views = [], accessors = [], meshes = [], nodes = [], materials = [{ name: 'couleurs_sommets', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }];
let off = 0;
function addView(typed, target) { const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), pad = (4 - (b.length % 4)) % 4; bin.push(b, Buffer.alloc(pad)); views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); off += b.length + pad; return views.length - 1; }
function addAcc(typed, type, comp, target, minmax) { const v = addView(typed, target), n = typed.length / ({ SCALAR: 1, VEC3: 3, VEC4: 4 })[type]; const a = { bufferView: v, componentType: comp, count: n, type };
  if (minmax) { const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < typed.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], typed[i + k]); mx[k] = Math.max(mx[k], typed[i + k]); } a.min = mn; a.max = mx; }
  accessors.push(a); return accessors.length - 1; }
// maillage à facettes (sommets non partagés, normales plates), couleur par sommet
function addMesh(name, P, C, I, mode = 4) {
  let pos = P, col = C, idx = I, nor = null;
  if (mode === 4) { const np = [], nc = [], nn = [];
    for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const k of [a, b, c]) { np.push(P[k], P[k + 1], P[k + 2]); nc.push(C[k], C[k + 1], C[k + 2]); nn.push(nx, ny, nz); } }
    pos = new Float32Array(np); col = new Float32Array(nc); nor = new Float32Array(nn); idx = null; }
  const attributes = { POSITION: addAcc(new Float32Array(pos), 'VEC3', 5126, 34962, true), COLOR_0: addAcc(new Float32Array(col), 'VEC3', 5126, 34962) };
  if (nor) attributes.NORMAL = addAcc(nor, 'VEC3', 5126, 34962);
  const prim = { attributes, mode, material: 0 }; if (idx) prim.indices = addAcc(new Uint32Array(idx), 'SCALAR', 5125, 34963);
  meshes.push({ name, primitives: [prim] }); return meshes.length - 1;
}
const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map((c) => c ** 2.2);   // (sRGB -> linéaire)
// formes simples (repère local) : boîte, cylindre (axe Y), cône
function shape(kind, size, color) {
  const P = [], I = [], c = rgb(color);
  if (kind === 'box') { const [x, y, z] = size; const v = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]]; for (const p of v) P.push(...p);
    I.push(0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5); }
  else { const n = 10, h = kind === 'cone' ? size[1] / 2 : size[0], r = kind === 'cone' ? size[0] : size[1];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; P.push(Math.cos(a) * r, -h, Math.sin(a) * r); P.push(kind === 'cone' ? 0 : Math.cos(a) * r, h, kind === 'cone' ? 0 : Math.sin(a) * r); }
    const b0 = P.length / 3; P.push(0, -h, 0, 0, h, 0);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = 2 * i, b = 2 * j; I.push(a, a + 1, b + 1, a, b + 1, b, b0, a, b, b0 + 1, b + 1, a + 1); } }
  const C = []; for (let i = 0; i < P.length / 3; i++) C.push(...c);
  return { P: new Float32Array(P), C: new Float32Array(C), I };
}
const cache = new Map();
function shapeMesh(kind, size, color) { const k = `${kind}|${size.map((v) => v.toFixed(3)).join(',')}|${color}`; if (!cache.has(k)) { const s = shape(kind, size, color); cache.set(k, addMesh(kind, s.P, s.C, s.I)); } return cache.get(k); }
const group = (name, children) => { nodes.push({ name, children }); return nodes.length - 1; };
const leaf = (name, mesh, t, q) => { nodes.push({ name, mesh, translation: t, ...(q ? { rotation: q } : {}) }); return nodes.length - 1; };

// ---------- sol : chaussée et talus (un triangle va au talus si l'un de ses sommets est sur le talus) ----------
const P = RB.pos, K = RB.kind, cols = RB.cols, col = new Float32Array(P.length);
for (let k = 0; k < P.length / 3; k++) { const j = k % cols, row = (k / cols) | 0, n = 0.9 + 0.2 * (((row * 73856093) ^ (j * 19349663)) % 97) / 97;
  const base = K[k] ? (Math.abs(j - (cols - 1) / 2) > 10 ? 0x8a8070 : 0x6a7d42) : (Math.abs(Math.abs(j - (cols - 1) / 2) - 2) < 0.6 ? 0x8a6e4c : 0xa88a62); const c = rgb(base); col.set([c[0] * n, c[1] * n, c[2] * n], k * 3); }
const road = [], bank = []; for (let t = 0; t < RB.idx.length; t += 3) { const a = RB.idx[t], b = RB.idx[t + 1], c = RB.idx[t + 2]; ((K[a] || K[b] || K[c]) ? bank : road).push(a, b, c); }
const gSol = group('sol', [leaf('chaussee', addMesh('chaussee', P, col, road), [0, 0, 0]), leaf('talus', addMesh('talus', P, col, bank), [0, 0, 0])]);
// ---------- axe de la piste (ligne) ----------
{ const L = [], C = [], I = []; for (let s = 0; s <= T.L; s += 2) { const A = T.at(s); L.push(A.x, T.roadY(s, 0) + 0.05, A.z); C.push(1, 0.2, 0.1); if (s) I.push(L.length / 3 - 2, L.length / 3 - 1); }
  nodes.push({ name: 'axe_piste', mesh: addMesh('axe_piste', new Float32Array(L), new Float32Array(C), I, 1) }); }
const gAxe = nodes.length - 1;
// ---------- obstacles et décor ----------
const obs = [], cnt = {}; const num = (k) => String((cnt[k] = (cnt[k] || 0) + 1)).padStart(2, '0');
for (const o of [...sim.props, ...sim.statics]) { if (!o.cols || !['rocher', 'tonneau', 'caisse', 'paille'].includes(o.kind)) continue; const t = o.rb.translation(), q = o.rb.rotation();
  const nm = `${o.kind}_${num(o.kind)}`; const kids = o.cols.map((c, i) => { const off = c.off || [0, 0, 0]; return leaf(`${nm}_forme${i + 1}`, shapeMesh(c.shape === 'cyl' ? 'cyl' : 'box', c.size, c.color ?? 0x888888), off); });
  nodes.push({ name: nm, extras: { mobile: !o.fixed, masse: o.mass }, children: kids, translation: [t.x, t.y, t.z], rotation: [q.x, q.y, q.z, q.w] }); obs.push(nodes.length - 1); }
const dec = [];
for (const d of sim.decor || []) { if (d.kind === 'sign' || !d.shape) continue; const q = d.rot ? (() => { const e = d.rot; const qx = M.qaxis(1, 0, 0, e[0]), qy = M.qaxis(0, 1, 0, e[1]), qz = M.qaxis(0, 0, 1, e[2]); const r = M.qmul(M.qmul(qx, qy), qz); return [r.x, r.y, r.z, r.w]; })() : null;
  { const k = d.shape === 'cone' ? 'decor_sapin' : d.shape === 'cyl' ? 'decor_tronc' : 'decor_bloc'; dec.push(leaf(`${k}_${num(k)}`, shapeMesh(d.shape, d.size, d.color ?? 0x888888), d.pos, q)); } }
const rep = [];
for (const [name, s] of [['depart', T.startS], ['arrivee', T.finishS]]) { const A = T.at(s); rep.push(leaf(name, shapeMesh('box', [A.w / 2, 0.02, 0.15], name === 'depart' ? 0x30a040 : 0xd03020), [A.x, T.roadY(s, 0) + 0.03, A.z], (() => { const r = M.qaxis(0, 1, 0, Math.atan2(A.tx, A.tz)); return [r.x, r.y, r.z, r.w]; })())); }
// tremplins : simples repères (la bosse fait partie de la chaussée)
for (const [i, B] of T.BUMPS.entries()) { const A = T.at(B.s); nodes.push({ name: `tremplin_${i + 1}`, translation: [A.x, T.roadY(B.s, 0), A.z], extras: { hauteur: B.h, abscisse: B.s } }); rep.push(nodes.length - 1); }
const root = group('train_de_la_mine', [gSol, gAxe, group('obstacles', obs), group('decor', dec), group('reperes', rep)]);

const json = { asset: { version: '2.0', generator: 'BANJOS - Train de la mine' }, scene: 0, scenes: [{ name: 'Train de la mine', nodes: [root] }], nodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: off }] };
const jb = Buffer.from(JSON.stringify(json)), jpad = Buffer.alloc((4 - (jb.length % 4)) % 4, 0x20), bb = Buffer.concat(bin);
const total = 12 + 8 + jb.length + jpad.length + 8 + bb.length, h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(total, 8);
const c0 = Buffer.alloc(8); c0.writeUInt32LE(jb.length + jpad.length, 0); c0.writeUInt32LE(0x4e4f534a, 4);
const c1 = Buffer.alloc(8); c1.writeUInt32LE(bb.length, 0); c1.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(out, Buffer.concat([h, c0, jb, jpad, c1, bb]));
console.log(out, (total / 1024).toFixed(0), 'Ko ·', road.length / 3, 'triangles de chaussée,', bank.length / 3, 'de talus ·', obs.length, 'obstacles ·', dec.length, 'éléments de décor ·', meshes.length, 'maillages');
