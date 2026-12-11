// Pixel-art player portraits (32x32 head and shoulders), generated from the player's id.
// Same look as the champion sprites: hand-picked ramps, 1px dark outline added automatically.
// Deterministic: the same id always gives the same face. Only the jersey changes, with the club.
// No DOM needed to build the grid (PORTRAIT.grid works in Node); canvases and data URLs are made lazily.
//   PORTRAIT.url(id, { colors: ['#3a9cff', '#e9edf4'], age })  -> data URL (cached)
//   PORTRAIT.clubColors(clubId)                                 -> [primary, secondary] for a club
//   PORTRAIT.img(id, opts, cls)                                 -> '<img ...>' HTML string
const PORTRAIT = (() => {
const N = 32, OL = '#120c1e';

// ---------- seeded randomness ----------
function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (R, a) => a[Math.floor(R() * a.length)];
const wpick = (R, list) => { let tot = 0; for (const [, w] of list) tot += w; let x = R() * tot; for (const [v, w] of list) { if ((x -= w) < 0) return v; } return list[list.length - 1][0]; };

// ---------- palettes: [base, shadow, light] ----------
const SKIN = [
  ['#f6d5bf', '#dfb29a', '#fde6d8'], ['#eec1a0', '#d29c7c', '#f8d6be'], ['#e2ad84', '#c18862', '#eec29f'],
  ['#cc9066', '#a96f49', '#dda882'], ['#ad7249', '#8a5531', '#c28a62'], ['#8d5836', '#6c3f23', '#a46e4a'],
  ['#6e4128', '#512d19', '#87553a'], ['#4f2e1c', '#3a2012', '#673f29'],
];
const LIP = s => [shade(s[1], -0.12), s[2]];
const HAIR = {
  black: ['#2a2129', '#171117', '#433743'], darkbrown: ['#45301f', '#2c1d12', '#63452f'], brown: ['#6e4729', '#4b2f1a', '#8f5f3a'],
  auburn: ['#8e3c20', '#61270f', '#b3552f'], ginger: ['#c9652b', '#94461a', '#e48a4c'], blonde: ['#d8b05a', '#a6823a', '#f0d68c'],
  platinum: ['#e6e0cf', '#bab39f', '#fffaf0'], grey: ['#9c9ca2', '#707077', '#c6c6cb'],
  pink: ['#e46aa5', '#b04479', '#f79bc7'], blue: ['#4a86f0', '#2f5cb8', '#7fb0ff'], teal: ['#2fb8a8', '#1f8077', '#6fe0d2'],
  purple: ['#8a5ad6', '#5f3aa3', '#b18cf0'], red: ['#d33a3f', '#962228', '#f2696d'], white: ['#ecebf2', '#b9b9cc', '#ffffff'],
};
const NATURAL = [['black', 30], ['darkbrown', 24], ['brown', 16], ['auburn', 6], ['ginger', 5], ['blonde', 9], ['platinum', 2]];
const DYED = [['pink', 1], ['blue', 1], ['teal', 1], ['purple', 1], ['red', 1], ['white', 1]];
const EYES = ['#2b1d16', '#3f2a1b', '#2d3d55', '#335a3e', '#5a4632'];
const WEAR = [['#2b3a55', '#1b2640', '#41557a'], ['#8a2f3a', '#5e1d26', '#b04656'], ['#2f6b4a', '#1f4a33', '#46916a'],
  ['#e0a83a', '#a8761f', '#f2c96b'], ['#3a3046', '#251e30', '#5a4a6e'], ['#d9d4c7', '#a8a294', '#f4f0e6'], ['#c8642a', '#93451a', '#e48a4c']];
const HIJAB = [['#2b3a55', '#1b2640', '#41557a'], ['#7a2f4f', '#521d34', '#a04670'], ['#e6dccb', '#bdb19c', '#f7f0e4'],
  ['#2f5f5a', '#1f413d', '#46857e'], ['#1f1b24', '#120f16', '#3a3442'], ['#b9763c', '#8a5226', '#d6975e']];
// Neutral training tops for free agents (no club yet).
const FREE = [['#3b4456', '#e9edf4'], ['#5b5f6b', '#c9ced6'], ['#2f4a3e', '#bfe3cf'], ['#4a3b56', '#d8c9f0'], ['#56473b', '#f0dcc4'], ['#2d3f5c', '#9fc3ff']];
// Club kits: picked from the club id, so a club looks the same everywhere.
const CLUB = [['#3a9cff', '#e9edf4'], ['#ff5b3d', '#1d1420'], ['#f2c14e', '#1b2030'], ['#55d38a', '#10211a'], ['#8a5ad6', '#f2c14e'],
  ['#e9edf4', '#d33a3f'], ['#1d2535', '#3fd0ff'], ['#c8642a', '#fdf1dc'], ['#2fb8a8', '#123a36'], ['#d33a6e', '#ffffff'],
  ['#2b3a85', '#f2c14e'], ['#6b7380', '#ffd25a'], ['#0f5f3a', '#e9edf4'], ['#7a1f2b', '#e7c27a'], ['#14161c', '#ff5b3d'], ['#a8d8ff', '#1d2a44']];

function mix(a, b, k) {
  const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16), f = s => Math.round(((A >> s) & 255) * (1 - k) + ((B >> s) & 255) * k);
  return '#' + ((1 << 24) | (f(16) << 16) | (f(8) << 8) | f(0)).toString(16).slice(1);
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return '#' + ((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1);
}

// ---------- traits: everything about the face, from the id ----------
function traits(id, age) {
  const R = rng(hash(id));
  // Every roll is taken whatever the age, so a player keeps the same face as they get older (only grey hair,
  // wrinkles and facial hair can appear with age).
  const ageRoll = 18 + Math.floor(R() * 14), a = age == null ? ageRoll : age;
  const t = { age: a };
  t.skin = pick(R, SKIN);
  t.faceW = pick(R, [6, 6.5, 6.5, 7]);
  t.jaw = pick(R, ['round', 'round', 'square', 'narrow']);
  t.eye = pick(R, EYES);
  t.eyes = pick(R, ['dot', 'dot', 'wide', 'narrow', 'lash']);
  t.brow = pick(R, ['flat', 'flat', 'angry', 'raised', 'thick']);
  t.mouth = pick(R, ['neutral', 'smile', 'smile', 'grin', 'smirk', 'flat']);
  t.nose = pick(R, ['dot', 'dot', 'long', 'wide']);
  const greyRoll = R(), dyeRoll = R(), dye = wpick(R, DYED), natural = wpick(R, NATURAL);
  const grey = a >= 33 + Math.floor(greyRoll * 10), dyed = !grey && dyeRoll < 0.13;
  t.hairCol = HAIR[grey ? 'grey' : dyed ? dye : natural];
  t.hair = wpick(R, [['buzz', 8], ['short', 12], ['side', 10], ['curly', 8], ['afro', 6], ['long', 9], ['pony', 7], ['bun', 6],
    ['mohawk', 3], ['locs', 6], ['bob', 7], ['bald', 4], ['quiff', 7], ['spiky', 6], ['twists', 4]]);
  t.head = wpick(R, [[null, 70], ['beanie', 7], ['cap', 7], ['band', 6], ['hijab', 6]]);
  if (t.head === 'hijab') t.hair = 'none';
  t.wear = pick(R, t.head === 'hijab' ? HIJAB : WEAR);
  const beard = wpick(R, [[null, 62], ['stubble', 14], ['mustache', 6], ['beard', 10], ['goatee', 8]]);
  t.beard = a >= 19 && t.head !== 'hijab' ? beard : null;
  t.glasses = R() < 0.2 ? pick(R, ['round', 'square', 'shades']) : null;
  t.headset = R() < 0.22;
  t.earring = R() < 0.18;
  t.freckles = R() < 0.12;
  t.mark = R() < 0.08 ? pick(R, ['mole', 'bandage', 'scar']) : null;
  t.wrinkles = a >= 31 + Math.floor(R() * 8);
  t.free = pick(R, FREE);
  t.collar = pick(R, ['v', 'crew', 'hood']);
  return t;
}

// ---------- drawing ----------
function draw(t, colors) {
  const g = [...Array(N)].map(() => Array(N).fill(null));
  const p = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < N && y >= 0 && y < N && c) g[y][x] = c; };
  const r = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p(x + i, y + j, c); };
  const inE = (x, y, cx, cy, rx, ry) => { const dx = (x - cx) / (rx + .5), dy = (y - cy) / (ry + .5); return dx * dx + dy * dy <= 1; };
  const e = (cx, cy, rx, ry, c, keep) => { for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) if (inE(x, y, cx, cy, rx, ry) && (!keep || keep(x, y))) p(x, y, c); };
  const mp = (x, y, c) => { p(x, y, c); p(31 - x, y, c); };
  const [S, SD, SL] = t.skin, [H, HD, HL] = t.hairCol, [W, WD, WL] = t.wear;
  const [J, J2] = colors || t.free, JD = shade(J, -0.3), JL = shade(J, 0.18);
  const fw = t.faceW, cx = 15.5, cy = 13, ry = 7.5;
  const onHead = (x, y) => inE(x, y, cx, cy, fw, ry);

  // back layers: long hair, ponytail, afro and hijab sit behind the head
  if (t.hair === 'long') { e(cx, 15, fw + 2.5, 10, HD); e(cx - 1, 13, fw + 1.5, 8, H); }
  if (t.hair === 'locs' || t.hair === 'twists') for (let x = 8; x <= 23; x += 2) { const len = 20 + ((x * 7) % 5); for (let y = 8; y <= len; y++) p(x, y, (y + x) % 4 === 0 ? HL : (x < 15 ? H : HD)); p(x + 1, len - 1, HD); }
  if (t.hair === 'pony') { e(24, 13, 2, 6, HD); e(23.5, 12, 1.5, 4, H); p(23, 7, t.wear[0]); p(24, 7, t.wear[0]); }
  if (t.hair === 'afro') { e(cx, 9, fw + 4, 8, H); for (let y = 2; y < 17; y++) for (let x = 5; x < 27; x++) if (g[y][x] === H && (x * 3 + y * 5) % 7 === 0) p(x, y, HL); else if (g[y][x] === H && x > 18 && (x + y) % 3 === 0) p(x, y, HD); }
  if (t.head === 'hijab') { e(cx, 12.5, fw + 2.5, 10, W); e(cx, 22, fw + 4, 4, W); for (let y = 4; y < 28; y++) for (let x = 20; x < 28; x++) if (g[y][x] === W) p(x, y, WD); e(cx - 3, 7, 3, 2, WL); }

  // shoulders and jersey
  e(cx, 31, 12, 7, J);
  for (let y = 24; y < N; y++) for (let x = 20; x < N; x++) if (g[y][x] === J) p(x, y, JD);
  for (let y = 24; y < N; y++) for (let x = 4; x < 10; x++) if (g[y][x] === J && (x - 4) + (y - 24) < 7) p(x, y, JL);
  // shoulder stripes in the second colour
  for (const [sx, dir] of [[8, -1], [23, 1]]) for (let k = 0; k < 6; k++) p(sx + dir * Math.floor(k / 2), 25 + k, J2);
  // neck
  r(13, 19, 6, 6, SD); r(13, 19, 3, 5, S);
  if (t.collar === 'v') { for (let k = 0; k < 4; k++) { p(12 + k, 23 + k, J2); p(19 - k, 23 + k, J2); } for (let k = 0; k < 3; k++) r(13 + k, 24 + k, 6 - 2 * k, 1, SD); }
  else if (t.collar === 'crew') { r(12, 23, 8, 1, J2); r(11, 24, 10, 1, J2); }
  else { e(cx, 24.5, 6, 2, JD); r(13, 24, 6, 1, J2); p(14, 26, J2); p(17, 26, J2); p(14, 27, J2); p(17, 27, J2); }
  if (t.hair === 'long') { r(8, 20, 3, 7, H); r(21, 20, 3, 7, HD); }
  if (t.head === 'hijab') e(cx, 22, fw + 1, 3, W, (x, y) => y >= 21);

  // head
  if (t.head !== 'hijab') { e(cx - fw - 0.3, 14, 1, 1.5, S); e(cx + fw + 0.3, 14, 1, 1.5, SD); p(cx - fw - 0.3, 14, SD); }
  e(cx, cy, fw, ry, S);
  if (t.jaw === 'square') { r(Math.ceil(cx - fw + 1), 18, Math.floor(fw * 2 - 1), 2, S); }
  if (t.jaw === 'narrow') { p(cx - fw + 1, 19, null); p(cx + fw - 1, 19, null); }
  // shading: right cheek and under the jaw
  for (let y = 5; y < 22; y++) for (let x = 18; x < 24; x++) if (g[y][x] === S && !onHead(x + 1, y)) p(x, y, SD);
  for (let x = 10; x < 22; x++) for (let y = 21; y > 14; y--) if (g[y][x] === S) { p(x, y, SD); break; }
  p(11, 15, SL); p(12, 15, SL); p(12, 16, SL);

  // face
  const ey = 13, lx = 12, rx = 18;
  if (t.eyes === 'dot') { r(lx, ey, 1, 2, OL); r(rx + 1, ey, 1, 2, OL); p(lx + 1, ey + 1, t.eye); p(rx, ey + 1, t.eye); }
  else if (t.eyes === 'wide') { r(lx, ey, 2, 2, '#f4f1ea'); r(rx, ey, 2, 2, '#f4f1ea'); p(lx + 1, ey, t.eye); p(lx + 1, ey + 1, OL); p(rx + 1, ey, t.eye); p(rx + 1, ey + 1, OL); }
  else if (t.eyes === 'narrow') { r(lx, ey + 1, 2, 1, OL); r(rx, ey + 1, 2, 1, OL); }
  else { r(lx, ey, 1, 2, OL); r(rx + 1, ey, 1, 2, OL); p(lx - 1, ey, OL); p(rx + 2, ey, OL); p(lx + 1, ey + 1, t.eye); p(rx, ey + 1, t.eye); }
  if (SKIN.indexOf(t.skin) >= 5 && t.eyes !== 'narrow' && t.eyes !== 'wide') { p(lx + 1, ey + 1, '#e9e2d6'); p(rx, ey + 1, '#e9e2d6'); p(lx + 1, ey, t.eye); p(rx, ey, t.eye); }
  const B = t.head === 'hijab' ? HD : (t.hairCol === HAIR.platinum || t.hairCol === HAIR.white ? HD : HD);
  if (t.brow === 'flat') { r(lx - 1, ey - 2, 3, 1, B); r(rx, ey - 2, 3, 1, B); }
  else if (t.brow === 'angry') { p(lx - 1, ey - 3, B); r(lx, ey - 2, 2, 1, B); r(rx, ey - 2, 2, 1, B); p(rx + 2, ey - 3, B); }
  else if (t.brow === 'raised') { r(lx - 1, ey - 2, 1, 1, B); r(lx, ey - 3, 2, 1, B); r(rx, ey - 3, 2, 1, B); r(rx + 2, ey - 2, 1, 1, B); }
  else { r(lx - 1, ey - 2, 3, 2, B); r(rx, ey - 2, 3, 2, B); }
  if (t.nose === 'dot') p(16, 16, SD); else if (t.nose === 'long') { p(16, 15, SD); p(16, 16, SD); p(15, 17, SD); } else { r(15, 16, 3, 1, SD); p(14, 16, SL); }
  const [LD, LL] = LIP(t.skin);
  if (t.mouth === 'neutral') { r(14, 18, 4, 1, LD); }
  else if (t.mouth === 'smile') { r(14, 18, 4, 1, LD); p(13, 17, LD); p(18, 17, LD); }
  else if (t.mouth === 'grin') { r(14, 18, 4, 1, '#f4f1ea'); p(13, 17, LD); p(18, 17, LD); r(14, 19, 4, 1, LD); }
  else if (t.mouth === 'smirk') { r(14, 18, 4, 1, LD); p(18, 17, LD); }
  else { r(14, 18, 3, 1, LD); r(14, 19, 3, 1, LL); }
  if (t.freckles) for (const [x, y] of [[11, 16], [13, 16], [12, 17], [19, 16], [20, 17], [18, 16]]) p(x, y, SD);
  if (t.wrinkles) { p(lx - 1, ey + 3, SD); p(rx + 2, ey + 3, SD); p(13, 19, SD); p(18, 19, SD); }
  if (t.mark === 'mole') p(19, 18, shade(t.skin[1], -0.35));
  if (t.mark === 'bandage') { r(19, 15, 3, 2, '#f0e2c4'); p(20, 15, '#d8c59e'); }
  if (t.mark === 'scar') { p(20, 11, LD); p(20, 12, LD); p(19, 13, LD); }

  // facial hair
  if (t.beard === 'stubble') { const ST = mix(S, H, 0.35), STD = mix(SD, H, 0.35); for (let y = 16; y < 22; y++) for (let x = 9; x < 23; x++) if ((g[y][x] === S || g[y][x] === SD || g[y][x] === SL) && (y > 18 || x < 12 || x > 19)) p(x, y, g[y][x] === SD ? STD : ST); }
  if (t.beard === 'mustache') { r(13, 17, 6, 1, H); p(13, 18, H); p(18, 18, H); }
  if (t.beard === 'beard') { for (let y = 15; y < 23; y++) for (let x = 8; x < 24; x++) if ((g[y][x] === S || g[y][x] === SD || g[y][x] === SL) && (y >= 18 || x <= 10 || x >= 21)) p(x, y, x > 17 ? HD : H); r(13, 17, 6, 1, H); r(14, 18, 4, 1, LD); p(12, 20, HL); }
  if (t.beard === 'goatee') { r(14, 17, 4, 1, H); r(14, 19, 4, 3, H); p(15, 21, HD); p(16, 21, HD); r(14, 18, 4, 1, LD); }

  // hair on top
  const cap = (yMax, keepFn) => { for (let y = 0; y <= yMax; y++) for (let x = 0; x < N; x++) if (inE(x, y, cx, cy - 0.5, fw + 0.8, ry + 1) && (!keepFn || keepFn(x, y))) p(x, y, x > 18 ? HD : H); };
  const shine = () => { p(12, 5, HL); p(13, 5, HL); p(11, 6, HL); };
  const burns = (y1) => { for (let y = 9; y <= y1; y++) { p(cx - fw, y, H); p(cx + fw, y, HD); } };
  switch (t.hair) {
    case 'buzz': cap(7); for (let x = 9; x < 23; x++) if ((x * 5) % 3 === 0) p(x, 6, HL); break;
    case 'short': cap(8); burns(12); p(11, 9, H); p(12, 9, H); p(17, 9, H); shine(); break;
    case 'side': cap(8); burns(11); r(9, 9, 6, 1, H); r(9, 10, 3, 1, H); p(15, 9, H); r(17, 6, 1, 3, HD); shine(); break;
    case 'curly': cap(9); for (let x = 9; x <= 22; x += 2) e(x, 4 + ((x * 3) % 2), 1.5, 1.5, x > 17 ? HD : H); for (let x = 9; x <= 22; x += 3) p(x, 9 + (x % 2), H); burns(12); p(11, 4, HL); p(14, 3, HL); p(17, 4, HL); break;
    case 'afro': cap(8); burns(13); break;
    case 'long': cap(9); r(15, 3, 1, 6, HD); burns(19); r(cx - fw - 1, 10, 2, 11, H); r(cx + fw, 10, 2, 11, HD); shine(); break;
    case 'pony': cap(8); burns(11); r(13, 5, 1, 4, HD); shine(); break;
    case 'bun': cap(8); burns(11); e(cx, 2.5, 3, 2.5, H); p(14, 1, HL); p(15, 1, HL); r(13, 5, 6, 1, HD); break;
    case 'mohawk': cap(8, (x, y) => y > 6 && (x < 13 || x > 18) ? (x + y) % 2 === 0 : true); for (let y = 0; y < 9; y++) r(14, y, 4, 1, y < 2 ? HL : H); r(17, 0, 1, 9, HD); break;
    case 'locs': cap(8); burns(13); for (let x = 10; x <= 21; x += 2) r(x, 7, 1, 3, x > 17 ? HD : H); break;
    case 'twists': cap(8); for (let x = 9; x <= 22; x += 2) { p(x, 2, H); p(x, 3, x > 17 ? HD : H); p(x + 1, 3, HL); } burns(14); break;
    case 'bob': cap(9); r(9, 9, 14, 1, H); r(cx - fw - 1, 9, 3, 10, H); r(cx + fw - 1, 9, 3, 10, HD); r(9, 10, 2, 1, H); shine(); break;
    case 'bald': p(12, 6, SL); p(13, 6, SL); p(12, 7, SL); break;
    case 'quiff': cap(8); e(14, 4, 6, 3, H); e(12.5, 3.5, 3, 1.5, HL); r(19, 4, 3, 2, HD); burns(11); break;
    case 'spiky': cap(8); for (const [x, h] of [[10, 3], [13, 5], [16, 6], [19, 4], [22, 2]]) for (let k = 0; k < h; k++) { p(x - 1 + Math.floor(k / 2), 6 - k, x > 17 ? HD : H); p(x + Math.floor(k / 2), 6 - k, x > 17 ? HD : H); } burns(11); p(13, 5, HL); break;
  }

  // headwear
  if (t.head === 'beanie') { cap(8); e(cx, 6, fw + 1, 4, W, (x, y) => y <= 7); r(Math.floor(cx - fw - 1), 7, Math.ceil(fw * 2 + 3), 2, WD); for (let x = 10; x < 22; x += 2) p(x, 4, WL); e(cx, 1.5, 1.5, 1.5, WL); }
  if (t.head === 'cap') { e(cx, 7, fw + 1, 4, W, (x, y) => y <= 8); r(Math.floor(cx - fw - 1), 8, 4, 1, WD); r(Math.floor(cx - fw - 4), 8, 6, 2, WD); p(15, 3, WL); p(16, 3, WL); r(13, 5, 2, 2, WL); }
  if (t.head === 'band') { r(Math.floor(cx - fw), 8, Math.ceil(fw * 2 + 1), 2, W); r(Math.floor(cx - fw), 8, Math.ceil(fw * 2 + 1), 1, WL); }
  if (t.head === 'hijab') { for (let y = 3; y < 10; y++) for (let x = 0; x < N; x++) if (g[y][x] === S || g[y][x] === SD || g[y][x] === SL || (g[y][x] && y < 9 && inE(x, y, cx, cy, fw + 1, ry + 1))) p(x, y, x > 18 ? WD : W);
    for (let y = 9; y < 21; y++) { p(cx - fw, y, W); p(cx + fw, y, WD); } r(10, 9, 12, 1, WL); }

  // accessories
  if (t.glasses) {
    const F = t.glasses === 'shades' ? '#15121c' : '#1f1b24', L = t.glasses === 'shades' ? '#2a3550' : null;
    if (t.glasses === 'round') { for (const x0 of [lx - 1, rx - 1]) { r(x0 + 1, ey - 1, 2, 1, F); r(x0 + 1, ey + 2, 2, 1, F); r(x0, ey, 1, 2, F); r(x0 + 3, ey, 1, 2, F); } }
    else { for (const x0 of [lx - 1, rx - 1]) { r(x0, ey - 1, 4, 1, F); r(x0, ey + 2, 4, 1, F); r(x0, ey, 1, 2, F); r(x0 + 3, ey, 1, 2, F); if (L) { r(x0 + 1, ey, 2, 2, L); p(x0 + 1, ey, '#6f86b8'); } } }
    r(lx + 3, ey, rx - lx - 4, 1, F);
  }
  if (t.earring && t.head !== 'hijab') p(cx - fw - 0.3, 16, '#ffd25a');
  if (t.headset) {
    const K = '#5a6274', KL = '#8a94a8', LED = colors ? colors[0] : '#55d38a';
    for (let x = 9; x <= 22; x++) { const y = Math.round(2 + Math.pow((x - 15.5) / 7, 2) * 7); p(x, y, K); p(x, y - 1, x < 14 ? KL : K); }
    for (const x0 of [Math.floor(cx - fw) - 2, Math.ceil(cx + fw) - 1]) { r(x0, 11, 3, 6, K); r(x0, 12, 1, 4, KL); p(x0 + 1, 13, LED); }
    const mx = Math.floor(cx - fw) - 1; for (let k = 0; k < 5; k++) p(mx + 1 + k, 17 + Math.floor(k / 2), K); r(mx + 5, 19, 2, 1, KL);
  }

  // outline, like the champion sprites
  const out = g.map(row => row.slice());
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!g[y][x] && ((g[y - 1] && g[y - 1][x]) || (g[y + 1] && g[y + 1][x]) || g[y][x - 1] || g[y][x + 1])) out[y][x] = OL;
  return out;
}

const cache = {};
function canvasOf(grid, scale) {
  const c = document.createElement('canvas'); c.width = c.height = N * scale; const g = c.getContext('2d');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = grid[y][x]; if (v) { g.fillStyle = v; g.fillRect(x * scale, y * scale, scale, scale); } }
  return c;
}
const key = (id, o) => id + '|' + (o.colors ? o.colors.join(',') : '') + '|' + (o.age == null ? '' : o.age);
function grid(id, o = {}) { return draw(traits(id, o.age), o.colors); }
// Scaled up 4x so browsers that ignore image-rendering:pixelated still look crisp.
function url(id, o = {}) { const k = key(id, o); return cache[k] || (cache[k] = canvasOf(grid(id, o), 4).toDataURL()); }
const clubColors = clubId => clubId ? CLUB[hash('club:' + clubId) % CLUB.length] : null;
const img = (id, o = {}, cls = 'pf') => `<img class="${cls}" src="${url(id, o)}" alt="" width="32" height="32" style="image-rendering:pixelated">`;
return { grid, url, img, traits, clubColors, CLUB_KITS: CLUB, size: N };
})();
if (typeof module !== 'undefined') module.exports = PORTRAIT;
