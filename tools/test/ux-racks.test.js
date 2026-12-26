// Patching in racks, the way a technician does it: cables in front of the devices, ports with numbers, cables drawn from
// port to port, and names that always start with the number of the port.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const { engine, launch, openApp } = require('./lib');
let browser, app, page; before(async () => { browser = await launch(); app = await openApp(browser); page = app.page; }); after(async () => { try { await app.close(); } finally { await browser.close(); } });   // an open browser would keep a failed run waiting
const drawn = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
// A 12U rack with a patch panel in U12 and a switch right below it, zoomed in on both; cords: [switch port, panel port, label, route].
// A new diagram fits itself into the window in the next frame, so the zoom is set after that.
const setup = async (cords = [], o = {}) => { await page.evaluate(() => { blank(); closePop(); setTool('select'); }); await drawn(); const ids = await page.evaluate(([cords, o]) => { const r = insertItem(LIB.find(l => l.type === 'rack'), 300, 200), pa = insertIntoRack(r, 'r_patch1u', 'top'), sw = insertIntoRack(r, 'r_sw1u', 'top'); pa.label = 'PP-A'; sw.label = 'sw01';
    for (const [s, t, label, route] of cords) { const e = makeEdge({ id: sw.id, port: 'p' + s }, { id: pa.id, port: 'p' + t }); if (label) e.label = label; if (route) e.route = route; pg().edges.push(e); }
    commit(); sel.clear(); selChanged(); propTab.node = 'style'; requestRender(); fit(unionBox([pa, sw].map(nodeBox))); setZoom(o.zoom || 3); return { rack: r.id, pa: pa.id, sw: sw.id }; }, [cords, o]); await drawn(); return ids; };
// Where a port is on the screen.
const at = (id, port) => page.evaluate(([id, port]) => { const n = nodeById(id), q = portOf(n, port), w = local2world(n, q.x, q.y), t = toScreen(w.x, w.y); return { x: t.x, y: t.y }; }, [id, port]);
const drag = async (a, b, steps = 8) => { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps }); };
const state = () => page.evaluate(() => ({ nodes: pg().nodes.map(n => [n.x, n.y]), sel: [...sel], undo: hist.undo.length, cables: pg().edges.map(e => [e.s.port, e.t.port]) }));
// A click that is not taken for the second half of a double-click.
const calm = () => page.evaluate(() => { lastTap.t = 0; });
const toast = () => page.evaluate(() => document.querySelector('.toast')?.textContent || '');

