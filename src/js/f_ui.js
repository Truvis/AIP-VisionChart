/*
 * f_ui.js — editor chrome: toolbar, menus, context menu, quick insert, shape library, inspector,
 * page tabs, dialogs, find, theme and toasts
 *
 * Everything here is DOM user interface around the canvas (the canvas itself lives in e_app.js).
 * Markup is built as HTML strings and event handling is delegated: one listener per panel reads
 * data-* attributes from the clicked element, so re-rendering a panel never leaks listeners.
 *
 * Several functions defined here are extension points that later modules wrap (const _x0=f;
 * f=function(…){…_x0(…)…}): renderProps (13 wrappers add inspector sections and tabs),
 * showMenu, openCtx, applyProp, renderPages, switchPage, pageMenu, updateStatus and findMatches.
 * A wrapper always calls the previous version, so the final behaviour is the composition of all
 * modules in load order.
 */
/* ============================== UI: tools, menus, library, inspector, pages ============================== */
// Toolbar icons (24 × 24 stroke paths).
const ICO={
  select:'<path d="M5 3l14 8-6 2-3 6z"/>',marquee:'<path d="M4 8V5a1 1 0 0 1 1-1h3M12 4h3M19 8V5a1 1 0 0 0-1-1h-1M20 12v3M16 20h3a1 1 0 0 0 1-1v-1M8 20H5a1 1 0 0 1-1-1v-3M4 12v0"/>',
  pan:'<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5V4a1.5 1.5 0 0 1 3 0v8M14 11.5V6a1.5 1.5 0 0 1 3 0v8M17 12v-2a1.5 1.5 0 0 1 3 0v4a7 7 0 0 1-7 7h-1c-2.5 0-3.9-.8-5.3-2.5L3.5 15a1.6 1.6 0 0 1 2.4-2.1L8 15"/>',
  connect:'<circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="6" r="2.5"/><path d="M7 16.5C11 15 9 8 16.8 7.2"/>',
  text:'<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',note:'<path d="M4 4h16v11l-5 5H4z"/><path d="M15 20v-5h5"/>',
  rect:'<rect x="3.5" y="6" width="17" height="12" rx="1.5"/>',ellipse:'<ellipse cx="12" cy="12" rx="9" ry="6.5"/>',zone:'<rect x="3" y="4" width="18" height="16" rx="2" stroke-dasharray="3 2.5"/><path d="M3 9h7V4"/>'};
// Toolbar tools: [id, tooltip, keyboard shortcut].
const TOOLS=[['select','Select & move','V'],['marquee','Box select','M'],['pan','Pan','H'],['connect','Connector','C'],['text','Text','T'],['note','Sticky note','N'],['rect','Draw rectangle','R'],['ellipse','Draw ellipse','O'],['zone','Draw zone','Z']];
// One-line hint shown on the canvas for each tool; the select hint differs for touch devices.
const HINTS={select:COARSE?'<b>Tap</b> a library shape to add · <b>long-press</b> for options · <b>pinch</b> to zoom · tap a shape, then drag it to move it · drag its <b>blue arrows</b> to connect':'<b>Drag</b> shapes in from the library · <b>double-click</b> empty canvas to quick-insert · drag a shape\'s <b>blue arrows</b> to connect · <b>Space</b>-drag pans',
  marquee:'Drag to select everything in a box. Shift adds to the selection.',pan:'Drag to move around the canvas.',connect:'Drag from one shape to another, or click one after the other. Let go on empty canvas to add a connected shape.',
  text:'Tap the canvas to place a text label.',note:'Tap the canvas to place a sticky note.',rect:'Drag to draw a rectangle.',ellipse:'Drag to draw an ellipse.',zone:'Drag to draw a security zone. Shapes inside move with it.'};
let hintSeen=false;
function renderTools(){$('#tools').innerHTML=TOOLS.map(([id,n,k])=>`<button class="ibtn" data-tool="${id}" title="${n} (${k})" aria-label="${n}" aria-pressed="${tool===id}"><svg viewBox="0 0 24 24">${ICO[id]}</svg><kbd>${k}</kbd></button>`).join('');}
$('#tools').addEventListener('click',e=>{const b=e.target.closest('[data-tool]');if(b)setTool(b.dataset.tool);});
// Switch tool: update the pressed state, the canvas cursor classes and the hint. The select
// hint disappears for good once the user has interacted with the canvas.
function setTool(t){tool=t;ui.tapFrom=ui.preview=ui.target=null;$$('#tools [data-tool]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.tool===t));svg.classList.toggle('tool-pan',t==='pan');svg.classList.toggle('tool-draw',['rect','ellipse','zone'].includes(t));
  svg.classList.toggle('tool-text',t==='text'||t==='note');svg.classList.toggle('tool-connect',t==='connect');showHint();requestOverlay();}
// Hide the first-run hint 2.5 s after the first canvas press.
svg.addEventListener('pointerdown',()=>{if(!hintSeen&&tool==='select'){hintSeen=true;setTimeout(()=>{hintOver=true;showHint();},2500);}},true);
// The first-run hint is for an empty canvas: with more than five shapes or a first line on the page nobody needs it any more.
let hintOver=false,hintNow=null,hintAt=null;
function showHint(){const p=pg(),t=tool==='select'&&(hintOver||p.nodes.length>5||p.edges.length)?'':HINTS[tool]||'';if(t!==hintNow){hintNow=t;$('#hint').innerHTML=t;hintHome();}}
// Back to its place at the top left (app.css), from where placeHint() looks for a better one.
function hintHome(){hintAt=null;const s=$('#hint').style;s.left=s.top='';}
// The hint lies on the drawing, so it goes where it covers no shape, or at least no name: at the top left if possible, else beside or below
// that. It stays where it is as long as that place is good, and while something is dragged.
function placeHint(){const h=$('#hint');if(!hintNow||op&&op.moved||!h.offsetWidth)return;const p=pg(),v=p.view,z=v.z,R=stage.getBoundingClientRect(),w=h.offsetWidth,H=h.offsetHeight,was=hintAt;hintHome();const x0=h.offsetLeft,y0=h.offsetTop;
  const seen=b=>b&&b.x<R.width&&b.y<R.height&&b.x+b.w>0&&b.y+b.h>0,px=b=>b&&{x:b.x*z+v.x,y:b.y*z+v.y,w:b.w*z,h:b.h*z},shapes=[],names=[],panels=[];
  for(const e of stage.children){if(e===svg||e===h||/^ruler/.test(e.id)||e.hidden||!e.offsetWidth||e.classList.contains('sr-only'))continue;const q=e.getBoundingClientRect();panels.push({x:q.left-R.left,y:q.top-R.top,w:q.width,h:q.height});}
  // What is so far away that not even its name can be seen is not worth measuring.
  const X0=-v.x/z-150,Y0=-v.y/z-120,X1=(R.width-v.x)/z+150,Y1=(R.height-v.y)/z+40;
  for(const n of p.nodes){if(n.x>X1||n.y>Y1||n.x+n.w<X0||n.y+n.h<Y0||!visible(n,p))continue;const zone=n.kind==='container',b=px(zone?nodeBox(n):labelBox(n));if(!seen(b))continue;if(!zone)shapes.push(b);const t=zone?titleBoxes(n):[nameBox(n)||n.label&&nodeBox(n)];for(const q of t.map(px))if(seen(q)){names.push(q);if(zone)shapes.push(q);}}
  const free=(q,L)=>{const b={x:q.x-4,y:q.y-4,w:w+8,h:H+8};return!L.some(o=>overlap(b,o));},ok=q=>q.y>=y0&&q.y+H<=R.height-8&&free(q,panels),all=[{x:x0,y:y0}];
  const X=[x0,Math.round((R.width-w)/2),R.width-w-12].filter(x=>x>=x0);for(let y=y0;y+H<=R.height-8;y+=Math.max(16,H))for(const x of X)all.push({x,y});
  const at=(was&&ok(was)&&free(was,shapes)?was:null)||all.find(q=>ok(q)&&free(q,shapes))||all.find(q=>ok(q)&&free(q,names));
  if(at&&(at.x!==x0||at.y!==y0)){hintAt=at;h.style.left=at.x+'px';h.style.top=at.y+'px';}}
const _roH0=renderOverlay;renderOverlay=function(){_roH0.apply(this,arguments);showHint();placeHint();};

/* ---------- floating menus ---------- */
// At most one floating menu exists at a time (menubar menu, context menu or quick insert).
// floatFrom: what had the focus before, to give the keyboard back.
let floatEl=null,floatFrom=null;
function closeFloating(){if(floatEl){floatEl.remove();floatEl=null;}$$('.mbtn[aria-expanded="true"]').forEach(b=>b.setAttribute('aria-expanded','false'));$('#quick')?.remove();}
// Pressing anywhere outside the open menu closes it.
document.addEventListener('pointerdown',e=>{if(floatEl&&!floatEl.contains(e.target)&&!e.target.closest('.mbtn'))closeFloating();if($('#quick')&&!$('#quick').contains(e.target)&&!svg.contains(e.target))$('#quick').remove();},true);
// Escape takes back one thing at a time: an open menu or quick insert, then a pop-up of the selection's tool bar, then the format
// painter. Only when none of them is there it reaches the drawing, cancels a drag or clears the selection. Capture phase, because the
// handlers of a dozen modules would otherwise all answer the same key press. Returns false when there was nothing to close.
function closeTop(){const kbd=document.documentElement.classList.contains('kbd'),focus=b=>(b&&b.isConnected&&b.offsetParent?b:svg).focus({preventScroll:true});
  if(floatEl||$('#quick')){const bar=floatEl&&floatEl.dataset.mb!=null?$$('#menubar .mbtn')[floatEl.dataset.mb]:null,from=floatFrom;closeFloating();focus(bar||(kbd?from:null));return true;}
  if(document.querySelector('.scrim'))return false;
  if(popState){const id=popState.id;if(popEl.contains(document.activeElement))document.activeElement.blur();   // what was typed there counts
    closePop();focus(kbd?ctxEl.querySelector(`[data-cid="${id}"]`):null);return true;}
  if(ui.painter){stopPainter();return true;}return false;}
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing&&!presenting&&!op&&!ui.editing&&closeTop()){e.preventDefault();e.stopImmediatePropagation();}},true);
// Generic popup menu at (x, y), kept inside the viewport. Item forms:
//   '-'                          separator
//   { h }                        heading
//   { l, a, k, dis(), ck() }     command: label, action, shortcut hint, disabled test, check test
//   { l, sw:[colours], cur, pick } a row of colour swatches; pick(colour) is called
// A click that arrives within 500 ms of a long press is ignored (the finger lifting off would
// otherwise trigger the item under it). Arrow keys move between items, Escape closes.
// Later modules wrap showMenu permanently (zk_keys.js shows the user's own key bindings,
// zm_menus.js lays long menus out in columns) or for a single call (the openCtx and pageMenu
// wrappers swap showMenu out for one call to append their own items), so callers rely only on
// this item format.
function showMenu(items,x,y,anchor){if(!floatEl||!floatEl.contains(document.activeElement))floatFrom=document.activeElement;closeFloating();const m=document.createElement('div');m.className='menu';m.setAttribute('role','menu');
  m.innerHTML=items.map((it,i)=>it==='-'?'<hr>':it.h?`<div class="mh">${esc(it.h)}</div>`:it.sw?`<div class="mswatch" data-i="${i}" role="group" aria-label="${esc(it.l||'Colour')}">${it.sw.map(c=>`<button role="menuitemradio" data-c="${c}" title="${c==='none'?'No colour':c}" aria-label="${c==='none'?'No colour':c}" aria-checked="${it.cur===c||(!it.cur&&c==='none')}" style="--c:${c==='none'?'transparent':c}"${c==='none'?' class="none"':''}></button>`).join('')}</div>`:`<button role="menuitem" data-i="${i}"${it.dis&&it.dis()?' disabled':''}><span class="ck">${it.ck&&it.ck()?'✓':''}</span>${esc(it.l)}${it.k?`<span class="k">${it.k}</span>`:''}</button>`).join('');
  document.body.appendChild(m);floatEl=m;const r=m.getBoundingClientRect();m.style.left=clamp(x,8,innerWidth-r.width-8)+'px';m.style.top=(y+r.height>innerHeight-8?Math.max(8,innerHeight-r.height-8):y)+'px';
  m.addEventListener('click',e=>{if(performance.now()-lastLongPress<500)return;const sw=e.target.closest('[data-c]');if(sw){const it=items[+sw.closest('[data-i]').dataset.i];closeFloating();it.pick(sw.dataset.c);return;}const b=e.target.closest('button[data-i]');if(!b||b.disabled)return;const it=items[+b.dataset.i];closeFloating();it.a&&it.a();});
  m.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
  m.addEventListener('keydown',e=>{const bs=[...m.querySelectorAll('button:not(:disabled)')];const i=bs.indexOf(document.activeElement);if(e.key==='ArrowDown'){e.preventDefault();bs[(i+1)%bs.length].focus();}if(e.key==='ArrowUp'){e.preventDefault();bs[(i-1+bs.length)%bs.length].focus();}});
  return m;}
