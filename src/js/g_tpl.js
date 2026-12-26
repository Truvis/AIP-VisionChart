/*
 * g_tpl.js — templates, exports (SVG, PNG, JSON, CSV, Mermaid, Markdown), reports, and
 * "import from text"
 *
 * Exports are produced entirely in the page: SVG from the same markup the canvas uses, PNG by
 * drawing that SVG onto a canvas, and the text formats from the document model. Files are handed
 * to the user with a Blob URL and <a download> when the app runs standalone, or through the host's
 * download capability when it runs inside a host page that provides one. Nothing is uploaded.
 */
/* ============================== TEMPLATES ============================== */
// Template builder. TB(name, settings) returns a fresh page plus three helpers:
//   add(libId, cx, cy, label, opts)  place a library item centred on (cx, cy); opts can override
//                                    w / h, style, data, an exact box [x, y, w, h], and an id
//                                    for later reference through ref
//   link(a, b, opts)                 connect two nodes (ports, route, waypoints, label, preset
//                                    name from EDGE_PRESETS, style and data overrides)
// Containers are inserted before the first non-container so zones always sit behind shapes.
// A missing library id throws, which makes a renamed item fail loudly instead of silently.
function TB(name,settings={}){const p=newPage(name);Object.assign(p.settings,settings);const ref={};
  const add=(libId,cx,cy,label,o={})=>{const it=LIB.find(i=>i.id===libId);if(!it)throw new Error('missing '+libId);const n=makeNode(it,cx,cy);n.layer='L1';if(label!=null)n.label=label;
    if(o.w){n.x+= (n.w-o.w)/2;n.w=o.w;}if(o.h){n.y+=(n.h-o.h)/2;n.h=o.h;}if(o.style)Object.assign(n.style,o.style);if(o.data)n.data=Object.assign({},o.data);if(o.box){n.x=o.box[0];n.y=o.box[1];n.w=o.box[2];n.h=o.box[3];}
    n.x=Math.round(n.x);n.y=Math.round(n.y);if(n.kind==='container'){const i=p.nodes.findIndex(m=>m.kind!=='container');p.nodes.splice(i<0?p.nodes.length:i,0,n);}else p.nodes.push(n);if(o.id)ref[o.id]=n;return n;};
  const link=(a,b,o={})=>{const e={id:uid(),s:{id:a.id,port:o.sp||'auto'},t:{id:b.id,port:o.tp||'auto'},route:o.route||p.settings.route,pts:o.pts||[],label:o.label||'',
    style:Object.assign({stroke:'auto',sw:1.75,dash:'',start:'none',end:p.settings.arrow==='auto'?'arrow':p.settings.arrow,flow:false,fs:11,text:'auto'},o.preset?clone(EDGE_PRESETS.find(x=>x[0]===o.preset)[1]):{},o.style||{}),data:o.data||{},layer:'L1'};p.edges.push(e);return e;};
  return{p,add,link,ref};}
// Data block for a node with a hostname and IP shown on the canvas.
const ip=(host,ip,extra={})=>Object.assign({host,ip,show:true},extra);

