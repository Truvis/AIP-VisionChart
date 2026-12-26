#!/usr/bin/env node
// Goes through the whole app in one browser and prints what works. Meant for old and unusual browsers, so it
// needs no test runner and no recent Node, and it reports every check instead of stopping at the first.
//
//   node compat.js [chromium|firefox|webkit] [path of a browser executable]
//
// docs/BROWSERS.md explains how the minimum versions were found with it, using the browsers in Playwright's
// Docker images and original Chromium and Firefox builds.
'use strict';
const path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..'), file = process.env.VISIONCHART_FILE || path.join(root, 'dist', 'visionchart.html');
const engine = process.argv[2] || 'chromium', executablePath = process.argv[3] || undefined;
const ex = n => fs.readFileSync(path.join(root, 'examples', n), 'utf8');

// Each check runs in the page and returns true, or a text that says what is wrong.
const CHECKS = {
  'library, menus and page are drawn': () => document.querySelectorAll('#gNodes [data-nid]').length > 10 && document.querySelectorAll('#libList button').length > 50 && !!document.querySelector('#menus, #menubar, nav, header'),
  'dialogs cover the window': async () => { openAbout(); await new Promise(r => setTimeout(r, 60)); const s = document.querySelector('.scrim').getBoundingClientRect(), d = document.querySelector('.dlg').getBoundingClientRect(); closeDialog(); return s.width >= innerWidth - 20 && s.height >= innerHeight - 20 && d.width > 200 && d.left > 20 && d.top >= 0 ? true : 'backdrop ' + Math.round(s.width) + 'x' + Math.round(s.height) + ', dialog at ' + Math.round(d.left) + ',' + Math.round(d.top); },
  'panels stand side by side': () => { const l = document.querySelector('#lib, .lib, aside').getBoundingClientRect(), c = document.querySelector('#stage').getBoundingClientRect(); return c.width > 400 && c.height > 300 && l.right <= c.left + 2 ? true : 'library ends at ' + Math.round(l.right) + ', canvas starts at ' + Math.round(c.left) + ', canvas ' + Math.round(c.width) + 'x' + Math.round(c.height); },
  'import text': async E => { await importText(E.txt, 'a.txt'); return pg().nodes.length > 5; },
  'import CSV': async E => { await importText(E.csv, 'a.csv'); return pg().nodes.length === 59 || pg().nodes.length + ' items'; },
  'import Mermaid': async E => { await importText(E.mmd, 'a.mmd'); return pg().edges.length > 5; },
  'import homelab YAML': E => { hlyBuild(hlyRead(E.yaml, 'a.yaml'), 'replace'); return hlExtract({ scope: 'all' }).devices.length > 5; },
  'draw.io out and in, compressed': async () => { const x = exportDrawio(), n = pg().nodes.length; const u = new TextEncoder().encode('test'.repeat(500)); const z = await deflateRaw(u); if (z) { const b = await inflateBytes(z); if (b.length !== u.length) return 'inflate'; } if (inflateRawJS(new Uint8Array([75, 76, 74, 6, 0])).length !== 3) return 'built-in inflate'; await importText(x, 'a.drawio'); return doc.pages.some(p => p.nodes.length === n) || 'different number of shapes'; },
  'file chosen by the user': async E => { const f = new File([E.csv], 'net.csv'); return (await f.text()).length > 100; },
  'charts as code: PlantUML, Graphviz, D2, Mermaid': async () => { for (const [t, n] of [['@startuml\nnode "S 1" as s { \n [App] as a\n}\ncloud Net\nNet --> a : HTTPS\n@enduml', 'a.puml'], ['digraph { subgraph cluster_x { label="X"; a } a -> b [label="y"] }', 'a.dot'], ['z: Zone {\n a: App\n}\nz.a -> b: hi', 'a.d2'], ['sequenceDiagram\n A->>B: hi', 'a.mmd']]) { await importFile(new File([t], n)); if (pg().edges.length !== 1) return n + ': ' + pg().edges.length + ' connectors'; } return true; },
  'notes and drawings made of characters': async () => { await importText('fw01 is connected to core-sw via a 10G trunk.\nVLAN 20: db01, nas01\n- who pays?', 'a.txt'); const a = pg().nodes.length + '/' + pg().edges.length; await importText('+---+   +---+\n| A |-->| B |\n+---+   +---+', 'b.txt'); const b = pg().nodes.length + '/' + pg().edges.length; return a + ' ' + b === '6/1 2/1' || a + ' ' + b; },
  'files of other tools: SVG, GraphML, Excalidraw': async () => { for (const [t, n] of [['<svg xmlns="http://www.w3.org/2000/svg" width="400" height="100"><rect x="10" y="10" width="80" height="40" fill="#fff" stroke="#000"/><text x="50" y="34" text-anchor="middle">A</text><rect x="210" y="10" width="80" height="40" fill="#fff" stroke="#000"/><text x="250" y="34" text-anchor="middle">B</text><line x1="90" y1="30" x2="210" y2="30" stroke="#000"/></svg>', 'a.svg'], ['<graphml xmlns="http://graphml.graphdrawing.org/xmlns"><graph edgedefault="directed"><node id="a"/><node id="b"/><edge source="a" target="b"/></graph></graphml>', 'a.graphml'], [JSON.stringify({ type: 'excalidraw', elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 90, height: 50 }, { id: 'b', type: 'ellipse', x: 200, y: 0, width: 90, height: 50 }, { id: 'c', type: 'arrow', x: 90, y: 25, width: 110, height: 0, points: [[0, 0], [110, 0]], startBinding: { elementId: 'a' }, endBinding: { elementId: 'b' } }] }), 'a.excalidraw']]) { await importFile(new File([t], n)); if (pg().nodes.length !== 2 || pg().edges.length !== 1) return n + ': ' + pg().nodes.length + ' shapes, ' + pg().edges.length + ' connectors'; } return true; },
  'Word and Excel files read back': async E => { openDoc(newDoc()); await importText(E.csv, 'a.csv'); const R = await buildReport(true, 'none'), x = await rptXLSX(R), w = await rptDOCX(R); for (const [b, n] of [[x, 'r.xlsx'], [w, 'r.docx']]) { const k = doc.pages.length; await importFile(new File([b], n)); if (doc.pages.length <= k || !pg().nodes.length) return n + ': nothing'; } return true; },
  'boxes and lines in a picture': async E => { const c = document.createElement('canvas'); c.width = 600; c.height = 200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 200); x.lineWidth = 3; x.strokeRect(40, 50, 140, 80); x.strokeRect(400, 50, 140, 80); x.beginPath(); x.moveTo(180, 90); x.lineTo(400, 90); x.stroke(); await shapesFromPicture(new File([await new Promise(r => c.toBlob(r))], 'p.png')); const n = pg().nodes.filter(o => o.type !== 'image').length, e = pg().edges.length; closeDialog(); await importText(E.csv, 'a.csv'); return n === 2 && e === 1 || n + ' shapes, ' + e + ' connectors'; },   // the next checks want a full page
  'undo and redo': () => { const a = JSON.stringify(pg().nodes); insertItem(LIB[0], 50, 50); undo(); const same = JSON.stringify(pg().nodes) === a; redo(); return same && JSON.stringify(pg().nodes) !== a; },
  'auto layout': () => { sel.clear(); autoLayout('layered', 'LR'); return true; },
  'find, check and network report': () => { findAll('10', '11', { scope: 'all', where: 'both', field: '*' }); checkDiagram(); networkIssues(); openNetReport(); const ok = !!document.querySelector('.scrim'); closeDialog(); return ok; },
  'inspector and every menu': () => { selectAll(); renderProps(); sel.clear(); selChanged(); for (const m of MENUS) for (const i of m[1]()) if (i && i.dis) i.dis(); return true; },
  'themes': () => { const t = document.documentElement.getAttribute('data-theme'); setTheme('dark'); render(); setTheme(t || 'light'); return true; },
  'export SVG': () => !new DOMParser().parseFromString(exportSVG(), 'text/xml').querySelector('parsererror'),
  'export PNG': async () => { const b = await exportPNG(1); return b.size > 5000 || b.size + ' bytes'; },
  'export Word, Excel, PDF, RTF, HTML': async () => { const R = await buildReport(true, 'none'); const s = [(await rptDOCX(R)).size, (await rptXLSX(R)).size, (await rptPDF(R)).size, rptRTF(R).length, rptHTML(R, true).length]; return s.every(n => n > 3000) || s.join(); },
  'visual reports': async () => { for (const style of ['board', 'poster', 'catalogue', 'ipplan']) for (const theme of ['midnight', 'light']) if (!vrBuild(Object.assign({}, VR_DEFAULT, { style, theme })).svg) return style; const v = vrBuild(Object.assign({}, VR_DEFAULT)); const c = await vrPNG(v.svg, v.w, v.h, 1); return c.width > 500; },
  'hide before sharing': () => { const t = withRedaction('all', () => JSON.stringify(doc)); return !/example\.com|10\.20\.10\./.test(t); },
  'autosave': () => { doc.title = 'compat'; commit(); saveLocal(); return JSON.parse(localStorage.getItem('patchbay.doc')).title === 'compat' || 'not stored'; },
};
(async () => {
  let pw; try { pw = require('playwright'); } catch (_) { pw = require('playwright-core'); }
  const out = []; const say = (name, r) => { out.push([name, r]); console.log((r === true ? 'ok    ' : 'FAIL  ') + name + (r === true ? '' : ': ' + String(r).slice(0, 300))); };
  const b = await pw[engine].launch({ executablePath, args: engine === 'chromium' ? ['--no-sandbox'] : [] });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(15000);
  const ua = await p.evaluate(() => navigator.userAgent); console.log(engine + ' ' + (/Firefox\/[\d.]+|Chrome\/[\d.]+|Version\/[\d.]+/.exec(ua) || [ua])[0].replace('Version', 'Safari'));
  // VISIONCHART_HTTP=1: over HTTP on this machine instead of from disk.
  let url = 'file://' + file; if (process.env.VISIONCHART_HTTP) { const s = require('http').createServer((q, r) => { r.setHeader('Content-Type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(file)); }); await new Promise(r => s.listen(0, '127.0.0.1', r)); s.unref(); url = 'http://127.0.0.1:' + s.address().port + '/'; }
  await p.goto(url); const up = await p.waitForFunction(() => typeof openExamples !== 'undefined' && !document.getElementById('start').hidden).then(() => p.evaluate(() => { openExamples(); })).then(() => true, () => 'the app does not start: ' + (errors[0] || 'nothing is drawn'));
  say('start', up);
  if (up === true) {
    const E = { txt: ex('topology.txt'), csv: ex('enterprise-network.csv'), mmd: ex('hybrid-platform.mmd'), yaml: ex('architecture-board.yaml') };
    for (const name of Object.keys(CHECKS)) say(name, await p.evaluate(`(async E => { try { closeDialog(); return await (${CHECKS[name]})(E); } catch (e) { return String(e && e.message || e); } })(${JSON.stringify(E)})`).catch(e => e.message.split('\n')[0]));
    // Real input: draw a rectangle with a label, drag it, delete it.
    const hand = await (async () => {
      const count = () => p.evaluate(() => pg().nodes.length); await p.evaluate(() => { closeDialog(); doc.pages.push(newPage('hand')); switchPage(doc.pages.length - 1); commit(); }); const box = await p.evaluate(() => { const r = document.querySelector('#stage').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
      await p.keyboard.press('r'); await p.mouse.move(box.x - 60, box.y - 40); await p.mouse.down(); await p.mouse.move(box.x + 40, box.y + 30, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(150); await p.keyboard.type('Web 01'); await p.mouse.click(box.x + 250, box.y + 200); await p.waitForTimeout(80);
      const a = await p.evaluate(() => [pg().nodes.length, pg().nodes[0] && pg().nodes[0].label, pg().nodes[0] && pg().nodes[0].x]); if (a[0] !== 1 || a[1] !== 'Web 01') return 'drawing or typing: ' + JSON.stringify(a); await p.mouse.move(box.x - 10, box.y - 20); await p.mouse.down(); await p.mouse.move(box.x + 90, box.y - 20, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(80);
      const x = await p.evaluate(() => pg().nodes[0].x); if (x <= a[2]) return 'dragging: ' + a[2] + ' to ' + x; await p.keyboard.press('Delete'); return (await count()) === 0 || 'deleting'; })().catch(e => e.message.split('\n')[0]); say('draw, type, drag and delete by hand', hand);
    await p.evaluate(() => { doc.title = 'kept'; commit(); saveLocal(); }).catch(() => {}); await p.reload(); say('the diagram is back after a reload', await p.waitForFunction(() => doc.title === 'kept' && document.querySelector('#gNodes')).then(() => true, () => 'not restored'));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT }); say('no script errors', errors.length ? errors.slice(0, 4).join(' | ') : true);
  }
  await b.close(); const bad = out.filter(x => x[1] !== true).length; console.log(`${out.length - bad} of ${out.length} checks pass`); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL  ' + e.message.split('\n').slice(0, 6).join(' ')); process.exit(2); });
