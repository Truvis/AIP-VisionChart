// Coming back: own drawings on the start page, names of copies, a page to start on with nothing, drawings that stay in view.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { launch, openApp, resize } = require('./lib');
let browser; before(async () => { browser = await launch(); }); after(async () => { await browser.close(); });
const start = async (o = {}) => { const a = await openApp(browser, { empty: true, ...o }); await a.page.waitForSelector('#start:not([hidden])'); return a; };
const own = (p, title) => p.evaluate(t => { buildFromText('Internet -> Router\nRouter -> Switch\nSwitch -> Laptop\nSwitch -> Smart TV\nSwitch -> Printer', false); doc.title = t; commit(); }, title);
const title = p => p.evaluate(() => [doc.title, document.querySelector('#docTitle').value]);
const inView = p => p.waitForFunction(() => { const r = stage.getBoundingClientRect(); return !rq && pg().nodes.length && [...document.querySelectorAll('#gNodes [data-nid], #gContainers [data-nid]')].every(e => { const b = e.getBoundingClientRect(); return b.left >= r.left - 1 && b.right <= r.right + 1 && b.top >= r.top - 1 && b.bottom <= r.bottom + 1; }); }, null, { timeout: 8000 });

test('the start page shows what was drawn before, every diagram once, and opens it with one click', async () => {
  const a = await start(), p = a.page; assert.equal(await p.locator('.stmine').count(), 0, 'nothing to show the first time'); await own(p, 'My home network'); await p.evaluate(() => newWorkspace()); await p.waitForSelector('#start:not([hidden])'); assert.deepEqual(await p.locator('.stmine [data-stc]').allInnerTexts(), ['My home network']);
  await p.click('.stmine [data-stc]'); await p.waitForFunction(() => doc.title === 'My home network' && pg().nodes.length === 6); await p.evaluate(() => { pg().nodes[0].label = 'WAN'; commit(); newWorkspace(); }); await own(p, 'Office'); await p.evaluate(() => newWorkspace()); assert.deepEqual(await p.locator('.stmine [data-stc]').allInnerTexts(), ['Office', 'My home network'], 'the newest state of each');
  await p.click('.stmine [data-stc] >> nth=1'); await p.waitForFunction(() => pg().nodes[0]?.label === 'WAN'); await a.close(); });

test('a copy opens under the name it was given, and the diagram can be renamed without a title to click on', async () => {
  const a = await start(), p = a.page; await own(p, ''); await p.evaluate(() => { doc.title = 'Untitled diagram'; commit(); saveCopy(); }); await p.fill('#scName', 'My flat'); await p.click('#scGo'); assert.deepEqual(await title(p), ['My flat', 'My flat'], 'the first name counts for the diagram as well');
  await p.evaluate(() => { doc.title = 'Now something else'; commit(); openSaved(); }); await p.click('.dlg tr:has-text("My flat") [data-open]'); await p.waitForFunction(() => doc.title === 'My flat'); const names = () => p.evaluate(() => libDocs().map(l => l.name).sort()); assert.deepEqual(await names(), ['My flat', 'Now something else']);
  await p.evaluate(() => { const l = libDocs(); l.find(x => x.name === 'My flat').name = 'Flat, ground floor'; LS.set('patchbay.library', JSON.stringify(l)); openSaved(); }); await p.click('.dlg tr:has-text("Flat, ground floor") [data-open]'); await p.waitForFunction(() => doc.title === 'Flat, ground floor');
  // Looking at a copy and going on makes no second one of the same.
  const n = (await names()).length; await p.evaluate(() => newWorkspace()); assert.equal((await names()).length, n);
  await resize(p, 390, 844); await own(p, 'x'); await p.evaluate(() => MENUS[0][1]().find(x => x && x.l === 'Rename diagram…').a()); await p.fill('#rnName', 'On the train'); await p.keyboard.press('Enter'); assert.deepEqual(await title(p), ['On the train', 'On the train']); await p.evaluate(() => undo()); assert.equal((await title(p))[0], 'x', 'one step'); await a.close(); });

