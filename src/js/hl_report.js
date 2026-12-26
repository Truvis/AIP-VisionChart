/*
 * hl_report.js — the visual report: one large poster of the homelab, laid out automatically from
 * hlExtract(), with optional redaction, exported as SVG, PNG or PDF (see the description below)
 */
/* ============================== VISUAL REPORT (r/homelab-style poster) ==============================
   Reports → Visual report… draws one large poster from the diagram, in the style of Goblinmine's homelab-diagram
   (github.com/Goblinmine/homelab-diagram, MIT; dark palette and the conventions below follow it):
     line width = link speed · trunks are a light cable with a dark core · access cables take their VLAN colour ·
     dotted = over the internet · dashed = console · physical devices are folder-tab cards ·
     switch ports show their VLANs (tall bar = untagged, short bars = tagged) · hardware tiles have a tan bar ·
     public hostnames in blue, internal ones in the VLAN colour.
   Unlike the original, nothing is hand-placed: cards are measured from their text and laid out automatically from
   hlExtract(). Redaction (domain, IPs, MACs, SSIDs, owners) is applied to the model before drawing. Export is
   SVG (fonts embedded), PNG and PDF, all offline. */
// Poster palettes: dark (the r/homelab style) and light (for print); 'app' follows the current
// editor theme instead (vrAppTheme).
const VR_THEMES={
  dark:{name:'Dark (r/homelab)',bg:'#0b0f15',grid:'#151c26',panel:'#111821',chip:'#19222e',border:'#253042',text:'#e6edf3',muted:'#8d9aab',faint:'#808d9f',trunk:'#d5dde6',core:'#0b0f15',trunkBorder:'#3a475a',
    link:'#79c0ff',accent:'#ff5722',disk:'#1d2734',diskEdge:'#5a6b82',hw:'#c08a5c',tcp:'#79c0ff',udp:'#39c5cf',wan:'#f85149',dark:true},
  light:{name:'Light (print)',bg:'#f6f8fa',grid:'#e9edf2',panel:'#ffffff',chip:'#f3f5f8',border:'#d0d7de',text:'#1f2328',muted:'#57606a',faint:'#687079',trunk:'#57606a',core:'#f6f8fa',trunkBorder:'#afb8c1',
    link:'#0969da',accent:'#b93d1f',disk:'#eef1f4',diskEdge:'#8c959f',hw:'#8a5d32',tcp:'#0969da',udp:'#1b7c83',wan:'#cf222e',dark:false}};
