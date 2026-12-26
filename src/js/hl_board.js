/*
 * hl_board.js: visual report styles: architecture board, service catalogue and IP plan
 *
 * Reports > Visual report offers four styles over the same model (hlExtract, hl_model.js) and the same
 * redaction (vrRedact, hl_report.js):
 *
 *   board      nested cards: the edge of the network on top, hosts with their VMs and containers and
 *              the apps inside them, storage with a gauge per disk, other devices, coloured flows
 *   poster     the cable-level poster in hl_report.js: ports, VLANs, cables, hardware
 *   catalogue  every service with its host, address, port and exposure, grouped by category
 *   ipplan     one card per subnet: an address map for each /24 and the list of who uses what
 *
 * Each style is a function (model, theme, options) -> { svg, w, h }. Text is measured with the
 * poster's helpers (vrW, vrFit…), every string is escaped by vrT, and every colour is a plain hex, so
 * the SVG, PNG and PDF exports work for all styles without extra code.
 */
/* ============================== REPORT STYLES ============================== */
const VR_STYLES=[['board','Architecture board','Hosts, VMs, apps, storage and flows on one page'],['poster','Cabling poster','Ports, VLANs, cables and hardware'],['catalogue','Service catalogue','What runs where, on which port, and who can reach it'],['ipplan','IP plan','Address maps and address lists per subnet']];
// Two more palettes next to dark and light (hl_report.js). ok / warn / crit are the state colours.
Object.assign(VR_THEMES.dark,{ok:'#2ea97d',warn:'#f0a020',crit:'#f85149',accent2:'#a78bfa',head:'#16202c',power:'#f2cc60'});
Object.assign(VR_THEMES.light,{ok:'#1a7f52',warn:'#b26a00',crit:'#cf222e',accent2:'#6d3fd1',head:'#eaeef2',power:'#9a6700'});
VR_THEMES.midnight=Object.assign({},VR_THEMES.dark,{name:'Midnight',bg:'#0a1220',grid:'#101b2e',panel:'#0e192b',chip:'#0b1524',head:'#152238',border:'#25344f',text:'#f1f5fb',muted:'#9fb0c9',faint:'#6f819d',link:'#4cb8f5',accent:'#4cb8f5',accent2:'#a78bfa',ok:'#17b987',warn:'#f59e0b',crit:'#fb6f84',core:'#0a1220',trunkBorder:'#3b4d6d'});
VR_THEMES.blueprint=Object.assign({},VR_THEMES.dark,{name:'Blueprint',bg:'#0f3057',grid:'#1b4270',panel:'#123a68',chip:'#0f3460',head:'#174679',border:'#4f7fb3',text:'#f4f9ff',muted:'#b9d3ee',faint:'#8fb2d6',link:'#8fd3ff',accent:'#ffd166',accent2:'#cdb7ff',ok:'#5fe3b0',warn:'#ffd166',crit:'#ff9a9a',core:'#0f3057',trunkBorder:'#6d9ac9'});
// App categories: colour per well-known category, and a guess from the name when none is recorded.
const VB_CAT={media:'#38bdf8',network:'#a78bfa',vpn:'#a78bfa',security:'#fb7185',alerts:'#fb7185',ai:'#fbbf24',data:'#60a5fa',web:'#60a5fa',app:'#60a5fa',home:'#4ade80',monitoring:'#2dd4bf',backup:'#34d399',storage:'#34d399',infra:'#94a3b8',other:'#94a3b8'};
const VB_GUESS=[[/plex|jellyfin|emby|sonarr|radarr|bazarr|lidarr|readarr|overseerr|jellyseerr|tautulli|navidrome|audiobook|tdarr|unpackerr|immich|photoprism/,'media'],[/ollama|open-?webui|whisper|comfy|stable|llm|localai/,'ai'],[/postgres|mysql|maria|redis|valkey|mongo|influx|sqlite|elastic|opensearch|minio|-db$|_db$|\bdb\b/,'data'],
  [/grafana|prometheus|uptime|beszel|netdata|zabbix|checkmk|glances|scrutiny|loki|splunk|graylog|alertmanager/,'monitoring'],[/gluetun|wireguard|tailscale|headscale|openvpn|unbound|pi-?hole|adguard|dns|dhcp|proxy|traefik|nginx|caddy|haproxy|cloudflared|prowlarr|qbit|transmission/,'network'],
  [/authelia|authentik|keycloak|vaultwarden|crowdsec|fail2ban|wazuh|suricata/,'security'],[/home.?assistant|zigbee|mqtt|mosquitto|matter|frigate|esphome|node-?red|zwave/,'home'],[/backup|borg|restic|duplicati|kopia|snapraid|rclone|velero/,'backup'],[/ntfy|gotify|apprise/,'alerts']];
function vbCat(a){const c=String(a.cat||'').trim().toLowerCase();if(c)return c;const n=String(a.name||'').toLowerCase();for(const[re,k]of VB_GUESS)if(re.test(n))return k;return'app';}
function vbCatColor(c,th){let h=VB_CAT[c];if(!h){let k=0;for(const ch of c)k=(k*31+ch.charCodeAt(0))>>>0;h=CB_PAL[k%CB_PAL.length];}return vrEnsure(h,[th.panel,th.chip],th.dark?'#ffffff':'#000000',3);}
const vbCatName=c=>({ai:'AI',vpn:'VPN',app:'Apps',db:'DB'}[c]||c.charAt(0).toUpperCase()+c.slice(1));
// A device without a recorded state gets a neutral dot: the board must not claim something is running.
const vbStatusColor=(s,th)=>({up:th.ok,warn:th.warn,down:th.crit,stopped:th.faint,ondemand:th.faint}[s]||th.faint);
const vbOff=s=>s==='stopped'||s==='ondemand';
const vbDot=(x,y,r,c)=>`<circle cx="${vrN(x)}" cy="${vrN(y)}" r="${r}" fill="${c}"/>`;
// Pill with centred text; returns { s, w }.
function vbPill(x,y,t,o){const sz=o.size||11,w=o.w||vrW(t,sz,o.weight||600,o.mono)+18;return{w,s:vrR(x,y,w,o.h||20,{rx:5,fill:o.fill||'none',stroke:o.stroke||'none',sw:1})+vrT(x+w/2,y+(o.h||20)/2+sz*.36,t,{size:sz,weight:o.weight||600,mono:o.mono,color:o.color,anchor:'middle'})};}
// Percent bar.
const vbBar=(x,y,w,pct,c,th,h=8)=>vrR(x,y,w,h,{rx:h/2,fill:vrMix(th.panel,th.dark?'#ffffff':'#000000',.12)})+(pct>0?vrR(x,y,Math.max(h,w*Math.min(100,pct)/100),h,{rx:h/2,fill:c}):'');
const vbGauge=(pct,th,role)=>pct>=85?th.warn:/parity|cache|spare/i.test(role||'')?th.accent2:th.ok;
// One app row: dot, name, port or remark at the right end. Stopped entries are grey and italic.
function vbApp(a,x,y,w,th){const off=vbOff(a.state),c=off?th.faint:a.state==='down'?th.crit:vbCatColor(vbCat(a),th);const rt=[a.port&&(/^\d+$/.test(a.port)?':'+a.port:a.port),!a.port&&(a.note||a.host),off&&(a.state==='ondemand'?'on demand':'stopped')].filter(Boolean).join(' · ');
  const nw=Math.min(vrW(a.name,12.5,500),w*.62),r=vrFit(rt,w-nw-30,11,400,true);const it=s=>off?s.replace('<text ','<text font-style="italic" '):s;
  return vbDot(x+4,y-4,3.3,c)+it(vrT(x+14,y,vrFit(a.name,w*.62,12.5,500),{size:12.5,weight:500,color:off?th.faint:th.text}))+it(vrT(x+w,y,r,{size:11,mono:true,color:off?th.faint:th.muted,anchor:'end'}));}
// Guest card (VM, container): header with state, name, kind and id, address and size, then its apps.
const VB_ROW=21;
function vbGuestSize(g,w){const apps=g.services.concat(g.apps),cols=apps.length>9&&w>=400?2:1;const notes=!apps.length&&g.notes?vrWrap(g.notes,w-28,11.5,400,false,2):[];return{apps,cols,notes,h:56+(apps.length?Math.ceil(apps.length/cols)*VB_ROW+14:notes.length*16+(notes.length?14:4))+g.pools.length*34};}
function vbGuest(g,x,y,w,h,th){const M=vbGuestSize(g,w),off=vbOff(g.status),kind=[g.gkind||(g.role==='vm'?'VM':'CT'),g.gid].filter(Boolean).join(' ');let o=vrR(x,y,w,h,{rx:8,fill:th.chip,stroke:th.border,sw:1.3,dash:off?'6 5':''});
  o+=`<path d="M${x+1} ${y+48}V${y+9}Q${x+1} ${y+1} ${x+9} ${y+1}H${x+w-9}Q${x+w-1} ${y+1} ${x+w-1} ${y+9}V${y+48}Z" fill="${th.head}"${off?' opacity=".55"':''}/><path d="M${x} ${y+48}H${x+w}" stroke="${th.border}"/>`;
  const pw=vrW(kind,10.5,600)+16;o+=vbPill(x+w-pw-9,y+7,kind,{size:10.5,w:pw,h:18,fill:vrMix(th.head,th.text,.09),color:th.muted}).s;
  if(g.expose==='public'){const p=vbPill(x+w-pw-9-50,y+7,'public',{size:9.5,w:44,h:18,stroke:th.link,color:th.link});o+=p.s;}
  o+=vbDot(x+15,y+17,4.6,g.status?vbStatusColor(g.status,th):th.faint)+vrT(x+27,y+22,vrFit(g.name,w-pw-(g.expose==='public'?108:52),14.5,600),{size:14.5,weight:600,color:off?th.muted:th.text});
  o+=vrT(x+14,y+40,vrFit(g.ip||(off?'':'no address'),w*.55,12,400,true),{size:12,mono:true,color:g.ip?th.link:th.faint})+vrT(x+w-12,y+40,vrFit([g.res,g.vlan&&'VLAN '+g.vlan].filter(Boolean).join(' · '),w*.42,11.5),{size:11.5,color:th.muted,anchor:'end'});
  const per=Math.ceil(M.apps.length/M.cols),cw=(w-28-(M.cols-1)*22)/M.cols;M.apps.forEach((a,i)=>{o+=vbApp(a,x+14+Math.floor(i/per)*(cw+22),y+69+(i%per)*VB_ROW,cw,th);});M.notes.forEach((t,i)=>o+=vrT(x+14,y+68+i*16,t,{size:11.5,color:th.muted}));
  let py=y+h-g.pools.length*34;for(const p of g.pools){const pct=parseFloat(p.pct)||0;o+=vrT(x+14,py+10,vrFit(`${p.name}${p.layout?' · '+p.layout:''}`,w*.6,11.5,500),{size:11.5,weight:500,color:th.text})+vrT(x+w-14,py+10,p.pct?p.pct+'%':'',{size:11,mono:true,color:th.muted,anchor:'end'})+vbBar(x+14,py+16,w-28,pct,vbGauge(pct,th),th,6);py+=34;}
  return o;}
