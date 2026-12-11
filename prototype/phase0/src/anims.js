// Champion attack and ability animations, drawn on top of the sim (presentation only).
// The sim emits fx {k:'atk'} for every champion basic attack and {k:'cast'} for every ability; each animated champion
// turns those into poses, projectiles and effects here. Art is in sprite pixels: 1 art pixel = 2 map units.
const ANIM = (() => {
const U = 2; // map units per art pixel
const OL = '#120c1e';
const clamp01 = v => Math.max(0, Math.min(1, v));
const ease = x => 1 - (1 - x) * (1 - x);
const lerp = (a, b, f) => a + (b - a) * f;
const snap = v => Math.round(v / U) * U;
// Map position of sprite pixel (sx, sy) for a champion standing at (x, y) facing fl (0 right, 1 left).
const at = (p, sx, sy) => ({ x: p.x - 32 + (p.fl ? 31 - sx : sx) * U + 1, y: p.y - 42 + sy * U + 1 });
const dot = (g, x, y, c, s = 1) => { g.fillStyle = c; g.fillRect(snap(x) - U / 2, snap(y) - U / 2, U * s, U * s); };
function line(g, x0, y0, x1, y1, c, alt) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / U));
  for (let i = 0; i <= n; i++) dot(g, lerp(x0, x1, i / n), lerp(y0, y1, i / n), alt && i % 3 === 0 ? alt : c);
}
function curve(g, pts, c, alt) { for (let i = 1; i < pts.length; i++) line(g, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], c, alt); }
// Draws an art canvas (drawn pointing right) so that its pixel column `tip` lands on (x, y), rotated to angle `an`.
function img(g, cv, x, y, an, tip) {
  const w = cv.width * U, h = cv.height * U;
  g.save(); g.translate(snap(x), snap(y)); g.rotate(an); g.drawImage(cv, -tip * U, -h / 2, w, h); g.restore();
}
function smoke(g, x, y, f, n, dir) { g.globalAlpha = 1 - f; for (let i = 0; i < n; i++) { const an = -0.9 + i * (1.8 / n), d = (2 + f * 8) * U; dot(g, x + dir * (4 * U + Math.cos(an) * d), y + Math.sin(an) * d - f * 3 * U, f < 0.5 ? '#f2efe6' : '#a7a3b5', f < 0.4 ? 2 : 1); } g.globalAlpha = 1; }
function sparks(g, x, y, f, n, dir) { g.globalAlpha = 1 - f; for (let i = 0; i < n; i++) { const an = Math.PI * 0.6 + i * (Math.PI * 0.9 / n), d = (2 + f * 9) * U; dot(g, x + dir * Math.cos(an) * d, y - Math.sin(an) * d, i % 2 ? '#fff2a8' : '#ffffff'); } g.globalAlpha = 1; }
function glint(g, x, y) { for (let k = -2; k <= 2; k++) { dot(g, x + k * U, y, '#ffcf5a'); dot(g, x, y + k * U, '#ffcf5a'); } dot(g, x, y, '#ffffff'); }
function label(g, txt, x, y, a) {
  g.save(); g.globalAlpha = a; g.font = '600 17px Inter,sans-serif'; g.textAlign = 'center';
  g.fillStyle = OL; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) g.fillText(txt, x + dx, y + dy);
  g.fillStyle = '#ffcf5a'; g.fillText(txt, x, y); g.restore();
}
const whiteCache = new Map();
function white(cv) {
  if (!whiteCache.has(cv)) { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d'); x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height); whiteCache.set(cv, c); }
  return whiteCache.get(cv);
}

// ---------------- Harpa ----------------
let H = null;
const harpaArt = () => H || (H = {
  empty: [0, 1].map(fl => { const c = SPR.custom(32, a => { SPR.drawChamp('harpa', a); a.r(26, 16, 5, 3, null); }); if (!fl) return c; const f = document.createElement('canvas'); f.width = f.height = 32; const x = f.getContext('2d'); x.scale(-1, 1); x.drawImage(c, -32, 0); return f; }),
  bolt: SPR.custom(16, ({ p, r }) => { r(3, 7, 8, 1, '#8a5a2b'); r(3, 8, 8, 1, '#5e3b1a'); r(11, 7, 2, 2, '#dfe6ec'); p(13, 7, '#ffffff'); p(13, 8, '#dfe6ec'); p(14, 7, '#dfe6ec'); p(1, 6, '#d9c79a'); p(2, 7, '#d9c79a'); p(1, 8, '#b8a676'); }),
  big: SPR.custom(24, ({ p, r }) => {
    r(2, 11, 13, 1, '#8a5a2b'); r(2, 12, 13, 1, '#5e3b1a'); r(1, 10, 2, 4, '#46515b');
    r(15, 10, 3, 4, '#c9ced6'); r(18, 11, 3, 2, '#eef2f6'); p(21, 11, '#ffffff'); p(21, 12, '#dfe6ec'); p(22, 11, '#dfe6ec');
    p(16, 9, '#c9ced6'); p(15, 8, '#c9ced6'); p(16, 14, '#c9ced6'); p(15, 15, '#c9ced6');
  }),
});
const ROPE = '#efe3c2', ROPE_D = '#8a7a52';
const harpa = {
  life: { atk: 0.45, cast: 1.6 },
  // Pose offsets in art pixels (x is "backwards" from the facing direction) and whether the gun is unloaded.
  pose(atk, cast) {
    const o = { back: 0, down: 0, empty: false };
    if (atk != null) { if (atk < 0.12) o.back += Math.round(2 * (1 - atk / 0.12)); if (atk < 0.3) o.empty = true; }
    if (cast != null) { if (cast < 0.15) o.down = 1; else if (cast < 0.3) o.back += Math.round(3 * (1 - (cast - 0.15) / 0.15)); if (cast >= 0.15 && cast < 1.55) o.empty = true; }
    return o;
  },
  sprite(fl, fr, pose) { return pose.empty ? harpaArt().empty[fl] : null; },
  // Which targets flash white this frame.
  flash(f, age) { return f.k === 'atk' ? (age >= this.travel(f) && age < this.travel(f) + 0.06) : (age >= 0.3 && age < 0.36); },
  travel(f) { return Math.max(0.08, Math.min(0.2, Math.hypot(f.tx - f.x, f.ty - f.y) / 1100)); },
  draw(g, f, age, src, tgt) {
    const A = harpaArt();
    if (f.k === 'atk') {
      const s = src || { x: f.x, y: f.y, fl: f.tx < f.x ? 1 : 0 }, dir = s.fl ? -1 : 1, m = at(s, 30, 17);
      const T = this.travel(f), tx = tgt ? tgt.x : f.tx, ty = tgt ? tgt.y - 18 : f.ty - 18;
      if (age < 0.22) smoke(g, m.x, m.y, age / 0.22, 3, dir);
      if (age < T) { const k = age / T; img(g, A.bolt, lerp(m.x, tx, k), lerp(m.y, ty, k), Math.atan2(ty - m.y, tx - m.x), 14); }
      else if (age < T + 0.18) sparks(g, tx - dir * 6, ty, (age - T) / 0.18, 4, -dir);
      return;
    }
    // Tether Line
    const s = src || { x: f.sx, y: f.sy, fl: f.x < f.sx ? 1 : 0 }, dir = s.fl ? -1 : 1, m = at(s, 30, 17);
    const gx = tgt ? tgt.x : f.x, gy = (tgt ? tgt.y : f.y) - 14, an = Math.atan2(gy - m.y, gx - m.x), ux = Math.cos(an), uy = Math.sin(an);
    const tx = gx - ux * 18, ty = gy - uy * 18;
    if (age < 0.15) { if (((age * 40) | 0) % 2 === 0) glint(g, m.x, m.y); return; }
    if (age < 0.5) smoke(g, m.x, m.y, (age - 0.15) / 0.35, 6, dir);
    if (age < 0.9) label(g, f.label, s.x, s.y - 66 - (age - 0.15) * 40, Math.min(1, (0.9 - age) * 4));
    const tailX = hx => hx - ux * 20 * U, tailY = hy => hy - uy * 20 * U, harpoon = (hx, hy) => img(g, A.big, hx, hy, an, 22);
    if (age < 0.3) {
      const k = ease((age - 0.15) / 0.15), hx = lerp(m.x, tx, k), hy = lerp(m.y, ty, k);
      const pts = []; for (let i = 0; i <= 12; i++) { const q = i / 12, wob = Math.sin(q * 9 + age * 90) * 3 * U * (1 - k) * Math.sin(q * Math.PI); pts.push([lerp(m.x, tailX(hx), q) - uy * wob, lerp(m.y, tailY(hy), q) + ux * wob]); }
      curve(g, pts, ROPE, ROPE_D); harpoon(hx, hy);
    } else if (age < 1.3) {
      const jit = (((age * 10) | 0) % 2) * U * dir;
      line(g, m.x, m.y + U, tailX(tx) + jit, tailY(ty) + U, '#00000066'); line(g, m.x, m.y, tailX(tx) + jit, tailY(ty), ROPE, ROPE_D);
      harpoon(tx + jit, ty);
      if (age < 0.48) sparks(g, tx, ty, (age - 0.3) / 0.18, 6, -dir);
      if (tgt) for (const [yy, w] of [[tgt.y + 10, 7], [tgt.y + 2, 8]]) { const cx = tgt.x + jit; g.fillStyle = ROPE; g.fillRect(snap(cx - w * U), snap(yy), w * 2 * U, U); g.fillStyle = ROPE_D; g.fillRect(snap(cx - w * U), snap(yy) + U, w * 2 * U, U); g.fillStyle = OL; g.fillRect(snap(cx - w * U) - U, snap(yy), U, 2 * U); g.fillRect(snap(cx + w * U), snap(yy), U, 2 * U); }
    } else if (age < 1.55) {
      const k = ease((age - 1.3) / 0.25), hx = lerp(tx, m.x + ux * 22 * U, k), hy = lerp(ty, m.y + uy * 22 * U, k);
      const pts = []; for (let i = 0; i <= 12; i++) { const q = i / 12; pts.push([lerp(m.x, tailX(hx), q), lerp(m.y, tailY(hy), q) + Math.sin(q * Math.PI) * 8 * U * (1 - k)]); }
      curve(g, pts, ROPE, ROPE_D); harpoon(hx, hy);
    }
  },
};

const BY = { harpa };
return {
  has: id => !!BY[id],
  get: id => BY[id],
  white,
  // Pixel offset for a pose, in map units, given facing.
  offset: (pose, fl) => ({ dx: (fl ? 1 : -1) * pose.back * U, dy: pose.down * U }),
};
})();
