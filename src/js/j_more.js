/*
 * j_more.js — page tabs (colour, drag to reorder), tables, zones, drill-down links, colour-by
 * legend, rulers, diagram checks, saved copies in the browser, file import (VisionChart JSON,
 * draw.io, CSV, Mermaid, text), draw.io export, find & replace, extended export and print
 *
 * Most features here extend f_ui.js and g_tpl.js. Three functions are replaced outright rather
 * than wrapped: renderPages, pageMenu and openExport (and openFind for find & replace); the rest
 * wrap the earlier version and call it.
 */
/* ============================== MORE: tabs, touchpad, tables, links, data colour, checks, library, import/export, rulers ============================== */
// Time the last page-tab drag ended; the tab click handler in f_ui.js ignores the click that
// follows a drag.
let tabDragEnd=0;
// Colours offered for page tabs ('none' clears the colour).
const TABCOLS=['none','#3b74e0','#1f97ab','#23a06f','#cf8d17','#e0742e','#dc4a4a','#b14ea0','#8162e0','#64748b'];
// Page tabs, now with an optional tab colour (page.color) and a reorder hint in the tooltip.
renderPages=function(){$('#pageTabs').innerHTML=doc.pages.map((p,i)=>`<button class="ptab${i===doc.active?' active':''}${p.color?' tc':''}"${i===doc.active?' aria-current="page"':''} data-pg="${i}"${p.color?` style="--tc:${p.color}"`:''} title="${esc(p.name)} · drag to reorder, right-click for options">${esc(p.name)}</button>`).join('');$('#docTitle').value=doc.title||'Untitled diagram';};
// Move a page to a new position, keeping the same page active.
function movePage(from,to){to=clamp(to,0,doc.pages.length-1);if(from===to)return;const act=doc.pages[doc.active];const[p]=doc.pages.splice(from,1);doc.pages.splice(to,0,p);doc.active=doc.pages.indexOf(act);commit();renderPages();}
// Page menu, replacing f_ui.js's: open, rename, duplicate, tab colour, move left / right / to
// start / to end, delete (asks first, needs two pages, undoable).
pageMenu=function(i,x,y){const p=doc.pages[i];showMenu([{l:'Open',a:()=>switchPage(i),dis:()=>i===doc.active},{l:'Rename',a:()=>renamePage(i)},{l:'Duplicate',a:()=>{const c=clone(p);c.id=uid();c.name+=' copy';doc.pages.splice(i+1,0,c);commit();switchPage(i+1);}},'-',
  {h:'Tab colour'},{l:'Tab colour',sw:TABCOLS,cur:p.color,pick:c=>{p.color=c==='none'?'':c;commit();renderPages();}},'-',
  {l:'Move left',a:()=>movePage(i,i-1),dis:()=>i<1},{l:'Move right',a:()=>movePage(i,i+1),dis:()=>i>=doc.pages.length-1},{l:'Move to start',a:()=>movePage(i,0),dis:()=>i<1},{l:'Move to end',a:()=>movePage(i,doc.pages.length-1),dis:()=>i>=doc.pages.length-1},'-',
  {l:'Delete page',a:()=>confirmBox(`Delete “${p.name}”?`,'Its shapes and connectors go with it. You can undo this.','Delete page',()=>{const wasActive=doc.pages[doc.active];doc.pages.splice(i,1);const k=doc.pages.indexOf(wasActive);doc.active=k>=0?k:clamp(i-1,0,doc.pages.length-1);commit();switchPage(doc.active);}),dis:()=>doc.pages.length<2}],x,y-10);};
// Drag page tabs to reorder (mouse and pen; touch uses the long-press menu). The drag starts
// after 6 px; the drop slot is shown with drop-l / drop-r markers and the tab strip scrolls when
// the pointer nears either end.
(function(){const bar=$('#pageTabs');let st=null;
  bar.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-pg]');if(!b||e.button!==0||e.pointerType==='touch')return;st={i:+b.dataset.pg,x:e.clientX,el:b,drag:false,pid:e.pointerId,to:null};});
  document.addEventListener('pointermove',e=>{if(!st||e.pointerId!==st.pid)return;const dx=e.clientX-st.x;
    if(!st.drag){if(Math.abs(dx)<6)return;st.drag=true;st.el.classList.add('dragging');try{st.el.setPointerCapture(st.pid);}catch(_){}}
    st.el.style.transform=`translateX(${dx}px)`;const tabs=[...bar.querySelectorAll('[data-pg]')];tabs.forEach(t=>t.classList.remove('drop-l','drop-r'));
    const others=tabs.filter(t=>t!==st.el);let to=0;for(const t of others){const r=t.getBoundingClientRect();if(e.clientX>r.left+r.width/2)to++;}st.to=to;
    if(others.length){if(to<others.length)others[to].classList.add('drop-l');else others[others.length-1].classList.add('drop-r');}
    const br=bar.getBoundingClientRect();if(e.clientX<br.left+30)bar.scrollLeft-=8;else if(e.clientX>br.right-30)bar.scrollLeft+=8;});
  const end=e=>{if(!st||e.pointerId!==st.pid)return;const s=st;st=null;if(!s.drag)return;tabDragEnd=performance.now();s.el.style.transform='';s.el.classList.remove('dragging');bar.querySelectorAll('.drop-l,.drop-r').forEach(t=>t.classList.remove('drop-l','drop-r'));
    if(e.type==='pointerup'&&s.to!=null&&s.to!==s.i){movePage(s.i,s.to);toast('Page moved');}else renderPages();};
  document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);})();

/* ---------- page links ---------- */
// Drill-down: open the page a shape links to (data.link holds the page id) and fit it.
function gotoLinked(n){const i=doc.pages.findIndex(q=>q.id===n.data.link);if(i<0)return toast('Linked page no longer exists');switchPage(i);if(presenting)$('#presName').textContent=`${pg().name} · ${i+1}/${doc.pages.length}`;setTimeout(()=>fit(),30);toast('Opened '+pg().name);}

/* ---------- tables ---------- */
// Resize a table to R rows and Cn columns, keeping existing cell text and the current row height
// and column width.
function resizeTable(n,R,Cn){const r0=n.cells.length,c0=n.cells[0].length;R=R??r0;Cn=Cn??c0;const rh=n.h/r0,cw=n.w/c0;n.cells=Array.from({length:R},(_,r)=>Array.from({length:Cn},(_,c)=>(n.cells[r]&&n.cells[r][c])||''));n.h=Math.round(rh*R);n.w=Math.round(cw*Cn);}
// Table size fields (tbl.rows, tbl.cols, 1–60) resize every selected table; any other field goes
// to the previous applyProp.
const _ap0=applyProp;applyProp=function(scope,key,val){if(key==='tbl.rows'||key==='tbl.cols'){if(val==null)return;const v=clamp(Math.round(val),1,60);selNodes().filter(n=>n.kind==='table'&&editable(n)).forEach(n=>resizeTable(n,key==='tbl.rows'?v:null,key==='tbl.cols'?v:null));requestRender();return;}return _ap0(scope,key,val);};
// Add or remove the last row or column of the selected tables (at least one of each remains).
function tableOp(op){selNodes().filter(n=>n.kind==='table'&&editable(n)).forEach(n=>{const R=n.cells.length,Cn=n.cells[0].length;if(op==='+r')resizeTable(n,R+1,null);if(op==='+c')resizeTable(n,null,Cn+1);if(op==='-r'&&R>1)resizeTable(n,R-1,null);if(op==='-c'&&Cn>1)resizeTable(n,null,Cn-1);});afterApply();}
const _kn0=kindName;kindName=n=>n&&n.kind==='table'?'Table':_kn0(n);
// Tables are documents, not assets, so they are left out of the inventory.
const _ir0=invRows;invRows=()=>_ir0().filter(r=>{const n=r._p.nodes.find(x=>x.id===r.id);return n&&n.kind!=='table';});

/* ---------- zones ---------- */
// Draw a new zone around the selected shapes (with room for the zone's header) and start editing
// its name.
function wrapInZone(){const ns=selNodes().filter(n=>n.kind!=='container');if(!ns.length)return toast('Select shapes to wrap');const b=unionBox(ns.map(labelBox));const z=makeNode(LIB.find(i=>i.id==='z_zone'),0,0);
  Object.assign(z,{x:Math.round(b.x-30),y:Math.round(b.y-46),w:Math.round(b.w+60),h:Math.round(b.h+76),label:'Zone'});addNodes([z]);commit();selectOnly([z.id]);setTimeout(()=>editLabel(z),30);}
// Resize each selected zone to fit the shapes whose centres lie inside it. Containers at least as
// large as the zone are ignored, so a zone never grows to wrap its own parent.
function fitZone(){const zs=selNodes().filter(n=>n.kind==='container'&&n.type!=='rack');if(!zs.length)return toast('Select a zone');for(const z of zs){const zb=nodeBox(z);const kids=pg().nodes.filter(n=>n!==z&&!(n.kind==='container'&&nodeBox(n).w*nodeBox(n).h>=zb.w*zb.h)&&inside({...center(n),w:0,h:0},zb));
  if(!kids.length)continue;const b=unionBox(kids.map(labelBox));z.x=Math.round(b.x-30);z.y=Math.round(b.y-46);z.w=Math.round(b.w+60);z.h=Math.round(b.h+76);}commit();requestRender();toast('Zone fitted to its contents');}

