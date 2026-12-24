// Importers: every supported format builds the diagram it describes, and says so when it cannot.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const { launch, openApp, example, root } = require('./lib');
let browser, app; before(async () => { browser = await launch(); app = await openApp(browser); }); after(async () => { try { await app.close(); } finally { await browser.close(); } });   // an open browser would keep a failed run waiting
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
test('Mermaid: charts that are no diagrams are refused with a reason; unknown lines are reported', async () => {
  assert.match((await imp('gantt\ntitle x', 'a.mmd')).toast, /gantt/); assert.match((await imp('flowchart LR\nA-->B\n???', 'a.mmd')).toast, /1 line was not understood/);
});
test('CSV: delimiters, column names and links', async () => {
  for (const [d, n] of [[',', 'a.csv'], [';', 'a.csv'], ['\t', 'a.tsv'], ['\t', 'pasted']]) { const v = await imp(['Name,Type,IP,Connects to', 'fw,firewall,10.0.0.1,sw (trunk)', 'sw,switch,10.0.0.2,'].join('\n').replaceAll(',', d), n); assert.deepEqual(v.links, ['fw-sw:trunk'], JSON.stringify(d)); assert.equal(v.data.fw.ip, '10.0.0.1'); }
  let v = await imp('Name,Type,Hostname,IP,Zone\nfw,firewall,fw01,10.0.0.1,Edge\n', 'a.csv'); assert.equal(v.data.fw.os, undefined, 'Hostname is not an OS column');
  v = await imp('Name,Description,IPv4\nweb1,front end,10.0.0.5\n', 'a.csv'); assert.equal(v.data.web1.ip, '10.0.0.5'); assert.equal(v.data.web1.notes, 'front end');
  assert.match((await imp('Name,Connects to\na,b;zz\nb,\n', 'a.csv')).toast, /Not found, so not linked: zz/); assert.match((await imp('Colour,Size\nred,1\n', 'a.csv')).toast, /no Name or Hostname column. Columns found: Colour, Size/);
});
test('CSV: a 51-asset network comes back the same after export and import', async () => {
  const pick = v => ({ nodes: v.nodes.sort(), zones: v.zones.sort(), in: v.in, links: v.links.sort(), ip: Object.fromEntries(Object.entries(v.data).map(([k, d]) => [k, [d.ip, d.host, d.vlan, d.owner, d.crit]])) });
  const a = await imp(example('enterprise-network.csv'), 'net.csv'); assert.equal(a.nodes.length, 51); assert.equal(a.zones.length, 8, 'the two providers of WAN have a subnet each'); assert.equal(a.links.length, 57);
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
  for (const [t, n, re] of [['', 'e.txt', /empty/], ['PK\u0003\u0004xx', 'net.vsdx', /read as text/], ['a\u0000b', 'x.bin', /not a text file/], ['{"a":1}', 'x.json', /not a diagram VisionChart knows/], ['{"a":', 'x.json', /damaged/], ['<mxfile><diagram name="P"><mxGraphModel/></diagram></mxfile>', 'x.drawio', /empty/], ['<svg xmlns="http://www.w3.org/2000/svg"/>', 'x.svg', /nothing in it that can be drawn/], ['<a><b></a>', 'x.xml', /damaged/], ['<a><b/></a>', 'x.xml', /XML, but not a diagram/]]) {
    const r = await app.page.evaluate(async ([t, n]) => { blank(); const k = hist.undo.length; await importText(t, n); return { toast: document.querySelector('.toast')?.textContent, pages: doc.pages.length, steps: hist.undo.length - k }; }, [t, n]); assert.match(r.toast, re, n); assert.deepEqual([r.pages, r.steps], [1, 0], n + ' changed the document'); }
});
test('File > Open with a real file, then one undo removes the import', async () => {
  await app.page.evaluate(() => blank()); await app.page.click('.mbtn:has-text("File")'); const [ch] = await Promise.all([app.page.waitForEvent('filechooser'), app.page.click('.menu button:has-text("Open or import a file")')]);
  await ch.setFiles(path.join(root, 'examples', 'enterprise-network.csv')); await app.page.waitForFunction(() => pg().nodes.length > 50); await app.page.keyboard.press('Control+z'); assert.deepEqual(await app.page.evaluate(() => [doc.pages.length, pg().nodes.length]), [1, 0]);
});
test('imported zones hold their members and nothing overlaps', async () => {
  for (const f of ['enterprise-network.csv', 'hybrid-platform.mmd', 'topology.txt']) { await imp(example(f), f); const bad = await app.page.evaluate(() => { const ns = pg().nodes.filter(n => n.kind !== 'container'), out = []; for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) if (overlap(nodeBox(ns[i]), nodeBox(ns[j]))) out.push(ns[i].label + '/' + ns[j].label); return out; }); assert.deepEqual(bad, [], f); }
});

