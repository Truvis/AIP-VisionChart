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
// The IPv6 subnet of a zone, which may stand beside the IPv4 one ("10.0.20.0/24, 2001:db8:20::/64"), or null.
function zoneNet6(z){if(!z||z.kind!=='container')return null;for(const t of((z.data&&z.data.cidr||'')+' '+(z.style.tag||'')).split(/[\s,;·|()]+/)){const q=t.includes(':')&&t.includes('/')&&ipv6(t);if(q){const g=q.g.map((x,i)=>x&mask6(q.p,i));return{g,p:q.p,cidr:ipv6(g.map(x=>x.toString(16)).join(':')).str+'/'+q.p};}}return null;}
// Every address of a device itself: from its IP field, which may hold several, and from its interfaces. Each is
// listed once, with where it stands; to is the last address of a range. bad: what looks like an address and is none.
function addrsOf(n){const ok=[],bad=[],seen=new Set(),take=(t,where,own,to=null)=>{const ip=ipv4(t)||ipv6(t);if(!ip){if(looksIPv4(t)||(t.match(/:/g)||[]).length>1)bad.push({t,where,own});return;}if(!hostIP(ip)||seen.has(ip.str))return;seen.add(ip.str);ok.push({ip,to,where,own});};
  const nm=n.label||kindName(n);for(const{t,to}of ipParts(n.data?.ip))take(t,nm,true,to);for(const i of n.ifaces||[])if(i.ip)take(String(i.ip).trim(),`${nm} ${i.name||'(unnamed interface)'}`,false);return{ok,bad};}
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
function netOf(n,p){const d=n.data||{};const z=netZoneOf(n,p)||zoneOf(n,p);const zn=zoneNet(z);const ip=ipParts(d.ip).map(x=>ipv4(x.t)).find(Boolean)||null;
  const prefix=ip&&ip.p!=null?ip.p:zn?zn.p:null;const gwOwn=d.gateway||'',gwZone=z?.data?.gateway||'';const dnsOwn=d.dns||'',dnsZone=z?.data?.dns||'';
  return{ip,ipText:d.ip||'',prefix,mask:prefix!=null?ipStr(maskOf(prefix)):'',gateway:gwOwn||gwZone,gwInherited:!gwOwn&&!!gwZone,dns:dnsOwn||dnsZone,dnsInherited:!dnsOwn&&!!dnsZone,
    vlan:d.vlan||zoneVlan(z),vlanInherited:!d.vlan&&!!zoneVlan(z),zone:z?z.label:'',zoneObj:z,zoneNet:zn,mac:d.mac||'',mode:d.addr||'',nat:d.nat||'',ports:d.ports||'',iface:d.iface||'',host:d.host||''};}
