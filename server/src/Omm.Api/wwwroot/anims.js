// Built by server/build-match.js from prototype/phase0/src/anims.js. Do not edit.
// Champion attack and ability animations, drawn on top of the sim (presentation only).
// The sim emits fx {k:'atk'} for every champion basic attack and {k:'cast'} for every ability; each champion
// turns those into poses, projectiles and effects here. Art is in sprite pixels: 1 art pixel = 2 map units.
//
// A champion entry has:
//   life: { atk, cast }            how long (sim seconds) each animation runs
//   hit:  { atk(f), cast }         when the target flashes white (seconds after the fx); cast may be null
//   pose(atk, cast)                ages of the current attack/cast (or null) -> { back, down, v }
//                                    back: art pixels away from the facing direction (negative lunges forward)
//                                    down: art pixels down; v: name of a sprite variant from `variants`
//   variants: { name(api) }        extra sprite frames, drawn with the sprite helpers on top of the base art
//   draw(g, f, age, src, tgt, ctx) projectiles and effects; src/tgt are { x, y, fl } or null; ctx = { byUid, pos }
//   field(g, eff, now)             optional: how this champion's ground field (S.effects) looks
const ANIM = (() => {
const U = 2; // map units per art pixel
const OL = '#120c1e';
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
  g.save(); g.translate(snap(x), snap(y)); g.rotate(an || 0); g.drawImage(cv, -(tip == null ? cv.width / 2 : tip) * U, -h / 2, w, h); g.restore();
}
function ringPx(g, x, y, rx, ry, c, step = 6) { for (let a = 0; a < 360; a += step) dot(g, x + rx * Math.cos(a * Math.PI / 180), y + ry * Math.sin(a * Math.PI / 180), c); }
function burst(g, x, y, f, n, dist, cols, up = 0, size = 1) { // particles flying out in all directions
  g.globalAlpha = Math.max(0, 1 - f);
  for (let i = 0; i < n; i++) { const an = i / n * Math.PI * 2 + i * 0.7, d = (2 + f * dist) * U; dot(g, x + Math.cos(an) * d, y + Math.sin(an) * d * 0.7 - f * up * U, cols[i % cols.length], f < 0.4 ? size : 1); }
  g.globalAlpha = 1;
}
function smoke(g, x, y, f, n, dir) { g.globalAlpha = 1 - f; for (let i = 0; i < n; i++) { const an = -0.9 + i * (1.8 / n), d = (2 + f * 8) * U; dot(g, x + dir * (4 * U + Math.cos(an) * d), y + Math.sin(an) * d - f * 3 * U, f < 0.5 ? '#f2efe6' : '#a7a3b5', f < 0.4 ? 2 : 1); } g.globalAlpha = 1; }
function sparks(g, x, y, f, n, dir, cols = ['#ffffff', '#fff2a8']) { g.globalAlpha = 1 - f; for (let i = 0; i < n; i++) { const an = Math.PI * 0.6 + i * (Math.PI * 0.9 / n), d = (2 + f * 9) * U; dot(g, x + dir * Math.cos(an) * d, y - Math.sin(an) * d, cols[i % cols.length]); } g.globalAlpha = 1; }
function glint(g, x, y, c = '#ffcf5a') { for (let k = -2; k <= 2; k++) { dot(g, x + k * U, y, c); dot(g, x, y + k * U, c); } dot(g, x, y, '#ffffff'); }
function plus(g, x, y, c) { for (let k = -1; k <= 1; k++) { dot(g, x + k * U, y, c); dot(g, x, y + k * U, c); } }
function arcSlash(g, cx, cy, r, from, to, f, cols, dir) { // a swoosh arc, angles in degrees for a right-facing swing
  g.globalAlpha = Math.max(0, 1 - f);
  for (let a = from; a <= to; a += 5) { const an = a * Math.PI / 180; dot(g, cx + dir * Math.cos(an) * r, cy + Math.sin(an) * r, a > to - 25 ? cols[0] : cols[1]); }
  g.globalAlpha = 1;
}
function label(g, txt, x, y, a) {
  g.save(); g.globalAlpha = Math.max(0, Math.min(1, a)); g.font = '600 17px Inter,sans-serif'; g.textAlign = 'center';
  g.fillStyle = OL; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) g.fillText(txt, x + dx, y + dy);
  g.fillStyle = '#ffcf5a'; g.fillText(txt, x, y); g.restore();
}
const castLabel = (g, f, age, s, start = 0) => { if (age >= start && age < start + 0.75) label(g, f.label, s.x, s.y - 66 - (age - start) * 40, (start + 0.75 - age) * 4); };
const cache = new Map();
function white(cv) { return tinted(cv, '#ffffff'); }
function tinted(cv, col) {
  const k = col; let m = cache.get(cv); if (!m) cache.set(cv, m = {});
  if (!m[k]) { const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const x = c.getContext('2d'); x.drawImage(cv, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); m[k] = c; }
  return m[k];
}
const flipC = c => { const f = document.createElement('canvas'); f.width = c.width; f.height = c.height; const x = f.getContext('2d'); x.scale(-1, 1); x.drawImage(c, -c.width, 0); return f; };
// A glowing outline drawn just under a champion's sprite (shields and buffs; see `aura` below).
function outline(g, cv, x, y, col, a) {
  const t = tinted(cv, col), X = Math.round(x - 32), Y = Math.round(y + 22 - 64);
  g.globalAlpha = a; for (const [dx, dy] of [[-U, 0], [U, 0], [0, -U], [0, U]]) g.drawImage(t, X + dx, Y + dy, 64, 64); g.globalAlpha = 1;
}
const lazy = f => { let v = null; return () => v || (v = f()); };
const travel = (f, speed = 900, lo = 0.1, hi = 0.25) => Math.max(lo, Math.min(hi, Math.hypot(f.tx - f.x, f.ty - f.y) / speed));
const srcOf = (f, src) => src || { x: f.x, y: f.y, fl: f.tx < f.x ? 1 : 0 };
const tgtPt = (f, tgt, dy = -18) => ({ x: tgt ? tgt.x : f.tx, y: (tgt ? tgt.y : f.ty) + dy });
// A ranged projectile from a sprite pixel of the attacker to the target, with an impact effect.
function shoot(g, f, age, src, tgt, o) {
  const s = srcOf(f, src), dir = s.fl ? -1 : 1, m = at(s, o.mx, o.my), t = tgtPt(f, tgt), T = travel(f, o.speed);
  if (o.muzzle && age < 0.12) o.muzzle(g, m, age / 0.12, dir);
  if (age < T) { const k = age / T, x = lerp(m.x, t.x, k), y = lerp(m.y, t.y, k) - (o.arc || 0) * Math.sin(k * Math.PI) * U; o.fly(g, x, y, Math.atan2(t.y - m.y, t.x - m.x), k, age, m, t); }
  else if (age < T + 0.25) o.impact(g, t.x, t.y, (age - T) / 0.25, dir);
}
// A melee swing: lunge pose plus a slash at the target.
function meleeImpact(f, tgt, src) { const s = srcOf(f, src), dir = s.fl ? -1 : 1, t = tgtPt(f, tgt, -14); return { s, dir, x: t.x - dir * 8, y: t.y }; }

