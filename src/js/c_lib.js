/*
 * c_lib.js — icon glyphs and the shape library (loads first)
 *
 * Everything a user can drag out of the left-hand library is registered here (later modules such
 * as c2_lib.js, o_shapes.js and y_rack.js append more items to the same LIB array).
 *
 * Glyphs: each icon is a tiny SVG fragment drawn on a 64 × 64 grid with strokes, built from the
 * helpers R/C/E/P/T/D below. Glyphs are plain strings, so they can be inlined into the canvas, the
 * library thumbnails, exports and the poster without any lookup cost. All artwork is original.
 *
 * Library items: the registration helpers push records into LIB. The id prefix tells the item kind:
 *   i_<cat>_<type>[_<badge>]  icon on a card       (kind 'icon')
 *   s_<type>_<cat>            basic / flow shape    (kind 'shape')
 *   z_<type>                  container or zone     (kind 'container')
 *   r_<type>                  rack-mounted device   (kind 'rackdev')
 *   iso_<type>_<name>         isometric block       (kind 'iso')
 *   t_<name>                  table                 (kind 'table')
 * Ids are stored in saved diagrams, so they must never be renamed.
 *
 * Load order: this is the first module of the single classic <script> in index.html; the
 * 'use strict' directive there applies to every module.
 */
