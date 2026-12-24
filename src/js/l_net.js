/*
 * l_net.js — network model: subnets from zones, inherited gateway / DNS / VLAN, network checks,
 * network fields in the inspector and the network report
 *
 * A zone (container) describes a subnet when its data.cidr or its tag holds a CIDR such as
 * "VLAN 20 · 10.0.20.0/24". A shape inside such a zone inherits the zone's prefix, gateway, DNS
 * and VLAN unless it records its own. When zones are nested, the smallest zone that contains the
 * shape's centre wins. All IPv4 arithmetic uses unsigned 32-bit numbers (>>> 0).
 */
/* ============================== NETWORK MODEL & REPORT ============================== */
// 32-bit number -> dotted quad.
const ipStr=n=>[n>>>24,(n>>>16)&255,(n>>>8)&255,n&255].join('.');
// Netmask for a prefix length (a /0 prefix is special-cased: JavaScript shift counts are taken
// modulo 32).
const maskOf=p=>p===0?0:(0xFFFFFFFF<<(32-p))>>>0;
// Network, broadcast, mask, first / last usable address and sizes for a prefix. /31 and /32 have
// no network or broadcast address to reserve (RFC 3021 point-to-point links and single hosts), so
// every address counts as usable.
function subnetInfo(net){const m=maskOf(net.p);const network=(net.n&m)>>>0;const bc=(network|(~m>>>0))>>>0;const size=2**(32-net.p);const small=net.p>=31;
  return{network,broadcast:bc,mask:ipStr(m),first:small?network:network+1,last:small?bc:bc-1,usable:small?size:size-2,size,cidr:ipStr(network)+'/'+net.p,p:net.p};}
// The subnet a zone describes (from data.cidr, else the tag), or null.
function zoneNet(z){if(!z||z.kind!=='container')return null;const src=(z.data&&z.data.cidr)||z.style.tag||'';const c=cidrOf(src);if(!c)return null;const si=subnetInfo(c);return Object.assign({n:si.network,p:c.p},si);}
// A zone's VLAN id: data.vlan, else "VLAN n" in its tag or label.
function zoneVlan(z){if(!z)return'';if(z.data?.vlan)return String(z.data.vlan);const m=String(z.style.tag||'').match(/VLAN\s*(\d+)/i)||String(z.label||'').match(/VLAN\s*(\d+)/i);return m?m[1]:'';}
// The smallest zone (any container except racks) that contains a shape's centre.
function zoneOf(n,p){const c=center(n);return containersOf(p).filter(z=>z!==n&&z.type!=='rack'&&inside({x:c.x,y:c.y,w:0,h:0},nodeBox(z))).sort((a,b)=>a.w*a.h-b.w*b.h)[0]||null;}
// The smallest zone with a subnet that contains a shape's centre.
function netZoneOf(n,p){const c=center(n);return containersOf(p).filter(z=>z!==n&&inside({x:c.x,y:c.y,w:0,h:0},nodeBox(z))&&zoneNet(z)).sort((a,b)=>a.w*a.h-b.w*b.h)[0]||null;}
// Shapes that count as network assets: not containers, tables, charts, drawing-only shapes, or
// images without an IP.
const isAsset=n=>n.kind!=='container'&&n.kind!=='table'&&n.kind!=='chart'&&!(n.kind==='shape'&&NON_ASSET_TYPES.has(n.type))&&!(n.kind==='image'&&!n.data?.ip);
// Effective network settings of a shape: its own values first, then the zone's (the *Inherited
// flags record which values came from the zone, shown as ↑ in the report).
function netOf(n,p){const d=n.data||{};const z=netZoneOf(n,p)||zoneOf(n,p);const zn=zoneNet(z);const ip=looksIPv4(d.ip)?ipv4(d.ip):null;
  const prefix=ip&&ip.p!=null?ip.p:zn?zn.p:null;const gwOwn=d.gateway||'',gwZone=z?.data?.gateway||'';const dnsOwn=d.dns||'',dnsZone=z?.data?.dns||'';
  return{ip,ipText:d.ip||'',prefix,mask:prefix!=null?ipStr(maskOf(prefix)):'',gateway:gwOwn||gwZone,gwInherited:!gwOwn&&!!gwZone,dns:dnsOwn||dnsZone,dnsInherited:!dnsOwn&&!!dnsZone,
    vlan:d.vlan||zoneVlan(z),vlanInherited:!d.vlan&&!!zoneVlan(z),zone:z?z.label:'',zoneObj:z,zoneNet:zn,mac:d.mac||'',mode:d.addr||'',nat:d.nat||'',ports:d.ports||'',iface:d.iface||'',host:d.host||''};}