// ======================= Harpa =======================
const harpaArt = lazy(() => ({
  bolt: SPR.custom(16, ({ p, r }) => { r(3, 7, 8, 1, '#8a5a2b'); r(3, 8, 8, 1, '#5e3b1a'); r(11, 7, 2, 2, '#dfe6ec'); p(13, 7, '#ffffff'); p(13, 8, '#dfe6ec'); p(14, 7, '#dfe6ec'); p(1, 6, '#d9c79a'); p(2, 7, '#d9c79a'); p(1, 8, '#b8a676'); }),
  big: SPR.custom(24, ({ p, r }) => {
    r(2, 11, 13, 1, '#8a5a2b'); r(2, 12, 13, 1, '#5e3b1a'); r(1, 10, 2, 4, '#46515b');
    r(15, 10, 3, 4, '#c9ced6'); r(18, 11, 3, 2, '#eef2f6'); p(21, 11, '#ffffff'); p(21, 12, '#dfe6ec'); p(22, 11, '#dfe6ec');
    p(16, 9, '#c9ced6'); p(15, 8, '#c9ced6'); p(16, 14, '#c9ced6'); p(15, 15, '#c9ced6');
  }),
}));
const ROPE = '#efe3c2', ROPE_D = '#8a7a52';
const harpa = {
  life: { atk: 0.45, cast: 1.6 },
  hit: { atk: f => travel(f, 1100, 0.08, 0.2), cast: 0.3 },
  variants: { empty: a => a.r(26, 16, 5, 3, null) },
  pose(atk, cast) {
    const o = { back: 0, down: 0, v: null };
    if (atk != null) { if (atk < 0.12) o.back += Math.round(2 * (1 - atk / 0.12)); if (atk < 0.3) o.v = 'empty'; }
    if (cast != null) { if (cast < 0.15) o.down = 1; else if (cast < 0.3) o.back += Math.round(3 * (1 - (cast - 0.15) / 0.15)); if (cast >= 0.15 && cast < 1.55) o.v = 'empty'; }
    return o;
  },
  draw(g, f, age, src, tgt) {
    const A = harpaArt();
    if (f.k === 'atk') {
      const s = srcOf(f, src), dir = s.fl ? -1 : 1, m = at(s, 30, 17), T = this.hit.atk(f), t = tgtPt(f, tgt);
      if (age < 0.22) smoke(g, m.x, m.y, age / 0.22, 3, dir);
      if (age < T) { const k = age / T; img(g, A.bolt, lerp(m.x, t.x, k), lerp(m.y, t.y, k), Math.atan2(t.y - m.y, t.x - m.x), 14); }
      else if (age < T + 0.18) sparks(g, t.x - dir * 6, t.y, (age - T) / 0.18, 4, -dir);
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: f.x < f.sx ? 1 : 0 }, dir = s.fl ? -1 : 1, m = at(s, 30, 17);
    const gx = tgt ? tgt.x : f.x, gy = (tgt ? tgt.y : f.y) - 14, an = Math.atan2(gy - m.y, gx - m.x), ux = Math.cos(an), uy = Math.sin(an);
    const tx = gx - ux * 18, ty = gy - uy * 18;
    if (age < 0.15) { if (((age * 40) | 0) % 2 === 0) glint(g, m.x, m.y); return; }
    if (age < 0.5) smoke(g, m.x, m.y, (age - 0.15) / 0.35, 6, dir);
    castLabel(g, f, age, s, 0.15);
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

// ======================= Tollgate =======================
const tollArt = lazy(() => ({
  gate: SPR.custom(24, ({ r, p }) => {
    r(2, 0, 20, 2, '#454c5a'); r(2, 0, 20, 1, '#a3acb8');
    for (let x = 3; x <= 20; x += 4) { r(x, 2, 2, 19, '#6b7380'); r(x, 2, 1, 19, '#a3acb8'); p(x, 21, '#454c5a'); p(x + 1, 21, '#454c5a'); p(x, 22, '#6b7380'); }
    for (const y of [6, 11, 16]) r(2, y, 20, 2, '#454c5a');
  }),
}));
const noMaul = a => { a.r(25, 6, 5, 4, null); a.l(27, 9, 27, 28, null); a.p(27, 15, '#a3acb8'); };
function bang(g, x, y) { g.fillStyle = OL; g.fillRect(snap(x) - 2 * U, snap(y) - U, 5 * U, 9 * U); g.fillStyle = '#ff5b3d'; g.fillRect(snap(x) - U, snap(y), 3 * U, 5 * U); g.fillRect(snap(x) - U, snap(y) + 6 * U, 3 * U, U); g.fillStyle = '#ffc2b0'; g.fillRect(snap(x) - U, snap(y), U, 2 * U); }
const tollgate = {
  life: { atk: 0.5, cast: 1.6 },
  hit: { atk: () => 0.16, cast: null },
  aura: (cast, me) => cast >= 0.35 && cast < 1.4 ? { col: '#9fd2ff', a: 0.55 + 0.35 * Math.sin(cast * 20) } : null,
  variants: {
    raised: a => { noMaul(a); a.l(25, 19, 22, 5, '#8a5a2b'); a.r(19, 1, 6, 4, '#454c5a'); a.r(19, 1, 6, 1, '#a3acb8'); },
    smash: a => { noMaul(a); a.l(25, 19, 28, 23, '#8a5a2b'); a.r(27, 22, 5, 6, '#454c5a'); a.r(27, 22, 5, 1, '#a3acb8'); a.p(31, 27, '#a3acb8'); },
    flare: a => { a.p(13, 8, '#ffffff'); a.p(18, 8, '#ffffff'); a.p(13, 9, '#fff2a8'); a.p(18, 9, '#fff2a8'); },
  },
  pose(atk, cast) {
    const o = { back: 0, down: 0, v: null };
    if (atk != null) { if (atk < 0.12) { o.v = 'raised'; o.back = 1; } else if (atk < 0.24) { o.v = 'smash'; o.back = atk < 0.2 ? -3 : -1; } }
    if (cast != null && cast < 0.2) { o.v = 'flare'; o.down = -1; }
    return o;
  },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      const h = meleeImpact(f, tgt, src);
      if (age >= 0.12 && age < 0.26) arcSlash(g, h.s.x + h.dir * 6, h.s.y - 24, 26, -100, 10, (age - 0.12) / 0.14, ['#ffffff', '#c9ced6'], h.dir);
      if (age >= 0.16 && age < 0.5) { const k = (age - 0.16) / 0.34; burst(g, h.x, h.y + 26, k, 6, 7, ['#d8c9a3', '#a08c66'], 4, 2); g.globalAlpha = 1 - k; for (const [dx, dy] of [[0, 0], [1, 0], [-1, 1], [2, 1], [-2, 1], [3, 2], [-3, 1]]) dot(g, h.s.x + h.dir * 34 + dx * U, h.s.y + 18 + dy * U, '#3b2f22'); g.globalAlpha = 1; }
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 }, dir = s.fl ? -1 : 1, A = tollArt();
    castLabel(g, f, age, s, 0.2);
    if (age >= 0.2 && age < 1.25) {
      const drop = age < 0.35 ? ease((age - 0.2) / 0.15) : 1, lift = age > 0.9 ? Math.min(1, (age - 0.9) / 0.3) : 0;
      const gy = s.y - 4 - (1 - drop) * 120 - lift * 140;
      g.globalAlpha = 1 - lift * 0.6; img(g, A.gate, s.x + dir * 28, gy, 0); g.globalAlpha = 1;
    }
    if (age >= 0.35 && age < 0.85) {
      const k = (age - 0.35) / 0.5;
      g.globalAlpha = 1 - k; ringPx(g, s.x, s.y + 16, 16 + (f.r - 16) * ease(k), (16 + (f.r - 16) * ease(k)) * 0.36, k < 0.5 ? '#c9ced6' : '#ffcf5a', 3); g.globalAlpha = 1;
      burst(g, s.x + dir * 28, s.y + 18, k, 10, 16, ['#d8c9a3', '#a08c66'], 3, 2);
    }
    // Taunted enemies: read the live taunt from the sim.
    const me = ctx && ctx.byUid.get(f.src);
    if (age >= 0.35 && me && ctx) for (const [uid, p] of ctx.pos) { const e = ctx.byUid.get(uid); if (e && e.tauntBy === me && e.tauntT > 0) bang(g, p.x, p.y - 74 + Math.round(Math.sin(age * 12)) * U); }
  },
};

// ======================= Ferra =======================
const WATER = ['#7fd4e6', '#ffffff', '#4f9a95'];
const ferra = {
  life: { atk: 0.45, cast: 0.9 },
  hit: { atk: () => 0.14, cast: 0.05 },
  variants: { sweep: a => { a.l(5, 8, 25, 29, null); a.l(6, 8, 26, 29, null); a.e(4, 5, 2, 4, null); a.l(4, 2, 4, 8, null); a.l(8, 19, 30, 19, '#b07a45'); a.l(8, 20, 30, 20, '#7a512b'); a.e(29, 19, 2, 2, '#b07a45'); a.r(11, 13, 2, 2, '#e6b89c'); } },
  pose(atk, cast) {
    const o = { back: 0, down: 0, v: null };
    if (atk != null) { if (atk < 0.1) o.back = 1; else if (atk < 0.24) { o.v = 'sweep'; o.back = -2; } }
    if (cast != null && cast < 0.18) { o.v = 'sweep'; o.back = -2; }
    return o;
  },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      const h = meleeImpact(f, tgt, src);
      if (age >= 0.08 && age < 0.26) arcSlash(g, h.s.x + h.dir * 4, h.s.y - 8, 30, -60, 50, (age - 0.08) / 0.18, ['#ffffff', '#7fd4e6'], h.dir);
      if (age >= 0.14 && age < 0.45) burst(g, h.x, h.y, (age - 0.14) / 0.31, 7, 8, WATER, 6);
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 };
    castLabel(g, f, age, s);
    // Wake along the dash path, fading from the start.
    if (age < 0.7) {
      const k = age / 0.7, n = 14;
      for (let i = 0; i < n; i++) { const q = i / n; if (q < k * 0.8) continue; const x = lerp(f.sx, s.x, q), y = lerp(f.sy, s.y, q) + 16, w = Math.sin(q * 20 + age * 30) * 3 * U; g.globalAlpha = (q - k * 0.8) * 1.2; dot(g, x, y + w, WATER[i % 3]); dot(g, x, y - w, WATER[(i + 1) % 3]); }
      g.globalAlpha = 1;
    }
    if (age < 0.45) { const t = tgtPt(f, null, -10); burst(g, t.x, t.y, age / 0.45, 12, 12, WATER, 8, 2); }
    if (age >= 0.1 && age < 0.8) { const k = (age - 0.1) / 0.7; g.globalAlpha = 1 - k; for (let i = 0; i < 4; i++) plus(g, s.x - 16 + i * 10, s.y - 20 - k * 30 - (i % 2) * 8, '#7dffb0'); g.globalAlpha = 1; }
  },
};