// Predicates used by the menus' disabled tests.
const hasSel=()=>sel.size>0,hasNodes=()=>selNodes().length>0,multi=()=>selNodes().length>1;
// The menubar: [title, () => items]. Items are built each time a menu opens, so check marks
// and disabled states always reflect the current selection and settings.
const MENUS=[
 ['File',()=>[{l:'New diagram',a:newDiagram},{l:'Open file…',a:()=>$('#fileJson').click()},{l:'Templates…',a:openTemplates},'-',{l:'Import from text or notes…',a:openFromText},{l:'Import image…',a:()=>$('#fileImg').click()},'-',{l:'Export & download…',k:'Ctrl+E',a:openExport},{l:'Save in this browser',k:'Ctrl+S',a:()=>{saveLocal();toast('Saved in this browser');}}]],
 ['Edit',()=>[{l:'Undo',k:'Ctrl+Z',a:undo,dis:()=>!hist.undo.length},{l:'Redo',k:'Ctrl+⇧Z',a:redo,dis:()=>!hist.redo.length},'-',{l:'Cut',k:'Ctrl+X',a:cutSel,dis:()=>!hasSel()},{l:'Copy',k:'Ctrl+C',a:copySel,dis:()=>!hasSel()},{l:'Paste',k:'Ctrl+V',a:()=>pasteClip(),dis:()=>!clip},{l:'Duplicate',k:'Ctrl+D',a:()=>duplicate(),dis:()=>!hasSel()},{l:'Delete',k:'Del',a:deleteSel,dis:()=>!hasSel()},'-',
   {l:'Select all',k:'Ctrl+A',a:selectAll},{l:'Select connectors',a:()=>selectOnly(pg().edges.filter(e=>editable(e)).map(e=>e.id))},{l:'Select shapes',a:()=>selectOnly(pg().nodes.filter(n=>editable(n)).map(n=>n.id))},{l:'Select none',a:()=>selectOnly([])},'-',
   {l:'Copy style',k:'Ctrl+Alt+C',a:copyStyle,dis:()=>!hasSel()},{l:'Paste style',a:pasteStyle,dis:()=>!styleClip||!hasSel()},'-',{l:'Find…',k:'Ctrl+F',a:openFind}]],
 ['View',()=>[{h:'Grid'},...[['square','Square grid'],['dots','Dot grid'],['iso','Isometric grid'],['none','No grid']].map(([v,l])=>({l,ck:()=>pg().settings.grid===v,a:()=>{pg().settings.grid=v;commit();requestRender();renderProps();}})),
   {l:'Snap to grid',ck:()=>pg().settings.snap,a:()=>{pg().settings.snap=!pg().settings.snap;commit();renderProps();}},{l:'Smart guides',ck:()=>pg().settings.guides,a:()=>{pg().settings.guides=!pg().settings.guides;commit();renderProps();}},'-',
   {l:'Zoom in',k:'+',a:()=>setZoom(pg().view.z*1.2)},{l:'Zoom out',k:'−',a:()=>setZoom(pg().view.z/1.2)},{l:'Actual size',k:'Ctrl+0',a:()=>setZoom(1)},{l:'Fit diagram',k:'⇧1',a:()=>fit()},{l:'Fit selection',k:'⇧2',a:()=>{const b=unionBox(selNodes().map(nodeBox));if(b)fit(b);},dis:()=>!hasNodes()},'-',
   {l:'Shape library',ck:()=>panelOpen('lib'),a:()=>togglePanel('lib')},{l:'Inspector',ck:()=>panelOpen('props'),a:()=>togglePanel('props')},{l:'Overview map',ck:()=>!$('#minimap').hidden,a:()=>{$('#minimap').hidden=!$('#minimap').hidden;LS.set('patchbay.mm',$('#minimap').hidden?'0':'1');renderMinimap();if(!$('#minimap').hidden&&mapIdle())toast('The overview map appears when part of the drawing is out of view',4000);}},
   {l:'Animate flows',ck:()=>ui.flowAll,a:()=>{ui.flowAll=!ui.flowAll;svg.style.setProperty('--flowstate',ui.flowAll?'running':'paused');$$('#gEdges .flow').forEach(()=>{});document.body.classList.toggle('noflow',!ui.flowAll);}},'-',
   {l:'Theme: follow system',ck:()=>theme==='system',a:()=>setTheme('system')},{l:'Theme: light',ck:()=>theme==='light',a:()=>setTheme('light')},{l:'Theme: dark',ck:()=>theme==='dark',a:()=>setTheme('dark')}]],
 ['Arrange',()=>[{l:'Bring to front',k:'Ctrl+⇧]',a:()=>zOrder('front'),dis:()=>!hasSel()},{l:'Bring forward',k:'Ctrl+]',a:()=>zOrder('fwd'),dis:()=>!hasSel()},{l:'Send backward',k:'Ctrl+[',a:()=>zOrder('bwd'),dis:()=>!hasSel()},{l:'Send to back',k:'Ctrl+⇧[',a:()=>zOrder('back'),dis:()=>!hasSel()},'-',
   {h:'Align'},...[['left','Align left'],['center','Align centres'],['right','Align right'],['top','Align top'],['middle','Align middles'],['bottom','Align bottom']].map(([v,l])=>({l,a:()=>align(v),dis:()=>!multi()})),
   {l:'Distribute horizontally',a:()=>distribute('h'),dis:()=>selNodes().length<3},{l:'Distribute vertically',a:()=>distribute('v'),dis:()=>selNodes().length<3},{l:'Match size',a:matchSize,dis:()=>!multi()},'-',
   {l:'Group',k:'Ctrl+G',a:groupSel,dis:()=>!multi()},{l:'Ungroup',k:'Ctrl+⇧G',a:ungroupSel,dis:()=>!selNodes().some(n=>n.group)},{l:'Lock / unlock',k:'Ctrl+L',a:()=>lockSel(),dis:()=>!hasNodes()},{l:'Rotate 90°',a:()=>rotateSel(90),dis:()=>!hasNodes()},'-',
   {h:'Auto layout'},{l:'Layered, left to right',a:()=>autoLayout('layered','LR')},{l:'Layered, top to bottom',a:()=>autoLayout('layered','TB')},{l:'Grid',a:()=>autoLayout('grid')},{l:'Circle',a:()=>autoLayout('circle')}]],
 ['Insert',()=>[{l:'Text',k:'T',a:()=>insertAtCenter('s_text_basic')},{l:'Sticky note',k:'N',a:()=>insertAtCenter('s_note_basic')},{l:'Security zone',a:()=>insertAtCenter('z_zone')},{l:'Trust boundary',a:()=>insertAtCenter('z_boundary')},{l:'Rack (12U)',a:()=>insertAtCenter('z_rack')},{l:'Image…',a:()=>$('#fileImg').click()},'-',
   {l:'Search shapes…',a:()=>{openPanel('lib');setTimeout(()=>$('#libSearch').focus(),50);}},{l:'From text (topology list)…',a:openFromText},{l:'Template…',a:openTemplates}]],
 ['Reports',()=>[{l:'Asset inventory',a:()=>openReports('inv')},{l:'Threat model (STRIDE)',a:()=>openReports('stride')},{l:'ATT&CK techniques',a:()=>openReports('attack')}]],
 ['Help',()=>[{l:'Shortcuts & gestures',k:'?',a:openHelp},{l:'About VisionChart',a:openAbout}]],
];
function renderMenus(){$('#menubar').innerHTML=MENUS.map(([n],i)=>`<button class="mbtn" data-m="${i}" aria-haspopup="menu" aria-expanded="false">${n}</button>`).join('');}
// Open menubar menu i (wrapping at both ends) under its button. Left / right arrows inside an
// open menu move to the neighbouring menu, as in desktop menubars.
function openMenubar(i){const bs=$$('#menubar .mbtn');if(!bs.length)return;i=(i%bs.length+bs.length)%bs.length;const b=bs[i];closeFloating();const r=b.getBoundingClientRect();
  const m=showMenu(MENUS[+b.dataset.m][1](),r.left,r.bottom+4);b.setAttribute('aria-expanded','true');m.dataset.mb=i;
  m.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();openMenubar(i+(e.key==='ArrowRight'?1:-1));}});return m;}
const mbIndex=b=>[...$$('#menubar .mbtn')].indexOf(b);
// Click toggles a menu.
$('#menubar').addEventListener('click',e=>{const b=e.target.closest('.mbtn');if(!b)return;const open=b.getAttribute('aria-expanded')==='true';closeFloating();if(open)return;openMenubar(mbIndex(b));});
/* desktop menubar behaviour: once a menu is open, moving the pointer onto another top-level menu switches to it */
// While a menubar menu is open, hovering another title opens that one (mouse and pen only).
$('#menubar').addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const b=e.target.closest('.mbtn');if(!b||!floatEl||floatEl.dataset.mb==null||b.getAttribute('aria-expanded')==='true')return;openMenubar(mbIndex(b));});
// Keyboard: Down opens the focused menu; Left / Right move focus, or switch menus when one is
// open.
$('#menubar').addEventListener('keydown',e=>{const b=e.target.closest('.mbtn');if(!b)return;const i=mbIndex(b),bs=$$('#menubar .mbtn');
  if(e.key==='ArrowDown'){e.preventDefault();openMenubar(i);}else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();const j=(i+(e.key==='ArrowRight'?1:-1)+bs.length)%bs.length;if(floatEl&&floatEl.dataset.mb!=null)openMenubar(j);else bs[j].focus();}});
// Compact menu button for narrow screens: all menubar menus flattened into one list with
// headings (separators dropped).
$('#btnMenu').addEventListener('click',e=>{const r=e.currentTarget.getBoundingClientRect();const items=MENUS.flatMap(([n,f])=>[{h:n},...f().filter(i=>i!=='-'&&!i.h)]);showMenu(items,r.left,r.bottom+4);});
// Insert a library item at the free place nearest to the centre of the view; text and sticky notes open straight into
// label editing.
function insertAtCenter(id){const it=LIB.find(i=>i.id===id);const n=insertFree(it);if(n&&(id==='s_text_basic'||id==='s_note_basic'))nameNew(n);}

/* context menu */
// Context menu (right-click, or long-press on touch) in three variants: connectors, shapes, or
// the empty canvas (paste here, insert here, select all, fit, grid). Later modules wrap this to
// add their own items (drill-down links, ports, interfaces…).
function openCtx(x,y,hit){
  let items;
  if(hit&&hit.type==='edge'||(selEdges().length&&!selNodes().length&&hit&&hit.type!=='node')){const es=selEdges();
    items=[{l:'Edit label',k:'Enter',a:()=>editLabel(es[0],true)},...(es.length===1?[{l:'Note…',a:()=>openNote()}]:[]),{l:'Inspector',a:()=>openPanel('props')},'-',...['straight','ortho','curved'].map(r=>({l:{straight:'Straight',ortho:'Orthogonal',curved:'Curved'}[r],ck:()=>es.every(e=>e.route===r),a:()=>{es.forEach(e=>e.route=r);commit();requestRender();renderProps();}})),
      {l:'Reverse direction',a:()=>reverseLines(es)},{l:'Clear bends',a:()=>{es.forEach(e=>{e.pts=[];delete e.auto;});commit();requestRender();}},'-',
      {l:'Copy style',a:copyStyle},{l:'Paste style',a:pasteStyle,dis:()=>!styleClip},'-',{l:'Delete',k:'Del',a:deleteSel}];}
  else if(hit&&(hit.type==='node'||hit.type==='port')||selNodes().length){
    items=[{l:'Edit label',k:'Enter',a:()=>editLabel(selNodes()[0])},...(selNodes().length===1?[{l:'Note…',a:()=>openNote()}]:[]),{l:'Inspector',a:()=>openPanel('props')},'-',{l:'Cut',k:'Ctrl+X',a:cutSel},{l:'Copy',k:'Ctrl+C',a:copySel},{l:'Duplicate',k:'Ctrl+D',a:()=>duplicate()},{l:'Delete',k:'Del',a:deleteSel},'-',
      {l:'Bring to front',a:()=>zOrder('front')},{l:'Send to back',a:()=>zOrder('back')},'-',...(multi()&&!selNodes().every(n=>n.group&&n.group===selNodes()[0].group)?[{l:'Group',a:()=>groupSel()}]:[]),...(!multi()||selNodes().some(n=>n.group)?[{l:'Ungroup',a:()=>ungroupSel(),dis:()=>!selNodes().some(n=>n.group)}]:[]),
      {l:selNodes().every(n=>n.locked)?'Unlock':'Lock',a:()=>lockSel(!selNodes().every(n=>n.locked))},{l:'Copy style',a:copyStyle},{l:'Paste style',a:pasteStyle,dis:()=>!styleClip},'-',{l:'Save to My shapes',a:saveToMy},
      ...(selNodes().length===1&&selNodes()[0].data?.url?[{l:'Open link',a:()=>openUrl(selNodes()[0].data.url)}]:[])];}
  else{const w=toWorld(x,y);items=[{l:'Paste here',a:()=>pasteClip(w),dis:()=>!clip},{l:'Insert shape here…',a:()=>openQuick(x,y,{at:w})},{l:'Select all',a:selectAll},'-',{l:'Fit diagram',a:()=>fit()},{l:pg().settings.grid==='none'?'Show grid':'Hide grid',a:toggleGrid}];}
  showMenu(items,x,y);
}
// Hide / show the grid, remembering the last grid type in settings._lastGrid.
function toggleGrid(){const s=pg().settings;s.grid=s.grid==='none'?(s._lastGrid||'square'):(s._lastGrid=s.grid,'none');commit();requestRender();renderProps();}

