// OMM Phase 0 — deterministic match simulation + draft AI. No DOM here, so it runs in Node too.
(function (root) {
'use strict';

function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ROLES = ['Top', 'Jungle', 'Mid', 'Carry', 'Support'];

const CLASSES = {
  Tank:     { hp: 1050, dmg: 40, range: 42,  as: 0.8,  ms: 104, armor: 34, hpG: 115, dmgG: 4 },
  Fighter:  { hp: 860,  dmg: 56, range: 42,  as: 0.9,  ms: 110, armor: 24, hpG: 95,  dmgG: 6 },
  Assassin: { hp: 660,  dmg: 64, range: 40,  as: 1.0,  ms: 118, armor: 14, hpG: 72,  dmgG: 7 },
  Mage:     { hp: 580,  dmg: 42, range: 175, as: 0.75, ms: 104, armor: 10, hpG: 62,  dmgG: 5 },
  Marksman: { hp: 580,  dmg: 50, range: 195, as: 0.95, ms: 104, armor: 10, hpG: 62,  dmgG: 7 },
  Support:  { hp: 680,  dmg: 30, range: 155, as: 0.75, ms: 108, armor: 16, hpG: 72,  dmgG: 3 },
};

// Who each class is good against (12% more damage).
const COUNTERS = {
  Tank: ['Assassin', 'Fighter'],
  Fighter: ['Marksman', 'Support'],
  Assassin: ['Mage', 'Marksman'],
  Mage: ['Tank', 'Fighter'],
  Marksman: ['Tank'],
  Support: ['Assassin'],
};

const CHAMPS = [
  { id: 'tollgate', name: 'Tollgate', cls: 'Tank', roles: ['Top', 'Support'], tags: ['frontline', 'peel', 'engage'], color: '#8a93a0',
    ab: { k: 'fortify', name: 'Drop the Portcullis', cd: 14, shield: 420, taunt: 1.4, radius: 110 },
    desc: 'Slams its visor shut for a big shield and taunts every enemy nearby onto itself.' },
  { id: 'ferra', name: 'Ferra', cls: 'Fighter', roles: ['Top', 'Jungle'], tags: ['split', 'sustain'], color: '#3f8a8e',
    ab: { k: 'dash', name: 'Undertow', cd: 8, range: 190, power: 115, heal: 0.6 },
    desc: 'Drives forward behind a sweep of the oar, hitting the target and healing for half the damage.' },
  { id: 'mothwick', name: 'Mothwick', cls: 'Assassin', roles: ['Jungle', 'Mid'], tags: ['burst', 'pick'], color: '#a58b6b',
    ab: { k: 'blink', name: 'Snuff', cd: 12, range: 360, power: 170, execute: true },
    desc: 'Flutters to a wounded enemy from long range. Double damage to anyone under 40% health.' },
  { id: 'burrowgast', name: 'Burrowgast', cls: 'Fighter', roles: ['Jungle', 'Top'], tags: ['engage', 'dive'], color: '#e0a83a',
    ab: { k: 'dash', name: 'Tunnel Up', cd: 10, range: 240, power: 90, stun: 1.0 },
    desc: 'Digs under and bursts out beneath the target, knocking them flat.' },
  { id: 'inkwell', name: 'Inkwell', cls: 'Mage', roles: ['Mid', 'Support'], tags: ['zone', 'scaling'], color: '#4752a0', scale: 1.25,
    ab: { k: 'field', name: 'Blot', cd: 11, range: 230, radius: 100, power: 38, dur: 4 },
    desc: 'Splashes a pool of living ink that burns anyone standing in it. Gets stronger with gold.' },
  { id: 'orrery', name: 'Orrery', cls: 'Mage', roles: ['Mid'], tags: ['burst', 'teamfight'], color: '#d8a73b',
    ab: { k: 'nuke', name: 'Conjunction', cd: 10, range: 240, radius: 95, power: 140 },
    desc: 'Aligns three planets over a spot and drops them on every enemy in the blast.' },
  { id: 'harpa', name: 'Harpa', cls: 'Marksman', roles: ['Carry', 'Support'], tags: ['pick', 'safe'], color: '#e9b72f',
    ab: { k: 'root', name: 'Tether Line', cd: 10, range: 280, dur: 1.3, power: 60 },
    desc: 'Fires a roped harpoon that pins a target in place, setting up kills.' },
  { id: 'cogsley', name: 'Cogsley', cls: 'Marksman', roles: ['Carry'], tags: ['scaling', 'dps'], color: '#b8643a', scale: 1.35, early: 0.93,
    ab: { k: 'rapid', name: 'Overwind', cd: 12, dur: 4, mult: 2.0 },
    desc: 'Cranks its key to the limit and fires twice as fast. Weak early, the best damage late.' },
  { id: 'pell', name: 'Pell', cls: 'Support', roles: ['Support'], tags: ['sustain'], color: '#f4b322',
    ab: { k: 'heal', name: 'Honey Swarm', cd: 10, radius: 230, power: 180 },
    desc: 'Releases the swarm to heal every ally nearby. Wins long fights.' },
  { id: 'galefinch', name: 'Galefinch', cls: 'Support', roles: ['Support', 'Mid'], tags: ['peel', 'sustain'], color: '#48c07a',
    ab: { k: 'shield', name: 'Updraft', cd: 7, range: 280, power: 320 },
    desc: 'Sends a gust to the ally in the most danger, wrapping them in a wind shield.' },
  { id: 'sam', name: 'Sam', cls: 'Assassin', roles: ['Jungle', 'Mid'], tags: ['burst', 'dive'], color: '#f08a2c',
    ab: { k: 'blink', name: 'Nine Lives Pounce', cd: 11, range: 320, power: 205 },
    desc: 'An orange tabby who wiggles, then pounces on the weakest enemy in reach and rakes them with both paws.' },
  { id: 'krit', name: 'Krit', cls: 'Fighter', roles: ['Top', 'Jungle'], tags: ['engage', 'frontline'], color: '#8b1e2b',
    ab: { k: 'slam', name: 'Grave Rise', cd: 12, range: 200, radius: 90, stun: 1.0, power: 90 },
    desc: 'An undead warrior who drives his greatsword into the ground; skeletal hands burst up and hold every enemy nearby.' },
  { id: 'dirtydom', name: 'DirtyDom', cls: 'Mage', roles: ['Mid', 'Support'], tags: ['poke'], color: '#4b2a6b',
    ab: { k: 'bolt', name: 'Hexfire Lance', cd: 5, range: 330, power: 125 },
    desc: 'An undead arcane mage who hurls a lance of green hexfire at the closest enemy, again and again.' },
  { id: 'rennet', name: 'Rennet', cls: 'Marksman', roles: ['Carry', 'Mid'], tags: ['poke', 'siege'], color: '#5a7a3a', siege: 1.25,
    ab: { k: 'nuke', name: 'Rockslide', cd: 9, range: 260, radius: 70, power: 95 },
    desc: 'A goat slinger who whirls a fistful of stones onto a cluster of enemies. Tears down towers fast.' },
  { id: 'vell', name: 'Vell', cls: 'Marksman', roles: ['Carry'], tags: ['pick', 'safe'], color: '#3f6a4a',
    ab: { k: 'bolt', name: 'Stoop', cd: 7, range: 370, power: 135 },
    desc: 'A hooded falconer whose hawk dives on the nearest enemy from long range.' },
  { id: 'clatterclaw', name: 'Clatterclaw', cls: 'Tank', roles: ['Top', 'Support'], tags: ['engage', 'frontline'], color: '#d9543a',
    ab: { k: 'slam', name: 'Teapot Tumble', cd: 12, range: 210, radius: 85, stun: 1.1, power: 75 },
    desc: 'A hermit crab in a porcelain teapot that cannonballs onto the biggest cluster and stuns everyone it lands on.' },
  { id: 'ursel', name: 'Ursel', cls: 'Fighter', roles: ['Jungle', 'Top'], tags: ['engage', 'dive'], color: '#c0392b',
    ab: { k: 'dash', name: 'Timber!', cd: 10, range: 230, power: 95, stun: 0.8 },
    desc: 'A lumberjack bear who charges in and chops a target down, knocking them flat.' },
  { id: 'chime', name: 'Chime', cls: 'Support', roles: ['Support', 'Mid'], tags: ['engage', 'pick'], color: '#c98a3a',
    ab: { k: 'root', name: 'Toll the Bell', cd: 11, range: 285, dur: 2.0, power: 60, aoe: 80 },
    desc: 'A living temple bell whose toll rings out and roots every enemy in an area.' },
  { id: 'fizzle', name: 'Fizzle', cls: 'Mage', roles: ['Mid'], tags: ['scaling', 'zone'], color: '#e04fd0', scale: 1.3,
    ab: { k: 'field', name: 'Volatile Flask', cd: 12, range: 225, radius: 95, power: 48, dur: 4 },
    desc: 'A young alchemist who smashes a flask into a fizzing puddle that burns anyone standing in it. Gets much stronger with gold.' },
  { id: 'gloam', name: 'Gloam', cls: 'Support', roles: ['Support', 'Mid'], tags: ['peel', 'sustain'], color: '#2f4a6b',
    ab: { k: 'shield', name: 'Beacon', cd: 6, range: 270, power: 330 },
    desc: 'An old lighthouse keeper who swings his lantern beam onto the ally in the most danger, shielding them.' },
];
const CHAMP = Object.fromEntries(CHAMPS.map(c => [c.id, c]));

// ---------------- Items ----------------
// Bought only at the fountain (after a recall, a respawn, or at the start). Stats: hp, dmg (attack damage),
// ap (ability power, added to the ability multiplier), as (attack speed, +fraction), armor, ms (move speed),
// ls (lifesteal on basic attacks). `from`: components it builds out of; they are consumed and their cost is credited.
// Icons: src/item-icons.js.
const ITEMS = [
  // Components
  { id: 'shortblade', name: 'Tin Shortblade', tier: 1, cost: 350, s: { dmg: 10 }, desc: 'A plain, honest edge.' },
  { id: 'acorn', name: 'Ruby Acorn', tier: 1, cost: 400, s: { hp: 140 }, desc: 'Grows a little sturdier every season.' },
  { id: 'pebble', name: 'Glow Pebble', tier: 1, cost: 400, s: { ap: 0.22 }, desc: 'Hums when a spell is near.' },
  { id: 'vest', name: 'Quilted Vest', tier: 1, cost: 300, s: { armor: 14 }, desc: 'Layers of stitched sailcloth.' },
  { id: 'feather', name: 'Wind Feather', tier: 1, cost: 350, s: { as: 0.15 }, desc: 'Never quite stops moving.' },
  { id: 'sandals', name: 'Worn Sandals', tier: 1, cost: 300, s: { ms: 10 }, desc: 'Comfortable. Mostly.' },
  // Boots
  { id: 'galeboots', name: 'Galeweave Boots', tier: 2, cost: 750, from: ['sandals'], s: { ms: 22, as: 0.12 }, desc: 'Stitched from a storm front.' },
  { id: 'ironshod', name: 'Ironshod Treads', tier: 2, cost: 750, from: ['sandals'], s: { ms: 20, armor: 14 }, desc: 'Heavy, but nothing knocks you over.' },
  // Core items, one per class
  { id: 'bastion', name: 'Harbor Bastion', tier: 2, cost: 1250, from: ['acorn', 'vest'], s: { hp: 430, armor: 28 }, desc: 'A seawall you can carry.' },
  { id: 'cleaver', name: 'Lantern Cleaver', tier: 2, cost: 1300, from: ['shortblade', 'acorn'], s: { dmg: 22, hp: 220, ls: 0.1 }, desc: 'Its lantern burns brighter with every hit.' },
  { id: 'dirk', name: 'Nightglass Dirk', tier: 2, cost: 1250, from: ['shortblade', 'pebble'], s: { dmg: 24, ap: 0.3, ms: 6 }, desc: 'Black glass that drinks the light.' },
  { id: 'codex', name: 'Inkstone Codex', tier: 2, cost: 1300, from: ['pebble', 'pebble'], s: { ap: 0.8, hp: 60 }, desc: 'The ink is still wet. It always is.' },
  { id: 'bow', name: 'Clockspring Bow', tier: 2, cost: 1350, from: ['shortblade', 'feather'], s: { dmg: 22, as: 0.3 }, desc: 'Wind it once, fire all day.' },
  { id: 'censer', name: 'Hive Censer', tier: 2, cost: 1100, from: ['acorn', 'pebble'], s: { hp: 220, ap: 0.55 }, desc: 'Smoke that calms bees and allies alike.' },
  // Legendary
  { id: 'heart', name: 'Colossus Heart', tier: 3, cost: 2000, s: { hp: 800, armor: 22 }, desc: 'Still beating, somewhere deep in the stone.' },
  { id: 'orb', name: 'Starfall Orb', tier: 3, cost: 2000, s: { ap: 1.2, hp: 150 }, desc: 'A pocket of night sky, falling slowly.' },
  { id: 'tempest', name: 'Tempest String', tier: 3, cost: 2100, s: { dmg: 38, as: 0.3, ls: 0.08 }, desc: 'Every shot cracks like thunder.' },
  { id: 'ember', name: 'Ember Edge', tier: 3, cost: 2000, s: { dmg: 46, ms: 10, ls: 0.06 }, desc: 'Forged in the Ember base, never cooled.' },
];
const ITEM = Object.fromEntries(ITEMS.map(i => [i.id, i]));
// Build order per class: components, core item, boots, then legendaries.
const BUILDS = {
  Tank:     ['acorn', 'vest', 'bastion', 'sandals', 'ironshod', 'heart', 'orb'],
  Fighter:  ['shortblade', 'acorn', 'cleaver', 'sandals', 'ironshod', 'ember', 'heart'],
  Assassin: ['shortblade', 'pebble', 'dirk', 'sandals', 'galeboots', 'ember', 'orb'],
  Mage:     ['pebble', 'pebble', 'codex', 'sandals', 'ironshod', 'orb', 'heart'],
  Marksman: ['shortblade', 'feather', 'bow', 'sandals', 'galeboots', 'tempest', 'ember'],
  Support:  ['acorn', 'pebble', 'censer', 'sandals', 'ironshod', 'orb', 'heart'],
};
const ITEM_SLOTS = 6;

// ---------------- Map ----------------
// A 1600 x 1600 three-lane map: Tide's base bottom-left, Ember's top-right, the river on the x = y diagonal.
// Terrain is mirrored across the river ((x, y) -> (y, x)), so both sides get the same walls. Walls are capsules
// (a segment with a radius); they block movement, and champions path around them (see Nav below). One jungle
// quadrant is authored by hand and reflected into the other three, so every lane edge, chokepoint and pit approach
// has a twin on the other side and on the other half of the same side.
const MAP = 1600;
const BASE = [{ x: 170, y: 1430 }, { x: 1430, y: 170 }];
const LANES = {
  top: [BASE[0], { x: 170, y: 330 }, { x: 330, y: 170 }, BASE[1]],
  mid: [BASE[0], BASE[1]],
  bot: [BASE[0], { x: 1270, y: 1430 }, { x: 1430, y: 1270 }, BASE[1]],
};
const LANE_NAMES = ['top', 'mid', 'bot'];
const PITS = {
  warden: { x: 1110, y: 1110, name: 'Warden' },
  colossus: { x: 490, y: 490, name: 'Colossus' },
};
// Tide's top-side jungle quadrant (between the top lane, mid and the river). [x1, y1, x2, y2, radius]
const JUNGLE_WALLS = [
  [310, 1010, 310, 860, 30],    // top lane edge, base end
  [310, 730, 310, 520, 30],     // top lane edge, river end (gaps on both sides lead into the jungle)
  [470, 950, 570, 850, 30],     // mid lane edge
  [420, 735, 500, 655, 32],     // jungle core: splits the camp clearing from the river path
  [575, 765, 575, 765, 26],     // rock between the core and mid: a one-champion chokepoint
];
const RIVER_ROCKS = [
  [380, 380, 0, 0, 38], [600, 600, 0, 0, 38],          // the Colossus pit, open toward both jungles
];
// The base rampart: walls between the three lane gates (this one and its twin across the base diagonal).
const BASE_WALLS = [[260, 1152, 302, 1170, 26]];
const reflR = w => [MAP - w[1], MAP - w[0], MAP - w[3], MAP - w[2], w[4]]; // across Tide's base diagonal (top <-> bot side)
const reflM = w => [w[1], w[0], w[3], w[2], w[4]];                         // across the river (Tide <-> Ember)
const WALLS = (() => {
  const blue = [...JUNGLE_WALLS, ...BASE_WALLS].flatMap(w => [w, reflR(w)]), out = [];
  for (const w of blue) out.push(w, reflM(w));
  for (const w of RIVER_ROCKS) { const p = w[2] || w[3] ? w : [w[0], w[1], w[0], w[1], w[4]]; out.push(p, reflR(p)); }
  return out.map(w => ({ ax: w[0], ay: w[1], bx: w[2], by: w[3], r: w[4] }));
})();
const CAMPS = [
  [{ x: 420, y: 880 }, { x: 720, y: 1180 }],
  [{ x: 880, y: 420 }, { x: 1180, y: 720 }],
];

// Distance with plain IEEE arithmetic (exact in every JS engine). The built-in hypot is allowed to round differently in
// Safari and Chrome, which would let a replay on a phone drift from the server's result.
function hyp(x, y) { return Math.sqrt(x * x + y * y); }
function laneLen(path) { let l = 0; for (let i = 1; i < path.length; i++) l += hyp(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y); return l; }
const LANE_LEN = Object.fromEntries(LANE_NAMES.map(n => [n, laneLen(LANES[n])]));
// Point at fraction s (0 = blue base, 1 = red base) along a lane.
function lanePoint(lane, s) {
  const p = LANES[lane]; let d = Math.max(0, Math.min(1, s)) * LANE_LEN[lane];
  for (let i = 1; i < p.length; i++) {
    const seg = hyp(p[i].x - p[i - 1].x, p[i].y - p[i - 1].y);
    if (d <= seg || i === p.length - 1) { const f = seg ? Math.min(1, d / seg) : 0; return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * f, y: p[i - 1].y + (p[i].y - p[i - 1].y) * f }; }
    d -= seg;
  }
  return { x: p[p.length - 1].x, y: p[p.length - 1].y };
}
// Approximate fraction along lane for a point (projection on nearest segment).
function laneParam(lane, x, y) {
  const p = LANES[lane]; let best = 1e9, bs = 0, acc = 0;
  for (let i = 1; i < p.length; i++) {
    const ax = p[i - 1].x, ay = p[i - 1].y, bx = p[i].x, by = p[i].y;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, seg = Math.sqrt(L2);
    let f = ((x - ax) * dx + (y - ay) * dy) / L2; f = Math.max(0, Math.min(1, f));
    const d = hyp(ax + dx * f - x, ay + dy * f - y);
    if (d < best) { best = d; bs = (acc + seg * f) / LANE_LEN[lane]; }
    acc += seg;
  }
  return bs;
}
// A distance along a lane (map units) as a fraction of that lane.
const laneFrac = (lane, d) => d / LANE_LEN[lane];
const dist = (a, b) => hyp(a.x - b.x, a.y - b.y);

// ---------------- Nav: walls and pathing ----------------
// Units are kept CLEAR map units away from every wall's surface and inside the map's border. Movement goes straight
// when the way is open; otherwise it heads for the next node of a small waypoint graph built around the walls
// (corners of every wall, points along each lane, camps, pits, bases), with shortest routes worked out once.
// Everything here is plain arithmetic on fixed data, so the server and every browser path identically.
const CLEAR = 12, EDGE = 80;
function segPt(ax, ay, bx, by, px, py) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let f = L2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; f = f < 0 ? 0 : f > 1 ? 1 : f;
  return hyp(ax + dx * f - px, ay + dy * f - py);
}
// Shortest distance between segments a-b and c-d.
function segSeg(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1x = bx - ax, d1y = by - ay, d2x = dx - cx, d2y = dy - cy;
  const den = d1x * d2y - d1y * d2x;
  if (den !== 0) {
    const t = ((cx - ax) * d2y - (cy - ay) * d2x) / den, u = ((cx - ax) * d1y - (cy - ay) * d1x) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(segPt(cx, cy, dx, dy, ax, ay), segPt(cx, cy, dx, dy, bx, by), segPt(ax, ay, bx, by, cx, cy), segPt(ax, ay, bx, by, dx, dy));
}
const inBounds = (x, y) => x >= EDGE + CLEAR && y >= EDGE + CLEAR && x <= MAP - EDGE - CLEAR && y <= MAP - EDGE - CLEAR;
// The wall a point is stuck in (closer than CLEAR to it), or null.
function wallAt(x, y, pad) {
  for (const w of WALLS) if (segPt(w.ax, w.ay, w.bx, w.by, x, y) < w.r + CLEAR + (pad || 0)) return w;
  return null;
}
const walkable = (x, y) => inBounds(x, y) && !wallAt(x, y);
// Can a unit walk straight from a to b?
function clearLine(ax, ay, bx, by) {
  for (const w of WALLS) if (segSeg(ax, ay, bx, by, w.ax, w.ay, w.bx, w.by) < w.r + CLEAR) return false;
  return true;
}
// Push a point out of any wall it is inside and back inside the border.
function unstick(u) {
  for (let k = 0; k < 3; k++) {
    const w = wallAt(u.x, u.y); if (!w) break;
    const dx = w.bx - w.ax, dy = w.by - w.ay, L2 = dx * dx + dy * dy;
    let f = L2 > 0 ? ((u.x - w.ax) * dx + (u.y - w.ay) * dy) / L2 : 0; f = f < 0 ? 0 : f > 1 ? 1 : f;
    const cx = w.ax + dx * f, cy = w.ay + dy * f; let nx = u.x - cx, ny = u.y - cy, d = hyp(nx, ny);
    if (d < 1e-6) { nx = -dy; ny = dx; d = hyp(nx, ny) || 1; if (!L2) { nx = 1; ny = 0; d = 1; } }
    const R = w.r + CLEAR + 0.5;
    u.x = cx + nx / d * R; u.y = cy + ny / d * R;
  }
  const lo = EDGE + CLEAR, hi = MAP - EDGE - CLEAR;
  if (u.x < lo) u.x = lo; else if (u.x > hi) u.x = hi;
  if (u.y < lo) u.y = lo; else if (u.y > hi) u.y = hi;
}
const NAV = (() => {
  const pts = [], add = (x, y) => { x = Math.round(x); y = Math.round(y); if (walkable(x, y) && !wallAt(x, y, 4) && !pts.some(p => Math.abs(p.x - x) < 24 && Math.abs(p.y - y) < 24)) pts.push({ x, y }); };
  // Around each wall: beyond both ends and to both sides of each end and the middle.
  for (const w of WALLS) {
    const dx = w.bx - w.ax, dy = w.by - w.ay, L = hyp(dx, dy), ux = L ? dx / L : 1, uy = L ? dy / L : 0, nx = -uy, ny = ux, R = w.r + CLEAR + 22;
    for (const [px, py, s] of [[w.ax, w.ay, -1], [w.bx, w.by, 1]]) {
      add(px + ux * R * s, py + uy * R * s);
      add(px + (ux * s + nx) * R * 0.75, py + (uy * s + ny) * R * 0.75);
      add(px + (ux * s - nx) * R * 0.75, py + (uy * s - ny) * R * 0.75);
    }
    if (L > 120) { add((w.ax + w.bx) / 2 + nx * R, (w.ay + w.by) / 2 + ny * R); add((w.ax + w.bx) / 2 - nx * R, (w.ay + w.by) / 2 - ny * R); }
  }
  for (const l of LANE_NAMES) for (let s = 0; s <= 1.0001; s += 0.05) { const p = lanePoint(l, s); add(p.x, p.y); }
  for (const c of [...CAMPS.flat(), ...Object.values(PITS), ...BASE]) add(c.x, c.y);
  const n = pts.length, D = new Float64Array(n * n), NX = new Int16Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    D[i * n + j] = i === j ? 0 : clearLine(pts[i].x, pts[i].y, pts[j].x, pts[j].y) ? dist(pts[i], pts[j]) : Infinity;
    NX[i * n + j] = D[i * n + j] < Infinity ? j : -1;
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const ik = D[i * n + k]; if (ik === Infinity) continue;
    for (let j = 0; j < n; j++) { const v = ik + D[k * n + j]; if (v < D[i * n + j]) { D[i * n + j] = v; NX[i * n + j] = NX[i * n + k]; } }
  }
  return { pts, n, D, NX, vis: new Map() };
})();
// Nodes in sight of a 20-unit cell (seen from its centre, or the nearest open spot to it), cached per cell.
const NAV_CELL = 20, NAV_SEE = 650;
function navVisible(x, y) {
  const cx = Math.floor(x / NAV_CELL), cy = Math.floor(y / NAV_CELL), key = cy * 1000 + cx;
  let v = NAV.vis.get(key); if (v) return v;
  let px = (cx + 0.5) * NAV_CELL, py = (cy + 0.5) * NAV_CELL;
  if (!walkable(px, py)) {
    const p = { x: px, y: py }; unstick(p); px = p.x; py = p.y;
  }
  v = [];
  for (let i = 0; i < NAV.n; i++) { const q = NAV.pts[i]; if (hyp(q.x - px, q.y - py) < NAV_SEE && clearLine(px, py, q.x, q.y)) v.push(i); }
  NAV.vis.set(key, v); return v;
}
// Where to walk next to get from (x, y) to (tx, ty).
function navNext(x, y, tx, ty) {
  if (clearLine(x, y, tx, ty)) return null;
  const A = navVisible(x, y), B = navVisible(tx, ty), n = NAV.n, D = NAV.D, cand = [];
  for (const a of A) {
    const pa = NAV.pts[a], da = hyp(pa.x - x, pa.y - y);
    let best = Infinity;
    for (const b of B) { const pb = NAV.pts[b], v = D[a * n + b] + hyp(pb.x - tx, pb.y - ty); if (v < best) best = v; }
    if (best < Infinity) cand.push({ a, c: da + best });
  }
  cand.sort((p, q) => p.c - q.c || p.a - q.a);
  for (let i = 0; i < cand.length && i < 6; i++) {
    const p = NAV.pts[cand[i].a];
    if (hyp(p.x - x, p.y - y) < 6) continue; // standing on it: the next node is in the list too
    if (clearLine(x, y, p.x, p.y)) return p;
  }
  return cand.length ? NAV.pts[cand[0].a] : null;
}

