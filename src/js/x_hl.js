/*
 * x_hl.js — zones with several VLANs, and a highlight that can hold any number of tags and VLANs
 *
 * A zone may now declare a VLAN list ("VLANs 10,20" in its tag, or data.vlan "10,20"); every
 * function that read a zone's single VLAN is redirected to the set. The single-tag highlight from
 * n_iface.js / q_tags.js becomes a set (hlSet) whose members are lit together.
 */
/* ============================== ZONES WITH SEVERAL VLANs · MULTI-HIGHLIGHT LEGEND ============================== */
// "VLAN 10", "VLANs 10, 20-25" in a zone's tag or label.
const VLAN_TOK=/VLANs?\s*(\d{1,4}(?:\s*[,-]\s*\d{1,4})*)/i;
// A zone's VLAN set: data.vlan if present (data.vlan 'none' means "explicitly none"), else the
// VLAN list written in its tag or label.
function zoneVlans(z){const s=new Set();if(!z||z.kind!=='container')return s;if(z.data&&z.data.vlan){parseVlans(z.data.vlan).forEach(v=>s.add(v));return s;}
  const m=String(z.style.tag||'').match(VLAN_TOK)||String(z.label||'').match(VLAN_TOK);if(m)parseVlans(m[1]).forEach(v=>s.add(v));return s;}
// The first of the zone's VLANs, for code that needs one.
zoneVlan=function(z){const s=[...zoneVlans(z)];return s.length?s[0]:'';};
const _ncX0=nodeCarries;nodeCarries=function(n,p,v){if(n.kind==='container')return zoneVlans(n).has(String(v));return _ncX0(n,p,v);};
// A zone acts as a trunk when it has several VLANs.
const _eiX0=endInfo;endInfo=function(n,iface,p,port){if(n&&!iface&&n.kind==='container'){const s=zoneVlans(n);return s.size?{set:s,trunk:s.size>1,src:'zone'}:null;}return _eiX0(n,iface,p,port);};
const _itX0=itemTagIds;itemTagIds=function(item,g,p){if(g.kind==='vlan'&&item.kind==='container')return[...zoneVlans(item)];return _itX0(item,g,p);};
const _evX0=explicitVlans;explicitVlans=function(item){if(item.kind==='container')return zoneVlans(item);return _evX0(item);};
// Store a zone's VLAN set in data.vlan and rewrite the "VLAN(s) …" part of its tag text to match.
function writeZoneVlans(z,s){z.data=z.data||{};const tag=z.style.tag||'';const txt=s.size?(s.size>1?'VLANs ':'VLAN ')+compactVlans(s):'';
  if(s.size)z.data.vlan=compactVlans(s);else z.data.vlan=(VLAN_TOK.test(tag)||VLAN_TOK.test(z.label||''))?'none':'';if(!z.data.vlan)delete z.data.vlan;
  if(VLAN_TOK.test(tag))z.style.tag=txt?tag.replace(VLAN_TOK,txt):tag.replace(new RegExp(VLAN_TOK.source+'\\s*·?\\s*','i'),'').trim();}
const _stX0=setTag;setTag=function(item,g,id,on){if(g.kind==='vlan'&&item.kind==='container'){id=String(id);const s=zoneVlans(item);if(on){if(!isMulti(g))s.clear();s.add(id);}else s.delete(id);writeZoneVlans(item,s);return;}return _stX0(item,g,id,on);};
// Zone tag text <-> data sync (as in q_tags.js) using VLAN lists rather than a single id.
syncZoneTags=function(){for(const p of doc.pages)for(const z of p.nodes){if(z.kind!=='container')continue;const tag=z.style.tag||'',dv=z.data?.vlan||'',dc=z.data?.cidr||'';const last=_zSeen.get(z);
  if(last){if(tag!==last.tag){const mv=tag.match(VLAN_TOK),mc=tag.match(/(\d+\.\d+\.\d+\.\d+\/\d+)/);z.data=z.data||{};if(mv)z.data.vlan=compactVlans(parseVlans(mv[1]));if(mc&&cidrOf(mc[1]))z.data.cidr=mc[1];}
    else{if(dv!==last.dv&&VLAN_TOK.test(tag)){const s=parseVlans(dv);z.style.tag=s.size?tag.replace(VLAN_TOK,(s.size>1?'VLANs ':'VLAN ')+compactVlans(s)):tag.replace(new RegExp(VLAN_TOK.source+'\\s*·?\\s*','i'),'').trim();}
      if(dc!==last.dc&&/\d+\.\d+\.\d+\.\d+\/\d+/.test(z.style.tag||''))z.style.tag=(z.style.tag||'').replace(/\d+\.\d+\.\d+\.\d+\/\d+/,dc||'').replace(/\s*·\s*$/,'').trim();}}
  _zSeen.set(z,{tag:z.style.tag||'',dv:z.data?.vlan||'',dc:z.data?.cidr||''});}};
