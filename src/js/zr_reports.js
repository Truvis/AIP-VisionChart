/*
 * zr_reports.js — report builder: pick sections and columns, preview, and export as PDF, Word, RTF,
 * Excel, HTML, CSV, Markdown or JSON, all written in the page with no libraries (see below)
 *
 * Pipeline: RPT (the user's choices) -> buildReport() -> a neutral model { title, by, doc, date,
 * scope, sections: [{ title, cols, keys, rows } or { title, images }] } -> one writer per format.
 * Every writer consumes the same model, so all formats show the same content.
 */
/* ============================== REPORT BUILDER: choose sections and columns, export PDF / Word / RTF / Excel / HTML / CSV / Markdown / JSON ============================== */
/* Every section is a table built from the live diagram. Writers below turn the same neutral model into each file
   format with no libraries and no network: PDF and RTF are written as text, Word and Excel as Office Open XML zips. */
const RPT_NA='';
const pgName=pi=>doc.pages[pi]?.name||'';
const nm=n=>n?(n.label||kindName(n)):'(loose end)';
// One end of a connector for link tables: device, port or interface name, and IP.
function rptEdgeEnd(e,end,p){const x=e[end];const n=x&&x.id?nodeById(x.id,p):null;if(!n)return{dev:'(loose end)',at:''};let at='';
  if(typeof portOf==='function'&&portOf(n,x.port))at=portName(n,x.port);else{const i=ifById(n,e.data?.[end+'if']);if(i)at=i.name||'';else if(e.data?.[end==='s'?'sport':'tport'])at=e.data[end==='s'?'sport':'tport'];}
  return{dev:nm(n),at,ip:n.data?.ip||''};}
// Report sections, each a table built from the live diagram (or, for "Diagram pictures", one image
// per page): id, name, description, columns [key, heading, shown by default], and rows(S) for a scope
// S. kv sections are two-column key / value tables.
const RPT_SECTIONS=[
 {id:'summary',name:'Summary',desc:'Counts for the pages in scope',kv:true,cols:[['k','Item',1],['v','Value',1]],
  rows:S=>{const pages=S.pages;const nr=netAssets().filter(a=>S.has(a.pi,a.id));const L=linkRowsX(S);const ifs=ifaceRows(S);const sub=subnetRows().filter(r=>S.has(r.pi,r.id));const iss=findingsOn(S,networkIssues);
    const ports=portRows(S);const used=ports.filter(r=>r.state==='in use').length;
    return[['Pages',pages.map(pgName).join(', ')],['Assets',nr.length],['Assets with an IPv4 address',nr.filter(a=>a.v4).length],['Interfaces',ifs.length],['VLANs',vlanRows(S).length],['Subnets',sub.length],['Links',L.length],
      ['Patch/switch ports in use',ports.length?`${used} of ${ports.length}`:'none'],['Cable runs through ports',cableRowsX(S).length],['Racked devices',rackRows(S).length],['Errors',iss.filter(i=>i.sev==='error').length],['Warnings',iss.filter(i=>i.sev==='warn').length]].map(([k,v])=>({k,v:String(v)}));}},
 {id:'addr',name:'Addressing',desc:'Every asset with its IP, mask, gateway, DNS, VLAN and zone',cols:[['page','Page',0],['name','Asset',1],['host','Host',1],['ipText','IP',1],['mask','Mask',1],['gateway','Gateway',1],['dns','DNS',0],['vlan','VLAN',1],['zone','Zone',1],['mac','MAC',0],['mode','Addressing',0],['nat','Public/NAT',0],['iface','Interface',0],['ports','Services',0],['os','OS / model',0],['owner','Owner',0],['crit','Criticality',0],['tags','Tags',0],['notes','Notes',0]],
  rows:S=>netRows().filter(r=>S.has(r.pi,r.id)).map(r=>{const p=doc.pages[r.pi];const n=nodeById(r.id,p);const d=n?.data||{};return Object.assign({},r,{page:pgName(r.pi),gateway:r.gateway||'',dns:r.dns||'',vlan:String(r.vlan||''),os:d.os||'',owner:d.owner||'',crit:d.crit||'',notes:d.notes||'',tags:rptTags(n,p)});})},
 {id:'ifaces',name:'Interfaces',desc:'One row per NIC, trunk, bridge and VLAN sub-interface',cols:[['page','Page',0],['dev','Device',1],['name','Interface',1],['mode','Mode',1],['vlan','VLAN / native',1],['vlans','Allowed VLANs',1],['ip','IP',1],['mac','MAC',0],['parent','On',0],['to','Connected to',1],['note','Note',0]],rows:S=>ifaceRows(S)},
 {id:'vlans',name:'VLANs',desc:'Each VLAN with its name, subnet, gateway and members',cols:[['page','Page',0],['id','VLAN',1],['name','Name',1],['cidr','Subnet',1],['gateway','Gateway',1],['zones','Zones',0],['members','Members',1],['color','Colour',0],['hidden','Hidden',0]],rows:S=>vlanRows(S)},
 {id:'sub',name:'Subnets',desc:'Zones with a CIDR: range, DHCP, use',cols:[['page','Page',0],['zone','Zone',1],['cidr','Subnet',1],['utilp','Used',1],['free','Free',1],['hosts','Hosts',1],['mask','Mask',0],['gateway','Gateway',1],['range','Usable range',1],['dhcp','DHCP range',0],['dns','DNS',0],['vlan','VLAN',1]],
  rows:S=>subnetRows().filter(r=>S.has(r.pi,r.id)).map(r=>Object.assign({},r,{page:pgName(r.pi),range:r.first!=null?`${ipStr(r.first)} – ${ipStr(r.last)}`:'',utilp:(r.util*100).toFixed(r.util<.1?1:0)+'%',hosts:String(r.hosts),free:String(r.free)}))},
 {id:'links',name:'Links',desc:'Every line with both ends, interface or port, and the VLANs it carries',cols:[['page','Page',0],['from','From',1],['fromAt','Interface / port',1],['to','To',1],['toAt','Interface / port',1],['vlans','VLANs',1],['kind','Type',0],['proto','Protocol',1],['label','Label / cable',1],['dir','Direction',0],['issue','Problem',1]],rows:S=>linkRowsX(S)},
 {id:'cabling',name:'Cable & port map',desc:'Runs traced end to end through patch panels and jacks',cols:[['page','Page',0],['from','From (device · port)',0],['fromDev','From',1],['fromPort','From port',1],['fromLabel','From label',1],['via','Via',1],['to','To (device · port)',0],['toDev','To',1],['toPort','To port',1],['toLabel','To label',1],['cables','Cables',1],['vlan','VLAN',1],['segs','Segments',0]],rows:S=>cableRowsX(S)},
 {id:'ports',name:'Port usage',desc:'Every port on patch panels, switches and jacks',cols:[['page','Page',0],['dev','Device',1],['port','Port',1],['label','Label',1],['state','State',1],['to','Runs to',1],['vlan','VLAN',0]],rows:S=>portRows(S)},
 {id:'racks',name:'Rack elevations',desc:'Devices in each rack with their U positions',cols:[['page','Page',0],['rack','Rack',1],['u','U',1],['height','Height',1],['dev','Device',1],['host','Host',0],['ip','IP',0]],rows:S=>rackRows(S)},
 {id:'inv',name:'Asset inventory',desc:'Every item with host, IP, OS, owner and risk fields',cols:[['page','Page',1],['label','Label',1],['type','Type',1],['host','Host',1],['ip','IP',1],['vlan','VLAN',1],['os','OS',0],['owner','Owner',0],['crit','Criticality',1],['attack','ATT&CK',0],['stride','STRIDE',0],['tags','Tags',0],['extra','Other data',0],['notes','Notes',0]],
  rows:S=>invRows().filter(r=>S.has(doc.pages.indexOf(r._p),r.id)).map(r=>{const n=nodeById(r.id,r._p);return Object.assign({},r,{vlan:invVlan(r),tags:rptTags(n,r._p),extra:rptExtra(n)});})},
 {id:'tags',name:'Tags',desc:'Tag groups, tags and how many items carry each',cols:[['page','Page',0],['group','Group',1],['tag','Tag',1],['color','Colour',0],['items','Items',1],['hidden','Hidden',0]],rows:S=>tagRows(S)},
 {id:'issues',name:'Network checks',desc:'Problems found in addressing, VLANs and links',cols:[['page','Page',1],['sev','Severity',1],['msg','Finding',1]],rows:S=>findingsOn(S,networkIssues).map(i=>({page:pgName(i.pi),sev:SEV[i.sev][0],msg:i.msg}))},
 {id:'check',name:'Diagram check',desc:'All findings of Check diagram: the network checks, and loose ends, missing owners and flows without a protocol',cols:[['page','Page',1],['sevt','Severity',1],['msg','Finding',1]],rows:S=>checkRows(S)},
 {id:'stride',name:'Threat model (STRIDE)',desc:'Items flagged for spoofing, tampering, repudiation, disclosure, denial of service or elevation',cols:[['page','Page',1],['label','Item',1],['type','Type',0],['S','S',1],['T','T',1],['R','R',1],['I','I',1],['D','D',1],['E','E',1],['notes','Notes',0]],
  rows:S=>invRows().filter(r=>r.stride&&S.has(doc.pages.indexOf(r._p),r.id)).map(r=>Object.assign({},r,Object.fromEntries('STRIDE'.split('').map(k=>[k,r.stride.includes(k)?'●':'']))))},
 {id:'attack',name:'MITRE ATT&CK',desc:'Techniques with their names, and the items and lines that carry them',cols:[['page','Page',0],['tech','Technique',1],['name','Name',1],['items','Where',1]],rows:S=>attackMap(S)},
 {id:'images',name:'Diagram pictures',desc:'A picture of each page in scope',image:true,cols:[]},
];
const RPT_BY=Object.fromEntries(RPT_SECTIONS.map(s=>[s.id,s]));
function rptTags(n,p){if(!n)return'';const out=[];for(const g of TG()){const ids=itemTagIds(n,g,p).map(String);for(const id of ids){const t=tagOf(g,id);if(t)out.push(g.kind==='vlan'?'VLAN '+t.id:t.name);}}return out.join(', ');}
// Custom data fields of a node as "key: value" text (fields with their own column are skipped).
function rptExtra(n){if(!n)return'';const skip=new Set(['host','ip','vlan','os','owner','crit','attack','stride','notes','show','link','proto','sport','tport','sif','tif','routed']);return Object.entries(n.data||{}).filter(([k,v])=>!skip.has(k)&&v!=null&&v!==''&&typeof v!=='object').map(([k,v])=>`${k}=${v}`).join('; ');}
function ifaceRows(S){const out=[];S.pages.forEach(pi=>{const p=doc.pages[pi];for(const n of p.nodes){if(!n.ifaces||!S.has(pi,n.id))continue;for(const i of n.ifaces){const used=ifUsedBy(n,i,p);
    const to=used.map(e=>{const o=nodeById(e.s.id===n.id?e.t.id:e.s.id,p);const oi=e.s.id===n.id?ifById(o,e.data?.tif):ifById(o,e.data?.sif);const op=o&&typeof portOf==='function'&&portOf(o,e.s.id===n.id?e.t.port:e.s.port);return nm(o)+(oi?' · '+oi.name:op?' · '+portName(o,e.s.id===n.id?e.t.port:e.s.port):'');}).join('; ');
    out.push({page:p.name,dev:nm(n),name:i.name||'',mode:i.mode||'',vlan:i.vlan||'',vlans:isTrunkIf(i)?(i.vlans||''):'',ip:i.ip||'',mac:i.mac||'',parent:ifById(n,i.parent)?.name||'',to,note:i.note||''});}}});return out;}
