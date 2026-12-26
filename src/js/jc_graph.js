/*
 * Files of other diagram tools. Each reader (jd_office.js, je_boards.js, jf_lang.js, jg_xml.js, jh_notes.js,
 * ji_picture.js) only translates its format into the simple form below; everything after that is shared: cleaning,
 * icons, zones, layout, cable routing, one undo step, and a message that names what could not be carried over.
 *
 *   page  { name, dir, nodes:[…], edges:[…], notes:[text…], layers:[{name,visible,locked}] }
 *   node  { id, label, x,y,w,h, rot,              position and size; when a node has none, the page is laid out
 *           shape, hint, src, cells, zone, parent,  type here, or words to find an icon by; picture; table; container
 *           fill, stroke, text, dash, sw, fs, bold, align, valign, layer, data:{ip,host…}, fields:[[name,value]…] }
 *   edge  { s, t, label, start, end, dash, sw, stroke, route, pts }     s and t: a node id or a point {x,y}
 *
 * A rule for all readers: nothing disappears silently. Text without a place becomes a note on the page, and
 * everything else that is left out is counted with lose() and reported.
 */
const FILE_READERS=[];   // {id, name, test(c), read(c) -> {pages, lost}}; c = {name, ext, text, zip, json, xml}
// What went wrong, in words for the user. The details of an internal error go to the console.
function plainError(err){const m=String(err&&err.message||err);if(err instanceof RangeError||/call stack|too much recursion/i.test(m)){console.warn(err);return'it is nested too deeply';}if(err instanceof TypeError||err instanceof ReferenceError){console.warn(err);return'it is damaged, or not what its name says';}return m;}
// The smallest x or y. Math.min(...list) fails with some 100,000 entries.
const least=(L,k)=>{let m=Infinity;for(const o of L)if(o[k]<m)m=o[k];return m;};
// Browsers need a time that grows with the square of the depth to read nested HTML: 11 s for 20,000 levels.
function deepHtml(t,most=3000){let d=0;for(let i=t.indexOf('<');i>=0;i=t.indexOf('<',i+1)){const c=t.charCodeAt(i+1)|32;if(t[i+1]==='/')d=Math.max(0,d-1);else if(c>96&&c<123&&!/^(?:br|hr|img|input|meta|link|col|area|wbr|source)\b/i.test(t.substr(i+1,7))&&++d>most)return true;}return false;}
const lose=(lost,what,n=1)=>{lost.set(what,(lost.get(what)||0)+n);};

/* ---------- reading ---------- */
// The entries of a ZIP archive, from its central directory. No ZIP64 and no encryption.
function zipDir(buf){const dv=new DataView(buf),u8=new Uint8Array(buf),out=[],td=new TextDecoder();let e=-1;for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-65557);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0)throw new Error('not a zip file');const n=dv.getUint16(e+10,true);let off=dv.getUint32(e+16,true);
  for(let k=0;k<n;k++){if(off+46>buf.byteLength||dv.getUint32(off,true)!==0x02014b50)break;const flags=dv.getUint16(off+8,true),method=dv.getUint16(off+10,true),csize=dv.getUint32(off+20,true),nl=dv.getUint16(off+28,true),xl=dv.getUint16(off+30,true),cl=dv.getUint16(off+32,true),lho=dv.getUint32(off+42,true);
    const name=td.decode(u8.subarray(off+46,off+46+nl));off+=46+nl+xl+cl;if(name.endsWith('/')||lho+30>buf.byteLength)continue;const at=lho+30+dv.getUint16(lho+26,true)+dv.getUint16(lho+28,true);out.push({name,method,locked:!!(flags&1),data:u8.subarray(at,at+csize)});}
  return out;}
