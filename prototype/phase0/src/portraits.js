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
  ['#f8dccb', '#e3b8a2', '#fee9dd'], ['#f6d5bf', '#dfb29a', '#fde6d8'], ['#efc6a6', '#d3a183', '#f8dbc4'], ['#e8c39a', '#c9a074', '#f2d6b2'],
  ['#eec1a0', '#d29c7c', '#f8d6be'], ['#e2ad84', '#c18862', '#eec29f'], ['#d8a074', '#b67f55', '#e6b892'], ['#cc9066', '#a96f49', '#dda882'],
  ['#ad7249', '#8a5531', '#c28a62'], ['#9a6240', '#7a4a2c', '#b17b56'], ['#8d5836', '#6c3f23', '#a46e4a'], ['#6e4128', '#512d19', '#87553a'],
  ['#5e3723', '#452715', '#764a31'], ['#4f2e1c', '#3a2012', '#673f29'],
];
const LIP = s => [shade(s[1], -0.12), s[2]];
const HAIR = {
  black: ['#2a2129', '#171117', '#433743'], darkbrown: ['#45301f', '#2c1d12', '#63452f'], brown: ['#6e4729', '#4b2f1a', '#8f5f3a'],
  auburn: ['#8e3c20', '#61270f', '#b3552f'], ginger: ['#c9652b', '#94461a', '#e48a4c'], blonde: ['#d8b05a', '#a6823a', '#f0d68c'],
  platinum: ['#e6e0cf', '#bab39f', '#fffaf0'], grey: ['#9c9ca2', '#707077', '#c6c6cb'],
  lightbrown: ['#8a6440', '#664629', '#a9805a'], chestnut: ['#7a3a1e', '#55250f', '#9c5232'], strawberry: ['#d7895a', '#a96438', '#ecab7f'],
  ash: ['#b8a888', '#8c7e62', '#d6cbb0'], blueblack: ['#1c1d2c', '#0f101a', '#353852'], saltpepper: ['#6a686c', '#48464b', '#a9a8ad'],
  orange: ['#f08a2c', '#b8611a', '#ffb066'], green: ['#5fbf3a', '#3d8a22', '#93e06e'], lilac: ['#c9a6f0', '#9a78c4', '#e6d2ff'], mint: ['#8fe0c4', '#5fb096', '#c4f5e4'],
  pink: ['#e46aa5', '#b04479', '#f79bc7'], blue: ['#4a86f0', '#2f5cb8', '#7fb0ff'], teal: ['#2fb8a8', '#1f8077', '#6fe0d2'],
  purple: ['#8a5ad6', '#5f3aa3', '#b18cf0'], red: ['#d33a3f', '#962228', '#f2696d'], white: ['#ecebf2', '#b9b9cc', '#ffffff'],
};
const NATURAL = [['black', 24], ['blueblack', 8], ['darkbrown', 20], ['brown', 13], ['lightbrown', 8], ['chestnut', 6], ['auburn', 5], ['ginger', 4], ['strawberry', 3], ['blonde', 7], ['ash', 4], ['platinum', 2]];
const DYED = [['pink', 1], ['blue', 1], ['teal', 1], ['purple', 1], ['red', 1], ['white', 1], ['orange', 1], ['green', 1], ['lilac', 1], ['mint', 1]];
const TIPS = ['pink', 'blue', 'teal', 'purple', 'red', 'white', 'orange', 'green', 'lilac', 'blonde', 'platinum'];
const EYES = ['#2b1d16', '#3f2a1b', '#2d3d55', '#335a3e', '#5a4632', '#4f78a8', '#6b8a5a', '#6e6a74', '#7a5a2e'];
const WEAR = [['#2b3a55', '#1b2640', '#41557a'], ['#8a2f3a', '#5e1d26', '#b04656'], ['#2f6b4a', '#1f4a33', '#46916a'],
  ['#e0a83a', '#a8761f', '#f2c96b'], ['#e9edf4', '#b9c0cc', '#ffffff'], ['#14161c', '#0b0c10', '#2c3040'], ['#d33a6e', '#9a2450', '#f07aa0'], ['#3fa0d8', '#2a74a0', '#7cc8f0'], ['#3a3046', '#251e30', '#5a4a6e'], ['#d9d4c7', '#a8a294', '#f4f0e6'], ['#c8642a', '#93451a', '#e48a4c']];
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
  t.faceW = pick(R, [5.5, 6, 6, 6.5, 6.5, 7, 7.5]);
  t.faceH = pick(R, [7, 7.5, 7.5, 8]);
  t.jaw = pick(R, ['round', 'round', 'square', 'narrow', 'full']);
  t.ears = pick(R, [1, 1, 1, 1.5]);
  t.eye = pick(R, EYES);
  t.eyes = pick(R, ['dot', 'dot', 'wide', 'narrow', 'lash', 'sleepy', 'focus']);
  t.brow = pick(R, ['flat', 'flat', 'angry', 'raised', 'thick', 'arched', 'thin']);
  t.mouth = pick(R, ['neutral', 'smile', 'smile', 'grin', 'smirk', 'flat', 'open', 'frown', 'wide']);
  t.nose = pick(R, ['dot', 'dot', 'long', 'wide', 'button', 'hook']);
  const greyRoll = R(), dyeRoll = R(), dye = wpick(R, DYED), natural = wpick(R, NATURAL);
  const grey = a >= 33 + Math.floor(greyRoll * 10), dyed = !grey && dyeRoll < 0.13;
  t.hairCol = HAIR[grey ? (greyRoll < 0.5 ? 'grey' : 'saltpepper') : dyed ? dye : natural];
  t.beardCol = grey ? t.hairCol : HAIR[natural];   // dyed hair, natural beard
  t.hair = wpick(R, [['buzz', 6], ['short', 8], ['side', 7], ['curly', 6], ['afro', 5], ['long', 6], ['pony', 5], ['bun', 4],
    ['mohawk', 2], ['locs', 5], ['bob', 5], ['bald', 3], ['quiff', 5], ['spiky', 4], ['twists', 3],
    ['cornrows', 4], ['braids', 4], ['pigtails', 3], ['topknot', 3], ['mullet', 3], ['wavy', 5], ['slick', 4], ['sidecut', 3],
    ['fade', 5], ['messy', 4], ['bangs', 4], ['pixie', 3], ['manbun', 3], ['waves', 3], ['longcurly', 4]]);
  t.head = wpick(R, [[null, 60], ['beanie', 6], ['cap', 5], ['capback', 3], ['band', 5], ['hijab', 5], ['bandana', 4], ['visor', 3], ['hood', 4], ['turban', 3], ['durag', 3]]);
  if (t.head === 'hijab' || t.head === 'turban') t.hair = 'none';
  t.wear = pick(R, t.head === 'hijab' ? HIJAB : WEAR);
  const beard = wpick(R, [[null, 56], ['stubble', 12], ['mustache', 5], ['beard', 9], ['goatee', 7], ['chinstrap', 5], ['soulpatch', 3], ['fullbeard', 4]]);
  t.beard = a >= 19 && t.head !== 'hijab' ? beard : null;
  t.glasses = R() < 0.22 ? pick(R, ['round', 'square', 'shades', 'half', 'sport', 'thin']) : null;
  t.headset = R() < 0.2;
  t.earring = R() < 0.18;
  t.freckles = R() < 0.12;
  t.mark = R() < 0.1 ? pick(R, ['mole', 'bandage', 'scar', 'beauty']) : null;
  t.wrinkles = a >= 31 + Math.floor(R() * 8);
  t.free = pick(R, FREE);
  t.collar = pick(R, ['v', 'crew', 'hood', 'polo', 'zip']);
  t.kit = pick(R, ['stripes', 'stripes', 'sash', 'yoke', 'plain', 'pinstripe']);
  t.tips = R() < 0.07 ? HAIR[pick(R, TIPS)] : null;
  t.paint = R() < 0.06;
  t.nosering = R() < 0.06;
  t.slit = R() < 0.05;
  t.necklace = R() < 0.1;
  t.neckphones = !t.headset && R() < 0.07;
  t.tattoo = R() < 0.05;
  t.blush = R() < 0.1;
  t.tuft = [R(), R(), R(), R(), R(), R()].map(v => Math.floor(v * 4));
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
  const fw = t.faceW, cx = 15.5, cy = 13, ry = t.faceH;
  const isSkin = c => c === S || c === SD || c === SL;
  const onHead = (x, y) => inE(x, y, cx, cy, fw, ry);

  // back layers: long hair, ponytail, afro and hijab sit behind the head
  if (t.hair === 'long') { e(cx, 15, fw + 2.5, 10, HD); e(cx - 1, 13, fw + 1.5, 8, H); }
  if (t.hair === 'locs' || t.hair === 'twists') for (let x = 8; x <= 23; x += 2) { const len = 20 + ((x * 7) % 5); for (let y = 8; y <= len; y++) p(x, y, (y + x) % 4 === 0 ? HL : (x < 15 ? H : HD)); p(x + 1, len - 1, HD); }
  if (t.hair === 'pony') { e(24, 13, 2, 6, HD); e(23.5, 12, 1.5, 4, H); p(23, 7, t.wear[0]); p(24, 7, t.wear[0]); }
  if (t.hair === 'afro') { e(cx, 9, fw + 4, 8, H); for (let y = 2; y < 17; y++) for (let x = 5; x < 27; x++) if (g[y][x] === H && (x * 3 + y * 5) % 7 === 0) p(x, y, HL); else if (g[y][x] === H && x > 18 && (x + y) % 3 === 0) p(x, y, HD); }
  if (t.hair === 'braids') for (const [bx, c] of [[8, H], [23, HD]]) for (let y = 10; y < 27; y++) { p(bx, y, (y % 3 === 0) ? HL : c); p(bx + (bx < 15 ? 1 : -1), y, (y % 3 === 1) ? HD : c); if (y === 26) { p(bx, y, t.wear[0]); p(bx + (bx < 15 ? 1 : -1), y, t.wear[0]); } }
  if (t.hair === 'pigtails') { e(6.5, 11, 2, 3.5, H); e(25, 11, 2, 3.5, HD); p(6, 9, HL); p(8, 8, t.wear[0]); p(23, 8, t.wear[0]); }
  if (t.hair === 'mullet') { e(cx, 16, fw + 1.5, 7, HD, (x, y) => y >= 13); r(Math.floor(cx - fw) - 1, 16, 3, 6, H); }
  if (t.hair === 'wavy') { e(cx, 14, fw + 2, 7.5, HD); for (let y = 12; y < 23; y++) { const w = (y % 3 === 0) ? 1 : 0; p(cx - fw - 2 - w, y, H); p(cx + fw + 2 + w, y, HD); } }
  if (t.hair === 'longcurly') { e(cx, 14, fw + 3.5, 10, H); for (let y = 4; y < 26; y++) for (let x = 3; x < 29; x++) if (g[y][x] === H) { if ((x * 5 + y * 3) % 6 === 0) p(x, y, HL); else if ((x + 2 * y) % 4 === 0 || x > 20) p(x, y, HD); } }
  if (t.hair === 'manbun') { e(24, 6, 2, 2, H); p(24, 5, HL); }
  if (t.head === 'hood') { e(cx, 12, fw + 3, 10, JD); e(cx, 12, fw + 2, 9, J); for (let y = 0; y < 24; y++) for (let x = 19; x < 30; x++) if (g[y][x] === J) p(x, y, JD); }
  if (t.head === 'durag') { r(21, 10, 3, 10, WD); r(22, 18, 2, 4, W); }
  if (t.head === 'hijab') { e(cx, 12.5, fw + 2.5, 10, W); e(cx, 22, fw + 4, 4, W); for (let y = 4; y < 28; y++) for (let x = 20; x < 28; x++) if (g[y][x] === W) p(x, y, WD); e(cx - 3, 7, 3, 2, WL); }

  // shoulders and jersey
  e(cx, 31, 12, 7, J);
  for (let y = 24; y < N; y++) for (let x = 20; x < N; x++) if (g[y][x] === J) p(x, y, JD);
  for (let y = 24; y < N; y++) for (let x = 4; x < 10; x++) if (g[y][x] === J && (x - 4) + (y - 24) < 7) p(x, y, JL);
  // shoulder stripes in the second colour
  const onJ = (x, y) => g[y][x] === J || g[y][x] === JD || g[y][x] === JL;
  if (t.kit === 'stripes') for (const [sx, dir] of [[8, -1], [23, 1]]) for (let k = 0; k < 6; k++) p(sx + dir * Math.floor(k / 2), 25 + k, J2);
  if (t.kit === 'sash') for (let y = 24; y < N; y++) for (let x = 0; x < N; x++) if (onJ(x, y) && Math.abs((x - 6) - (y - 24) * 1.6) < 1.5) p(x, y, J2);
  if (t.kit === 'yoke') for (let y = 24; y < 28; y++) for (let x = 0; x < N; x++) if (onJ(x, y) && (y < 26 || x < 9 || x > 22)) p(x, y, y === 27 || (x > 22) ? shade(J2, -0.2) : J2);
  if (t.kit === 'pinstripe') for (let y = 25; y < N; y++) for (let x = 5; x < 27; x += 3) if (onJ(x, y)) p(x, y, mix(g[y][x], J2, 0.45));
  // neck
  r(13, 19, 6, 6, SD); r(13, 19, 3, 5, S);
  if (t.collar === 'v') { for (let k = 0; k < 4; k++) { p(12 + k, 23 + k, J2); p(19 - k, 23 + k, J2); } for (let k = 0; k < 3; k++) r(13 + k, 24 + k, 6 - 2 * k, 1, SD); }
  else if (t.collar === 'crew') { r(12, 23, 8, 1, J2); r(11, 24, 10, 1, J2); }
  else if (t.collar === 'polo') { r(12, 23, 8, 1, J2); for (let k = 0; k < 3; k++) { p(12 + k, 24 + k, J2); p(19 - k, 24 + k, J2); } r(13, 24, 6, 1, SD); r(15, 25, 2, 3, J); p(15, 26, J2); }
  else if (t.collar === 'zip') { r(12, 23, 8, 1, JD); r(13, 22, 6, 1, J); for (let y = 23; y < N; y++) p(15, y, '#c9ced6'); p(16, 25, '#c9ced6'); p(16, 26, '#8a93a0'); }
  else { e(cx, 24.5, 6, 2, JD); r(13, 24, 6, 1, J2); p(14, 26, J2); p(17, 26, J2); p(14, 27, J2); p(17, 27, J2); }
  if (t.necklace) for (let x = 12; x <= 19; x++) p(x, 22 + (x > 13 && x < 18 ? 1 : 0), (x % 2) ? '#ffd25a' : '#c9a032');
  if (t.tattoo) { p(13, 21, '#2a3a5a'); p(14, 20, '#2a3a5a'); p(14, 22, '#2a3a5a'); p(13, 22, '#2a3a5a'); }
  if (t.neckphones) { const K = '#5a6274'; for (let x = 10; x <= 21; x++) p(x, 23 + ((x > 11 && x < 20) ? 1 : 0), K); r(9, 21, 3, 3, K); r(20, 21, 3, 3, K); p(10, 22, '#8a94a8'); p(21, 22, '#8a94a8'); }
  if (t.hair === 'long') { r(8, 20, 3, 7, H); r(21, 20, 3, 7, HD); }
  if (t.head === 'hijab') e(cx, 22, fw + 1, 3, W, (x, y) => y >= 21);
  if (t.head === 'hood') { e(cx, 24, fw + 2, 2.5, JD, (x, y) => y >= 23); p(13, 25, J2); p(18, 25, J2); p(13, 26, J2); p(18, 26, J2); }

  // head
  if (t.head !== 'hijab' && t.head !== 'hood') { e(cx - fw - 0.3, 14, t.ears, 1.5, S); e(cx + fw + 0.3, 14, t.ears, 1.5, SD); p(cx - fw - 0.3, 14, SD); }
  e(cx, cy, fw, ry, S);
  if (t.jaw === 'square') { r(Math.ceil(cx - fw + 1), 18, Math.floor(fw * 2 - 1), 2, S); }
  if (t.jaw === 'full') { e(cx, 16, fw + 0.5, 3.5, S, (x, y) => y >= 15); }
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
  else if (t.eyes === 'sleepy') { r(lx - 1, ey, 3, 1, SD); r(rx, ey, 3, 1, SD); r(lx, ey + 1, 2, 1, OL); r(rx, ey + 1, 2, 1, OL); p(lx + 1, ey + 1, t.eye); p(rx, ey + 1, t.eye); }
  else if (t.eyes === 'focus') { r(lx - 1, ey, 3, 1, OL); r(rx, ey, 3, 1, OL); p(lx, ey + 1, '#e9e2d6'); p(lx + 1, ey + 1, t.eye); p(rx, ey + 1, t.eye); p(rx + 1, ey + 1, '#e9e2d6'); }
  else { r(lx, ey, 1, 2, OL); r(rx + 1, ey, 1, 2, OL); p(lx - 1, ey, OL); p(rx + 2, ey, OL); p(lx + 1, ey + 1, t.eye); p(rx, ey + 1, t.eye); }
  if (SKIN.indexOf(t.skin) >= 8 && ['dot', 'lash'].includes(t.eyes)) { p(lx + 1, ey + 1, '#e9e2d6'); p(rx, ey + 1, '#e9e2d6'); p(lx + 1, ey, t.eye); p(rx, ey, t.eye); }
  const B = t.head === 'hijab' ? HD : (t.hairCol === HAIR.platinum || t.hairCol === HAIR.white ? HD : HD);
  if (t.brow === 'flat') { r(lx - 1, ey - 2, 3, 1, B); r(rx, ey - 2, 3, 1, B); }
  else if (t.brow === 'angry') { p(lx - 1, ey - 3, B); r(lx, ey - 2, 2, 1, B); r(rx, ey - 2, 2, 1, B); p(rx + 2, ey - 3, B); }
  else if (t.brow === 'raised') { r(lx - 1, ey - 2, 1, 1, B); r(lx, ey - 3, 2, 1, B); r(rx, ey - 3, 2, 1, B); r(rx + 2, ey - 2, 1, 1, B); }
  else if (t.brow === 'arched') { p(lx - 1, ey - 2, B); r(lx, ey - 3, 2, 1, B); r(rx, ey - 3, 2, 1, B); p(rx + 2, ey - 2, B); }
  else if (t.brow === 'thin') { r(lx, ey - 2, 2, 1, mix(B, S, 0.35)); r(rx, ey - 2, 2, 1, mix(B, S, 0.35)); }
  else { r(lx - 1, ey - 2, 3, 2, B); r(rx, ey - 2, 3, 2, B); }
  if (t.slit) { p(rx + 1, ey - 2, S); p(rx + 1, ey - 3, S); }
  if (t.nose === 'dot') p(16, 16, SD); else if (t.nose === 'long') { p(16, 15, SD); p(16, 16, SD); p(15, 17, SD); }
  else if (t.nose === 'button') { p(15, 16, SD); p(16, 16, SD); p(15, 15, SL); }
  else if (t.nose === 'hook') { p(16, 14, SD); p(17, 15, SD); p(17, 16, SD); p(16, 16, SD); }
  else { r(15, 16, 3, 1, SD); p(14, 16, SL); }
  if (t.nosering) p(t.nose === 'wide' ? 14 : 15, 17, '#e6e9ef');
  const [LD, LL] = LIP(t.skin);
  if (t.mouth === 'neutral') { r(14, 18, 4, 1, LD); }
  else if (t.mouth === 'smile') { r(14, 18, 4, 1, LD); p(13, 17, LD); p(18, 17, LD); }
  else if (t.mouth === 'grin') { r(14, 18, 4, 1, '#f4f1ea'); p(13, 17, LD); p(18, 17, LD); r(14, 19, 4, 1, LD); }
  else if (t.mouth === 'smirk') { r(14, 18, 4, 1, LD); p(18, 17, LD); }
  else if (t.mouth === 'open') { r(15, 18, 2, 2, '#3a1820'); p(14, 18, LD); p(17, 18, LD); r(15, 20, 2, 1, LD); }
  else if (t.mouth === 'frown') { r(14, 18, 4, 1, LD); p(13, 19, LD); p(18, 19, LD); }
  else if (t.mouth === 'wide') { r(13, 18, 6, 1, LD); r(14, 19, 4, 1, LL); p(12, 17, LD); p(19, 17, LD); }
  else { r(14, 18, 3, 1, LD); r(14, 19, 3, 1, LL); }
  if (t.blush) { const BL = mix(S, '#e0606a', 0.35); p(11, 16, BL); p(12, 16, BL); p(19, 16, BL); p(20, 16, BL); }
  if (t.paint) { const PC = colors ? J : '#55d38a', PC2 = colors ? J2 : '#e9edf4'; r(lx - 1, ey + 3, 3, 1, PC); r(rx, ey + 3, 3, 1, PC); p(lx, ey + 4, PC2); p(rx + 1, ey + 4, PC2); }
  if (t.freckles) for (const [x, y] of [[11, 16], [13, 16], [12, 17], [19, 16], [20, 17], [18, 16]]) p(x, y, SD);
  if (t.wrinkles) { p(lx - 1, ey + 3, SD); p(rx + 2, ey + 3, SD); p(13, 19, SD); p(18, 19, SD); }
  if (t.mark === 'mole') p(19, 18, shade(t.skin[1], -0.35));
  if (t.mark === 'bandage') { r(19, 15, 3, 2, '#f0e2c4'); p(20, 15, '#d8c59e'); }
  if (t.mark === 'beauty') p(12, 18, shade(t.skin[1], -0.4));
  if (t.mark === 'scar') { p(20, 11, LD); p(20, 12, LD); p(19, 13, LD); }

  // facial hair
  const [BH, BHD, BHL] = t.beardCol;
  if (t.beard === 'stubble') { const ST = mix(S, BH, 0.35), STD = mix(SD, BH, 0.35); for (let y = 16; y < 22; y++) for (let x = 9; x < 23; x++) if ((g[y][x] === S || g[y][x] === SD || g[y][x] === SL) && (y > 18 || x < 12 || x > 19)) p(x, y, g[y][x] === SD ? STD : ST); }
  if (t.beard === 'mustache') { r(13, 17, 6, 1, BH); p(13, 18, BH); p(18, 18, BH); }
  if (t.beard === 'beard') { for (let y = 15; y < 23; y++) for (let x = 8; x < 24; x++) if ((g[y][x] === S || g[y][x] === SD || g[y][x] === SL) && (y >= 18 || x <= 10 || x >= 21)) p(x, y, x > 17 ? BHD : BH); r(13, 17, 6, 1, BH); r(14, 18, 4, 1, LD); p(12, 20, BHL); }
  if (t.beard === 'chinstrap') { for (let y = 10; y < 23; y++) for (let x = 8; x < 24; x++) if (isSkin(g[y][x]) && y > 12 && onHead(x, y) && !inE(x, y, cx, cy, fw - 1, ry - 1)) p(x, y, x > 17 ? BHD : BH); }
  if (t.beard === 'soulpatch') { r(15, 20, 2, 1, BH); }
  if (t.beard === 'fullbeard') { for (let y = 14; y < 25; y++) for (let x = 7; x < 25; x++) if ((isSkin(g[y][x]) && (y >= 17 || x <= 10 || x >= 21)) || (y >= 21 && y <= 23 && x >= 11 && x <= 20)) p(x, y, (x * 3 + y) % 5 === 0 ? BHL : x > 17 ? BHD : BH); r(13, 17, 6, 1, BH); r(14, 18, 4, 1, LD); }
  if (t.beard === 'goatee') { r(14, 17, 4, 1, BH); r(14, 19, 4, 3, BH); p(15, 21, BHD); p(16, 21, BHD); r(14, 18, 4, 1, LD); }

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
    case 'cornrows': cap(8); for (let x = 10; x <= 21; x += 2) for (let y = 3; y <= 8; y++) if (g[y][x] === H || g[y][x] === HD) p(x, y, mix(SD, H, 0.3)); burns(11); break;
    case 'braids': cap(8); r(15, 3, 1, 6, mix(SD, H, 0.3)); burns(13); r(cx - fw - 0.5, 9, 1, 5, H); r(cx + fw, 9, 1, 5, HD); break;
    case 'pigtails': cap(9); r(15, 3, 1, 6, HD); r(9, 9, 5, 1, H); r(18, 9, 4, 1, HD); break;
    case 'topknot': cap(8, (x, y) => y < 6 || ((x + y) % 2 === 0)); e(cx, 2, 2, 1.5, H); p(15, 1, HL); r(14, 4, 4, 1, t.wear[0]); break;
    case 'mullet': cap(8); burns(12); r(10, 9, 3, 1, H); p(18, 9, HD); for (let x = 10; x < 22; x += 3) p(x, 5, HL); break;
    case 'wavy': cap(9); r(9, 9, 4, 1, H); r(18, 9, 4, 2, HD); burns(16); p(11, 5, HL); p(14, 4, HL); p(17, 5, HL); break;
    case 'slick': cap(7); for (let x = 10; x < 21; x += 3) { p(x, 5, HL); p(x + 1, 4, HL); } burns(10); break;
    case 'sidecut': cap(8, (x, y) => x <= 17 || y < 5 || (x + y) % 2 === 0); r(9, 9, 7, 2, H); r(9, 11, 3, 1, H); p(12, 5, HL); p(13, 4, HL); break;
    case 'fade': cap(7); { const FD = mix(S, H, 0.5); for (let y = 8; y <= 12; y++) { p(cx - fw, y, FD); p(cx + fw, y, mix(SD, H, 0.5)); } for (let x = 9; x < 23; x++) if (isSkin(g[8][x]) && !onHead(x, 7)) p(x, 8, FD); } p(12, 5, HL); break;
    case 'messy': cap(8); for (let i = 0; i < 6; i++) { const x = 9 + i * 2.5, h = 1 + t.tuft[i]; for (let k = 0; k < h; k++) p(x + (i % 2 ? k % 2 : -(k % 2)), 4 - k, x > 17 ? HD : H); } r(10, 9, 2, 1, H); p(14, 9, H); p(19, 9, HD); burns(11); break;
    case 'bangs': cap(10); r(Math.floor(cx - fw), 9, Math.ceil(fw * 2 + 1), 2, H); for (let x = 10; x < 22; x += 2) p(x, 11, x > 17 ? HD : H); r(cx - fw - 1, 9, 2, 8, H); r(cx + fw, 9, 2, 8, HD); shine(); break;
    case 'pixie': cap(8); for (let k = 0; k < 8; k++) p(10 + k, 9 + Math.floor(k / 3), k > 5 ? HD : H); r(10, 9, 5, 1, H); burns(11); shine(); break;
    case 'manbun': cap(7); for (let x = 10; x < 21; x += 3) p(x, 5, HL); burns(10); break;
    case 'waves': cap(7); for (let y = 3; y <= 7; y += 2) for (let x = 0; x < N; x++) if (g[y][x] === H || g[y][x] === HD) p(x, y, (x + y) % 4 < 2 ? HL : g[y][x]); burns(11); break;
    case 'longcurly': cap(9); for (let x = 9; x <= 22; x += 2) e(x, 4 + (x % 2), 1.5, 1.5, x > 17 ? HD : H); r(9, 9, 3, 2, H); r(19, 9, 3, 2, HD); burns(18); p(12, 3, HL); p(16, 3, HL); break;
    case 'spiky': cap(8); for (const [x, h] of [[10, 3], [13, 5], [16, 6], [19, 4], [22, 2]]) for (let k = 0; k < h; k++) { p(x - 1 + Math.floor(k / 2), 6 - k, x > 17 ? HD : H); p(x + Math.floor(k / 2), 6 - k, x > 17 ? HD : H); } burns(11); p(13, 5, HL); break;
  }

  // headwear
  if (t.head === 'beanie') { cap(8); e(cx, 6, fw + 1, 4, W, (x, y) => y <= 7); r(Math.floor(cx - fw - 1), 7, Math.ceil(fw * 2 + 3), 2, WD); for (let x = 10; x < 22; x += 2) p(x, 4, WL); e(cx, 1.5, 1.5, 1.5, WL); }
  if (t.head === 'cap') { e(cx, 7, fw + 1, 4, W, (x, y) => y <= 8); r(Math.floor(cx - fw - 1), 8, 4, 1, WD); r(Math.floor(cx - fw - 4), 8, 6, 2, WD); p(15, 3, WL); p(16, 3, WL); r(13, 5, 2, 2, WL); }
  if (t.head === 'capback') { e(cx, 7, fw + 1, 4, W, (x, y) => y <= 8); r(Math.floor(cx + fw) - 1, 7, 3, 2, WD); r(13, 7, 5, 1, WD); r(14, 6, 3, 1, H); p(15, 3, WL); p(16, 3, WL); }
  if (t.head === 'bandana') { e(cx, 7, fw + 1, 3.5, W, (x, y) => y <= 8); for (let y = 3; y < 9; y++) for (let x = 8; x < 24; x++) if (g[y][x] === W && (x * 2 + y * 3) % 5 === 0) p(x, y, WL); r(Math.floor(cx - fw - 1), 8, Math.ceil(fw * 2 + 3), 1, WD); r(23, 9, 2, 2, W); p(25, 11, WD); p(24, 12, WD); }
  if (t.head === 'visor') { r(Math.floor(cx - fw), 7, Math.ceil(fw * 2 + 1), 2, W); r(Math.floor(cx - fw) - 3, 8, 7, 2, WD); r(Math.floor(cx - fw) - 3, 8, 7, 1, WL); }
  if (t.head === 'hood') { for (let y = 2; y < 10; y++) for (let x = 0; x < N; x++) if (g[y][x] && !inE(x, y, cx, cy + 1.5, fw - 0.5, ry - 0.5)) p(x, y, x > 18 ? JD : J); for (let y = 9; y < 21; y++) { p(cx - fw - 1, y, J); p(cx + fw + 1, y, JD); } }
  if (t.head === 'turban') { const TW = t.wear; e(cx, 6, fw + 2, 5, TW[0], (x, y) => y <= 9); for (let k = 0; k < 4; k++) for (let x = 8; x < 24; x++) { const y = 2 + k * 2 + Math.floor((x - 8) / 5); if (g[y] && g[y][x] === TW[0]) p(x, y, k % 2 ? TW[1] : TW[2]); } for (let y = 3; y < 10; y++) for (let x = 19; x < 26; x++) if (g[y][x] === TW[0]) p(x, y, TW[1]); burns(12); r(Math.floor(cx - fw), 9, 2, 1, H); }
  if (t.head === 'durag') { e(cx, 7, fw + 1, 4, W, (x, y) => y <= 9); r(Math.floor(cx - fw), 9, Math.ceil(fw * 2 + 1), 1, WD); for (let x = 10; x < 22; x += 3) p(x, 5, WL); }
  if (t.head === 'band') { r(Math.floor(cx - fw), 8, Math.ceil(fw * 2 + 1), 2, W); r(Math.floor(cx - fw), 8, Math.ceil(fw * 2 + 1), 1, WL); }
  if (t.head === 'hijab') { for (let y = 3; y < 10; y++) for (let x = 0; x < N; x++) if (g[y][x] === S || g[y][x] === SD || g[y][x] === SL || (g[y][x] && y < 9 && inE(x, y, cx, cy, fw + 1, ry + 1))) p(x, y, x > 18 ? WD : W);
    for (let y = 9; y < 21; y++) { p(cx - fw, y, W); p(cx + fw, y, WD); } r(10, 9, 12, 1, WL); }

  // accessories
  if (t.glasses) {
    const F = t.glasses === 'shades' ? '#15121c' : '#1f1b24', L = t.glasses === 'shades' ? '#2a3550' : null;
    if (t.glasses === 'half') { for (const x0 of [lx - 1, rx - 1]) { r(x0, ey - 1, 4, 1, F); p(x0, ey, F); p(x0 + 3, ey, F); } }
    else if (t.glasses === 'thin') { const G = '#c9a032'; for (const x0 of [lx - 1, rx - 1]) { r(x0 + 1, ey - 1, 2, 1, G); r(x0 + 1, ey + 2, 2, 1, G); r(x0, ey, 1, 2, G); r(x0 + 3, ey, 1, 2, G); } }
    else if (t.glasses === 'sport') { r(lx - 2, ey - 1, rx - lx + 5, 3, '#20283a'); r(lx - 1, ey - 1, rx - lx + 3, 1, colors ? J : '#3fd0ff'); p(lx, ey, '#8fb0e0'); p(rx, ey, '#8fb0e0'); }
    else if (t.glasses === 'round') { for (const x0 of [lx - 1, rx - 1]) { r(x0 + 1, ey - 1, 2, 1, F); r(x0 + 1, ey + 2, 2, 1, F); r(x0, ey, 1, 2, F); r(x0 + 3, ey, 1, 2, F); } }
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

  // dyed tips on the top of the hair
  if (t.tips) { const hair = new Map([[H, t.tips[0]], [HD, t.tips[1]], [HL, t.tips[2]]]); for (let y = 0; y < N; y++) { let n = 0; for (let x = 0; x < N; x++) if (hair.has(g[y][x])) { n++; } if (!n) continue; for (let x = 0; x < N; x++) if (hair.has(g[y][x]) && y <= 5) g[y][x] = hair.get(g[y][x]); } }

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
return { grid, url, img, traits, clubColors, CLUB_KITS: CLUB, SKIN_TONES: SKIN.length, size: N };
})();
if (typeof module !== 'undefined') module.exports = PORTRAIT;
