/*
 * jb_import.js: importers for text, Mermaid, CSV and draw.io entry points, and the CSV inventory
 * export that reads back in
 *
 * Every importer builds ordinary nodes and connectors, runs them through cleanItems()
 * (zs_sanitize.js) like an opened file, and places them with compoundLayout() (ja_layout.js), so
 * the result is a normal editable page: connectors stay attached when shapes move, zones carry their
 * contents, and one undo removes the whole import.
 */
/* ============================== IMPORT ============================== */
/* ---------- picking an icon from a name ---------- */
// Infrastructure words -> library icon: [icon id, short words, distinctive text]. Short words must match
// a whole word of the name (digits at the end are ignored, so "fw01" and "core-sw2" match but "answer"
// and "feedback" do not); distinctive text may appear anywhere. The first match wins, so specific
// entries come first.
const GUESS_WORDS=[
  ['i_threat_attacker','attacker adversary apt',[]],['i_threat_c2_target','c2 beacon',[]],
  ['i_net_firewall','fw ngfw asa utm palo pan',['firewall','opnsense','pfsense','fortigate','fortinet','checkpoint']],['i_sec_firewall_globe','waf',[]],
  ['i_net_coreswitch','coresw l3sw',['core switch','coreswitch','core-switch','core-sw','core_sw','core sw']],['i_net_switch','sw tor leaf spine distsw accesssw',['switch','catalyst','nexus']],
  ['i_net_router','rtr gw udm',['router','gateway']],['i_net_ap','ap wap wlan wifi',['access point','accesspoint','wireless ap']],['i_net_lb','lb f5 nlb alb elb',['load balancer','loadbalancer','haproxy']],
  ['i_net_vpn','vpn wg',['wireguard','tailscale','ipsec','openvpn']],['i_net_dns','dns unbound',['pihole','pi-hole','adguard','bind9']],['i_net_proxy','proxy nginx caddy',['traefik']],
  ['i_net_globe','internet wan isp',[]],['i_net_cloud','aws azure gcp cloud',['cloudflare']],['i_soc_siem','siem wazuh',['splunk','sentinel','elastic siem','qradar','chronicle']],['i_soc_soar','soar tines',['xsoar']],
  ['i_sec_edr_shield','edr xdr mde',['crowdstrike','sentinelone','defender for']],['i_sec_ids','ids ips nids',['suricata','zeek','snort']],['i_soc_pipeline','cribl',['logstash','fluentd','fluent bit','syslog']],
  ['i_ident_idp','idp ad dc ldap sso adfs okta entra',['keycloak','authentik','authelia','active directory','domain controller']],['i_ident_vault','pam vault',['cyberark','vaultwarden','bitwarden']],
  ['i_data_db','db sql rds mysql mariadb mongo redis valkey',['database','postgres','mongodb','elasticsearch']],['i_data_nas','nas san nfs smb',['truenas','synology','qnap','file server','fileserver']],['i_data_bucket','s3 bucket minio',[]],
  ['i_compute_hypervisor','pve esxi hyperv hypervisor vmhost xcp',['proxmox','vmware','vsphere','hyper-v']],['i_homelab_containers','docker podman',['portainer']],['i_cloud_cluster','k8s kube k3s',['kubernetes','openshift']],
  ['i_homelab_sbc','rpi',['raspberry']],['i_homelab_minipc','nuc',['mini pc','minipc']],['i_homelab_smarthub','hass haos',['homeassistant','home assistant','home-assistant']],
  ['i_compute_camera','cam camera nvr cctv',['frigate']],['i_compute_phone','phone mobile iphone android tablet ipad',['smartphone']],['i_compute_laptop','laptop macbook notebook',[]],
  ['i_ident_user','user users employee visitor',[]],['i_compute_desktop','pc desktop ws',['workstation']],['i_compute_terminal','jump jumphost',['bastion']],['i_homelab_ups','ups',[]],['i_homelab_pdu','pdu',[]],
  ['i_compute_printer','mfp',['printer']],['i_compute_iot','iot sensor plc rtu',['smart plug','smartplug']],['i_homelab_media','plex media',['jellyfin']],['i_cloud_git','git gitea',['github','gitlab']],
  ['i_cloud_api','api',[]],['i_cloud_web','web site',['webserver','website']],['i_compute_server','srv server host node vm app',[]]
].map(([id,words,parts])=>({id,words:new Set(words.split(' ')),parts}));
// The icon id for a name, or '' when nothing in it looks like infrastructure.
function guessIcon(name){const n=String(name||'').toLowerCase();const ws=n.split(/[^a-z0-9]+/).filter(Boolean);const all=new Set(ws.concat(ws.map(w=>w.replace(/\d+$/,'')).filter(Boolean),ws.filter(w=>w.length>5).map(w=>w.replace(/(ch|sh|x)es$/,'$1').replace(/s$/,''))));   // sw01 and laptops, too
  for(const g of GUESS_WORDS){for(const w of all)if(g.words.has(w))return g.id;if(g.parts.some(x=>n.includes(x)))return g.id;}return'';}
// Library item for an imported node: an explicit type first (icon name, library name, then the same
// word list), then the name, then a generic server.
guessItem=function(name,type){if(type){const t=String(type).toLowerCase().trim();const it=LIB.find(i=>i.kind==='icon'&&i.name.toLowerCase()===t)||iconItem(t);if(it)return it;const g=guessIcon(t);if(g)return LIB.find(i=>i.id===g);
    const near=t.length>2?LIB.filter(i=>i.kind==='icon'&&i.name.toLowerCase().includes(t)):[];if(near.length)return near.find(i=>i.cat!=='threat')||near[0];}
  return LIB.find(i=>i.id===(guessIcon(name)||'i_compute_server'));};

/* ---------- shared helpers ---------- */
// IPv4 (optionally with a prefix) or IPv6 address as the whole string.
const isAddr=s=>{s=String(s||'').trim();return!!ipv4(s)||(/^[0-9a-f:.]+(\/\d{1,3})?$/i.test(s)&&(s.match(/:/g)||[]).length>1);};
// "orders DB (postgres, 10.20.5.11)" -> the name without the address, and the address. Only addresses of a host, in brackets behind a name.
function bracketAddr(t){const ip=[],name=String(t).replace(/([([])([^()[\]]{2,200})([)\]])/g,(m,a,b,c)=>{const is=x=>{const q=ipv4(x);return isAddr(x)&&!(q&&q.p!=null&&q.p<31&&subnetInfo(q).network===q.n);},all=b.split(/[\s,;]+/).filter(Boolean),A=all.filter(is);if(!A.length)return m;ip.push(...A);
    const rest=b.split(/([\s,;]+)/).filter(x=>!is(x)).join('').replace(/^[\s,;]+|[\s,;]+$/g,'').replace(/[\s,;]*,[\s,;]*/g,', ').replace(/^(?:ip|addr|address|at)\s*[:=]?$/i,'');return rest?a+rest+c:' ';}).replace(/\s+/g,' ').trim();return ip.length&&/[\p{L}\d]/u.test(name)?{name,ip:ip.join(', ')}:{name:String(t),ip:''};}