// An archive whose parts are unpacked when they are asked for, 150 MB in all.
function openZip(buf){const m=new Map();for(const f of zipDir(buf))m.set(f.name.replace(/\\/g,'/').replace(/^\//,''),f);let left=150<<20;const z={has:n=>m.has(n),names:[...m.keys()],
    async bytes(n){const f=m.get(n);if(!f)return null;if(f.locked)throw new Error('it is protected with a password');if(left<=0)throw new Error('it unpacks to more than 150 MB');const b=f.method===8?await inflateBytes(f.data,Math.min(left,64<<20)):f.method===0?f.data:null;if(!b)throw new Error('it uses a compression this app does not know');left-=b.length;return b;},
    async text(n){const b=await z.bytes(n);return b&&decodeText(b);},async xml(n){const t=await z.text(n);return t?xdoc(t).documentElement:null;},
    // The relationships of an Office part: id -> {type, target}.
    async rels(part){const i=part.lastIndexOf('/')+1,dir=part.slice(0,i),x=await z.xml(dir+'_rels/'+part.slice(i)+'.rels'),o={};if(x)for(const r of x.children){let t=r.getAttribute('Target')||'';if(r.getAttribute('TargetMode')!=='External'){const p=(t.startsWith('/')?t.slice(1):dir+t).split('/'),q=[];for(const s of p)s==='..'?q.pop():s!=='.'&&s&&q.push(s);t=q.join('/');}o[r.getAttribute('Id')]={type:(r.getAttribute('Type')||'').split('/').pop(),target:t};}return o;}};return z;}
// Bytes to text: UTF-8, UTF-16 with a mark at the start, or else the old Windows code page.
function decodeText(b){if(b[0]===0xff&&b[1]===0xfe)return new TextDecoder('utf-16le').decode(b);if(b[0]===0xfe&&b[1]===0xff)return new TextDecoder('utf-16be').decode(b);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}catch(_){return new TextDecoder('windows-1252').decode(b);}}
// Long runs of blanks and empty lines, which make pattern matching slow, get short. empty: how many empty lines stay.
function tidyText(t,empty=0,run=8){const pad=' '.repeat(run),re=new RegExp(`[ \\t]{${run+1},}`,'g'),out=[];let e=0;for(const l0 of String(t).replace(/\r\n?/g,'\n').split('\n')){const l=l0.trimEnd().replace(re,pad);if(l)e=0;else if(++e>empty)continue;out.push(l);}return out.join('\n');}
function xdoc(t){const d=new DOMParser().parseFromString(String(t).replace(/^\uFEFF/,'').trim(),'text/xml');if(d.getElementsByTagName('parsererror').length)throw new Error('the XML is damaged or incomplete');return d;}
// Children by local name, whatever the namespace prefix is. xsub walks a path: xsub(e,'a/b').
const xkids=(e,n)=>e?[...e.children].filter(c=>c.localName===n):[],xkid=(e,n)=>e?[...e.children].find(c=>c.localName===n):undefined,xsub=(e,path)=>path.split('/').reduce((x,n)=>x&&xkid(x,n),e);
const xall=(e,n)=>e?[...e.getElementsByTagNameNS('*',n)]:[],xat=(e,n)=>{if(!e)return null;const v=e.getAttribute(n);if(v!=null)return v;for(const a of e.attributes)if(a.localName===n)return a.value;return null;};
// "12.5mm", "3in", "40" -> pixels. unit: what a bare number means.
const UNIT={px:1,pt:96/72,pc:16,in:96,cm:96/2.54,mm:96/25.4,q:96/101.6};
function toPx(v,unit='px'){const m=String(v??'').trim().match(/^([+-]?[\d.]+(?:e[+-]?\d+)?)\s*([a-z]*)$/i);return m?+m[1]*(UNIT[(m[2]||unit).toLowerCase()]??1):NaN;}

/* ---------- values ---------- */
let colorCtx=null;const COLOR_SEEN=new Map();
// Any CSS colour as #rrggbb; 'none' for no colour, 'auto' for one that is not understood.
function toColor(v){if(v==null||v==='')return'auto';v=String(v).trim();if(/^(none|transparent)$/i.test(v))return'none';if(/^#[0-9a-f]{6}$/i.test(v))return v.toLowerCase();if(COLOR_SEEN.has(v))return COLOR_SEEN.get(v);
  let out='auto';if(v.length<80&&/^#?[\w(),.%\s/+-]+$/.test(v)){colorCtx=colorCtx||document.createElement('canvas').getContext('2d');const probe=x=>{colorCtx.fillStyle=x;colorCtx.fillStyle=v;return colorCtx.fillStyle;};const a=probe('#010203'),b=probe('#040506');
    if(a===b){const m=a.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);out=m?m[4]!=null&&+m[4]<.05?'none':'#'+[m[1],m[2],m[3]].map(x=>(+x).toString(16).padStart(2,'0')).join(''):a;}}
  if(COLOR_SEEN.size<5000)COLOR_SEEN.set(v,out);return out;}
