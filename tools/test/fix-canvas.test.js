// Faults on the canvas that reviewers found after the usability changes: lines, zones, the keyboard, presenting. Real mouse,
// keyboard and touch input.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { engine, launch, openApp, resize } = require('./lib');
let browser, app, page; before(async () => { browser = await launch(); app = await openApp(browser); page = app.page; await page.evaluate(() => {
  window.N = l => pg().nodes.find(n => n.label === l);
  // Labels of the shapes a line runs through, its own two included.
  window.through = e => { const g = edgeGeom(e).pts; return pg().nodes.filter(n => n.kind !== 'container' && shapesHit(g, [{ x: n.x + 2, y: n.y + 2, w: n.w - 4, h: n.h - 4 }])).map(n => n.label); };
  // Does the canvas show what a complete redraw shows?
  window.upToDate = () => { const S = () => [...document.querySelectorAll('#gContainers,#gEdges,#gNodes,#gFront')].map(g => g.innerHTML).join('|'), a = S(); for (const m of Object.values(drawn)) { for (const o of m.values()) if (o.el) o.el.remove(); m.clear(); } render(); return a === S(); }; }); });
after(async () => { try { await app.close(); } finally { await browser.close(); } });
const drawn = (p = page) => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
// An empty page at 100 % with these shapes: [library id, label, x and y of the middle, width, height]. Nothing is selected.
const blankPage = async (...items) => { await page.evaluate(() => { if (presenting) present(false); closeDialog(); blank(); setTool('select'); }); await drawn(); await drawn();
  await page.evaluate(items => { for (const [id, label, x, y, w, h] of items) { const n = insertItem(LIB.find(i => i.id === id), x, y); n.label = label; if (w) Object.assign(n, { x: x - w / 2, y: y - h / 2, w, h }); } commit(); selectOnly([]); hist.undo.length = 0; pg().view = { x: 80, y: 60, z: 1 }; requestRender(); }, items); await drawn(); };
const line = (a, ap, b, bp, o = {}) => page.evaluate(([a, ap, b, bp, o]) => { const e = makeEdge({ id: N(a).id, port: ap }, { id: N(b).id, port: bp }, { label: o.label || '' }); Object.assign(e, o); pg().edges.push(e); commit(); render(); return e.id; }, [a, ap, b, bp, o]);
const scr = (x, y) => page.evaluate(([x, y]) => { const q = toScreen(x, y); return [q.x, q.y]; }, [x, y]);
const mid = l => page.evaluate(l => { const c = center(N(l)), q = toScreen(c.x, c.y); return [q.x, q.y]; }, l);
const spot = s => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, s);
const arrow = side => spot(`#gOverlay [data-port="${side}"]`), handle = h => spot(`#gOverlay [data-h="${h}"]`);
const move = async ([x, y], steps = 6) => { await page.mouse.move(x, y, { steps }); await drawn(); };
const drag = async (from, to, during) => { await move(from); await page.mouse.down(); await move([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]); await move(to); const seen = during && await during(); await page.mouse.up(); await drawn(); return seen; };
// So long ago that the next press is not the second one of a double click.
const rested = (p = page) => p.waitForFunction(() => performance.now() - lastTap.t > 400).then(() => drawn(p));
// Two presses with a frame between them, as from a hand, until the text is open. What the test itself does between them does not count as time
// of the hand; on a busy machine the second one may come too late all the same.
const twice = async (press, between = async () => {}, p = page) => { for (let i = 0; i < 6; i++) { await p.evaluate(() => selectOnly([])); await rested(p); await press(); await drawn(p); await between(); await p.evaluate(() => { if (lastTap.t) lastTap.t = performance.now(); }); await press(); await drawn(p); await drawn(p); if (await p.evaluate(() => !!ui.editing && !document.querySelector('#editor').hidden)) return true; } return false; };
const click = async q => { await page.mouse.click(...q); await drawn(); };
const by = (q, dx, dy) => [q[0] + dx, q[1] + dy];
const lines = () => page.evaluate(() => { const L = x => x.id ? nodeById(x.id)?.label : `${x.x},${x.y}`; return pg().edges.map(e => ({ from: L(e.s), sp: e.s.port, to: L(e.t), tp: e.t.port, label: e.label, pts: e.pts, auto: e.auto != null, pos: e.labelPos, way: edgeGeom(e).pts.map(q => [Math.round(q.x), Math.round(q.y)]), through: through(e) })); });
const names = () => page.evaluate(() => pg().nodes.map(n => n.label));
const steps = () => page.evaluate(() => hist.undo.length);
const picked = () => page.evaluate(() => [...sel].map(i => nodeById(i)?.label ?? 'line'));
const pickLine = async (i = 0) => { await page.evaluate(i => selectOnly([pg().edges[i].id]), i); await drawn(); };
const undo = async () => { await page.evaluate(() => svg.focus()); await page.keyboard.press('Control+z'); await drawn(); };
const inWindow = async (width, height, f, o = {}) => { const ctx = await browser.newContext({ viewport: { width, height }, offline: true, ...o }), a = await openApp(browser, { ctx }); try { await drawn(a.page); await f(a.page, ctx); assert.deepEqual(a.errors, []); } finally { await ctx.close(); } };
// Real fingers, through Chromium's own interface.
const onPhone = (name, f, size = { width: 390, height: 844 }) => test(name, { skip: engine !== 'chromium' && 'needs Chromium' }, () => inWindow(size.width, size.height, async (p, ctx) => {
  const c = await ctx.newCDPSession(p), T = (type, ...pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await f(p, { T, tap: async q => { await T('touchStart', q); await T('touchEnd'); await drawn(p); } });
}, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }));

