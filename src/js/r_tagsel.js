/*
 * r_tagsel.js — tag dropdowns: one searchable dropdown per tag group, multi- or single-select
 *
 * Replaces the chip pickers from q_tags.js in the three places tags are edited (toolbar popover,
 * right-click dialog, inspector) with a combobox per group: the closed state shows up to three
 * chips; the open state lists the group's tags with checkmarks, a filter box, and "Create …" when
 * the typed text matches nothing. It follows the ARIA combobox pattern (aria-activedescendant on
 * the filter box) and is fully keyboard operable.
 */
/* ============================== TAG DROPDOWNS (multi- or single-select per group) ============================== */
// Groups allow several tags per item unless multi is false.
const isMulti=g=>g.multi!==false;
/* single-choice groups: picking a tag replaces the item's other tags in that group */
const _ttS0=toggleTag;toggleTag=function(gid,id){const g=groupById(gid);if(!g||isMulti(g))return _ttS0(gid,id);const T=tagTargets();if(!T.length)return;const all=T.every(it=>hasTag(it,g,id));
  T.forEach(it=>{if(all)setTag(it,g,id,false);else{g.tags.forEach(t=>{if(String(t.id)!==String(id)&&hasTag(it,g,t.id))setTag(it,g,t.id,false);});setTag(it,g,id,true);}});
  commit();requestRender();renderProps();if(popState&&popState.pop==='tags')renderPop();toast(`${all?'Cleared':'Set'} ${g.name} ${all?'on':'to “'+tagText(g,tagOf(g,id))+'” for'} ${T.length} item${T.length>1?'s':''}`);};
// Remove every tag of a group from the selection.
function clearGroup(gid){const g=groupById(gid);const T=tagTargets();if(!g||!T.length)return;let k=0;T.forEach(it=>g.tags.forEach(t=>{if(hasTag(it,g,t.id)){setTag(it,g,t.id,false);k++;}}));if(k){commit();requestRender();renderProps();if(popState&&popState.pop==='tags')renderPop();}}
// The open dropdown { gid, where, q: filter text, active: highlighted option index }, or null.
// Only one is open at a time.
let tselOpen=null;   // {gid,where,q,active}
const tselLab=(g,t)=>g.kind==='vlan'?(t.name?`${t.id} ${t.name}`:`VLAN ${t.id}`):(t.name||'(unnamed)');
// Per tag: on (all selected items), mixed (some), off, or inh (VLAN inherited by every selected
// item from its zone or interfaces rather than set on it).
function tselStates(g){const T=tagTargets(),p=pg();return g.tags.map(t=>{const n=T.filter(it=>hasTag(it,g,t.id)).length;const inh=g.kind==='vlan'&&!n&&T.length&&T.every(it=>itemTagIds(it,g,p).includes(String(t.id)));
  return{t,state:n===0?(inh?'inh':'off'):n===T.length?'on':'mixed'};});}
