/*
 * y_rack.js — rack elevations: devices from 1U to 12U, insert into free space, stack, blanking
 * panels, overlap checks, and scaling a rack with everything in it
 *
 * Rack geometry, at rack scale k (style.rk, 0.3 to 5): a 28 px top band, then one 20 px slot per
 * unit, with devices inset 20 px from each side. Slots are counted from the top (slot 0) but shown
 * as U numbers counted from the bottom (U1 at the bottom), as rack elevations are labelled.
 */
/* ============================== RACKS: 1U–12U devices, insert into free space, stack, blanking panels ============================== */
// More rack devices, 1U to 12U.
K('kvm1u','KVM console',1,'keyboard monitor drawer');K('rtr2u','2U router',2,'edge router');K('srv3u','3U server',3,'storage server');K('gpu4u','4U GPU server',4,'ai ml accelerator');K('stor5u','5U storage shelf',5,'jbod disk');
K('blade6u','6U blade chassis',6,'blades compute');K('tape6u','6U tape library',6,'backup lto');K('stor8u','8U disk array',8,'san storage');K('blade10u','10U blade chassis',10,'blades compute');K('chassis12u','12U modular chassis',12,'switch chassis modular');K('stor12u','12U storage array',12,'san nas');
const RACK_TOP=28,RU=20;
// Device families with their own face detail: blades, storage, tape, GPU, KVM and router.
const rackKind=t=>/^blade|^chassis/.test(t)?'blade':/^stor/.test(t)?'storage':/^tape/.test(t)?'tape':/^gpu/.test(t)?'gpu':/^kvm/.test(t)?'kvm':/^rtr/.test(t)?'router':/^srv3u/.test(t)?'gen':'';
// Face detail for those families (blade slots, drive bays, tape slots, fans…) drawn over the
// stock device face.
const _rkY0=rackMarkup;rackMarkup=function(n){let m=_rkY0(n);const k=rackKind(n.type);if(!k)return m;const w=n.w,h=n.h,st=col(n.style.stroke,'stroke');const x0=Math.max(w*.45,110),x1=w-14;
  const ln=(d,o=.6)=>`<path d="${d}" style="fill:none;stroke:${st};stroke-width:1;opacity:${o}"/>`;let d='',extra='';
  if(k==='blade'){const cnt=Math.min(64,Math.max(6,Math.floor((x1-x0)/12)));const bw=(x1-x0)/cnt;for(let i=0;i<cnt;i++){d+=`M${R1(x0+i*bw+1)} 4h${R1(bw-2)}v${h-8}h-${R1(bw-2)}z`;extra+=`<circle cx="${R1(x0+i*bw+bw/2)}" cy="8" r="1.4" style="fill:${i%5===3?'#e0a84a':'#45c08a'}"/>`;}}
  else if(k==='storage'){const rows=Math.min(24,Math.max(1,Math.round(h/RU))),cols=Math.min(48,Math.max(6,Math.floor((x1-x0)/14)));const cw=(x1-x0)/cols,rh=(h-6)/rows;for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){d+=`M${R1(x0+c*cw+1)} ${R1(3+r*rh+1)}h${R1(cw-2)}v${R1(rh-2)}h-${R1(cw-2)}z`;if((r+c)%4===0)extra+=`<circle cx="${R1(x0+c*cw+cw-4)}" cy="${R1(3+r*rh+4)}" r="1" style="fill:#38bdf8"/>`;}}
  else if(k==='tape'){const rows=Math.min(48,Math.max(2,Math.round(h/RU)-1));for(let r=0;r<rows;r++)d+=`M${R1(x0)} ${R1(6+r*(h-12)/rows)}h${R1((x1-x0)*.62)}`;extra+=`<rect x="${R1(x0+(x1-x0)*.7)}" y="6" width="${R1((x1-x0)*.28)}" height="${h-12}" rx="2" style="fill:#0f2a44;stroke:${st};opacity:.85"/>`;}
  else if(k==='gpu'){const fans=Math.min(24,Math.max(2,Math.floor((x1-x0)/(h*.8))));const r=Math.min(h*.36,(x1-x0)/fans/2-2);for(let i=0;i<fans;i++){const cx=x0+(i+.5)*(x1-x0)/fans;extra+=`<circle cx="${R1(cx)}" cy="${h/2}" r="${R1(r)}" style="fill:none;stroke:${st};opacity:.7"/><path d="M${R1(cx-r*.7)} ${h/2}h${R1(r*1.4)}M${R1(cx)} ${R1(h/2-r*.7)}v${R1(r*1.4)}" style="stroke:${st};opacity:.4"/>`;}}
  else if(k==='kvm'){d+=`M${R1(x0)} 5h${R1(x1-x0)}v${h-10}h-${R1(x1-x0)}z`;for(let i=0;i<10;i++)d+=`M${R1(x0+6+i*(x1-x0-12)/10)} ${h/2-2}h4`;}
  else if(k==='router'){for(let i=0;i<8;i++)d+=`M${R1(x0+i*(x1-x0)/8)} ${h/2-6}h${R1((x1-x0)/8-4)}v12h-${R1((x1-x0)/8-4)}z`;}
  else if(k==='gen'){const rows=Math.min(48,Math.round(h/RU)*2);for(let r=0;r<rows;r++)for(let c=0;c<4;c++)d+=`M${R1(x0+c*(x1-x0)/4+2)} ${R1(3+r*(h-6)/rows+1)}h${R1((x1-x0)/4-4)}v${R1((h-6)/rows-2)}h-${R1((x1-x0)/4-4)}z`;}
  return m+ln(d)+extra;};
