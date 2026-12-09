// Crash : cheval au galop contre un mur (bord de la rue), deux chevaux face à face ; mesure : crash détecté ? culbute (inclinaison max), cavalier éjecté et à quelle distance
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createHorse, stepHorse } from '../shared/sim/horse.js';
import { Humanoid } from '../shared/sim/humanoid.js';
await R.init();
const tilt = (q) => Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z)))) * 57.3;
async function run(name, setup, secs = 9, arena = 'rodeo') {
  const sim = new Sim(R, { arena }), hs = setup(sim);
  for (const H of hs) sim.substepHooks.push((dt) => stepHorse(H, sim, dt));
  let ev = [], maxT = hs.map(() => 0), riders = hs.map((H) => H.body.occupant);
  for (let i = 0; i < 60 * secs; i++) { for (const H of hs) H.input = H.ctl(i / 60); sim.tick(1 / 60);
    for (const e of sim.events.splice(0)) if (e.type === 'horseCrash' || e.type === 'horseFall') ev.push(`${e.type}@${e.t.toFixed(1)}${e.v ? ' v' + e.v.toFixed(1) : ''}${e.ejected ? ' éjecté' : ''}`);
    hs.forEach((H, k) => { maxT[k] = Math.max(maxT[k], tilt(H.body.rb.rotation())); }); }
  console.log(name, '|', ev.join(', '), '| inclinaison max', maxT.map((t) => t.toFixed(0) + '°').join(' '), '| tombés', hs.map((H) => H.fallen ? 'oui' : 'debout (relevé)').join(' '));
}
// 1. galop droit dans la façade (les maisons sont à z > 12)
await run('mur', (sim) => { const H = createHorse(sim, { x: 0, y: 0, z: -2 }, 0); H.ctl = (t) => ({ throttle: 1, steer: 0 }); return [H]; });
// 2. face à face
await run('face à face', (sim) => { const A = createHorse(sim, { x: -30, y: 0, z: 0 }, Math.PI / 2), B = createHorse(sim, { x: 30, y: 0, z: 0.3 }, -Math.PI / 2); A.ctl = B.ctl = () => ({ throttle: 1, steer: 0 }); return [A, B]; });
// 3. galop sans obstacle (aucun crash attendu) avec virages
await run('galop libre', (sim) => { const H = createHorse(sim, { x: -40, y: 0, z: 6 }, Math.PI / 2); H.ctl = (t) => ({ throttle: t < 7 ? 1 : -1, steer: t > 4 ? 0.35 * Math.cos(t * 2.5) : 0 }); return [H]; }, 10, 'joute');