/* ---------- toolbar extensions ---------- */
// Toolbar additions. A selection of tables gets a table toolbar (header colour, cell fill, grid
// lines, text colour, font, add / remove row and column, banded rows, header row) followed by the
// generic tail (order, duplicate, delete…). Zones get "fit to contents", a multi-selection gets
// "wrap in a zone" and a linked shape gets "go to linked page".
const _ci0=ctxItems;ctxItems=function(){const ns=S1(),es=E1();let it=_ci0();const tail=it.findIndex(x=>x.id==='front');
  if(ns.length&&!es.length&&ns.every(n=>n.kind==='table')){const T=[];const Cc=(id,ic,title,key,auto,opts)=>{const v=common(ns,key);T.push({t:'pop',id,ic,title,pop:'color',arg:{scope:'n',key,auto,opts,title},bar:v===undefined?'#999':resolveColor(v,auto)});};
    Cc('thc','tile','Header colour','style.header','stroke',{auto:false,pal:CATPAL});Cc('fill','fill','Cell fill','style.fill','fill',{none:true});Cc('stroke','line','Grid lines','style.stroke','stroke',{none:true});Cc('tc','textc','Text colour','style.text','text',{});
    T.push({t:'pop',id:'font',ic:'font',title:'Font',pop:'font',arg:{scope:'n'}});T.push({t:'sep'});
    T.push({t:'btn',id:'addr',ic:'rowadd',title:'Add row',act:()=>tableOp('+r')},{t:'btn',id:'addc',ic:'coladd',title:'Add column',act:()=>tableOp('+c')},{t:'btn',id:'delr',ic:'rowdel',title:'Remove last row',act:()=>tableOp('-r')},{t:'btn',id:'delc',ic:'coldel',title:'Remove last column',act:()=>tableOp('-c')});
    T.push({t:'btn',id:'zebra',ic:'zebra',title:'Banded rows',act:()=>applyAll('n','style.zebra',!ns.every(n=>n.style.zebra)),on:ns.every(n=>n.style.zebra)},{t:'btn',id:'hdr',ic:'hdr',title:'Header row',act:()=>applyAll('n','style.headerRow',!ns.every(n=>n.style.headerRow!==false)),on:ns.every(n=>n.style.headerRow!==false)});
    T.push({t:'sep'});return T.concat(it.slice(tail));}
  const extra=[];if(ns.length&&!es.length&&ns.every(n=>n.kind==='container'&&n.type!=='rack'))extra.push({t:'btn',id:'fitzone',ic:'fitzone',title:'Fit zone to its contents',act:fitZone});
  if(ns.length>1&&ns.some(n=>n.kind!=='container'))extra.push({t:'btn',id:'wrapzone',ic:'wrapzone',title:'Wrap selection in a zone',act:wrapInZone});
  if(ns.length===1&&ns[0].data?.link)extra.push({t:'btn',id:'golink',ic:'golink',title:'Go to linked page',act:()=>gotoLinked(ns[0])});
  if(extra.length&&tail>=0)it.splice(tail,0,...extra,{t:'sep'});return it;};
// Icons for the toolbar additions above.
Object.assign(CI,{rowadd:'<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M3 10h18M12 18v4M10 20h4"/>',coladd:'<rect x="3" y="4" width="13" height="16" rx="1.5"/><path d="M9.5 4v16M19 12h4M21 10v4"/>',
  rowdel:'<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M3 10h18M10 20h4"/>',coldel:'<rect x="3" y="4" width="13" height="16" rx="1.5"/><path d="M9.5 4v16M19 12h4"/>',
  zebra:'<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18M3 14h18" /><rect x="3" y="9" width="18" height="5" fill="currentColor" fill-opacity=".3" stroke="none"/>',hdr:'<rect x="3" y="4" width="18" height="16" rx="1.5"/><rect x="3" y="4" width="18" height="5" fill="currentColor" fill-opacity=".45"/>',
  fitzone:'<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2.5"/><rect x="8" y="8" width="8" height="8" rx="1"/><path d="M5 5l3 3M19 5l-3 3M5 19l3-3M19 19l-3-3"/>',
  wrapzone:'<rect x="2.5" y="2.5" width="19" height="19" rx="2.5"/><path d="M2.5 7h7V2.5"/><circle cx="9" cy="14" r="2.5"/><rect x="13.5" y="11.5" width="5" height="5" rx="1"/>',
  golink:'<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'});

/* ---------- inspector extensions ---------- */
// Inspector additions: a Table section for tables, a Drill-down link field on the shape Data tab,
// interface (port) names on the connector Data tab, and Display options (line jumps, colour by)
// on the page tab.
const _rp0=renderProps;renderProps=function(){_rp0();const ns=selNodes(),es=selEdges(),body=$('#propBody');const mode=ns.length?'node':es.length?'edge':'page';const t=propTab[mode];
  if(mode==='node'&&t==='style'&&ns.every(n=>n.kind==='table')){const R=common(ns.map(n=>({r:n.cells.length})),'r'),C=common(ns.map(n=>({c:n.cells[0].length})),'c');
    const h=`<div class="sec"><h4>Table</h4><div class="row2"><div class="fld"><span>Rows</span><input type="number" data-s="n" data-k="tbl.rows" data-t="num" min="1" max="60" value="${R??''}"></div><div class="fld"><span>Columns</span><input type="number" data-s="n" data-k="tbl.cols" data-t="num" min="1" max="60" value="${C??''}"></div></div>
      ${chk('n','style.headerRow',ns,'Header row')}${chk('n','style.zebra',ns,'Banded rows')}<div class="row"><span class="lbl">Header</span>${sw('n','style.header',ns,CATPAL,{auto:false})}</div><div class="row"><span class="lbl">Cell fill</span>${sw('n','style.fill',ns,PAL,{none:true})}</div>
      <div class="row"><span class="lbl">Grid lines</span>${sw('n','style.stroke',ns,PAL,{none:true})}</div><div class="row"><span class="lbl">Align</span>${seg('n','style.align',ns,[['left','Left'],['center','Centre'],['right','Right']])}</div>
      <p class="muted" style="margin:0">Double-click a cell to edit it. Tab and Shift+Tab move between cells.</p></div>`;
    const first=body.querySelector('.sec');first?first.insertAdjacentHTML('afterend',h):body.insertAdjacentHTML('afterbegin',h);}
  if(mode==='node'&&t==='data'){const others=doc.pages.filter(p=>p!==pg());body.insertAdjacentHTML('beforeend',`<div class="sec"><h4>Drill-down</h4><div class="row"><span class="lbl">Link to page</span>${sel_('n','data.link',ns,[['','None'],...others.map(p=>[p.id,p.name])])}</div><p class="muted" style="margin:0">Linked shapes show a small arrow badge. Ctrl/⌘-click one, or click it while presenting, to jump to that page.</p></div>`);}
  if(mode==='edge'&&t==='data')body.insertAdjacentHTML('afterbegin',`<div class="sec"><h4>Interfaces</h4><div class="row2"><div class="fld"><span>Source port</span>${inp('e','data.sport',es,'text','class="mono" placeholder="Gi1/0/1"')}</div><div class="fld"><span>Target port</span>${inp('e','data.tport',es,'text','class="mono" placeholder="eth0"')}</div></div></div>`);
  if(mode==='page'&&t==='page'){const P=[pg()];const cv=body.querySelectorAll('.sec')[1];const h=`<div class="sec"><h4>Display</h4>${chk('p','settings.jumps',P,'Line jumps where connectors cross')}<div class="row"><span class="lbl">Colour by</span>${sel_('p','settings.colorBy',P,COLORBY)}</div></div>`;cv?cv.insertAdjacentHTML('afterend',h):body.insertAdjacentHTML('beforeend',h);}
};
// Fields a page can colour its shapes by (see colorByKey in d_core.js).
const COLORBY=[['','Nothing'],['crit','Criticality'],['vlan','VLAN'],['owner','Owner'],['os','OS / model'],['layer','Layer']];

/* ---------- data legend & rulers ---------- */
// Floating legend for colour-by; clicking a value selects the shapes that have it.
const legendEl=document.createElement('div');legendEl.id='dataLegend';legendEl.hidden=true;stage.appendChild(legendEl);
// Rulers along the top and left of the canvas, drawn on two <canvas> elements. On by default for
// mouse devices, off for touch; the choice is remembered (patchbay.rulers).
const rulT=document.createElement('canvas'),rulL=document.createElement('canvas');rulT.id='rulerT';rulL.id='rulerL';stage.append(rulT,rulL);
let showRulers=LS.get('patchbay.rulers')!=null?LS.get('patchbay.rulers')==='1':!COARSE;
// Called after each render: rulers and the colour-by legend.
function renderExtras(){drawRulers();renderLegend();}
function renderLegend(){const p=pg(),by=p.settings.colorBy;if(!by||presenting&&false){legendEl.hidden=true;return;}const m=colorByMap(p);const counts={};p.nodes.forEach(n=>{const k=colorByKey(n,p);if(k)counts[k]=(counts[k]||0)+1;});
  const keys=Object.keys(m).filter(k=>counts[k]);legendEl.hidden=false;legendEl.innerHTML=`<div class="lh"><b>Colour by ${esc(COLORBY.find(c=>c[0]===by)[1].toLowerCase())}</b><button class="ibtn" data-lg-x title="Turn off" aria-label="Turn off colour by"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>${keys.length?keys.map(k=>`<button class="lrow" data-lg="${esc(k)}"><span class="dot" style="background:${m[k]};border-color:${m[k]}"></span><span>${esc(k)}</span><span class="n">${counts[k]}</span></button>`).join(''):'<p class="muted" style="margin:4px 0 0">No shapes have this field yet. Fill it in on the Data tab.</p>'}`;}
legendEl.addEventListener('click',e=>{if(e.target.closest('[data-lg-x]')){pg().settings.colorBy='';commit();requestRender();renderProps();return;}const b=e.target.closest('[data-lg]');if(!b)return;const p=pg();selectOnly(p.nodes.filter(n=>colorByKey(n,p)===b.dataset.lg).map(n=>n.id));});
legendEl.addEventListener('pointerdown',e=>e.stopPropagation());
// Ruler tick spacing: the smallest 1, 2 or 5 × 10^n step that keeps labelled ticks about 70 screen
// pixels apart at zoom z.
function niceStep(z){const target=70/z;const p=Math.pow(10,Math.floor(Math.log10(target)));for(const m of[1,2,5,10])if(p*m>=target)return p*m;return p*10;}
// Draw both rulers at device-pixel resolution in the theme's colours, and highlight the extent of
// the selected shapes on each ruler.
function drawRulers(){document.body.classList.toggle('rulers',showRulers&&!presenting);if(!showRulers||presenting){rulT.hidden=rulL.hidden=true;return;}rulT.hidden=rulL.hidden=false;
  const dpr=window.devicePixelRatio||1,W=stage.clientWidth,H=stage.clientHeight,R=18,v=pg().view,z=v.z;const cs=getComputedStyle(document.documentElement);const bg=cs.getPropertyValue('--panel').trim(),fg=cs.getPropertyValue('--ink-3').trim(),ln=cs.getPropertyValue('--line').trim(),ac=cs.getPropertyValue('--accent').trim();
  const step=niceStep(z),minor=step/5;const sb=unionBox(selNodes().map(nodeBox));
  for(const[cv,horiz]of[[rulT,true],[rulL,false]]){const len=horiz?W:H;cv.width=Math.round((horiz?len:R)*dpr);cv.height=Math.round((horiz?R:len)*dpr);cv.style.width=(horiz?len:R)+'px';cv.style.height=(horiz?R:len)+'px';
    const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=bg;c.fillRect(0,0,horiz?len:R,horiz?R:len);
    const off=horiz?v.x:v.y;if(sb){c.fillStyle=ac;c.globalAlpha=.18;const a=(horiz?sb.x:sb.y)*z+off,b=(horiz?sb.w:sb.h)*z;horiz?c.fillRect(a,0,b,R):c.fillRect(0,a,R,b);c.globalAlpha=1;}
    c.strokeStyle=fg;c.fillStyle=fg;c.lineWidth=1;c.font='9.5px "IBM Plex Mono",ui-monospace,monospace';c.beginPath();
    const w0=Math.floor((-off/z)/minor)*minor,w1=(len-off)/z;for(let w=w0;w<=w1;w+=minor){const s=Math.round(w*z+off)+.5;if(s<R)continue;const major=Math.abs(w/step-Math.round(w/step))<1e-6;const tl=major?R*.55:R*.25;
      if(horiz){c.moveTo(s,R);c.lineTo(s,R-tl);if(major)c.fillText(String(Math.round(w)),s+3,9);}else{c.moveTo(R,s);c.lineTo(R-tl,s);if(major){c.save();c.translate(9,s-3);c.rotate(-Math.PI/2);c.fillText(String(Math.round(w)),0,0);c.restore();}}}
    c.stroke();c.strokeStyle=ln;c.beginPath();horiz?(c.moveTo(0,R-.5),c.lineTo(len,R-.5)):(c.moveTo(R-.5,0),c.lineTo(R-.5,len));c.stroke();if(!horiz){c.fillStyle=bg;c.fillRect(0,0,R,R);}}}

