/*
 * zs_sanitize.js — import sanitiser: every opened document and every pasted fragment is cleaned
 * before it reaches the renderer (threat model in the description just below)
 *
 * Security-relevant module. Rendering builds SVG / HTML strings, and labels and data values are
 * escaped with esc() when drawn, but style values are written into style attributes as they are.
 * So the rule here is: anything that ends up in markup without escaping must match a whitelist.
 * Values that fail are dropped (or replaced with a safe default) and the user is told how many.
 */
/* ============================== IMPORT SANITISER ==============================
   A diagram file is untrusted input. Style values are written into SVG attributes, so a crafted file could
   break out of an attribute and add an event handler. Every document and pasted fragment is cleaned here
   before it reaches the renderer: style values must be plain CSS tokens, numbers must be numbers, ids must
   be simple tokens (references are remapped), images must be data:image URLs. Labels and data stay as text
   (they are escaped when drawn). */
// Allowed style value: letters, digits, spaces and # ( ) . , % + - / : only, so no quotes, angle
// brackets, semicolons or braces can close the attribute or start a new declaration; BAD_CSS also
// rejects url(), expression(), javascript:, @import and behavior even within those characters.
const SAFE_CSS=/^[\w\s#().,%+\-\/:]*$/,BAD_CSS=/url\s*\(|expression|javascript|@import|behavior/i;
// Allowed colour: hex, a CSS variable, rgb(a), hsl(a) or a colour keyword.
const SAFE_COLOR=/^(#[0-9a-f]{3,8}|var\(--[\w-]+\)|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|[a-z]{3,24})$/i;
// Ids (nodes, edges, pages, layers, tags…) and port names: short word-character tokens, so an id can
// be used in attributes and CSS selectors without escaping.
const SAFE_ID=/^[\w.\-]{1,80}$/,SAFE_PORT=/^(if:[\w.\-]{1,80}|[\w\-]{1,24})$/;
// Style keys that hold display text (a zone's tag, chart values, port prefixes…): any text up to
// 4000 characters, minus the characters that could break out of markup.
const FREE_STYLE=new Set(['tag','values','pfx','sfpPfx','legend']);
// Style keys that must be numbers (numeric strings are accepted).
const NUM_STYLE=new Set(['sw','fs','rx','opacity','u','rows','ports','sfp','lw','fillOp','units','top','left','width','height','size','r','gap','labelPos']);
const KINDS=new Set(['shape','icon','container','rackdev','iso','image','table','chart']);
// Images must be base64 data URIs of an image type. Anything else, including remote URLs, is
// removed, so an opened file can never make the app fetch something.
const SAFE_IMG=/^data:image\/(png|jpe?g|gif|webp|svg\+xml|bmp|x-icon|avif);base64,[A-Za-z0-9+\/=\s]+$/i;
const num=(v,d=0)=>{const x=typeof v==='string'&&v.trim()!==''?+v:v;return typeof x==='number'&&Number.isFinite(x)?x:d;};
const freeText=v=>String(v).slice(0,4000).replace(/[<>"'`]/g,'');
// Clean one style value by key: numbers must be finite; numeric keys must parse as numbers; free-text
// keys are stripped of markup characters; any other string must pass SAFE_CSS and not BAD_CSS (and be
// at most 400 characters). Arrays and nested objects are cleaned recursively (at most four levels,
// 2000 array items, word-character keys only).
function cleanVal(k,v,depth=0){if(v==null||typeof v==='boolean')return v;if(depth>4)return undefined;
  if(typeof v==='number')return Number.isFinite(v)?v:undefined;
  if(NUM_STYLE.has(k)){if(typeof v==='string'&&/^\s*-?\d+(\.\d+)?\s*$/.test(v))return v;const x=num(v,NaN);return Number.isFinite(x)?x:undefined;}
  if(typeof v==='string'){if(FREE_STYLE.has(k))return freeText(v);if(v.length>400)return undefined;return SAFE_CSS.test(v)&&!BAD_CSS.test(v)?v:undefined;}
  if(Array.isArray(v))return v.slice(0,2000).map(x=>cleanVal(FREE_STYLE.has(k)?k:'',x,depth+1)).filter(x=>x!==undefined);
  if(typeof v==='object'){const o={};for(const[kk,vv]of Object.entries(v)){if(!/^[\w-]{1,40}$/.test(kk))continue;const c=cleanVal(kk,vv,depth+1);if(c!==undefined)o[kk]=c;}return o;}return undefined;}
function cleanStyle(s){const o={};if(!s||typeof s!=='object')return o;for(const[k,v]of Object.entries(s)){if(!/^[\w-]{1,40}$/.test(k))continue;const c=cleanVal(k,v);if(c!==undefined)o[k]=c;}return o;}
const plainObj=o=>o&&typeof o==='object'&&!Array.isArray(o);
// Clean the nodes and edges of a page or fragment. Ids that are not SAFE_ID are replaced and every
// reference to them is remapped (map). Nodes: known kind, safe type, numeric geometry, clean style,
// text label, safe layer / group / tag ids, image src, table cells (200 × 60 max), interfaces and
// port labels. Edges: ends that are a node reference with a safe port, or a free point; numeric
// waypoints; a simple route name; clean style. Drill-down links must be safe ids.
function cleanItems(nodes,edges,map,layerIds){let fixed=0;const fixId=id=>{if(typeof id==='string'&&SAFE_ID.test(id))return id;fixed++;if(!map.has(id))map.set(id,uid());return map.get(id);};
  nodes=(Array.isArray(nodes)?nodes:[]).filter(plainObj);edges=(Array.isArray(edges)?edges:[]).filter(plainObj);
  for(const n of nodes){n.id=fixId(n.id);if(!KINDS.has(n.kind)){n.kind='shape';fixed++;}if(typeof n.type!=='string'||!/^[\w.\-]{1,60}$/.test(n.type)){n.type=n.kind==='shape'?'rect':String(n.type||'').replace(/[^\w.\-]/g,'').slice(0,60)||'rect';fixed++;}
    for(const k of['x','y'])n[k]=num(n[k]);n.w=Math.max(1,num(n.w,80));n.h=Math.max(1,num(n.h,40));n.rot=num(n.rot);
    const before=JSON.stringify(n.style||{});n.style=cleanStyle(n.style);if(JSON.stringify(n.style)!==before)fixed++;
    if(n.label!=null&&typeof n.label!=='string')n.label=String(n.label);if(!plainObj(n.data))n.data={};
    if(n.layer!=null&&!SAFE_ID.test(String(n.layer))){n.layer=layerIds[0];fixed++;}if(n.group!=null&&!SAFE_ID.test(String(n.group))){delete n.group;fixed++;}
    if(n.tags!=null){const t=(Array.isArray(n.tags)?n.tags:[]).map(String).filter(x=>SAFE_ID.test(x));if(t.length!==(n.tags.length||0))fixed++;n.tags=t;if(!t.length)delete n.tags;}
    if(n.src!=null&&!(typeof n.src==='string'&&SAFE_IMG.test(n.src))){delete n.src;fixed++;}
    if(n.cells!=null){n.cells=Array.isArray(n.cells)&&n.cells.length?n.cells.slice(0,200).map(r=>(Array.isArray(r)?r:[r]).slice(0,60).map(c=>c==null?'':String(c))):[['']];}
    if(n.ifaces!=null){n.ifaces=(Array.isArray(n.ifaces)?n.ifaces:[]).filter(plainObj).map(i=>{for(const k of['name','mode','vlan','vlans','ip','mac','note'])if(i[k]!=null&&typeof i[k]!=='string')i[k]=String(i[k]);if(!SAFE_ID.test(String(i.id))){i.id=uid();fixed++;}if(i.parent&&!SAFE_ID.test(String(i.parent))){i.parent='';fixed++;}if(i.mode&&!['access','trunk','bridge','routed'].includes(i.mode))i.mode='access';return i;});}
    if(n.portInfo!=null){const o={};if(plainObj(n.portInfo))for(const[k,v]of Object.entries(n.portInfo))if(/^(p\d{1,3}|if:[\w.\-]{1,80})$/.test(k)&&plainObj(v))o[k]={label:String(v.label||'').slice(0,80)};n.portInfo=o;}}
  const nid=id=>map.get(id)||id;
  for(const e of edges){e.id=fixId(e.id);for(const end of['s','t']){const x=e[end];if(!plainObj(x)){e[end]={x:0,y:0};fixed++;continue;}
      if(x.id!=null){x.id=nid(x.id);if(!SAFE_ID.test(String(x.id))){e[end]={x:num(x.x),y:num(x.y)};fixed++;continue;}x.port=typeof x.port==='string'&&SAFE_PORT.test(x.port)?x.port:'auto';}else{e[end]={x:num(x.x),y:num(x.y)};}}
    e.pts=(Array.isArray(e.pts)?e.pts:[]).filter(plainObj).map(p=>({x:num(p.x),y:num(p.y)}));if(typeof e.route!=='string'||!/^\w{1,20}$/.test(e.route))e.route='ortho';
    const before=JSON.stringify(e.style||{});e.style=cleanStyle(e.style);if(JSON.stringify(e.style)!==before)fixed++;if(e.labelPos!=null)e.labelPos=num(e.labelPos,.5);
    if(e.label!=null&&typeof e.label!=='string')e.label=String(e.label);if(!plainObj(e.data))e.data={};if(e.layer!=null&&!SAFE_ID.test(String(e.layer))){e.layer=layerIds[0];fixed++;}
    if(e.tags!=null){e.tags=(Array.isArray(e.tags)?e.tags:[]).map(String).filter(x=>SAFE_ID.test(x));if(!e.tags.length)delete e.tags;}}
  for(const n of nodes){if(n.data&&n.data.link!=null&&!SAFE_ID.test(String(n.data.link)))delete n.data.link;}
  return{nodes,edges,fixed};}
// Clean a whole document: title and page names (length-capped), page ids (remapped, including
// parent links and drill-down links), tab colours, layers, page settings, view (zoom clamped to
// 0.05–8), every page's items, and tag groups. Returns the cleaned document and the number of
// values fixed.
function sanitizeDoc(d){if(!plainObj(d)||!Array.isArray(d.pages))return{doc:d,fixed:0};let fixed=0;const pmap=new Map();
  d.title=typeof d.title==='string'?d.title.slice(0,300):'Untitled diagram';d.pages=d.pages.filter(plainObj);
  for(const p of d.pages){if(!SAFE_ID.test(String(p.id))){const n=uid();pmap.set(p.id,n);p.id=n;fixed++;}p.name=typeof p.name==='string'?p.name.slice(0,200):'Page';
    if(p.color!=null&&!(typeof p.color==='string'&&SAFE_COLOR.test(p.color))){delete p.color;fixed++;}
    p.layers=(Array.isArray(p.layers)?p.layers:[]).filter(plainObj).map(l=>{if(!SAFE_ID.test(String(l.id))){l.id=uid();fixed++;}if(typeof l.name!=='string')l.name=String(l.name??'Layer');return l;});
    if(!p.layers.length)p.layers=[{id:'L1',name:'Base',visible:true,locked:false}];if(!p.layers.some(l=>l.id===p.activeLayer))p.activeLayer=p.layers[0].id;
    if(plainObj(p.settings)){const s=cleanStyle(p.settings);if(JSON.stringify(s)!==JSON.stringify(p.settings))fixed++;p.settings=s;}else if(p.settings!=null){delete p.settings;fixed++;}
    if(p.view!=null&&!plainObj(p.view)){delete p.view;fixed++;}
    if(plainObj(p.view))p.view={x:num(p.view.x,80),y:num(p.view.y,60),z:clamp(num(p.view.z,1),.05,8)};
    const r=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=r.nodes;p.edges=r.edges;fixed+=r.fixed;
    if(p.parent!=null&&!SAFE_ID.test(String(p.parent))){delete p.parent;fixed++;}}
  for(const p of d.pages){if(p.parent&&pmap.has(p.parent))p.parent=pmap.get(p.parent);for(const n of p.nodes)if(n.data?.link&&pmap.has(n.data.link))n.data.link=pmap.get(n.data.link);}
  if(d.tagGroups!=null){d.tagGroups=(Array.isArray(d.tagGroups)?d.tagGroups:[]).filter(plainObj).filter(g=>SAFE_ID.test(String(g.id))).map(g=>{if(typeof g.name!=='string')g.name=String(g.name??'');if(g.kind!=='vlan'&&g.kind!=='tag')g.kind='tag';
      g.tags=(Array.isArray(g.tags)?g.tags:[]).filter(plainObj).filter(t=>SAFE_ID.test(String(t.id))).map(t=>{if(typeof t.name!=='string')t.name=String(t.name??'');if(t.color!=null&&!(typeof t.color==='string'&&(t.color===''||SAFE_COLOR.test(t.color)))){t.color='';fixed++;}return t;});return g;});}
  d.active=clamp(Math.round(num(d.active)),0,Math.max(0,d.pages.length-1));return{doc:d,fixed};}
let _lastSanitized=0;
// Every document opened through openDoc (file, saved copy, YAML import, drop) is cleaned here; the
// autosave restore in i_init.js calls sanitizeDoc directly.
const _odS0=openDoc;openDoc=function(d,keepHist){if(d&&d.app==='patchbay'&&Array.isArray(d.pages)){const r=sanitizeDoc(d);_lastSanitized=r.fixed;const out=_odS0.call(this,r.doc,keepHist);if(r.fixed)setTimeout(()=>toast(`Opened. ${r.fixed} unsafe or malformed value${r.fixed>1?'s were':' was'} removed from the file.`),40);return out;}return _odS0.apply(this,arguments);};
// Pasted fragments (from the clipboard or "My shapes") are cleaned the same way.
const _pfS0=pasteFragment;pasteFragment=function(frag,...r){if(plainObj(frag)){const c=cleanItems(frag.nodes,frag.edges,new Map(),[pg().activeLayer||pg().layers[0].id]);frag=Object.assign({},frag,{nodes:c.nodes,edges:c.edges});}return _pfS0.call(this,frag,...r);};
/* older saves may carry a bogus VLAN tag such as "10,20" (a list mistaken for one VLAN); drop it, the real ones are rediscovered */
const _svZ0=syncVlans;syncVlans=function(){try{const g=(doc.tagGroups||[]).find(g=>g.kind==='vlan');if(g)g.tags=g.tags.filter(t=>/^\d{1,4}$/.test(String(t.id)));}catch(_){}return _svZ0.apply(this,arguments);};