/* quick insert popover */
// Default shapes offered by the quick-insert popover.
const QUICK=['i_net_router','i_net_switch','i_net_firewall','i_compute_server','i_compute_laptop','i_net_cloud','i_data_db','s_rect_basic','i_threat_attacker','i_soc_siem','i_cloud_web','i_homelab_containers'];
// Quick-insert popover: twelve tiles (recent items first, then QUICK) plus a search box.
// ctx.at is where the shape goes; ctx.from, when present, is the start of a connector that was
// dropped on empty canvas, so the inserted shape is connected to it. "Leave loose end" keeps
// the connector with a free end instead. Dropped in or on a zone, the connector can also end on the zone itself.
function zoneAt(w){const m=6/pg().view.z;return pg().nodes.filter(n=>n.kind==='container'&&editable(n)&&w.x>=n.x-m&&w.x<=n.x+n.w+m&&w.y>=n.y-m&&w.y<=n.y+n.h+m).sort((a,b)=>a.w*a.h-b.w*b.h)[0]||null;}
// Where a new line ends on a zone. From outside it takes the side that faces its shape and changes it when things move. From inside, or
// let go on the border itself, it ends at the nearest place on the border.
function zonePort(zone,{from,at}){const n=from.id&&nodeById(from.id),c=n?center(n):from,on=zoneBorder(at,10/pg().view.z);
  return on&&on.id===zone.id||inside({x:c.x,y:c.y,w:0,h:0},nodeBox(zone))?borderPort(zone,at,n&&from.port!=='auto'?portPos(n,from.port):c):'auto';}
function openQuick(x,y,ctx){closeFloating();const q=document.createElement('div');q.id='quick';const zone=ctx.from&&zoneAt(ctx.at),to=zone&&'Connect to '+(String(zone.label||'').trim()||'this '+kindName(zone).toLowerCase());
  const ids=[...new Set([...recent().slice(0,4),...QUICK])].slice(0,12);
  q.innerHTML=`<div class="qh"><span>${ctx.from?'Add a connected shape':'Insert a shape'}</span>${ctx.from?'<button class="chip" data-loose>Leave loose end</button>':''}</div>${zone?`<button class="btn" data-zone="${esc(zone.id)}" title="${esc(to)}"><span>${esc(to)}</span></button>`:''}<input id="qSearch" type="text" placeholder="Search shapes" style="margin-bottom:6px"><div class="tiles" id="qTiles"></div>`;
  document.body.appendChild(q);const fill=f=>{const list=f?searchLib(f).slice(0,12):ids.map(id=>LIB.find(i=>i.id===id)).filter(Boolean);$('#qTiles').innerHTML=list.map(tileHTML).join('')||'<div class="muted">No matches</div>';};fill('');
  const r=q.getBoundingClientRect();q.style.left=clamp(x-r.width/2,8,innerWidth-r.width-8)+'px';q.style.top=clamp(y+12,8,innerHeight-r.height-8)+'px';
  $('#qSearch').addEventListener('input',e=>fill(e.target.value));if(!COARSE){const f=()=>$('#qSearch')?.focus();f();setTimeout(f,0);}   // again, because the press that opened it gives the canvas the focus
  q.addEventListener('click',e=>{if(e.target.closest('[data-zone]')){const ed=drawnLine(makeEdge(ctx.from,{id:zone.id,port:zonePort(zone,ctx)}));q.remove();selectOnly([ed.id]);ui.from=ctx.from.id?{id:ctx.from.id,edge:ed.id}:null;commit();requestRender();svg.focus({preventScroll:true});return;}
    if(e.target.closest('[data-loose]')){const ed=drawnLine(makeEdge(ctx.from,{x:ctx.at.x,y:ctx.at.y}));q.remove();selectOnly([ed.id]);commit();requestRender();toCanvas();return;}
    const t=e.target.closest('.tile');if(!t)return;const it=libItem(t.dataset.id);q.remove();insertItem(it,ctx.at.x,ctx.at.y,ctx.from);});
  q.addEventListener('keydown',e=>{  if(e.key==='Enter'&&e.target.id==='qSearch'){const t=q.querySelector('.tile');t&&t.click();}});
}

/* ---------- library ---------- */
// Library categories in display order, and the ones that start expanded. catState remembers
// each category the user opened or closed (localStorage patchbay.cats).
const catOrder=['basic','zones','net','sec','soc','ident','threat','compute','data','cloud','homelab','rack','dfd','flow','iso'];
const defaultOpen=new Set(['recent','my','basic','zones','net','sec','threat','homelab']);
let catState={};try{const o=JSON.parse(LS.get('patchbay.cats')||'{}');if(o&&typeof o==='object')catState=o;}catch(_){}
// Recently used items (patchbay.recent) and the user's saved "My shapes" (patchbay.my).
// Stored lists are read defensively: a damaged entry must not stop the app from starting.
const storedList=(k,ok)=>{try{const a=JSON.parse(LS.get(k)||'[]');return Array.isArray(a)?a.filter(ok):[];}catch(_){return[];}};
const recent=()=>storedList('patchbay.recent',x=>typeof x==='string');
// Move an item to the front of the recent list (twelve kept).
function pushRecent(id){if(!id)return;const r=recent().filter(x=>x!==id);r.unshift(id);LS.set('patchbay.recent',JSON.stringify(r.slice(0,12)));if(!$('#libSearch').value)renderLibrary();}
const myShapes=()=>storedList('patchbay.my',x=>x&&typeof x==='object'&&typeof x.id==='string');
// Save the selected shapes, plus the connectors between them, as a reusable "My shapes"
// fragment (newest first, forty kept). Fragments are stored in localStorage, not in the diagram.
function saveToMy(){const ns=selNodes();if(!ns.length)return;const f=fragmentOf(ns,selEdges());const name=ns.length===1?(ns[0].label||'Shape'):`${ns.length} shapes`;const my=myShapes();my.unshift({id:'my_'+uid(),name,frag:f});
  if(!LS.set('patchbay.my',JSON.stringify(my.slice(0,40))))return toast('Browser storage is unavailable here');renderLibrary();toast('Saved to My shapes');}
// Resolve a tile id: "my_…" ids are saved fragments, everything else comes from LIB.
function libItem(id){if(id.startsWith('my_')){const m=myShapes().find(x=>x.id===id);return m?{id:m.id,kind:'fragment',frag:m.frag,name:m.name}:null;}return LIB.find(i=>i.id===id);}
// Library search: every word typed must appear in the item's name, keywords, type or category.
function searchLib(q){q=q.trim().toLowerCase();if(!q)return LIB;const terms=q.split(/\s+/);return LIB.filter(i=>{const hay=(i.name+' '+i.kw+' '+i.type+' '+CAT[i.cat].n).toLowerCase();return terms.every(t=>hay.includes(t));});}
// Thumbnail SVG for a library tile. Fragments render through sceneParts; single items render a
// throwaway node (makeNodeLite) with nodeMarkup in export mode, framed with a small margin.
function previewSVG(it){
  if(it.kind==='fragment'){const p={...newPage('x'),nodes:it.frag.nodes,edges:it.frag.edges};const b=pageBounds(p)||{x:0,y:0,w:10,h:10};const sp=sceneParts(p,true);return`<svg viewBox="${b.x-6} ${b.y-6} ${b.w+12} ${b.h+12}" preserveAspectRatio="xMidYMid meet">${sp.cont}${sp.edges}${sp.nodes}</svg>`;}
  const n=makeNodeLite(it);let vb;if(it.kind==='icon')vb='0 0 64 64';else if(it.type==='text')return`<svg viewBox="0 0 44 36"><text x="22" y="25" text-anchor="middle" style="font:600 18px var(--f-ui);fill:var(--d-text)">Aa</text></svg>`;
  else{const pad=Math.max(n.w,n.h)*.04+2;vb=`${-pad} ${-pad} ${n.w+pad*2} ${n.h+pad*2}`;}
  return`<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${nodeMarkup(n,pg(),true)}</svg>`;}
// A node built only for thumbnails: no id, no step numbering, no layer lookup, no side effects.
function makeNodeLite(it){const n={id:'p',kind:it.kind,type:it.type,x:0,y:0,w:it.w,h:it.h,rot:0,label:it.kind==='rackdev'?'':it.kind==='container'?it.name.replace(/ \(.*\)$/,''):'',style:Object.assign(defaultStyle(it.kind),clone(it.style||{})),data:{},layer:'L1'};
  if(it.kind==='container'){n.style.fs=Math.max(24,n.w/9);if(it.type==='rack'){n.w=240;n.h=276;n.label='Rack';}n.style.tag='';}if(it.kind==='rackdev'){n.label=it.name;n.style.fs=13;}return n;}
// Thumbnails cached by item id (fragments are re-rendered each time). setTheme clears the cache.
const tileCache={};
function tileHTML(it){const key=it.id;if(!tileCache[key]||it.kind==='fragment')tileCache[key]=previewSVG(it);return`<button class="tile" data-id="${it.id}" title="${esc(it.name)}">${tileCache[key]}<span>${esc(it.name)}</span></button>`;}
// How many tiles make one row. Recently used never has more than one.
let recentCols=0;const tileCols=()=>Math.max(1,Math.floor((($('#libList').clientWidth||264)-12)/74));
new ResizeObserver(()=>{if(recentCols&&recentCols!==tileCols()&&$('#libList').clientWidth)renderLibrary();}).observe($('#libList'));
// Render the library: search results when the search box has text, otherwise Recently used,
// My shapes and each category. Closed categories render no tiles until opened, which keeps the
// first render fast.
function renderLibrary(){
  // What somebody looks at stays where it is: Recently used comes in above it when the first shape is dragged out.
  const list=$('#libList'),from=list.getBoundingClientRect().top,cat=c=>list.querySelector(`.cat[data-cat="${c}"]`),seen=list.scrollHeight?[...list.querySelectorAll('.cat[data-cat]:not([data-cat=recent])')].find(c=>c.getBoundingClientRect().bottom>from):null,was=seen&&{c:seen.dataset.cat,y:seen.getBoundingClientRect().top-from};
  const q=$('#libSearch').value;let h='';$('#libClear').hidden=!q;
  if(q.trim()){const res=searchLib(q);h=res.length?`<div class="cat"><button disabled><span class="sw" style="background:var(--accent)"></span>Results<span class="n">${res.length}</span></button><div class="tiles">${res.map(tileHTML).join('')}</div></div>`:`<div class="lib-empty">No shapes match “${esc(q)}”. Try firewall, vlan, siem, rack or iso.</div>`;}
  else{recentCols=tileCols();const rec=recent().map(id=>libItem(id)).filter(Boolean).slice(0,recentCols);const my=myShapes();
    const sec=(id,name,color,items)=>{const closed=catState[id]!=null?catState[id]:!defaultOpen.has(id);return`<div class="cat${closed?' closed':''}" data-cat="${id}"><button aria-expanded="${!closed}"><svg class="chev" viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3"/></svg><span class="sw" style="background:${color}"></span>${esc(name)}<span class="n">${items.length}</span></button><div class="tiles">${closed?'':items.map(tileHTML).join('')}</div></div>`;};
    if(rec.length)h+=sec('recent','Recently used','var(--ink-3)',rec);
    if(my.length)h+=sec('my','My shapes','var(--accent)',my.map(m=>({id:m.id,kind:'fragment',frag:m.frag,name:m.name})));
    for(const c of catOrder)h+=sec(c,CAT[c].n,CAT[c].c,[...LIB.filter(i=>i.cat===c),...LIB.filter(i=>i.also===c)]);}
  list.innerHTML=h;roveTiles();const now=was&&cat(was.c);if(now)list.scrollTop+=now.getBoundingClientRect().top-list.getBoundingClientRect().top-was.y;}
$('#libSearch').addEventListener('input',renderLibrary);
// Clicking into a search field that still holds the last word marks it, so that typing replaces it. A second click
// places the cursor as usual.
// Safari drops the marking when the mouse button comes up, unless that is prevented.
function markOnFocus(el){let first=false;el.addEventListener('focus',()=>{first=true;el.select();});el.addEventListener('input',()=>{first=false;});
  el.addEventListener('mouseup',e=>{if(first&&el.selectionStart!==el.selectionEnd)e.preventDefault();});el.addEventListener('click',()=>{if(first&&el.selectionStart===el.selectionEnd)el.select();first=false;});}
markOnFocus($('#libSearch'));markOnFocus($('#docTitle'));
// The same for the number fields of the inspector. They come and go, so the panel listens for them. A browser does not tell what is marked in
// such a field, so the first click always marks all, and so does a double-click beside the digits. Safari takes the marking away after the
// click, so it is set once more, unless something was typed by then. (Holding back mouseup, as above, would keep the small arrows running.)
function markNumbers(box){const num=t=>t.tagName==='INPUT'&&t.type==='number'?t:null;let first=null;
  box.addEventListener('focusin',e=>{first=num(e.target);if(first)first.select();});box.addEventListener('input',()=>{first=null;});
  box.addEventListener('click',e=>{const t=first;if(!t||e.target!==t){first=null;return;}t.select();setTimeout(()=>{if(first===t&&document.activeElement===t)t.select();first=null;},0);});box.addEventListener('dblclick',e=>{const t=num(e.target);if(t)t.select();});}
