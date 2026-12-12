// Browser test for the player sheet's bottom tabs (Overview, Career, Champions, Matches), against a running API.
// Plays one friendly through the API with real stat lines so the profile has something to show.
//   cd server/tests/ui && npm install && npm test   (OMM_URL, OMM_BROWSERS as in onboarding.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pw from 'playwright';

const URL = process.env.OMM_URL || 'http://localhost:5080';
const ENGINES = (process.env.OMM_BROWSERS || 'chromium,webkit').split(',').map(s => s.trim()).filter(Boolean);
const ROLES = ['Top', 'Jungle', 'Mid', 'Carry', 'Support'];

async function api(path, body) {
  const r = await fetch(URL + '/api' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

async function clubWithAFriendly() {
  let club = await api('/clubs', { name: `UI prof ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}` });
  for (const role of ROLES) {
    const p = (await api(`/free-agents?role=${role}&maxWage=105&sort=wage&dir=desc&limit=20`)).items[Math.floor(Math.random() * 20)];
    club = await api(`/clubs/${club.id}/signings`, { playerId: p.id, seasons: 1 });
  }
  const m = await api(`/clubs/${club.id}/matches`, { mode: 'cpu' });
  const data = await (await fetch(URL + '/champions.json')).json();
  const players = m.home.players.map((p, i) => ({ playerId: p.id, team: 0, champion: data.champions[i].id, kills: 2, deaths: 1, assists: 4,
    cs: 90, gold: 7000, damage: 9000, healed: 0, level: 11, items: [data.items[0].id] }));
  await api(`/clubs/${club.id}/matches/${m.id}/result`, { winner: 0, homeKills: 12, awayKills: 5, homeTowers: 5, awayTowers: 1, durationS: 840, players });
  return { club, mid: m.home.players[2], champ: data.champions[2].name };
}

for (const engine of ENGINES) {
  test(`${engine}: the player sheet's tabs show career, champions and matches`, async t => {
    let browser;
    try { browser = await pw[engine].launch(engine === "chromium" && process.env.OMM_CHROMIUM ? { executablePath: process.env.OMM_CHROMIUM } : {}); }
    catch (e) { if (/Executable doesn't exist/.test(e.message)) return t.skip(`${engine} not installed`); throw e; }
    try {
      const { club, mid, champ } = await clubWithAFriendly();
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.addInitScript(id => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('omm.club', id); localStorage.setItem('omm.view', 'team'); } }, club.id);
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(URL); await page.waitForLoadState('networkidle');
      await page.evaluate(id => openPlayer(id), mid.id);
      await page.waitForSelector('#pnav button.on[data-t="overview"]');
      await page.waitForSelector('#snap .kpi');   // career snapshot on the Overview

      await page.click('#pnav button[data-t="career"]');
      await page.waitForSelector('.stint');
      assert.match(await page.textContent('.stint'), new RegExp(club.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(await page.textContent('.stint'), /now/);

      await page.click('#pnav button[data-t="champs"]');
      await page.waitForSelector('.crow');
      assert.match(await page.textContent('.pbody'), new RegExp(champ));

      await page.click('#pnav button[data-t="games"]');
      await page.waitForSelector('.grow');
      assert.match(await page.textContent('.grow'), /Win/);
      assert.match(await page.textContent('.grow'), /2\/1\/4/);

      // The scope switch reloads the same tabs for friendlies only.
      await page.click('#pscope button[data-s="friendly"]');
      await page.waitForSelector('#pscope button.on[data-s="friendly"]');
      await page.waitForSelector('.grow');

      // The bottom tabs stay on screen (pinned inside the sheet) after scrolling.
      const nav = await page.locator('#pnav').boundingBox();
      assert.ok(nav && nav.y + nav.height <= 844 + 1, 'tab bar inside the viewport');

      // Every stat has an "i" that opens a note (from any tab, it jumps to Overview); tapping it again closes it.
      await page.click('.ibtn[data-info="ovr"]');
      await page.waitForSelector('#pnav button.on[data-t="overview"]');
      assert.match(await page.textContent('.pinfo'), /For a Mid/);
      for (const k of ['mec', 'lan', 'tf', 'mac', 'con', 'com', 'traits', 'pool']) {
        await page.click(`.ibtn[data-info="${k}"]`);
        assert.equal(await page.locator('.pinfo').count(), 1, `${k}: one note open`);
        assert.equal(await page.getAttribute(`.ibtn[data-info="${k}"]`, 'aria-expanded'), 'true');
      }
      assert.match(await page.textContent('.pinfo'), /mastery/i);
      await page.click('.ibtn[data-info="pool"]');
      assert.equal(await page.locator('.pinfo').count(), 0, 'tapping the same i closes the note');
      await page.click('.ibtn[data-info="mec"]');
      await page.click('.pinfo h4 button');
      assert.equal(await page.locator('.pinfo').count(), 0, 'the × closes the note');
      const sheet = await page.$eval('#sheet', el => [el.scrollWidth, el.clientWidth]);
      assert.ok(sheet[0] <= sheet[1], 'no sideways scroll in the sheet');
      assert.deepEqual(errors, []);
      await ctx.close();
    } finally { await browser.close(); }
  });
}