// ======================= Mothwick =======================
const DUST = ['#e9d8a6', '#a58b6b', '#fff2a8'];
const mothArt = lazy(() => ({ flame: SPR.custom(8, ({ r, p }) => { r(3, 2, 2, 5, '#ffb347'); p(3, 1, '#ffb347'); p(4, 3, '#fff2a8'); p(4, 4, '#fff2a8'); p(2, 4, '#ff7a3d'); p(5, 4, '#ff7a3d'); p(3, 0, '#fff2a8'); }) }));
const mothwick = {
  life: { atk: 0.4, cast: 1.1 },
  hit: { atk: () => 0.12, cast: 0.12 },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null) { if (atk < 0.08) o.back = 1; else if (atk < 0.2) o.back = -3; } if (cast != null && cast < 0.12) o.down = -2; return o; },
  draw(g, f, age, src, tgt) {
    const xSlash = (x, y, k, r) => { g.globalAlpha = 1 - k; const n = Math.min(1, k * 3); for (let i = -r; i <= r; i++) { if (Math.abs(i) / r > n) continue; dot(g, x + i * U, y + i * U, i > 0 ? '#ffffff' : '#cfd6df'); dot(g, x - i * U, y + i * U, i > 0 ? '#ffffff' : '#cfd6df'); } g.globalAlpha = 1; };
    if (f.k === 'atk') { const h = meleeImpact(f, tgt, src); if (age >= 0.1 && age < 0.35) xSlash(h.x, h.y, (age - 0.1) / 0.25, 5); if (age >= 0.12 && age < 0.4) burst(g, h.x, h.y, (age - 0.12) / 0.28, 5, 6, DUST); return; }
    const s = src || { x: f.x, y: f.y, fl: 0 }, t = tgtPt(f, tgt, -14);
    castLabel(g, f, age, s);
    if (age < 0.5) { const k = age / 0.5; burst(g, f.sx, f.sy - 14, k, 10, 10, DUST, 2); for (let i = 0; i < 12; i++) { const q = i / 12; g.globalAlpha = Math.max(0, 1 - k - q * 0.4); dot(g, lerp(f.sx, s.x, q) + Math.sin(i * 2.3) * 6, lerp(f.sy, s.y, q) - 14 + Math.cos(i * 1.7) * 6, DUST[i % 3]); } g.globalAlpha = 1; }
    if (age >= 0.08 && age < 0.45) xSlash(t.x, t.y, (age - 0.08) / 0.37, 8);
    // The target's flame flares and is snuffed into a curl of smoke.
    if (age >= 0.1 && age < 1.0) { const k = (age - 0.1) / 0.9, fy = t.y - 44; if (k < 0.35) img(g, mothArt().flame, t.x, fy, 0, 4); else { g.globalAlpha = 1 - k; for (let i = 0; i < 5; i++) dot(g, t.x + Math.sin(i + k * 8) * 3 * U, fy - i * 3 * U - k * 20, '#a7a3b5'); g.globalAlpha = 1; } }
  },
};

// ======================= Burrowgast =======================
const DIRT = ['#6e5a3c', '#8a7466', '#a08c66', '#43362f'];
const burrowgast = {
  life: { atk: 0.45, cast: 1.2 },
  hit: { atk: () => 0.14, cast: 0.32 },
  pose(atk, cast) { const o = { back: 0, down: 0, v: null }; if (atk != null) { if (atk < 0.08) o.back = 1; else if (atk < 0.24) o.back = -3 + ((atk * 60) | 0) % 2; } if (cast != null && cast < 0.3) o.v = 'hidden'; else if (cast != null && cast < 0.42) o.down = -3; return o; },
  variants: { hidden: a => { for (let y = 0; y < 32; y++) a.r(0, y, 32, 1, null); } },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      const h = meleeImpact(f, tgt, src);
      if (age >= 0.08 && age < 0.3) { const k = (age - 0.08) / 0.22; g.globalAlpha = 1 - k; for (let i = 0; i < 8; i++) { const an = age * 50 + i * Math.PI / 4; dot(g, h.x + Math.cos(an) * 8 * U * k, h.y + Math.sin(an) * 5 * U * k, i % 2 ? '#ffb347' : '#ffffff'); } g.globalAlpha = 1; }
      if (age >= 0.14 && age < 0.45) burst(g, h.x, h.y + 10, (age - 0.14) / 0.31, 6, 7, ['#b7bec8', '#ffb347', '#ffffff']);
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 };
    // Dirt mounds race along the tunnel, then the ground erupts under the target.
    if (age < 0.6) for (let i = 0; i < 9; i++) { const q = i / 8, appear = q * 0.28; if (age < appear) continue; const k = Math.min(1, (age - appear) / 0.3); g.globalAlpha = 1 - Math.max(0, (age - 0.3) / 0.3); const x = lerp(f.sx, s.x, q), y = lerp(f.sy, s.y, q) + 18; dot(g, x - U, y, DIRT[0], 2); dot(g, x + U, y - U * (1 - k), DIRT[1]); dot(g, x, y - U, DIRT[2]); g.globalAlpha = 1; }
    if (age >= 0.28 && age < 0.8) { const k = (age - 0.28) / 0.52; burst(g, s.x, s.y + 10, k, 12, 14, DIRT, 14, 2); }
    castLabel(g, f, age, s, 0.28);
    const t = tgt && ctx && ctx.byUid.get(f.tgt);
    if (tgt && t && t.stunT > 0 && age >= 0.3) for (let i = 0; i < 3; i++) { const an = age * 6 + i * 2.1; dot(g, tgt.x + Math.cos(an) * 14, tgt.y - 62 + Math.sin(an) * 4, i % 2 ? '#ffffff' : '#ffcf5a', 2); }
  },
};

// ======================= Inkwell =======================
const INK = '#120f24', SHEEN = '#7a6cff';
const inkArt = lazy(() => ({ blob: SPR.custom(8, ({ e, p }) => { e(3.5, 4, 2.5, 2, INK); p(6, 4, INK); p(7, 4, INK); p(2, 3, SHEEN); }) }));
function splat(g, x, y, k, n, r) { g.globalAlpha = 1 - k * 0.8; for (let i = 0; i < n; i++) { const an = i * 2.4, d = (r * (0.4 + (i % 3) * 0.3)) * Math.min(1, k * 4); dot(g, x + Math.cos(an) * d, y + Math.sin(an) * d * 0.6, i % 5 ? INK : SHEEN, 2); } g.globalAlpha = 1; }
const inkwell = {
  life: { atk: 0.6, cast: 0.9 },
  hit: { atk: f => travel(f, 700, 0.12, 0.3), cast: null },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.12) o.back = -1; if (cast != null && cast < 0.15) o.down = 1; return o; },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 26, my: 6, speed: 700, arc: 6,
        muzzle: (g, m, k) => dot(g, m.x, m.y - k * 6, SHEEN),
        fly: (g, x, y, an, k, age) => { img(g, inkArt().blob, x, y, an, 4); dot(g, x - Math.cos(an) * 10, y - Math.sin(an) * 10, INK); },
        impact: (g, x, y, k) => splat(g, x, y, k, 8, 14) });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 }, m = at(s, 26, 6);
    castLabel(g, f, age, s);
    if (age < 0.3) { const k = age / 0.3, x = lerp(m.x, f.x, k), y = lerp(m.y, f.y, k) - Math.sin(k * Math.PI) * 70; img(g, inkArt().blob, x, y, 0); img(g, inkArt().blob, x - 6, y + 6, 0); }
    else if (age < 0.9) splat(g, f.x, f.y, (age - 0.3) / 0.6, 16, f.r * 0.8);
  },
  // The ink pool: a dark blot with a purple sheen and bubbles, instead of the plain team-coloured disc.
  field(g, eff, now) {
    const r = eff.r;
    g.fillStyle = INK + 'cc'; g.beginPath(); g.ellipse(eff.x, eff.y, r, r * 0.62, 0, 0, 7); g.fill();
    for (let i = 0; i < 14; i++) { const an = i * 2.4, d = r * (0.2 + (i % 4) * 0.2); dot(g, eff.x + Math.cos(an) * d, eff.y + Math.sin(an) * d * 0.62, SHEEN); }
    for (let i = 0; i < 4; i++) { const ph = (now * 1.5 + i * 0.37) % 1, an = i * 1.9; g.globalAlpha = 1 - ph; ringPx(g, eff.x + Math.cos(an) * r * 0.5, eff.y + Math.sin(an) * r * 0.3 - ph * 8, 2 + ph * 3, 2 + ph * 3, SHEEN, 40); g.globalAlpha = 1; }
  },
};

