const OMM = require('../src/sim.js');
const i = 5;
const rng = OMM.makeRng(1000 + i), used = new Set();
const rosters = [OMM.makeRoster(rng, used), OMM.makeRoster(rng, used)];
const d = OMM.newDraft();
while (d.step < OMM.DRAFT_ORDER.length) { const [, t] = OMM.DRAFT_ORDER[d.step]; OMM.applyDraft(d, OMM.aiChoice(d, t, rosters, rng)); }
const teams = [0, 1].map(t => ({ name: OMM.TEAM_NAMES[t], roster: rosters[t], picks: d.picks[t], tactic: { aggr: 'balanced', focus: 'teamfight' } }));
const S = OMM.createMatch({ seed: 5000 + i, teams });
while (S.time < 120) { OMM.step(S);
  if (S.tick % 50 === 0) {
    const out = [];
    for (const lane of ['top','mid','bot']) { const m = S.units.filter(u => u.kind==='minion'&&u.alive&&u.lane===lane); out.push(lane+': B'+m.filter(x=>x.team===0).length+' R'+m.filter(x=>x.team===1).length + ' blueFront ' + Math.round(Math.max(0,...m.filter(x=>x.team===0).map(x=>OMM.laneParamX?0:0))) ); }
    const tw = S.units.filter(u=>u.kind==='tower').map(u=>(u.team?'R':'B')+u.lane[0]+u.tier+':'+Math.round(u.hp)).join(' ');
    const mins = S.units.filter(u => u.kind==='minion'&&u.alive).map(m=>Math.round(m.x/100)+','+Math.round(m.y/100)+(m.team?'r':'b'));
    console.log(S.time, tw); console.log('   ', mins.join(' '));
  }
}
