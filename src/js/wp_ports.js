/*
 * wp_ports.js — port-level patching: patch panels, switches and wall jacks with individual ports,
 * interface ports on devices, cable tracing through patch panels, and the cable & port map
 *
 * Three sources of ports share one layout engine (portLayout):
 *   portpanel shapes   patch panel, switch or wall jack faceplates (role, port count, rows, SFP
 *                      cages, naming prefix)
 *   rack devices       the patch panel and switch models listed in PORT_RACK
 *   any device         with interfaces (n.ifaces): one port per physical interface, drawn along
 *                      the top edge (ids "if:<interface id>")
 * Ports join the connection-point system from o_shapes.js (portSpec / extraPorts), so a connector
 * end stores the port id as its port and stays attached when the shape moves or is resized.
 */
/* ============================== PORT-LEVEL PATCHING: patch panels, switches, wall jacks ============================== */
/* Every port is a named connection point (p1…pN). Lines snap to a port; the faceplate shows which ports are in use;
   patch panels and wall jacks pass a run straight through, so a path can be traced end to end. */
// Rack device types that get a port faceplate: role, port count, rows and numbering order.
const PORT_RACK={patch1u:{role:'patch',ports:24,rows:1,order:'rows'},patch2u48:{role:'patch',ports:48,rows:2,order:'rows'},sw1u:{role:'switch',ports:24,rows:2,sfp:4,order:'updown'},sw1u48:{role:'switch',ports:48,rows:2,sfp:4,order:'updown'}};
const PORT_ROLES=[['patch','Patch panel'],['switch','Switch'],['jack','Wall jack / outlet']];
/* ---- where a block's name goes: a full-width band on top (panels, and rack devices with the height for it), a left strip sized to the name, or beside the rack ---- */
const LPOS_RACK=[['auto','Auto: top, else left, else beside'],['top','Top band'],['left','Left of the ports'],['beside','Beside the rack']];
// Rack devices are drawn at the rack's scale: k = actual height / (U × 20 px).
const rackKK=n=>n.h/(Math.max(1,Math.round(+(n.style||{}).u)||Math.round(n.h/20)||1)*20);
const rackFs=n=>{const s=n.style||{},k=rackKK(n);return Math.min((+s.fs||10)*k,10.5*k);};
function rackPlace(n){const v=(n.style||{}).lpos;if(v==='top'||v==='left'||v==='beside')return v;const t=String(n.label||'').trim();if(!t)return'left';if(n.h>=28)return'top';
  /* too short for a band: keep the name on the face if it fits a strip of up to 45% of the width, otherwise put it beside the rack */
  const k=rackKK(n),fs=Math.min(rackFs(n),n.h-8);const room=PORT_RACK[n.type]||physIfaces(n).length?n.w*.45:n.w*.6;return t.length*fs*.6+30*k<=room?'left':'beside';}
/* one name size per rack scale: when 1U devices can carry a band (racks at 1.4× and up), taller devices use the same size */
function rackTopFs(n){const k=rackKK(n);return Math.max(5,Math.min(rackFs(n),(k>=1.4?20*k*.45:n.h*.45)-3.5));}
function rackBand(n){if(rackPlace(n)!=='top'||!String(n.label||'').trim())return 0;return Math.round(Math.max(8,Math.min(n.h*.45,rackTopFs(n)*1.3+4)));}
function rackLeftW(n){const k=rackKK(n),fs=Math.min(rackFs(n),n.h-8);const base=Math.min(66*k,n.w*.33);const t=String(n.label||'').trim();if(!t)return base;return Math.max(base,Math.min(t.length*fs*.6+30*k,n.w*.45));}
const panelPlace=n=>(n.style||{}).lpos==='left'?'left':'top';
/* the band holds up to 3 lines and at most 55% of the block; a name that still does not fit steps its font down (to 7 px) instead of spilling */
function panelLabelFit(n,ear){const t=String(n.label||'').trim();if(panelPlace(n)!=='top'||!t)return{band:0,fs:0};const s=n.style||{},W=Math.max(20,n.w-2*ear-4),max=n.h*.55;let fs=+s.fs||11,lines;
  for(;;){lines=wrap(t,W,fs,s.bold,s.font).length;if((lines<=3&&lines*fs*1.25+6<=max)||fs<=7)break;fs=Math.max(7,fs-.5);}return{band:Math.round(Math.min(lines,3)*fs*1.25+6),fs};}
function panelBand(n,ear){return panelLabelFit(n,ear).band;}
// Port configuration of a node, or null when it has no ports: role, count, rows, SFP cages,
// numbering order (rows, or up / down columns like most switches), where the name goes, the strip
// reserved for it, name prefixes and the first port number. Interface-bearing devices return
// mode 'if' with their physical interfaces (sub-interfaces share the parent's port).
function portCfg(n){if(!n)return null;const s=n.style||{};
  if(n.kind==='shape'&&n.type==='portpanel'){const role=PORT_ROLES.some(r=>r[0]===s.role)?s.role:'patch';const ports=clamp(Math.round(+s.ports||24),1,96);
    const ear=role==='jack'?6:14,place=panelPlace(n),top=panelBand(n,ear);return{role,ports,rows:ports<2||+s.rows===1?1:2,sfp:clamp(Math.round(+s.sfp||0),0,8),order:s.order==='updown'||s.order==='rows'?s.order:role==='switch'?'updown':'rows',place,top,ear,lw:place==='top'?ear+(role==='switch'?12:2):Math.min(n.w*.4,Math.max(24,s.lw??Math.min(96,n.w*.2))),pfx:s.pfx||'',sfpPfx:s.sfpPfx??'SFP',start:s.start==null||s.start===''||isNaN(+s.start)?1:Math.max(0,Math.round(+s.start)),rack:false};}
  if(n.kind==='rackdev'&&PORT_RACK[n.type]){const b=PORT_RACK[n.type];const kk=n.h/(Math.max(1,Math.round(+s.u)||1)*20);const place=rackPlace(n);return Object.assign({sfp:0,place,top:rackBand(n),lw:place==='left'?rackLeftW(n):26*kk,pfx:s.pfx||'',sfpPfx:s.sfpPfx??'SFP',start:1,rack:true},b);}
  const ifs=physIfaces(n);if(ifs.length&&n.kind!=='container'&&n.kind!=='table'&&n.kind!=='chart'){const face=n.kind==='rackdev';const kk=face?n.h/(Math.max(1,Math.round(+s.u)||1)*20):1;
    return{mode:'if',ifs,role:'device',ports:ifs.length,rows:face&&ifs.length>8?2:1,sfp:0,order:'rows',place:face?rackPlace(n):'',top:face?rackBand(n):0,lw:face?(rackPlace(n)==='left'?rackLeftW(n):26*kk):0,x1:face?Math.max((rackPlace(n)==='left'?rackLeftW(n):26*kk)+12,n.w*(rackKind(n.type)||['srv1u','srv2u','srv4u','nas2u','ups2u','fw1u','pdu1u'].includes(n.type)?.44:.9)):0,pfx:'',sfpPfx:'',start:1,rack:face,edge:!face};}
  return null;}
const physIfaces=n=>(n&&Array.isArray(n.ifaces)?n.ifaces:[]).filter(i=>i&&!i.parent);
let _plCache=new WeakMap();window.forgetAll=(was=>()=>{was();_plCache=new WeakMap();})(window.forgetAll);
// Port rectangles for a node: position, size, row, number, display name and whether it is an SFP
// cage, plus byId for lookups and the pitch (spacing). Cached per style object and keyed on every
// input that affects the geometry, so layouts are recomputed only when something changes.
// While a page is drawn (oncePerDrawing) nothing changes, so each node is looked at once.
function portLayout(n){const m=_nets&&n&&(_nets.lay||(_nets.lay=new Map()));if(!m)return layPorts(n);let L=m.get(n);if(L===undefined)m.set(n,L=layPorts(n));return L;}
function layPorts(n){const c=portCfg(n);if(!c)return null;const key=[n.w,n.h,c.top||0,c.place||'',c.ports,c.rows,c.sfp,c.order,c.lw,c.start,c.pfx,c.sfpPfx,c.mode||'',c.ifs?c.ifs.map(i=>i.id+'\u0001'+i.name).join('|'):''].join('|');const hit=_plCache.get(n.style);if(hit&&hit.key===key)return hit.L;
  if(c.edge){const N=c.ports,m=Math.min(10,n.w*.12),pitch=Math.max(4,(n.w-2*m)/N),pw=Math.max(4,Math.min(10,pitch*.72)),ph=Math.max(4,Math.min(7,pw*.8));
    const P=c.ifs.map((i,k)=>({id:'if:'+i.id,k:k+1,num:k+1,name:i.name||('if'+(k+1)),iface:i,x:m+pitch*(k+.5),y:ph/2,w:pw,h:ph,row:0,dir:-1,sfp:false}));
    const L={cfg:c,ports:P,byId:Object.fromEntries(P.map(p=>[p.id,p])),pitch};_plCache.set(n.style,{key,L});return L;}
  const w=n.w,top=c.top||0,h=n.h-top,rows=c.rows,cols=Math.ceil(c.ports/rows),scol=c.sfp?Math.ceil(c.sfp/rows):0;const x0=c.lw,x1=c.x1||w-(c.rack?12:10);
  const units=cols+(scol?scol*1.35+.7:0);const pitch=Math.max(1,(x1-x0)/units);const numRoom=c.rack?0:Math.min(10,h*.2);
  const ph=Math.max(2.4,Math.min(pitch*.8,((h-(c.rack?4:numRoom*rows+6))/rows)-2));const pw=Math.max(2.4,pitch*.74);
  const ys=(rows===1?[c.rack?h/2:h/2+numRoom/2]:[h/2-ph/2-1.4,h/2+ph/2+1.4]).map(y=>y+top);
  const P=[];const name=(num,sfp)=>(sfp?c.sfpPfx:c.pfx)+num;
  for(let k=1;k<=c.ports;k++){const i=k-1;let col,row;if(c.order==='updown'&&rows===2){col=i>>1;row=i&1;}else{row=Math.floor(i/cols);col=i%cols;}
    const dir=rows===2?(row===0?-1:1):1;const num=c.start-1+k;P.push({id:'p'+k,k,num,name:name(num,false),x:x0+pitch*(col+.5),y:ys[row],w:pw,h:ph,row,dir,sfp:false});}
  for(let j=1;j<=c.sfp;j++){const i=j-1;let col,row;if(rows===2){col=i>>1;row=i&1;}else{col=i;row=0;}const k=c.ports+j,num=c.start-1+k;const sp=pitch*1.35;
    P.push({id:'p'+k,k,num,name:name(num,true),x:x0+pitch*(cols+.7)+sp*(col+.5),y:ys[row],w:sp*.8,h:ph,row,dir:rows===2?(row===0?-1:1):1,sfp:true});}
  if(c.ifs)P.forEach((q,k)=>{const i=c.ifs[k];q.id='if:'+i.id;q.name=i.name||('if'+(k+1));q.iface=i;});
  const L={cfg:c,ports:P,byId:Object.fromEntries(P.map(p=>[p.id,p])),pitch};_plCache.set(n.style,{key,L});return L;}
