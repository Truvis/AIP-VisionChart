/*
 * zm_menus.js — wide multi-column menubar menus, "New blank workspace", layout fixes for narrow
 * canvases, focus handling for dialogs, and automatic accessible names for inspector controls
 */
/* ============================== WIDE MENUS · BLANK WORKSPACE ============================== */
/* Menubar menus open as wide, multi-column panels: each block of the menu becomes a titled section and the
   sections flow into columns, so a long menu like View reads in one glance instead of a tall list. */
// Section titles for blocks of menu items that start with these labels (blocks that already begin
// with a heading keep it).
const MENU_SECTION_NAMES={'New blank workspace…':'Start','New diagram':'Start','Import from text or notes…':'Import','Export & download…':'Save & export',
  'Undo':'History','Cut':'Clipboard','Select all':'Select','Copy style':'Style','Find & replace…':'Find','Find…':'Find',
  'Zoom in':'Zoom','Present':'Present','Shape library':'Panels','Themes…':'Theme',
  'Bring to front':'Order','Wrap selection in zone':'Group & transform','Fill missing zone gateways':'Network',
  'Text':'Add','Search shapes…':'Build from','Import an icon set…':'Icons','Check diagram':'Checks','Asset inventory':'Reports',
  'Add example pages (office VLANs, circuit board, charts)':'Examples','Shortcuts & gestures':'Help'};
// Set while a menubar menu is opening, so only menubar menus (not context menus) become wide.
let _megaNext=false;
const _omM0=openMenubar;openMenubar=function(i){_megaNext=true;try{return _omM0.apply(this,arguments);}finally{_megaNext=false;}};
// Split an open menu at its separators and headings into titled sections and lay them out in
// columns.
function megaify(m){const kids=[...m.children];const secs=[];let cur=null;const start=(title)=>{cur={title,els:[]};secs.push(cur);};
  for(const el of kids){if(el.tagName==='HR'){cur=null;continue;}if(el.classList.contains('mh')){start(el.textContent);continue;}
    if(!cur){let lab='';if(el.tagName==='BUTTON'){const c=el.cloneNode(true);c.querySelectorAll('.k,.ck').forEach(x=>x.remove());lab=c.textContent.trim();}start(MENU_SECTION_NAMES[lab]||'');}cur.els.push(el);}
  /* a one-item block with no name of its own joins the block before it */
  for(let i=secs.length-1;i>0;i--){if(!secs[i].title&&secs[i].els.length<2){secs[i-1].els.push(...secs[i].els);secs.splice(i,1);}}
  m.innerHTML='';const rows=secs.reduce((a,s)=>a+s.els.length+(s.title?1:0),0);
  const fit=Math.max(1,Math.floor((innerWidth-16)/252));const cols=Math.min(fit,secs.length,rows>30?4:rows>16?3:rows>8?2:1);
  let use=cols;{const hs=secs.map(s=>s.els.length+(s.title?1.4:0));const target=Math.max(Math.max(...hs),Math.ceil(hs.reduce((a,b)=>a+b,0)/cols));let n=1,h=0;for(const x of hs){if(h&&h+x>target){n++;h=x;}else h+=x;}use=Math.min(cols,n);}const cols2=use;
  m.classList.add('mega');m.style.setProperty('--cols',cols2);
  for(const s of secs){const d=document.createElement('div');d.className='msec';if(s.title){const h=document.createElement('div');h.className='mh';h.textContent=s.title;d.appendChild(h);}s.els.forEach(e=>d.appendChild(e));m.appendChild(d);}
  return cols2;}
