/*
 * d_core.js — the data model, geometry and SVG rendering of nodes and edges
 *
 * Data model (what a saved .json diagram contains):
 *   doc   = { app:'patchbay', version, title, pages:[page], active, tagGroups… }
 *           (the app id predates the VisionChart name and is kept so older files still open;
 *           tag groups such as VLANs are document-wide, see q_tags.js)
 *   page  = { id, name, nodes:[node], edges:[edge], layers:[layer], activeLayer,
 *             settings:{ grid, gridSize, snap, guides, bg, route, arrow… }, view:{ x, y, z } }
 *   node  = { id, kind, type, x, y, w, h, rot, label, style:{…}, data:{…}, layer }
 *           kind: icon | shape | container | rackdev | iso | image | table | chart
 *           (images add src, tables and charts add cells)
 *   edge  = { id, s:end, t:end, route:'ortho'|'straight'|'curved', pts:[waypoints], label,
 *             style:{…}, data:{…} }      end = { id, port } on a node, or { x, y } free-floating
 *
 * Rendering is string-based: every node and edge becomes an SVG fragment (nodeMarkup /
 * edgeMarkup) and the editor sets innerHTML of the canvas layers in one go. The same functions
 * produce exports (forExport=true strips editor-only hooks such as data-nid and hit areas).
 *
 * Colours: diagram colours are CSS variables (--d-fill, --d-stroke, --d-text…) set by the theme,
 * so 'auto' styles follow the theme while explicit hex values stay fixed.
 */
/* ============================== CORE: model, geometry, rendering ============================== */
// DOM shorthands: $ returns the first match, $$ an array of all matches.
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
// Short random id for nodes, edges, pages and layers: 8 base-36 characters, about 2.8 × 10^12
// values, so collisions inside one document are not a practical concern.
const uid=()=>Math.random().toString(36).slice(2,10);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// HTML-escape for user-controlled strings interpolated into markup (labels, data fields, file
// names). The XSS test suite puts script payloads into every editable field and checks none runs.
// Control characters (Word and PowerPoint put U+000B into pasted text) are dropped: XML does not allow them.
const esc=s=>String(s??'').replace(/[&<>"'\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||''));
// Deep copy for plain JSON data (diagram objects never hold functions, dates or cycles).
const clone=o=>JSON.parse(JSON.stringify(o));
// Round to one decimal: keeps SVG output short and stable between runs.
const r1=v=>Math.round(v*10)/10;
// True on touch-first devices (coarse pointer); used to enlarge handles and hit areas.
const COARSE=matchMedia('(pointer:coarse)').matches;
// localStorage wrapper that never throws (private mode, disabled storage, quota exceeded); set()
// returns false on failure so callers can fall back (see the IndexedDB autosave in e_app.js).
const LS={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}}};