// MAC address in colon, dash or Cisco dotted (aaaa.bbbb.cccc) form.
const MAC_RE=/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$|^([0-9a-f]{4}\.){2}[0-9a-f]{4}$/i;
// Network checks across all pages, added to Check diagram:
//   zones     gateway or DHCP range without a subnet, gateway invalid / outside the subnet / the
//             network or broadcast address, DHCP range malformed / outside the subnet / reversed,
//             overlapping subnets
//   shapes    invalid address, address outside the zone or equal to its network or broadcast address, a static
//             address inside the DHCP range, invalid gateway or gateway off the
//             subnet, a shape that is its own gateway, no gateway anywhere (one note for each zone), invalid MAC,
//             VLAN tag that differs from the zone's VLANs, invalid NAT or DNS address
//   document  duplicate IP and MAC addresses
function networkIssues(){const out=[];const add=(sev,msg,pi,ids)=>out.push({sev,msg,pi,ids}),noGw=new Map();const macs=Object.create(null),ips=Object.create(null),spans=[];const nets=[];
  doc.pages.forEach((p,pi)=>{const nm=n=>n.label||kindName(n);
    for(const z of p.nodes){if(z.kind!=='container')continue;const zn=zoneNet(z),z6=zoneNet6(z);const d=z.data||{};
      if(z6){nets.push({pi,z,z6});const g=d.gateway&&ipv6(d.gateway);if(g&&!linkLocal(g)&&!inNet6(g,z6))add('error',`Zone “${z.label}”: gateway ${d.gateway} is outside ${z6.cidr}`,pi,[z.id]);}
      if(!zn){if(!z6&&(d.gateway||d.dhcp))add('warn',`Zone “${z.label}” has a gateway or DHCP range but no subnet`,pi,[z.id]);continue;}
      nets.push({pi,z,zn});
      if(d.gateway&&!isIPv6(d.gateway)){const g=ipv4(d.gateway);if(!g)add('error',`Zone “${z.label}”: gateway “${d.gateway}” is not a valid IP address`,pi,[z.id]);else if(!inNet(g,zn))add('error',`Zone “${z.label}”: gateway ${d.gateway} is outside ${zn.cidr}`,pi,[z.id]);else if(zn.p<31&&(g.n===zn.network||g.n===zn.broadcast))add('error',`Zone “${z.label}”: gateway ${d.gateway} is the network or broadcast address`,pi,[z.id]);}
      if(d.dhcp){const m=String(d.dhcp).match(/(\d+\.\d+\.\d+\.\d+)\s*[-–]\s*(\d+\.\d+\.\d+\.\d+)/);if(!m)add('warn',`Zone “${z.label}”: DHCP range “${d.dhcp}” isn’t in “start - end” form`,pi,[z.id]);else{const a=ipv4(m[1]),b=ipv4(m[2]);if(!a||!b||!inNet(a,zn)||!inNet(b,zn))add('error',`Zone “${z.label}”: DHCP range ${d.dhcp} is outside ${zn.cidr}`,pi,[z.id]);else if(a.n>b.n)add('warn',`Zone “${z.label}”: DHCP range starts after it ends`,pi,[z.id]);else{const g=ipv4(d.gateway);if(g&&g.n>=a.n&&g.n<=b.n)add('warn',`Zone “${z.label}”: gateway ${d.gateway} is inside the DHCP range`,pi,[z.id]);}}}}
    // The zones with a subnet, the smallest first, looked up once for the page.
    const Z=containersOf(p).map(z=>({z,b:nodeBox(z),four:zoneNet(z),six:zoneNet6(z)})).filter(q=>q.four||q.six).sort((a,b)=>a.z.w*a.z.h-b.z.w*b.z.h);
    for(const n of p.nodes){if(!isAsset(n))continue;const d=n.data||{};const k=netOf(n,p),A=addrsOf(n);
      for(const x of A.bad)add('error',x.own?`${nm(n)}: “${x.t}” is not a valid ${x.t.includes(':')?'IP':'IPv4'} address`:`${x.where}: “${x.t}” is not a valid IP address`,pi,[n.id]);
      for(const x of A.ok)if(!x.ip.g||!linkLocal(x.ip)){const at={pi,id:n.id,name:nm(n),where:x.where,n:x.ip.g?null:x.ip.n,to:x.to};(ips[x.ip.str]=ips[x.ip.str]||[]).push(at);if(x.to!=null)spans.push(at);}
      // A device with several addresses or interfaces belongs in the zone if one of them does.
      const c=center(n),at={x:c.x,y:c.y,w:0,h:0};
      for(const[six,f,within]of[[false,'four',inNet],[true,'six',inNet6]]){const all=A.ok.filter(x=>!!x.ip.g===six&&!(six&&linkLocal(x.ip))),own=all.filter(x=>x.own),q=own.length&&Z.find(q=>q[f]&&inside(at,q.b));if(q&&!all.some(x=>within(x.ip,q[f])))add('warn',`${nm(n)} (${own.map(x=>x.ip.str).join(', ')}) sits in “${q.z.label}” but is outside ${q[f].cidr}`,pi,[n.id,q.z.id]);}
      const zn=k.zoneNet;if(zn&&zn.p<31)for(const{ip,own}of A.ok)if(own&&!ip.g&&(ip.n===zn.network||ip.n===zn.broadcast))add('error',`${nm(n)}: ${ip.str} is the ${ip.n===zn.network?'network':'broadcast'} address of ${zn.cidr}`,pi,[n.id]);
      if(d.addr==='static'&&k.zoneObj){const m=String(k.zoneObj.data?.dhcp||'').match(/(\d+\.\d+\.\d+\.\d+)\s*[-–]\s*(\d+\.\d+\.\d+\.\d+)/),a=m&&ipv4(m[1]),b=m&&ipv4(m[2]);if(a&&b)for(const{ip,to,own}of A.ok)if(own&&!ip.g&&(to==null?ip.n:to)>=a.n&&ip.n<=b.n)add('warn',`${nm(n)} has the static address ${ip.str}, which is inside the DHCP range of “${k.zoneObj.label}”`,pi,[n.id,k.zoneObj.id]);}
      if(d.gateway&&!isIPv6(d.gateway)){const g=ipv4(d.gateway);if(!g)add('error',`${nm(n)}: gateway “${d.gateway}” is not a valid IP address`,pi,[n.id]);else{const net=k.ip&&k.prefix!=null?{n:k.ip.n,p:k.prefix}:null;if(net&&!inNet(g,net))add('error',`${nm(n)}: gateway ${d.gateway} is not on its subnet (${ipStr((k.ip.n&maskOf(k.prefix))>>>0)}/${k.prefix})`,pi,[n.id]);if(k.ip&&g.n===k.ip.n)add('warn',`${nm(n)} uses itself as its gateway`,pi,[n.id]);}}
      if(k.ip&&hostIP(k.ip)&&!k.gateway&&d.addr!=='dhcp'){const z=k.zoneObj;if(!z)add('info',`${nm(n)} (${k.ip.str}) has no gateway recorded, and it is in no zone that has one`,pi,[n.id]);else if(noGw.has(z))noGw.get(z).k++;else noGw.set(z,{k:1,pi});}
      if(d.mac){if(!MAC_RE.test(d.mac.trim()))add('warn',`${nm(n)}: “${d.mac}” isn’t a valid MAC address`,pi,[n.id]);else{const key=d.mac.toLowerCase().replace(/[^0-9a-f]/g,'');(macs[key]=macs[key]||[]).push({pi,id:n.id,name:nm(n)});}}
      if(d.vlan&&k.zoneObj&&zoneVlans(k.zoneObj).size&&![...parseVlans(d.vlan)].some(v=>zoneVlans(k.zoneObj).has(v)))add('warn',`${nm(n)} is tagged VLAN ${d.vlan} but sits in “${k.zoneObj.label}” (VLAN ${[...zoneVlans(k.zoneObj)].join(',')})`,pi,[n.id,k.zoneObj.id]);
      if(ipList(d.nat).some(x=>!ipv4(x)&&!isIPv6(x)))add('warn',`${nm(n)}: public/NAT address “${d.nat}” is not a valid IP address`,pi,[n.id]);
      if(d.dns)String(d.dns).split(/[\s,;]+/).filter(Boolean).forEach(x=>{if(!ipv4(x)&&!isIPv6(x))add('warn',`${nm(n)}: DNS server “${x}” is not a valid IP address`,pi,[n.id]);});}});
  for(const[z,{k,pi}]of noGw)add('info',`Zone “${z.label}”${(q=>q?` (${q.cidr})`:'')(zoneNet(z))} has no gateway recorded, so ${k} device${k===1?' in it has':'s in it have'} none`,pi,[z.id]);
  // A mistyped technique would be missing from the ATT&CK report without a word.
  doc.pages.forEach((p,pi)=>{for(const o of[...p.nodes,...p.edges])for(const t of String(o.data?.attack||'').split(/[\s,;]+/))if(/^TA?\d/i.test(t)&&!/^T\d{4}(\.\d{3})?$/i.test(t))add('warn',`${o.kind?nm(o):o.label||'A connector'}: “${t}” is ${/^TA\d{4}$/i.test(t)?'a tactic, not':'not'} an ATT&CK technique (T1059 or T1059.001), so the ATT&CK report leaves it out`,pi,[o.id]);});
  // One finding for each page, which leads to all the devices on it.
  const twice=(l,msg)=>{if(clash(l))for(const pi of new Set(l.map(x=>x.pi)))add('error',msg,pi,l.filter(x=>x.pi===pi).map(x=>x.id));};
  for(const[ip,l]of Object.entries(ips))twice(l,`Duplicate IP ${ip}: ${l.map(x=>x.where).join(', ')}`);
  for(const s of spans)for(const[ip,l]of Object.entries(ips))for(const x of l)if(x.id!==s.id&&x.n>s.n&&x.n<=s.to)twice([x,s],`Duplicate IP ${ip}: ${x.where}, and in the range ${ipStr(s.n)} to ${ipStr(s.to)} of ${s.where}`);
  for(const l of Object.values(macs))twice(l,`Duplicate MAC on ${l.map(x=>x.name).join(', ')}`);
  // Two subnets are either apart, or one holds the other. On one page that is right for a zone drawn inside its
  // supernet. On different pages it is a plan and its details, unless two zones with different names claim the same net.
  const same=(a,b)=>a.z.label.trim().toLowerCase()===b.z.label.trim().toLowerCase();
  for(let i=0;i<nets.length;i++)for(let j=i+1;j<nets.length;j++){let a=nets[i],b=nets[j];if(!a.z6!==!b.z6||a.z.id===b.z.id)continue;const na=a.z6||a.zn,nb=b.z6||b.zn,p=Math.min(na.p,nb.p);
    if(a.pi!==b.pi&&(na.p!==nb.p||same(a,b)))continue;if(!(a.z6?inNet6(na,{g:nb.g,p}):((na.network&maskOf(p))>>>0)===((nb.network&maskOf(p))>>>0)))continue;
    if(a.pi===b.pi&&na.p!==nb.p){const[big,small]=na.p<nb.p?[a.z,b.z]:[b.z,a.z];if(inside(nodeBox(small),nodeBox(big)))continue;}
    add('warn',`Zones “${a.z.label}” (${na.cidr}) and “${b.z.label}” (${nb.cidr}) overlap`,a.pi,a.pi===b.pi?[a.z.id,b.z.id]:[a.z.id]);}
  return out;}
