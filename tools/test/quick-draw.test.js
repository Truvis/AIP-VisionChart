// Redraws do no work twice. What moves as a whole keeps its elements while it is dragged, a full redraw prepares every cable once and measures
// no text again. Counted is what is done, never the time it takes, and every picture is compared with one that is drawn from nothing.
const { test, before, beforeEach, after } = require('node:test'), assert = require('node:assert/strict');
const { launch, openApp } = require('./lib');
let browser, app, page; before(async () => { browser = await launch(); app = await openApp(browser); page = app.page; await helpers(); }); after(async () => { try { await app.close(); } finally { await browser.close(); } });
beforeEach(async () => { await page.mouse.up(); await page.evaluate(() => { if (op) abortOp(); }); });   // whatever the test before has left
const drawn = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r)))));
const helpers = () => page.evaluate(() => {
  window.fresh = () => { blank(); closePop(); setTool('select'); clearHl(); };
  window.shape = (id, x, y, label, o) => { const n = makeNode(LIB.find(l => l.id === id), 0, 0); Object.assign(n, { x, y, label }, o); pg().nodes.push(n); return n; };
  window.zone = (x, y, w, h, label, vlan) => { const z = shape('z_zone', x, y, label, { w, h }); if (vlan) z.data.vlan = vlan; return z; };
  window.cable = (a, p, b, q, route, label, o) => { const e = makeEdge({ id: a.id, port: p }, { id: b.id, port: q }, { route, label }); Object.assign(e, o); pg().edges.push(e); return e; };
  window.rack = (x, y, label, k) => { const r = makeNode(LIB.find(l => l.type === 'rack' && l.kind === 'container'), 0, 0); r.style.units = 14; Object.assign(r, { x, y, h: 36 + 14 * 20, label }); pg().nodes.push(r);
    const D = []; for (let i = 0; i < k; i++) { const n = makeNode(LIB.find(l => l.id === (i % 2 ? 'r_patch1u' : 'r_sw1u48')), 0, 0); n.label = label + i; placeAt(r, n, i * 2); pg().nodes.push(n); D.push(n); } return [r, D]; };
  // Two racks with cords in each of them, and links between them. The first rack with its devices is more than half of the page. Without labels
  // nothing but the links changes when it moves: labels go where there is room, so a link that comes near sends others elsewhere.
  window.racks = (links, labels = true) => { fresh(); const [a, A] = rack(120, 100, 'A', 6), [b, B] = rack(900, 100, 'B', 3); for (const [D, l] of [[A, 'a'], [B, 'b']]) for (let i = 0; i < D.length - 1; i++) for (let k = 0; k < 4; k++) cable(D[i], 'p' + (2 + k * 5), D[i + 1], 'p' + (3 + k * 5), k % 2 ? 'ortho' : 'curved', labels ? l + i + k : '').cord = true;
    for (let i = 0; i < links; i++) cable(A[i], 'p20', B[i], 'p21', 'ortho', labels ? 'link' + i : ''); commit(); selectOnly([]); fit(); hist.undo.length = 0; return { rack: a.id, name: a.label }; };
  // What one redraw makes: items whose markup is put together, and pieces of markup that are read by the browser.
  window.work = { made: [], read: [] }; const im = itemMarkup, pi = parseItems; itemMarkup = function (o) { work.made.push(o.label || (o.cord ? 'cord' : o.s ? 'link' : o.id)); return im.apply(this, arguments); }; parseItems = function (L) { work.read.push(...L.map(x => x[0])); return pi.apply(this, arguments); };
  window.layers = () => [gCont, gEdges, gNodes, gFront]; window.canvasNow = () => layers().map(g => [...g.children].map(e => e.outerHTML));
  // The canvas as somebody sees it: every text and every line with its place on the screen, its length and its looks.
  window.seen = () => layers().map(g => [...g.children].map(e => [e, ...e.querySelectorAll('path,rect,circle,text')].map(x => { const b = x.getBoundingClientRect(), s = x === e ? null : getComputedStyle(x); return [x.tagName, x.children.length ? '' : x.textContent, ...[b.left, b.top, b.width, b.height, x.tagName === 'path' ? x.getTotalLength() : 0].map(v => Math.round(v * 10) / 10), s && [s.fill, s.stroke, s.strokeWidth, s.opacity].join()]; })));
  // The same page drawn from nothing: no element is left and nothing is remembered.
  window.fromNothing = () => { for (const g of layers()) g.textContent = ''; for (const k in drawn) drawn[k].clear(); _plan = null; _spots = {}; _found.clear(); if (typeof forgetAll === 'function') forgetAll(); render(); };
  window.apart = (a, b) => { for (let g = 0; g < 4; g++) { if (a[g].length !== b[g].length) return `layer ${g}: ${a[g].length} and ${b[g].length} items`; for (let i = 0; i < a[g].length; i++) for (let k = 0; k < Math.max(a[g][i].length, b[g][i].length); k++) { const x = a[g][i][k], y = b[g][i][k]; if (!x || !y || x.some((v, j) => typeof v === 'number' ? !(Math.abs(v - y[j]) <= .5) : v !== y[j])) return `layer ${g} item ${i}: ${JSON.stringify(x)} and ${JSON.stringify(y)}`; } } return ''; };
});
// Press on a shape, move it in steps of its own, one picture each, and look at every picture. Nothing is let go yet.
const grip = (id, dy = 0) => page.evaluate(([id, dy]) => { const n = nodeById(id), q = toScreen(n.x + 4, n.kind === 'container' ? n.y + 8 : n.y + n.h / 2 + dy); return [q.x, q.y]; }, [id, dy]);
async function drag(id, steps, o = {}) {
  await page.evaluate(() => { lastTap.t = 0; closeFloating(); }); const q = await grip(id), out = []; if (o.key) await page.keyboard.down(o.key); await page.mouse.move(...q); await page.mouse.down();
  for (const [x, y] of steps) { await page.evaluate(() => { work.made = []; work.read = []; window.kept = layers().map(g => [...g.children]); }); await page.mouse.move(q[0] + x, q[1] + y); await drawn();
    out.push(await page.evaluate(() => { const { made, read } = work, was = kept, same = layers().every((g, i) => g.children.length === was[i].length && was[i].every((e, k) => g.children[k] === e)), a = seen(); return { made, read, same, moving: !!(op && op.moved), a }; })); }
  if (o.key) await page.keyboard.up(o.key); return out;
}
// After the end of the drag: exactly what is drawn from nothing, letter by letter, and no shift is left.
const settled = async () => { await drawn(); const r = await page.evaluate(() => { const a = canvasNow(), left = [...gFront.children, ...gEdges.children].filter(e => e.dataset.eid && e.hasAttribute('transform')).length; fromNothing(); return { same: JSON.stringify(a) === JSON.stringify(canvasNow()), left }; }); assert.deepEqual(r, { same: true, left: 0 }); };
// The picture in the middle of a drag, against one from nothing of the same moment. The drag goes on afterwards.
const looksRight = async () => { const r = await page.evaluate(() => { const a = seen(); fromNothing(); return apart(a, seen()); }); assert.equal(r, ''); };
const SMALL = [[7, 5], [15, 11], [24, 18], [30, 21], [41, 33]];