// ======================= Orrery =======================
const PLANETS = [['#e0603f', '#ff9a7a'], ['#5fb3d9', '#a8e1f7'], ['#9be36b', '#d6ffb8']];
const orrArt = lazy(() => ({ p: PLANETS.map(([c, l]) => SPR.custom(8, ({ e, p }) => { e(3.5, 3.5, 2.5, 2.5, c); p(2, 2, l); p(3, 2, l); })), big: PLANETS.map(([c, l]) => SPR.custom(12, ({ e, p, o }) => { e(5.5, 5.5, 4, 4, c); p(4, 3, l); p(3, 4, l); p(4, 4, l); })) }));
const orrery = {
  life: { atk: 0.6, cast: 1.0 },
  hit: { atk: f => travel(f, 800, 0.1, 0.28), cast: null },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.1) o.down = -1; if (cast != null && cast < 0.3) o.down = -1; return o; },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      const which = Math.abs(Math.round(f.t * 10)) % 3;
      shoot(g, f, age, src, tgt, { mx: 24, my: 4, speed: 800,
        muzzle: (g, m, k) => glint(g, m.x, m.y, '#fff3b0'),
        fly: (g, x, y, an, k, age) => { img(g, orrArt().p[which], x, y, 0); const o = age * 30; dot(g, x + Math.cos(o) * 10, y + Math.sin(o) * 6, '#fff3b0'); },
        impact: (g, x, y, k) => burst(g, x, y, k, 8, 9, [PLANETS[which][0], '#fff3b0']) });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 };
    castLabel(g, f, age, s);
    if (age < 0.35) {
      const k = ease(age / 0.35);
      for (let i = 0; i < 3; i++) { const an = -Math.PI / 2 + (i - 1) * 0.9, d = (1 - k) * 160; img(g, orrArt().big[i], f.x + Math.cos(an) * d, f.y - 20 + Math.sin(an) * d * 0.8 - (1 - k) * 60, 0); }
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { const a1 = -Math.PI / 2 + (i - 1) * 0.9, a2 = -Math.PI / 2 + (j - 1) * 0.9, d = (1 - k) * 160; g.globalAlpha = 0.5; line(g, f.x + Math.cos(a1) * d, f.y - 20 + Math.sin(a1) * d * 0.8 - (1 - k) * 60, f.x + Math.cos(a2) * d, f.y - 20 + Math.sin(a2) * d * 0.8 - (1 - k) * 60, '#fff3b0'); g.globalAlpha = 1; }
    } else if (age < 1.0) {
      const k = (age - 0.35) / 0.65;
      burst(g, f.x, f.y - 10, k, 18, f.r / U * 0.9, ['#fff3b0', '#e0603f', '#5fb3d9', '#9be36b'], 0, 2);
      g.globalAlpha = 1 - k; ringPx(g, f.x, f.y + 6, f.r * ease(k), f.r * 0.4 * ease(k), '#fff3b0', 4); g.globalAlpha = 1;
      if (k < 0.2) { g.globalAlpha = 0.6 * (1 - k * 5); g.fillStyle = '#fff3b0'; g.beginPath(); g.ellipse(f.x, f.y, f.r * 0.6, f.r * 0.35, 0, 0, 7); g.fill(); g.globalAlpha = 1; }
    }
  },
};

// ======================= Cogsley =======================
const cogArt = lazy(() => ({
  bullet: SPR.custom(8, ({ r, p }) => { r(1, 3, 4, 2, '#c9973a'); r(5, 3, 2, 2, '#eac36a'); p(7, 3, '#fff2a8'); }),
  key: [0, 1].map(k => SPR.custom(12, ({ r, p }) => { r(5, 4, 2, 7, '#8a96a3'); if (k) { r(1, 1, 4, 3, '#8a96a3'); r(7, 1, 4, 3, '#8a96a3'); r(5, 2, 2, 1, '#8a96a3'); } else { r(4, 0, 4, 4, '#8a96a3'); p(5, 1, '#5c6772'); p(6, 2, '#5c6772'); } })),
}));
const cogsley = {
  life: { atk: 0.4, cast: 1.6 },
  hit: { atk: f => travel(f, 1400, 0.06, 0.16), cast: null },
  aura: (cast, me) => me && me.rapidT > 0 ? { col: '#fff2a8', a: 0.45 + 0.3 * Math.sin(cast * 25) } : null,
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.08) o.back = 1; if (cast != null && cast < 0.25) o.down = ((cast * 30) | 0) % 2; return o; },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      for (const [my, delay] of [[15, 0], [19, 0.05]]) {
        const a = age - delay; if (a < 0) continue;
        shoot(g, f, a, src, tgt, { mx: 31, my, speed: 1400,
          muzzle: (g, m, k, dir) => { if (k < 0.6) { dot(g, m.x + dir * U, m.y, '#fff2a8', 2); dot(g, m.x + dir * 3 * U, m.y, '#ffb347'); } },
          fly: (g, x, y, an) => { img(g, cogArt().bullet, x, y, an, 7); },
          impact: (g, x, y, k, dir) => sparks(g, x, y + (my - 17) * U, k, 3, -dir, ['#ffb347', '#ffffff']) });
      }
      const s = srcOf(f, src); if (age < 0.4) { const k = age / 0.4, dir = s.fl ? -1 : 1; dot(g, s.x - dir * (6 + k * 20), s.y - 10 - Math.sin(k * Math.PI) * 18 + k * 30, '#eac36a'); }
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 }, me = ctx && ctx.byUid.get(f.src);
    castLabel(g, f, age, s);
    // The wind-up key spins on top, steam vents, and the body glows hot while Overwind lasts.
    const spinning = age < 0.5 || (me && me.rapidT > 0);
    if (spinning) img(g, cogArt().key[((age * (age < 0.5 ? 24 : 12)) | 0) % 2], s.x, s.y - 58, 0);
    for (let i = 0; i < 3; i++) { const ph = (age * 2 + i / 3) % 1; g.globalAlpha = (1 - ph) * (spinning ? 0.9 : 0.3); dot(g, s.x - 14 + i * 4 + Math.sin(ph * 6 + i) * 4, s.y - 50 - ph * 30, '#e8eef2', 2); }
    g.globalAlpha = 1;
  },
};

// ======================= Pell =======================
const BEE = '#ffd23f';
function bee(g, x, y, t, dir) { dot(g, x, y, BEE); dot(g, x + dir * U, y, '#2a2030'); if (((t * 30) | 0) % 2) dot(g, x, y - U, '#dff3ff'); }
const pell = {
  life: { atk: 0.6, cast: 1.3 },
  hit: { atk: f => travel(f, 650, 0.15, 0.32), cast: null },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.1) o.back = -1; if (cast != null && cast < 0.2) o.down = -1; return o; },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 23, my: 21, speed: 650,
        fly: (g, x, y, an, k, a) => { const w = Math.sin(a * 60) * 4 * U; bee(g, x - Math.sin(an) * w, y + Math.cos(an) * w, a, Math.cos(an) < 0 ? 1 : -1); },
        impact: (g, x, y, k) => { burst(g, x, y, k, 4, 5, [BEE, '#ffffff']); } });
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 }, me = ctx && ctx.byUid.get(f.src);
    castLabel(g, f, age, s);
    // The swarm bursts from the honey lantern and spirals out over the heal radius.
    if (age < 1.0) { const k = age / 1.0; for (let i = 0; i < 14; i++) { const an = i / 14 * Math.PI * 2 + age * 5, d = 10 + ease(Math.min(1, k * 1.6)) * f.r * (0.55 + (i % 3) * 0.2); g.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; bee(g, s.x + Math.cos(an) * d, s.y + Math.sin(an) * d * 0.6 - 10, age + i, Math.sin(an) > 0 ? -1 : 1); } g.globalAlpha = 1; }
    if (age < 0.6) { const m = at(s, 23, 21); burst(g, m.x, m.y, age / 0.6, 6, 6, ['#f4b322', '#fff2a8'], -4); }
    // Allies inside the radius get a honey-gold heal sparkle.
    if (age >= 0.25 && age < 1.2 && me && ctx) { const k = (age - 0.25) / 0.95; for (const [uid, p] of ctx.pos) { const a = ctx.byUid.get(uid); if (!a || a.team !== me.team || Math.hypot(p.x - s.x, p.y - s.y) > f.r) continue; g.globalAlpha = 1 - k; for (let i = 0; i < 3; i++) plus(g, p.x - 12 + i * 12, p.y - 26 - k * 26 - (i % 2) * 8, i % 2 ? '#7dffb0' : '#ffd23f'); g.globalAlpha = 1; } }
  },
};

