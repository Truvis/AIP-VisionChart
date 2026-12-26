/*
 * srv_store.js: saving to the VisionChart server (Docker build only)
 *
 * build.py leaves this file out of dist/visionchart.html; only the page the server hands out has it.
 * It is the one place in the project that makes requests, and all of them go through srvApi() to the
 * page's own origin, which the page's Content-Security-Policy also enforces.
 *
 * How a diagram and the server stay in step:
 *   - Every diagram that is opened gets a session id (doc.uid). LINKS maps it to { id, rev, h }: the diagram
 *     on the server, the revision this browser last saw, and a checksum of its content. The map, not the document, holds the link, so
 *     undoing back to another diagram can never write that diagram's content over this one.
 *   - Ctrl+S saves by hand and creates the diagram on first use. After that, changes are sent two seconds
 *     after the last edit as autosaves, which the server merges into one version per stretch of work.
 *   - Saves go out one at a time, in order (QUEUE). Each holds the content of the moment it was asked for, so
 *     opening another diagram, or naming a version while an autosave is on its way, loses nothing.
 *   - Each save names the revision it is based on. If someone else saved in between, the server refuses
 *     and the user chooses: take theirs, keep both, or overwrite. No choice destroys the other version. If the
 *     diagram is no longer open there is nobody to ask, so the edits are kept as a separate copy.
 *   - The normal autosave in this browser keeps running, so work survives a server that is down. It notes the
 *     revision it is based on (patchbay.srvbase): two tabs share the autosave but not their revisions.
 */
/* ============================== SERVER STORAGE ============================== */
const LINKS=(()=>{try{const m=JSON.parse(LS.get('patchbay.srv')||'{}');return m&&typeof m==='object'&&!Array.isArray(m)?m:{};}catch(_){return{};}})();
const SRV={ready:false,signedIn:false,password:true,timer:0,retry:0,sent:new Map(),unsent:[],asking:false,told:'',tab:uid(),maxBytes:25<<20};
// Store the link of one diagram. Other tabs keep theirs in the same place, so only this key is changed.
function linksSave(key){let m={};try{m=JSON.parse(LS.get('patchbay.srv')||'{}')||{};}catch(_){}delete m[key];if(LINKS[key])m[key]=LINKS[key];const old=Object.keys(m);for(const k of old.slice(0,Math.max(0,old.length-40)))delete m[k];LS.set('patchbay.srv',JSON.stringify(m));}
const srvLink=()=>doc.uid?LINKS[doc.uid]:undefined;
// The document as it is sent. View (pan and zoom), the session id and the mark of the untouched examples stay out, so
// scrolling around is not a change, and two saves of the same content are recognised as equal.
const srvBody=()=>JSON.stringify(doc,function(k,v){return k==='view'||k==='uid'||k==='demo'&&this===doc?undefined:v;});
// Checksum of a body, to tell whether anything changed since a revision. Not for security.
function srvHash(s){let a=0xdeadbeef,b=0x41c6ce57;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677);}return(a>>>0).toString(36)+(b>>>0).toString(36)+s.length.toString(36);}
class SrvError extends Error{constructor(status,data){super(data&&data.error||(status?`the server answered ${status}`:'the server cannot be reached'));this.status=status;this.data=data||{};}}
// The only request function. path is always below /api of this page's own origin.
async function srvApi(method,path,body,headers){let r;try{r=await fetch('/api'+path,{method,headers:Object.assign(body===undefined?{}:{'Content-Type':'application/json'},headers||{}),body,credentials:'same-origin',cache:'no-store',redirect:'error'});}catch(_){throw new SrvError(0);}
  let data=null;try{data=await r.json();}catch(_){}
  if(r.status===401&&path!=='/login'){SRV.signedIn=false;srvStatus();}if(!r.ok)throw new SrvError(r.status,data);return{data,etag:r.headers.get('ETag')};}

/* ---------- status line ---------- */
function srvStatus(t){const el=$('#stSrv');if(!el)return;const l=srvLink();el.textContent=t||(!SRV.ready?'Server not reachable · kept in this browser':!SRV.signedIn?'Signed out of the server':l&&SRV.unsent.some(j=>j.key===doc.uid)?`Not saved on the server · kept in this browser · version ${l.rev} is there`:l?`On the server · version ${l.rev}`:'Not on the server · Ctrl+S saves it');}
{const s=document.createElement('button');s.id='stSrv';s.type='button';s.title='Server storage';s.onclick=()=>SRV.signedIn?openServer():srvSignIn();$('#status').prepend(s);}

