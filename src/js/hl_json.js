/*
 * hl_json.js — import of Goblinmine homelab-diagram projects (.homelab.json, file format 1 to 3)
 *
 * homelab-diagram (github.com/Goblinmine/homelab-diagram, MIT) draws the cable-level posters many
 * homelab posts use. Its current editor saves a JSON project instead of the older inventory.yaml.
 * This module turns such a project into the same "spec" the YAML importers build (hl_yaml.js), so
 * preview, warnings, layout, sanitising and undo are shared. Written from the published JSON schema;
 * no code was taken over.
 *
 * Nodes in the file are flat and nested by `parent`: devices hold items (guests, containers, storage
 * pools) directly or inside zones and groups. Icons are names of an icon set VisionChart does not
 * ship, so the icon is chosen from the device's role instead.
 */
/* ============================== HOMELAB.JSON IMPORT ============================== */
const HJ_ROLE={isp:'isp',firewall:'firewall',router:'router',switch:'switch',ap:'ap',server:'server',hypervisor:'hypervisor',nas:'nas',workstation:'workstation',ups:'power',other:''};
const hjIs=o=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Array.isArray(o.nodes)&&(o.schemaVersion!=null||Array.isArray(o.links)||Array.isArray(o.cables))&&o.nodes.some(n=>n&&typeof n==='object'&&['device','internet','item','vlanTable'].includes(n.kind));
function hlyFromHomelabJson(d){
  d=hlyCopy(d);const W=[];const meta=obj(d.meta),dom=S_(meta.domain,253);
  const spec={meta:{title:S_(meta.title)||'My Homelab',subtitle:arr(meta.labels).map(x=>S_(x)).filter(Boolean).join(' · '),author:S_(meta.author||meta.watermark),date:S_(meta.date),domain:dom},vlans:[],networks:[],devices:[],links:[],forwards:[],flows:[],racks:[],callouts:[],warnings:W,source:'homelab-diagram project (.homelab.json)'};
  // Networks: numeric ids are VLANs, the others ("lan", "wg") become named networks. Ports refer to
  // them by id, so a port on a named network keeps the name as its label only.
  const num=v=>{const s=S_(v);return/^\d{1,4}$/.test(s)?s:'';},nets=new Map();
  for(const v of arr(d.vlans).map(obj)){const id=S_(v.id);if(!id)continue;nets.set(id,v);const r={name:S_(v.name)||id,subnet:S_(v.subnet),color:S_(v.color),note:S_(v.note)};if(num(id))spec.vlans.push(Object.assign({id},r));else spec.networks.push(Object.assign({tag:S_(v.tag)},r));}
  const nodes=arr(d.nodes).map(obj).filter(n=>n.id),byId=new Map(nodes.map(n=>[S_(n.id),n])),kids=new Map();
  for(const n of nodes){const p=S_(n.parent);if(!kids.has(p))kids.set(p,[]);kids.get(p).push(n);}
  const fqdn=n=>n.host?(S_(n.host).includes('.')?S_(n.host):`${S_(n.host)}.${dom||'example.com'}`):n.internal?`${S_(n.internal)}.internal`:'';
  const expose=n=>['public','local','internal'].includes(S_(n.exposure))?S_(n.exposure):n.host?'public':'';
  const svc=a=>arr(a).map(obj).map(s=>({name:S_(s.name),note:S_(s.note||s.sub)})).filter(s=>s.name);
  const pool=n=>{const p=obj(n.pool),used=p.usedPercent;return{name:S_(n.name)||'Pool',layout:arr(p.vdevs).map(obj).map(v=>S_(v.layout)).filter(Boolean).join(' + '),pct:used!=null?String(used):'',used:[p.free&&`${S_(p.free)} free`,p.usable&&`${S_(p.usable)} usable`].filter(Boolean).join(' · '),note:arr(n.rows).map(obj).map(r=>S_(r.name)).filter(Boolean).join(', '),
    groups:arr(p.vdevs).map(obj).map(v=>({kind:S_(v.disk).toLowerCase(),count:v.count!=null?String(v.count):'',label:[S_(v.role),S_(v.layout)].filter(Boolean).join(' · '),sub:S_(v.model)}))};};
  // Everything inside a device, however deep: storage pools attach to it, other items are its guests,
  // grouped by the zone or group they sit in.
  const inside_=(dev,out)=>{const walk=(id,group,vlan,depth)=>{if(depth>12)return;for(const n of kids.get(id)||[]){const k=S_(n.kind);if(k==='zone'||k==='group'){walk(S_(n.id),S_(n.name)||group,num(n.vlan)||vlan,depth+1);continue;}if(k!=='item')continue;
          if(n.pool){out.pools.push(pool(n));continue;}
          const t=S_(n.type).toUpperCase(),kind=/^VM/.test(t)?'VM':/DOCKER|POD|CONTAINER/.test(t)?'Docker':/CT|LXC/.test(t)?'CT':'CT';const g={id:S_(n.id),gid:S_(n.ref),kind,name:S_(n.name)||S_(n.id),role:kind==='VM'?'vm':'container',ip:hlyIpJoin(S_(obj(nets.get(num(n.vlan)||vlan)).subnet),n.ip),vlan:num(n.vlan)||vlan,group,host:fqdn(n),expose:expose(n),notes:S_(n.note||n.notes),os:S_(n.os),
            apps:svc(n.rows).concat(svc(n.apps)),services:svc(n.services),pools:[]};
          for(const c of kids.get(S_(n.id))||[]){if(c.pool)g.pools.push(pool(c));else if(S_(c.name))g.apps.push({name:S_(c.name),host:fqdn(c),note:S_(c.note)});}
          out.guests.push(g);}};walk(S_(dev.id),'','',0);};
  const portName=new Map();   // "device|port id" -> what a link should call that port
  for(const n of nodes){const k=S_(n.kind),id=S_(n.id);
    if(k==='internet'){spec.meta.down=S_(n.down);spec.meta.up=S_(n.up);spec.meta.inet=S_(n.note);spec.devices.push({id,name:S_(n.name)||'Internet',role:'internet',notes:S_(n.note)});continue;}
    if(k==='note'||k==='text'){const t=S_(n.text||n.note||n.name);if(t)spec.callouts.push({title:S_(n.name)||'Note',text:t,color:'',host:''});continue;}
    if(k!=='device'||S_(n.parent)&&byId.has(S_(n.parent))&&S_(byId.get(S_(n.parent)).kind)==='device')continue;
    const area=byId.get(S_(n.parent)),role=HJ_ROLE[S_(n.role)]||hlRoleFromText(n.type)||hlRoleFromText(n.name)||'device',ports=arr(n.ports).map(obj);
    const fields=arr(n.fields).map(obj).filter(f=>f.show&&f.name).map(f=>`${S_(f.name)}: ${S_(f.value)}`);
    const dv={id,name:S_(n.name)||id,role,type:S_(n.type),model:S_(n.model),os:S_(n.os)||S_(n.config),ip:S_(n.ip),host:fqdn(n),vlan:num(n.vlan),url:S_(n.url),notes:[S_(n.note||n.notes),...fields,area&&S_(area.kind)==='area'?S_(area.name):''].filter(Boolean).join(' · '),
      hardware:arr(n.hardware).map(obj).map(h=>({label:S_(h.label),value:S_(h.value),sub:S_(h.sub)})),services:svc(n.services),ssids:arr(n.ssids).map(obj).map(s=>({name:S_(s.name),vlan:num(s.vlan)})),guests:[],pools:[]};
    inside_(n,dv);if(dv.guests.length&&!HL_HOSTISH.has(role))dv.role=role==='device'||role==='workstation'?'server':role;
    const vl=v=>hlyVlanList(arr(v).map(x=>S_(x)));
    if((role==='switch'||role==='patch')&&ports.length){const isSfp=p=>/sfp|qsfp/i.test(S_(p.portType)+' '+S_(p.label)+' '+S_(p.id));const ord=[...ports.filter(p=>!isSfp(p)),...ports.filter(isSfp)];
      dv.ports={count:ord.length-ord.filter(isSfp).length,sfp:ord.filter(isSfp).length,map:ord.map((p,i)=>{portName.set(id+'|'+S_(p.id),String(i+1));return{port:i+1,label:S_(p.label)||S_(p.id),untagged:num(p.untagged),tagged:vl(p.tagged),speed:hlySpeed(p.speed)};})};}
    else if(ports.length)dv.interfaces=ports.map(p=>{const name=S_(p.label)&&!/^\d+$/.test(S_(p.label))?S_(p.label):S_(p.id);portName.set(id+'|'+S_(p.id),name);const tg=vl(p.tagged);return{name,mode:tg||p.trunk?'trunk':num(p.untagged)?'access':'routed',vlan:num(p.untagged),vlans:tg,speed:hlySpeed(p.speed)};});
    spec.devices.push(dv);}
  const devOf=id=>{let n=byId.get(id),k=0;while(n&&S_(n.kind)!=='device'&&S_(n.kind)!=='internet'&&k++<20)n=byId.get(S_(n.parent));return n?S_(n.id):'';};
  const MED={console:'console',tunnel:'vpn',wireless:'wifi',power:'power'};const bonds=new Map();
  for(const l of arr(d.links||d.cables).map(obj)){const a=obj(l.a),b=obj(l.b);let from=S_(a.node),to=S_(b.node);const kind=S_(l.kind)||'cable';if(!byId.has(from)||!byId.has(to)){W.push(`A ${kind} link without both ends was skipped.`);continue;}
    // A link that ends on a storage pool belongs to the device the pool is in.
    if(byId.get(from).pool)from=devOf(from);if(byId.get(to).pool)to=devOf(to);if(from===to)continue;
    const L={from,to,fromPort:portName.get(from+'|'+S_(a.port))||'',toPort:portName.get(to+'|'+S_(b.port))||'',speed:hlySpeed(l.speed),medium:MED[kind]||'',label:S_(l.label),vlans:num(l.vlan),flow:kind==='flow'?(S_(l.label)||'Flow'):'',color:'',bond:''};
    if(!L.medium&&kind==='cable'&&(S_(byId.get(from).kind)==='internet'||S_(byId.get(to).kind)==='internet'))L.medium='wan';
    if(kind==='flow'){L.medium='logical';L.dashed=true;}const net=nets.get(S_(l.vlan));if(net&&/^#[0-9a-f]{6}$/i.test(S_(net.color))&&(kind==='tunnel'||kind==='wireless'))L.color=S_(net.color);
    // Cables of one bond between the same two devices become one link that knows its cable count.
    if(l.bond){const k=[S_(l.bond),...[from,to].sort()].join('|'),first=bonds.get(k);if(first){first.bond=String(Math.min(8,(+first.bond||1)+1));continue;}bonds.set(k,L);}
    spec.links.push(L);}
  for(const n of nodes)if(S_(n.kind)==='internet'||S_(n.kind)==='firewall')for(const f of arr(n.forwards||n.portForwards).map(obj))spec.forwards.push({port:S_(f.port),proto:S_(f.proto),to:S_(f.to),note:S_(f.note)});
  // Port forwards are drawn as flows from the internet ("443/tcp"): list them as forwards too.
  for(const l of spec.links){const m=byId.has(l.from)&&S_(byId.get(l.from).kind)==='internet'&&l.flow&&l.label.match(/^(\d[\d,\s-]*)\/(tcp|udp)$/i);if(m){const t=byId.get(l.to);spec.forwards.push({port:m[1].trim(),proto:m[2].toUpperCase(),to:S_(t&&t.name)||l.to,note:''});l.flow='Port forward';}}
  if(obj(d.icons)&&Object.keys(obj(d.icons)).length)W.push('Embedded icons are not taken over; devices use VisionChart’s own icons.');
  return hlyResolve(spec);}
JSON_IMPORTERS.push({test:hjIs,run:(o,name)=>openSpecImport(()=>hlyFromHomelabJson(o),name||'homelab.json')});
