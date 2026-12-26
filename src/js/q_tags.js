/*
 * q_tags.js — tag groups (VLANs plus user-defined tags), tag chips on shapes, show / hide and
 * highlight by tag, the Tags tab, the tag legend, collapsible inspector sections, zone tag sync,
 * and the categorised template gallery
 *
 * See the comment below for the data model. The VLAN group is special: its members are computed
 * from the network model rather than stored, so tagging a shape with a VLAN writes the VLAN into
 * the shape's own fields (data.vlan, or the zone's VLAN).
 */
/* ============================== TAG GROUPS (VLANs + any user-defined layers) ==============================
   doc.tagGroups=[{id,name,kind:'vlan'|'tag',chips,legend,tags:[{id,name,color,hidden}]}]
   VLAN membership comes from the network model (zone VLAN, data.vlan list, interfaces, line VLANs).
   Every other group is stored on the item as item.tags=[tagId,...]. */
// The network model's VLAN discovery (n_iface.js), kept before allVlans is redefined below.
const _discoverVlans=allVlans;
// The document's tag groups, creating the VLAN group on first use.
function TG(){if(!Array.isArray(doc.tagGroups))doc.tagGroups=[];if(!doc.tagGroups.some(g=>g.kind==='vlan'))doc.tagGroups.unshift({id:'vlan',name:'VLANs',kind:'vlan',chips:false,legend:false,tags:[]});return doc.tagGroups;}
const vlanGroup=()=>TG().find(g=>g.kind==='vlan');
const groupById=id=>TG().find(g=>g.id===id);
const tagOf=(g,id)=>g?g.tags.find(t=>String(t.id)===String(id)):null;
// Name for a newly discovered VLAN: the label of the first zone that declares it, without any
// "(…)" note.
function defaultVlanName(v){for(const p of doc.pages)for(const z of p.nodes)if(z.kind==='container'&&zoneVlan(z)===String(v)&&z.label)return z.label.replace(/\s*\(.*\)$/,'');return'';}
let _syncing=false;
// Add every VLAN found in the document to the VLAN group (sorted), keeping user names, colours and
// hidden flags. Guarded against re-entry because allVlans calls it.
function syncVlans(){if(_syncing)return 0;_syncing=true;try{const g=vlanGroup();const have=new Set(g.tags.map(t=>String(t.id)));let k=0;for(const v of _discoverVlans()){if(!have.has(v)){g.tags.push({id:v,name:defaultVlanName(v),color:'',hidden:false});k++;}}
  if(k)g.tags.sort((a,b)=>a.id-b.id);return k;}finally{_syncing=false;}}
// VLAN list and colours now come from the VLAN group, so a colour the user picks is used
// everywhere (legend, connector colouring, chips).
allVlans=function(){syncVlans();return vlanGroup().tags.map(t=>String(t.id));};
vlanColor=function(v){const t=tagOf(vlanGroup(),v);if(t&&t.color)return t.color;const ids=vlanGroup().tags.map(t=>String(t.id));const i=ids.indexOf(String(v));return CB_PAL[(i<0?(+v||0):i)%CB_PAL.length];};
function tagColor(g,t){if(t.color)return t.color;if(g.kind==='vlan')return vlanColor(t.id);return CB_PAL[g.tags.indexOf(t)%CB_PAL.length];}
function tagText(g,t){if(g.kind==='vlan')return t.name?`VLAN ${t.id} · ${t.name}`:`VLAN ${t.id}`;return t.name||'(unnamed)';}
// Connector label for its VLAN ("VLAN 20 · IoT" when the VLAN has a name).
function vlanLabel(k){if(k.text==='routed')return'';if(!k.text||k.mismatch||k.trunk||!k.vlans||k.vlans.size!==1)return k.text;const t=tagOf(vlanGroup(),[...k.vlans][0]);return t&&t.name?`${k.text} · ${t.name}`:k.text;}
/* which tags of a group an item carries */
function itemTagIds(item,g,p){if(g.kind==='vlan'){if(item.s&&item.t){const k=edgeNet(item,p);return k.vlans?k.vlans.size<4094?[...k.vlans]:g.tags.map(t=>String(t.id)):[];}
    const s=new Set();if(item.kind==='container'){const v=zoneVlan(item);if(v)s.add(v);}else{(item.ifaces||[]).forEach(i=>{const c=ifCarries(i);if(c.size<4094)c.forEach(v=>s.add(v));else g.tags.forEach(t=>s.add(String(t.id)));});if(isAsset(item)||item.data?.vlan)parseVlans(isAsset(item)?netOf(item,p).vlan:item.data.vlan).forEach(v=>s.add(v));}return[...s];}
  const ids=new Set(g.tags.map(t=>t.id));return(item.tags||[]).filter(id=>ids.has(id));}
// VLANs written on the item itself (not inherited), which is what the tag picker toggles.
function explicitVlans(item){return item.s&&item.t?parseVlans(item.data?.vlan):item.kind==='container'?new Set(zoneVlan(item)?[zoneVlan(item)]:[]):parseVlans(item.data?.vlan);}
let _hidMemo=null;
// An item is hidden when every tag it has in some group is hidden; a connector is also hidden when
// either end is. Memoised per render pass (cleared in render below).
function tagHidden(item,p){if(!_hidMemo)_hidMemo=new Map();let memo=_hidMemo.get(p);if(!memo)_hidMemo.set(p,memo=new Map());let h=memo.get(item.id);if(h!==undefined)return h;h=false;
  for(const g of TG()){if(!g.tags.some(t=>t.hidden))continue;const ids=itemTagIds(item,g,p);if(ids.length&&ids.every(id=>tagOf(g,id)?.hidden)){h=true;break;}}
  if(!h&&item.s&&item.t){const a=item.s.id&&nodeById(item.s.id,p),b=item.t.id&&nodeById(item.t.id,p);if((a&&tagHidden(a,p))||(b&&tagHidden(b,p)))h=true;}
  memo.set(item.id,h);return h;}
