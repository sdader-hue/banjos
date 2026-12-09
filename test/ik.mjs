import * as M from '../shared/sim/math.js';
import fs from 'fs';
const src = fs.readFileSync('shared/sim/humanoid.js','utf8');
const grab = (name) => { const a = src.indexOf('function '+name); let i = src.indexOf('{', a), depth=0; for (let j=i;j<src.length;j++){ if(src[j]==='{')depth++; if(src[j]==='}'){depth--; if(!depth) return src.slice(a,j+1);} } };
const code = `const L1=0.43,L2=0.42; const vnorm=(v)=>{const l=M.vlen(v)||1;return M.vscale(v,1/l)}; ${grab('qFromBasis')} ${grab('legIK')} return legIK;`;
const legIK = new Function('M', code)(M);
for (const [H, A] of [[{x:0,y:0.93,z:0},{x:0,y:0.08,z:0.2}], [{x:0,y:0.93,z:0},{x:0.2,y:0.2,z:-0.2}], [{x:0,y:0.9,z:0},{x:-0.15,y:0.1,z:0.3}]]) {
  const fwd = {x:0,y:0,z:1};
  const { q, k } = legIK(H, A, fwd);
  const knee = M.vadd(H, M.qrot(q, {x:0,y:-0.43,z:0}));
  const qs = M.qmul(q, M.qaxis(1,0,0,k));
  const ank = M.vadd(knee, M.qrot(qs, {x:0,y:-0.42,z:0}));
  console.log('target', A, 'got', Object.values(ank).map(v=>v.toFixed(3)).join(','), 'k', k.toFixed(2), 'knee', Object.values(knee).map(v=>v.toFixed(2)).join(','));
}
