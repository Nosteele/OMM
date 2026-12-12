// Replays must show exactly what happened. These tests need no API or database: they run the league sim runner
// directly and open the built replay pages from wwwroot in a headless browser.
//   npm install && npx playwright install chromium webkit && npm run test:replay
// OMM_BROWSERS (default "chromium,webkit") picks the engines; WebKit is what iPhones run, so it checks that a replay
// on a phone comes out exactly like the server (Node) did. An engine that isn't installed is skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pw = require('playwright');
const ENGINES = (process.env.OMM_BROWSERS || 'chromium,webkit').split(',').map(s => s.trim()).filter(Boolean);
const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.join(here, '..', '..');
const WWW = path.join(SERVER, 'src', 'Omm.Api', 'wwwroot');
const SIM = path.join(SERVER, '..', 'prototype', 'phase0', 'src', 'sim.js');
const { simVersionOf } = require(path.join(SERVER, 'sim', 'version.js'));
const VERSION = simVersionOf(SIM);

// Two sides of public players from the sample rookie class, in the API's MatchPlayer shape.
const rookies = JSON.parse(fs.readFileSync(path.join(SERVER, '..', 'tools', 'player-gen', 'rookies_sample.json'), 'utf8'));
const ROLES = ['Top', 'Jungle', 'Mid', 'Carry', 'Support'];
const card = p => ({ id: p.id, handle: p.handle, role: p.role, ovr: p.ovr,
  stats: { mec: p.mec, lan: p.lan, tf: p.tf, mac: p.mac, con: p.con, com: p.com },
  mastery: Object.entries(p.mastery).map(([championId, value]) => ({ championId, value })) });
const five = k => ROLES.map(r => card(rookies.filter(p => p.role === r)[k]));
const plan = { bans: ['', '', ''], picks: [['', '', ''], ['', '', ''], ['', '', ''], ['', '', ''], ['', '', '']] };

function runLeague(jobs) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(SERVER, 'sim', 'runner.js')]);
    let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('error', reject);
    p.on('close', () => { try { resolve(out.trim().split('\n').map(l => JSON.parse(l))); } catch (e) { reject(new Error(err || e.message)); } });
    p.stdin.end(jobs.map(j => JSON.stringify(j)).join('\n') + '\n');
  });
}

const JOBS = [1, 2, 3, 4].map(i => ({ id: i, seed: 1000 + i * 7919,
  home: { name: 'Harbor Lynx', players: five(i), plan: { aggr: ['safe', 'balanced', 'aggressive'][i % 3], focus: 'objectives' }, draft: null },
  away: { name: 'Static Owls', players: five(i + 10), plan: { aggr: 'balanced', focus: ['teamfight', 'split'][i % 2] }, draft: i === 4 ? plan : null } }));
let results;
test.before(async () => { results = await runLeague(JOBS); });

// The app shell in miniature: match.html reads OMM_WATCH from its parent frame.
let server, port, watch = null;
const browsers = {};
test.before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/') {
      res.setHeader('content-type', 'text/html');
      res.end(`<script>window.OMM_WATCH = ${JSON.stringify(watch)}; OMM_WATCH.onBack = () => { window.back = true; };
        OMM_WATCH.onCheck = c => { window.check = c; };</script><iframe id="f" src="${url.searchParams.get('page')}" width="1200" height="900"></iframe>`);
      return;
    }
    const file = path.join(WWW, path.normalize(url.pathname));
    if (!file.startsWith(WWW) || !fs.existsSync(file)) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', 'text/html'); res.end(fs.readFileSync(file));
  }).listen(0);
  port = server.address().port;
});
test.after(async () => { for (const b of Object.values(browsers)) await b?.close(); server?.close(); });