// A fresh page: no content, one base layer, default settings and view.
// Today's date here, not in Greenwich: YYYY-MM-DD.
const todayISO=()=>{const d=new Date();return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
// Give everything on a page new ids. Reports, tags and the homelab model look shapes up by id across all pages, so two pages
// must never share one: a copied page gets fresh ids, and so do pages of older files that were copied without (sanitizeDoc).
function freshIds(p,only){const ids=new Map(),groups=new Map(),still=new Map(p.edges.filter(e=>e.auto!=null&&e.auto===routeMark(e,p)).map(e=>[e,1]));
  for(const n of p.nodes){if(only&&!only.has(n.id))continue;const id=uid();ids.set(n.id,id);n.id=id;if(n.group){if(!groups.has(n.group))groups.set(n.group,uid());n.group=groups.get(n.group);}}
  for(const e of p.edges){if(!only||only.has(e.id))e.id=uid();for(const k of['s','t'])if(e[k].id&&ids.has(e[k].id))e[k].id=ids.get(e[k].id);}
  for(const e of still.keys())e.auto=routeMark(e,p);return p;}
function newPage(name){return{id:uid(),name,nodes:[],edges:[],layers:[{id:'L1',name:'Base',visible:true,locked:false}],activeLayer:'L1',
  settings:{grid:'square',gridSize:20,snap:true,guides:true,bg:'auto',route:'ortho',arrow:'auto'},view:{x:80,y:60,z:1}};}
function newDoc(){return{app:'patchbay',version:1,title:'Untitled diagram',pages:[newPage('Page 1')],active:0};}
// The open document, the current selection (node and edge ids) and the active tool. These are
// module-level globals shared by every later module.
let doc=newDoc();
// The active page.
const pg=()=>doc.pages[doc.active];
let sel=new Set();
let tool='select';
// Transient editor state that is never saved (snap guides, marquee, drag previews, hover…).
// from: the shape a line was just drawn from, and that line; its arrows stay for the next one.
const ui={guides:[],marquee:null,preview:null,target:null,targetPort:null,hover:null,from:null,editing:null,flowAll:true};

// Look up an item by id. Rendering one connector does this several times, so a plain search made
// large pages quadratic. Each array gets an index of positions; an entry is trusted only if that
// position still holds the id, otherwise the array is searched and the index rebuilt, so callers can
// keep changing the arrays freely.
let docRev=0;   // raised by every commit and full redraw (e_app.js)
const _idx=new WeakMap();
function byId_(arr,id){if(id==null)return undefined;let m=_idx.get(arr);if(m){const i=m.get(id);if(i!==undefined&&arr[i]&&arr[i].id===id)return arr[i];
    // Not in the index: believe that only while nothing can have changed (a selection mixes shape and
    // connector ids, so misses are common and must be cheap too).
    if(i===undefined&&m.rev===docRev&&m.n===arr.length&&m.first===arr[0]&&m.last===arr[arr.length-1])return undefined;}
  const hit=arr.find(o=>o.id===id);{m=new Map();m.n=arr.length;m.rev=docRev;m.first=arr[0];m.last=arr[arr.length-1];for(let i=arr.length-1;i>=0;i--)m.set(arr[i].id,i);_idx.set(arr,m);}return hit;}
function nodeById(id,p=pg()){return byId_(p.nodes,id);}
function edgeById(id,p=pg()){return byId_(p.edges,id);}
// The containers of a page. "Which zone is this shape in" is asked for every shape, and scanning all
// shapes each time was quadratic. The list is kept until the document changes (docRev, raised by every
// commit and full redraw) or the array visibly differs; positions are always read live.
const _conts=new WeakMap();
function containersOf(p){const a=p.nodes;let c=_conts.get(a);if(!c||c.rev!==docRev||c.n!==a.length||c.list.some((z,i)=>a[c.at[i]]!==z)){c={rev:docRev,n:a.length,list:[],at:[]};a.forEach((n,i)=>{if(n.kind==='container'){c.list.push(n);c.at.push(i);}});_conts.set(a,c);}return c.list;}
// Layers: a node or edge belongs to one layer; hidden layers are not drawn and locked layers
// cannot be edited.
function layerOf(o,p=pg()){return p.layers.find(l=>l.id===o.layer)||p.layers[0];}
function visible(o,p=pg()){return layerOf(o,p).visible!==false;}
function editable(o,p=pg()){const l=layerOf(o,p);return l.visible!==false&&!l.locked;}

/* defaults */
// Default style per node kind. 'auto' means "take the theme colour" (see col()).
function defaultStyle(kind){
  switch(kind){
    case 'shape':return{fill:'auto',stroke:'auto',sw:1.5,dash:'',opacity:1,fs:13,text:'auto',bold:false,italic:false,align:'center',valign:'middle',shadow:false};
    case 'icon':return{color:'#3b74e0',fill:'#3b74e0',tile:true,badge:'none',fs:12,text:'auto',bold:true,opacity:1};
    case 'container':return{color:'#3b74e0',dash:'',fs:13,text:'auto',carry:true,tag:'',fillOp:.05,opacity:1};
    case 'rackdev':return{fill:'auto',stroke:'auto',fs:11,text:'auto',u:1,opacity:1};
    case 'iso':return{fill:'#3b74e0',glyph:'',fs:12,text:'auto',opacity:1};
    case 'table':return{fill:'auto',stroke:'auto',text:'auto',fs:12,header:'#3b74e0',headerRow:true,zebra:true,align:'left',opacity:1};
    case 'image':return{opacity:1,stroke:'none',sw:0,fs:12,text:'auto'};
  }return{};
}
// Create a node from a library item, centred on (cx, cy), on the active layer. Icons, flow / DFD
// shapes, text and notes get the item name as their label (minus any "(…)" note); plain geometric
// shapes start unlabelled, and step markers take the next free number.
function makeNode(item,cx,cy){
  const labelled=item.kind!=='shape'||['flow','dfd'].includes(item.cat)||item.type==='text'||item.type==='note';
  const n={id:uid(),kind:item.kind,type:item.type,x:Math.round(cx-item.w/2),y:Math.round(cy-item.h/2),w:item.w,h:item.h,rot:0,
    label:item.type==='step'?String(1+Math.max(0,...pg().nodes.filter(m=>m.type==='step').map(m=>parseInt(m.label)||0))):labelled?(item.type==='text'?'Text':item.type==='note'?'Note':item.name.replace(/ \(.*\)$/,'')):'',
    style:Object.assign(defaultStyle(item.kind),clone(item.style||{})),data:{},layer:pg().activeLayer};
  if(item.src)n.src=item.src;if(item.cells)n.cells=clone(item.cells);
  return n;
}
// The end of a new connector. A page that says 'auto' (every new page does) gives cables between two devices no arrow
// tip and everything else, a flow chart for example, an arrow. Any other setting of the page is followed as it is.
const isDevice=n=>!!n&&(['icon','iso','rackdev'].includes(n.kind)||!!portLayout(n));
const tween=(s,t)=>[s,t].every(q=>q&&q.id&&isDevice(nodeById(q.id)));
function newTip(s,t){const a=pg().settings.arrow;if(a!=='auto')return a;return tween(s,t)&&!tipsHere()?'none':'arrow';}
// Do most lines between devices on this page have tips, as after an import? Then a new one gets one, too. The newest 200 lines are enough to
// see that. A patch cord never has tips, so it says nothing.
function tipsHere(p=pg()){let k=0;for(const e of p.edges.slice(-200))if(tween(e.s,e.t)&&!isCord(e,p))k+=e.style.start&&e.style.start!=='none'||e.style.end!=='none'?1:-1;return k>0;}
// Create an edge between two ends using the page's default routing and arrow style.
function makeEdge(s,t,o={}){
  const st=pg().settings;
  return{id:uid(),s,t,route:o.route||st.route,pts:[],label:o.label||'',
    style:Object.assign({stroke:'auto',sw:1.75,dash:'',start:'none',end:newTip(s,t),flow:false,fs:11,text:'auto'},o.style||{}),data:{},layer:pg().activeLayer};
}

/* line styles */
// A stroke-dasharray value for a style attribute. Only digits, dots, commas and spaces get through:
// the value can come from an imported file, and anything else could close the attribute.
const dashOf=v=>{const s=String(v||'').trim();return/^[\d.,\s]{1,80}$/.test(s)?s:'';};
/* colours */
// Resolve a style colour: 'auto' (or empty) becomes the theme variable --d-<role>.
function col(v,auto){if(!v||v==='auto')return`var(--d-${auto})`;return v;}
function hexRgb(h){h=String(h).replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');const n=parseInt(h,16);return isNaN(n)?[100,116,139]:[n>>16&255,n>>8&255,n&255];}
// Lighten (a > 0) or darken (a < 0) a hex colour; used for isometric faces and 3D shading.
function shade(h,a){const[r,g,b]=hexRgb(h);const f=v=>Math.round(a>=0?v+(255-v)*a:v*(1+a)).toString(16).padStart(2,'0');return'#'+f(r)+f(g)+f(b);}
// Criticality colours for the corner badge and colour-by-criticality.
const CRIT={low:'#2f9e6a',medium:'#d39b25',high:'#e0742e',critical:'#dc4a4a'};

/* geometry */
// Geometry helpers. Nodes can be rotated (n.rot, degrees, about the centre); local2world maps a
// point in the node's own frame to page coordinates, nodeBox is the axis-aligned bounding box.
function center(n){return{x:n.x+n.w/2,y:n.y+n.h/2};}
function rotPt(p,c,deg){if(!deg)return{x:p.x,y:p.y};const a=deg*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a),dx=p.x-c.x,dy=p.y-c.y;return{x:c.x+dx*cs-dy*sn,y:c.y+dx*sn+dy*cs};}
function local2world(n,lx,ly){return rotPt({x:n.x+lx,y:n.y+ly},center(n),n.rot);}
function corners(n){return[[0,0],[n.w,0],[n.w,n.h],[0,n.h]].map(([a,b])=>local2world(n,a,b));}
function nodeBox(n){if(!n.rot)return{x:n.x,y:n.y,w:n.w,h:n.h};const c=corners(n),xs=c.map(p=>p.x),ys=c.map(p=>p.y);const x=Math.min(...xs),y=Math.min(...ys);return{x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};}
function unionBox(bs){if(!bs.length)return null;let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;for(const b of bs){x1=Math.min(x1,b.x);y1=Math.min(y1,b.y);x2=Math.max(x2,b.x+b.w);y2=Math.max(y2,b.y+b.h);}return{x:x1,y:y1,w:x2-x1,h:y2-y1};}
function inside(a,b){return a.x>=b.x-0.5&&a.y>=b.y-0.5&&a.x+a.w<=b.x+b.w+.5&&a.y+a.h<=b.y+b.h+.5;}
function overlap(a,b){return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;}
// The four connection ports: [fx, fy] position as a fraction of the box, [dx, dy] outward normal.
const PORTS={n:[.5,0,0,-1],e:[1,.5,1,0],s:[.5,1,0,1],w:[0,.5,-1,0]};
function portPos(n,side){const[fx,fy,dx,dy]=PORTS[side];const p=local2world(n,fx*n.w,fy*n.h);const d=rotPt({x:dx,y:dy},{x:0,y:0},n.rot);return{x:p.x,y:p.y,dx:d.x,dy:d.y,side};}
// Shapes whose outline is an ellipse, so edges attach to the ellipse rather than the box.
const ELLIPTIC=new Set(['ellipse','circle','process']);
function isEll(n){return n.kind==='shape'&&ELLIPTIC.has(n.type);}
// Where a line from the node centre toward a point leaves the node's outline (box or ellipse,
// honouring rotation). Used for edges attached in "auto" mode.
function boundaryPoint(n,toward){
  const c=center(n);const t=rotPt(toward,c,-n.rot||0);let dx=t.x-c.x,dy=t.y-c.y;if(Math.abs(dx)<1e-6&&Math.abs(dy)<1e-6)dy=1;
  const hw=n.w/2+(n.kind==='icon'?3:0),hh=n.h/2+(n.kind==='icon'?3:0);let k;
  if(isEll(n))k=1/Math.sqrt(dx*dx/(hw*hw)+dy*dy/(hh*hh));else k=Math.min(Math.abs(dx)>1e-9?hw/Math.abs(dx):1e9,Math.abs(dy)>1e-9?hh/Math.abs(dy):1e9);
  const p=rotPt({x:c.x+dx*k,y:c.y+dy*k},c,n.rot||0);const L=Math.hypot(dx,dy);const d=rotPt({x:dx/L,y:dy/L},{x:0,y:0},n.rot||0);return{x:p.x,y:p.y,dx:d.x,dy:d.y};
}
// Pick the port side facing a reference point (orthogonal routing needs a side, not a point).
function autoSide(n,ref){const c=center(n);const t=rotPt(ref,c,-n.rot||0);const dx=t.x-c.x,dy=t.y-c.y;return Math.abs(dx)/(n.w/2||1)>Math.abs(dy)/(n.h/2||1)?(dx>0?'e':'w'):(dy>0?'s':'n');}

/* edge routing */
// Title and address tag of a zone, as containerMarkup draws them.
function titleBoxes(n){if(n.kind!=='container')return[];const s=n.style||{},fs=s.fs||13,o=[];if(n.type==='swimlane')return[{x:n.x,y:n.y,w:34,h:n.h}];if(n.type==='column'||n.type==='rack')return[{x:n.x,y:n.y,w:n.w,h:34}];
  if(n.label)o.push({x:n.x,y:n.y,w:Math.min(n.w-20,measure(n.label,fs,true,s.font)+24),h:fs+12});if(s.tag){const w=s.tag.length*6.6+14;o.push({x:n.x+n.w-w-8,y:n.y+7,w,h:18});}return o;}
// The name under an icon, a picture or a figure (with the lines below it), as drawn; null when there is none.
let _names=new WeakMap();   // measuring is slow, names seldom change
function nameBox(n){if(!n.label&&n.kind!=='icon'&&n.kind!=='iso'||n.rot)return null;const s=n.style||{},own=n.kind==='icon'||n.kind==='iso';if(!own&&n.kind!=='image'&&n.type!=='actor')return null;
  const M=n.kind!=='image'?metaLines(n):[],key=[n.label,n.w,s.fs,s.bold,s.font,...M].join('\n');let z=_names.get(n);
  if(!z||z.key!==key){const fs=s.fs||(own||n.kind==='image'?12:13),bold=own?s.bold!==false:n.kind==='image'||s.bold,L=n.label?wrap(n.label,n.kind==='image'?Math.max(110,n.w):Math.max(own?110:120,n.w*(n.kind==='icon'?1.9:n.kind==='iso'?1.4:2)),fs,bold,s.font):[];
    z={key,w:Math.max(0,...L.map(l=>measure(l,fs,bold,s.font)),...M.map(l=>l.length*(fs-1.5)*.62)),h:L.length||M.length?L.length*fs*1.25+M.length*(fs-1.5)*1.25+(M.length?3:0)+1:0};_names.set(n,z);}
  return z.h?{x:n.x+(n.w-z.w)/2,y:n.y+n.h+4,w:z.w,h:z.h}:null;}
// A cable that leaves downwards starts below the name, so it does not run through it, unless the other end is too near.
function underName(n,q,ref,mode){if(!(q.dy>.3))return q;const b=nameBox(n);if(!b)return q;const y=b.y+b.h+2,x=q.x+(y-q.y)*q.dx/q.dy;
  const last=ref.top==null?ref.y-2:mode!=='ortho'?ref.top-10:ref.flat?ref.y-8:Math.abs(ref.px-q.x)<1?ref.top-6:ref.top-26;if(y>last||x<b.x-2||x>b.x+b.w+2&&q.dx)return q;return Object.assign({},q,{x,y,stub:8});}
// Resolve an edge end to a point plus outward direction: a fixed port, an automatic side
// (orthogonal routes) or the boundary point (straight and curved routes), or a free point.
function endPoint(end,ref,mode,p){
  if(end.id){const n=nodeById(end.id,p);if(n){
    const own=q=>{q=underName(n,q,ref,mode);if(mode==='ortho')q.box=nodeBox(n);return q;};if(end.port&&end.port!=='auto')return own(portPos(n,end.port));
    if(mode==='straight')return own(boundaryPoint(n,ref));
    return own(portPos(n,autoSide(n,ref)));}}
  const x=end.x??0,y=end.y??0;const dx=ref.x-x,dy=ref.y-y;
  return Math.abs(dx)>Math.abs(dy)?{x,y,dx:Math.sign(dx)||1,dy:0,free:true}:{x,y,dx:0,dy:Math.sign(dy)||1,free:true};
}
// Where an end is seen from the other one (from): its centre, its top, and whether the cable arrives from the side.
function endRef(end,p,from){if(end.id){const n=nodeById(end.id,p);if(n){const c=center(n),o=from&&from.id&&nodeById(from.id,p),q=portPos(n,end.port&&end.port!=='auto'?end.port:autoSide(n,o?center(o):{x:from?.x??0,y:from?.y??0}));return Object.assign(c,{top:Math.min(nodeBox(n).y,q.y),flat:Math.abs(q.dx)>.5,px:q.x});}}return{x:end.x??0,y:end.y??0};}
// Drop duplicate and collinear points so orthogonal routes have no zero-length or redundant bends.
function simplify(pts){const o=[];for(const q of pts){const l=o[o.length-1];if(l&&Math.abs(l.x-q.x)<.5&&Math.abs(l.y-q.y)<.5)continue;o.push({x:q.x,y:q.y});}
  for(let i=o.length-2;i>0;i--){const a=o[i-1],b=o[i],c=o[i+1];if((Math.abs(a.x-b.x)<.5&&Math.abs(b.x-c.x)<.5)||(Math.abs(a.y-b.y)<.5&&Math.abs(b.y-c.y)<.5))o.splice(i,1);}return o;}
// Orthogonal (Manhattan) route from end A through the user's waypoints to end B. Each end leaves
// its node with an 18 px stub along the port normal, then alternates horizontal / vertical legs.
function orthoRoute(A,wps,B){
  // Free-floating ends have no node to clear, so no stub.
  const stubA=A.free?0:A.stub||18,stubB=B.free?0:B.stub||18;
  const a={x:A.x+A.dx*stubA,y:A.y+A.dy*stubA},b={x:B.x+B.dx*stubB,y:B.y+B.dy*stubB};
  const out=[{x:A.x,y:A.y},a];let ax=Math.abs(A.dx)>Math.abs(A.dy)?'h':'v';const bx=Math.abs(B.dx)>Math.abs(B.dy)?'h':'v';
  const seq=[...wps,b];
  // The middle leg between two parallel ends. When a port faces away from the other end, the middle may lie behind
  // its own shape: then it moves out, so that the leg and its label can be seen.
  const middle=(p,q,k,s,first)=>{let m=(p[k]+q[k])/2;for(const[o,from]of[[B.box,p[k]],[first&&A.box,q[k]]])if(o&&m>o[k]-6&&m<o[k]+o[s]+6){if(from<o[k]-4)m=(from+o[k])/2;else if(from>o[k]+o[s]+4)m=(from+o[k]+o[s])/2;}return m;};
  // For each target point: go straight if aligned, otherwise add one bend; the axis of the first leg
  // follows the direction the previous leg left in, and the last leg arrives along B's normal.
  seq.forEach((q,i)=>{const p=out[out.length-1];const last=i===seq.length-1;
    if(Math.abs(p.x-q.x)<.5||Math.abs(p.y-q.y)<.5){out.push(q);ax=Math.abs(p.x-q.x)<.5?'v':'h';return;}
    if(!last){if(ax==='h')out.push({x:q.x,y:p.y});else out.push({x:p.x,y:q.y});out.push(q);ax=ax==='h'?'v':'h';return;}
    if(ax===bx){if(ax==='h'){const m=middle(p,q,'x','w',!i);out.push({x:m,y:p.y},{x:m,y:q.y});}else{const m=middle(p,q,'y','h',!i);out.push({x:p.x,y:m},{x:q.x,y:m});}}
    else if(ax==='h')out.push({x:q.x,y:p.y});else out.push({x:p.x,y:q.y});
    out.push(q);});
  out.push({x:B.x,y:B.y});return simplify(out);
}
// Point on a cubic Bézier curve at parameter t.
function bez(p0,p1,p2,p3,t){const u=1-t;return{x:u*u*u*p0.x+3*u*u*t*p1.x+3*u*t*t*p2.x+t*t*t*p3.x,y:u*u*u*p0.y+3*u*u*t*p1.y+3*u*t*t*p2.y+t*t*t*p3.y};}
// Full geometry of an edge: resolved ends A and B, the polyline pts (for hit-testing, labels and
// arrow directions) and, for curved edges, the Bézier segments.
function edgeGeom(e,p=pg()){const bends=bendsOf(e,p);
  const sRef=bends.length?bends[0]:endRef(e.t,p,e.s),tRef=bends.length?bends[bends.length-1]:endRef(e.s,p,e.t);
  const A=endPoint(e.s,sRef,e.route,p),B=endPoint(e.t,tRef,e.route,p);
  let pts,segs=null;
  // Curved edges: with no waypoints, one cubic whose control points sit along each port's normal;
  // with waypoints, a Catmull-Rom spline converted to cubic segments. The polyline is sampled at 16
  // points per segment so labels and hit areas follow the curve.
  if(e.route==='ortho')pts=orthoRoute(A,bends,B);
  else if(e.route==='curved'){
    const all=[A,...bends,B];segs=[];
    if(all.length===2){const k=Math.max(40,Math.hypot(B.x-A.x,B.y-A.y)*.4);segs.push([A,{x:A.x+A.dx*k,y:A.y+A.dy*k},{x:B.x+B.dx*k,y:B.y+B.dy*k},B]);}
    else for(let i=0;i<all.length-1;i++){const p0=all[i-1]||all[i],p1=all[i],p2=all[i+1],p3=all[i+2]||p2;
      segs.push([p1,{x:p1.x+(p2.x-p0.x)/6,y:p1.y+(p2.y-p0.y)/6},{x:p2.x-(p3.x-p1.x)/6,y:p2.y-(p3.y-p1.y)/6},p2]);}
    pts=[];segs.forEach((s,i)=>{for(let k=i?1:0;k<=16;k++)pts.push(bez(...s,k/16));});
  }else pts=[{x:A.x,y:A.y},...bends.map(q=>({x:q.x,y:q.y})),{x:B.x,y:B.y}];
  return{A,B,pts,segs};
}
// A connector in an export may have lost a shape at its end (hidden, or not selected). It carries the geometry and the looks it has on
// its own page under this key (asOnPage in j_more.js), because without that shape they could not be found again. JSON and all other
// files pass over a symbol, so it is never stored.
const WAY=Symbol('way');
function polyLen(pts){let L=0;for(let i=1;i<pts.length;i++)L+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y);return L;}
// Point at fraction t (0…1) of a polyline's length: edge label placement.
function pointAt(pts,t){const L=polyLen(pts)*t;let acc=0;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],l=Math.hypot(b.x-a.x,b.y-a.y);if(acc+l>=L&&l>0){const f=(L-acc)/l;return{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,dx:(b.x-a.x)/l,dy:(b.y-a.y)/l};}acc+=l;}const z=pts[pts.length-1];return{x:z.x,y:z.y,dx:1,dy:0};}
// SVG path through the points with corners rounded to radius r (orthogonal edges look drawn,
// not plotted).
function roundedPath(pts,r){if(pts.length<3)return'M'+pts.map(p=>r1(p.x)+' '+r1(p.y)).join('L');let d='M'+r1(pts[0].x)+' '+r1(pts[0].y);
  for(let i=1;i<pts.length-1;i++){const a=pts[i-1],b=pts[i],c=pts[i+1];const l1=Math.hypot(b.x-a.x,b.y-a.y),l2=Math.hypot(c.x-b.x,c.y-b.y);const rr=Math.min(r,l1/2,l2/2);
    const p1={x:b.x-(b.x-a.x)/l1*rr,y:b.y-(b.y-a.y)/l1*rr},p2={x:b.x+(c.x-b.x)/l2*rr,y:b.y+(c.y-b.y)/l2*rr};d+=`L${r1(p1.x)} ${r1(p1.y)}Q${r1(b.x)} ${r1(b.y)} ${r1(p2.x)} ${r1(p2.y)}`;}
  const z=pts[pts.length-1];return d+`L${r1(z.x)} ${r1(z.y)}`;}
