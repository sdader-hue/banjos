import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
const r = await build({ entryPoints: ['client/main.js'], bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', legalComments: 'none', loader: { '.glb': 'binary' } });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
mkdirSync('dist', { recursive: true });
const b64 = (f) => readFileSync(f).toString('base64');
// polices du jeu : Eastwood (titres, chiffres) et Fleabitten (textes) ; les chiffres viennent d'Eastwood (Fleabitten n'a pas le 4 ni le 5)
const FLEA_RANGE = 'U+0020-0022,U+0024,U+0027-0029,U+002C-002F,U+003A-003B,U+003F-005A,U+0061-007A,U+00C0-00CF,U+00D1-00D6,U+00D8-00DC,U+00DF-00EF,U+00F1-00F6,U+00F8-00FC,U+20AC';
import { readdirSync } from 'fs';
// images des menus (planches sombres low poly, planches jointives, affiche WANTED, corde, tasseau) : classes CSS
const ui = readdirSync('client/ui').filter((f) => f.endsWith('.webp')).map((f) => {
  const n = f.replace('.webp', ''), url = `url(data:image/webp;base64,${b64('client/ui/' + f)})`;
  if (n === 'wanted') return `.wp{background-image:${url}}`;
  if (n === 'rope') return `.rp{background-image:${url}}`;
  if (n === 'batten') return `.bat:before,.bat:after{background-image:${url}}`;
  return `.${n}{background-image:${url}}`;
}).join('\n');
const fonts = `@font-face{font-family:BEast;src:url(data:font/ttf;base64,${b64('client/fonts/Eastwood.ttf')}) format('truetype');font-display:block}
@font-face{font-family:BFlea;src:url(data:font/otf;base64,${b64('client/fonts/Fleabitten.otf')}) format('opentype');unicode-range:${FLEA_RANGE};font-display:block}
@font-face{font-family:BDead;src:url(data:font/ttf;base64,${b64('client/fonts/WesternDead-sub.ttf')}) format('truetype');font-display:block}
${ui}`;
writeFileSync('dist/index.html', readFileSync('client/index.template.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('/*BUNDLE*/', () => js));
console.log('dist/index.html', (js.length / 1024).toFixed(0), 'Ko');
