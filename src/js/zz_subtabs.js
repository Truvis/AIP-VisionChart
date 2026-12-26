/*
 * zz_subtabs.js — page hierarchy: drill-down pages nest under the page they came from
 * (page.parent), with a breadcrumb on the canvas and a second tab row for the open group
 *
 * Pages stay a flat array (doc.pages) for compatibility; nesting is recorded only in page.parent,
 * and the array is kept ordered so every page's sub-pages follow it directly (regroupPages).
 * Cycles and dangling parents are repaired on every commit (sanitizeParents).
 */
/* ============================== SUB-TABS: drill-down pages nest under the tab they came from ============================== */
const pageById=id=>doc.pages.find(p=>p.id===id);
// Parent, grandparent… of a page, nearest first (bounded at 50 levels and stopping at any cycle).
function ancestors(p){const out=[];let q=p,guard=0;while(q&&q.parent&&guard++<50){q=pageById(q.parent);if(!q||out.includes(q))break;out.push(q);}return out;}
function isDescendant(p,anc){return ancestors(p).includes(anc);}
const childrenOf=p=>doc.pages.filter(q=>q.parent===p.id);
let _lastParent=new Map();
// Repair parent links: a page whose parent was deleted moves up to its former grandparent when
// that still exists (else it becomes top level), and any link that would form a cycle is dropped.
// _lastParent remembers the previous links so the grandparent can be found.
function sanitizeParents(){for(const p of doc.pages){if(!p.parent)continue;if(p.parent===p.id||!pageById(p.parent)){const gp=_lastParent.get(p.parent);if(gp&&pageById(gp)&&gp!==p.id)p.parent=gp;else delete p.parent;}
    if(p.parent&&ancestors(p).includes(p))delete p.parent;}
  _lastParent=new Map(doc.pages.map(p=>[p.id,p.parent||null]));}
/* keep each page's sub-pages directly after it */
// Reorder doc.pages depth first so each group is contiguous, keeping the active page.
function regroupPages(){const act=doc.pages[doc.active];const out=[];const add=p=>{if(out.includes(p))return;out.push(p);doc.pages.filter(c=>c.parent===p.id).forEach(add);};
  doc.pages.filter(p=>!p.parent||!pageById(p.parent)).forEach(add);doc.pages.forEach(add);const changed=out.some((p,i)=>doc.pages[i]!==p);if(changed){doc.pages.splice(0,doc.pages.length,...out);doc.active=Math.max(0,doc.pages.indexOf(act));}return changed;}
const _mvS0=movePage;movePage=function(from,to){_mvS0(from,to);if(regroupPages()){commit();renderPages();}};
/* tab rendering lives in the TAB GROUPS block below */
/* breadcrumb on the canvas for sub-pages */
const crumbEl=document.createElement('nav');crumbEl.id='crumbs';crumbEl.setAttribute('aria-label','Page path');crumbEl.hidden=true;stage.appendChild(crumbEl);crumbEl.addEventListener('pointerdown',e=>e.stopPropagation());
// Breadcrumb for sub-pages: each ancestor is a button, the current page is bold.
function updateCrumbs(){const p=pg();const anc=p?ancestors(p).reverse():[];if(!anc.length){crumbEl.hidden=true;navCls();return;}
  crumbEl.hidden=false;crumbEl.innerHTML=anc.map(a=>`<button data-crumb="${a.id}">${esc(a.name)}</button><span aria-hidden="true">›</span>`).join('')+`<b>${esc(p.name)}</b>`;
  if(lastJump()?.from===p.parent)backEl.hidden=true;navCls();}