test('canvas-1: after a move with the arrow keys the canvas shows the way that was recorded', async () => {
  const keys = async (k, n) => { await page.evaluate(() => svg.focus()); for (let i = 0; i < n; i++) await page.keyboard.press(k); await page.waitForFunction(() => !nudge.t); await drawn(); };
  await blankPage(['s_rect_basic', 'a', 80, 145], ['s_rect_basic', 'mid', 330, 145], ['s_rect_basic', 'b', 580, 145]); await click(await mid('a')); await drag(await arrow('e'), await mid('b')); assert.deepEqual((await lines())[0].through, []); await page.keyboard.press('Escape');
  await click(await mid('b')); await keys('Shift+ArrowDown', 3); assert.deepEqual((await lines())[0].through, []); assert.equal(await page.evaluate(() => upToDate()), true);
  // The line changes to another side of its shape.
  await blankPage(['i_net_switch', 'sw', 280, 250], ['i_compute_laptop', 'lap', 480, 420]); await line('sw', 's', 'lap', 'auto'); await click(await mid('lap')); await keys('Shift+ArrowUp', 11); assert.equal((await lines())[0].sp, 'e'); assert.equal(await page.evaluate(() => upToDate()), true); });

test('canvas-2: two clicks with the connector tool lead the line around the shapes in between, as dragging does', async () => {
  const shapes = [['i_net_switch', 'sw', 280, 100], ['i_compute_server', 'tv', 280, 290], ['i_compute_laptop', 'laptop', 280, 480]];
  await blankPage(...shapes); await page.keyboard.press('Escape'); await page.keyboard.press('c'); const n = await steps(); await click(await mid('sw')); await click(await mid('laptop')); const [L, ...more] = await lines(); assert.deepEqual([L.from, L.to, L.through, L.auto, more.length, await steps()], ['sw', 'laptop', [], true, 0, n + 1]); assert.equal(await page.evaluate(() => upToDate()), true); await page.keyboard.press('Escape'); });
onPhone('canvas-2: the same with two taps on a phone', async (p, { tap }) => {
  await p.evaluate(async () => { openDoc(newDoc()); for (const [i, l] of ['sw', 'tv', 'laptop'].entries()) { const n = makeNode(LIB.find(x => x.id === 'i_net_switch'), 0, i * 190); n.label = l; pg().nodes.push(n); } commit(); }); await drawn(p); await drawn(p); await p.evaluate(() => { fit(); selectOnly([]); }); await drawn(p);
  const at = l => p.evaluate(l => { const c = center(pg().nodes.find(n => n.label === l)), q = toScreen(c.x, c.y); return [q.x, q.y]; }, l); await p.evaluate(() => setTool('connect')); await tap(await at('sw')); await tap(await at('laptop'));
  assert.deepEqual(await p.evaluate(() => { const e = pg().edges[0], g = edgeGeom(e).pts; return [pg().edges.length, shapesHit(g, [nodeBox(pg().nodes[1])]), e.pts.length > 0, tool]; }), [1, 0, true, 'select']); });

test('canvas-6: what is typed after drawing a line is the name of the line, never of the shape it came from', async () => {
  // A loose end.
  await blankPage(['s_rect_basic', 'a', 80, 145], ['s_rect_basic', 'b', 580, 145]); await click(await mid('a')); await drag(await arrow('e'), await scr(300, 340)); await page.click('#quick [data-loose]'); await drawn(); assert.deepEqual(await picked(), ['line']); await page.keyboard.type('uplink'); await page.keyboard.press('Escape');
  assert.deepEqual([await names(), (await lines()).map(l => l.label)], [['a', 'b'], ['uplink']]);
  // A cable from a socket: the switch stays selected, so that the next cable can follow.
  await blankPage(['s_sw24_ports', 'sw', 300, 145], ['s_pp24_ports', 'panel', 300, 345]); const port = (l, id) => page.evaluate(([l, id]) => { const n = N(l), q = portOf(n, id), w = local2world(n, q.x, q.y), s = toScreen(w.x, w.y); return [s.x, s.y]; }, [l, id]);   // the middle of the socket
  await page.evaluate(() => selectOnly([N('sw').id])); await drawn();
  await drag(await port('sw', 'p3'), await port('panel', 'p4')); assert.deepEqual([await picked(), (await lines()).map(l => [l.sp, l.tp])], [['sw'], [['p3', 'p4']]]); let n = await steps(); await page.keyboard.type('C-17'); await page.keyboard.press('Escape'); await drawn();
  assert.deepEqual([await names(), (await lines()).map(l => l.label), await picked(), await steps()], [['sw', 'panel'], ['C-17'], ['sw'], n + 1]);
  await drag(await port('sw', 'p5'), await port('panel', 'p6')); await page.keyboard.type('C-18'); await page.keyboard.press('Enter'); await drawn(); assert.deepEqual([await names(), (await lines()).map(l => l.label)], [['sw', 'panel'], ['C-17', 'C-18']]);
  // After undoing the cable, or once the device is clicked, the device is meant again.
  await undo(); await undo(); assert.equal((await lines()).length, 1); await page.keyboard.type('X1'); await page.keyboard.press('Escape'); assert.deepEqual(await names(), ['X1', 'panel']); await undo(); await drag(await port('sw', 'p7'), await port('panel', 'p8'));
  const title = await page.evaluate(() => { const n = N('sw'), q = toScreen(n.x + 14, n.y + 8); return [q.x, q.y]; }); await click(title); await page.keyboard.type('core'); await page.keyboard.press('Escape'); assert.deepEqual([await names(), (await lines()).map(l => l.label)], [['core', 'panel'], ['C-17', '']]); });