test('Blank page: the offers go, the page is there to draw on, and other empty pages still have them', async () => {
  const a = await start(), p = a.page; await p.click('[data-st=blank]'); await p.waitForSelector('#start', { state: 'hidden' }); await p.keyboard.press('r'); await p.mouse.move(500, 300); await p.mouse.down(); await p.mouse.move(640, 380, { steps: 5 }); await p.mouse.up(); await p.waitForFunction(() => pg().nodes.length === 1); await p.keyboard.press('Escape'); await p.keyboard.press('Control+z'); await p.waitForFunction(() => pg().nodes.length === 0); assert.equal(await p.locator('#start').isVisible(), false); await p.click('#btnAddPage'); await p.waitForSelector('#start:not([hidden])'); await a.close(); });

test('a drawing that nobody has moved stays in view when a panel comes or goes; one that was moved stays where it is', async () => {
  const a = await start({ context: { viewport: { width: 1280, height: 800 } } }), p = a.page; await own(p, 'Flat'); await p.evaluate(() => { newWorkspace(); }); await p.click('.stmine [data-stc]'); await p.waitForFunction(() => pg().nodes.length === 6); assert.equal(await p.evaluate(() => panelOpen('lib')), true, 'the shapes stay'); await inView(p);
  await p.click('#btnLib'); await inView(p); await p.click('#btnLib'); await p.waitForFunction(() => panelOpen('lib')); await inView(p); await p.click('#btnProps'); await inView(p); await p.click('#btnProps'); await inView(p);
  const v = await p.evaluate(() => { pg().view.x += 37; requestRender(); return JSON.stringify(pg().view); }); await p.click('#btnLib'); await p.waitForFunction(() => !panelOpen('lib') && !rq); assert.equal(await p.evaluate(() => JSON.stringify(pg().view)), v); await a.close(); });

test('a page opened for the first time is shown whole; later it stands as it was left', async () => {
  const a = await start({ context: { viewport: { width: 1280, height: 800 } } }), p = a.page; await p.setInputFiles('#fileAny', path.join(__dirname, '..', '..', 'examples', 'homelab-example.yaml')); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length === 3); await inView(p);
  const i = await p.evaluate(() => doc.pages.findIndex(q => /guests/.test(q.name))); await p.evaluate(i => switchPage(i), i); await inView(p); const v = await p.evaluate(() => { Object.assign(pg().view, { x: 80, y: 60, z: 1 }); requestRender(); return [80, 60, 1]; }); await p.evaluate(() => switchPage(0)); await p.evaluate(i => switchPage(i), i); await p.waitForFunction(() => !rq); assert.deepEqual(await p.evaluate(() => [pg().view.x, pg().view.y, pg().view.z]), v); await a.close(); });

test('a slow browser: the text field of a new shape does not open over what came in between', async () => {
  const a = await start(), p = a.page; await p.click('[data-st=blank]'); await p.waitForSelector('#start', { state: 'hidden' });
  // The moment until the field opens takes half a second.
  await p.evaluate(() => { const s = window.setTimeout; window.setTimeout = (f, t, ...x) => s(f, t === 30 ? 500 : t, ...x); });
  const box = async y => { await p.keyboard.press('r'); await p.mouse.move(500, y); await p.mouse.down(); await p.mouse.move(640, y + 80, { steps: 5 }); await p.mouse.up(); }, n = () => p.evaluate(() => pg().nodes.map(n => n.label));
  await box(200); await p.keyboard.press('Escape'); await p.waitForTimeout(700); assert.equal(await p.evaluate(() => ui.editing), null); assert.equal((await n()).length, 1); await p.keyboard.press('Control+z'); assert.deepEqual(await n(), []);
  await box(200); await p.keyboard.type('Web 01'); await p.waitForTimeout(700); assert.equal(await p.inputValue('#editor'), 'Web 01'); await p.keyboard.press('Enter'); assert.deepEqual(await n(), ['Web 01']);
  await box(400); await p.keyboard.press('Control+z'); await p.waitForTimeout(700); assert.equal(await p.evaluate(() => ui.editing), null); assert.deepEqual(await n(), ['Web 01']);
  // Without any of that it opens as ever.
  await box(400); await p.waitForSelector('#editor:not([hidden])'); await p.keyboard.type('DB 01'); await p.keyboard.press('Enter'); assert.deepEqual(await n(), ['Web 01', 'DB 01']); await a.close(); });