// Names other tools use for shapes.
const SHAPE_WORDS=[[/decision|diamond|rhomb|gateway|choice/,'diamond'],[/terminat|start.?end|stadium|pill|capsule/,'terminator'],[/database|cylinder|datastore|data store|\bcan\b|storage/,'cylinder'],[/multi.?doc/,'multidoc'],[/document|\bpage\b/,'document'],[/cloud/,'cloud'],[/hexagon|preparation/,'hexagon'],[/octagon/,'octagon'],[/parallelogram|lean|\bdata\b|input.?output|stored/,'parallelogram'],
  [/trapez|manual.?(operation|input)/,'trapezoid'],[/triang|merge|extract/,'triangle'],[/predefined|subprocess|sub.?routine/,'predefined'],[/circle|connector ref|on.?page/,'circle'],[/ellips|oval|usecase|use case/,'ellipse'],[/sticky|\bnote\b|post.?it/,'note'],[/actor|person|stick.?man|umlActor/i,'actor'],[/callout|balloon|speech/,'callout'],[/chevron/,'chevron'],[/star/,'star'],[/\bplus\b|cross\b/,'plus'],[/cube|\bbox3d/,'cube'],
  [/off.?page/,'offpage'],[/right.?arrow|block.?arrow|arrow.?shape/,'arrowR'],[/round/,'rounded'],[/^text|\btext\b|label only|plain.?text/,'text'],[/package|folder/,'package'],[/component/,'component'],[/rect|square|process|\bbox\b|card/,'rect']];
const shapeByWord=w=>{w=String(w||'').toLowerCase();const f=w&&SHAPE_WORDS.find(([r])=>r.test(w));return f?f[1]:'';};
// Columns and properties with a known meaning become fields (IP, host name, VLAN…), others custom fields.
function putFields(data,fields){for(const[k0,v0]of fields||[]){const k=String(k0||'').trim(),v=String(v0??'').trim();if(!k||!v)continue;const f=k.toLowerCase().replace(/[_-]+/g,' ').replace(/\s*:$/,'');const std=Object.keys(CSV_COLS).find(c=>!['label','links','zone','page','subnet','type'].includes(c)&&CSV_COLS[c].includes(f));
    if(std&&!data[std])data[std]=v;else(data.custom=data.custom||[]).push([k,v]);}if(data.ip||data.host)data.show=true;return data;}

/* ---------- building ---------- */
// Room for the label: boxes grow with their text.
function growBox(o){const lines=o.label.split('\n'),round=['diamond','hexagon','circle','ellipse','parallelogram','cloud','triangle','octagon','component','cube'].includes(o.type),w=Math.max(0,...lines.map(l=>measure(l,o.style.fs||13)))*(round?1.7:1.15)+26;o.w=Math.round(clamp(w,90,260));
  o.h=Math.round(Math.max(o.type==='diamond'?80:o.type==='circle'?o.w:o.type==='cylinder'?64:44,wrap(o.label,o.w-14,o.style.fs||13).length*17*(round?1.6:1)+16));}
