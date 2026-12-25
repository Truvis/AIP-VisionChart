/* draw.io and back without losses.
   draw.io knows no rack devices, ports, interfaces, tag colours or theme colours. What it cannot say travels with each cell:
   - Type and look in style keys of our own: vc (kind.type), vcs (every style value) and, on connectors, vcFrom / vcTo (ports),
     vcPos (label) and vcAuto (bends found automatically). draw.io ignores style keys it does not know.
   - Data in one visible property, "visionchart" (Edit > Edit Data in draw.io), as JSON. Nothing is hidden in the file: what the
     property dialog shows is all there is, and "Hide before sharing" is applied before the export, as for every format.
   On the way back, whatever was changed in draw.io wins: each native value is compared with the one the export wrote. */
const DIO_OWN='visionchart';
// One style value as text that is safe inside a draw.io style: numbers as ~12, switches as !1 and !0, lists as *JSON.
const dioEnc=v=>encodeURIComponent(cleanText(v,4000)).replace(/^[~!*]/,c=>'%'+c.charCodeAt(0).toString(16)).replace(/\*/g,'%2a');
const dioTok=v=>typeof v==='number'?'~'+v:typeof v==='boolean'?(v?'!1':'!0'):Array.isArray(v)?'*'+dioEnc(JSON.stringify(v)):dioEnc(v);
// A whole style. A theme colour ("auto") also notes the fixed colour written for draw.io, to notice a change there.
const dioPack=(style,rv)=>Object.entries(style||{}).filter(([k,v])=>k!=='tag'&&v!=null&&(typeof v!=='object'||Array.isArray(v))).map(([k,v])=>k+':'+dioTok(v)+(v==='auto'&&/^(text|fill|stroke)$/.test(k)?'*'+dioEnc(rv(v,k)):'')).join(',');
// Back to { style: as it was, fixed: the same with the colours draw.io got }.
function dioUnpack(text){const style={},fixed={};for(const kv of String(text||'').slice(0,20000).split(',')){const i=kv.indexOf(':'),k=kv.slice(0,i);if(i<1||!/^[\w-]{1,40}$/.test(k)||TRAP(k))continue;try{let t=kv.slice(i+1),v;
    if(t[0]==='~')v=+t.slice(1);else if(t[0]==='!')v=t[1]==='1';else if(t[0]==='*')v=JSON.parse(decodeURIComponent(t.slice(1)));else{const[a,b]=t.split('*');v=decodeURIComponent(a);if(b!=null)fixed[k]=decodeURIComponent(b);}
    style[k]=v;if(!(k in fixed))fixed[k]=v;}catch(_){}}return{style,fixed};}
// The draw.io style of a shape, a zone or anything drawn as a picture, and of a connector. rv turns theme colours into fixed ones.
function dioNodeStyle(n,rv){const s=n.style,font=`fontColor=${rv(s.text,'text')};fontSize=${s.fs||12};`;
  if(n.kind==='shape'&&!CUSTOM_SHAPES.has(n.type))return(SHAPE_DIO[n.type]||'rounded=0')+`;whiteSpace=wrap;html=1;fillColor=${s.fill==='none'?'none':rv(s.fill,'fill')};strokeColor=${s.stroke==='none'?'none':rv(s.stroke,'stroke')};strokeWidth=${s.sw??1.5};`+(s.dash?'dashed=1;':'')+font+`fontStyle=${(s.bold?1:0)|(s.italic?2:0)|(s.underline?4:0)};align=${s.align||'center'};verticalAlign=${s.valign||'middle'};`+(s.rx&&n.type==='rect'?`rounded=1;arcSize=${Math.round(s.rx/Math.min(n.w,n.h)*100)};absoluteArcSize=0;`:'')+(s.flipH?'flipH=1;':'')+(s.flipV?'flipV=1;':'')+(s.shadow?'shadow=1;':'');
  if(n.kind==='container')return`rounded=1;arcSize=3;container=1;collapsible=0;whiteSpace=wrap;html=1;fillColor=${s.color};opacity=${Math.round((s.fillOp??.05)*100+10)};strokeColor=${s.color};`+(s.dash?'dashed=1;':'')+`verticalAlign=top;align=left;spacingLeft=10;fontStyle=1;`+font;
  return(n.kind==='icon'&&G[n.type]?`vcIcon=${n.type};`+(s.badge&&s.badge!=='none'?`vcBadge=${s.badge};`:''):'')+'shape=image;html=1;imageAspect=0;aspect=fixed;verticalLabelPosition=bottom;verticalAlign=top;'+font+'fontStyle=1;';}