markNumbers($('#propBody'));
function clearLibSearch(){if(!$('#libSearch').value)return;$('#libSearch').value='';renderLibrary();}
$('#libClear').onclick=()=>{clearLibSearch();$('#libSearch').focus();};
// Category header: toggle open / closed and remember it; opening a category that was never
// rendered re-renders the list to fill its tiles.
$('#libList').addEventListener('click',e=>{const hb=e.target.closest('.cat>button');if(hb&&!hb.disabled){const c=hb.parentElement;const id=c.dataset.cat;const closed=!c.classList.contains('closed');catState[id]=closed;LS.set('patchbay.cats',JSON.stringify(catState));
  if(!closed&&!c.querySelector('.tile'))renderLibrary();else{c.classList.toggle('closed',closed);hb.setAttribute('aria-expanded',!closed);}}});
// tile drag & tap
// Library drag and drop with pointer events (mouse, pen and touch share one path):
//   mouse        drag starts after 4 px of movement
//   touch / pen  a horizontal swipe (so vertical scrolling of the list still works) or a 260 ms
//                long press starts the drag
// A ghost of the tile follows the pointer and fades when it is not over the canvas. Dropping on
// the canvas inserts at that point. A plain tap or click inserts at the free place nearest to the
// centre of the view (insertFree); small screens close the library drawer after inserting, and the next
// search starts with an empty field. Keyboard activation (a click with detail 0) does the same.
(function(){let st=null;const ghost=document.createElement('div');ghost.id='ghost';ghost.hidden=true;document.body.appendChild(ghost);
  const down=e=>{const t=e.target.closest('.tile');if(!t||e.button>0)return;st={id:t.dataset.id,x:e.clientX,y:e.clientY,dragging:false,pid:e.pointerId,el:t,ptype:e.pointerType,t0:performance.now(),hold:false};
    if(e.pointerType==='mouse')e.preventDefault();
    if(e.pointerType!=='mouse')st.holdT=setTimeout(()=>{if(st&&!st.dragging){st.hold=true;startDrag(e);}},260);};
  const startDrag=e=>{st.dragging=true;try{st.el.setPointerCapture(st.pid);}catch(_){}const it=libItem(st.id);ghost.innerHTML=st.el.querySelector('svg').outerHTML;ghost.hidden=false;place(e);};
  const place=e=>{ghost.style.left=(e.clientX-32)+'px';ghost.style.top=(e.clientY-32)+'px';};
  const move=e=>{if(!st||e.pointerId!==st.pid)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;
    if(!st.dragging){if(st.ptype==='mouse'?Math.hypot(dx,dy)>4:(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy)*1.2)){clearTimeout(st.holdT);startDrag(e);}else return;}
    e.preventDefault();place(e);const over=document.elementFromPoint(e.clientX,e.clientY);ghost.style.opacity=over&&stage.contains(over)?'.9':'.45';};
  const up=e=>{if(!st||e.pointerId!==st.pid)return;clearTimeout(st.holdT);const s=st;st=null;ghost.hidden=true;const it=libItem(s.id);if(!it)return;
    if(s.dragging){const over=document.elementFromPoint(e.clientX,e.clientY);if(over&&stage.contains(over)&&!over.closest('#tools,#zoombox')){const w=toWorld(e.clientX,e.clientY);insertItem(it,w.x,w.y);if(innerWidth<=900)done();}}
    else{insertFree(it);if(innerWidth<=600)done();}};
  const done=()=>{closePanel('lib');clearLibSearch();};
  const cancel=e=>{if(st&&e.pointerId===st.pid&&!st.dragging){clearTimeout(st.holdT);st=null;}};
  for(const el of[$('#libList'),document])el;
  $('#libList').addEventListener('pointerdown',down);document.addEventListener('pointermove',move,{passive:false});document.addEventListener('pointerup',up);document.addEventListener('pointercancel',e=>{if(st&&st.dragging&&e.pointerId===st.pid){st=null;ghost.hidden=true;}else cancel(e);});
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#quick'))return;},true);
  $('#libList').addEventListener('click',e=>{const t=e.target.closest('.tile');if(!t)return;e.preventDefault();if(e.detail===0){const it=libItem(t.dataset.id);if(it)insertFree(it);}});
  // quick popover tiles also support taps via click handler in openQuick
})();

/* ---------- panels ---------- */
// Side panels. Wider than 900 px they are docked and hidden with the nolib / noprops classes;
// narrower, they are drawers shown with libopen / propopen, and only one drawer is open at a time.
function panelOpen(w){const m=$('#main');return innerWidth<=900?m.classList.contains(w==='lib'?'libopen':'propopen'):!m.classList.contains(w==='lib'?'nolib':'noprops');}
function openPanel(w){const m=$('#main');if(innerWidth<=900){m.classList.remove(w==='lib'?'propopen':'libopen');m.classList.add(w==='lib'?'libopen':'propopen');}else m.classList.remove(w==='lib'?'nolib':'noprops');syncPanelBtns();}
function closePanel(w){const m=$('#main');if(innerWidth<=900)m.classList.remove(w==='lib'?'libopen':'propopen');else m.classList.add(w==='lib'?'nolib':'noprops');syncPanelBtns();}
// The canvas changes size when a panel opens or closes, so re-render on the next tick.
function togglePanel(w){panelOpen(w)?closePanel(w):openPanel(w);setTimeout(()=>requestRender(),0);}
// Do all menus fit into the bar? If not, the name of the app makes room, and after that one button opens them all.
function fitMenubar(){const m=$('#menubar'),c=document.body.classList,over=()=>m.clientWidth>0&&m.scrollWidth>m.clientWidth+1;c.remove('tightbar','menubtn');if(over()){c.add('tightbar');if(over())c.add('menubtn');}}
window.addEventListener('resize',fitMenubar);try{document.fonts.addEventListener('loadingdone',fitMenubar);}catch(_){}
function syncPanelBtns(){$('#btnLib').setAttribute('aria-pressed',panelOpen('lib'));$('#btnProps').setAttribute('aria-pressed',panelOpen('props'));$('#libTab').hidden=!libMadeRoom||panelOpen('lib');}
// Whoever opens a drawing wants to see it first. In a window narrower than 1500 px the shape library makes room for it,
// once, and a tab at the edge of the canvas (#libTab) brings it back. Call it when a file has been opened.
let libMadeRoom=false;
function roomForDrawing(){if(libMadeRoom||innerWidth<=900||innerWidth>=1500||!pg().nodes.length||!panelOpen('lib'))return;libMadeRoom=true;closePanel('lib');fit();}
$('#libTab').onclick=()=>{openPanel('lib');$('#libSearch').focus();};
$('#btnLib').onclick=()=>togglePanel('lib');$('#btnProps').onclick=()=>togglePanel('props');
$$('[data-close]').forEach(b=>b.onclick=()=>closePanel(b.dataset.close));$('#drawerScrim').onclick=()=>{closePanel('lib');closePanel('props');};
// Re-render whenever the canvas area changes size (window resize, panels, orientation).
new ResizeObserver(()=>requestRender()).observe(stage);

/* ---------- inspector ---------- */
// Inspector. The last-used tab is remembered separately for shapes, connectors and the page. As long as nobody has chosen a tab
// for shapes, a shape with facts opens on them and any other on its style. Setting propTab counts as a choice, whether it was a
// click on a tab or a menu entry that leads to one.
const tabNow={node:'style',edge:'style',page:'page'},tabChosen={},propTab={};
for(const m of Object.keys(tabNow))Object.defineProperty(propTab,m,{enumerable:true,get:()=>tabNow[m],set:t=>{tabNow[m]=t;tabChosen[m]=true;}});
// Has somebody recorded something about this shape (a host name, a note, a service…)?
const hasFacts=n=>Object.entries(n.data||{}).some(([k,v])=>k!=='show'&&k!=='link'&&(Array.isArray(v)?v.length:v&&typeof v==='object'?Object.values(v).some(Boolean):String(v??'').trim()!==''))||!!(n.ifaces&&n.ifaces.length)||!!(n.portInfo&&Object.keys(n.portInfo).length);
// Sample text for an empty field. It says that it is one, so nobody takes it for a fact about the device.
const eg=t=>`placeholder="e.g. ${esc(t)}"`;
// Colour palettes for swatches: PAL for fills, lines and text; CATPAL for zones and accents.
const PAL=['#ffffff','#e2e8f0','#94a3b8','#475569','#1e293b','#3b74e0','#1f97ab','#23a06f','#cf8d17','#e0742e','#dc4a4a','#b14ea0','#8162e0','#fde58a'];
const CATPAL=['#3b74e0','#1f97ab','#23a06f','#cf8d17','#e0742e','#dc4a4a','#b14ea0','#8162e0','#64748b','#1e293b'];
// Inspector fields address object properties by dotted path ('style.fill', 'data.host').
function getPath(o,p){return p.split('.').reduce((a,k)=>a==null?a:a[k],o);}
function setPath(o,p,v){const ks=p.split('.');let a=o;for(let i=0;i<ks.length-1;i++){if(a[ks[i]]==null||typeof a[ks[i]]!=='object')a[ks[i]]={};a=a[ks[i]];}a[ks[ks.length-1]]=v;}
// Do the selected objects differ in a field? Never filled in and emptied again are the same: nothing.
const differ=(objs,p)=>{const v=o=>JSON.stringify(getPath(o,p)??'');return objs.some(o=>v(o)!==v(objs[0]));};
// The value a field has on every selected object. When they differ it is undefined, and the control says "Mixed".
function common(objs,p){return differ(objs,p)?undefined:getPath(objs[0],p);}
// Control builders. Each returns markup carrying data-s (scope: n = selected nodes,
// e = selected edges, a = both, p = page), data-k (field path) and data-t (value type), so the delegated
// handlers below can apply any control without per-control code.
//   sw  colour swatches     seg  segmented buttons     inp  text / number input
//   rng range slider        chk  checkbox              sel_ select
function sw(scope,path,objs,pal=PAL,opts={}){const v=common(objs,path);let h=`<div class="swatches">`;
  if(opts.auto!==false)h+=`<button class="swatch auto" data-s="${scope}" data-k="${path}" data-v="auto" title="Automatic (follows theme)" aria-pressed="${v==='auto'||v==null&&opts.autoDefault}"></button>`;
  if(opts.none)h+=`<button class="swatch none" data-s="${scope}" data-k="${path}" data-v="none" title="None" aria-pressed="${v==='none'}"></button>`;
  h+=pal.map(c=>`<button class="swatch" style="background:${c}" data-s="${scope}" data-k="${path}" data-v="${c}" title="${c}" aria-pressed="${v===c}"></button>`).join('');
  h+=`<input type="color" data-s="${scope}" data-k="${path}" value="${/^#[0-9a-f]{6}$/i.test(v)?v:'#3b74e0'}" title="Custom colour"></div>`;return h;}
function seg(scope,path,objs,opts){const v=common(objs,path);return`<div class="seg">${opts.map(([val,lbl,title])=>`<button data-s="${scope}" data-k="${path}" data-v='${JSON.stringify(val)}' aria-pressed="${JSON.stringify(v)===JSON.stringify(val)}" title="${esc(title||'')}">${lbl}</button>`).join('')}</div>`;}
function inp(scope,path,objs,type='text',attrs=''){const v=common(objs,path);return`<input type="${type}" data-s="${scope}" data-k="${path}" data-t="${type==='number'?'num':'str'}" value="${esc(v??'')}" ${differ(objs,path)?'placeholder="Mixed"':''} ${attrs}>`;}
// def: what counts while the field was never set, so that the slider stands where the drawing is.
function rng(scope,path,objs,min,max,step,def=min){const vs=objs.map(o=>getPath(o,path)??def);return`<input type="range" data-s="${scope}" data-k="${path}" data-t="num" min="${min}" max="${max}" step="${step}" value="${vs.every(v=>v===vs[0])?vs[0]:def}">`;}
function chk(scope,path,objs,label){const v=common(objs,path);return`<label class="chk"><input type="checkbox" data-s="${scope}" data-k="${path}" data-t="bool" ${v?'checked':''}>${label}</label>`;}
function sel_(scope,path,objs,opts){const v=common(objs,path);return`<select data-s="${scope}" data-k="${path}" data-t="str">${differ(objs,path)?'<option value="" selected disabled>Mixed</option>':''}${opts.map(o=>{const[val,l]=Array.isArray(o)?o:[o,o];return`<option value="${esc(val)}"${String(v)===String(val)?' selected':''}>${esc(l)}</option>`;}).join('')}</select>`;}
// Line dash patterns: [dasharray, icon, name].
const DASH=[['','<svg viewBox="0 0 24 24"><path d="M3 12h18"/></svg>','Solid'],['8 6','<svg viewBox="0 0 24 24"><path d="M3 12h18" stroke-dasharray="5 3"/></svg>','Dashed'],['2 5','<svg viewBox="0 0 24 24"><path d="M3 12h18" stroke-dasharray="1 3.5"/></svg>','Dotted'],['10 5 2 5','<svg viewBox="0 0 24 24"><path d="M3 12h18" stroke-dasharray="6 2.5 1 2.5"/></svg>','Dash-dot']];
// Every basic shape type in the library, for the "change shape" select.
const SHAPES=[...new Set(LIB.filter(i=>i.kind==='shape').map(i=>i.type))];
// One-click connector styles (network link, data flow, TLS, trunk, wireless, VPN, log stream,
// attack path, C2 beacon, exfiltration).
const EDGE_PRESETS=[['Network link',{stroke:'auto',sw:2,dash:'',start:'none',end:'none',flow:false,halo:false}],['Data flow',{stroke:'auto',sw:1.75,dash:'',start:'none',end:'arrow',flow:false,halo:false}],
 ['Encrypted (TLS)',{stroke:'#23a06f',sw:2,dash:'',start:'none',end:'arrow',flow:false,halo:false}],['Trunk / uplink',{stroke:'#3b74e0',sw:4,dash:'',start:'none',end:'none',flow:false,halo:false}],
 ['Wireless',{stroke:'#3b74e0',sw:2.5,dash:'1 5',start:'none',end:'none',flow:false,halo:false}],['VPN tunnel',{stroke:'#8162e0',sw:3,dash:'12 4 2 4',start:'none',end:'none',flow:false,halo:true}],
 ['Log stream',{stroke:'#b14ea0',sw:1.75,dash:'4 4',start:'none',end:'arrow',flow:true,halo:false}],['Attack path',{stroke:'#dc4a4a',sw:2.25,dash:'8 6',start:'none',end:'arrow',flow:true,halo:true}],
 ['C2 beacon',{stroke:'#dc4a4a',sw:2,dash:'2 6',start:'arrow',end:'arrow',flow:true,halo:false}],['Exfiltration',{stroke:'#b14ea0',sw:2.5,dash:'10 6',start:'none',end:'arrow',flow:true,halo:true}]];

