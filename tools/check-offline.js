#!/usr/bin/env node
// Live no-network test: drives the app through its features in Chromium and fails if anything
// reaches for the network. Exits 1 on any finding.
//
//   node tools/check-offline.js [path/to/visionchart.html] [path/to/example.yaml]
//   (defaults: dist/visionchart.html and examples/homelab-example.yaml)
//
// The page is tested four ways:
//   A  served by a local HTTP server, CSP on (as deployed)      B  served, CSP removed
//   C  opened from disk with the network switched off           D  from disk, CSP removed, network off
// Runs B and D matter most: with the CSP gone nothing is blocked, so zero requests there means the
// app never even tries. Evidence collected:
//   - every request the page makes (except the page itself, data: and blob:), WebSockets, pop-ups
//   - CSP violation events, page errors, console errors
//   - the local server's own log (every request it receives, including ones the browser makes for
//     the page, such as /favicon.ico)
//   - Chromium's network log for the whole session, which also records DNS lookups, sockets and
//     speculative preconnects that the page never sees
// Before each sweep the test hovers over the links a user could click (ATT&CK references and a
// shape's URL) without clicking them, to catch speculative DNS lookups or preconnects.
const { launch } = require('./test/lib');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');

const root = path.join(__dirname, '..');
const distF = process.argv[2] || path.join(root, 'dist', 'visionchart.html');
const yamlF = process.argv[3] || path.join(root, 'examples', 'homelab-example.yaml');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'visionchart-offline-'));
const page0 = fs.readFileSync(distF, 'utf8');
const cspRe = /<meta http-equiv="Content-Security-Policy"[^>]*>\n?/;
const noCsp = page0.replace(cspRe, '');
const yamlText = fs.readFileSync(yamlF, 'utf8');
fs.writeFileSync(path.join(work, 'visionchart.html'), page0);
fs.writeFileSync(path.join(work, 'nocsp.html'), noCsp);
const problems = [];

// ---------- local web server that logs every request ----------
const serverLog = []; let current = 'startup';
const server = http.createServer((req, res) => {
  serverLog.push({ run: current, url: req.url });
  const body = req.url === '/a/visionchart.html' ? page0 : req.url === '/b/nocsp.html' ? noCsp : null;
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
});

