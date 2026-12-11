const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + process.cwd() + '/dist/index.html');
  await p.click('#goDraft'); await p.click('#autoDraft'); await p.waitForTimeout(900);
  const before = await p.$$eval('.swap b', e => e.map(x => x.textContent));
  await p.click('.swap[data-i="0"]'); await p.click('.swap[data-i="3"]');
  const after = await p.$$eval('.swap b', e => e.map(x => x.textContent));
  await p.click('.swap[data-i="1"]');
  await p.screenshot({ path: '/tmp/sw.png' });
  await p.click('#goMatch'); await p.waitForTimeout(300);
  const inMatch = await p.$$eval('#crows .cr b', e => e.slice(0,5).map(x => x.textContent));
  console.log(before, after, inMatch, errs);
  await b.close();
})();