// ======================= Galefinch =======================
const WIND = ['#ffffff', '#cfeef7', '#7fd4e6'];
const galeArt = lazy(() => ({
  gust: SPR.custom(10, ({ p }) => { for (let i = 0; i < 7; i++) { const y = 1 + i, x = 6 - Math.round(Math.abs(i - 3) * 0.9); p(x, y, i === 3 ? '#ffffff' : '#cfeef7'); p(x - 1, y, '#7fd4e6'); } }),
  kite: SPR.custom(10, ({ p }) => { for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if (Math.abs(x - 4) + Math.abs(y - 4) <= 4) p(x, y, (x < 4) === (y < 4) ? '#e2463f' : '#3fa7e2'); }),
}));
const galefinch = {
  life: { atk: 0.5, cast: 1.4 },
  hit: { atk: f => travel(f, 900, 0.1, 0.25), cast: null },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.1) o.back = -1; if (cast != null && cast < 0.2) o.down = -2; return o; },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 22, my: 18, speed: 900,
        fly: (g, x, y, an, k) => { img(g, galeArt().gust, x, y, an, 7); for (let i = 1; i < 4; i++) dot(g, x - Math.cos(an) * i * 8, y - Math.sin(an) * i * 8 + (i % 2 ? U : -U), WIND[i % 3]); },
        impact: (g, x, y, k) => { g.globalAlpha = 1 - k; ringPx(g, x, y, 6 + k * 14, 4 + k * 8, '#cfeef7', 30); g.globalAlpha = 1; } });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 }, t = tgt || { x: f.x, y: f.y };
    castLabel(g, f, age, s);
    if (age < 0.3) { const k = ease(age / 0.3), x = lerp(s.x, t.x, k), y = lerp(s.y - 40, t.y - 30, k) - Math.sin(k * Math.PI) * 40; img(g, galeArt().kite, x, y, Math.sin(age * 30) * 0.3); for (let i = 1; i < 4; i++) dot(g, x - (t.x - s.x) * 0.04 * i, y + i * 6, i % 2 ? '#e2463f' : '#f2efe6'); }
    else if (age < 1.3) {
      const k = (age - 0.3) / 1.0;
      for (let i = 0; i < 3; i++) { const base = age * 9 + i * 2.1; g.globalAlpha = 1 - k * 0.7; for (let j = 0; j < 6; j++) { const an = base + j * 0.18; dot(g, t.x + Math.cos(an) * 26, t.y - 4 + Math.sin(an) * 10 - i * 14, WIND[j % 3]); } }
      g.globalAlpha = 1;
      if (age < 0.5) burst(g, t.x, t.y - 20, (age - 0.3) / 0.2, 8, 12, WIND);
    }
  },
};

// ======================= shared bits for the second ten =======================
const stars = (g, p, age, col = '#ffcf5a') => { for (let i = 0; i < 3; i++) { const an = age * 6 + i * 2.1; dot(g, p.x + Math.cos(an) * 14, p.y - 62 + Math.sin(an) * 4, i % 2 ? '#ffffff' : col, 2); } };
const liveUnit = (ctx, uid) => ctx && uid != null ? ctx.byUid.get(uid) : null;
// Enemies of the caster near a point, with their drawn positions.
function foesNear(ctx, me, x, y, r) { const out = []; if (!ctx || !me) return out; for (const [uid, p] of ctx.pos) { const u = ctx.byUid.get(uid); if (u && u.team !== me.team && Math.hypot(p.x - x, p.y - y) <= r + 20) out.push([u, p]); } return out; }
function hidden(a) { for (let y = 0; y < 32; y++) a.r(0, y, 32, 1, null); }

// ======================= Sam (orange cat) =======================
const SAM_O = '#f08a2c', SAM_W = '#fff3e0';
function rake(g, x, y, k, dir, n = 3, len = 7) { g.globalAlpha = Math.max(0, 1 - k); const grow = Math.min(1, k * 4); for (let j = 0; j < n; j++) for (let i = 0; i <= len * grow; i++) dot(g, x + dir * (i - len / 2) * U + (j - 1) * 3 * U, y + (i - len / 2) * U, i > len * grow - 2 ? '#ffffff' : '#ffd6a8'); g.globalAlpha = 1; }
const sam = {
  life: { atk: 0.4, cast: 1.0 },
  hit: { atk: () => 0.12, cast: 0.3 },
  variants: { swipe: a => { a.r(22, 17, 4, 4, null); a.r(23, 11, 3, 5, SAM_O); a.r(23, 11, 3, 1, SAM_W); a.p(26, 11, '#ffffff'); a.p(26, 13, '#ffffff'); a.p(26, 15, '#ffffff'); }, crouch: a => {} },
  pose(atk, cast) {
    const o = { back: 0, down: 0, v: null };
    if (atk != null) { if (atk < 0.08) { o.v = 'swipe'; o.back = 1; } else if (atk < 0.2) { o.v = 'swipe'; o.back = -3; } }
    if (cast != null) { if (cast < 0.12) { o.down = 2; o.back = ((cast * 50) | 0) % 2 ? 1 : -1; } else if (cast < 0.3) { o.down = -2; o.v = 'swipe'; } }
    return o;
  },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') { const h = meleeImpact(f, tgt, src); if (age >= 0.1 && age < 0.35) rake(g, h.x, h.y, (age - 0.1) / 0.25, h.dir); if (age >= 0.12 && age < 0.4) burst(g, h.x, h.y, (age - 0.12) / 0.28, 5, 6, [SAM_O, SAM_W]); return; }
    const s = src || { x: f.x, y: f.y, fl: 0 }, t = tgtPt(f, tgt, -14), dir = s.fl ? -1 : 1;
    castLabel(g, f, age, s);
    if (age < 0.12 && ((age * 30) | 0) % 2) glint(g, s.x, s.y - 6, '#ffd23f');
    // Pounce arc: speed lines along a hop from where Sam started.
    if (age >= 0.1 && age < 0.55) { const k = (age - 0.1) / 0.45; for (let i = 0; i < 14; i++) { const q = i / 13; if (q > 0.3 + k * 1.2) continue; g.globalAlpha = Math.max(0, 1 - k - (1 - q) * 0.5); dot(g, lerp(f.sx, t.x, q), lerp(f.sy - 14, t.y, q) - Math.sin(q * Math.PI) * 50, i % 2 ? SAM_O : '#ffd6a8'); } g.globalAlpha = 1; }
    if (age >= 0.25 && age < 0.6) { const k = (age - 0.25) / 0.35; rake(g, t.x - 6, t.y, k, 1, 3, 10); rake(g, t.x + 6, t.y + 4, Math.max(0, k - 0.15), -1, 3, 10); }
    if (age >= 0.3 && age < 0.8) burst(g, t.x, t.y, (age - 0.3) / 0.5, 10, 12, [SAM_O, SAM_W, '#ffd23f'], 4, 2);
  },
};

// ======================= Krit (undead warrior) =======================
const TEAL = '#5ff5d0', TEAL_L = '#c8fff2', BONE = '#e8e0c8', BONE_D = '#b8ad8c';
const kritArt = lazy(() => ({ hand: SPR.custom(8, ({ r, p }) => { r(2, 3, 4, 5, BONE); for (const x of [1, 3, 5, 6]) { r(x, 0, 1, 3, BONE); } p(0, 2, BONE); p(3, 6, BONE_D); p(4, 4, BONE_D); }) }));
const noBlade = a => { a.r(23, 3, 2, 16, null); a.p(24, 4, null); };
const krit = {
  life: { atk: 0.5, cast: 1.4 },
  hit: { atk: () => 0.16, cast: null },
  variants: {
    swing: a => { noBlade(a); a.l(24, 19, 31, 17, '#a9b0bb'); a.l(24, 20, 31, 18, '#6b7280'); },
    plunge: a => { noBlade(a); a.r(23, 20, 2, 11, '#a9b0bb'); a.r(24, 20, 1, 11, '#6b7280'); a.r(21, 19, 5, 1, '#5e3b1a'); a.r(23, 17, 1, 2, '#5e3b1a'); },
  },
  pose(atk, cast) {
    const o = { back: 0, down: 0, v: null };
    if (atk != null) { if (atk < 0.1) o.back = 1; else if (atk < 0.26) { o.v = 'swing'; o.back = atk < 0.2 ? -3 : -1; } }
    if (cast != null) { if (cast < 0.15) o.down = -2; else if (cast < 1.0) o.v = 'plunge'; }
    return o;
  },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      const h = meleeImpact(f, tgt, src);
      if (age >= 0.1 && age < 0.3) arcSlash(g, h.s.x + h.dir * 8, h.s.y - 14, 30, -70, 40, (age - 0.1) / 0.2, [TEAL_L, TEAL], h.dir);
      if (age >= 0.16 && age < 0.45) burst(g, h.x, h.y, (age - 0.16) / 0.29, 6, 7, [TEAL, BONE]);
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 }, me = liveUnit(ctx, f.src);
    castLabel(g, f, age, s);
    if (age >= 0.15 && age < 0.5) { const k = (age - 0.15) / 0.35; g.globalAlpha = 1 - k; for (let i = 0; i < 8; i++) { const an = i * Math.PI / 4; line(g, f.x, f.y + 10, f.x + Math.cos(an) * f.r * ease(k), f.y + 10 + Math.sin(an) * f.r * 0.4 * ease(k), i % 2 ? TEAL : '#2a5a52'); } g.globalAlpha = 1; }
    // Skeletal hands claw up out of the ground around the impact, hold, then sink.
    if (age >= 0.18 && age < 1.3) {
      const rise = Math.min(1, (age - 0.18) / 0.15), sink = age > 1.05 ? (age - 1.05) / 0.25 : 0, A = kritArt();
      for (let i = 0; i < 6; i++) { const an = i / 6 * Math.PI * 2 + 0.3, hx = f.x + Math.cos(an) * f.r * 0.6, hy = f.y + 14 + Math.sin(an) * f.r * 0.25, up = (rise - sink) * 12;
        g.save(); g.beginPath(); g.rect(hx - 10, hy - 30, 20, 30); g.clip(); img(g, A.hand, hx, hy - up, 0); g.restore(); dot(g, hx - 4, hy, '#3b2f22'); dot(g, hx + 4, hy, '#3b2f22'); }
      g.globalAlpha = 0.6 * (1 - sink); for (let i = 0; i < 6; i++) { const ph = (age * 1.5 + i / 6) % 1; dot(g, f.x + Math.cos(i * 1.7) * f.r * 0.6, f.y + 10 - ph * 30, TEAL); } g.globalAlpha = 1;
    }
    for (const [u, p] of foesNear(ctx, me, f.x, f.y, f.r)) if (u.stunT > 0 && age > 0.2) stars(g, p, age, TEAL);
  },
};

