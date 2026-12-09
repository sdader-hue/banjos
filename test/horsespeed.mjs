// Vitesse de pointe : départ arrêté, plein gaz en ligne droite ; vitesse chaque seconde, hauteur, glissement des sabots
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createHorse, stepHorse } from '../shared/sim/horse.js';
await R.init();
const sim = new Sim(R, { arena: 'rodeo' }), H = createHorse(sim, { x: -60, y: 0, z: 4 }, Math.PI / 2);
sim.substepHooks.push((dt) => stepHorse(H, sim, dt));
let out = [];
for (let i = 1; i <= 60 * 9; i++) { H.input.throttle = 1; sim.tick(1 / 60); if (i % 60 === 0) { const p = H.body.rb.translation(); out.push(`${(i / 60).toFixed(0)}s ${H.speed.toFixed(1)}m/s(${H.gait}) h${p.y.toFixed(2)}`); } }
console.log(out.join(' | '), H.fallen ? 'TOMBÉ' : '');