// Highlighted tag { g: group id, id }; VLAN highlights reuse setHlVlan from n_iface.js.
let hlTag=null;   // {g,id}
function setHlTag(g,id){if(g==='vlan'){setHlVlan(id||'');hlTag=id?{g,id:String(id)}:null;}else{hlTag=id?{g,id}:null;if(hlVlan)hlVlan='';requestRender();renderLegend();updateStatus();if(hlTag)toast(`Highlighting “${tagText(groupById(g),tagOf(groupById(g),id))}”. Esc clears it.`);}}
const _sHV=setHlVlan;setHlVlan=function(v){hlTag=v?{g:'vlan',id:String(v)}:null;_sHV(v);};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&hlTag&&hlTag.g!=='vlan'&&!document.querySelector('.scrim,.menu')&&!e.target.closest('input,textarea,select'))setHlTag(null,null);});

/* ---- rendering ---- */
const _rndT0=render;render=function(){_hidMemo=null;return _rndT0.apply(this,arguments);};
const _rndTS0=renderSome;renderSome=function(){_hidMemo=null;return _rndTS0.apply(this,arguments);};
// Tag chips drawn in a row above a shape's top-right corner: up to three, then "+n"; long names are
// truncated.
// chipRow: { show: [{ txt, c, tw: its width }], w: the width of the row }.
function chipRow(item,p){const chips=[];for(const g of TG()){if(!g.chips)continue;for(const id of itemTagIds(item,g,p)){const t=tagOf(g,id);if(t&&!t.hidden)chips.push({txt:g.kind==='vlan'?(t.name?`${t.id} ${t.name}`:`VLAN ${t.id}`):t.name,c:tagColor(g,t)});}}
  const show=chips.slice(0,3);if(chips.length>3)show.push({txt:'+'+(chips.length-3),c:'var(--d-muted)'});
  for(const c of show){if(c.txt.length>16)c.txt=c.txt.slice(0,15)+'…';c.tw=c.txt.length*5.9+12;}return{show,w:show.reduce((a,c)=>a+c.tw+3,show.length?-3:0)};}
function chipsSVG(item,p,w){let x=w,out='';for(const{txt,c,tw}of chipRow(item,p).show.reverse()){x-=tw;out+=`<g transform="translate(${R1(x)} -21)"><rect width="${R1(tw)}" height="15" rx="7.5" style="fill:${c};fill-opacity:.16;stroke:${c};stroke-width:1"/><text x="${R1(tw/2)}" y="11" text-anchor="middle" style="font:600 9.5px var(--f-ui);fill:var(--d-text)">${esc(txt)}</text></g>`;x-=3;}return out;}
// Hidden items render nothing; shapes get their chips; during a tag highlight, items without the
// tag are faded.
const _nmT0=nodeMarkup;nodeMarkup=function(n,p=pg(),forExport=false){if(tagHidden(n,p))return'';let m=_nmT0(n,p,forExport);
  if(n.kind!=='container'){const ch=chipsSVG(n,p,n.w);if(ch)m=m.replace(/<\/g>$/,ch+'</g>');}
  if(hlTag&&hlTag.g!=='vlan'&&!forExport&&!itemTagIds(n,groupById(hlTag.g)||{tags:[]},p).includes(hlTag.id))m=`<g opacity="${n.kind==='container'?.35:.16}">${m}</g>`;return m;};
// Connectors: hidden ones render nothing, tag names join the label, and highlights fade the rest.
// The connector is copied before changes, so rendering never modifies the document.
function cableTags(e,p){const names=[];for(const g of TG()){if(g.kind==='vlan'||!g.chips)continue;for(const id of itemTagIds(e,g,p)){const t=tagOf(g,id);if(t&&!t.hidden)names.push(t.name);}}return names;}
const withTags=(e,p)=>{const names=cableTags(e,p);return names.length?Object.assign({},e,{data:Object.assign({},e.data,{proto:[e.data?.proto,names.join(', ')].filter(Boolean).join(' · ')})}):e;};
const _sdT0=shownData;shownData=(e,p)=>_sdT0(withTags(e,p),p);
const _emT0=edgeMarkup;edgeMarkup=function(e,p=pg(),forExport=false,z=1,hops=null){if(tagHidden(e,p))return'';let v=withTags(e,p);
  const dim=hlTag&&hlTag.g!=='vlan'&&!forExport&&!itemTagIds(e,groupById(hlTag.g)||{tags:[]},p).includes(hlTag.id);
  if(dim)v=Object.assign({},v,{style:Object.assign({},e.style,{opacity:.12})});
  return _emT0(v,p,forExport,z,hops);};
// Status bar: the highlighted tag and how many tags are hidden.
const _usT0=updateStatus;updateStatus=function(){_usT0.apply(this,arguments);const s=$('#stVlan');if(!s)return;const hid=TG().reduce((a,g)=>a+g.tags.filter(t=>t.hidden).length,0);
  const parts=[];if(hlTag){const g=groupById(hlTag.g),t=tagOf(g,hlTag.id);if(t)parts.push(`${g.kind==='vlan'?'VLAN '+t.id:t.name} highlighted`);}if(hid)parts.push(`${hid} tag${hid>1?'s':''} hidden`);s.textContent=parts.join(' · ');s.hidden=!parts.length;};

/* ---- applying tags ---- */
function tagTargets(){return[...selNodes(),...selEdges()];}
function hasTag(item,g,id){return g.kind==='vlan'?explicitVlans(item).has(String(id))||(item.kind==='container'&&zoneVlan(item)===String(id)):(item.tags||[]).includes(id);}
// Add or remove a tag on one item. VLANs: a zone gets data.vlan (and loses "VLAN n" from its tag
// text when removed); other items get the VLAN added to or removed from their data.vlan list.
// Other groups store tag ids in item.tags.
function setTag(item,g,id,on){if(g.kind==='vlan'){id=String(id);
    if(item.kind==='container'){item.data=item.data||{};if(on)item.data.vlan=id;else if(zoneVlan(item)===id){delete item.data.vlan;if(/VLAN\s*\d+/i.test(item.style.tag||''))item.style.tag=item.style.tag.replace(/VLAN\s*\d+\s*·?\s*/i,'').trim();}return;}
    item.data=item.data||{};const s=parseVlans(item.data.vlan);if(on)s.add(id);else s.delete(id);if(s.size)item.data.vlan=compactVlans(s);else delete item.data.vlan;return;}
  const a=new Set(item.tags||[]);on?a.add(id):a.delete(id);item.tags=[...a];if(!item.tags.length)delete item.tags;}