// SVG for one arrowhead or crow's-foot marker at tip, pointing along dir. Drawn as paths rather
// than SVG <marker>s so exports render identically in every viewer and in Word / PDF.
function arrowHead(type,tip,dir,sz,color,sw){
  if(!type||type==='none')return'';const ux=dir.x,uy=dir.y,px=-uy,py=ux;const pt=(a,b)=>`${r1(tip.x-ux*a+px*b)} ${r1(tip.y-uy*a+py*b)}`;
  const st=`stroke:${color};stroke-width:${sw};stroke-linejoin:round;stroke-linecap:round`;const fl=`fill:${color};${st}`;const of=`fill:var(--d-label-bg);${st}`;
  switch(type){
    case'arrow':return`<path d="M${pt(0,0)}L${pt(sz,sz*.45)}L${pt(sz*.8,0)}L${pt(sz,-sz*.45)}Z" style="${fl}"/>`;
    case'open':return`<path d="M${pt(sz,sz*.5)}L${pt(0,0)}L${pt(sz,-sz*.5)}" style="fill:none;${st}"/>`;
    case'triangle':return`<path d="M${pt(0,0)}L${pt(sz,sz*.5)}L${pt(sz,-sz*.5)}Z" style="${of}"/>`;
    case'diamond':return`<path d="M${pt(0,0)}L${pt(sz*.6,sz*.35)}L${pt(sz*1.2,0)}L${pt(sz*.6,-sz*.35)}Z" style="${fl}"/>`;
    case'odiamond':return`<path d="M${pt(0,0)}L${pt(sz*.6,sz*.35)}L${pt(sz*1.2,0)}L${pt(sz*.6,-sz*.35)}Z" style="${of}"/>`;
    case'circle':{const c=pt(sz*.4,0).split(' ');return`<circle cx="${c[0]}" cy="${c[1]}" r="${r1(sz*.4)}" style="${fl}"/>`;}
    case'ocircle':{const c=pt(sz*.4,0).split(' ');return`<circle cx="${c[0]}" cy="${c[1]}" r="${r1(sz*.4)}" style="${of}"/>`;}
    case'bar':return`<path d="M${pt(sz*.3,sz*.55)}L${pt(sz*.3,-sz*.55)}" style="fill:none;${st}"/>`;
    case'crow':return`<path d="M${pt(0,sz*.55)}L${pt(sz,0)}L${pt(0,-sz*.55)}M${pt(0,0)}L${pt(sz,0)}M${pt(sz*1.2,sz*.55)}L${pt(sz*1.2,-sz*.55)}" style="fill:none;${st}"/>`;
    case'one':return`<path d="M${pt(sz*.5,sz*.55)}L${pt(sz*.5,-sz*.55)}M${pt(sz*.9,sz*.55)}L${pt(sz*.9,-sz*.55)}" style="fill:none;${st}"/>`;
  }return'';
}
// The tips a line is drawn with, { start, end }. The canvas and every export ask here: what is stored in the style may not
// apply (yc_cords.js).
function tipsOf(e,p=pg()){return{start:e.style.start||'none',end:e.style.end||'none'};}
const ARROWS=['none','arrow','open','triangle','diamond','odiamond','circle','ocircle','bar','crow','one'];
// How far the line must stop short of the tip (in arrow sizes) so a filled head covers the end
// cleanly instead of the stroke poking through.
const TRIM={arrow:.8,triangle:1,diamond:1.2,odiamond:1.2,circle:.8,ocircle:.8};

/* text */
// Text measurement: an off-screen canvas with the same fonts the SVG uses, so wrapping decided
// here matches what the browser draws.
const mctx=document.createElement('canvas').getContext('2d');
const FONTS={sans:'var(--f-ui)',mono:'var(--f-mono)',cond:'var(--f-cond)',serif:'Georgia,Cambria,serif'};
const MFONT={sans:'"IBM Plex Sans",system-ui,sans-serif',mono:'"IBM Plex Mono",ui-monospace,monospace',cond:'"IBM Plex Sans Condensed","Arial Narrow",sans-serif',serif:'Georgia,Cambria,serif'};
// Widths are remembered, because every redraw asks for those of all labels again. They depend on the text and the font only; while a font is
// loading none is kept, and when one has been loaded all are forgotten.
let mfont='';const _widths=new Map();function measure(t,fs,bold,fam){const f=`${bold?600:400} ${fs}px ${MFONT[fam]||MFONT.sans}`;let M=_widths.get(f);if(!M){if(_widths.size>200)_widths.clear();_widths.set(f,M=new Map());}let w=M.get(t);if(w!==undefined)return w;
  if(f!==mfont)mctx.font=mfont=f;w=mctx.measureText(t).width;if(!document.fonts||document.fonts.status==='loaded'){if(M.size>5000)M.clear();M.set(t,w);}return w;}
// Wrapped lines are remembered: measuring text is the slowest part of building a shape's markup, and
// labels rarely change between redraws. The memo is dropped when it grows large and when a font
// finishes loading, because every width changes then.
const _wrapMemo=new Map();
try{document.fonts.addEventListener('loadingdone',()=>{_wrapMemo.clear();_widths.clear();_names=new WeakMap();if(typeof requestRender==='function')requestRender();});}catch(_){}
function wrap(text,maxW,fs,bold,fam){const k=`${maxW}|${fs}|${bold?1:0}|${fam||''}|${text??''}`;let r=_wrapMemo.get(k);if(!r){r=wrapText(text,maxW,fs,bold,fam);if(_wrapMemo.size>20000)_wrapMemo.clear();_wrapMemo.set(k,r);}return r.slice();}
// For the tests: forget what is remembered between redraws, so that a picture can be compared with one from nothing. A file that remembers
// something of its own adds to it in the same way.
window.forgetAll=(was=>()=>{if(was)was();_widths.clear();_wrapMemo.clear();_names=new WeakMap();})(window.forgetAll);
// Word-wrap text into lines that fit maxW (explicit newlines are kept; overlong words are split).
// A word may stick out a little: "dc01.example.org" is easier to read whole.
function wrapText(text,maxW,fs,bold,fam){return wrapWith(text,maxW,fs,s=>measure(s,fs,bold,fam),1.15);}
// The same for any way to measure; slack is how far a single word may stick out. Only as many characters are
// measured as could possibly fit, so a very long word costs no more than its number of lines.
function wrapWith(text,maxW,fs,width,slack=1){const out=[],cap=Math.ceil(maxW/fs*8)+8,wide=s=>width(s.length>cap?s.slice(0,cap):s);
  for(const para of String(text??'').split('\n')){let line='';
    for(const w of para.split(/(\s+)/)){if(!w)continue;if(line.trim()&&wide((line+w).trimEnd())>maxW){out.push(line.trimEnd());line=w.trimStart();}else line+=w;
      while(line.length>1&&wide(line)>maxW*slack){const k=breakAt(line,x=>wide(x)<=maxW);out.push(line.slice(0,k));line=line.slice(k);}}
    out.push(line.trimEnd());}
  return out;}
// Where to break a word that is too wide: after the last separator that fits (host names, paths, addresses),
// else after the last character that fits. Never inside a surrogate pair.
function breakAt(s,fits){let a=1,b=8;while(b<s.length&&fits(s.slice(0,b))){a=b;b*=2;}b=Math.min(b,s.length);while(b-a>1){const m=(a+b)>>1;if(fits(s.slice(0,m)))a=m;else b=m;}
  const q=s.slice(0,a).search(/[._\-\/:@\\][^._\-\/:@\\]*$/);const k=q>=2?q+1:a;return k<s.length&&/[\ud800-\udbff]/.test(s[k-1])?(k>1?k-1:2):k;}
// SVG <text> with one <tspan> per line, vertically centred on y unless opt says otherwise. An empty line only moves the next one down: the
// browser would lay out thousands of them for seconds, and nobody can see them.
function textBlock(lines,x,y,fs,color,opt={}){
  const lh=fs*1.25,rows=[];lines.forEach((l,i)=>{if(String(l).trim())rows.push([l,i]);});const anchor=opt.anchor||'middle',w=opt.bold?600:400,it=opt.italic?'italic ':'';const fam=opt.mono?'var(--f-mono)':FONTS[opt.fam]||'var(--f-ui)';const ud=opt.u?';text-decoration:underline':'';
  const halo=opt.halo?`;paint-order:stroke;stroke:var(--d-label-bg);stroke-width:${r1(fs*.28)}px;stroke-linejoin:round`:'';
  return`<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}" style="font:${it}${w} ${fs}px ${fam};fill:${color}${halo}${ud}">`+rows.map(([l,i],k)=>`<tspan x="${r1(x)}" dy="${(k?i-rows[k-1][1]:i)*lh}">${esc(l)}</tspan>`).join('')+`</text>`;
}

/* shape outlines (w,h local) -> {body, extra, tb:text box} */
// Scale a path written in unit coordinates (0…1) to w × h.
function npath(d,w,h){return d.replace(/(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g,(m,a,b)=>r1(+a*w)+' '+r1(+b*h));}
// Geometry for every basic, flowchart and DFD shape type as { body, extra, tb }: body is drawn
// with the shape's fill and stroke, extra (inner detail lines) with stroke only, and tb is the box
// the label wraps into (inset so text stays inside slanted or curved outlines). Unknown types fall
// back to a rectangle; later modules wrap this function to add their own shapes.
function shapeMarkup(t,w,h,st={}){
  const P_=d=>`<path d="${d}"/>`;let body,extra='',tb={x:6,y:4,w:w-12,h:h-8};
  switch(t){
    case'rect':case'interactor':body=`<rect width="${w}" height="${h}" rx="${r1(Math.min(st.rx||0,h/2,w/2))}"/>`;break;
    case'rounded':body=`<rect width="${w}" height="${h}" rx="${r1(Math.min(st.rx||12,h/2,w/2))}"/>`;break;
    case'step':body=`<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"/>`;tb={x:2,y:2,w:w-4,h:h-4};break;
    case'terminator':body=`<rect width="${w}" height="${h}" rx="${r1(h/2)}"/>`;tb={x:h/3,y:4,w:w-h*2/3,h:h-8};break;
    case'ellipse':case'circle':case'process':body=`<ellipse cx="${w/2}" cy="${h/2}" rx="${w/2}" ry="${h/2}"/>`;tb={x:w*.15,y:h*.15,w:w*.7,h:h*.7};break;
    case'diamond':body=P_(`M${w/2} 0L${w} ${h/2}L${w/2} ${h}L0 ${h/2}Z`);tb={x:w*.2,y:h*.2,w:w*.6,h:h*.6};break;
    case'triangle':body=P_(`M${w/2} 0L${w} ${h}L0 ${h}Z`);tb={x:w*.22,y:h*.45,w:w*.56,h:h*.5};break;
    case'hexagon':case'preparation':{const k=Math.min(w*.22,h*.5);body=P_(`M${k} 0H${w-k}L${w} ${h/2}L${w-k} ${h}H${k}L0 ${h/2}Z`);tb={x:k*.7,y:4,w:w-k*1.4,h:h-8};break;}
    case'octagon':{const k=Math.min(w,h)*.29;body=P_(`M${k} 0H${w-k}L${w} ${k}V${h-k}L${w-k} ${h}H${k}L0 ${h-k}V${k}Z`);break;}
    case'parallelogram':{const k=Math.min(w*.2,h*.6);body=P_(`M${k} 0H${w}L${w-k} ${h}H0Z`);tb={x:k,y:4,w:w-2*k,h:h-8};break;}
    case'trapezoid':{const k=w*.16;body=P_(`M${k} 0H${w-k}L${w} ${h}H0Z`);break;}
    case'cylinder':{const ry=Math.min(h*.12,14);body=P_(`M0 ${ry}V${h-ry}A${w/2} ${ry} 0 0 0 ${w} ${h-ry}V${ry}A${w/2} ${ry} 0 0 0 0 ${ry}Z`)+`<ellipse cx="${w/2}" cy="${ry}" rx="${w/2}" ry="${ry}"/>`;tb={x:6,y:ry*2+2,w:w-12,h:h-ry*3-4};break;}
    case'cloud':body=P_(npath('M.25 .86C.07 .86 .01 .62 .16 .53C.1 .3 .33 .18 .43 .3C.49 .08 .79 .08 .81 .34C.99 .34 1.02 .62 .88 .68C.95 .84 .79 .92 .69 .86Z',w,h));tb={x:w*.18,y:h*.3,w:w*.64,h:h*.5};break;
    case'document':body=P_(npath('M0 0L1 0L1 .84C.76 .7 .56 1.04 .3 .93C.18 .88 .08 .86 0 .9Z',w,h));tb={x:6,y:4,w:w-12,h:h*.78};break;
    case'multidoc':{const o=8;const d=(dx,dy)=>P_(npath('M0 0L1 0L1 .84C.76 .7 .56 1.04 .3 .93C.18 .88 .08 .86 0 .9Z',w-2*o,h-2*o).replace(/(-?[\d.]+) (-?[\d.]+)/g,(m,a,b)=>r1(+a+dx)+' '+r1(+b+dy)));
      body=d(2*o,0)+d(o,o)+d(0,2*o);tb={x:6,y:2*o+4,w:w-2*o-12,h:h*.7-2*o};break;}
    case'note':{const f=Math.min(16,w*.2,h*.2);body=P_(`M0 0H${w-f}L${w} ${f}V${h}H0Z`);extra=P_(`M${w-f} 0V${f}H${w}`);tb={x:8,y:8,w:w-16,h:h-16};break;}
    case'callout':body=P_(`M0 0H${w}V${h*.72}H${w*.45}L${w*.22} ${h}L${w*.27} ${h*.72}H0Z`);tb={x:6,y:4,w:w-12,h:h*.72-8};break;
    case'arrowR':body=P_(`M0 ${h*.25}H${w*.62}V0L${w} ${h/2}L${w*.62} ${h}V${h*.75}H0Z`);tb={x:6,y:h*.25,w:w*.6,h:h*.5};break;
    case'chevron':{const k=h*.4;body=P_(`M0 0H${w-k}L${w} ${h/2}L${w-k} ${h}H0L${k} ${h/2}Z`);tb={x:k,y:4,w:w-2*k,h:h-8};break;}
    case'star':{let d='';for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rr=i%2?.42:1;d+=(i?'L':'M')+r1(w/2+Math.cos(a)*w/2*rr)+' '+r1(h*.53+Math.sin(a)*h*.53*rr);}body=P_(d+'Z');tb={x:w*.3,y:h*.35,w:w*.4,h:h*.35};break;}
    case'plus':{const t=Math.min(w,h)/3;body=P_(`M${(w-t)/2} 0H${(w+t)/2}V${(h-t)/2}H${w}V${(h+t)/2}H${(w+t)/2}V${h}H${(w-t)/2}V${(h+t)/2}H0V${(h-t)/2}H${(w-t)/2}Z`);break;}
    case'cube':{const d=Math.min(w,h)*.2;body=P_(`M0 ${d}L${d} 0H${w}V${h-d}L${w-d} ${h}H0Z`);extra=P_(`M0 ${d}H${w-d}V${h}M${w-d} ${d}L${w} 0`);tb={x:6,y:d+4,w:w-d-12,h:h-d-8};break;}
    case'predefined':body=`<rect width="${w}" height="${h}"/>`;extra=P_(`M${w*.1} 0V${h}M${w*.9} 0V${h}`);tb={x:w*.1+4,y:4,w:w*.8-8,h:h-8};break;
    case'manual':body=P_(`M0 ${h*.3}L${w} 0V${h}H0Z`);tb={x:6,y:h*.3,w:w-12,h:h*.7-4};break;
    case'delay':body=P_(`M0 0H${w*.55}A${w*.45} ${h/2} 0 0 1 ${w*.55} ${h}H0Z`);tb={x:6,y:4,w:w*.8,h:h-8};break;
    case'offpage':body=P_(`M0 0H${w}V${h*.62}L${w/2} ${h}L0 ${h*.62}Z`);tb={x:4,y:4,w:w-8,h:h*.6};break;
    case'card':{const c=Math.min(18,w*.2,h*.3);body=P_(`M${c} 0H${w}V${h}H0V${c}Z`);break;}
    case'external':body=`<rect width="${w}" height="${h}"/>`;extra=P_(`M${w} 5h5v${h}h-${w}v-5`);break;
    case'datastore':body=`<rect width="${w}" height="${h}" style="stroke:none"/>`;extra=P_(`M0 0H${w}M0 ${h}H${w}M22 0V${h}`);tb={x:26,y:4,w:w-30,h:h-8};break;
    case'actor':{const r=h*.12;body=`<circle cx="${w/2}" cy="${r+1}" r="${r}"/>`;extra=P_(`M${w/2} ${2*r+1}V${h*.62}M${w*.08} ${h*.38}H${w*.92}M${w/2} ${h*.62}L${w*.12} ${h}M${w/2} ${h*.62}L${w*.88} ${h}`);tb=null;break;}
    case'text':body='';tb={x:2,y:2,w:w-4,h:h-4};break;
    default:body=`<rect width="${w}" height="${h}"/>`;
  }return{body,extra,tb};
}