/* every colour that reaches the poster is a plain #rrggbb: CSS variables, names and color-mix() do not survive a standalone SVG */
// Any colour value -> #rrggbb (CSS variables, names and color-mix() are resolved first), because a
// stand-alone SVG cannot resolve them.
function vrHex(c,fb){c=String(c??'').trim();if(!c)return fb||'';if(/^#[0-9a-f]{6}$/i.test(c))return c.toLowerCase();if(/^#[0-9a-f]{3}$/i.test(c))return'#'+c.slice(1).split('').map(x=>x+x).join('').toLowerCase();
  const v=c.match(/^var\((--[\w-]+)\)$/);if(v){const r=getComputedStyle(document.documentElement).getPropertyValue(v[1]).trim();return r&&!/^var\(/.test(r)?vrHex(r,fb):(fb||'#888888');}
  const x=vrCtx;x.fillStyle='#010203';x.fillStyle=c;const r=x.fillStyle;if(r==='#010203'&&c!=='#010203')return fb||'#888888';if(/^#[0-9a-f]{6}$/i.test(r))return r;
  const m=r.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);return m?'#'+[m[1],m[2],m[3]].map(n=>(+n).toString(16).padStart(2,'0')).join(''):(fb||'#888888');}
// WCAG relative luminance and contrast ratio, as in k_themes.js.
function vrLum(h){const p=vrHex(h,'#888888').slice(1);const c=[0,2,4].map(i=>{const v=parseInt(p.slice(i,i+2),16)/255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*c[0]+.7152*c[1]+.0722*c[2];}
function vrCR(a,b){const x=vrLum(a),y=vrLum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
// Blend a text colour towards a target until it reaches min contrast against every background.
function vrEnsure(fg,bgs,to,min=4.6){let c=fg;for(let t=.05;t<=1.0001&&bgs.some(b=>vrCR(c,b)<min);t+=.05)c=vrMix(fg,to,t);return c;}
function vrAppTheme(){const cs=getComputedStyle(document.documentElement);const g=(k,fb)=>vrHex(cs.getPropertyValue('--'+k).trim(),fb);
  const bg=g('canvas',g('bg','#ffffff'));const dark=vrLum(bg)<.2;const base=Object.assign({},dark?VR_THEMES.dark:VR_THEMES.light);
  const t=Object.assign(base,{name:'Current theme',bg,panel:g('panel',base.panel),chip:g('panel-2',base.chip),border:g('line',base.border),text:g('ink',base.text),muted:g('ink-2',base.muted),faint:g('ink-3',base.faint),link:g('accent',base.link),accent:g('accent',base.accent),grid:g('line',base.grid),core:bg,dark});
  const bgs=[t.bg,t.panel,t.chip];for(const k of['text','muted','faint','link','accent','hw','tcp','udp','wan'])t[k]=vrEnsure(t[k],bgs,t.dark?'#ffffff':'#000000');return t;}
// Poster sections that can be turned off, and the redaction options.
const VR_SECTIONS=[['networks','Networks'],['legend','Legend'],['edge','Internet, router, firewall and switch'],['devices','Devices'],['hosts','Servers, VMs and containers'],['forwards','Open to the internet'],['cloud','Cloud services'],['racks','Racks'],['pictures','Pages as pictures']];
const VR_REDACT=[['notes','Notes and sticky notes'],['domain','Domain names → redacted.com'],['publicip','Public IP addresses'],['allip','All IP addresses (keeps the last number)'],['lastip','The last number of the addresses, too'],['host','Host names → host-1, host-2…'],['mac','MAC addresses'],['ssid','Wi-Fi network names'],['owner','Names of people and e-mail addresses (the author stays)']];
// The same in the line at the foot of a report.
const VR_HIDDEN={domain:'domain',publicip:'public IPs',allip:'IP addresses',host:'host names',mac:'MACs',ssid:'Wi-Fi names',owner:'names of people',notes:'notes'};
// Which sections each style uses (the styles themselves are in hl_board.js).
const VR_STYLE_SECTIONS={board:['edge','hosts','devices','networks','forwards','legend'],poster:VR_SECTIONS.map(s=>s[0]),catalogue:[],ipplan:[]};
// Defaults: architecture board in light colours, because the first button makes a PDF and people print it, whole document, 1.5× export
// scale, every section, and redaction of the domain, public IPs, MAC addresses, SSIDs and owners (private IPs and host names are kept by
// default).
const VR_DEFAULT={style:'board',theme:'light',flows:true,scope:'all',scale:'1.5',sections:Object.fromEntries(VR_SECTIONS.map(([k])=>[k,true])),redact:{domain:true,publicip:true,allip:false,lastip:false,host:false,mac:true,ssid:true,owner:true,notes:false},pictures:null};
// Saved poster settings (localStorage patchbay.visualReport) merged over the defaults. The pages are the choice of all reports (repScope).
function vrSettings(){let s={};try{s=JSON.parse(LS.get('patchbay.visualReport')||'{}')||{};}catch(_){}const o=Object.assign({},VR_DEFAULT,s);o.sections=Object.assign({},VR_DEFAULT.sections,s.sections||{});o.redact=Object.assign({},VR_DEFAULT.redact,s.redact||{});if(!VR_STYLE_SECTIONS[o.style])o.style='board';if(s.theme&&!s.style)o.style='poster';   // saved before styles existed
  if(!VR_THEMES[o.theme]&&o.theme!=='app')o.theme='light';o.scope=repScope;if(!['1','1.5','2'].includes(String(o.scale)))o.scale='1.5';return o;}
function vrSave(o){try{LS.set('patchbay.visualReport',JSON.stringify(Object.assign({},o,{scope:undefined})));}catch(_){}}
/* ---------- text measuring (the same fonts the page has loaded) ---------- */
const VR_SANS="'IBM Plex Sans',system-ui,-apple-system,'Segoe UI',sans-serif",VR_MONO="'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace";
const vrCtx=document.createElement('canvas').getContext('2d');
// Text measuring with the fonts the page has loaded (so cards are sized to their text). vrFit cuts
// the end with an ellipsis, vrFitTail cuts the start (keeps "…1/1/2"), vrWrap wraps to a few lines.
function vrW(s,size,weight=400,mono=false){vrCtx.font=`${weight} ${size}px ${mono?VR_MONO:VR_SANS}`;return vrCtx.measureText(String(s??'')).width;}
function vrFit(s,max,size,weight=400,mono=false){s=String(s??'');if(max<=8)return'';if(vrW(s,size,weight,mono)<=max)return s;let lo=0,hi=s.length;while(lo<hi){const m=(lo+hi+1)>>1;if(vrW(s.slice(0,m)+'…',size,weight,mono)<=max)lo=m;else hi=m-1;}return lo?s.slice(0,lo).trimEnd()+'…':'';}
function vrFitTail(s,max,size,weight=400,mono=false,min=8.5){s=String(s??'');if(max<=8)return{s:'',size};for(let z=size;z>=min;z-=.5)if(vrW(s,z,weight,mono)<=max)return{s,size:z};
  let lo=0,hi=s.length;while(lo<hi){const m=(lo+hi+1)>>1;if(vrW('…'+s.slice(s.length-m),min,weight,mono)<=max)lo=m;else hi=m-1;}return{s:lo?'…'+s.slice(s.length-lo).trimStart():'',size:min};}
function vrWrap(s,max,size,weight=400,mono=false,maxLines=3){const words=String(s??'').split(/\s+/).filter(Boolean);const lines=[];let cur='';
  for(const w of words){const t=cur?cur+' '+w:w;if(vrW(t,size,weight,mono)<=max)cur=t;else{if(cur)lines.push(cur);cur=vrW(w,size,weight,mono)<=max?w:vrFit(w,max,size,weight,mono);}if(lines.length>=maxLines)break;}
  if(cur&&lines.length<maxLines)lines.push(cur);if(lines.length===maxLines){const rest=words.join(' ');if(lines.join(' ').length<rest.length)lines[maxLines-1]=vrFit(lines[maxLines-1]+' …',max,size,weight,mono);}return lines;}
/* ---------- svg primitives ---------- */
const vrN=v=>Math.round(v*10)/10;
// SVG primitives: text, rectangle, rounded polyline path.
function vrT(x,y,s,o={}){const{size=13,weight=400,color='#000',anchor='start',mono=false,op}=o;if(s==null||s==='')return'';return`<text x="${vrN(x)}" y="${vrN(y)}" font-family="${mono?VR_MONO:VR_SANS}" font-size="${size}" font-weight="${weight}" fill="${color}"${anchor!=='start'?` text-anchor="${anchor}"`:''}${op!=null?` opacity="${op}"`:''}>${esc(s)}</text>`;}
function vrR(x,y,w,h,o={}){const{rx=10,fill='none',stroke='none',sw=1,dash,op}=o;return`<rect x="${vrN(x)}" y="${vrN(y)}" width="${vrN(Math.max(0,w))}" height="${vrN(Math.max(0,h))}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash?` stroke-dasharray="${dash}"`:''}${op!=null?` opacity="${op}"`:''}/>`;}
function vrPath(pts,r=10){if(pts.length<2)return'';let d=`M${vrN(pts[0][0])} ${vrN(pts[0][1])}`;for(let i=1;i<pts.length;i++){const[x,y]=pts[i];if(i<pts.length-1&&r>0){const[px,py]=pts[i-1],[nx,ny]=pts[i+1];
      const l1=Math.hypot(x-px,y-py),l2=Math.hypot(nx-x,ny-y);const rr=Math.min(r,l1/2,l2/2);if(rr>0.5){const ax=x-(x-px)/l1*rr,ay=y-(y-py)/l1*rr,bx=x+(nx-x)/l2*rr,by=y+(ny-y)/l2*rr;d+=` L${vrN(ax)} ${vrN(ay)} Q${vrN(x)} ${vrN(y)} ${vrN(bx)} ${vrN(by)}`;continue;}}
    d+=` L${vrN(x)} ${vrN(y)}`;}return d;}
// Cable width per link speed on the poster.
const VR_SPEED_W={'100M':1.4,'1G':2.4,'2.5G':3.8,'5G':4.8,'10G':7,'25G':8,'40G':9,'100G':10.5};
// A cable: width from its speed; trunks are a light cable with a dark core; access cables take their
// VLAN colour; dotted over the internet, dashed for console links.
function vrCable(pts,link,th,vc){const w=VR_SPEED_W[link.speed]||2.2;const d=vrPath(pts,12);
  if(link.medium==='power')return`<path d="${d}" fill="none" stroke="${th.power||'#d9a521'}" stroke-width="1.4"/>`;
  /* bonded cables (LACP): two parallel lines */
  if(link.bond){const c=link.trunk?th.trunk:vc||th.faint;return`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w*1.4+5}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${th.bg}" stroke-width="3" stroke-linejoin="round"/>`;}
  if(link.medium==='vpn'||link.medium==='logical')return`<path d="${d}" fill="none" stroke="${th.muted}" stroke-width="1.6" stroke-dasharray="2 5" stroke-linecap="round"/>`;
  if(link.medium==='console')return`<path d="${d}" fill="none" stroke="${th.faint}" stroke-width="1.6" stroke-dasharray="7 5"/>`;
  if(link.medium==='wan')return`<path d="${d}" fill="none" stroke="${th.wan}" stroke-width="${w}" stroke-linejoin="round"/>`;
  if(link.trunk)return`<path d="${d}" fill="none" stroke="${th.trunk}" stroke-width="${w+3.4}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${th.core}" stroke-width="${Math.max(1,w-0.6)}" stroke-linejoin="round"/>`;
  return`<path d="${d}" fill="none" stroke="${vc||th.faint}" stroke-width="${w}" stroke-linejoin="round"/>`;}
// Device icon: its own glyph when it has one, else the icon for its role.
function vrIcon(rec,x,y,size,color){const it=rec.icon&&rec.icon.kind==='icon'&&G[rec.icon.type]?rec.icon.type:(LIB.find(i=>i.id===HL_LIB_BY_ROLE[rec.role])||{}).type;
  if(rec.icon&&rec.icon.src&&/^data:image\//.test(rec.icon.src))return`<image href="${esc(rec.icon.src)}" x="${vrN(x)}" y="${vrN(y)}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`;
  const g=G[it]||G.server;const sc=size/64;return`<g transform="translate(${vrN(x)} ${vrN(y)}) scale(${vrN(sc*1000)/1000})" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" color="${color}">${g}</g>`;}
/* folder-tab card for physical devices */
const VR_TAB=34;
// Folder-tab card outline for physical devices.
function vrFolder(x,y,w,h,tabW,o){const r=10,t=VR_TAB,s=12;const d=`M${x} ${y+t+r}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+tabW-s}Q${x+tabW-s+5} ${y} ${x+tabW-s+8} ${y+5}L${x+tabW+2} ${y+t-4}Q${x+tabW+5} ${y+t} ${x+tabW+12} ${y+t}H${x+w-r}Q${x+w} ${y+t} ${x+w} ${y+t+r}V${y+h-r}Q${x+w} ${y+h} ${x+w-r} ${y+h}H${x+r}Q${x} ${y+h} ${x} ${y+h-r}Z`;
  return`<path d="${d}" fill="${o.fill}" stroke="${o.stroke}" stroke-width="${o.sw||1.6}"/>`;}
/* ---------- redaction: applied to a copy of the model before anything is drawn ---------- */
// Addresses that are not public: RFC 1918 (10/8, 172.16/12, 192.168/16), shared address space
// 100.64/10, loopback, link-local and 0/8. Used by "redact public IPs".
const VR_PRIV=ip=>{const p=ip.split('.').map(Number);return p[0]===10||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168)||(p[0]===100&&p[1]>=64&&p[1]<=127)||p[0]===127||(p[0]===169&&p[1]===254)||p[0]===0;};
/* Wi-Fi names that identify nobody stay as they are; anything else becomes "Wi-Fi n" everywhere on the poster */
const VR_GENERIC_SSID=/^(guest|guests|iot|home|main|lan|wifi|wlan|office|work|kids|media|cameras?|cams?|mgmt|management|trusted|untrusted|private|public|test|lab|homelab|family|staff|admin|devices|smart|smarthome|secure|default|network|internal|lounge|visitors?)$/;
const vrReEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
// Internet names. Whatever stands before the registered part stays (vpn.example.org -> vpn.redacted.com), so a
// report is still readable. Names that end in a private suffix are only hidden when they carry a name of
// their own (dc1.acme.local, not nas.local); file names and a few public registries are left alone.
const VR_NAME=/((?:^|[^\w.-])-{0,3}(?:\*?\.)?)((?:[a-z0-9_](?:[a-z0-9_-]{0,62})\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{2,40}))(?![\w-]|\.\w)/gi;
const VR_PRIV_TLD=new Set('local lan home internal localdomain intranet corp private localhost test example invalid arpa'.split(' '));
const VR_FILE_EXT=new Set('js mjs ts json yaml yml md txt conf cfg ini png jpg jpeg gif svg webp pdf sh py rb go rs exe dll log zip gz tar tgz csv xml html htm css docx xlsx pptx drawio mmd service timer socket mount img iso bin so deb rpm bak db sql key pem crt'.split(' '));
const VR_PUBLIC=new Set('redacted.com redacted.local docker.io ghcr.io quay.io draw.io'.split(' '));
const netLike=n=>/^[\d.]+\.(x{2,3}|n{2,3}|y{2,3})$/i.test(n);   // 10.20.30.xxx
function vrName(n){const p=n.split('.'),tld=p[p.length-1].toLowerCase();if(netLike(n)||VR_PUBLIC.has(p.slice(-2).join('.').toLowerCase()))return n;
  if(VR_PRIV_TLD.has(tld))return p.length>2&&!/^(home|in-addr|ip6)$/i.test(p[p.length-2])?[...p.slice(0,-2),'redacted',tld].join('.'):n;
  if(VR_FILE_EXT.has(tld))return n;
  const k=p.length>2&&tld.length===2&&/^(com?|org|net|gov|edu|ac|gob|gouv|ne|or)$/i.test(p[p.length-2])?3:2;return[...p.slice(0,-k),'redacted.com'].join('.');}
/* ---------- host names ---------- */
// Fields, table columns and imported properties that hold a host name.
const HOST_KEY=/^(hosts?|fqdn|host[ _-]?names?|dns[ _-]?names?|netbios([ _-]?name)?|(computer|device|machine|server|system|node)[ _-]?names?|computers?|machines?)$/i;
// Under these headings host names stand beside kinds of machine: there one word counts, unless it is a general one.
const HOST_COLUMN=/^(servers?|nodes?|vms?|virtual machines?)$/i;
// Words that name no particular host, and fixed values of fields. A name entered in one of the fields above counts all the same.
const HOST_WORD=new Set(('router switch firewall gateway server client host node master worker primary secondary internet cloud modem nas san storage backup hub bridge proxy vpn dns dhcp ntp ldap radius syslog mail email smtp imap web www ftp ssh api app apps db database cache queue files media monitor monitoring printer camera phone tablet laptop desktop workstation notebook computer machine device pc tv iot kvm ups pdu guest admin user localhost lab home homelab office core edge access dmz lan wan wifi wlan mgmt management local internal external public private test dev prod production staging demo main other '+
  'trunk routed static reserved low medium high critical auto none left right center top middle bottom ortho straight curved arrow page zone rack vlan port vm ct container docker esxi proxmox linux windows running stopped ondemand up down warn isp hypervisor mobile power patch person ap console logical').split(' '));
// Entries that say there is no name.
const NO_HOST=/^(none|n\/?a|nil|null|unknown|tb[acd]|todo|localhost|dhcp|static|auto|yes|no|[-–\u2014?.*]+|x{2,})$/i;
// Fields with a fixed list of values: "nas" is a role there, even if a host has that name.
const HOST_FIXED=new Set('role gkind expose status state medium speed mode crit cat kind layout type devtype'.split(' '));
// Fields that never bring in a new name: models, versions, numbers and references. A known name is replaced there as well.
const HOST_NOT=new Set([...HOST_FIXED,...'model os speed bond native vlan vlans tagged untagged mac attack color date gid domain src settings app version uid id s t layer group parent route activeLayer link sif tif pageId nodeId'.split(' ')]);
// Names of ports, services and parts look much like those of hosts (port-channel01, postgres-16).
const HOST_PORT=/^(port|sport|tport|iface)$/,HOST_LISTS=/^(services|apps|ifaces|ssids|hw|pools)$/;
// Words with the hyphens, dots and underscores inside them. A name may go on in the next line after its hyphen, and a word processor may have
// made a dash of the hyphen. Scripts that write without spaces are left out: in "连接srv-01服务器" the name ends where they begin.
const WORD='(?:(?![\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\p{Script=Thai}])[\\p{L}\\p{M}\\p{N}])+',WORDS=/[A-Za-z0-9]+(?:(?:[._-]*[_-]\n|[._-]+)[A-Za-z0-9]+)*/g,WORDS_U=new RegExp(`${WORD}(?:(?:[._\\-\u00ad\u2010-\u2013]*[_\\-\u00ad\u2010-\u2013]\\n|[._\\-\u00ad\u2010-\u2013]+)${WORD})*`,'gu'),WORD_CUT=/((?:[._-]|[\u00ad\u2010-\u2013])+\n?)/,ONE_WORD=new RegExp(`^${WORD}(?:[._-]+${WORD})*$`,'u');
const wordRe=s=>/[^\x00-\x7f]/.test(s)?WORDS_U:WORDS,plainDash=s=>/[^\x00-\x7f]/.test(s)?s.normalize('NFC').replace(/\u00ad/g,'').replace(/[\u2010-\u2013]/g,'-'):s,nameKey=s=>plainDash(s.replace(/\n/g,'')).toLowerCase();
// Words with a number that are no host: parts of a building or a network, versions, standards, techniques and products.
const NOT_HOST=/^(?:(?:vlan|vrf|vxlan|vni|zone|area|site|room|floor|building|block|wing|rack|row|shelf|unit|slot|port|ge|gi|te|fa|xe|et|eth|ether|ens|enp|eno|wlan|bond|lag|lacp|trunk|uplink|link|br|vmbr|tun|tap|wg|sfp|qsfp|lan|wan|dmz|ssid|tcp|udp|ip|ipv|layer|tier|level|step|phase|stage|sprint|group|team|page|part|version|ver|rev|release|option|id|usb|com|tty|raid|cat|line|utc|gmt|ts?|ta)[\d._-]*|(?:rfc|cve|cwe|capec|iso|iec|ieee|nist|sha|aes|md|tls|ssl|wpa|ikev|oauth|http|smbv|utf|rs|rj|pcie?|ddr|covid|kb|ms\d\d|k[38]s|ec2|[mo]365|office365|win(?:dows)?|x\d\d|log4\p{L}*|(?:my|no|ms|postgre)sql|postgres|python|java|php)\d*(?:[_-].*)?|server[_-]?20\d\d)$/iu;
// One word with a number, a hyphen or an underscore in it, such as srv-01, DC01 or web-frontend.
const hostLike=t=>t.length>2&&t.length<64&&!t.includes('.')&&ONE_WORD.test(t)&&!/^[0-9a-f]{12}$/i.test(t)&&/\p{L}{2}/u.test(t)&&/[\d_-]/.test(t)&&!NOT_HOST.test(t)&&!/^(vm|ct|lxc)[\d_-]*$/i.test(t)&&!HOST_WORD.has(t.toLowerCase());
// The same in the middle of a text, where postgres-16 and Q3-2024 stand as well: the number begins with a zero (hr-prod-02), or a part
// of the word says what kind of machine it is (ws-114, zrhdc2). A year is no such number (Test-2024). sure: only the latter, and with a hyphen.
const HOST_PART=/(?:srv|server|svr|dc|db|sql|web|app|mail|smtp|fw|firewall|sw|switch|router|rtr|gw|gateway|nas|san|esxi?|pve|host|node|client|proxy|vpn|dns|dhcp|ldap|backup|print|printer|kiosk|laptop|desktop|notebook|workstation|terminal|jump|bastion|master|worker|controller|cluster|storage|cam|camera|phone|kvm|hyperv|scada|plc|hmi)\d{1,3}(?![\p{L}\p{N}])|(?:^|[_-])(?:srv|svr|dc|db|sql|web|app|mail|fw|firewall|sw|switch|router|rtr|gw|nas|san|esxi?|pve|server|host|node|client|proxy|jump|bastion|kiosk|laptop|desktop|printer|print|ws|pc|nb|ap|ns|fs|ad|rds|lb|dev|test|prod|stg|qa|uat|core|edge|access|dist|leaf|spine|ups|pdu)(?:\d{1,3})?(?![\p{L}\p{N}])|^(?:srv|svr)\p{L}+\d/iu;
const hostInText=(t,sure)=>/\d/.test(t)&&!/^\D+[_-](19|20)\d\d$/.test(t)&&/^\p{L}/u.test(t)&&hostLike(t)&&(HOST_PART.test(t)&&(!sure||/[_-]/.test(t))||!sure&&/(^|\D)0\d{1,3}(?!\d)/.test(t));
// The whole label of a shape or a whole cell: payroll-1 and atlas2 count as well, but not IO34 or NE555 in a circuit.
const hostLabel=t=>/\d/.test(t)&&hostLike(t)&&(/[_-]|\p{L}{4}/u.test(t)||hostInText(t));
// R1, SW2, vm-101: a name only on a device that has an address, a Host field or an interface.
const hostShort=t=>/^[a-z]{1,4}-?\d{1,4}$/i.test(t)&&!NOT_HOST.test(t);
// MAC and IPv6 addresses are no words, although their groups may read like a host (db01, dc02).
const HEX_ADDR=/(^|[^\w:.-])((?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}|[0-9a-f]{2}(?:-[0-9a-f]{2}){5}|[0-9a-f]{4}(?:\.[0-9a-f]{4}){2}|[0-9a-f]{12})(?![\w:])/gi;
const isHexAddr=a=>a.includes(':')?isV6(a)||/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(a):a.length>12||/[a-f]/i.test(a)&&/\d/.test(a);
// In full, shortened with "::", or only the front of one: 2001:db8:abcd:12.
const isV6=a=>{const n=a.split(':').length;return a.includes('::')||n===8||/^(?:[23][0-9a-f]{3}|f[cde][0-9a-f]{2}):/i.test(a)&&(n>3||n>2&&/[a-f]/i.test(a))&&!/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(a);};
// An id from another program that reads like a host name ("srv-db01"). The app's own ids have no hyphens.
const hostId=id=>/[_-]/.test(id)&&(id.match(WORDS)||[]).some(w=>w.split('.').some(x=>hostInText(x)));
// f on everything in a text but these addresses.
function besidesAddr(s,f){if(!/[:.-]/.test(s))return f(s);let o='',i=0;for(const m of s.matchAll(HEX_ADDR))if(isHexAddr(m[2])){const a=m.index+m[1].length;o+=f(s.slice(i,a))+m[2];i=a+m[2].length;}return o+f(s.slice(i));}
// The host names of a document, each with the steady name that stands for it. host-1 is the first one on the first page, in every file.
// First come the names that are entered as such: in fields and columns for them, as the label of a shape or zone or in a cell, and as
// internet names (nas.example.org). Then every other text is searched for words that look like one. Wherever a name stands, it is
// replaced as a whole word: in full, without its domain, and with or without its hyphens.
// text: false: a number, a single letter or a general word taken from a full name (mail.example.org). Those are replaced only where nothing
// else stands in a field or label.
function hostNames(d){const names=new Map(),odd=new Map();let n=0,parts=1;
  // names: single words, however many hyphens (up to a dozen, or a made-up name would slow down every text). odd: all others.
  const put=(q,to,text)=>{q=nameKey(q);const k=q.split(/[._-]+/).length,m=k<13&&ONE_WORD.test(q)?names:odd,e=m.get(q);if(e)e.text=e.text||text;else{m.set(q,{to,text});if(m===names)parts=Math.max(parts,k*2-1);}},get=q=>(names.get(q)||odd.get(q)||{}).to;
  const weak=x=>x.length<2||/^\p{N}+$/u.test(x);
  const add=(name,own,to)=>{const q=nameKey(name).replace(/\.+$/,'');if(!/[\p{L}\p{N}]/u.test(q)||NO_HOST.test(q)||ipv4(q)||ipv6(q)||/^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/.test(q))return to;const short=q.split('.')[0],plain=HOST_WORD.has(short)||weak(short),take=q!==short&&!plain&&(own||hostLike(short));
    to=get(q)||take&&get(short)||to||'host-'+ ++n;put(q,to,!weak(q));if(take)put(short,to,true);else if(own&&q!==short&&short&&!get(short))put(short,to,false);
    for(const x of[q,short])if(x!==short||take||q===short&&!plain)if(/\d/.test(x)&&/[_-]/.test(x)&&x.length>3&&!x.includes('.'))for(const y of['','-','_'])put(x.replace(/[_-]+/g,y),to,true);return to;};
  // A field may hold several names, an address with a port, or a name with a remark.
  const field=v=>{let to;if(NO_HOST.test(String(v).trim()))return to;for(let t of String(v).replace(/\b[a-z][a-z0-9+.-]*:\/\/([^\/\s]*)\S*/gi,'$1').split(/[,;|/\n]+/)){t=t.replace(/:\d+$/,'').trim();if(!t||t.length>253)continue;const w=t.split(/\s+/),base=w.length>1&&w.find(x=>hostLike(x)||/^[\w-]+(\.[\w-]+)+$/.test(x));to=add(base||t,true);if(base&&to)put(t,to,true);}return to;};
  const oneName=t=>{t=t.trim();if(ONE_WORD.test(t)&&/\p{L}{2}/u.test(t)&&!HOST_WORD.has(t.toLowerCase())&&!NOT_HOST.test(t))add(t,true);},some=v=>v.split(/[,;|/\n]+/).forEach(oneName);
  const text=s=>{if(!s.includes('.')||/^data:/.test(s))return;for(const x of s.matchAll(VR_NAME)){const p=x[2].split('.'),tld=p[p.length-1].toLowerCase(),priv=VR_PRIV_TLD.has(tld);if(VR_FILE_EXT.has(tld)&&!priv||VR_PUBLIC.has(p.slice(-2).join('.').toLowerCase())||netLike(x[2])||vrName(x[2])==='redacted.com')continue;add(x[2],false);}};
  const swap=(q,all)=>{const e=names.get(q);return e&&(all||e.text)?e.to:'';};
  // A word cut at the names that are known: f gets what stands between them, or the name.
  const cut=(w,all,f)=>{const p=w.split(WORD_CUT);let rest='';for(let i=0;i<p.length;){let j=Math.min(p.length-1,i+parts-1),to='';for(;j>=i;j-=2)if(to=swap(nameKey(p.slice(i,j+1).join('')),all))break;
      if(to){if(rest)f(rest,'');rest='';f('',to);if(p[j+1])f(p[j+1],'');i=j+2;}else{rest+=p[i]+(p[i+1]||'');i+=2;}}if(rest)f(rest,'');};
  // In a text ws-114-backup belongs to ws-114, if that is a name.
  const words=(s,sure)=>{if(s.length>2&&/\d/.test(s)&&!/^data:/.test(s))besidesAddr(s,t=>{for(const m of t.matchAll(wordRe(t))){const p=m[0].split('.');if(p.length>1&&VR_FILE_EXT.has(p[p.length-1].toLowerCase()))continue;for(const x of p)cut(x,false,r=>{r=plainDash(r.replace(/\n/g,'')).replace(/^[_-]+|[_-]+$/g,'');if(hostInText(r,sure))add(r,true);});}return t;});};
  const walk=(v,k)=>{if(typeof v==='string'){if(v){if(HOST_KEY.test(k))field(v);else if(k!=='src'){text(v);if(HOST_COLUMN.test(k))some(v);}}return;}if(!v||typeof v!=='object')return;
    if(k==='custom'&&Array.isArray(v)){for(const f of v)if(Array.isArray(f)){walk(f[0],'');walk(f[1],String(f[0]).trim());}return;}
    if(k==='cells'&&Array.isArray(v)){const head=(v[0]||[]).map(h=>String(h).trim());v.forEach((r,i)=>(r||[]).forEach((c,j)=>{if(typeof c!=='string')return;walk(c,i&&head[j]||'');c=plainDash(c.trim());if(hostLabel(c))add(c,true);}));return;}
    for(const[q,x]of Object.entries(v))walk(x,Array.isArray(v)?k:q);};
  for(const p of d.pages||[])for(const o of[...(p.nodes||[]),...(p.edges||[])]){const D=o.data||{},to=typeof D.host==='string'&&D.host?field(D.host):undefined,used=!!(D.ip||D.mac||to||Array.isArray(o.ifaces)&&o.ifaces.length);
    if(!o.s)for(const l of String(o.label||'').split('\n')){const t=plainDash(l.trim());if(t&&t.length<64&&t!==D.model&&(used&&(hostLike(t)||hostShort(t))||hostLabel(t)))add(t,true,to);}walk(o,'');}
  for(const[k,v]of Object.entries(d))if(k!=='pages')walk(v,k);else for(const p of v)walk([p.name,p.layers],'');
  // Every other text.
  const seek=(v,k,list)=>{if(typeof v==='string'){if(!HOST_NOT.has(k)&&k!=='tags'&&!HOST_KEY.test(k))words(v,HOST_PORT.test(k)||list&&k!=='note');}else if(Array.isArray(v)){for(const x of v)seek(x,k,list||HOST_LISTS.test(k));}
    else if(v&&typeof v==='object'&&!HOST_NOT.has(k))for(const[q,x]of Object.entries(v))if(k!=='style'||STYLE_TEXT.has(q))seek(x,q,list);};
  seek(d,'');
  // Names of several words, or with other characters in them. They are looked up by how they begin, so that thousands of them cost no more than one.
  // begin: the first two letters -> how long such names are.
  const begin=new Map();for(const q of odd.keys())if(q.length>1){const k=q.slice(0,2);if(!begin.has(k))begin.set(k,new Set());begin.get(k).add(q.length);}for(const[k,L]of begin)begin.set(k,[...L].sort((a,b)=>b-a));
  // Words are looked up, not searched for one name after the other: with thousands of hosts that would take minutes.
  const inWords=(s,all,hit)=>s.replace(wordRe(s),w=>{let o='',any=false;cut(w,all,(rest,to)=>{if(to){hit(to);any=true;}o+=rest+to;});return any?o:w;});
  const an=c=>c!==undefined&&/[a-z0-9]/.test(c);
  const f1=(s,all,hit)=>{if(!begin.size)return inWords(s,all,hit);let low=s.toLowerCase(),o='',from=0;if(low.length!==s.length)low=s.replace(/[^]/g,c=>c.toLowerCase().length===1?c.toLowerCase():c);
    for(let i=0;i<low.length;i++){const L=(!i||!an(low[i-1]))&&begin.get(low.slice(i,i+2))||[];for(const len of L){const e=odd.get(low.slice(i,i+len));if(e&&(all||e.text)&&!an(low[i+len])){hit(e.to);o+=inWords(s.slice(from,i),all,hit)+e.to;from=i+len;i=from-1;break;}}}
    return o+inWords(s.slice(from),all,hit);};
  return{size:n,f(s,k,hit){const all=HOST_KEY.test(k||''),look=t=>besidesAddr(t,x=>f1(x,all,hit));if(HOST_FIXED.has(k)&&HOST_WORD.has(s.trim().toLowerCase()))return s;
    // A line that is nothing but a number or a general word, and the name of a host.
    const L=all||!/^(label|to|from)$/.test(k||'')?[]:s.split('\n'),line=l=>{const e=names.get(nameKey(l.trim()));return e&&!e.text?e.to:'';};if(!L.some(line))return look(s);
    return L.map(l=>{const to=line(l);if(!to)return look(l);hit(to);return l.replace(l.trim(),()=>to);}).join('\n');}};}
/* ---------- Wi-Fi names ---------- */
// The Wi-Fi names of a document: from every access point, on every page and hidden ones, too, because a note that can be seen may name a
// network that is not in this report. Fields and columns for them count as well, and "SSID: name" in a text.
const SSID_KEY=/^(ssids?|(wi-?fi|wlan|wireless)[ _-]?(network|name|ssid|network[ _-]?name)s?)$/i;
function ssidNames(d){const out=[],add=v=>{const t=String(v||'').trim();if(t.length>1&&t.length<100&&!NO_HOST.test(t)&&!/^(hidden|visible|enabled|disabled|on|off|same|all|both|several)$/i.test(t))out.push(t);},many=v=>{add(v);if(/[,;|\n]/.test(v))String(v).split(/[,;|\n]+/).forEach(add);};
  const walk=(v,k)=>{if(typeof v==='string'){if(SSID_KEY.test(k))many(v);else if(/ssid/i.test(v)&&k!=='src')for(const m of v.matchAll(/\bssids?\s*[:=]\s*(?:"([^"\n]{2,64})"|“([^”\n]{2,64})”|'([^'\n]{2,64})'|([^\s,;"“']{2,64}))/gi))add(m[1]||m[2]||m[3]||m[4].replace(/[.)\]]+$/,''));return;}
    if(!v||typeof v!=='object')return;if(k==='ssids'&&Array.isArray(v)){for(const s of v)if(s)add(typeof s==='string'?s:s.name);return;}
    if(k==='custom'&&Array.isArray(v)){for(const f of v)if(Array.isArray(f))walk(f[1],String(f[0]).trim());return;}
    if(k==='cells'&&Array.isArray(v)){const head=(v[0]||[]).map(h=>String(h).trim());v.forEach((r,i)=>(r||[]).forEach((c,j)=>walk(c,i&&SSID_KEY.test(head[j])?head[j]:'')));return;}
    for(const[q,x]of Object.entries(v))walk(x,Array.isArray(v)?k:q);};walk(d,'');return out;}
/* ---------- names of people ---------- */
// What somebody entered as owner, author, contact or the like, in a field or in a table column with such a heading, is the name of a person.
// It is replaced wherever it stands as a whole name, whatever the capitals and with a space, dot, hyphen or underscore between its parts:
// person-1 is the first one on the first page. A part of a name stays: "Anna" goes only where somebody entered just that.
const PERSON_KEY=/\b(owner|author|contact|responsib\w*|assign\w*|admin(istrator)?|person|people|technician|engineer|manager|customer|user( ?name)?|login)\b/i,
  // "Admin port", "Assigned team" and "Login page" hold no name of a person.
  NO_PERSON_KEY=/\b(ips?|url|link|page|ports?|vlan|address(es)?|date|since|until|mac|hosts?|server|interface|network|id|password|teams?|groups?|dep(ar)?t(ment)?|room|roles?|status|time|model|system|tool|method|agent|shell|count|level)\b/i;
const personKey=k=>{const t=String(k||'').replace(/[_-]+/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2');return PERSON_KEY.test(t)&&!NO_PERSON_KEY.test(t);};
// The table of a database: one heading, its name, and below it keys and columns with a type. "user" is no list of people there.
const isEntity=cells=>{const[head,...rows]=cells.map(r=>(r||[]).map(c=>String(c||'').trim()).filter(Boolean).join(' ')),n=rows.filter(Boolean).length;return(cells[0]||[]).filter(c=>String(c||'').trim()).length===1&&!!head&&n>0&&(rows.some(r=>/^[[(<«]?(PK|FK|UK|AK)\b/.test(r))||rows.filter(r=>/\b(uuid|guid|(small|big|tiny)?int(eger)?|(big)?serial|numeric|decimal|float|double|real|(n?var)?char|string|(long|medium)?text|bool(ean)?|date|(date)?time(stamp)?(tz)?|jsonb?|xml|blob|bytea|enum|inet|money)\b/i.test(r)).length*2>=n);};
// Teams and other general words that people enter as an owner. HOST_WORD holds more of them: home, lab, office, admin.
const NO_PERSON=new Set('it ot soc noc csirt cert ops operations devops secops appsec netops infosec sysadmin sysadmins sre helpdesk help service services desk support team teams group department dept staff security cyber network networks networking infrastructure infra platform platforms system systems administrator administrators admins root owner owners author contact everyone everybody nobody someone somebody all any me myself we us family parents kids shared company business customer customers user users vendor provider contractor hr finance legal sales marketing accounting purchasing facility facilities management engineering engineers development developers warehouse production payments payment data dba dbas erp crm retail logistics netops iam analytics bi billing identity storage backup backups database databases web cloud mobile app apps application applications architecture research lab labs product products project projects pmo qa test testing quality compliance audit risk privacy governance strategy digital commerce ecommerce shop shops store stores branch branches site sites plant factory maintenance procurement supply chain shipping transport fleet reception media communications comms design content education school faculty library clinic treasury controlling payroll claims trading core central global regional local internal external corporate enterprise private integration messaging middleware mainframe telephony voice telecom wireless hardware software virtualization virtualisation monitoring observability automation release build delivery success tier level line first second third vertrieb einkauf buchhaltung verwaltung technik personal haustechnik produktion entwicklung betrieb netzwerk sicherheit of and the for our my your in at blue red purple green'.split(' '));
// Names that are ordinary words as well. Entered on their own they are replaced only where they stand with a capital: "will be moved" stays.
const NAME_WORD=new Set('will mark grant frank rich art bill sue may april june august joy hope grace chase drew pat rob dean miles penny amber rose ruby sandy olive ray gene faith daisy iris ivy lily summer guy max christian chance cash wade ward reed lane rusty skip nick jack jan peg don dawn eve angel major king young page case gale robin basil sage pierce lance josh jay buck ernst wolf stein mai'.split(' '));
const ONE_LETTER=new RegExp(`^${WORD}$`,'u'),NAME_GAP=/[\s._\-\u00ad\u2010-\u2015]/,APOS=/[’‘ʼ`´′＇]/;
// Lower case, with one space for all that may stand between the parts of a name and one kind of apostrophe. at: where each character comes from.
function plainName(s){let low='';const at=[];for(let i=0;i<s.length;i++){const q=NAME_GAP.test(s[i])?' ':APOS.test(s[i])?"'":s[i].toLowerCase();if(q===' '&&(!low||low[low.length-1]===' '))continue;low+=q.length===1?q:s[i];at.push(i);}return{low,at};}
// The names in a field: "Anna Kowalski (IT), Ben Lee" holds two.
function namesIn(v){if(typeof v!=='string'||v.length>2000||/:\/\//.test(v))return[];
  return v.split(/[,;|\/\n&+()<>[\]:"“”]|\s+[-\u2013\u2014]\s+|\s+(?:and|und|or|oder)\s+/i).map(t=>{t=t.trim().replace(/^@/,'').replace(/^(?:(?:dr|prof|mrs?|ms|mx|herr|frau|dipl|ing)\b\.?\s*-?)+(?=\S)/i,'');
    const q=plainName(t).low.trim(),w=q.split(' ');return q.length<2||q.length>80||w.length>6||/\S@\S/.test(t)||!/\p{L}[^]*\p{L}/u.test(q)||NO_HOST.test(t)||w.every(x=>HOST_WORD.has(x)||NO_PERSON.has(x))?'':q;}).filter(Boolean);}
// begin: the first two characters of the names -> how long such names are, so that a text is not searched for every name.
// stays: a field whose names are shown on purpose, the author line of a visual report.
function personNames(d,stays){const names=new Map(),begin=new Map(),shown=new Set(namesIn(stays)),known=new Map(),isKey=k=>{let y=known.get(k);if(y===undefined)known.set(k,y=personKey(k));return y;};let n=0;
  const put=(q,to)=>{for(const x of new Set([q,q.normalize('NFC'),q.normalize('NFD')])){if(x.length<2||names.has(x))continue;names.set(x,to);const k=x.slice(0,2),L=begin.get(k)||[];if(!L.includes(x.length)){L.push(x.length);begin.set(k,L.sort((a,b)=>b-a));}}};
  const add=v=>{for(const q of namesIn(v)){if(names.has(q)||shown.has(q))continue;const to='person-'+ ++n,w=q.split(' ');put(q,to);if(w.length===2)put(w[1]+', '+w[0],to);}};
  const walk=(v,k)=>{if(typeof v==='string'){if(isKey(k))add(v);return;}if(!v||typeof v!=='object')return;
    if(k==='custom'&&Array.isArray(v)){for(const f of v)if(Array.isArray(f))walk(f[1],String(f[0]).trim());return;}
    if(k==='cells'&&Array.isArray(v)){const head=(v[0]||[]).map(h=>isKey(h)?String(h):'');if(head.some(Boolean)&&!isEntity(v))v.slice(1).forEach(r=>(r||[]).forEach((c,j)=>walk(c,head[j]||'')));return;}
    for(const[q,x]of Object.entries(v))walk(x,Array.isArray(v)?k:q);};
  walk(d.pages,'pages');for(const[k,v]of Object.entries(d))if(k!=='pages')walk(v,k);
  // also: a host or a Wi-Fi may be called like a part of a name. g replaces those, and what is left of the name still stands for the person.
  return{size:n,of:v=>[...new Set(namesIn(v).map(q=>names.get(q)).filter(Boolean))],also(g){for(const[q,to]of[...names])if(q.includes(' ')){const x=plainName(g(q)).low.trim(),w=x.split(' ');if(x!==q&&q.split(' ').some(y=>w.includes(y)))put(x,to);}},
    f(s,hit){if(!n)return s;const{low,at}=plainName(s),an=c=>c!==undefined&&ONE_LETTER.test(c);let o='',from=0;
      // The s of "Annas Laptop" is no part of the name.
      for(let i=0;i<low.length-1;i++){const L=begin.get(low.slice(i,i+2));if(!L||an(low[i-1])&&ONE_LETTER.test(low[i]))continue;
        for(const len of L){const to=i+len<=low.length&&names.get(low.slice(i,i+len)),z=low[i+len];if(!to||an(z)&&an(low[i+len-1])&&!(z==='s'&&len>2&&!an(low[i+len+1]))||NAME_WORD.has(low.slice(i,i+len))&&s[at[i]]===s[at[i]].toLowerCase())continue;hit(to);o+=s.slice(from,at[i])+to;from=at[i+len-1]+1;i+=len-1;break;}}
      return from?o+s.slice(from):s;}};}
/* ---------- networks written short ---------- */
// What may stand before an address: a word in front ("LAN10.0.0.0/24", net_10.0.0.1) does not make it something else, "v10.1.2.3" is a version.
const IP_START='(^|[^\\w.]|(?:^|\\D)\\.|_|[a-uw-z]|[a-z]v)',IP_FULL=new RegExp(IP_START+'(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})(?!\\d)','gi');
// Any network with a placeholder in place of the last number, and one with a mask: 10.20.30.x, 10.20.*.*, 203.0.113/24.
const NET_ANY=new RegExp(IP_START+'(\\d{1,3}\\.(?:\\d{1,3}\\.(?:\\d{1,3}|[x*])|[x*]\\.[x*]))(\\.(?:[x*]{1,3}|n{1,3})(?![\\w*])|(?=\\/\\d{1,2}(?![\\d.])))','gi');
// A private network without its last numbers: 10.20.30, 192.168.1, 10.20/16, 10.20.x, 10.20.30.{41,42}, 10.1.0-9.
const NET_SHORT=new RegExp(IP_START+'((?:10|127|192\\.168|169\\.254|172\\.(?:1[6-9]|2\\d|3[01])|100\\.(?:6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))(?:\\.\\d{1,3}){0,2})((?:\\.(?:[x*]{1,3}|n{1,3})(?![\\w*]))*)(\\.?(?:\\{[\\d\\s,.|-]+\\}|\\[[\\d\\s,.|-]+\\]|\\([\\d\\s,.|-]+\\)))?(\\/\\d{1,2})?(\\s*[-–]\\s*\\d{1,3})?(?!\\w|\\.\\d)','gi');
// What stands before a version number: macOS 10.15.7, PAN-OS 10.2.x, MariaDB 10.6.12.
const VERSION_WORD=/(?:\bv|\bver(?:sion)?\.?|\brelease|\bfirmware|\bfw|\bbuild|\bkernel|\bpatch|\bupdate|os(?:[ _-]?xe?)?|windows|debian|php|mariadb|postgres(?:ql)?|mysql|node)[\s:_-]*$/i;
function hideNets(t,k,R,hit){
  t=t.replace(NET_ANY,(m0,pre,x,end)=>{if(!R.allip&&VR_PRIV(x.replace(/[x*]/gi,'0')+'.0')||x.split('.').some(q=>+q>255))return m0;hit(x+end);return pre+'x.x.x'+(end&&'.x');});
  if(!R.allip)return t;
  return t.replace(NET_SHORT,(m0,pre,nums,ph,list,mask,to,at,all)=>{const p=nums.split('.');if(p.length<2||p.some(q=>+q>255||q.length>1&&q[0]==='0'))return m0;
    // 192.168.1 can only be a network. 10.2.1 may be a version, and 10.2 any number.
    if(!/^1(92|69)$/.test(p[0])&&!mask&&!list&&(p.length<3&&!ph||!(p[0]==='172'&&p.length>2)&&(/^(os|model|version)$/.test(k)||VERSION_WORD.test(all.slice(Math.max(0,at-16),at)+pre))))return m0;
    const x=s=>s?s.replace(/\d+/g,'x'):'';hit(nums+ph);return pre+x(nums)+ph+(R.lastip?x(list):list||'')+(mask||'')+x(to);});}
// Build the redaction function for the chosen options: your domain and every other internet name become redacted.com; IPv4
// addresses are masked (public ones only, or all of them keeping the last number) and so are global
// IPv6 addresses; MAC addresses are masked; identifying SSIDs become "Wi-Fi n" consistently (generic
// names such as "Guest" or "IoT" stay); e-mail addresses become name@redacted, names of people person-1, person-2.
function vrRedactor(m,R){const any=Object.keys(R).some(k=>R[k]),P=!R.owner?null:R.owner.f?R.owner:personNames(doc);const H=R.host?R.host.f?R.host:hostNames(doc):null,all=!R.ssid?[]:Array.isArray(R.ssid)?R.ssid:ssidNames(doc),hits=new Map(),hit=(k,v)=>{if(!hits.has(k))hits.set(k,new Map());const s=hits.get(k),q=String(v).toLowerCase();if(!s.has(q))s.set(q,new Set());s.get(q).add(out.at);};const dom=(m.meta.domain||'').toLowerCase().trim().replace(/^\.+|\.+$/g,'');
  /* no lookbehind anywhere in this file: Safari before 16.4 rejects it, and in a regex literal that stops the whole app loading.
     The character before a match is captured instead and put back. */
  const reDom=dom&&R.domain&&dom!=='redacted.com'?new RegExp('(^|[^\\w-])'+vrReEsc(dom)+'(?![\\w-])','gi'):null;
  const names=new Map();for(const n of all){const k=n.toLowerCase();if(!names.has(k)&&!VR_GENERIC_SSID.test(k.replace(/[\s_\-]*(2\.4|5|6)\s*g(hz)?$/,'').replace(/[\s_\-]+/g,'')))names.set(k,`Wi-Fi ${names.size+1}`);}
  /* longest first, so "Home-5G" wins over "Home" */
  const reSsid=names.size?new RegExp('(^|[^A-Za-z0-9])('+[...names.keys()].sort((a,b)=>b.length-a.length).map(vrReEsc).join('|')+')(?![A-Za-z0-9])','gi'):null;
  const wifi=t=>reSsid?t.replace(reSsid,(m0,pre,x)=>{const y=names.get(x.toLowerCase())||'Wi-Fi';hit('ssid',y);return pre+y;}):t;
  const v6=s=>{if(!isV6(s))return s;if(/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(s))return s;const parts=s.split(':');const first=parseInt(parts[0]||'0',16);
    const global=parts[0]!==''&&first>=0x2000&&first<=0x3fff;if(R.allip)return'x:x::'+(!R.lastip&&(s.includes('::')||parts.length===8)&&parts[parts.length-1]||'x');if(R.mac&&/^[0-9a-f]{0,2}ff$/i.test(parts[parts.length-3]||'')&&/^fe[0-9a-f]{2}$/i.test(parts[parts.length-2]))return parts[0]+'::x';   /* made from the MAC */return global?'x:x::x':s;};
  const f=(s,k)=>{if(typeof s!=='string'||!s||s.startsWith('data:image/'))return s;let t=s;const mark=(kind,x,y)=>{if(x!==y)hit(kind,x);return y;};
    // Passwords and keys, always: "password: x", "PSK=x", and the ones inside links.
    if(any)t=t.replace(/\b(pass(?:word|wd|phrase|code)|pwd|psk|secret|token|api[ _-]?key|private[ _-]?key|community(?: string)?|credentials?)(\s*[:=]\s*|\s+is\s+(?=\S*[\d!@#$%&*?]))("[^"\n]{3,200}"|'[^'\n]{3,200}'|[^\s"',;]{3,})/gi,(m0,k,sep,v)=>{mark('secret',v,'hidden');return k+sep+'hidden';}).replace(/(\b[a-z][a-z0-9+.-]{1,12}:\/\/)([^\s/@]{1,200})@/gi,(m0,p,v)=>{mark('secret',v,'');return p;});
    if(R.owner)t=t.replace(/[\w.+-]{1,64}@[\w-]{1,63}(\.[\w-]{1,63})*/g,x=>mark('mail',x,'name@redacted'));
    // Wi-Fi names before all others: they may contain a domain or the name of a host. In a field for a host its own name comes first.
    const isHost=k==='fixed'||HOST_KEY.test(k||'');if(!isHost)t=wifi(t);
    // Then host names: a full name such as ws-114.corp.example.com becomes one word, and not host-1.redacted.com.
    if(H&&k!=='fixed')t=H.f(t,k,x=>hit('host',x));
    // Then people: srv-anna-01 is a host. The author line of a visual report stays, in every other export that field is emptied (redactDoc).
    if(P&&k!=='fixed'&&k!=='author')t=P.f(t,x=>hit('person',x));
    if(reDom)t=t.replace(reDom,(m0,pre)=>{hit('domain',m.meta.domain);return pre+'redacted.com';});if(R.domain)t=t.replace(VR_NAME,(m0,pre,n)=>pre+mark('domain',n,vrName(n)));
    if(R.mac)t=t.replace(/\b[0-9a-f]{12}\b/gi,x=>/[a-f]/i.test(x)&&/\d/.test(x)?mark('mac',x,'xxxxxxxxxxxx'):x).replace(/\b[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}\b/gi,x=>mark('mac',x,'xx:xx:xx:xx:xx:xx')).replace(/\b[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\b/gi,x=>mark('mac',x,'xxxx.xxxx.xxxx'));
    if(R.allip||R.publicip){
      // The other ends of a list or range written short are last numbers as well: 10.0.0.50-77, 10.0.0.50 to .77, 10.0.0.41, .42, 10.0.0.41/42/43.
      // A field for addresses may hold such an end only (".77").
      if(R.lastip){t=t.replace(/(\d{1,3}(?:\.\d{1,3}){3})(\s*(?:[-–\u2014~+]|\.{2,3}|…)\s*)\d{1,3}(?!\w|\.\d)/g,'$1$2x').replace(/(\d{1,3}(?:\.\d{1,3}){3})((?:\/\d{1,3}){2,}|\/(?:3[3-9]|[4-9]\d|\d{3}))(?![\d.])/g,(m0,ip,l)=>ip+l.replace(/\d+/g,'x'));
        if(/^(ip|gateway|dns|nat|dhcp)$/.test(k)||/\d\.\d{1,3}\.\d/.test(t))t=t.replace(/(^|[^\w.])\.\d{1,3}(?!\w|\.\d)/g,'$1.x');if(k==='dhcp')t=t.replace(/(^|[^\w.])\d{1,3}(\s*[-–]\s*)\d{1,3}(?!\w|\.\d)/g,'$1x$2x');}
      t=t.replace(IP_FULL,(m0,pre,a,b,c,d)=>{const ip=[a,b,c,d].join('.');return pre+(R.allip?mark('ip',ip,`x.x.x.${R.lastip?'x':d}`):VR_PRIV(ip)?ip:mark('ip',ip,'x.x.x.x'));});
      // Networks written with a placeholder or without their last numbers.
      if(k!=='date')t=hideNets(t,k,R,x=>hit('ip',x));
      /* host names that spell out the address: ip-203-0-113-7 */
      t=t.replace(/(^|[^\d_-]|[a-z]\d?[_-])(\d{1,3})([_-])(\d{1,3})\3(\d{1,3})\3(\d{1,3})(?![\d_-])/gi,(m0,pre,a,q,b,c,d)=>{if([a,b,c,d].some(x=>+x>255)||!R.allip&&VR_PRIV([a,b,c,d].join('.')))return m0;hit('ip',[a,b,c,d].join('.'));return pre+['x','x','x',R.allip&&!R.lastip?d:'x'].join(q);});
      t=t.replace(/(^|[^\w:.])([0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})(?![\w:])/gi,(m0,pre,x)=>pre+mark('ip',x,v6(x)));}
    return isHost&&k!=='fixed'?wifi(t):t;};
  // hits: what was replaced, as kind -> text -> the pages it was on (at is set by redactDoc, which walks through the document).
  const out={f,on:Object.keys(R).filter(k=>R[k]),ssids:names.size,hits,hit,at:-1,people:v=>P?P.of(v):[]};if(P){P.also(q=>H?H.f(wifi(q),'',()=>{}):wifi(q));hits.clear();}return out;}
// Apply redaction to a copy of the whole model (every string except ids and colours; a file may hold any text in a field with fixed values),
// before anything is drawn, so nothing unredacted can reach the poster.
function vrRedact(m,R){const X=vrRedactor(m,R),sets=setIcons();const seen=new WeakMap();const keep=new Set(['icon','key','hostKey','pageId','nodeId','color','id']);
  const walk=(v,k)=>{if(typeof v==='string')return keep.has(k)?v:R.notes&&(k==='note'||k==='notes')?'':X.f(v,k);if(Array.isArray(v))return v.map(x=>walk(x,k));if(v&&typeof v==='object'){if(seen.has(v))return seen.get(v);const o={};seen.set(v,o);for(const[kk,vv]of Object.entries(v))o[kk]=kk==='icon'&&X.on.length&&vv&&vv.src?Object.assign({},vv,{src:picHidden(vv.src,sets)?'':cleanPic(vv.src)}):kk==='icon'||kk==='key'||kk==='hostKey'||kk==='pageId'||kk==='nodeId'?vv:walk(vv,kk==='name'&&v.nodeId?'label':kk);return o;}return v;};
  const out=walk(m);if(R.owner)for(const d of out.devices){d.owner='';for(const g of d.guests)g.owner='';}
  if(R.domain&&out.meta.domain)out.meta.domain='redacted.com';out._redact=X;return out;}
/* ---------- the poster ---------- */
// Lay out and draw the poster in three columns: networks, legend and port forwards on the left;
// internet, the ISP router → firewall → switch chain, the device row and the hosts with their VMs,
// pools and containers in the centre; cloud services and racks on the right; pages marked as
// pictures below. Returns { svg, w, h }.
function vrBuild(opt){const th=opt.theme==='app'?vrAppTheme():VR_THEMES[opt.theme]||VR_THEMES.dark;const S=opt.sections||VR_DEFAULT.sections;
  const raw=hlExtract({scope:opt.scope});const m=vrRedact(raw,opt.redact||{});const domain=(m.meta.domain||'').toLowerCase();
  const vinfo=new Map(m.vlans.map(v=>[v.id,v]));const vcache=new Map();const vcol=v=>{v=String(v||'').split(/[\s,;]/)[0];if(!v)return'';if(!vcache.has(v)){const i=vinfo.get(v);vcache.set(v,vrHex((i&&i.color)||vlanColor(v),th.muted));}return vcache.get(v);};
  const vtc=new Map();const vtext=c=>{if(!c)return c;if(!vtc.has(c))vtc.set(c,vrEnsure(th.dark?c:vrMix(c,'#1f2328',.35),[th.panel,th.chip,th.bg],th.dark?'#ffffff':'#000000'));return vtc.get(c);};const vname=v=>{const i=vinfo.get(String(v));return i&&i.name?`VLAN ${v} · ${i.name}`:`VLAN ${v}`;};
  const isTrunkDev=r=>r.interfaces.some(i=>i.mode==='trunk')||m.links.some(l=>!l.guest&&(l.from===r||l.to===r)&&l.trunk);
  /* blue = reachable from the internet: marked public, or a name under your own domain */
  const isPublic=(h,r)=>!!h&&((r&&r.expose==='public')||(!!domain&&(h.toLowerCase()===domain||h.toLowerCase().endsWith('.'+domain))));
  const W0=2400,M=40,LW=440,RW=440,GAP=40;let W=W0;
  const DBG=opt.debug?{boxes:[],cables:[]}:null;const bx=(kind,x,y,w,h,name)=>{if(DBG)DBG.boxes.push({kind,x:+x,y:+y,w:+w,h:+h,name:name||''});};
  const cab=(pts,l,t,vc)=>{if(DBG)DBG.cables.push({pts:pts.map(q=>[+q[0],+q[1]]),medium:l.medium||'',name:(l.from&&l.from.name||'')+'→'+(l.to&&l.to.name||'')});return vrCable(pts,l,t,vc);};
  const devs=m.devices;if(!devs.length&&!m.vlans.length)return{svg:'',w:0,h:0,empty:true,model:m};
  /* ----- roles and the chain from the internet ----- */
  const cable=l=>!l.guest&&!['vpn','logical','console','wifi','power'].includes(l.medium);
  /* power links say who a UPS or PDU feeds instead of adding a line per device */
  for(const u of devs)if(u.role==='power'){const fed=m.links.filter(l=>l.medium==='power'&&(l.from===u||l.to===u)).map(l=>(l.from===u?l.to:l.from).name);if(fed.length)u.notes=[u.notes,'powers '+fed.join(', ')].filter(Boolean).join(' · ');}const adj=new Map(devs.map(d=>[d,[]]));
  for(const l of m.links){if(!cable(l)||!adj.has(l.from)||!adj.has(l.to))continue;adj.get(l.from).push(l);adj.get(l.to).push(l);}
  const other=(l,d)=>l.from===d?l.to:l.from;const portOn=(l,d)=>l.from===d?{pid:l.fromPid,name:l.fromPort}:{pid:l.toPid,name:l.toPort};
  /* the main network is the heaviest group of linked devices (guests count): a document can hold other diagrams too */
  const netL=l=>!l.guest&&l.medium!=='console';const adjN=new Map(devs.map(d=>[d,[]]));for(const l of m.links){if(!netL(l)||!adjN.has(l.from)||!adjN.has(l.to))continue;adjN.get(l.from).push(l);adjN.get(l.to).push(l);}
  const comp=new Map();let nc=0;for(const d of devs){if(comp.has(d))continue;comp.set(d,nc);const q=[d];while(q.length){const x=q.shift();for(const l of adjN.get(x)){const y=other(l,x);if(!comp.has(y)){comp.set(y,nc);q.push(y);}}}nc++;}
  const wt=new Map();for(const d of devs)wt.set(comp.get(d),(wt.get(comp.get(d))||0)+1+d.guests.length+(d.ports?1:0));
  const EDGE_ROLES=['internet','isp','firewall','router'];const starts=devs.filter(d=>EDGE_ROLES.includes(d.role)).sort((a,b)=>(wt.get(comp.get(b))-wt.get(comp.get(a)))||(EDGE_ROLES.indexOf(a.role)-EDGE_ROLES.indexOf(b.role)));
  const mainC=starts.length?comp.get(starts[0]):[...wt.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const inet=devs.find(d=>d.role==='internet'&&comp.get(d)===mainC)||null;const chain=[];
  {let cur=inet||starts.find(d=>comp.get(d)===mainC&&d.role==='isp')||starts.find(d=>comp.get(d)===mainC);const used=new Set();
    if(cur&&cur!==inet){chain.push(cur);used.add(cur);}if(inet)used.add(inet);
    for(let k=0;k<4&&cur;k++){const nx=(adjN.get(cur)||[]).map(l=>other(l,cur)).filter(d=>!used.has(d)&&['isp','router','firewall','switch'].includes(d.role)).sort((a,b)=>['isp','router','firewall','switch'].indexOf(a.role)-['isp','router','firewall','switch'].indexOf(b.role))[0];
      if(!nx)break;chain.push(nx);used.add(nx);cur=nx;if(nx.role==='switch')break;}}
  const core=chain.length&&chain[chain.length-1].role==='switch'?chain[chain.length-1]:null;
  const hostish=d=>d.guests.length||((HL_HOSTISH.has(d.role))&&(d.hardware.length>=3||d.pools.length));
  const placed=new Set([inet,...chain].filter(Boolean));
  const clouds=devs.filter(d=>d.role==='cloud');const remotes=devs.filter(d=>d.role==='user'||(d.role==='vpn'&&!adj.get(d).length));clouds.forEach(d=>placed.add(d));remotes.forEach(d=>placed.add(d));
  const hosts=devs.filter(d=>!placed.has(d)&&hostish(d));hosts.forEach(d=>placed.add(d));
  const rowDevs=core&&S.devices?(adj.get(core)||[]).map(l=>({l,d:other(l,core)})).filter(x=>!placed.has(x.d)):[];const rowSeen=new Set();const row=rowDevs.filter(x=>{if(rowSeen.has(x.d))return false;rowSeen.add(x.d);return true;});row.forEach(x=>placed.add(x.d));
  /* "also on the network": part of the main network, or at least has an address (leaves out threat-model boxes and the like) */
  const onNet=d=>comp.get(d)===mainC||!!(d.ip||d.host||d.vlan||d.interfaces.some(i=>i.ip));
  const rest=S.devices?devs.filter(d=>!placed.has(d)&&d.role!=='patch'&&d.role!=='internet'&&onNet(d)):[];
  /* ----- measuring helpers ----- */
  const cardColor=r=>{if(r.role==='internet'||r.role==='cloud'||r.role==='user')return th.border;if(isTrunkDev(r)||['switch','firewall','router','isp','hypervisor'].includes(r.role))return th.trunkBorder;return vcol(r.vlan)||th.trunkBorder;};
  const hostStr=(r)=>r.host||'';const ipStr=r=>r.ip||'';
  const lineIP=(x,y,r,size=13,maxW=1e9)=>{const c=vtext(vcol(r.vlan))||th.muted;let ip=ipStr(r),h=hostStr(r);const sepW=vrW(' · ',size,400,true);
    if(ip&&vrW(ip,size,400,true)>maxW){ip=vrFit(ip,maxW,size,400,true);h='';}if(ip&&h){const room=maxW-vrW(ip,size,400,true)-sepW;h=room>=36?vrFit(h,room,size,400,true):'';}else if(h)h=vrFit(h,maxW,size,400,true);
    let s='';let cx=x;if(ip){s+=vrT(cx,y,ip,{size,mono:true,color:c});cx+=vrW(ip,size,400,true);}
    if(ip&&h){s+=vrT(cx,y,' · ',{size,mono:true,color:th.faint});cx+=sepW;}if(h){const pub=isPublic(hostStr(r),r);s+=vrT(cx,y,h,{size,mono:true,color:pub?th.link:c});}return s;};
  const ipW=(r,size=13)=>vrW([ipStr(r),hostStr(r)].filter(Boolean).join(' · '),size,400,true);
  const tabW=r=>Math.ceil(vrW(r.name,17,600)+(r.type?vrW(' · '+r.type,13,500):0)+30);
  const tabParts=(r,maxW)=>{let name=r.name,type=r.type?'· '+r.type:'';const nw=()=>vrW(name,17,600),tw=()=>type?vrW(type,13,500)+6:0;
    if(nw()+tw()+30>maxW&&type){const room=maxW-30-nw()-6;type=room>=48?vrFit(type,room,13,500):'';}if(nw()+tw()+30>maxW)name=vrFit(name,maxW-30-tw(),17,600);
    return{name,type,w:Math.ceil(nw()+tw()+30)};};
  const tabSvg=(x,y,T)=>vrT(x+16,y+VR_TAB-11,T.name,{size:17,weight:600,color:th.text})+(T.type?vrT(x+16+vrW(T.name,17,600)+6,y+VR_TAB-11,T.type,{size:13,weight:500,color:th.muted}):'');
  /* a standard device card: icon + model / IP · host / OS / notes (+ SSIDs, services) */
  function devMeasure(r,maxW=420){const tw=tabW(r);const text=Math.max(vrW(r.model||'',15,600),ipW(r),vrW(r.os||'',12.5),Math.min(300,vrW(r.notes||'',12)));
    const w=Math.max(300,Math.min(maxW,Math.max(tw+40,16+52+16+text+20)));const tx=16+52+16,avail=w-tx-16;let h=VR_TAB+16;const L=[];
    if(r.model){L.push(['model',vrFit(r.model,avail,15,600)]);}if(ipStr(r)||hostStr(r))L.push(['ip']);if(r.os)L.push(['os',vrFit(r.os,avail,12.5)]);
    const notes=r.notes?vrWrap(r.notes,avail,12,400,false,2):[];notes.forEach(n=>L.push(['note',n]));h+=Math.max(52,L.length*19+4);
    const ss=(r.ssids||[]).filter(s=>s.name);if(ss.length)h+=22+ss.length*18+4;const sv=(r.services||[]).filter(s=>s.name);if(sv.length&&r.role!=='firewall'&&r.role!=='router')h+=22+Math.min(6,sv.length)*18+4;
    return{w,h:h+14,L,ss,sv,tx,tab:tabParts(r,w-40)};}
  function devDraw(r,x,y,M_){const o=[];const col=cardColor(r);o.push(vrFolder(x,y,M_.w,M_.h,M_.tab.w,{fill:th.panel,stroke:col,sw:1.6}));o.push(tabSvg(x,y,M_.tab));
    const iy=y+VR_TAB+16;o.push(vrR(x+16,iy,52,52,{rx:10,fill:th.chip,stroke:th.border}));o.push(vrIcon(r,x+16+8,iy+8,36,vtext(vcol(r.vlan))||th.link));
    let ty=iy+15;for(const[k,v]of M_.L){if(k==='model')o.push(vrT(x+M_.tx,ty,v,{size:15,weight:600,color:th.text}));else if(k==='ip')o.push(lineIP(x+M_.tx,ty,r,13,M_.w-M_.tx-16));else if(k==='os')o.push(vrT(x+M_.tx,ty,v,{size:12.5,color:th.muted}));else if(k==='via')o.push(vrT(x+M_.tx,ty,v,{size:11.5,mono:true,color:th.faint}));else o.push(vrT(x+M_.tx,ty,v,{size:12,color:th.faint}));ty+=19;}
    let by=Math.max(ty,iy+52+8)+6;
    if(M_.ss.length){o.push(vrT(x+16,by+4,'SSIDs',{size:10.5,weight:600,color:th.faint}));by+=22;for(const s of M_.ss){const c=vcol(s.vlan)||th.muted;o.push(`<circle cx="${x+22}" cy="${by-4}" r="4" fill="${c}"/>`+vrT(x+32,by,vrFit(s.name,M_.w/2-40,13,500),{size:13,weight:500,color:th.text})+(s.vlan?vrT(x+M_.w/2,by,vrFit(vname(s.vlan),M_.w/2-16,12,400,true),{size:12,mono:true,color:vtext(c)}):''));by+=18;}by+=4;}
    if(M_.sv.length&&r.role!=='firewall'&&r.role!=='router'){o.push(vrT(x+16,by+4,'SERVICES',{size:10.5,weight:600,color:th.faint}));by+=22;for(const s of M_.sv.slice(0,6)){o.push(vrT(x+16,by,vrFit(s.name,150,13,500),{size:13,weight:500,color:th.text})+vrT(x+170,by,vrFit(s.note||'',M_.w-186,12),{size:12,color:th.muted}));by+=18;}}
    return o.join('');}
  /* hardware tiles and service chips */
  const tile=(x,y,w,h,label,value,sub)=>vrR(x,y,w,h,{rx:8,fill:th.chip,stroke:th.border})+vrR(x,y,4,h,{rx:2,fill:th.hw})+vrT(x+14,y+16,vrFit(String(label||'').toUpperCase(),w-24,10,600),{size:10,weight:600,color:th.hw})+vrT(x+14,y+33,vrFit(value||'',w-24,14.5,600),{size:14.5,weight:600,color:th.text})+(sub?vrT(x+14,y+48,vrFit(sub,w-24,11),{size:11,color:th.muted}):'');
  const svcChip=(x,y,w,s)=>vrR(x,y,w,46,{rx:8,fill:th.chip,stroke:th.border})+vrT(x+12,y+19,vrFit(s.name,w-24,13.5,600),{size:13.5,weight:600,color:th.text})+(s.note?vrT(x+12,y+36,vrFit(s.note,w-24,11.5),{size:11.5,color:th.muted}):'');
  /* switch / router port strip: jacks, numbers above, VLAN ticks (tall = untagged, short = tagged) and where it goes below */
  function stripInfo(r){if(r.ports){return r.ports.list.map(q=>{
      // The number of a port is always there. An uplink has its label beside it where that fits, else below the jack.
      const own=q.label&&q.label!==String(q.num)?q.label:'',both=`${q.num} (${own})`,top=!q.sfp?String(q.num):own&&both.length<9?both:q.name,to=q.to.join(', ');return{id:q.id,top,label:to?(q.sfp&&own&&top!==both?own+' · '+to:to):top===both?'':own,untagged:q.untagged,tagged:q.tagged,sfp:q.sfp,used:q.to.length>0,speed:q.speed};});}
    const ifs=r.interfaces.filter(i=>!i.parent);const conn=i=>m.links.filter(l=>!l.guest&&((l.from===r&&l.fromPort===i.name)||(l.to===r&&l.toPort===i.name))).map(l=>(l.from===r?l.to:l.from).name);
    if(ifs.length>=2&&['isp','router','firewall'].includes(r.role))return ifs.map((i,k)=>({id:'if:'+i.name,name:i.name,top:i.name,label:conn(i).join(', ')||(i.note&&hlySpeed(i.note))||'',untagged:i.mode==='access'?i.vlan:'',tagged:i.mode==='trunk'?i.vlans:'',sfp:false,used:m.links.some(l=>(l.from===r&&l.fromPort===i.name)||(l.to===r&&l.toPort===i.name))}));return null;}
  const PITCH=48,SFPGAP=22,ROWH=96;
  const stripW=(P,pt=PITCH)=>P.reduce((a,q,i)=>a+pt+(q.sfp&&i&&!P[i-1].sfp?SFPGAP:0),0);
  /* a strip wider than the card may be: a tighter pitch first (down to 40), then rows; every later row is shifted half a pitch
     so two cables leaving the card bottom never share an x */
  function stripPlan(P,maxW){if(stripW(P)<=maxW)return{rows:[P],pt:PITCH};
    const gaps=P.reduce((a,q,i)=>a+(q.sfp&&i&&!P[i-1].sfp?SFPGAP:0),0);const pt=Math.floor((maxW-gaps)/P.length);if(pt>=40)return{rows:[P],pt};
    const fits=rows=>rows.every((R,k)=>stripW(R)+(k%2?PITCH/2:0)<=maxW);
    for(let n=2;n<=12;n++){const per=Math.ceil(P.length/n);const rows=[];for(let i=0;i<P.length;i+=per)rows.push(P.slice(i,i+per));if(fits(rows))return{rows,pt:PITCH};}
    const per=Math.max(1,Math.floor((maxW-SFPGAP-PITCH/2)/PITCH));const rows=[];for(let i=0;i<P.length;i+=per)rows.push(P.slice(i,i+per));return{rows,pt:PITCH};}
  const planW=pl=>Math.max(...pl.rows.map((R,k)=>stripW(R,pl.pt)+(k%2?pl.pt/2:0)));
  function stripDraw(pl,x,y,r){const o=[];const X={};const pt=pl.pt;
    pl.rows.forEach((P,k)=>{let cx=x+(k%2?pt/2:0);const yy=y+k*ROWH;P.forEach((q,i)=>{if(q.sfp&&i&&!P[i-1].sfp)cx+=SFPGAP;const jx=cx+pt/2;X[q.id]=jx;const jw=Math.min(q.sfp?40:32,pt-6),jh=q.sfp?20:26;
      const tc=q.untagged?vcol(q.untagged):(q.tagged?th.trunk:'');
      /* the port name shrinks before it is cut, and is cut from the front: "…1/1/2" still tells the SFP ports apart */
      const tf=vrFitTail(q.top,pt-4,10.5,500,true,8);if(tf.s)o.push(vrT(jx,yy,tf.s,{size:tf.size,mono:true,color:th.muted,anchor:'middle'}));
      o.push(vrR(jx-jw/2,yy+8+(26-jh)/2,jw,jh,{rx:4,fill:q.used?th.chip:th.panel,stroke:q.used?(tc||th.trunkBorder):th.border,sw:q.used?1.8:1}));
      if(!q.sfp)o.push(vrR(jx-6,yy+8+5,12,7,{rx:1,fill:q.used?(tc||th.faint):th.border,op:q.used?.9:.6}));
      /* VLAN ticks: as many as fit under the jack; a trunk carrying more (or "all") ends in an ellipsis */
      const tg=[...parseVlans(q.tagged||'')];const bw=4,gap=2,maxB=Math.max(1,Math.floor((pt-4+gap)/(bw+gap)));let bars=[...(q.untagged?[[q.untagged,14]]:[]),...tg.map(v=>[v,7])];
      const more=bars.length>maxB;if(more)bars=bars.slice(0,Math.max(1,maxB-2));const tot=bars.length*bw+(bars.length-1)*gap+(more?gap+9:0);let bx=jx-tot/2;
      for(const[v,h]of bars){o.push(vrR(bx,yy+40+(14-h),bw,h,{rx:1,fill:vcol(v)||th.faint}));bx+=bw+gap;}
      if(more)for(let d=0;d<3;d++)o.push(`<circle cx="${(bx+1.3+d*3.3).toFixed(1)}" cy="${yy+52}" r="1.15" fill="${th.muted}"/>`);
      if(q.label)o.push(vrT(jx,yy+70,vrFit(q.label,pt-2,10,400),{size:10,color:q.used?th.muted:th.faint,anchor:'middle'}));cx+=pt;});});
    return{svg:o.join(''),X};}
  /* ----- layout: three columns ----- */
  const colL={x:M,y:170,parts:[]},colR={x:W0-M-RW,y:170,parts:[]};const CX0=M+LW+GAP,CW=W0-2*M-LW-RW-2*GAP;const ccx=CX0+CW/2;
  const card=(x,y,w,h,title,sub)=>vrR(x,y,w,h,{rx:12,fill:th.panel,stroke:th.border,sw:1.4})+(title?vrT(x+18,y+32,title,{size:19,weight:600,color:th.text}):'')+(sub?vrT(x+18,y+52,vrFit(sub,w-36,12.5),{size:12.5,color:th.muted}):'');
  /* Networks */
  if(S.networks&&(m.vlans.length||m.networks.length)){const rows=[...m.vlans.map(v=>({tag:`VLAN ${v.id}`,name:v.name||'',subnet:v.subnet||'',color:vcol(v.id),note:v.note||''})),...m.networks.map(n=>({tag:n.tag||n.name,name:n.tag?n.name:'',subnet:n.subnet||'',color:n.color&&SAFE_COLOR.test(n.color)?vrHex(n.color,th.muted):th.muted,note:n.note||''}))];
    const rh=r=>r.note?54:38;const h=56+rows.reduce((a,r)=>a+rh(r)+8,0)+8;let y=colL.y;bx('left',colL.x,y,LW,h,'Networks');const o=[card(colL.x,y,LW,h,'Networks')];let ry=y+52;
    for(const r of rows){const H=rh(r);o.push(vrR(colL.x+14,ry,LW-28,H,{rx:8,fill:th.chip,stroke:th.border})+vrR(colL.x+14,ry,4,H,{rx:2,fill:r.color}));
      o.push(vrT(colL.x+28,ry+23,vrFit(r.tag,110,13,500,true),{size:13,weight:500,mono:true,color:vtext(r.color)})+vrT(colL.x+140,ry+23,vrFit(r.name,LW-28-140-vrW(r.subnet,13,400,true)-20,14.5,600),{size:14.5,weight:600,color:th.text})+vrT(colL.x+LW-26,ry+23,r.subnet,{size:13,mono:true,color:th.text,anchor:'end'}));
      if(r.note)o.push(vrT(colL.x+28,ry+42,vrFit(r.note,LW-60,12),{size:12,color:th.muted}));ry+=H+8;}
    colL.parts.push(o.join(''));colL.y+=h+24;}
  /* legend (left column, under the networks): only what this poster actually uses */
  if(S.legend){const has={trunk:m.links.some(l=>!l.guest&&l.trunk),access:m.links.some(l=>!l.guest&&!l.trunk&&l.vlans.length),wan:m.links.some(l=>l.medium==='wan'),console:m.links.some(l=>l.medium==='console'),vpn:m.links.some(l=>l.medium==='vpn'||l.medium==='logical'),
      speeds:[...new Set(m.links.map(l=>l.speed).filter(Boolean))].sort((a,b)=>HL_SPEEDS.indexOf(b)-HL_SPEEDS.indexOf(a)),pub:devs.some(d=>d.expose==='public'||d.guests.some(g=>g.expose==='public'||g.apps.some(a=>a.host))),
      internal:devs.some(d=>/\.internal$/.test(d.host)||d.guests.some(g=>/\.internal$/.test(g.host||''))),lan:devs.some(d=>d.guests.some(g=>g.expose==='local')),ticks:devs.some(d=>d.ports&&d.ports.list.some(q=>q.untagged||q.tagged))};
    const items=[];const VC=m.vlans.slice(0,4).map(v=>vcol(v.id));
    if(has.trunk)items.push(['line','802.1Q trunk (tagged VLANs)',x=>`<path d="M${x} 0H${x+70}" stroke="${th.trunk}" stroke-width="6.2"/><path d="M${x} 0H${x+70}" stroke="${th.core}" stroke-width="2.4"/>`]);
    if(has.access||VC.length)items.push(['line','access port, coloured by VLAN',x=>VC.map((c,i)=>`<path d="M${x+i*18} 0H${x+i*18+14}" stroke="${c}" stroke-width="3"/>`).join('')]);
    if(has.wan)items.push(['line','WAN (to the ISP)',x=>`<path d="M${x} 0H${x+70}" stroke="${th.wan}" stroke-width="2.4"/>`]);
    if(has.console)items.push(['line','console (KVM, serial)',x=>`<path d="M${x} 0H${x+70}" stroke="${th.faint}" stroke-width="1.6" stroke-dasharray="7 5"/>`]);
    if(has.vpn)items.push(['line','over the internet (not a cable)',x=>`<path d="M${x} 0H${x+70}" stroke="${th.muted}" stroke-width="1.6" stroke-dasharray="2 5"/>`]);
    const sp=has.speeds.length?has.speeds:['10G','2.5G','1G','100M'];items.push(['speeds','line width = speed',x=>{let cx=x,s='';for(const k of sp.slice(0,4)){s+=`<path d="M${cx} 0H${cx+22}" stroke="${th.link}" stroke-width="${VR_SPEED_W[k]}"/>`+vrT(cx+28,4,k,{size:11,mono:true,color:th.muted});cx+=28+vrW(k,11,400,true)+14;}return s;}]);
    if(has.pub)items.push(['text','public, via the reverse proxy',x=>vrT(x,4,`app.${domain||'example.com'}`,{size:12,mono:true,color:th.link})]);
    if(has.internal)items.push(['text','local DNS, not published',x=>vrT(x,4,'name.internal',{size:12,mono:true,color:th.muted})]);
    if(has.lan)items.push(['text','only from LAN / VPN',x=>vrR(x,-8,30,15,{rx:7.5,stroke:th.muted,sw:1})+vrT(x+15,3.5,'LAN',{size:9,weight:600,color:th.muted,anchor:'middle'})]);
    if(has.ticks)items.push(['text','port VLANs (tall = untagged)',x=>vrR(x,-10,4,14,{rx:1,fill:VC[0]||th.link})+vrR(x+6,-3,4,7,{rx:1,fill:VC[1]||th.udp})+vrR(x+12,-3,4,7,{rx:1,fill:VC[2]||th.accent})]);
    const h=60+items.length*28+6;const y=colL.y;bx('left',colL.x,y,LW,h,'Legend');const o=[card(colL.x,y,LW,h,'Legend')];items.forEach(([k,l,f],i)=>{const yy=y+70+i*28;const lineDraw=f(colL.x+18);o.push(`<g transform="translate(0 ${vrN(yy)})">${lineDraw}</g>`+vrT(colL.x+(k==='speeds'?18:200),yy+(k==='speeds'?22:4),k==='speeds'?'':l,{size:12.5,color:th.muted}));
      if(k==='speeds')o.push(vrT(colL.x+LW-18,yy+4,l,{size:12.5,color:th.muted,anchor:'end'}));});colL.parts.push(o.join(''));colL.y+=h+24;}
  /* Open to the internet */
  if(S.forwards&&m.forwards.length){const fw=chain.find(d=>d.role==='firewall'||d.role==='router');const rows=m.forwards;const h=72+rows.length*46+10;let y=colR.y;bx('right',colR.x,y,RW,h,'Open to the internet');const o=[card(colR.x,y,RW,h,'Open to the internet',`port forwards${fw?' on '+fw.name:''}`)];let ry=y+70;
    const portW=Math.min(190,Math.max(70,...rows.map(f=>vrW(f.port,14,500,true)))+14);
    for(const f of rows){const protos=String(f.proto||'').toUpperCase().split(/[\/,\s]+/).filter(p=>p==='TCP'||p==='UDP');o.push(vrR(colR.x+14,ry,RW-28,40,{rx:8,fill:th.chip,stroke:th.border}));
      o.push(vrT(colR.x+26,ry+25,vrFit(f.port,portW-8,14,500,true),{size:14,weight:500,mono:true,color:th.text}));const px=colR.x+26+portW;const pw=colR.x+RW-22-px-protos.length*42-6;
      o.push(vrT(px,ry+17,vrFit(f.to,pw,13.5,600),{size:13.5,weight:600,color:th.text})+(f.note?vrT(px,ry+32,vrFit(f.note,pw,11.5),{size:11.5,color:th.muted}):''));
      let ex=colR.x+RW-22;for(const p of protos.reverse()){const c=p==='TCP'?th.tcp:th.udp;ex-=40;o.push(vrR(ex,ry+11,38,18,{rx:9,fill:'none',stroke:c,sw:1.2})+vrT(ex+19,ry+24,p,{size:10.5,weight:600,color:c,anchor:'middle'}));ex-=4;}ry+=46;}
    colR.parts.push(o.join(''));colR.y+=h+24;}
  /* ----- center: internet, chain, switch ----- */
  const C=[];let cy=170;const cloudBox=inet&&S.edge?{x:ccx-160,y:cy,w:320,h:140}:null;
  if(cloudBox){const{x,y,w,h}=cloudBox;bx('cloud',x,y,w,h,'Internet');const d=`M${x+70} ${y+h-10}H${x+w-62}Q${x+w-2} ${y+h-10} ${x+w-8} ${y+h-62}Q${x+w-14} ${y+h-100} ${x+w-60} ${y+h-96}Q${x+w-70} ${y+14} ${x+w/2+10} ${y+16}Q${x+w/2-50} ${y+8} ${x+w/2-62} ${y+56}Q${x+18} ${y+50} ${x+16} ${y+h-56}Q${x+6} ${y+h-12} ${x+70} ${y+h-10}Z`;
    C.push(`<path d="${d}" fill="${th.panel}" stroke="${th.border}" stroke-width="1.8"/>`+vrT(x+w/2,y+h-52,inet.name||'Internet',{size:26,weight:600,color:th.text,anchor:'middle'})+(inet.notes||m.meta.inet?vrT(x+w/2,y+h-28,vrFit(inet.notes||m.meta.inet,w-60,12.5),{size:12.5,color:th.muted,anchor:'middle'}):''));
    const sp=!!(m.meta.down||m.meta.up);if(m.meta.down)C.push(vrT(ccx-14,y+h+24,'↓ '+m.meta.down,{size:12.5,mono:true,color:th.muted,anchor:'end'}));if(m.meta.up)C.push(vrT(ccx+14,y+h+24,'↑ '+m.meta.up,{size:12.5,mono:true,color:th.muted}));
    cy=y+h+(sp?16:4);
    /* remote access to the left of the cloud, dotted */
    remotes.slice(0,2).forEach((r,i)=>{const w=300,h2=64,rx=x-80-w,ry=y+30+i*(h2+14);bx('remote',rx,ry,w,h2,r.name);C.push(vrR(rx,ry,w,h2,{rx:10,fill:th.panel,stroke:vcol(r.vlan)||th.border,sw:1.4})+vrIcon(r,rx+14,ry+14,36,th.link)+vrT(rx+62,ry+28,vrFit(r.name,w-76,15,600),{size:15,weight:600,color:th.text})+vrT(rx+62,ry+46,vrFit(r.notes||r.type||'',w-76,12),{size:12,color:th.muted}));
      C.push(`<path d="M${rx+w} ${ry+h2/2}H${x+40}" fill="none" stroke="${th.muted}" stroke-width="1.6" stroke-dasharray="2 5"/>`);});}
  /* cloud services in the right column, dotted to the cloud */
  if(S.cloud&&clouds.length){const ys=[];const o=[];let y=170;
    clouds.forEach(c=>{const h=56;bx('cloudsvc',colR.x,y,RW,h,c.name);o.push(vrR(colR.x,y,RW,h,{rx:10,fill:th.panel,stroke:th.border,sw:1.4})+vrIcon(c,colR.x+14,y+12,32,th.link)+vrT(colR.x+58,y+24,vrFit(c.name,RW-72,15,600),{size:15,weight:600,color:th.text})+vrT(colR.x+58,y+42,vrFit(c.notes||'',RW-72,12),{size:12,color:th.muted}));ys.push(y+h/2);y+=h+12;});
    /* the cloud cards go first in the right column: push the others down */
    const used=y-170+12;if(DBG)DBG.boxes.forEach(b=>{if(b.kind==='right')b.y+=used;});colR.parts=colR.parts.map(p=>`<g transform="translate(0 ${used})">${p}</g>`);colR.y+=used;colR.parts.unshift(o.join(''));
    if(cloudBox)ys.forEach(yy=>C.push(`<path d="${vrPath([[cloudBox.x+cloudBox.w-12,cloudBox.y+cloudBox.h/2],[cloudBox.x+cloudBox.w+60,cloudBox.y+cloudBox.h/2],[cloudBox.x+cloudBox.w+60,yy],[colR.x,yy]],10)}" fill="none" stroke="${th.muted}" stroke-width="1.4" stroke-dasharray="2 5"/>`));}
  /* the chain: ISP router → firewall → switch, each a folder card, cables between */
  let prev=inet&&cloudBox?{r:inet,box:cloudBox,X:{}}:null;const chainBoxes=[];
  if(S.edge)for(const r of chain){const P=stripInfo(r);const hasHW=(r.role==='firewall'||r.role==='router')&&(r.hardware.length||r.services.length);
    const M_=devMeasure(r,560);let w=M_.w,h=M_.h;let stripX=0,stripY=0;const sw=P?stripW(P):0;let plan=null;
    if(P){if(M_.w+sw+30<=CW){plan={rows:[P],pt:PITCH};stripX=M_.w;w=M_.w+sw+30;stripY=VR_TAB+22;h=Math.max(h,VR_TAB+22+84);}
      else{plan=stripPlan(P,CW-48);stripX=24;stripY=h-4;h+=ROWH*plan.rows.length;w=Math.max(w,planW(plan)+48);}}
    let hwH=0,hwBlock=null;if(hasHW){const cols=Math.min(3,Math.max(1,Math.floor((CW-16-240-40)/212)));const svc=r.services;const rowsS=Math.ceil(svc.length/cols);
      hwH=Math.max(r.hardware.length*60,rowsS*54)+34;const need=16+240+24+(svc.length?cols*212:0)+16;w=Math.max(w,Math.min(CW,need));hwBlock={cols};h+=hwH+8;}
    w=Math.min(w,CW);const x=ccx-w/2,y=cy+(prev?60:0);const o=[];
    o.push(devDraw(r,x,y,Object.assign({},M_,{w,h})));
    let X={};if(P){const st=stripDraw(plan,x+stripX+12,y+stripY,r);o.push(st.svg);X=st.X;}
    if(hwBlock){const hy=y+h-hwH-6;o.push(vrT(x+16,hy+10,'HARDWARE',{size:10.5,weight:600,color:th.hw}));r.hardware.forEach((t,i)=>o.push(tile(x+16,hy+20+i*60,240,52,t.label,t.value,t.sub)));
      if(r.services.length){const sx=x+16+240+24;o.push(vrT(sx,hy+10,'SERVICES',{size:10.5,weight:600,color:th.faint}));r.services.forEach((s,i)=>o.push(svcChip(sx+(i%hwBlock.cols)*212,hy+20+Math.floor(i/hwBlock.cols)*54,200,s)));}}
    C.push(o.join(''));const box={x,y,w,h};bx('chain',x,y,w,h,r.name);
    /* cable(s) from the previous link in the chain */
    if(prev){const ls=(adj.get(r)||[]).filter(l=>other(l,r)===prev.r);const ls2=ls.length?ls:m.links.filter(l=>(l.from===r&&l.to===prev.r)||(l.to===r&&l.from===prev.r));
      const cs=ls2.map((l,i)=>{const pp=portOn(l,prev.r),cp=portOn(l,r);return{l,x1:prev.X[pp.pid]??prev.X['if:'+pp.name]??(prev.box.x+prev.box.w/2+(i-(ls2.length-1)/2)*24),x2:X[cp.pid]??X['if:'+cp.name]??(x+w/2+(i-(ls2.length-1)/2)*24)};}).sort((a,b)=>a.x1-b.x1);
      const y1=prev.box.y+prev.box.h,y2=y;const left=cs.filter(c=>c.x2<c.x1-1),right=cs.filter(c=>c.x2>c.x1+1);const lane=new Map();const st=Math.min(10,(y2-y1-20)/Math.max(1,cs.length));
      left.forEach((c,i)=>lane.set(c,i));right.slice().reverse().forEach((c,i)=>lane.set(c,i));
      cs.forEach(c=>{const k=lane.get(c)??0;const n=Math.max(left.length,right.length,1);const midY=(y1+y2)/2+(k-(n-1)/2)*st;const pts=Math.abs(c.x1-c.x2)<2?[[c.x1,y1],[c.x2,y2]]:[[c.x1,y1],[c.x1,midY],[c.x2,midY],[c.x2,y2]];C.push(cab(pts,c.l,th,vcol(c.l.vlans[0])));});
      const dupSpeed=t=>!!(m.meta.down||m.meta.up)&&/[↓↑]/.test(t||'');const labs=[...new Set(cs.map(c=>[dupSpeed(c.l.label)?'':c.l.label,c.l.bond?`LACP · ${c.l.bond} × ${c.l.speed||'cable'}`:c.l.speed].filter(Boolean).join(' · ')).filter(Boolean))];
      if(labs.length){const c0=cs[cs.length-1];C.push(vrT(Math.max(c0.x1,c0.x2)+12,y2-10,labs.join('  '),{size:11,mono:true,color:cs.some(c=>c.l.medium==='wan')?th.wan:th.muted}));}
      if(!ls2.length)C.push(`<path d="M${ccx} ${prev.box.y+prev.box.h}V${y}" stroke="${th.faint}" stroke-width="2"/>`);}
    prev={r,box,X};chainBoxes.push(box);cy=y+h;}
  /* ----- device row under the core switch, comb-routed ----- */
  const sideBottom=Math.max(colL.y,colR.y);const coreX=(l)=>prev&&core&&prev.r===core?(prev.X[portOn(l,core).pid]??prev.X['if:'+portOn(l,core).name]??(prev.box.x+prev.box.w/2)):ccx;
  const hostLinks=core&&S.hosts?hosts.map(h=>({h,l:(adj.get(core)||[]).find(l=>other(l,core)===h)})).filter(x=>x.l):[];const hostGap=hostLinks.length?40+16*hostLinks.length:0;
  /* one card per device; a device with two cables to the switch (1G + 10G) gets both, entering side by side */
  let rowCards=row.map(({d})=>{const ls=(adj.get(core)||[]).filter(l=>other(l,core)===d).map(l=>({l,px:coreX(l)})).sort((a,b)=>a.px-b.px);return{d,ls,l:ls[0].l,M_:devMeasure(d,380),px:ls[0].px};}).sort((a,b)=>a.px-b.px);const GAPC=36;
  const widthOf=cs=>cs.reduce((a,c)=>a+c.M_.w,0)+Math.max(0,cs.length-1)*GAPC;let full=false;
  if(widthOf(rowCards)+hostGap>CW){full=true;const maxW=W-2*M-hostGap;while(rowCards.length&&widthOf(rowCards)>maxW){const c=rowCards.pop();rest.unshift(c.d);c.d._via=core;}}
  const rowW=widthOf(rowCards);const laneBase=full?Math.max(cy,sideBottom):cy;const laneTop=laneBase+28;
  const rowX0=full?Math.max(M,(W-rowW-hostGap)/2):ccx-(rowW+hostGap)/2;let x0=rowX0;const items=[];
  rowCards.forEach(c=>{c.x=x0;const e0=Math.min(x0+c.M_.w-24,x0+c.M_.tab.w+30);c.ls.forEach((q,k)=>items.push({c,l:q.l,px:q.px,ex:Math.min(e0+k*18,x0+c.M_.w-14)}));x0+=c.M_.w+GAPC;});
  items.sort((a,b)=>a.px-b.px);const Li=items.filter(q=>q.ex<q.px-1),Ri=items.filter(q=>q.ex>q.px+1);const STEP=14;
  const rowTop=laneTop+Math.max(Li.length,Ri.length,1)*STEP+34;rowCards.forEach(c=>c.y=rowTop);
  if(rowCards.length){Li.forEach((q,i)=>q.lane=laneTop+i*STEP);Ri.slice().reverse().forEach((q,i)=>q.lane=laneTop+i*STEP);
    items.forEach(q=>{let pts;if(q.lane==null){q.ex=q.px;pts=[[q.px,cy],[q.px,rowTop]];}else pts=[[q.px,cy],[q.px,q.lane],[q.ex,q.lane],[q.ex,rowTop]];
      C.push(cab(pts,q.l,th,vcol(q.l.vlans.length===1?q.l.vlans[0]:(q.l.native||q.l.vlans[0]))));});
    rowCards.forEach(c=>{const mine=items.filter(q=>q.c===c).sort((a,b)=>a.ex-b.ex);const sp=[...new Set(mine.map(q=>q.l.speed).filter(Boolean))];if(sp.length)C.push(vrT(mine[mine.length-1].ex+8,rowTop-8,sp.join(' + '),{size:11,mono:true,color:th.muted}));});
    rowCards.forEach(c=>{bx('row',c.x,c.y,c.M_.w,c.M_.h,c.d.name);C.push(devDraw(c.d,c.x,c.y,c.M_));});}
  let afterRow=Math.max(rowCards.length?rowTop+Math.max(...rowCards.map(c=>c.M_.h)):cy+(hostLinks.length?40:0),sideBottom);
  /* ----- hosts: hardware, VMs with pools, grouped containers ----- */
  const hostBlocks=[];let hy=afterRow+70;
  const chipW=330;
  function chipH(g){return 64+(g.apps.length?g.apps.length*19+8:0);}
  function chipDraw(g,x,y,w){const c=vcol(g.vlan)||th.muted;const o=[vrR(x,y,w,chipH(g),{rx:9,fill:th.chip,stroke:th.border})];o.push(vrIcon(g,x+12,y+12,24,vtext(c)||th.link));
    const gid=g.gid?`${g.gkind||'CT'} ${g.gid}`:(g.gkind||'');o.push(vrT(x+44,y+22,vrFit(g.name,w-44-vrW(gid,11.5,400,true)-20,14,600),{size:14,weight:600,color:th.text})+vrT(x+w-12,y+22,gid,{size:11.5,mono:true,color:th.faint,anchor:'end'}));
    const oct=(g.ip||'').match(/(\.\d{1,3})(?:\/\d+)?$/);o.push(vrT(x+44,y+38,vrFit(g.notes||g.type||'',w-44-50,11.5),{size:11.5,color:th.muted})+(oct?vrT(x+w-12,y+38,oct[1],{size:11.5,mono:true,color:th.faint,anchor:'end'}):''));
    const h=g.host;if(h){const pub=isPublic(h,g);const lw=g.expose==='local'?34:0;o.push(vrT(x+44,y+55,vrFit(h,w-56-lw,12,400,true),{size:12,mono:true,color:pub?th.link:vtext(c)||th.muted}));if(g.expose==='local'){const tx=x+44+Math.min(vrW(h,12,400,true),w-56-lw)+6;o.push(vrR(tx,y+44,30,15,{rx:7.5,stroke:th.muted,sw:1})+vrT(tx+15,y+55.5,'LAN',{size:9,weight:600,color:th.muted,anchor:'middle'}));}}
    let ay=y+72;for(const a of g.apps){o.push(`<circle cx="${x+50}" cy="${ay+5}" r="2.5" fill="${th.faint}"/>`+vrT(x+60,ay+9,vrFit(a.name,120,12.5,500),{size:12.5,weight:500,color:th.text})+(a.host||a.note?vrT(x+190,ay+9,vrFit(a.host||a.note,w-202,11.5,400,!!a.host),{size:11.5,mono:!!a.host,color:a.host?(isPublic(a.host,g)?th.link:vtext(c)||th.muted):th.muted}):''));ay+=19;}
    return o.join('');}
  function poolH(p){return 44+(p.groups&&p.groups.length?66:0);}
  function poolDraw(p,x,y,w,c){const o=[];o.push(vrT(x,y+14,vrFit(p.name,w/2,14,600),{size:14,weight:600,color:th.text})+vrT(x+Math.min(vrW(p.name,14,600),w/2)+8,y+14,vrFit(p.layout||'',w/2-vrW(p.name,14,600),11.5),{size:11.5,color:th.muted}));
    if(p.used)o.push(vrT(x+w,y+14,vrFit(p.used,w/2,11.5),{size:11.5,color:th.muted,anchor:'end'}));const pct=Math.max(0,Math.min(100,parseFloat(p.pct)||0));o.push(vrR(x,y+22,w,6,{rx:3,fill:th.border})+(pct?vrR(x,y+22,w*pct/100,6,{rx:3,fill:c||th.link}):''));
    if(p.groups&&p.groups.length){let gx=x;const gy=y+38;for(const q of p.groups){const n=Math.max(1,Math.min(16,parseInt(q.count,10)||1));const big=/hdd/i.test(q.kind||'');const dw=big?22:30,dh=big?26:14;
        for(let i=0;i<n;i++){o.push(vrR(gx+i*(dw+5),gy+(26-dh)/2,dw,dh,{rx:3,fill:th.disk,stroke:th.diskEdge,sw:1})+(big?`<circle cx="${vrN(gx+i*(dw+5)+dw/2)}" cy="${gy+13}" r="5" fill="none" stroke="${th.diskEdge}" stroke-width="1.2"/>`:''));}
        const gw=Math.max(n*(dw+5),150);o.push(vrT(gx,gy+42,vrFit(q.label||'',gw,11.5,600),{size:11.5,weight:600,color:th.text})+(q.sub?vrT(gx,gy+56,vrFit(q.sub,gw,11),{size:11,color:th.muted}):''));gx+=gw+20;if(gx>x+w-60)break;}}
    return o.join('');}
  function vmH(g,w){let h=78;if(g.apps.length)h+=26;for(const p of g.pools)h+=poolH(p)+10;return h;}
  function vmDraw(g,x,y,w){const c=vcol(g.vlan)||th.border;const h=vmH(g,w);const o=[vrR(x,y,w,h,{rx:10,fill:th.panel,stroke:c,sw:1.5})];o.push(vrIcon(g,x+14,y+14,32,vtext(c)||th.link));
    const pill=g.vlan?vname(g.vlan):'';const pw=pill?vrW(pill,10.5,500,true)+18:0;o.push(vrT(x+56,y+28,vrFit(g.name,w-70-pw,16,600),{size:16,weight:600,color:th.text}));if(pill)o.push(vrR(x+w-12-pw,y+14,pw,20,{rx:10,stroke:c,sw:1.2})+vrT(x+w-12-pw/2,y+28,pill,{size:10.5,weight:500,mono:true,color:vtext(c),anchor:'middle'}));
    o.push(lineIP(x+56,y+46,g,12.5,w-70));const gidT=g.gid?`${g.gkind||'VM'} ${g.gid}`:'';const sub=[gidT&&!(g.notes||'').includes(gidT)?gidT:'',g.notes].filter(Boolean).join(' · ');o.push(vrT(x+56,y+63,vrFit(sub,w-70,12),{size:12,color:th.muted}));let yy=y+78;
    if(g.apps.length){o.push(vrT(x+56,yy+10,vrFit(g.apps.map(a=>a.name).join(' · '),w-70,12),{size:12,color:th.muted}));yy+=26;}
    for(const p of g.pools){o.push(vrR(x+12,yy,w-24,poolH(p)+2,{rx:8,fill:th.chip,stroke:th.border})+poolDraw(p,x+24,yy+6,w-48,c));yy+=poolH(p)+10;}
    return o.join('');}
  const rowRight=rowCards.length?Math.max(...rowCards.map(c=>c.x+c.M_.w)):null;const cableX=(hl,i)=>rowRight!=null?rowRight+40+16*i:coreX(hl.l)+16*i;
  if(S.hosts)for(const hst of hosts){const x=M,wMax=W-2*M;const M_=devMeasure(hst,700);const top=hy;const o=[];const w0=wMax;
    const gv=g=>g.groupVlan||g.vlan||'';const cnt=new Map();for(const g of hst.guests)if(g.group){const v=gv(g);cnt.set(v,(cnt.get(v)||0)+1);}
    const order=[...cnt.entries()].filter(([v])=>v).sort((a,b)=>b[1]-a[1]);const frameV=order.filter(([v,c],i)=>i===0||c>=4).map(([v])=>v);if(!frameV.length&&cnt.has(''))frameV.push('');
    const inFrame=g=>g.group&&(frameV.includes(gv(g))||(!gv(g)&&frameV.length>0));const loose=hst.guests.filter(g=>!inFrame(g)).sort((a,b)=>(b.pools.length-a.pools.length)||((a.gkind==='VM'?0:1)-(b.gkind==='VM'?0:1)));
    /* pools on the host itself (a NAS, a disk shelf) are drawn as a card of their own; single disks become one row of drives */
    if(hst.pools.length)loose.unshift({name:'Storage',role:'nas',icon:null,ip:'',host:'',vlan:'',gid:'',notes:hst.services.map(s=>[s.name,s.note].filter(Boolean).join(': ')).join(' · '),apps:[],pools:hst.pools.map(p=>Object.assign({},p,p.disks&&p.disks.length&&!(p.groups||[]).length?{groups:[{kind:'hdd',count:String(p.disks.length),label:`${p.disks.length} disks`,sub:p.disks.map(q=>q.name).join(', ')}]}:{}))});
    const hwW=hst.hardware.length?300:0;const vmW=loose.length?460:0;const gx0=x+24+(hwW?hwW+28:0)+(vmW?vmW+28:0);const gwMax=x+w0-24-gx0;
    const ncolMax=Math.max(1,Math.floor((gwMax-16)/(chipW+16)));
    const frames=frameV.map(v=>{const named=new Map();for(const g of hst.guests)if(inFrame(g)&&(gv(g)===v||(!gv(g)&&v===frameV[0]))){if(!named.has(g.group))named.set(g.group,[]);named.get(g.group).push(g);}
      const groups=[...named.entries()].sort((a,b)=>b[1].length-a[1].length);
      /* spare columns: split the tallest group in two (the second part has no heading) instead of one long column beside empty space */
      const tall=l=>l.reduce((a,g)=>a+chipH(g)+10,0);for(let k=groups.length;k<ncolMax;k++){const t=groups.filter(q=>q[1].length>1).sort((a,b)=>tall(b[1])-tall(a[1]))[0];if(!t||tall(t[1])<330)break;const half=tall(t[1])/2;let at=0,s=0;while(at<t[1].length-1&&s+chipH(t[1][at])/2<half)s+=chipH(t[1][at++])+10;groups.splice(groups.indexOf(t)+1,0,['',t[1].splice(Math.max(1,at))]);}
      const ncol=Math.min(ncolMax,groups.length);const colsY=new Array(ncol).fill(0);const placedG=[];
      for(const[name,list]of groups){const hgt=26+list.reduce((a,g)=>a+chipH(g)+10,0);const ci=colsY.indexOf(Math.min(...colsY));placedG.push({name,list,ci,y:colsY[ci]});colsY[ci]+=hgt+16;}
      const fw=Math.min(gwMax,ncol*(chipW+16)+16);const fh=Math.max(...colsY,0)+16;return{v,placedG,fw,fh};}).filter(f=>f.placedG.length);
    /* the block is as wide as what is in it, except that a cable from the switch must be able to land on it */
    const li=hostLinks.findIndex(q=>q.h===hst);let right=Math.max(x+M_.w,x+24+hwW+24,vmW?gx0-28+24:0,...frames.map(F=>gx0+F.fw+24));
    if(li>=0&&prev&&core&&prev.r===core){if(!hostBlocks.length)right=Math.max(right,cableX(hostLinks[li],li)+60);else right=x+wMax;}
    const w=Math.min(wMax,Math.max(right-x,420));
    const gH=frames.reduce((a,f)=>a+f.fh+20,0);const hwH=hst.hardware.length*60+26;const vmHt=loose.reduce((a,g)=>a+vmH(g,vmW)+16,0)+(loose.length?26:0);
    const headH=VR_TAB+16+Math.max(52,M_.L.length*19)+20;const h=headH+Math.max(hwH,vmHt,gH,0)+24;
    const T=tabParts(hst,w-40);o.push(vrFolder(x,top,w,h,T.w,{fill:th.panel,stroke:cardColor(hst),sw:1.6}));o.push(tabSvg(x,top,T));
    const iy=top+VR_TAB+16;o.push(vrR(x+16,iy,52,52,{rx:10,fill:th.chip,stroke:th.border})+vrIcon(hst,x+24,iy+8,36,th.link));let ty=iy+15;
    for(const[k,v]of M_.L){if(k==='model')o.push(vrT(x+84,ty,v,{size:15,weight:600,color:th.text}));else if(k==='ip')o.push(lineIP(x+84,ty,hst,13,w-100));else o.push(vrT(x+84,ty,v,{size:k==='os'?12.5:12,color:k==='os'?th.muted:th.faint}));ty+=19;}
    const by=top+headH;
    if(hwW){o.push(vrT(x+24,by+10,'HARDWARE',{size:10.5,weight:600,color:th.hw}));hst.hardware.forEach((t,i)=>o.push(tile(x+24,by+20+i*60,hwW,52,t.label,t.value,t.sub)));}
    if(vmW){const vx=x+24+(hwW?hwW+28:0);let vy=by+20;o.push(vrT(vx,by+10,frames.length?'OTHER VMS AND CONTAINERS':'VMS AND CONTAINERS',{size:10.5,weight:600,color:th.faint}));for(const g of loose){o.push(vmDraw(g,vx,vy,vmW));vy+=vmH(g,vmW)+16;}}
    let fy=by;for(const F of frames){const zc=F.v?vcol(F.v):th.border;o.push(vrR(gx0,fy,F.fw,F.fh,{rx:12,fill:'none',stroke:zc,sw:1.4,dash:F.v?'':'6 5'}));
      if(F.v){const lab=vname(F.v);const lw=vrW(lab,11,500,true)+20;o.push(vrR(gx0+F.fw-lw-14,fy+10,lw,22,{rx:11,fill:th.panel,stroke:zc,sw:1.2})+vrT(gx0+F.fw-14-lw/2,fy+25,lab,{size:11,weight:500,mono:true,color:vtext(zc),anchor:'middle'}));}
      for(const G_ of F.placedG){const cx=gx0+16+G_.ci*(chipW+16);let cy2=fy+40+G_.y;o.push(vrT(cx,cy2,vrFit(G_.name.toUpperCase(),chipW-(G_.ci===Math.max(...F.placedG.map(q=>q.ci))&&G_.y===0?vrW(vname(F.v||''),11,500,true)+40:0),11,600),{size:11,weight:600,color:th.faint}));cy2+=12;for(const g of G_.list){o.push(chipDraw(g,cx,cy2,chipW));cy2+=chipH(g)+10;}}
      fy+=F.fh+20;}
    hostBlocks.push({hst,x,y:top,w,h,entry:x+w-60});bx('host',x,top,w,h,hst.name);C.push(o.join(''));hy=top+h+40;}
  /* cables from the core switch down to the hosts: right of the device row, then into the host card (later hosts via the right margin) */
  if(prev&&core&&prev.r===core)hostLinks.forEach((hl,i)=>{const hb=hostBlocks.find(b=>b.hst===hl.h);if(!hb)return;const px=coreX(hl.l);const laneY=laneBase+8;
    const gx=cableX(hl,i);let pts;
    if(hostBlocks.indexOf(hb)===0)pts=Math.abs(px-gx)<2?[[px,cy],[px,hb.y]]:[[px,cy],[px,laneY+Math.min(i,3)*6],[gx,laneY+Math.min(i,3)*6],[gx,hb.y]];
    else{const mx=W-M+10+Math.min(20,i*8);pts=[[px,cy],[px,laneY+Math.min(i,3)*6],[mx,laneY+Math.min(i,3)*6],[mx,hb.y+VR_TAB+30],[hb.x+hb.w,hb.y+VR_TAB+30]];}
    C.push(cab(pts,hl.l,th,vcol(hl.l.vlans[0])));const end=pts[pts.length-1];if(hl.l.speed&&hostBlocks.indexOf(hb)===0)C.push(vrT(end[0]+8,end[1]-8,hl.l.speed,{size:11,mono:true,color:th.muted}));});
  /* everything else that is connected to the network */
  let ry=hy;if(rest.length){const o=[vrT(M,ry+10,'ALSO ON THE NETWORK',{size:12,weight:600,color:th.faint})];let x=M,y=ry+26,rowH=0;
    for(const d of rest){const M_=devMeasure(d,360);const via=m.links.find(l=>!l.guest&&(l.from===d||l.to===d)&&(!d._via||other(l,d)===d._via))||m.links.find(l=>!l.guest&&(l.from===d||l.to===d));
      if(via){const o2=other(via,d);const pn=portOn(via,o2).name;const b0=Math.max(52,M_.L.length*19+4);M_.L.push(['via',vrFit(`↔ ${o2.name}${pn?' · '+pn:''}${via.speed?' · '+via.speed:''}`,M_.w-M_.tx-16,11.5,400,true)]);M_.h+=Math.max(52,M_.L.length*19+4)-b0;}
      if(x+M_.w>W-M){x=M;y+=rowH+24;rowH=0;}bx('rest',x,y,M_.w,M_.h,d.name);o.push(devDraw(d,x,y,M_));x+=M_.w+24;rowH=Math.max(rowH,M_.h);}C.push(o.join(''));ry=y+rowH+40;}
  /* racks (right column if they fit, otherwise below) */
  if(S.racks&&m.racks.length){const o=[];let x=M,y=ry;o.push(vrT(M,y+10,'RACKS',{size:12,weight:600,color:th.faint}));y+=26;let rowH=0;
    for(const rk of m.racks){const U=12,ww=300,hh=40+rk.units*U+16;if(x+ww>W-M){x=M;y+=rowH+24;rowH=0;}bx('rack',x,y,ww,hh,rk.name);o.push(vrR(x,y,ww,hh,{rx:10,fill:th.panel,stroke:th.border,sw:1.4})+vrT(x+14,y+24,vrFit(rk.name,ww-28,15,600),{size:15,weight:600,color:th.text})+vrT(x+ww-14,y+24,`${rk.units}U`,{size:11,mono:true,color:th.faint,anchor:'end'}));
      const rx=x+40,rw=ww-56,top=y+40;o.push(vrR(rx,top,rw,rk.units*U,{rx:2,fill:th.chip,stroke:th.border}));for(let u=1;u<=rk.units;u++){const yy=top+(rk.units-u)*U;if(u%2===1)o.push(vrT(rx-8,yy+U-2,String(u),{size:8.5,mono:true,color:th.faint,anchor:'end'}));}
      for(const d of rk.devices){const h=d.height*U-2,yy=top+(rk.units-d.u-d.height+1)*U+1;o.push(vrR(rx+2,yy,rw-4,h,{rx:2,fill:th.panel,stroke:th.diskEdge,sw:1})+vrT(rx+10,yy+h/2+4,vrFit(d.name,rw-20,Math.min(11,h-2),500),{size:Math.min(11,h-2),weight:500,color:th.text}));}
      x+=ww+24;rowH=Math.max(rowH,hh);}C.push(o.join(''));ry=y+rowH+40;}
  /* pages as pictures (flows such as a media pipeline) */
  const picIds=S.pictures?(opt.pictures||vrPicturePages(raw.pageIds).map(p=>p.id)):[];
  if(picIds.length){const pics=picIds.map(id=>doc.pages.find(p=>p.id===id)).filter(p=>p&&!nothingOn(p));const pw=pics.length>1?(W-2*M-30)/2:Math.min(W-2*M,1400);let x=M,y=ry,rowH=0;
    pics.forEach((p,i)=>{let s=vrPageSVG(p,opt.theme,m._redact);s=s.replace(/\bid="([^"]+)"/g,`id="vrp${i}-$1"`).replace(/url\(#([^)]+)\)/g,`url(#vrp${i}-$1)`).replace(/href="#([^"]+)"/g,`href="#vrp${i}-$1"`);const vb=(s.match(/viewBox="([^"]+)"/)||[])[1];const ww=+((s.match(/width="(\d+)"/)||[])[1]||1),hh=+((s.match(/height="(\d+)"/)||[])[1]||1);
      const inner=s.replace(/^<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'');const sc=Math.min((pw-28)/ww,700/hh,1.4);const h=hh*sc+64;if(x+pw>W-M+1){x=M;y+=rowH+24;rowH=0;}bx('picture',x,y,pw,h,p.name);
      C.push(card(x,y,pw,h,m._redact.f(p.name))+`<svg x="${vrN(x+14)}" y="${vrN(y+50)}" width="${vrN(ww*sc)}" height="${vrN(hh*sc)}" viewBox="${vb}">${inner}</svg>`);x+=pw+30;rowH=Math.max(rowH,h);});ry=y+rowH+40;}
  /* header and footer */
  const H=Math.ceil(Math.max(ry,colL.y,colR.y,afterRow+40)+60);
  const title=m.meta.title||'My Homelab';const sumBits=[`${devs.length} device${devs.length===1?'':'s'}`,m.vlans.length?`${m.vlans.length} VLAN${m.vlans.length===1?'':'s'}`:'',(()=>{const g=devs.reduce((a,d)=>a+d.guests.length,0);return g?`${g} VM${g===1?'':'s'} and containers`:'';})(),m.forwards.length?`${m.forwards.length} port forward${m.forwards.length===1?'':'s'}`:''].filter(Boolean);
  const head=vrT(M,92,vrFit(title,W-2*M-420,46,600),{size:46,weight:600,color:th.text})+vrT(M,124,sumBits.join(' · '),{size:15,color:th.muted})+(m.meta.author?vrT(W-M,84,vrFit(m.meta.author,400,22,600),{size:22,weight:600,color:th.accent,anchor:'end'}):'')+(m.meta.date?vrT(W-M,112,m.meta.date,{size:15,color:th.muted,anchor:'end'}):'');
  const red=m._redact.on;const foot=vrT(M,H-24,`Made with VisionChart · ${todayISO()}`,{size:12,color:th.faint})+vrT(W-M,H-24,red.length?'Redacted: '+red.map(k=>VR_HIDDEN[k]).filter(Boolean).join(', '):'Not redacted: check before you share it',{size:12,color:red.length?th.faint:th.accent,anchor:'end'});
  const grid=`<defs><pattern id="vrdots" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1.2" cy="1.2" r="1.2" fill="${th.grid}"/></pattern></defs>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${VR_SANS}">${grid}<rect width="${W}" height="${H}" fill="${th.bg}"/><rect width="${W}" height="${H}" fill="url(#vrdots)"/>${head}${colL.parts.join('')}${colR.parts.join('')}${C.join('')}${foot}</svg>`;
  if(DBG){DBG.palette=th;DBG.vlanText=m.vlans.map(v=>[v.id,vtext(vcol(v.id))]);}
  return{svg,w:W,h:H,model:m,debug:DBG};}
// A diagram page as a picture for the poster, rendered with the poster's light or dark theme applied
// for the duration of the call.
// X: redactor; the page is drawn from a redacted copy, because in the finished picture a long name is already
// split over several lines.
function vrPageSVG(p,theme,X){if(X&&X.on.length){const i=doc.pages.indexOf(p);return withDoc(redactDoc(X),()=>vrPageSVG(doc.pages[i],theme));}const r=document.documentElement;const prev=r.getAttribute('data-theme');const want=theme==='dark'?'dark':theme==='light'?'light':null;
  if(want)r.setAttribute('data-theme',want);try{return exportSVG(p,{pad:20,transparent:true});}finally{if(want){if(prev==null)r.removeAttribute('data-theme');else r.setAttribute('data-theme',prev);}}}
// Pages drawn as pictures: those marked as posters, and flow pages unless excluded.
function vrPicture(p){const s=p.settings||{};return s.poster===true||(s.poster!==false&&!!s.flow);}
function vrPicturePages(ids){const set=ids?new Set(ids):null;return doc.pages.filter(p=>(!set||set.has(p.id))&&vrPicture(p));}
function vrMix(a,b,t){const p=c=>{c=String(c).replace('#','');if(c.length===3)c=c.split('').map(x=>x+x).join('');const n=parseInt(c.slice(0,6),16);return[n>>16&255,n>>8&255,n&255];};try{const A=p(a),B=p(b);return'#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join('');}catch(_){return a;}}
/* the poster is measured with the embedded fonts, so make sure every face it uses has loaded first */
function vrFontsReady(){if(!document.fonts||!document.fonts.load)return Promise.resolve();const f=['400','500','600'].map(w=>`${w} 16px 'IBM Plex Sans'`).concat(['400','500'].map(w=>`${w} 16px 'IBM Plex Mono'`));
  return Promise.race([Promise.all(f.map(x=>document.fonts.load(x).catch(()=>null))),new Promise(r=>setTimeout(r,1500))]);}
/* ---------- export: SVG with the fonts inside, PNG, PDF ---------- */
// The app's @font-face rules (data: URI fonts), embedded so the exported SVG looks the same
// anywhere.
function vrFontCSS(){const el=document.getElementById('pbFonts');if(!el)return'';const css=el.textContent||'';return(css.match(/@font-face\{[^}]*\}/g)||[]).filter(r=>/IBM Plex (Sans|Mono)'/.test(r)&&!/Condensed/.test(r)).join('');}
function vrStandalone(svg){return svg.replace(/^<svg([^>]*)>/,(m0,a)=>`<svg${a}><style>${vrFontCSS()}</style>`);}
// Rasterise the poster: the scale is capped at 8000 px on the longest side and 40 million pixels in
// total, to stay within browser canvas limits.
function vrPNG(svg,w,h,scale){return new Promise((res,rej)=>{const s=vrStandalone(svg);const url=URL.createObjectURL(new Blob([s],{type:'image/svg+xml'}));const img=new Image();
  img.onload=async()=>{try{if(img.decode)await img.decode();}catch(_){}const sc=Math.min(scale,8000/Math.max(w,h),Math.sqrt(40e6/(w*h)));const c=document.createElement('canvas');c.width=Math.round(w*sc);c.height=Math.round(h*sc);const x=c.getContext('2d');x.scale(sc,sc);x.drawImage(img,0,0);URL.revokeObjectURL(url);res(c);};
  img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('The poster could not be drawn'));};img.src=url;});}
// One-page PDF holding the poster as a JPEG, page size from the poster at 0.75 pt per px.
function vrPDF(jpeg,pw,ph,title){const enc=new TextEncoder();const parts=[];let len=0;const offs=[];const push=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);len+=b.length;};
  const W=Math.round(pw*.75*100)/100,H=Math.round(ph*.75*100)/100;const s=t=>String(t).replace(/[\\()]/g,'\\$&').replace(/[^\x20-\x7e]/g,'?');
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'.replace(/[\u0080-\u00ff]/g,c=>c));
  const obj=(n,body)=>{offs[n]=len;push(`${n} 0 obj\n`);if(typeof body==='string')push(body);else body();push('\nendobj\n');};
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>`);
  const cs=`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;obj(4,`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
  obj(5,()=>{push(`<< /Type /XObject /Subtype /Image /Width ${pw} /Height ${ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);push(jpeg);push('\nendstream');});
  obj(6,`<< /Title (${s(title)}) /Producer (VisionChart) >>`);
  const xref=len;push(`xref\n0 7\n0000000000 65535 f \n${[1,2,3,4,5,6].map(n=>String(offs[n]).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts,{type:'application/pdf'});}
/* ---------- the dialog ---------- */
let vrLast=null;
// Poster dialog: theme, scope, sections, pages to include as pictures, redaction, scale; a live
// preview; export SVG, PNG or PDF.
// The title of the homelab on these pages (pagesDoc).
const ownTitle=()=>withDoc(pagesDoc(repPages()),()=>hlMeta().title)||doc.title||'My Homelab';
function openVisualReport(){freshHidden();const o=vrSettings();const meta=hlMeta();
  const pages=doc.pages.map(p=>[p.id,p.name]);const picSel=new Set(vrPicturePages().map(p=>p.id));
  const d=openDialog('Visual report',`${scopeBar()}<div class="vrwrap"><div class="vrleft">
      <p class="muted vrhint">This report is drawn from the data of your shapes. The drawing itself, as PDF, picture or print, is under <button class="lnk" id="vrDraw">Export</button></p>
      <div class="fld"><span>Title</span><input type="text" id="vrTitle" value="${esc(ownTitle())}"></div>
      <div class="row2"><div class="fld"><span>Author</span><input type="text" id="vrAuthor" value="${esc(meta.author||'')}" ${eg('u/yourname')}></div><div class="fld"><span>Date</span><input type="text" id="vrDate" value="${esc(meta.date||'')}" ${eg(new Date().toLocaleDateString(undefined,{month:'long',year:'numeric'}))}></div></div>
      <button class="btn sm" id="vrMore">More details (domain, internet, port forwards)…</button>
      <h4>Style</h4><div class="vrstyles" role="group" aria-label="Style">${VR_STYLES.map(([k,l,t])=>`<button data-vrst="${k}" aria-pressed="${o.style===k}"><b>${l}</b><span>${t}</span></button>`).join('')}</div>
      <label class="fld"><span>Colours</span><select id="vrTheme">${[['midnight','Midnight'],['dark','Dark'],['blueprint','Blueprint'],['light','Light (print)'],['app','Current editor theme']].map(([k,l])=>`<option value="${k}"${o.theme===k?' selected':''}>${l}</option>`).join('')}</select></label>
      <h4 data-vrany>Include</h4>
      ${VR_SECTIONS.map(([k,l])=>`<label class="chk" data-vrsec="${k}"><input type="checkbox" data-vrs="${k}"${o.sections[k]?' checked':''}> ${l}</label>`).join('')}
      <label class="chk" data-vrsec="flows"><input type="checkbox" id="vrFlows"${o.flows!==false?' checked':''}> Links and flows</label>
      <details class="vrpics" data-vrsec="pictures"><summary>Pages to show as pictures (${picSel.size})</summary>${pages.map(([id,n])=>`<label class="chk"><input type="checkbox" data-vrp="${id}"${picSel.has(id)?' checked':''}> ${esc(n)}</label>`).join('')}</details>
      <h4>Hide before sharing</h4>${VR_REDACT.map(([k,l])=>`<label class="chk"><input type="checkbox" data-vrr="${k}"${o.redact[k]?' checked':''}> ${l}</label>`).join('')}<p class="muted vrhint" id="vrStays" aria-live="polite">${esc(shareStays(o.redact))}</p>${hiddenField()}
    </div><div class="vrright"><div class="vrbar"><span id="vrInfo" style="color:var(--ink);font-size:12px"></span><span style="flex:1"></span><div class="seg" role="group" aria-label="Zoom"><button data-vrz="fit" aria-pressed="true">Fit</button><button data-vrz="1" aria-pressed="false">100%</button></div></div><div class="vrprev" id="vrPrev" role="img" aria-label="Visual report preview"></div></div></div>`,
    `<label class="vrscale">PNG size <select id="vrScale" aria-label="PNG size">${[['1','1×'],['1.5','1.5×'],['2','2×']].map(([v,l])=>`<option value="${v}"${String(o.scale)===v?' selected':''}>${l}</option>`).join('')}</select></label><span style="flex:1"></span>
     <button class="btn" id="vrSvg">SVG</button><button class="btn" id="vrPng">PNG</button><button class="btn primary" id="vrPdf">PDF</button><button class="btn" data-x>Close</button>`,'xl');
  let zoom='fit';const prev=d.querySelector('#vrPrev');
  const opts=()=>({style:o.style,theme:o.theme,flows:o.flows,scope:repScope,sections:o.sections,redact:o.redact});
  const draw=()=>{const t0=performance.now();let r;try{r=vrBuild(opts());}catch(e){console.error(e);prev.innerHTML=`<p class="hly-err" role="alert">The poster could not be drawn: ${esc(e.message)}</p>`;return;}vrLast=r;
    if(r.empty){prev.innerHTML=`<p class="muted" style="padding:24px">Nothing to put on a poster yet. Add devices to a page, or use File → Import homelab YAML.</p>`;d.querySelector('#vrInfo').textContent='';return;}
    prev.innerHTML=r.svg;const sv=prev.querySelector('svg');sv.setAttribute('aria-hidden','true');if(zoom==='fit'){sv.style.width='100%';sv.style.height='auto';}else{sv.style.width=r.w+'px';sv.style.height=r.h+'px';}
    d.querySelector('#vrInfo').textContent=`${r.w} × ${r.h} · ${r.model.devices.length} devices · ${Math.round(performance.now()-t0)} ms`;};
  // Options that do nothing in the chosen style are hidden.
  const fitStyle=()=>{const have=new Set(VR_STYLE_SECTIONS[o.style]);if(o.style==='board')have.add('flows');d.querySelectorAll('[data-vrsec]').forEach(x=>x.hidden=!have.has(x.dataset.vrsec));d.querySelector('[data-vrany]').hidden=!have.size;};fitStyle();d.querySelector('#vrDraw').onclick=()=>openExport();
  let tm=0;const later=()=>{clearTimeout(tm);tm=setTimeout(draw,120);};
  // Only the field that was changed: the title shown may be that of the page, and must not replace the one of another homelab unasked.
  for(const[q,k]of[['#vrTitle','title'],['#vrAuthor','author'],['#vrDate','date']])d.querySelector(q).addEventListener('change',e=>{hlSetMeta({[k]:e.target.value.trim()});commit();later();});
  d.querySelector('#vrMore').onclick=()=>{vrSave(o);openHomelabDetails();const dd=document.querySelector('.scrim:last-child .dlg');const back=document.createElement('button');back.className='btn';back.textContent='Back to the visual report';back.onclick=()=>{closeDialog();openVisualReport();};dd&&dd.querySelector('footer')?.prepend(back);};
  d.addEventListener('click',e=>{let b=e.target.closest('[data-vrst]');if(b){o.style=b.dataset.vrst;d.querySelectorAll('[data-vrst]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));fitStyle();vrSave(o);later();return;}
    b=e.target.closest('[data-repscope]');if(b){repScope=b.dataset.repscope;d.querySelectorAll('[data-repscope]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));d.querySelector('[data-repwhat]').textContent=scopeText();d.querySelector('#vrTitle').value=ownTitle();later();return;}
    b=e.target.closest('[data-vrz]');if(b){zoom=b.dataset.vrz;d.querySelectorAll('[data-vrz]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();return;}});
  d.addEventListener('change',e=>{const t=e.target;if(t.dataset.withhidden!=null){later();return;}if(t.dataset.vrs){o.sections[t.dataset.vrs]=t.checked;}else if(t.dataset.vrr){const k=t.dataset.vrr,R=o.redact,set=(q,v)=>{R[q]=v;d.querySelector(`[data-vrr="${q}"]`).checked=v;};R[k]=t.checked;
      // The last number without the ones before it would hide nothing.
      if(k==='lastip'&&R.lastip)set('allip',true);if(k==='allip'&&!R.allip)set('lastip',false);d.querySelector('#vrStays').textContent=shareStays(R);}else if(t.dataset.vrp){const q=doc.pages.find(x=>x.id===t.dataset.vrp);if(q){q.settings=q.settings||{};const want=t.checked;if(want===!!q.settings.flow)delete q.settings.poster;else q.settings.poster=want;commit();}
      picSel.clear();vrPicturePages().forEach(q=>picSel.add(q.id));d.querySelector('.vrpics summary').textContent=`Pages to show as pictures (${picSel.size})`;later();return;}else if(t.id==='vrScale'){o.scale=t.value;}else if(t.id==='vrTheme'){o.theme=t.value;}else if(t.id==='vrFlows'){o.flows=t.checked;}else return;vrSave(o);later();});
  const title=()=>vrLast.model.meta.title||'Homelab';const fname=ext=>slug(title())+'-'+{board:'architecture',poster:'poster',catalogue:'services',ipplan:'ip-plan'}[o.style]+'.'+ext;
  d.querySelector('#vrSvg').onclick=()=>{if(!vrLast||vrLast.empty)return;offer(fname('svg'),new Blob([vrStandalone(vrLast.svg)],{type:'image/svg+xml'}));};
  d.querySelector('#vrPng').onclick=async()=>{if(!vrLast||vrLast.empty)return;try{const c=await vrPNG(vrLast.svg,vrLast.w,vrLast.h,+o.scale);c.toBlob(b=>b&&offer(fname('png'),b),'image/png');}catch(e){toast(e.message);}};
  d.querySelector('#vrPdf').onclick=async()=>{if(!vrLast||vrLast.empty)return;try{const c=await vrPNG(vrLast.svg,vrLast.w,vrLast.h,Math.min(2,+o.scale));const jb=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));const buf=new Uint8Array(await jb.arrayBuffer());
      offer(fname('pdf'),vrPDF(buf,c.width,c.height,title()));}catch(e){toast(e.message);}};
  vrFontsReady().then(draw);return d;}
(function(){const i=MENUS.findIndex(m=>m[0]==='Reports');if(i<0)return;const f=MENUS[i][1];MENUS[i][1]=()=>{const a=f();a.unshift({l:'Visual report (board, poster, services, IP plan)…',a:openVisualReport});return a;};})();
try{KCMDS.push({id:'visualReport',g:'Reports',l:'Visual report',d:[],a:()=>openVisualReport()});KCMD.visualReport=KCMDS[KCMDS.length-1];rebuildKeys();}catch(_){}
const vrCSS=document.createElement('style');vrCSS.textContent=`.dlg.xl{width:min(1500px,calc(100vw - 32px));max-width:none}.vrhint{margin:0;font-size:12px;line-height:1.45}.repbar+.vrwrap{height:min(calc(76vh - 46px),860px)}.vrwrap{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;min-height:0;height:min(76vh,860px)}
.vrleft{overflow:auto;display:flex;flex-direction:column;gap:6px;padding-right:6px}.vrleft>*{flex-shrink:0}.vrleft h4{margin:10px 0 2px;font-size:12.5px}.vrleft .fld input{width:100%}.vrleft .btn.sm{height:28px;font-size:12px;align-self:flex-start}
.vrstyles{display:grid;grid-template-columns:1fr 1fr;gap:6px}.vrstyles button{text-align:left;padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:2px}.vrstyles button b{font-size:12.5px;font-weight:600}.vrstyles button span{font-size:11px;line-height:1.3;color:var(--ink-2)}.vrstyles button[aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.vrright{display:flex;flex-direction:column;min-width:0;min-height:0;border:1px solid var(--line);border-radius:10px;overflow:hidden}.vrbar{display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--line);background:var(--panel-2)}
.vrbar .seg{flex:none}.vrbar .seg button{min-width:52px;padding:0 10px}.vrprev{flex:1;overflow:auto;background:repeating-conic-gradient(var(--panel-2) 0 25%,var(--panel) 0 50%) 0 0/20px 20px}.vrprev svg{display:block}.vrpics{border:1px solid var(--line);border-radius:8px;padding:4px 8px}.vrpics summary{cursor:pointer;font-size:12.5px}
.vrscale{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;white-space:nowrap}@media (max-width:900px){.vrwrap,.repbar+.vrwrap{display:flex;flex-direction:column;gap:14px;height:auto;min-height:auto}.vrleft{overflow:visible;padding-right:0;flex:none}.vrright{order:-1;height:52vh;flex:none}}`;document.head.appendChild(vrCSS);
