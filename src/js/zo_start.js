/* ============================== THE BEGINNING OF A DIAGRAM ==============================
   People who opened the app for the first time asked "Is this mine?", because a finished example network was on screen, and later
   their own imports sat between the example pages: wrong VLAN names, false duplicate addresses, reports with foreign devices.
   So the first page is empty and belongs to the user, an empty page offers ways to begin (nothing pops up, nothing has to be
   closed), and the examples are a diagram of their own that is opened on request. */
const blankPage=p=>!p.nodes.length&&!p.edges.length;
const blankDoc=(d=doc)=>d.pages.every(blankPage);
const plainTitle=t=>!t||/^(Untitled (diagram|workspace)|Examples)$/.test(t);

/* ---- own work and the examples ---- */
// The examples, untouched, carry doc.demo. Whatever is imported or added then starts a diagram of its own; the first change
// to an example makes it the user's diagram like any other. Call leaveDemo() before pages are made.
// Examples that are on a server are somebody's diagram, whatever undo brings back.
const linked=()=>typeof srvLink==='function'&&!!srvLink();
function leaveDemo(){finishText();if(!doc.demo||linked())return false;doc=newDoc();if(typeof srvStatus==='function'){doc.uid=uid();srvStatus();}sel.clear();if(typeof navStack!=='undefined')navStack.length=0;return true;}
// An import that fails half way, or is called off, leaves the examples as they were.
function demoGuard(f){return function(){const was=doc,cur=hist.cur,back=()=>{if(was.demo&&doc!==was&&hist.cur===cur){doc=was;sel.clear();refreshAll();if(typeof srvStatus==='function')srvStatus();}};let r;
  try{r=f.apply(this,arguments);}catch(e){back();throw e;}if(r&&typeof r.then==='function')return r.then(v=>{back();return v;},e=>{back();throw e;});back();return r;};}
importText=demoGuard(importText);importFile=demoGuard(importFile);importCSV=demoGuard(importCSV);importDrawio=demoGuard(importDrawio);buildFromText=demoGuard(buildFromText);hlyBuild=demoGuard(hlyBuild);shapesFromPicture=demoGuard(shapesFromPicture);
// Pages just added to a diagram that was empty until now: the empty page goes, unless the user gave it a name, and the diagram
// takes the name of what was added. Call before commit().
function settleIn(made,name){const rest=doc.pages.filter(p=>!made.includes(p));if(!rest.every(blankPage))return;if(rest.length){const act=doc.pages[doc.active];doc.pages=doc.pages.filter(p=>made.includes(p)||!/^Page \d+$/.test(p.name)||p.parent);doc.active=Math.max(0,doc.pages.indexOf(act));}
  const t=cleanText(String(name||''),120).split('\n')[0].trim();if(t&&!/^(Page \d+|Imported \w+)$/.test(t)&&plainTitle(doc.title))doc.title=t;}
const fileTitle=name=>String(name||'').replace(/^.*[\\/]/,'').replace(/(\.visionchart)?\.[a-z0-9]{1,8}$/i,'').trim();
let demoOpening=false;
const _cmO0=commit;commit=function(){if(doc.demo&&!demoOpening&&hist.cur&&!hEq(hsnap(hist.cur),hist.cur))delete doc.demo;return _cmO0.apply(this,arguments);};
// Examples that are saved on a server have become somebody's diagram.
if(typeof srvSave==='function'){const _svO=srvSave;srvSave=function(auto){if(doc.demo&&!auto){delete doc.demo;hist.cur=hsnap(null);}return _svO.apply(this,arguments);};}
function openExamples(){const d=newDoc(),was=doc,T_=id=>TEMPLATES.find(t=>t.id===id).build();d.title='Examples';d.demo=true;try{doc=d;d.pages=['homelab','office','sensorboard','charts','attack','iso'].map(T_);d.pages[0].name='Homelab (example)';joined(...d.pages);}finally{doc=was;}
  demoOpening=true;try{replaceDoc(d,'Opened the examples');}finally{demoOpening=false;}}