// Small device card.
function vbMini(r,x,y,w,h,th){const pics=[r.os,r.model,r.type&&!r.model&&!r.os&&r.type!=='Other device'?r.type:'',r.notes].filter(Boolean).join(' · ');let o=vrR(x,y,w,h,{rx:8,fill:th.chip,stroke:th.border,sw:1.2,dash:vbOff(r.status)?'6 5':''});
  if(r.count){const[a,b]=r.count.split('/');o+=vrT(x+13,y+22,vrFit(r.name,w-24,12.5,600),{size:12.5,weight:600,color:th.text})+vrT(x+13,y+50,a,{size:22,weight:600,color:th.ok})+(b?vrT(x+15+vrW(a,22,600),y+50,'/'+b,{size:13.5,weight:600,color:th.muted}):'')+vrT(x+13,y+70,vrFit(r.ip,w-24,11.5,400,true),{size:11.5,mono:true,color:th.link});vrWrap(r.notes,w-24,10.5,400,false,1).forEach((t,i)=>o+=vrT(x+13,y+87+i*14,t,{size:10.5,color:th.muted}));return o;}
  o+=vbDot(x+15,y+19,4.3,r.status?vbStatusColor(r.status,th):th.faint)+vrT(x+26,y+23.5,vrFit(r.name,w-38,13.5,600),{size:13.5,weight:600,color:th.text})+vrT(x+13,y+43,vrFit(r.ip||r.host||r.type,w-24,11.5,400,true),{size:11.5,mono:true,color:r.ip?th.link:th.muted});
  vrWrap(pics,w-24,11,400,false,2).forEach((t,i)=>o+=vrT(x+13,y+61+i*14,t,{size:11,color:th.muted}));return o;}
// Legend entries shared by the styles.
const vbLine=(x,y,c,dash,w=2.4)=>`<path d="M${x} ${y}h38" stroke="${c}" stroke-width="${w}"${dash?` stroke-dasharray="${dash}"`:''} fill="none"/>`;

