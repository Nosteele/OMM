const OMM = require('../src/sim.js');
const i = 5;
const rng = OMM.makeRng(1000 + i), used = new Set();
const rosters = [OMM.makeRoster(rng, used), OMM.makeRoster(rng, used)];
const d = OMM.newDraft();
while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, rosters, rng)); }
const teams = [0, 1].map(t => ({ name: OMM.TEAM_NAMES[t], roster: rosters[t], picks: d.picks[t], tactic: { aggr: 'balanced', focus: 'teamfight' } }));
const S = OMM.createMatch({ seed: 5000 + i, teams });
while (S.time < 150) { OMM.step(S);
  if (S.tick % 100 === 0) {
    console.log('t', S.time, S.teams.map(t=>t.mode));
    for (const c of S.champs) console.log('  ', c.team, c.def.name.padEnd(12), c.role.padEnd(8), Math.round(c.x), Math.round(c.y), c.alive?'':'dead', c.retreating?'R':'', Math.round(c.hp)+'/'+Math.round(c.maxHp));
    const tw = S.units.filter(u=>u.kind==='tower'&&u.tier===1).map(u=>u.team+u.lane+':'+Math.round(u.hp)); console.log('  towers', tw.join(' '));
    const mins = {}; for (const m of S.units) if (m.kind==='minion'&&m.alive) { const k=m.team+m.lane; mins[k]=(mins[k]||0)+1; } console.log('  minions', JSON.stringify(mins));
  }
}
