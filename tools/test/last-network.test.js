// Two networks in one diagram, notes as text, gateways, inherited VLANs, and what an overview says about the internet.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const { launch, openApp } = require('./lib');
const ex = n => path.join(__dirname, '..', '..', 'examples', n);
let browser; before(async () => { browser = await launch(); }); after(async () => { await browser.close(); });
const start = async () => { const a = await openApp(browser, { empty: true }); await a.page.waitForSelector('#start:not([hidden])'); return a; };
const open = (p, f) => p.setInputFiles('#fileAny', ex(f));
const csv = async p => { await open(p, 'enterprise-network.csv'); await p.waitForFunction(() => doc.pages.some(q => q.name === 'enterprise-network' && q.nodes.length > 50)); };
const lab = async p => { await open(p, 'homelab-example.yaml'); await p.waitForSelector('#hlyGo'); };
const where = p => p.locator('input[name=hlyMode]:checked').inputValue();
// How a page is drawn, and what the diagram says about itself.
const drawn = (p, name) => p.evaluate(n => { const q = doc.pages.find(x => x.name === n); return JSON.stringify([...q.nodes.map(o => nodeMarkup(o, q, true)), ...q.edges.map(e => edgeMarkup(e, q, true))]); }, name);
const names = p => p.evaluate(() => Object.fromEntries(vlanGroup().tags.map(t => [t.id, t.name])));
const toast = (p, re) => p.waitForFunction(s => [...document.querySelectorAll('.toast')].some(t => new RegExp(s).test(t.textContent)), re.source);

test('a second network does not rename the VLANs of the first: homelab YAML beside an inventory', async () => {
  const a = await start(), p = a.page; await csv(p); const was = await drawn(p, 'enterprise-network'); assert.deepEqual(await names(p), {}, 'its VLANs are in no list yet');
  await lab(p); const box = await p.locator('.hly-mode').innerText(); assert.match(box, /VLAN 20 is “Servers” here and “DMZ” in the file/); assert.match(box, /VLAN 99 is “Core” here and “MGMT” in the file/); assert.equal(await where(p), 'replace');
  await p.keyboard.press('Escape'); assert.deepEqual(await names(p), {}, 'asking changes nothing');
  await lab(p); await p.check('input[name=hlyMode][value=add]'); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length === 4);
  assert.deepEqual(await names(p), { 10: 'LAN', 20: 'Servers', 30: 'Security', 40: 'Users', 50: 'DMZ', 99: 'Core' }); assert.equal(await drawn(p, 'enterprise-network'), was);
  assert.deepEqual(await p.evaluate(() => [doc.title, doc.homelab.title, doc.homelab.author, doc.homelab.date, doc.homelab.domain, doc.homelab.down, doc.homelab.forwards.length]), ['enterprise-network', undefined, undefined, undefined, undefined, undefined, 2]);
  await p.keyboard.press('Control+z'); await p.waitForFunction(() => doc.pages.length === 1); assert.equal(await p.evaluate(() => doc.homelab), undefined);
  // An empty diagram takes them over.
  await p.evaluate(() => newWorkspace()); await lab(p); await p.click('#hlyGo'); await p.waitForFunction(() => doc.homelab && doc.homelab.author === 'u/example' && doc.homelab.down); await a.close(); });

