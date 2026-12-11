const OMM = require('../src/sim.js');
const N = +process.argv[2] || 40, gap = +process.argv[3] || 5, only = process.argv[4];
let w = 0;
for (let i = 0; i < N; i++) {
  const rng = OMM.makeRng(300 + i), used = new Set();
  const r = OMM.makeRoster(rng, used);
  const r2 = r.map(p => ({ ...p, stats: Object.fromEntries(Object.entries(p.stats).map(([k, v]) => [k, (!only || only === k) ? v - gap : v])) }));
  const d = OMM.newDraft();
  while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, [r, r], rng)); }
  const tac = { aggr: 'balanced', focus: 'teamfight' };
  const side = i % 2;
  const teams = side ? [{ roster: r2 }, { roster: r }] : [{ roster: r }, { roster: r2 }];
  const S = OMM.createMatch({ seed: 900 + i, teams: teams.map((t, k) => ({ name: 'T' + k, roster: t.roster, picks: d.picks[0], tactic: tac })) });
  OMM.runToEnd(S); if (S.winner === side) w++;
}
console.log(`stronger by ${gap}${only ? ' ' + only : ''}: wins ${(w / N * 100).toFixed(0)}%`);