const vault = [['s_rect_basic', 'app', 100, 250], ['z_zone', 'Vault', 600, 250, 360, 300], ['s_rect_basic', 'other', 100, 450]];   // the zone from 420, 100 to 780, 400
const marked = () => page.evaluate(() => ({ target: ui.target && nodeById(ui.target).label, frame: [...document.querySelectorAll('#gOverlay path')].some(e => /stroke:\s*var\(--ok\)/.test(e.getAttribute('style'))) }));
test('canvas-7: the end of a line moves along the border of a zone and stays connected', async () => {
  await blankPage(...vault); await click(await mid('app')); await drag(await arrow('e'), await scr(500, 300)); await page.click('#quick [data-zone]'); await drawn(); let L = (await lines())[0]; assert.deepEqual([L.to, L.way[L.way.length - 1]], ['Vault', [420, 250]]);
  let n = await steps(), at = await handle('et'); assert.deepEqual(await drag(at, by(at, 2, 60), marked), { target: 'Vault', frame: true }); L = (await lines())[0]; assert.deepEqual([L.to, L.way[L.way.length - 1], await steps()], ['Vault', [420, 310], n + 1], 'where it was let go');
  // A slip of the hand, the side above, and the corner.
  at = await handle('et'); await drag(at, by(at, 5, 5)); assert.equal((await lines())[0].to, 'Vault'); await drag(await handle('et'), await scr(500, 104)); L = (await lines())[0]; assert.deepEqual([L.to, L.way[L.way.length - 1]], ['Vault', [500, 100]]);
  // It goes with the zone, keeps its place when the zone gets another size, and near the shape it comes from it makes a straight line.
  await page.evaluate(() => { const z = N('Vault'); z.x += 40; z.w = 720; commit(); render(); }); L = (await lines())[0]; assert.deepEqual(L.way[L.way.length - 1], [620, 100]); await undo(); await pickLine(); const y = (await mid('app'))[1] + 4; await drag(await handle('et'), [(await scr(421, 0))[0], y]); L = (await lines())[0]; assert.deepEqual([L.to, L.way.length, L.way[0][1] - L.way[1][1], L.way[1][0]], ['Vault', 2, 0, 420]);
  // In the middle of the zone it is let go, and undo connects it again.
  await drag(await handle('et'), await scr(560, 300), async () => assert.deepEqual(await marked(), { target: null, frame: false })); L = (await lines())[0]; assert.equal(L.to, '560,300'); await undo(); assert.equal((await lines())[0].to, 'Vault');
  // Escape in the middle of it: nothing has happened.
  await pickLine(); const was = JSON.stringify(await lines()); n = await steps(); at = await handle('et'); await move(at); await page.mouse.down(); await move(by(at, 0, 70)); await page.keyboard.press('Escape'); await page.mouse.up(); await drawn(); assert.deepEqual([JSON.stringify(await lines()), await steps()], [was, n]); });

test('canvas-7: the end of any line can be put on a zone, and shapes in it come first', async () => {
  await blankPage(...vault); await page.evaluate(() => { const n = makeNode(LIB.find(i => i.id === 's_rect_basic'), 0, 0); Object.assign(n, { label: 'in', x: 430, y: 110, w: 80, h: 40 }); addNodes([n]); commit(); selectOnly([]); render(); }); await line('app', 'e', 'other', 'e'); await pickLine(); const n = await steps();
  assert.deepEqual(await drag(await handle('et'), await scr(424, 350), marked), { target: 'Vault', frame: true }); let L = (await lines())[0]; assert.deepEqual([L.from, L.to, L.way[L.way.length - 1], await steps()], ['app', 'Vault', [420, 350], n + 1]);
  await drag(await handle('et'), await scr(438, 130)); assert.equal((await lines())[0].to, 'in');
  // The other end, a straight line, and a zone in a zone: the nearest border counts.
  await page.evaluate(() => { const z = makeNode(LIB.find(i => i.id === 'z_zone'), 0, 0); Object.assign(z, { label: 'Safe', x: 600, y: 200, w: 120, h: 120 }); addNodes([z]); pg().edges[0].route = 'straight'; commit(); selectOnly([pg().edges[0].id]); render(); }); await drawn(); await drag(await handle('es'), await scr(603, 290)); L = (await lines())[0]; assert.deepEqual([L.from, L.way[0]], ['Safe', [600, 290]]);
  // Saved and opened, and by way of draw.io, the place is the same.
  const way = JSON.stringify(L.way); assert.deepEqual(await page.evaluate(() => { const f = () => { const e = pg().edges[0]; return [nodeById(e.s.id).label, e.s.port, JSON.stringify(edgeGeom(e).pts.map(q => [Math.round(q.x), Math.round(q.y)]))]; }, a = f(); openDoc(JSON.parse(JSON.stringify(doc))); const b = f(); return [a, b]; }), [['Safe', L.sp, way], ['Safe', L.sp, way]]);
  const io = await page.evaluate(() => { const xml = exportDrawio(), end = pg().edges[0].s.port; importText(xml, 'x.drawio'); const e = pg().edges[0]; return [e.s.port === end, nodeById(e.s.id)?.label, edgeGeom(e).pts.map(q => Math.round(q.y))[0] - Math.round(N('Safe').y)]; }).catch(e => String(e)); assert.deepEqual(io, [true, 'Safe', 90]); });

