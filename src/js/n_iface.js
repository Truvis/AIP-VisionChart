/*
 * n_iface.js — network interfaces on devices, VLANs on links, VLAN colouring and highlighting
 *
 * Devices can list their interfaces (node.ifaces, see the format below). A connector records
 * which interface it uses at each end (data.sif / data.tif). From those, edgeNet() works out
 * which VLANs a link carries and whether the two ends disagree (an access port in VLAN 10 cabled
 * to one in VLAN 20, a trunk that does not allow the host's VLAN, two trunks with nothing in
 * common). Devices without interfaces fall back to their own VLAN field or their zone's VLAN.
 */
/* ============================== INTERFACES, VLANS & LINK ENDS ==============================
   n.ifaces = [{id,name,mode:'access'|'trunk'|'bridge'|'routed',vlan,vlans,ip,mac,parent,note}]
   e.data.sif / e.data.tif = interface id on the source / target node; e.data.vlan = explicit VLAN override */
// Interface modes: access (one untagged VLAN), trunk (802.1Q tagged VLANs plus an optional
// native VLAN), bridge (a VLAN-aware Linux bridge such as Proxmox's vmbr0, treated like a trunk)
// and routed (layer 3, typically a sub-interface such as igb1.20).
const IFMODES=[['access','Access'],['trunk','Trunk (802.1Q)'],['bridge','Bridge (VLAN-aware)'],['routed','Routed / L3']];
const ifById=(n,id)=>id&&n&&n.ifaces?n.ifaces.find(i=>i.id===id)||null:null;
const isTrunkIf=i=>i&&(i.mode==='trunk'||i.mode==='bridge');
// VLAN list text -> Set of ids: "10,20 30-35", "all" (1-4094). Ranges are clamped to 1-4094 and
// reversed ranges are accepted.
function parseVlans(s){const out=new Set();String(s||'').split(/[\s,;]+/).filter(Boolean).forEach(t=>{if(/^all$/i.test(t)){for(let v=1;v<=4094;v++)out.add(String(v));return;}
  const m=t.match(/^(\d{1,4})(?:-(\d{1,4}))?$/);if(!m)return;let a=+m[1],b=m[2]!=null?+m[2]:a;if(a>b)[a,b]=[b,a];for(let v=Math.max(1,a);v<=Math.min(4094,b);v++)out.add(String(v));});return out;}
// Set of ids -> compact text: runs of three or more become ranges ("10-12,20").
function compactVlans(set){const a=[...set].map(Number).sort((x,y)=>x-y);const r=[];for(let i=0;i<a.length;){let j=i;while(j+1<a.length&&a[j+1]===a[j]+1)j++;r.push(j-i>=2?`${a[i]}-${a[j]}`:j>i?`${a[i]},${a[j]}`:`${a[i]}`);i=j+1;}return r.join(',');}
// Every VLAN there is (0 and 4095 are reserved). Shared, so never changed.
const ALL_VLANS=new Set(Array.from({length:4094},(_,i)=>String(i+1)));
// VLANs an interface carries: a trunk's allowed list plus its native VLAN, or the single access VLAN. A trunk without
// a list allows all, as switches do.
function ifCarries(i){if(!i)return null;if(!isTrunkIf(i))return parseVlans(i.vlan);const l=String(i.vlans||'').trim();if(!l||/^all$/i.test(l))return ALL_VLANS;const s=parseVlans(l);if(s.size)parseVlans(i.vlan).forEach(v=>s.add(v));return s;}
// Connectors attached to a given interface.
function ifUsedBy(n,i,p=pg()){return p.edges.filter(e=>(e.s.id===n.id&&e.data?.sif===i.id)||(e.t.id===n.id&&e.data?.tif===i.id));}
// A VLAN id as written in the sets: "010" and " 10 " are 10.
const vid=v=>[...parseVlans(v)][0]||String(v||'');
function ifLabel(i){if(!i)return'';return i.name||'(unnamed)';}

/* what VLANs one end of a link carries */
// { set, trunk, src: where it comes from, mode, native: the VLAN of untagged frames on a trunk } or null when nothing
// is known. port: the port the cable is plugged into (hl_model.js looks at the settings of that port first).
function endInfo(n,iface,p,port){if(!n)return null;if(iface){const s=ifCarries(iface);return{set:s,trunk:isTrunkIf(iface),src:'if',mode:iface.mode,native:isTrunkIf(iface)?[...parseVlans(iface.vlan)][0]||'':''};}
  if(n.kind==='container'){const v=zoneVlan(n);return v?{set:new Set([v]),trunk:false,src:'zone'}:null;}
  if(n.ifaces&&n.ifaces.length)return null;                     // multi-NIC device with no interface picked: unknown
  if(!isAsset(n))return null;const v=netOf(n,p).vlan;if(!v)return null;const set=parseVlans(v);return set.size?{set,trunk:set.size>1,src:'node'}:null;}