// Long names need more than one line on a phone: everything below the breadcrumb starts where it ends (--crumbs, its height).
function navCls(){const h=crumbEl.offsetHeight;if(h)document.body.style.setProperty('--crumbs',h+'px');document.body.classList.toggle('hascrumb',!crumbEl.hidden);document.body.classList.toggle('hasnav',!crumbEl.hidden||!backEl.hidden);document.body.classList.toggle('hasboth',!crumbEl.hidden&&!backEl.hidden);}
new ResizeObserver(navCls).observe(crumbEl);
crumbEl.addEventListener('click',e=>{const b=e.target.closest('[data-crumb]');if(!b)return;const i=doc.pages.findIndex(p=>p.id===b.dataset.crumb);if(i>=0){if(lastJump()?.from===b.dataset.crumb)navStack.pop();else navStack.push({from:pg().id,to:b.dataset.crumb});switchPage(i);setTimeout(()=>fit(),30);}});
const _swS1=switchPage;switchPage=function(i){const r=_swS1.apply(this,arguments);updateCrumbs();return r;};
const _ubS1=updateBack;updateBack=function(){_ubS1();try{updateCrumbs();}catch(_){}navCls();};
/* tab menu: move out / make sub-page of… */
function openParentPicker(p){const opts=doc.pages.filter(q=>q!==p&&!isDescendant(q,p));const d=openDialog('Make sub-page of…',`<div class="fld"><span>Put “${esc(p.name)}” under</span><select id="ppSel">${['<option value="">(top level)</option>',...opts.map(q=>`<option value="${q.id}"${q.id===p.parent?' selected':''}>${'— '.repeat(ancestors(q).length)}${esc(q.name)}</option>`)].join('')}</select></div>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="ppOk">Move</button>`,'sm');
  d.querySelector('#ppOk').onclick=()=>{const v=d.querySelector('#ppSel').value;closeDialog();setParent(p,v?pageById(v):null);};}
const stCSS=document.createElement('style');stCSS.textContent=`.ptab[hidden],.pfold[hidden]{display:none!important}
.pfold{width:20px;height:28px;display:inline-grid;place-items:center;border:0;background:transparent;color:var(--ink-2);border-radius:6px;padding:0;margin-left:-6px;margin-right:2px;flex:none}.pfold:hover{background:var(--accent-2)}.pfold svg{width:11px;height:11px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .12s}.pfold[aria-expanded="true"] svg{transform:rotate(90deg)}
.pcount{font-size:11px;font-family:var(--f-mono);color:var(--ink-3)}
#crumbs{position:absolute;z-index:6;left:12px;top:12px;display:flex;align-items:center;gap:4px;flex-wrap:wrap;max-width:calc(100% - 24px);background:var(--panel);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px 8px;font-size:12.5px}
#crumbs[hidden]{display:none}#crumbs button{border:0;background:none;color:var(--accent-text,var(--accent));padding:3px 4px;border-radius:5px;cursor:pointer;font-size:12.5px}#crumbs button:hover{background:var(--accent-2)}#crumbs span{color:var(--ink-3)}#crumbs b{padding:3px 4px}body.rulers #crumbs{left:28px;top:28px;max-width:calc(100% - 40px)}body.hascrumb #drillBack{top:calc(18px + var(--crumbs,34px))}body.rulers.hascrumb #drillBack{top:calc(34px + var(--crumbs,34px))}`;document.head.appendChild(stCSS);
const _cmS0=commit;commit=function(){try{sanitizeParents();}catch(_){}return _cmS0.apply(this,arguments);};
/* leave room under the breadcrumb and the Back button when fitting a page */
// Fitting leaves room at the top for the breadcrumb of a sub-page and for the Back button, or they would cover its title.
const _fitS0=fit;fit=function(box){const r=_fitS0.apply(this,arguments);const p=pg(),back=!backEl.hidden&&!presenting;if(!p||!ancestors(p).length&&!back)return r;const b=box||pageBounds(p);if(!b)return r;const v=p.view,top=v.y+b.y*v.z,crumb=crumbEl.offsetHeight||34,need=ancestors(p).length?crumb+(back?66:24):58;
  if(top<need){const h=svg.getBoundingClientRect().height;const room=h-need-60;if(b.h*v.z>room&&b.h>0){const z=Math.max(.1,room/b.h);v.x+=(b.x+b.w/2)*(v.z-z);v.z=z;}v.y=need-b.y*v.z;requestRender();}return r;};