// Check diagram now includes the network checks; findings with the same severity, message and
// page are reported once.
const _cd0=checkDiagram;checkDiagram=function(){const seen=new Set();return _cd0().concat(networkIssues()).filter(i=>{const k=i.sev+i.msg+i.pi;if(seen.has(k))return false;seen.add(k);return true;});};
// What is wrong with the IP field of one shape, for the line right below it, or ''. The rules are those of the checks above, but only this
// one shape is compared with the others, because the panel asks again after every change.
function ipNote(n,p=pg()){if(!n||!isAsset(n)||!n.data?.ip)return'';const A=addrsOf(n),bad=A.bad.filter(x=>x.own),name=m=>m.label||kindName(m),own=A.ok.filter(x=>x.own&&!(x.ip.g&&linkLocal(x.ip)));
  if(bad.length)return'Not a valid address'+(ipParts(n.data.ip).length>1?': '+bad.map(x=>x.t).join(', '):'');if(!own.length)return'';
  const last=x=>x.to==null?x.ip.n:x.to,same=(a,b)=>a.ip.g||b.ip.g?a.ip.str===b.ip.str:a.ip.n<=last(b)&&b.ip.n<=last(a),by=[];
  for(const q of doc.pages)for(const m of q.nodes)if(m!==n&&(m.data?.ip||m.ifaces)&&isAsset(m)&&clash([{pi:p,name:name(n)},{pi:q,name:name(m)}])&&addrsOf(m).ok.some(b=>own.some(a=>same(a,b))))by.push(name(m)+(q===p?'':` on page “${q.name}”`));
  return by.length?`Also used by ${by[0]}${by.length>1?` and ${by.length-1} more`:''}`:'';}