test('a VLAN without a name counts as well, and stays without one', async () => {
  const a = await start(), p = a.page, yaml = t => p.evaluate(t => openYamlImport('visionchart: homelab/1\ntitle: Lab\n' + t + 'devices:\n  - {name: cam, role: iot, ip: 10.9.20.4, vlan: 20}\n', 'lab.yaml'), t);
  await p.evaluate(() => { buildFromText('pc -> sw', false); pg().nodes[0].data.vlan = '20'; vlanGroup().tags = [{ id: '20', name: '', color: '', hidden: false }]; commit(); });
  await yaml('vlans: [{id: 20, name: Cameras, subnet: 10.9.20.0/24}]\n'); assert.match(await p.locator('.hly-mode').innerText(), /VLAN 20 has no name here and is “Cameras” in the file/); assert.equal(await where(p), 'replace');
  await p.check('input[name=hlyMode][value=add]'); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length === 2); await p.evaluate(() => { allVlans(); render(); }); assert.deepEqual(await p.evaluate(() => vlanGroup().tags.map(t => [t.id, t.name, t.subnet || ''])), [['20', '', '']]);
  // The same name with another subnet is another network; the subnet of a zone counts.
  await p.evaluate(() => { newWorkspace(); importText('Name,IP,VLAN,Zone,Subnet\nnas,10.1.20.5,20,Cameras,10.1.20.0/24', 'a.csv'); }); await p.waitForFunction(() => pg().nodes.length === 2);
  await yaml('vlans: [{id: 20, name: Cameras, subnet: 10.9.20.0/24}]\n'); assert.match(await p.locator('.hly-mode').innerText(), /VLAN 20 is “Cameras” \(10\.1\.20\.0\/24\) here and “Cameras” \(10\.9\.20\.0\/24\) in the file/); await p.keyboard.press('Escape');
  // The same network is none.
  await yaml('vlans: [{id: 20, name: cameras, subnet: 10.1.20.0/24}]\n'); assert.equal(await where(p), 'add'); assert.equal(await p.locator('.hly-mode p').count(), 0); await a.close(); });

test('an inventory asks in the same words before anything is added; its own export does not', async () => {
  const a = await start(), p = a.page; await lab(p); await p.click('#hlyGo'); await p.waitForFunction(() => doc.pages.length === 3); const was = await drawn(p, 'Basement Lab'), all = await names(p), ask = async () => { await open(p, 'enterprise-network.csv'); await p.waitForSelector('#csvWhere'); };
  await ask(); assert.match(await p.locator('.hly-mode').innerText(), /VLAN 20 is “DMZ” here and “Servers” in the file/); assert.equal(await where(p), 'replace'); assert.equal(await p.evaluate(() => doc.pages.length), 3); await p.click('.dlg footer [data-x]'); assert.equal(await p.evaluate(() => doc.pages.length), 3);
  await ask(); await p.check('input[name=hlyMode][value=add]'); await p.click('#csvWhere'); await p.waitForFunction(() => doc.pages.length === 4); assert.deepEqual(await p.evaluate(() => [doc.title, doc.homelab.author]), ['Basement Lab', 'u/example']);
  await p.evaluate(() => allVlans()); assert.deepEqual(await names(p), { ...all, 40: 'Users', 50: 'DMZ' }); assert.equal(await drawn(p, 'Basement Lab'), was); await p.keyboard.press('Control+z'); await p.waitForFunction(() => doc.pages.length === 3);
  await ask(); await p.click('#csvWhere'); await p.waitForFunction(() => doc.title === 'enterprise-network'); await toast(p, /Imported 51 assets into 8 zones\. “Basement Lab” is kept under File › Saved copies/); assert.deepEqual(await p.evaluate(() => [doc.pages.length, doc.homelab]), [1, undefined]);
  await p.keyboard.press('Control+z'); await p.waitForFunction(() => doc.title === 'Basement Lab' && doc.pages.length === 3, null); await p.keyboard.press('Control+Shift+z'); await p.waitForFunction(() => doc.title === 'enterprise-network');
  await p.evaluate(() => importText(exportCSV(), 'again.csv')); await p.waitForFunction(() => doc.pages.length === 2); assert.equal(await p.locator('.dlg').count(), 0);
  // Excel goes the same way, and says what was left out only once it is imported.
  await p.evaluate(() => openSheets([{ name: 'Hosts', rows: [['Name', 'IP', 'VLAN', 'Zone'], ['cam', '10.9.20.4', '20', 'Cameras']] }, { name: 'Prices', rows: [['x', 'y'], ['1', '2']] }], 'book.xlsx')); await p.waitForSelector('#csvWhere'); assert.match(await p.locator('.hly-mode').innerText(), /VLAN 20 is “Servers” here and “Cameras” in the file/);
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('.toast')].some(t => /left out/.test(t.textContent))), false); await p.click('#csvWhere'); await toast(p, /Imported 1 sheet with devices.*left out: Prices/); assert.equal(await p.evaluate(() => doc.title), 'book'); await a.close(); });

