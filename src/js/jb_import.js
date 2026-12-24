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
function guessIcon(name){const n=String(name||'').toLowerCase();const ws=n.split(/[^a-z0-9]+/).filter(Boolean);const all=new Set(ws.concat(ws.map(w=>w.replace(/\d+$/,'')).filter(Boolean)));
  for(const g of GUESS_WORDS){for(const w of all)if(g.words.has(w))return g.id;if(g.parts.some(x=>n.includes(x)))return g.id;}return'';}
// Library item for an imported node: an explicit type first (icon name, library name, then the same
// word list), then the name, then a generic server.
guessItem=function(name,type){if(type){const t=String(type).toLowerCase().trim();const it=LIB.find(i=>i.kind==='icon'&&(i.type===t||i.name.toLowerCase()===t));if(it)return it;const g=guessIcon(t);if(g)return LIB.find(i=>i.id===g);
    const near=t.length>2&&LIB.find(i=>i.kind==='icon'&&i.name.toLowerCase().includes(t));if(near)return near;}
  return LIB.find(i=>i.id===(guessIcon(name)||'i_compute_server'));};

/* ---------- shared helpers ---------- */
// IPv4 (optionally with a prefix) or IPv6 address as the whole string.
const isAddr=s=>{s=String(s||'').trim();return!!ipv4(s)||(/^[0-9a-f:.]+(\/\d{1,3})?$/i.test(s)&&(s.match(/:/g)||[]).length>1);};
const zoneItem=()=>LIB.find(i=>i.id==='z_zone');
// A page being built by an importer. The page joins the document only in finishImport, so an error
// half way through an import leaves the document untouched.
function startImport(name,newPg){return newPg?newPage(uniquePageName(name)):pg();}
function addZone(p,label,k,cidr){const z=makeNode(zoneItem(),0,0);z.label=label;z.layer=p.activeLayer;z.style.color=CB_PAL[k%CB_PAL.length];if(cidr){z.style.tag=cidr;z.data={cidr};}return z;}
// Clean the new items, lay them out, add the page and commit once. made: shapes, zones: containers,
// parentOf: Map id -> zone id, dir: LR, RL, TB, BT, or '' for whichever fits a screen better.
function finishImport(p,made,zones,parentOf,dir,msg){
  const isNew=!doc.pages.includes(p),old=new Set([...made,...zones].map(o=>o.id));
  if(isNew){p.nodes=[...zones,...made];}else{p.nodes=[...p.nodes.filter(n=>n.kind==='container'&&!old.has(n.id)),...zones,...p.nodes.filter(n=>n.kind!=='container'&&!old.has(n.id)),...made];}
  const c=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=c.nodes;p.edges=c.edges;
  const others=isNew?[]:p.nodes.filter(n=>!old.has(n.id));const b=others.length?unionBox(others.map(labelBox)):null;
  const at=[b?b.x:40,b?b.y+b.h+80:40];if(dir)compoundLayout(p,made,zones,parentOf,dir,...at);else layoutToFit(p,made,zones,parentOf,...at);
  if(isNew){doc.pages.push(p);doc.active=doc.pages.length-1;}
  sel.clear();selChanged();commit();refreshAll();requestAnimationFrame(()=>fit());if(msg)toast(msg,msg.length>60?6000:2600);return p;}

/* ---------- plain text topology ---------- */
// One statement per line:
//   a -> b : label        arrow; also <- , <-> and -- (no arrow); chains work: a -> b -> c
//   name [type] address   declares a shape (type and IPv4 / IPv6 / CIDR optional)
//   zone Name CIDR: a, b  puts shapes in a zone (CIDR optional)
//   # comment             at the start of a line or after a space
function parseTopology(txt){const nodes=new Map(),links=[],zones=[],skipped=[];
  const decl=s=>{let t=s.trim(),type='',ip='';let m=t.match(/\s+(\S+)$/);if(m&&isAddr(m[1])){ip=m[1];t=t.slice(0,m.index).trim();}m=t.match(/\s*\[([^\]]+)\]$/);if(m){type=m[1].trim();t=t.slice(0,m.index).trim();}
    if(!t)return null;const k=t.toLowerCase();let n=nodes.get(k);if(!n){n={name:t,type:'',ip:''};nodes.set(k,n);}if(type)n.type=type;if(ip)n.ip=ip;return k;};
  for(const raw of txt.split(/\r?\n/)){const line=raw.replace(/(^|\s)#.*$/,'').trim();if(!line)continue;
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
    decl(line);}
  return{nodes,links,zones,skipped};}