function vlanRows(S){const g=vlanGroup();if(!g)return[];syncVlans();const out=[];for(const t of g.tags){const v=String(t.id);const zones=[];let members=0;
    const at=new Set();S.pages.forEach(pi=>{const p=doc.pages[pi];for(const n of p.nodes){if(n.kind==='container'){if(zoneVlans(n).has(v)){zones.push({z:n,p});at.add(p.name);}continue;}if(S.has(pi,n.id)&&nodeCarries(n,p,v)){members++;at.add(p.name);}}});
    if(!zones.length&&!members&&S.scope!=='all')continue;const all=(f,own)=>[...new Set(zones.map(({z})=>f(z)).filter(Boolean))].join(', ')||own||'';   // the same VLAN may have another subnet at every site
    out.push({page:[...at].join(', '),id:v,name:t.name||defaultVlanName(v)||'',cidr:all(z=>[zoneNet(z),zoneNet6(z)].filter(Boolean).map(q=>q.cidr).join(', '),t.subnet),gateway:all(z=>z.data?.gateway,t.gateway),zones:[...new Set(zones.map(({z})=>z.label))].join(', '),members:String(members),color:vlanColor(v),hidden:t.hidden?'yes':''});}
  return out.sort((a,b)=>+a.id-+b.id);}
function linkRowsX(S){const out=[];S.pages.forEach(pi=>{const p=doc.pages[pi];for(const e of p.edges){if(!S.has(pi,e.id))continue;const a=rptEdgeEnd(e,'s',p),b=rptEdgeEnd(e,'t',p);const k=edgeNet(e,p);
    out.push({page:p.name,from:a.dev,fromAt:a.at,to:b.dev,toAt:b.at,vlans:k&&k.text?k.text:'',kind:e.data?.routed?'routed':k&&k.trunk?'trunk':k&&k.vlans&&k.vlans.size?'access':'',proto:e.data?.proto||'',label:e.label||'',
      dir:tipDir(e,p,'both ways',''),issue:k&&k.mismatch?k.mismatch:''});}});return out;}
function cableRowsX(S){return cableRows(S.pages).filter(r=>!S.sel||S.has(doc.active,r.eid)).map(r=>Object.assign({},r,{segs:String(r.segs)}));}
function portRows(S){if(typeof portLayout!=='function')return[];const out=[];S.pages.forEach(pi=>{const p=doc.pages[pi];for(const n of p.nodes){const L=portLayout(n);if(!L||L.cfg.mode==='if'||!S.has(pi,n.id))continue;   // interfaces have a section of their own
    for(const q of L.ports){const es=edgesAt(n,q.id,p);let to='',vlan='';if(es.length){const tr=traceEdge(es[0],p);to=[tr.a,tr.b].filter(h=>!(h.n===n&&h.port===q.id)).map(h=>endText(h,null,p)).join(' ↔ ');const k=edgeNet(es[0],p);vlan=k&&k.text||'';}
      out.push({page:p.name,dev:nm(n),port:q.name,label:n.portInfo?.[q.id]?.label||'',state:es.length?'in use':'free',to,vlan});}}});return out;}
function rackRows(S){if(typeof isRack!=='function')return[];const out=[];S.pages.forEach(pi=>{const p=doc.pages[pi];for(const r of p.nodes.filter(isRack)){const devs=devicesIn(r,p).filter(n=>S.has(pi,n.id)||S.has(pi,r.id)).sort((a,b)=>a.y-b.y);
    for(const d of devs){const u=uLabel(r,d),h=devU(d);out.push({page:p.name,rack:nm(r),u:h>1?`U${u}–U${u+h-1}`:`U${u}`,height:h+'U',dev:nm(d),host:d.data?.host||'',ip:d.data?.ip||''});}}});return out;}
// A tag that nothing here carries is only of interest in a report on everything; elsewhere it would name what is on other pages.
function tagRows(S){const out=[],every=!S.sel&&S.pages.length===doc.pages.length;for(const g of TG()){for(const t of g.tags){let c=0;const at=new Set();S.pages.forEach(pi=>{const p=doc.pages[pi];for(const o of[...p.nodes,...p.edges])if(S.has(pi,o.id)&&itemTagIds(o,g,p).map(String).includes(String(t.id))){c++;at.add(p.name);}});if(!c&&!every)continue;
    out.push({page:[...at].join(', '),group:g.name||(g.kind==='vlan'?'VLANs':''),tag:g.kind==='vlan'?'VLAN '+t.id+(t.name?' · '+t.name:''):t.name,color:g.kind==='vlan'?vlanColor(String(t.id)):(t.color||''),items:String(c),hidden:t.hidden?'yes':''});}}return out;}

/* ---------- settings, presets ---------- */
// Section presets: network handover, cabling and racks, security review, everything (the diagram check contains the network checks).
const RPT_PRESETS={'Network handover':['summary','addr','ifaces','vlans','sub','links','cabling','issues'],'Cabling & racks':['summary','cabling','ports','racks','images'],'Security review':['summary','inv','stride','attack','issues','images'],
  'Full report':RPT_SECTIONS.map(s=>s.id).filter(id=>id!=='issues')};
function rptDefault(){return{title:'',by:'',format:'pdf',paper:'letter',orient:'landscape',empty:'',sections:RPT_PRESETS['Network handover'].slice(),order:null,cols:{},noPage:[],sort:{}};}
// The builder's settings, remembered per browser (localStorage patchbay.report). Which pages to include is not among them: that is the
// one choice for all checks and reports (repScope), or the selection.
let rptSel=false;
let RPT=(()=>{let r=rptDefault();try{const o=JSON.parse(LS.get('patchbay.report')||'null');if(o&&Array.isArray(o.sections)){delete o.scope;r=Object.assign(r,o);for(const k of['cols','sort'])if(!r[k]||typeof r[k]!=='object')r[k]={};if(!Array.isArray(r.noPage))r.noPage=[];}}catch(_){}
  return Object.defineProperty(r,'scope',{get:()=>rptSel?'sel':repScope,set(v){rptSel=v==='sel';if(!rptSel)repScope=v==='all'?'all':'page';}});})();
// A single list that someone wants to hand on (Export… under a list) takes the place of the own choice of sections only for that time.
let rptOwn=null;
const rptSave=()=>{try{LS.set('patchbay.report',JSON.stringify(Object.assign({},RPT,rptOwn||{})));}catch(_){}};
// All sections in the order in which they are shown. The chosen ones are exported in this order, and one that is not chosen keeps its place.
function rptOrder(){const all=RPT_SECTIONS.map(s=>s.id),on=RPT.sections.filter(id=>RPT_BY[id]),o=(Array.isArray(RPT.order)?RPT.order:[]).filter((id,i,a)=>RPT_BY[id]&&a.indexOf(id)===i);
  RPT.order=o.filter(id=>on.includes(id)).join()===on.join()?[...o,...all.filter(id=>!o.includes(id))]:[...on,...all.filter(id=>!on.includes(id))];return RPT.order;}