// ======================= DirtyDom (undead arcane mage) =======================
const HEX = '#7dff6a', HEX_L = '#d7ffb8', HEX_D = '#2fbf4a';
const domArt = lazy(() => ({ skull: SPR.custom(8, ({ e, r, p }) => { e(3.5, 3, 2.5, 2.5, '#e3dcc4'); r(2, 5, 4, 2, '#e3dcc4'); p(2, 3, HEX); p(5, 3, HEX); p(3, 6, '#160d22'); p(4, 6, '#160d22'); }) }));
const dirtydom = {
  life: { atk: 0.55, cast: 1.0 },
  hit: { atk: f => travel(f, 800, 0.1, 0.26), cast: 0.22 },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.1) o.back = -1; if (cast != null && cast < 0.2) o.down = -1; return o; },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 4, my: 16, speed: 800,
        muzzle: (g, m, k) => glint(g, m.x, m.y, HEX),
        fly: (g, x, y, an, k, a) => { for (let i = 1; i < 5; i++) { g.globalAlpha = 1 - i / 5; dot(g, x - Math.cos(an) * i * 7 + Math.sin(a * 40 + i) * 3, y - Math.sin(an) * i * 7, i % 2 ? HEX : HEX_D); } g.globalAlpha = 1; img(g, domArt().skull, x, y, 0); },
        impact: (g, x, y, k) => burst(g, x, y, k, 9, 9, [HEX, HEX_L, HEX_D], 4) });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 }, m = at(s, 4, 16), t = tgt || { x: f.x, y: f.y };
    castLabel(g, f, age, s);
    // Runes circle him, then a lance of hexfire, then a hex sigil burns on the target.
    if (age < 0.35) { g.globalAlpha = Math.min(1, (0.35 - age) * 5); for (let i = 0; i < 8; i++) { const an = age * 8 + i * Math.PI / 4; dot(g, s.x + Math.cos(an) * 30, s.y + 6 + Math.sin(an) * 11, i % 2 ? HEX : HEX_L, 2); } g.globalAlpha = 1; }
    if (age >= 0.15 && age < 0.45) { const k = (age - 0.15) / 0.3, ty = t.y - 18; g.globalAlpha = 1 - k * 0.6; line(g, m.x, m.y + U, t.x, ty + U, HEX_D); line(g, m.x, m.y - U, t.x, ty - U, HEX_D); line(g, m.x, m.y, t.x, ty, ((age * 40) | 0) % 2 ? HEX_L : '#ffffff'); g.globalAlpha = 1; }
    if (age >= 0.22 && age < 1.0) { const k = (age - 0.22) / 0.78, rr = 18 + k * 6; g.globalAlpha = 1 - k; for (let i = 0; i < 5; i++) { const a1 = age * 3 + i * Math.PI * 2 / 5, a2 = a1 + Math.PI * 4 / 5; line(g, t.x + Math.cos(a1) * rr, t.y + 12 + Math.sin(a1) * rr * 0.45, t.x + Math.cos(a2) * rr, t.y + 12 + Math.sin(a2) * rr * 0.45, HEX); } ringPx(g, t.x, t.y + 12, rr, rr * 0.45, HEX_D, 8); g.globalAlpha = 1; }
    if (age >= 0.22 && age < 0.6) burst(g, t.x, t.y - 18, (age - 0.22) / 0.38, 10, 10, [HEX, HEX_L], 6, 2);
  },
};

// ======================= Rennet (goat slinger) =======================
const STONE = ['#9a9aa8', '#c9c9d4', '#6f6f7c'];
const renArt = lazy(() => ({ pebble: SPR.custom(6, ({ e, p }) => { e(2.5, 2.5, 1.5, 1.5, '#9a9aa8'); p(2, 2, '#c9c9d4'); }), rock: SPR.custom(10, ({ e, p }) => { e(4.5, 4.5, 3.5, 3, '#8a8a98'); e(3.5, 3.5, 1.5, 1, '#c9c9d4'); p(6, 6, '#5c5c68'); }) }));
const rennet = {
  life: { atk: 0.6, cast: 1.0 },
  hit: { atk: f => travel(f, 750, 0.12, 0.3), cast: null },
  variants: { empty: a => { a.p(28, 5, null); a.p(28, 6, null); a.p(29, 5, null); } },
  pose(atk, cast) { const o = { back: 0, down: 0, v: null }; if (atk != null && atk < 0.3) o.v = 'empty'; if (atk != null && atk < 0.1) o.back = -1; if (cast != null && cast < 0.25) { o.v = 'empty'; o.down = ((cast * 30) | 0) % 2; } return o; },
  draw(g, f, age, src, tgt) {
    const s = srcOf(f, src);
    const whirl = (k) => { for (let i = 0; i < 6; i++) { const an = k * 30 + i; g.globalAlpha = 1 - i / 6; dot(g, at(s, 25, 6).x + Math.cos(an) * 10, at(s, 25, 6).y + Math.sin(an) * 5, i ? '#8a5a2b' : '#c9c9d4'); } g.globalAlpha = 1; };
    if (f.k === 'atk') {
      if (age < 0.1) whirl(age);
      shoot(g, f, age, src, tgt, { mx: 28, my: 5, speed: 750, arc: 14,
        fly: (g, x, y) => img(g, renArt().pebble, x, y, 0),
        impact: (g, x, y, k) => { burst(g, x, y, k, 6, 7, STONE, 3); burst(g, x, y + 16, k, 4, 6, ['#d8c9a3', '#a08c66'], 2); } });
      return;
    }
    castLabel(g, f, age, s);
    if (age < 0.25) whirl(age);
    // Rocks rain onto the target area, staggered, each with a dust puff.
    for (let i = 0; i < 6; i++) {
      const t0 = 0.2 + i * 0.06, a = age - t0; if (a < 0) continue;
      const rx = f.x + Math.cos(i * 2.4) * f.r * 0.55, ry = f.y + Math.sin(i * 2.4) * f.r * 0.3;
      if (a < 0.16) { g.save(); g.translate(rx - 30 * (1 - a / 0.16), ry - 140 * (1 - a / 0.16)); g.scale(1.6, 1.6); img(g, renArt().rock, 0, 0, a * 8); g.restore(); }
      else if (a < 0.5) burst(g, rx, ry + 8, (a - 0.16) / 0.34, 7, 8, ['#d8c9a3', '#a08c66', '#8a8a98'], 3, 2);
    }
  },
};

// ======================= Vell (falconer) =======================
const vellArt = lazy(() => ({
  arrow: SPR.custom(14, ({ r, p }) => { r(2, 7, 9, 1, '#8a5a2b'); r(11, 6, 2, 3, '#c9ced6'); p(13, 7, '#ffffff'); p(1, 6, '#5a8a62'); p(2, 6, '#5a8a62'); p(1, 8, '#5a8a62'); p(2, 8, '#5a8a62'); }),
  hawk: [0, 1].map(k => SPR.custom(12, ({ r, p, l }) => { r(4, 5, 4, 3, '#8a6a4a'); r(5, 6, 2, 2, '#e9dcc2'); p(8, 5, '#8a6a4a'); p(9, 6, '#e0a83a'); p(8, 4, '#1a1420'); if (k) { l(4, 5, 0, 1, '#8a6a4a'); l(5, 5, 2, 0, '#6a4a32'); l(7, 5, 9, 1, '#6a4a32'); } else { l(4, 6, 0, 9, '#8a6a4a'); l(6, 7, 3, 10, '#6a4a32'); } p(3, 6, '#6a4a32'); p(2, 7, '#6a4a32'); })),
}));
const vell = {
  life: { atk: 0.45, cast: 1.1 },
  hit: { atk: f => travel(f, 1300, 0.08, 0.2), cast: 0.4 },
  variants: { nohawk: a => { a.r(19, 8, 7, 6, null); a.l(19, 13, 22, 13, null); } },
  pose(atk, cast) { const o = { back: 0, down: 0, v: null }; if (atk != null && atk < 0.1) o.back = 1; if (cast != null && cast < 1.0) o.v = 'nohawk'; return o; },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 6, my: 16, speed: 1300,
        fly: (g, x, y, an) => img(g, vellArt().arrow, x, y, an, 13),
        impact: (g, x, y, k, dir) => sparks(g, x, y, k, 4, -dir, ['#ffffff', '#5a8a62']) });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 }, t = tgt || { x: f.x, y: f.y }, A = vellArt(), sh = at(s, 22, 9);
    castLabel(g, f, age, s);
    const flap = ((age * 16) | 0) % 2;
    if (age < 0.4) { // climb, then dive at the target
      const k = age / 0.4, up = { x: lerp(sh.x, t.x, 0.5), y: Math.min(sh.y, t.y) - 120 };
      const x = k < 0.5 ? lerp(sh.x, up.x, k * 2) : lerp(up.x, t.x, (k - 0.5) * 2), y = k < 0.5 ? lerp(sh.y, up.y, ease(k * 2)) : lerp(up.y, t.y - 16, (k - 0.5) * 2 * (k - 0.5) * 2);
      img(g, A.hawk[k < 0.5 ? flap : 0], x, y, k < 0.5 ? 0 : Math.atan2(t.y - up.y, t.x - up.x) * 0.5);
      if (k > 0.5) for (let i = 1; i < 4; i++) dot(g, x - (t.x - up.x) * 0.03 * i, y - 12 * i, '#ffffff');
    } else if (age < 0.95) {
      const k = (age - 0.4) / 0.55; burst(g, t.x, t.y - 16, k, 8, 10, ['#8a6a4a', '#e9dcc2', '#ffffff'], -6);
      img(g, A.hawk[flap], lerp(t.x, sh.x, ease(k)), lerp(t.y - 16, sh.y, ease(k)) - Math.sin(k * Math.PI) * 50, 0);
    }
  },
};

