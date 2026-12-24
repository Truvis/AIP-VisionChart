#!/usr/bin/env node
// Static self-containment check for the single-file app. Exits 1 on any finding.
//
//   node tools/check-static.js [path/to/visionchart.html]      (default: dist/visionchart.html)
//   node tools/check-static.js --server path/to/server.html    (the page for the Docker image)
//
// What it enforces:
//   1. the Content-Security-Policy meta tag is present, still forbids every network fetch, and lets
//      only the application script run (script-src is exactly that script's SHA-256)
//   2. no <script src>, and every URL-bearing attribute in the markup is data:, blob: or #fragment
//   3. every CSS url() is data: or #fragment, and there is no @import
//   4. the JavaScript (parsed with acorn, so comments and strings cannot fool it) uses none of the
//      APIs that reach the network or load code: fetch, XMLHttpRequest, WebSocket, EventSource,
//      workers, importScripts, sendBeacon, service workers, dynamic import(), eval, new Function…
//   5. the constructs that open or load URLs and were reviewed by hand (window.open for user-clicked
//      links, new Image for data:/blob: images, <a> elements for blob: downloads) occur exactly as
//      often as when they were reviewed; a change means a new one must be reviewed first
//   6. every http(s):// string in the file belongs to a reviewed host (XML namespaces, comments,
//      the JSON-LD context, the ATT&CK link template)
// With --server two things differ: connect-src is 'self' instead of 'none', and there is exactly one
// call to fetch(), whose address starts with the literal '/api', so it cannot leave the page's origin.
const fs = require('fs'), path = require('path');
const acorn = require('acorn'), walk = require('acorn-walk');

const SERVER = process.argv.includes('--server');
const file = process.argv.slice(2).find(a => !a.startsWith('--')) || path.join(__dirname, '..', 'dist', 'visionchart.html');
const html = fs.readFileSync(file, 'utf8');
const problems = [], notes = [];
const fail = m => problems.push(m);

// ---------- 1. CSP ----------
const csp = (html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i) || [])[1];
if (!csp) fail('Content-Security-Policy meta tag is missing');
else {
  const d = Object.fromEntries(csp.split(';').map(s => s.trim()).filter(Boolean).map(s => { const [k, ...v] = s.split(/\s+/); return [k, v.join(' ')]; }));
  if (d['default-src'] !== "'none'") fail(`CSP default-src is "${d['default-src']}", expected 'none'`);
  const conn = SERVER ? "'self'" : "'none'";
  if (d['connect-src'] !== conn) fail(`CSP connect-src is "${d['connect-src']}", expected ${conn}`);
  // Only the application script may run: script-src must be exactly the hash of that script.
  const app = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1] || '';
  const want = "'sha256-" + require('crypto').createHash('sha256').update(app, 'utf8').digest('base64') + "'";
  if (d['script-src'] !== want) fail(`CSP script-src is "${d['script-src']}", expected the hash of the application script ${want}`);
  for (const k of ['script-src', 'style-src', 'font-src', 'img-src'])
    if (d[k] && /https?:|\*|'self'/.test(d[k])) fail(`CSP ${k} allows network sources: ${d[k]}`);
  notes.push('CSP: ' + csp);
}

// ---------- 2. markup ----------
// Take <script> and <style> contents out first so their text cannot be read as tags.
const blocks = [];
const masked = html.replace(/<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>/gi, (m, tag, attrs, body) => {
  blocks.push({ tag: tag.toLowerCase(), attrs, body });
  return `<${tag}${attrs}></${tag}>`;
}).replace(/<!--[\s\S]*?-->/g, '');
const URL_ATTRS = new Set(['src', 'href', 'srcset', 'action', 'formaction', 'poster', 'data', 'background', 'xlink:href',
  'manifest', 'ping', 'cite', 'longdesc', 'codebase', 'archive', 'icon', 'imagesrcset', 'lowsrc', 'dynsrc', 'profile']);