// Render the inspector for the current selection: shapes, connectors, or (nothing selected)
// the page. Shapes and connectors together show the settings of the shapes and below them those
// of the lines. Each mode has its own tabs; the body is built as one HTML string. zp_panel.js brings what is
// on the screen up to date with it and keeps focus and scroll position. Controls only appear when they apply to every selected object; a mixed
// selection gets the common subset. Later modules wrap this to add sections and tabs.
// Text in an open field belongs to what the panel was drawn for: these shapes (propSel) on this page of this diagram (propAt).
// Whatever comes next, it is finished there first and is an undo step of its own. Two things see to that:
// - Before something else begins, leaveField() finishes it: in everything that adds, opens or replaces (addNodes, switchPage, openDoc,
//   undo, a dropped file, a dialog). A press anywhere outside the panel does the same with storeField().
// - A field that is left later all the same is handled as if its shapes were still selected. Every handler of the panel reads
//   `sel` and pg(), so without this the text would land on the shape, page or diagram that is there by then.
let propSel=null,propAt=null;
const FIELDS='#propBody,#ctxPop,#docTitle,#pagebar,#subTabs';   // the title and a page name typed on its tab, too
const panelFits=()=>!propSel||propAt.doc===doc&&propAt.page===pg().id&&propSel.size===sel.size&&[...propSel].every(id=>sel.has(id));
const TEXTY=/^(text|number|url|search|email|password|tel)$/,isTextField=e=>e.tagName==='TEXTAREA'||e.tagName==='INPUT'&&TEXTY.test(e.type);
const openField=()=>{const a=document.activeElement;return a&&isTextField(a)&&a.closest(FIELDS)?a:null;};
function leaveField(){const a=openField();if(a)a.blur();}
// The value counts, but the field keeps the focus.
function storeField(a=openField()){if(a&&a.value!==a.defaultValue)a.dispatchEvent(new Event('change',{bubbles:true}));}
// Before the diagram is replaced: a name that is being typed on the canvas belongs to it as well.
function finishText(){leaveField();if(ui.editing)commitEdit();}
// Run f with what the panel was drawn for. When that is gone there is nothing to do.
function forPanel(f){const at=propAt.doc===doc?doc.pages.findIndex(p=>p.id===propAt.page):-1;if(at<0)return;const s=sel,p=pg();sel=propSel;doc.active=at;
  try{f();}finally{sel=s;doc.active=Math.max(0,doc.pages.indexOf(p));if(doc.active!==at)renderPages();}}
