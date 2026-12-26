#!/usr/bin/env node
// End-to-end test of the Docker deployment: two browsers against a running server.
//
//   VC_URL=http://127.0.0.1:8080 VC_TEST_PASSWORD=… node tools/test/server.e2e.js
//
// Set VC_CONTAINER to the container's name to also test a restart and an outage (docker stop / start).
// Use a server with an empty data directory; the test creates, changes and deletes diagrams.
const assert = require('node:assert/strict'), { execFileSync } = require('node:child_process');
const { launch, openApp } = require('./lib');
const url = process.env.VC_URL || 'http://127.0.0.1:8080', password = process.env.VC_TEST_PASSWORD, box = process.env.VC_CONTAINER;
const step = async (name, f) => { const t = Date.now(); await f(); console.log(`ok  ${name} (${Date.now() - t} ms)`); };

(async () => {
  const browser = await launch(), ignore = /Failed to load resource/;   // expected: 401, 409 and the outage
  const signIn = async page => { await page.waitForSelector('#srvPw'); await page.fill('#srvPw', password); await page.click('#srvPwGo'); await page.waitForSelector('.scrim', { state: 'detached' }); };
  const status = (page, re) => page.waitForFunction(s => new RegExp(s).test(document.querySelector('#stSrv').textContent), re.source, { timeout: 15000 });
  const requests = [];
  const a = await openApp(browser, { url, ignore }); a.page.on('request', r => { if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url())) requests.push(r.url()); });
  await step('a wrong password is refused, the right one signs in', async () => {
    await a.page.waitForSelector('#srvPw'); await a.page.fill('#srvPw', 'not the password'); await a.page.click('#srvPwGo');
    await a.page.waitForFunction(() => /not right/.test(document.querySelector('#srvPwMsg').textContent)); await signIn(a.page); await status(a.page, /Not on the server/); });
  await step('Ctrl+S creates the diagram, later edits are autosaved', async () => {
    await a.page.evaluate(() => { blank(); doc.title = 'Branch office'; buildFromText('fw01 [firewall] 10.1.0.1\nfw01 -> sw01 : trunk\nsw01 -- nas01', false); });
    await a.page.keyboard.press('Control+s'); await status(a.page, /version 1$/);
    await a.page.evaluate(() => { pg().nodes[0].data.owner = 'NetOps'; commit(); }); await status(a.page, /version 2$/); });
  await step('undo keeps the diagram on the server', async () => { await a.page.keyboard.press('Control+z'); await status(a.page, /version 3$/); await a.page.evaluate(() => redo()); await status(a.page, /version 4$/); });
  await step('a reload restores the link and does not add a version', async () => { await a.page.reload(); await a.page.waitForFunction(() => document.querySelectorAll('#gNodes [data-nid]').length > 0); await status(a.page, /version 4$/); await a.page.waitForTimeout(3000); await status(a.page, /version 4$/); });

  const b = await openApp(browser, { url, ignore }); await signIn(b.page);
  await step('a second browser opens the same diagram', async () => {
    await b.page.click('#stSrv'); await b.page.click('[data-srv=open]'); await status(b.page, /version 4$/);
    assert.deepEqual(await b.page.evaluate(() => [doc.title, pg().nodes.map(n => n.label).sort(), pg().edges.length]), ['Branch office', ['fw01', 'nas01', 'sw01'], 2]); });
  await step('conflict: nothing is overwritten silently, "copy" keeps both', async () => {
    await a.page.evaluate(() => { pg().nodes.find(n => n.label === 'nas01').label = 'nas-A'; commit(); }); await status(a.page, /version 5$/);
    await b.page.evaluate(() => { pg().nodes.find(n => n.label === 'nas01').label = 'nas-B'; commit(); }); await b.page.waitForSelector('#cfCopy', { timeout: 15000 });
    await b.page.click('#cfCopy'); await status(b.page, /version 1$/);
    const titles = await b.page.evaluate(async () => (await srvApi('GET', '/diagrams')).data.map(x => x.title).sort()); assert.deepEqual(titles, ['Branch office', 'Branch office (my copy)']); });
  await step('conflict: "replace theirs" leaves theirs in the history', async () => {
    await b.page.evaluate(async () => { const x = (await srvApi('GET', '/diagrams')).data.find(x => x.title === 'Branch office'); await srvOpen(x.id); }); await status(b.page, /version 5$/);
    await a.page.evaluate(() => { pg().nodes[0].data.notes = 'from A'; commit(); }); await status(a.page, /version 6$/);
    await b.page.evaluate(() => { pg().nodes[0].data.notes = 'from B'; commit(); }); await b.page.waitForSelector('#cfOver', { timeout: 15000 }); await b.page.click('#cfOver'); await status(b.page, /version 7$/);
    const notes = await b.page.evaluate(async () => { const id = srvLink().id; return Promise.all([6, 7].map(async v => (await srvApi('GET', `/diagrams/${id}/versions/${v}`)).data.pages[0].nodes[0].data.notes)); }); assert.deepEqual(notes, ['from A', 'from B']); });
  await step('named version, history preview and restore', async () => {
    await b.page.evaluate(() => openHistory()); await b.page.waitForSelector('#srvPic svg'); await b.page.click('#srvName'); await b.page.fill('#srvNote', 'Before the move'); await b.page.click('#srvNoteGo'); await status(b.page, /version 8$/);
    await b.page.evaluate(() => { pg().nodes = []; pg().edges = []; commit(); }); await status(b.page, /version 9$/);
    await b.page.evaluate(() => openHistory()); await b.page.waitForSelector('#srvPic svg'); await b.page.click('.srvlist button:has-text("Before the move")'); await b.page.waitForFunction(() => /added|removed/.test(document.querySelector('#srvInfo').textContent)); assert.match(await b.page.textContent('#srvInfo'), /5 removed/);
    await b.page.click('#srvBack'); await status(b.page, /version 10$/); assert.equal(await b.page.evaluate(() => pg().nodes.length), 3); });
  await step('an autosave never replaces the work of someone else in the history', async () => {
    const id = await b.page.evaluate(() => srvLink().id); await a.page.evaluate(async id => { await srvOpen(id, 0, false); pg().nodes[0].data.owner = 'Anna'; commit(); }, id); await status(a.page, /version 11$/);
    await b.page.evaluate(async id => { await srvOpen(id, 0, false); pg().nodes[0].data.owner = 'Ben'; commit(); }, id); await status(b.page, /version 12$/); await b.page.evaluate(() => { pg().nodes[0].data.owner = 'Ben again'; commit(); }); await status(b.page, /version 13$/);
    const r = await b.page.evaluate(async id => { const v = (await srvApi('GET', `/diagrams/${id}/versions`)).data.versions.map(x => x.rev); return [v.filter(x => x > 10), (await srvApi('GET', `/diagrams/${id}/versions/11`)).data.pages[0].nodes[0].data.owner]; }, id); assert.deepEqual(r, [[11, 13], 'Anna']); });
  await step('opening another file does not write over the server copy', async () => {
    const id = await b.page.evaluate(() => srvLink().id); await b.page.evaluate(() => { blank(); buildFromText('x -> y', false); }); await status(b.page, /Not on the server/); await b.page.waitForTimeout(2600);
    assert.equal(await b.page.evaluate(async id => (await srvApi('GET', '/diagrams/' + id + '/versions')).data.rev, id), 13);
    await b.page.evaluate(() => { while (hist.undo.length && !(srvLink())) undo(); }); await status(b.page, /version 13$/); });
  await step('a hostile diagram on the server cannot run script', async () => {
    const r = await b.page.evaluate(async () => { window.__x = 0; const pay = '"><img src=x onerror="__x=1"><svg onload="__x=1">'; const d = JSON.parse(srvBody()); d.title = pay; d.pages[0].nodes.forEach(n => { n.label = pay; n.style.dash = pay; n.style.fill = pay; n.data = { crit: pay, host: pay }; }); d.pages[0].edges.forEach(e => { e.style.dash = pay; e.label = pay; });
      const m = (await srvApi('POST', '/diagrams', JSON.stringify({ doc: d, note: pay }))).data; await srvOpen(m.id); await openServer(); await new Promise(r => setTimeout(r, 300)); await openHistory(m.id); await new Promise(r => setTimeout(r, 500)); const on = [...document.querySelectorAll('*')].some(el => [...el.attributes].some(a => /^on/i.test(a.name))); closeDialog(); await srvApi('DELETE', '/diagrams/' + m.id); return { x: window.__x, on }; });
    assert.deepEqual(r, { x: 0, on: false }); });
  await step('delete goes to the trash and comes back', async () => {
    const r = await b.page.evaluate(async () => { const l = (await srvApi('GET', '/diagrams')).data, id = l.find(x => /copy/.test(x.title)).id; await srvApi('DELETE', '/diagrams/' + id); const gone = (await srvApi('GET', '/diagrams')).data.length; await srvApi('POST', '/trash/' + id + '/restore'); return [l.length, gone, (await srvApi('GET', '/diagrams')).data.length]; }); assert.deepEqual(r, [2, 1, 2]); });
  // A third browser window with nothing in it, as somebody opens the page for the first time.
  const c = await openApp(browser, { url, ignore, empty: true }); await signIn(c.page); const P = c.page, tpl = id => P.evaluate(id => { addTemplate(TEMPLATES.find(t => t.id === id), 'replace'); }, id);
  const onServer = title => P.evaluate(async t => { const m = (await srvApi('GET', '/diagrams')).data.filter(x => x.title === t); if (!m.length) return null; const d = (await srvApi('GET', '/diagrams/' + m[0].id)).data; return [m.length, d.pages[0].nodes.length, 'demo' in d]; }, title);
  await step('undo into another diagram never writes over the one on the server, in both directions', async () => {
    await tpl('office'); await P.evaluate(() => openExamples()); await P.evaluate(() => { document.querySelector('#btnAddPage').click(); }); await tpl('rack'); await P.keyboard.press('Control+s'); await status(P, /version 1$/); await P.evaluate(() => { pg().nodes[1].label = 'worked on'; commit(); }); await status(P, /version 2$/); const was = await onServer('Rack elevation');
    for (let i = 0; i < 4; i++) await P.evaluate(() => undo()); assert.equal(await P.evaluate(() => doc.title), 'Office network'); await status(P, /Not on the server/); await P.waitForTimeout(3000); assert.deepEqual(await onServer('Rack elevation'), was); assert.equal(await onServer('Office network'), null);
    await P.keyboard.press('Control+s'); await status(P, /version 1$/); const office = await onServer('Office network'); for (let i = 0; i < 4; i++) await P.evaluate(() => redo()); assert.equal(await P.evaluate(() => doc.title), 'Rack elevation'); await P.waitForTimeout(3000); assert.deepEqual(await onServer('Office network'), office); assert.deepEqual(await onServer('Rack elevation'), was); });
  await step('a diagram that is on no server is kept when one from the server is opened', async () => {
    await P.evaluate(() => { newWorkspace(); buildFromText('only -> here', false); doc.title = 'Local work'; commit(); }); await P.evaluate(async () => { const m = (await srvApi('GET', '/diagrams')).data.find(x => x.title === 'Rack elevation'); await srvOpen(m.id); }); await P.waitForFunction(() => /Local work.*is kept/.test(document.querySelector('.toast')?.textContent));
    assert.deepEqual(await P.evaluate(() => libDocs().map(l => l.name).filter(n => n === 'Local work')), ['Local work']); });
  await step('looking back and forth between two copies costs none of the others, and what the server has makes none', async () => {
    for (const t of ['Alpha', 'Beta', 'Gamma']) await P.evaluate(t => { newWorkspace(); buildFromText(t + ' -> x', false); doc.title = t; commit(); }, t); await P.evaluate(() => newWorkspace()); const names = () => P.evaluate(() => libDocs().map(l => l.name).sort()), had = await names();
    for (let i = 0; i < 7; i++) for (const t of ['Beta', 'Gamma']) { await P.evaluate(() => openSaved()); await P.click(`.dlg tr:has-text("${t}") [data-open]`); await P.waitForFunction(t => doc.title === t, t); } assert.deepEqual(await names(), had);
    await P.evaluate(async () => { const m = (await srvApi('GET', '/diagrams')).data.find(x => x.title === 'Rack elevation'); await srvOpen(m.id); newWorkspace(); }); assert.deepEqual(await names(), had); });
  await step('an example that was saved belongs to the user, also after undo', async () => {
    await P.evaluate(() => { openExamples(); pg().nodes[0].label = 'changed'; commit(); }); await P.keyboard.press('Control+s'); await status(P, /version 1$/); await P.keyboard.press('Control+z'); await status(P, /version 2$/); assert.equal((await onServer('Examples'))[2], false); const n = await P.evaluate(() => doc.pages.length);
    await P.click('#btnAddPage'); assert.equal(await P.evaluate(() => doc.pages.length), n + 1); await status(P, /version 3$/); });
  await c.close();
  if (box) {
    await step('five 24 MB diagrams saved at once fit in the container', async () => {
      const r = await b.page.evaluate(async () => { const doc = JSON.stringify({ app: 'patchbay', title: 'big', pages: [{ nodes: [{ src: 'x'.repeat(24 << 20) }], edges: [] }] }); const made = await Promise.all([1, 2, 3, 4, 5].map(() => srvApi('POST', '/diagrams', `{"doc":${doc}}`).then(r => r.data.id, e => 'failed: ' + e.message)));
        const back = await srvApi('GET', '/diagrams/' + made[0]); for (const id of made) { await srvApi('DELETE', '/diagrams/' + id); await srvApi('DELETE', '/trash/' + id); } return { made: made.filter(x => /^[0-9a-f]{16}$/.test(x)).length, back: back.data.pages[0].nodes[0].src.length }; });
      assert.deepEqual(r, { made: 5, back: 24 << 20 }); assert.equal(execFileSync('docker', ['inspect', '-f', '{{.State.OOMKilled}} {{.RestartCount}}', box]).toString().trim(), 'false 0'); });
    await step('server down: work continues, and is sent when the server is back', async () => {
      const before = await a.page.evaluate(async () => { const x = (await srvApi('GET', '/diagrams')).data.find(x => x.title === 'Branch office'); await srvOpen(x.id); return srvLink().rev; }); execFileSync('docker', ['stop', '-t', '5', box]);
      await a.page.evaluate(() => { pg().nodes[0].data.notes = 'made offline'; commit(); }); await status(a.page, /not reachable/); execFileSync('docker', ['start', box]); await a.page.waitForTimeout(1500);
      // The restart signed everyone out: the next save asks for the password, then carries on.
      await a.page.keyboard.press('Control+s'); await signIn(a.page); await status(a.page, new RegExp(`version ${before + 1}$`));
      assert.equal(await a.page.evaluate(async () => (await srvApi('GET', '/diagrams/' + srvLink().id)).data.pages[0].nodes[0].data.notes), 'made offline'); }); }
  assert.deepEqual(requests, [], 'requests to another host'); await a.close(); await b.close(); await browser.close(); console.log('PASS');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
