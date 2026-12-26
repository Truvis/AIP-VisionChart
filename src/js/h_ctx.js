/*
 * h_ctx.js: the selection toolbar and its popovers, format painter, connect in sequence, page
 * legend and presentation mode
 *
 * The selection toolbar (#ctxbar) holds the most common actions for what is selected; buttons with
 * a popover (colour, line, font, badge, swap icon…) open a panel (#ctxPop) under the toolbar. It has
 * a fixed place at the top centre of the canvas (CSS), so it never lies on the neighbours of the
 * selection or on its connect arrows. View > Tool bar next to the selection makes it follow the
 * selection instead, except on screens up to 600 px wide.
 */
/* ============================== CONTEXTUAL TOOLBAR ============================== */
// Toolbar icons (24 × 24 stroke paths).
const CI={
  fill:'<path d="M4 12 11 5l7 7-7 7z"/><path d="M8 2.5 11 5"/><path d="M19.5 15.5s1.8 2.2 1.8 3.4a1.8 1.8 0 0 1-3.6 0c0-1.2 1.8-3.4 1.8-3.4z"/>',
  line:'<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>',textc:'<path d="M6 16 12 4l6 12M8.3 11.5h7.4"/>',
  font:'<path d="M3 18 8 6l5 12M5 14h6"/><path d="M15 12.5a3 3 0 1 1 0 4.5M21 11v7"/>',bold:'<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic:'<path d="M10 5h8M6 19h8M14 5l-4 14"/>',underline:'<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  alignL:'<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',alignC:'<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',alignR:'<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  front:'<rect x="9" y="9" width="11" height="11" rx="1.5" fill="currentColor" fill-opacity=".28"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>',back:'<rect x="4" y="4" width="11" height="11" rx="1.5" fill="currentColor" fill-opacity=".28"/><path d="M19 9v10a1 1 0 0 1-1 1H8"/>',
  dup:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',unlock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',more:'<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  flipH:'<path d="M12 3v18M9 7 4 17h5zM15 7l5 10h-5z"/>',flipV:'<path d="M3 12h18M7 9l10-5v5zM7 15l10 5v-5z"/>',
  straight:'<path d="M4 19 20 5"/>',ortho:'<path d="M4 19h8V5h8"/>',curved:'<path d="M4 19C12 19 12 5 20 5"/>',
  aStart:'<path d="M20 12H5M10 7l-5 5 5 5"/>',aEnd:'<path d="M4 12h15M14 7l5 5-5 5"/>',flow:'<path d="M3 12h3M9 12h3M15 12h2"/><path d="M17 8l4 4-4 4"/>',
  preset:'<path d="M12 3l2.2 5.2L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.8z"/>',reverse:'<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
  label:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',badge:'<circle cx="10" cy="10" r="6"/><circle cx="17" cy="17" r="4" fill="currentColor" fill-opacity=".35"/>',
  swap:'<path d="M7 4v13M4 14l3 3 3-3M17 20V7M14 10l3-3 3 3"/>',tile:'<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3"/>',
  crit:'<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',alignObj:'<path d="M4 3v18"/><rect x="8" y="5" width="11" height="5" rx="1"/><rect x="8" y="14" width="7" height="5" rx="1"/>',
  group:'<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 2.5"/><rect x="7" y="7" width="5" height="5"/><rect x="12" y="12" width="5" height="5"/>',
  ungroup:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><path d="M14 7h4v4M10 17H6v-4" stroke-dasharray="2 2"/>',
  chain:'<circle cx="5" cy="17" r="2.5"/><circle cx="19" cy="17" r="2.5"/><circle cx="12" cy="6" r="2.5"/><path d="M6.5 15 10.5 8M13.5 8l4 7"/>',
  painter:'<rect x="4" y="3" width="13" height="6" rx="1.5"/><path d="M17 6h3v5h-8v3"/><rect x="10.5" y="14" width="3" height="7" rx="1"/>',
  inspector:'<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  zoomsel:'<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3M8 11h6M11 8v6"/>',same:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 17.5l2 2 4-4"/>',
  tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',shape:'<rect x="3" y="3" width="8" height="8" rx="1"/><circle cx="17" cy="7" r="4"/><path d="M7 13.5l4 7H3zM14 14h7v7h-7z"/>',
  rack:'<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M5 8h14M5 13h14"/>',minus:'<path d="M6 12h12"/>',plus:'<path d="M6 12h12M12 6v12"/>',
  opacity:'<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" fill-opacity=".35"/>',linew:'<path d="M4 6h16" stroke-width="1"/><path d="M4 12h16" stroke-width="2.2"/><path d="M4 18h16" stroke-width="3.6"/>',
  valign:'<path d="M5 12h14M12 4v5M9 6.5 12 9l3-2.5M12 20v-5M9 17.5l3-2.5 3 2.5"/>',legend:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M6 9h4M13 9h5M6 15h4M13 15h5"/>'};
const svgI=k=>`<svg viewBox="0 0 24 24">${CI[k]||''}</svg>`;
// Extended colour palette for the colour popover.
const EXT=['#ffffff','#f1f5f9','#cbd5e1','#94a3b8','#64748b','#334155','#0f172a','#dbeafe','#3b74e0','#1e3a8a','#ccfbf1','#1f97ab','#dcfce7','#23a06f','#166534','#fef3c7','#cf8d17','#fde58a','#ffedd5','#e0742e','#fee2e2','#dc4a4a','#991b1b','#fce7f3','#b14ea0','#ede9fe','#8162e0','#000000'];
// The last ten custom colours the user applied (localStorage patchbay.colors).
const recentColors=()=>{try{return JSON.parse(LS.get('patchbay.colors')||'[]');}catch(_){return[];}};
function pushColor(c){if(!/^#[0-9a-f]{6}$/i.test(c))return;const r=recentColors().filter(x=>x.toLowerCase()!==c.toLowerCase());r.unshift(c);LS.set('patchbay.colors',JSON.stringify(r.slice(0,10)));}

// The toolbar and popover live inside the canvas stage, so they are positioned in stage
// coordinates.
const ctxEl=document.createElement('div');ctxEl.id='ctxbar';ctxEl.setAttribute('role','toolbar');ctxEl.setAttribute('aria-label','Selection tools');ctxEl.hidden=true;stage.appendChild(ctxEl);
const popEl=document.createElement('div');popEl.id='ctxPop';popEl.hidden=true;stage.appendChild(popEl);
// ctxKey: signature of the selection the toolbar was built for (rebuild only when it changes);
// ctxItemsCur: the toolbar's current items; popState: the open popover, if any; presenting:
// true during presentation mode.
let ctxKey='',ctxItemsCur=[],popState=null,presenting=false;
const S1=()=>selNodes(),E1=()=>selEdges();
// CSS colour for a style value: 'auto' becomes the theme variable, 'none' transparent.
function resolveColor(v,auto){if(!v||v==='auto')return`var(--d-${auto})`;if(v==='none')return'transparent';return v;}
// The single kind shared by the selected shapes (text labels count as their own kind), or
// 'mixed'.
function nodeKindKey(ns){const k=new Set(ns.map(n=>n.kind==='shape'&&n.type==='text'?'text':n.kind));return k.size===1?[...k][0]:'mixed';}
// Follow the selection (the older behaviour, patchbay.bar = near) or stay at the top of the canvas?
let barNear=LS.get('patchbay.bar')==='near';
const barFixed=()=>!barNear||innerWidth<=600;
// The lower edge of the fixed place in px from the top of the canvas, or 0 when there is none to keep clear of. fit(), new shapes and
// the Tab key keep the drawing below it, whether the bar is shown at the moment or not.
const barEnd=()=>barFixed()&&!presenting?(parseFloat(getComputedStyle(ctxEl).top)||0)+(COARSE?50:42):0;
function setBarNear(on){barNear=on;LS.set('patchbay.bar',on?'near':'top');placeBar();requestOverlay();toast(on?'The tool bar follows the selection':'The tool bar stays at the top of the canvas');}
function placeBar(){stage.classList.toggle('barfix',barFixed());}
placeBar();window.addEventListener('resize',placeBar);
// The order of the buttons, whatever the modules added: first what is used most, at the same place for every kind of shape (text, colour,
// line, font), then copy and delete, then the rest. "More" is always last, and in sight when the bar is wider than the canvas.
const BAR_FIRST=['lbl','rackins','addr','addc','align','group','ungroup','fill','ic','zc','ifill','thc','ecol','stroke','line','eline','zline','font'],BAR_NEXT=['dup','del'];
function barOrder(items){const pick=l=>l.map(id=>items.find(x=>x.id===id)).filter(Boolean),parts=[pick(BAR_FIRST),pick(BAR_NEXT)],put=new Set(parts.flat()),more=items.filter(x=>x.id==='more');
  let part=[];for(const x of items){if(x.t==='sep'){parts.push(part);part=[];}else if(!put.has(x)&&x.id!=='more')part.push(x);}parts.push(part,more);
  return parts.filter(p=>p.length).flatMap((p,i)=>i?[{t:'sep'},...p]:p);}
// Toolbar items for the selection:
//   connectors only   line colour, width and style, routing (straight / elbow / curved), start and
//                     end arrows, animate flow, presets, reverse, edit label, label colour and size
//   shapes            per kind: fill / border / text colours, font, bold / italic, change shape;
//                     icon colour, badge, swap icon, background tile; zone colour, tag, border and
//                     whether contents move with the zone; rack height; block type and top glyph;
//                     image opacity; criticality
//   several shapes    align & distribute, group / ungroup, connect in sequence
//   shapes and lines  line colour, width and style, start and end arrows; opacity counts for both
//   always            duplicate, delete, format painter, More (opens the full context menu)
// Item forms: B() a button with an action, Cc() a colour popover bound to a style field, Pp() any
// other popover, sep() a divider. Later modules wrap this function to add items.
function ctxItems(){
  const ns=S1(),es=E1();const it=[];const B=(id,ic,title,act,on)=>it.push({t:'btn',id,ic,title,act,on});const Cc=(id,ic,title,scope,key,auto,opts={})=>{const objs=scope==='n'?ns:es;const v=common(objs,key);it.push({t:'pop',id,ic,title,pop:'color',arg:{scope,key,auto,opts,title},bar:differ(objs,key)?'linear-gradient(90deg,#dc4a4a,#3b74e0,#23a06f)':resolveColor(v,auto)});};
  const Pp=(id,ic,title,pop,arg)=>it.push({t:'pop',id,ic,title,pop,arg});const sep=()=>it.push({t:'sep'});
  if(!ns.length&&es.length){
    Cc('ecol','line','Line colour','e','style.stroke','edge',{auto:true});Pp('eline','linew','Line width & style','line',{scope:'e'});sep();
    for(const r of['straight','ortho','curved'])B('r-'+r,r,{straight:'Straight',ortho:'Elbow',curved:'Curved'}[r],()=>applyAll('e','route',r),es.every(e=>e.route===r));sep();
    Pp('astart','aStart','Start arrow','arrow',{which:'start'});Pp('aend','aEnd','End arrow','arrow',{which:'end'});B('flow','flow','Animate flow',()=>applyAll('e','style.flow',!es.every(e=>e.style.flow)),es.every(e=>e.style.flow));
    Pp('presets','preset','Line presets','presets',{});B('rev','reverse','Reverse direction',()=>reverseLines(es));sep();
    if(es.length===1)B('lbl','label','Edit label',()=>editLabel(es[0],true));Cc('etxt','textc','Label colour','e','style.text','text');Pp('efont','font','Label size','font',{scope:'e',sizeOnly:true});sep();
    B('dup','dup','Duplicate',()=>duplicate());B('del','trash','Delete',deleteSel);B('painter','painter','Format painter',startPainter,!!ui.painter);B('more','more','More actions',null);
    return it;}
  const k=nodeKindKey(ns),one=ns.length===1?ns[0]:null;
  if(k==='shape'&&ns.every(n=>n.type!=='text')){Cc('fill','fill','Fill','n','style.fill','fill',{none:true});Cc('stroke','line','Line colour','n','style.stroke','stroke',{none:true});Pp('line','linew','Line, corners & effects','line',{scope:'n'});sep();
    Cc('tc','textc','Text colour','n','style.text','text');Pp('font','font','Font','font',{scope:'n',align:true});B('b','bold','Bold (Ctrl+B)',()=>toggleStyle('bold'),ns.every(n=>n.style.bold));B('i','italic','Italic (Ctrl+I)',()=>toggleStyle('italic'),ns.every(n=>n.style.italic));sep();
    Pp('shape','shape','Change shape','shape',{});B('fh','flipH','Flip horizontal',()=>flip('flipH'),ns.every(n=>n.style.flipH));}
  else if(k==='text'){Cc('tc','textc','Text colour','n','style.text','text');Pp('font','font','Font','font',{scope:'n',align:true});B('b','bold','Bold (Ctrl+B)',()=>toggleStyle('bold'),ns.every(n=>n.style.bold));
    B('i','italic','Italic (Ctrl+I)',()=>toggleStyle('italic'),ns.every(n=>n.style.italic));B('u','underline','Underline (Ctrl+U)',()=>toggleStyle('underline'),ns.every(n=>n.style.underline));Cc('fill','fill','Background','n','style.fill','fill',{none:true});}
  else if(k==='icon'){Cc('ic','fill','Icon colour','n','style.color','stroke',{auto:false,pal:CATPAL});B('tile','tile','Background tile',()=>applyAll('n','style.tile',!ns.every(n=>n.style.tile)),ns.every(n=>n.style.tile));
    Pp('badge','badge','Corner badge','badge',{});Pp('swap','swap','Swap icon','swap',{});B('fh','flipH','Flip horizontal',()=>flip('flipH'),ns.every(n=>n.style.flipH));sep();
    Cc('tc','textc','Label colour','n','style.text','text');Pp('font','font','Label font','font',{scope:'n'});sep();Pp('crit','crit','Criticality','crit',{});}
  else if(k==='container'){Cc('zc','fill','Zone colour','n','style.color','stroke',{auto:false,pal:CATPAL});Pp('zline','linew','Border & tint','line',{scope:'n',zone:true});if(ns.every(n=>n.type!=='rack'))Pp('tag','tag','Tag (VLAN, CIDR)','tag',{});else Pp('units','rack','Rack height','units',{});sep();
    Cc('tc','textc','Label colour','n','style.text','text');Pp('font','font','Label font','font',{scope:'n'});B('carry','group','Move contents with zone',()=>applyAll('n','style.carry',!ns.every(n=>n.style.carry!==false)),ns.every(n=>n.style.carry!==false));}
  else if(k==='rackdev'){Cc('fill','fill','Faceplate','n','style.fill','fill');Cc('stroke','line','Outline','n','style.stroke','stroke');Cc('tc','textc','Text colour','n','style.text','text');Pp('ru','rack','Height in U','rackU',{});}
  else if(k==='iso'){Cc('ifill','fill','Block colour','n','style.fill','fill',{auto:false,pal:CATPAL.concat(['#94a3b8','#475569','#cbd5e1'])});Pp('glyph','swap','Top glyph','glyph',{});Pp('iso','shape','Block type','isotype',{});sep();
    Cc('tc','textc','Label colour','n','style.text','text');Pp('font','font','Label font','font',{scope:'n'});Pp('crit','crit','Criticality','crit',{});}
  else if(k==='image'){Pp('line','opacity','Opacity & border','line',{scope:'n',image:true});Cc('stroke','line','Border colour','n','style.stroke','stroke',{auto:false,none:true});}
  else{Cc('tc','textc','Text colour','n','style.text','text');Pp('font','font','Font','font',{scope:'n',sizeOnly:true});Pp('line','opacity','Opacity','line',{scope:'n',opOnly:true});}
  if(one)B('lbl','label','Edit label',()=>editLabel(one));
  sep();
  if(ns.length>1){Pp('align','alignObj','Align & distribute','align',{});const grouped=ns.every(n=>n.group&&n.group===ns[0].group);B(grouped?'ungroup':'group',grouped?'ungroup':'group',grouped?'Ungroup':'Group',()=>{grouped?ungroupSel():groupSel();ctxKey='';requestOverlay();});
    B('chain','chain','Connect in sequence',connectSequence);sep();}
  if(es.length){Cc('ecol','line','Line colour','e','style.stroke','edge',{auto:true});Pp('eline','linew','Line width & style','line',{scope:'e'});Pp('astart','aStart','Start arrow','arrow',{which:'start'});Pp('aend','aEnd','End arrow','arrow',{which:'end'});sep();}
  B('front','front','Bring to front',()=>zOrder('front'));B('back','back','Send to back',()=>zOrder('back'));B('dup','dup','Duplicate (Ctrl+D)',()=>duplicate());
  const locked=ns.every(n=>n.locked);B('lock',locked?'unlock':'lock',locked?'Unlock':'Lock',()=>{lockSel(!locked);ctxKey='';requestOverlay();},locked);B('del','trash','Delete',deleteSel);
  B('painter','painter','Format painter: copy this style to other shapes',startPainter,!!ui.painter);B('more','more','More actions',null);
  return it;
}
function ctxHTML(items){return items.map(x=>x.t==='sep'?'<span class="vsep"></span>':`<button class="ibtn${x.bar?' cbtn':''}" data-cid="${x.id}" title="${esc(x.title)}" aria-label="${esc(x.title)}"${x.on!=null?` aria-pressed="${!!x.on}"`:''}${x.pop?` aria-haspopup="true" aria-expanded="${popState?.id===x.id}"`:''}>${svgI(x.ic)}${x.bar?`<span class="bar" style="background:${x.bar}"></span>`:''}</button>`).join('');}
// Cheap signature of everything the toolbar depends on (ids, styles, routing, lock, group,
// type…). Large selections use the id list only.
function selKey(){const objs=[...S1(),...E1()];return objs.length>40?[...sel].join(',')+objs.length:JSON.stringify(objs.map(o=>[o.id,o.style,o.route,o.locked,o.group,o.type,!!o.label,o.data?.link,o.cells?o.cells.length+'x'+o.cells[0].length:0]))+(ui.painter?'P':'');}
// The bar comes up at the top while the pointer may still be there: the second press of a double-click would hit a button. So it
// waits until that moment is over.
let barWait=0,barW=0;
function underPress(){const q=op&&!op.moved?{x:op.sx,y:op.sy,t:Infinity}:lastTap,left=q.t+400-performance.now();if(!(left>0))return false;
  const r=canvasRect(),y=q.y-r.top,end=barEnd();if(y>end+4||y<end-54||barW&&Math.abs(q.x-r.left-r.width/2)>barW/2+20)return false;clearTimeout(barWait);if(left<1e4)barWait=setTimeout(requestOverlay,left+10);return true;}
// Show, rebuild and position the toolbar after any change. It hides while something is dragged (its fixed place does not
// have to be cleared for a pan), while a label is being edited and during presentations.
function updateCtx(){
  const fixed=barFixed(),busy=op&&op.moved&&!(fixed&&op.type==='pan'),show=!!sel.size&&!busy&&!ui.editing&&!presenting&&!(fixed&&underPress())&&!onLocked();   // nothing in it would work
  stage.classList.toggle('barred',show&&fixed);
  if(!show){ctxEl.hidden=true;if(!sel.size||presenting)closePop();else popEl.hidden=true;return;}
  const key=selKey();if(key!==ctxKey){ctxKey=key;barW=0;ctxItemsCur=barOrder(ctxItems());
    // Whoever works with the keyboard stays on the button; for everybody else the keyboard belongs to the canvas.
    const a=document.activeElement,at=document.documentElement.classList.contains('kbd')&&ctxEl.contains(a)&&a.dataset.cid;ctxEl.innerHTML=ctxHTML(ctxItemsCur);if(at)ctxEl.querySelector(`[data-cid="${at}"]`)?.focus({preventScroll:true});if(popState)renderPop();}
  ctxEl.hidden=false;positionCtx();if(popState){popEl.hidden=false;positionPop();}
}
// Screen-space box around the selection, including labels drawn under icons and blocks.
function selScreenBox(){const v=pg().view;const bs=S1().map(n=>{const b=nodeBox(n);if(['icon','iso','image'].includes(n.kind)){const lb=labelBox(n);return{x:b.x,y:b.y,w:b.w,h:lb.y+lb.h-b.y};}return b;});
  for(const e of E1()){const g=edgeGeom(e);const xs=g.pts.map(q=>q.x),ys=g.pts.map(q=>q.y);bs.push({x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)});}
  const b=unionBox(bs);if(!b)return null;return{x:b.x*v.z+v.x,y:b.y*v.z+v.y,w:b.w*v.z,h:b.h*v.z};}
// View > Tool bar next to the selection: centred above the selection, clear of the rotate handle and the connect arrows of a
// single shape; below when there is no room above. A shape taller than the canvas gets it inside its upper edge. The
// fixed place is a matter of CSS.
function positionCtx(){
  if(barFixed()){ctxEl.style.left='';ctxEl.style.top='';if(!barW)barW=ctxEl.offsetWidth;return;}
  const b=selScreenBox();if(!b)return;const W=stage.clientWidth,H=stage.clientHeight,bw=ctxEl.offsetWidth,bh=ctxEl.offsetHeight;
  const one=sel.size===1&&S1()[0],arrows=one&&one.kind!=='container',up=b.y-bh-(arrows?ABOVE+2:14)-(byFinger?20:0),down=b.y+b.h+(arrows?ABOVE:16);let top=up;if(top<8)top=down;if(top+bh>H-70)top=clamp(up>=8?up:b.y+14,8,Math.max(8,H-70-bh));
  let left=b.x+b.w/2-bw/2;left=clamp(left,8,Math.max(8,W-bw-8));ctxEl.style.left=Math.round(left)+'px';ctxEl.style.top=Math.round(clamp(top,8,Math.max(8,H-bh-8)))+'px';}
// Presses on the toolbar or popover must not reach the canvas (they would clear the selection).
ctxEl.addEventListener('pointerdown',e=>e.stopPropagation());popEl.addEventListener('pointerdown',e=>e.stopPropagation());
// Toolbar click: More opens the context menu under the button; popover buttons toggle their
// popover; everything else runs its action.
ctxEl.addEventListener('click',e=>{const b=e.target.closest('[data-cid]');if(!b)return;const it=ctxItemsCur.find(x=>x.id===b.dataset.cid);if(!it)return;
  if(it.id==='more'){const r=b.getBoundingClientRect();closePop();openCtx(r.left,r.bottom+6,{type:S1().length?'node':'edge',id:[...sel][0]});return;}
  if(it.pop){if(popState&&popState.id===it.id){closePop();}else{popState={id:it.id,pop:it.pop,arg:it.arg};renderPop();}ctxEl.querySelectorAll('[aria-haspopup]').forEach(x=>x.setAttribute('aria-expanded',popState?.id===x.dataset.cid));return;}
  closePop();it.act&&it.act();ctxKey='';requestOverlay();});
// Pressing anywhere outside the toolbar and popover closes the popover.
document.addEventListener('pointerdown',e=>{if(popState&&!popEl.contains(e.target)&&!ctxEl.contains(e.target))closePop();},true);
function closePop(){popState=null;popEl.hidden=true;popEl.innerHTML='';ctxEl.querySelectorAll('[aria-expanded="true"]').forEach(x=>x.setAttribute('aria-expanded','false'));}
// Place the popover under its button. At the fixed place it is made as low as the room below asks for and scrolls; next to a
// selection it goes above its button when there is no room below.
function positionPop(){if(!popState)return;const b=ctxEl.querySelector(`[data-cid="${popState.id}"]`);if(!b){closePop();return;}const sr=stage.getBoundingClientRect(),br=b.getBoundingClientRect(),read=popEl.scrollTop;popEl.style.maxHeight='';
  const W=stage.clientWidth,H=stage.clientHeight,pw=popEl.offsetWidth,ph=popEl.offsetHeight;let left=br.left-sr.left+br.width/2-pw/2;left=clamp(left,8,Math.max(8,W-pw-8));
  let top=br.bottom-sr.top+8;const room=H-top-8;if(ph>room&&barFixed()&&room>=140)popEl.style.maxHeight=room+'px';else if(ph>room){const above=br.top-sr.top-ph-8;top=above>=8?above:Math.max(8,H-ph-8);}popEl.style.left=Math.round(left)+'px';popEl.style.top=Math.round(top)+'px';popEl.scrollTop=read;}

/* popovers */
const chipBtn=(attrs,inner,on,title='')=>`<button class="pchip" ${attrs} aria-pressed="${!!on}"${title?` title="${esc(title)}"`:''}>${inner}</button>`;
// Attributes for a popover button that sets one style field: scope, key and a JSON value.
const setA=(scope,key,val)=>`data-set="${scope}" data-key="${key}" data-val='${esc(JSON.stringify(val))}'`;
// Popover content by kind: colour (palette, recent colours, hex entry and native picker), line
// (width, dash, corners, opacity, effects), font, arrow ends, connector presets, corner badge,
// swap icon, change shape, isometric block type, criticality, align, zone tag and rack height.
// Later modules wrap this function to add kinds.
function renderPop(){
  if(!popState)return;const{pop,arg}=popState;const ns=S1(),es=E1();let h='';
  if(pop==='color'){const objs=arg.scope==='n'?ns:es;const v=common(objs,arg.key);const pal=arg.opts.pal||EXT;
    h+=`<div class="ph">${esc(arg.title)}</div><div class="cgrid">`;
    if(arg.opts.auto!==false)h+=`<button class="csw auto" ${setA(arg.scope,arg.key,'auto')} aria-pressed="${v==='auto'}" title="Automatic: follows light/dark theme"></button>`;
    if(arg.opts.none)h+=`<button class="csw none" ${setA(arg.scope,arg.key,'none')} aria-pressed="${v==='none'}" title="None"></button>`;
    h+=pal.map(c=>`<button class="csw" style="background:${c}" ${setA(arg.scope,arg.key,c)} aria-pressed="${String(v).toLowerCase()===c}" title="${c}"></button>`).join('')+'</div>';
    const rc=recentColors();if(rc.length)h+=`<div class="ph">Recent</div><div class="cgrid">${rc.map(c=>`<button class="csw" style="background:${c}" ${setA(arg.scope,arg.key,c)} aria-pressed="${String(v).toLowerCase()===c.toLowerCase()}" title="${c}"></button>`).join('')}</div>`;
    h+=`<div class="prow"><input type="text" class="mono" id="hexIn" value="${/^#/.test(v||'')?v:''}" placeholder="#3b74e0" aria-label="Hex colour" maxlength="7"><input type="color" id="nativeIn" value="${/^#[0-9a-f]{6}$/i.test(v||'')?v:'#3b74e0'}" aria-label="Pick a colour"><button class="btn" id="hexGo">Apply</button></div>`;}
  else if(pop==='line'){const sc=arg.scope,objs=sc==='n'?ns:es;
    if(!arg.zone&&!arg.opOnly&&!arg.image){const sw=common(objs,'style.sw');h+=`<div class="ph">Width</div><div class="pchips">${(sc==='e'?[1,1.5,1.75,2,3,4,6]:[0,.5,1,1.5,2,3,4,6]).map(x=>chipBtn(setA(sc,'style.sw',x),x===0?'None':x+'px',sw===x)).join('')}</div>`;}
    if(arg.image){const sw=common(objs,'style.sw');h+=`<div class="ph">Border width</div><div class="pchips">${[0,1,2,3,4,6].map(x=>chipBtn(setA(sc,'style.sw',x),x?x+'px':'None',sw===x)).join('')}</div>`;}
    if(!arg.opOnly&&!arg.image){const d=common(objs,'style.dash');h+=`<div class="ph">Style</div><div class="pchips">${DASH.map(([val,ic,t])=>chipBtn(setA(sc,'style.dash',val),ic,d===val,t)).join('')}</div>`;}
    if(arg.zone)h+=`<div class="ph">Tint</div><input type="range" min="0" max=".3" step=".01" data-range="n|style.fillOp" value="${common(objs,'style.fillOp')??.05}" aria-label="Tint">`;
    if(sc==='n'&&ns.every(n=>n.kind==='shape'&&['rect','rounded','interactor'].includes(n.type)))h+=`<div class="ph">Corner radius</div><input type="range" min="0" max="40" step="1" data-range="n|style.rx" value="${common(objs,'style.rx')??(ns[0].type==='rounded'?12:0)}" aria-label="Corner radius">`;
    // With shapes and lines selected, opacity is one setting for all of them; only the popover of the lines is about them alone.
    {const both=sc==='n'&&es.length,vs=(both?[...ns,...es]:objs).map(o=>o.style.opacity??1);h+=`<div class="ph">Opacity</div><input type="range" min=".1" max="1" step=".05" data-range="${both?'a':sc}|style.opacity" value="${vs.every(v=>v===vs[0])?vs[0]:1}" aria-label="Opacity">`;}
    if(sc==='n'&&ns.every(n=>n.kind==='shape'))h+=`<div class="pchips">${chipBtn(setA('n','style.shadow',!ns.every(n=>n.style.shadow)),'Drop shadow',ns.every(n=>n.style.shadow))}</div>`;
    if(sc==='e')h+=`<div class="pchips">${chipBtn(setA('e','style.halo',!es.every(e=>e.style.halo)),'Highlight halo',es.every(e=>e.style.halo))}</div>`;}
  else if(pop==='font'){const sc=arg.scope,objs=sc==='n'?ns:es;const fs=common(objs,'style.fs');
    if(!arg.sizeOnly&&sc==='n'){const f=common(objs,'style.font')||(differ(objs,'style.font')?'':'sans');h+=`<div class="ph">Typeface</div><div class="pchips">${[['sans','Sans'],['cond','Condensed'],['mono','Mono'],['serif','Serif']].map(([k,l])=>chipBtn(setA('n','style.font',k),`<span style="font-family:${FONTS[k]}">${l}</span>`,f===k)).join('')}</div>`;}
    h+=`<div class="ph">Size</div><div class="prow"><button class="btn" data-fs="-1" aria-label="Smaller">${svgI('minus')}</button><input type="number" id="fsIn" min="6" max="120" value="${fs??''}" aria-label="Font size"><button class="btn" data-fs="1" aria-label="Larger">${svgI('plus')}</button></div>
      <div class="pchips">${[9,10,11,12,13,14,16,18,20,24,32,40].map(x=>chipBtn(setA(sc,'style.fs',x),x,fs===x)).join('')}</div>`;
    if(!arg.sizeOnly&&sc==='n'){h+=`<div class="ph">Emphasis</div><div class="pchips">${[['bold','<b>B</b>'],['italic','<i>I</i>'],['underline','<u>U</u>']].map(([k,l])=>chipBtn(`data-toggle="${k}"`,l,ns.every(n=>k==='bold'&&['icon','iso'].includes(n.kind)?n.style.bold!==false:n.style[k]))).join('')}</div>`;}
    if(arg.align){const a=common(objs,'style.align'),va=common(objs,'style.valign');h+=`<div class="ph">Alignment</div><div class="pchips">${[['left','alignL'],['center','alignC'],['right','alignR']].map(([k,ic])=>chipBtn(setA('n','style.align',k),svgI(ic),a===k,k)).join('')}<span class="vsep"></span>${[['top','Top'],['middle','Mid'],['bottom','Bot']].map(([k,l])=>chipBtn(setA('n','style.valign',k),l,va===k,k)).join('')}</div>`;}}
  else if(pop==='arrow'){const w=arg.which,v=common(es,'style.'+w);h+=`<div class="ph">${w==='start'?'Start':'End'} marker</div><div class="agrid">${ARROWS.map(a=>{const tip=w==='end'?{x:38,y:12}:{x:6,y:12},dir={x:w==='end'?1:-1,y:0};
      return`<button class="pchip" ${setA('e','style.'+w,a)} aria-pressed="${v===a}" title="${a}"><svg viewBox="0 0 44 24" style="width:44px;height:24px"><path d="M6 12H38" style="stroke:currentColor;stroke-width:1.6"/>${arrowHead(a,tip,dir,10,'currentColor',1.4).replace(/var\(--d-label-bg\)/g,'var(--panel)')}</svg></button>`;}).join('')}</div>`;}
  else if(pop==='presets'){h+=`<div class="ph">Connector presets</div><div class="plist">${EDGE_PRESETS.map(([n,s],i)=>`<button class="prow-btn" data-preset="${i}"><svg viewBox="0 0 60 12" style="width:60px;height:12px"><path d="M2 6H50" style="fill:none;stroke:${s.stroke==='auto'?'var(--d-edge)':s.stroke};stroke-width:${Math.min(s.sw,4)};${s.dash?`stroke-dasharray:${s.dash}`:''}"/>${s.end!=='none'?`<path d="M50 2l7 4-7 4z" style="fill:${s.stroke==='auto'?'var(--d-edge)':s.stroke}"/>`:''}</svg><span>${n}</span></button>`).join('')}</div>`;}
  else if(pop==='badge'){const v=common(ns,'style.badge');h+=`<div class="ph">Corner badge</div><div class="igrid">${BADGE_NAMES.map(b=>`<button class="pchip" ${setA('n','style.badge',b)} aria-pressed="${v===b}" title="${b}">${b==='none'?'None':`<svg viewBox="0 0 64 64" style="width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:5;stroke-linecap:round;stroke-linejoin:round">${BADGES[b]}</svg>`}</button>`).join('')}</div>`;}
  else if(pop==='swap'||pop==='glyph'){const q=(popState.q||'').toLowerCase();
    if(pop==='swap'){const seen=new Set();const list=LIB.filter(i=>i.kind==='icon'&&!seen.has(i.type+i.style.badge+i.cat)&&seen.add(i.type+i.style.badge+i.cat)).filter(i=>!q||(i.name+' '+i.kw+' '+i.type).toLowerCase().includes(q)).slice(0,60);
      h+=`<div class="ph">Swap icon</div><input type="text" id="popQ" placeholder="Search icons" value="${esc(popState.q||'')}" aria-label="Search icons"><div class="igrid big">${list.map(i=>`<button class="pchip" data-swap="${i.id}" title="${esc(i.name)}"><svg viewBox="0 0 64 64" style="width:26px;height:26px;fill:none;stroke:${i.style.color};stroke-width:4;stroke-linecap:round;stroke-linejoin:round">${G[i.type]}</svg></button>`).join('')||'<span class="muted">No matches</span>'}</div>`;}
    else{const v=common(ns,'style.glyph');const list=GLYPH_NAMES.filter(g=>!q||g.includes(q)).slice(0,60);h+=`<div class="ph">Glyph on top face</div><input type="text" id="popQ" placeholder="Search glyphs" value="${esc(popState.q||'')}" aria-label="Search glyphs"><div class="igrid big"><button class="pchip" ${setA('n','style.glyph','')} aria-pressed="${!v&&!differ(ns,'style.glyph')}">None</button>${list.map(g=>`<button class="pchip" ${setA('n','style.glyph',g)} aria-pressed="${v===g}" title="${g}"><svg viewBox="0 0 64 64" style="width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:4;stroke-linecap:round;stroke-linejoin:round">${G[g]}</svg></button>`).join('')}</div>`;}}
  else if(pop==='shape'){const v=common(ns,'type');h+=`<div class="ph">Change shape</div><div class="igrid big">${SHAPES.filter(t=>!['text','actor'].includes(t)).map(t=>`<button class="pchip" ${setA('n','type',t)} aria-pressed="${v===t}" title="${t}"><svg viewBox="-3 -3 46 36" style="width:30px;height:24px"><g style="fill:none;stroke:currentColor;stroke-width:1.6">${shapeMarkup(t,40,30).body}${shapeMarkup(t,40,30).extra}</g></svg></button>`).join('')}</div>`;}
  else if(pop==='isotype'){const v=common(ns,'type');h+=`<div class="ph">Block type</div><div class="pchips">${['tile','cube','server','rack','firewall','switch','router','db','nas','desktop','cloud','user'].map(t=>chipBtn(setA('n','type',t),t,v===t)).join('')}</div>`;}
  else if(pop==='crit'){const v=differ(ns,'data.crit')?null:common(ns,'data.crit')||'';h+=`<div class="ph">Criticality</div><div class="plist">${[['','Not set'],['low','Low'],['medium','Medium'],['high','High'],['critical','Critical']].map(([k,l])=>`<button class="prow-btn" ${setA('n','data.crit',k)} aria-pressed="${v===k}"><span class="dot" style="background:${CRIT[k]||'transparent'};border-color:${CRIT[k]||'var(--line-2)'}"></span><span>${l}</span></button>`).join('')}</div>`;}
  else if(pop==='align'){const A=[['left','Left'],['center','Centre'],['right','Right'],['top','Top'],['middle','Middle'],['bottom','Bottom']];h+=`<div class="ph">Align</div><div class="pchips">${A.map(([k,l])=>chipBtn(`data-align="${k}"`,l,false)).join('')}</div><div class="ph">Distribute & size</div><div class="pchips">${chipBtn('data-dist="h"','Space horizontally',false)}${chipBtn('data-dist="v"','Space vertically',false)}${chipBtn('data-match="1"','Same size',false)}</div>`;}
  else if(pop==='tag'){const v=common(ns,'style.tag');h+=`<div class="ph">Zone tag</div><input type="text" class="mono" id="tagIn" value="${esc(v??'')}" placeholder="VLAN 20 · 10.0.20.0/24" aria-label="Zone tag"><div class="pchips">${['VLAN 10','VLAN 20','DMZ','PCI','Mgmt','10.0.0.0/24'].map(t=>chipBtn(setA('n','style.tag',t),t,v===t)).join('')}${chipBtn(setA('n','style.tag',''),'Clear',false)}</div>`;}
  else if(pop==='units'){const v=common(ns,'style.units');h+=`<div class="ph">Rack height</div><div class="pchips">${[6,9,12,18,24,42].map(u=>chipBtn(setA('n','style.units',u),u+'U',v===u)).join('')}</div>`;}
  else if(pop==='rackU'){const v=common(ns,'style.u');h+=`<div class="ph">Device height</div><div class="pchips">${[1,2,3,4].map(u=>chipBtn(setA('n','style.u',u),u+'U',v===u)).join('')}</div>`;}
  popEl.innerHTML=h;popEl.hidden=false;positionPop();
  const q=$('#popQ');if(q){q.addEventListener('input',e=>{popState.q=e.target.value;const pos=e.target.selectionStart;renderPop();const nq=$('#popQ');nq.focus();nq.setSelectionRange(pos,pos);});q.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});}
  const tg=$('#tagIn');if(tg){tg.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter'){applyAll('n','style.tag',tg.value);}});tg.addEventListener('change',()=>applyAll('n','style.tag',tg.value));}
  const fi=$('#fsIn');if(fi){fi.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});fi.addEventListener('change',()=>{const v=parseFloat(fi.value);if(v>0)applyAll(popState.arg.scope,'style.fs',clamp(v,6,120));});}
  const hx=$('#hexIn');if(hx){hx.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter')$('#hexGo').click();});}
}
// Popover buttons: set a field (data-set), apply a typed hex colour (#rgb is expanded to
// #rrggbb), apply a connector preset, toggle bold / italic / underline, step the font size
// (6–120), swap an icon (keeping a label that was just the old item's name in step with the new
// item), and align / distribute / match size.
popEl.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!popState)return;const arg=popState.arg;
  if(b.dataset.set){applyAll(b.dataset.set,b.dataset.key,JSON.parse(b.dataset.val));return;}
  if(b.id==='hexGo'){let v=$('#hexIn').value.trim();if(/^[0-9a-f]{6}$/i.test(v))v='#'+v;if(/^#[0-9a-f]{3}$/i.test(v))v='#'+v.slice(1).split('').map(c=>c+c).join('');if(!/^#[0-9a-f]{6}$/i.test(v)){toast('Use a hex colour like #3b74e0');return;}applyAll(arg.scope,arg.key,v.toLowerCase());return;}
  if(b.dataset.preset!=null){const pr=EDGE_PRESETS[+b.dataset.preset][1];E1().filter(o=>editable(o)).forEach(ed=>Object.assign(ed.style,clone(pr)));afterApply();return;}
  if(b.dataset.toggle){toggleStyle(b.dataset.toggle);return;}
  if(b.dataset.fs){const sc=arg.scope;const objs=sc==='n'?S1():E1();objs.forEach(o=>{if(editable(o))o.style.fs=clamp((o.style.fs||(sc==='e'?11:13))+(+b.dataset.fs),6,120);});afterApply();return;}
  if(b.dataset.swap){const it=LIB.find(i=>i.id===b.dataset.swap);S1().forEach(n=>{if(!editable(n))return;const old=LIB.find(i=>i.kind==='icon'&&i.type===n.type);if(old&&n.label===old.name)n.label=it.name;n.type=it.type;n.style.color=it.style.color;n.style.fill=it.style.fill;n.style.badge=it.style.badge;});afterApply();return;}
  if(b.dataset.align){align(b.dataset.align);afterApply(true);return;}if(b.dataset.dist){distribute(b.dataset.dist);afterApply(true);return;}if(b.dataset.match){matchSize();afterApply(true);return;}
});
// Sliders and the native colour picker preview live; 'change' commits. A slider must not be drawn anew while it is in use, or it
// slips out of the hand and the next arrow key moves the shapes: the toolbar is told that it knows this state already.
popEl.addEventListener('input',e=>{const el=e.target;if(el.id==='nativeIn'){applyProp(popState.arg.scope,popState.arg.key,el.value);ctxKey='';requestOverlay();return;}
  if(el.dataset.range){const[sc,key]=el.dataset.range.split('|');applyProp(sc,key,parseFloat(el.value));ctxKey=selKey();}});
