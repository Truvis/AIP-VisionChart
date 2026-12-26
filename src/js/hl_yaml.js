/*
 * hl_yaml.js — homelab YAML import (Goblinmine inventory.yaml and VisionChart homelab YAML),
 * YAML export, and the image route (trace a picture, or hand its YAML transcription back in)
 *
 * See the description just below. YAML parsing uses the vendored js-yaml 4.3.3 with its CORE
 * schema (plain data only: no custom tags, no functions); the parsed value is then copied through
 * hlyCopy(), which bounds size and depth and drops prototype keys, before anything reads it.
 */
/* ============================== HOMELAB YAML: IMPORT, EXPORT, IMAGE ROUTE ==============================
   Reads two formats and writes one:
     • Goblinmine homelab-diagram inventory.yaml (github.com/Goblinmine/homelab-diagram, MIT): VLANs, ISP router,
       firewall, switch ports, devices, SSIDs, port forwards, Proxmox host hardware, DMZ guest groups, other guests
       with ZFS pools, and the media pipeline.
     • VisionChart homelab YAML (`visionchart: homelab/1`), documented in the import dialog; it is what
       “Export homelab YAML” writes, so it round-trips.
   Both are turned into one spec, the spec is checked and shown as a preview, and only then built into pages
   (one undo step). Nothing leaves the page: the image route turns a picture into a tracing layer, or gives you a
   prompt to use with any AI yourself and takes the YAML you paste back. */
// Largest YAML file accepted: 2 MiB.
const HLY_MAX=2*1024*1024;
// Defensive copy of parsed YAML: a node budget of 200 000 (a few lines of aliases can expand to
// billions of nodes, the "billion laughs" pattern), depth at most 40, strings at most 10 000
// characters, arrays at most 5000 items, objects at most 2000 keys; __proto__, constructor and
// prototype keys are dropped; non-finite numbers become null.
function hlyCopy(v){let budget=200000;const walk=(x,depth)=>{if(--budget<0)throw new Error('The file expands to too much data (repeated aliases?).');if(depth>40)throw new Error('The file is nested too deeply.');
    if(x==null||typeof x==='boolean')return x;if(typeof x==='number')return Number.isFinite(x)?x:null;if(typeof x==='string')return x.slice(0,10000);
    if(Array.isArray(x))return x.slice(0,5000).map(y=>walk(y,depth+1));
    if(typeof x==='object'){const o={};for(const k of Object.keys(x).slice(0,2000)){if(k==='__proto__'||k==='constructor'||k==='prototype')continue;o[k]=walk(x[k],depth+1);}return o;}return String(x);};
  return walk(v,0);}
function hlyParse(text){if(typeof text!=='string')throw new Error('Not a text file.');if(text.length>HLY_MAX)throw new Error('The file is larger than 2 MB.');
  let d;try{d=jsyaml.load(text,{schema:jsyaml.CORE_SCHEMA,json:false});}catch(e){const m=String(e&&e.message||e).split('\n')[0];throw new Error('This is not valid YAML: '+m);}return hlyCopy(d);}
// Which format a parsed document is: VisionChart homelab YAML (a visionchart key, or a devices list)
// or Goblinmine's inventory (vlans plus its known top-level device sections).
function hlyDetect(d){if(!d||typeof d!=='object'||Array.isArray(d))return null;
  if(d.visionchart!=null)return'visionchart';
  if(Array.isArray(d.vlans)&&(d.switch||d.opnsense||d.terra||d.fritzbox||(d.devices&&typeof d.devices==='object'&&!Array.isArray(d.devices))))return'goblinmine';
  if(Array.isArray(d.devices))return'visionchart';return null;}
/* ---------- small helpers ---------- */
// Small coercion helpers: trimmed capped string, value as array, value as plain object.
const S_=(v,n=300)=>v==null?'':String(v).trim().slice(0,n);
const arr=v=>Array.isArray(v)?v:v==null?[]:[v];
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
// Normalise a speed ("10 Gbit", "2.5GbE", "100 Mbps") to one of HL_SPEEDS.
function hlySpeed(t){t=String(t||'').toLowerCase();const m=t.match(/(100|40|25|10|5|2\.5|1)\s*g(?:bit|b|be)?\b/)||t.match(/\b(100)\s*m(?:bit|b)?\b/);if(!m)return'';return m[0].includes('m')&&m[1]==='100'?'100M':m[1]+'G';}
function hlyVlanList(v){if(v==null||v==='')return'';return compactVlans(parseVlans(Array.isArray(v)?v.join(','):String(v)));}
const hlySlug=(s,used)=>{let b=String(s||'device').toLowerCase().normalize('NFKD').replace(/[^\w]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40)||'device';let k=b,i=2;while(used.has(k))k=b+'-'+i++;used.add(k);return k;};
// Join a subnet and a host suffix ("192.168.10.0/24" + ".5" -> "192.168.10.5"); a full address
// is kept as is.
function hlyIpJoin(prefix,suffix){suffix=S_(suffix);if(!suffix)return'';if(/^\d{1,3}(\.\d{1,3}){3}/.test(suffix))return suffix;const m=String(prefix||'').match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}\/(\d{1,2})$/);
  if(m&&/^\.\d{1,3}$/.test(suffix))return`${m[1]}.${m[2]}.${m[3]}${suffix}`;return suffix;}
