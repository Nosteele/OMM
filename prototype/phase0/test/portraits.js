// Portraits are deterministic per player id, keep the same face as the player ages, and vary across players.
// Run: node test/portraits.js
const P = require('../src/portraits.js');
const ids = Array.from({ length: 2000 }, (_, i) => 'player-' + i);
const key = (id, o) => JSON.stringify(P.grid(id, o));
let fail = 0; const check = (ok, msg) => { if (!ok) { fail++; console.log('FAIL', msg); } };
for (const id of ids.slice(0, 200)) {
  check(key(id, { age: 24 }) === key(id, { age: 24 }), 'same id, same portrait: ' + id);
  const a = P.traits(id, 19), b = P.traits(id, 39);
  for (const k of ['skin', 'hair', 'head', 'eyes', 'mouth', 'glasses', 'headset', 'faceW']) check(JSON.stringify(a[k]) === JSON.stringify(b[k]), `${id}: ${k} changed with age`);
  check(key(id, { colors: ['#3a9cff', '#e9edf4'] }) !== key(id, { colors: ['#ff5b3d', '#1d1420'] }), 'kit colours show: ' + id);
}
const uniq = new Set(ids.map(id => key(id, { age: 24 })));
check(uniq.size > ids.length * 0.99, `distinct faces: ${uniq.size}/${ids.length}`);
const skins = new Set(ids.map(id => P.traits(id, 24).skin[0]));
check(skins.size === P.SKIN_TONES, `all ${P.SKIN_TONES} skin tones used`);
console.log(fail ? `${fail} failures` : `ok: ${uniq.size}/${ids.length} distinct faces`);
process.exit(fail ? 1 : 0);
