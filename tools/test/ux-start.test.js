// The beginning of a diagram: an empty page with ways to begin, own work apart from the examples, nothing lost when something
// else is opened, and VLANs that an import cannot rename.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { launch, openApp, resize } = require('./lib');
let browser; before(async () => { browser = await launch(); }); after(async () => { await browser.close(); });
const start = async (o = {}) => { const a = await openApp(browser, { empty: true, ...o }); await a.page.waitForSelector('#start:not([hidden])'); return a; };
const state = p => p.evaluate(() => ({ title: doc.title, demo: !!doc.demo, pages: doc.pages.map(q => q.name), n: pg().nodes.length, undo: hist.undo.length, copies: libDocs().map(l => l.name) }));
const lab = (title, vlans, ip) => `visionchart: homelab/1\ntitle: ${title}\nvlans:\n${vlans.map(([id, name, subnet, gw]) => `  - {id: ${id}, name: ${name}, subnet: ${subnet}, gateway: ${gw}}`).join('\n')}\ndevices:\n  - {name: ${title}-fw, role: firewall, ip: ${ip}, vlan: ${vlans[0][0]}}\n`;
const LAN = lab('Berlin', [[10, 'Office', '192.168.10.0/24', '192.168.10.1'], [20, 'Guests', '192.168.20.0/24', '192.168.20.1']], '192.168.10.1');
const LAB = lab('Lab', [[10, 'Cameras', '10.9.10.0/24', '10.9.10.1'], [30, 'Test', '10.9.30.0/24', '10.9.30.1']], '10.9.10.1');
const vlans = p => p.evaluate(() => Object.fromEntries(vlanGroup().tags.map(t => [t.id, [t.name, t.subnet, t.gateway].join(' ')])));

test('the first page is empty and the user\'s own, with ways to begin that work', async () => {
  const a = await start(), p = a.page; assert.deepEqual(await state(p), { title: 'Untitled diagram', demo: false, pages: ['Page 1'], n: 0, undo: 0, copies: [] });
  assert.equal(await p.locator('.dlg').count(), 0, 'nothing pops up');
  // The panel leaves the page free: a shape can be drawn right through it, and then it is gone.
  const box = await p.evaluate(() => { const b = document.querySelector('#start h3').getBoundingClientRect(); return { x: b.x, y: b.y }; }); await p.keyboard.press('r'); assert.equal(await p.locator('#start').isVisible(), false); await p.keyboard.press('Escape');
  await p.waitForSelector('#start:not([hidden])'); await p.mouse.dblclick(box.x + 5, box.y + 5); await p.waitForSelector('#quick'); assert.equal(await p.locator('#start').isVisible(), false, 'nothing behind the window'); await p.keyboard.press('Escape'); await p.waitForSelector('#start:not([hidden])');
  await p.mouse.dblclick(box.x + 5, box.y + 5); await p.click('#quick button >> text=Firewall'); await p.waitForFunction(() => pg().nodes.length === 1); assert.equal(await p.locator('#start').isVisible(), false); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.keyboard.press('Control+z'); await p.waitForSelector('#start:not([hidden])');
  await p.click('[data-stt=office]'); await p.waitForFunction(() => pg().nodes.length > 10); let s = await state(p); assert.equal(s.pages.length, 1); assert.equal(s.title, 'Office network'); assert.equal(s.undo, 1); assert.equal(await p.locator('#start').isVisible(), false);
  await p.keyboard.press('Control+z'); await p.waitForSelector('#start:not([hidden])'); assert.equal((await state(p)).title, 'Untitled diagram');
  // The panel goes with the change itself, however late the browser draws, and never acts on a page that has content.
  assert.deepEqual(await p.evaluate(() => { const b = document.querySelector('[data-stt=rack]'); pg().nodes.push(makeNode(LIB.find(i => i.kind === 'icon'), 0, 0)); b.click(); const n = pg().nodes.length; commit(); const gone = document.querySelector('#start').hidden; undo(); return [n, gone]; }), [1, true]); await p.waitForSelector('#start:not([hidden])');
  // A second empty page offers the same and is announced.
  await p.click('[data-stt=rack]'); await p.waitForFunction(() => pg().nodes.length > 5); await p.click('#btnAddPage'); await p.waitForSelector('#start:not([hidden])'); assert.match(await p.locator('#start h3').innerText(), /This page is empty/); assert.match(await p.locator('.toast').innerText(), /Page 2.*added/);
  await a.close(); });

