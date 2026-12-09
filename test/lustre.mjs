// Tir au pigeon : un meuble lancé sur un lustre le décroche ; il tombe (et peut blesser dessous)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R, { arena: 'saloon' }); const L = sim.ropes[0], c = L.obj.rb.translation();
const chair = sim.props.find((o) => o.kind === 'chaise') || sim.props.find((o) => (o.mass ?? 0) > 2 && !o.lamp && !o.rb.isFixed());
console.log('lustre à', c.y.toFixed(2), 'm · projectile :', chair.kind, chair.mass, 'kg');
chair.rb.setTranslation({ x: c.x - 3, y: c.y + 0.2, z: c.z }, true); chair.rb.setLinvel({ x: 9, y: 1.2, z: 0 }, true); chair.thrown = { by: sim.humans[0] || null, t: sim.time }; chair.longThrow = 3;
let ev = [];
for (let i = 0; i < 120; i++) { sim.tick(1 / 60); for (const e of sim.events) if (e.type === 'chandelierFall') ev.push(e.t.toFixed(2)); sim.events.length = 0; }
console.log('décroché :', L.cut ? 'oui @' + ev[0] : 'non', '· lustre maintenant à', L.obj.rb.translation().y.toFixed(2), 'm');
