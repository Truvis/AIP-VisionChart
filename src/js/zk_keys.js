/*
 * zk_keys.js — customisable keyboard shortcuts: a command registry, one capture-phase dispatcher,
 * menus and help that show the live keys, and a shortcut editor
 *
 * Every command with a shortcut is registered once in KCMDS with its default keys. User changes
 * are stored as overrides (localStorage patchbay.keys) and only differences from the defaults are
 * kept, so new defaults in a later version still apply. The dispatcher runs in the capture phase
 * and stops the event, so the older per-module key handlers only see keys that are not registered
 * here.
 */
/* ============================== CUSTOMISABLE KEYBOARD SHORTCUTS ============================== */
const IS_MAC=/Mac|iPhone|iPad/.test(navigator.platform||navigator.userAgent||'');
// Punctuation keys by physical position (KeyboardEvent.code), so they work on any keyboard layout.
const KEY_CODEMAP={BracketLeft:'[',BracketRight:']',Minus:'-',Equal:'=',Comma:',',Period:'.',Slash:'/',Semicolon:';',Quote:"'",Backquote:'`',Backslash:'\\',IntlBackslash:'\\',
  NumpadAdd:'Num+',NumpadSubtract:'Num-',NumpadMultiply:'Num*',NumpadDivide:'Num/',NumpadDecimal:'Num.',NumpadEnter:'Enter'};
// Normalised combo for a key event, such as "Ctrl+Shift+Z". Letters use the typed character when it
// is a Latin letter and the physical key otherwise (so shortcuts still work on non-Latin layouts);
// digits and punctuation use the physical key. Ctrl and Cmd both count as "Ctrl". Lone modifier
// presses and dead keys return null.
function comboOf(e){if(['Control','Shift','Alt','Meta','AltGraph','CapsLock','Fn','OS'].includes(e.key))return null;const c=e.code||'';let k;
  if(/^Key[A-Z]$/.test(c))k=(e.key&&e.key.length===1&&/[a-z]/i.test(e.key))?e.key.toUpperCase():c.slice(3);
  else if(/^Digit\d$/.test(c))k=c.slice(5);else if(/^Numpad\d$/.test(c))k='Num'+c.slice(6);else if(KEY_CODEMAP[c])k=KEY_CODEMAP[c];
  else k=e.key===' '?'Space':e.key==='Esc'?'Escape':e.key==='Del'?'Delete':e.key;if(!k||k==='Unidentified'||k==='Dead')return null;if(k.length===1)k=k.toUpperCase();
  const m=[];if(e.ctrlKey||e.metaKey)m.push('Ctrl');if(e.altKey)m.push('Alt');if(e.shiftKey)m.push('Shift');return[...m,k].join('+');}
const KEY_ALIAS={'Shift+/':'?','Shift+=':'+','Shift+1':'⇧1','Shift+2':'⇧2'};
// Combo -> display label (⌘ ⌥ ⇧ on Apple platforms, arrows as symbols).
function keyLabel(c){if(!c)return'';if(KEY_ALIAS[c])return KEY_ALIAS[c];const p=c.split('+');let k=p.pop();if(k===''){k='+';p.pop();}
  const nice={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Delete:'Del',Backspace:'⌫',Escape:'Esc',PageUp:'PgUp',PageDown:'PgDn','Num+':'Num +','Num-':'Num −','-':'−'}[k]||k;
  return p.map(m=>IS_MAC?{Ctrl:'⌘',Alt:'⌥',Shift:'⇧'}[m]:m==='Shift'?'⇧':m+'+').join('')+nice;}
