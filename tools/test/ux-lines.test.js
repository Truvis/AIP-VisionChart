// Lines drawn, moved and pulled by hand, with the real mouse and keyboard.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { launch, openApp } = require('./lib');
let browser, app, page; before(async () => { browser = await launch(); app = await openApp(browser); page = app.page; await page.evaluate(() => {
  // Is point q on the line pts?
  window.liesOn = (pts, q) => { for (let i = 1; i < pts.length; i++) if (segDist(q, pts[i - 1], pts[i]) < .6) return true; return false; };
  // Labels of the shapes a line runs through, its own two included.
  window.through = e => { const g = edgeGeom(e).pts; return pg().nodes.filter(n => n.kind !== 'container' && shapesHit(g, [{ x: n.x + 2, y: n.y + 2, w: n.w - 4, h: n.h - 4 }])).map(n => n.label); }; }); });
after(async () => { try { await app.close(); } finally { await browser.close(); } });
const drawn = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
// An empty page at 100 %. Opening a document fits it into view in a later frame, so the view is set once that is over.
const blankPage = async (...items) => { await page.evaluate(() => { blank(); setTool('select'); }); await drawn(); await drawn();
  await page.evaluate(items => { for (const [id, label, x, y, w, h] of items) { const n = insertItem(LIB.find(i => i.id === id), x, y); n.label = label; if (w) Object.assign(n, { x: x - w / 2, y: y - h / 2, w, h }); } commit(); selectOnly([]); hist.undo.length = 0; pg().view = { x: 80, y: 60, z: 1 }; requestRender(); }, items); await drawn(); };