const local = v => /^\s*(data:|blob:|#)/i.test(v);
for (const [, name, attrs] of masked.matchAll(/<([a-zA-Z][\w:-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/?>/g)) {
  for (const m of attrs.matchAll(/([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    const k = m[1].toLowerCase(), v = m[2] ?? m[3] ?? m[4] ?? '';
    if (URL_ATTRS.has(k) && !local(v)) fail(`<${name} ${k}="${v.slice(0, 80)}"> points outside the file`);
    if (k === 'http-equiv' && /refresh/i.test(v)) fail(`<meta http-equiv="refresh"> found`);
  }
  if (/^(iframe|frame|object|embed|applet|base|portal)$/i.test(name)) fail(`<${name}> element in the markup`);
}
const scripts = blocks.filter(b => b.tag === 'script');
for (const s of scripts) if (/\bsrc\s*=/.test(s.attrs)) fail(`<script${s.attrs}> loads an external script`);
notes.push(`scripts: ${scripts.map(s => (s.attrs.trim() || 'inline app') + ' ' + s.body.length + ' chars').join('; ')}`);

// ---------- 3. CSS ----------
const cssTexts = blocks.filter(b => b.tag === 'style').map(b => b.body);
for (const m of masked.matchAll(/\sstyle\s*=\s*"([^"]*)"/gi)) cssTexts.push(m[1]);
let cssUrls = 0;
for (const css of cssTexts) {
  const c = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of c.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) { cssUrls++; if (!local(m[2])) fail(`CSS url(${m[2].slice(0, 80)}) points outside the file`); }
  if (/@import\b/i.test(c)) fail('CSS @import found');
}
notes.push(`CSS url() references: ${cssUrls}, all local`);

// ---------- 4 and 5. JavaScript ----------
const FORBIDDEN = new Set(['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'Worker', 'SharedWorker', 'importScripts',
  'RTCPeerConnection', 'WebTransport', 'Request', 'FontFace', 'eval', 'Function']);
const REVIEWED = {                      // construct: count when last reviewed (all load data:/blob: or open a user-clicked link)
  'window.open()': 1,                   // openUrl(): Ctrl/Cmd-click or "Open link" on a shape, http(s) and mailto only
  'new Image': 6,                       // images from FileReader data: URLs or blob: URLs of SVG the app generated
  "createElement('a')": SERVER ? 3 : 2, // blob: downloads; on the server also the link to /api/backup
  "createElement('iframe')": 0, "createElement('script')": 0, "createElement('link')": 0, "createElement('img')": 0,
  "createElement('object')": 0, "createElement('embed')": 0,
};
let apiCalls = 0;
const counts = Object.fromEntries(Object.keys(REVIEWED).map(k => [k, 0]));
for (const s of scripts.filter(s => !/application\/ld\+json/i.test(s.attrs))) {
  const ast = acorn.parse(s.body, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
  const nm = n => n.type === 'Identifier' ? n.name : n.type === 'MemberExpression' && !n.computed ? nm(n.object) + '.' + n.property.name : '…';
  const where = n => `line ${n.loc.start.line} of the script: ${s.body.slice(n.start, Math.min(n.end, n.start + 90)).replace(/\s+/g, ' ')}`;
  walk.full(ast, n => {
    if (n.type === 'ImportExpression') fail('dynamic import() at ' + where(n));
    if (n.type === 'CallExpression' || n.type === 'NewExpression') {
      const name = nm(n.callee), last = name.split('.').pop();
      const global = name === last || /^(window|self|globalThis)\./.test(name);
      const arg = n.arguments[0];
      if (SERVER && name === 'fetch' && arg && arg.type === 'BinaryExpression' && arg.operator === '+' && arg.left.type === 'Literal' && arg.left.value === '/api') { apiCalls++; return; }
      if (global && FORBIDDEN.has(last)) fail(`${n.type === 'NewExpression' ? 'new ' : ''}${name} at ${where(n)}`);
      if (last === 'sendBeacon' || last === 'importScripts') fail(`${name}() at ${where(n)}`);
      if ((name === 'setTimeout' || name === 'setInterval') && n.arguments[0] && n.arguments[0].type === 'Literal') fail(`${name} with a string at ${where(n)}`);
      if (name === 'window.open') counts['window.open()']++;
      if (n.type === 'NewExpression' && last === 'Image') counts['new Image']++;
      if (last === 'createElement' && n.arguments[0] && n.arguments[0].type === 'Literal') {
        const k = `createElement('${String(n.arguments[0].value).toLowerCase()}')`;
        if (k in counts) counts[k]++;
      }
    }
    if (n.type === 'MemberExpression' && !n.computed && n.property.name === 'serviceWorker') fail('navigator.serviceWorker at ' + where(n));
  });
}
for (const [k, want] of Object.entries(REVIEWED))
  if (counts[k] !== want) fail(`${k} occurs ${counts[k]} times, reviewed count is ${want}: review the new use, then update REVIEWED in this script`);
if (SERVER && apiCalls !== 1) fail(`expected exactly one fetch('/api' + …), found ${apiCalls}`);
notes.push('reviewed constructs: ' + Object.entries(counts).filter(([, v]) => v).map(([k, v]) => `${k} ×${v}`).join(', '));

// ---------- 6. http(s) strings ----------
const HOSTS = new Set(['www.w3.org', 'schemas.openxmlformats.org', 'purl.org', 'schema.org', 'github.com', 'scripts.sil.org',
  'attack.mitre.org', '…']);
const seen = {};
for (const m of html.matchAll(/https?:\/\/([^\s"'`<>()\\\/?#]+)/g)) {
  seen[m[1]] = (seen[m[1]] || 0) + 1;
  if (!HOSTS.has(m[1])) fail(`unreviewed URL host "${m[1]}": ${html.slice(m.index, m.index + 90).replace(/\s+/g, ' ')}`);
}
notes.push('http(s) hosts in text: ' + Object.entries(seen).map(([h, c]) => `${h} ×${c}`).join(', '));

// ---------- report ----------
console.log(`check-static: ${path.relative(process.cwd(), file) || file} (${Buffer.byteLength(html)} bytes)`);
for (const n of notes) console.log('  ' + n);
if (problems.length) { console.log(`FAIL: ${problems.length} finding(s)`); for (const p of problems) console.log('  ✗ ' + p); process.exit(1); }
console.log(SERVER ? 'PASS: the page is self-contained and talks only to /api on its own origin' : 'PASS: the file is self-contained and has no network code');
