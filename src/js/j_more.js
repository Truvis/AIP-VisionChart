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
pageMenu=function(i,x,y){const p=doc.pages[i];showMenu([{l:'Open',a:()=>switchPage(i),dis:()=>i===doc.active},{l:'Rename',a:()=>renamePage(i)},{l:'Duplicate',a:()=>{const c=freshIds(clone(p)),names=new Set(doc.pages.map(q=>q.name));c.id=uid();c.nodes.forEach(n=>{if(n.data&&n.data.link===p.id)n.data.link=c.id;});c.name+=' copy';for(let k=2,t=c.name;names.has(c.name);k++)c.name=`${t} ${k}`;doc.pages.splice(i+1,0,c);commit();switchPage(i+1);}},'-',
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
function resizeTable(n,R,Cn){const corners=holdCorners([n.id]),r0=n.cells.length,c0=n.cells[0].length;R=R??r0;Cn=Cn??c0;const rh=n.h/r0,cw=n.w/c0;n.cells=Array.from({length:R},(_,r)=>Array.from({length:Cn},(_,c)=>(n.cells[r]&&n.cells[r][c])||''));n.h=Math.round(rh*R);n.w=Math.round(cw*Cn);corners();}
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
function fitZone(){const zs=selNodes().filter(n=>n.kind==='container'&&n.type!=='rack');if(!zs.length)return toast('Select a zone');const corners=holdCorners(zs.map(z=>z.id));for(const z of zs){const zb=nodeBox(z);const kids=pg().nodes.filter(n=>n!==z&&!(n.kind==='container'&&nodeBox(n).w*nodeBox(n).h>=zb.w*zb.h)&&inside({...center(n),w:0,h:0},zb));
  if(!kids.length)continue;const b=unionBox(kids.map(labelBox));z.x=Math.round(b.x-30);z.y=Math.round(b.y-46);z.w=Math.round(b.w+60);z.h=Math.round(b.h+76);}corners();commit();requestRender();toast('Zone fitted to its contents');}

/* ---------- toolbar extensions ---------- */
// Toolbar additions. A selection of tables gets a table toolbar (header colour, cell fill, grid
// lines, text colour, font, add / remove row and column, banded rows, header row) followed by the
// generic tail (order, duplicate, delete…). Zones get "fit to contents", a multi-selection gets
// "wrap in a zone" and a linked shape gets "go to linked page".
const _ci0=ctxItems;ctxItems=function(){const ns=S1(),es=E1();let it=_ci0();const tail=it.findIndex(x=>x.id==='front');
  if(ns.length&&!es.length&&ns.every(n=>n.kind==='table')){const T=[];const Cc=(id,ic,title,key,auto,opts)=>{const v=common(ns,key);T.push({t:'pop',id,ic,title,pop:'color',arg:{scope:'n',key,auto,opts,title},bar:differ(ns,key)?'#999':resolveColor(v,auto)});};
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
// Inspector additions: a Table section for tables, a Drill-down link field on the shape Data tab, and Display options (line
// jumps, colour by) on the page tab.
const _rp0=renderProps;renderProps=function(){_rp0();const ns=selNodes(),es=selEdges(),body=$('#propBody');const mode=ns.length?'node':es.length?'edge':'page';const t=propTab[mode];
  if(mode==='node'&&t==='style'&&ns.every(n=>n.kind==='table')){const R=common(ns.map(n=>({r:n.cells.length})),'r'),C=common(ns.map(n=>({c:n.cells[0].length})),'c');
    const h=`<div class="sec"><h4>Table</h4><div class="row2"><div class="fld"><span>Rows</span><input type="number" data-s="n" data-k="tbl.rows" data-t="num" min="1" max="60" value="${R??''}"${R?'':' placeholder="Mixed"'}></div><div class="fld"><span>Columns</span><input type="number" data-s="n" data-k="tbl.cols" data-t="num" min="1" max="60" value="${C??''}"${C?'':' placeholder="Mixed"'}></div></div>
      ${chk('n','style.headerRow',ns,'Header row')}${chk('n','style.zebra',ns,'Banded rows')}<div class="row"><span class="lbl">Header</span>${sw('n','style.header',ns,CATPAL,{auto:false})}</div><div class="row"><span class="lbl">Cell fill</span>${sw('n','style.fill',ns,PAL,{none:true})}</div>
      <div class="row"><span class="lbl">Grid lines</span>${sw('n','style.stroke',ns,PAL,{none:true})}</div><div class="row"><span class="lbl">Align</span>${seg('n','style.align',ns,[['left','Left'],['center','Centre'],['right','Right']])}</div>
      <p class="muted" style="margin:0">Double-click a cell to edit it. Tab and Shift+Tab move between cells.</p></div>`;
    const first=body.querySelector('.sec');first?first.insertAdjacentHTML('afterend',h):body.insertAdjacentHTML('afterbegin',h);}
  if(mode==='node'&&t==='data'){const others=doc.pages.filter(p=>p!==pg());body.insertAdjacentHTML('beforeend',`<div class="sec"><h4>Drill-down</h4><div class="row"><span class="lbl">Link to page</span>${sel_('n','data.link',ns,[['','None'],...others.map(p=>[p.id,p.name])])}</div><p class="muted" style="margin:0">Linked shapes show a small arrow badge. Ctrl/⌘-click one, or click it while presenting, to jump to that page.</p></div>`);}
  if(mode==='page'&&t==='page'){const P=[pg()];const cv=body.querySelectorAll('.sec')[1];const h=`<div class="sec"><h4>Display</h4>${chk('p','settings.jumps',P,'Line jumps where connectors cross')}<div class="row"><span class="lbl">Colour by</span>${sel_('p','settings.colorBy',P,COLORBY)}</div></div>`;cv?cv.insertAdjacentHTML('afterend',h):body.insertAdjacentHTML('beforeend',h);}
};
// Fields a page can colour its shapes by (see colorByKey in d_core.js).
const COLORBY=[['','Nothing'],['crit','Criticality'],['expose','Exposure'],['vlan','VLAN'],['owner','Owner'],['os','OS / model'],['layer','Layer']];
// How a value is written in the legend: exposure is stored as a key and has a wording of its own.
const colorByText=(by,k)=>by==='expose'?(HL_EXPOSE.find(x=>x[0]===k)||[0,k])[1]:k;

/* ---------- data legend & rulers ---------- */
// Floating legend for colour-by; clicking a value selects the shapes that have it.
const legendEl=document.createElement('div');legendEl.id='dataLegend';legendEl.hidden=true;stage.appendChild(legendEl);
// Rulers along the top and left of the canvas, drawn on two <canvas> elements. On by default for
// mouse devices, off for touch; the choice is remembered (patchbay.rulers).
const rulT=document.createElement('canvas'),rulL=document.createElement('canvas');rulT.id='rulerT';rulL.id='rulerL';stage.append(rulT,rulL);
let showRulers=LS.get('patchbay.rulers')!=null?LS.get('patchbay.rulers')==='1':!COARSE;
// Called after each render: rulers and the colour-by legend.
function renderExtras(){drawRulers();renderLegend();}
function renderLegend(){const p=pg(),by=p.settings.colorBy;if(!by||presenting&&false){legendEl.hidden=true;return;}const m=colorByMap(p);const counts=Object.create(null);p.nodes.forEach(n=>{const k=colorByKey(n,p);if(k)counts[k]=(counts[k]||0)+1;});
  const keys=Object.keys(m).filter(k=>counts[k]);legendEl.hidden=false;legendEl.innerHTML=`<div class="lh"><b>Colour by ${esc(String((COLORBY.find(c=>c[0]===by)||[0,by])[1]).toLowerCase())}</b></div>${keys.length?keys.map(k=>`<button class="lrow" data-lg="${esc(k)}"><span class="dot" style="background:${m[k]};border-color:${m[k]}"></span><span>${esc(colorByText(by,k))}</span><span class="n">${counts[k]}</span></button>`).join(''):'<p class="muted" style="margin:4px 0 0">No shapes have this field yet. Fill it in on the Data tab.</p>'}<button class="btn lgoff" data-lg-x>Stop colouring the shapes</button>`;}
legendEl.addEventListener('click',e=>{if(e.target.closest('[data-lg-x]')){pg().settings.colorBy='';commit();requestRender();renderProps();return;}const b=e.target.closest('[data-lg]');if(!b)return;const p=pg();selectOnly(p.nodes.filter(n=>colorByKey(n,p)===b.dataset.lg).map(n=>n.id));});
legendEl.addEventListener('pointerdown',e=>e.stopPropagation());
// Ruler tick spacing: the smallest 1, 2 or 5 × 10^n step that keeps labelled ticks about 70 screen
// pixels apart at zoom z.
function niceStep(z){const target=70/z;const p=Math.pow(10,Math.floor(Math.log10(target)));for(const m of[1,2,5,10])if(p*m>=target)return p*m;return p*10;}
// Draw both rulers at device-pixel resolution in the theme's colours, and highlight the extent of
// the selected shapes on each ruler.
function drawRulers(){document.body.classList.toggle('rulers',showRulers&&!presenting);if(!showRulers||presenting){rulT.hidden=rulL.hidden=true;return;}rulT.hidden=rulL.hidden=false;
  const dpr=window.devicePixelRatio||1,{width:W,height:H}=canvasRect(),R=18,v=pg().view,z=v.z;const cs=getComputedStyle(document.documentElement);const bg=cs.getPropertyValue('--panel').trim(),fg=cs.getPropertyValue('--ink-3').trim(),ln=cs.getPropertyValue('--line').trim(),ac=cs.getPropertyValue('--accent').trim();
  const step=niceStep(z),minor=step/5;const sb=unionBox(selNodes().map(nodeBox));
  for(const[cv,horiz]of[[rulT,true],[rulL,false]]){const len=horiz?W:H;cv.width=Math.round((horiz?len:R)*dpr);cv.height=Math.round((horiz?R:len)*dpr);cv.style.width=(horiz?len:R)+'px';cv.style.height=(horiz?R:len)+'px';
    const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=bg;c.fillRect(0,0,horiz?len:R,horiz?R:len);
    const off=horiz?v.x:v.y;if(sb){c.fillStyle=ac;c.globalAlpha=.18;const a=(horiz?sb.x:sb.y)*z+off,b=(horiz?sb.w:sb.h)*z;horiz?c.fillRect(a,0,b,R):c.fillRect(0,a,R,b);c.globalAlpha=1;}
    c.strokeStyle=fg;c.fillStyle=fg;c.lineWidth=1;c.font='9.5px "IBM Plex Mono",ui-monospace,monospace';c.beginPath();
    const w0=Math.floor((-off/z)/minor)*minor,w1=(len-off)/z;for(let w=w0,k=0;w<=w1&&k<4000;w+=minor,k++){const s=Math.round(w*z+off)+.5;if(s<R)continue;const major=Math.abs(w/step-Math.round(w/step))<1e-6;const tl=major?R*.55:R*.25;
      if(horiz){c.moveTo(s,R);c.lineTo(s,R-tl);if(major)c.fillText(String(Math.round(w)),s+3,9);}else{c.moveTo(R,s);c.lineTo(R-tl,s);if(major){c.save();c.translate(9,s-3);c.rotate(-Math.PI/2);c.fillText(String(Math.round(w)),0,0);c.restore();}}}
    c.stroke();c.strokeStyle=ln;c.beginPath();horiz?(c.moveTo(0,R-.5),c.lineTo(len,R-.5)):(c.moveTo(R-.5,0),c.lineTo(R-.5,len));c.stroke();if(!horiz){c.fillStyle=bg;c.fillRect(0,0,R,R);}}}

/* ---------- diagram checks ---------- */
// Parse "a.b.c.d" or "a.b.c.d/p" into { n: the address as an unsigned 32-bit number, p: prefix
// length or null, str }. Returns null for anything else, including octets over 255 and prefixes
// over 32.
function ipv4(s){const m=String(s||'').trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);if(!m)return null;const o=m.slice(1,5).map(Number);if(o.some(x=>x>255))return null;const p=m[5]!=null?+m[5]:null;if(p!=null&&p>32)return null;return{n:((o[0]*16777216)+(o[1]<<16)+(o[2]<<8)+o[3])>>>0,p,str:o.join('.')};}
// An IPv6 address, with or without zone id and prefix length: { g: its eight groups as numbers, p: prefix length or
// null, str: the shortest way to write it (RFC 5952) }, or null.
function ipv6(s){s=String(s||'').trim();let p=null;const m=s.match(/^(.*)\/(\d{1,3})$/);if(m){p=+m[2];if(p>128)return null;s=m[1];}s=s.replace(/%[\w.-]+$/,'');
  const v4=s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);if(v4){const q=ipv4(v4[2]);if(!q)return null;s=v4[1]+(q.n>>>16).toString(16)+':'+(q.n&65535).toString(16);}
  const half=s.split('::');if(half.length>2)return null;const[a,b]=[half[0],half[1]||''].map(h=>h?h.split(':'):[]);if(![...a,...b].every(x=>/^[0-9a-f]{1,4}$/i.test(x)))return null;const n=a.length+b.length;if(half.length===2?n>7:n!==8)return null;
  const g=[...a,...Array(8-n).fill('0'),...b].map(x=>parseInt(x,16));let at=-1,len=1;for(let i=0;i<8;i++){let k=i;while(k<8&&!g[k])k++;if(k-i>len){at=i;len=k-i;}i=Math.max(i,k-1);}
  const h=g.map(x=>x.toString(16));return{g,p,str:g[5]===65535&&!g.slice(0,5).some(Boolean)?'::ffff:'+ipStr((g[6]*65536+g[7])>>>0):at<0?h.join(':'):h.slice(0,at).join(':')+'::'+h.slice(at+len).join(':')};}
const isIPv6=s=>!!ipv6(s);
// Is this the address of a device, and not the name of a network such as 10.0.0.0/8?
const hostIP=ip=>ip.p==null||(ip.g?ip.p>=127||ip.g.some((x,i)=>x&~mask6(ip.p,i)&65535):ip.p>=31||(ip.n&~maskOf(ip.p))>>>0!==0);
// Group i of the mask for an IPv6 prefix length.
const mask6=(p,i)=>{const k=Math.max(0,Math.min(16,p-i*16));return 65535<<(16-k)&65535;};
const inNet6=(ip,net)=>ip.g.every((x,i)=>((x^net.g[i])&mask6(net.p,i))===0);
const linkLocal=ip=>(ip.g[0]&0xffc0)===0xfe80;
// The addresses in a field that may hold several.
const ipList=s=>String(s||'').split(/[\s,;]+/).filter(Boolean);
// The same with ranges put together: "10.0.0.50 to .77", "10.0.0.50 - 10.0.0.77" and "10.0.0.50-77" are the address 10.0.0.50
// up to and including to (a number, or null for a single address).
const IP_RANGE=/(^|[\s,;])(\d+(?:\.\d+){3})(\s*[-–]\s*|\s+to\s+)(\d+(?:\.\d+){3}|\.?\d{1,3})(?=$|[\s,;])/gi;
function ipParts(s){const last=(a,b)=>/^\d+\.\d/.test(b)?ipv4(b):ipv4(a.replace(/\d+$/,'')+b.replace('.',''));
  return ipList(String(s||'').replace(IP_RANGE,(m,p,a,sep,b)=>{const x=ipv4(a),y=last(a,b);return!x||!y||y.n<x.n||!b.includes('.')&&/\s/.test(sep)?m:p+a+'\u0001'+y.n;})).map(t=>{const[a,to]=t.split('\u0001');return{t:a,to:to==null?null:+to};});}
// Every address of an entry of addrsOf() (at most 65,536 of a range).
const eachIp=(x,f)=>{for(let n=x.ip.n,k=0;n<=(x.to==null?x.ip.n:x.to)&&k<65536;n++,k++)f(n);};
const looksIPv4=s=>/^\s*\d+\.\d+\.\d+\.\d+(\/\d+)?\s*$/.test(String(s||''));
// The first CIDR written in a zone's tag or label (for example "VLAN 20 · 10.0.20.0/24").
function cidrOf(tag){const m=String(tag||'').match(/(\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2})/);return m?ipv4(m[1]):null;}
// True when ip lies inside net. A /0 prefix is handled separately because JavaScript shift counts
// are taken modulo 32, so 0xFFFFFFFF << 32 would not be 0.
function inNet(ip,net){const mask=net.p===0?0:(0xFFFFFFFF<<(32-net.p))>>>0;return((ip.n&mask)>>>0)===((net.n&mask)>>>0);}
// The same device drawn on an overview page and again on a detail page is not a duplicate.
const clash=l=>l.length>1&&(new Set(l.map(x=>x.name.trim().toLowerCase())).size>1||new Set(l.map(x=>x.pi)).size<l.length);
// Lint the whole document. Errors: connectors to shapes that no longer exist. Warnings: loose connector ends, links to deleted pages, repeated hostnames, and
// connectors that cross a trust-boundary container with no protocol / port recorded. Notes: icons
// and blocks with no connectors, and high or critical assets without an owner.
// Each finding carries the page index and the ids involved, so the dialog can select them.
function checkDiagram(){const out=[];const add=(sev,msg,pi,ids)=>out.push({sev,msg,pi,ids});const hostSeen=Object.create(null);
  doc.pages.forEach((p,pi)=>{const zones=p.nodes.filter(n=>n.kind==='container');const bounds=zones.filter(z=>z.type==='boundary');const nm=n=>n.label||kindName(n);const wired=new Set();for(const e of p.edges){wired.add(e.s.id);wired.add(e.t.id);}
    for(const n of p.nodes){const d=n.data||{};
      if(d.host){const k=d.host.trim().toLowerCase();(hostSeen[k]=hostSeen[k]||[]).push({pi,id:n.id,name:nm(n)});}
      if((d.crit==='high'||d.crit==='critical')&&!d.owner)add('info',`${nm(n)} is ${d.crit} but has no owner`,pi,[n.id]);
      if(d.link&&!(doc.every||doc.pages).some(q=>q.id===d.link))add('warn',`${nm(n)} links to a page that no longer exists`,pi,[n.id]);
      if(['icon','iso'].includes(n.kind)&&!wired.has(n.id))add('info',`${nm(n)} isn’t connected to anything`,pi,[n.id]);}
    for(const e of p.edges){const a=e.s.id&&nodeById(e.s.id,p),b=e.t.id&&nodeById(e.t.id,p);
      if((e.s.id&&!a)||(e.t.id&&!b))add('error','A connector points at a shape that no longer exists',pi,[e.id]);
      else if(!e.s.id||!e.t.id)add('warn',`Connector ${e.label?`“${e.label}” `:''}has a loose end`,pi,[e.id]);
      else for(const z of bounds){const zb=nodeBox(z),ca=center(a),cb=center(b);const ia=inside({...ca,w:0,h:0},zb),ib=inside({...cb,w:0,h:0},zb);
        if(ia!==ib&&!e.data?.proto)add('warn',`Flow ${nm(a)} → ${nm(b)} crosses “${z.label}” with no protocol/port recorded (check authentication and encryption)`,pi,[e.id]);}}});
  for(const[h,l]of Object.entries(hostSeen))if(clash(l))add('warn',`Hostname “${h}” is used ${l.length} times`,l[0].pi,l.filter(x=>x.pi===l[0].pi).map(x=>x.id));
  const seen=new Set();return out.filter(i=>{const k=i.sev+i.msg+i.pi;if(seen.has(k))return false;seen.add(k);return true;});}
// The findings on the pages of a scope, errors first.
const SEV={error:['error','c-critical'],warn:['warning','c-medium'],info:['note','c-low']},SEV_AT={error:0,warn:1,info:2};
const checkRows=S=>findingsOn(S,checkDiagram).sort((a,b)=>SEV_AT[a.sev]-SEV_AT[b.sev]||a.pi-b.pi).map(i=>Object.assign(i,{sevt:SEV[i.sev][0],page:pgName(i.pi)}));
// Go to what a finding is about: switch to its page, select the objects involved and zoom to them.
function goToFinding(x){closeDialog();if(x.pi!==doc.active)switchPage(x.pi);const ids=x.ids.filter(id=>nodeById(id)||edgeById(id));selectAbout(ids);const b=unionBox(ids.map(id=>{const n=nodeById(id);if(n)return nodeBox(n);const g=edgeGeom(edgeById(id));const xs=g.pts.map(q=>q.x),ys=g.pts.map(q=>q.y);return{x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};}));if(b)fit({x:b.x-120,y:b.y-120,w:b.w+240,h:b.h+240});}
// Check dialog: counts per severity, then the findings.
function openCheck(){const S=pagesOf(repPages()),is=checkRows(S),c={error:0,warn:0,info:0},many=S.pages.length>1;is.forEach(i=>c[i.sev]++);
  const card=(k,cls,t)=>`<div class="excard"><b class="${cls}">${c[k]} ${SEV[k][0]}${c[k]===1?'':'s'}</b><p>${t}</p></div>`;
  const d=openDialog('Check diagram',`${scopeBar()}<div class="exgrid exstats">${card('error','c-critical','Duplicate or invalid IPs, broken links')}${card('warn','c-medium','Loose ends, IPs outside their zone, unlabelled trust-boundary crossings')}${card('info','c-low','Unconnected assets, zones without a gateway, critical assets without owners')}</div>
    <div class="tbl-wrap"><table><thead><tr><th>Severity</th><th>Finding</th>${many?'<th>Page</th>':''}</tr></thead><tbody>${is.map((x,k)=>`<tr class="click" data-row="${k}"><td><span class="pill ${SEV[x.sev][1]}">${x.sevt}</span></td><td class="wrapc">${esc(x.msg)}</td>${many?`<td>${esc(x.page)}</td>`:''}</tr>`).join('')||`<tr><td colspan="${many?3:2}" class="muted">No problems found.</td></tr>`}</tbody></table></div>${repScope==='page'&&S.pages.length<doc.pages.length?'<p class="muted" style="margin:0">Problems between two pages, such as an address used on both, appear with “All pages”.</p>':''}`,`${listButtons}<button class="btn" data-x>Close</button>`,'wide');
  onScope(d,openCheck);onList(d,'check',[['sevt','Severity'],['msg','Finding'],...(many?[['page','Page']]:[])],is);onRows(d,k=>goToFinding(is[k]));}

/* ---------- local document library ---------- */
// Saved copies: whole diagrams stored in this browser (localStorage patchbay.library, at most thirty). They are separate from the autosave and never leave the browser.
const libDocs=()=>storedList('patchbay.library',x=>x&&typeof x==='object'&&SAFE_ID.test(String(x.id)));
function saveCopy(){openDialog('Save a copy in this browser',`<div class="fld"><span>Name</span><input id="scName" type="text" value="${esc(doc.title||'Untitled diagram')}"></div><p class="muted" style="margin:0">Copies stay in this browser only. Use Export → VisionChart file to keep one elsewhere.</p>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="scGo">Save copy</button>`,'sm');
  const i=$('#scName');i.focus();i.select();i.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter')$('#scGo').click();});
  $('#scGo').onclick=()=>{const l=libDocs();if(l.length>=30){toast('There are 30 saved copies, which is the most this browser keeps. Delete one first, or export the file.',7000);openSaved();return;}const name=i.value.trim()||'Untitled diagram';if(plainTitle(doc.title)&&!plainTitle(name)){doc.title=name;$('#docTitle').value=name;commit();}   // the first name somebody gives it
    l.unshift({id:uid(),name,ts:Date.now(),pages:doc.pages.length,doc:JSON.stringify(doc)});if(!LS.set('patchbay.library',JSON.stringify(l))){toast('Browser storage is full or unavailable. Export the file instead.');return;}closeDialog();toast('Copy saved in this browser');};}
// Lists with buttons (.rows in app.css): on a narrow screen date and buttons stand below the name. A tap on the row does
// what its button with data-tap does.
document.addEventListener('click',e=>{const tr=e.target.closest&&e.target.closest('.rows tr.click');if(tr&&!e.target.closest('button,input,a,label'))tr.querySelector('[data-tap]')?.click();});
const pagesCell=n=>`<td class="mono">${n}<span class="rowl"> page${+n===1?'':'s'}</span></td>`;
// List, open or delete saved copies. The diagram on screen comes first: people looked here for what they had just saved. Opening
// a copy keeps the one on screen (zo_start.js).
function openSaved(){const l=libDocs();const d=openDialog('Saved copies',`<div class="tbl-wrap rows"><table><thead><tr><th>Name</th><th>Saved</th><th>Pages</th><th></th></tr></thead><tbody><tr class="now"><td>${esc(doc.title||'Untitled diagram')} <span class="pill">on screen</span></td><td class="mono">saves itself</td>${pagesCell(doc.pages.length)}<td><button class="btn" data-keep>Save a copy of this state…</button></td></tr>${l.map(x=>`<tr class="click" data-ts="${+x.ts||0}"><td>${esc(x.name)}${x.auto?' <span class="pill">kept automatically</span>':''}</td><td class="mono">${new Date(x.ts).toLocaleString()}</td>${pagesCell(+x.pages||1)}<td><button class="btn primary" data-tap data-open="${x.id}">Open</button> <button class="btn danger" data-del="${x.id}">Delete</button></td></tr>`).join('')||'<tr class="none"><td colspan="4" class="muted">No copies yet.</td></tr>'}</tbody></table></div><p class="muted" style="margin:0">The diagram on screen saves itself in this browser. A copy keeps one state of it and does not change any more. When you open a copy, the diagram on screen is kept here first; of copies made that way older states make room for newer ones, but the last copy of a diagram stays until you delete it.</p>`,`<button class="btn" data-x>Close</button>`);
  // Versions that another tab, or a start after a crash, has replaced (e_app.js): kept for 30 days.
  DOCDB.kept().then(K=>{const rows=K.filter(k=>!/^copy-/.test(k.by)).map(k=>{let q=null;try{q=JSON.parse(k.s);}catch(_){}return q&&Array.isArray(q.pages)?`<tr class="click" data-ts="${+k.at}"><td>${esc(q.title||'Untitled diagram')} <span class="pill">${k.by==='crash'?'before a crash':/^kept-/.test(k.by)?'kept automatically':'from another tab'}</span></td><td class="mono">${new Date(k.at).toLocaleString()}</td>${pagesCell(q.pages.length)}<td><button class="btn primary" data-tap data-kopen="${+k.at}">Open</button> <button class="btn danger" data-kdel="${+k.at}">Delete</button></td></tr>`:'';}).filter(Boolean);
    if(rows.length&&d.isConnected){const b=d.querySelector('tbody');if(!l.length)b.querySelector('.none')?.remove();b.insertAdjacentHTML('beforeend',rows.join(''));const now=b.querySelector('.now');[...b.rows].filter(r=>r!==now).sort((x,y)=>y.dataset.ts-x.dataset.ts).forEach(r=>b.append(r));}}).catch(()=>{});
  d.addEventListener('click',e=>{const o=e.target.closest('[data-kopen]'),x=e.target.closest('[data-kdel]');if(o){closeDialog();openKept(+o.dataset.kopen).then(ok=>{if(ok)roomForDrawing();});}if(x)DOCDB.drop(+x.dataset.kdel).then(()=>{readAway();openSaved();toast('Copy deleted');}).catch(()=>{});});
  d.querySelector('[data-keep]').onclick=()=>{closeDialog();saveCopy();};
  d.addEventListener('click',e=>{const o=e.target.closest('[data-open]'),x=e.target.closest('[data-del]');if(o){closeDialog();openCopy(o.dataset.open);}
    if(x){LS.set('patchbay.library',JSON.stringify(libDocs().filter(q=>q.id!==x.dataset.del)));DOCDB.forget('copy-'+x.dataset.del).catch(()=>{});freshStart();openSaved();toast('Copy deleted');}});}

/* ---------- import: files (jb_import.js decides what a file is) ---------- */
// One hidden file input for File > Open: VisionChart JSON, draw.io / XML, CSV, Mermaid or text.
const fileAny=document.createElement('input');fileAny.type='file';fileAny.id='fileAny';fileAny.hidden=true;fileAny.accept='.json,.drawio,.xml,.csv,.txt,.mmd,application/json,text/csv,text/xml';document.body.appendChild(fileAny);
fileAny.addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(f)await importFile(f);});
// Reads any supported file and hands it to the right importer; defined in jb_import.js.
let importText,importCSV,parseCSV,openImportCSV,buildFromMermaid;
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
// max: the most that may come out. A few KB can unpack to gigabytes, so the output is counted as it arrives.
async function inflateBytes(u8,max=64<<20){if(typeof DecompressionStream==='function'){let ds=null;try{ds=new DecompressionStream('deflate-raw');}catch(_){}
    if(ds){const rd=new Blob([u8]).stream().pipeThrough(ds).getReader(),parts=[];let n=0;for(;;){const{done,value}=await rd.read();if(done)break;n+=value.length;if(n>max){rd.cancel().catch(()=>{});throw new Error('it unpacks to more than '+Math.round(max/1048576)+' MB');}parts.push(value);}
      const out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}return out;}}
  return inflateRawJS(u8,max);}
