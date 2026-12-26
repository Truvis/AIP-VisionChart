/*
 * hl_model.js — the homelab model: extra device, link and document facts, their inspector fields,
 * cleaning on import, and hlExtract(), which turns a diagram into one normalised model
 *
 * The comment below lists every field and where it is stored. hlExtract() is the single source
 * for the visual report (hl_report.js) and YAML export (hl_yaml.js), and YAML import builds
 * diagrams in the same shape, so all three agree.
 */
/* ============================== HOMELAB MODEL ==============================
   The facts a homelab write-up needs beyond hostname / IP / VLAN: what a box is and which model, its hardware,
   the services and apps it runs, VM/CT guests, Wi-Fi networks, storage pools, link speeds and per-port VLANs,
   plus document-level facts (title, author, domain, internet speed, port forwards, non-VLAN networks).
   Where they live:
     node.data   devtype, model, role, gkind (VM|CT|Docker), gid, expose (public|local|internal),
                 status (up|warn|down|stopped|ondemand), uptime, res ("4C / 8 GB"), count ("28/28" for a group of devices),
                 hw[] {label,value,sub}, services[] and apps[] {name,port,cat,note,host,state}, ssids[] {name,vlan},
                 pools[] {name,layout,pct,used,note,groups[] {kind,count,label,sub},disks[] {name,role,used,size,pct}}
     edge.data   speed (100M…100G), medium (wan|wifi|vpn|console|power|logical), native (untagged VLAN), vlan (carried),
                 bond (2–8 cables in one LACP link), flow (name of a traffic flow such as "Backups", for the board report)
     portInfo    p<n>: {label, untagged, tagged, speed}
     doc.homelab {title, subtitle, author, date, domain, down, up, inet, forwards[] {port,proto,to,note},
                  networks[] {name,tag,subnet,color,note}, callouts[] {title,text,color,host},
                  flows[] {from,to,label,flow,color,dashed}: links by name between guests that sit on different pages}
     VLAN tags   {id, name, color, subnet, gateway, note}
   hlExtract() turns a diagram into one normalized model; the visual report renders it, YAML export writes it and
   YAML import builds diagrams from the same shape, so the three always agree. */
// Link speeds offered, and the line width each draws with when "line width = speed" is on.
const HL_SPEEDS=['100M','1G','2.5G','5G','10G','25G','40G','100G'];
const HL_SPEED_CANVAS={'100M':1.2,'1G':1.9,'2.5G':2.8,'5G':3.4,'10G':4.4,'25G':5.2,'40G':6,'100G':7};
// Link media (cable is the default).
const HL_MEDIA=[['','Cable'],['wan','WAN / uplink'],['wifi','Wi-Fi'],['vpn','VPN / over the internet'],['console','Console (KVM, serial)'],['power','Power (UPS, PDU)'],['logical','Logical (not a cable)']];
// Guest kinds: VM, LXC container, Docker container.
const HL_GKIND=[['','Not a guest'],['VM','VM'],['CT','Container (LXC)'],['Docker','Docker container']];
// How a service is exposed: public through a reverse proxy, LAN / VPN only, or internal.
const HL_EXPOSE=[['','Not set'],['public','Public, via reverse proxy'],['local','LAN / VPN only'],['internal','Internal (no web UI)']];
// Running state of a device, guest or app, for the board report.
const HL_STATUS=[['','Not set'],['up','Running'],['warn','Needs attention'],['down','Down'],['stopped','Stopped'],['ondemand','On demand']];
const HL_STATUS_SET=new Set(HL_STATUS.map(s=>s[0]).filter(Boolean));
// Any wording ("running", "online", "disabled"…) -> one of the states above, or ''.
function hlStatus(v){v=String(v??'').trim().toLowerCase().replace(/[\s_-]+/g,'');if(!v)return'';if(HL_STATUS_SET.has(v))return v;if(/^(running|online|ok|healthy|active|started|true|yes)$/.test(v))return'up';if(/^(stopped|disabled|off|exited|paused|inactive|false|no)$/.test(v))return'stopped';if(/^(offline|failed|error|unreachable|critical)$/.test(v))return'down';if(/^(degraded|warning|unhealthy|watch)$/.test(v))return'warn';if(/^(manual|idle|sometimes)$/.test(v))return'ondemand';return'';}
// Device roles used by the report's layout and icons; "Auto" derives the role from the icon.
const HL_ROLES=[['','Auto (from the icon)'],['internet','Internet'],['cloud','Cloud service'],['isp','ISP router / modem'],['router','Router'],['firewall','Firewall'],['switch','Switch'],['ap','Access point'],
  ['hypervisor','Hypervisor host'],['server','Server'],['nas','NAS / storage'],['workstation','Workstation'],['laptop','Laptop'],['mobile','Phone / tablet'],['kvm','IP-KVM'],['power','UPS / power'],
  ['iot','IoT / smart home'],['camera','Camera / NVR'],['printer','Printer'],['media','Media / TV'],['vm','Virtual machine'],['container','Container'],['vpn','VPN'],['user','Person / remote'],['patch','Patch panel'],['device','Other device']];
const HL_ROLE_SET=new Set(HL_ROLES.map(r=>r[0]).filter(Boolean));
// Repeating lists on a device (hardware, services, apps, Wi-Fi networks, storage pools):
// title, item noun, and columns [key, heading, placeholder].
const HL_LISTS={hw:{t:'Hardware',one:'part',cols:[['label','Part','CPU'],['value','Model','Ryzen 9'],['sub','Note','12 cores']]},
  services:{t:'Services',one:'service',cols:[['name','Service','Pi-hole'],['port','Port','53'],['cat','Category','network'],['note','Note','all VLANs'],['host','Hostname',''],['state','State','running']]},
  apps:{t:'Apps inside',one:'app',cols:[['name','App','Sonarr'],['port','Port','8989'],['cat','Category','media'],['note','Note',''],['host','Hostname','tv.lan'],['state','State','running']]},
  ssids:{t:'Wi-Fi networks',one:'SSID',cols:[['name','SSID','Home'],['vlan','VLAN','10']]},
  pools:{t:'Storage pools',one:'pool',cols:[['name','Pool','Vault'],['layout','Layout','RAIDZ1'],['pct','Used %','48'],['used','Usage','44 TB free']]}};
const HL_POOL_GROUP=['kind','count','label','sub'],HL_POOL_DISK=['name','role','used','size','pct','free'];
const hlPct=v=>{const p=parseFloat(String(v).replace(',','.'));return Number.isFinite(p)?String(Math.max(0,Math.min(100,Math.round(p*10)/10))):'';};
// Cleaned text: control characters removed, length capped.
const hlStr=(v,n=300)=>v==null||typeof v==='object'?'':String(v).slice(0,n*4).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').slice(0,n);
function hlCleanList(a,k){const L=HL_LISTS[k];if(!L)return[];return(Array.isArray(a)?a:[]).filter(x=>x&&typeof x==='object'&&!Array.isArray(x)).slice(0,200).map(x=>{const o={};
    for(const[c]of L.cols){if(x[c]!=null&&x[c]!=='')o[c]=hlStr(x[c],c==='note'||c==='sub'||c==='used'?300:160);}
    if(k==='pools'&&o.pct!=null){const p=parseFloat(o.pct);if(Number.isFinite(p))o.pct=String(Math.max(0,Math.min(100,Math.round(p*10)/10)));else delete o.pct;}
    if(k==='pools'&&Array.isArray(x.groups)){const g=x.groups.filter(q=>q&&typeof q==='object').slice(0,20).map(q=>{const r={};for(const f of HL_POOL_GROUP)if(q[f]!=null&&q[f]!=='')r[f]=hlStr(q[f],160);
        if(r.count!=null){const c=parseInt(r.count,10);if(Number.isFinite(c))r.count=String(Math.max(0,Math.min(64,c)));else delete r.count;}if(r.kind&&!/^(hdd|ssd|nvme|disk)$/i.test(r.kind))r.kind='disk';return r;}).filter(r=>Object.keys(r).length);if(g.length)o.groups=g;}
    if(k==='pools'&&Array.isArray(x.disks)){const g=x.disks.filter(q=>q&&typeof q==='object').slice(0,60).map(q=>{const r={};for(const f of HL_POOL_DISK)if(q[f]!=null&&q[f]!=='')r[f]=hlStr(q[f],80);if(r.pct!=null){r.pct=hlPct(r.pct);if(!r.pct)delete r.pct;}return r;}).filter(r=>Object.keys(r).length);if(g.length)o.disks=g;}
    if((k==='apps'||k==='services')&&o.state!=null){o.state=hlStatus(o.state);if(!o.state)delete o.state;}
    return o;}).filter(o=>Object.keys(o).length);}