/* geometry */
const isRack=n=>n&&n.kind==='container'&&n.type==='rack';
const unitsOf=r=>r.style.units||12;
// The rack a device is in: the rack containing its centre.
function rackOf(n,p=pg()){const c=center(n);const rs=p.nodes.filter(r=>isRack(r)&&inside({x:c.x,y:c.y,w:0,h:0},nodeBox(r)));if(rs.length<2)return rs[0]||null;
  /* overlapping racks (a pasted copy, say): the device belongs to the rack it is aligned to, otherwise the one drawn on top */
  const k=r=>Math.min(5,Math.max(.3,+(r.style.rk)||1));return rs.find(r=>Math.abs(n.x-(r.x+20*k(r)))<1.5&&Math.abs(n.w-(r.w-40*k(r)))<1.5&&Math.abs(((n.y-r.y-28*k(r))/(20*k(r)))%1)<.05)||rs[rs.length-1];}
function devicesIn(r,p=pg()){return p.nodes.filter(n=>n.kind==='rackdev'&&rackOf(n,p)===r);}
const rackK=r=>Math.min(5,Math.max(.3,+(r&&r.style.rk)||1));
// A device's height in U: style.u, or derived from its pixel height.
const devU=n=>{const u=Math.round(+n.style?.u);return u>=1?u:Math.max(1,Math.round(n.h/RU));};
const slotOf=(r,n)=>Math.round((n.y-r.y-RACK_TOP*rackK(r))/(RU*rackK(r)));            // 0 = top slot
const uLabel=(r,n)=>unitsOf(r)-slotOf(r,n)-devU(n)+1;              // bottom U number (U1 = bottom)
// Per slot, the device occupying it (or null); except leaves one device out, so it can be moved.
function occupancy(r,p=pg(),except){const u=unitsOf(r);const occ=new Array(u).fill(null);for(const n of devicesIn(r,p)){if(n===except)continue;const s=slotOf(r,n);for(let i=0;i<devU(n);i++)if(s+i>=0&&s+i<u)occ[s+i]=occ[s+i]||n;}return occ;}
// First slot where U free units fit: searching up from the bottom or down from the top, or
// outwards from a preferred slot (near) for drag and drop.
function findSlot(r,U,from='bottom',p=pg(),except,near){const occ=occupancy(r,p,except);const u=occ.length;const fits=s=>s>=0&&s+U<=u&&occ.slice(s,s+U).every(x=>!x);
  if(near!=null){for(let d=0;d<u;d++){if(fits(near+d))return near+d;if(fits(near-d))return near-d;}return -1;}
  if(from==='bottom'){for(let s=u-U;s>=0;s--)if(fits(s))return s;}else{for(let s=0;s+U<=u;s++)if(fits(s))return s;}return -1;}