/* the registry: id, label, group, default keys, action (return false = not handled, let the browser have it) */
const nextPage=d=>{const n=doc.pages.length;if(n<2)return;switchPage((doc.active+d+n)%n);setTimeout(()=>fit(),30);};
function editSelected(){const o=selNodes()[0]||selEdges()[0];if(!o)return false;editLabel(o,!o.kind);}
function layoutMenu(){const c=svg.getBoundingClientRect();showMenu([{h:'Auto layout'},{l:'Layered, left to right',a:()=>autoLayout('layered','LR')},{l:'Layered, top to bottom',a:()=>autoLayout('layered','TB')},{l:'Grid',a:()=>autoLayout('grid')},{l:'Circle',a:()=>autoLayout('circle')}],c.left+c.width/2-110,c.top+c.height/3);}
// The registry. Fields: id, g (group in the editor), l (label), d (default combos), a (action; it
// returns false when it did not handle the key, so the browser keeps it).
const KCMDS=[
 ...TOOLS.map(([id,n,k])=>({id:'tool.'+id,g:'Tools',l:n,d:[k],a:()=>setTool(id)})),
 {id:'undo',g:'Edit',l:'Undo',d:['Ctrl+Z'],a:()=>undo()},{id:'redo',g:'Edit',l:'Redo',d:['Ctrl+Shift+Z','Ctrl+Y'],a:()=>redo()},
 {id:'cut',g:'Edit',l:'Cut',d:['Ctrl+X'],a:()=>{if(!sel.size)return false;cutSel();}},{id:'copy',g:'Edit',l:'Copy',d:['Ctrl+C'],a:()=>copySel()?undefined:false},
 {id:'paste',g:'Edit',l:'Paste',d:['Ctrl+V'],a:()=>{pasteSeen=false;setTimeout(()=>{if(!pasteSeen&&clip)pasteClip();},120);return false;}},
 {id:'duplicate',g:'Edit',l:'Duplicate',d:['Ctrl+D'],a:()=>{if(sel.size)duplicate();}},{id:'selectAll',g:'Edit',l:'Select all',d:['Ctrl+A'],a:()=>selectAll()},
 {id:'delete',g:'Edit',l:'Delete',d:['Delete','Backspace'],a:()=>deleteSel()},{id:'editLabel',g:'Edit',l:'Edit label',d:['Enter','F2'],a:editSelected},
 {id:'copyStyle',g:'Edit',l:'Copy style',d:['Ctrl+Alt+C'],a:()=>copyStyle()},{id:'pasteStyle',g:'Edit',l:'Paste style',d:['Ctrl+Alt+V'],a:()=>pasteStyle()},
 {id:'find',g:'Edit',l:'Find & replace',d:['Ctrl+F'],a:()=>{const f=$('#find');if(f&&f.offsetParent)f.focus();else openFind();}},
 {id:'save',g:'File',l:'Save in this browser',d:['Ctrl+S'],a:()=>{saveLocal();toast('Saved in this browser. Use Export to keep a file.');}},
 {id:'open',g:'File',l:'Open file',d:['Ctrl+O'],a:()=>fileAny.click()},{id:'export',g:'File',l:'Export & download',d:['Ctrl+E'],a:()=>openExport()},
 {id:'print',g:'File',l:'Print',d:['Ctrl+P'],a:()=>{if(!STANDALONE)return false;printDiagram(false);}},
 {id:'newPage',g:'Pages',l:'New page',d:[],a:()=>$('#btnAddPage').click()},{id:'nextPage',g:'Pages',l:'Next page',d:['Alt+PageDown'],a:()=>nextPage(1)},{id:'prevPage',g:'Pages',l:'Previous page',d:['Alt+PageUp'],a:()=>nextPage(-1)},
 {id:'back',g:'Pages',l:'Back (after drilling into an item)',d:['Alt+ArrowLeft'],a:()=>{if(!lastJump())return false;goBack();}},
 {id:'group',g:'Arrange',l:'Group',d:['Ctrl+G'],a:()=>groupSel()},{id:'ungroup',g:'Arrange',l:'Ungroup',d:['Ctrl+Shift+G','Ctrl+Shift+U'],a:()=>ungroupSel()},{id:'lock',g:'Arrange',l:'Lock / unlock',d:['Ctrl+L'],a:()=>lockSel()},
 {id:'front',g:'Arrange',l:'Bring to front',d:['Ctrl+Shift+]'],a:()=>zOrder('front')},{id:'fwd',g:'Arrange',l:'Bring forward',d:['Ctrl+]'],a:()=>zOrder('fwd')},
 {id:'bwd',g:'Arrange',l:'Send backward',d:['Ctrl+['],a:()=>zOrder('bwd')},{id:'back2',g:'Arrange',l:'Send to back',d:['Ctrl+Shift+['],a:()=>zOrder('back')},
 {id:'bold',g:'Arrange',l:'Bold',d:['Ctrl+B'],a:()=>{if(!S1().length)return false;toggleStyle('bold');}},{id:'italic',g:'Arrange',l:'Italic',d:['Ctrl+I'],a:()=>{if(!S1().length)return false;toggleStyle('italic');}},
 {id:'underline',g:'Arrange',l:'Underline',d:['Ctrl+U'],a:()=>{if(!S1().length)return false;toggleStyle('underline');}},{id:'layout',g:'Arrange',l:'Auto layout…',d:['Shift+L'],a:layoutMenu},
 {id:'zoomIn',g:'View',l:'Zoom in',d:['Ctrl+=','Ctrl+Shift+=','=','Shift+=','Num+'],a:()=>setZoom(pg().view.z*1.2)},{id:'zoomOut',g:'View',l:'Zoom out',d:['Ctrl+-','-','Num-'],a:()=>setZoom(pg().view.z/1.2)},
 {id:'zoom100',g:'View',l:'Actual size',d:['Ctrl+0'],a:()=>setZoom(1)},{id:'fit',g:'View',l:'Fit diagram',d:['Shift+1'],a:()=>fit()},
 {id:'fitSel',g:'View',l:'Fit selection',d:['Shift+2'],a:()=>{const b=unionBox(selNodes().map(nodeBox));if(b)fit(b);}},{id:'grid',g:'View',l:'Toggle grid',d:['G'],a:()=>toggleGrid()},
 {id:'rulers',g:'View',l:'Toggle rulers',d:[],a:()=>{showRulers=!showRulers;LS.set('patchbay.rulers',showRulers?'1':'0');requestRender();}},
 {id:'lib',g:'View',l:'Show / hide shape library',d:[],a:()=>togglePanel('lib')},{id:'props',g:'View',l:'Show / hide inspector',d:[],a:()=>togglePanel('props')},
 {id:'themes',g:'View',l:'Themes…',d:[],a:()=>openThemes()},{id:'present',g:'View',l:'Present',d:['F5'],a:()=>present(true)},
 {id:'clearHl',g:'View',l:'Clear highlight',d:[],a:()=>clearHl()},
 {id:'templates',g:'Insert',l:'Templates…',d:[],a:()=>openTemplates()},{id:'legend',g:'Insert',l:'Insert legend',d:[],a:()=>insertLegend()},
 {id:'report',g:'Reports',l:'Network report',d:[],a:()=>openNetReport()},
 {id:'cablemap',g:'Reports',l:'Cable & port map',d:[],a:()=>openCableMap()},{id:'trace',g:'Reports',l:'Trace cable path (selected line)',d:[],a:()=>{const e=selEdges()[0];if(!e){toast('Select a line first');return;}showTrace(e);}},
 {id:'help',g:'Help',l:'Shortcuts & gestures',d:['Shift+/'],a:()=>openHelp()},{id:'keys',g:'Help',l:'Customise shortcuts…',d:[],a:()=>openKeymap()},
];
const KCMD=Object.fromEntries(KCMDS.map(c=>[c.id,c]));
/* the browser or OS keeps these; a page cannot take them reliably */
const KEY_RESERVED=new Set(['Ctrl+W','Ctrl+T','Ctrl+N','Ctrl+Shift+N','Ctrl+Shift+T','Ctrl+Shift+W','Ctrl+Tab','Ctrl+Shift+Tab','Ctrl+Q','Ctrl+PageDown','Ctrl+PageUp','Alt+F4','F11','F12','Ctrl+Shift+I','Ctrl+Shift+J','Ctrl+R','Ctrl+Shift+R']);
// Keys the editor itself depends on (navigation, Escape, Tab); they cannot be reassigned.
const KEY_FIXED=new Set(['Escape','Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Shift+ArrowLeft','Shift+ArrowRight','Shift+ArrowUp','Shift+ArrowDown','Tab','Shift+Tab']);
let keyOver={};try{const o=JSON.parse(LS.get('patchbay.keys')||'{}');if(o&&typeof o==='object')for(const[id,v]of Object.entries(o))if(KCMD[id]&&Array.isArray(v))keyOver[id]=v.filter(x=>typeof x==='string'&&x.length<40).slice(0,4);}catch(_){keyOver={};}
const keysOf=id=>keyOver[id]||KCMD[id].d;
// combo -> command id for the live bindings; keyDefaults holds every default combo, so a default key
// the user has unbound is still swallowed instead of falling through to an older handler.
let keyMap=new Map(),keyDefaults=new Set();
// Rebuild the lookup and refresh the toolbar's tooltips with the current keys.
function rebuildKeys(){keyMap=new Map();for(const c of KCMDS)for(const k of keysOf(c.id))if(!keyMap.has(k))keyMap.set(k,c.id);keyDefaults=new Set(KCMDS.flatMap(c=>c.d));
  TOOLS.forEach(t=>{t[2]=keyLabel(keysOf('tool.'+t[0])[0]||'')||'no key';});try{renderTools();$$('#tools [data-tool]').forEach(b=>{const t=TOOLS.find(x=>x[0]===b.dataset.tool);const ks=keysOf('tool.'+b.dataset.tool);b.title=`${t[1]} (${ks.length?ks.map(keyLabel).join(' / '):'no key'})`;});}catch(_){}}