test('the examples are a diagram of their own: what is added or imported starts the user\'s', async () => {
  const a = await start(), p = a.page; await p.click('[data-st=demo]'); await p.waitForFunction(() => doc.demo && pg().nodes.length > 5); assert.equal((await state(p)).pages.length, 6);
  // Import: no foreign pages, names or VLANs, and the diagram is called like the import.
  await p.evaluate(t => openYamlImport(t, 'berlin.yaml'), LAN); await p.waitForSelector('#hlyGo'); assert.equal(await p.locator('.hly-mode').count(), 0, 'nothing to choose'); await p.click('#hlyGo'); await p.waitForFunction(() => doc.title === 'Berlin');
  let s = await state(p); assert.equal(s.demo, false); assert.deepEqual(s.pages, ['Berlin']); assert.deepEqual(await vlans(p), { 10: 'Office 192.168.10.0/24 192.168.10.1', 20: 'Guests 192.168.20.0/24 192.168.20.1' }); assert.deepEqual(s.copies, []);
  await p.keyboard.press('Control+z'); await p.waitForFunction(() => doc.demo); assert.equal((await state(p)).pages.length, 6, 'one step back');
  await p.click('#btnAddPage'); await p.waitForFunction(() => !doc.demo && pg().nodes.length === 0); assert.deepEqual((await state(p)).pages, ['Page 1']);
  // Whoever changes an example has made it their own: it is kept like any diagram.
  await p.evaluate(() => openExamples()); await p.waitForFunction(() => doc.demo); await p.evaluate(() => { pg().nodes[0].label = 'mine'; commit(); }); assert.equal((await state(p)).demo, false);
  await p.evaluate(() => newWorkspace()); s = await state(p); assert.deepEqual(s.copies, ['Examples']); assert.equal(s.n, 0);
  await a.close(); });

test('opening something else keeps what was on screen, once, and says where', async () => {
  const a = await start(), p = a.page; const file = path.join(fs.mkdtempSync(path.join(require('os').tmpdir(), 'vc-')), 'other.visionchart.json');
  await p.evaluate(() => { buildFromText('a -> b', false); doc.title = 'Morning'; commit(); }); fs.writeFileSync(file, await p.evaluate(() => JSON.stringify({ ...JSON.parse(JSON.stringify(doc)), title: 'Other' })));
  const pick = async () => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.evaluate(() => document.getElementById('fileJson').click())]); await fc.setFiles(file); await p.waitForFunction(() => doc.title === 'Other'); };
  await pick(); assert.deepEqual((await state(p)).copies, ['Morning']); assert.match(await p.locator('.toast').innerText(), /Morning.*is kept under/);
  // Back to the kept copy from the list, where the diagram on screen stands first.
  await p.evaluate(() => openSaved()); assert.match(await p.locator('.dlg tbody tr').first().innerText(), /Other[\s\S]*on screen/); await p.click('.dlg [data-open]'); await p.waitForFunction(() => doc.title === 'Morning'); assert.deepEqual((await state(p)).copies.sort(), ['Morning', 'Other']);
  // Looking around in it (view, page) does not make another copy; the ones made automatically stay few, those made by hand stay all.
  await p.evaluate(() => { pg().view.x += 40; openSaved(); }); await p.click('.dlg tr:has-text("Other") [data-open]'); await p.waitForFunction(() => doc.title === 'Other'); assert.equal((await state(p)).copies.length, 2);
  await p.evaluate(() => { const l = libDocs(); l.push({ id: uid(), name: 'by hand', ts: 1, pages: 1, doc: JSON.stringify(doc) }); LS.set('patchbay.library', JSON.stringify(l)); for (let i = 0; i < 14; i++) { doc.title = 'v' + i; pg().nodes[0].label = 'n' + i; commit(); newWorkspace(); buildFromText('x' + i + ' -> y', false); } });
  const c = (await state(p)).copies; assert.ok(c.includes('by hand')); assert.equal(c.length, 17, 'fourteen different diagrams and the two that they were started from, none of them goes'); assert.ok(c.includes('Morning') && c.includes('Other')); assert.equal(c[0], 'v13');
  // States of one diagram: ten stay, the oldest go first, and the others are not touched.
  await p.evaluate(() => { buildFromText('one -> two', false); doc.title = 'Same'; commit(); for (let i = 0; i < 12; i++) { const s = JSON.stringify(doc); newWorkspace(); openDoc(JSON.parse(s)); pg().nodes[0].label = 'state ' + i; commit(); } });
  { const L = await p.evaluate(() => libDocs().map(l => [l.name, JSON.parse(l.doc).pages[0].nodes[0].label])); assert.ok(L.some(l => l[0] === 'by hand') && [...Array(14).keys()].every(i => L.some(l => l[0] === 'v' + i)), 'the last copy of a diagram never goes'); const same = L.filter(l => l[0] === 'Same'); assert.ok(same.length < 12 && same.length >= 1); assert.equal(same[0][1], 'state 10'); }
  // No room in the list: the copy goes to the larger store, is listed all the same and survives a reload.
  await p.evaluate(() => { doc.title = 'Too much'; pg().nodes[0].label = 'still here'; commit(); const set = LS.set; LS.set = (k, v) => k === 'patchbay.library' ? false : set.call(LS, k, v); newWorkspace(); LS.set = set; });
  await p.waitForFunction(() => /Too much.*is kept under/.test(document.querySelector('.toast')?.textContent)); await p.evaluate(() => flushSave()); await p.reload(); await p.waitForSelector('#start:not([hidden])'); await p.evaluate(() => openSaved()); await p.click('.dlg tr:has-text("Too much") [data-kopen]'); await p.waitForFunction(() => doc.title === 'Too much' && pg().nodes[0].label === 'still here');
  await a.close(); });