/* cleaning: runs inside the import / paste sanitiser so a file can never put odd types or markup into these fields */
/* an empty value (what the inspector writes when a field is cleared) is kept as it is and never counts as a repair */
function hlCleanNodeData(n){let fixed=0;const d=n.data;if(!d||typeof d!=='object')return 0;
  for(const k of Object.keys(HL_LISTS))if(d[k]!=null){const a=d[k];if(!Array.isArray(a)||a.some(x=>!x||typeof x!=='object'||Array.isArray(x)))fixed++;d[k]=hlCleanList(a,k);if(!d[k].length)delete d[k];}
  for(const k of['devtype','model','uptime','res','count'])if(d[k]!=null){d[k]=hlStr(d[k],k==='count'?24:160);if(!d[k])delete d[k];}
  const en=(k,ok)=>{if(d[k]==null||d[k]==='')return;if(!ok(d[k])){delete d[k];fixed++;}};
  en('gid',v=>{const s=hlStr(v,24).replace(/[\u0000-\u001f\u007f]/g,'').trim();if(s){d.gid=s;return true;}return false;});
  en('gkind',v=>['VM','CT','Docker'].includes(v));en('expose',v=>['public','local','internal'].includes(v));en('role',v=>HL_ROLE_SET.has(v));en('status',v=>HL_STATUS_SET.has(v));en('crit',v=>['low','medium','high','critical'].includes(v));
  return fixed;}
function hlCleanEdgeData(e){let fixed=0;const d=e.data;if(!d||typeof d!=='object')return 0;
  const en=(k,ok)=>{if(d[k]==null||d[k]==='')return;if(!ok(d[k])){delete d[k];fixed++;}};
  en('speed',v=>HL_SPEEDS.includes(String(v)));en('medium',v=>HL_MEDIA.some(m=>m[0]&&m[0]===v));
  en('native',v=>{const s=String(v).trim();if(/^\d{1,4}$/.test(s)){d.native=s;return true;}return false;});en('bond',v=>{const s=String(v).trim();if(/^[2-8]$/.test(s)){d.bond=s;return true;}return false;});if(d.flow!=null){d.flow=hlStr(d.flow,40);if(!d.flow)delete d.flow;}
  return fixed;}
function hlCleanDocMeta(h){let fixed=0;if(!h||typeof h!=='object'||Array.isArray(h))return{v:undefined,fixed:1};const o={};
  for(const k of['title','subtitle','author','date','down','up','inet'])if(h[k]!=null&&h[k]!=='')o[k]=hlStr(h[k],200);
  if(h.domain!=null&&h.domain!==''){const s=hlStr(h.domain,253).trim().toLowerCase();if(/^[a-z0-9.\-]{1,253}$/.test(s))o.domain=s;else fixed++;}
  const rows=(a,cols,n=300)=>(Array.isArray(a)?a:[]).filter(x=>x&&typeof x==='object'&&!Array.isArray(x)).slice(0,n).map(x=>{const r={};for(const c of cols)if(x[c]!=null&&x[c]!=='')r[c]=hlStr(x[c],200);return r;}).filter(r=>Object.keys(r).length);
  if(h.forwards!=null){o.forwards=rows(h.forwards,['port','proto','to','note']);if(!o.forwards.length)delete o.forwards;}
  if(h.networks!=null){o.networks=rows(h.networks,['name','tag','subnet','color','note']);o.networks.forEach(r=>{if(r.color&&!SAFE_COLOR.test(r.color)){delete r.color;fixed++;}});if(!o.networks.length)delete o.networks;}
  for(const[k,cols]of[['callouts',['title','text','color','host']],['flows',['from','to','label','flow','color','dashed']]])if(h[k]!=null){o[k]=rows(h[k],cols);o[k].forEach(r=>{if(r.color&&!SAFE_COLOR.test(r.color)){delete r.color;fixed++;}if(r.dashed!=null)r.dashed=/^(true|yes|1)$/i.test(r.dashed)?'true':'';});if(!o[k].length)delete o[k];}
  return{v:Object.keys(o).length?o:undefined,fixed};}
// Clean the homelab fields too whenever the sanitiser cleans items.
const _ciH0=cleanItems;cleanItems=function(nodes){const keep=new Map();
  (Array.isArray(nodes)?nodes:[]).forEach(n=>{if(n&&typeof n==='object'&&n.portInfo&&typeof n.portInfo==='object'&&!Array.isArray(n.portInfo))keep.set(n,n.portInfo);});
  const r=_ciH0.apply(this,arguments);let fixed=0;
  for(const n of r.nodes){const pi=keep.get(n);
    if(pi&&n.portInfo)for(const k of Object.keys(n.portInfo)){const v=pi[k];if(!v||typeof v!=='object')continue;
      for(const f of['untagged','tagged','speed']){if(v[f]==null||v[f]==='')continue;let s=String(v[f]).trim().slice(0,20480);if(f==='tagged'&&s.length>120)s=compactVlans(parseVlans(s));
        if(f==='speed'?HL_SPEEDS.includes(s):f==='untagged'?/^\d{1,4}$/.test(s):/^[\d\s,;\-]*$/.test(s))n.portInfo[k][f]=s;else fixed++;}}
    fixed+=hlCleanNodeData(n);}
  for(const e of r.edges)fixed+=hlCleanEdgeData(e);r.fixed+=fixed;return r;};
const _sdH0=sanitizeDoc;sanitizeDoc=function(d){const r=_sdH0.apply(this,arguments);try{const D=r.doc;if(D&&typeof D==='object'&&Array.isArray(D.pages)){
    if(D.homelab!=null){const c=hlCleanDocMeta(D.homelab);if(c.v)D.homelab=c.v;else delete D.homelab;r.fixed+=c.fixed;}
    for(const g of(Array.isArray(D.tagGroups)?D.tagGroups:[]))for(const t of(Array.isArray(g.tags)?g.tags:[]))for(const f of['subnet','gateway','note'])if(t[f]!=null){t[f]=hlStr(t[f],200);if(!t[f])delete t[f];}}}catch(_){}return r;};
/* ---------- roles: what a box is, from its explicit role, its icon or its type text ---------- */
// Library icon -> role, and the reverse (role -> icon used when YAML import creates a device).
const HL_ROLE_BY_LIB={i_net_globe:'internet',i_net_cloud:'cloud',i_cloud_saas:'cloud',i_cloud_cdn:'cloud',i_net_modem:'isp',i_homelab_homerouter:'isp',i_net_router:'router',i_net_sdwan:'router',i_cloud_igw:'router',
  i_net_firewall:'firewall',i_net_ngfw:'firewall',i_net_switch:'switch',i_net_coreswitch:'switch',i_net_ap:'ap',i_homelab_mesh:'ap',i_compute_server:'server',i_homelab_minipc:'server',i_homelab_sbc:'server',
  i_compute_hypervisor:'hypervisor',i_homelab_hypervisor:'hypervisor',i_homelab_containers:'server',i_data_nas:'nas',i_homelab_nas:'nas',i_data_san:'nas',i_compute_desktop:'workstation',i_homelab_gamepc:'workstation',
  i_compute_thinclient:'workstation',i_compute_laptop:'laptop',i_compute_phone:'mobile',i_compute_tablet:'mobile',i_homelab_kvm:'kvm',i_homelab_ups:'power',i_homelab_pdu:'power',i_homelab_solar:'power',
  i_compute_iot:'iot',i_homelab_sensor:'iot',i_homelab_smartplug:'iot',i_homelab_smarthub:'iot',i_compute_camera:'camera',i_homelab_nvr:'camera',i_compute_printer:'printer',i_homelab_printer3d:'printer',
  i_compute_ipphone:'mobile',i_homelab_tv:'media',i_homelab_media:'media',i_compute_vm:'vm',i_cloud_container:'container',i_net_vpn:'vpn',i_homelab_vpn:'vpn',i_ident_user:'user',i_net_patch:'patch'};