// Copy the zone's gateway, DNS and VLAN to every asset in it that has no value of its own.
function applyZoneToMembers(z){const p=pg();let k=0;const v=zoneVlan(z);for(const n of p.nodes){if(!isAsset(n)||zoneOf(n,p)!==z)continue;n.data=n.data||{};let ch=false;
    if(!n.data.gateway&&z.data?.gateway){n.data.gateway=z.data.gateway;ch=true;}if(!n.data.dns&&z.data?.dns){n.data.dns=z.data.dns;ch=true;}if(!n.data.vlan&&v){n.data.vlan=v;ch=true;}if(ch)k++;}
  commit();requestRender();renderProps();toast(k?`Filled gateway, DNS or VLAN on ${k} shape${k>1?'s':''}`:'Nothing to fill: shapes already have values or the zone has none');}
// For zones with a subnet but no gateway: propose the first usable address (the common convention; /31 and /32 are skipped) and set
// it in those that stay ticked. It is a guess, so nothing is written before somebody has seen it. pis: only on these pages; after:
// runs when it is done or called off with Cancel, if there was something to ask.
function fillZoneGateways(pis,after){const L=[];for(const p of Array.isArray(pis)?pis.map(i=>doc.pages[i]):doc.pages)for(const z of p.nodes){const zn=zoneNet(z);if(!zn||z.data?.gateway||zn.p>=31)continue;const gw=ipStr(zn.first),by=p.nodes.find(n=>isAsset(n)&&addrsOf(n).ok.some(x=>x.ip.str===gw));L.push({p,z,cidr:zn.cidr,gw,by:by?by.label||kindName(by):''});}
  if(!L.length){toast('Every zone with a subnet already has a gateway');return;}
  const many=new Set(L.map(x=>x.p)).size>1,d=openDialog('Fill missing zone gateways',`<p style="margin:0">${L.length===1?'This zone has a subnet but no gateway':`These ${L.length} zones have a subnet but no gateway`}. The first usable address is a guess: untick what is wrong. Nothing has been changed yet.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Set</th><th>Zone</th><th>Subnet</th><th>Gateway</th><th>Has this address now</th>${many?'<th>Page</th>':''}</tr></thead><tbody>${L.map((x,i)=>`<tr><td><input type="checkbox" data-gw="${i}" checked aria-label="${esc(`${x.z.label||'Zone'}: ${x.gw}`)}"></td><td>${esc(x.z.label)}</td><td class="mono">${esc(x.cidr)}</td><td class="mono">${esc(x.gw)}</td><td>${esc(x.by)}</td>${many?`<td>${esc(x.p.name)}</td>`:''}</tr>`).join('')}</tbody></table></div>`,
    `<button class="btn" id="gwNo">Cancel</button><button class="btn primary" id="gwGo"></button>`,'wide'),go=d.querySelector('#gwGo'),on=()=>L.filter((x,i)=>d.querySelector(`[data-gw="${i}"]`).checked),say=()=>{const k=on().length;go.disabled=!k;go.textContent=`Set ${k} gateway${k===1?'':'s'}`;};
  say();d.addEventListener('change',say);d.querySelector('#gwNo').onclick=()=>{closeDialog();if(after)after();};
  go.onclick=()=>{const T=on();closeDialog();for(const{z,cidr,gw}of T){z.data=z.data||{};z.data.gateway=gw;if(!z.data.cidr)z.data.cidr=cidr;}commit();toast(`Set ${T.length} zone gateway${T.length===1?'':'s'} to the first usable address`);if(after)after();};go.focus();}