// MAC address in colon, dash or Cisco dotted (aaaa.bbbb.cccc) form.
const MAC_RE=/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$|^([0-9a-f]{4}\.){2}[0-9a-f]{4}$/i;
// Network checks across all pages, added to Check diagram:
//   zones     gateway or DHCP range without a subnet, gateway invalid / outside the subnet / the
//             network or broadcast address, DHCP range malformed / outside the subnet / reversed,
//             overlapping subnets
//   shapes    IP equal to the network or broadcast address, invalid gateway or gateway off the
//             subnet, a shape that is its own gateway, no gateway anywhere (note), invalid MAC,
//             VLAN tag that differs from the zone's VLANs, invalid NAT or DNS address
//   document  duplicate MAC addresses
function networkIssues(){const out=[];const add=(sev,msg,pi,ids)=>out.push({sev,msg,pi,ids});const macs=Object.create(null);const nets=[];
  doc.pages.forEach((p,pi)=>{const nm=n=>n.label||kindName(n);
    for(const z of p.nodes){if(z.kind!=='container')continue;const zn=zoneNet(z);const d=z.data||{};if(!zn){if(d.gateway||d.dhcp)add('warn',`Zone “${z.label}” has a gateway or DHCP range but no subnet`,pi,[z.id]);continue;}
      nets.push({pi,z,zn});
      if(d.gateway&&!isIPv6(d.gateway)){const g=ipv4(d.gateway);if(!g)add('error',`Zone “${z.label}”: gateway “${d.gateway}” is not a valid IP address`,pi,[z.id]);else if(!inNet(g,zn))add('error',`Zone “${z.label}”: gateway ${d.gateway} is outside ${zn.cidr}`,pi,[z.id]);else if(g.n===zn.network||g.n===zn.broadcast)add('error',`Zone “${z.label}”: gateway ${d.gateway} is the network or broadcast address`,pi,[z.id]);}
      if(d.dhcp){const m=String(d.dhcp).match(/(\d+\.\d+\.\d+\.\d+)\s*[-–]\s*(\d+\.\d+\.\d+\.\d+)/);if(!m)add('warn',`Zone “${z.label}”: DHCP range “${d.dhcp}” isn’t in “start - end” form`,pi,[z.id]);else{const a=ipv4(m[1]),b=ipv4(m[2]);if(!a||!b||!inNet(a,zn)||!inNet(b,zn))add('error',`Zone “${z.label}”: DHCP range ${d.dhcp} is outside ${zn.cidr}`,pi,[z.id]);else if(a.n>b.n)add('warn',`Zone “${z.label}”: DHCP range starts after it ends`,pi,[z.id]);}}}
    for(const n of p.nodes){if(!isAsset(n))continue;const d=n.data||{};const k=netOf(n,p);
      if(k.ip&&k.zoneNet){const host=k.ip.n;if(inNet(k.ip,k.zoneNet)&&(host===k.zoneNet.network||host===k.zoneNet.broadcast)&&k.zoneNet.p<31)add('error',`${nm(n)}: ${k.ip.str} is the ${host===k.zoneNet.network?'network':'broadcast'} address of ${k.zoneNet.cidr}`,pi,[n.id]);}
      if(d.gateway&&!isIPv6(d.gateway)){const g=ipv4(d.gateway);if(!g)add('error',`${nm(n)}: gateway “${d.gateway}” is not a valid IP address`,pi,[n.id]);else{const net=k.ip&&k.prefix!=null?{n:k.ip.n,p:k.prefix}:null;if(net&&!inNet(g,net))add('error',`${nm(n)}: gateway ${d.gateway} is not on its subnet (${ipStr((k.ip.n&maskOf(k.prefix))>>>0)}/${k.prefix})`,pi,[n.id]);if(k.ip&&g.n===k.ip.n)add('warn',`${nm(n)} uses itself as its gateway`,pi,[n.id]);}}
      if(k.ip&&!k.gateway&&d.addr!=='dhcp')add('info',`${nm(n)} (${k.ip.str}) has no gateway recorded, and its zone has none to inherit`,pi,[n.id]);
      if(d.mac){if(!MAC_RE.test(d.mac.trim()))add('warn',`${nm(n)}: “${d.mac}” isn’t a valid MAC address`,pi,[n.id]);else{const key=d.mac.toLowerCase().replace(/[^0-9a-f]/g,'');(macs[key]=macs[key]||[]).push({pi,id:n.id,name:nm(n)});}}
      if(d.vlan&&k.zoneObj&&zoneVlans(k.zoneObj).size&&![...parseVlans(d.vlan)].some(v=>zoneVlans(k.zoneObj).has(v)))add('warn',`${nm(n)} is tagged VLAN ${d.vlan} but sits in “${k.zoneObj.label}” (VLAN ${[...zoneVlans(k.zoneObj)].join(',')})`,pi,[n.id,k.zoneObj.id]);
      if(ipList(d.nat).some(x=>!ipv4(x)&&!isIPv6(x)))add('warn',`${nm(n)}: public/NAT address “${d.nat}” is not a valid IP address`,pi,[n.id]);
      if(d.dns)String(d.dns).split(/[\s,;]+/).filter(Boolean).forEach(x=>{if(!ipv4(x)&&!isIPv6(x))add('warn',`${nm(n)}: DNS server “${x}” is not a valid IP address`,pi,[n.id]);});}});
  for(const l of Object.values(macs))if(l.length>1)l.forEach(x=>add('error',`Duplicate MAC on ${l.map(y=>y.name).join(', ')}`,x.pi,[x.id]));
  for(let i=0;i<nets.length;i++)for(let j=i+1;j<nets.length;j++){const a=nets[i],b=nets[j];const p=Math.min(a.zn.p,b.zn.p);
    // A subnet drawn inside the zone of its own supernet is the normal way to show a site or VPC.
    if(a.pi===b.pi&&a.zn.p!==b.zn.p){const[big,small]=a.zn.p<b.zn.p?[a.z,b.z]:[b.z,a.z];if(inside(nodeBox(small),nodeBox(big)))continue;}
    if(((a.zn.network&maskOf(p))>>>0)===((b.zn.network&maskOf(p))>>>0)&&a.z.id!==b.z.id)add('warn',`Zones “${a.z.label}” (${a.zn.cidr}) and “${b.z.label}” (${b.zn.cidr}) overlap`,a.pi,[a.z.id]);}
  return out;}