const NOTES = `Meeting notes, payment service (Tuesday)

Customer browser talks HTTPS to the web shop (shop.example.com).
Web shop -> API gateway -> payment service
payment service -> card provider (external)
payment service -> orders DB (postgres, 10.20.5.11)
API gateway -> auth service -> user DB (10.20.5.12)
admins reach everything through a bastion host 10.20.9.4
Open question: is the queue between shop and payment service encrypted?`;
const read = p => p.evaluate(() => { const v = view(), N = pg().nodes, note = n => n.kind === 'shape' && n.type === 'note'; return { shapes: N.filter(n => n.kind !== 'container' && !note(n)).map(n => n.label).sort(), notes: N.filter(note).map(n => n.label).join('\n'), ip: Object.fromEntries(N.filter(n => n.data.ip).map(n => [n.label, n.data.ip])), links: v.links }; });
const typed = async (p, t, here) => { await p.evaluate(() => { newWorkspace(); openFromText(); }); await p.fill('#ftIn', t); if (here) await p.uncheck('#ftNew'); await p.click('#ftGo'); await p.waitForFunction(() => pg().nodes.length > 0); return read(p); };

test('sentences in pasted text become notes, names stay shapes, addresses in brackets go into their field', async () => {
  const a = await start(), p = a.page, right = r => { assert.deepEqual(r.shapes, ['API gateway', 'Web shop', 'auth service', 'card provider (external)', 'orders DB (postgres)', 'payment service', 'user DB']); assert.deepEqual(r.ip, { 'orders DB (postgres)': '10.20.5.11', 'user DB': '10.20.5.12' }); assert.equal(r.links.length, 6);
    for (const s of ['Meeting notes, payment service (Tuesday)', 'Customer browser talks HTTPS', 'bastion host 10.20.9.4', 'Open question: is the queue']) assert.ok(r.notes.includes(s), s); };
  right(await typed(p, NOTES)); await toast(p, /Built 7 shapes\. 4 lines without a connection are text on a sticky note/); await p.keyboard.press('Control+z'); await p.waitForFunction(() => !pg().nodes.length);
  right(await typed(p, NOTES, true)); await toast(p, /Built 7 shapes\. 4 lines without a connection are text on a sticky note/); assert.equal(await p.evaluate(() => doc.pages.length), 1); await p.keyboard.press('Control+z'); await p.waitForFunction(() => !pg().nodes.length);
  await p.evaluate(t => { newWorkspace(); return importText(t, 'notes.txt'); }, NOTES); right(await read(p));
  // Pasted on the canvas.
  assert.equal(await p.evaluate(t => { newWorkspace(); return pasteOffer(t); }, NOTES), true); await p.click('#poGo'); right(await read(p));
  // Names with spaces are devices, with a sentence beside them or without; a sentence that names a connection is one.
  let r = await typed(p, 'Core switch 1\nAccess switch 2 (10.0.0.2)\nBackup server Berlin\nfw01 [firewall] (192.168.1.1)\nzone Lab net 10.7.0.0/24: pve 1 (10.7.0.5), nas01\nCore switch 1 -> Access switch 2 : trunk\nweb01 talks to db01 on 5432.\nIs the uplink redundant?');
  assert.deepEqual(r.shapes, ['Access switch 2', 'Backup server Berlin', 'Core switch 1', 'db01', 'fw01', 'nas01', 'pve 1', 'web01']); assert.equal(r.notes, 'Is the uplink redundant?'); assert.deepEqual(r.links.sort(), ['Core switch 1->Access switch 2:trunk', 'web01->db01:5432']); assert.deepEqual(r.ip, { 'Access switch 2': '10.0.0.2', fw01: '192.168.1.1', 'pve 1': '10.7.0.5' });
  assert.deepEqual(await p.evaluate(() => { const v = view(); return [v.zones, v.in.nas01, v.types.fw01]; }), [['Lab net'], 'Lab net', 'firewall']);
  r = await typed(p, 'Core switch 1\nAccess switch 2'); assert.deepEqual([r.shapes, r.notes], [['Access switch 2', 'Core switch 1'], '']);
  // The lines that explain the notation are no heading when a sentence is typed below them.
  await p.evaluate(() => { newWorkspace(); openFromText(); }); await p.locator('#ftIn').press('Control+End'); await p.keyboard.type('\nWho looks after the nas?'); await p.click('#ftGo'); await p.waitForFunction(() => pg().nodes.length > 5); assert.equal(await p.evaluate(() => pg().name), 'Imported topology'); assert.equal((await read(p)).notes, 'Who looks after the nas?'); await a.close(); });

