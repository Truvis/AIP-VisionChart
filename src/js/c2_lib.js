/*
 * c2_lib.js — more libraries: circuits, logic, UML, ERD, BPMN, charts, cloud architecture,
 * clip art, 3D shapes and more isometric devices
 *
 * Extends the registries from c_lib.js (CAT, G, GLYPH_NAMES, LIB). Shapes added here are drawn by
 * custom renderers (o_shapes.js) rather than the generic shape code, so their types are recorded
 * in CUSTOM_SHAPES; NON_ASSET_TYPES lists shapes that are drawings rather than inventory items
 * (they are skipped by asset reports and the network model).
 */
/* ============================== MORE LIBRARIES: circuits, UML, ERD, BPMN, charts ============================== */
// Shape types that have their own renderer in o_shapes.js (filled by SC / SL below).
const CUSTOM_SHAPES=new Set();            // shape types drawn by o_shapes.js (draw.io export embeds them as images)
// Shape types that never count as assets (labels, notes, step markers, circuit symbols…).
const NON_ASSET_TYPES=new Set(['text','note','step','actor']);
// New library categories with their accent colours.
Object.assign(CAT,{circuit:{n:'Circuits & electronics',c:'#b45309'},logic:{n:'Logic gates',c:'#b45309'},uml:{n:'UML',c:'#56657d'},erd:{n:'Entity relationship',c:'#1f97ab'},bpmn:{n:'BPMN process',c:'#23a06f'},chart:{n:'Charts & timelines',c:'#8162e0'}});
// Re-insert CAT keys in the order the library panel should show them (object key order is
// insertion order, so deleting and re-adding a key moves it to the end).
(function(){const order=['recent','my','basic','flow','zones','net','sec','soc','ident','threat','compute','data','cloud','homelab','rack','dfd','iso','circuit','logic','uml','erd','bpmn','chart'];
  for(const k of order)if(CAT[k]){const v=CAT[k];delete CAT[k];CAT[k]=v;}})();