const line = (a, ap, b, bp, o = {}) => page.evaluate(([a, ap, b, bp, o]) => { const id = l => pg().nodes.find(n => n.label === l).id, e = makeEdge({ id: id(a), port: ap }, { id: id(b), port: bp }, { label: o.label || '' }); Object.assign(e, o); pg().edges.push(e); commit(); render(); return e.id; }, [a, ap, b, bp, o]);
const scr = (x, y) => page.evaluate(([x, y]) => { const q = toScreen(x, y); return [q.x, q.y]; }, [x, y]);
const mid = l => page.evaluate(l => { const c = center(pg().nodes.find(n => n.label === l)), q = toScreen(c.x, c.y); return [q.x, q.y]; }, l);
const move = async ([x, y], steps = 6) => { await page.mouse.move(x, y, { steps }); await drawn(); };
const drag = async (from, to) => { await move(from); await page.mouse.down(); await move([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]); await move(to); await page.mouse.up(); await drawn(); };
const arrow = side => page.evaluate(s => { const g = document.querySelector(`#gOverlay [data-port="${s}"]`); if (!g) return null; const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, side);
const lines = () => page.evaluate(() => { const L = id => pg().nodes.find(n => n.id === id)?.label ?? null; return pg().edges.map(e => ({ from: L(e.s.id), sp: e.s.port, to: L(e.t.id), tp: e.t.port, pts: e.pts, auto: e.auto != null, pos: e.labelPos, end: e.style.end, way: edgeGeom(e).pts.map(q => [Math.round(q.x), Math.round(q.y)]), through: through(e) })); });
const steps = () => page.evaluate(() => hist.undo.length);
const select = async f => { await page.evaluate(f => { selectOnly((0, eval)(f)(pg())); }, `(${f})`); await drawn(); };
const undo = async () => { await page.evaluate(() => svg.focus()); await page.keyboard.press('Control+z'); await drawn(); };

test('21: several lines from the same shape: its arrows stay, and win over the line drawn before', async () => {
  await blankPage(['i_net_switch', 'sw', 280, 350], ['i_compute_laptop', 'laptop', 80, 510], ['i_compute_server', 'srv', 270, 530]);
  await page.mouse.click(...await mid('sw')); await drawn(); const a = await arrow('s'); await drag(a, await mid('laptop')); assert.deepEqual((await lines()).map(l => [l.from, l.to]), [['sw', 'laptop']]);
  // The pointer is at the laptop now and comes back over the empty canvas. The new line is selected and runs under the arrow.
  await drag(a, await mid('srv')); assert.deepEqual((await lines()).map(l => [l.from, l.to]), [['sw', 'laptop'], ['sw', 'srv']]); assert.equal((await lines())[0].pts.length > 0 && !(await lines())[0].auto, false, 'the first line got a bend');
  // From a shape that is only hovered: slowly from the shape to its arrow, over a selected line that leaves there.
  await blankPage(['i_net_switch', 'sw', 280, 350], ['i_compute_laptop', 'laptop', 80, 510], ['i_compute_server', 'top', 80, 60]); await page.evaluate(() => { drawnLine(makeEdge({ id: pg().nodes[0].id, port: 's' }, { id: pg().nodes[2].id, port: 'auto' })); commit(); }); await select('p => [p.edges[0].id]'); const c = await mid('sw'); await move(c); const b = await arrow('s'); assert.ok(b, 'no arrows on the hovered shape');
  for (let y = c[1]; y < b[1]; y += 3) { await page.mouse.move(b[0], y); await drawn(); } assert.deepEqual(await arrow('s'), b, 'the arrows went away before the pointer reached them'); await drag(b, await mid('laptop')); assert.deepEqual((await lines()).map(l => l.to), ['top', 'laptop']);
  // Far away from the shape they are gone.
  await select('() => []'); await move(await mid('sw')); await move(await scr(500, 100)); assert.equal(await arrow('s'), null); });

test('22: a line drawn by hand goes around the shapes in its way, whichever way it is drawn', async () => {
  const shapes = [['i_net_switch', 'sw', 280, 150], ['i_compute_server', 'tv', 290, 330], ['i_compute_laptop', 'laptop', 80, 320]], one = async (what, n) => { const L = await lines(); assert.equal(L.length, 1, what); assert.deepEqual([L[0].from, L[0].through], ['sw', []], what); assert.ok(L[0].auto && L[0].pts.length, what + ': bends of the router'); if (n != null) assert.equal(await steps(), n + 1, what + ' is one step'); };
  await blankPage(...shapes); await page.evaluate(() => { const e = makeEdge({ id: pg().nodes[0].id, port: 's' }, { id: pg().nodes[2].id, port: 'auto' }); pg().edges = [e]; }); assert.deepEqual((await lines())[0].through, ['tv'], 'without help it would run through the one in between');
  await blankPage(...shapes); let n = await steps(); await page.mouse.click(...await mid('sw')); await drawn(); await drag(await arrow('s'), await mid('laptop')); await one('arrow', n); await undo(); assert.equal((await lines()).length, 0);
  // connect tool, from the lower edge of the switch
  await page.keyboard.press('Escape'); await page.keyboard.press('c'); await drawn(); const c = await mid('sw'); n = await steps(); await drag([c[0], c[1] + 28], await mid('laptop')); await one('connect tool', n); await undo(); await page.keyboard.press('Escape');
  // dropped on empty space: the new shape gets a line that avoids the others
  await page.evaluate(() => { const l = pg().nodes.find(n => n.label === 'laptop'); pg().nodes.splice(pg().nodes.indexOf(l), 1); commit(); render(); }); await page.mouse.click(...await mid('sw')); await drawn(); await drag(await arrow('s'), await scr(80, 320)); await page.waitForSelector('#quick'); n = await steps(); await page.click('#quick [data-id="i_compute_laptop"]'); await drawn(); await one('drop on empty space', n);
  // "Connect…" in the inspector: from a numbered port, which stays
  await blankPage(['s_pp24_ports', 'panel', 280, 150], ['i_compute_server', 'tv', 230, 330], ['i_compute_laptop', 'laptop', 60, 320]); const has = await page.evaluate(() => { const n = pg().nodes[0], L = portLayout(n); if (!L) return false; openPortConnect(n, L.ports[0].id); return true; }); assert.ok(has, 'the panel has ports');
  await page.selectOption('#pcTo', { label: 'laptop' }); await page.click('#pcGo'); await drawn(); const L = await lines(); assert.deepEqual([L.length, L[0].to, L[0].sp, L[0].through.filter(x => x === 'tv')], [1, 'laptop', 'p1', []]); });

test('22: bends set by hand are left alone, and so are lines that are not drawn by hand', async () => {
  await blankPage(['s_rect_basic', 'a', 80, 100], ['s_rect_basic', 'mid', 330, 100], ['s_rect_basic', 'b', 580, 100], ['s_rect_basic', 'c', 330, 300]);
  await line('a', 'e', 'b', 'w', { pts: [{ x: 330, y: 100 }] }); const before = JSON.stringify((await lines())[0].pts); await page.mouse.click(...await mid('c')); await drawn(); await drag(await arrow('n'), await mid('b')); assert.equal(JSON.stringify((await lines())[0].pts), before);
  // A copy is a copy: a line that runs through a shape on purpose does not change when it is pasted.
  await page.evaluate(() => { pg().edges = []; commit(); }); await line('a', 'e', 'b', 'w'); await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await page.keyboard.press('Control+d'); await drawn(); assert.deepEqual((await lines()).map(l => l.pts.length), [0, 0]); });

test('22: on a page with a thousand shapes, too, and without a wait', async () => {
  await blankPage(); const r = await page.evaluate(() => { const p = pg(), it = LIB.find(i => i.id === 'i_net_switch'); for (let i = 0; i < 1000; i++) { const n = makeNode(it, (i % 32) * 140 + i * 37 % 50, Math.floor(i / 32) * 150 + i * 53 % 40); n.label = 'h' + i; p.nodes.push(n); } commit(); render();
    const e = drawnLine(makeEdge({ id: p.nodes[3].id, port: 's' }, { id: p.nodes[99].id, port: 'auto' })); const plain = through({ ...e, pts: [] }).length, t = performance.now(); commit(); return { plain, now: through(e), bends: e.pts.length, ms: performance.now() - t }; }); assert.ok(r.plain > 0 && r.bends > 0, JSON.stringify(r)); assert.deepEqual(r.now, []); assert.ok(r.ms < 1500, r.ms + ' ms'); });

test('23: after a move, a line that would run back through its own shape leaves from the nearest side', async () => {
  const shapes = [['i_net_switch', 'sw', 280, 350], ['i_compute_laptop', 'laptop', 80, 510]];
  await blankPage(...shapes); await line('sw', 's', 'laptop', 'auto'); let n = await steps(); await drag(await mid('laptop'), await scr(500, 290)); let L = (await lines())[0]; assert.deepEqual([L.sp, L.through], ['e', []]); assert.equal(await steps(), n + 1, 'one step'); await undo(); assert.equal((await lines())[0].sp, 's');
  // a move that does no harm changes nothing
  await drag(await mid('laptop'), await scr(200, 560)); assert.equal((await lines())[0].sp, 's');
  // with the arrow keys and in the X field as well
  await page.evaluate(() => { const l = pg().nodes.find(n => n.label === 'laptop'); l.x = 400; l.y = 290; commit(); }); L = (await lines())[0]; assert.deepEqual([L.sp !== 's', L.through], [true, []]);
  // straight lines, and the end at the other shape
  await blankPage(...shapes); await line('laptop', 'auto', 'sw', 's', { route: 'straight' }); await drag(await mid('laptop'), await scr(300, 100)); L = (await lines())[0]; assert.deepEqual([L.tp, L.through], ['n', []]); });

test('23: ports, terminals, bends set by hand and lines led around on purpose keep their side', async () => {
  await blankPage(['s_pp24_ports', 'panel', 280, 350], ['i_compute_laptop', 'laptop', 80, 510]); const port = await page.evaluate(() => { const L = portLayout(pg().nodes[0]); return (L.ports.find(p => p.dir > 0) || L.ports[0]).id; }); await line('panel', port, 'laptop', 'auto'); await drag(await mid('laptop'), await scr(300, 120)); assert.equal((await lines())[0].sp, port);
  await blankPage(['s_npn_circuit', 't1', 280, 350], ['s_rect_basic', 'load', 280, 520]); await line('t1', 's', 'load', 'n'); await drag(await mid('load'), await scr(280, 100)); const t = (await lines())[0]; assert.equal(t.sp, 's', 'the emitter stays the emitter');
  await blankPage(['s_rect_basic', 'a', 280, 350], ['s_rect_basic', 'b', 80, 510]); await line('a', 's', 'b', 'e', { pts: [{ x: 280, y: 440 }, { x: 200, y: 440 }] }); await drag(await mid('b'), await scr(560, 200)); assert.equal((await lines())[0].sp, 's');
  // drawn from the lower arrow to a shape above: the line goes around its own shape, and stays there when the other one is moved a little
  await blankPage(['s_rect_basic', 'a', 280, 350], ['s_rect_basic', 'b', 300, 120]); await page.mouse.click(...await mid('a')); await drawn(); await drag(await arrow('s'), await mid('b')); let L = (await lines())[0]; assert.deepEqual([L.sp, L.auto, L.through], ['s', true, []]); await page.keyboard.press('Escape'); await drag(await mid('b'), await scr(340, 120)); L = (await lines())[0]; assert.deepEqual([L.sp, L.through], ['s', []]); });

// The handles of the selected line, in the coordinates of the page.
const handles = () => page.evaluate(() => { const e = selEdges()[0], g = edgeGeom(e).pts; return [...document.querySelectorAll('#gOverlay [data-h]')].map(h => { const r = h.getBoundingClientRect(), q = toWorld(r.x + r.width / 2, r.y + r.height / 2); return { h: h.dataset.h, i: +h.dataset.idx, x: Math.round(q.x), y: Math.round(q.y), on: liesOn(g, q) }; }); });
const pull = async (i, dx, dy) => { const h = (await handles()).find(h => h.h === 'wm' && h.i === i), a = await scr(h.x, h.y); await drag(a, [a[0] + dx, a[1] + dy]); assert.ok((await handles()).every(h => h.on), 'a handle beside the line'); };
test('24: an elbow line is pulled piece by piece, and every handle lies on it', async () => {
  await blankPage(['s_diamond_basic', 'a', 376, 380], ['s_rect_basic', 'b', 660, 200]); await line('a', 'e', 'b', 's'); await select('p => [p.edges[0].id]'); const start = (await lines())[0].way; assert.equal(start.length, 3); const [x0, y0] = start[0], [x1, y1] = start[2];
  assert.deepEqual((await handles()).filter(h => h.h === 'wm').map(h => [h.i, h.on]), [[0, true], [1, true]]);
  // the upright piece ends at the box: it gets a corner near it
  const n = await steps(); await pull(1, -100, 0); assert.deepEqual((await lines())[0].way, [[x0, y0], [560, y0], [560, y1 + 18], [x1, y1 + 18], [x1, y1]]); assert.equal(await steps(), n + 1, 'one step');
  await pull(1, -40, 0); assert.deepEqual((await lines())[0].way.slice(1, 3).map(q => q[0]), [520, 520]);
  // the piece at the diamond: a corner near the diamond, the upright piece gets longer, nothing else moves
  await pull(0, 0, 75); assert.deepEqual((await lines())[0].way, [[x0, y0], [x0 + 18, y0], [x0 + 18, 460], [520, 460], [520, y1 + 18], [x1, y1 + 18], [x1, y1]]);
  // pulled along its own direction, a piece stays
  const same = JSON.stringify((await lines())[0].pts); await pull(3, 0, 60); assert.equal(JSON.stringify((await lines())[0].pts), same);
  // back in line with the piece after its neighbour (a little off, it jumps there): the corners go
  await pull(2, 0, y0 - 460 + 4); assert.deepEqual((await lines())[0].way, [[x0, y0], [520, y0], [520, y1 + 18], [x1, y1 + 18], [x1, y1]]);
  await pull(1, 137, 0); assert.deepEqual([(await lines())[0].way, (await lines())[0].pts], [start, []], 'the plain line again'); await undo(); assert.equal((await lines())[0].way.length, 5); });

test('24: the line itself can be pulled, also when the router made its bends, and it stops in front of its shapes', async () => {
  await blankPage(['s_rect_basic', 'a', 80, 100], ['s_rect_basic', 'mid', 330, 100], ['s_rect_basic', 'b', 580, 100]); await page.mouse.click(...await mid('a')); await drawn(); await drag(await arrow('e'), await mid('b')); let L = (await lines())[0]; assert.ok(L.auto && L.pts.length); const lane = L.way.findIndex((q, i) => i && q[1] === L.way[i - 1][1] && q[1] !== L.way[0][1]), side = L.way[lane][1] > L.way[0][1] ? 1 : -1;
  // press on the line, not on a handle
  await page.keyboard.press('Escape'); const a = await scr(330 + 37, L.way[lane][1]); await drag(a, [a[0] + 20, a[1] + 40 * side]); const M = (await lines())[0], by = (M.way[lane][1] - L.way[lane][1]) * side; assert.equal(M.auto, false); assert.ok(by >= 35 && by <= 45, JSON.stringify([L.way, M.way])); assert.deepEqual(M.way.map(q => q[1] === M.way[lane][1] ? L.way[lane][1] : q[1]), L.way.map(q => q[1]), 'only this piece moved');
  // a click changes nothing
  const n = await steps(); await page.keyboard.press('Escape'); await page.mouse.click(...await scr(330 + 37, M.way[lane][1])); await drawn(); assert.equal(await steps(), n); assert.equal(await page.evaluate(() => selEdges().length), 1);
  // the piece next to the one that enters b cannot go behind b
  await blankPage(['s_rect_basic', 'a', 80, 100], ['s_rect_basic', 'b', 400, 300]); await line('a', 'e', 'b', 'w'); await select('p => [p.edges[0].id]'); await pull(1, 400, 0); L = (await lines())[0]; assert.deepEqual([L.through, L.way.length], [[], 4]); });

test('24: a corner beside a shape goes along when the shape moves; the piece that was placed stays', async () => {
  await blankPage(['s_rect_basic', 'a', 300, 100], ['s_rect_basic', 'b', 300, 400]); await line('a', 's', 'b', 'n'); await select('p => [p.edges[0].id]'); await pull(0, 120, 0); const x = (await lines())[0].way[2][0]; assert.equal((await lines())[0].way.length, 6);
  await page.keyboard.press('Escape'); await drag(await mid('a'), await scr(280, 160)); let L = (await lines())[0]; assert.deepEqual(L.through, []); assert.equal(L.way.length, 6); assert.equal(L.way[2][0], x); assert.equal(L.way[1][1] - L.way[0][1], 18);
  await page.keyboard.press('Shift+ArrowDown'); await page.waitForFunction(() => !nudge.t); L = (await lines())[0]; assert.deepEqual([L.through, L.way[1][1] - L.way[0][1], L.way[2][0]], [[], 18, x]); });

test('24: without a mouse: the arrow keys move the longest piece of the selected line', async () => {
  await blankPage(['s_rect_basic', 'a', 80, 100], ['s_rect_basic', 'b', 500, 300]); await line('a', 'e', 'b', 'w'); await select('p => [p.edges[0].id]'); await page.evaluate(() => svg.focus()); const x = (await lines())[0].way[1][0], n = await steps();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight'); await page.keyboard.press('ArrowLeft'); await page.waitForFunction(() => !nudge.t); assert.equal((await lines())[0].way[1][0], x + 59); assert.equal(await steps(), n + 1, 'one step'); await undo(); assert.equal((await lines())[0].way[1][0], x); });

test('24: straight and curved lines bend where they are pulled, as before', async () => {
  for (const route of ['straight', 'curved']) { await blankPage(['s_rect_basic', 'a', 80, 100], ['s_rect_basic', 'b', 500, 300]); await line('a', 'auto', 'b', 'auto', { route }); await select('p => [p.edges[0].id]'); const h = (await handles()).find(h => h.h === 'wm'), a = await scr(h.x, h.y); await drag(a, await scr(300, 60)); assert.deepEqual((await lines())[0].pts, [{ x: 300, y: 60 }], route);
    const p = await scr(300, 60); await page.mouse.dblclick(...p); await drawn(); assert.deepEqual((await lines())[0].pts, [], route + ': a double click takes the bend out'); } });

const text = () => page.evaluate(() => { const s = labelRect(pg().edges[0]), q = toScreen(s.x + s.w / 2, s.y + s.h / 2); return [q.x, q.y]; });
test('25: the text on a line is dragged along the line and does not bend it', async () => {
  for (const route of ['ortho', 'straight', 'curved']) { await blankPage(['s_rect_basic', 'a', 80, 100], ['s_diamond_basic', 'b', 560, 380]); await line('a', 'e', 'b', 'n', { route, label: 'new order' }); const way = JSON.stringify((await lines())[0].way), n = await steps(), t0 = await text(), goal = await page.evaluate(() => { const q = pointAt(edgeGeom(pg().edges[0]).pts, .8), s = toScreen(q.x, q.y); return [s.x, s.y]; });
    // first with the line not selected, by a corner of the text; then selected, by its middle, where a handle would be
    await drag([t0[0] - 12, t0[1] + 4], [goal[0] - 12, goal[1] + 4]); let L = (await lines())[0]; assert.ok(Math.abs(L.pos - .8) < .02, route + ' ' + L.pos); assert.equal(JSON.stringify(L.way), way, route); assert.equal(await steps(), n + 1); assert.equal(await page.evaluate(() => selEdges().length), 1);
    await drag(await text(), t0); L = (await lines())[0]; assert.equal(L.pos, .5, route + ': near the middle it stops exactly there'); assert.deepEqual([JSON.stringify(L.way), L.pts], [way, []], route); }
  // what the user chose stays when other text is placed, and a click still only selects, a double click edits
  await undo(); const pos = (await lines())[0].pos; await page.evaluate(() => { placeLabels(pg()); }); assert.equal((await lines())[0].pos, pos); const n = await steps(); await page.keyboard.press('Escape'); await page.mouse.click(...await text()); await drawn(); assert.equal(await steps(), n); await page.keyboard.press('Escape');
  await page.mouse.dblclick(...await text()); await page.waitForSelector('#editor:not([hidden])'); await page.keyboard.press('Escape'); });

const slider = s => page.evaluate(s => { const e = document.querySelector(s); return e ? +e.value : null; }, s);
test('32: opacity fades the selected line, on the canvas, in the export and together with shapes', async () => {
  await blankPage(['i_net_switch', 'sw', 150, 150], ['i_compute_server', 'srv', 500, 330], ['z_zone', 'Zone', 600, 120]); await line('sw', 'e', 'srv', 'w', { label: 'beacon' }); await page.evaluate(() => { propTab.edge = propTab.node = 'style'; });
  const shown = () => page.evaluate(() => { const e = pg().edges[0], svg = sceneParts(pg(), true).edges; return [document.querySelector(`#gEdges [data-eid="${e.id}"]`).getAttribute('opacity'), (svg.match(/^<g opacity="([^"]*)"/) || [])[1] || null, pg().nodes.map(n => n.style.opacity ?? 1)]; }); const pick = async (sel, v) => { await page.$eval(sel, (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v); await drawn(); };
  // the line alone: 100 % while nothing was set
  await select('p => [p.edges[0].id]'); assert.equal(await slider('#propBody [data-k="style.opacity"]'), 1); assert.equal(await slider('#propBody [data-k="labelPos"]'), .5); await pick('#propBody [data-k="style.opacity"]', '.4'); assert.deepEqual(await shown(), ['0.4', '0.4', [1, 1, 1]]); await undo(); assert.deepEqual((await shown())[0], null);
  // shapes, a zone and the line: one slider in the toolbar for all, one step
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await drawn(); const n = await steps(); await page.click('#ctxbar [data-cid="line"]'); await drawn(); assert.equal(await slider('#ctxPop [data-range]'), 1); await page.focus('#ctxPop [data-range]'); await page.keyboard.press('Home'); await drawn(); assert.deepEqual(await shown(), ['0.1', '0.1', [.1, .1, .1]]); assert.equal(await steps(), n + 1);
  assert.equal(await slider('#propBody [data-k="style.opacity"]'), .1, 'the panel shows the same value');
  // the slider stays in the hand: more keys, and a drag with the mouse, as one step
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowRight'); await drawn(); } assert.deepEqual((await shown())[0], '0.3'); const m = await steps(), r = await page.$eval('#ctxPop [data-range]', e => { const b = e.getBoundingClientRect(); return [b.x, b.y + b.height / 2, b.width]; }); await drag([r[0] + r[2] * .25, r[1]], [r[0] + r[2] * .7, r[1]]); const [now, , all] = await shown(); assert.ok(+now > .6 && +now < .85, now); assert.deepEqual(all, [+now, +now, +now]); assert.equal(await steps(), m + 1); });

test('54: shapes and lines selected together: the settings of the lines are there, and only they change', async () => {
  await blankPage(['i_net_switch', 'sw', 150, 150], ['s_rect_basic', 'box', 500, 330]); await line('sw', 'e', 'box', 'w'); await line('sw', 's', 'box', 's', { route: 'straight' }); await page.evaluate(() => { propTab.node = 'style'; }); await page.keyboard.press('Escape'); await page.keyboard.press('Control+a'); await drawn();
  assert.match(await page.textContent('#propTitle'), /2 shapes \+ 2 connectors/); const styles = () => page.evaluate(() => [pg().edges.map(e => [e.style.stroke, e.style.sw, e.style.dash, e.style.start, e.style.end]), pg().nodes.map(n => JSON.stringify(n.style))]); const [, shapes] = await styles();
  assert.equal(await slider('#propBody [data-s="e"][data-k="style.sw"]'), 1.75);
  await page.click('#propBody [data-s="e"][data-k="style.stroke"][data-v="#dc4a4a"]'); await page.click('#propBody [data-s="e"][data-k="style.dash"][data-v=\'"8 6"\']'); await page.selectOption('#propBody [data-s="e"][data-k="style.start"]', 'circle'); await page.selectOption('#propBody [data-s="e"][data-k="style.end"]', 'none'); await page.focus('#propBody [data-s="e"][data-k="style.sw"]'); await page.keyboard.press('End');
  const [es, now] = await styles(); assert.deepEqual(es, [['#dc4a4a', 8, '8 6', 'circle', 'none'], ['#dc4a4a', 8, '8 6', 'circle', 'none']]); assert.deepEqual(now, shapes);
  // and in the toolbar
  await drawn(); await page.click('#ctxbar [data-cid="ecol"]'); await page.click('#ctxPop [data-val=\'"#23a06f"\']'); assert.deepEqual((await styles())[0].map(s => s[0]), ['#23a06f', '#23a06f']); assert.deepEqual((await styles())[1], shapes);
  await page.click('#ctxbar [data-cid="eline"]'); await drawn(); await page.focus('#ctxPop [data-range]'); await page.keyboard.press('Home'); await drawn(); assert.deepEqual(await page.evaluate(() => [pg().edges.map(e => e.style.opacity), pg().nodes.map(n => n.style.opacity)]), [[.1, .1], [1, 1]], 'the line popover is about the lines');
  // every control has a name for screen readers
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#propBody input,#propBody select')].filter(e => !e.getAttribute('aria-label') && !e.labels.length && !e.getAttribute('aria-labelledby')).map(e => e.dataset.k)), []); });

test('55: cables between devices start without arrow tips, flow charts keep theirs, a setting of the page wins', async () => {
  const kinds = ['i_net_switch', 'i_compute_server']; const draw = async (a, b, set) => { await blankPage([a, 'a', 120, 200], [b, 'b', 480, 200]); if (set) await page.evaluate(set => { pg().settings.arrow = set; commit(); }, set); await page.mouse.click(...await mid('a')); await drawn(); await drag(await arrow('e'), await mid('b')); return (await lines())[0].end; };
  assert.equal(await draw(...kinds), 'none'); const by = await page.evaluate(() => { const f = k => LIB.find(i => i.kind === k).id; return { iso: f('iso'), dev: f('rackdev') }; }); assert.equal(await draw(by.iso, kinds[0]), 'none', 'isometric block'); assert.equal(await draw(by.dev, by.dev), 'none', 'rack device'); assert.equal(await draw('s_pp24_ports', kinds[0]), 'none', 'port panel');
  assert.equal(await draw('s_rect_basic', 's_diamond_basic'), 'arrow'); assert.equal(await draw(kinds[0], 's_rect_basic'), 'arrow'); assert.equal(await draw(...kinds, 'open'), 'open'); assert.equal(await draw(...kinds, 'arrow'), 'arrow'); assert.equal(await draw('s_rect_basic', 's_rect_basic', 'none'), 'none');
  // set in the panel, by a person
  await blankPage([kinds[0], 'a', 120, 200], [kinds[1], 'b', 480, 200]); await page.evaluate(() => { propTab.page = 'page'; renderProps(); }); assert.equal(await page.inputValue('#propBody [data-k="settings.arrow"]'), 'auto'); await page.selectOption('#propBody [data-k="settings.arrow"]', 'triangle'); await page.mouse.click(...await mid('a')); await drawn(); await drag(await arrow('e'), await mid('b')); assert.equal((await lines())[0].end, 'triangle');
  // templates look as they did
  assert.deepEqual(await page.evaluate(() => TEMPLATES.flatMap(t => t.build().edges).filter(e => !ARROWS.includes(e.style.end)).length), 0); });

test('58: a line can end on a zone', async () => {
  await blankPage(['s_rect_basic', 'app', 100, 250], ['z_zone', 'Cardholder data', 600, 250, 360, 300]); await page.evaluate(() => { const z = makeNode(LIB.find(i => i.id === 'z_zone'), 660, 270); Object.assign(z, { label: 'Vault', w: 160, h: 120, x: 600, y: 230 }); addNodes([z]); commit(); selectOnly([]); render(); });
  const open = async (x, y) => { await page.keyboard.press('Escape'); await page.mouse.click(...await mid('app')); await drawn(); await drag(await arrow('e'), await scr(x, y)); await page.waitForSelector('#quick'); return page.evaluate(() => document.querySelector('#quick [data-zone]')?.textContent ?? null); };
  assert.equal(await open(300, 420), null, 'beside the zones there is nothing to connect to'); assert.equal(await open(500, 300), 'Connect to Cardholder data'); assert.equal(await open(640, 300), 'Connect to Vault', 'the innermost zone'); assert.equal(await open(419, 390), 'Connect to Cardholder data', 'on its border');
  const n = await steps(); await page.click('#quick [data-zone]'); await drawn(); let L = (await lines())[0]; assert.deepEqual([L.from, L.to, L.way[L.way.length - 1][0]], ['app', 'Cardholder data', 420]); assert.equal(await steps(), n + 1); assert.deepEqual(await page.evaluate(() => [selEdges().length, document.querySelector('#quick'), document.activeElement.id]), [1, null, 'svg']);
  // by keyboard: Enter on the button means the button, not the first shape
  const shapes = await page.evaluate(() => pg().nodes.length); await open(640, 300); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter'); await drawn(); assert.deepEqual([(await lines()).map(l => l.to), await page.evaluate(() => pg().nodes.length)], [['Cardholder data', 'Vault'], shapes]);
  // it follows the zone, and everything that reads the page copes with it
  await drag(await scr(440, 109), await scr(500, 149)); L = (await lines())[0]; assert.equal(L.way[L.way.length - 1][0], 480); assert.ok(await page.evaluate(() => { checkDiagram(); hlExtract(); autoLayout('layered', 'LR'); return pg().edges.length === 2; })); });
