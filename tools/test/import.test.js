// Importers: every supported format builds the diagram it describes, and says so when it cannot.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const { launch, openApp, example, root } = require('./lib');
let browser, app; before(async () => { browser = await launch(); app = await openApp(browser); }); after(async () => { await app.close(); await browser.close(); });
const imp = (text, name) => app.page.evaluate(async ([t, n]) => { blank(); await importText(t, n); return view(); }, [text, name]);

test('Mermaid: chains, & lists, link text, shapes and classes', async () => {
  let v = await imp('flowchart TD\nA-->B-->C\nC --> D & E', 'a.mmd'); assert.deepEqual(v.links, ['A->B', 'B->C', 'C->D', 'C->E']);
  v = await imp('graph LR\nfw[Firewall] -- allow 443 --> web[Web]\nweb -. sync .-> db[(DB)]\nweb == bulk ==> nas\na <--> b', 'a.mmd');
  assert.deepEqual(v.links, ['Firewall->Web:allow 443', 'Web->DB:sync', 'Web->nas:bulk', 'a<->b']); assert.equal(v.types.DB, 'cylinder'); assert.equal(v.types.Firewall, 'firewall');
  v = await imp('flowchart LR\nA[Start]:::hot ----> B{Choice}\nB -->|yes| C\nB -->|"no, retry"| A; C --> D\nclassDef hot fill:#ffe3e3', 'a.mmd');
  assert.deepEqual(v.links, ['Start->Choice', 'Choice->C:yes', 'Choice->Start:no, retry', 'C->D']); assert.equal(v.types.Choice, 'diamond');
});
test('Mermaid: nested subgraphs become nested zones with their subnets', async () => {
  const v = await imp(example('hybrid-platform.mmd'), 'hybrid-platform.mmd');
  assert.deepEqual(v.zones.sort(), ['AWS eu-west-1', 'Apps', 'DMZ', 'Data', 'On-prem']); assert.equal(v.in['web-01'], 'DMZ'); assert.equal(v.in.DMZ, 'On-prem'); assert.equal(v.data.DMZ.cidr, '10.10.1.0/24'); assert.equal(v.data['web-01'].ip, '10.10.1.11'); assert.equal(v.links.length, 18);
  assert.match(v.toast, /^Built 15 shapes from Mermaid$/);
});
test('Mermaid: other diagram types are refused with a reason; unknown lines are reported', async () => {
  assert.match((await imp('sequenceDiagram\nA->>B: hi', 'a.mmd')).toast, /Only Mermaid flowcharts.*sequenceDiagram/); assert.match((await imp('flowchart LR\nA-->B\n???', 'a.mmd')).toast, /1 line was not understood/);
});
test('CSV: delimiters, column names and links', async () => {
  for (const [d, n] of [[',', 'a.csv'], [';', 'a.csv'], ['\t', 'a.tsv'], ['\t', 'pasted']]) { const v = await imp(['Name,Type,IP,Connects to', 'fw,firewall,10.0.0.1,sw (trunk)', 'sw,switch,10.0.0.2,'].join('\n').replaceAll(',', d), n); assert.deepEqual(v.links, ['fw-sw:trunk'], JSON.stringify(d)); assert.equal(v.data.fw.ip, '10.0.0.1'); }
  let v = await imp('Name,Type,Hostname,IP,Zone\nfw,firewall,fw01,10.0.0.1,Edge\n', 'a.csv'); assert.equal(v.data.fw.os, undefined, 'Hostname is not an OS column');
  v = await imp('Name,Description,IPv4\nweb1,front end,10.0.0.5\n', 'a.csv'); assert.equal(v.data.web1.ip, '10.0.0.5'); assert.equal(v.data.web1.notes, 'front end');
  assert.match((await imp('Name,Connects to\na,b;zz\nb,\n', 'a.csv')).toast, /Not found, so not linked: zz/); assert.match((await imp('Colour,Size\nred,1\n', 'a.csv')).toast, /no Name or Hostname column. Columns found: Colour, Size/);
});
test('CSV: a 51-asset network comes back the same after export and import', async () => {
  const pick = v => ({ nodes: v.nodes.sort(), zones: v.zones.sort(), in: v.in, links: v.links.sort(), ip: Object.fromEntries(Object.entries(v.data).map(([k, d]) => [k, [d.ip, d.host, d.vlan, d.owner, d.crit]])) });
  const a = await imp(example('enterprise-network.csv'), 'net.csv'); assert.equal(a.nodes.length, 51); assert.equal(a.zones.length, 7); assert.equal(a.links.length, 57);
  const b = await app.page.evaluate(async () => { const t = exportCSV(); blank(); doc.pages.length = 1; await importText(t, 'again.csv'); return view(); }); assert.deepEqual(pick(b), pick(a));
});
test('CSV export cannot smuggle a spreadsheet formula', async () => {
  const [csv, back] = await app.page.evaluate(async () => { blank(); buildFromText('a -> b', false); pg().nodes[0].data.notes = '=HYPERLINK("http://x","y")'; pg().nodes[1].data.owner = '@SUM(1)'; const c = exportCSV(); blank(); await importText(c, 'a.csv'); return [c, pg().nodes.map(n => n.data.notes || n.data.owner)]; });
  assert.ok(!/(^|,)"?[=@]/m.test(csv), csv); assert.deepEqual(back.sort(), ['=HYPERLINK("http://x","y")', '@SUM(1)'].sort());
});
test('Text: chains, zones, IPv6 and commas in labels', async () => {
  let v = await imp('fw01 [firewall] 2001:db8::1\nfw01 -> sw01 -> nas01 : a, b\nc <-> d\ne <- f\nzone LAN 10.0.0.0/24: sw01, nas01\nmy-host -- other-host', 'net.txt');
  assert.deepEqual(v.links, ['fw01->sw01:a, b', 'sw01->nas01:a, b', 'c<->d', 'f->e', 'my-host-other-host']); assert.equal(v.data.fw01.ip, '2001:db8::1'); assert.equal(v.in.sw01, 'LAN');
  v = await imp(example('topology.txt'), 'topology.txt'); assert.equal(v.nodes.length, 10); assert.deepEqual(v.zones.sort(), ['Security', 'Servers']);
});
test('icons are picked from whole words', async () => {
  const v = await imp('answer -> feedback\ncore-sw2 -> fw01\nnasa -> chips\npve01 -> wifi-ap\nokta -> splunk', 'a.txt'); assert.deepEqual(['answer', 'feedback', 'nasa', 'chips'].map(k => v.types[k]), Array(4).fill('server')); assert.deepEqual(['core-sw2', 'fw01', 'pve01', 'wifi-ap', 'okta', 'splunk'].map(k => v.types[k]), ['coreswitch', 'firewall', 'hypervisor', 'ap', 'idp', 'siem']);
});
test('draw.io: export and import keep shapes, zones, links, host data and icons', async () => {
  const [a, b] = await app.page.evaluate(async t => { blank(); await importText(t, 'topology.txt'); const A = view(); const x = exportDrawio(); blank(); await importText(x, 'x.drawio'); switchPage(doc.pages.length - 1); return [A, view()]; }, example('topology.txt'));
  assert.deepEqual(b.nodes.sort(), a.nodes.sort()); assert.deepEqual(b.links.sort(), a.links.sort()); assert.deepEqual(b.types, a.types); assert.equal(b.data.pve01.ip, '192.168.20.11'); assert.equal(b.in.pve01, 'Servers');
});
test('draw.io: compressed pages, stencils, containers, light-dark colours, SVG with embedded diagram', async () => {
  const cell = '<mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="v" value="VPC" style="rounded=0;fillColor=light-dark(#ffcccc,#330000);" vertex="1" parent="1"><mxGeometry x="10" y="10" width="300" height="200" as="geometry"/></mxCell><mxCell id="e" value="app" style="shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ec2;" vertex="1" parent="v"><mxGeometry x="40" y="40" width="60" height="60" as="geometry"/></mxCell><mxCell id="t" value="tile" style="fillColor=light-dark(#ffcccc,#330000);" vertex="1" parent="1"><mxGeometry x="400" y="10" width="80" height="40" as="geometry"/></mxCell>';
  const model = `<mxGraphModel><root>${cell}</root></mxGraphModel>`; const v = await imp(`<mxfile><diagram name="P">${model}</diagram></mxfile>`, 'a.drawio'); assert.deepEqual(v.zones, ['VPC']); assert.equal(v.in.app, 'VPC'); assert.equal(v.types.app, 'server');
  assert.equal(await app.page.evaluate(() => pg().nodes.find(n => n.label === 'tile').style.fill), '#ffcccc');
  const e = `<mxfile><diagram name="Q">${model}</diagram></mxfile>`.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); assert.deepEqual((await imp(`<svg xmlns="http://www.w3.org/2000/svg" content="${e}"/>`, 'x.svg')).zones, ['VPC']);
});
test('homelab YAML: round trip, warnings, links between guests', async () => {
  for (const f of ['homelab-example.yaml', 'architecture-board.yaml']) { const r = await app.page.evaluate(([y, f]) => { const s = hlyRead(y, f); hlyBuild(s, 'replace'); const one = hlyExportText('all'), s2 = hlyRead(one, 'x.yaml'); hlyBuild(s2, 'replace'); return { w: s.warnings.concat(s2.warnings), a: s.counts, b: s2.counts, same: one === hlyExportText('all') }; }, [example(f), f]); assert.deepEqual(r.w, [], f); assert.deepEqual(r.b, r.a, f); assert.ok(r.same, f + ': second export differs'); }
  assert.match((await app.page.evaluate(() => hlyRead('visionchart: homelab/1\ndevices:\n  - {id: c, name: Cams, notes: door, garden}\n', 'x').warnings))[0], /“garden” not known.*comma in quotes/);
});
test('homelab.json (homelab-diagram projects)', async () => {
  const p = { schemaVersion: 3, meta: { title: 'Lab', labels: ['small'], domain: 'example.org' }, vlans: [{ id: '10', name: 'LAN', subnet: '10.0.10.0/24', color: '#58a6ff' }, { id: 'wg', name: 'WG', subnet: '10.8.0.0/24' }],
    nodes: [{ kind: 'internet', id: 'i', down: '1 Gbit/s', ports: [{ id: 'wan' }] }, { kind: 'device', id: 'fw', role: 'firewall', name: 'fw', ip: '10.0.10.1', ports: [{ id: 'l1', label: 'LAN1', tagged: ['10'] }, { id: 'l2', label: 'LAN2' }] }, { kind: 'device', id: 'sw', role: 'switch', name: 'sw', ports: [{ id: 'p1', label: '1', untagged: '10' }, { id: 'p2', label: '2' }] },
      { kind: 'device', id: 'h', role: 'hypervisor', name: 'pve', ports: [{ id: 'eth0' }] }, { kind: 'zone', id: 'z', parent: 'h', name: 'Apps', vlan: '10' }, { kind: 'item', id: 'c', parent: 'z', type: 'LXC', ref: '200', name: 'web', ip: '.20', host: 'www', rows: [{ name: 'nginx' }] }, { kind: 'item', id: 'pool', parent: 'h', type: 'POOL', name: 'tank', pool: { usedPercent: 40, vdevs: [{ disk: 'hdd', count: 4, layout: 'RAIDZ1' }] } }],
    links: [{ id: 'a', kind: 'cable', a: { node: 'i', port: 'wan' }, b: { node: 'fw' } }, { id: 'b1', kind: 'cable', speed: '2.5G', bond: 'LACP', a: { node: 'fw', port: 'l1' }, b: { node: 'sw', port: 'p1' } }, { id: 'b2', kind: 'cable', speed: '2.5G', bond: 'LACP', a: { node: 'fw', port: 'l2' }, b: { node: 'sw', port: 'p2' } }, { id: 'x', kind: 'flow', label: '443/tcp', a: { node: 'i' }, b: { node: 'c' } }] };
  await app.page.evaluate(async t => { blank(); await importText(t, 'lab.homelab.json'); }, JSON.stringify(p)); await app.page.click('#hlyGo');
  const m = await app.page.evaluate(() => { const m = hlExtract({ scope: 'page' }); const h = m.devices.find(d => d.name === 'pve'); return { guests: h.guests.map(g => [g.name, g.ip, g.vlan, g.gid, g.host, g.expose, g.apps.map(a => a.name)]), pools: h.pools.map(p => [p.name, p.pct]), bond: m.links.filter(l => l.bond).map(l => [l.from.name, l.to.name, l.bond, l.speed]), fwd: m.forwards, title: m.meta.title }; });
  assert.deepEqual(m, { guests: [['web', '10.0.10.20', '10', '200', 'www.example.org', 'public', ['nginx']]], pools: [['tank', '40']], bond: [['fw', 'sw', '2', '2.5G']], fwd: [{ port: '443', proto: 'TCP', to: 'web' }], title: 'Lab' });
});
test('files that cannot be read say why and change nothing', async () => {
  for (const [t, n, re] of [['', 'e.txt', /empty/], ['PK\u0003\u0004xx', 'net.vsdx', /Visio.*draw\.io/], ['a\u0000b', 'x.bin', /not a text file/], ['{"a":1}', 'x.json', /not a diagram VisionChart knows/], ['{"a":', 'x.json', /damaged/], ['<mxfile><diagram name="P"><mxGraphModel/></diagram></mxfile>', 'x.drawio', /empty/], ['<svg xmlns="http://www.w3.org/2000/svg"/>', 'x.svg', /no draw\.io diagram/], ['<a><b></a>', 'x.xml', /malformed/]]) {
    const r = await app.page.evaluate(async ([t, n]) => { blank(); const k = hist.undo.length; await importText(t, n); return { toast: document.querySelector('.toast')?.textContent, pages: doc.pages.length, steps: hist.undo.length - k }; }, [t, n]); assert.match(r.toast, re, n); assert.deepEqual([r.pages, r.steps], [1, 0], n + ' changed the document'); }
});
test('File > Open with a real file, then one undo removes the import', async () => {
  await app.page.evaluate(() => blank()); await app.page.click('.mbtn:has-text("File")'); const [ch] = await Promise.all([app.page.waitForEvent('filechooser'), app.page.click('.menu button:has-text("Open file")')]);
  await ch.setFiles(path.join(root, 'examples', 'enterprise-network.csv')); await app.page.waitForFunction(() => pg().nodes.length > 50); await app.page.keyboard.press('Control+z'); assert.deepEqual(await app.page.evaluate(() => [doc.pages.length, pg().nodes.length]), [1, 0]);
});
test('imported zones hold their members and nothing overlaps', async () => {
  for (const f of ['enterprise-network.csv', 'hybrid-platform.mmd', 'topology.txt']) { await imp(example(f), f); const bad = await app.page.evaluate(() => { const ns = pg().nodes.filter(n => n.kind !== 'container'), out = []; for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) if (overlap(nodeBox(ns[i]), nodeBox(ns[j]))) out.push(ns[i].label + '/' + ns[j].label); return out; }); assert.deepEqual(bad, [], f); }
});