/* rack devices */
// A rack-mounted device face: chassis, mounting rails, and type-specific detail (port rows on
// switches and patch panels, drive bays, vents), scaled with the rack's unit height.
function rackMarkup(n){
  const w=n.w,h=n.h,s=n.style,fill=col(s.fill,'fill'),st=col(s.stroke,'stroke');let m=`<rect width="${w}" height="${h}" rx="1.5" style="fill:${fill};stroke:${st};stroke-width:1.2"/>`;
  m+=`<path d="M8 0V${h}M${w-8} 0V${h}" style="stroke:${st};stroke-width:1;opacity:.6"/>`;
  const ln=(d,o=.75)=>`<path d="${d}" style="fill:none;stroke:${st};stroke-width:1;opacity:${o}"/>`;
  const dots=(x0,n_,y,gap=7)=>{let d='';for(let i=0;i<n_;i++)d+=`M${x0+i*gap} ${y}h4v4h-4z`;return ln(d,.8);};
  const right=w-14;
  switch(n.type){
    case'sw1u':m+=dots(w-12-10*7,10,h/2-6)+dots(w-12-10*7,10,h/2+2);break;
    case'patch1u':m+=dots(w-12-12*6,12,h/2-6,6)+dots(w-12-12*6,12,h/2+2,6);break;
    case'fw1u':m+=dots(w-12-6*7,6,h/2-2)+`<circle cx="${w-62}" cy="${h/2}" r="2.5" style="fill:#dc4a4a"/>`;break;
    case'pdu1u':{let d='';for(let i=0;i<5;i++)d+=`M${w-96+i*17} ${h/2-4}h9v8h-9z`;m+=ln(d);break;}
    case'ups2u':m+=`<rect x="${right-46}" y="${h/2-8}" width="34" height="16" rx="2" style="fill:#1f2937;stroke:${st}"/><path d="M${right-38} ${h/2}h18" style="stroke:#45c08a;stroke-width:3"/>`;break;
    case'nas2u':case'srv2u':case'srv4u':{const rows=Math.min(24,Math.max(1,Math.floor(h/20)));let d='';for(let r=0;r<rows*2;r++)for(let c=0;c<3;c++)d+=`M${w-14-(3-c)*24} ${4+r*((h-8)/(rows*2))}h20v${(h-8)/(rows*2)-2}h-20z`;m+=ln(d,.55);break;}
    case'srv1u':{let d='';for(let c=0;c<4;c++)d+=`M${w-14-(4-c)*18} 4h15v${h-8}h-15z`;m+=ln(d,.55);break;}
    case'shelf1u':m+=ln(`M12 ${h-4}H${w-12}`);break;
    case'blank1u':{let d='';for(let i=0;i<9;i++)d+=`M${110+i*8} 6v${h-12}`;m+=ln(d,.35);break;}
    case'cable1u':m+=ln(`M14 ${h/2}H${w-14}`,.5)+ln(`M14 ${h/2-4}H${w-14}M14 ${h/2+4}H${w-14}`,.25);break;
  }
  if(!['shelf1u','blank1u','cable1u'].includes(n.type)){const rk_=h/(Math.max(1,Math.round(+s.u)||Math.round(h/20))*20);m+=`<circle cx="${15*rk_}" cy="${h/2}" r="${2*rk_}" style="fill:#45c08a"/>`;}
  {const rk_=h/(Math.max(1,Math.round(+s.u)||Math.round(h/20))*20);const fs_=Math.min((s.fs||11)*rk_,h-6);if(String(n.label||'').trim())m+=textBlock([n.label],20*rk_,h/2+fs_*.36,fs_,col(s.text,'text'),{anchor:'start',bold:true});}
  return m;
}

/* isometric blocks */
// Isometric block: left, right and top faces shaded from one base colour, type-specific detail on
// the faces, and an optional glyph projected onto the top face with an affine matrix.
function isoMarkup(n){
  const w=n.w,h=n.h,base=n.style.fill||'#3b74e0',top=shade(base,.28),left=base,right=shade(base,-.22),ol=shade(base,-.5),q=w/4,H=Math.max(4,h-w/2);
  const f=(c)=>`style="fill:${c};stroke:${ol};stroke-width:1;stroke-linejoin:round"`;
  const LF=(fr,t)=>`${r1(fr*w/2)} ${r1(q+fr*q+t)}`,RF=(fr,t)=>`${r1(w/2+fr*w/2)} ${r1(2*q-fr*q+t)}`;
  const det=(d,c=ol,o=.7,sw=1.2)=>`<path d="${d}" style="fill:none;stroke:${c};stroke-width:${sw};opacity:${o};stroke-linecap:round"/>`;
  let m='';
  const block=(Hh,y0=0)=>`<g transform="translate(0 ${y0})"><path d="M0 ${q}L${w/2} ${2*q}V${2*q+Hh}L0 ${q+Hh}Z" ${f(left)}/><path d="M${w/2} ${2*q}L${w} ${q}V${q+Hh}L${w/2} ${2*q+Hh}Z" ${f(right)}/><path d="M0 ${q}L${w/2} 0L${w} ${q}L${w/2} ${2*q}Z" ${f(top)}/></g>`;
  switch(n.type){
    case'tile':m=block(Math.min(10,H));break;
    case'db':case'router':{const ry=q,cy=ry,bot=h-ry;m=`<path d="M0 ${cy}V${bot}A${w/2} ${ry} 0 0 0 ${w} ${bot}V${cy}Z" ${f(left)}/><path d="M${w/2} ${cy+ry}V${bot+ry}A${w/2} ${ry} 0 0 0 ${w} ${bot}V${cy}A${w/2} ${ry} 0 0 1 ${w/2} ${cy+ry}Z" style="fill:${right};stroke:none"/><ellipse cx="${w/2}" cy="${cy}" rx="${w/2}" ry="${ry}" ${f(top)}/>`;
      if(n.type==='db'){const b1=cy+(bot-cy)*.38,b2=cy+(bot-cy)*.7;m+=det(`M0 ${b1}A${w/2} ${ry} 0 0 0 ${w} ${b1}M0 ${b2}A${w/2} ${ry} 0 0 0 ${w} ${b2}`);}
      else m+=det(`M${w*.3} ${cy}h${w*.4}M${w*.62} ${cy-4}l${w*.08} 4-${w*.08} 4M${w/2} ${cy-ry*.6}v${ry*1.2}`,'#fff',.9,1.6);break;}
    case'cloud':m=block(H)+det(`M${w*.3} ${q}c-8 0-10-8-2-10 0-8 12-10 16-4 4-6 16-4 16 4 8 0 8 10 0 10z`,'#fff',.9,1.6);break;
    case'user':{const r=w*.3;m=`<path d="M${w*.12} ${h-w*.2}V${r*2+10}a${w*.38} ${w*.19} 0 0 1 ${w*.76} 0V${h-w*.2}a${w*.38} ${w*.19} 0 0 1-${w*.76} 0Z" ${f(left)}/><circle cx="${w/2}" cy="${r+2}" r="${r}" ${f(top)}/>`;break;}
    default:{m=block(H);
      if(n.type==='server'||n.type==='rack'||n.type==='nas'){const k=n.type==='rack'?7:n.type==='nas'?3:4;let d='';for(let i=1;i<=k;i++){const t=H*i/(k+1);d+=`M${LF(.12,t)}L${LF(.88,t)}`;}m+=det(d);
        let leds='';for(let i=1;i<=k;i++){const t=H*i/(k+1)-H/(k+1)/2;const [x,y]=LF(.18,t).split(' ');leds+=`<circle cx="${x}" cy="${y}" r="1.6" style="fill:#45c08a"/>`;}m+=leds;
        let d2='';for(let i=1;i<=k;i++){const t=H*i/(k+1)-H/(k+1)/2;d2+=`M${RF(.15,t)}L${RF(.85,t)}`;}m+=det(d2,ol,.35);}
      if(n.type==='firewall'){let d='';const rows=4;for(let i=1;i<rows;i++){d+=`M${LF(0,H*i/rows)}L${LF(1,H*i/rows)}M${RF(0,H*i/rows)}L${RF(1,H*i/rows)}`;}
        for(let i=0;i<rows;i++){const o=i%2?.25:.5;d+=`M${LF(o,H*i/rows)}L${LF(o,H*(i+1)/rows)}M${RF(o,H*i/rows)}L${RF(o,H*(i+1)/rows)}`;}m+=det(d,ol,.6);}
      if(n.type==='switch'){let d='';for(let i=0;i<8;i++){const fr=.08+i*.105;d+=`M${LF(fr,H*.35)}L${LF(fr+.07,H*.35)}`;}m+=det(d,'#fff',.85,2.2);}
      if(n.type==='desktop'){m+=`<path d="M${LF(.12,H*.15)}L${LF(.88,H*.15)}L${LF(.88,H*.75)}L${LF(.12,H*.75)}Z" style="fill:#1f2937;opacity:.75"/>`;}
    }
  }
  const g=n.style.glyph;if(g&&G[g]){m+=`<g transform="matrix(${r1(w/2/64*100)/100} ${-r1(q/64*100)/100} ${r1(w/2/64*100)/100} ${r1(q/64*100)/100} 0 ${q}) translate(12 12) scale(.62)" style="fill:none;stroke:#fff;stroke-width:4;stroke-linecap:round;stroke-linejoin:round">${G[g]}</g>`;}
  return m;
}

/* container */
// Containers: racks (with U numbering), swimlanes (header band), dashed boundaries (label at top
// left) and filled zones (header tab plus an optional tag pill such as "VLAN 10").
function containerMarkup(n,interactive){
  const s=n.style,c=s.color||'#3b74e0',w=n.w,h=n.h,tc=col(s.text,'text');let m='';
  const dash=dashOf(s.dash)?`stroke-dasharray:${dashOf(s.dash)};`:'';
  // Rack container: frame, U grid and numbering; rk scales the whole rack.
  if(n.type==='rack'){const u=s.units||12,k=Math.min(5,Math.max(.3,+s.rk||1)),top=28*k,ru=20*k,rl=20*k;
    m+=`<rect width="${w}" height="${h}" rx="${4*k}" style="fill:${c};fill-opacity:.07;stroke:${c};stroke-width:1.5"/>`;
    m+=`<rect width="${w}" height="${top}" rx="${4*k}" style="fill:${c};fill-opacity:.18;stroke:none"/>`;
    m+=`<path d="M${rl} ${top}V${top+u*ru}M${w-rl} ${top}V${top+u*ru}" style="stroke:${c};stroke-width:1;opacity:.6"/>`;
    let d='',t='';for(let i=0;i<=u;i++){d+=`M0 ${top+i*ru}h${rl}M${w-rl} ${top+i*ru}h${rl}`;}
    for(let i=0;i<u;i++)t+=`<text x="${rl/2}" y="${top+i*ru+13.5*k}" text-anchor="middle" style="font:400 ${(9*k).toFixed(2)}px var(--f-mono);fill:${tc};opacity:.7">${u-i}</text>`;
    m+=`<path d="${d}" style="stroke:${c};stroke-width:.8;opacity:.45"/>`+t;
    m+=textBlock([n.label+'  ·  '+u+'U'],10*k,18*k,Math.min(s.fs||13,13)*k,tc,{anchor:'start',bold:true});
    m+=`<rect width="${w}" height="${top}" style="fill:transparent" pointer-events="all"/><rect width="${w}" height="${h}" style="fill:none;stroke:transparent;stroke-width:12" pointer-events="stroke"/>`;
    return m;}
  // Swimlanes: a header band down the left (rows) or across the top (columns).
  if(n.type==='swimlane'||n.type==='column'){const vert=n.type==='swimlane',bw=34;
    m+=`<rect width="${w}" height="${h}" style="fill:${c};fill-opacity:${s.fillOp??.04};stroke:${c};stroke-width:1.5;${dash}"/>`;
    m+=vert?`<rect width="${bw}" height="${h}" style="fill:${c};fill-opacity:.16;stroke:${c};stroke-width:1.5"/>`:`<rect width="${w}" height="${bw}" style="fill:${c};fill-opacity:.16;stroke:${c};stroke-width:1.5"/>`;
    const lines=wrap(n.label,(vert?h:w)-16,s.fs||13,true);
    m+=vert?`<g transform="translate(${bw/2+5} ${h/2}) rotate(-90)">${textBlock(lines.slice(0,1),0,0,s.fs||13,tc,{bold:true})}</g>`:textBlock(lines.slice(0,2),w/2,bw/2+5,s.fs||13,tc,{bold:true});
    m+=(vert?`<rect width="${bw}" height="${h}" pointer-events="all" style="fill:transparent"/>`:`<rect width="${w}" height="${bw}" pointer-events="all" style="fill:transparent"/>`)+`<rect width="${w}" height="${h}" style="fill:none;stroke:transparent;stroke-width:12" pointer-events="stroke"/>`;
    return m;}
  const boundary=n.type==='boundary'||n.type==='region'||n.type==='az'||n.type==='group';
  m+=`<rect width="${w}" height="${h}" rx="8" style="fill:${c};fill-opacity:${boundary?(s.fillOp??.02):(s.fillOp??.05)};stroke:${c};stroke-width:${n.type==='boundary'?2:1.5};${dash}"/>`;
  const fs=s.fs||13;const lw=Math.min(w-20,measure(n.label,fs,true,s.font)+20);let hh=fs+12;
  if(boundary){m+=textBlock([n.label],12,fs+8,fs,c==='#dc4a4a'&&(!s.text||s.text==='auto')?c:tc,{anchor:'start',bold:true,italic:n.type==='boundary'||s.italic,fam:s.font,u:s.underline});}
  else{m+=`<path d="M0 8a8 8 0 0 1 8-8H${r1(lw)}a4 4 0 0 1 4 4V${hh}H0Z" style="fill:${c};fill-opacity:.85;stroke:none"/>`+textBlock([n.label],10,fs+6,fs,s.text&&s.text!=='auto'?s.text:'#fff',{anchor:'start',bold:true,italic:s.italic,fam:s.font,u:s.underline});}
  if(s.tag){const tw=s.tag.length*11*.6+14;m+=`<rect x="${r1(w-tw-8)}" y="7" width="${r1(tw)}" height="18" rx="9" style="fill:var(--d-label-bg);stroke:${c};stroke-width:1"/>`+textBlock([s.tag],w-8-tw/2,20,11,c,{mono:true});}
  m+=`<rect width="${Math.max(lw+12,60)}" height="${hh+4}" pointer-events="all" style="fill:transparent"/><rect width="${w}" height="${h}" rx="8" style="fill:none;stroke:transparent;stroke-width:12" pointer-events="stroke"/>`;
  return m;
}