test('canvas-7: with the connector tool, a click in a zone after the first shape gives a choice', async () => {
  await blankPage(...vault); await page.keyboard.press('Escape'); await page.keyboard.press('c'); await click(await mid('app')); const n = await steps(); await click(await scr(500, 330)); assert.equal(await page.textContent('#quick [data-zone]'), 'Connect to Vault'); await page.click('#quick [data-zone]'); await drawn();
  assert.deepEqual([(await lines()).map(l => [l.from, l.to]), await steps(), await picked()], [[['app', 'Vault']], n + 1, ['line']]); await page.keyboard.press('Escape'); });

test('canvas-8: nothing can be changed while presenting, and Escape ends it', async () => {
  await blankPage(['i_compute_server', 'one', 300, 200], ['i_compute_server', 'two', 600, 200]); await line('one', 'e', 'two', 'w'); await page.evaluate(() => { N('one').data.crit = 'high'; pg().settings.colorBy = 'crit'; selectOnly([N('one').id]); copySel(); selectOnly([]); commit(); render(); }); const was = await page.evaluate(() => snap()), n = await steps(), same = async m => assert.deepEqual([await page.evaluate(() => snap()), await steps()], [was, n], m);
  // Without full screen, as on a phone: in full screen the browser takes Escape for itself.
  await page.evaluate(() => { document.documentElement.requestFullscreen = undefined; svg.focus(); }); await page.keyboard.press('F5'); await page.waitForFunction(() => presenting); await drawn();
  await page.mouse.click(...await mid('one'), { button: 'right' }); await drawn(); assert.equal(await page.locator('.menu').count(), 0, 'no menu'); await page.mouse.dblclick(...await mid('one')); await drawn(); assert.equal(await page.evaluate(() => !!ui.editing), false);
  for (const k of ['Control+a', 'Control+x', 'Control+d', 'Delete', 'Control+z', 'Control+y', 'Control+v', 'Control+f', 'Control+l', 'Control+o', 'c', 'F5', 'F2']) { await page.keyboard.press(k); await drawn(); await same(k); assert.deepEqual(await page.evaluate(() => [presenting, sel.size, !!document.querySelector('.scrim,.menu,#quick'), tool]), [true, 0, false, 'select'], k); }
  // Pasting does not need a key that the app sees.
  await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'pasted'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); await same('paste');
  // The legend can be read and used, but it does not offer to take the colours away.
  assert.deepEqual(await page.evaluate(() => [legendEl.hidden, document.querySelector('#dataLegend [data-lg-x]').offsetParent]), [false, null]);
  // Zooming still works.
  const z = await page.evaluate(() => pg().view.z); await page.keyboard.press('Control+0'); await page.keyboard.press('+'); await drawn(); assert.ok(Math.abs(await page.evaluate(() => pg().view.z) - 1.2) < .001, String(z)); await same('zoom');
  await page.evaluate(() => showMenu([{ l: 'Something', a: () => {} }], 200, 200)); await page.keyboard.press('Escape'); assert.deepEqual([await page.locator('.menu').count(), await page.evaluate(() => presenting)], [0, true], 'the menu first');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !presenting); await page.evaluate(() => { delete document.documentElement.requestFullscreen; }); await same('at the end'); });

