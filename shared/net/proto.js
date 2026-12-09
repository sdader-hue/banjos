// Protocole réseau : instantanés binaires (positions/orientations des corps) + messages JSON (lobby, entrées, état).
// Positions en millimètres (int16, ±32 m), quaternions en int16 (×32767).
export const SNAP_RATE = 20;      // instantanés par seconde envoyés par le serveur
export const INPUT_RATE = 30;     // entrées par seconde envoyées par chaque client
const Q = 32767;
import { modeNetOut } from './modenet.js';
// unité des positions : le millimètre dans le saloon (±32 m) ; 2 cm sur les grandes cartes (ranch, rue, canyon : ±655 m)
export const posUnit = (sim) => (sim.bigArena ? 20 : 1);

// --- écriture (serveur) ---
export function encodeSnapshot(sim, seq, full = false, lastSent = null) {
  const hs = sim.humans, nParts = hs.length ? hs[0].list.length : 0;
  // objets : ceux qui ont bougé depuis le dernier envoi (ou tous, de temps en temps)
  const props = [];
  for (const o of sim.props) {
    if (o.removed) continue;
    const t = o.rb.translation(), q = o.rb.rotation(), k = `${Math.round(t.x * 200)},${Math.round(t.y * 200)},${Math.round(t.z * 200)},${Math.round(q.x * 100)},${Math.round(q.y * 100)},${Math.round(q.z * 100)},${o.broken ? 1 : 0}`;
    if (!full && lastSent && lastSent.get(o.nid) === k) continue;
    lastSent?.set(o.nid, k); props.push([o, t, q]);
  }
  const size = 1 + 1 + 4 + 4 + 1 + 1 + hs.length * nParts * 14 + 2 + props.length * 17;
  const buf = new ArrayBuffer(size), v = new DataView(buf); let p = 0;
  const i16 = (x) => { v.setInt16(p, Math.max(-32767, Math.min(32767, Math.round(x))), true); p += 2; };
  const U = 1000 / posUnit(sim); v.setUint8(p++, 2); v.setUint8(p++, posUnit(sim)); v.setUint32(p, seq, true); p += 4; v.setFloat32(p, sim.time, true); p += 4;
  v.setUint8(p++, hs.length); v.setUint8(p++, nParts);
  for (const h of hs) for (const part of h.list) { const t = part.rb.translation(), q = part.rb.rotation(); i16(t.x * U); i16(t.y * U); i16(t.z * U); i16(q.x * Q); i16(q.y * Q); i16(q.z * Q); i16(q.w * Q); }
  v.setUint16(p, props.length, true); p += 2;
  for (const [o, t, q] of props) { v.setUint16(p, o.nid, true); p += 2; v.setUint8(p++, o.broken ? 1 : 0); i16(t.x * U); i16(t.y * U); i16(t.z * U); i16(q.x * Q); i16(q.y * Q); i16(q.z * Q); i16(q.w * Q); }
  return buf;
}

// --- lecture (client) : applique directement les poses aux corps de la simulation locale (qui ne calcule rien) ---
export function applySnapshot(sim, buf, byNid) {
  const v = new DataView(buf); let p = 0;
  const i16 = () => { const x = v.getInt16(p, true); p += 2; return x; };
  if (v.getUint8(p++) !== 2) return null; const U = v.getUint8(p++) / 1000;
  const seq = v.getUint32(p, true); p += 4; const time = v.getFloat32(p, true); p += 4;
  const nh = v.getUint8(p++), np = v.getUint8(p++);
  for (let i = 0; i < nh; i++) { const h = sim.humans[i];
    for (let k = 0; k < np; k++) { const x = i16() * U, y = i16() * U, z = i16() * U, qx = i16() / Q, qy = i16() / Q, qz = i16() / Q, qw = i16() / Q;
      const part = h?.list[k]; if (part) { part.rb.setTranslation({ x, y, z }, false); part.rb.setRotation(nq(qx, qy, qz, qw), false); } } }
  const n = v.getUint16(p, true); p += 2;
  for (let i = 0; i < n; i++) { const id = v.getUint16(p, true); p += 2; const broken = v.getUint8(p++);
    const x = i16() * U, y = i16() * U, z = i16() * U, qx = i16() / Q, qy = i16() / Q, qz = i16() / Q, qw = i16() / Q;
    const o = byNid.get(id); if (!o || o.removed) continue;
    o.rb.setTranslation({ x, y, z }, false); o.rb.setRotation(nq(qx, qy, qz, qw), false); if (broken && !o.broken) { o.broken = true; o.rb.setEnabled(false); } }
  sim.time = time;
  return { seq, time };
}
function nq(x, y, z, w) { const l = Math.hypot(x, y, z, w) || 1; return { x: x / l, y: y / l, z: z / l, w: w / l }; }

