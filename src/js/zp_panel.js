/*
 * zp_panel.js: the inspector keeps its place. Order and folding of the sections on the Data tab, scroll position from one shape
 * to the next, real values after every change, and notes from the right-click menu.
 *
 * The other modules build the inspector as markup, each adding its sections, and the whole of it used to replace what was on
 * the screen. That lost the focus, the caret, the scroll position and whatever was just being typed, so many changes did
 * without a redraw and left old values behind. Now the markup is built beside the panel, and the panel is brought up to date
 * with it: what is the same stays. So it can be redrawn after every change.
 */
/* ============================== THE INSPECTOR KEEPS ITS PLACE ============================== */
// Sections of the Data tab from top to bottom: first what the thing is, then what is plugged into it, then the rest. A heading
// that is not listed goes to the end.
const PANEL_ORDER={node:['Rack units','Subnet','Details','Ports','Interface ports','Security','Tags & VLANs','Network','Interfaces & VLANs','Homelab','Custom fields','Drill-down'],edge:['Connection','Details','Link','Security','Tags','More']};
const secHead=s=>{const h=s.querySelector(':scope > h4');return h?foldKey(h):'';};
function orderPanel(body,mode){const L=PANEL_ORDER[mode],at=s=>{const i=L.indexOf(secHead(s));return i<0?L.length:i;};[...body.children].map((s,i)=>[at(s),i,s]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).forEach(x=>body.appendChild(x[2]));}

/* ---------- bring what is on the screen up to date ---------- */
// Give a field its value. One that somebody is typing in keeps its text: it differs from what the panel put there. One that only
// has the focus keeps the caret.
function putValue(el,v){const here=el===document.activeElement;if(here&&el.value!==el.defaultValue){if(el.value===v)el.defaultValue=v;return;}
  if(el.value!==v){let a=null,b=null;if(here)try{a=el.selectionStart;b=el.selectionEnd;}catch(_){}el.value=v;if(a!=null)try{el.setSelectionRange(Math.min(a,v.length),Math.min(b,v.length));}catch(_){}}
  if(el.defaultValue!==v)el.defaultValue=v;}
// Parts that keep their identity when the list around them changes, by one of these attributes.
const PART_ID=['id','data-pport','data-if','data-hlk','data-tsel','data-tgrow','data-tggroup-sec','data-layer'];
function partKey(e){if(e.nodeType!==1)return'';if(e.classList.contains('sec')){const h=secHead(e);if(h)return'sec '+h;}for(const a of PART_ID){const v=e.getAttribute(a);if(v)return a+' '+v;}return'';}
// Can the element on the screen become the new one? A control has to be for the same field or do the same thing. (The button of a
// port may turn from Connect into Trace and keep the focus.)
const partJob=e=>[...e.attributes].filter(a=>a.name.startsWith('data-')&&!/^data-(pconn|ptrace|orig)$/.test(a.name)).map(a=>a.name+'='+a.value).sort().join();
const samePart=(a,b)=>a.nodeType===b.nodeType&&a.nodeName===b.nodeName&&partKey(a)===partKey(b)&&(a.nodeType!==1||!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(a.nodeName)||a.type===b.type&&partJob(a)===partJob(b));
// data-draft: what is typed or chosen there is not in the diagram before a button is pressed, so the diagram has no value for it.
const setControl=(a,b)=>{if(a.dataset.draft!=null)return;if(isTextField(a))putValue(a,b.value);else if(a.nodeName==='SELECT'){if(a.selectedIndex!==b.selectedIndex)a.selectedIndex=b.selectedIndex;}else if(a.type==='checkbox'||a.type==='radio')a.checked=b.checked;else if(a.value!==b.value)a.value=b.value;};
function updatePart(a,b){
  if(a.nodeType!==1){if(a.data!==b.data)a.data=b.data;return;}
  // Mostly all is as it was; the values of the fields are no part of the markup.
  if(a.isEqualNode(b)){const q='input,select,textarea';if(a.matches(q))setControl(a,b);else{const B=b.querySelectorAll(q);a.querySelectorAll(q).forEach((c,i)=>setControl(c,B[i]));}return;}
  if(isTextField(a)&&a===document.activeElement&&a.value!==a.defaultValue){putValue(a,b.value);return;}   // somebody is typing here
  // A field's value is set below; the style of a large text field holds the height somebody has given it.
  const own=n=>n==='value'&&isTextField(a)||n==='style'&&a.nodeName==='TEXTAREA';
  for(const{name}of[...a.attributes])if(!b.hasAttribute(name)&&!own(name))a.removeAttribute(name);
  for(const{name,value}of b.attributes)if(a.getAttribute(name)!==value&&!own(name))a.setAttribute(name,value);
  if(isTextField(a)){setControl(a,b);return;}
  updateParts(a,b);if(/^(INPUT|SELECT)$/.test(a.nodeName))setControl(a,b);}
