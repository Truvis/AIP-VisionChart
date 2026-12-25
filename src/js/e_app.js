/*
 * e_app.js — the editor: rendering loop, undo history, autosave, view, selection and all
 * pointer / keyboard interaction on the canvas
 *
 * Canvas structure (see html/body.html): one <svg id="svg"> holding a viewport group #vp that is
 * translated and scaled by the page view; inside it the layers gContainers, gEdges, gNodes and gOv
 * (overlay: selection, handles, guides, previews; never hit-tested).
 *
 * Rendering is batched into one requestAnimationFrame, and each caller asks for as little as it
 * needs: requestRender() rebuilds the page's markup from the model and replaces the elements whose
 * markup changed; requestRender(ids) does that for a few moved items and their connectors;
 * requestView() only moves the viewport (pan and zoom); requestOverlay() redraws selection chrome.
 *
 * Model changes follow one rule: mutate doc, then call commit(). commit() records an undo step
 * (only if something actually changed), schedules an autosave and updates the undo buttons.
 *
 * Pointer handling is a small state machine: pointerdown classifies what was hit and stores an
 * operation in `op` (pan, marquee, move, resize, rotate, connect, waypoint, draw, place, pinch…);
 * pointermove starts the drag once it passes a small threshold (beginDrag) and then updates it
 * (dragTo); pointerup finishes and commits. Mouse, pen and touch share the same path; touch adds
 * long-press for the context menu and two-finger pinch / pan.
 */
/* ============================== EDITOR: render loop, history, interaction ============================== */
const svg=$('#svg'),vpG=$('#vp'),gCont=$('#gContainers'),gEdges=$('#gEdges'),gNodes=$('#gNodes'),gOv=$('#gOverlay'),stage=$('#stage');
// The overlay never takes pointer events: hits go through to the shapes, and handles are found by
// their data-h attribute in hitTest instead.
gOv.setAttribute('pointer-events','none');
// Coalesce redraw requests into one animation frame (many model edits, one render). A request for the
// whole page wins over requests for single items, which win over a view change.
let rq=0,rqAll=false,rqIds=null;
const rqFlush=()=>{rq=0;const all=rqAll,ids=rqIds;rqAll=false;rqIds=null;if(all)render();else if(ids)renderSome(ids);else renderView();};
// requestRender(): the whole page. requestRender(ids), with an array or Set: only these items and the
// connectors attached to them, for the frames of a drag.
const requestRender=ids=>{if(Array.isArray(ids)||ids instanceof Set){if(!rqAll){rqIds=rqIds||new Set();for(const i of ids)rqIds.add(i);}}else rqAll=true;if(!rq)rq=requestAnimationFrame(rqFlush);};
// Pan and zoom: nothing on the page changed, only the viewport moves.
const requestView=()=>{if(!rq)rq=requestAnimationFrame(rqFlush);};
let rqo=0;const requestOverlay=()=>{if(!rqo)rqo=requestAnimationFrame(()=>{rqo=0;renderOverlay();});};

// Apply the page's pan / zoom (view.x, view.y in screen px, view.z scale) to the viewport group.
function applyView(){const v=pg().view;vpG.setAttribute('transform',`translate(${r1(v.x)} ${r1(v.y)}) scale(${v.z})`);$('#zoomPct').textContent=Math.round(v.z*100)+'%';
  const bg=pg().settings.bg;$('#bgRect').style.fill=bg&&bg!=='auto'?bg:'var(--canvas-ui,var(--canvas))';updateGrid();}
// Background grid as an SVG <pattern> in screen-aligned user space: square (minor lines only when
// they would be at least 7 px apart, major every 5 cells), dotted, isometric or none.
function updateGrid(){
  const s=pg().settings,v=pg().view,g=s.gridSize||20,z=v.z;const sw=r1(1/z*100)/100;let pat='';
  const tf=`patternTransform="translate(${r1(v.x)} ${r1(v.y)}) scale(${z})"`;
  if(s.grid==='square'){const M=g*5;let minor='';if(g*z>=7){for(let i=1;i<5;i++)minor+=`M${i*g} 0V${M}M0 ${i*g}H${M}`;}
    pat=`<pattern id="gridPat" patternUnits="userSpaceOnUse" width="${M}" height="${M}" ${tf}>${minor?`<path d="${minor}" style="fill:none;stroke:var(--grid);stroke-width:${sw}"/>`:''}<path d="M0 0H${M}M0 0V${M}" style="fill:none;stroke:var(--grid-major);stroke-width:${sw}"/></pattern>`;}
  else if(s.grid==='dots'){const gg=g*z<7?g*5:g;pat=`<pattern id="gridPat" patternUnits="userSpaceOnUse" width="${gg}" height="${gg}" ${tf}><circle cx="0" cy="0" r="${r1(1.3/z*100)/100}" style="fill:var(--grid-major)"/><circle cx="${gg}" cy="0" r="${r1(1.3/z*100)/100}" style="fill:var(--grid-major)"/><circle cx="0" cy="${gg}" r="${r1(1.3/z*100)/100}" style="fill:var(--grid-major)"/><circle cx="${gg}" cy="${gg}" r="${r1(1.3/z*100)/100}" style="fill:var(--grid-major)"/></pattern>`;}
  else if(s.grid==='iso'){const W=g*2,H=g;pat=`<pattern id="gridPat" patternUnits="userSpaceOnUse" width="${W}" height="${H}" ${tf}><path d="M0 0L${W} ${H}M0 ${H}L${W} 0M-${W} 0L${W} ${H*2}" style="fill:none;stroke:var(--grid-major);stroke-width:${sw}"/></pattern>`;}
  $('#defs').innerHTML=pat;$('#gridRect').style.display=s.grid==='none'?'none':'';
}
// The elements on the canvas, per layer: item id -> { h: its markup, el: its element }. Parsing SVG and
// laying out its text is by far the slowest part of a redraw, so an element is kept for as long as its
// markup stays the same.
const drawn={cont:new Map(),edges:new Map(),nodes:new Map()};
const parseG=document.createElementNS('http://www.w3.org/2000/svg','g');
// Turn a list of markup strings into elements (one string = one root element; '' = nothing drawn).
function parseItems(list){parseG.innerHTML=list.map(x=>x[1]).join('');const want=list.reduce((a,x)=>a+(x[1]?1:0),0);
  if(parseG.children.length!==want)parseG.innerHTML=list.map(x=>x[1]?`<g>${x[1]}</g>`:'').join('');   // a wrapper returned several roots
  const els=[...parseG.children];let i=0;return list.map(x=>x[1]?els[i++]:null);}
// Make layer group g show exactly items ([id, markup] in drawing order): new and changed items are
// parsed in one go, the others keep their element.
function patchLayer(g,map,items){const next=new Map(),fresh=[];
  for(const it of items){let k=it[0];while(next.has(k))k+='~';const old=map.get(k);if(old&&old.h===it[1])next.set(k,old);else{next.set(k,null);fresh.push([k,it[1]]);}}
  for(const[k,o]of map)if(o.el&&!next.get(k)&&!next.has(k))o.el.remove();
  if(fresh.length){const els=parseItems(fresh);fresh.forEach(([k,h],i)=>{const old=map.get(k),el=els[i];if(old&&old.el){if(el)old.el.replaceWith(el);else old.el.remove();}next.set(k,{h,el});});}
  let at=g.firstChild;for(const o of next.values()){if(!o.el)continue;if(o.el===at)at=at.nextSibling;else g.insertBefore(o.el,at);}
  map.clear();for(const[k,o]of next)map.set(k,o);}
// Full redraw of the active page, then everything that depends on it (overlay, minimap, status
// bar, and renderExtras from later modules when defined).
function render(){_canvas=null;canvasRect();
  docRev++;const p=pg();if(_cables.doc!==doc||!_cables.pages.has(p.id))noteCables(p);applyView();const sp=sceneItems(p,false,p.view.z);patchLayer(gCont,drawn.cont,sp.cont);patchLayer(gEdges,drawn.edges,sp.edges);patchLayer(gNodes,drawn.nodes,sp.nodes);
  _mmDirty=true;for(const f of[renderOverlay,renderMinimap,updateStatus,typeof renderExtras==='function'?renderExtras:null])try{if(f)f();}catch(err){console.warn(err);}   // the drawing itself stays usable
}
// Redraw only the given items and the connectors attached to them. Used while dragging; what depends
// on the rest of the page (VLAN colours from the zone a shape is over, legend, overview map) catches
// up with the full redraw when the drag ends. Line jumps depend on every connector, so pages that
// show them are redrawn in full.
function renderSome(ids){const p=pg();if(p.settings.jumps||ids.size>p.nodes.length/2){render();return;}applyView();_ends.p=null;const cont=[],nodes=[],edges=[];
  for(const id of ids){const n=nodeById(id,p);if(n&&visible(n,p))(n.kind==='container'?cont:nodes).push([id,itemMarkup(n,p,false)]);}
  for(const e of p.edges)if((ids.has(e.id)||(e.s.id&&ids.has(e.s.id))||(e.t.id&&ids.has(e.t.id)))&&visible(e,p))edges.push([e.id,itemMarkup(e,p,false,p.view.z)]);
  for(const[map,list]of[[drawn.cont,cont],[drawn.edges,edges],[drawn.nodes,nodes]]){const ch=list.filter(([k,h])=>map.has(k)&&map.get(k).h!==h);if(!ch.length)continue;const els=parseItems(ch);ch.forEach(([k,h],i)=>{const o=map.get(k);if(o.el&&els[i])o.el.replaceWith(els[i]);else{requestRender();return;}map.set(k,{h,el:els[i]});});}
  renderOverlay();}
// Where the canvas is and whether the overview map is on screen. Asking the browser right after the content has
// moved makes it lay out the whole page first (40 ms per frame with 1000 shapes in WebKit), so the answer is
// kept until something can have changed it.
let _canvas=null;const canvasRect=()=>{if(!_canvas){const r=svg.getBoundingClientRect();_canvas={left:r.left,top:r.top,width:r.width,height:r.height,map:$('#minimap').offsetParent!==null};}return _canvas;};
{const o=new ResizeObserver(()=>{_canvas=null;});o.observe(stage);o.observe($('#minimap'));}
// While a large page moves, labels are drawn without their outline, and not at all when they are too small to
// read anyway: text is most of the work. Back to normal a moment after the last move.
let _calmT=0;function whileMoving(){const p=pg();if(p.nodes.length<300)return;svg.classList.add('moving');svg.classList.toggle('far',p.view.z<.35);clearTimeout(_calmT);_calmT=setTimeout(()=>svg.classList.remove('moving','far'),160);}
// The viewport moved: transform, grid, selection chrome (constant screen size), the overview map's
// frame and the rulers.
function renderView(){canvasRect();whileMoving();applyView();renderOverlay();renderMinimap();if(typeof drawRulers==='function')drawRulers();}

/* ---------- history & persistence ---------- */
const hist={undo:[],redo:[],cur:null};
// Plain JSON of the document without view state (views change on every pan and are not undoable).
const snap=()=>JSON.stringify(doc,(k,v)=>k==='view'?undefined:v);
/* Undo history with structural sharing. An entry holds JSON strings: the document and each page with their pages / nodes /
   edges left as empty arrays (so key order survives a restore), plus one string per node and per edge. A string equal to
   the one in the previous entry is replaced by that same string, so an unchanged shape costs a pointer per step instead of
   a copy, and any string over 32 KB (pictures as data: URLs) is kept once and referenced by a token. Before this, 200 edits
   of a 3.5 MB document held ~660 MB, and 50 edits beside a 10 MB traced photo held 1.3 GB. */
/* the token starts with a private-use character, which JSON.stringify leaves as it is (a control character would come out
   escaped as \u0000 and never be found again by the pruning scan) */
