// Étape 1 — page de test locale : humains ragdoll ivres qui se mettent des baffes.
import R from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import GUI from 'lil-gui';
import { Sim, ROOM } from '../shared/sim/world.js';
import { CFG, JOINTS } from '../shared/sim/config.js';
import * as MM from '../shared/sim/math.js';
import { STATE } from '../shared/sim/humanoid.js';
import { botThink, npcThink, populateSaloon, banjoFrame } from '../shared/sim/bot.js';
import { GROUP, groups } from '../shared/sim/config.js';
import { buildHumanParts, drawFace, facetMat, facetUV, block, prism, plankTex, wallTex, curtainGeom, canvasTex, airbrush } from './art.js';
import { Fx, pickWord, WORDS, headHit, headUpdate } from './fx.js';
import { SoundEngine } from './audio.js';
import BANJO_MP3 from './banjo_mp3.js';
import { createRound, tickRound, modeBotThink, ARENA_OF, activeZone } from '../shared/game/modes.js';
import { desertY as desertYc } from '../shared/sim/desertmap.js';
import { TRAIN, trainFrame, mapPoint, frameQuat } from '../shared/game/train.js';
import { isTouch, touch, initTouch, touchTick } from './touch.js';
import { killcamsOn } from './prefs.js';
import { GameFlow, loadOutfit } from './game.js';
import { applySnapshot, applyHumanMeta, SNAP_RATE, INPUT_RATE } from '../shared/net/proto.js';
import { modeNetIn, applyColsState } from '../shared/net/modenet.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import cartGlb from './models/wagonnet-mine.glb';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sceneryMesh, hasScenery, rockMesh } from './scenery.js';
import { nearFreeChair } from '../shared/game/modes2.js';
import { LASSO, ropeFrom, pickThrowAim } from '../shared/game/lasso.js';
import { MINE, MINE_DEFAULTS, loadMineSettings, saveMineSettings, applySettings as applyCartSettings, wheelPose, CART } from '../shared/sim/minecart.js';
loadMineSettings(globalThis.localStorage);

// Fusion des maillages qui partagent un matériau (beaucoup moins d'appels de dessin : décor fixe, meubles)
function bakeGeo(mesh, m4) {
  let g = mesh.geometry.clone().applyMatrix4(m4); if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
function mergeMeshes(meshes, toLocal) {
  const buckets = new Map();
  for (const { mesh, m4 } of meshes) { const k = mesh.material.uuid + (mesh.castShadow ? 'c' : '') + (mesh.receiveShadow ? 'r' : ''); if (!buckets.has(k)) buckets.set(k, { mat: mesh.material, cs: mesh.castShadow, rs: mesh.receiveShadow, geos: [] }); buckets.get(k).geos.push(bakeGeo(mesh, m4)); }
  const out = [];
  for (const b of buckets.values()) { const g = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false); if (!g) continue; const m = new THREE.Mesh(g, b.mat); m.castShadow = b.cs; m.receiveShadow = b.rs; out.push(m); }
  return out;
}

await R.init();
document.getElementById('loading')?.remove();

// ---------- Simulation ----------
let sim, humans, player;
// ---------- Réglages du joueur (gardés d'une session et d'une version à l'autre) ----------
const SETTINGS_KEY = 'baffes-ivres-reglages';
const DEFAULT_CFG = JSON.parse(JSON.stringify(CFG)), DEFAULT_JOINTS = JSON.parse(JSON.stringify(JOINTS));
function userSettingsDiff() {
  const out = { CFG: {}, JOINTS: {}, opts: {} };
  for (const k in CFG) if (typeof CFG[k] !== 'object' && CFG[k] !== DEFAULT_CFG[k]) out.CFG[k] = CFG[k];
  for (const j in JOINTS) for (const k in JOINTS[j]) if (JOINTS[j][k] !== DEFAULT_JOINTS[j][k]) (out.JOINTS[j] = out.JOINTS[j] || {})[k] = JOINTS[j][k];
  for (const k of ['mouseSens', 'shoulder', 'gestureAmp', 'gestureSpeed', 'spectators', 'seated']) if (typeof opts !== 'undefined' && opts[k] !== DEFAULT_OPTS[k]) out.opts[k] = opts[k];
  return out;
}
function saveUserSettings() {
  const d = userSettingsDiff();
  // on garde aussi les anciens réglages enregistrés (une clé qu'on ne trouve plus dans cette version reste mémorisée)
  let prev = {}; try { prev = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch (_) {}
  const merged = { CFG: { ...(prev.CFG || {}), ...d.CFG }, JOINTS: { ...(prev.JOINTS || {}), ...d.JOINTS }, opts: { ...(prev.opts || {}), ...d.opts } };
  for (const k in merged.CFG) if (k in CFG && CFG[k] === DEFAULT_CFG[k]) delete merged.CFG[k];   // remis à la valeur par défaut
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged)); } catch (_) {}
}
function loadUserSettings() {
  let s = null; try { s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); } catch (_) {}
  if (!s) return 0; let n = 0;
  for (const k in s.CFG || {}) if (k in CFG) { CFG[k] = s.CFG[k]; n++; }
  for (const j in s.JOINTS || {}) if (JOINTS[j]) { Object.assign(JOINTS[j], s.JOINTS[j]); n++; }
  for (const k in s.opts || {}) { opts[k] = s.opts[k]; n++; }
  return n;
}
const SPAWNS = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.2, h: -2.2 }];
const COLORS = [0xe07a3a, 0x4a7fd0, 0x4fae6a];
const opts = { music: true, musicVol: 1.6, sfx: true, sfxVol: 0.9, fighters: 4, spectators: 4, seated: 8, extraHumans: true, botsAttack: true, slowmo: false, debug: false, mouseSens: 0.0025, shoulder: 0.45, noLock: false, noLockClick: false, mouseCapture: true, edgeTurn: 2.2, hitDiag: false };
// téléphone : un saloon un peu moins peuplé (fluidité), pas de capture de souris
if (isTouch) Object.assign(opts, { spectators: 2, seated: 5, mouseCapture: false });
opts.gestureAmp = 300; opts.gestureSpeed = 2000;   // px d'ampleur / px par seconde pour une poussée maximale
const DEFAULT_OPTS = { ...opts };
const nUserSettings = loadUserSettings();

let G = null;      // déroulé du jeu (menus, série)
// en ligne : la simulation locale ne calcule rien, elle reçoit les poses du serveur (autorité serveur)
const net = { active: false, byNid: new Map(), lastSnap: 0, inT: 0 };
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
function netRound(m, you) {
  sim = new Sim(R, { arena: ARENA_OF[m.spec.mode] });
  round = createRound(sim, R, { ...m.spec, rng: seeded(m.seed || 1) }); round.net = true;
  net.byNid = new Map(sim.props.map((o) => [o.nid, o]));
  // reprise en cours de manche : on aligne les objets sur ceux du serveur
  if (m.resync && m.props) { const keep = new Set(m.props.map((p) => p.nid)); for (const o of [...sim.props]) if (!keep.has(o.nid)) sim.removeProp(o); for (const p of m.props) if (!net.byNid.has(p.nid) && p.def) netSpawn(p); }
  humans = [...sim.humans]; player = humans[m.pidIndex[you]] || humans[0];
  net.active = true; net.lastSnap = performance.now();
  buildViews(); camOverride = null; winnerShown = null; director.shot = null;
  const t = player.parts.trunk.rb.translation(); camYaw = Math.atan2(-Math.sin(player.heading), -Math.cos(player.heading)); camTarget.set(t.x, t.y + 0.45, t.z); camDistS = camDist;
  return round;
}
function netSpawn(p) { const o = sim.addBody({ ...p.def, cols: p.def.cols.map((c) => ({ ...c })) }); o.nid = p.nid; o.ammo = p.ammo; o.full = false; net.byNid.set(p.nid, o); }
function netState(m, R0) {
  if (!net.active) return;
  for (const p of m.sp || []) if (!net.byNid.has(p.nid)) netSpawn(p);
  for (const id of m.rm || []) { const o = net.byNid.get(id); if (o && !o.removed) sim.removeProp(o); net.byNid.delete(id); }
  m.h.forEach((hm, i) => { const h = sim.humans[i]; if (h) applyHumanMeta(h, hm, net.byNid); });
  for (const e of m.ev || []) sim.events.push(e);
  if (m.mt != null) { sim.musicT = m.mt; snd.syncTo?.(m.mt); }
  if (m.rs && R0) { const S = m.rs; Object.assign(R0, { t: S.t, over: S.over, winner: S.winner, turn: S.turn, zoneIdx: S.zoneIdx }); if (S.shooters) R0.shooters = new Set(S.shooters);
    for (const p of S.players) { let r = R0.players.find((x) => x.pid === p.pid);
      // client entré dans la bagarre (Dernier debout) : il apparaît aussi chez nous
      if (!r && sim.humans[p.i]) { const h = sim.humans[p.i]; h.outfit ||= { topColor: h.color, name: p.name }; r = { pid: p.pid, name: p.name, bot: true, joined: true, h, i: R0.players.length, stats: {}, score: 0 }; R0.players.push(r); R0.byIdx.set(h.index, r); }
      if (r) { r.score = p.score; r.stats = p.stats; r.outside = p.outside; } }
    if (S.zones && R0.zones) S.zones.forEach((z, i) => Object.assign(R0.zones[i], z));
    if (S.ex) modeNetIn(R0, S.ex, net.byNid); }
}
function netSnap(buf) { if (!net.active) return; applySnapshot(sim, buf, net.byNid); syncProps(); for (const v of bodyViews) snapshot(v); net.lastSnap = performance.now(); }
function netSendInput(dt) {
  if (!net.active || !G?.net || G.state !== 'play') return;
  net.inT += dt; if (net.inT < 1 / INPUT_RATE) return; net.inT = 0;
  const i = player.input; G.net.send({ t: 'input', i: { x: i.x, z: i.z, lat: i.lat, pick: i.pick, cart: i.cart, aimYaw: i.aimYaw, aimPitch: i.aimPitch, aimPoint: i.aimPoint, attack: i.attack, attackSeq: i.attackSeq, grab: i.grab, kick: i.kick, jump: i.jump, sprint: i.sprint, drink: i.drink, push: i.push, getup: i.getup, shove: i.shove } });
  i.shove = null;
}
let round = null;   // manche en cours (série) ; null en bac à sable
function buildSim() {
  sim = new Sim(R); round = null;
  humans = [];
  // le joueur (avec sa tenue), puis le saloon : combattants, spectateurs debout, clients attablés
  const of = loadOutfit();
  player = sim.addHuman({ position: { x: 0.3, y: 0, z: -2.6 }, heading: Math.PI, color: of.topColor });
  player.role = 'player'; player.outfit = of; player.hat = of.hat !== 'aucun' ? of.hatColor : undefined; player.contestant = true; player.name = of.name; humans.push(player);
  if (opts.extraHumans) humans.push(...populateSaloon(sim, R, Math.random, { spectators: opts.spectators, seated: opts.seated, fighters: opts.fighters }));
}
buildSim();

// ---------- Rendu (direction artistique low poly) ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120c08);
scene.fog = new THREE.Fog(0x1e140c, 13, 32);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 100);
scene.add(new THREE.HemisphereLight(0xffe6c4, 0x3a2414, 1.0));
// lumière chaude du dehors (elle entre par les fenêtres de la façade)
const sun = new THREE.DirectionalLight(0xffd29a, 1.5);
sun.castShadow = true;   // (direction : voir SUN_DIR plus bas)
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005;
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 30 });
scene.add(sun);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// textures du décor
const floorTex = plankTex(0x7a5233, 8, 64, false, 3); floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(7, 7);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.half * 2, ROOM.half * 2), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const ceilTex = plankTex(0x3a2414, 8, 64, true, 9); ceilTex.wrapS = ceilTex.wrapT = THREE.RepeatWrapping; ceilTex.repeat.set(6, 6);
const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.half * 2, ROOM.half * 2), new THREE.MeshStandardMaterial({ map: ceilTex, roughness: 0.95 }));
ceiling.rotation.x = Math.PI / 2; ceiling.position.y = ROOM.wallH * 2; scene.add(ceiling);
const WALLTEX = wallTex(4, ROOM.wallH * 2);
const balconyTex = plankTex(0x6e4a2c, 8, 64, false, 5); balconyTex.wrapS = balconyTex.wrapT = THREE.RepeatWrapping;
const woodGrain = (g, w, h) => { g.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 3; y < h; y += 5) g.fillRect(0, y, w, 1); };

let bodyViews = [], wallViews = [];
// meuble tenu en vue subjective : transparent (il ne cache jamais les pigeons), il redevient opaque dès qu'il part
const fpEye = new THREE.Vector3(), ghosted = new Set();
function setGhost(o, on) { const g = o.view; if (!g) return;
  g.traverse((m) => { if (!m.isMesh) return;
    if (on) { if (!m.userData.mat0) m.userData.mat0 = m.material; const c = m.userData.mat0.clone(); c.transparent = true; c.opacity = 0.22; c.depthWrite = false; m.material = c; m.castShadow = false; }
    else if (m.userData.mat0) { m.material.dispose?.(); m.material = m.userData.mat0; m.userData.mat0 = null; m.castShadow = true; } }); }