function updateParts(a,b){const want=[...b.childNodes],keyed=new Map(),plain=[];
  for(const c of a.childNodes){const k=partKey(c);if(k&&!keyed.has(k))keyed.set(k,c);else plain.push(c);}
  // Parts without an identity are paired in their order; a few that are gone may be skipped.
  let i=0;const pair=want.map(w=>{const k=partKey(w);if(k){const c=keyed.get(k);if(!c||!samePart(c,w))return null;keyed.delete(k);return c;}for(let j=i;j<plain.length&&j<i+8;j++)if(samePart(plain[j],w)){i=j+1;return plain[j];}return null;});
  const stay=new Set(pair);for(const c of[...a.childNodes])if(!stay.has(c))a.removeChild(c);
  let at=a.firstChild;want.forEach((w,j)=>{const c=pair[j];if(!c){a.insertBefore(w,at);return;}if(c===at)at=at.nextSibling;else a.insertBefore(c,at);updatePart(c,w);});}

/* ---------- where the panel stands ---------- */
// For every tab of shapes, connectors and the page: the section somebody works in (the last one touched, as long as it can be
// seen, otherwise the first one in view) and where it stands. The next shape shows the same section in the same place.
const panelAt={};let panelIs=null,panelSec='',panelPress=null;
{const B=$('#propBody'),touch=e=>{const s=e.target.closest&&e.target.closest('.sec');panelSec=s?secHead(s):'';};B.addEventListener('focusin',e=>{touch(e);const f=byKey&&e.target.closest('.fld,.row');if(f&&f.offsetHeight<scrollerOf(B).clientHeight)f.scrollIntoView({block:'nearest'});});   // with Tab the caption comes into view, too, and all of a large field
B.addEventListener('pointerdown',e=>{touch(e);panelPress=e.target;},true);for(const t of['pointerup','pointercancel'])document.addEventListener(t,()=>setTimeout(()=>{panelPress=null;},0),true);}
// In a very low window the title and the tabs scroll as well (app.css), and so the whole inspector is what scrolls.
const scrollerOf=body=>getComputedStyle(body.parentNode).overflowY==='auto'?body.parentNode:body;
function placeOf(body){const box=scrollerOf(body);if(!box.scrollTop)return null;const top=box.getBoundingClientRect().top,bottom=top+box.clientHeight,seen=[...body.children].filter(s=>{const r=s.getBoundingClientRect();return secHead(s)&&r.bottom>top+20&&r.top<bottom-20;}),s=seen.find(s=>secHead(s)===panelSec)||seen[0];
  return s?{sec:secHead(s),y:s.getBoundingClientRect().top-top}:null;}
function goTo(body,at){const box=scrollerOf(body),s=at&&[...body.children].find(s=>secHead(s)===at.sec);if(!s){box.scrollTop=0;return;}const h=s.offsetHeight,y=Math.max(at.y,Math.min(0,60-h));box.scrollTop+=s.getBoundingClientRect().top-box.getBoundingClientRect().top-y;}

/* ---------- what is on a locked layer ---------- */
// It can be read and unlocked, and lists can be unfolded. The panel says why the rest does nothing.
const LOCK_FREE='.foldbtn,[data-ptrace],[data-tgmanage2],[data-pp=onlyused],[data-ll],[data-lv]';
function lockPanel(body){const all=[...selNodes(),...selEdges()],held=all.filter(o=>!editable(o)),say=t=>body.insertAdjacentHTML('afterbegin',`<div class="sec locked" role="note">${t}</div>`);if(!held.length)return;
  if(held.length<all.length){say(`<p class="muted">${held.length} of ${all.length} ${held.length>1?'are':'is'} on a locked or hidden layer and will not change.</p>`);return;}
  for(const e of body.querySelectorAll('input,select,textarea,button'))if(!e.matches(LOCK_FREE)){if(isTextField(e))e.readOnly=true;else e.disabled=true;}
  say([...new Set(held.map(o=>layerOf(o)))].map(l=>{const hid=l.visible===false;return`<p>This is on the ${hid?'hidden':'locked'} layer “${esc(l.name)}”, so nothing here can be changed.</p><button class="btn" data-${hid?'lv':'ll'}="${esc(l.id)}">${hid?'Show':'Unlock'} the layer</button>`;}).join(''));}