// A line that says something instead of naming a thing: many words, a full stop, question or exclamation mark at the end, or a few words
// with a comma or a verb. "Core switch 1" is a name, and so is whatever carries a [type].
function isSentence(l){l=String(l).trim();if(l.length>2000)return true;if(/\[[^\]]+\]$/.test(l))return false;const w=l.split(/\s+/),k=w.filter(w=>/\p{L}/u.test(w)).length,verb=/\b(?:is|are|was|were|has|have|should|must|will|can|cannot|needs?|we|they|not)\b/i.test(l);
  // "Core switch, HP 2930F, server room, 10.0.0.2" is a device with what is known about it.
  if(!verb&&!/\b(?:reach(?:es)?|use[sd]?|connect(?:s|ed)?|talks?|goes?|runs?|sends?|comes?|gets?|moved?|moves|stays?|belongs?|through|because|when|but)\b/i.test(l)&&(isAddr(w[0].replace(/[,;|]$/,''))||isAddr(w[w.length-1])||l.split(/\s*[,;|]\s*/).some(isAddr)))return false;
  return k>6||k>2&&/[.!?…]["'”’)\]]*$/.test(l)||k>1&&/[!?]$/.test(l)||k>3&&(/,\s/.test(l)||verb);}
const zoneItem=()=>LIB.find(i=>i.id==='z_zone');
// A page being built by an importer. The page joins the document only in finishImport, so an error
// half way through an import leaves the document untouched.
function startImport(name,newPg){if(newPg)leaveDemo();return newPg?newPage(uniquePageName(name)):pg();}
function addZone(p,label,k,cidr){const z=makeNode(zoneItem(),0,0);z.label=label;z.layer=p.activeLayer;z.style.color=CB_PAL[k%CB_PAL.length];if(cidr){z.style.tag=cidr;z.data={cidr};}return z;}
// Clean the new items, lay them out, add the page and commit once. made: shapes, zones: containers,
// notes: lines for sticky notes beside them. parentOf: Map id -> zone id, dir: LR, RL, TB, BT, or '' for whichever fits a screen better.
function finishImport(p,made,zones,parentOf,dir,msg,notes=[]){
  const isNew=!doc.pages.includes(p),old=new Set([...made,...zones].map(o=>o.id));
  if(isNew){p.nodes=[...zones,...made];}else{p.nodes=[...p.nodes.filter(n=>n.kind==='container'&&!old.has(n.id)),...zones,...p.nodes.filter(n=>n.kind!=='container'&&!old.has(n.id)),...made];}
  const c=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=c.nodes;p.edges=c.edges;
  const others=isNew?[]:p.nodes.filter(n=>!old.has(n.id));const b=others.length?unionBox(others.map(labelBox)):null;
  const at=[b?b.x:40,b?b.y+b.h+80:40];if(dir)compoundLayout(p,made,zones,parentOf,dir,...at);else layoutToFit(p,made,zones,parentOf,...at);noteColumn(p,notes.map(t=>cleanText(t,1e7)),p.activeLayer);routeAround(p);
  if(isNew){doc.pages.push(p);doc.active=doc.pages.length-1;settleIn([p],p.name);}
  sel.clear();selChanged();commit();refreshAll();requestAnimationFrame(()=>fit());if(msg)toast(msg,msg.length>60?6000:2600);return p;}

// More than this cannot be read as a picture, and drawing it would freeze the page.
const MAX_LINKS=20000,MAX_SHAPES=20000;
function checkSize(shapes,links){if(shapes>MAX_SHAPES||links>MAX_LINKS)throw new Error(`it has ${shapes.toLocaleString('en')} shapes and ${links.toLocaleString('en')} links; the most are ${MAX_SHAPES.toLocaleString('en')} each`);}

/* ---------- plain text topology ---------- */
// One statement per line:
//   a -> b : label        arrow; also <- , <-> and -- (no arrow); chains work: a -> b -> c
//   name [type] address   declares a shape (type and IPv4 / IPv6 / CIDR optional)
//   zone Name CIDR: a, b  puts shapes in a zone (CIDR optional)
//   # comment             at the start of a line or after a space
// A line that is none of these but a sentence is in notes, not among the shapes.
function parseTopology(txt){const nodes=new Map(),links=[],zones=[],skipped=[],notes=[];
  const decl=s=>{const B=bracketAddr(s.trim());let t=B.name,type='',ip=B.ip;let m=t.match(/\s+(\S+)$/);if(m&&!ip&&isAddr(m[1])){ip=m[1];t=t.slice(0,m.index).trim();}
    // An address in front or between commas belongs to the device as well.
    if(!ip){const F=t.split(/\s*[,;|]\s*/),i=F.length>1?F.findIndex(isAddr):-1;m=t.match(/^(\S+)\s+(?=\S)/);if(i>=0){ip=F[i];t=F.filter((_,j)=>j!==i).join(', ');}else if(m&&isAddr(m[1])){ip=m[1];t=t.slice(m[0].length);}}if(ip)t=t.replace(/\s*[,;|]$|\s+[-–]$/,'');m=t.match(/\s*\[([^\]]+)\]$/);if(m){type=m[1].trim();t=t.slice(0,m.index).trim();}
    if(!t)return null;const k=t.toLowerCase();let n=nodes.get(k);if(!n){n={name:t,type:'',ip:''};nodes.set(k,n);}if(type)n.type=type;if(ip)n.ip=ip;return k;};
  // Runs of spaces are collapsed first: several patterns below would otherwise try every split of them.
  for(const raw of txt.split(/\r?\n/)){const line=raw.replace(/\s+/g,' ').replace(/(^|\s)#.*$/,'').trim();if(!line)continue;
    const z=line.match(/^zone\s+(.+?)\s*:\s*(.*)$/i);if(z&&!/->|<-|\s--\s/.test(line)){let name=z[1],cidr='';const c=name.match(/\s*\(?(\d+\.\d+\.\d+\.\d+\/\d+)\)?$/);if(c&&ipv4(c[1])){cidr=c[1];name=name.slice(0,c.index).trim()||cidr;}
      zones.push({name,cidr,members:z[2].split(/[,;]/).map(decl).filter(Boolean)});continue;}
    // Split on link operators. "--" between two words counts even without spaces; a single "-" is part
    // of a name. (No lookbehind here: Safari before 16.4 cannot parse it and would not load the app.)
    let L=line;for(let k=0;k<2;k++)L=L.replace(/(\w)--(\w)/g,'$1 -- $2');const parts=L.split(/\s*(<->|->|<-|\s--\s)\s*/);
    if(parts.length>=3){let label='';const last=parts[parts.length-1];
      // The label follows the first ": " (or a colon after a space); an IPv6 address keeps its colons.
      const m=last.match(/^(.*?)(?:\s+:\s*|:\s+)(.*)$/);if(m){parts[parts.length-1]=m[1];label=m[2].trim();}
      const ks=[];for(let i=0;i<parts.length;i+=2)ks.push(decl(parts[i]));
      for(let i=1;i<parts.length;i+=2){const op_=parts[i].trim(),a=ks[(i-1)/2],b=ks[(i+1)/2];if(!a||!b){skipped.push(line);continue;}
        links.push(op_==='<-'?{a:b,b:a,end:'arrow',start:'none',label}:{a,b,end:op_==='--'?'none':'arrow',start:op_==='<->'?'arrow':'none',label});}continue;}
    if(isSentence(line))notes.push(line);else decl(line);}
  // "web01 talks to db01 on 5432." is a connection when both are machines or stand in the text, and says no more than that.
  if(nodes.size)for(const line of notes.slice(0,200)){if(line.length>200)continue;let P=null;try{P=readNotes(line,'',false).pages;}catch(_){}const g=P&&P.length===1&&P[0];if(!g||g.notes.length||!g.edges.length||g.nodes.some(n=>n.zone||n.parent||!nodes.has(n.label.toLowerCase())&&!oneHost(n.label)))continue;
    const L=g.edges.map(e=>({a:g.nodes.find(n=>n.id===e.s).label.toLowerCase(),b:g.nodes.find(n=>n.id===e.t).label.toLowerCase(),start:e.start,end:e.end,label:e.label||''}));if(L.some(e=>links.some(q=>q.a===e.a&&q.b===e.b||q.a===e.b&&q.b===e.a)))continue;
    for(const n of g.nodes)decl(n.label+(n.data.ip?' '+n.data.ip:''));links.push(...L);notes.splice(notes.indexOf(line),1);}
  return{nodes,links,zones,skipped,notes};}
// Is a text written in this notation? At least half of its lines have to show it.
function isTopology(t){const L=t.split('\n').filter(l=>l.trim()&&!/^\s*#/.test(l));return L.filter(l=>l.length<3000&&/->|<-|--|^\s*zone\s|\[[\w -]+\]|\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/i.test(l)).length*2>=L.length;}
buildFromText=function(txt,newPg){if(MM_HEAD.test(txt))return buildFromMermaid(txt,newPg);
  const T=parseTopology(txt);if(!T.nodes.size){toast('Nothing to build. Use lines like  a -> b : label');return null;}
  checkSize(T.nodes.size,T.links.length);const p=startImport('Imported topology',newPg),ids=new Map(),made=[],parentOf=new Map();
  for(const[k,n]of T.nodes){const o=makeNode(guessItem(n.name,n.type),0,0);o.label=n.name;o.layer=p.activeLayer;if(n.ip)o.data={ip:n.ip,show:true};made.push(o);ids.set(k,o.id);}
  const zones=T.zones.map((z,i)=>{const o=addZone(p,z.name,i,z.cidr);z.members.forEach(k=>parentOf.set(ids.get(k),o.id));return o;});
  for(const l of T.links){const e=makeEdge({id:ids.get(l.a),port:'auto'},{id:ids.get(l.b),port:'auto'},{label:l.label});e.layer=p.activeLayer;e.style.start=l.start;e.style.end=l.end;p.edges.push(e);}
  return finishImport(p,made,zones,parentOf,'',`Built ${made.length} shape${made.length===1?'':'s'}`+(T.skipped.length?`. ${T.skipped.length} line${T.skipped.length>1?'s':''} could not be read`:'')+notesText(T.notes.length),T.notes);};

/* ---------- Mermaid flowcharts ---------- */
// First line of a flowchart, alone on its line: "graph-db -> api" in a text topology is not one.
const MM_HEAD=/^[ \t]*(flowchart|graph)(-elk)?([ \t]+(TB|TD|BT|RL|LR))?[ \t\r]*(;|%%|$)/im;   // no \s after ^: it would run across blank lines, from each of them
// The charts of a Markdown file: the content of every ```mermaid block.
const mmBlocks=t=>[...t.matchAll(/^[ \t]*(```+|~~~+)\s*mermaid[^\n]*\n([\s\S]*?)^[ \t]*\1/gim)].map(m=>m[2]);
// Node brackets, longest first: [open, closers, shape type]. '' = a plain box (or an icon when the
// diagram is an infrastructure one, see mermaidToPage).
const MM_BR=[['(((',[')))'],'ellipse'],['([',['])'],'terminator'],['[[',[']]'],'predefined'],['[(',[')]'],'cylinder'],['((',['))'],'circle'],['{{',['}}'],'hexagon'],['[/',['/]','\\]'],'parallelogram'],['[\\',['\\]','/]'],'parallelogram'],['(',[')'],'rounded'],['[',[']'],''],['{',['}'],'diamond'],['>',[']'],'callout']];
// Names used by the newer  A@{ shape: cyl, label: "x" }  form.
const MM_SHAPE={rect:'',rounded:'rounded',stadium:'terminator',pill:'terminator',terminal:'terminator',subproc:'predefined',subroutine:'predefined',cyl:'cylinder',cylinder:'cylinder',db:'cylinder',database:'cylinder',circle:'circle',circ:'circle','dbl-circ':'ellipse',diam:'diamond',diamond:'diamond',decision:'diamond',hex:'hexagon',hexagon:'hexagon','lean-r':'parallelogram','lean-l':'parallelogram',doc:'document',document:'document',docs:'multidoc',cloud:'cloud',tri:'triangle',text:'text',delay:'delay','notch-rect':'card',card:'card'};
// Label text: quotes, Markdown-string backticks, entity codes (#quot; #35;), <br> and Font Awesome
// prefixes are resolved; other HTML tags are dropped (text only, never parsed as markup).
function mmText(s){s=String(s??'').trim();if(/^".*"$/s.test(s))s=s.slice(1,-1);if(/^`.*`$/s.test(s))s=s.slice(1,-1).replace(/\*\*|__/g,'');
  return s.replace(/<br\s*\/?>/gi,'\n').replace(/<\/?[a-z][^>]*>/gi,'').replace(/\bfa[bklrs]?:fa-[\w-]+\s*/g,'').replace(/#(\w+);/g,(m,c)=>/^\d+$/.test(c)?String.fromCodePoint(Math.min(+c,0x10FFFF)):({quot:'"',amp:'&',lt:'<',gt:'>',apos:"'",nbsp:' ',semi:';',colon:':'}[c]??m)).replace(/\\n/g,'\n').trim();}
// Split the source into statements: newlines and semicolons end one, except inside quotes or
// brackets (Mermaid allows a label to span lines). Front matter, directives and comments go first.
function mmStatements(txt){txt=txt.replace(/^\uFEFF/,'').replace(/[^\S\n]+/g,' ').trimStart();if(/^--- ?\n/.test(txt)){const e=txt.search(/\n--- ?(\n|$)/);if(e>=0)txt=txt.slice(e+4);}
  txt=txt.replace(/%%\{[\s\S]*?\}%%/g,'').replace(/^[ \t]*```[ \t]*(mermaid)?[ \t\r]*$/gm,'');
  const out=[];let cur='',q=false,depth=0;
  for(const line of txt.split(/\r?\n/)){if(!q&&/^\s*%%/.test(line))continue;const L=q?line:line.replace(/\s%%(?!\{).*$/,'');
    for(const c of L){if(c==='"')q=!q;if(!q){if('[({'.includes(c))depth++;else if('])}'.includes(c))depth=Math.max(0,depth-1);if(c===';'&&!depth&&!/#\w+$/.test(cur)){out.push(cur);cur='';continue;}}cur+=c;}
    // Inside quotes, and inside the attributes of  A@{ … } , a statement goes on in the next line.
    if(q||/@\{[^}]*$/.test(cur)){cur+='\n';continue;}out.push(cur);cur='';depth=0;}
  if(cur)out.push(cur);return out.map(s=>s.trim()).filter(Boolean);}
// Parse a flowchart into { dir, nodes: Map id -> {label,shape,cls,style}, links, subs, classes,
// skipped }. A hand-written scanner rather than one regular expression, because chains, "&" lists,
// inline link text and nested brackets cannot be told apart reliably otherwise.
function parseMermaid(txt){
  const R={dir:'LR',nodes:new Map(),links:[],subs:[],classes:{},skipped:[]};const stack=[];
  const touch=id=>{let n=R.nodes.get(id);if(!n){n={id,label:null,shape:null,cls:[],style:''};R.nodes.set(id,n);}if(stack.length&&!n.sub)n.sub=stack[stack.length-1];return n;};
  const LINK=/^([<ox])?(?:(-{2,})([->ox])|(={2,})([=>ox])|(-\.+-)([>ox])?|(~{3,}))/u;
  const OPEN=[[/^([<ox])?--(?![->])\s*/,/(-{2,})([->ox])/,'-'],[/^([<ox])?==(?![=>])\s*/,/(={2,})([=>ox])/,'='],[/^([<ox])?-\.(?![.-])\s*/,/(\.+-)([>ox])?/,'.']];
  const scan=s=>{let i=0;const ws=()=>{while(i<s.length&&/\s/.test(s[i]))i++;};
    const node=()=>{ws();const st=i;while(i<s.length){const c=s[i];if(/[\p{L}\p{N}_]/u.test(c)){i++;continue;}
          if(i>st&&(c==='-'||c==='.'||c==='/')&&/[\p{L}\p{N}_]/u.test(s[i+1]||'')&&!LINK.test(s.slice(i))){i++;continue;}break;}
        if(i===st)return null;const id=s.slice(st,i);if(['end','subgraph'].includes(id)&&i===s.length)return null;const n=touch(id);
        if(s.startsWith('@{',i)){const e=s.indexOf('}',i);if(e<0)return null;const body=s.slice(i+2,e);i=e+1;const sh=(body.match(/shape\s*:\s*"?([\w-]+)/)||[])[1],lb=(body.match(/label\s*:\s*("[^"]*"|[^,}\n]+)/)||[])[1];if(sh&&MM_SHAPE[sh]!==undefined)n.shape=MM_SHAPE[sh];if(lb)n.label=mmText(lb);}
        else{const at=i;ws();const br=MM_BR.find(b=>s.startsWith(b[0],i));if(!br)i=at;else{let j=i+br[0].length,end=-1,len=0;
            // A quoted label ends at its closing quote; an unquoted one at the first matching closer.
            const lead=s.slice(j).match(/^\s*/)[0].length;if(s[j+lead]==='"'){const e=s.indexOf('"',j+lead+1);if(e<0)return null;const rest=s.slice(e+1),t=rest.match(/^\s*/)[0].length;const cl=br[1].find(c=>rest.startsWith(c,t));if(!cl)return null;n.label=mmText(s.slice(j,e+1));n.shape=br[2];i=e+1+t+cl.length;}
            else{for(const c of br[1]){const e=s.indexOf(c,j);if(e>=0&&(end<0||e<end)){end=e;len=c.length;}}if(end<0)return null;n.label=mmText(s.slice(j,end));n.shape=br[2];i=end+len;}}}
        const c=s.slice(i).match(/^\s*:::([\w-]+)/);if(c){n.cls.push(c[1]);i+=c[0].length;}return id;};
    const group=()=>{const ids=[];for(;;){const id=node();if(id==null)return ids.length?ids:null;ids.push(id);ws();if(s[i]==='&'){i++;continue;}return ids;}};
    const link=()=>{ws();const e=s.slice(i).match(/^[\w-]+@(?=[<ox]?[-=~])/);if(e)i+=e[0].length;const r=s.slice(i);let m=r.match(LINK);
        // "o" and "x" are link heads only when a dash follows directly and a space came before.
        const head=(c,end)=>c==='>'||c==='<'?'arrow':c==='o'?'circle':c==='x'?'bar':'none';
        if(m){i+=m[0].length;const kind=m[2]?'-':m[4]?'=':m[6]?'.':'~';const L={start:head(m[1]),end:head(m[3]||m[5]||m[7]),kind,label:''};ws();if(s[i]==='|'){const j=s.indexOf('|',i+1);if(j<0)return null;L.label=mmText(s.slice(i+1,j));i=j+1;}return L;}
        for(const[op_,cl,kind]of OPEN){m=r.match(op_);if(!m)continue;const rest=r.slice(m[0].length);let off=0;if(rest[0]==='"'){const q=rest.indexOf('"',1);if(q>0)off=q+1;}const c=rest.slice(off).match(cl);if(!c)continue;
          i+=m[0].length+off+c.index+c[0].length;return{start:head(m[1]),end:head(c[2]),kind,label:mmText(rest.slice(0,off+c.index))};}
        return null;};
    let a=group();if(!a)return false;const links=[];
    for(;;){ws();if(i>=s.length)break;const l=link();if(!l)return false;const b=group();if(!b)return false;if(R.links.length+links.length+a.length*b.length>MAX_LINKS)throw new Error(`it has more than ${MAX_LINKS.toLocaleString('en')} links`);for(const x of a)for(const y of b)links.push(Object.assign({a:x,b:y},l));a=b;}
    R.links.push(...links);return true;};
  // A shape may be called title-svc or click; a keyword is not followed by a link.
  const mmLink=/^\s*(@\{|&|[<ox]?(--|==|-\.|~~~))/;let seenHead=false;
  for(const s of mmStatements(txt)){let m;
    if((m=s.match(/^(?:flowchart|graph)(?:-elk)?(?![\w-])\s*(TB|TD|BT|RL|LR)?/i))&&!mmLink.test(s.slice(m[0].length))){if(!seenHead&&m[1])R.dir=m[1].toUpperCase()==='TD'?'TB':m[1].toUpperCase();seenHead=true;const rest=s.slice(m[0].length).trim();if(!rest||scan(rest))continue;R.skipped.push(s);continue;}
    if((m=s.match(/^subgraph(?![\w-])\s*(.*)$/s))&&!mmLink.test(m[1])){let id=m[1].trim(),label=id;const t=id.match(/^([^\s\["]+)\s*\[(.*)\]$/s);if(t){id=t[1];label=t[2];}label=mmText(label)||'Zone';const sub={id:mmText(id)||'sub'+R.subs.length,label,parent:stack[stack.length-1]||null};R.subs.push(sub);stack.push(sub);continue;}
    if(/^end$/i.test(s)){stack.pop();continue;}
    if(/^direction\s+(TB|TD|BT|RL|LR)$/i.test(s)||(m=s.match(/^(linkStyle|click|accTitle|accDescr|title)(?![\w-])/))&&!mmLink.test(s.slice(m[0].length)))continue;
    if((m=s.match(/^classDef\s+([\w,-]+)\s+(.+)$/s))){m[1].split(',').forEach(c=>R.classes[c]=m[2]);continue;}
    if((m=s.match(/^class\s+([\w,\s.-]+?)\s+([\w-]+)$/))){m[1].split(',').forEach(id=>{const n=R.nodes.get(id.trim());if(n)n.cls.push(m[2]);});continue;}
    if((m=s.match(/^style\s+([\w.-]+)\s+(.+)$/s))){const n=R.nodes.get(m[1]);if(n)n.style=m[2];continue;}
    if(!scan(s))R.skipped.push(s);}
  // A subgraph can be used like a node ("A --> dmz"): drop the stand-in node, the link goes to the zone.
  for(const u of R.subs)if(R.nodes.has(u.id)&&R.nodes.get(u.id).label==null)R.nodes.delete(u.id);
  return R;}
// Colours from  fill:#f9f,stroke:#333,color:#fff,stroke-dasharray: 5 5  (plain values only).
function mmStyle(n,css){for(const kv of String(css||'').split(/[,;]/)){const i=kv.indexOf(':');if(i<0)continue;const k=kv.slice(0,i).trim(),v=kv.slice(i+1).trim();if(k==='stroke-dasharray'){if(dashOf(v))n.style.dash=dashOf(v);continue;}if(!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v))continue;
    const h=v.length===4?'#'+[...v.slice(1)].map(c=>c+c).join(''):v;if(n.kind==='icon'){if(k==='stroke')n.style.color=n.style.fill=h;}else if(k==='fill')n.style.fill=h;else if(k==='stroke')n.style.stroke=h;else if(k==='color')n.style.text=h;}}
buildFromMermaid=function(txt,newPg){
  const kind=(mmStatements(txt)[0]||'').match(/^(sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|journey|mindmap|gitGraph|timeline|quadrantChart|C4\w+|architecture)/);if(kind){toast(`Mermaid charts of the type ${kind[1]} cannot be imported: they are no diagrams of things and connections`,6000);return null;}
  const M=parseMermaid(txt);if(!M.nodes.size){toast('No Mermaid nodes found');return null;}
  // Plain boxes become icons when this is an infrastructure diagram: at least half of them name a
  // device. In an ordinary flowchart ("Check user", "Send mail") they stay boxes.
  const plain=[...M.nodes.values()].filter(n=>!n.shape),lab=n=>n.label??n.id;const infra=plain.filter(n=>guessIcon(lab(n).split('\n')[0])).length*2>=plain.length;
  checkSize(M.nodes.size,M.links.length);const p=startImport('Imported Mermaid',newPg),ids=new Map(),made=[],parentOf=new Map();
  for(const n of M.nodes.values()){let lines=lab(n).split('\n'),said=false;let ip=!n.shape&&lines.length>1&&isAddr(lines[lines.length-1])?lines.pop().trim():'';if(!ip){const q=bracketAddr(lines[0]);if(q.ip){ip=q.ip;lines[0]=q.name;said=true;}}const g=!n.shape&&infra?guessIcon(lines[0]):'';
    const o=makeNode(LIB.find(i=>i.id===(g||'s_rect_basic')),0,0);if(n.shape)o.type=n.shape;o.label=lines.join('\n');o.layer=p.activeLayer;if(ip)o.data={ip,show:true};if(said&&o.kind==='shape')o.style.details=true;
    // Room for the label: boxes grow with their text.
    if(!g){const w=Math.max(...lines.map(l=>measure(l,13)));const pad=['diamond','hexagon','circle','ellipse','parallelogram'].includes(o.type)?1.7:1.15;o.w=Math.round(clamp(w*pad+26,90,260));o.h=Math.round(Math.max(o.type==='diamond'?80:o.type==='circle'?o.w:o.type==='cylinder'?64:44,wrap(o.label,o.w-14,13).length*17*(pad>1.5?1.6:1)+(said?32:16)));}
    n.cls.forEach(c=>mmStyle(o,M.classes[c]));if(M.classes.default&&!n.cls.length)mmStyle(o,M.classes.default);mmStyle(o,n.style);made.push(o);ids.set(n.id,o.id);}
  const zoneOf_=new Map();const zones=M.subs.map((s,i)=>{const c=s.label.match(/^(.*?)\s*[·|(,-]?\s*(\d+\.\d+\.\d+\.\d+\/\d+)\)?\s*$/s);const cidr=c&&ipv4(c[2])?c[2]:'';const z=addZone(p,(cidr?c[1].trim()||cidr:s.label).replace(/\n/g,' '),i,cidr);const v=s.label.match(/\bVLAN\s*(\d{1,4})\b/i);if(v)z.data.vlan=v[1];zoneOf_.set(s,z.id);if(!ids.has(s.id))ids.set(s.id,z.id);return z;});
  M.subs.forEach(s=>{if(s.parent)parentOf.set(zoneOf_.get(s),zoneOf_.get(s.parent));});for(const n of M.nodes.values())if(n.sub)parentOf.set(ids.get(n.id),zoneOf_.get(n.sub));
  let loops=0;for(const l of M.links){if(l.kind==='~')continue;const a=ids.get(l.a),b=ids.get(l.b);if(!a||!b)continue;if(a===b){loops++;continue;}const e=makeEdge({id:a,port:'auto'},{id:b,port:'auto'},{label:l.label});e.layer=p.activeLayer;e.style.start=l.start;e.style.end=l.end;if(l.kind==='.')e.style.dash='4 4';if(l.kind==='=')e.style.sw=3;p.edges.push(e);}
  return finishImport(p,made,zones,parentOf,M.dir,`Built ${made.length} shape${made.length===1?'':'s'} from Mermaid`+(M.skipped.length?`. ${M.skipped.length} line${M.skipped.length>1?'s were':' was'} not understood: ${M.skipped[0].slice(0,60)}`:'')+(loops?`. ${loops} link${loops>1?'s':''} from a shape to itself left out`:''));};

/* ---------- CSV inventory ---------- */
// Quote a CSV field when needed (RFC 4180). Text that a spreadsheet would run as a formula (= + - @
// at the start) gets a leading apostrophe, which the importer takes off again; plain numbers are left
// alone. Exports carry names from imported files, so this matters when someone opens one in Excel.
csvq=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v)&&!/^[+-]?\d+([.,]\d+)?$/.test(v))v="'"+v;return/[",;\n\r\t]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
// The delimiter used most in the first line (outside quotes): comma, semicolon (Excel in many
// European locales), tab (pasted from a spreadsheet) or pipe.
function csvDelim(t){const h=(t.split(/\r?\n/).find(l=>l.trim()&&!/^sep=/i.test(l))||'').replace(/"[^"]*"/g,'');const m=t.match(/^sep=(.)\s*$/im);if(m)return m[1];let best=',',n=0;for(const d of[',',';','\t','|']){const k=h.split(d).length-1;if(k>n){n=k;best=d;}}return best;}
parseCSV=function(t,d){t=String(t).replace(/^\uFEFF/,'');d=d||csvDelim(t);t=t.replace(/^sep=.\r?\n/i,'');const rows=[];let row=[],f='',q=false;
  for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++;}else q=false;}else f+=c;}else if(c==='"'&&!f.trim()){q=true;f='';}else if(c===d){row.push(f);f='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f='';}else f+=c;}
  if(f||row.length){row.push(f);rows.push(row);}return rows.filter(r=>r.some(x=>x.trim()));};
// Column names understood for each field. A header matches when it equals one of these, or contains
// one of them as whole words ("Mgmt IP" has the word ip; "Description" and "Hostname" do not).
const CSV_COLS={label:['label','name','device','asset','device name','asset name','title'],type:['type','device type','kind','role','device role','category','class'],host:['hostname','host','fqdn','dns name','computer name','host name'],ip:['ip','ip address','ipv4','ipv4 address','address','management ip','mgmt ip','primary ip','ipv6'],
  vlan:['vlan','vlan id','vid'],os:['os','operating system','os version','os / model','platform'],model:['model','hardware','product'],owner:['owner','team','responsible','contact'],crit:['criticality','crit','priority','severity','tier'],
  zone:['zone','segment','site','location','network zone','network','group'],subnet:['subnet','cidr','prefix','network address'],links:['connects to','connected to','connections','links','link','uplink','uplinks','peers','neighbors','neighbours','parent'],
  mac:['mac','mac address'],gateway:['gateway','default gateway'],notes:['notes','note','description','comment','comments','remarks'],attack:['att&ck','attack','technique','techniques'],stride:['stride','threats'],page:['page','diagram','sheet']};
// "AssetName" and "IPAddress" are also read as "asset name" and "ip address". rows help to pick the type column.
function csvColumns(H,rows=[]){const words=h=>h.trim().toLowerCase().replace(/[_\s]+/g,' ');const heads=H.map(words),split=H.map(h=>words(h.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/([A-Z]{2,})([A-Z][a-z]{2,})/g,'$1 $2'))),C={},taken=new Set();
  // Several columns can say what a device is. NetBox has Role ("Access switch") and Type ("C9300-48P"): the one
  // whose values are understood best is taken, and the other may be the model.
  const known=v=>!!guessIcon(v)||LIB.some(i=>i.kind==='icon'&&i.name.toLowerCase()===v.trim().toLowerCase());const cand=heads.map((h,i)=>i).filter(i=>CSV_COLS.type.includes(heads[i])||CSV_COLS.type.includes(split[i]));
  if(cand.length>1&&rows.length){const score=i=>rows.slice(0,300).reduce((a,r)=>a+(known(r[i]||'')?1:0),0);const best=cand.reduce((a,b)=>score(b)>score(a)?b:a);C.type=best;taken.add(best);}
  for(const pass of[0,1])for(const[k,names]of Object.entries(CSV_COLS)){if(C[k]>=0)continue;let i=-1;
      if(pass===0)for(const n of names){i=heads.findIndex((h,j)=>!taken.has(j)&&(h===n||split[j]===n));if(i>=0)break;}
      else for(const n of names){i=heads.findIndex((h,j)=>!taken.has(j)&&[h,split[j]].some(x=>(` ${x.replace(/[^a-z0-9&]+/g,' ')} `).includes(` ${n} `)));if(i>=0)break;}
      if(i>=0){C[k]=i;taken.add(i);}else if(pass)C[k]=-1;}
  if(C.model<0){const i=heads.findIndex((h,j)=>!taken.has(j)&&(h==='type'||h==='device type'));if(i>=0)C.model=i;}
  return C;}
// "VLAN 30", "30 (Servers)" and "Servers (30)" -> 30. Lists and ranges stay as they are.
const csvVlan=v=>{const m=v.match(/^vlans?[\s_-]*(\d[\d\s,;-]*)$/i)||v.match(/^(?:vlan[\s_-]*)?(\d{1,4})\s*[(:–-]\s*[a-z].*$/i)||v.match(/^[^\d(]+\((?:vlan\s*)?(\d{1,4})\)$/i);return m?m[1].trim():v;};
// "Connects to": names separated by ; , | or line breaks, each with an optional label in brackets. A name that
// contains one of these characters stands in double quotes.
function csvLinks(t){const out=[],re=/\s*(?:"((?:[^"]|"")*)"\s*(?:\(([^)]*)\))?|([^;|,\n]+))?\s*(?:[;|,\n]|$)/y;while(re.lastIndex<t.length){const at=re.lastIndex,m=re.exec(t);if(!m){re.lastIndex=at+1;continue;}if(re.lastIndex===at)re.lastIndex=at+1;if(m[1]!=null)out.push({name:m[1].replace(/""/g,'"'),label:m[2]||'',exact:true});else if(m[3]&&m[3].trim())out.push({name:m[3].trim(),label:''});}return out;}
const csvName=n=>{n=String(n).replace(/\s+/g,' ').trim();return/[;|,"()]/.test(n)?`"${n.replace(/"/g,'""')}"`:n;};
// "HQ 10.0.0.0/16 > Servers": the zones around a shape from the outside in, each with its subnet if it has one.
const ZONE_SEP=/\s+>\s+/;
function csvZones(zn,cidr){const segs=(zn?zn.split(ZONE_SEP):[]).map(t=>{t=t.trim();const m=cidrOf(t)&&t.match(/\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}/);if(!m)return{name:t,cidr:''};return{name:t.replace(m[0],'').replace(/[\s·|(),-]+$/,'').trim()||m[0],cidr:m[0]};}).filter(x=>x.name);
  if(cidr&&cidrOf(cidr)){if(!segs.length)segs.push({name:cidr,cidr});else if(!segs[segs.length-1].cidr)segs[segs.length-1].cidr=cidr;}return segs;}
// True when text is probably a CSV inventory: its first line has a delimiter and at least two known
// column names. Used for files without a .csv extension and for dropped text.
function looksCSV(s){const first=s.split(/\r?\n/).find(l=>l.trim())||'';const d=csvDelim(first);if(!first.includes(d))return false;const H=parseCSV(first,d)[0]||[];const C=csvColumns(H);return Object.values(C).filter(i=>i>=0).length>=2;}
// The VLANs an inventory puts on a zone, as hlyVlanClash() reads them: with the names and subnets of these zones.
function csvVlans(rows,val){const zones=new Map(),out=new Map();for(const r of rows){const segs=csvZones(val(r,'zone'),val(r,'subnet')),z=segs[segs.length-1],k=segs.map(x=>x.name+' '+x.cidr).join('>').toLowerCase();if(!z)continue;if(!zones.has(k))zones.set(k,{z,vlans:new Set()});zones.get(k).vlans.add(csvVlan(val(r,'vlan')));}
  for(const{z,vlans}of zones.values()){const id=[...vlans][0];if(vlans.size!==1||!/^\d{1,4}$/.test(id))continue;const v=out.get(id)||{id,names:[],nets:[]};out.set(id,v);v.names.push(bareZone(z.name));if(z.cidr)v.nets.push(z.cidr);}return[...out.values()].sort((a,b)=>a.id-b.id);}
// Returns the pages made. When a VLAN number means another network in this diagram, it asks first where the inventory goes and returns
// none yet. o.where: the answer, 'replace' (a diagram of its own) or 'add'; o.then runs once it is imported.
importCSV=function(text,name,o={}){const rows=parseCSV(text);checkSize(rows.length,0);if(rows.length<2)throw new Error('the CSV needs a header row and at least one data row');const C=csvColumns(rows[0],rows.slice(1));if(C.label<0&&C.host<0)throw new Error('no Name or Hostname column. Columns found: '+rows[0].map(h=>h.trim()).filter(Boolean).slice(0,8).join(', '));
  const v=(r,k)=>C[k]>=0?(r[C[k]]||'').trim().replace(/^'(?=[=+\-@])/,''):'';
  // One page per value of a Page column (a multi-page VisionChart export), otherwise one page.
  const byPage=new Map();for(const r of rows.slice(1)){if(!(v(r,'label')||v(r,'host')))continue;const k=v(r,'page');if(!byPage.has(k))byPage.set(k,[]);byPage.get(k).push(r);}
  if(!byPage.size)throw new Error('no rows with a name');const vlans=csvVlans([].concat(...byPage.values()),v),clash=o.where?[]:hlyVlanClash({vlans});if(clash.length){const k=[...byPage.values()].reduce((a,l)=>a+l.length,0),d=openDialog('Import inventory',`<p style="margin:0 0 8px">Read <b>${esc(name||'the inventory')}</b>: ${k} asset${k===1?'':'s'}.</p>${whereField(clash)}`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="csvWhere">Import</button>`);
    d.querySelector('#csvWhere').onclick=()=>{const where=d.querySelector('input[name="hlyMode"]:checked').value,was=hist.cur;closeDialog();try{importCSV(text,name,{where,then:o.then});}catch(err){toast('Couldn’t import: '+plainError(err),6000);}if(hist.cur!==was)roomForDrawing();};return[];}
  const own=o.where==='replace';leaveDemo();let total=0,nZones=0;const missing=new Set();const done=[];
  for(const[pn,list]of byPage){const pageName=(byPage.size>1&&pn)||name||'Imported inventory',p=newPage(own?pageName:uniquePageName(pageName));const zones=new Map(),made=[],parentOf=new Map(),links=[],byName=new Map(),norm=t=>t.replace(/\s+/g,' ').trim().toLowerCase();
    // Two zones may share a name ("Guest" at every site) and differ in the subnet. A row that names no subnet
    // belongs to the one there is, if there is only one.
    const where=new Map(list.map(r=>[r,csvZones(v(r,'zone'),v(r,'subnet'))])),path=(segs,k)=>segs.slice(0,k).map(x=>norm(x.name)).join('>'),nets=new Map();
    for(const segs of where.values())segs.forEach((x,i)=>{const k=path(segs,i+1);if(!nets.has(k))nets.set(k,new Set());if(x.cidr)nets.get(k).add(x.cidr);});
    const zoneFor=segs=>{let up=null,key='';segs.forEach((x,i)=>{const n=nets.get(path(segs,i+1)),cidr=x.cidr||(n&&n.size===1?[...n][0]:'');key+='>'+norm(x.name)+'|'+cidr;if(!zones.has(key)){const z=Object.assign(addZone(p,x.name,zones.size,cidr),{_v:new Set()});zones.set(key,z);if(up)parentOf.set(z.id,up.id);}up=zones.get(key);});return up;};
    for(const r of list){const label=v(r,'label')||v(r,'host');const n=makeNode(guessItem(label+' '+v(r,'host'),v(r,'type')),0,0);n.layer=p.activeLayer;n.label=label;const cr=v(r,'crit').toLowerCase();const d={};
      for(const k of['host','ip','vlan','os','model','owner','notes','attack','mac','gateway'])if(v(r,k))d[k]=k==='vlan'?csvVlan(v(r,k)):v(r,k);if(['low','medium','high','critical'].includes(cr))d.crit=cr;{const t=v(r,'stride').toUpperCase().replace(/[\s,;]+/g,'');if(/^[STRIDE]{1,6}$/.test(t))d.stride=Object.fromEntries([...t].map(c=>[c,true]));}if(d.host||d.ip)d.show=true;n.data=d;made.push(n);
      for(const k of[label,d.host,d.ip])if(k&&!byName.has(norm(k)))byName.set(norm(k),n);
      const segs=where.get(r),z=segs.length?zoneFor(segs):d.vlan?zoneFor([{name:'VLAN '+d.vlan,cidr:''}]):null;if(z){z._v.add(d.vlan||'');parentOf.set(n.id,z.id);}
      if(v(r,'links'))links.push([n,v(r,'links')]);}
    // A zone whose members all share one VLAN takes that VLAN.
    for(const z of zones.values()){const s=z._v;delete z._v;if(s.size===1&&/^\d{1,4}$/.test([...s][0]))z.data.vlan=[...s][0];}
    // A link may also end on a zone: by its name, or by the whole path when the name is not enough.
    const zoneName=new Map();for(const[k,z]of zones){const full=k.slice(1).split('>').map(x=>x.split('|').filter(Boolean).join(' ')).join(' > ');for(const q of[full,k.slice(1).split('>').map(x=>x.split('|')[0]).join(' > '),norm(z.label)])if(!zoneName.has(q))zoneName.set(q,z);}
    const find=t=>byName.get(norm(t))||zoneName.get(norm(t));
    // Two entries for the same device are two cables. Many inventories list a cable on both devices, though: an entry in the
    // other direction is that same cable if its label is the same, or missing on one side.
    const pair=new Map();for(const[n,txt]of links)for(const l of find(txt)?[{name:txt,label:''}]:csvLinks(txt)){let t=find(l.name),lab=l.label;const m=!t&&!l.exact&&l.name.match(/^(.*?)\s*\(([^)]*)\)$/);if(m){t=find(m[1]);lab=m[2];}
        if(!t){missing.add(l.name);continue;}if(t===n)continue;const back=pair.get(t.id+' '+n.id)||[],same=back.findIndex(q=>q.label===lab),any=same>=0?same:back.findIndex(q=>!q.label||!lab);if(any>=0){const q=back.splice(any,1)[0];if(!q.label)q.label=lab;continue;}
        const e=makeEdge({id:n.id,port:'auto'},{id:t.id,port:'auto'},{label:lab});{const k=n.id+' '+t.id;pair.has(k)?pair.get(k).push(e):pair.set(k,[e]);}e.style.end='none';e.layer=p.activeLayer;p.edges.push(e);}
    total+=made.length;nZones+=zones.size;done.push([p,made,[...zones.values()],parentOf]);}
  // Clean and lay out every page first, then add them together so one undo removes the import.
  for(const[p,made,zones,parentOf]of done){p.nodes=[...zones,...made];const c=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=c.nodes;p.edges=c.edges;layoutToFit(p,made,zones,parentOf);routeAround(p);}
  let kept=null;if(own){kept=keepAside();const nd=newDoc();nd.title=/^Imported \w+$/.test(name||'Imported x')?nd.title:cleanText(name,120);nd.pages=done.map(([p])=>p);if(typeof navStack!=='undefined')navStack.length=0;openDoc(nd,true);}
  else{if(!blankDoc())holdVlans({vlans});const at=doc.pages.length;done.forEach(([p])=>doc.pages.push(p));doc.active=at;settleIn(done.map(([p])=>p),name||done[0][0].name);sel.clear();selChanged();commit();refreshAll();requestAnimationFrame(()=>fit());}
  const miss=[...missing],say=n=>toast(`Imported ${total} asset${total===1?'':'s'}${nZones?` into ${nZones} zone${nZones===1?'':'s'}`:''}`+(miss.length?`. Not found, so not linked: ${miss.slice(0,3).join(', ')}${miss.length>3?` and ${miss.length-3} more`:''}`:'')+keptText(n),n!==''?6000:miss.length?7000:2600);
  if(kept)kept.then(n=>{say(n);if(o.then)o.then();});else{say('');if(o.then)o.then();}return done.map(d=>d[0]);};
// Inventory CSV of every page: one row per asset with its zone, subnet and links, so the file can be
// edited in a spreadsheet and imported again. A link is listed once, on its source, by label (by
// hostname when several shapes share the label); a link label follows in brackets. Nested zones are written as a
// path (see csvZones), and the VLAN of the zone stands in for a missing one.
exportCSV=function(){const H=['Page','Label','Type','Hostname','IP','VLAN','Zone','Subnet','OS','Model','MAC','Gateway','Owner','Criticality','ATT&CK','STRIDE','Connects to','Notes'];const out=[H.join(',')];
  const rows=invRows(),onPage=new Map();for(const r of rows){if(!onPage.has(r._p))onPage.set(r._p,new Map());onPage.get(r._p).set(r.id,r);}
  for(const[p,set]of onPage){const count=new Map();for(const r of set.values())count.set(r.label.toLowerCase(),(count.get(r.label.toLowerCase())||0)+1);const flat=s=>String(s).replace(/[;|,\n]+/g,' ').trim();
    const nm=r=>csvName(count.get(r.label.toLowerCase())>1&&(r.host||r.ip)||r.label||r.host);const to=new Map();
    const all=p.nodes.filter(z=>z.kind==='container'&&z.type!=='rack'),up=zoneParents(all,all),byId=new Map(all.map(z=>[z.id,z])),names=new Map(),ends=new Map(),used=new Set(),one=t=>String(t||'Zone').replace(/\s+/g,' ').replace(/ > /g,' - ').trim();
    const seg=z=>{const zn=zoneNet(z),l=one(z.label);return zn&&!cidrOf(l)?`${l} ${zn.cidr}`:l;};
    for(const z of all){let t=one(z.label),q=up.get(z.id);for(let k=0;q&&k<20;k++){t=seg(byId.get(q))+' > '+t;q=up.get(q);}const net=()=>t.toLowerCase()+'|'+(zoneNet(z)?.cidr||'');for(let k=2,base=t;used.has(net());k++)t=`${base} (${k})`;used.add(net());names.set(z.id,t);const zn=zoneNet(z);ends.set(z.id,csvName(zn&&!cidrOf(one(z.label))?`${t} ${zn.cidr}`:t));}
    for(const e of p.edges){let a=set.get(e.s.id),b=set.get(e.t.id);let end=b&&nm(b);if(!a&&b&&ends.has(e.s.id)){a=b;end=ends.get(e.s.id);}else if(a&&!b&&ends.has(e.t.id))end=ends.get(e.t.id);if(!a||!end||a===b&&!ends.has(e.s.id))continue;if(!to.has(a.id))to.set(a.id,[]);const l=flat(e.label||'').replace(/[()]/g,' ').trim();to.get(a.id).push(end+(l?` (${l})`:''));}
    for(const r of set.values()){const n=nodeById(r.id,p),d=n.data||{},z=zoneOf(n,p),zn=zoneNet(z);
      out.push([p.name,r.label,r.type,r.host,r.ip,r.vlan||zoneVlan(z),z?names.get(z.id)||'':'',zn?zn.cidr:'',r.os,d.model||'',d.mac||'',d.gateway||'',r.owner,r.crit,r.attack,r.stride,(to.get(r.id)||[]).join('; '),r.notes].map(csvq).join(','));}}
  return out.join('\n');};
openImportCSV=function(){openDialog('Import asset inventory (CSV)',`<p class="muted" style="margin:0">One row per asset, separated by commas, semicolons or tabs (paste straight from a spreadsheet). Columns it knows: <span class="mono">Name, Type, Hostname, IP, VLAN, Zone, Subnet, OS, Model, MAC, Gateway, Owner, Criticality, ATT&amp;CK, STRIDE, Connects to, Notes</span>. Rows are grouped into zones, and “Connects to” (names, hostnames or IPs separated by <span class="mono">;</span>) becomes links. VisionChart’s own inventory export imports as it is.</p>
  <textarea id="csvIn" class="mono" rows="10" aria-label="CSV text">Name,Type,Hostname,IP,VLAN,Zone,Subnet,Criticality,Owner,Connects to
Edge firewall,firewall,fw01,10.0.0.1,,Perimeter,10.0.0.0/24,critical,NetOps,core-sw (trunk)
core-sw,switch,core-sw,10.0.10.2,10,Core,10.0.10.0/24,high,NetOps,pve01; nas01
pve01,hypervisor,pve01,10.0.10.11,10,Core,10.0.10.0/24,high,Lab,
nas01,nas,nas01,10.0.10.20,10,Core,10.0.10.0/24,high,Lab,
SIEM,siem,siem01,10.0.20.5,20,Security,10.0.20.0/24,critical,SecOps,core-sw</textarea>`,`<button class="btn" id="csvFile">Choose file…</button><button class="btn" data-x>Cancel</button><button class="btn primary" id="csvGo">Import</button>`);
  $('#csvIn').addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});$('#csvFile').onclick=()=>{closeDialog();fileAny.click();};$('#csvGo').onclick=()=>{const t=$('#csvIn').value;closeDialog();try{importCSV(t,'Imported inventory');}catch(err){toast('Couldn’t import: '+err.message,6000);}};};

/* ---------- files of any kind ---------- */
// JSON formats other than VisionChart's own: { test(object), run(object, file name) }. Later modules
// add to this list.
const JSON_IMPORTERS=[];
// Work out what an opened, dropped or pasted file is and import it. Formats that cannot be read get a
// message saying what to do instead.
importText=async function(t,name=''){const nm=name.toLowerCase(),s=String(t||'').replace(/^\uFEFF/,'').trim(),raw=String(t||'').replace(/^\uFEFF?(?:[ \t]*\r?\n)*/,'');   // raw keeps the spaces before the first word: a drawing needs them
  const say=m=>toast(`Couldn’t import ${name||'that file'}: ${m}`,7000);
  try{
    if(!s)return say('it is empty');
    if(s.startsWith('PK\u0003\u0004'))return say('it was read as text. Open it with File › Open file');
    const c=readerFor(s,name),r=c&&FILE_READERS.find(x=>x.first&&x.test(c));if(r){addGraphs(await r.read(c),name,r.name);return;}
    if(s.slice(0,4000).includes('\u0000'))return say('it is not a text file');
    if(!/^\{\\rtf/.test(s)&&(nm.endsWith('.json')||s.startsWith('{')||s.startsWith('['))){let o;try{o=JSON.parse(s);}catch(e){if(nm.endsWith('.json')||s.startsWith('{'))return say('the JSON is damaged or incomplete');}
      if(o){if(o.app==='patchbay'){replaceDoc(o,'Opened '+(name||'diagram'));return;}if(o.patchbay==='fragment'){pasteFragment(o,null,null,20);return;}
        const j=JSON_IMPORTERS.find(x=>x.test(o));if(j)return j.run(o,name);const k=Object.assign(readerFor(s,name),{json:o}),q=FILE_READERS.find(x=>x.test(k));if(q){addGraphs(await q.read(k),name,q.name);return;}return say('it is JSON, but not a diagram VisionChart knows');}}
    if(/^<[!?\w]/.test(s)&&!/<mxfile|<mxGraphModel|&lt;mxfile/.test(s.slice(0,2e6))){let x=null;const page=/<(?:html|body|table|ul|ol|p|div|h[1-6])\b/i.test(s.slice(0,5000))&&!/<(?:svg|mxfile|graphml|opml|map|definitions|\w+:definitions|office:document)\b/i.test(s.slice(0,600));if(page||/\.html?$/.test(nm)){await importNotes(s,name);return;}x=xdoc(s).documentElement;const k=Object.assign(readerFor(s,name),{xml:x}),q=FILE_READERS.find(y=>y.test(k));if(q){addGraphs(await q.read(k),name,q.name);return;}if(x)return say('it is XML, but not a diagram VisionChart knows');}
    if(nm.endsWith('.drawio')||nm.endsWith('.xml')||s.startsWith('<')){await importDrawio(s,name.replace(/\.(drawio|xml|svg)$/i,''));return;}
    const blocks=mmBlocks(s);if(blocks.length){const before=hist.undo.length,skip=[];let n=0;for(const b of blocks){const t=mmStart(b);if(MM_OTHER.test(t)){addGraphs(readMermaidOther(t),name,'Mermaid');n++;continue;}buildFromMermaid(b,true)?n++:skip.push(b.trim().split(/\s/)[0]);}if(!n)return;hist.undo.length=Math.min(hist.undo.length,before+1);updateUndo();   // one undo removes them all
      if(blocks.length>1)toast(`Imported ${n} Mermaid chart${n===1?'':'s'}, one page each`+(skip.length?`. Cannot be imported: ${[...new Set(skip)].join(', ')}`:''),5000);return;}
    if(MM_HEAD.test(s)&&!/\.(csv|tsv)$/.test(nm)||/\.(mmd|mermaid)$/.test(nm)){buildFromMermaid(s,true);return;}
    {const k=readerFor(s,name),q=FILE_READERS.find(x=>x.test(k));if(q){addGraphs(await q.read(k),name,q.name);return;}}
    if(/\.(csv|tsv)$/.test(nm)||looksCSV(s)){importCSV(s,name.replace(/\.(csv|tsv|txt)$/i,''));return;}
    // The short notation (a -> b : label) when it is a text of such lines, with or without a sentence between them, otherwise the reader for notes, which finds the connections in sentences and
    // keeps the others as text. In this notation, and in what was typed into the dialog (no file name), other short lines name a shape.
    const T=/^\s*(?:\{\\rtf|<)/.test(s)?null:parseTopology(s),read=!!T&&T.nodes.size>0&&!T.skipped.length&&!/\.(md|html?|rtf|log)$/.test(nm)&&!readAscii(raw),fits=read&&isTopology(s);if(fits){buildFromText(s,true);return;}
    await importNotes(raw,name,read&&!name);
  }catch(err){say(plainError(err));}};

