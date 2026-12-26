/*
 * u_drill.js — drill-down: double-clicking a shape that has a linked detail page opens that page,
 * with a Back button and Alt+← to return; plus F2 to edit text and tag colour presets
 *
 * A shape without a linked page has its text edited, as everywhere else: a double-click never creates
 * a page by surprise. Detail pages are created from the context menu. With drill-down on (View >
 * Double-click opens linked page, the default), Alt / Ctrl / Cmd + double-click, Enter or F2 edit the
 * text of a linked shape; text labels, notes and tables always edit on double-click.
 */
/* ============================== DRILL-DOWN (double-click opens the linked page) ============================== */
let drillMode=LS.get('patchbay.drill')!=='0';
// Shapes whose double-click always edits text.
const textFirst=n=>n.kind==='table'||(n.kind==='shape'&&['text','note'].includes(n.type));
// Jumps through links and drill-down, most recent last, for Back: { from, to } are page ids.
const navStack=[];
const backEl=document.createElement('button');backEl.id='drillBack';backEl.className='btn';backEl.hidden=true;stage.appendChild(backEl);
const dbCSS=document.createElement('style');dbCSS.textContent=`#drillBack{position:absolute;z-index:6;left:12px;top:12px;box-shadow:var(--shadow);background:var(--panel);font-weight:600;max-width:calc(100% - 24px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}body.present #drillBack{display:none}body.rulers #drillBack{left:28px;top:28px}#drillBack[hidden]{display:none}`;document.head.appendChild(dbCSS);
// Show "← Back to <page>" only on the page that the last jump led to: on any other page it would be in the way.
const lastJump=()=>{const j=navStack[navStack.length-1];return j&&j.to===pg().id&&doc.pages.some(p=>p.id===j.from)?j:null;};
function updateBack(){const j=lastJump(),prev=j&&doc.pages.find(p=>p.id===j.from);if(!prev){backEl.hidden=true;return;}backEl.hidden=false;backEl.textContent='← Back to '+prev.name;backEl.title='Back to '+prev.name+' (Alt+←)';}
backEl.addEventListener('pointerdown',e=>e.stopPropagation());
function goBack(){if(!lastJump())return;const id=navStack.pop().from;const i=doc.pages.findIndex(p=>p.id===id);if(i>=0){switchPage(i);setTimeout(()=>fit(),30);}updateBack();}
backEl.addEventListener('click',goBack);
document.addEventListener('keydown',e=>{if(e.altKey&&e.key==='ArrowLeft'&&lastJump()&&!e.target.closest('input,textarea,select')){e.preventDefault();goBack();}});
const _swp0=switchPage;switchPage=function(i){const r=_swp0.apply(this,arguments);try{updateBack();}catch(_){}return r;};
// Page name from a shape label: first line, up to 40 characters, with " (2)", " (3)"… added
// when the name is taken.
function uniquePageName(base){base=String(base||'Page').split('\n')[0].trim().slice(0,40)||'Page';const names=new Set(doc.pages.map(p=>p.name));if(!names.has(base))return base;let k=2;while(names.has(`${base} (${k})`))k++;return`${base} (${k})`;}
// Open the shape's linked page, or create one: a new page named after the shape, with the parent
// page's grid and connector defaults, a title and a hint, linked from the shape (data.link) and
// recorded as a child page (page.parent) placed after the parent's existing children.
function drillInto(n){const from=pg();const link=n.data?.link&&doc.pages.find(p=>p.id===n.data.link);
  if(link){navStack.push({from:from.id,to:link.id});const i=doc.pages.indexOf(link);switchPage(i);setTimeout(()=>fit(),30);toast(`Opened “${link.name}”`);updateBack();return;}
  const name=uniquePageName(n.label||kindName(n));const p=newPage(name);Object.assign(p.settings,{grid:from.settings.grid,route:from.settings.route,arrow:from.settings.arrow});
  const ti=makeNode(LIB.find(i=>i.id==='s_text_basic'),400,60);Object.assign(ti,{label:name,w:500,h:40,x:150,y:40});Object.assign(ti.style,{fs:22,bold:true,align:'left'});p.nodes.push(ti);
  const hint=makeNode(LIB.find(i=>i.id==='s_text_basic'),400,100);Object.assign(hint,{label:`Detail page for “${n.label||kindName(n)}” on ${from.name}. Double-click that shape to come back here; ← Back returns you.`,w:600,h:30,x:150,y:84});Object.assign(hint.style,{fs:12,align:'left',text:'auto'});p.nodes.push(hint);
  n.data=n.data||{};n.data.link=p.id;p.parent=from.id;let at=doc.pages.indexOf(from)+1;while(at<doc.pages.length&&isDescendant(doc.pages[at],from))at++;doc.pages.splice(at,0,p);navStack.push({from:from.id,to:p.id});commit();renderPages();switchPage(at);setTimeout(()=>fit(),30);updateBack();
  toast(`Created page “${name}” linked to this shape`);}
