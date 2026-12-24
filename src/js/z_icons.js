/*
 * z_icons.js — imported icon sets: vendor icon packs the user already has (SVG, PNG, JPG, GIF,
 * WebP, or a .zip of them) become library sections
 *
 * See the description just below. Icons are stored as data: URIs, so they render through the
 * CSP's img-src data: allowance and an SVG icon is only ever displayed as an image (scripts inside
 * an SVG never run when it is used as an image).
 */
/* ============================== IMPORTED ICON SETS (vendor packs such as Cisco, Azure, AWS) ==============================
   Files you choose (SVG / PNG / JPG, or a .zip of them) are read locally, stored in this browser (IndexedDB) and shown as
   library sections. Nothing is fetched from the network; diagrams embed the images they use, so files stay self-contained. */
// IndexedDB store 'visionchart-icons' with one object store, 'sets' (keyed by set id): open, read
// all, save and delete.
const ICONDB={db:null,open(){return new Promise((res,rej)=>{if(this.db)return res(this.db);let rq;try{rq=indexedDB.open('visionchart-icons',1);}catch(e){return rej(e);}
  rq.onupgradeneeded=()=>{rq.result.createObjectStore('sets',{keyPath:'id'});};rq.onsuccess=()=>{this.db=rq.result;res(this.db);};rq.onerror=()=>rej(rq.error);});},
  async all(){const db=await this.open();return new Promise((res,rej)=>{const t=db.transaction('sets').objectStore('sets').getAll();t.onsuccess=()=>res(t.result||[]);t.onerror=()=>rej(t.error);});},
  async put(s){const db=await this.open();return new Promise((res,rej)=>{const t=db.transaction('sets','readwrite');t.objectStore('sets').put(s);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);});},
  async del(id){const db=await this.open();return new Promise((res,rej)=>{const t=db.transaction('sets','readwrite');t.objectStore('sets').delete(id);t.oncomplete=()=>res();t.onerror=()=>rej(t.error);});}};
let iconSets=[];
/* minimal ZIP reader: central directory + stored/deflated entries (inflateBytes) */
// Read a ZIP archive: find the end-of-central-directory record (searching back over a possible
// archive comment of up to 64 KB), walk the central directory, and extract image entries that
// are stored (method 0) or deflated (method 8, via inflateBytes from j_more.js). Folders, macOS
// metadata (__MACOSX) and hidden files are skipped. No ZIP64 or encryption support.
async function unzip(buf){const dv=new DataView(buf),u8=new Uint8Array(buf);let e=-1;for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65557);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0)throw new Error('not a zip file');const n=dv.getUint16(e+10,true);let off=dv.getUint32(e+16,true);const out=[];const td=new TextDecoder();
  for(let k=0;k<n;k++){if(dv.getUint32(off,true)!==0x02014b50)break;const method=dv.getUint16(off+10,true),csize=dv.getUint32(off+20,true),nl=dv.getUint16(off+28,true),xl=dv.getUint16(off+30,true),cl=dv.getUint16(off+32,true),lho=dv.getUint32(off+42,true);
    const name=td.decode(u8.subarray(off+46,off+46+nl));off+=46+nl+xl+cl;if(name.endsWith('/'))continue;const lnl=dv.getUint16(lho+26,true),lxl=dv.getUint16(lho+28,true);const data=u8.subarray(lho+30+lnl+lxl,lho+30+lnl+lxl+csize);
    out.push({name,method,data});}
  const res=[];let left=100<<20;for(const f of out){   // 4 MB for one icon and 100 MB in all: several entries may point at the same data
    if(left<=0)throw new Error('it unpacks to more than 100 MB');if(!/\.(svg|png|jpe?g|gif|webp)$/i.test(f.name)||/(^|\/)(__MACOSX|\.)/.test(f.name))continue;let bytes=f.data;
    if(f.method===8)try{bytes=await inflateBytes(f.data,4<<20);}catch(_){left-=4<<20;continue;}else if(f.method!==0)continue;left-=bytes.length;if(bytes.length>4<<20)continue;res.push({name:f.name,bytes});}
  return res;}
