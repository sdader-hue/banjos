import fs from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const b = fs.readFileSync('/home/claude/train-de-la-mine-terrain.glb');
new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', (g) => { let n = 0, tri = 0; g.scene.traverse((o) => { if (o.isMesh) { n++; tri += o.geometry.attributes.position.count / 3; } }); console.log('OK', g.scene.children[0].name, 'maillages', n, 'triangles', tri | 0, g.scene.children[0].children.map((c) => c.name + ':' + c.children.length).join(' ')); }, (e) => console.log('ERR', e));
