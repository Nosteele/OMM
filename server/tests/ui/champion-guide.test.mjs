// Browser test for the champion guide: the Champions tab lists every sim champion, and each detail page shows its
// ability, matchups and build and plays its animation. Needs a running API (OMM_URL, OMM_BROWSERS as in onboarding.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pw from 'playwright';

const URL = process.env.OMM_URL || 'http://localhost:5080';
const ENGINES = (process.env.OMM_BROWSERS || 'chromium,webkit').split(',').map(s => s.trim()).filter(Boolean);

for (const engine of ENGINES) {
  test(`${engine}: the Champions tab explains every champion`, async t => {
    let browser;
    try { browser = await pw[engine].launch(); }
    catch (e) { if (/Executable doesn't exist/.test(e.message)) return t.skip(`${engine} not installed`); throw e; }
    try {
      const data = await (await fetch(URL + '/champions.json')).json();
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.goto(URL); await page.waitForLoadState('networkidle');
      await page.click('#tabbar button[data-view="champs"]');
      await page.waitForSelector('.cg-card');
      assert.equal(await page.locator('.cg-card').count(), data.champions.length);

      await page.click('#cgRoles button[data-r="Carry"]');
      const carries = data.champions.filter(c => c.roles.includes('Carry')).length;
      assert.equal(await page.locator('.cg-card').count(), carries);
      await page.click('#cgRoles button[data-r=""]');

      for (const c of data.champions) {
        await page.click(`.cg-card[data-c="${c.id}"]`);
        await page.waitForSelector('.cg-page:not([hidden]) .cg-top h2');
        assert.equal((await page.textContent('.cg-top h2')).trim(), c.name);
        const body = await page.textContent('.cg-body');
        assert.match(body, new RegExp(c.ab.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
        assert.match(body, new RegExp(`${c.ab.cd} s cooldown`));
        assert.match(body, /Strengths/); assert.match(body, /Weaknesses/);
        assert.equal(await page.locator('.cg-build .cg-item').count(), data.builds[c.cls].length);
        assert.ok(await page.locator('.cg-pro li').count() >= 1, `${c.id} has strengths`);
        await page.click('[data-cg-close]');
        await page.waitForSelector('.cg-page', { state: 'hidden' });
      }

      // The stage animates: two frames a moment apart differ.
      await page.click('.cg-card[data-c="sam"]');
      const px = () => page.evaluate(() => document.querySelector('.cg-stage canvas').toDataURL());
      await page.waitForTimeout(400); const a = await px(); await page.waitForTimeout(900); const b = await px();
      assert.notEqual(a, b, 'the stage animates');
      // Matchup chips jump to that champion; the arrows step through the list.
      await page.click('.cg-mini[data-c="tollgate"]');
      assert.equal((await page.textContent('.cg-top h2')).trim(), 'Tollgate');
      await page.click('[data-cg-step="1"]');
      assert.notEqual((await page.textContent('.cg-top h2')).trim(), 'Tollgate');
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
