const OMM = require('../src/sim.js');
const acts = {}; let n = 0;
for (let i = 0; i < 10; i++) {
const rng = OMM.makeRng(1000 + i), used = new Set();
const rosters = [OMM.makeRoster(rng, used), OMM.makeRoster(rng, used)];
const d = OMM.newDraft();
while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, rosters, rng)); }
const teams = [0, 1].map(t => ({ name: OMM.TEAM_NAMES[t], roster: rosters[t], picks: d.picks[t], tactic: { aggr: 'balanced', focus: 'teamfight' } }));
const S = OMM.createMatch({ seed: 5000 + i, teams });
while (!S.over && S.time < 240) { OMM.step(S); for (const c of S.champs) { const k = !c.alive ? 'dead' : c.stunT>0?'stunned':c.act; acts[k] = (acts[k] || 0) + 1; n++; c.act='?'; } }
}
for (const k in acts) console.log(k.padEnd(12), (acts[k] / n * 100).toFixed(1) + '%');