// --- état « méta » de chaque personnage (vie, énergie, ivresse, rôle, gestes) : JSON compact ---
export function humanMeta(h) {
  return [Math.round(h.hp), Math.round(h.energy), h.ko ? 1 : 0, h.state, h.role, +(h.drunkExtra || 0).toFixed(3), +(h.muscle ?? 1).toFixed(2), +(h.vomitT || 0).toFixed(2),
    h.banjo ? [+h.banjo.act.toFixed(2), h.banjo.playing ? 1 : 0] : 0, h.barAnim ? { a: h.barAnim.act, t: +(h.barAnim.t || 0).toFixed(2), h: h.barAnim.hand, b: h.barAnim.bottle } : 0,
    h.arms.map((a) => [a.phase, +(a.c || 0).toFixed(2), a.hold ? a.hold.obj.nid : 0]), h.carry ? h.carry.obj.nid : 0, h.drinks || 0, h.falls || 0, +(h.heading).toFixed(3), h.seat ? 1 : 0];
}
export function applyHumanMeta(h, m, byNid) {
  [h.hp, h.energy] = m; h.ko = !!m[2]; h.state = m[3]; h.role = m[4]; h.drunkExtra = m[5]; h.muscle = m[6]; h.vomitT = m[7];
  h.banjo = m[8] ? { act: m[8][0], playing: !!m[8][1], stroke: 0 } : null;
  h.barAnim = m[9] ? { act: m[9].a, t: m[9].t, hand: m[9].h, bottle: m[9].b } : null;
  m[10].forEach(([ph, c, hold], i) => { const a = h.arms[i]; if (!a) return; a.phase = ph; a.c = c; a.hold = hold ? { obj: byNid.get(hold) } : null; if (a.hold && !a.hold.obj) a.hold = null; });
  h.carry = m[11] ? { obj: byNid.get(m[11]), phase: 'carry', c: 0 } : null; if (h.carry && !h.carry.obj) h.carry = null;
  h.drinks = m[12]; h.falls = m[13]; h.heading = m[14]; h.netSeated = !!m[15];
  if (!h.netSeated) h.seat = null; else if (!h.seat) h.seat = { net: true };   // (le client ne simule rien : « assis » n'est qu'un état d'affichage)
}

// --- résumé de la manche pour l'affichage (scores, zones, lanceur) ---
export function roundSummary(round) {
  return { mode: round.mode, t: +round.t.toFixed(2), over: round.over, turn: round.turn, shooters: round.shooters ? [...round.shooters] : null, winner: round.winner, zoneIdx: round.zoneIdx,
    players: round.players.map((r) => ({ pid: r.pid, name: r.name, bot: r.bot, joined: !!r.joined, i: r.h.index, score: +r.score.toFixed(2), stats: r.stats, outside: !!r.outside })),
    ex: modeNetOut(round),
    zones: round.zones?.map((z) => ({ id: z.id, owner: z.owner, contested: z.contested, active: !!z.active, closed: !!z.closed, cap: z.cap ? { pid: z.cap.pid, prog: +z.cap.prog.toFixed(2) } : null })) };
}
// entrées d'un joueur : seules les commandes connues, bornées (le serveur ne fait confiance à rien d'autre)
const B = (x) => !!x, N = (x, a, b) => (Number.isFinite(x) ? Math.max(a, Math.min(b, x)) : 0);
export function cleanInput(i = {}) {
  return { x: N(i.x, -1, 1), z: N(i.z, -1, 1), lat: i.lat == null ? undefined : N(i.lat, -1, 1), aimYaw: i.aimYaw == null ? null : N(i.aimYaw, -10, 10), aimPitch: N(i.aimPitch, -2, 2), throwPitch: i.throwPitch == null ? undefined : N(i.throwPitch, -2, 2), aimPoint: i.aimPoint && typeof i.aimPoint === 'object' ? { x: N(i.aimPoint.x, -1000, 1000), y: N(i.aimPoint.y, -1000, 1000), z: N(i.aimPoint.z, -1000, 1000) } : null, attack: B(i.attack), attackSeq: N(i.attackSeq, 0, 1e9) | 0, grab: B(i.grab), kick: B(i.kick), jump: B(i.jump),
    sprint: B(i.sprint), drink: B(i.drink), push: B(i.push), getup: B(i.getup), pick: B(i.pick), pickThrow: B(i.pickThrow), lasso: B(i.lasso), rope: B(i.rope), tugSeq: N(i.tugSeq, 0, 1e9) | 0, cart: i.cart && typeof i.cart === 'object' ? { steer: N(i.cart.steer, -1, 1), push: N(i.cart.push, 0, 1), brake: N(i.cart.brake, 0, 1), lean: N(i.cart.lean, -1, 1) } : undefined, slapL: false, slapR: false,
    shove: i.shove && typeof i.shove === 'object' ? { x: N(i.shove.x, -5, 5), z: N(i.shove.z, -5, 5), amp: N(i.shove.amp, 0, 1.5), speed: N(i.shove.speed, 0, 1.5) } : null };
}
