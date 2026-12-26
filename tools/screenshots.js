#!/usr/bin/env node
// Regenerates the README screenshots in docs/screenshots/. Development only; nothing here ships.
//
//   node tools/screenshots.js [path/to/visionchart.html] [path/to/homelab.yaml] [out dir]
//   ONLY=board,import node tools/screenshots.js         (just these)
//   VC_URL=… VC_TEST_PASSWORD=… ONLY=server node tools/screenshots.js   (the version history, from a server)
//   (defaults: dist/visionchart.html, examples/homelab-example.yaml, docs/screenshots)
//
// Each picture is taken in a fresh, offline browser context at 1440 x 900 CSS pixels and
// deviceScaleFactor 2. The app is driven through the same global functions its own menus call
// (openTemplates, openCheck, showTrace, hlyBuild, openVisualReport…), so the pictures show real
// behaviour, not mock-ups. The script fails if any page makes a network request.
const { launch } = require('./test/lib');
const fs = require('fs'), path = require('path');

const root = path.join(__dirname, '..');
const distF = process.argv[2] || path.join(root, 'dist', 'visionchart.html');
const yamlF = process.argv[3] || path.join(root, 'examples', 'homelab-example.yaml');
const outDir = process.argv[4] || path.join(root, 'docs', 'screenshots');
const yaml = fs.readFileSync(yamlF, 'utf8');
fs.mkdirSync(outDir, { recursive: true });

const W = 1440, H = 900, SCALE = 2;
const problems = [];

// A fresh context per picture, so autosave from one shot never leaks into the next.
async function fresh(browser, scheme = 'light', empty = false) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE, colorScheme: scheme, offline: true });
  const page = await ctx.newPage();
  const reqs = [];
  page.on('request', r => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) reqs.push(u); });
  page.on('pageerror', e => problems.push('page error: ' + e.message));
  await page.goto('file://' + path.resolve(distF));
  await page.waitForFunction(() => !document.getElementById('start').hidden, null, { timeout: 60000 });
  if (empty) return { ctx, page, reqs };
  await page.evaluate(() => openExamples());
  await page.waitForFunction(() => document.querySelectorAll('#gNodes [data-nid]').length > 0);
  await page.waitForTimeout(600);
  return { ctx, page, reqs };
}

// Make a one-page document from a template (so checks only see that page), optionally hide the
// shape library to give the canvas more room, then fit the page to the window.
async function loadTemplate(page, id, theme, opts = {}) {
  await page.evaluate(([id, theme, opts]) => {
    closeDialog(); closeFloating();
    const t = TEMPLATES.find(x => x.id === id);
    // A diagram of its own, or the VLAN names of the examples would stay.
    const d = newDoc(); d.title = t.name; openDoc(d); doc.pages = [t.build()]; doc.active = 0;
    sel.clear(); commit(); refreshAll(); selChanged();
    setTheme(theme);
    if (opts.nolib) document.querySelector('#main').classList.add('nolib');
  }, [id, theme, opts]);
  await page.waitForTimeout(400);
  await page.evaluate(() => fit());
  await page.waitForTimeout(500);
}

// Messages are gone after a few seconds and would only cover the drawing.
const snap = (page, name) => page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove())).then(() => page.screenshot({ path: path.join(outDir, name + '.png') }));

