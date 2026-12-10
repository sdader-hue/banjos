// LA CARTE DU DÉSERT (scène Blender « Desert_Map », exportée par tools/desert) : terrain de 1 km × 1 km, trois chemins
// (tracés possibles de la Diligence infernale, tirés au sort à chaque manche, dans un sens ou dans l'autre) et la voie ferrée
// (ponts, tunnels) du Train fou.
// - desertY(x, z) : altitude du terrain (bilinéaire sur la grille de 2,5 m)
// - Route : un tracé paramétré par l'abscisse curviligne s (m) : point, tangente, normale, demi-largeur, projection
// - buildDesert(sim) : l'arène 'desert' (sol physique, voie ferrée et ses ouvrages, flore, bâtiments isolés)
import * as M from './math.js';
import { GROUP, groups } from './config.js';
import { DESERT_GRID, DESERT_H64, DESERT_PATHS, DESERT_TRACK } from './desertdata.js';

const G = DESERT_GRID, N = G.N;
// hauteurs (cm → m), rangée i = z, colonne j = x
export const DESERT_H = (() => { const bin = atob(DESERT_H64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const u16 = new Uint16Array(u8.buffer), H = new Float32Array(u16.length); for (let i = 0; i < u16.length; i++) H[i] = u16[i] / 100; return H; })();
export function desertY(x, z) {
  const fj = (x - G.x0) / G.step, fi = (z - G.z0) / G.step, j = M.clamp(Math.floor(fj), 0, N - 2), i = M.clamp(Math.floor(fi), 0, N - 2), u = M.clamp(fj - j, 0, 1), v = M.clamp(fi - i, 0, 1);
  const a = DESERT_H[i * N + j], b = DESERT_H[i * N + j + 1], c = DESERT_H[(i + 1) * N + j], d = DESERT_H[(i + 1) * N + j + 1];
  // (même découpage en triangles que le maillage physique : a-d-b / b-d-e)
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
export const DESERT_SIZE = { x0: G.x0, x1: G.x0 + (N - 1) * G.step, z0: G.z0, z1: G.z0 + (N - 1) * G.step };

// ---------- tracés ----------
export class Route {
  // pts : [[x, y, z], …] à peu près tous les 2 m
  constructor(pts, name = '') {
    this.name = name; this.p = pts.map(([x, y, z]) => ({ x, y, z })); const n = this.p.length;
    this.cum = new Float32Array(n); for (let k = 1; k < n; k++) this.cum[k] = this.cum[k - 1] + Math.hypot(this.p[k].x - this.p[k - 1].x, this.p[k].z - this.p[k - 1].z);
    this.L = this.cum[n - 1];
    // tangente lissée (sur ±3 points) et normale vers la droite (n = (t.z, −t.x), comme rt dans la diligence)
    this.t = this.p.map((_, k) => { const a = this.p[Math.max(0, k - 3)], b = this.p[Math.min(n - 1, k + 3)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1; return { x: dx / l, z: dz / l }; });
    // demi-largeur praticable : là où le terrain reste plat de part et d'autre (chemin aplani dans Blender), lissée, 4 à 9 m
    const w = this.p.map((q, k) => { const t = this.t[k], nx = t.z, nz = -t.x, y0 = desertY(q.x, q.z); let d = 1; for (; d < 9; d += 0.5) if (Math.abs(desertY(q.x + nx * d, q.z + nz * d) - y0) > 0.6 || Math.abs(desertY(q.x - nx * d, q.z - nz * d) - y0) > 0.6) break; return d; });
    this.w = w.map((_, k) => { let s = 0, c = 0; for (let i = Math.max(0, k - 6); i <= Math.min(n - 1, k + 6); i++) { s += w[i]; c++; } return M.clamp(s / c, 4, 9); });
  }
  idx(s) { s = M.clamp(s, 0, this.L); let lo = 0, hi = this.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.cum[m] <= s) lo = m; else hi = m; } const d = this.cum[hi] - this.cum[lo]; return [lo, d > 0 ? (s - this.cum[lo]) / d : 0]; }
  at(s) { const [k, f] = this.idx(s), a = this.p[k], b = this.p[Math.min(k + 1, this.p.length - 1)], ta = this.t[k], tb = this.t[Math.min(k + 1, this.t.length - 1)];
    let tx = ta.x + (tb.x - ta.x) * f, tz = ta.z + (tb.z - ta.z) * f; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, tx, tz, nx: tz, nz: -tx, yaw: Math.atan2(tx, tz) }; }
  // point à l'abscisse s, décalé de lat mètres vers la droite ; y = sol
  pt(s, lat = 0) { const a = this.at(s), x = a.x + a.nx * lat, z = a.z + a.nz * lat; return { x, y: desertY(x, z), z }; }
  W(s) { const [k, f] = this.idx(s); return this.w[k] + (this.w[Math.min(k + 1, this.w.length - 1)] - this.w[k]) * f; }
  y(s) { return this.at(s).y; }
  grade(s) { return (this.y(s + 3) - this.y(s - 3)) / 6; }
  yaw(s) { return this.at(s).yaw; }
  // projection : abscisse et écart latéral (droite > 0) du point (x, z) ; hint = abscisse approximative (recherche locale)
  proj(x, z, hint) {
    const n = this.p.length; let k0 = 0, k1 = n - 2;
    if (hint != null) { const [k] = this.idx(hint); k0 = Math.max(0, k - 40); k1 = Math.min(n - 2, k + 40); }
    let best = 1e18, bs = 0, bl = 0;
    for (let k = k0; k <= k1; k++) { const a = this.p[k], b = this.p[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, t = M.clamp(((x - a.x) * dx + (z - a.z) * dz) / L2, 0, 1), px = a.x + dx * t, pz = a.z + dz * t, d = (x - px) ** 2 + (z - pz) ** 2;
      if (d < best) { best = d; bs = this.cum[k] + (this.cum[k + 1] - this.cum[k]) * t; const L = Math.sqrt(L2); bl = ((x - px) * dz - (z - pz) * dx) / L; } }
    // (bl : produit vectoriel → positif à droite de la tangente (n = (t.z, −t.x)))
    return { s: bs, lat: bl, d: Math.sqrt(best) };
  }
}
const pathPts = (flat) => { const a = []; for (let i = 0; i < flat.length; i += 3) a.push([flat[i], flat[i + 1], flat[i + 2]]); return a; };
export const DESERT_ROUTES = DESERT_PATHS.map((p) => p.name);
// tracé de la diligence : chemin k, éventuellement parcouru à l'envers
export function desertRoute(k, rev) { const P = DESERT_PATHS[k % DESERT_PATHS.length], pts = pathPts(P.pts).map(([x, , z]) => [x, desertY(x, z), z]); if (rev) pts.reverse(); return new Route(pts, P.name + (rev ? ' (retour)' : '')); }
// la voie ferrée : points (x, y rail, z) + altitude du terrain au-dessus / au-dessous (tunnels, ponts)
export const RAIL = (() => { const T = DESERT_TRACK, pts = [], gy = []; for (let i = 0; i < T.length; i += 4) { pts.push([T[i], T[i + 1], T[i + 2]]); gy.push(T[i + 3]); }
  const R = new Route(pts, 'Tracé locomotive'); R.ground = gy;
  // portions : tunnel (le terrain passe au-dessus du gabarit), pont (le sol est à plus de 3 m sous les rails), sol
  const segs = []; let cur = null;
  gy.forEach((g, k) => { const y = pts[k][1], kind = g > y + 6 ? 'tunnel' : g < y - 3 ? 'pont' : 'sol'; if (!cur || cur.kind !== kind) { cur = { kind, s0: R.cum[k], s1: R.cum[k] }; segs.push(cur); } cur.s1 = R.cum[k]; });
  // (les petits morceaux de moins de 6 m sont fondus dans leurs voisins : pas de tunnel de 2 m)
  const merged = []; for (const s of segs) { if (merged.length && (s.s1 - s.s0 < 6)) { merged[merged.length - 1].s1 = s.s1; continue; } if (merged.length && merged[merged.length - 1].kind === s.kind) { merged[merged.length - 1].s1 = s.s1; continue; } merged.push({ ...s }); }
  R.segs = merged; R.kindAt = (s) => (merged.find((q) => s >= q.s0 && s <= q.s1) || merged[merged.length - 1]).kind;
  return R; })();

// ---------- l'arène ----------
const rng0 = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
// masque « près d'un chemin ou de la voie » (cases de 5 m) : on n'y plante rien
const MASK = (() => { const C = 5, n = Math.ceil(1000 / C) + 1, m = new Uint8Array(n * n), mark = (x, z, r) => { const ci = Math.round((z - G.z0) / C), cj = Math.round((x - G.x0) / C), k = Math.ceil(r / C); for (let i = ci - k; i <= ci + k; i++) for (let j = cj - k; j <= cj + k; j++) if (i >= 0 && j >= 0 && i < n && j < n) m[i * n + j] = 1; };
  for (const P of DESERT_PATHS) for (let i = 0; i < P.pts.length; i += 3) mark(P.pts[i], P.pts[i + 2], 12);
  for (let i = 0; i < DESERT_TRACK.length; i += 4) mark(DESERT_TRACK[i], DESERT_TRACK[i + 2], 9);
  return (x, z) => { const i = Math.round((z - G.z0) / C), j = Math.round((x - G.x0) / C); return i < 0 || j < 0 || i >= n || j >= n ? 1 : m[i * n + j]; }; })();
export const nearWay = MASK;
// près d'un chemin (pas de la voie) : distance au point de chemin le plus proche < r
const onPath = (x, z, r) => DESERT_PATHS.some((P) => { for (let i = 0; i < P.pts.length; i += 3) if ((P.pts[i] - x) ** 2 + (P.pts[i + 2] - z) ** 2 < r * r) return true; return false; });
const slopeAt = (x, z) => Math.hypot(desertY(x + 1.5, z) - desertY(x - 1.5, z), desertY(x, z + 1.5) - desertY(x, z - 1.5)) / 3;

export function buildDesert(sim) {
  const D = sim.decor, r = rng0(4111), R = sim.R;
  sim.bounds = { x0: DESERT_SIZE.x0 - 5, x1: DESERT_SIZE.x1 + 5, z0: DESERT_SIZE.z0 - 5, z1: DESERT_SIZE.z1 + 5, y0: -40, y1: 260 };
  sim.outdoor = { sky: 0xeab07a, ground: 0xb87048, fog: [140, 520], far: 700, terrainColors: { lane: 0xcf9a62, bank: 0xa8583a, pit: 0xcf9a62 } };
  sim.desert = true; sim.rail = RAIL;
  // sol : la grille de Blender en maillage de collision (même découpage que desertY)
  if (!sim.noTerrainPhysics) {
    const V = new Float32Array(N * N * 3), I = new Uint32Array((N - 1) * (N - 1) * 6);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const k = i * N + j; V[k * 3] = G.x0 + j * G.step; V[k * 3 + 1] = DESERT_H[k]; V[k * 3 + 2] = G.z0 + i * G.step; }
    let q = 0; for (let i = 0; i < N - 1; i++) for (let j = 0; j < N - 1; j++) { const a = i * N + j, b = a + 1, d = a + N, e = d + 1; I[q++] = a; I[q++] = d; I[q++] = b; I[q++] = b; I[q++] = d; I[q++] = e; }
    const rb = sim.world.createRigidBody(R.RigidBodyDesc.fixed());
    const collider = sim.world.createCollider(R.ColliderDesc.trimesh(V, I, R.TriMeshFlags?.FIX_INTERNAL_EDGES ?? 0).setFriction(0.9).setRestitution(0).setCollisionGroups(groups(GROUP.STATIC, 0xffff)), rb);
    sim.statics.push({ rb, collider, size: [500, 1, 500], kind: 'terrain' });
  } else sim.statics.push({ kind: 'terrain' });
  // (rendu : la grille au format du canyon, H[i + j·(nr+1)] avec i = rangée z)
  const H = new Float32Array(N * N); for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) H[i + j * N] = DESERT_H[i * N + j];
  sim.terrain = { nr: N - 1, nc: N - 1, H, x0: G.x0, z0: G.z0, step: G.step, desert: true };
  // la voie ferrée : rails et traverses (au sol et sur les ponts), ponts à chevalets, portails des tunnels
  const T = RAIL, SEG = 8;
  for (let s = 0; s < T.L - 1; s += SEG) { const s1 = Math.min(T.L, s + SEG), a = T.at(s), b = T.at(s1), kind = T.kindAt((s + s1) / 2), len = Math.hypot(b.x - a.x, b.z - a.z), pitch = Math.atan2(b.y - a.y, len);
    if (kind === 'tunnel') continue;
    D.push({ kind: 'railway', pos: [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], yaw: Math.atan2(b.x - a.x, b.z - a.z), pitch, len: len + 0.05 });
    // (pas de palée plantée sur un chemin : au-dessus du fond du canyon, la travée enjambe le chemin d'une seule portée)
    if (kind === 'pont') { const g = Math.min(desertY(a.x, a.z), desertY(b.x, b.z)); D.push({ kind: 'trestle', pos: [a.x, a.y, a.z], yaw: Math.atan2(b.x - a.x, b.z - a.z), h: Math.max(1, a.y - g + 1.5), len: len, pitch, noLegs: onPath(a.x, a.z, 9) }); } }
  for (const sg of T.segs) if (sg.kind === 'tunnel') for (const [s, dir] of [[sg.s0, 1], [sg.s1, -1]]) { const a = T.at(s); D.push({ kind: 'portal', pos: [a.x, a.y, a.z], yaw: a.yaw + (dir > 0 ? 0 : Math.PI) }); }
  // flore et rochers : partout sauf sur les chemins et la voie, plus serrée près des chemins (là où l'on regarde)
  let placed = 0;
  for (let tries = 0; tries < 9000 && placed < 650; tries++) {
    const P = DESERT_PATHS[Math.floor(r() * DESERT_PATHS.length)], k = Math.floor(r() * (P.pts.length / 3)) * 3, a = r() * 6.283, d = 14 + r() * r() * 160;
    const x = P.pts[k] + Math.cos(a) * d, z = P.pts[k + 2] + Math.sin(a) * d;
    if (Math.abs(x) > 495 || Math.abs(z) > 495 || MASK(x, z)) continue;
    const y = desertY(x, z), sl = slopeAt(x, z), q = r(), yaw = r() * 6.28, i = placed;
    if (sl > 0.9) continue;
    if (sl > 0.45) { D.push({ kind: 'rock', pos: [x, y + 0.3, z], size: [1 + r() * 2.5, 0.8 + r() * 1.6, 1 + r() * 2.2], seed: 300 + i, color: r() < 0.5 ? 0xa0583a : 0x8a5034 }); placed++; continue; }
    if (q < 0.26) D.push({ kind: 'cactus', pos: [x, y - 0.1, z], h: 2 + r() * 3, seed: i, yaw });
    else if (q < 0.38) D.push({ kind: 'prickly', pos: [x, y, z], s0: 0.35 + r() * 0.3, seed: i, yaw });
    else if (q < 0.6) D.push({ kind: 'shrub', pos: [x, y, z], size: 0.35 + r() * 0.4, seed: i, yaw });
    else if (q < 0.72) D.push({ kind: 'grass', pos: [x, y, z], size: 0.3 + r() * 0.25, seed: i, yaw });
    else if (q < 0.82) D.push({ kind: 'deadtree', pos: [x, y, z], h: 2.4 + r() * 2.4, seed: i, yaw });
    else if (q < 0.94) D.push({ kind: 'rock', pos: [x, y + 0.2, z], size: [0.6 + r() * 1.4, 0.5 + r(), 0.6 + r() * 1.2], seed: 500 + i, color: 0x9a6040 });
    else if (q < 0.97) D.push({ kind: 'skull', pos: [x, y + 0.02, z], seed: i, yaw });
    else D.push({ kind: 'tumbleweed', pos: [x, y + 0.3, z], seed: i, yaw });
    placed++;
  }
  // bâtiments western isolés et vieille mine, sur des replats près des chemins et de la voie
  const flatSpot = (x, z) => { for (let k = 0; k < 40; k++) { const a = r() * 6.28, d = 16 + r() * 30, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (!MASK(px, pz) && slopeAt(px, pz) < 0.12 && Math.abs(px) < 490 && Math.abs(pz) < 490) return [px, desertY(px, pz), pz]; } return null; };
  const near = (kind, ref, extra = {}) => { const p = flatSpot(ref.x, ref.z); if (!p) return;
    if (kind === 'house') { const w = extra.w / 2, d = extra.d / 2; D.push({ kind, x0: p[0] - w, x1: p[0] + w, z0: p[2] - d, z1: p[2] + d, h: extra.floors > 1 ? 5.6 : 3.2, front: r() < 0.5 ? 1 : -1, seed: Math.floor(r() * 999), base: p[1] }); return; }
    D.push({ kind, pos: p, yaw: r() * 6.28, seed: Math.floor(r() * 999), ...extra }); };
  const along = (P, f) => { const k = Math.floor(f * (P.pts.length / 3 - 1)) * 3; return { x: P.pts[k], z: P.pts[k + 2] }; };
  near('house', along(DESERT_PATHS[1], 0.3), { w: 6, d: 5, floors: 1 }); near('watertower', along(DESERT_PATHS[1], 0.32), { h: 6 }); near('windmill', along(DESERT_PATHS[1], 0.7), { h: 8 });
  near('shack', along(DESERT_PATHS[0], 0.55), { size: [4, 3] }); near('headframe', along(DESERT_PATHS[0], 0.62), { h: 10 }); near('orecart', along(DESERT_PATHS[0], 0.62));
  near('shack', along(DESERT_PATHS[2], 0.5), { size: [5, 3.5] }); near('wagon', along(DESERT_PATHS[2], 0.2)); near('house', { x: T.p[60].x, z: T.p[60].z }, { w: 7, d: 5, floors: 2 });
  near('watertower', { x: T.p[700].x, z: T.p[700].z }, { h: 7 }); near('shack', { x: T.p[400].x, z: T.p[400].z }, { size: [4, 3] });
  // poteaux télégraphiques le long de la voie (hors tunnels et ponts)
  for (let s = 20; s < T.L; s += 42) { if (T.kindAt(s) !== 'sol') continue; const a = T.at(s), x = a.x + a.nx * 4.2, z = a.z + a.nz * 4.2; D.push({ kind: 'pole', pos: [x, desertY(x, z), z], yaw: a.yaw + Math.PI / 2, h: 6 }); }
}
