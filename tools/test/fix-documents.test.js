// Nothing is lost when another diagram takes the screen: copies, imports, full storage, crashes.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os');
const { launch, openApp, until } = require('./lib');
const ex = n => path.join(__dirname, '..', '..', 'examples', n);
let browser; before(async () => { browser = await launch(); }); after(async () => { await browser.close(); });
const start = async () => { const a = await openApp(browser, { empty: true }); await a.page.waitForSelector('#start:not([hidden])'); return a; };
const YAML = 'visionchart: homelab/1\ntitle: Lab\nauthor: file author\ndomain: lab.example\nvlans:\n  - {id: 10, name: Cameras, subnet: 10.9.10.0/24}\n  - {id: 30, name: Test, subnet: 10.9.30.0/24}\nnetworks: [{name: Lab net, subnet: 10.8.0.0/24}]\ndevices:\n  - {name: cam-fw, role: firewall, ip: 10.9.10.1, vlan: 10}\nport_forwards: [{port: "80", to: cam-fw}]\n';
const yaml = async p => { await p.evaluate(t => openYamlImport(t, 'lab.yaml'), YAML); await p.waitForSelector('#hlyGo'); };
const own = (p, title, label = title) => p.evaluate(([t, l]) => { buildFromText('x -> y', false); doc.title = t; pg().nodes[0].label = l; commit(); }, [title, label]);
const copies = p => p.evaluate(async () => [...libDocs().map(l => l.name), ...(await DOCDB.kept()).filter(k => !/^copy-/.test(k.by)).map(k => JSON.parse(k.s).title)]);
const gone = p => p.evaluate(async () => { flushSave(); });

test('the small pictures of the templates leave the diagram alone', async () => {
  const a = await start(), p = a.page; await p.waitForFunction(() => document.querySelectorAll('#start .stpic svg').length === document.querySelectorAll('#start .stpic').length); await p.evaluate(() => { openTemplates(); closeDialog(); });
  assert.deepEqual(await p.evaluate(() => [untouched(), TG().map(g => g.name)]), [true, ['VLANs']]); await a.close(); });

test('a VLAN plan without any shape is work: it is kept, and an import that differs asks', async () => {
  const a = await start(), p = a.page, plan = () => p.evaluate(() => { doc.title = 'Plan'; vlanGroup().tags.push({ id: '10', name: 'Office', color: '', hidden: false }, { id: '20', name: 'Guests', color: '', hidden: false }); commit(); });
  await plan(); await yaml(p); assert.match(await p.locator('.hly-mode').innerText(), /VLAN 10 is “Office” here and “Cameras” in the file/); await p.click('#hlyGo'); await p.waitForFunction(() => doc.title === 'Lab'); assert.deepEqual(await copies(p), ['Plan']); await p.waitForFunction(() => /Plan.*is kept/.test(document.querySelector('.toast')?.textContent));
  assert.equal(await p.evaluate(() => vlanGroup().tags.find(t => t.id === '10').name), 'Cameras'); await a.close();
  const b = await start(); await b.page.evaluate(() => { doc.title = 'Plan'; vlanGroup().tags.push({ id: '10', name: 'Office', color: '', hidden: false }); commit(); }); await b.page.click('[data-st=demo]'); await b.page.waitForFunction(() => doc.demo); assert.deepEqual(await copies(b.page), ['Plan']); await b.close(); });

test('“is kept” holds when the list is full, for File > New and for an import', async () => {
  const a = await start(), p = a.page; await p.evaluate(() => LS.set('patchbay.library', JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ id: uid(), name: 'hand ' + i, ts: i, pages: 1, doc: JSON.stringify(newDoc()) })))));
  await own(p, 'Berlin'); await p.evaluate(() => { vlanGroup().tags = [{ id: '10', name: 'Office', color: '', hidden: false }]; commit(); }); await yaml(p); assert.equal(await p.locator('input[name=hlyMode]:checked').inputValue(), 'replace'); await p.click('#hlyGo'); await p.waitForFunction(() => /Berlin.*is kept/.test(document.querySelector('.toast')?.textContent));
  await p.evaluate(() => newWorkspace()); await p.waitForFunction(() => /Lab.*is kept/.test(document.querySelector('.toast')?.textContent)); await gone(p); await p.reload(); await p.waitForSelector('#start:not([hidden])'); const L = await copies(p); assert.equal(L.length, 32); assert.ok(L.includes('Berlin') && L.includes('Lab'));
  await p.evaluate(() => openSaved()); await p.click('.dlg tr:has-text("Berlin") [data-kopen]'); await p.waitForFunction(() => doc.title === 'Berlin'); await a.close(); });