/* ---------- Goblinmine inventory.yaml → spec ---------- */
// Goblinmine inventory.yaml -> spec: VLANs, ISP router, firewall, switch ports (each used port
// becomes a cable), devices, SSIDs, port forwards, the Proxmox host with its hardware, DMZ guest
// groups, other guests with their storage pools, and the media pipeline as a flow. Anything that
// cannot be mapped is reported as a warning rather than dropped silently.
function hlyFromGoblinmine(d){const W=[];const meta=obj(d.meta);const dom=S_(meta.domain,253);const fqdn=h=>h?`${h}.${dom||'example.com'}`:'';const internal=h=>h?`${h}.internal`:'';
  const spec={meta:{title:S_(meta.title)||'My Homelab',author:S_(meta.watermark),date:S_(meta.date),domain:dom},vlans:[],networks:[],devices:[],links:[],forwards:[],flows:[],racks:[],warnings:W,source:'Goblinmine inventory.yaml'};
  const vl={};for(const v of arr(d.vlans)){const o=obj(v);const key=S_(o.key||o.id);if(!key)continue;vl[key]=o;
    if(/^\d{1,4}$/.test(key))spec.vlans.push({id:key,name:S_(o.name),subnet:S_(o.subnet),color:S_(o.color),note:S_(o.note)});
    else spec.networks.push({name:S_(o.name)||key,tag:S_(o.tag),subnet:S_(o.subnet),color:S_(o.color),note:S_(o.note)});}
  const subnetOf=k=>S_(obj(vl[String(k)]).subnet);
  const inet=obj(d.internet);const sp=obj(inet.speed);spec.meta.down=S_(sp.down);spec.meta.up=S_(sp.up);
  const add=dv=>{spec.devices.push(dv);return dv;};
  add({id:'internet',name:'Internet',role:'internet',notes:S_(inet.note)});
  for(const c of arr(inet.cloud_services)){const o=obj(c);const nm=S_(o.name);if(!nm)continue;const dv=add({id:'cloud-'+nm,name:nm,role:'cloud',notes:S_(o.note).replace(/\{domain\}/g,dom)});spec.links.push({from:'internet',to:dv.id,medium:'vpn'});}
  if(d.remote){const o=obj(d.remote);const dv=add({id:'remote',name:S_(o.name)||'Remote access',role:'user',type:'remote access',notes:S_(o.note)});spec.links.push({from:dv.id,to:'internet',medium:'vpn'});}
  const wanNet=Object.keys(vl).find(k=>/wan/i.test(k)||/wan/i.test(S_(vl[k].name)));
  if(d.fritzbox){const o=obj(d.fritzbox);const lan=arr(o.lan_ports).map(v=>S_(v));
    add({id:'fritzbox',name:S_(o.name)||'ISP router',role:'isp',type:S_(o.type)||'ISP router',model:S_(o.model),ip:S_(o.ip),os:S_(o.os),vlan:'',
      interfaces:[{name:'Cable',mode:'routed',note:'internet (coax)'},...lan.map((s,i)=>({name:`LAN ${i+1}`,mode:'routed',note:s,speed:hlySpeed(s)}))]});
    spec.links.push({from:'internet',to:'fritzbox',toPort:'Cable',medium:'wan',label:[spec.meta.down&&'↓ '+spec.meta.down,spec.meta.up&&'↑ '+spec.meta.up].filter(Boolean).join('  ')});
    if(d.opnsense&&o.opnsense_port!=null){const i=parseInt(o.opnsense_port,10);if(Number.isFinite(i)&&i>=0&&i<lan.length)spec.links.push({from:'fritzbox',fromPort:`LAN ${i+1}`,to:'opnsense',toPort:'WAN',speed:hlySpeed(lan[i]),medium:'wan',label:'exposed host'});}}
  const swPorts=arr(obj(d.switch).ports).map(obj);
  if(d.opnsense){const o=obj(d.opnsense);const lagg=swPorts.filter(p=>/opnsense/i.test(S_(p.to))||(S_(o.name)&&S_(p.to).toLowerCase()===S_(o.name).toLowerCase()));const lspd=hlySpeed(o.nic_note)||hlySpeed(arr(o.hw).map(h=>S_(obj(h).value)).join(' '));
    const wan=wanNet?hlyIpJoin(subnetOf(wanNet),o.wan_ip):S_(o.wan_ip);
    add({id:'opnsense',name:S_(o.name)||'Firewall',role:'firewall',type:S_(o.type)||'firewall',model:S_(o.model),os:S_(o.os),ip:S_(o.ip),host:internal(S_(o.internal)),vlan:'',
      hardware:arr(o.hw).map(obj).map(h=>({label:S_(h.label),value:S_(h.value),sub:S_(h.sub)})),services:arr(o.services).map(obj).map(s=>({name:S_(s.name),note:S_(s.note)})),
      interfaces:[{name:'WAN',mode:'routed',ip:wan,note:'to the ISP router',speed:'1G'},...(lagg.length?lagg:[{}]).map((p,i)=>({name:lagg.length>1?`LAN ${i+1}`:'LAN',mode:'trunk',vlans:hlyVlanList(p.tagged),vlan:S_(p.untagged),note:S_(o.nic_note),speed:lspd}))]});}
  if(d.switch){const o=obj(d.switch);const isSfp=p=>/sfp|^s\d|xg|qsfp/i.test(S_(p.name));const rj=swPorts.filter(p=>!isSfp(p)),sf=swPorts.filter(isSfp);const ordered=[...rj,...sf];
    add({id:'switch',name:S_(o.name)||'Switch',role:'switch',type:S_(o.type)||'switch',model:S_(o.model),ip:S_(o.ip),host:internal(S_(o.internal)),os:S_(o.os),notes:S_(o.config),vlan:'',
      ports:{count:rj.length,sfp:sf.length,map:ordered.map((p,i)=>({port:i+1,label:S_(p.name),untagged:S_(p.untagged),tagged:hlyVlanList(p.tagged),speed:isSfp(p)?'10G':'',to:S_(p.to)}))}});}
  const devs=obj(d.devices);const ssids=arr(d.ssids).map(obj);let apDone=false;
  for(const[key,v]of Object.entries(devs)){const o=obj(v);const role=hlRoleFromText(o.type)||hlRoleFromText(arr(o.icons).join(' '))||'device';
    const dv=add({id:key,name:S_(o.name)||key,role,type:S_(o.type),model:S_(o.model),os:S_(o.os),ip:S_(o.ip),host:internal(S_(o.internal)),vlan:S_(o.vlan)});
    if(role==='ap'&&!apDone&&ssids.length){dv.ssids=ssids.map(s=>({name:S_(s.name),vlan:S_(s.vlan)}));apDone=true;}
    if(o.trunk)dv.interfaces=[{name:'uplink',mode:'trunk',vlan:S_(o.vlan)}];}
  if(ssids.length&&!apDone)W.push('SSIDs were listed but no access point was found to attach them to.');
  /* switch ports → cables; a port named “free”, “rescue” or empty only keeps its label and VLANs */
  const byName=n=>{n=S_(n).toLowerCase();if(!n)return null;return spec.devices.find(x=>x.name.toLowerCase()===n||x.id.toLowerCase()===n)||null;};
  if(d.switch){const sw=spec.devices.find(x=>x.id==='switch');const fwIf={};
    for(const pm of sw.ports.map){const t=byName(pm.to)||(pm.to&&d.terra&&S_(obj(d.terra).name).toLowerCase()===pm.to.toLowerCase()?{id:'terra'}:null)||(pm.to==='terra'?{id:'terra'}:null);if(!t){if(pm.to&&!/^(free|rescue|spare|empty|-)$/i.test(pm.to))W.push(`Switch port ${pm.label} goes to “${pm.to}”, which is not in the file; kept as a port label.`);continue;}
      const L={from:'switch',fromPort:String(pm.port),to:t.id,speed:pm.speed,vlans:[pm.untagged,...String(pm.tagged||'').split(',')].filter(Boolean).join(','),native:pm.untagged};
      if(t.id==='opnsense'){fwIf.k=(fwIf.k||0)+1;const fw=spec.devices.find(x=>x.id==='opnsense');const lans=fw.interfaces.filter(i=>i.mode==='trunk');const ifc=lans[fwIf.k-1]||lans[0];if(ifc){L.toPort=ifc.name;L.speed=L.speed||ifc.speed;}}
      spec.links.push(L);}}
  for(const f of arr(d.port_forwards)){const o=obj(f);spec.forwards.push({port:S_(o.port),proto:S_(o.proto),to:S_(o.to),note:S_(o.what||o.note).replace(/\{domain\}/g,dom)});}
  if(d.terra){const o=obj(d.terra);const dmzKey=Object.keys(vl).find(k=>/dmz/i.test(S_(vl[k].name))||/dmz/i.test(k))||'';
    const host={id:'terra',name:S_(o.name)||'Server',role:'hypervisor',type:S_(o.type)||'server',model:S_(o.model),os:S_(o.os),ip:S_(o.ip),host:internal(S_(o.internal)),vlan:'',
      hardware:arr(o.hw).map(obj).map(h=>({label:S_(h.label),value:S_(h.value),sub:S_(h.sub)})),guests:[],interfaces:[{name:'uplink',mode:'trunk',note:'VLAN-aware bridge'}]};
    const gHost=g=>g.host?fqdn(S_(g.host)):g.internal?internal(S_(g.internal)):'';const gExpose=g=>g.exposure?S_(g.exposure):g.host?'public':g.internal?'internal':'';
    for(const grp of arr(o.dmz_groups).map(obj)){for(const g of arr(grp.guests).map(obj)){const id=S_(g.id);
        host.guests.push({id,gid:id,kind:'CT',name:S_(g.name),ip:hlyIpJoin(subnetOf(dmzKey),S_(g.ip)||(id&&+id<255?'.'+id:'')),vlan:dmzKey,group:S_(grp.name),host:gHost(g),expose:gExpose(g),notes:S_(g.note),type:g.docker?'CT · Docker':'',
          apps:arr(g.apps).map(obj).map(a=>({name:S_(a.name),host:a.host?fqdn(S_(a.host)):'',note:S_(a.note)}))});}}
    for(const[key,v]of Object.entries(obj(o.other_guests))){const g=obj(v);const id=S_(g.id);
      host.guests.push({id,gid:id,kind:/^vm$/i.test(S_(g.kind))?'VM':'CT',name:S_(g.name)||key,ip:S_(g.ip),vlan:S_(g.vlan),group:'',host:gHost(g),expose:gExpose(g),notes:[S_(g.note),S_(g.footer)].filter(Boolean).join(' · '),
        apps:arr(g.addons).map(a=>({name:S_(a)})),pools:arr(g.pools).map(obj).map(p=>({name:S_(p.name),layout:S_(p.layout),used:S_(p.used),pct:p.pct!=null?String(p.pct):'',
          groups:arr(p.groups).map(obj).map(q=>({kind:S_(q.kind),count:q.count!=null?String(q.count):'',label:S_(q.label),sub:[S_(q.sub),S_(q.sub2)].filter(Boolean).join(' · ')}))}))});}
    add(host);
    const mp=obj(o.media_pipeline);if(Object.keys(mp).length){const nodes=[],edges=[];const N=(id,name,role,note,ip)=>{nodes.push({id,name,role,note:S_(note),ip:S_(ip)});return id;};
      const nd=obj(mp.nodes);for(const[k,v]of Object.entries(nd)){const q=obj(v);N(k,S_(q.name)||k,/seerr|jellyfin/i.test(k)?'media':'container',[S_(q.sub),q.ct?'CT '+q.ct:''].filter(Boolean).join(' · '),q.ip);}
      const al=arr(mp.arrs).map(obj);const arrs=al.length?[N('arrs',al.map(a=>S_(a.name)).join(' · '),'container','*arr apps · '+[...new Set(al.map(a=>S_(a.ip)).filter(Boolean))].join(' '),'')]:[];
      if(al.length)nodes[nodes.length-1].apps=al.map(a=>({name:S_(a.name),host:a.host?fqdn(S_(a.host)):''}));
      for(const[k,v]of Object.entries(obj(mp.shares))){const q=obj(v);N('share-'+k,S_(q.name)||k,'nas',[S_(q.pool),S_(q.mounts)].filter(Boolean).join(' · '));}
      const has=id=>nodes.some(n=>n.id===id);
      for(const a of arrs){if(has('seerr'))edges.push({from:'seerr',to:a,label:'request'});if(has('prowlarr'))edges.push({from:a,to:'prowlarr',label:'indexers'});if(has('share-media'))edges.push({from:a,to:'share-media',label:'copy + rename'});if(has('share-torrents'))edges.push({from:'share-torrents',to:a,label:'pick up when done'});}
      if(has('prowlarr')&&has('qbit'))edges.push({from:'prowlarr',to:'qbit',label:'torrent'});if(has('qbit')&&has('share-torrents'))edges.push({from:'qbit',to:'share-torrents',label:'download'});
      if(has('share-media')&&has('jellyfin'))edges.push({from:'share-media',to:'jellyfin',label:'library'});if(has('jellyfin')&&has('seerr'))edges.push({from:'jellyfin',to:'seerr',label:'available'});
      spec.flows.push({name:'Media pipeline',note:'how a request ends up in Jellyfin',nodes,edges});}
    const up=swPorts.find(p=>S_(p.to).toLowerCase()===host.name.toLowerCase()||S_(p.to)==='terra');if(up)host.interfaces[0].vlans=hlyVlanList(up.tagged);}
  if(obj(d.redact).domain)W.push(`Your real domain “${dom}” was imported; the visual report hides it when “Domain” redaction is on (the default).`);
  return spec;}
