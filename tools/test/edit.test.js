// Editing by hand: real mouse and keyboard input on an imported diagram.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { launch, openApp } = require('./lib');
let browser, app, page; before(async () => { browser = await launch(); app = await openApp(browser); page = app.page; }); after(async () => { await app.close(); await browser.close(); });
const setup = () => page.evaluate(async () => { blank(); buildFromText('fw01 [firewall] 10.0.0.1\nfw01 -> sw01 : trunk\nsw01 -> nas01\nsw01 -> pve01\nzone Servers 10.0.20.0/24: nas01, pve01', false); fit(); await new Promise(r => setTimeout(r, 120)); });
const at = l => page.evaluate(l => { const n = pg().nodes.find(n => n.label === l); return n.kind === 'container' ? toScreen(n.x + 24, n.y + 9) : toScreen(n.x + n.w / 2, n.y + n.h / 2); }, l);
const pos = l => page.evaluate(l => { const n = pg().nodes.find(n => n.label === l); return [n.x, n.y]; }, l);
const drag = async (p, dx, dy) => { await page.mouse.move(p.x, p.y); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(p.x + dx * i / 6, p.y + dy * i / 6); await page.mouse.up(); await page.waitForTimeout(80); };
// What is on the canvas must be what a full redraw would give.
const inSync = () => page.evaluate(() => { const norm = g => [...g.children].map(e => e.outerHTML); const now = [gCont, gEdges, gNodes].map(norm); for (const k of ['cont', 'edges', 'nodes']) drawn[k].clear(); gCont.innerHTML = gEdges.innerHTML = gNodes.innerHTML = ''; render(); return JSON.stringify(now) === JSON.stringify([gCont, gEdges, gNodes].map(norm)); });