/* ---------- diagram checks ---------- */
// Parse "a.b.c.d" or "a.b.c.d/p" into { n: the address as an unsigned 32-bit number, p: prefix
// length or null, str }. Returns null for anything else, including octets over 255 and prefixes
// over 32.
function ipv4(s){const m=String(s||'').trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);if(!m)return null;const o=m.slice(1,5).map(Number);if(o.some(x=>x>255))return null;const p=m[5]!=null?+m[5]:null;if(p!=null&&p>32)return null;return{n:((o[0]*16777216)+(o[1]<<16)+(o[2]<<8)+o[3])>>>0,p,str:o.join('.')};}
const looksIPv4=s=>/^\s*\d+\.\d+\.\d+\.\d+(\/\d+)?\s*$/.test(String(s||''));
// The first CIDR written in a zone's tag or label (for example "VLAN 20 · 10.0.20.0/24").
function cidrOf(tag){const m=String(tag||'').match(/(\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2})/);return m?ipv4(m[1]):null;}
// True when ip lies inside net. A /0 prefix is handled separately because JavaScript shift counts
// are taken modulo 32, so 0xFFFFFFFF << 32 would not be 0.
function inNet(ip,net){const mask=net.p===0?0:(0xFFFFFFFF<<(32-net.p))>>>0;return((ip.n&mask)>>>0)===((net.n&mask)>>>0);}
// Lint the whole document. Errors: invalid IPs, duplicate host addresses (an IP with no prefix
// or /32), connectors to shapes that no longer exist. Warnings: an IP outside the CIDR of the
// smallest zone it sits in, loose connector ends, links to deleted pages, repeated hostnames, and
// connectors that cross a trust-boundary container with no protocol / port recorded. Notes: icons
// and blocks with no connectors, and high or critical assets without an owner.
// Each finding carries the page index and the ids involved, so the dialog can select them.
function checkDiagram(){const out=[];const add=(sev,msg,pi,ids)=>out.push({sev,msg,pi,ids});const ipSeen={},hostSeen={};
  doc.pages.forEach((p,pi)=>{const zones=p.nodes.filter(n=>n.kind==='container');const bounds=zones.filter(z=>z.type==='boundary');const nm=n=>n.label||kindName(n);
    for(const n of p.nodes){const d=n.data||{};
      if(d.ip&&String(d.ip).trim()){if(looksIPv4(d.ip)){const ip=ipv4(d.ip);if(!ip)add('error',`${nm(n)}: “${d.ip}” is not a valid IPv4 address`,pi,[n.id]);
          else{if(ip.p==null||ip.p===32){(ipSeen[ip.str]=ipSeen[ip.str]||[]).push({pi,id:n.id,name:nm(n)});}
            const c=center(n);const zs=zones.filter(z=>z!==n&&zoneNet(z)&&inside({x:c.x,y:c.y,w:0,h:0},nodeBox(z))).sort((a,b)=>a.w*a.h-b.w*b.h);
            if(zs[0]&&ip.p==null&&!inNet(ip,zoneNet(zs[0])))add('warn',`${nm(n)} (${ip.str}) sits in “${zs[0].label}” but is outside ${zoneNet(zs[0]).cidr}`,pi,[n.id,zs[0].id]);}}}
      if(d.host){const k=d.host.trim().toLowerCase();(hostSeen[k]=hostSeen[k]||[]).push({pi,id:n.id,name:nm(n)});}
      if((d.crit==='high'||d.crit==='critical')&&!d.owner)add('info',`${nm(n)} is ${d.crit} but has no owner`,pi,[n.id]);
      if(d.link&&!doc.pages.some(q=>q.id===d.link))add('warn',`${nm(n)} links to a page that no longer exists`,pi,[n.id]);
      if(['icon','iso'].includes(n.kind)&&!p.edges.some(e=>e.s.id===n.id||e.t.id===n.id))add('info',`${nm(n)} isn’t connected to anything`,pi,[n.id]);}
    for(const e of p.edges){const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);
      if((e.s.id&&!a)||(e.t.id&&!b))add('error','A connector points at a shape that no longer exists',pi,[e.id]);
      else if(!e.s.id||!e.t.id)add('warn',`Connector ${e.label?`“${e.label}” `:''}has a loose end`,pi,[e.id]);
      else for(const z of bounds){const zb=nodeBox(z),ca=center(a),cb=center(b);const ia=inside({...ca,w:0,h:0},zb),ib=inside({...cb,w:0,h:0},zb);
        if(ia!==ib&&!e.data?.proto)add('warn',`Flow ${nm(a)} → ${nm(b)} crosses “${z.label}” with no protocol/port recorded (check authentication and encryption)`,pi,[e.id]);}}});
  for(const[ip,l]of Object.entries(ipSeen))if(l.length>1)l.forEach(x=>add('error',`Duplicate IP ${ip}: ${l.map(y=>y.name).join(', ')}`,x.pi,[x.id]));
  for(const[h,l]of Object.entries(hostSeen))if(l.length>1)add('warn',`Hostname “${h}” is used ${l.length} times`,l[0].pi,l.filter(x=>x.pi===l[0].pi).map(x=>x.id));
  const seen=new Set();return out.filter(i=>{const k=i.sev+i.msg+i.pi;if(seen.has(k))return false;seen.add(k);return true;});}
// Check dialog: counts per severity, then the findings (errors first); clicking a row switches
// to its page, selects the objects involved and zooms to them.
function openCheck(){const is=checkDiagram();const c={error:0,warn:0,info:0};is.forEach(i=>c[i.sev]++);const order={error:0,warn:1,info:2};is.sort((a,b)=>order[a.sev]-order[b.sev]||a.pi-b.pi);
  const d=openDialog('Check diagram',`<div class="exgrid"><div class="excard"><b class="c-critical">${c.error} errors</b><p>Duplicate or invalid IPs, broken links</p></div><div class="excard"><b class="c-medium">${c.warn} warnings</b><p>Loose ends, IPs outside their zone, unlabelled trust-boundary crossings</p></div><div class="excard"><b class="c-low">${c.info} notes</b><p>Unconnected assets, critical assets without owners</p></div></div>
    <div class="tbl-wrap"><table><thead><tr><th>Severity</th><th>Finding</th><th>Page</th></tr></thead><tbody>${is.map((x,k)=>`<tr class="click" data-is="${k}"><td><span class="pill ${x.sev==='error'?'c-critical':x.sev==='warn'?'c-medium':'c-low'}">${x.sev==='warn'?'warning':x.sev==='info'?'note':'error'}</span></td><td style="white-space:normal">${esc(x.msg)}</td><td>${esc(doc.pages[x.pi]?.name||'')}</td></tr>`).join('')||'<tr><td colspan="3" class="muted">No problems found.</td></tr>'}</tbody></table></div>`,`<button class="btn" data-x>Close</button>`);
  d.addEventListener('click',e=>{const r=e.target.closest('[data-is]');if(!r)return;const x=is[+r.dataset.is];closeDialog();if(x.pi!==doc.active)switchPage(x.pi);const ids=x.ids.filter(id=>nodeById(id)||edgeById(id));selectOnly(ids);const b=unionBox(ids.map(id=>{const n=nodeById(id);if(n)return nodeBox(n);const g=edgeGeom(edgeById(id));const xs=g.pts.map(q=>q.x),ys=g.pts.map(q=>q.y);return{x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};}));if(b)fit({x:b.x-120,y:b.y-120,w:b.w+240,h:b.h+240});});}

/* ---------- local document library ---------- */
// Saved copies: whole diagrams stored in this browser (localStorage patchbay.library, thirty
// newest kept). They are separate from the autosave and never leave the browser.
const libDocs=()=>{try{return JSON.parse(LS.get('patchbay.library')||'[]');}catch(_){return[];}};
function saveCopy(){openDialog('Save a copy in this browser',`<div class="fld"><span>Name</span><input id="scName" type="text" value="${esc(doc.title||'Untitled diagram')}"></div><p class="muted" style="margin:0">Copies stay in this browser only. Use Export → VisionChart file to keep one elsewhere.</p>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="scGo">Save copy</button>`,'sm');
  const i=$('#scName');i.focus();i.select();i.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter')$('#scGo').click();});
  $('#scGo').onclick=()=>{const l=libDocs();l.unshift({id:uid(),name:i.value.trim()||'Untitled diagram',ts:Date.now(),pages:doc.pages.length,doc:JSON.stringify(doc)});if(!LS.set('patchbay.library',JSON.stringify(l.slice(0,30)))){toast('Browser storage is full or unavailable. Export the file instead.');return;}closeDialog();toast('Copy saved in this browser');};}