const HTAG='\uE000vc'+Math.random().toString(36).slice(2,8)+':',HBIG=new Map(),HREF=new Map();let hbigN=0;
// JSON.stringify replacer for history entries: drops view state and swaps any string over 32 KB
// (images as data: URLs) for a token, keeping the real string once in HBIG / HREF.
function hrep(k,v){if(k==='view')return undefined;if(typeof v==='string'&&v.length>32768){let id=HBIG.get(v);if(id===undefined){id=HTAG+(hbigN++);HBIG.set(v,id);HREF.set(id,v);}return id;}return v;}
// JSON.parse reviver: turns a token back into the stored big string.
const hrev=(k,v)=>typeof v==='string'&&v.charCodeAt(0)===0xE000&&v.startsWith(HTAG)?(HREF.get(v)??v):v;
// Build a history entry for the current document, reusing every string that is unchanged since
// the previous entry (prev), so unchanged nodes cost a pointer instead of a copy.
function hsnap(prev){prev=prev&&typeof prev==='object'?prev:null;const keep=(s,old)=>old!==undefined&&old===s?old:s;
  // Document-level JSON with pages emptied (pages are stored separately below).
  // Which page is open is kept beside it: switching pages is not a change.
  const dh=JSON.stringify(doc,function(k,v){return this===doc&&k==='pages'?[]:this===doc&&k==='active'?0:hrep(k,v);});const pp=new Map((prev?prev.P:[]).map(e=>[e.id,e]));
  // Per page: the page JSON without its nodes and edges, then one JSON string per node and per edge
  // (id list plus string list), each reused from the previous entry when identical.
  const P=doc.pages.map(p=>{const o=pp.get(p.id);const ph=JSON.stringify(p,function(k,v){return this===p&&(k==='nodes'||k==='edges')?[]:hrep(k,v);});
    const part=(arr,oi,os)=>{const m=new Map();if(oi)for(let i=0;i<oi.length;i++)m.set(oi[i],os[i]);const ids=[],strs=[];for(const x of arr||[]){const t=JSON.stringify(x,hrep);ids.push(x&&x.id);strs.push(keep(t,m.get(x&&x.id)));}return[ids,strs];};
    const[Ni,N]=part(p.nodes,o&&o.Ni,o&&o.N),[Ei,E]=part(p.edges,o&&o.Ei,o&&o.E);return{id:p.id,h:keep(ph,o&&o.h),Ni,N,Ei,E};});
  return{h:keep(dh,prev&&prev.h),P,a:doc.active};}
// True when two history entries describe the same document (used to skip no-op commits).
function hEq(a,b){if(a===b)return true;if(!a||!b)return false;if(typeof a==='string'||typeof b==='string')return histJSON(a)===histJSON(b);
  return a.h===b.h&&a.P.length===b.P.length&&a.P.every((e,i)=>hSamePage(e,b.P[i]));}
function hSamePage(e,f){const same=(x,y)=>x.length===y.length&&x.every((s,i)=>s===y[i]);return e.id===f.id&&e.h===f.h&&same(e.N,f.N)&&same(e.E,f.E);}
// Rebuild a document object from a history entry (inverse of hsnap).
function hdoc(e){if(typeof e==='string')return JSON.parse(e);const d=JSON.parse(e.h,hrev);d.active=e.a||0;d.pages=e.P.map(x=>{const p=JSON.parse(x.h,hrev);p.nodes=x.N.map(s=>JSON.parse(s,hrev));p.edges=x.E.map(s=>JSON.parse(s,hrev));return p;});return d;}
function histJSON(e){return typeof e==='string'?e:JSON.stringify(hdoc(e),(k,v)=>k==='view'?undefined:v);}
/* pictures no step refers to any more are let go */
// Forget big strings that no history entry references any more (for example a deleted photo once
// its last undo step has fallen off the end). Runs every 25 commits.
function hprune(){if(!HREF.size)return;const live=new Set();const scan=e=>{if(!e||typeof e!=='object')return;const look=s=>{let i=s.indexOf(HTAG);while(i>=0){const j=s.indexOf('"',i);live.add(s.slice(i,j));i=s.indexOf(HTAG,j);}};look(e.h);for(const x of e.P){look(x.h);x.N.forEach(look);x.E.forEach(look);}};
  [hist.cur,...hist.undo,...hist.redo].forEach(scan);for(const[id,v]of[...HREF]){if(!live.has(id)){HREF.delete(id);HBIG.delete(v);}}}
let hpruneN=0;
// Record an undo step if the document changed. History keeps the 200 most recent steps; a new
// change clears the redo stack.
function commit(){docRev++;tidyCables();freshRoutes();const s=hsnap(hist.cur);if(hEq(s,hist.cur))return;if(hist.cur)hist.undo.push(hist.cur);if(hist.undo.length>200)hist.undo.shift();hist.redo=[];hist.cur=s;if(++hpruneN%25===0)hprune();scheduleSave();updateUndo();}
// Make a history entry the live document, keeping each page's current view (undo should not jump
// the camera around) and the open page. from: the entry being left; if what changed is on another page,
// that page is shown, so undo never changes something out of sight.
function restore(s,from){const views={},here=pg().id;doc.pages.forEach(p=>views[p.id]=p.view);const d=hdoc(s);d.pages.forEach(p=>p.view=views[p.id]||{x:80,y:60,z:1});doc=d;
  let at=d.pages.findIndex(p=>p.id===here);if(at<0)at=clamp(d.active,0,d.pages.length-1);else if(from&&from.P&&s.P){const old=new Map(from.P.map(x=>[x.id,x]));const moved=x=>!old.has(x.id)||!hSamePage(old.get(x.id),x);if(!moved(s.P[at])){const k=s.P.findIndex(moved);if(k>=0)at=k;}}doc.active=at;cleanSel();refreshAll();scheduleSave();}
function undo(){if(settle())return;if(!hist.undo.length)return;const was=hist.cur;hist.redo.push(was);hist.cur=hist.undo.pop();restore(hist.cur,was);updateUndo();toast('Undone');}
function redo(){if(settle())return;if(!hist.redo.length)return;const was=hist.cur;hist.undo.push(was);hist.cur=hist.redo.pop();restore(hist.cur,was);updateUndo();}
// Before undo or redo: a drag in progress is cancelled (that is the undo then: returns true), and an arrow-key
// move that is still waiting for more presses becomes a step of its own.
function settle(){if(op){const dragging=op.moved&&op.type!=='pan'&&op.type!=='pinch';abortOp();if(dragging)return true;}nudgeDone();return false;}
function updateUndo(){$('#btnUndo').disabled=!hist.undo.length;$('#btnRedo').disabled=!hist.redo.length;}
let saveT=0;
// Autosave half a second after the last change.
function scheduleSave(){clearTimeout(saveT);saveT=setTimeout(()=>{saveT=0;saveLocal();},500);}
// Leaving or hiding the page inside that half second must not lose the change: save at once.
const flushSave=()=>{if(!saveT)return;clearTimeout(saveT);saveT=0;saveLocal();};
window.addEventListener('pagehide',flushSave);
// Work that could not be stored anywhere would be gone without a word: let the browser ask first.
// The same while a diagram too big for localStorage is still being written: that takes longer than closing the page.
let writing=0,nowhere=()=>saveWarned||writing>0;window.addEventListener('beforeunload',e=>{flushSave();if(nowhere()){e.preventDefault();e.returnValue='';}});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushSave();});
/* Autosave. localStorage holds a few MB; a document past that (a traced photo, a big picture) goes to IndexedDB and
   localStorage keeps only a pointer, so it still comes back after a reload. If neither can take it, the status bar says so
   and a toast says it once.
   Smaller documents go to both. localStorage is written at once, which counts when the page is closed, but the browser
   puts it on the disk late: Chromium at most 60 times an hour, so after a crash the work of minutes was missing.
   IndexedDB is on the disk within moments. patchbay.at and the entry "at" tell which of the two is newer at the start. */
// IndexedDB fallback store for diagrams too big for localStorage (one object store, one key).
// Every call returns a promise; failures reject rather than throw.
const DOCDB={db:null,open(){return new Promise((res,rej)=>{if(this.db)return res(this.db);let rq;try{rq=indexedDB.open('visionchart-doc',1);}catch(e){return rej(e);}
    rq.onupgradeneeded=()=>{try{rq.result.createObjectStore('doc');}catch(_){}};rq.onsuccess=()=>{this.db=rq.result;res(this.db);};rq.onerror=()=>rej(rq.error||new Error('IndexedDB unavailable'));rq.onblocked=()=>rej(new Error('IndexedDB blocked'));});},
  async tx(mode,f){const db=await this.open();return new Promise((res,rej)=>{let out;const t=db.transaction('doc',mode,{durability:'strict'});const st=t.objectStore('doc');const r=f(st);if(r)r.onsuccess=()=>{out=r.result;};t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error||new Error('IndexedDB error'));t.onabort=()=>rej(t.error||new Error('IndexedDB aborted'));});},
  put(s,at=0){return this.tx('readwrite',st=>{st.put(at,'at');return st.put(s,'current');});},get(){return this.tx('readonly',st=>st.get('current'));},at(){return this.tx('readonly',st=>st.get('at'));},
  // Versions that another tab has replaced, newest first: { by: the tab, at, s }. s null: take what is stored here.
  kept(){return this.tx('readonly',st=>st.get('kept')).then(l=>Array.isArray(l)?l:[]);},drop(at){return this.tx('readwrite',st=>{const g=st.get('kept');g.onsuccess=()=>st.put((g.result||[]).filter(k=>k.at!==at),'kept');});},
  keep(by,s){return this.tx('readwrite',st=>{const add=s=>{if(typeof s!=='string')return;const g=st.get('kept');g.onsuccess=()=>{let room=6e7;const now=Date.now();st.put([{by,at:now,s},...(Array.isArray(g.result)?g.result:[]).filter(k=>k.by!==by&&k.at>now-30*864e5)].slice(0,5).filter((k,i)=>(room-=k.s.length)>0||!i),'kept');};};if(s!=null)add(s);else{const c=st.get('current');c.onsuccess=()=>add(c.result);}});}};
// docInIdb: the current save lives in IndexedDB. saveSeq makes sure only the newest save reports
// its result. restoring blocks saves while a big document is being read back at start-up.
let docInIdb=false,saveWarned=false,saveSeq=0,restoring=false;
// Autosave. Try localStorage first (synchronous, survives most clean-ups); if that fails because
// of the quota, store the document in IndexedDB and leave a small pointer in localStorage so the
// next start knows where to look. If both fail, say so once in a toast.
// ownDoc: what this tab found at the start or stored last, to recognise what another tab has stored.
let ownDoc=LS.get('patchbay.doc'),savedAt=0;const TAB=uid();
function saveLocal(){if(restoring)return;const s=JSON.stringify(doc);const at=savedAt=Math.max(Date.now(),savedAt+1,(+LS.get('patchbay.at')||0)+1);
  // Another tab has stored its version in between: this save replaces it, so it is put aside.
  const there=LS.get('patchbay.doc');if(there&&there!==ownDoc&&there!==s){let p=null;if(there.length<300)try{p=JSON.parse(there);}catch(_){}DOCDB.keep(LS.get('patchbay.by')||'?',p&&p.idb?null:there).catch(()=>{});}
  const when=new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});const seq=++saveSeq;
  // Fits in localStorage: done, and a copy goes to IndexedDB.
  if(LS.set('patchbay.doc',s)){LS.set('patchbay.at',String(at));LS.set('patchbay.by',TAB);ownDoc=s;$('#stSave').textContent=`Saved in this browser ${when}`;saveWarned=false;docInIdb=false;DOCDB.put(s,at).catch(()=>{});return;}
  $('#stSave').textContent='Saving…';
  // Too big: write to IndexedDB, then replace the localStorage copy with a pointer
  // { app, idb:1, ts, bytes }.
  writing++;DOCDB.put(s,at).finally(()=>{writing--;}).then(()=>{if(seq!==saveSeq)return;docInIdb=true;
      ownDoc=JSON.stringify({app:'patchbay',idb:1,ts:Date.now(),bytes:s.length});LS.set('patchbay.doc',ownDoc);LS.set('patchbay.at',String(at));LS.set('patchbay.by',TAB);$('#stSave').textContent=`Saved in this browser ${when}`;saveWarned=false;})
    .catch(()=>{if(seq!==saveSeq)return;$('#stSave').textContent='Not saved: too big for this browser’s storage';
      if(!saveWarned){saveWarned=true;toast('This diagram is too big to keep in this browser. Use File › Export & download… to keep it as a file.',9000);}});}
// Two tabs of the same browser share one autosave, so the last one to save wins. When another tab
// saves, say so once and offer to load its version; the user can also keep working here and save again.
// Safari also reports what this very page stored just before it was reloaded, so what counts is what is stored now.
let otherTabTold=false;
window.addEventListener('storage',e=>{if(e.key!=='patchbay.doc'||!e.newValue||otherTabTold||restoring||LS.get('patchbay.doc')===ownDoc)return;otherTabTold=true;
  whenFree(()=>confirmBox('This diagram was changed in another tab','Both tabs save to the same place, so the last change wins. Load the other tab’s version here, or cancel to keep this one. This version stays in Undo, and a version that the other tab replaces is kept under File › Open a saved copy.','Load the other version',()=>{otherTabTold=false;const load=s=>{try{const d=JSON.parse(s);ownDoc=LS.get('patchbay.doc');if(d&&d.app==='patchbay'&&d.pages&&d.pages.length)openDoc(d,true);}catch(_){toast('The other version could not be read');}};let p=null;try{p=JSON.parse(LS.get('patchbay.doc')||'null');}catch(_){}if(p&&p.idb)DOCDB.get().then(load).catch(()=>toast('The other version could not be read'));else load(LS.get('patchbay.doc'));}));});