const HL_LIB_BY_ROLE={internet:'i_net_globe',cloud:'i_net_cloud',isp:'i_homelab_homerouter',router:'i_net_router',firewall:'i_net_firewall',switch:'i_net_switch',ap:'i_net_ap',server:'i_compute_server',
  hypervisor:'i_homelab_hypervisor',nas:'i_homelab_nas',workstation:'i_compute_desktop',laptop:'i_compute_laptop',mobile:'i_compute_phone',kvm:'i_homelab_kvm',power:'i_homelab_ups',iot:'i_homelab_smarthub',
  camera:'i_compute_camera',printer:'i_compute_printer',media:'i_homelab_media',vm:'i_compute_vm',container:'i_cloud_container',vpn:'i_net_vpn',user:'i_compute_laptop',patch:'i_net_patch',device:'i_compute_server'};
// Guess a role from free text (a device type, label or kind name) with keyword patterns.
function hlRoleFromText(t){t=String(t||'').toLowerCase();if(!t)return'';
  const R=[[/\b(isp|modem|ont|docsis|fritz!?box|cable modem|dsl|gpon|starlink)\b/,'isp'],[/firewall|opnsense|pfsense|utm|fortigate|sophos|\bngfw\b/,'firewall'],[/router|gateway|edgerouter|udm\b|dream machine/,'router'],
    [/switch/,'switch'],[/access point|\bap\b|wi-?fi|wireless|mesh|\bu[67] /,'ap'],[/hypervisor|proxmox|\bpve\b|esxi|xcp|hyper-v|unraid|truenas scale/,'hypervisor'],[/\bnas\b|truenas|synology|qnap|storage/,'nas'],
    [/server|\bhost\b|mini ?pc|nuc|raspberry|\bsbc\b|\bpi\b/,'server'],[/workstation|desktop|gaming|\bpc\b/,'workstation'],[/laptop|notebook|macbook/,'laptop'],[/phone|mobile|tablet|ipad/,'mobile'],[/\bkvm\b|ip-kvm|pikvm|jetkvm/,'kvm'],
    [/\bups\b|\bpdu\b|power/,'power'],[/iot|zigbee|thread|z-wave|matter|coordinator|sensor|smart|home assistant|hub/,'iot'],[/camera|\bnvr\b|cctv/,'camera'],[/printer/,'printer'],[/\btv\b|media|plex|jellyfin|streamer/,'media'],
    [/\bvm\b|virtual machine/,'vm'],[/container|\blxc\b|\bct\b|docker|pod\b/,'container'],[/vpn|wireguard|tailscale|zerotier|openvpn/,'vpn'],[/internet|\bwan\b/,'internet'],[/cloud|saas|backblaze|cloudflare|s3\b/,'cloud'],[/patch/,'patch']];
  for(const[re,r]of R)if(re.test(t))return r;return'';}
const HL_RACK_ROLE={srv1u:'server',srv2u:'server',srv4u:'server',sw1u:'switch',sw1u48:'switch',fw1u:'firewall',patch1u:'patch',patch2u48:'patch',pdu1u:'power',ups2u:'power',nas2u:'nas'};
const HL_ISO_ROLE={server:'server',rack:'device',firewall:'firewall',switch:'switch',router:'router',db:'server',nas:'nas',desktop:'workstation',cloud:'cloud',user:'user'};
// A node's role: explicit role, then guest kind, then its icon, panel role, rack device or block
// type, then a guess from its type text, label or kind name; 'device' when nothing fits.
function hlRole(n){const d=n.data||{};if(d.role&&HL_ROLE_SET.has(d.role))return d.role;
  if(d.gkind==='VM')return'vm';if(d.gkind==='CT'||d.gkind==='Docker')return'container';
  if(n.kind==='icon'){const it=iconItem(n.type,n.style?.badge);const r=it&&HL_ROLE_BY_LIB[it.id];if(r)return r;}
  if(n.kind==='shape'&&n.type==='portpanel'){const r=(n.style||{}).role;return r==='switch'?'switch':r==='jack'?'patch':'patch';}
  if(n.kind==='rackdev')return HL_RACK_ROLE[n.type]||hlRoleFromText(n.label)||'device';
  if(n.kind==='iso')return HL_ISO_ROLE[n.type]||'device';
  return hlRoleFromText(d.devtype)||hlRoleFromText(n.label)||hlRoleFromText(kindName(n))||'device';}
// Roles that can host guests (VMs and containers).
const HL_HOSTISH=new Set(['hypervisor','server','nas']);
const hlIsGuestRole=r=>r==='vm'||r==='container';
/* ---------- canvas: optional line width = link speed, and VLANs from switch-port settings ---------- */
// Optional: draw each link with a width from its speed (page setting speedWidth). A copy is drawn: the ways of the cables may be worked out
// in the middle of it, and they go by the width in the document.
const _emH0=edgeMarkup;edgeMarkup=function(e,p){const P=p||pg();const sp=e&&e.data&&e.data.speed;
  if(sp&&P&&P.settings&&P.settings.speedWidth&&HL_SPEED_CANVAS[sp])return _emH0.call(this,Object.assign({},e,{style:Object.assign({},e.style,{sw:HL_SPEED_CANVAS[sp]})}),...[].slice.call(arguments,1));return _emH0.apply(this,arguments);};
// VLANs set on a port (portInfo), a numbered one or that of an interface: untagged plus tagged.
function hlPortVlans(n,port){if(!n||!port||!/^(p\d+|if:.+)$/.test(port))return null;const pi=n.portInfo&&n.portInfo[port];if(!pi)return null;const s=new Set();
  parseVlans(pi.untagged).forEach(v=>s.add(v));const tg=parseVlans(pi.tagged||'');tg.forEach(v=>s.add(v));if(!s.size)return null;return{set:s,trunk:tg.size>0,native:pi.untagged||''};}
// What is set on the port itself beats the device and its zone, and any interface but the one that belongs to this port: that one counts
// first when it has a VLAN (portSays() in wp_ports.js). A patch panel without settings is only
// wire: nothing is known about it.
const _eiH0=endInfo;endInfo=function(n,iface,p,port){const v=hlPortVlans(n,port),q=v&&iface&&portOf(n,port);if(v&&!(q&&portIface(n,q)===iface&&ifCarries(iface).size))return{set:v.set,trunk:v.trunk,src:'port',mode:v.trunk?'trunk':'access',native:v.trunk&&v.native?vid(v.native):''};return n&&!iface&&isPassThrough(n)?null:_eiH0(n,iface,p,port);};
/* ---------- inspector ---------- */
// Lists somebody has opened or closed by hand; any other one is open when it holds something.
const hlListOpen={};
// Collapsible editor for one repeating list (add, edit and remove rows).
function hlListEditor(n,k){const L=HL_LISTS[k],rows=Array.isArray(n.data&&n.data[k])?n.data[k]:[];
  const per=L.cols.length>2?2:L.cols.length;
  return`<details class="hlList" data-hlk="${k}"${hlListOpen[k]??rows.length>0?' open':''}><summary>${L.t} <span class="hlCount">${rows.length||''}</span></summary>
    <div class="hlRows${per<L.cols.length?' two':''}" style="--hlc:${per};--hlr:${Math.ceil(L.cols.length/per)}">${rows.map((r,i)=>`<div class="hlRow">${L.cols.map(([c,lab,ph])=>`<input type="text" data-hl="${k}" data-i="${i}" data-c="${c}" value="${esc(r[c]??'')}" ${ph?eg(ph):`placeholder="${esc(lab)}"`} aria-label="${esc(L.t+' '+(i+1)+' '+lab)}"${c==='pct'||c==='vlan'?' inputmode="numeric"':''}>`).join('')}<button class="ibtn" data-hldel="${k}" data-i="${i}" title="Remove" aria-label="Remove ${esc(L.one)} ${i+1}">×</button></div>`).join('')}</div>
    <button class="btn sm" data-hladd="${k}">Add ${L.one}</button></details>`;}