const vlansText=(set,trunk)=>trunk?`trunk ${set.size>=4094?'all':compactVlans(set)}`:`VLAN ${[...set][0]}`;
// The VLAN picture of one connector:
//   explicit data.vlan on the connector   wins
//   trunk to trunk                        VLANs both allow; a mismatch if there are none, or if the native VLANs differ
//   trunk to access / host                the host's VLAN, a mismatch if the trunk lacks it, or if an access port meets
//                                         a trunk whose untagged frames belong to another VLAN
//   access to access                      the source VLAN, a mismatch if they differ
//   only one end known                    that end's VLANs
// text is the short label drawn on the connector ("VLAN 20", "trunk 10-12,20" or the mismatch). A and B: what is known
// about the two ends (endInfo).
function edgeNet(e,p=pg()){const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);const sI=ifById(a,e.data?.sif),tI=ifById(b,e.data?.tif);
  const r={sI,tI,a,b,A:null,B:null,vlans:null,trunk:false,mismatch:null,explicit:false,text:''};
  if(e.data?.vlan){const s=parseVlans(e.data.vlan);if(s.size){r.vlans=s;r.trunk=s.size>1;r.explicit=true;}}
  else{const A=r.A=endInfo(a,sI,p,e.s.port),B=r.B=endInfo(b,tI,p,e.t.port);
    if(A&&B&&A.set.size&&B.set.size){if(A.trunk&&B.trunk){r.vlans=new Set([...A.set].filter(v=>B.set.has(v)));r.trunk=true;if(!r.vlans.size)r.mismatch=`trunks share no VLANs`;
          else if(A.mode==='trunk'&&B.mode==='trunk'&&A.native&&B.native&&A.native!==B.native)r.mismatch=`native VLAN ${A.native} ≠ ${B.native}`;}
      else if(A.trunk||B.trunk){const T=A.trunk?A:B,X=A.trunk?B:A;const v=[...X.set][0];r.vlans=new Set([v]);if(!T.set.has(v))r.mismatch=`trunk doesn’t carry VLAN ${v}`;
          else if(T.mode==='trunk'&&X.mode==='access'&&T.native&&T.native!==v)r.mismatch=`access VLAN ${v} on a trunk with native VLAN ${T.native}`;}
      else{const va=[...A.set][0],vb=[...B.set][0];r.vlans=new Set([va]);if(va!==vb)r.mismatch=`VLAN ${va} ≠ ${vb}`;}}
    else if(A&&A.set.size){r.vlans=A.set;r.trunk=A.trunk;}else if(B&&B.set.size){r.vlans=B.set;r.trunk=B.trunk;}}
  if(r.vlans&&r.vlans.size)r.text=vlansText(r.vlans,r.trunk);if(r.mismatch)r.text=r.mismatch;return r;}
// True when a shape is in VLAN v: a zone with that VLAN, an interface carrying it, or the shape's
// own (or inherited) VLAN.
function nodeCarries(n,p,v){v=String(v);if(n.kind==='container')return zoneVlan(n)===v;if(n.ifaces&&n.ifaces.some(i=>ifCarries(i).has(v)))return true;return isAsset(n)&&parseVlans(netOf(n,p).vlan||'').has(v);}

/* stable colour per VLAN across the document */
let _vpal=null;
// Every VLAN id mentioned anywhere in the document, sorted. Lists of 64 or more ids (such as
// "all" on a trunk) are skipped so the legend stays useful.
function allVlans(){const s=new Set();for(const p of doc.pages){for(const n of p.nodes){const z=n.kind==='container'?zoneVlan(n):'';if(z)s.add(z);const few=x=>{const vs=parseVlans(x);if(vs.size<64)vs.forEach(v=>s.add(v));};if(n.data?.vlan)few(n.data.vlan);(n.ifaces||[]).forEach(i=>{if(i.vlan)few(i.vlan);if(!isTrunkIf(i))return;const vs=parseVlans(i.vlans);if(vs.size<64)vs.forEach(v=>s.add(v));});}
  for(const e of p.edges)if(e.data?.vlan){const vs=parseVlans(e.data.vlan);if(vs.size<64)vs.forEach(v=>s.add(v));}}return[...s].sort((a,b)=>a-b);}
// Stable colour per VLAN: the sorted VLAN list mapped onto the colour-by palette, rebuilt on each
// render.
function vlanColor(v){if(!_vpal){_vpal={};allVlans().forEach((x,i)=>_vpal[x]=CB_PAL[i%CB_PAL.length]);}return _vpal[String(v)]||CB_PAL[(+v||0)%CB_PAL.length];}
// VLAN highlight: shapes and links that do not carry the highlighted VLAN are faded.
let hlVlan='';
function setHlVlan(v){hlVlan=v?String(v):'';requestRender();renderLegend();updateStatus();if(hlVlan)toast(`Highlighting VLAN ${hlVlan}. Esc or View → Clear VLAN highlight to stop.`);}

/* ---- rendering hooks ---- */
const _rnd0=render;render=function(){_vpal=null;return _rnd0.apply(this,arguments);};
// While a page is drawn, the VLANs of a cable are worked out once and not for every place that asks (wp_ports.js).
let _nets=null;const oncePerDrawing=(p,f)=>{const was=_nets;_nets={p,by:new Map()};try{return f();}finally{_nets=was;}};
const _rndS0=renderSome;renderSome=function(){_vpal=null;return oncePerDrawing(pg(),()=>_rndS0.apply(this,arguments));};
const _sci0=sceneItems;sceneItems=function(p){return oncePerDrawing(p,()=>_sci0.apply(this,arguments));};
// Connector rendering with VLAN information: interface names become the end labels (unless a
// physical port is drawn), the VLAN text joins the protocol label, and with "colour lines by
// VLAN" an access link takes its VLAN's colour, a trunk is drawn thicker and a mismatch turns red
// and dashed. During a highlight, links without the VLAN fade to 12 % opacity. The connector is
// copied before these changes, so the document itself is never modified by rendering.
// A copy of a cable with its interface and VLAN names filled in.
function withNet(e,p){const anyIf=e.data&&(e.data.sif||e.data.tif||e.data.vlan),lines=p.settings?.vlanLines;if(!anyIf&&!lines)return e;const k=edgeNet(e,p),d=Object.assign({},e.data);
  const onPort=(id,pt)=>typeof portOf==='function'&&!!portOf(nodeById(id,p),pt);if(!d.sport&&k.sI&&!onPort(e.s.id,e.s.port))d.sport=ifLabel(k.sI);if(!d.tport&&k.tI&&!onPort(e.t.id,e.t.port))d.tport=ifLabel(k.tI);
  if(k.text)d.proto=[e.data?.proto,typeof vlanLabel==='function'?vlanLabel(k):k.text].filter(Boolean).join(' · ');return Object.assign({},e,{data:d});}