/* ============================== TAB GROUPS: a group's tabs get their own row, under the group ============================== */
// Second tab row: the pages of the open group (the group of the active page), aligned under the
// group's tab in the main row.
const subBar=document.createElement('div');subBar.id='subTabs';subBar.setAttribute('role','navigation');subBar.setAttribute('aria-label','Pages in this group');subBar.hidden=true;$('#pagebar').after(subBar);
const rootOf=p=>{const a=ancestors(p);return a.length?a[a.length-1]:p;};
const subtree=p=>[p,...doc.pages.filter(q=>isDescendant(q,p))];
const groupSize=p=>subtree(p).length-1;
const CHEV='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';
// The group whose sub-row is shown: the active page's top-level ancestor, if it has sub-pages
// (and is not collapsed while active).
function openGroupRoot(){const act=doc.pages[doc.active];if(!act)return null;const r=rootOf(act);if(!childrenOf(r).length)return null;if(r.collapsed&&act===r)return null;return r;}
let _rpBusy=false;
// Re-entrancy guard: rendering tabs can trigger code that renders tabs again.
const _rpG0=renderPages;renderPages=function(){if(_rpBusy)return;_rpBusy=true;try{_renderTabs.apply(this,arguments);}finally{_rpBusy=false;}};
// Main row: only top-level pages, each group's tab with a count badge that opens or closes the
// group. Sub-row: the open group's pages.
function _renderTabs(){sanitizeParents();_rpG0.apply(this,arguments);const root=openGroupRoot();subBar.innerHTML='';
  for(const b of [...$$('#pageTabs .ptab')]){const p=doc.pages[+b.dataset.pg];if(!p)continue;const anc=ancestors(p);
    if(anc.length){if(root&&rootOf(p)===root){b.classList.add('sub');const d=anc.length-1;if(d){b.style.setProperty('--depth',d);b.classList.add('deep');}b.title=`${p.name} · in ${anc.map(a=>a.name).reverse().join(' › ')} · drag to reorder or out of the group, right-click for options`;subBar.appendChild(b);}else b.remove();continue;}
    const n=groupSize(p);if(!n)continue;const open=p===root;b.classList.add('grp');if(open)b.classList.add('grp-open');b.title=`${p.name} · group of ${n} more page${n>1?'s':''} · drag a tab onto it to add`;
    const f=document.createElement('button');f.className='pfold';f.dataset.pgfold=b.dataset.pg;f.setAttribute('aria-expanded',String(open));const lab=`${open?'Hide':'Show'} the ${n} page${n>1?'s':''} in ${p.name}`;f.setAttribute('aria-label',lab);f.title=lab;f.innerHTML=`<span class="pcount">${n}</span>${CHEV}`;b.after(f);}
  const sh=!!root;subBar.hidden=!sh;document.body.classList.toggle('hassub',sh);
  if(sh){subBar.insertAdjacentHTML('afterbegin',`<span class="sgl" aria-hidden="true"></span>`);subBar.insertAdjacentHTML('beforeend',`<button class="sgbtn" data-sgadd title="New page in ${esc(root.name)}" aria-label="New page in ${esc(root.name)}"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><button class="sgbtn sgman" data-sgman title="Add or remove tabs in ${esc(root.name)}">Manage…</button>`);alignSub();}
  updateCrumbs();}
function alignSub(){if(subBar.hidden)return;requestAnimationFrame(()=>{const r=openGroupRoot();const b=r&&$(`#pageTabs .ptab[data-pg="${doc.pages.indexOf(r)}"]`);const bar=$('#pagebar').getBoundingClientRect();
  const x=b?b.getBoundingClientRect().left-bar.left:12;subBar.style.setProperty('--indent',Math.max(8,Math.min(x,bar.width-260))+'px');});}
$('#pageTabs').addEventListener('scroll',alignSub,{passive:true});addEventListener('resize',alignSub);
/* the count badge opens / closes the group row */
$('#pageTabs').addEventListener('click',e=>{const f=e.target.closest('[data-pgfold]');if(!f)return;e.stopPropagation();const p=doc.pages[+f.dataset.pgfold];const act=doc.pages[doc.active];
  if(f.getAttribute('aria-expanded')==='true'){p.collapsed=true;if(act!==p)switchPage(doc.pages.indexOf(p));}else{p.collapsed=false;if(rootOf(act)!==p)switchPage(doc.pages.indexOf(p));}commit();renderPages();},true);
/* the group row behaves like the main row */
// The sub-row behaves like the main row: click, double-click to rename, right-click or long-press
// for the menu.
subBar.addEventListener('click',e=>{const b=e.target.closest('[data-pg]');if(b){if(performance.now()-tabDragEnd<250)return;const i=+b.dataset.pg;if(i!==doc.active)switchPage(i);return;}
  const r=openGroupRoot();if(!r)return;if(e.target.closest('[data-sgadd]'))newPageIn(r);else if(e.target.closest('[data-sgman]'))openManageGroup(r);});