// Columns to choose from: the page only when there is more than one of them.
const colsFor=s=>s.cols.filter(c=>c[0]!=='page'||rptScope().pages.length>1);
// Columns to show for a section: the user's choice, else the defaults. The page is always there when there are several, unless someone
// takes it off: that choice is kept apart, because a list made for one page never offered it.
const colsOf=s=>{const want=RPT.cols[s.id];return colsFor(s).filter(c=>c[0]==='page'?!RPT.noPage.includes(s.id):want?want.includes(c[0]):c[2]);};
// Scope: the current page with its sub-pages, all pages, or the selection on the current page.
function rptScope(){const scope=RPT.scope,pages=scope==='sel'?[doc.active]:repPages(scope),selIds=scope==='sel'?new Set(sel):null;
  return{scope,pages,sel:!!selIds,has:(pi,id)=>pages.includes(pi)&&(!selIds||selIds.has(id))};}
/* build the neutral report model */
// Build the model. Picture sections render each page in scope to PNG (with fonts embedded), which is
// slow, so the live preview passes withImages=false and shows placeholders. Rows are sorted when the
// user picked a sort column (natural order, so "port10" follows "port9"); empty cells take the
// "empty cell" text.
// hide: a level of SHARE_LEVELS. The document is swapped for its redacted copy only while a part is being read,
// never across an await, so nothing else can see or save the copy. A title typed for an earlier report goes through the same rules.
// Counts, subnets and findings are worked out with the real values, because nothing can be calculated with x.x.x.1; what they say is hidden
// cell by cell afterwards.
const RPT_REAL=new Set(['summary','sub','issues','check']);
async function buildReport(withImages=true,hide=shareLevel()){let red=null;const D=shareDoc(hide,x=>red=x),X=f=>withDoc(D,f),own=red&&RPT.title?red.f(RPT.title):RPT.title;const S=X(rptScope);const secs=[];
  const realRows=s=>withDoc(shareDoc('none'),()=>s.rows(rptScope())).map(r=>Object.fromEntries(s.cols.map(([k])=>[k,sayHidden(red,r[k],k)])));
  for(const id of RPT.sections){const s=RPT_BY[id];if(!s)continue;
    // none: what stands in place of a picture of nothing.
    if(s.image){const blank=pi=>nothingOn(doc.pages[pi],S.sel)?{caption:pgName(pi),none:`Nothing is drawn on “${pgName(pi)}”.`}:null;if(!withImages){secs.push({title:s.name,images:X(()=>S.pages.map(pi=>blank(pi)||{caption:pgName(pi),pending:true}))});continue;}const imgs=[];
      for(const pi of S.pages){const no=X(()=>blank(pi));if(no){imgs.push(no);continue;}try{const[shot,cap]=X(()=>{const cur=doc.active;doc.active=pi;try{return[exportPNG(2,false,S.sel),pgName(pi)];}finally{doc.active=cur;}});const b=await shot;const bm=await createImageBitmap(b);imgs.push({caption:cap,png:new Uint8Array(await b.arrayBuffer()),w:bm.width,h:bm.height,blob:b});}catch(_){}}
      secs.push({title:s.name,images:imgs});continue;}
    const cols=colsOf(s);let rows=red&&RPT_REAL.has(id)?realRows(s):X(()=>s.rows(S));const so=RPT.sort[id];if(so&&so.col){const c=so.col,dir=so.dir==='desc'?-1:1;rows=rows.slice().sort((a,b)=>String(a[c]??'').localeCompare(String(b[c]??''),undefined,{numeric:true})*dir);}
    secs.push({title:s.name,cols:cols.map(c=>c[1]),keys:cols.map(c=>c[0]),rows:rows.map(r=>cols.map(c=>{const v=r[c[0]];return v==null||v===''?RPT.empty:String(v).replace(/ ↑$/,'');})),kv:!!s.kv,foot:rows.some(r=>r.stride)&&cols.some(c=>/^([STRIDE]|stride)$/.test(c[0]))?strideLine():''});}
  return X(()=>({title:own||doc.title||'Network report',by:RPT.by,doc:doc.title||'',date:new Date().toLocaleString(undefined,{dateStyle:'long',timeStyle:'short'}),scope:S.scope==='sel'?`Selection on “${pgName(doc.active)}”`:S.scope==='all'&&S.pages.length>1?`All pages (${S.pages.length})`:scopeText('page',true),sections:secs}));}

/* ---------- small binary helpers: CRC-32, ZIP (deflate when the browser can), XML escaping ---------- */
// CRC-32 table (polynomial 0xEDB88320, as ZIP requires).
const CRC_T=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(b){let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC_T[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0;}
const enc=s=>typeof s==='string'?new TextEncoder().encode(s):s;
// Compress with the browser's CompressionStream('deflate-raw'); null when unavailable, in which case
// entries are stored uncompressed.
async function deflateRaw(b){try{if(typeof CompressionStream!=='function')return null;const cs=new CompressionStream('deflate-raw');const out=await new Response(new Blob([b]).stream().pipeThrough(cs)).arrayBuffer();return new Uint8Array(out);}catch(_){return null;}}
// Minimal ZIP writer for .docx / .xlsx / multi-file CSV: one local header, data and central-directory
// entry per file (UTF-8 names flag set), deflated only when that makes the entry smaller.
async function makeZip(files){const parts=[],central=[];let off=0;const dt=new Date();const dosT=(dt.getHours()<<11)|(dt.getMinutes()<<5)|(dt.getSeconds()>>1),dosD=((dt.getFullYear()-1980)<<9)|((dt.getMonth()+1)<<5)|dt.getDate();
  for(const[name,data]of files){const raw=enc(data),nameB=enc(name),crc=crc32(raw);const z=raw.length>256?await deflateRaw(raw):null;const use=z&&z.length<raw.length;const body=use?z:raw;
    const h=new DataView(new ArrayBuffer(30));h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,use?8:0,true);h.setUint16(10,dosT,true);h.setUint16(12,dosD,true);h.setUint32(14,crc,true);h.setUint32(18,body.length,true);h.setUint32(22,raw.length,true);h.setUint16(26,nameB.length,true);h.setUint16(28,0,true);
    parts.push(new Uint8Array(h.buffer),nameB,body);
    const c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,use?8:0,true);c.setUint16(12,dosT,true);c.setUint16(14,dosD,true);c.setUint32(16,crc,true);c.setUint32(20,body.length,true);c.setUint32(24,raw.length,true);c.setUint16(28,nameB.length,true);c.setUint32(42,off,true);
    central.push(new Uint8Array(c.buffer),nameB);off+=30+nameB.length+body.length;}
  const cdSize=central.reduce((a,b)=>a+b.length,0);const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cdSize,true);e.setUint32(16,off,true);
  return new Blob([...parts,...central,new Uint8Array(e.buffer)]);}
// XML escape that also drops characters XML 1.0 does not allow.
const xe=s=>cleanText(s??'',1e9).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
// Paper sizes in PDF points (1/72 inch): US Letter and A4.
const PAPER={letter:[612,792],a4:[595.28,841.89]};