defaultVlanName=function(v){for(const p of doc.pages)for(const z of p.nodes)if(z.kind==='container'&&z.label){const s=zoneVlans(z);if(s.size===1&&s.has(String(v)))return z.label.replace(/\s*\(.*\)$/,'');}return'';};
zoneVlanList=function(p=pg()){const m=new Map();p.nodes.forEach(z=>{if(z.kind!=='container')return;zoneVlans(z).forEach(v=>{if(!m.has(v))m.set(v,z);});});return[...m.entries()].sort((a,b)=>a[0]-b[0]);};
const _svX0=syncVlans;syncVlans=function(){let k=_svX0();const g=vlanGroup();const have=new Set(g.tags.map(t=>String(t.id)));for(const p of doc.pages)for(const z of p.nodes)zoneVlans(z).forEach(v=>{if(!have.has(v)){g.tags.push({id:v,name:defaultVlanName(v),color:'',hidden:false});have.add(v);k++;}});if(k)g.tags.sort((a,b)=>a.id-b.id);return k;};

/* tag chips on zones (top-right, under the zone tag) */
const _nmX0=nodeMarkup;nodeMarkup=function(n,p=pg(),forExport=false){let m=_nmX0(n,p,forExport);if(!m||n.kind!=='container')return m;const ch=chipsSVG(n,p,n.w-8);if(ch)m=m.replace(/<\/g>$/,`<g transform="translate(0 ${n.style.tag?53:37})">${ch}</g></g>`);return m;};

/* ---- multi-highlight: any number of tags/VLANs lit at once ---- */
// Highlighted tags as "group|id" keys; empty means no highlight.
const hlSet=new Set();const hlKey=(g,id)=>g+'|'+id;
function hlList(){return[...hlSet];}
// True when an item carries at least one highlighted tag.
function hlHas(item,p){for(const k of hlSet){const i=k.indexOf('|');const G=groupById(k.slice(0,i));if(G&&itemTagIds(item,G,p).map(String).includes(k.slice(i+1)))return true;}return false;}
function hlChanged(){hlVlan='';hlTag=null;requestRender();renderLegend();updateStatus();if(!sel.size&&propTab.page==='tags')renderProps();}
function toggleHl(g,id){if(id==null||id==='')return;const k=hlKey(g,String(id));hlSet.has(k)?hlSet.delete(k):hlSet.add(k);hlChanged();}
function clearHl(){if(!hlSet.size)return;hlSet.clear();hlChanged();}
// The old single-highlight functions now replace the set with one entry.
setHlVlan=function(v){hlSet.clear();if(v)hlSet.add(hlKey('vlan',String(v)));hlChanged();};
setHlTag=function(g,id){hlSet.clear();if(g&&id)hlSet.add(hlKey(g,String(id)));hlChanged();};
// Fade shapes that carry none of the highlighted tags.
const _nmX1=nodeMarkup;nodeMarkup=function(n,p=pg(),forExport=false){const m=_nmX1(n,p,forExport);if(!m||!hlSet.size||forExport||hlHas(n,p))return m;return`<g opacity="${n.kind==='container'?.35:.16}">${m}</g>`;};
const _emX1=edgeMarkup;edgeMarkup=function(e,p=pg(),forExport=false,z=1,hops=null){if(!hlSet.size||forExport||hlHas(e,p))return _emX1(e,p,forExport,z,hops);return _emX1(Object.assign({},e,{style:Object.assign({},e.style,{opacity:Math.min(e.style.opacity??1,.12)})}),p,forExport,z,hops);};
const _usX1=updateStatus;updateStatus=function(){_usX1.apply(this,arguments);const s=$('#stVlan');if(!s)return;const names=hlList().map(k=>{const i=k.indexOf('|');const G=groupById(k.slice(0,i)),t=G&&tagOf(G,k.slice(i+1));return t?(G.kind==='vlan'?'VLAN '+t.id:t.name):'';}).filter(Boolean);
  const hid=TG().reduce((a,g)=>a+g.tags.filter(t=>t.hidden).length,0);const parts=[];if(names.length)parts.push(`Highlighting ${names.join(' + ')}`);if(hid)parts.push(`${hid} tag${hid>1?'s':''} hidden`);s.textContent=parts.join(' · ');s.hidden=!parts.length;};