for(const t of['input','change'])document.addEventListener(t,e=>{const el=e.target;if(!el.closest||!el.closest('#propBody,#ctxPop')||panelFits())return;e.stopImmediatePropagation();forPanel(()=>el.dispatchEvent(new Event(t,{bubbles:true})));},true);
// Outside the panel only the value is stored: the browser moves the focus itself, with a finger not before the end of the tap, because
// then the keyboard on the screen goes away and everything moves.
window.addEventListener('pointerdown',e=>{pressNo++;if(!e.button)pressed=e.target;const a=openField();if(a&&!a.closest(FIELDS).contains(e.target))storeField(a);},true);
window.addEventListener('drop',e=>{if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files'))finishText();},true);
// A click only counts when the button that was pressed is still there when it is let go. Text that is finished by the press can redraw
// that button (the tab of a page that was just renamed, a legend entry), so such parts are drawn when the press is over.
let pressed=null,pressNo=0;const waiting=new Map();
function afterPress(where,f){if(pressed&&pressed.isConnected&&pressed.closest&&pressed.closest(where))waiting.set(where,f);else f();}
function pressOver(){pressed=null;const L=[...waiting.values()];waiting.clear();L.forEach(f=>f());}
window.addEventListener('mousedown',e=>{if(!e.button)pressed=e.target;},true);for(const t of['click','contextmenu','keydown'])window.addEventListener(t,pressOver,true);
// On a busy machine the timer of one press may come in the middle of the next one: that one goes on.
for(const t of['pointerup','pointercancel'])window.addEventListener(t,()=>{const n=pressNo;setTimeout(()=>{if(n===pressNo)pressOver();},0);},true);
function renderProps(){
  const other=!propSel||propSel.size!==sel.size||[...sel].some(id=>!propSel.has(id));if(!panelFits())leaveField();propSel=new Set(sel);propAt={doc,page:pg().id};
  const body=$('#propBody'),tabs=$('#propTabs');const ns=selNodes(),es=selEdges();let mode=ns.length?'node':es.length?'edge':'page';
  const T={node:[['style','Style'],['data','Data'],['arrange','Arrange']],edge:[['style','Style'],['data','Data']],page:[['page','Page'],['layers','Layers'],['tags','Tags']]}[mode];
  if(mode==='node'&&other&&!tabChosen.node)tabNow.node=ns.length===1&&hasFacts(ns[0])?'data':'style';
  if(!T.some(t=>t[0]===propTab[mode]))tabNow[mode]=T[0][0];
  // The same tabs stay in place: whoever pressed one by keyboard keeps the focus on it.
  if([...tabs.children].map(b=>b.dataset.tab).join()!==T.map(t=>t[0]).join())tabs.innerHTML=T.map(([id,l])=>`<button class="tab" role="tab" data-tab="${id}">${l}</button>`).join('');
  for(const b of tabs.children)b.setAttribute('aria-selected',String(propTab[mode]===b.dataset.tab));
  $('#propTitle').textContent=mode==='page'?'Page':mode==='edge'?(es.length>1?`${es.length} connectors`:'Connector'):(ns.length>1?`${ns.length} shapes${es.length?` + ${es.length} connector${es.length>1?'s':''}`:''}`:kindName(ns[0]));
  let h='';const t=propTab[mode];
  // Shapes: tab Style (per kind: shape, icon, container, rack device, isometric block, image,
  // or a mixed set), tab Data (asset fields, risk, notes, custom fields), tab Arrange.
  // One slider for everything selected. Shape kinds without it (zones, devices) get it with the lines.
  const all=[...ns,...es],fade=()=>`<div class="row"><span class="lbl">Opacity</span>${rng(ns.length&&es.length?'a':ns.length?'n':'e','style.opacity',all,.1,1,.05,1)}</div>`;
  const lineLook=()=>`<div class="row"><span class="lbl">Routing</span>${seg('e','route',es,[['straight','Straight'],['ortho','Elbow'],['curved','Curved']])}</div><div class="row"><span class="lbl">Colour</span>${sw('e','style.stroke',es,PAL.slice(1))}</div>
        <div class="row"><span class="lbl">Width</span>${rng('e','style.sw',es,.5,8,.25,1.75)}</div><div class="row"><span class="lbl">Style</span>${seg('e','style.dash',es,DASH)}</div>
        <div class="row2"><div class="fld"><span>Start</span>${sel_('e','style.start',es,ARROWS)}</div><div class="fld"><span>End</span>${sel_('e','style.end',es,ARROWS)}</div></div>
        ${chk('e','style.flow',es,'Animate direction of flow')}${chk('e','style.halo',es,'Highlight halo')}`;
  if(mode==='node'){const kinds=new Set(ns.map(n=>n.kind));const k=kinds.size===1?ns[0].kind:null;const one=ns.length===1?ns[0]:null;
    if(t==='style'){
      if(one)h+=`<div class="sec"><div class="fld"><span>Label</span><textarea rows="2" data-s="n" data-k="label" data-t="str">${esc(one.label)}</textarea></div></div>`;
      if(k==='shape'){h+=`<div class="sec"><h4>Fill & line</h4><div class="row"><span class="lbl">Fill</span>${sw('n','style.fill',ns,PAL,{none:true})}</div><div class="row"><span class="lbl">Line</span>${sw('n','style.stroke',ns,PAL,{none:true})}</div>
        <div class="row"><span class="lbl">Line width</span>${rng('n','style.sw',ns,0,8,.5)}</div><div class="row"><span class="lbl">Line style</span>${seg('n','style.dash',ns,DASH)}</div>
        ${fade()}<div class="row"><span class="lbl">Shape</span>${sel_('n','type',ns,SHAPES.map(s=>[s,s.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase())]))}</div>${chk('n','style.shadow',ns,'Drop shadow')}</div>
        <div class="sec"><h4>Text</h4><div class="row"><span class="lbl">Colour</span>${sw('n','style.text',ns)}</div><div class="row2"><div class="fld"><span>Size</span>${inp('n','style.fs',ns,'number','min="6" max="96"')}</div><div class="fld"><span>Weight</span>${seg('n','style.bold',ns,[[false,'Regular'],[true,'<b>Bold</b>']])}</div></div>
        <div class="row2"><div class="fld"><span>Horizontal</span>${seg('n','style.align',ns,[['left','<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h13"/></svg>','Left'],['center','<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M5 18h14"/></svg>','Centre'],['right','<svg viewBox="0 0 24 24"><path d="M4 6h16M10 12h10M7 18h13"/></svg>','Right']])}</div>
        <div class="fld"><span>Vertical</span>${seg('n','style.valign',ns,[['top','<svg viewBox="0 0 24 24"><path d="M5 4h14M12 8v12M8 12l4-4 4 4"/></svg>','Top'],['middle','<svg viewBox="0 0 24 24"><path d="M5 12h14M12 4v5M12 15v5"/></svg>','Middle'],['bottom','<svg viewBox="0 0 24 24"><path d="M5 20h14M12 4v12M8 12l4 4 4-4"/></svg>','Bottom']])}</div></div>${chk('n','style.italic',ns,'Italic')}</div>`;}
      else if(k==='icon'){h+=`<div class="sec"><h4>Icon</h4><div class="row"><span class="lbl">Glyph</span>${sel_('n','type',ns,GLYPH_NAMES.filter(g=>!['process','external'].includes(g)).sort())}</div><div class="row"><span class="lbl">Badge</span>${sel_('n','style.badge',ns,BADGE_NAMES)}</div>
        <div class="row"><span class="lbl">Colour</span>${sw('n','style.color',ns,CATPAL,{auto:false})}</div>${chk('n','style.tile',ns,'Show background tile')}<div class="row"><span class="lbl">Tile colour</span>${sw('n','style.fill',ns,CATPAL,{auto:false})}</div>
        ${fade()}</div><div class="sec"><h4>Label</h4><div class="row"><span class="lbl">Colour</span>${sw('n','style.text',ns)}</div><div class="row"><span class="lbl">Size</span>${inp('n','style.fs',ns,'number','min="6" max="72"')}</div></div>`;}
      else if(k==='container'){const rack=ns.every(n=>n.type==='rack');h+=`<div class="sec"><h4>Zone</h4><div class="row"><span class="lbl">Colour</span>${sw('n','style.color',ns,CATPAL,{auto:false})}</div><div class="row"><span class="lbl">Border</span>${seg('n','style.dash',ns,DASH)}</div>
        <div class="row"><span class="lbl">Tint</span>${rng('n','style.fillOp',ns,0,.3,.01)}</div>${rack?`<div class="row"><span class="lbl">Rack units</span>${inp('n','style.units',ns,'number','min="1" max="60"')}</div>`:`<div class="fld"><span>Tag</span>${inp('n','style.tag',ns,'text','class="mono" '+eg('VLAN 20 · 10.0.20.0/24'))}</div>`}
        ${chk('n','style.carry',ns,'Move contents with the zone')}</div><div class="sec"><h4>Label</h4><div class="row"><span class="lbl">Colour</span>${sw('n','style.text',ns)}</div><div class="row"><span class="lbl">Size</span>${inp('n','style.fs',ns,'number','min="6" max="72"')}</div></div>`;}
      else if(k==='rackdev'){h+=`<div class="sec"><h4>Device</h4><div class="row"><span class="lbl">Height</span>${seg('n','style.u',ns,[[1,'1U'],[2,'2U'],[3,'3U'],[4,'4U']])}</div><div class="row"><span class="lbl">Faceplate</span>${sw('n','style.fill',ns)}</div><div class="row"><span class="lbl">Outline</span>${sw('n','style.stroke',ns)}</div><div class="row"><span class="lbl">Text</span>${sw('n','style.text',ns)}</div></div>`;}
      else if(k==='iso'){h+=`<div class="sec"><h4>Isometric block</h4><div class="row"><span class="lbl">Colour</span>${sw('n','style.fill',ns,CATPAL.concat(['#94a3b8','#475569']),{auto:false})}</div><div class="row"><span class="lbl">Top glyph</span>${sel_('n','style.glyph',ns,[['','None'],...GLYPH_NAMES.sort()])}</div><div class="row"><span class="lbl">Block</span>${sel_('n','type',ns,['tile','cube','server','rack','firewall','switch','router','db','nas','desktop','cloud','user'])}</div><div class="row"><span class="lbl">Label colour</span>${sw('n','style.text',ns)}</div></div>`;}
      else if(k==='image'){h+=`<div class="sec"><h4>Image</h4>${fade()}<div class="row"><span class="lbl">Border</span>${sw('n','style.stroke',ns,PAL,{auto:false,none:true})}</div><div class="row"><span class="lbl">Border width</span>${rng('n','style.sw',ns,0,8,.5)}</div></div>`;}
      else{h+=`<div class="sec"><h4>${k?'Text & opacity':'Mixed selection'}</h4><div class="row"><span class="lbl">Text colour</span>${sw('n','style.text',ns)}</div><div class="row"><span class="lbl">Text size</span>${inp('n','style.fs',ns,'number','min="6" max="96"')}</div>${fade()}</div>`;}
      if(es.length)h+=`<div class="sec"><h4>${es.length>1?'Lines':'Line'}</h4>${lineLook()}${['container','rackdev','iso'].includes(k)?fade():''}</div>`;
    }
    // Details (host name, IP / CIDR, VLAN, OS, owner, criticality, link, notes), security (ATT&CK, STRIDE) and free-form
    // custom fields. They feed the reports, the network model and colour-by. What a zone is stands in its Subnet section
    // (l_net.js), so the address fields of a device only appear there when they hold something. The order of all sections of
    // this tab is set in zp_panel.js.
    if(t==='data'){const d=one&&one.data||{},addr=one&&(one.kind!=='container'||d.host||d.ip),net=addr&&isAsset(one)?netOf(one,pg()):null,zoneV=net&&net.vlanInherited?net.vlan:'';
      h+=`<div class="sec"><h4>Details</h4>${addr?`<div class="row2"><div class="fld"><span>Host name</span>${inp('n','data.host',ns,'text','class="mono" '+eg('fw01'))}</div><div class="fld"><span>IP / CIDR</span>${inp('n','data.ip',ns,'text','class="mono" aria-describedby="ipNote" '+eg('10.0.0.1'))}<p class="fldnote" id="ipNote" aria-live="polite">${esc(ipNote(one))}</p></div></div>`:''}
        ${addr||d.os?`<div class="row2">${addr?`<div class="fld"><span>VLAN</span>${inp('n','data.vlan',ns,'text','class="mono" '+(zoneV?`placeholder="${esc(zoneV)} (from zone)"`:eg('20')))}</div>`:''}<div class="fld"><span>OS / model</span>${inp('n','data.os',ns,'text',eg('Ubuntu 24.04'))}</div></div>`:''}
        ${ns.some(showsDetails)?`<label class="chk"><input type="checkbox" data-s="n" data-k="data.show" data-t="bool" ${detailsShown(ns)?'checked':''}>Show host name, IP and VLAN on the drawing</label>`:''}
        <div class="row2">${one?`<div class="fld"><span>Owner</span>${inp('n','data.owner',ns,'text',eg('Platform team'))}</div>`:''}<div class="fld"><span>Criticality</span>${sel_('n','data.crit',ns,[['','Not set'],['low','Low'],['medium','Medium'],['high','High'],['critical','Critical']])}</div></div>
        ${one?`<div class="fld"><span>Link</span>${inp('n','data.url',ns,'url',eg('https://…'))}</div>
        ${d.url&&/^https?:\/\//.test(d.url)?`<a class="btn" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">Open link</a>`:''}
        <div class="fld"><span>Notes</span><textarea rows="3" data-s="n" data-k="data.notes" data-t="str" ${eg('Certificate expires in May')}>${esc(d.notes||'')}</textarea></div>`:''}</div>`;
      h+=`<div class="sec"><h4>Security</h4><div class="fld"><span>ATT&CK techniques</span>${inp('n','data.attack',ns,'text','class="mono" '+eg('T1059.001, T1003.001'))}</div>
        <div class="fld"><span>STRIDE threats</span><div class="stride">${'STRIDE'.split('').map(c=>`<label title="${{S:'Spoofing',T:'Tampering',R:'Repudiation',I:'Information disclosure',D:'Denial of service',E:'Elevation of privilege'}[c]}"><input type="checkbox" data-s="n" data-k="data.stride.${c}" data-t="bool" ${common(ns,'data.stride.'+c)?'checked':''}><span>${c}</span></label>`).join('')}</div></div></div>`;
      if(one){const cf=Array.isArray(d.custom)?d.custom:[];h+=`<div class="sec"><h4>Custom fields</h4>${cf.map((kv,i)=>`<div class="kv"><input type="text" data-cf="${i}" data-cfk="0" value="${esc(kv[0])}" placeholder="Field"><input type="text" data-cf="${i}" data-cfk="1" value="${esc(kv[1])}" placeholder="Value"><button class="ibtn" data-cfdel="${i}" title="Remove field"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join('')}<button class="btn" data-act="cfadd">Add field</button></div>`;}
    }
    // Position, size and rotation for a single shape, then order, align, distribute and structure.
    if(t==='arrange'){
      if(one){const fix=one.locked?' readonly title="Locked: untick Lock position to change it"':'';h+=`<div class="sec"><h4>Position & size</h4><div class="row2 xywh"><div class="fld"><span>X</span>${inp('n','x',ns,'number',fix)}</div><div class="fld"><span>Y</span>${inp('n','y',ns,'number',fix)}</div><div class="fld"><span>W</span>${inp('n','w',ns,'number','min="8" max="20000"'+fix)}</div><div class="fld"><span>H</span>${inp('n','h',ns,'number','min="8" max="20000"'+fix)}</div></div><div class="row"><span class="lbl">Rotation</span>${inp('n','rot',ns,'number','min="0" max="359"'+fix)}</div></div>`;}
      h+=`<div class="sec"><h4>Order</h4><div class="row4"><button class="btn" data-act="front" title="Bring to front">Front</button><button class="btn" data-act="fwd" title="Bring forward">Up</button><button class="btn" data-act="bwd" title="Send backward">Down</button><button class="btn" data-act="back" title="Send to back">Back</button></div></div>`;
      if(ns.length>1)h+=`<div class="sec"><h4>Align & distribute</h4><div class="row3"><button class="btn" data-act="al-left">Left</button><button class="btn" data-act="al-center">Centre</button><button class="btn" data-act="al-right">Right</button><button class="btn" data-act="al-top">Top</button><button class="btn" data-act="al-middle">Middle</button><button class="btn" data-act="al-bottom">Bottom</button></div>
        <div class="row3"><button class="btn" data-act="dist-h">Space H</button><button class="btn" data-act="dist-v">Space V</button><button class="btn" data-act="match">Same size</button></div></div>`;
      h+=`<div class="sec"><h4>Structure</h4><div class="row2"><button class="btn" data-act="group"${ns.length<2?' disabled':''}>Group</button><button class="btn" data-act="ungroup"${ns.some(n=>n.group)?'':' disabled'}>Ungroup</button></div>${chk('n','locked',ns,'Lock position')}
        <div class="row"><span class="lbl">Layer</span>${sel_('n','layer',ns,pg().layers.map(l=>[l.id,l.name]))}</div><div class="row2"><button class="btn" data-act="dup">Duplicate</button><button class="btn danger" data-act="del">Delete</button></div></div>`;
    }}
  // Connectors: tab Style (label, presets, line, ends, routing), tab Data (protocol / port, notes, ATT&CK technique). What the
  // cable connects and its VLANs are added by n_iface.js, speed and medium by hl_model.js.
  else if(mode==='edge'){const one=es.length===1?es[0]:null;
    if(t==='style'){if(one)h+=`<div class="sec"><div class="fld"><span>Label</span><textarea rows="2" data-s="e" data-k="label" data-t="str">${esc(one.label)}</textarea></div></div>`;
      h+=`<div class="sec"><h4>Presets</h4><div class="presets">${EDGE_PRESETS.map(([n,s],i)=>`<button class="chip" data-preset="${i}"><i style="color:${s.stroke==='auto'?'var(--d-edge)':s.stroke};border-top-width:${Math.min(s.sw,3)}px;border-top-style:${s.dash?'dashed':'solid'}"></i>${n}</button>`).join('')}</div></div>
      <div class="sec"><h4>Line</h4>${lineLook()}${fade()}</div>
      <div class="sec"><h4>Label</h4><div class="row"><span class="lbl">Size</span>${inp('e','style.fs',es,'number','min="6" max="48"')}</div><div class="row"><span class="lbl">Colour</span>${sw('e','style.text',es)}</div><div class="row"><span class="lbl">Position</span>${rng('e','labelPos',es,.05,.95,.05,.5)}</div></div>
      <div class="sec"><div class="row2"><button class="btn" data-act="reverse">Reverse</button><button class="btn" data-act="clearpts">Clear bends</button></div><div class="row2"><button class="btn" data-act="dup">Duplicate</button><button class="btn danger" data-act="del">Delete</button></div></div>`;}
    if(t==='data')h+=`<div class="sec"><h4>Details</h4><div class="fld"><span>Protocol / port</span>${inp('e','data.proto',es,'text','class="mono" '+eg('HTTPS · TCP/443'))}</div>${one?`<div class="fld"><span>Notes</span><textarea rows="3" data-s="e" data-k="data.notes" data-t="str" ${eg('Allowed by rule 12, encrypted')}>${esc(one.data?.notes||'')}</textarea></div>`:''}</div>
      <div class="sec"><h4>Security</h4><div class="fld"><span>ATT&CK technique</span>${inp('e','data.attack',es,'text','class="mono" '+eg('T1021.002'))}</div></div>`;}
  else{
  // Page: tab Page (name; grid, grid size and background; routing and arrow end for new
  // connectors; shortcuts to templates, inventory, auto layout and export), tab Layers, and tab Tags
  // (its content comes from q_tags.js).
  const p=pg(),P=[p];
    if(t==='page'){const st=p.settings;h+=`<div class="sec"><div class="fld"><span>Page name</span>${inp('p','name',P)}</div></div>
      <div class="sec"><h4>Canvas</h4><div class="row"><span class="lbl">Grid</span>${seg('p','settings.grid',P,[['square','Lines'],['dots','Dots'],['iso','Iso'],['none','Off']])}</div><div class="row"><span class="lbl">Grid size</span>${inp('p','settings.gridSize',P,'number','min="5" max="100"')}</div>
        ${chk('p','settings.snap',P,'Snap to grid')}${chk('p','settings.guides',P,'Smart alignment guides')}<div class="row"><span class="lbl">Background</span>${sw('p','settings.bg',P,['#ffffff','#f8fafc','#eef2f7','#0f141b','#111827','#fffbeb'])}</div></div>
      <div class="sec"><h4>New connectors</h4><div class="row"><span class="lbl">Routing</span>${seg('p','settings.route',P,[['straight','Straight'],['ortho','Elbow'],['curved','Curved']])}</div><div class="row"><span class="lbl">End</span>${sel_('p','settings.arrow',P,[['auto','automatic'],...ARROWS])}</div>${p.settings.arrow==='auto'?'<p class="muted" style="margin:0">Automatic: an arrow, but no tips between devices unless most lines between devices on this page have them.</p>':''}</div>
      <div class="sec"><h4>This page</h4><p class="muted mono" style="margin:0">${p.nodes.length} shapes · ${p.edges.length} connectors · ${p.nodes.filter(n=>n.data?.ip).length} with IPs</p>
        <div class="row2"><button class="btn" data-act="tpl">Templates</button><button class="btn" data-act="inv">Inventory</button><button class="btn" data-act="layout">Auto layout</button><button class="btn" data-act="export">Export</button></div></div>
      <div class="sec"><p class="muted" style="margin:0">Select a shape or connector to style it, record host names and IPs, or mark STRIDE threats and ATT&CK techniques.</p></div>`;}
    // Layers are listed top first; a row's buttons toggle visibility and lock or delete the layer. New shapes go on the active
    // layer: its round button is set, the arrow keys go from one to the next, and a click on the row does the same.
    if(t==='layers'){h+=`<div class="sec"><h4>Layers</h4><div role="group" aria-label="Layers, top first" style="display:grid;gap:4px">${[...p.layers].reverse().map(l=>`<div class="layer${l.id===p.activeLayer?' active':''}" data-layer="${l.id}">
        <input type="radio" name="layerOn" data-la="${l.id}"${l.id===p.activeLayer?' checked':''} title="New shapes go on this layer" aria-label="New shapes go on “${esc(l.name)}”"><button class="ibtn" data-lv="${l.id}" title="${l.visible===false?'Show':'Hide'} layer" aria-pressed="${l.visible!==false}"><svg viewBox="0 0 24 24">${l.visible===false?'<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a15 15 0 0 1-3 3.5M6.6 6.6A15 15 0 0 0 3 12s4 6 9 6a9 9 0 0 0 4.4-1.1"/>':'<path d="M3 12s4-6 9-6 9 6 9 6-4 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>'}</svg></button>
        <input type="text" data-ln="${l.id}" value="${esc(l.name)}" aria-label="Layer name"><button class="ibtn" data-ll="${l.id}" title="${l.locked?'Unlock':'Lock'} layer" aria-pressed="${!!l.locked}"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="${l.locked?'M8 11V8a4 4 0 0 1 8 0v3':'M8 11V8a4 4 0 0 1 7.5-2'}"/></svg></button>
        <button class="ibtn" data-ld="${l.id}" title="Delete layer"${p.layers.length<2?' disabled':''}><svg viewBox="0 0 24 24"><path d="M5 7h14M10 11v6M14 11v6M7 7l1 13h8l1-13"/></svg></button></div>`).join('')}</div>
      <button class="btn" data-act="addlayer">Add layer</button><p class="muted" style="margin:0">New shapes go on the highlighted layer. Tap another row to change that. Hidden and locked layers can’t be selected on the canvas.</p></div>`;}}
  body.innerHTML=h;
}
// Human-readable kind for the inspector title.
function kindName(n){if(!n)return'';if(n.kind==='icon'){const it=iconItem(n.type,n.style?.badge);return it?it.name:'Icon';}if(n.kind==='container')return n.type==='rack'?'Rack':'Zone';if(n.kind==='rackdev')return'Rack device';if(n.kind==='iso')return'Isometric block';if(n.kind==='image')return'Image';return n.type==='text'?'Text':n.type==='note'?'Sticky note':'Shape';}
$('#propTabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(!b)return;const mode=selNodes().length?'node':selEdges().length?'edge':'page';propTab[mode]=b.dataset.tab;renderProps();});
function targets(scope){return scope==='n'?selNodes():scope==='e'?selEdges():scope==='a'?[...selNodes(),...selEdges()]:[pg()];}
// Convert a control's raw value: numbers are clamped to the input's min / max and rotation is
// normalised to 0–359; an unparsable number returns null and is ignored.
function parseVal(el,raw){const t=el.dataset.t;if(t==='num'){let v=parseFloat(raw);if(isNaN(v))return null;if(el.dataset.k==='rot')return((Math.round(v)%360)+360)%360;
  if(el.min!==''&&isFinite(+el.min))v=Math.max(+el.min,v);if(el.max!==''&&isFinite(+el.max))v=Math.min(+el.max,v);return v;}if(t==='bool')return!!raw;return raw;}
// Set one field on every editable target and redraw. It does not commit: 'input' events preview
// live and the 'change' event commits one undo step. Side effects kept here so every caller gets
// them: an icon glyph must exist; an icon whose fill followed its colour keeps following it;
// changing a rack's height in U resizes the rack (36 px of frame plus 20 px per U, times the rack
// scale) and a device's U resizes the device; width and height never go below 8.
// What is locked keeps its place, size and angle here, too. A new X or Y takes the contents of a zone along; what belongs to it
// is looked up once per edit, or a zone would pick up whatever it passes while a number is typed.
let _along=null;
function placeTyped(objs,key,val){if(!_along||_along.at!==hist.cur||_along.sel!==[...sel].join()){const own=new Map();for(const o of objs.slice().sort((a,b)=>b.w*b.h-a.w*a.h))for(const id of movingIds([o]))if(id===o.id||!sel.has(id))own.set(id,o.id);_along={at:hist.cur,sel:[...sel].join(),own};}
  const d=new Map(objs.map(o=>[o.id,val-o[key]])),by=new Map();for(const[id,of]of _along.own)if(nodeById(id)&&d.has(of))by.set(id,key==='x'?[d.get(of),0]:[0,d.get(of)]);shiftNodes(by);}
// Whoever types the first host name or address into a shape wants to see it on the drawing. Once somebody has decided about that
// (data.show is on or off) it stays as it is. Emptied again before the field is left, nothing has happened.
const shownFirst=new Set(),detailsShown=ns=>{const L=ns.filter(showsDetails);return L.length>0&&L.every(detailsOn);};
function setDetails(o,on){o.data=o.data||{};o.data.show=on;if(o.kind==='shape'){o.style=o.style||{};if(on)o.style.details=true;else delete o.style.details;}}
function showFirst(objs,change){const none=o=>!String(o.data?.host||'').trim()&&!String(o.data?.ip||'').trim(),fresh=objs.filter(o=>showsDetails(o)&&o.data?.show!==false&&!detailsOn(o)&&none(o));change();
  for(const o of objs){if(shownFirst.has(o.id)&&none(o)){delete o.data.show;if(o.kind==='shape')delete o.style.details;shownFirst.delete(o.id);}}for(const o of fresh)if(!none(o)){setDetails(o,true);shownFirst.add(o.id);}}
function applyProp(scope,key,val){const fixed=scope==='n'&&['x','y','w','h','rot'].includes(key),objs=targets(scope).filter(o=>scope==='p'||editable(o)&&!(fixed&&o.locked));
  if(scope!=='p'&&!objs.length&&onLocked()){sayLocked();return;}
  if(scope==='n'&&(key==='x'||key==='y')&&val!==null){placeTyped(objs,key,val);requestRender();return;}
  if(scope==='n'&&key==='data.show'){objs.forEach(o=>setDetails(o,!!val));requestRender();return;}
  if(scope==='n'&&(key==='data.host'||key==='data.ip')&&val!==null){showFirst(objs,()=>objs.forEach(o=>setPath(o,key,val)));requestRender();return;}
  for(const o of objs){if(val===null)continue;
    if(key==='type'&&o.kind==='icon'&&!G[val])continue;
    if(key==='style.color'&&o.kind==='icon'&&o.style.fill===o.style.color)o.style.fill=val;
    setPath(o,key,val);
    if(o.kind==='container'&&o.type==='rack'&&key==='style.units'){o.style.units=clamp(Math.round(val),1,60);o.h=(36+o.style.units*20)*(+o.style.rk||1);}
    if(o.kind==='rackdev'&&key==='style.u'){const r_=typeof rackOf==='function'&&rackOf(o);o.h=val*20*(r_?+r_.style.rk||1:1);}
    if(key==='w'||key==='h')o[key]=Math.max(8,val);}
  requestRender();}
// Live preview while typing or dragging a slider. Custom data fields and layer names are
// edited in place and committed on 'change'.
$('#propBody').addEventListener('input',e=>{const el=e.target;if(el.dataset.cf!=null){const n=selNodes()[0];if(n){n.data.custom[+el.dataset.cf][+el.dataset.cfk]=el.value;}return;}
  if(el.dataset.ln){const l=pg().layers.find(x=>x.id===el.dataset.ln);if(l)l.name=el.value;return;}
  if(!el.dataset.k||el.type==='checkbox'||el.tagName==='SELECT')return;applyProp(el.dataset.s,el.dataset.k,el.type==='color'?el.value:parseVal(el,el.value));});
// Commit the field. A clamped number is written back into the input, picked colours join the
// recent-colour list, and selects or colour pickers re-render the inspector because other
// controls can depend on them.
$('#propBody').addEventListener('change',e=>{const el=e.target;if(el.dataset.cf!=null||el.dataset.ln){commit();return;}if(!el.dataset.k)return;
  const v=el.type==='checkbox'?el.checked:el.type==='color'?el.value:parseVal(el,el.value);if(el.dataset.t==='num'&&v!==null&&String(v)!==el.value.trim())el.value=String(v);applyProp(el.dataset.s,el.dataset.k,v);shownFirst.clear();if(el.type==='color')pushColor(v);commit();
  if(el.type==='checkbox'||el.tagName==='SELECT'||el.type==='color'||el.dataset.k==='name'){if(el.dataset.k==='name')renderPages();if(el.tagName==='SELECT'||el.type==='color')renderProps();}});
// Buttons: segmented values (JSON-parsed so numbers stay numbers), connector presets, custom
// field removal, layer visibility / lock / delete (a deleted layer's shapes move to another
// layer), and the data-act actions listed in acts.
$('#propBody').addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.k&&b.dataset.v!=null){let v=b.dataset.v;if(b.closest('.seg')){try{v=JSON.parse(v);}catch(_){}}applyProp(b.dataset.s,b.dataset.k,v);commit();renderProps();return;}
  if(b.dataset.preset!=null){const pr=EDGE_PRESETS[+b.dataset.preset][1];selEdges().filter(o=>editable(o)).forEach(ed=>Object.assign(ed.style,clone(pr)));commit();requestRender();renderProps();return;}
  if(b.dataset.cfdel!=null){const n=selNodes()[0];n.data.custom.splice(+b.dataset.cfdel,1);commit();renderProps();return;}
  if(b.dataset.lv){const l=pg().layers.find(x=>x.id===b.dataset.lv);l.visible=l.visible===false;if(l.visible===false)cleanHidden();commit();requestRender();renderProps();return;}
  if(b.dataset.ll){const l=pg().layers.find(x=>x.id===b.dataset.ll);l.locked=!l.locked;if(l.locked)cleanHidden();commit();requestRender();renderProps();return;}
  if(b.dataset.ld){const p=pg();if(p.layers.length<2)return;const id=b.dataset.ld;const base=p.layers.find(l=>l.id!==id);[...p.nodes,...p.edges].forEach(o=>{if(o.layer===id)o.layer=base.id;});p.layers=p.layers.filter(l=>l.id!==id);if(p.activeLayer===id)p.activeLayer=base.id;commit();requestRender();renderProps();toast('Layer deleted. Its shapes moved to '+base.name+'.');return;}
  const a=b.dataset.act;if(!a)return;
  const acts={front:()=>zOrder('front'),fwd:()=>zOrder('fwd'),bwd:()=>zOrder('bwd'),back:()=>zOrder('back'),group:groupSel,ungroup:ungroupSel,dup:()=>duplicate(),del:deleteSel,match:matchSize,'dist-h':()=>distribute('h'),'dist-v':()=>distribute('v'),
    reverse:()=>reverseLines(selEdges().filter(o=>editable(o))),clearpts:()=>{selEdges().filter(o=>editable(o)).forEach(ed=>{ed.pts=[];delete ed.auto;});commit();requestRender();},
    cfadd:()=>{const n=selNodes()[0];n.data.custom=n.data.custom||[];n.data.custom.push(['','']);commit();renderProps();},
    addlayer:()=>{const p=pg();const l={id:'L'+uid(),name:'Layer '+(p.layers.length+1),visible:true,locked:false};p.layers.push(l);p.activeLayer=l.id;commit();renderProps();},
    tpl:openTemplates,inv:()=>openReports('inv'),layout:()=>autoLayout('layered','LR'),export:openExport};
  if(a.startsWith('al-'))align(a.slice(3));else acts[a]&&acts[a]();if(['group','ungroup','front','back','fwd','bwd'].includes(a))renderProps();
});
function setActiveLayer(id){if(pg().activeLayer===id)return;pg().activeLayer=id;commit();}
$('#propBody').addEventListener('click',e=>{const row=e.target.closest('.layer');if(row&&!e.target.closest('button,input'))setActiveLayer(row.dataset.layer);});
$('#propBody').addEventListener('change',e=>{if(e.target.dataset.la)setActiveLayer(e.target.dataset.la);});
// Is everything that is selected on a locked or hidden layer? Such shapes are not picked on the canvas, but the search and the Tab key
// come to them. Nothing about them can be changed (lockPanel in zp_panel.js), and whoever tries another way is told why.
function onLocked(){let any=false;for(const id of sel){const o=nodeById(id)||edgeById(id);if(!o)continue;if(editable(o))return false;any=true;}return any;}
function sayLocked(o=selNodes()[0]||selEdges()[0]){const l=layerOf(o);toast(`Not changed: the layer “${l.name}” is ${l.visible===false?'hidden':'locked'}. The inspector has a button for that.`,4000);}
// Drop objects that became hidden or locked from the selection.
function cleanHidden(){for(const id of [...sel]){const o=nodeById(id)||edgeById(id);if(o&&!editable(o))sel.delete(id);}selChanged();}

/* ---------- pages ---------- */
// Page tabs and the document title.
function renderPages(){$('#pageTabs').innerHTML=doc.pages.map((p,i)=>`<button class="ptab${i===doc.active?' active':''}"${i===doc.active?' aria-current="page"':''} data-pg="${i}">${esc(p.name)}</button>`).join('');$('#docTitle').value=doc.title||'Untitled diagram';}
// Finish any label edit, then show page i with an empty selection.
function switchPage(i){finishText();doc.active=i;sel.clear();renderPages();selChanged();render();}
// Ignore the click that ends a tab drag (tab reordering is added by j_more.js).
$('#pageTabs').addEventListener('click',e=>{const b=e.target.closest('[data-pg]');if(!b||performance.now()-tabDragEnd<250)return;const i=+b.dataset.pg;if(i!==doc.active)switchPage(i);});
$('#pageTabs').addEventListener('dblclick',e=>{const b=e.target.closest('[data-pg]');if(b)renamePage(+b.dataset.pg);});
$('#pageTabs').addEventListener('contextmenu',e=>{const b=e.target.closest('[data-pg]');if(!b)return;e.preventDefault();pageMenu(+b.dataset.pg,e.clientX,e.clientY);});
// Touch: long-press a page tab (520 ms) for the page menu.
(function(){let t=0;$('#pageTabs').addEventListener('pointerdown',e=>{const b=e.target.closest('[data-pg]');if(!b||e.pointerType==='mouse')return;t=setTimeout(()=>{lastLongPress=performance.now();pageMenu(+b.dataset.pg,e.clientX,e.clientY-60);},520);});$('#pageTabs').addEventListener('pointerup',()=>clearTimeout(t));$('#pageTabs').addEventListener('pointercancel',()=>clearTimeout(t));})();
// Page menu: rename, duplicate, move left / right, delete (asks first; needs two pages).
function pageMenu(i,x,y){showMenu([{l:'Rename',a:()=>renamePage(i)},{l:'Duplicate',a:()=>{const c=freshIds(clone(doc.pages[i]));c.id=uid();c.name+=' copy';doc.pages.splice(i+1,0,c);commit();switchPage(i+1);}},
  {l:'Move left',a:()=>{if(i<1)return;[doc.pages[i-1],doc.pages[i]]=[doc.pages[i],doc.pages[i-1]];doc.active=i-1;commit();renderPages();},dis:()=>i<1},{l:'Move right',a:()=>{if(i>=doc.pages.length-1)return;[doc.pages[i+1],doc.pages[i]]=[doc.pages[i],doc.pages[i+1]];doc.active=i+1;commit();renderPages();},dis:()=>i>=doc.pages.length-1},'-',
  {l:'Delete page',a:()=>confirmBox(`Delete “${doc.pages[i].name}”?`,'Its shapes and connectors go with it. You can undo this.','Delete page',()=>{doc.pages.splice(i,1);doc.active=clamp(doc.active>=i?doc.active-1:doc.active,0,doc.pages.length-1);commit();switchPage(doc.active);}),dis:()=>doc.pages.length<2}],x,y-10);}
// Rename in place: the tab becomes an input; Enter or leaving the field saves, Escape cancels.
function renamePage(i){const b=$(`[data-pg="${i}"]`);if(!b)return;const input=document.createElement('input');input.type='text';input.value=doc.pages[i].name;input.style.cssText='width:140px;height:28px';b.replaceWith(input);input.focus();input.select();
  let fin=false;const done=ok=>{if(fin)return;fin=true;if(ok&&input.value.trim()){doc.pages[i].name=input.value.trim();commit();}renderPages();renderProps();};input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')done(true);if(e.key==='Escape')done(false);};input.onblur=()=>done(true);}
$('#btnAddPage').onclick=()=>{if(leaveDemo()){commit();refreshAll();toast('Your own diagram. The examples stay under File › Open the examples.',5000);toCanvas();return;}const p=newPage(uniquePageName('Page '+(doc.pages.length+1)));doc.pages.push(p);commit();switchPage(doc.pages.length-1);toast(`“${p.name}” added`);toCanvas();};   // or Space and Enter would add more pages
$('#docTitle').addEventListener('change',e=>{doc.title=e.target.value.trim()||'Untitled diagram';commit();});
$('#docTitle').addEventListener('keydown',e=>{if(e.key==='Enter')e.target.blur();});

/* ---------- status, zoom, toolbar buttons ---------- */
// Status bar: the selection count, or the page's shape and link totals when nothing is
// selected; also enables the Delete button.
function updateStatus(){const n=selNodes().length,e=selEdges().length;$('#stSel').textContent=n+e?`${n?n+' shape'+(n>1?'s':''):''}${n&&e?' · ':''}${e?e+' connector'+(e>1?'s':''):''} selected`:`${pg().nodes.length} shapes · ${pg().edges.length} links`;$('#btnDel').disabled=!sel.size;}
// Zoom buttons step by 1.2×; the percentage resets to 100 %.
$('#zIn').onclick=()=>setZoom(pg().view.z*1.2);$('#zOut').onclick=()=>setZoom(pg().view.z/1.2);$('#zFit').onclick=()=>fit();$('#zoomPct').onclick=()=>setZoom(1);
$('#btnUndo').onclick=undo;$('#btnRedo').onclick=redo;$('#btnDel').onclick=()=>deleteSel();
// Theme preference: system (follows prefers-color-scheme), light or dark, stored in
// patchbay.theme and applied as data-theme on <html>.
let theme=LS.get('patchbay.theme')||'system';
function setTheme(t){theme=t;LS.set('patchbay.theme',t);if(t==='system')document.documentElement.removeAttribute('data-theme');else document.documentElement.setAttribute('data-theme',t);$('#btnTheme').title='Theme: '+t;for(const k in tileCache)delete tileCache[k];requestRender();}
$('#btnTheme').onclick=()=>setTheme(theme==='system'?'light':theme==='light'?'dark':'system');
let tc_=0;
// Brief status message, one at a time; role=status so screen readers announce it.
// Above the tool bar, where it would lie on it.
function toast(msg,ms=2200){$$('.toast').forEach(t=>t.remove());const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=msg;document.body.appendChild(t);
  const T=$('#tools'),b=T&&T.getBoundingClientRect(),q=t.getBoundingClientRect();if(b&&b.height&&q.bottom>b.top-6&&q.top<b.bottom&&q.right>b.left&&q.left<b.right)t.style.bottom=Math.round(innerHeight-b.top+8)+'px';clearTimeout(tc_);tc_=setTimeout(()=>t.remove(),ms);}

/* find */
// Find: a node matches when its label, host, IP, VLAN, OS, owner, notes, ATT&CK ids or type
// contains the query (case-insensitive). Find next cycles through the matches and centres each.
let findIdx=-1;
function findMatches(q){q=q.trim().toLowerCase();if(!q)return[];return pg().nodes.filter(n=>[n.label,n.data?.host,n.data?.ip,n.data?.vlan,n.data?.os,n.data?.owner,n.data?.notes,n.data?.attack,n.type].some(v=>v&&String(v).toLowerCase().includes(q)));}
function findNext(q){const m=findMatches(q);if(!m.length){toast('No matches on this page');return;}findIdx=(findIdx+1)%m.length;selectOnly([m[findIdx].id]);centerOn(m[findIdx]);toast(`Match ${findIdx+1} of ${m.length}`);}
// Toolbar find box: Enter finds the next match; typing restarts from the first.
$('#find').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter')findNext(e.target.value,e.shiftKey);if(e.key==='Escape')e.target.blur();});$('#find').addEventListener('input',()=>findIdx=-1);
function openFind(){const d=openDialog('Find in diagram',`<input id="findD" type="text" placeholder="Hostname, IP, label, ATT&CK ID" aria-label="Find"><p class="muted" style="margin:0">Searches labels, hostnames, IPs, VLANs, owners, notes and technique IDs on this page.</p>`,`<button class="btn" data-x>Close</button><button class="btn primary" id="findGo">Find next</button>`,'sm');
  const i=$('#findD');i.focus();const go=()=>findNext(i.value);$('#findGo').onclick=go;i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')go();if(e.key==='Escape')closeDialog();};}

/* dialogs */
// Modal dialog (one at a time). Clicking the backdrop or any [data-x] element closes it.
// Returns the scrim element so callers can query their own controls.
function openDialog(title,body,foot,size=''){leaveField();closeDialog();closeFloating();const s=document.createElement('div');s.className='scrim';s.innerHTML=`<div class="dlg ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header role="none"><h3>${esc(title)}</h3><button class="ibtn" data-x title="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="body">${body}</div>${foot?`<footer role="none">${foot}</footer>`:''}</div>`;
  document.body.appendChild(s);s.addEventListener('click',e=>{if(e.target===s||e.target.closest('[data-x]'))closeDialog();});return s;}
function closeDialog(){$$('.scrim').forEach(s=>s.remove());}
// For questions nobody asked for (another tab or another person changed the diagram): run f once no dialog is
// open and nothing is being typed or dragged, because opening a dialog replaces the open one and takes the keys.
let lastInput_=0;for(const t of['keydown','pointerdown','pointermove'])window.addEventListener(t,e=>{if(t!=='pointermove'||e.buttons)lastInput_=Date.now();},{capture:true,passive:true});
function whenFree(f){if(document.querySelector('.scrim')||ui.editing||Date.now()-lastInput_<700)setTimeout(()=>whenFree(f),250);else f();}
function confirmBox(title,msg,okLabel,fn){openDialog(title,`<p style="margin:0;line-height:1.5">${esc(msg)}</p>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="cfOk">${esc(okLabel)}</button>`,'sm');$('#cfOk').onclick=()=>{closeDialog();fn();};$('#cfOk').focus();}
function newDiagram(){confirmBox('Start a new diagram?','The current diagram is replaced in this browser. Export it first if you want a copy. You can undo this.','Start new',()=>{const d=newDoc();openDoc(d,true);});}
// Open a diagram object. It must carry app 'patchbay' and at least one page; missing fields are
// filled with defaults so files from older versions open. Opening is an ordinary commit, so undo
// returns to the previous diagram (keepHist is accepted for callers but not used here).
function openDoc(d,keepHist){if(!d||d.app!=='patchbay'||!Array.isArray(d.pages)||!d.pages.length){toast('That file isn’t a VisionChart diagram');return false;}
  d.pages.forEach(p=>{p.view=p.view||{x:80,y:60,z:1};p.layers=p.layers?.length?p.layers:[{id:'L1',name:'Base',visible:true,locked:false}];p.activeLayer=p.activeLayer||p.layers[0].id;p.settings=Object.assign(newPage('').settings,p.settings||{});p.nodes=p.nodes||[];p.edges=p.edges||[];
    p.nodes.forEach(n=>{n.style=Object.assign(defaultStyle(n.kind),n.style||{});n.data=n.data||{};n.layer=n.layer||p.layers[0].id;n.rot=n.rot||0;});p.edges.forEach(e=>{e.pts=e.pts||[];e.style=Object.assign({stroke:'auto',sw:1.75,dash:'',start:'none',end:'arrow',flow:false,fs:11,text:'auto'},e.style||{});e.data=e.data||{};e.layer=e.layer||p.layers[0].id;});});
  d.active=clamp(d.active||0,0,d.pages.length-1);
  // Shown first and stored after that: commit() starts the autosave, and a document that cannot be shown must not
  // replace the one that can. Returns false when nothing was opened.
  finishText();const before=doc;doc=d;sel.clear();try{refreshAll();}catch(err){console.warn(err);doc=before;refreshAll();toast('That diagram cannot be shown, so it was not opened. Yours is unchanged.',7000);return false;}
  // The view is set first in the next frame, so that this frame draws it, and not one more after it.
  requestAnimationFrame(()=>fit());commit();requestRender();return true;}
function refreshAll(){renderPages();render();renderProps();updateUndo();}
// File > Open: read a .json chosen by the user.
$('#fileJson').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const fr=new FileReader();fr.onload=()=>{try{replaceDoc(JSON.parse(fr.result),'Opened '+f.name);}catch(_){toast('Couldn’t read that file. Choose a .json exported from VisionChart.');}};fr.readAsText(f);});
$('#fileImg').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';readImage(f);});

// Shortcuts and gestures reference.
function openHelp(){const K=[['Select / move','V'],['Box select','M'],['Pan','H or Space-drag'],['Connector','C'],['Text','T'],['Sticky note','N'],['Rectangle / ellipse / zone','R / O / Z'],['Edit label','Enter or double-click'],['Undo / redo','Ctrl+Z / Ctrl+Shift+Z'],['Copy / cut / paste','Ctrl+C / X / V'],['Duplicate','Ctrl+D, Ctrl-drag or Alt-drag'],['Delete','Delete'],['Nudge','Arrows (Shift = grid step)'],['Group / ungroup','Ctrl+G / Ctrl+Shift+G'],['Lock','Ctrl+L'],['Front / back','Ctrl+] / Ctrl+['],['Zoom','Ctrl+wheel, + / −'],['Fit diagram / selection','Shift+1 / Shift+2'],['Toggle grid','G'],['Find','Ctrl+F'],['Export','Ctrl+E'],['Constrain move / free rotate','Shift while dragging']];
  const Tg=[['Pinch','Zoom'],['One-finger drag','Move the view'],['Tap a shape, then drag it','Move the shape'],['Connector tool: tap two shapes','Connect them'],['Tap library shape','Add at centre'],['Hold and drag library shape','Drop where you want'],['Long-press','Context menu'],['Double-tap','Edit label, or quick-insert on empty canvas'],['Drag blue arrow','Connect to another shape'],['Tap blue arrow','Clone shape in that direction, connected']];
  openDialog('Shortcuts & gestures',`<div><h4 style="margin:0 0 8px;font-family:var(--f-cond)">Keyboard</h4><div class="kbd-grid">${K.map(([a,b])=>`<div><span>${a}</span><kbd>${b}</kbd></div>`).join('')}</div></div><div><h4 style="margin:0 0 8px;font-family:var(--f-cond)">Touch</h4><div class="kbd-grid">${Tg.map(([a,b])=>`<div><span>${a}</span><span class="muted">${b}</span></div>`).join('')}</div></div>`,'');}
function openAbout(){openDialog('About VisionChart',`<p style="margin:0;line-height:1.55">VisionChart is a diagramming tool for network, security and homelab drawings. It works offline in this page and keeps your diagram in this browser’s storage. Export to keep a copy or move between devices.</p><p class="muted" style="margin:0">All icons are original generic glyphs, not vendor logos. Isometric blocks follow a 2:1 projection like the open-source FossFLOW / Isoflow tools; connectors stay screen-aligned rather than snapping to the iso axes.</p><p class="muted" style="margin:0">Technique names in the ATT&amp;CK list: MITRE ATT&amp;CK® ${ATTACK_VERSION}. ${esc(ATTACK_NOTICE)}</p><p class="muted" style="margin:0">${esc(ATTACK_LICENCE)}</p>`,'','sm');}