/* ---------- found in review ---------- */
test('a server is a server, not a compromised host', async () => {
  const v = await imp('web01 [server]\nx1 [Compromised host]\nh [host]', 'a.txt'); assert.equal(v.types.web01, 'server');
  const r = await app.page.evaluate(() => { const b = l => { const n = pg().nodes.find(n => n.label === l); return [n.style.badge || 'none', kindName(n)]; }; return { web: b('web01'), bad: b('x1'), h: b('h'), csv: exportCSV().split('\n').filter(l => /web01/.test(l))[0] }; });
  assert.deepEqual(r.web, ['none', 'Server']); assert.deepEqual(r.bad, ['skull', 'Compromised host']); assert.equal(r.h[0], 'none'); assert.match(r.csv, /web01,Server,/);
  const back = await app.page.evaluate(async () => { const x = exportDrawio(); blank(); await importText(x, 'a.drawio'); return doc.pages.flatMap(p => p.nodes).map(n => [n.label, kindName(n)]).sort(); }); assert.deepEqual(back.filter(x => x[0] !== 'h'), [['web01', 'Server'], ['x1', 'Compromised host']]);
  const ec2 = await imp('<mxfile><diagram name="a"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="app" style="shape=mxgraph.aws4.resourceIcon;resIcon=mxgraph.aws4.ec2" vertex="1" parent="1"><mxGeometry width="60" height="60" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>', 'a.drawio'); assert.equal(ec2.types.app, 'server'); assert.equal(await app.page.evaluate(() => kindName(pg().nodes[0])), 'Server'); });
test('CSV round trip: zones of the same name, nesting, inherited VLANs, awkward names, links to zones', async () => {
  const r = await app.page.evaluate(async () => { blank(); buildFromMermaid('flowchart LR\nsubgraph s1 [Site A 10.1.0.0/16]\nsubgraph g1 [Guest 10.1.5.0/24]\na1\nend\nend\nsubgraph s2 [Site B 10.2.0.0/16]\nsubgraph g2 [Guest 10.2.5.0/24]\nb1\nend\nend\nc1 --> g2\na1 --> c1\nc1 --> b1', false);
    const N = l => pg().nodes.find(n => n.label === l); pg().nodes.filter(n => n.label === 'Guest').forEach((z, i) => z.data.vlan = String(50 + i)); N('c1').label = 'core, "main"; (old)\nrow 2'; commit();
    const shape = () => ({ zones: pg().nodes.filter(n => n.kind === 'container').map(z => [zoneOf(z, pg())?.label || '', z.label, z.data.cidr, zoneVlan(z)].join('|')).sort(), links: pg().edges.map(e => [e.s.id, e.t.id].map(id => nodeById(id).label.replace(/\s+/g, ' ')).sort().join(' = ')).sort(), warn: checkDiagram().filter(i => i.sev !== 'info').length });
    const a = shape(), t = exportCSV(); blank(); await importText(t, 'x.csv'); return { a, b: shape(), toast: document.querySelector('.toast').textContent }; });
  assert.deepEqual(r.b, r.a); assert.equal(r.a.links.length, 3); assert.equal(r.a.zones.length, 4); assert.doesNotMatch(r.toast, /Not found/); });