async function launch(engine) {
  if (!(engine in browsers)) {
    try { browsers[engine] = await pw[engine].launch(engine === "chromium" && process.env.OMM_CHROMIUM ? { executablePath: process.env.OMM_CHROMIUM } : {}); }
    catch (e) { if (/Executable doesn't exist/.test(e.message)) browsers[engine] = null; else throw e; }
  }
  return browsers[engine];
}
// One test per engine; skipped where the engine isn't installed.
function browserTest(name, fn) {
  for (const engine of ENGINES) test(`${name} (${engine})`, async t => {
    const browser = await launch(engine); if (!browser) return t.skip(`${engine} not installed`);
    await fn(browser);
  });
}

async function open(browser, page, w) {
  watch = w;
  const tab = await browser.newPage();
  await tab.goto(`http://localhost:${port}/?page=${encodeURIComponent(page)}`);
  await tab.waitForFunction(() => window.check);
  return { tab, frame: tab.frameLocator('#f'), check: await tab.evaluate(() => window.check) };
}
const banner = async frame => (await frame.locator('#banner').innerText()).replace(/\s+/g, ' ');
const minsecs = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

test('every league result records the sim version it was played on and a fingerprint', () => {
  for (const r of results) {
    assert.equal(r.ok, true, r.error);
    assert.equal(r.simVersion, VERSION);
    assert.equal(r.input.simVersion, VERSION);
    assert.match(r.input.result.check, /^[0-9a-f]{8}$/);
    assert.deepEqual([r.input.result.winner, ...r.input.result.kills, ...r.input.result.towers, r.input.result.durationS],
      [r.winner, r.homeKills, r.awayKills, r.homeTowers, r.awayTowers, r.durationS]);
  }
});

test('the app ships a replay page for the current sim, built from the current sim.js', () => {
  const page = path.join(WWW, 'replays', VERSION + '.html');
  assert.ok(fs.existsSync(page), `missing replays/${VERSION}.html: run node server/build-match.js`);
  const sim = fs.readFileSync(SIM, 'utf8').replace(/\r\n/g, '\n');
  for (const f of [page, path.join(WWW, 'match.html')]) {
    const html = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    assert.ok(html.includes(sim), `${path.basename(f)} is out of date: run node server/build-match.js`);
    assert.ok(html.includes(`OMM.SIM_VERSION = "${VERSION}"`));
  }
});

test('every kept replay page carries the version it is named after', () => {
  for (const f of fs.readdirSync(path.join(WWW, 'replays')).filter(f => f.endsWith('.html')))
    assert.ok(fs.readFileSync(path.join(WWW, 'replays', f), 'utf8').includes(`OMM.SIM_VERSION = "${f.slice(0, -5)}"`), f);
});

test('the sim uses only arithmetic that is exact in every browser', () => {
  // These may round differently between Safari, Chrome and Node, which would let a replay drift from the server.
  const src = fs.readFileSync(SIM, 'utf8');
  assert.doesNotMatch(src, /Math\.(hypot|sin|cos|tan|asin|acos|atan2?|sinh|cosh|tanh|exp|expm1|log(1p|2|10)?|pow|cbrt)\b/);
  assert.doesNotMatch(src, /\*\*/);
});

test("a team's kills are always the sum of its players' kills", () => {
  // A death no champion gets credit for (a tower or minions finished it) is an execution: a death, not a team kill.
  const OMM = require(SIM);
  for (let i = 1; i <= 120; i++) {
    const rng = OMM.makeRng(i), used = new Set();
    const S = OMM.createMatch({ seed: i * 977, teams: [0, 1].map(k => ({ name: 'T' + k, roster: OMM.makeRoster(rng, used),
      picks: OMM.CHAMPS.slice(k * 7, k * 7 + 5).map(c => c.id), tactic: { aggr: ['safe', 'balanced', 'aggressive'][i % 3], focus: 'teamfight' } })) });
    OMM.runToEnd(S);
    for (const t of [0, 1])
      assert.equal(S.champs.filter(c => c.team === t).reduce((a, c) => a + c.kills, 0), S.teams[t].kills, `seed ${i * 977}, team ${t}`);
  }
});

browserTest('a replay checks itself and plays exactly the game the server scored', async browser => {
  for (const r of results) {
    const { tab, frame, check } = await open(browser, `replays/${r.simVersion}.html`, { input: r.input });
    assert.deepEqual(check, { ok: true, reason: null, simVersion: VERSION });
    assert.equal(await frame.locator('#replayNotice').count(), 0);
    await frame.locator('#speed [data-s=skip]').click();
    await frame.locator('#banner h1').waitFor();
    const text = await banner(frame);
    assert.ok(text.includes(`${r.winner ? 'Static Owls' : 'Harbor Lynx'} won in ${minsecs(r.durationS)}`) || text.includes(`won in ${minsecs(r.durationS - 1)}`), text);
    assert.ok(text.includes(`Kills ${r.homeKills} to ${r.awayKills}, towers ${r.homeTowers} to ${r.awayTowers}`), text);
    // The players' K/D/A on the result screen add up to the same kills as the league table.
    const kda = await frame.locator('#stats tr').evaluateAll(rows => rows.slice(1).map(tr => [tr.cells[0].className, +tr.cells[2].textContent.split('/')[0]]));
    const sum = cls => kda.filter(([c]) => c === cls).reduce((a, [, k]) => a + k, 0);
    assert.deepEqual([sum('tide'), sum('ember')], [r.homeKills, r.awayKills]);
    await tab.close();
  }
});

browserTest('a result the replay cannot reproduce is never shown as the real game', async browser => {
  const r = results[0];
  // As if the sim changed after this match and its replay page was lost: same input, a fingerprint this sim can't make.
  const changed = { ...r.input, simVersion: '000000000000', result: { ...r.input.result, check: '00000000' } };
  const { tab, frame, check } = await open(browser, 'match.html', { input: changed });
  assert.deepEqual([check.ok, check.reason], [false, 'old_sim']);
  const notice = frame.locator('#replayNotice');
  await notice.waitFor();
  const name = r.winner ? 'Static Owls' : 'Harbor Lynx';
  assert.match(await notice.innerText(), new RegExp(`Real result: ${name} won, ${r.homeKills} to ${r.awayKills} in kills`));
  // The match is not playing behind the notice; "Watch a re-run anyway" plays it with a label that stays up.
  assert.equal(await frame.locator('#s-match.show').count(), 0);
  await frame.locator('#rnAnyway').click();
  await frame.locator('#s-match.show').waitFor();
  assert.match(await frame.locator('#replayTag').innerText(), /not the real game/i);
  await tab.close();
  // Back to the league from the notice.
  const second = await open(browser, 'match.html', { input: changed });
  await second.frame.locator('#rnBack').click();
  assert.equal(await second.tab.evaluate(() => window.back), true);
  await second.tab.close();
});

browserTest('results stored before versioning are checked against the fixture result', async browser => {
  const r = results[1];
  const { simVersion, result, ...legacy } = r.input;   // what older fixtures hold: just the sim input
  const real = { winner: r.winner, kills: [r.homeKills, r.awayKills], towers: [r.homeTowers, r.awayTowers], durationS: r.durationS };
  let o = await open(browser, 'match.html', { input: legacy, result: real });
  assert.equal(o.check.ok, true);
  await o.tab.close();
  o = await open(browser, 'match.html', { input: legacy, result: { ...real, winner: 1 - real.winner } });
  assert.deepEqual([o.check.ok, o.check.reason], [false, 'old_sim']);
  await o.frame.locator('#replayNotice').waitFor();
  await o.tab.close();
  o = await open(browser, 'match.html', { input: legacy });
  assert.deepEqual([o.check.ok, o.check.reason], [false, 'no_result']);
  await o.tab.close();
});
