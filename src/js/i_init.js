/*
 * i_init.js — start-up (runs last, after every module has installed its extensions)
 */
/* ============================== INIT ============================== */
/* the outermost renderProps wrapper: inspector controls get their accessible names in the same task they are drawn,
   so nothing that reads the inspector right after a redraw sees them unnamed (the observer covers everything else) */
{const _rpA11y=renderProps;renderProps=function(){const r=_rpA11y.apply(this,arguments);try{a11yFix(document.getElementById('propBody'));}catch(_){}return r;};}
// Start-up sequence:
//   1. apply the saved theme and overview-map preference
//   2. restore the autosaved document (sanitised like an opened file); a document too large for
//      localStorage is only a pointer there and is read from IndexedDB after first paint
//   3. with nothing saved, open the example document (homelab, office VLANs, sensor board,
//      charts, attack path and isometric homelab pages)
//   4. draw the chrome (tools, menus, library, page tabs), choose panel visibility for the
//      screen width, seed the undo history, render and fit
// While an IndexedDB restore is pending, restoring is true so autosave cannot overwrite the stored
// document with the placeholder on screen.
// Templates get the same treatment as imported diagrams: cables around shapes and names, labels side by side. Not
// those where every line is drawn on purpose.
const AS_DRAWN=['sequence','iso','fulladder','ladder','sensorboard','555','cabling'];
for(const t of TEMPLATES){const build=t.build;if(!AS_DRAWN.includes(t.id))t.build=()=>{const p=build();routeAround(p);return p;};}
(function init(){
  setTheme(theme);
  if(LS.get('patchbay.mm')==='0')$('#minimap').hidden=true;
  let loaded=null,inIdb=false;try{const s=LS.get('patchbay.doc');if(s){const d=JSON.parse(s);if(d&&d.app==='patchbay'&&d.idb)inIdb=true;else if(d&&d.app==='patchbay'&&d.pages?.length)loaded=sanitizeDoc(d).doc;}}catch(_){}
  if(!loaded){loaded=newDoc();doc=loaded;loaded.title='Examples: networks, circuits & charts';const T_=id=>TEMPLATES.find(t=>t.id===id).build();loaded.pages=[TEMPLATES[0].build(),T_('office'),T_('sensorboard'),T_('charts'),TEMPLATES[4].build(),TEMPLATES[8].build()];loaded.pages[0].name='Homelab (example)';joined(...loaded.pages);}
  doc=loaded;doc.pages.forEach(p=>{p.view=p.view||{x:80,y:60,z:1};});
  renderTools();renderMenus();fitMenubar();renderLibrary();renderPages();setTool('select');
  if(innerWidth<=900){$('#main').classList.remove('libopen','propopen');}
  if(innerWidth>900&&innerWidth<1180)$('#main').classList.add('noprops');
  syncPanelBtns();hist.cur=hsnap(null);updateUndo();
  // A stored diagram that cannot be shown is offered as a file instead of leaving an empty window.
  try{render();renderProps();}catch(err){console.warn(err);const raw=LS.get('patchbay.doc')||'';doc=newDoc();hist.cur=hsnap(null);refreshAll();
    openDialog('The stored diagram could not be shown','<p style="margin:0;line-height:1.5">Download it before you go on: the next change here replaces it in this browser.</p>','<button class="btn" data-x>Go on without it</button><button class="btn primary" id="rsGo">Download it</button>','sm').querySelector('#rsGo').onclick=()=>{nativeDownload('stored-diagram.visionchart.json',raw);closeDialog();};}
  const fresh=!LS.get('patchbay.doc');
  requestAnimationFrame(()=>{if(fresh||!pg().view||pg().view.z===1&&pg().view.x===80)fit();else render();});
  if(LS.get('patchbay.doc'))$('#stSave').textContent='Restored from this browser';else $('#stSave').textContent='Example diagram · edits save in this browser';
  /* a document too big for localStorage lives in IndexedDB: show it as soon as it is read; nothing is saved over it meanwhile */
  if(inIdb){restoring=true;$('#stSave').textContent='Restoring from this browser…';
    DOCDB.get().then(s=>{const d=s&&JSON.parse(s);if(!(d&&d.app==='patchbay'&&d.pages?.length))throw new Error('empty');const r=sanitizeDoc(d).doc;r.pages.forEach(p=>{p.view=p.view||{x:80,y:60,z:1};});
        doc=r;docInIdb=true;sel.clear();hist.undo.length=0;hist.redo.length=0;hist.cur=hsnap(null);restoring=false;refreshAll();requestAnimationFrame(()=>fit());$('#stSave').textContent='Restored from this browser';})
      .catch(()=>{restoring=false;$('#stSave').textContent='Couldn’t restore the saved diagram';toast('The diagram saved in this browser could not be read back. If you exported it, open the file.',9000);});}
  // After a crash IndexedDB may hold a newer version than localStorage. Whoever has begun to work by then finds it
  // among the saved copies. What belongs to a server is fetched from there.
  else{const at=+LS.get('patchbay.at')||0,seq=saveSeq;DOCDB.at().then(t=>{if(!(t>at))return;return DOCDB.get().then(s=>{const d=s&&JSON.parse(s);if(!(d&&d.app==='patchbay'&&d.pages?.length)||typeof LINKS!=='undefined'&&LINKS[d.uid])return;
        if(saveSeq!==seq||hist.undo.length||op||ui.editing){DOCDB.keep('crash',s).catch(()=>{});return;}
        const r=sanitizeDoc(d).doc;r.pages.forEach(p=>{p.view=p.view||{x:80,y:60,z:1};});doc=r;sel.clear();hist.redo.length=0;hist.cur=hsnap(null);refreshAll();saveLocal();requestAnimationFrame(()=>fit());$('#stSave').textContent='Restored from this browser';toast('The last changes before the browser stopped are back');});}).catch(()=>{});}
})();