const CARET='<svg class="tsel-caret" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';
function tagSelectHTML(g,where){const st=tselStates(g);const on=st.filter(s=>s.state!=='off');const open=!!(tselOpen&&tselOpen.gid===g.id&&tselOpen.where===where);const q=open?(tselOpen.q||''):'';const ql=q.toLowerCase();
  const chip=s=>`<span class="tsel-chip${s.state==='on'?'':' '+s.state}" style="--c:${tagColor(g,s.t)}"><i></i>${esc(tselLab(g,s.t))}</span>`;
  const sum=on.length?on.slice(0,3).map(chip).join('')+(on.length>3?`<span class="tsel-more">+${on.length-3}</span>`:''):`<span class="tsel-ph">${tagTargets().length?(isMulti(g)?'Choose…':'None'):'Select items to tag'}</span>`;
  let pop='';if(open){const filt=st.filter(s=>!ql||tselLab(g,s.t).toLowerCase().includes(ql)||String(s.t.id)===q.trim());
    const exact=q.trim()&&st.some(s=>tselLab(g,s.t).toLowerCase()===ql.trim()||s.t.name.toLowerCase()===ql.trim()||(g.kind==='vlan'&&String(s.t.id)===(q.trim().match(/^(?:vlan\s*)?(\d+)/i)||[])[1]));
    const opts=filt.map(s=>`<div role="option" class="tsel-opt" id="tso-${esc(where)}-${esc(g.id)}-${esc(String(s.t.id))}" data-tg="${esc(g.id)}|${esc(String(s.t.id))}" data-state="${s.state}" aria-selected="${s.state==='on'}"><span class="tsel-box ${isMulti(g)?'cb':'rb'}" aria-hidden="true"></span><i style="background:${tagColor(g,s.t)}"></i><span class="tsel-name">${esc(tselLab(g,s.t))}</span>${s.state==='inh'?'<span class="tsel-note">from zone</span>':s.state==='mixed'?'<span class="tsel-note">some</span>':''}</div>`);
    if(q.trim()&&!exact&&(g.kind!=='vlan'||/^(?:vlan\s*)?\d{1,4}\b/i.test(q.trim())))opts.push(`<div role="option" class="tsel-opt tsel-new" id="tso-${esc(where)}-${esc(g.id)}-new" data-tselnew="${esc(g.id)}" aria-selected="false"><span class="tsel-plus" aria-hidden="true">+</span><span class="tsel-name">Create “${esc(q.trim())}”</span></div>`);
    const act=Math.max(0,Math.min(tselOpen.active||0,opts.length-1));
    pop=`<div class="tsel-pop"><input type="text" class="tsel-q" data-tselq="${esc(g.id)}" value="${esc(q)}" placeholder="${g.kind==='vlan'?'Search, or type 30 Guests to add':'Search or create…'}" aria-label="Search ${esc(g.name)}" role="combobox" aria-expanded="true" aria-controls="tsl-${esc(where)}-${esc(g.id)}" aria-activedescendant="${opts.length?(opts[act].match(/id="([^"]+)"/)||[])[1]:''}" autocomplete="off">
      <div class="tsel-opts" role="listbox" id="tsl-${esc(where)}-${esc(g.id)}" aria-multiselectable="${isMulti(g)}" aria-label="${esc(g.name)}">${opts.map((o,i)=>i===act?o.replace('class="tsel-opt','class="tsel-opt act'):o).join('')||`<p class="muted tsel-empty">${g.tags.length?'No match':'No tags yet. Type a name to create one.'}</p>`}</div>
      <div class="tsel-foot"><span class="muted">${isMulti(g)?'Pick as many as you like':'One per item'}</span>${on.length?`<button type="button" class="tsel-clear" data-tselclear="${esc(g.id)}">Clear</button>`:''}</div></div>`;}
  return`<div class="tsel${open?' open':''}" data-tsel="${esc(g.id)}" data-where="${esc(where)}"><button type="button" class="tsel-btn" data-tseltog="${esc(g.id)}" aria-haspopup="listbox" aria-expanded="${open}" aria-label="${esc(g.name)}: ${esc(on.length?on.map(s=>tselLab(g,s.t)).join(', '):(tagTargets().length?(isMulti(g)?'Choose…':'None'):'Select items to tag'))}"${tagTargets().length?'':' disabled'}><span class="tsel-sum">${sum}</span>${CARET}</button>${pop}</div>`;}