function saveKeys(){for(const id of Object.keys(keyOver))if(JSON.stringify(keyOver[id])===JSON.stringify(KCMD[id].d))delete keyOver[id];LS.set('patchbay.keys',JSON.stringify(keyOver));rebuildKeys();}
rebuildKeys();
// After a cable was drawn from a socket the device stays selected for the next one, but what is typed now is the name of the cable: until
// the next press, or until something else is selected.
let lastLine=null;const lineIsLast=e=>{lastLine={id:e.id,sel:[...sel].join()};},theLastLine=()=>lastLine&&lastLine.sel===[...sel].join()&&edgeById(lastLine.id)||null;
window.addEventListener('pointerdown',()=>{lastLine=closedText=null;},true);
// What ends the text that Enter has closed (closedText): every key that is not part of writing.
const altGr=e=>!!(e.getModifierState&&e.getModifierState('AltGraph'));
window.addEventListener('keydown',e=>{if(closedText&&!/^(Shift|Control|Alt|Meta|AltGraph|CapsLock|Dead|Process|Unidentified|Enter)$/.test(e.key)&&(e.key.length>1||(e.ctrlKey||e.metaKey||e.altKey)&&!altGr(e)))closedText=null;},true);
// With exactly one shape or line picked by mouse or touch, a letter or digit starts its text and replaces the old one, as in Visio,
// draw.io and Excalidraw. The single-letter keys of the tools work when nothing or more than one thing is selected, and always for
// people who go through the shapes with Tab (html.kbd): there C, Tab, Enter connects two, and Enter or F2 edits. A key that was given
// to a command under Customise shortcuts stays with it. With an input method the first key goes on to the open editor.
// Right after Enter has closed a text, the next words, or another Enter, go on with it on a new line.
function typeToName(e){const ime=e.key==='Process',alt=e.ctrlKey||e.altKey,line=!!closedText&&e.key==='Enter'&&!e.shiftKey;if(e.metaKey||alt&&!altGr(e)||!ime&&!line&&!/^[\p{L}\p{N}]$/u.test(e.key))return false;
  if(tool!=='select'||sel.size!==1||op||ui.painter||floatEl||$('#quick')||document.documentElement.classList.contains('kbd'))return false;
  const k=comboOf(e),id=keyMap.get(k),o=theLastLine()||selNodes()[0]||selEdges()[0];if(!o||id&&(alt||keyOver[id]&&!KCMD[id].d.includes(k)))return false;
  const more=closedText&&closedText.id===o.id?closedText:null;if(line&&!more)return false;closedText=null;
  closePop();editLabel(o,!o.kind,o.kind==='table'?more&&more.cell||[0,0]:undefined);if(!ui.editing)return false;const t=(more&&ed_.value?ed_.value+'\n':'')+(ime||line?'':e.key);if(more)ui.editing.more=true;
  if(!ime)e.preventDefault();if(!ime||more){ed_.value=t;ed_.setSelectionRange(t.length,t.length);}return true;}