/* node -> markup */
// Small overlays on a node: criticality dot, STRIDE letters, and up to three ATT&CK technique ids. The letters and ids stand
// above the top left corner. Where a connector ends on the top edge they step aside, so its arrowhead can be seen.
function badgeMarkup(n,p=pg()){
  const d=n.data||{},row=badgeRow(n,p);let m='';
  if(d.crit&&CRIT[d.crit])m+=`<circle cx="${n.w-3}" cy="3" r="5.5" style="fill:${CRIT[d.crit]};stroke:var(--d-label-bg);stroke-width:2"/>`;
  if(!row)return m;const{st,ids,x:x0}=row;
  if(st.length){let x=x0;for(const k of st){m+=`<rect x="${x}" y="-17" width="14" height="14" rx="3" style="fill:#dc4a4a"/><text x="${x+7}" y="-6.5" text-anchor="middle" style="font:600 9.5px var(--f-mono);fill:#fff">${k}</text>`;x+=16;}}
  if(ids.length){let x=x0+(st.length?st.length*16+4:0);
    for(const id of ids){const tw=id.length*9.5*.6+10;m+=`<rect x="${r1(x)}" y="-17" width="${r1(tw)}" height="14" rx="3" style="fill:var(--d-label-bg);stroke:#dc4a4a;stroke-width:1"/><text x="${r1(x+tw/2)}" y="-6.5" text-anchor="middle" style="font:500 9.5px var(--f-mono);fill:#dc4a4a">${esc(id)}</text>`;x+=tw+3;}}
  return m;
}
// The row of STRIDE letters and technique ids above a shape: { st, ids, w: its width, x: where it starts }, or null.
function badgeRow(n,p){const d=n.data||{},st=d.stride?'STRIDE'.split('').filter(k=>d.stride[k]):[],ids=d.attack?String(d.attack).split(/[\s,;]+/).filter(Boolean).slice(0,3):[];
  const w=st.length*16+(st.length&&ids.length?4:0)+ids.reduce((a,t)=>a+t.length*9.5*.6+13,0);return w?{st,ids,w,x:badgeStart(n,p,w)}:null;}
// Where a row of badges of this width starts above a shape: at its left corner, or beside the connectors that end on the top edge,
// on the side where it sticks out less (tag chips stand on the right).
function badgeStart(n,p,wide){if(n.rot)return 0;const at=[];for(const[e,k]of endsAt(n.id,p))if(visible(e,p)&&!tagHidden(e,p)){const g=drawnGeom(e,p),q=k==='s'?g.A:g.B;if(q.dy<-.5&&Math.abs(q.y-n.y)<12)at.push(q.x-n.x);}
  const hit=at.filter(x=>x>-9&&x<wide+9);if(!hit.length)return 0;const left=Math.min(...hit)-9-wide,right=Math.max(...hit)+9;return right+wide-n.w>-left||(typeof chipsSVG==='function'&&chipsSVG(n,p,n.w))?left:right;}
// A small sheet of paper: this shape or connector has a note (View > Note marks). In the editor, pointing at it shows the text.
const noteOf=o=>String(o.data&&o.data.notes||'').trim(),noteMarks=p=>!(p.settings&&p.settings.noteMarks===false);
function noteMark(o,p,x,y,forExport){const t=noteOf(o);if(!t||!noteMarks(p))return'';
  return`<g${forExport?'':' class="notemark" pointer-events="all"'} transform="translate(${r1(x)} ${r1(y)})"><path d="M0 1.5A1.5 1.5 0 0 1 1.5 0H10.5A1.5 1.5 0 0 1 12 1.5V8L8 12H1.5A1.5 1.5 0 0 1 0 10.5Z" style="fill:#fde58a;stroke:#8a5a00;stroke-width:1;stroke-linejoin:round"/><path d="M3 3.7H9M3 6.4H9M8 12V8H12" style="fill:none;stroke:#8a5a00;stroke-width:1;stroke-linejoin:round"/>${forExport?'':`<title>${esc('Note: '+t.slice(0,600))}</title>`}</g>`;}
// It sits on the top left corner (of a rack device inside, because the number of the unit stands beside it), on a zone beside its
// name, on a rack at the end of the title bar.
function noteSpot(n){const s=n.style||{};if(n.kind==='iso')return[-4,n.w/4-12];if(n.kind==='rackdev')return[1,1];if(n.kind!=='container')return[-7,-3];
  if(n.type==='rack'){const k=Math.min(5,Math.max(.3,+s.rk||1));return[n.w-18,14*k-6];}if(n.type==='swimlane')return[11,6];if(n.type==='column')return[6,11];
  const fs=s.fs||13;return[Math.min(n.w-20,measure(n.label,fs,true,s.font)+20)+5,(fs+12)/2-6];}
// Marked in the visual reports, too: can be reached from the internet. A machine whose own page holds such a service says "public inside",
// or the overview would not show it.
const publicInside=n=>{const q=n.data&&n.data.link&&n.data.expose!=='public'&&doc.pages.find(p=>p.id===n.data.link);return!!q&&q.nodes.some(m=>m!==n&&m.kind!=='container'&&m.data&&m.data.expose==='public');};
function publicMark(n){if(!n.data||n.kind==='container')return'';const inner=publicInside(n);if(n.data.expose!=='public'&&!inner)return'';const rack=n.kind==='rackdev',w=inner?68:38,x=rack?n.w-w-6:inner?Math.max(12,n.w-w+20):n.data.url?n.w-w-12:n.w-w+5,y=rack?(n.h-14)/2:n.h-(inner&&n.data.url?24:10);
  return`<g transform="translate(${r1(x)} ${r1(y)})"><rect width="${w}" height="14" rx="7" style="fill:var(--d-label-bg);stroke:var(--sel);stroke-width:1.2"/><text x="${w/2}" y="10.2" text-anchor="middle" style="font:600 9.5px var(--f-ui);fill:var(--d-text)">public${inner?' inside':''}</text></g>`;}
// The details of a shape that can be written on the drawing: host, IP, VLAN and OS (data.show), under the name of icons and
// blocks. Plain shapes did not draw them for a long time, whatever data.show said, so drawings made then have to look the same:
// for these it takes style.details as well, which the tick box sets.
const showsDetails=n=>n.kind==='icon'||n.kind==='iso'||n.kind==='shape',detailsOn=n=>!!(n.data&&n.data.show)&&(n.kind!=='shape'||!!(n.style&&n.style.details));
// Where the label and the details go inside a shape, tb being the box for them: { lines, fs, lb: their height, ml, mf, th: the height
// of everything, top: where it begins }. Details that do not fit one under the other run on.
function textInside(n,tb,ml){const s=n.style||{},w=Math.max(20,tb.w),fs=tb.fs||s.fs||13,lines=n.label?wrap(n.label,w,fs,s.bold,s.font):[],lb=lines.length*fs*1.25,mf=Math.max(8,fs-2.5),mh=mf*1.25;if(ml.length&&lb+ml.length*mh>tb.h)ml=wrap(ml.join(' · '),w,mf,false,'mono');
  const th=lb+ml.length*mh;return{lines,fs,lb,ml,mf,th,top:s.valign==='top'?tb.y:s.valign==='bottom'?tb.y+tb.h-th:tb.y+(tb.h-th)/2};}
// The box around the details that are written on or under a shape, or null. They may be wider than the shape and, on a small one, higher.
function detailsBox(n){const M=showsDetails(n)?metaLines(n):[];if(!M.length)return null;const s=n.style||{},wide=(L,fs)=>Math.max(...L.map(l=>measure(l,fs,false,'mono')))+4;let b;
  if(n.type==='portpanel')b={x:-2,y:n.h,w:wide([M.join(' · ')],10),h:16};
  else{const tb=n.kind==='shape'?shapeMarkup(n.type,n.w,n.h,s).tb:null;if(tb){const T=textInside(n,tb,M),w=wide(T.ml,T.mf);b={x:(s.align==='left'?tb.x:s.align==='right'?tb.x+tb.w-w:tb.x+(tb.w-w)/2)-2,y:T.top,w,h:T.th+3};}
    else{const fs=s.fs||(n.kind==='shape'?13:12),lines=n.label?wrap(n.label,n.kind==='shape'?Math.max(120,n.w*2):Math.max(110,n.w*(n.kind==='icon'?1.9:1.4)),fs,n.kind==='shape'?s.bold:s.bold!==false,s.font).length:0,w=wide(M,fs-1.5);b={x:(n.w-w)/2,y:n.h+2,w,h:lines*fs*1.25+M.length*(fs-1.5)*1.25+8};}}
  if(!n.rot)return{x:n.x+b.x,y:n.y+b.y,w:b.w,h:b.h};const C=[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]].map(q=>local2world(n,...q)),x=Math.min(...C.map(q=>q.x)),y=Math.min(...C.map(q=>q.y));return{x,y,w:Math.max(...C.map(q=>q.x))-x,h:Math.max(...C.map(q=>q.y))-y};}
