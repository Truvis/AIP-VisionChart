/*
 * k_themes.js — theme engine and the first set of themes
 *
 * A theme is a handful of base colours (window chrome, panel, canvas, text, accent and a dark
 * flag). themeTokens() derives every CSS custom property the app uses from them, adjusting the
 * derived text colours until they meet contrast targets against every background they appear on
 * (WCAG 2.x contrast ratio; 4.6:1 or better for secondary text, a little above the 4.5:1 AA
 * minimum). Each theme becomes one :root[data-theme="id"] rule
 * in a generated <style> element; switching theme is a single attribute change on <html>.
 *
 * The diagram's 'auto' colours use the --d-* variables, so they follow the theme too.
 */
/* ============================== THEMES ============================== */
// Colour helpers. hx: "#rgb" / "#rrggbb" -> [r, g, b]; mix: linear blend of two colours (t = 0
// gives a, 1 gives b); rgba: colour with alpha; lum: WCAG relative luminance; contrast: WCAG
// contrast ratio, (L1 + 0.05) / (L2 + 0.05), from 1 to 21.
function hx(h){h=h.replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');return[parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];}
function mix(a,b,t){const A=hx(a),B=hx(b);return'#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join('');}
function rgba(h,a){const[r,g,b]=hx(h);return`rgba(${r},${g},${b},${a})`;}
function lum(h){const c=hx(h).map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*c[0]+.7152*c[1]+.0722*c[2];}
function contrast(a,b){const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
// All CSS variables for a theme. Surfaces and lines are blends of panel and text colour; the grid
// is the accent at low alpha; diagram colours (--d-fill, --d-stroke, --d-edge, --d-text…) derive
// from canvas and text. Then the readability pass:
//   ink-2, ink-3, d-muted   blended back towards the text colour until they reach 6:1 or 4.6:1
//                           against every surface they are drawn on
//   accent-ink              black or white, whichever contrasts more with the accent
//   accent-text             the accent, blended towards the text colour until it reaches 4.6:1
//                           on panels and on the accent tint
//   crit-*, danger-text     status colours fitted the same way
// t.o holds hand-tuned overrides that win over the derived values.
function themeTokens(t){const d=t.dark,P=t.panel,I=t.ink,A=t.accent,C=t.canvas||P;const o={
  chrome:t.bg,panel:P,'panel-2':mix(P,I,d?.06:.045),canvas:C,line:mix(P,I,d?.15:.13),'line-2':mix(P,I,d?.25:.22),ink:I,'ink-2':mix(I,P,d?.3:.28),'ink-3':mix(I,P,d?.45:.45),
  accent:A,'accent-2':mix(P,A,d?.2:.14),'accent-ink':contrast(A,'#000000')>contrast(A,'#ffffff')?'#000000':'#ffffff',grid:rgba(A,d?.07:.08),'grid-major':rgba(A,d?.15:.16),sel:t.sel||A,guide:t.guide||(d?'#ff6f9f':'#d6336c'),
  danger:d?'#f06a6a':'#c53535',ok:d?'#45c08a':'#1f8a5b',warn:d?'#e0a84a':'#b7791f','d-fill':t.dfill||(d?mix(C,I,.06):mix(C,'#ffffff',.6)),'d-stroke':t.dstroke||mix(I,C,d?.3:.22),'d-text':t.dtext||I,'d-edge':t.dedge||mix(I,C,d?.38:.32),'d-muted':mix(I,C,.42),'d-label-bg':C,
  shadow:d?'0 1px 2px rgba(0,0,0,.4),0 10px 28px rgba(0,0,0,.45)':'0 1px 2px rgba(20,30,50,.08),0 8px 24px rgba(20,30,50,.12)'};
  const bgs=[o.chrome,o.panel,o['panel-2'],o.canvas,(t.o&&t.o['accent-2'])||o['accent-2']];const fit=(t0,min,against)=>{for(let x=t0;x>=0;x-=.02){const c=mix(I,P,x);if(against.every(b=>contrast(c,b)>=min))return c;}return I;};
  o['ink-2']=fit(d?.3:.28,6,bgs);o['ink-3']=fit(.45,4.6,bgs);o['d-muted']=fit(.42,4.6,[o.canvas,o['d-label-bg']]);
  if(contrast(o['accent-ink'],A)<4.5)o['accent-ink']=contrast(A,'#000000')>=contrast(A,'#ffffff')?'#000000':'#ffffff';
  const R=Object.assign(o,t.o||{});{const a2=R['accent-2'];let c=R.accent;for(let x=0;x<=1.0001&&!(contrast(c,a2)>=4.6&&contrast(c,R.panel)>=4.6);x+=.05)c=mix(R.accent,I,x);R['accent-text']=c;}
  {const on=[R.chrome,R.panel,R['panel-2'],R.canvas].filter(Boolean);const fitT=base=>{let c=base;for(let x=0;x<=1.0001&&!on.every(b=>contrast(c,b)>=4.6);x+=.05)c=mix(base,I,x);return c;};
    R['crit-low']=fitT(mix(R.ok,I,.3));R['crit-medium']=fitT(mix(R.warn,I,.38));R['crit-high']=fitT(mix('#d4691e',I,.36));R['crit-critical']=fitT(mix(R.danger,I,.2));R['danger-text']=fitT(mix(R.danger,I,.3));}
  return R;}
// Built-in themes. Fields: id, name, dark, bg (window chrome), panel, canvas, ink (text), accent;
// optional sel / guide colours, dfill / dstroke / dedge / dtext for diagram defaults, font ('mono'
// or 'cond' UI font), stage (a CSS gradient drawn behind the canvas), x (extra CSS scoped to the
// theme) and o (token overrides). The first two (Daylight and Midnight) are 'builtin': their full
// CSS is hand-written in app.css.
const THEMES=[
 {id:'light',name:'Daylight',dark:false,bg:'#e8ecf1',panel:'#f6f8fa',canvas:'#fbfcfd',ink:'#17202b',accent:'#2457c5',builtin:true,o:{'ink-3':'#5f6b7c','d-stroke':'#3d4a5c','d-edge':'#56657d','d-fill':'#ffffff','d-muted':'#66748a'}},
 {id:'dark',name:'Midnight',dark:true,bg:'#0d1218',panel:'#131920',canvas:'#0f141b',ink:'#e3e8ef',accent:'#7398f0',builtin:true,o:{'ink-3':'#8592a4','d-stroke':'#a3b3c8','d-edge':'#8b9ab0','d-fill':'#18202a','d-muted':'#8d9aac'}},
 {id:'blueprint',name:'Blueprint',dark:true,bg:'#0a2647',panel:'#0e3260',canvas:'#123d73',ink:'#eaf3ff',accent:'#9ad7ff',dstroke:'#eaf3ff',dfill:'#123d73',dedge:'#cfe6ff',o:{grid:'rgba(255,255,255,.08)','grid-major':'rgba(255,255,255,.2)'},font:'mono'},
 {id:'graphite',name:'Graphite',dark:true,bg:'#18191c',panel:'#222428',canvas:'#1c1e21',ink:'#e6e6e6',accent:'#a9b8cc'},
 {id:'solarized-light',name:'Solarized Light',dark:false,bg:'#eee8d5',panel:'#fdf6e3',canvas:'#fdf6e3',ink:'#073642',accent:'#268bd2'},
 {id:'solarized-dark',name:'Solarized Dark',dark:true,bg:'#00212b',panel:'#073642',canvas:'#002b36',ink:'#eee8d5',accent:'#2aa198'},
 {id:'nord',name:'Nord',dark:true,bg:'#2a303c',panel:'#3b4252',canvas:'#2e3440',ink:'#eceff4',accent:'#88c0d0'},
 {id:'nocturne',name:'Nocturne',dark:true,bg:'#1e1f29',panel:'#282a36',canvas:'#23242f',ink:'#f8f8f2',accent:'#bd93f9',guide:'#ff79c6',dedge:'#ff79c6'},
 {id:'campfire',name:'Campfire',dark:true,bg:'#1d2021',panel:'#282828',canvas:'#242424',ink:'#ebdbb2',accent:'#fe8019'},
 {id:'monolith',name:'Monolith',dark:true,bg:'#1b1c18',panel:'#272822',canvas:'#22231e',ink:'#f8f8f2',accent:'#a6e22e',dedge:'#66d9ef'},
 {id:'hc-light',name:'High contrast light',dark:false,bg:'#ffffff',panel:'#ffffff',canvas:'#ffffff',ink:'#000000',accent:'#0033cc',o:{line:'#555555','line-2':'#222222','ink-2':'#1a1a1a','ink-3':'#333333','d-stroke':'#000000','d-edge':'#000000'}},
 {id:'hc-dark',name:'High contrast dark',dark:true,bg:'#000000',panel:'#000000',canvas:'#000000',ink:'#ffffff',accent:'#ffd400',o:{line:'#9a9a9a','line-2':'#dddddd','ink-2':'#f0f0f0','ink-3':'#cccccc','d-stroke':'#ffffff','d-edge':'#ffffff'}},
 {id:'cyberpunk',name:'Cyberpunk',dark:true,bg:'#08080d',panel:'#111119',canvas:'#0b0b12',ink:'#e8f7ff',accent:'#fcee0a',sel:'#00f0ff',guide:'#ff2a6d',dstroke:'#00f0ff',dedge:'#ff2a6d',dfill:'#12121c',font:'cond',
  stage:'repeating-linear-gradient(135deg,transparent 0 26px,rgba(0,240,255,.035) 26px 27px),#0b0b12',
  x:`.ibtn,.btn,.mbtn,.ptab,.tile,.chip,.pchip,.seg,.menu,.dlg,#tools,#ctxbar,#ctxPop,#minimap,.zoomrow,input[type=text],input[type=number],select,textarea,.excard,.tcard,#dataLegend{border-radius:0!important}
   .brand{color:var(--accent);text-shadow:0 0 10px rgba(252,238,10,.65)}#topbar{border-bottom:2px solid var(--accent)}#pagebar{border-top:2px solid #ff2a6d}
   .mbtn,.tab,.pane-head .ttl,.ptab{text-transform:uppercase;letter-spacing:.08em}.btn.primary{box-shadow:0 0 14px rgba(252,238,10,.45)}#tools,#ctxbar{box-shadow:0 0 0 1px #00f0ff,0 0 18px rgba(0,240,255,.25)}`},
 {id:'synthwave',name:'Synthwave',dark:true,bg:'#170a2b',panel:'#221040',canvas:'#1d0d38',ink:'#fbe9ff',accent:'#ff3cac',sel:'#2de2e6',guide:'#f9c80e',dstroke:'#2de2e6',dedge:'#ff3cac',dfill:'#24104a',
  o:{grid:'rgba(255,60,172,.10)','grid-major':'rgba(45,226,230,.22)'},stage:'linear-gradient(180deg,#170a2b 0%,#26104a 52%,#4a145e 82%,#a1305e 108%,#ff7a3c 130%)',
  x:`.brand{color:#ff62bd;text-shadow:0 0 8px rgba(255,60,172,.8),0 0 22px rgba(45,226,230,.35)}#topbar{box-shadow:0 1px 0 #ff3cac,0 8px 22px rgba(255,60,172,.22)}#pagebar{box-shadow:0 -1px 0 #2de2e6}
   .btn.primary{background:linear-gradient(90deg,#ff3cac,#784ba0 60%,#2b86c5);border-color:transparent;color:#fff}.ptab.active,.tab[aria-selected="true"]{text-shadow:0 0 8px rgba(255,60,172,.7)}`},
 {id:'bridge',name:'Bridge console',dark:true,bg:'#000000',panel:'#000000',canvas:'#04050a',ink:'#f5e6c8',accent:'#ff9c00',sel:'#9999ff',guide:'#cc6699',dstroke:'#ff9c00',dedge:'#9999ff',dfill:'#0b0b14',font:'cond',o:{line:'#3b2f45','line-2':'#5a4866'},
  x:`#topbar{border-bottom:10px solid #ff9c00;border-bottom-left-radius:44px;padding-bottom:8px}#pagebar{border-top:10px solid #cc99cc;border-top-left-radius:44px}
   #lib{border-right:8px solid #cc99cc;border-bottom-right-radius:24px}#props{border-left:8px solid #9999ff;border-bottom-left-radius:24px}
   .mbtn,.tab,.ptab,.pane-head .ttl,.btn,.cat>button{text-transform:uppercase;letter-spacing:.06em}.pane-head .ttl{background:#ff9c00;color:#000;border-radius:999px;padding:3px 12px;flex:none}
   .tab[aria-selected="true"]{background:#9999ff;color:#000;border-radius:999px;border-bottom-color:transparent}.ptab{border-radius:999px}.ptab.active{background:#cc99cc;color:#000;border-color:#cc99cc}
   .btn,.chip,.pchip,.seg,.zoomrow,#tools,#ctxbar{border-radius:999px!important}.btn.primary{background:#ff9c00;color:#000;border-color:#ff9c00}.brand{color:#ff9c00}`},
 {id:'phosphor',name:'Phosphor terminal',dark:true,bg:'#010803',panel:'#021006',canvas:'#020c05',ink:'#43ff7a',accent:'#43ff7a',dstroke:'#43ff7a',dedge:'#2fbf5c',dfill:'#031a0b',font:'mono',o:{'ink-2':'#33cc61','ink-3':'#29a34f'},
  x:`body{text-shadow:0 0 3px rgba(67,255,122,.45)}#stage::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;pointer-events:none;z-index:4;background:repeating-linear-gradient(0deg,rgba(0,0,0,.18) 0 1px,transparent 1px 3px)}`},
 {id:'amber',name:'Amber terminal',dark:true,bg:'#0b0700',panel:'#130c00',canvas:'#0e0900',ink:'#ffb000',accent:'#ffb000',dstroke:'#ffb000',dedge:'#cc8d00',dfill:'#1a1100',font:'mono',o:{'ink-2':'#d99600','ink-3':'#c28500'},
  x:`body{text-shadow:0 0 3px rgba(255,176,0,.45)}#stage::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;pointer-events:none;z-index:4;background:repeating-linear-gradient(0deg,rgba(0,0,0,.2) 0 1px,transparent 1px 3px)}`},
 {id:'redteam',name:'Red team',dark:true,bg:'#120809',panel:'#1c0e10',canvas:'#160a0c',ink:'#f4e4e4',accent:'#ff4545',dedge:'#ff7a7a'},
 {id:'blueteam',name:'Blue team',dark:true,bg:'#06111d',panel:'#0b1a2c',canvas:'#081524',ink:'#e3f0ff',accent:'#3aa0ff'},
 {id:'socnight',name:'SOC night',dark:true,bg:'#0c0f14',panel:'#141920',canvas:'#0f131a',ink:'#d8dee9',accent:'#34d399',guide:'#f59e0b'},
 {id:'arctic',name:'Arctic',dark:false,bg:'#e3eef6',panel:'#f4f9fc',canvas:'#fbfdff',ink:'#0f2a3d',accent:'#0b72b9'},
 {id:'forest',name:'Forest',dark:true,bg:'#0d1712',panel:'#14231a',canvas:'#111e17',ink:'#e2efe5',accent:'#62c27b'},
 {id:'ocean',name:'Deep ocean',dark:true,bg:'#051821',panel:'#0a2532',canvas:'#071f2a',ink:'#dff4fb',accent:'#2ec4c4'},
 {id:'sakura',name:'Sakura',dark:false,bg:'#f9e9ef',panel:'#fff6f9',canvas:'#fffafc',ink:'#3a1d28',accent:'#c63a6e'},
 {id:'sandstone',name:'Sandstone',dark:false,bg:'#ece2d2',panel:'#f7f1e7',canvas:'#fbf8f2',ink:'#3b2f22',accent:'#a85a17'},
 {id:'lavender',name:'Lavender',dark:false,bg:'#e9e5f6',panel:'#f6f4fd',canvas:'#fbfaff',ink:'#2a2340',accent:'#6447cf'},
 {id:'vaporwave',name:'Vaporwave',dark:false,bg:'#fbdff1',panel:'#fff0fa',canvas:'#f7fbff',ink:'#2b2d5c',accent:'#0090b3',guide:'#ff3fb4',dedge:'#c2389a',
  stage:'linear-gradient(135deg,#ffe3f4 0%,#e6f3ff 55%,#e9fff7 100%)',x:`.brand{color:#b8107a;text-shadow:2px 2px 0 #71e1ff}`},
 {id:'gridrunner',name:'Grid runner',dark:true,bg:'#000208',panel:'#01060f',canvas:'#000510',ink:'#c9f6ff',accent:'#00e5ff',dstroke:'#00e5ff',dedge:'#00e5ff',dfill:'#001019',o:{grid:'rgba(0,229,255,.10)','grid-major':'rgba(0,229,255,.28)'},
  x:`#tools,#ctxbar,.zoomrow,#minimap{box-shadow:0 0 0 1px #00e5ff,0 0 16px rgba(0,229,255,.35)}.brand{color:#00e5ff;text-shadow:0 0 8px rgba(0,229,255,.8)}.ptab.active,.tab[aria-selected="true"]{text-shadow:0 0 8px rgba(0,229,255,.8)}`},
 {id:'aubergine',name:'Aubergine',dark:true,bg:'#2a001c',panel:'#380a2a',canvas:'#2f0022',ink:'#f6eaf2',accent:'#f06a32'},
 {id:'espresso',name:'Espresso',dark:true,bg:'#1a130e',panel:'#251a13',canvas:'#1f160f',ink:'#f1e4d6',accent:'#d6a165'},
];
const FONT_TOK={mono:'--f-ui:var(--f-mono);',cond:'--f-ui:var(--f-cond);'};
// Generate the theme stylesheet. Built-in themes only get the fitted text colours their CSS rules
// rely on (the dark one also under prefers-color-scheme: dark when no theme is forced). Every
// other theme gets all of its tokens, its colour-scheme, optional font and stage, and its extra CSS
// with each selector prefixed by :root[data-theme="id"] so it cannot leak into other themes.
(function(){let css='';for(const t of THEMES){if(t.builtin){/* the two built-in themes keep their hand-written CSS but still need the fitted text colours the rules rely on */
    const tk=themeTokens(t);const decl=['crit-low','crit-medium','crit-high','crit-critical','danger-text','accent-text'].map(k=>`--${k}:${tk[k]};`).join('');
    css+=t.id==='dark'?`:root[data-theme="dark"]{${decl}}\n@media (prefers-color-scheme:dark){:root:not([data-theme]){${decl}}}\n`:`:root{${decl}}\n`;continue;}const tk=themeTokens(t);
  css+=`:root[data-theme="${t.id}"]{${Object.entries(tk).map(([k,v])=>`--${k}:${v};`).join('')}color-scheme:${t.dark?'dark':'light'};${t.font?FONT_TOK[t.font]:''}${t.stage?`--stage-bg:${t.stage};--canvas-ui:transparent;`:''}}\n`;
  if(t.x)css+=t.x.replace(/(^|\})\s*([^{}]+)\{/g,(m,b,sel)=>`${b}\n${sel.split(',').map(s=>`:root[data-theme="${t.id}"] ${s.trim()}`).join(',')}{`).replace(/:root\[data-theme="[^"]+"\] body/g,`:root[data-theme="${t.id}"] body`)+'\n';}
  const st=document.createElement('style');st.id='themeCss';st.textContent=css;document.body.appendChild(st);})();
const themeById=id=>THEMES.find(t=>t.id===id);
// Theme switch, replacing f_ui.js's three-way toggle: any theme id or 'system' (an unknown id
// falls back to 'system'). The library thumbnails are rebuilt with the new colours.
setTheme=function(t){if(t!=='system'&&!themeById(t))t='system';theme=t;LS.set('patchbay.theme',t);if(t==='system')document.documentElement.removeAttribute('data-theme');else document.documentElement.setAttribute('data-theme',t);
  const nm=t==='system'?'Follow system':themeById(t).name;$('#btnTheme').title='Theme: '+nm;for(const k in tileCache)delete tileCache[k];if(typeof renderLibrary==='function'&&$('#libList'))renderLibrary();requestRender();};
// Miniature of the editor in a theme's colours, for the theme cards.
function themePreview(t){const k=themeTokens(t);const bg=t.stage||k.canvas;
  return`<svg viewBox="0 0 160 96" aria-hidden="true" style="display:block;width:100%;height:auto;border-radius:6px"><rect width="160" height="96" fill="${k.chrome}"/><rect x="0" y="0" width="160" height="12" fill="${k.chrome}"/><circle cx="8" cy="6" r="2.4" fill="${k.accent}"/><rect x="14" y="4" width="26" height="4" rx="2" fill="${k['ink-2']}"/>
    <rect x="0" y="12" width="34" height="76" fill="${k.panel}"/><rect x="5" y="18" width="10" height="8" rx="2" fill="${k.accent}" fill-opacity=".5"/><rect x="18" y="18" width="10" height="8" rx="2" fill="${k['line-2']}"/><rect x="5" y="30" width="10" height="8" rx="2" fill="${k['line-2']}"/>
    <rect x="34" y="12" width="126" height="76" fill="${k.canvas}"/>${t.stage?`<rect x="34" y="12" width="126" height="76" fill="url(#g_${t.id})"/>`:''}<path d="M34 30h126M34 50h126M34 70h126M60 12v76M90 12v76M120 12v76" stroke="${k['grid-major']}" stroke-width=".6"/>
    <rect x="48" y="40" width="26" height="18" rx="3" fill="${k['d-fill']}" stroke="${k['d-stroke']}" stroke-width="1.2"/><rect x="112" y="24" width="26" height="18" rx="3" fill="${k['d-fill']}" stroke="${k['d-stroke']}" stroke-width="1.2"/><rect x="112" y="62" width="26" height="18" rx="3" fill="${k['d-fill']}" stroke="${k.sel}" stroke-width="1.6"/>
    <path d="M74 49h19V33h19M93 49v22h19" fill="none" stroke="${k['d-edge']}" stroke-width="1.3"/><rect x="0" y="88" width="160" height="8" fill="${k.chrome}"/><rect x="40" y="89.5" width="20" height="5" rx="2.5" fill="${k.accent}" fill-opacity=".8"/>
    ${t.stage?`<defs><linearGradient id="g_${t.id}" x1="0" y1="0" x2="0" y2="1">${(t.stage.match(/#[0-9a-f]{6}/gi)||[]).map((c,i,a)=>`<stop offset="${i/(Math.max(1,a.length-1))}" stop-color="${c}" stop-opacity=".9"/>`).join('')}</linearGradient></defs>`:''}</svg>`;}
// Theme picker (kk_themes2.js replaces it with a grouped, searchable version).
function openThemes(){const cards=[{id:'system',name:'Follow system',sys:true},...THEMES];
  const d=openDialog('Themes',`<div class="thgrid">${cards.map(t=>`<button class="thcard" data-th="${t.id}" aria-pressed="${theme===t.id}">${t.sys?`<div class="thsys">${themePreview(THEMES[0])}${themePreview(THEMES[1])}</div>`:themePreview(t)}<span><b>${esc(t.name)}</b>${t.sys?'Light or dark, matching your OS':t.dark?'Dark':'Light'}</span></button>`).join('')}</div><p class="muted" style="margin:0">Themes change the editor and the “auto” diagram colours. Exports use the current theme unless you tick “Light colours” in Export.</p>`,'');
  d.addEventListener('click',e=>{const b=e.target.closest('[data-th]');if(!b)return;setTheme(b.dataset.th);d.querySelectorAll('[data-th]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.th===theme));});}
$('#btnTheme').onclick=openThemes;
// View menu: the three fixed theme items become "Themes…" plus "Follow system".
(function(){const vw=MENUS[2][1];MENUS[2][1]=()=>{const a=vw().filter(x=>!(x.l||'').startsWith('Theme:'));a.push({l:'Themes…',a:openThemes},{l:'Theme: follow system',ck:()=>theme==='system',a:()=>setTheme('system')});return a;};})();
/* export in light colours */
// "Light colours" export option: resolve the theme variables with the Daylight theme applied for
// the duration of the call, then restore the user's theme.
const _rv0=resolveVars;resolveVars=function(s){if(!window._exportLight)return _rv0(s);const r=document.documentElement,prev=r.getAttribute('data-theme');r.setAttribute('data-theme','light');try{return _rv0(s);}finally{prev==null?r.removeAttribute('data-theme'):r.setAttribute('data-theme',prev);}};
