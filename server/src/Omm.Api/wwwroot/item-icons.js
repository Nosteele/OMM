// Built by server/build-match.js from prototype/phase0/src/item-icons.js. Do not edit.
// Pixel-art item icons (16x16), drawn in code with the same outline and palette as the champion sprites (sprites.js).
// ITEMICON.grid(id) is a 16x16 array of colours (no DOM). In the browser, .canvas(id) and .url(id) give a canvas
// and a PNG data URL (for <img> tags; draw them with image-rendering: pixelated).
const ITEMICON = (() => {
const OL = '#120c1e';
function mk(fn, n = 16) {
  const g = [...Array(n)].map(() => Array(n).fill(null));
  const p = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < n && y >= 0 && y < n) g[y][x] = c; };
  const r = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) p(x + i, y + j, c); };
  const e = (cx, cy, rx, ry, c) => { for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) { const dx = (x - cx) / (rx + .5), dy = (y - cy) / (ry + .5); if (dx * dx + dy * dy <= 1) p(x, y, c); } };
  const l = (x0, y0, x1, y1, c) => { const k = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let i = 0; i <= k; i++) p(x0 + (x1 - x0) * i / k, y0 + (y1 - y0) * i / k, c); };
  fn({ p, r, e, l });
  const out = g.map(row => row.slice());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!g[y][x]) {
    if ((g[y - 1] && g[y - 1][x]) || (g[y + 1] && g[y + 1][x]) || g[y][x - 1] || g[y][x + 1]) out[y][x] = OL;
  }
  return out;
}
// Shared palette (matches sprites.js).
const ST = '#cfd6df', STD = '#8a93a0', STL = '#ffffff', GO = '#ffd25a', GOD = '#d8a73b', WD = '#7a512b', WDD = '#5e3b1a';
const DRAW = {
  shortblade: ({ p, r, e, l }) => {
    l(6, 9, 12, 3, ST); l(7, 9, 13, 3, STD); l(6, 8, 12, 2, STL); p(13, 2, STL);
    l(3, 7, 7, 11, GOD); p(5, 9, GO);
    l(2, 12, 4, 10, WD); l(3, 12, 4, 11, WDD); p(1, 13, GO);
  },
  acorn: ({ p, r, e, l }) => {
    e(7.5, 10, 4, 4, '#b02a44'); e(6.5, 9.5, 2.5, 2.5, '#d8405a'); p(5, 9, '#ff8a9a'); p(6, 8, '#ff8a9a'); p(8, 14, '#7a1a30'); p(9, 13, '#7a1a30');
    e(7.5, 5, 5, 2.2, '#8a5a2b'); r(3, 6, 10, 1, WDD); for (let x = 4; x <= 11; x += 2) { p(x, 4, '#a8743a'); p(x + 1, 5, '#a8743a'); }
    r(7, 1, 2, 2, WDD); p(9, 1, '#48c07a'); p(10, 0, '#48c07a');
  },
  pebble: ({ p, r, e, l }) => {
    e(7.5, 9, 5.5, 4.5, '#3a4290'); e(7, 8.5, 4, 3, '#4f5bc0'); e(6, 7.5, 1.6, 1.2, '#8fa8ff'); p(5, 7, '#e0f0ff');
    p(9, 9, '#9ff3ff'); p(10, 10, '#9ff3ff'); p(8, 10, '#9ff3ff'); p(10, 8, '#9ff3ff');
    p(1, 4, '#9ff3ff'); p(14, 3, '#9ff3ff'); p(13, 13, '#8fa8ff'); p(2, 13, '#8fa8ff'); p(7, 2, '#e0f0ff');
  },
  vest: ({ p, r, e, l }) => {
    r(3, 3, 10, 11, '#4f78a8'); r(6, 3, 4, 3, null);
    for (let y = 3; y < 6; y++) { p(6 + (y - 3), y, '#4f78a8'); p(9 - (y - 3), y, '#4f78a8'); }
    r(7, 3, 2, 2, null); p(7, 5, null); p(8, 5, null);
    r(2, 4, 2, 5, '#3a5f8a'); r(12, 4, 2, 5, '#3a5f8a');
    for (let y = 7; y <= 12; y += 2) r(4, y, 8, 1, '#3a5f8a');
    for (let x = 5; x <= 10; x += 3) for (let y = 6; y <= 13; y++) if ((x + y) % 2) p(x, y, '#7aa2cf');
    l(8, 6, 8, 13, GOD); p(8, 8, GO); p(8, 11, GO);
  },
  feather: ({ p, r, e, l }) => {
    for (let i = 1; i <= 10; i++) {
      const cx = 3 + i, cy = 12 - i, w = Math.round(Math.sin(i / 10.5 * Math.PI) * 3.2);
      for (let k = 1; k <= w; k++) { p(cx - k, cy - k, '#7ee0a5'); p(cx - k + 1, cy - k, '#7ee0a5'); p(cx + k, cy + k, '#2f8a58'); p(cx + k - 1, cy + k, '#48c07a'); }
    }
    p(6, 5, null); p(5, 5, null); p(10, 11, null); p(11, 11, null);
    l(2, 13, 13, 2, '#ece6d4'); p(1, 14, '#a58b6b'); p(0, 15, '#a58b6b');
    p(14, 4, '#ffffff'); p(15, 6, '#ffffff'); p(13, 7, '#9ff3ff');
  },
  sandals: ({ p, r, e, l }) => {
    e(8, 8, 3.6, 6.6, '#7a512b'); e(8, 8, 2.6, 5.6, '#c79a5a'); e(8, 3.5, 1.5, 1.2, '#d8b07a');
    l(4, 5, 12, 7, '#8a3f22'); l(4, 6, 12, 8, '#8a3f22'); l(4, 11, 12, 10, '#8a3f22'); l(4, 12, 12, 11, '#b8643a');
    p(8, 6, GO); p(8, 11, GOD); p(6, 9, '#a8743a'); p(10, 3, '#a8743a');
  },
  galeboots: ({ p, r, e, l }) => {
    r(5, 3, 5, 7, '#2f8a58'); r(5, 10, 8, 3, '#2f8a58'); r(5, 13, 9, 1, '#1f5c3b'); r(5, 3, 5, 1, '#7ee0a5');
    r(6, 4, 1, 8, '#48c07a'); r(9, 10, 3, 1, '#48c07a');
    l(4, 5, 0, 2, '#ece6d4'); l(4, 7, 0, 5, '#ece6d4'); l(4, 9, 1, 8, '#ece6d4'); p(1, 3, '#ffffff');
    p(13, 8, '#9ff3ff'); p(14, 6, '#9ff3ff'); p(15, 9, '#9ff3ff');
  },
  ironshod: ({ p, r, e, l }) => {
    r(4, 2, 6, 8, STD); r(4, 10, 9, 3, STD); r(3, 13, 11, 1, '#454c5a'); r(4, 2, 6, 1, ST);
    r(4, 5, 6, 1, '#6b7380'); r(4, 8, 6, 1, '#6b7380'); r(10, 10, 1, 3, '#6b7380');
    p(5, 3, STL); p(5, 6, ST); p(11, 11, ST); p(6, 11, GOD); p(8, 11, GOD);
    r(2, 13, 1, 1, '#454c5a'); r(14, 13, 1, 1, '#454c5a');
  },
  bastion: ({ p, r, e, l }) => {
    for (let y = 1; y <= 14; y++) { const w = y < 9 ? 6 : Math.max(1, 6 - (y - 8)); r(8 - w, y, w * 2, 1, STD); }
    for (let y = 2; y <= 12; y++) { const w = y < 9 ? 5 : Math.max(0, 5 - (y - 8)); if (w) r(8 - w, y, w * 2, 1, '#6b7380'); }
    r(3, 2, 10, 1, ST); l(2, 1, 2, 8, ST);
    l(8, 4, 8, 11, GO); r(6, 5, 5, 1, GO); p(7, 4, GOD); p(9, 4, GOD);
    l(5, 9, 8, 12, GO); l(11, 9, 8, 12, GO); p(4, 8, GO); p(12, 8, GO);
  },
  cleaver: ({ p, r, e, l }) => {
    r(5, 2, 9, 7, ST); r(5, 2, 9, 1, STL); r(5, 8, 9, 1, STD); r(13, 2, 1, 7, STL); p(6, 4, '#454c5a');
    l(5, 9, 2, 14, WD); l(6, 9, 3, 14, WDD); p(1, 15, GOD);
    l(9, 9, 9, 10, '#454c5a'); r(8, 11, 3, 3, '#ffb12e'); p(9, 12, '#fff3b0'); r(8, 14, 3, 1, '#454c5a'); r(8, 10, 3, 1, '#454c5a');
  },
  dirk: ({ p, r, e, l }) => {
    r(7, 1, 2, 9, '#4a3a78'); p(7, 0, '#6b4fa0'); p(8, 0, '#4a3a78'); l(7, 2, 7, 8, '#8a6fd0'); p(7, 3, '#e6dcff'); p(7, 6, '#c9b6ff');
    r(4, 10, 8, 1, '#3a3046'); p(4, 9, '#3a3046'); p(11, 9, '#3a3046'); p(5, 10, '#a58bd0'); p(10, 10, '#a58bd0');
    r(7, 11, 2, 3, '#251e30'); p(7, 12, '#4a3e5a');
    e(8, 14.5, 1.2, 0.8, '#e9d8a6'); p(9, 14, '#fff3b0');
  },
  codex: ({ p, r, e, l }) => {
    r(3, 2, 10, 11, '#2c3270'); r(3, 2, 2, 11, '#1a1d45'); r(4, 13, 9, 1, '#ece6d4'); r(13, 3, 1, 10, '#ece6d4'); r(5, 2, 8, 1, '#4752a0');
    e(9, 7.5, 2.2, 2.2, '#11142c'); p(10, 6, '#4f5bc0'); p(8, 10, '#11142c'); p(7, 11, '#11142c'); p(11, 10, '#11142c');
    r(5, 4, 1, 1, GOD); r(5, 11, 1, 1, GOD); p(12, 3, GOD); p(12, 12, GOD);
    p(9, 13, '#9ff3ff'); p(9, 14, '#3a4290'); p(9, 15, '#3a4290');
  },
  bow: ({ p, r, e, l }) => {
    const B = '#b8643a', BD = '#7a3f22';
    for (let y = 1; y <= 14; y++) { const x = 4 + Math.round(Math.sin((y - 1) / 13 * Math.PI) * 5); p(x, y, B); p(x - 1, y, BD); }
    l(3, 1, 3, 14, '#ece6d4');
    e(9, 7.5, 2.3, 2.3, GOD); p(9, 7, '#7a512b'); p(9, 8, '#7a512b'); p(12, 7, GOD); p(9, 4, GOD); p(9, 11, GOD); p(11, 5, GO); p(11, 10, GOD);
    p(3, 0, '#454c5a'); p(3, 15, '#454c5a');
  },
  censer: ({ p, r, e, l }) => {
    l(8, 0, 8, 3, '#6b7380'); p(7, 1, '#6b7380'); p(9, 2, '#6b7380');
    e(8, 9.5, 5, 4.5, '#f4b322'); e(7, 8.5, 2.5, 2, '#ffd25a'); p(6, 7, '#fff3b0');
    r(3, 9, 11, 1, '#a0661a'); r(3, 11, 11, 1, '#a0661a'); r(6, 4, 5, 1, '#a0661a'); r(7, 14, 3, 1, '#a0661a');
    p(1, 3, '#fff3b0'); p(2, 4, '#ece6d4'); p(13, 2, '#fff3b0'); p(14, 4, '#ece6d4'); p(12, 6, OL);
  },
  heart: ({ p, r, e, l }) => {
    e(5, 5.5, 3.5, 3.5, '#9a3340'); e(11, 5.5, 3.5, 3.5, '#9a3340');
    for (let y = 6; y <= 14; y++) { const w = Math.max(0, 8 - (y - 6)); if (w) r(8 - w, y, w * 2, 1, '#9a3340'); }
    e(4.5, 4.5, 1.5, 1.2, '#d8566a'); p(4, 4, '#ff8a9a');
    l(8, 3, 7, 6, '#6e5a44'); l(7, 6, 9, 9, '#6e5a44'); l(9, 9, 8, 12, '#6e5a44'); l(11, 7, 13, 6, '#6e5a44');
    p(5, 10, '#a58b6b'); p(11, 11, '#a58b6b'); p(12, 4, '#a58b6b');
  },
  orb: ({ p, r, e, l }) => {
    e(8, 7.5, 6, 6, '#1c2350'); e(7.5, 7, 4.5, 4.5, '#2c3270');
    p(5, 5, '#ffe07a'); p(10, 4, '#fff3b0'); p(9, 9, '#ffe07a'); p(6, 10, '#fff3b0'); p(11, 8, '#ffffff'); p(7, 7, '#ffffff');
    l(3, 4, 5, 2, '#8fa8ff'); p(4, 3, '#e0f0ff');
    r(5, 14, 6, 1, GOD); r(6, 15, 4, 1, '#a0661a');
  },
  tempest: ({ p, r, e, l }) => {
    const B = '#2f6f73', BL = '#4f9a95';
    for (let y = 1; y <= 14; y++) { const x = 11 - Math.round(Math.sin((y - 1) / 13 * Math.PI) * 5); p(x, y, BL); p(x + 1, y, B); }
    l(12, 1, 12, 14, '#ece6d4');
    l(9, 2, 5, 7, '#9ff3ff'); l(5, 7, 9, 8, '#9ff3ff'); l(9, 8, 4, 14, '#9ff3ff'); p(8, 3, '#ffffff'); p(6, 7, '#ffffff'); p(6, 12, '#ffffff');
  },
  ember: ({ p, r, e, l }) => {
    for (let i = 0; i < 10; i++) { const x = 3 + i, y = 12 - i - Math.round(Math.sin(i / 9 * Math.PI) * 1.5); p(x, y, '#e2622d'); p(x, y + 1, '#b8424a'); if (i > 2) p(x, y - 1, '#ffb347'); }
    p(13, 1, '#fff3b0'); p(14, 0, '#ffd25a'); p(12, 0, '#ffb347');
    l(1, 11, 4, 14, '#3a3046'); l(2, 13, 0, 15, WDD); p(3, 12, GOD);
  },
};
const grids = {};
function grid(id) { return grids[id] || (grids[id] = mk(DRAW[id] || (() => {}))); }
const canv = {}, urls = {};
function canvas(id) {
  if (canv[id]) return canv[id];
  const g = grid(id), c = document.createElement('canvas'); c.width = c.height = 16;
  const x = c.getContext('2d');
  for (let y = 0; y < 16; y++) for (let i = 0; i < 16; i++) if (g[y][i]) { x.fillStyle = g[y][i]; x.fillRect(i, y, 1, 1); }
  return canv[id] = c;
}
function url(id) { return urls[id] || (urls[id] = canvas(id).toDataURL()); }
return { ids: Object.keys(DRAW), grid, canvas, url };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = ITEMICON;

window.ITEMICON = ITEMICON;
