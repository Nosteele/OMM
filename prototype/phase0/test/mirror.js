const OMM = require('../src/sim.js');
let blue = 0; const N = +process.argv[2] || 60;
for (let i = 0; i < N; i++) {
  const rng = OMM.makeRng(77 + i), used = new Set();
  const r = OMM.makeRoster(rng, used);
  const d = OMM.newDraft();
  while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, [r, r], rng)); }
  const picks = d.picks[0];
  const tac = { aggr: 'balanced', focus: 'teamfight' };
  const S = OMM.createMatch({ seed: 900 + i, teams: [0, 1].map(t => ({ name: 'T' + t, roster: r, picks, tactic: tac })) });
  OMM.runToEnd(S); if (S.winner === 0) blue++;
}
console.log('mirror blue wr', (blue / N * 100).toFixed(0) + '%');