// SC(): register a circuit or logic symbol. prefix is the reference-designator letter (R, C, D, Q,
// U…) used when auto-numbering parts (R1, R2…).
function SC(type,name,cat,w,h,kw='',style={},prefix=''){CUSTOM_SHAPES.add(type);NON_ASSET_TYPES.add(type);LIB.push({id:'s_'+type+'_'+cat,kind:'shape',type,name,cat,kw,w,h,style:Object.assign({fill:'none',sw:1.6},style),prefix});}
// circuits: two-terminal parts have their leads on the left/right mid-points so the w/e ports line up
SC('resistor','Resistor','circuit',80,24,'ohm r',{},'R');SC('resistor_iec','Resistor (IEC box)','circuit',80,24,'ohm r',{},'R');SC('pot','Potentiometer','circuit',80,36,'variable resistor trimmer',{},'RV');
SC('capacitor','Capacitor','circuit',60,36,'cap c farad',{},'C');SC('cap_pol','Capacitor (polarised)','circuit',60,36,'electrolytic cap',{},'C');SC('inductor','Inductor','circuit',80,24,'coil choke l henry',{},'L');
SC('diode','Diode','circuit',70,30,'rectifier d',{},'D');SC('led','LED','circuit',70,44,'light emitting diode',{},'D');SC('zener','Zener diode','circuit',70,30,'regulator',{},'D');
SC('battery','Battery','circuit',60,40,'cell dc power',{},'BT');SC('dcsource','DC source','circuit',56,56,'voltage supply',{},'V');SC('acsource','AC source','circuit',56,56,'mains sine supply',{},'V');
SC('ground','Ground','circuit',40,40,'gnd earth 0v');SC('vcc','Power rail','circuit',40,40,'vcc vdd +5v supply');SC('junction','Wire junction','circuit',12,12,'node dot connect');
SC('switch','Switch (SPST)','circuit',70,32,'toggle',{},'SW');SC('pushbutton','Push button','circuit',70,40,'momentary switch tactile',{},'SW');SC('fuse','Fuse','circuit',70,24,'protection',{},'F');
SC('lamp','Lamp','circuit',52,52,'bulb light indicator',{},'LP');SC('motor','Motor','circuit',52,52,'m dc motor',{},'M');SC('ammeter','Ammeter','circuit',52,52,'current meter a',{},'A');SC('voltmeter','Voltmeter','circuit',52,52,'voltage meter v',{},'V');
SC('speaker','Speaker','circuit',56,48,'buzzer audio',{},'LS');SC('crystal','Crystal','circuit',60,36,'oscillator xtal quartz',{},'Y');SC('transformer','Transformer','circuit',80,70,'xfmr',{},'T');
SC('npn','NPN transistor','circuit',60,70,'bjt q',{},'Q');SC('pnp','PNP transistor','circuit',60,70,'bjt q',{},'Q');SC('nmos','N-channel MOSFET','circuit',60,70,'fet q',{},'Q');SC('pmos','P-channel MOSFET','circuit',60,70,'fet q',{},'Q');
SC('opamp','Op-amp','circuit',80,70,'operational amplifier comparator',{},'U');SC('ic','IC / microcontroller','circuit',110,140,'chip mcu dip',{},'U');SC('header','Connector header','circuit',40,100,'pin header jumper j',{},'J');SC('antenna','Antenna','circuit',40,60,'rf aerial',{},'ANT');
SC('and','AND gate','logic',70,50,'digital',{},'U');SC('nand','NAND gate','logic',70,50,'digital',{},'U');SC('or','OR gate','logic',70,50,'digital',{},'U');SC('nor','NOR gate','logic',70,50,'digital',{},'U');
SC('xor','XOR gate','logic',70,50,'digital exclusive',{},'U');SC('xnor','XNOR gate','logic',70,50,'digital',{},'U');SC('not','NOT gate (inverter)','logic',70,40,'digital inverter',{},'U');SC('buffer','Buffer','logic',70,40,'digital',{},'U');
SC('dff','D flip-flop','logic',90,100,'latch register sequential',{},'U');SC('mux','Multiplexer','logic',60,100,'mux selector',{},'U');
// UML
const LBL=new Set();   // shape LIB ids that start with their name as label
// SL(): register a custom-rendered UML / ERD / BPMN shape (no reference prefix).
const SL=(type,name,cat,w,h,kw='',style={})=>{CUSTOM_SHAPES.add(type);NON_ASSET_TYPES.add(type);LIB.push({id:'s_'+type+'_'+cat,kind:'shape',type,name,cat,kw,w,h,style});LBL.add('s_'+type+'_'+cat);};
// SB(): reuse a basic shape renderer under a domain-specific name (a rounded rectangle becomes a
// UML "State" or a BPMN "Task"). The name is folded into the id to keep ids unique.
const SB=(type,name,cat,w,h,kw='',style={})=>{LIB.push({id:'s_'+type+'_'+cat+'_'+name.replace(/\W+/g,''),kind:'shape',type,name,cat,kw,w,h,style});LBL.add('s_'+type+'_'+cat+'_'+name.replace(/\W+/g,''));};
// UML classes and interfaces are tables: first row is the name, then members.
TBL('t_umlclass','Class','uml',190,112,[['Customer'],['- id: UUID'],['- email: String'],['+ placeOrder(): Order']],'uml class object attributes methods',{header:'#56657d',align:'left'});
TBL('t_umliface','Interface','uml',190,76,[['«interface» Repository'],['+ find(id): T'],['+ save(t: T): void']],'uml interface contract',{header:'#8162e0',align:'left'});
SL('package','Package','uml',150,100,'namespace module folder');SL('component','Component','uml',150,80,'module service');SL('lifeline','Lifeline','uml',120,320,'sequence object participant');
SL('activation','Activation bar','uml',14,90,'sequence execution');SL('frame','Frame (alt / loop)','uml',320,180,'combined fragment sequence opt par');
SL('initial','Initial state','uml',28,28,'start activity state');SL('final','Final state','uml',30,30,'end activity state');SL('forkbar','Fork / join','uml',120,10,'parallel bar activity');
SB('rounded','State','uml',140,60,'state machine',{rx:16});SB('ellipse','Use case','uml',150,70,'use case');SB('actor','Actor','uml',40,80,'user role');SB('diamond','Choice','uml',40,40,'decision merge');SB('note','Note','uml',150,80,'comment',{fill:'#fde58a',stroke:'#d6b94a',text:'#3b3212'});
// ERD
TBL('t_entity','Entity (table)','erd',210,112,[['customer'],['PK  id  uuid'],['    email  text'],['FK  org_id  uuid']],'erd entity table columns database schema',{header:'#1f97ab',align:'left'});
TBL('t_entity2','Entity (columns)','erd',260,112,[['Key','Column','Type'],['PK','id','uuid'],['','name','text'],['FK','customer_id','uuid']],'erd entity schema',{header:'#1f97ab'});
SL('weakentity','Weak entity','erd',140,64,'dependent');SB('diamond','Relationship','erd',130,80,'relation association');SB('ellipse','Attribute','erd',120,56,'property');SB('ellipse','Key attribute','erd',120,56,'primary key',{underline:true,bold:true});
SL('multiattr','Multivalued attribute','erd',130,60,'multi value');
// BPMN 2.0
SL('evstart','Start event','bpmn',40,40,'event begin trigger');SL('evinter','Intermediate event','bpmn',40,40,'event catch throw timer message');SL('evend','End event','bpmn',40,40,'event terminate');
SL('evtimer','Timer event','bpmn',40,40,'event clock schedule');SL('evmsg','Message event','bpmn',40,40,'event envelope email');
SB('rounded','Task','bpmn',140,70,'activity step',{rx:10});SL('subprocess','Sub-process','bpmn',150,80,'collapsed activity');SL('usertask','User task','bpmn',140,70,'manual human activity');SL('servicetask','Service task','bpmn',140,70,'automated system activity');
SL('gwx','Exclusive gateway','bpmn',50,50,'xor decision');SL('gwp','Parallel gateway','bpmn',50,50,'and fork join');SL('gwo','Inclusive gateway','bpmn',50,50,'or');
SL('dataobj','Data object','bpmn',44,58,'document artefact');SB('cylinder','Data store','bpmn',70,70,'database');
LIB.push({id:'z_bpmnpool',kind:'container',type:'swimlane',name:'Pool / lane',cat:'bpmn',kw:'swimlane participant',w:760,h:200,style:{color:'#23a06f'}});
// charts (kind 'chart'; n.cells hold the data, first row is the header)
// Starter data for each chart type: rows of cells, first row = series names. Users edit the cells
// in the inspector or the table editor and the chart redraws from them.
const CHART_SAMPLES={
  bar:[['Quarter','Alerts','Incidents'],['Q1','420','18'],['Q2','380','12'],['Q3','510','21'],['Q4','300','9']],
  hbar:[['Source','Events / day (M)'],['Endpoint','42'],['Firewall','31'],['Identity','12'],['Cloud audit','9'],['Email','6']],
  line:[['Month','Mean time to detect (h)','Mean time to respond (h)'],['Jan','30','52'],['Feb','26','47'],['Mar','22','40'],['Apr','18','33'],['May','14','29'],['Jun','11','24']],
  area:[['Week','Ingest (GB)'],['W1','120'],['W2','134'],['W3','128'],['W4','151'],['W5','160'],['W6','172']],
  pie:[['Severity','Findings'],['Critical','4'],['High','11'],['Medium','23'],['Low','37']],
  donut:[['Coverage','Techniques'],['Detected','118'],['Partial','46'],['Gap','37']],
  gantt:[['Task','Start','End','Group'],['Discovery','2026-01-05','2026-01-23','Plan'],['Log onboarding','2026-01-19','2026-02-20','Build'],['Detections','2026-02-09','2026-03-20','Build'],['Tuning','2026-03-09','2026-04-03','Run'],['Handover','2026-03-30','2026-04-10','Run']],
  timeline:[['When','Event'],['09:14','Phish delivered'],['09:31','Macro executes'],['10:02','C2 beacon'],['11:47','Credential dump'],['13:20','Lateral movement'],['15:05','Contained']],
  kpi:[['Metric','Value','Change'],['Open incidents','7','-3'],['MTTD','11h','-27%'],['Coverage','59%','+8%']],
  progress:[['Item','Done %'],['Asset inventory','90'],['Logging','70'],['Detections','45'],['Runbooks','30']]};