function landmark(x, y) {
  if (dist({ x, y }, PITS.warden) < 180) return 'the Warden pit';
  if (dist({ x, y }, PITS.colossus) < 180) return 'the Colossus pit';
  if (dist({ x, y }, BASE[0]) < 300) return 'the Tide base';
  if (dist({ x, y }, BASE[1]) < 300) return 'the Ember base';
  let bl = null, bd = 1e9;
  for (const l of LANE_NAMES) { const s = laneParam(l, x, y), p = lanePoint(l, s), d = dist(p, { x, y }); if (d < bd) { bd = d; bl = l; } }
  if (bd < 110) return bl + ' lane';
  if (Math.abs(x - y) < 90) return 'the river';
  return 'the jungle';
}

const TEAM_NAMES = ['Tide', 'Ember'];

// ---------------- Rosters ----------------
const HANDLES = ['Pivot', 'Nox', 'Kettle', 'Sable', 'Juno', 'Brisk', 'Moth', 'Corvo', 'Tessel', 'Lark', 'Quarry', 'Fen', 'Halyard', 'Wick', 'Ossa',
  'Rune', 'Cobalt', 'Mire', 'Talon', 'Dusk', 'Ferro', 'Pip', 'Vantage', 'Hollow', 'Sprig', 'Atlas', 'Gale', 'Marlo', 'Ziggy', 'Reef', 'Basalt',
  'Tock', 'Nimbus', 'Cairn', 'Lumo', 'Spoke', 'Delta', 'Yarrow', 'Flint', 'Echo'];