// Check diagram now includes the network checks; findings with the same severity, message and
// page are reported once.
const _cd0=checkDiagram;checkDiagram=function(){const seen=new Set();return _cd0().concat(networkIssues()).filter(i=>{const k=i.sev+i.msg+i.pi;if(seen.has(k))return false;seen.add(k);return true;});};
// Copy the zone's gateway, DNS and VLAN to every asset in it that has no value of its own.
function applyZoneToMembers(z){const p=pg();let k=0;const v=zoneVlan(z);for(const n of p.nodes){if(!isAsset(n)||zoneOf(n,p)!==z)continue;n.data=n.data||{};let ch=false;
    if(!n.data.gateway&&z.data?.gateway){n.data.gateway=z.data.gateway;ch=true;}if(!n.data.dns&&z.data?.dns){n.data.dns=z.data.dns;ch=true;}if(!n.data.vlan&&v){n.data.vlan=v;ch=true;}if(ch)k++;}
  commit();requestRender();renderProps();toast(k?`Filled gateway, DNS or VLAN on ${k} shape${k>1?'s':''}`:'Nothing to fill: shapes already have values or the zone has none');}
// For every zone with a subnet but no gateway, set the gateway to the first usable address (the
// common convention; /31 and /32 are skipped).
function fillZoneGateways(){let k=0;for(const p of doc.pages)for(const z of p.nodes){const zn=zoneNet(z);if(!zn||z.data?.gateway||zn.p>=31)continue;z.data=z.data||{};z.data.gateway=ipStr(zn.first);if(!z.data.cidr)z.data.cidr=zn.cidr;k++;}
  if(k)commit();toast(k?`Set ${k} zone gateway${k>1?'s':''} to the first usable address`:'Every zone with a subnet already has a gateway');return k;}