test('canvas-9: a corner beside a shape goes along when the shape gets another size', async () => {
  for (const port of ['s', 'auto']) { await blankPage(['s_rect_basic', 'a', 300, 120, 140, 80], ['s_rect_basic', 'b', 300, 480, 140, 80]); await line('a', port, 'b', 'n', { pts: [{ x: 300, y: 178 }, { x: 430, y: 178 }, { x: 430, y: 422 }, { x: 300, y: 422 }] }); const way = (await lines())[0].way; assert.deepEqual(way[1], [300, 178]);
    // By its handle, back and forth in one go.
    await click(await mid('a')); let n = await steps(); const h = await handle('s'); await move(h); await page.mouse.down(); await move(by(h, 0, 160)); await move(by(h, 0, 80)); await page.mouse.up(); await drawn(); let L = (await lines())[0]; assert.deepEqual([L.way.slice(0, 3), L.way.slice(3), L.through, L.sp, await steps()], [[[300, 240], [300, 258], [430, 258]], way.slice(3), [], port, n + 1], port); await undo(); assert.deepEqual((await lines())[0].way, way);
    // In the field.
    await click(await mid('a')); await page.evaluate(() => { openPanel('props'); }); await page.click('#propTabs [data-tab="arrange"]'); await page.click('#propBody [data-k="h"]'); await page.keyboard.press('Control+a'); await page.keyboard.type('150'); await page.keyboard.press('Tab'); await drawn(); L = (await lines())[0]; assert.deepEqual([L.way.slice(0, 3), L.through], [[[300, 230], [300, 248], [430, 248]], []], port + ', typed'); }
  // Both ends at once.
  await blankPage(['s_rect_basic', 'r', 700, 120, 140, 120], ['s_rect_basic', 'a', 300, 120, 140, 80], ['s_rect_basic', 'b', 300, 480, 140, 80]); await line('a', 's', 'b', 's', { pts: [{ x: 300, y: 178 }, { x: 430, y: 178 }, { x: 430, y: 538 }, { x: 300, y: 538 }] }); await page.evaluate(() => { selectOnly(['r', 'a', 'b'].map(l => N(l).id)); matchSize(); }); await drawn(); const L = (await lines())[0]; assert.deepEqual([L.way, L.through], [[[300, 200], [300, 218], [430, 218], [430, 578], [300, 578], [300, 560]], []]);
  // A rack takes its devices along, and their lines.
  await blankPage(['z_rack', 'rack', 300, 250], ['s_rect_basic', 'pc', 700, 420, 140, 80]); await page.evaluate(() => { const n = makeNode(LIB.find(i => i.id === 'r_server1u') || LIB.find(i => i.kind === 'rackdev'), 300, 300); n.label = 'dev'; addNodes([n]); commit(); const d = N('dev'), y = d.y + d.h / 2, x = d.x + d.w, e = makeEdge({ id: d.id, port: 'e' }, { id: N('pc').id, port: 'w' }); e.route = 'ortho'; e.pts = [{ x: x + 18, y }, { x: x + 18, y: 60 }, { x: 600, y: 60 }, { x: 600, y: N('pc').y + 40 }]; pg().edges.push(e); commit(); selectOnly([N('rack').id]); render(); }); await drawn();
  const beside = () => page.evaluate(() => { const e = pg().edges[0], g = edgeGeom(e).pts, d = N('dev'); return [Math.round(g[0].x - d.x - d.w), Math.round(g[1].x - g[0].x), Math.round(g[1].y - g[0].y), through(e).length, d.w > 250]; }); assert.deepEqual((await beside()).slice(0, 4), [0, 18, 0, 0]);
  const c = await handle('se'); await move(c); await page.mouse.down(); await page.mouse.move(c[0] + 1, c[1] + 1); await drawn(); await move(by(c, 90, 130)); await page.mouse.up(); await drawn(); assert.deepEqual(await beside(), [0, 18, 0, 0, true]); });

test('canvas-10: from a shape to the zone around it, the line ends where it was let go and does not cross its shape', async () => {
  const draw = async (x, side, tx, ty) => { await blankPage(['z_zone', 'Vault', 400, 300, 560, 400], ['s_rect_basic', 'app', x, 300]); await click(await mid('app')); await drag(await arrow(side), await scr(tx, ty)); await page.click('#quick [data-zone]'); await drawn(); const L = (await lines())[0]; assert.deepEqual([L.from, L.to, L.through], ['app', 'Vault', []], `${x} ${side}`); return L.way; };   // the zone from 120, 100 to 680, 500
  for (const x of [250, 400, 530]) { const w = await draw(x, 'e', 655, 303); assert.deepEqual([w.length, w[1]], [2, [680, w[0][1]]], 'straight to the right'); } assert.deepEqual((await draw(400, 's', 300, 470)).slice(-1), [[300, 500]]);
  // Let go on the far side of the shape: around it.
  assert.deepEqual((await draw(400, 'e', 140, 350)).slice(-1), [[120, 350]]);
  // From outside, the line goes around what is in between, too.
  await blankPage(['s_rect_basic', 'app', 80, 300], ['s_rect_basic', 'mid', 260, 300], ['z_zone', 'Vault', 600, 300, 360, 300]); await click(await mid('app')); await drag(await arrow('e'), await scr(600, 340)); await page.click('#quick [data-zone]'); await drawn(); const L = (await lines())[0]; assert.deepEqual([L.to, L.tp, L.through, L.way[L.way.length - 1]], ['Vault', 'auto', [], [420, 300]]); });

test('canvas-11: a copy made by dragging has the locked shapes as well, and the originals stay', async () => {
  const zone = [['z_zone', 'Z', 250, 200, 340, 220], ['s_rect_basic', 'in1', 170, 180, 80, 40], ['s_rect_basic', 'fixed', 330, 180, 80, 40]], all = () => page.evaluate(() => pg().nodes.map(n => [n.label, n.x, n.y, !!n.locked]).sort()), title = async () => scr(110, 100);
  for (const key of ['Control', 'Alt']) { await blankPage(...zone); await page.evaluate(() => { N('fixed').locked = true; commit(); render(); }); const was = await all(), n = await steps(); await page.keyboard.down(key); await drag(await title(), by(await title(), 420, 60)); await page.keyboard.up(key); let now = await all(); assert.equal(await steps(), n + 1);
    assert.deepEqual(now.filter(x => was.some(y => String(x) === String(y))), was, key + ': the originals'); assert.deepEqual(now.filter(x => !was.some(y => String(x) === String(y))), was.map(([l, x, y, k]) => [l, x + 420, y + 60, k]), key + ': the copies'); await undo(); assert.deepEqual(await all(), was);
    // A locked shape alone.
    await page.keyboard.down(key); await drag(await mid('fixed'), by(await mid('fixed'), 0, 260)); await page.keyboard.up(key); now = await all(); assert.deepEqual(now.filter(x => x[0] === 'fixed'), [['fixed', 290, 160, true], ['fixed', 290, 420, true]], key); }
  // Without the key it stays where it is, and so it does in its zone.
  await blankPage(...zone); await page.evaluate(() => { N('fixed').locked = true; commit(); render(); }); await drag(await mid('fixed'), by(await mid('fixed'), 0, 260)); assert.deepEqual((await all()).map(x => x[2]), [90, 160, 160]); await page.keyboard.press('Escape'); await drag(await title(), by(await title(), 100, 60)); assert.deepEqual((await all()).map(x => [x[0], x[2]]), [['Z', 150], ['fixed', 160], ['in1', 220]]); });