const portOf=(n,id)=>{const L=portLayout(n);return L&&L.byId[id]||null;};
// What a port is called in the diagram: a custom label from n.portInfo, else the generated name. Interfaces are matched
// by it; people are shown portName, because on site the number counts.
function portLabel(n,id){const q=portOf(n,id);if(!q)return'';const custom=n.portInfo?.[id]?.label;return custom||q.name;}
// Port name shown to the user: the number (with its prefix) always first, then the label: "3 (Printer 2F)".
function portName(n,id){const q=portOf(n,id);if(!q)return'';const own=portLabel(n,id);return own===q.name?own:`${q.name} (${own})`;}
// Short port name for line ends: "P<n>" unless the port is an interface, an SFP cage or has a
// naming prefix, in which case its full name.
function portShort(n,id){const q=portOf(n,id);if(!q)return'';const c=portLayout(n).cfg;return q.iface||q.sfp||c.pfx?q.name:'P'+q.num;}
// Patch panels and jacks pass a cable run straight through to whatever is patched on their
// other side; switches and devices end a run.
const isPassThrough=n=>{const c=portCfg(n);return!!c&&(c.role==='patch'||c.role==='jack');};
/* ports join the connection-point system used by circuits (pins p1…pN) */
const _psP0=portSpec;portSpec=function(n,side){const q=/^(p\d+|if:.+)$/.test(String(side))&&portOf(n,side);if(q)return[q.x/n.w,(q.y+q.dir*q.h/2)/n.h,0,q.dir];return _psP0(n,side);};
const _xpP0=extraPorts;extraPorts=function(n){const L=portLayout(n);return L?(L.cfg.mode==='if'?[..._xpP0(n),...L.ports.map(p=>p.id)]:L.ports.map(p=>p.id)):_xpP0(n);};
/* edges sitting on a port of this node */
// The connectors of a node, or more than those: while a page is drawn they are sorted by node once, because every socket asks.
function cablesOf(n,p){if(!_nets||_nets.p!==p)return p.edges;let by=_nets.ends;if(!by){by=_nets.ends=new Map();const add=(id,e)=>{const l=by.get(id);l?l.push(e):by.set(id,[e]);};for(const e of p.edges){if(e.s.id)add(e.s.id,e);if(e.t.id&&e.t.id!==e.s.id)add(e.t.id,e);}}return by.get(n.id)||[];}
// Connectors attached to a port (for interface ports, also connectors that name that interface).
function edgesAt(n,id,p){const iid=String(id).startsWith('if:')?id.slice(3):null;return cablesOf(n,p).filter(e=>(e.s.id===n.id&&(e.s.port===id||iid&&e.data?.sif===iid))||(e.t.id===n.id&&(e.t.port===id||iid&&e.data?.tif===iid)));}
const endOf=(e,n)=>e.s.id===n.id?e.s:e.t, farOf=(e,n)=>e.s.id===n.id?e.t:e.s;

/* ---- trace a run through patch panels and jacks ---- */
// Follow a cable run from one connector in both directions through pass-through ports (at most 64
// hops each way, and each connector is visited once, so loops terminate). Returns the connectors,
// the hops in order and the two ends.
function traceEdge(e0,p=pg()){const edges=[e0],seen=new Set([e0.id]),last=[];
  const walk=(end)=>{const hops=[];let cur=e0,at=end;for(let guard=0;guard<64;guard++){const n=nodeById(at.id,p);if(!n){hops.push({loose:true});break;}
      hops.push({n,port:at.port});if(!isPassThrough(n)||!portOf(n,at.port))break;const nxt=edgesAt(n,at.port,p).find(x=>!seen.has(x.id));if(!nxt)break;seen.add(nxt.id);edges.push(nxt);cur=nxt;at=nxt.s.id===n.id&&nxt.s.port===at.port?nxt.t:nxt.s;hops[hops.length-1].through=true;}   // a patch cord may join two ports of one panel
    last.push({e:cur,at});return hops;};
  const left=walk(e0.s).reverse(),right=walk(e0.t);const hops=[...left,...right];
  const a=hops[0],b=hops[hops.length-1];[a,b].forEach((h,i)=>{h.e=last[i].e;h.end=last[i].at===last[i].e.s?'sif':'tif';});   // the cable that arrives there, and with which of its ends
  return{edges,hops,a,b,ends:last};}
function hopText(h){if(!h||h.loose||!h.n)return'(loose end)';const n=h.n;const nm=n.label||kindName(n);if(h.port&&portOf(n,h.port))return`${nm} · ${portName(n,h.port)}`;return nm;}
function endText(h,e,p){if(!h||!h.n)return'(loose end)';let t=hopText(h);if(!(h.port&&portOf(h.n,h.port))){if(h.e)e=h.e;const which=h.e?h.end:e&&(e.s.id===h.n.id?'sif':'tif');const i=which&&typeof ifById==='function'&&ifById(h.n,e.data?.[which]);if(i)t+=' · '+(i.name||'');}return t;}
/* what is known about one port */
// The interface of a switch that belongs to a numbered port: the one with the same name.
const portIface=(n,q)=>{if(q.iface||!n.ifaces||!n.ifaces.length)return q.iface||null;const own=portLabel(n,q.id);return n.ifaces.find(x=>x.name===own||x.name===q.name)||null;};
// The VLANs of a port can stand in two places: on its interface, and under "Port VLANs and speeds". Everybody who asks gets one answer: that
// of the interface, or, as long as it says nothing, that of the port. { set, trunk, native, iface }, or null when nothing is known.
function portSays(n,q){const i=portIface(n,q),set=i&&ifCarries(i),own=hlPortVlans(n,q.id);return set&&set.size?{set,trunk:isTrunkIf(i),native:isTrunkIf(i)?[...parseVlans(i.vlan)][0]||'':'',iface:i}:own&&{set:own.set,trunk:own.trunk,native:own.trunk&&own.native?vid(own.native):'',iface:null};}
// Both say something, and not the same: { port, iface } as texts, else null.
function portClash(n,q){const own=hlPortVlans(n,q.id),v=own&&portSays(n,q);if(!v||!v.iface)return null;const nat=own.trunk&&own.native?vid(own.native):'';if(own.trunk===v.trunk&&own.set.size===v.set.size&&[...own.set].every(x=>v.set.has(x))&&(!nat||!v.native||nat===v.native))return null;
  const t=(k,x)=>vlansText(k.set,k.trunk)+(k.trunk&&x?', native '+x:'');return{port:t(own,nat),iface:t(v,v.native)};}
const clashText=c=>`The port settings say ${c.port}, the interface says ${c.iface}. The interface counts.`;
// The VLAN of a port for tags, { text, color }, or null: what is known about the port itself, else what its cable carries.
function portVlan(n,q,p=pg()){let set=null,trunk=false;const own=portSays(n,q);
  if(own){set=own.set;trunk=own.trunk;}
  else{const e=edgesAt(n,q.id,p)[0],k=e&&edgeNet(e,p);if(k&&!k.mismatch){set=k.vlans;trunk=k.trunk;}}
  return set&&set.size?{text:vlansText(set,trunk),color:trunk?'':vlanColor([...set][0])}:null;}