subBar.addEventListener('dblclick',e=>{const b=e.target.closest('[data-pg]');if(b)renamePage(+b.dataset.pg);});
subBar.addEventListener('contextmenu',e=>{const b=e.target.closest('[data-pg]');if(!b)return;e.preventDefault();pageMenu(+b.dataset.pg,e.clientX,e.clientY);});
(function(){let t=0;subBar.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-pg]');if(!b||e.pointerType==='mouse')return;t=setTimeout(()=>{lastLongPress=performance.now();pageMenu(+b.dataset.pg,e.clientX,e.clientY-60);},520);});
  ['pointerup','pointercancel','pointermove'].forEach(k=>subBar.addEventListener(k,ev=>{if(k!=='pointermove'||Math.abs(ev.movementX)+Math.abs(ev.movementY)>4)clearTimeout(t);}));})();
/* moving pages between groups */
// Move a page together with its whole sub-tree: before or after another page, into another page
// (as its last child), or to the end of a group or the top level. Refuses moves into its own
// sub-tree.
function placePage(p,mode,target,parent){if(target&&(target===p||isDescendant(target,p)))return false;const act=doc.pages[doc.active];const sub=subtree(p);
  const np=mode==='into'?target:mode==='end'?(parent||null):(target.parent?pageById(target.parent):null);if(np&&(np===p||isDescendant(np,p)))return false;
  const rest=doc.pages.filter(q=>!sub.includes(q));const tailOf=t=>{const ts=rest.filter(q=>q===t||isDescendant(q,t));return rest.indexOf(ts[ts.length-1])+1;};
  const oldRoot=p.parent?rootOf(p):null;const at=mode==='before'?rest.indexOf(target):mode==='after'||mode==='into'?tailOf(target):np?tailOf(np):oldRoot&&rest.includes(oldRoot)?tailOf(oldRoot):rest.length;
  const was=p.parent;if(np)p.parent=np.id;else delete p.parent;rest.splice(at,0,...sub);doc.pages.splice(0,doc.pages.length,...rest);doc.active=Math.max(0,doc.pages.indexOf(act));
  if(np&&np.collapsed&&rootOf(act)===rootOf(np))np.collapsed=false;regroupPages();commit();renderPages();
  toast(np&&np.id!==was?`Added “${p.name}” to “${np.name}”`:!np&&was?`Moved “${p.name}” out of the group`:'Page moved');return true;}
function setParent(p,parent){if(!parent&&!p.parent)return;if(parent&&p.parent===parent.id)return;if(parent&&(parent===p||isDescendant(parent,p))){toast('A page can’t go inside itself or one of its own pages');return;}placePage(p,parent?'into':'end',parent||null,null);}
// New page inside a group, with the group root's grid and connector defaults.
function newPageIn(r){const p=newPage(uniquePageName('Page '+(doc.pages.length+1)));Object.assign(p.settings,{grid:r.settings.grid,route:r.settings.route,arrow:r.settings.arrow});p.parent=r.id;r.collapsed=false;
  const at=doc.pages.indexOf(subtree(r).slice(-1)[0])+1;doc.pages.splice(at,0,p);commit();switchPage(at);renderPages();toCanvas();toast(`New page in “${r.name}”`);}
// Dialog to choose which pages belong to a group.
function openManageGroup(r){const cand=doc.pages.filter(q=>q!==r);const rows=cand.map(q=>{const inG=isDescendant(q,r);const depth=inG?ancestors(q).indexOf(r):0;const other=!inG&&q.parent?pageById(q.parent):null;
    return`<label class="mgrow${inG&&depth>0?' deep':''}"${inG&&depth>0?` style="--d:${depth}"`:''}><input type="checkbox" data-mg="${q.id}"${inG?' checked':''}> <span>${esc(q.name)}</span>${other?`<small>in ${esc(other.name)}</small>`:groupSize(q)&&!inG?`<small>brings its ${groupSize(q)} page${groupSize(q)>1?'s':''}</small>`:''}</label>`;}).join('');
  const d=openDialog(`Tabs in “${r.name}”`,`<p class="muted" style="margin:0">Ticked tabs sit in this group’s row. Untick one to move it back to the main row.</p><div class="mglist">${rows||'<p class="muted">There are no other pages yet.</p>'}</div>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="mgOk">Save</button>`,'sm');
  d.querySelector('#mgOk').onclick=()=>{const act=doc.pages[doc.active];let add=0,rem=0;
    const want=new Set([...d.querySelectorAll('[data-mg]')].filter(c=>c.checked).map(c=>c.dataset.mg));
    for(const q of cand){const inG=isDescendant(q,r);if(want.has(q.id)&&!inG){if(isDescendant(r,q))continue;q.parent=r.id;add++;}else if(!want.has(q.id)&&inG&&!(q.parent&&!want.has(q.parent)&&isDescendant(pageById(q.parent),r))){delete q.parent;rem++;}}
    regroupPages();doc.active=Math.max(0,doc.pages.indexOf(act));r.collapsed=false;commit();closeDialog();renderPages();toast(add||rem?`${add?`Added ${add}`:''}${add&&rem?', ':''}${rem?`removed ${rem}`:''}`:'No changes');};}