// List, open (replaces the diagram on screen; undo brings it back) or delete saved copies.
function openSaved(){const l=libDocs();const d=openDialog('Saved copies',`<div class="tbl-wrap"><table><thead><tr><th>Name</th><th>Saved</th><th>Pages</th><th></th></tr></thead><tbody>${l.map(x=>`<tr><td>${esc(x.name)}</td><td class="mono">${new Date(x.ts).toLocaleString()}</td><td class="mono">${x.pages}</td><td style="text-align:right"><button class="btn primary" data-open="${x.id}">Open</button> <button class="btn danger" data-del="${x.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="4" class="muted">No saved copies yet. Use File → Save a copy in this browser.</td></tr>'}</tbody></table></div><p class="muted" style="margin:0">Opening a copy replaces the diagram on screen. Undo brings it back.</p>`,`<button class="btn" data-x>Close</button>`);
  d.addEventListener('click',e=>{const o=e.target.closest('[data-open]'),x=e.target.closest('[data-del]');if(o){const it=libDocs().find(q=>q.id===o.dataset.open);closeDialog();try{openDoc(JSON.parse(it.doc));toast('Opened '+it.name);}catch(_){toast('That copy could not be read');}}
    if(x){LS.set('patchbay.library',JSON.stringify(libDocs().filter(q=>q.id!==x.dataset.del)));openSaved();toast('Copy deleted');}});}

/* ---------- import: files (JSON, draw.io, CSV) ---------- */
// One hidden file input for File > Open: VisionChart JSON, draw.io / XML, CSV, Mermaid or text.
const fileAny=document.createElement('input');fileAny.type='file';fileAny.id='fileAny';fileAny.hidden=true;fileAny.accept='.json,.drawio,.xml,.csv,.txt,.mmd,application/json,text/csv,text/xml';document.body.appendChild(fileAny);
fileAny.addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let t;try{t=await f.text();}catch(_){return toast('Couldn’t read that file');}await importText(t,f.name);});
// Detect the format of an opened or dropped file and import it: VisionChart JSON (or a copied
// fragment), draw.io XML, Mermaid (starts with flowchart / graph), CSV (by extension or a comma
// on the first line), otherwise the "a -> b" text format.
async function importText(t,name=''){const nm=name.toLowerCase(),s=t.trim();
  try{if(nm.endsWith('.json')||s.startsWith('{')){const o=JSON.parse(s);if(o.app==='patchbay'){openDoc(o);toast('Opened '+(name||'diagram'));return;}if(o.patchbay==='fragment'){pasteFragment(o,null,null,20);return;}throw new Error('json');}
    if(nm.endsWith('.drawio')||nm.endsWith('.xml')||s.startsWith('<')){await importDrawio(s,name.replace(/\.(drawio|xml)$/i,''));return;}
    if(/^\s*(flowchart|graph)\b/m.test(s)){buildFromMermaid(s,true);return;}
    if(nm.endsWith('.csv')||/^[^\n]*,[^\n]*\n/.test(s)){importCSV(s,name.replace(/\.csv$/i,''));return;}
    buildFromText(s,true);}catch(err){toast('Couldn’t import '+(name||'that file')+': '+(err.message==='json'?'not a VisionChart or draw.io file':err.message||err));}}
/* raw DEFLATE (RFC 1951) decoder, used when the browser has no DecompressionStream('deflate-raw')
   (Safari before 16.4, Chrome before 103). Canonical-Huffman decoding after zlib's puff.c. */
const INF={lb:[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],le:[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],
  db:[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],de:[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13],
  ord:[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],fixed:null};
// Decoder for the fallback path. max caps the output size (512 MiB by default) so a hostile file
// cannot exhaust memory; malformed input throws an error instead of producing garbage.
function inflateRawJS(src,max=1<<29){let p=0,bb=0,bc=0,o=0,out=new Uint8Array(Math.max(4096,src.length*4));const bad=m=>{throw new Error('Damaged compressed data ('+m+')');};
  const bits=n=>{while(bc<n){if(p>=src.length)bad('ends early');bb|=src[p++]<<bc;bc+=8;}const v=bb&((1<<n)-1);bb>>>=n;bc-=n;return v;};
  const room=n=>{if(o+n<=out.length)return;if(o+n>max)bad('too large');let L=out.length*2;while(L<o+n)L*=2;const t=new Uint8Array(Math.min(L,max));t.set(out.subarray(0,o));out=t;};
  const table=(lens,n)=>{const cnt=new Uint16Array(16),offs=new Uint16Array(16),sym=new Uint16Array(n);for(let i=0;i<n;i++)cnt[lens[i]]++;cnt[0]=0;
    let left=1;for(let l=1;l<16;l++){left=(left<<1)-cnt[l];if(left<0)bad('over-subscribed code');}
    for(let l=1;l<15;l++)offs[l+1]=offs[l]+cnt[l];for(let i=0;i<n;i++)if(lens[i])sym[offs[lens[i]]++]=i;return{cnt,sym};};
  const decode=h=>{let code=0,first=0,index=0;for(let l=1;l<16;l++){code|=bits(1);const c=h.cnt[l];if(code-c<first)return h.sym[index+(code-first)];index+=c;first=(first+c)<<1;code<<=1;}bad('bad code');};
  if(!INF.fixed){const l=new Uint8Array(288);l.fill(8,0,144);l.fill(9,144,256);l.fill(7,256,280);l.fill(8,280,288);INF.fixed=[table(l,288),table(new Uint8Array(30).fill(5),30)];}
  let last=0;
  do{last=bits(1);const type=bits(2);
    if(type===0){bb=0;bc=0;if(p+4>src.length)bad('ends early');const len=src[p]|src[p+1]<<8,nlen=src[p+2]|src[p+3]<<8;p+=4;if(len!==(~nlen&0xffff))bad('stored length');
      if(p+len>src.length)bad('ends early');room(len);out.set(src.subarray(p,p+len),o);o+=len;p+=len;continue;}
    let lt,dt;
    if(type===1)[lt,dt]=INF.fixed;
    else if(type===2){const nl=bits(5)+257,nd=bits(5)+1,nc=bits(4)+4;if(nl>286||nd>30)bad('counts');const cl=new Uint8Array(19);for(let i=0;i<nc;i++)cl[INF.ord[i]]=bits(3);const ch=table(cl,19);
      const lens=new Uint8Array(nl+nd);for(let i=0;i<nl+nd;){const s=decode(ch);if(s<16){lens[i++]=s;continue;}let r,v=0;if(s===16){if(!i)bad('repeat');v=lens[i-1];r=3+bits(2);}else if(s===17)r=3+bits(3);else r=11+bits(7);
        if(i+r>nl+nd)bad('lengths');while(r--)lens[i++]=v;}
      if(!lens[256])bad('no end code');lt=table(lens.subarray(0,nl),nl);dt=table(lens.subarray(nl),nd);}
    else bad('block type');
    for(;;){const s=decode(lt);if(s<256){room(1);out[o++]=s;continue;}if(s===256)break;const li=s-257;if(li>=29)bad('length code');const len=INF.lb[li]+bits(INF.le[li]);
      const ds=decode(dt);if(ds>=30)bad('distance code');const dist=INF.db[ds]+bits(INF.de[ds]);if(dist>o)bad('distance');room(len);for(let k=0;k<len;k++,o++)out[o]=out[o-dist];}
  }while(!last);
  return out.slice(0,o);}
/* bytes in, bytes out: the browser's own decoder when it has one, the one above otherwise */
async function inflateBytes(u8){if(typeof DecompressionStream==='function'){let ds=null;try{ds=new DecompressionStream('deflate-raw');}catch(_){}
    if(ds)return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer());}
  return inflateRawJS(u8);}
// Compressed draw.io page: base64 -> raw DEFLATE -> text, which draw.io also URI-encodes.
async function inflateRaw(b64){const bin=Uint8Array.from(atob(b64.replace(/\s+/g,'')),c=>c.charCodeAt(0));const out=new TextDecoder().decode(await inflateBytes(bin));try{return decodeURIComponent(out);}catch(_){return out;}}
// Parse a draw.io style string ("ellipse;fillColor=#fff;…") into an object; keys without a value
// become flags (_ellipse), and the first such key is kept as _first.
function parseStyle(st){const o={};String(st||'').split(';').forEach((kv,i)=>{if(!kv)return;const k=kv.indexOf('=');if(k<0){o['_'+kv]=1;if(i===0)o._first=kv;}else o[kv.slice(0,k)]=kv.slice(k+1);});return o;}
// Plain text from a draw.io label that may contain HTML. The HTML is parsed into an inert
// DOMParser document (scripts never run, nothing is loaded) and only its text is kept.
function htmlText(v){if(!v)return'';if(!/[<&]/.test(v))return v;const d=new DOMParser().parseFromString('<div>'+String(v).replace(/<br\s*\/?>/gi,'\n').replace(/<\/(div|p|li)>/gi,'\n')+'</div>','text/html');return d.body.textContent.replace(/\n{2,}/g,'\n').trim();}
// draw.io shape names -> VisionChart shape types.
const DIO_SHAPE={ellipse:'ellipse',doubleEllipse:'ellipse',rhombus:'diamond',triangle:'triangle',hexagon:'hexagon',cylinder:'cylinder',cylinder3:'cylinder',datastore:'cylinder',cloud:'cloud',document:'document',parallelogram:'parallelogram',trapezoid:'trapezoid',process:'predefined',note:'note',card:'card',step:'chevron',callout:'callout',singleArrow:'arrowR',flexArrow:'arrowR',actor:'actor',umlActor:'actor',cube:'cube',cross:'plus',manualInput:'manual',delay:'delay',offPageConnector:'offpage',
  'mxgraph.flowchart.terminator':'terminator','mxgraph.flowchart.decision':'diamond','mxgraph.flowchart.database':'cylinder','mxgraph.flowchart.document':'document','mxgraph.flowchart.process':'rect','mxgraph.flowchart.start_1':'ellipse','mxgraph.basic.star':'star'};
// draw.io arrow names -> VisionChart arrow ends.
const DIO_ARROW={none:'none',classic:'arrow',classicThin:'arrow',block:'arrow',blockThin:'arrow',open:'open',openThin:'open',diamond:'diamond',diamondThin:'diamond',oval:'circle',dash:'bar',ERmany:'crow',ERmandOne:'one',ERone:'bar',ERzeroToMany:'crow',ERoneToMany:'crow'};
// draw.io colour -> VisionChart colour ('default' becomes auto, #rgb is expanded).
const dioCol=(v,dflt)=>!v||v==='default'?dflt:v==='none'?'none':/^#[0-9a-f]{3,8}$/i.test(v)?(v.length===4?'#'+v[1]+v[1]+v[2]+v[2]+v[3]+v[3]:v.slice(0,7).toLowerCase()):dflt;
// Import a .drawio / .xml file: every <diagram> becomes a page; pages may be plain XML or
// compressed. The pages are added after the existing ones.
async function importDrawio(text,name){const xml=new DOMParser().parseFromString(text,'text/xml');if(xml.querySelector('parsererror'))throw new Error('the XML is malformed');
  const models=[];const mf=xml.querySelector('mxfile');
  if(mf){for(const d of mf.querySelectorAll('diagram')){let gm=d.querySelector('mxGraphModel');if(!gm){const t=d.textContent.trim();if(t){const x=await inflateRaw(t);gm=new DOMParser().parseFromString(x,'text/xml').querySelector('mxGraphModel');}}if(gm)models.push([d.getAttribute('name')||'Page',gm]);}}
  else{const gm=xml.querySelector('mxGraphModel');if(gm)models.push([name||'Imported',gm]);}
  if(!models.length)throw new Error('no draw.io diagrams found');
  const pages=models.map(([nm,gm])=>dioPage(nm,gm));pages.forEach(p=>doc.pages.push(p));switchPage(doc.pages.length-pages.length);commit();requestAnimationFrame(()=>fit());
  toast(`Imported ${pages.length} page${pages.length>1?'s':''} from draw.io`);}
