// Visage du joueur à partir d'une photo : recadrage (ovale guide, ligne des yeux), puis rendu low poly
// (triangulation de Delaunay serrée sur les traits du visage, chaque facette prend la couleur moyenne de la photo).
// Le résultat est une petite image figée (128 x 160) : plaquée sur l'avant de la tête, elle suit la tête comme
// un seul bloc rigide, sans aucune déformation pendant les animations ni la physique.

export const FACE_W = 128, FACE_H = 160;
// ovale du visage dans l'image (doit coïncider avec l'avant de la tête : front en haut, menton en bas)
const OV = { cx: 0.5, cy: 0.52, rx: 0.39, ry: 0.44 };

// ---------- images de visages (cache, partagé par tous les persos qui portent la même photo) ----------
const CACHE = new Map();
export function faceImage(url, onReady) {
  let e = CACHE.get(url);
  if (!e) { e = { el: new Image(), ready: false, cbs: [] }; CACHE.set(url, e); e.el.onload = () => { e.ready = true; for (const f of e.cbs) f(); e.cbs = []; }; e.el.src = url; }
  if (!e.ready && onReady) e.cbs.push(onReady);
  return e;
}

// ---------- outils ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function median(arr) { arr.sort((a, b) => a - b); return arr[arr.length >> 1] ?? 0; }
function sampleColor(d, W, x0, y0, x1, y1) {
  const R = [], G = [], B = [];
  for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) { const i = (y * W + x) * 4; R.push(d[i]); G.push(d[i + 1]); B.push(d[i + 2]); }
  return [median(R), median(G), median(B)];
}
export const rgbInt = (c) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);

// cadrage automatique : on cherche la zone couleur peau la plus grosse (YCbCr), sinon le centre
export async function autoFrameBest(img) {
  try { if ('FaceDetector' in window) { const f = (await new window.FaceDetector({ fastMode: true, maxDetectedFaces: 1 }).detect(img))[0]; if (f) { const bb = f.boundingBox; const cw = bb.width / (2 * OV.rx) * 1.1; return { cx: bb.x + bb.width / 2, cy: bb.y + bb.height * 0.5, cw }; } } } catch (_) {}
  return autoFrame(img);
}
export function autoFrame(img) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = 160 / Math.max(iw, ih);
  const w = Math.max(1, Math.round(iw * s)), h = Math.max(1, Math.round(ih * s));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = d[i * 4], gg = d[i * 4 + 1], b = d[i * 4 + 2];
    const cb = 128 - 0.1687 * r - 0.3313 * gg + 0.5 * b, cr = 128 + 0.5 * r - 0.4187 * gg - 0.0813 * b;
    mask[i] = cb > 85 && cb < 125 && cr > 138 && cr < 170 && r > 80 && r > gg && gg > b && r - gg > 12 && r - gg < 90 ? 1 : 0;
  }
  // érosion (2 passes) : sépare le visage du fond ou des vêtements de teinte proche
  for (let it = 0; it < 2; it++) { const m2 = mask.slice(); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (m2[k] && (!m2[k - 1] || !m2[k + 1] || !m2[k - w] || !m2[k + w])) mask[k] = 0; } }
  // plus grosse composante connexe
  const lab = new Int32Array(w * h).fill(-1); let best = null;
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i] >= 0) continue;
    const st = [i]; lab[i] = i; let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    while (st.length) { const j = st.pop(), x = j % w, y = (j / w) | 0; n++; sx += x; sy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const k of [j - 1, j + 1, j - w, j + w]) if (k >= 0 && k < w * h && mask[k] && lab[k] < 0 && Math.abs((k % w) - x) <= 1) { lab[k] = i; st.push(k); } }
    // préférence pour une tache haute et centrale
    const sc = n * (1.2 - Math.abs(sx / n / w - 0.5)) * (1.3 - sy / n / h);
    if (!best || sc > best.sc) best = { sc, n, cx: sx / n, cy: sy / n, x0, x1, y0, y1, lab: i };
  }
  if (!best || best.n < w * h * 0.006) { const cw = Math.min(iw, ih / 1.25) * 0.8; return { cx: iw / 2, cy: ih * 0.45, cw }; }
  // visage = la tache (bornée en hauteur : le cou peut la prolonger), +2 px de chaque côté rendus par l'érosion
  const fwp = best.x1 - best.x0 + 4, fhp = Math.min(best.y1 - best.y0 + 4, fwp * 1.4);
  const fw = fwp / s, cw = fw / (2 * OV.rx) * 1.08;
  return { cx: (best.x0 + best.x1) / 2 / s, cy: (best.y0 - 2 + fhp / 2) / s + cw * 1.25 * 0.03, cw };
}