// Drop selected ids that no longer exist (after undo, delete, page switch).
function cleanSel(){for(const id of [...sel])if(!nodeById(id)&&!edgeById(id))sel.delete(id);}

/* ---------- coordinates & snapping ---------- */
// Screen (client) coordinates to page coordinates and back.
function toWorld(cx,cy){const r=svg.getBoundingClientRect(),v=pg().view;return{x:(cx-r.left-v.x)/v.z,y:(cy-r.top-v.y)/v.z};}
function toScreen(x,y){const r=svg.getBoundingClientRect(),v=pg().view;return{x:r.left+v.x+x*v.z,y:r.top+v.y+y*v.z};}
// Snap one coordinate to half the grid size (when snapping is on and the grid is not isometric).
function snapV(v){const s=pg().settings;if(!s.snap||s.grid==='iso')return Math.round(v);const g=s.gridSize/2;return Math.round(v/g)*g;}
// Snap a point: square grids snap each axis; the isometric grid snaps to its lattice.
function snapP(x,y){const s=pg().settings;if(!s.snap)return{x:Math.round(x),y:Math.round(y)};
  if(s.grid==='iso'){const g=s.gridSize;let u=x/g,w=y/(g/2);let ru=Math.round(u),rw=Math.round(w);if((ru+rw)%2){if(Math.abs(u-ru)>Math.abs(w-rw))ru+=u>ru?1:-1;else rw+=w>rw?1:-1;}return{x:ru*g,y:rw*g/2};}
  return{x:snapV(x),y:snapV(y)};}
// Zoom to z keeping the point under (cx, cy) fixed on screen (default: the canvas centre).
function setZoom(z,cx,cy){const v=pg().view;const r=svg.getBoundingClientRect();if(cx==null){cx=r.left+r.width/2;cy=r.top+r.height/2;}z=clamp(z,.1,6);
  const wx=(cx-r.left-v.x)/v.z,wy=(cy-r.top-v.y)/v.z;v.z=z;v.x=cx-r.left-wx*z;v.y=cy-r.top-wy*z;requestView();}
// Zoom and pan so box (default: everything on the page) fills the canvas with a margin.
function fit(box){const b=box||pageBounds(pg());const r=svg.getBoundingClientRect();const v=pg().view;if(!b||!r.width){v.x=80;v.y=60;v.z=1;requestRender();return;}
  const pad=COARSE?40:60,bottomPad=70,place=(l,t,R,B)=>{const w=r.width-l-R,h=r.height-t-B,z=clamp(Math.min((w-pad*2)/Math.max(b.w,1),(h-pad-bottomPad)/Math.max(b.h,1)),.1,2);return{z,x:l+(w-b.w*z)/2-b.x*z,y:t+(h-bottomPad+pad-b.h*z)/2-b.y*z};};
  let best=place(0,0,0,0);
  // The legend and the overview map lie on the canvas. When a shape would end up behind one of them, the drawing moves
  // or shrinks a little, as long as it stays readable.
  const over=['#dataLegend','#minimap'].map(q=>$(q)).filter(e=>e&&!e.hidden&&e.offsetWidth).map(e=>{const q=e.getBoundingClientRect();return{l:q.left-r.left,t:q.top-r.top,r:q.right-r.left,b:q.bottom-r.top};}).filter(q=>q.r>0&&q.b>0&&q.l<r.width&&q.t<r.height&&q.r-q.l<r.width*.6);
  if(over.length){const p=pg(),S=p.nodes.filter(n=>n.kind!=='container'&&visible(n,p)).map(nodeBox).filter(n=>n.x<b.x+b.w&&n.x+n.w>b.x&&n.y<b.y+b.h&&n.y+n.h>b.y),hidden=c=>S.reduce((k,n)=>k+(over.some(q=>c.x+n.x*c.z<q.r+4&&c.x+(n.x+n.w)*c.z>q.l-4&&c.y+n.y*c.z<q.b+4&&c.y+(n.y+n.h)*c.z>q.t-4)?1:0),0);
    let few=hidden(best);if(few){const top=best.z,side=q=>[[0,0,0,0],q.l+q.r<r.width?[q.r-pad/2,0,0,0]:[0,0,r.width-q.l-pad/2,0],q.t+q.b<r.height?[0,q.b-pad/2,0,0]:[0,0,0,r.height-q.t-bottomPad+10]],tries=over.length>1?side(over[0]).flatMap(a=>side(over[1]).map(c=>a.map((x,i)=>Math.max(x,c[i])))):side(over[0]);
      for(const t of tries){const c=place(...t.map(x=>Math.max(0,x)));if(c.z<top*.6)continue;const k=hidden(c);if(k<few||k===few&&c.z>best.z+1e-6){few=k;best=c;}}}}
  Object.assign(v,best);requestRender();}
function centerOn(n){const r=svg.getBoundingClientRect(),v=pg().view;const c=center(n);v.x=r.width/2-c.x*v.z;v.y=r.height/2-c.y*v.z;requestRender();}

/* ---------- selection helpers ---------- */
function selNodes(){return[...sel].map(id=>nodeById(id)).filter(Boolean);}
function selEdges(){return[...sel].map(id=>edgeById(id)).filter(Boolean);}
function selectOnly(ids){sel=new Set(ids);selChanged();}
// Selecting any member of a group selects the whole group.
function expandGroups(ids){const out=new Set(ids);for(const id of ids){const n=nodeById(id);if(n?.group)pg().nodes.forEach(m=>{if(m.group===n.group)out.add(m.id);});}return out;}
let propsDirty=true;
// Selection changed: redraw the overlay now and the inspector once per microtask, however many
// selection changes happen in one event.
function selChanged(){propsDirty=true;requestOverlay();queueMicrotask(()=>{if(propsDirty){propsDirty=false;renderProps();}});updateStatus();}

/* ---------- overlay ---------- */
// Selection chrome in screen-constant sizes (divided by zoom): hover outline, selection outlines,
// edge waypoint and end handles, resize / rotate handles for a single shape, the multi-selection
// box, connection ports, drop target, connect preview, smart guides, marquee and draw box.
function renderOverlay(){
  const p=pg(),z=p.view.z,hs=(COARSE?10:5.5)/z,sw=1.4/z;let m='';
  const acc='var(--sel)';
  const poly=(pts,extra='')=>`<path d="M${pts.map(q=>r1(q.x)+' '+r1(q.y)).join('L')}Z" style="fill:none;stroke:${acc};stroke-width:${sw};${extra}"/>`;
  if(ui.hover&&!sel.has(ui.hover)&&!op){const n=nodeById(ui.hover);if(n&&n.kind!=='container')m+=poly(corners(n),'stroke-opacity:.45');}
  const sn=selNodes(),se=selEdges();
  for(const n of sn){m+=poly(corners(n),n.locked?'stroke-dasharray:'+r1(4/z)+' '+r1(3/z):'');}
  // Selected edges: outline the path, then handles for both ends, each waypoint, and a "+" at each
  // segment midpoint that adds a waypoint when dragged.
  for(const e of se){const g=edgeGeom(e,p);m+=`<path d="M${g.pts.map(q=>r1(q.x)+' '+r1(q.y)).join('L')}" style="fill:none;stroke:${acc};stroke-width:${r1(5/z)};stroke-opacity:.25;stroke-linecap:round;stroke-linejoin:round"/>`;
    if(se.length===1&&sn.length===0&&editable(e)){
      const bends=bendsOf(e,p),ctrl=[g.A,...bends,g.B];
      for(let i=0;i<ctrl.length-1;i++){const a=ctrl[i],b=ctrl[i+1];const mid=e.route==='ortho'&&!bends.length?pointAt(g.pts,.5):{x:(a.x+b.x)/2,y:(a.y+b.y)/2};
        m+=`<circle data-h="wm" data-id="${e.id}" data-idx="${i}" pointer-events="all" class="hdl" cx="${r1(mid.x)}" cy="${r1(mid.y)}" r="${r1(hs*.8)}" style="fill:var(--panel);stroke:${acc};stroke-width:${sw};stroke-dasharray:${r1(2/z)} ${r1(2/z)}"/>`;
        if(e.route==='ortho'&&!bends.length)break;}
      bends.forEach((q,i)=>m+=`<rect data-h="wp" data-id="${e.id}" data-idx="${i}" pointer-events="all" class="hdl" x="${r1(q.x-hs)}" y="${r1(q.y-hs)}" width="${r1(hs*2)}" height="${r1(hs*2)}" style="fill:${acc};stroke:var(--panel);stroke-width:${sw}" transform="rotate(45 ${r1(q.x)} ${r1(q.y)})"/>`);
      for(const[k,q]of[['es',g.A],['et',g.B]]){const att=(k==='es'?e.s:e.t).id;m+=`<circle data-h="${k}" data-id="${e.id}" pointer-events="all" class="hdl" cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1(hs*1.1)}" style="fill:${att?acc:'var(--panel)'};stroke:${att?'var(--panel)':acc};stroke-width:${sw*1.4}"/>`;}
    }}
  // One unlocked shape selected: eight resize handles and a rotate handle (handles follow rotation).
  if(sn.length===1&&se.length===0&&!sn[0].locked&&editable(sn[0])&&!op?.noHandles){
    const n=sn[0];const keep=n.kind==='icon'||n.kind==='iso';const hdl=keep?['nw','ne','se','sw']:['nw','n','ne','e','se','s','sw','w'];
    const L={nw:[0,0],n:[.5,0],ne:[1,0],e:[1,.5],se:[1,1],s:[.5,1],sw:[0,1],w:[0,.5]};
    if(!(n.kind==='container'&&n.type==='rack')||true)for(const h of hdl){if(n.kind==='container'&&n.type==='rack'&&/n|s/.test(h)&&h.length===1)continue;const q=local2world(n,L[h][0]*n.w,L[h][1]*n.h);
      m+=`<rect data-h="${h}" data-id="${n.id}" pointer-events="all" class="hdl" x="${r1(q.x-hs)}" y="${r1(q.y-hs)}" width="${r1(hs*2)}" height="${r1(hs*2)}" rx="${r1(hs*.35)}" style="fill:var(--panel);stroke:${acc};stroke-width:${sw*1.3};cursor:${h}-resize"/>`;}
    if(['shape','icon','image'].includes(n.kind)){const top=local2world(n,n.w/2,-26/z);const base=local2world(n,n.w/2,0);
      m+=`<path d="M${r1(base.x)} ${r1(base.y)}L${r1(top.x)} ${r1(top.y)}" style="stroke:${acc};stroke-width:${sw}"/><circle data-h="rot" data-id="${n.id}" pointer-events="all" class="hdl" cx="${r1(top.x)}" cy="${r1(top.y)}" r="${r1(hs*1.05)}" style="fill:${acc};stroke:var(--panel);stroke-width:${sw};cursor:grab"/>`;}
  }
  if(sn.length+se.length>1){const b=unionBox(sn.map(nodeBox));if(b)m+=`<rect x="${r1(b.x-4/z)}" y="${r1(b.y-4/z)}" width="${r1(b.w+8/z)}" height="${r1(b.h+8/z)}" style="fill:none;stroke:${acc};stroke-width:${sw};stroke-dasharray:${r1(5/z)} ${r1(4/z)}"/>`;}
  // connection ports
  // Connection ports appear on the hovered (or single selected) shape in the select and connect tools.
  const portNode=!op&&(tool==='select'||tool==='connect')?(ui.hover&&nodeById(ui.hover))||(sn.length===1&&se.length===0?sn[0]:null):null;
  if(portNode&&editable(portNode)&&portNode.kind!=='container'){const off=(tool==='connect'?0:18)/z,r=(COARSE?11:7)/z;
    const lblExtra=['icon','iso','image'].includes(portNode.kind)&&!portNode.rot&&tool!=='connect'?Math.max(0,labelBox(portNode).y+labelBox(portNode).h-portNode.y-portNode.h):0;
    for(const side of['n','e','s','w']){const pp=portPos(portNode,side);const x=pp.x+pp.dx*off,y=pp.y+pp.dy*off+(side==='s'?lblExtra:0);const a=Math.atan2(pp.dy,pp.dx)*180/Math.PI;
      m+=`<g data-port="${side}" data-id="${portNode.id}" pointer-events="all" class="hdl" transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(a)})" style="cursor:crosshair"><circle r="${r1(r)}" style="fill:var(--sel);fill-opacity:.16;stroke:var(--sel);stroke-width:${sw}"/>${tool==='connect'?'':`<path d="M${r1(-r*.35)} ${r1(-r*.45)}L${r1(r*.4)} 0L${r1(-r*.35)} ${r1(r*.45)}" style="fill:none;stroke:var(--sel);stroke-width:${sw*1.3};stroke-linecap:round;stroke-linejoin:round"/>`}</g>`;}}
  if(ui.target){const n=nodeById(ui.target);if(n){m+=poly(corners(n),`stroke-width:${r1(2.5/z)};stroke:var(--ok)`);for(const side of['n','e','s','w']){const pp=portPos(n,side);m+=`<circle cx="${r1(pp.x)}" cy="${r1(pp.y)}" r="${r1((ui.targetPort===side?6:4)/z)}" style="fill:${ui.targetPort===side?'var(--ok)':'var(--panel)'};stroke:var(--ok);stroke-width:${sw}"/>`;}}}
  if(ui.preview){const a=ui.preview.a,b=ui.preview.b;m+=`<path d="M${r1(a.x)} ${r1(a.y)}L${r1(b.x)} ${r1(b.y)}" style="stroke:var(--sel);stroke-width:${r1(1.8/z)};stroke-dasharray:${r1(6/z)} ${r1(4/z)}"/><circle cx="${r1(b.x)}" cy="${r1(b.y)}" r="${r1(4/z)}" style="fill:var(--sel)"/>`;}
  for(const gd of ui.guides)m+=`<path d="M${r1(gd.x1)} ${r1(gd.y1)}L${r1(gd.x2)} ${r1(gd.y2)}" style="stroke:var(--guide);stroke-width:${sw}"/>`;
  if(ui.marquee){const q=ui.marquee;m+=`<rect x="${r1(q.x)}" y="${r1(q.y)}" width="${r1(q.w)}" height="${r1(q.h)}" style="fill:var(--sel);fill-opacity:.07;stroke:var(--sel);stroke-width:${sw};stroke-dasharray:${r1(4/z)} ${r1(3/z)}"/>`;}
  if(ui.drawBox){const q=ui.drawBox;m+=`<rect x="${r1(q.x)}" y="${r1(q.y)}" width="${r1(q.w)}" height="${r1(q.h)}" style="fill:none;stroke:var(--sel);stroke-width:${sw}"/>`;}
  gOv.innerHTML=m;
  updateCtx();
}