// Inspector "Homelab" section for a device: role, type shown on report cards, model, guest kind
// and VM / CT id, exposure, then the repeating lists that make sense for its role (others can be
// added with a button).
function hlNodeSection(ns){const n=ns[0];const role=hlRole(n);const host=HL_HOSTISH.has(role)||role==='firewall'||role==='router';
  const lists=['hw','services','apps','ssids','pools'].filter(k=>(n.data&&Array.isArray(n.data[k])&&n.data[k].length)||(k==='hw'&&(host||role==='switch'||role==='workstation'))||(k==='services'&&host)||(k==='apps'&&(hlIsGuestRole(role)||n.data?.gkind))||(k==='ssids'&&role==='ap')||(k==='pools'&&(role==='nas'||hlIsGuestRole(role)||role==='hypervisor')));
  const more=['hw','services','apps','ssids','pools'].filter(k=>!lists.includes(k));
  return`<div class="sec" id="hlSec"><h4>Homelab</h4>
    <div class="row"><span class="lbl">Role</span>${sel_('n','data.role',ns,HL_ROLES.map(([v,l])=>[v,v?l:`Auto: ${(HL_ROLES.find(r=>r[0]===hlRole(Object.assign({},n,{data:Object.assign({},n.data,{role:''})})))||['','Other'])[1]}`]))}</div><div class="row"><span class="lbl">Type on cards</span>${inp('n','data.devtype',ns,'text',eg(kindName(n)))}</div>
    <div class="row"><span class="lbl">Model</span>${inp('n','data.model',ns,'text',eg('MikroTik CRS310'))}</div>
    <div class="row2"><div class="fld"><span>Guest</span>${sel_('n','data.gkind',ns,HL_GKIND)}</div><div class="fld"><span>VM / CT ID</span>${inp('n','data.gid',ns,'text','class="mono" '+eg('149'))}</div></div>
    <div class="row2"><div class="fld"><span>Exposure</span>${sel_('n','data.expose',ns,HL_EXPOSE)}</div><div class="fld"><span>Status</span>${sel_('n','data.status',ns,HL_STATUS)}</div></div>
    <div class="row2"><div class="fld"><span>CPU / RAM</span>${inp('n','data.res',ns,'text',eg('4C / 8 GB'))}</div><div class="fld"><span>Uptime / note</span>${inp('n','data.uptime',ns,'text',eg('up 19 weeks'))}</div></div>
    <div class="row"><span class="lbl">Count (for a group)</span>${inp('n','data.count',ns,'text',eg('28/28 online'))}</div>
    ${lists.map(k=>hlListEditor(n,k)).join('')}
    ${more.length?`<div class="hlMore"><span class="muted">Add:</span>${more.map(k=>`<button class="btn sm" data-hladd="${k}">${HL_LISTS[k].t}</button>`).join('')}</div>`:''}</div>`;}
// Adds the Homelab section to the device Data tab, and speed and medium to the connector Data tab. What is seldom needed for a
// cable stands under More: the untagged VLAN, picking VLANs from the list, its layer, and other names for the ports it is on.
function hlCableMore(es){const one=es.length===1?es[0]:null,p=pg(),known=one?['s','t'].filter(k=>{const n=one[k].id&&nodeById(one[k].id,p);return n&&(portOf(n,one[k].port)||n.ifaces&&n.ifaces.length);}):['s','t'];
  const at=k=>{const n=one&&nodeById(one[k].id,p),key=k==='s'?'sport':'tport',drawn=one?shownData(one,p)[key]:'';return`<div class="fld"><span>${n?'Text at '+esc((n.label||kindName(n)).replace(/\s+/g,' ')):k==='s'?'Text at the start':'Text at the end'}</span>${inp('e','data.'+key,es,'text','class="mono" '+(drawn&&!one.data?.[key]?`placeholder="${esc(drawn)} (from the port)"`:eg(k==='s'?'Gi1/0/1':'eth0')))}</div>`;};
  return`<div class="sec" id="hlCable"><h4>More</h4><div class="fld"><span>Untagged (native) VLAN</span>${inp('e','data.native',es,'text','class="mono" inputmode="numeric" '+eg('99'))}</div>
    <div class="fld"><span>VLANs from the list</span>${tagSelectHTML(vlanGroup(),'props')}</div>${known.map(at).join('')}
    <div class="row"><span class="lbl">Layer</span>${sel_('e','layer',es,p.layers.map(l=>[l.id,l.name]))}</div></div>`;}
const _rpH0=renderProps;renderProps=function(){_rpH0.apply(this,arguments);const body=$('#propBody');if(!body)return;const ns=selNodes(),es=selEdges();
  try{
    if(ns.length===1&&propTab.node==='data'&&isAsset(ns[0])&&!body.querySelector('#hlSec'))body.insertAdjacentHTML('beforeend',hlNodeSection(ns));
    if(!ns.length&&es.length&&propTab.edge==='data'&&!body.querySelector('#hlLink')){const h=`<div class="sec" id="hlLink"><h4>Link</h4><div class="row2"><div class="fld"><span>Speed</span>${sel_('e','data.speed',es,[['','Not set'],...HL_SPEEDS.map(s=>[s,s])])}</div><div class="fld"><span>Medium</span>${sel_('e','data.medium',es,HL_MEDIA)}</div></div>
        ${es.length>1?`<div class="fld"><span>VLANs on these links</span>${inp('e','data.vlan',es,'text','class="mono" '+eg('10,20,30-39'))}</div>`:''}
        <div class="row2"><div class="fld"><span>Bonded cables (LACP)</span>${sel_('e','data.bond',es,[['','Single cable'],...[2,3,4,5,6,7,8].map(k=>[String(k),k+' cables'])])}</div><div class="fld"><span>Traffic flow</span>${inp('e','data.flow',es,'text',eg('Backups'))}</div></div></div>`;body.insertAdjacentHTML('beforeend',h+hlCableMore(es));}
    if(!ns.length&&!es.length&&propTab.page==='page'){const d=[...body.querySelectorAll('.sec')].find(s=>s.querySelector('h4')?.textContent==='Display');if(d&&!d.querySelector('[data-k="settings.speedWidth"]'))d.querySelector('label.chk')?.insertAdjacentHTML('afterend',chk('p','settings.speedWidth',[pg()],'Line width shows link speed')+chk('p','settings.flow',[pg()],'Explains a flow (not a list of devices)'));}
    if(ns.length===1&&propTab.node==='data'&&portLayout(ns[0])&&!body.querySelector('#hlPortBtn')){const ps=body.querySelector('#portSec')||[...body.querySelectorAll('.sec')].find(s=>/^Ports|Interface ports/.test(s.querySelector('h4')?.textContent||''));
      if(ps)ps.insertAdjacentHTML('beforeend',`<button class="btn" id="hlPortBtn" style="margin-top:6px">Port VLANs and speeds…</button>`);}
  }catch(err){console.warn(err);}};
$('#propBody').addEventListener('change',e=>{const t=e.target.closest('[data-hl]');if(!t)return;const n=selNodes()[0];if(!n||!editable(n))return;const k=t.dataset.hl,i=+t.dataset.i,c=t.dataset.c;
  n.data=n.data||{};const a=Array.isArray(n.data[k])?n.data[k]:(n.data[k]=[]);if(!a[i]||typeof a[i]!=='object')a[i]={};const v=t.value.trim().slice(0,300);if(v)a[i][c]=v;else delete a[i][c];commit();requestRender();});
$('#propBody').addEventListener('click',e=>{let b=e.target.closest('[data-hladd]');const n=selNodes()[0];if(b&&n&&editable(n)){e.stopPropagation();const k=b.dataset.hladd;n.data=n.data||{};if(!Array.isArray(n.data[k]))n.data[k]=[];n.data[k].push({});hlListOpen[k]=true;commit();renderProps();
    setTimeout(()=>{const ins=$('#propBody').querySelectorAll(`[data-hl="${k}"]`);ins[ins.length-HL_LISTS[k].cols.length]?.focus();},0);return;}
  b=e.target.closest('[data-hldel]');if(b&&n&&editable(n)){e.stopPropagation();const k=b.dataset.hldel;if(Array.isArray(n.data?.[k])){n.data[k].splice(+b.dataset.i,1);if(!n.data[k].length)delete n.data[k];commit();renderProps();requestRender();}return;}
  if(e.target.closest('#hlPortBtn')){const n1=selNodes()[0];if(n1)openPortVlans(n1);}});