test('canvas-12: turning a line around changes its arrow and nothing else', async () => {
  const at = () => page.evaluate(() => { const s = labelRect(pg().edges[0]); return [Math.round(s.x), Math.round(s.y)]; }), ends = () => page.evaluate(() => { const e = pg().edges[0], end = k => { const n = nodeById(e[k].id); return [n.label, e.data[k + 'port'], (n.ifaces || []).find(i => i.id === e.data[k + 'if'])?.name]; }; return Object.fromEntries([end('s'), end('t')].map(([n, ...x]) => [n, x])); });
  // The names written at the ends, with the shape each stands next to.
  const drawnAt = () => page.evaluate(() => [...document.querySelectorAll('#gEdges text')].map(t => { const b = t.getBBox(), c = b.x + b.width / 2; return [t.textContent, Math.abs(c - center(N('a')).x) < Math.abs(c - center(N('b')).x) ? 'a' : 'b']; }).sort());
  await blankPage(['i_compute_server', 'a', 120, 250], ['i_compute_server', 'b', 720, 250]); await page.evaluate(() => { N('a').ifaces = [{ id: 'x1', name: 'eth0', mode: 'access', vlan: '10' }]; N('b').ifaces = [{ id: 'y9', name: 'eth9', mode: 'access', vlan: '10' }]; commit(); });
  await line('a', 'e', 'b', 'w', { label: 'near b', labelPos: .8, data: { sport: 'left', tport: 'right', sif: 'x1', tif: 'y9' } }); const was = [await at(), await ends(), await drawnAt()], net = () => page.evaluate(() => edgeNet(pg().edges[0]).text), vlan = await net(); assert.ok(vlan); assert.ok(was[2].some(([t, n]) => t === 'left' && n === 'a'), JSON.stringify(was[2]));
  // In the tool bar, in the menu of the line and in the inspector.
  const turns = [async () => page.click('#ctxbar [data-cid="rev"]'), async () => { const q = await page.evaluate(() => { const m = pointAt(edgeGeom(pg().edges[0]).pts, .5), s = toScreen(m.x, m.y); return [s.x, s.y]; }); await page.mouse.click(...q, { button: 'right' }); await page.locator('.menu button', { hasText: 'Reverse direction' }).click(); }, async () => { await page.evaluate(() => { openPanel('props'); propTab.edge = 'style'; renderProps(); }); await page.click('#propBody [data-act="reverse"]'); }];
  for (const [i, turn] of turns.entries()) { await pickLine(); const n = await steps(), from = (await lines())[0].from; await turn(); await drawn(); assert.deepEqual([(await lines())[0].from === from, await steps()], [false, n + 1], 'turned ' + i); assert.deepEqual([await at(), await ends(), await drawnAt()], was, 'way ' + i); assert.equal(await net(), vlan); }
  // One name only, and a line that was led around a shape or pulled by hand: the same way as before.
  await blankPage(['s_rect_basic', 'a', 80, 145], ['s_rect_basic', 'mid', 330, 145], ['s_rect_basic', 'b', 580, 300]); await line('a', 'e', 'b', 's', { data: { sport: 'only' }, pts: [{ x: 200, y: 400 }] }); let way = (await lines())[0].way; await pickLine(); await page.click('#ctxbar [data-cid="rev"]'); await drawn(); assert.deepEqual([(await lines())[0].way.reverse(), await page.evaluate(() => { const d = pg().edges[0].data; return ['sport' in d, d.tport]; })], [way, [false, 'only']]);
  await blankPage(['s_rect_basic', 'a', 80, 145], ['s_rect_basic', 'mid', 330, 145], ['s_rect_basic', 'b', 580, 145]); await click(await mid('a')); await drag(await arrow('e'), await mid('b')); way = (await lines())[0].way; await page.click('#ctxbar [data-cid="rev"]'); await drawn(); const L = (await lines())[0]; assert.deepEqual([L.from, L.way.reverse(), L.auto], ['b', way, true]);
  // One of several cables between the same two switches keeps its lane. It used to land on another one.
  await blankPage(['s_sw24_ports', 'A', 300, 145], ['s_sw24_ports', 'B', 1000, 205]); await page.evaluate(() => { for (let i = 1; i < 6; i++) { const e = makeEdge({ id: N('A').id, port: 'p' + 2 * i }, { id: N('B').id, port: 'p' + (2 * i + 1) }); e.route = 'ortho'; pg().edges.push(e); } commit(); render(); }); const ways = async () => (await lines()).map(l => (l.from === 'A' ? l.way : l.way.reverse()).join(' ')), all = await ways(); assert.equal(new Set(all).size, 5); await pickLine(1); await page.click('#ctxbar [data-cid="rev"]'); await drawn(); assert.equal((await lines())[1].from, 'B'); assert.deepEqual(await ways(), all); });