// Compressed draw.io page: base64 -> raw DEFLATE -> text, which draw.io also URI-encodes.
async function inflateRaw(b64){const bin=Uint8Array.from(atob(b64.replace(/\s+/g,'')),c=>c.charCodeAt(0));const out=new TextDecoder().decode(await inflateBytes(bin));try{return decodeURIComponent(out);}catch(_){return out;}}
// Parse a draw.io style string ("ellipse;fillColor=#fff;…") into an object; keys without a value
// become flags (_ellipse), and the first such key is kept as _first.
function parseStyle(st){const o={};String(st||'').split(';').forEach((kv,i)=>{if(!kv)return;const k=kv.indexOf('=');if(k<0){o['_'+kv]=1;if(i===0)o._first=kv;}else o[kv.slice(0,k)]=kv.slice(k+1);});return o;}
// Plain text from a draw.io label that may contain HTML. The HTML is parsed into an inert
// DOMParser document (scripts never run, nothing is loaded) and only its text is kept.
function htmlText(v){if(!v)return'';v=String(v).slice(0,20000);if(!/[<&]/.test(v))return v;const d=new DOMParser().parseFromString('<div>'+String(v).replace(/<br\s*\/?>/gi,'\n').replace(/<\/(div|p|li|h\d|tr)>/gi,'\n').replace(/<(div|p|li|h\d|tr)\b/gi,'\n<$1')+'</div>','text/html');return d.body.textContent.replace(/\s*\n\s*/g,'\n').trim();}
// draw.io shape names -> VisionChart shape types.
const DIO_SHAPE={ellipse:'ellipse',doubleEllipse:'ellipse',rhombus:'diamond',triangle:'triangle',hexagon:'hexagon',cylinder:'cylinder',cylinder3:'cylinder',datastore:'cylinder',cloud:'cloud',document:'document',parallelogram:'parallelogram',trapezoid:'trapezoid',process:'predefined',note:'note',card:'card',step:'chevron',callout:'callout',singleArrow:'arrowR',flexArrow:'arrowR',actor:'actor',umlActor:'actor',cube:'cube',cross:'plus',manualInput:'manual',delay:'delay',offPageConnector:'offpage',
  'mxgraph.flowchart.terminator':'terminator','mxgraph.flowchart.decision':'diamond','mxgraph.flowchart.database':'cylinder','mxgraph.flowchart.document':'document','mxgraph.flowchart.process':'rect','mxgraph.flowchart.start_1':'ellipse','mxgraph.basic.star':'star'};