/* tab right-click menu */
// Page menu additions: remove from its group, add to a neighbouring group or any other page,
// manage the group.
const _pmG0=pageMenu;pageMenu=function(i,x,y){const sm=showMenu;showMenu=function(items,...r){showMenu=sm;const p=doc.pages[i];const par=p.parent&&pageById(p.parent);const root=rootOf(p);const extra=[{h:'Group'}];
    if(par)extra.push({l:`Remove from “${par.name}”`,a:()=>setParent(p,par.parent?pageById(par.parent):null)});
    const groups=doc.pages.filter(q=>!q.parent&&q!==p&&!isDescendant(q,p)&&q!==par&&childrenOf(q).length).slice(0,6);groups.forEach(g=>extra.push({l:`Add to “${g.name}”`,a:()=>setParent(p,g)}));
    extra.push({l:'Add to another tab…',a:()=>openParentPicker(p)});
    extra.push({l:childrenOf(p).length?`New page in “${p.name}”`:'Start a group here (new page under this tab)',a:()=>newPageIn(p)});
    if(childrenOf(root).length)extra.push({l:`Manage “${root.name}”…`,a:()=>openManageGroup(root)});
    const k=items.findIndex(it=>it&&it.h==='Tab colour');items.splice(k>0?k-1:items.length,0,'-',...extra);return sm(items,...r);};try{return _pmG0(i,x,y);}finally{showMenu=sm;}};
openParentPicker=function(p){const opts=doc.pages.filter(q=>q!==p&&!isDescendant(q,p));const d=openDialog('Add to another tab',`<div class="fld"><span>Put “${esc(p.name)}” in</span><select id="ppSel">${['<option value="">The main row (no group)</option>',...opts.map(q=>`<option value="${q.id}"${q.id===p.parent?' selected':''}>${'— '.repeat(ancestors(q).length)}${esc(q.name)}</option>`)].join('')}</select></div>`,`<button class="btn" data-x>Cancel</button><button class="btn primary" id="ppOk">Move</button>`,'sm');
  d.querySelector('#ppOk').onclick=()=>{const v=d.querySelector('#ppSel').value;closeDialog();setParent(p,v?pageById(v):null);};};