/* ---------- VisionChart homelab YAML → spec ---------- */
// Top-level keys of the VisionChart format; any other key produces a warning.
const HLY_KNOWN=new Set(['visionchart','title','subtitle','callouts','author','date','domain','internet','vlans','networks','devices','links','port_forwards','forwards','racks','flows','notes']);
// VisionChart homelab YAML -> spec (the format "Export homelab YAML" writes).
function hlyFromVisionChart(d){const W=[];const spec={meta:{title:S_(d.title)||'My Homelab',subtitle:S_(d.subtitle),author:S_(d.author),date:S_(d.date),domain:S_(d.domain,253)},vlans:[],networks:[],devices:[],links:[],forwards:[],flows:[],racks:[],callouts:arr(d.callouts).map(obj).map(c=>({title:S_(c.title),text:S_(c.text||c.note),color:S_(c.color),host:S_(c.host||c.device)})),warnings:W,source:'VisionChart homelab YAML'};
  const app=a=>{const o=typeof a==='string'||typeof a==='number'?{name:a}:obj(a);return{name:S_(o.name),port:S_(o.port),cat:S_(o.category||o.cat),host:S_(o.hostname||o.host),note:S_(o.note),state:hlStatus(o.state??o.status)};};
  for(const k of Object.keys(d))if(!HLY_KNOWN.has(k))W.push(`Top-level key “${k}” is not part of the format and was ignored.`);
  const inet=obj(d.internet);spec.meta.down=S_(inet.down);spec.meta.up=S_(inet.up);spec.meta.inet=S_(inet.note);
  for(const v of arr(d.vlans)){const o=obj(v);const id=S_(o.id);if(!/^\d{1,4}$/.test(id)){W.push(`VLAN “${id||o.name||'?'}” has no number (1–4094); add it under networks instead.`);continue;}spec.vlans.push({id,name:S_(o.name),subnet:S_(o.subnet),gateway:S_(o.gateway),color:S_(o.color),note:S_(o.note)});}
  for(const v of arr(d.networks)){const o=obj(v);spec.networks.push({name:S_(o.name),tag:S_(o.tag),subnet:S_(o.subnet),color:S_(o.color),note:S_(o.note)});}
  // Fields a device or guest may have. Anything else is reported: the usual cause is an unquoted comma in
  // a one-line entry ({notes: door, garden}), which YAML reads as a second, empty field.
  const KNOWN=new Set('id name role type model os ip hostname host vlan mac owner url notes note criticality exposure expose kind gid group hardware services apps ssids pools interfaces rack ports port_map guests status state uptime resources res count'.split(' '));
  const dev=(o,isGuest)=>{const name=S_(o.name)||S_(o.id);if(!name)return null;const odd=Object.keys(o).filter(k=>!KNOWN.has(k));if(odd.length)W.push(`“${name}”: ${odd.length>1?'fields':'field'} ${odd.slice(0,4).map(k=>`“${k}”`).join(', ')} not known and ignored.${odd.some(k=>o[k]==null)?' Put text that contains a comma in quotes.':''}`);const role=HL_ROLE_SET.has(S_(o.role))?S_(o.role):(hlRoleFromText(o.role)||hlRoleFromText(o.type)||(isGuest?(/vm/i.test(S_(o.kind))?'vm':'container'):'device'));
    const r={id:S_(o.id)||name,name,role,type:S_(o.type),model:S_(o.model),os:S_(o.os),ip:S_(o.ip),host:S_(o.hostname||o.host),vlan:S_(o.vlan),mac:S_(o.mac),owner:S_(o.owner),url:S_(o.url),notes:S_(o.notes||o.note),crit:S_(o.criticality),
      expose:S_(o.exposure||o.expose),kind:S_(o.kind),gid:S_(o.gid??(isGuest?o.id:'')),group:S_(o.group),
      hardware:arr(o.hardware).map(obj).map(h=>({label:S_(h.part||h.label),value:S_(h.value||h.model),sub:S_(h.note||h.sub)})),services:arr(o.services).map(app),status:hlStatus(o.status??o.state),uptime:S_(o.uptime),res:S_(o.resources||o.res),count:S_(o.count),
      apps:arr(o.apps).map(app),ssids:arr(o.ssids).map(obj).map(s=>({name:S_(s.name),vlan:S_(s.vlan)})),
      pools:arr(o.pools).map(obj).map(p=>({name:S_(p.name),layout:S_(p.layout),used:S_(p.used),pct:p.used_pct!=null?String(p.used_pct):p.pct!=null?String(p.pct):'',note:S_(p.note),groups:arr(p.groups||p.vdevs).map(obj).map(q=>({kind:S_(q.kind),count:q.count!=null?String(q.count):'',label:S_(q.label),sub:S_(q.sub||q.note)})),disks:arr(p.disks).map(obj).map(q=>({name:S_(q.name),role:S_(q.role),used:S_(q.used),size:S_(q.size),free:S_(q.free),pct:q.used_pct!=null?String(q.used_pct):q.pct!=null?String(q.pct):''}))})),
      interfaces:arr(o.interfaces).map(obj).map(i=>({name:S_(i.name),mode:S_(i.mode),vlan:S_(i.vlan),vlans:hlyVlanList(i.vlans),ip:S_(i.ip),mac:S_(i.mac),note:S_(i.note),speed:HL_SPEEDS.includes(S_(i.speed))?S_(i.speed):hlySpeed(i.speed)})),
      rack:o.rack?{name:S_(obj(o.rack).name)||'Rack',u:parseInt(obj(o.rack).u,10)||0,height:parseInt(obj(o.rack).height,10)||0}:null};
    if(o.ports!=null){const P=typeof o.ports==='number'||typeof o.ports==='string'?{count:o.ports}:obj(o.ports);const cnt=Math.max(1,Math.min(96,parseInt(P.count,10)||arr(P.map).length||8));
      r.ports={count:cnt,sfp:Math.max(0,Math.min(8,parseInt(P.sfp,10)||0)),map:arr(P.map||o.port_map).map(obj).map(m=>({port:S_(m.port),label:S_(m.label||m.name),untagged:S_(m.untagged),tagged:hlyVlanList(m.tagged),speed:HL_SPEEDS.includes(S_(m.speed))?S_(m.speed):hlySpeed(m.speed),to:S_(m.to)}))};}
    if(!isGuest)r.guests=arr(o.guests).map(obj).map(g=>dev(g,true)).filter(Boolean);
    return r;};
  for(const v of arr(d.devices)){const r=dev(obj(v),false);if(!r){W.push('A device without a name was skipped.');continue;}spec.devices.push(r);}
  for(const v of arr(d.links)){const o=obj(v);spec.links.push({from:S_(o.from),fromPort:S_(o.from_port??o.fromPort),to:S_(o.to),toPort:S_(o.to_port??o.toPort),speed:HL_SPEEDS.includes(S_(o.speed))?S_(o.speed):hlySpeed(o.speed),
    medium:S_(o.medium),vlans:hlyVlanList(o.vlans),native:S_(o.untagged??o.native),label:S_(o.label),bond:S_(o.bond),flow:S_(o.flow),color:S_(o.color),dashed:o.dashed===true});}
  for(const f of arr(d.port_forwards||d.forwards)){const o=obj(f);spec.forwards.push({port:S_(o.port),proto:S_(o.proto),to:S_(o.to),note:S_(o.note||o.what)});}
  for(const r of arr(d.racks)){const o=obj(r);spec.racks.push({name:S_(o.name)||'Rack',units:Math.max(4,Math.min(52,parseInt(o.units,10)||12))});}
  for(const f of arr(d.flows)){const o=obj(f);spec.flows.push({name:S_(o.name)||'Flow',note:S_(o.note),nodes:arr(o.nodes).map(obj).map(n=>({id:S_(n.id||n.name),name:S_(n.name||n.id),role:S_(n.role)||'container',note:S_(n.note),ip:S_(n.ip)})),edges:arr(o.edges).map(obj).map(e=>({from:S_(e.from),to:S_(e.to),label:S_(e.label)}))});}
  return spec;}
/* ---------- check a spec: resolve link ends, count things ---------- */
// Check a spec: give every device a unique id, resolve link ends by id first and then by name,
// drop links whose ends do not exist (with a warning), and count what will be built for the preview.
function hlyResolve(spec){const W=spec.warnings;const ids=new Map();const used=new Set();
  for(const d of spec.devices)d._id=hlySlug(d.id||d.name,used);
  /* links name a device by id or by name. Ids are claimed first (the first device with an id keeps it), then names that are
     not already someone's id; every clash is reported instead of a link silently going to whichever device came last */
  for(const d of spec.devices){if(d.id==null||d.id==='')continue;const k=String(d.id).toLowerCase();if(ids.has(k)){W.push(`Two devices have the id “${d.id}”; links to it go to the first.`);continue;}ids.set(k,d._id);}
  const dup=new Set();
  for(const d of spec.devices){const k=d.name.toLowerCase();if(dup.has(k)){W.push(`Two devices are called “${d.name}”; links by name go to the first.`);continue;}dup.add(k);
    if(ids.has(k)){if(ids.get(k)!==d._id)W.push(`“${d.name}” is also the id of another device; links to “${d.name}” go to that device.`);continue;}ids.set(k,d._id);}
  const find=k=>{k=String(k||'').toLowerCase();return k?ids.get(k)||null:null;};
  /* a link to or from a VM or container: both on one host -> a connector on that host's page; otherwise it is kept by name,
     because a connector cannot join shapes on two pages, and the board report draws it */
  const gHost=new Map();for(const d of spec.devices)for(const g of d.guests||[])for(const k of[g.id,g.gid,g.name])if(k){const q=String(k).toLowerCase();if(!ids.has(q)&&!gHost.has(q))gHost.set(q,{g,d});}
  spec.guestLinks=[];spec.links=spec.links.filter(l=>{const A=gHost.get(String(l.from).toLowerCase()),B=gHost.get(String(l.to).toLowerCase());if(!A&&!B)return true;const nm=(x,raw)=>x?x.g.name:(spec.devices.find(d=>d._id===find(raw))||{}).name;const a=nm(A,l.from),b=nm(B,l.to);if(!a||!b){W.push(`Link ${l.from||'?'} → ${l.to||'?'} skipped: ${!a?`“${l.from}”`:`“${l.to}”`} is not in the file.`);return false;}
    spec.guestLinks.push(Object.assign({},l,{from:a,to:b,_g:A&&B&&A.d===B.d?[A.g,B.g]:null}));return false;});
  spec.links=spec.links.filter(l=>{const a=find(l.from),b=find(l.to);if(!a||!b){W.push(`Link ${l.from||'?'} → ${l.to||'?'} skipped: ${!a?`“${l.from}”`:`“${l.to}”`} is not a device in the file.`);return false;}if(a===b){W.push(`Link from “${l.from}” to itself skipped.`);return false;}l._a=a;l._b=b;return true;});
  for(const f of spec.flows)f.edges=f.edges.filter(e=>f.nodes.some(n=>n.id===e.from)&&f.nodes.some(n=>n.id===e.to));
  const guests=spec.devices.reduce((a,d)=>a+(d.guests||[]).length,0);const roles={};spec.devices.forEach(d=>roles[d.role]=(roles[d.role]||0)+1);
  spec.counts={devices:spec.devices.length,guests,links:spec.links.length+spec.guestLinks.length,vlans:spec.vlans.length,networks:spec.networks.length,ports:spec.devices.reduce((a,d)=>a+(d.ports?(d.ports.map||[]).filter(m=>m.untagged||m.tagged||m.label).length:0),0),
    pools:spec.devices.reduce((a,d)=>a+(d.pools||[]).length+(d.guests||[]).reduce((b,g)=>b+(g.pools||[]).length,0),0),forwards:spec.forwards.length,flows:spec.flows.length,racks:spec.racks.length,roles};
  return spec;}
/* ---------- build pages from a spec ---------- */
// Layout tiers by role: internet and cloud at the top, then ISP, router / firewall, switches, and
// everything else below.
const HLY_TIER={internet:0,cloud:0,user:0,vpn:0,isp:1,router:2,firewall:2,switch:3};
// Library item for a device: a port panel sized to its port count for switches and patch panels,
// otherwise the icon for its role.
function hlyLibFor(d){if(d.ports&&(d.role==='switch'||d.role==='patch')){const c=(+d.ports.count||0)+(+d.ports.sfp||0);return d.role==='patch'?(c>24?'s_pp48_ports':c>12?'s_pp24_ports':'s_pp12_ports'):(c>28?'s_sw48_ports':c>10?'s_sw24_ports':'s_sw8_ports');}
  return HL_LIB_BY_ROLE[d.role]||'i_compute_server';}