test('an address in brackets goes into its field in Mermaid and DOT too, and stays readable', async () => {
  const a = await start(), p = a.page;
  for (const [n, t] of [['a.mmd', 'flowchart LR\nA["user DB (10.0.0.4)"] --> B["job"]\nB --> C["net (10.0.0.0/24)"]'], ['a.dot', 'digraph { a [label="user DB (10.0.0.4)"]; b [label="job"]; c [label="net (10.0.0.0/24)"]; a -> b -> c }']]) {
    await p.evaluate(([n, t]) => { newWorkspace(); return importText(t, n); }, [n, t]); assert.deepEqual((await read(p)).ip, { 'user DB': '10.0.0.4' }, n); assert.ok(/10\.0\.0\.4/.test(await p.evaluate(() => exportSVG())), n + ': drawn'); assert.ok((await read(p)).shapes.includes('net (10.0.0.0/24)'), 'a network is no address of a device'); }
  await a.close(); });

test('missing gateways are proposed first, and set only where they are ticked', async () => {
  const a = await start(), p = a.page; await csv(p); const set = () => p.evaluate(() => pg().nodes.filter(n => n.kind === 'container' && n.data.gateway).map(n => n.data.gateway).sort()); await p.evaluate(() => openNetReport('sub'));
  await p.click('#nrFill'); await p.waitForSelector('#gwGo'); assert.deepEqual(await set(), []); const rows = await p.locator('.dlg tbody tr').allInnerTexts(); assert.equal(rows.length, 8); assert.match(rows.find(r => /203\.0\.113\.0/.test(r)), /203\.0\.113\.1\s+ISP A/);
  await p.click('#gwNo'); await p.waitForSelector('#nrFill'); assert.deepEqual(await set(), [], 'called off: back in the list, nothing written');
  await p.click('#nrFill'); await p.locator('.dlg tr:has-text("203.0.113.0") input').click(); await p.locator('.dlg tr:has-text("198.51.100.0") input').click(); assert.equal(await p.innerText('#gwGo'), 'Set 6 gateways'); await p.click('#gwGo'); await p.waitForSelector('#nrFill');
  assert.deepEqual(await set(), ['10.0.0.1', '10.0.20.1', '10.0.30.1', '10.0.40.1', '10.0.50.1', '10.0.99.1']); await p.keyboard.press('Escape'); await p.keyboard.press('Control+z'); assert.deepEqual(await set(), [], 'one undo step'); await a.close(); });

test('the inventory shows the VLAN of the zone, the check names a zone once, the panel counts its addresses', async () => {
  const a = await start(), p = a.page; await csv(p); await p.evaluate(() => { pg().nodes.find(n => n.label === 'acc-sw-1').data.vlan = ''; commit(); }); const file = await p.evaluate(() => exportCSV().split('\n').find(l => l.includes(',acc-sw-1,')));
  await p.evaluate(() => openReports('inv')); assert.match(await p.locator('.dlg tr:has-text("acc-sw-1")').innerText(), /99 ↑/); assert.match(await p.locator('.dlg tr:has-text("acc-sw-2")').innerText(), /99(?! ↑)/); assert.match(await p.locator('.dlg').innerText(), /↑ means the VLAN is inherited/);
  assert.equal(await p.evaluate(() => { const s = RPT_BY.inv, S = { scope: 'all', pages: [0], sel: null, has: () => true }; return s.rows(S).find(r => r.label === 'acc-sw-1').vlan; }), '99 ↑'); assert.match(file, /,99,Core,/, 'the file had it already');
  // Two zones are called WAN: each has a note of its own.
  await p.evaluate(() => openCheck()); const notes = (await p.locator('.dlg tbody tr').allInnerTexts()).filter(t => /gateway/.test(t)); assert.equal(notes.length, 8); assert.ok(notes.some(t => /Zone “Users” \(10\.0\.40\.0\/24\) has no gateway recorded, so 27 devices in it have none/.test(t)), notes.join('\n'));
  await p.locator('.dlg tbody tr:has-text("Zone “Core”")').click(); assert.deepEqual(await p.evaluate(() => selNodes().map(n => n.label)), ['Core'], 'where the gateway belongs');
  await p.evaluate(() => { openPanel('props'); propTab.node = 'data'; renderProps(); }); assert.match(await p.locator('#propBody').innerText(), /used 6 · free 248/); assert.equal(await p.evaluate(() => subnetRows().find(r => r.zone === 'Core').free), 248); await a.close(); });