buildFromText=function(txt,newPg){if(/^\s*(flowchart|graph)\b/m.test(txt))return buildFromMermaid(txt,newPg);
  const T=parseTopology(txt);if(!T.nodes.size){toast('Nothing to build. Use lines like  a -> b : label');return null;}
  const p=startImport('Imported topology',newPg),ids=new Map(),made=[],parentOf=new Map();
  for(const[k,n]of T.nodes){const o=makeNode(guessItem(n.name,n.type),0,0);o.label=n.name;o.layer=p.activeLayer;if(n.ip)o.data={ip:n.ip,show:true};made.push(o);ids.set(k,o.id);}
  const zones=T.zones.map((z,i)=>{const o=addZone(p,z.name,i,z.cidr);z.members.forEach(k=>parentOf.set(ids.get(k),o.id));return o;});
  for(const l of T.links){const e=makeEdge({id:ids.get(l.a),port:'auto'},{id:ids.get(l.b),port:'auto'},{label:l.label});e.layer=p.activeLayer;e.style.start=l.start;e.style.end=l.end;p.edges.push(e);}
  return finishImport(p,made,zones,parentOf,'',`Built ${made.length} shape${made.length===1?'':'s'}`+(T.skipped.length?`. ${T.skipped.length} line${T.skipped.length>1?'s':''} could not be read`:''));};