const mat = (c, o) => facetMat(c, o);
function geomFor(shape, size) {
  if (shape === 'box') return block(size[0] * 2, size[1] * 2, size[2] * 2);
  if (shape === 'capsule') return prism(size[1], size[1], size[0] * 2 + size[1], 6);
  if (shape === 'cyl') return prism(size[1], size[1], size[0] * 2, size[1] > 0.2 ? 10 : size[1] > 0.06 ? 8 : 6);
  if (shape === 'cone') return facetUV(new THREE.ConeGeometry(size[0], size[1], 7, 1));
  return facetUV(new THREE.IcosahedronGeometry(size[0], 0));
}
const viewRoot = new THREE.Group(); scene.add(viewRoot);
// effets visuels (sang, bulles, échardes, poussière) : dans le repère de la simulation ; au Train fou, ce groupe est replacé
// sur la voie du désert au niveau du joueur (trainMapView)
const fxRoot = new THREE.Group(); scene.add(fxRoot);
let lampCount = 0;
// enseignes et affiches western (texte peint)
function signMesh(d) {
  const W = 256, Hh = Math.round(256 * d.size[1] / d.size[0]);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const g = cv.getContext('2d');
  if (d.poster) {
    airbrush(g, W, Hh, 0xe0cc98, { edge: 0.45, hi: 0.1, noise: 0.12, seed: 7 });
    g.strokeStyle = '#6a4a20'; g.lineWidth = 6; g.strokeRect(6, 6, W - 12, Hh - 12);
    g.fillStyle = '#3a2410'; g.textAlign = 'center'; g.font = `900 ${W * 0.2}px Georgia, serif`; g.fillText(d.text, W / 2, Hh * 0.2);
    g.fillStyle = '#5a4020'; g.beginPath(); g.arc(W / 2, Hh * 0.47, W * 0.14, 0, 7); g.fill(); g.fillRect(W * 0.28, Hh * 0.56, W * 0.44, Hh * 0.18);
    g.fillRect(W * 0.3, Hh * 0.33, W * 0.4, W * 0.03); g.fillRect(W * 0.4, Hh * 0.27, W * 0.2, W * 0.08);
    g.font = `bold ${W * 0.075}px Georgia, serif`; g.fillStyle = '#3a2410'; g.fillText(d.sub, W / 2, Hh * 0.86);
  } else {
    airbrush(g, W, Hh, new THREE.Color(d.bg || '#3a2010').getHex(), { edge: 0.5, hi: 0.12, noise: 0.1, seed: 8 });
    g.strokeStyle = d.fg || '#f0c860'; g.lineWidth = 5; g.strokeRect(6, 6, W - 12, Hh - 12);
    g.fillStyle = d.fg || '#f0c860'; g.textAlign = 'center'; g.font = `900 ${Hh * 0.5}px Georgia, serif`; g.fillText(d.text, W / 2, Hh * 0.58);
    if (d.sub) { g.font = `italic ${Hh * 0.17}px Georgia, serif`; g.fillText(d.sub, W / 2, Hh * 0.86); }
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  return new THREE.Mesh(new THREE.PlaneGeometry(d.size[0], d.size[1]), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }));
}
// porte d'une chambre à l'étage
function doorMesh(d) {
  const g = new THREE.Group(), [w, hh] = d.size, fr = mat(0x3a2010), pan = mat(0x6a3a1a, { pattern: (c, W, H) => { c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(4, 4, W - 8, H * 0.4); c.fillRect(4, H * 0.52, W - 8, H * 0.42); c.fillStyle = 'rgba(255,220,160,0.15)'; c.fillRect(6, 6, W - 12, 2); } });
  const p = new THREE.Mesh(block(w, hh, 0.05), pan); g.add(p);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(block(0.08, hh + 0.08, 0.08), fr); m.position.x = s * (w / 2 + 0.04); g.add(m); }
  const top = new THREE.Mesh(block(w + 0.24, 0.1, 0.09), fr); top.position.y = hh / 2 + 0.05; g.add(top);
  const knob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.03, 0), mat(0xc8a040, { metal: 0.6, rough: 0.4 })); knob.position.set(w * 0.38, 0, 0.04); g.add(knob);
  g.position.set(...d.pos); g.rotation.y = Math.PI; return g;
}
// ---------- Lumière du dehors : un seul soleil, des rayons cohérents avec chaque ouverture ----------
// Le soleil est dehors, haut, côté façade (z < 0) et côté rue des portes (x > 0) : la lumière entre par les fenêtres
// de la façade ET par les portes battantes du mur de droite, toutes dans la même direction. Chaque rayon est le volume
// balayé par l'ouverture le long de cette direction jusqu'au sol ; la tache au sol est exactement l'arrivée de ce volume.
const SUN_DIR = new THREE.Vector3(-0.55, -0.62, 0.56).normalize();   // sens de propagation de la lumière
sun.position.set(-SUN_DIR.x * 16, -SUN_DIR.y * 16, -SUN_DIR.z * 16); sun.target.position.set(0, 0, 0); scene.add(sun.target);
const shaftTex = canvasTex(32, 128, (g, w, h) => {
  // fondu le long du rayon (fort à l'ouverture, s'éteint au sol) et bords doux
  for (let y = 0; y < h; y++) { const v = y / h, a = Math.pow(1 - v, 1.3) * Math.min(1, v * 14 + 0.25);
    for (let x = 0; x < w; x++) { const u = x / (w - 1), e = Math.min(1, Math.min(u, 1 - u) * 5); g.fillStyle = `rgba(255,214,150,${(a * e).toFixed(3)})`; g.fillRect(x, y, 1, 1); } }
}, { pixel: false });
// tache au sol avec l'ombre des montants de la fenêtre (même dessin que le cadre)
const patchTex = (bars) => canvasTex(64, 64, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.75); gr.addColorStop(0, 'rgba(255,220,160,1)'); gr.addColorStop(1, 'rgba(255,200,130,0.55)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,0.85)';
  for (const [x0, y0, x1, y1] of bars) g.fillRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h);
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = 'rgba(0,0,0,1)'; g.fillRect(0, 0, w, 1); g.fillRect(0, h - 1, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(w - 1, 0, 1, h);
}, { pixel: false });
const WIN_BARS = [[0.47, 0, 0.53, 1], [0, 0.37, 1, 0.42], [0, 0.77, 1, 0.82]];
const windowViews = [];
function lightShaft(corners, bars, strength = 1) {
  // corners : 4 coins de l'ouverture (monde), dans l'ordre bas-gauche, bas-droite, haut-droite, haut-gauche (vus de l'intérieur)
  const floorHit = (p) => { const t = (p.y - 0.012) / -SUN_DIR.y; return p.clone().addScaledVector(SUN_DIR, t); };
  const F = corners.map(floorHit);
  const pos = [], uv = [];
  for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4], fa = F[i], fb = F[(i + 1) % 4];
    // chaque face latérale : un quad (ouverture -> sol), u en travers, v le long du rayon
    for (const [p, u, v] of [[a, 0, 0], [b, 1, 0], [fb, 1, 1], [a, 0, 0], [fb, 1, 1], [fa, 0, 1]]) { pos.push(p.x, p.y, p.z); uv.push(u, 1 - v); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const shaft = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: shaftTex, transparent: true, opacity: 0.2 * strength, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  shaft.userData.keep = true; shaft.renderOrder = 3; viewRoot.add(shaft);
  // tache au sol : le quadrilatère d'arrivée, avec l'ombre du cadre
  const pg = new THREE.BufferGeometry(), pp = [], pu = [];
  for (const [i, u, v] of [[0, 0, 0], [1, 1, 0], [2, 1, 1], [0, 0, 0], [2, 1, 1], [3, 0, 1]]) { pp.push(F[i].x, F[i].y, F[i].z); pu.push(u, v); }
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2));
  const patch = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: patchTex(bars), transparent: true, opacity: 0.3 * strength, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  patch.userData.keep = true; patch.renderOrder = 2; viewRoot.add(patch);
  // poussière qui flotte dans le rayon
  const N = 60, dp = new Float32Array(N * 3), seeds = [];
  for (let i = 0; i < N; i++) seeds.push([Math.random(), Math.random(), Math.random() * 0.85]);
  const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dgeo, new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.025, transparent: true, opacity: 0.55 * strength, blending: THREE.AdditiveBlending, depthWrite: false }));
  dust.userData.keep = true; dust.visible = FX_ON; viewRoot.add(dust);
  windowViews.push({ shaft, patch, dust, seeds, corners, F });
}
function updateDust(t) {
  if (!FX_ON) return;
  for (const w of windowViews) { const a = w.dust.geometry.attributes.position, C = w.corners, F = w.F;
    w.seeds.forEach(([u0, v0, s0], i) => { const u = (u0 + 0.03 * Math.sin(t * 0.2 + i)) % 1, v = (v0 + t * 0.01 * (0.5 + u0)) % 1, s = (s0 + 0.02 * Math.sin(t * 0.3 + i * 1.7)) % 1;
      // point dans l'ouverture (u, v) puis avancé le long du rayon (s)
      const bx = C[0].x + (C[1].x - C[0].x) * u + (C[3].x - C[0].x) * v, by = C[0].y + (C[1].y - C[0].y) * u + (C[3].y - C[0].y) * v, bz = C[0].z + (C[1].z - C[0].z) * u + (C[3].z - C[0].z) * v;
      const fx = F[0].x + (F[1].x - F[0].x) * u + (F[3].x - F[0].x) * v, fy = F[0].y + (F[1].y - F[0].y) * u + (F[3].y - F[0].y) * v, fz = F[0].z + (F[1].z - F[0].z) * u + (F[3].z - F[0].z) * v;
      a.setXYZ(i, bx + (fx - bx) * s, by + (fy - by) * s, bz + (fz - bz) * s); });
    a.needsUpdate = true; }
}
function addWindow(x, y, w, h) {
  const z = -ROOM.half + 0.03, g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xfff0cc })); g.add(glass);
  const fr = mat(0x3a2010);
  for (const k of [-0.5, 0, 0.5]) { const v = new THREE.Mesh(block(0.05, h, 0.06), fr); v.position.x = k * w; g.add(v); }
  for (const k of [-0.5, -0.1, 0.3, 0.5]) { const v = new THREE.Mesh(block(w, 0.05, 0.06), fr); v.position.y = k * h; g.add(v); }
  const sill = new THREE.Mesh(block(w + 0.2, 0.06, 0.16), fr); sill.position.y = -h / 2 - 0.03; g.add(sill);
  g.position.set(x, y, z); viewRoot.add(g);
  // ouverture vue de l'intérieur (on regarde vers -z) : la gauche est en +x
  const V = (dx, dy) => new THREE.Vector3(x + dx, y + dy, z + 0.02);
  lightShaft([V(w / 2, -h / 2), V(-w / 2, -h / 2), V(-w / 2, h / 2), V(w / 2, h / 2)], WIN_BARS, 1);
}
// cordes des lustres
let ropeLines = [];
const SPOTLIGHT_COUNT = 4;
function buildViews() {
  viewRoot.clear(); bodyViews = []; wallViews = []; lampCount = 0; windowViews.length = 0;
  for (const h of humans) {
    const P = buildHumanParts(h);
    h.view = { feet: [], hands: {}, faceTex: P.faceTex, look: P.look, face: {}, bruise: 0, blackEye: 0, hurtT: -9, groups: {}, dripT: 0 };
    for (const p of h.list) {
      const g = new THREE.Group();
      const meshes = P.out[p.name] || [];
      if (p.name === 'head') {
        // la tête est dans un nœud déformable (écrasement cartoon) ; le chapeau suit
        const dn = new THREE.Group(); dn.matrixAutoUpdate = false; for (const m of meshes) dn.add(m);
        if (P.hat) { P.hat.position.set(0, 0.098, -0.005); P.hat.rotation.x = -0.12; dn.add(P.hat); }
        g.add(dn); h.view.headNode = dn; h.view.headFx = {};
      } else for (const m of meshes) g.add(m);
      if (meshes.fist) { const side = p.name.endsWith('L') ? 'L' : 'R'; const mm = meshes.fist[0].material.clone(), mf = meshes.fist[1].material.clone(); meshes.fist[0].material = mm; meshes.fist[2].material = mm; meshes.fist[1].material = mf; h.view.hands[side] = [mm, mf]; }
      // fusion par matériau (moins d'appels de dessin) ; les petites pièces ne projettent pas d'ombre
      const mergeIn = (grp) => { const list = grp.children.filter((m) => m.isMesh).map((m) => { m.updateMatrix(); const small = m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere); m.castShadow = small.radius > 0.05; return { mesh: m, m4: m.matrix }; }); for (const x of list) grp.remove(x.mesh); for (const m of mergeMeshes(list)) grp.add(m); };
      if (p.name === 'head') { if (P.hat) { P.hat.updateMatrix(); const hl = P.hat.children.map((m) => { m.updateMatrix(); return { mesh: m, m4: P.hat.matrix.clone().multiply(m.matrix) }; }); h.view.headNode.remove(P.hat); for (const m of mergeMeshes(hl)) h.view.headNode.add(m); } mergeIn(h.view.headNode); }
      else mergeIn(g);
      for (const m of g.children) m.userData = { rb: p.rb, human: h, part: p.name };
      viewRoot.add(g); bodyViews.push({ mesh: g, rb: p.rb, human: h }); h.view.groups[p.name] = p.name === 'head' ? h.view.headNode : g;
    }
    // jauges au-dessus de la tête (combattants seulement)
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.045), new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false, fog: false }));
    const fg = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.045), new THREE.MeshBasicMaterial({ color: 0x55dd77, depthTest: false, fog: false }));
    fg.position.z = 0.001; bg.add(fg); bg.renderOrder = 10; fg.renderOrder = 11;
    const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.055), new THREE.MeshBasicMaterial({ color: 0x111111, depthTest: false, fog: false }));
    const hpFg = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.055), new THREE.MeshBasicMaterial({ color: 0xe04040, depthTest: false, fog: false }));
    hpFg.position.z = 0.001; hpBg.add(hpFg); hpBg.position.y = 0.07; bg.add(hpBg); hpBg.renderOrder = 10; hpFg.renderOrder = 11;
    viewRoot.add(bg); h.view.bar = bg; h.view.fill = fg; h.view.hp = hpFg;
  }
  // Décor : chaque objet = ses primitives physiques, en facettes
  const compound = compoundView;
  for (const p of sim.props) { const g = compound(p); viewRoot.add(g); p.view = g; bodyViews.push({ mesh: g, rb: p.rb, prop: p }); }
  for (const st of sim.statics) {
    if (st.kind === 'floor' || st.kind === 'stairs') continue;
    if (st.kind === 'terrain') { viewRoot.add(terrainMesh(sim.terrain)); continue; }
    if (st.kind === 'ribbon') { viewRoot.add(ribbonMesh(sim.ribbon)); continue; }
    if (st.cols) { const g = compound(st); const t = st.rb.translation(), q = st.rb.rotation(); g.position.set(t.x, t.y, t.z); g.quaternion.set(q.x, q.y, q.z, q.w); viewRoot.add(g); continue; }
    const t = st.rb.translation();
    if (st.kind === 'balcony') {
      const tx = balconyTex.clone(); tx.repeat.set(st.size[0] * 2 / 1.6, st.size[2] * 2 / 1.6); tx.needsUpdate = true;
      const m = new THREE.Mesh(new THREE.BoxGeometry(st.size[0] * 2, st.size[1] * 2, st.size[2] * 2), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.85, flatShading: true }));
      m.position.set(t.x, t.y, t.z); m.receiveShadow = m.castShadow = true; viewRoot.add(m); continue;
    }
    // murs : lambris + papier peint (texture répétée selon la longueur)
    const tx = WALLTEX.clone(); tx.wrapS = THREE.RepeatWrapping; tx.repeat.set(Math.max(st.size[0], st.size[2]) * 2 / 2.4, 1); tx.needsUpdate = true;
    // mur = une seule face tournée vers l'intérieur (rendu « face arrière transparente ») : vue de dehors, elle n'est pas
    // dessinée, la caméra voit donc la salle à travers ; vue du dedans, c'est un mur plein
    const alongX = st.size[0] > st.size[2], w = (alongX ? st.size[0] : st.size[2]) * 2, hh = st.size[1] * 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.95, side: THREE.FrontSide }));
    if (alongX) { const inner = t.z > 0 ? t.z - st.size[2] : t.z + st.size[2]; m.position.set(t.x, t.y, inner); m.rotation.y = t.z > 0 ? Math.PI : 0; }
    else { const inner = t.x > 0 ? t.x - st.size[0] : t.x + st.size[0]; m.position.set(inner, t.y, t.z); m.rotation.y = t.x > 0 ? -Math.PI / 2 : Math.PI / 2; }
    m.receiveShadow = true; viewRoot.add(m); wallViews.push(m);
  }
  const stepMat = mat(0x6e4628, { pattern: woodGrain }), stepMat2 = mat(0x7a4e2c, { pattern: woodGrain });
  for (const dcr of sim.decor || []) {
    if (hasScenery(dcr.kind)) { const m = sceneryMesh(dcr); if (m) viewRoot.add(m); continue; }
    if (dcr.kind === 'sign') { const m = signMesh(dcr); m.position.set(...dcr.pos); if (dcr.rot) m.rotation.set(...dcr.rot); m.material.side = THREE.DoubleSide; viewRoot.add(m); continue; }
    if (dcr.kind === 'door') { viewRoot.add(doorMesh(dcr)); continue; }
    if (dcr.kind === 'wedge') {
      // flanc de l'escalier (côté salle) : panneau triangulaire lambrissé + limon le long des marches
      const sh = new THREE.Shape(); sh.moveTo(dcr.z0, 0); sh.lineTo(dcr.z1, 0); sh.lineTo(dcr.z1, dcr.h); sh.closePath();
      const geo = facetUV(new THREE.ShapeGeometry(sh)); geo.rotateY(-Math.PI / 2);
      const xs = dcr.open === 'x0' ? dcr.x0 : dcr.x1, sg = dcr.open === 'x0' ? -1 : 1;
      const pm = mat(0x4a2a14, { pattern: (g, w, hh) => { g.fillStyle = 'rgba(0,0,0,0.3)'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, hh); } }).clone(); pm.side = THREE.DoubleSide;
      const pan = new THREE.Mesh(geo, pm); pan.position.x = xs + sg * 0.002; pan.receiveShadow = true; viewRoot.add(pan);
      const L = Math.hypot(dcr.z1 - dcr.z0, dcr.h), str = new THREE.Mesh(block(0.06, 0.16, L), mat(0x3a2010)); str.position.set(xs + sg * 0.03, dcr.h / 2 + 0.05, (dcr.z0 + dcr.z1) / 2); str.rotation.x = -Math.atan2(dcr.h, dcr.z1 - dcr.z0); viewRoot.add(str);
      continue;
    }
    if (dcr.kind === 'curtain') continue;
    if (dcr.kind === 'rug') {
      // tapis navajo (motifs en escalier, pixels visibles)
      const t = canvasTex(48, 32, (g, w, hh) => { g.fillStyle = '#9a5428'; g.fillRect(0, 0, w, hh); g.fillStyle = '#e8d2a0'; g.fillRect(0, 2, w, 2); g.fillRect(0, hh - 4, w, 2);
        g.fillStyle = '#2a1a12'; for (let x = 4; x < w; x += 12) for (let k = 0; k < 5; k++) { g.fillRect(x + k, 8 + k, 8 - 2 * k > 0 ? 2 : 1, 1); g.fillRect(x + k, 22 - k, 2, 1); g.fillRect(x + 10 - k, 8 + k, 2, 1); g.fillRect(x + 10 - k, 22 - k, 2, 1); }
        g.fillStyle = '#7a1e14'; for (let x = 8; x < w; x += 12) g.fillRect(x, 13, 4, 6); g.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 200; i++) g.fillRect((i * 37) % w, (i * 53) % hh, 1, 1); });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(dcr.size[0], dcr.size[1]), new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.set(...dcr.pos); m.receiveShadow = true; viewRoot.add(m); continue;
    }
    if (dcr.light && dcr.shape === 'cyl' && dcr.size[1] < 0.09) {
      // suspension : cordon jusqu'au plafond (ou sous le balcon), abat-jour conique, ampoule
      const [x, y, z] = dcr.pos, top = z > 4.85 && y < 2.6 ? 2.45 : ROOM.wallH * 2, g = new THREE.Group();
      const cord = new THREE.Mesh(new THREE.BoxGeometry(0.012, top - y, 0.012), mat(0x1a1008)); cord.position.y = (top - y) / 2; g.add(cord);
      const shadeM = new THREE.Mesh(facetUV(new THREE.ConeGeometry(0.17, 0.16, 6, 1, true)), mat(0x2e4a2a, { hi: 0.3, rough: 0.5 })); shadeM.material.side = THREE.DoubleSide; shadeM.position.y = 0.02; g.add(shadeM);
      const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), new THREE.MeshBasicMaterial({ color: 0xfff0c0 })); bulb.position.y = -0.05; g.add(bulb);
      g.position.set(x, y, z); viewRoot.add(g);
      if (lampCount++ < 2) { const L = new THREE.PointLight(0xffc27a, 3, 6, 1.5); L.position.set(x, y - 0.25, z); viewRoot.add(L); }
      continue;
    }
    if (dcr.light && dcr.nolight && dcr.shape === 'box' && dcr.size[0] < 0.2) {
      // lanterne murale : cage de métal, verre chaud, petit toit
      const g = new THREE.Group(), iron = mat(0x2a2420, { metal: 0.4, rough: 0.5 });
      const glass = new THREE.Mesh(block(0.11, 0.16, 0.11), new THREE.MeshBasicMaterial({ color: 0xffc860 })); g.add(glass);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const b = new THREE.Mesh(block(0.015, 0.18, 0.015), iron); b.position.set(sx * 0.058, 0, sz * 0.058); g.add(b); }
      const roof = new THREE.Mesh(facetUV(new THREE.ConeGeometry(0.1, 0.08, 4)), iron); roof.position.y = 0.12; roof.rotation.y = Math.PI / 4; g.add(roof);
      const base = new THREE.Mesh(block(0.13, 0.025, 0.13), iron); base.position.y = -0.09; g.add(base);
      g.position.set(...dcr.pos); viewRoot.add(g); continue;
    }
    const m = new THREE.Mesh(geomFor(dcr.shape, dcr.size), dcr.light ? new THREE.MeshBasicMaterial({ color: dcr.color }) : dcr.step ? (dcr.pos[1] * 10 | 0) % 2 ? stepMat : stepMat2 : dcr.metal ? new THREE.MeshStandardMaterial({ color: dcr.color, metalness: 0.9, roughness: 0.15, flatShading: true }) : mat(dcr.color));
    m.position.set(...dcr.pos); if (dcr.rot) m.rotation.set(...dcr.rot, dcr.ord || 'XYZ'); m.receiveShadow = true; if (dcr.step || sim.arena !== 'saloon') m.castShadow = true; viewRoot.add(m);
    if (dcr.light && !dcr.nolight && lampCount++ < 2) { const L = new THREE.PointLight(0xffc27a, 3.5, 6, 1.5); L.position.set(dcr.pos[0], dcr.pos[1] - 0.2, dcr.pos[2]); viewRoot.add(L); }
  }
  // lustres : vraie lumière chaude (ils se balancent, la lumière suit)
  for (const p of sim.props) if (p.lamp) { const L = new THREE.PointLight(0xffb866, 6, 9, 1.4); L.position.y = -0.1; p.view.add(L); }
  applyEnvironment(); buildCartViews();
  // scène : rideaux de velours rouge, lambrequin, toile peinte
  if (sim.arena === 'saloon') {
    const vel = mat(0x8a1414, { edge: 0.6, hi: 0.25, noise: 0.08, seed: 21 }), gold = mat(0xc89a3a, { metal: 0.5, rough: 0.4, hi: 0.4 });
    for (const [x, w] of [[-1.65, 0.9], [1.65, 0.9]]) { const c = new THREE.Mesh(curtainGeom(w, 3.0, 5, 0.1), vel); c.position.set(x, 0.4 + 1.5, -7.38); c.castShadow = true; viewRoot.add(c); }
    const val = new THREE.Mesh(curtainGeom(4.2, 0.55, 14, 0.07), vel); val.position.set(0, 3.2, -7.3); viewRoot.add(val);
    const trim = new THREE.Mesh(block(4.3, 0.08, 0.1), gold); trim.position.set(0, 3.5, -7.28); viewRoot.add(trim);
    const back = canvasTex(64, 40, (g, w, hh) => { const gr = g.createLinearGradient(0, 0, 0, hh); gr.addColorStop(0, '#e8904a'); gr.addColorStop(0.55, '#f6c66a'); gr.addColorStop(0.56, '#a8603a'); gr.addColorStop(1, '#6a3a22'); g.fillStyle = gr; g.fillRect(0, 0, w, hh);
      g.fillStyle = '#7a3a22'; g.fillRect(6, 14, 14, 9); g.fillRect(9, 11, 8, 3); g.fillRect(40, 16, 18, 7); g.fillStyle = '#3a5a2a'; for (const x of [26, 30, 34]) { g.fillRect(x, 17, 2, 8); g.fillRect(x - 2, 19, 2, 2); g.fillRect(x + 2, 18, 2, 2); }
      g.fillStyle = '#fff0b0'; g.fillRect(48, 5, 6, 6); });
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshStandardMaterial({ map: back, roughness: 0.9 })); bd.position.set(0, 1.75, -7.46); viewRoot.add(bd);
  }
  // fenêtres de la façade (en bas, et hautes fenêtres sous le toit)
  if (sim.arena === 'saloon') { addWindow(-4.4, 1.7, 1.0, 1.4); addWindow(4.4, 1.7, 1.0, 1.4); addWindow(-3.2, 4.5, 0.9, 1.3); addWindow(3.2, 4.5, 0.9, 1.3); }
  // tout le décor fixe : fusionné par matériau (murs exceptés : ils deviennent transparents devant la caméra)
  { const dyn = new Set(bodyViews.map((v) => v.mesh)); for (const h of humans) dyn.add(h.view.bar);
    const fixedObjs = viewRoot.children.filter((o) => !dyn.has(o) && !o.isLight && !wallViews.includes(o) && !o.userData.keep);
    const list = []; for (const o of fixedObjs) { o.updateMatrixWorld(true); o.traverse((m) => { if (m.isMesh) list.push({ mesh: m, m4: m.matrixWorld }); }); }
    const merged = mergeMeshes(list); for (const o of fixedObjs) viewRoot.remove(o); for (const m of merged) viewRoot.add(m); }
  ropeLines = (sim.ropes || []).map((r) => { const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]); const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x2a1a0a })); viewRoot.add(l); return { r, l }; });
  for (const v of bodyViews) { v.prevP = new THREE.Vector3(); v.prevQ = new THREE.Quaternion(); v.curP = new THREE.Vector3(); v.curQ = new THREE.Quaternion(); snapshot(v); snapshot(v); }
  fx?.clearDecals?.();
}
// boussole : où aller (zone du Roi de la colline, lanceur des Quilles humaines)
const compassEl = document.getElementById('compass');
function updateCompass() {
  let tgt = null;
  if (round && G?.allowInput() && !round.over) {
    if (round.mode === 'koth') { const z = activeZone(round); if (z) tgt = z; }
    else if (round.mode === 'quilles') { const me = round.players.find((r) => r.h === player); if (me && me.i !== round.thrower) tgt = round.players.find((r) => r.i === round.thrower)?.h.parts.trunk.rb.translation(); }
  }
  compassEl.classList.toggle('on', !!tgt); if (!tgt) return;
  const p = player.parts.trunk.rb.translation(), dx = tgt.x - p.x, dz = tgt.z - p.z;
  if (Math.hypot(dx, dz) < 1.2) { compassEl.classList.remove('on'); return; }
  const fwd = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) }, right = { x: -fwd.z, z: fwd.x };
  compassEl.style.transform = `rotate(${Math.atan2(dx * right.x + dz * right.z, dx * fwd.x + dz * fwd.z)}rad)`;
}
// Décor intérieur (saloon) ou extérieur (canyon des quilles, ville du parcours) : sol, ciel, brouillard, soleil
const groundTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#c8955a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { const c = 150 + (i * 37) % 60; g.fillStyle = `rgba(${c},${c * 0.7 | 0},${c * 0.45 | 0},0.5)`; g.fillRect((i * 53) % w, (i * 97) % h, 1 + i % 2, 1); } });
groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping; groundTex.repeat.set(90, 90);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; ground.visible = false; scene.add(ground);
let envKind = 'saloon';
function applyEnvironment() {
  const out = sim.arena !== 'saloon', O = sim.outdoor || {}; envKind = sim.arena;
  floor.visible = ceiling.visible = !out; ground.visible = out;
  camera.far = out ? (O.far ?? 320) : 100; camera.updateProjectionMatrix();
  if (out) { ground.material.color.set(0xe8e0d4); ground.position.set(sim.arena === 'town' ? 30 : 0, sim.arena === 'bowling' ? -0.95 : sim.arena === 'mine' ? -0.2 : sim.arena === 'canyon' ? -45 : sim.arena === 'desert' ? -3 : 0, sim.arena === 'mine' ? 240 : 15); ground.material.color.set(sim.arena === 'bowling' ? 0xd8b8a0 : sim.arena === 'mine' ? 0x8a9a60 : 0xe8e0d4); scene.background = new THREE.Color(O.sky ?? 0xe8b884); scene.fog = new THREE.Fog(O.sky ?? 0xe8b884, O.fog?.[0] ?? 40, O.fog?.[1] ?? 120); sun.intensity = 2.4; renderer.toneMappingExposure = 1.0; }
  else { scene.background = new THREE.Color(0x120c08); scene.fog = new THREE.Fog(0x1e140c, 13, 32); sun.intensity = 1.5; renderer.toneMappingExposure = 1.15; sun.position.set(-SUN_DIR.x * 16, -SUN_DIR.y * 16, -SUN_DIR.z * 16); sun.target.position.set(0, 0, 0); }
}
// dehors : le soleil (et son cadre d'ombres) suit le joueur
function followSun(p) { if (envKind === 'saloon') return; const y = envKind === 'mine' || envKind === 'desert' || envKind === 'train' ? p.y : 0; sun.target.position.set(p.x, y, p.z); sun.position.set(p.x - SUN_DIR.x * 16, y - SUN_DIR.y * 16, p.z - SUN_DIR.z * 16); }
// sol naturel (canyon) : la grille de hauteurs de la physique, en facettes, couleurs selon la pente et le creux de la piste
// Train de la mine : le ruban de la piste (chaussée de terre battue, talus herbeux et rocheux)
function ribbonMesh(Rb) {
  const { pos, idx, kind, cols } = Rb, col = [], c = new THREE.Color(), road = new THREE.Color(0xa88a62), rut = new THREE.Color(0x8a6e4c), grass = new THREE.Color(0x6a7d42), rock = new THREE.Color(0x8a8070);
  for (let k = 0; k < pos.length / 3; k++) { const j = k % cols, row = (k / cols) | 0, n = 0.9 + 0.2 * (((row * 73856093) ^ (j * 19349663)) % 97) / 97;
    if (kind[k]) { const far = Math.min(Math.abs(j - (cols - 1) / 2) - 5, 6) / 6; c.copy(grass).lerp(rock, MM.clamp(far, 0, 1) * 0.8); }
    else { c.copy(road); const mid = (cols - 1) / 2; if (Math.abs(Math.abs(j - mid) - 2) < 0.6) c.lerp(rut, 0.6); }
    c.multiplyScalar(n); col.push(c.r, c.g, c.b); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g = g.toNonIndexed(); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide })); m.receiveShadow = true; m.userData.keep = true; return m;
}
// Wagonnet : modèle low poly (client/models/wagonnet-mine.glb, fait dans Blender : voir tools/wagonnet). La caisse suit le
// corps physique ; les roues (nœuds roue_*) sont placées chaque image d'après la simulation (suspension, rotation, braquage,
// roue tordue) ; le volant (direction_volant) tourne avec la direction.
let cartModel = null;
new GLTFLoader().parse(cartGlb.buffer.slice(cartGlb.byteOffset, cartGlb.byteOffset + cartGlb.byteLength), '', (g) => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true });
  g.scene.traverse((o) => { if (o.isMesh) { o.material = m; o.castShadow = true; o.receiveShadow = true; } });
  cartModel = g.scene; if (round?.mode === 'mine' && !cartViews.length) buildCartViews();
}, (e) => console.warn('wagonnet : modèle illisible', e));
let cartViews = [];
const WHEEL_NODES = ['roue_avant_gauche', 'roue_avant_droite', 'roue_arriere_gauche', 'roue_arriere_droite'];   // (ordre des roues de la simulation)
function buildCartViews() {
  cartViews = [];
  if (round?.mode !== 'mine' || !cartModel) return;
  for (const r of round.players) {
    const C = r.cart, view = C.o.view; if (!view) continue;
    const m = cartModel.clone(true), root = m.getObjectByName('wagonnet') || m;
    // banc à la couleur du joueur (pour se repérer dans la course)
    const banc = root.getObjectByName('siege_banc'); if (banc) { banc.material = banc.material.clone(); banc.material.vertexColors = false; banc.material.color.set(r.h.outfit?.topColor ?? 0x8a5a30); }
    const ws = WHEEL_NODES.map((n) => { const w = root.getObjectByName(n); w.removeFromParent(); w.position.set(0, 0, 0); w.quaternion.identity(); w.userData.keep = true; viewRoot.add(w); return w; });   // (keep : pas fusionnées avec le décor fixe)
    root.getObjectByName('reperes')?.removeFromParent();
    // son propre wagonnet : l'aileron (haute échelle arrière) devient translucide, sinon il cache le pilote à la caméra de poursuite
    if (r.h === player) root.getObjectByName('caisse_aileron')?.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.3; o.material.depthWrite = false; o.castShadow = true; } });
    view.add(m);
    cartViews.push({ C, ws, volant: root.getObjectByName('direction_volant') });
  }
}
function updateCartViews() {
  for (const V of cartViews) {
    for (let i = 0; i < 4; i++) { const w = wheelPose(V.C, i); V.ws[i].position.set(w.p.x, w.p.y, w.p.z); V.ws[i].quaternion.set(w.q.x, w.q.y, w.q.z, w.q.w); }
    if (V.volant) V.volant.rotation.y = -V.C.steer * 4;   // (démultiplication : un quart de tour de volant pour le braquage max)
  }
}
function terrainMesh(T) {
  const { nr, nc, H, x0, z0, step } = T, pos = [], col = [], idx = [], c = new THREE.Color(), O = sim.outdoor?.terrainColors || {};
  const lane = new THREE.Color(O.lane ?? 0xd09a62), bank = new THREE.Color(O.bank ?? 0xa8643c), pit = new THREE.Color(O.pit ?? 0x9a6a44);
  const hAt = (i, j) => H[i + j * (nr + 1)];
  // carte du désert : sable en bas, ocre puis roche rouge striée sur les pentes et en altitude ; le chemin de la manche en terre
  // battue claire (masque tracé le long de sim.route), la voie ferrée en ballast gris
  let way = null;
  if (T.desert) { way = new Float32Array((nr + 1) * (nc + 1)); const mark = (x, z, rad, v) => { const ci = Math.round((z - z0) / step), cj = Math.round((x - x0) / step), k = Math.ceil(rad / step) + 1;
      for (let i = ci - k; i <= ci + k; i++) for (let j = cj - k; j <= cj + k; j++) { if (i < 0 || j < 0 || i > nr || j > nc) continue; const d = Math.hypot(x0 + j * step - x, z0 + i * step - z), w = MM.clamp((rad + 1.2 - d) / 2.4, 0, 1) * v; const q = i + j * (nr + 1); if (Math.abs(w) > Math.abs(way[q])) way[q] = w; } };
    if (sim.route) for (let s = 0; s <= sim.route.L; s += 2) { const a = sim.route.at(s); mark(a.x, a.z, sim.route.W(s) - 0.6, 1); }
    if (sim.rail) for (let s = 0; s <= sim.rail.L; s += 2) { const a = sim.rail.at(s); if (Math.abs(a.y - desertYc(a.x, a.z)) < 1.5) mark(a.x, a.z, 2.2, -1); } }
  const sand = new THREE.Color(0xd6a46a), ochre = new THREE.Color(0xc07a48), red = new THREE.Color(0x9a4a30), dirt = new THREE.Color(0xe0bc88), ballast = new THREE.Color(0x8a7c6c);
  for (let i = 0; i <= nr; i++) for (let j = 0; j <= nc; j++) {
    const x = x0 + j * step, z = z0 + i * step, y = hAt(i, j); pos.push(x, y, z);
    const sx = (hAt(i, Math.min(nc, j + 1)) - hAt(i, Math.max(0, j - 1))) / (2 * step), sz = (hAt(Math.min(nr, i + 1), j) - hAt(Math.max(0, i - 1), j)) / (2 * step), steep = MM.clamp(Math.hypot(sx, sz) * 1.6 - 0.15, 0, 1);
    const n = 0.92 + 0.16 * (((i * 73856093) ^ (j * 19349663)) % 97) / 97;
    if (T.desert) { const sl = Math.hypot(sx, sz); c.copy(sand).lerp(ochre, MM.clamp(sl * 1.4 - 0.2, 0, 1)).lerp(red, MM.clamp(sl * 1.1 - 0.55, 0, 1) * (0.75 + 0.25 * Math.sin(y * 0.9 + Math.sin(y * 0.23) * 3)));
      c.lerp(ochre, MM.clamp(y / 130, 0, 1) * 0.25); const w = way[i + j * (nr + 1)]; if (w > 0) c.lerp(dirt, w * 0.75); else if (w < 0) c.lerp(ballast, -w * 0.8); }
    else c.copy(z < 0 ? pit : lane).lerp(bank, steep);
    c.multiplyScalar(n); col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) { const a = i * (nc + 1) + j, b = a + 1, d = a + nc + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })); m.receiveShadow = true; m.userData.keep = true; return m;
}
function compoundView(o) { const g = new THREE.Group(); for (const c of o.cols) { if (c.hidden) continue;
    if (c.look === 'skip') continue;
    if (c.look === 'rock') { const m = rockMesh(c.size, c.color ?? 0x9a7a62, (o.nid || 1) * 7 + 3).children[0]; if (c.off) m.position.set(...c.off); m.castShadow = m.receiveShadow = true; g.add(m); continue; }
    const lit = o.lamp && c.color === 0xfff0c8;
    const m = new THREE.Mesh(geomFor(c.shape, c.size), lit ? new THREE.MeshBasicMaterial({ color: 0xfff2c0 }) : mat(c.color ?? 0x888888, o.kind === 'piano' ? { rough: 0.35, hi: 0.35 } : (o.kind === 'verre' || o.kind === 'bouteille') ? { rough: 0.25, hi: 0.45 } : {}));
    if (c.off) m.position.set(...c.off); if (c.rotX) m.rotation.x = c.rotX; if (c.rotY) m.rotation.y = c.rotY; if (c.rotZ) m.rotation.z = c.rotZ; m.castShadow = m.receiveShadow = true; g.add(m); }
    if (g.children.length > 1) { const list = g.children.map((m) => { m.updateMatrix(); return { mesh: m, m4: m.matrix }; }); g.clear(); for (const m of mergeMeshes(list)) g.add(m); }
    return g; }