/* ---------- HTML (also the preview) ---------- */
// Stand-alone HTML report (also the live preview): inline CSS, tables, and pictures as data URIs.
function rptHTML(R,forFile){const css=`body{font:14px/1.5 "IBM Plex Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:#17202b;margin:0;padding:28px max(16px,4vw);background:#fff}h1{font:600 26px/1.2 "IBM Plex Sans Condensed",system-ui,sans-serif;margin:0 0 4px}.meta{color:#5f6b7c;margin:0 0 20px;font-size:13px}
h2{font:600 17px/1.3 "IBM Plex Sans Condensed",system-ui,sans-serif;margin:26px 0 8px;border-bottom:2px solid #2457c5;padding-bottom:4px}.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:12.5px}th,td{text-align:left;padding:5px 8px;border:1px solid #d3dae3;vertical-align:top}th{background:#edf0f4;font-weight:600}tr:nth-child(even) td{background:#fafbfc}
.kv td:first-child{font-weight:600;width:34%}figure{margin:10px 0 18px}figure img{max-width:100%;border:1px solid #d3dae3}figcaption{font-size:12px;color:#5f6b7c}.empty{color:#5f6b7c;font-style:italic}.foot{color:#5f6b7c;font-size:12px;margin:6px 0 0}`;
  const body=`<h1>${xe(R.title)}</h1><p class="meta">${xe([R.doc&&R.doc!==R.title?R.doc:'',R.scope,R.date,R.by?'Prepared by '+R.by:''].filter(Boolean).join(' · '))}</p>`+R.sections.map(s=>`<h2>${xe(s.title)}</h2>`+(s.images?s.images.map(im=>im.none?`<p class="empty">${xe(im.none)}</p>`:`<figure>${im.png?`<img alt="${xe(im.caption)}" src="data:image/png;base64,${u8b64(im.png)}">`:`<div class="empty">Picture of “${xe(im.caption)}” is added when you export.</div>`}<figcaption>${xe(im.caption)}</figcaption></figure>`).join(''):
    s.rows.length?`<div class="tw"><table${s.kv?' class="kv"':''}>${s.kv?'':`<thead><tr>${s.cols.map(c=>`<th>${xe(c)}</th>`).join('')}</tr></thead>`}<tbody>${s.rows.map(r=>`<tr>${r.map(v=>`<td>${xe(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${s.foot?`<p class="foot">${xe(s.foot)}</p>`:''}`:'<p class="empty">Nothing to list.</p>')).join('');
  return forFile?`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${xe(R.title)}</title><style>${css}</style></head><body>${body}</body></html>`:{css,body};}
function u8b64(u8){let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s);}

/* ---------- CSV / Markdown / JSON ---------- */
const csvCell=v=>csvq(v);   // jb_import.js: also defuses spreadsheet formulas
// One CSV per table section (zipped together when there are several).
function rptCSVfiles(R){return R.sections.filter(s=>s.rows).map(s=>[s.title.replace(/[^\w&]+/g,'-').replace(/^-|-$/g,'').toLowerCase()+'.csv','\ufeff'+[s.cols.map(csvCell).join(','),...s.rows.map(r=>r.map(csvCell).join(','))].join('\r\n')]);}
function rptMD(R){const md=v=>mdText(v).replace(/\n/g,'<br>');return`# ${mdText(R.title,1)}\n\n${mdText([R.doc&&R.doc!==R.title?R.doc:'',R.scope,R.date,R.by?'Prepared by '+R.by:''].filter(Boolean).join(' · '),1)}\n\n`+R.sections.map(s=>`## ${s.title}\n\n`+(s.images?s.images.map(im=>im.none?`_${mdText(im.none,1)}_`:`*Picture: ${mdText(im.caption,1)} (see the PDF, Word or HTML export)*`).join('\n\n'):s.rows.length?`| ${s.cols.map(md).join(' | ')} |\n|${s.cols.map(()=>' --- ').join('|')}|\n`+s.rows.map(r=>`| ${r.map(md).join(' | ')} |`).join('\n')+(s.foot?'\n\n'+s.foot:''):'_Nothing to list._')).join('\n\n')+'\n';}
function rptJSON(R){return JSON.stringify({title:R.title,document:R.doc,scope:R.scope,generated:new Date().toISOString(),preparedBy:R.by||undefined,sections:R.sections.filter(s=>s.rows).map(s=>({title:s.title,columns:s.cols,rows:s.rows.map(r=>Object.fromEntries(s.cols.map((c,i)=>[c,r[i]])))}))},null,1);}

/* ---------- RTF ---------- */
// RTF-escape text: \ { } escaped, non-ASCII as \uN with a ? fallback (signed 16-bit as RTF requires).
function rtfText(s){let o='';for(const ch of String(s)){const c=ch.codePointAt(0);if(ch==='\\'||ch==='{'||ch==='}')o+='\\'+ch;else if(ch==='\n')o+='\\line ';else if(c<128)o+=ch;else if(c<0x10000)o+=`\\u${c>32767?c-65536:c}?`;else{const h=0xD800+((c-0x10000)>>10),l=0xDC00+((c-0x10000)&0x3FF);o+=`\\u${h-65536}?\\u${l-65536}?`;}}return o;}
function hex(u8){let s='';for(let i=0;i<u8.length;i++){s+=(u8[i]<16?'0':'')+u8[i].toString(16);if(i%64===63)s+='\n';}return s;}
// RTF document with real tables (\trowd / \cell) and pictures as hex PNG.
function rptRTF(R){const[pw,ph]=PAPER[RPT.paper]||PAPER.letter;const land=RPT.orient==='landscape';const W=Math.round((land?ph:pw)*20),H=Math.round((land?pw:ph)*20),M=1080;const usable=W-2*M;
  let o=`{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1{\\fonttbl{\\f0\\fswiss Helvetica;}}{\\colortbl;\\red23\\green32\\blue43;\\red36\\green87\\blue197;\\red237\\green240\\blue244;\\red95\\green107\\blue124;}\\paperw${W}\\paperh${H}${land?'\\landscape':''}\\margl${M}\\margr${M}\\margt${M}\\margb${M}\\fs20\n`;
  o+=`{\\pard\\sa60\\b\\fs40\\cf1 ${rtfText(R.title)}\\par}{\\pard\\sa240\\fs18\\cf4 ${rtfText([R.doc&&R.doc!==R.title?R.doc:'',R.scope,R.date,R.by?'Prepared by '+R.by:''].filter(Boolean).join(' · '))}\\par}\n`;
  for(const s of R.sections){o+=`{\\pard\\keepn\\sb240\\sa120\\b\\fs28\\cf2 ${rtfText(s.title)}\\par}\n`;
    if(s.images){for(const im of s.images){if(im.none)o+=`{\\pard\\i\\cf4 ${rtfText(im.none)}\\par}\n`;if(!im.png)continue;const tw=Math.min(usable,im.w*15),th=Math.round(tw*im.h/im.w);o+=`{\\pard\\qc{\\pict\\pngblip\\picw${im.w}\\pich${im.h}\\picwgoal${Math.round(tw)}\\pichgoal${th}\n${hex(im.png)}}\\par}{\\pard\\qc\\sa200\\fs16\\cf4 ${rtfText(im.caption)}\\par}\n`;}continue;}
    if(!s.rows.length){o+=`{\\pard\\i\\cf4 Nothing to list.\\par}\n`;continue;}
    const n=s.cols.length;const fit=colWidths(s,usable/20),widths=fit.w.map(w=>Math.round(w*20)),fs=Math.round(fit.fs*2);let acc=0;const cx=widths.map(w=>acc+=w);
    const row=(cells,head)=>`\\trowd\\trgaph80\\trleft0${head?'\\trhdr':''}\\trkeep`+cx.map(x=>`${head?'\\clcbpat3':''}\\clbrdrt\\brdrs\\brdrw5\\clbrdrl\\brdrs\\brdrw5\\clbrdrb\\brdrs\\brdrw5\\clbrdrr\\brdrs\\brdrw5\\cellx${x}`).join('')+'\n'+cells.map(v=>`\\pard\\intbl\\plain\\fs${fs}${head?'\\b':''} ${rtfText(v)}\\cell`).join('')+'\\row\n';
    if(!s.kv)o+=row(s.cols,true);for(const r of s.rows)o+=row(r,false);o+=s.foot?`{\\pard\\sb60\\sa120\\fs16\\cf4 ${rtfText(s.foot)}\\par}\n`:'\\pard\\par\n';}
  return o+'}';}

/* ---------- column widths shared by PDF / RTF / Word ---------- */
// Helvetica advance widths (per 1000 em) for layout, since the PDF uses the standard Helvetica font
// without embedding it. tw() measures text with them.
const HELV=(()=>{const w={};const set=(chars,v)=>{for(const c of chars)w[c]=v;};set(' !,./:;I[\\]fijlt',278);set('"',355);set('#$0123456789?L_abdeghnopqu',556);set('%',889);set('&ABEKPSVXY',667);set("'",191);set('()-`r',333);set('*',389);set('+<=>~',584);set('@',1015);
  set('CDHNRUw',722);set('FTZ',611);set('GOQ',778);set('J',500);set('M',833);set('W',944);set('^',469);set('ckvxyzs',500);set('m',833);set('{}',334);set('|',260);w.f=278;w.t=278;w.r=333;w.i=222;w.j=222;w.l=222;return w;})();
function tw(s,size,bold){s=String(s);if(!pdfHas(s)){mctx.font=`${bold?700:400} ${size}px Helvetica,Arial,sans-serif`;mfont='';return mctx.measureText(s).width;}let t=0;for(const ch of s)t+=(HELV[ch]||556)*(bold?1.06:1);return t*size/1000;}
// Column widths and font size shared by PDF, RTF and Word. A column is at least as wide as its longest word, so
// addresses stay on one line; when many columns do not leave room for that, the text gets smaller (down to 6 pt).
// The space that is left goes to the columns with longer texts (first 300 rows, each cell capped).
function colWidths(s,total){if(s.kv)return{w:[total*.34,total*.66],fs:8.5};const n=s.cols.length,pad=10,word=(v,b)=>Math.max(0,...String(v).slice(0,400).split(/\s+/).map(x=>tw(x.slice(0,60),8.5,b)));
  const rows=s.rows.slice(0,300),min=s.cols.map((c,i)=>rows.reduce((m,r)=>Math.max(m,Math.min(word(r[i]),100)),word(c,true)+1)),need=s.cols.map((c,i)=>rows.reduce((m,r)=>Math.max(m,Math.min(tw(String(r[i]).slice(0,200),8.5),220)),Math.max(min[i],tw(c,8.5,true))));
  const sum=a=>a.reduce((x,y)=>x+y,0),room=total-pad*n;if(sum(need)<=room)return{w:need.map(x=>x*room/sum(need)+pad),fs:8.5};
  if(sum(min)>room){const k=room/sum(min);return{w:min.map(x=>x*k+pad),fs:Math.max(6,Math.floor(85*k)/10)};}
  const k=(room-sum(min))/(sum(need)-sum(min));return{w:min.map((x,i)=>x+(need[i]-x)*k+pad),fs:8.5};}

/* ---------- PDF (Helvetica, WinAnsi; other scripts as pictures of text; tables with repeated headers) ---------- */
// Unicode -> Windows-1252 codes for the characters WinAnsiEncoding has above 127.
const WIN={'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159};
// ASCII stand-ins for symbols the standard PDF fonts lack (arrows, check marks…).
const PDF_SUB={'→':'->','←':'<-','↔':'<->','↑':'^','●':'x','✓':'v','≥':'>=','≤':'<=','×':'x'};
// Encode text for a PDF string: substitutions, WinAnsi codes, escaped ( ) \, octal escapes above
// 126, and ? for anything else outside the encoding (such text is drawn by glyphs() instead).
function pdfStr(s){let o='';for(let ch of String(s)){if(PDF_SUB[ch]){o+=PDF_SUB[ch];continue;}let c=ch.codePointAt(0);if(WIN[ch])c=WIN[ch];else if(c>255){o+='?';continue;}
    if(ch==='('||ch===')'||ch==='\\')o+='\\'+ch;else if(c<32)o+=' ';else if(c>126)o+='\\'+c.toString(8).padStart(3,'0');else o+=ch;}return o;}
// Can the standard fonts show all of this text? Polish, Greek, Cyrillic, Chinese, Arabic, emoji… they cannot.
function pdfHas(s){for(const ch of s)if(ch>'\xff'&&!PDF_SUB[ch]&&!WIN[ch])return false;return true;}
// Text outside those fonts: UTF-16 in hexadecimal, for the title and for searching and copying.
const pdfUni=s=>{let o='FEFF';for(let i=0;i<s.length;i++)o+=s.charCodeAt(i).toString(16).padStart(4,'0');return`<${o}>`;};
// Word-wrap text to a width with the Helvetica metrics, splitting words longer than a line.
const rptWrap=(s,width,size,bold)=>wrapWith(s,width,size,x=>tw(x,size,bold));
// One line of text as a picture, drawn with the fonts of this computer at 288 dpi: colour and transparency.
// Plain text has one colour, so a single pixel is enough for it; emoji bring their own.
let glyphCtx=null;
function glyphs(s,size,bold,col){const K=4,x=glyphCtx||(glyphCtx=document.createElement('canvas').getContext('2d',{willReadFrequently:true})),c=x.canvas,font=`${bold?700:400} ${size*K}px Helvetica,Arial,sans-serif`;x.font=font;
  const w=c.width=Math.min(8000,Math.ceil(x.measureText(s).width)+2*K),h=c.height=Math.ceil(size*K*1.7),rgb=col.split(' ').map(v=>Math.round(v*255));x.font=font;x.fillStyle=`rgb(${rgb})`;x.fillText(s,K,size*K*1.2);
  const d=x.getImageData(0,0,w,h).data,alpha=new Uint8Array(w*h);let own=false;for(let i=0;i<alpha.length;i++){alpha[i]=d[i*4+3];if(alpha[i]===255&&Math.abs(d[i*4]-rgb[0])+Math.abs(d[i*4+1]-rgb[1])+Math.abs(d[i*4+2]-rgb[2])>12)own=true;}
  let px=new Uint8Array(rgb);if(own){px=new Uint8Array(w*h*3);for(let i=0;i<alpha.length;i++)px.set(d.subarray(i*4,i*4+3),i*3);}
  return{w,h,own,px,alpha,pw:w/K,ph:h/K,dx:1,dy:h/K-size*1.2};}
const deflate=async u=>{if(u.length<64)return{bytes:u,dict:''};try{return{bytes:new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()),dict:'/Filter /FlateDecode '};}catch(e){return{bytes:u,dict:''};}};
// Pictures go into the PDF as JPEG (DCTDecode needs no extra decoder): the PNG is flattened onto
// white and re-encoded at quality 0.9.
async function jpegOf(blob){const bm=await createImageBitmap(blob);const c=document.createElement('canvas');c.width=bm.width;c.height=bm.height;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(bm,0,0);
  const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));return{bytes:new Uint8Array(await b.arrayBuffer()),w:bm.width,h:bm.height};}
