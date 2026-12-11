// Economy check: last hits, gold, items and recalls per role, plus match length. node test/economy.js 60
const OMM = require('../src/sim.js');
const N = +process.argv[2] || 60;
const aggrs = ['safe', 'balanced', 'aggressive'], focs = ['objectives', 'teamfight', 'split'];
const snap = { 120: [], 240: [] }, by = {}, lens = []; let byPts = 0, blue = 0, kills = 0;
for (let i = 0; i < N; i++) {
  const rng = OMM.makeRng(1000 + i), used = new Set();
  const rosters = [OMM.makeRoster(rng, used), OMM.makeRoster(rng, used)];
  const d = OMM.newDraft();
  while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, rosters, rng)); }
  const tactic = () => ({ aggr: aggrs[Math.floor(rng() * 3)], focus: focs[Math.floor(rng() * 3)] });
  const S = OMM.createMatch({ seed: 5000 + i, teams: [0, 1].map(t => ({ name: 'T' + t, roster: rosters[t], picks: d.picks[t], tactic: tactic() })) });
  while (!S.over) { OMM.step(S); if (snap[S.time]) snap[S.time].push(S.champs.reduce((a, c) => a + c.gold, 0) / 10); }
  lens.push(S.time); if (S.byPoints) byPts++; if (S.winner === 0) blue++; kills += S.teams[0].kills + S.teams[1].kills;
  for (const c of S.champs) {
    const b = by[c.role] = by[c.role] || { n: 0, cs: 0, gold: 0, items: 0, recalls: 0, purse: 0, leg: 0 };
    b.n++; b.cs += c.cs; b.gold += c.gold; b.items += c.items.length; b.recalls += c.recalls; b.purse += c.purse; b.leg += c.items.filter(id => OMM.ITEM[id].tier === 3).length;
  }
}
lens.sort((a, b) => a - b);
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`matches ${N}; blue ${(blue / N * 100).toFixed(0)}%; by points ${byPts}; kills avg ${(kills / N).toFixed(1)}`);
console.log(`length p10 ${OMM.fmt(lens[Math.floor(N * .1)])} p50 ${OMM.fmt(lens[Math.floor(N * .5)])} p90 ${OMM.fmt(lens[Math.floor(N * .9)])}`);
for (const k in snap) console.log(`avg gold per champion at ${OMM.fmt(+k)}: ${avg(snap[k]).toFixed(0)}`);
console.log('role      cs   gold  items legend recalls unspent');
for (const r of OMM.ROLES) { const b = by[r]; console.log(`${r.padEnd(8)} ${(b.cs / b.n).toFixed(0).padStart(4)} ${(b.gold / b.n).toFixed(0).padStart(6)} ${(b.items / b.n).toFixed(1).padStart(5)} ${(b.leg / b.n).toFixed(2).padStart(6)} ${(b.recalls / b.n).toFixed(1).padStart(7)} ${(b.purse / b.n).toFixed(0).padStart(7)}`); }