shownData=(e,p)=>withNet(e,p).data||{};
const _em0=edgeMarkup;edgeMarkup=function(e,p=pg(),forExport=false,z=1,hops=null){
  const st=p.settings||{};const anyIf=e.data&&(e.data.sif||e.data.tif||e.data.vlan);if(!anyIf&&!st.vlanLines&&!hlVlan)return _em0(e,p,forExport,z,hops);
  const k=edgeNet(e,p);const v=Object.assign({},withNet(e,p),{style:Object.assign({},e.style)});
  if(st.vlanLines&&(!e.style.stroke||e.style.stroke==='auto')){if(k.mismatch){v.style.stroke='#dc4a4a';v.style.dash=v.style.dash||'6 4';}else if(k.vlans&&k.vlans.size===1&&!k.trunk)v.style.stroke=vlanColor([...k.vlans][0]);else if(k.trunk)v.style.sw=(e.style.sw||1.75)+1.5;}
  if(hlVlan&&!forExport&&!(k.vlans&&k.vlans.has(hlVlan)))v.style.opacity=Math.min(e.style.opacity??1,.12);
  return _em0(v,p,forExport,z,hops);};
// During a highlight, shapes without the VLAN are wrapped in a faded group (zones less faded).
const _nm0=nodeMarkup;nodeMarkup=function(n,p=pg(),forExport=false){const m=_nm0(n,p,forExport);if(!hlVlan||forExport||nodeCarries(n,p,hlVlan))return m;
  return`<g opacity="${n.kind==='container'?.35:.16}">${m}</g>`;};
// VLAN legend (when VLAN colouring or a highlight is on): one entry per VLAN with its colour and
// link count; clicking an entry highlights it.
const _rl0=renderLegend;renderLegend=function(){_rl0();const p=pg();if(!p.settings.vlanLines&&!hlVlan)return;const vl=allVlans();
  // Lines of the type WAN have a colour of their own, which is no VLAN.
  const wan=p.edges.filter(e=>e.data?.medium==='wan'&&/^#/.test(e.style.stroke||''));
  // What each line carries is asked once, and not for every VLAN again.
  const nets=p.edges.map(e=>edgeNet(e,p).vlans).filter(Boolean),cnt=v=>nets.filter(s=>s.has(String(v))).length;const rows=vl.filter(v=>cnt(v)||hlVlan===v);
  const h=`<div class="lh" style="${legendEl.hidden?'':'margin-top:6px;border-top:1px solid var(--line);padding-top:6px'}"><b>Lines by VLAN</b></div>
    ${rows.map(v=>`<button class="lrow" data-vl="${esc(v)}" aria-pressed="${hlVlan===v}" style="${hlVlan===v?'background:var(--accent-2)':''}"><span class="dot" style="background:${vlanColor(v)};border-color:${vlanColor(v)}"></span><span>${esc(typeof tagText==='function'&&tagOf(vlanGroup(),v)?tagText(vlanGroup(),tagOf(vlanGroup(),v)):'VLAN '+v)}</span><span class="n">${cnt(v)}</span></button>`).join('')||'<p class="muted" style="margin:4px 0 0">No lines carry a VLAN yet.</p>'}
    ${[...new Set(wan.map(e=>e.style.stroke))].slice(0,3).map(c=>`<div class="lrow lgwan"><span class="dot" style="background:${esc(c)};border-color:${esc(c)}"></span><span>Internet connection (WAN)</span><span class="n">${wan.filter(e=>e.style.stroke===c).length}</span></div>`).join('')}
    <p class="muted" style="margin:4px 6px 0;font-size:11px">Thick = trunk · red dashed = mismatch. Click a VLAN to highlight it.</p><button class="btn lgoff" data-vl-x>Stop colouring the lines</button>`;
  if(legendEl.hidden){legendEl.innerHTML='';legendEl.hidden=false;}legendEl.insertAdjacentHTML('beforeend',h);};
legendEl.addEventListener('click',e=>{if(e.target.closest('[data-vl-x]')){pg().settings.vlanLines=false;hlVlan='';commit();requestRender();renderProps();return;}const b=e.target.closest('[data-vl]');if(b){e.stopPropagation();setHlVlan(hlVlan===b.dataset.vl?'':b.dataset.vl);}},true);
// Escape clears the highlight unless a dialog or menu is open.
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&hlVlan&&!document.querySelector('.scrim,.menu')&&!e.target.closest('input,textarea,select')){setHlVlan('');}});
// Status bar note while a VLAN is highlighted.
const stVlan=document.createElement('span');stVlan.id='stVlan';stVlan.className='mono';stVlan.style.color='var(--accent)';$('#status').appendChild(stVlan);
const _us0=updateStatus;updateStatus=function(){_us0.apply(this,arguments);stVlan.textContent=hlVlan?`VLAN ${hlVlan} highlighted`:'';stVlan.hidden=!hlVlan;};

/* ---- auto-pick interfaces when a line is drawn ---- */
// Choose a free interface on n for a new link to other. Interfaces already used by another link are
// skipped (sub-interfaces share their parent's cable). Preference: an access port in the VLAN the
// other end needs; a trunk when the other end is itself a multi-interface device or a trunk;
// otherwise an unconfigured port. A host in VLAN x is never placed on a trunk port automatically
// (usually a mistake), so the end is left for the user to choose.
function pickIface(n,other,otherIf,p,usedExtra){if(!n||!n.ifaces||!n.ifaces.length)return null;const used=new Set(p.edges.flatMap(e=>[e.s.id===n.id?e.data?.sif:null,e.t.id===n.id?e.data?.tif:null]).filter(Boolean));if(usedExtra)used.add(usedExtra);
  const free=n.ifaces.filter(i=>!used.has(i.id)&&!(i.parent&&!isTrunkIf(i)&&i.mode==='routed'));            // sub-interfaces ride on their parent's cable
  const want=other?(otherIf?ifCarries(otherIf):endInfo(other,null,p)?.set):null;const wv=want&&want.size===1&&!isTrunkIf(otherIf)?[...want][0]:null;
  const otherMulti=!!(other&&other.ifaces&&other.ifaces.length)||isTrunkIf(otherIf);
  if(wv){const ex=free.find(i=>!isTrunkIf(i)&&String(i.vlan)===wv);if(ex)return ex;const tr=free.find(i=>isTrunkIf(i)&&ifCarries(i).has(wv)&&!otherMulti);if(tr)return null;}  // a host in VLAN x on a trunk port is usually wrong: leave it for the user
  if(otherMulti){const tr=free.find(i=>isTrunkIf(i)&&!i.parent);if(tr)return tr;}
  return wv?null:free.find(i=>!i.parent&&!isTrunkIf(i)&&!i.vlan)||null;}