// Convert one mxGraphModel into a page. draw.io layers become layers; vertices become shapes,
// containers (swimlanes and container cells), images or icons (network, cloud and rack stencils
// are mapped to the closest icon); positions are made absolute through their parents; edges become
// connectors with their ports, waypoints and routing. Images are kept only when embedded as data
// URIs; a linked image becomes a dashed placeholder, so importing never fetches anything.
// Containers are moved to the back.
function dioPage(name,gm){const p=newPage(name);p.layers=[];const root=gm.querySelector('root');const cells={},order=[];
  for(const el of root.children){let c=el,wrap=null;if(el.tagName!=='mxCell'){wrap=el;c=el.querySelector('mxCell');if(!c)continue;}const id=(wrap||c).getAttribute('id');
    const geo=c.querySelector(':scope > mxGeometry');const g=geo?{x:+geo.getAttribute('x')||0,y:+geo.getAttribute('y')||0,w:+geo.getAttribute('width')||0,h:+geo.getAttribute('height')||0,rel:geo.getAttribute('relative')==='1',el:geo}:null;
    cells[id]={id,value:wrap?(wrap.getAttribute('label')||''):(c.getAttribute('value')||''),style:parseStyle(c.getAttribute('style')),vertex:c.getAttribute('vertex')==='1',edge:c.getAttribute('edge')==='1',parent:c.getAttribute('parent'),source:c.getAttribute('source'),target:c.getAttribute('target'),g,tip:wrap?(wrap.getAttribute('tooltip')||''):''};order.push(id);}
  const layerOfCell={};const isLayer=c=>c&&c.parent==='0'&&!c.vertex&&!c.edge;
  for(const id of order){const c=cells[id];if(isLayer(c)){const L={id:'L'+uid(),name:htmlText(c.value)||(p.layers.length?'Layer '+(p.layers.length+1):'Base'),visible:c.style.visible!=='0',locked:false};p.layers.push(L);layerOfCell[id]=L.id;}}
  if(!p.layers.length)p.layers.push({id:'L1',name:'Base',visible:true,locked:false});p.activeLayer=p.layers[0].id;
  const absMemo={};const abs=id=>{if(absMemo[id])return absMemo[id];const c=cells[id];if(!c||!c.vertex||!c.g){return{x:0,y:0};}const pa=abs(c.parent);return absMemo[id]={x:pa.x+c.g.x,y:pa.y+c.g.y};};
  const topLayer=id=>{let c=cells[id],k=0;while(c&&k++<50){if(layerOfCell[c.id])return layerOfCell[c.id];c=cells[c.parent];}return p.layers[0].id;};
  const map={};const groups=new Set();
  for(const id of order){const c=cells[id];if(!c.vertex||!c.g)continue;if(cells[c.parent]?.edge)continue;const st=c.style;const a=abs(id);const label=htmlText(c.value);
    if((st._group||st.group)&&!label){groups.add(id);continue;}
    const shp=st.shape||st._first||'';let n;const base={id:uid(),x:Math.round(a.x),y:Math.round(a.y),w:Math.round(c.g.w)||80,h:Math.round(c.g.h)||40,rot:+st.rotation||0,label,data:{},layer:topLayer(id)};
    if(c.tip)base.data.notes=htmlText(c.tip);
    if(st._swimlane||st.swimlane||st.container==='1'||shp==='swimlane'){const nl=base.label.indexOf('\n');const ztag=nl>0?base.label.slice(nl+1).trim():'';if(nl>0)base.label=base.label.slice(0,nl).trim();n=Object.assign(base,{kind:'container',type:st.dashed==='1'?'group':'zone',style:Object.assign(defaultStyle('container'),{color:dioCol(st.strokeColor,'#64748b')==='none'?'#64748b':dioCol(st.strokeColor,'#64748b'),dash:st.dashed==='1'?'8 6':''},ztag?{tag:ztag}:{})});}
    else if(shp==='image'||st.image){const src=st.image||'';if(/^data:image\//.test(src)){n=Object.assign(base,{kind:'image',type:'image',src:src.includes(';base64')?src:src.replace(/^data:(image\/[\w.+-]+),(?!%3C|%3c|<)/,'data:$1;base64,'),style:defaultStyle('image')});}
      else n=Object.assign(base,{kind:'shape',type:'rect',label:label||'image',style:Object.assign(defaultStyle('shape'),{dash:'4 4'})});}
    else{const sname=DIO_SHAPE[shp]||DIO_SHAPE[st._first]||(st._ellipse?'ellipse':st._rhombus?'diamond':st._text||shp==='text'?'text':st._triangle?'triangle':null);
      const netHint=!sname&&/mxgraph\.(cisco|network|aws|azure|gcp|veeam|citrix|kubernetes|rack|office|mscae)/i.test(shp)?shp.split('.').pop():null;
      const gi=netHint?guessItem(netHint.replace(/_/g,' ')):null;
      if(gi&&gi.id!=='i_compute_server'||netHint&&/server/i.test(netHint)){const sz=Math.max(40,Math.min(base.w,base.h,96));n=Object.assign(base,{kind:'icon',type:gi.type,w:sz,h:sz,x:Math.round(a.x+(base.w-sz)/2),y:Math.round(a.y+(base.h-sz)/2),style:Object.assign(defaultStyle('icon'),clone(gi.style))});}
      else{const t=sname||(st.rounded==='1'?'rounded':'rect');n=Object.assign(base,{kind:'shape',type:t,style:Object.assign(defaultStyle('shape'),{
        fill:t==='text'?'none':dioCol(st.fillColor,'auto'),stroke:t==='text'?'none':dioCol(st.strokeColor,'auto'),text:dioCol(st.fontColor,'auto'),fs:+st.fontSize||13,sw:st.strokeWidth?+st.strokeWidth:1.5,dash:st.dashed==='1'?'8 6':'',
        bold:!!(+st.fontStyle&1),italic:!!(+st.fontStyle&2),underline:!!(+st.fontStyle&4),align:st.align==='left'||st.align==='right'?st.align:'center',valign:st.verticalAlign==='top'?'top':st.verticalAlign==='bottom'?'bottom':'middle',opacity:st.opacity?+st.opacity/100:1})});}}
    if(n.kind==='icon'||n.kind==='container')Object.assign(n.style,{fs:+st.fontSize||n.style.fs});map[id]=n;p.nodes.push(n);}
  p.nodes.sort((a,b)=>(a.kind==='container'?0:1)-(b.kind==='container'?0:1));
  const side=(x,y)=>x==null?'auto':+x===0?'w':+x===1?'e':+y===0?'n':+y===1?'s':'auto';
  for(const id of order){const c=cells[id];if(!c.edge)continue;const st=c.style;const g=c.g;const off=abs(c.parent);
    const pt=as=>{const m=g&&g.el.querySelector(`:scope > mxPoint[as="${as}"]`);return m?{x:Math.round(+m.getAttribute('x')+off.x),y:Math.round(+m.getAttribute('y')+off.y)}:{x:0,y:0};};
    const s=map[c.source]?{id:map[c.source].id,port:side(st.exitX,st.exitY)}:pt('sourcePoint'),t=map[c.target]?{id:map[c.target].id,port:side(st.entryX,st.entryY)}:pt('targetPoint');
    const pts=g?[...g.el.querySelectorAll(':scope > Array[as="points"] > mxPoint')].map(m=>({x:Math.round(+m.getAttribute('x')+off.x),y:Math.round(+m.getAttribute('y')+off.y)})):[];
    const route=/orthogonal|elbow|entityRelation|isometric/.test(st.edgeStyle||'')?'ortho':st.curved==='1'?'curved':'straight';
    const kids=order.map(k=>cells[k]).filter(k=>k.parent===id&&k.vertex).map(k=>htmlText(k.value)).filter(Boolean);
    p.edges.push({id:uid(),s,t,route,pts,label:[htmlText(c.value),...kids].filter(Boolean).join('\n'),style:{stroke:dioCol(st.strokeColor,'auto'),sw:st.strokeWidth?+st.strokeWidth:1.75,dash:st.dashed==='1'?(st.dashPattern?st.dashPattern.replace(/\s+/g,' '):'8 6'):'',start:DIO_ARROW[st.startArrow]??'none',end:st.endArrow?(DIO_ARROW[st.endArrow]??'arrow'):'arrow',flow:st.flowAnimation==='1',fs:+st.fontSize||11,text:dioCol(st.fontColor,'auto')},data:{},layer:topLayer(id)});
    const e=p.edges[p.edges.length-1];if(st.endFill==='0'&&e.style.end==='diamond')e.style.end='odiamond';if(st.endFill==='0'&&e.style.end==='arrow')e.style.end='triangle';}
  return p;}
// XML attribute escape.
const xa=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/\n/g,'&#xa;');
// A node rendered as a stand-alone SVG data URI, for draw.io export of icons and other custom
// shapes. The ";base64" marker is left out because draw.io styles use ";" as their separator;
// draw.io reads this form.
function nodeAsSvgData(n,p){const m=resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n.w} ${n.h}" width="${n.w}" height="${n.h}">`+nodeMarkup(Object.assign(clone(n),{x:0,y:0,rot:0,label:'',data:{}}),p,true)+`</svg>`);return'data:image/svg+xml,'+btoa(unescape(encodeURIComponent(m)));}
// VisionChart shape types -> draw.io style fragments (the reverse of DIO_SHAPE).
const SHAPE_DIO={rect:'rounded=0',interactor:'rounded=0',external:'rounded=0',rounded:'rounded=1',terminator:'rounded=1;arcSize=50',ellipse:'ellipse',circle:'ellipse',process:'ellipse',step:'ellipse',diamond:'rhombus',triangle:'triangle',hexagon:'shape=hexagon;perimeter=hexagonPerimeter2',preparation:'shape=hexagon;perimeter=hexagonPerimeter2',
  octagon:'shape=mxgraph.basic.octagon2',parallelogram:'shape=parallelogram',trapezoid:'shape=trapezoid',cylinder:'shape=cylinder3',cloud:'ellipse;shape=cloud',document:'shape=document',multidoc:'shape=document',note:'shape=note',callout:'shape=callout',arrowR:'shape=singleArrow',chevron:'shape=step',star:'shape=mxgraph.basic.star',plus:'shape=cross',cube:'shape=cube',
  predefined:'shape=process',manual:'shape=manualInput',delay:'shape=delay',offpage:'shape=offPageConnector',card:'shape=card',actor:'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top',datastore:'shape=partialRectangle;top=1;bottom=1;left=1;right=0',text:'text'};