/* ---------- architecture board ---------- */
const VB_EDGE=new Set(['router','firewall','switch','ap','patch']),VB_REMOTE=new Set(['vpn','cloud','user']);
const vbHasBody=d=>d.guests.length>0||d.apps.length+d.services.length>=4;
const vbStorage=d=>d.pools.length>0&&(d.role==='nas'||!d.guests.length);
function vbBoard(m,th,opt){
  const W=2000,M=42,IW=W-2*M,G=20,devs=m.devices,S=opt.sections||{};const show=k=>S[k]!==false;
  const back=[],mid=[],front=[],box=new Map(),rows=[];   // box: device -> its panel; rows: [{y1,y2,panels}]
  const frame=(x,y,w,h,c)=>back.push(vrR(x,y,w,h,{rx:12,fill:th.panel,stroke:c||th.border,sw:1.8}));
  const vlanC=v=>{const t=m.vlans.find(q=>q.id===String(v||'').split(/[\s,;]/)[0]);return t?vrHex(t.color,th.muted):'';};
  // Who goes where.
  const wan=devs.filter(d=>d.role==='internet'||d.role==='isp'),edge=devs.filter(d=>VB_EDGE.has(d.role)&&!vbHasBody(d)||['router','firewall'].includes(d.role)),remote=devs.filter(d=>VB_REMOTE.has(d.role)&&!edge.includes(d)&&!vbHasBody(d));
  const taken=new Set([...wan,...edge,...remote]);const hosts=devs.filter(d=>!taken.has(d)&&vbHasBody(d)&&!(vbStorage(d)&&!d.guests.length)).sort((a,b)=>b.guests.length-a.guests.length);hosts.forEach(d=>taken.add(d));
  const stores=devs.filter(d=>!taken.has(d)&&vbStorage(d));stores.forEach(d=>taken.add(d));const rest=devs.filter(d=>!taken.has(d));
  let y=100;
  /* row 1: internet and ISP | routers, firewalls, switches, access points | remote access */
  if(show('edge')&&(wan.length||edge.length||remote.length)){
    const parts=[];const main=edge.find(d=>d.role==='firewall')||edge.find(d=>d.role==='router')||edge[0],subs=edge.filter(d=>d!==main);
    const wW=wan.length?330:0,rW=remote.length?Math.min(660,Math.max(250,remote.length*215+30)):0,gaps=(wan.length?62:0)+(remote.length?62:0),eW=edge.length?IW-wW-rW-gaps:0;
    const sc=Math.max(1,Math.min(subs.length,Math.floor((eW-30)/215))),subRows=Math.ceil(subs.length/sc);const svc=main?main.services.concat(main.apps):[];const svcRows=svc.length?Math.ceil(svc.length/Math.max(1,Math.floor((eW-40)/200))):0;
    const isp=wan.find(d=>d.role==='isp'),net=wan.find(d=>d.role==='internet');const rc=remote.length?Math.max(1,Math.min(remote.length,Math.floor((rW-14)/200))):1,rRows=Math.ceil(remote.length/rc);
    const moreWan=wan.filter(d=>d!==isp&&d!==net);const h=Math.max(126+moreWan.length*22,edge.length?52+subRows*66+svcRows*24+(subs.length?0:20):0,remote.length?52+rRows*78:0);let x=M;
    if(wan.length){frame(x,y,wW,h);wan.forEach(d=>box.set(d,{x,y,w:wW,h}));const nm=isp?isp.name:net.name;front.push(vrT(x+18,y+30,vrFit(isp&&net?`${net.name} / ${nm}`:nm,wW-34,16,600),{size:16,weight:600,color:th.text}));let ty=y+50;
      const ln=(t,o)=>{if(t){front.push(vrT(x+18,ty,vrFit(t,wW-34,o.size,400,o.mono),o));ty+=19;}};ln([isp&&isp.model,isp&&isp.ip].filter(Boolean).join(' · '),{size:12.5,mono:true,color:th.link});ln([isp&&isp.notes,m.meta.inet,net&&net.notes].filter(Boolean).filter((t,i,a)=>a.indexOf(t)===i).join(' · '),{size:12,color:th.muted});
      for(const d of moreWan)ln([d.name,d.ip].filter(Boolean).join(' · '),{size:12.5,mono:true,color:th.text});
      let px=x+18;for(const t of[m.meta.down&&'↓ '+m.meta.down,m.meta.up&&'↑ '+m.meta.up].filter(Boolean)){const p=vbPill(px,y+h-36,t,{size:11,h:22,fill:th.head,color:th.accent2});front.push(p.s);px+=p.w+8;}x+=wW+62;}
    if(edge.length){frame(x,y,eW,h,th.link);edge.forEach(d=>box.set(d,{x,y,w:eW,h}));const tW=vrW(main.name,17,600);front.push(vbDot(x+20,y+25,5,vbStatusColor(main.status,th))+vrT(x+34,y+31,vrFit(main.name,eW*.4,17,600),{size:17,weight:600,color:th.text})+vrT(x+34+Math.min(tW,eW*.4)+18,y+31,main.ip,{size:13,mono:true,color:th.link})+vrT(x+eW-18,y+30,vrFit([main.model,main.os,main.uptime].filter(Boolean).join(' · '),eW*.42,12),{size:12,color:th.muted,anchor:'end'}));
      const cw=(eW-32-(sc-1)*14)/sc;subs.forEach((d,i)=>{const cx=x+16+(i%sc)*(cw+14),cy=y+48+Math.floor(i/sc)*66;front.push(vrR(cx,cy,cw,54,{rx:8,fill:th.chip,stroke:th.border,sw:1.2})+vbDot(cx+15,cy+20,4.3,vbStatusColor(d.status,th))+vrT(cx+26,cy+24,vrFit(d.name,cw-40,13,600),{size:13,weight:600,color:th.text})+vrT(cx+26,cy+42,vrFit([d.ip,d.ip?'':d.type,d.ssids.map(s=>s.name).join(', ')||d.mac||d.model].filter(Boolean).join(' · '),cw-38,11,400,true),{size:11,mono:true,color:th.muted}));});
      const pc=Math.max(1,Math.floor((eW-40)/200));svc.forEach((a,i)=>front.push(vbApp(a,x+20+(i%pc)*((eW-40)/pc),y+h-svcRows*24+(Math.floor(i/pc))*24+8,(eW-40)/pc-26,th)));x+=eW+62;}
    if(remote.length){frame(x,y,rW,h,th.accent2);remote.forEach(d=>box.set(d,{x,y,w:rW,h}));front.push(vrT(x+18,y+30,remote.some(d=>d.role!=='cloud')?'Remote access and cloud':'Cloud services',{size:15.5,weight:600,color:th.text}));const cw=(rW-28-(rc-1)*10)/rc;
      remote.forEach((d,i)=>{const cx=x+14+(i%rc)*(cw+10),cy=y+44+Math.floor(i/rc)*78;front.push(vrR(cx,cy,cw,68,{rx:8,fill:th.chip,stroke:th.border,sw:1.2})+vrT(cx+12,cy+21,vrFit(d.name,cw-22,12.5,600),{size:12.5,weight:600,color:th.accent2})+vrT(cx+12,cy+39,vrFit(d.ip||d.host||d.model||d.type,cw-22,11.5,400,true),{size:11.5,mono:true,color:th.text})+vrT(cx+12,cy+56,vrFit(d.notes,cw-22,10.5),{size:10.5,color:th.muted}));});}
    rows.push({y1:y,y2:y+h});y+=h+62;}
  /* labelled flows between two hosts need room for the label in the gutter between them */
  const homeOf=new Map();for(const d of devs){homeOf.set(d.name.toLowerCase(),d);d.guests.forEach(g=>homeOf.set(g.name.toLowerCase(),d));}
  const crossing=opt.flows!==false&&((m.meta.flows||[]).some(f=>{const a=homeOf.get(String(f.from).toLowerCase()),b=homeOf.get(String(f.to).toLowerCase());return f.label&&a&&b&&a!==b&&hosts.includes(a)&&hosts.includes(b);})||m.links.some(l=>l.label&&hosts.includes(l.from)&&hosts.includes(l.to)));const HG=crossing?112:G;
  /* hosts: two per row; guests in columns, tallest first into the shortest column */
  const callouts=(m.meta.callouts||[]).slice();const hostCard=(d,x,w)=>{const nC=Math.max(1,Math.min(3,Math.floor((w-24)/300),Math.max(1,d.guests.length))),cw=(w-32-(nC-1)*14)/nC;const cols=Array.from({length:nC},()=>({h:0,items:[]}));
    const own=d.services.concat(d.apps);const items=d.guests.map(g=>({g,h:vbGuestSize(g,cw).h}));
    if(own.length)items.push({own,h:50+Math.ceil(own.length/(cw>400&&own.length>9?2:1))*VB_ROW});if(d.pools.length&&d.guests.length)items.push({pools:d.pools,h:40+d.pools.length*40});
    for(let i=callouts.length-1;i>=0;i--)if(callouts[i].host&&callouts[i].host.toLowerCase()===d.name.toLowerCase()){const c=callouts.splice(i,1)[0],t=vrWrap(c.text,cw-28,12,400,false,4);items.push({c,t,h:42+t.length*18});}
    items.sort((a,b)=>b.h-a.h);for(const it of items){const c=cols.reduce((a,b)=>b.h<a.h?b:a);it.y=c.h;c.items.push(it);c.h+=it.h+14;}
    return{d,x,w,cw,cols,h:60+Math.max(0,...cols.map(c=>c.h))+4};};
  const drawHost=(H,h)=>{const{d,x,w}=H;frame(x,y,w,h);box.set(d,{x,y,w,h});back.push(`<path d="M${x+1} ${y+46}V${y+13}Q${x+1} ${y+1} ${x+13} ${y+1}H${x+w-13}Q${x+w-1} ${y+1} ${x+w-1} ${y+13}V${y+46}Z" fill="${th.head}"/><path d="M${x} ${y+46}H${x+w}" stroke="${th.border}"/>`);
    const nw=Math.min(vrW(d.name,18,600),w*.3);let cx=x+38+nw+22;front.push(vbDot(x+22,y+23,5.4,vbStatusColor(d.status,th))+vrT(x+38,y+29,vrFit(d.name,w*.3,18,600),{size:18,weight:600,color:th.text})+vrT(cx,y+28.5,d.ip,{size:13.5,mono:true,color:th.link}));cx+=vrW(d.ip,13.5,400,true)+24;
    const rt=[d.os,d.uptime].filter(Boolean).join(' · '),rw=Math.min(vrW(rt,12),w*.36);front.push(vrT(x+w-18,y+28,vrFit(rt,w*.36,12),{size:12,color:th.faint,anchor:'end'}));const hw=d.hardware.map(t=>t.value||t.label).filter(Boolean).slice(0,5).join(' · ')||d.model;front.push(vrT(cx,y+28,vrFit(hw,x+w-18-rw-20-cx,12.5),{size:12.5,color:th.muted}));
    H.cols.forEach((c,ci)=>{const gx=x+16+ci*(H.cw+14);for(const it of c.items){const gy=y+60+it.y;if(it.g){front.push(vbGuest(it.g,gx,gy,H.cw,it.h,th));box.set(it.g,{x:gx,y:gy,w:H.cw,h:it.h,host:d});}
        else if(it.c){const cc=vrEnsure(vrHex(it.c.color,th.warn),[th.panel],th.dark?'#ffffff':'#000000',3);front.push(vrR(gx,gy,H.cw,it.h,{rx:8,stroke:cc,sw:1.3,dash:'5 4'})+vrT(gx+14,gy+23,vrFit(it.c.title,H.cw-28,13,600),{size:13,weight:600,color:cc}));it.t.forEach((t,i)=>front.push(vrT(gx+14,gy+42+i*18,t,{size:12,color:th.muted})));}
        else if(it.pools){front.push(vrR(gx,gy,H.cw,it.h,{rx:8,fill:th.chip,stroke:th.border,sw:1.3})+vrT(gx+14,gy+22,'Storage',{size:13,weight:600,color:th.text}));it.pools.forEach((p,i)=>{const pct=parseFloat(p.pct)||0,py=gy+42+i*40;front.push(vrT(gx+14,py,vrFit(`${p.name}${p.layout?' · '+p.layout:''}`,H.cw*.62,12,500),{size:12,weight:500,color:th.text})+vrT(gx+H.cw-14,py,vrFit([p.used,p.pct&&p.pct+'%'].filter(Boolean).join(' · '),H.cw*.4,11,400,true),{size:11,mono:true,color:th.muted,anchor:'end'})+vbBar(gx+14,py+8,H.cw-28,pct,vbGauge(pct,th),th,6));});}
        else{front.push(vrR(gx,gy,H.cw,it.h,{rx:8,fill:th.chip,stroke:th.border,sw:1.3})+vrT(gx+14,gy+22,'On the host itself',{size:13,weight:600,color:th.muted}));const k=H.cw>400&&it.own.length>9?2:1,per=Math.ceil(it.own.length/k),aw=(H.cw-28-(k-1)*22)/k;it.own.forEach((a,i)=>front.push(vbApp(a,gx+14+Math.floor(i/per)*(aw+22),gy+46+(i%per)*VB_ROW,aw,th)));}}});};
  if(show('hosts'))for(let i=0;i<hosts.length;){const big=hosts.length===1||hosts[i].guests.length>=14&&i+1>=hosts.length;const n=big?1:Math.min(2,hosts.length-i),w=(IW-(n-1)*HG)/n;const cs=hosts.slice(i,i+n).map((d,k)=>hostCard(d,M+k*(w+HG),w));const h=Math.max(...cs.map(c=>c.h));cs.forEach(c=>drawHost(c,h));rows.push({y1:y,y2:y+h});y+=h+58;i+=n;}
  /* storage and the remaining devices: packed two panels per row */
  const lower=[];
  if(show('devices')){
    for(const d of stores)lower.push({w:1,draw:(x,w,dry)=>{const c=th.ok;const disks=d.pools.flatMap(p=>(p.disks&&p.disks.length?p.disks:(p.groups||[]).flatMap(g=>g.count>0&&g.count<=24&&!p.disks?[{name:`${g.count} × ${String(g.kind||'disk').toUpperCase()}`,role:g.label,sub:g.sub}]:[])).map(q=>Object.assign({pool:p.name},q)));const per=Math.max(1,Math.floor((w-24)/150)),dr=Math.ceil(disks.length/per);const info=d.services.concat(d.apps);const h=72+d.pools.length*30+(disks.length?dr*138:0)+info.length*21+(info.length?12:0);if(dry)return h;
        frame(x,y,w,dry===0?h:opt._h,c);box.set(d,{x,y,w,h:opt._h});front.push(vrT(x+20,y+31,vrFit(d.name,w*.55,16,600),{size:16,weight:600,color:th.text})+vrT(x+20,y+51,vrFit([d.ip,d.model,d.os,d.notes].filter(Boolean).join(' · '),w-40,12),{size:12,color:th.muted}));let py=y+76;
        for(const p of d.pools){const pct=parseFloat(p.pct)||0,cc=vbGauge(pct,th);const t=`${p.name}${p.layout?' · '+p.layout:''}${p.used?' · '+p.used:''}`;front.push(vrT(x+20,py,vrFit(t,w*.62,12,600),{size:12,weight:600,color:cc})+vbBar(x+w*.66,py-9,w*.34-68,pct,cc,th,9)+vrT(x+w-20,py,p.pct?p.pct+'%':'',{size:12,weight:600,color:cc,anchor:'end'}));py+=30;}
        const cw=(w-40-(per-1)*12)/per;disks.forEach((q,i)=>{const cx=x+20+(i%per)*(cw+12),cy=py-10+Math.floor(i/per)*138,pct=parseFloat(q.pct)||0,cc=vbGauge(pct,th,q.role);front.push(vrR(cx,cy,cw,126,{rx:8,fill:th.chip,stroke:q.pct?cc:th.border,sw:1.4})+vrT(cx+12,cy+23,vrFit(q.name,cw-22,13.5,600),{size:13.5,weight:600,color:th.text})+vrT(cx+12,cy+40,vrFit([q.role,q.role?'':q.pool].filter(Boolean).join(' '),cw-22,10,600),{size:10,weight:600,color:cc})+vrT(cx+12,cy+64,vrFit([q.used,q.size].filter(Boolean).join(' / ')||q.sub,cw-22,13,400,true),{size:13,mono:true,color:th.text})+vrT(cx+12,cy+82,q.free?q.free+' free':'',{size:10.5,color:th.muted})+(q.pct?vbBar(cx+12,cy+92,cw-24,pct,cc,th,8)+vrT(cx+cw-12,cy+116,q.pct+'%',{size:11,weight:600,color:cc,anchor:'end'}):''));});
        py+=dr*138;for(const s of info){const nm=s.name+':';front.push(vrT(x+20,py,vrFit(nm,120,12,600),{size:12,weight:600,color:c})+vrT(x+30+Math.min(120,vrW(nm,12,600)),py,vrFit([s.note,s.port&&':'+s.port].filter(Boolean).join(' · '),w-60-vrW(nm,12,600),12,400,true),{size:12,mono:true,color:th.muted}));py+=21;}return h;}});
    // Everything else, one panel per zone when the diagram has zones, otherwise one panel.
    const by=new Map();for(const d of rest){const k=d.group||'';if(!by.has(k))by.set(k,[]);by.get(k).push(d);}
    for(const[k,list]of[...by].sort((a,b)=>(a[0]?0:1)-(b[0]?0:1)||b[1].length-a[1].length)){list.sort((a,b)=>(a.count?1:0)-(b.count?1:0));lower.push({w:list.length>12?2:1,draw:(x,w,dry)=>{const per=Math.max(1,Math.floor((w-24)/218)),nr=Math.ceil(list.length/per),h=56+nr*108;if(dry)return h;frame(x,y,w,opt._h,vlanC(list[0].groupVlan||(k&&list[0].vlan)));list.forEach(d=>box.set(d,{x,y,w,h:opt._h}));
        front.push(vrT(x+20,y+31,vrFit(k||'Devices',w*.6,16,600),{size:16,weight:600,color:th.text})+vrT(x+w-18,y+30,[k&&list[0].vlan?'VLAN '+list[0].vlan:'',`${list.length} device${list.length>1?'s':''}`].filter(Boolean).join(' · '),{size:12,color:th.muted,anchor:'end'}));const cw=(w-32-(per-1)*12)/per;list.forEach((d,i)=>front.push(vbMini(d,x+16+(i%per)*(cw+12),y+46+Math.floor(i/per)*108,cw,96,th)));return h;}});}}
  if(show('networks')&&m.vlans.length+m.networks.length)lower.push({w:1,draw:(x,w,dry)=>{const list=[...m.vlans.map(v=>({c:vrHex(v.color,th.muted),t:'VLAN '+v.id,n:v.name,s:v.subnet,o:v.note})),...m.networks.map(v=>({c:vrHex(v.color,th.muted),t:v.tag||'Network',n:v.name,s:v.subnet,o:v.note}))];const cols=w>1200?2:1,per=Math.ceil(list.length/cols),h=50+per*34+8;if(dry)return h;frame(x,y,w,opt._h);front.push(vrT(x+20,y+31,'Networks',{size:16,weight:600,color:th.text}));const cw=(w-32-(cols-1)*14)/cols;
      list.forEach((v,i)=>{const cx=x+16+Math.floor(i/per)*(cw+14),cy=y+46+(i%per)*34;front.push(vrR(cx,cy,cw,28,{rx:6,fill:th.chip,stroke:th.border})+vrR(cx,cy,5,28,{rx:2,fill:v.c})+vrT(cx+16,cy+19,vrFit(v.t,92,12,500,true),{size:12,weight:500,mono:true,color:vrEnsure(v.c,[th.chip],th.dark?'#ffffff':'#000000')})+vrT(cx+116,cy+19,vrFit(v.n,130,12.5,600),{size:12.5,weight:600,color:th.text})+vrT(cx+256,cy+19,v.s,{size:12,mono:true,color:th.link})+vrT(cx+cw-12,cy+19,vrFit(v.o,cw-420,11.5),{size:11.5,color:th.muted,anchor:'end'}));});return h;}});
  if(show('forwards')&&m.forwards.length)lower.push({w:1,draw:(x,w,dry)=>{const h=50+m.forwards.length*34+8;if(dry)return h;frame(x,y,w,opt._h,th.crit);front.push(vrT(x+20,y+31,'Open to the internet',{size:16,weight:600,color:th.text}));m.forwards.forEach((f,i)=>{const cy=y+46+i*34;front.push(vrR(x+16,cy,w-32,28,{rx:6,fill:th.chip,stroke:th.border})+vrT(x+30,cy+19,vrFit([f.port,f.proto].filter(Boolean).join(' / '),170,12.5,500,true),{size:12.5,weight:500,mono:true,color:th.crit})+vrT(x+210,cy+19,vrFit('→ '+f.to,w*.3,12.5,600),{size:12.5,weight:600,color:th.text})+vrT(x+w-28,cy+19,vrFit(f.note,w*.4,11.5),{size:11.5,color:th.muted,anchor:'end'}));});return h;}});
  const free=callouts.filter(c=>c.title||c.text);if(free.length)lower.push({w:1,draw:(x,w,dry)=>{const ts=free.map(c=>vrWrap(c.text,w-40,12.5,400,false,4)),h=16+ts.reduce((a,t)=>a+34+t.length*18,0);if(dry)return h;frame(x,y,w,opt._h,th.warn);let cy=y+30;free.forEach((c,i)=>{front.push(vrT(x+20,cy,vrFit(c.title,w-40,13.5,600),{size:13.5,weight:600,color:vrEnsure(vrHex(c.color,th.warn),[th.panel],th.dark?'#ffffff':'#000000',3)}));ts[i].forEach((t,k)=>front.push(vrT(x+20,cy+20+k*18,t,{size:12.5,color:th.muted})));cy+=34+ts[i].length*18;});return h;}});
  for(let i=0;i<lower.length;){const n=lower[i].w===2||i+1>=lower.length||lower[i+1].w===2?1:2,w=(IW-(n-1)*G)/n;const set=lower.slice(i,i+n);opt._h=Math.max(...set.map((p,k)=>p.draw(M+k*(w+G),w,1)));set.forEach((p,k)=>p.draw(M+k*(w+G),w));rows.push({y1:y,y2:y+opt._h});y+=opt._h+(i+n<lower.length?40:34);i+=n;}
  /* flows: from the links, merged per pair of panels, plus the ones recorded by name between guests */
  const flowsUsed=new Map();const FL=(k,c,dash)=>{if(!flowsUsed.has(k))flowsUsed.set(k,{c,dash});};const pairs=new Map();
  const find=n=>{const q=String(n||'').toLowerCase();for(const d of devs){if(d.name.toLowerCase()===q)return d;for(const g of d.guests)if(g.name.toLowerCase()===q)return g;}return null;};
  const palette=[th.ok,th.warn,th.crit,th.accent2,'#f472b6','#22d3ee'];const flowColor=new Map();const colorFor=k=>{if(!flowColor.has(k))flowColor.set(k,/alert|notif/i.test(k)?th.crit:/back|nfs|storage|sync/i.test(k)?th.ok:/\bai\b|llm|ollama/i.test(k)?th.warn:/vpn|tunnel|remote/i.test(k)?th.accent2:palette[flowColor.size%palette.length]);return flowColor.get(k);};
  const addFlow=(a,b,o)=>{const A=box.get(a),B=box.get(b);if(!A||!B||A===B||(A.x===B.x&&A.y===B.y))return;const id=x=>`${x.x},${x.y}`,k=[id(A),id(B),o.kind].join('>'),k2=[id(B),id(A),o.kind].join('>');const p=pairs.get(k)||pairs.get(k2);if(p){if(o.label&&!p.labels.includes(o.label))p.labels.push(o.label);return;}pairs.set(k,Object.assign({A,B,labels:o.label?[o.label]:[]},o));};
  if(opt.flows!==false){
    const speedOf=l=>l.bond?`LACP · ${l.bond} × ${l.speed||'cable'}`:l.speed;
    for(const l of m.links){const named=l.flow;if(!named&&l.medium==='power')continue;const kind=named||({wan:'Internet',vpn:'VPN / over the internet',wifi:'Wi-Fi',console:'Console',logical:'Logical'}[l.medium]||'LAN');const c=named?vrHex(l.color,colorFor(named)):({Internet:th.link,'VPN / over the internet':th.accent2,'Wi-Fi':th.accent2,Console:th.faint,Logical:th.faint}[kind]||th.link);const dash=l.dashed||['vpn','wifi','console','logical'].includes(l.medium)?'7 5':'';
      addFlow(l.from,l.to,{kind,c,dash,label:l.label||(kind==='LAN'?speedOf(l):''),arrow:!!named});}
    for(const f of m.meta.flows||[]){const a=find(f.from),b=find(f.to);if(!a||!b)continue;const kind=f.flow||'Flow';addFlow(a,b,{kind,c:vrHex(f.color,colorFor(kind)),dash:f.dashed==='true'?'7 5':'',label:f.label||'',arrow:true});}
  }
  // Routing. Lines run in the gutters between panels and pass behind cards (they are painted before the
  // cards). Every line in a gutter gets its own lane, and lines entering the same edge are spread out.
  const rowOf=b=>rows.findIndex(r=>b.y>=r.y1-1&&b.y<r.y2),laneN=new Map(),lane=k=>{const n=laneN.get(k)||0;laneN.set(k,n+1);return n;},spread=n=>(n%2?1:-1)*Math.ceil(n/2),labels=[];
  for(const p of pairs.values()){FL(p.kind,p.c,p.dash);let{A,B}=p;const ra=rowOf(A),rb=rowOf(B);let pts,at=null;const pa=A.host?box.get(A.host):A,pb=B.host?box.get(B.host):B;const mx=b=>b.x+b.w/2;
    if(ra===rb){const L=mx(pa)<=mx(pb),a=L?A:B,b=L?B:A,Pa=L?pa:pb;
      if(pa===pb){const right=a.x+a.w<b.x;const gx=right?a.x+a.w+7:a.x-7,gy=lane('s'+gx+Math.round(a.y))*0;const y1=a.y+26+lane('e'+a.x+a.y)*9,y2=b.y+26+lane('e'+b.x+b.y)*9;pts=right?[[a.x+a.w,y1],[gx,y1],[gx,y2],[b.x,y2]]:[[a.x,y1],[gx+gy,y1],[gx+gy,y2],[b.x,y2]];}
      else{const gx=Pa.x+Pa.w+Math.max(8,((b.host?box.get(b.host):b).x-Pa.x-Pa.w)/2)+spread(lane('g'+ra+Math.round(Pa.x)))*7;const same=!A.host&&!B.host;const y1=same?a.y+a.h/2+spread(lane('m'+a.x+a.y))*14:a.y+26+lane('e'+a.x+a.y)*11,y2=same?y1:b.y+26+lane('e'+b.x+b.y)*11;pts=Math.abs(y1-y2)<1?[[a.x+a.w,y1],[b.x,y2]]:[[a.x+a.w,y1],[gx,y1],[gx,y2],[b.x,y2]];const Pb=b.host?box.get(b.host):b;at=[(Pa.x+Pa.w+Pb.x)/2,y1,Pb.x-Pa.x-Pa.w-8,y2];}
      if(!L)pts.reverse();}
    else{const up=ra>rb,a=up?B:A,b=up?A:B,r1_=Math.min(ra,rb),r2_=Math.max(ra,rb);const port=(q,side)=>q.x+q.w/2+spread(lane(side+q.x+q.y))*Math.min(26,q.w/8);
      // Leave from below the row, not from the box, so the gap next to a shorter panel is used too.
      const ax=port(a,'b'),bx=port(b,'t'),gA=rows[r1_].y2,gB=rows[r2_].y1,hA=(rows[r1_+1].y1-gA)/2;const yA=gA+hA+spread(lane('h'+r1_))*8;
      if(r2_-r1_===1)pts=Math.abs(ax-bx)<6?[[ax,a.y+a.h],[ax,b.y]]:[[ax,a.y+a.h],[ax,yA],[bx,yA],[bx,b.y]];
      else{const hB=(gB-rows[r2_-1].y2)/2,yB=gB-hB+spread(lane('h'+(r2_-1)))*8;const n=lane('margin'+(mx(b)<W/2?'L':'R'));const sx=mx(b)<W/2?M/2+6-n*6:W-M/2-6+n*6;pts=[[ax,a.y+a.h],[ax,yA],[sx,yA],[sx,yB],[bx,yB],[bx,b.y]];}
      if(up)pts.reverse();}
    if(!pts)continue;mid.push(`<path d="${vrPath(pts,7)}" fill="none" stroke="${p.c}" stroke-width="2.2"${p.dash?` stroke-dasharray="${p.dash}"`:''} stroke-linejoin="round"/>`);
    if(p.arrow||p.kind==='Internet'){const[ex,ey]=pts[pts.length-1],[qx,qy]=pts[pts.length-2],dx=Math.sign(ex-qx),dy=Math.sign(ey-qy);mid.push(`<path d="M${vrN(ex)} ${vrN(ey)}L${vrN(ex-dx*10-dy*5)} ${vrN(ey-dy*10-dx*5)}L${vrN(ex-dx*10+dy*5)} ${vrN(ey-dy*10+dx*5)}Z" fill="${p.c}"/>`);}
    // The label sits on the longest stretch that runs in a gutter.
    // Between two panels of one row it sits in the gap; inside one host there is no room for one, and
    // the legend names the flow.
    if(p.labels.length&&at){if(at[2]>=34){const t=vrFit(p.labels.slice(0,2).join(' · '),at[2]-16,11,600);if(t)labels.push({x:at[0],y:at[1],t,c:p.c,w:vrW(t,11,600)+14,v:at[3]});}}
    else if(p.labels.length&&!(ra===rb&&pa===pb)){let best=null,len=0;for(let i=1;i<pts.length;i++){const[a1,b1]=pts[i-1],[a2,b2]=pts[i];const h=Math.abs(b1-b2)<1,l=Math.hypot(a1-a2,b1-b2)*(h?1:.3);if(l>len){len=l;best=[(a1+a2)/2,(b1+b2)/2,h,Math.abs(a1-a2)];}}if(best){const t=vrFit(p.labels.slice(0,3).join(' · '),260,11,600);labels.push({x:best[0],y:best[1],t,c:p.c,w:vrW(t,11,600)+18});}}}
  // Labels: nudged along their line until they no longer cover another label.
  const placed=[];for(const l of labels){for(let k=0;k<16;k++){const x=l.v?l.x:l.x+spread(k)*(l.w/2+14),yy=l.v?(k===0?l.y:k===1?l.v:l.y+(k-1)*23):l.y;if(!placed.some(q=>Math.abs(q.y-yy)<22&&Math.abs(q.x-x)<(q.w+l.w)/2+4)){l.x=x;l.y=yy;break;}}l.x=Math.max(M+l.w/2,Math.min(W-M-l.w/2,l.x));placed.push(l);front.push(vrR(l.x-l.w/2,l.y-10,l.w,20,{rx:5,fill:th.bg,stroke:l.c,sw:1.2})+vrT(l.x,l.y+4,l.t,{size:11,weight:600,color:vrEnsure(l.c,[th.bg],th.dark?'#ffffff':'#000000',3.5),anchor:'middle'}));}
  /* legend */
  if(show('legend')){const items=[];for(const[k,f]of flowsUsed)items.push([vrW(k,12.5)+48,(x,yy)=>vbLine(x,yy-4,f.c,f.dash)+vrT(x+48,yy,k,{size:12.5,color:th.muted})]);
    const all=devs.concat(devs.flatMap(d=>d.guests)),apps=all.flatMap(d=>d.apps.concat(d.services));const st=new Set(all.map(d=>d.status).concat(apps.map(a=>a.state)).filter(Boolean));const dot=(c,t)=>items.push([vrW(t,12.5)+16,(x,yy)=>vbDot(x+5,yy-4,4.6,c)+vrT(x+16,yy,t,{size:12.5,color:th.muted})]);
    if(st.has('up'))dot(th.ok,'Running');if(st.has('warn'))dot(th.warn,'Needs attention');if(st.has('down'))dot(th.crit,'Down');if(st.has('stopped')||st.has('ondemand'))items.push([vrW('Stopped / on demand',12.5)+28,(x,yy)=>vrR(x,yy-13,18,17,{rx:4,stroke:th.faint,dash:'4 3'})+vrT(x+28,yy,'Stopped / on demand',{size:12.5,color:th.muted})]);
    if(all.some(d=>d.pools.some(p=>+p.pct>=85||(p.disks||[]).some(q=>+q.pct>=85))))items.push([vrW('Storage 85% or more',12.5)+28,(x,yy)=>vrR(x,yy-12,18,14,{rx:3,fill:th.warn})+vrT(x+28,yy,'Storage 85% or more',{size:12.5,color:th.muted})]);
    const cats=[...new Set(apps.filter(a=>!vbOff(a.state)).map(vbCat))].filter(c=>c!=='app').slice(0,9);cats.forEach(c=>dot(vbCatColor(c,th),vbCatName(c)));
    if(items.length){const lines=[[]];let x=120;for(const it of items){if(x+it[0]>IW-20&&lines[lines.length-1].length){lines.push([]);x=120;}lines[lines.length-1].push([x,it[1]]);x+=it[0]+34;}const h=22+lines.length*30;back.push(vrR(M,y,IW,h,{rx:10,fill:th.panel,stroke:th.border,sw:1.3}));front.push(vrT(M+22,y+31,'LEGEND',{size:12,weight:600,color:th.faint}));lines.forEach((ln,i)=>ln.forEach(([lx,f])=>front.push(f(M+lx,y+31+i*30))));y+=h+26;}}
  const chips=[m.meta.domain&&[m.meta.domain,th.accent2,true],m.meta.author&&[m.meta.author,th.link,false],(()=>{const s=devs.concat(devs.flatMap(d=>d.guests)).filter(d=>d.status);return s.length?[`${m.meta.date?m.meta.date+' · ':''}${s.filter(d=>d.status==='up').length}/${s.length} running`,th.muted,false,th.ok]:m.meta.date?[m.meta.date,th.muted,false]:null;})()].filter(Boolean);
  let cx=W-M;const head=[];for(const[t,c,mono,dot]of chips.reverse()){const w=vrW(t,12.5,500,mono)+(dot?42:30);cx-=w;head.push(vrR(cx,28,w,32,{rx:8,fill:th.panel,stroke:th.border,sw:1.2})+(dot?vbDot(cx+16,44,4.5,dot):'')+vrT(cx+(dot?27:15),48.5,t,{size:12.5,weight:500,mono,color:c}));cx-=12;}
  return vbPage(W,y+34,th,m,vrR(M,22,6,48,{rx:2,fill:th.accent})+vrT(M+20,48,vrFit(m.meta.title||'My Homelab',cx-M-60,27,600),{size:27,weight:600,color:th.text})+vrT(M+20,69,vrFit(m.meta.subtitle||vbSummary(m),cx-M-60,13.5),{size:13.5,color:th.muted})+head.join('')+back.join('')+mid.join('')+front.join(''));}
