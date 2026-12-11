const OMM = require('../src/sim.js');
const N = +process.argv[2] || 300;
const aggrs = ['safe', 'balanced', 'aggressive'], focs = ['objectives', 'teamfight', 'split'];
let ovr = {n:0,w:0,gap:0}, upset = 0, blue = 0, lens = [], kills = [], byPts = 0, champW = {}, champN = {}, tac = {}, objFirst = 0, towersT = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const rng = OMM.makeRng(1000 + i), used = new Set();
  const rosters = [OMM.makeRoster(rng, used), OMM.makeRoster(rng, used)];
  const d = OMM.newDraft();
  while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, rosters, rng)); }
  const tactic = () => ({ aggr: aggrs[Math.floor(rng() * 3)], focus: focs[Math.floor(rng() * 3)] });
  const teams = [0, 1].map(t => ({ name: OMM.TEAM_NAMES[t], roster: rosters[t], picks: d.picks[t], tactic: tactic() }));
  const S = OMM.createMatch({ seed: 5000 + i, teams });
  OMM.runToEnd(S);
  if (S.winner === 0) blue++;
  lens.push(S.time); kills.push(S.teams[0].kills + S.teams[1].kills); towersT.push(S.teams[0].towers + S.teams[1].towers);
  if (S.byPoints) byPts++;
  const ov = t => rosters[t].reduce((a,p)=>a+p.rating,0)/5; const od = ov(0)-ov(1); if (Math.abs(od) >= 3) { ovr.n++; if ((od > 0) === (S.winner === 0)) ovr.w++; ovr.gap += Math.abs(od); }
  const gd = S.champs.reduce((a,c)=>a+(c.team===S.winner?c.gold:-c.gold),0); if (gd < -3000) upset++;
  for (const t of [0, 1]) {
    for (const id of d.picks[t]) { champN[id] = (champN[id] || 0) + 1; if (S.winner === t) champW[id] = (champW[id] || 0) + 1; }
    const k = teams[t].tactic.aggr + '/' + teams[t].tactic.focus; tac[k] = tac[k] || [0, 0]; tac[k][1]++; if (S.winner === t) tac[k][0]++;
  }
}
lens.sort((a, b) => a - b);
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`matches ${N} in ${Date.now() - t0}ms; blue wr ${(blue / N * 100).toFixed(1)}%; by points ${byPts}`);
console.log(`length avg ${avg(lens).toFixed(0)}s  p10 ${lens[Math.floor(N * .1)]} p50 ${lens[Math.floor(N * .5)]} p90 ${lens[Math.floor(N * .9)]}`);
console.log(`upsets (winner >3k gold behind): ${upset}`);
console.log(`higher-OVR team (gap>=3, avg gap ${(ovr.gap/ovr.n).toFixed(1)}) wins ${(ovr.w/ovr.n*100).toFixed(0)}% of ${ovr.n}`);
console.log(`kills avg ${avg(kills).toFixed(1)}  towers avg ${avg(towersT).toFixed(1)}`);
console.log('champ winrates:'); for (const id of Object.keys(champN).sort((a, b) => champW[b] / champN[b] - champW[a] / champN[a])) console.log(`  ${id.padEnd(12)} ${((champW[id] || 0) / champN[id] * 100).toFixed(0)}% (${champN[id]})`);
console.log('tactics:'); for (const k of Object.keys(tac).sort()) console.log(`  ${k.padEnd(22)} ${(tac[k][0] / tac[k][1] * 100).toFixed(0)}% (${tac[k][1]})`);
