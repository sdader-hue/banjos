import * as THREE from 'three';
import { headHit, headUpdate } from '../client/fx.js';
const hv = {}, node = new THREE.Group(); node.matrixAutoUpdate = false;
headHit(hv, new THREE.Vector3(1, 0.1, 0), 0.95);
let out = [];
for (let i = 0; i < 90; i++) { headUpdate(hv, 1 / 60, node); if (i % 5 === 0) { const s = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3(); node.matrix.decompose(p, q, s); out.push(`${(i / 60).toFixed(2)}s écrasement ${(hv.sq * 100).toFixed(0)}% pivot ${(hv.tw * 57).toFixed(0)}°`); } }
console.log(out.join('\n'));