test('no room anywhere: the message says so', async () => {
  const a = await start(), p = a.page; await own(p, 'Big'); await p.evaluate(() => { const set = LS.set; LS.set = (k, v) => k !== 'patchbay.library' && set.call(LS, k, v); DOCDB.keep = () => Promise.reject(new Error('full')); newWorkspace(); }); await p.waitForFunction(() => /no room to keep/.test(document.querySelector('.toast')?.textContent)); await p.keyboard.press('Control+z'); await p.waitForFunction(() => doc.title === 'Big'); await a.close(); });

test('a crash right after File > New: the copy that was promised is there', async () => {
  const a = await start(), p = a.page; await own(p, 'Afternoon', 'last shape'); await p.evaluate(() => newWorkspace()); await until(p, async () => (await DOCDB.kept()).some(k => /^copy-/.test(k.by)));
  // What a crash leaves behind: localStorage as it was minutes ago, IndexedDB as it is.
  await p.evaluate(() => { flushSave(); restoring = true; localStorage.clear(); }); await p.reload(); await until(p, async () => (await DOCDB.kept()).some(k => /^kept-/.test(k.by))); assert.deepEqual(await copies(p), ['Afternoon']);
  await p.evaluate(() => openSaved()); await p.click('.dlg tr:has-text("Afternoon") [data-kopen]'); await p.waitForFunction(() => pg().nodes[0]?.label === 'last shape'); await a.close(); });

test('a deleted copy is gone everywhere', async () => {
  const a = await start(), p = a.page; await own(p, 'Secret plan'); await p.evaluate(() => newWorkspace()); await until(p, async () => (await DOCDB.kept()).length === 1); await p.evaluate(() => openSaved()); await p.click('.dlg tr:has-text("Secret plan") [data-del]'); await until(p, async () => (await DOCDB.kept()).length === 0); await p.evaluate(() => { hist.undo.length = 0; flushSave(); }); await p.reload(); await p.waitForSelector('#start:not([hidden])'); assert.deepEqual(await copies(p), []); await a.close(); });

test('a CSV inventory, too, starts a diagram of its own over the examples', async () => {
  const a = await start(), p = a.page; await p.click('[data-st=demo]'); await p.waitForFunction(() => doc.demo); await p.setInputFiles('#fileAny', ex('enterprise-network.csv')); await p.waitForFunction(() => !doc.demo && pg().nodes.length > 40);
  assert.deepEqual(await p.evaluate(() => [doc.pages.length, doc.title]), [1, 'enterprise-network']); const names = await p.evaluate(() => vlanGroup().tags.map(t => t.name)); assert.ok(!names.some(n => ['Guest', 'Trusted LAN', 'IoT', 'Services'].includes(n)), names.join()); await a.close(); });

test('an import that fails leaves the examples as they were', async () => {
  const a = await start(), p = a.page, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-')); await p.click('[data-st=demo]'); await p.waitForFunction(() => doc.demo); const was = await p.evaluate(() => JSON.stringify(doc));
  for (const [n, t] of [['empty.drawio', '<mxfile><diagram name="P1"><mxGraphModel></mxGraphModel></diagram></mxfile>'], ['half.dot', 'digraph { a -> '], ['two.csv', 'a,b\n1,2\n'], ['huge.dot', 'digraph {' + Array.from({ length: 21000 }, (_, i) => `n${i} -> n${i + 1};`).join('') + '}']]) { const f = path.join(dir, n); fs.writeFileSync(f, t); await p.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); await p.setInputFiles('#fileAny', f); await p.waitForFunction(() => /Couldn’t import/.test(document.querySelector('.toast')?.textContent)); assert.equal(await p.evaluate(() => JSON.stringify(doc)), was, n); }
  await p.evaluate(() => { pg().nodes[0].label = 'x'; commit(); }); await p.keyboard.press('Control+z'); assert.equal(await p.evaluate(() => doc.pages.length), 6); await a.close(); });