// Apply a tag to the whole selection, or remove it when every selected item already has it.
function toggleTag(gid,id){const g=groupById(gid);const T=tagTargets();if(!g||!T.length)return;const all=T.every(it=>hasTag(it,g,id));T.forEach(it=>setTag(it,g,id,!all));commit();requestRender();renderProps();if(popState&&popState.pop==='tags')renderPop();
  toast(`${all?'Removed':'Tagged'} ${T.length} item${T.length>1?'s':''} ${all?'from':'with'} ${tagText(g,tagOf(g,id))}`);}
// Create a tag from typed text. For VLANs the text must start with an id from 1 to 4094 and may
// continue with a name ("30 Guests"); an existing VLAN is renamed instead of duplicated. Other
// groups match names case-insensitively.
function newTag(gid,raw){const g=groupById(gid);raw=String(raw||'').trim();if(!g||!raw)return null;
  if(g.kind==='vlan'){const m=raw.match(/^(?:vlan\s*)?(\d{1,4})\s*[-:·,]?\s*(.*)$/i);if(!m||+m[1]<1||+m[1]>4094){toast('A VLAN needs an ID from 1 to 4094, e.g. “30 Guests”');return null;}const id=String(+m[1]);let t=tagOf(g,id);
    if(!t){t={id,name:m[2]||'',color:'',hidden:false};g.tags.push(t);g.tags.sort((a,b)=>a.id-b.id);}else if(m[2])t.name=m[2];return t;}
  let t=g.tags.find(x=>x.name.toLowerCase()===raw.toLowerCase());if(!t){t={id:uid(),name:raw,color:'',hidden:false};g.tags.push(t);}return t;}
function newGroup(name){name=String(name||'').trim()||'New group';const g={id:uid(),name,kind:'tag',chips:true,legend:false,tags:[]};TG().push(g);return g;}
// Remove a tag from every item and from its group. A VLAN that is still defined by a zone or an
// interface reappears on the next sync, and the user is told so.
function deleteTag(gid,id){const g=groupById(gid);if(!g)return;for(const p of doc.pages){for(const n of p.nodes)if(hasTag(n,g,id)&&!(g.kind==='vlan'&&n.kind==='container'))setTag(n,g,id,false);for(const e of p.edges)if(hasTag(e,g,id))setTag(e,g,id,false);}
  g.tags=g.tags.filter(t=>String(t.id)!==String(id));if(hlTag&&hlTag.g===gid&&hlTag.id===String(id))setHlTag(null,null);
  if(g.kind==='vlan'&&_discoverVlans().includes(String(id)))toast(`VLAN ${id} is still set on a zone or interface, so it will stay listed`);}
// Items on a page that carry a tag: for all tags of a group, as tag id -> number, and for one of them.
function tagCounts(g,p=pg()){const N=new Map();for(const L of[p.nodes,p.edges])for(const o of L)for(const id of new Set(itemTagIds(o,g,p)))N.set(id,(N.get(id)||0)+1);return N;}
function tagCount(g,id,p=pg()){return tagCounts(g,p).get(String(id))||0;}

/* picker used by the toolbar popover, the right-click dialog */
// Tag picker for the selection: each group's tags as toggle chips (partly applied tags marked) and
// a box to add a new tag. Used by the toolbar popover and the right-click dialog.
function tagPickerHTML(){const T=tagTargets();const p=pg();const sum=(g,t)=>{const n=T.filter(it=>hasTag(it,g,t.id)).length;return n===0?'false':n===T.length?'true':'mixed';};const inh=(g,t)=>g.kind==='vlan'&&T.length&&T.every(it=>!hasTag(it,g,t.id)&&itemTagIds(it,g,p).includes(String(t.id)));syncVlans();
  return TG().map(g=>`<div class="tgp"><div class="ph">${esc(g.name)}</div><div class="tgchips">${g.tags.map(t=>`<button data-tg="${esc(g.id)}|${esc(t.id)}" aria-pressed="${sum(g,t)}" class="tgchip${inh(g,t)?' inh':''}" style="--c:${tagColor(g,t)}" title="${esc(tagText(g,t))}${inh(g,t)?' · inherited from its zone or interfaces (click to tag it directly)':''}"><i></i>${esc(g.kind==='vlan'?(t.name?t.id+' '+t.name:'VLAN '+t.id):t.name)}</button>`).join('')||'<span class="muted">None yet</span>'}</div>
    <div class="tgnew"><input type="text" data-tgnew="${esc(g.id)}" placeholder="${g.kind==='vlan'?'New VLAN: 30 Guests':'New '+esc(g.name.toLowerCase().replace(/s$/,''))+'…'}" aria-label="New tag in ${esc(g.name)}"><button class="btn" data-tgadd="${esc(g.id)}">Add</button></div></div>`).join('')+
  `<div class="tgfoot"><button class="btn" data-tggroup>+ New tag group</button><button class="btn" data-tgmanage>Manage…</button></div>`;}
function tagPickerClick(e,root){const b=e.target.closest('button');if(!b)return false;
  if(b.dataset.tg){const[g,id]=b.dataset.tg.split('|');toggleTag(g,id);return true;}
  if(b.dataset.tgadd!=null){const inp=root.querySelector(`[data-tgnew="${CSS.escape(b.dataset.tgadd)}"]`);const t=newTag(b.dataset.tgadd,inp&&inp.value);if(t){toggleTag(b.dataset.tgadd,t.id);}return true;}
  if(b.dataset.tggroup!=null){const g=newGroup('Group '+TG().length);commit();openTagsTab(g.id);return true;}
  if(b.dataset.tgmanage!=null){openTagsTab();return true;}return false;}
