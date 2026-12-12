// Browser tests for onboarding: creating a club and the whole tutorial, against a running API.
//   cd server/tests/ui && npm install && npx playwright install chromium webkit && npm test
// OMM_URL (default http://localhost:5080) picks the server; OMM_BROWSERS (default "chromium,webkit") the engines.
// OMM_CHROMIUM points at a Chromium binary to use instead of the one Playwright installed.
// They create clubs with unique names, so any dev database works; never point them at one you care about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pw from 'playwright';

const URL = process.env.OMM_URL || 'http://localhost:5080';
const ENGINES = (process.env.OMM_BROWSERS || 'chromium,webkit').split(',').map(s => s.trim()).filter(Boolean);
const uniq = tag => `UI ${tag} ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 40);

async function launch(engine) {
  try { return await pw[engine].launch(engine === "chromium" && process.env.OMM_CHROMIUM ? { executablePath: process.env.OMM_CHROMIUM } : {}); }
  catch (e) { if (/Executable doesn't exist/.test(e.message)) return null; throw e; }   // engine not installed: skip it
}

/// A page whose app sees no clubs yet (a brand-new manager), however full the database is. Real requests otherwise.
async function freshPage(browser, { view, phone, width, height }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(([v, ph]) => {
    if (sessionStorage.getItem('omm.test.init')) return;   // only before the first load
    sessionStorage.setItem('omm.test.init', '1');
    localStorage.clear();
    localStorage.setItem('omm.view', v);
    if (ph) localStorage.setItem('omm.phoneView', '1');
  }, [view, phone]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  let created = false;
  await page.route('**/api/clubs', async (route, req) => {
    if (req.method() === 'GET' && !created) return route.fulfill({ json: [] });
    if (req.method() === 'POST') created = true;
    return route.continue();
  });
  await page.goto(URL);
  await page.waitForLoadState('networkidle');
  return { ctx, page, errors };
}

async function expectCreated(page, name) {
  await page.waitForFunction(n => [...document.querySelectorAll('#clubSel option')].some(o => o.selected && o.textContent === n), name, { timeout: 15000 });
  await page.waitForSelector('#coach:not([hidden]) h4', { timeout: 15000 });
  assert.match(await page.textContent('#coach h4'), /Build your roster/);
}

const LAYOUTS = [
  { label: 'desktop', width: 1280, height: 900, phone: false },
  { label: 'desktop + Phone view', width: 1280, height: 900, phone: true },
  { label: 'phone', width: 390, height: 844, phone: false },
];

for (const engine of ENGINES) {
  for (const layout of LAYOUTS) {
    test(`${engine} · ${layout.label}: create a club from the Team tab card`, async t => {
      const browser = await launch(engine); if (!browser) return t.skip(`${engine} not installed`);
      try {
        const { page, errors } = await freshPage(browser, { ...layout, view: 'team' });
        const name = uniq('card');
        const card = page.locator('#clubCard');
        await card.getByPlaceholder('Club name').fill(name);
        await card.getByRole('button', { name: 'Create club' }).click();
        await expectCreated(page, name);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });

    // The "+ Club" sheet, from every tab. Before the fix its button was dead whenever the Team card's form also existed.
    for (const view of ['team', 'fa', 'league', 'match']) {
      test(`${engine} · ${layout.label}: create a club from "+ Club" on the ${view} tab`, async t => {
        const browser = await launch(engine); if (!browser) return t.skip(`${engine} not installed`);
        try {
          const { page, errors } = await freshPage(browser, { ...layout, view });
          await page.click('#newClub');
          const sheet = page.locator('#sheet');
          await sheet.getByPlaceholder('Club name').fill(uniq('sheet'));
          const name = await sheet.getByPlaceholder('Club name').inputValue();
          await sheet.getByRole('button', { name: 'Create club' }).click();
          await expectCreated(page, name);
          assert.equal(await page.isVisible('#sheet.open'), false);
          assert.deepEqual(errors, []);
        } finally { await browser.close(); }
      });
    }
  }

  test(`${engine}: Enter submits, an empty name is refused, a taken name says so`, async t => {
    const browser = await launch(engine); if (!browser) return t.skip(`${engine} not installed`);
    try {
      const { page } = await freshPage(browser, { width: 390, height: 844, phone: false, view: 'team' });
      const card = page.locator('#clubCard');
      await card.getByRole('button', { name: 'Create club' }).click();
      assert.match(await card.locator('.welcome-err').textContent(), /Give your club a name/);
      const name = uniq('enter');
      await card.getByPlaceholder('Club name').fill(name);
      await card.getByPlaceholder('Club name').press('Enter');
      await expectCreated(page, name);
      await page.click('#newClub');
      await page.locator('#sheet').getByPlaceholder('Club name').fill(name);
      await page.locator('#sheet').getByRole('button', { name: 'Create club' }).click();
      await page.waitForFunction(() => /taken/.test(document.querySelector('#sheet .welcome-err')?.textContent || ''));
    } finally { await browser.close(); }
  });

  // The whole tutorial: sign five, confirm the lineup, AFK game plan, draft plan, a CPU friendly, the league walkthrough.
  test(`${engine}: the tutorial walks a new manager through every step`, { timeout: 300000 }, async t => {
    const browser = await launch(engine); if (!browser) return t.skip(`${engine} not installed`);
    try {
      const { page, errors } = await freshPage(browser, { width: 390, height: 844, phone: false, view: 'team' });
      const step = async () => (await page.isVisible('#coach:not([hidden])')) ? page.textContent('#coach h4') : null;
      const card = page.locator('#clubCard');
      const name = uniq('tutorial');
      await card.getByPlaceholder('Club name').fill(name);
      await card.getByRole('button', { name: 'Create club' }).click();
      await expectCreated(page, name);

      for (let i = 0; i < 5; i++) {
        assert.match(await step(), /Build your roster/);
        await page.click('#coachGo');
        await page.locator('#faList li.p').first().click();
        await page.click('#signBtn');
        await page.waitForFunction(n => document.querySelector('#rosterVal')?.textContent.startsWith(`${n} /`), i + 1);
      }
      await page.waitForFunction(() => /starting five/.test(document.querySelector('#coach h4')?.textContent || ''));
      // From the Free agents tab the coach first shows the five, then confirms them.
      assert.equal(await page.textContent('#coachGo'), 'Show my five');
      await page.click('#coachGo');
      await page.waitForFunction(() => document.querySelector('#coachGo')?.textContent === 'Looks good');
      assert.equal(await page.isVisible('#teamView'), true);
      await page.click('#coachGo');

      await page.waitForFunction(() => /game plan/.test(document.querySelector('#coach h4')?.textContent || ''));
      await page.click('#coachGo');
      await page.click('#gpAggr button[data-k="aggressive"]');

      await page.waitForFunction(() => /draft plan/.test(document.querySelector('#coach h4')?.textContent || ''));
      await page.click('#coachGo');
      await page.waitForSelector('#dpTip');   // the tutorial's quick-start tip
      await page.locator('#sheet').getByRole('button', { name: 'Fill from my starters' }).click();
      await page.click('#dpSave');

      await page.waitForFunction(() => /friendly/.test(document.querySelector('#coach h4')?.textContent || ''));
      await page.click('#coachGo');
      const frame = await (await page.waitForSelector('#matchFrame')).contentFrame();
      // Through the draft and tactics screens (taking each screen's first button), then skip to the result.
      for (let i = 0; i < 80; i++) {
        const skip = frame.getByRole('button', { name: 'Skip to result' });
        if (await skip.isVisible()) { await skip.click(); break; }
        const labels = await frame.$$eval('button', bs => bs.filter(b => b.offsetParent && !b.disabled).map(b => b.textContent.trim()));
        const filters = ['All', 'Top', 'Jgl', 'Mid', 'Carry', 'Sup', 'New opponent'];
        const pick = labels.find(l => /^(Start|Lock|Confirm|Continue|Next|Kick|Play|Ready|Begin|Go)/i.test(l)) || labels.find(l => !filters.includes(l));
        if (process.env.OMM_DEBUG) console.log(i, labels.slice(0, 8).join(' / '), '=>', pick);
        if (pick) await frame.locator('button:visible', { hasText: pick }).first().click().catch(() => {});
        await page.waitForTimeout(500);
      }
      await page.waitForFunction(() => /recorded/.test(document.querySelector('#arenaNote')?.textContent || ''), null, { timeout: 120000 });
      await page.click('#leaveMatch');

      for (const want of [/first week/, /weekly ladder/, /Coins/]) {
        await page.waitForFunction(re => new RegExp(re).test(document.querySelector('#coach h4')?.textContent || ''), want.source);
        await page.click('#coachGo');
      }
      await page.waitForSelector('#coach', { state: 'hidden' });
      const tut = await page.evaluate(async () => {
        const id = document.querySelector('#clubSel').value;
        return (await fetch(`/api/clubs/${id}/tutorial`)).json();
      });
      assert.equal(tut.done, true);
      assert.ok(tut.steps.every(s => s.done));
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

// ---------- draft plan editor and the coach card, from a club already at the draft-plan step ----------
const API = URL + '/api';
async function call(path, opts = {}) {
  const r = await fetch(API + path, { headers: { 'content-type': 'application/json' }, ...opts });
  const t = await r.text(); if (!r.ok) throw new Error(`${path} ${r.status} ${t}`);
  return t ? JSON.parse(t) : null;
}
/// A club with five signed players, a confirmed lineup and a game plan: the tutorial is on "draft".
async function clubAtDraftStep(tag) {
  const c = await call('/clubs', { method: 'POST', body: JSON.stringify({ name: uniq(tag) }) });
  for (const role of ['Top', 'Jungle', 'Mid', 'Carry', 'Support']) {
    const list = await call(`/free-agents?role=${role}&maxWage=1500&sort=ovr&limit=10`);
    for (const p of list.items || list.players || list) {
      try { await call(`/clubs/${c.id}/signings`, { method: 'POST', body: JSON.stringify({ playerId: p.id, seasons: 1 }) }); break; } catch { }
    }
  }
  const club = await call(`/clubs/${c.id}`);
  await call(`/clubs/${c.id}/lineup`, { method: 'PUT', body: JSON.stringify({ playerIds: club.lineup.filter(Boolean) }) });
  await call(`/clubs/${c.id}/game-plan`, { method: 'PUT', body: JSON.stringify({ aggr: 'balanced', focus: 'objectives' }) });
  assert.equal((await call(`/clubs/${c.id}/tutorial`)).current, 'draft');
  return c;
}
async function clubPage(browser, clubId, { width, height, phone }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  await ctx.addInitScript(([id, ph]) => {
    if (sessionStorage.getItem('omm.test.init')) return;
    sessionStorage.setItem('omm.test.init', '1');
    localStorage.clear(); localStorage.setItem('omm.club', id); localStorage.setItem('omm.view', 'team');
    if (ph) localStorage.setItem('omm.phoneView', '1');
  }, [clubId, phone]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL);
  await page.waitForSelector('#coach:not([hidden]) h4');
  return { page, errors };
}

for (const engine of ENGINES) {
  for (const layout of [...LAYOUTS, { label: 'small phone', width: 375, height: 667, phone: false }]) {
    // The glitch: the champion picker was drawn inside the sliding sheet, so it sat halfway down the editor,
    // scrolled with it and hid its own Cancel button. It must cover the screen, whatever the editor's scroll.
    test(`${engine} · ${layout.label}: the draft plan editor and its champion picker`, { timeout: 120000 }, async t => {
      const browser = await launch(engine); if (!browser) return t.skip(`${engine} not installed`);
      try {
        const c = await clubAtDraftStep('dp');
        const { page, errors } = await clubPage(browser, c.id, layout);
        assert.match(await page.textContent('#coach h4'), /draft plan/);
        await page.click('#coachGo');
        await page.waitForSelector('#dpSave');
        assert.equal(await page.isEnabled('#dpSave'), true, 'a first plan can be saved as it is');
        await page.click('#dpComfort');
        // Scroll the editor down, then add a Jungle champion.
        await page.evaluate(() => { document.querySelector('#sheet').scrollTop = 400; });
        const before = await page.evaluate(() => document.querySelector('#sheet').scrollTop);
        await page.locator('#sheet .dp-add[data-role="Jungle"]').click();
        await page.waitForSelector('.dp-pick');
        const geo = await page.evaluate(() => {
          const o = document.querySelector('.dp-pick').getBoundingClientRect(), x = document.querySelector('#dpPickX').getBoundingClientRect();
          return { inSheet: !!document.querySelector('#sheet .dp-pick'), o: [o.left, o.top, o.width, o.height], w: innerWidth, h: innerHeight, cancel: [x.top, x.bottom] };
        });
        assert.equal(geo.inSheet, false, 'picker is not inside the transformed sheet');
        assert.deepEqual(geo.o.map(Math.round), [0, 0, geo.w, geo.h], 'picker covers the screen');
        assert.ok(geo.cancel[0] >= 0 && geo.cancel[1] <= geo.h, 'Cancel is on screen');
        // Tapping outside closes it; tapping a champion adds it and keeps the editor where it was.
        await page.mouse.click(5, 5);
        assert.equal(await page.isVisible('.dp-pick'), false);
        await page.locator('#sheet .dp-add[data-role="Jungle"]').click();
        await page.locator('.dp-cell:not([disabled])').first().click();
        assert.equal(await page.isVisible('.dp-pick'), false);
        assert.equal(await page.evaluate(() => document.querySelector('#sheet').scrollTop), before);
        // Save stays reachable at the top of the scrolled editor.
        const save = await page.locator('#dpSave').boundingBox();
        assert.ok(save && save.y >= 0 && save.y + save.height <= geo.h, 'Save is on screen');
        await page.click('#dpSave');
        await page.waitForFunction(() => /friendly/.test(document.querySelector('#coach h4')?.textContent || ''));
        // The coach card never makes the page scroll sideways.
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  }

  test(`${engine}: the coach card hides, explains, skips a step and ends without a browser dialog`, { timeout: 120000 }, async t => {
    const browser = await launch(engine); if (!browser) return t.skip(`${engine} not installed`);
    try {
      const c = await clubAtDraftStep('coach');
      const { page, errors } = await clubPage(browser, c.id, { width: 390, height: 844, phone: false });
      let dialogs = 0; page.on('dialog', d => { dialogs++; d.dismiss(); });
      // "Why?" opens the detail.
      await page.click('#coach summary');
      assert.equal(await page.isVisible('#coach details[open]'), true);
      // Hide to a pill and back.
      await page.click('#coachMin');
      assert.match(await page.textContent('#coach'), /Tutorial · 4\/6/);
      await page.click('#coach');
      await page.waitForSelector('#coachGo');
      // Skip this step: on to the friendly.
      await page.click('#coachSkip');
      await page.waitForFunction(() => /friendly/.test(document.querySelector('#coach h4')?.textContent || ''));
      // End tutorial asks inside the card; "Keep going" backs out, "End tutorial" ends it.
      await page.click('#coachOff');
      await page.click('#coachOffNo');
      await page.waitForSelector('#coachGo');
      await page.click('#coachOff');
      await page.click('#coachOffYes');
      await page.waitForSelector('#coach', { state: 'hidden' });
      assert.equal((await call(`/clubs/${c.id}/tutorial`)).done, true);
      assert.equal(dialogs, 0);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