// Remember which list editors somebody opened or closed. The event "toggle" comes for lists the panel opens as well, so the
// click on the heading is what counts (Enter and Space make one, too).
$('#propBody').addEventListener('click',e=>{const s=e.target.closest('summary'),d=s&&s.parentElement;if(d&&d.dataset.hlk)hlListOpen[d.dataset.hlk]=!d.open;});
/* per-port VLANs and speeds for switches / patch panels: a tall bar = untagged, short bars = tagged in the visual report */
// Per-port VLANs and speeds for a switch or patch panel: one row per port with untagged VLAN,
// tagged VLANs and speed.
function openPortVlans(n){const p=pg();const L=portLayout(n);if(!L)return;const rows=L.ports.map(q=>{const pi=(n.portInfo&&n.portInfo[q.id])||{};const es=edgesAt(n,q.id,p);
    const to=es.map(e=>{const o=e.s.id===n.id?e.t:e.s;const m=o.id&&nodeById(o.id,p);return m?(m.label||kindName(m)):'';}).filter(Boolean).join(', ');return{q,pi,to};});
  const sp=[['','—'],...HL_SPEEDS.map(s=>[s,s])];
  const d=openDialog(`Port VLANs and speeds · ${n.label||kindName(n)}`,`<p class="muted" style="margin:0 0 8px">Untagged = the access VLAN (one); tagged = VLANs carried as a trunk. Cables on a port take its VLANs unless the cable sets its own.</p>
    <div class="pvwrap"><table class="pvt"><thead><tr><th>Port</th><th>Label</th><th>Untagged</th><th>Tagged</th><th>Speed</th><th>Connected to</th></tr></thead><tbody>${rows.map(({q,pi,to})=>`<tr data-pv="${q.id}"><td class="mono">${esc(portShort(n,q.id))}</td>
      <td><input type="text" data-f="label" value="${esc(pi.label||'')}" placeholder="${esc(q.name)}" aria-label="Label for ${esc(q.name)}"></td>
      <td><input type="text" class="mono" data-f="untagged" value="${esc(pi.untagged||'')}" placeholder="—" inputmode="numeric" aria-label="Untagged VLAN on ${esc(q.name)}"></td>
      <td><input type="text" class="mono" data-f="tagged" value="${esc(pi.tagged||'')}" placeholder="—" aria-label="Tagged VLANs on ${esc(q.name)}"></td>
      <td><select data-f="speed" aria-label="Speed of ${esc(q.name)}">${sp.map(([v,l])=>`<option value="${v}"${(pi.speed||'')===v?' selected':''}>${l}</option>`).join('')}</select></td><td class="muted">${esc(to)||'—'}</td></tr>`).join('')}</tbody></table></div>`,
    `<span class="muted" id="pvMsg" style="margin-right:auto"></span><button class="btn" data-x>Cancel</button><button class="btn primary" id="pvOk">Save</button>`,'lg');
  d.querySelector('#pvOk').onclick=()=>{const bad=[];const out={};d.querySelectorAll('tr[data-pv]').forEach(tr=>{const id=tr.dataset.pv;const g=f=>tr.querySelector(`[data-f="${f}"]`).value.trim();const o={};
      const lab=g('label'),u=g('untagged'),t=g('tagged'),s=g('speed');if(lab)o.label=lab.slice(0,80);if(u){if(/^\d{1,4}$/.test(u))o.untagged=u;else bad.push(id);}if(t){if(/^[\d\s,;\-]+$/.test(t))o.tagged=t;else bad.push(id);}if(s)o.speed=s;if(Object.keys(o).length)out[id]=o;});
    if(bad.length){d.querySelector('#pvMsg').textContent=`Check VLAN numbers on ${bad.map(id=>portShort(n,id)).join(', ')}`;return;}
    n.portInfo=out;if(!Object.keys(out).length)delete n.portInfo;commit();closeDialog();requestRender();renderProps();toast('Port settings saved');};}
/* The untagged VLAN on a cable is one VLAN number (1–4094). Anything else is refused as it is typed and the field goes back to
   what it held, so a value can never be shown in the inspector and then dropped when the file is opened again. */
(function(){const B=document.getElementById('propBody');if(!B)return;const ok=v=>v===''||(/^\d{1,4}$/.test(v)&&+v>=1&&+v<=4094);const isN=el=>el&&el.dataset&&el.dataset.k==='data.native'&&el.dataset.s==='e';
  let held=null;B.addEventListener('focusin',e=>{if(isN(e.target)){e.target.dataset.orig=e.target.value;held=new Map(selEdges().map(x=>[x.id,x.data&&Object.prototype.hasOwnProperty.call(x.data,'native')?{v:x.data.native}:null]));}},true);
  B.addEventListener('input',e=>{const el=e.target;if(!isN(el))return;if(ok(el.value.trim())){el.removeAttribute('aria-invalid');return;}e.stopPropagation();el.setAttribute('aria-invalid','true');},true);
  B.addEventListener('change',e=>{const el=e.target;if(!isN(el))return;if(ok(el.value.trim())){el.removeAttribute('aria-invalid');return;}e.stopPropagation();el.removeAttribute('aria-invalid');if(held){el.value=el.dataset.orig??'';for(const x of selEdges()){if(!held.has(x.id))continue;const h=held.get(x.id);x.data=x.data||{};if(h)x.data.native=h.v;else delete x.data.native;}}else el.value=String(selEdges()[0]?.data?.native??'');requestRender();toast('The untagged VLAN is one VLAN number, 1–4094');},true);})();
/* Text style fields that end up inside the drawing (a zone's tag, chart values, port prefixes, legend text) are stored without
   < > " ' and ` (the file loader removes them). The inspector removes them as you type, so what you see is what is saved. */
(function(){const B=document.getElementById('propBody');if(!B)return;const FREE=new Set(['style.tag','style.values','style.pfx','style.sfpPfx','style.legend']);let told=false;
  const fix=e=>{const el=e.target;if(!el||!el.dataset||!(FREE.has(el.dataset.k)||el.dataset.pp==='pfx'||el.dataset.pp==='sfpPfx')||typeof el.value!=='string')return;const v=el.value.replace(/[<>"'`]/g,'');if(v!==el.value){const p=el.selectionStart;el.value=v;try{el.setSelectionRange(Math.max(0,p-1),Math.max(0,p-1));}catch(_){}if(!told){told=true;toast('This field can’t contain < > " \' or `');}}};
  B.addEventListener('input',fix,true);B.addEventListener('change',fix,true);})();