const known=v=>Number.isFinite(v);
// One page of the simple form becomes a page of the diagram (not added yet).
function graphPage(g,lost){checkSize(g.nodes.length,g.edges.length);const p=newPage(uniquePageName(String(g.name||'Imported').slice(0,80)));p.settings.route='ortho';
  if(g.layers&&g.layers.length){p.layers=g.layers.slice(0,200).map((l,i)=>({id:'L'+(i+1),name:String(l.name||'Layer '+(i+1)).slice(0,80),visible:l.visible!==false,locked:!!l.locked}));p.activeLayer=(p.layers.find(l=>l.visible&&!l.locked)||p.layers[0]).id;}
  const layer=i=>(p.layers[i]||p.layers.find(l=>l.id===p.activeLayer)||p.layers[0]).id,free=g.nodes.filter(n=>!known(n.x)||!known(n.y)),placed=g.nodes.length>0&&!free.length;
  const parents=new Set(g.nodes.map(n=>n.parent).filter(x=>x!=null)),ids=new Map(),made=[],zones=[],parentOf=new Map();
  // Drawings in other units arrive with shapes of a few pixels or a few thousand.
  let sc=1,ox=0,oy=0;if(placed){const ws=g.nodes.filter(n=>!n.zone&&n.w>0).map(n=>Math.max(n.w,n.h)).sort((a,b)=>a-b),m=ws[ws.length>>1]||100;if(m<24||m>700)sc=110/m;const pts=[...g.nodes,...g.edges.flatMap(e=>[e.s,e.t,...e.pts||[]].filter(q=>q&&known(q.x)))];ox=40-least(pts,'x')*sc;oy=40-least(pts,'y')*sc;}
  const X=v=>Math.round(v*sc+ox),Y=v=>Math.round(v*sc+oy);
  // Plain boxes become icons when this is about infrastructure: at least half of them name a device.
  const plain=g.nodes.filter(n=>!n.shape&&!n.lib&&!n.zone&&!n.src&&!n.cells&&!parents.has(n.id)),first=n=>String(n.label||'').split('\n')[0],infra=!placed&&plain.length>0&&plain.filter(n=>n.hint&&guessIcon(n.hint)||guessIcon(first(n))).length*2>=plain.length;
  for(const n of g.nodes){let label=String(n.label??'').replace(/\r\n?/g,'\n').trim(),o;const data=putFields(Object.assign({},n.data),n.fields),isZone=n.zone||!placed&&parents.has(n.id);
    // "user DB (10.20.5.12)" in a text: the address belongs into its field. A drawing keeps its words where they are.
    if(!isZone&&!placed&&!n.cells&&!n.src&&!/^(?:text|note)$/.test(n.shape||'')){const L=label.split('\n'),q=bracketAddr(L[0]);if(q.ip&&(!data.ip||data.ip===q.ip)){L[0]=q.name;label=L.join('\n');data.ip=q.ip;data.show=true;n.said=true;}}
    if(isZone){const c=label.match(/^(.*?)\s*[·|(,-]?\s*(\d+\.\d+\.\d+\.\d+\/\d+)\)?\s*$/s),cidr=c&&ipv4(c[2])?c[2]:data.cidr||'';o=addZone(p,(c&&cidr?c[1].trim()||cidr:label).replace(/\n/g,' '),zones.length,cidr);const col=[n.stroke,n.fill].map(toColor).find(x=>/^#/.test(x)&&!/^#(f[0-9a-f]){3}$|^#0{6}$/.test(x));if(col)o.style.color=col;if(n.dash)o.style.dash=n.dash;Object.assign(o.data,data);const v=label.match(/\bVLAN\s*(\d{1,4})\b/i);if(v&&!o.data.vlan)o.data.vlan=v[1];zones.push(o);}
    else if(n.src&&SAFE_IMG.test(n.src)){o=makeNode({kind:'image',type:'image',w:120,h:90,name:''},0,0);o.src=n.src;o.label=label;made.push(o);}
    else if(n.cells&&n.cells.length){o=makeNode(LIB.find(i=>i.id==='t_table'),0,0);o.cells=n.cells.slice(0,200).map(r=>r.slice(0,60).map(c=>String(c??'')));o.w=clamp(o.cells[0].length*110,160,900);o.h=Math.max(40,o.cells.length*28);o.label=label;made.push(o);}
    else{// An icon only where one was meant: by the tool's own name for the shape, or in a drawing of devices.
      let it=null;const lines=label.split('\n');if(!n.shape||n.hint){const id=n.hint&&guessIcon(n.hint)||infra&&!n.shape&&guessIcon(lines[0]);if(id)it=LIB.find(i=>i.id===id);}
      if(it){const k=lines.findIndex((l,i)=>i>0&&isAddr(l));if(k>0&&!data.ip){data.ip=lines.splice(k,1)[0].trim();data.show=true;}label=lines.join('\n');o=makeNode(it,0,0);if(placed){const z=clamp(Math.min(n.w,n.h)*sc||64,36,96);o.w=o.h=Math.round(z);}}
      else{o=makeNode(LIB.find(i=>i.id==='s_rect_basic'),0,0);o.type=n.shape||'rect';if(o.type==='text')Object.assign(o.style,{fill:'none',stroke:'none'});if(o.type==='note')o.style=Object.assign(o.style,clone((LIB.find(i=>i.kind==='shape'&&i.type==='note')||{}).style||{}));
        const s=o.style;for(const[k,v]of[['fill',n.fill],['stroke',n.stroke],['text',n.text]])if(v!=null){const c=toColor(v);if(c!=='auto')s[k]=c;}if(n.dash)s.dash=n.dash;if(n.sw>0)s.sw=clamp(+n.sw,.5,12);if(n.bold)s.bold=true;if(n.italic)s.italic=true;if(n.align)s.align=n.align;if(n.valign)s.valign=n.valign;if(n.fs>0)s.fs=Math.round(clamp(n.fs*(placed?sc:1),7,72));}
      o.label=label;if(!it&&!placed)growBox(o);if(!it&&n.said){o.style.details=true;o.h+=16;}made.push(o);}
    if(!isZone)o.data=data;o.layer=layer(n.layer);ids.set(n.id,o.id);
    if(placed){const w=Math.max(4,(n.w||0)*sc),h=Math.max(4,(n.h||0)*sc);if(o.kind==='icon'){o.x=Math.round(X(n.x)+(w-o.w)/2);o.y=Math.round(Y(n.y)+(h-o.h)/2);}else{o.x=X(n.x);o.y=Y(n.y);if(n.w>0&&n.h>0){o.w=Math.round(w);o.h=Math.round(h);}else if(o.kind==='shape')growBox(o);}if(n.rot&&o.kind!=='container')o.rot=Math.round(((n.rot%360)+360)%360);}}
  g.ids=ids;for(const n of g.nodes)if(n.parent!=null&&ids.has(n.parent)&&n.parent!==n.id)parentOf.set(ids.get(n.id),ids.get(n.parent));
  const end=q=>q&&typeof q==='object'?known(q.x)&&known(q.y)?{x:X(q.x),y:Y(q.y)}:null:ids.has(q)?{id:ids.get(q),port:'auto'}:null;
  for(const e of g.edges){const s=end(e.s),t=end(e.t);if(!s||!t||!placed&&(!s.id||!t.id)){lose(lost,'connectors without an end');continue;}if(s.id&&s.id===t.id){lose(lost,'links from a shape to itself');continue;}
    const o=makeEdge(s,t,{label:String(e.label||'').trim(),route:['ortho','straight','curved'].includes(e.route)?e.route:'ortho'});o.layer=layer(e.layer);const st=o.style;st.start=ARROWS.includes(e.start)?e.start:'none';st.end=ARROWS.includes(e.end)?e.end:'none';if(e.dash)st.dash=e.dash;if(e.sw>0)st.sw=clamp(+e.sw,.5,12);if(e.stroke){const c=toColor(e.stroke);if(/^#/.test(c)&&!/^#0{6}$/.test(c))st.stroke=c;}
    if(placed&&e.pts)o.pts=e.pts.filter(q=>known(q.x)&&known(q.y)).slice(0,200).map(q=>({x:X(q.x),y:Y(q.y)}));p.edges.push(o);}
  // Boxes drawn around other boxes are zones here; as shapes they would hide what is on them.
  if(placed)for(let i=made.length-1;i>=0;i--){const n=made[i];if(n.kind!=='shape'||!['rect','rounded'].includes(n.type)||n.rot)continue;const b=nodeBox(n),area=n.w*n.h;if(!made.some(m=>m!==n&&m.type!=='text'&&m.w*m.h<area*.8&&inside(nodeBox(m),b)))continue;
    const s=n.style,c=[s.stroke,s.fill].find(x=>/^#/.test(x||'')&&!/^#(f[0-9a-f]){3}$|^#0{6}$/.test(x))||'#64748b';n.kind='container';n.type=s.dash?'group':'zone';n.label=n.label.replace(/\n/g,' ');n.style=Object.assign(defaultStyle('container'),{color:c,dash:s.dash||''});made.splice(i,1);zones.push(n);}
  zones.sort((a,b)=>b.w*b.h-a.w*a.h);p.nodes=[...zones,...made];const c=cleanItems(p.nodes,p.edges,new Map(),p.layers.map(l=>l.id));p.nodes=c.nodes;p.edges=c.edges;
  if(!placed&&p.nodes.length){if(g.dir)compoundLayout(p,made,zones,parentOf,g.dir);else layoutToFit(p,made,zones,parentOf);}
  for(const n of g.nodes)if(String(n.label??'').length>20000)lose(lost,'texts longer than 20,000 characters, which were cut');noteColumn(p,(g.notes||[]).map(t=>cleanText(t,1e7)).filter(t=>t.trim()),layer(),lost);routeAround(p);return p;}

// Text that belongs to no shape: sticky notes beside the drawing, in columns.
// Long texts continue on the next note, many short ones share one: nothing is cut off.
function noteParts(notes,max=6000){const out=[];for(let t of notes){while(t.length>max){let k=t.lastIndexOf('\n',max);if(k<max*.5)k=t.lastIndexOf(' ',max);if(k<max*.5)k=max;out.push(t.slice(0,k).trim());t=t.slice(k).trim();}if(t)out.push(t);}if(out.length<=80)return out;const packed=[];for(const t of out){const i=packed.length-1;if(i>=0&&packed[i].length+t.length<max)packed[i]+='\n'+t;else packed.push(t);}return packed;}
function noteColumn(p,notes,layerId,lost){notes=noteParts(notes.map(t=>String(t).trim()).filter(Boolean));if(!notes.length)return;if(notes.length>400){if(lost)lose(lost,'pages of notes beyond the first 400',notes.length-400);notes.length=400;}const it=LIB.find(i=>i.kind==='shape'&&i.type==='note'),b=p.nodes.length?pageBounds(p):{x:40,y:40,w:-60,h:600};let x=b.x+b.w+60,y=b.y;const H=Math.max(600,b.h);
  for(const t of notes){const n=makeNode(it,0,0);n.label=t;n.w=230;n.h=Math.max(56,wrap(n.label,206,n.style.fs||13).length*(n.style.fs||13)*1.32+26);n.h=Math.round(n.h);n.layer=layerId;n.style.align='left';n.style.valign='top';if(y>b.y&&y+n.h>b.y+H){x+=250;y=b.y;}n.x=Math.round(x);n.y=Math.round(y);y+=n.h+16;p.nodes.push(n);}}

// Add the pages of a file as one undo step and say what came across.
const notesText=k=>k?`. ${k} line${k===1?'':'s'} without a connection ${k===1?'is':'are'} text on a sticky note`:'';
function addGraphs(r,name,what){const lost=r.lost||new Map(),pages=r.pages.filter(g=>g.nodes.length||(g.notes||[]).length),empty=r.pages.length-pages.length;if(!pages.length)throw new Error('there is nothing in it that can be drawn');if(pages.length>200)throw new Error('it has more than 200 pages');
  leaveDemo();const made=[];for(const g of pages){g.edges=g.edges||[];const p=graphPage(g,lost);made.push(p);doc.pages.push(p);}   // pushed one by one, so page names stay unique
  settleIn(made,fileTitle(name)||made[0].name);switchPage(doc.pages.indexOf(made[0]));sel.clear();selChanged();commit();refreshAll();requestAnimationFrame(()=>fit());const kept=r.score?r.kept:0,n=made.reduce((a,p)=>a+p.nodes.filter(o=>!kept||o.kind!=='shape'||o.type!=='note').length,0),e=made.reduce((a,p)=>a+p.edges.length,0),left=[...lost].map(([k,v])=>k+(v>1?` (${v})`:''));
  toast(`Imported ${n} shape${n===1?'':'s'} and ${e} connector${e===1?'':'s'} from ${what}`+(made.length>1?` on ${made.length} pages`:'')+notesText(kept)+(empty?` (${empty} empty page${empty===1?'':'s'} left out)`:'')+(left.length?`. Not carried over: ${left.slice(0,4).join(', ')}${left.length>4?` and ${left.length-4} more kinds`:''}`:''),left.length?9000:kept?6000:3500);return made;}
