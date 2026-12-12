// Builds wwwroot/match.html: the Phase 0 match page (prototype/phase0/src) plus a bridge that reads the match the
// app shell created (window.parent.OMM_MATCH, same origin) and hands it to ui.js as window.OMM_EMBED.
// Watch mode (window.parent.OMM_WATCH = { input, result, onBack, onCheck }): replays a league match the server already
// simmed. The input is exactly what the server gave createMatch. Before it plays, the page runs the whole match once
// off screen and checks it against the stored result (input.result.check, the fingerprint; older results without one
// are checked on winner, kills, towers and length). Only a replay that passes plays as "the real game"; otherwise
// the page says so and shows the real result. ui.js is not changed: a small script after it does all of this.
//
// Replay pages are kept per sim version (wwwroot/replays/<version>.html, see sim/version.js). The app opens the page
// for the version a match was played on, so old matches still replay exactly after the sim changes. Never delete them.
// Run after any change to prototype/phase0/src:  node build-match.js  (also writes wwwroot/portraits.js)
const fs = require('fs'), path = require('path');
const src = path.join(__dirname, '..', 'prototype', 'phase0', 'src');
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const SIM_VERSION = require('./sim/version').simVersion(read('sim.js'));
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

  // Play the whole match once off screen and check it against what the server recorded.
  var real = W.input.result || W.result || null, P = null, reason = '';
  try { P = OMM.runToEnd(newMatchState()); } catch (e) { reason = 'error'; }
  function same(r) {
    if (!P || !r) return false;
    if (r.check) return OMM.fingerprint(P) === r.check;
    return P.winner === r.winner && P.teams[0].kills === r.kills[0] && P.teams[1].kills === r.kills[1]
      && P.teams[0].towers === r.towers[0] && P.teams[1].towers === r.towers[1] && Math.max(1, Math.round(P.time)) === r.durationS;
  }
  var ok = same(real);
  if (!ok && !reason) reason = !real ? 'no_result' : W.input.simVersion !== OMM.SIM_VERSION ? 'old_sim' : 'mismatch';
  window.OMM_REPLAY_CHECK = { ok: ok, reason: ok ? null : reason, simVersion: OMM.SIM_VERSION };
  try { W.onCheck && W.onCheck(window.OMM_REPLAY_CHECK); } catch (e) {}
  if (ok) { startMatch(true); return; }

  // Not faithful: say so plainly, give the real result, and only play the re-run if they ask (labelled the whole way).
  var names = [t[0].name, t[1].name];
  function esc2(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var realText = real ? esc2(names[real.winner]) + ' won, ' + real.kills[0] + ' to ' + real.kills[1] + ' in kills, in ' + OMM.fmt(real.durationS) : '';
  var box = document.createElement('div'); box.id = 'replayNotice';
  box.setAttribute('style', 'position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(6,9,16,.92)');
  box.innerHTML = '<div style="max-width:440px;background:var(--panel,#141a26);border:1px solid var(--line,#2a3344);border-radius:14px;padding:20px;font:15px/1.45 Inter,system-ui,sans-serif;color:var(--ink,#e8edf5)">'
    + '<h2 style="margin:0 0 8px;font-size:19px">This replay can\\'t be shown exactly</h2>'
    + '<p style="margin:0 0 10px">' + (reason === 'no_result' ? 'This match has no stored result to check against.'
      : reason === 'old_sim' ? 'The match engine has changed since this game was played, so playing it again would not show what really happened.'
      : 'Playing this game again here doesn\\'t come out the way it really happened.') + '</p>'
    + (realText ? '<p style="margin:0 0 14px"><b>Real result:</b> ' + realText + '.</p>' : '')
    + '<div style="display:flex;gap:8px;flex-wrap:wrap"><button id="rnBack" class="primary">Back to the league</button>'
    + '<button id="rnAnyway">Watch a re-run anyway</button></div>'
    + '<p style="margin:10px 0 0;font-size:13px;opacity:.7">A re-run uses the same teams, picks and tactics on today\\'s engine. It is not the real game.</p></div>';
  document.body.appendChild(box);
  document.getElementById('rnBack').onclick = function () { W.onBack && W.onBack(); };
  document.getElementById('rnAnyway').onclick = function () {
    box.remove();
    var tag = document.createElement('div'); tag.id = 'replayTag';
    tag.setAttribute('style', 'position:fixed;top:0;left:0;right:0;z-index:40;text-align:center;padding:4px 8px;font:600 12px Inter,system-ui,sans-serif;background:#7a3b12;color:#fff');
    tag.innerHTML = 'Re-run, not the real game' + (realText ? '. Real result: ' + realText : '');
    document.body.appendChild(tag);
    startMatch(true);
  };
})();
`;
const out = read('page.html')
  .replace('<title>OMM match prototype</title>', '<title>OMM match</title>')
  .replace('/*SPR*/', () => read('sprites.js'))
  .replace('/*ITEMS*/', () => read('item-icons.js'))
  .replace('/*PORTRAIT*/', () => read('portraits.js'))
  .replace('/*ANIM*/', () => read('anims.js'))
  .replace('/*SIM*/', () => read('sim.js') + '\nOMM.SIM_VERSION = ' + JSON.stringify(SIM_VERSION) + ';\n' + bridge)
  // ui.js is one block ({ ... }), so its lets are block-scoped: the watch script has to run inside that block.
  .replace('/*UI*/', () => { const ui = read('ui.js').trimEnd(); return ui.startsWith('{') && ui.endsWith('}') ? ui.slice(0, -1) + watch + '}' : ui + '\n' + watch; });
const www = path.join(__dirname, 'src', 'Omm.Api', 'wwwroot');
fs.writeFileSync(path.join(www, 'match.html'), out);
// The replay page for this sim version. Pages for older versions stay, so their matches keep replaying exactly.
fs.mkdirSync(path.join(www, 'replays'), { recursive: true });
fs.writeFileSync(path.join(www, 'replays', SIM_VERSION + '.html'), out);
console.log('built wwwroot/match.html and wwwroot/replays/' + SIM_VERSION + '.html', out.length);

// Draft plan editor data for the app shell (index.html) and the API's validation: the sim's champions, which class
// counters which, the plan limits, and the pixel-art sprites (sprites.js draws them in the browser).
const OMM = require(path.join(src, 'sim.js'));
const champs = {
  // ab, desc, scale, early, siege, classes and builds feed the champion guide (champion-guide.js).
  champions: OMM.CHAMPS.map(c => ({ id: c.id, name: c.name, cls: c.cls, roles: c.roles, tags: c.tags, color: c.color,
    ab: c.ab, desc: c.desc, scale: c.scale || 1, early: c.early || 1, siege: c.siege || 1 })),
  counters: OMM.COUNTERS, limits: OMM.PLAN_LIMITS, roles: OMM.ROLES,
  draftOrder: OMM.DRAFT_ORDER, hasBans: OMM.DRAFT_ORDER.some(([k]) => k === 'ban'),
  items: OMM.ITEMS.map(i => ({ id: i.id, name: i.name, tier: i.tier, cost: i.cost, s: i.s, from: i.from, desc: i.desc })),
  classes: OMM.CLASSES, builds: OMM.BUILDS,
};
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'champions.json'), JSON.stringify(champs, null, 1) + '\n');
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'sprites.js'),
  '// Built by server/build-match.js from prototype/phase0/src/sprites.js. Do not edit.\n' + read('sprites.js') + '\nwindow.SPR = SPR;\n');
console.log('built wwwroot/champions.json and wwwroot/sprites.js');
// The champion guide plays each champion's attack and ability with the match's own animation code, and shows item icons.
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'anims.js'),
  '// Built by server/build-match.js from prototype/phase0/src/anims.js. Do not edit.\n' + read('anims.js') + '\nwindow.ANIM = ANIM;\n');
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'item-icons.js'),
  '// Built by server/build-match.js from prototype/phase0/src/item-icons.js. Do not edit.\n' + read('item-icons.js') + '\nwindow.ITEMICON = ITEMICON;\n');
// The app shell (index.html) loads the same portrait generator as a plain script.
fs.writeFileSync(path.join(__dirname, 'src', 'Omm.Api', 'wwwroot', 'portraits.js'), '// Generated by build-match.js from prototype/phase0/src/portraits.js. Do not edit here.\n' + read('portraits.js'));