const ARROW_DIO={none:'none',arrow:'classic',open:'open',triangle:'block;endFill=0',diamond:'diamond',odiamond:'diamond;endFill=0',circle:'oval',ocircle:'oval;endFill=0',bar:'dash',crow:'ERmany',one:'ERmandOne'};
// Export every page as a draw.io file: layers, shapes (custom shapes and icons as embedded SVG
// images), containers and connectors with routing, waypoints and arrows. Theme colours are
// resolved to fixed values because draw.io has no theme variables.
function exportDrawio(){const cs=getComputedStyle(document.documentElement);const rv=(v,auto)=>!v||v==='auto'?cs.getPropertyValue('--d-'+auto).trim():v;
  const pages=doc.pages.map(p=>{let x=`<diagram id="${xa(p.id)}" name="${xa(p.name)}"><mxGraphModel dx="0" dy="0" grid="1" gridSize="${p.settings.gridSize||20}" guides="1" page="0" math="0" shadow="0"><root><mxCell id="0"/>`;
    p.layers.forEach((l,i)=>x+=`<mxCell id="${i?xa(l.id):'1'}" value="${xa(l.name)}" parent="0"${l.visible===false?' visible="0"':''}/>`);const lid=id=>{const i=p.layers.findIndex(l=>l.id===id);return i>0?xa(p.layers[i].id):'1';};
    for(const n of p.nodes){const s=n.style;let st;const font=`fontColor=${rv(s.text,'text')};fontSize=${s.fs||12};`;
      if(n.kind==='shape'&&!CUSTOM_SHAPES.has(n.type)){st=(SHAPE_DIO[n.type]||'rounded=0')+`;whiteSpace=wrap;html=1;fillColor=${s.fill==='none'?'none':rv(s.fill,'fill')};strokeColor=${s.stroke==='none'?'none':rv(s.stroke,'stroke')};strokeWidth=${s.sw??1.5};`+(s.dash?'dashed=1;':'')+font+`fontStyle=${(s.bold?1:0)|(s.italic?2:0)|(s.underline?4:0)};align=${s.align||'center'};verticalAlign=${s.valign||'middle'};`+(s.rx&&n.type==='rect'?`rounded=1;arcSize=${Math.round(s.rx/Math.min(n.w,n.h)*100)};absoluteArcSize=0;`:'')+(s.flipH?'flipH=1;':'')+(s.flipV?'flipV=1;':'')+(s.shadow?'shadow=1;':'');}
      else if(n.kind==='container')st=`rounded=1;arcSize=3;container=1;collapsible=0;whiteSpace=wrap;html=1;fillColor=${s.color};opacity=${Math.round((s.fillOp??.05)*100+10)};strokeColor=${s.color};`+(s.dash?'dashed=1;':'')+`verticalAlign=top;align=left;spacingLeft=10;fontStyle=1;`+font;
      else st=`shape=image;html=1;imageAspect=0;aspect=fixed;verticalLabelPosition=bottom;verticalAlign=top;image=${nodeAsSvgData(n,p)};`+font+'fontStyle=1;';
      if(n.rot)st+=`rotation=${n.rot};`;const val=n.kind==='table'?'':n.kind==='container'&&s.tag?`${esc(n.label)}<br>${esc(s.tag)}`:n.label;
      x+=`<mxCell id="${xa(n.id)}" value="${xa(val)}" style="${xa(st)}" vertex="1" parent="${lid(n.layer)}"><mxGeometry x="${Math.round(n.x)}" y="${Math.round(n.y)}" width="${Math.round(n.w)}" height="${Math.round(n.h)}" as="geometry"/></mxCell>`;}
    for(const e of p.edges){const s=e.style;let st=(e.route==='ortho'?'edgeStyle=orthogonalEdgeStyle;rounded=1;':e.route==='curved'?'curved=1;':'')+`html=1;strokeColor=${rv(s.stroke,'edge')};strokeWidth=${s.sw||1.75};endArrow=${ARROW_DIO[s.end]||'classic'};startArrow=${ARROW_DIO[s.start]||'none'};`+(s.dash?`dashed=1;dashPattern=${s.dash};`:'')+(s.flow?'flowAnimation=1;':'')+`fontColor=${rv(s.text,'text')};fontSize=${s.fs||11};`;
      const P={n:[.5,0],e:[1,.5],s:[.5,1],w:[0,.5]};if(e.s.port&&P[e.s.port])st+=`exitX=${P[e.s.port][0]};exitY=${P[e.s.port][1]};exitDx=0;exitDy=0;`;if(e.t.port&&P[e.t.port])st+=`entryX=${P[e.t.port][0]};entryY=${P[e.t.port][1]};entryDx=0;entryDy=0;`;
      const lbl=[e.label,e.data?.proto].filter(Boolean).join('\n');
      x+=`<mxCell id="${xa(e.id)}" value="${xa(lbl)}" style="${xa(st)}" edge="1" parent="${lid(e.layer)}"${e.s.id?` source="${xa(e.s.id)}"`:''}${e.t.id?` target="${xa(e.t.id)}"`:''}><mxGeometry relative="1" as="geometry">${!e.s.id?`<mxPoint x="${e.s.x}" y="${e.s.y}" as="sourcePoint"/>`:''}${!e.t.id?`<mxPoint x="${e.t.x}" y="${e.t.y}" as="targetPoint"/>`:''}${e.pts.length?`<Array as="points">${e.pts.map(q=>`<mxPoint x="${Math.round(q.x)}" y="${Math.round(q.y)}"/>`).join('')}</Array>`:''}</mxGeometry></mxCell>`;}
    return x+`</root></mxGraphModel></diagram>`;});
  return`<mxfile host="VisionChart" type="device">${pages.join('')}</mxfile>`;}

/* CSV inventory import */
// RFC 4180 CSV parser: quoted fields, doubled quotes and newlines inside quotes.
function parseCSV(t){const rows=[];let row=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c==='"'){if(t[i+1]==='"'){f+='"';i++;}else q=false;}else f+=c;}else if(c==='"')q=true;else if(c===','){row.push(f);f='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;row.push(f);rows.push(row);row=[];f='';}else f+=c;}if(f||row.length){row.push(f);rows.push(row);}return rows.filter(r=>r.some(x=>x.trim()));}
// Asset inventory CSV -> new page. Columns are matched by name with common synonyms (Name /
// Device, Hostname / FQDN, OS / Model…). Rows are grouped into one zone per Zone value (or per
// VLAN), zones are laid out in rows of three, and "Connects to" (names or hostnames separated by
// ; or |) becomes plain links. A zone name that contains a CIDR also sets the zone's tag.
function importCSV(text,name){const rows=parseCSV(text);if(rows.length<2)throw new Error('the CSV needs a header row and at least one data row');const H=rows[0].map(h=>h.trim().toLowerCase());
  const col=(...ks)=>{for(const k of ks){const i=H.indexOf(k);if(i>=0)return i;}for(const k of ks){const i=H.findIndex(h=>h.includes(k));if(i>=0)return i;}return -1;};
  const C={label:col('label','name','device','asset'),type:col('type','kind','role','category'),host:col('hostname','host','fqdn'),ip:col('ip','ip address','address'),vlan:col('vlan'),os:col('os','os / model','model','platform'),owner:col('owner','team'),crit:col('criticality','crit','priority'),zone:col('zone','segment','subnet','network','site'),links:col('connects to','connections','links','uplink','peers'),notes:col('notes','description','comment'),attack:col('att&ck','attack','technique')};
  if(C.label<0&&C.host<0)throw new Error('no Label/Name or Hostname column');
  const p=newPage(name||'Imported inventory');doc.pages.push(p);doc.active=doc.pages.length-1;sel.clear();
  const v=(r,k)=>C[k]>=0?(r[C[k]]||'').trim():'';const groups={};const nodes=[];
  rows.slice(1).forEach(r=>{const label=v(r,'label')||v(r,'host');if(!label)return;const it=guessItem(label+' '+v(r,'type'),v(r,'type'));const n=makeNode(it,0,0);n.layer=p.activeLayer;n.label=label;
    const cr=v(r,'crit').toLowerCase();n.data={host:v(r,'host'),ip:v(r,'ip'),vlan:v(r,'vlan'),os:v(r,'os'),owner:v(r,'owner'),crit:['low','medium','high','critical'].includes(cr)?cr:'',notes:v(r,'notes'),attack:v(r,'attack'),show:!!(v(r,'host')||v(r,'ip'))};
    n._links=v(r,'links');const z=v(r,'zone')||(v(r,'vlan')?'VLAN '+v(r,'vlan'):'Unzoned');(groups[z]=groups[z]||[]).push(n);nodes.push(n);});
  if(!nodes.length)throw new Error('no rows with a name');
  const zk=Object.keys(groups);let gx=40,gy=40,rowH=0,col_=0;const perRow=Math.min(3,zk.length);
  zk.forEach((z,zi)=>{const ns=groups[z];const cols=Math.min(4,ns.length),rws=Math.ceil(ns.length/cols);const W=cols*130+40,Hh=rws*130+60;
    const zn=makeNode(LIB.find(i=>i.id==='z_zone'),0,0);Object.assign(zn,{x:gx,y:gy,w:W,h:Hh,label:z,layer:p.activeLayer});zn.style.color=CB_PAL[zi%CB_PAL.length];const c=cidrOf(z);if(c){zn.style.tag=z.match(/\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}/)[0];zn.data={cidr:zn.style.tag};}
    p.nodes.unshift(zn);ns.forEach((n,i)=>{n.x=gx+20+(i%cols)*130+33;n.y=gy+50+Math.floor(i/cols)*130;});
    rowH=Math.max(rowH,Hh);col_++;gx+=W+60;if(col_>=perRow){col_=0;gx=40;gy+=rowH+60;rowH=0;}});
  const byName={};nodes.forEach(n=>{byName[n.label.toLowerCase()]=n;if(n.data.host)byName[n.data.host.toLowerCase()]=n;});
  nodes.forEach(n=>{String(n._links||'').split(/[;|]/).map(s=>s.trim().toLowerCase()).filter(Boolean).forEach(k=>{const t=byName[k];if(t&&t!==n&&!p.edges.some(e=>(e.s.id===n.id&&e.t.id===t.id)||(e.s.id===t.id&&e.t.id===n.id))){const e=makeEdge({id:n.id,port:'auto'},{id:t.id,port:'auto'});e.style.end='none';e.layer=p.activeLayer;p.edges.push(e);}});delete n._links;p.nodes.push(n);});
  commit();refreshAll();requestAnimationFrame(()=>fit());toast(`Imported ${nodes.length} assets into ${zk.length} zone${zk.length>1?'s':''}`);}
