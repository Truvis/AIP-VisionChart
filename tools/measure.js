#!/usr/bin/env node
// Measures how long the usual actions take on large networks, with real input events in Chromium.
//
//   node tools/measure.js [path/to/visionchart.html] [100,500,1000,2000]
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
module.exports = { measure };
if (require.main === module) (async () => { if (process.argv[2]) process.env.VISIONCHART_FILE = require('path').resolve(process.argv[2]); const { launch, openApp } = require('./test/lib'); const b = await launch(); const rows = []; for (const N of (process.argv[3] || '100,500,1000,2000').split(',').map(Number)) { const a = await openApp(b); rows.push(await measure(a.page, N)); await a.ctx.close(); } console.table(rows); await b.close(); })();
