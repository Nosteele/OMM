// Builds wwwroot/match.html: the Phase 0 match page (prototype/phase0/src) plus a bridge that reads the match the
// app shell created (window.parent.OMM_MATCH, same origin) and hands it to ui.js as window.OMM_EMBED.
// Watch mode (window.parent.OMM_WATCH = { input, onBack }): replays a league match the server already simmed. The input
// is exactly what the server gave createMatch, so the replay plays out to the same result. ui.js is not changed:
// a small script after it fills in the draft, lineups and tactics and starts the match as a replay.
// Run after any change to prototype/phase0/src:  node build-match.js  (also writes wwwroot/portraits.js)
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'prototype', 'phase0', 'src');
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const bridge = `
(function () {
  var W = null; try { W = window.parent !== window && window.parent.OMM_WATCH; } catch (e) {}
  if (W && W.input) {
    var t = W.input.teams;
    window.OMM_EMBED = { seed: W.input.seed, home: { name: t[0].name, roster: t[0].roster }, away: { name: t[1].name, roster: t[1].roster },
      onResult: function () {}, onAgain: function () { W.onBack && W.onBack(); } };
    return;
  }
  var M = null; try { M = window.parent !== window && window.parent.OMM_MATCH; } catch (e) {}
  if (!M) return;
  // The player DB still uses placeholder champion ids (champ_<role>_<n>). Until it carries the sim's ids,
  // map each one onto the sim champions that list that role, so a player's pool stays on-role and stable.
  function simChamp(id) {
    if (OMM.CHAMP[id]) return id;
    var m = /^champ_([a-z]+)_(\\d+)$/.exec(id); if (!m) return null;
    var role = m[1][0].toUpperCase() + m[1].slice(1);
    var pool = OMM.CHAMPS.filter(function (c) { return c.roles.indexOf(role) >= 0; });
    return pool.length ? pool[(+m[2] - 1) % pool.length].id : null;
  }
  function toSim(p) {
    var best = {};
    p.mastery.forEach(function (x) { var id = simChamp(x.championId); if (id && !(best[id] >= x.value)) best[id] = x.value; });
    var ids = Object.keys(best).sort(function (a, b) { return best[b] - best[a]; });
    var keep = ids.filter(function (id) { return best[id] >= 50; }).slice(0, 3); if (!keep.length) keep = ids.slice(0, 1);
    var mast = {}; keep.forEach(function (id) { mast[id] = best[id]; });
    var s = p.stats;
    return { id: p.id, name: p.handle, role: p.role, rating: p.ovr, stats: { MEC: s.mec, LAN: s.lan, TF: s.tf, MAC: s.mac, CON: s.con, COM: s.com }, mastery: keep, mast: mast };
  }
  window.OMM_EMBED = {
    seed: M.seed,
    home: { name: M.home.name, roster: M.home.players.map(toSim) },
    away: { name: M.away.name, roster: M.away.players.map(toSim) },
    onResult: function (r) { M.onResult && M.onResult(r); },
    onAgain: function () { M.onAgain && M.onAgain(); },
  };
})();
`;
const watch = `
(function () {
  var W = null; try { W = window.parent !== window && window.parent.OMM_WATCH; } catch (e) {}
  if (!W || !W.input) return;
  var t = W.input.teams;
  // Same champion-to-player assignment createMatch makes when no lineup is given.
  function assign(team) { var champs = team.picks.map(function (id) { return OMM.CHAMP[id]; });
    var a = OMM.bestAssignment(champs, team.roster); return team.roster.map(function (_, i) { return team.picks[a[i]]; }); }
  draft = { bans: [t[0].bans ? t[0].bans.slice() : [], t[1].bans ? t[1].bans.slice() : []], picks: [t[0].picks.slice(), t[1].picks.slice()], step: OMM.DRAFT_ORDER.length };
  // A side drafted by its draft plan carries its lineup (each champion on the role the plan picked it for).
  lineup = [t[0].lineup ? t[0].lineup.slice() : assign(t[0]), t[1].lineup ? t[1].lineup.slice() : assign(t[1])];
  tactic = Object.assign({}, t[0].tactic); oppTactic = Object.assign({}, t[1].tactic);
  matchSeed = W.input.seed; calls = [];
  var hide = ['rematch', 'newOpp', 'replay']; hide.forEach(function (id) { var el = document.getElementById(id); if (el) el.hidden = true; });
  var again = document.getElementById('again'); if (again) again.textContent = 'Back to the league';
  startMatch(true);
})();
`;
const out = read('page.html')
  .replace('<title>OMM match prototype</title>', '<title>OMM match</title>')
  .replace('/*SPR*/', () => read('sprites.js'))
  .replace('/*ITEMS*/', () => read('item-icons.js'))
  .replace('/*PORTRAIT*/', () => read('portraits.js'))
  .replace('/*ANIM*/', () => read('anims.js'))
  .replace('/*SIM*/', () => read('sim.js') + '\n' + bridge)
  // ui.js is one block ({ ... }), so its lets are block-scoped: the watch script has to run inside that block.
  .replace('/*UI*/', () => { const ui = read('ui.js').trimEnd(); return ui.startsWith('{') && ui.endsWith('}') ? ui.slice(0, -1) + watch + '}' : ui + '\n' + watch; });
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'match.html'), out);
console.log('built wwwroot/match.html', out.length);

// Draft plan editor data for the app shell (index.html) and the API's validation: the sim's champions, which class
// counters which, the plan limits, and the pixel-art sprites (sprites.js draws them in the browser).
const OMM = require(path.join(src, 'sim.js'));
const champs = {
  champions: OMM.CHAMPS.map(c => ({ id: c.id, name: c.name, cls: c.cls, roles: c.roles, tags: c.tags, color: c.color })),
  counters: OMM.COUNTERS, limits: OMM.PLAN_LIMITS, roles: OMM.ROLES,
  draftOrder: OMM.DRAFT_ORDER, hasBans: OMM.DRAFT_ORDER.some(([k]) => k === 'ban'),
};
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'champions.json'), JSON.stringify(champs, null, 1) + '\n');
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'sprites.js'),
  '// Built by server/build-match.js from prototype/phase0/src/sprites.js. Do not edit.\n' + read('sprites.js') + '\nwindow.SPR = SPR;\n');
console.log('built wwwroot/champions.json and wwwroot/sprites.js');
// The app shell (index.html) loads the same portrait generator as a plain script.
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'portraits.js'), '// Generated by build-match.js from prototype/phase0/src/portraits.js. Do not edit here.\n' + read('portraits.js'));