// Snap a device into slot s: full rack width minus the rails, U × 20 px tall, at the rack scale.
function placeAt(r,n,s){const k=rackK(r);n.x=r.x+20*k;n.w=r.w-40*k;n.y=r.y+RACK_TOP*k+s*RU*k;n.h=devU(n)*RU*k;}
function rackFree(r,p=pg()){return occupancy(r,p).filter(x=>!x).length;}
// How full a rack is, in words, with the numbers of the free units: "U1–U8, U12".
function rackUnits(r){const occ=occupancy(r),u=occ.length,free=[];occ.forEach((x,s)=>{if(x)return;const n=u-s,l=free[free.length-1];if(l&&l[0]===n+1)l[0]=n;else free.push([n,n]);});const k=occ.filter(x=>!x).length,d=devicesIn(r).length;
  return`<p class="muted mono" style="margin:0">${u-k}U used of ${u}U · ${k}U free · ${d} device${d===1?'':'s'}</p>${k&&k<u?`<p class="muted mono" style="margin:4px 0 0">Free: ${free.reverse().map(([a,b])=>a===b?'U'+a:`U${a}–U${b}`).join(', ')}</p>`:''}`;}
// Insert a library device into the first free run of its height (from the bottom by default).
// When the rack has enough free units but not in one block, the message suggests Stack.
function insertIntoRack(r,libId,from='bottom'){const it=LIB.find(i=>i.id===libId);if(!it||!isRack(r))return null;const n=makeNode(it,0,0);const U=devU(n);const s=findSlot(r,U,from);
  if(s<0){toast(`No room: ${it.name} needs ${U}U, this rack has ${rackFree(r)}U free${rackFree(r)>=U?' but not in one block — try Stack':''}`);return null;}
  placeAt(r,n,s);n.layer=r.layer||n.layer;const i=pg().nodes.indexOf(r);pg().nodes.push(n);commit();selectOnly([n.id]);requestRender();toast(`${it.name} added at U${uLabel(r,n)}${U>1?'–U'+(uLabel(r,n)+U-1):''}`);return n;}
// Close the gaps: pack devices from the bottom (or top) in their current order; any that no
// longer fit are reported.
function stackRack(r,from='bottom'){const ds=devicesIn(r).sort((a,b)=>from==='bottom'?(b.y+b.h)-(a.y+a.h):a.y-b.y);const u=unitsOf(r);let used=0,over=0;
  for(const n of ds){const U=devU(n);if(used+U>u){over++;continue;}placeAt(r,n,from==='bottom'?u-used-U:used);used+=U;}
  commit();requestRender();toast(over?`Stacked; ${over} device${over>1?'s':''} didn’t fit (${ds.reduce((a,n)=>a+devU(n),0)}U in a ${u}U rack)`:`Stacked ${ds.length} device${ds.length===1?'':'s'} ${from==='bottom'?'from the bottom':'from the top'} · ${u-used}U free`);}
// Fill every empty unit with a 1U blanking panel (good practice for airflow, and it makes free
// space obvious on the drawing).
function fillBlanks(r){const occ=occupancy(r);const it=LIB.find(i=>i.id==='r_blank1u');let k=0;occ.forEach((x,s)=>{if(x)return;const n=makeNode(it,0,0);n.label='';placeAt(r,n,s);pg().nodes.push(n);k++;});if(k){commit();requestRender();}toast(k?`Added ${k} blanking panel${k>1?'s':''}`:'No empty units');}
function clearBlanks(r){const ds=devicesIn(r).filter(n=>n.type==='blank1u');pg().nodes=pg().nodes.filter(n=>!ds.includes(n));if(ds.length){commit();requestRender();}toast(ds.length?`Removed ${ds.length} blanking panel${ds.length>1?'s':''}`:'No blanking panels');}
/* drop / resize: snap into the rack and slide to the nearest free run instead of overlapping */
// Called after a drop or resize: a device lands in the nearest free run to where it was dropped.
snapRackDevices=function(ids){for(const id of ids){const n=nodeById(id);if(!n||n.kind!=='rackdev')continue;const r=rackOf(n);if(!r)continue;const U=devU(n);const want=slotOf(r,n);
  const s=findSlot(r,U,'bottom',pg(),n,clamp(want,0,Math.max(0,unitsOf(r)-U)));if(s>=0){placeAt(r,n,s);continue;}
  /* no free run of U units: park it beside the rack rather than stacking it on top of another device */
  n.x=r.x+r.w+24;n.y=Math.max(r.y,Math.min(n.y,r.y+r.h-n.h));toast(`No room for ${U}U in “${r.label||'rack'}” (${rackFree(r)}U free): placed beside it`);}};
