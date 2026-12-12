// Browser test for the main tabs at phone, tablet and desktop widths: every tab is on screen, on one row, clear of the
// header's other controls, and switches to its view. Wide screens show the tabs in the header; Phone view puts them back
// at the bottom. Needs a running API (OMM_URL, OMM_BROWSERS as in onboarding.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pw from 'playwright';

const URL = process.env.OMM_URL || 'http://localhost:5080';
const ENGINES = (process.env.OMM_BROWSERS || 'chromium,webkit').split(',').map(s => s.trim()).filter(Boolean);
const VIEWS = { team: 'teamView', fa: 'faView', league: 'leagueView', champs: 'champsView', match: 'matchView' };
const SIZES = [
  { name: 'phone', width: 390, height: 844, inHeader: false },
  { name: 'tablet portrait', width: 820, height: 1180, inHeader: false },
  { name: 'tablet landscape', width: 1024, height: 768, inHeader: true },
  { name: 'small laptop', width: 900, height: 700, inHeader: true },
  { name: 'desktop', width: 1280, height: 800, inHeader: true },
  { name: 'wide desktop', width: 1680, height: 1000, inHeader: true },
];
const overlaps = (a, b) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

async function tabBoxes(page) {
  return page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
    return {
      inHeader: !!document.querySelector('header #tabbar'),
      tabs: [...document.querySelectorAll('#tabbar button')].map(b => ({ view: b.dataset.view, ...box(b) })),
      others: ['.brand', '#clubSel', '#newClub', '.club-bar'].map(s => ({ s, ...box(document.querySelector(s)) })),
      vw: innerWidth, vh: innerHeight,
    };
  });
}

function checkLayout(l, size) {
  assert.equal(l.tabs.length, Object.keys(VIEWS).length, 'one button per view');
  assert.equal(l.inHeader, size.inHeader, size.inHeader ? 'tabs sit in the header' : 'tabs sit in the bottom bar');
  const y = l.tabs[0].y;
  for (const t of l.tabs) {
    assert.ok(Math.abs(t.y - y) < 1, `${t.view} is on the same row as the other tabs (y ${t.y} vs ${y})`);
    assert.ok(t.x >= 0 && t.x + t.width <= l.vw + 0.5 && t.y >= 0 && t.y + t.height <= l.vh + 0.5, `${t.view} is inside the window`);
    assert.ok(t.width >= 40 && t.height >= 30, `${t.view} is big enough to tap`);
  }
  for (let i = 0; i < l.tabs.length; i++) for (let j = i + 1; j < l.tabs.length; j++)
    assert.ok(!overlaps(l.tabs[i], l.tabs[j]), `${l.tabs[i].view} and ${l.tabs[j].view} don't overlap`);
  for (const t of l.tabs) for (const o of l.others) assert.ok(!overlaps(t, o), `${t.view} tab doesn't cover ${o.s}`);
}

for (const engine of ENGINES) {
  test(`${engine}: the main tabs work at every screen size`, async t => {
    let browser;
    try { browser = await pw[engine].launch(); }
    catch (e) { if (/Executable doesn't exist/.test(e.message)) return t.skip(`${engine} not installed`); throw e; }
    try {
      const club = await (await fetch(URL + '/api/clubs', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `Tabs ${engine} ${Date.now() % 1e6}` }) })).json();
      for (const size of SIZES) {
        await t.test(`${size.name} (${size.width}px)`, async () => {
          const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height } });
          await ctx.addInitScript(id => { localStorage.setItem('omm.club', id); localStorage.setItem('omm.view', 'team'); localStorage.setItem('omm.coachMin', '1'); }, club.id);
          const page = await ctx.newPage();
          const errors = []; page.on('pageerror', e => errors.push(e.message));
          await page.goto(URL); await page.waitForLoadState('networkidle');
          checkLayout(await tabBoxes(page), size);
          for (const [view, id] of Object.entries(VIEWS)) {
            await page.click(`#tabbar button[data-view="${view}"]`);
            await page.locator(`#${id}`).waitFor({ state: 'visible', timeout: 5000 });   // some views fill in after a fetch
            assert.equal(await page.locator('#tabbar button.on').getAttribute('data-view'), view, `${view} is marked as the open tab`);
            for (const [other, oid] of Object.entries(VIEWS)) if (other !== view) assert.ok(await page.locator(`#${oid}`).isHidden(), `${other} is hidden`);
          }
          checkLayout(await tabBoxes(page), size);   // still one clean row after switching tabs
          if (size.inHeader) {   // Phone view puts the bar back at the bottom, and back again
            await page.check('#phoneView');
            checkLayout(await tabBoxes(page), { ...size, inHeader: false });
            const bar = (await tabBoxes(page)).tabs[0];
            assert.ok(bar.y > size.height / 2, 'Phone view tabs are at the bottom');
            await page.click('#tabbar button[data-view="league"]');
            await page.locator('#leagueView').waitFor({ state: 'visible', timeout: 5000 });
            await page.uncheck('#phoneView');
            checkLayout(await tabBoxes(page), size);
          }
          assert.deepEqual(errors, []);
          await ctx.close();
        });
      }
    } finally { await browser.close(); }
  });
}