// objets apparus (débris, verres servis) ou disparus (meubles cassés) : on suit la simulation
// ---------- Vie du saloon : objets dans les mains du barman, clavier et musique du piano, flaques de vomi, trajectoire de lancer ----------
const handItemMat = { glass: new THREE.MeshStandardMaterial({ color: 0xc8e0e8, transparent: true, opacity: 0.75, roughness: 0.15, flatShading: true }), cloth: facetMat(0xeeeae0), liquid: new THREE.MeshBasicMaterial({ color: 0xc8842a }) };
function handItem(kind, color) {
  const g = new THREE.Group();
  if (kind === 'glass') { const m = new THREE.Mesh(prism(0.042, 0.036, 0.11, 6), handItemMat.glass); m.position.y = 0.0; g.add(m); const f = new THREE.Mesh(prism(0.036, 0.032, 0.06, 6), handItemMat.liquid); f.position.y = -0.02; f.name = 'fill'; g.add(f); }
  else if (kind === 'bottle') { const bm = facetMat(color ?? 0x6b4a1e, { rough: 0.25, hi: 0.45 }); const m = new THREE.Mesh(prism(0.04, 0.04, 0.22, 6), bm); const n = new THREE.Mesh(prism(0.014, 0.02, 0.1, 6), bm); n.position.y = 0.16; g.add(m, n); }
  else if (kind === 'cloth') { const m = new THREE.Mesh(block(0.14, 0.02, 0.1), handItemMat.cloth); m.rotation.z = 0.4; g.add(m); }
  return g;
}
const pourStream = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 5), handItemMat.liquid); pourStream.visible = false; scene.add(pourStream);
function updateBarman() {
  pourStream.visible = false;
  for (const h of humans) {
    if (!h.view) continue;
    const A = h.barAnim, V = h.view;
    for (const side of ['L', 'R']) {
      const want = A?.hand?.[side] || null, key = want ? want + (want === 'bottle' ? A.bottle : '') : null;
      if (V['item' + side + 'k'] !== key) {
        if (V['item' + side]) V['item' + side].parent?.remove(V['item' + side]);
        V['item' + side] = null; V['item' + side + 'k'] = key;
        if (want) { const it = handItem(want, A.bottle); it.scale.setScalar(1.6); it.position.set(0, -0.29, 0.02); V.groups['farm' + side]?.add(it); V['item' + side] = it; }
      }
    }
    // la bouteille penche et le liquide coule dans le verre pendant qu'il verse
    if (A?.act === 'pour' && V.itemL && V.itemR) {
      V.itemL.rotation.x = -1.9; const fill = V.itemR.getObjectByName('fill'); if (fill) fill.scale.y = Math.min(1, A.t / CFG.pourTime);
      const a = new THREE.Vector3(), b = new THREE.Vector3(); V.itemL.children[1].getWorldPosition(a); V.itemR.getWorldPosition(b); b.y += 0.04;
      const d = a.distanceTo(b); if (d < 0.6) { pourStream.visible = true; pourStream.position.copy(a).add(b).multiplyScalar(0.5); pourStream.scale.set(1, d, 1); pourStream.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); }
    } else { if (V.itemL) V.itemL.rotation.x = 0; if (V.itemR) { const fill = V.itemR.getObjectByName('fill'); if (fill) fill.scale.y = A?.act === 'place' ? 1 : (A?.act === 'polish' || A?.act === 'polishDirty' || A?.act === 'wash') ? 0.01 : 1; } }
  }
}
// ---------- Son : moteur audio (musique des banjos + bruitages spatialisés) ----------
const snd = new SoundEngine();
function audioInit() { if (!opts.music && !opts.sfx) return; snd.init(BANJO_MP3); snd.setVolumes(opts.music ? opts.musicVol : 0, opts.sfx ? opts.sfxVol : 0); }
// (sur téléphone, seuls certains gestes « débloquent » le son : fin de toucher, clic ; on les écoute tous)
for (const evName of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(evName, audioInit, { capture: true });
// ---------- Banjos : l'instrument est tenu sur la cuisse droite, le manche part vers la main gauche ----------
const banjoMat = { rim: facetMat(0x8a5a2a, { rough: 0.5 }), head: facetMat(0xf0e6cc, { rough: 0.7 }), neck: facetMat(0x4a2a14, { rough: 0.5 }), metal: facetMat(0xc8c0a8, { metal: 0.7, rough: 0.35 }), string: new THREE.LineBasicMaterial({ color: 0xf4f0e0 }) };
function makeBanjo() {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(prism(0.15, 0.15, 0.07, 12), banjoMat.rim); rim.rotation.x = Math.PI / 2; g.add(rim);
  const head = new THREE.Mesh(prism(0.137, 0.137, 0.01, 12), banjoMat.head); head.rotation.x = Math.PI / 2; head.position.z = 0.04; g.add(head);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.147, 0.012, 4, 12), banjoMat.metal); ring.position.z = 0.04; g.add(ring);
  // manche (le long de +x local), tête du manche
  const neck = new THREE.Mesh(block(0.62, 0.045, 0.025), banjoMat.neck); neck.position.set(0.46, 0, 0.03); g.add(neck);
  const peg = new THREE.Mesh(block(0.14, 0.07, 0.03), banjoMat.neck); peg.position.set(0.82, 0, 0.03); peg.rotation.z = 0.12; g.add(peg);
  const sg = new THREE.BufferGeometry().setFromPoints([0, 1, 2, 3, 4].flatMap((k) => [new THREE.Vector3(-0.12, (k - 2) * 0.008, 0.05), new THREE.Vector3(0.78, (k - 2) * 0.006, 0.048)]));
  const strings = new THREE.LineSegments(sg, banjoMat.string); g.add(strings); g.userData.head = head; g.userData.strings = strings;
  return g;
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _m1 = new THREE.Matrix4();
const BFR = banjoFrame(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
function updateBanjos() {
  for (const h of humans) {
    if (!h.isMusician || !h.view) continue;
    // un seul banjo par musicien, accroché au buste (enfant du buste dans la hiérarchie du personnage) : il suit
    // exactement le corps, ses rotations et ses animations, assis comme debout. Recréé avec la vue du personnage.
    if (!h.view.banjo) {
      const B = makeBanjo(), chest = h.view.groups.chest; if (!chest) continue;
      _bx.set(BFR.X.x, BFR.X.y, BFR.X.z); _by.set(BFR.Y.x, BFR.Y.y, BFR.Y.z); _bz.set(BFR.Z.x, BFR.Z.y, BFR.Z.z);
      _m1.makeBasis(_bx, _by, _bz); B.quaternion.setFromRotationMatrix(_m1); B.position.set(BFR.O.x, BFR.O.y, BFR.O.z);
      chest.add(B); h.view.banjo = B;
    }
    const B = h.view.banjo, bj = h.banjo;
    // tenu tant qu'il joue (assis ou debout) ; rangé dans son dos quand il se bat ou qu'il tombe
    B.visible = !!bj && h.role === 'musician';
    if (B.visible) B.userData.strings.position.z = (Math.random() - 0.5) * 0.003 * (bj.act || 0);
  }
  // musique : chaque musicien est la source de sa partie (sa position, son orientation). Elle ne se coupe que s'il ne joue
  // plus (il s'est battu, il est tombé) : sa partie revient dès qu'il reprend.
  const list = [0, 1].map((k) => { const h = humans.find((x) => x.isMusician && (x.musicianIndex || 0) === k);
    if (!h || h.role !== 'musician' || !h.banjo || h.ko) return null;
    const t = h.parts.chest.rb.translation(); return { pos: { x: t.x, y: t.y + 0.1, z: t.z }, yaw: h.heading, playing: true }; });
  // dehors (pas de musiciens) : le banjo joue au loin, comme un phonographe près de la caméra
  if (sim.arena !== 'saloon') { const c = camera.position; for (const k of [0, 1]) list[k] = { pos: { x: c.x + (k ? 3 : -3), y: c.y + 1, z: c.z }, yaw: 0, playing: true }; }
  // Chaise musicale : la musique ne dépend que de la manche (jamais coupée parce qu'un musicien a été bousculé) ;
  // si un banjoïste n'est plus à son poste, sa partie continue depuis la scène
  if (round?.mode === 'chairs') for (const k of [0, 1]) if (!list[k]) { const st = sim.bandStools?.[k], p = st?.rb.translation() || { x: 0, y: 0.6, z: -0.6 }; list[k] = { pos: { x: p.x, y: 1.2, z: p.z }, yaw: 0, playing: true }; }
  snd.updateMusicians(opts.music ? list : [null, null]);
}
// ---------- Bruitages : chaque événement de la simulation devient un son placé là où il se produit ----------
const P3 = (p) => p && { x: p.x, y: p.y, z: p.z };
function soundEvent(ev) {
  if (!snd.ready) return;
  const pos = P3(ev.pos);
  if (ev.type === 'slap') {
    const p = Math.min(1, ev.power ?? 0.5);
    if (ev.projectile) { const o = { mat: ({ verre: 'glass', bouteille: 'glass', chope: 'glass', assiette: 'ceramic', cruche: 'ceramic' })[ev.projectile] || 'wood' }; snd.impact(pos, o.mat, 4 + p * 6, 1); snd.punch(pos, p * 0.6, ev.head); }
    else if (ev.kick) snd.kick(pos, p, ev.kick === 'knee'); else snd.punch(pos, p, ev.head);
    // la foule réagit aux gros coups : surprise, encouragements, peur chez ceux qui sont tout près
    if (p > 0.55 || ev.ko) { const near = humans.filter((h) => !h.ko && h.role !== 'fighter' && h.role !== 'player' && h.parts.head.rb.translation() && dist3(h.parts.head.rb.translation(), ev.pos) < 9).map((h) => P3(h.parts.head.rb.translation()));
      if (near.length) snd.crowd(near.sort(() => Math.random() - 0.5), ev.ko ? 'surprise' : Math.random() < 0.6 ? 'cheer' : 'surprise'); }
  } else if (ev.type === 'push') snd.shove(pos, Math.min(1, (ev.J || 100) / 300));
  else if (ev.type === 'furnBreak') snd.woodBreak(pos, Math.min(1, (ev.J || 100) / 250) * (ev.kind === 'comptoir' ? 1.3 : 1));
  else if (ev.type === 'railBreak') { snd.woodBreak(pos, 1); const near = humans.filter((h) => h.role === 'spectator' || h.role === 'seated').slice(0, 4).map((h) => P3(h.parts.head.rb.translation())); snd.crowd(near, 'surprise'); }
  else if (ev.type === 'break') snd.glassBreak(pos, 0.8, ev.mat === 'ceramic');
  else if (ev.type === 'impact') snd.impact(pos, ev.mat, ev.v, ev.mass);
  else if (ev.type === 'shout') { const h = sim.humans[ev.who]; if (h && ev.kind !== 'sit') snd.shout(P3(h.parts.head.rb.translation()), ev.kind, h.index % 5 === 3); }
  else if (ev.type === 'serve') snd.glassClink(pos, 0.5);
  else if (ev.type === 'drink') snd.gulp(pos);
  else if (ev.type === 'vomit') { const h = sim.humans[ev.who]; if (h) snd.vomit(P3(h.parts.head.rb.translation())); }
  else if (ev.type === 'throw') { const h = sim.humans[ev.who]; if (h) snd.whoosh(P3(h.parts.chest.rb.translation()), ev.power || 0.5); }
  else if (ev.type === 'jouteGo') snd.bell(null, 0.6);
  // Train fou : grincements avant le détachement, choc de l'attelage qui lâche, toit balayé par un tunnel, chute
  else if (ev.type === 'trainWarn') { snd.metalHit(null, 0.45, 3); setTimeout(() => snd.metalHit(null, 0.35, 2), 420); setTimeout(() => snd.metalHit(null, 0.5, 3), 1100); }
  else if (ev.type === 'trainCut') { snd.metalHit(null, 1, 8); snd.woodBreak(null, 0.5); setTimeout(() => snd.metalHit(null, 0.7, 5), 180); }
  else if (ev.type === 'tunnelHit') { const h = sim.humans[ev.who]; if (h) { snd.bodyFall(P3(h.parts.head.rb.translation()), 1); snd.shout(P3(h.parts.head.rb.translation()), 'fear', h.index % 5 === 3); } }
  else if (ev.type === 'trainOut') { const h = sim.humans[ev.who]; if (h) snd.shout(P3(h.parts.head.rb.translation()), 'fear', h.index % 5 === 3); }
  else if (ev.type === 'trainWin') snd.bell(null, 0.8);
  else if (ev.type === 'dismember') { const h = sim.humans[ev.who];
    if (h?.view) { for (const pn of ['uarm' + ev.side, 'farm' + ev.side]) { const g = h.view.groups[pn]; if (g) g.visible = false; } const it = h.view['item' + ev.side]; if (it) it.visible = false; }
    if (FX_ON && h) { const sh = h.parts.chest.rb, sd = ev.side === 'L' ? 1 : -1, dir = new THREE.Vector3(ev.dir.x, 0.5, ev.dir.z);
      fx.blood(new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z), dir, 1.2, true); fx.blood(new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z), dir.clone().negate().setY(0.6), 1.0, false);
      fx.stream(() => { const t = sh.translation(), q = sh.rotation(); return new THREE.Vector3(0.24 * sd, 0.2, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)).add(new THREE.Vector3(t.x, t.y, t.z)); }, () => { const q = sh.rotation(); return new THREE.Vector3(sd, 0.6, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)); }, 3.5, 40, 0.9);
      const limb = sim.props.find((o) => o.nid === ev.limb); if (limb) fx.stream(() => { const t = limb.rb.translation(), q = limb.rb.rotation(); return new THREE.Vector3(0, 0.16, 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)).add(new THREE.Vector3(t.x, t.y, t.z)); }, () => new THREE.Vector3(0, 1, 0), 2.5, 18, 0.5); }
    if (h) snd.shout(P3(h.parts.head.rb.translation()), 'fear', h.index % 5 === 3); }
  else if (ev.type === 'armBack') { const h = sim.humans[ev.who];   // (joute : nouvelle charge, le cavalier retrouve ses bras)
    if (h?.view) for (const sd of ev.sides || ['L', 'R']) { for (const pn of ['uarm' + sd, 'farm' + sd]) { const g = h.view.groups[pn]; if (g) g.visible = true; } const it = h.view['item' + sd]; if (it) it.visible = true; } }
  else if (ev.type === 'horseJump') snd.whoosh(P3(ev.pos), 0.5);
  else if (ev.type === 'horseRear') snd.whoosh(P3(ev.pos), 0.7);   // (cabrage au départ de la charge)
  else if (ev.type === 'horseRearEnd') snd.bodyFall(P3(ev.pos), 0.55);
  else if (ev.type === 'horseLand') snd.bodyFall(P3(ev.pos), ev.hard ? 1 : 0.45);
  else if (ev.type === 'charge') { snd.bodyFall(P3(ev.pos), Math.min(1, ev.dv / 6)); const h = sim.humans[ev.to]; if (h) snd.shout(P3(h.parts.head.rb.translation()), 'fear', h.index % 5 === 3); if (ev.dv > 3) fx.splinters?.(new THREE.Vector3(ev.pos.x, 0.4, ev.pos.z), 0xd8b47a, 14); lassoKillcam(ev.to, ev.who, ev.dv > 6.5 ? 2 : 1); }
  else if (ev.type === 'teamHit') { snd.metalHit?.(P3(ev.pos), Math.min(1, ev.J / 70), ev.zone === 'cheval' ? 1 : 0); if (ev.J > 55) lassoKillcam(ev.to, ev.from, ev.zone === 'cheval' ? 1 : 1); }
  else if (ev.type === 'chandelierFall') { snd.metalHit?.(P3(ev.pos), 1, 0); snd.whoosh(P3(ev.pos), 1); fx.splinters?.(new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z), 0x8a6a40, 18); if (sim.humans[ev.by] === player) G.toast?.('Lustre décroché !'); }
  else if (ev.type === 'pickThrow') { const h = sim.humans[ev.who]; if (h) snd.whoosh(P3(h.parts.chest.rb.translation()), 0.9); }
  else if (ev.type === 'pickBack') { if (sim.humans[ev.who] === player) G.toast?.('Pioche récupérée'); }
  // ---- Diligence infernale ----
  else if (ev.type === 'dilGo') { const me = round?.players.find((r) => r.h === player); G.toast?.(me?.team === 'cocher' ? 'Les cavaliers attaquent ! Tiens bon jusqu’à l’arrivée' : 'À l’attaque ! Pioche les roues, la caisse, les chevaux ou le cocher'); }
  else if (ev.type === 'propRefresh') { const v = bodyViews.find((x) => x.prop?.nid === ev.nid); if (v && net.active && ev.cols) applyColsState(v.prop, ev.cols); if (v) { viewRoot.remove(v.mesh); bodyViews.splice(bodyViews.indexOf(v), 1); v.prop.view = null; syncProps(); } }
  else if (ev.type === 'wagonHit') { snd.woodHit(P3(ev.pos), Math.min(1.2, 0.4 + ev.dmg / 60)); if (/roue|essieu/.test(ev.part)) snd.metalHit?.(P3(ev.pos), 0.5, 2); dust(ev.pos, 6, 0.6); }
  else if (ev.type === 'wagonCrack') { snd.woodHit(P3(ev.pos), 0.9); if (sim.humans[ev.by] === player) G.toast?.(`${ev.part} : ${ev.stage > 1 ? 'ça craque !' : 'fêlé'}`); }
  else if (ev.type === 'wagonBreak') { snd.woodBreak(P3(ev.pos), 1); if (ev.wheel) snd.metalHit?.(P3(ev.pos), 1, 3); dust(ev.pos, ev.wheel ? 26 : 14, ev.wheel ? 1.4 : 1);
    const mine = sim.humans[ev.by] === player, drv = round?.dil?.driver;
    if (mine) G.toast?.(ev.wheel ? 'Roue arrachée !' : `${ev.part} arraché !`); else if (drv?.h === player && (ev.wheel || /essieu/.test(ev.part))) G.toast?.(`Ta diligence perd : ${ev.part} !`);
    if (ev.wheel && drv && (mine || drv.h === player)) lassoKillcam(drv.h.index, ev.by ?? drv.h.index, 1); }
  else if (ev.type === 'wagonCrash' || ev.type === 'wagonLand') { snd.woodHit(P3(ev.pos), 1.2); snd.impact?.(P3(ev.pos), 'wood', 6, 300); dust(ev.pos, 30, 1.6); if (round?.dil?.driver?.h === player) camShake = Math.max(camShake, 0.25); }
  else if (ev.type === 'wagonRam') { snd.bodyFall(P3(ev.pos), 1); snd.woodHit(P3(ev.pos), 1); dust(ev.pos, 12, 1); if (sim.humans[ev.who] === player) G.toast?.('Coup d’épaule !'); }
  else if (ev.type === 'dilHit') { snd.whoosh(P3(ev.pos), 0.5); if (ev.kind === 'cheval' || ev.kind === 'conducteur') snd.punch?.(P3(ev.pos), Math.min(1, ev.J / 60)); }
  else if (ev.type === 'driverFall') { const d = round?.dil?.driver; if (d) { snd.bodyFall(P3(d.h.parts.chest.rb.translation()), 1); lassoKillcam(d.h.index, ev.by, 1); }
    if (d?.h === player) G.toast?.('Éjecté du banc ! Remonte vite (approche-toi du banc)'); else if (sim.humans[ev.by] === player) G.toast?.('Conducteur à terre !'); }
  else if (ev.type === 'driverBack') { if (round?.dil?.driver?.h === player) G.toast?.('De retour aux rênes !'); }
  else if (ev.type === 'driverKO') { if (round?.dil?.driver?.h === player) G.toast?.('Assommé…'); else if (sim.humans[ev.by] === player) G.toast?.('Conducteur assommé !'); }
  else if (ev.type === 'teamHorseDown') { snd.bodyFall(P3(ev.pos), 1.3); dust(ev.pos, 30, 1.4); if (sim.humans[ev.who] === player) G.toast?.('Un cheval de l’attelage est à terre !'); else if (round?.dil?.driver?.h === player) G.toast?.('Un de tes chevaux est à terre !'); }
  else if (ev.type === 'riderDown' && round?.mode === 'diligence') { dust(ev.pos, 14, 1); if (sim.humans[ev.who] === player) { G.toast?.(`Tombé ! Remise en selle dans un instant (${ev.lives} vie${ev.lives > 1 ? 's' : ''} restante${ev.lives > 1 ? 's' : ''})`); lassoKillcam(ev.who, ev.who, 1); } }
  else if (ev.type === 'riderBack') { dust(ev.pos, 10, 1); if (sim.humans[ev.who] === player) G.toast?.('En selle ! Rattrape la diligence'); }
  else if (ev.type === 'riderOut') { dust(ev.pos, 14, 1); if (sim.humans[ev.who] === player) { G.toast?.('Tombé de cheval : tu es éliminé. Tu suis la diligence.'); lassoKillcam(ev.who, ev.who, 1); } else if (round?.dil?.driver?.h === player) G.toast?.('Un cavalier mord la poussière !'); }
  else if (ev.type === 'riderFall') { const h = sim.humans[ev.who]; if (h) snd.bodyFall(P3(h.parts.chest.rb.translation()), 1); lassoKillcam(ev.who, ev.by, 1); if (sim.humans[ev.by] === player) G.toast?.('Cavalier à terre ! Achève-le avant qu’il remonte'); else if (h === player) G.toast?.('Tombé ! Remonte vite sur ton cheval'); }
  else if (ev.type === 'riderDown') { snd.bell(P3(ev.pos), 0.8); lassoKillcam(ev.who, ev.by, 3); if (sim.humans[ev.by] === player) G.toast?.('Cavalier à terre !'); else if (sim.humans[ev.who] === player) G.toast?.('Tu es tombé de cheval !'); }
  else if (ev.type === 'backInGame') { if (sim.humans[ev.who] === player) G.toast?.('De retour en jeu !'); }
  else if (ev.type === 'riderKO') { snd.bell(P3(ev.pos), 0.8); lassoKillcam(ev.who, ev.by, 3); if (sim.humans[ev.by] === player) G.toast?.('Cavalier KO !'); else if (sim.humans[ev.who] === player) G.toast?.('KO ! Fin de ta partie'); }
  else if (ev.type === 'ropeHit') { snd.whoosh(P3(ev.pos), 0.5); if (sim.humans[ev.who] === player) G.toast?.(`La corde s’effiloche… encore ${ev.left} coup${ev.left > 1 ? 's' : ''}`); }
  else if (ev.type === 'ropeCut') { snd.whoosh(P3(ev.pos), 1); if (sim.humans[ev.who] === player) G.toast?.('Corde tranchée !'); }
  else if (ev.type === 'horseDown') lassoKillcam(ev.on, ev.who, 2);
  else if (ev.type === 'lassoValid') { snd.bell(P3(ev.pos), 0.5); if (sim.humans[ev.who] === player) G.toast?.(`Capture ! (${ev.n})`); else if (sim.humans[ev.on] === player) G.toast?.('Capturé ! Tu reviens en jeu dans un instant'); }
  else if (ev.type === 'jouteHit') { jouteKillcam(ev); snd.metalHit(P3(ev.pos), Math.min(1, ev.J / 70), 2); if (ev.zone === 'cheval') { const H = round?.duel?.find((r) => r.h.index === ev.to)?.horse; if (H) snd.shout(P3(H.parts.tete.rb.translation()), 'fear', false); } }
  else if (ev.type === 'pickSwing') { const h = sim.humans[ev.who]; if (h) snd.whoosh(P3(h.parts.chest.rb.translation()), 0.4 + 0.6 * (ev.c || 0)); }
  else if (ev.type === 'jouteRound' || ev.type === 'lassoSteal') { const near = humans.filter((x) => x.lockT === Infinity || x.role === 'spectator').slice(0, 4).map((x) => P3(x.parts.head.rb.translation())); if (near.length) snd.crowd(near, 'cheer'); else snd.bell(null, 0.4); }
  else if (ev.type === 'horseCrash') { crashKillcam(ev); snd.bodyFall(P3(ev.pos), 1); snd.metalHit?.(P3(ev.pos), 0.5, 0); const R = crashRec(ev.hid); if (R) { snd.shout(P3(R.horse.parts.tete.rb.translation()), 'fear', false); if (R.h?.parts) snd.shout(P3(R.h.parts.head.rb.translation()), 'fear', R.h.index % 5 === 3); }
    fx.splinters?.(new THREE.Vector3(ev.pos.x, 0.3, ev.pos.z), 0xd8b47a, 26); }
  else if (ev.type === 'horseFall' || ev.type === 'horseClash') snd.bodyFall(P3(ev.pos), 1);
  else if (ev.type === 'lassoCatch') { snd.whoosh(P3(ev.pos), 0.8); if (sim.humans[ev.who] === player && round?.lasso) { const me = round.byIdx.get(ev.who), held = round.lasso.caps.filter((c) => c.by === me).length; G.toast?.(held < 3 ? `Prise ! ${held}/3 au bout des cordes : nouveau lasso prêt` : 'Prise ! 3/3 : file à l’enclos !'); } const h = sim.humans[ev.on]; if (h) snd.shout(P3(h.parts.head.rb.translation()), 'fear', h.index % 5 === 3); }
  else if (ev.type === 'lassoFree') { const h = sim.humans[ev.who]; if (h) snd.shout(P3(h.parts.head.rb.translation()), ev.why === 'libéré' ? 'cheer' : 'surprise', h.index % 5 === 3); }
  else if (ev.type === 'musicStart') snd.bell(null, 0.5);
  else if (ev.type === 'musicStop') snd.scratch();
  else if (ev.type === 'chairOut' || ev.type === 'eject' || ev.type === 'reach' || ev.type === 'chairEject') { const h = sim.humans[ev.who]; if (h) snd.shout(P3(h.parts.head.rb.translation()), ev.type === 'reach' ? 'cheer' : 'fear', h.index % 5 === 3); if (ev.type === 'eject' || ev.type === 'chairEject') snd.bodyFall(P3(h.parts.trunk.rb.translation()), 1);
    const near = humans.filter((x) => x.role === 'spectator' || x.role === 'seated').slice(0, 4).map((x) => P3(x.parts.head.rb.translation())); if (near.length) snd.crowd(near, ev.type === 'reach' ? 'cheer' : 'surprise'); }
  else if (ev.type === 'finish') { snd.bell(null, 0.6); const h = sim.humans[ev.who]; if (h) snd.shout(P3(h.parts.head.rb.translation()), 'cheer', false);
    const sp = humans.filter((x) => x !== h && x.lockT === Infinity).slice(0, 4).map((x) => P3(x.parts.head.rb.translation())); if (sp.length) snd.crowd(sp, 'cheer'); }
  else if (ev.type === 'pkStart') snd.bell(null, 0.35);
  else if (ev.type === 'cartDamage') { snd.metalHit(pos, 0.7, 4); snd.impact(pos, 'wood', 6, 40); }
  else if (ev.type === 'swing') { const h = sim.humans[ev.who]; if (h) snd.whoosh(P3(h.parts.chest.rb.translation()), 0.4); }
  else if (ev.type === 'checkpoint') snd.bell(null, 0.18);
  else if (ev.type === 'pkFall' || ev.type === 'pkTimeout') { const h = sim.humans[ev.who]; if (h && ev.type === 'pkFall') snd.shout(P3(h.parts.head.rb.translation()), 'fear', false);
    const sp = humans.filter((x) => x !== h && x.lockT === Infinity).slice(0, 4).map((x) => P3(x.parts.head.rb.translation())); if (sp.length) snd.crowd(sp, 'surprise'); }
  else if (ev.type === 'grabBar') { const h = sim.humans[ev.who]; if (h) snd.metalHit(P3(h.parts.chest.rb.translation()), 0.35, 6); }
  else if (ev.type === 'bowl') snd.woodHit(pos, 0.4 + 0.5 * (ev.power || 0.5));
  else if (ev.type === 'gameOver') { const near = humans.filter((h) => !h.ko && h.role !== 'fighter').slice(0, 6).map((h) => P3(h.parts.head.rb.translation())); snd.crowd(near, 'cheer'); }
}
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function updateSound(dt) {
  if (!snd.ready) return;
  snd.setListener(camera);
  const cam = camera.position, spots = [];
  let calm = 0, excite = 0;
  for (const h of humans) {
    const t = h.parts.trunk.rb.translation(), near = dist3(t, cam) < 16, v = h.parts.trunk.rb.linvel(), sp = Math.hypot(v.x, v.z);
    // pas : à chaque pied qui se pose (talon de botte sur le plancher), plus fort en courant
    // chutes : le corps tape le plancher
    if (h._sndState !== h.state) { if (h.state === 'au sol' && h._sndState && near) snd.bodyFall(P3(t), Math.min(1, 0.35 + Math.abs(h.parts.trunk.rb.linvel().y) / 5)); h._sndState = h.state; }
    for (const f of h.fallHits || []) if (!f._snd) { f._snd = true; snd.bodyFall(P3(f.pos), Math.min(1, f.dmg / 15)); }
    if (h.role === 'seated' || (h.role === 'spectator' && h.bot?.mode === 'mingle')) { calm++; spots.push(P3(h.parts.head.rb.translation())); }
    if (h.role === 'fighter' && h.bot?.mode !== 'observe') excite += 0.12;
    // barman : verre posé, bouteille attrapée, liquide versé
    const A = h.barAnim; if (A) { const k = (A.hand?.L || '') + '|' + (A.hand?.R || '') + '|' + A.act;
      if (k !== h._sndBar) { const hp = P3(h.parts.chest.rb.translation()); if (A.act === 'pour') snd.pour(hp, CFG.pourTime * 1.6); else if (/glass|bottle/.test(k) && Math.random() < 0.8) snd.glassClink(hp, 0.3); h._sndBar = k; } }
  }
  snd.updateAmbience(dt, Math.min(1, calm / 10), Math.min(1, excite), spots);
}
// flaques de vomi (zone glissante de la simulation)
const puddleMat = new THREE.MeshStandardMaterial({ color: 0x9a9a3a, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
const puddleViews = new Map();
function updatePuddles() {
  const live = new Set();
  for (const p of sim.puddles || []) {
    live.add(p.id); let m = puddleViews.get(p.id);
    if (!m) { const sh = new THREE.Shape(), k = 9; for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2, r = 0.75 + Math.random() * 0.4; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } m = new THREE.Mesh(new THREE.ShapeGeometry(sh), puddleMat.clone()); m.rotation.x = -Math.PI / 2; m.position.set(p.x, p.y + 0.008, p.z); m.renderOrder = 2; scene.add(m); puddleViews.set(p.id, m); }
    m.scale.set(p.r, p.r, 1); m.material.opacity = 0.85 * Math.min(1, (CFG.puddleTime - p.t) / 8);
  }
  for (const [id, m] of puddleViews) if (!live.has(id)) { scene.remove(m); puddleViews.delete(id); }
}
// trajectoire prévue du lancer (pointillés) pendant qu'on prépare
const trajGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 61 }, () => new THREE.Vector3()));
const trajLine = new THREE.Line(trajGeo, new THREE.LineDashedMaterial({ color: 0xfff0b0, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.85, depthTest: false }));
trajLine.renderOrder = 15; trajLine.visible = false; scene.add(trajLine);
// courbe de lancer : même intégration que le moteur (pas de 1/60 s, gravité, amortissement), jusqu'au premier obstacle
const trajRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
// lasso qui tourne : courbe du lancer (même calcul que le vrai lâcher)
function lassoPreview() {
  if (round?.mode !== 'lasso') return null; const r = round.players.find((x) => x.h === player); if (!r || r.ls?.ph !== 'tourne') return null;
  const h = player, yaw = h.input.aimYaw ?? h.heading, pitch = MM.clamp(0.15 + (h.input.aimPitch || 0) * 1.1, -0.2, 0.9), c = Math.min(1, r.ls.t / LASSO.swingT), sp = LASSO.vMin + (LASSO.vMax - LASSO.vMin) * c;
  const hv = h.seat ? r.horse.body.rb.linvel() : h.parts.chest.rb.linvel(), hp = sim.handPos(h.arms[1]);
  return { from: { x: hp.x, y: hp.y + 0.25, z: hp.z }, vel: { x: Math.sin(yaw) * Math.cos(pitch) * sp + hv.x, y: Math.sin(pitch) * sp + hv.y * 0.5, z: Math.cos(yaw) * Math.cos(pitch) * sp + hv.z }, damp: 0.05 };
}
// pioche qu'on s'apprête à lancer : la même trajectoire que le vrai lancer
let pickLock = null, pickLockPart = null;
// repère de visée : un anneau qui entoure la cible calée (tête du cavalier ou du cheval)
const lockRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 24), new THREE.MeshBasicMaterial({ color: 0x7dff6a, depthTest: false, transparent: true, opacity: 0.9 }));
lockRing.renderOrder = 16; lockRing.visible = false; scene.add(lockRing);
function pickPreview() {
  if (round?.mode !== 'lasso') return null; const r = round.players.find((x) => x.h === player); if (!r || !(r.pkAim > 0) || r.thrown) return null;
  const A = pickThrowAim(player, sim, round); pickLock = A.lock || null; pickLockPart = A.part || null; return { from: A.from, vel: A.vel, damp: 0.02 };
}
// cordes de lasso : une vraie corde épaisse (segments), qui pend quand elle est détendue et se raidit (et vibre) sous la tension.
// Boucle : anneau ovale avec son nœud coulant (honda), qui tourne au-dessus de la tête pendant qu'on prépare, s'ouvre en vol face
// à sa course, puis se resserre en nœud autour du buste du capturé ; la corde relie alors la corne de selle au nœud.
const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb08a50, roughness: 0.9 }), ropeTautMat = new THREE.MeshStandardMaterial({ color: 0xc9a466, roughness: 0.8 });
const ropeGeo = new THREE.CylinderGeometry(0.02, 0.02, 1, 6, 1), ropePool = [], loopPool = [];
const loopGeos = new Map(), torusFor = (R) => { const k = Math.max(2, Math.round(R * 20)); let g = loopGeos.get(k); if (!g) { g = new THREE.TorusGeometry(k / 20, 0.022, 6, 28); loopGeos.set(k, g); } return g; }, hondaGeo = new THREE.SphereGeometry(0.045, 6, 5);
const _lq = new THREE.Quaternion(), _lv = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, 1);
function updateRopes() {
  let k = 0, kl = 0;
  const seg = (a, b, mat) => { let m = ropePool[k]; if (!m) { m = new THREE.Mesh(ropeGeo, ropeMat); m.castShadow = true; scene.add(m); ropePool.push(m); } k++;
    m.material = mat || ropeMat;
    const d = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z), L = d.length(); m.visible = L > 1e-3; if (!m.visible) return;
    m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); m.scale.set(1, L + 0.02, 1); m.quaternion.setFromUnitVectors(_up, d.normalize()); };
  // corde de a à b : flèche (mou) en chaînette approchée ; tendue : droite, avec une petite vibration
  const rope = (a, b, slack, taut = 0) => { const n = 12, tt = performance.now() / 1000; let prev = a;
    for (let i = 1; i <= n; i++) { const t = i / n, bump = 4 * t * (1 - t), vib = taut > 0 ? taut * 0.025 * Math.sin(tt * 55 + i * 1.7) * bump : 0;
      const p = { x: a.x + (b.x - a.x) * t + vib, y: a.y + (b.y - a.y) * t - slack * bump + vib, z: a.z + (b.z - a.z) * t };
      seg(prev, p, taut > 0.5 ? ropeTautMat : ropeMat); prev = p; } };
  // anneau de corde (rayon rx × rz), centre c, orienté par le quaternion q (plan de l'anneau = plan XY local), avec son nœud coulant
  const loop = (c, q, rx, rz, honda = true) => { let o = loopPool[kl]; if (!o) { o = new THREE.Group(); const t = new THREE.Mesh(torusFor(0.4), ropeMat), hn = new THREE.Mesh(hondaGeo, ropeMat); t.castShadow = true; o.add(t, hn); o.userData = { t, hn }; scene.add(o); loopPool.push(o); } kl++;
    o.visible = true; o.position.set(c.x, c.y, c.z); o.quaternion.copy(q); o.userData.t.geometry = torusFor(rx); o.userData.t.scale.set(1, rz / rx, 1); o.userData.hn.visible = honda; o.userData.hn.position.set(rx, 0, 0);   // (épaisseur de corde constante, quelle que soit la taille de la boucle)
    _lv.set(rx, 0, 0).applyQuaternion(q); return { x: c.x + _lv.x, y: c.y + _lv.y, z: c.z + _lv.z }; };   // (renvoie le point du nœud : la corde part de là)
  const L = round?.mode === 'lasso' ? round.lasso : null;
  if (L) {
    // prises : nœud serré autour du buste, corde corne de selle → nœud, mou selon la longueur libre, vibration selon la tension
    for (const c of L.caps) { const a = ropeFrom(c.by, sim), ch = c.v.h.parts.chest.rb, b0 = ch.translation(), cq = ch.rotation();
      _lq.set(cq.x, cq.y, cq.z, cq.w).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
      // (à la capture : la boucle se resserre sur le buste)
      const tight = 1 - M_clamp01((c.t ?? 1) / 0.35), kn = loop(b0, _lq, 0.2 + 0.4 * tight, 0.15 + 0.4 * tight), d = Math.hypot(a.x - kn.x, a.y - kn.y, a.z - kn.z), slack = Math.max(0, c.L - d);
      rope(a, kn, Math.min(1.6, slack * 0.45), M_clamp01(((c.F || 0) - 300) / 1100)); }
    // boucle en vol : grande ouverte face à sa course (un peu couchée), la corde se déroule depuis la main avec du mou
    for (const lp of L.loops) { if (lp.o.removed) continue; if (lp.o.view) lp.o.view.visible = false;
      const p = lp.o.rb.translation(), v = lp.o.rb.linvel(); _lv.set(v.x, v.y * 0.4 + 0.6 * Math.hypot(v.x, v.z), v.z); if (_lv.lengthSq() < 1e-4) _lv.set(0, 1, 0);
      _lq.setFromUnitVectors(_z, _lv.normalize()); const age = Math.min(1, (lp.t ?? 0.3) / 0.3), R0 = 0.35 + 0.3 * age;
      const kn = loop(p, _lq, R0, R0 * 0.82), hp = sim.handPos(lp.by.h.arms[1]), d = Math.hypot(hp.x - kn.x, hp.y - kn.y, hp.z - kn.z); rope(hp, kn, Math.min(0.9, 0.12 + d * 0.04)); }
    // préparation : la boucle tourne au-dessus de la tête (plus large et plus vite à mesure qu'elle se charge), reliée à la main
    for (const r of round.players) { if (r.ls?.ph !== 'tourne') continue;
      const hp = sim.handPos(r.h.arms[1]), c = Math.min(1, (r.ls.t || 0) / LASSO.swingT), w = performance.now() / 1000 * (7 + 6 * c), R0 = 0.38 + 0.22 * c;
      const cx = hp.x + Math.sin(w) * R0 * 0.9, cz = hp.z + Math.cos(w) * R0 * 0.9, cy = hp.y + 0.35 + 0.05 * Math.sin(w * 2);
      _lq.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2 - 0.25).premultiply(new THREE.Quaternion().setFromAxisAngle(_up, w));
      const kn = loop({ x: cx, y: cy, z: cz }, _lq, R0, R0 * 0.85); rope(hp, kn, 0.04); }
  }
  for (let i = k; i < ropePool.length; i++) ropePool[i].visible = false;
  for (let i = kl; i < loopPool.length; i++) loopPool[i].visible = false;
}
const M_clamp01 = (x) => Math.max(0, Math.min(1, x));
function updateTrajectory() {
  pickLock = null; pickLockPart = null; const pr = lassoPreview() || pickPreview() || player.previewThrow?.(); trajLine.visible = !!pr;
  trajLine.material.color.setHex(pickLock ? 0x7dff6a : 0xfff0b0);   // (verte : visée calée sur une cible)
  lockRing.visible = !!pickLockPart; if (pickLockPart) { const q = pickLockPart.rb.translation(); lockRing.position.set(q.x, q.y, q.z); lockRing.lookAt(camera.position); lockRing.scale.setScalar(1 + 0.12 * Math.sin(performance.now() / 120)); }
  if (!pr) return;
  const pos = trajGeo.attributes.position, N = pos.count, dt = 1 / 60, damp = pr.damp ?? 0, kd = 1 / (1 + dt * damp);
  let p = { ...pr.from }, v = { ...pr.vel }, n = 0, hit = false; pos.setXYZ(0, p.x, p.y, p.z);
  for (let step = 1; step <= 240 && n < N - 1 && !hit; step++) {
    v.y -= CFG.gravity * dt; v.x *= kd; v.y *= kd; v.z *= kd;
    const q = { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt }, L = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    if (L > 1e-5 && step > 6) { trajRay.origin = p; trajRay.dir = { x: (q.x - p.x) / L, y: (q.y - p.y) / L, z: (q.z - p.z) / L };
      const h = sim.world.castRay(trajRay, L, true, undefined, groups(GROUP.STATIC, GROUP.STATIC)); if (h) { const t = h.timeOfImpact; p = { x: p.x + trajRay.dir.x * t, y: p.y + trajRay.dir.y * t, z: p.z + trajRay.dir.z * t }; hit = true; } else p = q; }
    else p = q;
    if (p.y < -2) hit = true;
    if (hit || step % 4 === 0) pos.setXYZ(++n, p.x, p.y, p.z);
  }
  for (let k = n + 1; k < N; k++) pos.setXYZ(k, p.x, p.y, p.z);
  pos.needsUpdate = true; trajLine.computeLineDistances();
}
function syncProps() {
  for (const p of sim.props) if (!p.view) { const g = compoundView(p); viewRoot.add(g); p.view = g; const v = { mesh: g, rb: p.rb, prop: p, prevP: new THREE.Vector3(), prevQ: new THREE.Quaternion(), curP: new THREE.Vector3(), curQ: new THREE.Quaternion() }; snapshot(v); snapshot(v); bodyViews.push(v); }
  for (let i = bodyViews.length - 1; i >= 0; i--) { const v = bodyViews[i]; if (v.prop?.removed) { viewRoot.remove(v.mesh); bodyViews.splice(i, 1); } }
}
function snapshot(v) { if (v.prop?.removed) return; if (v.prop?.broken || v.prop?.hidden) { v.mesh.visible = false; return; } if (v.prop) v.mesh.visible = true; v.prevP.copy(v.curP); v.prevQ.copy(v.curQ); const t = v.rb.translation(), q = v.rb.rotation(); v.curP.set(t.x, t.y, t.z); v.curQ.set(q.x, q.y, q.z, q.w); }
// effets : sang, bulles de BD, échardes (le sang se pose sur le premier support en dessous)
const fxRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
const floorAt = (p) => { fxRay.origin = { x: p.x, y: p.y + 0.05, z: p.z }; const hit = sim.world.castRay(fxRay, 8, true, undefined, groups(GROUP.STATIC, GROUP.STATIC)); return hit ? p.y + 0.05 - hit.timeOfImpact : 0; };
// Effets visuels (sang, taches, échardes, éclats, bulles, scores, déformation de la tête, tremblement de caméra) :
// RETIRÉS à la demande (une autre approche visuelle sera reprise plus tard). Les appels restent, mais ne font plus rien.
const FX_ON = false;
// Poussière (Diligence) : nuages de sprites doux, indépendants des effets retirés (c'est de l'ambiance, pas du gore)
const dustTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const dustPuffs = [];
function dust(pos, n = 8, k = 1, color = 0xc9a77a) {
  if (!pos) return; n = Math.min(n, 60 - Math.floor(dustPuffs.length / 6));
  for (let i = 0; i < n; i++) { if (dustPuffs.length > 320) { const o = dustPuffs.shift(); scene.remove(o.s); o.s.material.dispose(); }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, color, transparent: true, opacity: 0.55, depthWrite: false })); const sz = (0.5 + Math.random() * 0.7) * k;
    s.position.set(pos.x + (Math.random() - 0.5) * 0.8 * k, pos.y + Math.random() * 0.4, pos.z + (Math.random() - 0.5) * 0.8 * k); s.scale.setScalar(sz); fxRoot.add(s);
    dustPuffs.push({ s, v: new THREE.Vector3((Math.random() - 0.5) * 2.2 * k, 0.4 + Math.random() * 1.3 * k, (Math.random() - 0.5) * 2.2 * k), t: 0, T: 1.2 + Math.random() * 1.4 * k, sz }); } }
