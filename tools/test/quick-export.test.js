// Pages with many plugged cables: exporting, typing and opening do no more work than the change asks for, and what comes out is the same
// as when everything is worked out and measured from nothing. These tests count the work and never look at the clock.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const { launch, openApp } = require('./lib');
let browser, app, page;
before(async () => { browser = await launch(); app = await openApp(browser); page = app.page; await page.evaluate(async () => { await document.fonts.ready;
  // Two racks of 14 switches and panels each, and cables between them, criss-cross and between neighbours, all with a label.
  window.racks = (n = 90) => { blank(); const p = pg(), mk = (id, l, x, y) => { const n = makeNode(LIB.find(i => i.id === id), x, y); n.label = l; p.nodes.push(n); return n; }, devs = [];
    for (let k = 0; k < 2; k++) { const r = mk('z_rack', 'Rack ' + k, 300 + k * 600, 500); r.style.units = 30; r.h = 30 + 30 * 21; let y = r.y + 28; for (let i = 0; i < 14; i++) { const d = mk(i % 2 ? 'r_patch2u48' : 'r_sw1u48', 'd' + k + '-' + i, 0, 0); d.x = r.x + 20; d.y = y; y += d.h; devs.push(d); } }
    for (let i = 0; i < n; i++) { const a = devs[i % 3 ? (i * 7) % 28 : i % 27], b = devs[i % 3 ? (i * 13 + 1 + (i >> 3)) % 28 : i % 27 + 1]; if (a !== b) { const e = makeEdge({ id: a.id, port: 'p' + (i % 24 * 2 + 1) }, { id: b.id, port: 'p' + (i % 23 * 2 + 2) }, { label: 'C-' + i }); e.route = ['ortho', 'curved'][i % 2]; p.edges.push(e); } }
    commit(); render(); return devs; };
  // Runs f with a global function counted: how often it was called. put: gives the name another function.
  window.counting = (real, put, f) => { let n = 0; put(function () { n++; return real.apply(this, arguments); }); try { f(); } finally { put(real); } return n; };
  // How many marks (texts, lines, boxes) of a picture are handed to the browser to be measured.
  window.measured = f => { let n = 0; const real = document.body.appendChild; document.body.appendChild = function (e) { if (e.localName === 'svg') n += e.querySelectorAll('text,path,rect,circle,ellipse,image').length; return real.call(this, e); }; try { f(); } finally { delete document.body.appendChild; } return n; };
}); });
after(async () => { try { await app.close(); } finally { await browser.close(); } });
const frames = (n = 3) => page.evaluate(async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); }, n);