function openImportCSV(){openDialog('Import asset inventory (CSV)',`<p class="muted" style="margin:0">One row per asset. Recognised columns: <span class="mono">Name, Type, Hostname, IP, VLAN, OS, Owner, Criticality, Zone, Connects to, Notes</span>. Rows are grouped into zones and “Connects to” (separate names with <span class="mono">;</span>) becomes links. VisionChart’s own inventory export imports as-is.</p>
  <textarea id="csvIn" class="mono" rows="10" aria-label="CSV text">Name,Type,Hostname,IP,VLAN,Zone,Criticality,Owner,Connects to
Edge firewall,firewall,fw01,10.0.0.1,,Perimeter 10.0.0.0/24,critical,NetOps,core-sw
core-sw,switch,core-sw,10.0.10.2,10,Core 10.0.10.0/24,high,NetOps,pve01;nas01
pve01,hypervisor,pve01,10.0.10.11,10,Core 10.0.10.0/24,high,Lab,
nas01,nas,nas01,10.0.10.20,10,Core 10.0.10.0/24,high,Lab,
SIEM,siem,siem01,10.0.20.5,20,Security 10.0.20.0/24,critical,SecOps,pve01</textarea>`,`<button class="btn" id="csvFile">Choose file…</button><button class="btn" data-x>Cancel</button><button class="btn primary" id="csvGo">Import</button>`);
  $('#csvIn').addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});$('#csvFile').onclick=()=>{closeDialog();fileAny.click();};$('#csvGo').onclick=()=>{const t=$('#csvIn').value;closeDialog();try{importCSV(t,'Imported inventory');}catch(err){toast('Couldn’t import: '+err.message);}};}

/* Mermaid flowchart import */
// Mermaid flowchart -> shapes and connectors. Supports node shapes ([ ] ( ) (( )) {{ }} [( )] …),
// the common link operators (--> --- -.-> ==> <--> --o --x) with |labels|, and subgraphs, which
// become zones around their members after the layered auto layout. Styling lines (classDef,
// style, click…) are ignored. Nodes written without a shape bracket whose names look like
// infrastructure become icons (GUESS patterns).
function buildFromMermaid(txt,newPg){if(newPg){doc.pages.push(newPage('Imported Mermaid'));doc.active=doc.pages.length-1;sel.clear();renderPages();}
  const p=pg();const nodes={},made=[],subs=[];let cur=null;const c=viewCenter();
  const shapeFor=o=>({'((':'circle','([':'terminator','[(':'cylinder','{{':'hexagon','{':'diamond','(':'rounded','[/':'parallelogram','[\\':'parallelogram','>':'callout','[':'rect'})[o]||'rect';
  const node=(id,open,label)=>{let n=nodes[id];if(!n){const lab=(label??id).replace(/^"|"$/g,'').replace(/<br\s*\/?>/g,'\n');const gi=guessItem(lab,null);const iconish=GUESS.some(([re])=>re.test(lab.toLowerCase()));
      n=iconish&&!open?makeNode(gi,c.x,c.y):makeNode(LIB.find(i=>i.id==='s_rect_basic'),c.x,c.y);if(open&&n.kind==='shape')n.type=shapeFor(open);n.label=lab;nodes[id]=n;made.push(n);p.nodes.push(n);}
    else if(label!=null){n.label=label.replace(/^"|"$/g,'').replace(/<br\s*\/?>/g,'\n');if(open&&n.kind==='shape')n.type=shapeFor(open);}if(cur)cur.ids.add(n.id);return n;};
  const NODE=String.raw`([A-Za-z0-9_\-.]+)\s*(?:(\(\(|\(\[|\[\(|\{\{|\[\/|\[\\|\{|\(|\[|>)\s*(.*?)\s*(?:\)\)|\]\)|\)\]|\}\}|\/\]|\\\]|\}|\)|\]))?`;
  const EDGE=new RegExp('^'+NODE+String.raw`\s*(-->|---|-\.->|-\.-|==>|===|--o|--x|<-->)\s*(?:\|([^|]*)\|\s*)?`+NODE+'\\s*;?$');const NDEF=new RegExp('^'+NODE+'\\s*;?$');
  for(let raw of txt.split('\n')){let l=raw.replace(/%%.*$/,'').trim();if(!l||/^(flowchart|graph)\b/.test(l)||/^(classDef|class|style|linkStyle|click)\b/.test(l))continue;
    let m=l.match(/^subgraph\s+([^\[\s]+)(?:\s*\[\s*"?(.*?)"?\s*\])?/);if(m){cur={id:m[1],label:(m[2]||m[1]).replace(/^"|"$/g,''),ids:new Set()};subs.push(cur);continue;}if(l==='end'){cur=null;continue;}
    m=l.match(EDGE);if(m){const a=node(m[1],m[2],m[3]||null),b=node(m[6],m[7],m[8]||null);const e=makeEdge({id:a.id,port:'auto'},{id:b.id,port:'auto'},{label:m[5]?m[5].replace(/^"|"$/g,''):''});const op_=m[4];
      e.style.end=/>|o|x/.test(op_.slice(-1))?'arrow':'none';if(op_==='<-->')e.style.start='arrow';if(op_.includes('.'))e.style.dash='4 4';if(op_.startsWith('=='))e.style.sw=3;p.edges.push(e);continue;}
    m=l.match(NDEF);if(m&&(m[2]||!/^(direction|end|subgraph)\b/.test(l)))node(m[1],m[2],m[3]||null);}
  if(!made.length){toast('No Mermaid nodes found');return;}
  sel=new Set(made.map(n=>n.id));autoLayout('layered','LR');
  subs.forEach((s,i)=>{const ns=made.filter(n=>s.ids.has(n.id));if(!ns.length)return;const b=unionBox(ns.map(labelBox));const z=makeNode(LIB.find(x=>x.id==='z_zone'),0,0);Object.assign(z,{x:Math.round(b.x-30),y:Math.round(b.y-46),w:Math.round(b.w+60),h:Math.round(b.h+76),label:s.label});z.style.color=CB_PAL[i%CB_PAL.length];p.nodes.unshift(z);});
  sel.clear();commit();refreshAll();requestAnimationFrame(()=>fit());toast(`Built ${made.length} shapes from Mermaid`);}
// Text import also accepts Mermaid: anything that starts with flowchart / graph goes to
// buildFromMermaid.
const _bft0=buildFromText;buildFromText=function(txt,newPg){if(/^\s*(flowchart|graph)\b/m.test(txt))return buildFromMermaid(txt,newPg);return _bft0(txt,newPg);};

/* ---------- find & replace ---------- */
// Find & replace (replaces f_ui.js's find dialog). Replace works on labels only (shape, table cell
// and connector labels), literally (the query is escaped, not a regular expression), on this page
// or all pages, optionally case-sensitive, as one undo step.
openFind=function(){const d=openDialog('Find & replace',`<div class="fld"><span>Find</span><input id="findD" type="text" placeholder="Hostname, IP, label, ATT&CK ID" aria-label="Find"></div><div class="fld"><span>Replace labels with</span><input id="replD" type="text" placeholder="Leave empty to only find" aria-label="Replace with"></div>
  <label class="chk"><input type="checkbox" id="replAll"> All pages</label><label class="chk"><input type="checkbox" id="replCase"> Match case</label><p class="muted" style="margin:0" id="findMsg">Find searches labels, hostnames, IPs, VLANs, owners, notes and technique IDs. Replace changes shape, table cell and connector labels.</p>`,
  `<button class="btn" data-x>Close</button><button class="btn" id="replGo">Replace all</button><button class="btn primary" id="findGo">Find next</button>`,'sm');
  const i=$('#findD'),r=$('#replD');i.focus();[i,r].forEach(x=>x.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter')$('#findGo').click();if(e.key==='Escape')closeDialog();}));
  $('#findGo').onclick=()=>findNext(i.value);
  $('#replGo').onclick=()=>{const q=i.value;if(!q)return;const cs=$('#replCase').checked;const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),cs?'g':'gi');let k=0;const pages=$('#replAll').checked?doc.pages:[pg()];
    const rep=s=>{if(!s)return s;const t=String(s).replace(re,()=>{k++;return r.value;});return t;};
    for(const p of pages){for(const n of p.nodes){n.label=rep(n.label);if(n.cells)n.cells=n.cells.map(row=>row.map(rep));}for(const e of p.edges)e.label=rep(e.label);}
    if(k){commit();refreshAll();}$('#findMsg').textContent=k?`Replaced ${k} occurrence${k>1?'s':''}.`:'No matches in labels.';toast(k?`Replaced ${k}`:'No matches');};};

/* ---------- export extensions ---------- */
// A copy of page p holding only the selection and the connectors between selected shapes, for
// "Selection only" exports.
function selectionPage(p){const ids=new Set(sel);const ns=p.nodes.filter(n=>ids.has(n.id));const nid=new Set(ns.map(n=>n.id));const es=p.edges.filter(e=>ids.has(e.id)||(e.s.id&&e.t.id&&nid.has(e.s.id)&&nid.has(e.t.id)));return Object.assign({},p,{nodes:ns,edges:es.filter(e=>(!e.s.id||nid.has(e.s.id))&&(!e.t.id||nid.has(e.t.id)))});}
// exportSVG options added here: selection (export only the selection) and fonts (embed the
// app's @font-face rules, about 170 KB, so the SVG renders identically elsewhere).
const _exs0=exportSVG;exportSVG=function(p=pg(),opt={}){if(opt.selection&&sel.size)p=selectionPage(p);let s=_exs0(p,opt);if(opt.fonts){const fc=document.getElementById('pbFonts')?.textContent||'';s=s.replace(/^(<svg[^>]*>)/,`$1<defs><style>${fc}</style></defs>`);}return s;};
// PNG export, replacing g_tpl.js's: always embeds the fonts so text in the image uses IBM Plex,
// and can export the selection only.
exportPNG=function(scale=2,transparent=false,selection=false){return new Promise((res,rej)=>{const s=exportSVG(pg(),{transparent,selection,fonts:true});const W=+s.match(/width="(\d+)"/)[1],H=+s.match(/height="(\d+)"/)[1];
  const img=new Image();const url=URL.createObjectURL(new Blob([s],{type:'image/svg+xml'}));img.onload=()=>{const c=document.createElement('canvas');const sc=Math.min(scale,8000/Math.max(W,H));c.width=Math.round(W*sc);c.height=Math.round(H*sc);const x=c.getContext('2d');x.scale(sc,sc);x.drawImage(img,0,0);URL.revokeObjectURL(url);c.toBlob(bl=>bl?res(bl):rej(new Error('png')),'image/png');};img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('svg'));};img.src=url;});};
