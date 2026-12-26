/*
 * zl_legend.js — legend visibility and placement: floating over the canvas or docked as a column
 * on the left or right (see the description just below)
 */
/* ============================== LEGEND: SHOW / HIDE, FLOAT OR DOCK LEFT / RIGHT ==============================
   The legend (VLAN lines, colour-by, tag groups, highlight and visibility checkboxes) is built by the renderers
   before this one. This layer only decides whether it is shown and where: floating over the canvas (collapsible),
   or docked as a full-height column on the left or right of the canvas, which then narrows instead of being covered.
   The choice is a per-browser preference. Below 900 px and while presenting, docked falls back to floating.
   The X hides the card and nothing else; the button beside the zoom always brings it back. What the colours are based on
   is a choice of its own at the end of each section. */
// Width of a docked legend column, in px.
const LG_W=248;
// Legend preference { show, dock: float | left | right, collapsed }, per browser
// (localStorage patchbay.legend).
const LG=(()=>{const d={show:true,dock:'float',collapsed:false};try{const o=JSON.parse(LS.get('patchbay.legend')||'{}');return{show:o.show!==false,dock:['float','left','right'].includes(o.dock)?o.dock:'float',collapsed:!!o.collapsed};}catch(_){return d;}})();
// In a small window the open card would lie on the drawing: there it starts folded every time, and what is remembered is
// the choice made in a large one.
let lgOpenHere=false;const lgFolded=()=>smallWindow()?!lgOpenHere:LG.collapsed;
function lgFold(on){if(smallWindow())lgOpenHere=!on;else LG.collapsed=on;}
const saveLG=()=>{try{LS.set('patchbay.legend',JSON.stringify(LG));}catch(_){}};
const lgCanDock=()=>innerWidth>900&&!presenting;
// The effective placement: docking needs more than 900 px and not presenting.
const lgDock=()=>lgCanDock()?LG.dock:'float';
// True when the renderers produced any legend content for this page. lgAsked: the page on which the card was asked for by
// hand although there is nothing to show; it then says so and offers the colours.
let lgHas=false,lgAsked='';
// The card is there with its contents, not hidden and not folded to its title.
const lgWhole=()=>!legendEl.hidden&&!legendEl.classList.contains('collapsed');
const LG_ICON={left:'<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M8.5 5v14"/><path d="M5.5 8.5h1M5.5 11h1M5.5 13.5h1" style="stroke-width:1.6"/></svg>',
  float:'<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="1.5"/><rect x="6" y="11" width="6" height="5.5" rx=".8"/></svg>',
  right:'<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M15.5 5v14"/><path d="M17.5 8.5h1M17.5 11h1M17.5 13.5h1" style="stroke-width:1.6"/></svg>',
  hide:'<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  up:'<svg viewBox="0 0 24 24"><path d="m6 14 6-6 6 6"/></svg>',down:'<svg viewBox="0 0 24 24"><path d="m6 10 6 6 6-6"/></svg>'};
const LG_NAMES={float:'Float over the canvas',left:'Dock on the left',right:'Dock on the right'};
// Legend title bar: collapse, placement buttons and hide.
function lgBar(){const d=lgDock(),can=lgCanDock();
  const fold=lgFolded();return`<div class="lgbar"><b>Legend</b><span class="lgdock" role="group" aria-label="Legend position">${['left','float','right'].map(k=>`<button class="ibtn" data-lgdock="${k}" aria-pressed="${LG.dock===k}" title="${LG_NAMES[k]}${k!=='float'&&!can?' (needs a wider window)':''}" aria-label="${LG_NAMES[k]}"${k!=='float'&&!can?' disabled':''}>${LG_ICON[k]}</button>`).join('')}</span>`+
    (d==='float'?`<button class="ibtn" data-lgcol aria-expanded="${!fold}" title="${fold?'Expand':'Collapse'}" aria-label="${fold?'Expand legend':'Collapse legend'}">${fold?LG_ICON.up:LG_ICON.down}</button>`:'')+
    `<button class="ibtn" data-lghide title="Hide legend (${keyLabelFor('legend')})" aria-label="Hide legend">${LG_ICON.hide}</button></div>`;}
// Shown when the legend is on but the page has nothing to explain, with shortcuts to turn on
// colour-by or VLAN colouring.
function lgEmpty(){const p=pg();return`<div class="lgempty"><p>Nothing to show on this page yet.</p><button class="btn" data-lgon="vlan"${p.settings.vlanLines?' disabled':''}>Colour lines by VLAN</button>
  <label class="lgcb"><span>Colour shapes by</span><select data-lgcb aria-label="Colour shapes by">${COLORBY.map(([k,l])=>`<option value="${k}"${(p.settings.colorBy||'')===k?' selected':''}>${esc(l)}</option>`).join('')}</select></label>
  <p class="muted">Tag groups with “Show in legend” on also appear here.</p></div>`;}
function keyLabelFor(id){try{const c=KCMD[id];const ks=(keyOver[id]||c.d||[]);return ks[0]?keyLabel(ks[0]):'no key';}catch(_){return'L';}}
// Move the legend element between the canvas stage (floating) and the main grid (docked), and
// reserve the docked column's width through CSS variables so the canvas narrows instead of being
// covered.
function placeLegend(){const d=lgDock(),main=$('#main');const docked=d!=='float'&&LG.show;
  if(docked){if(legendEl.parentElement!==main)main.appendChild(legendEl);}else if(legendEl.parentElement!==stage)stage.appendChild(legendEl);
  legendEl.classList.toggle('docked',docked);legendEl.dataset.dock=docked?d:'float';legendEl.style.gridColumn=docked?(d==='left'?'2':'4'):'';
  main.style.setProperty('--lgl',docked&&d==='left'?LG_W+'px':'0px');main.style.setProperty('--lgr',docked&&d==='right'?LG_W+'px':'0px');
  document.body.classList.toggle('lg-docked',docked);legendEl.setAttribute('role','region');legendEl.setAttribute('aria-label','Legend');}
function updLgBtn(){const b=$('#btnLegend');if(!b)return;const on=lgWhole();b.setAttribute('aria-pressed',String(on));b.classList.toggle('on',on);
  b.querySelector('.lgdot').hidden=LG.show||!lgHas;b.title=(on?'Hide legend':'Show legend'+(lgHas?' (this page has one)':''))+` (${keyLabelFor('legend')})`;}
const _rlG0=renderLegend;renderLegend=function(){afterPress('#dataLegend',drawLegend);};   // not under the pointer
function drawLegend(){_rlG0();
  lgHas=!legendEl.hidden&&!!legendEl.querySelector('.lh,.lrow,.lgrow');const docked=lgDock()!=='float';
  if(!LG.show){legendEl.hidden=true;placeLegend();updLgBtn();return;}
  if(!lgHas){if(!docked&&(presenting||lgAsked!==pg().id)){legendEl.hidden=true;placeLegend();updLgBtn();return;}legendEl.hidden=false;legendEl.innerHTML=lgEmpty();}
  legendEl.insertAdjacentHTML('afterbegin',lgBar());legendEl.classList.toggle('collapsed',!docked&&lgFolded());placeLegend();updLgBtn();}
function setLegendShown(on){const at=legendEl.contains(document.activeElement);LG.show=!!on;lgAsked=on?pg().id:'';if(on)lgFold(false);saveLG();renderLegend();requestRender();if(at)$('#btnLegend').focus({preventScroll:true});toast(on?'Legend shown':`Legend hidden. The list button beside the zoom${COARSE?'':` (${keyLabelFor('legend')})`} brings it back.`,on?2200:4000);}
// What the button, the key and the menu do: a whole card goes, and one that is hidden or folded comes back whole.
const toggleLegend=()=>setLegendShown(!lgWhole());
function setLegendDock(d){if(!['float','left','right'].includes(d))return;LG.dock=d;LG.show=true;saveLG();renderLegend();requestRender();
  if(d!=='float'&&!lgCanDock())toast('Docking needs a window wider than 900 px; the legend floats until then');}
legendEl.addEventListener('click',e=>{const t=e.target;let b;
  if((b=t.closest('[data-lgdock]'))){e.stopPropagation();setLegendDock(b.dataset.lgdock);return;}
  if(t.closest('[data-vl-x],[data-lg-x]'))lgAsked=pg().id;   // the colours go; the card stays and offers them again
  if(t.closest('[data-lghide]')){e.stopPropagation();setLegendShown(false);return;}
  if(t.closest('[data-lgcol]')){e.stopPropagation();const on=lgFolded();lgFold(!on);saveLG();renderLegend();legendEl.querySelector('[data-lgcol]')?.focus({preventScroll:true});return;}
  if((b=t.closest('[data-lgon]'))){e.stopPropagation();pg().settings.vlanLines=true;commit();requestRender();renderProps();return;}},true);
legendEl.addEventListener('change',e=>{const s=e.target.closest('[data-lgcb]');if(!s)return;pg().settings.colorBy=s.value;commit();requestRender();renderProps();});
$('#btnLegend').addEventListener('click',toggleLegend);
// Re-render when a resize crosses the docking threshold, or the one below which the card starts folded.
let lgSmall=smallWindow();
addEventListener('resize',()=>{const now=lgDock(),s=smallWindow();if(s!==lgSmall){lgSmall=s;renderLegend();return;}if(now!==legendEl.dataset.dock&&LG.show&&(lgHas||now!=='float'||legendEl.dataset.dock!=='float'))renderLegend();});
const _prG0=present;present=function(on){const r=_prG0.apply(this,arguments);try{renderLegend();}catch(_){}return r;};
/* View menu, shortcuts */
/* View menu: two items in the existing “Panels” block, next to the library, inspector and overview map. The wide View menu
   stays within its height budget (measured: a third item would add a row to the tallest column). Position steps
   floating → docked left → docked right; the legend’s own title bar has the three buttons. */
const LG_POS_NAME={float:'Floating',left:'Docked left',right:'Docked right'};
(function(){const i=MENUS.findIndex(m=>m[0]==='View');if(i<0)return;const f=MENUS[i][1];MENUS[i][1]=()=>{const it=f();
  const add=[{l:'Show legend',k:keyLabelFor('legend'),ck:lgWhole,a:toggleLegend},{l:`Legend position: ${LG_POS_NAME[LG.dock]}`,a:()=>setLegendDock({float:'left',left:'right',right:'float'}[LG.dock])}];
  const h=it.findIndex(x=>x&&x.l==='Overview map');if(h<0)return[...it,'-',...add];it.splice(h+1,0,...add);return it;};})();
// Shortcut L shows or hides the legend; a second command (no default key) cycles its position.
try{KCMDS.push({id:'legend',g:'View',l:'Show / hide legend',d:['L'],a:toggleLegend});KCMD.legend=KCMDS[KCMDS.length-1];
  KCMDS.push({id:'legendDock',g:'View',l:'Move legend (float → left → right)',d:[],a:()=>setLegendDock({float:'left',left:'right',right:'float'}[LG.dock])});KCMD.legendDock=KCMDS[KCMDS.length-1];rebuildKeys();}catch(_){}
const lgCSS=document.createElement('style');lgCSS.textContent=`#dataLegend .lgbar{display:flex;align-items:center;gap:2px;padding:0 0 6px 6px;margin:0 0 4px;border-bottom:1px solid var(--line);font-size:12px}
#dataLegend .lgbar b{margin-right:auto;font-size:12px}#dataLegend .lgbar .ibtn{width:26px;height:26px}#dataLegend .lgbar .ibtn svg{width:15px;height:15px}
#dataLegend .lgdock{display:inline-flex;gap:1px;padding:1px;border:1px solid var(--line);border-radius:7px;margin-right:2px}
#dataLegend .lgdock .ibtn[aria-pressed="true"]{background:var(--accent-2);color:var(--accent-text,var(--accent))}#dataLegend .lgdock .ibtn:disabled{opacity:.4}
#dataLegend.collapsed>:not(.lgbar),#dataLegend.collapsed .lgdock{display:none}#dataLegend.collapsed{min-width:0}#dataLegend .lgoff{display:block;width:calc(100% - 12px);margin:8px 6px 0}body.present #dataLegend .lgoff{display:none}#dataLegend.collapsed .lgbar{border-bottom:0;margin:0;padding-bottom:0}
#main>#dataLegend.docked{position:relative;left:auto;right:auto;top:auto;bottom:auto!important;grid-row:1;align-self:stretch;min-width:0;max-width:none;max-height:none;border:0;border-radius:0!important;box-shadow:none;background:var(--panel);overflow-y:auto;padding:10px 8px 14px;z-index:2}
#main>#dataLegend.docked[data-dock="left"]{border-right:1px solid var(--line)}#main>#dataLegend.docked[data-dock="right"]{border-left:1px solid var(--line)}
#main>#dataLegend.docked .lgbar{position:sticky;top:-10px;background:var(--panel);z-index:1;padding-top:2px}
#dataLegend .lgempty{display:grid;gap:8px;padding:4px 6px;font-size:12px}#dataLegend .lgempty p{margin:0;line-height:1.4}#dataLegend .lgempty .muted{color:var(--ink-3)}
#dataLegend .lgcb{display:grid;gap:4px}#dataLegend .lgcb span{color:var(--ink-2)}
#btnLegend{position:relative}#btnLegend.on{color:var(--accent-text,var(--accent))}#btnLegend .lgdot{position:absolute;top:5px;right:5px;width:7px;height:7px;border-radius:50%;background:var(--accent)}
body.present #main>#dataLegend{display:none!important}
@media (pointer:coarse){#dataLegend .lgbar>.ibtn{width:38px;height:38px}}
@media (max-width:900px){#main{--lgl:0px!important;--lgr:0px!important}}
@media (max-width:600px){#stage>#dataLegend{bottom:calc(128px + env(safe-area-inset-bottom,0px))!important;max-height:min(38%,calc(100% - 200px));max-width:min(260px,calc(100% - 24px))}}
/* Very low (a phone held sideways, a page zoomed to 400 %): the open card takes the height there is, on top of the tools, until it is closed. */
@media (max-height:480px){#stage>#dataLegend{max-height:calc(100% - 30px)}#stage>#dataLegend:not(.collapsed){top:22px;bottom:auto!important;z-index:9}}
@media (max-height:480px) and (max-width:600px){#stage>#dataLegend.collapsed{top:22px;bottom:auto!important}}`;document.head.appendChild(lgCSS);
renderLegend();