test('pages added from a file do not replace what the diagram says about itself', async () => {
  const a = await start(), p = a.page; await own(p, 'Berlin'); await p.evaluate(() => { doc.homelab = { title: 'Berlin office', author: 'Anna', domain: 'berlin.example', forwards: [{ port: '443', to: 'nas-berlin' }], networks: [{ name: 'Mgmt VPN', subnet: '10.1.0.0/24' }] }; commit(); });
  await yaml(p); await p.check('input[name=hlyMode][value=add]'); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length === 2); const m = await p.evaluate(() => doc.homelab); assert.deepEqual([m.title, m.author, m.domain], ['Berlin office', 'Anna', 'berlin.example']); assert.deepEqual(m.forwards.map(f => f.to), ['nas-berlin', 'cam-fw']); assert.deepEqual(m.networks.map(n => n.name), ['Mgmt VPN', 'Lab net']);
  // The same file once more adds no second copy of its facts.
  await yaml(p); await p.check('input[name=hlyMode][value=add]'); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length === 3); assert.equal(await p.evaluate(() => doc.homelab.forwards.length), 2); await a.close(); });

test('text drawn on the page at hand leaves the other pages, links and the name alone', async () => {
  const a = await start(), p = a.page; await own(p, 'HQ plan'); await p.evaluate(() => { pg().name = 'HQ'; commit(); }); await p.click('#btnAddPage'); await p.click('#btnAddPage'); await p.evaluate(() => { doc.pages[0].nodes[0].data.link = doc.pages[1].id; commit(); switchPage(0); openFromText(); });
  await p.uncheck('#ftNew'); await p.fill('#ftIn', 'a -> b'); await p.click('#ftGo'); await p.waitForFunction(() => pg().nodes.length === 4); assert.deepEqual(await p.evaluate(() => [doc.title, doc.pages.map(q => q.name), !!pageById(doc.pages[0].nodes[0].data.link)]), ['HQ plan', ['HQ', 'Page 2', 'Page 3'], true]); await a.close(); });

// Found by reviewers just before the release.
const kept = p => p.evaluate(async () => [...libDocs().map(l => l.name + '/' + JSON.parse(l.doc).pages[0].nodes.length), ...(await DOCDB.kept()).filter(k => !/^copy-/.test(k.by)).map(k => { const d = JSON.parse(k.s); return d.title + '/' + d.pages[0].nodes.length; })]);
test('a drawing that another one was started from stays, in the saved copies and on the start page', async () => {
  const a = await openApp(browser, { empty: true }), p = a.page; await p.evaluate(() => { buildFromText('a -> b', false); doc.title = 'Berlin'; commit(); newWorkspace(); }); await p.click('#start [data-stc]'); await p.waitForFunction(() => doc.title === 'Berlin');
  await p.evaluate(() => { doc.title = 'Hamburg'; insertItem(LIB[0], 0, 0); commit(); for (let i = 0; i < 12; i++) { const s = JSON.stringify(doc); newWorkspace(); openDoc(JSON.parse(s)); insertItem(LIB[0], 0, 100 * i); commit(); } newWorkspace(); });
  const L = await kept(p); assert.ok(L.includes('Berlin/2'), L.join()); assert.equal(L[0], 'Hamburg/15'); assert.ok(L.length <= 12, L.join()); assert.deepEqual(await p.locator('#start [data-stc]').allInnerTexts(), ['Hamburg', 'Berlin']); await a.close(); });

test('with a full storage the start page and the list still lead to the newest state', async () => {
  const a = await openApp(browser, { empty: true }), p = a.page; await p.evaluate(() => { buildFromText('a -> b', false); doc.title = 'Rack photo'; pg().nodes[0].data = { notes: 'x'.repeat(450000) }; pg().nodes[1].label = 'state 0'; commit(); newWorkspace(); });
  for (let i = 1; i <= 12; i++) { await p.waitForSelector('#start [data-stc]'); await p.click('#start [data-stc]'); await p.waitForFunction(t => pg().nodes.length && pg().nodes[1].label === t, 'state ' + (i - 1)); await p.evaluate(t => { pg().nodes[1].label = t; commit(); newWorkspace(); }, 'state ' + i); }
  // Too big for the list: it is on the start page all the same, and first in the list of copies.
  await p.evaluate(() => { buildFromText('c -> d', false); doc.title = 'Floor plan'; pg().nodes[0].data = { notes: 'y'.repeat(6e6) }; commit(); newWorkspace(); }); await p.waitForFunction(() => /Floor plan/.test(document.querySelector('#start .stmine')?.textContent)); assert.deepEqual(await p.locator('#start [data-stc]').allInnerTexts(), ['Floor plan', 'Rack photo']);
  await p.evaluate(() => openSaved()); await p.waitForSelector('.dlg [data-kopen]'); assert.match(await p.locator('.dlg tbody tr').nth(1).innerText(), /Floor plan/); await p.evaluate(() => closeDialog()); await p.click('#start [data-stc]'); await p.waitForFunction(() => doc.title === 'Floor plan'); await a.close(); });