// Fill in the interface at each end of a new connector where none is set.
function autoIfaces(e,p=pg()){const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);if(!a||!b)return;e.data=e.data||{};
  if(!e.data.sif){const i=pickIface(a,b,ifById(b,e.data.tif),p);if(i)e.data.sif=i.id;}
  if(!e.data.tif){const i=pickIface(b,a,ifById(a,e.data.sif),p);if(i)e.data.tif=i.id;}}
// Every connector created anywhere (drawing, templates, imports) gets automatic interfaces.
const _mkE0=makeEdge;makeEdge=function(s,t,o){const e=_mkE0(s,t,o);try{autoIfaces(e);}catch(_){}return e;};

/* ---- interface editing ---- */
// Add an interface to a node with default fields; returns it.
function ifNew(n,o={}){const i=Object.assign({id:uid(),name:'',mode:'access',vlan:'',vlans:'',ip:'',mac:'',parent:'',note:''},o);(n.ifaces=n.ifaces||[]).push(i);return i;}
function nextIfName(n,base='eth'){const used=new Set((n.ifaces||[]).map(i=>i.name));let k=0;while(used.has(base+k))k++;return base+k;}
// Remove an interface and its sub-interfaces, and clear any connector end that referenced them.
function removeIface(n,id){if(!n.ifaces)return;const kill=new Set([id,...n.ifaces.filter(i=>i.parent===id).map(i=>i.id)]);n.ifaces=n.ifaces.filter(i=>!kill.has(i.id));
  for(const p of doc.pages)for(const e of p.edges){if(e.s.id===n.id&&kill.has(e.data?.sif))delete e.data.sif;if(e.t.id===n.id&&kill.has(e.data?.tif))delete e.data.tif;}}
// [[vlan, zone]] for the zones on a page that declare a VLAN (first zone per VLAN).
function zoneVlanList(p=pg()){const m=new Map();p.nodes.forEach(z=>{if(z.kind!=='container')return;const v=zoneVlan(z);if(v&&!m.has(v))m.set(v,z);});return[...m.entries()].sort((a,b)=>a[0]-b[0]);}
// Router-on-a-stick: make sure the device has a trunk carrying every zone VLAN, then add one routed
// sub-interface per VLAN (trunk.vlan) whose address is the zone's gateway with the zone's prefix.
function addSubIfacesFromZones(n){const zs=zoneVlanList();if(!zs.length){toast('No zones with a VLAN on this page');return 0;}
  let base=(n.ifaces||[]).find(i=>isTrunkIf(i)&&!i.parent);if(!base)base=ifNew(n,{name:nextIfName(n),mode:'trunk',vlans:zs.map(z=>z[0]).join(',')});
  else{const s=parseVlans(base.vlans);zs.forEach(([v])=>s.add(v));base.vlans=compactVlans(s);}
  let k=0;for(const[v,z]of zs){if(n.ifaces.some(i=>i.parent===base.id&&String(i.vlan)===v))continue;const zn=zoneNet(z);const gw=z.data?.gateway;
    ifNew(n,{name:`${base.name||'eth'}.${v}`,mode:'routed',vlan:v,parent:base.id,ip:gw&&zn?`${gw}/${zn.p}`:'',note:z.label||''});k++;}
  return k;}
// Proxmox host: add a VLAN-aware bridge vmbrN on the first physical NIC (creating eno1 as a trunk
// if needed), carrying the host's IP and VLAN.
function addProxmoxBridge(n){let nic=(n.ifaces||[]).find(i=>!i.parent&&i.mode!=='bridge');if(!nic)nic=ifNew(n,{name:'eno1',mode:'trunk',vlans:'2-4094'});
  const used=new Set(n.ifaces.map(i=>i.name));let k=0;while(used.has('vmbr'+k))k++;const ip=n.data?.ip&&looksIPv4(n.data.ip)?n.data.ip:'';
  const k0=netOf(n,pg());return ifNew(n,{name:'vmbr'+k,mode:'bridge',vlans:'2-4094',vlan:k0.vlan||'',parent:nic.id,ip:ip&&!ip.includes('/')&&k0.prefix!=null?ip+'/'+k0.prefix:ip,note:'VLAN-aware Linux bridge'});}
// Switch: add an uplink trunk (all zone VLANs) if there is none, then count access ports.
function addSwitchPorts(n,count=8){const zs=zoneVlanList();const base=(n.ifaces||[]).length;let up=(n.ifaces||[]).find(i=>isTrunkIf(i)&&/uplink|sfp|te|xe/i.test(i.name));
  if(!up)ifNew(n,{name:'uplink1',mode:'trunk',vlans:zs.length?zs.map(z=>z[0]).join(','):'1-4094'});
  for(let i=0;i<count;i++)ifNew(n,{name:`port${base+i+1}`,mode:'access',vlan:''});}