const STATS = ['MEC', 'LAN', 'TF', 'MAC', 'CON', 'COM'];
const STAT_NAMES = { MEC: 'Mechanics', LAN: 'Laning', TF: 'Teamfighting', MAC: 'Macro', CON: 'Consistency', COM: 'Communication' };
const OVR_W = {
  Top:     { MEC: .22, LAN: .25, TF: .2,  MAC: .13, CON: .1,  COM: .1 },
  Jungle:  { MEC: .15, LAN: .05, TF: .2,  MAC: .3,  CON: .1,  COM: .2 },
  Mid:     { MEC: .3,  LAN: .2,  TF: .2,  MAC: .1,  CON: .1,  COM: .1 },
  Carry:   { MEC: .3,  LAN: .2,  TF: .25, MAC: .05, CON: .15, COM: .05 },
  Support: { MEC: .1,  LAN: .1,  TF: .2,  MAC: .2,  CON: .1,  COM: .3 },
};
const CLUBS = ['Harbor Lynx', 'Static Owls', 'Iron Pines', 'Velvet Ruin', 'Crater Kings', 'Paper Tigers', 'Low Orbit', 'Glass Cannons', 'Salt Mile', 'North Lantern'];

function makeRoster(rng, used) {
  const players = ROLES.map(role => {
    let h; do { h = HANDLES[Math.floor(rng() * HANDLES.length)]; } while (used.has(h)); used.add(h);
    const pool = CHAMPS.filter(c => c.roles.includes(role)).map(c => c.id);
    const mastery = [];
    const n = 2 + (rng() < 0.4 ? 1 : 0);
    while (mastery.length < Math.min(n, pool.length)) { const c = pool[Math.floor(rng() * pool.length)]; if (!mastery.includes(c)) mastery.push(c); }
    const base = 50 + rng() * 28, st = {};
    for (const k of STATS) st[k] = base + (rng() + rng() + rng() - 1.5) * 16;
    st[STATS[Math.floor(rng() * STATS.length)]] += 12 + rng() * 14;
    for (const k of STATS) st[k] = Math.round(Math.max(25, Math.min(99, st[k])));
    const mast = {}; for (const id of mastery) mast[id] = 60 + Math.floor(rng() * 41);
    const W = OVR_W[role];
    const rating = Math.round(STATS.reduce((a, k) => a + st[k] * W[k], 0));
    return { name: h, role, rating, stats: st, mastery, mast };
  });
  return players;
}

// ---------------- Draft ----------------
// 20 champions: 3 bans and 5 picks per side (bans, picks, bans, picks). No champion can be taken twice.
const DRAFT_ORDER = [
  ['ban', 0], ['ban', 1], ['ban', 0], ['ban', 1],
  ['pick', 0], ['pick', 1], ['pick', 1], ['pick', 0], ['pick', 0], ['pick', 1],
  ['ban', 1], ['ban', 0],
  ['pick', 1], ['pick', 0], ['pick', 0], ['pick', 1],
];
function newDraft() { return { bans: [[], []], picks: [[], []], step: 0 }; }
function available(d) { const taken = new Set([...d.bans[0], ...d.bans[1], ...d.picks[0], ...d.picks[1]]); return CHAMPS.filter(c => !taken.has(c.id)); }
function counters(a, b) { return COUNTERS[a.cls].includes(b.cls); }

function rolesCovered(picks) {
  // Greedy best-effort: which roles the current picks can fill.
  const assign = bestAssignment(picks.map(id => CHAMP[id]), ROLES.map(r => ({ role: r, mastery: [] })));
  const set = new Set();
  assign.forEach((ci, pi) => { if (ci != null && CHAMP[picks[ci]] && CHAMP[picks[ci]].roles.includes(ROLES[pi])) set.add(ROLES[pi]); });
  return set;
}

function pickScore(c, team, d, roster, enemyPicks, noise) {
  const mine = d.picks[team].map(id => CHAMP[id]);
  const covered = rolesCovered(d.picks[team]);
  const open = c.roles.filter(r => !covered.has(r));
  let s = 50;
  if (open.length) {
    s += 22;
    const best = Math.max(...open.map(r => { const p = roster.find(p => p.role === r); return p && p.mastery.includes(c.id) ? 18 : 0; }));
    s += best;
  } else s -= 35;
  for (const e of enemyPicks) { const ec = CHAMP[e]; if (counters(c, ec)) s += 6; if (counters(ec, c)) s -= 6; }
  const tags = new Set(mine.flatMap(m => m.tags));
  const dmg = mine.filter(m => m.cls === 'Mage' || m.cls === 'Marksman').length;
  if (!tags.has('engage') && c.tags.includes('engage')) s += 7;
  if (!tags.has('sustain') && c.tags.includes('sustain')) s += 4;
  if (dmg === 0 && (c.cls === 'Mage' || c.cls === 'Marksman')) s += 6;
  return s + noise * 10;
}
function banScore(c, team, d, enemyRoster, noise, ownRoster) {
  let s = 40;
  if (ownRoster && ownRoster.some(p => p.mastery.includes(c.id) && c.roles.includes(p.role))) s -= 30;
  if (enemyRoster.some(p => p.mastery.includes(c.id) && c.roles.includes(p.role))) s += 25;
  for (const m of d.picks[team]) if (counters(c, CHAMP[m])) s += 8;
  for (const e of d.picks[1 - team]) if (counters(CHAMP[e], c)) s -= 4;
  if (c.roles.length === 1 && c.roles[0] === 'Carry') s += 6;
  return s + noise * 14;
}
// Best choice for `team` at the current step. Returns champ id.
function aiChoice(d, team, rosters, rng) {
  const [kind] = DRAFT_ORDER[d.step];
  const av = available(d);
  let best = null, bs = -1e9;
  for (const c of av) {
    const s = kind === 'pick' ? pickScore(c, team, d, rosters[team], d.picks[1 - team], rng()) : banScore(c, team, d, rosters[1 - team], rng(), rosters[team]);
    if (s > bs) { bs = s; best = c.id; }
  }
  return best;
}
function applyDraft(d, id) { const [kind, team] = DRAFT_ORDER[d.step]; (kind === 'ban' ? d.bans : d.picks)[team].push(id); d.step++; }

// Assign champions to players: maximise role fit + mastery. Returns array: for player i, index into champs.
function permutations(n) { const out = []; const a = [...Array(n).keys()]; (function rec(k) { if (k === n) { out.push(a.slice()); return; } for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; rec(k + 1); [a[k], a[i]] = [a[i], a[k]]; } })(0); return out; }
const PERMS5 = permutations(5);
function bestAssignment(champs, players) {
  const n = champs.length;
  if (n === 0) return players.map(() => null);
  let best = null, bs = -1;
  for (const perm of PERMS5) {
    let s = 0;
    for (let i = 0; i < 5; i++) { const ci = perm[i]; if (ci >= n) continue; const c = champs[ci], p = players[i]; if (c.roles.includes(p.role)) s += 10; if (p.mastery.includes(c.id)) s += 6; }
    if (s > bs) { bs = s; best = perm; }
  }
  return best.map(ci => (ci < n ? ci : null));
}

// ---------------- Draft plan ----------------
// A manager's standing orders for drafts they don't play live (league matches are simmed on the server at kickoff).
// Shared by the server runner and the app, so a saved plan drafts the same way everywhere.
//   { v: 1,
//     order:   ['Carry', 'Mid', ...]             role to secure first, then the next, ... (all five, no repeats)
//     roles:   { Top: ['tollgate', ...], ... }   champion priority per role, best first (up to PLAN_LIMITS.perRole)
//     answers: [{ if: 'mothwick', then: 'galefinch' }]   if they have picked `if`, take `then` (checked first, in order)
//     bans:    ['cogsley', ...]                  ban priority; used once the draft has ban phases
//     avoidCountered: true }                     skip a listed champion their picks already counter if the list has another
// Anything the plan can't decide (lists used up, nothing fits) falls back to the draft AI.
const PLAN_LIMITS = { perRole: 5, answers: 6, bans: 8 };
function emptyPlan() { return { v: 1, order: ROLES.slice(), roles: { Top: [], Jungle: [], Mid: [], Carry: [], Support: [] }, answers: [], bans: [], avoidCountered: true }; }
// Cleans any input into a valid plan: unknown champions, off-role entries, duplicates and overflow are dropped.
function normalizePlan(p) {
  const out = emptyPlan();
  if (!p || typeof p !== 'object') return out;
  const ok = id => typeof id === 'string' && !!CHAMP[id];
  if (Array.isArray(p.order)) {
    const seen = p.order.filter((r, i) => ROLES.includes(r) && p.order.indexOf(r) === i);
    out.order = seen.concat(ROLES.filter(r => !seen.includes(r)));
  }
  if (p.roles && typeof p.roles === 'object')
    for (const r of ROLES) {
      const l = Array.isArray(p.roles[r]) ? p.roles[r] : [];
      out.roles[r] = l.filter((id, i) => ok(id) && CHAMP[id].roles.includes(r) && l.indexOf(id) === i).slice(0, PLAN_LIMITS.perRole);
    }
  if (Array.isArray(p.answers))
    out.answers = p.answers.filter(a => a && ok(a.if) && ok(a.then) && a.if !== a.then)
      .map(a => ({ if: a.if, then: a.then })).slice(0, PLAN_LIMITS.answers);
  if (Array.isArray(p.bans)) out.bans = p.bans.filter((id, i) => ok(id) && p.bans.indexOf(id) === i).slice(0, PLAN_LIMITS.bans);
  if (typeof p.avoidCountered === 'boolean') out.avoidCountered = p.avoidCountered;
  return out;
}
function planIsEmpty(p) { return !p || (!p.answers.length && !p.bans.length && ROLES.every(r => !p.roles[r].length)); }
// The role a new pick would take: covered roles must grow by one. Returns the role it fills or null.
function newRole(picks, id, want) {
  const before = rolesCovered(picks), after = rolesCovered(picks.concat(id));
  if (after.size <= before.size) return null;
  if (want) return after.has(want) && !before.has(want) ? want : null;
  return ROLES.find(r => after.has(r) && !before.has(r)) || null;
}
// The plan's choice at the current step, or null to let the AI decide. `why` says which rule fired (shown in replays).
function planChoice(d, team, plan) {
  const [kind] = DRAFT_ORDER[d.step];
  const free = new Set(available(d).map(c => c.id));
  const mine = d.picks[team], theirs = d.picks[1 - team];
  if (kind === 'ban') {
    const id = plan.bans.find(x => free.has(x));
    return id ? { id, why: 'ban list' } : null;
  }
  const countered = id => theirs.some(e => counters(CHAMP[e], CHAMP[id]));
  for (const a of plan.answers)
    if (theirs.includes(a.if) && free.has(a.then) && newRole(mine, a.then)) return { id: a.then, why: `answer to ${CHAMP[a.if].name}`, role: newRole(mine, a.then) };
  for (const r of plan.order) {
    if (rolesCovered(mine).has(r)) continue;
    const list = plan.roles[r].filter(id => free.has(id) && newRole(mine, id, r));
    if (!list.length) continue;
    const id = (plan.avoidCountered && list.find(x => !countered(x))) || list[0];
    return { id, why: `${r} priority`, role: r };
  }
  return null;
}
// Draft step for a team that may have a plan: the plan first, the AI for anything the plan leaves open.
function planOrAi(d, team, rosters, rng, plan) {
  const c = plan ? planChoice(d, team, plan) : null;
  return c ? c.id : aiChoice(d, team, rosters, rng);
}
// Champion for each player (roster order), keeping the roles the plan picked each champion for.
// intent: { champId: role }. Same scoring as bestAssignment plus a large bonus for honouring the plan.
function planLineup(picks, roster, intent) {
  const champs = picks.map(id => CHAMP[id]);
  let best = null, bs = -1;
  for (const perm of PERMS5) {
    let s = 0;
    for (let i = 0; i < 5; i++) {
      const ci = perm[i]; if (ci >= champs.length) continue;
      const c = champs[ci], p = roster[i]; if (!p) continue;
      if (c.roles.includes(p.role)) s += 10; if (p.mastery.includes(c.id)) s += 6; if (intent[c.id] === p.role) s += 100;
    }
    if (s > bs) { bs = s; best = perm; }
  }
  return roster.map((_, i) => (best[i] < champs.length ? picks[best[i]] : null));
}

// ---------------- Simulation ----------------
const DT = 0.1;
const TACTIC_THR = { safe: 1.08, balanced: 1.0, aggressive: 0.93 };
const TACTIC_DMG = { safe: 0.97, balanced: 1, aggressive: 1.06 };
const PASSIVE_GOLD = 2, SUPPORT_GOLD = 2.2, LANE_PHASE = 75;
const RETREAT_THR = { safe: 0.32, balanced: 0.27, aggressive: 0.24 };
const XP_FOR = L => 40 * (L - 1) * L;
// Movement speed multiplier for the bigger map: lanes are 1.6x longer than on the first map, walking is 1.4x faster.
const PACE = 1.4;