test('a picture of full racks: only what stands at the edge is measured, and the size is that of everything', async () => {
  const r = await page.evaluate(() => { racks(); const p = pg(); let s = ''; const n = measured(() => { s = exportSVG(); }), all = Object.values(sceneItems(p, true)).flat().map(x => x[1]).join(''), marks = (all.match(/<(text|path|rect|circle|ellipse|image)\b/g) || []).length;
    const b = unionBox([pageBounds(p), ...inkBoxes([all])]); return { n, marks, view: s.match(/viewBox="([^"]+)"/)[1], want: [r1(b.x - 28), r1(b.y - 28), Math.ceil(b.w + 56), Math.ceil(b.h + 56)].join(' ') }; });
  assert.ok(r.marks > 1800, r.marks + ' marks'); assert.ok(r.n < r.marks / 6, `${r.n} of ${r.marks} marks were measured`); assert.equal(r.view, r.want);
});
test('the size of a picture is that of all its ink, whatever stands at the edge', async () => {
  const bad = await page.evaluate(() => { const bad = [], look = what => { for (const p of doc.pages) { const s = exportSVG(p), all = Object.values(sceneItems(p, true)).flat().map(x => x[1]).join(''), b = unionBox([pageBounds(p), ...inkBoxes([all])].filter(Boolean)) || { x: 0, y: 0, w: 400, h: 300 }, v = s.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number), want = [b.x - 28, b.y - 28, b.w + 56, b.h + 56];
      // The browser rounds the corner of a box, so a size that is a whole number may come out one higher.
      if (v.some((x, i) => Math.abs(x - want[i]) > (i < 2 ? .06 : 1.01))) bad.push(what + ': ' + v + ' and not ' + want.map(r1)); } };
    for (const t of TEMPLATES) { const d = newDoc(); d.pages = [t.build()].flat(); openDoc(d); look(t.id); }
    // Cables and devices as the outermost thing on each side, with all that can be written on them.
    const long = 'Uplink to the data centre in the other building, second path', change = { label: e => { e.label = long; }, note: e => { e.data.notes = 'x'; }, 'note, no label': e => { e.label = ''; e.data.notes = 'x'; }, names: e => { Object.assign(e.data, { sport: 'TenGigabitEthernet1/0/48', tport: 'TenGigabitEthernet2/0/48' }); }, tips: e => { Object.assign(e.style, { sw: 9, end: 'crow', start: 'odiamond' }); }, free: e => { e.t = { x: -300, y: 1500 }; }, curve: e => { e.route = 'curved'; e.pts = [{ x: 1500, y: 100 }, { x: -200, y: 900 }]; }, tags: e => { e.tags = ['t0', 't1']; } };
    for (const [k, f] of Object.entries(change)) for (const i of [0, 7, 40]) { racks(60); doc.tagGroups = [{ id: 'g', name: 'G', kind: 'tag', chips: true, legend: false, multi: true, tags: ['Production net', 'Customer facing'].map((name, i) => ({ id: 't' + i, name, color: '#3b74e0' })) }]; const e = pg().edges[i]; f(e); commit(); look(k + ' ' + i);
      // The same cable without its rack.
      pg().nodes = pg().nodes.filter(n => n.kind !== 'container' && [e.s.id, e.t.id].includes(n.id)); pg().edges = [e]; commit(); look(k + ' ' + i + ' alone'); }
    const full = { host: 'a-really-long-host-name-0042.example.org', ip: '10.1.1.1', show: true, crit: 'critical', expose: 'public', notes: 'x', stride: { S: true, T: true, D: true }, attack: 'T1059.001, T1190.002' };
    for (const pos of ['auto', 'top', 'left', 'beside']) for (const k of [.5, 1, 2]) for (const x of [0, 1]) { racks(0); const p = pg(), d = p.nodes.filter(n => n.kind === 'rackdev').slice(0, 2); p.nodes = d; for (const n of d) { n.label = 'core-switch-01.basement.example.org'; n.w *= k; n.h *= k; if (pos !== 'auto') n.style.lpos = pos; if (x) n.data = JSON.parse(JSON.stringify(full)); } p.settings.colorBy = x ? 'crit' : ''; commit(); look(`device ${pos} ${k} ${x}`); }
    return bad; });
  assert.deepEqual(bad, []);
});
test('what may reach the edge is known well enough: no ink of a device or a cable lies outside of what it is said to reach', async () => {
  const r = await page.evaluate(() => { racks(); const p = pg(); if (typeof inkReach === 'undefined') return { n: 0 }; p.edges.forEach((e, i) => { if (i % 9 === 0) e.data.notes = 'x'; if (i % 11 === 0) Object.assign(e.data, { sport: 'Gi1/0/1', tport: 'TenGigabitEthernet2/0/48' }); if (i % 7 === 0) e.route = 'straight'; if (i % 13 === 0) e.labelPos = .2; }); commit(); render();
    const by = new Map(); for (const x of Object.values(sceneItems(p, true)).flat()) { const id = x[0].split(' ')[0]; by.set(id, (by.get(id) || '') + x[1]); }
    const L = [...p.nodes, ...p.edges].map(o => [o, inkReach(o, o.kind ? labelBox(o) : boxOf(edgeGeom(o, p).pts), o.kind ? outerBoxes(o, p) : labelPlace(o, p), p)]).filter(x => x[1]), I = inkBoxes(L.map(([o]) => by.get(o.id))); return { n: L.length, out: L.filter(([, R], i) => I[i] && (I[i].x < R.x || I[i].y < R.y || I[i].x + I[i].w > R.x + R.w || I[i].y + I[i].h > R.y + R.h)).map(([o]) => o.label) }; });
  assert.ok(r.n > 100, r.n + ' items'); assert.deepEqual(r.out, []);
});

test('typing in the inspector searches no more than the panel, and the overview map redraws the shape that moved', async () => {
  await page.evaluate(() => { racks(); openPanel('props'); selectOnly([pg().nodes[3].id]); }); await frames();
  const r = await page.evaluate(async () => { const wide = [], real = document.querySelectorAll; document.querySelectorAll = function (s) { if (/,/.test(s)) wide.push(s); return real.call(this, s); }; const mm = document.querySelector('#mm').firstChild; let swapped = 0; const o = new MutationObserver(L => { for (const m of L) swapped += m.addedNodes.length; }); o.observe(mm, { childList: true });
    try { const f = document.querySelector('#propBody [data-k="label"]'); f.value += 'x'; f.dispatchEvent(new InputEvent('input', { bubbles: true })); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); renderProps(); const typed = swapped + o.takeRecords().length; pg().nodes[3].x += 11; pg().nodes[3].w -= 11; render(); for (const m of o.takeRecords()) swapped += m.addedNodes.length; const map = mm.innerHTML; _mmNodes = typeof _mmNodes === 'string' ? '' : []; _mmDirty = true; renderMinimap(); return { wide, typed, swapped, boxes: mm.children.length, same: map === mm.innerHTML }; } finally { delete document.querySelectorAll; o.disconnect(); } });
  assert.deepEqual(r.wide, []); assert.equal(r.typed, 0); assert.ok(r.boxes > 25); assert.equal(r.swapped, 1, r.swapped + ' boxes of the map were made anew'); assert.equal(r.same, true);
});
test('an undo step asks the slow way only about shapes with a picture or a view, and holds the same', async () => {
  const r = await page.evaluate(() => { racks(); const p = pg(), big = 'data:image/png;base64,' + 'A'.repeat(40000), im = clone(p.nodes[0]); Object.assign(im, { id: uid(), kind: 'image', type: 'image', w: 40, h: 40, src: big, label: 'photo' }); p.nodes.push(im); p.nodes[2].data.view = 'left out as ever'; p.nodes[4].label = 'a "view": in a text'; p.nodes[5].data = { deep: { view: 1, stays: 2 } };
    let slow = 0; const real = JSON.stringify; JSON.stringify = function (x, f) { if (typeof f === 'function' && x && x.id && !x.nodes) slow++; return real.apply(this, arguments); }; let s; try { s = hsnap(null); } finally { JSON.stringify = real; }
    const P = s.P[0], want = [...p.nodes, ...p.edges].map(o => JSON.stringify(o, hrep)), got = [...P.N, ...P.E], back = hdoc(s).pages[0]; return { slow, n: got.length, same: want.every((t, i) => t === got[i]), photo: back.nodes.find(n => n.label === 'photo').src === big, view: 'view' in back.nodes[2].data, deep: back.nodes[5].data }; });
  assert.ok(r.n > 100); assert.equal(r.same, true); assert.equal(r.photo, true); assert.equal(r.view, false); assert.deepEqual(r.deep, { deep: { stays: 2 } }); assert.ok(r.slow <= 4, r.slow + ' of ' + r.n + ' items were asked value by value');
});
test('opening a diagram draws it twice and not three times, and it fills the window', async () => {
  const r = await page.evaluate(async () => { racks(); const d = clone(doc); blank(); for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(r)); let n = 0; const real = render; render = function () { n++; return real.apply(this, arguments); }; try { openDoc(d); for (let i = 0; i < 6; i++) await new Promise(r => requestAnimationFrame(r)); } finally { render = real; }
    const v = JSON.stringify(pg().view), t = document.querySelector('#vp').getAttribute('transform'); fit(); render(); return { n, view: v === JSON.stringify(pg().view), shown: t === document.querySelector('#vp').getAttribute('transform') }; });
  assert.equal(r.n, 2); assert.equal(r.view, true); assert.equal(r.shown, true);
});
test('the legend asks once what a line carries and counts as before', async () => {
  const r = await page.evaluate(() => { blank(); const p = pg(); for (let i = 0; i < 40; i++) { const n = makeNode(LIB.find(x => x.id === 'i_compute_server'), (i % 8) * 160, Math.floor(i / 8) * 160); n.label = 's' + i; n.data.vlan = String(10 * (1 + i % 5)); p.nodes.push(n); } for (let i = 0; i < 39; i++) { const e = makeEdge({ id: p.nodes[i].id, port: 'auto' }, { id: p.nodes[i % 3 ? i + 1 : (i + 5) % 40].id, port: 'auto' }, {}); if (i % 4 === 0) e.data.vlan = '10,20'; p.edges.push(e); }
    p.settings.vlanLines = true; vlanGroup().legend = true; commit(); render(); const n = counting(edgeNet, f => { edgeNet = f; }, () => renderLegend()), read = a => Object.fromEntries([...legendEl.querySelectorAll(`[data-${a}]`)].map(b => [b.dataset[a].split('|').pop(), +b.querySelector('.n').textContent])), lines = read('vl'), want = {}; for (const v of ['10', '20', '30', '40', '50']) { const k = p.edges.filter(e => { const s = edgeNet(e, p).vlans; return s && s.has(v); }).length; if (k) want[v] = k; }
    p.settings.vlanLines = false; render(); const tags = read('lgt'), all = {}; for (const t of vlanGroup().tags) all[t.id] = [...p.nodes, ...p.edges].filter(o => itemTagIds(o, vlanGroup(), p).includes(String(t.id))).length; return { n, edges: p.edges.length, lines, want, tags, all }; });
  assert.deepEqual(r.lines, r.want); assert.deepEqual(r.tags, r.all); assert.ok(r.n <= r.edges * 3, `${r.n} questions about ${r.edges} lines`);
});