/* inspector: network fields */
// Inspector, Data tab. Zones get a Subnet section: subnet, VLAN, gateway, DNS, DHCP range and a button to push those values to
// their members. Shapes get a Network section: gateway, DNS, MAC, addressing mode, public / NAT address, interface and open
// ports. Inherited values show in the empty field, without "e.g.", because they are real.
const _rp1=renderProps;renderProps=function(){_rp1();const ns=selNodes(),body=$('#propBody');if(!ns.length||propTab.node!=='data'||selEdges().length)return;const one=ns.length===1?ns[0]:null;
  const row=(l,f)=>`<div class="row"><span class="lbl">${l}</span>${f}</div>`,txt=(key,p)=>inp('n','data.'+key,ns,'text','class="mono" '+p);
  if(one&&one.kind==='container'){const zn=zoneNet(one);const h=`<div class="sec"><h4>Subnet</h4>${row('Subnet (CIDR)',txt('cidr',(cidrOf(one.style.tag||'')||{}).str?'placeholder="from the tag"':eg('10.0.20.0/24')))}${row('VLAN ID',txt('vlan',eg('20')))}
      ${row('Gateway',txt('gateway',eg(zn&&zn.p<31?ipStr(zn.first):'10.0.20.1')))}${row('DNS servers',txt('dns',eg('10.0.20.53')))}
      <div class="fld"><span>DHCP range</span>${inp('n','data.dhcp',ns,'text','class="mono" '+eg('10.0.20.100 - 10.0.20.200'))}</div>
      ${zn?`<p class="muted mono" style="margin:0">${zn.cidr} · mask ${zn.mask}<br>usable ${ipStr(zn.first)} – ${ipStr(zn.last)} (${zn.usable.toLocaleString()})<br>${(u=>`used ${u.used.toLocaleString()} · free ${u.free.toLocaleString()}`)(subnetUse(one,pg(),zn))}<br>broadcast ${ipStr(zn.broadcast)}</p>`:'<p class="muted" style="margin:0">Add a subnet here or in the zone tag to get mask, range and checks.</p>'}
      <button class="btn" data-net="apply">Give shapes in this zone its gateway, DNS and VLAN</button></div>`;
    const first=body.querySelector('.sec');first?first.insertAdjacentHTML('beforebegin',h):body.insertAdjacentHTML('afterbegin',h);return;}
  if(one&&isAsset(one)){const k=netOf(one,pg());const ph=(v,inh,def)=>inh&&v?`placeholder="${esc(v)} (zone)"`:eg(def);
    const h=`<div class="sec"><h4>Network</h4>${row('Gateway',txt('gateway',ph(k.gateway,k.gwInherited,'10.0.20.1')))}${row('DNS servers',txt('dns',ph(k.dns,k.dnsInherited,'10.0.20.53')))}${row('MAC address',txt('mac',eg('aa:bb:cc:dd:ee:ff')))}
      ${row('Addressing',sel_('n','data.addr',ns,[['','Not set'],['static','Static'],['dhcp','DHCP'],['reserved','DHCP reservation']]))}${row('Public / NAT IP',txt('nat',eg('203.0.113.10')))}${row('Interface',txt('iface',eg('eth0')))}${row('Open ports',txt('ports',eg('22/ssh, 80/http')))}
      ${k.ip?`<p class="muted mono" style="margin:0">${k.ip.str}${k.prefix!=null?'/'+k.prefix+' · mask '+k.mask:''}${k.zone?' · zone '+esc(k.zone):''}${k.gateway?'<br>gateway '+esc(k.gateway)+(k.gwInherited?' (from zone)':''):''}${k.vlan?' · VLAN '+esc(k.vlan)+(k.vlanInherited?' (zone)':''):''}</p>`:''}</div>`;
    const secs=body.querySelectorAll('.sec');(secs[0]||body).insertAdjacentHTML(secs[0]?'afterend':'afterbegin',h);}};