// The dispatcher. Ignored while typing in a field, while presenting, while a dialog is open, while
// the editor is capturing a new key, on fixed keys, and for Enter / Space on a focused button or
// link (they activate it) or menu navigation keys while a menu is open.
window.addEventListener('keydown',e=>{if(e.defaultPrevented||keyCapture)return;if(keepsKey(e)||presenting||document.querySelector('.scrim'))return;if(typeToName(e)){e.stopImmediatePropagation();return;}const k=comboOf(e);if(!k||KEY_FIXED.has(k))return;
  if((k==='Enter'||k==='Space')&&e.target.closest&&e.target.closest('button,a,summary,[role=menuitem],[role=tab],[role=button]'))return;
  if(document.querySelector('.menu')&&['Enter','ArrowUp','ArrowDown','Home','End'].includes(k))return;
  const id=keyMap.get(k);if(!id){if(keyDefaults.has(k))e.stopImmediatePropagation();return;}
  // In the middle of a drag only undo works (it cancels the drag): anything else could remove what is being dragged.
  if(op&&op.moved&&id!=='undo'){e.stopImmediatePropagation();e.preventDefault();return;}
  e.stopImmediatePropagation();let r;try{r=KCMD[id].a(e);}catch(err){console.warn(err);}if(r!==false)e.preventDefault();},true);
