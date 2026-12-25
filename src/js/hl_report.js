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
const VR_REDACT=[['domain','Domain names → redacted.com'],['publicip','Public IP addresses'],['allip','All IP addresses (keeps the last number)'],['mac','MAC addresses'],['ssid','Wi-Fi network names'],['owner','Owners and e-mail addresses (your author line stays)']];
// Which sections each style uses (the styles themselves are in hl_board.js).
const VR_STYLE_SECTIONS={board:['edge','hosts','devices','networks','forwards','legend'],poster:VR_SECTIONS.map(s=>s[0]),catalogue:[],ipplan:[]};
// Defaults: architecture board in the midnight palette, whole document, 1.5× export scale, every section, and redaction of the
// domain, public IPs, MAC addresses, SSIDs and owners (all private IPs are kept by default).
const VR_DEFAULT={style:'board',theme:'midnight',flows:true,scope:'all',scale:'1.5',sections:Object.fromEntries(VR_SECTIONS.map(([k])=>[k,true])),redact:{domain:true,publicip:true,allip:false,mac:true,ssid:true,owner:true},pictures:null};
// Saved poster settings (localStorage patchbay.visualReport) merged over the defaults.
function vrSettings(){let s={};try{s=JSON.parse(LS.get('patchbay.visualReport')||'{}')||{};}catch(_){}const o=Object.assign({},VR_DEFAULT,s);o.sections=Object.assign({},VR_DEFAULT.sections,s.sections||{});o.redact=Object.assign({},VR_DEFAULT.redact,s.redact||{});if(!VR_STYLE_SECTIONS[o.style])o.style='board';if(s.theme&&!s.style)o.style='poster';   // saved before styles existed
  if(!VR_THEMES[o.theme]&&o.theme!=='app')o.theme='dark';if(!['all','page'].includes(o.scope))o.scope='all';if(!['1','1.5','2'].includes(String(o.scale)))o.scale='1.5';return o;}
function vrSave(o){try{LS.set('patchbay.visualReport',JSON.stringify(o));}catch(_){}}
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
function vrName(n){const p=n.split('.'),tld=p[p.length-1].toLowerCase();if(VR_PUBLIC.has(p.slice(-2).join('.').toLowerCase()))return n;
  if(VR_PRIV_TLD.has(tld))return p.length>2&&!/^(home|in-addr|ip6)$/i.test(p[p.length-2])?[...p.slice(0,-2),'redacted',tld].join('.'):n;
  if(VR_FILE_EXT.has(tld))return n;
  const k=p.length>2&&tld.length===2&&/^(com?|org|net|gov|edu|ac|gob|gouv|ne|or)$/i.test(p[p.length-2])?3:2;return[...p.slice(0,-k),'redacted.com'].join('.');}