/* the three places tags are edited */
tagPickerHTML=function(where='pop'){syncVlans();return TG().map(g=>`<div class="tgp"><div class="ph">${esc(g.name)}${isMulti(g)?'':' <span class="muted">· one each</span>'}</div>${tagSelectHTML(g,where)}</div>`).join('')+`<div class="tgfoot"><button class="btn" data-tggroup>+ New tag group</button><button class="btn" data-tgmanage>Manage…</button></div>`;};
// The VLANs of a cable have a field of their own under Connection; the list of all VLANs is among its further fields (hl_model.js).
itemTagsSection=function(){syncVlans();const cables=!selNodes().length;return`<div class="sec" id="tagSec"><h4>${cables?'Tags':'Tags &amp; VLANs'}</h4>${TG().filter(g=>!cables||g.kind!=='vlan').map(g=>`<div class="fld"><span>${esc(g.name)}</span>${tagSelectHTML(g,'props')}</div>`).join('')}<button class="btn" data-tgmanage2 style="width:100%">Manage tag groups…</button></div>`;};
const _rpS0=renderPop;renderPop=function(){if(popState&&popState.pop==='tags'){popEl.innerHTML=tagPickerHTML('pop');popEl.hidden=false;positionPop();return;}return _rpS0.apply(this,arguments);};
openTagDialog=function(){const d=openDialog('Tags & VLANs',`<div id="tgDlg">${tagPickerHTML('dlg')}</div>`,`<button class="btn primary" data-x>Done</button>`,'sm');
  d.addEventListener('click',e=>{const root=d.querySelector('#tgDlg');if(root&&root.contains(e.target)&&!e.target.closest('.tsel')&&tagPickerClick(e,root))root.innerHTML=tagPickerHTML('dlg');});};
// Re-render one dropdown in place (the inspector and popover are otherwise rebuilt wholesale),
// optionally returning focus to its filter box.
function refreshTsel(where,gid,focusQ){const sel_=`.tsel[data-tsel="${CSS.escape(gid)}"][data-where="${CSS.escape(where)}"]`;const el=document.querySelector(sel_);const g=groupById(gid);if(el&&g){el.outerHTML=tagSelectHTML(g,where);}
  const now=document.querySelector(sel_);if(!now)return;if(focusQ){const q=now.querySelector('.tsel-q');if(q){q.focus({preventScroll:true});const n=q.value.length;q.setSelectionRange(n,n);}}else now.querySelector('.tsel-btn')?.focus({preventScroll:true});
  now.querySelector('.tsel-opt.act')?.scrollIntoView({block:'nearest'});}
function refreshAllTsel(){const dlg=document.querySelector('#tgDlg');if(dlg)dlg.innerHTML=tagPickerHTML('dlg');}
function closeTsel(focusBtn){if(!tselOpen)return;const o=tselOpen;tselOpen=null;refreshTsel(o.where,o.gid,false);if(!focusBtn)document.activeElement?.blur?.();}
function afterTagChange(o){/* toggleTag already re-rendered the inspector and popover; re-open the same dropdown there */refreshAllTsel();if(tselOpen)refreshTsel(o.where,o.gid,true);}
// Choose an option: create the typed tag (then apply it) or toggle an existing one. Single-choice
// groups close after a pick.
function pickOpt(opt){const tsel=opt.closest('.tsel');const where=tsel.dataset.where,gid=tsel.dataset.tsel;const g=groupById(gid);
  if(opt.dataset.tselnew!=null){const t=newTag(gid,tselOpen?.q||'');if(!t)return;if(tselOpen)tselOpen.q='';toggleTag(gid,t.id);if(!isMulti(g))tselOpen=null;afterTagChange({where,gid});return;}
  const[,id]=opt.dataset.tg.split('|');toggleTag(gid,id);if(!isMulti(g))tselOpen=null;afterTagChange({where,gid});if(!tselOpen)refreshTsel(where,gid,false);}
// Clicks inside a dropdown: open / close it, pick options, clear the group. The event is marked
// (__tsel) so the outside-click handler below ignores it.
document.addEventListener('click',e=>{const t=e.target;const tsel=t.closest&&t.closest('.tsel');if(!tsel)return;e.__tsel=true;e.stopPropagation();const where=tsel.dataset.where,gid=tsel.dataset.tsel;
  if(t.closest('[data-tseltog]')){const open=tselOpen&&tselOpen.gid===gid&&tselOpen.where===where;if(tselOpen&&!open){const o=tselOpen;tselOpen=null;refreshTsel(o.where,o.gid,false);}
    tselOpen=open?null:{gid,where,q:'',active:0};refreshTsel(where,gid,!open);return;}
  const opt=t.closest('.tsel-opt');if(opt){tselOpen&&(tselOpen.active=[...tsel.querySelectorAll('.tsel-opt')].indexOf(opt));pickOpt(opt);return;}
  if(t.closest('[data-tselclear]')){clearGroup(gid);afterTagChange({where,gid});return;}},true);