/* ============================== ICON GLYPHS (64x64, stroke-based, original artwork) ============================== */
// SVG fragment helpers used by every glyph: R rectangle, C circle, E ellipse, P path,
// T centred text, D dashed path. They return markup strings; styling (stroke, fill) comes from
// the <g> the glyph is placed in, so the same glyph works in any colour or theme.
const R=(x,y,w,h,rx=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const C=(cx,cy,r)=>`<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
const E=(cx,cy,rx,ry)=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
const P=d=>`<path d="${d}"/>`;
const T=(x,y,s,sz=14)=>`<text x="${x}" y="${y}" font-size="${sz}" text-anchor="middle" fill="currentColor" stroke="none" font-family="IBM Plex Mono,ui-monospace,monospace" font-weight="500">${s}</text>`;
const D=(d,da)=>`<path d="${d}" stroke-dasharray="${da}"/>`;
// Builds a gear outline as one path: n teeth alternating between outer radius r2 and inner r1.
function gear(cx,cy,r1,r2,n){let s='';const st=Math.PI*2/n;for(let i=0;i<n;i++){const a=i*st;const pts=[[r2,a-st*.18],[r2,a+st*.18],[r1,a+st*.32],[r1,a+st*.68]];for(const[r,t]of pts)s+=(s?'L':'M')+(cx+r*Math.cos(t)).toFixed(1)+' '+(cy+r*Math.sin(t)).toFixed(1);}return P(s+'Z');}
// Isometric cube outline of size s; (x, y) is the left corner of its top face.
const cube=(x,y,s)=>P(`M${x} ${y}l${s} ${s/2} ${s}-${s/2}-${s}-${s/2}z M${x} ${y}v${s*1.1}l${s} ${s/2}v-${s*1.1} M${x+s} ${y+s/2}l${s}-${s/2}v${s*1.1}l-${s} ${s/2}`);
// Reusable compound glyphs (document, shield, envelope, cloud, server, laptop, user, globe,
// monitor) shared by several entries in G and by the badge overlays.
const DOC=P('M16 6h22l12 12v40H16z')+P('M38 6v12h12');
const SHIELD=P('M32 6l20 8v16c0 14-9 24-20 28-11-4-20-14-20-28V14z');
const ENVL=R(6,14,52,36,3)+P('M6 17l26 18 26-18');
const CLOUD=P('M18 48h28a11 11 0 0 0 1.5-21.9A15 15 0 0 0 19 24a12 12 0 0 0-1 24z');
const SERVER=R(12,8,40,14,2)+R(12,25,40,14,2)+R(12,42,40,14,2)+P('M18 15h4M18 32h4M18 49h4M34 15h12M34 32h12M34 49h12');
const LAPTOP=R(14,14,36,24,2)+P('M6 46h52l-5-8H11z');
const USER=C(32,20,10)+P('M12 56c0-12 9-20 20-20s20 8 20 20');
const GLOBE=C(32,32,22)+E(32,32,10,22)+P('M10 32h44M13 21h38M13 43h38');
const MON=R(6,10,52,36,3)+P('M24 56h16M32 46v10');
// G: the glyph table, glyph name -> SVG fragment, grouped by the // comments inside.
// The name is what library items reference (type), what users pick in the icon chooser,
// and what is stored in saved diagrams, so names are part of the file format.
const G={
  // network
  router:C(32,32,22)+P('M32 14v11M27 19l5-5 5 5M32 50V39M27 45l5 5 5-5M14 32h11M19 27l-5 5 5 5M50 32H39M45 27l5 5-5 5'),
  switch:R(6,20,52,24,3)+P('M16 28h26M38 24l4 4-4 4M48 36H22M26 32l-4 4 4 4'),
  coreswitch:R(6,12,52,18,3)+R(6,34,52,18,3)+P('M14 21h30M40 17l4 4-4 4M50 43H20M24 39l-4 4 4 4'),
  firewall:R(8,12,48,40,2)+P('M8 25h48M8 38h48M24 12v13M40 12v13M16 25v13M32 25v13M48 25v13M24 38v14M40 38v14'),
  ngfw:SHIELD+P('M13 24h38M15 36h34M21 46h22M26 14v10M38 14v10M32 24v12M22 24v12M42 24v12M27 36v10M37 36v10'),
  lb:C(13,32,7)+P('M20 32h10M30 32l18-14M30 32h18M30 32l18 14M42 15l6 3-2 6M43 28l5 4-5 4M42 49l6-3-2-6'),
  ap:C(32,46,4)+P('M23 37a13 13 0 0 1 18 0M16 30a23 23 0 0 1 32 0M9 23a33 33 0 0 1 46 0'),
  modem:R(8,26,48,22,4)+P('M16 26L12 10M48 26l4-16')+C(18,37,2)+C(26,37,2)+C(34,37,2)+P('M42 37h6'),
  cloud:CLOUD,
  globe:GLOBE,
  vpn:P('M4 20h56M4 48h56')+R(24,32,16,11,2)+P('M27.5 32v-3a4.5 4.5 0 0 1 9 0v3')+D('M4 34h14M46 34h14','3 3'),
  dns:R(8,12,48,40,4)+T(32,38,'DNS',15),
  proxy:R(22,14,20,36,3)+P('M4 32h14M13 27l5 5-5 5M46 32h14M55 27l5 5-5 5'),
  patch:R(4,20,56,24,2)+[0,1,2,3,4,5,6].map(i=>R(9+i*7,26,4,4)+R(9+i*7,34,4,4)).join(''),
  tap:P('M4 42h56M32 42V22')+R(22,10,20,12,2)+C(32,42,3),
  tower:P('M32 20v38M24 58h16M32 22l-8 36M32 22l8 36M28 40h8')+C(32,16,3)+P('M22 8a14 14 0 0 0 0 16M42 8a14 14 0 0 1 0 16'),
  sdwan:CLOUD+P('M24 38h16M34 33l6 5-6 5'),
  hub:C(32,32,8)+C(10,12,5)+C(54,12,5)+C(10,52,5)+C(54,52,5)+P('M14 16l12 10M50 16L38 26M14 48l12-10M50 48L38 38'),
  nac:R(8,16,30,32,3)+P('M14 26h18M14 34h12')+C(48,32,9)+P('M44 32l3 3 6-6'),
  // compute & endpoints
  server:SERVER,
  rack:R(14,4,36,56,2)+P('M14 14h36M14 24h36M14 34h36M14 44h36M14 54h36M19 9h3M19 19h3M19 29h3M19 39h3M19 49h3'),
  desktop:MON,
  laptop:LAPTOP,
  phone:R(20,6,24,52,5)+P('M29 50h6'),
  tablet:R(12,8,40,48,5)+P('M29 50h6'),
  printer:R(16,8,32,14,1)+R(8,22,48,22,3)+R(16,36,32,20,1)+P('M22 44h20M22 50h14'),
  ipphone:R(10,24,44,30,4)+P('M14 24c0-8 4-12 18-12s18 4 18 12M20 34h6M30 34h6M40 34h6M20 42h6M30 42h6M40 42h6'),
  camera:R(6,18,36,20,3)+P('M42 24l14-8v24l-14-8')+C(14,28,3)+P('M24 38v12H12'),
  iot:R(18,18,28,28,2)+P('M24 10v8M32 10v8M40 10v8M24 46v8M32 46v8M40 46v8M10 24h8M10 32h8M10 40h8M46 24h8M46 32h8M46 40h8'),
  vm:R(6,8,52,36,3)+T(32,32,'VM',13)+P('M24 54h16M32 44v10')+D('M12 14h40v24H12z','3 3'),
  hypervisor:P('M32 8L58 20 32 32 6 20z')+P('M6 30l26 12 26-12M6 40l26 12 26-12'),
  terminal:R(6,10,52,44,3)+P('M14 24l8 8-8 8M28 42h14'),
  script:DOC+P('M22 32l6 6-6 6M33 45h10'),
  plc:R(8,12,48,40,3)+P('M8 22h48')+R(14,28,8,16)+R(28,28,8,16)+R(42,28,8,16),
  hmi:R(6,10,52,34,3)+P('M14 34l10-10 8 6 10-12 8 8')+R(20,48,24,8,2),
  thinclient:R(4,12,38,28,2)+P('M16 52h14M23 40v12')+R(46,16,14,38,2)+C(53,24,1.5),
  // data & storage
  db:E(32,14,20,6)+P('M12 14v36c0 3.3 9 6 20 6s20-2.7 20-6V14M12 26c0 3.3 9 6 20 6s20-2.7 20-6M12 38c0 3.3 9 6 20 6s20-2.7 20-6'),
  nas:R(10,6,44,52,3)+R(16,12,32,7,1)+R(16,23,32,7,1)+R(16,34,32,7,1)+C(20,50,1.5)+P('M38 50h8'),
  san:R(6,10,52,18,2)+R(6,36,52,18,2)+P('M12 19h28M12 45h28')+C(50,19,2)+C(50,45,2),
  tape:R(8,14,48,36,3)+C(22,30,7)+C(42,30,7)+P('M22 37h20'),
  bucket:P('M12 18l5 36c0 2 7 4 15 4s15-2 15-4l5-36')+E(32,18,20,6),
  cache:E(32,16,20,6)+P('M12 16v32c0 3.3 9 6 20 6s20-2.7 20-6V16M34 24l-8 12h10l-6 12'),
  queue:R(4,22,14,20,2)+R(22,22,14,20,2)+R(40,22,14,20,2)+P('M56 28l4 4-4 4'),
  doc:DOC,
  log:DOC+P('M22 30h20M22 38h20M22 46h14'),
  backup:E(28,16,18,6)+P('M10 16v24c0 3.3 8 6 18 6M46 16v10M40 48a10 10 0 1 0 3-12M43 28v8h-8'),
  datalake:P('M6 40c6 4 12 4 18 0s12-4 18 0 12 4 16 0M6 50c6 4 12 4 18 0s12-4 18 0 12 4 16 0')+E(32,16,18,6)+P('M14 16v16c0 3 8 5 18 5s18-2 18-5V16'),
  // security controls
  shield:SHIELD,
  shieldcheck:SHIELD+P('M23 31l7 7 12-13'),
  ids:P('M4 32c8-12 17-18 28-18s20 6 28 18c-8 12-17 18-28 18S12 44 4 32z')+C(32,32,8)+C(32,32,2),
  ips:SHIELD+P('M19 30c4-5 8-7 13-7s9 2 13 7c-4 5-8 7-13 7s-9-2-13-7z')+C(32,30,3),
  siem:R(6,8,52,38,3)+P('M24 56h16M32 46v10M14 38V28M22 38V20M30 38V25M38 38V16M46 38V24'),
  soar:gear(24,28,12,17,8)+C(24,28,5)+P('M40 40l16 9-16 9z'),
  mfa:R(18,6,28,52,5)+P('M29 50h6M24 28l6 6 11-11'),
  idp:R(6,14,52,36,4)+C(22,30,6)+P('M13 44c0-5 4-8 9-8s9 3 9 8M36 26h14M36 34h14M36 42h8'),
  vault:R(8,8,48,46,4)+C(32,31,11)+P('M32 20v4M32 38v4M21 31h4M39 31h4M14 54v4M50 54v4'),
  hsm:R(8,16,48,32,3)+C(22,32,6)+P('M28 32h18M40 32v6M46 32v5')+C(49,22,1.5),
  key:C(20,32,11)+C(20,32,3)+P('M31 32h26M48 32v9M56 32v7'),
  lock:R(14,28,36,28,4)+P('M20 28v-8a12 12 0 0 1 24 0v8')+C(32,40,3)+P('M32 43v6'),
  cert:R(8,8,40,32,2)+P('M16 18h24M16 26h16')+C(44,42,8)+P('M39 49l-3 10 8-4 8 4-3-10'),
  honeypot:P('M18 22h28l-2 6c6 4 8 10 8 16 0 9-8 14-20 14s-20-5-20-14c0-6 2-12 8-16z')+R(16,14,32,8)+P('M24 40c4 3 12 3 16 0'),
  sandbox:R(8,14,48,40,2)+P('M8 24h48')+E(32,40,6,8)+P('M32 32v16M26 38h-5M26 44h-5M38 38h5M38 44h5'),
  intel:P('M24 44c0-6-8-10-8-20a16 16 0 0 1 32 0c0 10-8 14-8 20z')+P('M24 50h16M26 56h12M28 30l4-6 4 6'),
  pipeline:P('M6 10h52L38 32v18l-12 6V32z'),
  collector:R(6,18,22,28,2)+P('M10 26h14M10 32h14M10 38h10M30 32h10M35 27l5 5-5 5')+E(52,22,6,3)+P('M46 22v20c0 1.7 2.7 3 6 3s6-1.3 6-3V22'),
  alert:P('M16 44c3-4 4-8 4-16a12 12 0 0 1 24 0c0 8 1 12 4 16z')+P('M28 50a4 4 0 0 0 8 0M32 12V8'),
  ticket:R(12,10,40,48,3)+R(24,6,16,8,2)+P('M20 26h24M20 34h24M20 42h16'),
  vulnscan:C(26,26,16)+P('M38 38l18 18')+E(26,27,5,7)+P('M26 20v14M18 25h3M18 30h3M31 25h3M31 30h3'),
  patch_:P('M14 38L38 14a8 8 0 0 1 12 12L26 50a8 8 0 0 1-12-12z')+C(29,31,1.4)+C(35,29,1.4)+C(33,35,1.4),
  policy:DOC+P('M22 36l6 6 12-12'),
  audit:DOC+C(40,42,8)+P('M46 48l8 8M22 24h12'),
  pep:P('M8 58V14M56 58V14M4 14h56M8 30h18l6-6M56 30H38l-6-6'),
  pdp:P('M32 8v46M20 56h24M10 16h44M10 16L4 32M10 16l6 16M54 16l-6 16M54 16l6 16M3 32h14a7 7 0 0 1-14 0zM47 32h14a7 7 0 0 1-14 0z'),
  email:ENVL,
  edr:LAPTOP,
  dlp:DOC,
  monitor:R(6,10,52,44,3)+P('M10 34h10l5-12 8 22 6-16 4 6h11'),
  dashboard:R(6,10,52,44,3)+P('M6 20h52')+R(12,26,18,22)+P('M36 28h16M36 36h16M36 44h10'),
  gauge:P('M8 46a24 24 0 0 1 48 0')+P('M32 46l12-16M14 46h4M46 46h4M32 22v4')+C(32,46,3),
  analyst:C(32,22,10)+P('M12 56c0-12 9-20 20-20s20 8 20 20M20 22a12 12 0 0 1 24 0')+R(17,20,5,8,2)+R(42,20,5,8,2)+P('M44 28c0 4-4 6-8 6'),
  // threats
  attacker:P('M10 58c0-18 8-34 22-44 14 10 22 26 22 44')+P('M22 40c0-10 4-17 10-20 6 3 10 10 10 20 0 6-4 10-10 10s-10-4-10-10z')+P('M26 38h4M34 38h4'),
  insider:USER,user:USER,
  bug:E(32,36,12,16)+P('M32 22v30M20 30H10M20 40H10M44 30h10M44 40h10M25 23l-6-8M39 23l6-8M21 49l-6 6M43 49l6 6M22 30h20'),
  ransom:DOC+R(22,34,18,14,2)+P('M25 34v-4a6 6 0 0 1 12 0v4'),
  c2:SERVER,
  phish:R(6,14,40,28,2)+P('M6 16l20 14 20-14M54 22v20a7 7 0 0 1-14 0v-3l4 3'),
  exploit:P('M36 4L14 36h16l-4 24 24-32H34z'),
  payload:P('M10 20l22-10 22 10v26L32 56 10 46zM10 20l22 10 22-10M32 30v26'),
  backdoor:P('M16 58V6h32v52')+P('M16 6l20 6v50l-20-4')+C(31,34,2),
  keylog:R(4,18,56,30,4)+P('M10 26h4M18 26h4M26 26h4M34 26h4M42 26h4M50 26h4M12 33h4M20 33h4M28 33h4M36 33h4M44 33h4M18 40h28'),
  botnet:C(32,32,6)+C(10,12,5)+C(54,12,5)+C(10,52,5)+C(54,52,5)+D('M14 16l13 12M50 16L37 28M14 48l13-12M50 48L37 36','3 3'),
  exfil:R(6,14,32,40,3)+P('M22 34h34M48 26l8 8-8 8'),
  lateral:R(4,22,18,20,2)+R(42,22,18,20,2)+P('M22 32h20M36 26l6 6-6 6'),
  persist:C(32,12,5)+P('M32 17v40M20 26h24M10 38c0 10 10 18 22 19 12-1 22-9 22-19M10 38l-3 6M10 38l6 1M54 38l3 6M54 38l-6 1'),
  recon:C(32,32,22)+C(32,32,12)+P('M32 32L49 15')+C(32,32,2.5)+C(44,40,2),
  target:C(32,32,22)+C(32,32,13)+C(32,32,4)+P('M32 4v12M32 48v12M4 32h12M48 32h12'),
  skull:P('M14 30c0-12 8-20 18-20s18 8 18 20c0 7-3 11-7 13v9H21v-9c-4-2-7-6-7-13z')+C(25,31,4)+C(39,31,4)+P('M30 41l2-4 2 4M27 52v-5M32 52v-5M37 52v-5'),
  creddump:DOC+C(30,40,6)+P('M36 40h12M44 40v5'),
  supply:P('M10 20l22-10 22 10v26L32 56 10 46zM10 20l22 10 22-10M32 30v26')+P('M44 6l12 6'),
  ddos:C(32,32,7)+P('M4 10l20 16M60 10L40 26M4 54l20-16M60 54L40 38M32 2v20M32 62V42M2 32h20M62 32H42'),
  webshell:R(6,10,52,44,3)+P('M6 20h52M14 30l6 5-6 5M24 42h12'),
  // cloud & apps
  web:R(6,10,52,44,3)+P('M6 20h52M14 30h20M14 38h36M14 46h28')+C(12,15,1.2)+C(17,15,1.2)+C(22,15,1.2),
  api:R(6,14,52,36,4)+T(32,38,'API',15),
  micro:P('M18 8h28l14 24-14 24H18L4 32z'),
  lambda:R(8,8,48,48,6)+P('M20 48l12-20M24 18h6l14 30h4'),
  container:cube(10,16,22),
  containers:P('M6 40h52l-6 12H12z')+R(12,28,10,10)+R(24,28,10,10)+R(36,28,10,10)+R(24,16,10,10),
  cluster:cube(4,26,13)+cube(34,26,13)+cube(19,6,13),
  cdn:C(32,32,16)+E(32,32,7,16)+P('M16 32h32')+C(8,10,4)+C(56,10,4)+C(8,54,4)+C(56,54,4)+P('M11 13l9 9M53 13l-9 9M11 51l9-9M53 51l-9-9'),
  igw:R(10,12,44,40,4)+P('M32 44V22M24 30l8-8 8 8'),
  natgw:R(10,12,44,40,4)+P('M18 26h22M34 20l6 6-6 6M46 38H24M30 32l-6 6 6 6'),
  iamrole:R(14,6,36,52,4)+C(32,24,7)+P('M22 44h20M24 50h16M28 6v6h8V6'),
  secret:R(14,28,36,28,4)+P('M20 28v-8a12 12 0 0 1 24 0v8M26 40h12'),
  cloudlog:CLOUD+P('M24 36h16M24 42h10'),
  git:C(18,14,5)+C(18,50,5)+C(46,22,5)+P('M18 19v26M46 27c0 10-10 12-24 18'),
  cicd:P('M6 32c0-10 8-16 14-16 12 0 12 32 24 32 6 0 14-6 14-16s-8-16-14-16c-12 0-12 32-24 32-6 0-14-6-14-16z'),
  code:P('M22 18L8 32l14 14M42 18l14 14-14 14M36 12l-8 40'),
  saas:CLOUD+P('M26 36h12'),
  mobileapp:R(20,6,24,52,5)+R(25,14,6,6,1)+R(33,14,6,6,1)+R(25,22,6,6,1)+R(33,22,6,6,1),
  llm:R(10,10,44,44,10)+C(24,28,3)+C(40,28,3)+P('M22 40c6 5 14 5 20 0M32 10V4M28 4h8'),
  // homelab
  minipc:R(8,24,48,18,4)+C(16,33,2)+P('M24 33h8M44 33h6'),
  sbc:R(6,14,52,36,3)+R(16,24,14,14,1)+R(38,22,12,8,1)+R(38,34,12,8,1)+D('M10 19h40','2 3'),
  ups:R(16,6,32,52,4)+P('M34 18l-8 14h10l-6 14M22 52h20'),
  pdu:R(26,4,12,56,3)+C(32,14,2.5)+C(32,26,2.5)+C(32,38,2.5)+C(32,50,2.5),
  kvm:R(10,8,44,28,2)+P('M32 36v6')+R(8,46,48,10,2),
  mesh:C(32,12,6)+C(12,48,6)+C(52,48,6)+P('M29 17l-14 26M35 17l14 26M18 48h28'),
  homerouter:R(8,32,48,16,4)+P('M16 32V12M48 32V12')+C(18,40,1.5)+C(26,40,1.5)+C(34,40,1.5)+P('M42 40h8'),
  home:P('M8 30L32 10l24 20M14 26v28h36V26M26 54V40h12v14'),
  smarthub:P('M8 32L32 12l24 20M14 28v26h36V28')+C(32,46,2.5)+P('M25 39a10 10 0 0 1 14 0M20 33a17 17 0 0 1 24 0'),
  sinkhole:SHIELD+C(32,30,10)+P('M25 23l14 14'),
  media:MON+P('M26 18l12 8-12 8z'),
  tv:R(4,10,56,36,3)+P('M20 56h24M32 46v10'),
  smartplug:R(14,10,36,44,8)+P('M26 24v8M38 24v8M28 42a4 4 0 0 0 8 0'),
  nvr:R(6,20,52,24,3)+C(16,32,4)+P('M26 28h22M26 36h14'),
  sensor:C(32,32,5)+P('M20 20a17 17 0 0 0 0 24M44 20a17 17 0 0 1 0 24M13 13a27 27 0 0 0 0 38M51 13a27 27 0 0 1 0 38'),
  gamepc:R(18,6,28,52,3)+C(32,22,7)+P('M24 44h16M24 50h16'),
  printer3d:P('M8 8h48v48H8zM8 16h48')+R(26,16,12,8)+P('M32 24v8M20 50h24l-4-10H24z'),
  solar:P('M4 50l10-28h40l-6 28zM9 36h44M24 22l-4 28M38 22l-2 28'),
  dockerhost:SERVER,
  // flow / DFD helpers
  process:C(32,32,24),
  external:R(8,14,48,36,0),
};
// Glyph names in definition order, for the icon chooser.
const GLYPH_NAMES=Object.keys(G);

/* badge overlays drawn in the corner of icon glyphs */
const BADGES={none:'',lock:G.lock,shield:SHIELD,check:P('M14 33l12 12 24-26'),warn:P('M32 6L4 56h56z')+P('M32 24v14M32 46v2'),
  gear:gear(32,32,13,20,8)+C(32,32,6),x:P('M14 14l36 36M50 14L14 50'),skull:G.skull,eye:G.ids,bolt:G.exploit,key:G.key,user:USER,
  cloud:CLOUD,globe:GLOBE,bug:G.bug,plus:P('M32 12v40M12 32h40'),target:G.target};
// Badge names in definition order, for the badge picker in the inspector.
const BADGE_NAMES=Object.keys(BADGES);

/* semantic category palette (diagram content, not UI accent) */
const CAT={
  recent:{n:'Recently used',c:'#7a8697'},
  my:{n:'My shapes',c:'#7a8697'},
  basic:{n:'General shapes',c:'#56657d'},
  flow:{n:'Flowchart',c:'#56657d'},
  zones:{n:'Zones & boundaries',c:'#3b74e0'},
  net:{n:'Network',c:'#3b74e0'},
  sec:{n:'Security controls',c:'#23a06f'},
  soc:{n:'SOC & telemetry',c:'#b14ea0'},
  ident:{n:'Identity & secrets',c:'#cf8d17'},
  threat:{n:'Threats & adversary',c:'#dc4a4a'},
  compute:{n:'Compute & endpoints',c:'#64748b'},
  data:{n:'Data & storage',c:'#1f97ab'},
  cloud:{n:'Cloud & apps',c:'#8162e0'},
  homelab:{n:'Homelab',c:'#e0742e'},
  rack:{n:'Rack elevation',c:'#64748b'},
  dfd:{n:'Threat model (DFD)',c:'#6b7280'},
  iso:{n:'Isometric',c:'#3b74e0'},
};

/* ============================== LIBRARY ITEMS ============================== */
// LIB: every draggable library item, in display order. Filled by the helpers below and by later
// modules; the library panel, search and the "Insert" menu all read from it.
const LIB=[];
// I(): register an icon card. type = glyph name, cat = category key from CAT, kw = extra search
// words, badge = optional corner badge. The badge is part of the id so the same glyph can appear
// twice (for example a globe as "Internet" and as "Secure web gateway").
function I(type,name,cat,kw='',badge='none'){LIB.push({id:'i_'+cat+'_'+type+(badge!=='none'?'_'+badge:''),kind:'icon',type,name,cat,kw,w:64,h:64,style:{color:CAT[cat].c,fill:CAT[cat].c,tile:true,badge}});}
// S(): register a basic or flowchart shape (drawn by shapeMarkup in d_core.js) with its default
// size and optional style overrides.
// The library entry behind an icon. Several entries share a glyph ("Server" and "Compromised host"): the badge
// tells them apart, and without one the harmless entry is meant.
function iconItem(type,badge){const a=LIB.filter(i=>i.kind==='icon'&&i.type===type),b=badge||'none',same=a.filter(i=>(i.style.badge||'none')===b),calm=l=>l.find(i=>i.cat!=='threat');return calm(same)||same[0]||calm(a)||a[0];}
function S(type,name,cat,w,h,kw='',style={}){LIB.push({id:'s_'+type+'_'+cat,kind:'shape',type,name,cat,kw,w,h,style});}
// Z(): register a container (zone, VLAN, subnet, swimlane, rack…). Containers own the shapes
// placed inside them and move with them.
function Z(type,name,w,h,style={},kw=''){LIB.push({id:'z_'+type,kind:'container',type,name,cat:'zones',kw,w,h,style});}
// K(): register a rack-mounted device that is u rack units tall (inserted into rack containers).
function K(type,name,u,kw=''){LIB.push({id:'r_'+type,kind:'rackdev',type,name,cat:'rack',kw,w:200,h:u*20,style:{u}});}
// ISO(): register an isometric block; style.glyph optionally paints an icon on its top face.
function ISO(type,name,w,h,kw='',style={}){LIB.push({id:'iso_'+type+'_'+name.replace(/\W+/g,''),kind:'iso',type,name,cat:'iso',kw,w,h,style:Object.assign({fill:'#3b74e0'},style)});}

// General shapes
// General shapes: [type, name, default width, default height]. "note" and "text" get their own
// default styles (sticky-note yellow, borderless text).
[['rect','Rectangle',140,70],['rounded','Rounded rectangle',140,70],['ellipse','Ellipse',140,80],['circle','Circle',80,80],['diamond','Diamond',110,90],
 ['triangle','Triangle',100,86],['hexagon','Hexagon',120,80],['octagon','Octagon',90,90],['parallelogram','Parallelogram',140,70],['trapezoid','Trapezoid',140,70],
 ['cylinder','Cylinder',90,100],['cloud','Cloud',160,100],['document','Document',130,80],['multidoc','Multi-document',130,86],['callout','Callout',150,90],
 ['arrowR','Block arrow',140,70],['chevron','Chevron',120,60],['star','Star',90,90],['plus','Plus',80,80],['cube','Cube',100,100],['actor','Actor',40,80],['text','Text',140,36],['note','Sticky note',150,120],['step','Step marker',36,36]]
 .forEach(([t,n,w,h])=>S(t,n,'basic',w,h,t==='step'?'number sequence badge order':'',t==='note'?{fill:'#fde58a',stroke:'#d6b94a',text:'#3b3212'}:t==='text'?{fill:'none',stroke:'none'}:t==='step'?{fill:'#dc4a4a',stroke:'none',text:'#ffffff',bold:true,fs:15}:{}));
// Numbered red marker for kill chains and attack paths.
S('step','Step marker','threat',36,36,'number sequence order kill chain',{fill:'#dc4a4a',stroke:'none',text:'#ffffff',bold:true,fs:15});
// Flowchart
// Flowchart shapes (ISO 5807 names). Several reuse the basic shape renderers with a flow label.
[['terminator','Start / end',140,56],['rect','Process',140,70],['diamond','Decision',130,100],['parallelogram','Data (I/O)',140,70],['predefined','Predefined process',150,70],
 ['document','Document',130,80],['manual','Manual input',140,70],['delay','Delay',120,70],['preparation','Preparation',150,70],['cylinder','Database',90,100],
 ['offpage','Off-page reference',80,80],['card','Card',130,80],['circle','Connector',50,50],['note','Annotation',150,90]]
 .forEach(([t,n,w,h])=>S(t,n,'flow',w,h,'flowchart',t==='note'?{fill:'#fde58a',stroke:'#d6b94a',text:'#3b3212'}:{}));
// Zones
// Containers: security zones, network segments, cloud scopes, swimlanes, groups and the rack.
// The tag shown on VLAN / subnet / VPC headers is just default text; users edit it.
Z('zone','Security zone',360,240,{color:'#3b74e0'},'segment network');
Z('boundary','Trust boundary',360,240,{color:'#dc4a4a',dash:'8 6'},'stride dfd threat model');
LIB[LIB.length-1].also='dfd';   // one entry, shown in the category for threat models, too
Z('dmz','DMZ',360,240,{color:'#e0742e'},'perimeter');
Z('vlan','VLAN',360,220,{color:'#3b74e0',tag:'VLAN 10'},'segment');
Z('subnet','Subnet',340,200,{color:'#23a06f',tag:'10.0.10.0/24'},'cidr');
Z('vpc','VPC / VNet',420,280,{color:'#8162e0',tag:'10.0.0.0/16'},'cloud network');
Z('region','Cloud region',480,320,{color:'#8162e0',dash:'8 6'},'aws azure gcp');
Z('az','Availability zone',300,240,{color:'#8162e0',dash:'3 4'},'');
Z('k8s','Kubernetes cluster',420,280,{color:'#3b74e0'},'namespace');
Z('site','Site / building',480,320,{color:'#64748b'},'office datacenter');
Z('swimlane','Swimlane (rows)',640,160,{color:'#64748b'},'pool lane');
Z('column','Swimlane (columns)',200,420,{color:'#64748b'},'tactic stage');
Z('group','Group box',300,200,{color:'#64748b',dash:'4 4'},'');
Z('rack','Rack (12U)',240,276,{color:'#64748b',units:12},'cabinet elevation');
// icons per category
// Icon cards by category. Each line groups related devices; search also matches the kw words.
// Network:
I('router','Router','net');I('switch','Switch','net','access edge layer 2 l2 managed unmanaged');I('coreswitch','Core switch','net','l3 distribution');I('firewall','Firewall','net');
I('ngfw','NGFW / UTM','net','firewall');I('lb','Load balancer','net','adc');I('ap','Wireless AP','net','wifi wlan');I('modem','Modem / ONT','net','isp');
I('globe','Internet','net','wan');I('cloud','Cloud','net','wan internet');I('vpn','VPN tunnel','net','ipsec wireguard');I('dns','DNS','net');
I('proxy','Proxy','net','reverse forward');I('patch','Patch panel','net');I('tap','Network TAP','net','span mirror');I('tower','Cellular / LTE','net','5g');
I('sdwan','SD-WAN','net');I('hub','Hub / transit','net','transit gateway');I('nac','NAC','net','802.1x');
// Security controls (a badge distinguishes items that share a glyph):
I('shieldcheck','Security control','sec','');I('ids','IDS','sec','zeek suricata sensor');I('ips','IPS','sec');I('firewall','WAF','sec','web app firewall','globe');
I('edr','EDR agent','sec','endpoint','shield');I('dlp','DLP','sec','data loss','shield');I('email','Email gateway','sec','seg mail','shield');
I('globe','Secure web gateway','sec','swg proxy','shield');I('cloud','CASB','sec','saas','lock');I('sandbox','Sandbox','sec','detonation');I('honeypot','Honeypot / deception','sec','canary');
I('vulnscan','Vuln scanner','sec','nessus');I('patch_','Patch mgmt','sec');I('policy','Policy','sec');I('audit','Audit / compliance','sec');
I('pep','Policy enforcement pt','sec','zero trust pep');I('pdp','Policy decision pt','sec','zero trust pdp engine');I('sinkhole','DNS filter','sec','sinkhole');
// SOC and telemetry:
I('siem','SIEM','soc','splunk sentinel panther');I('soar','SOAR','soc','automation playbook');I('analyst','SOC analyst','soc');I('alert','Alert','soc','detection');
I('ticket','Case / ticket','soc','incident');I('pipeline','Log pipeline','soc','cribl vector');I('collector','Log collector','soc','forwarder agent');I('log','Log / events','soc','telemetry');
I('datalake','Security data lake','soc');I('intel','Threat intel','soc','cti feed');I('monitor','Monitoring','soc','uptime');I('dashboard','Dashboard','soc');I('gauge','Metrics','soc','grafana');I('ids','NDR sensor','soc','network detection');
// Identity and secrets:
I('idp','Identity provider','ident','sso okta entra');I('user','User','ident','person people employee staff');I('user','Admin','ident','privileged administrator operator person','gear');I('mfa','MFA','ident','2fa');I('vault','PAM / vault','ident','privileged access');
I('key','Credential / key','ident');I('hsm','HSM / KMS','ident');I('cert','Certificate / PKI','ident');I('secret','Secrets manager','ident');I('iamrole','IAM role','ident','service account');I('lock','Encryption','ident');
// Threats and adversary techniques:
I('attacker','Threat actor','threat','adversary apt');I('user','Insider threat','threat','person employee','warn');I('bug','Malware','threat');I('ransom','Ransomware','threat');I('c2','C2 server','threat','command control','target');
I('phish','Phishing','threat');I('exploit','Exploit','threat','cve');I('payload','Payload / dropper','threat');I('backdoor','Backdoor','threat');I('keylog','Keylogger','threat');
I('creddump','Credential dump','threat','lsass mimikatz');I('botnet','Botnet','threat');I('exfil','Exfiltration','threat');I('lateral','Lateral movement','threat');I('persist','Persistence','threat');
I('recon','Recon / scan','threat');I('target','Target','threat');I('server','Compromised host','threat','','skull');I('supply','Supply chain','threat');I('ddos','DDoS','threat');I('webshell','Web shell','threat');I('script','Script / command line','threat','powershell bash cmd shell macro loader');
// Compute and endpoints, including OT devices (PLC, HMI):
I('server','Server','compute');I('rack','Rack','compute');I('desktop','Workstation','compute','pc');I('laptop','Laptop','compute');I('phone','Mobile','compute');I('tablet','Tablet','compute');
I('vm','Virtual machine','compute');I('hypervisor','Hypervisor','compute','esxi proxmox');I('terminal','Jump host','compute','bastion');I('printer','Printer','compute');I('ipphone','IP phone','compute','voip');
I('camera','IP camera','compute','cctv');I('iot','IoT device','compute');I('plc','PLC (OT)','compute','ics scada');I('hmi','HMI (OT)','compute','ics scada');I('thinclient','Thin client','compute','vdi');
// Data and storage:
I('db','Database','data');I('db','Encrypted DB','data','','lock');I('nas','NAS','data');I('san','SAN','data');I('tape','Tape / backup','data');I('backup','Backup','data');
I('bucket','Object storage','data','s3 blob');I('cache','Cache','data','redis');I('queue','Message queue','data','kafka');I('doc','File','data');I('doc','Sensitive file','data','pii','lock');
// Cloud and applications:
I('web','Web app','cloud');I('api','API','cloud');I('micro','Microservice','cloud');I('lambda','Function','cloud','serverless');I('container','Container','cloud','docker oci');
I('cluster','K8s cluster','cloud','kubernetes');I('cdn','CDN','cloud');I('igw','Internet gateway','cloud');I('natgw','NAT gateway','cloud');I('lb','App load balancer','cloud','alb');
I('cloudlog','Cloud audit log','cloud','cloudtrail activity');I('saas','SaaS app','cloud');I('git','Code repo','cloud','github gitlab');I('cicd','CI/CD','cloud','pipeline');
I('code','Source code','cloud');I('mobileapp','Mobile app','cloud');I('llm','AI / LLM service','cloud','model');
// Homelab gear:
I('hypervisor','Hypervisor host','homelab','proxmox');I('minipc','Mini PC','homelab','nuc');I('sbc','Single-board computer','homelab','pi');I('nas','NAS','homelab','truenas');
I('containers','Docker host','homelab','compose');I('homerouter','Home router','homelab');I('mesh','Mesh Wi-Fi','homelab');I('ups','UPS','homelab','battery');I('pdu','PDU','homelab');
I('kvm','IP-KVM','homelab');I('smarthub','Home automation','homelab','home assistant');I('sinkhole','Ad blocker DNS','homelab','pihole adguard');I('proxy','Reverse proxy','homelab','nginx traefik caddy');
I('media','Media server','homelab','plex jellyfin');I('tv','Smart TV','homelab');I('smartplug','Smart plug','homelab');I('nvr','NVR','homelab','frigate camera');I('sensor','Sensor','homelab','zigbee');
I('gamepc','Gaming PC','homelab');I('printer3d','3D printer','homelab');I('solar','Solar / power','homelab');I('vpn','Mesh VPN','homelab','tailscale wireguard');I('git','Git server','homelab','gitea');I('monitor','Uptime monitor','homelab','uptime kuma');
// rack elevation
// Rack devices for rack elevations (height in U).
K('srv1u','1U server',1);K('srv2u','2U server',2);K('srv4u','4U server',4);K('sw1u','1U switch',1);K('fw1u','1U firewall',1);K('patch1u','Patch panel',1);
K('pdu1u','1U PDU',1);K('ups2u','2U UPS',2);K('nas2u','2U storage',2);K('shelf1u','Shelf',1);K('blank1u','Blank panel',1);K('cable1u','Cable manager',1);
// DFD
// Threat-model (data-flow diagram) elements: external entity, process, data store, interactor,
// plus the trust boundary from the zones (also: 'dfd').
S('external','External entity','dfd',130,70,'stride',{});S('process','Process','dfd',100,100,'stride dfd',{});S('datastore','Data store','dfd',140,56,'stride',{});
S('rect','Interactor','dfd',130,70,'stride',{});
// isometric
// Isometric blocks for 3D-looking overviews.
ISO('tile','Floor tile',192,104,'platform zone',{fill:'#94a3b8'});ISO('cube','Block',96,96,'',{fill:'#94a3b8'});ISO('server','Server',96,128);ISO('rack','Rack',96,170,'',{fill:'#475569'});
ISO('firewall','Firewall',96,96,'',{fill:'#dc4a4a'});ISO('switch','Switch',112,72,'',{fill:'#3b74e0'});ISO('router','Router',96,72,'',{fill:'#3b74e0'});ISO('db','Database',80,104,'',{fill:'#1f97ab'});
ISO('nas','Storage',96,112,'',{fill:'#1f97ab'});ISO('desktop','Workstation',96,110,'',{fill:'#64748b'});ISO('cloud','Cloud block',128,96,'',{fill:'#8162e0'});ISO('user','Person',48,96,'',{fill:'#cf8d17'});
ISO('cube','Security appliance',96,96,'',{fill:'#23a06f',glyph:'shieldcheck'});ISO('cube','Threat node',96,96,'',{fill:'#dc4a4a',glyph:'bug'});

// tables
// TBL(): register a table item with starter cells (first row is the header). Tables are real
// shapes: cells are edited in place and exported as tables.
function TBL(id,name,cat,w,h,cells,kw,style={}){LIB.push({id,kind:'table',type:'table',name,cat,kw,w,h,cells,style});}
// Starter tables: a blank grid, firewall rules, switch port map, IP plan and risk register.
TBL('t_table','Table','basic',300,96,[['Column A','Column B','Column C'],['','',''],['','','']],'grid rows columns');
TBL('t_fwrules','Firewall rule table','sec',460,128,[['#','Source','Destination','Port','Action'],['1','10.10.30.0/24','10.10.20.5','TCP 443','Allow'],['2','IoT VLAN 40','LAN','Any','Deny'],['3','Any','Any','Any','Deny (log)']],'acl policy rules',{header:'#23a06f'});
TBL('t_portmap','Switch port map','net',360,128,[['Port','Device','VLAN','Speed'],['Gi1/0/1','fw01 uplink','trunk','10G'],['Gi1/0/2','pve01','10','10G'],['Gi1/0/3','nas01','10','1G']],'interfaces patching',{header:'#3b74e0'});
TBL('t_ipplan','IP plan','net',400,128,[['VLAN','Name','Subnet','Gateway'],['10','Management','10.10.10.0/24','10.10.10.1'],['20','Services','10.10.20.0/24','10.10.20.1'],['40','IoT','10.10.40.0/24','10.10.40.1']],'subnets addressing ipam',{header:'#1f97ab'});
TBL('t_riskreg','Risk register','threat',460,128,[['ID','Threat','Likelihood','Impact','Owner'],['R1','Credential phishing','High','High','IT'],['R2','Unpatched NAS','Medium','High','Lab'],['R3','IoT lateral movement','Medium','Medium','Lab']],'risk threats register',{header:'#dc4a4a'});