/* ---------- sign in ---------- */
// check: afterwards, compare the open diagram with the server (not needed when a save follows anyway).
function srvSignIn(check=true){return new Promise(res=>{const d=openDialog('Sign in',`<p class="muted" style="margin:0">Diagrams on this server are protected by a password. Work you have open stays in this browser meanwhile.</p><label class="fld"><span>Password</span><input id="srvPw" type="password" autocomplete="current-password"></label><p id="srvPwMsg" class="hly-err" role="alert" style="margin:0"></p>`,`<button class="btn" data-x>Work without the server</button><button class="btn primary" id="srvPwGo">Sign in</button>`,'sm');
    const i=d.querySelector('#srvPw'),go=d.querySelector('#srvPwGo');i.focus();i.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter')go.click();});
    go.onclick=async()=>{if(!i.value)return;go.disabled=true;try{await srvApi('POST','/login',JSON.stringify({password:i.value}));SRV.signedIn=SRV.ready=true;closeDialog();srvStatus();if(check){srvCheck();if(SRV.unsent.length)srvRetry();}res(true);}catch(e){d.querySelector('#srvPwMsg').textContent=e.status===401?'That password is not right.':e.message+'.';go.disabled=false;i.select();}};
    new MutationObserver((_,o)=>{if(!d.isConnected){o.disconnect();res(SRV.signedIn);}}).observe(document.body,{childList:true});});}

/* ---------- saving ---------- */
// The document restored at start-up has no session id yet. Give it one, and give the same one to its
// undo steps, so undoing an edit does not look like switching to another diagram. Steps beyond another diagram
// belong to a third one: with the same id its content would be saved over this one.
function srvUid(){if(doc.uid)return;doc.uid=uid();for(const L of[hist.undo,hist.redo])for(let i=L.length-1;i>=0;i--){const e=L[i];if(!e||!e.h)continue;const o=JSON.parse(e.h);if(o.uid)break;o.uid=doc.uid;e.h=JSON.stringify(o);}hist.cur=hsnap(hist.cur);scheduleSave();}   // stored here too, or a reload would lose the link
// Save now. auto: autosave (silent, merged in history). note: name of the version. Resolves to true when the
// server has the content.
const QUEUE=[];   // QUEUE[0] is on its way
async function srvSave(auto,note=''){if(!SRV.signedIn){if(auto)return false;if(!await srvSignIn(false))return false;}
  clearTimeout(SRV.timer);SRV.timer=0;srvUid();const key=doc.uid,body=srvBody();if(!LINKS[key]&&auto)return false;
  const last=QUEUE.filter(j=>j.key===key).pop();if(auto&&(last?last.body:SRV.sent.get(key))===body)return last?last.done:true;
  // The limit is in bytes; only text that could reach it is measured.
  if(body.length*3>SRV.maxBytes&&new Blob([body]).size>SRV.maxBytes){srvStatus('Too large for the server · kept in this browser');if(!auto)toast('This diagram is larger than the server accepts. Export it as a file instead.',6000);return false;}
  return srvQueue({key,body,auto:!!auto,note,title:doc.title||'Untitled diagram'});}
function srvQueue(j){j.done=new Promise(r=>j.end=r);const w=QUEUE.length>1&&QUEUE[QUEUE.length-1];
  if(w&&w.key===j.key&&w.auto){QUEUE.pop();j.done.then(w.end);}   // an autosave that has not left yet is replaced by the newer content
  QUEUE.push(j);if(QUEUE.length===1)srvPump();return j.done;}