popEl.addEventListener('change',e=>{const el=e.target;if(el.id==='nativeIn'){applyAll(popState.arg.scope,popState.arg.key,el.value);return;}if(el.dataset.range){const[sc,key]=el.dataset.range.split('|');applyAll(sc,key,parseFloat(el.value),true);ctxKey=selKey();}});
// Apply a field to the selection, remember custom colours and commit.
function applyAll(scope,key,val,noPop){applyProp(scope,key,val);if(typeof val==='string'&&/^#[0-9a-f]{6}$/i.test(val))pushColor(val);afterApply(noPop);}
// Commit, redraw, refresh the inspector and rebuild the toolbar (and the popover unless noPop).
function afterApply(noPop){commit();requestRender();renderProps();ctxKey='';if(popState&&!noPop)renderPop();}
// Bold / italic / underline: turn on for all unless every selected shape already has it. Icon
// and block labels are bold by default, so for them "on" means not explicitly off.
function toggleStyle(k){const ns=S1().filter(n=>editable(n));if(!ns.length)return;const isOn=n=>k==='bold'&&['icon','iso'].includes(n.kind)?n.style.bold!==false:!!n.style[k];const v=!ns.every(isOn);ns.forEach(n=>n.style[k]=v);afterApply();}
// Mirror shapes or icons horizontally (flipH) or vertically (flipV).
function flip(k){const ns=S1().filter(n=>editable(n)&&!n.locked&&['shape','icon'].includes(n.kind));if(!ns.length)return;const v=!ns.every(n=>n.style[k]);ns.forEach(n=>n.style[k]=v);afterApply();}
// Connect the selected shapes in reading order: sorted by x when the selection is wider than tall,
// otherwise by y. Pairs that are already connected are skipped.
function connectSequence(){const ns=S1().filter(n=>n.kind!=='container');if(ns.length<2)return toast('Select two or more shapes');const b=unionBox(ns.map(nodeBox));const key=b.w>=b.h?'x':'y';ns.sort((a,c)=>center(a)[key]-center(c)[key]);
  let made=0;for(let i=0;i<ns.length-1;i++){const a=ns[i],c=ns[i+1];if(pg().edges.some(e=>(e.s.id===a.id&&e.t.id===c.id)||(e.s.id===c.id&&e.t.id===a.id)))continue;drawnLine(makeEdge({id:a.id,port:'auto'},{id:c.id,port:'auto'}));made++;}
  commit();requestRender();toast(made?`Added ${made} connector${made>1?'s':''}`:'Already connected');}
// Select every editable shape of the same kind and type, or every connector with the same colour,
// dash and width.
function selectSameType(){const o=S1()[0]||E1()[0];if(!o)return;if(o.kind){selectOnly(pg().nodes.filter(n=>editable(n)&&n.kind===o.kind&&n.type===o.type).map(n=>n.id));}else{const sig=e=>[e.style.stroke,e.style.dash,e.style.sw].join();selectOnly(pg().edges.filter(e=>editable(e)&&sig(e)===sig(o)).map(e=>e.id));}toast(`${sel.size} selected`);}

/* format painter */
// Format painter: copy the selected object's style, then each shape or connector clicked
// receives it until Escape (or the button again).
function startPainter(){const o=S1()[0]||E1()[0];if(!o)return;if(ui.painter){stopPainter();return;}ui.painter={node:o.kind?{nk:o.kind,style:clone(o.style)}:null,edge:o.kind?null:{style:clone(o.style),route:o.route}};svg.classList.add('painting');toast('Tap shapes or connectors to paint this style. Esc to stop.');ctxKey='';requestOverlay();}
function stopPainter(){if(!ui.painter)return;ui.painter=null;svg.classList.remove('painting');ctxKey='';requestOverlay();}
// Paint onto one object. Same kind: the whole style is copied, except a rack device's height in
// U and a rack's unit count. Different kind: only the common fields (colours, line, opacity and
// font) are copied. Connectors also receive the routing.
function paintTo(hit){const P=ui.painter;if(hit.type==='node'){const n=nodeById(hit.id);if(!n||!editable(n)||!P.node)return;if(n.kind===P.node.nk){const keep={u:n.style.u,units:n.style.units,glyph:n.style.glyph};n.style=Object.assign(clone(P.node.style),n.kind==='rackdev'?{u:keep.u}:{},n.kind==='container'&&n.type==='rack'?{units:keep.units}:{});}else for(const k of['fill','stroke','text','fs','sw','dash','opacity','color','font','bold','italic','underline'])if(k in P.node.style)n.style[k]=P.node.style[k];}
  else{const e=edgeById(hit.id);if(!e||!editable(e)||!P.edge)return;e.style=clone(P.edge.style);e.route=P.edge.route;}commit();requestRender();}
// Ctrl / Cmd + B, I, U toggle text styles. (Escape for the popover and the painter: closeTop in f_ui.js.)
window.addEventListener('keydown',e=>{if(keepsKey(e))return;const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(mod&&!e.shiftKey&&['b','i','u'].includes(k)&&S1().length){e.preventDefault();toggleStyle({b:'bold',i:'italic',u:'underline'}[k]);}});

/* legend */
// Legend for the page, placed to the right of the content as one group inside a zone: one row
// per distinct connector style (named after its preset, protocol or label), one per icon
// category in use, and one per criticality level present.
function insertLegend(){const p=pg();const b=pageBounds(p);if(!b)return toast('Add something to the page first');const rows=[];
  const sig=e=>[e.style.stroke,e.style.sw,e.style.dash,...Object.values(tipsOf(e,p))].join('|');const seen={};
  for(const e of p.edges){if(!visible(e))continue;const k=sig(e);if(seen[k])continue;const pr=EDGE_PRESETS.find(([,s])=>s.stroke===e.style.stroke&&s.sw===e.style.sw&&(s.dash||'')===(e.style.dash||''));seen[k]={kind:'edge',style:Object.assign(clone(e.style),tipsOf(e,p)),name:pr?pr[0]:(e.data?.proto||e.label||'Connector')};rows.push(seen[k]);}
  const cats={};for(const n of p.nodes){if(n.kind!=='icon')continue;const it=LIB.find(i=>i.kind==='icon'&&i.type===n.type&&i.style.color===n.style.color)||LIB.find(i=>i.kind==='icon'&&i.style.color===n.style.color);const c=it?it.cat:null;if(c&&!cats[c]){cats[c]=1;rows.push({kind:'cat',color:n.style.color,name:CAT[c].n});}}
  const crits=[...new Set(p.nodes.map(n=>n.data?.crit).filter(Boolean))];crits.sort((a,c)=>['low','medium','high','critical'].indexOf(a)-['low','medium','high','critical'].indexOf(c)).forEach(c=>rows.push({kind:'crit',color:CRIT[c],name:'Criticality: '+c}));
  if(!rows.length)return toast('Nothing to explain yet: add connectors or icons first');
  const x0=Math.round(b.x+b.w+60),y0=Math.round(b.y),rh=30,W=280,H=48+rows.length*rh;const g=uid();const ns=[],es=[];
  const box=makeNode(LIB.find(i=>i.id==='z_group'),0,0);Object.assign(box,{x:x0,y:y0,w:W,h:H,label:'Legend',group:g});box.style.color='#64748b';box.style.carry=true;ns.push(box);
  rows.forEach((r,i)=>{const y=y0+44+i*rh;
    if(r.kind==='edge'){const e=makeEdge({x:x0+18,y},{x:x0+88,y});e.route='straight';e.style=Object.assign(clone(r.style),{flow:r.style.flow});es.push(e);}
    else{const sw=makeNode(LIB.find(i=>i.id==='s_rounded_basic'),0,0);Object.assign(sw,{x:x0+40,y:y-9,w:18,h:18,group:g});sw.style.fill=r.color;sw.style.stroke='none';sw.style.rx=r.kind==='crit'?9:4;ns.push(sw);}
    const t=makeNode(LIB.find(i=>i.id==='s_text_basic'),0,0);Object.assign(t,{x:x0+100,y:y-12,w:W-110,h:24,label:r.name,group:g});t.style.align='left';t.style.fs=12;ns.push(t);});
  addNodes(ns,false);pg().edges.push(...es);commit();selectOnly(ns.map(n=>n.id));requestRender();fit();toast('Legend added');}

/* present mode */
// Presentation mode: the page fills the screen (full screen when the browser allows it), editing
// chrome is hidden, and a small bar steps through the pages.
const presBar=document.createElement('div');presBar.id='presBar';presBar.hidden=true;presBar.innerHTML=`<button class="ibtn" data-pr="prev" title="Previous page">${'<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg>'}</button><span id="presName"></span><button class="ibtn" data-pr="next" title="Next page"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button><button class="btn" data-pr="exit">Exit</button>`;document.body.appendChild(presBar);
// Every page is fitted to the screen while presenting, so what was on screen before is kept and put back at the end.
let presBack=null;
function present(on){if(on&&!presenting)presBack={page:pg().id,views:new Map(doc.pages.map(p=>[p.id,{...p.view}]))};
  presenting=on;document.body.classList.toggle('present',on);presBar.hidden=!on;closeFloating();closePop();
  if(on){portPick=null;stopPainter();sel.clear();selChanged();setTool('select');try{document.documentElement.requestFullscreen?.().catch(()=>{});}catch(_){}$('#presName').textContent=pg().name;setTimeout(()=>{if(presenting)fit();},60);}
  else{if(presBack){const b=presBack;presBack=null;for(const p of doc.pages)if(b.views.has(p.id))p.view=b.views.get(p.id);const i=doc.pages.findIndex(p=>p.id===b.page);if(i>=0&&i!==doc.active)switchPage(i);}
    try{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});}catch(_){}setTimeout(()=>{requestRender();},60);}requestRender();}