// ---------- the feature sweep (runs inside the page) ----------
async function sweep(yaml) {
  const R = [];
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const step = async (name, fn) => {
    try { const v = await fn(); R.push([name, 'ok', v === undefined ? '' : String(v)]); }
    catch (e) { R.push([name, 'FAIL', String(e && e.message || e)]); }
    try { closeDialog(); closeFloating(); } catch (_) {}
  };
  const dlg = (name, open, wait = 200) => step('dialog: ' + name, async () => { open(); await sleep(wait); if (!document.querySelector('.scrim')) throw new Error('dialog did not open'); });
  await dlg('export', () => openExport());
  await dlg('reports / inventory', () => openReports('inv'));
  await dlg('reports / STRIDE', () => openReports('stride'));
  await dlg('reports / ATT&CK', () => openReports('attack'));
  await dlg('templates', () => openTemplates(), 600);
  await dlg('themes', () => openThemes());
  await dlg('theme maker', () => openThemeMaker(null));
  await dlg('keyboard shortcuts', () => openKeymap());
  await dlg('help', () => openHelp());
  await dlg('about', () => openAbout());
  await dlg('check diagram', () => openCheck());
  await dlg('network report', () => openNetReport('addr'));
  await dlg('report builder (live preview)', () => openReportBuilder(), 1500);
  await dlg('visual report (poster preview)', () => openVisualReport(), 2500);
  await dlg('import from image', () => openImageImport());
  await dlg('YAML import preview', () => openYamlImport(yaml, 'example.yaml'), 400);
  await dlg('YAML export', () => openYamlExport());
  await dlg('homelab details', () => openHomelabDetails());
  await dlg('icon sets', () => openIconSets());
  await dlg('find & replace', () => openFind());
  await dlg('import CSV', () => openImportCSV());
  await dlg('import from text', () => openFromText());
  await dlg('save a copy', () => saveCopy());
  await dlg('saved copies', () => openSaved());
  await step('new diagram, start panel, examples', () => { newWorkspace(); const seen = !document.getElementById('start').hidden; openExamples(); return seen && pg().nodes.length; });
  await step('export SVG (fonts embedded)', () => exportSVG(pg(), { fonts: true }).length);
  await step('export PNG', async () => (await exportPNG(2, false)).size);
  await step('export CSV', () => exportCSV().length);
  await step('export Mermaid', () => exportMermaid().length);
  await step('export Markdown', () => exportMarkdown().length);
  await step('export draw.io', () => exportDrawio().length);
  await step('export homelab YAML', () => hlyExportText('all').length);
  await step('report model with pictures', async () => { window.__R = await buildReport(true); return window.__R.sections.length; });
  await step('report PDF', async () => (await rptPDF(window.__R)).size);
  await step('report Word', async () => (await rptDOCX(window.__R)).size);
  await step('report RTF', () => rptRTF(window.__R).length);
  await step('report Excel', async () => (await rptXLSX(window.__R)).size);
  await step('report HTML', () => rptHTML(window.__R, true).length);
  await step('report Markdown / JSON / CSV zip', async () => rptMD(window.__R).length + rptJSON(window.__R).length + (await makeZip(rptCSVfiles(window.__R))).size);
  await step('report styles: board, catalogue, IP plan', () => ['board', 'catalogue', 'ipplan'].map(style => vrBuild(Object.assign({}, vrSettings(), { style, scope: 'all' })).svg.length).join(' / '));
  await step('redacted exports', () => [exportCSV, exportDrawio, exportMarkdown].map(f => withRedaction('all', f).length).join(' / '));
  await step('poster SVG / PNG / PDF', async () => {
    const v = vrBuild(Object.assign({}, vrSettings(), { style: 'poster', scope: 'all' })); const c = await vrPNG(v.svg, v.w, v.h, 1);
    const jb = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
    return vrStandalone(v.svg).length + ' / ' + vrPDF(new Uint8Array(await jb.arrayBuffer()), v.w, v.h, 'p').size; });
  await step('download through the app (blob URL)', async () => { await offer('sweep.json', JSON.stringify(doc)); });
  await step('YAML import (example)', () => hlyBuild(hlyRead(yaml, 'example.yaml'), 'add').pages);
  await step('draw.io round trip', async () => { await importDrawio(exportDrawio(), 'roundtrip'); return doc.pages.length; });
  await step('draw.io compressed page', async () => {
    const x = exportDrawio(); const gm = x.slice(x.indexOf('<mxGraphModel'), x.indexOf('</mxGraphModel>') + 15);
    const z = new Uint8Array(await new Response(new Blob([new TextEncoder().encode(encodeURIComponent(gm))]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    let bin = ''; z.forEach(b => bin += String.fromCharCode(b));
    await importDrawio(`<mxfile><diagram name="compressed">${btoa(bin)}</diagram></mxfile>`, 'compressed'); return doc.pages.length; });
  await step('CSV import', () => { importCSV(exportCSV(), 'inventory'); return doc.pages.length; });
  await step('homelab.json import', () => hlyBuild(hlyFromHomelabJson({ schemaVersion: 3, nodes: [{ kind: 'device', id: 'a', name: 'a', role: 'switch', url: 'https://example.com' }, { kind: 'device', id: 'b', name: 'b', icons: ['x'] }], links: [{ kind: 'cable', a: { node: 'a' }, b: { node: 'b' } }], icons: { x: '<svg/>' } }), 'add').pages);
  await step('Mermaid import', () => { buildFromMermaid(exportMermaid(), true); return doc.pages.length; });
  await step('text import', () => { buildFromText('fw01 [firewall] 10.0.0.1\nfw01 -> sw : trunk\nsw -- nas', true); return doc.pages.length; });
  await step('icon set from a .zip (IndexedDB)', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
    const zip = await makeZip([['Pack/Router.svg', svg + ' '.repeat(600)], ['Pack/Switch.svg', svg]]);
    const set = await importIconFiles([new File([zip], 'pack.zip')]); return set && set.icons.length; });
  await step('image import', async () => {
    const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(0, 0, 20, 20);
    const b = await new Promise(r => c.toBlob(r, 'image/png')); const before = pg().nodes.length;
    readImage(new File([b], 'pic.png', { type: 'image/png' })); await sleep(600); return pg().nodes.length - before; });
  await step('all themes', () => { for (const t of THEMES) setTheme(t.id); setTheme('system'); return THEMES.length; });
  await step('present mode', async () => { present(true); await sleep(300); presStep(1); presStep(-1); present(false); });
  await step('drill-down and back', () => {
    switchPage(doc.pages.findIndex(p => p.nodes.some(x => x.kind === 'icon' && !x.data?.link)));
    const n = pg().nodes.find(x => x.kind === 'icon' && !x.data?.link); const before = doc.pages.length;
    drillInto(n); const made = doc.pages.length - before; goBack(); return made + ' page made'; });
  await step('find & replace search', () => findAll('a', null, { scope: 'all', where: 'both' }).length);
  await step('check diagram', () => checkDiagram().length);
  await step('print (browser dialog stubbed)', async () => { printDiagram(true); await sleep(200); window.dispatchEvent(new Event('afterprint')); if (!window.__printed) throw new Error('print not reached'); });
  await step('autosave of a large document to IndexedDB', async () => {
    pg().nodes[0].data.notes = 'x'.repeat(12e6); commit(); await sleep(3000);
    if (!/"idb":1/.test(localStorage.getItem('patchbay.doc') || '')) throw new Error('did not move to IndexedDB'); });
  await step('undo / redo', () => { undo(); redo(); return hist.undo.length; });
  return R;
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const netlog = path.join(work, 'netlog.json');
  const browser = await launch({ args: ['--log-net-log=' + netlog, '--net-log-capture-mode=Everything'] });
  console.log(`check-offline: ${path.relative(process.cwd(), distF) || distF} in Chromium ${browser.version()}`);
  const runs = [
    { id: 'A', what: 'served over HTTP, CSP on (as deployed)', url: `http://127.0.0.1:${port}/a/visionchart.html`, offline: false },
    { id: 'B', what: 'served over HTTP, CSP removed', url: `http://127.0.0.1:${port}/b/nocsp.html`, offline: false },
    { id: 'C', what: 'from disk, network off, CSP on', url: 'file://' + path.join(work, 'visionchart.html'), offline: true },
    { id: 'D', what: 'from disk, network off, CSP removed', url: 'file://' + path.join(work, 'nocsp.html'), offline: true },
  ];
  for (const run of runs) {
    current = run.id;
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, offline: run.offline });
    await ctx.addInitScript(() => {
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI), true);
      window.__printed = 0; window.print = () => { window.__printed++; };
    });
    const page = await ctx.newPage();
    const ev = { requests: [], consoleErrors: [], warnings: [], pageErrors: [], downloads: [] };
    const self = u => u === run.url || u.startsWith('data:') || u.startsWith('blob:');
    page.on('request', r => { if (!self(r.url())) ev.requests.push(r.url()); });
    page.on('websocket', w => ev.requests.push('websocket ' + w.url()));
    page.on('popup', p => ev.requests.push('popup ' + p.url()));
    page.on('console', m => { if (m.type() === 'error') ev.consoleErrors.push(m.text()); if (m.type() === 'warning') ev.warnings.push(m.text()); });
    page.on('pageerror', e => ev.pageErrors.push(e.message));
    page.on('download', d => ev.downloads.push(d.url()));
    await page.goto(run.url);
    await page.waitForFunction(() => document.querySelectorAll('#gNodes [data-nid]').length > 0 || !document.getElementById('start').hidden, null, { timeout: 60000 });
    await page.evaluate(() => { if (blankDoc()) openExamples(); });
    await page.waitForTimeout(800);
    // hover (never click) the links a user could follow
    await page.evaluate(() => { repScope = 'all'; openReports('attack'); });   // the example with techniques is not on the first page
    const atk = page.locator('a[href^="https://attack.mitre.org"]');
    const nAtk = await atk.count();
    if (!nAtk) problems.push(`${run.id}: no ATT&CK links found to hover (the hover test did not run)`);
    else { await atk.first().hover(); await page.mouse.move(5, 5); await atk.nth(Math.min(1, nAtk - 1)).hover(); await page.waitForTimeout(2000); }
    await page.evaluate(() => { closeDialog(); const n = pg().nodes.find(x => x.kind === 'icon'); n.data.url = 'https://example.com/runbook'; selectOnly([n.id]); propTab.node = 'data'; openPanel('props'); renderProps(); });
    const lnk = page.locator('#propBody a[href="https://example.com/runbook"]');
    if (!(await lnk.count())) problems.push(`${run.id}: shape link button not found (the hover test did not run)`);
    else { await lnk.hover(); await page.waitForTimeout(2000); }
    const steps = await page.evaluate(sweep, yamlText);
    await page.waitForTimeout(1500);
    const csp = await page.evaluate(() => window.__csp);
    await ctx.close();
    const failed = steps.filter(s => s[1] !== 'ok');
    console.log(`${run.id}  ${run.what}: ${steps.length - failed.length}/${steps.length} steps ok, ${ev.requests.length} requests, ${csp.length} CSP violations, ${ev.pageErrors.length + ev.consoleErrors.length} errors, downloads ${ev.downloads.map(u => u.split(':')[0] + ':').join(' ') || 'none'}`);
    for (const w of new Set(ev.warnings)) console.log('     warning: ' + w.slice(0, 160));
    for (const s of failed) problems.push(`${run.id}: step "${s[0]}" failed: ${s[2]}`);
    for (const u of ev.requests) problems.push(`${run.id}: the page requested ${u}`);
    for (const v of csp) problems.push(`${run.id}: CSP blocked ${v}`);
    for (const e of [...ev.pageErrors, ...ev.consoleErrors]) problems.push(`${run.id}: error: ${e.slice(0, 200)}`);
    for (const u of ev.downloads) if (!u.startsWith('blob:')) problems.push(`${run.id}: download from ${u}`);
  }
  await browser.close();
  server.close();

  // the server must have seen exactly one request per served run: the page itself
  const pageLoads = serverLog.filter(e => (e.run === 'A' && e.url === '/a/visionchart.html') || (e.run === 'B' && e.url === '/b/nocsp.html'));
  for (const e of serverLog) if (!pageLoads.includes(e)) problems.push(`server received an extra request in run ${e.run}: ${e.url}`);
  if (pageLoads.length !== 2) problems.push(`server saw ${pageLoads.length} page loads, expected 2`);
  console.log(`server log: ${serverLog.length} requests (${serverLog.map(e => e.run + ' ' + e.url).join(', ')})`);

  // Chromium's network log: the only host touched may be the local server
  let log = fs.readFileSync(netlog, 'utf8');
  try { log = JSON.parse(log); } catch (_) { log = JSON.parse(log.trim().replace(/,?\s*$/, '') + ']}'); }
  // numeric event and source types -> names, from the constants block at the top of the log
  const evName = {}, srcName = {};
  for (const [k, v] of Object.entries((log.constants && log.constants.logEventTypes) || {})) evName[v] = k;
  for (const [k, v] of Object.entries((log.constants && log.constants.logSourceType) || {})) srcName[v] = k;
  const hosts = new Map();   // host -> every event that named it: { type, source type, source id, raw value }
  const visit = (x, e) => {
    if (Array.isArray(x)) return x.forEach(y => visit(y, e));
    if (!x || typeof x !== 'object') return;
    for (const [k, v] of Object.entries(x)) {
      if (typeof v === 'string' && (/^(https?|wss?|ftp):\/\//.test(v) || ['host', 'hostname', 'address'].includes(k))) {
        const h = v.replace(/^[a-z]+:\/\//, '').split(/[\/\s]/)[0].replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
        if (!hosts.has(h)) hosts.set(h, []);
        hosts.get(h).push({ type: evName[e.type] || String(e.type), src: srcName[e.source && e.source.type] || '?', id: e.source && e.source.id, raw: v });
      } else visit(v, e);
    }
  };
  for (const e of log.events) visit(e.params, e);

  // One exception, allowed only in exactly this form: Chromium's IPv6 reachability probe.
  // Every host resolver request starts by checking whether IPv6 is globally reachable
  // (STATE_IPV6_REACHABILITY in net/dns/host_resolver_manager_request_impl.cc), and it does so
  // before IP literals are short-circuited, so loading the page from http://127.0.0.1 in runs A
  // and B is enough to trigger it. The check opens a UDP socket and ConnectAsync()s it to
  // kIPv6ProbeAddress, Google Public DNS 2001:4860:4860::8888, on kGloballyReachableCheckPort 443,
  // then reads the socket's local address; it never sends (net/dns/host_resolver_manager.cc).
  // connect() on a UDP socket only chooses a route. It appears only on machines with an IPv6
  // stack (GitHub's runners have one) and does not depend on the page. The address is allowed
  // only if the log also has the resolver's own reachability-check event, every mention of it is
  // exactly [2001:4860:4860::8888]:443, and no socket that mentions it sent or received anything.
  // Any other form, port or traffic still fails the check.
  const PROBE = '2001:4860:4860::8888', PROBE_EP = '[2001:4860:4860::8888]:443';
  const isProbe = list => {
    if (!log.events.some(e => evName[e.type] === 'HOST_RESOLVER_MANAGER_IPV6_REACHABILITY_CHECK')) return false;
    if (!list.every(x => x.raw === PROBE_EP)) return false;
    const ids = new Set(list.map(x => x.id));
    return !log.events.some(e => e.source && ids.has(e.source.id) && /BYTES_SENT|BYTES_RECEIVED|SEND_ERROR|RECEIVE_ERROR|_SEND_TO|_WRITE/.test(evName[e.type] || ''));
  };
  const describe = list => [...new Set(list.map(x => `${x.src}/${x.type} ${x.raw}`))].slice(0, 8).join('; ');
  for (const [h, list] of hosts) {
    if (['127.0.0.1', 'localhost'].includes(h)) continue;
    if (h === PROBE && isProbe(list)) {
      console.log(`network log: allowed Chromium's IPv6 reachability probe: ${list.length} mention(s) of ${PROBE_EP} on ${new Set(list.map(x => x.id)).size} socket(s), no data sent or received`);
      continue;
    }
    problems.push(`Chromium's network log shows contact with ${h} (${describe(list)})`);
  }
  console.log(`network log: ${log.events.length} events, hosts: ${[...hosts.keys()].join(', ') || 'none'}`);

  fs.rmSync(work, { recursive: true, force: true });
  if (problems.length) { console.log(`FAIL: ${problems.length} finding(s)`); for (const p of problems) console.log('  ✗ ' + p); process.exit(1); }
  console.log('PASS: no requests, no CSP violations, no errors; nothing but the page itself crossed the network');
})().catch(e => { console.error(e); server.close(); process.exit(1); });