/* pasted or duplicated rack devices snap into a free slot in the same step */
const _anY0=addNodes;addNodes=function(ns,...a){const r=_anY0.call(this,ns,...a);try{const rs=(ns||[]).filter(isRack);const ids=(ns||[]).filter(n=>n.kind==='rackdev'&&!rs.some(r=>{const c=center(n);return inside({x:c.x,y:c.y,w:0,h:0},nodeBox(r));})).map(n=>n.id);if(ids.length)snapRackDevices(ids);}catch(_){}return r;};
// Changing a device's height re-seats it in a free run, or says there is no room.
const _apY0=applyProp;applyProp=function(scope,key,val){_apY0(scope,key,val);if(key==='style.u'){selNodes().filter(n=>n.kind==='rackdev').forEach(n=>{const r=rackOf(n);if(!r)return;const U=devU(n);const s=findSlot(r,U,'bottom',pg(),n,clamp(slotOf(r,n),0,unitsOf(r)-U));if(s>=0)placeAt(r,n,s);else toast(`No room for ${U}U here: use Stack, or a taller rack`);});}};
/* height picker 1U–12U everywhere */
// Inspector: a 1U–12U height menu for devices (instead of the short segmented control), the
// device's position in its rack, and the rack's own tools.
const _rpY0=renderProps;renderProps=function(){_rpY0.apply(this,arguments);const body=$('#propBody');const ns=selNodes();if(!body||!ns.length)return;
  if(ns.every(n=>n.kind==='rackdev')){const seg_=body.querySelector('.seg [data-k="style.u"]')?.closest('.seg');if(seg_){const v=common(ns,'style.u');seg_.outerHTML=sel_('n','style.u',ns,Array.from({length:12},(_,i)=>[i+1,(i+1)+'U']));}
    const one=ns.length===1?ns[0]:null,r=one&&rackOf(one);if(r&&propTab.node==='style')body.querySelector('.sec')?.insertAdjacentHTML('afterend',`<div class="sec"><h4>Position</h4><p class="muted mono" style="margin:0">${esc(r.label||'Rack')} · U${uLabel(r,one)}${devU(one)>1?'–U'+(uLabel(r,one)+devU(one)-1):''} (${devU(one)}U)</p></div>`);}
  if(ns.length===1&&isRack(ns[0])&&propTab.node==='data')body.insertAdjacentHTML('afterbegin',`<div class="sec" id="rackUnits"><h4>Rack units</h4>${rackUnits(ns[0])}</div>`);
  if(ns.length===1&&isRack(ns[0])&&propTab.node==='style'){const r=ns[0];const opts=LIB.filter(i=>i.kind==='rackdev').sort((a,b)=>a.h-b.h||a.name.localeCompare(b.name));
    body.querySelector('.sec')?.insertAdjacentHTML('afterend',`<div class="sec" id="rackSec"><h4>Rack contents</h4>${rackUnits(r)}
      <div class="row"><span class="lbl">Insert</span><select id="rackIns" data-draft aria-label="Device to insert"><option value="">Choose a device…</option>${opts.map(i=>`<option value="${i.id}">${esc(i.name)} (${Math.round(i.h/RU)}U)</option>`).join('')}</select></div>
      <div class="row2"><button class="btn" data-rack="ins-bottom">Insert at bottom</button><button class="btn" data-rack="ins-top">Insert at top</button></div>
      <div class="row2"><button class="btn" data-rack="stack-bottom">Stack ↓ bottom</button><button class="btn" data-rack="stack-top">Stack ↑ top</button></div>
      <div class="row2"><button class="btn" data-rack="blanks">Fill with blanks</button><button class="btn" data-rack="noblanks">Remove blanks</button></div></div>`);}};