const _odD0=onDouble;onDouble=function(hit,w,e){if(drillMode&&hit&&hit.type==='node'&&!(e&&(e.altKey||e.ctrlKey||e.metaKey))){const n=nodeById(hit.id);if(n&&!textFirst(n)&&n.data?.link&&doc.pages.some(q=>q.id===n.data.link)){selectOnly([n.id]);drillInto(n);return;}}return _odD0(hit,w,e);};
function setDrillMode(on){drillMode=on;LS.set('patchbay.drill',on?'1':'0');toast(on?'Double-click opens a shape’s linked page, if it has one. Enter or F2 edits its text.':'Double-click edits text. Use the right-click menu to open linked pages.');}
/* F2 edits the selected shape's text (Enter already does) */
document.addEventListener('keydown',e=>{if(e.key==='F2'&&!e.target.closest('input,textarea,select,[contenteditable]')){const n=selNodes()[0],ed=selEdges()[0];if(n){e.preventDefault();editLabel(n);}else if(ed){e.preventDefault();editLabel(ed,true);}}});
/* right-click: drill-down items + finer layer order */
// Context menu: open / create the linked page, remove the link, and bring forward / send backward
// next to Send to back.
const _ocD0=openCtx;openCtx=function(x,y,hit){const sm=showMenu;showMenu=function(items,...r){showMenu=sm;const ns=selNodes();if(ns.length){const one=ns.length===1?ns[0]:null;const extra=[];
    if(one){const lk=one.data?.link&&doc.pages.find(p=>p.id===one.data.link);extra.push(lk?{l:`Open linked page “${lk.name}”`,a:()=>drillInto(one)}:{l:'Create linked detail page',a:()=>drillInto(one)});if(lk)extra.push({l:'Remove page link',a:()=>{delete one.data.link;commit();requestRender();renderProps();}});}
    const i=items.findIndex(it=>it&&it.l==='Send to back');if(i>=0)items.splice(i,0,{l:'Bring forward',k:'Ctrl+]',a:()=>zOrder('fwd')},{l:'Send backward',k:'Ctrl+[',a:()=>zOrder('bwd')});
    if(extra.length)items=[...extra,'-',...items];}return sm(items,...r);};try{return _ocD0(x,y,hit);}finally{showMenu=sm;}};
(function(){const vw=MENUS[2][1];MENUS[2][1]=()=>{const a=vw();const i=a.findIndex(x=>x&&x.l==='Animate flows');a.splice(i+1,0,{l:'Double-click opens linked page',ck:()=>drillMode,a:()=>setDrillMode(!drillMode)});return a;};})();
/* tag colours: preset swatches in every colour picker, and a shortcut from each dropdown */
const teCSS=document.createElement('style');teCSS.textContent='.tsel-edit{border:0;background:none;color:var(--ink-2);font-size:12px;padding:2px 4px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}.tsel-edit:hover{color:var(--accent)}';document.head.appendChild(teCSS);
// Preset colours offered by every tag colour input (a <datalist> the inputs reference).
const tagDL=document.createElement('datalist');tagDL.id='tagPalDL';tagDL.innerHTML=[...CB_PAL,'#0f172a','#94a3b8','#fde047','#22d3ee','#f472b6','#a3e635'].map(c=>`<option value="${c}">`).join('');document.body.appendChild(tagDL);
const _ttH1=tagsTabHTML;tagsTabHTML=function(){return _ttH1().replace(/data-tgcolor (?=aria-label=)/g,'data-tgcolor list="tagPalDL" title="Change colour" ');};
// Each tag dropdown gets an "Edit names & colours…" shortcut to the Tags tab.
const _tsH0=tagSelectHTML;tagSelectHTML=function(g,where){return _tsH0(g,where).replace('<div class="tsel-foot">',`<div class="tsel-foot"><button type="button" class="tsel-edit" data-tseledit="${esc(g.id)}">Edit names &amp; colours…</button>`);};
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-tseledit]');if(!b)return;e.stopPropagation();tselOpen=null;openTagsTab(b.dataset.tseledit);},true);
// Library: 3D shapes and clip art come right after Basic shapes.
catOrder.splice(catOrder.indexOf('basic')+1,0,'shapes3d','clip');
