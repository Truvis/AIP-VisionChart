// Saving to a server under unlucky timing: slow answers, saves that cross, a server that is down, two tabs.
// The server here is a stand-in with the same API that lets the test delay or drop answers; the real one is
// tested by server/server_test.go and server.e2e.js.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
const { launch, openApp, root } = require('./lib');

let browser, srv, url, page0, delay = 0, down = false, n = 0; const store = new Map(), log = [];
const newest = id => store.get(id).v.at(-1), text = id => JSON.stringify(newest(id).doc);
const sum = d => ({ id: d.id, title: d.v.at(-1).doc.title, rev: d.v.length, versions: d.v.map((x, i) => ({ rev: i + 1, time: new Date(), since: new Date(), bytes: 1, pages: 1, items: 1, auto: x.auto, note: x.note })) });
async function answer(q, r) {
  let b = ''; for await (const c of q) b += c;
  const send = (code, o, h = {}) => { r.writeHead(code, { 'content-type': 'application/json', ...h }); r.end(JSON.stringify(o)); };
  if (q.url === '/') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(page0); }
  if (down) return q.socket.destroy(); if (q.url === '/api/me') return send(200, { signedIn: true, password: true, maxBytes: 25e6 });
  if (delay && q.method !== 'GET') await new Promise(x => setTimeout(x, delay));
  const m = q.url.match(/^\/api\/diagrams(?:\/(\w+))?(\/versions(?:\/(\d+))?)?$/); if (!m) return send(404, {});
  if (q.method === 'POST') { const d = { id: String(++n).padStart(16, '0'), v: [JSON.parse(b)] }; store.set(d.id, d); log.push('create'); return send(201, sum(d)); }
  const d = store.get(m[1]); if (!d) return m[1] ? send(404, { error: 'gone' }) : send(200, [...store.values()].map(sum));
  if (q.method === 'PUT') { if (+q.headers['if-match'] !== d.v.length) { log.push('409'); return send(409, { error: 'x', current: sum(d) }); } const j = JSON.parse(b); d.v.push(j); log.push((j.auto ? 'auto' : 'manual') + (j.note ? ':' + j.note : '')); return send(200, sum(d)); }
  if (m[2] && !m[3]) return send(200, sum(d)); const rev = +m[3] || d.v.length; if (d.merged && d.merged.has(rev)) return send(404, { error: 'merged into a newer version' }); return send(200, d.v[rev - 1].doc, { etag: `"${rev}"` });
}
before(async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vc-sync-')), 'server.html'); execFileSync('python3', [path.join(root, 'build.py'), '--target', 'server', '--out', out]); page0 = fs.readFileSync(out, 'utf8');
  srv = http.createServer((q, r) => answer(q, r).catch(e => { console.error(e); r.destroy(); })); await new Promise(r => srv.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${srv.address().port}/`; browser = await launch();
});
after(async () => { await browser.close(); srv.closeAllConnections(); srv.close(); });

// A saved diagram in a browser of its own. edit(label) renames the first shape.
async function open(title) {
  delay = 0; down = false; const a = await openApp(browser, { url, ignore: /Failed to load/, context: {} }); const p = a.page;
  await p.evaluate(async t => { window.edit = s => { pg().nodes[0].label = s; commit(); }; blank(); doc.title = t; buildFromText('a -> b', false); await srvSave(false); }, title);
  const id = await p.evaluate(() => srvLink().id); log.length = 0; return Object.assign(a, { id, until: async (f, what) => { for (let i = 0; i < 100; i++) { if (f()) return; await p.waitForTimeout(80); } assert.fail('never happened: ' + what); } });
}
const theirs = (id, label) => { const d = structuredClone(newest(id).doc); d.title = label; store.get(id).v.push({ doc: d }); };

test('a version named while an autosave is on its way keeps its name', async () => {
  const a = await open('named'); delay = 300; const ok = await a.page.evaluate(() => { edit('A1'); srvSave(true); edit('A2'); return srvSave(false, 'Before the change'); });
  assert.equal(ok, true); assert.deepEqual(log, ['auto', 'manual:Before the change']); assert.match(text(a.id), /A2/); await a.close(); });
test('the last edit reaches the server when another file is opened; undoing back to another diagram writes nothing over either', async () => {
  const a = await open('switch'); delay = 300; await a.page.evaluate(() => { edit('X1'); srvSave(true); edit('X2'); blank(); }); await a.until(() => /X2/.test(text(a.id)), 'X2 saved'); assert.equal(await a.page.evaluate(() => !!srvLink()), false); await a.close();
  const b = await open('undo'); const two = await b.page.evaluate(async () => { blank(); buildFromText('second', false); await srvSave(false); const id = srvLink().id; edit('second-edited'); await srvSave(true); edit('oops'); await new Promise(r => setTimeout(r, 700)); while (doc.title !== 'undo') undo(); return id; });
  await b.page.waitForTimeout(3000); assert.match(text(b.id), /"a"/); assert.ok(!/second/.test(text(b.id))); assert.match(text(two), /second-edited/); await b.close(); });
test('conflict: "Load theirs" loads theirs, without asking again', async () => {
  const a = await open('mine'); theirs(a.id, 'THEIRS'); await a.page.evaluate(() => edit('my edit')); await a.page.click('#cfTheirs'); await a.page.waitForFunction(() => doc.title === 'THEIRS'); await a.page.waitForTimeout(400);
  assert.deepEqual(log, ['409']); assert.equal(await a.page.locator('.scrim').count(), 0); await a.close(); });
test('conflict: a named version keeps its name when the user replaces theirs', async () => {
  const a = await open('note'); theirs(a.id, 'THEIRS'); await a.page.evaluate(() => { edit('mine'); srvSave(false, 'Release 1'); }); await a.page.click('#cfOver'); await a.until(() => log.includes('manual:Release 1'), 'the named save'); await a.close(); });
test('conflict on a diagram that is no longer open: the edits are kept as a copy', async () => {
  const a = await open('left'); theirs(a.id, 'THEIRS'); const had = store.size; await a.page.evaluate(() => { edit('my last edit'); blank(); }); await a.until(() => store.size > had, 'a copy');
  const copy = [...store.values()].at(-1); assert.equal(copy.v[0].doc.title, 'left (my copy)'); assert.match(JSON.stringify(copy.v[0].doc), /my last edit/); assert.equal(newest(a.id).doc.title, 'THEIRS'); await a.close(); });
test('questions wait until the open dialog is closed and nothing is being typed', async () => {
  const a = await open('typing'); await a.page.evaluate(() => { openFromText(); $('#ftIn').value = 'half an hour of typing'; }); theirs(a.id, 'THEIRS'); await a.page.evaluate(() => { edit('q'); srvSave(true); window.dispatchEvent(new StorageEvent('storage', { key: 'patchbay.doc', newValue: '{}' })); }); await a.page.waitForTimeout(1200);
  assert.equal(await a.page.inputValue('#ftIn'), 'half an hour of typing'); await a.page.evaluate(() => closeDialog()); await a.page.waitForSelector('.scrim'); await a.close(); });
test('server down: named versions and diagrams that were closed meanwhile are sent when it is back', async () => {
  const a = await open('offline'); down = true; await a.page.evaluate(async () => { edit('N1'); await srvSave(false, 'Offline version'); edit('N2'); await srvSave(true); blank(); }); await a.page.waitForTimeout(200); down = false; await a.page.evaluate(() => srvRetry());
  await a.until(() => /N2/.test(text(a.id)), 'N2 saved'); assert.deepEqual(log, ['manual:Offline version', 'auto']); assert.match(JSON.stringify(store.get(a.id).v[1].doc), /N1/); await a.close(); });
test('reload with nothing changed here: the newer version is loaded without a question, even if ours was merged away', async () => {
  const a = await open('merged'); await a.page.evaluate(async () => { edit('mine'); await srvSave(true); saveLocal(); }); theirs(a.id, 'NEWER'); store.get(a.id).merged = new Set([2]); await a.page.reload(); await a.page.waitForFunction(() => doc.title === 'NEWER', null, { timeout: 6000 }); assert.equal(await a.page.locator('.scrim').count(), 0); await a.close(); });
test('two tabs of one browser: a reload never writes one tab over the other', async () => {
  const a = await open('tabs'); await a.page.evaluate(() => saveLocal()); const b = await openApp(browser, { url, ctx: a.ctx, ignore: /Failed to load/ }); await b.page.waitForFunction(() => srvLink()?.rev === 1);
  await a.page.evaluate(async () => { edit('from tab A'); await srvSave(true); await new Promise(r => setTimeout(r, 700)); });   // version 2, and stored in the browser
  down = true; await b.page.evaluate(() => { pg().nodes[1].label = 'from tab B'; commit(); saveLocal(); }); down = false;   // still based on version 1
  await b.page.reload(); await b.page.waitForSelector('#cfCopy', { timeout: 8000 }); assert.match(text(a.id), /from tab A/); assert.ok(!/from tab B/.test(text(a.id))); await b.close(); await a.close(); });
test('a diagram restored at start-up and then saved is still linked after a reload', async () => {
  const a = await openApp(browser, { url, ignore: /Failed to load/, context: {} }); await a.page.evaluate(async () => { delete doc.uid; saveLocal(); }); await a.page.reload(); await a.page.waitForFunction(() => SRV.signedIn);
  await a.page.keyboard.press('Control+s'); await a.page.waitForFunction(() => !!srvLink()); await a.page.waitForTimeout(900); await a.page.reload(); await a.page.waitForFunction(() => SRV.signedIn); assert.equal(await a.page.evaluate(() => srvLink()?.rev), 1); await a.close(); });