const CHART_TYPES=[['bar','Column chart'],['hbar','Bar chart'],['line','Line chart'],['area','Area chart'],['pie','Pie chart'],['donut','Donut chart'],['gantt','Gantt / roadmap'],['timeline','Timeline'],['kpi','KPI tiles'],['progress','Progress bars']];
// One library item per chart type (kind 'chart'); size depends on the type.
CHART_TYPES.forEach(([t,n])=>LIB.push({id:'c_'+t,kind:'chart',type:t,name:n,cat:'chart',kw:'chart graph data '+t,w:t==='timeline'?560:t==='gantt'?560:t==='kpi'?420:t==='pie'||t==='donut'?340:380,h:t==='timeline'?170:t==='kpi'?110:t==='gantt'?220:240,cells:CHART_SAMPLES[t],style:{}}));
// Planning tables that live in the charts category (RACI, SWOT).
TBL('t_raci','RACI matrix','chart',420,128,[['Activity','SOC','IT','Legal','CISO'],['Triage','R','C','I','A'],['Containment','R','R','I','A'],['Notification','C','I','R','A']],'responsibility matrix',{header:'#8162e0'});
TBL('t_swot','SWOT','chart',360,128,[['Strengths','Weaknesses'],['Mature EDR','Thin cloud logging'],['Opportunities','Threats'],['Detection-as-code','Ransomware crews']],'analysis',{header:'#8162e0'});
/* ---- cloud architecture (generic, vendor-neutral glyphs) ---- */
// Cloud-architecture glyphs, kept vendor-neutral so the same diagram reads for AWS, Azure or GCP.
Object.assign(G,{
  vpngw:R(10,24,44,24,4)+P('M25 24v-6a7 7 0 0 1 14 0v6M20 36h22M36 31l6 5-6 5'),
  interconnect:P('M6 52V26l10-7 10 7v26M38 52V26l10-7 10 7v26M26 38h12M12 34h8M12 44h8M44 34h8M44 44h8'),
  peering:C(18,32,11)+C(46,32,11)+P('M29 32h6M18 27v10M13 32h10M46 27v10M41 32h10'),
  registry:R(12,8,40,14,2)+R(12,25,40,14,2)+R(12,42,40,14,2)+P('M19 15h5M19 32h5M19 49h5M40 15h6M40 32h6M40 49h6'),
  eventbus:P('M6 32h52M16 16v12M32 16v12M48 16v12M16 48V36M32 48V36M48 48V36')+C(16,32,3)+C(32,32,3)+C(48,32,3),
  pubsub:C(14,32,6)+C(46,16,6)+C(46,32,6)+C(46,48,6)+P('M20 30l20-12M20 32h20M20 34l20 12'),
  stream:P('M6 20c9-7 17 7 26 0s17 7 26 0M6 32c9-7 17 7 26 0s17 7 26 0M6 44c9-7 17 7 26 0s17 7 26 0'),
  warehouse:P('M10 16c0-5 44-5 44 0v32c0 5-44 5-44 0zM10 16c0 5 44 5 44 0M22 46V34M32 46V28M42 46V38'),
  autoscale:R(21,21,22,22,3)+P('M8 8l10 10M56 8L46 18M8 56l10-10M56 56L46 46M8 8h7M8 8v7M56 8h-7M56 8v7M8 56h7M8 56v-7M56 56h-7M56 56v-7'),
  apigw:P('M15 16L6 32l9 16M49 16l9 16-9 16')+R(20,22,24,20,3)+P('M26 32h12M34 28l4 4-4 4'),
  endpoint:P('M24 8v12M40 8v12M17 20h30v10a15 15 0 0 1-30 0zM32 45v11'),
  blockstore:R(12,12,40,40,5)+C(32,32,10)+C(32,32,2.5)+P('M44 18l-4 4'),
  filestore:P('M8 18h18l5 6h25v26H8z')+P('M8 30h48'),
  search:C(27,27,15)+P('M38 38l16 16M21 27h12'),
  billing:P('M32 8v48M43 18c-2-4-6-6-11-6-6 0-11 3-11 9 0 12 22 7 22 19 0 6-5 9-11 9-6 0-10-2-12-7'),
  workflow:R(8,8,18,14,3)+R(38,42,18,14,3)+R(38,8,18,14,3)+P('M26 15h12M47 22v20M17 22v14h21'),
  notify:P('M20 44V30a12 12 0 0 1 24 0v14l5 5H15zM28 53a4 4 0 0 0 8 0M32 14v4'),
  account:R(24,6,16,12,2)+R(6,44,16,12,2)+R(24,44,16,12,2)+R(42,44,16,12,2)+P('M32 18v26M14 44v-8h36v8'),
  edgefn:C(32,32,22)+P('M10 32h44M32 10c-8 8-8 36 0 44M32 10c8 8 8 36 0 44M37 22l-6 10h7l-6 10'),
  mlmodel:C(16,18,5)+C(16,46,5)+C(48,32,5)+C(32,18,5)+C(32,46,5)+P('M21 18h6M21 46h6M36 20l8 9M36 44l8-9M20 21l8 22M20 43l8-22'),
  waf:R(10,10,44,44,4)+P('M10 24h44M10 38h44M24 10v14M40 24v14M24 38v16')+P('M44 44l8 8'),
  ddosshield:P('M32 6l20 8v16c0 14-9 23-20 28-11-5-20-14-20-28V14z')+P('M22 30h20M22 38h20M26 22h12'),
  costguard:C(32,32,22)+P('M32 18v28M38 24c-1-3-4-4-6-4-4 0-7 2-7 5 0 7 13 4 13 11 0 3-3 5-7 5-3 0-6-1-7-4'),
  natinst:R(8,20,48,24,4)+P('M18 32h28M40 27l6 5-6 5M24 27l-6 5 6 5'),
  bastion:R(10,14,44,32,3)+P('M18 26l6 5-6 5M28 37h12M24 50h16M32 46v4')
});
CAT.cloudarch={n:'Cloud architecture',c:'#7c3aed'};
// Cloud architecture icons; the kw lists the equivalent AWS / Azure / GCP service names so search
// finds "ec2", "aks", "bigquery" and so on.
I('server','VM instance','cloudarch','ec2 compute engine virtual machine');I('autoscale','Auto-scaling group','cloudarch','asg scale set mig');I('container','Container service','cloudarch','ecs aks gke cloud run fargate');
I('cluster','Managed Kubernetes','cloudarch','eks aks gke k8s');I('lambda','Serverless function','cloudarch','lambda azure functions cloud functions');I('edgefn','Edge function','cloudarch','cloudflare workers lambda@edge');
I('apigw','API gateway','cloudarch','api management apigee');I('lb','Load balancer','cloudarch','alb nlb elb application gateway');I('cdn','CDN / edge cache','cloudarch','cloudfront front door');I('dns','DNS zone','cloudarch','route53 cloud dns');
I('waf','Cloud WAF','cloudarch','web application firewall');I('ddosshield','DDoS protection','cloudarch','shield armor');I('vpngw','VPN gateway','cloudarch','site to site ipsec');I('interconnect','Dedicated interconnect','cloudarch','direct connect expressroute');
I('peering','VPC peering','cloudarch','vnet peering');I('hub','Transit hub','cloudarch','transit gateway virtual wan');I('igw','Internet gateway','cloudarch','igw');I('natinst','NAT gateway','cloudarch','nat');I('endpoint','Private endpoint','cloudarch','privatelink private service connect');
I('bastion','Bastion host','cloudarch','jump box');I('bucket','Object storage','cloudarch','s3 blob gcs');I('blockstore','Block storage','cloudarch','ebs disk persistent disk');I('filestore','File storage','cloudarch','efs azure files filestore nfs');
I('db','Managed database','cloudarch','rds sql cloud sql aurora');I('db','NoSQL database','cloudarch','dynamodb cosmos firestore','gear');I('cache','Managed cache','cloudarch','elasticache redis memorystore');I('warehouse','Data warehouse','cloudarch','redshift bigquery synapse snowflake');
I('search','Search service','cloudarch','opensearch elastic');I('queue','Message queue','cloudarch','sqs service bus');I('pubsub','Pub/sub topic','cloudarch','sns event grid');I('eventbus','Event bus','cloudarch','eventbridge');I('stream','Data stream','cloudarch','kinesis event hubs kafka');
I('workflow','Workflow orchestration','cloudarch','step functions logic apps');I('notify','Notifications','cloudarch','sns push');I('registry','Container registry','cloudarch','ecr acr artifact registry');I('mlmodel','ML model endpoint','cloudarch','sagemaker vertex azure ml');
I('iamrole','IAM role','cloudarch','service principal');I('secret','Secrets manager','cloudarch','key vault');I('hsm','Key management','cloudarch','kms');I('cloudlog','Audit logging','cloudarch','cloudtrail activity log');I('monitor','Monitoring','cloudarch','cloudwatch azure monitor');
I('shieldcheck','Security posture (CSPM)','cloudarch','security hub defender for cloud scc');I('costguard','Cost management','cloudarch','billing budget finops');I('account','Account / subscription','cloudarch','organization management group project');
// Cloud scope containers (region, availability zone, VPC, subnets, accounts…).
[['region','Cloud region',640,420,{color:'#7c3aed'}],['az','Availability zone',300,340,{color:'#7c3aed',dash:'6 4'}],['vpc','VPC / VNet',560,360,{color:'#3b74e0'}],['subnet','Subnet',260,200,{color:'#23a06f'}],
 ['secgroup','Security group',200,140,{color:'#dc4a4a',dash:'4 4'}],['account','Account / subscription',700,480,{color:'#64748b'}],['k8sns','Kubernetes namespace',300,200,{color:'#1f97ab',dash:'6 4'}]]
 .forEach(([t,n,w,h,st])=>LIB.push({id:'z_ca_'+t,kind:'container',type:t,name:n,cat:'cloudarch',kw:'cloud container boundary',w,h,style:st}));
