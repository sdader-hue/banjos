// Tenues western : choix possibles, tenue aléatoire (IA) et nettoyage d'une tenue reçue (réseau, sauvegarde).
export const OUTFIT_OPTIONS = {
  hat: [['stetson', 'Stetson'], ['melon', 'Melon'], ['sombrero', 'Sombrero'], ['plat', 'Chapeau plat'], ['aucun', 'Tête nue']],
  top: [['chemise', 'Chemise'], ['gilet', 'Chemise + gilet'], ['veste', 'Veste longue'], ['poncho', 'Poncho']],
  pattern: [['uni', 'Uni'], ['carreaux', 'À carreaux'], ['rayures', 'Rayé']],
  bottom: [['pantalon', 'Pantalon de toile'], ['jean', 'Jean'], ['chaps', 'Jambières en cuir']],
  bandana: [['aucun', 'Aucun'], ['cou', 'Bandana au cou']],
  face: [['moustache', 'Moustache'], ['barbe', 'Barbe'], ['rase', 'Rasé'], ['favoris', 'Favoris']],
};
// palettes (couleurs « western » : terres, cuirs, toiles délavées)
export const PALETTES = {
  hat: [0x3a2412, 0x2a2a2a, 0x8a6a3a, 0xc8b08a, 0x5a3a1a, 0x7a2a1a, 0xe8dcc0],
  top: [0x4a7fd0, 0x4fae6a, 0xb04ab0, 0xd0a040, 0x40b0b0, 0xc85030, 0xe8e0d0, 0x8a2a1a, 0x3a5a2a, 0x6a4a8a],
  vest: [0x4a2c16, 0x2a2a2a, 0x6a1a1a, 0x2a3a5a, 0x5a4a2a, 0x7a6a50],
  bottom: [0x3a4a6a, 0x5a4a3a, 0x2a2a2a, 0x6a5a40, 0x4a3a2a, 0x2a3a5a],
  boots: [0x3a2414, 0x2a1a10, 0x5a3a20, 0x1a1a1a, 0x7a5030],
  bandana: [0xc02020, 0x2050b0, 0xe8e0d0, 0x2a2a2a, 0xd0a030],
  skin: [0xe0ae86, 0xd49a70, 0xb07a52, 0x8a5a3a, 0xf0c8a0, 0x6a4430],
  hair: [0x2a1a10, 0x5a3a1a, 0x8a6a3a, 0x1a1a1a, 0xb0a090, 0xc06a2a],
};
export const DEFAULT_OUTFIT = { name: 'Toi', hat: 'stetson', hatColor: 0x3a2412, top: 'gilet', topColor: 0xc85030, vestColor: 0x4a2c16, pattern: 'carreaux', bottom: 'jean', bottomColor: 0x3a4a6a, boots: 0x3a2414, bandana: 'cou', bandanaColor: 0xc02020, skin: 0xe0ae86, hair: 0x2a1a10, face: 'moustache' };
const pick = (a, rng) => a[Math.floor(rng() * a.length) % a.length];
export function randomOutfit(rng = Math.random, name = '') {
  return { name, hat: pick(OUTFIT_OPTIONS.hat.slice(0, 4), rng)[0], hatColor: pick(PALETTES.hat, rng), top: pick(OUTFIT_OPTIONS.top, rng)[0], topColor: pick(PALETTES.top, rng), vestColor: pick(PALETTES.vest, rng),
    pattern: pick(OUTFIT_OPTIONS.pattern, rng)[0], bottom: pick(OUTFIT_OPTIONS.bottom, rng)[0], bottomColor: pick(PALETTES.bottom, rng), boots: pick(PALETTES.boots, rng),
    bandana: rng() < 0.45 ? 'cou' : 'aucun', bandanaColor: pick(PALETTES.bandana, rng), skin: pick(PALETTES.skin, rng), hair: pick(PALETTES.hair, rng), face: pick(OUTFIT_OPTIONS.face, rng)[0] };
}
// photo de visage (déjà transformée en low poly par la page) : petite image jpeg, taille bornée
export function validPhoto(s) { return typeof s === 'string' && s.length < 30000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s); }
// tenue reçue d'ailleurs : on ne garde que des valeurs connues
export function cleanOutfit(o = {}) {
  const d = DEFAULT_OUTFIT, ok = (k, v) => OUTFIT_OPTIONS[k].some(([id]) => id === v) ? v : d[k], col = (v, k) => (Number.isInteger(v) && v >= 0 && v <= 0xffffff ? v : d[k]);
  return { name: String(o.name ?? d.name).replace(/[<>&"]/g, '').trim().slice(0, 18) || 'Sans-nom', hat: ok('hat', o.hat), hatColor: col(o.hatColor, 'hatColor'), top: ok('top', o.top), topColor: col(o.topColor, 'topColor'), vestColor: col(o.vestColor, 'vestColor'),
    pattern: ok('pattern', o.pattern), bottom: ok('bottom', o.bottom), bottomColor: col(o.bottomColor, 'bottomColor'), boots: col(o.boots, 'boots'), bandana: ok('bandana', o.bandana), bandanaColor: col(o.bandanaColor, 'bandanaColor'),
    skin: col(o.skin, 'skin'), hair: col(o.hair, 'hair'), face: ok('face', o.face), photo: validPhoto(o.photo) ? o.photo : null };
}
export const BOT_NAMES = ['Billy la Baffe', 'Calamity Joe', 'Doc Gnôle', 'Jesse Picrate', 'Big Mama Sue', 'Le Kid Tord-Boyaux', 'Lucky Mandale', 'Rosie Coup-de-Pied', 'Old Whisky Pete'];