// Open the page's Tags tab (clears the selection, since the page inspector only shows with none).
function openTagsTab(focusGroup){closePop();closeDialog();sel.clear();selChanged();openPanel('props');propTab.page='tags';renderProps();
  setTimeout(()=>{const el=focusGroup&&document.querySelector(`[data-tgname="${CSS.escape(focusGroup)}"]`);if(el){el.focus();el.select();}},30);}
// Styles for the picker, chips, the Tags tab and the legend.
const tgCSS=document.createElement('style');tgCSS.textContent=`.tgp+.tgp{margin-top:8px;padding-top:8px;border-top:1px solid var(--line)}.tgchips{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}
.tgchip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:999px;padding:3px 9px 3px 6px;font-size:12px;min-height:26px}
.tgchip i{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none}.tgchip[aria-pressed="true"]{background:var(--accent-2);border-color:var(--accent);font-weight:600}.tgchip[aria-pressed="mixed"]{border-style:dashed;border-color:var(--accent)}
.tgnew{display:flex;gap:4px}.tgnew input{flex:1;min-width:0}.tgnew .btn{padding:0 10px}.tgfoot{display:flex;gap:6px;margin-top:10px}.tgfoot .btn{flex:1}
#ctxPop .tgp,#ctxPop .tgfoot{width:min(290px,78vw)}.tgnew .btn{flex:none}.tgchip.inh{border-style:dashed;border-color:var(--c)}.tgchip.inh::after{content:'↑';color:var(--ink-3);font-size:11px}
.tgrow{display:grid;grid-template-columns:26px minmax(0,1fr) auto auto auto auto;gap:4px;align-items:center;padding:2px 0}.tgrow input[type=color]{width:26px;height:26px;padding:0;border:1px solid var(--line);border-radius:6px;background:none}
.tgrow .n{font-family:var(--f-mono);font-size:11px;color:var(--ink-3);min-width:18px;text-align:right}.tgrow .ibtn{width:26px;height:26px}.tgrow .ibtn svg{width:14px;height:14px}.tgrow .vid{font-family:var(--f-mono);font-size:12px;color:var(--ink-2)}
.tgrow.hid input[type=text]{opacity:.5;text-decoration:line-through}.tggh{display:flex;gap:6px;align-items:center}.tggh input{flex:1;font-weight:600}
.sec.collapsed>*:not(h4){display:none!important}.sec>h4.fold{cursor:pointer;user-select:none;display:flex;align-items:center;gap:6px}
.sec>h4.fold>.foldbtn{all:unset;flex:1;min-width:0;cursor:pointer;border-radius:4px}.sec>h4.fold>.foldbtn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.sec>h4.fold::before{content:'';width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg);margin:0 2px 3px 1px;transition:transform .12s}
.sec>h4.fold .foldn{float:right;margin-left:8px;font:400 11px/1.3 var(--f-ui);letter-spacing:0;text-transform:none}
.sec.collapsed>h4.fold::before{transform:rotate(-45deg);margin:0 3px 0 0}.sec.collapsed{padding-bottom:6px}`;document.head.appendChild(tgCSS);

/* toolbar button + popover */
// Selection toolbar: a Tags button before the ordering buttons.
const _ciT0=ctxItems;ctxItems=function(){const it=_ciT0.apply(this,arguments);const i=it.findIndex(x=>x.id==='front');const b={t:'pop',id:'tags',ic:'tag',title:'Tags & VLANs',pop:'tags',arg:{}};
  if(!it.some(x=>x.id==='tags')){const j=i>=0?i:it.findIndex(x=>x.id==='dup');j>=0?it.splice(j,0,b,{t:'sep'}):it.push(b);}return it;};
const _rpT0=renderPop;renderPop=function(){if(popState&&popState.pop==='tags'){popEl.innerHTML=tagPickerHTML();popEl.hidden=false;positionPop();return;}return _rpT0.apply(this,arguments);};
popEl.addEventListener('click',e=>{if(!popState||popState.pop!=='tags')return;if(tagPickerClick(e,popEl)){e.stopPropagation();}},true);
// Enter in the "new tag" box creates the tag and applies it; keys never reach editor shortcuts.
popEl.addEventListener('keydown',e=>{const el=e.target;if(el.dataset&&el.dataset.tgnew!=null){e.stopPropagation();if(e.key==='Enter'){const t=newTag(el.dataset.tgnew,el.value);if(t)toggleTag(el.dataset.tgnew,t.id);}if(e.key==='Escape')closePop();}},true);
function openTagDialog(){const d=openDialog('Tags & VLANs',`<div id="tgDlg">${tagPickerHTML()}</div>`,`<button class="btn primary" data-x>Done</button>`,'sm');const root=d.querySelector('#tgDlg');
  const rerender=()=>{root.innerHTML=tagPickerHTML();};d.addEventListener('click',e=>{if(root.contains(e.target)&&tagPickerClick(e,root))rerender();});
  d.addEventListener('keydown',e=>{const el=e.target;if(el.dataset&&el.dataset.tgnew!=null){if(e.key!=='Escape')e.stopPropagation();if(e.key==='Enter'){const t=newTag(el.dataset.tgnew,el.value);if(t){toggleTag(el.dataset.tgnew,t.id);rerender();}}}},true);}
function ctxMenuTagItems(){return tagTargets().length?[{l:'Tags & VLANs…',a:openTagDialog}]:[];}

/* ---- inspector: Tags section on items, Tags tab on the page ---- */
const I_EYE='<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',I_EYEX='<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6"/></svg>',
  I_TGT='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',I_DEL='<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