$('#propBody').addEventListener('click',e=>{const b=e.target.closest('[data-net]');if(!b)return;const z=selNodes()[0];if(b.dataset.net==='apply'&&z)applyZoneToMembers(z);});

/* network report */
let netTab='addr';
// Addressing rows: every asset with any network data, plus every icon, block and rack device.
function netRows(){const rows=[];doc.pages.forEach((p,pi)=>p.nodes.forEach(n=>{if(!isAsset(n))return;const k=netOf(n,p);if(!(k.ip||k.ipText||k.host||k.mac||k.gateway||n.kind==='icon'||n.kind==='iso'||n.kind==='rackdev'))return;rows.push({pi,id:n.id,name:n.label||kindName(n),...k});}));return rows;}
// The same, one entry per asset however many interfaces it has: does it have an IPv4 address (v4), and a gateway (gw)?
function netAssets(){const by=new Map();for(const r of netRows()){const k=r.pi+'|'+r.id;let a=by.get(k);if(!a){const n=nodeById(r.id,doc.pages[r.pi]);by.set(k,a={pi:r.pi,id:r.id,v4:!!n&&addrsOf(n).ok.some(x=>!x.ip.g),gw:false});}if(r.gateway)a.gw=true;}return[...by.values()];}
// One row per zone subnet: usable range, gateway, DHCP, VLANs, how many devices have an address in it, and
// how many addresses are free (the gateway counts as taken, an address given twice counts once).
// How many devices of a page have an address in a zone's subnet, and how many addresses are used and free.
function subnetUse(z,p,zn){const used=new Set(),hosts=p.nodes.filter(n=>{if(!isAsset(n))return false;const a=addrsOf(n).ok.filter(x=>!x.ip.g&&inNet(x.ip,zn));a.forEach(x=>eachIp(x,v=>{if(inNet({n:v},zn))used.add(v);}));return a.length;}).length,gw=ipv4(z.data?.gateway);if(gw&&inNet(gw,zn))used.add(gw.n);return{hosts,used:used.size,free:Math.max(0,zn.usable-used.size)};}
function subnetRows(){const rows=[];doc.pages.forEach((p,pi)=>p.nodes.forEach(z=>{const zn=zoneNet(z);if(!zn)return;const{hosts,used,free}=subnetUse(z,p,zn);rows.push({pi,id:z.id,zone:z.label,...zn,gateway:z.data?.gateway||'',dhcp:z.data?.dhcp||'',dns:z.data?.dns||'',vlan:[...zoneVlans(z)].join(','),hosts,util:zn.usable?Math.min(1,used/zn.usable):0,free});}));return rows;}
// Which way a connector points, as it is drawn.
function tipDir(e,p,both='both',none='—'){const t=tipsOf(e,p),s=t.start!=='none',n=t.end!=='none';return s&&n?both:n?'→':s?'←':none;}
// One row per connector: both ends (with IPs), interface names, protocol and direction.
function linkRows(){const rows=[];doc.pages.forEach((p,pi)=>p.edges.forEach(e=>{const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);const lab=n=>n?(n.label||kindName(n))+(n.data?.ip?' ('+n.data.ip+')':''):'(loose end)';
  rows.push({pi,id:e.id,from:lab(a),sport:e.data?.sport||'',to:lab(b),tport:e.data?.tport||'',proto:e.data?.proto||'',label:e.label||'',dir:tipDir(e,p)});}));return rows;}