/* menus show the current keys */
// Menu item label -> command id, so menus show the user's keys rather than the defaults.
const MENU_KEYCMD={'Undo':'undo','Redo':'redo','Cut':'cut','Copy':'copy','Paste':'paste','Duplicate':'duplicate','Delete':'delete','Select all':'selectAll','Copy style':'copyStyle','Paste style':'pasteStyle','Find…':'find','Find & replace…':'find',
  'Zoom in':'zoomIn','Zoom out':'zoomOut','Actual size':'zoom100','Fit diagram':'fit','Fit selection':'fitSel','Bring to front':'front','Bring forward':'fwd','Send backward':'bwd','Send to back':'back2','Group':'group','Ungroup':'ungroup',
  'Lock / unlock':'lock','Text':'tool.text','Sticky note':'tool.note','Shortcuts & gestures':'help','Edit label':'editLabel','Present':'present','Print…':'print','Export & download…':'export','Save in this browser':'save','Themes…':'themes',
  'Open or import a file…':'open','Cable & port map…':'cablemap','Trace cable path':'trace','Customise shortcuts…':'keys','Clear highlight':'clearHl','Rulers':'rulers','Templates…':'templates'};
const _smK0=showMenu;showMenu=function(items,...r){items=items.map(it=>{if(!it||typeof it!=='object'||!it.l)return it;const id=MENU_KEYCMD[it.l];if(!id||!KCMD[id])return it;const k=keysOf(id)[0];return Object.assign({},it,{k:k?esc(keyLabel(k)):''});});return _smK0.call(this,items,...r);};
(function(){const hp=MENUS[6]&&MENUS[6][1];if(!hp)return;MENUS[6][1]=()=>{const a=hp();const i=a.findIndex(x=>x&&x.l==='Shortcuts & gestures');a.splice(i>=0?i+1:a.length,0,{l:'Customise shortcuts…',a:()=>openKeymap()});return a;};})();
/* help dialog lists the live keys */
openHelp=function(){const rows=KCMDS.filter(c=>keysOf(c.id).length).map(c=>[c.l,keysOf(c.id).map(keyLabel).join(' / ')]);
  rows.push(['Name the selected shape or line','Just type'],['Finish a text','Enter or Esc'],['Next line of a text','⇧Enter, or Enter and type on'],['Copy a shape',IS_MAC?'⌥-drag':'Ctrl-drag or Alt-drag'],['Next / previous shape (canvas focused)','Tab / ⇧Tab'],['Connect without a mouse',`${keyLabel(keysOf('tool.connect')[0]||'')}, Tab, Enter`],['Leave the canvas','Esc, Tab'],['Nudge','Arrows (⇧ = grid step)'],['Move the longest piece of a selected elbow line','Arrows'],['Close a menu, then clear the selection','Esc'],['Pan','Space-drag'],['Constrain move / free rotate','⇧ while dragging']);
  const Tg=[['Pinch','Zoom'],['One-finger drag','Move the view'],['Tap a shape, then drag it','Move the shape'],['Connector tool: tap two shapes','Connect them'],['Tap library shape','Add at centre'],['Hold and drag library shape','Drop where you want'],['Long-press','Context menu'],['Double-tap','Edit label, or quick-insert on empty canvas'],['Drag blue arrow','Connect to another shape'],['Tap blue arrow','Clone shape in that direction, connected']];
  const d=openDialog('Shortcuts & gestures',`<div><div style="display:flex;align-items:center;gap:8px;margin:0 0 8px"><h4 style="margin:0;font-family:var(--f-cond);flex:1">Keyboard</h4><button class="btn" id="kmOpen">Customise…</button></div><div class="kbd-grid">${rows.map(([a,b])=>`<div><span>${esc(a)}</span><kbd>${esc(b)}</kbd></div>`).join('')}</div><p class="muted" style="margin:8px 0 0">With one shape or line selected by mouse or touch, letters and digits are its text. The letter keys of the tools work when nothing or several things are selected.</p></div><div><h4 style="margin:0 0 8px;font-family:var(--f-cond)">Touch</h4><div class="kbd-grid">${Tg.map(([a,b])=>`<div><span>${a}</span><span class="muted">${b}</span></div>`).join('')}</div></div>`,'');
  d.querySelector('#kmOpen').onclick=()=>openKeymap();};