// Styles for the interface cards in the inspector.
const ifCSS=document.createElement('style');ifCSS.textContent=`.ifc{border:1px solid var(--line);border-radius:8px;padding:6px;display:grid;gap:5px;background:var(--canvas)}
.ifc+.ifc{margin-top:6px}.ifc.sub{margin-left:8px;border-style:dashed}.ifh{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:3px;align-items:center}
.ifh .ibtn{width:22px;height:28px}.ifh .ibtn svg{width:13px;height:13px}.ifc .use{font-size:11px;color:var(--ink-3)}.ifc input,.ifc select{min-width:0;height:28px;padding:0 5px}.ifc .warn{color:var(--danger);font-size:11px}
.ifadd{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}.ifadd .btn{flex:1 1 auto;font-size:12px;padding:0 8px}`;document.head.appendChild(ifCSS);
const I_UP='<svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',I_X='<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',I_LINK='<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
// Inspector card list for a device's interfaces (sub-interfaces under their parent): name, mode,
// VLAN or allowed VLANs, IP / prefix (checked against the VLAN's zone subnet), MAC, note, what the
// interface is connected to, and buttons to connect, add a sub-interface or remove it. Quick-add
// buttons create interfaces from zones, a Proxmox bridge or switch ports.
function ifaceSection(n){const p=pg();const L=n.ifaces||[];const order=[];L.filter(i=>!i.parent||!ifById(n,i.parent)).forEach(i=>{order.push(i);L.filter(c=>c.parent===i.id).forEach(c=>order.push(c));});
  const zs=zoneVlanList(p);
  const card=i=>{const used=ifUsedBy(n,i,p);const other=used.map(e=>{const o=nodeById(e.s.id===n.id?e.t.id:e.s.id,p);const oi=e.s.id===n.id?ifById(o,e.data?.tif):ifById(o,e.data?.sif);return(o?(o.label||kindName(o)):'?')+(oi?' '+oi.name:'');});
    const ipb=i.ip?ipv4(i.ip):null;let warn='';if(i.ip&&!ipb)warn='Not a valid IPv4 address';else if(ipb&&i.vlan){const z=zs.find(x=>x[0]===String(i.vlan));const zn=z&&zoneNet(z[1]);if(zn&&!inNet(ipb,zn))warn=`Outside VLAN ${i.vlan}’s subnet ${zn.cidr}`;}
    const trunk=isTrunkIf(i);
    const parent=`<select data-f="parent" aria-label="Parent interface"><option value="">No parent</option>${L.filter(x=>x.id!==i.id&&x.parent!==i.id).map(x=>`<option value="${x.id}"${i.parent===x.id?' selected':''}>on ${esc(x.name||'(unnamed)')}</option>`).join('')}</select>`;
    return`<div class="ifc${i.parent?' sub':''}" data-if="${i.id}"><div class="ifh"><input type="text" data-f="name" class="mono" value="${esc(i.name)}" ${eg('eth0')} aria-label="Interface name">
      <button class="ibtn" data-ifa="up" title="Move up" aria-label="Move up">${I_UP}</button><button class="ibtn" data-ifa="conn" title="Connect to…" aria-label="Connect this interface to another shape">${I_LINK}</button><button class="ibtn" data-ifa="del" title="Remove interface" aria-label="Remove interface">${I_X}</button></div>
      <div class="row2"><select data-f="mode" aria-label="Mode">${IFMODES.map(([v,l])=>`<option value="${v}"${i.mode===v?' selected':''} title="${l}">${l.split(' ')[0]}</option>`).join('')}</select>${parent}</div>
      <div class="row2"><input type="text" data-f="vlan" class="mono" value="${esc(i.vlan)}" placeholder="${trunk?'Native VLAN':i.mode==='routed'?'VLAN tag':'Access VLAN'}" aria-label="VLAN">
       <input type="text" data-f="ip" class="mono" value="${esc(i.ip)}" ${i.mode==='access'&&!i.parent?'placeholder="IP (optional)"':eg('10.0.0.1')} aria-label="IP / CIDR"></div>
      ${trunk?`<input type="text" data-f="vlans" class="mono" value="${esc(i.vlans)}" placeholder="Allowed VLANs (empty: all)" aria-label="Allowed VLANs">`:''}
      <input type="text" data-f="mac" class="mono" value="${esc(i.mac)}" placeholder="MAC address" aria-label="MAC address">
      ${warn?`<div class="warn">${esc(warn)}</div>`:''}<div class="use">${used.length?'Linked to '+esc(other.join(', ')):i.parent?'Rides on '+esc(ifById(n,i.parent)?.name||''):'Not linked'}${i.note?' · '+esc(i.note):''}</div></div>`;};
  return`<div class="sec" id="ifSec"><h4>Interfaces &amp; VLANs${L.length?` <span class="muted">(${L.length})</span>`:''}</h4>
    ${L.length?order.map(card).join(''):'<p class="muted" style="margin:0">One network? Leave this empty and use the IP above. Firewalls, switches and hypervisors can list each NIC, trunk, bridge and VLAN sub-interface here; lines then attach to a specific interface.</p>'}
    <div class="ifadd"><button class="btn" data-ifa="add">+ Interface</button>${zs.length?`<button class="btn" data-ifa="subs" title="A routed sub-interface per zone VLAN on this page, using each zone’s gateway as its IP">+ VLAN sub-interfaces</button>`:''}<button class="btn" data-ifa="pve" title="Physical NIC + VLAN-aware vmbr bridge">+ Proxmox bridge</button><button class="btn" data-ifa="ports" title="Eight access ports and a trunk uplink">+ Switch ports</button></div></div>`;}
// What one end of a connector is plugged into, as somebody at the rack would say it: "Port 3 · Gi1/0/3 · Desk 2.05", "SFP port 25",
// "eth0", or nothing when only the device is known. iface: the interface used there.
function endPlug(n,port,iface){const q=n&&portOf(n,port);if(!q)return iface?ifLabel(iface):'';if(q.iface)return ifLabel(q.iface);
  return[...new Set([`${q.sfp?'SFP port':'Port'} ${q.num}`,q.name===String(q.num)?'':q.name,portLabel(n,port)===String(q.num)?'':portLabel(n,port),iface?ifLabel(iface):''].filter(Boolean))].join(' · ');}