const _smM0=showMenu;showMenu=function(items,x,y,anchor){const mega=_megaNext;_megaNext=false;const m=_smM0.apply(this,arguments);if(!mega||!m)return m;
  const f=document.activeElement&&m.contains(document.activeElement)?document.activeElement:null;megaify(m);
  /* a height-capped multi-column box flows extra columns sideways out of view (phones, short windows): fall back to one scrolling column */
  if(m.scrollWidth>m.clientWidth+2){m.style.setProperty('--cols',1);m.style.columns='auto';m.style.width=Math.min(300,innerWidth-16)+'px';}
  (f||m.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});const r=m.getBoundingClientRect();m.style.left=clamp(x,8,innerWidth-r.width-8)+'px';m.style.top=(y+r.height>innerHeight-8?Math.max(8,innerHeight-r.height-8):y)+'px';return m;};
/* a blank workspace: one empty page, no example tabs */
// New blank workspace: one empty page; optionally keeps the current diagram as a saved copy in this
// browser first (the default).
function newWorkspace(){const d=openDialog('New blank workspace',`<p style="margin:0;line-height:1.5">Starts with one empty page and no other tabs. The current diagram is replaced in this browser.</p>
  <label class="chk"><input type="checkbox" id="nwKeep" checked> Keep the current diagram as a saved copy in this browser</label>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="nwGo">Start blank</button>`,'sm');
  d.querySelector('#nwGo').onclick=()=>{if(d.querySelector('#nwKeep').checked){try{const l=libDocs();l.unshift({id:uid(),name:(doc.title||'Untitled diagram')+' (before blank workspace)',ts:Date.now(),pages:doc.pages.length,doc:JSON.stringify(doc)});LS.set('patchbay.library',JSON.stringify(l.slice(0,30)));}catch(_){}}
    const nd=newDoc();nd.title='Untitled workspace';nd.pages[0].name='Page 1';closeDialog();openDoc(nd,true);if(typeof navStack!=='undefined')navStack.length=0;try{updateBack();}catch(_){}toast('Blank workspace ready. Add a page with + when you need one.');};}
newDiagram=newWorkspace;
(function(){const fl=MENUS[0][1];MENUS[0][1]=()=>fl().map(x=>x&&x.l==='New diagram'?Object.assign({},x,{l:'New blank workspace…',a:newWorkspace}):x);})();
// Register it as a shortcut command (no default key).
try{KCMDS.push({id:'newWorkspace',g:'File',l:'New blank workspace',d:[],a:()=>newWorkspace()});KCMD.newWorkspace=KCMDS[KCMDS.length-1];rebuildKeys();}catch(_){}
/* with a single page there is nothing to switch between, so the tab bar shows only “New page” */
const _rpW0=renderPages;renderPages=function(){const r=_rpW0.apply(this,arguments);const one=doc.pages.length===1;document.body.classList.toggle('onepage',one);const b=$('#btnAddPage');b.title=one?'Add a page (this workspace has one page)':'Add page';return r;};
$('#btnAddPage').insertAdjacentHTML('beforeend','<span class="addlbl">New page</span>');
const mmCSS=document.createElement('style');mmCSS.textContent=`.menu.mega{max-width:calc(100vw - 16px);width:calc(var(--cols) * 252px + 16px);display:block;columns:var(--cols) 236px;column-gap:8px;padding:8px}
.menu.mega .msec{break-inside:avoid;padding:2px 0 6px;display:block}.menu.mega .msec+.msec{margin-top:2px}
.menu.mega .mh{padding:6px 10px 4px;border-bottom:1px solid var(--line);margin:0 6px 3px}.menu.mega button{height:auto;min-height:28px;padding-block:5px;line-height:1.3}@media (pointer:coarse){.menu.mega button{min-height:40px}}.menu.mega button .k{align-self:center}
body.onepage #pageTabs .ptab,body.onepage #pageTabs .pfold{display:none}#btnAddPage .addlbl{display:none}body.onepage #btnAddPage{width:auto;padding:0 10px 0 6px;gap:4px;display:inline-flex;align-items:center}body.onepage #btnAddPage .addlbl{display:inline;font-size:12.5px;color:var(--ink-2)}`;document.head.appendChild(mmCSS);
/* keep the bottom tool rail and the zoom box apart when the canvas column is narrow (library and inspector both open) */
function fitBottomBars(){const t=$('#tools'),z=$('#zoombox');if(!t||!z)return;t.style.left='';t.style.transform='';z.style.bottom='';
  const host=t.offsetParent;if(!host)return;const H=host.getBoundingClientRect(),T=t.getBoundingClientRect(),zr=(z.lastElementChild||z).getBoundingClientRect();
  const hit=(a,b)=>a.left<b.right+8&&a.right>b.left-8&&a.top<b.bottom&&a.bottom>b.top;if(!hit(T,zr))return;
  const room=zr.left-H.left-20;if(T.width<=room){t.style.transform='none';t.style.left=Math.max(12,Math.round((room-T.width)/2+8))+'px';}
  else z.style.bottom=Math.round(H.bottom-T.top+8)+'px';}