// Inspector section listing the tags on the selected items (marking ones inherited from a zone or
// interface, or present on only part of the selection); each can be removed, and a button opens the
// tag picker.
function itemTagsSection(){const T=tagTargets();const p=pg();const chips=[];for(const g of TG())for(const t of g.tags){const n=T.filter(it=>hasTag(it,g,t.id)).length;const inh=g.kind==='vlan'&&!n&&T.length===1&&itemTagIds(T[0],g,p).includes(String(t.id));if(n||inh)chips.push({g,t,mixed:n&&n<T.length,inh});}
  return`<div class="sec" id="tagSec"><h4>Tags &amp; VLANs</h4><div class="tgchips">${chips.map(c=>`<span class="tgchip" style="--c:${tagColor(c.g,c.t)}" title="${esc(c.g.name)}${c.inh?' · from its zone or interfaces':''}${c.mixed?' · some of the selection':''}"><i></i>${esc(tagText(c.g,c.t))}${c.inh?' <span class="muted">↑</span>':`<button class="ibtn" data-tgrm="${esc(c.g.id)}|${esc(c.t.id)}" aria-label="Remove tag" style="width:18px;height:18px;margin-right:-4px">${I_DEL}</button>`}</span>`).join('')||'<span class="muted">No tags yet.</span>'}</div>
    <button class="btn" data-tgopen style="width:100%">Add or change tags…</button></div>`;}
// Add the Tags section to item inspectors, and fill the page's Tags tab.
const _rpT1=renderProps;renderProps=function(){_rpT1.apply(this,arguments);const body=$('#propBody');if(!body)return;
  if(sel.size&&((selNodes().length&&propTab.node==='data')||(!selNodes().length&&selEdges().length&&propTab.edge==='data')))body.insertAdjacentHTML('afterbegin',itemTagsSection());
  if(!sel.size&&propTab.page==='tags')body.innerHTML=tagsTabHTML();};
// Tags tab: one section per group with options (chips on shapes, legend, VLAN line colouring),
// one row per tag (colour, name, count on this page, show / hide, highlight, delete), and group
// buttons to add a tag, show every hidden tag and select every tagged item. User groups can be
// renamed or deleted; a button adds a new group.
function tagsTabHTML(){syncVlans();const p=pg(),N=new Map(TG().map(g=>[g,tagCounts(g,p)]));
  return TG().map(g=>`<div class="sec" data-tggroup-sec="${esc(g.id)}"><div class="tggh">${g.kind==='vlan'?`<h4 style="margin:0;flex:1">VLANs</h4>`:`<input type="text" data-tgname="${esc(g.id)}" value="${esc(g.name)}" aria-label="Group name"><button class="ibtn" data-tgdelgroup="${esc(g.id)}" title="Delete group" aria-label="Delete group">${I_DEL}</button>`}</div>
    <label class="chk"><input type="checkbox" data-tgopt="${esc(g.id)}|chips" ${g.chips?'checked':''}> Show as labels on shapes</label><label class="chk"><input type="checkbox" data-tgopt="${esc(g.id)}|legend" ${g.legend?'checked':''}> Show in legend</label>
    ${g.kind==='vlan'?`<label class="chk"><input type="checkbox" data-tgopt="vlan|lines" ${p.settings.vlanLines?'checked':''}> Colour lines by VLAN</label>`:''}
    <div>${g.tags.map(t=>`<div class="tgrow${t.hidden?' hid':''}" data-tgrow="${esc(g.id)}|${esc(t.id)}"><input type="color" value="${/^#[0-9a-f]{6}$/i.test(tagColor(g,t))?tagColor(g,t):'#3b74e0'}" data-tgcolor aria-label="Colour of ${esc(g.kind==='vlan'?'VLAN '+t.id+(t.name?' '+t.name:''):(t.name||t.id))}">
      <div style="display:flex;gap:4px;align-items:center;min-width:0">${g.kind==='vlan'?`<span class="vid">${esc(t.id)}</span>`:''}<input type="text" data-tgrename value="${esc(t.name)}" placeholder="Name" aria-label="Name" style="flex:1;min-width:0"></div>
      <span class="n" title="Items on this page">${N.get(g).get(String(t.id))||0}</span><button class="ibtn" data-tgeye aria-pressed="${!t.hidden}" title="${t.hidden?'Show':'Hide'}" aria-label="${t.hidden?'Show':'Hide'}">${t.hidden?I_EYEX:I_EYE}</button>
      <button class="ibtn" data-tghl aria-pressed="${!!(hlTag&&hlTag.g===g.id&&hlTag.id===String(t.id))}" title="Highlight" aria-label="Highlight">${I_TGT}</button><button class="ibtn" data-tgdel title="Delete" aria-label="Delete">${I_DEL}</button></div>`).join('')||'<p class="muted" style="margin:4px 0">No tags in this group yet.</p>'}</div>
    <div class="tgnew" style="margin-top:6px"><input type="text" data-draft data-tgnew="${esc(g.id)}" placeholder="${g.kind==='vlan'?'Add VLAN: 30 Guests':'Add a tag'}" aria-label="New tag"><button class="btn" data-tgadd="${esc(g.id)}">Add</button></div>
    ${g.tags.length?`<div class="row2" style="margin-top:6px"><button class="btn" data-tgall="${esc(g.id)}|show">Show all</button><button class="btn" data-tgsel="${esc(g.id)}">Select tagged</button></div>`:''}</div>`).join('')+
  `<div class="sec"><button class="btn" data-tggroup style="width:100%">+ New tag group</button><p class="muted" style="margin:6px 0 0">Groups are layers you define: environments, data classification, owner teams, kill-chain phases, project phases… Tag items from the toolbar’s tag button, the right-click menu, or the Data tab. Hidden tags drop out of the canvas and exports.</p></div>`;}