test('a full rack is dragged with the elements it has', async () => {
  const s = await page.evaluate(() => racks(0)); await drawn(); const f = await drag(s.rack, SMALL); assert.ok(f[4].moving);
  for (const p of f) assert.deepEqual([p.made, p.read, p.same], [[], [], true], 'something is drawn anew although it only moves');
  await looksRight(); await page.mouse.up(); await settled();
});
test('of the cables of a dragged rack only those that lead out of it are drawn anew', async () => {
  const s = await page.evaluate(() => racks(3, false)); await drawn(); const f = await drag(s.rack, SMALL); for (const p of f) assert.deepEqual(p.made, ['link', 'link', 'link']);
  await looksRight(); await page.mouse.up(); await settled();
});
test('a few shapes with the lines between them move with their elements, too', async () => {
  const id = await page.evaluate(() => { fresh(); const N = Array.from({ length: 12 }, (_, i) => shape(['i_net_switch', 's_rect_basic', 'i_compute_server', 's_sw24_ports'][i % 4], 100 + (i % 4) * 260, 100 + Math.floor(i / 4) * 200, 'n' + i)); cable(N[0], 'auto', N[1], 'auto', 'ortho', 'one'); cable(N[1], 'auto', N[2], 'auto', 'curved', 'two'); cable(N[2], 'auto', N[3], 'p3', 'ortho', 'three'); cable(N[2], 'auto', N[8], 'auto', 'straight', 'out'); commit(); fit(); selectOnly(N.slice(0, 4).map(n => n.id)); return N[1].id; }); await drawn();
  const f = await drag(id, SMALL); for (const p of f.slice(1)) { assert.deepEqual(p.made, ['out']); assert.equal(p.read.length, 1); } await looksRight(); await page.mouse.up(); await settled();
});
test('letting go, Escape and undo in the middle of a drag leave no shift behind', async () => {
  for (const end of ['drop', 'Escape', 'Control+z', 'back']) { const s = await page.evaluate(() => racks(2, false)); await drawn(); const was = await page.evaluate(() => canvasNow()); await drag(s.rack, end === 'back' ? [...SMALL, [0, 0]] : SMALL);
    assert.ok(await page.evaluate(() => [...gFront.children].some(e => e.hasAttribute('transform'))) === (end !== 'back'), 'no cable is shifted'); if (end !== 'drop' && end !== 'back') await page.keyboard.press(end); await page.mouse.up(); await settled(); if (end !== 'drop') assert.deepEqual(await page.evaluate(() => canvasNow()), was, end); }
});
test('copies pulled off with Alt move with elements of their own, and the originals stay', async () => {
  const s = await page.evaluate(() => racks(2, false)), n = await page.evaluate(() => pg().nodes.length); await drawn(); const f = await drag(s.rack, SMALL, { key: 'Alt' }); assert.ok(await page.evaluate(() => pg().nodes.length) > n, 'nothing was copied'); assert.deepEqual([...new Set(f[4].made)], []);
  await looksRight(); await page.mouse.up(); await settled();
});
test('shapes that come into another VLAN on their way show it at once, also on the line between them that only moves along', async () => {
  const id = await page.evaluate(() => { fresh(); zone(60, 60, 340, 260, 'Lab', '10'); zone(560, 60, 340, 260, 'Office', '20'); const pc = shape('i_compute_laptop', 120, 150, 'PC'), pal = shape('i_compute_laptop', 260, 200, 'Pal'), sw = shape('s_sw24_ports', 420, 520, 'Switch'); for (let i = 0; i < 4; i++) shape('s_rect_basic', 100 + i * 200, 700, 'x' + i); cable(pc, 'auto', pal, 'auto', 'straight', 'pals'); cable(pc, 'auto', sw, 'p3', 'ortho', 'up'); pg().settings.vlanLines = true; commit(); vlanGroup().chips = true; commit(); fit(); selectOnly([pc.id, pal.id]); return pc.id; }); await drawn();
  const says = l => page.evaluate(l => [...document.querySelectorAll('#gEdges [data-eid], #gFront [data-eid], #gNodes [data-nid]')].filter(e => (edgeById(e.dataset.eid) || nodeById(e.dataset.nid)).label === l).map(e => (e.textContent.match(/VLAN \d+/) || [])[0]).filter(Boolean).join(), l); assert.equal(await says('pals'), 'VLAN 10');
  // Over the gap between the zones, into the other one, and back again.
  const way = [[20, 0], [255, 10], [265, 20], [500, 0], [510, 10], [20, 10]], q = await grip(id), z = await page.evaluate(() => { lastTap.t = 0; return pg().view.z; }), to = (x, y) => page.mouse.move(q[0] + x * z, q[1] + y * z); await to(0, 0); await page.mouse.down(); const seen_ = [];
  for (const [x, y] of way) { await to(x, y); await drawn(); const v = await page.evaluate(() => [...new Set(pg().nodes.filter(n => /^P/.test(n.label)).map(n => (zoneOf(n, pg()) || { data: {} }).data.vlan || ''))]); if (v.length === 1) { assert.equal(await says('pals'), v[0] && 'VLAN ' + v[0], `at ${x}, ${y}`); seen_.push(v[0]); } }
  assert.ok(new Set(seen_).size === 3, 'the way does not lead through all places: ' + seen_); await to(505, 5); await page.mouse.up(); await settled(); assert.equal(await says('pals'), 'VLAN 20'); assert.equal(await says('up'), 'VLAN 20');
});
test('a list of VLANs that was completed without a redraw is no reason to keep old elements', async () => {
  // The panel completes the list when it shows the tags. The chips on the zone are missing until it is drawn again.
  const id = await page.evaluate(() => { fresh(); const z = zone(100, 100, 300, 200, 'Lab', '77'); for (let i = 0; i < 5; i++) shape('s_rect_basic', 100 + i * 150, 500, 'x' + i); return z.id; }); await drawn();
  await page.evaluate(() => { const g = vlanGroup(); g.chips = true; g.tags = []; render(); g.tags.push({ id: '77', name: 'Lab', color: '', hidden: false }); });
  await drag(id, [[20, 10], [40, 20]]); assert.equal(await page.evaluate(id => (document.querySelector(`[data-nid="${id}"]`).textContent.match(/77 Lab/g) || []).length, id), 1); await looksRight();
});
test('labels, corners and covered pieces that depend on what stands near are right in every picture of a drag', async () => {
  // Labels look for room beside other cables, a shape that stays where it is covers cables that move, and a device that comes near makes the corners of cables rounder or
  // sharper. Half of all is faded as well.
  for (const lit of [false, true]) for (const k of [1, 2, 4]) { const id = await page.evaluate(lit => { racks(3); const p = pg(), r = p.nodes.find(n => n.label === 'A'), a = p.nodes.find(n => n.label === 'A1'), b = p.nodes.find(n => n.label === 'A2'); shape('s_rect_basic', a.x + 60, a.y - 14, 'Box', { w: 90, h: 34 }); shape('s_sw24_ports', r.x + r.w + 30, r.y + 90, 'Near'); const s = shape('i_compute_server', r.x - 160, r.y + 60, 'Srv'); cable(s, 'auto', a, 'p7', 'ortho', 'srv', { style: Object.assign({}, p.edges[0].style, { end: 'arrow' }) }); cable(a, 'p23', b, 'p24', 'straight', 'line');
      for (let i = 0; i < 8; i++) shape('s_rect_basic', 60 + i * 150, 560, 'x' + i); commit(); fit(); const g = newGroup('Site'); g.tags.push({ id: 't1', name: 'one', color: '#23a06f' }); for (const e of p.edges) if (/[02]$/.test(e.label)) e.tags = ['t1']; commit(); if (lit) toggleHl(g.id, 't1'); selectOnly([r.id, s.id]); return r.id; }, lit); await drawn();
    await drag(id, [[13, 9], [31, 22], [52, 40], [70, 64]].slice(0, k)); await looksRight(); await page.keyboard.press('Escape'); await page.mouse.up(); await settled(); }
});
test('a drag that comes back to where it began shows what it showed then', async () => {
  // Of two cables between the same ports only the first shows the names of the ports. When they are switched on, nothing new stands on the second, but from now on it has to be
  // drawn in every picture. It stays where it is, only its label makes room for those of the links that move past it.
  for (const way of [[[12, 0], [0, 0]], [[0, 12], [0, 0]], [[0, 24], [0, 0]], [[0, -16], [0, 0]], [[16, 16], [40, 30], [0, 0]]]) { const id = await page.evaluate(() => { racks(0); const p = pg(), A = p.nodes.filter(n => /^A\d/.test(n.label)), B = p.nodes.filter(n => /^B\d/.test(n.label)); for (let i = 0; i < 12; i++) cable(A[i % 6], 'p' + (13 + i), B[i % 3], 'p' + (1 + i), 'straight', 'L-' + i);
    const s = shape('r_sw1u48', 520, 40, 'Up'), t = shape('r_patch1u', 520, 420, 'Low'); for (let i = 0; i < 8; i++) for (const l of 'CD') cable(s, 'p' + (2 + i * 3), t, 'p' + (1 + i * 3), 'curved', l + '-' + i); commit(); render(); p.settings.portEnds = 'on'; commit(); render(); selectOnly([]); return p.nodes.find(n => n.label === 'A').id; }); await drawn();
    const was = await page.evaluate(() => seen()); await drag(id, way); assert.equal(await page.evaluate(was => apart(was, seen()), was), ''); await page.keyboard.press('Escape'); await page.mouse.up(); await settled(); }
});
test('marks and names that make room for cables do so in every picture of a drag', async () => {
  // The STRIDE letters step aside of a cable that ends on the top edge, and the names at one end stand where their cables part.
  const id = await page.evaluate(() => { fresh(); const a = shape('s_rect_basic', 200, 300, 'A', { w: 160, h: 70 }), b = shape('s_rect_basic', 460, 320, 'B', { w: 120, h: 60 }), c = shape('s_rect_basic', 40, 60, 'C', { w: 120, h: 80 }), d = shape('s_rect_basic', 440, 480, 'D'); for (let i = 0; i < 6; i++) shape('s_rect_basic', 60 + i * 150, 620, 'x' + i); a.data.stride = { S: true, T: true, R: true };
    cable(c, 'auto', a, 'auto', 'straight', ''); cable(a, 'e', b, 'w', 'ortho', 'ab', { data: { sport: 'Gi1/0/1', tport: 'eth0' } }); cable(a, 'e', d, 'w', 'ortho', 'ad', { data: { sport: 'Gi1/0/2' } }); commit(); fit(); selectOnly([a.id, b.id]); return a.id; }); await drawn();
  // looksRight() draws all from nothing, so each picture follows another one that was only brought up to date.
  for (const way of [[[10, 4], [20, 0]], [[20, 0], [0, 40]], [[0, 20], [-60, -20]]]) { await drag(id, way); await looksRight(); await page.keyboard.press('Escape'); await page.mouse.up(); await settled(); }
  // What was worked out for one picture is not used after it: a cable that is longer now makes the page wider at once.
  await drag(id, [[10, 4], [20, 0]]); const wide = await page.evaluate(() => { const e = pg().edges[2], was = e.t; e.t = { x: 5000, y: 300 }; const w = pageBounds(pg()).w; e.t = was; return w - pageBounds(pg()).w; }); assert.ok(wide > 3000, wide + ' wider');
});
test('a full redraw prepares each cable once and measures no text a second time', async () => {
  await page.evaluate(() => racks(3)); await drawn();
  const r = await page.evaluate(() => { render(); let text = 0, cords = 0; const mt = CanvasRenderingContext2D.prototype.measureText, cl = cordLook; CanvasRenderingContext2D.prototype.measureText = function () { if (this === mctx) text++; return mt.apply(this, arguments); }; cordLook = function (e, p, g) { cords++; return cl.apply(this, arguments); }; work.read = []; try { render(); } finally { CanvasRenderingContext2D.prototype.measureText = mt; cordLook = cl; } return { text, cords, cables: pg().edges.length, read: work.read }; });
  assert.deepEqual(r, { text: 0, cords: r.cables, cables: r.cables, read: [] });
});
test('a redraw after a move reads only what has changed; a shape that was only moved keeps its element', async () => {
  const id = await page.evaluate(() => { racks(0); const n = shape('i_net_switch', 700, 500, 'free'); commit(); render(); selectOnly([n.id]); return n.id; }); await drawn();
  const el = await page.evaluateHandle(id => document.querySelector(`[data-nid="${id}"]`), id); await page.evaluate(() => { work.read = []; svg.focus(); }); await page.keyboard.press('ArrowRight'); await page.waitForFunction(() => !nudge.t); await drawn();
  assert.deepEqual(await page.evaluate(([el, id]) => ({ read: work.read, same: document.querySelector(`[data-nid="${id}"]`) === el, at: el.getAttribute('transform') === `translate(${nodeById(id).x} ${nodeById(id).y})` }), [el, id]), { read: [], same: true, at: true }); await settled();
});
test('a socket shows at once that a cable was plugged in, coloured or pulled out', async () => {
  await page.evaluate(() => racks(0)); await drawn();
  const states = await page.evaluate(async () => { const n = pg().nodes.find(n => n.label === 'A0'), look = () => { render(); const q = document.querySelector(`[data-nid="${n.id}"] [data-port="p40"]`); let r = q.previousElementSibling; while (!/stroke-width/.test(r.getAttribute('style'))) r = r.previousElementSibling; return r.style.fill + ' ' + r.style.fillOpacity; }, out = [look()], e = cable(n, 'p40', pg().nodes.find(n => n.label === 'B0'), 'p40', 'curved', 'new'); commit(); out.push(look()); e.style.stroke = '#ff0000'; commit(); out.push(look()); n.portInfo = { p40: { untagged: '20' } }; commit(); out.push(look()); pg().edges.pop(); commit(); out.push(look()); delete n.portInfo; commit(); out.push(look()); return out; });
  assert.equal(new Set(states.slice(0, 5)).size, 5, states.join(' | ')); assert.equal(states[5], states[0]); await settled();
});