function createMatch(opts) {
  // opts: { seed, teams: [{name, roster, picks, tactic:{aggr, focus}}, ...] }
  const rng = makeRng(opts.seed);
  const S = {
    rng, time: 0, tick: 0, units: [], fx: [], events: [], effects: [], over: false, winner: null, uid: 1,
    teams: [0, 1].map(t => ({ idx: t, name: opts.teams[t].name, tactic: opts.teams[t].tactic, mode: 'lane', target: null, call: null, callsLeft: CALLS, callLog: [],
      kills: 0, towers: 0, objectives: [], wardenStacks: 0, siegeUntil: 0, objCommit: null, objUntil: 0, pushLane: 'mid', gankAt: 22, gankLane: null, gankUntil: 0 })),
    goldHist: [], nextWave: 4, firstBlood: false, fightLog: [], openFight: null,
    mons: {
      warden: { kind: 'mon', type: 'warden', name: 'Warden', x: PITS.warden.x, y: PITS.warden.y, hp: 0, maxHp: 1700, base: 1700, alive: false, spawnAt: 30, dmg: 70, range: 90, atkCd: 0, r: 20, hitBy: {} },
      colossus: { kind: 'mon', type: 'colossus', name: 'Colossus', x: PITS.colossus.x, y: PITS.colossus.y, hp: 0, maxHp: 3300, base: 3300, alive: false, spawnAt: 95, dmg: 110, range: 95, atkCd: 0, r: 26, hitBy: {} },
    },
  };
  // Structures
  for (let t = 0; t < 2; t++) {
    for (const lane of LANE_NAMES) {
      [[0.17, 2], [0.36, 1]].forEach(([s, tier]) => {
        const p = lanePoint(lane, t === 0 ? s : 1 - s);
        S.units.push({ uid: S.uid++, kind: 'tower', team: t, lane, tier, x: p.x, y: p.y, hp: tier === 1 ? 1080 : 1260, maxHp: tier === 1 ? 1080 : 1260, dmg: 155, range: 150, atkCd: 0, r: 16, alive: true, aggro: null, aggroUntil: 0 });
      });
    }
    S.units.push({ uid: S.uid++, kind: 'core', team: t, x: BASE[t].x + (t ? -56 : 56), y: BASE[t].y + (t ? 56 : -56), hp: 1600, maxHp: 1600, dmg: 220, range: 170, atkCd: 0, r: 24, alive: true });
  }
  // Champions
  for (let t = 0; t < 2; t++) {
    const tm = opts.teams[t];
    const champs = tm.picks.map(id => CHAMP[id]);
    const assign = tm.lineup ? tm.lineup.map(id => tm.picks.indexOf(id)) : bestAssignment(champs, tm.roster);
    tm.roster.forEach((pl, i) => {
      const def = champs[assign[i]];
      const onRole = def.roles.includes(pl.role), mastered = pl.mastery.includes(def.id);
      const st = pl.stats, mv = mastered ? (pl.mast && pl.mast[def.id]) || 80 : 35;
      const form = 1 + (rng() - 0.5) * 0.16 * (1 - st.CON / 110);
      const mult = (0.85 + mv / 400) * (onRole ? 1 : 0.9) * form;
      const lane = pl.role === 'Top' ? 'top' : pl.role === 'Mid' ? 'mid' : pl.role === 'Jungle' ? null : 'bot';
      const u = { uid: S.uid++, kind: 'champ', team: t, def, player: pl, role: pl.role, lane, onRole, mastered, mult,
        x: BASE[t].x, y: BASE[t].y, px: BASE[t].x, py: BASE[t].y, r: 11, nav: null,
        level: 1, xp: 0, gold: START_GOLD, purse: START_GOLD, items: [], ist: {}, buildIdx: 0, recallT: 0, recalls: 0, csGold: 0, hp: 1, maxHp: 1, shield: 0, atkCd: 0, abCd: 3 + rng() * 3, stunT: 0, rootT: 0, rapidT: 0, tauntT: 0, tauntBy: null,
        alive: true, respawnAt: 0, kills: 0, deaths: 0, assists: 0, dmgDealt: 0, dmgTaken: 0, healed: 0, cs: 0, streak: 0,
        retreating: false, hitBy: {}, noise: (rng() - 0.5) * 0.2 * (1.2 - st.CON / 100), splitter: false, lastAbility: -99,
        st, mastery: mv, form, mec: 0.8 + st.MEC / 250, lanGold: 0, tfDmg: 0, mecDmg: 0 };
      shop(S, u); refreshStats(S, u); u.hp = u.maxHp;
      S.units.push(u);
    });
  }
  S.champs = S.units.filter(u => u.kind === 'champ');
  // Split pusher: the Top player (or best 'split' tag champ) if team chose split.
  for (let t = 0; t < 2; t++) {
    if (S.teams[t].tactic.focus === 'split') {
      const cs = champsOf(S, t);
      const sp = cs.find(c => c.def.tags.includes('split')) || cs.find(c => c.role === 'Top');
      if (sp) sp.splitter = true;
    }
  }
  return S;
}

function champsOf(S, t) { return S.champs.filter(u => u.team === t); }

function refreshStats(S, u) {
  const b = CLASSES[u.def.cls], L = u.level, sc = u.def.scale || 1, early = u.def.early || 1;
  const ratio = u.maxHp > 1 ? u.hp / u.maxHp : 1;
  const ward = (1 + 0.07 * S.teams[u.team].wardenStacks) * TACTIC_DMG[S.teams[u.team].tactic.aggr];
  const I = u.ist;
  u.maxHp = (b.hp + b.hpG * (L - 1) + (I.hp || 0)) * u.mult;
  u.dmg = (b.dmg * early + b.dmgG * (L - 1) + (I.dmg || 0) * sc) * u.mult * ward * u.mec;
  u.range = b.range; u.as = b.as * (1 + (I.as || 0)); u.ms = (b.ms + (I.ms || 0)) * PACE; u.armor = b.armor + (L - 1) * 2 + (I.armor || 0);
  u.abPower = (1 + 0.09 * (L - 1) + (I.ap || 0) * sc) * u.mult * ward * u.mec;
  u.ls = I.ls || 0;
  u.hp = ratio * u.maxHp;
}

// ---------- Economy: gold, shopping, recalls ----------
const START_GOLD = 450, RECALL_T = 4;
// Gold for earning: `gold` is everything earned (gold lead, points), `purse` is what is left to spend.
function earn(u, g) { u.gold += g; u.purse += g; }
// The next purchase in this champion's build and what it costs now (owned components are credited).
function nextBuy(u) {
  const b = BUILDS[u.def.cls];
  while (u.buildIdx < b.length) {
    const it = ITEM[b[u.buildIdx]];
    const have = (it.from || []).filter((c, i, a) => u.items.filter(x => x === c).length >= a.slice(0, i + 1).filter(x => x === c).length);
    const cost = it.cost - have.reduce((a, c) => a + ITEM[c].cost, 0);
    if (u.items.length - have.length + 1 > ITEM_SLOTS) { u.buildIdx++; continue; }
    return { it, cost, have };
  }
  return null;
}
function itemStats(u) {
  const I = {};
  for (const id of u.items) for (const [k, v] of Object.entries(ITEM[id].s)) I[k] = (I[k] || 0) + v;
  u.ist = I;
}
// At the fountain: buy down the build list while the purse allows.
function shop(S, u) {
  let n = null, bought = false;
  while ((n = nextBuy(u)) && u.purse >= n.cost) {
    for (const c of n.have) u.items.splice(u.items.indexOf(c), 1);
    u.items.push(n.it.id); u.purse -= n.cost; u.buildIdx++; bought = true;
    if (S.time > 0) addFx(S, { k: 'buy', src: u.uid, item: n.it.id, x: u.x, y: u.y, team: u.team });
    if (n.it.tier === 3 && !u.legendAt) u.legendAt = S.time;
    if (n.it.tier === 3) log(S, 'item', `${u.def.name} bought ${n.it.name}`, { team: u.team, item: n.it.id, champ: u.uid });
  }
  if (bought) { itemStats(u); refreshStats(S, u); }
}
function startRecall(S, u) {
  if (u.recallT > 0) return;
  u.recallT = RECALL_T;
  addFx(S, { k: 'recall', src: u.uid, x: u.x, y: u.y, team: u.team });
}
// Is it a good moment to go back and spend? Macro decides how early and how cleanly a champion recalls.
function wantsShop(S, u) {
  const n = nextBuy(u); if (!n) return false;
  const T = S.teams[u.team], mac = u.st.MAC;
  // Low-Macro players sit on gold longer before going back.
  const hold = n.cost + Math.max(0, 70 - mac) * 14;
  if (u.purse < hold || u.purse < 300) return false;
  if (T.mode === 'defend' || T.mode === 'push') return false;
  if (T.mode === 'objective' && T.target && dist(u, T.target) < 600) return false;
  if (T.call) return false;
  if (S.champs.some(e => e.alive && e.team !== u.team && dist(e, u) < 420)) return false;
  if (dist(u, BASE[u.team]) < 300) return false;
  // Good Macro clears the wave before leaving lane; poor Macro walks away from a full wave.
  if (mac >= 60 && S.units.filter(m => m.kind === 'minion' && m.alive && m.team !== u.team && dist(m, u) < 220).length > 1) return false;
  return S.rng() < 0.3 + mac / 140;
}

function enemyTeam(t) { return 1 - t; }

function structureVulnerable(S, s) {
  if (s.kind === 'tower') {
    if (s.tier === 1) return true;
    return !S.units.some(o => o.kind === 'tower' && o.alive && o.team === s.team && o.lane === s.lane && o.tier === 1);
  }
  if (s.kind === 'core') return S.units.some(o => o.kind === 'tower' && o.team === s.team && o.tier === 2 && !o.alive);
  return true;
}

function teamPos(t, lane, s) { return lanePoint(lane, t === 0 ? s : 1 - s); }
function teamParam(t, lane, x, y) { const s = laneParam(lane, x, y); return t === 0 ? s : 1 - s; }

// Lane front, in team-relative fraction.
function laneFront(S, t, lane) {
  let f = -1;
  for (const u of S.units) if (u.kind === 'minion' && u.alive && u.team === t && u.lane === lane) f = Math.max(f, teamParam(t, lane, u.x, u.y));
  if (f < 0) {
    // furthest own standing tower
    f = 0.1;
    for (const u of S.units) if (u.kind === 'tower' && u.alive && u.team === t && u.lane === lane) f = Math.max(f, teamParam(t, lane, u.x, u.y));
    // or the enemy minions pushing in
    let e = 2;
    for (const u of S.units) if (u.kind === 'minion' && u.alive && u.team !== t && u.lane === lane) e = Math.min(e, teamParam(t, lane, u.x, u.y));
    if (e < 2) f = Math.min(f, e);
  }
  return f;
}

function spawnWave(S) {
  const scale = 1 + Math.max(0, S.time - 210) / 60 * 0.35 + Math.max(0, S.time - 300) / 60 * 0.8 + S.time / 300;
  for (let t = 0; t < 2; t++) {
    const siege = S.teams[t].siegeUntil > S.time ? 1.5 : 1;
    for (const lane of LANE_NAMES) {
      for (let i = 0; i < 4; i++) {
        const p = teamPos(t, lane, laneFrac(lane, 150 - i * 22));
        const ranged = i >= 2;
        S.units.push({ uid: S.uid++, kind: 'minion', team: t, lane, x: p.x, y: p.y, px: p.x, py: p.y, r: 5,
          hp: (ranged ? 170 : 240) * scale * siege, maxHp: (ranged ? 170 : 240) * scale * siege, dmg: (ranged ? 34 : 30) * scale * siege,
          range: ranged ? 120 : 34, as: 0.8, ms: 92 * PACE, atkCd: 0, alive: true, armor: 0, hitBy: {}, ranged, nav: null });
      }
    }
  }
}

function addFx(S, f) { f.t = S.time; S.fx.push(f); }
function log(S, type, text, extra) { S.events.push(Object.assign({ t: S.time, type, text }, extra || {})); }

function minionGold(S, m) { return (m.ranged ? 15 : 21) + S.time / 30; }
function counterMult(a, b) { return (a.kind === 'champ' && b.kind === 'champ' && COUNTERS[a.def.cls].includes(b.def.cls)) ? 1.12 : 1; }

function damage(S, src, tgt, amt, isAbility) {
  if (!tgt.alive) return;
  if (tgt.kind === 'tower' || tgt.kind === 'core') {
    if (!structureVulnerable(S, tgt)) return;
    if (src.kind === 'champ') {
      amt *= 1.0 * (src.def.siege || 1) * (S.teams[src.team].siegeUntil > S.time ? 1.4 : 1);
      if (isAbility) amt *= 0.4;
    }
  } else if (tgt.armor != null) {
    amt *= 100 / (100 + tgt.armor);
  }
  amt *= counterMult(src, tgt);
  if (src.kind === 'champ' && tgt.kind === 'champ') {
    let n = 0; for (const c of S.champs) if (c.alive && dist(c, src) < 320) n++;
    if (n >= 5) { const k = 0.9 + src.st.TF / 500; src.tfDmg += amt * (k - 1); amt *= k; }
    src.mecDmg += amt * (1 - 1 / src.mec);
  }
  if (tgt.shield > 0) { const a = Math.min(tgt.shield, amt); tgt.shield -= a; amt -= a; }
  tgt.hp -= amt;
  if (tgt.recallT > 0 && amt > 0) tgt.recallT = 0; // hit while channelling: recall cancelled
  if (tgt.kind === 'tower' || tgt.kind === 'core') tgt.lastHit = S.time;
  if (src.kind === 'champ') { src.dmgDealt += amt; if (tgt.kind === 'champ') tgt.dmgTaken += amt; }
  if (src.uid) tgt.hitBy && (tgt.hitBy[src.uid] = S.time);
  // Tower aggro: hitting a champion under their tower.
  if (src.kind === 'champ' && tgt.kind === 'champ') {
    for (const tw of S.units) if ((tw.kind === 'tower' || tw.kind === 'core') && tw.alive && tw.team === tgt.team && dist(tw, src) <= tw.range) { tw.aggro = src; tw.aggroUntil = S.time + 2; }
  }
  if (tgt.hp <= 0) kill(S, src, tgt);
}

