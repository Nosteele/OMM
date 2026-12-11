const OMM = require('../src/sim.js');
const i = +process.argv[2] || 0;
const rng = OMM.makeRng(1000 + i), used = new Set();
const rosters = [OMM.makeRoster(rng, used), OMM.makeRoster(rng, used)];
const d = OMM.newDraft();
while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, rosters, rng)); }
const teams = [0, 1].map(t => ({ name: OMM.TEAM_NAMES[t], roster: rosters[t], picks: d.picks[t], tactic: { aggr: 'balanced', focus: 'teamfight' } }));
const S = OMM.createMatch({ seed: 5000 + i, teams });
let last = 0; const t0=Date.now();
while (!S.over) { OMM.step(S); if (S.time - last >= (+process.argv[3]||30)) { last = S.time; const c = S.champs.map(c => `${c.def.name.slice(0,5)}${c.alive?'':'†'} L${c.level} ${Math.round(c.gold)}`); console.log('--', OMM.fmt(S.time), S.teams.map(t=>t.mode+':'+t.pushLane).join(' | '), 'units', S.units.length); console.log('  ', c.join(', ')); } }
console.log('ms', Date.now()-t0);
for (const e of S.events) if (e.type !== 'kill') console.log(OMM.fmt(e.t), e.text);
console.log('kills', S.teams.map(t => t.kills));
