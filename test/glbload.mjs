import fs from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const b = fs.readFileSync(process.argv[2]); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
new GLTFLoader().parse(ab, '', (g) => { let n = 0, tri = 0; g.scene.traverse((o) => { if (o.isMesh) { n++; tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); console.log('three.js lit le fichier :', n, 'maillages,', Math.round(tri), 'triangles'); }, (e) => console.log('ERREUR', e.message));