// ======================= Clatterclaw (teapot hermit crab) =======================
const TEA = ['#c47f3a', '#e0a860', '#8a5a2b'];
const clatterclaw = {
  life: { atk: 0.45, cast: 1.4 },
  hit: { atk: () => 0.14, cast: 0.3 },
  variants: { hidden },
  pose(atk, cast) { const o = { back: 0, down: 0, v: null }; if (atk != null) { if (atk < 0.08) o.back = 1; else if (atk < 0.22) o.back = -3; } if (cast != null && cast < 0.3) o.v = 'hidden'; else if (cast != null && cast < 0.4) o.down = 2; return o; },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      const h = meleeImpact(f, tgt, src);
      if (age >= 0.1 && age < 0.3) { const k = (age - 0.1) / 0.2, o = (1 - Math.min(1, k * 2)) * 10; g.globalAlpha = 1 - k; arcSlash(g, h.x, h.y - o, 8, 200, 340, 0, ['#ffffff', '#d9543a'], 1); arcSlash(g, h.x, h.y + o, 8, 20, 160, 0, ['#ffffff', '#d9543a'], 1); g.globalAlpha = 1; }
      if (age >= 0.14 && age < 0.4) sparks(g, h.x, h.y, (age - 0.14) / 0.26, 4, -h.dir);
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 }, me = liveUnit(ctx, f.src);
    castLabel(g, f, age, s, 0.3);
    if (age < 0.3) { const k = age / 0.3, x = lerp(f.sx, s.x, k), y = lerp(f.sy, s.y, k) - Math.sin(k * Math.PI) * 70; const cv = SPR.champ('clatterclaw').f[s.fl][0]; g.save(); g.translate(x, y - 10); g.rotate((s.fl ? -1 : 1) * k * Math.PI * 2); g.drawImage(cv, -32, -32, 64, 64); g.restore(); }
    if (age >= 0.3 && age < 0.85) {
      const k = (age - 0.3) / 0.55;
      g.globalAlpha = 1 - k; ringPx(g, s.x, s.y + 16, 16 + f.r * ease(k), (16 + f.r * ease(k)) * 0.36, k < 0.5 ? '#e8eef6' : '#3f6fb5', 3); g.globalAlpha = 1;
      burst(g, s.x, s.y, k, 14, 16, TEA, 10, 2);
      for (let i = 0; i < 3; i++) { g.globalAlpha = 1 - k; dot(g, s.x - 10 + i * 10 + Math.sin(k * 8 + i) * 4, s.y - 40 - k * 40, '#e8eef2', 2); } g.globalAlpha = 1;
    }
    for (const [u, p] of foesNear(ctx, me, s.x, s.y, f.r)) if (u.stunT > 0 && age > 0.3) stars(g, p, age);
  },
};

// ======================= Ursel (lumberjack bear) =======================
const CHIPS = ['#c49a6c', '#8a5a2b', '#e9d4b0'];
const urselArt = lazy(() => ({ log: SPR.custom(20, ({ r, e, p }) => { r(8, 1, 4, 18, '#8a5a2b'); r(8, 1, 1, 18, '#a87444'); r(11, 1, 1, 18, '#5e3b1a'); e(9.5, 1, 2, 1, '#e9d4b0'); p(9, 6, '#5e3b1a'); p(10, 12, '#5e3b1a'); }) }));
const ursel = {
  life: { atk: 0.5, cast: 1.2 },
  hit: { atk: () => 0.16, cast: 0.3 },
  variants: { chop: a => { a.l(25, 25, 28, 7, null); a.l(26, 25, 29, 7, null); a.r(26, 4, 6, 7, null); a.l(24, 17, 30, 23, '#8a5a2b'); a.l(24, 18, 30, 24, '#8a5a2b'); a.r(28, 22, 4, 6, '#b7bec8'); a.r(28, 27, 4, 1, '#e6ebf2'); } },
  pose(atk, cast) { const o = { back: 0, down: 0, v: null }; if (atk != null) { if (atk < 0.1) { o.back = 1; o.down = -1; } else if (atk < 0.26) { o.v = 'chop'; o.back = -3; } } if (cast != null && cast < 0.25) o.v = 'chop'; return o; },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      const h = meleeImpact(f, tgt, src);
      if (age >= 0.1 && age < 0.3) arcSlash(g, h.s.x + h.dir * 6, h.s.y - 20, 28, -90, 20, (age - 0.1) / 0.2, ['#ffffff', '#b7bec8'], h.dir);
      if (age >= 0.16 && age < 0.48) burst(g, h.x, h.y, (age - 0.16) / 0.32, 7, 8, CHIPS, 6);
      return;
    }
    const s = src || { x: f.x, y: f.y, fl: 0 }, t = tgt || { x: f.x, y: f.y }, dir = s.fl ? -1 : 1, me = liveUnit(ctx, f.src);
    castLabel(g, f, age, s);
    // Pawprints along the charge, then a felled log topples onto the target.
    if (age < 0.8) for (let i = 0; i < 7; i++) { const q = i / 7; g.globalAlpha = Math.max(0, 0.9 - age) ; const x = lerp(f.sx, s.x, q), y = lerp(f.sy, s.y, q) + 18 + (i % 2 ? 4 : -4); dot(g, x, y, '#4a3324', 2); dot(g, x - 3, y - 4, '#4a3324'); dot(g, x + 3, y - 4, '#4a3324'); }
    g.globalAlpha = 1;
    if (age >= 0.05 && age < 0.9) { const k = Math.min(1, (age - 0.05) / 0.25), an = dir * (Math.PI / 2) * ease(k), fade = age > 0.6 ? 1 - (age - 0.6) / 0.3 : 1; g.globalAlpha = fade; g.save(); g.translate(t.x - dir * 20, t.y + 14); g.rotate(an); g.drawImage(urselArt().log, -20, -40, 40, 40); g.restore(); g.globalAlpha = 1; }
    if (age >= 0.3 && age < 0.7) burst(g, t.x, t.y + 6, (age - 0.3) / 0.4, 12, 14, CHIPS, 8, 2);
    const tu = liveUnit(ctx, f.tgt); if (tgt && tu && tu.stunT > 0 && age > 0.3) stars(g, tgt, age);
  },
};