test('the overview says which line is the internet and which machine holds public services', async () => {
  const a = await start(), p = a.page; await lab(p); await p.click('#hlyGo'); await p.waitForFunction(() => pg().nodes.some(n => n.label === 'pve01')); await p.waitForSelector('#dataLegend .lgwan');
  assert.match(await p.locator('#dataLegend .lgwan').innerText(), /Internet connection \(WAN\)\s*2/); const mark = l => p.evaluate(l => /public inside/.test(document.querySelector(`#gNodes [data-nid="${pg().nodes.find(n => n.label === l).id}"]`).textContent), l);
  assert.deepEqual([await mark('pve01'), await mark('OPNsense')], [true, false]); assert.ok(await p.evaluate(() => /public inside/.test(exportSVG())));
  await p.evaluate(() => { doc.pages[1].nodes.forEach(n => { if (n.data.expose === 'public') n.data.expose = 'local'; }); commit(); }); await p.waitForFunction(() => !/public inside/.test(document.querySelector('#gNodes').textContent)); await a.close(); });

test('Attack path: no two lines lie on each other', async () => {
  const a = await start(), p = a.page; await p.evaluate(() => openTemplates()); await p.click('[data-tp=attack][data-mode=new]'); await p.waitForFunction(() => pg().name.startsWith('Attack path'));
  assert.deepEqual(await p.evaluate(() => { const S = pg().edges.flatMap((e, i) => { const q = edgeGeom(e).pts; return q.slice(1).map((b, k) => ({ i, a: q[k], b })); }), out = [], over = (a, b, c, d) => Math.min(Math.max(a, b), Math.max(c, d)) - Math.max(Math.min(a, b), Math.min(c, d));
    for (const s of S) for (const t of S) if (s.i < t.i) { const x = over(s.a.x, s.b.x, t.a.x, t.b.x), y = over(s.a.y, s.b.y, t.a.y, t.b.y); if (x > -3 && y > -3 && Math.max(x, y) > 3) out.push([s, t]); } return out; }), []); await a.close(); });

test('4: a report or an inventory of the same diagram, read back, is not another network', async () => {
  const own = await openApp(browser, { empty: true }), p = own.page, csv = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', '..', 'examples', 'enterprise-network.csv'), 'utf8');
  const r = await p.evaluate(async csv => { const out = [], look = async (n, f) => { const k = doc.pages.length; await f(); out.push([n, doc.pages.length > k, !!document.querySelector('.dlg')]); closeDialog(); }; await importText(csv, 'a.csv'); const x = await rptXLSX(await buildReport(true, 'none')), c = exportCSV(); await look('Excel report', () => importFile(new File([x], 'r.xlsx'))); await look('CSV', () => importText(c, 'own.csv')); await look('the same file', () => importText(csv, 'again.csv')); return out; }, csv);
  assert.deepEqual(r, [['Excel report', true, false], ['CSV', true, false], ['the same file', true, false]]); await own.close(); });