/* ---- logic: ladder logic (PLC / ICS), truth tables, K-maps ---- */
// Ladder-logic symbols for PLC / OT diagrams (IEC 61131-3 style contacts, coils and timers).
SC('ladder_no','Contact (normally open)','logic',70,36,'plc ladder ics ot examine on xic',{},'I');SC('ladder_nc','Contact (normally closed)','logic',70,36,'plc ladder ics ot xio',{},'I');
SC('ladder_coil','Coil (output)','logic',70,36,'plc ladder ics ot ote',{},'Q');SC('ladder_set','Coil (set / latch)','logic',70,36,'plc ladder otl',{},'Q');SC('ladder_reset','Coil (reset / unlatch)','logic',70,36,'plc ladder otu',{},'Q');
SC('ladder_timer','Timer (TON)','logic',90,60,'plc ladder delay',{},'T');SC('ladder_rail','Power rail','logic',10,240,'plc ladder rung');
// Logic reference tables.
TBL('t_truth2','Truth table (2 inputs)','logic',300,156,[['A','B','AND','OR','XOR','NAND'],['0','0','0','0','0','1'],['0','1','0','1','1','1'],['1','0','0','1','1','1'],['1','1','1','1','0','0']],'boolean logic gates',{header:'#b45309'});
TBL('t_truth3','Truth table (full adder)','logic',300,260,[['A','B','Cin','Sum','Cout'],['0','0','0','0','0'],['0','0','1','1','0'],['0','1','0','1','0'],['0','1','1','0','1'],['1','0','0','1','0'],['1','0','1','0','1'],['1','1','0','0','1'],['1','1','1','1','1']],'boolean adder',{header:'#b45309'});
TBL('t_kmap','Karnaugh map (4-var)','logic',260,156,[['AB \\ CD','00','01','11','10'],['00','1','0','0','1'],['01','0','1','1','0'],['11','0','1','1','0'],['10','1','0','0','1']],'kmap boolean simplification',{header:'#b45309'});
// Keep the icon chooser in sync with glyphs added above.
GLYPH_NAMES.push(...Object.keys(G).filter(k=>!GLYPH_NAMES.includes(k)));
/* ---- general clip art (vendor-neutral line icons, 64×64) ---- */
// General clip-art glyphs (buildings, people, transport, office items…).
Object.assign(G,{
  building:R(14,8,36,48,2)+P('M22 16h6M36 16h6M22 26h6M36 26h6M22 36h6M36 36h6M28 56v-10h8v10'),
  factory:P('M6 56V30l14 8V30l14 8V30l14 8V14h8v42zM14 46h6M28 46h6M42 46h6'),
  datacenter:R(8,10,48,12,2)+R(8,26,48,12,2)+R(8,42,48,12,2)+P('M14 16h4M14 32h4M14 48h4M40 16h10M40 32h10M40 48h10'),
  house:P('M8 30L32 10l24 20M14 26v28h36V26M27 54V40h10v14'),
  car:P('M8 40l6-14h36l6 14v10H8zM8 40h48')+C(18,50,5)+C(46,50,5)+P('M20 26l-4 10M44 26l4 10'),
  truck:R(4,20,34,26,2)+P('M38 28h12l8 10v8H38z')+C(14,50,5)+C(48,50,5),
  drone:C(14,14,7)+C(50,14,7)+C(14,50,7)+C(50,50,7)+R(24,24,16,16,4)+P('M19 19l6 6M45 19l-6 6M19 45l6-6M45 45l-6-6'),
  satellite:R(24,24,16,16,2)+P('M24 32H6M40 32h18M10 26v12M54 26v12M32 40v8M26 54a8 8 0 0 1 12 0'),
  robot:R(14,20,36,28,6)+C(25,33,4)+C(39,33,4)+P('M26 42h12M32 20v-8M28 12h8M8 30v10M56 30v10'),
  watch:R(18,16,28,32,8)+P('M24 16l2-10h12l2 10M24 48l2 10h12l2-10M32 26v7l5 4'),
  keyboard:R(4,18,56,30,4)+P('M12 26h4M22 26h4M32 26h4M42 26h4M52 26h0M12 34h4M22 34h4M32 34h4M42 34h4M18 41h28'),
  usb:P('M32 6v44M32 6l-5 7h10zM32 30l-12-8v-6M32 38l12-8v-6')+C(32,54,4)+R(16,12,8,6,1)+C(44,20,3),
  battery:R(8,20,44,24,4)+P('M52 28h5v8h-5M16 28v8M24 28v8M32 28v8'),
  wifi:P('M10 26a32 32 0 0 1 44 0M17 34a22 22 0 0 1 30 0M24 42a12 12 0 0 1 16 0')+C(32,50,3),
  bluetooth:P('M24 20l18 18-10 10V16l10 10-18 18'),
  plug:P('M24 8v12M40 8v12M18 20h28v10a14 14 0 0 1-28 0zM32 44v12'),
  bolt:P('M36 6L16 36h14l-4 22 22-32H34z'),
  fire:P('M32 6c4 10 14 14 14 28a14 14 0 0 1-28 0c0-8 4-12 8-16 0 6 2 10 6 10 0-8-4-14 0-22z'),
  fingerprint:P('M20 50c-4-6-4-14-2-20M26 54c-4-8-4-18 0-24 4-6 14-6 18 0 2 4 2 10 2 14M32 56c-2-8-2-16 0-20M38 54c2-6 2-12 0-18M14 22a22 22 0 0 1 36 0'),
  idcard:R(6,14,52,36,4)+C(22,30,6)+P('M12 44c2-6 18-6 20 0M38 26h12M38 34h12M38 42h8'),
  bank:P('M8 24L32 10l24 14zM12 28v20M24 28v20M40 28v20M52 28v20M6 52h52M8 24h48'),
  cart:P('M6 12h8l6 28h30l6-20H18')+C(24,48,4)+C(46,48,4),
  chat:P('M8 12h48v30H26l-12 10V42H8z')+P('M18 24h28M18 32h18'),
  call:P('M14 8h10l4 12-6 4c4 8 10 14 18 18l4-6 12 4v10c0 4-4 6-8 6C24 54 10 40 10 16c0-4 2-8 4-8z'),
  calendar:R(8,12,48,42,4)+P('M8 24h48M20 6v10M44 6v10M18 34h6M30 34h6M42 34h6M18 44h6M30 44h6'),
  clock:C(32,32,24)+P('M32 16v16l11 7'),
  wrench:P('M44 8a12 12 0 0 0-12 16L10 46a5 5 0 0 0 8 8l22-22a12 12 0 0 0 16-12l-7 7-8-2-2-8z'),
  magnifier:C(27,27,16)+P('M39 39l16 16'),
  mappin:P('M32 58S14 38 14 24a18 18 0 0 1 36 0c0 14-18 34-18 34z')+C(32,24,6),
  flag:P('M14 58V8M14 10h32l-6 10 6 10H14'),
  check:C(32,32,24)+P('M21 33l8 8 15-17'),
  xcircle:C(32,32,24)+P('M23 23l18 18M41 23L23 41'),
  info:C(32,32,24)+P('M32 28v16M32 20v1'),
  chartbar:P('M8 56h48M14 56V36h8v20M28 56V20h8v36M42 56V30h8v26'),
  chartpie:C(32,32,22)+P('M32 10v22h22M32 32L16 48'),
  money:R(6,16,52,32,4)+C(32,32,8)+P('M14 24v16M50 24v16'),
  person:C(32,18,9)+P('M14 56c0-12 8-20 18-20s18 8 18 20'),
  team:C(22,20,7)+C(42,20,7)+P('M8 52c0-10 6-16 14-16s14 6 14 16M30 40c3-3 7-4 12-4 8 0 14 6 14 16'),
  headset:P('M12 38v-6a20 20 0 0 1 40 0v6')+R(8,36,10,16,3)+R(46,36,10,16,3)+P('M52 52c0 4-6 6-14 6'),
  graduation:P('M4 24L32 12l28 12-28 12zM16 30v12c8 6 24 6 32 0V30M56 26v16'),
  lightbulb:P('M24 44c0-6-8-10-8-20a16 16 0 0 1 32 0c0 10-8 14-8 20zM24 50h16M26 56h12'),
  puzzle:P('M10 22h12a6 6 0 1 1 12 0h12v12a6 6 0 1 0 0 12v12H34a6 6 0 1 0-12 0H10V46a6 6 0 1 1 0-12z'),
  rocket:P('M32 6c10 8 14 20 12 32H20C18 26 22 14 32 6zM20 38l-8 10h10M44 38l8 10H42M28 46h8v10h-8z')+C(32,24,4),
  leaf:P('M12 52C12 24 32 10 54 10c0 24-16 42-42 42zM12 52l26-26'),
  globe2:C(32,32,24)+P('M8 32h48M32 8c-8 8-8 40 0 48M32 8c8 8 8 40 0 48')
});
CAT.clip={n:'General clip art',c:'#56657d'};
// One clip-art library item per glyph: [glyph, name, search words].
[['building','Office building','office hq'],['factory','Factory','plant manufacturing ot'],['datacenter','Data centre','dc colo'],['house','Home','residence remote worker'],['car','Car','vehicle'],['truck','Truck','logistics delivery'],
 ['drone','Drone','uav'],['satellite','Satellite','space link'],['robot','Robot','automation bot'],['watch','Smartwatch','wearable'],['keyboard','Keyboard','input'],['usb','USB device','removable media'],
 ['battery','Battery','power'],['wifi','Wi-Fi signal','wireless'],['bluetooth','Bluetooth','wireless'],['plug','Power plug','electric'],['bolt','Power / energy','lightning electric'],['fire','Fire / incident','alert hot'],
 ['fingerprint','Biometric','fingerprint'],['idcard','ID badge','card access'],['bank','Bank','finance'],['cart','Shopping cart','ecommerce checkout'],['chat','Chat','message'],['call','Phone call','telephone'],
 ['calendar','Calendar','schedule'],['clock','Clock','time'],['wrench','Maintenance','tool fix'],['magnifier','Search / investigate','find'],['mappin','Location','map pin'],['flag','Flag / milestone','goal'],
 ['check','Success','ok done'],['xcircle','Failure','error blocked'],['info','Information','note'],['chartbar','Bar chart icon','metrics'],['chartpie','Pie chart icon','metrics'],['money','Money','cost'],
 ['person','Person','user'],['team','Team','group people'],['headset','Support','help desk'],['graduation','Training','education'],['lightbulb','Idea','insight'],['puzzle','Integration','plugin'],['rocket','Launch','deploy release'],['leaf','Sustainability','green'],['globe2','World','global']]
 .forEach(([g,n,kw])=>I(g,n,'clip',kw));
