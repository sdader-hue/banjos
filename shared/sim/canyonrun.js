// DILIGENCE INFERNALE : le grand canyon de la poursuite.
// Une piste principale large et sinueuse (grandes courbes : la diligence garde sa vitesse), des bosses qui font décoller,
// deux étranglements entre les rochers, un ravin franchi par un pont étroit, une corniche au-dessus d'un précipice,
// et deux raccourcis escarpés qui coupent les grandes courbes à travers la falaise (étroits, bosselés, plus courts :
// faits pour les cavaliers). Le terrain est un vrai maillage de collision ; rochers, piliers et arches sont solides ;
// tonneaux, caisses et barrières sont des objets physiques qu'on renverse.
import * as M from './math.js';
import { GROUP, groups } from './config.js';

// (départ reculé à z = −4, sur une ligne droite : avant, la diligence partait à z = 14 en plein dans le premier virage,
//  cap de travers, et filait droit sur la paroi / les premiers rochers)
export const RUN = { start: -4, finish: 548, W: 8.5, x0: -90, x1: 90, z0: -40, z1: 590, step: 2, wallH: 22 };
const sm = (a, b, x) => { const t = M.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bump = (z, c, w) => Math.exp(-(((z - c) / w) ** 2));
// axe de la piste (grandes courbes de 40 m d'amplitude), demi-largeur (deux étranglements), altitude (descente, remontée, ondulations)
// (premier virage étalé sur 70 m au lieu de 40 : on a le temps de prendre ses repères et de lancer l'attelage)
// (ligne droite au départ : la première courbe ne s'installe qu'à partir de z 30, progressivement jusqu'à z 110 — de quoi lancer l'attelage)
export const runX = (z) => 40 * Math.sin(z / 45) * sm(30, 110, z);
export const runW = (z) => RUN.W - 3.8 * bump(z, 157, 9) - 3.8 * bump(z, 512, 9);
export const JUMPS = [{ z: 95, h: 0.9 }, { z: 252, h: 0.8 }, { z: 338, h: 1.0 }, { z: 458, h: 0.9 }];
export const RAVINE = { z: 212, half: 4.5, bridge: 2.5 };   // (bridge : demi-largeur du tablier, = l'axe des poteaux)
export const CLIFF = { z0: 420, z1: 500, side: 1 };
// raccourcis : cordes à travers les grandes courbes (de la piste à la piste), étroits et bosselés
export const SHORTCUTS = [{ z1: 22, z2: 120, half: 3.4 }, { z1: 304, z2: 404, half: 3.4 }].map((s) => ({ ...s, a: { x: runX(s.z1), z: s.z1 }, b: { x: runX(s.z2), z: s.z2 } }));
export function runY(z) {
  let y = 4 * Math.sin(z / 80) + 2 * Math.sin(z / 33) - 10 * sm(160, 240, z) + 7 * sm(380, 440, z);
  // tremplins naturels : montée douce, rebord franc (on décolle)
  for (const J of JUMPS) { if (z > J.z - 10 && z <= J.z) y += J.h * sm(J.z - 10, J.z, z); else if (z > J.z && z < J.z + 7) y += J.h * (1 - sm(J.z, J.z + 7, z)); }   /* (bosses arrondies des deux côtés : on décolle un peu, on ne se plante pas le nez dans le pied de la bosse) */   // (rebord assez franc pour décoller, assez doux pour retomber sur ses roues)
  return y;
}
const noise = (x, z) => Math.sin(x * 0.31 + z * 0.17) * Math.sin(z * 0.23 - x * 0.11) + 0.5 * Math.sin(x * 0.9 + z * 0.7);
function segInfo(p, s) { const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, L2 = dx * dx + dz * dz, t = M.clamp(((p.x - s.a.x) * dx + (p.z - s.a.z) * dz) / L2, 0, 1); return { t, d: Math.hypot(p.x - (s.a.x + dx * t), p.z - (s.a.z + dz * t)) }; }
export function runGround(x, z) {
  const zc = M.clamp(z, RUN.z0, RUN.z1), c = runX(zc), w = runW(zc), d = Math.abs(x - c) - w, base = runY(zc);
  let y = base + 0.12 * Math.sin(x * 0.7 + z * 0.31);
  if (d > 0) y = base + 1.1 * sm(0, 3.5, d) + RUN.wallH * sm(2.5, 11, d) + 2.2 * sm(3, 7, d) * noise(x, z);   // falaises (pied en talus lisse : pas d'arêtes qui accrochent les roues)
  // le précipice : sur une portion, le côté extérieur tombe dans le vide
  if (zc > CLIFF.z0 && zc < CLIFF.z1 && CLIFF.side * (x - c) > w) { const k = sm(CLIFF.z0, CLIFF.z0 + 10, zc) * (1 - sm(CLIFF.z1 - 10, CLIFF.z1, zc)); y = y * (1 - k) + (base - 26 * sm(0, 2.5, d)) * k; }
  // le ravin : on ne passe que par le pont (une langue de terre étroite, bordée de vide)
  { const rz = Math.abs(zc - RAVINE.z); if (rz < RAVINE.half + 2.5) { const k = (1 - sm(RAVINE.half, RAVINE.half + 2.5, rz)) * sm(0, 0.01, Math.abs(x - c) + 1); y = y * (1 - k) + (base - 28) * k; } }
  // raccourcis : un chemin creusé dans la falaise, un peu plus haut que la piste, cabossé
  for (const s of SHORTCUTS) { const { t, d: ds } = segInfo({ x, z: zc }, s); if (ds > s.half + 5 || d < 0.5) continue;   // (jamais dans la piste principale : on n'y creuse pas de fossé)
    /* sol du raccourci : pente régulière + une seule bosse douce (avant : ondulations de ±0.45 m tous les 16 m et ±0.25 m tous les 7 m, impraticables) ;
       fond plat sur toute la largeur, parois qui ne montent qu'au-delà (la grille du terrain fait 2 m : il faut de la marge) */
    /* le sol du raccourci part de la hauteur de la piste là où il la quitte et la rejoint à la hauteur où il y rentre
       (sinon marche de 1.5 m à la sortie : la piste et la corde ne sont pas à la même altitude) */
    if (!s.ends) { let tIn = 0, tOut = 1; const at = (u) => ({ x: s.a.x + (s.b.x - s.a.x) * u, z: s.a.z + (s.b.z - s.a.z) * u }), out = (u) => { const q = at(u); return Math.abs(q.x - runX(q.z)) - runW(q.z) >= 0.5; };
      for (let u = 0; u <= 1; u += 0.005) if (out(u)) { tIn = u; break; } for (let u = 1; u >= 0; u -= 0.005) if (out(u)) { tOut = u; break; }
      s.ends = { tIn, tOut, yIn: runY(at(tIn).z), yOut: runY(at(tOut).z) }; }
    const E = s.ends, u = M.clamp((t - E.tIn) / Math.max(0.05, E.tOut - E.tIn), 0, 1);
    const sy = E.yIn * (1 - u) + E.yOut * u + 0.5 * sm(0, 0.2, u) * sm(0, 0.2, 1 - u) + 0.08 * Math.sin(u * 19);
    y = Math.min(y, sy + 0.04 * Math.sin(x * 0.7 + z * 0.31) + (RUN.wallH + 2) * sm(s.half + 0.8, s.half + 5, ds)); }
  // fond du canyon derrière le départ et après l'arrivée : on ferme
  y += 30 * sm(RUN.finish + 22, RUN.finish + 40, z) + 30 * (1 - sm(RUN.z0 + 4, RUN.z0 + 20, z));
  return y;
}
function plainField(sim, fn, x0, x1, z0, z1, step) {
  const R = sim.R, nc = Math.round((x1 - x0) / step), nr = Math.round((z1 - z0) / step), H = new Float32Array((nr + 1) * (nc + 1)), V = new Float32Array((nr + 1) * (nc + 1) * 3), I = [];
  for (let i = 0; i <= nr; i++) for (let j = 0; j <= nc; j++) { const x = x0 + j * step, z = z0 + i * step, y = fn(x, z), k = i * (nc + 1) + j; H[i + j * (nr + 1)] = y; V.set([x, y, z], k * 3); }
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const a = i * (nc + 1) + j, b = a + 1, dd = a + nc + 1, e = dd + 1; I.push(a, dd, b, b, dd, e); }
  const rb = sim.world.createRigidBody(R.RigidBodyDesc.fixed());
  const collider = sim.world.createCollider(R.ColliderDesc.trimesh(V, new Uint32Array(I), R.TriMeshFlags?.FIX_INTERNAL_EDGES ?? 0).setFriction(0.9).setRestitution(0).setCollisionGroups(groups(GROUP.STATIC, 0xffff)), rb);
  sim.statics.push({ rb, collider, size: [(x1 - x0) / 2, 1, (z1 - z0) / 2], kind: 'terrain' });
  sim.terrain = { nr, nc, H, x0, z0, step };
}
const rng0 = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
// point au bord de la piste (côté sd = ±1), à « off » mètres de la bordure (négatif : dans la piste)
const edge = (z, sd, off = 0) => ({ x: runX(z) + sd * (runW(z) + off), z });
const gy = (x, z) => runGround(x, z);
function solidRock(sim, x, z, hx, hy, hz, yaw, color = 0xa0603e) {
  return sim.addBody({ fixed: true, kind: 'rocher', pos: { x, y: gy(x, z) + hy - 0.4, z }, q: M.qaxis(0, 1, 0, yaw), friction: 0.8, restitution: 0.2, cols: [{ shape: 'box', size: [hx, hy, hz], color, look: 'rock' }] });
}
export function buildCanyonRun(sim) {
  const D = sim.decor, r = rng0(2207);
  sim.bounds = { x0: RUN.x0 - 10, x1: RUN.x1 + 10, z0: RUN.z0 - 10, z1: RUN.z1 + 10, y0: -60, y1: 80 };
  sim.outdoor = { sky: 0xeab07a, ground: 0xc08050, fog: [70, 230], terrainColors: { lane: 0xcf9a62, bank: 0xa8583a, pit: 0xcf9a62 } };
  plainField(sim, runGround, RUN.x0, RUN.x1, RUN.z0, RUN.z1, RUN.step);
  /* glissières invisibles au pied des parois : une surface lisse et glissante (le maillage du terrain, lui, a des facettes qui
     accrochent la diligence) — on rebondit et on glisse le long, ce qui remet dans l'axe. Ouvertes là où il n'y a pas de paroi
     (raccourcis, précipice, ravin). */
  { const Rr = sim.R, rb = sim.world.createRigidBody(Rr.RigidBodyDesc.fixed()); let nRail = 0;
    for (let z = RUN.z0 + 22; z < RUN.finish + 18; z += 1.6) { const zm = z + 0.8, c = runX(zm), w = runW(zm), th = Math.atan2(runX(zm + 0.5) - runX(zm - 0.5), 1), n = { x: Math.cos(th), z: -Math.sin(th) }, y0 = runY(zm);
      for (const sd of [-1, 1]) { const off = w + 0.7, px = c + n.x * sd * off, pz = zm + n.z * sd * off;
        const g3 = runGround(c + n.x * sd * (w + 3), zm + n.z * sd * (w + 3)), open = g3 < y0 + 1.2 || runGround(px, pz) < y0 - 0.5;
        if (open && g3 < y0 - 3) continue;   // (précipice, ravin : rien, c'est le danger)
        /* entrée de raccourci : barrière que seule la diligence voit (bits caisse/roues 1<<15 | 1<<14) — les cavaliers passent, la diligence ne s'y coince pas */
        const gr = open ? groups((1 << 15) | (1 << 14), (1 << 15) | (1 << 14)) : groups(GROUP.STATIC, 0xffff);
        sim.world.createCollider(Rr.ColliderDesc.cuboid(0.25, 1.3, 0.95).setTranslation(px, y0 + 0.9, pz).setRotation(M.qaxis(0, 1, 0, th)).setFriction(0.02).setRestitution(0.1).setCollisionGroups(gr), rb); nRail++; } }
    sim.runRails = nRail; }
  // rochers en bordure qui mordent sur la piste (on les évite ou on s'y abîme)
  sim.runRocks = [];
  // (aucun rocher dans les 50 premiers mètres : départ dégagé)
  for (let z = 46; z < RUN.finish - 10; z += 17 + r() * 14) { if (Math.abs(z - RAVINE.z) < 12) continue; const sd = r() < 0.5 ? -1 : 1, s = 0.8 + r() * 1.1, p = edge(z, sd, s * 0.6 - 0.9 - r() * 0.6);
    const ry = r() * 3, sy = s * (0.7 + r() * 0.5), sz = s * (1 + r() * 0.6); if (!globalThis.NO_ROCKS) solidRock(sim, p.x, p.z, s, sy, sz, ry); sim.runRocks.push({ x: p.x, z: p.z, r: s * 1.9 }); }
  // piliers isolés au milieu de la piste : on passe d'un côté ou de l'autre
  // (plus aucun pilier dans la zone de départ : le premier, à z 62, était en plein axe juste où l'attelage atteint sa vitesse — déplacé à z 178)
  for (const z of [178, 296, 372, 528]) { const x = runX(z) + (r() - 0.5) * 2; sim.runRocks.push({ x, z, r: 2.2, pillar: true }); solidRock(sim, x, z, 1.3, 4.5, 1.5, r() * 3, 0xb06a44); D.push({ kind: 'rock', pos: [x, gy(x, z) + 8.6, z], size: [1.0, 0.9, 1.1], seed: 40 + z, color: 0xb06a44 }); }
  // arches naturelles : deux piles solides de part et d'autre, l'arche au-dessus (décor)
  for (const z of [126, 412]) { const c = runX(z), w = runW(z), y0 = runY(z);
    for (const sd of [-1, 1]) solidRock(sim, c + sd * (w + 0.4), z, 1.6, 6, 2.2, 0.2 * sd, 0xa85a3a);
    D.push({ kind: 'rock', pos: [c, y0 + 11, z], size: [w + 2.6, 1.6, 2.4], seed: 77 + z, color: 0xa85a3a, round: 0.25 }, { kind: 'rock', pos: [c - w * 0.6, y0 + 10, z], size: [2.4, 1.6, 2.2], seed: 78 + z, color: 0xa05638 }, { kind: 'rock', pos: [c + w * 0.6, y0 + 10, z], size: [2.4, 1.6, 2.2], seed: 79 + z, color: 0xa05638 }); }
  // le pont du ravin : tablier de planches, garde-corps (décor posé sur la langue de terre) ; panneau « Pont étroit »
  { const z0 = RAVINE.z - RAVINE.half - 2.5, z1 = RAVINE.z + RAVINE.half + 2.5;
    for (let z = z0; z < z1; z += 0.55) { const c = runX(z); D.push({ shape: 'box', size: [RAVINE.bridge + 0.06, 0.04, 0.24], pos: [c, runY(z) - 0.02, z],   /* (tailles des boîtes de décor = demi-tailles : avant, ×2 → planches deux fois trop larges, poteaux au milieu) */ rot: [0, -Math.atan(40 / 45 * Math.cos(z / 45)), 0], color: r() < 0.5 ? 0x7a5636 : 0x6a4a2c }); }
    for (const sd of [-1, 1]) for (let z = z0; z < z1; z += 2.2) { const c = runX(z); D.push({ shape: 'box', size: [0.07, 0.55, 0.07], pos: [c + sd * RAVINE.bridge, runY(z) + 0.55, z], color: 0x5a3e26 }); }
    /* lisses (main courante et lisse basse) posées sur les poteaux, le long du bord */
    for (const sd of [-1, 1]) for (let z = z0; z < z1 - 0.1; z += 1.1) { const zm = z + 0.55, c = runX(zm), yaw = -Math.atan(40 / 45 * Math.cos(zm / 45)); for (const hy of [1.05, 0.5]) D.push({ shape: 'box', size: [0.04, 0.035, 0.58], pos: [c + sd * RAVINE.bridge, runY(zm) + hy, zm], rot: [0, yaw, 0], color: 0x6a4a2c }); }
    /* tablier physique : exactement la largeur des planches (le terrain, lui, tombe dans le ravin sur toute la largeur) */
    { const Rr = sim.R, rb = sim.world.createRigidBody(Rr.RigidBodyDesc.fixed());
      for (let z = z0 - 1; z < z1 + 1; z += 1) { const zm = z + 0.5, c = runX(zm), th = Math.atan2(runX(zm + 0.5) - runX(zm - 0.5), 1), sl = Math.atan2(runY(zm + 0.5) - runY(zm - 0.5), 1);
        const q = M.qmul(M.qaxis(0, 1, 0, th), M.qaxis(1, 0, 0, -sl));
        sim.world.createCollider(Rr.ColliderDesc.cuboid(RAVINE.bridge, 0.25, 0.56).setTranslation(c, runY(zm) - 0.23, zm).setRotation(q).setFriction(0.9).setCollisionGroups(groups(GROUP.STATIC, 0xffff)), rb); } }
    /* garde-corps physiques (invisibles, derrière les poteaux) : on peut s'y cogner, verser par-dessus, mais pas glisser dans le vide */
    for (const sd of [-1, 1]) for (let z = z0; z < z1; z += 2) { const zm = z + 1, c = runX(zm), yaw = Math.atan(40 / 45 * Math.cos(zm / 45));
      sim.addBody({ fixed: true, kind: 'garde-corps', pos: { x: c + sd * (RAVINE.bridge + 0.06), y: runY(zm) + 0.6, z: zm }, q: M.qaxis(0, 1, 0, yaw), friction: 0.4, cols: [{ shape: 'box', size: [0.08, 0.5, 1.05], color: 0x5a3e26, look: 'skip' }] }); }
    for (const sd of [-1, 1]) D.push({ kind: 'wire', ends: [[runX(z0) + sd * RAVINE.bridge, runY(z0) + 1.0, z0], [runX(z1) + sd * RAVINE.bridge, runY(z1) + 1.0, z1]], sag: 0.4, color: 0x8a6a40 }); }
  // mine abandonnée sur une corniche : chevalement, cabane, rails, wagonnets, entrée de tunnel creusée dans la paroi
  { const p = edge(262, -1, 10), y = gy(p.x, p.z);
    D.push({ kind: 'headframe', pos: [p.x - 4, y, p.z], h: 9, yaw: 0.4 }, { kind: 'shack', pos: [p.x + 2, y, p.z + 6], yaw: -0.3, seed: 9 }, { kind: 'rails', pos: [p.x - 1, y, p.z - 4], len: 10, yaw: 1.2 }, { kind: 'orecart', pos: [p.x + 1, y, p.z - 6], yaw: 1.2 });
    const q = edge(280, -1, 1.2); D.push({ shape: 'box', size: [3.2, 3.4, 0.4], pos: [q.x - 0.4, gy(q.x, q.z) + 1.4, q.z], rot: [0, 1.2, 0], color: 0x1a120c }, { kind: 'timber', pos: [q.x - 0.2, gy(q.x, q.z) - 0.3, q.z], w: 3.4, h: 3.6, yaw: 1.2 },
      { kind: 'rails', pos: [q.x + 1.6, gy(q.x, q.z) - 0.1, q.z + 1], len: 6, yaw: 1.2 }, { kind: 'orecart', pos: [q.x + 2.4, gy(q.x, q.z) - 0.1, q.z + 2.2], yaw: 2.4 }); }
  // épaves de chariots et de diligences, roues abandonnées
  for (const z of [142, 232, 352, 476]) { const sd = z % 2 ? 1 : -1, p = edge(z, sd, 1.2); D.push({ kind: 'wagon', pos: [p.x, gy(p.x, p.z) - 0.25, p.z], yaw: r() * 3, rot: [0.15, r() * 3, 0.35 * sd], seed: z }, { kind: 'wheel', pos: [p.x - 1.5 * sd, gy(p.x, p.z) + 0.1, p.z + 2], r: 0.55, rot: [Math.PI / 2 - 0.2, r() * 3, 0] }); }
  // panneaux et poteaux indicateurs
  const sign = (z, sd, text, sub) => { const p = edge(z, sd, 0.8), y = gy(p.x, p.z); D.push({ kind: 'sign', text, sub, size: [2.2, 0.8], pos: [p.x, y + 2.1, p.z], rot: [0, Math.PI + (sd > 0 ? -0.5 : 0.5), 0], bg: '#5a3a22', fg: '#f0d8a8' }, { shape: 'box', size: [0.12, 2.0, 0.12], pos: [p.x, y + 1.0, p.z], color: 0x5a4030 }); };
  sign(-8, -1, 'DILIGENCE', 'Départ'); sign(22 + (SHORTCUTS[0].ends?.tIn ?? 0) * 98 - 8, 1, 'RACCOURCI', 'Périlleux ↗'); sign(194, -1, 'PONT ÉTROIT', 'Ralentir !'); sign(300, 1, 'RACCOURCI', 'Par la falaise'); sign(418, 1, 'PRÉCIPICE', 'Danger'); sign(150, -1, 'GORGE ÉTROITE', '');
  // l'arrivée : banderole entre deux mâts
  { const z = RUN.finish, c = runX(z), w = runW(z), y = runY(z); D.push({ kind: 'flagpole', pos: [c - w, y, z], h: 6.5 }, { kind: 'flagpole', pos: [c + w, y, z], h: 6.5 }, { kind: 'bunting', ends: [[c - w, y + 6, z], [c + w, y + 6, z]], sag: 1.2 },
    { kind: 'sign', text: 'ARRIVÉE', sub: 'Fort Banjos', size: [5, 1.4], pos: [c, y + 4.6, z], rot: [0, Math.PI, 0], bg: '#3a2a20', fg: '#f6e2b0' }); }
  // flore : cactus, buissons, herbes sèches, arbres morts, crânes, virevoltants (bords de piste et plateaux au-dessus)
  for (let i = 0; i < 260; i++) { const z = RUN.z0 + 20 + r() * (RUN.finish - RUN.z0), sd = r() < 0.5 ? -1 : 1, top = r() < 0.55, p = edge(z, sd, top ? 9 + r() * 22 : 0.3 + r() * 1.2), y = gy(p.x, p.z), k = r(), yaw = r() * 6;
    if (Math.abs(z - RAVINE.z) < 8 && !top) continue;
    if (k < 0.3) D.push({ kind: 'cactus', pos: [p.x, y - 0.1, p.z], h: 2 + r() * 2.6, seed: i, yaw });
    else if (k < 0.45) D.push({ kind: 'prickly', pos: [p.x, y, p.z], s0: 0.35 + r() * 0.25, seed: i, yaw });
    else if (k < 0.68) D.push({ kind: 'shrub', pos: [p.x, y, p.z], size: 0.35 + r() * 0.35, seed: i, yaw });
    else if (k < 0.84) D.push({ kind: 'grass', pos: [p.x, y, p.z], size: 0.3 + r() * 0.25, seed: i, yaw });
    else if (k < 0.93) D.push({ kind: 'deadtree', pos: [p.x, y, p.z], h: 2.4 + r() * 2, seed: i, yaw });
    else if (k < 0.97) D.push({ kind: 'skull', pos: [p.x, y + 0.02, p.z], seed: i, yaw });
    else D.push({ kind: 'tumbleweed', pos: [p.x, y + 0.3, p.z], seed: i, yaw }); }
  // l'horizon : mesas
  for (const [x, z, w, h] of [[-150, 120, 60, 30], [150, 260, 70, 34], [-160, 420, 60, 28], [140, 520, 50, 26], [0, 680, 90, 36]]) D.push({ kind: 'mesa', pos: [x, -4, z], size: [w, h, w / 2.2], color: 0xa8603e, seed: x + z });
  // obstacles physiques sur la piste : tonneaux, caisses, barrières en bois (on les percute, ils volent)
  const props = [];
  for (const z of [72, 150, 272, 392, 486]) { const c = runX(z) + (r() - 0.5) * 6;
    for (let k = 0; k < 4; k++) { const x = c + (r() - 0.5) * 3, zz = z + (r() - 0.5) * 3, y = gy(x, zz);
      props.push(k % 2 ? sim.addBody({ kind: 'tonneau', pos: { x, y: y + 0.45, z: zz }, mass: 22, friction: 0.6, cols: [{ shape: 'cyl', size: [0.42, 0.3], color: 0x7a5030 }, { shape: 'cyl', size: [0.03, 0.31], off: [0, 0.25, 0], color: 0x555555 }, { shape: 'cyl', size: [0.03, 0.31], off: [0, -0.25, 0], color: 0x555555 }] })
        : sim.addBody({ kind: 'caisse', pos: { x, y: y + 0.36, z: zz }, rotY: r() * 3, mass: 18, friction: 0.7, cols: [{ shape: 'box', size: [0.35, 0.35, 0.35], color: 0xa07840 }] })); } }
  for (const z of [22, 304]) { const s = SHORTCUTS.find((q) => q.z1 === z); runGround(s.a.x, s.a.z + 1); const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, L = Math.hypot(dx, dz), t = (s.ends?.tIn ?? 0.18) + 6 / L,   /* (barrière juste après l'entrée réelle du raccourci, jamais sur la piste) */ x = s.a.x + dx * t, zz = s.a.z + dz * t, yaw = Math.atan2(dx, dz) + Math.PI / 2;
    props.push(sim.addBody({ kind: 'barrière', pos: { x, y: gy(x, zz) + 0.6, z: zz }, rotY: yaw, mass: 14, friction: 0.7, cols: [{ shape: 'box', size: [2.3, 0.05, 0.05], off: [0, 0.3, 0], color: 0x7a5636 }, { shape: 'box', size: [2.3, 0.05, 0.05], off: [0, -0.1, 0], color: 0x7a5636 }, { shape: 'box', size: [0.06, 0.55, 0.06], off: [-2.2, -0.05, 0], color: 0x5a3e26 }, { shape: 'box', size: [0.06, 0.55, 0.06], off: [2.2, -0.05, 0], color: 0x5a3e26 }] })); }
  sim.runProps = props;
}
// avancement le long de la piste (0 au départ, 1 à l'arrivée) : la coordonnée z suffit (la piste avance toujours en z)
export const runProgress = (z) => M.clamp((z - RUN.start) / (RUN.finish - RUN.start), 0, 1);
