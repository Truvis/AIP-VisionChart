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
// Names that every object has ("constructor", "__proto__", "toString") are refused, because as a type, port or
// key they would find something in any lookup table.
const TRAP=k=>typeof k==='string'&&k in{};
const idStr=v=>typeof v==='string'||typeof v==='number'?String(v):'';   // an object may have a toString that throws
const SAFE_ID={test:s=>/^[\w.\-]{1,80}$/.test(s)&&!TRAP(s)},SAFE_PORT={test:s=>/^(if:[\w.\-]{1,80}|[\w\-]{1,24})$/.test(s)&&!TRAP(s)};
// Style keys that hold display text (a zone's tag, chart values, port prefixes…): any text up to
// 4000 characters, minus the characters that could break out of markup.
const FREE_STYLE=new Set(['tag','values','pfx','sfpPfx','legend']);
// Style keys that must be numbers (numeric strings are accepted).
const NUM_STYLE=new Set(['sw','fs','rx','opacity','u','rows','ports','sfp','lw','fillOp','units','top','left','width','height','size','r','gap','labelPos']);
// Style keys that hold a single colour.
const COLOR_STYLE=new Set(['color','fill','stroke','text','bg']);
const KINDS=new Set(['shape','icon','container','rackdev','iso','image','table','chart']);
// Images must be base64 data URIs of an image type. Anything else, including remote URLs, is
// removed, so an opened file can never make the app fetch something.
const SAFE_IMG=/^data:image\/(png|jpe?g|gif|webp|svg\+xml|bmp|x-icon|avif);base64,[A-Za-z0-9+\/=\s]+$/i;
const num=(v,d=0)=>{const x=typeof v==='string'&&v.trim()!==''?+v:v;return typeof x==='number'&&Number.isFinite(x)?x:d;};
const freeText=v=>cleanText(v,4000).replace(/[<>"'`]/g,'');
// Limits. Drawing takes time in proportion to some numbers (rack units, ports) and loops never end on others
// (coordinates so large that adding 1 changes nothing), so a file of 200 bytes could freeze the browser.
const NUM_RANGE={u:[1,60],units:[1,100],fs:[1,400],rows:[1,200],ports:[1,512],sfp:[0,64],sw:[0,200],opacity:[0,1],fillOp:[0,1],rk:[.1,10],gridSize:[2,1000]};
const inRange=(k,x)=>{const[a,b]=NUM_RANGE[k]||[-1e5,1e5];return clamp(x,a,b);},XY=(v,d=0)=>clamp(num(v,d),-1e6,1e6);
// Text as it may stand in XML (SVG, draw.io, Word, Excel): no control characters except tab and line breaks, no
// half of a surrogate pair. Length-capped.
function cleanText(v,max=20000){let t=typeof v==='string'?v:v==null||typeof v==='object'?'':String(v);if(t.length>max)t=t.slice(0,max);
  return/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/.test(t)?t.replace(/[\ud800-\udbff][\udc00-\udfff]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/g,m=>m.length===2?m:m>='\ud800'&&m<='\udfff'?'\ufffd':''):t;}
// Data fields. All of the known ones are text except two flags; the lists of a homelab device are cleaned in
// hl_model.js. Unknown fields may hold text, a number or a flag.
const TEXT_DATA=new Set('addr attack cidr devtype dhcp dns gateway host iface ip link mac model nat notes os owner ports proto sif sport tif tport url value vlan crit bond count expose flow gid gkind medium native res role speed status uptime'.split(' '));
function cleanData(d){let fixed=0;const o={};for(const[k0,v]of Object.entries(plainObj(d)?d:{})){if(v==null)continue;const k=cleanText(k0,80);if(!k||TRAP(k)){fixed++;continue;}
    if(k==='custom'){o.custom=(Array.isArray(v)?v:[]).filter(Array.isArray).slice(0,200).map(r=>[cleanText(r[0],200),cleanText(r[1],4000)]);if(!Array.isArray(v))fixed++;if(!o.custom.length)delete o.custom;}
    else if(k==='stride'){o.stride={};if(plainObj(v)){for(const c of'STRIDE')if(v[c]!=null)o.stride[c]=!!v[c];}else fixed++;}
    else if(HL_LISTS[k])o[k]=v;
    else if(typeof v==='string')o[k]=cleanText(v);
    else if(typeof v==='boolean'&&!TEXT_DATA.has(k))o[k]=v;
    else if(typeof v==='number'&&Number.isFinite(v))o[k]=TEXT_DATA.has(k)?String(v):v;
    else fixed++;}
  return{o,fixed};}
// Clean one style value by key: numbers must be finite; numeric keys must parse as numbers; free-text
// keys are stripped of markup characters; any other string must pass SAFE_CSS and not BAD_CSS (and be
// at most 400 characters). Lists are only kept for chart values and legends, and no style is an object.
function cleanVal(k,v,depth=0){const nk=NUM_STYLE.has(k)||!!NUM_RANGE[k];if(v==null)return v;if(typeof v==='boolean')return k!=='values'&&k!=='legend'&&(nk||FREE_STYLE.has(k)||COLOR_STYLE.has(k))?undefined:v;   // charts switch values and legend on and off
  
  if(COLOR_STYLE.has(k)&&typeof v!=='string')return undefined;if(FREE_STYLE.has(k)&&typeof v==='number')v=String(v);
  if(typeof v==='number'||nk){const x=num(v,NaN);if(!Number.isFinite(x))return undefined;const c=inRange(k,x);return c===x&&typeof v==='string'?v.trim():c;}
  if(typeof v==='string'){if(TRAP(v))return undefined;if(FREE_STYLE.has(k))return freeText(v);if(v.length>400)return undefined;return SAFE_CSS.test(v)&&!BAD_CSS.test(v)?v:undefined;}
  return Array.isArray(v)&&depth<3&&(k==='values'||k==='legend')?v.slice(0,2000).map(x=>cleanVal(k,x,depth+1)).filter(x=>x!==undefined):undefined;}
function cleanStyle(s){const o={};if(!s||typeof s!=='object')return o;for(const[k,v]of Object.entries(s)){if(!/^[\w-]{1,40}$/.test(k)||TRAP(k))continue;const c=cleanVal(k,v);if(c!==undefined)o[k]=c;}return o;}
const plainObj=o=>o&&typeof o==='object'&&!Array.isArray(o);
// Clean the nodes and edges of a page or fragment. Ids that are not SAFE_ID are replaced and every
// reference to them is remapped (map). Nodes: known kind, safe type, numeric geometry, clean style,
// text label, safe layer / group / tag ids, image src, table cells (200 × 60 max; a table without any gets an empty one),
// interfaces and port labels. Edges: ends that are a node reference with a safe port, or a free point; numeric
// waypoints; a simple route name; clean style. Drill-down links must be safe ids.
function cleanItems(nodes,edges,map,layerIds){let fixed=0;const fixId=id=>{if(typeof id==='string'&&SAFE_ID.test(id))return id;fixed++;if(!map.has(id))map.set(id,uid());return map.get(id);};
  nodes=(Array.isArray(nodes)?nodes:[]).filter(plainObj);edges=(Array.isArray(edges)?edges:[]).filter(plainObj);
  for(const n of nodes){n.id=fixId(n.id);if(!KINDS.has(n.kind)){n.kind='shape';fixed++;}if(typeof n.type!=='string'||!/^[\w.\-]{1,60}$/.test(n.type)||TRAP(n.type)){const t=typeof n.type==='string'?n.type.replace(/[^\w.\-]/g,'').slice(0,60):'';n.type=n.kind==='shape'||!t||TRAP(t)?'rect':t;fixed++;}
    for(const k of['x','y'])n[k]=XY(n[k]);n.w=clamp(num(n.w,80),1,1e5);n.h=clamp(num(n.h,40),1,1e5);n.rot=num(n.rot)%360;
    const before=JSON.stringify(n.style||{});n.style=cleanStyle(n.style);if(JSON.stringify(n.style)!==before)fixed++;
    if(n.label!=null)n.label=cleanText(n.label);{const c=cleanData(n.data);n.data=c.o;fixed+=c.fixed;}
    if(n.layer!=null&&!SAFE_ID.test(idStr(n.layer))){n.layer=layerIds[0];fixed++;}if(n.group!=null&&!SAFE_ID.test(idStr(n.group))){delete n.group;fixed++;}
    if(n.tags!=null){const t=(Array.isArray(n.tags)?n.tags:[]).map(idStr).filter(x=>SAFE_ID.test(x));if(t.length!==(n.tags.length||0))fixed++;n.tags=t;if(!t.length)delete n.tags;}
    if(n.src!=null&&!(typeof n.src==='string'&&SAFE_IMG.test(n.src))){delete n.src;fixed++;}
    if(n.cells!=null||n.kind==='table'){n.cells=Array.isArray(n.cells)&&n.cells.length?n.cells.slice(0,200).map(r=>(Array.isArray(r)?r:[r]).slice(0,60).map(c=>cleanText(c,4000))):[['']];}
    if(n.ifaces!=null){n.ifaces=(Array.isArray(n.ifaces)?n.ifaces:[]).filter(plainObj).slice(0,512).map(i=>{for(const k of['name','mode','vlan','vlans','ip','mac','note'])if(i[k]!=null)i[k]=cleanText(i[k],k==='vlans'?20000:2000);if(!SAFE_ID.test(idStr(i.id))){i.id=uid();fixed++;}if(i.parent&&!SAFE_ID.test(idStr(i.parent))){i.parent='';fixed++;}if(i.mode&&!['access','trunk','bridge','routed'].includes(i.mode))i.mode='access';return i;});}
    if(n.portInfo!=null){const o={};if(plainObj(n.portInfo))for(const[k,v]of Object.entries(n.portInfo))if(/^(p\d{1,3}|if:[\w.\-]{1,80})$/.test(k)&&plainObj(v))o[k]={label:cleanText(v.label,80)};n.portInfo=o;}}
  const nid=id=>map.get(id)||id;
  for(const e of edges){e.id=fixId(e.id);for(const end of['s','t']){const x=e[end];if(!plainObj(x)){e[end]={x:0,y:0};fixed++;continue;}
      if(x.id!=null){x.id=nid(x.id);if(!SAFE_ID.test(idStr(x.id))){e[end]={x:XY(x.x),y:XY(x.y)};fixed++;continue;}x.port=typeof x.port==='string'&&SAFE_PORT.test(x.port)?x.port:'auto';}else{e[end]={x:XY(x.x),y:XY(x.y)};}}
    e.pts=(Array.isArray(e.pts)?e.pts:[]).filter(plainObj).slice(0,2000).map(p=>({x:XY(p.x),y:XY(p.y)}));if(typeof e.route!=='string'||!/^\w{1,20}$/.test(e.route)||TRAP(e.route))e.route='ortho';if(e.auto!=null&&!Number.isInteger(e.auto))delete e.auto;
    const before=JSON.stringify(e.style||{});e.style=cleanStyle(e.style);if(JSON.stringify(e.style)!==before)fixed++;
    // An older version copies the 'auto' of the page into a new connector. It is a rule, not a tip that can be drawn: see newTip().
    if(e.style.start==='auto')e.style.start='none';if(e.style.end==='auto')e.style.end=[e.s,e.t].every(q=>q.id&&isDevice(nodes.find(n=>n.id===q.id)))?'none':'arrow';
    if(e.labelPos!=null)e.labelPos=clamp(num(e.labelPos,.5),0,1);if(e.labelAuto!=null&&typeof e.labelAuto!=='number')delete e.labelAuto;
    if(e.label!=null)e.label=cleanText(e.label);{const c=cleanData(e.data);e.data=c.o;fixed+=c.fixed;}if(e.layer!=null&&!SAFE_ID.test(idStr(e.layer))){e.layer=layerIds[0];fixed++;}
    if(e.tags!=null){e.tags=(Array.isArray(e.tags)?e.tags:[]).map(idStr).filter(x=>SAFE_ID.test(x));if(!e.tags.length)delete e.tags;}}
  for(const n of nodes){if(n.data&&n.data.link!=null&&!SAFE_ID.test(idStr(n.data.link)))delete n.data.link;}
  return{nodes,edges,fixed};}
// Clean a whole document: title and page names (length-capped), page ids (remapped, including
// parent links and drill-down links), tab colours, layers, page settings, view (zoom clamped to
// 0.05–8), every page's items, and tag groups. Returns the cleaned document and the number of
// values fixed.
function sanitizeDoc(d){if(!plainObj(d)||!Array.isArray(d.pages))return{doc:d,fixed:0};let fixed=0;const pmap=new Map();
  d.title=typeof d.title==='string'?cleanText(d.title,300):'Untitled diagram';d.pages=d.pages.filter(plainObj);
  for(const p of d.pages){if(!SAFE_ID.test(idStr(p.id))){const n=uid();pmap.set(p.id,n);p.id=n;fixed++;}p.name=typeof p.name==='string'?cleanText(p.name,200):'Page';
    if(p.color!=null&&!(typeof p.color==='string'&&SAFE_COLOR.test(p.color))){delete p.color;fixed++;}
    p.layers=(Array.isArray(p.layers)?p.layers:[]).filter(plainObj).map(l=>{if(!SAFE_ID.test(idStr(l.id))){l.id=uid();fixed++;}l.name=cleanText(l.name??'Layer',200);return l;});
    if(!p.layers.length)p.layers=[{id:'L1',name:'Base',visible:true,locked:false}];if(!p.layers.some(l=>l.id===p.activeLayer))p.activeLayer=p.layers[0].id;
    if(plainObj(p.settings)){const s=cleanStyle(p.settings);if(JSON.stringify(s)!==JSON.stringify(p.settings))fixed++;if(s.colorBy&&!COLORBY.some(c=>c[0]===s.colorBy)){delete s.colorBy;fixed++;}p.settings=s;}else if(p.settings!=null){delete p.settings;fixed++;}
    if(p.view!=null&&!plainObj(p.view)){delete p.view;fixed++;}
    if(plainObj(p.view))p.view={x:clamp(num(p.view.x,80),-1e7,1e7),y:clamp(num(p.view.y,60),-1e7,1e7),z:clamp(num(p.view.z,1),.05,8)};
    const r=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=r.nodes;p.edges=r.edges;fixed+=r.fixed;
    if(p.parent!=null&&!SAFE_ID.test(idStr(p.parent))){delete p.parent;fixed++;}}
  // Pages copied by an older version share their ids with the original. This is a repair, not something unsafe, so it is not counted.
  {const seen=new Set();for(const p of d.pages){const all=[...p.nodes,...p.edges],twice=new Set(all.filter(o=>seen.has(o.id)).map(o=>o.id));if(twice.size)freshIds(p,twice);all.forEach(o=>seen.add(o.id));}}
  for(const p of d.pages){if(p.parent&&pmap.has(p.parent))p.parent=pmap.get(p.parent);for(const n of p.nodes)if(n.data?.link&&pmap.has(n.data.link))n.data.link=pmap.get(n.data.link);}
  if(d.tagGroups!=null){d.tagGroups=(Array.isArray(d.tagGroups)?d.tagGroups:[]).filter(plainObj).filter(g=>SAFE_ID.test(idStr(g.id))).map(g=>{g.name=cleanText(g.name,200);if(g.kind!=='vlan'&&g.kind!=='tag')g.kind='tag';
      g.tags=(Array.isArray(g.tags)?g.tags:[]).filter(plainObj).filter(t=>SAFE_ID.test(idStr(t.id))).map(t=>{t.name=cleanText(t.name,200);for(const f of['note','subnet','gateway'])if(t[f]!=null)t[f]=cleanText(t[f],400);if(t.color!=null&&!(typeof t.color==='string'&&(t.color===''||SAFE_COLOR.test(t.color)))){t.color='';fixed++;}return t;});return g;});}
  if(d.homelab!=null&&!plainObj(d.homelab)){delete d.homelab;fixed++;}
  d.active=clamp(Math.round(num(d.active)),0,Math.max(0,d.pages.length-1));return{doc:d,fixed};}
let _lastSanitized=0;
// Every document opened through openDoc (file, saved copy, YAML import, drop) is cleaned here; the
// autosave restore in i_init.js calls sanitizeDoc directly.
const _odS0=openDoc;openDoc=function(d,keepHist){if(d&&d.app==='patchbay'&&Array.isArray(d.pages)){const r=sanitizeDoc(d);_lastSanitized=r.fixed;const out=_odS0.call(this,r.doc,keepHist);if(r.fixed&&out!==false)setTimeout(()=>toast(`Opened. ${r.fixed} unsafe or malformed value${r.fixed>1?'s were':' was'} removed from the file.`),40);return out;}return _odS0.apply(this,arguments);};
// Pasted fragments (from the clipboard or "My shapes") are cleaned the same way.
const _pfS0=pasteFragment;pasteFragment=function(frag,...r){if(plainObj(frag)){const c=cleanItems(frag.nodes,frag.edges,new Map(),[pg().activeLayer||pg().layers[0].id]);frag=Object.assign({},frag,{nodes:c.nodes,edges:c.edges});}return _pfS0.call(this,frag,...r);};
/* older saves may carry a bogus VLAN tag such as "10,20" (a list mistaken for one VLAN); drop it, the real ones are rediscovered */
const _svZ0=syncVlans;syncVlans=function(){try{const g=(doc.tagGroups||[]).find(g=>g.kind==='vlan');if(g)g.tags=g.tags.filter(t=>/^\d{1,4}$/.test(String(t.id)));}catch(_){}return _svZ0.apply(this,arguments);};