$('#propBody').addEventListener('click',e=>{const b=e.target.closest('[data-rack]');if(!b)return;const r=selNodes()[0];if(!isRack(r))return;const a=b.dataset.rack;
  if(a.startsWith('ins-')){const id=$('#rackIns')?.value;if(!id){toast('Choose a device to insert first');$('#rackIns')?.focus();return;}insertIntoRack(r,id,a.slice(4));selectOnly([r.id]);renderProps();return;}
  if(a.startsWith('stack-'))stackRack(r,a.slice(6));if(a==='blanks')fillBlanks(r);if(a==='noblanks')clearBlanks(r);renderProps();});
// Toolbar popovers: device height (1U–12U) and "insert into rack" (every rack device, smallest
// first).
const _rpopY0=renderPop;renderPop=function(){if(popState&&popState.pop==='rackU'){const v=common(selNodes(),'style.u');popEl.innerHTML=`<div class="ph">Device height</div><div class="pchips">${Array.from({length:12},(_,i)=>chipBtn(setA('n','style.u',i+1),(i+1)+'U',v===i+1)).join('')}</div>`;popEl.hidden=false;positionPop();return;}
  if(popState&&popState.pop==='rackins'){const opts=LIB.filter(i=>i.kind==='rackdev').sort((a,b)=>a.h-b.h||a.name.localeCompare(b.name));popEl.innerHTML=`<div class="ph">Insert into rack (next free space from the bottom)</div><div class="rackins">${opts.map(i=>`<button data-rackins="${i.id}"><b>${Math.round(i.h/RU)}U</b> ${esc(i.name)}</button>`).join('')}</div>`;popEl.hidden=false;positionPop();return;}
  return _rpopY0.apply(this,arguments);};
popEl.addEventListener('click',e=>{const b=e.target.closest('[data-rackins]');if(!b)return;e.stopPropagation();const r=selNodes()[0];if(isRack(r)){insertIntoRack(r,b.dataset.rackins,'bottom');selectOnly([r.id]);}},true);
// Toolbar for a selected rack: insert a device and stack.
const _ciY0=ctxItems;ctxItems=function(){const it=_ciY0.apply(this,arguments);const ns=selNodes();if(ns.length===1&&isRack(ns[0])){const i=it.findIndex(x=>x.id==='front');const add=[{t:'pop',id:'rackins',ic:'plus',title:'Insert device into rack',pop:'rackins',arg:{}},{t:'btn',id:'rackstack',ic:'valign',title:'Stack devices (close gaps, from the bottom)',act:()=>stackRack(ns[0],'bottom')},{t:'sep'}];i>=0?it.splice(i,0,...add):it.push(...add);}return it;};
// Context menu for a rack (insert, stack from bottom / top, fill or remove blanks) and for a racked
// device (its U position; move to the lowest or highest free space).
const _ocY0=openCtx;openCtx=function(x,y,hit){const sm=showMenu;showMenu=function(items,...r){showMenu=sm;const ns=selNodes();if(ns.length===1&&isRack(ns[0])){const R=ns[0];items=[{h:'Rack'},{l:'Insert device…',a:()=>{openPanel('props');propTab.node='style';renderProps();setTimeout(()=>$('#rackIns')?.focus(),30);}},{l:'Stack from the bottom',a:()=>stackRack(R,'bottom')},{l:'Stack from the top',a:()=>stackRack(R,'top')},{l:'Fill empty units with blanks',a:()=>fillBlanks(R)},{l:'Remove blanking panels',a:()=>clearBlanks(R)},'-',...items];}
  else if(ns.length===1&&ns[0].kind==='rackdev'&&rackOf(ns[0])){const n=ns[0],R=rackOf(n);items=[{h:`${R.label||'Rack'} · U${uLabel(R,n)}`},{l:'Move to lowest free space',a:()=>{const s=findSlot(R,devU(n),'bottom',pg(),n);if(s>=0){placeAt(R,n,s);commit();requestRender();}}},{l:'Move to highest free space',a:()=>{const s=findSlot(R,devU(n),'top',pg(),n);if(s>=0){placeAt(R,n,s);commit();requestRender();}}},'-',...items];}
  return sm(items,...r);};try{return _ocY0(x,y,hit);}finally{showMenu=sm;}};