/* the editor */
let keyCapture=null,kmQuery='';
function kmRowHTML(c){const ks=keysOf(c.id);const changed=!!keyOver[c.id];
  return`<div class="kmrow${changed?' changed':''}" data-kmrow="${c.id}"><span class="kml">${esc(c.l)}${changed?'<i title="Changed from the default">•</i>':''}</span><span class="kmkeys">${ks.map((k,i)=>`<span class="kmk"><kbd>${esc(keyLabel(k))}</kbd><button class="kmx" data-kmdel="${c.id}|${i}" title="Remove ${esc(keyLabel(k))}" aria-label="Remove ${esc(keyLabel(k))} from ${esc(c.l)}">×</button></span>`).join('')}${ks.length<4?`<button class="kmadd" data-kmadd="${c.id}" title="Add a key for ${esc(c.l)}">${ks.length?'+':'+ Set key'}</button>`:''}</span>${changed?`<button class="kmreset" data-kmreset="${c.id}" title="Back to ${esc(c.d.map(keyLabel).join(' / ')||'no key')}">Reset</button>`:'<span class="kmreset-sp"></span>'}</div>`;}
function kmListHTML(){const q=kmQuery.trim().toLowerCase();const groups=[...new Set(KCMDS.map(c=>c.g))];let h='';
  for(const g of groups){const cs=KCMDS.filter(c=>c.g===g&&(!q||c.l.toLowerCase().includes(q)||g.toLowerCase().includes(q)||keysOf(c.id).some(k=>k.toLowerCase().includes(q)||keyLabel(k).toLowerCase().includes(q))));if(cs.length)h+=`<h4 class="thgrp">${esc(g)}</h4>${cs.map(kmRowHTML).join('')}`;}
  return h||'<p class="muted">Nothing matches.</p>';}