/* ---------- Mermaid flowcharts ---------- */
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
function mmStatements(txt){txt=txt.replace(/^\uFEFF/,'').replace(/^\s*---\s*\n[\s\S]*?\n---\s*(\n|$)/,'').replace(/%%\{[\s\S]*?\}%%/g,'').replace(/^\s*```\s*mermaid\s*$|^\s*```\s*$/gm,'');
  const out=[];let cur='',q=false,depth=0;
  for(const line of txt.split(/\r?\n/)){if(!q&&/^\s*%%/.test(line))continue;const L=q?line:line.replace(/\s%%(?!\{).*$/,'');
    for(const c of L){if(c==='"')q=!q;if(!q){if('[({'.includes(c))depth++;else if('])}'.includes(c))depth=Math.max(0,depth-1);if(c===';'&&!depth&&!/#\w+$/.test(cur)){out.push(cur);cur='';continue;}}cur+=c;}
    if(q){cur+='\n';continue;}out.push(cur);cur='';depth=0;}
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
        if(s.startsWith('@{',i)){const e=s.indexOf('}',i);if(e<0)return null;const body=s.slice(i+2,e);i=e+1;const sh=(body.match(/shape\s*:\s*"?([\w-]+)/)||[])[1],lb=(body.match(/label\s*:\s*("[^"]*"|[^,}]+)/)||[])[1];if(sh&&MM_SHAPE[sh]!==undefined)n.shape=MM_SHAPE[sh];if(lb)n.label=mmText(lb);}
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
    for(;;){ws();if(i>=s.length)break;const l=link();if(!l)return false;const b=group();if(!b)return false;for(const x of a)for(const y of b)links.push(Object.assign({a:x,b:y},l));a=b;}
    R.links.push(...links);return true;};
  let seenHead=false;
  for(const s of mmStatements(txt)){let m;
    if((m=s.match(/^(?:flowchart|graph)(?:-elk)?\b\s*(TB|TD|BT|RL|LR)?/i))){if(!seenHead&&m[1])R.dir=m[1].toUpperCase()==='TD'?'TB':m[1].toUpperCase();seenHead=true;const rest=s.slice(m[0].length).trim();if(!rest||scan(rest))continue;R.skipped.push(s);continue;}
    if((m=s.match(/^subgraph\b\s*(.*)$/s))){let id=m[1].trim(),label=id;const t=id.match(/^([^\s\["]+)\s*\[(.*)\]$/s);if(t){id=t[1];label=t[2];}label=mmText(label)||'Zone';const sub={id:mmText(id)||'sub'+R.subs.length,label,parent:stack[stack.length-1]||null};R.subs.push(sub);stack.push(sub);continue;}
    if(/^end$/i.test(s)){stack.pop();continue;}
    if(/^direction\s+(TB|TD|BT|RL|LR)$/i.test(s)||/^(linkStyle|click|accTitle|accDescr|title)\b/.test(s))continue;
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
  const kind=(mmStatements(txt)[0]||'').match(/^(sequenceDiagram|classDiagram|stateDiagram|erDiagram|gantt|pie|journey|mindmap|gitGraph|timeline|quadrantChart|C4\w+|architecture)/);if(kind){toast(`Only Mermaid flowcharts can be imported, not ${kind[1]}`,5000);return null;}
  const M=parseMermaid(txt);if(!M.nodes.size){toast('No Mermaid nodes found');return null;}
  // Plain boxes become icons when this is an infrastructure diagram: at least half of them name a
  // device. In an ordinary flowchart ("Check user", "Send mail") they stay boxes.
  const plain=[...M.nodes.values()].filter(n=>!n.shape),lab=n=>n.label??n.id;const infra=plain.filter(n=>guessIcon(lab(n).split('\n')[0])).length*2>=plain.length;
  const p=startImport('Imported Mermaid',newPg),ids=new Map(),made=[],parentOf=new Map();
  for(const n of M.nodes.values()){let lines=lab(n).split('\n');const ip=!n.shape&&lines.length>1&&isAddr(lines[lines.length-1])?lines.pop().trim():'';const g=!n.shape&&infra?guessIcon(lines[0]):'';
    const o=makeNode(LIB.find(i=>i.id===(g||'s_rect_basic')),0,0);if(n.shape)o.type=n.shape;o.label=lines.join('\n');o.layer=p.activeLayer;if(ip)o.data={ip,show:true};
    // Room for the label: boxes grow with their text.
    if(!g){const w=Math.max(...lines.map(l=>measure(l,13)));const pad=['diamond','hexagon','circle','ellipse','parallelogram'].includes(o.type)?1.7:1.15;o.w=Math.round(clamp(w*pad+26,90,260));o.h=Math.round(Math.max(o.type==='diamond'?80:o.type==='circle'?o.w:o.type==='cylinder'?64:44,wrap(o.label,o.w-14,13).length*17*(pad>1.5?1.6:1)+16));}
    n.cls.forEach(c=>mmStyle(o,M.classes[c]));if(M.classes.default&&!n.cls.length)mmStyle(o,M.classes.default);mmStyle(o,n.style);made.push(o);ids.set(n.id,o.id);}
  const zoneOf_=new Map();const zones=M.subs.map((s,i)=>{const c=s.label.match(/^(.*?)\s*[·|(,-]?\s*(\d+\.\d+\.\d+\.\d+\/\d+)\)?\s*$/s);const cidr=c&&ipv4(c[2])?c[2]:'';const z=addZone(p,(cidr?c[1].trim()||cidr:s.label).replace(/\n/g,' '),i,cidr);const v=s.label.match(/\bVLAN\s*(\d{1,4})\b/i);if(v)z.data.vlan=v[1];zoneOf_.set(s,z.id);if(!ids.has(s.id))ids.set(s.id,z.id);return z;});
  M.subs.forEach(s=>{if(s.parent)parentOf.set(zoneOf_.get(s),zoneOf_.get(s.parent));});for(const n of M.nodes.values())if(n.sub)parentOf.set(ids.get(n.id),zoneOf_.get(n.sub));
  for(const l of M.links){if(l.kind==='~')continue;const a=ids.get(l.a),b=ids.get(l.b);if(!a||!b||a===b)continue;const e=makeEdge({id:a,port:'auto'},{id:b,port:'auto'},{label:l.label});e.layer=p.activeLayer;e.style.start=l.start;e.style.end=l.end;if(l.kind==='.')e.style.dash='4 4';if(l.kind==='=')e.style.sw=3;p.edges.push(e);}
  return finishImport(p,made,zones,parentOf,M.dir,`Built ${made.length} shape${made.length===1?'':'s'} from Mermaid`+(M.skipped.length?`. ${M.skipped.length} line${M.skipped.length>1?'s were':' was'} not understood: ${M.skipped[0].slice(0,60)}`:''));};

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
const CSV_COLS={label:['label','name','device','asset','device name','asset name','title'],type:['type','device type','kind','role','category','class'],host:['hostname','host','fqdn','dns name','computer name','host name'],ip:['ip','ip address','ipv4','ipv4 address','address','management ip','mgmt ip','primary ip','ipv6'],
  vlan:['vlan','vlan id','vid'],os:['os','operating system','os version','os / model','platform'],model:['model','hardware','product'],owner:['owner','team','responsible','contact'],crit:['criticality','crit','priority','severity','tier'],
  zone:['zone','segment','site','location','network zone','network','group'],subnet:['subnet','cidr','prefix','network address'],links:['connects to','connected to','connections','links','link','uplink','uplinks','peers','neighbors','neighbours','parent'],
  mac:['mac','mac address'],gateway:['gateway','default gateway'],notes:['notes','note','description','comment','comments','remarks'],attack:['att&ck','attack','technique','techniques'],page:['page','diagram','sheet']};
function csvColumns(H){const heads=H.map(h=>h.trim().toLowerCase().replace(/[_\s]+/g,' ')),C={},taken=new Set();
  for(const pass of[0,1])for(const[k,names]of Object.entries(CSV_COLS)){if(C[k]>=0)continue;let i=-1;
      if(pass===0)for(const n of names){i=heads.findIndex((h,j)=>!taken.has(j)&&h===n);if(i>=0)break;}
      else for(const n of names){i=heads.findIndex((h,j)=>!taken.has(j)&&(` ${h.replace(/[^a-z0-9&]+/g,' ')} `).includes(` ${n} `));if(i>=0)break;}
      if(i>=0){C[k]=i;taken.add(i);}else if(pass)C[k]=-1;}
  return C;}
// True when text is probably a CSV inventory: its first line has a delimiter and at least two known
// column names. Used for files without a .csv extension and for dropped text.
function looksCSV(s){const first=s.split(/\r?\n/).find(l=>l.trim())||'';const d=csvDelim(first);if(!first.includes(d))return false;const H=parseCSV(first,d)[0]||[];const C=csvColumns(H);return Object.values(C).filter(i=>i>=0).length>=2;}
importCSV=function(text,name){const rows=parseCSV(text);if(rows.length<2)throw new Error('the CSV needs a header row and at least one data row');const C=csvColumns(rows[0]);if(C.label<0&&C.host<0)throw new Error('no Name or Hostname column. Columns found: '+rows[0].map(h=>h.trim()).filter(Boolean).slice(0,8).join(', '));
  const v=(r,k)=>C[k]>=0?(r[C[k]]||'').trim().replace(/^'(?=[=+\-@])/,''):'';
  // One page per value of a Page column (a multi-page VisionChart export), otherwise one page.
  const byPage=new Map();for(const r of rows.slice(1)){if(!(v(r,'label')||v(r,'host')))continue;const k=v(r,'page');if(!byPage.has(k))byPage.set(k,[]);byPage.get(k).push(r);}
  if(!byPage.size)throw new Error('no rows with a name');let total=0,nZones=0;const missing=new Set();const done=[];
  for(const[pn,list]of byPage){const p=newPage(uniquePageName((byPage.size>1&&pn)||name||'Imported inventory'));const zones=new Map(),made=[],parentOf=new Map(),links=[],byName=new Map();
    for(const r of list){const label=v(r,'label')||v(r,'host');const n=makeNode(guessItem(label+' '+v(r,'host'),v(r,'type')),0,0);n.layer=p.activeLayer;n.label=label;const cr=v(r,'crit').toLowerCase();const d={};
      for(const k of['host','ip','vlan','os','model','owner','notes','attack','mac','gateway'])if(v(r,k))d[k]=v(r,k);if(['low','medium','high','critical'].includes(cr))d.crit=cr;if(d.host||d.ip)d.show=true;n.data=d;made.push(n);
      for(const k of[label,d.host,d.ip])if(k&&!byName.has(k.toLowerCase()))byName.set(k.toLowerCase(),n);
      let zn=v(r,'zone'),cidr=v(r,'subnet');const inName=cidrOf(zn);if(!cidr&&inName){cidr=zn.match(/\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}/)[0];const rest=zn.replace(cidr,'').replace(/[\s·|(),-]+$/,'').trim();if(rest)zn=rest;}if(cidr&&!cidrOf(cidr))cidr='';
      const key=zn||cidr||(d.vlan?'VLAN '+d.vlan:'');if(key){if(!zones.has(key))zones.set(key,Object.assign(addZone(p,key,zones.size,cidr),{_v:new Set()}));const z=zones.get(key);z._v.add(d.vlan||'');if(cidr&&!z.data.cidr){z.data.cidr=cidr;z.style.tag=cidr;}parentOf.set(n.id,z.id);}
      if(v(r,'links'))links.push([n,v(r,'links')]);}
    // A zone whose members all share one VLAN takes that VLAN.
    for(const z of zones.values()){const s=z._v;delete z._v;if(s.size===1&&/^\d{1,4}$/.test([...s][0]))z.data.vlan=[...s][0];}
    const pair=new Set();for(const[n,txt]of links){const whole=byName.get(txt.toLowerCase());const names=whole?[txt]:txt.split(/[;|,\n]/);for(const raw of names){const s=raw.trim();if(!s)continue;const m=s.match(/^(.*?)\s*\(([^)]*)\)$/);let t=byName.get(s.toLowerCase()),lab='';if(!t&&m){t=byName.get(m[1].toLowerCase());lab=m[2];}
        if(!t){missing.add(s);continue;}if(t===n)continue;const k=[n.id,t.id].sort().join();if(pair.has(k))continue;pair.add(k);const e=makeEdge({id:n.id,port:'auto'},{id:t.id,port:'auto'},{label:lab});e.style.end='none';e.layer=p.activeLayer;p.edges.push(e);}}
    total+=made.length;nZones+=zones.size;done.push([p,made,[...zones.values()],parentOf]);}
  // Clean and lay out every page first, then add them together so one undo removes the import.
  for(const[p,made,zones,parentOf]of done){p.nodes=[...zones,...made];const c=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=c.nodes;p.edges=c.edges;layoutToFit(p,made,zones,parentOf);}
  const at=doc.pages.length;done.forEach(([p])=>doc.pages.push(p));doc.active=at;sel.clear();selChanged();commit();refreshAll();requestAnimationFrame(()=>fit());
  const miss=[...missing];toast(`Imported ${total} asset${total===1?'':'s'}${nZones?` into ${nZones} zone${nZones===1?'':'s'}`:''}`+(miss.length?`. Not found, so not linked: ${miss.slice(0,3).join(', ')}${miss.length>3?` and ${miss.length-3} more`:''}`:''),miss.length?7000:2600);
  return done.map(d=>d[0]);};
// Inventory CSV of every page: one row per asset with its zone, subnet and links, so the file can be
// edited in a spreadsheet and imported again. A link is listed once, on its source, by label (by
// hostname when several shapes share the label); a link label follows in brackets.
exportCSV=function(){const H=['Page','Label','Type','Hostname','IP','VLAN','Zone','Subnet','OS','Model','MAC','Gateway','Owner','Criticality','ATT&CK','STRIDE','Connects to','Notes'];const out=[H.join(',')];
  const rows=invRows(),onPage=new Map();for(const r of rows){if(!onPage.has(r._p))onPage.set(r._p,new Map());onPage.get(r._p).set(r.id,r);}
  for(const[p,set]of onPage){const count=new Map();for(const r of set.values())count.set(r.label.toLowerCase(),(count.get(r.label.toLowerCase())||0)+1);const flat=s=>String(s).replace(/[;|,\n]+/g,' ').trim();
    const nm=r=>flat(count.get(r.label.toLowerCase())>1&&(r.host||r.ip)||r.label||r.host);const to=new Map();
    for(const e of p.edges){const a=set.get(e.s.id),b=set.get(e.t.id);if(!a||!b||a===b)continue;if(!to.has(a.id))to.set(a.id,[]);const l=flat(e.label||'').replace(/[()]/g,' ').trim();to.get(a.id).push(nm(b)+(l?` (${l})`:''));}
    for(const r of set.values()){const n=nodeById(r.id,p),d=n.data||{},z=zoneOf(n,p),zn=zoneNet(z);
      out.push([p.name,r.label,r.type,r.host,r.ip,r.vlan,z?z.label:'',zn?zn.cidr:'',r.os,d.model||'',d.mac||'',d.gateway||'',r.owner,r.crit,r.attack,r.stride,(to.get(r.id)||[]).join('; '),r.notes].map(csvq).join(','));}}
  return out.join('\n');};
openImportCSV=function(){openDialog('Import asset inventory (CSV)',`<p class="muted" style="margin:0">One row per asset, separated by commas, semicolons or tabs (paste straight from a spreadsheet). Columns it knows: <span class="mono">Name, Type, Hostname, IP, VLAN, Zone, Subnet, OS, Model, MAC, Gateway, Owner, Criticality, Connects to, Notes</span>. Rows are grouped into zones, and “Connects to” (names, hostnames or IPs separated by <span class="mono">;</span>) becomes links. VisionChart’s own inventory export imports as it is.</p>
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
importText=async function(t,name=''){const nm=name.toLowerCase(),s=String(t||'').replace(/^\uFEFF/,'').trim();const say=m=>toast(`Couldn’t import ${name||'that file'}: ${m}`,7000);
  try{
    if(!s)return say('it is empty');
    if(s.startsWith('PK\u0003\u0004')||/\.(vsdx|vsd|xlsx|docx)$/.test(nm))return say(/\.vsd/.test(nm)?'Visio files can’t be read directly. Open it in draw.io (diagrams.net), save it as .drawio and import that':/\.xlsx$/.test(nm)?'save the sheet as CSV first':'that type of file is not supported');
    if(s.slice(0,4000).includes('\u0000'))return say('it is not a text file');
    if(nm.endsWith('.json')||s.startsWith('{')||s.startsWith('[')){let o;try{o=JSON.parse(s);}catch(e){if(nm.endsWith('.json')||s.startsWith('{'))return say('the JSON is damaged or incomplete');}
      if(o){if(o.app==='patchbay'){openDoc(o);toast('Opened '+(name||'diagram'));return;}if(o.patchbay==='fragment'){pasteFragment(o,null,null,20);return;}
        const j=JSON_IMPORTERS.find(x=>x.test(o));if(j)return j.run(o,name);return say('it is JSON, but not a diagram VisionChart knows');}}
    if(nm.endsWith('.drawio')||nm.endsWith('.xml')||s.startsWith('<')){await importDrawio(s,name.replace(/\.(drawio|xml|svg)$/i,''));return;}
    if(/^\s*(flowchart|graph)\b/m.test(s)&&!/\.(csv|tsv)$/.test(nm)||/\.(mmd|mermaid)$/.test(nm)){buildFromMermaid(s,true);return;}
    if(/\.(csv|tsv)$/.test(nm)||looksCSV(s)){importCSV(s,name.replace(/\.(csv|tsv|txt)$/i,''));return;}
    buildFromText(s,true);
  }catch(err){say(err.message||err);}};
fileAny.accept='.json,.drawio,.xml,.svg,.csv,.tsv,.txt,.mmd,.mermaid,.md,.yaml,.yml,application/json,text/csv,text/xml,text/plain';