// ---------- Delaunay (Bowyer-Watson) ----------
function delaunay(P) {
  const n = P.length, big = 1e5;
  const pts = P.concat([[-big, -big], [big, -big], [0, big]]);
  let tris = [[n, n + 1, n + 2]];
  const cc = (t) => { const [a, b, c] = t.map((i) => pts[i]); const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
    const ux = ((a[0] ** 2 + a[1] ** 2) * (b[1] - c[1]) + (b[0] ** 2 + b[1] ** 2) * (c[1] - a[1]) + (c[0] ** 2 + c[1] ** 2) * (a[1] - b[1])) / d;
    const uy = ((a[0] ** 2 + a[1] ** 2) * (c[0] - b[0]) + (b[0] ** 2 + b[1] ** 2) * (a[0] - c[0]) + (c[0] ** 2 + c[1] ** 2) * (b[0] - a[0])) / d;
    return [ux, uy, (a[0] - ux) ** 2 + (a[1] - uy) ** 2]; };
  let circ = tris.map(cc);
  for (let i = 0; i < n; i++) {
    const p = pts[i], bad = [], keep = [], keepC = [];
    tris.forEach((t, k) => { const c = circ[k]; ((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 < c[2] ? bad : keep).push(t); if (!((p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 < c[2])) keepC.push(c); });
    const edges = new Map();
    for (const t of bad) for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const key = a < b ? a + ',' + b : b + ',' + a; edges.set(key, edges.has(key) ? null : [a, b]); }
    for (const e of edges.values()) if (e) { const t = [e[0], e[1], i]; keep.push(t); keepC.push(cc(t)); }
    tris = keep; circ = keepC;
  }
  return tris.filter((t) => t[0] < n && t[1] < n && t[2] < n);
}

// ---------- rendu low poly d'un recadrage ----------
// src : canevas déjà recadré au format 4:5. Renvoie { canvas, url, skin, hair }.
export function lowPolyFace(src) {
  const W = FACE_W, H = FACE_H;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(src, 0, 0, W, H);
  const img = g.getImageData(0, 0, W, H), d = img.data;
  // niveaux auto (contraste) sur l'ovale du visage
  const L = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (((x / W - OV.cx) / OV.rx) ** 2 + ((y / H - OV.cy) / OV.ry) ** 2 < 1) { const i = (y * W + x) * 4; L.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]); } }
  L.sort((a, b) => a - b); const lo = L[Math.floor(L.length * 0.02)] ?? 0, hi = L[Math.floor(L.length * 0.98)] ?? 255, k = 255 / Math.max(40, hi - lo);
  for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) d[i + j] = clamp((d[i + j] - lo) * k, 0, 255);
  // couleurs de peau (joues) et de cheveux (haut du front)
  const skin = sampleColor(d, W, W * 0.24, H * 0.6, W * 0.34, H * 0.68).map((v, i) => (v + sampleColor(d, W, W * 0.66, H * 0.6, W * 0.76, H * 0.68)[i]) / 2);
  const hair = sampleColor(d, W, W * 0.38, H * 0.09, W * 0.62, H * 0.14);
  // hors de l'ovale : on remplace le fond de la photo par la peau (côtés, menton) ou les cheveux (haut)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const e = ((x / W - OV.cx) / OV.rx) ** 2 + ((y / H - OV.cy) / OV.ry) ** 2; if (e <= 1) continue;
    const t = clamp((e - 1) / 0.35, 0, 1), tt = t * t * (3 - 2 * t), tgt = y < H * 0.3 ? hair : skin, i = (y * W + x) * 4;
    for (let j = 0; j < 3; j++) d[i + j] = d[i + j] * (1 - tt) + tgt[j] * tt;
  }
  // points : bords, grille légèrement décalée, et beaucoup de points sur les contours marqués (yeux, nez, bouche)
  const gray = new Float32Array(W * H); for (let i = 0; i < W * H; i++) gray[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  const blur = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += gray[(y + dy) * W + x + dx]; blur[y * W + x] = s / 9; }
  const cand = [];
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = y * W + x, gx = blur[i + 1] - blur[i - 1], gy = blur[i + W] - blur[i - W], e = ((x / W - OV.cx) / OV.rx) ** 2 + ((y / H - OV.cy) / OV.ry) ** 2;
    const m = Math.hypot(gx, gy) * (e < 1 ? 1 : 0.25); if (m > 6) cand.push([m, x, y]);
  }
  cand.sort((a, b) => b[0] - a[0]);
  let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const P = [], occ = new Uint8Array(W * H), mark = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && dx * dx + dy * dy <= r * r) occ[yy * W + xx] = 1; } };
  for (const [, x, y] of cand) { if (P.length > 330) break; if (occ[y * W + x]) continue; P.push([x, y]); mark(x, y, 3); }
  const XS = [...Array(13).keys()].map((i) => i * 10).concat([W]), YS = [...Array(17).keys()].map((i) => i * 10);
  for (const y of YS) for (const x of XS) { const px = x === 0 || x >= W ? x : clamp(x + (rnd() - 0.5) * 6, 1, W - 1), py = y === 0 || y >= H ? y : clamp(y + (rnd() - 0.5) * 6, 1, H - 1); const xi = Math.round(clamp(px, 0, W - 1)), yi = Math.round(clamp(py, 0, H - 1));
    if (x === 0 || y === 0 || x >= W || y >= H || !occ[yi * W + xi]) { P.push([Math.min(px, W), Math.min(py, H)]); mark(xi, yi, 3); } }
  const tris = delaunay(P);
  // couleur moyenne de chaque facette
  const out = document.createElement('canvas'); out.width = W; out.height = H; const o = out.getContext('2d');
  const B = [[1 / 3, 1 / 3], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2], [0.45, 0.45], [0.1, 0.45], [0.45, 0.1]];
  for (const t of tris) {
    const [a, b, cc] = t.map((i) => P[i]); let r = 0, gg = 0, bb = 0;
    for (const [u, v] of B) { const x = clamp(Math.round(a[0] + (b[0] - a[0]) * u + (cc[0] - a[0]) * v), 0, W - 1), y = clamp(Math.round(a[1] + (b[1] - a[1]) * u + (cc[1] - a[1]) * v), 0, H - 1), i = (y * W + x) * 4; r += d[i]; gg += d[i + 1]; bb += d[i + 2]; }
    const col = `rgb(${Math.round(r / B.length)},${Math.round(gg / B.length)},${Math.round(bb / B.length)})`;
    o.fillStyle = col; o.strokeStyle = col; o.lineWidth = 0.7; o.beginPath(); o.moveTo(a[0], a[1]); o.lineTo(b[0], b[1]); o.lineTo(cc[0], cc[1]); o.closePath(); o.fill(); o.stroke();
  }
  return { canvas: out, url: out.toDataURL('image/jpeg', 0.88), skin: rgbInt(skin), hair: rgbInt(hair), tris: tris.length };
}