const vlanTag=v=>v?`<span class="pvtag" title="${esc(v.text)}"${v.color?` style="border-color:${esc(v.color)}"`:''}>${esc(v.text)}</span>`:'';
// Everything the hover card says about a port: its name, whether it is free or where its run leads, VLAN and cables.
function portState(n,q,p=pg()){const es=edgesAt(n,q.id,p),vlan=portVlan(n,q,p),clash=portClash(n,q),own=portName(n,q.id),name=q.iface||q.sfp&&/^\D/.test(own)?own:'Port '+own,more=q.iface&&q.iface.ip||'';
  if(!es.length)return{name,more,vlan,clash,used:false,to:'',via:'',cables:''};const tr=traceEdge(es[0],p),ends=[tr.a,tr.b].filter(h=>!(h.n===n&&h.port===q.id));
  return{name,more,vlan,clash,used:true,to:ends.map(h=>endText(h,null,p)).join(' ↔ ')||'itself',via:tr.hops.slice(1,-1).filter(h=>h.n!==n).map(hopText).join(' → '),cables:tr.edges.map(e=>e.label).filter(Boolean).join(', ')};}

/* ---- drawing ---- */
// The node being drawn, made available to the shapeMarkup / rackMarkup hooks below (they only
// receive the style). Saved and restored around each call so nested drawing stays correct.
let _pmNode=null,_pmPage=null,_pmExport=false;
// Interface ports on devices: shown when the device is selected or has a line on a port
// ('selected', the default), always or never.
const ifPortsMode=p=>{const v=(p.settings||{}).ifPorts;return v==='always'||v==='never'?v:'selected';};
const _nmP0=nodeMarkup;nodeMarkup=function(n,p=pg(),forExport=false){const a=_pmNode,b=_pmPage,c=_pmExport;_pmNode=n;_pmPage=p;_pmExport=forExport;try{let m=_nmP0(n,p,forExport);
    if(m&&n.kind!=='rackdev'&&n.kind!=='container'){const L=portLayout(n);if(L&&L.cfg.edge){const md=ifPortsMode(p);if(md==='always'||(md==='selected'&&!forExport&&p===pg()&&(sel.has(n.id)||edgesHasPortOn(n,p))))m=m.replace(/<\/g>$/,`<g class="ifports">${portsSVG(n,L)}</g></g>`);}}
    return m;}finally{_pmNode=a;_pmPage=b;_pmExport=c;}};
const edgesHasPortOn=(n,p)=>p.edges.some(e=>(e.s.id===n.id&&String(e.s.port).startsWith('if:'))||(e.t.id===n.id&&String(e.t.port).startsWith('if:')));
// Colour of a port: that of its VLAN, the accent for a trunk, otherwise for a port in use the connector's colour (green when it is
// automatic). A free socket on a faceplate shows its VLAN as a tint, unless it is a trunk for all VLANs, which is no decision yet.
function portColour(n,q,p,es){if(!es.length&&q.iface)return null;const v=portSays(n,q);if(v&&!v.trunk)return vlanColor([...v.set][0]);if(v&&(es.length||v.set.size<4094))return'var(--accent)';if(!es.length)return null;if(q.iface)return'var(--ok)';
  const s=es[0].style.stroke;return s&&s!=='auto'?s:'var(--ok)';}
// The numbers on a faceplate: { fs, out, y(q) }. Wide panels have them beside the sockets (out), dense ones and rack devices
// inside, as large as the narrowest socket allows; null when nothing readable fits. Interfaces show their name.
const portText=q=>q.iface?q.name:String(q.num);
function portNums(n,L){if(L.nums!==undefined)return L.nums;const c=L.cfg;
  if(!c.rack&&!c.ifs&&L.pitch>=9){const fs=Math.min(8,L.pitch*.6);return L.nums={fs,out:true,y:q=>q.dir<0||c.rows===1?q.y-q.h/2-2:q.y+q.h/2+fs};}
  let fs=8*Math.max(1,c.rack?rackKK(n):1);for(const q of L.ports)fs=Math.min(fs,(q.h-.8)/.95,(q.w-.8)/(measure(portText(q),10,true,'cond')/10));
  return L.nums=fs<2?null:{fs,out:false,y:q=>q.y+fs*.35-(q.w>=6&&q.h>=5&&!q.sfp?-q.dir*Math.min(1,q.h*.11):0)};}
// Numbers inside sockets are part of the drawing at every zoom, because panning and zooming must not redraw it, but they
// show only where they can be read: PN_AT[i] is the zoom from which numbers with the class "pn<i>" are seen.
const PN_AT=[.5,.75,1,1.25,1.5,2,2.5,3,4,5,6],PN_PX=6.5;
const _avP0=applyView;applyView=function(){_avP0.apply(this,arguments);const z=pg().view.z;PN_AT.forEach((v,i)=>svg.classList.toggle('pz'+i,z>=v-1e-6));};
// Draw the ports: sockets in use are filled, SFP cages are drawn differently. data-port tells the editor which socket is
// under the pointer (yc_cords.js); the empty title keeps the tooltip of the device away from the card for the port.
// The cables at all ports of a device are sorted once, not looked for again at every port. What comes out depends only on the layout, which is
// a new one whenever a size, number or name changes, and on what stands in key (colours, and which sockets are in use). So the layout
// carries it (pic, one for the canvas and one for pictures), and an unchanged face is not put together again.
function portsSVG(n,L,body){const c=L.cfg,st=col(n.style.stroke,'stroke');const p=_pmNode===n?_pmPage:null;let m='',nums='';const N=portNums(n,L),at=N&&!N.out?PN_AT.findIndex(z=>N.fs*z>=PN_PX):-1,by=new Map(),put=(id,e)=>{const l=by.get(id);if(!l)by.set(id,[e]);else if(l[l.length-1]!==e)l.push(e);};
  if(p)for(const e of cablesOf(n,p))for(const[k,f]of[['s','sif'],['t','tif']])if(e[k].id===n.id){put(e[k].port,e);if(e.data?.[f])put('if:'+e.data[f],e);}
  const cabled=L.ports.map(q=>by.get(q.id)||[]),fills=L.ports.map((q,i)=>p?portColour(n,q,p,cabled[i]):null),kind=_pmExport?'pic':'canvas',key=[st,!!p,...fills.map((f,i)=>(f||'')+(cabled[i].length?' *':''))].join('\n'),was=(L.pic||(L.pic={}))[kind];if(was&&was.key===key)return was.m;
  for(const[i,q]of L.ports.entries()){const x=q.x-q.w/2,y=q.y-q.h/2,es=cabled[i],fillc=fills[i];
    m+=`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(q.w)}" height="${r1(q.h)}" rx="${q.sfp?.4:.8}" style="fill:${fillc||'var(--d-label-bg)'};fill-opacity:${!fillc?.55:es.length?.9:.35};stroke:${st};stroke-width:${c.rack?.6:.9}"/>`;
    if(!q.sfp&&q.w>=6&&q.h>=5){const nw=q.w*.42,nh=Math.min(2,q.h*.22);m+=`<rect x="${r1(q.x-nw/2)}" y="${r1(q.dir<0?y+q.h-nh:y)}" width="${r1(nw)}" height="${r1(nh)}" style="fill:${st};stroke:none;opacity:.55"/>`;}
    if(N&&N.out)m+=`<text x="${r1(q.x)}" y="${r1(N.y(q))}" style="font:500 ${r1(N.fs)}px var(--f-mono);fill:var(--d-muted);stroke:none;text-anchor:middle">${q.num}</text>`;
    else if(N)nums+=`<tspan x="${r1(q.x)}" y="${r1(N.y(q))}"${fillc?' style="stroke:var(--d-label-bg)"':''}>${esc(portText(q))}</tspan>`;
    if(p&&!_pmExport)m+=`<rect x="${r1(x-1)}" y="${r1(y-1)}" width="${r1(q.w+2)}" height="${r1(q.h+2)}" style="fill:transparent;stroke:none" data-port="${q.id}"><title></title></rect>`;}
  // A picture keeps the numbers that can be read in it at twice its size.
  if(nums&&(_pmExport?N.fs>=2.5:at>=0))m+=`<text${_pmExport?'':` class="pn pn${at}" pointer-events="none"`} text-anchor="middle" style="font:600 ${r1(N.fs)}px var(--f-cond);fill:var(--d-text);paint-order:stroke;stroke:none;stroke-width:${r1(N.fs*.24)}px;stroke-linejoin:round">${nums}</text>`;
  L.pic[kind]={key,m};return m;}
CUSTOM_SHAPES.add('portpanel');
// Faceplate for portpanel shapes: body, rack ears, link LED for switches, the name band and the
// ports.
const _smP0=shapeMarkup;shapeMarkup=function(t,w,h,st={}){if(t!=='portpanel')return _smP0(t,w,h,st);const n=_pmNode&&_pmNode.style===st?_pmNode:{kind:'shape',type:t,w,h,style:st};const L=portLayout(n);const c=L.cfg;
  const strk=st.stroke==='none'?'none':col(st.stroke,'stroke');let body=`<rect width="${w}" height="${h}" rx="${c.role==='jack'?6:3}"/>`;
  if(c.role!=='jack')body+=`<circle cx="6" cy="${h/2}" r="1.8" style="fill:none;stroke:${strk};stroke-width:1"/><circle cx="${w-6}" cy="${h/2}" r="1.8" style="fill:none;stroke:${strk};stroke-width:1"/>`;
  if(c.role==='switch')body+=`<circle cx="${c.lw-8}" cy="${h-7}" r="2" style="fill:var(--ok);stroke:none"/>`;
  if(c.top)body+=`<path d="M${c.ear} ${c.top}H${w-c.ear}" style="fill:none;stroke:${strk};stroke-width:.8;opacity:.35"/>`;
  body+=portsSVG(n,L);return{body,tb:c.place==='top'?{x:c.ear+2,y:1,w:Math.max(20,w-2*c.ear-4),h:Math.max(10,(c.top||16)-2),fs:panelLabelFit(n,c.ear).fs||undefined}:{x:c.role==='jack'?6:12,y:3,w:Math.max(20,c.lw-(c.role==='jack'?8:14)),h:h-6}};};