// Commands for the selection that the canvas, the menus and the keyboard have as well leave out what is on a locked layer.
const freeOnly=f=>function(){if(onLocked()){sayLocked();return;}const s=sel,free=new Set([...s].filter(id=>{const o=nodeById(id)||edgeById(id);return o&&editable(o);}));if(free.size===s.size)return f.apply(this,arguments);
  sel=free;try{return f.apply(this,arguments);}finally{sel=s;selChanged();}};
zOrder=freeOnly(zOrder);groupSel=freeOnly(groupSel);ungroupSel=freeOnly(ungroupSel);lockSel=freeOnly(lockSel);pasteStyle=freeOnly(pasteStyle);toggleTag=freeOnly(toggleTag);clearGroup=freeOnly(clearGroup);
{const _dlZp=deleteSel;deleteSel=function(){if(onLocked())sayLocked();else _dlZp();};}

/* ---------- the focus after a button that removes itself ---------- */
// Somebody who works with the keyboard (or a screen reader, whose click comes without a pointer) goes on at the next button of the
// same kind: the next interface, layer or tag, or the last one. Where there is none, at what followed the removed row. When another panel
// has come up, at the same button there (Duplicate) or on the canvas.
let byKey=false;for(const[t,f]of[['keydown',()=>true],['pointerdown',()=>false],['click',e=>e.detail===0||byKey]])window.addEventListener(t,e=>{byKey=f(e);},true);
const kindOf=e=>e.tagName+[...e.attributes].filter(a=>a.name.startsWith('data-')).map(a=>a.name+(/^data-(act|ifa|chart|rack|net|pp)$/.test(a.name)?a.value:'')).join(),CTRL='button,input,select,textarea,summary,a[href]';
const usable=e=>e.isConnected&&!e.disabled&&e.tabIndex>=0&&e.getClientRects().length>0;
function focusPlace(live,el){const sec=el.closest('.sec'),all=[...live.querySelectorAll(CTRL)],kind=kindOf(el);return{el,kind,sec:sec?partKey(sec):'',i:sec?[...sec.querySelectorAll(el.tagName)].filter(e=>kindOf(e)===kind).indexOf(el):0,next:all.slice(all.indexOf(el)+1)};}
function focusNext(live,at,same){const like=root=>{const L=root?[...root.querySelectorAll(at.el.tagName)].filter(e=>kindOf(e)===at.kind&&usable(e)):[];return L[Math.min(at.i,L.length-1)];},sec=[...live.children].find(s=>at.sec&&partKey(s)===at.sec);
  (like(sec)||(same?at.next.find(e=>live.contains(e)&&usable(e))||$('#propTabs [aria-selected=true]'):like(live))||svg).focus();}

/* ---------- drawing the panel ---------- */
// The outermost renderProps but one (the last adds names for screen readers). While the markup is built, a hidden element stands
// in for #propBody, so the other modules need not know about this.
let panelBusy=false;
const _rpZp0=renderProps;renderProps=function(){if(panelBusy)return;if(!panelFits())leaveField();   // may record a change and draw the panel for the shapes that were selected
  const live=$('#propBody'),next=document.createElement('div'),mode=selNodes().length?'node':selEdges().length?'edge':'page',ids=[...sel].join(),was=panelIs;
  const box=scrollerOf(live),focus=live.contains(document.activeElement)?document.activeElement:null,stay=focus&&byKey?focusPlace(live,focus):null,open=new Map([...live.children].filter(secHead).map(s=>[secHead(s),!s.classList.contains('collapsed')]));
  if(was)panelAt[was.key]=placeOf(live);
  panelBusy=true;live.id='propBodyLive';next.id='propBody';next.hidden=true;live.parentNode.insertBefore(next,live);
  let same=false,key='';
  try{_rpZp0.apply(this,arguments);key=mode+' '+propTab[mode];same=!!was&&was.key===key&&was.ids===ids;const facts=propTab[mode]==='data';
    if(facts)orderPanel(next,mode);lockPanel(next);applyFolds(facts,same?open:null);{const s=[...next.children].find(s=>panelOpenSec.includes(secHead(s)));if(s){s.classList.remove('collapsed');const b=s.querySelector('.foldbtn');b.setAttribute('aria-expanded','true');b.querySelector('.foldn')?.remove();}}a11yFix(next);}
  finally{next.remove();live.id='propBody';panelBusy=false;}
  propsDirty=false;panelIs={key,ids};
  if(same){
    // The same shapes: the button under the finger, or else the field in use, stays where it is, whatever grows above it.
    const pin=[panelPress,focus].find(e=>e&&live.contains(e)),y=pin?pin.getBoundingClientRect().top:0;
    updateParts(live,next);
    if(focus&&focus!==document.activeElement&&live.contains(focus))focus.focus({preventScroll:true});
    if(pin&&live.contains(pin)){const d=pin.getBoundingClientRect().top-y;if(Math.abs(d)>.5)box.scrollTop+=d;}else if(panelAt[key])goTo(live,panelAt[key]);}
  else{while(live.firstChild)live.removeChild(live.firstChild);while(next.firstChild)live.appendChild(next.firstChild);if(panelOpenSec.length)box.scrollTop=0;else goTo(live,panelAt[key]);}
  if(stay&&!live.contains(focus)&&(document.activeElement===document.body||!document.activeElement))focusNext(live,stay,same);};
