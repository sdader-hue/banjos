import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
import { populateSaloon } from '../shared/sim/bot.js';
await R.init();
const tilt = (h, pn) => (Math.acos(M.qrot(h.parts[pn].rb.rotation(), { x: 0, y: 1, z: 0 }).y) * 57.3).toFixed(0);
const sim = new Sim(R); populateSaloon(sim, R, Math.random, { spectators: 0, seated: 1, fighters: 0 });
const a = sim.humans.find((x) => x.role === (process.env.ROLE || 'seated')); const b = sim.addHuman({ position: { x: 3, y: 0, z: 0 } });
for (let i = 0; i < 120; i++) sim.tick(); a.standUp(); for (let i = 0; i < 400; i++) sim.tick();
console.log('a', tilt(a, 'chest'), 'b', tilt(b, 'chest'));
const dump = (h) => Object.fromEntries(Object.entries(h).filter(([k, v]) => typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string' || v === null || v === undefined));
const da = dump(a), db = dump(b); for (const k of new Set([...Object.keys(da), ...Object.keys(db)])) if (String(da[k]) !== String(db[k])) console.log(k, da[k], db[k]);
const sc = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => typeof v !== 'object' || v === null));
for (const k of ['arms', 'legs']) a[k].forEach((x, i) => { const A = sc(x), B = sc(b[k][i]); for (const kk of new Set([...Object.keys(A), ...Object.keys(B)])) if (String(A[kk]) !== String(B[kk])) console.log(k, i, kk, A[kk], B[kk]); });
if (0) for (const k of Object.keys(a)) if (typeof a[k] === 'object' && a[k] && !Array.isArray(a[k]) && !(k in { parts: 1, J: 1, world: 1, R: 1, env: 1, input: 1, n: 1, bot: 1 })) { const A = JSON.stringify(a[k]) ?? '', B = JSON.stringify(b[k]) ?? ''; if (A.length < 300 && A !== B) console.log('obj', k, A.slice(0, 120), '|', B.slice(0, 120)); }
console.log('input', JSON.stringify(a.input));

console.log('pieds', a.legs.map((l) => { const f = l.foot.rb.translation(); return `${f.x.toFixed(2)},${f.y.toFixed(2)},${f.z.toFixed(2)} contact ${l.contact} swing ${!!l.swing}`; }).join(' | '), 'tronc', JSON.stringify(a.parts.trunk.rb.translation()), 'tabouret', JSON.stringify(a.bench?.rb.translation()));
{ const fa = a.legs[0].foot.rb.translation(), fb = a.legs[1].foot.rb.translation(), rx = Math.cos(a.heading), rz = -Math.sin(a.heading); const c = a.com().p;
  console.log('lat', Math.abs((fa.x - fb.x) * rx + (fa.z - fb.z) * rz).toFixed(3), 'off', Math.hypot((fa.x + fb.x) / 2 - c.x, (fa.z + fb.z) / 2 - c.z).toFixed(3), 'fixT', a._fixT, 'vDes', JSON.stringify(a.vDes), 'state', a.state); }
{ const t = a.parts.trunk.rb.translation(), q = a.parts.trunk.rb.rotation(); const lx = (p) => M.qrot(M.qconj(q), M.vsub(p, t)); console.log('pieds repère bassin', a.legs.map((l) => { const v = lx(l.foot.rb.translation()); return `${l.side ?? l.s}: x ${v.x.toFixed(2)} z ${v.z.toFixed(2)}`; }).join(' | '), 'hanches', a.legs.map((l) => { const v = lx(a.jointWorld(l.hip)); return v.x.toFixed(2); }).join('/'), 'genoux', a.legs.map((l) => { const v = lx(a.jointWorld(l.knee)); return `x ${v.x.toFixed(2)} y ${v.y.toFixed(2)} z ${v.z.toFixed(2)}`; }).join(' | ')); }
{ for (const h of [a, b]) { const qr = M.qmul(M.qconj(h.parts.trunk.rb.rotation()), h.parts.chest.rb.rotation()); const l = M.qlog(qr); console.log(h === a ? 'a' : 'b', 'colonne (rad) x', l.x.toFixed(2), 'y', l.y.toFixed(2), 'z', l.z.toFixed(2), 'twist', (h.twist || 0).toFixed(2), 'sprintK', (h.sprintK || 0).toFixed(2), 'crouchK', h.crouchK); } }
