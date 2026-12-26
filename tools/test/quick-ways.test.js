// Pages with hundreds of plugged cables: a change costs what it changes. These tests count the work (ways laid, sockets looked at, places
// searched), never the time, and compare every picture with one drawn from nothing: a line that is quick and wrong would be worse than a slow one.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { launch, openApp } = require('./lib');
let browser, app, page; before(async () => { browser = await launch(); app = await openApp(browser); page = app.page; await helpers(); }); after(async () => { try { await app.close(); } finally { await browser.close(); } });
const helpers = () => page.evaluate(() => {
  // Two racks with 20 devices each; cables criss-cross between them (400), or cords between neighbours only.
  window.hall = (kind = 'mix') => { blank(); closePop(); const p = pg(), devs = [], make = (id, label, x, y) => { const n = makeNode(LIB.find(i => i.id === id), 0, 0); Object.assign(n, { x, y, label }); p.nodes.push(n); return n; };
    for (let k = 0; k < 2; k++) { const r = make('z_rack', 'Rack ' + k, 300 + k * 600, 500); r.style.units = 42; r.h = 30 + 42 * 21; for (let i = 0, y = r.y + 28; i < 20; i++) { const n = make(i % 2 ? 'r_patch2u48' : 'r_sw1u48', `d${k}-${i}`, r.x + 20 * (r.style.rk || 1), y); y += n.h; devs.push(n); } }
    const cable = (a, s, b, t, label, route) => { if (a !== b) p.edges.push(makeEdge({ id: a.id, port: 'p' + s }, { id: b.id, port: 'p' + t }, { label, route })); };
    for (let i = 0; i < 400; i++) if (kind === 'mix') cable(devs[i * 7 % 40], i % 24 * 2 + 1, devs[(i * 13 + 1 + (i >> 3)) % 40], i % 23 * 2 + 2, 'C-' + i, i % 2 ? 'ortho' : 'curved'); else { const k = i % 20 * 2, j = Math.floor(i / 20); cable(devs[k], j * 2 + 1, devs[k + 1], j * 2 + 2, 'C-' + i, i % 2 ? 'ortho' : 'curved'); }
    commit(); selectOnly([]); fit(); render(); return devs; };
  // How often these functions are called while f runs, and with which first argument.
  window.count = (names, f) => { const was = {}, calls = {}; for (const n of names) if (typeof window[n] === 'function') { was[n] = window[n]; calls[n] = []; window[n] = function (x) { calls[n].push(x); return was[n].apply(this, arguments); }; } try { f(); } finally { for (const n in was) window[n] = was[n]; } return calls; };
  window.move = (n, dx, dy) => { n.x += dx; n.y += dy; renderSome(new Set([n.id])); };
  // All that is drawn, and the same from nothing: the plan, the places of the labels and all that was found before are thrown away.
  window.shown = () => [gCont, gEdges, gNodes, gFront].map(g => [...g.children].map(e => e.outerHTML)).flat();
  window.anewIs = () => { const a = shown(), ways = pg().edges.map(e => JSON.stringify(edgeGeom(e).pts)); _plan = null; _spots = {}; _found.clear(); if (typeof forgetAll === 'function') forgetAll(); render(); const b = shown(), i = a.findIndex((x, i) => x !== b[i]), w = pg().edges.findIndex((e, i) => JSON.stringify(edgeGeom(e).pts) !== ways[i]); return i >= 0 || a.length !== b.length ? `part ${i}: ${a[i]} and from nothing ${b[i]}`.slice(0, 900) : w >= 0 ? 'the way of ' + pg().edges[w].label : 'the same'; };
});