test('CSV headers as other tools write them', async () => {
  let v = await imp('AssetName,AssetType,IPAddress,VLAN\nPC-1,Workstation,10.0.30.5,VLAN 30\nPC-2,Workstation,10.0.30.6,VLAN 30', 'lansweeper.csv'); assert.deepEqual(v.nodes, ['PC-1', 'PC-2']); assert.equal(v.data['PC-1'].ip, '10.0.30.5'); assert.equal(v.data['PC-1'].vlan, '30'); assert.deepEqual(v.zones, ['VLAN 30']); assert.equal(v.types['PC-1'], 'desktop');
  v = await imp('Name,Status,Site,Role,Manufacturer,Type,IP Address\npdu-1,Active,HQ,PDU,APC,AP7901,\nsw-1,Active,HQ,Access switch,Cisco,C9300-48P,10.0.0.2/24', 'netbox.csv'); assert.equal(v.types['sw-1'], 'switch'); assert.notEqual(v.types['pdu-1'], 'ap'); assert.equal(v.data['sw-1'].model, 'C9300-48P');
  v = await imp('Name,IP,Site,Subnet\na,10.0.1.5,HQ,10.0.1.0/24\nb,10.0.2.5,HQ,10.0.2.0/24\nc,,HQ,', 'site.csv'); assert.deepEqual(v.zones, ['HQ', 'HQ', 'HQ']); assert.equal(await app.page.evaluate(() => checkDiagram().filter(i => i.sev !== 'info').length), 0); });
test('Mermaid: shapes named like keywords, multi-line attributes, links to itself', async () => {
  const v = await imp('flowchart LR\nclick-house --> graph-db\ntitle-svc --> end-user\nsubgraph-x --> style-guide\nA@{\n  shape: cyl\n  label: "Orders, all"\n}\nA --> A\nA --> click-house', 'a.mmd');
  assert.deepEqual(v.links, ['click-house->graph-db', 'title-svc->end-user', 'subgraph-x->style-guide', 'Orders, all->click-house']); assert.equal(v.types['Orders, all'], 'cylinder'); assert.equal(v.nodes.length, 7); assert.match(v.toast, /1 link from a shape to itself/);
  assert.deepEqual((await imp('graph-db -> api', 'a.txt')).links, ['graph-db->api']); });
test('Markdown: every Mermaid chart becomes a page, the prose is left alone', async () => {
  const v = await imp('# Network\n\nThe core -> edge link is old.\n\n```mermaid\nflowchart LR\na --> b\n```\n\nText: more.\n\n```mermaid\nsequenceDiagram\nA->>B: hi\n```\n\n```mermaid\ngraph TD\nc --> d --> e\n```\n', 'notes.md'); assert.deepEqual(v.links, ['c->d', 'd->e']); assert.equal(v.pages.length, 4); assert.match(v.toast, /3 Mermaid charts/);
  assert.equal(await app.page.evaluate(() => { undo(); return doc.pages.length; }), 1); assert.match((await imp('# Only text\n\nNothing here.', 'x.md')).toast, /text as notes/); });
test('draw.io: labels in blocks, layers, groups, ports, backgrounds and pools', async () => {
  const cell = (id, style, x, y, w, h, o = {}) => `<mxCell id="${id}" value="${o.v || ''}" style="${style}" vertex="1" parent="${o.p || '1'}"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"${o.rel ? ' relative="1"' : ''}>${o.off ? `<mxPoint x="${o.off[0]}" y="${o.off[1]}" as="offset"/>` : ''}</mxGeometry></mxCell>`, edge = (id, s, t) => `<mxCell id="${id}" style="" edge="1" parent="1" source="${s}" target="${t}"><mxGeometry relative="1" as="geometry"/></mxCell>`;
  const x = `<mxfile><diagram name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" value="Base" parent="0"/><mxCell id="L2" value="Hidden" parent="0" visible="0"/><mxCell id="L3" value="Fixed" parent="0" style="locked=1"/>${cell('bg', 'rounded=0;fillColor=#eeeeee', 0, 0, 600, 400)}${cell('a', 'rounded=0', 40, 40, 100, 50, { v: 'SW1&lt;div&gt;10.0.0.5&lt;/div&gt;' })}${cell('b', 'rounded=0', 300, 200, 100, 50, { v: 'B' })}${cell('g', 'group', 700, 100, 200, 100)}${cell('g1', 'ellipse', 10, 10, 60, 40, { v: 'in group', p: 'g' })}${cell('port', 'ellipse', 1, 0.5, 10, 10, { v: 'P1', p: 'b', rel: 1, off: [-5, -5] })}${cell('h', 'rounded=0', 0, 500, 50, 50, { v: 'H', p: 'L2' })}${edge('e1', 'a', 'b')}${edge('e2', 'b', 'g')}</root></mxGraphModel></diagram></mxfile>`;
  await imp(x, 'a.drawio'); const r = await app.page.evaluate(() => { const p = pg(), N = l => p.nodes.find(n => n.label === l); const e = p.edges[1]; return { a: !!N('SW1\n10.0.0.5'), bg: p.nodes.find(n => n.w === 600).kind, vis: p.layers.map(l => [l.name, l.visible !== false, !!l.locked]), port: [N('P1').x, N('P1').y], g: [!!e.t.id, nodeById(e.t.id)?.x] }; });
  assert.deepEqual(r, { a: true, bg: 'container', vis: [['Base', true, false], ['Hidden', false, false], ['Fixed', true, true]], port: [395, 220], g: [true, 700] });
  const again = await app.page.evaluate(async () => { const t = exportDrawio(); blank(); await importText(t, 'b.drawio'); return doc.pages.at(-1).layers.map(l => [l.name, l.visible !== false, !!l.locked]); }); assert.deepEqual(again, r.vis); });
