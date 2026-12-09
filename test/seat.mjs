// Clients attablés : s'asseoir, rester assis 10 s (gestes), se lever ; choc -> chute
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R);
const chairs = sim.props.filter((o) => o.kind === 'chaise').slice(0, 4);
const H = chairs.map((c, i) => { const p = c.rb.translation(), f = { x: Math.sin(c.seatYaw), z: Math.cos(c.seatYaw) };
  const h = sim.addHuman({ position: { x: p.x + f.x * 0.55, y: 0, z: p.z + f.z * 0.55 }, heading: c.seatYaw, seed: 3 + i }); return h; });
H.forEach((h, i) => h.sitOn(chairs[i], sim.world, R));
const emos = ['drink', 'chat', 'cheer', 'cover'];
for (let i = 0; i < 60 * 10; i++) { H.forEach((h, k) => { h.input.emote = emos[(k + Math.floor(i / 120)) % 4]; }); sim.tick(); }
H.forEach((h, i) => { const t = h.parts.trunk.rb.translation(), c = chairs[i].rb.translation(), hd = h.parts.head.rb.translation();
  console.log(`client ${i} : ${h.state} | bassin à ${Math.hypot(t.x - c.x, t.z - c.z).toFixed(2)} m de la chaise, h ${t.y.toFixed(2)} | tête h ${hd.y.toFixed(2)} | chaise debout ${(1 - 2 * (chairs[i].rb.rotation().x ** 2 + chairs[i].rb.rotation().z ** 2)).toFixed(2)}`); });
// le client 0 se lève, le 1 prend une grosse baffe
H[0].input.standUp = true; H[1].receiveHit('head', { x: 300, y: 0, z: 0 }, H[1].parts.head.rb.translation(), 10, 0.9);
for (let i = 0; i < 60 * 4; i++) { sim.tick(); H[0].input.standUp = false; }
console.log('client 0 après "se lever" :', H[0].state, 'chutes', H[0].falls, '| client 1 après le choc :', H[1].state, 'chutes', H[1].falls);