/* ---------- document-level homelab details ---------- */
// Document-level homelab facts (doc.homelab), or an empty object.
function hlMeta(){return doc.homelab&&typeof doc.homelab==='object'?doc.homelab:{};}
// Merge a patch into doc.homelab, dropping empty values.
function hlSetMeta(patch){const m=Object.assign({},hlMeta(),patch);for(const k of Object.keys(m))if(m[k]==null||m[k]===''||(Array.isArray(m[k])&&!m[k].length))delete m[k];if(Object.keys(m).length)doc.homelab=m;else delete doc.homelab;}
// Dialog for the document-level facts: title, author (also used as the report watermark), date,
// your domain (so the report can redact it), internet speeds and a note, port forwards, and
// networks that are not VLANs (VPN, WAN…).
function openHomelabDetails(onDone){const m=hlMeta();const F=(k,l,ph,cls='')=>`<div class="fld"><span>${l}</span><input type="text" data-hm="${k}" value="${esc(m[k]||'')}" ${eg(ph)}${cls?` class="${cls}"`:''}></div>`;
  const tbl=(k,cols)=>`<table class="pvt hmt" data-hmt="${k}"><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>${(m[k]||[]).map((r,i)=>`<tr>${cols.map(([c,l,ph])=>`<td><input type="text" data-c="${c}" value="${esc(r[c]||'')}" ${eg(ph)} aria-label="${esc(l)} ${i+1}"></td>`).join('')}<td><button class="ibtn" data-hmdel title="Remove row" aria-label="Remove row ${i+1}">×</button></td></tr>`).join('')}</tbody></table><button class="btn sm" data-hmadd="${k}">Add row</button>`;
  const FW=[['port','Port','80, 443'],['proto','Protocol','TCP'],['to','Goes to','Traefik'],['note','What for','every public site']],NW=[['name','Name','VPN'],['tag','Tag','WireGuard'],['subnet','Subnet','10.0.50.0/24'],['color','Colour','#39c5cf'],['note','Note','split tunnel']];
  const d=openDialog('Homelab details',`<p class="muted" style="margin:0 0 10px">Shown on the visual report and written to homelab YAML. Everything else comes from the shapes on your pages.</p>
    <div class="row2">${F('title','Title',doc.title||'My Homelab')}${F('author','Author / watermark','u/yourname')}</div>
    <div class="row">${F('subtitle','Subtitle','Dual-node Proxmox · 56 TB storage · local AI')}</div>
    <div class="row2">${F('date','Date',new Date().toLocaleDateString(undefined,{month:'long',year:'numeric'}))}${F('domain','Your domain (for redaction)','example.com','mono')}</div>
    <h4 class="hmh">Internet</h4><div class="row2">${F('down','Download','600 Mbit/s')}${F('up','Upload','50 Mbit/s')}</div><div class="row">${F('inet','Note','semi-static public IPv4')}</div>
    <h4 class="hmh">Open to the internet (port forwards)</h4>${tbl('forwards',FW)}
    <h4 class="hmh">Networks that are not VLANs (VPN, WAN…)</h4>${tbl('networks',NW)}`,`<button class="btn primary" data-x>Done</button>`,'lg');
  const save=()=>{const patch={};d.querySelectorAll('[data-hm]').forEach(i=>patch[i.dataset.hm]=i.value.trim());
    d.querySelectorAll('[data-hmt]').forEach(t=>{patch[t.dataset.hmt]=[...t.querySelectorAll('tbody tr')].map(tr=>{const o={};tr.querySelectorAll('[data-c]').forEach(i=>{const v=i.value.trim();if(v)o[i.dataset.c]=v;});return o;}).filter(o=>Object.keys(o).length);});
    const c=hlCleanDocMeta(Object.assign({},hlMeta(),patch));if(c.v)doc.homelab=c.v;else delete doc.homelab;commit();};
  d.addEventListener('change',save);
  d.addEventListener('click',e=>{const a=e.target.closest('[data-hmadd]');if(a){const k=a.dataset.hmadd;const cols=k==='forwards'?FW:NW;const tb=d.querySelector(`[data-hmt="${k}"] tbody`);const i=tb.children.length;
      tb.insertAdjacentHTML('beforeend',`<tr>${cols.map(([c,l,ph])=>`<td><input type="text" data-c="${c}" ${eg(ph)} aria-label="${esc(l)} ${i+1}"></td>`).join('')}<td><button class="ibtn" data-hmdel title="Remove row" aria-label="Remove row ${i+1}">×</button></td></tr>`);tb.lastElementChild.querySelector('input').focus();return;}
    const x=e.target.closest('[data-hmdel]');if(x){x.closest('tr').remove();save();}});
  return d;}
/* ---------- extraction: diagram → one normalized homelab model ---------- */
const hlTrim=s=>String(s??'').trim();
// The port or interface name at a connector end, for link records.
function hlPortName(n,port,e,end){if(!port||port==='auto'||/^[nesw]$/.test(port)){const iid=end==='s'?e.data?.sif:e.data?.tif;const i=iid&&ifById(n,iid);if(i&&i.name)return i.name;return hlTrim(end==='s'?e.data?.sport:e.data?.tport);}if(/^p\d+$/.test(port))return portName(n,port)||port;
  if(port.startsWith('if:')){const i=ifById(n,port.slice(3));return i?(i.name||''):'';}return'';}
function hlZoneOf(n,p){const c=center(n);let best=null;for(const z of p.nodes){if(z.kind!=='container'||z===n||isRack(z))continue;const b=nodeBox(z);if(c.x>=b.x&&c.x<=b.x+b.w&&c.y>=b.y&&c.y<=b.y+b.h){if(!best||b.w*b.h<best.w*best.h)best=Object.assign({z},b);}}return best?best.z:null;}
function hlZones(n,p){const c=center(n);return p.nodes.filter(z=>z.kind==='container'&&!isRack(z)&&(()=>{const b=nodeBox(z);return c.x>=b.x&&c.x<=b.x+b.w&&c.y>=b.y&&c.y<=b.y+b.h;})()).sort((a,b)=>nodeBox(b).w*nodeBox(b).h-nodeBox(a).w*nodeBox(a).h);}
const HL_SKIP_SHAPES=new Set(['text','note','step','callout','arrowR','chevron','star','plus']);
// Whether a node is a device for the model: not containers, tables, charts, decorative shapes,
// plain shapes without any network data, images without an IP or role, or rack blanks, cable
// managers and shelves.
function hlIsDevice(n){if(n.kind==='container'||n.kind==='table'||n.kind==='chart')return false;if(n.kind==='shape'&&(HL_SKIP_SHAPES.has(n.type)||(n.type!=='portpanel'&&!n.data?.ip&&!n.data?.host&&!n.data?.role&&!n.data?.model)))return false;
  if(n.kind==='image'&&!n.data?.ip&&!n.data?.role)return false;if(n.kind==='rackdev'&&/^(blank|cable|shelf)/.test(n.type))return false;return true;}
// The subnets that zones give each VLAN: number -> [{ cidr, gateway }].
function vlanZones(){const by={};for(const p of doc.pages)for(const z of p.nodes){if(z.kind!=='container')continue;const v=zoneVlan(z),zn=v&&zoneNet(z);if(zn)(by[v]=by[v]||[]).push({cidr:zn.cidr,gateway:z.data?.gateway||''});}return by;}
// VLAN records from the VLAN tag group, with subnet and gateway filled from zones when the tag has none. The gateway comes from a zone
// with the same subnet only: another site may use the same VLAN number for another network.
function hlVlanInfo(){try{syncVlans();}catch(_){}const g=vlanGroup();const out=[];const by=vlanZones();
  for(const t of(g?g.tags:[])){if(!/^\d{1,4}$/.test(String(t.id)))continue;const own=cidrOf(t.subnet),z=(by[t.id]||[]).find(z=>!t.subnet||own&&z.cidr===subnetInfo(own).cidr)||{};out.push({id:String(t.id),name:t.name||'',subnet:t.subnet||z.cidr||'',gateway:t.gateway||z.gateway||'',color:t.color||vlanColor(t.id),note:t.note||''});}
  return out.sort((a,b)=>+a.id-+b.id);}