function heal(S, src, tgt, amt) {
  if (!tgt.alive) return;
  const h = Math.min(amt, tgt.maxHp - tgt.hp); tgt.hp += h; if (src && src.kind === 'champ') src.healed += h;
}

function kill(S, src, tgt) {
  tgt.alive = false; tgt.hp = 0;
  const killer = src.kind === 'champ' ? src : null;
  if (tgt.kind === 'minion') {
    const near = S.champs.filter(u => u.alive && u.team !== tgt.team && dist(u, tgt) < 260);
    const share = near.length === 1 ? 1 : 0.65;
    for (const c of near) { const lan = S.time < 75 ? 0.6 + c.st.LAN / 125 : 1; c.xp += 30 * share * lan; }
    // Last hit: only the champion who lands the killing blow gets the gold. When a minion or tower finishes it,
    // the closest champion still times the last hit some of the time (more often if farming); Laning decides how often.
    let lh = killer;
    if (!lh) {
      let bd = 230;
      for (const c of near) if (c.role !== 'Support' && c.recallT <= 0 && !c.retreating && dist(c, tgt) < bd) { bd = dist(c, tgt); lh = c; }
      if (lh && S.rng() >= Math.max(0.05, Math.min(0.9, (lh.act === 'farm' ? 0.15 : 0) + (lh.st.LAN - 20) / 130))) lh = null;
      else if (lh) lh.lanGold += minionGold(S, tgt);
    }
    if (lh) { const g = minionGold(S, tgt); earn(lh, g); lh.csGold += g; lh.cs++; }
  } else if (tgt.kind === 'champ') {
    tgt.deaths++; tgt.streak = 0;
    tgt.respawnAt = S.time + 7 + tgt.level * 0.9 + S.time / 30;
    tgt.retreating = false; tgt.recallT = 0; tgt.shield = 0; tgt.stunT = tgt.rootT = tgt.rapidT = tgt.tauntT = 0;
    const assists = S.champs.filter(u => u.team !== tgt.team && u !== killer && tgt.hitBy[u.uid] != null && S.time - tgt.hitBy[u.uid] < 10);
    // healers/shielders near the killer count as assists
    let credited = killer;
    if (!credited) {
      // tower or minion kill: credit most recent champion damager if any
      let best = null, bt = -1;
      for (const u of S.champs) if (u.team !== tgt.team && tgt.hitBy[u.uid] != null && S.time - tgt.hitBy[u.uid] < 10 && tgt.hitBy[u.uid] > bt) { bt = tgt.hitBy[u.uid]; best = u; }
      credited = best;
    }
    // The team's kill score is the sum of its champions' kills: a death no champion gets credit for (a tower or minions
    // finished it with no champion damage in the last 10s) is an execution. It counts as a death, not a kill.
    const team = S.teams[1 - tgt.team];
    if (credited) team.kills++;
    let bounty = 280 + 90 * Math.min(3, Math.max(0, (tgt._streakAtDeath || 0)));
    if (credited && !S.firstBlood) { bounty += 120; S.firstBlood = true; }
    if (credited) {
      credited.kills++; credited.streak++; earn(credited, bounty); credited.xp += 120 + tgt.level * 15;
    }
    for (const a of assists) if (a !== credited) { a.assists++; earn(a, 110); a.xp += 60; }
    // supports near the fight share assists
    for (const u of S.champs) if (u.alive && u.team !== tgt.team && u !== credited && !assists.includes(u) && u.def.cls === 'Support' && dist(u, tgt) < 300) { u.assists++; earn(u, 80); u.xp += 50; }
    const text = credited ? `${credited.def.name} took down ${tgt.def.name}` : `${tgt.def.name} was executed by ${src.kind === 'tower' ? 'a tower' : 'minions'}`;
    log(S, 'kill', text, { team: 1 - tgt.team, x: tgt.x, y: tgt.y, killer: credited && credited.uid, victim: tgt.uid });
    addFx(S, { k: 'death', x: tgt.x, y: tgt.y, team: tgt.team });
    trackFight(S, 1 - tgt.team, tgt.x, tgt.y);
    tgt.hitBy = {};
  } else if (tgt.kind === 'tower') {
    const team = S.teams[1 - tgt.team]; team.towers++;
    for (const c of champsOf(S, 1 - tgt.team)) { earn(c, 140); c.xp += 40; }
    log(S, 'tower', `${team.name} destroyed the ${tgt.tier === 1 ? 'outer' : 'inner'} ${tgt.lane} tower`, { team: 1 - tgt.team, x: tgt.x, y: tgt.y });
    addFx(S, { k: 'boom', x: tgt.x, y: tgt.y, team: tgt.team });
  } else if (tgt.kind === 'core') {
    S.over = true; S.winner = 1 - tgt.team;
    log(S, 'end', `${S.teams[1 - tgt.team].name} destroyed the core`, { team: 1 - tgt.team, x: tgt.x, y: tgt.y });
    addFx(S, { k: 'boom', x: tgt.x, y: tgt.y, team: tgt.team, big: true });
  } else if (tgt.kind === 'mon') {
    const t = killer ? killer.team : src.team;
    if (t == null) return;
    const team = S.teams[t];
    tgt.spawnAt = S.time + (tgt.type === 'warden' ? 50 : 70);
    if (tgt.type === 'warden') {
      team.wardenStacks = Math.min(3, team.wardenStacks + 1);
      for (const c of champsOf(S, t)) { earn(c, 90); c.xp += 40; refreshStats(S, c); }
      log(S, 'objective', `${team.name} slew the Warden (+7% damage, ${team.wardenStacks} stack${team.wardenStacks > 1 ? 's' : ''})`, { team: t, x: tgt.x, y: tgt.y, obj: 'warden' });
    } else {
      team.siegeUntil = S.time + 45;
      for (const c of champsOf(S, t)) { earn(c, 160); c.xp += 80; }
      log(S, 'objective', `${team.name} slew the Colossus (45s of siege power)`, { team: t, x: tgt.x, y: tgt.y, obj: 'colossus' });
    }
    team.objectives.push(tgt.type);
    team.objCommit = null;
    for (const tt of [0, 1]) if (S.teams[tt].call && S.teams[tt].call.obj === tgt.type) endCall(S, tt, tt === t ? 'took' : 'lost');
    addFx(S, { k: 'boom', x: tgt.x, y: tgt.y, team: t });
  }
}

function trackFight(S, winnerTeam, x, y) {
  const f = S.openFight;
  if (f && S.time - f.last < 7 && hyp(f.x - x, f.y - y) < 450) {
    f.k[winnerTeam]++; f.last = S.time; f.x = (f.x + x) / 2; f.y = (f.y + y) / 2;
  } else {
    closeFight(S);
    S.openFight = { start: S.time, last: S.time, x, y, k: [0, 0], g0: goldDiff(S) };
    S.openFight.k[winnerTeam]++;
  }
}
function closeFight(S) {
  const f = S.openFight; if (!f) return;
  S.openFight = null;
  const tot = f.k[0] + f.k[1];
  if (tot >= 3) {
    const w = f.k[0] === f.k[1] ? null : (f.k[0] > f.k[1] ? 0 : 1);
    const where = landmark(f.x, f.y);
    const text = w == null ? `Even teamfight at ${where}, ${f.k[0]} for ${f.k[1]}` : `${S.teams[w].name} won a teamfight at ${where}, ${f.k[w]} for ${f.k[1 - w]}`;
    const swing = goldDiff(S) - f.g0;
    S.fightLog.push({ t: f.start, w, k: f.k.slice(), where, swing });
    log(S, 'fight', text, { team: w, x: f.x, y: f.y });
  }
}
function goldDiff(S) { let g = 0; for (const u of S.champs) g += u.team === 0 ? u.gold : -u.gold; return g; }

// ---------- Team brain (runs once a second: the decision point) ----------
function teamThink(S, t) {
  const T = S.teams[t], E = S.teams[1 - t];
  const mine = champsOf(S, t).filter(c => c.alive), theirs = champsOf(S, 1 - t).filter(c => c.alive);
  if (T.call && T.call.until <= S.time) endCall(S, t, 'time');
  const call = T.call;
  const time = S.time;

  if (call) {
    const m = S.mons[call.obj];
    if (m.alive && mine.length >= 2) {
      T.mode = 'objective'; T.target = m; T.objCommit = null;
      // Gather phase: wait at the staging spot until the healthy ones are together (or 20s), then go in as one.
      if (call.phase === 'gather') {
        const st = callStage(S, t, m), able = mine.filter(c => !c.retreating && c.recallT <= 0);
        if (time - call.at >= 20 || (able.length >= 2 && able.filter(c => dist(c, st) < 150).length >= Math.min(4, able.length))) {
          call.phase = 'go'; log(S, 'call', `${T.name} are grouped: going in on the ${m.name}`, { team: t, call: 'go' });
        }
      }
      return;
    }
    endCall(S, t, m.alive ? 'down' : 'lost');
  }

  // Defend: enemies sieging our structure. Two or more: the whole team comes. One: the two closest go.
  T.guard = null; T.guards = null;
  for (const s of S.units) {
    if ((s.kind === 'tower' || s.kind === 'core') && s.alive && s.team === t && structureVulnerable(S, s) && s.lastHit && time - s.lastHit < 3) {
      const n = theirs.filter(c => dist(c, s) < 300).length;
      if (n >= 2 || (n >= 1 && s.kind === 'core')) { T.mode = 'defend'; T.target = { x: s.x, y: s.y }; return; }
      if (n === 1 && !T.guard) {
        T.guard = { x: s.x, y: s.y };
        T.guards = new Set(mine.slice().sort((a, b) => dist(a, s) - dist(b, s)).slice(0, 2).map(c => c.uid));
      }
    }
  }

  // Press a numbers advantage: siege the closest enemy structure.
  if (mine.length - theirs.length >= 2 && mine.length >= 3) {
    const c = centroid(mine);
    let best = null, bd = 1e9;
    for (const s of S.units) if ((s.kind === 'tower' || s.kind === 'core') && s.alive && s.team !== t && structureVulnerable(S, s)) { const d = dist(s, c); if (d < bd) { bd = d; best = s; } }
    if (best) { T.mode = 'push'; T.target = best; return; }
  }
  // Objectives.
  if (T.objCommit) {
    const m = S.mons[T.objCommit];
    if (!m.alive || time > T.objUntil || mine.length < 3) T.objCommit = null;
    else { T.mode = 'objective'; T.target = m; return; }
  }
  const o = bestObjective(S, t, false);
  if (o && mine.length >= 4 && mine.length >= theirs.length) {
    const focus = T.tactic.focus;
    const want = focus === 'objectives' ? 1 : focus === 'teamfight' ? 0.7 : 0.45;
    const edge = (mine.length - theirs.length) * 0.25 + (avgLevel(mine) - avgLevel(theirs)) * 0.12;
    const mac = mine.reduce((a, c) => a + c.st.MAC, 0) / mine.length;
    if (S.rng() < want * 0.35 * (mac / 60) + edge) { T.objCommit = o.type; T.objUntil = time + 22; T.mode = 'objective'; T.target = o; return; }
  }

  const midGame = time >= LANE_PHASE || S.units.some(u => u.kind === 'tower' && !u.alive);
  if (!midGame) { T.mode = 'lane'; T.target = null; return; }

  // Group and push the weakest enemy lane.
  if (!T.pushLane || time % 15 < DT * 10 || !laneHasTarget(S, 1 - t, T.pushLane)) {
    let best = 'mid', bs = 1e9;
    for (const lane of LANE_NAMES) {
      const tw = S.units.filter(u => u.kind === 'tower' && u.alive && u.team === 1 - t && u.lane === lane);
      if (!tw.length) { if (bs > 0) { bs = 0; best = lane; } continue; }
      const outer = tw.reduce((a, b) => (a.tier < b.tier ? a : b));
      const sc = outer.hp / outer.maxHp + (outer.tier === 2 ? 0.6 : 0) + (lane === 'mid' && T.tactic.focus === 'teamfight' ? -0.25 : 0) + S.rng() * 0.2;
      if (sc < bs) { bs = sc; best = lane; }
    }
    T.pushLane = best;
  }
  T.mode = 'group';
  T.target = teamPos(t, T.pushLane, Math.min(1 - laneFrac(T.pushLane, 50), laneFront(S, t, T.pushLane)));
}
function laneHasTarget(S, et, lane) { return S.units.some(u => u.kind === 'tower' && u.alive && u.team === et && u.lane === lane) || true; }
function avgLevel(cs) { return cs.length ? cs.reduce((a, c) => a + c.level, 0) / cs.length : 0; }
function centroid(cs) { let x = 0, y = 0; for (const c of cs) { x += c.x; y += c.y; } return { x: x / cs.length, y: y / cs.length }; }
function bestObjective(S, t, forced) {
  const c = S.mons.colossus, w = S.mons.warden;
  if (c.alive) return c;
  if (w.alive && (forced || S.teams[t].wardenStacks < 3)) return w;
  return null;
}

// ---------- Champion brain (every tick) ----------
function power(cs) { let hp = 0, dps = 0; for (const c of cs) { hp += c.hp + c.shield; dps += c.dmg * c.as * (c.def.cls === 'Mage' || c.def.cls === 'Support' ? 1.6 : 1); } return hp * dps; }