// Report columns per tab: [field, heading].
const NETCOLS={addr:[['name','Asset'],['host','Host'],['ipText','IP'],['mask','Mask'],['gateway','Gateway'],['dns','DNS'],['vlan','VLAN'],['zone','Zone'],['mac','MAC'],['mode','Mode'],['nat','Public/NAT'],['iface','Interface'],['ports','Ports']],
  sub:[['zone','Zone'],['cidr','Subnet'],['utilp','Used'],['free','Free'],['hosts','Hosts'],['gateway','Gateway'],['range','Usable range'],['dhcp','DHCP range'],['vlan','VLAN'],['mask','Mask']],   // how many are free is the question it is opened for
  links:[['from','From'],['sport','Port'],['dir',''],['to','To'],['tport','Port'],['proto','Protocol'],['label','Label']],
  issues:[['sevt','Severity'],['msg','Finding']]};
// Rows for a report tab on the pages of a scope, with display-only fields (↑ for inherited values, usable range, utilisation
// percentage).
function netData(tab,S=pagesOf(repPages('all'))){const on=r=>S.has(r.pi),pg_=r=>Object.assign(r,{page:pgName(r.pi)});
  if(tab==='addr')return netRows().filter(on).map(r=>Object.assign(pg_(r),{gateway:r.gateway+(r.gwInherited?' ↑':''),dns:r.dns+(r.dnsInherited?' ↑':''),vlan:r.vlan+(r.vlanInherited?' ↑':'')}));
  if(tab==='sub')return subnetRows().filter(on).map(r=>Object.assign(pg_(r),{range:`${ipStr(r.first)} – ${ipStr(r.last)}`,utilp:(r.util*100).toFixed(r.util<.1?1:0)+'%'}));if(tab==='links')return linkRows().filter(on).map(pg_);
  return findingsOn(S,networkIssues).map(i=>Object.assign(pg_(i),{sevt:SEV[i.sev][0],id:i.ids[0]}));}