// Rack patch panels and switches: the stock device face without its own port drawing, then the
// port grid and the name (truncated to the space left, with the full name as a tooltip).
const _rkP0=rackMarkup;rackMarkup=function(n){if(n._bare){const c=portCfg(n);return _rkP0(c&&c.mode!=='if'?Object.assign({},n,{type:'_ports'}):n);}const L=portLayout(n);if(!L)return _rkP0(n);const base=_rkP0(Object.assign({},n,L.cfg.mode==='if'?{label:''}:{type:'_ports',label:''}));const s=n.style;const k_=n.h/(Math.max(1,Math.round(+s.u)||1)*20);const fs=Math.min((s.fs||10)*k_,n.h-8,10*k_);
  const room=L.cfg.lw-24,max=Math.max(3,Math.floor(room/(fs*.58)));const lbl=String(n.label||'');const t=lbl.length>max?lbl.slice(0,max-1)+'…':lbl;
  return base+portsSVG(n,L)+(t?textBlock([t],20*k_,n.h/2+fs*.36,fs,col(s.text,'text'),{anchor:'start',bold:true}):'')+(lbl.length>max&&!_pmExport?`<title>${esc(lbl)}</title>`:'');};
/* port names at the ends of lines */
const portEndsMode=p=>{const v=(p.settings||{}).portEnds;return v===false||v==='off'?'off':v===true||v==='on'?'on':'auto';};
// Port names at line ends: 'auto' shows them only where ports are spaced widely enough for the
// text, and not on a faceplate: the cable runs right up to the socket there, and the socket has its number.
const endWanted=(n,id,mode)=>{const L=n&&portLayout(n);if(!L||!L.byId[id])return false;return mode==='on'||(mode==='auto'&&L.cfg.edge&&L.pitch>=Math.max(28,portShort(n,id).length*6.4));};
function withPorts(e,p){const mode=portEndsMode(p);if(mode==='off')return e;
  const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);const sa=!e.data?.sport&&endWanted(a,e.s.port,mode),tb=!e.data?.tport&&endWanted(b,e.t.port,mode);if(!sa&&!tb)return e;
  const v=Object.assign({},e,{data:Object.assign({},e.data)});if(sa)v.data.sport=portShort(a,e.s.port);if(tb)v.data.tport=portShort(b,e.t.port);return v;}
const _sdP0=shownData;shownData=(e,p)=>_sdP0(withPorts(e,p),p);
const _emP0=edgeMarkup;edgeMarkup=function(e,p=pg(),forExport=false,z=1,hops=null){return _emP0(withPorts(e,p),p,forExport,z,hops);};
/* a switch port with a matching interface gives the link its VLANs */
// A connector on a switch port whose name matches one of the switch's interfaces is treated as
// using that interface, so it gets the interface's VLANs.
function portIfEdge(e,p){let v=e;for(const[end,f]of[['s','sif'],['t','tif']]){if(e.data?.[f])continue;const n=nodeById(e[end].id,p);const q=n&&n.ifaces&&portOf(n,e[end].port);if(!q)continue;
    const i=portIface(n,q);if(i){if(v===e)v=Object.assign({},e,{data:Object.assign({},e.data)});v.data[f]=i.id;}}return v;}
// A cable that is plugged into the port of an interface uses that interface, whether it says so itself or not.
ifUsedBy=function(n,i,p=pg()){return p.edges.filter(e=>{if(e.s.id!==n.id&&e.t.id!==n.id)return false;const d=portIfEdge(e,p).data||{};return e.s.id===n.id&&d.sif===i.id||e.t.id===n.id&&d.tif===i.id;});};
// A note for each device whose interfaces and port settings do not agree.
const _niP0=networkIssues;networkIssues=function(){const out=_niP0();doc.pages.forEach((p,pi)=>{for(const n of p.nodes){if(!n.ifaces||!n.portInfo)continue;const L=portLayout(n),c=L?L.ports.map(q=>({q,c:portClash(n,q)})).filter(x=>x.c):[];if(!c.length)continue;
    out.push({sev:'info',msg:`${n.label||kindName(n)}: the port settings and the interface name different VLANs on ${c.slice(0,3).map(x=>`${/^\d/.test(x.q.name)?'port ':''}${x.q.name} (${x.c.port}, interface ${x.c.iface})`).join(', ')}${c.length>3?` and ${c.length-3} more port${c.length>4?'s':''}`:''}. The interface counts`,pi,ids:[n.id]});}});return out;};
// A cable on a patch panel is a piece of a run: what it carries, and whether that fits, is decided by the devices at the
// two ends of the run (r.run: the same for the whole run).
const _enP0=edgeNet;function runNet(e,p){const r=_enP0(portIfEdge(e,p),p);if(e.data?.vlan||e.data?.routed)return r;const wire=x=>x.id&&/^p\d/.test(x.port||'')&&isPassThrough(nodeById(x.id,p));if(!wire(e.s)&&!wire(e.t))return r;
  const tr=traceEdge(e,p);if(tr.edges.length<2)return r;const[S,T]=tr.ends.map(({e,at})=>({at,i:e.s===at?e.data?.sif:e.data?.tif}));
  const q=_enP0(portIfEdge(Object.assign({},e,{s:S.at,t:T.at,data:Object.assign({},e.data,{sif:S.i,tif:T.i})}),p),p);return Object.assign(r,{vlans:q.vlans,trunk:q.trunk,mismatch:q.mismatch,text:q.text,run:q});}
edgeNet=function(e,p=pg()){const m=_nets&&_nets.p===p?_nets.by:null;let r=m&&m.get(e.id);if(!r){r=runNet(e,p);const k=e[WAY]&&e[WAY].net;if(k)Object.assign(r,{vlans:k.vlans,trunk:k.trunk,mismatch:k.mismatch,text:k.text});if(m)m.set(e.id,r);}return r;};

// What a faceplate is: the name it has in the library, or, when its ports were changed, one made in the same way.
const _knP0=kindName;kindName=function(n){if(!n||n.kind!=='shape'||n.type!=='portpanel')return _knP0(n);const c=portCfg(n),it=LIB.find(i=>i.cat==='ports'&&i.style.role===c.role&&i.style.ports===c.ports&&(i.style.sfp||0)===c.sfp);
  return it?it.name:`${c.role==='jack'?'Wall jack':PORT_ROLES.find(r=>r[0]===c.role)[1]} · ${c.ports} port${c.ports===1?'':'s'}${c.sfp?` + ${c.sfp} SFP`:''}`;};

/* ---- library ---- */
// Library: the "Patching & ports" category after Rack.
CAT.ports={n:'Patching & ports',c:'#2f6fd0'};catOrder.splice(catOrder.indexOf('rack')+1,0,'ports');
const PP=(id,name,w,h,style,kw)=>LIB.push({id:'s_'+id+'_ports',kind:'shape',type:'portpanel',name,cat:'ports',kw:'port ports patch rj45 '+kw,w,h,style:Object.assign({fill:'auto',stroke:'auto',sw:1.2,fs:11,align:'left',bold:true},style)});
PP('pp12','Patch panel · 12 ports',300,60,{role:'patch',ports:12,rows:1},'cat6 keystone');
PP('pp24','Patch panel · 24 ports',520,60,{role:'patch',ports:24,rows:1},'cat6 keystone 1u');
PP('pp48','Patch panel · 48 ports',560,88,{role:'patch',ports:48,rows:2},'cat6 keystone 2u');
PP('sw8','Switch · 8 ports',260,66,{role:'switch',ports:8,rows:1,order:'rows'},'switch unmanaged desktop');
PP('sw24','Switch · 24 ports + 4 SFP',520,82,{role:'switch',ports:24,rows:2,sfp:4,pfx:'Gi1/0/',sfpPfx:'Te1/1/',start:1},'switch managed access gigabit');
PP('sw48','Switch · 48 ports + 4 SFP',720,82,{role:'switch',ports:48,rows:2,sfp:4,pfx:'Gi1/0/',sfpPfx:'Te1/1/'},'switch managed access gigabit core');
PP('jack1','Wall jack · 1 port',90,60,{role:'jack',ports:1,rows:1,lw:46,fs:10},'outlet keystone socket data point');
PP('jack2','Wall plate · 2 ports',120,60,{role:'jack',ports:2,rows:1,lw:52,fs:10},'outlet keystone socket faceplate data point');
PP('floor4','Floor box · 4 ports',150,60,{role:'jack',ports:4,rows:1,lw:52,fs:10},'outlet floor box desk');
K('patch2u48','Patch panel 48-port (2U)',2,'patch 48 2u cat6');K('sw1u48','Switch 48-port (1U)',1,'switch 48 1u');
// Make rack patch panels and switches findable by "ports" / "rj45".
for(const it of LIB)if(it.kind==='rackdev'&&PORT_RACK[it.type]&&!/port/.test(it.kw||''))it.kw=(it.kw||'')+' ports rj45';
LIB.find(i=>i.id==='r_sw1u')&&(LIB.find(i=>i.id==='r_sw1u').name='Switch 24-port (1U)');LIB.find(i=>i.id==='r_patch1u')&&(LIB.find(i=>i.id==='r_patch1u').name='Patch panel 24-port (1U)');

