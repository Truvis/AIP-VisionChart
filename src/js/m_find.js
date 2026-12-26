/*
 * m_find.js — find & replace across labels, table cells, zone tags, interface fields and every
 * data field, with a preview of each change
 *
 * Replaces the find functions from f_ui.js and j_more.js. Every searchable string on an item is
 * described once by itemFields() as { f: field id, v: value, set(v) }, so searching, previewing
 * and replacing all go through the same list and a replacement can never touch anything the
 * preview did not show.
 */
/* ---------- find & replace across labels AND item data ---------- */
// Display names for field ids; unknown data keys are shown with their key, prettified.
const FIELD_NAMES={label:'Label',cell:'Table cell',tag:'Zone tag',host:'Hostname',ip:'IP address',gateway:'Gateway',dns:'DNS servers',mac:'MAC address',vlan:'VLAN',cidr:'Subnet (CIDR)',dhcp:'DHCP range',nat:'NAT / public IP',
  addr:'Addressing',iface:'Interface',ports:'Ports / services',os:'OS / version',owner:'Owner',notes:'Notes',attack:'ATT&CK techniques',url:'URL',proto:'Protocol / port',sport:'Source port label',tport:'Target port label',crit:'Criticality',zone:'Zone',if_name:'Interface name',if_ip:'Interface IP',if_vlan:'Interface VLAN',if_vlans:'Interface allowed VLANs',if_mac:'Interface MAC',if_note:'Interface note',value:'Value',custom:'Custom fields',hw:'Hardware',services:'Services',apps:'Apps',ssids:'Wi-Fi networks',pools:'Storage pools',port_label:'Port label',port_vlan:'Port VLANs'};
// Data keys never searched: page links and the interfaces a connector ends on (internal ids), and the STRIDE flags.
const FIND_SKIP=new Set(['link','stride','sif','tif']);
// Fields with a fixed choice of values. A replacement has to be one of them, or the field would hold something nobody can pick.
const FIND_PICK={crit:()=>['','low','medium','high','critical'],addr:()=>['','static','dhcp','reserved'],gkind:()=>HL_GKIND.map(x=>x[0]),expose:()=>HL_EXPOSE.map(x=>x[0]),status:()=>HL_STATUS.map(x=>x[0]),medium:()=>HL_MEDIA.map(x=>x[0]),speed:()=>['',...HL_SPEEDS],role:()=>HL_ROLES.map(x=>x[0]),bond:()=>['','2','3','4','5','6','7','8']};
// Fields that must hold an IPv4 address; a replacement that breaks one is flagged in red.
const NET_ADDR=new Set(['ip','gateway','nat','cidr','if_ip']);
const fieldName=f=>FIELD_NAMES[f]||f.replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase());
/* every searchable string on one item → [{f, get, set}] */
// Every searchable string on a node or edge: label, table cells (with their R1C1 position), a
// zone's tag, interface fields, port labels and VLANs, each data value that is a string or a number, custom fields, and the
// texts in the homelab lists (hardware, services, apps, Wi-Fi, pools). A number field stays a number after replacement when the
// new text is numeric.
function itemFields(it,isEdge){const out=[];
  out.push({f:'label',lab:true,v:it.label??'',set:v=>{it.label=v;}});
  if(!isEdge&&it.cells)it.cells.forEach((row,r)=>row.forEach((c,ci)=>out.push({f:'cell',lab:true,v:c??'',at:`R${r+1}C${ci+1}`,set:v=>{it.cells[r][ci]=v;}})));
  if(!isEdge&&it.kind==='container'&&it.style&&it.style.tag!=null)out.push({f:'tag',v:it.style.tag,set:v=>{it.style.tag=v;}});
  if(!isEdge)for(const i of it.ifaces||[])for(const[k,f]of[['name','if_name'],['ip','if_ip'],['vlan','if_vlan'],['vlans','if_vlans'],['mac','if_mac'],['note','if_note']])if(i[k])out.push({f,v:String(i[k]),at:i.name||'',set:x=>{i[k]=x;}});
  if(!isEdge)for(const[id,q]of Object.entries(it.portInfo||{}))for(const[k,f]of[['label','port_label'],['untagged','port_vlan'],['tagged','port_vlan']])if(q[k])out.push({f,v:String(q[k]),at:id+(k==='label'?'':' '+k),set:x=>{q[k]=x;}});
  (Array.isArray(it.data?.custom)?it.data.custom:[]).forEach((r,i)=>[1,0].forEach(c=>{if(r[c])out.push({f:'custom',v:String(r[c]),at:c?String(r[0]||''):'name '+(i+1),n:i,set:x=>{r[c]=x;}});}));
  for(const f of Object.keys(HL_LISTS)){const walk=(o,at,put)=>{if(typeof o==='string'){if(o)out.push({f,v:o,at,n:out.length,set:put});}else if(Array.isArray(o))o.forEach((x,i)=>walk(x,at,v=>{o[i]=v;}));else if(o&&typeof o==='object')for(const k of Object.keys(o)){const n0=out.length;walk(o[k],String(o.name||o.label||at),v=>{o[k]=v;});if(k==='pct'&&out.length>n0)out[n0].ok=v=>v.trim()!==''&&+v>=0&&+v<=100;}};if(it.data&&it.data[f])walk(it.data[f],'',()=>{});}
  for(const[k,v]of Object.entries(it.data||{})){if(FIND_SKIP.has(k)||v==null||typeof v==='object'||typeof v==='boolean')continue;
    out.push({f:k,v:String(v),num:typeof v==='number',set:x=>{it.data[k]=(typeof v==='number'&&x.trim()!==''&&!isNaN(+x))?+x:x;}});}
  return out;}