// Stencil names whose words do not give the device away -> a library icon name.
const DIO_NET={ec2:'server',virtual_machine:'server',instance2:'server',lambda:'serverless',lambda_function:'serverless',elastic_load_balancing:'load balancer',application_load_balancer:'load balancer',rds:'database',dynamodb:'database',aurora:'database',s3:'bucket',simple_storage_service:'bucket',internet_gateway:'router',vpc:'cloud',route_53:'dns',wlc:'access point',layer_3_switch:'switch',workgroup_switch:'switch'};
// draw.io arrow names -> VisionChart arrow ends.
const DIO_ARROW={none:'none',classic:'arrow',classicThin:'arrow',block:'arrow',blockThin:'arrow',open:'open',openThin:'open',diamond:'diamond',diamondThin:'diamond',oval:'circle',dash:'bar',ERmany:'crow',ERmandOne:'one',ERone:'bar',ERzeroToMany:'crow',ERoneToMany:'crow'};
// draw.io colour -> VisionChart colour ('default' becomes auto, #rgb is expanded, light-dark(a,b) as
// written by draw.io 26 and later uses the light colour, rgb() becomes hex).
const dioCol=(v,dflt)=>{if(v&&/^light-dark\(/i.test(v))v=(v.match(/^light-dark\(\s*((?:rgba?\([^)]*\)|[^,)]+))/i)||[])[1]||'';const c=v&&v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);if(c)v='#'+c.slice(1,4).map(x=>Math.min(255,+x).toString(16).padStart(2,'0')).join('');return!v||v==='default'?dflt:v==='none'?'none':/^#[0-9a-f]{3,8}$/i.test(v)?(v.length===4?'#'+v[1]+v[1]+v[2]+v[2]+v[3]+v[3]:v.slice(0,7).toLowerCase()):dflt;};
// Import a .drawio / .xml file: every <diagram> becomes a page; pages may be plain XML or
// compressed. The pages are added after the existing ones.
async function importDrawio(text,name){let xml=new DOMParser().parseFromString(text,'text/xml');if(xml.querySelector('parsererror'))throw new Error('the XML is malformed');
  // An SVG exported from draw.io with "include a copy of my diagram" carries the file in its content attribute.
  if(xml.documentElement.nodeName.toLowerCase()==='svg'){const inner=xml.documentElement.getAttribute('content');if(!inner||!/^\s*<mxfile/.test(inner))throw new Error('this SVG has no draw.io diagram inside. Use File › Import image to place it as a picture');xml=new DOMParser().parseFromString(inner,'text/xml');}
  const models=[];const mf=xml.querySelector('mxfile');
  if(mf){for(const d of mf.querySelectorAll('diagram')){let gm=d.querySelector('mxGraphModel');if(!gm){const t=d.textContent.trim();if(t){const x=await inflateRaw(t);gm=new DOMParser().parseFromString(x,'text/xml').querySelector('mxGraphModel');}}if(gm)models.push([d.getAttribute('name')||'Page',gm,d.getAttribute('id')]);}}
  else{const gm=xml.querySelector('mxGraphModel');if(gm)models.push([name||'Imported',gm]);}
  if(!models.length)throw new Error('no draw.io diagrams found');
  // The file is untrusted, so its pages are cleaned like an opened VisionChart file before they are drawn.
  leaveDemo();const pages=models.map(([nm,gm])=>dioPage(nm,gm)),pageOf=new Map(models.map(([,,id],i)=>[id,pages[i].id]));
  for(const p of pages){for(const n of p.nodes)if(n.data.link){const to=pageOf.get(n.data.link);if(to)n.data.link=to;else delete n.data.link;}if(p.parent){p.parent=pageOf.get(p.parent);if(!p.parent)delete p.parent;}const c=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=c.nodes;p.edges=c.edges;p.name=uniquePageName(p.name);}pages.forEach(p=>doc.pages.push(p));for(const p of pages)for(const e of p.edges)if(e.auto!=null)e.auto=routeMark(e,p);settleIn(pages,fileTitle(name)||pages[0].name);switchPage(doc.pages.indexOf(pages[0]));commit();requestAnimationFrame(()=>fit());
  toast(`Imported ${pages.length} page${pages.length>1?'s':''} from draw.io`);}