async function srvPump(){while(QUEUE.length){const j=QUEUE[0];let ok=false;try{ok=await srvSend(j);}catch(e){toast('Not saved on the server: '+e.message,6000);}QUEUE.shift();j.end(ok);}}
// Take every waiting save of one diagram out of the queue (the one on its way stays).
function srvUnqueue(key){const a=[];for(let i=QUEUE.length-1;i>0;i--)if(QUEUE[i].key===key)a.unshift(...QUEUE.splice(i,1));a.forEach(j=>j.end(false));return a;}
async function srvSend(j){const link=LINKS[j.key],here=()=>doc.uid===j.key;if(!link&&j.auto)return false;if(here())srvStatus('Saving to the server…');
  // own: this browser saved the current version, too. Only then may an autosave replace it in the history.
  const pay=t=>`{"doc":${t},"auto":${j.auto},"own":${!!(link&&link.own)},"note":${JSON.stringify(j.note)}}`;
  try{const r=link?await srvApi('PUT','/diagrams/'+link.id,pay(j.body),{'If-Match':String(link.rev)}):await srvApi('POST','/diagrams',pay(j.body));
    LINKS[j.key]={id:r.data.id,rev:r.data.rev,h:srvHash(j.body),own:true};SRV.sent.set(j.key,j.body);SRV.unsent=SRV.unsent.filter(x=>!(x.auto&&x.key===j.key));SRV.ready=true;SRV.told='';linksSave(j.key);srvBase(j.key);srvStatus();
    if(!j.auto)toast(link?`Saved on the server as version ${r.data.rev}`:'Saved on the server. Changes from now on are saved there automatically.',link?2200:4500);return true;}
  catch(e){SRV.ready=e.status!==0;srvStatus();
    if(e.status===409){const all=[j,...srvUnqueue(j.key)],top=all[all.length-1],note=all.map(x=>x.note).filter(Boolean).pop()||'';
      if(here())srvConflict(j.key,e.data.current,note);
      else{const d=JSON.parse(top.body);d.title=top.title+' (my copy)';const c=(await srvApi('POST','/diagrams',JSON.stringify({doc:d,note}))).data;LINKS[j.key]={id:c.id,rev:c.rev};linksSave(j.key);toast(`“${top.title}” was changed elsewhere too. Your last edits to it are on the server as “${d.title}”.`,9000);}}
    else if(e.status===404&&link){delete LINKS[j.key];linksSave(j.key);srvStatus();toast('This diagram is no longer on the server (deleted or in the trash). Ctrl+S saves it as a new one.',7000);}
    else if(e.status===401||e.status===0||e.status===429||e.status>=500){   // kept, and sent when the server takes it
      if(j.auto)SRV.unsent=SRV.unsent.filter(x=>!(x.auto&&x.key===j.key));SRV.unsent.push(j);srvStatus();
      if(e.status===401){if(!j.auto)whenFree(()=>srvSignIn(false).then(ok=>ok&&srvRetry()));}
      else{clearTimeout(SRV.retry);SRV.retry=setTimeout(srvRetry,15000);if(!j.auto||e.status&&SRV.told!==e.message)toast(e.status?`Not saved on the server: ${e.message}. Your work is kept in this browser and sent again shortly.`:'The server cannot be reached. Your work is kept in this browser and sent when the server is back.',6000);SRV.told=e.message;}}
    else if(!j.auto||SRV.told!==e.message){SRV.told=e.message;toast('Not saved on the server: '+e.message,6000);}return false;}}
// Send what could not be sent: named versions and diagrams that are no longer open as they were, then the
// open diagram as it is now.
function srvRetry(){clearTimeout(SRV.retry);if(!SRV.signedIn)return;for(const j of SRV.unsent.splice(0))if(!j.auto||j.key!==doc.uid)srvQueue({key:j.key,body:j.body,auto:j.auto,note:j.note,title:j.title});if(srvLink())srvSave(true);}
// Leaving is safe when the server has the diagram as it is now.
nowhere=()=>(saveWarned||writing>0)&&!(srvLink()&&SRV.sent.get(doc.uid)===srvBody());
function srvLater(ms=2000){if(!srvLink()||!SRV.signedIn||SRV.asking)return;clearTimeout(SRV.timer);SRV.timer=setTimeout(()=>srvSave(true),ms);}
// Every local autosave is followed by one to the server. Beside it stands the revision it is based on:
// written by the tab that made the autosave, and raised only by that tab's own saves.
const srvBaseGet=()=>{try{return JSON.parse(LS.get('patchbay.srvbase')||'{}')||{};}catch(_){return{};}};
function srvBase(key){const b=srvBaseGet();if(key&&(b.tab!==SRV.tab||b.uid!==key))return;const u=key||doc.uid;LS.set('patchbay.srvbase',JSON.stringify({uid:u||'',rev:LINKS[u]?.rev||0,h:LINKS[u]?.h,tab:SRV.tab}));}
const _slV0=saveLocal;saveLocal=function(){const r=_slV0.apply(this,arguments);if(!restoring){srvBase();srvLater();}return r;};