// ---------- éditeur : choisir une photo, la cadrer, valider ----------
// root : élément qui reçoit l'éditeur ; done(result | null) quand le joueur valide ou retire sa photo
export function photoEditor(root, current, done, markup = true) {
  if (markup) root.innerHTML = `<div class="face">
      <div class="crop" id="crop"><canvas width="180" height="225"></canvas><div class="guide"></div></div>
      <div style="text-align:center">
        <canvas class="facepv" id="facepv" width="${FACE_W}" height="${FACE_H}"></canvas>
        <div class="hint" style="max-width:220px">Place les yeux sur la ligne et le visage dans l’ovale. Glisser = déplacer, molette = zoom.</div>
        <input type="range" id="fzoom" min="0.25" max="2.2" step="0.01" value="1">
      </div></div>
      <div class="line"><label class="tag" style="background-image:var(--wood1)">Choisir une photo<input type="file" accept="image/*" id="ffile" hidden></label>
      <button class="tag" id="fok" style="background-image:var(--wood3)" disabled>Garder ce visage</button>
      <button class="tag" id="fdel" style="background-image:var(--wood2)"${current ? '' : ' disabled'}>Visage dessiné</button></div>`;
  const cv = root.querySelector('#crop canvas'), cg = cv.getContext('2d'), pv = root.querySelector('#facepv'), pg = pv.getContext('2d');
  const crop = document.createElement('canvas'); crop.width = 256; crop.height = 320;
  let img = null, fr = null, base = 1, result = null, timer = 0;
  if (current) { const e = faceImage(current, () => pg.drawImage(e.el, 0, 0, FACE_W, FACE_H)); if (e.ready) pg.drawImage(e.el, 0, 0, FACE_W, FACE_H); }
  const draw = () => {
    if (!img) return; const ch = fr.cw * 1.25;
    cg.fillStyle = '#1a0e06'; cg.fillRect(0, 0, 180, 225);
    cg.drawImage(img, fr.cx - fr.cw / 2, fr.cy - ch / 2, fr.cw, ch, 0, 0, 180, 225);
    clearTimeout(timer); timer = setTimeout(() => {
      const cx = crop.getContext('2d'); cx.fillStyle = '#000'; cx.fillRect(0, 0, 256, 320); cx.drawImage(img, fr.cx - fr.cw / 2, fr.cy - ch / 2, fr.cw, ch, 0, 0, 256, 320);
      result = lowPolyFace(crop); pg.clearRect(0, 0, FACE_W, FACE_H); pg.drawImage(result.canvas, 0, 0); root.querySelector('#fok').disabled = false;
    }, 90);
  };
  root.querySelector('#ffile').onchange = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = async () => { img = im; fr = await autoFrameBest(im); base = fr.cw; root.querySelector('#fzoom').value = 1; draw(); URL.revokeObjectURL(url); };
    im.src = url;
  };
  let drag = null;
  cv.parentElement.addEventListener('pointerdown', (e) => { if (!img) return; drag = [e.clientX, e.clientY]; cv.parentElement.setPointerCapture(e.pointerId); });
  cv.parentElement.addEventListener('pointermove', (e) => { if (!drag) return; const s = fr.cw / (cv.clientWidth || 180); fr.cx -= (e.clientX - drag[0]) * s; fr.cy -= (e.clientY - drag[1]) * s; drag = [e.clientX, e.clientY]; draw(); });
  cv.parentElement.addEventListener('pointerup', () => { drag = null; });
  const zoom = (z) => { if (!img) return; fr.cw = base / z; root.querySelector('#fzoom').value = z; draw(); };
  root.querySelector('#fzoom').oninput = (e) => zoom(+e.target.value);
  cv.parentElement.addEventListener('wheel', (e) => { if (!img) return; e.preventDefault(); zoom(clamp(+root.querySelector('#fzoom').value * (e.deltaY > 0 ? 0.94 : 1.06), 0.25, 2.2)); }, { passive: false });
  root.querySelector('#fok').onclick = () => { if (result) done({ photo: result.url, skin: result.skin, hair: result.hair }); };
  root.querySelector('#fdel').onclick = () => done(null);
  return { load: (im) => { img = im; fr = autoFrame(im); base = fr.cw; draw(); }, get result() { return result; } };
}