// Starter diagrams, one card each in Templates: homelab network, SOC telemetry pipeline, DMZ web
// stack, Zero Trust architecture, attack path, STRIDE threat model, alert triage flowchart,
// cloud VPC across two availability zones, isometric homelab and rack elevation.
// Each build() constructs a new page from scratch, so templates never share objects with the
// open document.
const TEMPLATES=[
 {id:'homelab',name:'Homelab network',desc:'ISP to edge firewall to a managed core switch, with VLANs for management, services, trusted clients, IoT and guests.',build(){
  const b=TB('Homelab',{route:'ortho',arrow:'none'});const{add,link}=b;
  const inet=add('i_net_globe',640,-20,'Internet');const modem=add('i_net_modem',640,120,'ISP modem / ONT');
  const fw=add('i_net_firewall',640,260,'Edge firewall',{data:ip('fw01','192.168.1.1',{crit:'critical',owner:'Home lab',gateway:'192.168.1.254',nat:'198.51.100.24',addr:'static',ports:'443/https-admin, 51820/wireguard'})});
  const vpn=add('i_homelab_vpn',880,260,'Mesh VPN',{data:ip('','UDP/51820')});
  const sw=add('i_net_coreswitch',640,650,'Core switch',{data:ip('sw-core','10.10.10.2')});
  const zones=[['Management','VLAN 10 · 10.10.10.0/24','#3b74e0',60,420],['Services','VLAN 20 · 10.10.20.0/24','#23a06f',740,420],['Trusted LAN','VLAN 30 · 10.10.30.0/24','#8162e0',60,665],['IoT (isolated)','VLAN 40 · 10.10.40.0/24','#e0742e',740,665],['Guest','VLAN 50 · client isolation','#64748b',60,910]];
  const Z=zones.map(([n,t,c,x,y],i)=>add('z_vlan',0,0,n,{box:[x,y,480,i===4?190:215],style:{color:c,tag:t}}));
  Z.forEach(z=>{const m=z.style.tag.match(/VLAN (\d+)(?: · (\d+\.\d+\.\d+)\.0\/(\d+))?/);z.data={vlan:m?m[1]:''};if(m&&m[2]){z.data.cidr=m[2]+'.0/'+m[3];z.data.gateway=m[2]+'.1';z.data.dns='10.10.20.53';z.data.dhcp=m[2]+'.100 - '+m[2]+'.199';}});
  const row=(z,items)=>items.forEach(([id,l,d],i)=>add(id,z.x+75+i*115,z.y+100,l,{data:d}));
  row(Z[0],[['i_homelab_hypervisor','Hypervisor host',ip('pve01','10.10.10.11')],['i_homelab_hypervisor','Hypervisor host',ip('pve02','10.10.10.12')],['i_homelab_nas','NAS',ip('nas01','10.10.10.20',{crit:'high'})],['i_homelab_kvm','IP-KVM',ip('kvm01','10.10.10.30')]]);
  row(Z[1],[['i_homelab_containers','Docker host',ip('docker01','10.10.20.10')],['i_homelab_proxy','Reverse proxy',ip('proxy','10.10.20.5')],['i_homelab_sinkhole','Ad-block DNS',ip('dns','10.10.20.53')],['i_homelab_media','Media server',ip('media','10.10.20.30')]]);
  row(Z[2],[['i_compute_desktop','Workstation',ip('ws01','10.10.30.21')],['i_compute_laptop','Laptop',ip('','DHCP')],['i_compute_phone','Phone',ip('','DHCP')],['i_net_ap','Wi-Fi AP',ip('ap01','10.10.10.40')]]);
  row(Z[3],[['i_homelab_smarthub','Home automation',ip('ha','10.10.40.10')],['i_homelab_nvr','NVR',ip('nvr','10.10.40.20')],['i_compute_camera','IP camera',ip('','10.10.40.31')],['i_homelab_smartplug','Smart plug',ip('','10.10.40.50')]]);
  row(Z[4],[['i_homelab_mesh','Guest Wi-Fi',{}],['i_compute_phone','Guest device',{}]]);
  link(inet,modem,{sp:'s',tp:'n'});const mf=link(modem,fw,{sp:'s',tp:'n'});const fs=link(fw,sw,{label:'802.1Q trunk',preset:'Trunk / uplink',sp:'s',tp:'n'});
  const ev=link(fw,vpn,{preset:'VPN tunnel',label:'WireGuard',sp:'e',tp:'w'});
  const zl={};[Z[0],Z[2],Z[4]].forEach(z=>zl[z.data.vlan]=link(sw,z,{sp:'w',tp:'e'}));[Z[1],Z[3]].forEach(z=>zl[z.data.vlan]=link(sw,z,{sp:'e',tp:'w'}));
  homelabIfaces(b.p,{fw,sw,modem,vpn,Z,L:{mf,fs,vpn:ev,zl,mk:link}});
  const note=add('s_note_basic',1110,100,'IoT VLAN: deny to LAN, allow DNS + NTP only. Mgmt reachable from Trusted via VPN.',{w:220,h:110});
  return b.p;}},
 {id:'soc',name:'SOC telemetry pipeline',desc:'Endpoint, identity, cloud and network sources through collectors and a log pipeline into SIEM, data lake and SOAR.',build(){
  const b=TB('SOC pipeline',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  add('z_group',0,0,'Telemetry sources',{box:[20,20,200,820],style:{color:'#64748b'}});
  const src=[['i_sec_edr_shield','Endpoints (EDR)'],['i_compute_server','Servers'],['i_ident_idp','Identity provider'],['i_cloud_cloudlog','Cloud audit logs'],['i_net_ngfw','Firewalls'],['i_cloud_saas','SaaS apps']].map(([id,l],i)=>add(id,120,110+i*125,l));
  const ag=add('i_soc_collector',380,235,'Agent / forwarder');const sy=add('i_soc_collector',380,610,'Syslog & API pull');
  const pipe=add('i_soc_pipeline',580,420,'Log pipeline',{data:{notes:'filter · normalise · enrich · route',show:false}});
  const intel=add('i_soc_intel',820,110,'Threat intel');const siem=add('i_soc_siem',820,330,'SIEM',{data:{crit:'critical'}});const lake=add('i_soc_datalake',820,620,'Security data lake');
  const soar=add('i_soc_soar',1040,330,'SOAR');const kase=add('i_soc_ticket',1250,230,'Case management');const an=add('i_soc_analyst',1250,440,'SOC analyst');
  src.slice(0,2).forEach(s=>link(s,ag,{preset:'Log stream'}));src.slice(2).forEach(s=>link(s,sy,{preset:'Log stream'}));
  link(ag,pipe,{preset:'Log stream'});link(sy,pipe,{preset:'Log stream'});link(pipe,siem,{label:'hot tier'});link(pipe,lake,{label:'full fidelity'});link(intel,siem,{label:'IOCs'});
  link(siem,soar,{label:'alerts'});link(soar,kase,{label:'enrich · triage'});link(kase,an);link(an,siem,{label:'hunt',style:{dash:'4 4'}});link(lake,siem,{label:'rehydrate',style:{dash:'4 4'}});
  return b.p;}},
 {id:'dmz',name:'DMZ web stack',desc:'Internet-facing three-tier application with edge firewall, WAF, load balancer, internal firewall and a separate admin path.',build(){
  const b=TB('DMZ web stack',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  const inet=add('i_net_globe',80,300,'Internet');const efw=add('i_net_firewall',240,300,'Edge firewall');
  add('z_dmz',0,0,'DMZ',{box:[330,120,440,360],style:{tag:'172.16.10.0/24'}});
  const waf=add('i_sec_firewall_globe',420,300,'WAF');const lb=add('i_net_lb',560,300,'Load balancer');const w1=add('i_cloud_web',690,220,'Web 1',{data:ip('web01','172.16.10.11')});const w2=add('i_cloud_web',690,390,'Web 2',{data:ip('web02','172.16.10.12')});
  const ifw=add('i_net_firewall',870,300,'Internal firewall');
  add('z_subnet',0,0,'App tier',{box:[960,120,220,360],style:{tag:'10.0.20.0/24'}});const a1=add('i_compute_server',1070,220,'App 1');const a2=add('i_compute_server',1070,390,'App 2');
  add('z_subnet',0,0,'Data tier',{box:[1280,120,220,360],style:{color:'#1f97ab',tag:'10.0.30.0/24'}});const db=add('i_data_db_lock',1390,300,'Orders DB',{data:{crit:'critical'}});
  add('z_zone',0,0,'Admin access',{box:[20,540,760,190],style:{color:'#cf8d17'}});
  const adm=add('i_ident_user_gear',100,630,'Administrator');const vpn=add('i_net_vpn',260,630,'VPN gateway');const mfa=add('i_ident_mfa',420,630,'MFA');const jump=add('i_compute_terminal',640,630,'Jump host',{data:ip('bastion','10.0.99.5')});
  link(inet,efw,{label:'HTTPS',data:{proto:'TCP/443'}});link(efw,waf);link(waf,lb);link(lb,w1);link(lb,w2);link(w1,ifw,{label:'8443'});link(w2,ifw);link(ifw,a1);link(ifw,a2);
  link(a1,db,{preset:'Encrypted (TLS)',data:{proto:'TCP/5432 TLS'}});link(a2,db,{preset:'Encrypted (TLS)'});
  link(adm,vpn);link(vpn,mfa,{style:{dash:'4 4'},label:'verify'});link(vpn,jump,{label:'SSH',pts:[{x:260,y:740},{x:640,y:740}],sp:'s',tp:'s'});link(jump,a2,{label:'SSH 22',style:{dash:'8 6'}});
  return b.p;}},
 {id:'zt',name:'Zero Trust architecture',desc:'Logical components from NIST SP 800-207: policy engine and administrator, enforcement point, and the data sources that feed decisions.',build(){
  const b=TB('Zero Trust (SP 800-207)',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  const pdp=add('z_zone',0,0,'Policy decision point (PDP)',{box:[400,30,440,230],style:{color:'#23a06f'}});
  const pe=add('i_sec_pdp',520,140,'Policy engine');const pa=add('i_soc_soar',720,140,'Policy administrator');
  const L=[['i_sec_audit','CDM system'],['i_sec_policy','Industry compliance'],['i_soc_intel','Threat intelligence'],['i_soc_log','Activity logs']].map(([id,l],i)=>add(id,180,50+i*105,l));
  const R=[['i_sec_dlp_shield','Data access policy'],['i_ident_cert','PKI'],['i_ident_idp','ID management'],['i_soc_siem','SIEM system']].map(([id,l],i)=>add(id,1060,50+i*105,l));
  add('z_zone',0,0,'Data plane',{box:[100,470,1060,220],style:{color:'#3b74e0'}});
  const subj=add('i_compute_laptop',260,580,'Subject (user + device)',{data:{notes:'untrusted'}});const pep=add('i_sec_pep',640,580,'Policy enforcement point');
  add('z_boundary',0,0,'Implicit trust zone',{box:[880,500,250,170]});const res=add('i_compute_server',1005,590,'Enterprise resource',{data:{crit:'high'}});
  L.forEach(n=>link(n,pdp,{tp:'w',style:{sw:1.25}}));R.forEach(n=>link(n,pdp,{tp:'e',style:{sw:1.25}}));link(pe,pa,{label:'decision',style:{start:'arrow'}});
  link(pa,pep,{label:'control plane',style:{dash:'6 4'}});link(subj,pep,{label:'request'});link(pep,res,{label:'session'});
  return b.p;}},
 {id:'attack',name:'Attack path',desc:'Illustrative intrusion chain laid out across ATT&CK tactics, from phishing to encryption, with technique IDs on each hop.',build(){
  const b=TB('Attack path',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  const T=['Initial access','Execution','Credential access','Lateral movement','Command & control','Exfiltration','Impact'];
  T.forEach((t,i)=>add('z_column',0,0,t,{box:[20+i*190,20,180,460],style:{color:i===6?'#dc4a4a':'#64748b'}}));
  const X=i=>20+i*190+90;
  const act=add('i_threat_attacker',X(0),140,'Threat actor');const ph=add('i_threat_phish',X(0),330,'Spearphishing attachment',{data:{attack:'T1566.001'}});
  const ws=add('i_compute_desktop',X(1),140,'Workstation WS-114',{style:{badge:'skull'},data:ip('ws-114','10.20.30.114',{crit:'high'})});const ps=add('i_threat_script',X(1),330,'PowerShell loader',{style:{color:'#dc4a4a',fill:'#dc4a4a'},data:{attack:'T1059.001'}});
  const cd=add('i_threat_creddump',X(2),240,'LSASS dump',{data:{attack:'T1003.001'}});
  const fs=add('i_compute_server',X(3),140,'File server');const dc=add('i_ident_idp',X(3),330,'Domain controller',{data:{crit:'critical'}});
  const c2=add('i_threat_c2_target',X(4),240,'C2 server',{data:{attack:'T1071.001'}});
  const ex=add('i_data_bucket',X(5),240,'Cloud storage',{style:{color:'#b14ea0',fill:'#b14ea0'},data:{attack:'T1567.002'}});
  const rw=add('i_threat_ransom',X(6),240,'Ransomware',{data:{attack:'T1486'}});
  const AP={preset:'Attack path'};
  link(act,ph,AP);link(ph,ws,{...AP,sp:'e',tp:'w'});link(ws,ps,AP);link(ps,cd,AP);link(cd,fs,{...AP,data:{attack:'T1021.002'},label:'SMB admin share'});link(cd,dc,{...AP,sp:'s',tp:'w'});link(ps,c2,{preset:'C2 beacon',label:'HTTPS beacon',pts:[{x:X(1),y:440},{x:X(4),y:440}],sp:'s',tp:'s'});
  link(fs,ex,{preset:'Exfiltration',label:'staged archive'});link(dc,rw,AP);
  add('s_note_basic',1260,580,'Illustrative chain. Map each hop to your own telemetry before writing detections.',{w:240,h:96});
  return b.p;}},
 {id:'stride',name:'STRIDE threat model',desc:'Data-flow diagram for a web application with trust boundaries and STRIDE flags on processes and stores.',build(){
  const b=TB('Threat model (DFD)',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  add('z_boundary',0,0,'Internet trust boundary',{box:[250,60,800,500]});add('z_boundary',0,0,'Data tier boundary',{box:[770,110,250,410]});
  const u=add('s_external_dfd',110,200,'User (browser)');const fe=add('s_process_dfd',400,200,'Web front end',{data:{stride:{S:true,T:true,D:true}}});
  const au=add('s_process_dfd',400,420,'Auth service',{data:{stride:{S:true,E:true}}});const api=add('s_process_dfd',640,200,'Orders API',{data:{stride:{T:true,I:true,E:true}}});
  const db=add('s_datastore_dfd',895,200,'Orders DB',{data:{stride:{T:true,I:true}}});const cache=add('s_datastore_dfd',895,420,'Session cache',{data:{stride:{I:true}}});
  const pay=add('s_external_dfd',1200,300,'Payment provider');
  link(u,fe,{label:'HTTPS request',route:'straight'});link(fe,au,{label:'credentials'});link(au,cache,{label:'session token'});link(fe,api,{label:'JWT + order'});link(api,db,{label:'SQL over TLS'});link(api,pay,{label:'payment intent',route:'ortho'});
  link(api,fe,{label:'response',route:'ortho',style:{dash:'4 4'}});
  add('s_note_basic',1220,520,'Open threats: token theft from cache (I), API mass assignment (E). Owner: AppSec.',{w:220,h:110});
  return b.p;}},
 {id:'triage',name:'Alert triage flowchart',desc:'Analyst decision flow from alert to containment, aligned with the NIST SP 800-61 incident lifecycle.',build(){
  const b=TB('Alert triage',{route:'ortho',arrow:'arrow'});const{add,link}=b;const x=320;
  const s=add('s_terminator_flow',x,60,'Alert fires');const t=add('s_rect_flow',x,170,'Triage: validate & enrich');const d1=add('s_diamond_flow',x,300,'True positive?');
  const tune=add('s_rect_flow',620,300,'Tune detection, close as benign');const e1=add('s_terminator_flow',620,420,'Closed');
  const d2=add('s_diamond_flow',x,450,'Severity high or critical?');const q=add('s_rect_flow',40,450,'Investigate in queue');
  const dec=add('s_rect_flow',x,590,'Declare incident, page IR lead');const con=add('s_rect_flow',x,700,'Contain: isolate host, disable account');const er=add('s_rect_flow',x,810,'Eradicate & recover');
  const pir=add('s_rect_flow',x,920,'Post-incident review');const end=add('s_terminator_flow',x,1030,'Lessons fed back to detections');
  link(s,t);link(t,d1);link(d1,tune,{label:'No'});link(tune,e1);link(d1,d2,{label:'Yes'});link(d2,q,{label:'No'});link(d2,dec,{label:'Yes'});link(q,con,{label:'if spreading',sp:'s',tp:'w'});
  link(dec,con);link(con,er);link(er,pir);link(pir,end);link(end,tune,{label:'tuning',style:{dash:'4 4'},sp:'e',tp:'s'});
  return b.p;}},
 {id:'vpc',name:'Cloud VPC (two AZs)',desc:'Region, VPC, public and private subnets across two availability zones, with flow logs feeding the SIEM.',build(){
  const b=TB('Cloud VPC',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  const inet=add('i_net_globe',560,50,'Internet');
  add('z_region',0,0,'Region us-east-1',{box:[20,130,1080,640]});const vpc=add('z_vpc',0,0,'Production VPC',{box:[60,180,1000,560]});
  add('z_az',0,0,'AZ a',{box:[100,250,410,460]});add('z_az',0,0,'AZ b',{box:[610,250,410,460]});
  add('z_subnet',0,0,'Public subnet',{box:[120,290,370,170],style:{tag:'10.0.1.0/24'}});add('z_subnet',0,0,'Public subnet',{box:[630,290,370,170],style:{tag:'10.0.2.0/24'}});
  add('z_subnet',0,0,'Private subnet',{box:[120,490,370,200],style:{color:'#8162e0',tag:'10.0.11.0/24'}});add('z_subnet',0,0,'Private subnet',{box:[630,490,370,200],style:{color:'#8162e0',tag:'10.0.12.0/24'}});
  const igw=add('i_cloud_igw',560,215,'Internet gateway');const alb=add('i_cloud_lb',560,380,'App load balancer');
  const nat1=add('i_cloud_natgw',200,385,'NAT gateway');const nat2=add('i_cloud_natgw',920,385,'NAT gateway');
  const app1=add('i_compute_server',220,590,'App instance',{data:ip('app-a','10.0.11.20')});const app2=add('i_compute_server',740,590,'App instance',{data:ip('app-b','10.0.12.20')});
  const db1=add('i_data_db_lock',410,590,'DB primary',{data:{crit:'critical'}});const db2=add('i_data_db_lock',920,590,'DB standby');
  const fl=add('i_cloud_cloudlog',1220,300,'VPC flow logs');const siem=add('i_soc_siem',1220,520,'SIEM');
  link(inet,igw,{sp:'s',tp:'n'});link(igw,alb);link(alb,app1);link(alb,app2);link(app1,db1,{preset:'Encrypted (TLS)'});link(app2,db1,{preset:'Encrypted (TLS)',pts:[{x:740,y:690},{x:410,y:690}],sp:'s',tp:'s'});
  link(db1,db2,{label:'sync replication',style:{dash:'4 4'},pts:[{x:410,y:520},{x:920,y:520}],sp:'n',tp:'n'});link(app1,nat1,{label:'egress',style:{dash:'4 4'}});link(app2,nat2,{label:'egress',style:{dash:'4 4'}});
  link(vpc,fl,{preset:'Log stream',sp:'e',tp:'w'});link(fl,siem,{preset:'Log stream'});
  return b.p;}},
 {id:'iso',name:'Isometric homelab',desc:'FossFLOW-style 3D view on an isometric grid: floor tiles for each zone with blocks for the gear on them.',build(){
  const b=TB('Isometric homelab',{grid:'iso',gridSize:24,route:'straight',arrow:'none',snap:false});const{add,link}=b;
  const tile=(x,y,l,c)=>add('iso_tile_Floortile',0,0,l,{box:[x,y,192,104],style:{fill:c}});
  const on=(t,id,l,dx=0,dy=0,o={})=>{const it=LIB.find(i=>i.id===id);const cx=t.x+96+dx,cy=t.y+48+dy;const w=it.w,h=it.h;return add(id,0,0,l,Object.assign({box:[Math.round(cx-w/2),Math.round(cy-h+w/4),w,h]},o));};
  const tE=tile(0,240,'Edge','#cbd5e1'),tC=tile(220,350,'Core','#cbd5e1'),tS=tile(440,460,'Services','#cbd5e1'),tL=tile(330,185,'Clients','#cbd5e1');
  const cloud=add('iso_cloud_Cloudblock',0,0,'Internet',{box:[-200,60,128,96]});
  const fw=on(tE,'iso_firewall_Firewall','Firewall');const sw=on(tC,'iso_switch_Switch','Core switch');
  const srv=on(tS,'iso_server_Server','Hypervisor',-34,-17);const nas=on(tS,'iso_nas_Storage','NAS',34,17);
  const pc=on(tL,'iso_desktop_Workstation','Workstation',-30,-15);const usr=on(tL,'iso_user_Person','You',36,18);
  const L={preset:'Network link',route:'straight'};link(cloud,fw,{...L,preset:'Data flow'});link(fw,sw,L);link(sw,srv,L);link(sw,nas,L);link(sw,pc,L);
  tE.label='Edge';tC.label='Core';tS.label='Services';tL.label='Clients';
  return b.p;}},
 {id:'rack',name:'Rack elevation',desc:'Two 12U racks with patch panels, switching, firewall, servers, storage and UPS placed by rack unit.',build(){
  const b=TB('Rack elevation',{grid:'square',route:'ortho',arrow:'none'});const{add}=b;
  const rack=(x,name,devs)=>{const r=add('z_rack',0,0,name,{box:[x,40,240,276]});const top=r.y+28;devs.forEach(([id,l,k])=>{const it=LIB.find(i=>i.id===id);add(id,0,0,l,{box:[x+20,top+k*20,200,it.h]});});return r;};
  rack(40,'Rack A',[['r_patch1u','Patch panel 24p',0],['r_sw1u','Core switch 48p',1],['r_cable1u','',2],['r_fw1u','Edge firewall',3],['r_srv2u','pve01',4],['r_srv1u','pve02',6],['r_nas2u','NAS 8-bay',7],['r_blank1u','',9],['r_ups2u','UPS 1500VA',10]]);
  rack(470,'Rack B',[['r_patch1u','Patch panel 24p',0],['r_sw1u','Access switch',1],['r_shelf1u','Mini PCs',2],['r_srv4u','GPU server',4],['r_blank1u','',8],['r_pdu1u','Switched PDU',9],['r_ups2u','UPS 1000VA',10]]);
  add('s_note_basic',1000,120,'Drop rack devices inside a rack and they snap to the nearest U. Names that do not fit a 1U face go beside the rack; pick Top, Left or Beside per device or per rack in the inspector.',{w:220,h:120});
  return b.p;}},
];

/* ============================== EXPORT ============================== */
// Optional host download capability. When the page runs inside a host that offers one (a
// window.claude object), saves go through it; standalone, DL stays null and nativeDownload is
// used. Detection only: nothing is requested from the network.
let DL=null;(async()=>{try{if(window.claude&&window.claude.use)DL=await window.claude.use('downloads');}catch(_){DL=null;}})();
// Replace var(--name) references with the current computed values, so exported SVG keeps the
// theme's colours when opened outside the app (unknown variables become grey).
// The short form "font:600 13px …" is for browsers only; other programs would draw every text in one size.
const longFont=m=>m.replace(/font:(italic )?(\d{3}) ([\d.]+)px ((?:'[^']*'|[^;"'])+)/g,(x,it,w,z,fam)=>`${it?'font-style:italic;':''}font-weight:${w};font-size:${z}px;font-family:${fam}`);
// f for every style in a picture. There are thousands of them and only a few dozen different ones.
const eachStyle=(s,f)=>{const F=new Map();return s.replace(/style="[^"]*"/g,m=>{let r=F.get(m);if(r===undefined)F.set(m,r=f(m));return r;});};
function resolveVars(s){const cs=getComputedStyle(document.documentElement),V=new Map(),vars=s=>s.replace(/var\(--([\w-]+)\)/g,(m,k)=>{let v=V.get(k);if(v===undefined)V.set(k,v=(cs.getPropertyValue('--'+k).trim()||'#888').replace(/"/g,"'"));return v;});
  s=eachStyle(s,m=>longFont(vars(m)));return s.includes('var(--')?vars(s):s;}
// Programs other than browsers paint the outline of a text over the text, because they do not know paint-order, and some take
// "transparent" for black. So the outline becomes a text of its own below the text (data-outline: readSvg passes over it), and areas
// that nobody sees get no colour at all.
function plainSVG(s){return eachStyle(s,m=>m.replace(/(fill|stroke):transparent/g,'$1:none')).replace(/<text\b([^>]*?) style="([^"]*paint-order:stroke[^"]*)"([^>]*)>([\s\S]*?)<\/text>/g,(m,a,css,b,t)=>{const under=css.replace(/paint-order:stroke;?/,''),low=`${a} style="${under}"${b} aria-hidden="true" data-outline="1"`,
  // Of the numbers on a faceplate only those on a coloured socket have an outline.
  some=/(^|;)stroke:none/.test(css)&&(t.match(/<tspan[^>]* style="stroke:[^"]*"[^>]*>[^<]*<\/tspan>/g)||[]).join('').replace(/(<\/?)tspan/g,'$1text');
  return(some===false?`<text${low}>${t}</text>`:some&&`<g${low}>${some}</g>`)+`<text${a} style="${under.replace(/(^|;)stroke[^;]*/g,'')}"${b}>${t.replace(/ style="stroke:[^"]*"/g,'')}</text>`;});}
// Standalone SVG of a page: what is drawn on it plus a margin, an optional background rectangle and
// the three scene layers in export mode (no editor hooks). here: for this browser, which needs no plainSVG.
function exportSVG(p=pg(),opt={}){const pad=opt.pad??28,s=sceneItems(p,true),all=[...s.cont,...s.edges,...s.nodes,...s.front],b=pictureBox(p,all,pad)||{x:0,y:0,w:400,h:300};const W=Math.ceil(b.w+pad*2),H=Math.ceil(b.h+pad*2);
  const bg=opt.transparent?'':`<rect x="${b.x-pad}" y="${b.y-pad}" width="${W}" height="${H}" style="fill:${p.settings.bg&&p.settings.bg!=='auto'?p.settings.bg:'var(--canvas)'}"/>`;
  const out=resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${r1(b.x-pad)} ${r1(b.y-pad)} ${W} ${H}" width="${W}" height="${H}">${bg}${all.map(x=>x[1]).join('')}</svg>`);return opt.here?out:plainSVG(out);}
// Rasterise exportSVG through an <img> and a <canvas>. The scale is capped so the longest side
// stays within 8000 px. An SVG loaded as an image cannot use the page's web fonts, so this first
// version draws text in system fonts; j_more.js replaces it with a version that embeds the fonts
// in the SVG first (and can export just the selection).
function exportPNG(scale=2,transparent=false){return new Promise((res,rej)=>{const s=exportSVG(pg(),{transparent});const W=+s.match(/width="(\d+)"/)[1],H=+s.match(/height="(\d+)"/)[1];
  const img=new Image();const url=URL.createObjectURL(new Blob([s],{type:'image/svg+xml'}));img.onload=()=>{const c=document.createElement('canvas');const sc=Math.min(scale,8000/Math.max(W,H));c.width=Math.round(W*sc);c.height=Math.round(H*sc);const x=c.getContext('2d');x.scale(sc,sc);x.drawImage(img,0,0);URL.revokeObjectURL(url);c.toBlob(bl=>bl?res(bl):rej(new Error('png')),'image/png');};img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('svg'));};img.src=url;});}
// Asset inventory rows across all pages: every node except text and notes, and except containers
// without an IP (zones only count when they describe a subnet). STRIDE flags become a letter
// string such as "STI".
function invRows(){const rows=[];doc.pages.forEach(p=>p.nodes.forEach(n=>{if(n.kind==='container'&&!n.data?.ip)return;if(n.kind==='shape'&&['text','note'].includes(n.type))return;const d=n.data||{};
  rows.push({page:p.name,id:n.id,label:n.label||'',type:kindName(n),host:d.host||'',ip:d.ip||'',vlan:d.vlan||'',os:d.os||'',owner:d.owner||'',crit:d.crit||'',attack:d.attack||'',stride:d.stride?'STRIDE'.split('').filter(k=>d.stride[k]).join(''):'',notes:d.notes||'',_p:p});}));return rows;}
// The VLAN of an inventory row; one that comes from the zone has the arrow that the Network report uses.
const invVlan=r=>{if(r.vlan)return r.vlan;const n=nodeById(r.id,r._p),k=n&&isAsset(n)&&netOf(n,r._p);return k&&k.vlan?k.vlan+' ↑':'';};
let csvq,exportCSV;   // defined in jb_import.js, next to the importer that reads the file back
// Mermaid flowchart of a page. Each shape is assigned to the smallest container whose box holds
// its centre, and containers become subgraphs. Shape types map to the closest Mermaid node shapes;
// dashed connectors become dotted arrows and connectors without an end arrow become plain links.
// #lt; is Mermaid's way to write <. A backtick after the quote would start Markdown, and #35; keeps a name such as
// “#quot;” as it is.
function exportMermaid(p=pg()){const id=n=>'n_'+n.id.replace(/\W/g,'');const lab=s=>String(s||' ').replace(/#(?=\w+;)/g,'#35;').replace(/"/g,'#quot;').replace(/`/g,'#96;').replace(/</g,'#lt;').replace(/\s*[\r\n]+\s*/g,'<br/>');let o=['flowchart LR'];
  const conts=p.nodes.filter(n=>n.kind==='container');const owner={};p.nodes.forEach(n=>{if(n.kind==='container')return;const c=center(n);let best=null;for(const z of conts){const b=nodeBox(z);if(inside({x:c.x,y:c.y,w:0,h:0},b)&&(!best||b.w*b.h<nodeBox(best).w*nodeBox(best).h))best=z;}owner[n.id]=best?best.id:null;});
  const shapeOf=n=>n.kind==='shape'?({ellipse:'(["%"])',circle:'(("%"))',process:'(("%"))',diamond:'{"%"}',cylinder:'[("%")]',datastore:'[("%")]',terminator:'(["%"])',hexagon:'{{"%"}}',parallelogram:'[/"%"/]'}[n.type]||'["%"]'):'["%"]';
  const line=n=>`    ${id(n)}${shapeOf(n).replace('%',lab(n.label||kindName(n))+(n.data?.ip?'<br/>'+lab(n.data.ip):''))}`;
  for(const z of conts){const kids=p.nodes.filter(n=>owner[n.id]===z.id);if(!kids.length)continue;o.push(`  subgraph ${id(z)}["${lab(z.label)}${z.style.tag?' · '+lab(z.style.tag):''}"]`);kids.forEach(n=>o.push(line(n)));o.push('  end');}
  p.nodes.filter(n=>n.kind!=='container'&&!owner[n.id]&&!(n.kind==='shape'&&['text','note'].includes(n.type))).forEach(n=>o.push(line(n).slice(2)));
  p.edges.forEach(e=>{if(!e.s.id||!e.t.id)return;const a=nodeById(e.s.id,p),b2=nodeById(e.t.id,p);if(!a||!b2)return;const T=tipsOf(e,p),back=T.start!=='none',to=T.end!=='none',turn=back&&!to,arrow=(back&&to?'<':'')+(e.style.dash?'-.-':'--')+(back||to?'>':e.style.dash?'':'-');const l=[e.label,e.data?.proto].filter(Boolean).join(' · ');o.push(`  ${id(turn?b2:a)} ${arrow}${l?`|"${lab(l)}"|`:''} ${id(turn?a:b2)}`);});
  return o.join('\n');}
// Markdown report: inventory table, STRIDE flags, ATT&CK techniques (linked to their reference
// pages) and one Mermaid diagram per page.
// Text inside Markdown: names from a diagram stay text and cannot start a heading, a tag, a link or a table cell.
const mdText=(s,line)=>{s=String(s??'').replace(/\\/g,'\\\\').replace(/</g,'&lt;').replace(/([|`\[\]])/g,'\\$1');return line?s.replace(/\s*[\r\n]+\s*/g,' '):s;};
function exportMarkdown(){const r=invRows();let m=`# ${mdText(doc.title||'Diagram',1)}\n\nExported from VisionChart, ${todayISO()}. ${doc.pages.length} page(s).\n\n## Asset inventory\n\n| Page | Label | Type | Host | IP | VLAN | Criticality |\n|---|---|---|---|---|---|---|\n`;
  r.forEach(x=>m+=`| ${[x.page,x.label,x.type,x.host,x.ip,invVlan(x).replace(/ ↑$/,''),x.crit].map(v=>mdText(v,1)).join(' | ')} |\n`);
  const st=r.filter(x=>x.stride);if(st.length){m+=`\n## STRIDE flags\n\n| Element | Threats |\n|---|---|\n`;st.forEach(x=>m+=`| ${mdText(x.label,1)} | ${x.stride} |\n`);m+=`\n${strideLine()}\n`;}
  const at=attackMap();if(at.length){m+=`\n## ATT&CK techniques\n\n`;at.forEach(x=>m+=`- [${x.tech}](${attackURL(x.tech)}) ${mdText(x.name,1)}: ${mdText(x.items,1)}\n`);}
  doc.pages.forEach(p=>{m+=`\n## ${mdText(p.name,1)}\n\n\`\`\`mermaid\n${exportMermaid(p)}\n\`\`\`\n`;});return m;}
// File-name-safe version of a title.
const slug=s=>(s||'diagram').toLowerCase().replace(/[^\w]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'diagram';
const STANDALONE=!window.claude;
// Save data as a file with a temporary Blob URL (revoked after four seconds).
function nativeDownload(filename,data){const blob=data instanceof Blob?data:new Blob([data],{type:'text/plain'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);toast('Downloaded '+filename);}
// Save a file through the host capability when present, otherwise natively; every outcome is
// reported with a toast.
async function offer(filename,data){if(!DL){if(STANDALONE){nativeDownload(filename,data);return;}toast('Downloads aren’t available in this view. Use Copy instead.');return;}try{await DL.save({filename,data});toast('Saved '+filename);}catch(e){const c=e&&e.code;toast(c==='declined'?'Download cancelled':c==='rate_limited'?'A save prompt is already open':'Couldn’t save the file here. Use Copy instead.');}}
// Copy to the clipboard; if the clipboard is refused, show the text in a box for manual copying. Dialogs without such a box copy the
// older way, which also works on a server without HTTPS.
async function copyText(s,what){try{await navigator.clipboard.writeText(s);toast(what+' copied');}catch(_){const ta=$('#exText');if(ta){ta.value=s;ta.hidden=false;ta.focus();ta.select();toast('Select all and copy from the box below');return;}
  const t=document.createElement('textarea'),was=document.activeElement;t.value=s;t.readOnly=true;t.style.cssText='position:fixed;top:0;left:0;opacity:0';(document.querySelector('.dlg')||document.body).appendChild(t);t.select();let ok=false;try{ok=document.execCommand('copy');}catch(e){}t.remove();if(was&&was.focus)was.focus();toast(ok?what+' copied':'This browser does not allow copying here. Use Export instead.');}}
// Export dialog: one card per format with Download (when saving is possible) and Copy or
// Preview buttons. PNG options: transparent background and 1× to 4× scale. File names come from
// the document title plus the page name when there are several pages. j_more.js replaces this
// dialog with an extended one (draw.io, print, selection only).
function openExport(){
  const dl=!!DL||STANDALONE;const B=(id,l)=>`<button class="btn${id.endsWith('dl')?' primary':''}" data-ex="${id}">${l}</button>`;
  const cards=[['png','PNG image','Raster at 2× for slides, tickets and chat.',[dl&&B('png-dl','Download'),B('png-view','Preview')]],['svg','SVG vector','Crisp at any size. Opens in browsers, Figma, Inkscape and LibreOffice.',[dl&&B('svg-dl','Download'),B('svg-copy','Copy')]],
    ['json','VisionChart file (.json)','Every page, layer and data field. Re-open with File → Open.',[dl&&B('json-dl','Download'),B('json-copy','Copy')]],['csv','Asset inventory (.csv)','Hostnames, IPs, VLANs, criticality and tags for every page.',[dl&&B('csv-dl','Download'),B('csv-copy','Copy')]],
    ['mmd','Mermaid flowchart','Paste into Markdown, GitHub, Notion or Confluence. Zones become subgraphs.',[dl&&B('mmd-dl','Download .md'),B('mmd-copy','Copy')]],['md','Markdown report','Inventory, STRIDE flags, ATT&CK list and a Mermaid diagram per page.',[dl&&B('md-dl','Download'),B('md-copy','Copy')]]];
  openDialog('Export',`<div class="exgrid">${cards.map(([k,t,d,bs])=>`<div class="excard"><b>${t}</b><p>${d}</p><div class="acts">${bs.filter(Boolean).join('')}</div></div>`).join('')}</div>
    <div class="row2" style="max-width:420px"><label class="chk"><input type="checkbox" id="exTrans"> Transparent background</label><label class="chk">Scale <select id="exScale" style="width:80px"><option value="1">1×</option><option value="2" selected>2×</option><option value="3">3×</option><option value="4">4×</option></select></label></div>
    <div id="exPrev" hidden><img id="pngPrev" alt="PNG preview of the current page"><p class="muted" style="margin:6px 0 0">${dl?'':'Long-press or right-click the image to save it. '}Exports the current page; fonts fall back to your system sans-serif in images.</p></div>
    <textarea id="exText" class="mono" rows="6" hidden aria-label="Export text"></textarea>${dl?'':'<p class="muted" style="margin:0">File downloads aren’t available in this view, so use Copy or the preview image.</p>'}`,'');
  const name=slug(doc.title)+(doc.pages.length>1?'-'+slug(pg().name):'');
  $('.dlg .body').addEventListener('click',async e=>{const b=e.target.closest('[data-ex]');if(!b)return;const a=b.dataset.ex;const tr=$('#exTrans').checked,sc=+$('#exScale').value;
    try{if(a==='png-dl'){offer(name+'.png',await exportPNG(sc,tr));}
      else if(a==='png-view'){const bl=await exportPNG(sc,tr);$('#pngPrev').src=URL.createObjectURL(bl);$('#exPrev').hidden=false;}
      else if(a==='svg-dl')offer(name+'.svg',exportSVG(pg(),{transparent:tr}));else if(a==='svg-copy')copyText(exportSVG(pg(),{transparent:tr}),'SVG');
      else if(a==='json-dl')offer(slug(doc.title)+'.visionchart.json',JSON.stringify(doc,null,1));else if(a==='json-copy')copyText(JSON.stringify(doc),'Diagram JSON');
      else if(a==='csv-dl')offer(slug(doc.title)+'-inventory.csv',exportCSV());else if(a==='csv-copy')copyText(exportCSV(),'Inventory CSV');
      else if(a==='mmd-dl')offer(name+'.mermaid.md','```mermaid\n'+exportMermaid()+'\n```\n');else if(a==='mmd-copy')copyText(exportMermaid(),'Mermaid');
      else if(a==='md-dl')offer(slug(doc.title)+'-report.md',exportMarkdown());else if(a==='md-copy')copyText(exportMarkdown(),'Markdown report');}
    catch(err){toast('Export failed: '+(err.message||err));}});
}

/* ============================== REPORTS ============================== */
/* ---------- which pages a check, a list or a report covers ---------- */
// One choice for all of them, kept until the app is closed: 'page' is the current page with its sub-pages, 'all' every page. They
// start with the page someone is looking at, so that example pages and other projects are not mixed in.
let repScope='page';
const repPages=(scope=repScope)=>doc.pages.map((_,i)=>i).filter(i=>scope==='all'||i===doc.active||isDescendant(doc.pages[i],pg()));
const pagesOf=pis=>({pages:pis,sel:false,has:pi=>pis.includes(pi)});
// Run f with only these pages in the document. What is compared across pages, such as a duplicate address, is then only compared
// between them. every: all pages, for the check of links to other pages.
function onPages(pis,f){return pis.length===doc.pages.length?f():withDoc(Object.assign({},doc,{pages:pis.map(i=>doc.pages[i]),active:Math.max(0,pis.indexOf(doc.active)),every:doc.pages}),f);}
// The findings of a check on the pages of a scope, with the page numbers of the whole document.
const findingsOn=(S,f)=>onPages(S.pages,f).map(i=>Object.assign({},i,{pi:S.pages[i.pi]})).filter(i=>!S.sel||i.ids.some(id=>S.has(i.pi,id)));
// What the choice means right now, in words. plain: for a file.
function scopeText(scope=repScope,plain){if(scope==='all')return doc.pages.length>1?`All ${doc.pages.length} pages`:'The whole diagram';const n=repPages('page').length-1;return`${plain?'Page ':''}“${pg().name}”${n?` and its ${n===1?'sub-page':n+' sub-pages'}`:''}`;}
// The switch, the first thing in every dialog that has one. scope: the choice shown; sel: also offer the selection.
function scopeBar(scope=repScope,o={}){const many=doc.pages.length>1;if(!many&&!o.sel)return'';const L=[['page','This page'],...(many?[['all','All pages']]:[]),...(o.sel?[['sel','Selection']]:[])];
  return`<div class="repbar"><div class="seg" role="group" aria-label="Pages to include">${L.map(([k,l])=>`<button data-repscope="${k}" aria-pressed="${scope===k}"${k==='sel'&&!sel.size?' disabled':''}>${l}</button>`).join('')}</div><span class="muted" data-repwhat>${esc(scope==='sel'?`${sel.size} selected on “${pg().name}”`:scopeText(scope))}</span></div>`;}
// The dialog is made anew for the other choice, and the keyboard focus stays on the switch.
function onScope(d,again){d.addEventListener('click',e=>{const b=e.target.closest('[data-repscope]');if(!b)return;repScope=b.dataset.repscope;again();const n=document.querySelector(`.dlg [data-repscope="${repScope}"]`);if(n)n.focus();});}

/* ---------- lists: rows to jump to, Copy and Export ---------- */
// The buttons under every list. Copy takes what the list shows, whatever is chosen under "Hide before sharing", and says so. Export opens
// the report builder with this list and these pages, where that choice applies.
const listButtons=`<button class="btn" data-lcopy>Copy</button><button class="btn" data-lexport>Export…</button>`;
// Beside a download of the same list, as soon as something is to be hidden or is hidden on the canvas: the file does not follow that.
const rawList=()=>shareLevel()==='none'&&!anyHidden()?'':`<span class="muted rawlist">CSV and Copy hold everything: all names and addresses${anyHidden()?', hidden shapes, too':''}. Export… follows “Hide before sharing”.</span>`;
// cols: [field, heading]; rows: what the list shows. Copied as a table for documents and as text with tabs for spreadsheets.
function onList(d,section,cols,rows){d.addEventListener('click',e=>{if(e.target.closest('[data-lexport]')){openReportBuilder(section);return;}
    if(!e.target.closest('[data-lcopy]'))return;const T=[cols.map(c=>c[1]),...rows.map(r=>cols.map(c=>String(r[c[0]]??'').replace(/ ↑$/,'')))];
    // The same guard as in CSV files: a cell that starts like a formula stays text.
    const cell=v=>{v=v.replace(/[\t\r\n]+/g,' ');return/^[=+\-@]/.test(v)&&!/^[+-]?\d+([.,]\d+)?$/.test(v)?"'"+v:v;},text=T.map(r=>r.map(cell).join('\t')).join('\n');
    const html='<table>'+T.map((r,i)=>'<tr>'+r.map(v=>i?`<td>${esc(cell(v))}</td>`:`<th>${esc(v)}</th>`).join('')+'</tr>').join('')+'</table>';
    copyTable(text,html,`${rows.length} row${rows.length===1?'':'s'}${shareLevel()==='none'?'':' with all names and addresses'}`);});}
async function copyTable(text,html,what){try{await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}),'text/html':new Blob([html],{type:'text/html'})})]);toast(what+' copied');}catch(_){copyText(text,what);}}
// Rows that lead to a shape: a click, or the keyboard. The rows are one Tab stop with arrow keys, so the buttons below stay near.
function onRows(d,go){const all=()=>[...d.querySelectorAll('tr[data-row]')],first=all()[0];if(first)first.tabIndex=0;
  const own=e=>e.target.closest('a,button')?null:e.target.closest('tr[data-row]');
  d.addEventListener('click',e=>{const r=own(e);if(r)go(+r.dataset.row);});
  d.addEventListener('keydown',e=>{if(!e.target.matches('tr[data-row]'))return;const L=all(),i=L.indexOf(e.target);if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();go(+e.target.dataset.row);return;}   // on the canvas Enter would open the label
    const to=L[{ArrowDown:i+1,ArrowUp:i-1,Home:0,End:L.length-1}[e.key]];if(!to)return;e.preventDefault();e.target.tabIndex=-1;to.tabIndex=0;to.focus();});}
// Leave the dialog for a shape or a connector on its page.
function goToItem(pi,id){closeDialog();if(pi!==doc.active)switchPage(pi);const n=nodeById(id),e=!n&&edgeById(id);if(!n&&!e)return;selectOnly([id]);if(n)centerOn(n);else{const m=pointAt(edgeGeom(e).pts,.5);centerOn({x:m.x,y:m.y,w:0,h:0});}openPanel('props');propTab[n?'node':'edge']='data';renderProps();}

// Reference URL of an ATT&CK technique (T1059.001 -> …/techniques/T1059/001/). Used only for
// links the user may click; the app never fetches it.
const attackURL=t=>{const[a,b]=t.split('.');return`https://attack.mitre.org/techniques/${a}/${b?b+'/':''}`;};
// The techniques on the pages of a scope, each with its name and the shapes and connectors that carry it. Only ids shaped like
// Txxxx or Txxxx.xxx are accepted. An id the table does not know is called unknown (zr_attack.js).
function attackMap(S=pagesOf(repPages('all'))){const m=new Map(),flat=s=>String(s).replace(/\s+/g,' ').trim();
  for(const pi of S.pages){const p=doc.pages[pi],nm=x=>{const n=x.id&&nodeById(x.id,p);return n?flat(n.label)||kindName(n):'(loose end)';};
    for(const o of[...p.nodes,...p.edges])if(o.data?.attack&&S.has(pi,o.id))for(const t of new Set(String(o.data.attack).toUpperCase().split(/[\s,;]+/)))if(/^T\d{4}(\.\d{3})?$/.test(t)){if(!m.has(t))m.set(t,[]);m.get(t).push({pi,id:o.id,label:flat(o.label||'')||(o.kind?kindName(o):`${nm(o.s)} → ${nm(o.t)}`)});}}
  return[...m].sort((a,b)=>a[0]<b[0]?-1:1).map(([tech,on])=>{const at=[...new Set(on.map(x=>x.pi))],name=attackName(tech);
    return{tech,name:name||attackUnknown(tech),known:!!name,on,items:[...new Set(on.map(x=>x.label+(at.length>1?` (${pgName(x.pi)})`:'')))].join(', '),page:at.map(pgName).join(', ')};});}
// The letters in words. strideLine stands under every table that shows only the letters.
const STRIDE_NAMES={S:'Spoofing',T:'Tampering',R:'Repudiation',I:'Information disclosure',D:'Denial of service',E:'Elevation of privilege'};
const strideLine=()=>Object.entries(STRIDE_NAMES).map(([k,v])=>`${k} = ${v}`).join(', ');
// Reports dialog with three tabs: Inventory (a row leads to that shape's Data tab), STRIDE (counts per category, then every flagged
// element) and ATT&CK (techniques with their names and shapes).
function openReports(tab='inv'){const S=pagesOf(repPages()),many=S.pages.length>1;
  const rows=invRows().map(r=>Object.assign(r,{pi:doc.pages.indexOf(r._p)})).filter(r=>S.has(r.pi)).map(r=>Object.assign(r,{vlan:invVlan(r)})),flagged=rows.filter(r=>r.stride),at=attackMap(S);
  const counts={S:0,T:0,R:0,I:0,D:0,E:0};flagged.forEach(r=>r.stride.split('').forEach(c=>counts[c]++));
  const tabs=[['inv',`Inventory (${rows.length})`],['stride',`STRIDE (${flagged.length})`],['attack',`ATT&CK (${at.length})`]],pc=many?[['page','Page']]:[];
  const cols=tab==='inv'?[['label','Label'],['type','Type'],['host','Host'],['ip','IP'],['vlan','VLAN'],['crit','Criticality'],...pc]:tab==='stride'?[['label','Element'],['type','Type'],['stride','Flags'],...pc]:[['tech','Technique'],['name','Name'],['items','Shapes and connectors'],...pc],list=tab==='inv'?rows:tab==='stride'?flagged:at;
  const table=(body,none)=>`<div class="tbl-wrap stick1"><table><thead><tr>${cols.map(c=>`<th>${c[1]}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${cols.length}" class="muted">${none}</td></tr>`}</tbody></table></div>`,arrow=rows.some(r=>/↑$/.test(r.vlan))?'<p class="muted" style="margin:0">↑ means the VLAN is inherited from the zone the shape sits in.</p>':'';
  const cell=(r,k)=>k==='crit'?(r.crit?`<span class="pill${CRIT[r.crit]?' c-'+r.crit:''}">${esc(r.crit)}</span>`:''):esc(r[k]);
  const plain=()=>list.map((r,i)=>`<tr class="click" data-row="${i}">${cols.map(c=>`<td${/^(host|ip|vlan|stride)$/.test(c[0])?' class="mono"':''}>${cell(r,c[0])}</td>`).join('')}</tr>`).join('');
  const body=tab==='inv'?table(plain(),'No assets yet. Add shapes and fill in their Data tab.')+arrow
    :tab==='stride'?`<div class="exgrid exstats">${Object.entries(counts).map(([k,v])=>`<div class="excard"><b class="mono">${k} · ${v}</b><p>${STRIDE_NAMES[k]}</p></div>`).join('')}</div>`+table(plain(),'No elements flagged. Select a shape and tick S, T, R, I, D or E in its Data tab.')
    :table(at.map((r,i)=>`<tr><td class="mono"><a href="${attackURL(r.tech)}" target="_blank" rel="noopener">${r.tech}</a></td><td class="wrapc${r.known?'':' muted'}">${esc(r.name)}</td><td class="wrapc">${r.on.map((x,k)=>`<button class="lnk" data-at="${i}|${k}" title="Go to it on “${esc(pgName(x.pi))}”">${esc(x.label)}</button>`).join('')}</td>${many?`<td class="wrapc">${esc(r.page)}</td>`:''}</tr>`).join(''),'No technique IDs yet. Add IDs like T1059.001 in a shape’s or connector’s Data tab.')+`<p class="muted" style="margin:0">Names from MITRE ATT&amp;CK® ${ATTACK_VERSION}. ${ATTACK_NOTICE} The links open the technique on attack.mitre.org.</p>`;
  const d=openDialog('Reports',`${scopeBar()}<div class="seg" role="group" aria-label="List" style="max-width:480px">${tabs.map(([k,l])=>`<button data-rt="${k}" aria-pressed="${k===tab}">${l}</button>`).join('')}</div><div id="rBody">${body}</div>`,`${listButtons}<button class="btn" data-x>Close</button>`,'wide');
  onScope(d,()=>openReports(tab));onList(d,tab,cols,list);onRows(d,i=>goToItem(list[i].pi,list[i].id));
  d.addEventListener('click',e=>{const t=e.target.closest('[data-rt]');if(t){openReports(t.dataset.rt);document.querySelector(`.dlg [data-rt="${t.dataset.rt}"]`).focus();return;}const a=e.target.closest('[data-at]');if(a){const[i,k]=a.dataset.at.split('|'),x=at[+i].on[+k];goToItem(x.pi,x.id);}});
}

/* ============================== TEMPLATE GALLERY & IMPORT ============================== */
// Template thumbnails, rendered once per session.
const thumbCache={};
// Some templates bring tag groups with them: a picture is built in a diagram of its own, or they would end up in the user's.
function thumb(t){if(thumbCache[t.id])return thumbCache[t.id];const was=doc;doc=newDoc();let p,b,sp;try{p=t.build();doc.pages=[p];b=pageBounds(p);sp=sceneParts(p,true);}finally{doc=was;}return thumbCache[t.id]=`<svg viewBox="${b.x-20} ${b.y-20} ${b.w+40} ${b.h+40}" preserveAspectRatio="xMidYMid meet">${sp.cont}${sp.edges}${sp.nodes}</svg>`;}
// Template picker: add a template as a new page, or replace the current page (keeping its id
// and view). Both are undoable.
function openTemplates(){
  openDialog('Templates',`<div class="tgrid">${TEMPLATES.map(t=>`<div class="tcard"><div class="thumb">${thumb(t)}</div><div class="meta"><b>${esc(t.name)}</b><p>${esc(t.desc)}</p></div><div class="acts"><button class="btn primary" data-tp="${t.id}" data-mode="new">Add as new page</button><button class="btn" data-tp="${t.id}" data-mode="replace">Replace page</button></div></div>`).join('')}</div>`,'');
  $('.tgrid').addEventListener('click',e=>{const b=e.target.closest('[data-tp]');if(!b)return;closeDialog();addTemplate(TEMPLATES.find(x=>x.id===b.dataset.tp),b.dataset.mode);});}
// Import from text: a dialog with an example topology. Keys typed in the box stay in the box
// (except Escape), so editor shortcuts do not fire while typing.
function openFromText(){
  const ex=`# One link per line:  source -> target : label   (chains work too)
# Optional:  name [type] address   and   zone Name CIDR: member, member
fw01 [firewall] 192.168.1.1
internet -> fw01 : WAN
fw01 -> core-sw : trunk
core-sw -> pve01 : 10GbE
core-sw -- nas01
core-sw -- wifi-ap
pve01 -> docker01 -> splunk : syslog
zone Servers 192.168.10.0/24: pve01, nas01, docker01
zone SOC: splunk`;
  openDialog('Import from text or notes',`<p class="muted" style="margin:0">Write one connection per line as <span class="mono">a -> b : label</span>, or paste anything: notes, a list, a table, an ASCII drawing, Mermaid, PlantUML, DOT, D2… Use <span class="mono">--</span> for a link without an arrow. Icons are picked from the names (fw, switch, nas, siem, okta, proxmox…) or from a <span class="mono">[type]</span> you give.</p><textarea id="ftIn" class="mono" rows="12" aria-label="Topology text">${esc(ex)}</textarea><label class="chk"><input type="checkbox" id="ftNew" checked> Put it on a new page</label>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="ftGo">Build diagram</button>`);
  const hint=ex.split('\n').filter(l=>l[0]==='#');   // the two lines that explain the notation are no heading
  $('#ftIn').addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});
  $('#ftGo').onclick=()=>{const txt=$('#ftIn').value;const newPg=$('#ftNew').checked;const T=parseTopology(txt);closeDialog();
    // Text made of sentences goes to the reader for notes, which makes a page of its own. Beside lines of the notation, and on this page,
    // sentences become sticky notes.
    if(MM_HEAD.test(txt)||T.nodes.size&&!T.skipped.length&&(!T.notes.length||!newPg||isTopology(txt))){try{buildFromText(txt,newPg);}catch(err){toast('Couldn’t build that: '+err.message,7000);}}else importText(txt.split('\n').filter(l=>!hint.includes(l)).join('\n'),'');};}
// Text to shapes and icon guessing: defined in jb_import.js.
let guessItem,buildFromText;