test('YAML: a VLAN range stays a range', async () => {
  const r = await app.page.evaluate(() => { blank(); hlyBuild(hlyRead('visionchart: homelab/1\ntitle: T\ndevices:\n  - {id: sw, name: sw, role: switch, interfaces: [{name: LAN, mode: trunk, vlans: "1-4094"}]}\n  - {id: fw, name: fw, role: firewall}\nlinks:\n  - {from: fw, to: sw, vlans: "10,20-24"}\n', 'a.yaml'), 'replace'); return hlyExportText('all'); }); assert.match(r, /1-4094/); assert.ok(r.length < 3000, r.length); });
test('YAML round trip: long VLAN lists on ports and the height of rack devices', async () => {
  const r = await app.page.evaluate(() => { const vl = Array.from({ length: 300 }, (_, i) => 100 + i * 2).join(','); blank(); hlyBuild(hlyRead(`visionchart: homelab/1\ntitle: T\nracks:\n  - {name: R1, units: 12}\ndevices:\n  - {id: sw, name: sw, role: switch, ports: {count: 8, map: [{port: 1, tagged: "${vl}"}]}}\n  - {id: ups, name: ups, role: power, rack: {name: R1, u: 1, height: 1}}\n  - {id: srv, name: srv, role: server, rack: {name: R1, u: 2, height: 3}}\n`, 'a.yaml'), 'replace');
    const a = hlyExportText('all'); hlyBuild(hlyRead(a, 'b.yaml'), 'replace'); const b = hlyExportText('all'), ports = doc.pages.flatMap(p => p.nodes).map(n => n.portInfo?.p1?.tagged).find(Boolean); return { same: a === b, n: parseVlans(ports).size, h: [...b.matchAll(/height: (\d)/g)].map(m => m[1]).sort() }; }); assert.deepEqual(r, { same: true, n: 300, h: ['1', '3'] }); });