$('#propBody').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const row=b.closest('[data-tgrow]');
  if(b.dataset.tgopen!=null){openTagDialog();return;}
  if(b.dataset.tgrm){const[g,id]=b.dataset.tgrm.split('|');const G=groupById(g);tagTargets().forEach(it=>setTag(it,G,id,false));commit();requestRender();renderProps();return;}
  if(b.dataset.tggroup!=null){const g=newGroup('Group '+TG().length);commit();renderProps();setTimeout(()=>{const el=document.querySelector(`[data-tgname="${CSS.escape(g.id)}"]`);el&&(el.focus(),el.select());},0);return;}
  if(b.dataset.tgdelgroup){const g=groupById(b.dataset.tgdelgroup);if(!g)return;g.tags.slice().forEach(t=>deleteTag(g.id,t.id));doc.tagGroups=TG().filter(x=>x!==g);commit();requestRender();renderProps();toast(`Deleted group “${g.name}”`);return;}
  if(b.dataset.tgadd!=null){const inp=b.parentElement.querySelector('[data-tgnew]');const t=newTag(b.dataset.tgadd,inp.value);if(t){inp.value='';commit();renderProps();requestRender();}return;}
  if(b.dataset.tgall){const g=groupById(b.dataset.tgall.split('|')[0]);g.tags.forEach(t=>t.hidden=false);commit();requestRender();renderProps();return;}
  if(b.dataset.tgsel){const g=groupById(b.dataset.tgsel);const p=pg();const ids=[...p.nodes,...p.edges].filter(it=>itemTagIds(it,g,p).length).map(it=>it.id);selectOnly(ids);toast(ids.length?`Selected ${ids.length} tagged item${ids.length>1?'s':''}`:'Nothing on this page carries these tags');return;}
  if(!row)return;const[gid,tid]=row.dataset.tgrow.split('|');const g=groupById(gid),t=tagOf(g,tid);if(!t)return;
  if(b.dataset.tgeye!=null){t.hidden=!t.hidden;commit();requestRender();renderProps();return;}
  if(b.dataset.tghl!=null){const on=hlTag&&hlTag.g===gid&&hlTag.id===String(tid);setHlTag(gid,on?null:String(tid));renderProps();return;}
  if(b.dataset.tgdel!=null){deleteTag(gid,tid);commit();requestRender();renderProps();return;}});
$('#propBody').addEventListener('change',e=>{const el=e.target;const row=el.closest('[data-tgrow]');
  if(el.dataset.tgopt){const[gid,opt]=el.dataset.tgopt.split('|');if(opt==='lines'){pg().settings.vlanLines=el.checked;}else{groupById(gid)[opt]=el.checked;}commit();requestRender();renderLegend();return;}
  if(el.dataset.tgname){const g=groupById(el.dataset.tgname);g.name=el.value.trim()||g.name;commit();renderLegend();return;}
  if(row){const[gid,tid]=row.dataset.tgrow.split('|');const g=groupById(gid),t=tagOf(g,tid);if(!t)return;if(el.dataset.tgcolor!=null)t.color=el.value;if(el.dataset.tgrename!=null)t.name=el.value.trim();commit();requestRender();renderLegend();}},true);
$('#propBody').addEventListener('keydown',e=>{const el=e.target;if(el.dataset&&el.dataset.tgnew!=null&&e.key==='Enter'){e.stopPropagation();el.nextElementSibling?.click();}},true);

/* ---- legend for groups that ask for it ---- */
// Legend entries for groups that ask for one (only tags used on this page); clicking an entry
// highlights it.
const _rlT0=renderLegend;renderLegend=function(){_rlT0();const p=pg();const N=new Map(),gs=TG().filter(g=>g.legend&&g.tags.length&&N.set(g,tagCounts(g,p))&&g.tags.some(t=>N.get(g).get(String(t.id))>0));if(!gs.length&&!(hlTag&&hlTag.g!=='vlan'))return;
  let h='';for(const g of gs){if(g.kind==='vlan'&&p.settings.vlanLines)continue;h+=`<div class="lh" style="${legendEl.hidden&&!h?'':'margin-top:6px;border-top:1px solid var(--line);padding-top:6px'}"><b>${esc(g.name)}</b></div>`+g.tags.map(t=>`<button class="lrow" data-lgt="${esc(g.id)}|${esc(t.id)}" style="${t.hidden?'opacity:.45;':''}${hlTag&&hlTag.g===g.id&&hlTag.id===String(t.id)?'background:var(--accent-2)':''}"><span class="dot" style="background:${tagColor(g,t)};border-color:${tagColor(g,t)}"></span><span>${esc(tagText(g,t))}</span><span class="n">${N.get(g).get(String(t.id))||0}</span></button>`).join('');}
  if(!h)return;if(legendEl.hidden){legendEl.innerHTML='';legendEl.hidden=false;}legendEl.insertAdjacentHTML('beforeend',h);};
legendEl.addEventListener('click',e=>{const b=e.target.closest('[data-lgt]');if(!b)return;e.stopPropagation();const[g,id]=b.dataset.lgt.split('|');const on=hlTag&&hlTag.g===g&&hlTag.id===id;setHlTag(g,on?null:id);},true);

/* ---- collapsible inspector sections (remembered per heading) ---- */
// Collapsible inspector sections: state remembered per heading (localStorage patchbay.folds). On the Data tab a section
// nobody has filled starts folded, and a folded one says how many values it holds. FOLD_DEFAULT lists headings that start
// folded whatever they hold, FOLD_NEVER those that start open even when they are empty: what the thing is, and its ports.
const FOLD_DEFAULT=new Set(['More']),FOLD_NEVER=new Set(['Details','Subnet','Connection','Ports','Rack units']);
function foldState(){try{return JSON.parse(LS.get('patchbay.folds')||'{}')}catch(_){return{}}}
/* the section title stays a heading and a real button inside it folds the section (the APG accordion pattern);
   a heading with role=button lost its heading semantics and is not allowed by ARIA */
