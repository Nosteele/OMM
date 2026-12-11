// Browser tests for onboarding: creating a club and the whole tutorial, against a running API.
//   cd server/tests/ui && npm install && npx playwright install chromium webkit && npm test
// OMM_URL (default http://localhost:5080) picks the server; OMM_BROWSERS (default "chromium,webkit") the engines.
// They create clubs with unique names, so any dev database works; never point them at one you care about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pw from 'playwright';

const URL = process.env.OMM_URL || 'http://localhost:5080';
const ENGINES = (process.env.OMM_BROWSERS || 'chromium,webkit').split(',').map(s => s.trim()).filter(Boolean);
const uniq = tag => `UI ${tag} ${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`.slice(0, 40);

async function launch(engine) {
  try { return await pw[engine].launch(); }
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
      await page.click('#coachGo');

      await page.waitForFunction(() => /game plan/.test(document.querySelector('#coach h4')?.textContent || ''));
      await page.click('#coachGo');
      await page.click('#gpAggr button[data-k="aggressive"]');

      await page.waitForFunction(() => /draft plan/.test(document.querySelector('#coach h4')?.textContent || ''));
      await page.click('#coachGo');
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

      for (const want of [/Starter League/, /weekly ladder/, /Coins/]) {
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