// Build the redaction function for the chosen options: your domain and every other internet name become redacted.com; IPv4
// addresses are masked (public ones only, or all of them keeping the last number) and so are global
// IPv6 addresses; MAC addresses are masked; identifying SSIDs become "Wi-Fi n" consistently (generic
// names such as "Guest" or "IoT" stay); e-mail addresses become name@redacted.
function vrRedactor(m,R){const any=Object.keys(R).some(k=>R[k]);const dom=(m.meta.domain||'').toLowerCase().trim().replace(/^\.+|\.+$/g,'');
  /* no lookbehind anywhere in this file: Safari before 16.4 rejects it, and in a regex literal that stops the whole app loading.
     The character before a match is captured instead and put back. */
  const reDom=dom&&R.domain&&dom!=='redacted.com'?new RegExp('(^|[^\\w-])'+vrReEsc(dom)+'(?![\\w-])','gi'):null;
  /* every SSID on any device or guest, longest first so "Home-5G" wins over "Home" */
  const names=new Map();if(R.ssid){const all=[];for(const d of m.devices){for(const s of d.ssids||[])all.push(s.name);for(const g of d.guests)for(const s of g.ssids||[])all.push(s.name);}
    for(const n of all){const k=String(n||'').trim();if(k.length<2||names.has(k))continue;const generic=VR_GENERIC_SSID.test(k.toLowerCase().replace(/[\s_\-]*(2\.4|5|6)\s*g(hz)?$/,'').replace(/[\s_\-]+/g,''));if(!generic)names.set(k,`Wi-Fi ${names.size+1}`);}}
  const reSsid=names.size?new RegExp('(^|[^\\w-])('+[...names.keys()].sort((a,b)=>b.length-a.length).map(vrReEsc).join('|')+')(?![\\w-])','gi'):null;const lower=new Map([...names].map(([k,v])=>[k.toLowerCase(),v]));
  const v6=(s,a)=>{if(!(s.includes('::')||s.split(':').length===8))return s;if(/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(s))return s;const parts=s.split(':');const first=parseInt(parts[0]||'0',16);
    const global=parts[0]!==''&&first>=0x2000&&first<=0x3fff;if(R.allip)return'x:x::'+(parts[parts.length-1]||'x');if(R.mac&&/^[0-9a-f]{0,2}ff$/i.test(parts[parts.length-3]||'')&&/^fe[0-9a-f]{2}$/i.test(parts[parts.length-2]))return parts[0]+'::x';   /* made from the MAC */return global?'x:x::x':s;};
  const f=s=>{if(typeof s!=='string'||!s||s.startsWith('data:image/'))return s;let t=s;
    // Passwords and keys, always: "password: x", "PSK=x", and the ones inside links.
    if(any)t=t.replace(/\b(pass(?:word|wd|phrase|code)|pwd|psk|secret|token|api[ _-]?key|private[ _-]?key|community(?: string)?|credentials?)(\s*[:=]\s*|\s+is\s+(?=\S*[\d!@#$%&*?]))(?:"[^"\n]{3,200}"|'[^'\n]{3,200}'|[^\s"',;]{3,})/gi,(m0,k,sep)=>k+sep+'hidden').replace(/(\b[a-z][a-z0-9+.-]{1,12}:\/\/)[^\s/@]{1,200}@/gi,'$1');
    if(R.owner)t=t.replace(/[\w.+-]{1,64}@[\w-]{1,63}(\.[\w-]{1,63})*/g,'name@redacted');
    if(reDom)t=t.replace(reDom,(m0,pre)=>pre+'redacted.com');if(R.domain)t=t.replace(VR_NAME,(m0,pre,n)=>pre+vrName(n));
    if(R.mac)t=t.replace(/\b[0-9a-f]{12}\b/gi,x=>/[a-f]/i.test(x)&&/\d/.test(x)?'xxxxxxxxxxxx':x).replace(/\b[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}\b/gi,'xx:xx:xx:xx:xx:xx').replace(/\b[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}\b/gi,'xxxx.xxxx.xxxx');
    if(R.allip||R.publicip){t=t.replace(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g,(ip,a,b,c,d)=>{if(R.allip)return`x.x.x.${d}`;return VR_PRIV(ip)?ip:'x.x.x.x';});
      /* host names that spell out the address: ip-203-0-113-7 */
      t=t.replace(/(^|[^\d-]|[a-z]\d?-)(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,3})(?![\d-])/g,(m0,pre,a,b,c,d)=>[a,b,c,d].some(x=>+x>255)||!R.allip&&VR_PRIV([a,b,c,d].join('.'))?m0:pre+'x-x-x-'+(R.allip?d:'x'));
      t=t.replace(/(^|[^\w:.])([0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})(?![\w:])/gi,(m0,pre,x)=>pre+v6(x));}
    if(reSsid)t=t.replace(reSsid,(m0,pre,x)=>pre+(lower.get(x.toLowerCase())||x));
    return t;};
  return{f,on:Object.keys(R).filter(k=>R[k]),ssids:names.size};}
// Apply redaction to a copy of the whole model (every string except ids, colours and enum fields),
// before anything is drawn, so nothing unredacted can reach the poster.
function vrRedact(m,R){const X=vrRedactor(m,R),sets=setIcons();const seen=new WeakMap();const keep=new Set(['icon','key','hostKey','pageId','nodeId','color','id','role','gkind','expose','medium','speed','mode']);
  const walk=(v,k)=>{if(typeof v==='string')return keep.has(k)?v:X.f(v);if(Array.isArray(v))return v.map(x=>walk(x,k));if(v&&typeof v==='object'){if(seen.has(v))return seen.get(v);const o={};seen.set(v,o);for(const[kk,vv]of Object.entries(v))o[kk]=kk==='icon'&&X.on.length&&vv&&picHidden(vv.src,sets)?Object.assign({},vv,{src:''}):kk==='icon'||kk==='key'||kk==='hostKey'||kk==='pageId'||kk==='nodeId'?vv:walk(vv,kk);return o;}return v;};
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
  function stripInfo(r){if(r.ports){return r.ports.list.map(q=>({id:q.id,top:q.sfp?(q.label||q.name):String(q.num),label:q.to.join(', ')||(q.label&&!q.sfp&&q.label!==String(q.num)?q.label:''),untagged:q.untagged,tagged:q.tagged,sfp:q.sfp,used:q.to.length>0,speed:q.speed}));}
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
  if(picIds.length){const pics=picIds.map(id=>doc.pages.find(p=>p.id===id)).filter(Boolean);const pw=pics.length>1?(W-2*M-30)/2:Math.min(W-2*M,1400);let x=M,y=ry,rowH=0;
    pics.forEach((p,i)=>{let s=vrPageSVG(p,opt.theme,m._redact);s=s.replace(/\bid="([^"]+)"/g,`id="vrp${i}-$1"`).replace(/url\(#([^)]+)\)/g,`url(#vrp${i}-$1)`).replace(/href="#([^"]+)"/g,`href="#vrp${i}-$1"`);const vb=(s.match(/viewBox="([^"]+)"/)||[])[1];const ww=+((s.match(/width="(\d+)"/)||[])[1]||1),hh=+((s.match(/height="(\d+)"/)||[])[1]||1);
      const inner=s.replace(/^<svg[^>]*>/,'').replace(/<\/svg>\s*$/,'');const sc=Math.min((pw-28)/ww,700/hh,1.4);const h=hh*sc+64;if(x+pw>W-M+1){x=M;y+=rowH+24;rowH=0;}bx('picture',x,y,pw,h,p.name);
      C.push(card(x,y,pw,h,p.name)+`<svg x="${vrN(x+14)}" y="${vrN(y+50)}" width="${vrN(ww*sc)}" height="${vrN(hh*sc)}" viewBox="${vb}">${inner}</svg>`);x+=pw+30;rowH=Math.max(rowH,h);});ry=y+rowH+40;}
  /* header and footer */
  const H=Math.ceil(Math.max(ry,colL.y,colR.y,afterRow+40)+60);
  const title=m.meta.title||'My Homelab';const sumBits=[`${devs.length} device${devs.length===1?'':'s'}`,m.vlans.length?`${m.vlans.length} VLAN${m.vlans.length===1?'':'s'}`:'',(()=>{const g=devs.reduce((a,d)=>a+d.guests.length,0);return g?`${g} VM${g===1?'':'s'} and containers`:'';})(),m.forwards.length?`${m.forwards.length} port forward${m.forwards.length===1?'':'s'}`:''].filter(Boolean);
  const head=vrT(M,92,vrFit(title,W-2*M-420,46,600),{size:46,weight:600,color:th.text})+vrT(M,124,sumBits.join(' · '),{size:15,color:th.muted})+(m.meta.author?vrT(W-M,84,vrFit(m.meta.author,400,22,600),{size:22,weight:600,color:th.accent,anchor:'end'}):'')+(m.meta.date?vrT(W-M,112,m.meta.date,{size:15,color:th.muted,anchor:'end'}):'');
  const red=m._redact.on;const foot=vrT(M,H-24,`Made with VisionChart · ${todayISO()}`,{size:12,color:th.faint})+vrT(W-M,H-24,red.length?'Redacted: '+red.map(k=>({domain:'domain',publicip:'public IPs',allip:'IP addresses',mac:'MACs',ssid:'Wi-Fi names',owner:'owners'}[k])).join(', '):'Not redacted: check before you share it',{size:12,color:red.length?th.faint:th.accent,anchor:'end'});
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
function openVisualReport(){freshHidden();const o=vrSettings();const meta=hlMeta();
  const pages=doc.pages.map(p=>[p.id,p.name]);const picSel=new Set(vrPicturePages().map(p=>p.id));
  const d=openDialog('Visual report',`<div class="vrwrap"><div class="vrleft">
      <div class="fld"><span>Title</span><input type="text" id="vrTitle" value="${esc(meta.title||doc.title||'My Homelab')}"></div>
      <div class="row2"><div class="fld"><span>Author</span><input type="text" id="vrAuthor" value="${esc(meta.author||'')}" placeholder="u/yourname"></div><div class="fld"><span>Date</span><input type="text" id="vrDate" value="${esc(meta.date||'')}" placeholder="${esc(new Date().toLocaleDateString(undefined,{month:'long',year:'numeric'}))}"></div></div>
      <button class="btn sm" id="vrMore">More details (domain, internet, port forwards)…</button>
      <h4>Style</h4><div class="vrstyles" role="group" aria-label="Style">${VR_STYLES.map(([k,l,t])=>`<button data-vrst="${k}" aria-pressed="${o.style===k}"><b>${l}</b><span>${t}</span></button>`).join('')}</div>
      <label class="fld"><span>Colours</span><select id="vrTheme">${[['midnight','Midnight'],['dark','Dark'],['blueprint','Blueprint'],['light','Light (print)'],['app','Current editor theme']].map(([k,l])=>`<option value="${k}"${o.theme===k?' selected':''}>${l}</option>`).join('')}</select></label>
      <h4>Include</h4><div class="seg" role="group" aria-label="Pages">${[['all','All pages'],['page','This page']].map(([k,l])=>`<button data-vrsc="${k}" aria-pressed="${o.scope===k}">${l}</button>`).join('')}</div>
      ${VR_SECTIONS.map(([k,l])=>`<label class="chk" data-vrsec="${k}"><input type="checkbox" data-vrs="${k}"${o.sections[k]?' checked':''}> ${l}</label>`).join('')}
      <label class="chk" data-vrsec="flows"><input type="checkbox" id="vrFlows"${o.flows!==false?' checked':''}> Links and flows</label>
      <details class="vrpics" data-vrsec="pictures"><summary>Pages to show as pictures (${picSel.size})</summary>${pages.map(([id,n])=>`<label class="chk"><input type="checkbox" data-vrp="${id}"${picSel.has(id)?' checked':''}> ${esc(n)}</label>`).join('')}</details>
      <h4>Hide before sharing</h4>${VR_REDACT.map(([k,l])=>`<label class="chk"><input type="checkbox" data-vrr="${k}"${o.redact[k]?' checked':''}> ${l}</label>`).join('')}${hiddenField()}
    </div><div class="vrright"><div class="vrbar"><span id="vrInfo" style="color:var(--ink);font-size:12px"></span><span style="flex:1"></span><div class="seg" role="group" aria-label="Zoom"><button data-vrz="fit" aria-pressed="true">Fit</button><button data-vrz="1" aria-pressed="false">100%</button></div></div><div class="vrprev" id="vrPrev" role="img" aria-label="Visual report preview"></div></div></div>`,
    `<label class="vrscale">PNG size <select id="vrScale" aria-label="PNG size">${[['1','1×'],['1.5','1.5×'],['2','2×']].map(([v,l])=>`<option value="${v}"${String(o.scale)===v?' selected':''}>${l}</option>`).join('')}</select></label><span style="flex:1"></span>
     <button class="btn" id="vrSvg">SVG</button><button class="btn" id="vrPng">PNG</button><button class="btn primary" id="vrPdf">PDF</button><button class="btn" data-x>Close</button>`,'xl');
  let zoom='fit';const prev=d.querySelector('#vrPrev');
  const opts=()=>({style:o.style,theme:o.theme,flows:o.flows,scope:o.scope,sections:o.sections,redact:o.redact});
  const draw=()=>{const t0=performance.now();let r;try{r=vrBuild(opts());}catch(e){console.error(e);prev.innerHTML=`<p class="hly-err" role="alert">The poster could not be drawn: ${esc(e.message)}</p>`;return;}vrLast=r;
    if(r.empty){prev.innerHTML=`<p class="muted" style="padding:24px">Nothing to put on a poster yet. Add devices to a page, or use File → Import homelab YAML.</p>`;d.querySelector('#vrInfo').textContent='';return;}
    prev.innerHTML=r.svg;const sv=prev.querySelector('svg');sv.setAttribute('aria-hidden','true');if(zoom==='fit'){sv.style.width='100%';sv.style.height='auto';}else{sv.style.width=r.w+'px';sv.style.height=r.h+'px';}
    d.querySelector('#vrInfo').textContent=`${r.w} × ${r.h} · ${r.model.devices.length} devices · ${Math.round(performance.now()-t0)} ms`;};
  // Options that do nothing in the chosen style are hidden.
  const fitStyle=()=>{const have=new Set(VR_STYLE_SECTIONS[o.style]);if(o.style==='board')have.add('flows');d.querySelectorAll('[data-vrsec]').forEach(x=>x.hidden=!have.has(x.dataset.vrsec));};fitStyle();
  let tm=0;const later=()=>{clearTimeout(tm);tm=setTimeout(draw,120);};
  const saveMeta=()=>{hlSetMeta({title:d.querySelector('#vrTitle').value.trim(),author:d.querySelector('#vrAuthor').value.trim(),date:d.querySelector('#vrDate').value.trim()});commit();later();};
  d.querySelectorAll('#vrTitle,#vrAuthor,#vrDate').forEach(i=>i.addEventListener('change',saveMeta));
  d.querySelector('#vrMore').onclick=()=>{vrSave(o);openHomelabDetails();const dd=document.querySelector('.scrim:last-child .dlg');const back=document.createElement('button');back.className='btn';back.textContent='Back to the visual report';back.onclick=()=>{closeDialog();openVisualReport();};dd&&dd.querySelector('footer')?.prepend(back);};
  d.addEventListener('click',e=>{let b=e.target.closest('[data-vrst]');if(b){o.style=b.dataset.vrst;d.querySelectorAll('[data-vrst]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));fitStyle();vrSave(o);later();return;}
    b=e.target.closest('[data-vrsc]');if(b){o.scope=b.dataset.vrsc;d.querySelectorAll('[data-vrsc]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));vrSave(o);later();return;}
    b=e.target.closest('[data-vrz]');if(b){zoom=b.dataset.vrz;d.querySelectorAll('[data-vrz]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw();return;}});
  d.addEventListener('change',e=>{const t=e.target;if(t.dataset.withhidden!=null){later();return;}if(t.dataset.vrs){o.sections[t.dataset.vrs]=t.checked;}else if(t.dataset.vrr){o.redact[t.dataset.vrr]=t.checked;}else if(t.dataset.vrp){const q=doc.pages.find(x=>x.id===t.dataset.vrp);if(q){q.settings=q.settings||{};const want=t.checked;if(want===!!q.settings.flow)delete q.settings.poster;else q.settings.poster=want;commit();}
      picSel.clear();vrPicturePages().forEach(q=>picSel.add(q.id));d.querySelector('.vrpics summary').textContent=`Pages to show as pictures (${picSel.size})`;later();return;}else if(t.id==='vrScale'){o.scale=t.value;}else if(t.id==='vrTheme'){o.theme=t.value;}else if(t.id==='vrFlows'){o.flows=t.checked;}else return;vrSave(o);later();});
  const title=()=>vrLast.model._redact.f(hlMeta().title||doc.title||'Homelab');const fname=ext=>slug(title())+'-'+{board:'architecture',poster:'poster',catalogue:'services',ipplan:'ip-plan'}[o.style]+'.'+ext;
  d.querySelector('#vrSvg').onclick=()=>{if(!vrLast||vrLast.empty)return;offer(fname('svg'),new Blob([vrStandalone(vrLast.svg)],{type:'image/svg+xml'}));};
  d.querySelector('#vrPng').onclick=async()=>{if(!vrLast||vrLast.empty)return;try{const c=await vrPNG(vrLast.svg,vrLast.w,vrLast.h,+o.scale);c.toBlob(b=>b&&offer(fname('png'),b),'image/png');}catch(e){toast(e.message);}};
  d.querySelector('#vrPdf').onclick=async()=>{if(!vrLast||vrLast.empty)return;try{const c=await vrPNG(vrLast.svg,vrLast.w,vrLast.h,Math.min(2,+o.scale));const jb=await new Promise(r=>c.toBlob(r,'image/jpeg',.92));const buf=new Uint8Array(await jb.arrayBuffer());
      offer(fname('pdf'),vrPDF(buf,c.width,c.height,title()));}catch(e){toast(e.message);}};
  vrFontsReady().then(draw);return d;}
(function(){const i=MENUS.findIndex(m=>m[0]==='Reports');if(i<0)return;const f=MENUS[i][1];MENUS[i][1]=()=>{const a=f();a.unshift({l:'Visual report (board, poster, services, IP plan)…',a:openVisualReport});return a;};})();
try{KCMDS.push({id:'visualReport',g:'Reports',l:'Visual report',d:[],a:()=>openVisualReport()});KCMD.visualReport=KCMDS[KCMDS.length-1];rebuildKeys();}catch(_){}
const vrCSS=document.createElement('style');vrCSS.textContent=`.dlg.xl{width:min(1500px,calc(100vw - 32px));max-width:none}.vrwrap{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;min-height:0;height:min(76vh,860px)}
.vrleft{overflow:auto;display:flex;flex-direction:column;gap:6px;padding-right:6px}.vrleft>*{flex-shrink:0}.vrleft h4{margin:10px 0 2px;font-size:12.5px}.vrleft .fld input{width:100%}.vrleft .btn.sm{height:28px;font-size:12px;align-self:flex-start}
.vrstyles{display:grid;grid-template-columns:1fr 1fr;gap:6px}.vrstyles button{text-align:left;padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:2px}.vrstyles button b{font-size:12.5px;font-weight:600}.vrstyles button span{font-size:11px;line-height:1.3;color:var(--ink-2)}.vrstyles button[aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.vrright{display:flex;flex-direction:column;min-width:0;min-height:0;border:1px solid var(--line);border-radius:10px;overflow:hidden}.vrbar{display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid var(--line);background:var(--panel-2)}
.vrbar .seg{flex:none}.vrbar .seg button{min-width:52px;padding:0 10px}.vrprev{flex:1;overflow:auto;background:repeating-conic-gradient(var(--panel-2) 0 25%,var(--panel) 0 50%) 0 0/20px 20px}.vrprev svg{display:block}.vrpics{border:1px solid var(--line);border-radius:8px;padding:4px 8px}.vrpics summary{cursor:pointer;font-size:12.5px}
.vrscale{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;white-space:nowrap}@media (max-width:900px){.vrwrap{display:flex;flex-direction:column;gap:14px;height:auto;min-height:auto}.vrleft{overflow:visible;padding-right:0;flex:none}.vrright{order:-1;height:52vh;flex:none}}`;document.head.appendChild(vrCSS);