test('two tabs with different drawings: loading the other one keeps the own one, whatever happens next', async () => {
  const a = await openApp(browser, { empty: true }), p = a.page; await p.evaluate(() => { buildFromText('a -> b', false); doc.title = 'Berlin plan'; commit(); flushSave(); });
  const q = await p.context().newPage(); await q.goto(p.url()); await q.waitForFunction(() => typeof doc !== 'undefined' && doc.title === 'Berlin plan'); await q.evaluate(() => { const d = newDoc(); openDoc(d); buildFromText('c -> d', false); doc.title = 'Hamburg plan'; commit(); flushSave(); });
  await p.waitForSelector('.dlg'); await p.click('.dlg .btn.primary, .dlg .btn.danger'); await p.waitForFunction(() => doc.title === 'Hamburg plan');
  for (const [x, i] of [[p, 1], [q, 2], [p, 3], [q, 4]]) { await x.evaluate(i => { insertItem(LIB[0], 0, 300 * i); commit(); flushSave(); }, i); await x.waitForTimeout(120); } assert.ok((await kept(p)).includes('Berlin plan/2'), (await kept(p)).join()); await q.close(); await a.close(); });

test('saves that come while the app starts after a crash do not replace the newer version before it is put aside', async () => {
  const a = await openApp(browser, { empty: true }), p = a.page, ctx = p.context(); await p.evaluate(async () => { buildFromText('x -> y', false); doc.title = 'plan'; pg().nodes[0].label = 'last change'; commit(); flushSave(); for (let i = 0; i < 100 && await DOCDB.at() !== savedAt; i++) await new Promise(r => setTimeout(r, 20)); });
  // What the crash leaves behind, and somebody who types at once and very fast.
  await p.evaluate(() => { const d = JSON.parse(LS.get('patchbay.doc')); d.pages[0].nodes[0].label = 'minutes ago'; LS.set('patchbay.doc', JSON.stringify(d)); LS.set('patchbay.at', String(savedAt - 60000)); }); const url = p.url(); await p.close();
  // The database opens at once for the first call and late for every other one.
  const q = await ctx.newPage(); await q.addInitScript(() => { let n = 0; const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...x) { if (!n++) return o.apply(this, x); const rq = {}; setTimeout(() => { const r = o.apply(this, x); for (const k of ['onsuccess', 'onerror', 'onupgradeneeded', 'onblocked']) r[k] = e => { rq.result = r.result; rq[k]?.(e); }; }, 600); return rq; }; });
  await q.addInitScript(() => { window.addEventListener('DOMContentLoaded', () => { let k = 0; const put = DOCDB.tx; DOCDB.tx = function (...x) { const r = put.apply(this, x); if (k < 40) r.then(() => { if (k++ < 40) { pg().nodes[1].label = 'typing ' + k; commit(); flushSave(); } }, () => {}); return r; }; pg().nodes[1].label = 'typing'; commit(); flushSave(); }); });
  await q.goto(url); await until(q, async () => (await DOCDB.kept()).some(k => k.by === 'crash')); assert.deepEqual(await q.evaluate(async () => (await DOCDB.kept()).filter(k => k.by === 'crash').map(k => JSON.parse(k.s).pages[0].nodes[0].label)), ['last change']); assert.match(await q.evaluate(() => pg().nodes[1].label), /^typing/); await q.close(); await a.close(); });

test('a database connection that fails once or is closed by the browser is opened again', async () => {
  const a = await openApp(browser, { empty: true }), p = a.page; await p.evaluate(() => DOCDB.at());
  const r = await p.evaluate(async () => { const out = [], ok = () => DOCDB.put('x', 5).then(() => DOCDB.at()).then(x => x === 5, () => false), tick = () => new Promise(r => setTimeout(r, 20)); (await DOCDB.db).close(); out.push(await ok(), await ok());
    const o = IDBFactory.prototype.open; for (const f of [() => { throw new Error('no'); }, () => { const q = {}; setTimeout(() => q.onerror && q.onerror()); return q; }]) { DOCDB.db = null; IDBFactory.prototype.open = f; out.push(await ok()); await tick(); IDBFactory.prototype.open = o; out.push(await ok()); } return out; });
  assert.deepEqual(r, [true, true, false, true, false, true]); await a.close(); });