/* ---- inspector: Ports ---- */
let portsOnlyUsed=false;
// Inspector Ports section: faceplate settings (kind, port count, rows, SFP / uplinks, numbering
// order, first number, name prefixes), a button that makes one interface per port (so each port can
// carry its own VLAN), and one row per port with its label, what it connects to, and buttons to
// connect or trace. "Only ports in use" filters the list.
function portsSection(n){const p=pg();const L=portLayout(n);const c=L.cfg;const used=L.ports.filter(q=>edgesAt(n,q.id,p).length).length;
  const ctl=n.kind==='shape'?`<div class="row2"><label class="fld"><span>Kind</span><select data-pp="role">${PORT_ROLES.map(([v,l])=>`<option value="${v}"${c.role===v?' selected':''}>${l}</option>`).join('')}</select></label>
      <label class="fld"><span>Ports</span><select data-pp="ports">${[1,2,4,6,8,12,16,24,32,48,64,96].map(v=>`<option${c.ports===v?' selected':''}>${v}</option>`).join('')}${[1,2,4,6,8,12,16,24,32,48,64,96].includes(c.ports)?'':`<option selected>${c.ports}</option>`}</select></label></div>
    <div class="row2"><label class="fld"><span>Rows</span><select data-pp="rows"><option value="1"${c.rows===1?' selected':''}>One</option><option value="2"${c.rows===2?' selected':''}>Two</option></select></label>
      <label class="fld"><span>SFP / uplinks</span><select data-pp="sfp">${[0,1,2,4,6,8].map(v=>`<option${c.sfp===v?' selected':''}>${v}</option>`).join('')}</select></label></div>
    <label class="row"><span class="lbl">Numbering</span><select data-pp="order"${c.rows===1?' disabled':''}><option value="updown"${c.order==='updown'?' selected':''}>Odd top, even bottom</option><option value="rows"${c.order==='rows'?' selected':''}>Row by row</option></select></label>
    <label class="row"><span class="lbl">First number</span><input type="number" min="0" data-pp="start" value="${c.start}"></label>`:'';
  const names=`<div class="row2"><label class="fld"><span>Port name prefix</span><input type="text" data-pp="pfx" class="mono" value="${esc(c.pfx)}" ${eg('Gi1/0/')}></label>${c.sfp||n.kind==='rackdev'&&PORT_RACK[n.type]?.sfp?`<label class="fld"><span>Uplink prefix</span><input type="text" data-pp="sfpPfx" class="mono" value="${esc(c.sfpPfx)}" ${eg('SFP')}></label>`:'<span></span>'}</div>`;
  const rows=L.ports.filter(q=>!portsOnlyUsed||edgesAt(n,q.id,p).length).map(q=>{const es=edgesAt(n,q.id,p),c2=portClash(n,q),vlan=vlanTag(portVlan(n,q,p))+(c2?`<span class="pvwarn" role="img" title="${esc(clashText(c2))}" aria-label="${esc(clashText(c2))}">!</span>`:'');let to='';
      if(es.length){const tr=traceEdge(es[0],p);const ends=[tr.a,tr.b].filter(h=>!(h.n===n&&h.port===q.id));to=esc(ends.map(h=>endText(h,null,p)).join(' ↔ '))+(tr.hops.length>2&&tr.hops.slice(1,-1).some(h=>h.n!==n)?` <span class="muted">via ${esc(tr.hops.slice(1,-1).filter(h=>h.n!==n).map(hopText).join(' → '))}</span>`:'');}
      return`<div class="pprow${es.length?' used':''}" data-pport="${q.id}"><span class="ppn mono" title="${esc(q.name)}">${esc(q.sfp?q.name:String(q.num))}</span><input type="text" class="pplbl" data-plabel="${q.id}" value="${esc(n.portInfo?.[q.id]?.label||'')}" ${eg('PC 2')} aria-label="Label for port ${q.num}">
        <span class="ppto"${es.length?` title="${to.replace(/<[^>]*>/g,'')}"`:''}>${vlan}${es.length?to:'<span class="muted">free</span>'}</span>${es.length?`<button class="btn" data-ptrace="${q.id}" title="Trace this run" aria-label="Trace the run on port ${esc(portName(n,q.id))}">Trace</button>`:`<button class="btn" data-pconn="${q.id}" title="Connect this port" aria-label="Connect… port ${esc(portName(n,q.id))}">Connect…</button>`}</div>`;}).join('');
  return`<div class="sec" id="portSec"><h4>Ports <span class="muted">(${used} of ${L.ports.length} in use)</span></h4>${ctl}${names}
    <label class="chk" style="margin:2px 0"><input type="checkbox" data-pp="onlyused"${portsOnlyUsed?' checked':''}> Only ports in use</label>
    <div class="pplist">${rows||'<p class="muted" style="margin:0">No ports in use yet. Drag a line onto a port, or use Connect….</p>'}</div>
    ${c.role==='switch'?`<button class="btn" data-pp="mkif" style="width:100%;margin-top:6px" title="One interface per port, so each port can carry its own VLAN">Make an interface for each port</button>`:''}
    <p class="muted" style="margin:6px 0 0;font-size:11.5px">${c.role==='switch'?'A port takes its colour from its VLAN: that of its interface, else the one under Port VLANs and speeds.':'Patch panels and jacks pass a run straight through: a line on the front and one on the back of the same port are one cable run.'}</p></div>`;}
const _rpP0=renderProps;renderProps=function(){_rpP0.apply(this,arguments);const body=$('#propBody');if(!body)return;const ns=selNodes();
  if(sel.size===1&&ns.length===1&&portLayout(ns[0])&&propTab.node==='data'){const secs=[...body.querySelectorAll('.sec')];const at=$('#ifSec')||secs[0];if(at)at.insertAdjacentHTML('beforebegin',portsSection(ns[0]));else body.insertAdjacentHTML('afterbegin',portsSection(ns[0]));}};
$('#propBody').addEventListener('change',ev=>{const t=ev.target;const n=selNodes()[0];if(!n||!t.closest('#portSec'))return;ev.stopPropagation();
  if(t.dataset.plabel){n.portInfo=n.portInfo||{};const v=t.value.trim();if(v)n.portInfo[t.dataset.plabel]=Object.assign(n.portInfo[t.dataset.plabel]||{},{label:v});else{const o=n.portInfo[t.dataset.plabel];if(o)delete o.label;if(!o||!Object.keys(o).length)delete n.portInfo[t.dataset.plabel];if(!Object.keys(n.portInfo).length)delete n.portInfo;}commit();requestRender();return;}
  const f=t.dataset.pp;if(!f)return;if(f==='onlyused'){portsOnlyUsed=t.checked;renderProps();return;}
  let v=t.value;if(['ports','rows','sfp','start'].includes(f))v=Math.max(0,Math.round(+v||0));if(f==='ports')v=clamp(v,1,96);
  if(f==='ports'||f==='sfp'){const c=portCfg(n);const total=(f==='ports'?v:c.ports)+(f==='sfp'?v:c.sfp);const lost=n.kind==='shape'?pg().edges.filter(e=>[e.s,e.t].some(x=>x.id===n.id&&/^p\d+$/.test(x.port||'')&&+x.port.slice(1)>total)).length:0;
    if(lost)toast(`${lost} line${lost>1?'s':''} sat on ports that no longer exist; they now attach to the side`);}
  const corners=holdCorners([n.id]);if(f==='rows'&&n.kind==='shape'){n.style.rows=v;n.h=Math.max(n.h,v===2?60:44);}else n.style[f]=v;
  if(n.kind==='shape'&&(f==='ports'||f==='sfp')){const c=portCfg(n);const cols=Math.ceil(c.ports/c.rows)+(c.sfp?Math.ceil(c.sfp/c.rows)*1.35+.7:0);n.w=Math.max(n.w,Math.round(c.lw+cols*16+12));}corners();
  commit();requestRender();renderProps();},true);
$('#propBody').addEventListener('click',ev=>{const b=ev.target.closest('[data-ptrace],[data-pconn],[data-pp="mkif"]');if(!b)return;const n=selNodes()[0];if(!n)return;ev.stopPropagation();
  if(b.dataset.ptrace){const es=edgesAt(n,b.dataset.ptrace,pg());if(es.length)showTrace(es[0]);return;}
  if(b.dataset.pconn){openPortConnect(n,b.dataset.pconn);return;}
  if(b.dataset.pp==='mkif'){const L=portLayout(n);let k=0,took=0;n.ifaces=n.ifaces||[];for(const q of L.ports){const nm=portLabel(n,q.id);if(n.ifaces.some(i=>i.name===nm||i.name===q.name))continue;
      // What is known about the port already goes along: its VLANs as they are written in the port settings.
      const own=hlPortVlans(n,q.id),set=own&&n.portInfo[q.id],trunk=own?own.trunk:q.sfp;if(own)took++;ifNew(n,{name:q.name,mode:trunk?'trunk':'access',vlan:set&&set.untagged||'',vlans:own?own.trunk?set.tagged:'':q.sfp?'1-4094':''});k++;}
    commit();requestRender();renderProps();toast(!k?'Every port already has an interface':`Added ${k} interface${k>1?'s':''}`+(took?`. ${took===k?'They have':took+(took>1?' have':' has')} the VLANs from the port settings`:'; set a VLAN on each to colour its port'));}},true);