// Bytes -> base64, in 32 KB chunks to stay under the argument-count limit of
// String.fromCharCode.apply.
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(s);};
const mimeOf=n=>/\.svg$/i.test(n)?'image/svg+xml':/\.png$/i.test(n)?'image/png':/\.gif$/i.test(n)?'image/gif':/\.webp$/i.test(n)?'image/webp':'image/jpeg';
// File name -> display name: drop the extension, leading numbering and vendor prefixes, and turn
// separators into spaces.
function prettyName(path){const f=path.split('/').pop().replace(/\.[a-z0-9]+$/i,'');return f.replace(/^\d+[-_ ]*/,'').replace(/^icon[-_ ]service[-_ ]/i,'').replace(/^(Arch|Res)_/,'').replace(/_(\d+|Light|Dark)$/i,'').replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim()||f;}
// Natural size of an image (64 × 64 if it cannot be measured).
function sizeOf(src){return new Promise(res=>{const im=new Image();im.onload=()=>res([im.naturalWidth||64,im.naturalHeight||64]);im.onerror=()=>res([64,64]);im.src=src;});}
// Icon records: data URI, display name, folder (the archive folder becomes a library sub-section)
// and a size scaled so the longer side is 64 px.
async function buildIcons(files){const icons=[];for(const f of files){const src=`data:${mimeOf(f.name)};base64,${b64(f.bytes)}`;const[w,h]=await sizeOf(src);const sc=64/Math.max(w,h,1);
    const parts=f.name.split('/');icons.push({name:prettyName(f.name),folder:parts.length>1?prettyName(parts[parts.length-2]):'',src,w:Math.max(16,Math.round(w*sc)),h:Math.max(16,Math.round(h*sc))});}
  return icons;}
// Import chosen or dropped files as one icon set. Formats that cannot be read here (EPS, Visio,
// PowerPoint) are reported with a hint to export them as SVG or PNG first.
async function importIconFiles(fileList,setName){const files=[];let skipped=0;for(const f of fileList){const buf=new Uint8Array(await f.arrayBuffer());if(/\.zip$/i.test(f.name)){try{files.push(...await unzip(buf.buffer));}catch(e){toast(`${f.name}: ${e.message}`);}}
    else if(/\.(svg|png|jpe?g|gif|webp)$/i.test(f.name))files.push({name:f.name,bytes:buf});else if(/\.(eps|vss|vssx|pptx?)$/i.test(f.name)){skipped++;toast(`${f.name}: export it as SVG or PNG first (EPS, Visio and PowerPoint files can’t be read here)`);}}
  if(!files.length){if(!skipped)toast('No SVG, PNG or JPG images found');return null;}
  const icons=await buildIcons(files);const name=setName||(fileList.length===1&&/\.zip$/i.test(fileList[0].name)?prettyName(fileList[0].name):'Imported icons');
  const set={id:uid(),name,added:Date.now(),icons};try{await ICONDB.put(set);}catch(e){toast('Couldn’t save the icon set in this browser: '+e.message);}
  iconSets.push(set);registerIconSet(set);renderLibrary();toast(`Imported ${icons.length} icon${icons.length>1?'s':''} into “${name}”`);return set;}
// Add a set to the library: one category per folder and one image item per icon.
function registerIconSet(set){const folders=[...new Set(set.icons.map(i=>i.folder))];folders.forEach((fd,fi)=>{const cat='set_'+set.id+'_'+fi;CAT[cat]={n:set.name+(fd?' · '+fd:''),c:'#0ea5e9'};if(!catOrder.includes(cat))catOrder.push(cat);
    set.icons.forEach((ic,i)=>{if(ic.folder!==fd)return;const id='img_'+set.id+'_'+i;if(LIB.some(x=>x.id===id))return;LIB.push({id,kind:'image',type:'image',name:ic.name,cat,kw:(set.name+' '+fd+' '+ic.name).toLowerCase(),w:ic.w,h:ic.h,src:ic.src,style:{},iconSet:set.id});});});}