// "12 devices · 9 VMs and containers · 5 VLANs"
function vbSummary(m){const g=m.devices.reduce((a,d)=>a+d.guests.length,0),n=(k,s,p)=>k?`${k} ${k===1?s:p||s+'s'}`:'';return[n(m.devices.length,'device'),n(g,'VM or container','VMs and containers'),n(m.vlans.length,'VLAN'),n(m.forwards.length,'port forward')].filter(Boolean).join(' · ');}
// Page frame: background with a faint grid, content, footer with what was redacted.
function vbPage(W,H,th,m,body){H=Math.ceil(H);const red=m._redact?m._redact.on:[];const foot=vrT(42,H-14,`Made with VisionChart · ${todayISO()}`,{size:11,color:th.faint})+vrT(W-42,H-14,red.length?'Redacted: '+red.map(k=>VR_HIDDEN[k]).filter(Boolean).join(', '):'Not redacted: check before you share it',{size:11,color:red.length?th.faint:th.warn,anchor:'end'});
  return{w:W,h:H,model:m,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${VR_SANS}"><defs><pattern id="vbgrid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${th.grid}" stroke-width="1"/></pattern></defs><rect width="${W}" height="${H}" fill="${th.bg}"/><rect width="${W}" height="${H}" fill="url(#vbgrid)"/>${body}${foot}</svg>`};}
const vbHead=(m,th,W,sub)=>vrR(42,22,6,48,{rx:2,fill:th.accent})+vrT(62,48,vrFit(m.meta.title||'My Homelab',W-420,27,600),{size:27,weight:600,color:th.text})+vrT(62,69,sub,{size:13.5,color:th.muted})+vrT(W-42,48,[m.meta.author,m.meta.date].filter(Boolean).join(' · '),{size:13,color:th.muted,anchor:'end'});

/* ---------- service catalogue ---------- */
// Every service and app with where it runs, its address and port, hostname and exposure, in cards per
// category, packed into three columns.
// Exposure is recorded for a whole VM or container. An app counts as public itself only when it has a
// hostname of its own or is the only app there; the others are marked as sitting on a public host.
function vbExpose(r){const e=r.on.expose||'';if(e!=='public')return{t:{local:'LAN / VPN',internal:'internal'}[e]||'',pub:false};const n=r.on.apps?r.on.apps.length+r.on.services.length:1;return r.a.host||n<=1?{t:'public',pub:true}:{t:'on a public host',pub:false};}
function vbCatalogue(m,th){const W=1800,M=42,G=20,nC=3,cw=(W-2*M-(nC-1)*G)/nC;const rowsBy=new Map();
  const add=(a,on,host)=>{const c=vbCat(a);if(!rowsBy.has(c))rowsBy.set(c,[]);rowsBy.get(c).push({a,on,host});};
  for(const d of m.devices){for(const a of d.services.concat(d.apps))add(a,d,null);for(const g of d.guests){const list=g.services.concat(g.apps);if(list.length)list.forEach(a=>add(a,g,d));else add({name:g.name,host:g.host,note:g.notes,state:g.status},g,d);}}
  const total=[...rowsBy.values()].reduce((a,l)=>a+l.length,0);if(!total)return vbPage(W,220,th,m,vbHead(m,th,W,'Service catalogue')+vrT(M+20,130,'No services recorded yet. Add services or apps to a device on its Data tab.',{size:14,color:th.muted}));
  const cols=Array.from({length:nC},()=>104),out=[];
  for(const[c,list]of[...rowsBy].sort((a,b)=>b[1].length-a[1].length)){list.sort((p,q)=>p.a.name.localeCompare(q.a.name));const ci=cols.indexOf(Math.min(...cols)),x=M+ci*(cw+G),y=cols[ci],h=52+list.length*40+8,cc=vbCatColor(c,th);out.push(vrR(x,y,cw,h,{rx:12,fill:th.panel,stroke:th.border,sw:1.5})+vrR(x+16,y+16,10,18,{rx:3,fill:cc})+vrT(x+36,y+31,vbCatName(c),{size:16,weight:600,color:th.text})+vrT(x+cw-16,y+30,String(list.length),{size:13,weight:600,color:th.muted,anchor:'end'}));
    list.forEach((r,i)=>{const ry=y+46+i*40,off=vbOff(r.a.state)||vbOff(r.on.status),ex=vbExpose(r);const addr=[r.on.ip,r.a.port&&(/^\d+$/.test(r.a.port)?':'+r.a.port:' '+r.a.port)].filter(Boolean).join('');out.push(`<path d="M${x+14} ${ry}H${x+cw-14}" stroke="${th.border}"/>`+vbDot(x+20,ry+15,3.6,off?th.faint:cc)+vrT(x+32,ry+19,vrFit(r.a.name,cw*.46,13,600),{size:13,weight:600,color:off?th.faint:th.text})+vrT(x+32,ry+34,vrFit((r.host?`${r.on.name} on ${r.host.name}`:r.on.name)+(r.a.note?' · '+r.a.note:''),cw*.56,11),{size:11,color:th.muted})
        +vrT(x+cw-16,ry+19,vrFit(addr||'',cw*.42,12,400,true),{size:12,mono:true,color:th.link,anchor:'end'})+vrT(x+cw-16,ry+34,vrFit([off?(r.a.state==='ondemand'||r.on.status==='ondemand'?'on demand':'stopped'):'',r.a.host||(r.on.apps.length?'':r.on.host),ex.t].filter(Boolean).join(' · '),cw*.4,10.5),{size:10.5,color:ex.pub?th.crit:th.muted,anchor:'end'}));});cols[ci]+=h+G;}
  const pub=[...rowsBy.values()].flat().filter(r=>vbExpose(r).pub).length;return vbPage(W,Math.max(...cols)+24,th,m,vbHead(m,th,W,`Service catalogue · ${total} service${total===1?'':'s'} in ${rowsBy.size} categor${rowsBy.size===1?'y':'ies'}${pub?` · ${pub} public`:''}`)+out.join(''));}

/* ---------- IP plan ---------- */
// One card per subnet (VLANs, other networks, zones, and any /24 in use that is not declared). A /24 or
// smaller gets a map with one cell per address; larger subnets get the address list only.
function vbIpPlan(m,th){const W=1800,M=42,G=20,nC=2,cw=(W-2*M-G)/nC;const nets=[];const red=m._redact&&m._redact.on.includes('allip');
  for(const v of m.vlans)if(cidrOf(v.subnet))nets.push({id:'VLAN '+v.id,name:v.name,cidr:v.subnet,c:vrHex(v.color,th.muted),gw:v.gateway,note:v.note,hosts:[]});for(const v of m.networks)if(cidrOf(v.subnet))nets.push({id:v.tag||'Network',name:v.name,cidr:v.subnet,c:vrHex(v.color,th.muted),gw:'',note:v.note,hosts:[]});
  for(const z of m.zones){const zn=cidrOf(z.subnet);if(!zn)continue;const same=nets.find(q=>subnetInfo(cidrOf(q.cidr)).cidr===subnetInfo(zn).cidr);if(same){if(!same.gw)same.gw=z.gateway;continue;}
    nets.push({id:z.vlan?'VLAN '+z.vlan:'Subnet',name:z.name.replace(/^VLANs?\s*[\d, -]+(?=\D|$)[\s·:–-]*/i,''),cidr:z.subnet,c:z.vlan?vrHex(vlanColor(z.vlan.split(',')[0]),th.muted):th.accent,gw:z.gateway,note:'',hosts:[]});}
  const all=[];for(const d of m.devices){const push=(r,on)=>{for(const x of addrsOf({label:r.name||'?',data:{ip:r.ip},ifaces:r.interfaces}).ok)if(!x.ip.g){const s=x.ip.str,z=x.to==null?'':ipStr(x.to).split('.');all.push({n:x.ip.n,x,s:z?s+'-'+(ipStr(x.to).startsWith(s.replace(/\d+$/,''))?z[3]:z.join('.')):s,name:r.name,on:on?on.name:'',role:r.type,off:vbOff(r.status)});}};push(d,null);d.guests.forEach(g=>push(g,d));}
  const taken=new Set();all.forEach(a=>eachIp(a.x,v=>taken.add(v)));
  const seen=new Set();for(const h of all.sort((a,b)=>a.n-b.n)){const k=h.n+'|'+h.name;if(seen.has(k))continue;seen.add(k);let t=nets.filter(q=>inNet({n:h.n},cidrOf(q.cidr))).sort((a,b)=>cidrOf(b.cidr).p-cidrOf(a.cidr).p)[0];if(!t){const c=ipStr((h.n&0xffffff00)>>>0)+'/24';t={id:'Not declared',name:'',cidr:c,c:th.faint,gw:'',note:'in use, but no VLAN or zone describes it',hosts:[]};nets.push(t);}t.hosts.push(h);}
  if(!nets.length)return vbPage(W,220,th,m,vbHead(m,th,W,'IP plan')+vrT(M+20,130,red?'All addresses are redacted, so there is nothing to plan with. Turn off “All IP addresses” to use this style.':'No subnets or IPv4 addresses recorded yet.',{size:14,color:th.muted}));
  const cols=[104,104],out=[];
  for(const q of nets){const si=subnetInfo(cidrOf(q.cidr)),map=si.p>=24,cells=map?Math.min(256,si.size):0,per=32,cs=map?(cw-36)/per:0,mh=map?Math.ceil(cells/per)*cs+14:0,lc=2,lr=Math.ceil(q.hosts.length/lc),h=76+mh+lr*22+(lr?14:0);const ci=cols[0]<=cols[1]?0:1,x=M+ci*(cw+G),y=cols[ci];const by=new Map();q.hosts.forEach(o=>eachIp(o.x,v=>by.set(v,(by.get(v)||[]).concat(o))));const gwn=ipv4(q.gw),own={n:si.network,p:si.p},used=[...taken].filter(v=>inNet({n:v},own)).length+(gwn&&inNet(gwn,own)&&!taken.has(gwn.n)?1:0);   // with the addresses listed under a smaller subnet inside this one, and the gateway
    const tc=vrEnsure(q.c,[th.panel],th.dark?'#ffffff':'#000000');
    out.push(vrR(x,y,cw,h,{rx:12,fill:th.panel,stroke:th.border,sw:1.5})+vrR(x,y+12,6,40,{rx:3,fill:q.c})+vrT(x+20,y+30,vrFit([q.id,q.name].filter(Boolean).join(' · '),cw*.5,16,600),{size:16,weight:600,color:tc})+vrT(x+cw-18,y+30,si.cidr,{size:14,mono:true,color:th.link,anchor:'end'})+vrT(x+20,y+50,vrFit(q.note,cw*.55,12),{size:12,color:th.muted})+vrT(x+cw-18,y+50,`${used} used · ${Math.max(0,si.usable-used).toLocaleString('en')} free · gateway ${q.gw||'not set'}`,{size:12,color:th.muted,anchor:'end'}));
    for(let i=0;i<cells;i++){const n=(si.network+i)>>>0,on=by.get(n),edge_=si.p<31&&(i===0||i===si.size-1),gw=gwn&&gwn.n===n;const cx=x+18+(i%per)*cs,cy=y+64+Math.floor(i/per)*cs;out.push(vrR(cx+1,cy+1,cs-2,cs-2,{rx:3,fill:on&&on.length>1&&new Set(on.map(o=>o.name)).size>1?th.crit:gw?th.warn:on?q.c:edge_?th.border:th.chip})+(on||gw||i%16===0?vrT(cx+cs/2,cy+cs/2+3,String((n&255)),{size:8.5,mono:true,color:on||gw?(vrLum(on&&!gw?q.c:th.warn)>.35?'#000000':'#ffffff'):th.faint,anchor:'middle'}):''));}
    const ly=y+76+mh+4,lw=(cw-36)/lc;q.hosts.forEach((o,i)=>{const lx=x+18+Math.floor(i/lr)*lw,yy=ly+(i%lr)*22+8;out.push(vrT(lx,yy,o.s,{size:12,mono:true,color:o.off?th.faint:th.link})+vrT(lx+Math.max(118,o.s.length*7.3+8),yy,vrFit(o.name+(o.on?` (${o.on})`:''),lw-12-Math.max(118,o.s.length*7.3+8),12.5,500),{size:12.5,weight:500,color:o.off?th.faint:th.text}));});cols[ci]+=h+G;}
  return vbPage(W,Math.max(...cols)+24,th,m,vbHead(m,th,W,`IP plan · ${nets.length} network${nets.length===1?'':'s'} · ${taken.size} addresses in use`)+out.join(''));}

/* ---------- styles in the visual report ---------- */
// vrBuild with a style other than the poster goes to the functions above; callers keep one entry point.
const _vrB0=vrBuild;vrBuild=function(opt){const f={board:vbBoard,catalogue:vbCatalogue,ipplan:vbIpPlan}[opt.style];if(!f)return _vrB0.apply(this,arguments);
  const th=opt.theme==='app'?Object.assign({ok:'#2ea97d',warn:'#f0a020',crit:'#f85149',accent2:'#a78bfa',head:''},vrAppTheme()):VR_THEMES[opt.theme]||VR_THEMES.midnight;if(!th.head)th.head=vrMix(th.panel,th.text,.06);
  const m=vrRedact(hlExtract({scope:opt.scope}),opt.redact||{});if(!m.devices.length&&!m.vlans.length)return{svg:'',w:0,h:0,empty:true,model:m};return f(m,th,Object.assign({},opt));};

/* ---------- redaction for ordinary exports ---------- */
// Choices in the Export dialog. "basic" hides what identifies you or can be attacked from outside; "all" also hides private
// addressing, "names" the last number of the addresses and the host names, too.
const SHARE_LEVELS=[['none','Nothing: export as it is'],['basic','Domain, public IPs, MACs, Wi-Fi names, people, passwords and pictures'],['all','The above and all private IP addresses'],['names','The above, host names and the last number of the addresses']];
const SHARE_RULES=(()=>{const basic={domain:true,publicip:true,mac:true,ssid:true,owner:true},all=Object.assign({allip:true},basic);return{none:{},basic,all,names:Object.assign({lastip:true,host:true},all)};})();
// The same list as a form field, and its last choice, for every dialog that exports.
const shareLevel=()=>{const v=LS.get('patchbay.share');return SHARE_LEVELS.some(([k])=>k===v)?v:'none';};
// What can still be read with these rules, in words.
function shareStays(R){if(!Object.keys(R).some(k=>R[k]))return'Everything stays visible: names, addresses and notes are exported as they are.';
  const L=[!R.domain&&'internet names',!R.publicip&&!R.allip&&'public addresses',!R.host&&'host names',!R.allip?'private IP addresses':!R.lastip&&'the last number of every address',!R.mac&&'MAC addresses',!R.ssid&&'Wi-Fi names',!R.owner&&'names of people',R.host?'other labels':'labels','VLANs','models',R.ssid&&'general Wi-Fi names such as Guest',!R.notes&&'what notes say'].filter(Boolean);
  return`Stays visible: ${L.slice(0,-1).join(', ')} and ${L[L.length-1]}.`+(R.host?' Host names are the entries in “Host” fields and columns, and names such as srv-01, DC01 or hr-prod-02 in every label, table and note. A name that reads like an ordinary word or has no number, such as atlas, is only recognised where it is entered as a host: look for those yourself.':'')+(R.owner?' Names of people are the entries in “Owner”, “Contact” and such fields and columns, wherever the whole name stands. Look for anyone else yourself.':'');}
const SHARE_KINDS=[['ip','address','addresses'],['host','host name'],['domain','internet name'],['mac','MAC address','MAC addresses'],['ssid','Wi-Fi name'],['mail','e-mail address','e-mail addresses'],['person','name of a person','names of people'],['secret','password or key','passwords and keys'],['url','link'],['pic','picture']];
// How much of it the level hides on these pages (and in what belongs to the whole document).
function shareCount(level,pis){let X=null;shareDoc(level,x=>X=x);const on=new Set([-1,...pis]),n=k=>[...(X.hits.get(k)||new Map()).values()].filter(s=>[...s].some(i=>on.has(i))).length;
  const L=SHARE_KINDS.map(([k,a,b])=>[n(k),a,b||a+'s']).filter(x=>x[0]).map(([c,a,b])=>`${c} ${c===1?a:b}`),t=n('note');if(!L.length&&!t)return'Nothing of the kind was found, so nothing is hidden.';
  return`Hidden${doc.pages.length>1?pis.length===doc.pages.length?pis.length===2?' on both pages':` on all ${pis.length} pages`:pis.length>1?` on these ${pis.length} pages`:' on this page':''}: ${[...L,t&&`words in ${t} note${t===1?'':'s'}`].filter(Boolean).join(', ')}.`;}
// Pictures can show anything, so they are left out unless the user keeps them for this one export. Icons of an icon set
// and drawings without a word in them (picWords) are no risk. All that go along are cleaned first, see hl_pics.js.
let keepPics=false;
const setIcons=()=>new Set(LIB.filter(i=>i.kind==='image'&&i.src).map(i=>i.src));
const picHidden=(src,sets)=>!keepPics&&/^data:image\//i.test(src||'')&&!sets.has(src)&&picWords(src);
const ownPictures=()=>{const S=setIcons();return doc.pages.reduce((n,p)=>n+p.nodes.filter(o=>o.kind==='image'&&/^data:image\//i.test(o.src||'')&&!S.has(o.src)&&picWords(o.src)).length,0);};
document.addEventListener('change',e=>{if(e.target&&e.target.matches&&e.target.matches('[data-keeppics]'))keepPics=e.target.checked;});
// pages: which pages the dialog exports, for the numbers below the field.
let sharePages=null;
const shareField=(id,pages)=>{keepPics=false;sharePages=pages||(()=>repPages('all'));const n=ownPictures();setTimeout(()=>shareInfo(document.querySelector('.dlg [data-share]')),0);
  return`<div class="share">${shareSelect(id)}<div class="shinfo muted" data-shinfo aria-live="polite"><p>${esc(shareStays(SHARE_RULES[shareLevel()]))}</p></div>`+hiddenField()+(n?`<label class="chk" style="max-width:520px"><input type="checkbox" data-keeppics> Keep ${n===1?'the picture':`the ${n} pictures`} when hiding (photo, floor plan…). Look first: a picture can show anything. Place, camera, comments and file paths in it are removed</label>`:'')+'</div>';};
const shareSelect=id=>`<label class="fld" style="max-width:480px"><span>Hide before sharing</span><select id="${id}" data-share>${SHARE_LEVELS.map(([k,l])=>`<option value="${k}"${k===shareLevel()?' selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
// Below the field: what stays visible with the chosen level, and how much it hides.
function shareInfo(el){const box=el&&el.isConnected&&el.closest('.share').querySelector('[data-shinfo]');if(!box)return;const lv=el.value;box.innerHTML=`<p>${esc(shareStays(SHARE_RULES[lv]||{}))}</p>`+(lv==='none'?'':`<p><b>${esc(shareCount(lv,sharePages()))}</b></p>`);}
document.addEventListener('change',e=>{const t=e.target;if(!t||!t.matches)return;if(t.matches('[data-share]'))LS.set('patchbay.share',t.value);if(t.matches('[data-share],[data-withhidden],[data-keeppics]'))shareInfo(document.querySelector('.dlg [data-share]'));});
// What you see is what you share: shapes on hidden layers or under hidden tags stay out of every export and report, unless
// the box in the dialog is ticked. The choice holds for the open dialog only. The VisionChart file is the exception: as long as
// nothing is to be hidden before sharing it is the complete document, or a backup would lose things without a word.
let withHidden=false;
const isHidden=(o,p)=>!visible(o,p)||tagHidden(o,p);
const hiddenItems=()=>doc.pages.reduce((n,p)=>n+p.nodes.filter(o=>isHidden(o,p)).length,0),anyHidden=()=>doc.pages.some(p=>p.nodes.some(o=>isHidden(o,p))||p.edges.some(e=>isHidden(e,p)));
const freshHidden=()=>{if(!document.querySelector('.dlg [data-withhidden]'))withHidden=false;};
const hiddenField=()=>{if(!anyHidden())return'';const n=hiddenItems();return`<label class="chk" style="max-width:520px"><input type="checkbox" data-withhidden${withHidden?' checked':''}> Also export what is hidden: ${n?`${n} shape${n===1?'':'s'}`:'connectors'} on hidden layers or under hidden tags</label>`;};
document.addEventListener('change',e=>{if(e.target&&e.target.matches&&e.target.matches('[data-withhidden]'))withHidden=e.target.checked;},true);
// A copy of the document without anything hidden: shapes, connectors, the names of hidden layers and tags, and the homelab
// notes that name a hidden shape. A connector you can see keeps its way when the shape at its end is hidden.
function shownDoc(){const gone=new Set(),kept=new Set(),d=clone(doc),plain=v=>String(v||'').trim().toLowerCase().replace(/[:/]\d+$/,'');
  // A shape goes by the first line of its label, its host names and its addresses.
  const called=n=>{const D=n.data||{},L=(Array.isArray(n.ifaces)?n.ifaces:[]).map(i=>i.ip);return[String(n.label||'').split('\n')[0],...[D.host,D.ip,D.nat,...L].flatMap(v=>String(v||'').split(/[,;\s]+/))].map(plain).filter(Boolean);};
  d.pages.forEach((q,i)=>{const p=doc.pages[i],off=new Set([...p.nodes,...p.edges].filter(o=>isHidden(o,p)).map(o=>o.id));for(const n of p.nodes)for(const x of called(n))(off.has(n.id)?gone:kept).add(x);
    if(off.size){q.nodes=q.nodes.filter(n=>!off.has(n.id));q.edges=p.edges.filter(e=>!off.has(e.id)).map(e=>asOnPage(e,p,id=>off.has(id)));}
    q.layers=q.layers.filter(l=>l.visible!==false);if(!q.layers.length)q.layers=[{id:'L1',name:'Base',visible:true,locked:false}];if(!q.layers.some(l=>l.id===q.activeLayer))q.activeLayer=q.layers[0].id;});
  for(const g of d.tagGroups||[])g.tags=g.tags.filter(t=>!t.hidden);
  for(const k of['forwards','flows','callouts'])if(d.homelab&&Array.isArray(d.homelab[k]))d.homelab[k]=d.homelab[k].filter(o=>!Object.values(o).some(v=>v&&gone.has(plain(v))&&!kept.has(plain(v))));
  return d;}
// The document as it is to be shared: without what is hidden, and with the chosen level of "Hide before sharing".
// Host names, Wi-Fi names and names of people are looked up in the whole document: a note that can be seen may name a host or a network
// that is hidden or on another page. stays: see personNames(). see: gets the redactor, for its count.
const wholeNames=(R,stays)=>Object.assign({},R,R.host===true?{host:hostNames(doc)}:{},R.ssid===true?{ssid:ssidNames(doc)}:{},R.owner===true?{owner:personNames(doc,stays)}:{}),shareRules=level=>wholeNames(SHARE_RULES[level]||{});
function shareDoc(level,see){const base=!anyHidden()?doc:withHidden?withAll():shownDoc();if(!level||level==='none')return base;const R=shareRules(level);return withDoc(base,()=>{const X=vrRedactor(hlExtract({scope:'all'}),R),d=redactDoc(X);if(see)see(X);return d;});}
// The model of a visual report puts the name of a port together from its prefix and its number ("srv-01" and 7), and there nobody could find
// the name of the host any more. So such a prefix is replaced first.
function plainPorts(R){const X=vrRedactor({meta:hlMeta()},R),plain=s=>{const o={};for(const k of['pfx','sfpPfx'])if(s&&s[k]&&X.f(s[k],k)!==s[k])o[k]=X.f(s[k],k);return o;},odd=n=>Object.keys(plain(n.style)).length>0;
  return doc.pages.some(p=>p.nodes.some(odd))?Object.assign({},doc,{pages:doc.pages.map(p=>Object.assign({},p,{nodes:p.nodes.map(n=>odd(n)?Object.assign({},n,{style:Object.assign({},n.style,plain(n.style))}):n)}))}):doc;}
const _vrB1=vrBuild;vrBuild=function(opt){const R=opt.redact?wholeNames(opt.redact,hlMeta().author):null;if(R)opt=Object.assign({},opt,{redact:R});return withDoc(!anyHidden()?doc:withHidden?withAll():shownDoc(),()=>R?withDoc(plainPorts(R),()=>_vrB1(opt)):_vrB1(opt));};
// With the box ticked, a picture shows what is hidden as well. Lists and files take it from the document as it is, where a draw.io
// or VisionChart file still says that the layer is hidden; a picture cannot say that. So the copy for the export is only marked, and
// asDrawn() runs f with a page on which every layer and tag is switched on.
const EVERYTHING=Symbol('everything'),withAll=()=>Object.assign({},doc,{[EVERYTHING]:true});
function asDrawn(p,f){if(!doc[EVERYTHING])return f(p);const q=Object.assign({},p,{layers:p.layers.map(l=>Object.assign({},l,{visible:true}))}),d=Object.assign({},doc,{pages:doc.pages.map(x=>x===p?q:x),tagGroups:TG().map(g=>Object.assign({},g,{tags:g.tags.map(t=>Object.assign({},t,{hidden:false}))})),[EVERYTHING]:false});
  _hidMemo=null;try{return withDoc(d,()=>f(q));}finally{_hidMemo=null;}}
const _exsB=exportSVG;exportSVG=function(p=pg(),opt={}){return asDrawn(p,q=>_exsB(q,opt));};
// Is nothing drawn on page p (picked: of the selection)? And why, for people who expected a picture.
const nothingOn=(p,picked)=>asDrawn(p,q=>!pageBounds(picked&&sel.size?selectionPage(q):q));
function nothingText({sel:picked,all,print}={}){const p=pg(),L=[...p.nodes,...p.edges],to=`Nothing to ${print?'print':'export'}: `,more=document.querySelector('.dlg [data-withhidden]:not(:checked)')?' Tick “Also export what is hidden” to include it.':'';
  return to+(all?'every page is empty or hidden.':picked?'the selection is hidden.'+more:!L.length?'this page is empty.':L.every(o=>isHidden(o,p))?'everything on this page is hidden.'+more:'“Hide before sharing” leaves out everything on this page.');}
// A redacted copy of the document, made with the visual report's redactor, so all exports hide the same things.
// Every text goes through it except the few keys that are references inside the file. Owners and links are
// emptied when owners / domains are hidden; a field called mac is masked whatever it looks like. Embedded
// pictures are left out, see picHidden.
const REDACT_REF=new Set(['tags','id','kind','type','layer','group','parent','port','route','src','pageId','nodeId','activeLayer']);
const FIELD_PERSON=/\b(owner|contact|responsib\w*|assign\w*|admin(istrator)?|author|e-?mail|phone|tel(ephone)?|mobile|person|people|technician|engineer|manager|customer|client|user(name)?|login)\b/i,FIELD_SECRET=/passw|passphrase|secret|token|api.?key|private.?key|\bpsk\b|\bpin\b|\bpwd\b|credential|community/i;
const fieldGone=(k,on)=>{const t=String(k||'').replace(/[_-]+/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2');return FIELD_SECRET.test(t)?'hidden':on.has('owner')&&FIELD_PERSON.test(t)?'':null;};
// Values in a style and in page settings are fixed words, apart from these: a host may be called "left".
const STYLE_TEXT=new Set(['tag','values','legend','pfx','sfpPfx']);
// Ids of other things in the data of a shape. All other data is text, whatever its name (an imported field may be called "group").
const DATA_REF=new Set(['link','sif','tif']);
// The fields of the Data tab and what the app keeps there itself. Only the names of imported fields can tell something: a host may be called "dns".
const OWN_DATA=new Set('host ip mac vlan cidr gateway dns dhcp nat addr os model owner crit attack stride notes note custom link url show mode iface sif tif sport tport proto medium speed length flow routed native bond role devtype status uptime res count kind gid group gkind expose ssids services source target replace serial asset location site'.split(' '));
// Address fields hold things that nothing but the field gives away: "001122334455", or ".54" after a comma. A finding quotes them, so what
// became of them is kept: said() replaces them in a sentence and then hides the rest as everywhere.
const ADDR_DATA=new Set(['ip','mac','gateway','dns','dhcp','nat','addr','cidr']),QUOTED=/[^\s,;()“”"'|]+/g;
function keepSaid(X,v,r){if(!r||v===r)return;const a=v.match(QUOTED)||[],b=r.match(QUOTED)||[];if(a.length!==b.length)X.saidWhole.set(v,r);else a.forEach((w,i)=>{if(w!==b[i])X.said.set(w.toLowerCase(),b[i]);});}
function sayHidden(X,t,k){if(typeof t!=='string'||!t)return t;for(const[v,r]of X.saidWhole)t=t.split(v).join(r);
  if(X.said.size)t=t.replace(QUOTED,w=>{const q=w.toLowerCase(),bare=q.replace(/[.:]+$/,'');return X.said.get(q)||(bare!==q&&X.said.has(bare)?X.said.get(bare)+w.slice(bare.length):w);});return X.f(t,k);}
function redactDoc(X){X.said=new Map();X.saidWhole=new Map();const on=new Set(X.on),sets=setIcons(),pages=doc.pages,mark=(kind,v)=>{const L=kind==='person'?X.people(v):[];if(L.length)L.forEach(x=>X.hit(kind,x));else if(v)X.hit(kind,v);},gone=(k,v)=>{const g=fieldGone(k,on);if(g!=null)mark(g?'secret':'person',v);return g;},fieldKey=k=>{const t=String(k||'').trim();return HOST_KEY.test(t)?'host':/\b(version|firmware|release|os)\b/i.test(t)?'version':'';};
  // inData: below the data of a shape or the homelab details.
  const walk=(v,k,inData)=>{if(typeof v==='string'&&/^data:image\//i.test(v))return!on.size?v:picHidden(v,sets)?'':cleanPic(v);
    if(typeof v==='string'){if(!v||(inData?DATA_REF:REDACT_REF).has(k)&&(!inData||SAFE_ID.test(v)))return v;if(on.has('notes')&&(k==='notes'||k==='note'))return'';if((k==='owner'||k==='author')&&on.has('owner')){mark('person',v);return'';}if(k==='url'&&on.has('domain')){mark('url',v);return'';}if(k==='mac'&&on.has('mac')){mark('mac',v);return'xx:xx:xx:xx:xx:xx';}return X.f(v,k);}
    if(k==='custom'&&Array.isArray(v))return v.map(f=>{const g=on.size&&Array.isArray(f)?gone(f[0],f[1]):null;return g==null?Array.isArray(f)?f.map((x,i)=>walk(x,i?fieldKey(f[0]):'',true)):walk(f,'',true):[X.f(f[0]),g];});
    // The rows of a table; a single row comes here once more with the same key.
    if(k==='cells'&&Array.isArray(v)&&v.length>1&&on.size&&v.every(row=>!row||Array.isArray(row))){const head=v[0]||[],hide=isEntity(v)?[]:head.map(h=>fieldGone(h,on));return v.map((row,i)=>(row||[]).map((c,j)=>i&&hide[j]!=null&&c?gone(head[j],c):walk(c,i?fieldKey(head[j]):'')));}
    if(Array.isArray(v))return v.map((x,i)=>{if(v===pages)X.at=i;const r=walk(x,k,inData);if(v===pages)X.at=-1;return r;});
    if(v&&typeof v==='object'){const o=v[WAY]?{[WAY]:v[WAY]}:{},fixed=!inData&&(k==='style'||k==='settings'),data=k==='data'&&!inData;
      for(const[kk,vv]of Object.entries(v)){const g=data&&on.size&&typeof vv==='string'&&vv?gone(kk,vv):null;const r=g!=null?g:walk(vv,fixed&&typeof vv==='string'&&!STYLE_TEXT.has(kk)?'fixed':kk,inData||data||kk==='homelab');if(typeof vv==='string'&&ADDR_DATA.has(kk))keepSaid(X,vv,r);o[data&&!OWN_DATA.has(kk)?X.f(kk):kk]=r;}return o;}return v;};
  const d=walk(doc);if(doc[EVERYTHING])d[EVERYTHING]=true;
  // A hidden picture goes; where cables end on it or it has a name, an empty box stays in its place.
  if(on.size)d.pages.forEach((p,i)=>{X.at=i;const old=new Map([...pages[i].nodes,...pages[i].edges].map(n=>[n.id,n])),linked=new Set(p.edges.flatMap(e=>[e.s&&e.s.id,e.t&&e.t.id]));
    for(const o of[...p.nodes,...p.edges]){const w=old.get(o.id)||{};if(o.data&&w.data&&o.data.notes!==w.data.notes||o.kind==='shape'&&HL_SKIP_SHAPES.has(o.type)&&o.label!==w.label)X.hit('note',o.id);}
    // Sticky notes go as well, but a cable that ends on one keeps its end: an empty note.
    if(on.has('notes'))p.nodes=p.nodes.filter(n=>n.kind!=='shape'||n.type!=='note'||linked.has(n.id)&&(n.label='',true));
    p.nodes=p.nodes.filter(n=>{if(n.kind!=='image'||n.src||!old.get(n.id)?.src)return true;X.hit('pic',n.id);if(!n.label&&!linked.has(n.id))return false;delete n.src;n.kind='shape';n.type='rect';n.style=Object.assign(defaultStyle('shape'),{dash:'4 4'});n.label=n.label||'Picture hidden';return true;});});X.at=-1;
  if(d.homelab&&d.homelab.domain&&on.has('domain'))d.homelab.domain='redacted.com';return on.size?plainIds(d,X):d;}
// Ids from an imported file may be names ("srv-db01"). They are replaced wherever they are used, also in the keys of the port labels and in
// the tags of a shape, and also where nothing with that id is left. d.ids: old id -> new id, for the selection (withDoc).
function plainIds(d,X){const ids=new Map(),all=new Set(),host=X.on.includes('host'),see=o=>{if(o&&typeof o.id==='string'&&o.id!=='vlan')all.add(o.id);};   // the group of VLANs is found by this id
  for(const p of d.pages){see(p);p.nodes.forEach(n=>{see(n);(n.ifaces||[]).forEach(see);});p.edges.forEach(see);(p.layers||[]).forEach(see);for(const o of[...p.nodes,...p.edges])for(const id of[o.group,...['link','sif','tif'].map(k=>o.data&&o.data[k]),...(Array.isArray(o.tags)?o.tags:[]),...[...Object.keys(o.portInfo||{}),o.s&&o.s.port,o.t&&o.t.port].map(k=>/^if:/.test(k)&&k.slice(3))])see({id});}
  for(const g of d.tagGroups||[]){see(g);(g.tags||[]).forEach(see);}
  let k=0;for(const id of all)if(X.f(id)!==id||host&&hostId(id)){do k++;while(all.has('x'+k));ids.set(id,'x'+k);}
  if(!ids.size)return d;const KEYS=new Set(['id','layer','group','parent','port','link','sif','tif','activeLayer']),swap=v=>ids.get(v)||(v.startsWith('if:')&&ids.has(v.slice(3))?'if:'+ids.get(v.slice(3)):v);
  const walk=(v,k)=>{if(Array.isArray(v)){v.forEach((x,i)=>{if(k==='tags'&&typeof x==='string')v[i]=swap(x);else walk(x,k);});return;}if(!v||typeof v!=='object')return;
    for(const q of Object.keys(v)){if(typeof v[q]==='string'){if(KEYS.has(q))v[q]=swap(v[q]);}else walk(v[q],q);if(k==='portInfo'&&swap(q)!==q){v[swap(q)]=v[q];delete v[q];}}};
  walk(d.pages,'pages');(d.tagGroups||[]).forEach(g=>walk(g,''));Object.defineProperty(d,'ids',{value:ids});return d;}
const redactedDoc=level=>redactDoc(vrRedactor(hlExtract({scope:'all'}),shareRules(level)));
// Run f with d in place of the document and put the document back afterwards. f must read the diagram before
// its first await (all exporters do: they build text or SVG first). Where the copy has other ids, the selection and what is dimmed go along.
function withDoc(d,f){const real=doc,was=sel,dim=dimmed;try{doc=d;if(d.ids instanceof Map){const to=id=>d.ids.get(id)||id;sel=new Set([...sel].map(to));if(dim)dimmed={page:to(dim.page),ids:new Set([...dim.ids].map(to))};}return f();}finally{doc=real;sel=was;dimmed=dim;}}
function withRedaction(level,f){return withDoc(shareDoc(level),f);}