test('canvas-13: the tool bar starts below the page path, however many lines that has', () => inWindow(390, 844, async p => {
  await p.evaluate(() => { openDoc(newDoc()); for (const name of ['Building A - main distribution frame', 'Second floor switch cabinet 2-14']) { newPageIn(pg()); pg().name = name; } switchPage(doc.active); const n = makeNode(LIB.find(i => i.id === 'i_net_switch'), 0, 0); n.label = 'sw'; addNodes([n]); commit(); }); await drawn(p); await p.evaluate(() => { fit(); selectOnly([pg().nodes[0].id]); });
  const box = s => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; }, s); await p.waitForFunction(() => !document.querySelector('#ctxbar').hidden); await drawn(p);
  const below = async m => { const a = await box('#crumbs'), b = await box('#ctxbar'); assert.ok(b.top >= a.bottom + 4 && b.top < a.bottom + 14, `${m}: path to ${a.bottom}, bar from ${b.top}`); return a.height; }; const tall = await below('two lines'); assert.ok(tall > 50, 'more than one line');
  // In a wide window it is one line again and the bar moves up. Coming back from another page makes no difference.
  await resize(p, 1200, 844); await drawn(p); assert.ok(await below('one line') < tall); await resize(p, 390, 844); await drawn(p); await below('two lines again'); }));

onPhone('canvas-14: a double tap on the name of a zone opens it, also where a handle has come up', async (p, { tap }) => {
  // The name of a zone stands at its upper left corner, that of a lane along its left side.
  for (const [id, y] of [['zone', 0], ['swimlane', .5]]) { await p.evaluate(type => { openDoc(newDoc()); const z = makeNode(LIB.find(i => i.kind === 'container' && i.type === type), 0, 0); Object.assign(z, { x: 0, y: 0, w: 1400, h: 900, label: 'Guest' }); addNodes([z]); commit(); }, id); await drawn(p); await drawn(p); await p.evaluate(() => { fit(); selectOnly([]); }); await drawn(p);
    const q = await p.evaluate(y => { const n = pg().nodes[0], q = toScreen(n.x, n.y + y * n.h); return [q.x + 4, q.y + 4]; }, y), n = await p.evaluate(() => hist.undo.length); assert.equal(await twice(() => tap(q), async () => assert.equal(await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('[data-h]'), q), true, 'a handle is there now'), p), true, id); await p.keyboard.press('Escape'); assert.equal(await p.evaluate(() => hist.undo.length), n); } });
test('canvas-14: a double click on the end of a line edits its text, and the handles still work', async () => {
  await blankPage(['s_rect_basic', 'a', 80, 145], ['s_rect_basic', 'b', 580, 145]); await line('a', 'e', 'b', 'w'); const end = await scr((await lines())[0].way[1][0] - 3, 145); assert.equal(await twice(() => page.mouse.click(...end), async () => assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y).dataset.h, end), 'et')), true); await page.keyboard.type('x'); await page.keyboard.press('Enter'); assert.equal((await lines())[0].label, 'x');
  await rested(); await drag(await handle('et'), await scr(400, 400)); assert.equal((await lines())[0].to, '400,400'); });

const crit = () => page.evaluate(() => [N('srv').x, N('srv').data.crit || '', N('srv').type]), active = () => page.evaluate(() => { const a = document.activeElement; return a === svg ? 'canvas' : a.dataset.k || a.id || a.tagName; });
const nudged = () => page.waitForFunction(() => !nudge.t).then(() => drawn());
// Choosing with the mouse: the list opens under the pointer (its entries belong to the browser, no script can click them).
const choose = async (sel, v) => { await page.click(sel); assert.ok(await page.evaluate(s => document.activeElement === document.querySelector(s), sel)); await page.keyboard.press('Escape'); await page.click(sel); await page.selectOption(sel, v); await page.waitForFunction(() => document.activeElement === svg); await drawn(); };
test('panel-2: after a choice in a list the arrow keys, Delete and undo are for the drawing again', async () => {
  await blankPage(['i_compute_server', 'srv', 300, 200], ['s_rect_basic', 'box', 600, 200]); await click(await mid('srv')); await page.click('#propTabs [data-tab="data"]'); const [x] = await crit(), F = '#propBody [data-k="data.crit"]'; await choose(F, 'high');
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft'); await nudged(); assert.deepEqual(await crit(), [x - 3, 'high', 'server']); await page.keyboard.press('Control+z'); await drawn(); assert.deepEqual(await crit(), [x, 'high', 'server']); await page.keyboard.press('Control+z'); await drawn(); assert.deepEqual(await crit(), [x, '', 'server']);
  // The shape of a box, then a key that would choose another one, and Delete.
  await click(await mid('box')); await page.click('#propTabs [data-tab="style"]'); await choose('#propBody select[data-k="type"]', 'rounded'); await page.keyboard.press('ArrowRight'); await nudged(); assert.deepEqual(await page.evaluate(() => [N('box').type, N('box').x]), ['rounded', 531]); await page.keyboard.press('Delete'); await drawn(); assert.deepEqual(await names(), ['srv']); });