/* drag tabs: onto the middle of a tab to put it in that tab's group, between tabs to reorder, up to the main row to take it out */
// Dragging tabs (both rows): drop on the middle of a tab to put the page in that tab's group,
// between tabs to reorder, or onto the main row to take it out of its group.
(function(){let st=null;const clear=()=>$$('.drop-l,.drop-r,.drop-in').forEach(t=>t.classList.remove('drop-l','drop-r','drop-in'));
  $('#pagebar').addEventListener('pointerdown',e=>{const b=e.target.closest('[data-pg]');if(!b||e.button!==0||e.pointerType==='touch')return;e.stopPropagation();st={p:doc.pages[+b.dataset.pg],el:b,x:e.clientX,y:e.clientY,pid:e.pointerId,drag:false,drop:null};},true);
  subBar.addEventListener('pointerdown',e=>{const b=e.target.closest('[data-pg]');if(!b||e.button!==0||e.pointerType==='touch')return;st={p:doc.pages[+b.dataset.pg],el:b,x:e.clientX,y:e.clientY,pid:e.pointerId,drag:false,drop:null};});
  document.addEventListener('pointermove',e=>{if(!st||e.pointerId!==st.pid)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;
    if(!st.drag){if(Math.hypot(dx,dy)<6)return;st.drag=true;st.el.classList.add('dragging');st.el.style.pointerEvents='none';}
    st.el.style.transform=`translate(${dx}px,${dy}px)`;clear();st.drop=null;const t=document.elementFromPoint(e.clientX,e.clientY);if(!t)return;
    const tab=t.closest('[data-pg]'),fold=t.closest('[data-pgfold]');
    if(fold){const g=doc.pages[+fold.dataset.pgfold];if(g&&g!==st.p&&!isDescendant(g,st.p)){st.drop=['into',g];fold.classList.add('drop-in');}return;}
    if(tab&&tab!==st.el){const q=doc.pages[+tab.dataset.pg];if(!q||q===st.p||isDescendant(q,st.p))return;const r=tab.getBoundingClientRect(),rel=(e.clientX-r.left)/r.width;
      if(rel<.28){st.drop=['before',q];tab.classList.add('drop-l');}else if(rel>.72){st.drop=['after',q];tab.classList.add('drop-r');}else{st.drop=['into',q];tab.classList.add('drop-in');}return;}
    if(t.closest('#subTabs')){const r=openGroupRoot();if(r&&r!==st.p&&!isDescendant(r,st.p)){st.drop=['end',null,r];subBar.classList.add('drop-in');}return;}
    if(t.closest('#pagebar')){st.drop=['end',null,null];$('#pageTabs').classList.add('drop-in');}});
  const end=e=>{if(!st||e.pointerId!==st.pid)return;const s=st;st=null;if(!s.drag)return;tabDragEnd=performance.now();s.el.style.transform='';s.el.style.pointerEvents='';s.el.classList.remove('dragging');clear();
    if(e.type==='pointerup'&&s.drop){const[m,t,par]=s.drop;if(!placePage(s.p,m,t,par))renderPages();}else renderPages();};
  document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);})();
const tgrpCSS=document.createElement('style');tgrpCSS.textContent=`#app{grid-template-rows:auto 1fr auto auto}
#subTabs{display:flex;align-items:center;gap:2px;overflow-x:auto;scrollbar-width:none;min-width:0;background:var(--chrome);border-top:1px dashed var(--line);padding:3px max(10px,env(safe-area-inset-right,0px)) calc(4px + env(safe-area-inset-bottom,0px)) calc(var(--indent,12px) + env(safe-area-inset-left,0px))}
#subTabs::-webkit-scrollbar{display:none}#subTabs[hidden]{display:none}body.hassub #pagebar{padding-bottom:3px}body.present #subTabs{display:none!important}
#subTabs .sgl{flex:none;width:12px;height:16px;margin:-10px 4px 0 6px;border-left:1.5px solid var(--line-2);border-bottom:1.5px solid var(--line-2);border-bottom-left-radius:6px}
#subTabs .ptab{height:26px;font-size:12.5px;padding:0 10px}#subTabs .ptab.deep{padding-left:calc(10px + var(--depth,1) * 10px)}#subTabs .ptab.deep::before{content:'› ';color:var(--ink-3)}
.sgbtn{flex:none;height:26px;border:1px dashed var(--line-2);background:transparent;color:var(--ink-2);border-radius:7px;padding:0 8px;margin-left:4px;display:inline-grid;place-items:center;font-size:12px;cursor:pointer}.sgbtn svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}.sgbtn:hover{border-color:var(--accent);color:var(--accent)}
.ptab.grp-open{border-color:var(--line);box-shadow:inset 0 -2px 0 var(--accent)}
.pfold{width:auto;min-width:22px;gap:2px;padding:0 4px;grid-auto-flow:column;margin-left:-4px}.pfold .pcount{font:600 10.5px var(--f-mono);color:var(--ink-2);background:var(--panel-2);border:1px solid var(--line);border-radius:999px;padding:0 5px;line-height:15px}
.pfold svg{transform:rotate(-90deg)}.pfold[aria-expanded="true"] svg{transform:none}.pfold[aria-expanded="true"] .pcount{background:var(--accent-2);border-color:var(--accent);color:var(--accent)}
.ptab.drop-in,.pfold.drop-in{box-shadow:inset 0 0 0 2px var(--accent);background:var(--accent-2)}#subTabs.drop-in,#pageTabs.drop-in{box-shadow:inset 0 0 0 2px var(--accent-2)}
.mglist{display:grid;gap:2px;max-height:52vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px}.mgrow{display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:6px;cursor:pointer}.mgrow:hover{background:var(--panel-2)}.mgrow.deep{padding-left:calc(6px + var(--d) * 16px)}.mgrow small{margin-left:auto;color:var(--ink-3)}`;document.head.appendChild(tgrpCSS);