/* ---------- minimap ---------- */
let mmBox=null,_mmDirty=true,_mmBounds=null,_mmNodes='';
// Minimap: every node as a small coloured box plus the current viewport rectangle. The boxes and the
// page bounds are rebuilt only after the page changed (_mmDirty); panning moves the frame. Skipped
// while the minimap is hidden.
function renderMinimap(){const mm=$('#mm');if(!mm||!canvasRect().map)return;const p=pg();if(!mm.firstChild)mm.innerHTML='<g></g><g></g>';
  if(_mmDirty){_mmDirty=false;_mmBounds=pageBounds(p);let m='';for(const n of p.nodes){if(!visible(n,p))continue;const bb=nodeBox(n);const c=n.kind==='container'?(n.style.color||'#64748b'):n.kind==='icon'?n.style.color:n.kind==='iso'?n.style.fill:'var(--d-stroke)';
      m+=`<rect x="${r1(bb.x)}" y="${r1(bb.y)}" width="${r1(bb.w)}" height="${r1(bb.h)}" `+(n.kind==='container'?`vector-effect="non-scaling-stroke" style="fill:${c};fill-opacity:.08;stroke:${c};stroke-width:1"/>`:`style="fill:${c};fill-opacity:.7"/>`);}
    if(m!==_mmNodes){_mmNodes=m;mm.firstChild.innerHTML=m;}}
  const b=_mmBounds;const r=canvasRect();const v=p.view;
  const vb={x:-v.x/v.z,y:-v.y/v.z,w:r.width/v.z,h:r.height/v.z};const all=unionBox([b||vb,vb]);const pad=40;mmBox={x:all.x-pad,y:all.y-pad,w:all.w+pad*2,h:all.h+pad*2};
  mm.setAttribute('viewBox',`${r1(mmBox.x)} ${r1(mmBox.y)} ${r1(mmBox.w)} ${r1(mmBox.h)}`);mm.setAttribute('preserveAspectRatio','xMidYMid meet');
  mm.lastChild.innerHTML=`<rect x="${r1(vb.x)}" y="${r1(vb.y)}" width="${r1(vb.w)}" height="${r1(vb.h)}" vector-effect="non-scaling-stroke" style="fill:var(--accent);fill-opacity:.08;stroke:var(--accent);stroke-width:1.5"/>`;}
// Click or drag in the minimap to move the view there.
(function(){const el=$('#minimap');let dragging=false;const go=ev=>{if(!mmBox)return;const r=el.getBoundingClientRect();const s=Math.max(mmBox.w/r.width,mmBox.h/r.height);const ox=(r.width-mmBox.w/s)/2,oy=(r.height-mmBox.h/s)/2;
  const wx=mmBox.x+(ev.clientX-r.left-ox)*s,wy=mmBox.y+(ev.clientY-r.top-oy)*s;const sr=svg.getBoundingClientRect(),v=pg().view;v.x=sr.width/2-wx*v.z;v.y=sr.height/2-wy*v.z;requestView();};
  el.addEventListener('pointerdown',e=>{dragging=true;el.setPointerCapture(e.pointerId);go(e);});el.addEventListener('pointermove',e=>{if(dragging)go(e);});el.addEventListener('pointerup',()=>dragging=false);el.addEventListener('pointercancel',()=>dragging=false);})();

/* ---------- pointer interaction ---------- */
let lastLongPress=-1e9;
// Active pointers by id, for pinch detection.
const pointers=new Map();
// op: the drag operation in progress (null when idle). lastTap: for double-tap detection on touch.
// spaceDown: space held = temporary pan tool.
let op=null,lpT=0,lastTap={t:0,x:0,y:0,key:''},spaceDown=false;
// What is under the pointer: a handle (data-h), a connection port, a node (data-nid) or an edge
// (data-eid), found by walking up from the event target.
function hitTest(t){if(!t||!t.closest)return null;let h=t.closest('[data-h]');if(h)return{type:'handle',h:h.dataset.h,id:h.dataset.id,idx:+h.dataset.idx};
  // Sockets drawn on a device carry no data-id: pressing one is pressing the device (the connect tool then picks
  // the nearest socket).
  h=t.closest('[data-port]');if(h&&h.dataset.id&&nodeById(h.dataset.id))return{type:'port',id:h.dataset.id,side:h.dataset.port};h=t.closest('[data-nid]');if(h&&nodeById(h.dataset.nid))return{type:'node',id:h.dataset.nid};
  h=t.closest('[data-eid]');if(h&&edgeById(h.dataset.eid))return{type:'edge',id:h.dataset.eid};return null;}   // what is still on the screen may be deleted already
// Topmost node under a screen point (used while dragging, when the target is the dragged item).
function nodeAtPoint(cx,cy,exclude){const els=document.elementsFromPoint(cx,cy);for(const el of els){const g=el.closest&&el.closest('[data-nid]');if(g&&g.dataset.nid!==exclude){const n=nodeById(g.dataset.nid);if(n&&editable(n))return n;}}
  return null;}
// The port of n within snapping distance of point w, if any.
function nearestPort(n,w){let best=null,bd=(COARSE?26:16)/pg().view.z;for(const s of['n','e','s','w']){const q=portPos(n,s);const d=Math.hypot(q.x-w.x,q.y-w.y);if(d<bd){bd=d;best=s;}}return best;}
// Movement in px before a press becomes a drag (larger on touch).
const thr=()=>COARSE?9:4;

// Pointer down on the canvas: classify the hit and arm an operation. Nothing changes until the
// pointer moves past the drag threshold, so a plain click only selects.
svg.addEventListener('pointerdown',e=>{
  if(ui.editing)commitEdit();closeFloating();
  /* the right button only opens the context menu: no capture and no tracking. WebKit fires contextmenu on press and then
     never sends pointerup, so a captured right press stayed "down" and the next left clicks produced no pointerdown at all */
  // The right button opens the context menu on contextmenu; capturing it here would steal the menu.
  if(e.button===2&&e.pointerType!=='touch')return;
  try{svg.setPointerCapture(e.pointerId);}catch(_){}
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  // Second finger down: cancel whatever the first finger started and switch to pinch-zoom.
  if(pointers.size===2){abortOp();startPinch();return;}if(pointers.size>2)return;
  const w=toWorld(e.clientX,e.clientY),hit=hitTest(e.target);
  // Presentation mode: clicks only follow drill-down links.
  if(presenting){if(hit&&hit.type==='node'){const n=nodeById(hit.id);if(n?.data?.link&&doc.pages.some(q=>q.id===n.data.link)){gotoLinked(n);return;}}startPan(e);return;}
  if(hit&&hit.type==='node'&&(e.ctrlKey||e.metaKey)&&e.button===0){const n=nodeById(hit.id);if(n?.data?.link&&doc.pages.some(q=>q.id===n.data.link)){gotoLinked(n);return;}}
  if(ui.painter&&e.button===0){if(hit&&(hit.type==='node'||hit.type==='edge')){paintTo(hit);return;}if(!hit)stopPainter();}
  const key=hit?hit.type+(hit.id||'')+(hit.h||'')+(hit.idx??''):'bg',now=performance.now();
  // Double click / double tap (same target, within 380 ms and a few px): handled by onDouble.
  if(now-lastTap.t<380&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<(COARSE?26:8)&&key===lastTap.key&&e.button===0){lastTap.t=0;onDouble(hit,w,e);return;}
  const tapInfo={t0:now,x:e.clientX,y:e.clientY,key};
  if(e.button===2)return;
  // Middle button, space + drag, or the pan tool pans the view.
  if(e.button===1||spaceDown||tool==='pan'){startPan(e);return;}
  // Touch and pen: holding still for 520 ms opens the context menu (with a short vibration).
  if(e.pointerType!=='mouse'){clearTimeout(lpT);lpT=setTimeout(()=>{if(op&&op.moved)return;const h=hit;abortOp();pointers.clear();lastLongPress=performance.now();
    if(h&&(h.type==='node'||h.type==='edge')&&!sel.has(h.id)){selectOnly(expandGroups([h.id]));}openCtx(e.clientX,e.clientY,h);if(navigator.vibrate)try{navigator.vibrate(12)}catch(_){}},520);}
  op={sx:e.clientX,sy:e.clientY,w0:w,moved:false,ptype:e.pointerType,shift:e.shiftKey,alt:e.altKey,tap:tapInfo};
  // Handles: edge ends, waypoints, segment midpoints, rotate and the eight resize handles.
  if(hit?.type==='handle'){
    if(['es','et'].includes(hit.h)){Object.assign(op,{type:'edgeend',eid:hit.id,which:hit.h==='es'?'s':'t'});return;}
    if(hit.h==='wp'){Object.assign(op,{type:'wp',eid:hit.id,idx:hit.idx});return;}
    if(hit.h==='wm'){Object.assign(op,{type:'wmid',eid:hit.id,idx:hit.idx});return;}
    const n=nodeById(hit.id);if(hit.h==='rot'){Object.assign(op,{type:'rotate',id:n.id,rot0:n.rot||0});return;}
    Object.assign(op,{type:'resize',id:n.id,h:hit.h,o:{x:n.x,y:n.y,w:n.w,h:n.h,rot:n.rot||0},noHandles:false});return;}
  // Dragging from a port starts a new connection from that side.
  if(hit?.type==='port'){const n=nodeById(hit.id);const pp=portPos(n,hit.side);Object.assign(op,{type:'connect',from:{id:n.id,port:hit.side},a:pp,viaPort:true});return;}
  if(tool==='text'||tool==='note'){Object.assign(op,{type:'place'});return;}
  if(['rect','ellipse','zone'].includes(tool)){Object.assign(op,{type:'draw'});return;}
  // Connect tool: start from the nearest port of the node under the pointer, or from a free point.
  if(tool==='connect'){
    if(hit?.type==='node'){const n=nodeById(hit.id);if(n.kind!=='container'){const port=nearestPort(n,w)||'auto';Object.assign(op,{type:'connect',from:{id:n.id,port},a:port==='auto'?center(n):portPos(n,port)});return;}}
    Object.assign(op,{type:'connect',from:{x:Math.round(w.x),y:Math.round(w.y)},a:w});return;}
  if(hit?.type==='node'){const n=nodeById(hit.id);
    if(e.shiftKey||e.metaKey||e.ctrlKey){const ids=expandGroups([n.id]);if(sel.has(n.id)){op.toggleOff=ids;}else{ids.forEach(i=>sel.add(i));selChanged();}}
    else if(!sel.has(n.id)){selectOnly(expandGroups([n.id]));}
    Object.assign(op,{type:'move',hitId:n.id});return;}
  if(hit?.type==='edge'){const ed=edgeById(hit.id);if(e.shiftKey){sel.has(ed.id)?sel.delete(ed.id):sel.add(ed.id);selChanged();}else if(!sel.has(ed.id))selectOnly([ed.id]);
    Object.assign(op,{type:'edgebody',eid:ed.id});return;}
  // Empty canvas: mouse drags draw a selection marquee; touch drags pan (and a tap clears selection).
  if(tool==='marquee'||(e.pointerType==='mouse'&&tool==='select')){Object.assign(op,{type:'marquee',add:e.shiftKey,base:new Set(sel)});return;}
  startPan(e,true);
});
function startPan(e,tapClears){const v=pg().view;op={type:'pan',sx:e.clientX,sy:e.clientY,vx:v.x,vy:v.y,moved:false,tapClears,ptype:e.pointerType,tap:op?.tap||{t0:performance.now(),x:e.clientX,y:e.clientY,key:'bg'}};svg.classList.add('panning');}
// Two-finger pinch: remember the starting distance, midpoint and view.
function startPinch(){const ps=[...pointers.values()];const v=pg().view;const r=svg.getBoundingClientRect();const mx=(ps[0].x+ps[1].x)/2,my=(ps[0].y+ps[1].y)/2;
  op={type:'pinch',d0:Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y)||1,z0:v.z,wx:(mx-r.left-v.x)/v.z,wy:(my-r.top-v.y)/v.z,moved:true};}
