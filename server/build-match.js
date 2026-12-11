// Builds wwwroot/match.html: the Phase 0 match page (prototype/phase0/src) plus a bridge that reads the match the
// app shell created (window.parent.OMM_MATCH, same origin) and hands it to ui.js as window.OMM_EMBED.
// Run after any change to prototype/phase0/src:  node build-match.js
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'prototype', 'phase0', 'src');
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const bridge = `
(function () {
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
const out = read('page.html')
  .replace('<title>OMM match prototype</title>', '<title>OMM match</title>')
  .replace('/*SPR*/', () => read('sprites.js'))
  .replace('/*ANIM*/', () => read('anims.js'))
  .replace('/*SIM*/', () => read('sim.js') + '\n' + bridge)
  .replace('/*UI*/', () => read('ui.js'));
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'match.html'), out);
console.log('built wwwroot/match.html', out.length);