// Shortcut editor: search commands or keys, add (+ then press the keys) or remove keys per command,
// reset one or all, and copy or paste the changes as JSON. A key already used by another command
// can be moved here on confirmation; fixed and browser-reserved keys are refused with a reason.
function openKeymap(){const d=openDialog('Keyboard shortcuts',`<div class="thbar"><input type="text" id="kmQ" placeholder="Search commands or keys" value="${esc(kmQuery)}" aria-label="Search shortcuts"><button class="btn" id="kmResetAll"${Object.keys(keyOver).length?'':' disabled'}>Reset all</button></div>
  <div id="kmMsg" class="kmmsg" role="status" hidden></div><div id="kmList">${kmListHTML()}</div><p class="muted" style="margin:8px 0 0">Click <b>+</b>, then press the keys. Esc cancels. Arrows, Space, Tab and Esc stay fixed. Shortcuts are kept in this browser.</p>`,'<button class="btn" id="kmExport">Copy as JSON</button><button class="btn" id="kmImport">Paste JSON…</button><span style="flex:1"></span><button class="btn primary" data-x>Done</button>');
  const list=d.querySelector('#kmList'),msg=d.querySelector('#kmMsg');
  const re=()=>{list.innerHTML=kmListHTML();d.querySelector('#kmResetAll').disabled=!Object.keys(keyOver).length;};
  const say=(html,actions)=>{msg.hidden=!html;msg.innerHTML=html||'';if(actions)actions.forEach(([sel,fn])=>{const b=msg.querySelector(sel);if(b)b.onclick=fn;});};
  d.querySelector('#kmQ').addEventListener('input',e=>{kmQuery=e.target.value;re();});
  const assign=(id,k,replace)=>{const other=keyMap.get(k);if(other&&other!==id){if(!replace){say(`<b>${esc(keyLabel(k))}</b> is already used by <b>${esc(KCMD[other].l)}</b>.<span style="flex:1"></span><button class="btn" id="kmRep">Use it here instead</button><button class="btn" id="kmCan">Cancel</button>`,[['#kmRep',()=>{assign(id,k,true);}],['#kmCan',()=>say('')]]);return;}
      keyOver[other]=keysOf(other).filter(x=>x!==k);}
    const cur=keysOf(id);if(!cur.includes(k))keyOver[id]=[...cur,k].slice(0,4);saveKeys();say(`<b>${esc(keyLabel(k))}</b> now runs <b>${esc(KCMD[id].l)}</b>${other&&other!==id?` (removed from ${esc(KCMD[other].l)})`:''}.`);re();};
  const startCapture=(id,btn)=>{stopCapture();btn.textContent='Press keys…';btn.classList.add('listening');
    keyCapture=ev=>{if(['Control','Shift','Alt','Meta'].includes(ev.key))return;ev.preventDefault();ev.stopImmediatePropagation();if(ev.key==='Escape'){stopCapture();re();return;}
      const k=comboOf(ev);stopCapture();if(!k){re();return;}if(KEY_FIXED.has(k)){say(`<b>${esc(keyLabel(k))}</b> is fixed and can’t be reassigned.`);re();return;}if(KEY_RESERVED.has(k)){say(`The browser keeps <b>${esc(keyLabel(k))}</b> for itself, so it can’t be used here.`);re();return;}
      if(/^[A-Z0-9]$/.test(k)||/^Shift\+[A-Z0-9]$/.test(k))say('');assign(id,k,false);if(msg.hidden)re();};
    window.addEventListener('keydown',keyCapture,true);};
  function stopCapture(){if(keyCapture){window.removeEventListener('keydown',keyCapture,true);keyCapture=null;}}
  d.addEventListener('click',e=>{const a=e.target.closest('[data-kmadd]');if(a){startCapture(a.dataset.kmadd,a);return;}
    const x=e.target.closest('[data-kmdel]');if(x){const[id,i]=x.dataset.kmdel.split('|');keyOver[id]=keysOf(id).filter((_,j)=>j!==+i);saveKeys();say('');re();return;}
    const r=e.target.closest('[data-kmreset]');if(r){delete keyOver[r.dataset.kmreset];const id=r.dataset.kmreset;saveKeys();/* a default key may now be claimed twice: the earlier command wins, so say so */
      const clash=KCMD[id].d.filter(k=>keyMap.get(k)!==id);say(clash.length?`Reset. ${clash.map(k=>`<b>${esc(keyLabel(k))}</b> is still used by <b>${esc(KCMD[keyMap.get(k)].l)}</b>`).join('; ')}.`:'');re();return;}
    if(e.target.closest('#kmResetAll')){confirmBox('Reset all shortcuts?','Every command goes back to its default keys.','Reset all',()=>{keyOver={};saveKeys();openKeymap();});return;}
    if(e.target.closest('#kmExport')){const j=JSON.stringify(keyOver,null,1);try{navigator.clipboard.writeText(j).then(()=>toast('Shortcut changes copied as JSON'),()=>say(`<textarea class="kmjson" readonly>${esc(j)}</textarea>`));}catch(_){say(`<textarea class="kmjson" readonly>${esc(j)}</textarea>`);}return;}
    if(e.target.closest('#kmImport')){say(`<textarea class="kmjson" id="kmIn" placeholder='{"undo":["Ctrl+Z"]}'></textarea><button class="btn primary" id="kmInGo">Apply</button>`,[['#kmInGo',()=>{let o;try{o=JSON.parse(d.querySelector('#kmIn').value);}catch(_){say('That isn’t valid JSON.');return;}
      if(!o||typeof o!=='object'||Array.isArray(o)){say('Expected an object like {"undo":["Ctrl+Z"]}.');return;}let n=0;for(const[id,v]of Object.entries(o))if(KCMD[id]&&Array.isArray(v)){keyOver[id]=v.filter(x=>typeof x==='string'&&x.length<40&&!KEY_FIXED.has(x)&&!KEY_RESERVED.has(x)).slice(0,4);n++;}
      saveKeys();re();say(`Applied ${n} command${n===1?'':'s'}.`);}]]);d.querySelector('#kmIn').focus();}});
  new MutationObserver((_,o)=>{if(!d.isConnected){stopCapture();o.disconnect();}}).observe(document.body,{childList:true});}