test('panel-2: who works with the keyboard stays in the field, and undo and Delete work there', async () => {
  await blankPage(['i_compute_server', 'srv', 300, 200]); await click(await mid('srv')); await page.click('#propTabs [data-tab="data"]'); const [x] = await crit(), n = await steps(); await page.keyboard.press('Tab'); await page.focus('#propBody [data-k="data.crit"]');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await drawn(); assert.deepEqual([await crit(), await active()], [[x, 'medium', 'server'], 'data.crit']); await page.keyboard.press('Control+z'); await drawn(); assert.deepEqual([(await crit())[1], await active(), await page.inputValue('#propBody [data-k="data.crit"]')], ['low', 'data.crit', 'low']); await page.keyboard.press('Control+Shift+z'); await drawn(); assert.equal((await crit())[1], 'medium');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await drawn(); assert.deepEqual([(await crit())[1], await steps()], ['', n]);
  // Tick boxes, sliders and colours: undo, Delete and names go to the drawing; a slider keeps its arrow keys, a text field all keys.
  const tick = '#propBody [data-k="data.show"]'; await page.focus(tick); await page.keyboard.press('Space'); await drawn(); assert.deepEqual([await page.isChecked(tick), await active()], [true, 'data.show']); await page.keyboard.press('Control+z'); await drawn(); assert.equal(await page.isChecked(tick), false);
  await blankPage(['s_rect_basic', 'box', 300, 200]); await click(await mid('box')); await page.click('#propTabs [data-tab="style"]'); const slide = '#propBody [data-k="style.opacity"]', op = () => page.evaluate(() => N('box')?.style.opacity ?? 1); await page.focus(slide); await page.keyboard.press('Home'); await drawn(); const low = await op(); assert.ok(low < .3); await page.keyboard.press('ArrowRight'); await drawn(); assert.ok(await op() > low); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await drawn(); assert.equal(await op(), 1);
  await page.click('#propTabs [data-tab="data"]'); const name = '#propBody [data-k="data.owner"]'; await page.click(name); await page.keyboard.type('Ops'); await page.keyboard.press('Backspace'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Delete'); assert.equal(await page.inputValue(name), 'O'); assert.deepEqual(await names(), ['box']);
  await page.click('#propTabs [data-tab="style"]'); await page.focus(slide); await page.keyboard.press('Delete'); await drawn(); assert.deepEqual(await names(), []); });

test('panel-2: a tick box, a colour and a click on the canvas give the keyboard back', async () => {
  await blankPage(['i_compute_server', 'srv', 300, 200], ['s_rect_basic', 'box', 600, 200]); await click(await mid('srv')); await page.click('#propTabs [data-tab="data"]'); const tick = '#propBody [data-k="data.show"]'; await page.click(tick); await page.waitForFunction(() => document.activeElement === svg); assert.equal(await page.isChecked(tick), true); await page.keyboard.press('Control+z'); await drawn(); assert.equal(await page.isChecked(tick), false);
  // A colour field: its picker belongs to the browser, so the choice comes as the events it sends.
  await click(await mid('box')); await page.click('#propTabs [data-tab="style"]'); const colour = '#propBody input[type="color"][data-k="style.fill"]', was = await page.evaluate(() => N('box').style.fill); await page.$eval(colour, e => { e.focus(); e.value = '#123456'; for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); }); await drawn(); assert.equal(await page.evaluate(() => N('box').style.fill), '#123456');
  await page.keyboard.press('ArrowRight'); await nudged(); assert.equal(await page.evaluate(() => N('box').x), 531); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await drawn(); assert.deepEqual(await page.evaluate(() => [N('box').x, N('box').style.fill]), [530, was]);
  // Every kind of control loses the keyboard at once when the selected shape is pressed, before the button comes up; what was typed counts.
  for (const [tab, f] of [['style', '#propBody [data-k="style.opacity"]'], ['style', '#propBody select[data-k="type"]'], ['style', colour], ['data', '#propBody [data-k="data.owner"]']]) { await page.click(`#propTabs [data-tab="${tab}"]`); await page.focus(f); if (tab === 'data') await page.keyboard.type('Ops'); await move(await mid('box')); await rested(); await page.mouse.down(); assert.equal(await active(), 'canvas', f); await page.mouse.up(); await drawn(); } assert.equal(await page.evaluate(() => N('box').data.owner), 'Ops');
  await page.keyboard.press('ArrowDown'); await nudged(); assert.equal(await page.evaluate(() => N('box').type), 'rect'); });

test('documents-15: a connector drawn with an older version gets a real arrow tip when the file is opened', async () => {
  assert.deepEqual(await page.evaluate(() => { const d = newDoc(), p = d.pages[0], add = (id, x) => { const n = makeNode(LIB.find(i => i.id === id), x, 0); p.nodes.push(n); return n; }, a = add('s_rect_basic', 0), b = add('s_rect_basic', 300), c = add('i_net_switch', 600), e = add('i_compute_server', 900);
    const link = (s, t, st) => { const x = makeEdge({ id: s.id, port: 'e' }, t.id ? { id: t.id, port: 'w' } : t); Object.assign(x.style, st); p.edges.push(x); }; link(a, b, { end: 'auto' }); link(c, e, { end: 'auto', start: 'auto' }); link(c, a, { end: 'auto' }); link(a, { x: 0, y: 300 }, { end: 'auto' }); link(a, b, { end: 'diamond', start: 'circle' });
    document.querySelectorAll('.toast').forEach(t => t.remove()); openDoc(JSON.parse(JSON.stringify(d))); const tips = l => l.map(x => [x.style.start, x.style.end]); return [tips(pg().edges), _lastSanitized]; }), [[['none', 'arrow'], ['none', 'none'], ['none', 'arrow'], ['none', 'arrow'], ['circle', 'diamond']], 0]); });