function updateDustPuffs(dt) {
  for (let i = dustPuffs.length - 1; i >= 0; i--) { const o = dustPuffs[i]; o.t += dt; o.v.multiplyScalar(Math.exp(-dt * 1.6)); o.s.position.addScaledVector(o.v, dt);
    const a = o.t / o.T; o.s.scale.setScalar(o.sz * (1 + a * 2.2)); o.s.material.opacity = 0.5 * (1 - a) * Math.min(1, o.t * 6);
    if (a >= 1) { scene.remove(o.s); o.s.material.dispose(); dustPuffs.splice(i, 1); } }
  // traînées : roues de la diligence et sabots au galop (canyon)
  if (round?.mode === 'diligence' && round.dil && !document.hidden) { dustAcc += dt; if (dustAcc > 0.07) { dustAcc = 0;
    const W = round.dil.W; for (const wh of W.wheels) { if (wh.off) continue; const q0 = wh.o.rb.translation(), pv = wh._dp || q0, sp = Math.hypot(q0.x - pv.x, q0.z - pv.z) / 0.07; wh._dp = { x: q0.x, z: q0.z };   /* (vitesse mesurée sur la position : marche aussi en ligne, où rien n'est simulé chez le joueur) */ if (sp > 3 && Math.random() < sp / 14) { const q = wh.o.rb.translation(); dust({ x: q.x, y: q.y - 0.4, z: q.z }, 1, 0.8 + sp / 14); } }
    const hs = [...W.horses, ...round.players.filter((r) => r.horse && !r.out).map((r) => r.horse)];
    for (const H of hs) { if (H.speed > 5 && !H.fallen && Math.random() < H.speed / 16) { const q = H.body.rb.translation(); dust({ x: q.x, y: q.y - 1.1, z: q.z }, 1, 0.7 + H.speed / 18); } } } }
}
let dustAcc = 0;
// (le score des coups - la puissance réelle de l'impact au-dessus de celui qui encaisse - reste affiché : c'est une info de jeu)
const fxReal = new Fx(fxRoot, floorAt);
const fx = FX_ON ? fxReal : new Proxy({ decals: [] }, { get: (t, k) => (k in t ? t[k] : k === 'score' ? fxReal.score.bind(fxReal) : k === 'update' ? fxReal.update.bind(fxReal) : () => 0) });
fx.clearDecals = () => { for (const d of fx.decals) scene.remove(d); fx.decals.length = 0; };
buildViews();

// Lignes de debug (colliders + articulations, F1)
const dbgGeom = new THREE.BufferGeometry();
const dbgLines = new THREE.LineSegments(dbgGeom, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }));
dbgLines.renderOrder = 20; dbgLines.visible = false; scene.add(dbgLines);

// ---------- Entrées ----------
const keys = new Set();
addEventListener('keydown', (e) => {
  if (e.target.closest && e.target.closest('.lil-gui')) return;
  keys.add(e.code);
  if (e.code === 'F1') { e.preventDefault(); opts.debug = !opts.debug; dbgLines.visible = opts.debug; }
  if (e.code === 'KeyT') { opts.slowmo = !opts.slowmo; }
  if (e.code === 'KeyL') { setMouseCapture(!opts.mouseCapture); if (opts.mouseCapture && !lockFailed) captureMouse(); }
  if (e.code === 'KeyH') toggleUI();
  if (e.code === 'Backspace') { e.preventDefault(); resetAll(); }
  if ((e.code === 'KeyM' || e.code === 'Escape') && G) { if (G.state === 'pause') G.resume(); else G.showPause(); }
  if (e.code === 'KeyK') { const l = player.legs[0].loadS > player.legs[1].loadS ? player.legs[0] : player.legs[1]; l.buckleDur = CFG.buckleTime; l.buckle = CFG.buckleTime; }
  if (e.code === 'KeyP') { const a = Math.random() * 6.28; player.push({ x: Math.cos(a) * CFG.pushSmall, y: 0, z: Math.sin(a) * CFG.pushSmall }); }
  if (e.code === 'Tab') { e.preventDefault(); player.input = { x: 0, z: 0, jump: false, getup: false, slapL: false, slapR: false, grab: false, drink: false, sprint: false }; const pl = humans.filter((h) => (h.role === 'player' || h.role === 'fighter') && (!h.ko || h === player)); player = pl[(pl.indexOf(player) + 1) % pl.length]; }
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseBtn.l = mouseBtn.r = false; });