// The document with these pages only, and of the facts that belong to the whole document (VLANs, tags, other networks, port forwards,
// flows and texts of the homelab details) only what these pages use. left: what stays behind, in words, for the dialog to say so.
function pagesDoc(pis,left=[]){if(pis.length===doc.pages.length)return doc;
  const pages=pis.map(i=>doc.pages[i]),D=Object.assign({},doc,{pages,active:Math.max(0,pis.indexOf(doc.active))}),items=pages.flatMap(p=>[...p.nodes,...p.edges]);
  D.tagGroups=TG().map(g=>Object.assign({},g,{tags:g.kind==='vlan'?[]:g.tags.filter(t=>items.some(o=>(o.tags||[]).includes(t.id)))}));
  // VLANs: what the pages name, with the settings of the document. Ports, Wi-Fi names and the untagged VLAN of a cable count as well.
  const used=new Set(),few=x=>{const v=parseVlans(x);if(v.size<64)v.forEach(y=>used.add(String(y)));},zones=withDoc(D,()=>{syncVlans();vlanGroup().tags.forEach(t=>used.add(String(t.id)));return vlanZones();});
  for(const o of items){for(const q of Object.values(o.portInfo||{})){few(q.untagged);few(q.tagged);}for(const q of Array.isArray(o.data?.ssids)?o.data.ssids:[])few(q&&q.vlan);few(o.data?.native);}
  const G=vlanGroup();D.tagGroups.find(g=>g.kind==='vlan').tags=G.tags.filter(t=>used.has(String(t.id))).map(t=>Object.assign({},t,{color:vlanColor(t.id)})).map(t=>{const own=cidrOf(t.subnet),z=zones[t.id];
    // The number belongs to another site here: its zones know the subnet, the document has that of the other one. A gateway outside the
    // subnet comes from another site, too.
    if(own&&z&&!z.some(q=>q.cidr===subnetInfo(own).cidr)){delete t.subnet;delete t.gateway;delete t.note;}else if(own&&ipv4(t.gateway)&&!inNet(ipv4(t.gateway),own))delete t.gateway;return t;});   // a colour without a choice depends on its place in the full list
  const gone=G.tags.filter(t=>!used.has(String(t.id))).map(t=>t.id);if(gone.length)left.push(`VLAN ${gone.join(', ')}`);
  const m=hlMeta();if(!Object.keys(m).length)return D;
  const text=JSON.stringify(items.map(o=>[o.label,o.data,o.ifaces,o.portInfo,o.cells,o.style&&o.style.tag])).toLowerCase(),says=x=>{const q=JSON.stringify(String(x||'').trim().toLowerCase()).slice(1,-1);return q.length>1&&new RegExp('(^|[^\\w])'+vrReEsc(q)+'(?![\\w])').test(text);};
  const ips=pages.flatMap(p=>p.nodes.flatMap(n=>addrsOf(n).ok)).filter(x=>!x.ip.g).map(x=>x.ip),M=Object.assign({},m);
  const pick=(k,f,one,many)=>{if(!Array.isArray(m[k]))return;M[k]=m[k].filter(f);const n=m[k].length-M[k].length;if(n)left.push(n===1?one:`${n} ${many}`);};
  // Title, internet line and free texts describe one homelab. They go along unless the page it is named after stays behind. Author and date
  // are those of the document.
  const like=p=>p.name===m.title||p.name.replace(/ \(\d+\)$/,'')===m.title,mine=!m.title||pages.some(like)||!doc.pages.some(like);
  // "VPN" may be written on any page, so a name alone does not connect a network with another homelab.
  pick('networks',q=>{const net=cidrOf(q.subnet);return mine&&(says(q.name)||says(q.tag))||says(q.subnet)||!!net&&ips.some(ip=>inNet(ip,net));},'one other network','other networks');
  pick('forwards',q=>says(q.to),'one port forward','port forwards');pick('flows',q=>says(q.from)&&says(q.to),'one flow','flows');
  pick('callouts',q=>q.host?says(q.host):mine,'one text box','text boxes');
  if(!mine){for(const k of['subtitle','down','up','inet'])delete M[k];M.title=pg().name;if(!says(m.domain))delete M.domain;}
  for(const k of Object.keys(M))if(Array.isArray(M[k])&&!M[k].length)delete M[k];D.homelab=M;return D;}
// One normalised device record: identity, role, network fields, the homelab lists, interfaces, ports
// and zone.
function hlNodeRecord(n,p){const d=n.data||{};const role=hlRole(n);const rec={key:n.id,name:hlTrim(n.label).split('\n')[0]||kindName(n),role,type:hlTrim(d.devtype)||'',model:hlTrim(d.model),os:hlTrim(d.os),ip:hlTrim(d.ip),host:hlTrim(d.host),vlan:hlTrim(d.vlan),mac:hlTrim(d.mac),
    owner:hlTrim(d.owner),url:hlTrim(d.url),notes:hlTrim(d.notes),crit:hlTrim(d.crit),expose:d.expose||'',gkind:d.gkind||'',gid:hlTrim(d.gid),status:d.status||'',uptime:hlTrim(d.uptime),res:hlTrim(d.res),count:hlTrim(d.count),
    hardware:clone(Array.isArray(d.hw)?d.hw:[]),services:clone(Array.isArray(d.services)?d.services:[]),apps:clone(Array.isArray(d.apps)?d.apps:[]),ssids:clone(Array.isArray(d.ssids)?d.ssids:[]),pools:clone(Array.isArray(d.pools)?d.pools:[]),
    interfaces:(Array.isArray(n.ifaces)?n.ifaces:[]).map(i=>({name:i.name||'',mode:i.mode||'',vlan:i.vlan||'',vlans:i.vlans||'',ip:i.ip||'',mac:i.mac||'',note:i.note||'',parent:i.parent?((n.ifaces.find(x=>x.id===i.parent)||{}).name||''):''})),
    ports:null,guests:[],rack:null,page:p.name,pageId:p.id,nodeId:n.id,icon:{kind:n.kind,type:n.type,src:n.src||'',color:n.style?.color||''},group:'',groupVlan:''};
  if(!rec.type)rec.type=(HL_ROLES.find(r=>r[0]===role)||[])[1]||kindName(n);
  const L=portLayout(n);if(L&&L.cfg.mode!=='if'){rec.ports={count:L.cfg.ports||L.ports.length,sfp:L.cfg.sfp||0,list:L.ports.map(q=>{let pi=(n.portInfo&&n.portInfo[q.id])||{};if(portClash(n,q)){const i=portSays(n,q).iface,t=isTrunkIf(i);pi=Object.assign({},pi,{untagged:i.vlan||'',tagged:t?compactVlans(new Set([...ifCarries(i)].filter(v=>v!==vid(i.vlan)))):''});}return{id:q.id,num:q.num,name:portShort(n,q.id),label:pi.label||'',untagged:pi.untagged||'',tagged:pi.tagged||'',speed:pi.speed||'',sfp:!!q.sfp,to:[]};})};}
  if(n.kind==='rackdev'&&typeof rackOf==='function'){const r=rackOf(n,p);if(r)rec.rack={name:hlTrim(r.label)||'Rack',u:uLabel(r,n),height:devU(n)};}
  return rec;}