// Convert one mxGraphModel into a page. draw.io layers become layers; vertices become shapes,
// containers (swimlanes and container cells), images or icons (network, cloud and rack stencils
// are mapped to the closest icon); positions are made absolute through their parents; edges become
// connectors with their ports, waypoints and routing. Images are kept only when embedded as data
// URIs; a linked image becomes a dashed placeholder, so importing never fetches anything.
// Containers are moved to the back.
function dioPage(name,gm){const p=newPage(name);p.layers=[];const root=gm.querySelector('root');if(!root)throw new Error('the diagram “'+name+'” is empty');const cells=Object.create(null),order=[];if(root.children.length>50000)throw new Error('it has more than 50,000 cells');
  for(const el of root.children){let c=el,wrap=null;if(el.tagName!=='mxCell'){wrap=el;c=el.querySelector('mxCell');if(!c)continue;}const id=(wrap||c).getAttribute('id');
    const geo=c.querySelector(':scope > mxGeometry');const g=geo?{x:+geo.getAttribute('x')||0,y:+geo.getAttribute('y')||0,w:+geo.getAttribute('width')||0,h:+geo.getAttribute('height')||0,rel:geo.getAttribute('relative')==='1',el:geo}:null;
    cells[id]={id,props:wrap?Object.fromEntries([...wrap.attributes].filter(a=>DIO_DATA.has(a.name)&&a.value.trim()).map(a=>[a.name,a.value.slice(0,2000)])):null,value:wrap?(wrap.getAttribute('label_only')||wrap.getAttribute('label')||''):(c.getAttribute('value')||''),style:parseStyle(c.getAttribute('style')),vertex:c.getAttribute('vertex')==='1',edge:c.getAttribute('edge')==='1',hidden:c.getAttribute('visible')==='0',parent:c.getAttribute('parent'),source:c.getAttribute('source'),target:c.getAttribute('target'),g,tip:wrap?(wrap.getAttribute('tooltip')||''):'',full:wrap?wrap.getAttribute('label')||'':'',own:dioOwn(wrap),link:wrap?wrap.getAttribute('link')||'':'',tags:wrap?wrap.getAttribute('tags')||'':''};order.push(id);}
  // Data, tags, a link, a lock: the same for shapes and connectors. Groups get new names, or two imports would share them.
  const groups=new Map(),extras=(o,c)=>{const w=c.own||{};if(plainObj(w.data))o.data=Object.assign({},w.data,o.data);const l=/^data:page\/id,(.+)$/.exec(c.link);if(l)o.data.link=l[1];else if(/^https?:\/\//i.test(c.link)&&!o.data.url)o.data.url=c.link.slice(0,2000);
    const t=w.tags?dioTagIds(w.tags):c.tags.trim()?dioTagIds(c.tags.trim().split(/\s+/).map(x=>['draw.io tags',x])):[];if(t.length)o.tags=t;if(w.locked===true)o.locked=true;if(w.group){const g=String(w.group);if(!groups.has(g))groups.set(g,uid());o.group=groups.get(g);}for(const k of['ifaces','portInfo','cells'])if(w[k])o[k]=w[k];return o;};
  // Children by parent: edge labels and the contents of containers are looked up from here.
  const kidsOf=new Map();for(const id of order){const k=cells[id];if(!kidsOf.has(k.parent))kidsOf.set(k.parent,[]);kidsOf.get(k.parent).push(k);}
  const holds=c=>(kidsOf.get(c.id)||[]).some(k=>k.vertex&&k.g&&!k.g.rel&&k.g.w>0&&k.g.h>0);
  const layerOfCell={};const isLayer=c=>c&&c.parent==='0'&&!c.vertex&&!c.edge;
  for(const id of order){const c=cells[id];if(isLayer(c)){const L={id:'L'+uid(),name:htmlText(c.value)||(p.layers.length?'Layer '+(p.layers.length+1):'Base'),visible:!c.hidden,locked:c.style.locked==='1'};p.layers.push(L);layerOfCell[id]=L.id;}}
  if(!p.layers.length)p.layers.push({id:'L1',name:'Base',visible:true,locked:false});p.activeLayer=p.layers[0].id;
  const absMemo={};const abs=id=>{if(absMemo[id])return absMemo[id];const c=cells[id];if(!c||!c.vertex||!c.g){return{x:0,y:0};}const pa=abs(c.parent),q=cells[c.parent];
    // Relative geometry (ports, badges): a fraction of the parent's size, plus an offset in pixels.
    if(c.g.rel&&q&&q.vertex&&q.g){const o=c.g.el.querySelector(':scope > mxPoint[as="offset"]');return absMemo[id]={x:pa.x+c.g.x*q.g.w+(o?+o.getAttribute('x')||0:0),y:pa.y+c.g.y*q.g.h+(o?+o.getAttribute('y')||0:0)};}
    return absMemo[id]={x:pa.x+c.g.x,y:pa.y+c.g.y};};
  const topLayer=id=>{let c=cells[id],k=0;while(c&&k++<50){if(layerOfCell[c.id])return layerOfCell[c.id];c=cells[c.parent];}return p.layers[0].id;};
  // A plain group is only dissolved when no connector ends on it.
  const mine=new Set(),map={},inTable=new Set(),linked=new Set();for(const id of order){const c=cells[id];if(c.edge){linked.add(c.source);linked.add(c.target);}}
  // Tables become tables, unless connectors end on single rows (database diagrams): those stay separate shapes.
  const inside_=new Set(),tables=new Map();for(const id of order){const c=cells[id];if(!c.vertex||!c.g||c.style.shape!=='table'||!(c.g.w>0)||+c.style.rotation)continue;const at=k=>(kidsOf.get(k)||[]).filter(q=>q.vertex&&q.g),rows=at(id).sort((a,b)=>a.g.y-b.g.y);if(!rows.length||!rows.every(q=>q.style.shape==='tableRow'&&!linked.has(q.id)&&at(q.id).length&&at(q.id).every(k=>!linked.has(k.id)&&!at(k.id).length&&k.style.shape!=='table')))continue;
    const T=rows.map(q=>at(q.id).sort((a,b)=>a.g.x-b.g.x)),cn=Math.max(...T.map(r=>r.length));if(cn>60||rows.length>200)continue;tables.set(id,{T,cells:T.map(r=>Array.from({length:cn},(_,j)=>r[j]&&!r[j].hidden?htmlText(r[j].value):''))});for(const q of rows){inside_.add(q.id);at(q.id).forEach(k=>inside_.add(k.id));}}
  for(const id of order){const c=cells[id];if(!c.vertex||!c.g||inside_.has(id))continue;if(cells[c.parent]?.edge)continue;const st=c.style;const a=abs(id);const label=htmlText(c.value);
    const plainGroup=(st._group||st.group)&&!label;if(plainGroup&&!linked.has(id))continue;
    const shp=st.shape||st._first||'';let n;const base={id:uid(),x:Math.round(a.x),y:Math.round(a.y),w:Math.round(c.g.w)||80,h:Math.round(c.g.h)||40,rot:+st.rotation||0,label,data:{},layer:topLayer(id)};
    if(c.tip)base.data.notes=htmlText(c.tip);if(c.props){Object.assign(base.data,c.props);if((c.props.host||c.props.ip)&&!st.vc)base.data.show=true;}
    if(tables.has(id)){const t=tables.get(id),bar=Math.min(+st.startSize||0,base.h/2),h0=dioCol(t.T[0][0].style.fillColor,'auto'),body=t.T[t.T.length-1][0].style,headed=t.T.length>1&&h0!=='none'&&h0!=='auto'&&h0!==dioCol(body.fillColor,'auto');Object.assign(base,{y:base.y+Math.round(bar),h:Math.round(base.h-bar)});
      n=Object.assign(base,{kind:'table',type:'table',cells:t.cells,style:Object.assign(defaultStyle('table'),{headerRow:headed,fill:dioCol(body.fillColor,'auto'),stroke:dioCol(st.strokeColor,'auto'),text:dioCol(body.fontColor,'auto'),fs:+body.fontSize||12},headed?{header:h0}:{},body.align?{align:body.align}:{})});}
    else if(st._swimlane||st.swimlane||st.container==='1'||shp==='swimlane'||/\.group(Center)?$/i.test(shp)||(holds(c)&&!/^(image|table)/.test(shp)&&!st._text)){const nl=base.label.indexOf('\n');const ztag=nl>0?base.label.slice(nl+1).trim():'';if(nl>0)base.label=base.label.slice(0,nl).trim();n=Object.assign(base,{kind:'container',type:st.dashed==='1'||plainGroup?'group':'zone',style:Object.assign(defaultStyle('container'),{color:dioCol(st.strokeColor,'#64748b')==='none'?'#64748b':dioCol(st.strokeColor,'#64748b'),dash:st.dashed==='1'?'8 6':''},ztag?{tag:ztag}:{})});}
    // An icon this app exported (vcIcon) comes back as the icon, not as a picture of it.
    else if(st.vcIcon&&Object.prototype.hasOwnProperty.call(G,st.vcIcon)){const li=iconItem(st.vcIcon,st.vcBadge);n=Object.assign(base,{kind:'icon',type:st.vcIcon,style:Object.assign(defaultStyle('icon'),li?clone(li.style):{})});}
    else if(shp==='image'||st.image){const src=st.image||'';if(/^data:image\//.test(src)){n=Object.assign(base,{kind:'image',type:'image',src:src.includes(';base64')?src:src.replace(/^data:(image\/[\w.+-]+),(?!%3C|%3c|<)/,'data:$1;base64,'),style:defaultStyle('image')});}
      else n=Object.assign(base,{kind:'shape',type:'rect',label:label||'image',style:Object.assign(defaultStyle('shape'),{dash:'4 4'})});}
    else{const sname=DIO_SHAPE[shp]||DIO_SHAPE[st._first]||(st._ellipse?'ellipse':st._rhombus?'diamond':st._text||shp==='text'?'text':st._triangle?'triangle':null);
      // Vendor icon sets keep the actual icon in resIcon / prIcon; the shape itself is a generic tile.
      const sten=st.resIcon||st.prIcon||shp;const netHint=!sname&&/mxgraph\.(cisco|network|aws|azure|gcp|veeam|citrix|kubernetes|rack|office|mscae|ibm|alibaba)/i.test(sten)?sten.split('.').pop():null;
      const gi=netHint?guessItem(netHint.replace(/_/g,' '),DIO_NET[netHint]):null;
      if(gi&&(gi.id!=='i_compute_server'||DIO_NET[netHint]||/server/i.test(netHint))){const sz=Math.max(40,Math.min(base.w,base.h,96));n=Object.assign(base,{kind:'icon',type:gi.type,w:sz,h:sz,x:Math.round(a.x+(base.w-sz)/2),y:Math.round(a.y+(base.h-sz)/2),style:Object.assign(defaultStyle('icon'),clone(gi.style))});}
      else{const t=sname||(st.rounded==='1'?'rounded':'rect');n=Object.assign(base,{kind:'shape',type:t,style:Object.assign(defaultStyle('shape'),{
        fill:t==='text'?'none':dioCol(st.fillColor,'auto'),stroke:t==='text'?'none':dioCol(st.strokeColor,'auto'),text:dioCol(st.fontColor,'auto'),fs:+st.fontSize||13,sw:st.strokeWidth?+st.strokeWidth:1.5,dash:st.dashed==='1'?'8 6':'',
        bold:!!(+st.fontStyle&1),italic:!!(+st.fontStyle&2),underline:!!(+st.fontStyle&4),align:st.align==='left'||st.align==='right'?st.align:'center',valign:st.verticalAlign==='top'?'top':st.verticalAlign==='bottom'?'bottom':'middle',opacity:st.opacity?+st.opacity/100:1})});}}
    if(n.kind==='icon'||n.kind==='container')Object.assign(n.style,{fs:+st.fontSize||n.style.fs});
    if(dioRestore(n,st)){mine.add(n);const k=+st.vcLines;if(k>0){const L=htmlText(c.value).split('\n');n.label=L.slice(0,k).join('\n');const t=L.slice(k).join('\n');if(t)n.style.tag=t;}}extras(n,c);
    // The name as it is now in draw.io, without the details (host, address…) shown under it.
    if(c.full&&+st.vcMore>0){const L=htmlText(c.full).split('\n'),k=+st.vcMore,m=new Set(metaLines(n));n.label=(L.length>k?L.slice(0,-k):L.filter(t=>!m.has(t))).join('\n');}
    map[id]=n;p.nodes.push(n);if(/^table/.test(shp)||inTable.has(c.parent)&&!holds(c)&&/^(partialRectangle|swimlane|)$/.test(shp)&&/tableRow/.test(cells[c.parent]?.style.shape||''))inTable.add(id).add(n);}
  // draw.io paints in one order; here connectors run below shapes and above zones. A rectangle with shapes on it
  // (a background, a cell of a cross-functional pool) therefore becomes a zone, or it would hide them.
  for(const n of p.nodes){if(n.kind!=='shape'||mine.has(n)||!['rect','rounded'].includes(n.type)||n.rot)continue;const b=nodeBox(n),area=n.w*n.h;
    if(!p.nodes.some(m=>m!==n&&!inTable.has(m)&&m.type!=='text'&&m.w*m.h<area*.8&&inside(nodeBox(m),b)))continue;const s=n.style,c=[s.stroke,s.fill].find(x=>/^#/.test(x||''))||'#64748b';n.kind='container';n.type=s.dash?'group':'zone';n.style=Object.assign(defaultStyle('container'),{color:c,dash:s.dash||'',fs:s.fs});}
  if(p.nodes.some(n=>!mine.has(n)&&n.kind!=='image'))p.nodes.sort((a,b)=>(a.kind==='container'?0:1)-(b.kind==='container'?0:1));   // a page of ours keeps its order
  const side=(x,y)=>x==null?'auto':+x===0?'w':+x===1?'e':+y===0?'n':+y===1?'s':'auto';
  for(const id of order){const c=cells[id];if(!c.edge)continue;const st=c.style;const g=c.g;const off=abs(c.parent);
    const pt=as=>{const m=g&&g.el.querySelector(`:scope > mxPoint[as="${as}"]`);return m?{x:Math.round(+m.getAttribute('x')+off.x),y:Math.round(+m.getAttribute('y')+off.y)}:{x:0,y:0};};
    const s=map[c.source]?{id:map[c.source].id,port:side(st.exitX,st.exitY)}:pt('sourcePoint'),t=map[c.target]?{id:map[c.target].id,port:side(st.entryX,st.entryY)}:pt('targetPoint');
    const pts=g?[...g.el.querySelectorAll(':scope > Array[as="points"] > mxPoint')].map(m=>({x:Math.round(+m.getAttribute('x')+off.x),y:Math.round(+m.getAttribute('y')+off.y)})):[];
    const route=/orthogonal|elbow|entityRelation|isometric/.test(st.edgeStyle||'')?'ortho':st.curved==='1'?'curved':'straight';
    const kids=(kidsOf.get(id)||[]).filter(k=>k.vertex).map(k=>htmlText(k.value)).filter(Boolean);
    p.edges.push({id:uid(),s,t,route,pts,label:[htmlText(c.value),...kids].filter(Boolean).join('\n'),style:{stroke:dioCol(st.strokeColor,'auto'),sw:st.strokeWidth?+st.strokeWidth:1.75,dash:st.dashed==='1'?(st.dashPattern?st.dashPattern.replace(/\s+/g,' '):'8 6'):'',start:DIO_ARROW[st.startArrow]??'none',end:st.endArrow?(DIO_ARROW[st.endArrow]??'arrow'):'arrow',flow:st.flowAnimation==='1',fs:+st.fontSize||11,text:dioCol(st.fontColor,'auto')},data:{},layer:topLayer(id)});
    const e=p.edges[p.edges.length-1];if(st.endFill==='0'&&e.style.end==='diamond')e.style.end='odiamond';if(st.endFill==='0'&&e.style.end==='arrow')e.style.end='triangle';
    if(g&&g.rel&&g.x&&g.x>=-1&&g.x<=1)e.labelPos=Math.round((g.x+1)*5e3)/1e4;if(c.props)Object.assign(e.data,c.props);dioRestoreEdge(e,c,map);extras(e,c);if(st.vcAuto&&pts.length&&st.vcAuto===dioBends(pts))e.auto=0;
    const pr=e.data.proto;if(st.vc&&pr&&(e.label===pr||e.label.endsWith('\n'+pr)))e.label=e.label.slice(0,-pr.length).trimEnd();}
  return p;}
// XML attribute escape.
const xa=s=>cleanText(s??'',1e9).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/\n/g,'&#xa;');
// A node rendered as a stand-alone SVG data URI, for draw.io export of icons and other custom
// shapes. The ";base64" marker is left out because draw.io styles use ";" as their separator;
// draw.io reads this form.
function nodeAsSvgData(n,p){const m=resolveVars(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n.w} ${n.h}" width="${n.w}" height="${n.h}">`+nodeMarkup(Object.assign(clone(n),{x:0,y:0,rot:0,label:'',data:{}}),p,true)+`</svg>`);return'data:image/svg+xml,'+btoa(unescape(encodeURIComponent(cleanText(m,1e9))));}
// Data fields written to and read from draw.io shape properties.
const DIO_DATA=new Set(['host','ip','vlan','os','model','owner','crit','mac','gateway','dns','nat','notes','cidr','dhcp','attack','iface','ports','devtype']);
// VisionChart shape types -> draw.io style fragments (the reverse of DIO_SHAPE).
const SHAPE_DIO={rect:'rounded=0',interactor:'rounded=0',external:'rounded=0',rounded:'rounded=1',terminator:'rounded=1;arcSize=50',ellipse:'ellipse',circle:'ellipse',process:'ellipse',step:'ellipse',diamond:'rhombus',triangle:'triangle',hexagon:'shape=hexagon;perimeter=hexagonPerimeter2',preparation:'shape=hexagon;perimeter=hexagonPerimeter2',
  octagon:'shape=mxgraph.basic.octagon2',parallelogram:'shape=parallelogram',trapezoid:'shape=trapezoid',cylinder:'shape=cylinder3',cloud:'ellipse;shape=cloud',document:'shape=document',multidoc:'shape=document',note:'shape=note',callout:'shape=callout',arrowR:'shape=singleArrow',chevron:'shape=step',star:'shape=mxgraph.basic.star',plus:'shape=cross',cube:'shape=cube',
  predefined:'shape=process',manual:'shape=manualInput',delay:'shape=delay',offpage:'shape=offPageConnector',card:'shape=card',actor:'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top',datastore:'shape=partialRectangle;top=1;bottom=1;left=1;right=0',text:'text'};
const ARROW_DIO={none:'none',arrow:'classic',open:'open',triangle:'block;endFill=0',diamond:'diamond',odiamond:'diamond;endFill=0',circle:'oval',ocircle:'oval;endFill=0',bar:'dash',crow:'ERmany',one:'ERmandOne'};
// Export every page as a draw.io file: layers, shapes (custom shapes and icons as embedded SVG
// images), containers and connectors with routing, waypoints and arrows. Theme colours are
// resolved to fixed values because draw.io has no theme variables.
// Labels are HTML in draw.io (html=1), so a label that contains markup has to be escaped to stay text.
const dioLabel=s=>esc(s).replace(/\n/g,'<br>');
function exportDrawio(){const cs=getComputedStyle(document.documentElement);const rv=(v,auto)=>!v||v==='auto'?cs.getPropertyValue('--d-'+auto).trim():v;
  const pages=doc.pages.map(p=>{let x=`<diagram id="${xa(p.id)}" name="${xa(p.name)}"><mxGraphModel dx="0" dy="0" grid="1" gridSize="${p.settings.gridSize||20}" guides="1" page="0" math="0" shadow="0"><root><mxCell id="0"/>`;
    p.layers.forEach((l,i)=>x+=`<mxCell id="${i?xa(l.id):'1'}" value="${xa(l.name)}" parent="0"${l.locked?' style="locked=1"':''}${l.visible===false?' visible="0"':''}/>`);const lid=id=>{const i=p.layers.findIndex(l=>l.id===id);return i>0?xa(p.layers[i].id):'1';};
    for(const n of p.nodes){const s=n.style;let st,rest='',box={y:n.y,h:n.h};const font=`fontColor=${rv(s.text,'text')};fontSize=${s.fs||12};`;
      // A real draw.io table: a title bar, rows, and cells in them.
      if(n.kind==='table'&&!n.rot){const T=n.cells&&n.cells.length?n.cells:[['']],cn=Math.max(1,...T.map(r=>r.length)),rh=n.h/T.length,cw=n.w/cn,hd=s.headerRow!==false,line=s.stroke==='none'?'none':rv(s.stroke,'stroke'),bar=n.label?26:0;box={y:n.y-bar,h:n.h+bar};
        st=`shape=table;startSize=${bar};container=1;collapsible=0;childLayout=tableLayout;fixedRows=1;html=1;whiteSpace=wrap;align=left;spacingLeft=4;fontStyle=1;fillColor=none;strokeColor=${line};`+font;
        rest=T.map((row,i)=>`<mxCell id="${xa(n.id)}-r${i}" value="" style="shape=tableRow;horizontal=0;startSize=0;swimlaneHead=0;swimlaneBody=0;strokeColor=inherit;top=0;left=0;bottom=0;right=0;collapsible=0;dropTarget=0;fillColor=none;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;" vertex="1" parent="${xa(n.id)}"><mxGeometry y="${r1(bar+i*rh)}" width="${r1(n.w)}" height="${r1(rh)}" as="geometry"/></mxCell>`+
          Array.from({length:cn},(_,j)=>`<mxCell id="${xa(n.id)}-r${i}c${j}" value="${xa(dioLabel(row[j]||''))}" style="shape=partialRectangle;html=1;whiteSpace=wrap;connectable=0;strokeColor=inherit;overflow=hidden;fillColor=${hd&&!i?s.header||'#3b74e0':s.fill==='none'?'none':rv(s.fill,'fill')};top=0;left=0;bottom=0;right=0;pointerEvents=1;align=${s.align||'left'};spacingLeft=6;spacingRight=6;fontSize=${s.fs||12};${hd&&!i?'fontStyle=1;fontColor=#ffffff;':`fontColor=${rv(s.text,'text')};`}" vertex="1" parent="${xa(n.id)}-r${i}"><mxGeometry x="${r1(j*cw)}" width="${r1(cw)}" height="${r1(rh)}" as="geometry"/></mxCell>`).join('')).join('');}
      else{st=dioNodeStyle(n,rv);if(/(^|;)shape=image;/.test(st))st=st.replace('verticalAlign=top;',()=>`verticalAlign=top;image=${nodeAsSvgData(n,p)};`);}
      if(n.rot)st+=`rotation=${n.rot};`;if(n.kind!=='image')st+=`vc=${n.kind}.${n.type};vcs=${dioPack(s,rv)};`+(n.kind==='container'&&s.tag?`vcLines=${String(n.label||'').split('\n').length};`:'');
      const val=n.kind==='container'&&s.tag?`${dioLabel(n.label)}<br>${dioLabel(s.tag)}`:dioLabel(n.label);
      // Host, IP, VLAN and the other plain data fields travel as draw.io shape properties (Edit > Edit Data),
      // and the details shown on the canvas are added to the visible label. label_only is the label
      // without them, for the way back.
      const attrs=dioAttrs(n,p),geo=`<mxGeometry x="${Math.round(n.x)}" y="${Math.round(box.y)}" width="${Math.round(n.w)}" height="${Math.round(box.h)}" as="geometry"/></mxCell>`;
      if(!attrs)x+=`<mxCell id="${xa(n.id)}" value="${xa(val)}" style="${xa(st)}" vertex="1" parent="${lid(n.layer)}">${geo}`;
      else{const more=showsDetails(n)?metaLines(n):[];if(more.length)st+=`vcMore=${more.length};`;x+=`<object id="${xa(n.id)}" label="${xa([val,...more.map(esc)].join(more.length?'<br>':''))}"${more.length?` label_only="${xa(val)}"`:''}${attrs}><mxCell style="${xa(st)}" vertex="1" parent="${lid(n.layer)}">${geo}</object>`;}x+=rest;}
    for(const e of p.edges){const look=Object.assign({},e.style,tipsOf(e,p));let st=dioEdgeStyle({route:e.route,style:look},rv);
      const P={n:[.5,0],e:[1,.5],s:[.5,1],w:[0,.5]};for(const[end,ex,own]of[['s','exit','vcFrom'],['t','entry','vcTo']]){const o=e[end];if(!o.id||!o.port||o.port==='auto')continue;const q=P[o.port]||dioPortAt(e,end,p);if(q)st+=`${ex}X=${q[0]};${ex}Y=${q[1]};${ex}Dx=0;${ex}Dy=0;`+(P[o.port]?'':`${ex}Perimeter=0;`);if(!P[o.port])st+=`${own}=${o.id}|${o.port}${q?'|'+q.join('|'):''};`;}
      st+=`vc=edge;vcs=${dioPack(look,(v,k)=>rv(v,k==='stroke'?'edge':k))};`+(e.pts.length&&e.auto!=null?`vcAuto=${dioBends(e.pts)};`:'')+(e.labelAuto!=null&&e.labelAuto===e.labelPos?`vcPos=${e.labelPos};`:'');
      const lbl=dioLabel([e.label,e.data?.proto].filter(Boolean).join('\n')),at=lid(e.layer),attrs=dioAttrs(e,p),ends=(e.s.id?` source="${xa(e.s.id)}"`:'')+(e.t.id?` target="${xa(e.t.id)}"`:''),pos=e.labelPos!=null&&e.labelPos!==.5?` x="${Math.round((e.labelPos*2-1)*1e4)/1e4}"`:'';
      const geo=`<mxGeometry${pos} relative="1" as="geometry">${!e.s.id?`<mxPoint x="${e.s.x}" y="${e.s.y}" as="sourcePoint"/>`:''}${!e.t.id?`<mxPoint x="${e.t.x}" y="${e.t.y}" as="targetPoint"/>`:''}${e.pts.length?`<Array as="points">${e.pts.map(q=>`<mxPoint x="${Math.round(q.x)}" y="${Math.round(q.y)}"/>`).join('')}</Array>`:''}</mxGeometry></mxCell>`;
      x+=attrs?`<object id="${xa(e.id)}" label="${xa(lbl)}"${attrs}><mxCell style="${xa(st)}" edge="1" parent="${at}"${ends}>${geo}</object>`:`<mxCell id="${xa(e.id)}" value="${xa(lbl)}" style="${xa(st)}" edge="1" parent="${at}"${ends}>${geo}`;}
    return x+`</root></mxGraphModel></diagram>`;});
  return`<mxfile host="VisionChart" type="device">${pages.join('')}</mxfile>`;}

/* ---------- export extensions ---------- */
// Connector e of page p for a copy of that page on which some shapes are missing: a copy that looks as it does on p, with a loose end
// where its shape is gone(id). It carries the VLANs it has on p, too: the end that is left may be a trunk that allows more.
function asOnPage(e,p,gone){const g=edgeGeom(e,p),socket=(k,i)=>{const f=faceSocket(e[k],p);return f?{q:{w:f.q.w,h:f.q.h}}:e[WAY]&&e[WAY].sockets[i];},c=clone(e);c[WAY]=Object.assign({},g,{sockets:[socket('s',0),socket('t',1)],spot:labelSpot(e,p,g),cuts:cutsAt(e,p),net:edgeNet(e,p)});
  for(const[k,end,own]of[['s','A','sif'],['t','B','tif']])if(e[k].id&&gone(e[k].id)){c[k]={x:r1(g[end].x),y:r1(g[end].y)};if(c.data)delete c.data[own];
    // In a file that can be edited the corners become bends, so the connector runs there as well where it is now.
    c.pts=(e.route==='ortho'?g.pts.slice(1,-1):bendsOf(e,p)).map(q=>({x:r1(q.x),y:r1(q.y)}));delete c.auto;}
  return c;}
// A copy of page p holding only the selection and the connectors between selected shapes, for
// "Selection only" exports. A selected connector comes along without the shapes at its ends.
function selectionPage(p){const ids=new Set(sel),ns=p.nodes.filter(n=>ids.has(n.id)),nid=new Set(ns.map(n=>n.id));return Object.assign({},p,{nodes:ns,edges:p.edges.filter(e=>ids.has(e.id)||e.s.id&&e.t.id&&nid.has(e.s.id)&&nid.has(e.t.id)).map(e=>asOnPage(e,p,id=>!nid.has(id)))});}
// exportSVG options added here: selection (export only the selection) and fonts (embed the
// app's @font-face rules, about 170 KB, so the SVG renders identically elsewhere).
const _exs0=exportSVG;exportSVG=function(p=pg(),opt={}){if(opt.selection&&sel.size)p=selectionPage(p);let s=_exs0(p,opt);if(opt.fonts){const fc=document.getElementById('pbFonts')?.textContent||'';s=s.replace(/^(<svg[^>]*>)/,`$1<defs><style>${fc}</style></defs>`);}return s;};
// PNG export, replacing g_tpl.js's: always embeds the fonts so text in the image uses IBM Plex,
// and can export the selection only.
exportPNG=function(scale=2,transparent=false,selection=false){return new Promise((res,rej)=>{const s=exportSVG(pg(),{transparent,selection,fonts:true,here:true});const W=+s.match(/width="(\d+)"/)[1],H=+s.match(/height="(\d+)"/)[1];
  const img=new Image();const url=URL.createObjectURL(new Blob([s],{type:'image/svg+xml'}));img.onload=()=>{const c=document.createElement('canvas');const sc=Math.min(scale,8000/Math.max(W,H));c.width=Math.round(W*sc);c.height=Math.round(H*sc);const x=c.getContext('2d');x.scale(sc,sc);x.drawImage(img,0,0);URL.revokeObjectURL(url);c.toBlob(bl=>bl?res(bl):rej(new Error('png')),'image/png');};img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('svg'));};img.src=url;});};
// Export dialog, replacing g_tpl.js's: what people need most on top (the file for someone who edits it further, a picture, print, the
// homelab YAML), draw.io, CSV, Mermaid and Markdown under More formats, and the options selection only, embed fonts in SVG and light
// colours (ignore the dark theme). An open preview follows every option.
let moreFormats=false;   // stays open until the app is closed, for someone who always takes draw.io
openExport=function(){freshHidden();
  const dl=!!DL||STANDALONE;const B=(id,l)=>`<button class="btn${id.endsWith('dl')?' primary':''}" data-ex="${id}">${l}</button>`;
  const cards=[['json','VisionChart file (.json)','<b>Send this one to someone who edits it further.</b> Every page, layer and data field, hidden ones too. Opens with File → Open.',[dl&&B('json-dl','Download'),B('json-copy','Copy')]],
    ['png','PNG image','For slides, tickets and chat.',[dl&&B('png-dl','Download'),B('png-view','Preview')]],...(STANDALONE?[['print','Print or save as PDF','Uses your browser’s print dialog. Choose “Save as PDF” there.',[B('print-cur','This page'),B('print-all','All pages'),B('print-big','Large, on several sheets')]]]:[]),
    ['svg','SVG vector','Crisp at any size. Opens in browsers, Figma, Inkscape and LibreOffice.',[dl&&B('svg-dl','Download'),B('svg-copy','Copy')]],
    ['yaml','Homelab YAML (.yaml)','Devices, ports, VLANs and links as text, with the notes on devices. Without sticky notes, drawings and positions.',[B('yaml','Export YAML…')]]];
  const more=[['dio','draw.io file (.drawio)','Opens in diagrams.net / draw.io. Shapes and connectors stay editable; icons come across as images.',[dl&&B('dio-dl','Download'),B('dio-copy','Copy XML')]],
    ['csv','Asset inventory (.csv)','Hostnames, IPs, VLANs, criticality and tags for every page. Imports back with File → Import CSV.',[dl&&B('csv-dl','Download'),B('csv-copy','Copy')]],
    ['mmd','Mermaid flowchart','Paste into Markdown, GitHub, Notion or Confluence. Zones become subgraphs.',[dl&&B('mmd-dl','Download .md'),B('mmd-copy','Copy')]],['md','Markdown report','Inventory, STRIDE flags, ATT&CK list and a Mermaid diagram per page.',[dl&&B('md-dl','Download'),B('md-copy','Copy')]]];
  const grid=l=>`<div class="exgrid excards">${l.map(([k,t,d,bs])=>`<div class="excard" data-card="${k}"><b>${t}</b><p>${d}</p><div class="acts">${bs.filter(Boolean).join('')}</div></div>`).join('')}</div>`;
  openDialog('Export',`${grid(cards)}<div class="exmore"><button id="exMore" aria-expanded="${moreFormats}" aria-controls="exMoreList"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg><b>More formats</b> <span class="muted">draw.io, CSV, Mermaid, Markdown</span></button><div id="exMoreList"${moreFormats?'':' hidden'}>${grid(more)}</div></div>
    ${shareField('exRed')}
    <div class="row3" style="max-width:640px"><label class="chk"><input type="checkbox" id="exTrans"> Transparent background</label><label class="chk"><input type="checkbox" id="exSel"${sel.size?'':' disabled'}> Selection only (PNG and SVG)</label><label class="chk"><input type="checkbox" id="exFonts"> Embed fonts in SVG (+170 KB)</label><label class="chk"><input type="checkbox" id="exLight"> Light colours (ignore theme)</label></div>
    ${dimmed&&dimmed.page===pg().id?'<label class="chk"><input type="checkbox" id="exFade" checked> Keep the rest faded, as on screen (PNG, SVG and print)</label>':''}
    <label class="chk" style="max-width:200px">PNG scale <select id="exScale" style="width:80px"><option value="1">1×</option><option value="2" selected>2×</option><option value="3">3×</option><option value="4">4×</option></select></label>
    <div id="exPrev" hidden><img id="pngPrev" alt="PNG preview of the current page"><div class="exprevact">${dl?'<button class="btn primary" data-ex="png-here">Download PNG</button>':''}<span class="muted">${dl?'':'Right-click the image to save it. '}Exports the current page.</span></div></div>
    <textarea id="exText" class="mono" rows="6" hidden aria-label="Export text"></textarea>${dl?'':'<p class="muted" style="margin:0">File downloads aren’t available in this view, so use Copy or the preview image.</p>'}`,'');
  const body=$('.dlg .body'),opts=()=>{window._exportLight=$('#exLight').checked;return{tr:$('#exTrans').checked,sc:+$('#exScale').value,sl:$('#exSel').checked,fo:$('#exFonts').checked,red:$('#exRed').value,fade:!!$('#exFade')&&$('#exFade').checked};};
  body.querySelector('#exMore').onclick=e=>{moreFormats=!moreFormats;e.currentTarget.setAttribute('aria-expanded',String(moreFormats));body.querySelector('#exMoreList').hidden=!moreFormats;};
  // A picture of nothing would look like a fault of the file, so this says why there is none. The dialog stays open for another choice.
  const nothing=(red,sl)=>{const none=withRedaction(red,()=>nothingOn(pg(),sl));if(none)toast(nothingText({sel:sl}),6000);return none;};
  // The picture takes a moment. When an option changes meanwhile, only the last one counts.
  let shot=0;const preview=async()=>{const{tr,sc,sl,red,fade}=opts(),n=++shot;if(nothing(red,sl)){body.querySelector('#exPrev').hidden=true;return;}const bl=await withRedaction(red,()=>asFaded(fade,()=>exportPNG(sc,tr,sl))),img=body.querySelector('#pngPrev');if(n!==shot||!body.isConnected)return;if(/^blob:/.test(img.src))URL.revokeObjectURL(img.src);img.src=URL.createObjectURL(bl);
    // The dialog grows by the picture. It grows downwards only, so that the buttons above stay where they were.
    const box=body.closest('.dlg'),prev=body.querySelector('#exPrev'),top=box.getBoundingClientRect().top;if(prev.hidden&&top>20){box.style.alignSelf='start';box.style.marginTop=top-16+'px';box.style.maxHeight=`calc(100vh - ${top+16}px)`;}prev.hidden=false;};
  body.addEventListener('change',()=>{if(!body.querySelector('#exPrev').hidden)setTimeout(()=>preview().catch(err=>toast('Export failed: '+(err.message||err))),0);});
  body.addEventListener('click',async e=>{const b=e.target.closest('[data-ex]');if(!b)return;const a=b.dataset.ex==='png-here'?'png-dl':b.dataset.ex,{tr,sc,sl,fo,red,fade}=opts();LS.set('patchbay.share',red);
    // Every export below reads the diagram through X, which swaps in a redacted copy when asked to. P: the same for what is a picture.
    const X=f=>withRedaction(red,f),P=f=>X(()=>asFaded(fade,f)),J=f=>red==='none'?f():X(f);
    try{if(/^(png-dl|svg-|print-)/.test(a)&&a!=='print-all'&&nothing(red,sl&&!/^print/.test(a)))return;
      const[title,name]=X(()=>[slug(doc.title),slug(doc.title)+(doc.pages.length>1?'-'+slug(pg().name):'')]);   // file names tell as much as the file
      if(a==='png-dl')offer(name+'.png',await P(()=>exportPNG(sc,tr,sl)));
      else if(a==='png-view'){await preview();const i=body.querySelector('#pngPrev');if(i.decode)await i.decode().catch(()=>{});body.querySelector('#exPrev').scrollIntoView({block:'nearest'});}
      else if(a==='svg-dl')offer(name+'.svg',P(()=>exportSVG(pg(),{transparent:tr,selection:sl,fonts:fo})));else if(a==='svg-copy')copyText(P(()=>exportSVG(pg(),{transparent:tr,selection:sl,fonts:fo})),'SVG');
      else if(a==='json-dl')offer(title+'.visionchart.json',J(()=>JSON.stringify(doc,null,1)));else if(a==='json-copy')copyText(J(()=>JSON.stringify(doc)),'Diagram JSON');
      else if(a==='yaml')openYamlExport();
      else if(a==='dio-dl')offer(title+(STANDALONE?'.drawio':'.drawio.txt'),X(exportDrawio));else if(a==='dio-copy')copyText(X(exportDrawio),'draw.io XML');
      else if(a==='csv-dl')offer(title+'-inventory.csv',X(exportCSV));else if(a==='csv-copy')copyText(X(exportCSV),'Inventory CSV');
      else if(a==='mmd-dl')offer(name+'.mermaid.md','```mermaid\n'+X(()=>exportMermaid())+'\n```\n');else if(a==='mmd-copy')copyText(X(()=>exportMermaid()),'Mermaid');
      else if(a==='md-dl')offer(title+'-report.md',X(exportMarkdown));else if(a==='md-copy')copyText(X(exportMarkdown),'Markdown report');
      else if(/^print-/.test(a)&&P(()=>printDiagram(a==='print-all',a==='print-big')))closeDialog();}
    catch(err){toast('Export failed: '+(err.message||err));}});
};
// Print the current page or all pages through the browser's print dialog ("Save as PDF" there
// gives a PDF). Each page is printed from its exported SVG in a temporary #printArea that the
// print stylesheet shows instead of the app. Paper is white, so the light colours are used whatever the theme; the
// sheet turns with the drawing. sheets: at reading size over as many sheets as that takes, with an overlap for gluing.
// n: how many sheets, none: how many pages on which nothing is drawn; those are left out.
function fillPrintArea(all,sheets){const old=document.getElementById('printArea');if(old)old.remove();const area=document.createElement('div');area.id='printArea';const light=window._exportLight;let html='',wide=0,n=0,none=0;
  window._exportLight=true;try{(all?doc.pages:[pg()]).forEach((q,k)=>asDrawn(q,p=>{if(nothingOn(p)){none++;return;}const s=exportSVG(p,{transparent:true,here:true}),[x,y,W,H]=s.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number),land=W>H*1.05,add=(t,svg)=>{n++;if(land)wide++;html+=`<section class="${land?'wide':'tall'}"><h2>${esc(t)}</h2>${svg}</section>`;};
      const over=30,size=land?[970,620]:[680,900],at=f=>{const[a,b]=size.map(v=>v*f);return[a,b,Math.max(1,Math.ceil((W-over)/(a-over))),Math.max(1,Math.ceil((H-over)/(b-over)))];};
      // A little smaller often saves a whole row, and 40 sheets are enough.
      let B=at(1);for(let f=1.05;f<=1.3||B[2]*B[3]>40;f*=1.05){const t=at(f);if(t[2]*t[3]<B[2]*B[3])B=t;}const[tw,th,c,r]=B;if(!sheets||c*r===1){add(p.name,s);return;}
      // Sheets on which nothing is drawn are left out.
      const at0=q=>({x:q.x-q.w/2,y:q.y-q.h/2,w:q.w,h:q.h}),shapes=sceneItems(p,true),things=[...inkBoxes([...shapes.cont,...shapes.nodes].map(x=>x[1])).filter(Boolean),...p.edges.filter(e=>!isHidden(e,p)).flatMap(e=>{const g=edgeGeom(e,p).pts,d=shownData(e,p);return[...g.slice(1).map((q,i)=>boxOf([g[i],q])),labelPlace(e,p),...[nameSpot(d.sport,e,p,g,false),nameSpot(d.tport,e,p,g,true)].map(q=>q&&at0(q))].filter(Boolean);})],x0=x-(c*(tw-over)+over-W)/2,y0=y-(r*(th-over)+over-H)/2,id='prn'+k;
      html+=`<svg class="prdef" width="0" height="0"><defs><g id="${id}">${s.replace(/^<svg[^>]*>|<\/svg>$/g,'')}</g></defs></svg>`;
      for(let i=0;i<r;i++)for(let j=0;j<c;j++){const v={x:x0+j*(tw-over),y:y0+i*(th-over),w:tw,h:th};if(things.some(o=>o.x<v.x+v.w&&o.x+o.w>v.x&&o.y<v.y+v.h&&o.y+o.h>v.y))add(`${p.name} · row ${i+1} of ${r}, column ${j+1} of ${c}`,`<svg viewBox="${[v.x,v.y,v.w,v.h].map(r1).join(' ')}" width="${Math.round(tw)}" height="${Math.round(th)}"><use href="#${id}"/></svg>`);}}));}finally{window._exportLight=light;}
  if(!n&&!all)html=`<section class="tall"><h2>${esc(pg().name)}</h2><p>Nothing is drawn on this page.</p></section>`;   // printed from the menu of the browser, which cannot be stopped
  area.innerHTML=(wide?`<style>${wide===n?'@page{size:landscape}':'@page wide{size:landscape}@page tall{size:portrait}#printArea .wide{page:wide}#printArea .tall{page:tall}'}</style>`:'')+html;document.body.appendChild(area);document.body.classList.add('printing');return{area,n,none};}
// Returns false when there is nothing to print; then it has said so.
function printDiagram(all,sheets){const{area,n,none}=fillPrintArea(all,sheets);if(!n){area.remove();document.body.classList.remove('printing');toast(nothingText({all,print:true}),6000);return false;}
  if(sheets)toast(n===1?'It fits on one sheet':`${n} sheets`);else if(none)toast(`${none} page${none===1?'':'s'} left out: nothing is drawn there`,5000);
  // The print layout stays until afterprint (Chrome 63, Firefox 6, Safari 13), or failing that the next press or key in the app.
  // No timer: print() returns before printing ends in some browsers (iOS Safari), and a timed clean-up would print the app instead.
  let gone=false;const done=()=>{if(gone)return;gone=true;area.remove();if(!document.getElementById('printArea'))document.body.classList.remove('printing');
    window.removeEventListener('afterprint',done);window.removeEventListener('pointerdown',done,true);window.removeEventListener('keydown',done,true);};
  window.addEventListener('afterprint',done);
  setTimeout(()=>{try{window.print();}catch(_){toast('Printing isn’t available here');done();return;}
    setTimeout(()=>{if(gone)return;window.addEventListener('pointerdown',done,true);window.addEventListener('keydown',done,true);},0);},60);return true;}

// Printing from the browser's own menu: the page as well, not the app around it.
window.addEventListener('beforeprint',()=>{if(!STANDALONE||document.getElementById('printArea'))return;const{area}=fillPrintArea(false),done=()=>{area.remove();if(!document.getElementById('printArea'))document.body.classList.remove('printing');window.removeEventListener('afterprint',done);};window.addEventListener('afterprint',done);});

/* ---------- menus ---------- */
// Menubar additions: File (open any supported file, import CSV, saved copies, print), Edit (find
// & replace), View (line jumps, rulers, mouse-wheel behaviour, colour by), Arrange (wrap in zone,
// fit zone), Insert (tables) and Reports (check diagram).
(function(){const fl=MENUS[0][1],vw=MENUS[2][1],ar=MENUS[3][1],ins=MENUS[4][1],rp=MENUS[5][1],ed=MENUS[1][1];
  MENUS[0][1]=()=>{const a=fl().map(x=>x.l==='Open file…'?Object.assign({},x,{l:'Open or import a file…',a:()=>fileAny.click()}):x);const i=a.findIndex(x=>x.l==='Import image…');
    a.splice(i,0,{l:'Import CSV inventory…',a:openImportCSV});const j=a.findIndex(x=>x.l==='Save in this browser');a.splice(j<0?a.length:j,0,{l:'Rename diagram…',a:()=>renameDiagram()});a.splice(j+2,0,{l:'Save a copy in this browser…',a:saveCopy},{l:'Open a saved copy…',a:openSaved});
    if(STANDALONE)a.push({l:'Print…',k:'Ctrl+P',a:()=>printDiagram(false)});return a;};
  MENUS[1][1]=()=>{const a=ed();const i=a.findIndex(x=>x.l==='Find…');if(i>=0)a[i]=Object.assign({},a[i],{l:'Find & replace…'});return a;};
  MENUS[2][1]=()=>{const a=vw();const i=a.findIndex(x=>x.l==='Smart guides')+1;a.splice(i,0,{l:'Line jumps',ck:()=>!!pg().settings.jumps,a:()=>{pg().settings.jumps=!pg().settings.jumps;commit();requestRender();renderProps();}},{l:'Note marks',ck:()=>noteMarks(pg()),a:()=>{const s=pg().settings;if(noteMarks(pg()))s.noteMarks=false;else delete s.noteMarks;commit();requestRender();renderProps();}},{l:'Rulers',ck:()=>showRulers,a:()=>{showRulers=!showRulers;LS.set('patchbay.rulers',showRulers?'1':'0');requestRender();}},
      {l:'Scroll wheel zooms (mouse)',ck:()=>wheelZoom,a:()=>{wheelZoom=!wheelZoom;LS.set('patchbay.wheel',wheelZoom?'zoom':'pan');toast(wheelZoom?'Mouse wheel zooms; touchpad two-finger scroll still pans':'Scrolling pans; pinch or Ctrl+scroll zooms');}},'-',{h:'Colour shapes by'},
      ...COLORBY.map(([k,l])=>({l:k?l:'Nothing',ck:()=>(pg().settings.colorBy||'')===k,a:()=>{pg().settings.colorBy=k;commit();requestRender();renderProps();}})));return a;};
  MENUS[3][1]=()=>{const a=ar();const i=a.findIndex(x=>x.l==='Group');a.splice(i,0,{l:'Wrap selection in zone',a:wrapInZone,dis:()=>!selNodes().some(n=>n.kind!=='container')},{l:'Fit zone to contents',a:fitZone,dis:()=>!selNodes().some(n=>n.kind==='container')});return a;};
  MENUS[4][1]=()=>{const a=ins();a.splice(2,0,{l:'Table',a:()=>insertAtCenter('t_table')},{l:'Firewall rule table',a:()=>insertAtCenter('t_fwrules')},{l:'IP plan table',a:()=>insertAtCenter('t_ipplan')});return a;};
  MENUS[5][1]=()=>[{l:'Check diagram',a:openCheck},'-',...rp()];})();
// Ctrl / Cmd + P prints (standalone only); Ctrl / Cmd + O opens a file.
window.addEventListener('keydown',e=>{if(keepsKey(e))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='p'&&STANDALONE){e.preventDefault();printDiagram(false);}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o'){e.preventDefault();fileAny.click();}});
/* drag-and-drop files onto the canvas */
stage.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();e.dataTransfer.dropEffect=presenting?'none':'copy';}});
// Dropped images become image nodes; any other file goes through importText.
stage.addEventListener('drop',async e=>{const f=e.dataTransfer.files[0];if(!f)return;e.preventDefault();if(presenting)return;await importFile(f,true);});