// Export dialog, replacing g_tpl.js's: adds draw.io, print / save as PDF (standalone only), and
// the options selection only, embed fonts in SVG and light colours (ignore the dark theme).
openExport=function(){
  const dl=!!DL||STANDALONE;const B=(id,l)=>`<button class="btn${id.endsWith('dl')?' primary':''}" data-ex="${id}">${l}</button>`;
  const cards=[['png','PNG image','Raster for slides, tickets and chat. Fonts are embedded.',[dl&&B('png-dl','Download'),B('png-view','Preview')]],['svg','SVG vector','Crisp at any size. Opens in browsers, Figma and Inkscape.',[dl&&B('svg-dl','Download'),B('svg-copy','Copy')]],
    ['json','VisionChart file (.json)','Every page, layer and data field. Re-open with File → Open.',[dl&&B('json-dl','Download'),B('json-copy','Copy')]],['dio','draw.io file (.drawio)','Opens in diagrams.net / draw.io. Shapes and connectors stay editable; icons come across as images.',[dl&&B('dio-dl','Download'),B('dio-copy','Copy XML')]],
    ['csv','Asset inventory (.csv)','Hostnames, IPs, VLANs, criticality and tags for every page. Imports back with File → Import CSV.',[dl&&B('csv-dl','Download'),B('csv-copy','Copy')]],
    ['mmd','Mermaid flowchart','Paste into Markdown, GitHub, Notion or Confluence. Zones become subgraphs.',[dl&&B('mmd-dl','Download .md'),B('mmd-copy','Copy')]],['md','Markdown report','Inventory, STRIDE flags, ATT&CK list and a Mermaid diagram per page.',[dl&&B('md-dl','Download'),B('md-copy','Copy')]],
    ...(STANDALONE?[['print','Print or save as PDF','Uses your browser’s print dialog. Choose “Save as PDF” there.',[B('print-cur','This page'),B('print-all','All pages')]]]:[])];
  openDialog('Export',`<div class="exgrid">${cards.map(([k,t,d,bs])=>`<div class="excard"><b>${t}</b><p>${d}</p><div class="acts">${bs.filter(Boolean).join('')}</div></div>`).join('')}</div>
    <div class="row3" style="max-width:640px"><label class="chk"><input type="checkbox" id="exTrans"> Transparent background</label><label class="chk"><input type="checkbox" id="exSel"${sel.size?'':' disabled'}> Selection only</label><label class="chk"><input type="checkbox" id="exFonts"> Embed fonts in SVG (+170 KB)</label><label class="chk"><input type="checkbox" id="exLight"> Light colours (ignore theme)</label></div>
    <label class="chk" style="max-width:200px">PNG scale <select id="exScale" style="width:80px"><option value="1">1×</option><option value="2" selected>2×</option><option value="3">3×</option><option value="4">4×</option></select></label>
    <div id="exPrev" hidden><img id="pngPrev" alt="PNG preview of the current page"><p class="muted" style="margin:6px 0 0">${dl?'':'Right-click the image to save it. '}Exports the current page.</p></div>
    <textarea id="exText" class="mono" rows="6" hidden aria-label="Export text"></textarea>${dl?'':'<p class="muted" style="margin:0">File downloads aren’t available in this view, so use Copy or the preview image.</p>'}`,'');
  const name=slug(doc.title)+(doc.pages.length>1?'-'+slug(pg().name):'');
  $('.dlg .body').addEventListener('click',async e=>{const b=e.target.closest('[data-ex]');if(!b)return;const a=b.dataset.ex;window._exportLight=$('#exLight').checked;const tr=$('#exTrans').checked,sc=+$('#exScale').value,sl=$('#exSel').checked,fo=$('#exFonts').checked;
    try{if(a==='png-dl')offer(name+'.png',await exportPNG(sc,tr,sl));
      else if(a==='png-view'){const bl=await exportPNG(sc,tr,sl);$('#pngPrev').src=URL.createObjectURL(bl);$('#exPrev').hidden=false;}
      else if(a==='svg-dl')offer(name+'.svg',exportSVG(pg(),{transparent:tr,selection:sl,fonts:fo}));else if(a==='svg-copy')copyText(exportSVG(pg(),{transparent:tr,selection:sl,fonts:fo}),'SVG');
      else if(a==='json-dl')offer(slug(doc.title)+'.visionchart.json',JSON.stringify(doc,null,1));else if(a==='json-copy')copyText(JSON.stringify(doc),'Diagram JSON');
      else if(a==='dio-dl')offer(slug(doc.title)+(STANDALONE?'.drawio':'.drawio.txt'),exportDrawio());else if(a==='dio-copy')copyText(exportDrawio(),'draw.io XML');
      else if(a==='csv-dl')offer(slug(doc.title)+'-inventory.csv',exportCSV());else if(a==='csv-copy')copyText(exportCSV(),'Inventory CSV');
      else if(a==='mmd-dl')offer(name+'.mermaid.md','```mermaid\n'+exportMermaid()+'\n```\n');else if(a==='mmd-copy')copyText(exportMermaid(),'Mermaid');
      else if(a==='md-dl')offer(slug(doc.title)+'-report.md',exportMarkdown());else if(a==='md-copy')copyText(exportMarkdown(),'Markdown report');
      else if(a==='print-cur'){closeDialog();printDiagram(false);}else if(a==='print-all'){closeDialog();printDiagram(true);}}
    catch(err){toast('Export failed: '+(err.message||err));}});
};
// Print the current page or all pages through the browser's print dialog ("Save as PDF" there
// gives a PDF). Each page is printed from its exported SVG in a temporary #printArea that the
// print stylesheet shows instead of the app.
function printDiagram(all){const old=document.getElementById('printArea');if(old)old.remove();
  const area=document.createElement('div');area.id='printArea';const pages=all?doc.pages:[pg()];area.innerHTML=pages.map(p=>`<section><h2>${esc(p.name)}</h2>${exportSVG(p,{transparent:true})}</section>`).join('');document.body.appendChild(area);document.body.classList.add('printing');
  // The print layout stays until afterprint (Chrome 63, Firefox 6, Safari 13), or failing that the next press or key in the app.
  // No timer: print() returns before printing ends in some browsers (iOS Safari), and a timed clean-up would print the app instead.
  let gone=false;const done=()=>{if(gone)return;gone=true;area.remove();if(!document.getElementById('printArea'))document.body.classList.remove('printing');
    window.removeEventListener('afterprint',done);window.removeEventListener('pointerdown',done,true);window.removeEventListener('keydown',done,true);};
  window.addEventListener('afterprint',done);
  setTimeout(()=>{try{window.print();}catch(_){toast('Printing isn’t available here');done();return;}
    setTimeout(()=>{if(gone)return;window.addEventListener('pointerdown',done,true);window.addEventListener('keydown',done,true);},0);},60);}

/* ---------- menus ---------- */
// Menubar additions: File (open any supported file, import CSV, saved copies, print), Edit (find
// & replace), View (line jumps, rulers, mouse-wheel behaviour, colour by), Arrange (wrap in zone,
// fit zone), Insert (tables) and Reports (check diagram).
(function(){const fl=MENUS[0][1],vw=MENUS[2][1],ar=MENUS[3][1],ins=MENUS[4][1],rp=MENUS[5][1],ed=MENUS[1][1];
  MENUS[0][1]=()=>{const a=fl().map(x=>x.l==='Open file…'?Object.assign({},x,{l:'Open file… (VisionChart, draw.io, CSV)',a:()=>fileAny.click()}):x);const i=a.findIndex(x=>x.l==='Import image…');
    a.splice(i,0,{l:'Import CSV inventory…',a:openImportCSV});const j=a.findIndex(x=>x.l==='Save in this browser');a.splice(j+1,0,{l:'Save a copy in this browser…',a:saveCopy},{l:'Open a saved copy…',a:openSaved});
    if(STANDALONE)a.push({l:'Print…',k:'Ctrl+P',a:()=>printDiagram(false)});return a;};
  MENUS[1][1]=()=>{const a=ed();const i=a.findIndex(x=>x.l==='Find…');if(i>=0)a[i]=Object.assign({},a[i],{l:'Find & replace…'});return a;};
  MENUS[2][1]=()=>{const a=vw();const i=a.findIndex(x=>x.l==='Smart guides')+1;a.splice(i,0,{l:'Line jumps',ck:()=>!!pg().settings.jumps,a:()=>{pg().settings.jumps=!pg().settings.jumps;commit();requestRender();renderProps();}},{l:'Rulers',ck:()=>showRulers,a:()=>{showRulers=!showRulers;LS.set('patchbay.rulers',showRulers?'1':'0');requestRender();}},
      {l:'Scroll wheel zooms (mouse)',ck:()=>wheelZoom,a:()=>{wheelZoom=!wheelZoom;LS.set('patchbay.wheel',wheelZoom?'zoom':'pan');toast(wheelZoom?'Mouse wheel zooms; touchpad two-finger scroll still pans':'Scrolling pans; pinch or Ctrl+scroll zooms');}},'-',{h:'Colour shapes by'},
      ...COLORBY.map(([k,l])=>({l:k?l:'Nothing',ck:()=>(pg().settings.colorBy||'')===k,a:()=>{pg().settings.colorBy=k;commit();requestRender();renderProps();}})));return a;};
  MENUS[3][1]=()=>{const a=ar();const i=a.findIndex(x=>x.l==='Group');a.splice(i,0,{l:'Wrap selection in zone',a:wrapInZone,dis:()=>!selNodes().some(n=>n.kind!=='container')},{l:'Fit zone to contents',a:fitZone,dis:()=>!selNodes().some(n=>n.kind==='container')});return a;};
  MENUS[4][1]=()=>{const a=ins();a.splice(2,0,{l:'Table',a:()=>insertAtCenter('t_table')},{l:'Firewall rule table',a:()=>insertAtCenter('t_fwrules')},{l:'IP plan table',a:()=>insertAtCenter('t_ipplan')});return a;};
  MENUS[5][1]=()=>[{l:'Check diagram',a:openCheck},'-',...rp()];})();
// Ctrl / Cmd + P prints (standalone only); Ctrl / Cmd + O opens a file.
window.addEventListener('keydown',e=>{if(isTyping(e.target))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'&&STANDALONE){e.preventDefault();printDiagram(false);}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o'){e.preventDefault();fileAny.click();}});
/* drag-and-drop files onto the canvas */
stage.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';}});
// Dropped images become image nodes; any other file goes through importText.
stage.addEventListener('drop',async e=>{const f=e.dataTransfer.files[0];if(!f)return;e.preventDefault();if(f.type.startsWith('image/'))readImage(f);else await importText(await f.text(),f.name);});