// Someone else saved in between. Each way out keeps both versions somewhere.
function srvConflict(key,cur,note=''){if(SRV.asking||doc.uid!==key)return;SRV.asking=true;srvStatus('Changed by someone else');whenFree(()=>{if(doc.uid!==key){SRV.asking=false;srvStatus();return;}const v=cur.versions&&cur.versions[0];
  const d=openDialog('Changed by someone else',`<p style="margin:0;line-height:1.5">“${esc(cur.title)}” was saved from another browser${v?` at ${esc(new Date(v.time).toLocaleString())}`:''} (version ${cur.rev}) while you were working on an older version.</p>
   <ul class="srvchoice"><li><b>Load theirs</b> shows their version. Yours is kept under File › Saved copies.</li><li><b>Save mine as a copy</b> puts yours on the server as a separate diagram.</li><li><b>Replace theirs</b> saves yours as the newest version. Theirs stays in the version history.</li></ul>`,
   `<button class="btn" id="cfTheirs">Load theirs</button><button class="btn" id="cfOver">Replace theirs</button><button class="btn primary" id="cfCopy">Save mine as a copy</button>`,'sm');
  const done=()=>{SRV.asking=false;closeDialog();};
  d.querySelector('#cfTheirs').onclick=()=>{done();srvOpen(cur.id,0,false);};
  d.querySelector('#cfOver').onclick=()=>{done();LINKS[key]={id:cur.id,rev:cur.rev};srvSave(false,note);};
  d.querySelector('#cfCopy').onclick=()=>{done();delete LINKS[key];doc.title=(doc.title||'Untitled diagram')+' (my copy)';$('#docTitle').value=doc.title;commit();srvSave(false,note);};
  new MutationObserver((_,o)=>{if(!d.isConnected){o.disconnect();SRV.asking=false;srvStatus();}}).observe(document.body,{childList:true});});}

/* ---------- opening ---------- */
let _srvOpening=false;
// Every opened document is a new session with its own link; only srvOpen attaches it to the server. A
// link inside a file is ignored: it could point at a diagram that has moved on since.
const _odV0=openDoc;openDoc=function(d){finishText();if(d&&typeof d==='object'&&Array.isArray(d.pages)&&!_srvOpening){if(srvLink())srvSave(true);   // edits of the last two seconds, before the diagram changes
    d.uid=uid();}const r=_odV0.apply(this,arguments);srvStatus();return r;};
// Undo and redo can lead to another diagram too. The one left behind is not saved then: on the way back it was
// undone step by step, and that must not replace the work the server has.
const srvAround=f=>function(){const was=doc.uid;const r=f.apply(this,arguments);if(doc.uid!==was){clearTimeout(SRV.timer);SRV.timer=0;}srvStatus();return r;};undo=srvAround(undo);redo=srvAround(redo);
// keep: first save what is open (not after a conflict, where the user has just decided against it).
async function srvOpen(id,rev,keep=true){try{if(keep&&srvLink()&&!await srvSave(true)&&SRV.asking)return false;const r=await srvApi('GET','/diagrams/'+id+(rev?'/versions/'+rev:''));const d=r.data;if(!d||d.app!=='patchbay')throw new Error('that is not a diagram');
    let cur=+(r.etag||'').replace(/\D/g,'');if(rev)cur=(await srvApi('GET','/diagrams/'+id+'/versions')).data.rev;
    d.uid=uid();LINKS[d.uid]={id,rev:cur};linksSave(d.uid);const kept=keepAside();_srvOpening=true;try{if(openDoc(d)===false){delete LINKS[d.uid];linksSave(d.uid);return false;}}finally{_srvOpening=false;}roomForDrawing();
    if(!rev){const b=srvBody();SRV.sent.set(d.uid,b);LINKS[d.uid].h=srvHash(b);linksSave(d.uid);}srvStatus();const title=doc.title;kept.then(n=>toast(rev?`Version ${rev} is back as the current diagram. Undo returns to the newer one.`:'Opened '+title+keptText(n),rev?5000:n===''?2200:6000));if(rev)srvSave(false,`Restored version ${rev}`);return true;}
  catch(e){toast('Could not open it: '+e.message,5000);return false;}}