// The heading a section is remembered by, without the counts beside it ("Ports (3 of 24 in use)").
function foldKey(h){let t='';const walk=n=>{for(const c of n.childNodes)if(c.nodeType===3)t+=c.data;else if(c.nodeType===1&&!c.matches('.muted,.foldn,.sr-only'))walk(c);};walk(h);return t.trim();}
// How many values a section of the Data tab holds. Lists count by row; what comes from the zone and choices about the drawing
// do not count.
function secValues(s){let n=s.querySelectorAll('.hlRow,.ifc,.kv,.tsel-chip:not(.inh),.pprow.used').length;for(const m of s.querySelectorAll('.tsel-more'))n+=parseInt(m.textContent.replace('+',''),10)||0;
  for(const el of s.querySelectorAll('input,select,textarea'))if(!el.closest('.hlRow,.ifc,.kv,.tsel,.pprow')&&el.dataset.pp==null&&!['data.show','layer'].includes(el.dataset.k)&&(el.type==='checkbox'?el.checked:String(el.value).trim()!==''))n++;return n;}
// Turn each section heading into a fold control: the heading's text moves into a real button
// (the accordion pattern), any controls already in the heading stay outside it.
// was: heading -> open, for the sections as they stand on the screen. As long as the same shape is selected they stay like that,
// or a section would fold under the hands of whoever empties its last field.
function applyFolds(facts,was){const st=foldState();$$('#propBody .sec>h4').forEach(h=>{const k=foldKey(h);if(!k)return;h.classList.add('fold');const sec=h.parentElement;
    let b=h.querySelector(':scope > .foldbtn');if(!b){b=document.createElement('button');b.type='button';b.className='foldbtn';for(const n of[...h.childNodes]){if(n.nodeType===1&&n.matches('button,input,select,textarea,a,[tabindex]'))break;b.appendChild(n);}h.prepend(b);}
    const n=facts?secValues(sec):0,c=was&&was.has(k)?!was.get(k):st[k]!=null?!!st[k]:FOLD_DEFAULT.has(k)||!!facts&&!n&&!FOLD_NEVER.has(k);
    h.removeAttribute('role');h.removeAttribute('tabindex');h.removeAttribute('aria-expanded');b.setAttribute('aria-expanded',String(!c));sec.classList.toggle('collapsed',c);
    if(c&&facts&&!b.querySelector('.muted'))b.insertAdjacentHTML('beforeend',`<span class="foldn">${n===1?'1 value':n?n+' values':'empty'}</span>`);});}
function toggleFold(h){const k=foldKey(h),st=foldState(),c=!h.parentElement.classList.contains('collapsed');h.parentElement.classList.toggle('collapsed',c);st[k]=c;LS.set('patchbay.folds',JSON.stringify(st));renderProps();}
$('#propBody').addEventListener('click',e=>{const h=e.target.closest('.sec>h4.fold');if(!h)return;const c=e.target.closest('button,input,select,textarea,a');if(c&&!c.classList.contains('foldbtn'))return;toggleFold(h);});

/* ---- toolbar search finds tag names too; inventory gets a Tags column ---- */
// Toolbar search also finds items by tag name.
const _fmT0=findMatches;findMatches=function(q,p=pg(),byWord=false){const out=_fmT0(q,p,byWord);const ql=foldText(String(q||'').trim());if(!ql)return out;const seen=new Set(out.map(x=>x.id));
  // Which tags match the text first: usually none, and then no item has to be looked at.
  const hit=TG().map(g=>[g,new Set(g.tags.filter(t=>foldText(tagText(g,t)).includes(ql)).map(t=>String(t.id)))]).filter(x=>x[1].size);if(!hit.length)return out;
  for(const it of[...p.nodes,...p.edges]){if(seen.has(it.id))continue;for(const[g,ids]of hit){if(itemTagIds(it,g,p).some(id=>ids.has(String(id)))){out.push(it);seen.add(it.id);break;}}}return out;};
// Inventory rows gain a Tags column (non-VLAN groups).
const _irT0=invRows;invRows=function(){const rows=_irT0();const by=new Map(doc.pages.map(p=>[p,new Map(p.nodes.map(n=>[n.id,{n,p}]))]));
  rows.forEach(r=>{const x=by.get(r._p)?.get(r.id);if(!x)return;r.tags=TG().filter(g=>g.kind!=='vlan').flatMap(g=>itemTagIds(x.n,g,x.p).map(id=>tagOf(g,id)?.name).filter(Boolean)).join('; ');});return rows;};

/* ---- View menu: tidy the VLAN section, add tag tools ---- */
// View menu: replace n_iface.js's long VLAN list with tag tools (manage, colour lines, show all,
// clear highlight).
(function(){const vw=MENUS[2][1];MENUS[2][1]=()=>{const a=vw();const i=a.findIndex(x=>x&&x.h==='VLANs');if(i>=0){let j=i+1;while(j<a.length&&a[j]!=='-'&&!(a[j]&&a[j].h))j++;a.splice(i,j-i);if(a[i-1]==='-')a.splice(i-1,1);}
  a.push('-',{h:'Tags & VLANs'},{l:'Manage tags & VLANs…',a:()=>openTagsTab()},{l:'Colour lines by VLAN',ck:()=>!!pg().settings.vlanLines,a:()=>{pg().settings.vlanLines=!pg().settings.vlanLines;commit();requestRender();renderProps();}},
    {l:'Show every hidden tag',dis:()=>!TG().some(g=>g.tags.some(t=>t.hidden)),a:()=>{TG().forEach(g=>g.tags.forEach(t=>t.hidden=false));commit();requestRender();renderProps();}},{l:'Clear highlight',dis:()=>!hlTag&&!hlVlan,a:()=>setHlTag(hlTag?hlTag.g:'vlan',null)});return a;};})();