function presStep(d){const i=clamp(doc.active+d,0,doc.pages.length-1);if(i!==doc.active){switchPage(i);$('#presName').textContent=`${pg().name} · ${i+1}/${doc.pages.length}`;setTimeout(()=>{if(presenting)fit();},30);}}
presBar.addEventListener('click',e=>{const b=e.target.closest('[data-pr]');if(!b)return;const a=b.dataset.pr;if(a==='exit')present(false);else presStep(a==='next'?1:-1);});
// While presenting: Right, Page Down and Space go forward; Left and Page Up go back; Escape closes what is open and then
// exits. Nothing can be changed: of all other keys only zooming and printing get through, everything else is swallowed in the
// capture phase, and what the app would do with it, the browser does not do either (F5 would load the page again). Keys that belong
// to the browser alone still work, and a dialog that opens by itself (another tab has saved) has its keys.
window.addEventListener('keydown',e=>{if(!presenting||document.querySelector('.scrim')||floatEl&&floatEl.contains(e.target)&&e.key!=='Escape')return;if(['ArrowRight','PageDown',' '].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();presStep(1);}else if(['ArrowLeft','PageUp'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();presStep(-1);}else if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(!closeTop())present(false);}
  else if(!(e.ctrlKey||e.metaKey?['+','-','=','0','p','P']:['+','-','=']).includes(e.key)){e.stopImmediatePropagation();const k=comboOf(e);if((keyMap.has(k)||keyDefaults.has(k))&&!(k==='Enter'&&e.target.closest&&e.target.closest('button,a')))e.preventDefault();}},true);