// At start-up and after signing in: is there something newer on the server than what this browser kept?
async function srvCheck(){const key=doc.uid,l=srvLink();if(!l||!SRV.signedIn)return;const get=async p=>(await srvApi('GET','/diagrams/'+l.id+p)).data;
  try{const m=await get('/versions'),now=JSON.stringify(await get(''));if(doc.uid!==key||srvLink()!==l||QUEUE.length)return;   // saved or changed meanwhile: that save settles it
    if(now===srvBody()){LINKS[key]={id:l.id,rev:m.rev,h:srvHash(now),own:!!l.own&&m.rev===l.rev};linksSave(key);SRV.sent.set(key,now);srvBase(key);srvStatus();return;}
    if(m.rev===l.rev){srvSave(true);return;}
    // Unchanged here since the revision we know: just take the newer one. Otherwise ask.
    if(l.h===srvHash(srvBody()))srvOpen(l.id,0,false);else srvConflict(key,Object.assign({},m,{versions:m.versions.slice(-1)}));}
  catch(e){if(e.status===404){delete LINKS[key];linksSave(key);}srvStatus();}}

/* ---------- dialogs ---------- */
const srvSize=b=>b>1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
// Diagrams on the server: open, delete (to the trash), restore, search, backup.
async function openServer(trash=false){if(!SRV.signedIn&&!await srvSignIn())return;let list;try{list=(await srvApi('GET',trash?'/trash':'/diagrams')).data;}catch(e){toast('Could not read the list: '+e.message,5000);return;}
  const here=srvLink()?.id;const row=x=>{const v=x.versions&&x.versions[0]||{};return`<tr${trash?'':' class="click"'} data-t="${esc(x.title.toLowerCase())}"><td><b>${esc(x.title)}</b>${x.id===here?' <span class="muted">(open)</span>':''}</td><td class="mono">${esc(new Date(trash?x.deleted:x.updated).toLocaleString())}</td>${v.pages?pagesCell(v.pages):'<td></td>'}<td class="mono">${v.items??''}<span class="rowl"> items</span></td><td class="mono"><span class="rowl">version </span>${x.rev}</td><td>${trash?`<button class="btn" data-srv="restore" data-id="${esc(x.id)}">Restore</button> <button class="btn danger" data-srv="purge" data-id="${esc(x.id)}">Delete for good</button>`:`<button class="btn primary" data-tap data-srv="open" data-id="${esc(x.id)}">Open</button> <button class="btn" data-srv="hist" data-id="${esc(x.id)}">History</button> <button class="btn danger" data-srv="del" data-id="${esc(x.id)}">Delete</button>`}</td></tr>`;};
  const d=openDialog(trash?'Trash on the server':'Diagrams on the server',`<input type="text" id="srvQ" placeholder="Filter by title" aria-label="Filter by title"${list.length>8?'':' hidden'}><div class="tbl-wrap rows"><table><thead><tr><th>Title</th><th>${trash?'Deleted':'Changed'}</th><th>Pages</th><th>Items</th><th>Version</th><th></th></tr></thead><tbody>${list.map(row).join('')||`<tr><td colspan="6" class="muted">${trash?'The trash is empty.':'Nothing here yet. Ctrl+S saves the open diagram.'}</td></tr>`}</tbody></table></div>`,
    `${trash?'<button class="btn" data-srv="back">Back to diagrams</button>':'<button class="btn" data-srv="trash">Trash</button><button class="btn" data-srv="backup">Download backup (.zip)</button>'}${SRV.password?'<button class="btn" data-srv="out">Sign out</button>':''}<span style="flex:1"></span><button class="btn" data-x>Close</button>${trash?'':'<button class="btn primary" data-srv="save">Save this diagram</button>'}`,'lg');
  const q=d.querySelector('#srvQ');q.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});q.oninput=()=>d.querySelectorAll('tr[data-t]').forEach(r=>r.hidden=!r.dataset.t.includes(q.value.trim().toLowerCase()));
  d.addEventListener('click',async e=>{const b=e.target.closest('[data-srv]');if(!b)return;const id=b.dataset.id,name=list.find(x=>x.id===id)?.title||'';b.disabled=true;
    try{switch(b.dataset.srv){case'open':closeDialog();await srvOpen(id);break;case'hist':openHistory(id);break;case'save':closeDialog();await srvSave(false);break;case'trash':openServer(true);break;case'back':openServer();break;
        case'del':await srvApi('DELETE','/diagrams/'+id);if(id===here){delete LINKS[doc.uid];linksSave(doc.uid);srvStatus();}toast(`“${name}” is in the trash`);openServer();break;
        case'restore':await srvApi('POST','/trash/'+id+'/restore');toast(`“${name}” is back`);openServer(true);break;
        case'purge':confirmBox(`Delete “${name}” for good?`,'All of its versions are removed from the server. This cannot be undone.','Delete for good',async()=>{try{await srvApi('DELETE','/trash/'+id);}catch(err){toast('Not deleted: '+err.message,5000);}openServer(true);});break;
        case'out':if(srvLink())await srvSave(true);await srvApi('POST','/logout');SRV.signedIn=false;closeDialog();srvStatus();toast('Signed out. The open diagram stays in this browser.');break;
        case'backup':{const a=document.createElement('a');a.href='/api/backup';a.download='';document.body.appendChild(a);a.click();a.remove();b.disabled=false;}}}
    catch(err){b.disabled=false;toast(err.message,5000);}});}