function metaLines(n){const d=n.data||{};if(!detailsOn(n))return[];const o=[];if(d.host)o.push(d.host);if(d.ip)o.push(d.ip);if(d.vlan)o.push('VLAN '+d.vlan);if(d.os)o.push(d.os);return o;}
// Figures of thin lines with little or nothing filled.
const THIN_SHAPES=new Set(['actor','ic','header','dff','mux','ladder_timer']);
// SVG group for one node of any kind. In the editor the group carries data-nid and hit areas;
// forExport drops those and anything only useful while editing (tooltips, lock state, link badges).
function nodeMarkup(n,p=pg(),forExport=false){
  const s=n.style||{},w=n.w,h=n.h;const tf=`translate(${r1(n.x)} ${r1(n.y)})`+(n.rot?` rotate(${n.rot} ${w/2} ${h/2})`:'');
  const lock=!forExport&&!editable(n,p);
  let inner='';const op=s.opacity??1;
  // Per-kind body: shapes, icons, containers, rack devices, isometric blocks, images, tables, charts.
  if(n.kind==='shape'){
    const sm=shapeMarkup(n.type,w,h,s);const fam=s.font;const flip=(s.flipH||s.flipV)?` transform="translate(${s.flipH?w:0} ${s.flipV?h:0}) scale(${s.flipH?-1:1} ${s.flipV?-1:1})"`:'';const sw=s.sw??1.5;const dash=dashOf(s.dash)?`stroke-dasharray:${dashOf(s.dash)};`:'';
    const fill=s.fill==='none'?'none':col(s.fill,'fill'),strk=s.stroke==='none'?'none':col(s.stroke,'stroke');
    const shadow=s.shadow?`filter:drop-shadow(0 3px 4px rgba(0,0,0,.22));`:'';
    if(sm.body)inner+=`<g${flip} style="fill:${fill};stroke:${strk};stroke-width:${sw};${dash}stroke-linejoin:round;${shadow}">${sm.body}</g>`;
    if(sm.extra)inner+=`<g${flip} style="fill:none;stroke:${strk};stroke-width:${sw};${dash}stroke-linejoin:round;stroke-linecap:round">${sm.extra}</g>`;
    // A figure of thin lines can be taken anywhere in its frame, not only on a line.
    if(n.type==='text'||!sm.body||!forExport&&THIN_SHAPES.has(n.type))inner+=`<rect width="${w}" height="${h}" style="fill:transparent"/>`;
    const fs=s.fs||13,tc=col(s.text,'text');let ml=metaLines(n);
    // The faceplate of a switch or panel has no room for its details: they stand below it.
    if(ml.length&&n.type==='portpanel'){inner+=textBlock([ml.join(' · ')],0,h+12,10,'var(--d-muted)',{anchor:'start',mono:true,halo:true});ml=[];}
    if(n.label||ml.length){
      if(sm.tb){const tb=sm.tb,T=textInside(n,tb,ml),{lines,fs,lb,mf}=T;ml=T.ml;
        const ty=T.top+fs*(s.valign==='top'?1:s.valign==='bottom'?.95:.92);
        const tx=s.align==='left'?tb.x:s.align==='right'?tb.x+tb.w:tb.x+tb.w/2;
        const anchor=s.align==='left'?'start':s.align==='right'?'end':'middle';if(lines.length)inner+=textBlock(lines,tx,ty,fs,tc,{anchor,bold:s.bold,italic:s.italic,u:s.underline,fam});
        if(ml.length)inner+=textBlock(ml,tx,ty+lb-(fs-mf)*.92,mf,tc,{anchor,mono:true});}
      else{const lines=n.label?wrap(n.label,Math.max(120,w*2),fs,s.bold,fam):[];if(lines.length)inner+=textBlock(lines,w/2,h+fs+4,fs,tc,{bold:s.bold,italic:s.italic,u:s.underline,fam,halo:true});
        if(ml.length)inner+=textBlock(ml,w/2,h+fs+5+lines.length*fs*1.25,fs-1.5,'var(--d-muted)',{mono:true,halo:true});}
    }
  }else if(n.kind==='icon'){
    const c=s.color||'#3b74e0',f=s.fill||c;const pad=s.tile?w*.14:0;
    if(s.tile)inner+=`<rect width="${w}" height="${h}" rx="${r1(Math.min(w,h)*.2)}" style="fill:${f};fill-opacity:.13;stroke:${f};stroke-opacity:.4;stroke-width:1.2"/>`;
    else inner+=`<rect width="${w}" height="${h}" style="fill:transparent"/>`;
    const sx=(w-2*pad)/64,sy=(h-2*pad)/64;const sc=Math.min(sx,sy);const ox=pad+(w-2*pad-64*sc)/2,oy=pad+(h-2*pad-64*sc)/2;
    const bc=['skull','warn','bug','x','target'].includes(s.badge)?'#dc4a4a':c;
    const badge=s.badge&&s.badge!=='none'&&BADGES[s.badge]?`<g transform="translate(38 38) scale(.42)"><circle cx="32" cy="32" r="31" style="fill:var(--d-label-bg);stroke:${bc};stroke-width:4"/><g transform="translate(9 9) scale(.72)" style="stroke:${bc};stroke-width:6.5">${BADGES[s.badge]}</g></g>`:'';
    inner+=`<g transform="translate(${r1(ox)} ${r1(oy)}) scale(${r1(sc*1000)/1000})" style="fill:none;stroke:${c};stroke-width:${s.sw||3};stroke-linecap:round;stroke-linejoin:round;color:${c}">${s.flipH||s.flipV?`<g transform="translate(${s.flipH?64:0} ${s.flipV?64:0}) scale(${s.flipH?-1:1} ${s.flipV?-1:1})">${G[n.type]||G.server}</g>`:G[n.type]||G.server}${badge}</g>`;
    const fs=s.fs||12,tc=col(s.text,'text');let y=h+fs+5;
    if(n.label){const lines=wrap(n.label,Math.max(110,w*1.9),fs,s.bold!==false,s.font);inner+=textBlock(lines,w/2,y,fs,tc,{bold:s.bold!==false,italic:s.italic,u:s.underline,fam:s.font,halo:true});y+=lines.length*fs*1.25;}
    const ml=metaLines(n);if(ml.length)inner+=textBlock(ml,w/2,y+1,fs-1.5,'var(--d-muted)',{mono:true,halo:true});
  }else if(n.kind==='container'){inner+=containerMarkup(n);}
  else if(n.kind==='rackdev'){inner+=rackMarkup(n);}
  else if(n.kind==='iso'){inner+=isoMarkup(n);const fs=s.fs||12,tc=col(s.text,'text');let y=h+fs+4;
    if(n.label){const lines=wrap(n.label,Math.max(110,w*1.4),fs,s.bold!==false,s.font);inner+=textBlock(lines,w/2,y,fs,tc,{bold:s.bold!==false,italic:s.italic,u:s.underline,fam:s.font,halo:true});y+=lines.length*fs*1.25;}
    const ml=metaLines(n);if(ml.length)inner+=textBlock(ml,w/2,y+1,fs-1.5,'var(--d-muted)',{mono:true,halo:true});
    inner+=`<path d="M0 ${w/4}L${w/2} 0L${w} ${w/4}V${h-w/4}L${w/2} ${h}L0 ${h-w/4}Z" style="fill:transparent"/>`;}
  else if(n.kind==='table'){inner+=tableMarkup(n);if(n.label)inner+=textBlock([n.label],0,-7,(s.fs||12)+1,col(s.text,'text'),{anchor:'start',bold:true,halo:true});}
  else if(n.kind==='image'){inner+=`<image href="${esc(n.src)}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`+`<rect width="${w}" height="${h}" style="fill:transparent;stroke:${s.stroke&&s.stroke!=='none'?s.stroke:'transparent'};stroke-width:${s.sw||0}"/>`;
    if(n.label){const fs=s.fs||12;inner+=textBlock(wrap(n.label,Math.max(110,w),fs,true),w/2,h+fs+4,fs,col(s.text,'text'),{bold:true});}}
  inner+=badgeMarkup(n,p)+publicMark(n);if(noteOf(n))inner+=noteMark(n,p,...noteSpot(n),forExport);
  // "Colour by" (a data field such as owner or VLAN): a tinted halo behind the node.
  const cb=colorByOf(n,p);if(cb)inner=`<rect x="-7" y="-7" width="${w+14}" height="${h+14}" rx="10" style="fill:${cb};fill-opacity:.22;stroke:${cb};stroke-width:2.5"/>`+inner;
  // Drill-down link badge: shows which page the node opens.
  if(n.data?.link){const tp=p===pg()||true?doc.pages.find(q=>q.id===n.data.link):null;if(tp)inner+=`<g transform="translate(2 ${h-2})"><circle r="8" style="fill:var(--d-label-bg);stroke:var(--sel);stroke-width:1.4"/><path d="M-3.5-3h4l3 3-3 3h-4z" style="fill:none;stroke:var(--sel);stroke-width:1.4;stroke-linejoin:round"/></g>`;}
  if(!forExport){const tt=[n.label,n.data?.host,n.data?.ip,n.data?.vlan?'VLAN '+n.data.vlan:'',n.data?.owner?'Owner: '+n.data.owner:'',n.data?.link?'→ '+(doc.pages.find(q=>q.id===n.data.link)?.name||''):'',String(n.data?.notes||'').slice(0,240)].filter(Boolean).join('\n');if(tt)inner+=`<title>${esc(tt)}</title>`;}
  if(lock)inner=inner.replace(/pointer-events="(all|stroke)"/g,'');
  if(n.data?.url&&!forExport)inner+=`<g transform="translate(${w-2} ${h-2})"><circle r="7" style="fill:var(--d-label-bg);stroke:var(--d-muted)"/><path d="M-3 1l3-3M-1-3h3v3" style="fill:none;stroke:var(--d-muted);stroke-width:1.4;stroke-linecap:round"/></g>`;
  const cls=forExport?'':` class="nd${lock?' locked':''}" data-nid="${n.id}"${lock||n.kind==='container'?' pointer-events="none"':''}`;
  return`<g${cls} transform="${tf}"${op<1?` opacity="${op}"`:''}>${inner}</g>`;
}

// SVG for one edge: a wide invisible hit path (editor only), an optional halo, the visible line
// (dash, flow animation, line hops), the arrowheads, interface names near each end and the label.
function edgeMarkup(e,p=pg(),forExport=false,z=1,hops=null){
  const g=drawnGeom(e,p),cord=cordLook(e,p,g),k=cord?cord.k:1,cuts=cord&&cord.cuts;const s=Object.assign({},e.style,tipsOf(e,p));const color=s.stroke==='auto'||!s.stroke?'var(--d-edge)':s.stroke;const sw=(s.sw||1.75)*k;
  const sz=7*k+sw*2.2,[szS,szE]=cord?cord.tip.map(t=>Math.min(t,sz)):[sz,sz],edge=z=>Math.max(z<sz?.4:1,sw*.8*z/sz);let pts=g.pts.map(q=>({x:q.x,y:q.y}));
  const endDir=(a,b)=>{const L=Math.hypot(b.x-a.x,b.y-a.y)||1;return{x:(b.x-a.x)/L,y:(b.y-a.y)/L};};
  const n=pts.length;let dEnd=endDir(pts[n-2]||pts[0],pts[n-1]),dStart=endDir(pts[1]||pts[0],pts[0]);
  if(g.segs){const ls=g.segs[g.segs.length-1];dEnd=endDir(bez(...ls,.92),ls[3]);const fs_=g.segs[0];dStart=endDir(bez(...fs_,.08),fs_[0]);}
  const tipE={...pts[n-1]},tipS={...pts[0]};
  let d,line=pts;const hop=cord?Math.min(5*k,g.r??5):5;   // small beside ports, or the arc would cover them
  // Shorten the line at each end by the arrowhead's trim so the head covers the end point.
  const tE=(TRIM[s.end]||0)*szE,tS=(TRIM[s.start]||0)*szS;
  if(g.segs){const segs=g.segs.map(sg=>sg.map(q=>({x:q.x,y:q.y})));const L=segs.length-1;
    segs[L][3]={x:segs[L][3].x-dEnd.x*tE,y:segs[L][3].y-dEnd.y*tE};segs[0][0]={x:segs[0][0].x-dStart.x*tS,y:segs[0][0].y-dStart.y*tS};
    d=`M${r1(segs[0][0].x)} ${r1(segs[0][0].y)}`+segs.map(sg=>`C${r1(sg[1].x)} ${r1(sg[1].y)} ${r1(sg[2].x)} ${r1(sg[2].y)} ${r1(sg[3].x)} ${r1(sg[3].y)}`).join('');if(cuts)line=segs.flatMap((sg,i)=>Array.from({length:i?24:25},(_,j)=>bez(...sg,(i?j+1:j)/24)));}
  else{pts[n-1]={x:pts[n-1].x-dEnd.x*tE,y:pts[n-1].y-dEnd.y*tE};pts[0]={x:pts[0].x-dStart.x*tS,y:pts[0].y-dStart.y*tS};d=hops&&hops.length?hopPath(pts,hops,hop):e.route==='ortho'?roundedPath(pts,g.r??7):roundedPath(pts,0);}
  // The pieces of a cable in front that lie under a shape (edgePart 'under') are drawn in the layer of the other lines, and
  // those over ports it is not plugged into (faint) so that the numbers can still be read.
  let faint='';if(cuts){const way=L=>L.map(q=>!g.segs&&hops&&hops.length?hopPath(q,hops,hop):roundedPath(q,e.route==='ortho'?g.r??7:0)).join(''),{out,within}=splitLine(line,cuts.under);
    if(edgePart==='under')d=way(within);else{const S=out.map(q=>splitLine(q,cuts.thin));d=way(S.flatMap(x=>x.out));faint=way(S.flatMap(x=>x.within));}}
  let dash=dashOf(s.dash);
  // Animated "flow" dashes are an editor effect; exports keep a static dash.
  const flow=(s.flow)&&!forExport;if(flow&&!dash)dash='10 8';
  let m='',first='',place=null,named=false;const whole=m=>`<g${forExport?'':` class="ed" data-eid="${e.id}"${editable(e,p)?'':' pointer-events="none"'}`}${(s.opacity??1)<1?` opacity="${s.opacity}"`:''}>${m}</g>`,drawnAs=m=>{if(!forExport)_look=named?null:lookOf(g,cuts,place);return m;};
  if(edgePart!=='text'&&(d||faint)){
  // Invisible hit path, 16 screen pixels wide at any zoom (non-scaling stroke), so thin lines are easy
  // to click and zooming does not change the markup.
  if(!forExport)m+=`<path d="${d+faint}" style="fill:none;stroke:transparent;stroke-width:16" vector-effect="non-scaling-stroke" pointer-events="stroke"/>`;
  // A cable in front of the devices has a thin edge in the colour of the paper, so that cords side by side stay apart.
  if(cord&&d&&edgePart!=='under')m+=`<path d="${d}" style="fill:none;stroke:var(--d-label-bg);stroke-opacity:.85;stroke-width:${r1(sw+.7*k)}" pointer-events="none"/>`;
  if(s.halo)m+=`<path d="${d+faint}" style="fill:none;stroke:${color};stroke-opacity:.18;stroke-width:${r1(sw+7*k)};stroke-linecap:round;stroke-linejoin:round" pointer-events="none"/>`;
  if(faint)m+=`<path d="${faint}" style="fill:none;stroke:${color};stroke-width:${r1(sw*.6*10)/10};stroke-opacity:.38;stroke-linejoin:round" pointer-events="none"/>`;
  if(d)m+=`<path d="${d}"${flow?' class="flow"':''} style="fill:none;stroke:${color};stroke-width:${sw};${dash?`stroke-dasharray:${dash};`:''}stroke-linecap:round;stroke-linejoin:round" pointer-events="none"/>`;
  if(edgePart==='under')return drawnAs(whole(m));
  m+=arrowHead(s.end,tipE,dEnd,szE,color,edge(szE))+arrowHead(s.start,tipS,dStart,szS,color,edge(szS));
  if(cord)for(const q of cord.plugs)m+=`<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(q.r)}" style="fill:${color};stroke:none" pointer-events="none"/>`;
  }if(edgePart==='under')return'';if(edgePart==='both'){first=whole(m);m='';}if(edgePart!=='line'){
  if(cord)for(const q of cord.nums)m+=`<text x="${r1(q.x)}" y="${r1(q.y)}" text-anchor="middle" style="font:500 ${r1(q.fs)}px var(--f-mono);fill:var(--d-muted);paint-order:stroke;stroke:var(--d-label-bg);stroke-width:${r1(q.fs*.4)}px;stroke-linejoin:round" pointer-events="none">${esc(q.t)}</text>`;
  const lines=[];if(e.label)lines.push(...String(e.label).split('\n'));const proto=e.data?.proto;const att=e.data?.attack;
  // Interface label placed a short way along the edge from one end (for example Gi1/0/1).
  const ifl=(txt,fromEnd)=>{if(txt)named=true;const q=nameSpot(txt,e,p,g.pts,fromEnd,sw);return q?textBlock([txt],q.x,q.y+3.5,10,'var(--d-muted)',{mono:true,halo:true}):'';};
  m+=ifl(e.data?.sport,false)+ifl(e.data?.tport,true);
  let noteAt=null;
  // Edge label: text lines, protocol and ATT&CK ids in a pill at labelPos (fraction of the length), or where labelSpot
  // puts it.
  if(lines.length||proto||att){const spot=place=labelSpot(e,p,g);if(spot.flag){m+=flagMarkup([...lines,proto,att].filter(Boolean).join(' · '),spot,color,col(s.text,'text'));}else{const at=spot.k?{x:0,y:0}:spot;const fs=s.fs||11;const tc=col(s.text,'text');if(spot.lead)m+=leadMarkup(spot,color);if(spot.k)m+=`<g transform="translate(${r1(spot.x)} ${r1(spot.y)}) scale(${spot.k})">`;
    const all=[...lines.map(t=>({t,mono:false})),...(proto?[{t:proto,mono:true}]:[]),...(att?[{t:att,mono:true,red:true}]:[])];
    const tw=Math.max(...all.map(l=>l.mono?l.t.length*(fs-1)*.6:measure(l.t,fs,true)))+12,th=all.length*fs*1.25+6;
    const own=forExport?'':' class="elb"';m+=`<rect${own} x="${r1(at.x-tw/2)}" y="${r1(at.y-th/2)}" width="${r1(tw)}" height="${r1(th)}" rx="4" style="fill:var(--d-label-bg);fill-opacity:.94;stroke:${color};stroke-opacity:.25"/>`;
    noteAt=spot.k?[spot.x+(tw/2-5)*spot.k,spot.y-th/2*spot.k-7]:[at.x+tw/2-5,at.y-th/2-7];let y=at.y-th/2+3+fs*.95;for(const l of all){if(String(l.t).trim())m+=`<text${own} x="${r1(at.x)}" y="${r1(y)}" text-anchor="middle" style="font:${l.mono?'400':'600'} ${l.mono?fs-1:fs}px ${l.mono?'var(--f-mono)':'var(--f-ui)'};fill:${l.red?'#dc4a4a':l.mono?'var(--d-muted)':tc}">${esc(l.t)}</text>`;y+=fs*1.25;}if(spot.k)m+='</g>';}}
  if(noteOf(e)){if(!noteAt){const at=pointAt(g.pts,e.labelPos??.5);noteAt=[at.x-6,at.y-6];}m+=noteMark(e,p,...noteAt,forExport);if(!forExport)m+=`<title>${esc('Note: '+noteOf(e).slice(0,600))}</title>`;}
  if(first){_both={line:first,text:m&&whole(m)};return drawnAs(_both.all=first+_both.text);}if(!m)return'';}
  return drawnAs(whole(m));
}