// The fields that occur anywhere in the document, for the "field" filter (known fields first).
function dataKeysInUse(){const s=new Set();for(const p of doc.pages)for(const[l,e]of[[p.nodes,false],[p.edges,true]])for(const it of l)for(const f of itemFields(it,e))if(!f.lab)s.add(f.f);
  const order=Object.keys(FIELD_NAMES);return[...s].sort((a,b)=>(order.indexOf(a)+1||99)-(order.indexOf(b)+1||99)||a.localeCompare(b));}
// The search pattern: literal text (escaped) unless Regex is ticked; Whole value anchors it to the
// entire value; case-insensitive unless Match case is ticked. Always global, so replace changes
// every occurrence within a value.
function findRegex(q,o){if(!q)return null;let src=o.regex?q:q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');if(o.whole)src=`^(?:${src})$`;return new RegExp(src,o.cs?'g':'gi');}
/* all matches for the options → rows {pi,item,isEdge,fld,before,after} */
// All matches for the options, as preview rows { page, item, field, before, after }. Options: scope
// (this page, all pages, selection), where (labels, data or both), a single field, skip locked
// items. The key identifies a row so the user can untick it. rows.fixed counts fields with a fixed choice that a replacement
// does not fit and which therefore stay as they are.
function findAll(q,repl,o){const re=findRegex(q,o);if(!re)return[];const rows=[];
  const pages=o.scope==='all'?doc.pages:[pg()];
  for(const p of pages){const pi=doc.pages.indexOf(p);const only=o.scope==='sel'?new Set(sel):null;
    const scan=(it,isEdge)=>{if(only&&!only.has(it.id))return;if(it.locked&&o.skipLocked)return;
      for(const fld of itemFields(it,isEdge)){if(o.field&&o.field!=='*'){if(fld.f!==o.field)continue;}
        else if(o.where==='labels'&&!fld.lab)continue;else if(o.where==='data'&&fld.lab)continue;
        const s=String(fld.v);re.lastIndex=0;if(!re.test(s))continue;re.lastIndex=0;
        let after=s;if(repl!=null){try{after=s.replace(re,o.regex?repl:()=>repl);}catch(_){after=s;}
          if(fld.ok&&after!==s&&!fld.ok(after)){rows.fixed=(rows.fixed||0)+1;continue;}
          const pick=FIND_PICK[fld.f]&&FIND_PICK[fld.f]();if(pick&&after!==s&&pick.includes(s)){const to=pick.find(v=>v.toLowerCase()===after.trim().toLowerCase());if(to===undefined){rows.fixed=(rows.fixed||0)+1;continue;}after=to;}}
        rows.push({pi,item:it,isEdge,fld,before:s,after,key:`${pi}|${it.id}|${fld.f}|${fld.at||''}|${fld.n??''}`});}};
    p.nodes.forEach(n=>scan(n,false));p.edges.forEach(e=>scan(e,true));}
  return rows;}
// Readable name for a preview row (connectors show "source → target").
function itemName(it,isEdge,p){if(isEdge){const nm=id=>{const n=p.nodes.find(x=>x.id===id);return n?(n.label||n.data?.host||kindName(n)):'·';};return `${nm(it.s.id)} → ${nm(it.t.id)}`;}
  return it.label||it.data?.host||kindName(it);}
// True when an entry of an address field would no longer be an IPv4 or IPv6 address.
function badAddr(f,v){return(f==='dns'||NET_ADDR.has(f))&&ipParts(v).some(({t})=>!ipv4(t)&&!isIPv6(t));}
// Show a match: switch page, select it, bring it into the middle (connectors with their label) at a size at which it can
// be read, and open the Data tab when the match is in a data field and there is room beside the drawing.
function focusItem(r){if(doc.active!==r.pi)switchPage(r.pi);selectOnly([r.item.id]);
  if(!r.fld.lab&&innerWidth>900){propTab[r.isEdge?'edge':'node']='data';openPanel('props');renderProps();}
  let b=r.item;if(r.isEdge){const q=pointAt(edgeGeom(r.item).pts,r.item.labelPos??.5);b={x:q.x,y:q.y,w:0,h:0};}
  // A view that is close enough keeps its zoom. What is larger than the canvas is shown whole.
  const v=pg().view,s=svg.getBoundingClientRect(),whole=Math.min((s.width-60)/Math.max(b.w,1),(s.height-140)/Math.max(b.h,1));if(v.z<.8)v.z=1;v.z=clamp(Math.min(v.z,whole),.1,6);centerOn(b);}

/* toolbar search box: every label, table cell, zone tag and data value */
// Upper and lower case and accents make no difference: "zurich" finds "Zürich".
const foldText=s=>{s=String(s).toLowerCase();return/[^\x00-\x7f]/.test(s)?s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase():s;};
// Ways to ask for an address: a subnet finds the devices in it, an IPv6 address or a MAC is found in any notation.
function addrQuery(q){const mac=/^([0-9a-f]{2}[:-]){2,5}[0-9a-f]{2}$|^([0-9a-f]{4}\.){1,2}[0-9a-f]{4}$/i.test(q)&&q.replace(/[^0-9a-f]/gi,'').toLowerCase(),a=ipv4(q)||ipv6(q),net=a&&a.p!=null&&a.p<(a.g?128:32)?a:null,six=a&&a.g&&!net?a.str:'',one=a&&!a.g&&!net?a.n:null;if(!mac&&!net&&!six&&one==null)return null;
  return(n,fs)=>{if(mac&&fs.some(f=>(f.f==='mac'||f.f==='if_mac')&&String(f.v).replace(/[^0-9a-f]/gi,'').toLowerCase().includes(mac)))return true;if(mac||n.kind==='container')return false;
    const first=net&&!net.g?subnetInfo(net):null;   // a range counts if any address of it is meant
    return addrsOf(n).ok.some(({ip,to})=>six?ip.str===six:one!=null?to!=null&&one>=ip.n&&one<=to:!ip.g===!net.g&&(net.g?inNet6(ip,net):inNet(ip,net)||to!=null&&ip.n<=first.broadcast&&to>=first.network));};}
// Everything on page p that matches: any field of shapes and connectors, the shape type, or an address. The best
// match comes first. byWord: also items that have all the words, wherever they stand.
findMatches=function(q,p=pg(),byWord=false){q=foldText(String(q||'').trim());if(!q)return[];const out=[],loose=[],words=q.split(/\s+/),addr=addrQuery(q);
  for(const[list,isEdge]of[[p.nodes,false],[p.edges,true]])for(const it of list){const fs=itemFields(it,isEdge),T=fs.map(f=>foldText(f.v));if(!isEdge&&it.type)T.push(foldText(it.type));
      const text=T.some(t=>t.includes(q)),net=!isEdge&&addr&&addr(it,fs);if(!text&&!net){if(byWord&&words.every(w=>T.some(t=>t.includes(w))))loose.push(it);continue;}
      /* rank: exact value on the item's own address/host/label first, then other exact values, then partial matches; zones and lines after shapes */
      const own=fs.some((f,k)=>['ip','host','label','if_ip','if_name'].includes(f.f)&&T[k].split('/')[0]===q.split('/')[0]),ex=T.includes(q);
      out.push({it,score:(own?0:ex||net&&!text?1:2)+(isEdge?.6:it.kind==='container'?.5:0)});}
  return[...out.sort((a,b)=>a.score-b.score).map(x=>x.it),...loose];};
// The page the search began on comes first, then the pages after it. When the text as a whole is nowhere, items with
// all of its words count. back: the previous match.
let findHome=0;
function findPages(q,byWord=false){const n=doc.pages.length,rows=[];for(let k=0;k<n;k++){const pi=(findHome+k)%n;for(const item of findMatches(q,doc.pages[pi],byWord))rows.push({pi,item});}return rows.length||byWord||!/\S\s+\S/.test(q)?rows:findPages(q,true);}
findNext=function(q,back){if(findIdx<0||findHome>=doc.pages.length)findHome=doc.active;const m=findPages(q);if(!m.length){toast('No matches');return;}findIdx=findIdx<0?(back?m.length-1:0):((findIdx+(back?-1:1))%m.length+m.length)%m.length;const{pi,item}=m[findIdx],other=pi!==doc.active;
  focusItem({pi,item,isEdge:!!item.s,fld:{lab:true}});toast(`Match ${findIdx+1} of ${m.length}`+(other||pi!==findHome?` · on “${doc.pages[pi].name}”`:''));};

/* ---------- hits while typing: a short list below the box, chosen with the arrow keys or the mouse ---------- */
// The input is a combobox and the list its listbox (WAI-ARIA): the focus stays in the input.
const HITS=8,hitsEl=document.createElement('div');hitsEl.id='findHits';hitsEl.hidden=true;$('#findBox').appendChild(hitsEl);
for(const[k,v]of Object.entries({role:'combobox','aria-autocomplete':'list','aria-expanded':'false','aria-controls':'findList',autocomplete:'off'}))$('#find').setAttribute(k,v);
let hitRows=[],hitAt=-1,hitT=0;
// The field of a hit that holds the text, as "IP address 10.0.20.5"; the value is left out where it is the name in the list.
function hitField(it,isEdge,q){const t=foldText(q.trim()),F=itemFields(it,isEdge).filter(f=>String(f.v).trim()),T=F.map(f=>foldText(f.v)),k=T.indexOf(t)>=0?T.indexOf(t):T.findIndex(v=>v.includes(t));
  // An address in another notation, a subnet, a tag, the type of the shape, or several words in different fields.
  const f=F[k]||F.find(f=>addrQuery(t)&&(NET_ADDR.has(f.f)||/mac$/.test(f.f)))||(foldText(it.type).includes(t)?null:F.find(f=>foldText(f.v).includes(t.split(/\s+/)[0])));
  if(!f)return foldText(it.type).includes(t)?'Type':'Tag';const v=String(f.v).replace(/\s+/g,' ').trim();return fieldName(f.f)+(f.f==='label'&&!isEdge?'':' '+(v.length>48?v.slice(0,47)+'…':v));}
function hideHits(){clearTimeout(hitT);hitsEl.hidden=true;hitRows=[];hitAt=-1;const i=$('#find');i.setAttribute('aria-expanded','false');i.removeAttribute('aria-activedescendant');}
function showHits(){const q=$('#find').value;if(!q.trim()||document.activeElement!==$('#find')){hideHits();return;}
  findHome=doc.active;hitRows=findPages(q);hitAt=-1;$('#find').removeAttribute('aria-activedescendant');const n=hitRows.length;
  hitsEl.innerHTML=`<div role="listbox" id="findList" aria-label="Hits">${hitRows.slice(0,HITS).map(({pi,item},k)=>{const e=!!item.s,p=doc.pages[pi];return`<div role="option" id="fh${k}" data-hit="${k}" aria-selected="false"><b>${esc(itemName(item,e,p).split('\n')[0])}</b><span class="hp">${esc(p.name)}</span><span class="hf">${esc(hitField(item,e,q))}</span></div>`;}).join('')}</div>${n>HITS?`<p>${n-HITS} more. Enter goes from one to the next.</p>`:n?'':'<p>Nothing found on any page.</p>'}`;
  hitsEl.hidden=false;$('#find').setAttribute('aria-expanded',String(n>0));say(n?`${n} ${n===1?'hit':'hits'}`:'Nothing found');}
function markHit(k){const L=[...hitsEl.querySelectorAll('[data-hit]')];if(!L.length)return;hitAt=(k+L.length)%L.length;L.forEach((o,i)=>o.setAttribute('aria-selected',String(i===hitAt)));L[hitAt].scrollIntoView({block:'nearest'});$('#find').setAttribute('aria-activedescendant',L[hitAt].id);}
function goHit(k){const r=hitRows[k],n=hitRows.length;if(!r)return;findIdx=k;hideHits();focusItem({pi:r.pi,item:r.item,isEdge:!!r.item.s,fld:{lab:true}});toast(`Match ${k+1} of ${n}`);}
$('#find').addEventListener('input',()=>{clearTimeout(hitT);hitT=setTimeout(showHits,90);});
$('#find').addEventListener('blur',hideHits);markOnFocus($('#find'));
// On the box and in the capture phase, so that a chosen hit wins over "Enter: next match" of the input.
$('#findBox').addEventListener('keydown',e=>{const open=!hitsEl.hidden;if(e.key==='Enter'){if(open&&hitAt>=0){e.preventDefault();e.stopPropagation();goHit(hitAt);}else hideHits();}
  else if((e.key==='ArrowDown'||e.key==='ArrowUp')&&$('#find').value.trim()){e.preventDefault();e.stopPropagation();if(!open)showHits();markHit(hitAt<0&&e.key==='ArrowUp'?-1:hitAt+(e.key==='ArrowDown'?1:-1));}
  else if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();hideHits();}},true);