/* inspector: network fields */
// Inspector: a Network section on the Data tab. Zones get subnet, VLAN, gateway, DNS, DHCP range and
// a button to push those values to their members; shapes get gateway, DNS, MAC, addressing mode,
// public / NAT address, interface and open ports. Inherited values show as placeholders.
const _rp1=renderProps;renderProps=function(){_rp1();const ns=selNodes(),body=$('#propBody');if(!ns.length||propTab.node!=='data'||selEdges().length)return;const one=ns.length===1?ns[0]:null;
  if(one&&one.kind==='container'){const zn=zoneNet(one);const h=`<div class="sec"><h4>Network</h4><div class="row2"><div class="fld"><span>Subnet (CIDR)</span>${inp('n','data.cidr',ns,'text',`class="mono" placeholder="${esc((cidrOf(one.style.tag||'')||{}).str?'from tag':'10.0.20.0/24')}"`)}</div><div class="fld"><span>VLAN ID</span>${inp('n','data.vlan',ns,'text','class="mono" placeholder="20"')}</div></div>
      <div class="row2"><div class="fld"><span>Gateway</span>${inp('n','data.gateway',ns,'text',`class="mono" placeholder="${zn&&zn.p<31?ipStr(zn.first):'10.0.20.1'}"`)}</div><div class="fld"><span>DNS servers</span>${inp('n','data.dns',ns,'text','class="mono" placeholder="10.0.20.53"')}</div></div>
      <div class="fld"><span>DHCP range</span>${inp('n','data.dhcp',ns,'text','class="mono" placeholder="10.0.20.100 - 10.0.20.200"')}</div>
      ${zn?`<p class="muted mono" style="margin:0">${zn.cidr} · mask ${zn.mask}<br>usable ${ipStr(zn.first)} – ${ipStr(zn.last)} (${zn.usable.toLocaleString()})<br>broadcast ${ipStr(zn.broadcast)}</p>`:'<p class="muted" style="margin:0">Add a subnet here or in the zone tag to get mask, range and checks.</p>'}
      <button class="btn" data-net="apply">Give shapes in this zone its gateway, DNS and VLAN</button></div>`;
    const first=body.querySelector('.sec');first?first.insertAdjacentHTML('beforebegin',h):body.insertAdjacentHTML('afterbegin',h);return;}
  if(one&&isAsset(one)){const k=netOf(one,pg());const ph=(v,inh,def)=>esc(inh&&v?v+' (from zone)':def);
    const h=`<div class="sec"><h4>Network</h4><div class="row2"><div class="fld"><span>Gateway</span>${inp('n','data.gateway',ns,'text',`class="mono" placeholder="${ph(k.gateway,k.gwInherited,'10.0.20.1')}"`)}</div><div class="fld"><span>DNS servers</span>${inp('n','data.dns',ns,'text',`class="mono" placeholder="${ph(k.dns,k.dnsInherited,'10.0.20.53')}"`)}</div></div>
      <div class="row2"><div class="fld"><span>MAC address</span>${inp('n','data.mac',ns,'text','class="mono" placeholder="aa:bb:cc:dd:ee:ff"')}</div><div class="fld"><span>Addressing</span>${sel_('n','data.addr',ns,[['','Not set'],['static','Static'],['dhcp','DHCP'],['reserved','DHCP reservation']])}</div></div>
      <div class="row2"><div class="fld"><span>Public / NAT IP</span>${inp('n','data.nat',ns,'text','class="mono" placeholder="203.0.113.10"')}</div><div class="fld"><span>Interface</span>${inp('n','data.iface',ns,'text','class="mono" placeholder="eth0"')}</div></div>
      <div class="fld"><span>Open ports / services</span>${inp('n','data.ports',ns,'text','class="mono" placeholder="22/ssh, 443/https"')}</div>
      ${k.ip?`<p class="muted mono" style="margin:0">${k.ip.str}${k.prefix!=null?'/'+k.prefix+' · mask '+k.mask:''}${k.zone?' · zone '+esc(k.zone):''}${k.gateway?'<br>gateway '+esc(k.gateway)+(k.gwInherited?' (from zone)':''):''}${k.vlan?' · VLAN '+esc(k.vlan)+(k.vlanInherited?' (zone)':''):''}</p>`:''}</div>`;
    const secs=body.querySelectorAll('.sec');(secs[0]||body).insertAdjacentHTML(secs[0]?'afterend':'afterbegin',h);}};