/* cables plugged into a faceplate */
// What they need, filled in by yc_cords.js: which cables lie in front of the devices, whether such a cable has a way of its
// own that must not be led around the devices, how it looks, where its label goes (cordSpot: the box of it, when that has been worked out),
// and the names of devices under these cables, as [id, markup].
function inFront(e,p){return false;}
function ownWay(e,p){return false;}
function cordLook(e,p,g){return null;}
// Does a part of it lie under a shape that is neither a faceplate nor a rack device?
function sunkWay(e,p){return false;}
function labelSpot(e,p,g){return pointAt(g.pts,e.labelPos??.5);}
function cordSpot(e,p){return null;}
function frontNames(p,cables,forExport){return[];}
// They are drawn in two goes, all lines and then everything written on them, so that no cable crosses out the label of
// another. edgePart tells edgeMarkup which part is wanted ('' = the whole cable, 'under' = what a shape covers, 'both' = the line and
// what is written on it, each on its own in _both: they need the same preparation).
let edgePart='',_both=null;
// _look: what the last connector was drawn from, for keptItems() in e_app.js, or null when it has to be drawn again in any case, because the names
// at its ends make room for other cables. at: all places on the page (x, y, x, y, …), rest: whatever else its way, the pieces that are drawn
// in another way and the place of its label say. Numbers of its own, so that nothing can change them later.
let _look=null;
function lookOf(g,cuts,spot){const at=[],rest=[g.r==null?'':Math.round(g.r*1e4),g.pts.length,g.segs?g.segs.length:''],put=q=>{at.push(q.x,q.y);},box=b=>{at.push(b.x1,b.y1,b.x2,b.y2);};g.pts.forEach(put);if(g.segs)for(const s of g.segs)s.forEach(put);
  if(cuts){rest.push('cut',cuts.thin.length,cuts.under.length);cuts.thin.forEach(box);cuts.under.forEach(box);}
  if(spot){put(spot);rest.push('label',spot.k,spot.lw);if(spot.lead){rest.push(spot.lead.length);spot.lead.forEach(put);}if(spot.flag){rest.push(spot.flag.s,spot.flag.fs);put(spot.flag);}}return{at,rest:rest.join(),label:!!spot};}
function frontItem(e,part,p,forExport,z,hops){edgePart=part;_look=null;try{return[part==='line'?e.id:e.id+' '+part,itemMarkup(e,p,forExport,z,hops),_look];}finally{edgePart='';}}
// The line and the text of a cable in front. Should a wrapper of edgeMarkup have changed what they make together, or one of them have
// failed, each is made on its own.
function frontPair(e,p,forExport,z,hops){edgePart='both';_both=_look=null;let m,b,l;try{m=itemMarkup(e,p,forExport,z,hops);b=_both;l=_look;}finally{edgePart='';_both=null;}
  return b&&m===b.all?[[e.id,b.line,l],[e.id+' text',b.text,l]]:[frontItem(e,'line',p,forExport,z,hops),frontItem(e,'text',p,forExport,z,null)];}

/* full scene markup for a page (used for canvas, export, thumbnails) */
// Render a page as three markup layers the canvas stacks: containers, edges, other nodes (hidden
// layers skipped). With line hops on, each edge hops over the edges rendered before it. Cables plugged into a faceplate
// come last, on top of the nodes.
function sceneParts(p,forExport,z=1){const s=sceneItems(p,forExport,z),j=a=>a.map(x=>x[1]).join('');return{cont:j(s.cont),edges:j(s.edges),nodes:j(s.nodes)+j(s.front)};}
// Markup of one item. If drawing it fails, a crossed box stands in for a shape and nothing for a connector: one
// odd value must never leave the whole canvas empty, least of all after a reload.
const _undrawn=new Set();
function itemMarkup(o,p,forExport,z,hops){const node=!!o.kind;try{return node?nodeMarkup(o,p,forExport):edgeMarkup(o,p,forExport,z,hops);}
  catch(err){_look=null;if(!_undrawn.has(o.id)){_undrawn.add(o.id);console.warn('An item could not be drawn',o.id,err);}if(!node)return'';const w=+o.w||80,h=+o.h||40;
    return`<g${forExport?'':` class="nd" data-nid="${esc(o.id)}"`} transform="translate(${+o.x||0} ${+o.y||0})"><path d="M0 0H${w}V${h}H0ZM0 0L${w} ${h}M${w} 0L0 ${h}" style="fill:var(--d-label-bg);stroke:var(--danger);stroke-dasharray:4 3"/></g>`;}}
// The same layers as lists of [id, markup], which lets the editor replace only what changed.
// Where the interface name of one end goes: a little way along the cable. When several named cables leave the same
// spot, each name goes to where its own cable parts from the others, or, when that is far away, they stand one after the
// other on the way they share.
// What several items ask for is worked out once per drawing: the way of each cable, and the cable ends at each shape. Looking
// through all cables for every shape made pages with many marked shapes slow.
let _ends={p:null};   // for one drawing of page p
function endsAt(id,p){if(_ends.p!==p){const by=new Map();for(const e of p.edges)for(const k of['s','t']){const id=e[k]&&e[k].id;if(!id)continue;if(!by.has(id))by.set(id,[]);by.get(id).push([e,k]);}_ends={p,by,at:new Map(),geo:new Map()};}return _ends.by.get(id)||[];}
function drawnGeom(e,p){if(_ends.p!==p)return edgeGeom(e,p);let g=_ends.geo.get(e.id);if(!g)_ends.geo.set(e.id,g=edgeGeom(e,p));return g;}
// What is written on a cable: its own data, and what the interface model, tags and ports add (n_iface.js, q_tags.js,
// wp_ports.js extend this).
function shownData(e,p){return e.data||{};}
const endKey=q=>Math.round(q.x)+' '+Math.round(q.y);
function namedEnds(id,p){const L=endsAt(id,p);if(_ends.at.has(id))return _ends.at.get(id);const out=[];if(L.length<=400)for(const[e,k]of L){const txt=visible(e,p)&&shownData(e,p)[k==='s'?'sport':'tport'];if(!txt)continue;const g=drawnGeom(e,p).pts;if(g.length>1)out.push({id:e.id,txt,P:k==='s'?g:[...g].reverse()});}_ends.at.set(id,out);return out;}
// How far two cables with the same start run together.
function together(P,Q){let sum=0;for(let i=1;i<P.length&&i<Q.length;i++){const a=P[i-1],px=P[i].x-a.x,py=P[i].y-a.y,qx=Q[i].x-a.x,qy=Q[i].y-a.y,p=Math.hypot(px,py),q=Math.hypot(qx,qy);if(px*qx+py*qy<.999*p*q)break;sum+=Math.min(p,q);if(Math.abs(p-q)>.5)break;}return sum;}
function namePos(e,p,P,L,node,txt,w){const near=Math.min(.45*L,22);if(!node)return near;const k=endKey(P[0]),all=namedEnds(node,p).filter(m=>endKey(m.P[0])===k),same=all.find(m=>m.txt===txt);if(same&&same.id!==e.id)return null;   // one interface, several cables: named once
  const mates=all.filter(m=>m.txt!==txt),far=Math.min(.6*L,160);if(!mates.length||mates.length>60)return near;
  for(let d=Math.max(near,...mates.map(m=>together(P,m.P)));d<=far;d+=6){const q=pointAt(P,d/L),gap=Math.abs(q.dx)>.5?14+w:14;if(mates.every(m=>{for(let i=1;i<m.P.length;i++)if(segDist(q,m.P[i-1],m.P[i])<gap)return false;return true;}))return d;}
  return Math.min(far,near+(Math.abs(pointAt(P,near/L).dx)>.5?w+7:13)*Math.max(0,[...new Set(all.map(m=>m.txt))].indexOf(txt)));}
// The middle of an interface name: beside its cable, however long the name and wide the line.
function nameSpot(txt,e,p,pts,fromEnd,sw=1.75){if(!txt)return null;const P=fromEnd?[...pts].reverse():pts,L=polyLen(P);if(L<40)return null;const w=measure(txt,10,false,'mono'),at=namePos(e,p,P,L,(fromEnd?e.t:e.s).id,txt,w);if(at==null)return null;const q=pointAt(P,at/L),nx=-q.dy,ny=q.dx,s=ny<0||(Math.abs(ny)<.01&&nx<0)?-1:1,off=(5+Math.abs(ny)*5+Math.abs(nx)*w/2+Math.max(0,sw-2)/2)*s;return{x:q.x+nx*off,y:q.y+ny*off,w,h:12};}
// kept: what is on the canvas already and has at most moved (keptItems in e_app.js), instead of its markup.
function sceneItems(p,forExport,z=1,kept=null){_cbCache.k='';_ends.p=null;
  const cont=[],other=[];for(const n of p.nodes){if(!visible(n,p))continue;(n.kind==='container'?cont:other).push(n);}
  const prev=p.settings.jumps?[]:null,back=[],top=[],text=[],crossed=e=>{if(prev&&e.route!=='curved'){const g=edgeGeom(e,p);for(let i=0;i<g.pts.length-1;i++)prev.push([g.pts[i],g.pts[i+1]]);}};for(const e of p.edges)if(visible(e,p))(inFront(e,p)?top:back).push(e);
  endsAt('',p);const edges=back.map(e=>{const k=kept&&kept.line(e);if(k)return k;_look=null;const it=[e.id,itemMarkup(e,p,forExport,z,prev),_look];if(it[1])crossed(e);return it;}),front=top.map(e=>{const[a,b]=kept&&kept.cord(e)||frontPair(e,p,forExport,z,prev);text.push(b);if(a[1])crossed(e);return a;});
  for(const e of top)if(sunkWay(e,p))edges.push(kept&&kept.under(e)||frontItem(e,'under',p,forExport,z,null));front.push(...frontNames(p,top,forExport),...text);
  const shapes=L=>L.map(n=>kept&&kept.shape(n)||[n.id,itemMarkup(n,p,forExport)]),out={cont:shapes(cont),edges,front,nodes:shapes(other)};_ends.p=null;return out;
}
// Bounding box including labels drawn outside the node (under icons), used for fit-to-view and
// layout.
function labelBox(n){const b=bareBox(n),d=detailsBox(n);return d?unionBox([b,d]):b;}
function bareBox(n){const b=nodeBox(n);let extra=0;if(['icon','iso','image'].includes(n.kind)||n.type==='actor'){extra=(n.label?((wrap(n.label,Math.max(110,n.w*1.9),n.style.fs||12,true).length)*(n.style.fs||12)*1.25+8):0)+metaLines(n).length*13;}
  const tw=n.kind==='icon'?Math.max(110,n.w*1.9):n.w;return{x:Math.min(b.x,b.x+b.w/2-tw/2),y:b.y-((n.data?.stride&&Object.values(n.data.stride).some(Boolean))||n.data?.attack?18:0),w:Math.max(b.w,tw),h:b.h+extra+((n.data?.stride&&Object.values(n.data.stride).some(Boolean))||n.data?.attack?18:0)};}