test('lines as wide as their speed: the cables keep the ways and lanes they have without it, and the document its widths', async () => {
  // Wide lines need wider lanes, but a lane goes by the width in the document. The first cable that is drawn is led around with others beside it.
  const r = await page.evaluate(() => { let v = 1; const R = n => (v = v * 48271 % 2147483647) % n, bad = [], ways = () => pg().edges.map(e => [...new Set([...document.querySelectorAll(`#svg [data-eid="${e.id}"] path`)].map(q => q.getAttribute('d')))].join(' | '));   // as drawn
    let n = 0;
    for (let k = 0; k < 60; k++) { fresh(); v = k * 7919 + 13; const [, A] = rack(100, 100, 'A', 5), [, B] = rack(400 + R(3) * 60, 100 + R(3) * 20, 'B', 5), a = A[R(5)], b = B[R(5)]; for (let i = 0; i < 9; i++) cable(i % 3 ? a : A[R(5)], 'p' + (1 + R(24)), i % 3 ? b : B[R(5)], 'p' + (1 + R(24)), 'ortho', '').data.speed = i ? ['10G', '100M'][i % 2] : '100G';
      pg().settings.speedWidth = false; commit(); forgetAll(); render(); const plain = ways(), was = JSON.stringify(pg().edges); pg().settings.speedWidth = true; forgetAll(); render(); const wide = ways(); n += plain.length; plain.forEach((w, i) => { if (w !== wide[i]) bad.push(k + ' ' + i); }); if (JSON.stringify(pg().edges) !== was) bad.push(k + ' document'); }
    return { n, bad }; }); assert.ok(r.n > 400, String(r.n)); assert.deepEqual(r.bad, []); });