function champThink(S, u) {
  const T = S.teams[u.team];
  const call = T.call;
  const aggr = T.tactic.aggr;
  if (u.stunT > 0) return;

  const hpPct = u.hp / u.maxHp;
  // Channelling a recall: stand still until it finishes (step() teleports) or a hit cancels it.
  if (u.recallT > 0) { u.act = 'recall'; return; }
  // Going home to heal or shop: walk away until no enemy is close, then recall.
  if (u.retreating) {
    const b = BASE[u.team];
    u.act = 'retreat';
    if (dist(u, b) < 70) { u.act = 'fountain'; if (u.hp >= u.maxHp * 0.97) u.retreating = false; return; }
    if (dist(u, b) > 260 && !S.champs.some(e => e.alive && e.team !== u.team && dist(e, u) < 420) && !enemyTowerCovering(S, u.team, u)) { startRecall(S, u); u.act = 'recall'; return; }
    moveTo(S, u, b.x, b.y);
    return;
  }
  if (S.tick % 10 === 5 && wantsShop(S, u)) { u.retreating = true; startRecall(S, u); u.act = 'recall'; return; }

  // On a coaching call the team stays on task: it only answers enemies right on top of it and doesn't chase.
  const enemies = S.champs.filter(e => e.alive && e.team !== u.team && dist(e, u) < 340 &&
    (!call || dist(e, u) < u.range + 40));
  // Gathering for a call: anyone hurt goes home to heal first, so the team goes in healthy.
  if (call && call.phase === 'gather' && hpPct < 0.55 && dist(u, BASE[u.team]) > 260 && !enemies.length) { u.retreating = true; return; }
  if (hpPct < (RETREAT_THR[aggr] + (u.st.MAC - 50) / 600) * (T.mode === 'push' ? 0.6 : 1) && !(enemies.some(e => e.hp / e.maxHp < 0.15 && dist(e, u) < u.range + 30))) { u.retreating = true; return; }
  if (T.mode === 'retreat') {
    // fall back toward own inner tower area; heal at base
    const b = BASE[u.team];
    if (hpPct < 0.8) { u.retreating = true; return; }
    if (dist(u, b) > 260) { moveTo(S, u, b.x, b.y); return; }
  }

  // Taunted: must attack the taunter.
  if (u.tauntT > 0 && u.tauntBy && u.tauntBy.alive) { attackOrApproach(S, u, u.tauntBy); return; }

  // Ability.
  tryAbility(S, u, enemies);
  if (u.stunT > 0) return;

  if (enemies.length) {
    const allies = S.champs.filter(a => a.alive && a.team === u.team && dist(a, u) < 360);
    let A = power(allies), E = power(enemies);
    A *= 0.8 + allies.reduce((a, c) => a + c.st.COM, 0) / allies.length / 250;
    // towers count
    for (const s of S.units) if ((s.kind === 'tower' || s.kind === 'core') && s.alive && dist(s, u) < s.range + 40) { const p = 2.2e7 * (1 + S.time / 200); if (s.team === u.team) A += p * 0.5; else E += p; }
    const ratio = A / Math.max(1, E);
    const thr = TACTIC_THR[aggr] - (u.st.TF - 50) / 350 - (T.mode === 'group' || T.mode === 'objective' || T.mode === 'defend' ? 0.12 : 0) + u.noise - (u.def.cls === 'Assassin' || u.def.tags.includes('dive') ? 0.12 : 0) + (u.def.cls === 'Marksman' ? 0.05 : 0);
    const lowTarget = enemies.find(e => e.hp / e.maxHp < 0.22 && dist(e, u) < u.range + 80);
    // Laning: farm instead of trading evenly. Only take a fight with a clear edge (Laning reads the edge better)
    // or a kill in reach; otherwise fall through to last-hitting.
    const farming = u.lane && S.time < LANE_PHASE && T.mode !== 'defend' && T.mode !== 'push' && S.units.some(m => m.kind === 'minion' && m.alive && m.team !== u.team && dist(m, u) < 190);
    const need = farming ? thr * (1.45 - u.st.LAN / 400) : thr;
    if (ratio >= need || (lowTarget && hpPct > 0.35)) {
      const tgt = chooseTarget(u, enemies);
      if (tgt) {
        // Don't dive an enemy tower for a healthy target unless we have numbers.
        const tw = enemyTowerCovering(S, u.team, tgt);
        if (!tw || tgt.hp / tgt.maxHp < 0.3 || allies.length >= 3) { u.act = 'fight'; attackOrApproach(S, u, tgt); return; }
      }
    } else if (ratio < thr * 0.7) {
      // Disengage toward own side.
      const away = retreatPoint(S, u); u.act = 'kite';
      moveTo(S, u, away.x, away.y);
      // ranged champions still shoot while backing off if something is in range
      const near = enemies.filter(e => dist(e, u) <= u.range + u.r + e.r);
      if (near.length && u.atkCd <= 0) basicAttack(S, u, near[0]);
      return;
    }
  }

  // Objective fighting. On a coaching call the team gathers first and starts together (three at the pit, or
  // everyone still standing if fewer), so nobody face-tanks the monster alone while the rest walk over.
  if (T.mode === 'objective' && T.target && T.target.kind === 'mon' && T.target.alive) {
    const m = T.target;
    if (dist(u, m) < 170 && (!call || call.phase === 'go')) { u.act = 'monster'; attackOrApproach(S, u, m); return; }
  }
  // On a coaching call nobody stops to farm or hit towers on the way to the pit.
  if (call && T.mode === 'objective') { const p = destination(S, u); u.act = 'move'; if (p) moveTo(S, u, p.x, p.y); return; }

  // Farm minions nearby.
  const mins = S.units.filter(m => m.kind === 'minion' && m.alive && m.team !== u.team && dist(m, u) < 190);
  if (mins.length && (T.mode !== 'objective' || dist(u, T.target) > 400)) {
    let tg = mins[0]; for (const m of mins) if (m.hp < tg.hp) tg = m;
    if (!enemyTowerCovering(S, u.team, tg) || minionCover(S, u.team, tg)) { u.act = 'farm'; attackOrApproach(S, u, tg); return; }
  }

  // Siege structures.
  const structs = S.units.filter(s => (s.kind === 'tower' || s.kind === 'core') && s.alive && s.team !== u.team && dist(s, u) < s.range + 90 && structureVulnerable(S, s));
  if (structs.length) {
    const s = structs[0];
    const allies = S.champs.filter(a => a.alive && a.team === u.team && dist(a, s) < 320).length;
    const cover = minionCover(S, u.team, s);
    const noDefenders = !S.champs.some(e => e.alive && e.team !== u.team && dist(e, s) < 500);
    if (cover || allies >= 3 || noDefenders || T.mode === 'push') { u.act = 'siege'; attackOrApproach(S, u, s); return; }
  }

  // Move to where the plan wants us.
  const dest = destination(S, u); u.act = 'move';
  if (dest) {
    const tw = enemyTowerAt(S, u.team, dest);
    if (tw && T.mode !== 'push' && !minionCover(S, u.team, tw) && !(T.mode === 'group' && S.champs.filter(a => a.alive && a.team === u.team && dist(a, tw) < 380).length >= 3)) {
      // stop just outside tower range
      const dx = dest.x - tw.x, dy = dest.y - tw.y, d = hyp(dx, dy) || 1;
      const k = (tw.range + 25) / d;
      const sx = tw.x + dx * k, sy = tw.y + dy * k;
      // approach along own side
      const back = retreatPoint(S, u);
      const bx = tw.x + (back.x - tw.x) / dist(back, tw) * (tw.range + 30), by = tw.y + (back.y - tw.y) / dist(back, tw) * (tw.range + 30);
      u.act = 'wait-tower'; moveTo(S, u, (sx + bx * 3) / 4, (sy + by * 3) / 4);
    } else moveTo(S, u, dest.x, dest.y);
  }
}