$('#propBody').addEventListener('click',e=>{const b=e.target.closest('[data-net]');if(!b)return;const z=selNodes()[0];if(b.dataset.net==='apply'&&z)applyZoneToMembers(z);});

/* network report */
let netTab='addr';
// Addressing rows: every asset with any network data, plus every icon, block and rack device.
function netRows(){const rows=[];doc.pages.forEach((p,pi)=>p.nodes.forEach(n=>{if(!isAsset(n))return;const k=netOf(n,p);if(!(k.ip||k.ipText||k.host||k.mac||k.gateway||n.kind==='icon'||n.kind==='iso'||n.kind==='rackdev'))return;rows.push({pi,id:n.id,name:n.label||kindName(n),...k});}));return rows;}
// One row per zone subnet: usable range, gateway, DHCP, VLANs, and how many addressed assets fall
// inside it (hosts, free addresses, utilisation).
function subnetRows(){const rows=[];const all=netRows();doc.pages.forEach((p,pi)=>p.nodes.forEach(z=>{const zn=zoneNet(z);if(!zn)return;const used=all.filter(r=>r.pi===pi&&r.ip&&inNet(r.ip,zn));rows.push({pi,id:z.id,zone:z.label,...zn,gateway:z.data?.gateway||'',dhcp:z.data?.dhcp||'',dns:z.data?.dns||'',vlan:[...zoneVlans(z)].join(','),hosts:used.length,util:zn.usable?used.length/zn.usable:0,free:Math.max(0,zn.usable-used.length)});}));return rows;}
// One row per connector: both ends (with IPs), interface names, protocol and direction.
function linkRows(){const rows=[];doc.pages.forEach((p,pi)=>p.edges.forEach(e=>{const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);const lab=n=>n?(n.label||kindName(n))+(n.data?.ip?' ('+n.data.ip+')':''):'(loose end)';
  rows.push({pi,id:e.id,from:lab(a),sport:e.data?.sport||'',to:lab(b),tport:e.data?.tport||'',proto:e.data?.proto||'',label:e.label||'',dir:e.style.end!=='none'&&e.style.start!=='none'?'both':e.style.end!=='none'?'→':e.style.start!=='none'?'←':'—'});}));return rows;}
// Report columns per tab: [field, heading].
const NETCOLS={addr:[['name','Asset'],['host','Host'],['ipText','IP'],['mask','Mask'],['gateway','Gateway'],['dns','DNS'],['vlan','VLAN'],['zone','Zone'],['mac','MAC'],['mode','Mode'],['nat','Public/NAT'],['iface','Interface'],['ports','Ports']],
  sub:[['zone','Zone'],['cidr','Subnet'],['mask','Mask'],['gateway','Gateway'],['range','Usable range'],['dhcp','DHCP range'],['vlan','VLAN'],['hosts','Hosts'],['free','Free'],['utilp','Used']],
  links:[['from','From'],['sport','Port'],['dir',''],['to','To'],['tport','Port'],['proto','Protocol'],['label','Label']],
  issues:[['sevt','Severity'],['msg','Finding']]};
// Rows for a report tab, with display-only fields (↑ for inherited values, usable range, utilisation
// percentage).
function netData(tab){if(tab==='addr')return netRows().map(r=>Object.assign(r,{gateway:r.gateway+(r.gwInherited?' ↑':''),dns:r.dns+(r.dnsInherited?' ↑':''),vlan:r.vlan+(r.vlanInherited?' ↑':'')}));
  if(tab==='sub')return subnetRows().map(r=>Object.assign(r,{range:`${ipStr(r.first)} – ${ipStr(r.last)}`,utilp:(r.util*100).toFixed(r.util<.1?1:0)+'%'}));if(tab==='links')return linkRows();
  return networkIssues().map(i=>({...i,sevt:i.sev==='warn'?'warning':i.sev==='info'?'note':'error',id:i.ids[0]}));}