// PDF 1.4 writer: pages of text operators with Helvetica / Helvetica-Bold, tables that break across
// pages with the header row repeated, zebra rows, pictures scaled to fit, a footer with the title
// and page numbers, document info, and a correct cross-reference table.
async function rptPDF(R){const[pw0,ph0]=PAPER[RPT.paper]||PAPER.letter;const land=RPT.orient==='landscape';const PW=land?ph0:pw0,PH=land?pw0:ph0,M=40,UW=PW-2*M;
  const pages=[];let cur=null,y=0;const newPage=()=>{cur={ops:[],imgs:[],glyphs:new Set()};pages.push(cur);y=PH-M;};newPage();
  const C={ink:'0.09 0.125 0.17',muted:'0.37 0.42 0.49',accent:'0.14 0.34 0.77',line:'0.83 0.85 0.89',head:'0.93 0.94 0.96',zebra:'0.98 0.984 0.988'};
  // Text in other scripts is a picture with invisible text behind it, so it can be searched and copied.
  const gl=new Map(),glObjs=[];
  const text=(s,x,yy,size,bold,col=C.ink,page=cur)=>{s=String(s);const at=`${x.toFixed(2)} ${yy.toFixed(2)} Td`;if(pdfHas(s)){page.ops.push(`BT /${bold?'F2':'F1'} ${size} Tf ${col} rg ${at} (${pdfStr(s)}) Tj ET`);return;}
    const key=[size,bold,col,s].join('|');let g=gl.get(key);if(!g){const p=glyphs(s,size,bold,col);g={id:glObjs.length,pw:p.pw,ph:p.ph,dx:p.dx,dy:p.dy};gl.set(key,g);glObjs.push((async()=>({w:p.w,h:p.h,own:p.own,px:await deflate(p.px),alpha:await deflate(p.alpha)}))());}
    page.glyphs.add(g.id);page.ops.push(`/Span << /ActualText ${pdfUni(s)} >> BDC q BT 3 Tr /F1 ${size} Tf ${at} (${'?'.repeat(Math.max(1,Math.round(g.pw/size/.556)))}) Tj ET ${g.pw.toFixed(2)} 0 0 ${g.ph.toFixed(2)} ${(x-g.dx).toFixed(2)} ${(yy-g.dy).toFixed(2)} cm /Tx${g.id} Do Q EMC`);};
  const cut=(s,width,size)=>{const l=rptWrap(String(s).replace(/\n/g,' '),width,size);return l.length>1?l[0].slice(0,-1)+'…':l[0];};
  const rect=(x,yy,w,h,fill,stroke)=>cur.ops.push(`${fill?fill+' rg ':''}${stroke?stroke+' RG 0.5 w ':''}${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re ${fill&&stroke?'B':fill?'f':'S'}`);
  const ensure=h=>{if(y-h<M+18){newPage();return true;}return false;};
  for(const l of rptWrap(R.title,UW,20,true)){text(l,M,y-20,20,true);y-=24;}y-=6;const meta=[R.doc&&R.doc!==R.title?R.doc:'',R.scope,R.date,R.by?'Prepared by '+R.by:''].filter(Boolean).join('  ·  ');for(const l of rptWrap(meta,UW,9,false)){text(l,M,y-10,9,false,C.muted);y-=13;}y-=8;
  const imgObjs=[];
  // A picture and its caption. room: how much is left for the picture itself.
  const CAP=20,LOW=M+18,HEAD=28,sized=async im=>{const j=await jpegOf(im.blob);let w=UW,h=w*j.h/j.w;const maxH=PH-2*M-60;if(h>maxH){h=maxH;w=h*j.w/j.h;}return{j,w,h};};
  for(const s of R.sections){let first=null;
    // The first picture stays with its heading: it gets smaller when at least half of its size is left, otherwise both go to the next page.
    if(s.images&&s.images[0]&&s.images[0].blob){first=await sized(s.images[0]);const room=()=>y-HEAD-CAP-LOW;if(room()<first.h/2)newPage();const k=Math.min(1,room()/first.h);first.w*=k;first.h*=k;}
    else ensure(s.rows&&s.rows.length?110:60);
    text(s.title,M,y-14,13,true,C.accent);cur.ops.push(`${C.accent} RG 1.2 w ${M} ${(y-19).toFixed(2)} m ${M+UW} ${(y-19).toFixed(2)} l S`);y-=28;
    if(s.images){for(const im of s.images){if(im.none){ensure(20);text(cut(im.none,UW,9.5),M,y-10,9.5,false,C.muted);y-=20;}if(!im.blob)continue;const own=im===s.images[0],{j,w,h}=own?first:await sized(im);if(!own)ensure(h+CAP);const id=imgObjs.length;imgObjs.push(j);cur.imgs.push(id);
        cur.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${(M+(UW-w)/2).toFixed(2)} ${(y-h).toFixed(2)} cm /Im${id} Do Q`);y-=h+4;text(cut(im.caption,UW,8.5),M,y-9,8.5,false,C.muted);y-=20;}continue;}
    if(!s.rows.length){text('Nothing to list.',M,y-10,9.5,false,C.muted);y-=20;continue;}
    const{w:W,fs}=colWidths(s,UW),lh=fs+2,pad=4,floor=M+18;
    const part=(lines,from,to,head,zebra)=>{const h=(to-from)*lh+2*pad;let x=M;lines.forEach((l,i)=>{rect(x,y-h,W[i],h,head?C.head:zebra?C.zebra:null,C.line);l.slice(from,to).forEach((t,k)=>t&&text(t,x+pad,y-pad-fs-k*lh+1.5,fs,head||(s.kv&&i===0)));x+=W[i];});y-=h;};
    const wrapRow=(cells,head)=>cells.map((v,i)=>rptWrap(v,W[i]-2*pad,fs,head||(s.kv&&i===0)));const headLines=s.kv?null:wrapRow(s.cols,true),headH=headLines?Math.max(...headLines.map(l=>l.length))*lh+2*pad:0;
    const header=()=>{if(headLines)part(headLines,0,Math.max(...headLines.map(l=>l.length)),true);},next=()=>{newPage();header();};header();
    // A row stays together if it fits on a page; a taller one goes on across pages.
    s.rows.forEach((r,ri)=>{const lines=wrapRow(r,false),n=Math.max(...lines.map(l=>l.length)),h=n*lh+2*pad;if(y-h<floor&&(PH-M-headH-h>=floor||y-4*lh<floor))next();
      for(let k=0;k<n;){const to=Math.min(n,k+Math.max(1,Math.floor((y-floor-2*pad)/lh)));part(lines,k,to,false,ri%2===1);k=to;if(k<n)next();}});if(s.foot){const L=rptWrap(s.foot,UW,8,false);ensure(L.length*11+4);for(const l of L){text(l,M,y-12,8,false,C.muted);y-=11;}}y-=14;}
  pages.forEach((p,i)=>{text(cut(R.title,UW-80,8),M,M-14,8,false,C.muted,p);text(`Page ${i+1} of ${pages.length}`,PW-M-60,M-14,8,false,C.muted,p);});
  /* serialise */
  const objs=[];const add=s=>{objs.push(s);return objs.length;};const font1=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),font2=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const imgIds=imgObjs.map(j=>add({stream:j.bytes,dict:`<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${j.bytes.length} >>`}));
  const glIds=[];for(const p of glObjs){const g=await p,img=(o,w,h,cs,more)=>add({stream:o.bytes,dict:`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /${cs} /BitsPerComponent 8 ${o.dict}${more}/Length ${o.bytes.length} >>`});
    const m=img(g.alpha,g.w,g.h,'DeviceGray','');glIds.push(img(g.px,g.own?g.w:1,g.own?g.h:1,'DeviceRGB',`/SMask ${m} 0 R `));}
  const pagesId=objs.length+1+pages.length*2;const kids=[];
  pages.forEach(pg_=>{const content=enc(pg_.ops.join('\n'));const cid=add({stream:content,dict:`<< /Length ${content.length} >>`});
    const xs=[...pg_.imgs.map(k=>`/Im${k} ${imgIds[k]} 0 R`),...[...pg_.glyphs].map(k=>`/Tx${k} ${glIds[k]} 0 R`)],xo=xs.length?`/XObject << ${xs.join(' ')} >>`:'';
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW.toFixed(2)} ${PH.toFixed(2)}] /Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> ${xo} >> /Contents ${cid} 0 R >>`));});
  add(`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`);
  const info=add(`<< /Title ${/^[ -~]*$/.test(R.title)?`(${pdfStr(R.title)})`:pdfUni(String(R.title))} /Producer (VisionChart) /Creator (VisionChart report builder) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g,'').slice(0,14)}Z) >>`);const cat=add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  const chunks=[enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];let off=chunks[0].length;const xref=[];
  objs.forEach((o,i)=>{xref.push(off);let b;if(typeof o==='string')b=[enc(`${i+1} 0 obj\n${o}\nendobj\n`)];else b=[enc(`${i+1} 0 obj\n${o.dict}\nstream\n`),o.stream,enc('\nendstream\nendobj\n')];b.forEach(x=>{chunks.push(x);off+=x.length;});});
  const xs=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+xref.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objs.length+1} /Root ${cat} 0 R /Info ${info} 0 R >>\nstartxref\n${off}\n%%EOF\n`;chunks.push(enc(xs));
  return new Blob(chunks,{type:'application/pdf'});}

/* ---------- Word (.docx) ---------- */
// Word (.docx) writer: document.xml with headings, tables with a repeating header row, pictures as
// inline drawings, the page size and orientation, plus styles, relationships and content types,
// zipped.
async function rptDOCX(R){const[pw0,ph0]=PAPER[RPT.paper]||PAPER.letter;const land=RPT.orient==='landscape';const W=Math.round((land?ph0:pw0)*20),H=Math.round((land?pw0:ph0)*20),M=1080,usable=W-2*M;
  const run=(t,o={})=>{const parts=String(t).split('\n');return parts.map((x,i)=>`<w:r>${o.b||o.c||o.sz?`<w:rPr>${o.b?'<w:b/>':''}${o.c?`<w:color w:val="${o.c}"/>`:''}${o.sz?`<w:sz w:val="${o.sz}"/>`:''}</w:rPr>`:''}${i?'<w:br/>':''}<w:t xml:space="preserve">${xe(x)}</w:t></w:r>`).join('');};
  const para=(t,style,o)=>`<w:p>${style?`<w:pPr><w:pStyle w:val="${style}"/></w:pPr>`:''}${run(t,o)}</w:p>`;
  const media=[],rels=[];let body=para(R.title,'Title')+para([R.doc&&R.doc!==R.title?R.doc:'',R.scope,R.date,R.by?'Prepared by '+R.by:''].filter(Boolean).join(' · '),'Subtitle');
  for(const s of R.sections){body+=para(s.title,'Heading1');
    if(s.images){for(const im of s.images){if(im.none)body+=para(im.none,null,{c:'5F6B7C'});if(!im.png)continue;const k=media.length+1;media.push([`word/media/image${k}.png`,im.png]);rels.push(`<Relationship Id="rIdImg${k}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${k}.png"/>`);
        const cx=Math.round(Math.min(usable/20,im.w*.75)*12700),cy=Math.round(cx*im.h/im.w);
        body+=`<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${k}" name="Picture ${k}" descr="${xe(im.caption)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${k}" name="image${k}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${k}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`+para(im.caption,'Caption');}continue;}
    if(!s.rows.length){body+=para('Nothing to list.',null,{c:'5F6B7C'});continue;}
    const fit=colWidths(s,usable/20),widths=fit.w.map(w=>Math.round(w*20)),sz=Math.round(fit.fs*2);const cell=(v,w,head,bold)=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${head?'<w:shd w:val="clear" w:color="auto" w:fill="EDF0F4"/>':''}</w:tcPr><w:p><w:pPr><w:spacing w:before="20" w:after="20"/></w:pPr>${run(v,{b:head||bold,sz})}</w:p></w:tc>`;
    body+=`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${usable}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(b=>`<w:${b} w:val="single" w:sz="4" w:space="0" w:color="D3DAE3"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map(w=>`<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`+
      (s.kv?'':`<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${s.cols.map((c,i)=>cell(c,widths[i],true)).join('')}</w:tr>`)+s.rows.map(r=>`<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((v,i)=>cell(v,widths[i],false,s.kv&&i===0)).join('')}</w:tr>`).join('')+`</w:tbl>`+(s.foot?para(s.foot,null,{c:'5F6B7C',sz:16}):para(''));}
  body+=`<w:sectPr><w:pgSz w:w="${W}" w:h="${H}"${land?' w:orient="landscape"':''}/><w:pgMar w:top="${M}" w:right="${M}" w:bottom="${M}" w:left="${M}" w:header="540" w:footer="540" w:gutter="0"/></w:sectPr>`;
  const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
  const docx=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}</w:body></w:document>`;
  const st=(id,name,rpr,ppr='',based='Normal')=>`<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="${based}"/><w:next w:val="Normal"/><w:qFormat/>${ppr?`<w:pPr>${ppr}</w:pPr>`:''}<w:rPr>${rpr}</w:rPr></w:style>`;
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:color w:val="17202B"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${st('Title','Title','<w:b/><w:sz w:val="44"/>','<w:spacing w:after="60"/>')}${st('Subtitle','Subtitle','<w:color w:val="5F6B7C"/><w:sz w:val="18"/>','<w:spacing w:after="280"/>')}${st('Heading1','heading 1','<w:b/><w:color w:val="2457C5"/><w:sz w:val="28"/>','<w:keepNext/><w:spacing w:before="320" w:after="120"/><w:outlineLvl w:val="0"/><w:pBdr><w:bottom w:val="single" w:sz="8" w:space="2" w:color="2457C5"/></w:pBdr>')}${st('Caption','caption','<w:i/><w:color w:val="5F6B7C"/><w:sz w:val="16"/>','<w:jc w:val="center"/>')}
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="D3DAE3"/></w:tblBorders></w:tblPr></w:style></w:styles>`;
  const files=[['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`],
    ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`],
    ['word/_rels/document.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels.join('')}</Relationships>`],
    ['word/document.xml',docx],['word/styles.xml',styles],
    ['docProps/core.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe(R.title)}</dc:title>${R.by?`<dc:creator>${xe(R.by)}</dc:creator>`:''}<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0,19)}Z</dcterms:created></cp:coreProperties>`],
    ['docProps/app.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>VisionChart</Application></Properties>`],...media];
  return makeZip(files);}

/* ---------- Excel (.xlsx): one sheet per section ---------- */
// Excel (.xlsx) writer: one sheet per table section (names made unique and limited to the 31
// characters Excel allows), a bold header row, column widths from the content, and numbers stored as
// numbers except values with a leading zero or 15 or more digits (kept as text so nothing is lost).
async function rptXLSX(R){const secs=R.sections.filter(s=>s.rows);const used=new Set();const sheetName=t=>{let n=t.replace(/[\[\]:*?\/\\]/g,' ').slice(0,31).trim()||'Sheet';let k=n,i=2;while(used.has(k.toLowerCase()))k=n.slice(0,28)+' '+i++;used.add(k.toLowerCase());return k;};
  const colL=i=>{let s='';i++;while(i){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26);}return s;};
  const cellXML=(v,r,c,head)=>{const ref=colL(c)+(r+1);const num=!head&&/^-?\d+(\.\d+)?$/.test(v)&&v.length<15&&String(+v)===String(v);   // "1.10" and "007" stay text
    if(v.length>32767)v=v.slice(0,32700).replace(/[\ud800-\udbff]$/,'')+'… (cut: Excel allows 32,767 characters per cell)';return num?`<c r="${ref}"><v>${v}</v></c>`:`<c r="${ref}" t="inlineStr"${head?' s="1"':''}><is><t xml:space="preserve">${xe(v)}</t></is></c>`;};
  const sheets=secs.map(s=>{const rows=[...(s.kv?[]:[s.cols]),...s.rows];const widths=s.cols.map((c,i)=>Math.min(60,Math.max(8,...rows.slice(0,400).map(r=>String(r[i]??'').length+2))));
    const xml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0">${s.kv?'':'<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'}</sheetView></sheetViews><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.map((r,ri)=>`<row r="${ri+1}">${r.map((v,ci)=>cellXML(String(v??''),ri,ci,!s.kv&&ri===0)).join('')}</row>`).join('')}${s.foot?`<row r="${rows.length+2}">${cellXML(s.foot,rows.length+1,0,false)}</row>`:''}</sheetData>${!s.kv&&rows.length>1?`<autoFilter ref="A1:${colL(s.cols.length-1)}${rows.length}"/>`:''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="${RPT.paper==='a4'?9:1}" orientation="${RPT.orient}" fitToWidth="1" fitToHeight="0"/></worksheet>`;return{name:sheetName(s.title),xml,filter:!s.kv&&rows.length>1?`$A$1:$${colL(s.cols.length-1)}$${rows.length}`:''};});
  if(!sheets.length)sheets.push({name:'Report',xml:`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>No tables selected</t></is></c></row></sheetData></worksheet>`});
  const files=[['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${xe(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets>${sheets.some(s=>s.filter)?`<definedNames>${sheets.map((s,i)=>s.filter?`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${xe(s.name.replace(/'/g,"''"))}'!${s.filter}</definedName>`:'').join('')}</definedNames>`:''}</workbook>`],
    ['xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDF0F4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s,i)=>[`xl/worksheets/sheet${i+1}.xml`,s.xml])];
  return makeZip(files);}

/* ---------- the builder dialog ---------- */
const RPT_FORMATS=[['pdf','PDF','.pdf'],['docx','Word','.docx'],['rtf','RTF','.rtf'],['xlsx','Excel','.xlsx'],['html','HTML','.html'],['csv','CSV','.csv / .zip'],['md','Markdown','.md'],['json','JSON','.json']];
// RTF is only offered for saving in the standalone file (a host's download capability may not
// accept it).
const rptCanSave=f=>STANDALONE||f!=='rtf';
// Build the report in the chosen format and save it. The last result is kept on
// window.__lastReport for automated checks.
async function exportReport(){const fmt=RPT.format;if(!rptCanSave(fmt)){toast('RTF downloads work in the offline file. Pick Word for a document you can edit here.');return;}
  const R=await buildReport(['pdf','docx','rtf','html'].includes(fmt));const base=slug(R.title||'report');let name,data;
  if(fmt==='pdf'){name=base+'.pdf';data=await rptPDF(R);}else if(fmt==='docx'){name=base+'.docx';data=await rptDOCX(R);}else if(fmt==='rtf'){name=base+'.rtf';data=new Blob([rptRTF(R)],{type:'application/rtf'});}
  else if(fmt==='xlsx'){name=base+'.xlsx';data=await rptXLSX(R);}else if(fmt==='html'){name=base+'.html';data=rptHTML(R,true);}else if(fmt==='md'){name=base+'.md';data=rptMD(R);}else if(fmt==='json'){name=base+'.json';data=rptJSON(R);}
  else{const f=rptCSVfiles(R);if(f.length===1){name=base+'-'+f[0][0];data=f[0][1];}else{name=base+'-csv.zip';data=await makeZip(f);}}
  window.__lastReport={name,data,model:R};await offer(name,data);return{name,data};}
function rptColsHTML(s){const want=new Set(colsOf(s).map(c=>c[0]));const so=RPT.sort[s.id]||{};const cols=colsFor(s);
  return`<div class="rcols">${cols.map(c=>`<label class="rchip"><input type="checkbox" data-rcol="${s.id}|${c[0]}"${want.has(c[0])?' checked':''}> ${xe(c[1])}</label>`).join('')}</div>
   ${s.kv?'':`<div class="rsort"><span>Sort by</span><select data-rsort="${s.id}" aria-label="Sort ${xe(s.name)} by"><option value="">Diagram order</option>${cols.map(c=>`<option value="${c[0]}"${so.col===c[0]?' selected':''}>${xe(c[1])}</option>`).join('')}</select><select data-rdir="${s.id}" aria-label="Sort direction of ${xe(s.name)}"><option value="asc"${so.dir!=='desc'?' selected':''}>A → Z</option><option value="desc"${so.dir==='desc'?' selected':''}>Z → A</option></select></div>`}`;}
let rptOpen=new Set();
// Report builder dialog: pages, title, author, format, paper and orientation, presets, then every section with a checkbox, row count and
// its column choices and sort; a large preview over the dialog. only: the id of the one section to start with (Export… under a list).
// The dialog stays while it is used, so nothing moves away under the pointer and the scroll position and the focus are kept.
function openReportBuilder(only){freshHidden();if(only||!sel.size)rptSel=false;
  if(rptOwn){Object.assign(RPT,rptOwn);rptOwn=null;}if(RPT_BY[only]){rptOrder();rptOwn={sections:RPT.sections,order:RPT.order};RPT.sections=[only];RPT.order=[only,...rptOwn.order.filter(id=>id!==only)];}
  let counts={};const count=()=>withRedaction('none',()=>{const S=rptScope();counts={};for(const s of RPT_SECTIONS){try{counts[s.id]=s.image?S.pages.length:s.rows(S).length;}catch(_){counts[s.id]=0;}}});count();
  const sec=id=>{const s=RPT_BY[id];const on=RPT.sections.includes(id);const open=rptOpen.has(id);
    return`<div class="rsec${on?' on':''}" data-rsec="${id}"><div class="rhead"><label class="rpick"><input type="checkbox" data-ron="${id}"${on?' checked':''}> <b>${xe(s.name)}</b> <span class="rcount">${counts[id]}${s.image?' page'+(counts[id]===1?'':'s'):' row'+(counts[id]===1?'':'s')}</span></label>
      <span class="rmove"><button class="ibtn" data-rup="${id}" title="Move up" aria-label="Move ${xe(s.name)} up"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button><button class="ibtn" data-rdown="${id}" title="Move down" aria-label="Move ${xe(s.name)} down"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button></span>
      ${s.image?'':`<button class="btn rcolbtn" data-rexp="${id}" aria-expanded="${open}">${colsOf(s).length} of ${colsFor(s).length} columns</button>`}</div><p class="rdesc">${xe(s.desc)}</p>${open&&!s.image?rptColsHTML(s):''}</div>`;};
  const secs=()=>rptOrder().map(sec).join('');
  const d=openDialog('Report builder',`${scopeBar(RPT.scope,{sel:true})}<div class="rwrap"><div class="rleft"><div class="rpre"><span>Start from</span>${Object.keys(RPT_PRESETS).map(k=>`<button class="btn" data-rpre="${xe(k)}">${xe(k)}</button>`).join('')}</div><div class="rsecs">${secs()}</div></div>
    <div class="rright"><label class="fld"><span>Report title</span><input type="text" id="rTitle" value="${xe(RPT.title)}" placeholder="${xe(doc.title||'Network report')}"></label><label class="fld"><span>Prepared by (optional)</span><input type="text" id="rBy" value="${xe(RPT.by)}"></label>
     <div class="fld"><span>Format</span><div class="rfmts">${RPT_FORMATS.map(([k,l,x])=>`<label class="rfmt${rptCanSave(k)?'':' off'}${RPT.format===k?' on':''}"><input type="radio" name="rfmt" value="${k}"${RPT.format===k?' checked':''}${rptCanSave(k)?'':' disabled'}> <b>${l}</b><small>${x}</small></label>`).join('')}</div>${STANDALONE?'':'<small class="muted">RTF downloads work in the offline file.</small>'}</div>
     <div class="row2"><label class="fld"><span>Paper</span><select id="rPaper"><option value="letter"${RPT.paper==='letter'?' selected':''}>US Letter</option><option value="a4"${RPT.paper==='a4'?' selected':''}>A4</option></select></label><label class="fld"><span>Orientation</span><select id="rOrient"><option value="landscape"${RPT.orient==='landscape'?' selected':''}>Landscape</option><option value="portrait"${RPT.orient==='portrait'?' selected':''}>Portrait</option></select></label></div>
     <label class="fld"><span>Show empty cells as</span><input type="text" id="rEmpty" value="${xe(RPT.empty)}" placeholder="(blank)" maxlength="12"></label>
     ${shareField('rHide',()=>rptScope().pages)}
     <div class="racts"><button class="btn" id="rPrev">Preview</button><button class="btn primary" id="rGo">Export</button></div><p class="muted rnote">Files are made in your browser. Nothing is uploaded.</p></div></div>`,'','lg');
  const keep=()=>{rptSave();},find=q=>d.querySelector(q);
  // Draw the sections again in place; the control that was used keeps the focus.
  const redraw=focus=>{find('.rsecs').innerHTML=secs();const f=focus&&find(focus);if(f)f.focus();};
  // The chosen pages or what is hidden changed: other counts, perhaps another set of columns.
  const recount=()=>{count();redraw();shareInfo(find('[data-share]'));};
  d.addEventListener('change',async e=>{const t=e.target;if(t.dataset.withhidden!=null){recount();return;}
    if(t.dataset.ron){const id=t.dataset.ron,on=new Set(RPT.sections);if(t.checked)on.add(id);else on.delete(id);RPT.sections=rptOrder().filter(x=>on.has(x));t.closest('.rsec').classList.toggle('on',t.checked);keep();return;}
    if(t.dataset.rcol){const[sid,c]=t.dataset.rcol.split('|'),s=RPT_BY[sid],cur=colsOf(s).map(x=>x[0]);if(!t.checked&&cur.length<2){t.checked=true;toast('Keep at least one column');return;}
      if(c==='page')RPT.noPage=RPT.noPage.filter(x=>x!==sid).concat(t.checked?[]:[sid]);else{const on=new Set(cur);if(t.checked)on.add(c);else on.delete(c);RPT.cols[sid]=s.cols.map(x=>x[0]).filter(k=>on.has(k)&&k!=='page');}keep();redraw(`[data-rcol="${t.dataset.rcol}"]`);return;}
    if(t.dataset.rsort){RPT.sort[t.dataset.rsort]=Object.assign(RPT.sort[t.dataset.rsort]||{},{col:t.value});keep();return;}if(t.dataset.rdir){RPT.sort[t.dataset.rdir]=Object.assign(RPT.sort[t.dataset.rdir]||{},{dir:t.value});keep();return;}
    if(t.name==='rfmt'){RPT.format=t.value;d.querySelectorAll('.rfmt').forEach(l=>l.classList.toggle('on',!!l.querySelector('input:checked')));keep();return;}if(t.id==='rPaper'){RPT.paper=t.value;keep();}if(t.id==='rOrient'){RPT.orient=t.value;keep();}});
  d.addEventListener('input',e=>{const t=e.target;if(t.id==='rTitle')RPT.title=t.value;if(t.id==='rBy')RPT.by=t.value;if(t.id==='rEmpty')RPT.empty=t.value;keep();});
  d.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.repscope){RPT.scope=b.dataset.repscope;d.querySelectorAll('[data-repscope]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));const t=document.createElement('div');t.innerHTML=scopeBar(RPT.scope,{sel:true});find('[data-repwhat]').textContent=t.querySelector('[data-repwhat]').textContent;recount();return;}
    if(b.dataset.rpre){rptOwn=null;RPT.sections=RPT_PRESETS[b.dataset.rpre].slice();keep();redraw();return;}
    if(b.dataset.rexp){const id=b.dataset.rexp;rptOpen.has(id)?rptOpen.delete(id):rptOpen.add(id);redraw(`[data-rexp="${id}"]`);return;}
    if(b.dataset.rup||b.dataset.rdown){const id=b.dataset.rup||b.dataset.rdown,o=rptOrder(),i=o.indexOf(id),j=i+(b.dataset.rup?-1:1);if(j<0||j>=o.length)return;[o[i],o[j]]=[o[j],o[i]];RPT.sections=o.filter(x=>RPT.sections.includes(x));keep();redraw(`[data-${b.dataset.rup?'rup':'rdown'}="${id}"]`);return;}
    if(b.id==='rPrev'){b.disabled=true;b.textContent='Making…';try{const R=await buildReport(true);if(d.isConnected)rptPreview(d,R);}catch(err){toast('Couldn’t make the preview: '+(err.message||err));}finally{b.disabled=false;b.textContent='Preview';}return;}
    if(b.id==='rGo')rptGo(b);});}
async function rptGo(b){b.disabled=true;b.textContent='Making…';try{await exportReport();}catch(err){toast('Couldn’t make the report: '+(err.message||err));}finally{b.disabled=false;b.textContent='Export';}}
// The report as a sheet of paper over the whole dialog. Escape or the button leads back to the settings, which stay as they were.
function rptPreview(d,R){const box=d.querySelector('.dlg'),h=rptHTML(R,false),v=document.createElement('div'),back=d.querySelector('#rPrev');v.className='rpv';
  v.innerHTML=`<div class="rpvbar"><button class="btn" id="rBack">Back to the settings</button><span class="muted">The contents of the file. Where a page ends is decided when it is made.</span><button class="btn primary" id="rGo2">Export</button></div><div class="rpvpage" id="rPreview" tabindex="0" role="region" aria-label="Preview of the report"><div class="rpvsheet${RPT.orient==='portrait'?' tall':''}"></div></div>`;
  v.querySelector('.rpvsheet').attachShadow({mode:'open'}).innerHTML=`<style>:host{display:block}.pv{all:initial;display:block}${h.css.replace(/body\{/,'.pvb{')}</style><div class="pv"><div class="pvb">${h.body}</div></div>`;
  const esc_=e=>{if(!v.isConnected){window.removeEventListener('keydown',esc_,true);return;}if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();leave();}};
  const leave=()=>{window.removeEventListener('keydown',esc_,true);v.remove();box.classList.remove('previewing');back.focus();back.scrollIntoView({block:'nearest'});};
  window.addEventListener('keydown',esc_,true);v.querySelector('#rBack').onclick=leave;v.querySelector('#rGo2').onclick=e=>rptGo(e.currentTarget);
  box.classList.add('previewing');box.appendChild(v);v.querySelector('.rpvpage').focus();}
(function(){const rp=MENUS[5][1];MENUS[5][1]=()=>{const a=rp();return[{l:'Report builder (PDF, Word, Excel…)…',a:()=>openReportBuilder()},'-',...a];};})();
try{KCMDS.push({id:'reportBuilder',g:'Reports',l:'Report builder',d:[],a:()=>openReportBuilder()});KCMD.reportBuilder=KCMDS[KCMDS.length-1];rebuildKeys();}catch(_){}
const rbCSS=document.createElement('style');rbCSS.textContent=`.dlg.previewing{width:min(1240px,100%);height:calc(100vh - 32px)}.dlg.previewing>.body,.dlg.previewing>footer{display:none}.rpv{flex:1;min-height:0;display:flex;flex-direction:column}
.rpvbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 16px;border-bottom:1px solid var(--line)}.rpvbar .muted{flex:1;min-width:140px;font-size:12px}.rpvpage{flex:1;min-height:0;overflow:auto;background:var(--panel-2);padding:16px}.rpvpage:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.rpvsheet{max-width:1056px;min-height:100%;margin:0 auto;background:#fff;box-shadow:var(--shadow)}.rpvsheet.tall{max-width:816px}@media (max-width:760px){.rpvbar .muted{order:3;flex-basis:100%}.rpvpage{padding:0}.dlg.previewing{height:calc(100vh - 16px)}}@media (max-height:420px){.dlg.previewing{height:auto}.rpvpage{overflow:visible}}
.rwrap{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:16px;align-items:start}@media (max-width:760px){.rwrap{grid-template-columns:1fr}}
.rleft,.rsecs{display:grid;gap:6px;min-width:0}.rright{display:grid;gap:10px;position:sticky;top:0;min-width:0}.rpre{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:4px}.rpre span{font-size:12px;color:var(--ink-3);margin-right:4px}.rpre .btn{height:26px;font-size:12px;padding:0 8px}
.rsec{border:1px solid var(--line);border-radius:8px;padding:6px 8px;background:var(--canvas)}.rsec:not(.on){border-style:dashed}.rsec.on{border-color:var(--line-2)}.rhead{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.rpick{display:flex;align-items:center;gap:6px;flex:1;min-width:0;cursor:pointer}
.rcount{font:11px var(--f-mono);color:var(--ink-3)}.rmove{display:flex}.rmove .ibtn{width:26px;height:26px}.rmove svg{width:14px;height:14px}.rcolbtn{height:26px;font-size:12px;padding:0 8px}.rdesc{margin:2px 0 0 26px;font-size:12px;color:var(--ink-3)}
.rcols{display:flex;flex-wrap:wrap;gap:4px;margin:6px 0 4px 22px}.rchip{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--line);border-radius:999px;padding:2px 8px;font-size:12px;background:var(--panel);cursor:pointer}
.rsort{display:flex;gap:6px;align-items:center;margin:4px 0 2px 22px;font-size:12px;color:var(--ink-3)}.rsort select{height:26px;font-size:12px;max-width:150px}
.rfmts{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:4px}.rfmt{display:flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:8px;padding:5px 8px;cursor:pointer;font-size:12.5px;background:var(--canvas)}.rfmt small{margin-left:auto;color:var(--ink-3);font-family:var(--f-mono);font-size:10.5px}.rfmt.off{opacity:.5}
.rfmt.on{border-color:var(--accent);background:var(--accent-2)}.rfmt.on small{color:var(--accent-text,var(--ink-2))}.racts{display:flex;gap:8px;justify-content:flex-end}.rnote{margin:0;font-size:12px}`;document.head.appendChild(rbCSS);
