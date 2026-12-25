/*
 * t_more.js — more templates (Purdue model for ICS / OT, incident response per NIST SP 800-61r3,
 * multi-site SD-WAN, cloud landing zone, secure CI/CD pipeline, 555 LED blinker, mind map), a
 * rounded-path geometry guard, and routed links
 */
/* ============================== MORE TEMPLATES ============================== */
TEMPLATES.push(
 {id:'purdue',name:'ICS / OT Purdue model',desc:'Levels 0–5 with an industrial DMZ at 3.5: sensors and actuators, PLCs, HMI/SCADA, historian, DMZ relays, and the enterprise network. Each level is its own VLAN.',build(){
  const b=TB('Purdue model (ICS/OT)',{route:'ortho',arrow:'none'});const{add,link}=b;
  const lv=[['5','L5 · Enterprise','#64748b','150'],['4','L4 · Business','#8162e0','140'],['3.5','L3.5 · IDMZ','#dc4a4a','135'],['3','L3 · Site ops','#3b74e0','130'],['2','L2 · Supervisory','#1f97ab','120'],['1','L1 · Control','#23a06f','110'],['0','L0 · Process','#e0742e','100']];
  const Z={};lv.forEach(([k,n,c,v],i)=>{const z=add('z_swimlane',0,0,n,{box:[40,40+i*150,1180,140],style:{color:c}});z.data={vlan:v,cidr:`10.${v}.0.0/24`,gateway:`10.${v}.0.1`};Z[k]=z;});
  const y=k=>40+lv.findIndex(x=>x[0]===k)*150+75;const I=(id,x,k,l,ip,o={})=>add(id,x,y(k),l,{data:Object.assign({ip,addr:'static'},o)});
  const mail=I('i_sec_email_shield',220,'5','Email',''),it=I('i_compute_desktop',380,'5','Office PCs',''),fwIT=I('i_net_firewall',640,'5','IT firewall','10.150.0.1');
  const erp=I('i_cloud_web',220,'4','ERP / MES','10.140.0.10'),ad=I('i_ident_idp',380,'4','Business directory','10.140.0.5');
  const fw1=I('i_net_firewall',640,'3.5','IDMZ firewall','10.135.0.1',{crit:'critical'}),jump=I('i_compute_terminal',800,'3.5','Remote-access jump host','10.135.0.20',{crit:'high'}),
    patch=I('i_sec_patch_',960,'3.5','Patch / AV relay','10.135.0.30'),mir=I('i_data_db',1110,'3.5','Historian replica','10.135.0.40');
  const hist=I('i_data_db',220,'3','Historian','10.130.0.10',{crit:'high'}),fw2=I('i_net_firewall',640,'3','OT firewall','10.130.0.1',{crit:'critical'}),ews=I('i_compute_desktop',800,'3','Engineering workstation','10.130.0.30',{crit:'high'}),alarm=I('i_compute_server',960,'3','Alarm server','10.130.0.40');
  const hmi=I('i_compute_hmi',380,'2','HMI','10.120.0.20'),scada=I('i_compute_server',640,'2','SCADA server','10.120.0.10',{crit:'critical'}),ids=I('i_sec_ids',960,'2','OT network sensor','10.120.0.50',{notes:'passive, SPAN port'});
  const plc1=I('i_compute_plc',380,'1','PLC line 1','10.110.0.11',{crit:'critical'}),plc2=I('i_compute_plc',640,'1','PLC line 2','10.110.0.12',{crit:'critical'}),rtu=I('i_compute_plc',900,'1','RTU','10.110.0.20');
  const s1=I('i_homelab_sensor',300,'0','Pressure sensor',''),v1=I('i_compute_iot',460,'0','Valve actuator',''),s2=I('i_homelab_sensor',640,'0','Flow meter',''),m1=I('i_compute_iot',900,'0','Pump motor','');
  [s1,v1,s2,m1].forEach(n=>{n.data={notes:'fieldbus / 4-20 mA'};});
  const L=(a,c,o={})=>{const e=link(a,c,o);e.data=Object.assign({routed:true},e.data);return e;};L(it,fwIT,{sp:'e',tp:'w'});L(mail,fwIT,{sp:'e',tp:'w'});L(fwIT,fw1,{sp:'s',tp:'n',preset:'Trunk / uplink'});L(erp,fw1,{sp:'e',tp:'w'});L(ad,fw1,{sp:'e',tp:'w'});
  L(fw1,jump,{sp:'e',tp:'w'});L(jump,patch,{sp:'e',tp:'w'});L(patch,mir,{sp:'e',tp:'w'});L(fw1,fw2,{sp:'s',tp:'n',preset:'Trunk / uplink'});L(hist,mir,{sp:'n',tp:'s',label:'replicate (one-way)',style:{end:'arrow'}});
  L(fw2,ews,{sp:'e',tp:'w'});L(fw2,alarm,{sp:'e',tp:'n'});L(fw2,hist,{sp:'w',tp:'e'});L(fw2,scada,{sp:'s',tp:'n'});L(scada,hmi,{sp:'w',tp:'e'});L(scada,ids,{sp:'e',tp:'w',style:{dash:'4 4'},label:'SPAN'});
  L(scada,plc1,{sp:'s',tp:'n'});L(scada,plc2,{sp:'s',tp:'n'});L(scada,rtu,{sp:'s',tp:'n'});L(plc1,s1,{sp:'s',tp:'n'});L(plc1,v1,{sp:'s',tp:'n'});L(plc2,s2,{sp:'s',tp:'n'});L(rtu,m1,{sp:'s',tp:'n'});
  add('s_note_basic',1380,400,'No direct traffic crosses from Level 4 to Level 3: everything terminates in the IDMZ (jump host, patch relay, historian replica). Each level is its own VLAN; firewalls sit at the IT/IDMZ and IDMZ/OT boundaries.',{w:300,h:150});
  return b.p;}},
 {id:'ir',name:'Incident response (NIST SP 800-61r3)',desc:'Incident response mapped onto the NIST CSF 2.0 Functions, as Rev. 3 of SP 800-61 does: govern and prepare, detect and analyse, respond, recover, and feed lessons back.',build(){
  const b=TB('Incident response (CSF 2.0)',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  const cols=[['Govern','#64748b'],['Identify','#8162e0'],['Protect','#23a06f'],['Detect','#cf8d17'],['Respond','#dc4a4a'],['Recover','#3b74e0']];
  cols.forEach(([n,c],i)=>add('z_column',0,0,n,{box:[40+i*230,40,220,640],style:{color:c}}));const cx=i=>40+i*230+110;
  const T=(i,y,l,id='s_rounded_bpmn_Task')=>add(id,cx(i),y,l,{w:180,h:64});
  const g1=T(0,140,'IR policy, roles, escalation'),g2=T(0,260,'Regulatory & legal obligations'),i1=T(1,140,'Asset & data inventory'),i2=T(1,260,'Risk assessment, crown jewels'),
    p1=T(2,140,'Logging, backups, hardening'),p2=T(2,260,'Playbooks & tabletop exercises'),d1=T(3,140,'Alert / report received','s_servicetask_bpmn'),d2=add('s_gwx_bpmn',cx(3),270,''),d3=T(3,400,'Analyse, scope, declare incident','s_usertask_bpmn'),
    r1=T(4,140,'Contain'),r2=T(4,260,'Preserve evidence, chain of custody'),r3=T(4,380,'Eradicate'),r4=T(4,500,'Notify & report'),c1=T(5,260,'Restore & validate'),c2=T(5,380,'Lessons learned','s_usertask_bpmn'),cl=T(3,560,'Close: benign / false positive');
  const P={preset:'Sequence flow'};const L=(a,c,o)=>link(a,c,Object.assign({},P,o));
  L(d1,d2,{sp:'s',tp:'n'});L(d2,d3,{sp:'s',tp:'n',label:'incident?'});L(d2,cl,{sp:'w',tp:'w',label:'no'});L(d3,r1,{sp:'e',tp:'w'});L(r1,r2,{sp:'s',tp:'n'});L(r2,r3,{sp:'s',tp:'n'});L(r3,r4,{sp:'s',tp:'n'});L(r3,c1,{sp:'e',tp:'w'});L(c1,c2,{sp:'s',tp:'n'});
  L(c2,g1,{sp:'s',tp:'s',label:'improve policy, controls and detections',style:{dash:'6 4'}});L(g1,g2,{sp:'s',tp:'n'});L(i1,i2,{sp:'s',tp:'n'});L(p1,p2,{sp:'s',tp:'n'});
  add('s_note_basic',700,760,'SP 800-61 Rev. 3 (April 2025) supersedes Rev. 2 and places incident response inside CSF 2.0 risk management rather than as a separate four-phase lifecycle.',{w:460,h:80});
  return b.p;}},
 {id:'branch',name:'Multi-site SD-WAN (VLANs per site)',desc:'Headquarters hub with three branches over SD-WAN. Each site reuses VLAN IDs 10/20/30 with its own subnets; the hub breaks out to the internet and the data centre.',build(){
  const b=TB('Multi-site SD-WAN',{route:'ortho',arrow:'none'});const{add,link}=b;b.p.settings.vlanLines=true;
  const hub=add('i_net_hub',700,120,'SD-WAN hub (HQ)',{data:{host:'hq-edge',ip:'10.0.0.1',crit:'critical'}});const inet=add('i_net_globe',460,120,'Internet');const dc=add('i_compute_server',940,120,'HQ data centre',{data:{ip:'10.0.20.10'}});
  link(hub,inet,{sp:'w',tp:'e'});link(hub,dc,{sp:'e',tp:'w'});
  const sites=[['London','11'],['Leeds','12'],['Dublin','13']];
  sites.forEach(([city,n],i)=>{const x0=60+i*460;add('z_site',0,0,`Branch: ${city}`,{box:[x0,300,420,580],style:{color:'#64748b'}});
    const edge=add('i_net_sdwan',x0+210,370,`${city} edge`,{data:{host:`br${n}-edge`,ip:`10.${n}.10.1`}});const sw=add('i_net_switch',x0+210,490,`${city} switch`,{data:{host:`br${n}-sw`,ip:`10.${n}.10.2`,vlan:'10'}});
    link(hub,edge,{sp:'s',tp:'n',preset:'VPN tunnel',label:'IPsec overlay'});const tr=ifNew(edge,{name:'lan0',mode:'trunk',vlans:'10,20,30'});const up=ifNew(sw,{name:'uplink',mode:'trunk',vlans:'10,20,30'});link(edge,sw,{sp:'s',tp:'n',data:{sif:tr.id,tif:up.id}});
    [['10','Staff','i_compute_desktop'],['20','Voice','i_compute_ipphone'],['30','Guest','i_compute_phone']].forEach(([v,nm,ic],k)=>{const z=add('z_vlan',0,0,nm,{box:[x0+15+k*133,660,125,200],style:{color:CB_PAL[k],tag:`VLAN ${v}`}});z.data={vlan:v,cidr:`10.${n}.${v}.0/24`,gateway:`10.${n}.${v}.1`};
      const h=add(ic,x0+77+k*133,760,nm,{data:{ip:`10.${n}.${v}.${k?50:21}`}});const p=ifNew(sw,{name:'ge'+(k+1),mode:'access',vlan:v});link(sw,h,{sp:'s',tp:'n',data:{sif:p.id}});});});
  add('s_note_basic',1460,420,'The same VLAN IDs repeat at every site, but each site has its own subnets (10.11.x, 10.12.x, 10.13.x). Tags group by VLAN; the network report keeps subnets per page and zone.',{w:280,h:140});
  return b.p;}},
 {id:'landingzone',name:'Cloud landing zone (multi-account)',desc:'Organisation root with security, infrastructure, workload and sandbox accounts; central audit logging, a network hub, and guardrails applied from the top.',build(){
  const b=TB('Cloud landing zone',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  const org=add('z_ca_account',0,0,'Organisation (management account)',{box:[20,20,1380,800]});const root=add('i_cloudarch_account',700,90,'Org root · guardrails',{data:{notes:'preventive policies + detective rules'}});
  const ous=[['Security','#dc4a4a',60],['Infrastructure','#3b74e0',400],['Workloads','#23a06f',740],['Sandbox','#cf8d17',1080]];
  ous.forEach(([n,c,x])=>add('z_group',0,0,`OU: ${n}`,{box:[x,170,300,630],style:{color:c}}));
  const acct=(x,y,n,c)=>add('z_ca_account',0,0,n,{box:[x,y,260,y<300?280:240],style:{color:c}});
  acct(80,220,'Log archive','#dc4a4a');acct(80,540,'Security tooling','#dc4a4a');acct(420,220,'Network hub','#3b74e0');acct(420,540,'Shared services','#3b74e0');acct(760,220,'Production','#23a06f');acct(760,540,'Development','#23a06f');acct(1100,220,'Sandbox','#cf8d17');
  const logs=add('i_cloudarch_bucket',210,300,'Immutable log bucket',{data:{crit:'critical'}}),aud=add('i_cloudarch_cloudlog',210,435,'Org audit trail'),cspm=add('i_cloudarch_shieldcheck',150,660,'Posture (CSPM)'),siem=add('i_soc_siem',280,660,'SIEM');
  const tgw=add('i_cloudarch_hub',550,300,'Transit hub'),egr=add('i_cloudarch_natinst',550,435,'Central egress'),dns=add('i_cloudarch_dns',490,660,'Private DNS'),idp=add('i_ident_idp',620,660,'SSO / IdP');
  const app=add('i_cloudarch_container',830,330,'App services'),db=add('i_cloudarch_db',960,330,'Managed DB'),dev=add('i_cloudarch_container',890,660,'Dev services'),sb=add('i_cloudarch_lambda',1230,330,'Experiments');
  const L=(a,c,o={})=>link(a,c,o);L(aud,logs,{sp:'n',tp:'s'});L(app,tgw,{sp:'w',tp:'e'});L(dev,tgw,{sp:'w',tp:'e'});L(tgw,egr,{sp:'s',tp:'n'});L(app,db,{sp:'e',tp:'w',preset:'Encrypted (TLS)'});
  L(logs,siem,{sp:'e',tp:'n',label:'forward'});L(cspm,siem,{sp:'e',tp:'w'});[app,dev,sb,tgw].forEach(n=>L(n,aud,{sp:'n',tp:'e',style:{dash:'4 4'},label:''}));L(root,idp,{sp:'s',tp:'n',style:{dash:'5 4'},label:'identity'});
  add('s_note_basic',1480,300,'Every account sends audit logs to the log-archive account (write-once). Workloads reach the internet only through the hub’s central egress. Sandbox is outside the hub and has spend limits.',{w:260,h:150});
  return b.p;}},
 {id:'cicd',name:'Secure CI/CD pipeline',desc:'Commit to production with security gates: secrets scan, SAST and dependency checks, image scan and signing, policy gate, staged deploy, and telemetry to the SIEM.',build(){
  const b=TB('Secure CI/CD',{route:'ortho',arrow:'arrow'});const{add,link}=b;
  add('z_column',0,0,'Develop',{box:[20,40,260,520],style:{color:'#8162e0'}});add('z_column',0,0,'Build & verify',{box:[300,40,560,520],style:{color:'#3b74e0'}});add('z_column',0,0,'Release',{box:[880,40,300,520],style:{color:'#23a06f'}});add('z_column',0,0,'Run',{box:[1200,40,300,520],style:{color:'#cf8d17'}});
  const dev=add('i_ident_user',150,160,'Developer'),ide=add('i_cloud_code',150,300,'Pre-commit hooks'),repo=add('i_cloud_git',150,440,'Repository',{data:{notes:'branch protection, signed commits'}});
  const ci=add('i_cloud_cicd',420,160,'CI runner'),sec=add('i_sec_vulnscan',580,160,'Secrets scan'),sast=add('i_sec_vulnscan',740,160,'SAST'),sca=add('i_sec_vulnscan',740,300,'Dependency / SCA'),img=add('i_cloud_container',580,300,'Build image'),scan=add('i_sec_vulnscan',420,300,'Image scan'),sbom=add('s_document_flow',420,440,'SBOM',{w:110,h:64});
  const sign=add('i_ident_key',960,160,'Sign artefact'),reg=add('i_cloudarch_registry',960,300,'Registry'),gate=add('s_gwx_bpmn',1110,300,''),pol=add('i_sec_policy',1110,160,'Policy gate',{data:{notes:'signed, no critical CVEs, approvals'}});
  const stg=add('i_cloud_cluster',1300,160,'Staging'),prd=add('i_cloud_cluster',1300,300,'Production',{data:{crit:'critical'}}),siem=add('i_soc_siem',1300,440,'SIEM');
  const L=(a,c,o={})=>link(a,c,o);L(dev,ide,{sp:'s',tp:'n'});L(ide,repo,{sp:'s',tp:'n'});L(repo,ci,{sp:'e',tp:'w',label:'push / PR'});L(ci,sec,{sp:'e',tp:'w'});L(sec,sast,{sp:'e',tp:'w'});L(sast,sca,{sp:'s',tp:'n'});L(sca,img,{sp:'w',tp:'e'});L(img,scan,{sp:'w',tp:'e'});L(scan,sbom,{sp:'s',tp:'n'});
  L(img,sign,{sp:'n',tp:'w',label:'pass'});L(sign,reg,{sp:'s',tp:'n'});L(reg,gate,{sp:'e',tp:'w'});L(pol,gate,{sp:'s',tp:'n',style:{dash:'4 4'}});L(gate,stg,{sp:'n',tp:'w',label:'allow'});L(stg,prd,{sp:'s',tp:'n',label:'promote'});
  L(gate,dev,{sp:'s',tp:'s',label:'block → fix',style:{stroke:'#dc4a4a',dash:'6 4'}});L(prd,siem,{sp:'s',tp:'n',label:'runtime + deploy logs'});L(ci,siem,{sp:'s',tp:'w',style:{dash:'4 4'},label:'pipeline audit'});
  return b.p;}},
 {id:'555',name:'555 LED blinker (astable)',desc:'NE555 in astable mode flashing an LED at about 1 Hz, with the timing maths from the datasheet.',build(){
  const b=TB('555 blinker',{route:'ortho',arrow:'none',gridSize:10,grid:'dots'});const{add,link}=b;const N=typeof doc!=='undefined'&&doc?ensureGroup('Nets',{multi:false,chips:false,legend:true},[['5V','#dc4a4a'],['3V3','#e0742e'],['GND','#64748b'],['GPIO','#23a06f']]):{};
  const W=(a,c,sp,tp,net)=>{const e=link(a,c,{sp,tp,preset:'Wire'});if(N[net])e.tags=[N[net]];return e;};
  const u=add('s_ic_circuit',500,300,'U1\nNE555',{w:160,h:100});chipPins(add,u,['GND','TRIG','OUT','RESET'],['CTRL','THR','DIS','VCC']);
  const vcc=add('s_vcc_circuit',700,90,'+5V'),j=add('s_junction_circuit',700,150,'');const ra=add('s_resistor_circuit',760,200,'RA\n1 kΩ');ra.rot=90;const jd=add('s_junction_circuit',760,250,'');
  const rb=add('s_resistor_circuit',760,330,'RB\n68 kΩ');rb.rot=90;const jt=add('s_junction_circuit',760,390,'');const c1=add('s_cap_pol_circuit',760,450,'C1\n10 µF');c1.rot=90;const g1=add('s_ground_circuit',760,520,'');
  const c2=add('s_capacitor_circuit',660,420,'C2\n10 nF');c2.rot=90;const g2=add('s_ground_circuit',660,490,'');const g0=add('s_ground_circuit',360,420,'');
  const r3=add('s_resistor_circuit',300,350,'R3\n330 Ω');const d=add('s_led_circuit',190,350,'D1');d.style.flipH=true;const g3=add('s_ground_circuit',120,420,'');
  W(vcc,j,'s','n','5V');W(j,u,'w','p8','5V');W(j,ra,'e','w','5V');W(u,j,'p4','w','5V');W(ra,jd,'e','n','GPIO');W(jd,u,'w','p7','GPIO');W(jd,rb,'s','w','GPIO');W(rb,jt,'e','n','GPIO');W(jt,u,'w','p6','GPIO');W(jt,u,'w','p2','GPIO');
  W(jt,c1,'s','w','GPIO');W(c1,g1,'e','n','GND');W(u,c2,'p5','w','GPIO');W(c2,g2,'e','n','GND');W(u,g0,'p1','n','GND');W(u,r3,'p3','e','GPIO');W(r3,d,'w','e','GPIO');W(d,g3,'w','n','GND');
  const tb=add('t_table',1050,250,'Timing (NE555 datasheet)',{w:330,h:144});tb.cells=[['Quantity','Formula','Value'],['High time','0.693 (RA + RB) C1','≈ 0.48 s'],['Low time','0.693 · RB · C1','≈ 0.47 s'],['Frequency','1.44 / ((RA + 2RB) C1)','≈ 1.05 Hz'],['Duty cycle','(RA + RB) / (RA + 2RB)','≈ 50 %']];
  add('s_note_basic',1050,470,'TRIG (2) and THR (6) are tied to the timing capacitor; RESET (4) to VCC; CTRL (5) decoupled with 10 nF. Raise C1 to slow the blink.',{w:330,h:90});
  return b.p;}},
 {id:'mindmap',name:'Mind map',desc:'A central idea with branches and leaves, curved connectors and colour per branch. Good for brainstorming, threat-modelling workshops or planning.',build(){
  const b=TB('Mind map',{route:'curved',arrow:'none',grid:'none'});const{add,link}=b;const c=add('s_ellipse_basic',700,400,'Threat-model workshop',{w:220,h:100,style:{fill:'#56657d',stroke:'none',text:'#ffffff',bold:true,fs:15}});
  const br=[['Assets','#3b74e0',[['Customer data'],['Payment flow'],['Admin portal']]],['Entry points','#e0742e',[['Public API'],['SSO login'],['Vendor VPN']]],['Threats','#dc4a4a',[['Credential stuffing'],['Supply-chain update'],['Insider misuse']]],['Controls','#23a06f',[['MFA everywhere'],['Signed releases'],['Least privilege']]],['Actions','#8162e0',[['Owner per risk'],['Detections backlog'],['Re-review in Q3']]]];
  br.forEach(([n,col,leaves],i)=>{const a=-Math.PI/2+i*2*Math.PI/br.length;const bx=700+Math.cos(a)*300,by=400+Math.sin(a)*230;const node=add('s_rounded_basic',bx,by,n,{w:150,h:50,style:{fill:col,stroke:'none',text:'#ffffff',bold:true,rx:25}});link(c,node,{style:{stroke:col,sw:3}});
    leaves.forEach(([l],k)=>{const a2=a+(k-1)*.42;const lx=700+Math.cos(a2)*520,ly=400+Math.sin(a2)*360;const lf=add('s_rounded_basic',lx,ly,l,{w:150,h:40,style:{fill:'none',stroke:col,rx:20}});link(node,lf,{style:{stroke:col,sw:1.75}});});});
  return b.p;}});
// Gallery categories for the new templates.
for(const[c,ids]of[['net',['purdue','branch']],['sec',['purdue','ir','cicd']],['cloud',['landingzone']],['sw',['cicd']],['biz',['ir','mindmap']],['elec',['555']]])TPL_CATS.find(x=>x[0]===c)[2].push(...ids);
/* geometry guard: drop repeated points before rounding corners (a zero-length segment made NaN paths when two ends lined up exactly) */
const _rpth0=roundedPath;roundedPath=function(pts,r){const q=[];for(const p of pts){if(!isFinite(p.x)||!isFinite(p.y))continue;const l=q[q.length-1];if(!l||Math.hypot(p.x-l.x,p.y-l.y)>.01)q.push(p);}
  if(q.length<2)return _rpth0(pts.filter(p=>isFinite(p.x)&&isFinite(p.y)),r);return _rpth0(q,r);};
/* routed / logical links carry no VLAN; routing devices with no interface picked are not treated as access ports */
// Icon types that route rather than switch. A link to one of these without a chosen interface is
// treated as routed instead of being flagged as a VLAN mismatch.
const ROUTERISH=new Set(['firewall','ngfw','router','sdwan','hub','vpn','igw','natgw','vpngw','natinst','homerouter','lb','waf']);
// Icon types that switch traffic for many VLANs. The VLAN recorded on one of these is its management
// VLAN, so without a chosen interface the link takes the other end's VLAN and is not a mismatch.
const SWITCHISH=new Set(['switch','coreswitch','ap','mesh','hypervisor','containers']);
const isSwitchish=n=>!!n&&((n.kind==='icon'&&SWITCHISH.has(n.type))||['switch','ap'].includes(n.data&&n.data.role));
// Links marked "routed / logical" (data.routed) carry no VLAN unless one is set explicitly, and nor do a power cord, a
// serial cable or a tunnel (data.medium).
const NO_VLAN=new Set(['power','console','vpn','logical']);
const _eNet0=edgeNet;edgeNet=function(e,p=pg()){if(e.data&&(e.data.routed||NO_VLAN.has(e.data.medium))&&!e.data.vlan){const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);return{sI:ifById(a,e.data?.sif),tI:ifById(b,e.data?.tif),a,b,A:null,B:null,vlans:null,trunk:false,mismatch:null,explicit:false,text:e.data.routed||e.data.medium==='vpn'||e.data.medium==='logical'?'routed':''};}
  const r=_eNet0(e,p);if(r.explicit)return r;
  // An interface or a port with settings of its own (set) says what the cable carries; the VLAN of a whole router or
  // switch does not. So when one end is set and the other one is such a device, the first one counts.
  const set=x=>!!x&&x.set.size>0&&(x.src==='if'||x.src==='port'),vague=(n,x)=>!!n&&!set(x)&&(n.kind==='icon'&&ROUTERISH.has(n.type)||isSwitchish(n)),known=set(r.A)?r.A:set(r.B)?r.B:null;
  if(known&&(vague(r.a,r.A)||vague(r.b,r.B))){r.mismatch=null;r.vlans=known.set;r.trunk=known.trunk;r.text=vlansText(known.set,known.trunk);return r;}
  if(!r.mismatch||r.trunk)return r;
  if((r.a&&r.a.kind==='icon'&&ROUTERISH.has(r.a.type)&&!r.sI)||(r.b&&r.b.kind==='icon'&&ROUTERISH.has(r.b.type)&&!r.tI)){r.mismatch=null;r.vlans=null;r.text='routed';}
  if(r.mismatch&&!known&&(isSwitchish(r.a)||isSwitchish(r.b))){const both=isSwitchish(r.a)&&isSwitchish(r.b);const host=isSwitchish(r.a)?r.b:r.a;const v=both?'':[...parseVlans(netOf(host,p).vlan||'')][0]||'';r.mismatch=null;r.vlans=v?new Set([v]):null;r.text=v?`VLAN ${v}`:'';}
  // Two hosts in different subnets with no interface or port chosen, or a link that names a flow: an application flow
  // that crosses a router somewhere, not a cable between two access ports.
  if(r.mismatch&&!known&&r.a&&r.b&&!/^p\d/.test(e.s.port||'')&&!/^p\d/.test(e.t.port||'')){const za=netZoneOf(r.a,p),zb=netZoneOf(r.b,p);if(e.data?.flow||za&&zb&&za!==zb){r.mismatch=null;r.vlans=null;r.text='routed';}}
  return r;};
// Connector Data tab: a "Routed / logical link" checkbox above the VLAN field.
const _eis0=edgeIfSection;edgeIfSection=function(e){const h=_eis0(e);return h.replace('</div>\n    <div class="fld"><span>VLANs on this link</span>',`</div><label class="chk"><input type="checkbox" data-eroute ${e.data?.routed?'checked':''}> Routed / logical link (carries no VLAN)</label>\n    <div class="fld"><span>VLANs on this link</span>`);};
$('#propBody').addEventListener('change',ev=>{const el=ev.target;if(el.dataset.eroute==null)return;const e=selEdges()[0];if(!e)return;e.data=e.data||{};if(el.checked)e.data.routed=true;else delete e.data.routed;commit();requestRender();renderProps();});