/* ---- 3D shapes (shaded, front view) ---- */
CAT.shapes3d={n:'3D shapes',c:'#3b74e0'};
// Shaded 3D shapes (front view) drawn by o_shapes.js.
[['box3d','3D box',110,100],['cyl3d','3D cylinder',90,110],['sphere','Sphere',90,90],['cone','Cone',90,110],['pyramid','Pyramid',110,100],['prism','Prism',120,90]]
 .forEach(([t,n,w,h])=>{CUSTOM_SHAPES.add(t);LIB.push({id:'s_'+t+'_shapes3d',kind:'shape',type:t,name:n,cat:'shapes3d',kw:'3d solid shaded',w,h,style:{fill:'#3b74e0',stroke:'auto',sw:1.2,text:'#ffffff',bold:true}});});
/* ---- more isometric 3D devices ---- */
// More isometric device models: [type, name, body colour, width, height] (drawn by w_iso3d.js).
[['m_lb','Load balancer','#8162e0',112,80],['m_ap','Access point','#e2e8f0',96,72],['m_camera','IP camera','#e2e8f0',96,104],['m_laptop','Laptop','#94a3b8',112,96],['m_phone','Mobile','#334155',80,104],['m_iot','IoT device','#e0742e',80,72],
 ['m_container','Container','#1f97ab',112,104],['m_k8s','Kubernetes','#8162e0',112,104],['m_fn','Serverless','#cf8d17',96,96],['m_apigw','API gateway','#8162e0',112,104],['m_queue','Queue','#1f97ab',128,80],['m_bucket','Object storage','#23a06f',96,104],
 ['m_siem','SIEM','#b14ea0',112,112],['m_idp','Identity provider','#cf8d17',96,104],['m_vpn','VPN gateway','#8162e0',112,96],['m_attacker','Attacker','#dc4a4a',64,112],['m_malware','Malware','#dc4a4a',96,96],
 ['m_building','Office building','#94a3b8',96,160],['m_factory','Factory','#94a3b8',128,112],['m_dc','Data centre','#475569',128,128],['m_tower','PC tower','#64748b',80,120],['m_slab','Flat appliance','#3b74e0',112,72]]
 .forEach(([t,n,c,w,h])=>ISO(t,n,w,h,'3d model',{fill:c}));
// Sync the icon chooser again after the clip-art glyphs.
GLYPH_NAMES.push(...Object.keys(G).filter(k=>!GLYPH_NAMES.includes(k)));