// What changed between two documents, counted by item id.
function srvDiff(a,b){const idx=d=>{const m=new Map();for(const p of d.pages||[])for(const o of[...(p.nodes||[]),...(p.edges||[])])m.set(o.id,JSON.stringify(o));return m;};const A=idx(a),B=idx(b);let add=0,del=0,chg=0;for(const[k,v]of B)A.has(k)?A.get(k)!==v&&chg++:add++;for(const k of A.keys())if(!B.has(k))del++;
  const t=[add&&`${add} added`,chg&&`${chg} changed`,del&&`${del} removed`].filter(Boolean);return t.length?t.join(', '):'same shapes and connectors';}
// Version history of one diagram: preview any version, see what differs from the newest, restore it.
async function openHistory(id=srvLink()?.id){if(!SRV.signedIn&&!await srvSignIn())return;if(!id){toast('Save the diagram on the server first (Ctrl+S)',4000);return;}if(srvLink()?.id===id)await srvSave(true);
  let m,newest;try{m=(await srvApi('GET','/diagrams/'+id+'/versions')).data;newest=(await srvApi('GET','/diagrams/'+id)).data;}catch(e){toast('Could not read the history: '+e.message,5000);return;}
  const vs=m.versions.slice().reverse();const d=openDialog('Version history · '+m.title,`<div class="srvhist"><div class="srvlist" role="listbox" aria-label="Versions">${vs.map(v=>`<button role="option" data-rev="${v.rev}" aria-selected="false"><b>${v.note?esc(v.note):v.rev===m.rev?'Current version':v.auto?'Autosave':'Saved'}</b><span>${esc(new Date(v.time).toLocaleString())} · v${v.rev} · ${v.items} items · ${srvSize(v.bytes)}</span></button>`).join('')}</div><div class="srvprev"><p class="muted" id="srvInfo">Pick a version to look at it.</p><div id="srvPic"></div></div></div>`,
    `<button class="btn" id="srvName">Save a named version…</button><span style="flex:1"></span><button class="btn" data-x>Close</button><button class="btn primary" id="srvBack" disabled>Restore this version</button>`,'lg');
  if(srvLink()?.id!==id)d.querySelector('#srvName').hidden=true;let pick=0;
  const show=async rev=>{pick=rev;d.querySelectorAll('[data-rev]').forEach(b=>b.setAttribute('aria-selected',String(+b.dataset.rev===rev)));d.querySelector('#srvBack').disabled=rev===m.rev;try{const v=rev===m.rev?newest:(await srvApi('GET',`/diagrams/${id}/versions/${rev}`)).data;if(pick!==rev)return;
      // Cleaned like any opened file before it is drawn.
      const c=sanitizeDoc(JSON.parse(JSON.stringify(v))).doc;const p=c.pages[Math.min(c.active||0,c.pages.length-1)];p.settings=Object.assign(newPage('').settings,p.settings||{});p.nodes.forEach(n=>n.style=Object.assign(defaultStyle(n.kind),n.style));
      d.querySelector('#srvInfo').textContent=`${c.pages.length} page${c.pages.length===1?'':'s'}, showing “${p.name}”. `+(rev===m.rev?'This is the current version.':`From this version to the current one: ${srvDiff(v,newest)}.`);
      const real=doc;let s='';try{doc=c;s=exportSVG(p);}finally{doc=real;}d.querySelector('#srvPic').innerHTML=s;}catch(e){d.querySelector('#srvInfo').textContent='That version could not be shown: '+e.message;}};
  d.querySelector('.srvlist').addEventListener('click',e=>{const b=e.target.closest('[data-rev]');if(b)show(+b.dataset.rev);});
  d.querySelector('#srvBack').onclick=()=>{closeDialog();srvOpen(id,pick);};
  d.querySelector('#srvName').onclick=()=>{const q=openDialog('Save a named version',`<label class="fld"><span>Name</span><input id="srvNote" type="text" maxlength="200" placeholder="Before the firewall change"></label><p class="muted" style="margin:0">Named versions are never merged or pruned.</p>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="srvNoteGo">Save</button>`,'sm');const i=q.querySelector('#srvNote');i.focus();i.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter')q.querySelector('#srvNoteGo').click();});q.querySelector('#srvNoteGo').onclick=async()=>{const t=i.value.trim();if(!t)return i.focus();closeDialog();await srvSave(false,t);};};
  show(m.rev);}

/* ---------- menus, keys, start ---------- */
(function(){const f=MENUS[0][1];MENUS[0][1]=()=>{const a=f();const i=a.findIndex(x=>x&&x.l==='Save in this browser');const add=[{h:'Server'},{l:'Save on the server',k:'Ctrl+S',a:()=>srvSave(false)},{l:'Diagrams on the server…',a:()=>openServer()},{l:'Version history…',dis:()=>!srvLink(),a:()=>openHistory()},'-'];a.splice(i<0?a.length:i,0,...add);const s=a.find(x=>x&&x.l==='Save in this browser');if(s)delete s.k;return a;};})();
try{KCMD.save.l='Save on the server';KCMD.save.a=()=>srvSave(false);KCMDS.push({id:'serverOpen',g:'File',l:'Diagrams on the server',d:[],a:()=>openServer()},{id:'serverHistory',g:'File',l:'Version history',d:[],a:()=>openHistory()});['serverOpen','serverHistory'].forEach(id=>KCMD[id]=KCMDS.find(c=>c.id===id));rebuildKeys();}catch(_){}
{const c=document.createElement('style');c.textContent=`#status{align-items:center}#stSrv{border:0;background:none;color:inherit;font:inherit;line-height:1;cursor:pointer;padding:3px 6px;border-radius:5px}#stSrv:hover{background:var(--panel-2)}.srvchoice{margin:10px 0 0;padding-left:18px;line-height:1.5;font-size:13px}.srvchoice li{margin:5px 0}
.srvhist{display:grid;grid-template-columns:290px minmax(0,1fr);gap:14px;height:min(62vh,620px)}.srvlist{overflow:auto;display:flex;flex-direction:column;gap:5px}.srvlist button{flex:none;text-align:left;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);padding:7px 9px;font:inherit;cursor:pointer;display:flex;flex-direction:column;gap:2px}.srvlist button b{font-size:12.5px}.srvlist button span{font-size:11px;color:var(--ink-2)}
.srvlist button[aria-selected=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}.srvprev{overflow:hidden;display:flex;flex-direction:column;min-width:0}.srvprev p{margin:0 0 8px;font-size:12.5px}#srvPic{flex:1;min-height:0;border:1px solid var(--line);border-radius:8px;overflow:hidden}#srvPic svg{width:100%;height:100%;display:block}
@media (max-width:760px){.srvhist{grid-template-columns:1fr;grid-template-rows:200px 1fr}}`;document.head.appendChild(c);}
(async()=>{try{const m=(await srvApi('GET','/me')).data;SRV.ready=true;SRV.signedIn=m.signedIn;SRV.password=m.password;SRV.maxBytes=m.maxBytes||SRV.maxBytes;}catch(_){}
  // A big diagram is still being read from IndexedDB at this point.
  while(restoring)await new Promise(r=>setTimeout(r,50));const b=srvBaseGet(),l=srvLink();if(l&&b.uid===doc.uid&&b.rev>0&&b.rev<l.rev)LINKS[doc.uid]={id:l.id,rev:b.rev,h:b.h};if(b.uid===doc.uid)srvBase();
  srvStatus();if(SRV.ready&&!SRV.signedIn)srvSignIn();else srvCheck();})();