function netCSV(tab){const cols=NETCOLS[tab].filter(c=>c[1]);const rows=netData(tab);return[['Page',...cols.map(c=>c[1])].join(','),...rows.map(r=>[doc.pages[r.pi]?.name||'',...cols.map(c=>String(r[c[0]]??'').replace(/ ↑$/,''))].map(v=>csvq(String(v))).join(','))].join('\n');}
// Network report: summary cards, then tabs for addressing, subnets, links and issues. Rows jump
// to the object on its page; the footer fills missing zone gateways and copies or downloads the
// current tab as CSV.
function openNetReport(tab){netTab=tab||netTab;const rows=netData(netTab);const cols=NETCOLS[netTab];const sub=subnetRows(),nr=netRows();
  const T=[['addr',`Addressing (${nr.length})`],['sub',`Subnets (${sub.length})`],['links',`Links (${linkRows().length})`],['issues',`Issues (${networkIssues().length})`]];
  const cell=(r,k)=>k==='sevt'?`<span class="pill ${r.sev==='error'?'c-critical':r.sev==='warn'?'c-medium':'c-low'}">${r.sevt}</span>`:k==='utilp'?`<span class="mono">${r.utilp}</span><span class="ubar"><i style="width:${Math.min(100,r.util*100)}%"></i></span>`:esc(r[k]??'');
  const sum=`<div class="exgrid"><div class="excard"><b class="mono">${nr.filter(r=>r.ip).length} / ${nr.length}</b><p>assets with an IPv4 address</p></div><div class="excard"><b class="mono">${sub.length}</b><p>subnets from zones</p></div><div class="excard"><b class="mono">${nr.filter(r=>r.ip&&!r.gateway).length}</b><p>addressed assets without a gateway</p></div><div class="excard"><b class="mono">${networkIssues().filter(i=>i.sev!=='info').length}</b><p>errors and warnings</p></div></div>`;
  const d=openDialog('Network report',`${sum}<div class="seg" style="max-width:560px">${T.map(([k,l])=>`<button data-nt="${k}" aria-pressed="${k===netTab}">${l}</button>`).join('')}</div>
    <div class="tbl-wrap"><table><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join('')}<th>Page</th></tr></thead><tbody>${rows.map((r,i)=>`<tr class="click" data-nr="${i}">${cols.map(c=>`<td class="${['ipText','mask','gateway','dns','vlan','mac','nat','iface','ports','cidr','range','dhcp','hosts','free','sport','tport','proto','host'].includes(c[0])?'mono':''}"${c[0]==='msg'?' style="white-space:normal"':''}>${cell(r,c[0])}</td>`).join('')}<td>${esc(doc.pages[r.pi]?.name||'')}</td></tr>`).join('')||`<tr><td colspan="${cols.length+1}" class="muted">${netTab==='sub'?'No zones have a subnet yet. Add one in a zone’s Data tab or its tag.':netTab==='issues'?'No network problems found.':'Nothing to show yet.'}</td></tr>`}</tbody></table></div>
    <p class="muted" style="margin:0">↑ means the value is inherited from the zone the shape sits in. Click a row to jump to it.</p>`,
    `<button class="btn" id="nrFill">Fill missing zone gateways</button><button class="btn" id="nrCopy">Copy CSV</button>${(DL||STANDALONE)?'<button class="btn primary" id="nrDl">Download CSV</button>':''}<button class="btn" data-x>Close</button>`);
  d.addEventListener('click',e=>{const t=e.target.closest('[data-nt]');if(t){openNetReport(t.dataset.nt);return;}
    if(e.target.closest('#nrCopy')){copyText(netCSV(netTab),'Network CSV');return;}if(e.target.closest('#nrDl')){offer(slug(doc.title)+'-network-'+netTab+'.csv',netCSV(netTab));return;}
    if(e.target.closest('#nrFill')){if(fillZoneGateways())openNetReport(netTab);return;}
    const r=e.target.closest('[data-nr]');if(r){const x=rows[+r.dataset.nr];closeDialog();if(x.pi!==doc.active)switchPage(x.pi);const ids=(x.ids||[x.id]).filter(id=>nodeById(id)||edgeById(id));selectOnly(ids);const n=nodeById(ids[0]);if(n)centerOn(n);if(netTab!=='links'&&netTab!=='issues'){openPanel('props');propTab.node='data';renderProps();}}});}
// Reports > Network report, and Arrange > Fill missing zone gateways.
(function(){const rp=MENUS[5][1];MENUS[5][1]=()=>{const a=rp();a.splice(1,0,{l:'Network report',a:()=>openNetReport('addr')});return a;};})();
(function(){const f=MENUS[3][1];MENUS[3][1]=()=>{const a=f();a.push('-',{l:'Fill missing zone gateways',a:fillZoneGateways});return a;};})();