/* checks: overlapping devices, devices that hang outside the rack */
// Checks: devices that extend past the rack (warning) and devices that overlap (error, naming the
// U where they collide).
const _niY0=networkIssues;networkIssues=function(){const out=_niY0();doc.pages.forEach((p,pi)=>p.nodes.filter(isRack).forEach(r=>{const ds=devicesIn(r,p);const u=unitsOf(r);const seen=new Map();
  for(const n of ds){const s=slotOf(r,n);if(s<0||s+devU(n)>u)out.push({sev:'warn',msg:`${r.label||'Rack'}: ${n.label||kindName(n)} extends past the rack (${u}U)`,pi,ids:[n.id,r.id]});
    for(let i=0;i<devU(n);i++){const k=s+i;if(seen.has(k)&&seen.get(k)!==n){out.push({sev:'error',msg:`${r.label||'Rack'}: ${n.label||kindName(n)} overlaps ${seen.get(k).label||kindName(seen.get(k))} at U${u-k}`,pi,ids:[n.id,seen.get(k).id]});break;}seen.set(k,n);}}}));return out;};
const rkCSS=document.createElement('style');rkCSS.textContent='.rackins{display:grid;gap:2px;max-height:300px;overflow:auto;min-width:220px}.rackins button{display:flex;gap:8px;align-items:center;text-align:left;border:0;background:transparent;color:var(--ink);padding:6px 8px;border-radius:6px;font-size:13px}.rackins button:hover{background:var(--accent-2)}.rackins b{font-family:var(--f-mono);font-size:11px;min-width:28px;color:var(--ink-2)}';document.head.appendChild(rkCSS);

/* ---- racks scale: drag a rack's corner or side (or set its size) and everything racked in it scales too ---- */
const rackHeight=r=>(36+unitsOf(r)*RU)*rackK(r);
// Each device's slot, recorded before a rescale so the layout can be rebuilt at the new scale.
function rackSlots(r,p=pg(),geo){const g=geo||r;const k=Math.min(5,Math.max(.3,+(geo&&geo.rk)||rackK(r)));return devicesIn(r,p).map(n=>({n,slot:Math.round((n.y-g.y-RACK_TOP*k)/(RU*k))}));}
function relayRack(r,slots){for(const{n,slot}of slots)placeAt(r,n,clamp(slot,0,Math.max(0,unitsOf(r)-devU(n))));}
// Scale a rack about its centre line and re-seat every device at the same slots.
function setRackScale(r,k,anchor='top'){k=Math.min(5,Math.max(.3,k));const slots=rackSlots(r),corners=holdCorners([r.id]);const cx=r.x+r.w/2;const w0=r.w,k0=rackK(r);r.style.rk=Math.round(k*1000)/1000;r.w=Math.round(w0*k/k0);r.x=Math.round(cx-r.w/2);r.h=Math.round(rackHeight(r));relayRack(r,slots);corners();}
// While a rack is being resized by its handles, the scale follows the width and the devices
// follow the rack.
svg.addEventListener('pointermove',()=>{if(typeof op==='undefined'||!op||op.type!=='resize')return;const r=nodeById(op.id);if(!isRack(r))return;
  if(!op._rk){const g={x:op.o.x,y:op.o.y,w:op.o.w,rk:rackK(r)};op._rk={k0:rackK(r),w0:op.o.w,slots:rackSlots(r,pg(),g)};}
  const k=Math.min(5,Math.max(.3,op._rk.k0*r.w/op._rk.w0));r.style.rk=Math.round(k*1000)/1000;r.y=op.o.y;r.h=Math.round(rackHeight(r));relayRack(r,op._rk.slots);if(op.corners)op.corners();requestRender();});
// Typing a rack's width or height in the inspector scales it the same way. (For every shape: a line's corner beside it goes along.)
const _apR0=applyProp;applyProp=function(scope,key,val){const corners=scope==='n'&&/^(w|h|style\.(u|units))$/.test(key)?holdCorners(selNodes().map(n=>n.id)):null;const racks=(key==='w'||key==='h')?selNodes().filter(isRack):[];const before=racks.map(r=>({r,w:r.w,h:r.h,slots:rackSlots(r)}));const out=_apR0.apply(this,arguments);
  for(const b of before){const r=b.r;const k0=rackK(r);const k=key==='w'?k0*r.w/b.w:k0*r.h/b.h;r.style.rk=Math.round(Math.min(5,Math.max(.3,k))*1000)/1000;if(key==='h')r.w=Math.round(b.w*rackK(r)/k0);r.h=Math.round(rackHeight(r));relayRack(r,b.slots);}
  if(corners)corners();if(before.length)requestRender();return out;};