function unregisterIconSet(id){for(let i=LIB.length-1;i>=0;i--)if(LIB[i].iconSet===id)LIB.splice(i,1);for(const k of Object.keys(CAT))if(k.startsWith('set_'+id+'_')){delete CAT[k];const j=catOrder.indexOf(k);if(j>=0)catOrder.splice(j,1);}}
/* library previews and placed images keep the icon's label */
const _pvZ0=previewSVG;previewSVG=function(it){if(it.kind==='image'&&it.src)return`<svg viewBox="0 0 ${it.w} ${it.h}" preserveAspectRatio="xMidYMid meet"><image href="${esc(it.src)}" width="${it.w}" height="${it.h}" preserveAspectRatio="xMidYMid meet"/></svg>`;return _pvZ0(it);};
const _mkZ0=makeNode;makeNode=function(item,cx,cy){const n=_mkZ0(item,cx,cy);if(item.iconSet&&!n.label)n.label=item.name;return n;};
/* UI */
// Icon sets dialog: list, import (files or a .zip), rename and delete sets.
function openIconSets(){const rows=iconSets.map(s=>`<tr><td><b>${esc(s.name)}</b></td><td class="mono">${s.icons.length}</td><td>${new Date(s.added).toLocaleDateString()}</td><td style="white-space:nowrap"><button class="btn" data-isren="${s.id}">Rename</button> <button class="btn danger" data-isdel="${s.id}">Remove</button></td></tr>`).join('');
  const d=openDialog('Icon sets',`<p style="margin:0">Bring in official icon packs from vendors and use them like any other shape. Download the pack from the vendor, then choose the files or the <span class="mono">.zip</span> here. Images are stored in this browser and embedded in diagrams that use them; nothing is fetched online.</p>
    <ul class="muted" style="margin:0;padding-left:18px;line-height:1.6"><li><b>Cisco</b> network topology icons: Cisco Brand Center (JPG; EPS/Visio/PowerPoint need converting to SVG or PNG first).</li><li><b>Microsoft Azure</b> architecture icons: Azure Architecture Center (SVG zip).</li><li><b>AWS</b> and <b>Google Cloud</b> architecture icons: each vendor’s architecture-icons page (SVG/PNG).</li></ul>
    <p class="muted" style="margin:0">Vendors set the terms: typically their icons may be used in diagrams but not altered (no recolouring, cropping or distortion).</p>
    <div class="fld"><span>Set name (optional)</span><input type="text" id="isName" placeholder="e.g. Cisco topology"></div>
    <div class="row2"><button class="btn primary" id="isPick">Choose files or .zip…</button><span class="muted" style="align-self:center">or drop them on the shape library</span></div>
    ${iconSets.length?`<div class="tbl-wrap"><table><thead><tr><th>Set</th><th>Icons</th><th>Added</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="muted" style="margin:0">No icon sets yet.</p>'}`,`<button class="btn" data-x>Close</button>`);
  const fi=document.createElement('input');fi.type='file';fi.multiple=true;fi.accept='.svg,.png,.jpg,.jpeg,.gif,.webp,.zip,image/*,application/zip';fi.id='isFile';fi.hidden=true;d.appendChild(fi);
  d.querySelector('#isPick').onclick=()=>fi.click();fi.onchange=async()=>{if(!fi.files.length)return;await importIconFiles([...fi.files],d.querySelector('#isName').value.trim());openIconSets();};
  d.addEventListener('click',async e=>{const del=e.target.closest('[data-isdel]'),ren=e.target.closest('[data-isren]');
    if(del){const id=del.dataset.isdel;try{await ICONDB.del(id);}catch(_){}unregisterIconSet(id);iconSets=iconSets.filter(s=>s.id!==id);renderLibrary();toast('Icon set removed (shapes already placed keep their images)');openIconSets();}
    if(ren){const s=iconSets.find(x=>x.id===ren.dataset.isren);const tr=ren.closest('tr');tr.children[0].innerHTML=`<input type="text" value="${esc(s.name)}" aria-label="Set name" style="width:100%">`;const inp=tr.querySelector('input');inp.focus();inp.select();
      let fired=false;const done=async()=>{if(fired)return;fired=true;const v=inp.value.trim();if(v&&v!==s.name){s.name=v;try{await ICONDB.put(s);}catch(_){}unregisterIconSet(s.id);registerIconSet(s);renderLibrary();}openIconSets();};inp.addEventListener('keydown',ev=>{ev.stopPropagation();if(ev.key==='Enter')done();if(ev.key==='Escape')openIconSets();});inp.addEventListener('blur',done);}});}
/* drop image files or zips on the library */
// Dropping image files or a .zip onto the library imports them.
const libEl=$('#lib');libEl.addEventListener('dragover',e=>{if([...e.dataTransfer.items||[]].some(i=>i.kind==='file')){e.preventDefault();libEl.classList.add('dropping');}});
libEl.addEventListener('dragleave',()=>libEl.classList.remove('dropping'));libEl.addEventListener('drop',async e=>{const fs=[...e.dataTransfer.files||[]];libEl.classList.remove('dropping');if(!fs.length)return;e.preventDefault();e.stopPropagation();await importIconFiles(fs);});
const isCSS=document.createElement('style');isCSS.textContent='#lib.dropping{outline:2px dashed var(--accent);outline-offset:-6px}';document.head.appendChild(isCSS);
(function(){const fl=MENUS[0][1];MENUS[0][1]=()=>{const a=fl();const i=a.findIndex(x=>x&&x.l==='Import image…');a.splice(i+1,0,{l:'Icon sets (Cisco, Azure, AWS…)…',a:openIconSets});return a;};const ins=MENUS[4][1];MENUS[4][1]=()=>{const a=ins();a.push('-',{l:'Import an icon set…',a:openIconSets});return a;};})();
/* load saved sets after start-up */
ICONDB.all().then(sets=>{iconSets=sets.sort((a,b)=>a.added-b.added);sets.forEach(registerIconSet);if(sets.length)renderLibrary();}).catch(()=>{});
