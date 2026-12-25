/*
 * s_samples.js — sample diagrams: an office network with six VLANs and an ESP32 sensor board
 * schematic (with the charts template they are also what a first launch shows, see i_init.js)
 *
 * The office sample exercises most of the network model: zones with VLANs and subnets, a
 * router-on-a-stick firewall with sub-interfaces, trunks and access ports, tag groups and
 * criticality. The sensor board exercises the circuit library and numbered IC pins.
 */
/* ============================== SAMPLE DIAGRAMS (also the first-launch defaults) ============================== */
// Find or create a user tag group by name and make sure the named tags exist in it; returns
// tag name -> tag id. Running a template twice reuses the same group and tags.
function ensureGroup(name,opts,tags){let g=TG().find(x=>x.name===name&&x.kind==='tag');if(!g){g=newGroup(name);Object.assign(g,opts||{});}
  const ids={};for(const[n,c]of tags){let t=g.tags.find(x=>x.name===n);if(!t){t={id:uid(),name:n,color:c||'',hidden:false};g.tags.push(t);}ids[n]=t.id;}return ids;}
// Pin labels down both sides of an IC symbol, matching the numbered pin positions used for
// connections (portSpec in o_shapes.js).
const chipPins=(add,u,left,right)=>{const bl=u.x+u.w*.16,br=u.x+u.w*.84,cnt=Math.max(2,Math.floor((u.h-16)/20)),st=(u.h-28)/(cnt-1);left.forEach((l,i)=>l&&pinLabel(add,bl+31,u.y+14+i*st,l,'left'));right.forEach((l,i)=>l&&pinLabel(add,br-31,u.y+14+(cnt-1-i)*st,l,'right'));};
const pinLabel=(add,x,y,txt,align)=>{const n=add('s_text_basic',x,y,txt,{w:58,h:14});Object.assign(n.style,{fs:9,font:'mono',align,bold:false,text:'auto'});n.locked=true;return n;};
TEMPLATES.push(
 {id:'office',name:'Office network (6 VLANs)',desc:'Router-on-a-stick firewall, core switch with trunks and access ports, a Wi-Fi AP trunking three networks, a Proxmox host with a VLAN-aware bridge, and an IP phone with a voice VLAN.',build(){
  const b=TB('Office network (6 VLANs)',{route:'ortho',arrow:'none'});const{add,link}=b;b.p.settings.vlanLines=true;
  const V=[['10','Management','#3b74e0',[40,380,560,230]],['20','Servers','#23a06f',[800,380,560,230]],['30','Staff','#8162e0',[40,820,300,230]],['60','Voice','#1f97ab',[360,820,320,230]],['40','IoT','#e0742e',[720,820,300,230]],['50','Guest Wi-Fi','#64748b',[1040,820,320,230]]];
  const Z={};for(const[v,n,c,box]of V){const z=add('z_vlan',0,0,n,{box,style:{color:c,tag:`VLAN ${v} · 10.0.${v}.0/24`}});z.data={vlan:v,cidr:`10.0.${v}.0/24`,gateway:`10.0.${v}.1`,dns:'10.0.20.10',dhcp:v==='10'||v==='20'?'':`10.0.${v}.100 - 10.0.${v}.199`};Z[v]=z;}
  const inet=add('i_net_globe',700,-40,'Internet'),isp=add('i_net_router',700,90,'ISP router',{data:{owner:'ISP'}});
  const fw=add('i_net_firewall',700,230,'Firewall',{data:{host:'fw01',ip:'203.0.113.2',gateway:'203.0.113.1',addr:'static',crit:'critical',ports:'443/admin (mgmt VLAN only)'}});
  const sw=add('i_net_coreswitch',700,700,'Core switch',{data:{host:'sw-core',ip:'10.0.10.2',vlan:'10',gateway:'10.0.10.1',addr:'static'}});
  const ap=add('i_net_ap',200,500,'Wi-Fi AP',{data:{host:'ap01',ip:'10.0.10.30',addr:'static'}});const jump=add('i_compute_terminal',440,500,'Jump host',{data:{host:'jump01',ip:'10.0.10.20',addr:'static',crit:'high'}});
  const pve=add('i_compute_hypervisor',900,470,'Proxmox host',{data:{host:'pve01',ip:'10.0.10.11',vlan:'10,20',addr:'static',crit:'high'}});
  const vms=[['dc01','10.0.20.10','Directory + DNS'],['web01','10.0.20.20','Intranet'],['siem01','10.0.20.30','Log collector']].map(([h,ip,l],i)=>add('i_compute_vm',1040+i*110,550,l,{data:{host:h,ip,addr:'static'}}));
  const cm=add('i_compute_server',440,930,'Call manager',{data:{host:'pbx01',ip:'10.0.60.5',addr:'static'}});const ph=add('i_compute_ipphone',600,930,'IP phone',{data:{host:'phone-101',ip:'10.0.60.101',vlan:'60,30',addr:'dhcp'}});
  const ws=add('i_compute_desktop',120,930,'Workstation',{data:{host:'ws-101',ip:'10.0.30.101',addr:'dhcp'}});const lap=add('i_compute_laptop',270,930,'Laptop (Wi-Fi)',{data:{ip:'DHCP'}});
  const nvr=add('i_homelab_nvr',800,930,'NVR',{data:{host:'nvr01',ip:'10.0.40.10',addr:'static'}});const cam=add('i_compute_camera',940,930,'Camera',{data:{ip:'10.0.40.21',addr:'static'}});
  const gst=add('i_compute_phone',1130,930,'Guest phone',{data:{ip:'DHCP'}});const gl=add('i_compute_laptop',1280,930,'Guest laptop',{data:{ip:'DHCP'}});
  const F=(n,o)=>ifNew(n,o);
  const wan=F(fw,{name:'igb0',mode:'routed',ip:'203.0.113.2/30',note:'WAN'});const lan=F(fw,{name:'igb1',mode:'trunk',vlans:'10,20,30,40,50,60',note:'LAN trunk, one sub-interface per VLAN'});
  for(const[v,n]of V)F(fw,{name:'igb1.'+v,mode:'routed',vlan:v,parent:lan.id,ip:`10.0.${v}.1/24`,note:n+' gateway'});
  const te1=F(sw,{name:'te1',mode:'trunk',vlans:'10,20,30,40,50,60',note:'uplink to firewall'});const P={};
  [['ge1','trunk','10','10,30,40,50','to AP: management untagged, SSIDs tagged'],['ge2','trunk','10','10,20','to pve01 eno1'],['ge3','trunk','30','30,60','access 30 + voice VLAN 60 (phone, PC behind it)'],['ge4','access','40','','NVR'],['ge5','access','40','','camera'],['ge6','access','10','','jump host'],['ge7','access','60','','call manager']]
    .forEach(([n,m,v,vs,note])=>P[n]=F(sw,{name:n,mode:m,vlan:v,vlans:vs,note}));
  const apE=F(ap,{name:'eth0',mode:'trunk',vlan:'10',vlans:'10,30,40,50',note:'native 10 = AP management'});const ssid={};[['Staff','30'],['IoT','40'],['Guest','50']].forEach(([s,v])=>ssid[v]=F(ap,{name:'ssid-'+s.toLowerCase(),mode:'access',vlan:v,parent:apE.id,note:'Wi-Fi network “'+s+'”'}));
  const eno=F(pve,{name:'eno1',mode:'trunk',vlans:'10,20',vlan:'10'});const br=F(pve,{name:'vmbr0',mode:'bridge',vlans:'10,20',vlan:'10',parent:eno.id,ip:'10.0.10.11/24',note:'bridge-vlan-aware yes; VMs tagged 20'});
  const L=(a,c,o)=>link(a,c,Object.assign({},o));
  L(inet,isp,{sp:'s',tp:'n'});L(isp,fw,{sp:'s',tp:'n',data:{tif:wan.id}});L(fw,sw,{sp:'s',tp:'n',preset:'Trunk / uplink',label:'802.1Q trunk',data:{sif:lan.id,tif:te1.id}});
  L(sw,ap,{sp:'w',tp:'s',data:{sif:P.ge1.id,tif:apE.id}});L(sw,jump,{sp:'w',tp:'s',data:{sif:P.ge6.id}});L(sw,pve,{sp:'e',tp:'s',data:{sif:P.ge2.id,tif:eno.id}});
  vms.forEach(vm=>L(pve,vm,{sp:'e',tp:'n',data:{sif:br.id}}));L(sw,cm,{sp:'s',tp:'n',data:{sif:P.ge7.id}});L(sw,ph,{sp:'s',tp:'n',data:{sif:P.ge3.id}});L(ph,ws,{sp:'s',tp:'s'});
  L(sw,nvr,{sp:'s',tp:'n',data:{sif:P.ge4.id}});L(sw,cam,{sp:'s',tp:'n',data:{sif:P.ge5.id}});
  L(ap,lap,{sp:'s',tp:'n',preset:'Wireless',data:{sif:ssid['30'].id}});L(ap,gst,{sp:'s',tp:'n',preset:'Wireless',data:{sif:ssid['50'].id}});L(ap,gl,{sp:'s',tp:'n',preset:'Wireless',data:{sif:ssid['50'].id}});
  const ipp=add('t_ipplan',1660,240,'IP plan',{w:470,h:200});ipp.cells=[['VLAN','Name','Subnet','Gateway','Trust'],['10','Management','10.0.10.0/24','10.0.10.1','Restricted'],['20','Servers','10.0.20.0/24','10.0.20.1','Trusted'],['30','Staff','10.0.30.0/24','10.0.30.1','Trusted'],['40','IoT','10.0.40.0/24','10.0.40.1','Restricted'],['50','Guest Wi-Fi','10.0.50.0/24','10.0.50.1','Untrusted'],['60','Voice','10.0.60.0/24','10.0.60.1','Trusted']];ipp.h=ipp.cells.length*28+4;
  const fwr=add('t_fwrules',1660,560,'Inter-VLAN policy',{w:470});fwr.cells=[['#','Source','Destination','Port','Action'],['1','Staff (30)','Servers (20)','TCP 443, 445, 53','Allow'],['2','Voice (60)','Call manager','UDP 5060, RTP','Allow'],['3','IoT (40)','NVR only','RTSP 554','Allow'],['4','Guest (50)','Internet only','Any','Allow'],['5','Mgmt (10)','Any','SSH, HTTPS','Admins only'],['6','Any','Any','Any','Deny (log)']];fwr.h=fwr.cells.length*28+4;
  add('s_note_basic',1660,820,'Trunks carry several VLANs (thick lines). The phone port is access VLAN 30 with voice VLAN 60: the phone tags voice, the PC behind it stays untagged in 30. Proxmox’s vmbr0 is VLAN-aware; each VM’s NIC carries tag 20.',{w:470,h:110});
  if(typeof doc!=='undefined'&&doc){const T=ensureGroup('Trust level',{multi:false,chips:true,legend:true},[['Trusted','#23a06f'],['Restricted','#cf8d17'],['Untrusted','#dc4a4a']]);
    const t={'10':'Restricted','20':'Trusted','30':'Trusted','40':'Restricted','50':'Untrusted','60':'Trusted'};for(const v in Z)Z[v].tags=[T[t[v]]];}
  return b.p;}},
 {id:'sensorboard',name:'ESP32 sensor board (schematic)',desc:'USB 5 V through a fuse and diode to a 3.3 V LDO, an ESP32 module with EN/BOOT circuitry and a status LED, and a BME280 on I²C with pull-ups. Wires are tagged by net so you can highlight one.',build(){
  const b=TB('ESP32 sensor board',{route:'ortho',arrow:'none',gridSize:10,grid:'dots'});const{add,link}=b;const p=b.p;
  add('z_group',0,0,'Power: USB 5 V → 3.3 V',{box:[20,0,600,340],style:{color:'#dc4a4a'}});add('z_group',0,0,'MCU: ESP32-WROOM-32E module',{box:[640,0,500,540],style:{color:'#3b74e0'}});add('z_group',0,0,'Sensor: BME280 on I²C',{box:[1160,0,480,500],style:{color:'#23a06f'}});
  const N=typeof doc!=='undefined'&&doc?ensureGroup('Nets',{multi:false,chips:false,legend:true},[['5V','#dc4a4a'],['3V3','#e0742e'],['GND','#64748b'],['I²C SCL','#3b74e0'],['I²C SDA','#1f97ab'],['EN / BOOT','#8162e0'],['GPIO','#23a06f']]):{};
  const W=(a,c,sp,tp,net)=>{const e=link(a,c,{sp,tp,preset:'Wire'});if(N[net])e.tags=[N[net]];return e;};
  const vcc=(x,y,l='+3V3',rot=0)=>{const n=add('s_vcc_circuit',x,y,l);n.rot=rot;return n;},gnd=(x,y)=>add('s_ground_circuit',x,y,'');
  const val=(n,v)=>{n.data={value:v};n.label=n.label+'\n'+v;return n;};
  // power
  const j1=add('s_header_circuit',70,150,'J1 USB\nVBUS · GND',{h:40});j1.data={value:'VBUS / GND'};
  const f1=val(add('s_fuse_circuit',170,140,'F1'),'500 mA PTC');const d1=val(add('s_diode_circuit',270,140,'D1'),'Schottky');const j5=add('s_junction_circuit',340,140,'');
  const u1=add('s_ic_circuit',455,156,'U1\nLDO',{w:150,h:60});chipPins(add,u1,['VIN','GND'],['','VOUT']);
  const c1=val(add('s_capacitor_circuit',340,200,'C1'),'10 µF');c1.rot=90;const g1=gnd(340,270),g2=gnd(380,240);
  const j3=add('s_junction_circuit',560,140,'');const v3=vcc(560,80);const c2=val(add('s_capacitor_circuit',560,200,'C2'),'22 µF');c2.rot=90;const g3=gnd(560,270);const gj=gnd(140,240);
  W(j1,f1,'p1','w','5V');W(f1,d1,'e','w','5V');W(d1,j5,'e','w','5V');W(j5,u1,'e','p1','5V');W(j5,c1,'s','w','5V');W(c1,g1,'e','n','GND');W(u1,g2,'p2','n','GND');
  W(u1,j3,'p4','w','3V3');W(v3,j3,'s','n','3V3');W(j3,c2,'s','w','3V3');W(c2,g3,'e','n','GND');W(j1,gj,'p2','n','GND');
  // MCU: 22-pin view of the module (DIP numbering: 1-11 down the left, 12-22 up the right)
  const u2=add('s_ic_circuit',890,300,'U2',{w:170,h:240});const L2=['3V3','EN','IO34','IO35','IO32','IO33','IO25','IO26','IO27','IO14','GND'],R2=['IO0','IO2','IO4','IO5','IO18','IO19','IO21','RX','TX','IO22','IO23'];
  chipPins(add,u2,L2,R2);
  const pin=l=>{const i=L2.indexOf(l);return i>=0?'p'+(i+1):'p'+(12+R2.indexOf(l));};
  const v2=vcc(815,130);W(v2,u2,'s',pin('3V3'),'3V3');const g4=gnd(790,440);W(u2,g4,pin('GND'),'n','GND');
  const jen=add('s_junction_circuit',770,215,'');const r1=val(add('s_resistor_circuit',770,155,'R1'),'10 kΩ');r1.rot=90;const ve=vcc(770,90);
  const c3=val(add('s_capacitor_circuit',770,280,'C3'),'1 µF');c3.rot=90;const g5=gnd(770,350);const sw1=val(add('s_pushbutton_circuit',700,215,'SW1'),'EN / reset');const g6=gnd(650,270);
  W(ve,r1,'s','w','3V3');W(r1,jen,'e','n','EN / BOOT');W(jen,u2,'e',pin('EN'),'EN / BOOT');W(jen,c3,'s','w','EN / BOOT');W(c3,g5,'e','n','GND');W(sw1,jen,'e','w','EN / BOOT');W(sw1,g6,'w','n','GND');
  const sw2=val(add('s_pushbutton_circuit',1020,406,'SW2'),'BOOT (IO0)');const g7=gnd(1080,450);W(u2,sw2,pin('IO0'),'w','EN / BOOT');W(sw2,g7,'e','n','GND');
  const r3=val(add('s_resistor_circuit',1000,345,'R3'),'330 Ω');const d2=val(add('s_led_circuit',1080,345,'D2'),'status');const g8=gnd(1120,400);
  W(u2,r3,pin('IO2'),'w','GPIO');W(r3,d2,'e','w','GPIO');W(d2,g8,'e','n','GND');
  // sensor
  const u3=add('s_ic_circuit',1455,240,'U3',{w:170,h:100});const L3=['SCK','SDI','SDO','GND'],R3=['GND','CSB','VDDIO','VDD'];
  chipPins(add,u3,L3,R3);
  const jscl=add('s_junction_circuit',1230,215,''),jsda=add('s_junction_circuit',1290,279,'');const r4=val(add('s_resistor_circuit',1230,150,'R4'),'4.7 kΩ');r4.rot=90;const v4=vcc(1230,70);
  const r5=val(add('s_resistor_circuit',1290,350,'R5'),'4.7 kΩ');r5.rot=90;const v5=vcc(1290,430,'',180);const v5l=add('s_text_basic',1290,468,'+3V3',{w:50,h:16});Object.assign(v5l.style,{fs:12,bold:false});
  W(u2,jscl,pin('IO22'),'w','I²C SCL');W(jscl,u3,'e','p1','I²C SCL');W(v4,r4,'s','w','3V3');W(r4,jscl,'e','n','I²C SCL');
  W(u2,jsda,pin('IO21'),'w','I²C SDA');W(jsda,u3,'e','p2','I²C SDA');W(jsda,r5,'s','w','I²C SDA');W(r5,v5,'e','s','3V3');
  const g9=gnd(1390,330);W(u3,g9,'p3','n','GND');W(u3,g9,'p4','n','GND');const g10=gnd(1560,330);W(u3,g10,'p5','n','GND');const v6=vcc(1560,140);W(u3,v6,'p8','s','3V3');W(u3,v6,'p7','s','3V3');W(u3,v6,'p6','s','3V3');
  add('s_note_basic',1400,520,'SDO to GND selects I²C address 0x76 (tie to VDDIO for 0x77). CSB high keeps the BME280 in I²C mode. R4/R5 are the bus pull-ups to 3V3.',{w:440,h:90});
  add('s_note_basic',890,600,'Hold SW2 (BOOT, IO0 low) and press SW1 (EN) to enter firmware download mode. R1 + C3 delay EN at power-up. LED current ≈ (3.3 V − 2.0 V) / 330 Ω ≈ 4 mA.',{w:480,h:90});
  add('s_note_basic',320,420,'Power: VBUS → PTC fuse → Schottky (reverse protection) → LDO → 3V3 rail. C1/C2 are the LDO input/output capacitors; check your regulator’s datasheet for values.',{w:500,h:90});
  return p;}});
// List the samples in the template gallery categories.
TPL_CATS.find(c=>c[0]==='net')[2].push('office');TPL_CATS.find(c=>c[0]==='elec')[2].push('sensorboard');
/* Help → Add example pages: brings the samples into an existing document without replacing anything */
// Help > Add example pages: append the office, sensor board and charts samples to the open
// document as new pages (nothing is replaced).
function addExamplePages(){const ids=['office','sensorboard','charts'];let k=0;for(const id of ids){const t=TEMPLATES.find(x=>x.id===id);if(!t)continue;const p=t.build();doc.pages.push(p);joined(p);k++;}commit();switchPage(doc.pages.length-k);renderPages();requestAnimationFrame(()=>fit());toast(`Added ${k} example pages`);}
(function(){const h=MENUS[6][1];MENUS[6][1]=()=>{const a=h();a.unshift({l:'Add example pages (office VLANs, circuit board, charts)',a:addExamplePages},'-');return a;};})();