// Commandes TPS : la souris oriente librement la caméra (pointeur verrouillé), le perso regarde où vise la caméra.
// Clic gauche = attaquer (poing, ou poussée en sprint ; lancer si on tient un objet) · clic droit = attraper / lâcher.
// vue à la première personne (tireur du Tir au pigeon) : on peut regarder plus haut et plus bas
let fpvOn = false; const pitchLo = () => (fpvOn ? -0.8 : -0.15), pitchHi = () => (fpvOn ? 1.3 : 1.2);
let camYaw = Math.PI, camPitch = 0.32, camDist = 3.4, dragging = false, lastX = 0, lastY = 0, lastLookT = 0;
const mouseBtn = { l: false, r: false };
const canvas = renderer.domElement;
const locked = () => document.pointerLockElement === canvas;
let lockFailed = false, mouseIn = { x: 0.5, y: 0.5, inside: false };
// (9 déc. : « la souris sort de l'écran ». Avant, UN seul refus du navigateur — fréquent : il refuse de recapturer pendant ~1 s
//  après Échap, ou si on clique trop tôt — passait lockFailed à vrai pour toute la partie, et la souris n'était plus jamais capturée.
//  Maintenant, l'abandon définitif n'arrive que si la capture n'a JAMAIS marché et a été refusée 3 fois ; sinon on réessaie au clic suivant.)
let lockOK = false, lockFails = 0;
const lockRefused = () => { lockFails++; lockFailed = !lockOK && lockFails >= 3; updateLockHint(); };
document.addEventListener('pointerlockerror', lockRefused);
// Capture du curseur : la souris reste dans le jeu et pilote la caméra. Échap la libère (menus), un clic la reprend.
function captureMouse() {
  try {
    let r; try { r = canvas.requestPointerLock({ unadjustedMovement: true }); } catch (_) { r = canvas.requestPointerLock(); }
    if (r && r.catch) r.catch(() => { if (locked()) return; try { const r2 = canvas.requestPointerLock(); if (r2 && r2.catch) r2.catch(() => { if (!locked()) lockRefused(); }); } catch (_) { lockRefused(); } });
  } catch (_) { lockRefused(); }
}
function setMouseCapture(on) { opts.mouseCapture = on; if (!on && locked()) document.exitPointerLock(); updateLockHint(); }
function updateLockHint() {
  const ov = document.getElementById('lockhint'); if (!ov) return;
  if (locked()) { ov.style.display = 'none'; return; }
  ov.style.display = 'block';
  ov.innerHTML = !opts.mouseCapture ? 'Capture de la souris <b>désactivée</b> · <b>L</b> pour la réactiver (en attendant : bouger la souris sur la scène tourne la caméra)'
    : lockFailed ? 'Cette page ne permet pas de capturer la souris : la caméra tourne quand tu bouges la souris, et continue de tourner si tu l’amènes au <b>bord</b> de l’écran. Pour une vraie capture, ouvre le fichier <b>index.html</b> téléchargé dans un onglet.'
    : 'Clique dans la scène pour capturer la souris · <b>Échap</b> : pause · <b>L</b> : capture ON/OFF';
}
addEventListener('mousemove', (e) => { mouseIn = { x: e.clientX / innerWidth, y: e.clientY / innerHeight, inside: true }; }, true);
document.addEventListener('mouseleave', () => { mouseIn.inside = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  if (e.button === 1 && locked()) { e.preventDefault(); mouseBtn.mTap = true; return; }   // clic molette (souris capturée) = coup de pied
  if (e.button === 1 || (e.button === 0 && e.altKey)) { e.preventDefault(); dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); return; }
  // on tente de verrouiller la souris, mais le clic compte TOUJOURS (dans une page intégrée le verrouillage peut être refusé)
  if (!locked() && opts.mouseCapture && !lockFailed) captureMouse();
  if (e.button === 0) { mouseBtn.l = true; mouseBtn.lTap = true; mouseBtn.seq = (mouseBtn.seq || 0) + 1; }
  if (e.button === 2) { mouseBtn.r = true; mouseBtn.rTap = true; }
});
// (en partie, un clic sur le HUD posé par-dessus la scène — jauges, bandeau, messages — recapture aussi la souris ; pas sur un bouton ni un menu)
document.addEventListener('pointerdown', (e) => {
  if (isTouch || e.target === canvas || locked() || !opts.mouseCapture || lockFailed || !G?.allowInput?.()) return;
  if (e.target.closest?.('button, a, input, select, textarea, label, .lil-gui, .on')) return;
  captureMouse();
}, true);
// Geste de souris pour pousser un objet traîné (table, piano...) : clic gauche maintenu + mouvement brusque.
// La direction du geste = direction de la poussée ; son ampleur et sa vitesse = sa force.
let gesture = null;
function gestureFeed(dx, dy, ts) {
  const now = ts || performance.now();   // horodatage de l'événement (pas celui du traitement)
  if (!gesture) gesture = { x: 0, y: 0, samples: [] };
  if (Math.hypot(dx, dy) > 0.5) { if (!gesture.tStart) gesture.tStart = now; gesture.tEnd = now; }
  gesture.x += dx; gesture.y += dy; gesture.samples.push({ t: now, x: gesture.x, y: gesture.y });
  while (gesture.samples.length && now - gesture.samples[0].t > 120) gesture.samples.shift();
  const a = gesture.samples[0], b = gesture.samples[gesture.samples.length - 1];
  const sp = b && a && b.t > a.t ? Math.hypot(b.x - a.x, b.y - a.y) / ((b.t - a.t) / 1000) : 0;
  gesture.peak = Math.max(gesture.peak || 0, sp);
}
function gestureRelease() {
  if (!gesture || !player.drag) { gesture = null; return; }
  const amp = Math.hypot(gesture.x, gesture.y);
  // vitesse : pic mesuré, ou à défaut vitesse moyenne du geste (début -> fin du mouvement)
  const sm = gesture.samples.length ? gesture.samples : [];
  const dur = Math.max(0.016, ((gesture.tEnd || 0) - (gesture.tStart || 0)) / 1000);
  gesture.peak = Math.max(gesture.peak || 0, amp / dur);
  if (amp > 15) {
    const fwd = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) }, right = { x: -fwd.z, z: fwd.x };
    // souris vers le haut = pousser devant soi (vers où regarde la caméra), sur les côtés = vers la gauche/droite
    const wx = right.x * gesture.x - fwd.x * gesture.y, wz = right.z * gesture.x - fwd.z * gesture.y;
    player.input.shove = { x: wx, z: wz, amp: Math.min(1, amp / opts.gestureAmp), speed: Math.min(1, (gesture.peak || 0) / opts.gestureSpeed) };
    lastGesture = { ...player.input.shove, t: performance.now() };
  }
  gesture = null;
}
let lastGesture = null;
addEventListener('mousemove', (e) => {
  // pendant qu'on traîne un objet en maintenant le clic gauche, la souris sert au geste (la caméra ne bouge pas)
  if (player?.drag && mouseBtn.l) { gestureFeed(e.movementX || 0, e.movementY || 0, e.timeStamp); return; }
  // souris verrouillée, ou (si le verrouillage est impossible) simple déplacement de la souris au-dessus du jeu
  if (locked() || ((lockFailed || opts.noLock || !opts.mouseCapture) && e.target === canvas)) { if (Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0) > 2) lastLookT = performance.now(); camYaw -= (e.movementX || 0) * opts.mouseSens; camPitch = Math.min(pitchHi(), Math.max(pitchLo(), camPitch + (e.movementY || 0) * opts.mouseSens)); return; }
  if (!dragging) return;
  camYaw -= (e.clientX - lastX) * 0.006; camPitch = Math.min(pitchHi(), Math.max(pitchLo(), camPitch + (e.clientY - lastY) * 0.005));
  lastX = e.clientX; lastY = e.clientY;
});
document.addEventListener('pointerlockchange', () => { if (locked()) { lockOK = true; lockFails = 0; lockFailed = false; } updateLockHint(); if (!locked()) { mouseBtn.l = mouseBtn.r = false; if (G && !G.resuming && G.allowInput()) G.showPause(); } });
addEventListener('pointerup', (e) => { if (e.button === 0) { if (mouseBtn.l) gestureRelease(); mouseBtn.l = false; } if (e.button === 2) mouseBtn.r = false; if (e.button === 1 || e.button === 0) dragging = false; });
canvas.addEventListener('wheel', (e) => { camDist = Math.min(9, Math.max(1.8, camDist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: true });
const pushFx = [];
const hitFx = []; let lastHit = null;
const shards = [];
function spawnShards(ev) {
  if (!FX_ON) return;
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.025 + Math.random() * 0.02), new THREE.MeshStandardMaterial({ color: ev.color ?? 0x2e6b2e, transparent: true, opacity: 0.85, flatShading: true }));
    m.position.set(ev.pos.x, ev.pos.y, ev.pos.z); fxRoot.add(m);
    shards.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4), t: 2.5 });
  }
  fx.bubble('Schling !', new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z), { kind: 'impact', power: 0.45, color: '#bff0ff' });
}
// petit texte (dégâts en mode debug)
function spawnText(txt, pos, color) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const g = cv.getContext('2d');
  g.font = 'bold 54px system-ui, sans-serif'; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = '#000'; g.strokeText(txt, 128, 66); g.fillStyle = color; g.fillText(txt, 128, 66);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }));
  sp.scale.set(0.5, 0.19, 1); sp.position.set(pos.x, pos.y + 0.6, pos.z); sp.renderOrder = 30; fxRoot.add(sp); hitFx.push({ obj: sp, t: 1.0, T: 1.0 });
}
// point du monde -> repère local d'une partie du corps (position, normale vers l'extérieur)
function toLocal(rb, P) { const t = rb.translation(), q = rb.rotation(); const qi = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert(); const lp = new THREE.Vector3(P.x - t.x, P.y - t.y, P.z - t.z).applyQuaternion(qi); const ln = lp.lengthSq() > 1e-6 ? lp.clone().normalize() : new THREE.Vector3(0, 0, 1); return { lp, ln }; }
function nearestPart(h, P) { let best = 'chest', bd = 1e9; for (const p of h.list) { const t = p.rb.translation(), d = (t.x - P.x) ** 2 + (t.y - P.y) ** 2 + (t.z - P.z) ** 2; if (d < bd) { bd = d; best = p.name; } } return best; }
const headPos = (h) => { const t = h.parts.head.rb.translation(); return new THREE.Vector3(t.x, t.y + 0.25, t.z); };
const camNear = (p, d = 13) => camera.position.distanceTo(p) < d;
// Un coup porté : sang, tête qui s'écrase, onomatopées (jamais tout à fait les mêmes)
// ---------- Diagnostic des coups (temporaire) : de quoi est fait le score d'un coup ----------
const diagEl = document.createElement('div'); diagEl.id = 'hitdiag'; diagEl.style.display = 'none'; document.body.appendChild(diagEl);
const diagList = [];
function pushDiag(ev) {
  const a = sim.humans[ev.from]; if (!a || !ev.diag) return;
  const who = a === player ? 'TOI' : a.name || (a.role === 'fighter' ? 'IA' : 'PNJ');
  const f = (v) => typeof v === 'number' ? (Math.abs(v) >= 10 ? Math.round(v) : v.toFixed(2)) : v;
  diagList.unshift(`<div class="${a === player ? 'me' : ''}"><b>${ev.score ?? '–'}</b> pts · ${ev.dmg ?? 0} PV · élan ${Math.round(ev.J)} · ${who} · ${ev.diag.coup}<br><small>${Object.entries(ev.diag).filter(([k]) => k !== 'coup').map(([k, v]) => `${k} ${f(v)}`).join(' · ')}</small></div>`);
  if (diagList.length > 7) diagList.pop(); diagEl.innerHTML = '<i>Diagnostic des coups (score = dégâts × 10)</i>' + diagList.join('');
}
function spawnHitFx(ev) {
  const victim = sim.humans[ev.to], attacker = sim.humans[ev.from], P = new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z);
  const pw = ev.power || 0, dir = new THREE.Vector3(ev.dir?.x || 0, ev.dir?.y || 0, ev.dir?.z || 0);
  const mine = victim === player || attacker === player;
  lastHit = ev;
  if (!FX_ON) { if ((mine || camNear(P, 15)) && ev.J) fx.score(ev.score ?? Math.round(ev.J), victim ? headPos(victim) : P, { follow: victim ? () => headPos(victim) : null }); return; }
  if (opts.debug) spawnText('-' + ev.dmg, P, '#ffd0d0');
  // sang : à chaque coup, quantité et projection selon la puissance
  fx.blood(P, dir, Math.max(0.15, pw), ev.head);
  // joute : la pioche fait des dégâts (gerbes en plus selon la force et la zone, plaie qui pisse le sang un moment)
  if (ev.joute) { const k = ev.zone === 'tête' ? 1.6 : ev.zone === 'cheval' ? 1.1 : 1, extra = Math.round(ev.J / 28 * k);
    for (let i = 0; i < extra; i++) fx.blood(P, dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, Math.random() * 0.5, (Math.random() - 0.5) * 0.8)), Math.min(1.2, 0.5 + ev.J / 120), ev.zone === 'tête');
    const src = ev.zone === 'cheval' ? round?.duel?.find((r) => r.h.index === ev.horseOf)?.horse?.parts.encolure.rb : victim?.parts[ev.zone === 'tête' ? 'head' : ev.zone === 'bassin' ? 'trunk' : 'chest']?.rb;
    if (src && ev.J > 55) { const off = new THREE.Vector3(P.x, P.y, P.z).sub(new THREE.Vector3(src.translation().x, src.translation().y, src.translation().z));
      fx.stream(() => { const t = src.translation(); return new THREE.Vector3(t.x + off.x, t.y + off.y, t.z + off.z); }, () => dir.clone().setY(0.4), 0.8 + ev.J / 80, 26, 0.5 + ev.J / 150); }
    camShake = Math.max(camShake, Math.min(0.22, ev.J / 600)); }
  // taches sur la victime (à l'endroit touché) et sur le poing de celui qui frappe
  if (victim?.view) {
    const part = ev.head ? 'head' : nearestPart(victim, P), grp = victim.view.groups[part], rb = victim.parts[part]?.rb;
    if (grp && rb) { const { lp, ln } = toLocal(rb, P); for (let i = 0; i < 1 + Math.round(pw * 3); i++) fx.stain(grp, lp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.06)), ln, 0.02 + 0.03 * pw); }
    // éclaboussures sur le buste quand la tête saigne
    if (ev.head && pw > 0.4) { const g2 = victim.view.groups.chest, rb2 = victim.parts.chest.rb; const t2 = rb2.translation(); const { lp, ln } = toLocal(rb2, new THREE.Vector3(t2.x + dir.x * 0.1, t2.y + 0.15, t2.z + dir.z * 0.1)); fx.stain(g2, lp, ln, 0.025 + 0.03 * pw); }
  }
  if (attacker?.view && !ev.projectile) {
    let best = null, bd = 1e9; for (const s2 of ['L', 'R']) { const rb = attacker.parts['farm' + s2].rb, t = rb.translation(), d2 = (t.x - P.x) ** 2 + (t.y - P.y) ** 2 + (t.z - P.z) ** 2; if (d2 < bd) { bd = d2; best = s2; } }
    const rb = attacker.parts['farm' + best].rb, { lp } = toLocal(rb, P); fx.stain(attacker.view.groups['farm' + best], new THREE.Vector3(0, -0.25, 0).lerp(lp, 0.2), new THREE.Vector3(0, -0.4, 0.6), 0.025 + 0.02 * pw);
  }
  // gros coup à la tête : le sang gicle encore un moment (nez cassé, arcade ouverte)
  if (ev.head && pw > 0.55 && victim) {
    const hd = victim.parts.head.rb; fx.stream(() => { const t = hd.translation(); return new THREE.Vector3(t.x, t.y - 0.02, t.z); }, () => { const q = hd.rotation(); return new THREE.Vector3(0, -0.1, 1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)).add(dir.clone().multiplyScalar(0.6)); }, 0.35 + 0.5 * pw, 40, 0.6 + pw);
  }
  // visage marqué, tête qui s'écrase
  if (victim?.view) {
    const v = victim.view; v.bruise = Math.min(1, v.bruise + ev.dmg / CFG.hpMax * (ev.head ? 1.6 : 0.5)); v.hurtT = performance.now();
    if (ev.head) {
      if (pw > 0.55 && !v.blackEye) v.blackEye = Math.random() < 0.5 ? 1 : -1;
      const q = victim.parts.head.rb.rotation(), qi = new THREE.Quaternion(q.x, q.y, q.z, q.w).invert();
      headHit(v.headFx, dir.lengthSq() > 1e-6 ? dir.clone().applyQuaternion(qi) : new THREE.Vector3(0, 0, -1), pw);
    } else if (pw > 0.5) { const q = victim.parts.head.rb.rotation(); headHit(v.headFx, dir.clone().applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w).invert()), pw * 0.35); }
  }
  // score du coup (au-dessus de celui qui encaisse) : la puissance réelle de l'impact
  if ((mine || camNear(P, 15)) && ev.J) {
    const tier = fx.score(ev.score ?? Math.round(ev.J), victim ? headPos(victim) : P, { follow: victim ? () => headPos(victim) : null });
    if (mine && tier >= 1) camShake = Math.max(camShake, tier === 2 ? 0.16 : 0.06);
  }
  if (!mine && !camNear(P)) return;
  if (!mine && Math.random() < 0.25) return;   // (entre PNJ, pas une bulle à chaque fois)
  // onomatopée d'impact
  const word = Math.random() < 0.04 && pw > 0.6 ? 'Stonks !' : ev.projectile === 'bouteille' || ev.projectile === 'verre' ? (Math.random() < 0.6 ? 'Schling !' : pickWord(WORDS.mid)) : pickWord(pw < 0.3 ? WORDS.small : pw < 0.65 ? WORDS.mid : WORDS.big);
  fx.bubble(word, P, { kind: 'impact', power: pw });
  // expression de combat de celui qui frappe (gros coups seulement, pas à chaque fois)
  if (attacker && pw > 0.65 && Math.random() < 0.4) {
    let list = WORDS.combat;
    if (ev.projectile === 'bouteille' || attacker.dk() > 1.0) list = ['Coup de gnole !', ...WORDS.combat];
    else if (ev.head) list = ['Le bourre-pif !', 'C\'est le crochet !', ...WORDS.combat];
    fx.bubble(pickWord(list), headPos(attacker), { kind: 'combat', delay: 0.08, follow: () => headPos(attacker) });
  }
  // réaction de celui qui encaisse
  if (victim && Math.random() < 0.35 + 0.45 * pw) {
    const r = ev.ko || victim.ko ? 'Areuh !' : ev.projectile ? (Math.random() < 0.6 ? 'Gloups !' : 'Ouf !') : ev.head ? (Math.random() < 0.65 ? 'Dah !' : pickWord(WORDS.react)) : (Math.random() < 0.6 ? 'Ouf !' : pickWord(WORDS.react));
    fx.bubble(r, headPos(victim), { kind: 'react', delay: 0.15 + Math.random() * 0.2, follow: () => headPos(victim) });
  }
}
const grabRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffee66, depthTest: false }));
grabRing.rotation.x = Math.PI / 2; grabRing.renderOrder = 25; grabRing.visible = false;
// cible de la visée auto (petits objets) et flèche de direction du lancer à deux mains
const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.47, 32), new THREE.MeshBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.8, depthTest: false }));
aimRing.rotation.x = -Math.PI / 2; aimRing.renderOrder = 16; aimRing.visible = false;
const aimArrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.2, 3), new THREE.MeshBasicMaterial({ color: 0xffaa33, transparent: true, opacity: 0.75, depthTest: false }));
aimArrow.renderOrder = 16; aimArrow.visible = false;
function updateGrabHint() {
  if (!grabRing.parent) { fxRoot.add(grabRing); fxRoot.add(aimRing); fxRoot.add(aimArrow); }
  let best = null;
  const nHold = player.arms.filter((a) => a.hold).length;
  if (!player.carry && nHold < 2 && player.state === 'debout') { const f = sim.nearestGrabbable(player); if (f && (f.o.mass < 2 || !nHold)) best = f; }
  grabRing.visible = false;
  // objet qu'on peut saisir : il s'éclaire doucement (plus fort pour le gros mobilier), sans anneau
  const tgt = best ? best.o : (!player.carry && !nHold && player.state === 'debout' ? sim.pickBig(player) : null);
  highlight(tgt);
  // visée auto : on montre qui sera visé quand on tient un petit objet
  const foe = player.foe, holdSmall = player.arms.some((a) => a.hold);
  const aimOk = holdSmall && foe && foe.dist < CFG.autoAimRange && player.angTo(player.foeYaw()) < CFG.autoAimCone;
  aimRing.visible = false; if (aimOk && false) { const t = foe.h.parts.trunk.rb.translation(); aimRing.position.set(t.x, 0.02, t.z); }
  // lancer à deux mains : flèche au sol dans la direction choisie
  const C = player.carry;
  aimArrow.visible = !!(C && C.phase === 'charge');
  if (aimArrow.visible) { const yaw = C.yaw ?? player.heading, t = player.parts.trunk.rb.translation();
    aimArrow.position.set(t.x + Math.sin(yaw) * 1.3, 0.03, t.z + Math.cos(yaw) * 1.3); aimArrow.rotation.set(0, yaw, 0); aimArrow.rotateX(Math.PI / 2); aimArrow.scale.set(1, 0.6 + C.c * 1.2, 1); }
}
let hlObj = null;
function highlight(o) {
  if (hlObj && hlObj !== o) { hlObj.view?.traverse((m) => { if (m.userData.hlOrig) { m.material.dispose(); m.material = m.userData.hlOrig; m.userData.hlOrig = null; } }); hlObj = null; }
  if (!o || !o.view || (G && !G.allowInput())) return;
  if (hlObj !== o) { hlObj = o; o.view.traverse((m) => { if (m.isMesh && !m.userData.hlOrig && m.material?.emissive) { m.userData.hlOrig = m.material; m.material = m.material.clone(); } }); }
  const k = (o.mass >= 2 ? 0.32 : 0.22) * (0.65 + 0.35 * Math.sin(performance.now() / 260));
  o.view.traverse((m) => { if (m.userData.hlOrig) { m.material.emissive.setRGB(1.0 * k, 0.7 * k, 0.3 * k); } });
}
function thinkBots(dt) { for (const h of humans) if (h !== player) { if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, dt, Math.random); else npcThink(h, sim, dt, Math.random, player); } }
let seqOff = 0, jumpBufT = 0, kickHoldT = 0; const PIGEON_Z = 5.6;
// point visé par le réticule (centre de l'écran) : rayon depuis la caméra, en ignorant son propre corps et l'objet tenu
const _rd = new THREE.Vector3();
function reticlePoint() {
  if (!sim?.world || !player) return null;
  camera.getWorldDirection(_rd); const o = camera.position, R = sim.R, own = new Set(player.list.map((q) => q.rb.handle));
  if (player.carry) own.add(player.carry.obj.rb.handle); for (const a of player.arms) if (a.hold) own.add(a.hold.obj.rb.handle);
  const hit = sim.world.castRay(new R.Ray({ x: o.x, y: o.y, z: o.z }, { x: _rd.x, y: _rd.y, z: _rd.z }), 40, true, undefined, undefined, undefined, undefined, (c) => { const b = c.parent(); return !b || !own.has(b.handle); });
  const t = hit ? hit.timeOfImpact : 40; return { x: o.x + _rd.x * t, y: o.y + _rd.y * t, z: o.z + _rd.z * t };
}
function readInput(dt) {
  let mx = 0, mz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  // relatif à la caméra
  const fwd = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) }, right = { x: -fwd.z, z: fwd.x };
  const inp = player.input;
  if (G && !G.allowInput()) { mx = mz = 0; mouseBtn.lTap = mouseBtn.rTap = mouseBtn.mTap = false; }
  inp.x = fwd.x * mz + right.x * mx;
  inp.z = fwd.z * mz + right.z * mx;
  inp.aimYaw = Math.atan2(fwd.x, fwd.z);            // le perso regarde là où vise la caméra
  inp.aimPitch = 0.32 - camPitch;                     // viser plus haut = lancer plus en cloche
  // objet en main (souris) : le lancer vise le point exact sous le réticule (décor ou personnage), plus seulement l'inclinaison de la caméra
  inp.aimPoint = !isTouch && !fpvOn && (player.carry || player.arms.some((a) => a.hold)) ? reticlePoint() : null;
  // tireur en vue subjective : on lance là où l'on regarde (un poil en cloche), et on ne bouge pas de son poste
  if (fpvOn) { inp.aimPitch = (-camPitch + 0.06 - CFG.throw2Loft) / CFG.throwPitchK; inp.lat = round?.mode === 'quilles' ? MM.clamp(mx, -1, 1) : 0; inp.x = inp.z = 0; } else inp.lat = undefined;
  inp.throwPitch = fpvOn && round?.mode === 'lasso' ? -camPitch : undefined;   // (pioche lancée : là où l'on regarde)   // (Quilles : gauche / droite le long de la ligne de lancer)
  inp.jump = keys.has('Space') && !fpvOn;
  // au sol : clic gauche (ou F) = tenter de se relever ; ZQSD = ramper / se traîner / pivoter
  const downNow = player.state === 'au sol' && !player.ko;
  inp.getup = (downNow && keys.has('KeyF')) || (downNow && (mouseBtn.l || !!mouseBtn.lTap));
  // debout : F (ou clic molette) = coup de jambe (genou si l'adversaire est collé, sinon coup de pied qui repousse)
  // (un clic molette bref est gardé 0,1 s : à plus de 60 images/s, ou en ligne, un appui d'une seule image était perdu entre deux pas de simulation)
  if (mouseBtn.mTap) kickHoldT = performance.now() + 100; mouseBtn.mTap = false;
  inp.kick = !downNow && (keys.has('KeyF') || performance.now() < kickHoldT);
  inp.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  // (un clic très bref, entre deux images, compte quand même)
  inp.attack = !downNow && (mouseBtn.l || !!mouseBtn.lTap); mouseBtn.lTap = false;
  // compteur d'appuis : la simulation ne rate jamais un clic ou un tap, même plus court qu'un pas de calcul
  { const tot = (mouseBtn.seq || 0) + (isTouch ? touch.attackSeq : 0); if ((G && !G.allowInput()) || downNow) seqOff = tot - (inp.attackSeq | 0); inp.attackSeq = tot - seqOff; }
  inp.grab = mouseBtn.r || !!mouseBtn.rTap || keys.has('KeyE'); mouseBtn.rTap = false;
  inp.drink = keys.has('KeyB');
  inp.push = keys.has('KeyC');
  inp.slapL = inp.slapR = false;
  // tactile : joystick (jusqu'au bord = courir), gros boutons, visée automatique vers l'adversaire proche
  if (isTouch) {
    const tm = G && !G.allowInput() ? 0 : 1;
    inp.x += (fwd.x * touch.mz + right.x * touch.mx) * tm; inp.z += (fwd.z * touch.mz + right.z * touch.mx) * tm;
    if (fpvOn && round?.mode === 'quilles') inp.lat = MM.clamp((inp.lat || 0) + touch.mx * tm * 1.3, -1, 1);   // (lanceur : le joystick gauche / droite le fait glisser le long de sa ligne)
    inp.sprint ||= touch.run && touch.mag > 0.2 && tm > 0;   // le joystick seul = marche (analogique) ; courir = bouton dédié
    const tA = touch.attack || touch.attackTap, tK = touch.kick || touch.kickTap;
    inp.getup ||= downNow && tA; inp.attack ||= !downNow && tA; inp.kick ||= !downNow && tK;
    // saut au doigt : un appui bref est gardé 0,35 s (le saut n'part que pieds au sol : sinon un tapotis tombait entre deux pas)
    if (touch.jumpTap) jumpBufT = 0.35; jumpBufT = Math.max(0, jumpBufT - dt);
    inp.grab ||= touch.grab || touch.grabTap; inp.jump ||= touch.jump || jumpBufT > 0;
    const foe = player.foe;
    if (foe && foe.dist < 2.6 && (tA || tK) && !player.arms.some((a) => a.hold) && !player.carry) { const fy = player.foeYaw(); let dd = fy - inp.aimYaw; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); if (Math.abs(dd) < 1.9) inp.aimYaw = fy; }
    touchTick();
  }
  // commandes propres à chaque mini-jeu (mêmes gestes sur PC et au doigt)
  const md = round?.mode, rec = round?.players.find((r) => r.h === player);
  if (md === 'chairs') {
    // s'asseoir : un clic, E, ou le gros bouton (le compteur d'appuis ne rate aucun tap)
    // à l'arrêt de la musique : près d'une chaise libre, le clic fait s'asseoir ; sinon il frappe (maintenir pour charger),
    // et F / clic molette donne un coup de pied — de quoi déloger un assis dont la place n'est pas encore validée
    const sq = inp.attackSeq | 0, nearFree = !player.seat && nearFreeChair(round, player), tap = sq !== (player._sitSeq ?? sq) || (isTouch && touch.attack);
    inp.sit = keys.has('KeyE') || (nearFree && tap); player._sitSeq = sq;
    if (nearFree || player.seat || round.phase !== 'stop') { inp.attack = false; inp.kick = round.phase === 'stop' && !nearFree ? inp.kick : false; }
  } else if (md === 'mine' || md === 'joute' || ((md === 'lasso' || md === 'diligence') && player.seat)) {
    // wagonnet (et cheval, à la joute) : Q / D (← →) diriger, Z (↑) pousser, S / Espace (↓) freiner, A / E se pencher, clic (ou bouton) : baffe
    const allow = !G || G.allowInput();
    let st = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
    const horse = md !== 'mine';
    let push = keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0, brake = keys.has('KeyS') || keys.has('ArrowDown') || (keys.has('Space') && md === 'mine') ? 1 : 0;
    let lean = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
    // à cheval, au doigt : réponse progressive (petit mouvement = petite correction, fin réglage possible), zone morte au centre
    if (isTouch) { const mx = Math.abs(touch.mx) < 0.08 ? 0 : touch.mx; st += horse ? -Math.sign(mx) * Math.pow(Math.min(1, Math.abs(mx) / 0.85), md === "lasso" || md === 'diligence' ? 1.25 : 1.8) : -touch.mx;
      if (touch.mz > 0.45) push = 1; if (touch.mz < -0.35) brake = Math.min(1, (-touch.mz - 0.2) * 1.6); if (touch.jump && (md === 'mine' || md === 'diligence')) brake = 1; }
    if (md === 'diligence' && keys.has('Space')) brake = 1;
    // (sans commande de penchée, le pilote se penche de lui-même dans le virage)
    if (!lean && Math.abs(st) > 0.2) lean = -0.45 * Math.sign(st) * Math.min(1, Math.abs(st));
    inp.cart = allow ? { steer: MM.clamp(st, -1, 1), push, brake, lean } : { steer: 0, push: 0, brake: 0, lean: 0 };
    inp.cartSlap = allow && (mouseBtn.l || (isTouch && touch.attack)); inp.cartSlapSeq = inp.attackSeq;
    inp.pick = (md === 'joute' || md === 'diligence') && allow && (mouseBtn.l || (isTouch && touch.attack));
    if (md === 'diligence') inp.cartSlap = false;   // (Joute : maintenir = préparer la pioche, relâcher = frapper)
    if (md === 'lasso') { inp.lasso = allow && (mouseBtn.l || (isTouch && touch.attack)); inp.tugSeq = inp.attackSeq; inp.rope = allow && (mouseBtn.r || keys.has('KeyE') || (isTouch && touch.grab)); inp.cart.jump = allow && (keys.has('Space') || (isTouch && touch.jump)); }
    inp.x = inp.z = 0; inp.attack = inp.kick = inp.grab = inp.jump = inp.sprint = false;
  } else if (md === 'lasso') {
    // à pied : cavalier désarçonné (lasso), piéton (pioche), capturé (se débattre : chaque appui compte, même traîné au sol), prisonnier (hors-jeu)
    const allow = !G || G.allowInput(), lrec = round.players.find((r) => r.h === player), atk = mouseBtn.l || (isTouch && touch.attack), tot = (mouseBtn.seq || 0) + (isTouch ? touch.attackSeq : 0);
    inp.lasso = inp.pick = false; inp.tugSeq = tot;
    if (lrec?.caught) inp.getup = false;
    else if (lrec?.team === 'pied') { inp.pick = allow && !downNow && atk; inp.pickThrow = allow && !downNow && (mouseBtn.r || keys.has('KeyE') || (isTouch && touch.grab)); }
    else inp.lasso = allow && !downNow && atk;
    inp.rope = allow && (mouseBtn.r || keys.has('KeyE') || (isTouch && touch.grab));
    inp.attack = inp.kick = inp.grab = false;
    if (lrec?.out) { inp.x = inp.z = 0; inp.jump = inp.sprint = false; inp.pick = false; }
  } else if (md === 'parkour') {
    inp.hang = mouseBtn.r || keys.has('KeyE') || (isTouch && touch.grab);                    // s'agripper (maintenu ; relâcher = s'élancer)
    inp.attack = inp.kick = inp.grab = false; inp.getup ||= downNow && (mouseBtn.l || (isTouch && (touch.attack || touch.attackTap)));
  } else if (md === 'quilles' && rec && rec.i === round.thrower) {
    inp.bowl = !player.carry && (mouseBtn.l || (isTouch && touch.attack));                  // pousser un tonneau couché (maintenir = charger)
    inp.kick = false;
  }
  // les autres : IA simple (ou rien)
  if (G && !G.allowInput()) Object.assign(inp, { attack: false, grab: false, kick: false, jump: false, sprint: false, drink: false, push: false, getup: false, bowl: false, crouch: false, sit: false, hang: false });
  if (net.active) return;
  if (round) { if (!G?.ff && !botDuel()) thinkBots(dt); return; }   // (en accéléré, les IA réfléchissent à chaque pas de calcul)
  for (const h of humans) if (h !== player) {
    if (opts.botsAttack) { if (h.role && h.role !== 'player') npcThink(h, sim, dt, Math.random, player); else botThink(h, player, dt, Math.random, sim); }
    else Object.assign(h.input, { x: 0, z: 0, slapL: false, slapR: false, attack: false, aimYaw: null });
  }
}

function resetAll() { if (G && G.state !== 'sandbox' && G.state !== 'menu') return; buildSim(); buildViews(); }
// une manche de la série : saloon tout neuf, participants (le joueur + les IA) puis le décor vivant
function startRound(spec) {
  sim = new Sim(R, { arena: ARENA_OF[spec.mode] });
  round = createRound(sim, R, isTouch ? { ...spec, lite: true } : spec);
  humans = [...sim.humans];
  player = round.players.find((r) => !r.bot)?.h || round.players[0].h;
  buildViews(); camOverride = null; winnerShown = null;
  const t = player.parts.trunk.rb.translation(); camYaw = Math.atan2(-Math.sin(player.heading), -Math.cos(player.heading)); camTarget.set(t.x, t.y + 0.45, t.z); camDistS = camDist;
  return round;
}

// ---------- Panneau de réglage ----------
const gui = new GUI({ title: 'Réglages physiques' });
// Tes réglages sont gardés : à chaque changement ils sont enregistrés dans ce navigateur, et réappliqués
// au chargement (même sur une nouvelle version du jeu). Seules les valeurs que tu as changées sont gardées.
gui.onChange(() => saveUserSettings());
gui.add(opts, 'music').name('Musique (banjos)').onChange(() => snd.setVolumes(opts.music ? opts.musicVol : 0, opts.sfx ? opts.sfxVol : 0));
gui.add(opts, 'musicVol', 0, 3, 0.05).name('volume musique').onChange(() => snd.setVolumes(opts.music ? opts.musicVol : 0, opts.sfx ? opts.sfxVol : 0));
gui.add(opts, 'sfx').name('Bruitages').onChange(() => { snd.enabled = opts.sfx; snd.setVolumes(opts.music ? opts.musicVol : 0, opts.sfx ? opts.sfxVol : 0); });
gui.add(opts, 'sfxVol', 0, 2, 0.05).name('volume bruitages').onChange(() => snd.setVolumes(opts.music ? opts.musicVol : 0, opts.sfx ? opts.sfxVol : 0));
gui.add(opts, 'hitDiag').name('Diagnostic des coups').onChange((v) => { diagEl.style.display = v ? 'block' : 'none'; });
gui.add(opts, 'mouseCapture').name('Capture de la souris (L)').onChange((v) => setMouseCapture(v)).listen();
// Train de la mine : tous les réglages du wagonnet (gardés dans ce navigateur ; appliqués tout de suite aux wagonnets en course)
{ const fM = gui.addFolder('Train de la mine (wagonnet)'); fM.close();
  const upd = () => { saveMineSettings(globalThis.localStorage); if (round?.mode === 'mine') for (const r of round.players) applyCartSettings(r.cart); };
  const A = (k, a, b, st, name) => fM.add(MINE, k, a, b, st).name(name).onChange(upd).listen();
  A('grip', 0.3, 4, 0.05, 'adhérence des pneus'); A('sideGrip', 0.2, 2, 0.05, 'adhérence latérale');
  A('steerMax', 0.15, 0.8, 0.01, 'braquage max (rad)'); A('steerRate', 0.5, 6, 0.1, 'sensibilité du volant'); A('steerReturn', 0.5, 8, 0.1, 'retour du volant'); A('steerSpeedK', 0, 0.1, 0.005, 'moins de braquage vite'); A('steerRamp', 0.5, 10, 0.1, 'progressivité de la direction');
  A('maxSpeed', 6, 30, 0.5, 'vitesse de pointe (m/s)'); A('pushForce', 0, 1500, 10, 'poussée / accélération'); A('drag', 0, 3, 0.05, 'résistance à l’avancement');
  A('brake', 0, 80, 1, 'freinage'); A('brakeRamp', 0.3, 10, 0.1, 'progressivité du frein'); A('comHeight', -0.6, 0.4, 0.01, 'centre de gravité (hauteur)'); A('frontWeight', 0.2, 0.8, 0.01, 'poids à l’avant');
  A('suspStiff', 5, 120, 1, 'suspension : raideur'); A('suspComp', 0.5, 10, 0.1, 'amortissement (compression)'); A('suspRelax', 0.5, 10, 0.1, 'amortissement (détente)'); A('suspTravel', 0.05, 0.5, 0.01, 'débattement (m)');
  A('antiRoll', 0, 2000, 10, 'stabilité latérale'); A('leanTorque', 0, 600, 5, 'effet de la penchée');
  A('seatHold', 200, 3000, 10, 'résistance à l’éjection (N)'); A('ejectDist', 0.15, 1, 0.01, 'écart d’éjection (m)');
  A('impactResist', 1, 20, 0.5, 'résistance aux chocs (roues)'); A('landResist', 1, 20, 0.5, 'résistance aux réceptions'); A('damageK', 0, 1, 0.01, 'dégâts par choc');
  fM.add({ reset: () => { Object.assign(MINE, MINE_DEFAULTS); upd(); } }, 'reset').name('↺ Valeurs par défaut'); }