// The browser keeps the Escape that leaves full screen for itself, so leaving it ends the presentation: one Escape is enough.
document.addEventListener('fullscreenchange',()=>{if(!presenting)return;if(document.fullscreenElement)setTimeout(()=>{if(presenting)fit();},80);else present(false);});

/* menu additions */
// Add this module's commands to the menubar by wrapping the menu builders from f_ui.js: Edit
// (select same type, format painter), Arrange (flip, connect in sequence), View (present, place of the tool bar) and
// Insert (step marker, legend).
(function(){const ed=MENUS[1][1],ar=MENUS[3][1],vw=MENUS[2][1],ins=MENUS[4][1];
  MENUS[1][1]=()=>{const a=ed();a.splice(a.findIndex(x=>x.l==='Select none')+1,0,{l:'Select same type',a:selectSameType,dis:()=>!sel.size});a.push({l:'Format painter',a:startPainter,dis:()=>!sel.size});return a;};
  MENUS[3][1]=()=>{const a=ar();const i=a.findIndex(x=>x.l==='Rotate 90°')+1;a.splice(i,0,{l:'Flip horizontal',a:()=>flip('flipH'),dis:()=>!S1().length},{l:'Flip vertical',a:()=>flip('flipV'),dis:()=>!S1().length},{l:'Connect in sequence',a:connectSequence,dis:()=>S1().length<2});return a;};
  MENUS[2][1]=()=>{const a=vw();a.splice(a.findIndex(x=>x.l==='Shape library'),0,{l:'Present',k:'F5',a:()=>present(true)},'-');
    a.splice(a.findIndex(x=>x.l==='Smart guides')+1,0,{l:'Tool bar next to the selection',ck:()=>barNear,a:()=>setBarNear(!barNear),dis:()=>innerWidth<=600});return a;};
  MENUS[4][1]=()=>{const a=ins();a.splice(2,0,{l:'Step marker',a:()=>insertAtCenter('s_step_basic')},{l:'Legend for this page',a:insertLegend});return a;};})();
// F5 starts presenting (outside text fields).
window.addEventListener('keydown',e=>{if(e.key==='F5'&&!presenting&&!keepsKey(e)){e.preventDefault();present(true);}});