/* legend rows: checkbox = shown / hidden; clicking the name adds it to (or removes it from) the highlight */
function setTagHidden(gid,id,hidden){const g=groupById(gid),t=g&&tagOf(g,id);if(!t)return;t.hidden=hidden;if(hidden)hlSet.delete(hlKey(gid,String(id)));commit();requestRender();renderLegend();renderProps();updateStatus();}
// Legend rows gain a checkbox (show / hide the tag) and clicking a name adds it to or removes it
// from the highlight; a "Clear highlight" button appears while anything is lit.
const _rlX0=renderLegend;renderLegend=function(){_rlX0();if(legendEl.hidden)return;
  legendEl.querySelectorAll('button.lrow[data-vl],button.lrow[data-lgt]').forEach(b=>{const[g,id]=b.dataset.vl!=null?['vlan',b.dataset.vl]:b.dataset.lgt.split('|');const G=groupById(g),t=G&&tagOf(G,id);if(!t)return;
    const on=hlSet.has(hlKey(g,String(id)));b.setAttribute('aria-pressed',on);b.style.background=on?'var(--accent-2)':'';b.style.opacity=t.hidden?.5:'';b.title=on?'Click to remove from highlight':'Click to add to highlight';
    const w=document.createElement('div');w.className='lgrow';b.replaceWith(w);const c=document.createElement('input');c.type='checkbox';c.className='lgchk';c.checked=!t.hidden;c.dataset.lgvis=g+'|'+id;c.setAttribute('aria-label',(t.hidden?'Show ':'Hide ')+tagText(G,t));c.title=t.hidden?'Show':'Hide';w.append(c,b);});
  legendEl.querySelectorAll('.lrow[data-vl]').forEach(b=>{if(!b.parentElement.classList.contains('lgrow'))return;});
  if(hlSet.size&&!legendEl.querySelector('[data-hlclear]'))legendEl.insertAdjacentHTML('beforeend',`<button class="btn" data-hlclear style="width:100%;margin-top:6px">Clear highlight (${hlSet.size})</button>`);};
document.addEventListener('click',e=>{const t=e.target;if(!t.closest||!legendEl.contains(t))return;
  if(t.closest('[data-hlclear]')){e.stopPropagation();clearHl();return;}
  if(t.classList.contains('lgchk')){e.stopPropagation();const[g,id]=t.dataset.lgvis.split('|');setTagHidden(g,id,!t.checked);return;}
  const b=t.closest('button.lrow[data-vl],button.lrow[data-lgt]');if(b){e.stopPropagation();const[g,id]=b.dataset.vl!=null?['vlan',b.dataset.vl]:b.dataset.lgt.split('|');toggleHl(g,id);}},true);
/* Tags tab highlight buttons toggle membership too */
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-tghl]');if(!b)return;const row=b.closest('[data-tgrow]');if(!row)return;e.stopPropagation();const[g,id]=row.dataset.tgrow.split('|');toggleHl(g,id);},true);
const _rpX0=renderProps;renderProps=function(){_rpX0.apply(this,arguments);$$('#propBody [data-tgrow]').forEach(r=>{const[g,id]=r.dataset.tgrow.split('|');const b=r.querySelector('[data-tghl]');if(b)b.setAttribute('aria-pressed',hlSet.has(hlKey(g,id)));});};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&hlSet.size&&!document.querySelector('.scrim,.menu,.tsel.open')&&!e.target.closest('input,textarea,select'))clearHl();});
(function(){const vw=MENUS[2][1];MENUS[2][1]=()=>vw().map(x=>x&&x.l==='Clear highlight'?Object.assign({},x,{dis:()=>!hlSet.size,a:clearHl}):x);})();
const hlCSS=document.createElement('style');hlCSS.textContent=`.lgrow{display:flex;align-items:center;gap:2px}.lgrow .lrow{flex:1;min-width:0}.lgchk{width:15px;height:15px;margin:0 2px 0 6px;accent-color:var(--accent);flex:none;cursor:pointer}`;document.head.appendChild(hlCSS);
/* the hidden-state cache must follow the document, not just redraws (export right after hiding read stale results) */
let _hidKey=null;const _thX0=tagHidden;tagHidden=function(item,p){if(_hidKey!==hist.cur){_hidMemo=null;_hidKey=hist.cur;}return _thX0(item,p);};