const fIv = gui.addFolder('Ivresse');
fIv.add(CFG, 'drunk', 0, 1.3, 0.01).name('ivresse de départ');
fIv.add(CFG, 'drunkLegShare', 0, 1.5, 0.05).name('ivresse dans les jambes');
fIv.add(CFG, 'drunkUpShare', 0, 3, 0.05).name('ivresse dans le haut du corps');
fIv.add(CFG, 'drunkLag', 0, 2, 0.05).name('retard des réactions');
fIv.add(CFG, 'drunkCtrlLoss', 0, 1, 0.05).name('perte d’équilibre (très ivre)');
fIv.add(CFG, 'drunkPowerK', 0, 2, 0.05).name('bonus de force max');
fIv.add(CFG, 'drinkDrunk', 0, 0.4, 0.01).name('ivresse par verre');
fIv.add(CFG, 'vomitAt', 0.6, 1.3, 0.01).name('seuil de vomissement');
fIv.add(CFG, 'leanNoise', 0, 0.4, 0.01).name('inclinaison parasite');
fIv.add(CFG, 'headingNoise', 0, 1.5, 0.01).name('déviation direction');
fIv.add(CFG, 'stepNoise', 0, 0.3, 0.005).name('pieds mal placés (m)');
fIv.add(CFG, 'staggerRate', 0, 1, 0.01).name('titubements /s');
fIv.add(CFG, 'staggerForce', 0, 3, 0.05).name('force titubement');
const fLg = gui.addFolder('Jambes');
fLg.add(CFG, 'legStrength', 0.3, 1.5, 0.01).name('force des jambes');
fLg.add(CFG, 'legWobble', 0, 1, 0.01).name('tension qui varie');
fLg.add(CFG, 'buckleRate', 0, 2, 0.01).name('genoux qui lâchent /s');
fLg.add(CFG, 'buckleDepth', 0, 1, 0.01).name('force restante (lâcher)');
fLg.add(CFG, 'buckleTime', 0.1, 1.5, 0.01).name('durée du lâcher (s)');
fLg.add(CFG, 'kneeBend', 0, 1, 0.01).name('genoux fléchis au repos');
fLg.add(CFG, 'heightK', 200, 5000, 50).name('raideur verticale');
const fEq = gui.addFolder('Équilibre et pas'); fEq.close();
fEq.add(CFG, 'assist', 0, 2, 0.01).name('aide équilibre (0 = aucune)');
fEq.add(CFG, 'assistPush', 0, 5, 0.05).name('aide horizontale max');
fEq.add(CFG, 'trunkK', 0, 2000, 10).name('tronc tenu par la hanche');
fEq.add(CFG, 'stepTrigger', 0.02, 0.4, 0.005).name('seuil de pas (m)');
fEq.add(CFG, 'stepGain', 0.3, 2, 0.01).name('longueur des pas');
fEq.add(CFG, 'swingTime', 0.15, 0.8, 0.01).name('durée d\'un pas (s)');
fEq.add(CFG, 'stepHeight', 0.02, 0.3, 0.005).name('hauteur du pied');
fEq.add(CFG, 'transferK', 0, 100, 1).name('vitesse transfert de poids');
const fCt = gui.addFolder('Contrôle (sensation de pilotage)');
fCt.add(CFG, 'control', 0, 1.5, 0.05).name('contrôle (0 = pur ragdoll)');
fCt.add(CFG, 'ctrlUpK', 0, 6000, 50).name('buste maintenu droit');
fCt.add(CFG, 'ctrlVelK', 0, 20, 0.5).name('suivi de la vitesse voulue');
fCt.add(CFG, 'ctrlAccel', 0, 20, 0.5).name('accélération max');
fCt.add(CFG, 'ctrlLift', 0, 1.5, 0.05).name('aide pour tenir la hauteur');
fCt.add(CFG, 'ctrlTiltFade', 5, 60, 1).name('° où le contrôle lâche');
fCt.add(CFG, 'hitCtrlLoss', 0, 4, 0.1).name('perte de contrôle sur un coup');
fCt.add(CFG, 'inputLag', 0.02, 1, 0.01).name('temps de réponse (s)');
fCt.add(CFG, 'pushImpulse', 0, 600, 10).name('poussée : force');
fCt.add(CFG, 'pushMomentum', 0, 3, 0.1).name('poussée : élan du sprint');
fCt.add(CFG, 'throw2Speed', 4, 30, 0.5).name('chaise : vitesse de lancer');
fCt.add(CFG, 'autoAimCone', 0, 3.1, 0.05).name('visée auto : angle (rad)');
const fBo = gui.addFolder('Corps, sprint et fatigue'); fBo.close();
fBo.add(CFG, 'spineF', 0.5, 6, 0.1).name('colonne : raideur (Hz)');
fBo.add(CFG, 'spineZ', 0.1, 1.2, 0.05).name('colonne : amortissement');
fBo.add(CFG, 'spineBrace', 1, 4, 0.1).name('gainage pendant un coup');
fBo.add(CFG, 'spineSway', 0, 0.5, 0.01).name('buste vers la jambe d’appui');
fBo.add(CFG, 'sprintLeanAng', 0, 0.6, 0.01).name('sprint : bascule avant (rad)');
fBo.add(CFG, 'sprintCtrlV', 0, 1, 0.05).name('sprint : aide gardée');
fBo.add(CFG, 'cadenceMax', 1, 3, 0.05).name('foulées/s max');
fBo.add(CFG, 'muscleFullEnergy', 0.1, 1, 0.05).name('muscles pleins au-dessus de (énergie)');
fBo.add(CFG, 'muscleMin', 0, 1, 0.02).name('muscles à énergie nulle');
fBo.add(CFG, 'drunkMuscleLoss', 0, 1, 0.05).name('perte de muscles ivre mort');
fBo.add(CFG, 'energyRegen', 0, 20, 0.5).name('récup. énergie au repos /s');
fBo.add(CFG, 'shoveVmax', 1, 15, 0.5).name('geste : vitesse max objet (m/s)');
fBo.add(CFG, 'shoveJmax', 50, 800, 10).name('geste : poussée max (N·s)');
const fMv = gui.addFolder('Déplacement'); fMv.close();
fMv.add(CFG, 'walkSpeed', 0.2, 2.5, 0.05).name('vitesse marche');
fMv.add(CFG, 'moveForce', 0.3, 5, 0.05).name('accélération max (inertie)');
fMv.add(CFG, 'brakeForce', 0.05, 3, 0.01).name('freinage max (dur de s\'arrêter)');
fMv.add(CFG, 'turnRate', 0.3, 4, 0.05).name('vitesse de rotation');
fMv.add(CFG, 'sprintMul', 1, 4, 0.05).name('sprint : vitesse (x marche)');
fMv.add(CFG, 'sprintRamp', 0.2, 4, 0.05).name('sprint : temps d\'accélération');
fMv.add(CFG, 'sprintCost', 0, 40, 1).name('sprint : énergie /s');
fMv.add(CFG, 'massScale', 0.5, 2, 0.05).name('poids du corps (R pour appliquer)');
fMv.add(CFG, 'inputLag', 0.02, 1.5, 0.01).name('retard intention (s)');
const fCh = gui.addFolder('Chute / relevé'); fCh.close();
fCh.add(CFG, 'fallTilt', 15, 90, 1).name('inclinaison max (°)');
fCh.add(CFG, 'fallHeight', 0.3, 0.9, 0.01).name('affaissement max');
fCh.add(CFG, 'fallenMinTime', 0.3, 6, 0.1).name('temps au sol (s)');
fCh.add(CFG, 'getupTime', 0.5, 4, 0.05).name('durée relevé (s)');
fCh.add(CFG, 'getupFailChance', 0, 1, 0.01).name('échec relevé (ivre)');
fCh.add(CFG, 'fallenStiffness', 0, 0.6, 0.01).name('raideur au sol');
fCh.add(CFG, 'crawlSpeed', 0, 2, 0.05).name('vitesse en rampant');
fCh.add(CFG, 'crawlForceMax', 0, 30, 0.5).name('force de reptation');
const fJu = gui.addFolder('Saut / énergie'); fJu.close();
fJu.add(CFG, 'jumpPush', 0.5, 6, 0.05).name('poussée du saut (x poids)');
fJu.add(CFG, 'jumpCost', 0, 100, 1).name('coût saut');
fJu.add(CFG, 'energyRegen', 0, 50, 0.5).name('recharge /s');
const fSl = gui.addFolder('Baffes et vie'); fSl.close();
fSl.add(opts, 'botsAttack').name('les autres attaquent');
fSl.add(CFG, 'slapChargeTime', 0.3, 3, 0.05).name('temps de charge max (s)');
fSl.add(CFG, 'slapCost', 0, 60, 1).name('énergie par charge');
fSl.add(CFG, 'slapSpeedMax', 8, 40, 0.5).name('vitesse bras max');
fSl.add(CFG, 'slapImpulse', 20, 400, 5).name('force de la baffe');
fSl.add(CFG, 'slapLocal', 0, 1, 0.01).name('part sur la zone touchée');
fSl.add(CFG, 'slapDamage', 1, 80, 1).name('dégâts max');
fSl.add(CFG, 'slapKnockdown', 0, 1, 0.01).name('seuil de chute');
fSl.add(CFG, 'slapCurve', 0.5, 3, 0.05).name('courbe de puissance');
fSl.add(CFG, 'slapLunge', 0, 10, 0.1).name('le corps suit la baffe');
fSl.add(CFG, 'slapReact', 0, 1.5, 0.05).name('élan du bras repris au corps');
fSl.add(CFG, 'slapTwist', 0, 1.2, 0.01).name('torsion du buste');
fSl.add(CFG, 'fallDamage', 0, 15, 0.5).name('dégâts de chute (par m/s)');
fSl.add(CFG, 'hpMax', 20, 300, 5).name('vie max');
const fOb = gui.addFolder('Objets / boire'); fOb.close();
fOb.add(CFG, 'grabReach', 0.2, 1.2, 0.01).name('portée pour attraper');
fOb.add(CFG, 'grabMaxMass', 1, 40, 1).name('masse max portable (kg)');
fOb.add(CFG, 'throwSpeed', 2, 25, 0.5).name('vitesse de lancer');
fOb.add(CFG, 'throwDamage', 0, 6, 0.1).name('dégâts des objets lancés');
fOb.add(CFG, 'drinkEnergy', 0, 100, 1).name('énergie par verre');
fOb.add(CFG, 'drinkHeal', 0, 40, 1).name('vie par verre');
fOb.add(CFG, 'drinkDrunk', 0, 0.3, 0.01).name('ivresse par verre');
const fW = gui.addFolder('Monde / poussée'); fW.close();
fW.add(CFG, 'gravity', 2, 20, 0.1).name('gravité');
fW.add(CFG, 'pushSmall', 10, 300, 5).name('poussée test (P)');
fW.add(opts, 'mouseSens', 0.0005, 0.008, 0.0005).name('sensibilité souris');
fW.add(opts, 'shoulder', -0.8, 0.8, 0.05).name('caméra : décalage épaule');
fW.add(opts, 'gestureAmp', 50, 1000, 10).name('geste : ampleur max (px)');
fW.add(opts, 'gestureSpeed', 300, 8000, 100).name('geste : vitesse max (px/s)');
fW.add(opts, 'slowmo').name('ralenti (T)').listen();
fW.add(opts, 'extraHumans').name('saloon peuplé').onChange(resetAll);
fW.add(opts, 'spectators', 0, 4, 1).name('spectateurs debout').onFinishChange(resetAll);
fW.add(opts, 'seated', 0, 6, 1).name('clients attablés').onFinishChange(resetAll);
gui.add({ reset: resetAll }, 'reset').name('Réinitialiser la partie (Retour arrière)');
gui.add({ f: () => { if (confirm('Revenir aux valeurs par défaut du jeu ?')) { try { localStorage.removeItem(SETTINGS_KEY); } catch (_) {} Object.assign(CFG, JSON.parse(JSON.stringify(DEFAULT_CFG))); for (const k in DEFAULT_JOINTS) Object.assign(JOINTS[k], DEFAULT_JOINTS[k]); gui.controllersRecursive().forEach((c) => c.updateDisplay()); } } }, 'f').name('Revenir aux réglages par défaut');
gui.add({ exp: () => {
  const box = document.getElementById('export');
  box.value = JSON.stringify(userSettingsDiff(), null, 1); box.style.display = box.style.display === 'block' ? 'none' : 'block'; box.select();
  try { navigator.clipboard.writeText(box.value); } catch (_) {}
} }, 'exp').name('Copier mes réglages (à m’envoyer)');

// ---------- Cacher / montrer l'interface (touche H ou bouton en haut à droite) ----------
let uiHidden = false;
function toggleUI() {
  uiHidden = !uiHidden;
  for (const el of [document.getElementById('hud'), document.getElementById('help'), document.querySelector('.lil-gui.root') || document.querySelector('.lil-gui'), document.getElementById('export')])
    if (el) el.style.visibility = uiHidden ? 'hidden' : '';
  uiBtn.textContent = uiHidden ? 'Réglages (H)' : 'Cacher les réglages (H)';
}
const uiBtn = document.createElement('button');
uiBtn.id = 'uibtn'; uiBtn.textContent = 'Cacher les réglages (H)';
uiBtn.style.cssText = 'position:fixed;top:8px;right:8px;z-index:20;padding:5px 12px;border:0;border-radius:6px;background:rgba(0,0,0,.55);color:#fff;font:13px system-ui;cursor:pointer;opacity:.75';
uiBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
uiBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleUI(); });
document.body.appendChild(uiBtn);
setTimeout(() => { if (!uiHidden) toggleUI(); }, 0);   // (réglages et infos de mise au point cachés au départ)

// ---------- HUD ----------
// ce que fait le clic gauche maintenant (commande contextuelle)
// ---------- Rappel discret des commandes (selon ce qu'on peut faire à cet instant) ----------
const keysEl = document.getElementById('keys'); let keysKey = '', pkLook = 0.5;
function updateKeys() {
  const p = player, held = p.arms.find((a) => a.hold), K = (k, t, hot) => `<div${hot ? ' class="h"' : ''}><kbd>${k}</kbd>${t}</div>`;
  let rows;
  const md = round?.mode, rec = round?.players.find((r) => r.h === p);
  const pkA = md === 'parkour' ? round.pk?.A : null;
  if (p.state === 'au sol' && !p.ko && !(md === 'parkour' && pkA?.rec.h !== p)) rows = [K('Clic G / F', 'se relever', true), K('ZQSD', 'ramper')];
  else if (md === 'train') rows = [K('ZQSD', 'se déplacer'), K('Maj', 'courir'), K('Espace', 'sauter · devant un rebord : s’agripper et se hisser', true), K('Clic G', 'frapper'), K('Clic D', 'saisir'), K('F', 'coup de pied')];
  else if (md === 'diligence') rows = rec?.team === 'cocher' ? [K('Z / ↑', 'fouetter (accélérer)'), K('S / ↓ / Espace', 'freiner'), K('Q / D', 'diriger l’attelage'), K('À pied', 'approche-toi du banc pour y remonter', true)] : [K('Z / S / Q / D', 'cheval'), K('Clic G', 'maintenir : armer la pioche, relâcher : frapper (roues, caisse, chevaux, conducteur)', true)];
  else if (md === 'lasso' && rec?.team === 'pied' && !rec.caught) rows = [K('Z / Q / S / D', 'courir'), K('Maj', 'sprint'), K('Espace', 'sauter'), K('Clic G', 'maintenir : armer la pioche, relâcher : frapper', true), K('Clic D / E', 'maintenir : viser (la cible s’accroche), relâcher : lancer la pioche'), K('Souris', 'viser (haut : cavalier)')];
  else if (md === 'lasso') rows = rec?.caught ? [K('Clics répétés', 'se débattre', true), K('Clic D / E', 'maintenir : saisir la corde', true)] : [K('Z / S / Q / D', p.seat ? 'cheval' : 'marcher (vers ton cheval)'), K('Espace', 'sauter'), K('Clic G', 'maintenir (plus long = plus loin), relâcher : lancer', true), K('Souris', 'viser')];
  else if (md === 'joute') rows = [K('Z / S', 'accélérer / freiner', true), K('Q / D', 'tourner'), K('Clic G', 'maintenir : tendre la fourche (plus stable, plus fort) ; relâcher : estoc (part seul au croisement)', true), K('Souris', 'hauteur des dents : compense les secousses du cheval'), K('A / E', 'fourche plus en avant / plus sur le côté')];
  else if (md === 'mine') rows = [K('Q / D', 'diriger', true), K('Z', 'pousser (départ)', round.t < round.mine.t0 + 4), K('S / Espace', 'freiner'), K('A / E', 'se pencher'), K('Clic G', 'baffe au voisin')];
  else if (md === 'parkour' && pkA?.rec.h !== p) rows = [K('F', 'accélérer l’essai en cours', true), K('Souris', 'caméra')];
  else if (md === 'parkour' && p.hang) rows = [K('Z / S', 'se balancer (avant / arrière)', true), K('E / Clic D', 'relâcher : s’élancer', true)];
  else if (md === 'parkour' && p.state === 'au sol') rows = [K('Clic G / F', 'se relever', true)];
  else if (md === 'parkour') rows = [K('ZQSD', 'avancer'), K('Maj', 'courir (élan)'), K('Espace', 'sauter'), K('E / Clic D', 'maintenir : s’agripper (relâcher : s’élancer)', !!pkA?.hint?.can), K('Souris', 'caméra')];
  else if (md === 'chairs') rows = [K('ZQSD', 'se déplacer'), K('Maj', 'courir'), K('Clic / E', 's’asseoir (près d’une chaise libre)', round.phase === 'stop'), K('Clic G', 'frapper un assis pour le déloger', round.phase === 'stop'), K('F', 'coup de pied', round.phase === 'stop')];
  else if (md === 'pigeon' && fpvOn) rows = [K('Souris', 'viser (la courbe montre la chute)', true), K('Clic G', 'maintenir : puissance, relâcher : lancer', true)];
  else if (md === 'quilles' && fpvOn) rows = p.carry ? [K('Souris', 'viser', true), K('Clic G', 'maintenir puis relâcher : lancer', true)] : [K('Q / D', 'glisser vers un tonneau', true), K('Clic G', 'maintenir : pousser le tonneau', true), K('Clic D', 'le soulever pour le lancer')];
  else if (md === 'quilles' && rec?.i === round.thrower && !p.carry) rows = [K('Q / D', 'se décaler devant un tonneau'), K('Souris', 'viser'), K('Clic G', 'maintenir puis relâcher : pousser', true), K('Clic D', 'soulever un tonneau')];
  else if (md === 'quilles' && p.punchOnly && p.state !== 'au sol') rows = [K('ZQSD', 'esquiver'), K('Maj', 'courir'), K('Espace', 'sauter'), K('Clic G', 'coup de poing', true)];
  else if (p.ko) rows = [K('Retour', 'nouvelle partie'), K('Tab', 'jouer un autre combattant')];
  else if (p.noFight || G?.round?.mode === 'pigeon' && G.round.shooters && !G.round.shooters.has(G.round.players.find((r) => r.h === p)?.i)) rows = [K('ZQSD', 'esquiver'), K('Maj', 'courir'), K('Espace', 'sauter'), K('Souris', 'caméra')];
  else if (p.state === 'au sol') rows = [K('ZQSD', 'ramper'), K('Clic G', 'se relever', true)];
  else if (p.carry) rows = [K('ZQSD', 'se déplacer'), K('Clic G', 'maintenir puis relâcher : lancer', true), K('Clic D', 'lâcher')];
  else if (p.drag) rows = [K('ZQSD', 'traîner'), K('Clic G', '+ geste de souris : pousser', true), K('Clic D', 'lâcher')];
  else if (held) rows = [K('ZQSD', 'se déplacer'), K('Souris', 'viser'), K('Clic G', held.hold.obj.full ? 'boire' : 'lancer', true), K('Clic D', 'lâcher')];
  else { const nf = p.state === 'debout' ? sim.nearestGrabbable(p) : null, near = nf ? nf.o : null, big = sim.pickBig(p);
    rows = [K('ZQSD', 'se déplacer'), K('Souris', 'caméra'), K('Maj', 'courir'), K('Clic G', (p.sprintK || 0) > 0.5 ? 'pousser' : 'frapper (maintenir : charger)'), K('F', 'coup de pied / genou')];
    if (near) rows.push(K('Clic D', 'saisir : ' + near.kind, true)); else if (big) rows.push(K('Clic D long', 'agripper : ' + big.kind, true)); else rows.push(K('Clic D', 'saisir un objet'));
    rows.push(K('Espace', 'sauter')); }
  const html = rows.join(''); if (html !== keysKey) { keysKey = html; keysEl.innerHTML = html; }
}
function contextHint() {
  const held = player.arms.find((a) => a.hold), p = player;
  let t = '';
  if (p.drag) t = mouseBtn.l ? `<b>${p.drag.obj.kind}</b> : fais un geste de souris brusque puis relâche pour le pousser` : `tu traînes <b>${p.drag.obj.kind}</b> · clic gauche maintenu + geste de souris = le pousser · clic droit = lâcher`;
  else if (p.carry) t = `tu portes <b>${p.carry.obj.kind}</b> · clic gauche maintenu = lancer vers le viseur`;
  else if (held && held.phase === 'drink') t = `glou glou…`;
  else if (held && held.hold.obj.full) t = `clic gauche = boire (<b>${held.hold.obj.kind}</b> plein)`;
  else if (held) t = `clic gauche = lancer (<b>${held.hold.obj.kind}</b>)`;
  else if (p.state === 'debout') { const big = sim.pickBig(p); t = 'clic gauche = coup de poing' + (big ? ` · clic droit maintenu = agripper <b>${big.kind}</b>` : ''); }
  return t ? `<div class="row small">${t}</div>` : '';
}
const hud = document.getElementById('hud');
// ---------- HUD permanent : énergie, vie, alcoolémie (toujours affiché, même interface cachée) ----------
const statsEl = document.getElementById('stats');
function alcoLabel(gl) { return gl < 0.3 ? 'à jeun' : gl < 0.8 ? 'pompette' : gl < 1.4 ? 'éméché' : gl < 2.0 ? 'bourré' : gl < 2.6 ? 'rond comme une queue de pelle' : 'ivre mort'; }
// bandeau de l'arène (combattants encore debout) et annonce du vainqueur
const arenaEl = document.getElementById('arena'), winnerEl = document.getElementById('winner');
let winnerShown = null;
function updateArena() {
  const cs = humans.filter((h) => h.contestant || h.role === 'player'), alive = cs.filter((h) => !h.ko);
  const nm = (h) => h === player ? 'Toi' : h.name || 'Un client';
  arenaEl.style.display = (G && G.state !== 'sandbox') || (uiHidden && !sim.over) ? 'none' : 'block';
  if (G && G.state !== 'sandbox') { winnerEl.style.display = 'none'; return; }
  arenaEl.innerHTML = sim.over ? 'Fin du combat · <i>Retour arrière</i> = nouvelle partie' : `Dernier debout · encore en lice : <i>${alive.length}</i> / ${cs.length}${alive.length <= 4 ? ' — ' + alive.map(nm).join(', ') : ''}`;
  if (sim.over && winnerShown !== sim.over) { winnerShown = sim.over; const w = sim.over.winner;
    winnerEl.innerHTML = w ? `Vainqueur : ${nm(w)}<small>${w === player ? 'Tu es le dernier debout dans le saloon !' : 'Le dernier debout dans le saloon'} · Retour arrière = nouvelle partie</small>` : `Tout le monde au tapis !<small>Retour arrière = nouvelle partie</small>`;
    winnerEl.style.display = 'block'; }
  if (!sim.over && winnerShown) { winnerShown = null; winnerEl.style.display = 'none'; }
}
// HUD du joueur : des symboles plutôt que des chiffres (cœur et barre de vie, éclair d'énergie, petits verres d'ivresse)
const SVG = {
  heart: (f) => `<svg viewBox="0 0 24 22" width="24" height="22" aria-hidden="true"><path d="M12 21 L2 10 A5.5 5.5 0 0 1 12 4 A5.5 5.5 0 0 1 22 10 Z" fill="${f > 0 ? '#d23a2a' : '#4a3a30'}" stroke="#1a0c04" stroke-width="1.5"/></svg>`,
  bolt: (f, id) => `<svg viewBox="0 0 24 32" width="22" height="30" aria-hidden="true"><defs><clipPath id="${id}"><rect x="0" y="${(32 * (1 - f)).toFixed(1)}" width="24" height="32"/></clipPath></defs><path d="M14 1 L3 18 H11 L8 31 L21 12 H13 Z" fill="#3a2a18" stroke="#1a0c04" stroke-width="1.5"/><path d="M14 1 L3 18 H11 L8 31 L21 12 H13 Z" fill="${f > 0.5 ? '#ffe04a' : f > 0.25 ? '#e8b030' : '#e0703a'}" clip-path="url(#${id})"/></svg>`,
  glass: (f, id) => `<svg viewBox="0 0 22 28" width="19" height="25" aria-hidden="true"><defs><clipPath id="${id}"><rect x="0" y="${(4 + 22 * (1 - f)).toFixed(1)}" width="22" height="28"/></clipPath></defs><path d="M3 4 H19 L17 26 H5 Z" fill="rgba(255,240,210,.12)"/><path d="M3 4 H19 L17 26 H5 Z" fill="#e8962a" clip-path="url(#${id})"/><path d="M3 4 H19 L17 26 H5 Z" fill="none" stroke="#f3e2bc" stroke-width="1.6"/></svg>`,
};
let statsKey = '';
function updateStats() {
  updateArena(); updateKeys();
  const e = Math.max(0, player.energy / CFG.energyMax), hp = Math.max(0, player.hp / CFG.hpMax), gl = player.dk() * 2.2;
  // ivresse : 5 verres (2,6 g/L = tous pleins), qui tanguent quand on est très ivre
  const lv = Math.min(5, gl / 0.52), ph = player.drunkPhase();
  const glasses = Array.from({ length: 5 }, (_, i) => SVG.glass(Math.max(0, Math.min(1, lv - i)), 'gl' + i)).join('');
  const segs = Array.from({ length: 5 }, (_, i) => `<i style="opacity:${Math.max(0.15, Math.min(1, e * 5 - i)).toFixed(2)}"></i>`).join('');
  const note = player.ko ? '<div class="note ko">K.O.</div>' : player.state === 'au sol' ? '<div class="note">au sol : clic gauche pour se relever</div>' : (player.vomitT || 0) > 0 ? '<div class="note">il vomit…</div>' : '';
  const html = `<div class="st-row">${SVG.heart(hp)}<span class="hpbar"><i style="width:${(hp * 100).toFixed(0)}%;background:${player.ko ? '#777' : '#d23a2a'}"></i></span></div>
    <div class="st-row${e < 0.25 ? ' tired' : ''}">${SVG.bolt(e, 'bolt')}<span class="segs">${segs}</span></div>
    <div class="st-row"><span class="glasses${ph >= 3 ? ' wob' : ph >= 2 ? ' wob1' : ''}">${glasses}</span></div>${note}`;
  if (html !== statsKey) { statsKey = html; statsEl.innerHTML = html; }
}
let fps = 60, fpsAcc = 0, fpsN = 0;
function updateHud(dt) {
  updateStats();
  if (uiHidden) return;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  const d = player.debug, e = player.energy / CFG.energyMax;
  const Wt = player.mass * CFG.gravity, ldL = player.legs[0].loadS / Wt, ldR = player.legs[1].loadS / Wt;
  const stCls = { [STATE.STAND]: 'ok', [STATE.AIR]: 'air', [STATE.FALLEN]: 'ko', [STATE.GETUP]: 'up' }[player.state];
  hud.innerHTML = `
    <div class="row"><b>État</b> <span class="st ${stCls}">${player.state}</span>${player.sprintK > 0.3 ? ' <span class="st air">sprint</span>' : ''}${opts.slowmo ? ' <span class="st air">ralenti</span>' : ''}</div>
    <div class="row"><b>Énergie</b> <span class="bar"><i style="width:${(e * 100).toFixed(0)}%;background:${e * CFG.energyMax >= CFG.jumpCost ? '#55dd77' : '#dd7755'}"></i></span></div>
    <div class="row"><b>Vie</b>&nbsp;&nbsp; <span class="bar"><i style="width:${Math.max(0, player.hp / CFG.hpMax * 100).toFixed(0)}%;background:#e04040"></i></span> ${Math.max(0, player.hp).toFixed(0)}${player.ko ? ' <span class="st ko">K.O.</span>' : ''}</div>
    <div class="row"><b>Muscles</b> <span class="bar"><i style="width:${((player.muscle ?? 1) * 100).toFixed(0)}%;background:${(player.muscle ?? 1) > 0.6 ? '#66aaff' : (player.muscle ?? 1) > 0.35 ? '#ddaa44' : '#dd4444'}"></i></span> ${((player.muscle ?? 1) * 100).toFixed(0)}% <span class="small">(énergie + ivresse)</span></div>
    ${contextHint()}
    ${player.arms.map((a) => `<div class="row"><b>Poing ${a.side === 'L' ? 'G' : 'D'}</b> <span class="bar"><i style="width:${(a.phase === 'charge' ? a.c * 100 : 0).toFixed(0)}%;background:${a.c > 0.6 ? '#ff4040' : '#ffb030'}"></i></span> ${a.phase === 'charge' ? (a.c * 100).toFixed(0) + '%' : a.phase === 'strike' ? 'paf !' : ''}</div>`).join('')}
    <div class="row small">poing prêt : <b>${player.punchArm ? (player.punchArm.side === 'L' ? 'gauche' : 'droit') + ' (armé ' + Math.round(player.punchArm.c * 100) + '%)' : (player.fistPreview() === 'L' ? 'gauche' : 'droit')}</b>${player.lastChain ? ` · dernier coup : appuis ${Math.round(player.lastChain.ground * 100)}% · bassin ${player.lastChain.hip.toFixed(1)} · buste ${player.lastChain.chest.toFixed(1)} rad/s · main ${player.lastChain.hand.toFixed(1)} m/s → synchro ${Math.round(player.lastChain.sync * 100)}%` : ''}</div>
    <div class="row small">ivresse ${(player.dk() * 100).toFixed(0)}% · verres bus ${player.drinks || 0}${player.arms.some((a) => a.hold) ? ' · tient : ' + player.arms.filter((a) => a.hold).map((a) => a.hold.obj.kind + (a.hold.obj.full ? ' (plein)' : '')).join(', ') : ''}${player.carry ? ' · porte à deux mains : ' + player.carry.obj.kind + (player.carry.phase === 'charge' ? ' — charge ' + Math.round(player.carry.c * 100) + '% (geste de souris = direction)' : '') : ''}${player.shove ? ' · <span class="st air">poussée ' + Math.round(player.shove.c * 100) + '%</span>' : ''}${player.arms.some((a) => a.phase === 'drink') ? ' · <span class="st air">boit…</span>' : ''}</div>
    ${lastHit ? `<div class="row small">dernier coup : ${lastHit.from === humans.indexOf(player) ? 'donnée' : lastHit.to === humans.indexOf(player) ? 'reçue' : 'entre bots'} · puissance ${(lastHit.power * 100).toFixed(0)}% · -${lastHit.dmg} PV${lastHit.head ? ' (visage)' : ''}</div>` : ''}
    <div class="row"><b>Appui</b> G <span class="bar ld"><i style="width:${Math.min(100, ldL * 100).toFixed(0)}%"></i></span> ${(ldL * 100).toFixed(0).padStart(3)}%</div>
    <div class="row"><b>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</b> D <span class="bar ld"><i style="width:${Math.min(100, ldR * 100).toFixed(0)}%"></i></span> ${(ldR * 100).toFixed(0).padStart(3)}%</div>
    <div class="row small">jambes : G ${(player.legs[0].strength * 100).toFixed(0)}% · D ${(player.legs[1].strength * 100).toFixed(0)}% de force${player.legs.some((l) => l.buckle > 0) ? ' · <span class="st ko">genou qui lâche</span>' : ''}</div>
    <div class="row small">inclinaison ${(d.tilt ?? 0).toFixed(0)}° · CdM ${(d.h ?? 0).toFixed(2)} m · vitesse ${(d.speed ?? 0).toFixed(2)} m/s · chutes ${player.falls}</div>
    <div class="row small">${fps.toFixed(0)} FPS · physique ${physMs.toFixed(1)} ms</div>`;
}

