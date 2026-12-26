#!/usr/bin/env node
// Measures how long the usual actions take on large networks, with real input events in Chromium.
//
//   node tools/measure.js [path/to/visionchart.html] [100,500,1000,2000]    networks of that many shapes
//   node tools/measure.js path/to/visionchart.html cables                   racks full of patch cords
//
// Times are the median per frame from input to painted (pan, zoom, drag), or the duration of the action.
// Headless Chromium draws in software, so a normal desktop with a GPU is faster.
async function measure(page, N) {
  return page.evaluate(async N => {
    // Sites of 25: one switch, 24 devices around it, sites chained by trunks.
    const d = newDoc(); d.title = N + ' shapes'; const p = d.pages[0]; doc = d;
    const lib = ['i_net_switch', 'i_compute_server', 'i_net_firewall', 'i_compute_desktop'].map(id => LIB.find(i => i.id === id)); let hub = null;
    for (let s = 0; s * 25 < N; s++) { const gx = (s % 8) * 900, gy = Math.floor(s / 8) * 800, z = makeNode(LIB.find(i => i.id === 'z_zone'), 0, 0); Object.assign(z, { x: gx, y: gy, w: 820, h: 720, label: 'Site ' + s, data: { cidr: `10.${s >> 8}.${s & 255}.0/24`, vlan: String(10 + s) } }); p.nodes.unshift(z); let sw = null;
      for (let i = 0; i < 25 && s * 25 + i < N; i++) { const n = makeNode(lib[i ? 1 + i % 3 : 0], gx + 100 + (i % 5) * 150, gy + 110 + Math.floor(i / 5) * 130); n.label = `s${s}-h${i}`; n.data = { host: n.label, ip: `10.${s >> 8}.${s & 255}.${i + 1}`, show: true }; p.nodes.push(n); if (!i) { if (hub) p.edges.push(makeEdge({ id: hub.id, port: 'auto' }, { id: n.id, port: 'auto' }, { label: 'trunk' })); hub = sw = n; } else p.edges.push(makeEdge({ id: sw.id, port: 'auto' }, { id: n.id, port: 'auto' })); } }
    const paint = () => new Promise(r => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); })), round = v => Math.round(v * 10) / 10, now = () => performance.now();
    const med = async (k, f) => { const a = []; for (let i = 0; i < k; i++) { const t = now(); f(i); await paint(); a.push(now() - t); } a.sort((x, y) => x - y); return round(a[k >> 1]); }; const once = async f => { const t = now(); await f(); return round(now() - t); };
    const out = { shapes: N, links: p.edges.length }; out.open = await once(async () => { openDoc(d); await paint(); await paint(); }); await new Promise(r => setTimeout(r, 300));
    const R = svg.getBoundingClientRect(), at = { clientX: R.left + R.width / 2, clientY: R.top + R.height / 2, bubbles: true, cancelable: true };
    out.pan = await med(9, () => svg.dispatchEvent(new WheelEvent('wheel', { deltaX: 9, deltaY: 7, ...at }))); out.zoom = await med(7, i => svg.dispatchEvent(new WheelEvent('wheel', { deltaY: i % 2 ? -20 : 20, ctrlKey: true, ...at })));
    const drag = async n => { centerOn(n); await paint(); const el = document.querySelector(`[data-nid="${n.id}"]`), c = n.kind === 'container', q = c ? toScreen(n.x + 20, n.y + 10) : toScreen(n.x + n.w / 2, n.y + n.h / 2), ev = (t, x, y, tg = svg) => tg.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true, cancelable: true })); const x0 = n.x; ev('pointerdown', q.x, q.y, c ? el.querySelector('[pointer-events=all]') : el); ev('pointermove', q.x + 10, q.y + 10); await paint(); const v = await med(7, i => ev('pointermove', q.x + 12 + i * 3, q.y + 12 + i * 2)); if (n.x === x0) throw new Error('nothing moved'); ev('pointerup', q.x + 30, q.y + 30); await paint(); return v; };
    out.drag = await drag(pg().nodes.find(n => n.label === 's0-h3')); out.zoneDrag = await drag(pg().nodes.find(n => n.label === 'Site 0')); out.find = await once(() => findMatches('10.0.0.7')); out.check = await once(() => checkDiagram()); out.selectAll = await once(async () => { selectAll(); await paint(); }); selectOnly([]); out.svg = await once(() => exportSVG()); out.png = await once(() => exportPNG(1)); return out;
  }, N);
}
// Racks with 20 switches and panels each and 200 cords in each of them, between neighbours or criss-cross; with six racks 60 links between
// them as well. Dragging: from a pointer event to the painted frame.
async function measureCables(page, [name, racks, cross]) {
  return page.evaluate(async ([name, racks, cross]) => {
    const d = newDoc(), p = d.pages[0], was = doc, D = [], put = (id, label, x, y) => { const n = makeNode(LIB.find(i => i.id === id), 0, 0); Object.assign(n, { label, x, y }); p.nodes.push(n); return n; }; d.title = name; doc = d; let v = 7; const R = n => (v = v * 48271 % 2147483647) % n;
    try { for (let k = 0; k < racks; k++) { const r = put('z_rack', 'Rack ' + k, 300 + k * 600, 500); r.style.units = 42; r.h = 30 + 42 * 21; for (let i = 0, y = r.y + 28; i < 20; i++) { const n = put(i % 2 ? 'r_patch2u48' : 'r_sw1u48', `d${k}-${i}`, r.x + 20, y); y += n.h; D.push(n); } }
      const cord = (a, s, b, t, label, route) => { if (a === b) return; const e = makeEdge({ id: a.id, port: 'p' + s }, { id: b.id, port: 'p' + t }, { label }); e.route = route; p.edges.push(e); };
      for (let i = 0; i < racks * 200; i++) { const route = i % 2 ? 'ortho' : 'curved'; if (cross) { cord(D[i * 7 % 40], i % 24 * 2 + 1, D[(i * 13 + 1 + (i >> 3)) % 40], i % 23 * 2 + 2, 'C-' + i, route); continue; } const k = Math.floor(i / 200) * 20 + i % 10 * 2, j = Math.floor(i % 200 / 10); cord(D[k], j * 2 + 1, D[k + 1], j * 2 + 2, 'C-' + i, route); }
      if (racks > 2) for (let i = 0; i < 60; i++) cord(D[R(D.length)], 41 + i % 7, D[R(D.length)], 41 + i * 3 % 7, 'T-' + i, 'ortho'); } finally { doc = was; }
    const paint = () => new Promise(r => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); })), now = () => performance.now(), mid = a => Math.round(a.sort((x, y) => x - y)[a.length >> 1]), json = JSON.stringify(d), out = { page: name, cables: p.edges.length }; let T = [];
    for (let i = 0; i < 3; i++) { const t = now(); openDoc(JSON.parse(json)); await paint(); await paint(); T.push(now() - t); await new Promise(r => setTimeout(r, 200)); } out.open = mid(T);
    const drag = async label => { const n = pg().nodes.find(n => n.label === label), v = pg().view, R = svg.getBoundingClientRect(), c = center(n); selectOnly([]); v.z = .6; v.x = R.width / 2 - c.x * .6; v.y = R.height / 2 - c.y * .6; render(); await paint(); await paint(); const rackBar = n.kind === 'container', q = toScreen(n.x + (rackBar ? n.w / 2 : 3), rackBar ? n.y + 8 : n.y + n.h / 2), T = [];
      const go = (type, x, y) => (type === 'pointerdown' ? document.elementFromPoint(x, y) : svg).dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true })), x0 = n.x; go('pointerdown', q.x, q.y); go('pointermove', q.x + 8, q.y + 8); await paint();
      for (let i = 0; i < 21; i++) { const t = now(); go('pointermove', q.x + 10 + i * 4, q.y + 10 + i * 3); await paint(); T.push(now() - t); } if (n.x === x0) throw new Error(label + ' did not move'); go('pointerup', q.x + 90, q.y + 70); await paint(); await paint(); return mid(T); };
    out.dragDevice = await drag('d0-8'); out.dragRack = await drag('Rack 0');
    selectOnly([pg().nodes[7].id]); await new Promise(r => setTimeout(r, 200)); const f = document.querySelector('#propBody [data-k="label"]'); f.focus(); T = []; for (let i = 0; i < 11; i++) { f.value += 'x'; const t = now(); f.dispatchEvent(new InputEvent('input', { bubbles: true })); await paint(); T.push(now() - t); } out.typeName = mid(T); f.blur(); await paint();
    T = []; for (let i = 0; i < 3; i++) { const t = now(); exportSVG(); T.push(now() - t); } out.svg = mid(T); return out;
  }, [name, racks, cross]);
}
const CABLE_PAGES = [['2 racks, cords between neighbours', 2, false], ['2 racks, criss-cross', 2, true], ['6 racks, cords and links', 6, false]];
module.exports = { measure, measureCables };
if (require.main === module) (async () => { if (process.argv[2]) process.env.VISIONCHART_FILE = require('path').resolve(process.argv[2]); const { launch, openApp } = require('./test/lib'); const b = await launch(); const rows = []; if (process.argv[3] === 'cables') { for (const k of CABLE_PAGES) { const a = await openApp(b); rows.push(await measureCables(a.page, k)); await a.ctx.close(); } console.table(rows); await b.close(); return; } for (const N of (process.argv[3] || '100,500,1000,2000').split(',').map(Number)) { const a = await openApp(b); rows.push(await measure(a.page, N)); await a.ctx.close(); } console.table(rows); await b.close(); })();