// Hovering a used port row flashes its connectors on the canvas.
$('#propBody').addEventListener('pointerover',ev=>{const r=ev.target.closest&&ev.target.closest('.pprow.used');if(!r)return;const n=selNodes()[0];if(!n)return;const es=edgesAt(n,r.dataset.pport,pg());if(es.length)flashEdges(traceEdge(es[0]).edges);});
/* connect a port from the inspector */
// Can a cable of device n still be plugged in here? A socket of a switch takes one cable. Patch panels and jacks have two
// sides: a port with the run to a wall jack can still be patched to a switch, but not to a second one.
function portFree(o,q,n,p=pg()){const es=edgesAt(o,q.id,p);if(!es.length)return true;if(!isPassThrough(o)||es.length>1)return false;const x=nodeById(farOf(es[0],o).id,p),role=m=>portCfg(m)?.role||'';
  return !!x&&x!==n&&!(role(x)&&role(x)===role(n))&&!(role(n)!=='switch'&&role(x)!=='switch');}
// The port to offer on o for a cable from port pid of n: the same number when it is free, else the next free one.
function portFor(n,pid,o,p=pg()){const L=portLayout(o),a=portOf(n,pid);if(!L)return'auto';const at=a&&!a.iface?L.ports.findIndex(q=>!q.iface&&q.num===a.num):-1,k=Math.max(0,at),q=[...L.ports.slice(k),...L.ports.slice(0,k)].find(q=>portFree(o,q,n,p));return q?q.id:'';}
// "C-004" -> "C-005": the label of the next cable in a row of patch cords.
const nextLabel=t=>{const m=String(t).match(/^(.*?)(\d{1,15})(\D*)$/);return m?m[1]+String(+m[2]+1).padStart(m[2].length,'0')+m[3]:'';};
// Connect a port from the inspector: choose the other shape (first the one this device is already patched to, then those
// with free ports) and, when it has ports, which one. The dialog stays open and offers the next free pair, so a whole
// row of patch cords is Enter, Enter, Enter; each cable is an undo step of its own.
function openPortConnect(n,pid){const p=pg(),free=o=>{const L=portLayout(o);return!!L&&L.ports.some(q=>portFree(o,q,n,p));},mates=o=>portLayout(o)?p.edges.filter(e=>e.s.id===n.id&&e.t.id===o.id||e.t.id===n.id&&e.s.id===o.id).length:0;const rankC=o=>!portLayout(o)?0:free(o)?2:1;
  const others=p.nodes.filter(o=>o!==n&&o.kind!=='container'&&!(o.kind==='shape'&&['text','note'].includes(o.type))).sort((a,b)=>rankC(b)-rankC(a)||mates(b)-mates(a)||(a.label||kindName(a)).localeCompare(b.label||kindName(b)));
  if(!others.length){toast('Add something to connect to first');return;}
  const name=o=>o.label||kindName(o),title=()=>`Connect ${portName(n,pid)} on ${name(n)}`;
  const portOpts=o=>{const L=portLayout(o);if(!L)return'<option value="auto">Nearest side</option>';return L.ports.map(q=>{const u=edgesAt(o,q.id,p).length,open=portFree(o,q,n,p);return`<option value="${q.id}"${u&&!isPassThrough(o)?' disabled':''}>${esc(portName(o,q.id))}${u?open?' (one side in use)':' (in use)':''}</option>`;}).join('');};
  const d=openDialog(title(),`<p id="pcMsg" role="status" style="margin:0" hidden></p><label class="fld"><span>To</span><select id="pcTo">${others.map(o=>`<option value="${o.id}">${esc(name(o))}${portLayout(o)?` · ${portLayout(o).ports.length} ports`:''}</option>`).join('')}</select></label>
    <label class="fld"><span>Port</span><select id="pcPort"></select></label><label class="fld"><span>Cable label (optional)</span><input type="text" id="pcLbl" class="mono" placeholder="e.g. C-105"></label>
    <p class="muted" style="margin:0">Or <button class="btn" id="pcPick" style="display:inline-flex">pick on the canvas</button></p>`,`<button class="btn" data-x id="pcEnd">Cancel</button><button class="btn primary" id="pcGo">Connect</button>`,'sm');
  const sTo=d.querySelector('#pcTo'),sP=d.querySelector('#pcPort'),lbl=d.querySelector('#pcLbl'),go=d.querySelector('#pcGo');
  const fill=()=>{const o=nodeById(sTo.value);sP.innerHTML=portOpts(o);const at=portFor(n,pid,o,p);if(at)sP.value=at;else sP.selectedIndex=[...sP.options].findIndex(x=>!x.disabled);go.disabled=sP.selectedIndex<0;};
  fill();sTo.onchange=fill;
  go.onclick=()=>{const o=nodeById(sTo.value);if(!o||!nodeById(n.id)||!sP.value)return;const e=makeEdge({id:n.id,port:pid},{id:o.id,port:sP.value});const l=lbl.value.trim();if(l)e.label=l;drawnLine(e);commit();requestRender();renderProps();
    const done=`Connected ${portName(n,pid)} → ${name(o)}${portOf(o,sP.value)?' · '+portName(o,sP.value):''}`,L=portLayout(n).ports,k=L.findIndex(q=>q.id===pid),next=[...L.slice(k+1),...L.slice(0,k)].find(q=>portFree(n,q,o,p));
    if(!next||!portLayout(o)||!portFor(n,next.id,o,p)){closeDialog();toast(done+(portLayout(o)?'. No free pair of ports is left':''));return;}
    pid=next.id;fill();lbl.value=l?nextLabel(l):'';const t=title(),dlg=d.querySelector('.dlg');dlg.querySelector('header h3').textContent=t;dlg.setAttribute('aria-label',t);d.querySelector('#pcEnd').textContent='Done';
    const msg=d.querySelector('#pcMsg');msg.hidden=false;msg.textContent=`${done}. Next: ${portName(n,pid)} → ${portName(o,sP.value)}`;if(document.activeElement===lbl)lbl.select();else go.focus();};
  lbl.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();go.click();}});
  d.querySelector('#pcPick').onclick=()=>{closeDialog();portPick={nodeId:n.id,port:pid};sel.clear();selChanged();toast(`Click a device (or one of its ports) to connect ${portName(n,pid)} · Esc cancels`);};}
// Alternative: "pick on canvas". The next click on a shape connects to the port nearest the click.
let portPick=null;
svg.addEventListener('pointerdown',ev=>{if(!portPick)return;ev.stopPropagation();ev.preventDefault();const h=ev.target.closest('[data-nid]');const src=nodeById(portPick.nodeId);const t=h&&nodeById(h.dataset.nid);
  if(t&&src&&t!==src){const w=toWorld(ev.clientX,ev.clientY);const L=portLayout(t);let port='auto';
    if(L){let best=null,bd=1e9;for(const q of L.ports){const pp=portPos(t,q.id);const d=Math.hypot(pp.x-w.x,pp.y-w.y)+(edgesAt(t,q.id,pg()).length&&!isPassThrough(t)?1e4:0);if(d<bd){bd=d;best=q.id;}}port=best||'auto';}
    const e=drawnLine(makeEdge({id:src.id,port:portPick.port},{id:t.id,port}));commit();requestRender();selectOnly([src.id]);lineIsLast(e);toast(`Connected ${portName(src,portPick.port)} → ${t.label||kindName(t)}${L?' · '+portName(t,port):''}`);}
  else toast('Cancelled');portPick=null;},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&portPick){portPick=null;toast('Cancelled');}});
document.addEventListener('pointerdown',e=>{if(portPick&&!svg.contains(e.target)){portPick=null;toast('Cancelled');}},true);
/* ---- trace card ---- */
// Trace card: the hops of a cable run with pass-through points marked; the run's connectors are
// highlighted on the canvas while the card is open.
const traceEl=document.createElement('div');traceEl.id='traceCard';traceEl.hidden=true;traceEl.setAttribute('role','status');stage.appendChild(traceEl);traceEl.addEventListener('pointerdown',e=>e.stopPropagation());
let _flashT=0;function flashEdges(es){const ids=new Set(es.map(e=>e.id));$$('#gEdges [data-eid],#gFront [data-eid]').forEach(g=>g.classList.toggle('trflash',ids.has(g.dataset.eid)));clearTimeout(_flashT);_flashT=setTimeout(()=>$$('#vp .trflash').forEach(g=>g.classList.remove('trflash')),1400);}
let traceSet=new Set();function closeTrace(){traceEl.hidden=true;if(traceSet.size){traceSet=new Set();requestRender();}}
function showTrace(e){const p=pg();const tr=traceEdge(e,p);traceSet=new Set(tr.edges.map(x=>x.id));requestRender();
  const hops=tr.hops.map((h,i)=>`<li${h.through?' class="thru"':''}>${h.n?`<button data-trn="${h.n.id}">${esc(i===0||i===tr.hops.length-1?endText(h,i===0?tr.edges[0]:tr.edges[tr.edges.length-1],p):hopText(h))}</button>`:'<span class="muted">(loose end)</span>'}${h.through?'<small>pass-through</small>':''}</li>`).join('');
  const cables=tr.edges.map(x=>x.label).filter(Boolean);const k=edgeNet(tr.edges[0],p);
  traceEl.innerHTML=`<header role="none"><b>Cable path</b><span class="muted">${tr.edges.length} segment${tr.edges.length>1?'s':''}${cables.length?' · '+esc(cables.join(', ')):''}${k&&k.text?' · '+esc(k.text):''}</span><button class="ibtn" data-trx title="Close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><ol>${hops}</ol>`;
  traceEl.hidden=false;flashEdges(tr.edges);return tr;}