let preOp=null;
// Cancel the current drag (Escape, second finger, pointer cancel): restore the document as it was
// when the drag began and clear all transient UI.
function abortOp(){clearTimeout(lpT);if(op&&op.moved&&op.snapshot){restore(op.snapshot);}op=null;ui.guides=[];ui.marquee=null;ui.preview=null;ui.target=null;ui.drawBox=null;svg.classList.remove('panning');requestRender();}

// Pointer move: update the status-bar coordinates and hover state when idle; otherwise start the
// drag once past the threshold and update it.
svg.addEventListener('pointermove',e=>{
  if(pointers.has(e.pointerId))pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const w=toWorld(e.clientX,e.clientY);$('#stPos').textContent=`x ${Math.round(w.x)} · y ${Math.round(w.y)}`;
  if(!op){if(e.pointerType==='mouse'){const hit=hitTest(e.target);const id=hit&&(hit.type==='node'||hit.type==='port')?hit.id:null;if(id!==ui.hover){ui.hover=id;requestOverlay();}}return;}
  if(op.type==='pinch'){if(pointers.size<2)return;const ps=[...pointers.values()];const r=svg.getBoundingClientRect();const d=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);const mx=(ps[0].x+ps[1].x)/2,my=(ps[0].y+ps[1].y)/2;
    const v=pg().view;v.z=clamp(op.z0*d/op.d0,.1,6);v.x=mx-r.left-op.wx*v.z;v.y=my-r.top-op.wy*v.z;requestView();return;}
  const dxs=e.clientX-op.sx,dys=e.clientY-op.sy;
  if(!op.moved){if(Math.hypot(dxs,dys)<thr())return;op.moved=true;clearTimeout(lpT);nudgeDone();op.snapshot=hist.cur;beginDrag(e);}
  dragTo(e,w);
});
// First movement of a drag: snapshot the document (for abort) and prepare the operation. Moving a
// container also moves everything inside it (unless "carry contents" is off); Alt-drag moves copies.
function beginDrag(e){
  if(op.type==='move'){
    if(op.alt){const copies=duplicate(selNodes(),selEdges(),0,true);selectOnly(copies);}   // no step of its own: the drag commits
    const ids=movingIds(selNodes());
    if(!ids.size){op.type='none';return;}   // everything selected is locked
    op.ids=[...ids];op.orig={};op.ids.forEach(id=>{const n=nodeById(id);op.orig[id]={x:n.x,y:n.y};});
    op.box=unionBox(op.ids.map(id=>nodeBox(nodeById(id))));op.eorig={};
    for(const ed of pg().edges){const sIn=ed.s.id?ids.has(ed.s.id):sel.has(ed.id),tIn=ed.t.id?ids.has(ed.t.id):sel.has(ed.id);if(sIn&&tIn)op.eorig[ed.id]={pts:clone(ed.pts),s:clone(ed.s),t:clone(ed.t)};}
    const others=pg().nodes.filter(n=>!ids.has(n.id)&&visible(n)).map(nodeBox);op.others=others.length>400?[]:others;}
  if(op.type==='wmid'){const ed=edgeById(op.eid);ed.pts.splice(op.idx,0,{x:op.w0.x,y:op.w0.y});op.type='wp';}
  if(op.type==='edgebody'){const ed=edgeById(op.eid);if(!editable(ed)){op.type='none';return;}
    if(!ed.s.id&&!ed.t.id){op.type='edgemove';op.orig={s:clone(ed.s),t:clone(ed.t),pts:clone(ed.pts)};return;}
    const g=edgeGeom(ed);const ctrl=[g.A,...ed.pts,g.B];let bi=0,bd=1e9;for(let i=0;i<ctrl.length-1;i++){const d=segDist(op.w0,ctrl[i],ctrl[i+1]);if(d<bd){bd=d;bi=i;}}
    ed.pts.splice(bi,0,{x:op.w0.x,y:op.w0.y});op.type='wp';op.idx=bi;selectOnly([ed.id]);}
  if(op.type==='pan')svg.classList.add('panning');
}
// Distance from point p to segment ab (edge hit-testing and waypoint insertion).
function segDist(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,L=dx*dx+dy*dy;let t=L?((p.x-a.x)*dx+(p.y-a.y)*dy)/L:0;t=clamp(t,0,1);return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
// Apply the drag at page point w for each operation type: pan, marquee, draw, move (with snapping
// and smart guides), edge move, resize (in the shape's rotated frame), rotate (15° steps; hold
// Shift for free rotation), connect preview, edge-end re-attach, waypoint and segment drags.
function dragTo(e,w){
  const p=pg(),z=p.view.z;
  switch(op.type){
    case'pan':{p.view.x=op.vx+(e.clientX-op.sx);p.view.y=op.vy+(e.clientY-op.sy);requestView();break;}
    case'marquee':{const x=Math.min(op.w0.x,w.x),y=Math.min(op.w0.y,w.y);ui.marquee={x,y,w:Math.abs(w.x-op.w0.x),h:Math.abs(w.y-op.w0.y)};requestOverlay();break;}
    case'draw':{const x=Math.min(op.w0.x,w.x),y=Math.min(op.w0.y,w.y);ui.drawBox={x:snapV(x),y:snapV(y),w:snapV(Math.abs(w.x-op.w0.x)),h:snapV(Math.abs(w.y-op.w0.y))};requestOverlay();break;}
    case'move':{let dx=w.x-op.w0.x,dy=w.y-op.w0.y;if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0;}
      const b=op.box;let nx=b.x+dx,ny=b.y+dy;ui.guides=[];
      if(p.settings.guides&&op.others.length&&!e.altKey){const t=6/z;let bx=null,by=null;
        const xs=[nx,nx+b.w/2,nx+b.w],ys=[ny,ny+b.h/2,ny+b.h];
        for(const o of op.others){const oxs=[o.x,o.x+o.w/2,o.x+o.w],oys=[o.y,o.y+o.h/2,o.y+o.h];
          for(let i=0;i<3;i++)for(let j=0;j<3;j++){const ddx=oxs[j]-xs[i];if(Math.abs(ddx)<t&&(!bx||Math.abs(ddx)<Math.abs(bx.d)))bx={d:ddx,x:oxs[j],o};const ddy=oys[j]-ys[i];if(Math.abs(ddy)<t&&(!by||Math.abs(ddy)<Math.abs(by.d)))by={d:ddy,y:oys[j],o};}}
        if(bx){nx+=bx.d;ui.guides.push({x1:bx.x,y1:Math.min(ny,bx.o.y)-10,x2:bx.x,y2:Math.max(ny+b.h,bx.o.y+bx.o.h)+10});}
        if(by){ny+=by.d;ui.guides.push({x1:Math.min(nx,by.o.x)-10,y1:by.y,x2:Math.max(nx+b.w,by.o.x+by.o.w)+10,y2:by.y});}
        if(!bx||!by){const s=snapP(nx,ny);if(!bx)nx=s.x;if(!by)ny=s.y;}}
      else{const s=snapP(nx,ny);nx=s.x;ny=s.y;}
      dx=nx-b.x;dy=ny-b.y;
      for(const id of op.ids){const n=nodeById(id);n.x=op.orig[id].x+dx;n.y=op.orig[id].y+dy;}
      for(const id in op.eorig){const ed=edgeById(id),o=op.eorig[id];ed.pts=o.pts.map(q=>({x:q.x+dx,y:q.y+dy}));if(!ed.s.id)ed.s={x:o.s.x+dx,y:o.s.y+dy};if(!ed.t.id)ed.t={x:o.t.x+dx,y:o.t.y+dy};}
      requestRender([...op.ids,...Object.keys(op.eorig)]);break;}
    case'edgemove':{const dx=Math.round(w.x-op.w0.x),dy=Math.round(w.y-op.w0.y);const ed=edgeById(op.eid);ed.s={x:op.orig.s.x+dx,y:op.orig.s.y+dy};ed.t={x:op.orig.t.x+dx,y:op.orig.t.y+dy};ed.pts=op.orig.pts.map(q=>({x:q.x+dx,y:q.y+dy}));requestRender([ed.id]);break;}
    case'resize':{const n=nodeById(op.id),o=op.o;const c={x:o.x+o.w/2,y:o.y+o.h/2};const q=rotPt(w,c,-o.rot);let lx=q.x-c.x,ly=q.y-c.y;
      let x1=-o.w/2,y1=-o.h/2,x2=o.w/2,y2=o.h/2;const h=op.h;
      if(h.includes('w'))x1=Math.min(lx,x2-10);if(h.includes('e'))x2=Math.max(lx,x1+10);if(h.includes('n'))y1=Math.min(ly,y2-10);if(h.includes('s'))y2=Math.max(ly,y1+10);
      if(!o.rot&&p.settings.snap){if(h.includes('w'))x1=snapV(c.x+x1)-c.x;if(h.includes('e'))x2=snapV(c.x+x2)-c.x;if(h.includes('n'))y1=snapV(c.y+y1)-c.y;if(h.includes('s'))y2=snapV(c.y+y2)-c.y;}
      const keep=e.shiftKey!==(n.kind==='icon'||n.kind==='iso'||(n.kind==='image'));
      if(keep&&h.length===2){const ar=o.w/o.h;let W=x2-x1,H=y2-y1;if(W/H>ar)W=H*ar;else H=W/ar;if(h.includes('w'))x1=x2-W;else x2=x1+W;if(h.includes('n'))y1=y2-H;else y2=y1+H;}
      const W=x2-x1,H=y2-y1,mc=rotPt({x:c.x+(x1+x2)/2,y:c.y+(y1+y2)/2},c,o.rot);
      n.w=Math.round(W);n.h=n.kind==='container'&&n.type==='rack'?n.h:Math.round(H);n.x=Math.round(mc.x-n.w/2);n.y=Math.round(mc.y-n.h/2);if(n.kind==='container'&&n.type==='rack'){n.y=o.y;}
      requestRender([n.id]);break;}
    case'rotate':{const n=nodeById(op.id);const c=center(n);let a=Math.atan2(w.y-c.y,w.x-c.x)*180/Math.PI+90;if(!e.shiftKey)a=Math.round(a/15)*15;else a=Math.round(a);a=((a%360)+360)%360;n.rot=a;requestRender([n.id]);break;}
    case'connect':case'edgeend':{
      let a=op.a;if(op.type==='edgeend'){const ed=edgeById(op.eid);const g=edgeGeom(ed);a=op.which==='s'?g.B:g.A;}
      const exclude=op.type==='connect'?op.from.id:null;const t=nodeAtPoint(e.clientX,e.clientY,exclude);
      ui.target=t&&t.kind!=='container'?t.id:null;ui.targetPort=ui.target?nearestPort(t,w):null;
      if(op.type==='edgeend'){const ed=edgeById(op.eid);ed[op.which]={x:Math.round(w.x),y:Math.round(w.y)};if(ui.target)ed[op.which]={id:ui.target,port:ui.targetPort||'auto'};requestRender([ed.id]);}
      else{ui.preview={a,b:ui.targetPort?portPos(t,ui.targetPort):w};requestOverlay();}
      autoScroll(e);break;}
    case'wp':{const ed=edgeById(op.eid);delete ed.auto;   // from now on the user's own bends
      const s=snapP(w.x,w.y);ed.pts[op.idx]={x:s.x,y:s.y};requestRender([ed.id]);break;}
  }
}
let asT=0;
// While dragging near the canvas edge, scroll the view in that direction.
function autoScroll(e){const r=svg.getBoundingClientRect(),m=28;let dx=0,dy=0;if(e.clientX<r.left+m)dx=8;else if(e.clientX>r.right-m)dx=-8;if(e.clientY<r.top+m)dy=8;else if(e.clientY>r.bottom-m)dy=-8;if(dx||dy){const v=pg().view;v.x+=dx;v.y+=dy;requestView();}}