const kmCSS=document.createElement('style');kmCSS.textContent=`.kmrow{display:grid;grid-template-columns:minmax(0,1fr) auto 56px;align-items:center;gap:8px;padding:5px 2px;border-bottom:1px dashed var(--line);font-size:12.5px}
.kmrow.changed .kml i{color:var(--accent);font-style:normal;margin-left:4px}.kmkeys{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end}.kmk{display:inline-flex;align-items:center;border:1px solid var(--line-2);border-radius:6px;background:var(--panel-2)}
.kmk kbd{border:0;background:none;padding:2px 6px;font-family:var(--f-mono);font-size:11.5px}.kmx{border:0;background:none;color:var(--ink-3);padding:0 6px 0 2px;cursor:pointer;font-size:13px;line-height:1}.kmx:hover{color:var(--danger)}
.kmadd{border:1px dashed var(--line-2);background:none;color:var(--ink-2);border-radius:6px;padding:2px 8px;cursor:pointer;font-size:12px}.kmadd:hover{border-color:var(--accent);color:var(--accent)}.kmadd.listening{border-style:solid;border-color:var(--accent);color:var(--accent);background:var(--accent-2)}
.kmreset{border:0;background:none;color:var(--accent);cursor:pointer;font-size:12px;padding:2px}.kmmsg{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line-2);border-radius:8px;background:var(--panel-2);font-size:12.5px}.kmmsg[hidden]{display:none}
.kmjson{width:100%;min-height:90px;font-family:var(--f-mono);font-size:11.5px}@media (max-width:560px){.kmrow{grid-template-columns:1fr auto;}.kmreset,.kmreset-sp{grid-column:2}}`;document.head.appendChild(kmCSS);