/* ---- opening something else never loses what is on screen ---- */
// Nothing of the user's is in it: no shapes, and no VLANs, details, names or layers either.
const untouched=(d=doc)=>blankDoc(d)&&!(d.tagGroups||[]).some(g=>g.tags&&g.tags.length)&&!Object.keys(d.homelab||{}).length&&plainTitle(d.title)&&d.pages.every(p=>/^Page \d+$/.test(p.name)&&(p.layers||[]).length<2);
// Put the diagram on screen among the saved copies, unless there is nothing of the user's in it, or it is there or on the server as
// it is. Returns its name, '' when there was nothing to keep, or null when the list has no room.
// Copies made this way are marked. Beyond AUTO_COPIES an older state of a diagram makes room for a newer one of the SAME
// diagram (they share page ids and the name: a drawing that was opened, renamed and developed further is one of its own); the only
// copy of a diagram never goes. name: the one it has in the list, where that is not the one in the text.
const AUTO_COPIES=10,pageIds=(s,name)=>{try{const d=JSON.parse(s),t=name||d.title||'';return d.pages.map(p=>p.id+' '+t);}catch(_){return[];}};
const sameDiagram=(a,b)=>{const P=new Set(pageIds(a));return pageIds(b).some(i=>P.has(i));};
// Of a list, newest first, the entries that may go: k older states, the oldest first.
function olderStates(L,text,may,k){if(k<=0)return[];const seen=new Set(),out=[];for(const x of L){const P=pageIds(text(x),x.name);if(may(x)&&P.some(i=>seen.has(i)))out.push(x);P.forEach(i=>seen.add(i));}return out.slice(-k);}
function keepCurrent(){if(untouched()||doc.demo||linked()&&SRV.sent.get(doc.uid)===srvBody())return'';
  const name=doc.title||'Untitled diagram',s=JSON.stringify(doc),core=t=>t.replace(/"view":\{[^{}]*\},?/g,'').replace(/"active":\d+,?/,'').replace(/"uid":"[^"]*",?/,'').replace(/"title":"(?:[^"\\]|\\.)*",?/,'').replace(/,(?=\})/g,'');let l=libDocs();if(l.some(x=>x.doc&&x.name===name&&core(x.doc)===core(s)))return name;
  const e={id:uid(),name,ts:Date.now(),pages:doc.pages.length,doc:s,auto:true};l.unshift(e);const gone=olderStates(l,x=>x.doc,x=>x.auto,l.filter(x=>x.auto).length-AUTO_COPIES);l=l.filter(x=>!gone.includes(x));
  // No room: older states go first, one after the other, or the newest one would be the one that cannot be found.
  for(let more=null;l.length>30||!LS.set('patchbay.library',JSON.stringify(l));){more=more||olderStates(l,x=>x.doc,x=>x.auto&&x!==e,l.length);const x=more.pop();if(!x)return null;gone.push(x);l=l.filter(q=>q!==x);}
  // Browsers write localStorage to the disk late. The newest copies are in IndexedDB as well, for a start after a crash.
  DOCDB.keep('copy-'+e.id,s,gone.map(x=>'copy-'+x.id)).catch(()=>{});return name;}
// The same, wherever there is room: what the list cannot take goes to IndexedDB, next to the versions kept after a crash. Resolves
// to what keepCurrent returns; null: there is no room anywhere.
function keepAside(){finishText();const n=keepCurrent();if(n!==null)return Promise.resolve(n);const s=JSON.stringify(doc),name=doc.title||'Untitled diagram';return DOCDB.keep('kept-'+uid(),s).then(()=>{readAway();return name;},()=>null);}
// The diagrams that are only there, for the start page: { id: 'at' and the time, name, ts, ids }.
let keptAway=[];const readAway=()=>DOCDB.kept().then(K=>{keptAway=K.filter(k=>/^kept-/.test(k.by)).map(k=>{let d={};try{d=JSON.parse(k.s);}catch(_){}return{id:'at'+k.at,name:d.title||'Untitled diagram',ts:k.at,ids:pageIds(k.s)};}).filter(x=>x.ids.length);freshStart();}).catch(()=>{});
function openKept(at){return DOCDB.kept().then(K=>{const k=K.find(k=>k.at===at);return!!k&&replaceDoc(JSON.parse(k.s),'Opened the kept version');}).catch(()=>{toast('That copy could not be read');return false;});}
const keptText=n=>n?`. “${n}” is kept under File › Saved copies.`:n===null?'. There was no room to keep the one before: Ctrl+Z brings it back, until this window is closed.':'';
// Open d in place of the diagram on screen, which is kept first.
function replaceDoc(d,msg){const kept=keepAside();if(openDoc(d)===false)return false;if(typeof navStack!=='undefined')navStack.length=0;try{updateBack();}catch(_){}
  kept.then(n=>toast(msg+keptText(n),n===''?2600:6000));return true;}