test('cables lead around shapes after an import, follow a move, and leave hand-made bends alone', async () => {
  let campus = ''; for (let d = 0; d < 6; d++) { campus += `core1 -- dist${d}\ncore2 -- dist${d}\n`; for (let x = 0; x < 7; x++) campus += `dist${d} -- acc${d}-${x}\ndist${(d + 1) % 6} -- acc${d}-${x}\n`; }
  const r = await app.page.evaluate(async files => { const hits = () => { const S = pg().nodes.filter(n => n.kind !== 'container').map(nodeBox); return pg().edges.filter(e => shapesHit(edgeGeom(e).pts, S)).length; }, out = { hits: {} };
    for (const [n, t] of Object.entries(files)) { blank(); if (/yaml/.test(n)) hlyBuild(hlyRead(t, n), 'replace'); else await importText(t, n); out.hits[n] = hits(); closeDialog(); }
    out.auto = pg().edges.filter(e => e.auto).length; const e = pg().edges.find(e => e.auto), n = nodeById(e.s.id), old = JSON.stringify([e.pts, e.auto]); n.x += 37; n.y -= 60; out.ignored = bendsOf(e).length; commit(); out.again = JSON.stringify([e.pts, e.auto]) !== old && (!e.auto || e.auto === routeMark(e)); out.afterMove = hits(); undo(); out.undone = JSON.stringify((x => [x.pts, x.auto])(edgeById(e.id))) === old;
    const m = pg().edges.find(e => e.auto && e.id !== undefined); delete m.auto; m.pts[0].x += 5; const mine = JSON.stringify(m.pts); commit(); nodeById(m.s.id).x += 20; commit(); out.mine = JSON.stringify(edgeById(m.id).pts) === mine && edgeById(m.id).auto === undefined;
    const all = pg().nodes.map(n => n.id), k = pg().edges.find(e => e.auto), was = JSON.stringify(k.pts), mark = k.auto; selectOnly(all); nudge(30, 10); nudgeDone(); out.together = k.auto === mark && JSON.stringify(k.pts) !== was && k.auto === routeMark(k);
    const d = JSON.parse(JSON.stringify(doc)); d.pages[d.active].edges[0].auto = '"><img>'; const c = sanitizeDoc(d).doc; out.clean = c.pages[c.active].edges[0].auto === undefined && c.pages[c.active].edges.some(e => e.auto);
    const x = exportDrawio(); out.drawio = (x.match(/<mxPoint /g) || []).length > 100; return out; }, { 'architecture-board.yaml': example('architecture-board.yaml'), 'enterprise-network.csv': example('enterprise-network.csv'), 'hybrid-platform.mmd': example('hybrid-platform.mmd'), 'topology.txt': example('topology.txt'), 'campus.txt': campus });
  assert.deepEqual(r.hits, { 'architecture-board.yaml': 0, 'enterprise-network.csv': 0, 'hybrid-platform.mmd': 0, 'topology.txt': 0, 'campus.txt': 0 }); assert.ok(r.auto > 20); assert.equal(r.ignored, 0); assert.deepEqual([r.again, r.undone, r.mine, r.together, r.clean, r.drawio], [true, true, true, true, true, true], JSON.stringify(r)); });
test('a bend moved by hand becomes the user\'s own', async () => {
  const at = await app.page.evaluate(() => { blank(); buildFromText('a -- b\nb -- c\na -- c', false); const [a, b, c] = pg().nodes; a.x = 100; b.x = 300; c.x = 500; a.y = b.y = c.y = 200; pg().edges.forEach(e => { e.pts = []; delete e.auto; }); routeAround(); commit(); render(); fit(); const e = pg().edges.find(e => e.auto); if (!e) return null; selectOnly([e.id]); render(); const q = toScreen(e.pts[0].x, e.pts[0].y); return { id: e.id, x: q.x, y: q.y }; }); assert.ok(at, 'the cable from a to c goes around b');
  await app.page.waitForTimeout(100); await app.page.mouse.move(at.x, at.y); await app.page.mouse.down(); await app.page.mouse.move(at.x + 25, at.y - 30, { steps: 4 }); await app.page.mouse.up(); assert.deepEqual(await app.page.evaluate(id => [edgeById(id).auto === undefined, edgeById(id).pts.length > 0], at.id), [true, true]); });
test('hard names survive the way out to Mermaid and back', async () => {
  const names = ['a"b', '```', 'back`tick', '#quot;', '#35;', 'a|b', 'a;b', '[x]', '<b>x</b>', 'a --> b', 'end', 'ünï 漢字 🙂'];
  const r = await app.page.evaluate(async names => { openDoc(newDoc()); const P = pg(), mk = (t, i) => ({ id: 'n' + i, kind: 'shape', type: 'rect', x: i * 200, y: 0, w: 120, h: 60, rot: 0, label: t, style: defaultStyle('shape'), data: {}, layer: P.layers[0].id }); P.nodes.push(...names.map(mk)); commit(); const t = exportMermaid(); openDoc(newDoc()); await importText(t, 'a.mmd'); return pg().nodes.map(n => n.label); }, names); assert.deepEqual(r, names); });