/* the VLAN / data legend sits bottom-left; lift it over the tool rail rather than covering tools */
function fitLegend(){const L=$('#dataLegend'),t=$('#tools');if(!L||!t)return;L.style.bottom='';if(L.offsetParent===null)return;const host=t.offsetParent;if(!host)return;
  const a=L.getBoundingClientRect(),T=t.getBoundingClientRect();if(a.left<T.right+6&&a.right>T.left-6&&a.top<T.bottom&&a.bottom>T.top)L.style.bottom=Math.round(host.getBoundingClientRect().bottom-T.top+8)+'px';}
const _fbb0=fitBottomBars;fitBottomBars=function(){_fbb0();fitLegend();};
try{const _rl0=renderLegend;renderLegend=function(){const r=_rl0.apply(this,arguments);requestAnimationFrame(fitBottomBars);return r;};}catch(_){}
try{const ro=new ResizeObserver(()=>requestAnimationFrame(fitBottomBars));['#tools','#zoombox'].forEach(s=>$(s)&&ro.observe($(s)));$('#tools')?.offsetParent&&ro.observe($('#tools').offsetParent);addEventListener('resize',fitBottomBars);setTimeout(fitBottomBars,0);}catch(_){}
/* Modal dialogs keep keyboard focus: focus moves into a dialog when it opens, Tab and Shift+Tab cycle inside it,
   and focus returns to where it was when the last dialog closes (WAI-ARIA dialog pattern). */
(function(){let back=null;
  const FOC='a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
  const topDlg=()=>{const s=[...document.querySelectorAll('.scrim')].pop();return s&&s.querySelector('.dlg');};
  const shown=el=>{if(!el.isConnected)return false;const r=el.getBoundingClientRect();if(!r.width&&!r.height)return false;for(let e=el;e&&e!==document.body;e=e.parentElement){if(e.hidden)return false;const c=getComputedStyle(e);if(c.visibility==='hidden'||c.display==='none')return false;}return true;};
  const items=d=>[...d.querySelectorAll(FOC)].filter(el=>!el.closest('details:not([open]) > :not(summary)')&&shown(el));
  const _od=openDialog;openDialog=function(){const prev=document.activeElement;const s=_od.apply(this,arguments);
    if(prev&&prev!==document.body&&!(prev.closest&&prev.closest('.scrim')))back=prev;
    requestAnimationFrame(()=>{const d=s&&s.querySelector?s.querySelector('.dlg'):topDlg();if(!d||!d.isConnected||d.contains(document.activeElement))return;
      const f=items(d).find(el=>!el.matches('[data-x]'))||d.querySelector('[data-x]');if(f)f.focus({preventScroll:true});else{d.tabIndex=-1;d.focus({preventScroll:true});}});return s;};
  const _cd=closeDialog;closeDialog=function(){const had=!!document.querySelector('.scrim');const r=_cd.apply(this,arguments);
    if(had&&!document.querySelector('.scrim')){const b=back;back=null;try{if(b&&b.isConnected&&shown(b))b.focus({preventScroll:true});else if(document.activeElement===document.body||!document.activeElement)svg.focus({preventScroll:true});}catch(_){}}return r;};   // opened from a menu that is gone: back to the canvas
  document.addEventListener('keydown',e=>{if(e.key!=='Tab'||e.altKey||e.ctrlKey||e.metaKey)return;const d=topDlg();if(!d)return;const f=items(d);if(!f.length){e.preventDefault();return;}
    const i=f.indexOf(document.activeElement);if(i<0){e.preventDefault();(e.shiftKey?f[f.length-1]:f[0]).focus();return;}
    if(!e.shiftKey&&i===f.length-1){e.preventDefault();f[0].focus();}else if(e.shiftKey&&i===0){e.preventDefault();f[f.length-1].focus();}},true);})();