// A saved copy opens under the name it has in the list.
function openCopy(id){const it=libDocs().find(q=>q.id===id);try{const d=JSON.parse(it.doc);d.title=it.name;return replaceDoc(d,'Opened '+it.name);}catch(_){toast('That copy could not be read');return false;}}
// On a phone there is no title to click on.
function renameDiagram(){const d=openDialog('Rename diagram',`<label class="fld"><span>Name</span><input id="rnName" type="text" value="${esc(doc.title||'')}"></label>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="rnGo">Rename</button>`,'sm'),i=d.querySelector('#rnName'),go=d.querySelector('#rnGo');i.focus();i.select();
  i.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter')go.click();});go.onclick=()=>{doc.title=i.value.trim()||'Untitled diagram';closeDialog();$('#docTitle').value=doc.title;commit();};}
DOCDB.adopt().catch(()=>{}).then(readAway);
newWorkspace=function(){const d=newDoc();d.pages[0].name='Page 1';replaceDoc(d,'New diagram');};newDiagram=newWorkspace;

/* ---- the empty page ---- */
const START_TPL=['homelab','office','rack','attack','stride','vpc'];
const startEl=document.createElement('div');startEl.id='start';startEl.hidden=true;stage.insertBefore(startEl,$('#hint'));
function startHTML(){const first=blankDoc(),online=typeof SRV!=='undefined';
  const mine=first?ownList():[];return`<h3>${first?'Start your diagram':'This page is empty'}</h3><p>${innerWidth<=900?'Open the shapes at the top left, or <b>double-tap</b> anywhere here.':'Drag a shape from the left, <b>double-click</b> anywhere here, or paste something.'}</p>
    <div class="stways"><button class="btn primary" data-st="open">Open a file…</button><button class="btn" data-st="blank">Blank page</button><button class="btn" data-st="text">Paste text or a list…</button><button class="btn" data-st="csv">Import an inventory…</button><button class="btn" data-st="tpl">All templates…</button></div>
    ${mine.length?`<div class="stmine" role="group" aria-label="Your drawings"><span>Your drawings</span>${mine.slice(0,4).map(x=>`<button class="btn" data-stc="${esc(x.id)}" title="${esc(x.name)}, ${esc(new Date(x.ts).toLocaleString())}">${esc(x.name)}</button>`).join('')}${mine.length>4?`<button class="lnk" data-st="all">All ${mine.length}…</button>`:''}</div>`:''}
    <div class="sttpl${mine.length?' few':''}" role="group" aria-label="Start from a template">${START_TPL.map(id=>{const t=TEMPLATES.find(t=>t.id===id);return t?`<button data-stt="${id}" title="${esc(t.desc)}"><span class="stpic" aria-hidden="true"></span><b>${esc(t.name.replace(/ \(.*/,''))}</b></button>`:'';}).join('')}</div>
    <p class="stfoot">${online?'It is kept in this browser as you draw. File › Save on the server keeps it there, with its history.':'Everything stays on this computer: no account, nothing is sent. It is saved in this browser as you draw.'} <button class="lnk" data-st="demo">Look at finished examples</button></p>`;}
let _startFor=null;
// What was drawn before: of every diagram the newest copy, wherever it is kept. A state from before it had a name is no diagram of its own.
function ownList(){const seen=new Set(),L=[...libDocs().map(x=>({id:x.id,name:x.name,ts:+x.ts||0,ids:pageIds(x.doc,x.name)})),...keptAway].sort((a,b)=>b.ts-a.ts);
  return L.filter(x=>{const bare=x.ids.map(i=>i.split(' ')[0]),old=x.ids.some(i=>seen.has(i))||plainTitle(x.name)&&bare.some(i=>seen.has(i));[...x.ids,...bare].forEach(i=>seen.add(i));return x.ids.length&&!old;});}
// The list has changed while the start page is open.
function freshStart(){if(!startEl.hidden){_startFor=null;syncStart();}}
// Pages on which somebody chose to start with nothing.
const plainPages=new Set();
// Shown while the page is empty and nothing else is going on; it takes no clicks away from the page except on its buttons.
function syncStart(){const p=pg(),on=!!p&&blankPage(p)&&!plainPages.has(p.id)&&!presenting&&tool==='select'&&!ui.editing&&!ui.drawBox&&!ui.preview&&!$('#quick');if(on&&(startEl.hidden||_startFor!==p.id+blankDoc())){_startFor=p.id+blankDoc();startEl.innerHTML=startHTML();fillThumbs();}const came=on&&startEl.hidden;startEl.hidden=!on;document.body.classList.toggle('starting',on);if(came||on&&_startFit!==_startFor)fitStart();}
// Nothing of it may lie under the tools, the zoom buttons or the way back to another page, whatever the window and the size of the text.
// It takes the room between them, and as long as that is too little it does without: large pictures, the second row of them, all
// of them, the sentence at the top, and at last everything but two buttons (the rest is in the File menu).
const START_LESS=['small','onerow','nopics','brief','bare'];let _startFit=null;
function fitStart(){if(startEl.hidden)return;_startFit=_startFor;const S=stage.getBoundingClientRect(),c=startEl.classList;c.remove(...START_LESS);
  const w=Math.min(640,S.width-32),l=S.left+(S.width-w)/2-4,r=l+w+8,inWay=L=>L.map(s=>$(s)).filter(Boolean).map(e=>e.getBoundingClientRect()).filter(b=>b.width&&b.left<r&&b.right>l);
  const top=Math.max(S.top,...inWay(['#rulerT','#crumbs','#drillBack']).map(b=>b.bottom))-S.top,end=S.bottom-Math.min(S.bottom,...inWay(['#tools','#zoombox .zoomrow']).map(b=>b.top));
  const place=gap=>{startEl.style.top=Math.round(top+gap)+'px';startEl.style.bottom=Math.round(end+gap)+'px';},fits=()=>{const L=[...startEl.children].filter(e=>e.offsetParent);return L[L.length-1].getBoundingClientRect().bottom-L[0].getBoundingClientRect().top<=startEl.clientHeight;};
  place(8);for(const k of START_LESS){if(fits())return;c.add(k);}if(!fits())place(1);}
const _fbO1=fitBottomBars;fitBottomBars=function(){_fbO1();fitStart();};window.addEventListener('resize',fitStart);try{document.fonts.addEventListener('loadingdone',fitStart);}catch(_){}
// The pictures are drawn one by one after the page is there, so that the start stays quick.
function fillThumbs(){const todo=[...startEl.querySelectorAll('[data-stt]')];const next=()=>{const b=todo.shift();if(!b||!b.isConnected)return;const t=TEMPLATES.find(t=>t.id===b.dataset.stt);try{b.querySelector('.stpic').innerHTML=thumb(t);}catch(_){}setTimeout(next,0);};setTimeout(next,30);}
function addTemplate(t,how){const own=leaveDemo(),p=t.build();if(how==='replace'&&!own){p.id=pg().id;p.view=pg().view;doc.pages[doc.active]=p;}else{doc.pages.push(p);doc.active=doc.pages.length-1;}sel.clear();joined(p);settleIn([p],t.name.replace(/ \(.*/,''));commit();refreshAll();requestAnimationFrame(()=>fit());toast(t.name+' added');}
startEl.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(!blankPage(pg())){syncStart();return;}   // never over a page that has something on it
  if(b.dataset.stc){const at=/^at(\d+)$/.exec(b.dataset.stc);if(at)openKept(+at[1]);else openCopy(b.dataset.stc);return;}if(b.dataset.stt){addTemplate(TEMPLATES.find(t=>t.id===b.dataset.stt),'replace');try{svg.focus({preventScroll:true});}catch(_){}return;}
  ({blank:()=>{plainPages.add(pg().id);syncStart();toCanvas();},all:()=>openSaved(),open:()=>fileAny.click(),text:()=>openFromText(),csv:()=>openImportCSV(),tpl:()=>openTemplates(),demo:()=>openExamples()})[b.dataset.st]();});
// With the change itself, not with the next frame: a slow browser must not leave the panel lying on a drawing.
const _cmO1=commit;commit=function(){const r=_cmO1.apply(this,arguments);syncStart();return r;};
const _rdO1=render;render=function(){const r=_rdO1.apply(this,arguments);syncStart();return r;};
const _rsO1=renderSome;renderSome=function(){const r=_rsO1.apply(this,arguments);syncStart();return r;};
const _oqO1=openQuick;openQuick=function(){const r=_oqO1.apply(this,arguments);syncStart();return r;};
const _cfO1=closeFloating;closeFloating=function(){const r=_cfO1.apply(this,arguments);syncStart();return r;};
const _stO1=setTool;setTool=function(){const r=_stO1.apply(this,arguments);syncStart();return r;};
/* ---- the tab of the page on screen is always in full view ---- */
function fitTabs(){const t=$('#pageTabs'),c=document.body.classList;if(!t||!t.clientWidth)return;c.remove('tabsfirst','tabsfirst2');if(t.scrollWidth>t.clientWidth+1)c.add('tabsfirst');if(t.scrollWidth>t.clientWidth+1)c.add('tabsfirst2');
  const a=t.querySelector('.ptab.active')||t.querySelector('.ptab.grp-open');if(!a)return;const r=a.getBoundingClientRect(),q=t.getBoundingClientRect();if(r.left<q.left+4)t.scrollLeft-=q.left-r.left+24;else if(r.right>q.right-4)t.scrollLeft+=Math.min(r.right-q.right+24,r.left-q.left);}
const _rpO1=renderPages;renderPages=function(){afterPress('#pagebar,#subTabs,#crumbs',()=>{_rpO1();requestAnimationFrame(fitTabs);});};window.addEventListener('resize',fitTabs);

/* ---- a drawing that was fitted stays fitted ---- */
// When a panel comes or goes beside a drawing that nobody has moved since it was fitted, it is fitted again. And a page that is
// opened for the first time and does not fit the window is shown whole.
let lastFit=null;const _fitO1=fit;fit=function(){const r=_fitO1.apply(this,arguments),v=pg().view;lastFit=arguments[0]?null:{id:pg().id,x:v.x,y:v.y,z:v.z};return r;};
const stillFits=()=>{const v=pg().view;return!!lastFit&&lastFit.id===pg().id&&lastFit.x===v.x&&lastFit.y===v.y&&lastFit.z===v.z;};
const refit=f=>function(){const was=innerWidth>900&&stillFits()&&!blankPage(pg()),w=stage.clientWidth,r=f.apply(this,arguments);if(was&&stage.clientWidth!==w)fit();return r;};
openPanel=refit(openPanel);closePanel=refit(closePanel);
const beenOn=new Set(),_swO1=switchPage;switchPage=function(){beenOn.add(pg().id);const r=_swO1.apply(this,arguments),p=pg(),v=p.view;if(!beenOn.has(p.id)&&v.x===80&&v.y===60&&v.z===1){const b=pageBounds(p);if(b&&(b.x+80<0||b.y+60<0||b.x+b.w+80>stage.clientWidth||b.y+b.h+60>stage.clientHeight))fit();}beenOn.add(p.id);return r;};

const startCSS=document.createElement('style');startCSS.textContent=`#start{position:absolute;left:0;right:0;top:44px;bottom:84px;z-index:3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:0 16px;text-align:center;pointer-events:none;color:var(--ink-2);overflow:hidden}#start[hidden]{display:none}
#start>*{max-width:640px;margin:0}#start h3{font-family:var(--f-cond);font-weight:600;font-size:22px;color:var(--ink)}#start p{font-size:14px;line-height:1.5}#start b{color:var(--ink)}#start button{pointer-events:auto}
.stways{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.nogap .stways>*,.nogap .sttpl>*{margin:4px}.nogap #start>*{margin-bottom:12px}
.stmine{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;font-size:13px}.stmine>span{color:var(--ink-2)}.stmine .btn{display:inline-block;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nogap .stmine>*{margin:4px}.sttpl.few button:nth-child(n+4){display:none}@media (max-width:600px){.sttpl.few button:nth-child(n+3){display:none}}
.sttpl{display:grid;grid-template-columns:repeat(3,minmax(0,196px));gap:10px;width:100%;justify-content:center}.sttpl button{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:10px;background:var(--panel);padding:6px 6px 8px;cursor:pointer;color:var(--ink);font-size:13px;text-align:center}
.sttpl button:hover,.sttpl button:focus-visible{border-color:var(--accent)}.stpic{display:block;height:84px;border-radius:6px;background:var(--canvas);margin-bottom:6px;overflow:hidden}.stpic svg{width:100%;height:100%;pointer-events:none}.sttpl b{font-weight:500}
#start .stfoot{font-size:12.5px}#start .lnk{border:0;background:none;padding:2px 4px;color:var(--accent-text,var(--accent));text-decoration:underline;cursor:pointer;font:inherit}
body.starting #hint,body.starting #minimap{display:none}@media (max-width:600px){.sttpl{grid-template-columns:repeat(2,minmax(0,160px))}.sttpl button:nth-child(n+5){display:none}.stpic{height:56px}}
/* fitStart(): the less room, the less is shown */
#start.small{gap:8px}#start.small .stpic{height:56px}#start.onerow .sttpl button:nth-child(n+4){display:none}@media (max-width:600px){#start.onerow .sttpl button:nth-child(n+3){display:none}}#start.nopics .sttpl{display:none}
#start.brief p:not(.stfoot){display:none}#start.bare h3,#start.bare p,#start.bare .stmine,#start.bare [data-st=blank],#start.bare [data-st=text],#start.bare [data-st=csv]{display:none}`;document.head.appendChild(startCSS);