function chooseTarget(u, enemies) {
  let best = null, bs = 1e9;
  for (const e of enemies) {
    const d = dist(u, e);
    let s = d + (e.hp / e.maxHp) * 160;
    if (u.def.cls === 'Assassin') s = (e.hp / e.maxHp) * 200 + (e.def.cls === 'Marksman' || e.def.cls === 'Mage' ? -60 : 0) + d * 0.4;
    if (u.def.cls === 'Tank') s = d;
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}

function enemyTowerCovering(S, team, p) {
  for (const s of S.units) if ((s.kind === 'tower' || s.kind === 'core') && s.alive && s.team !== team && dist(s, p) < s.range + 15) return s;
  return null;
}
function enemyTowerAt(S, team, p) { return enemyTowerCovering(S, team, p); }
function minionCover(S, team, s) {
  return S.units.some(m => m.kind === 'minion' && m.alive && m.team === team && dist(m, s) < (s.range || 150) + 10);
}
function retreatPoint(S, u) {
  let best = BASE[u.team], bd = dist(u, best);
  for (const s of S.units) if (s.kind === 'tower' && s.alive && s.team === u.team) { const d = dist(s, u); if (d < bd && dist(s, BASE[u.team]) < dist(u, BASE[u.team])) { bd = d; best = s; } }
  return best;
}

function destination(S, u) {
  const T = S.teams[u.team];
  if (T.mode === 'retreat') return BASE[u.team];
  if (T.mode === 'objective' && T.target && T.call && T.call.phase === 'gather') { const p = callStage(S, u.team, T.target), o = GATHER_SPOTS[u.uid % 5]; return { x: p.x + o[0], y: p.y + o[1] }; }
  if (T.mode === 'objective' && T.target) {
    const m = T.target; const toward = BASE[u.team];
    const d = dist(m, toward); const off = (u.def.cls === 'Marksman' || u.def.cls === 'Mage' || u.def.cls === 'Support') ? 110 : 60;
    return { x: m.x + (toward.x - m.x) / d * off, y: m.y + (toward.y - m.y) / d * off };
  }
  if (T.mode === 'defend' && T.target) return T.target;
  if (T.guard && T.guards && T.guards.has(u.uid) && T.mode !== 'objective') return T.guard;
  if (T.mode === 'push' && T.target) return T.target;
  if (T.mode === 'group' && T.target) {
    if (u.splitter) {
      const side = T.pushLane === 'top' ? 'bot' : 'top';
      return teamPos(u.team, side, Math.min(1 - laneFrac(side, 50), laneFront(S, u.team, side) - laneFrac(side, 32)));
    }
    const back = (u.def.cls === 'Marksman' || u.def.cls === 'Mage') ? 30 : 0;
    const d = dist(T.target, BASE[u.team]) || 1;
    return { x: T.target.x + (BASE[u.team].x - T.target.x) / d * back, y: T.target.y + (BASE[u.team].y - T.target.y) / d * back };
  }
  // Laning.
  if (u.role === 'Jungle' || !u.lane) {
    if (S.time >= T.gankAt && !T.gankLane) {
      // pick the lane with the weakest enemy laner
      let best = null, bs = 9;
      for (const lane of LANE_NAMES) {
        const e = S.champs.find(e => e.alive && e.team !== u.team && e.lane === lane);
        if (!e) continue; const s = e.hp / e.maxHp + S.rng() * 0.3;
        if (s < bs) { bs = s; best = lane; }
      }
      T.gankLane = best || 'mid'; T.gankUntil = S.time + 14;
    }
    if (T.gankLane) {
      if (S.time > T.gankUntil) { T.gankLane = null; T.gankAt = S.time + 16 + S.rng() * 8; }
      else return teamPos(u.team, T.gankLane, laneFront(S, u.team, T.gankLane));
    }
    const camps = CAMPS[u.team]; const c = camps[Math.floor(S.time / 12) % camps.length];
    return c;
  }
  const f = laneFront(S, u.team, u.lane);
  const off = (u.def.cls === 'Marksman' || u.def.cls === 'Mage' || u.def.cls === 'Support') ? 90 : 40;
  return teamPos(u.team, u.lane, Math.max(laneFrac(u.lane, 150), f - laneFrac(u.lane, off)));
}

// Walk toward (x, y) around the walls: straight when the way is clear, otherwise via the nav graph. The route is
// kept for a few ticks while the goal stays put, so pathing costs little. A step into a wall slides along it.
function moveTo(S, u, x, y) {
  if (u.rootT > 0 || u.stunT > 0) return;
  if (!walkable(x, y)) { const p = { x, y }; unstick(p); x = p.x; y = p.y; }
  let tx = x, ty = y, nv = u.nav;
  if (nv && S.tick - nv.tick < 5 && hyp(nv.gx - x, nv.gy - y) < 24 && (!nv.p || hyp(nv.p.x - u.x, nv.p.y - u.y) > 8)) { if (nv.p) { tx = nv.p.x; ty = nv.p.y; } }
  else {
    const p = navNext(u.x, u.y, x, y);
    u.nav = { gx: x, gy: y, p, tick: S.tick };
    if (p) { tx = p.x; ty = p.y; }
  }
  const dx = tx - u.x, dy = ty - u.y, d = hyp(dx, dy);
  if (d < 2) return;
  const step = Math.min(d, u.ms * DT);
  u.x += dx / d * step; u.y += dy / d * step;
  if (!walkable(u.x, u.y)) unstick(u);
}

function attackOrApproach(S, u, tgt) {
  const d = dist(u, tgt);
  if (d <= u.range + u.r + (tgt.r || 5)) { if (u.atkCd <= 0) basicAttack(S, u, tgt); }
  else moveTo(S, u, tgt.x, tgt.y);
}

function basicAttack(S, u, tgt) {
  const as = u.as * (u.rapidT > 0 ? (u.def.ab.mult || 1.8) : 1);
  u.atkCd = 1 / as;
  let dmg = u.dmg;
  if (tgt.kind === 'mon') dmg *= 1.2;
  if (tgt.kind === 'minion') dmg *= 0.75 + u.st.LAN / 200; // Laning: cleaner last hits and wave clear
  const before = tgt.hp + (tgt.shield || 0);
  damage(S, u, tgt, dmg, false);
  if (u.ls) u.hp = Math.min(u.maxHp, u.hp + Math.max(0, before - Math.max(0, tgt.hp) - (tgt.shield || 0)) * u.ls);
  // Presentation only: the renderer draws each champion's own attack animation and projectile from this.
  addFx(S, { k: 'atk', src: u.uid, tgt: tgt.uid, x: u.x, y: u.y, tx: tgt.x, ty: tgt.y, team: u.team, ranged: u.range > 60 });
}

function tryAbility(S, u, enemies) {
  if (u.abCd > 0) return;
  const ab = u.def.ab, P = u.abPower;
  const enemyNear = r => enemies.filter(e => dist(e, u) <= r);
  const sx = u.x, sy = u.y; let at = null, tg = null; // where the cast lands, for the renderer
  const allies = () => S.champs.filter(a => a.alive && a.team === u.team);
  let used = false;
  switch (ab.k) {
    case 'slam': {
      const c = enemyNear(ab.range);
      if (!c.length) break;
      let best = null, bn = 0;
      for (const e of c) { const n = c.filter(o => dist(o, e) <= ab.radius).length; if (n > bn) { bn = n; best = e; } }
      const allyCount = S.champs.filter(a => a.alive && a.team === u.team && dist(a, best) < 380).length;
      if (bn >= 2 || allyCount >= 2 || best.hp / best.maxHp < 0.4) {
        if (enemyTowerCovering(S, u.team, best) && allyCount < 3) break;
        u.x = best.x + (u.x - best.x) * 0.2; u.y = best.y + (u.y - best.y) * 0.2;
        for (const e of S.units) if (e.alive && e.team !== u.team && (e.kind === 'champ' || e.kind === 'minion') && dist(e, best) <= ab.radius) { damage(S, u, e, ab.power * P, true); if (e.kind === 'champ') e.stunT = Math.max(e.stunT, ab.stun); }
        addFx(S, { k: 'ring', x: best.x, y: best.y, r: ab.radius, team: u.team, label: ab.name });
        at = best; used = true;
      }
      break;
    }
    case 'fortify': {
      const c = enemyNear(ab.radius);
      if (c.length && u.hp / u.maxHp < 0.9) {
        u.shield += ab.shield * P;
        for (const e of c) { e.tauntT = ab.taunt; e.tauntBy = u; }
        addFx(S, { k: 'ring', x: u.x, y: u.y, r: ab.radius, team: u.team, label: ab.name });
        at = u; used = true;
      }
      break;
    }
    case 'dash': case 'blink': {
      const c = enemyNear(ab.range);
      if (!c.length) break;
      let tgt;
      if (ab.k === 'blink') { tgt = c.reduce((a, b) => (a.hp / a.maxHp < b.hp / b.maxHp ? a : b)); }
      else tgt = c.reduce((a, b) => (dist(a, u) < dist(b, u) ? a : b));
      const allyCount = S.champs.filter(a => a.alive && a.team === u.team && dist(a, tgt) < 380).length;
      const killable = tgt.hp < ab.power * P * 1.6 + u.dmg * 2;
      if (enemyTowerCovering(S, u.team, tgt) && !killable) break;
      if (ab.k === 'blink' && !killable && allyCount < 2) break;
      u.x = tgt.x + (u.x - tgt.x) * 0.15; u.y = tgt.y + (u.y - tgt.y) * 0.15;
      let dmg = ab.power * P;
      if (ab.execute && tgt.hp / tgt.maxHp < 0.4) dmg *= 2;
      const before = tgt.hp;
      damage(S, u, tgt, dmg, true);
      if (ab.stun) tgt.stunT = Math.max(tgt.stunT, ab.stun);
      if (ab.heal) heal(S, u, u, (before - Math.max(0, tgt.hp)) * ab.heal);
      addFx(S, { k: 'dash', x: u.x, y: u.y, team: u.team, label: ab.name });
      at = tgt; tg = tgt; used = true;
      break;
    }
    case 'nuke': case 'field': {
      const c = enemyNear(ab.range);
      if (!c.length) break;
      let best = null, bn = 0;
      for (const e of c) { const n = c.filter(o => dist(o, e) <= ab.radius).length; if (n > bn) { bn = n; best = e; } }
      if (ab.k === 'nuke') {
        for (const e of S.units) if (e.alive && e.team !== u.team && (e.kind === 'champ' || e.kind === 'minion') && dist(e, best) <= ab.radius) damage(S, u, e, ab.power * P, true);
      } else {
        S.effects.push({ k: 'field', x: best.x, y: best.y, r: ab.radius, team: u.team, src: u, dps: ab.power * P, until: S.time + ab.dur });
      }
      addFx(S, { k: 'ring', x: best.x, y: best.y, r: ab.radius, team: u.team, label: ab.name, fill: true });
      at = best; used = true;
      break;
    }
    case 'bolt': {
      const c = enemyNear(ab.range);
      if (!c.length) break;
      const tgt = c.reduce((a, b) => (dist(a, u) < dist(b, u) ? a : b));
      damage(S, u, tgt, ab.power * P, true);
      addFx(S, { k: 'shot', x: u.x, y: u.y, tx: tgt.x, ty: tgt.y, team: u.team, ranged: true, big: true });
      at = tgt; tg = tgt; used = true;
      break;
    }
    case 'root': {
      const c = enemyNear(ab.range);
      if (!c.length) break;
      const tgt = c.reduce((a, b) => (dist(a, u) < dist(b, u) ? a : b));
      const hits = ab.aoe ? c.filter(e => dist(e, tgt) <= ab.aoe) : [tgt];
      for (const e of hits) { damage(S, u, e, ab.power * P, true); e.rootT = Math.max(e.rootT, ab.dur); }
      addFx(S, { k: 'ring', x: tgt.x, y: tgt.y, r: ab.aoe || 22, team: u.team, label: ab.name });
      at = tgt; tg = tgt; used = true;
      break;
    }
    case 'rapid': {
      if (enemyNear(u.range + 40).length) { u.rapidT = ab.dur; addFx(S, { k: 'ring', x: u.x, y: u.y, r: 24, team: u.team, label: ab.name }); at = u; used = true; }
      break;
    }
    case 'heal': {
      const hurt = allies().filter(a => dist(a, u) <= ab.radius && a.hp / a.maxHp < 0.7);
      if (hurt.length && (enemies.length || hurt.length >= 2)) {
        for (const a of allies()) if (dist(a, u) <= ab.radius) heal(S, u, a, ab.power * P);
        addFx(S, { k: 'ring', x: u.x, y: u.y, r: ab.radius, team: u.team, label: ab.name, heal: true });
        at = u; used = true;
      }
      break;
    }
    case 'shield': {
      if (!enemies.length) break;
      const al = allies().filter(a => dist(a, u) <= ab.range && a.hp / a.maxHp < 0.75);
      if (al.length) {
        const tgt = al.reduce((a, b) => (a.hp / a.maxHp < b.hp / b.maxHp ? a : b));
        tgt.shield += ab.power * P;
        addFx(S, { k: 'ring', x: tgt.x, y: tgt.y, r: 20, team: u.team, label: ab.name, heal: true });
        at = tgt; tg = tgt; used = true;
      }
      break;
    }
  }
  if (used) {
    u.abCd = ab.cd; u.lastAbility = S.time;
    addFx(S, { k: 'cast', id: u.def.id, src: u.uid, tgt: tg ? tg.uid : null, sx, sy, x: at.x, y: at.y, team: u.team, r: ab.radius || ab.aoe || 22, label: ab.name });
  }
}

function minionThink(S, m) {
  // target: nearest enemy minion, else champion, else structure within aggro
  let tgt = null, bd = 115;
  for (const e of S.units) {
    if (!e.alive || e.team === m.team || e.kind === 'mon') continue;
    if (e.kind === 'champ' || e.kind === 'minion') {
      const d = dist(m, e) + (e.kind === 'champ' ? 45 : 0); // minions prefer minions over champions
      if (d < bd) { bd = d; tgt = e; }
    }
  }
  if (!tgt) for (const s of S.units) if ((s.kind === 'tower' || s.kind === 'core') && s.alive && s.team !== m.team && structureVulnerable(S, s) && dist(m, s) < 160) { tgt = s; break; }
  if (tgt) {
    if (dist(m, tgt) <= m.range + (tgt.r || 5) + m.r) {
      if (m.atkCd <= 0) { m.atkCd = 1 / m.as; damage(S, m, tgt, m.dmg * (tgt.kind === 'champ' ? 0.6 : tgt.kind === 'minion' ? 1 : 1.7), false); }
    } else moveTo(S, m, tgt.x, tgt.y);
    return;
  }
  // walk the lane
  const s = teamParam(m.team, m.lane, m.x, m.y);
  // if a blocking enemy tower (not vulnerable) — inner towers protected: just walk; they'll stop on aggro
  const p = teamPos(m.team, m.lane, Math.min(1, s + laneFrac(m.lane, 80)));
  moveTo(S, m, p.x, p.y);
}

function structureThink(S, s) {
  if (s.atkCd > 0) return;
  let tgt = null;
  if (s.aggro && s.aggro.alive && s.aggroUntil > S.time && dist(s, s.aggro) <= s.range) tgt = s.aggro;
  if (!tgt) { let bd = s.range; for (const m of S.units) if (m.kind === 'minion' && m.alive && m.team !== s.team) { const d = dist(m, s); if (d <= bd) { bd = d; tgt = m; } } }
  if (!tgt) { let bd = s.range; for (const c of S.champs) if (c.alive && c.team !== s.team) { const d = dist(c, s); if (d <= bd) { bd = d; tgt = c; } } }
  if (!tgt) return;
  s.atkCd = 1;
  const dmg = tgt.kind === 'champ' ? s.dmg * (1 + S.time / 500) : s.dmg * 0.9 + 60;
  damage(S, s, tgt, dmg, false);
  addFx(S, { k: 'shot', x: s.x, y: s.y, tx: tgt.x, ty: tgt.y, team: s.team, ranged: true, tower: true });
}

function monThink(S, m) {
  if (!m.alive) { if (S.time >= m.spawnAt) { m.alive = true; m.hp = m.base * (1 + S.time / 400); m.maxHp = m.hp; m.hitBy = {}; log(S, 'spawn', `The ${m.name} has appeared`, { x: m.x, y: m.y, obj: m.type }); } return; }
  // regen when nobody is around
  const atk = S.champs.filter(c => c.alive && dist(c, m) < 220);
  if (!atk.length) { m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * DT); return; }
  if (m.atkCd > 0) return;
  // hit the champion that hit it most recently
  let tgt = null, bt = -1;
  for (const c of atk) { const h = m.hitBy[c.uid]; if (h != null && h > bt && dist(c, m) < m.range + 120) { bt = h; tgt = c; } }
  if (!tgt) return;
  m.atkCd = 1.2;
  if (dist(tgt, m) <= m.range + 60) { damage(S, m, tgt, m.dmg * (1 + S.time / 200), false); addFx(S, { k: 'shot', x: m.x, y: m.y, tx: tgt.x, ty: tgt.y, team: -1, ranged: false }); }
}

function step(S) {
  if (S.over) return;
  S.time = Math.round((S.time + DT) * 10) / 10; S.tick++;
  // save previous positions for render interpolation
  for (const u of S.units) { if (u.px != null) { u.px = u.x; u.py = u.y; } }
  // waves
  if (S.time >= S.nextWave) { spawnWave(S); S.nextWave += 10; }
  // decision point once a second
  if (S.tick % 10 === 0) { teamThink(S, 0); teamThink(S, 1); }
  // timers
  for (const u of S.units) {
    if (!u.alive) continue;
    if (u.atkCd > 0) u.atkCd -= DT;
    if (u.kind === 'champ') {
      if (u.abCd > 0) u.abCd -= DT; if (u.stunT > 0) u.stunT -= DT; if (u.rootT > 0) u.rootT -= DT; if (u.rapidT > 0) u.rapidT -= DT; if (u.tauntT > 0) u.tauntT -= DT;
      if (u.shield > 0) u.shield = Math.max(0, u.shield - u.maxHp * 0.02 * DT);
      if (u.recallT > 0) {
        u.recallT -= DT;
        if (u.recallT <= 1e-6) { u.recallT = 0; u.recalls++; u.x = u.px = BASE[u.team].x; u.y = u.py = BASE[u.team].y; addFx(S, { k: 'recalled', src: u.uid, x: u.x, y: u.y, team: u.team }); }
      }
    }
  }
  // income + levels
  for (const u of S.champs) {
    const jg = u.role === 'Jungle' && S.teams[u.team].mode === 'lane' && !S.teams[u.team].gankLane;
    const lan = S.time < 75 ? 0.6 + u.st.LAN / 125 : 1;
    // Passive income; the jungler clears camps and the support has no last hits, so both get more of it.
    earn(u, (PASSIVE_GOLD + (jg ? 4.5 : 0) + (u.role === 'Support' ? SUPPORT_GOLD : 0)) * DT); u.xp += (1.6 + (jg ? 3.2 : 0)) * DT * lan;
    let lv = false; while (u.level < 13 && u.xp >= XP_FOR(u.level + 1)) { u.level++; lv = true; }
    if (S.tick % 10 === 0 || lv) refreshStats(S, u);
    if (!u.alive && S.time >= u.respawnAt) { u.alive = true; u.x = u.px = BASE[u.team].x; u.y = u.py = BASE[u.team].y; u.hp = u.maxHp; u.hitBy = {}; }
    if (u.alive && dist(u, BASE[u.team]) < 80) { shop(S, u); u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.18 * DT); }
  }
  // monsters
  monThink(S, S.mons.warden); monThink(S, S.mons.colossus);
  // AI
  const order = S.tick % 2 ? S.units.slice().reverse() : S.units;
  for (const u of order) {
    if (!u.alive || S.over) continue;
    if (u.kind === 'champ') champThink(S, u);
    else if (u.kind === 'minion') minionThink(S, u);
    else if (u.kind === 'tower' || u.kind === 'core') structureThink(S, u);
  }
  for (const m of Object.values(S.mons)) if (m.alive) { m.atkCd -= DT; }
  // ground effects
  S.effects = S.effects.filter(f => f.until > S.time);
  for (const f of S.effects) for (const e of S.units) if (e.alive && e.team !== f.team && (e.kind === 'champ' || e.kind === 'minion') && dist(e, f) <= f.r) damage(S, f.src, e, f.dps * DT, true);
  // champion separation (cosmetic)
  const cs = S.champs.filter(u => u.alive);
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j], dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy);
    if (d > 0 && d < 16) { const k = (16 - d) / 2 / d; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; }
  }
  // Nobody ends a tick inside a wall (dashes and the separation push can put them there).
  for (const u of S.units) if (u.alive && (u.kind === 'champ' || u.kind === 'minion') && !walkable(u.x, u.y)) unstick(u);
  // clean up
  if (S.tick % 20 === 0) S.units = S.units.filter(u => u.alive || u.kind !== 'minion');
  S.fx = S.fx.filter(f => S.time - f.t < (f.k === 'cast' ? 1.6 : 0.8));
  if (S.openFight && S.time - S.openFight.last >= 7) closeFight(S);
  if (S.tick % 50 === 0) S.goldHist.push({ t: S.time, d: goldDiff(S) });
  // Sudden death safety net.
  if (S.time >= 420 && !S.over) {
    const score = t => S.teams[t].towers * 600 + S.teams[t].kills * 150 + champsOf(S, t).reduce((a, c) => a + c.gold, 0);
    S.over = true; S.winner = score(0) >= score(1) ? 0 : 1; S.byPoints = true;
    log(S, 'end', `Time limit: ${S.teams[S.winner].name} wins on points`, { team: S.winner });
  }
  if (S.over) { closeFight(S); S.goldHist.push({ t: S.time, d: goldDiff(S) }); }
}

