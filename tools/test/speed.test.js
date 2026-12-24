// Speed on a 1000-shape network. The limits are far above what is measured (see docs/PERFORMANCE.md), so a
// slow build machine passes; what they catch is work that grows with the square of the page again. Firefox and
// WebKit draw large SVG more slowly than Chromium, most of all without a graphics card, so they get more time.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { launch, openApp, engine } = require('./lib'), { measure } = require('../measure');
const FACTOR = { chromium: 1, firefox: 2, webkit: 4 }[engine];
let browser, app; before(async () => { browser = await launch(); app = await openApp(browser); }); after(async () => { try { await app.close(); } finally { await browser.close(); } });   // an open browser would keep a failed run waiting
test('1000 shapes: pan, drag, find, check, export', async () => {
  const r = await measure(app.page, 1000); console.log(JSON.stringify(r));
  for (const [k, max] of Object.entries({ pan: 150, drag: 150, zoneDrag: 200, find: 60, check: 600, selectAll: 1500, svg: 800 })) assert.ok(r[k] < max * FACTOR, `${k} took ${r[k]} ms, limit ${max * FACTOR} ms`);
});
