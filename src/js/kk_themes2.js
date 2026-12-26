/*
 * kk_themes2.js — more themes, the grouped theme picker and the theme maker
 *
 * Adds themes in groups (essentials, accessible and low glare, security, paper and print, nature
 * and warm, retro and neon, stylised), a searchable picker with a light / dark filter, and a theme
 * maker that saves custom themes in this browser. Custom themes are validated on load (id pattern
 * and hex colours only), so a tampered localStorage entry cannot inject CSS.
 */
/* ============================== MORE THEMES · GROUPED PICKER · MAKE YOUR OWN ============================== */
// The CSS rule for one theme (same generator as k_themes.js, reused for added and custom themes).
function themeCSS(t){if(t.builtin)return'';const tk=themeTokens(t);let css=`:root[data-theme="${t.id}"]{${Object.entries(tk).map(([k,v])=>`--${k}:${v};`).join('')}color-scheme:${t.dark?'dark':'light'};${t.font?FONT_TOK[t.font]:''}${t.stage?`--stage-bg:${t.stage};--canvas-ui:transparent;`:''}}\n`;
  if(t.x)css+=t.x.replace(/(^|\})\s*([^{}]+)\{/g,(m,b,sel)=>`${b}\n${sel.split(',').map(s=>`:root[data-theme="${t.id}"] ${s.trim()}`).join(',')}{`).replace(/:root\[data-theme="[^"]+"\] body/g,`:root[data-theme="${t.id}"] body`)+'\n';return css;}
// Additional themes (same fields as THEMES in k_themes.js), grouped by the comments inside.
// The accessible group uses the Okabe-Ito colour-blind-safe palette for accents.
const MORE_THEMES=[
 /* paper & print */
 {id:'paper',name:'Paper & ink',grp:'paper',dark:false,bg:'#ebe6dc',panel:'#f7f3ea',canvas:'#fffdf8',ink:'#1e1b16',accent:'#b3261e',dstroke:'#2b2620',dedge:'#4a433a',dfill:'#fffdf8'},
 {id:'whiteboard',name:'Whiteboard',grp:'paper',dark:false,bg:'#e9ecef',panel:'#f8f9fa',canvas:'#ffffff',ink:'#1b2733',accent:'#1c6dd0',sel:'#d93636',dstroke:'#1c4fa0',dedge:'#2b2b2b',dfill:'#ffffff',o:{grid:'rgba(28,109,208,.04)','grid-major':'rgba(28,109,208,.09)'},
  x:`#stage{background-image:radial-gradient(circle at 20% 10%,rgba(0,0,0,.025),transparent 40%)}`},
 {id:'drafting',name:'Drafting vellum',grp:'paper',dark:false,bg:'#dce6e1',panel:'#eef4f1',canvas:'#f4f9f6',ink:'#123c36',accent:'#0f766e',dstroke:'#134e48',dedge:'#2d6b63',dfill:'#f4f9f6',font:'mono',o:{grid:'rgba(15,118,110,.10)','grid-major':'rgba(15,118,110,.24)'}},
 {id:'inksaver',name:'Ink saver (print)',grp:'paper',dark:false,bg:'#f2f2f2',panel:'#ffffff',canvas:'#ffffff',ink:'#000000',accent:'#333333',dstroke:'#000000',dedge:'#000000',dfill:'#ffffff',o:{grid:'rgba(0,0,0,.05)','grid-major':'rgba(0,0,0,.1)','accent-2':'#e6e6e6'}},
 /* nature & warm */
 {id:'mint',name:'Mint',grp:'nature',dark:false,bg:'#dff2ea',panel:'#f1faf6',canvas:'#f9fdfb',ink:'#11332a',accent:'#0b8a5f'},
 {id:'peach',name:'Peach',grp:'nature',dark:false,bg:'#f8e3d6',panel:'#fff4ec',canvas:'#fffaf6',ink:'#3a2216',accent:'#c4501c'},
 {id:'ember',name:'Ember',grp:'nature',dark:true,bg:'#170b07',panel:'#22110a',canvas:'#1c0e08',ink:'#f7e6dc',accent:'#ff7a33',dedge:'#ffa060'},
 {id:'dusk',name:'Dusk',grp:'nature',dark:true,bg:'#161427',panel:'#201d36',canvas:'#1b192e',ink:'#ece8ff',accent:'#f28fad',sel:'#a59bff',dedge:'#a59bff'},
 {id:'copper',name:'Copper',grp:'nature',dark:true,bg:'#141110',panel:'#1e1a18',canvas:'#191614',ink:'#efe4dc',accent:'#d08a54',dedge:'#c9a27e'},
 /* essentials */
 {id:'obsidian',name:'Obsidian',grp:'essential',dark:true,bg:'#09090b',panel:'#111113',canvas:'#0c0c0e',ink:'#ececf1',accent:'#a78bfa'},
 {id:'slate',name:'Slate',grp:'essential',dark:false,bg:'#e2e6ec',panel:'#f1f3f6',canvas:'#f8f9fb',ink:'#1c2430',accent:'#475f85'},
 {id:'nightshift',name:'Night shift (low glare)',grp:'access',dark:true,bg:'#0a0505',panel:'#120909',canvas:'#0d0606',ink:'#e8b4a8',accent:'#e0604a',dstroke:'#c98b7f',dedge:'#a8665a',dfill:'#160b0b',o:{'grid':'rgba(224,96,74,.05)','grid-major':'rgba(224,96,74,.1)'},
  x:`#minimap,.chip,.pchip{filter:saturate(.6)}`},
 /* accessibility: Okabe-Ito palette (colour-blind safe accents) */
 {id:'cvd-light',name:'Colour-blind safe light',grp:'access',dark:false,bg:'#e9ecef',panel:'#f7f8f9',canvas:'#ffffff',ink:'#111111',accent:'#0072b2',sel:'#d55e00',guide:'#cc79a7',dstroke:'#222222',dedge:'#0072b2',o:{danger:'#d55e00',ok:'#009e73',warn:'#b07a00'}},
 {id:'cvd-dark',name:'Colour-blind safe dark',grp:'access',dark:true,bg:'#0d0f12',panel:'#161a1f',canvas:'#111418',ink:'#f2f2f2',accent:'#56b4e9',sel:'#e69f00',guide:'#cc79a7',dstroke:'#d9d9d9',dedge:'#56b4e9',o:{danger:'#e69f00',ok:'#009e73',warn:'#f0e442'}},
 /* security */
 {id:'purpleteam',name:'Purple team',grp:'security',dark:true,bg:'#100a1a',panel:'#1a1129',canvas:'#140d21',ink:'#efe8ff',accent:'#b07cff',sel:'#ff5c7a',guide:'#3aa0ff',dedge:'#8f7cff',
  x:`#topbar{box-shadow:inset 0 -2px 0 0 transparent;border-image:linear-gradient(90deg,#ff4545,#b07cff,#3aa0ff) 1;border-bottom:2px solid}`},
 {id:'hazard',name:'Hazard',grp:'stylised',dark:true,bg:'#0f0f0f',panel:'#181818',canvas:'#121212',ink:'#f5f5f0',accent:'#ffc400',sel:'#ffc400',guide:'#ff5a1f',dstroke:'#e8e8e0',dedge:'#ffc400',font:'cond',
  x:`#topbar{border-bottom:6px solid transparent;border-image:repeating-linear-gradient(135deg,#ffc400 0 12px,#111 12px 24px) 6}#pagebar{border-top:3px solid #ffc400}
   .mbtn,.ptab,.tab,.pane-head .ttl{text-transform:uppercase;letter-spacing:.07em}.btn.primary{background:#ffc400;color:#000;border-color:#ffc400}.brand{color:#ffc400}`},
 /* stylised */
 {id:'pcb',name:'Circuit board',grp:'stylised',dark:true,bg:'#062214',panel:'#0a2e1c',canvas:'#0b3520',ink:'#e6f6ea',accent:'#e0b04a',sel:'#ffd77a',dstroke:'#e0b04a',dedge:'#d8c27a',dfill:'#0d3f26',font:'mono',
  o:{grid:'rgba(224,176,74,.07)','grid-major':'rgba(224,176,74,.16)'},stage:'radial-gradient(circle,rgba(224,176,74,.10) 1.4px,transparent 1.6px) 0 0/40px 40px,#0b3520',
  x:`.brand{color:#e0b04a}#topbar{border-bottom:1px solid #e0b04a}`},
 {id:'chalkboard',name:'Chalkboard',grp:'stylised',dark:true,bg:'#1d2622',panel:'#25302b',canvas:'#2b3832',ink:'#f1f3ee',accent:'#f6d365',sel:'#9be7ff',dstroke:'#f1f3ee',dedge:'#e9ecef',dfill:'#2b3832',
  o:{grid:'rgba(255,255,255,.035)','grid-major':'rgba(255,255,255,.07)'},stage:'radial-gradient(ellipse at 30% 20%,#33433b 0%,#2b3832 45%,#232e29 100%)',x:`#gNodes text,#gEdges text,#gFront text{letter-spacing:.02em}`},
 {id:'deepspace',name:'Deep space',grp:'retro',dark:true,bg:'#03040a',panel:'#080b16',canvas:'#05070f',ink:'#e4e9ff',accent:'#7aa2ff',sel:'#c3a6ff',dedge:'#8fb0ff',dfill:'#0b1020',
  stage:'radial-gradient(1px 1px at 12% 18%,#ffffff 50%,transparent 51%),radial-gradient(1px 1px at 72% 34%,#c8d4ff 50%,transparent 51%),radial-gradient(1.5px 1.5px at 38% 72%,#ffffff 50%,transparent 51%),radial-gradient(1px 1px at 88% 82%,#aab8ff 50%,transparent 51%),radial-gradient(ellipse at 80% 10%,#1a1f4a 0%,transparent 55%),radial-gradient(ellipse at 10% 90%,#2a1640 0%,transparent 50%),#05070f'},
 {id:'neoncity',name:'Neon city',grp:'retro',dark:true,bg:'#0b0d1c',panel:'#121530',canvas:'#0e1126',ink:'#e7ecff',accent:'#5ef2ff',sel:'#ff5ec8',guide:'#ffe45e',dstroke:'#5ef2ff',dedge:'#ff5ec8',dfill:'#151a3a',
  x:`.brand{color:#5ef2ff;text-shadow:0 0 8px rgba(94,242,255,.7)}#tools,#ctxbar{box-shadow:0 0 0 1px rgba(255,94,200,.6),0 0 16px rgba(255,94,200,.25)}`},
];
// Picker groups in display order; GRP_OF assigns the k_themes.js themes to groups.
const THEME_GROUPS=[['essential','Essentials'],['access','Accessible & low glare'],['security','Security'],['paper','Paper & print'],['nature','Nature & warm'],['retro','Retro & neon'],['stylised','Stylised'],['custom','Your themes']];
const GRP_OF={light:'essential',dark:'essential',graphite:'essential',monolith:'essential','solarized-light':'essential','solarized-dark':'essential',nord:'essential',nocturne:'essential',arctic:'essential',
  'hc-light':'access','hc-dark':'access',redteam:'security',blueteam:'security',socnight:'security',campfire:'nature',forest:'nature',ocean:'nature',sakura:'nature',sandstone:'nature',lavender:'nature',aubergine:'nature',espresso:'nature',
  cyberpunk:'retro',synthwave:'retro',phosphor:'retro',amber:'retro',vaporwave:'retro',gridrunner:'retro',blueprint:'stylised',bridge:'stylised'};
THEMES.forEach(t=>{if(!t.grp)t.grp=GRP_OF[t.id]||'essential';});
// Append the new themes (skipping ids that already exist) and inject their CSS.
{const have=new Set(THEMES.map(t=>t.id));MORE_THEMES.filter(t=>!have.has(t.id)).forEach(t=>THEMES.push(t));}
{const st=document.createElement('style');st.id='themeCss2';st.textContent=MORE_THEMES.map(themeCSS).join('');document.body.appendChild(st);}

/* ---- custom themes (stored in this browser only; they are not written into diagram files) ---- */
const CT_KEY='patchbay.customThemes';
// Custom themes from localStorage. Entries without a custom-… id or with any required colour that
// is not a #rrggbb hex value are dropped.
function loadCustomThemes(){let a=[];try{a=JSON.parse(LS.get(CT_KEY)||'[]');}catch(_){a=[];}if(!Array.isArray(a))a=[];return a.filter(t=>t&&/^custom-[a-z0-9]+$/.test(t.id)&&['bg','panel','canvas','ink','accent'].every(k=>/^#[0-9a-f]{6}$/i.test(t[k]||'')));}
// Whitelist a custom theme's fields: known colour keys (hex only), a name up to 40 characters,
// the dark flag and the font choice. Everything else is discarded.
function cleanCustom(t){const hexk=['bg','panel','canvas','ink','accent','sel','guide','dstroke','dedge','dfill'];const o={id:t.id,name:String(t.name||'My theme').slice(0,40),grp:'custom',dark:!!t.dark,custom:true};
  hexk.forEach(k=>{if(/^#[0-9a-f]{6}$/i.test(t[k]||''))o[k]=t[k].toLowerCase();});if(['mono','cond'].includes(t.font))o.font=t.font;return o;}
// Replace the custom entries in THEMES and regenerate their stylesheet.
function applyCustomThemes(){for(let i=THEMES.length-1;i>=0;i--)if(THEMES[i].custom)THEMES.splice(i,1);const list=loadCustomThemes().map(cleanCustom);THEMES.push(...list);
  let st=$('#themeCssCustom');if(!st){st=document.createElement('style');st.id='themeCssCustom';document.body.appendChild(st);}st.textContent=list.map(themeCSS).join('');}
function saveCustomTheme(t){const a=loadCustomThemes().filter(x=>x.id!==t.id);a.push(cleanCustom(t));LS.set(CT_KEY,JSON.stringify(a));applyCustomThemes();}
function deleteCustomTheme(id){LS.set(CT_KEY,JSON.stringify(loadCustomThemes().filter(x=>x.id!==id)));applyCustomThemes();if(theme===id)setTheme('system');}
applyCustomThemes();

/* ---- grouped picker with search and light/dark filter ---- */
// Picker state: light / dark filter and search text, kept between openings.
let thFilter='all',thQuery='';
function themeCardHTML(t){return`<button class="thcard" data-th="${t.id}" aria-pressed="${theme===t.id}" title="${esc(t.name)}">${t.sys?`<div class="thsys">${themePreview(THEMES[0])}${themePreview(THEMES[1])}</div>`:themePreview(t)}<span><b>${esc(t.name)}</b>${t.sys?'Light or dark, matching your OS':t.dark?'Dark':'Light'}</span>${t.custom?`<i class="thact"><u data-thedit="${t.id}" role="button" tabindex="0" title="Edit">Edit</u><u data-thdel="${t.id}" role="button" tabindex="0" title="Delete">Delete</u></i>`:''}</button>`;}
// Theme cards by group, filtered by the search text (theme or group name) and the light / dark
// filter; the custom group always ends with a "Make your own…" card.
function themeListHTML(){const q=thQuery.trim().toLowerCase();const ok=t=>(thFilter==='all'||(thFilter==='dark')===!!t.dark)&&(!q||t.name.toLowerCase().includes(q)||(THEME_GROUPS.find(g=>g[0]===t.grp)||['',''])[1].toLowerCase().includes(q));
  let h='';if(thFilter==='all'&&(!q||'follow system'.includes(q)))h+=`<div class="thgrid">${themeCardHTML({id:'system',name:'Follow system',sys:true})}</div>`;
  for(const[g,label]of THEME_GROUPS){const ts=THEMES.filter(t=>t.grp===g&&ok(t));if(g==='custom'){h+=`<h4 class="thgrp">${label}</h4><div class="thgrid">${ts.map(themeCardHTML).join('')}<button class="thcard thnew" data-thnew><span class="thplus">+</span><span><b>Make your own…</b>Start from the current theme</span></button></div>`;continue;}
    if(ts.length)h+=`<h4 class="thgrp">${label} <small>${ts.length}</small></h4><div class="thgrid">${ts.map(themeCardHTML).join('')}</div>`;}
  return(THEMES.some(ok)?'':'<p class="muted" style="margin:8px 0 0">No themes match — try another word, or make your own.</p>')+h;}
// Grouped, searchable theme picker (replaces the k_themes.js version). Custom themes have edit and
// delete buttons on their cards.
openThemes=function(){const d=openDialog('Themes',`<div class="thbar"><input type="text" id="thSearch" placeholder="Search ${THEMES.length} themes" value="${esc(thQuery)}" aria-label="Search themes"><div class="seg" role="group" aria-label="Show">${[['all','All'],['light','Light'],['dark','Dark']].map(([k,l])=>`<button data-thf="${k}" aria-pressed="${thFilter===k}">${l}</button>`).join('')}</div></div>
  <div id="thList">${themeListHTML()}</div><p class="muted" style="margin:8px 0 0">Themes change the editor and the “auto” diagram colours. Exports use the current theme unless you tick “Light colours” in Export.</p>`,'','lg');
  const re=()=>{d.querySelector('#thList').innerHTML=themeListHTML();d.querySelectorAll('[data-thf]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.thf===thFilter));};
  d.querySelector('#thSearch').addEventListener('input',e=>{thQuery=e.target.value;re();});
  d.addEventListener('click',e=>{const f=e.target.closest('[data-thf]');if(f){thFilter=f.dataset.thf;re();return;}
    const ed=e.target.closest('[data-thedit]');if(ed){e.stopPropagation();openThemeMaker(themeById(ed.dataset.thedit));return;}
    const del=e.target.closest('[data-thdel]');if(del){e.stopPropagation();const t=themeById(del.dataset.thdel);confirmBox(`Delete “${t.name}”?`,'This removes the theme from this browser.','Delete theme',()=>{deleteCustomTheme(t.id);openThemes();});return;}
    if(e.target.closest('[data-thnew]')){openThemeMaker(null);return;}
    const b=e.target.closest('[data-th]');if(!b)return;setTheme(b.dataset.th);d.querySelectorAll('[data-th]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.th===theme));});
  d.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('u[role=button]')){e.preventDefault();e.target.click();}});
  setTimeout(()=>{const a=d.querySelector('.thcard[aria-pressed="true"]');a&&a.scrollIntoView({block:'nearest'});},0);};
$('#btnTheme').onclick=()=>openThemes();

/* ---- theme maker ---- */
// Colours the theme maker exposes.
const TM_FIELDS=[['bg','Window chrome'],['panel','Panels'],['canvas','Canvas'],['ink','Text'],['accent','Accent'],['dstroke','Shape outlines'],['dedge','Connectors'],['dfill','Shape fill'],['sel','Selection']];
// The theme on screen, resolving 'system' through prefers-color-scheme.
function currentThemeObj(){const id=theme==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):theme;return themeById(id)||THEMES[0];}
// Theme maker: start from the current theme (or edit a custom one), pick colours, font and light /
// dark, or copy another theme's colours. A live preview and contrast checklist update as you go
// (text 4.5:1, outlines and connectors 3:1, button text 4.5:1). Save stores it in this browser and
// applies it; Duplicate saves a copy.
function openThemeMaker(edit){const base=edit||currentThemeObj();const tk=themeTokens(base);
  const t={id:edit?edit.id:'custom-'+Date.now().toString(36),name:edit?edit.name:(base.name+' (custom)').slice(0,40),dark:!!base.dark,font:base.font||'',
    bg:base.bg,panel:base.panel,canvas:base.canvas||base.panel,ink:base.ink,accent:base.accent,dstroke:/^#[0-9a-f]{6}$/i.test(tk['d-stroke'])?tk['d-stroke']:base.ink,dedge:/^#[0-9a-f]{6}$/i.test(tk['d-edge'])?tk['d-edge']:base.ink,
    dfill:/^#[0-9a-f]{6}$/i.test(tk['d-fill'])?tk['d-fill']:(base.canvas||base.panel),sel:/^#[0-9a-f]{6}$/i.test(tk.sel)?tk.sel:base.accent};
  const d=openDialog(edit?'Edit theme':'Make your own theme',`<div class="tmwrap"><div class="tmform">
    <label class="fld"><span>Name</span><input type="text" id="tmName" maxlength="40" value="${esc(t.name)}"></label>
    <div class="fld"><span>Base</span><div class="seg" role="group"><button data-tmdark="0" aria-pressed="${!t.dark}">Light</button><button data-tmdark="1" aria-pressed="${t.dark}">Dark</button></div></div>
    <div class="tmcols">${TM_FIELDS.map(([k,l])=>`<label class="tmc"><input type="color" data-tm="${k}" value="${t[k]}"><span>${l}</span><code>${t[k]}</code></label>`).join('')}</div>
    <label class="fld"><span>Interface font</span><select id="tmFont"><option value="">Sans</option><option value="cond"${t.font==='cond'?' selected':''}>Condensed</option><option value="mono"${t.font==='mono'?' selected':''}>Monospace</option></select></label>
    <div class="fld"><span>Start from</span><select id="tmFrom"><option value="">Pick a theme…</option>${THEMES.filter(x=>!x.custom).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>
    </div><div class="tmside"><div id="tmPrev"></div><ul id="tmChecks" class="tmchecks"></ul></div></div>`,
    `${edit?'<button class="btn" id="tmDup">Duplicate</button>':''}<span style="flex:1"></span><button class="btn" data-x>Cancel</button><button class="btn primary" id="tmSave">Save and use</button>`,'lg');
  const upd=()=>{d.querySelector('#tmPrev').innerHTML=themePreview(t);const k=themeTokens(t);const rows=[['Text on canvas',contrast(t.ink,t.canvas),4.5],['Text on panels',contrast(t.ink,t.panel),4.5],['Shape outlines on canvas',contrast(k['d-stroke'],t.canvas),3],['Connectors on canvas',contrast(k['d-edge'],t.canvas),3],['Button text on accent',contrast(k['accent-ink'],t.accent),4.5]];
    d.querySelector('#tmChecks').innerHTML=rows.map(([l,c,min])=>`<li class="${c>=min?'ok':'bad'}"><b>${c>=min?'✓':'!'}</b> ${l} <code>${c.toFixed(1)}:1</code>${c>=min?'':` <small>needs ${min}:1</small>`}</li>`).join('');
    d.querySelectorAll('[data-tm]').forEach(i=>{i.value=t[i.dataset.tm];i.parentElement.querySelector('code').textContent=t[i.dataset.tm];});d.querySelectorAll('[data-tmdark]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.tmdark===+t.dark)));};
  d.addEventListener('input',e=>{const i=e.target.closest('[data-tm]');if(i){t[i.dataset.tm]=i.value;upd();}if(e.target.id==='tmName')t.name=e.target.value;});
  d.addEventListener('change',e=>{if(e.target.id==='tmFont')t.font=e.target.value;if(e.target.id==='tmFrom'&&e.target.value){const s=themeById(e.target.value),k=themeTokens(s);Object.assign(t,{dark:!!s.dark,bg:s.bg,panel:s.panel,canvas:s.canvas||s.panel,ink:s.ink,accent:s.accent,font:s.font||''});
      ['dstroke','dedge','dfill','sel'].forEach((f,i)=>{const v=k[['d-stroke','d-edge','d-fill','sel'][i]];t[f]=/^#[0-9a-f]{6}$/i.test(v)?v:(f==='dfill'?t.canvas:f==='sel'?t.accent:t.ink);});d.querySelector('#tmFont').value=t.font;upd();}});
  d.addEventListener('click',e=>{const b=e.target.closest('[data-tmdark]');if(b){t.dark=b.dataset.tmdark==='1';upd();}});
  d.querySelector('#tmSave').onclick=()=>{t.name=(t.name||'').trim()||'My theme';saveCustomTheme(t);setTheme(t.id);closeDialog();toast(`Theme “${t.name}” saved in this browser`);};
  const dup=d.querySelector('#tmDup');if(dup)dup.onclick=()=>{const c=Object.assign({},t,{id:'custom-'+Date.now().toString(36),name:(t.name+' copy').slice(0,40)});saveCustomTheme(c);setTheme(c.id);closeDialog();openThemes();};
  upd();}
// Styles for the picker and the theme maker.
const thCSS=document.createElement('style');thCSS.textContent=`.thbar{display:flex;gap:8px;align-items:center;margin-bottom:6px;position:sticky;top:-14px;background:var(--panel);padding:6px 0;z-index:2}.thbar input{flex:1;min-width:0}
.thgrp{margin:14px 0 8px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3);font-weight:600}.thgrp small{font-family:var(--f-mono);font-weight:400;margin-left:4px}
.thcard{position:relative}.thact{position:absolute;top:10px;right:10px;display:flex;gap:4px;font-style:normal}.thact u{text-decoration:none;font-size:11px;background:var(--panel);color:var(--ink);border:1px solid var(--line-2);border-radius:5px;padding:1px 6px;cursor:pointer}.thact u:hover{border-color:var(--accent)}
.thnew{place-items:center;min-height:120px;border-style:dashed}.thplus{font-size:28px;color:var(--accent);line-height:1}
.tmwrap{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:16px}@media (max-width:700px){.tmwrap{grid-template-columns:1fr}}
.tmcols{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin:8px 0}.tmc{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:8px;padding:4px 6px;font-size:12px}
.tmc input[type=color]{width:28px;height:24px;border:0;padding:0;background:none;flex:none}.tmc span{flex:1;min-width:0}.tmc code{font-size:10.5px;color:var(--ink-3)}
.tmchecks{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:4px;font-size:12px}.tmchecks li b{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;font-size:10px;color:#fff;background:var(--ok);margin-right:4px}.tmchecks li.bad b{background:var(--danger)}.tmchecks code{font-size:11px;color:var(--ink-3)}.tmchecks small{color:var(--danger)}`;document.head.appendChild(thCSS);

