#!/usr/bin/env node
// A browser against a server whose volume really is full: nothing gets damaged or lost, the message says what is
// wrong, the server starts again, and making room is possible in the app itself.
//
//   VC_URL=http://127.0.0.1:8081 VC_TEST_PASSWORD=… VC_CONTAINER=name node tools/test/server-full.e2e.js
//
// The container needs a small, empty volume that survives a restart, for example:
//   mount -t tmpfs -o size=3m,uid=65532,mode=700 tmpfs /mnt/small   and   docker run -v /mnt/small:/data …
const assert = require('node:assert/strict'), { execFileSync } = require('node:child_process');
const { launch, openApp } = require('./lib');
const url = process.env.VC_URL || 'http://127.0.0.1:8081', password = process.env.VC_TEST_PASSWORD, box = process.env.VC_CONTAINER;
const step = async (name, f) => { const t = Date.now(); await f(); console.log(`ok  ${name} (${Date.now() - t} ms)`); };

(async () => {
  const b = await launch(), a = await openApp(b, { url, ignore: /Failed to load resource/ }), p = a.page;
  const signIn = async () => { await p.waitForSelector('#srvPw'); await p.fill('#srvPw', password); await p.click('#srvPwGo'); await p.waitForSelector('.scrim', { state: 'detached' }); };
  const status = re => p.waitForFunction(s => new RegExp(s).test(document.querySelector('#stSrv').textContent), re.source, { timeout: 25000 });
  const health = async () => { const r = await fetch(url + '/healthz'); return r.status + ' ' + (await r.json()).status; };
  // How many diagrams are there, and can every one be read?
  const all = () => p.evaluate(async () => { const l = (await srvApi('GET', '/diagrams')).data; let ok = 0; for (const m of l) if ((await srvApi('GET', '/diagrams/' + m.id)).data.pages[0].nodes.length) ok++; return [l.length, ok]; });
  const stored = () => p.evaluate(async () => (await srvApi('GET', '/diagrams/' + srvLink().id)).data.pages[0].nodes[0].data.notes || '');
  await signIn(); let count;
  await step('a diagram is stored', async () => { await p.evaluate(() => { blank(); doc.title = 'Main'; buildFromText('fw01 -> sw01\nsw01 -- nas01', false); }); await p.keyboard.press('Control+s'); await status(/version 1$/); });
  await step('the volume fills up, and the answer says so', async () => {
    const r = await p.evaluate(async () => { const out = [], noise = n => { const u = new Uint8Array(n); for (let i = 0; i < n; i += 65536) crypto.getRandomValues(u.subarray(i, i + 65536)); return btoa(Array.from(u, c => String.fromCharCode(c)).join('')); };
      for (const size of [300000, 40000, 4000, 600]) for (let i = 0; i < 60; i++) { const d = JSON.parse(srvBody()); d.title = `Fill ${size} ${i}`; d.pages[0].nodes[0].data.notes = noise(size); try { await srvApi('POST', '/diagrams', JSON.stringify({ doc: d, note: '' })); } catch (e) { out.push([e.status, /disk of the server is full/.test(e.message)]); break; } } return out; });
    assert.deepEqual(r, [[507, true], [507, true], [507, true], [507, true]]); const [n, ok] = await all(); assert.ok(n > 3); assert.equal(ok, n); count = n; });
  await step('changes stay in the browser, and it says that they are not on the server', async () => {
    await p.evaluate(() => { pg().nodes[0].data.notes = 'edit ' + Array.from({ length: 6000 }, () => Math.random().toString(36).slice(2)).join(''); commit(); }); await status(/Not saved on the server . kept in this browser . version 1 is there/);
    assert.match(await p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join()), /disk of the server is full/); assert.equal(await stored(), '');
    assert.match(await p.evaluate(() => { saveLocal(); return JSON.parse(localStorage.getItem('patchbay.doc')).pages[0].nodes[0].data.notes; }), /^edit /); });
  if (box) await step('the server starts again on the full volume, and everything is still there', async () => {
    execFileSync('docker', ['restart', box], { stdio: 'ignore' }); for (let i = 0; i < 40 && !(await health().catch(() => '')); i++) await new Promise(r => setTimeout(r, 250)); assert.match(await health(), /^200 /);
    await status(/Signed out of the server/); await p.click('#stSrv'); await signIn(); assert.deepEqual(await all(), [count, count]); });
  await step('deleting and emptying the trash works on a full volume; the waiting changes then arrive', async () => {
    await p.evaluate(async () => { for (const m of (await srvApi('GET', '/diagrams')).data.filter(m => /^Fill 300000/.test(m.title)).slice(0, 2)) { await srvApi('DELETE', '/diagrams/' + m.id); await srvApi('DELETE', '/trash/' + m.id); } });
    await status(/On the server . version 2$/); assert.match(await stored(), /^edit /); assert.deepEqual(await all(), [count - 2, count - 2]); });
  assert.deepEqual(a.errors, []); await b.close(); console.log('All steps passed'); process.exit();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