/* ---------- accessibility: names for controls that only have a caption beside them, keyboard access to scrolling tables ----------
   Inspector rows are <div class="row"><span class="lbl">Fill</span><select …></div> and fields <div class="fld"><span>Label</span><input …>.
   Screen readers announced those controls without a name (axe: label, select-name, label-title-only). Every control added to the
   page gets aria-label from the caption in its row; one- or two-letter captions (X, Y, W, H) get their section title in front, and
   colour pickers say what they colour. Scrolling tables become focusable regions and empty header cells get hidden text. */
const A11Y_TXT=n=>(n.textContent||'').replace(/\s+/g,' ').trim();
// The caption a control sits beside: the row's label text, prefixed with the section title when
// the label is only one or two letters (X, Y, W, H).
function a11yCaption(el){const row=el.closest('.row,.fld,.prow,.sec,.tgrow,.row2>div,.row4>div,.chk');if(!row)return'';
  const cap=[...row.querySelectorAll(':scope > .lbl, :scope > span, :scope > label, :scope > h4, :scope > b')].find(c=>c!==el&&!c.contains(el)&&(c.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)&&/\S/.test(c.textContent));
  let t=cap?A11Y_TXT(cap):'';if(t&&t.length<=2){const h=el.closest('.sec')?.querySelector(':scope > h4');if(h)t=A11Y_TXT(h)+' '+t;}return t;}
// Give every unlabelled input, select or textarea under root an aria-label from its caption (or its
// title / placeholder), make scrolling tables focusable named regions, and give empty header cells
// hidden text. Controls that already have a label are left alone.
function a11yFix(root){if(!root||root.nodeType!==1||root instanceof SVGElement)return;
  const ctl=[...(root.matches('input,select,textarea')?[root]:[]),...root.querySelectorAll('input:not([type=hidden]),select,textarea')];
  for(const el of ctl){if(el.type==='hidden'||el.hasAttribute('aria-label')||el.hasAttribute('aria-labelledby')||el.closest('label')||(el.id&&document.querySelector(`label[for="${CSS.escape(el.id)}"]`)))continue;
    let t=a11yCaption(el);if(el.type==='color')t=(t?t+': ':'')+'custom colour';if(!t)t=el.title||el.placeholder||'';if(t)el.setAttribute('aria-label',t);}
  root.querySelectorAll('.tbl-wrap:not([tabindex])').forEach(w=>{w.tabIndex=0;w.setAttribute('role','region');const h=w.previousElementSibling;w.setAttribute('aria-label',(h&&/^H[1-6]$/.test(h.tagName)?A11Y_TXT(h):'Table')+', scrollable');});
  root.querySelectorAll('th').forEach(th=>{if(!A11Y_TXT(th)&&!th.querySelector('.sr-only'))th.insertAdjacentHTML('beforeend','<span class="sr-only">Actions</span>');});
  const vp=root.id==='vrPrev'?root:root.querySelector('#vrPrev');if(vp&&!vp.hasAttribute('tabindex'))vp.tabIndex=0;}
// Apply a11yFix to everything added to the page later (inspector re-renders, dialogs, popovers).
new MutationObserver(ms=>{const roots=new Set();for(const m of ms)for(const n of m.addedNodes)if(n.nodeType===1&&!(n instanceof SVGElement))roots.add(n);roots.forEach(a11yFix);}).observe(document.body,{childList:true,subtree:true});
a11yFix(document.body);