// Pointer up: finish the operation. A press that never moved is a click: select, toggle, clear,
// place text, or create a default-size shape. Anything that changed the model is committed once.
svg.addEventListener('pointerup',e=>{
  clearTimeout(lpT);pointers.delete(e.pointerId);svg.classList.remove('panning');
  if(!op)return;if(op.type==='pinch'){if(pointers.size===0)op=null;return;}
  const w=toWorld(e.clientX,e.clientY),o=op;op=null;let changed=false;
  const now_=performance.now();lastTap=(!o.moved&&o.tap&&now_-o.tap.t0<400)?{t:now_,x:o.tap.x,y:o.tap.y,key:o.tap.key}:{t:0,x:0,y:0,key:''};
  switch(o.type){
    case'pan':if(!o.moved&&o.tapClears&&tool==='select'){if(sel.size){sel.clear();selChanged();}}break;
    case'marquee':if(!o.moved){if(!o.add&&sel.size){sel.clear();selChanged();}break;}
      {const q=ui.marquee;const ns=new Set(o.add?o.base:[]);for(const n of pg().nodes){if(!editable(n))continue;const b=nodeBox(n);if(n.kind==='container'?inside(b,q):overlap(b,q))ns.add(n.id);}
      for(const ed of pg().edges){if(!editable(ed))continue;const g=edgeGeom(ed);const mid=pointAt(g.pts,.5);if((ed.s.id&&ns.has(ed.s.id)&&ed.t.id&&ns.has(ed.t.id))||inside({x:mid.x,y:mid.y,w:0,h:0},q))ns.add(ed.id);}
      sel=expandGroups(ns);selChanged();}ui.marquee=null;break;
    case'move':if(o.moved){changed=true;snapRackDevices(o.ids);}else if(o.toggleOff){o.toggleOff.forEach(i=>sel.delete(i));selChanged();}
      else if(!o.shift&&sel.size>1&&nodeById(o.hitId)?.group==null){selectOnly([o.hitId]);}
      if(!o.moved){const n=nodeById(o.hitId);if(n?.data?.url&&e.target.closest&&false){}}
      ui.guides=[];break;
    case'edgemove':case'resize':case'rotate':case'wp':if(o.moved)changed=true;break;
    case'edgebody':break;
    case'draw':{const b=ui.drawBox&&ui.drawBox.w>8&&ui.drawBox.h>8?ui.drawBox:null;ui.drawBox=null;
      const item=tool==='zone'?LIB.find(i=>i.id==='z_zone'):LIB.find(i=>i.id===(tool==='ellipse'?'s_ellipse_basic':'s_rect_basic'));
      const n=makeNode(item,w.x,w.y);if(b){n.x=b.x;n.y=b.y;n.w=b.w;n.h=b.h;}else{const s=snapP(n.x,n.y);n.x=s.x;n.y=s.y;}
      addNodes([n]);changed=true;setTool('select');if(tool!=='zone')setTimeout(()=>editLabel(n),30);break;}
    case'place':{if(o.moved)break;const item=LIB.find(i=>i.id===(tool==='note'?'s_note_basic':'s_text_basic'));const n=makeNode(item,w.x,w.y);const s=snapP(n.x,n.y);n.x=s.x;n.y=s.y;addNodes([n]);changed=true;setTool('select');setTimeout(()=>editLabel(n),30);break;}
    case'connect':{const t=ui.target,tp=ui.targetPort;ui.preview=null;ui.target=null;ui.targetPort=null;
      if(!o.moved){if(o.viaPort)cloneDir(o.from.id,o.from.port);break;}
      if(t){const ed=makeEdge(o.from,{id:t,port:tp||'auto'});pg().edges.push(ed);selectOnly([ed.id]);changed=true;}
      else{openQuick(e.clientX,e.clientY,{from:o.from,at:{x:Math.round(w.x),y:Math.round(w.y)}});}break;}
    case'edgeend':ui.target=null;ui.targetPort=null;if(o.moved)changed=true;break;
  }
  ui.guides=[];if(changed)commit();requestRender();if(changed)renderProps();
});
svg.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);if(op&&op.type!=='pinch')abortOp();else if(pointers.size===0)op=null;});
svg.addEventListener('pointerleave',()=>{if(!op&&ui.hover){ui.hover=null;requestOverlay();}});
// Context menu (right click, long press): release pointer capture so the menu gets the next
// events, select what was hit if it is not already selected, then open the menu.
svg.addEventListener('contextmenu',e=>{e.preventDefault();if(e.pointerType!=='touch'&&e.pointerType!=='pen'){for(const id of[...pointers.keys()]){try{if(svg.hasPointerCapture(id))svg.releasePointerCapture(id);}catch(_){}}pointers.clear();}
  if(e.pointerType&&e.pointerType!=='mouse'&&!e.button)return;const hit=hitTest(e.target);if(hit&&(hit.type==='node'||hit.type==='edge')&&!sel.has(hit.id))selectOnly(expandGroups([hit.id]));openCtx(e.clientX,e.clientY,hit);});
// Wheel and trackpad: Ctrl/⌘ + wheel (and trackpad pinch, which browsers report as Ctrl + wheel)
// zooms around the pointer; otherwise the wheel pans. With "wheel zooms" on, a mouse notch zooms.
// deltaMode lines and pages are converted to pixels first.
svg.addEventListener('wheel',e=>{e.preventDefault();const v=pg().view;const unit=e.deltaMode===1?16:e.deltaMode===2?400:1;const dx=e.deltaX*unit,dy=e.deltaY*unit;
  const mouseNotch=e.deltaMode===1||(e.deltaX===0&&Math.abs(e.deltaY)>=50&&Number.isInteger(e.deltaY));
  if(e.ctrlKey||e.metaKey){const k=Math.abs(dy)<40?.011:.0022;setZoom(v.z*Math.exp(-dy*k),e.clientX,e.clientY);return;}
  if(wheelZoom&&mouseNotch&&!e.shiftKey){setZoom(v.z*Math.exp(-dy*.0022),e.clientX,e.clientY);return;}
  if(e.shiftKey&&!dx){v.x-=dy;}else{v.x-=dx;v.y-=dy;}requestView();},{passive:false});
let wheelZoom=LS.get('patchbay.wheel')==='zoom';
// Safari trackpad pinch
// Safari's own pinch gesture events (trackpads on macOS, iOS): zoom relative to the start.
let gz=1;svg.addEventListener('gesturestart',e=>{e.preventDefault();gz=pg().view.z;});svg.addEventListener('gesturechange',e=>{e.preventDefault();setZoom(gz*e.scale,e.clientX,e.clientY);});

// Open a shape's link in a new tab. Only http, https and mailto: the address can come from an
// imported file, so a javascript: or file: URL must never reach window.open.
function openUrl(u){u=String(u||'').trim();if(!/^(https?:\/\/|mailto:)/i.test(u)){toast('Only http, https and mailto links can be opened');return;}window.open(u,'_blank','noopener,noreferrer');}
// Double click / tap: on empty canvas open quick-insert; on a waypoint delete it; on a node edit its
// label (or the table cell under the pointer), or open its URL with Ctrl/⌘; on an edge edit its
// label. u_drill.js wraps this to open or create drill-down pages.
function onDouble(hit,w,e){
  if(!hit){openQuick(e.clientX,e.clientY,{at:{x:Math.round(w.x),y:Math.round(w.y)}});return;}
  if(hit.type==='handle'&&hit.h==='wp'){const ed=edgeById(hit.id);delete ed.auto;ed.pts.splice(hit.idx,1);commit();requestRender();return;}
  if(hit.type==='node'){const n=nodeById(hit.id);if(n.data?.url&&(e.ctrlKey||e.metaKey)){openUrl(n.data.url);return;}
    if(n.kind==='table'){const R=n.cells.length,Cn=n.cells[0].length;const r=clamp(Math.floor((w.y-n.y)/(n.h/R)),0,R-1),c=clamp(Math.floor((w.x-n.x)/(n.w/Cn)),0,Cn-1);selectOnly([n.id]);setTimeout(()=>editLabel(n,false,[r,c]),0);return;}selectOnly([n.id]);setTimeout(()=>editLabel(n),0);return;}
  if(hit.type==='edge'){const ed=edgeById(hit.id);selectOnly([ed.id]);setTimeout(()=>editLabel(ed,true),0);}
}
// Snap rack devices dropped into a rack to whole rack units and the rack's inner width.
function snapRackDevices(ids){const racks=pg().nodes.filter(n=>n.kind==='container'&&n.type==='rack');if(!racks.length)return;
  for(const id of ids){const n=nodeById(id);if(n?.kind!=='rackdev')continue;const c=center(n);const r=racks.find(r=>inside({x:c.x,y:c.y,w:0,h:0},nodeBox(r)));if(!r)continue;
    const top=r.y+28,u=r.style.units||12;n.w=r.w-40;n.x=r.x+20;let k=Math.round((n.y-top)/20);k=clamp(k,0,Math.max(0,u-Math.round(n.h/20)));n.y=top+k*20;}}