// Context menu presets for rack size: 75 %, 100 %, 150 % and 200 %.
const _ocRS=openCtx;openCtx=function(x,y,hit){const sm=showMenu;showMenu=function(items,...r){showMenu=sm;const ns=selNodes();if(ns.length===1&&isRack(ns[0])){const R=ns[0];const k=rackK(R);
    const sizes=[['Small',.75],['Normal',1],['Large',1.5],['Extra large',2]];const i=items.findIndex(it=>it&&it.h==='Rack');const extra=[{h:'Rack size'},...sizes.map(([l,v])=>({l:`${l} (${Math.round(v*100)}%)`,ck:()=>Math.abs(rackK(R)-v)<.01,a:()=>{setRackScale(R,v);commit();requestRender();toast(`Rack and its ${devicesIn(R).length} device${devicesIn(R).length===1?'':'s'} scaled to ${Math.round(v*100)}%`);}}))];
    items=i>=0?[...items.slice(0,i),...extra,'-',...items.slice(i)]:[...extra,'-',...items];}return sm(items,...r);};try{return _ocRS(x,y,hit);}finally{showMenu=sm;}};
/* one rule for every path (drop a rack onto loose kit, shrink its units, paste, import): a device inside a rack sits on the slot grid,
   inside the rack's units, and never shares a slot. Anything that breaks the rule is snapped to the nearest free run, or parked beside a full rack. */
// Enforce the rule above on every commit: a device that is off the slot grid, off the rails,
// the wrong height for its U, outside the rack or sharing a slot is re-snapped.
function normalizeRacks(p=pg()){let k=0;for(const r of p.nodes.filter(isRack)){const kk=rackK(r),u=unitsOf(r);const occ=new Array(u).fill(false);const bad=[];
    for(const d of devicesIn(r,p).sort((a,b)=>a.y-b.y)){const f=(d.y-r.y-RACK_TOP*kk)/(RU*kk),s=Math.round(f),U=devU(d);
      const ok=Math.abs(f-s)<.02&&Math.abs(d.x-(r.x+20*kk))<1&&Math.abs(d.w-(r.w-40*kk))<1&&Math.abs(d.h-U*RU*kk)<1&&s>=0&&s+U<=u&&occ.slice(s,s+U).every(x=>!x);
      if(ok)for(let i=s;i<s+U;i++)occ[i]=true;else bad.push(d);}
    for(const d of bad){snapRackDevices([d.id]);k++;}}return k;}
const _cmRk0=commit;commit=function(){try{if(typeof pg==='function'&&pg())normalizeRacks(pg());}catch(_){}return _cmRk0.apply(this,arguments);};
/* a pasted or duplicated rack goes beside the original (then further right past any rack already there), not 20 px on top of it */
const _pfR0=pasteFragment;pasteFragment=function(frag,cx,cy,offset,noCommit){try{if(cx==null&&frag&&Array.isArray(frag.nodes)&&frag.nodes.some(isRack)){const off=offset??20;const b=unionBox(frag.nodes.map(labelBox));
    const racks=pg().nodes.filter(isRack);let x=b.x+b.w+40;const placed=pg().nodes.filter(n=>n.kind==='rackdev');const boxes=[...racks,...placed].map(labelBox);const hit=X=>boxes.find(q=>q.x<X+b.w+40&&q.x+q.w+40>X&&q.y<b.y+b.h&&q.y+q.h>b.y);let guard=0,q;while((q=hit(x))&&guard++<200)x=q.x+q.w+40;
    const dx=x-b.x-off,dy=-off;frag=JSON.parse(JSON.stringify(frag));frag.nodes.forEach(n=>{n.x+=dx;n.y+=dy;});
    (frag.edges||[]).forEach(e=>{e.pts=(e.pts||[]).map(q=>({x:q.x+dx,y:q.y+dy}));for(const k of['s','t'])if(e[k]&&!e[k].id&&e[k].x!=null)e[k]={x:e[k].x+dx,y:e[k].y+dy};});}}catch(_){}
  return _pfR0.call(this,frag,cx,cy,offset,noCommit);};