test('wide letters in a protocol, a technique or a tag are in the picture as a whole', async () => {
  const r = await page.evaluate(() => { const out = []; const go = (name, f) => { blank(); const p = pg(), mk = (l, y) => { const n = makeNode(LIB.find(i => i.id === 's_rect_basic'), 0, 0); Object.assign(n, { label: l, x: 300, y, w: 200, h: 60 }); p.nodes.push(n); return n; }, a = mk('東京', 100), b = mk('大阪', 400), e = makeEdge({ id: a.id, port: 's' }, { id: b.id, port: 'n' }, { label: '回線1' }); p.edges.push(e); f(e); commit(); render();
      const el = document.createElement('div'); el.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden'; el.innerHTML = exportSVG(); document.body.appendChild(el); const R = el.firstChild.getBoundingClientRect(), far = Math.max(...[...el.querySelectorAll('text')].map(t => { const q = t.getBoundingClientRect(); return Math.max(R.left - q.left, q.right - R.right); })); el.remove(); if (far > 0) out.push(name + ' is cut off by ' + Math.round(far) + ' px'); };
    go('protocol', e => { e.data.proto = '社内ネットワーク用の光ファイバー回線、予備、毎週日曜に点検'; }); go('large', e => { e.label = ''; e.style.fs = 16; e.data.proto = '光ファイバー回線、予備、点検中です'; });
    go('tags', e => { doc.tagGroups.push({ id: 'g', name: '用途', kind: 'tag', chips: true, legend: false, multi: true, tags: [{ id: 't1', name: '本番環境ネットワーク冗長構成', color: '', hidden: false }, { id: 't2', name: '東京データセンター向け回線', color: '', hidden: false }] }); e.tags = ['t1', 't2']; }); return out; }); assert.deepEqual(r, []); });

test('a change on a page with a photo does not write the photo out again', async () => {
  const r = await page.evaluate(() => { blank(); const p = pg(), img = makeNode(LIB.find(i => i.id === 's_rect_basic'), 0, 0); Object.assign(img, { kind: 'image', type: 'image', src: 'data:image/png;base64,' + 'A'.repeat(3e6) }); const n = makeNode(LIB.find(i => i.id === 's_rect_basic'), 400, 0); p.nodes.push(img, n); commit(); let most = 0; const real = JSON.stringify; JSON.stringify = function () { const s = real.apply(this, arguments); if (s && s.length > most) most = s.length; return s; }; try { n.x += 20; commit(); } finally { JSON.stringify = real; } undo(); return [most < 2e5, pg().nodes[0].src.length, pg().nodes[1].x]; });
  assert.equal(r[0], true, 'nothing of that size is written'); assert.equal(r[1], 3000022); });