// Inspector section for a connector: what it connects (device and port or interface at each end, menus mark interfaces already
// in use), the one field for its VLANs, what it carries and any mismatch. An end on a numbered port has nothing to choose; one on
// a device without ports or interfaces takes the name of the port as text.
function edgeIfSection(e){const p=pg();const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);const k=edgeNet(e,p),nm=n=>(n.label||kindName(n)).replace(/\s+/g,' ');
  const pick=(n,which,cur)=>`<select data-eif="${which}" aria-label="Interface on ${esc(nm(n))}"><option value="">No interface chosen</option>${n.ifaces.map(i=>{const u=ifUsedBy(n,i,p).filter(x=>x.id!==e.id).length;return`<option value="${i.id}"${cur===i.id?' selected':''}>${esc(i.name||'(unnamed)')}${i.vlan&&!isTrunkIf(i)?' · VLAN '+esc(i.vlan):isTrunkIf(i)?' · trunk':''}${u?' (in use)':''}</option>`;}).join('')}<option value="+">+ New interface…</option></select>`;
  const end=(n,x,which,cur,iface)=>{if(!n)return`<div class="fld cend"><span>${which==='s'?'From':'To'}</span><b>Loose end</b></div>`;const plug=endPlug(n,x.port,iface),many=n.ifaces&&n.ifaces.length,key=which==='s'?'sport':'tport';
    return`<div class="fld cend"><span>${which==='s'?'From':'To'}</span><b>${esc(nm(n))}</b>${plug?`<span class="mono" data-plug="${which}">${esc(plug)}</span>`:''}${portOf(n,x.port)?'':many?pick(n,which,cur):`<input type="text" class="mono" data-s="e" data-k="data.${key}" data-t="str" value="${esc(e.data?.[key]||'')}" ${eg(which==='s'?'Gi1/0/1':'eth0')} aria-label="Port on ${esc(nm(n))}">${isAsset(n)?`<button class="btn" data-eif-add="${which}" aria-label="Add interfaces to ${esc(nm(n))}">Add interfaces</button>`:''}`}</div>`;};
  const tr=traceEdge(e,p),run=tr.hops.length>2?`<p class="muted" style="margin:0">Whole run: ${esc([endText(tr.a,null,p),...tr.hops.slice(1,-1).map(hopText),endText(tr.b,null,p)].join(' → '))}</p>`:'';
  return`<div class="sec" id="eifSec"><h4>Connection</h4><div class="row2">${end(a,e.s,'s',e.data?.sif,k.sI)}${end(b,e.t,'t',e.data?.tif,k.tI)}</div>${run}
    <div class="fld"><span>VLANs on this link</span><input type="text" data-eif="vlan" class="mono" value="${esc(e.data?.vlan||'')}" placeholder="${esc(k.explicit?'':k.text&&!k.mismatch?k.text+' (worked out)':'From the interfaces or zones')}" aria-label="VLANs on this link"></div>
    ${k.mismatch?`<p style="margin:0;color:var(--danger)">Mismatch: ${esc(k.mismatch)}</p>`:k.text?`<p class="muted mono" style="margin:0">Carries ${esc(k.text)}</p>`:''}</div>`;}

// Insert the interface sections into the Data tabs.
const _rpIf0=renderProps;renderProps=function(){_rpIf0.apply(this,arguments);const body=$('#propBody');if(!body)return;const ns=selNodes(),es=selEdges();
  if(sel.size===1&&ns.length===1&&propTab.node==='data'&&isAsset(ns[0])){const secs=[...body.querySelectorAll('.sec')];const net=secs.find(s=>s.querySelector('h4')?.textContent==='Network');(net||secs[0]||body).insertAdjacentHTML(net||secs[0]?'afterend':'afterbegin',ifaceSection(ns[0]));}
  if(sel.size===1&&es.length===1&&propTab.edge==='data')body.insertAdjacentHTML('afterbegin',edgeIfSection(es[0]));};
// "Connect to…" mode: the next click on a shape draws a link from the chosen interface.
let ifConnect=null;   // {nodeId, ifId} while picking a target
// Interface field edits and connector end choices (committed on change).
$('#propBody').addEventListener('change',ev=>{const t=ev.target;const c=t.closest('[data-if]');const n=selNodes()[0];
  if(c&&n&&t.dataset.f){const i=ifById(n,c.dataset.if);if(!i)return;let v=t.value.trim();if(t.dataset.f==='vlan')v=v.replace(/^vlan\s*/i,'');i[t.dataset.f]=v;if(t.dataset.f==='mode'&&!isTrunkIf(i))i.vlans='';commit();requestRender();if(['mode','parent','ip','vlan','vlans','name'].includes(t.dataset.f))renderProps();ev.stopPropagation();return;}
  const ef=t.dataset.eif;const e=selEdges()[0];if(ef&&e){e.data=e.data||{};if(ef==='vlan'){const v=t.value.trim().replace(/^vlan\s*/i,'');if(v)e.data.vlan=v;else delete e.data.vlan;}
    else{const n2=nodeById(ef==='s'?e.s.id:e.t.id);if(t.value==='+'){const i=ifNew(n2,{name:nextIfName(n2)});e.data[ef+'if']=i.id;}else if(t.value)e.data[ef+'if']=t.value;else delete e.data[ef+'if'];}
    commit();requestRender();renderProps();ev.stopPropagation();}},true);
// Interface buttons: add, add sub-interface, quick-add sets, remove, connect to…
$('#propBody').addEventListener('click',ev=>{const b=ev.target.closest('[data-ifa],[data-eif-add]');if(!b)return;
  if(b.dataset.eifAdd){const e=selEdges()[0];if(!e)return;const n=nodeById(b.dataset.eifAdd==='s'?e.s.id:e.t.id);const i=ifNew(n,{name:nextIfName(n)});e.data=e.data||{};e.data[b.dataset.eifAdd+'if']=i.id;commit();requestRender();renderProps();return;}
  const n=selNodes()[0];if(!n)return;const a=b.dataset.ifa,c=b.closest('[data-if]'),id=c?.dataset.if;
  if(a==='add'){ifNew(n,{name:nextIfName(n,/switch/i.test(n.type||n.label||'')?'port':'eth'),mode:'access'});}
  else if(a==='subs'){const k=addSubIfacesFromZones(n);toast(k?`Added ${k} VLAN sub-interface${k>1?'s':''}`:'Every zone VLAN already has a sub-interface');}
  else if(a==='pve'){addProxmoxBridge(n);}else if(a==='ports'){addSwitchPorts(n,8);}
  else if(a==='del'){removeIface(n,id);}
  else if(a==='up'){const L=n.ifaces,i=L.findIndex(x=>x.id===id);if(i>0)[L[i-1],L[i]]=[L[i],L[i-1]];}
  else if(a==='conn'){ifConnect={nodeId:n.id,ifId:id};sel.clear();selChanged();toast(`Click the shape to connect ${ifById(n,id)?.name||'this interface'} to · Esc cancels`);return;}
  commit();requestRender();renderProps();setTimeout(()=>{if(a==='add'&&n.ifaces.length){const ins=$$('#ifSec .ifc input[data-f="name"]');ins[ins.length-1]?.focus();}},0);});
