// League match runner. The API keeps a few of these processes alive and sends one JSON job per line on stdin;
// each answer is one JSON line on stdout. It runs the same sim.js the app uses, so a replay on the phone
// (same seed, same rosters, same picks, same tactics) plays out exactly as the server scored it.
//
// Job:    { id, seed, home: { name, players: [MatchPlayer], plan: { aggr, focus }, draft: DraftPlan|null }, away: { ... } }
//         `draft` is the club's saved draft plan (see normalizePlan in sim.js); null or empty = the draft AI picks.
// Answer: { id, ok: true, winner, homeKills, awayKills, homeTowers, awayTowers, durationS, simVersion, lines, input }
//         { id, ok: false, error }
// `input` is the replay record: what createMatch was given (sim rosters, picks, tactics, seed), plus `simVersion`
// (which sim played it, see version.js) and `result` (the outcome and its fingerprint, which a replay checks itself
// against before it plays). Store it as is.
// `lines` is one stat line per player (both sides): { playerId, team, champion, kills, deaths, assists, cs, gold, damage,
// healed, level, items }. The API records them for player profiles.
// Replay job: { id, replay: input } re-runs a stored `input` with this sim and answers the same shape (the API uses it to
// backfill player lines for league matches played before lines were recorded, and keeps them only if the result matches).
'use strict';
const path = require('path');
const readline = require('readline');
const simPath = process.env.OMM_SIM || path.join(__dirname, '..', '..', 'prototype', 'phase0', 'src', 'sim.js');
const OMM = require(simPath);
const SIM_VERSION = require('./version').simVersionOf(simPath);
// The replay page for this version comes from `node build-match.js`. Without it, new results can't be replayed exactly.
const replayPage = path.join(__dirname, '..', 'src', 'Omm.Api', 'wwwroot', 'replays', SIM_VERSION + '.html');
if (!process.env.OMM_SIM && !require('fs').existsSync(replayPage))
  process.stderr.write(`sim ${SIM_VERSION} has no replay page; run: node server/build-match.js\n`);

const AGGR = ['safe', 'balanced', 'aggressive'], FOCUS = ['objectives', 'teamfight', 'split'];

// The player DB still uses placeholder champion ids (champ_<role>_<n>). Map each onto the sim champions that
// list that role, the same way the app's match page does (server/build-match.js), so pools stay on-role.
function simChamp(id) {
  if (OMM.CHAMP[id]) return id;
  const m = /^champ_([a-z]+)_(\d+)$/.exec(id); if (!m) return null;
  const role = m[1][0].toUpperCase() + m[1].slice(1);
  const pool = OMM.CHAMPS.filter(c => c.roles.includes(role));
  return pool.length ? pool[(+m[2] - 1) % pool.length].id : null;
}

function toSim(p) {
  const best = {};
  for (const x of p.mastery || []) { const id = simChamp(x.championId); if (id && !(best[id] >= x.value)) best[id] = x.value; }
  const ids = Object.keys(best).sort((a, b) => best[b] - best[a]);
  let keep = ids.filter(id => best[id] >= 50).slice(0, 3); if (!keep.length) keep = ids.slice(0, 1);
  const mast = {}; keep.forEach(id => { mast[id] = best[id]; });
  const s = p.stats;
  return { id: p.id, name: p.handle, role: p.role, rating: p.ovr, stats: { MEC: s.mec, LAN: s.lan, TF: s.tf, MAC: s.mac, CON: s.con, COM: s.com }, mastery: keep, mast };
}

function plan(p) {
  return { aggr: AGGR.includes(p && p.aggr) ? p.aggr : 'balanced', focus: FOCUS.includes(p && p.focus) ? p.focus : 'teamfight' };
}

function lines(S) {
  return S.champs.map(u => ({ playerId: u.player.id, team: u.team, champion: u.def.id, kills: u.kills, deaths: u.deaths,
    assists: u.assists, cs: u.cs, gold: Math.round(u.gold), damage: Math.round(u.dmgDealt), healed: Math.round(u.healed),
    level: u.level, items: u.items.slice() }));
}

function replay(input) {
  const S = OMM.createMatch(JSON.parse(JSON.stringify(input)));
  OMM.runToEnd(S);
  return { winner: S.winner, homeKills: S.teams[0].kills, awayKills: S.teams[1].kills, homeTowers: S.teams[0].towers,
    awayTowers: S.teams[1].towers, durationS: Math.max(1, Math.round(S.time)), lines: lines(S), input };
}

function run(job) {
  if (job.replay) return replay(job.replay);
  const rosters = [job.home.players.map(toSim), job.away.players.map(toSim)];
  // Both drafts are made by the draft AI from a stream derived from the seed, so the job is fully deterministic.
  // A side with a draft plan follows it; whatever the plan leaves open (lists used up) goes to the AI.
  const rng = OMM.makeRng((job.seed ^ 0x5bd1e995) >>> 0), d = OMM.newDraft();
  const plans = [job.home, job.away].map(s => { const p = s.draft ? OMM.normalizePlan(s.draft) : null; return p && !OMM.planIsEmpty(p) ? p : null; });
  const intent = [{}, {}], log = [];
  while (d.step < OMM.DRAFT_ORDER.length) {
    const [kind, t] = OMM.DRAFT_ORDER[d.step];
    const c = plans[t] ? OMM.planChoice(d, t, plans[t]) : null;
    const id = c ? c.id : OMM.aiChoice(d, t, rosters, rng);
    if (c && c.role) intent[t][id] = c.role;
    log.push({ kind, team: t, id, why: c ? c.why : (plans[t] ? 'plan fallback' : 'auto') });
    OMM.applyDraft(d, id);
  }
  const side = (s, t) => {
    const out = { name: s.name, roster: rosters[t], picks: d.picks[t], bans: d.bans[t], tactic: plan(s.plan) };
    // Keep each planned champion on the role it was picked for (without a plan createMatch assigns them itself).
    if (plans[t]) out.lineup = OMM.planLineup(d.picks[t], rosters[t], intent[t]);
    return out;
  };
  const input = { seed: job.seed, teams: [side(job.home, 0), side(job.away, 1)], draft: log };
  // createMatch keeps references to the team objects; give it a copy so `input` stays clean for storage.
  const S = OMM.createMatch(JSON.parse(JSON.stringify(input)));
  OMM.runToEnd(S);
  const durationS = Math.max(1, Math.round(S.time));
  input.simVersion = SIM_VERSION;
  input.result = { winner: S.winner, kills: [S.teams[0].kills, S.teams[1].kills], towers: [S.teams[0].towers, S.teams[1].towers],
    durationS, check: OMM.fingerprint(S) };
  return { winner: S.winner, homeKills: S.teams[0].kills, awayKills: S.teams[1].kills, homeTowers: S.teams[0].towers,
    awayTowers: S.teams[1].towers, durationS, simVersion: SIM_VERSION, lines: lines(S), input };
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', line => {
  if (!line.trim()) return;
  let job;
  try { job = JSON.parse(line); } catch (e) { process.stdout.write(JSON.stringify({ id: null, ok: false, error: 'bad_json' }) + '\n'); return; }
  try { process.stdout.write(JSON.stringify(Object.assign({ id: job.id, ok: true }, run(job))) + '\n'); }
  catch (e) { process.stdout.write(JSON.stringify({ id: job.id, ok: false, error: String(e && e.message || e) }) + '\n'); }
});