// ---------- Boucle ----------
const TICK = 1 / 60;
let acc = 0, last = performance.now(), physMs = 0, frameN = 0;
const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), camTarget = new THREE.Vector3(0, 1, 0);
const camRay = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }); let camDistS = 3.4, camShake = 0, dilCamExtra = 0;
// ---------- Train fou : du repère du train (simulation) à la voie du désert (affichage) ----------
// Juste avant de dessiner : chaque corps est posé sur la voie (wagon sur sa corde, personnage d'après le wagon où il se trouve),
// les effets suivent le wagon du joueur, la caméra est replacée de même ; tout est remis en place après l'image
// (le reste du code ne voit que le repère du train).
const _tq = new THREE.Quaternion(), _tp = {}, _tl = {}, _camP = new THREE.Vector3(), _camQ = new THREE.Quaternion();
function trainS(alpha) { const tr = round.train; if (net.active) return tr.S + TRAIN.v * Math.min(1, ((performance.now() - (tr.Srecv || performance.now())) / 1000)); return TRAIN.sFront0 + TRAIN.v * (sim.time - tr.t0 - TICK + alpha * TICK); }
function trainMapView(alpha) {
  const tr = round?.train; if (!tr || !envKind.startsWith('train')) { if (fxRoot.position.lengthSq() || fxRoot.quaternion.w !== 1) { fxRoot.position.set(0, 0, 0); fxRoot.quaternion.identity(); } return null; }
  const S = trainS(alpha), refZ = new Map();
  for (const v of bodyViews) { const p = v.mesh.position; let z = p.z;
    if (v.human) { z = refZ.get(v.human); if (z === undefined) { z = v.human.parts.trunk.rb.translation().z; refZ.set(v.human, z); } }
    const F = trainFrame(tr, S, z); mapPoint(F, p, p); const q = frameQuat(F); _tq.set(q.x, q.y, q.z, q.w); v.mesh.quaternion.premultiply(_tq); }
  // effets : repère du wagon du joueur (ou de ce que regarde la caméra)
  { const F = trainFrame(tr, S, camTarget.z), o = mapPoint(F, { x: 0, y: 0, z: 0 }, {}), q = frameQuat(F); fxRoot.quaternion.set(q.x, q.y, q.z, q.w); fxRoot.position.set(o.x, o.y, o.z); }
  // caméra : position et point visé posés chacun sur la voie
  _camP.copy(camera.position); _camQ.copy(camera.quaternion);
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), L = { x: camera.position.x + f.x * 4, y: camera.position.y + f.y * 4, z: camera.position.z + f.z * 4 };
  mapPoint(trainFrame(tr, S, camera.position.z), camera.position, _tp); mapPoint(trainFrame(tr, S, L.z), L, _tl);
  camera.position.set(_tp.x, _tp.y, _tp.z); camera.lookAt(_tl.x, _tl.y, _tl.z);
  { const ct = mapPoint(trainFrame(tr, S, camTarget.z), camTarget, {}); followSun(ct); }
  return () => { camera.position.copy(_camP); camera.quaternion.copy(_camQ); };
}
let wasBotDuel = false;
function botDuel() { return !net.active && round?.mode === 'joute' && G?.state === 'play' && !!round.duel?.length && round.duel.every((r) => r.h !== player); }
const VISUALS = [updatePuddles, updateTrajectory, updateRopes, function dust() { updateDust(performance.now() / 1000); }];
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.1, (now - last) / 1000); last = now;
  // (G.ff : manche jouée en accéléré en arrière-plan, quand le joueur éliminé passe aux résultats)
  // (joute : un duel entre deux IA défile en accéléré — retour du 9 déc. : « pas intéressant de voir la suite contre des bots »)
  const bd = botDuel(); if (bd && !wasBotDuel) G?.toast?.('Duel entre IA : en accéléré…'); wasBotDuel = bd;
  const ff = (G?.ff || bd) && !net.active ? (bd && !G?.ff ? 8 : 10) : 1;
  acc += realDt * (opts.slowmo ? 0.25 : killcam && !net.active ? killcam.slow : ff);
  // repli sans capture : la caméra continue de tourner quand le curseur est au bord de l'écran
  if (!locked() && (lockFailed || !opts.mouseCapture) && mouseIn.inside && !mouseBtn.l) {
    const m = 0.07, ex = mouseIn.x < m ? -(1 - mouseIn.x / m) : mouseIn.x > 1 - m ? (mouseIn.x - (1 - m)) / m : 0;
    const ey = mouseIn.y < m ? -(1 - mouseIn.y / m) : mouseIn.y > 1 - m ? (mouseIn.y - (1 - m)) / m : 0;
    camYaw -= ex * opts.edgeTurn * realDt; camPitch = Math.min(pitchHi(), Math.max(pitchLo(), camPitch + ey * opts.edgeTurn * 0.5 * realDt));
  }
  // (au doigt : un peu plus de portée pour saisir, et on se relève plus vite tout seul ; la physique ne change pas)
  for (const h of humans) { h.manualGetup = h === player; h.aimAssist = h === player && !isTouch ? false : undefined; if (h === player && isTouch) { h.reachK = 1.25; h.getupAuto = 0.7; } }   // le joueur se relève quand il le décide ; il lance là où il vise
  // tireur (Tir au pigeon) et pioche visée (lasso), vue subjective : le joystick vise dans les deux sens (gauche/droite et haut/bas)
  const fpAim = isTouch && fpvOn && (round?.mode === 'pigeon' || round?.mode === 'lasso') && G?.allowInput();
  if (fpAim && !touch.looking && touch.mag > 0.12) { camYaw -= touch.mx * 1.4 * realDt; camPitch = Math.min(pitchHi(), Math.max(pitchLo(), camPitch - touch.mz * 0.9 * realDt)); }
  else if (isTouch && !touch.looking && touch.mag > 0.2 && touch.mz > -0.3 && G?.allowInput() && !(fpvOn && round?.mode === 'quilles') && !(round?.mode === 'pigeon' && round.shooters && !round.shooters.has(round.players.find((r) => r.h === player)?.i))) camYaw -= touch.mx * 1.4 * realDt;   // (pigeon cible : caméra bloquée sur le balcon ; tireur : le joystick vise, comme avant)
  readInput(realDt);
  const t0 = performance.now(); let steps = 0;
  if (!net.active) sim.musicT = snd.musicTime() ?? sim.time;
  if (net.active) { acc = 0; netSendInput(realDt); }
  if (G?.paused) acc = 0;
  const skipping = G?.state === 'skip', maxSteps = skipping ? 400 : ff > 1 ? 60 : 5, budget = skipping ? 110 : 40;   // (passé aux résultats : la manche des IA tourne en tâche de fond, on dessine peu)
  while (!net.active && !G?.paused && acc >= TICK && steps < maxSteps) { if (ff > 1 && round) thinkBots(TICK); sim.tick(TICK); if (round) tickRound(round, sim, TICK); syncProps(); for (const v of bodyViews) snapshot(v); acc -= TICK; steps++; if (ff > 1 && performance.now() - t0 > budget) break; }
  if (steps >= maxSteps || (ff > 1 && acc > TICK * 4)) acc = 0;
  if (steps) physMs = (performance.now() - t0) / steps;
  const alpha = net.active ? Math.min(1, (performance.now() - net.lastSnap) / (1000 / SNAP_RATE)) : acc / TICK;
  for (const v of bodyViews) { v.mesh.position.lerpVectors(v.prevP, v.curP, alpha); v.mesh.quaternion.slerpQuaternions(v.prevQ, v.curQ, alpha); }
  if (cartViews.length) updateCartViews();

  // Caméra qui suit le joueur (au Parcours : celui qui court, vu de trois quarts arrière, un peu en avance sur lui)
  const pkH = round?.mode === 'parkour' ? round.pk?.A?.rec.h || null : null;
  let pt = (pkH || player).parts.trunk.rb.translation();
  // (le coureur reste au centre : on ne regarde qu'un peu en avant, et en douceur)
  if (pkH) { const v = pkH.parts.trunk.rb.linvel(), look = MM.clamp(0.5 + v.x * 0.18, 0.2, 1.4); pkLook += (look - pkLook) * Math.min(1, realDt * 1.2); pt = { x: pt.x + pkLook, y: pt.y + 0.35, z: pt.z * 0.5 };
    if (performance.now() - (lastLookT || 0) > 1200) { let d = (-Math.PI / 2 + 0.42) - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, realDt * 1.6); camPitch += (0.42 - camPitch) * Math.min(1, realDt * 2); } }
  // Train de la mine : caméra de poursuite derrière son wagonnet (elle se recale derrière quand on ne la tourne pas)
  const myRec = round?.mode === 'mine' || round?.mode === 'joute' || round?.mode === 'lasso' || round?.mode === 'diligence' ? round.players.find((r) => r.h === player) : null; let myCart = myRec ? (myRec.cart?.o || (myRec.h.seat || round.mode === 'joute' ? myRec.horse?.body : null)) : null;
  if (round?.mode === 'diligence' && myRec) myCart = player.seat && !myRec.out ? (myRec.team === 'cocher' ? myRec.cart.o : myRec.horse?.body) : null;
  if (myCart && G?.state === 'play') { const cp = myCart.rb.translation(), q = myCart.rb.rotation(), f = MM.qrot(q, { x: 0, y: 0, z: 1 });
    pt = player.seat ? { x: cp.x, y: cp.y + 0.6, z: cp.z } : pt;
    if (performance.now() - (lastLookT || 0) > 900) { let d = Math.atan2(-f.x, -f.z) - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, realDt * 3.2); camPitch += (0.3 - camPitch) * Math.min(1, realDt * 2); } }
  // Diligence : le conducteur a une caméra haute et reculée (on voit l'attelage, les cavaliers sur les flancs, la piste devant) ;
  // un cavalier éliminé suit la diligence en spectateur
  const dilRec = round?.mode === 'diligence' && G?.state === 'play' && !killcam ? myRec : null;
  const dilDrive = !!dilRec && dilRec.team === 'cocher' && player.seat, dilSpect = !!dilRec && (dilRec.out || (dilRec.team === 'cocher' && !player.seat && round.dil?.driver?.out));
  if (dilDrive) { const sp = Math.hypot(myCart.rb.linvel().x, myCart.rb.linvel().z); pt = { x: pt.x, y: pt.y + 0.9, z: pt.z }; dilCamExtra += (Math.min(2.5, sp * 0.18) - dilCamExtra) * Math.min(1, realDt * 1.5); }
  // Joute en tournoi : ceux qui attendent leur tour regardent le duel en cours (caméra au-dessus de la lice)
  const jSpect = round?.mode === 'joute' && G?.state === 'play' && !killcam && myRec?.spectator && round.duel?.length === 2;
  if (jSpect) { const a = round.duel[0].h.parts.chest.rb.translation(), b = round.duel[1].h.parts.chest.rb.translation(); pt = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 0.6, z: (a.z + b.z) / 2 };
    if (performance.now() - (lastLookT || 0) > 900) { let d = Math.PI / 2 + 0.35 - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, realDt * 1.2); camPitch += (0.32 - camPitch) * Math.min(1, realDt * 1.5); } }
  if (dilSpect && round.dil) { const cp = round.dil.W.chassis.rb.translation(); pt = { x: cp.x, y: cp.y + 1.2, z: cp.z };
    if (performance.now() - (lastLookT || 0) > 900) { const f = MM.qrot(round.dil.W.chassis.rb.rotation(), { x: 0, y: 0, z: 1 }); let d = Math.atan2(-f.x, -f.z) + 0.5 - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, realDt * 1.2); camPitch += (0.35 - camPitch) * Math.min(1, realDt * 1.5); } }
  // Lasso, à pied : caméra plus haute et plus à plat qu'à cheval, pour voir loin (les cavaliers qui chargent, l'enclos)
  const footLasso = round?.mode === 'lasso' && myRec?.team === 'pied' && !myRec.caught && G?.state === 'play';
  // Quilles, coureur : caméra haute et à plat (la piste monte devant lui), recentrée vers le haut de la piste : on voit arriver les tonneaux
  const qRun = round?.mode === 'quilles' && round.thrower !== undefined && round.players.find((r) => r.h === player)?.i !== round.thrower && !fpvOn && G?.state === 'play' && !killcam;
  if (qRun) { pt = { x: pt.x, y: pt.y + 0.7, z: pt.z };
    if (performance.now() - (lastLookT || 0) > 900) { let d = Math.PI - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, realDt * 1.5); camPitch += (-0.06 - camPitch) * Math.min(1, realDt * 1.8); } }
  if (footLasso) { pt = { x: pt.x, y: pt.y + 0.55, z: pt.z }; if (performance.now() - (lastLookT || 0) > 900) camPitch += (0.1 - camPitch) * Math.min(1, realDt * 1.5); }
  // Tir au pigeon, côté cible : caméra bloquée face au balcon (les tireurs), un peu basse et tournée vers le haut : on voit partir les meubles
  const pgRec = round?.mode === 'pigeon' && round.shooters && G?.state === 'play' && !killcam && !fpvOn ? round.players.find((r) => r.h === player) : null;
  const pigeonCam = !!pgRec && !round.shooters.has(pgRec.i) && player.state !== 'au sol';
  if (pigeonCam) { const sh = round.players.filter((r) => round.shooters.has(r.i) && !r.h.ko).map((r) => r.h.parts.chest.rb.translation()), tp = player.parts.trunk.rb.translation();
    const bx = sh.length ? sh.reduce((a, q) => a + q.x, 0) / sh.length : 0, bz = sh.length ? sh.reduce((a, q) => a + q.z, 0) / sh.length : PIGEON_Z;
    let want = Math.atan2(tp.x - bx, tp.z - bz), d = want - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, realDt * 8);
    camPitch += (-0.1 - camPitch) * Math.min(1, realDt * 8); pt = { x: pt.x, y: pt.y + 0.8, z: pt.z }; }
  // Train fou : éliminé, on suit le premier encore à bord ; à bord, caméra un peu plus haute (on voit les toits)
  const trRec = round?.train && G?.state === 'play' && !killcam ? round.players.find((r) => r.h === player) : null;
  if (trRec) { if (trRec.out) { const lead = round.players.filter((r) => !r.out).sort((a, b) => b.h.parts.trunk.rb.translation().z - a.h.parts.trunk.rb.translation().z)[0];
      if (lead) { pt = lead.h.parts.trunk.rb.translation(); if (performance.now() - (lastLookT || 0) > 900) { let d = Math.PI + 0.35 - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * Math.min(1, realDt * 1.2); camPitch += (0.32 - camPitch) * Math.min(1, realDt * 1.5); } } }
    else pt = { x: pt.x, y: pt.y + 0.35, z: pt.z }; }
  followSun(pt);
  // caméra par-dessus l'épaule droite
  const sx = Math.cos(camYaw) * opts.shoulder, sz = -Math.sin(camYaw) * opts.shoulder;
  camTarget.lerp(tmpP.set(pt.x + (myCart ? 0 : sx), round?.mode === 'diligence' ? pt.y + 0.45 : Math.max(0.8, pt.y + 0.45), pt.z + (myCart ? 0 : sz)), 1 - Math.exp(-realDt * (myCart ? 20 : 12)));
  // la caméra ne traverse pas le plancher du balcon, l'escalier ni les murs : elle se rapproche
  const cdir = { x: Math.sin(camYaw) * Math.cos(camPitch), y: Math.sin(camPitch), z: Math.cos(camYaw) * Math.cos(camPitch) };
  camRay.origin = { x: camTarget.x, y: camTarget.y, z: camTarget.z }; camRay.dir = cdir;
  const camD = trRec ? (trRec.out ? Math.max(camDist, 7) : Math.max(camDist, 4.2)) : jSpect ? Math.max(camDist, 10 + Math.min(8, Math.hypot(round.duel[0].h.parts.chest.rb.translation().x - round.duel[1].h.parts.chest.rb.translation().x) * 0.25)) : dilDrive ? Math.max(camDist, 7.6) + dilCamExtra : dilSpect ? Math.max(camDist, 9) : pkH ? Math.max(camDist, 5.8) : myCart ? Math.max(camDist, 6.2) : footLasso ? Math.max(camDist, 4.4) : qRun ? Math.max(camDist, 4.2) : camDist;
  const ch = sim.world.castRay(camRay, camD + 0.2, true, undefined, groups(GROUP.STATIC, GROUP.STATIC), undefined, undefined, (c) => { const b = c.parent(); return !!b && (b.isFixed() || !!sim.camBlock?.has(b.handle)) && !sim.railBodies?.has(b.handle); });
  const dEff = ch ? Math.max(0.4, ch.timeOfImpact - 0.2) : camD;
  camDistS += (dEff - camDistS) * Math.min(1, realDt * (dEff < camDistS ? 25 : 4));
  camera.position.set(camTarget.x + cdir.x * camDistS, camTarget.y + cdir.y * camDistS, camTarget.z + cdir.z * camDistS);
  camera.lookAt(camTarget);
  // Tir au pigeon, tireur : caméra à la place des yeux (la tête du perso est masquée, le meuble tenu devient transparent)
  { const rec = (round?.mode === 'pigeon' || round?.mode === 'quilles' || round?.mode === 'lasso') && G?.state === 'play' && opts.fpPigeon !== false ? round.players.find((r) => r.h === player) : null;
    // (lasso, piéton : vue à la première personne tant qu'on maintient « Lancer » la pioche, comme le tireur du Tir au pigeon)
    const on = !!(rec && (round.mode === 'quilles' ? rec.i === round.thrower : round.mode === 'lasso' ? false : round.shooters?.has(rec.i)) && !player.ko);
    if (on !== fpvOn) { fpvOn = on; if (on) { camYaw = round.mode === 'lasso' ? camYaw : Math.atan2(-Math.sin(player.heading), -Math.cos(player.heading)); camPitch = round.mode === 'quilles' ? 0.45 : round.mode === 'lasso' ? -0.05 : 0.38; const hp0 = player.parts.head.rb.translation(); fpEye.set(hp0.x, hp0.y + 0.1, hp0.z); } if (player.view?.headNode) player.view.headNode.visible = !on; }
    if (on) { const hp = player.parts.head.rb.translation(), f = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) };
      fpEye.lerp(tmpP.set(hp.x + f.x * 0.12, hp.y + 0.1, hp.z + f.z * 0.12), 1 - Math.exp(-realDt * 22));
      camera.position.copy(fpEye); camera.lookAt(fpEye.x - cdir.x, fpEye.y - cdir.y, fpEye.z - cdir.z); }
    const held = on ? player.carry?.obj : null;
    for (const o of ghosted) if (o !== held) { setGhost(o, false); ghosted.delete(o); }
    if (held && !ghosted.has(held)) { setGhost(held, true); ghosted.add(held); } }
  if (fpvOn && player.view?.headNode) player.view.headNode.visible = !!killcam;
  if (!FX_ON) camShake = 0;
  if (camShake > 0.002) { camera.position.x += (Math.random() - 0.5) * camShake; camera.position.y += (Math.random() - 0.5) * camShake; camShake *= Math.exp(-realDt * 9); }
  // killcam d'objet lancé : on anticipe l'impact (trajectoire prolongée de 0,4 s) ; on suit l'objet au ralenti, puis la victime
  if (!killcam) throwKillcam();
  if (killcam?.obj && killcam.phase === 'vol') { const K = killcam, o = K.obj, v = K.victim; K.t += realDt;
    const op = o.removed ? null : o.rb.translation(), vc = v.parts.chest.rb.translation();
    if (!op || K.t > 1.4 || Math.hypot(op.x - vc.x, op.y - vc.y, op.z - vc.z) < 0.45 || !(G?.allowInput() ?? true)) { K.phase = 'impact'; K.t = 0; K.dur = 3.4; K.pos = camera.position.clone(); K.look = new THREE.Vector3(vc.x, vc.y, vc.z); }
    else { const lv = o.rb.linvel(), sp = Math.hypot(lv.x, lv.y, lv.z) || 1, dx = lv.x / sp, dz = lv.z / sp, side = K.side;
      const want = new THREE.Vector3(op.x - dx * 1.7 - dz * 0.9 * side, op.y + 0.55, op.z - dz * 1.7 + dx * 0.9 * side), look = new THREE.Vector3(op.x + (vc.x - op.x) * 0.35, op.y + (vc.y - op.y) * 0.35, op.z + (vc.z - op.z) * 0.35);
      K.pos ||= camera.position.clone(); K.look ||= look.clone();
      K.pos.lerp(want, 1 - Math.exp(-realDt * 9)); K.look.lerp(look, 1 - Math.exp(-realDt * 14));
      camera.position.copy(K.pos); camera.lookAt(K.look); } }
  if (killcam && !(killcam.obj && killcam.phase === 'vol')) { const K = killcam; K.t += realDt; const v = K.victim;
    if (K.t > K.dur || !killcamsOn() || !v?.parts || !humans.includes(v) || !(G?.allowInput() ?? true) || (K.joute && round?.joute?.phase === 'prep')) { killOut = { pos: camera.position.clone(), q: camera.quaternion.clone(), t: 0 }; killcam = null; killcamLast = performance.now() / 1000; }
    else { const hb = K.horse?.body.rb, rider = v.parts.chest.rb, onHorse = !!v.seat || (K.crash && hb && M3d(rider.translation(), hb.translation()) < 7), tp = K.focusHorse && hb && onHorse ? hb.translation() : K.horse && hb && onHorse ? { x: (rider.translation().x + hb.translation().x) / 2, y: (rider.translation().y + hb.translation().y) / 2 + 0.2, z: (rider.translation().z + hb.translation().z) / 2 } : rider.translation(), ease = Math.min(1, K.t / 0.25), a = K.a0 + K.t * 0.9;
      if (K.joute && !K.ending && K.t > K.minDur) { const lv = rider.linvel(), hv = hb?.linvel() || { x: 0, y: 0, z: 0 }, still = Math.hypot(lv.x, lv.y, lv.z) < 1.4 && (!K.horse?.fallen || Math.hypot(hv.x, hv.y, hv.z) < 1.4); if (still || !onHorse && Math.hypot(lv.x, lv.z) < 2 && v.state === 'au sol' && v.stateTime > 1.2) { K.ending = true; K.dur = K.t + 1.2; } }
      const r = (K.crash ? 4.6 : K.joute ? 3.2 : 2.1) + 0.4 * Math.sin(K.t * 1.5) + Math.min(1.4, K.t * 0.35), want = new THREE.Vector3(tp.x + Math.sin(a) * r, Math.max(round?.mode === 'diligence' ? tp.y + 0.3 : 0.6, tp.y + 0.55 + Math.min(0.8, K.t * 0.2)), tp.z + Math.cos(a) * r);
      K.pos ||= camera.position.clone(); K.look ||= new THREE.Vector3(tp.x, tp.y, tp.z);
      K.pos.lerp(want, 1 - Math.exp(-realDt * 7)); K.look.lerp(new THREE.Vector3(tp.x, tp.y + 0.1, tp.z), 1 - Math.exp(-realDt * 10));
      camera.position.lerpVectors(camera.position, K.pos, ease); camera.lookAt(K.look);
      // retour du ralenti en douceur sur la fin
      // long ralenti (on voit l'impact, la réaction du corps, la chute), puis retour progressif à la vitesse normale
      const back = 1.3; K.slow = K.t > K.dur - back ? 0.22 + 0.78 * Math.pow((K.t - (K.dur - back)) / back, 1.6) : 0.22; } }
  // sortie de killcam : la caméra rejoint le jeu en douceur (pas de coupure)
  if (killOut && !killcam) { killOut.t += realDt; const e = Math.min(1, killOut.t / 0.7), k = e * e * (3 - 2 * e);
    camera.position.lerpVectors(killOut.pos, camera.position, k); camera.quaternion.slerpQuaternions(killOut.q, camera.quaternion, k); if (e >= 1) killOut = null; }
  // menus (accueil, personnalisation, scores…) : caméra de réalisateur qui tourne dans le saloon et suit l'action
  if (G && !G.allowInput() && G.state !== 'pause' && !camOverride && !(pkH && G.state === 'play')) { const o = directorCam(realDt); camera.position.copy(o.pos); camera.lookAt(o.look); }
  if (camOverride) { const o = typeof camOverride === 'function' ? camOverride() : camOverride; camera.position.set(o.pos.x, o.pos.y, o.pos.z); camera.lookAt(o.look.x, o.look.y, o.look.z); }
  for (const { r, l } of ropeLines) { if (r.cut) { if (l.visible) l.visible = false; continue; } const t = r.obj.rb.translation(); const a = l.geometry.attributes.position; a.setXYZ(0, r.top.x, r.top.y, r.top.z); a.setXYZ(1, t.x, t.y + 0.05, t.z); a.needsUpdate = true; }
  // Barres d'énergie
  for (const h of humans) {
    const head = h.parts.head.rb.translation();
    h.view.bar.position.set(head.x, head.y + 0.28, head.z); h.view.bar.quaternion.copy(camera.quaternion);
    const e = h.energy / CFG.energyMax; h.view.fill.scale.x = Math.max(0.001, e); h.view.fill.position.x = -0.25 * (1 - e);
    h.view.fill.material.color.set(h.energy >= CFG.jumpCost ? 0x55dd77 : 0xdd7755);
    const hp = Math.max(0, h.hp / CFG.hpMax); h.view.hp.scale.x = Math.max(0.001, hp); h.view.hp.position.x = -0.25 * (1 - hp);
    h.view.hp.material.color.set(h.ko ? 0x666666 : 0xe04040);
    // main qui rougit pendant la charge
    for (const arm of h.arms) { const ms = h.view.hands[arm.side]; const c = arm.phase === 'charge' ? arm.c : 0; if (ms) for (const m of ms) m.color.setRGB(1, 1 - 0.55 * c, 1 - 0.6 * c); }
    h.view.bar.visible = false;   // (pas de jauges au-dessus des autres : seul notre propre état compte)
    // tête cartoon (ressort) + visage marqué (sang, œil au beurre noir, yeux en croix au K.O., ivresse)
    if (FX_ON) headUpdate(h.view.headFx, realDt, h.view.headNode);
    // blessé : le sang goutte du visage (traînées au sol)
    if (FX_ON && h.view.bruise > 0.3) { h.view.dripT -= realDt; if (h.view.dripT <= 0) { h.view.dripT = 0.12 + Math.random() * (0.9 - 0.7 * h.view.bruise); const t = h.parts.head.rb.translation(), q = h.parts.head.rb.rotation(); const f = new THREE.Vector3(0, -0.05, 0.11).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)); const v = h.parts.head.rb.linvel(); fx.drop(new THREE.Vector3(t.x + f.x, t.y + f.y, t.z + f.z), new THREE.Vector3(v.x * 0.8 + (Math.random() - 0.5) * 0.3, v.y * 0.5, v.z * 0.8 + (Math.random() - 0.5) * 0.3), 0.009 + Math.random() * 0.01); } }
    const v = h.view; v.bruise = Math.max(0, v.bruise - realDt * 0.004);
    const st = { blood: FX_ON ? v.bruise : 0, ko: h.ko || (h.state === 'au sol' && h.stateTime < 1.2 && h.fallCause === 'impact'), drunk: Math.min(1, h.dk() / 1.2), blackEye: FX_ON ? v.blackEye : 0, ouch: FX_ON && performance.now() - v.hurtT < 450 ? 1 : 0, look: 0 };
    const key = `${Math.round(st.blood * 8)}|${st.ko}|${Math.round(st.drunk * 4)}|${st.blackEye}|${st.ouch}`;
    if (key !== v.faceKey) { v.faceKey = key; const g = v.faceTex.userData.g; drawFace(g, g.canvas.width, g.canvas.height, v.look, st); v.faceTex.needsUpdate = true; }
    if (h.ko && !v.koShown) { v.koShown = true; fx.bubble('Areuh !', headPos(h), { kind: 'react', follow: () => headPos(h) }); } else if (!h.ko) v.koShown = false;
    // réception d'une chute (balcon) : gros BOUM
    if (h.landed && h.landed.t !== v.landT) { v.landT = h.landed.t; if (h.landed.v > CFG.hardLand) { const f = h.parts.trunk.rb.translation(); fx.bubble(h.landed.v > CFG.crashLand ? 'Boum !' : 'Bam !', new THREE.Vector3(f.x, f.y, f.z), { kind: 'impact', power: Math.min(1, h.landed.v / 8) }); } }
  }
  // Pieds colorés selon la charge qu'ils portent (gris = rien, orange = tout le poids)

  // Debug : projection du CdM (blanc), point de capture (cyan), cible du pas (vert)
  if (opts.debug) {
    const c = player.com().p; comDot.position.set(c.x, 0.012, c.z); comDot.visible = true;
    const cp = player.debug.cp; if (cp) { cpDot.position.set(cp.x, 0.013, cp.z); cpDot.visible = true; }
    const sw = player.legs.find((l) => l.swing); stepDot.visible = !!sw?.swing.target; if (sw?.swing.target) stepDot.position.set(sw.swing.target.x, 0.014, sw.swing.target.z);
  } else comDot.visible = cpDot.visible = stepDot.visible = false;
  // Marqueur du joueur
  marker.position.set(pt.x, 0.01, pt.z); marker.visible = !round?.train;
  for (let i = pushFx.length - 1; i >= 0; i--) { pushFx[i].t -= realDt; if (pushFx[i].t <= 0) { scene.remove(pushFx[i].obj); pushFx.splice(i, 1); } }
  if (opts.debug) { const b = sim.world.debugRender(); dbgGeom.setAttribute('position', new THREE.BufferAttribute(b.vertices, 3)); dbgGeom.setAttribute('color', new THREE.BufferAttribute(b.colors, 4)); }
  // Impacts de baffes : texte flottant + flash
  for (const ev of sim.events.splice(0)) {
    soundEvent(ev);
    if (ev.type === 'shout') { const hh = sim.humans[ev.who]; if (hh && !uiHidden && camNear(headPos(hh), 14)) fx.bubble(ev.text, headPos(hh), { kind: 'shout', color: ev.kind === 'cheer' ? '#fff4c8' : ev.kind === 'fear' ? '#dff2ff' : ev.kind === 'angry' ? '#ffd8cc' : '#ffffff', follow: () => headPos(hh) }); continue; }
    if (opts.hitDiag && (ev.type === 'slap' || ev.type === 'push') && ev.diag && ev.J > 60) pushDiag(ev);
    if (ev.type === 'slap') { spawnHitFx(ev); maybeKillcam(ev); }
    else if (ev.type === 'break') spawnShards(ev);
    else if (ev.type === 'drink') { const hh = sim.humans[ev.who]; if (hh && camNear(headPos(hh))) fx.bubble(Math.random() < 0.35 ? 'Gloups !' : 'Glou glou…', headPos(hh), { kind: 'react', color: '#e0f4ff', follow: () => headPos(hh) }); }
    else if (ev.type === 'shoveObj') { const P = new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z); fx.bubble(ev.J > 150 ? pickWord(['Vlan !', 'Boum !']) : 'Han !', P, { kind: 'impact', power: Math.min(1, ev.J / 300) }); }
    else if (ev.type === 'push' && ev.J && (sim.humans[ev.to] === player || sim.humans[ev.from] === player || camNear(new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z), 15))) { const v = sim.humans[ev.to]; const tier = ev.J < 120 ? 0 : ev.J < 300 ? 1 : 2; /* (une poussée ne retire pas de points de vie : pas de score affiché, seulement la secousse) */ if ((v === player || sim.humans[ev.from] === player) && tier >= 1) camShake = Math.max(camShake, tier === 2 ? 0.16 : 0.06); }
    if (ev.type === 'push') { const P = new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z); fx.bubble(ev.power > 0.6 ? pickWord(['Vlan !', 'Boum !']) : pickWord(['Paf !', 'Pif !']), P, { kind: 'impact', power: ev.power });
      const victim = sim.humans[ev.to]; if (victim && Math.random() < 0.6) fx.bubble(pickWord(['Ouf !', 'Dah !', 'Gloups !']), headPos(victim), { kind: 'react', delay: 0.2, follow: () => headPos(victim) }); }
    else if (ev.type === 'vomit') { const hh = sim.humans[ev.who]; if (hh) { const hd = hh.parts.head.rb; fx.stream(() => { const t = hd.translation(), q = hd.rotation(); const f = new THREE.Vector3(0, -0.06, 0.12).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)); return new THREE.Vector3(t.x + f.x, t.y + f.y, t.z + f.z); }, () => { const q = hd.rotation(); return new THREE.Vector3(0, -0.5, 1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)); }, CFG.vomitTime * 0.75, 45, 1.0, 'vomit'); } }
    else if (ev.type === 'furnBreak') { const P = new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z); const col = { comptoir: 0x3e2614, 'étagère': 0x6b4226, tabouret: 0x8a2020, tonneau: 0x6b4226 }[ev.kind] ?? 0x7a5030; fx.splinters(P, col, 10 + Math.min(20, Math.round(ev.J / 15))); fx.splinters(P, 0x5a3418, 6); if (camNear(P, 10) && ev.J > 150) camShake = Math.max(camShake, 0.05); }
    else if (ev.type === 'trainCut' && round?.train) { G.toast?.(`Le ${ev.name} se détache !`); camShake = Math.max(camShake, 0.08); }
    else if (ev.type === 'trainWarn' && round?.train) { const me = round.players.find((r) => r.h === player); if (me && !me.out && me.wagon === ev.k) { G.toast?.('Ça grince sous tes pieds : ce wagon va lâcher, avance !'); camShake = Math.max(camShake, 0.04); } }
    else if (ev.type === 'trainOut' && sim.humans[ev.who] === player) G.toast?.(`Éliminé : ${ev.why}. Tu suis la course.`);
    else if (ev.type === 'tunnelHit' && sim.humans[ev.who] === player) { camShake = Math.max(camShake, 0.25); G.toast?.('Le tunnel t’a balayé du toit !'); }
    else if (ev.type === 'railBreak') { const P = new THREE.Vector3(ev.pos.x, ev.pos.y, ev.pos.z); fx.splinters(P, 0x7a5030, 18); fx.splinters(P, 0xe8dcc4, 8); fx.bubble('Crac !', P, { kind: 'impact', power: 0.9, color: '#ffcf5a' }); }
  }
  if (snd.ready) { snd.pauseMusic?.(!!sim.musicPaused && !!round);
  }
  updateCompass();
  fx.update(realDt); updateBarman(); updateBanjos(); updateSound(realDt); G.update(realDt);
  // (décor animé purement visuel : une erreur ici ne doit jamais empêcher l'image d'être dessinée — 9 déc. : une erreur dans les cordes du lasso figeait l'écran)
  for (const fn of VISUALS) try { fn(); } catch (e) { if (!fn._warned) { fn._warned = true; console.error('affichage', fn.name, e); } }
  updateDustPuffs(realDt);
  for (let i = shards.length - 1; i >= 0; i--) { const sh = shards[i]; sh.t -= realDt; sh.v.y -= 9.8 * realDt; sh.m.position.addScaledVector(sh.v, realDt); if (sh.m.position.y < 0.01) { sh.m.position.y = 0.01; sh.v.multiplyScalar(0.3); } sh.m.rotation.x += realDt * 9; if (sh.t <= 0) { scene.remove(sh.m); shards.splice(i, 1); } }
  // objet saisissable le plus proche : surligné
  updateGrabHint();
  // verres vides : plus clairs
  for (const p of sim.props) if (p.view && (p.kind === 'verre' || p.kind === 'bouteille') && !p.full !== !!p._emptied) { p._emptied = !p.full; p.view.children.forEach((m) => { if (!m.userData.mat0) m.userData.mat0 = m.material; if (p._emptied) { m.material = m.userData.mat0.clone(); m.material.transparent = true; m.material.opacity = 0.45; } else m.material = m.userData.mat0; }); }
  for (const h of humans) for (const f of (h.fallHits || []).splice(0)) { const P = new THREE.Vector3(f.pos.x, f.pos.y, f.pos.z); if (opts.debug) spawnText('-' + f.dmg, P, '#c0c0c0'); if (f.dmg >= 4 && camNear(P)) { fx.bubble(f.dmg > 12 ? 'Boum !' : pickWord(['Bam !', 'Boum !', 'Paf !']), P, { kind: 'impact', power: Math.min(1, f.dmg / 20) }); fx.blood(P, new THREE.Vector3(0, 0.5, 0), Math.min(0.6, f.dmg / 25), f.part === 'head'); } if (FX_ON) h.view.bruise = Math.min(1, h.view.bruise + f.dmg / CFG.hpMax * 0.6); }
  for (let i = hitFx.length - 1; i >= 0; i--) { const f = hitFx[i]; f.t -= realDt; f.obj.position.y += realDt * 0.6; f.obj.material.opacity = Math.max(0, f.t / f.T); if (f.t <= 0) { scene.remove(f.obj); hitFx.splice(i, 1); } }
  updateHud(realDt);
  if (!(ff > 1 && (frameN = (frameN || 0) + 1) % (skipping ? 12 : 3))) { const undo = trainMapView(alpha); renderer.render(scene, camera); undo?.(); }   // en accéléré, on dessine moins souvent
}
const dot = (c, r) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color: c, depthTest: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = 15; m.visible = false; scene.add(m); return m; };
const comDot = dot(0xffffff, 0.05), cpDot = dot(0x33ddff, 0.06), stepDot = dot(0x55ff66, 0.05);
const marker = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.4, 32), new THREE.MeshBasicMaterial({ color: 0xffdd33, transparent: true, opacity: 0.7 }));
marker.rotation.x = -Math.PI / 2; scene.add(marker);
let camOverride = null;
// ---------- Killcam : un coup légendaire (rare) -> ralenti + caméra sur la victime ----------
let killOut = null, killcam = null, killcamLast = -99; const KILLCAM_GAP = 3.5;   // (des killcams plus longues : un peu plus d'espace entre deux)
const SCORE_RED = 300;   // (même seuil que le score rouge affiché au-dessus de la victime)
// objet lancé qui va toucher quelqu'un (le joueur lance, ou c'est lui qui va le recevoir) : ralenti qui suit le lancer
function throwKillcam() {
  if (!killcamsOn() || !G || !G.allowInput() || killcam || performance.now() / 1000 - killcamLast < (fpvOn ? 5 : KILLCAM_GAP)) return;   // (en vue subjective, pas trop souvent : on garde le rythme des lancers)
  for (const o of sim.props) {
    if (!o.thrown || o.heldBy || o.removed || o._kcDone) continue;
    const by = o.thrown.by, lv = o.rb.linvel(), sp = Math.hypot(lv.x, lv.y, lv.z); if (sp < 5 || (o.mass < 2 && sp < 9)) continue;
    const p0 = o.rb.translation(); let x = p0.x, y = p0.y, z = p0.z, vx = lv.x, vy = lv.y, vz = lv.z, hit = null;
    for (let k = 0; k < 20 && !hit; k++) { x += vx * 0.02; y += vy * 0.02; z += vz * 0.02; vy -= 9.81 * 0.02;
      for (const h of humans) { if (h === by || h.ko) continue; const c = h.parts.chest.rb.translation(); if (Math.hypot(c.x - x, c.y - y, c.z - z) < 0.55) { hit = h; break; } } }
    if (!hit || (by !== player && hit !== player)) continue;
    o._kcDone = true; killcamLast = performance.now() / 1000;
    killcam = { obj: o, victim: hit, phase: 'vol', t: 0, dur: 9, slow: 0.2, side: Math.random() < 0.5 ? 1 : -1, a0: camYaw + (Math.random() < 0.5 ? 1.2 : -1.2) };
    G.toast?.(by === player ? 'En plein dans le mille !' : 'Attention, ça arrive !'); return;
  }
}
// Lasso par équipes : killcam sur les moments forts (charge, cavalier désarçonné / KO, cheval qui tombe), seulement si ça me concerne ou si c'est énorme
// (lvl 1 : seulement si j'y suis mêlé ; 2 : aussi si c'est spectaculaire et que je n'ai rien eu depuis un moment ; 3 : toujours)
function lassoKillcam(victimIdx, byIdx, lvl = 1) {
  if (!killcamsOn() || !G || !G.allowInput() || (round?.mode !== 'lasso' && round?.mode !== 'diligence') || killcam) return;
  const now = performance.now() / 1000, mine = sim.humans[victimIdx] === player || sim.humans[byIdx] === player;
  if (!mine || now - killcamLast < KILLCAM_GAP) return;   // (uniquement ce qui arrive au joueur ou ce qu'il provoque : pas de killcam entre IA)
  const v = round.byIdx.get(victimIdx), b = round.byIdx.get(byIdx); if (!v?.h?.parts) return;
  const horse = v.horse || b?.horse || null;
  killcam = { crash: true, joute: true, victim: v.h, horse, t: 0, dur: 6, minDur: 2.6, slow: 0.22, a0: camYaw + (Math.random() < 0.5 ? 1.4 : -1.4) };
  killcamLast = now; snd.legend?.();
}
// Crash de cheval (collision à pleine vitesse) : killcam longue qui suit cheval et cavalier ensemble (le cavalier peut être catapulté loin)
const M3d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
function crashRec(hid) { return (round?.duel || round?.players || []).find((r) => r.horse?.id === hid) || null; }
function crashKillcam(ev) {
  if (!killcamsOn() || !G || !G.allowInput() || killcam?.crash) return;
  const R = crashRec(ev.hid); if (!R?.h?.parts) return;
  // seulement si c'est mon cheval, ou si j'y suis mêlé (mon cheval, ou moi, à deux pas du choc)
  const myRec = round?.players?.find((r) => r.h === player), near = (b) => b && Math.hypot(b.translation().x - ev.pos.x, b.translation().z - ev.pos.z) < 4;
  if (R.h !== player && !near(player.parts.chest.rb) && !near(myRec?.horse?.body.rb)) return;
  killcam = { crash: true, joute: true, victim: R.h, horse: R.horse, t: 0, dur: 8, minDur: 3.6, slow: 0.18, a0: camYaw + (Math.random() < 0.5 ? 1.5 : -1.5) };
  killcamLast = performance.now() / 1000; snd.legend?.();
}
// Joute : chaque coup de pioche qui touche (cavalier ou cheval) a sa killcam ; elle dure tant que le corps (ou le cheval) bouge encore
function jouteKillcam(ev) {
  if (!killcamsOn() || !G || !G.allowInput() || round?.mode !== 'joute' || botDuel() || killcam?.crash || (killcam?.joute && killcam.t < 0.4)) return;
  const opp = round.duel?.find((r) => r.h.index === (ev.to ?? ev.horseOf)); if (!opp) return;
  killcam = { joute: true, victim: opp.h, horse: opp.horse, focusHorse: ev.zone === 'cheval', t: 0, dur: 7.5, minDur: 3.2, slow: 0.2, a0: camYaw + (Math.random() < 0.5 ? 1.3 : -1.3) };
  killcamLast = performance.now() / 1000; snd.legend?.();
}
function maybeKillcam(ev) {
  // uniquement un coup de poing donné ou reçu par le joueur, assez fort pour que son score s'affiche en rouge
  if (!killcamsOn() || !G || !G.allowInput() || killcam || ev.projectile || ev.kick || ev.obj || ev.joute) return;   // (joute : voir jouteKillcam)
  const v = sim.humans[ev.to], a = sim.humans[ev.from];
  if (!v || (v !== player && a !== player) || (ev.score ?? Math.round(ev.J || 0)) < SCORE_RED) return;
  // (délai court : 1,5 s après la fin de la précédente - il faut toujours un coup assez fort, score rouge)
  const now = performance.now() / 1000; if (now - killcamLast < KILLCAM_GAP) return;
  killcamLast = now; killcam = { victim: v, t: 0, dur: 4.2, slow: 0.22, a0: camYaw + (Math.random() < 0.5 ? 1.2 : -1.2) };
  snd.legend?.(); G.toast?.('Coup légendaire !');
}
// ---------- Caméra des menus : plans successifs (vue d'ensemble, bagarre, musiciens, plongée du balcon) ----------
const director = { shot: null, t: 0, pos: new THREE.Vector3(5, 4, 6), look: new THREE.Vector3(0, 1, 0), focus: new THREE.Vector3(0, 1, 0), a: 0, k: 0 };
function directorCam(dt) {
  const D = director; D.t += dt; dt = Math.min(dt, 0.1);
  if (sim.arena !== 'saloon') {
    // dehors : vue d'ensemble lente (la ville, ou le canyon des quilles)
    let f;
    if (sim.arena === 'town') { const a = D.t * 0.04; f = { pos: new THREE.Vector3(30 + 22 * Math.sin(a), 9, 16 + 4 * Math.cos(a)), look: new THREE.Vector3(30, 4, 0) }; }
    else { const a = D.t * 0.05; f = { pos: new THREE.Vector3(9 * Math.sin(a), 9, 18 + 14 * Math.cos(a)), look: new THREE.Vector3(0, 2, 22) }; }
    const k = 1 - Math.exp(-dt * 2.5); D.pos.lerp(f.pos, k); D.look.lerp(f.look, k); return { pos: D.pos, look: D.look };
  }
  const alive = humans.filter((h) => !h.ko && h.parts), fighters = alive.filter((h) => h.role === 'fighter' || h.role === 'player');
  if (D.kind === 'fight' && D.pair && !D.pair.every((h) => humans.includes(h))) D.shot = null;
  if (!D.shot || D.t > D.dur) {
    const kinds = ['orbit', 'fight', 'stage', 'crane', 'fight', 'orbit', 'low'].filter((k) => k !== D.kind);
    D.kind = kinds[Math.floor(Math.random() * kinds.length)]; D.t = 0; D.dur = 6 + Math.random() * 4; D.a = Math.random() * Math.PI * 2; D.side = Math.random() < 0.5 ? -1 : 1; D.shot = true;
    if (D.kind === 'fight' && fighters.length) { let best = null, bd = 99; for (const a of fighters) for (const b of alive) { if (a === b) continue; const d = dist3(a.parts.trunk.rb.translation(), b.parts.trunk.rb.translation()); if (d < bd) { bd = d; best = [a, b]; } } D.pair = best; } else if (D.kind === 'fight') D.kind = 'orbit';
  }
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), u = D.t / D.dur;
  if (D.kind === 'orbit') { const a = D.a + D.t * 0.06; pos.set(Math.sin(a) * 5.6, 3.6 + Math.sin(D.t * 0.2) * 0.4, Math.cos(a) * 5.6); look.set(0, 1.1, 0); }
  else if (D.kind === 'fight') {
    const [a, b] = D.pair; const ta = a.parts.trunk.rb.translation(), tb = b.parts.trunk.rb.translation(); D.focus.lerp(new THREE.Vector3((ta.x + tb.x) / 2, (ta.y + tb.y) / 2 + 0.2, (ta.z + tb.z) / 2), 1 - Math.exp(-dt * 3));
    const ang = D.a + D.side * D.t * 0.12; look.copy(D.focus); pos.set(D.focus.x + Math.sin(ang) * 3.3, D.focus.y + 1.2, D.focus.z + Math.cos(ang) * 3.3);
  }
  else if (D.kind === 'stage') { pos.set(D.side * (1.6 + u * 0.8), 1.9 + u * 0.3, -2.4 - u * 0.5); look.set(0.4, 1.1, -6.2); }
  else if (D.kind === 'crane') { pos.set(D.side * (5.8 - u * 1.2), 5.4, 6.4); look.set(D.side * -1.0, 0.6, -0.5); }
  else { const a = D.a + D.t * 0.1; pos.set(Math.sin(a) * 3.4, 0.75, Math.cos(a) * 3.4); look.set(0, 1.4, 0); }
  // reste dans la salle (murs, plafond)
  pos.x = Math.max(-7.0, Math.min(7.0, pos.x)); pos.z = Math.max(-7.0, Math.min(7.0, pos.z)); pos.y = Math.max(0.5, Math.min(6.0, pos.y));
  // glissé doux d'un plan à l'autre (travelling), puis suivi fluide
  const k = 1 - Math.exp(-dt * (D.t < 1.6 ? 1.4 : 3));
  D.pos.lerp(pos, k); D.look.lerp(look, k);
  return { pos: D.pos, look: D.look };
}
// déroulé du jeu : menu, personnalisation, série solo, scores
G = new GameFlow({
  scene, startRound, netRound, netState, netSnap, sim: () => sim, focus: () => { if (!isTouch && opts.mouseCapture && !lockFailed) try { captureMouse(); } catch (_) {} },
  netLeaveRound: () => { net.active = false; round = null; },
  // le joueur éliminé passe aux résultats : la manche file en arrière-plan (figurants au repos, bagarre qui s'emballe)
  fastResolve: (on) => { if (!round || !sim) return; round.rush = !!on && round.mode === 'dm'; if (on) sim.ffActive = (h) => { const r = round.byIdx.get(h.index); return !!r && !r.h.ko && !(round.alive && !round.alive.has(r.pid)) && !(r.cart && (r.cart.out || r.cart.fin !== null)); }; else sim.stopFF?.(); },
  netLeave: () => { net.active = false; round = null; },
  startSandbox: () => { camOverride = null; buildSim(); buildViews(); },
  // menu : le saloon vit en fond, caméra qui tourne lentement
  startAttract: () => { buildSim(); buildViews(); camOverride = null; director.shot = null; },
});
initTouch({
  onLook: (dx, dy) => { lastLookT = performance.now(); camYaw -= dx * 0.0075; camPitch = Math.min(pitchHi(), Math.max(pitchLo(), camPitch + dy * 0.006)); },
  onPause: () => G?.showPause(),
  getContext: () => {
    if (!player) return null; const p = player, held = p.arms.find((a) => a.hold), playing = !!G && G.allowInput();
    const down = p.state === 'au sol' && !p.ko, md = round?.mode, rec = round?.players.find((r) => r.h === p);
    const near = !held && !p.carry && p.state === 'debout' ? (sim.nearestGrabbable(p)?.o || sim.pickBig(p)) : null;
    const B = {};   // boutons à montrer : étiquette, icône, grisé (impossible maintenant), en surbrillance (c'est le moment)
    let hint = '';
    if (md === 'parkour' && round.pk?.A?.rec.h !== p) { hint = 'Les autres courent : regarde (ou accélère)'; }
    // au sol (et pas K.O.) : le bouton pour se relever passe avant tout, dans tous les mini-jeux
    else if (down) { B.attack = { label: 'Se relever', icon: 'up', hot: true, big: true }; hint = 'Touche pour te relever'; }
    else if (md === 'lasso') { if (rec?.caught) { B.attack = { label: 'Se débattre', icon: 'fist', big: true, hot: true }; B.grab = { label: 'Corde', icon: 'hand', hot: true }; hint = `Libère-toi ! ${Math.round(Math.min(1, rec.struggle) * 100)} %`; }
      else if (rec?.out) { hint = 'KO : tu regardes la fin'; }
      else if (rec?.team === 'pied') { B.attack = { label: rec.pk?.ph === 'prepa' ? 'Relâche !' : 'Pioche', icon: 'fist', big: true, hot: rec.pk?.ph === 'prepa', off: !!rec.thrown }; B.jump = { label: 'Saut', icon: 'jump' };
        B.grab = { label: rec.thrown ? 'Ramasse-la' : rec.pkAim > 0 ? 'Relâche !' : 'Lancer', icon: 'hand', off: !!rec.thrown, hot: rec.pkAim > 0 }; B.run = { label: 'Courir', icon: 'run' };
        hint = rec.pkAim > 0 ? (pickLock ? `Cible accrochée (${pickLock === 'cheval' ? 'tête du cheval' : 'cavalier'}) : relâche !` : 'Tourne-toi vers un cavalier : la cible s’accroche') : rec.thrown ? 'Ta pioche est par terre : cours la ramasser' : round.lasso?.caps.some((c) => c.v !== rec) ? 'Un copain au lasso : tranche la corde !' : 'Fais tomber les cavaliers puis mets-les KO'; }
      else { B.attack = { label: 'Lasso', icon: 'hand', big: true, hot: rec?.ls?.ph === 'tourne' }; if (p.seat) B.jump = { label: 'Saut', icon: 'jump' }; hint = rec?.ls?.ph === 'tourne' ? 'Vise et relâche !' : p.seat ? '' : 'Rejoins ton cheval'; } }
    else if (md === 'diligence') { if (rec?.team === 'cocher') { if (p.seat) { B.jump = { label: 'Frein', icon: 'jump' }; hint = 'Joystick : ↑ fouette, ↓ freine, ← → dirige'; } else hint = round.dil?.driver?.out ? 'Assommé…' : 'Remonte sur le banc : approche-toi de la diligence'; }
      else if (rec?.out) hint = 'Éliminé : tu suis la diligence';
      else { const pk = rec?.pk, armed = pk?.ph === 'prepa'; B.attack = { label: armed ? 'Relâche !' : 'Pioche', icon: 'fist', big: true, hot: armed }; hint = armed ? 'Garde le doigt : ça frappe tout seul à portée (ou relâche)' : 'Galope à hauteur de la diligence et maintiens Pioche'; } }
    else if (md === 'joute' && rec?.spectator) hint = 'Dans les tribunes : ton duel arrive';
    else if (md === 'joute') { const pk = rec?.pk; const armed = pk?.ph === 'prepa' || pk?.ph === 'armé'; B.attack = { label: armed ? 'Tendue !' : 'Fourche', icon: 'fist', big: true, hot: armed };
      hint = round.joute?.phase === 'charge' ? (armed ? 'Fourche tendue : vise et compense les secousses, l’estoc part au croisement' : 'Maintiens Fourche avant le croisement') : round.joute?.msg || ''; }
        else if (md === 'mine') { B.attack = { label: 'Baffe', icon: 'fist', off: !p.seat, hot: !!p.seat && round.players.some((o) => o.h !== p && o.h.seat && Math.hypot(...['x', 'y', 'z'].map((k) => o.h.parts.head.rb.translation()[k] - p.parts.head.rb.translation()[k])) < 1.5) };
      B.jump = { label: 'Frein', icon: 'brake' }; hint = round.t < round.mine.t0 ? 'Joystick vers le haut au départ : pousser' : 'Joystick : diriger · bas : freiner'; }
    else if (md === 'chairs') {
      const can = round.phase === 'stop' && round.alive.has(rec?.pid) && !p.seat, near = can && nearFreeChair(round, p);
      B.attack = near || !can ? { label: 'S’asseoir', icon: 'chair', off: !near, hot: near } : { label: 'Frapper', icon: 'fist', hot: true }; B.run = { label: 'Courir', icon: 'run' };
      if (can && !near) B.kick = { label: 'Pied', icon: 'boot', off: p.state !== 'debout' };
      hint = round.phase === 'music' ? 'Tourne autour des chaises' : '';
    } else if (md === 'parkour') {
      const A = round.pk?.A; B.run = { label: 'Courir', icon: 'run' }; B.jump = { label: 'Saut', icon: 'jump' };
      B.grab = { label: p.hang ? 'Lâcher = s’élancer' : 'S’agripper', icon: 'hand', big: true, hot: !!A?.hint?.can || !!p.hang };
      hint = p.hang ? 'Joystick avant/arrière : se balancer' : A?.hint?.can ? 'Maintiens S’agripper !' : '';
    } else if (md === 'quilles') {
      if (rec?.i === round.thrower) { B.attack = p.carry ? { label: 'Lancer', icon: 'barrel' } : { label: 'Pousser', icon: 'barrel', off: !round.barrels?.some((o) => !o.rolled && !o.removed && Math.hypot(o.rb.translation().x - p.parts.trunk.rb.translation().x, o.rb.translation().z - p.parts.trunk.rb.translation().z) < 1.4) };
        B.grab = p.carry ? { label: 'Lâcher', icon: 'hand' } : { label: 'Soulever', icon: 'hand', off: !near }; hint = 'Maintiens Pousser et glisse pour viser'; }
      else { B.jump = { label: 'Saut', icon: 'jump', off: p.energy < (p.jumpCost ?? CFG.jumpCost) }; B.run = { label: 'Courir', icon: 'run', off: p.energy < (p.sprintFloor ?? 8) };
        B.attack = { label: 'Baffe', icon: 'fist', off: p.state !== 'debout', hot: !!(p.foe && p.foe.dist < 1.2) }; }   // (coureurs : coups de poing entre eux)
    } else if (md === 'pigeon' && fpvOn) { B.attack = { label: 'Lancer', icon: 'chair', big: true, hot: !!p.carry }; hint = 'Glisse pour viser, maintiens Lancer'; }
    else if (md === 'pigeon' && round.shooters && !round.shooters.has(rec?.i)) { B.jump = { label: 'Saut', icon: 'jump' }; B.run = { label: 'Courir', icon: 'run' }; }
    else {
      B.attack = { label: held ? (held.hold.obj.full ? 'Boire' : 'Lancer') : p.carry ? 'Lancer' : p.drag ? 'Pousser' : (p.sprintK || 0) > 0.5 ? 'Pousser' : 'Frapper', icon: 'fist' };
      B.grab = { label: held || p.carry || p.drag ? 'Lâcher' : near ? (near.mass >= 2 ? 'Agripper' : 'Saisir') : 'Saisir', icon: 'hand', off: !(held || p.carry || p.drag || near), hot: !!near && !held && !p.carry };
      B.kick = { label: p.foe && p.foe.dist < CFG.kneeDist ? 'Genou' : 'Pied', icon: 'boot', off: p.state !== 'debout' || p.energy < 2 };
      B.jump = { label: 'Saut', icon: 'jump', off: p.energy < CFG.jumpCost }; B.run = { label: 'Courir', icon: 'run' };
    }
    const aimDrag = !!(held || p.carry || (md === 'quilles' && rec?.i === round?.thrower));
    const aimDragGrab = md === 'lasso' && rec?.team === 'pied' && !rec.caught && !rec.thrown;   // (« Lancer » maintenu : on glisse le même doigt pour viser)
    return { playing, buttons: B, hint, aimDrag, aimDragGrab };
  },
});
window.__game = { renderer, snd, G, get killcam() { return killcam; }, get cartViews() { return cartViews; }, get scene() { return scene; }, set camOverride(v) { camOverride = v; }, get camDistS() { return camDistS; }, get fx() { return fx; }, THREE, spawnHitFx: (e) => spawnHitFx(e), get lastGesture() { return lastGesture; }, get sim() { return sim; }, get player() { return player; }, opts, CFG, gui, get camYaw() { return camYaw; }, set camYaw(v) { camYaw = v; }, set camDist(v) { camDist = v; }, set camPitch(v) { camPitch = v; } };
requestAnimationFrame(frame);