/* ---------- inline label editor ---------- */
// In-place label editor: one textarea reused for every node label, edge label and table cell,
// positioned over the item and sized to the current zoom.
const ed_=document.createElement('textarea');ed_.id='editor';ed_.hidden=true;ed_.setAttribute('aria-label','Edit label');stage.appendChild(ed_);
// Open the in-place editor for a node, an edge label or one table cell.
function editLabel(o,isEdge,cell){
  if(!o||!editable(o))return;const v=pg().view,r=stage.getBoundingClientRect(),sr=svg.getBoundingClientRect();ui.editing={id:o.id,isEdge:!!isEdge,orig:cell?o.cells[cell[0]][cell[1]]:o.label,at:performance.now(),cell};
  let x,y,w,h,fs;
  if(isEdge){const g=edgeGeom(o);const at=pointAt(g.pts,o.labelPos??.5);fs=(o.style.fs||11)*v.z;w=Math.max(140,measure(o.label||'',o.style.fs||11)*v.z+30);h=Math.max(fs*1.6,30);x=at.x*v.z+v.x-w/2;y=at.y*v.z+v.y-h/2;}
  else{const b=nodeBox(o);fs=(o.style.fs||13)*v.z;
    if(['icon','iso','image'].includes(o.kind)||o.type==='actor'){w=Math.max(150,o.w*1.9*v.z);h=Math.max(fs*2.8,34);x=(b.x+b.w/2)*v.z+v.x-w/2;y=(b.y+b.h)*v.z+v.y+4;}
    else if(o.kind==='container'){w=Math.max(200,Math.min(o.w,300)*v.z);h=Math.max(fs*1.8,32);x=b.x*v.z+v.x;y=b.y*v.z+v.y;}
    else if(o.kind==='table'&&cell){const R=o.cells.length,Cn=o.cells[0].length;fs=(o.style.fs||12)*v.z;w=Math.max(120,o.w/Cn*v.z);h=Math.max(o.h/R*v.z,30);x=(b.x+cell[1]*o.w/Cn)*v.z+v.x;y=(b.y+cell[0]*o.h/R)*v.z+v.y;}
    else if(o.kind==='rackdev'){w=Math.max(160,o.w*v.z);h=Math.max(o.h*v.z,30);x=b.x*v.z+v.x;y=b.y*v.z+v.y;}
    else{w=Math.max(120,b.w*v.z);h=Math.max(b.h*v.z,fs*2);x=b.x*v.z+v.x;y=b.y*v.z+v.y;}}
  x+=sr.left-r.left;y+=sr.top-r.top;w=Math.min(w,r.width-16);x=clamp(x,8,Math.max(8,r.width-w-8));y=clamp(y,8,Math.max(8,r.height-h-8));
  Object.assign(ed_.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',fontSize:Math.max(13,Math.min(fs,28))+'px',textAlign:isEdge||!['left','right'].includes(o.style?.align)?'center':o.style.align});
  ed_.value=(cell?o.cells[cell[0]][cell[1]]:o.label)||'';ed_.hidden=false;ed_.focus();ed_.select();
}
// Close the in-place editor; keep the text (commit) unless cancelled or unchanged.
function commitEdit(cancel){if(!ui.editing)return;const{ id,isEdge,orig,cell}=ui.editing;ui.editing=null;const o=isEdge?edgeById(id):nodeById(id);ed_.hidden=true;
  if(o&&cell&&!cancel&&ed_.value!==orig){o.cells[cell[0]][cell[1]]=ed_.value;commit();}
  else if(o&&!cell&&!cancel&&ed_.value!==orig){o.label=ed_.value;if(o.kind==='container'&&o.type==='rack'){}commit();renderProps();}requestRender();svg.focus?.();}
// Editor keys: Enter commits (Shift+Enter adds a line), Escape cancels. Tab moves to the next table
// cell (Shift+Tab back) or, outside tables, to the next shape's label. Keys never reach the canvas
// shortcuts while editing.
ed_.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();commitEdit();}else if(e.key==='Escape'){e.preventDefault();commitEdit(true);}
  else if(e.key==='Tab'&&ui.editing.cell){e.preventDefault();const{id,cell}=ui.editing;commitEdit();const n=nodeById(id);const R=n.cells.length,Cn=n.cells[0].length;let k=cell[0]*Cn+cell[1]+(e.shiftKey?-1:1);k=(k+R*Cn)%(R*Cn);editLabel(n,false,[Math.floor(k/Cn),k%Cn]);}
  else if(e.key==='Tab'){e.preventDefault();const id=ui.editing.id;commitEdit();const ns=pg().nodes.filter(n=>n.kind!=='container');const i=ns.findIndex(n=>n.id===id);const nx=ns[(i+1)%ns.length];if(nx){selectOnly([nx.id]);editLabel(nx);}}});
// Losing focus commits. A blur within 450 ms of opening is ignored and focus is restored (opening
// from a tap or a menu can blur the field once).
ed_.addEventListener('blur',()=>setTimeout(()=>{if(!ui.editing)return;if(performance.now()-ui.editing.at<450){ed_.focus();return;}if(document.activeElement!==ed_)commitEdit();},0));

/* ---------- document operations ---------- */
// Add nodes to the page: containers go underneath other nodes, everything else on top.
function addNodes(ns,select=true){const p=pg();
  // Something added to a hidden layer would be there but invisible.
  for(const l of p.layers)if(l.visible===false&&ns.some(n=>n.layer===l.id)){l.visible=true;toast(`Layer “${l.name}” was hidden and is shown again`,4000);}
  for(const n of ns){if(n.kind==='container'){const i=p.nodes.findIndex(m=>m.kind!=='container');p.nodes.splice(i<0?p.nodes.length:i,0,n);}else p.nodes.push(n);}if(select)selectOnly(ns.map(n=>n.id));requestRender();}
// Insert a library item at (cx, cy) (snapped), optionally connected from an existing node. Racks
// size themselves from their unit count; rack devices snap into a rack they land on.
function insertItem(item,cx,cy,connectFrom){
  if(item.kind==='fragment'){pasteFragment(item.frag,cx,cy);return;}
  const n=makeNode(item,cx,cy);const s=snapP(n.x,n.y);n.x=s.x;n.y=s.y;
  if(n.kind==='container'&&n.type==='rack'){n.h=(36+(n.style.units||12)*20)*(+n.style.rk||1);}
  addNodes([n]);
  if(connectFrom){const ed=makeEdge(connectFrom,{id:n.id,port:'auto'});pg().edges.push(ed);}
  if(n.kind==='rackdev')snapRackDevices([n.id]);
  pushRecent(item.id);commit();renderProps();return n;
}
// Delete the selection (locked and non-editable items stay) plus every edge attached to a deleted
// node.
function deleteSel(){if(!sel.size)return;const p=pg();const ids=new Set([...sel].filter(id=>{const o=nodeById(id)||edgeById(id);return o&&editable(o)&&!o.locked;}));
  p.nodes=p.nodes.filter(n=>!ids.has(n.id));p.edges=p.edges.filter(e=>!ids.has(e.id)&&!(e.s.id&&ids.has(e.s.id))&&!(e.t.id&&ids.has(e.t.id)));sel.clear();selChanged();commit();requestRender();}
// A copyable fragment: the nodes, the edges among them (and edges explicitly selected), as plain
// JSON.
function fragmentOf(nodes,edges){const ids=new Set(nodes.map(n=>n.id));const es=[...edges];for(const e of pg().edges){if(es.includes(e))continue;if(e.s.id&&e.t.id&&ids.has(e.s.id)&&ids.has(e.t.id))es.push(e);}
  return{patchbay:'fragment',nodes:clone(nodes),edges:clone(es.filter(e=>(!e.s.id||ids.has(e.s.id))&&(!e.t.id||ids.has(e.t.id))||sel.has(e.id)).map(e=>{const c=clone(e);if(c.s.id&&!ids.has(c.s.id)){const g=edgeGeom(e).A;c.s={x:Math.round(g.x),y:Math.round(g.y)};}if(c.t.id&&!ids.has(c.t.id)){const g=edgeGeom(e).B;c.t={x:Math.round(g.x),y:Math.round(g.y)};}return c;}))};}
// Paste a fragment with fresh ids (edge ends and groups remapped) centred on (cx, cy), onto the
// active layer when the original layer does not exist here.
function pasteFragment(frag,cx,cy,offset,noCommit){
  const map={};const ns=frag.nodes.map(n=>{const c=clone(n);map[n.id]=c.id=uid();c.layer=pg().layers.some(l=>l.id===c.layer)?c.layer:pg().activeLayer;return c;});
  const gmap={};ns.forEach(n=>{if(n.group){n.group=gmap[n.group]||(gmap[n.group]=uid());}});
  const es=frag.edges.map(e=>{const c=clone(e);c.id=uid();if(c.s.id)c.s.id=map[c.s.id];if(c.t.id)c.t.id=map[c.t.id];c.layer=pg().layers.some(l=>l.id===c.layer)?c.layer:pg().activeLayer;return c;}).filter(e=>(!e.s.id||e.s.id)&&(!e.t.id||e.t.id));
  const b=unionBox([...ns.map(nodeBox),...es.flatMap(e=>[e.s,e.t,...e.pts].filter(q=>q.x!=null).map(q=>({x:q.x,y:q.y,w:0,h:0})))])||{x:0,y:0,w:0,h:0};
  let dx,dy;if(cx!=null){dx=cx-(b.x+b.w/2);dy=cy-(b.y+b.h/2);const s=snapP(b.x+dx,b.y+dy);dx=s.x-b.x;dy=s.y-b.y;}else{dx=offset??20;dy=offset??20;}
  ns.forEach(n=>{n.x+=dx;n.y+=dy;});es.forEach(e=>{e.pts=e.pts.map(q=>({x:q.x+dx,y:q.y+dy}));if(!e.s.id)e.s={x:e.s.x+dx,y:e.s.y+dy};if(!e.t.id)e.t={x:e.t.x+dx,y:e.t.y+dy};});
  addNodes(ns,false);pg().edges.push(...es);selectOnly([...ns.map(n=>n.id),...es.map(e=>e.id)]);if(!noCommit)commit();requestRender();return[...ns.map(n=>n.id),...es.map(e=>e.id)];}
// In-app clipboard. Copy also writes the fragment to the system clipboard as JSON so it can be
// pasted into another VisionChart tab or window.
let clip=null;
function copySel(){if(!sel.size)return false;clip=fragmentOf(selNodes(),selEdges());clip.ts=Date.now();try{navigator.clipboard?.writeText(JSON.stringify(clip)).catch(()=>{});}catch(_){}toast(`Copied ${sel.size} item${sel.size>1?'s':''}`);return true;}
function cutSel(){if(copySel())deleteSel();}
function pasteClip(at){if(!clip)return toast('Nothing copied yet');if(at)pasteFragment(clip,at.x,at.y);else pasteFragment(clip,null,null,pasteOff(clip.ts));}
// Each further paste of the same copy lands 20 px on, not exactly on top of the one before.
let pasteN=0,pasteTs=0;function pasteOff(ts){if(ts!==pasteTs){pasteTs=ts;pasteN=0;}return 20*++pasteN;}
function duplicate(nodes,edges,off=20,noCommit){const f=fragmentOf(nodes||selNodes(),edges||selEdges());return pasteFragment(f,null,null,off,noCommit);}
// Duplicate a node next to itself on one side and connect the two (the quick-add arrows).
function cloneDir(id,side){const n=nodeById(id);if(!n)return;const gap=n.kind==='icon'?110:70;const d=PORTS[side];const c=clone(n);c.id=uid();c.x=n.x+d[2]*(n.w+gap);c.y=n.y+d[3]*(n.h+gap+(n.kind==='icon'&&side==='s'?20:0));
  c.data={};for(const k of['group','ifaces','portInfo','locked'])delete c[k];addNodes([c]);const opp={n:'s',s:'n',e:'w',w:'e'}[side];pg().edges.push(makeEdge({id:n.id,port:side},{id:c.id,port:opp}));commit();renderProps();}
// Bring forward / send backward / to front / to back, within the node and edge lists.
function zOrder(kind){const p=pg();const ids=new Set(sel);const arrs=[p.nodes,p.edges];for(const arr of arrs){const picked=arr.filter(o=>ids.has(o.id));if(!picked.length)continue;
  if(kind==='front'){const rest=arr.filter(o=>!ids.has(o.id));arr.length=0;arr.push(...rest,...picked);}
  else if(kind==='back'){const rest=arr.filter(o=>!ids.has(o.id));arr.length=0;arr.push(...picked,...rest);}
  else if(kind==='fwd'){for(let i=arr.length-2;i>=0;i--)if(ids.has(arr[i].id)&&!ids.has(arr[i+1].id))[arr[i],arr[i+1]]=[arr[i+1],arr[i]];}
  else{for(let i=1;i<arr.length;i++)if(ids.has(arr[i].id)&&!ids.has(arr[i-1].id))[arr[i],arr[i-1]]=[arr[i-1],arr[i]];}}
  commit();requestRender();}
// Everything that moves when these shapes move: a zone takes along what is inside it (unless "carry contents" is off),
// and what is locked stays. Dragging, the arrow keys, Align and Distribute all follow this one rule.
function movingIds(nodes){const ids=new Set(nodes.filter(n=>!n.locked&&editable(n)).map(n=>n.id));
  for(const id of [...ids]){const c=nodeById(id);if(c.kind==='container'&&c.style.carry!==false){const cb=nodeBox(c);for(const n of pg().nodes)if(!ids.has(n.id)&&!n.locked&&editable(n)&&n!==c&&inside(nodeBox(n),cb)&&!(n.kind==='rackdev'&&c.type==='rack'&&typeof rackOf==='function'&&rackOf(n)!==c))ids.add(n.id);}}
  return ids;}
// Move shapes, each by its own [dx, dy]. The bends of a connector go along when both of its ends move by the same amount.
function shiftNodes(by){for(const[id,[dx,dy]]of by){const n=nodeById(id);n.x+=dx;n.y+=dy;}
  for(const e of pg().edges){const a=e.s.id&&by.get(e.s.id),b=e.t.id&&by.get(e.t.id);if(a&&b&&Math.abs(a[0]-b[0])<.01&&Math.abs(a[1]-b[1])<.01)e.pts=e.pts.map(q=>({x:q.x+a[0],y:q.y+a[1]}));}}