// ======================= Chime (temple bell) =======================
const GOLD = ['#ffd25a', '#eab36a', '#fff2a8'];
const chime = {
  life: { atk: 0.55, cast: 1.3 },
  hit: { atk: f => travel(f, 800, 0.1, 0.25), cast: null },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.12) o.back = ((atk * 50) | 0) % 2 ? 1 : -1; if (cast != null && cast < 0.3) o.back = ((cast * 40) | 0) % 2 ? 1 : -1; return o; },
  draw(g, f, age, src, tgt, ctx) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 16, my: 12, speed: 800,
        fly: (g, x, y, an) => { for (let i = 0; i < 3; i++) { const r = 6 + i * 4; for (let a = -50; a <= 50; a += 12) { const aa = an + a * Math.PI / 180; dot(g, x - Math.cos(an) * i * 6 + Math.cos(aa) * r * 0.5, y - Math.sin(an) * i * 6 + Math.sin(aa) * r, GOLD[i]); } } },
        impact: (g, x, y, k) => { g.globalAlpha = 1 - k; ringPx(g, x, y, 6 + k * 14, 6 + k * 14, '#ffd25a', 20); g.globalAlpha = 1; } });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 }, me = liveUnit(ctx, f.src);
    castLabel(g, f, age, s);
    // The toll: rings roll out from Chime, and a ghostly bell rings over the target area.
    if (age < 0.6) { const k = age / 0.6; for (let i = 0; i < 3; i++) { const kk = k - i * 0.15; if (kk <= 0) continue; g.globalAlpha = Math.max(0, 1 - kk); ringPx(g, s.x, s.y - 10, 10 + kk * 60, (10 + kk * 60) * 0.6, GOLD[i], 8); } g.globalAlpha = 1; }
    if (age >= 0.1 && age < 1.0) { const k = (age - 0.1) / 0.9; g.globalAlpha = Math.min(1, (1 - k) * 2); const bx = f.x, by = f.y - 60 + Math.min(1, k * 4) * 20; for (let y = 0; y < 14; y++) { const w = 3 + y * 0.6; dot(g, bx - w * U, by + y * U, '#ffd25a'); dot(g, bx + w * U, by + y * U, '#ffd25a'); } line(g, bx - 12 * U, by + 14 * U, bx + 12 * U, by + 14 * U, '#ffd25a'); for (let i = 0; i < 3; i++) { const kk = (k * 3 - i * 0.4) % 1; ringPx(g, f.x, f.y + 12, f.r * kk, f.r * 0.4 * kk, GOLD[i], 6); } g.globalAlpha = 1; }
    // Rooted enemies are held by golden rings at their feet.
    for (const [u, p] of foesNear(ctx, me, f.x, f.y, f.r)) if (u.rootT > 0 && age > 0.1) { ringPx(g, p.x, p.y + 14, 16, 5, '#ffd25a', 10); ringPx(g, p.x, p.y + 6, 13, 4, '#eab36a', 12); }
  },
};

// ======================= Fizzle (young alchemist) =======================
const POT = '#e04fd0', POT_L = '#ff9ef2', GLASS = '#cfeef7';
const fizArt = lazy(() => ({ flask: SPR.custom(8, ({ r, e, p }) => { r(3, 0, 2, 3, GLASS); r(2, 0, 4, 1, '#8a5a2b'); e(3.5, 5, 2.5, 2, GLASS); e(3.5, 5.5, 2, 1.5, POT); p(3, 5, POT_L); }) }));
const fizzle = {
  life: { atk: 0.6, cast: 0.9 },
  hit: { atk: f => travel(f, 700, 0.12, 0.3), cast: null },
  variants: { empty: a => { a.e(25, 22, 3, 3, null); a.r(24, 16, 2, 4, null); a.r(23, 15, 4, 1, null); a.e(25, 23, 2.5, 2, null); } },
  pose(atk, cast) { const o = { back: 0, down: 0, v: null }; if (atk != null && atk < 0.12) o.back = -1; if ((atk != null && atk < 0.35) || (cast != null && cast < 0.5)) o.v = 'empty'; return o; },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 25, my: 20, speed: 700, arc: 16,
        fly: (g, x, y, an, k, a) => img(g, fizArt().flask, x, y, a * 18),
        impact: (g, x, y, k) => { burst(g, x, y, k, 8, 9, [POT, POT_L, GLASS], 4); for (let i = 0; i < 3; i++) { g.globalAlpha = 1 - k; ringPx(g, x - 8 + i * 8, y - 6 - k * 20 - i * 4, 2, 2, POT_L, 60); } g.globalAlpha = 1; } });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 }, m = at(s, 25, 20);
    castLabel(g, f, age, s);
    if (age < 0.3) { const k = age / 0.3; g.save(); g.translate(lerp(m.x, f.x, k), lerp(m.y, f.y, k) - Math.sin(k * Math.PI) * 80); g.scale(1.6, 1.6); img(g, fizArt().flask, 0, 0, age * 20); g.restore(); }
    else if (age < 0.9) { const k = (age - 0.3) / 0.6; burst(g, f.x, f.y, k, 16, f.r / U * 0.7, [POT, POT_L, GLASS, '#8be34a'], 6, 2); }
  },
  // The fizzing puddle: magenta with rising pink and green bubbles.
  field(g, eff, now) {
    const r = eff.r;
    g.fillStyle = POT + '88'; g.beginPath(); g.ellipse(eff.x, eff.y, r, r * 0.6, 0, 0, 7); g.fill();
    ringPx(g, eff.x, eff.y, r, r * 0.6, POT_L, 5);
    for (let i = 0; i < 8; i++) { const ph = (now * 1.2 + i * 0.13) % 1, an = i * 2.4, d = r * (0.2 + (i % 4) * 0.18); g.globalAlpha = 1 - ph; ringPx(g, eff.x + Math.cos(an) * d, eff.y + Math.sin(an) * d * 0.6 - ph * 24, 2 + ph * 2, 2 + ph * 2, i % 3 ? POT_L : '#8be34a', 45); g.globalAlpha = 1; }
  },
};

// ======================= Gloam (lighthouse keeper) =======================
const LIGHT = '#ffd25a', LIGHT_W = '#fff6c4';
const gloam = {
  life: { atk: 0.45, cast: 1.4 },
  hit: { atk: f => travel(f, 1400, 0.06, 0.16), cast: null },
  pose(atk, cast) { const o = { back: 0, down: 0 }; if (atk != null && atk < 0.1) o.back = 1; if (cast != null && cast < 0.25) o.down = -1; return o; },
  draw(g, f, age, src, tgt) {
    if (f.k === 'atk') {
      shoot(g, f, age, src, tgt, { mx: 25, my: 21, speed: 1400,
        muzzle: (g, m, k) => glint(g, m.x, m.y, LIGHT),
        fly: (g, x, y, an) => { for (let i = 0; i < 6; i++) dot(g, x - Math.cos(an) * i * 4, y - Math.sin(an) * i * 4, i < 2 ? LIGHT_W : LIGHT); },
        impact: (g, x, y, k) => burst(g, x, y, k, 8, 8, [LIGHT, LIGHT_W]) });
      return;
    }
    const s = src || { x: f.sx, y: f.sy, fl: 0 }, m = at(s, 25, 21), t = tgt || { x: f.x, y: f.y };
    castLabel(g, f, age, s);
    if (age < 0.15) glint(g, m.x, m.y, LIGHT_W);
    // A lighthouse beam sweeps onto the ally, then a ring of light circles them as the shield lands.
    if (age >= 0.05 && age < 0.55) { const k = (age - 0.05) / 0.5, an = Math.atan2(t.y - 20 - m.y, t.x - m.x), d = Math.hypot(t.x - m.x, t.y - 20 - m.y), w = 26; g.globalAlpha = 0.45 * (1 - k); g.fillStyle = LIGHT; g.beginPath(); g.moveTo(m.x, m.y); g.lineTo(m.x + Math.cos(an) * d - Math.sin(an) * w, m.y + Math.sin(an) * d + Math.cos(an) * w); g.lineTo(m.x + Math.cos(an) * d + Math.sin(an) * w, m.y + Math.sin(an) * d - Math.cos(an) * w); g.closePath(); g.fill(); g.globalAlpha = 1; }
    if (age >= 0.25 && age < 1.4) { const k = (age - 0.25) / 1.15; g.globalAlpha = 1 - k * 0.8; ringPx(g, t.x, t.y + 4, 26, 30, LIGHT, 12); for (let i = 0; i < 4; i++) { const a = age * 5 + i * Math.PI / 2; dot(g, t.x + Math.cos(a) * 26, t.y + 4 + Math.sin(a) * 30, LIGHT_W, 2); } g.globalAlpha = 1; }
  },
};

const BY = { harpa, tollgate, ferra, mothwick, burrowgast, inkwell, orrery, cogsley, pell, galefinch, sam, krit, dirtydom, rennet, vell, clatterclaw, ursel, chime, fizzle, gloam };
const variantCache = {};
return {
  has: id => !!BY[id],
  get: id => BY[id],
  white,
  // Sprite for a pose: a named variant (built lazily from the base art), or null for the normal idle frames.
  sprite(id, fl, pose) {
    const A = BY[id]; if (!A || !pose || !pose.v || !A.variants || !A.variants[pose.v]) return null;
    const key = id + ':' + pose.v;
    if (!variantCache[key]) { const c = SPR.custom(32, a => { SPR.drawChamp(id, a); A.variants[pose.v](a); }); variantCache[key] = [c, flipC(c)]; }
    return variantCache[key][fl];
  },
  // Outline under the sprite while a cast's buff holds: call before drawing the sprite.
  aura(g, id, castAge, unit, cv, x, y) { const A = BY[id]; const o = A && A.aura && castAge != null ? A.aura(castAge, unit) : null; if (o) outline(g, cv, x, y, o.col, o.a); },
  flash(id, f, age) { const A = BY[id]; if (!A) return false; const h = f.k === 'atk' ? A.hit.atk(f) : A.hit.cast; return h != null && age >= h && age < h + 0.06; },
  offset: (pose, fl) => ({ dx: (fl ? 1 : -1) * (pose.back || 0) * U, dy: (pose.down || 0) * U }),
};
})();

window.ANIM = ANIM;