test('in the frames of a drag only the lines of the cables that move are worked out', async () => {
  for (const kind of ['mix', 'cords']) { const r = await page.evaluate(kind => { const n = hall(kind)[8], mine = pg().edges.filter(e => e.s.id === n.id || e.t.id === n.id).length; move(n, 9, 4); const most = {}, foreign = [];
      for (let i = 0; i < 6; i++) { const c = count(['cutsOf', 'cordGeom', 'cableGeom', 'plainWay'], () => move(n, 9, 4)); for (const [k, L] of Object.entries(c)) { most[k] = Math.max(most[k] || 0, L.length); foreign.push(...L.filter(W => W.e && W.e.s.id !== n.id && W.e.t.id !== n.id).map(W => k + ' of ' + W.e.label)); } }
      return { mine, most, foreign: foreign.length, some: foreign.slice(0, 3) }; }, kind);
    assert.ok(r.mine >= 15, 'the device has too few cables for this test: ' + r.mine); assert.equal(r.foreign, 0, `${kind}: ${r.foreign} lines of cables that do not move, such as ${r.some}`); for (const [k, n] of Object.entries(r.most)) assert.ok(n <= r.mine, `${kind}: ${k} ${n} times for ${r.mine} cables`); }
});
test('in the frames of a drag the ways around are searched anew only where the device is in the way', async () => {
  const r = await page.evaluate(() => { const n = hall()[8], f = typeof waysAround === 'function' ? 'waysAround' : 'detour'; move(n, 9, 4); move(n, 9, 4); const L = []; for (let i = 0; i < 8; i++) L.push(count([f], () => move(n, 9, 4))[f].length); return { most: Math.max(...L), led: [...planOf(pg()).ways.values()].filter(W => W.path).length }; });
  assert.ok(r.led > 150, 'too few cables are led around the devices: ' + r.led); assert.ok(r.most < r.led / 3, `${r.most} searches in one frame, with ${r.led} cables that are led around`);
});
test('a cable that is plugged in elsewhere leaves the plan of the others as it is', async () => {
  const r = await page.evaluate(() => { hall(); const e = pg().edges[11], names = ['cutsOf', 'cordGeom', 'cableGeom', typeof waysAround === 'function' ? 'waysAround' : 'detour']; e.s.port = 'p41'; const c = count(names, () => { commit(); render(); }); return { n: names.map(k => c[k].length), end: anewIs() }; });
  // Lanes that it leaves or joins change the lines of others beside it, but by far not of all 390.
  assert.ok(r.n[0] < 130, `${r.n[0]} cables looked at for what they cross`); assert.ok(r.n[3] < 20, `${r.n[3]} searches for a way around`); assert.equal(r.end, 'the same');
});
test('a cable looks only at the sockets of the devices that it touches', async () => {
  const r = await page.evaluate(() => { hall(); _plan = null; const c = count(['pieceIn'], () => render()); return { n: c.pieceIn.length, cables: pg().edges.length }; });
  assert.ok(r.n < r.cables * 250, `${Math.round(r.n / r.cables)} pieces of line held against a box, for each cable`);
});
test('a letter typed into one label does not search a place for all the others again', async () => {
  const r = await page.evaluate(() => { hall(); const e = pg().edges[7], type = () => { e.label += 'x'; let n = 0; const m = Map.prototype.set, was = _found; const size = () => was.size, a = size(), c = count(['wayOut'], () => render()); return { looks: c.wayOut.length, bundles: size() - a }; }; type(); const second = type(), third = type(); return { second, third, end: anewIs() }; });
  assert.ok(r.third.bundles > 100, 'too few bundles have the label near them: ' + r.third.bundles); assert.ok(r.third.looks < 900, `${r.third.looks} looks at places beside devices for one letter`); assert.equal(r.end, 'the same');
});
test('the fields of the inspector follow a drag without a search through the whole page', async () => {
  const r = await page.evaluate(() => { const n = hall()[8]; selectOnly([n.id]); openPanel('props'); propTab.node = 'arrange'; renderProps(); const f = document.querySelector('#propBody [data-s="n"][data-k="x"]'), was = document.querySelectorAll; let all = 0; document.querySelectorAll = function (s) { if (/propBody/.test(s)) all++; return was.apply(this, arguments); }; try { move(n, 13, 0); } finally { delete document.querySelectorAll; } return { all, shows: f && f.value, x: String(Math.round(n.x * 100) / 100) }; });
  assert.equal(r.shows, r.x, 'the field does not follow'); assert.equal(r.all, 0, 'the whole page is searched in every frame');
});
test('dragged with the mouse, dropped, undone: always the picture that a plan made from nothing gives', async () => {
  const paint = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r)))));
  for (const [i, dx, dy] of [[8, 70, 45], [25, -260, 30], [13, 15, -210]]) { const q = await page.evaluate(i => { const n = hall()[i]; setZoom(.6); centerOn(n); render(); const t = toScreen(n.x + 3, n.y + n.h / 2); return [t.x, t.y, n.id]; }, i); await paint(); await page.mouse.move(q[0], q[1]); await page.mouse.down(); await page.mouse.move(q[0] + 9, q[1] + 9); await page.mouse.move(q[0] + dx, q[1] + dy, { steps: 7 }); await paint();
    // In the middle of the drag: the cables of the device are where a plan of the page as it is now would lay them.
    const mid = await page.evaluate(id => { const E = pg().edges.filter(e => e.s.id === id || e.t.id === id), at = () => E.map(e => document.querySelector(`#gFront [data-eid="${e.id}"]`).outerHTML), a = at(), keep = _plan; _plan = null; const g = E.map(e => frontItem(e, 'line', pg(), false, pg().view.z)[1]); _plan = keep; const box = document.createElementNS('http://www.w3.org/2000/svg', 'g'); return { moved: !!(op && op.moved), n: E.length, off: a.filter((h, i) => { box.innerHTML = g[i]; return box.firstElementChild.outerHTML !== h; }).length }; }, q[2]);
    assert.deepEqual({ moved: mid.moved, off: mid.off }, { moved: true, off: 0 }, `${mid.off} of ${mid.n} cables lie elsewhere`); await page.mouse.up(); await paint(); assert.equal(await page.evaluate(() => anewIs()), 'the same'); await page.evaluate(() => undo()); await paint(); assert.equal(await page.evaluate(() => anewIs()), 'the same'); }
});
test('a device was dragged, then one of its cables is pulled out: the others move together as in a new plan', async () => {
  const r = await page.evaluate(() => { const T = TEMPLATES.find(t => t.id === 'cabling'), d = newDoc(); d.pages = [T.build()].flat(); openDoc(d, true); render(); const bad = [], n = pg().nodes.find(n => /^PP-A/.test(n.label)), mine = pg().edges.filter(e => e.s.id === n.id || e.t.id === n.id);
    // Two cables to the same outlet lie beside each other; one that is left alone lies in the middle again.
    for (const e of mine) { const k = e.s.id === n.id ? 's' : 't', was = e[k]; move(n, 9, -4); e[k] = { x: 464, y: 617 }; renderSome(new Set([e.id])); render(); const s = anewIs(); if (s !== 'the same') bad.push(e.label + ': ' + s); e[k] = was; render(); } return { bad, n: mine.length }; });
  assert.ok(r.n > 5, 'too few cables'); assert.deepEqual(r.bad, []);
});
test('a hundred changes in a row on pages of all kinds leave nothing behind', async () => {
  for (let seed = 1; seed <= 4; seed++) { const r = await page.evaluate(seed => { let v = seed * 7919; const R = () => (v = v * 48271 % 2147483647) / 2147483647, I = n => Math.floor(R() * n), pick = L => L[I(L.length)]; blank(); const make = (id, label, x, y) => { const n = makeNode(LIB.find(i => i.id === id), 0, 0); Object.assign(n, { x, y, label }); pg().nodes.push(n); return n; };
      // Racks, panels that stand on their own, some of them turned, a shape that covers cables and one with a name below it.
      for (let k = 0; k < 2; k++) { const r = make('z_rack', 'R' + k, 200 + k * 500, 200); r.style.units = 20; r.h = 450; for (let i = 0, y = r.y + 28; i < 7; i++) { const n = make(pick(['r_patch1u', 'r_sw1u48', 'r_patch2u48', 'r_blank1u']), 'd' + k + i, r.x + 20 * (r.style.rk || 1), y); y += n.h + (R() < .3 ? 21 : 0); } }
      for (let i = 0; i < 4; i++) { const n = make(pick(['s_sw24_ports', 's_pp24_ports']), 'f' + i, 100 + I(900), 100 + I(800)); if (R() < .3) n.rot = pick([90, 30]); } make('s_rect_basic', 'box', 400, 500); make('i_net_switch', 'icon', 640, 420);
      const devs = () => pg().nodes.filter(n => n.kind !== 'container'), cable = () => pick(pg().edges), end = () => { const n = pick(devs()), L = portLayout(n); return L && R() < .92 ? { id: n.id, port: pick(L.ports).id } : { id: n.id, port: 'auto' }; };
      for (let i = 0; i < 60; i++) { const s = end(), t = end(); if (s.id !== t.id) pg().edges.push(makeEdge(s, t, { label: 'C' + i, route: pick(['ortho', 'curved']) })); } commit(); render();
      const bad = [], acts = { drag: () => { const n = pick(devs()); for (let k = 0; k < 3; k++) move(n, I(60) - 30, I(60) - 30); }, rack: () => { const r = pg().nodes.find(n => n.kind === 'container'), S = [r, ...devs().filter(n => rackOf(n) === r)], dx = I(40) - 20; for (const n of S) n.x += dx; renderSome(new Set(S.map(n => n.id))); }, undo: () => undo(), order: () => { const L = R() < .5 ? pg().nodes : pg().edges; L.push(L.splice(I(L.length), 1)[0]); },
        plug: () => { const e = cable(), t = end(); if (t.id !== e.s.id) e.t = t; }, delete: () => pg().edges.splice(I(pg().edges.length), 1), thick: () => { cable().style.sw = pick([1, 4, 6]); }, name: () => { pick(pg().nodes).label += ' longer'; }, text: () => { cable().label += ' more'; }, size: () => { pick(devs().filter(n => n.kind !== 'rackdev')).h += 14; } };
      for (let i = 0; i < 25; i++) { const k = pick(Object.keys(acts)); acts[k](); if (k !== 'undo') commit(); render(); if (i % 4 === 3) { const s = anewIs(); if (s !== 'the same') bad.push(`change ${i}, ${k}: ${s}`); } } return bad; }, seed);
    assert.deepEqual(r, [], 'page ' + seed); }
});

test('a cable that was bent by hand for a while is led anew when it is not any more', async () => {
  const r = await page.evaluate(() => { blank(); const p = pg(), mk = (x, y) => { const n = makeNode(LIB.find(i => i.id === 's_sw24_ports'), 0, 0); Object.assign(n, { x, y }); p.nodes.push(n); return n; }, A = mk(100, 100), B = mk(900, 500), C = mk(1500, 1500), e = makeEdge({ id: A.id, port: 'p5' }, { id: B.id, port: 'p5' }, { label: 'x' }), way = () => JSON.stringify(edgeGeom(e).pts.map(q => [Math.round(q.x), Math.round(q.y)]));
    e.route = 'ortho'; e.pts = [{ x: 600, y: 300 }]; p.edges.push(e); e.auto = routeMark(e, p); commit(); render(); delete e.auto; commit(); render(); C.x = 500; C.y = 270; commit(); render(); e.auto = routeMark(e, p); commit(); render(); const kept = way(); _plan = null; commit(); render(); return [kept, way()]; });
  assert.equal(r[0], r[1]); });