// What Align and Distribute place: single shapes, and as one piece each a zone with its contents and a group. When the
// selection is just one group, its members are placed one by one.
function arrangeUnits(){const ns=selNodes().filter(n=>!n.locked&&editable(n)),inZone=new Set();
  for(const c of ns)if(c.kind==='container'&&c.style.carry!==false){const ids=movingIds([c]);ids.delete(c.id);ids.forEach(id=>inZone.add(id));}
  const own=ns.filter(n=>!inZone.has(n.id)),by=new Map(),units=own.length?own:ns;for(const n of units){const k=n.group?'g'+n.group:n.id;if(!by.has(k))by.set(k,[]);by.get(k).push(n);}
  return(by.size>1?[...by.values()]:units.map(n=>[n])).map(u=>({ids:movingIds(u),box:unionBox(u.map(nodeBox))}));}
const placeUnits=moves=>{const by=new Map();for(const[u,dx,dy]of moves)for(const id of u.ids)by.set(id,[dx,dy]);shiftNodes(by);commit();requestRender();};
// Align two or more unlocked shapes on the left, centre, right, top, middle or bottom of their
// bounding box.
function align(kind){const us=arrangeUnits();if(us.length<2)return;const b=unionBox(us.map(u=>u.box));
  placeUnits(us.map(u=>{const q=u.box;return[u,kind==='left'?b.x-q.x:kind==='right'?b.x+b.w-q.x-q.w:kind==='center'?b.x+b.w/2-q.x-q.w/2:0,kind==='top'?b.y-q.y:kind==='bottom'?b.y+b.h-q.y-q.h:kind==='middle'?b.y+b.h/2-q.y-q.h/2:0];}));}
// Space three or more shapes evenly between the outermost two.
function distribute(axis){const us=arrangeUnits();if(us.length<3)return;const h=axis==='h',k=h?'x':'y',s=h?'w':'h';us.sort((a,b)=>a.box[k]-b.box[k]);
  const from=us[0].box[k],to=Math.max(...us.map(u=>u.box[k]+u.box[s])),gap=(to-from-us.reduce((a,u)=>a+u.box[s],0))/(us.length-1);let cur=from;
  placeUnits(us.map(u=>{const d=cur-u.box[k];cur+=u.box[s]+gap;return[u,h?d:0,h?0:d];}));}
// Give the other shapes the size of the first one. The height of a rack and of a rack device is a number of units, so it
// is only passed on to the same kind; what is locked keeps its size.
function matchSize(){const ns=selNodes();if(ns.length<2)return;const r=ns[0],sort=n=>n.kind==='rackdev'?'device':n.kind==='container'&&n.type==='rack'?'rack':'';let k=0;
  for(const n of ns.slice(1)){if(n.locked||!editable(n)||sort(n)!==sort(r))continue;k++;if(sort(n)==='rack')for(const f of['units','rk'])if(r.style[f]!=null)n.style[f]=r.style[f];if(sort(n)==='device'){n.style.u=r.style.u||Math.max(1,Math.round(r.h/20));if(rackOf(n))continue;}n.w=r.w;n.h=r.h;}
  if(!k)return toast('Nothing to change: what is locked, a rack or a rack device keeps its size');if(sort(r)==='device')snapRackDevices(ns.slice(1).filter(n=>!n.locked&&rackOf(n)).map(n=>n.id));commit();requestRender();}
// Groups are a shared group id on each member (no container object).
function groupSel(){const ns=selNodes();if(ns.length<2)return;const g=uid();ns.forEach(n=>n.group=g);commit();toast('Grouped');renderProps();}
function ungroupSel(){selNodes().forEach(n=>delete n.group);commit();toast('Ungrouped');renderProps();}
// Lock the selection; only when all of it is locked, unlock it.
function lockSel(v){const ns=selNodes(),to=v??!ns.every(n=>n.locked);ns.forEach(n=>n.locked=to);commit();requestRender();renderProps();}
// Format painter: copy one item's style, paste it onto the selection (node styles onto nodes,
// edge styles onto edges).
let styleClip=null;
function copyStyle(){const o=selNodes()[0]||selEdges()[0];if(!o)return;styleClip={kind:o.kind?'node':'edge',nk:o.kind,style:clone(o.style),route:o.route};toast('Style copied');}
function pasteStyle(){if(!styleClip)return toast('Copy a style first');if(styleClip.kind==='node')selNodes().forEach(n=>{if(n.kind===styleClip.nk)n.style=Object.assign(n.style,clone(styleClip.style));else for(const k of['fill','stroke','text','fs','sw','dash','opacity','color'])if(k in styleClip.style&&k in n.style)n.style[k]=styleClip.style[k];});
  else selEdges().forEach(e=>{e.style=clone(styleClip.style);e.route=styleClip.route;});commit();requestRender();renderProps();}
function selectAll(){sel=new Set([...pg().nodes,...pg().edges].filter(o=>editable(o)).map(o=>o.id));selChanged();}
function nudge(dx,dy){const ids=movingIds(selNodes());if(!ids.size)return;shiftNodes(new Map([...ids].map(id=>[id,[dx,dy]])));requestRender();clearTimeout(nudge.t);nudge.t=setTimeout(nudgeDone,350);}
function nudgeDone(){if(!nudge.t)return;clearTimeout(nudge.t);nudge.t=0;commit();}
// Rotate shapes, icons and images by d degrees (other kinds do not rotate).
function rotateSel(d){selNodes().forEach(n=>{if(!n.locked&&editable(n)&&['shape','icon','image'].includes(n.kind))n.rot=(((n.rot||0)+d)%360+360)%360;});commit();requestRender();}

let autoLayout;   // Arrange > Auto layout: ja_layout.js

/* ---------- keyboard ---------- */
// True when keystrokes belong to a text field rather than to canvas shortcuts.
function isTyping(t){return t&&(t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.tagName==='SELECT'||t.isContentEditable);}
// Global keyboard shortcuts. Text fields keep their keys (Escape still closes the dialog or pop-over
// they are in); Enter / Space activate focused buttons and menu items as usual.
window.addEventListener('keydown',e=>{
  if(e.key===' '&&!isTyping(e.target)){spaceDown=true;svg.classList.add('tool-pan');}
  if(isTyping(e.target)){if(e.key==='Escape'){if(e.target.closest&&e.target.closest('.scrim')&&document.querySelector('.scrim')){closeDialog();return;}const inPop=e.target.closest&&e.target.closest('#ctxPop,.menu,#quick');e.target.blur();if(inPop){if(typeof closePop==='function'&&e.target.closest('#ctxPop'))closePop();closeFloating();}}return;}
  if((e.key==='Enter'||e.key===' ')&&e.target.closest&&e.target.closest('button,a,summary,[role=menuitem],[role=tab]'))return;
  const mod=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(document.querySelector('.scrim')){if(e.key==='Escape')closeDialog();return;}
  // Escape: close pop-overs, cancel a drag, return to the select tool, then clear the selection.
  if(e.key==='Escape'){closeFloating();if(op)abortOp();if(tool!=='select')setTool('select');else if(sel.size){sel.clear();selChanged();}return;}
  if(mod&&k==='z'){e.preventDefault();e.shiftKey?redo():undo();return;}
  if(mod&&k==='y'){e.preventDefault();redo();return;}
  if(mod&&k==='c'){if(copySel())e.preventDefault();return;}
  if(mod&&k==='x'){e.preventDefault();cutSel();return;}
  if(mod&&k==='v'){pasteSeen=false;setTimeout(()=>{if(!pasteSeen&&clip)pasteClip();},120);return;}
  if(mod&&k==='d'){e.preventDefault();if(sel.size){duplicate();}return;}
  if(mod&&k==='a'){e.preventDefault();selectAll();return;}
  if(mod&&k==='g'){e.preventDefault();e.shiftKey?ungroupSel():groupSel();return;}
  if(mod&&k==='l'){e.preventDefault();lockSel();return;}
  if(mod&&k==='s'){e.preventDefault();saveLocal();toast('Saved in this browser. Use Export to keep a file.');return;}
  if(mod&&k==='e'){e.preventDefault();openExport();return;}
  if(mod&&k==='f'){e.preventDefault();const f=$('#find');if(f.offsetParent)f.focus();else openFind();return;}
  if(mod&&(k==='='||k==='+')){e.preventDefault();setZoom(pg().view.z*1.2);return;}
  if(mod&&k==='-'){e.preventDefault();setZoom(pg().view.z/1.2);return;}
  if(mod&&k==='0'){e.preventDefault();setZoom(1);return;}
  if(mod&&e.key===']'){e.preventDefault();zOrder(e.shiftKey?'front':'fwd');return;}
  if(mod&&e.key==='['){e.preventDefault();zOrder(e.shiftKey?'back':'bwd');return;}
  if(mod&&e.altKey&&k==='c'){copyStyle();return;}
  if(mod)return;
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deleteSel();return;}
  // Arrow keys nudge the selection 1 px (a grid step with Shift).
  if(e.key.startsWith('Arrow')&&sel.size){e.preventDefault();const s=e.shiftKey?(pg().settings.gridSize||20):1;nudge(e.key==='ArrowLeft'?-s:e.key==='ArrowRight'?s:0,e.key==='ArrowUp'?-s:e.key==='ArrowDown'?s:0);return;}
  if(e.key==='Enter'||e.key==='F2'){const o=selNodes()[0]||selEdges()[0];if(o){e.preventDefault();editLabel(o,!o.kind);}return;}
  if(e.key==='+'||e.key==='='){setZoom(pg().view.z*1.2);return;}if(e.key==='-'){setZoom(pg().view.z/1.2);return;}
  if(e.key==='!'||(e.shiftKey&&e.key==='1')){fit();return;}if(e.shiftKey&&e.key==='2'){const b=unionBox(selNodes().map(nodeBox));if(b)fit(b);return;}
  if(e.key==='?'){openHelp();return;}
  // Single-letter tool keys.
  const T={v:'select',m:'marquee',h:'pan',c:'connect',t:'text',n:'note',r:'rect',o:'ellipse',z:'zone'};if(T[k]){setTool(T[k]);return;}
  if(k==='g'){toggleGrid();return;}
  if(k==='l'&&e.shiftKey){layoutMenu();return;}
});
window.addEventListener('keyup',e=>{if(e.key===' '){spaceDown=false;svg.classList.toggle('tool-pan',tool==='pan');}});
let pasteSeen=false;
// System paste: an image becomes an image node; a VisionChart fragment pastes as shapes (the newer
// of the in-app clipboard and the system one wins); a whole VisionChart document opens; any other
// text becomes a text label (up to 2,000 characters).
window.addEventListener('paste',e=>{if(isTyping(e.target))return;pasteSeen=true;const dt=e.clipboardData;if(!dt)return;
  for(const it of dt.items||[]){if(it.kind==='file'&&it.type.startsWith('image/')){e.preventDefault();readImage(it.getAsFile());return;}}
  const txt=dt.getData('text/plain');if(txt){try{const o=JSON.parse(txt);if(o&&o.patchbay==='fragment'){e.preventDefault();const use=clip&&(!o.ts||clip.ts>o.ts)?clip:o;clip=use;pasteFragment(use,null,null,pasteOff(use.ts));return;}if(o&&o.app==='patchbay'&&o.pages){e.preventDefault();openDoc(o);return;}}catch(_){}
    if(clip&&txt===JSON.stringify(clip)){e.preventDefault();pasteClip();return;}
    e.preventDefault();if(pasteOffer(txt,dt.getData('text/html')))return;const c=viewCenter();const n=makeNode(LIB.find(i=>i.id==='s_text_basic'),c.x,c.y);n.label=txt.slice(0,2000);n.w=Math.min(400,Math.max(140,measure(txt.split('\n')[0],13)+20));n.h=Math.max(36,txt.split('\n').length*17+10);addNodes([n]);commit();return;}
  if(clip){e.preventDefault();pasteClip();}});
function viewCenter(){const r=svg.getBoundingClientRect();return toWorld(r.left+r.width/2,r.top+r.height/2-30);}
// Image from paste, drop or file picker: refuse files over 4 MB (diagrams stay light), scale to fit
// 320 px, place at the view centre.
function readImage(file){if(!file)return;if(file.size>4e6){toast('Image is over 4 MB. Use a smaller one so the diagram stays light.');return;}const fr=new FileReader();fr.onload=()=>{const img=new Image();img.onload=()=>{const c=viewCenter();const sc=Math.min(1,320/Math.max(img.width,img.height));
  const n={id:uid(),kind:'image',type:'image',x:Math.round(c.x-img.width*sc/2),y:Math.round(c.y-img.height*sc/2),w:Math.round(img.width*sc),h:Math.round(img.height*sc),rot:0,label:'',src:fr.result,style:defaultStyle('image'),data:{},layer:pg().activeLayer};addNodes([n]);commit();};img.src=fr.result;};fr.readAsDataURL(file);}