const dioEdgeStyle=(e,rv)=>{const s=e.style;return(e.route==='ortho'?'edgeStyle=orthogonalEdgeStyle;rounded=1;':e.route==='curved'?'curved=1;':'')+`html=1;strokeColor=${rv(s.stroke,'edge')};strokeWidth=${s.sw||1.75};endArrow=${ARROW_DIO[s.end]||'classic'};startArrow=${ARROW_DIO[s.start]||'none'};`+(s.dash?`dashed=1;dashPattern=${s.dash};`:'')+(s.flow?'flowAnimation=1;':'')+`fontColor=${rv(s.text,'text')};fontSize=${s.fs||11};`;};
// Tags by name: [[group, tag, colour], …]; the ids mean nothing in another document.
const dioTags=o=>(o.tags||[]).map(id=>{for(const g of doc.tagGroups||[]){if(g.kind==='vlan')continue;const t=tagOf(g,id);if(t)return[g.name||'',t.name||'',t.color||''];}return null;}).filter(Boolean);
function dioTagIds(list){const out=[];for(const r of(Array.isArray(list)?list:[]).slice(0,200)){if(!Array.isArray(r))continue;const[gn,tn,c]=r.map(x=>cleanText(x??'',200));if(!tn)continue;let g=TG().find(g=>g.kind!=='vlan'&&g.name===gn);if(!g)TG().push(g={id:uid(),name:gn,kind:'tag',chips:false,legend:false,tags:[]});let t=g.tags.find(t=>t.name===tn);if(!t)g.tags.push(t={id:uid(),name:tn,color:SAFE_COLOR.test(c||'')?c:'',hidden:false});if(!out.includes(t.id))out.push(t.id);}return out;}
// The attributes of the <object> around a cell: plain data fields one by one, everything else in the "visionchart" property,
// a link to a page or an address, and the tags also in draw.io's own form. '' when there is nothing to say.
function dioAttrs(o,p){const d=o.data||{},plain=[],own={},rest={};for(const[k,v]of Object.entries(d)){if(k==='link'||v===''||v==null)continue;if(DIO_DATA.has(k)&&typeof v==='string'&&v.trim())plain.push([k,v]);else rest[k]=v;}
  if(Object.keys(rest).length)own.data=rest;for(const k of['ifaces','portInfo','group','locked'])if(o[k]&&(typeof o[k]!=='object'||Object.keys(o[k]).length))own[k]=o[k];if(o.kind==='chart'||o.kind==='table'&&o.rot)own.cells=o.cells;const tags=dioTags(o);if(tags.length)own.tags=tags;
  let a=plain.map(([k,v])=>` ${k}="${xa(v)}"`).join('');if(Object.keys(own).length)a+=` ${DIO_OWN}="${xa(JSON.stringify(own))}"`;
  if(d.link&&doc.pages.some(q=>q.id===d.link))a+=` link="data:page/id,${xa(d.link)}"`;else if(/^https?:\/\//i.test(d.url||''))a+=` link="${xa(d.url)}"`;
  if(tags.length)a+=` tags="${xa(tags.map(t=>t[1].trim().replace(/\s+/g,'_')).join(' '))}"`;return a;}
// The "visionchart" property of a cell, or null. It comes from a file, so its values are cleaned with the rest of the page.
function dioOwn(el){const t=el&&el.getAttribute(DIO_OWN);if(!t||t.length>2e6)return null;try{const o=JSON.parse(t);return plainObj(o)?o:null;}catch(_){return null;}}
// Where a connector ends on a port, as fractions of the shape: draw.io then draws the cable at the port, too.
function dioPortAt(e,end,p){const n=e[end].id&&nodeById(e[end].id,p);if(!n||n.rot||!(n.w>0)||!(n.h>0)||!e[end].port||/^(auto|[nesw])$/.test(e[end].port))return null;const g=edgeGeom(e,p).pts,q=end==='s'?g[0]:g[g.length-1],f=(v,a,l)=>Math.round(clamp((v-a)/l,0,1)*1e4)/1e4;return q?[f(q.x,n.x,n.w),f(q.y,n.y,n.h)]:null;}
// A short fingerprint of a connector's bends, to notice bends that were moved in draw.io.
const dioBends=pts=>crc32(new TextEncoder().encode(pts.map(q=>Math.round(q.x)+' '+Math.round(q.y)).join())).toString(36);
// What a native draw.io value means here: [key in the draw.io style, how to put it into our style].
const DIO_NATIVE=[['fillColor',(s,v,n)=>{if(n.kind==='shape')s.fill=dioCol(v,'auto');}],['strokeColor',(s,v,n)=>{if(n.kind==='container'){const c=dioCol(v,'#64748b');s.color=c==='none'?'#64748b':c;}else if(n.kind==='shape')s.stroke=dioCol(v,'auto');}],
  ['fontColor',(s,v)=>{s.text=dioCol(v,'auto');}],['fontSize',(s,v)=>{if(+v>0)s.fs=+v;}],['strokeWidth',(s,v)=>{if(+v>=0)s.sw=+v;}],['dashed',(s,v)=>{s.dash=v==='1'?'8 6':'';}],['fontStyle',(s,v,n)=>{if(n.kind==='shape')Object.assign(s,{bold:!!(+v&1),italic:!!(+v&2),underline:!!(+v&4)});}],
  ['align',(s,v,n)=>{if(n.kind==='shape')s.align=v==='left'||v==='right'?v:'center';}],['verticalAlign',(s,v,n)=>{if(n.kind==='shape')s.valign=v==='top'||v==='bottom'?v:'middle';}],['rounded',(s,v,n)=>{if(n.type==='rect')s.rx=v==='1'?10:0;}],['shadow',(s,v)=>{s.shadow=v==='1';}],['flipH',(s,v)=>{s.flipH=v==='1';}],['flipV',(s,v)=>{s.flipV=v==='1';}]];
// Give an imported shape back its type and look. st: the cell's style. False when the cell was not written by VisionChart, or was
// turned into another shape in draw.io.
function dioRestore(n,st){const m=/^(\w+)\.([\w.\-]{1,60})$/.exec(st.vc||'');if(!m||!KINDS.has(m[1])||TRAP(m[2])||m[1]==='image')return false;const[,kind,type]=m;if(n.kind==='container'&&kind!=='container')return false;
  if(kind!=='container'&&kind!=='table'&&!LIB.some(i=>i.kind===kind&&i.type===type)&&!(kind==='icon'&&type==='user'))return false;
  const{style,fixed}=dioUnpack(st.vcs),o={kind,type,w:n.w,h:n.h,style:fixed};
  if(kind==='table'){if(n.kind!=='table')return false;for(const k of['fill','stroke','text','fs','header','align','headerRow'])if(n.style[k]!==undefined&&style[k]!==undefined&&n.style[k]!==fixed[k])style[k]=n.style[k];n.style=style;return true;}
  const was=parseStyle(dioNodeStyle(o,v=>v??'?'));if((was._first||'')!==(st._first||'')||(was.shape||'')!==(st.shape||''))return false;
  for(const[k,put]of DIO_NATIVE)if(was[k]!=='?'&&(was[k]||'')!==(st[k]||''))put(style,st[k],o);
  Object.assign(n,{kind,type,style});delete n.src;return true;}
// The same for a connector: its look, ports, label place and automatic bends.
function dioRestoreEdge(e,c,map){const st=c.style;if(!/^edge\b/.test(st.vc||''))return;const{style,fixed}=dioUnpack(st.vcs),was=parseStyle(dioEdgeStyle({route:e.route,style:fixed},v=>v)),same=k=>(was[k]||'')===(st[k]||'');
  const s=Object.assign({},style);for(const[k,own]of[['strokeColor','stroke'],['strokeWidth','sw'],['dashPattern','dash'],['dashed','dash'],['endArrow','end'],['startArrow','start'],['flowAnimation','flow'],['fontColor','text'],['fontSize','fs']])if(!same(k))s[own]=e.style[own];e.style=s;
  for(const[end,key,cell]of[['s','vcFrom',c.source],['t','vcTo',c.target]]){const m=/^([^|]*)\|([\w:.\-]+)\|?([\d.]*)\|?([\d.]*)$/.exec(st[key]||''),x=end==='s'?'exit':'entry';if(m&&e[end].id&&m[1]===cell&&(m[3]===''||m[3]===(st[x+'X']||'')&&m[4]===(st[x+'Y']||'')))e[end].port=m[2];}
  if(st.vcPos){const v=+st.vcPos;if(e.labelPos==null?Math.abs(v-.5)<.006:Math.abs(e.labelPos-v)<.006)e.labelPos=e.labelAuto=v;}}