/* collapse on click (not pointerdown): collapsing on press shifted the layout under the pointer and swallowed the click */
document.addEventListener('click',e=>{if(tselOpen&&!e.__tsel&&e.target.isConnected&&!(e.target.closest&&e.target.closest(`.tsel.open`))){const o=tselOpen;tselOpen=null;const el=document.querySelector(`.tsel[data-tsel="${CSS.escape(o.gid)}"][data-where="${CSS.escape(o.where)}"]`);if(el){el.classList.remove('open');el.querySelector('.tsel-pop')?.remove();el.querySelector('.tsel-btn')?.setAttribute('aria-expanded','false');}}},true);
// Typing in the filter box filters the options and keeps focus there.
document.addEventListener('input',e=>{const q=e.target.closest&&e.target.closest('.tsel-q');if(!q||!tselOpen)return;e.stopPropagation();tselOpen.q=q.value;tselOpen.active=0;const t=q.closest('.tsel');refreshTsel(t.dataset.where,t.dataset.tsel,true);},true);
// Keyboard: Down / Enter / Space opens; Up / Down move the highlight; Enter or Space picks; Escape
// closes and returns focus to the button; Tab closes. Handled in the capture phase so editor
// shortcuts never see these keys.
document.addEventListener('keydown',e=>{const tsel=e.target.closest&&e.target.closest('.tsel');if(!tsel)return;const where=tsel.dataset.where,gid=tsel.dataset.tsel;const open=tselOpen&&tselOpen.gid===gid&&tselOpen.where===where;
  if(!open){if(e.target.matches('.tsel-btn')&&['ArrowDown','Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();tselOpen={gid,where,q:'',active:0};refreshTsel(where,gid,true);}return;}
  e.stopPropagation();const opts=[...tsel.querySelectorAll('.tsel-opt')];
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!opts.length)return;tselOpen.active=((tselOpen.active||0)+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length;opts.forEach((o,i)=>o.classList.toggle('act',i===tselOpen.active));const a=opts[tselOpen.active];a.scrollIntoView({block:'nearest'});tsel.querySelector('.tsel-q')?.setAttribute('aria-activedescendant',a.id);return;}
  if(e.key==='Enter'||(e.key===' '&&!e.target.matches('.tsel-q'))){e.preventDefault();const a=opts[tselOpen.active||0];if(a)pickOpt(a);return;}
  if(e.key==='Escape'){e.preventDefault();closeTsel(true);document.querySelector(`.tsel[data-tsel="${CSS.escape(gid)}"][data-where="${CSS.escape(where)}"] .tsel-btn`)?.focus();return;}
  if(e.key==='Tab'){closeTsel(true);}},true);
/* Data-tab "Manage tag groups…" */
$('#propBody').addEventListener('click',e=>{if(e.target.closest('[data-tgmanage2]'))openTagsTab();});
/* Tags tab: "Items can have more than one" per group */
// Tags tab: add an "Items can have more than one" option to each user group.
const _ttH0=tagsTabHTML;tagsTabHTML=function(){let h=_ttH0();for(const g of TG()){const key=`data-tgopt="${esc(g.id)}|legend"`;const i=h.indexOf(key);if(i<0)continue;const j=h.indexOf('</label>',i)+8;
  h=h.slice(0,j)+`<label class="chk"><input type="checkbox" data-tgopt="${esc(g.id)}|multi" ${isMulti(g)?'checked':''}> Items can have more than one</label>`+h.slice(j);}return h;};
$('#propBody').addEventListener('change',e=>{const el=e.target;if(!el.dataset||!el.dataset.tgopt||!el.dataset.tgopt.endsWith('|multi')||el.checked)return;const g=groupById(el.dataset.tgopt.split('|')[0]);if(!g)return;let k=0;
  /* switching to one-per-item: keep each item's first tag in the group */
  for(const p of doc.pages)for(const it of[...p.nodes,...p.edges]){const own=g.tags.filter(t=>hasTag(it,g,t.id)&&!(g.kind==='vlan'&&it.kind==='container'));own.slice(1).forEach(t=>{setTag(it,g,t.id,false);k++;});}
  if(k){commit();requestRender();toast(`${k} extra tag${k>1?'s':''} removed so each item has one ${g.name.replace(/s$/,'')}`);}});
// Dropdown styles.
const tsCSS=document.createElement('style');tsCSS.textContent=`.tsel{position:relative;min-width:0}.tsel-btn{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--canvas);color:var(--ink);text-align:left;cursor:pointer}
.tsel-btn:hover{border-color:var(--line-2)}.tsel-btn:focus-visible{outline:2px solid var(--accent);outline-offset:1px}.tsel-btn[disabled]{opacity:.6;cursor:default}.tsel.open .tsel-btn{border-color:var(--accent);border-bottom-left-radius:0;border-bottom-right-radius:0}
.tsel-sum{display:flex;flex-wrap:wrap;gap:4px;flex:1;min-width:0}.tsel-ph{color:var(--ink-3);font-size:12.5px}.tsel-caret{width:12px;height:12px;flex:none;fill:none;stroke:var(--ink-2);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;transition:transform .12s}.tsel.open .tsel-caret{transform:rotate(180deg)}
.tsel-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:1px 7px 1px 5px;border-radius:999px;font-size:12px;background:transparent;border:1px solid var(--c);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@supports (color:color-mix(in srgb,red 50%,blue)){.tsel-chip{background:color-mix(in srgb,var(--c) 16%,transparent);border-color:color-mix(in srgb,var(--c) 55%,transparent)}}.tsel-chip i{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}.tsel-chip.mixed,.tsel-chip.inh{border-style:dashed;background:transparent}.tsel-chip.inh::after{content:'↑';color:var(--ink-3)}.tsel-more{font-size:12px;color:var(--ink-3);align-self:center}
.tsel-pop{border:1px solid var(--accent);border-top:0;border-radius:0 0 8px 8px;background:var(--panel);padding:6px;display:grid;gap:4px}.tsel-q{width:100%}.tsel-opts{max-height:220px;overflow-y:auto;display:grid;gap:1px}
.tsel-opt{display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:6px;cursor:pointer;font-size:13px;color:var(--ink);min-height:30px}.tsel-opt:hover,.tsel-opt.act{background:var(--accent-2)}.tsel-opt i{width:10px;height:10px;border-radius:50%;flex:none}
.tsel-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tsel-note{font-size:11px;color:var(--ink-3)}
.tsel-box{width:15px;height:15px;flex:none;border:1.5px solid var(--ink-3);background:var(--canvas);display:grid;place-items:center}.tsel-box.cb{border-radius:4px}.tsel-box.rb{border-radius:50%}
.tsel-opt[data-state="on"] .tsel-box{background:var(--accent);border-color:var(--accent)}.tsel-opt[data-state="on"] .tsel-box.cb::after{content:'';width:7px;height:4px;border-left:2px solid var(--accent-ink);border-bottom:2px solid var(--accent-ink);transform:translateY(-1px) rotate(-45deg)}
.tsel-opt[data-state="on"] .tsel-box.rb::after{content:'';width:6px;height:6px;border-radius:50%;background:var(--accent-ink)}.tsel-opt[data-state="mixed"] .tsel-box{border-color:var(--accent)}.tsel-opt[data-state="mixed"] .tsel-box::after{content:'';width:7px;height:2px;background:var(--accent)}
.tsel-opt[data-state="inh"] .tsel-box{border-style:dashed}.tsel-new{color:var(--accent);font-weight:600}.tsel-plus{width:15px;text-align:center;font-weight:700}.tsel-empty{margin:4px 6px;font-size:12px}
.tsel-foot{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;padding:2px 2px 0}.tsel-clear{border:0;background:none;color:var(--accent);font-size:12px;padding:2px 4px;cursor:pointer}
#tagSec .fld+.fld{margin-top:6px}#tagSec .fld>span{display:block;margin-bottom:3px}.tgp .tsel{margin-top:4px}`;document.head.appendChild(tsCSS);