/* "connect to…": next click on a shape draws the link from that interface */
// Finish "connect to…": the press is consumed (capture phase) so the canvas does not start a drag.
svg.addEventListener('pointerdown',ev=>{if(!ifConnect)return;const h=ev.target.closest('[data-nid]');ev.stopPropagation();ev.preventDefault();const src=nodeById(ifConnect.nodeId);
  const t=h&&nodeById(h.dataset.nid);if(t&&src&&t!==src){const e=_mkE0({id:src.id,port:'auto'},{id:t.id,port:'auto'});e.data=Object.assign(e.data||{},{sif:ifConnect.ifId});autoIfaces(e);drawnLine(e);commit();selectOnly([e.id]);propTab.edge='data';renderProps();toast('Linked');}
  else toast('Cancelled');ifConnect=null;},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&ifConnect){ifConnect=null;toast('Cancelled');}});
document.addEventListener('pointerdown',e=>{if(ifConnect&&!svg.contains(e.target)){ifConnect=null;toast('Cancelled');}},true);

/* ---- network checks for interfaces & links ---- */
// Interface checks added to the network checks: invalid IP, IP outside its VLAN's subnet or on
// the network / broadcast address, invalid VLAN ids or allowed lists, orphaned or disallowed
// sub-interfaces, invalid MAC, an interface with several links, duplicate interface names, and
// VLAN mismatches on links. (Duplicate addresses: l_net.js.)
const _ni0=networkIssues;networkIssues=function(){const out=_ni0();const add=(sev,msg,pi,ids)=>out.push({sev,msg,pi,ids});
  doc.pages.forEach((p,pi)=>{const nm=n=>n.label||kindName(n);const zv=new Map(zoneVlanList(p));
    for(const n of p.nodes){
      for(const i of n.ifaces||[]){const where=`${nm(n)} ${i.name||'(unnamed interface)'}`;
        if(i.ip&&!isIPv6(i.ip)){const a=ipv4(i.ip);if(!a){if(!isAsset(n)||!addrsOf(n).bad.some(x=>x.t===String(i.ip).trim()))add('error',`${where}: “${i.ip}” is not a valid IP address`,pi,[n.id]);}else{
          if(i.vlan&&zv.has(vid(i.vlan))){const zn=zoneNet(zv.get(vid(i.vlan)));if(zn&&!inNet(a,zn))add('error',`${where}: ${i.ip} is outside VLAN ${i.vlan}’s subnet ${zn.cidr}`,pi,[n.id]);else if(zn&&(a.n===zn.network||a.n===zn.broadcast)&&zn.p<31)add('error',`${where}: ${i.ip} is the network or broadcast address`,pi,[n.id]);}}}
        if(i.vlan&&(!/^\s*\d{1,4}\s*$/.test(String(i.vlan))||+i.vlan>4094||+i.vlan<1))add('warn',`${where}: VLAN “${i.vlan}” isn’t a VLAN ID (1-4094)`,pi,[n.id]);
        if(isTrunkIf(i)&&i.vlans&&!parseVlans(i.vlans).size)add('warn',`${where}: allowed VLANs “${i.vlans}” couldn’t be read`,pi,[n.id]);
        if(i.parent&&!ifById(n,i.parent))add('warn',`${where}: its parent interface no longer exists`,pi,[n.id]);
        if(i.parent&&i.vlan){const par=ifById(n,i.parent);if(par&&isTrunkIf(par)&&!ifCarries(par).has(vid(i.vlan)))add('warn',`${where}: VLAN ${i.vlan} isn’t allowed on ${par.name}`,pi,[n.id]);}
        if(i.mac&&!MAC_RE.test(String(i.mac).trim()))add('warn',`${where}: “${i.mac}” isn’t a valid MAC address`,pi,[n.id]);
        const u=ifUsedBy(n,i,p);if(u.length>1&&!isTrunkIf(i)&&!i.parent)add('info',`${where} has ${u.length} lines attached`,pi,[n.id,...u.map(e=>e.id)]);}
      const names=Object.create(null);(n.ifaces||[]).forEach(i=>{if(i.name){if(names[i.name])add('warn',`${nm(n)} has two interfaces named ${i.name}`,pi,[n.id]);names[i.name]=1;}});}
    for(const e of p.edges){const own=edgeNet(e,p),k=own.run||own;if(k.mismatch){const A=k.a?(k.a.label||kindName(k.a))+(k.sI?' '+k.sI.name:''):'?',B=k.b?(k.b.label||kindName(k.b))+(k.tI?' '+k.tI.name:''):'?';add('warn',`Link ${A} ↔ ${B}: ${k.mismatch}`,pi,[e.id]);}
      if(e.data?.sif&&!ifById(own.a,e.data.sif)||e.data?.tif&&!ifById(own.b,e.data.tif))add('info','A line points at an interface that no longer exists',pi,[e.id]);}});
  return out;};