traceEl.addEventListener('click',e=>{if(e.target.closest('[data-trx]')){closeTrace();return;}const b=e.target.closest('[data-trn]');if(b){selectOnly([b.dataset.trn]);const n=nodeById(b.dataset.trn);if(n)centerOn(n);}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!traceEl.hidden&&!document.querySelector('.scrim,.menu'))closeTrace();});
const _swP0=switchPage;switchPage=function(){closeTrace();return _swP0.apply(this,arguments);};
const _emTr0=edgeMarkup;edgeMarkup=function(e,p=pg(),forExport=false,z=1,hops=null){if(forExport||!traceSet.has(e.id))return _emTr0(e,p,forExport,z,hops);return _emTr0(Object.assign({},e,{style:Object.assign({},e.style,{halo:true,sw:(e.style.sw||1.75)+1.2,opacity:1})}),p,forExport,z,hops);};
/* right-click */
// Context menu: trace a cable path, or jump to a shape's ports.
const _ocP0=openCtx;openCtx=function(x,y,hit){const sm=showMenu;showMenu=function(items,...r){showMenu=sm;const es=selEdges(),ns=selNodes();const extra=[];
  if(es.length===1&&!ns.length)extra.push({l:'Trace cable path',a:()=>showTrace(es[0])});
  if(ns.length===1&&portLayout(ns[0]))extra.push({l:'Ports & connections…',a:()=>showSection('Ports','Interface ports')});
  if(extra.length)items=[...extra,'-',...items];return sm(items,...r);};try{return _ocP0(x,y,hit);}finally{showMenu=sm;}};
/* ---- report: cable & port map ---- */
// Cable & port map rows: one per cable run that touches at least one port, with both ends, the
// pass-through points between them, cable labels, the number of segments and the VLANs carried. Device, port number and
// port label of both ends are there once more on their own (fromDev … toLabel). scope: 'page', 'all' or page numbers.
function endParts(h,p){const q=h&&h.n&&portOf(h.n,h.port);if(!q){const t=endText(h,null,p),nm=h&&h.n?h.n.label||kindName(h.n):t;return[nm,t.startsWith(nm+' · ')?t.slice(nm.length+3):'',''];}const own=portLabel(h.n,h.port);return[h.n.label||kindName(h.n),q.name,own===q.name?'':own];}
function cableRows(scope='page'){const out=[];for(const p of Array.isArray(scope)?scope.map(i=>doc.pages[i]):scope==='all'?doc.pages:[pg()]){const done=new Set();
    for(const e of p.edges){if(done.has(e.id))continue;const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!(a&&portOf(a,e.s.port))&&!(b&&portOf(b,e.t.port)))continue;
      const tr=traceEdge(e,p);tr.edges.forEach(x=>done.add(x.id));const k=edgeNet(tr.edges[0],p);
      out.push(Object.assign({page:p.name,from:endText(tr.a,null,p),via:tr.hops.slice(1,-1).map(hopText).join(' → '),to:endText(tr.b,null,p),cables:tr.edges.map(x=>x.label).filter(Boolean).join(', '),segs:tr.edges.length,vlan:k&&k.text||'',eid:e.id,pid:p.id},Object.fromEntries([['from',tr.a],['to',tr.b]].flatMap(([k,h])=>endParts(h,p).map((v,i)=>[k+['Dev','Port','Label'][i],v])))));}}
  return out;}
