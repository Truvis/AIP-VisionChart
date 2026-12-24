// Shared by the browser tests: start Chromium, open the built app, fail on any page error.
//
// Playwright uses its own Chromium (npx playwright install chromium). Set VISIONCHART_CHROMIUM to the
// path of another Chromium or Chrome to use that one instead.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..', '..');
const file = process.env.VISIONCHART_FILE || path.join(root, 'dist', 'visionchart.html');
const launch = (o = {}) => chromium.launch(Object.assign(process.env.VISIONCHART_CHROMIUM ? { executablePath: process.env.VISIONCHART_CHROMIUM } : {}, o));

// Open the app in a fresh, offline context. close() throws if the page reported an error.
async function openApp(browser, opts = {}) {
  const ctx = opts.ctx || await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, offline: !opts.url, ...opts.context });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !(opts.ignore && opts.ignore.test(m.text()))) errors.push(m.text()); });
  await page.goto(opts.url || 'file://' + file);
  await page.waitForFunction(() => document.querySelectorAll('#gNodes [data-nid]').length > 0);
  await page.evaluate(() => {
    window.blank = () => { closeDialog(); const d = newDoc(); d.title = 'Test'; openDoc(d); };
    // The current page as plain data: labels instead of ids.
    window.view = () => { const p = pg(), L = id => p.nodes.find(n => n.id === id)?.label;
      return { pages: doc.pages.map(q => q.name), nodes: p.nodes.filter(n => n.kind !== 'container').map(n => n.label), types: Object.fromEntries(p.nodes.map(n => [n.label, n.kind === 'icon' || n.kind === 'shape' ? n.type : n.kind])), data: Object.fromEntries(p.nodes.map(n => [n.label, n.data])),
        zones: p.nodes.filter(n => n.kind === 'container').map(n => n.label), in: Object.fromEntries(p.nodes.map(n => [n.label, zoneOf(n, p)?.label || null])),
        links: p.edges.map(e => `${L(e.s.id)}${e.style.start !== 'none' ? '<' : ''}-${e.style.end !== 'none' ? '>' : ''}${L(e.t.id)}${e.label ? ':' + e.label : ''}`), toast: document.querySelector('.toast')?.textContent || '' }; };
  });
  const close = async () => { if (!opts.ctx) await ctx.close(); else await page.close(); if (errors.length) throw new Error('page errors: ' + errors.join(' | ')); };
  return { ctx, page, errors, close };
}
module.exports = { root, file, launch, openApp, example: n => fs.readFileSync(path.join(root, 'examples', n), 'utf8') };