hitsEl.addEventListener('mousedown',e=>e.preventDefault());   // the input keeps the focus, and the list stays until the click
hitsEl.addEventListener('click',e=>{const o=e.target.closest('[data-hit]');if(o)goHit(+o.dataset.hit);});

// Find & replace dialog. Options persist between sessions (localStorage patchbay.find). Preview
// lists every change (up to 500 rows) with a checkbox to exclude it and highlights replacements
// that would leave an invalid address; clicking a row shows the item. Replace applies the ticked
// changes as one undo step and suggests the network report if any address became invalid.
openFind=function(){const keys=dataKeysInUse();const o0=(()=>{try{return JSON.parse(LS.get('patchbay.find')||'{}')}catch(_){return{}}})();
  const d=openDialog('Find & replace',`<div class="row2"><div class="fld"><span>Find</span><input id="findD" type="text" class="mono" placeholder="10.10.20. · nas01 · T1059" aria-label="Find"></div><div class="fld"><span>Replace with</span><input id="replD" type="text" class="mono" placeholder="Empty = remove the matched text" aria-label="Replace with"></div></div>
  <div class="row2"><div class="fld"><span>Search in</span><div class="seg" id="fWhere" role="group" aria-label="Search in"><button data-w="all">Labels &amp; data</button><button data-w="labels">Labels</button><button data-w="data">Data</button></div></div>
   <div class="fld"><span>Field</span><select id="fField" aria-label="Field"><option value="*">Any field</option><option value="label">Label</option><option value="cell">Table cell</option>${keys.map(k=>`<option value="${esc(k)}">${esc(fieldName(k))}</option>`).join('')}</select></div></div>
  <div class="row2"><div class="fld"><span>Scope</span><select id="fScope" aria-label="Scope"><option value="page">This page</option><option value="all">All pages</option><option value="sel">Selected items</option></select></div>
   <div class="fld"><span>Options</span><div style="display:flex;flex-wrap:wrap;gap:4px 12px"><label class="chk"><input type="checkbox" id="replCase"> Match case</label><label class="chk"><input type="checkbox" id="fWhole"> Whole value</label><label class="chk"><input type="checkbox" id="fRegex"> Regex</label><label class="chk"><input type="checkbox" id="fLocked"> Skip locked</label></div></div></div>
  <p class="muted" style="margin:0" id="findMsg" role="status">Searches labels, table cells, zone tags and every data field (hostname, IP, gateway, DNS, MAC, VLAN, CIDR, DHCP, NAT, ports, owner, notes, ATT&amp;CK…) on shapes and connectors. Regex replacements can use $1, $2. One undo reverts a whole replace.</p>
  <div id="fPrev" style="max-height:38vh;overflow:auto"></div>`,
  `<button class="btn" data-x>Close</button><button class="btn" id="findPrev">Preview</button><button class="btn" id="replGo">Replace all</button><button class="btn primary" id="findGo">Find next</button>`);
  const i=$('#findD'),r=$('#replD');let where=o0.where||'all',excluded=new Set(),fi=-1;
  $('#fScope').value=o0.scope||'page';$('#replCase').checked=!!o0.cs;$('#fWhole').checked=!!o0.whole;$('#fRegex').checked=!!o0.regex;$('#fLocked').checked=!!o0.skipLocked;
  if(o0.field&&[...$('#fField').options].some(x=>x.value===o0.field))$('#fField').value=o0.field;
  if(sel.size&&!o0.scope)$('#fScope').value='page';
  const segSync=()=>{$$('#fWhere button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.w===where));$('#fWhere').style.opacity=$('#fField').value==='*'?1:.45;};segSync();
  const opts=()=>{const o={where,field:$('#fField').value,scope:$('#fScope').value,cs:$('#replCase').checked,whole:$('#fWhole').checked,regex:$('#fRegex').checked,skipLocked:$('#fLocked').checked};LS.set('patchbay.find',JSON.stringify(o));return o;};
  const valid=()=>{try{findRegex(i.value||'x',opts());return true;}catch(err){$('#findMsg').textContent='Invalid regular expression: '+err.message;$('#fPrev').innerHTML='';return false;}};
  const stay=n=>n?` ${n} field${n>1?'s':''} with a fixed choice (Criticality, Status…) stay${n>1?'':'s'} as ${n>1?'they are':'it is'}.`:'';
  // A list of hits, until it is about replacing (Preview, or something typed in Replace with): then what a replacement would do.
  let replacing=false;const preview=()=>{if(!i.value){$('#fPrev').innerHTML='';return;}if(!valid())return;const hits=!replacing&&!r.value,rows=findAll(i.value,hits?null:r.value,opts());fi=-1;
    if(!rows.length){$('#findMsg').textContent=rows.fixed?'Nothing to replace.'+stay(rows.fixed):'No matches.';$('#fPrev').innerHTML='';return;}
    const bad=rows.filter(x=>x.after!==x.before&&badAddr(x.fld.f,x.after)).length;
    $('#findMsg').innerHTML=`${rows.length} match${rows.length>1?'es':''} in ${new Set(rows.map(x=>x.item.id)).size} item${rows.length>1?'s':''}.${hits?' Click a row to go there.':' Untick a row to leave it alone.'}${stay(rows.fixed)}${bad?` <b style="color:var(--danger)">${bad} replacement${bad>1?'s':''} would leave an invalid address.</b>`:''}`;
    $('#fPrev').innerHTML=`<table><thead><tr>${hits?'':'<th></th>'}${opts().scope==='all'?'<th>Page</th>':''}<th>Item</th><th>Field</th>${hits?'<th>Value</th>':'<th>Before</th><th>After</th>'}</tr></thead><tbody>${rows.slice(0,500).map((x,k)=>`<tr data-fr="${k}" tabindex="0" style="cursor:pointer">${hits?'':`<td><input type="checkbox" data-key="${esc(x.key)}" ${excluded.has(x.key)?'':'checked'} aria-label="Include"></td>`}${opts().scope==='all'?`<td>${esc(doc.pages[x.pi].name)}</td>`:''}<td>${esc(itemName(x.item,x.isEdge,doc.pages[x.pi]))}</td><td>${esc(fieldName(x.fld.f))}${x.fld.at?' '+esc(x.fld.at):''}</td><td class="mono">${esc(x.before)}</td>${hits?'':`<td class="mono"${badAddr(x.fld.f,x.after)&&x.after!==x.before?' style="color:var(--danger)" title="Not a valid address"':''}>${x.after===''?'<span class="muted">(empty)</span>':esc(x.after)}</td>`}</tr>`).join('')}</tbody></table>${rows.length>500?`<p class="muted">Showing 500 of ${rows.length}.</p>`:''}`;
    $$('#fPrev input[data-key]').forEach(cb=>cb.onchange=()=>{cb.checked?excluded.delete(cb.dataset.key):excluded.add(cb.dataset.key);});
    // Where the dialog covers the drawing, it makes way for the hit.
    $$('#fPrev tr[data-fr]').forEach(tr=>{tr.onclick=e=>{if(e.target.closest('input'))return;if(innerWidth<=900)closeDialog();focusItem(rows[+tr.dataset.fr]);};tr.onkeydown=e=>{if(e.key==='Enter'&&e.target===tr){e.preventDefault();tr.click();}};});};
  [i,r].forEach(x=>x.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter')$('#findGo').click();if(e.key==='Escape')closeDialog();}));
  r.addEventListener('input',()=>{replacing=true;if($('#fPrev').innerHTML)preview();});let typed=0;i.addEventListener('input',()=>{fi=-1;clearTimeout(typed);typed=setTimeout(()=>{if(i.isConnected)preview();},120);});
  $$('#fWhere button').forEach(b=>b.onclick=()=>{where=b.dataset.w;segSync();if($('#fPrev').innerHTML)preview();});
  ['#fField','#fScope','#replCase','#fWhole','#fRegex','#fLocked'].forEach(s=>$(s).addEventListener('change',()=>{segSync();if($('#fPrev').innerHTML||i.value)preview();}));
  $('#findPrev').onclick=()=>{replacing=true;preview();};
  $('#findGo').onclick=()=>{if(!i.value||!valid())return;const rows=findAll(i.value,null,opts());const items=[];const seen=new Set();for(const x of rows){const k=x.pi+'|'+x.item.id;if(!seen.has(k)){seen.add(k);items.push(x);}}
    if(!items.length){$('#findMsg').textContent='No matches.';return;}fi=(fi+1)%items.length;focusItem(items[fi]);$('#findMsg').textContent=`Match ${fi+1} of ${items.length} (${fieldName(items[fi].fld.f)}: ${items[fi].before})`;};
  $('#replGo').onclick=()=>{if(!i.value||!valid())return;const all=findAll(i.value,r.value,opts()),rows=all.filter(x=>!excluded.has(x.key)&&x.after!==x.before);
    if(!rows.length){$('#findMsg').textContent='Nothing to replace.'+stay(all.fixed);toast('No matches');return;}
    rows.forEach(x=>x.fld.set(x.after));const bad=rows.filter(x=>badAddr(x.fld.f,x.after)).length;
    commit();refreshAll();excluded.clear();$('#fPrev').innerHTML='';
    const items=new Set(rows.map(x=>x.pi+'|'+x.item.id)).size;$('#findMsg').innerHTML=`Replaced ${rows.length} value${rows.length>1?'s':''} in ${items} item${items>1?'s':''}. Ctrl+Z undoes it.${stay(all.fixed)}${bad?` <b style="color:var(--danger)">${bad} now hold an invalid address — run Reports → Network report.</b>`:''}`;
    toast(`Replaced ${rows.length}`);};
  i.value=$('#find')?.value||'';i.focus();i.select();if(i.value)preview();};