test('dragging a shape moves its connectors with it, live', async () => {
  await setup(); const before = await pos('sw01'), p = await at('sw01'); const line = () => page.evaluate(() => { const e = pg().edges[0]; return document.querySelector(`[data-eid="${e.id}"] path`).getAttribute('d'); }); const d0 = await line();
  await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 40, p.y + 60, { steps: 4 }); await page.waitForTimeout(80); const d1 = await line(); await page.mouse.up(); await page.waitForTimeout(80);
  assert.notEqual(d1, d0, 'the connector did not follow during the drag'); assert.notDeepEqual(await pos('sw01'), before); assert.ok(await inSync(), 'canvas differs from a full redraw'); await page.keyboard.press('Control+z'); assert.deepEqual(await pos('sw01'), before);
});
test('dragging a zone carries its contents', async () => { await setup(); const a = await pos('nas01'), z = await pos('Servers'); await drag(await at('Servers'), 90, 50); const a2 = await pos('nas01'), z2 = await pos('Servers'); assert.ok(z2[0] !== z[0]); assert.deepEqual([a2[0] - a[0], a2[1] - a[1]], [z2[0] - z[0], z2[1] - z[1]]); assert.ok(await inSync()); });
test('thin connectors can be clicked at any zoom', async () => {
  for (const z of [0.3, 1, 2.5]) { await setup(); const p = await page.evaluate(async z => { setZoom(z); const e = pg().edges[0], m = pointAt(edgeGeom(e).pts, .28); centerOn({ x: m.x, y: m.y, w: 0, h: 0 }); selectOnly([]); await new Promise(r => setTimeout(r, 120)); return toScreen(m.x, m.y); }, z); await page.mouse.click(p.x + 4, p.y + 4); assert.equal(await page.evaluate(() => selEdges().length), 1, 'zoom ' + z); }
});
test('pan and zoom do not rebuild the page', async () => {
  await setup(); const r = await page.evaluate(async () => { const el = gNodes.firstElementChild; let muts = 0; const o = new MutationObserver(m => muts += m.length); for (const g of [gCont, gEdges, gNodes]) o.observe(g, { childList: true, subtree: true, attributes: true }); const R = svg.getBoundingClientRect(); for (let i = 0; i < 5; i++) { svg.dispatchEvent(new WheelEvent('wheel', { deltaY: 30, ctrlKey: i % 2 > 0, clientX: R.left + 300, clientY: R.top + 300, bubbles: true, cancelable: true })); await new Promise(r => requestAnimationFrame(() => setTimeout(r))); } return { muts, same: el === gNodes.firstElementChild }; }); assert.deepEqual(r, { muts: 0, same: true });
});
test('undo and redo through many edits end in the same document', async () => {
  await setup(); const r = await page.evaluate(() => { const a = JSON.stringify(hdoc(hist.cur)); for (let i = 0; i < 30; i++) { const n = pg().nodes[i % pg().nodes.length]; if (i % 5 === 4) { selectOnly([n.id]); duplicate(); } else { n.x += 10; n.data.notes = 'e' + i; } commit(); } const k = JSON.stringify(hdoc(hist.cur)); let n = 0; while (JSON.stringify(hdoc(hist.cur)) !== a && n++ < 60) undo(); const back = JSON.stringify(hdoc(hist.cur)) === a; for (let i = 0; i < n; i++) redo(); return [back, JSON.stringify(hdoc(hist.cur)) === k]; }); assert.deepEqual(r, [true, true]); assert.ok(await inSync());
});
test('search box finds hosts, addresses and links and moves to them', async () => {
  await setup(); await page.fill('#find', '10.0.0.1'); await page.press('#find', 'Enter'); assert.deepEqual(await page.evaluate(() => selNodes().map(n => n.label)), ['fw01']); await page.fill('#find', 'trunk'); await page.press('#find', 'Enter'); assert.equal(await page.evaluate(() => selEdges()[0]?.label), 'trunk'); await page.fill('#find', 'nothing-here'); await page.press('#find', 'Enter'); assert.match(await page.textContent('.toast'), /No matches/); await page.evaluate(() => { $('#find').value = ''; $('#find').blur(); });
});
test('drawing by hand: drop from the library, connect, type a label, delete', async () => {
  await page.evaluate(async () => { blank(); await new Promise(r => setTimeout(r, 120)); setZoom(1); }); const n0 = await page.evaluate(() => insertItem(LIB.find(i => i.id === 'i_net_firewall'), 200, 200).id); await page.evaluate(() => insertItem(LIB.find(i => i.id === 'i_net_switch'), 500, 200)); await page.keyboard.press('Escape'); await page.keyboard.press('c');
  const a = await page.evaluate(id => toScreen(center(nodeById(id)).x, center(nodeById(id)).y), n0), b = await page.evaluate(() => { const n = pg().nodes[1]; return toScreen(center(n).x, center(n).y); }); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); assert.equal(await page.evaluate(() => pg().edges.length), 1);
  await page.keyboard.press('Escape'); await page.mouse.dblclick(a.x, a.y); await page.waitForSelector('#editor:not([hidden])'); await page.keyboard.press('Control+a'); await page.keyboard.type('edge-fw'); await page.keyboard.press('Enter'); assert.equal(await page.evaluate(() => pg().nodes[0].label), 'edge-fw');
  await page.mouse.click(b.x, b.y); await page.keyboard.press('Delete'); assert.deepEqual(await page.evaluate(() => [pg().nodes.length, pg().edges.length]), [1, 0]);
});
test('auto layout keeps zones around their members', async () => { await setup(); await page.evaluate(() => { pg().nodes.forEach((n, i) => { if (n.kind !== 'container') { n.x += i * 7; } }); commit(); selectOnly([]); autoLayout('layered', 'TB'); }); const v = await page.evaluate(() => view()); assert.equal(v.in.nas01, 'Servers'); assert.equal(v.in.pve01, 'Servers'); assert.equal(v.in.fw01, null); assert.ok(await inSync()); });
test('checks: real mistakes are found, normal designs are not flagged', async () => {
  const msgs = t => page.evaluate(async t => { blank(); await importText(t, 'n.csv'); return checkDiagram().filter(i => i.sev !== 'info').map(i => i.msg); }, t); const H = 'Name,Type,IP,VLAN,Zone,Subnet,Connects to\n';
  assert.deepEqual(await msgs(H + 'sw,switch,10.0.99.2,99,Mgmt,10.0.99.0/24,web;db\nweb,server,10.0.20.5,20,Srv,10.0.20.0/24,db\ndb,server,10.0.30.5,30,Data,10.0.30.0/24,\n'), []); const bad = await msgs(H + 'a,server,10.0.20.5,20,Srv,10.0.20.0/24,b\nb,server,10.0.20.5,20,Srv,10.0.20.0/24,\nc,server,10.0.21.9,20,Srv,10.0.20.0/24,a\n'); assert.ok(bad.some(m => /Duplicate IP 10\.0\.20\.5/.test(m))); assert.ok(bad.some(m => /outside 10\.0\.20\.0\/24/.test(m)));
  const nest = await page.evaluate(async () => { blank(); buildFromMermaid('flowchart TB\nsubgraph s [Site 10.0.0.0/16]\nsubgraph d [DMZ 10.0.1.0/24]\nweb\nend\nend\nsubgraph o [Other 10.0.1.0/25]\nx\nend\nweb-->x', false); return checkDiagram().filter(i => /overlap/.test(i.msg)).map(i => i.msg); }); assert.equal(nest.length, 2, nest.join('; '));
});
test('a change made just before leaving the page is saved', async () => {
  const ctx = await browser.newContext({ offline: true }), a = await openApp(browser, { ctx }); await a.page.evaluate(() => { blank(); buildFromText('last -> change', false); }); await a.page.goto('about:blank').catch(() => {}); const b = await openApp(browser, { ctx }); assert.deepEqual(await b.page.evaluate(() => view().nodes), ['last', 'change']);
  // A second tab saving over the first is announced.
  const c = await openApp(browser, { ctx }); await c.page.evaluate(() => { buildFromText('other -> tab', false); saveLocal(); }); await b.page.waitForSelector('.dlg:has-text("changed in another tab")'); await b.page.click('#cfOk'); assert.ok((await b.page.evaluate(() => view().nodes)).includes('other')); await ctx.close();
});