test('an import never renames the VLANs a diagram already has, and says what differs', async () => {
  const a = await start(), p = a.page, open = async t => { await p.evaluate(t => openYamlImport(t, 'x.yaml'), t); await p.waitForSelector('#hlyGo'); };
  await open(LAN); await p.click('#hlyGo'); await p.waitForFunction(() => doc.title === 'Berlin');
  await open(LAB); const box = p.locator('.hly-mode'); assert.match(await box.innerText(), /VLAN 10 is “Office” here and “Cameras” in the file/); assert.equal(await p.locator('input[name=hlyMode]:checked').inputValue(), 'replace', 'another network is another diagram');
  await p.check('input[name=hlyMode][value=add]'); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length > 1);
  assert.deepEqual(await vlans(p), { 10: 'Office 192.168.10.0/24 192.168.10.1', 20: 'Guests 192.168.20.0/24 192.168.20.1', 30: 'Test 10.9.30.0/24 10.9.30.1' }); assert.equal((await state(p)).title, 'Berlin');
  // The same network again: nothing differs, so adding stays the first choice, and what was missing here is filled in.
  await p.evaluate(() => { vlanGroup().tags.find(t => t.id === '20').gateway = ''; commit(); }); await open(LAN); assert.equal(await p.locator('input[name=hlyMode]:checked').inputValue(), 'add'); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length > 2); assert.equal((await vlans(p))[20], 'Guests 192.168.20.0/24 192.168.20.1');
  await open(LAB); await p.click('#hlyGo'); await p.waitForFunction(() => doc.title === 'Lab'); assert.deepEqual(await vlans(p), { 10: 'Cameras 10.9.10.0/24 10.9.10.1', 30: 'Test 10.9.30.0/24 10.9.30.1' }); assert.deepEqual((await state(p)).copies, ['Berlin']);
  await a.close(); });

for (const mine of [false, true]) test('the start panel fits every window: nothing cut off, nothing covered' + (mine ? ', with own drawings too' : ''), async () => {
  const a = await start(), p = a.page;
  if (mine) { await p.evaluate(() => { for (const t of ['Home', 'Office network, second floor and basement', 'Lab', 'Rack 7', 'Branch']) { buildFromText('a -> b', false); doc.title = t; commit(); newWorkspace(); } document.querySelectorAll('.toast').forEach(t => t.remove()); }); await p.waitForSelector('.stmine'); }
  for (const [w, h] of [[1440, 900], [1366, 640], [1024, 768], [820, 1180], [768, 1024], [390, 844], [375, 667], [360, 640], [320, 568], [844, 390], [667, 375], [360, 256]]) {
    await resize(p, w, h); await p.evaluate(() => { closeDrawers?.(); }).catch(() => {});
    const bad = await p.evaluate(() => { const st = document.querySelector('#stage').getBoundingClientRect(), out = []; let n = 0; for (const e of document.querySelectorAll('#start button, #start h3, #start p')) { const r = e.getBoundingClientRect(); if (!r.width) continue; n++; if (r.left < st.left || r.right > st.right + .5 || r.top < st.top || r.bottom > st.bottom) out.push('cut off: ' + e.textContent.slice(0, 30)); if (e.tagName === 'BUTTON') for (const [x, y] of [[r.left + 5, r.top + 5], [r.right - 5, r.bottom - 5], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]]) { const t = document.elementFromPoint(x, y); if (!t || !e.contains(t)) out.push('covered: ' + e.textContent.slice(0, 30) + ' by ' + (t && (t.id || t.className.baseVal || t.className))); } } if (n < 2) out.push('only ' + n + ' things to see'); return out; });
    assert.deepEqual(bad, [], w + 'x' + h); }
  await a.close(); });

test('the tab of the page on screen is in full view, after + as well', async () => {
  const a = await openApp(browser), p = a.page; await resize(p, 1100, 760);
  const seen = () => p.waitForFunction(() => { const t = document.querySelector('#pageTabs').getBoundingClientRect(), b = document.querySelector('#pageTabs .ptab.active').getBoundingClientRect(); return b.width > 0 && b.left >= t.left - 1 && b.right <= t.right + 1 && b.right <= innerWidth; });
  for (let i = 0; i < 6; i++) { await p.click('#btnAddPage'); await seen(); } assert.equal(await p.evaluate(() => doc.active === doc.pages.length - 1), true);
  await p.evaluate(() => switchPage(0)); await seen(); await p.evaluate(() => switchPage(5)); await seen(); await resize(p, 1440, 900); await seen();
  await a.close(); });