// The columns with the parts of both ends come after the old ones, so a spreadsheet made for older files still fits.
const CABLE_PARTS=[['fromDev','From device'],['fromPort','From port'],['fromLabel','From label'],['toDev','To device'],['toPort','To port'],['toLabel','To label']];
// They must not be taken for an inventory (a column "… device" or "… label") when such a file is opened here.
const _ccP0=csvColumns;csvColumns=function(H,rows){const h=H.map(x=>String(x).trim().toLowerCase());return h.includes('from')&&h.includes('to')?_ccP0(H.map(x=>/^\s*(from|to) (device|port|label)\s*$/i.test(x)?'':x),rows):_ccP0.apply(this,arguments);};
function openCableMap(){const S=pagesOf(repPages()),rows=cableRows(S.pages),cols=[['from','From'],['via','Via'],['to','To'],['cables','Cables'],['vlan','VLAN'],['segs','Segments'],...(S.pages.length>1?[['page','Page']]:[])];
  const d=openDialog('Cable & port map',`${scopeBar()}<p class="muted" style="margin:0">${rows.length} run${rows.length===1?'':'s'} that touch${rows.length===1?'es':''} a port</p>
    ${rows.length?`<div class="tbl-wrap stick1"><table><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>`<tr class="click" data-row="${i}">${cols.map(c=>`<td${c[0]==='vlan'||c[0]==='cables'?' class="mono"':''}>${esc(String(r[c[0]]??''))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<p class="muted">No lines end on a patch panel, switch or jack port yet. Add one from the “Patching & ports” library section and drag lines onto its ports.</p>'}`,
    `${rawList()}<button class="btn" id="cmCsv"${rows.length?'':' disabled'}>Download CSV</button>${listButtons}<button class="btn" data-x>Close</button>`,'wide');
  onScope(d,openCableMap);onList(d,'cabling',cols,rows);
  onRows(d,i=>{const row=rows[i];const pi=doc.pages.findIndex(p=>p.id===row.pid);closeDialog();if(pi!==doc.active)switchPage(pi);const ed=edgeById(row.eid);if(ed)showTrace(ed);});
  d.addEventListener('click',e=>{if(e.target.closest('#cmCsv')){const q=csvq;const all=[...cols,...CABLE_PARTS],csv=[all.map(c=>c[1]).join(','),...rows.map(r=>all.map(c=>q(String(r[c[0]]??''))).join(','))].join('\n');
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=(doc.title||'diagram').replace(/[^\w.-]+/g,'_')+'-cable-map.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);}});}
(function(){const rp=MENUS[5][1];MENUS[5][1]=()=>{const a=rp();a.push({l:'Cable & port map…',a:openCableMap});return a;};})();
(function(){const vw=MENUS[2][1];MENUS[2][1]=()=>{const a=vw();const set=m=>()=>{pg().settings.portEnds=m;commit();requestRender();};a.push('-',{h:'Port names at line ends'},{l:'Auto (where there is room)',ck:()=>portEndsMode(pg())==='auto',a:set('auto')},{l:'Always',ck:()=>portEndsMode(pg())==='on',a:set('on')},{l:'Never',ck:()=>portEndsMode(pg())==='off',a:set('off')});return a;};})();
const ppCSS=document.createElement('style');ppCSS.textContent=`.pplist{display:grid;gap:3px;max-height:340px;overflow:auto;margin-top:4px;padding-right:2px}
.pprow{display:grid;grid-template-columns:28px minmax(0,1fr) minmax(0,1.15fr) 72px;gap:5px;align-items:center;font-size:12px;padding:2px 0;border-bottom:1px dashed var(--line)}.pprow .ppn{color:var(--ink-3);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pprow.used .ppn{color:var(--ok);font-weight:600}.pprow .pplbl{min-width:0;height:26px;font-size:12px;padding:0 5px}.pprow .ppto{min-width:0;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}#propBody .pprow .btn{min-height:26px;padding:0 4px;font-size:11.5px}@media (pointer:coarse){#propBody .pprow .btn{min-height:38px}}
#traceCard{position:absolute;z-index:6;right:12px;top:12px;width:min(320px,calc(100% - 24px));background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:8px 10px;font-size:12.5px}#traceCard[hidden]{display:none}
#traceCard header{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#traceCard header .muted{flex:1;font-size:11.5px}#traceCard ol{margin:6px 0 0;padding-left:20px;display:grid;gap:2px}#traceCard li button{border:0;background:none;color:var(--accent-text,var(--accent));padding:2px 0;text-align:left;cursor:pointer;font-size:12.5px}
#traceCard li small{color:var(--ink-3);margin-left:6px}#traceCard li.thru::marker{color:var(--ink-3)}
#vp .trflash path:not([pointer-events="stroke"]){animation:trf .35s ease-in-out 4 alternate}@keyframes trf{to{stroke-width:6px;opacity:.55}}#gFront .trflash path:not([pointer-events="stroke"]){animation-name:trs}@keyframes trs{to{opacity:.25}}
.pvtag{display:inline-block;box-sizing:border-box;max-width:100%;overflow:hidden;text-overflow:ellipsis;vertical-align:bottom;padding:0 6px;margin-right:5px;border:1.5px solid var(--line-2);border-radius:9px;font:500 10.5px/15px var(--f-mono);white-space:nowrap;color:var(--ink);background:var(--canvas)}.pvwarn{display:inline-block;width:15px;margin-right:5px;border-radius:50%;background:var(--danger);color:#fff;font:700 11px/15px var(--f-ui);text-align:center;vertical-align:bottom}
#gNodes .pn{display:none}${PN_AT.map((v,i)=>`#svg.pz${i} #gNodes .pn${i}`).join()}{display:inline}`;document.head.appendChild(ppCSS);
/* ---- template: structured cabling ---- */
// Template: structured cabling from an access switch through a patch panel to wall jacks.
TEMPLATES.push({id:'cabling',name:'Structured cabling (switch → patch panel → wall jacks)',desc:'An access switch patched to a 24-port panel, horizontal runs to wall plates on the office floor, and the devices on each jack. Every line lands on a real port; trace any run end to end.',build(){
  const b=TB('Structured cabling',{route:'ortho',arrow:'none',grid:'square'});const{p,add,link}=b;
  add('z_group',0,0,'Comms room · rack R1',{box:[20,20,660,330],style:{color:'#3b74e0'}});add('z_group',0,0,'Office floor 2',{box:[720,20,760,620],style:{color:'#23a06f'}});
  const core=add('i_net_router',58,270,'Core / firewall',{data:{host:'core-fw',ip:'10.0.0.1'}});
  const sw=add('s_sw24_ports',380,250,'SW-ACC-01',{data:{host:'sw-acc-01',ip:'10.0.99.11'}});
  const pp=add('s_pp24_ports',380,110,'PP-A (Cat6)');
  sw.ifaces=[];const vl={1:'10',2:'10',3:'40',4:'10',5:'',6:'30'};for(let k=1;k<=24;k++)ifNew(sw,{name:'Gi1/0/'+k,mode:k===5?'trunk':'access',vlan:k===5?'99':vl[k]||'',vlans:k===5?'10,30,40,99':''});
  for(let j=25;j<=28;j++)ifNew(sw,{name:'Te1/1/'+j,mode:'trunk',vlans:'1-4094'});
  const jacks=[['2.01','s_jack2_ports',820,150],['2.02','s_jack2_ports',820,330],['2.03','s_jack1_ports',820,500],['2.04','s_floor4_ports',1100,560]];
  const J=jacks.map(([n,id,x,y])=>add(id,x,y,n));
  const pc=add('i_compute_desktop',1150,110,'Desk PC 2.01A',{data:{host:'pc-201a',ip:'10.0.10.21'}}),ph=add('i_compute_phone',1350,170,'IP phone 2.01B',{data:{host:'phone-201b'}}),
        pc2=add('i_compute_desktop',1150,300,'Desk PC 2.02A',{data:{host:'pc-202a',ip:'10.0.10.22'}}),ap=add('i_net_ap',1150,440,'Ceiling AP 2.03',{data:{host:'ap-203'}}),pr=add('i_compute_printer',1350,600,'Printer 2.04',{data:{host:'prn-204',ip:'10.0.30.40'}});
  pp.portInfo={p1:{label:'2.01A'},p2:{label:'2.01B'},p3:{label:'2.02A'},p4:{label:'2.02B'},p5:{label:'2.03'},p6:{label:'2.04-1'}};
  const cord={style:{stroke:'#8b5cf6',sw:1.5},route:'curved'},run={style:{stroke:'#3b74e0',sw:2}};
  const sP=[1,2,3,4,5,6];const ppToJack=[[1,0,'p1'],[2,0,'p2'],[3,1,'p1'],[4,1,'p2'],[5,2,'p1'],[6,3,'p1']];
  sP.forEach(k=>link(sw,pp,Object.assign({sp:'p'+k,tp:'p'+k,label:''},cord)));
  ppToJack.forEach(([k,j,jp])=>link(pp,J[j],Object.assign({sp:'p'+k,tp:jp,label:'H-2'+String(k).padStart(2,'0')},run)));
  link(J[0],pc,{sp:'p1',tp:'w'});link(J[0],ph,{sp:'p2',tp:'w'});link(J[1],pc2,{sp:'p1',tp:'w'});link(J[2],ap,{sp:'p1',tp:'w'});link(J[3],pr,{sp:'p1',tp:'w'});
  link(sw,core,{sp:'p25',tp:'s',label:'uplink',style:{sw:3}});
  add('s_note_basic',340,480,'Purple = patch cords in the rack, blue = horizontal runs (labelled H-2xx). Right-click a line → Trace cable path, or open Reports → Cable & port map. Switch ports are coloured by the VLAN on each interface.',{w:520,h:110});
  routeAround(p);return p;}});
TPL_CATS.find(x=>x[0]==='net')[2].push('cabling');
/* ---- interface ports: keep the line's interface and the port it sits on in step ---- */
const _ifSeen=new WeakMap();
// Keep each connector end's interface (data.sif / tif) and the interface port it sits on in step,
// whichever was edited last; ends on ports that no longer exist fall back to 'auto'.
function syncIfPorts(p){for(const e of p.edges){const last=_ifSeen.get(e)||{};e.data=e.data||{};
  for(const[end,f]of[['s','sif'],['t','tif']]){const x=e[end];if(!x||!x.id)continue;let port=String(x.port||'');if(/^(p\d+|if:)/.test(port)){const n0=nodeById(x.id,p);const live=n0&&(port.startsWith('if:')?ifById(n0,port.slice(3))&&portOf(n0,port):!portCfg(n0)||portOf(n0,port));if(!live){x.port='auto';port='auto';}}const iid=e.data[f]||'';const pk=end+'p',fk=end+'f';
    if(port.startsWith('if:')&&port!==last[pk]){const n=nodeById(x.id,p);if(n&&ifById(n,port.slice(3)))e.data[f]=port.slice(3);else x.port='auto';}
    else if(iid!==last[fk]&&port.startsWith('if:')&&iid&&port!=='if:'+iid){const n=nodeById(x.id,p);if(n&&portOf(n,'if:'+iid))x.port='if:'+iid;}}
  _ifSeen.set(e,{sp:String(e.s.port||''),sf:e.data.sif||'',tp:String(e.t.port||''),tf:e.data.tif||''});}}
const _cmIf0=commit;commit=function(){try{for(const p of doc.pages)syncIfPorts(p);}catch(_){}return _cmIf0.apply(this,arguments);};
// Interface ports appear on selection, so redraw when the set of selected port-bearing devices
// changes.
let _selIfLast=new Set();const _scIf0=selChanged;selChanged=function(){const r=_scIf0.apply(this,arguments);try{const now=new Set([...sel].filter(id=>{const n=nodeById(id);const L=n&&portLayout(n);return L&&L.cfg.edge;}));
  if(now.size||_selIfLast.size){if([...now].some(x=>!_selIfLast.has(x))||[..._selIfLast].some(x=>!now.has(x)))requestRender();}_selIfLast=now;}catch(_){}return r;};
// Move every line end that names an interface of this device onto that interface's port.
function moveLinesOntoPorts(n,p=pg()){let k=0;for(const e of p.edges)for(const[end,f]of[['s','sif'],['t','tif']]){if(e[end].id!==n.id)continue;const iid=e.data?.[f];if(iid&&portOf(n,'if:'+iid)&&e[end].port!=='if:'+iid){e[end].port='if:'+iid;k++;}}
  if(k){commit();requestRender();}toast(k?`Moved ${k} line end${k>1?'s':''} onto ${n.label||kindName(n)}’s ports`:'Every line already sits on its port');return k;}
(function(){const vw=MENUS[2][1];MENUS[2][1]=()=>{const a=vw();const set=m=>()=>{pg().settings.ifPorts=m;commit();requestRender();};a.push({h:'Interface ports on devices'},{l:'When selected',ck:()=>ifPortsMode(pg())==='selected',a:set('selected')},{l:'Always',ck:()=>ifPortsMode(pg())==='always',a:set('always')},{l:'Never',ck:()=>ifPortsMode(pg())==='never',a:set('never')});return a;};})();
const _rpIfP=renderProps;renderProps=function(){_rpIfP.apply(this,arguments);const sec=$('#portSec');const n=selNodes()[0];if(!sec||!n)return;const L=portLayout(n);if(!L||L.cfg.mode!=='if')return;
  sec.querySelector('h4').innerHTML=`Interface ports <span class="muted">(${L.ports.filter(q=>edgesAt(n,q.id,pg()).length).length} of ${L.ports.length} in use)</span>`;
  sec.querySelectorAll('[data-pp="pfx"],[data-pp="sfpPfx"]').forEach(x=>x.closest('.row2')?.remove());
  const stray=pg().edges.filter(e=>[['s','sif'],['t','tif']].some(([end,f])=>e[end].id===n.id&&e.data?.[f]&&e[end].port!=='if:'+e.data[f]&&portOf(n,'if:'+e.data[f]))).length;
  const note=sec.querySelector('p.muted:last-child');if(note)note.textContent='Each interface without a parent is a port you can drag a line onto. Add or rename them under Interfaces & VLANs.';
  if(stray)note?.insertAdjacentHTML('beforebegin',`<button class="btn" data-pp="ontoports" style="width:100%;margin-top:6px">Move ${stray} line end${stray>1?'s':''} onto their ports</button>`);};
$('#propBody').addEventListener('click',ev=>{const b=ev.target.closest('[data-pp="ontoports"]');if(!b)return;ev.stopPropagation();const n=selNodes()[0];if(n){moveLinesOntoPorts(n);renderProps();}},true);