const boxOf=P=>{let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;for(const q of P){x=Math.min(x,q.x);y=Math.min(y,q.y);X=Math.max(X,q.x);Y=Math.max(Y,q.y);}return{x,y,w:X-x,h:Y-y};};
// What stands outside the outline of a shape, as boxes on the page: its name with the details below it, the row of STRIDE letters
// and techniques, and its tags.
function outerBoxes(n,p){const out=[],add=(x,y,w,h)=>out.push(boxOf([[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>local2world(n,a,b)))),name=nameBox(n.rot?Object.assign({},n,{rot:0}):n),row=badgeRow(n,p),tags=chipRow(n,p).w;
  if(name)add(name.x-n.x,name.y-n.y,name.w,name.h);if(row)add(row.x,-17,row.w,14);if(tags){const y=n.kind==='container'?zoneChipsY(n):0;add(n.w-tags-(y?8:0),y-21,tags,15);}return out;}
// The label of a connector as a box on the page, or null.
function labelPlace(e,p){const at=e.label&&cordSpot(e,p);if(at)return at;const z=cableLabel(e,p);if(!z)return null;const s=labelSpot(e,p,drawnGeom(e,p));if(s.at)return s.at;const k=s.k||1;return{x:s.x-z.w*k/2,y:s.y-z.h*k/2,w:z.w*k,h:z.h*k};}
// How far the name, the marks and the label of an item can stand outside of its outline at most. Mostly far less.
function reachOf(o,p){const d=o.data||{},s=o.style||{},len=(...L)=>L.reduce((a,x)=>a+String(x||'').length,0);if(!o.kind)return 200+9*Math.max(1,(s.fs||11)/13)*len(o.label,d.proto,d.attack,d.sport,d.tport)+(d.vlan||d.sif||d.tif||p.settings.vlanLines||(o.tags||[]).length?500:0);
  return 80+Math.max(13,s.fs||0)*.7*(len(o.label,d.attack,s.tag)+(d.stride?18:0)+(detailsOn(o)?len(d.host,d.ip,d.os,d.vlan)+12:0)+(TG().some(g=>g.chips)?60:0));}
// { box: the outlines and lines of a page, near: the items whose names, marks and labels can reach beyond it, as [item, its own box] }, or
// null when nothing is drawn. All others stand too far inside. This is asked for often, and what is written on an item takes time to work out.
function pageEdge(p){const L=[];for(const o of[...p.nodes,...p.edges])if(visible(o,p)&&!tagHidden(o,p))L.push([o,o.kind?labelBox(o):boxOf(drawnGeom(o,p).pts)]);const B=unionBox(L.map(x=>x[1]));if(!B)return null;
  return{box:B,near:L.filter(([o,b])=>{const r=reachOf(o,p);return b.x-r<B.x||b.y-r<B.y||b.x+b.w+r>B.x+B.w||b.y+b.h+r>B.y+B.h;})};}
// What a page takes up on the canvas, for the view and the overview map. Pictures are measured as well (pictureBox).
function pageBounds(p,E){const own=_ends.p!==p;endsAt('',p);try{E=E||pageEdge(p);if(!E)return null;const out=[E.box];
    // An item that cannot be drawn (itemMarkup) has no marks either.
    for(const x of E.near)try{const o=x[0];if(o.kind)out.push(...(x[2]=outerBoxes(o,p)));else{x[2]=labelPlace(o,p);out.push(x[2]||E.box);}}catch(_){}
    return unionBox(out);}finally{if(own)_ends.p=null;}}
// Where there is ink: one box on the page for each piece of markup, measured by the browser, or null for a piece that draws nothing.
// Whatever stands outside of its shape is in it (names, badges, tags, notes, labels), so that no picture cuts anything off.
function inkBoxes(parts){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('aria-hidden','true');s.style.cssText='position:absolute;left:0;top:0;width:1px;height:1px;overflow:hidden;visibility:hidden';
  // A photo counts with its frame. Without its data it is not decoded once more.
  s.innerHTML=parts.map(m=>`<g>${m.replace(/ href="data:[^"]*"/g,'')}</g>`).join('');document.body.appendChild(s);
  try{return[...s.children].map(g=>{const b=g.getBBox();return b.width||b.height?{x:b.x,y:b.y,w:b.width,h:b.height}:null;});}finally{s.remove();}}

// How far the ink of an item can reach, as a box on the page, or null when that is not known closely. b: its outline or its way, written:
// what pageBounds() found out about it. Known for what a page with many cables is full of: devices in a rack, and connectors. The marks of
// a device (criticality, link, colour) stand out less than 9 px, and the browser may need a little more room for a text than measure().
// Some widths are only counted by the number of letters (protocol, techniques, tags): too little for Chinese, Japanese and other wide
// letters, so an item with such a text is always measured.
const WIDE_TEXT=/[^\x20-\u024f\u2010-\u2026]/;
function inkReach(o,b,written,p){const L=[],add=(b,m,n=m)=>L.push({x:b.x-m,y:b.y-n,w:b.w+2*m,h:b.h+2*n});
  if(o.kind){if(o.kind!=='rackdev'||o.rot||o.w<160||o.h<14||WIDE_TEXT.test([o.data&&o.data.attack,...chipRow(o,p).show.map(c=>c.txt)].join('')))return null;const N=rackName(o);add(nodeBox(o),9);if(N)add({x:o.x+N.box.x,y:o.y+N.box.y,w:N.box.w,h:N.box.h},N.box.h/2+N.box.w*.05);for(const q of written)add(q,6);return unionBox(L);}
  // A line: its tips, plugs and the numbers beside its sockets, a name at each end, and how far a curve bulges out between two of its points.
  const g=drawnGeom(o,p),s=o.style||{},sw=Math.max(+s.sw||1.75,p.settings.speedWidth?7:0)+1.5,d=shownData(o,p);if(WIDE_TEXT.test([d.proto,d.attack].join('')))return null;let m=11+sw*2.7;
  for(const k of['s','t']){const f=socketAt(o,k,p);if(f&&f.n&&f.n.kind!=='rackdev')m=Math.max(m,f.q.h+20);}
  if(d.sport||d.tport)m=Math.max(m,18+sw+1.05*Math.max(...[d.sport,d.tport].map(t=>t?measure(t,10,false,'mono'):0)));
  if(g.segs)m+=Math.max(...g.segs.map(([a,b,c,e])=>{const D=Math.max(Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y),Math.hypot(b.x-2*c.x+e.x,b.y-2*c.y+e.y));return Math.min(D*.05,3+D*.003);}));
  // Its text stands 6 px inside of the label, but a flag is nothing but text. The mark of a note hangs over the corner.
  add(b,m);if(written){const q=labelSpot(o,p,g),n=noteOf(o)?13:q.flag?5:1;add(written,n+Math.max(0,written.w*.05-5),n+(s.fs||11)*.3);if(q.lead)add(boxOf(q.lead),1);}
  return unionBox(L);}
// The box of a picture: what the page takes up, and all ink outside of that. all: [id, markup] of everything on the page. Only the browser
// knows where ink is, but to ask it for every socket and number in a rack takes longer than to draw them. So it is asked for what can
// decide about the size: whatever may reach the edge. pad: the margin that comes to it.
function pictureBox(p,all,pad){const E=pageEdge(p);if(!E)return null;const B=pageBounds(p,E),X=B.x+B.w,Y=B.y+B.h,near=new Set(),most=new Set(),of=(x,S)=>S.has(x[0].split(' ')[0]);
  const own=_ends.p!==p;for(const[o,b,written]of E.near){near.add(o.id);let r=null;if(written!==undefined)try{r=inkReach(o,b,written,p);}catch(_){}if(!r||!(r.x>B.x+.01&&r.y>B.y+.01&&r.x+r.w<X-.01&&r.y+r.h<Y-.01))most.add(o.id);}if(own)_ends.p=null;
  // The numbers of the units in a rack are one column inside its frame: the first and the last of them say as much as all.
  const units=/(<text [^>]*;opacity:\.7">\d+<\/text>)(?:<text [^>]*;opacity:\.7">\d+<\/text>)+(?=<text [^>]*;opacity:\.7">1<\/text>)/g,ink=L=>L.length?inkBoxes([L.map(x=>x[1]).join('').replace(units,'$1')])[0]:null,L=all.filter(x=>of(x,near)),l=L.filter(x=>of(x,most));let C=ink(l),b=unionBox([B,C].filter(Boolean));
  // The browser gives a box as its corner and its size, both rounded, and the size of a picture is a whole number. Where a hair decides about
  // that number, the corner has to be that of everything, not only of what was measured.
  const hair=(x,w)=>{const v=b[w]+pad*2;return Math.abs(v-Math.round(v))<1e-3&&C&&C[x]>B[x]+.01&&C[x]+C[w]>B[x]+B[w]-.01;};
  if(l.length<L.length&&(hair('x','w')||hair('y','h'))){C=ink(L);b=unionBox([B,C].filter(Boolean));}return b;}

/* line jumps, tables, colour-by */
// Intersection of segments ab and cd, or null: used to find where edges cross for line hops.
function segX(a,b,c,d){const r={x:b.x-a.x,y:b.y-a.y},q={x:d.x-c.x,y:d.y-c.y};const den=r.x*q.y-r.y*q.x;if(Math.abs(den)<1e-9)return null;const t=((c.x-a.x)*q.y-(c.y-a.y)*q.x)/den,u=((c.x-a.x)*r.y-(c.y-a.y)*r.x)/den;return t>0&&t<1&&u>0.001&&u<0.999?t:null;}
// Path through pts that jumps over each crossing point in hops with a small semicircle.
function hopPath(pts,hops,r){let d='M'+r1(pts[0].x)+' '+r1(pts[0].y);
  for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1];const L=Math.hypot(b.x-a.x,b.y-a.y);if(L<1){continue;}const k=r/L;
    const ts=hops.map(s=>segX(a,b,s[0],s[1])).filter(t=>t!=null&&t>k*1.2&&t<1-k*1.2).sort((x,y)=>x-y);let last=-1;
    for(const t of ts){if(t-last<k*2.2)continue;last=t;const p1={x:a.x+(b.x-a.x)*(t-k),y:a.y+(b.y-a.y)*(t-k)},p2={x:a.x+(b.x-a.x)*(t+k),y:a.y+(b.y-a.y)*(t+k)};
      const sweep=(b.x-a.x)>=0?1:0;d+=`L${r1(p1.x)} ${r1(p1.y)}A${r} ${r} 0 0 ${(Math.abs(b.x-a.x)<.5?(b.y>a.y?0:1):sweep)} ${r1(p2.x)} ${r1(p2.y)}`;}
    d+=`L${r1(b.x)} ${r1(b.y)}`;}return d;}
// Table node: background, optional zebra rows and header row, grid lines, then the wrapped cell
// text (header cells bold). Rows share one height; text with more lines than fit ends in "…".
function tableMarkup(n){const s=n.style,cells=n.cells&&n.cells.length?n.cells:[['']];const R=cells.length,Cn=Math.max(1,...cells.map(r=>r.length));const w=n.w,h=n.h,rh=h/R,cw=w/Cn;
  const stc=s.stroke==='none'?'none':col(s.stroke,'stroke'),fill=s.fill==='none'?'none':col(s.fill,'fill'),hc=s.header||'#3b74e0',fs=s.fs||12,tc=col(s.text,'text');
  let m=`<rect width="${w}" height="${h}" rx="3" style="fill:${fill};stroke:none"/>`;
  if(s.zebra)for(let r=(s.headerRow!==false?2:1);r<R;r+=2)m+=`<rect y="${r1(r*rh)}" width="${w}" height="${r1(rh)}" style="fill:${hc};fill-opacity:.07"/>`;
  if(s.headerRow!==false)m+=`<path d="M0 3a3 3 0 0 1 3-3H${w-3}a3 3 0 0 1 3 3V${r1(rh)}H0Z" style="fill:${hc};fill-opacity:.9"/>`;
  let gd='';for(let r=1;r<R;r++)gd+=`M0 ${r1(r*rh)}H${w}`;for(let c=1;c<Cn;c++)gd+=`M${r1(c*cw)} 0V${h}`;
  m+=`<path d="${gd}" style="fill:none;stroke:${stc};stroke-width:.8;stroke-opacity:.55"/><rect width="${w}" height="${h}" rx="3" style="fill:none;stroke:${stc};stroke-width:1.2"/>`;
  const maxL=Math.max(1,Math.floor((rh-4)/(fs*1.25)));
  for(let r=0;r<R;r++)for(let c=0;c<Cn;c++){const txt=(cells[r]&&cells[r][c])||'';if(!txt)continue;const hdr=r===0&&s.headerRow!==false;let lines=wrap(txt,cw-12,fs,hdr,s.font);if(lines.length>maxL){lines=lines.slice(0,maxL);lines[maxL-1]=lines[maxL-1].replace(/.?$/,'…');}
    const ty=r*rh+(rh-lines.length*fs*1.25)/2+fs*.95;const al=s.align||'left';const tx=al==='center'?c*cw+cw/2:al==='right'?(c+1)*cw-6:c*cw+6;
    m+=textBlock(lines,tx,ty,fs,hdr?'#fff':tc,{anchor:al==='center'?'middle':al==='right'?'end':'start',bold:hdr,fam:s.font});}
  return m;}
// Palette for "colour by" values that have no colour of their own.
const CB_PAL=['#3b74e0','#e0742e','#23a06f','#b14ea0','#cf8d17','#1f97ab','#8162e0','#dc4a4a','#64748b','#0f766e','#a16207','#be185d'];
// The value a node is coloured by (layer, criticality, VLAN, owner, OS or exposure), or null for nodes that
// never take part (containers, tables, text, notes, step markers).
function colorByKey(n,p){const by=p.settings.colorBy;if(!by||n.kind==='container'||(n.kind==='shape'&&['text','note','step'].includes(n.type))||n.kind==='table')return null;
  if(by==='layer')return layerOf(n,p).name;const v=by==='crit'?n.data?.crit:by==='vlan'?n.data?.vlan:by==='owner'?n.data?.owner:by==='os'?n.data?.os:by==='expose'?n.data?.expose:null;return v?String(v):null;}
// What can be reached from the internet stands out, the rest is calm.
const EXPOSE_COL={public:'#dc4a4a',local:'#3b74e0',internal:'#64748b'};
// Value -> colour for the page's colour-by field: criticality and exposure have fixed colours; any other field sorts its
// distinct values and assigns CB_PAL colours in that order (cycling if there are more values).
function colorByMap(p){const by=p.settings.colorBy;if(!by)return{};if(by==='crit')return Object.assign({},CRIT);if(by==='expose')return Object.assign({},EXPOSE_COL);const vals=[...new Set(p.nodes.map(n=>colorByKey(n,p)).filter(Boolean))].sort();const m={};vals.forEach((v,i)=>m[v]=CB_PAL[i%CB_PAL.length]);return m;}
// Memo for colorByMap, keyed by page, field and node count; cleared at the start of each render
// pass so edits to the values are picked up.
let _cbCache={p:null,k:'',m:{}};
function colorByOf(n,p){if(!p.settings.colorBy)return null;const k=colorByKey(n,p);if(!k)return null;const sig=p.id+p.settings.colorBy+p.nodes.length;if(_cbCache.k!==sig||_cbCache.p!==p){_cbCache={p,k:sig,m:colorByMap(p)};}return _cbCache.m[k]||null;}