test('a cable on ports lies in front of the devices, right up to the port, on the canvas and in every picture', async () => {
  const id = await setup([[4, 4, 'C-004']]);
  const r = await page.evaluate(async id => { const e = pg().edges[0], line = makeEdge({ id: id.sw, port: 'auto' }, { id: id.pa, port: 'auto' }), g = edgeGeom(e), P = g.pts, off = (n, port, q) => { const s = portOf(n, port); return Math.max(Math.abs(q.x - n.x - s.x) - s.w / 2, Math.abs(q.y - n.y - s.y) - s.h / 2); }, m = pointAt(P, .5), t = toScreen(m.x, m.y);
    pg().edges.push(line); commit(); render();
    const front = document.querySelector(`#gFront [data-eid="${e.id}"]`), back = document.querySelector(`#gEdges [data-eid="${line.id}"]`), d = [...(front?.querySelectorAll('path') || [])].pop()?.getAttribute('d'), svgText = exportSVG(), faces = [id.pa, id.sw].map(i => nodeById(i)), last = Math.max(...faces.map(n => svgText.indexOf(`translate(${n.x} ${n.y})`)));
    // The picture itself: the pixel in the middle of the cable has another colour than the face beside it.
    const png = await createImageBitmap(await exportPNG(4)), c = document.createElement('canvas'), x = c.getContext('2d'); c.width = png.width; c.height = png.height; x.drawImage(png, 0, 0); const [vx, vy, vw] = svgText.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number), k = png.width / vw, px = (a, b) => [...x.getImageData(Math.round((a - vx) * k), Math.round((b - vy) * k), 1, 1).data].slice(0, 3).join();
    const label = [...document.querySelectorAll(`[data-eid="${e.id}"] text`)].find(q => q.textContent === 'C-004').getBoundingClientRect(), on = faces.some(n => { const a = toScreen(n.x, n.y), b = toScreen(n.x + n.w, n.y + n.h); return label.left < b.x && label.right > a.x && label.top < b.y && label.bottom > a.y; });
    return { front: !!front, back: !!back, ends: [off(faces[1], 'p4', P[0]) < .6, off(faces[0], 'p4', P[P.length - 1]) < .6], svg: svgText.indexOf(d) > last && last > 0, pixel: px(m.x, m.y) !== px(m.x + 2.5, m.y), tips: [e.style.start, e.style.end], label: on, t }; }, id);
  assert.deepEqual({ ...r, t: 0 }, { front: true, back: true, ends: [true, true], svg: true, pixel: true, tips: ['none', 'none'], label: false, t: 0 });
  // It can be selected where it crosses the faceplates.
  await calm(); await page.mouse.click(r.t.x, r.t.y); assert.deepEqual(await page.evaluate(() => selEdges().map(e => e.label)), ['C-004']);
});
test('24 patch cords stay apart, carry readable labels and can be picked one by one', async () => {
  for (const route of ['curved', 'ortho']) { const id = await setup(Array.from({ length: 24 }, (_, i) => [i + 1, i + 1, 'C-' + String(i + 1).padStart(3, '0'), route]), { zoom: 4 });
    const r = await page.evaluate(id => { const E = pg().edges, G = E.map(e => { const P = edgeGeom(e).pts, L = polyLen(P); return Array.from({ length: 41 }, (_, i) => pointAt(P, i / 40)); }); let gap = 99; for (let i = 0; i < 24; i++) for (let j = 0; j < i; j++) for (const a of G[i]) for (let k = 1; k < G[j].length; k++) gap = Math.min(gap, segDist(a, G[j][k - 1], G[j][k]));
      const wide = Math.max(...[...document.querySelectorAll('#gFront [data-eid] path')].filter(p => p.style.stroke === 'var(--d-edge)').map(p => parseFloat(p.style.strokeWidth))), faces = [id.pa, id.sw].map(i => nodeBox(nodeById(i))), v = pg().view, R = svg.getBoundingClientRect();
      const B = [...document.querySelectorAll('#gFront text')].filter(t => /^C-\d+$/.test(t.textContent)).map(t => { const b = t.getBoundingClientRect(); return { x: (b.left - R.left - v.x) / v.z, y: (b.top - R.top - v.y) / v.z, w: b.width / v.z, h: b.height / v.z }; }), over = (a, b, m) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > m && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > m;
      return { gap, wide, labels: B.length, onFace: B.filter(b => faces.some(f => over(b, f, .5))).length, mixed: B.filter((b, i) => B.some((c, j) => j < i && over(b, c, Math.min(b.w, c.w) * .45))).length, mid: E.map(e => { const q = pointAt(edgeGeom(e).pts, .6), t = toScreen(q.x, q.y); return [t.x, t.y]; }) }; }, id);
    assert.ok(r.gap > r.wide, `${route}: cords ${r.gap} apart are ${r.wide} wide`); assert.deepEqual([r.labels, r.onFace, r.mixed], [24, 0, 0], route);
    for (const i of [0, 7, 16, 23]) { await calm(); await page.mouse.click(...r.mid[i]); assert.deepEqual(await page.evaluate(() => selEdges().map(e => e.label)), ['C-' + String(i + 1).padStart(3, '0')], route); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); } }
  // In a rack without a free unit the labels of a few cords stand beside it; a place chosen by hand is kept.
  const id = await setup([[4, 4, 'A-1'], [9, 9, 'A-2'], [14, 14, 'A-3']]), r = await page.evaluate(id => { fillBlanks(nodeById(id.rack)); render(); const R = nodeBox(nodeById(id.rack)), at = () => pg().edges.map(e => { const t = [...document.querySelectorAll(`#gFront [data-eid="${e.id}"] text`)].find(t => t.textContent === e.label).getBoundingClientRect(), a = toWorld((t.left + t.right) / 2, (t.top + t.bottom) / 2); return a.x < R.x || a.x > R.x + R.w ? 'beside' : 'on it'; }), one = at(); pg().edges[1].labelPos = .5; commit(); render(); return [one, at(), pageBounds(pg()).x < R.x]; }, id);
  assert.deepEqual(r, [['beside', 'beside', 'beside'], ['beside', 'on it', 'beside'], true]);
});
test('cables in front follow their devices, and hiding, tags and tracing work on them', async () => {
  const id = await setup([[4, 4, 'C-004'], [9, 12]]), count = () => page.evaluate(() => document.querySelectorAll('#gFront [data-eid] path').length);
  const inSync = async () => { await drawn(); return page.evaluate(() => { const L = [gCont, gEdges, gNodes, gFront], now = L.map(g => g.innerHTML); for (const m of Object.values(drawn)) m.clear(); L.forEach(g => { g.innerHTML = ''; }); render(); return JSON.stringify(now) === JSON.stringify(L.map(g => g.innerHTML)); }); };
  // Where the cable is seen: while it is dragged its element may be shifted instead of drawn anew.
  const place = () => page.evaluate(() => { const b = document.querySelector('#gFront path').getBoundingClientRect(); return Math.round(b.left) + ' ' + Math.round(b.top); }), p0 = await place(), a = await page.evaluate(id => { const n = nodeById(id.rack), t = toScreen(n.x + 60, n.y + 14); return { x: t.x, y: t.y }; }, id);
  await drag(a, { x: a.x + 60, y: a.y + 45 }); await page.waitForFunction(p0 => { const b = document.querySelector('#gFront path').getBoundingClientRect(); return Math.round(b.left) + ' ' + Math.round(b.top) !== p0; }, p0); await page.mouse.up(); assert.ok(await inSync(), 'canvas differs from a full redraw');
  // Pulling an end out of its socket takes the cable out of the front, and Escape puts it back.
  const e0 = await page.evaluate(() => { selectOnly([pg().edges[1].id]); const q = edgeGeom(pg().edges[1]).B, t = toScreen(q.x, q.y); return { x: t.x, y: t.y }; }); await drawn(); await drag(e0, { x: e0.x + 40, y: e0.y - 70 }); await drawn(); await page.keyboard.press('Escape'); await page.mouse.up(); assert.ok(await inSync());
  assert.ok(await count() > 0); await page.evaluate(() => { const l = { id: 'L2', name: 'Cables', visible: true, locked: false }; pg().layers.push(l); pg().edges.forEach(e => { e.layer = 'L2'; }); l.visible = false; commit(); render(); }); assert.equal(await count(), 0, 'hidden layer');
  await page.evaluate(() => { pg().layers.find(l => l.id === 'L2').visible = true; doc.tagGroups.push({ id: 'g1', name: 'Kind', kind: 'tag', chips: true, legend: true, multi: true, tags: [{ id: 't1', name: 'old', color: '#c00', hidden: true }] }); pg().edges.forEach(e => { e.tags = ['t1']; }); commit(); render(); }); assert.equal(await count(), 0, 'hidden tag');
  const lit = await page.evaluate(() => { pg().edges.forEach(e => { delete e.tags; }); commit(); render(); const g = () => document.querySelector(`#gFront [data-eid="${pg().edges[0].id}"]`), n = g().querySelectorAll('path').length; showTrace(pg().edges[0]); render(); const halo = g().querySelectorAll('path').length > n; flashEdges(pg().edges); const o = [halo, g().classList.contains('trflash')]; closeTrace(); return o; }); assert.deepEqual(lit, [true, true], 'the traced cable does not light up');
});
test('ports show their number as soon as it can be read, in exports too, and a card on hover', async () => {
  const id = await setup([[4, 4, 'C-004']], { zoom: .6 }); const seen = () => page.evaluate(id => [id.pa, id.sw].map(i => { const t = [...document.querySelectorAll(`#gNodes [data-nid="${i}"] tspan`)].filter(x => /^\d+$/.test(x.textContent) && x.getBoundingClientRect().height > 0); return t.length; }), id);
  assert.deepEqual(await seen(), [0, 0]); const s = await at(id.sw, 'p4'); await page.mouse.move(s.x, s.y); for (let i = 0; i < 12 && await page.evaluate(() => pg().view.z) < 3; i++) { await page.keyboard.down('Control'); await page.mouse.wheel(0, -120); await page.keyboard.up('Control'); await drawn(); } assert.deepEqual(await seen(), [24, 28]);
  // Each number lies in its own socket.
  assert.ok(await page.evaluate(id => [id.pa, id.sw].every(i => { const n = nodeById(i), g = document.querySelector(`#gNodes [data-nid="${i}"]`), T = [...g.querySelectorAll('.pn tspan')]; return portLayout(n).ports.every((q, k) => { const r = g.querySelector(`[data-port="${q.id}"]`).getBoundingClientRect(); return T[k].textContent === String(q.num) && Math.abs(toScreen(n.x + +T[k].getAttribute('x'), 0).x - (r.left + r.right) / 2) < 1; }); }), id));
  const nums = await page.evaluate(() => { const d = new DOMParser().parseFromString(exportSVG(), 'image/svg+xml'); return [...d.querySelectorAll('tspan')].filter(t => /^\d+$/.test(t.textContent)).length; }); assert.equal(nums, 24 + 28);
  await page.evaluate(id => { nodeById(id.sw).portInfo = { p4: { label: 'Printer 2F', untagged: '20' } }; commit(); render(); }, id); const p = await at(id.sw, 'p4'); await page.mouse.move(p.x + 60, p.y + 80); await page.mouse.move(p.x, p.y); await page.waitForSelector('#portTip:not([hidden])');
  const text = await page.innerText('#portTip'); for (const re of [/Port 4 \(Printer 2F\)/, /VLAN 20/, /In use: PP-A · 4/, /C-004/]) assert.match(text, re); const f = await at(id.sw, 'p7'); await page.mouse.move(f.x, f.y); await page.waitForFunction(() => /Port 7/.test(document.querySelector('#portTip').textContent)); assert.match(await page.innerText('#portTip'), /Free/);
  await page.keyboard.press('Escape'); assert.ok(await page.isHidden('#portTip'));
});
test('on a selected device a drag from a port draws a cable to another port; an unselected device moves', async () => {
  const id = await setup([], { zoom: 4 }), a = await at(id.sw, 'p5'), b = await at(id.pa, 'p7'), s0 = await state();
  // Not selected: the switch moves, here into the free unit below, and one undo brings it back.
  await drag(a, { x: a.x, y: a.y + 60 }); await page.mouse.up(); await drawn(); let s = await state(); assert.deepEqual([s.cables.length, s.undo], [0, s0.undo + 1]); assert.notDeepEqual(s.nodes, s0.nodes); await page.keyboard.press('Control+z'); await drawn(); assert.deepEqual((await state()).nodes, s0.nodes); await page.keyboard.press('Escape'); await drawn();
  await calm(); await page.mouse.click(a.x, a.y); assert.deepEqual((await state()).sel, [id.sw]); await calm(); const s1 = await state();
  // Neither the toolbar nor the arrows of the switch lie on the sockets of the panel above it.
  await drawn(); assert.deepEqual(await page.evaluate(id => { const n = nodeById(id.pa); return portLayout(n).ports.filter(q => { const t = toScreen(n.x + q.x, n.y + q.y), e = document.elementFromPoint(t.x, t.y); return e?.dataset.port !== q.id; }).map(q => q.id); }, id), []);
  await drag(a, b); await drawn(); assert.equal(await page.evaluate(() => [...document.querySelectorAll('#gOverlay .portmark')].map(g => g.textContent).join(' ')), '5 7'); await page.mouse.up(); await drawn(); s = await state(); assert.deepEqual([s.cables, s.undo, s.sel, s.nodes], [[['p5', 'p7']], s1.undo + 1, [id.sw], s1.nodes]); assert.match(await toast(), /5 → PP-A · 7/);
  // The device is still selected: the next cord follows at once. Escape in the middle leaves nothing behind.
  await calm(); await drag(await at(id.sw, 'p6'), await at(id.pa, 'p8')); await page.mouse.up(); await drawn(); assert.deepEqual((await state()).cables, [['p5', 'p7'], ['p6', 'p8']]); await calm(); await drag(await at(id.sw, 'p8'), await at(id.pa, 'p9')); await page.keyboard.press('Escape'); await page.mouse.up(); await drawn(); assert.equal((await state()).cables.length, 2);
  await page.evaluate(() => closeFloating()); await page.keyboard.press('Control+z'); await drawn(); assert.deepEqual((await state()).cables, [['p5', 'p7']]);
  // An end of a cable that is dropped on a port goes into that port, and an occupied one says so.
  await page.evaluate(() => selectOnly([pg().edges[0].id])); await drawn(); const end = await page.evaluate(() => { const q = edgeGeom(pg().edges[0]).B, t = toScreen(q.x, q.y); return { x: t.x, y: t.y }; }); await calm(); await drag(end, await at(id.pa, 'p20')); await page.mouse.up(); await drawn(); assert.deepEqual((await state()).cables, [['p5', 'p20']]);
  await page.evaluate(id => selectOnly([id.pa]), id); await drawn(); await calm(); await drag(await at(id.pa, 'p2'), await at(id.sw, 'p5')); await drawn(); assert.match(await page.evaluate(() => document.querySelector('#gOverlay').textContent), /5 · in use/); await page.keyboard.press('Escape'); await page.mouse.up();
});
test('a double-click on a port opens its row in the port list, ready to label', async () => {
  const id = await setup([[4, 4]]); await page.evaluate(() => { portsOnlyUsed = true; }); const p = await at(id.sw, 'p9'); await calm(); await page.mouse.dblclick(p.x, p.y); await page.waitForFunction(() => document.activeElement?.dataset.plabel === 'p9'); assert.equal(await page.evaluate(() => ui.editing), null);
  await page.keyboard.type('Printer 2F'); await page.keyboard.press('Enter'); await page.waitForFunction(id => nodeById(id.sw).portInfo?.p9?.label === 'Printer 2F', id); assert.equal(await page.evaluate(id => portName(nodeById(id.sw), 'p9'), id), '9 (Printer 2F)');
  // Beside the ports a double-click still edits the name of the device.
  const n = await page.evaluate(id => { selectOnly([]); const n = nodeById(id.sw), t = toScreen(n.x + 12, n.y + 4); return [t.x, t.y]; }, id); await calm(); await page.mouse.dblclick(...n); await page.waitForSelector('#editor:not([hidden])'); await page.keyboard.press('Escape');
});
test('ports by touch: a drag from a port of the selected device, a tap for the card, a double tap for the label', { skip: engine !== 'chromium' && 'touch events are sent through Chromium' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 760 }, isMobile: true, hasTouch: true, offline: true }), own = await openApp(browser, { ctx }), was = page; page = own.page;
  try { const id = await setup([], { zoom: 5 }), c = await ctx.newCDPSession(page), T = (type, ...pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(q => ({ x: q.x, y: q.y })) }), tap = async q => { await T('touchStart', q); await T('touchEnd'); };
    const a = await at(id.sw, 'p5'), b = await at(id.pa, 'p7'), s0 = await state(); await tap(a); await page.waitForFunction(id => sel.has(id), id.sw); await page.waitForSelector('#portTip:not([hidden])'); assert.match(await page.innerText('#portTip'), /Port 5/); await calm();
    await T('touchStart', a); for (let i = 1; i <= 6; i++) await T('touchMove', { x: a.x + (b.x - a.x) * i / 6, y: a.y + (b.y - a.y) * i / 6 }); await T('touchEnd'); await page.waitForFunction(() => pg().edges.length === 1); const s = await state(); assert.deepEqual([s.cables, s.nodes], [[['p5', 'p7']], s0.nodes]);
    await calm(); const f = await at(id.sw, 'p10'); await tap(f); await tap(f); await page.waitForFunction(() => document.activeElement?.dataset.plabel === 'p10'); }
  finally { page = was; await ctx.close(); }
});
test('wherever a port is named its number comes first; the list has number and label apart as well', async () => {
  const id = await setup([[4, 4, 'C-004']]); await page.evaluate(id => { const n = nodeById(id.sw); n.portInfo = { p4: { label: 'Printer 2F' } }; const pc = insertItem(LIB.find(i => i.id === 'i_compute_desktop'), 700, 300); pc.label = 'PC'; pg().edges.push(makeEdge({ id: id.pa, port: 'p4' }, { id: pc.id, port: 'auto' })); commit(); }, id);
  const r = await page.evaluate(id => { const S = Object.assign(rptScope(), {}), row = cableRows()[0], t = showTrace(pg().edges[0]), card = traceEl.textContent; closeTrace(); const L = RPT_BY.links.rows(S)[0], y = hlExtract({ scope: 'page' }).links[0]; return { from: row.from, to: row.to, via: row.via, parts: [row.fromDev, row.fromPort, row.fromLabel, row.toDev, row.toPort, row.toLabel], card, link: [L.fromAt, L.toAt], cols: RPT_BY.cabling.cols.filter(c => c[2]).map(c => c[1]), model: [y.fromPort, y.toPort], hops: t.hops.length }; }, id);
  assert.deepEqual([r.from, r.via, r.to, r.parts, r.link, r.model, r.hops], ['sw01 · 4 (Printer 2F)', 'PP-A · 4', 'PC', ['sw01', '4', 'Printer 2F', 'PC', '', ''], ['4 (Printer 2F)', '4'], ['4 (Printer 2F)', '4'], 3]); assert.match(r.card, /sw01 · 4 \(Printer 2F\)/); for (const c of ['From port', 'From label', 'To port', 'To label']) assert.ok(r.cols.includes(c), c);
  await page.evaluate(() => { cableScope = 'page'; openCableMap(); }); assert.match(await page.innerText('.dlg table'), /sw01 · 4 \(Printer 2F\)/); const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#cmCsv')]), csv = fs.readFileSync(await dl.path(), 'utf8').split('\n'); await page.evaluate(() => closeDialog());
  // The columns of older files come first and are unchanged.
  assert.equal(csv[0], 'From,Via,To,Cables,VLAN,Segments,From device,From port,From label,To device,To port,To label'); assert.equal(csv[1], 'sw01 · 4 (Printer 2F),PP-A · 4,PC,C-004,,2,sw01,4,Printer 2F,PC,,');
  // Such a file is a list of cables. Opening it says so, as before, and does not make an inventory of the labels.
  const said = await page.evaluate(async t => { const n = doc.pages.length; await importText(t, 'cables.csv'); return [doc.pages.length - n, [...document.querySelectorAll('.toast')].pop().textContent]; }, csv.join('\n')); assert.equal(said[0], 0); assert.match(said[1], /no Name or Hostname column/);
  // YAML keeps the plain numbers.
  await page.evaluate(() => openYamlExport()); assert.match(await page.inputValue('.hly-out'), /from_port: 4\b[\s\S]*to_port: 4\b/); await page.evaluate(() => closeDialog());
});
test('Connect… offers the same port number or the next free one, and then the next pair', async () => {
  const id = await setup([[9, 5]]); await page.evaluate(id => { portsOnlyUsed = false; selectOnly([id.sw]); openPanel('props'); propTab.node = 'data'; renderProps(); }, id); await page.click('[data-pconn="p4"]'); const s0 = await state();
  const now = () => page.evaluate(() => ({ title: document.querySelector('.dlg h3')?.textContent, port: document.querySelector('#pcPort')?.value, label: document.querySelector('#pcLbl')?.value })); assert.deepEqual(await now(), { title: 'Connect 4 on sw01', port: 'p4', label: '' });
  await page.fill('#pcLbl', 'C-009'); await page.press('#pcLbl', 'Enter'); assert.deepEqual((await state()).cables, [['p9', 'p5'], ['p4', 'p4']]); assert.deepEqual(await now(), { title: 'Connect 5 on sw01', port: 'p6', label: 'C-010' }, 'port 5 of the panel is taken'); assert.match(await page.textContent('#pcMsg'), /Connected 4 → PP-A · 4.*Next: 5 → 6/);
  // With the keyboard alone: one key for each further cord, one undo step each.
  await page.focus('#pcGo'); for (let i = 0; i < 3; i++) await page.keyboard.press('Enter'); const s = await state(); assert.deepEqual(s.cables.slice(2), [['p5', 'p6'], ['p6', 'p7'], ['p7', 'p8']]); assert.equal(s.undo, s0.undo + 4); assert.deepEqual(await page.evaluate(() => pg().edges.slice(1).map(e => e.label)), ['C-009', 'C-010', 'C-011', 'C-012']); assert.equal((await now()).title, 'Connect 8 on sw01');
  assert.equal(await page.textContent('#pcEnd'), 'Done'); await page.click('#pcEnd'); await page.waitForSelector('.dlg', { state: 'detached' });
  // The run to the wall jack does not make a panel port unusable for the patch cord, a cord to another switch does.
  const free = await page.evaluate(id => { const sw = nodeById(id.sw), pa = nodeById(id.pa), add = (lib, port) => { const o = insertItem(LIB.find(i => i.id === lib), 900, 500), e = makeEdge({ id: pa.id, port }, { id: o.id, port: 'p1' }); pg().edges.push(e); }; add('s_jack1_ports', 'p10'); add('s_sw8_ports', 'p11'); commit(); return ['p10', 'p11'].map(p => portFor(sw, p, pa)); }, id); assert.deepEqual(free, ['p10', 'p12']);
});
test('the port list shows VLANs as tags, and the Data tab of a rack its free units', async () => {
  const id = await setup([[4, 4]]); await page.evaluate(id => { const n = nodeById(id.sw); n.portInfo = { p4: { untagged: '20' }, p5: { untagged: '1', tagged: '10,20' } }; n.ifaces = [{ id: 'i7', name: '7', mode: 'access', vlan: '30' }]; commit(); selectOnly([id.sw]); openPanel('props'); propTab.node = 'data'; renderProps(); }, id);
  const tag = p => page.evaluate(p => document.querySelector(`[data-pport="${p}"] .pvtag`)?.textContent || '', p); assert.deepEqual([await tag('p4'), await tag('p5'), await tag('p7'), await tag('p8')], ['VLAN 20', 'trunk 1,10,20', 'VLAN 30', '']);
  // The other end of the cable shows what the cable carries.
  await page.evaluate(id => { selectOnly([id.pa]); renderProps(); }, id); assert.equal(await tag('p4'), 'VLAN 20');
  await page.evaluate(id => { selectOnly([id.rack]); propTab.node = 'style'; renderProps(); }, id); await page.click('#propTabs [data-tab="data"]'); const text = await page.innerText('#rackUnits'); assert.match(text, /2U used of 12U · 10U free · 2 devices/); assert.match(text, /Free: U1–U10/);
  await page.click('#propTabs [data-tab="style"]'); assert.match(await page.innerText('#rackSec'), /10U free/);
});