function netCSV(tab,S){const cols=NETCOLS[tab].filter(c=>c[1]);const rows=netData(tab,S);return[['Page',...cols.map(c=>c[1])].join(','),...rows.map(r=>[r.page,...cols.map(c=>String(r[c[0]]??'').replace(/ ↑$/,''))].map(v=>csvq(String(v))).join(','))].join('\n');}
// Network report: summary cards, then tabs for addressing, subnets, links and issues. Rows jump
// to the object on its page; the footer fills missing zone gateways and copies or downloads the
// current tab. All numbers are those of the chosen pages.
function openNetReport(tab){netTab=tab||netTab;const S=pagesOf(repPages()),D={addr:netData('addr',S),sub:netData('sub',S),links:netData('links',S),issues:netData('issues',S)},rows=D[netTab],cols=NETCOLS[netTab],nr=netAssets().filter(a=>S.has(a.pi)),many=S.pages.length>1;
  const T=[['addr','Addressing'],['sub','Subnets'],['links','Links'],['issues','Issues']];
  const cell=(r,k)=>k==='sevt'?`<span class="pill ${SEV[r.sev][1]}">${r.sevt}</span>`:k==='utilp'?`<span class="mono">${r.utilp}</span><span class="ubar"><i style="width:${Math.min(100,r.util*100)}%"></i></span>`:esc(r[k]??'');
  const sum=`<div class="exgrid exstats"><div class="excard"><b class="mono">${nr.filter(a=>a.v4).length} / ${nr.length}</b><p>assets with an IPv4 address</p></div><div class="excard"><b class="mono">${D.sub.length}</b><p>subnets from zones</p></div><div class="excard"><b class="mono">${nr.filter(a=>a.v4&&!a.gw).length}</b><p>addressed assets without a gateway</p></div><div class="excard"><b class="mono">${D.issues.filter(i=>i.sev!=='info').length}</b><p>errors and warnings</p></div></div>`;
  const d=openDialog('Network report',`${scopeBar()}${sum}<div class="seg" role="group" aria-label="List" style="max-width:560px">${T.map(([k,l])=>`<button data-nt="${k}" aria-pressed="${k===netTab}">${l} (${D[k].length})</button>`).join('')}</div>
    <div class="tbl-wrap stick1"><table><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join('')}${many?'<th>Page</th>':''}</tr></thead><tbody>${rows.map((r,i)=>`<tr class="click" data-row="${i}">${cols.map(c=>`<td class="${c[0]==='msg'?'wrapc':['ipText','mask','gateway','dns','vlan','mac','nat','iface','ports','cidr','range','dhcp','hosts','free','sport','tport','proto','host'].includes(c[0])?'mono':''}">${cell(r,c[0])}</td>`).join('')}${many?`<td>${esc(r.page)}</td>`:''}</tr>`).join('')||`<tr><td colspan="${cols.length+(many?1:0)}" class="muted">${netTab==='sub'?'No zones have a subnet yet. Add one in a zone’s Data tab or its tag.':netTab==='issues'?'No network problems found.':'Nothing to show yet.'}</td></tr>`}</tbody></table></div>
    <p class="muted" style="margin:0">↑ means the value is inherited from the zone the shape sits in. Click a row to jump to it.</p>`,
    `<button class="btn" id="nrFill">Fill missing zone gateways…</button>${rawList()}${(DL||STANDALONE)?'<button class="btn" id="nrDl">Download CSV</button>':''}${listButtons}<button class="btn" data-x>Close</button>`,'xl');
  onScope(d,()=>openNetReport(netTab));onList(d,netTab,[...cols.filter(c=>c[1]),...(many?[['page','Page']]:[])],rows);
  d.addEventListener('click',e=>{const t=e.target.closest('[data-nt]');if(t){openNetReport(t.dataset.nt);document.querySelector(`.dlg [data-nt="${netTab}"]`).focus();return;}
    if(e.target.closest('#nrDl')){offer(slug(doc.title)+'-network-'+netTab+'.csv',netCSV(netTab,S));return;}
    if(e.target.closest('#nrFill'))fillZoneGateways(S.pages,()=>openNetReport(netTab));});
  onRows(d,i=>{const x=rows[i];closeDialog();if(x.pi!==doc.active)switchPage(x.pi);const ids=(x.ids||[x.id]).filter(id=>nodeById(id)||edgeById(id));selectAbout(ids);const n=nodeById(ids[0]);if(n)centerOn(n);if(netTab!=='links'&&netTab!=='issues'){openPanel('props');propTab.node='data';renderProps();}});}
// Reports > Network report, and Arrange > Fill missing zone gateways.
(function(){const rp=MENUS[5][1];MENUS[5][1]=()=>{const a=rp();a.splice(1,0,{l:'Network report',a:()=>openNetReport('addr')});return a;};})();
(function(){const f=MENUS[3][1];MENUS[3][1]=()=>{const a=f();a.push('-',{l:'Fill missing zone gateways…',a:()=>fillZoneGateways()});return a;};})();