// Diagram -> homelab model { meta, vlans, networks, devices (hosts with their guests), links,
// forwards, racks, flows, pages }. Scope: the whole document, or the current page and its
// sub-pages with what they use (pagesDoc). Devices on a drill-down page opened from a host become that host's guests; the same
// device drawn on several pages is one record; pages marked as flows are kept as small pictures.
function hlExtract(opt={}){if(opt.scope==='page'){const D=pagesDoc(repPages('page'));if(D!==doc)return withDoc(D,()=>hlExtract());}const scopePages=doc.pages.slice();
  const meta=Object.assign({title:doc.title||'',subtitle:'',author:'',date:'',domain:'',down:'',up:'',inet:''},hlMeta());if(!meta.title||meta.title==='Untitled diagram')meta.title=pg()&&!/^Page \d+$/.test(pg().name)?pg().name:'My Homelab';
  /* which pages hold a host's guests: a drill-down page opened from a hypervisor / server / NAS */
  const hostOfPage=new Map();for(const p of scopePages)for(const n of p.nodes){const lk=n.data&&n.data.link;if(!lk||!hlIsDevice(n))continue;const q=doc.pages.find(x=>x.id===lk);if(q&&scopePages.includes(q)&&HL_HOSTISH.has(hlRole(n)))hostOfPage.set(q.id,{n,p});}
  const recs=[],byNode=new Map(),seen=new Map();
  const isFlow=p=>!!(p.settings&&p.settings.flow);
  for(const p of scopePages){if(isFlow(p))continue;const hp=hostOfPage.get(p.id);for(const n of p.nodes){if(!hlIsDevice(n))continue;const r=hlNodeRecord(n,p);
      const zs=hlZones(n,p);if(zs.length){const inner=zs[zs.length-1];r.group=hlTrim(inner.label).split('\n')[0];const vz=zs.find(z=>zoneVlan(z));r.groupVlan=vz?zoneVlan(vz):'';if(!r.vlan&&r.groupVlan)r.vlan=r.groupVlan;}
      r.hostKey=hp&&!['switch','firewall','router','isp','internet','cloud'].includes(r.role)?hp.n.id:'';
      if(!r.hostKey&&(hlIsGuestRole(r.role)||r.gkind)){const host=p.nodes.find(m=>m!==n&&hlIsDevice(m)&&HL_HOSTISH.has(hlRole(m))&&zs.some(z=>{const c=center(m),b=nodeBox(z);return c.x>=b.x&&c.x<=b.x+b.w&&c.y>=b.y&&c.y<=b.y+b.h;}));if(host)r.hostKey=host.id;}
      /* the same box drawn on two pages is one device */
      const dk=(r.name.toLowerCase()+'|'+(r.ip||'')).trim();const prev=!r.hostKey&&r.name&&seen.get(dk);
      if(prev){byNode.set(n.id,prev);for(const k of Object.keys(r))if((prev[k]===''||prev[k]==null||(Array.isArray(prev[k])&&!prev[k].length))&&r[k]&&!(Array.isArray(r[k])&&!r[k].length))prev[k]=r[k];continue;}
      if(!r.hostKey&&r.name)seen.set(dk,r);recs.push(r);byNode.set(n.id,r);}}
  const byKey=new Map(recs.map(r=>[r.key,r]));
  for(const r of recs)if(r.hostKey){const h=byKey.get(r.hostKey)||byNode.get(r.hostKey);if(h&&h!==r)h.guests.push(r);else r.hostKey='';}
  const devices=recs.filter(r=>!r.hostKey);
  /* links */
  const links=[];const seenL=new Set();
  for(const p of scopePages)if(!isFlow(p))for(const e of p.edges){const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);if(!a||!b)continue;const A=byNode.get(a.id),B=byNode.get(b.id);if(!A||!B||A===B)continue;
    const k=edgeNet(e,p);const L={from:A,to:B,fromPort:hlPortName(a,e.s.port,e,'s'),toPort:hlPortName(b,e.t.port,e,'t'),fromPid:e.s.port||'',toPid:e.t.port||'',speed:e.data?.speed||'',medium:e.data?.medium||(e.style?.dash&&!A.hostKey&&!B.hostKey?'logical':''),
      vlans:k.vlans&&k.vlans.size<4094?[...k.vlans].sort((x,y)=>+x-+y):[],trunk:!!k.trunk,native:e.data?.native||'',bond:e.data?.bond||'',flow:hlTrim(e.data?.flow),color:/^#[0-9a-f]{6}$/i.test(e.style?.stroke||'')?e.style.stroke:'',dashed:!!e.style?.dash,label:hlTrim(e.label),guest:!!(A.hostKey||B.hostKey),page:p.name};
    const sig=[A.key,L.fromPort,B.key,L.toPort,p.id,e.id].join('|');if(seenL.has(sig))continue;seenL.add(sig);links.push(L);
    for(const[X,pid,Y]of[[A,L.fromPid,B],[B,L.toPid,A]]){if(X.ports&&/^p\d+$/.test(pid)){const q=X.ports.list.find(z=>z.id===pid);if(q){q.to.push(Y.name);if(!q.speed&&L.speed)q.speed=L.speed;if(!q.untagged&&!q.tagged&&L.vlans.length){if(L.trunk){q.tagged=compactVlans(new Set(L.vlans.filter(v=>v!==L.native)));if(L.native)q.untagged=L.native;}else q.untagged=L.vlans[0];}}}}}
  const vlans=hlVlanInfo();const used=new Map();const bump=v=>{if(v)used.set(String(v),(used.get(String(v))||0)+1);};
  for(const r of recs){parseVlans(r.vlan).forEach(bump);}for(const v of vlans)v.count=used.get(v.id)||0;
  const racks=[];for(const p of scopePages)for(const r of p.nodes)if(typeof isRack==='function'&&isRack(r))racks.push({name:hlTrim(r.label)||'Rack',units:unitsOf(r),page:p.name,devices:devicesIn(r,p).map(n=>({name:hlTrim(n.label)||kindName(n),u:uLabel(r,n),height:devU(n),type:n.type})).sort((a,b)=>b.u-a.u)});
  /* flows (a media pipeline, a request path): kept as small node/edge lists, drawn as pictures on the poster */
  const flows=scopePages.filter(isFlow).map(p=>{const used=new Set();const ids=new Map();const nodes=[];for(const n of p.nodes){if(!hlIsDevice(n))continue;const name=hlTrim(n.label).split('\n')[0]||kindName(n);const id=hlySlugSafe(name,used);ids.set(n.id,id);
      const d=n.data||{};nodes.push({id,name,role:hlRole(n),note:hlTrim(d.notes)||hlTrim(n.label).split('\n').slice(1).join(' · '),ip:hlTrim(d.ip)});}
    const edges=p.edges.filter(e=>ids.has(e.s.id)&&ids.has(e.t.id)).map(e=>({from:ids.get(e.s.id),to:ids.get(e.t.id),label:hlTrim(e.label)}));
    const t=p.nodes.find(n=>n.kind==='shape'&&n.type==='text'&&String(n.label||'').startsWith(p.name+' — '));return{name:p.name,note:t?hlTrim(t.label.slice(p.name.length+3)):'',nodes,edges,pageId:p.id};});
  // The subnets drawn as zones: a VLAN may have another one at every site, and a subnet needs no VLAN.
  const zones=[];for(const p of scopePages)if(!isFlow(p))for(const z of p.nodes){const zn=zoneNet(z);if(zn)zones.push({name:hlTrim(z.label).split('\n')[0],vlan:[...zoneVlans(z)].join(', '),subnet:zn.cidr,gateway:hlTrim(z.data?.gateway)});}
  return{meta,vlans,zones,networks:clone(meta.networks||[]),devices,links,forwards:clone(meta.forwards||[]),racks,flows,pages:scopePages.map(p=>p.name),pageIds:scopePages.map(p=>p.id)};}
// Unique slug for a device name (used as YAML keys).
function hlySlugSafe(name,used){const b=String(name||'node').toLowerCase().normalize('NFKD').replace(/[^\w]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40)||'node';let s=b,i=2;while(used.has(s))s=b+'-'+i++;used.add(s);return s;}
/* menus */
(function(){const i=MENUS.findIndex(m=>m[0]==='Reports');if(i<0)return;const f=MENUS[i][1];MENUS[i][1]=()=>{const a=f();const j=a.findIndex(x=>x&&x.l&&/^Report builder/.test(x.l));a.splice(j+1,0,{l:'Homelab details…',a:()=>openHomelabDetails()});return a;};})();
try{KCMDS.push({id:'homelabDetails',g:'Reports',l:'Homelab details',d:[],a:()=>openHomelabDetails()});KCMD.homelabDetails=KCMDS[KCMDS.length-1];rebuildKeys();}catch(_){}
const hlmCSS=document.createElement('style');hlmCSS.textContent=`#hlSec details.hlList{border:1px solid var(--line);border-radius:8px;padding:4px 8px;margin:6px 0}#hlSec details.hlList summary{cursor:pointer;font-weight:600;font-size:12.5px;padding:3px 0}
#hlSec .hlCount{color:var(--ink-3);font-weight:500;margin-left:4px}#hlSec .hlRows{display:grid;gap:4px;margin:4px 0 6px}#hlSec .hlRow{display:grid;grid-template-columns:repeat(var(--hlc),minmax(0,1fr)) 26px;gap:4px;align-items:center}
#hlSec .two .hlRow{border-bottom:1px solid var(--line);padding-bottom:6px}#hlSec .two .hlRow button{grid-column:-2/-1;grid-row:1/span var(--hlr);align-self:start}#hlSec .hlRow input{min-width:0;width:100%;height:28px;font-size:12px}#hlSec .hlMore{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:6px}#hlSec .hlMore .btn,#hlSec .btn.sm{height:26px;font-size:12px;padding:0 8px}
.pvwrap{max-height:min(60vh,520px);overflow:auto;border:1px solid var(--line);border-radius:8px}.pvt{border-collapse:collapse;width:100%;font-size:12.5px}.pvt th{position:sticky;top:0;background:var(--panel-2);text-align:left;font-weight:600;padding:6px;border-bottom:1px solid var(--line);z-index:1}
.pvt td{padding:3px 6px;border-bottom:1px solid var(--line)}.pvt input,.pvt select{width:100%;min-width:56px;height:28px;font-size:12px}.hmh{margin:14px 0 6px;font-size:12.5px}.hmt{margin-bottom:6px}.hmt td:last-child{width:32px}
@media (max-width:600px){.pvt th:nth-child(6),.pvt td:nth-child(6){display:none}}`;document.head.appendChild(hlmCSS);
