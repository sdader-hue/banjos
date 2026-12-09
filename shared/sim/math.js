// Petites fonctions de maths (quaternions / vecteurs) sans dépendance.
export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const vadd = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const vsub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const vscale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const vcross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const vlen = (a) => Math.hypot(a.x, a.y, a.z);
export const vclampLen = (a, max) => { const l = vlen(a); return l > max && l > 0 ? vscale(a, max / l) : a; };

export const qid = () => ({ x: 0, y: 0, z: 0, w: 1 });
export const qmul = (a, b) => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});
export const qconj = (a) => ({ x: -a.x, y: -a.y, z: -a.z, w: a.w });
export const qaxis = (ax, ay, az, ang) => { const s = Math.sin(ang / 2); return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(ang / 2) }; };
export const qrot = (q, v) => {
  // v' = q v q*
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return { x: v.x + q.w * tx + (q.y * tz - q.z * ty), y: v.y + q.w * ty + (q.z * tx - q.x * tz), z: v.z + q.w * tz + (q.x * ty - q.y * tx) };
};
// Logarithme : quaternion -> vecteur rotation (axe * angle), chemin le plus court.
export const qlog = (q) => {
  let { x, y, z, w } = q;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.sqrt(x * x + y * y + z * z);
  if (s < 1e-7) return { x: 2 * x, y: 2 * y, z: 2 * z };
  const ang = 2 * Math.atan2(s, w);
  return { x: (x / s) * ang, y: (y / s) * ang, z: (z / s) * ang };
};
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

// Bruit lisse 1D : somme de sinus à fréquences/phases aléatoires (déterministe par graine).
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
export function makeNoise(rng, baseFreq = 0.4) {
  const f = [baseFreq * (0.7 + rng() * 0.6), baseFreq * (1.7 + rng()), baseFreq * (3.1 + rng() * 2)];
  const p = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
  return (t) => (Math.sin(t * f[0] * 6.283 + p[0]) * 0.6 + Math.sin(t * f[1] * 6.283 + p[1]) * 0.3 + Math.sin(t * f[2] * 6.283 + p[2]) * 0.1);
}

// interpolation de rotations (chemin le plus court)
export const qslerp = (a, b, t) => { let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; const s = d < 0 ? -1 : 1; d *= s; const k0 = 1 - t, k1 = t * s; const q = { x: a.x * k0 + b.x * k1, y: a.y * k0 + b.y * k1, z: a.z * k0 + b.z * k1, w: a.w * k0 + b.w * k1 }; const n = Math.hypot(q.x, q.y, q.z, q.w) || 1; return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n }; };
