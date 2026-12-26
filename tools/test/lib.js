// Shared by the browser tests: start a browser, open the built app, fail on any page error.
//
// VISIONCHART_BROWSER is chromium (the default), firefox or webkit; Playwright brings its own builds of them
// (npx playwright install firefox). Set VISIONCHART_CHROMIUM to the path of another Chromium or Chrome to use
// that one instead.
const playwright = require('playwright'), engine = process.env.VISIONCHART_BROWSER || 'chromium';
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..', '..');
const file = process.env.VISIONCHART_FILE || path.join(root, 'dist', 'visionchart.html');
const launch = (o = {}) => playwright[engine].launch(Object.assign(engine === 'chromium' && process.env.VISIONCHART_CHROMIUM ? { executablePath: process.env.VISIONCHART_CHROMIUM } : {}, o));

// Open the app in a fresh, offline context. close() throws if the page reported an error.
async function openApp(browser, opts = {}) {
  const ctx = opts.ctx || await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, offline: !opts.url, ...opts.context });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Firefox reports XML that DOMParser refuses as an error of the page, even though the app handles it.
  page.on('console', m => { if (m.type() === 'error' && !/^\[JavaScript Error: "XML Parsing Error|^XML Parsing Error/.test(m.text()) && !(opts.ignore && opts.ignore.test(m.text()))) errors.push(m.text()); });
  await page.goto(opts.url || 'file://' + file);
  // The app starts with an empty page. Most tests want something to look at, so they get the example pages, as a diagram that
  // belongs to the user and without an undo step; { empty: true } leaves the start as a first-time user sees it.
  await page.waitForFunction(() => document.querySelectorAll('#gNodes [data-nid]').length > 0 || !document.getElementById('start').hidden);
  if (!opts.empty && await page.evaluate(async () => { if (typeof blankDoc === 'undefined' || !blankDoc() || LS.get('patchbay.doc') || await DOCDB.at().catch(() => 0)) return false; openExamples(); delete doc.demo; hist.undo.length = 0; hist.cur = hsnap(null); updateUndo(); document.querySelectorAll('.toast').forEach(t => t.remove()); return true; }))
    await page.waitForFunction(() => document.querySelectorAll('#gNodes [data-nid]').length > 0);
  await page.evaluate(() => {
    window.blank = () => { closeDialog(); const d = newDoc(); d.title = 'Test'; openDoc(d); };
    // The current page as plain data: labels instead of ids.
    window.view = () => { const p = pg(), L = id => p.nodes.find(n => n.id === id)?.label;
      return { pages: doc.pages.map(q => q.name), nodes: p.nodes.filter(n => n.kind !== 'container').map(n => n.label), types: Object.fromEntries(p.nodes.map(n => [n.label, n.kind === 'icon' || n.kind === 'shape' ? n.type : n.kind])), data: Object.fromEntries(p.nodes.map(n => [n.label, n.data])),
        zones: p.nodes.filter(n => n.kind === 'container').map(n => n.label), in: Object.fromEntries(p.nodes.map(n => [n.label, zoneOf(n, p)?.label || null])),
        links: p.edges.map(e => `${L(e.s.id)}${e.style.start !== 'none' ? '<' : ''}-${e.style.end !== 'none' ? '>' : ''}${L(e.t.id)}${e.label ? ':' + e.label : ''}`), toast: document.querySelector('.toast')?.textContent || '' }; };
  });
  // Closing a context deletes its storage. Firefox does not get over that while the page still writes to IndexedDB: for two and
  // a half minutes it loads nothing more from the same place. Closing a tab, as people do, is no problem. So the page finishes first.
  const calm = () => page.evaluate(async () => { if (typeof DOCDB === 'undefined' || document.querySelector('#tooOld')) return; flushSave(); await Promise.race([DOCDB.at().catch(() => 0), new Promise(r => setTimeout(r, 3000))]); }).catch(() => {});
  const close = async () => { if (!opts.ctx && engine === 'firefox') await calm(); if (!opts.ctx) await ctx.close(); else await page.close(); if (errors.length) throw new Error('page errors: ' + errors.join(' | ')); };
  return { ctx, page, errors, close };
}
// Change the window size and wait until the page has drawn itself twice at the new size. A fixed time is not enough on a busy machine.
async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(([w, h]) => new Promise((done, no) => { const t = performance.now(), f = () => { if (innerWidth === w && innerHeight === h) requestAnimationFrame(() => requestAnimationFrame(done)); else if (performance.now() - t > 20000) no(new Error(`still ${innerWidth} × ${innerHeight}, not ${w} × ${h}`)); else requestAnimationFrame(f); }; f(); }), [width, height]);
}
// Waits until an async function in the page returns something truthy. page.waitForFunction() takes the promise itself for the answer and
// does not wait.
async function until(page, f, arg, ms = 15000) { const end = Date.now() + ms; for (;;) { const r = await page.evaluate(f, arg); if (r) return r; if (Date.now() > end) throw new Error('waited in vain for ' + f); await new Promise(r => setTimeout(r, 25)); } }

module.exports = { resize, root, file, engine, launch, openApp, example: n => fs.readFileSync(path.join(root, 'examples', n), 'utf8'), until };