const shots = {
  // What somebody sees who opens the file for the first time.
  async start(b) {
    const { ctx, page, reqs } = await fresh(b, 'light', true);
    await page.waitForFunction(() => document.querySelectorAll('#start .stpic svg').length > 5); await page.waitForTimeout(400);
    await snap(page, 'start'); await ctx.close(); return reqs;
  },
  // The example document, full interface.
  async overview(b) {
    const { ctx, page, reqs } = await fresh(b);
    await page.evaluate(() => { setTheme('light'); switchPage(0); fit(); });
    await page.waitForTimeout(700);
    await snap(page, 'overview'); await ctx.close(); return reqs;
  },
  async templates(b) {
    const { ctx, page, reqs } = await fresh(b);
    await page.evaluate(() => { setTheme('light'); openTemplates(); });
    await page.waitForTimeout(1200);
    await snap(page, 'templates'); await ctx.close(); return reqs;
  },
  // Office template, firewall selected, inspector on the Data tab (VLANs, IP, interfaces).
  async vlans(b) {
    const { ctx, page, reqs } = await fresh(b);
    await loadTemplate(page, 'office', 'light', { nolib: true });
    await page.evaluate(() => {
      const n = pg().nodes.find(x => x.ifaces && x.ifaces.length);
      selectOnly([n.id]); propTab.node = 'data'; openPanel('props'); renderProps();
    });
    await page.waitForTimeout(400);
    // the floating selection toolbar would cover the diagram; hide it for the picture only
    await page.evaluate(() => { const t = document.getElementById('ctxbar'); if (t) t.style.visibility = 'hidden'; });
    await snap(page, 'vlans'); await ctx.close(); return reqs;
  },
  // Homelab template with three typical mistakes added, then Check diagram.
  async checks(b) {
    const { ctx, page, reqs } = await fresh(b);
    await loadTemplate(page, 'homelab', 'light');
    const found = await page.evaluate(() => {
      const by = l => pg().nodes.find(x => x.label === l);
      by('Media server').data.ip = by('NAS').data.ip;   // a copy-pasted address
      by('Smart plug').data.ip = '10.10.20.50';          // an IoT device given a Services address
      const e = pg().edges.find(x => x.t && x.t.id);     // a cable left unattached
      const n = pg().nodes.find(x => x.id === e.t.id); e.t = { x: n.x + n.w + 140, y: n.y + 30 };
      commit(); openCheck();
      return checkDiagram().filter(i => i.sev !== 'info').map(i => i.sev + ': ' + i.msg);
    });
    console.log('  checks reported:\n    ' + found.join('\n    '));
    await page.waitForTimeout(700);
    await snap(page, 'checks'); await ctx.close(); return reqs;
  },
  // Rack template, framed on the racks (its help note is left out of the picture).
  async rack(b) {
    const { ctx, page, reqs } = await fresh(b);
    await loadTemplate(page, 'rack', 'light', { nolib: true });
    await page.evaluate(() => {
      pg().nodes = pg().nodes.filter(n => !/^Drop rack/.test(n.label || '')); requestRender();
      const r = unionBox(pg().nodes.map(labelBox)); fit({ x: r.x - 40, y: r.y - 40, w: r.w + 80, h: r.h + 80 });
    });
    await page.waitForTimeout(500);
    await snap(page, 'rack'); await ctx.close(); return reqs;
  },
  // Structured cabling template, tracing the cable with the most hops (through the patch panel).
  async cabling(b) {
    const { ctx, page, reqs } = await fresh(b);
    await loadTemplate(page, 'cabling', 'light', { nolib: true });
    await page.evaluate(() => {
      let best = null, most = -1;
      for (const e of pg().edges) { const t = traceEdge(e); const n = (t && (t.hops || t).length) || 0; if (n > most) { most = n; best = e; } }
      showTrace(best);
    });
    await page.waitForTimeout(800);
    await snap(page, 'cabling'); await ctx.close(); return reqs;
  },
  // examples/homelab-example.yaml imported, then the visual report (poster) dialog.
  async homelab(b) {
    const { ctx, page, reqs } = await fresh(b);
    await page.evaluate(y => {
      setTheme('light');
      hlyBuild(hlyRead(y, 'homelab-example.yaml'), 'replace');
      document.querySelector('#main').classList.add('nolib');
    }, yaml);
    await page.waitForTimeout(400);
    await page.evaluate(() => fit());
    await page.waitForTimeout(600);
    await snap(page, 'homelab');
    await page.evaluate(() => { localStorage.setItem('patchbay.visualReport', JSON.stringify({ style: 'poster', theme: 'dark' })); openVisualReport(); });
    await page.waitForTimeout(2500);
    await snap(page, 'poster'); await ctx.close(); return reqs;
  },
  // The three other report styles, as they are exported (1x: they are 1800 to 2000 pixels wide).
  async board(b) {
    const { ctx, page, reqs } = await fresh(b); const y = fs.readFileSync(path.join(root, 'examples', 'architecture-board.yaml'), 'utf8');
    const out = await page.evaluate(async y => { hlyBuild(hlyRead(y, 'architecture-board.yaml'), 'replace'); await vrFontsReady(); return ['board', 'catalogue', 'ipplan'].map(style => { const v = vrBuild(Object.assign({}, VR_DEFAULT, { style, theme: 'midnight' })); return [style, v.w, v.h, vrStandalone(v.svg)]; }); }, y);
    for (const [style, w, h, svg] of out) {
      const c2 = await b.newContext({ viewport: { width: w, height: h }, offline: true }), p2 = await c2.newPage(); await p2.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`); await p2.waitForTimeout(400);
      await p2.screenshot({ path: path.join(outDir, `report-${style}.png`) }); await c2.close(); }
    await page.evaluate(() => { document.querySelector('#main').classList.add('nolib'); openVisualReport(); }); await page.waitForTimeout(1500);
    await snap(page, 'report-dialog'); await ctx.close(); return reqs;
  },
  // examples/enterprise-network.csv straight after import.
  async import(b) {
    const { ctx, page, reqs } = await fresh(b);
    await page.evaluate(async t => { setTheme('light'); const d = newDoc(); d.title = 'Enterprise network'; openDoc(d); await importText(t, 'enterprise-network.csv'); document.querySelector('#main').classList.add('nolib', 'noprops'); document.querySelectorAll('.toast').forEach(x => x.remove()); }, fs.readFileSync(path.join(root, 'examples', 'enterprise-network.csv'), 'utf8'));
    await page.waitForTimeout(500); await page.evaluate(() => { fit(); document.querySelector('#hint').innerHTML = ''; }); await page.waitForTimeout(500);
    await snap(page, 'import'); await ctx.close(); return reqs;
  },
  // Attack path template in the "SOC night" theme.
  async threat(b) {
    const { ctx, page, reqs } = await fresh(b, 'dark');
    await loadTemplate(page, 'attack', 'socnight', { nolib: true });
    await snap(page, 'threat'); await ctx.close(); return reqs;
  },
};

// Version history in the Docker deployment. Only taken when a server is given.
if (process.env.VC_URL) shots.server = async b => {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE }), page = await ctx.newPage(); await page.goto(process.env.VC_URL); await page.fill('#srvPw', process.env.VC_TEST_PASSWORD); await page.click('#srvPwGo'); await page.waitForSelector('.scrim', { state: 'detached' });
  await page.evaluate(async t => { const d = newDoc(); d.title = 'Branch office'; openDoc(d); buildFromText(t, false); setTheme('light'); const wait = ms => new Promise(r => setTimeout(r, ms)); await srvSave(false, 'First draft'); pg().nodes.find(n => n.label === 'nas01').data.owner = 'Infra'; commit(); await srvSave(false, 'Before the switch replacement');
    insertItem(LIB.find(i => i.id === 'i_net_switch'), 900, 60).label = 'core-sw-3'; commit(); await srvSave(true); await wait(200); await openHistory(); }, fs.readFileSync(path.join(root, 'examples', 'topology.txt'), 'utf8'));
  await page.waitForSelector('#srvPic svg'); await page.click('.srvlist button:nth-child(2)'); await page.waitForTimeout(600); await page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove())); await snap(page, 'history'); await ctx.close(); return []; };

(async () => {
  const only = process.env.ONLY && process.env.ONLY.split(',');
  const browser = await launch();
  console.log(`screenshots: ${path.relative(process.cwd(), distF) || distF} in Chromium ${browser.version()} -> ${path.relative(process.cwd(), outDir) || outDir}`);
  for (const [name, take] of Object.entries(shots)) {
    if (only && !only.includes(name)) continue;
    try {
      const reqs = await take(browser);
      for (const u of reqs) problems.push(`${name}: the page requested ${u}`);
      console.log(`${name}: ok`);
    } catch (e) { problems.push(`${name}: ${e.message.split('\n')[0]}`); }
  }
  await browser.close();
  if (problems.length) { console.log(`FAIL: ${problems.length} problem(s)`); for (const p of problems) console.log('  ✗ ' + p); process.exit(1); }
  console.log('PASS: all screenshots written, no network requests');
})().catch(e => { console.error(e); process.exit(1); });