// Show a section of the Data tab for what is selected, unfolded: the one with the first of these headings that is there. For menu
// entries that lead to it.
let panelOpenSec=[];
function showSection(...names){openPanel('props');propTab[selNodes().length?'node':'edge']='data';panelOpenSec=names;try{renderProps();}finally{panelOpenSec=[];}
  const s=[...$('#propBody').children].find(s=>names.includes(secHead(s)));if(s){panelSec=secHead(s);s.scrollIntoView({block:'start'});}return s||null;}
// "Note…": the notes field, ready to type at the end of what is there.
function openNote(){const s=showSection('Details'),t=s&&s.querySelector('[data-k="data.notes"]');if(!t)return;t.focus();t.setSelectionRange(t.value.length,t.value.length);t.scrollIntoView({block:'center'});}

/* ---------- real values after every change ---------- */
// Whatever records a change (a field, the arrow keys, dragging, a menu) brings the panel up to date, once per event. VLANs that
// the panel is about to list for the first time belong to that change, or they would become an undo step of their own.
function propsLater(){if(propsDirty)return;propsDirty=true;queueMicrotask(()=>{if(propsDirty){propsDirty=false;renderProps();}});}
const _cmZp0=commit;commit=function(){if(document.getElementById('tagSec'))try{syncVlans();}catch(_){}const r=_cmZp0.apply(this,arguments);propsLater();return r;};
// Position, size, angle and the tick box for the details change before anything is recorded: they follow with every frame.
// They are looked for in the panel alone, because the canvas has thousands of parts.
const LIVE_FIELDS=['x','y','w','h','rot','data.show'].map(k=>`[data-s="n"][data-k="${k}"]`).join();
function followFields(){const box=sel.size&&$('#propBody'),L=box?[...box.querySelectorAll(LIVE_FIELDS)]:[];if(!L.length)return;const ns=selNodes();for(const el of L){if(el.type==='checkbox'){el.checked=detailsShown(ns);continue;}const v=common(ns,el.dataset.k);if(v!==undefined)putValue(el,String(v));}}
const _rndZp0=render;render=function(){const r=_rndZp0.apply(this,arguments);followFields();return r;};
const _rndsZp0=renderSome;renderSome=function(){const r=_rndsZp0.apply(this,arguments);followFields();return r;};
// A field that is left without a change of the diagram ("abc" as a width) goes back to the real value.
$('#propBody').addEventListener('focusout',e=>{const t=e.target;if(isTextField(t)&&t.value!==t.defaultValue)setTimeout(()=>{if(t.isConnected&&t!==document.activeElement&&t.value!==t.defaultValue&&(t.dataset.k||t.dataset.eif||t.dataset.f||t.dataset.hl))renderProps();},0);});
// A command of its own, so the note can have a key (Help > Shortcuts).
KCMDS.push({id:'itemNote',g:'Edit',l:'Note on the selected shape or connector',d:[],a:()=>{if(sel.size===1)openNote();else toast('Select one shape or connector first');}});KCMD.itemNote=KCMDS[KCMDS.length-1];rebuildKeys();