/* keep a zone's tag text and its VLAN / subnet data in step, whichever one the user edited */
const _zSeen=new WeakMap();
// Keep a zone's tag text and its data fields in step. If the tag text changed since the last
// commit, "VLAN n" and a CIDR in it are copied into data.vlan / data.cidr; if instead the data
// changed, the matching part of the tag text is rewritten. _zSeen remembers the last values per
// zone object (a WeakMap, so replaced objects are forgotten).
function syncZoneTags(){for(const p of doc.pages)for(const z of p.nodes){if(z.kind!=='container')continue;const tag=z.style.tag||'',dv=z.data?.vlan||'',dc=z.data?.cidr||'';const last=_zSeen.get(z);
  if(last){if(tag!==last.tag){const mv=tag.match(/VLAN\s*(\d{1,4})/i),mc=tag.match(/(\d+\.\d+\.\d+\.\d+\/\d+)/);z.data=z.data||{};if(mv)z.data.vlan=mv[1];if(mc&&cidrOf(mc[1]))z.data.cidr=mc[1];}
    else{if(dv!==last.dv&&/VLAN\s*\d+/i.test(tag))z.style.tag=dv?tag.replace(/VLAN\s*\d+/i,'VLAN '+dv):tag.replace(/VLAN\s*\d+\s*·?\s*/i,'').trim();
      if(dc!==last.dc&&/\d+\.\d+\.\d+\.\d+\/\d+/.test(z.style.tag||''))z.style.tag=(z.style.tag||'').replace(/\d+\.\d+\.\d+\.\d+\/\d+/,dc||'').replace(/\s*·\s*$/,'').trim();}}
  _zSeen.set(z,{tag:z.style.tag||'',dv:z.data?.vlan||'',dc:z.data?.cidr||''});}}
const _cmT0=commit;commit=function(){try{syncZoneTags();}catch(_){}return _cmT0.apply(this,arguments);};
/* an empty "Add" shouldn't silently do nothing */
document.addEventListener('click',e=>{const b=e.target.closest('[data-tgadd]');if(!b)return;const inp=b.parentElement.querySelector('[data-tgnew]');if(inp&&!inp.value.trim()){e.stopPropagation();e.preventDefault();inp.focus();toast(groupById(b.dataset.tgadd)?.kind==='vlan'?'Type a VLAN ID first, e.g. “30 Guests”':'Type a tag name first');}},true);
/* seed the zone-tag tracker whenever the document objects are replaced (load, open, undo, redo) */
// openDoc, undo and redo replace the document objects, so the tracker is re-seeded after each.
// Top-level function declarations are window properties, which is how they are looked up here.
for(const fn of['openDoc','undo','redo']){const f0=window[fn];if(typeof f0!=='function')continue;const w=function(){const r=f0.apply(this,arguments);try{syncZoneTags();}catch(_){}return r;};
  if(fn==='openDoc')openDoc=w;else if(fn==='undo')undo=w;else redo=w;}
setTimeout(()=>{try{syncZoneTags();}catch(_){}},0);
/* disable inspector buttons that can't do anything in the current context, so nothing looks dead */
const _rpT2=renderProps;renderProps=function(){_rpT2.apply(this,arguments);const ns=selNodes(),es=selEdges();const dis=(sel_,cond,why)=>{if(cond)$('#propBody').querySelectorAll(sel_).forEach(b=>{b.disabled=true;b.title=why;});};
  dis('[data-act="dist-h"],[data-act="dist-v"]',ns.length<3,'Select three or more shapes to space them evenly');
  dis('[data-act="clearpts"]',es.length&&es.every(e=>!e.pts||!e.pts.length),'This connector has no manual bends');
  dis('[data-tgall]',!TG().some(g=>g.tags.some(t=>t.hidden)),'Nothing is hidden');};
/* ---- Templates: categories + search, so the gallery reads as a general diagramming tool ---- */
// Template gallery categories: [id, name, template ids] (a template can be in several).
const TPL_CATS=[['net','Networks & infrastructure',['homelab','dmz','rack','iso','vpc','hybrid']],['sec','Security',['soc','zt','attack','stride','triage']],['cloud','Cloud',['vpc','serverless','hybrid','k8s']],
  ['sw','Software & data',['erd','sequence','bpmn']],['biz','Business & planning',['orgchart','charts','bpmn','triage']],['elec','Electronics & logic',['circuit','fulladder','ladder']]];
// Template gallery with category filters and a search box over names and descriptions.
const _otT0=openTemplates;openTemplates=function(){_otT0();const dlg=document.querySelector('.dlg');const grid=dlg&&dlg.querySelector('.tgrid');if(!grid)return;
  const cards=[...grid.querySelectorAll('.tcard')];cards.forEach(c=>{const id=c.querySelector('[data-tp]')?.dataset.tp;c.dataset.tid=id;c.dataset.cats=TPL_CATS.filter(x=>x[2].includes(id)).map(x=>x[0]).join(' ');});
  grid.insertAdjacentHTML('beforebegin',`<div class="tplbar"><input type="search" id="tplQ" placeholder="Search ${cards.length} templates" aria-label="Search templates"><div class="seg" id="tplCats" role="group" aria-label="Category"><button data-tc="" aria-pressed="true">All</button>${TPL_CATS.map(([k,l])=>`<button data-tc="${k}" aria-pressed="false">${esc(l)}</button>`).join('')}</div></div><p class="muted" id="tplNone" hidden>No templates match.</p>`);
  let cat='';const apply=()=>{const q=$('#tplQ').value.trim().toLowerCase();let n=0;cards.forEach(c=>{const ok=(!cat||c.dataset.cats.split(' ').includes(cat))&&(!q||c.textContent.toLowerCase().includes(q));c.hidden=!ok;if(ok)n++;});$('#tplNone').hidden=!!n;};
  $('#tplCats').addEventListener('click',e=>{const b=e.target.closest('[data-tc]');if(!b)return;cat=b.dataset.tc;$$('#tplCats button').forEach(x=>x.setAttribute('aria-pressed',x===b));apply();});
  $('#tplQ').addEventListener('input',apply);$('#tplQ').addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation();});setTimeout(()=>$('#tplQ')?.focus(),30);};
const tplCSS=document.createElement('style');tplCSS.textContent=`.tplbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}.tplbar input{flex:1 1 200px;min-width:0}#tplCats{flex:999 1 auto;flex-wrap:wrap}#tplCats button{flex:0 0 auto;padding:0 10px}.tcard[hidden]{display:none!important}`;document.head.appendChild(tplCSS);