// The one coaching call: "Take the objective". The team drops what it is doing (no farming, sieging or shopping),
// gathers at the Colossus (or the Warden if the Colossus is down), starts on it together and fights anyone who
// contests. It lasts until the monster dies or CALL_T (55s) runs out, or ends early if fewer than two are left standing.
// Returns false (and spends nothing) when it can't be made: no calls left, a call already running, or no monster up.
const CALL_T = 55, CALLS = 3;
const GATHER_SPOTS = [[0, 0], [38, 12], [-38, -12], [12, -38], [-12, 38]]; // spread round the staging spot (fixed offsets, no trig: replays stay exact)
// Where the team gathers before going in: on its own side of the pit.
function callStage(S, t, m) { const b = BASE[t], d = dist(m, b) || 1; return { x: m.x + (b.x - m.x) / d * 230, y: m.y + (b.y - m.y) / d * 230 }; }
function callTarget(S) { return S.mons.colossus.alive ? S.mons.colossus : S.mons.warden.alive ? S.mons.warden : null; }
function canCall(S, t) { const T = S.teams[t]; return !S.over && T.callsLeft > 0 && !T.call && !!callTarget(S) && champsOf(S, t).filter(c => c.alive).length >= 2; }
function coachCall(S, t) {
  if (!canCall(S, t)) return false;
  const T = S.teams[t], m = callTarget(S);
  T.callsLeft--; T.call = { obj: m.type, at: S.time, until: S.time + CALL_T, phase: 'gather' };
  T.objCommit = null; T.mode = 'objective'; T.target = m;
  log(S, 'call', `${T.name} coach: “Take the ${m.name}!”`, { team: t, x: m.x, y: m.y, obj: m.type, call: 'start' });
  return true;
}
function endCall(S, t, how) {
  const T = S.teams[t], c = T.call; if (!c) return;
  T.call = null; T.objCommit = null;
  const name = S.mons[c.obj].name, secs = Math.round(S.time - c.at);
  const text = { took: `Call worked: ${T.name} took the ${name} in ${secs}s`, lost: `Call failed: ${T.name} lost the ${name}`,
    time: `Call ran out: ${T.name} couldn't finish the ${name}`, down: `Call called off: too many of ${T.name} are down` }[how];
  T.callLog.push({ obj: c.obj, at: c.at, end: S.time, how, hpLeft: S.mons[c.obj].alive ? Math.round(S.mons[c.obj].hp / S.mons[c.obj].maxHp * 100) : 0 });
  log(S, 'call', text, { team: t, call: how });
}

// Fingerprint of a finished match, stored with every league result so a replay can prove it played out exactly
// the same way. Covers the result and every champion's line; any change to the sim (or engine drift) changes it.
// Number-to-string is exactly specified in JS, so the same state gives the same text, and FNV-1a the same hash, everywhere.
function fingerprint(S) {
  const parts = [S.winner, S.tick, S.byPoints ? 1 : 0, S.events.length];
  for (const T of S.teams) parts.push(T.kills, T.towers, T.objectives.length);
  for (const c of S.champs) parts.push(c.def.id, c.player.id, c.kills, c.deaths, c.assists, c.cs, c.level, c.gold, c.dmgDealt, c.healed, c.items.join('+'));
  const s = parts.join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
function runToEnd(S, maxT) { while (!S.over && S.time < (maxT || 1e9)) step(S); return S; }

// ---------- Post-match analysis ----------
function compProfile(picks) {
  const cs = picks.map(id => CHAMP[id]);
  const tags = {};
  for (const c of cs) for (const t of c.tags) tags[t] = (tags[t] || 0) + 1;
  return { tags, classes: cs.map(c => c.cls) };
}
function analyze(S, picks) {
  const out = [];
  const w = S.winner, l = 1 - w;
  const W = S.teams[w], L = S.teams[l];
  // Counter matchups in the draft
  const cnt = t => { let n = 0; for (const a of picks[t]) for (const b of picks[1 - t]) if (counters(CHAMP[a], CHAMP[b])) n++; return n; };
  const cw = cnt(w), cl = cnt(l);
  if (cw !== cl) out.push({ team: cw > cl ? w : l, text: `Draft: ${S.teams[cw > cl ? w : l].name} had ${Math.max(cw, cl)} counter matchups to ${Math.min(cw, cl)}, so their hits landed 12% harder in those duels.` });
  // Mastery and roles
  const cs = t => champsOf(S, t);
  const m = t => cs(t).filter(c => c.mastered).length, off = t => cs(t).filter(c => !c.onRole).length;
  if (m(w) !== m(l)) out.push({ team: m(w) > m(l) ? w : l, text: `Mastery: ${m(w)} of ${W.name}'s players were on mastered champions, against ${m(l)} for ${L.name}.` });
  for (const t of [0, 1]) if (off(t)) out.push({ team: 1 - t, text: `${S.teams[t].name} played ${off(t)} champion${off(t) > 1 ? 's' : ''} off-role (10% weaker): ${cs(t).filter(c => !c.onRole).map(c => `${c.def.name} as ${c.role}`).join(', ')}.` });
  // Scaling
  const scal = t => picks[t].filter(id => CHAMP[id].tags.includes('scaling')).length;
  if (scal(w) > scal(l) && S.time > 210) out.push({ team: w, text: `Scaling: the game went long (${fmt(S.time)}) and ${W.name} had more late-game champions.` });
  if (scal(l) > scal(w) && S.time < 200) out.push({ team: w, text: `Tempo: ${W.name} closed it out in ${fmt(S.time)}, before ${L.name}'s scaling picks came online.` });
  // Objectives
  const ow = W.objectives.length, ol = L.objectives.length;
  if (ow !== ol) out.push({ team: ow > ol ? w : l, text: `Objectives: ${W.name} took ${ow}, ${L.name} took ${ol}.${W.objectives.includes('colossus') ? ` The Colossus gave ${W.name} the siege power to break the base.` : ''}` });
  // Economy: last hits and items.
  const csT = t => cs(t).reduce((a, c) => a + c.cs, 0), itT = t => cs(t).reduce((a, c) => a + c.items.filter(id => ITEM[id].tier >= 2).length, 0);
  const csd = csT(w) - csT(l);
  if (Math.abs(csd) >= 15) out.push({ team: csd > 0 ? w : l, text: `Farm: ${csd > 0 ? W.name : L.name} out-last-hit them ${Math.max(csT(w), csT(l))} to ${Math.min(csT(w), csT(l))}, and finished ${csd > 0 ? itT(w) : itT(l)} full items to ${csd > 0 ? itT(l) : itT(w)}.` });
  // Fights
  const fw = S.fightLog.filter(f => f.w === w).length, fl = S.fightLog.filter(f => f.w === l).length;
  if (fw + fl) out.push({ team: fw >= fl ? w : l, text: `Teamfights: ${W.name} won ${fw}, ${L.name} won ${fl}.` });
  // Biggest swing
  const big = S.fightLog.slice().sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing))[0];
  // Upset: winner behind on kills or gold.
  const gEnd = goldDiff(S) * (w === 0 ? 1 : -1);
  if (W.kills < L.kills || gEnd < -1500) out.unshift({ team: w, text: `Upset: ${W.name} were behind (${W.kills} kills to ${L.kills}${gEnd < 0 ? `, ${(-gEnd / 1000).toFixed(1)}k gold down` : ''}) but broke the core while ${L.name} were away from their base.` });
  // Tactics
  for (const t of [0, 1]) {
    const L = S.teams[t].callLog; if (!L.length) continue;
    const ok = L.filter(c => c.how === 'took');
    out.push({ team: t, text: `Coaching: ${S.teams[t].name} made ${L.length} call${L.length > 1 ? 's' : ''} and ${ok.length === L.length ? (L.length > 1 ? 'all worked' : 'it worked') : ok.length ? ok.length + ' worked' : 'none worked'}${ok.length ? ` (${ok.map(c => `${S.mons[c.obj].name} at ${fmt(c.end)}`).join(', ')})` : ''}.` });
  }
  out.push({ team: null, text: `Tactics: ${S.teams[0].name} played ${S.teams[0].tactic.aggr} / ${S.teams[0].tactic.focus}; ${S.teams[1].name} played ${S.teams[1].tactic.aggr} / ${S.teams[1].tactic.focus}.` });
  // MVP
  const all = S.units.filter(u => u.kind === 'champ');
  const score = c => c.kills * 3 + c.assists * 1.5 - c.deaths * 1.5 + c.dmgDealt / 1500 + c.healed / 1500 + (c.team === w ? 3 : 0);
  const mvp = all.reduce((a, b) => (score(a) > score(b) ? a : b));
  // Stat standouts: a single stat that changed the match, favouring lower-OVR players.
  const cand = [];
  for (const c of all) {
    const avg = champsOf(S, c.team).reduce((x, y) => x + y.player.rating, 0) / 5;
    const under = c.player.rating < avg ? 1.4 : 1;
    const nm = `${c.player.name} (OVR ${c.player.rating}, ${c.def.name})`;
    if (c.st.LAN >= 75 && c.lanGold > 120) cand.push({ team: c.team, v: c.lanGold / 250 * under, text: `${nm}: Laning ${c.st.LAN} timed ${c.cs} last hits, ${Math.round(c.lanGold)} gold of it from minions others had softened.` });
    const legend = c.items.filter(id => ITEM[id].tier === 3);
    if (c.st.MAC >= 75 && legend.length && c.legendAt && c.legendAt < S.time * 0.8) cand.push({ team: c.team, v: (S.time - c.legendAt) / 60 * under, text: `${nm}: Macro ${c.st.MAC} recalled at the right moments and finished ${ITEM[legend[0]].name} by ${fmt(c.legendAt)}.` });
    if (c.st.TF >= 75 && c.tfDmg > 150) cand.push({ team: c.team, v: c.tfDmg / 250 * under, text: `${nm}: Teamfighting ${c.st.TF} added ${(c.tfDmg / 1000).toFixed(1)}k damage in big fights.` });
    if (c.st.MEC >= 78 && c.mecDmg > 400) cand.push({ team: c.team, v: c.mecDmg / 500 * under, text: `${nm}: Mechanics ${c.st.MEC} added ${(c.mecDmg / 1000).toFixed(1)}k damage overall.` });
    if (c.form > 1.04) cand.push({ team: c.team, v: (c.form - 1) * 60 * under, text: `${nm} had a hot day: ${Math.round((c.form - 1) * 100)}% above their usual level.` });
    if (c.form < 0.96) cand.push({ team: c.team, v: (1 - c.form) * 50, text: `${nm} had an off day: ${Math.round((1 - c.form) * 100)}% below their usual level (Consistency ${c.st.CON}).` });
  }
  const standouts = cand.sort((x, y) => y.v - x.v).slice(0, 3);
  return { reasons: out, mvp, bigFight: big, standouts };
}
function fmt(t) { t = Math.floor(t); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

const OMM = { ITEMS, ITEM, BUILDS, ITEM_SLOTS, RECALL_T, STATS, STAT_NAMES, OVR_W, makeRng, ROLES, CLASSES, COUNTERS, CHAMPS, CHAMP, MAP, BASE, LANES, PITS, CAMPS, WALLS, NAV, EDGE, walkable, clearLine, navNext, TEAM_NAMES, CLUBS, HANDLES, DRAFT_ORDER,
  makeRoster, newDraft, available, aiChoice, applyDraft, bestAssignment,
  PLAN_LIMITS, emptyPlan, normalizePlan, planIsEmpty, planChoice, planOrAi, planLineup, createMatch, step, runToEnd, fingerprint, coachCall, canCall, callTarget, callStage, CALL_T, CALLS, analyze, compProfile, fmt, counters, DT, structureVulnerable };
if (typeof module !== 'undefined' && module.exports) module.exports = OMM; else root.OMM = OMM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