// Found by reviewers just before the release.
const LINKS = 'internet -> fw01 -> sw1 : trunk\nsw1 -> pc1\nsw1 -> srv1\nsrv1 -- nas : backup\nnas -> srv1 : iSCSI\nnas -> srv1\nzone VLAN 10: pc1, pc2\nzone VLAN 20: srv1, nas';
const plan = p => p.evaluate(() => { const P = pg(), nm = id => P.nodes.find(n => n.id === id)?.label, Z = P.nodes.filter(n => n.kind === 'container'), at = n => Z.find(z => z !== n && n.x >= z.x && n.y >= z.y && n.x + n.w <= z.x + z.w && n.y + n.h <= z.y + z.h)?.label || ''; return { zones: Z.map(z => z.label).sort(), in: P.nodes.filter(n => n.kind !== 'container' && n.type !== 'note').map(n => n.label + '@' + at(n)).sort(), links: P.edges.map(e => `${nm(e.s.id)}>${nm(e.t.id)}:${e.label || ''}`).sort(), notes: P.nodes.filter(n => n.type === 'note').map(n => n.label).join('|') }; });
test('a sentence between lines of the notation changes nothing but adds a note: typed, from a file and pasted', async () => {
  const a = await start(), p = a.page, say = 'The guest WLAN is still missing.', way = { typed: t => typed(p, t), file: t => p.evaluate(t => { newWorkspace(); return importText(t, 'plan.txt'); }, t), pasted: async t => { assert.equal(await p.evaluate(t => { newWorkspace(); return pasteOffer(t); }, t), true); await p.click('#poGo'); } };
  let first = null; for (const [k, f] of Object.entries(way)) { await f(LINKS); const x = await plan(p); await f(LINKS + '\n' + say); const y = await plan(p); assert.equal(y.notes.includes(say), true, k); assert.deepEqual({ ...y, notes: '' }, x, k); first = first || x; assert.deepEqual(x, first, k); }
  assert.deepEqual(first.zones, ['VLAN 10', 'VLAN 20']); assert.equal(first.links.length, 7); assert.ok(first.in.includes('nas@VLAN 20')); await a.close(); });

test('things that only differ in their number are several: VLAN 10 and 20, ESX 1 and 2; one that is named twice is one', async () => {
  const a = await start(), p = a.page, md = async t => { await p.evaluate(t => { newWorkspace(); return importText(t, 'notes.md'); }, t); return plan(p); };
  let r = await md('VLAN 10: pc1, pc2\nVLAN 20: srv1, nas1\nVLAN 30: phone1\nThe switch sw1 connects to pc1, srv1 and phone1.'); assert.deepEqual(r.zones, ['VLAN 10', 'VLAN 20', 'VLAN 30']); assert.ok(['pc1@VLAN 10', 'srv1@VLAN 20', 'phone1@VLAN 30'].every(x => r.in.includes(x)), r.in.join());
  r = await md('ESX 1 connects to SAN 1.\nESX 2 connects to SAN 2.'); assert.deepEqual(r.links, ['ESX 1>SAN 1:', 'ESX 2>SAN 2:']);
  r = await md('fw01 connects to the DMZ.\nweb01 connects to the DMZ network.\nfw01 connects to the NAS.\nThe NAS server connects to web01.'); assert.equal(r.links.length, 4); assert.equal(new Set(r.links.flatMap(l => l.slice(0, -1).split('>'))).size, 4, r.links.join()); await a.close(); });

test('a line with an address between its commas is a device with that address', async () => {
  const a = await start(), p = a.page; await typed(p, 'Core switch, HP 2930F, server room, 10.0.0.2\nAccess point, Unifi U6, floor 1, 10.0.0.21\nNAS, 10.0.0.30, Synology DS920, server room\n10.0.0.5 Printer on the second floor\nAccess point in the big meeting room 10.0.0.22\nThe old printer is still at 10.0.0.99.');
  const r = await p.evaluate(() => [pg().nodes.filter(n => n.type !== 'note').map(n => n.data.ip + ' ' + n.label.split(',')[0]).sort(), pg().nodes.filter(n => n.type === 'note').map(n => n.label).join('|')]);
  assert.deepEqual(r[0], ['10.0.0.2 Core switch', '10.0.0.21 Access point', '10.0.0.22 Access point in the big meeting room', '10.0.0.30 NAS', '10.0.0.5 Printer on the second floor']); assert.equal(r[1], 'The old printer is still at 10.0.0.99.'); await a.close(); });
