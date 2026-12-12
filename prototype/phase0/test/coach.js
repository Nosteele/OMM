// Does the coaching call work? Same matches with and without one call by team 0 (made at the first chance after
// AT seconds), so the only difference is the call.  node test/coach.js [N=200] [AT=180]
const OMM = require('../src/sim.js');
const N = +process.argv[2] || 200, AT = +process.argv[3] || 180;
function setup(i) {
  const rng = OMM.makeRng(1000 + i), used = new Set(), r = [OMM.makeRoster(rng, used), OMM.makeRoster(rng, used)], d = OMM.newDraft();
  while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, r, rng)); }
  return { seed: 5000 + i, teams: [0, 1].map(t => ({ name: 'T' + t, roster: r[t], picks: d.picks[t], tactic: { aggr: 'balanced', focus: 'teamfight' } })) };
}
const res = { none: { win: 0, obj: 0, n: 0 }, call: { win: 0, obj: 0, n: 0, how: {} } };
for (let i = 0; i < N; i++) for (const mode of ['none', 'call']) {
  const S = OMM.createMatch(setup(i)), R = res[mode]; let t0 = null, o0 = 0;
  while (!S.over) {
    if (t0 == null && S.time >= AT && OMM.canCall(S, 0)) { if (mode === 'call') OMM.coachCall(S, 0); t0 = S.time; o0 = S.teams[0].objectives.length; }
    OMM.step(S);
    if (t0 != null && S.time === Math.round((t0 + 40) * 10) / 10) R.obj += S.teams[0].objectives.length - o0;
  }
  if (t0 == null) continue;
  R.n++; if (S.winner === 0) R.win++;
  for (const c of S.teams[0].callLog) R.how[c.how] = (R.how[c.how] || 0) + 1;
}
for (const k in res) { const R = res[k]; console.log(k.padEnd(5), `win ${(R.win / R.n * 100).toFixed(1)}%`, `objectives in the next 40s ${(R.obj / R.n).toFixed(2)}`, R.how ? JSON.stringify(R.how) : ''); }