/* ---- report rows ---- */
// Network report: one addressing row per interface as well.
const _nr0=netRows;netRows=function(){const rows=_nr0();const extra=[];doc.pages.forEach((p,pi)=>p.nodes.forEach(n=>{(n.ifaces||[]).forEach(i=>{const a=i.ip?ipv4(i.ip):null;
  extra.push({pi,id:n.id,name:(n.label||kindName(n))+' · '+(i.name||'?'),host:n.data?.host||'',ip:a,ipText:i.ip||'',prefix:a?.p??null,mask:a&&a.p!=null?ipStr(maskOf(a.p)):'',gateway:'',dns:'',vlan:isTrunkIf(i)?`trunk ${i.vlans||'all'}${i.vlan?' (native '+i.vlan+')':''}`:i.vlan||'',zone:'',mac:i.mac||'',mode:IFMODES.find(m=>m[0]===i.mode)?.[1]||i.mode,nat:'',iface:i.name,ports:'',isIf:true});});}));
  const out=[];rows.forEach(r=>{out.push(r);extra.filter(x=>x.id===r.id&&x.pi===r.pi).forEach(x=>out.push(x));});extra.filter(x=>!rows.some(r=>r.id===x.id&&r.pi===x.pi)).forEach(x=>out.push(x));return out;};
// Network report: link rows gain interface names and the VLANs carried (or the mismatch).
const _lr0=linkRows;linkRows=function(){const rows=_lr0();rows.forEach(r=>{const p=doc.pages[r.pi],e=p.edges.find(x=>x.id===r.id);if(!e)return;const k=edgeNet(e,p);if(!r.sport&&k.sI)r.sport=k.sI.name;if(!r.tport&&k.tI)r.tport=k.tI.name;r.vlan=k.mismatch?'⚠ '+k.mismatch:k.text;});return rows;};
NETCOLS.links.splice(5,0,['vlan','VLANs']);

/* ---- menus ---- */
// View menu: colour lines by VLAN, highlight one VLAN (first sixteen listed), clear highlight.
(function(){const vw=MENUS[2][1];MENUS[2][1]=()=>{const a=vw();const vl=allVlans();a.push('-',{h:'VLANs'},{l:'Colour lines by VLAN',ck:()=>!!pg().settings.vlanLines,a:()=>{pg().settings.vlanLines=!pg().settings.vlanLines;commit();requestRender();renderProps();}},
  ...(vl.length?vl.slice(0,16).map(v=>({l:`Highlight VLAN ${v}`,ck:()=>hlVlan===v,a:()=>setHlVlan(hlVlan===v?'':v)})):[{l:'Highlight VLAN (none defined yet)',dis:()=>true}]),{l:'Clear VLAN highlight',dis:()=>!hlVlan,a:()=>setHlVlan('')});return a;};})();
/* right-click menu additions (the toolbar is built by ctxItems; the right-click menu by openCtx) */
// Context menu additions: "Link ends & VLANs…" for a single connector, "Interfaces…" for a single
// asset, and the tag items from q_tags.js. Pattern used by every openCtx wrapper: swap showMenu for
// one call, append items to the list the original builds, and restore showMenu in finally.
const _ocIf0=openCtx;openCtx=function(x,y,hit){const sm=showMenu;showMenu=function(items,...r){showMenu=sm;const es=selEdges(),ns=selNodes();const extra=[];
  if(sel.size===1&&es.length===1)extra.push({l:'Link ends & VLANs…',a:()=>showSection('Connection')});
  if(sel.size===1&&ns.length===1&&isAsset(ns[0]))extra.push({l:ns[0].ifaces?.length?`Interfaces (${ns[0].ifaces.length})…`:'Add interfaces…',a:()=>showSection('Interfaces & VLANs')});
  if(typeof ctxMenuTagItems==='function')extra.push(...ctxMenuTagItems());
  return sm(extra.length?[...items,'-',...extra]:items,...r);};try{return _ocIf0(x,y,hit);}finally{showMenu=sm;}};

/* example data: give the homelab's firewall, switch and a hypervisor real interfaces */
// Called by the homelab template: gives the firewall, the core switch and the hypervisor real
// interfaces (WAN, LAN trunk with one routed sub-interface per VLAN, access ports per zone, a
// Proxmox trunk and vmbr0 bridge) and turns on VLAN colouring for the page.
function homelabIfaces(p,{fw,sw,modem,vpn,Z,L}){const pve=p.nodes.find(n=>n.data?.host==='pve01');const vl=Z.map(z=>z.data.vlan);
  const wan=ifNew(fw,{name:'igb0',mode:'routed',ip:'192.168.1.1/24',note:'WAN to ISP router'});const lan=ifNew(fw,{name:'igb1',mode:'trunk',vlans:vl.join(','),note:'LAN trunk'});
  Z.forEach(z=>{const zn=zoneNet(z);ifNew(fw,{name:'igb1.'+z.data.vlan,mode:'routed',vlan:z.data.vlan,parent:lan.id,ip:zn&&z.data.gateway?z.data.gateway+'/'+zn.p:'',note:z.label});});
  const wg=ifNew(fw,{name:'wg0',mode:'routed',ip:'10.99.0.1/24',note:'WireGuard'});
  const up=ifNew(sw,{name:'te1',mode:'trunk',vlans:vl.join(','),note:'Uplink to firewall'});const ports={};vl.forEach((v,i)=>{ports[v]=ifNew(sw,{name:'ge'+(i+1),mode:'access',vlan:v});});
  const pveT=ifNew(sw,{name:'ge9',mode:'trunk',vlans:'10,20,40',vlan:'10',note:'pve01 trunk'});
  if(pve){const nic=ifNew(pve,{name:'eno1',mode:'trunk',vlans:'10,20,40',vlan:'10'});ifNew(pve,{name:'vmbr0',mode:'bridge',vlans:'10,20,40',vlan:'10',parent:nic.id,ip:'10.10.10.11/24',note:'VLAN-aware bridge for guests'});
    const e=L.mk(sw,pve,{sp:'w',tp:'s',preset:'Trunk / uplink'});e.data={sif:pveT.id,tif:nic.id};}
  L.mf.data={tif:wan.id};L.fs.data={sif:lan.id,tif:up.id};L.vpn.data={sif:wg.id};Object.entries(L.zl).forEach(([v,e])=>{e.data={sif:ports[v].id};});
  p.settings.vlanLines=true;}