// Create the node for a spec device with all its data, interfaces and port settings.
function hlyNode(d,p,cx,cy,opt={}){const it=LIB.find(i=>i.id===hlyLibFor(d))||LIB.find(i=>i.id==='i_compute_server');const n=makeNode(it,cx,cy);n.layer=p.activeLayer||p.layers[0].id;n.label=d.name;
  const D=n.data;const put=(k,v)=>{if(v!=null&&v!==''&&!(Array.isArray(v)&&!v.length))D[k]=v;};
  put('host',d.host);put('ip',d.ip);put('vlan',d.vlan);put('os',d.os);put('owner',d.owner);put('url',/^https?:\/\//i.test(d.url||'')?d.url:'');put('notes',d.notes);put('mac',d.mac);
  if(['low','medium','high','critical'].includes(d.crit))D.crit=d.crit;put('devtype',d.type);put('model',d.model);put('status',d.status);put('uptime',d.uptime);put('res',d.res);put('count',d.count);
  if(d.role&&hlRole(Object.assign({},n,{data:{}}))!==d.role)D.role=d.role;
  if(opt.guest){if(['VM','CT','Docker'].includes(d.kind))D.gkind=d.kind;else D.gkind=d.role==='vm'?'VM':'CT';{const g=String(d.gid??'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,24);if(g)D.gid=g;}}
  if(['public','local','internal'].includes(d.expose))D.expose=d.expose;
  for(const[k,src]of[['hw','hardware'],['services','services'],['apps','apps'],['ssids','ssids'],['pools','pools']]){const a=hlCleanList(d[src]||[],k);if(a.length)D[k]=a;}
  if(!['internet','cloud','user','vpn'].includes(d.role)&&(d.ip||d.host||d.vlan))D.show=true;
  if(d.interfaces&&d.interfaces.length)n.ifaces=d.interfaces.filter(i=>i.name).slice(0,64).map(i=>({id:uid(),name:i.name,mode:['access','trunk','routed','bridge'].includes(i.mode)?i.mode:(i.vlans?'trunk':'access'),vlan:i.vlan||'',vlans:i.vlans||'',ip:i.ip||'',mac:i.mac||'',note:[i.note,i.speed].filter(Boolean).join(' · ')}));
  if(d.ports){const cnt=Math.max(1,+d.ports.count||8),sfp=Math.max(0,+d.ports.sfp||0);n.style.ports=cnt;n.style.sfp=sfp;n.style.rows=cnt+sfp>12?2:1;n.w=Math.max(n.w,Math.round((cnt+sfp)/(n.style.rows)*30+150));
    const pi={};for(const m of d.ports.map||[]){const k=hlyPortIndex(d,m.port,m.label);if(!k)continue;const o={};if(m.label&&m.label!==String(k))o.label=m.label;if(/^\d{1,4}$/.test(m.untagged||''))o.untagged=m.untagged;if(m.tagged)o.tagged=m.tagged;if(HL_SPEEDS.includes(m.speed))o.speed=m.speed;if(Object.keys(o).length)pi['p'+k]=o;}
    if(Object.keys(pi).length)n.portInfo=pi;}
  return n;}
function hlyPortIndex(d,port,label){if(!d.ports)return 0;const total=(+d.ports.count||0)+(+d.ports.sfp||0);const s=String(port??'').trim();let k=0;
  if(/^p?\d{1,3}$/i.test(s))k=parseInt(s.replace(/^p/i,''),10);else{const m=(d.ports.map||[]).find(x=>x.label&&x.label.toLowerCase()===s.toLowerCase());if(m)k=parseInt(m.port,10);}
  return k>=1&&k<=total?k:0;}
// Where a cable attaches: a numbered switch port, a named interface, or automatic.
function hlyEndPort(d,n,port){if(!port)return{port:'auto'};if(d.ports){const k=hlyPortIndex(d,port);if(k)return{port:'p'+k};}
  const i=(n.ifaces||[]).find(x=>x.name.toLowerCase()===String(port).toLowerCase());
  /* on an icon the interface tabs sit on its top edge, so a cable from below would cross the device's text: anchor automatically and keep the interface link */
  if(i)return n.kind==='icon'?{port:'auto',iface:i,text:i.name}:{port:'if:'+i.id,iface:i};return{port:'auto',text:port};}
function hlyLink(p,A,B,l){const a=hlyEndPort(A.d,A.n,l.fromPort),b=hlyEndPort(B.d,B.n,l.toPort);
  /* an icon end with no fixed port faces the other end vertically, so cables drop into devices from above like a comb instead of running through the row */
  const dy=(B.n.y+B.n.h/2)-(A.n.y+A.n.h/2);if(Math.abs(dy)>40){if(a.port==='auto'&&A.n.kind==='icon')a.port=dy>0?'s':'n';if(b.port==='auto'&&B.n.kind==='icon')b.port=dy>0?'n':'s';}const e=makeEdge({id:A.n.id,port:a.port},{id:B.n.id,port:b.port});e.layer=p.activeLayer||p.layers[0].id;
  e.style.end='none';if(a.iface)e.data.sif=a.iface.id;if(b.iface)e.data.tif=b.iface.id;if(a.text)e.data.sport=a.text;if(b.text)e.data.tport=b.text;
  if(HL_SPEEDS.includes(l.speed))e.data.speed=l.speed;if(l.medium&&HL_MEDIA.some(m=>m[0]===l.medium))e.data.medium=l.medium;const vl=hlyVlanList(l.vlans);if(vl)e.data.vlan=vl;if(/^\d{1,4}$/.test(l.native||''))e.data.native=l.native;
  if(/^[2-8]$/.test(l.bond||''))e.data.bond=l.bond;if(l.flow)e.data.flow=l.flow.slice(0,40);if(l.color&&/^#[0-9a-f]{6}$/i.test(l.color))e.style.stroke=l.color;if(e.data.medium==='power'){e.style.stroke='#d9a521';e.style.sw=1.25;}if(e.data.medium==='wifi')e.style.dash='1 6';
  if(l.label)e.label=l.label.slice(0,120);if(l.dashed)e.style.dash='6 5';if(e.data.medium==='vpn'||e.data.medium==='logical')e.style.dash='2 5';if(e.data.medium==='console')e.style.dash='7 5';if(e.data.medium==='wan')e.style.stroke='#e5534b';return e;}
// Lay out the main page in tiers, ordering each tier under its parents (a switch's devices in port
// order) so cables do not cross, and frame groups that share a VLAN.
function hlyMainLayout(spec,p,made){const devs=spec.devices.filter(d=>made.has(d._id));const cab=new Map(devs.map(d=>[d._id,[]]));
  for(const l of spec.links){if(['vpn','logical','console','wifi','power'].includes(l.medium))continue;if(cab.has(l._a)&&cab.has(l._b)){cab.get(l._a).push(l);cab.get(l._b).push(l);}}
  const byId=new Map(devs.map(d=>[d._id,d]));const depth=new Map();const roots=devs.filter(d=>d.role==='internet');const start=roots.length?roots:devs.filter(d=>d.role==='isp').length?devs.filter(d=>d.role==='isp'):devs.filter(d=>d.role==='firewall'||d.role==='router');
  const q=start.map(d=>{depth.set(d._id,HLY_TIER[d.role]??0);return d._id;});while(q.length){const id=q.shift();for(const l of cab.get(id)||[]){const o=l._a===id?l._b:l._a;if(!depth.has(o)){depth.set(o,depth.get(id)+1);q.push(o);}}}
  const tierOf=d=>d.role==='cloud'||d.role==='user'||d.role==='vpn'?0:depth.has(d._id)?Math.max(depth.get(d._id),HLY_TIER[d.role]??0):(HLY_TIER[d.role]??(HL_HOSTISH.has(d.role)?5:4));
  const tiers=[];for(const d of devs){const t=tierOf(d);(tiers[t]=tiers[t]||[]).push(d);}
  const pos=new Map();let y=80;const X0=760;
  tiers.forEach((row,t)=>{if(!row||!row.length)return;
    /* order a tier under its parents (a switch's devices in port order) so cables do not cross */
    const key=d=>{let best=null;for(const l of cab.get(d._id)||[]){const o=l._a===d._id?l._b:l._a;const P=pos.get(o);if(!P)continue;const od=byId.get(o);let off=0;
        if(od&&od.ports){const port=l._a===o?l.fromPort:l.toPort;const k=hlyPortIndex(od,port);const tot=(+od.ports.count||0)+(+od.ports.sfp||0);if(k&&tot)off=(k-0.5)/tot*made.get(o).w-made.get(o).w/2;}
        const v=P.x+off;if(best==null||v<best)best=v;}return best==null?(t===0?(d.role==='user'?-1e6:d.role==='internet'?0:1e6):1e9):best;};
    row.sort((a,b)=>key(a)-key(b)||a.name.localeCompare(b.name));
    const perRow=row.length>9?Math.ceil(row.length/Math.ceil(row.length/9)):row.length;
    for(let r0=0;r0<row.length;r0+=perRow){const part=row.slice(r0,r0+perRow);const ws=part.map(d=>Math.max(made.get(d._id).w,150)+60);const total=ws.reduce((a,b)=>a+b,0);let x=X0-total/2;const h=Math.max(...part.map(d=>made.get(d._id).h));
      part.forEach((d,i)=>{pos.set(d._id,{x:x+ws[i]/2,y:y+h/2});x+=ws[i];});y+=h+(part.some(d=>{const n=made.get(d._id);return n.kind==='icon'})?150:110);}});
  for(const d of devs){const n=made.get(d._id),P=pos.get(d._id);if(P){n.x=Math.round(P.x-n.w/2);n.y=Math.round(P.y-n.h/2);}}}
// A host's guests (VMs and containers) on their own sub-page, linked from the host for drill-down.
function hlyGuestPage(spec,host,hostNode,mainPage){const p=newPage(uniquePageName(host.name+' · guests'));p.parent=mainPage.id;Object.assign(p.settings,{grid:mainPage.settings.grid,route:'ortho',arrow:'none',vlanLines:true});
  const T=(label,x,y,fs,w,bold)=>{const t=makeNode(LIB.find(i=>i.id==='s_text_basic'),0,0);Object.assign(t,{label,x,y,w,h:fs*1.6,layer:p.layers[0].id});Object.assign(t.style,{fs,bold:!!bold,align:'left'});p.nodes.push(t);return t;};
  T(`${host.name} · ${host.type||'host'}`,60,30,22,700,true);T(`VMs and containers on ${host.name}${host.os?` (${host.os})`:''}. Double-click ${host.name} on “${mainPage.name}” to come back here.`,60,66,12,900,false);
  const groups=new Map();for(const g of host.guests){const k=g.group||'';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(g);}
  const CELL_W=190,CELL_H=150,COLS=3;const gx=[60,60+COLS*CELL_W+60,60+2*(COLS*CELL_W+60)];const colY=[160,160,160];
  const named=[...groups.entries()].filter(([k])=>k),other=groups.get('')||[];
  const zoneVlanOf=list=>{const vs=new Set(list.map(g=>g.vlan).filter(Boolean));return vs.size===1?[...vs][0]:'';};
  const placeGroup=(name,list,ci,isOther)=>{const rows=Math.ceil(list.length/COLS);const w=COLS*CELL_W+20,h=rows*CELL_H+56;const x=gx[ci],y=colY[ci];
    const z=makeNode(LIB.find(i=>i.id==='z_group'),0,0);Object.assign(z,{x,y,w,h,label:name,layer:p.layers[0].id});const zv=zoneVlanOf(list);if(zv&&!isOther)z.data.vlan=zv;p.nodes.push(z);
    list.forEach((g,i)=>{const n=hlyNode(Object.assign({},g,{role:g.role||(g.kind==='VM'?'vm':'container')}),p,x+10+(i%COLS)*CELL_W+CELL_W/2,y+46+Math.floor(i/COLS)*CELL_H+40,{guest:true});p.nodes.push(n);g._node=n;});
    colY[ci]+=h+40;};
  const order=named.map(([k,l])=>[k,l]);order.sort((a,b)=>b[1].length-a[1].length);
  for(const[k,l]of order){const ci=colY.indexOf(Math.min(...colY.slice(0,named.length>1?2:1)));placeGroup(k,l,ci,false);}
  if(other.length){const ci=named.length?2:0;placeGroup(named.length?'Other VMs and containers':'Guests',other,ci,true);}
  /* a DMZ-style frame around the groups that share one VLAN */
  const vlans=new Set(named.flatMap(([,l])=>l.map(g=>g.vlan)).filter(Boolean));
  if(named.length>1&&vlans.size===1){const v=[...vlans][0];const zs=p.nodes.filter(n=>n.kind==='container'&&named.some(([k])=>k===n.label));const bx=Math.min(...zs.map(z=>z.x))-20,by=Math.min(...zs.map(z=>z.y))-44,
      bw=Math.max(...zs.map(z=>z.x+z.w))-bx+20,bh=Math.max(...zs.map(z=>z.y+z.h))-by+20;const vn=(spec.vlans.find(x=>x.id===v)||{}).name||'';
    const f=makeNode(LIB.find(i=>i.id==='z_dmz'),0,0);Object.assign(f,{x:bx,y:by,w:bw,h:bh,label:`${vn||'Zone'} · VLAN ${v}`,layer:p.layers[0].id});f.data.vlan=v;p.nodes.unshift(f);}
  const rank=n=>n.kind==='container'?0:1;p.nodes.sort((a,b)=>rank(a)-rank(b));
  for(const l of spec.guestLinks||[])if(l._g&&host.guests.includes(l._g[0])){const a=l._g[0]._node,b=l._g[1]._node;if(a&&b)p.edges.push(Object.assign(hlyLink(p,{n:a,d:{}},{n:b,d:{}},l),{style:Object.assign(makeEdge({id:a.id},{id:b.id}).style,{end:'arrow',dash:l.dashed?'6 5':''},/^#[0-9a-f]{6}$/i.test(l.color)?{stroke:l.color}:{})}));}
  hostNode.data.link=p.id;return p;}
/* A flow is laid out left to right: columns by longest path (back edges removed), rows kept straight where they can be.
   Forward cables get their own vertical channel in the gap before the target; back edges (a loop, "available") run
   in lanes above or below the whole flow so nothing is drawn on top of anything else. */
// A flow (for example a media pipeline) laid out left to right as its own sub-page (layout notes
// just below).
function hlyFlowPage(spec,f,mainPage){const p=newPage(uniquePageName(f.name));p.parent=mainPage.id;Object.assign(p.settings,{route:'ortho',arrow:'end',flow:true});
  const t=makeNode(LIB.find(i=>i.id==='s_text_basic'),0,0);Object.assign(t,{label:f.name+(f.note?` — ${f.note}`:''),x:60,y:30,w:800,h:34,layer:p.layers[0].id});Object.assign(t.style,{fs:20,bold:true,align:'left'});p.nodes.push(t);
  const N=f.nodes,byId=new Map(N.map(n=>[n.id,n]));const E=f.edges.filter(e=>byId.has(e.from)&&byId.has(e.to)&&e.from!==e.to);
  const out=new Map(N.map(n=>[n.id,[]]));E.forEach(e=>out.get(e.from).push(e));const indeg=new Map(N.map(n=>[n.id,0]));E.forEach(e=>indeg.set(e.to,indeg.get(e.to)+1));
  /* back edges: edges into a node that is still on the DFS stack */
  const state=new Map(),back=new Set();const dfs=id=>{state.set(id,1);for(const e of out.get(id)){const s=state.get(e.to);if(s===1)back.add(e);else if(!s)dfs(e.to);}state.set(id,2);};
  N.filter(n=>!indeg.get(n.id)).forEach(n=>{if(!state.get(n.id))dfs(n.id);});N.forEach(n=>{if(!state.get(n.id))dfs(n.id);});
  const fwd=E.filter(e=>!back.has(e));const lvl=new Map(N.map(n=>[n.id,0]));for(let k=0;k<N.length;k++)for(const e of fwd)if(lvl.get(e.to)<lvl.get(e.from)+1)lvl.set(e.to,lvl.get(e.from)+1);
  const maxL=Math.max(0,...lvl.values());const row=new Map();
  for(let L=0;L<=maxL;L++){const col=N.filter(n=>lvl.get(n.id)===L);const want=n=>{const pr=fwd.filter(e=>e.to===n.id&&row.has(e.from)).map(e=>row.get(e.from));return pr.length?Math.min(...pr):0;};
    const taken=new Set();col.map((n,i)=>({n,w:want(n),i})).sort((a,b)=>a.w-b.w||a.i-b.i).forEach(({n,w})=>{let r=w,d=1;while(taken.has(r)){r=w+(d%2?Math.ceil(d/2):-Math.ceil(d/2));d++;}taken.add(r);row.set(n.id,r);});}
  const minR=Math.min(0,...row.values());if(minR<0)for(const[k,v]of row)row.set(k,v-minR);
  const nBackUp=Math.ceil([...back].length/2);const X0=140,Y0=170+nBackUp*22,CW=260,RH=190;const ids=new Map();
  N.forEach(nd=>{const n=hlyNode({name:nd.name,role:HL_ROLE_SET.has(nd.role)?nd.role:'container',notes:nd.note,ip:nd.ip,apps:nd.apps||[]},p,X0+lvl.get(nd.id)*CW,Y0+row.get(nd.id)*RH);delete n.data.show;p.nodes.push(n);ids.set(nd.id,n);});
  const ctr=n=>({x:n.x+n.w/2,y:n.y+n.h/2});const top=Math.min(...[...ids.values()].map(n=>n.y)),bot=Math.max(...[...ids.values()].map(n=>n.y+n.h));
  /* channels: every cable that changes row in the gap before column L gets its own x */
  const gapUse=new Map();const chOf=new Map();fwd.forEach(e=>{const a=ids.get(e.from),b=ids.get(e.to);if(Math.abs(ctr(a).y-ctr(b).y)<1&&lvl.get(e.to)-lvl.get(e.from)===1)return;const g=lvl.get(e.to);if(!gapUse.has(g))gapUse.set(g,[]);gapUse.get(g).push(e);});
  for(const[g,list]of gapUse){list.sort((a,b)=>ctr(ids.get(a.from)).y-ctr(ids.get(b.from)).y);const n=list.length;list.forEach((e,i)=>chOf.set(e,X0+g*CW-CW/2-46+(i-(n-1)/2)*16));}
  let up=0,down=0;
  for(const e of E){const a=ids.get(e.from),b=ids.get(e.to);let sp='e',tp='w',pts=[];
    if(back.has(e)){const above=(up<=down);const k=above?up++:down++;sp=tp=above?'n':'s';const ly=above?top-22-k*22:bot+34+k*22;const A=ctr(a),B=ctr(b);pts=[{x:A.x,y:ly},{x:B.x,y:ly}];}
    else if(chOf.has(e)){const A=ctr(a),B=ctr(b);const cx=chOf.get(e);const span=lvl.get(e.to)-lvl.get(e.from);
      if(span>1){const ly=Y0+(Math.max(row.get(e.from),row.get(e.to))+.5)*RH;const c0=X0+lvl.get(e.from)*CW+CW/2;pts=[{x:c0,y:A.y},{x:c0,y:ly},{x:cx,y:ly},{x:cx,y:B.y}];}
      else pts=[{x:cx,y:A.y},{x:cx,y:B.y}];}
    const R=makeEdge({id:a.id,port:sp},{id:b.id,port:tp},{route:'ortho'});R.layer=p.layers[0].id;R.label=e.label||'';R.style.end='arrow';R.pts=pts;p.edges.push(R);}
  return p;}
function hlyRackPage(spec,racked,mainPage){const p=newPage(uniquePageName('Racks'));p.parent=mainPage.id;const names=[...new Set([...spec.racks.map(r=>r.name),...racked.map(d=>d.rack.name)])];const RK={};let x=120;
  for(const nm of names){const def=spec.racks.find(r=>r.name===nm)||{units:Math.max(12,...racked.filter(d=>d.rack.name===nm).map(d=>(d.rack.u||1)+(d.rack.height||1)))};const it=LIB.find(i=>i.id==='z_rack');const r=makeNode(it,0,0);
    r.style.units=def.units||12;r.h=36+r.style.units*20;Object.assign(r,{x,y:120,label:nm,layer:p.layers[0].id});p.nodes.unshift(r);RK[nm]=r;x+=r.w+300;}
  const type=d=>d.role==='switch'?((+d.ports?.count||24)>24?'r_sw1u48':'r_sw1u'):d.role==='firewall'?'r_fw1u':d.role==='patch'?'r_patch1u':d.role==='power'?'r_ups2u':d.role==='nas'?'r_nas2u':(d.rack.height>=4?'r_srv4u':d.rack.height>=2?'r_srv2u':'r_srv1u');
  {for(const d of racked){const r=RK[d.rack.name];const it=LIB.find(i=>i.id===type(d));const n=makeNode(it,r.x+r.w/2,r.y+60);if(d.rack.height>0){n.style.u=Math.min(d.rack.height,30);n.h=n.style.u*20;}n.layer=p.layers[0].id;n.label=d.name;if(d.ip)n.data.ip=d.ip;if(d.model)n.data.model=d.model;p.nodes.push(n);
      const U=devU(n),units=unitsOf(r);let slot=d.rack.u?units-d.rack.u-U+1:-1;const occ=occupancy(r,p,n);const fits=s=>s>=0&&s+U<=units&&occ.slice(s,s+U).every(v=>!v);if(!fits(slot))slot=findSlot(r,U,'top',p,n);if(slot>=0)placeAt(r,n,slot);else{n.x=r.x+r.w+24;}}}
  return p;}
// The VLANs of this diagram, by id: name (from the list, else from the zone, as the list itself would call it), every name and subnet it
// goes by here, and whether a page uses it. Many are in no list yet, because the list is only filled when it is shown. Changes nothing.
const vlanText=s=>String(s||'').trim().toLowerCase(),vlanNet=s=>{const c=cidrOf(s);return c?subnetInfo(c).cidr:vlanText(s);};
function vlansHere(){const list=vlanGroup().tags;return withDoc(Object.assign({},doc,{tagGroups:[]}),()=>{syncVlans();const out=new Map(),nets=vlanZones(),get=id=>{id=String(id);if(!out.has(id))out.set(id,{id,name:'',names:new Set(),nets:new Set(),used:false});return out.get(id);};
  for(const t of vlanGroup().tags)Object.assign(get(t.id),{name:t.name||'',used:true});
  const few=x=>{const v=parseVlans(x);if(v.size<64)v.forEach(y=>{get(y).used=true;});};for(const p of doc.pages){for(const n of p.nodes)for(const q of Object.values(n.portInfo||{})){few(q.untagged);few(q.tagged);}for(const e of p.edges)few(e.data?.native);}
  for(const t of list){const h=get(t.id);h.name=t.name||h.name;if(t.subnet)h.nets.add(vlanNet(t.subnet));}
  for(const h of out.values()){if(h.name)h.names.add(vlanText(h.name));for(const z of nets[h.id]||[])h.nets.add(vlanNet(z.cidr));}
  for(const p of doc.pages)for(const z of p.nodes){if(z.kind!=='container'||!z.label)continue;const v=zoneVlans(z);if(v.size===1)get([...v][0]).names.add(vlanText(bareZone(z.label)));}return out;});}
const bareZone=s=>String(s||'').replace(/\s*\(.*\)$/,'');
// VLANs of the file that are something else in this diagram: same number, other name or other subnet. A VLAN that is used here without a
// name counts too: with the name from the file it would be renamed. vlans: {id, name, subnet} as in a spec; names and nets instead when
// they come from zones, which may be several. A zone called like its subnet (reports of this app write that) has no name of its own.
function hlyVlanClash(spec){if(doc.demo||!spec.vlans.length)return[];const here=vlansHere(),out=[];
  for(const v of spec.vlans){const h=here.get(String(v.id));if(!h||!h.used&&!h.name&&!h.nets.size)continue;const zones=!!v.names,names=(zones?v.names:v.name?[v.name]:[]).filter(n=>!cidrOf(n)),nets=zones?v.nets:v.subnet?[v.subnet]:[];
    const name=names.find(n=>zones?!h.names.has(vlanText(n)):vlanText(n)!==vlanText(h.name)),net=h.nets.size&&nets.find(n=>!h.nets.has(vlanNet(n)));if(name==null&&!net)continue;
    out.push({id:String(v.id),here:h.name,file:name||names[0]||'',nets:net?[[...h.nets][0],net]:null});}return out;}
// The question where an import goes, for every importer that has to ask. A clash presets a diagram of its own.
function whereField(clash){const T=`“${esc(doc.title||'Untitled diagram')}”`,say=c=>{const N=c.nets&&vlanText(c.here)===vlanText(c.file)?c.nets.map(n=>` (${esc(n)})`):['',''];return`VLAN ${esc(c.id)} ${c.here?`is “${esc(c.here)}”${N[0]} here`:`has no name${N[0]} here`} and ${c.file?`${c.here?'':'is '}“${esc(c.file)}”${N[1]} in the file`:`${c.here?'has ':''}no name${N[1]} in the file`}`;};
  return`<fieldset class="hly-mode"><legend>Where</legend><label class="chk"><input type="radio" name="hlyMode" value="replace"${clash.length?' checked':''}> Open as a diagram of its own (${T} is kept under Saved copies)</label><label class="chk"><input type="radio" name="hlyMode" value="add"${clash.length?'':' checked'}> Add as new pages to ${T}</label>
      ${clash.length?`<p class="muted" style="margin:4px 0 0">${clash.slice(0,3).map(say).join('. ')}${clash.length>3?`, and ${clash.length-3} more`:''}. When added, these VLANs keep the name and the subnet they have here.</p>`:''}</fieldset>`;}
// Before pages of a file are added: what this diagram calls its VLANs is written down, because a VLAN that is in no list yet would take
// its name from the new pages. Returns the ids that the file must not touch: those that clash, and those without a name.
function holdVlans(spec){const g=vlanGroup(),stay=new Set(hlyVlanClash(spec).map(c=>c.id));syncVlans();for(const id of stay)if(!tagOf(g,id))g.tags.push({id,name:'',color:'',hidden:false});g.tags.sort((a,b)=>+a.id-+b.id);for(const t of g.tags)if(!t.name)stay.add(String(t.id));return stay;}
// Add the VLANs of a file to a diagram. A VLAN the diagram already has is never renamed, and it only takes over what it lacks when it
// is the same network: anything else would write another network's gateway or name onto the user's own pages. keep: the ids
// from holdVlans().
function hlyUpsertVlans(D,spec,keep=new Set()){const save=doc;try{doc=D;const g=vlanGroup();for(const v of spec.vlans){if(keep.has(String(v.id)))continue;let t=g.tags.find(x=>String(x.id)===v.id);if(t&&(t.name||t.subnet||t.gateway)){const same=(a,b)=>!a||!b||String(a).trim().toLowerCase()===String(b).trim().toLowerCase();if(same(t.name,v.name)&&same(t.subnet,v.subnet)&&same(t.gateway,v.gateway)){for(const f of['name','subnet','gateway','note'])if(!t[f]&&v[f])t[f]=v[f];if(!t.color&&v.color&&SAFE_COLOR.test(v.color))t.color=v.color;}continue;}
    if(!t){t={id:v.id,name:'',color:'',hidden:false};g.tags.push(t);}
      if(v.name)t.name=v.name;if(v.color&&SAFE_COLOR.test(v.color))t.color=v.color;for(const f of['subnet','gateway','note'])if(v[f])t[f]=v[f];}g.tags.sort((a,b)=>+a.id-+b.id);}finally{doc=save;}}
/* builds inside a scratch document (pg() reads doc.active), restores the real one, cleans the new pages like an opened file, then adds them (one undo step) */
function hlyBuild(spec,mode){if(!spec.counts)hlyResolve(spec);const main=newPage(spec.meta.title||'Homelab');Object.assign(main.settings,{route:'ortho',arrow:'none',vlanLines:true,speedWidth:true});
  const made=new Map();const pages=[main];const saved=doc;
  try{doc={app:'patchbay',version:1,title:'',pages:[main],active:0,tagGroups:[]};
    for(const d of spec.devices){const n=hlyNode(d,main,0,0);main.nodes.push(n);made.set(d._id,n);}
    hlyMainLayout(spec,main,made);
    for(const l of spec.links){const A={d:spec.devices.find(d=>d._id===l._a),n:made.get(l._a)},B={d:spec.devices.find(d=>d._id===l._b),n:made.get(l._b)};if(A.n&&B.n)main.edges.push(hlyLink(main,A,B,l));}
    for(const d of spec.devices)if(d.guests&&d.guests.length){const gp=hlyGuestPage(spec,d,made.get(d._id),main);pages.push(gp);doc.pages.push(gp);}
    for(const f of spec.flows){const fp=hlyFlowPage(spec,f,main);pages.push(fp);doc.pages.push(fp);}
    const racked=spec.devices.filter(d=>d.rack&&d.rack.name);if(racked.length||spec.racks.length){const rp=hlyRackPage(spec,racked,main);pages.push(rp);doc.pages.push(rp);}
    for(const q of pages)routeAround(q);
  }finally{doc=saved;}
  const clean=sanitizeDoc({app:'patchbay',version:1,title:'import',pages:JSON.parse(JSON.stringify(pages)),active:0});const built=clean.doc.pages;const mainId=main.id;
  // Pages added to a diagram bring their details along, but what the diagram says about itself stays.
  // Only a diagram without shapes takes the title, author, date, domain and internet line of the file: they describe the file's network, not this one.
  const fresh=mode==='replace'||doc.demo||blankDoc(),meta=Object.assign({},mode==='replace'?{}:hlMeta());if(fresh)for(const k of['title','subtitle','author','date','domain','down','up','inet'])if(spec.meta[k]&&!meta[k])meta[k]=spec.meta[k];
  const same=x=>JSON.stringify(Object.entries(x).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>[k,String(v)]).sort()),more=(k,L)=>{const old=meta[k]||[],have=new Set(old.map(same)),add=(L||[]).filter(x=>!have.has(same(x)));if(add.length)meta[k]=[...old,...add];};
  more('forwards',spec.forwards);more('networks',spec.networks);more('callouts',spec.callouts);{const f=(spec.guestLinks||[]).filter(l=>!l._g);more('flows',f.map(l=>({from:l.from,to:l.to,label:l.label,flow:l.flow||(l.medium==='vpn'?'VPN':''),color:l.color,dashed:l.dashed||l.medium==='vpn'?'true':''})));}const cm=hlCleanDocMeta(meta);
  if(mode==='replace'){const nd=newDoc();nd.title=spec.meta.title||'My Homelab';nd.pages=built;nd.active=Math.max(0,built.findIndex(q=>q.id===mainId));hlyUpsertVlans(nd,spec);if(cm.v)nd.homelab=cm.v;
    {const keep=doc;doc=nd;try{joined(...built);}finally{doc=keep;}}if(typeof navStack!=='undefined')navStack.length=0;openDoc(nd,true);}
  else{leaveDemo();const stay=blankDoc()?undefined:holdVlans(spec);for(const q of built){q.name=uniquePageName(q.name);doc.pages.push(q);}hlyUpsertVlans(doc,spec,stay);if(cm.v)doc.homelab=cm.v;joined(...built);settleIn(built,spec.meta.title||'My Homelab');
    if(typeof navStack!=='undefined')navStack.length=0;switchPage(doc.pages.findIndex(q=>q.id===mainId));commit();}
  try{renderPages();renderLegend();}catch(_){}setTimeout(()=>fit(),40);
  return{main:doc.pages.find(q=>q.id===mainId),pages:built.length,fixed:clean.fixed};}
/* ---------- import dialog: preview, then build ---------- */
function hlyRead(text,name){const d=hlyParse(text);const f=hlyDetect(d);if(!f)throw new Error('This YAML is not a homelab inventory VisionChart knows: expected Goblinmine’s inventory.yaml (vlans + switch/opnsense/terra…) or VisionChart homelab YAML (visionchart: homelab/1, devices: […]).');
  return hlyResolve(f==='goblinmine'?hlyFromGoblinmine(d):hlyFromVisionChart(d));}
// Import dialog: a preview of what will be built (counts and warnings), then add the result as new
// pages or replace the document (the current diagram is first kept as a saved copy in this
// browser).
function openYamlImport(text,name){return openSpecImport(()=>hlyRead(text,name),name);}
// The same dialog for any reader that returns a resolved spec (hl_json.js uses it too).
function openSpecImport(read,name){let spec;try{spec=read();}catch(e){openDialog('Import homelab',`<p class="hly-err" role="alert">${esc(e.message)}</p><p class="muted">Nothing was changed.</p>`,`<button class="btn" data-x>Close</button>`,'sm');return null;}
  const C=spec.counts;const roleNames=Object.entries(C.roles).sort((a,b)=>b[1]-a[1]).map(([r,k])=>`${k} ${((HL_ROLES.find(x=>x[0]===r)||[])[1]||r).toLowerCase()}`).join(', ');
  const row=(l,v)=>v?`<tr><th>${l}</th><td>${v}</td></tr>`:'',clash=hlyVlanClash(spec);
  const d=openDialog('Import homelab',`<p style="margin:0 0 8px">Read <b>${esc(name||'pasted text')}</b> as <b>${esc(spec.source)}</b>. This is what will be built:</p>
    <table class="hly-sum">${row('Title',esc(spec.meta.title))}${row('Devices',`${C.devices} <span class="muted">(${esc(roleNames)})</span>`)}${row('VMs and containers',C.guests)}${row('Cables and links',C.links)}${row('VLANs',C.vlans)}${row('Other networks',C.networks)}
      ${row('Switch ports with settings',C.ports)}${row('Storage pools',C.pools)}${row('Port forwards',C.forwards)}${row('Flows',C.flows)}${row('Racks',C.racks)}</table>
    ${spec.warnings.length?`<details class="hly-warn"${spec.warnings.length<=4?' open':''}><summary>${spec.warnings.length} note${spec.warnings.length>1?'s':''}</summary><ul>${spec.warnings.slice(0,60).map(w=>`<li>${esc(w)}</li>`).join('')}</ul></details>`:''}
    ${doc.demo||blankDoc()&&!clash.length?'':whereField(clash)}`,
    `<button class="btn" data-x>Cancel</button><button class="btn primary" id="hlyGo">Build homelab</button>`,'');
  d.querySelector('#hlyGo').onclick=()=>{const mode=(d.querySelector('input[name="hlyMode"]:checked')||{value:'add'}).value;
    const kept=mode==='replace'?keepAside():Promise.resolve('');
    closeDialog();const r=hlyBuild(spec,mode);roomForDrawing();kept.then(n=>toast(`Built ${C.devices} devices${C.guests?`, ${C.guests} guests`:''} on ${r.pages} page${r.pages>1?'s':''}${n===''?'. Ctrl+Z undoes the whole import.':keptText(n)}`,n===''?undefined:6000));};
  return spec;}
function pickYamlFile(){const i=document.createElement('input');i.type='file';i.accept='.yaml,.yml,.txt,.json,text/yaml,application/yaml,application/json';i.onchange=async()=>{const f=i.files[0];if(!f)return;if(f.size>HLY_MAX*4){toast('That file is larger than 8 MB');return;}const t=await f.text();if(/^\s*\{/.test(t)&&/\.json$/i.test(f.name)){importText(t,f.name);return;}openYamlImport(t,f.name);};i.click();}
// .yaml / .yml files opened or dropped anywhere go to the YAML import.
const _itH0=importText;importText=async function(t,name=''){name=String(name??'');const nm=name.toLowerCase();if(/\.(ya?ml)$/.test(nm)){openYamlImport(t,name);return;}
  const s=String(t||'').trim();if(s&&!s.startsWith('{')&&!s.startsWith('<')&&!MM_HEAD.test(s)&&/^(visionchart|vlans|devices|meta)\s*:/m.test(s)){try{const d=hlyParse(s);if(hlyDetect(d)){openYamlImport(t,name||'pasted YAML');return;}}catch(_){}}
  return _itH0.call(this,t,name);};
/* ---------- export: diagram → VisionChart homelab YAML ---------- */
// Quote a YAML scalar only when needed: strings that YAML would read as booleans, null or numbers,
// or that contain YAML syntax, leading or trailing spaces, or non-printable characters, are written
// as JSON strings (valid YAML double-quoted scalars).
function hlyQ(s,flow){s=String(s);if(s==='')return'""';if(/^(true|false|yes|no|on|off|null|y|n|~)$/i.test(s)||/^[-+]?(\.?\d|\d)[\d_.:eE+-]*$/.test(s)||/^[\s\-?:,\[\]{}#&*!|>'"%@`]/.test(s)||/[:#]\s|\s#|:$|[\n\r\t\\]|\s$/.test(s)||(flow&&/[,\[\]{}:]/.test(s))||/[^\x20-\x7e -￿]/.test(s))return JSON.stringify(s);return s;}
function hlyKey(k){return/^[A-Za-z_][\w\-]*$/.test(k)?k:JSON.stringify(k);}
function hlyScalar(v,flow){return v==null?'null':typeof v==='number'||typeof v==='boolean'?String(v):hlyQ(v,flow);}
function hlyFlat(o){return o&&typeof o==='object'&&!Array.isArray(o)&&Object.values(o).every(v=>v==null||typeof v!=='object');}
// Minimal YAML emitter for the export model: block mappings and sequences, short scalar lists as
// flow sequences, flat records as one-line flow mappings when they fit; empty values are omitted.
function hlyEmit(v,ind=0){const pad=' '.repeat(ind);const out=[];
  for(const[k,x]of Object.entries(v)){if(x==null||x===''||(Array.isArray(x)&&!x.length)||(typeof x==='object'&&!Array.isArray(x)&&!Object.keys(x).length))continue;
    if(typeof x!=='object'){out.push(`${pad}${hlyKey(k)}: ${hlyScalar(x)}`);continue;}
    if(Array.isArray(x)){if(x.every(y=>y==null||typeof y!=='object')){const line=`${pad}${hlyKey(k)}: [${x.map(y=>hlyScalar(y,true)).join(', ')}]`;if(line.length<=110){out.push(line);continue;}out.push(`${pad}${hlyKey(k)}:`);x.forEach(y=>out.push(`${pad}  - ${hlyScalar(y)}`));continue;}
      out.push(`${pad}${hlyKey(k)}:`);for(const y of x){if(hlyFlat(y)){const ents=Object.entries(y).filter(([,z])=>z!=null&&z!=='');const line=`${pad}  - {${ents.map(([a,b])=>`${hlyKey(a)}: ${hlyScalar(b,true)}`).join(', ')}}`;if(line.length<=120){out.push(line);continue;}}
        const body=hlyEmit(y,ind+4);const lines=body.split('\n');if(!body){out.push(`${pad}  - {}`);continue;}out.push(`${pad}  - ${lines[0].slice(ind+4)}`);out.push(...lines.slice(1));}continue;}
    if(hlyFlat(x)){const ents=Object.entries(x).filter(([,z])=>z!=null&&z!=='');const line=`${pad}${hlyKey(k)}: {${ents.map(([a,b])=>`${hlyKey(a)}: ${hlyScalar(b,true)}`).join(', ')}}`;if(line.length<=110){out.push(line);continue;}}
    out.push(`${pad}${hlyKey(k)}:`);const body=hlyEmit(x,ind+2);if(body)out.push(body);}
  return out.join('\n');}
function hlyToYamlModel(m){const used=new Set();const idOf=new Map();const keyFor=r=>{if(!idOf.has(r.key))idOf.set(r.key,hlySlug(r.name,used));return idOf.get(r.key);};
  const dev=(r,guest)=>{const o={id:guest?undefined:keyFor(r),name:r.name,role:r.role,type:r.type&&r.type!==((HL_ROLES.find(x=>x[0]===r.role)||[])[1])?r.type:undefined,model:r.model,os:r.os,ip:r.ip,hostname:r.host,vlan:r.vlan,mac:r.mac,owner:r.owner,url:r.url,notes:r.notes,criticality:r.crit,exposure:r.expose};
    if(guest){o.kind=r.gkind||(r.role==='vm'?'VM':'CT');if(r.gid)o.gid=r.gid;if(r.group)o.group=r.group;}
    if(r.hardware.length)o.hardware=r.hardware.map(h=>({part:h.label,value:h.value,note:h.sub}));const app=a=>({name:a.name,port:a.port,category:a.cat,hostname:a.host,note:a.note,state:a.state});if(r.services.length)o.services=r.services.map(app);if(r.apps.length)o.apps=r.apps.map(app);if(r.status)o.status=r.status;if(r.uptime)o.uptime=r.uptime;if(r.res)o.resources=r.res;if(r.count)o.count=r.count;
    if(r.ssids.length)o.ssids=r.ssids;if(r.pools.length)o.pools=r.pools.map(p=>({name:p.name,layout:p.layout,used_pct:p.pct!=null&&p.pct!==''?+p.pct:undefined,used:p.used,note:p.note,vdevs:p.groups&&p.groups.length?p.groups.map(q=>({kind:q.kind,count:q.count!=null&&q.count!==''?+q.count:undefined,label:q.label,note:q.sub})):undefined,disks:p.disks&&p.disks.length?p.disks.map(q=>({name:q.name,role:q.role,used:q.used,size:q.size,free:q.free,used_pct:q.pct!=null&&q.pct!==''?+q.pct:undefined})):undefined}));
    const ifs=r.interfaces.filter(i=>i.name&&!i.parent);if(ifs.length)o.interfaces=ifs.map(i=>({name:i.name,mode:i.mode,vlan:i.vlan,vlans:i.vlans,ip:i.ip,mac:i.mac,note:i.note}));
    if(r.ports){const map=r.ports.list.filter(q=>q.label||q.untagged||q.tagged||q.speed).map(q=>({port:q.num,label:q.label,untagged:q.untagged,tagged:q.tagged,speed:q.speed}));o.ports={count:r.ports.count,sfp:r.ports.sfp||undefined,map:map.length?map:undefined};}
    if(r.rack)o.rack={name:r.rack.name,u:r.rack.u,height:r.rack.height||undefined};   // always: a UPS or NAS without one would come back 2U high
    /* canonical order (ungrouped first, then groups A–Z, then by ID): exporting the same homelab twice gives the same text */
    if(!guest&&r.guests.length)o.guests=r.guests.slice().sort((a,b)=>((a.group?1:0)-(b.group?1:0))||a.group.localeCompare(b.group)||((parseInt(a.gid,10)||1e9)-(parseInt(b.gid,10)||1e9))||a.name.localeCompare(b.name)).map(g=>dev(g,true));
    return o;};
  const devices=m.devices.map(r=>dev(r,false));
  const portOut=(r,pid,name)=>{if(r.ports&&/^p\d+$/.test(pid))return+pid.slice(1);return name||undefined;};
  const links=m.links.filter(l=>!l.guest).map(l=>({from:keyFor(l.from),from_port:portOut(l.from,l.fromPid,l.fromPort),to:keyFor(l.to),to_port:portOut(l.to,l.toPid,l.toPort),speed:l.speed,medium:l.medium,vlans:l.vlans.length?compactVlans(new Set(l.vlans)):undefined,untagged:l.native,label:l.label,bond:l.bond,flow:l.flow,color:l.flow?l.color:undefined}));
  const gl=(m.meta.flows||[]).map(f=>({from:f.from,to:f.to,label:f.label,flow:f.flow,color:f.color,dashed:f.dashed==='true'||undefined}));
  for(const l of m.links)if(l.guest&&l.from.hostKey&&l.to.hostKey)gl.push({from:l.from.name,to:l.to.name,label:l.label,flow:l.flow,color:l.color||undefined,dashed:l.dashed||undefined});links.push(...gl);
  return{visionchart:'homelab/1',title:m.meta.title,subtitle:m.meta.subtitle,author:m.meta.author,date:m.meta.date,domain:m.meta.domain,internet:{down:m.meta.down,up:m.meta.up,note:m.meta.inet},
    vlans:m.vlans.map(v=>({id:+v.id,name:v.name,subnet:v.subnet,gateway:v.gateway,color:v.color,note:v.note})),networks:m.networks,devices,links,port_forwards:m.forwards,callouts:m.meta.callouts,
    racks:m.racks.map(r=>({name:r.name,units:r.units})),flows:(m.flows||[]).map(f=>({name:f.name,note:f.note,nodes:f.nodes.map(n=>({id:n.id,name:n.name!==n.id?n.name:undefined,role:n.role,note:n.note,ip:n.ip})),edges:f.edges.map(e=>({from:e.from,to:e.to,label:e.label}))}))};}
function hlyExportText(scope){const m=hlExtract({scope});const y=hlyToYamlModel(m);
  return`# VisionChart homelab YAML — written ${todayISO()}. Import it back with File → Import homelab YAML.\n# Format notes: ids are referenced by links; ports are numbers on switches, names on interfaces.\n`+hlyEmit(y)+'\n';}
// What a YAML file has no place for, on these pages and in words. Texts that the import writes on its own pages are not counted: it writes
// them again.
function yamlLeftOut(pis){const n={note:0,text:0,draw:0,table:0,pic:0,line:0};for(const pi of pis){const p=doc.pages[pi],own=t=>/^VMs and containers on /.test(t)||t.startsWith(p.name+' \u2014 ')||/ · guests( \(\d+\))?$/.test(p.name)&&t.startsWith(p.name.replace(/ · guests( \(\d+\))?$/,'')+' · ');
    for(const o of p.nodes){if(o.kind==='container'||hlIsDevice(o))continue;if(o.kind==='table'||o.kind==='chart')n.table++;else if(o.kind==='image')n.pic++;else if(o.kind!=='shape')continue;else if(o.type==='note')n.note++;else if(o.type==='text'){if(!own(String(o.label||'')))n.text++;}else n.draw++;}
    for(const e of p.edges){const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);if(!a||!b||!hlIsDevice(a)||!hlIsDevice(b))n.line++;}}
  return[[n.note,'sticky note'],[n.text,'text'],[n.draw,'drawn shape'],[n.table,'table or chart','tables and charts'],[n.pic,'picture'],[n.line,'line that does not join two devices','lines that do not join two devices']].filter(x=>x[0]).map(([k,a,b])=>`${k} ${k===1?a:b||a+'s'}`);}
// The VisionChart file of these pages, for what the YAML file leaves out. Links to pages that are not in it go.
function pagesFile(pis){if(pis.length===doc.pages.length)return JSON.stringify(doc,null,1);const D=clone(pagesDoc(pis)),ids=new Set(D.pages.map(p=>p.id));for(const p of D.pages){if(p.parent&&!ids.has(p.parent))delete p.parent;for(const n of p.nodes)if(n.data&&n.data.link&&!ids.has(n.data.link))delete n.data.link;}return JSON.stringify(D,null,1);}
// Export dialog: whole document or this page and its sub-pages; copy or download.
function openYamlExport(){freshHidden();const level=shareLevel(),pis=repPages(),left=[];
  const[t,base,out]=withRedaction(level,()=>{const D=pagesDoc(pis,left);return[hlyExportText(repScope),slug(withDoc(D,()=>hlMeta().title)||doc.title||'homelab'),yamlLeftOut(pis)];});const lines=t.split('\n').length;
  const d=openDialog('Export homelab YAML',`${scopeBar()}${shareField('hlyRed',()=>pis)}
    <div class="hly-left"><p>${out.length?`<b>Not in this file: ${esc(out.join(', '))}.</b> `:''}YAML holds devices, ports, VLANs and links. Notes on devices are in the file. Sticky notes, notes on cables, free texts, drawings, positions and the colours of shapes are not: send the VisionChart file to keep them.</p><button class="btn" id="hlyVc">Save VisionChart file</button></div>
    <textarea class="mono hly-out" readonly spellcheck="false" aria-label="Homelab YAML">${esc(t)}</textarea>
    <p class="muted" style="margin:0">${left.length?`Left out, because these pages do not use it: ${esc(left.join(', '))}. “All pages” includes it. `:''}${lines} lines. ${STANDALONE?'':'Saving .yaml files is not available inside claude.ai; copy it, or use the downloaded VisionChart file.'}</p>`,
    `<button class="btn" id="hlyCopy">Copy</button>${STANDALONE?`<button class="btn primary" id="hlySave">Save .yaml</button>`:''}<button class="btn" data-x>Close</button>`,'lg');
  onScope(d,openYamlExport);const again=q=>{openYamlExport();const e=document.querySelector(q);if(e)e.focus();};
  d.querySelector('[data-withhidden]')?.addEventListener('change',()=>again('.dlg [data-withhidden]'));
  d.querySelector('#hlyRed').onchange=e=>{LS.set('patchbay.share',e.target.value);again('#hlyRed');};
  // As in the export dialog, the file is complete as long as nothing is to be hidden.
  d.querySelector('#hlyVc').onclick=()=>offer(base+'.visionchart.json',level==='none'?pagesFile(pis):withRedaction(level,()=>pagesFile(pis)));
  d.querySelector('#hlyCopy').onclick=async()=>{try{await navigator.clipboard.writeText(t);toast('Homelab YAML copied');}catch(_){const ta=d.querySelector('textarea');ta.select();document.execCommand('copy');toast('Homelab YAML copied');}};
  const sv=d.querySelector('#hlySave');if(sv)sv.onclick=()=>offer(base+'.yaml',new Blob([t],{type:'text/yaml'}));}
/* ---------- image route: trace it, or turn it into YAML with any AI yourself ---------- */
// Prompt text the user can give to an AI assistant of their choice together with a picture of a
// diagram. The app never sends anything anywhere; the user pastes the YAML answer back.
const HLY_PROMPT=`Read the attached homelab / network diagram image and write it as VisionChart homelab YAML.
Rules: output only YAML, no commentary. Use only what the picture shows; leave a field out rather than guess.
Keep names exactly as written. One entry per device. Links go between device ids; use switch port numbers when the picture shows them.
A box drawn inside a host (LXC, VM, Docker stack) is one of its guests; the lines inside that box are its apps, with the port or
remark on the right as port. Greyed-out, dashed or italic entries get state: stopped (or ondemand). If colours group the apps,
give each group one short category word. Small devices shown as one group ("28/28 online") become one device with count.

visionchart: homelab/1
title: My Homelab
subtitle: Dual-node Proxmox    # the line under the title, if any
author: u/someone              # optional
domain: example.com           # if hostnames show one
internet: {down: 600 Mbit/s, up: 50 Mbit/s}
vlans:
  - {id: 10, name: LAN, subnet: 10.0.10.0/24, color: "#58a6ff", note: trusted}
networks:                     # networks without a VLAN number (VPN, WAN)
  - {name: VPN, tag: WireGuard, subnet: 10.0.50.0/24}
devices:
  - id: fw
    name: OPNsense
    role: firewall            # internet|cloud|isp|router|firewall|switch|ap|hypervisor|server|nas|workstation|laptop|mobile|kvm|power|iot|camera|printer|media|vm|container|vpn|user|patch|device
    type: router/firewall     # the words on the device's label, if any
    model: Lenovo thin client
    os: OPNsense 26.7
    ip: 10.0.99.1
    hostname: opnsense.internal
    vlan: 99
    hardware: [{part: CPU, value: i3-9100T, note: 4 cores}]
    services: [{name: AdGuard Home, note: DNS for all VLANs}]
    interfaces: [{name: WAN, mode: routed, ip: 192.168.178.20}, {name: LAN, mode: trunk, vlans: "10,20,30"}]
  - id: sw
    name: MikroTik
    role: switch
    ports: {count: 8, sfp: 2, map: [{port: 3, label: ether3, untagged: 10}, {port: 6, untagged: 99, tagged: "10,30,40", speed: 2.5G}]}
  - id: pve
    name: terra
    role: hypervisor
    status: running           # running|warning|down|stopped|ondemand, when the picture shows it
    uptime: PVE 9.1 · up 19 weeks
    guests:
      - id: 100
        kind: CT              # VM|CT|Docker
        name: docker-media
        ip: 10.0.10.20
        resources: 3C / 4 GB
        apps:
          - {name: plex, port: 32400, category: media}
          - {name: minidlna, category: media, state: stopped}
      - {id: 149, kind: CT, name: Edge stack, ip: 10.0.20.49, vlan: 20, group: Edge & security, exposure: public, hostname: traefik.example.com, apps: [{name: Traefik}, {name: authentik}]}
      - {id: 133, kind: VM, name: TrueNAS SCALE, ip: 10.0.10.10, pools: [{name: Vault, layout: 7 HDD RAIDZ1, used_pct: 48}]}
  - id: das
    name: 6-bay DAS
    role: nas
    pools: [{name: Pool, used_pct: 54, used: 30T of 56T, disks: [{name: disk1, role: data, used: 4.5T, size: 11T, used_pct: 42}]}]
    services: [{name: NFS export, note: /mnt/storage}]
  - {id: lights, name: Lighting, role: iot, count: 28/28, ip: 10.0.30.50 to .77}
links:
  - {from: fw, from_port: LAN, to: sw, to_port: 1, speed: 2.5G, vlans: "10,20,30"}
  - {from: sw, from_port: 3, to: pve, speed: 10G, bond: 2}   # bond: cables in one LACP link
  - {from: ups, to: pve, medium: power}                      # wan|wifi|vpn|console|power|logical
  - {from: docker-media, to: das, flow: Backups, color: "#34d399", dashed: true}   # a coloured flow; ends may be guests
callouts:                     # free text boxes
  - {title: Hardware acceleration, text: iGPU shared with 3 containers, host: pve}
port_forwards:
  - {port: "80, 443", proto: TCP, to: Traefik, note: web}`;
// Import from a picture: the dialog is in ji_picture.js.
let openImageImport;
// Tracing page: the image at 35 % opacity on a locked layer under an empty base layer.
function hlyTracePage(url,w,h,name){leaveDemo();const p=newPage(uniquePageName('Traced · '+String(name||'image').replace(/\.[^.]+$/,'').slice(0,30)));p.layers=[{id:'Ltrace',name:'Image to trace',visible:true,locked:true},{id:'L1',name:'Base',visible:true,locked:false}];p.activeLayer='L1';
  const sc=Math.min(1,1600/Math.max(w,h));const n={id:uid(),kind:'image',type:'image',x:40,y:40,w:Math.round(w*sc),h:Math.round(h*sc),rot:0,label:'',style:{opacity:.35},data:{},layer:'Ltrace',src:url};p.nodes.push(n);
  doc.pages.push(p);settleIn([p],fileTitle(name));switchPage(doc.pages.indexOf(p));commit();renderPages();setTimeout(()=>fit(),40);toast('Image placed on a locked layer. Draw on top; the Layers tab hides or unlocks it.');}
/* menus and keys */
(function(){const fl=MENUS[0][1];MENUS[0][1]=()=>{const a=fl();const i=a.findIndex(x=>x&&x.l==='Import from text or notes…');const add=[{l:'Import homelab file (YAML, .homelab.json)…',a:pickYamlFile},{l:'Import from a picture…',a:()=>openImageImport()}];a.splice(i<0?a.length:i+1,0,...add);const j=a.findIndex(x=>x&&x.l==='Export & download…');a.splice(j<0?a.length:j+1,0,{l:'Export homelab YAML…',a:()=>openYamlExport()});return a;};})();
try{KCMDS.push({id:'importYaml',g:'File',l:'Import homelab YAML',d:[],a:()=>pickYamlFile()},{id:'exportYaml',g:'File',l:'Export homelab YAML',d:[],a:()=>openYamlExport()},{id:'importImage',g:'File',l:'Import from an image',d:[],a:()=>openImageImport()});
  ['importYaml','exportYaml','importImage'].forEach(id=>KCMD[id]=KCMDS.find(c=>c.id===id));rebuildKeys();}catch(_){}
const hlyCSS=document.createElement('style');hlyCSS.textContent=`.hly-sum{border-collapse:collapse;width:100%;font-size:13px;margin:4px 0 10px;table-layout:fixed}.hly-sum th{text-align:left;font-weight:500;color:var(--ink-2);padding:3px 10px 3px 0;white-space:nowrap;vertical-align:top;width:210px}.hly-sum td{padding:3px 0;white-space:normal;overflow-wrap:anywhere}
.hly-warn{border:1px solid var(--line);border-radius:8px;padding:6px 10px;margin:0 0 10px;font-size:12.5px}.hly-warn summary{cursor:pointer;font-weight:600}.hly-warn ul{margin:6px 0 0;padding-left:18px;max-height:180px;overflow:auto}.hly-warn li{margin:2px 0}
.hly-mode{border:0;padding:0;margin:0;display:grid;gap:8px}.hly-mode input[type=radio]{width:18px;height:18px;margin:3px 6px 3px 2px;flex:none}.hly-mode legend{font-weight:600;font-size:12.5px;margin-bottom:4px}.hly-err{color:var(--danger);font-weight:500}
.hly-out{width:100%;min-height:min(44vh,420px);font-size:12px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;resize:vertical}.hly-left{display:flex;flex-wrap:wrap;align-items:center;gap:10px;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:12.5px;line-height:1.45}.hly-left p{margin:0;flex:1 1 260px}.hly-pick{display:flex;gap:10px;align-items:center;margin-bottom:10px}
.hly-cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}.hly-card{border:1px solid var(--line);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}.hly-card h4{margin:0;font-size:13px}.hly-card p{margin:0;font-size:12.5px;line-height:1.45;color:var(--ink-2)}
.hly-paste{width:100%;min-height:140px;font-size:12px;resize:vertical}@media (max-width:700px){.hly-cols{grid-template-columns:minmax(0,1fr)}}`;document.head.appendChild(hlyCSS);
