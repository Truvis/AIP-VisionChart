/*
 * Whiteboards and online editors: Excalidraw, tldraw, JSON Canvas (Obsidian), Gliffy, and the shape list that
 * Lucidchart exports as CSV. The readers return the form described in jc_graph.js.
 */
const isObj=o=>!!o&&typeof o==='object'&&!Array.isArray(o),listOf=v=>Array.isArray(v)?v.filter(isObj):[],numOr=(v,d=0)=>typeof v==='number'&&Number.isFinite(v)?v:d;
const dataImage=u=>typeof u==='string'&&SAFE_IMG.test(u)?u:'';
// Markdown in a card, as plain text.
const mdPlain=t=>String(t||'').replace(/^#{1,6}\s+/gm,'').replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g,'$2').replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/(\*\*|__|~~|`)(.+?)\1/g,'$2').trim();

/* ---------- Excalidraw: docs.excalidraw.com/docs/codebase/json-schema ---------- */
const EXC_ARROW={arrow:'open',triangle:'arrow',triangle_outline:'triangle',dot:'circle',circle:'circle',circle_outline:'ocircle',diamond:'diamond',diamond_outline:'odiamond',bar:'bar',crowfoot_many:'crow',crowfoot_one:'one',crowfoot_one_or_many:'crow',cardinality_many:'crow',cardinality_one:'one',cardinality_one_or_many:'crow',cardinality_exactly_one:'one',cardinality_zero_or_one:'one',cardinality_zero_or_many:'crow'};
function readExcalidraw(o){const lost=new Map(),els=listOf(o.elements).filter(e=>!e.isDeleted),g={name:'Excalidraw',nodes:[],edges:[],notes:[]},by=new Map(els.map(e=>[e.id,e])),inside_=new Map(),files=isObj(o.files)?o.files:{};
  for(const e of els)if(e.type==='text'&&e.containerId&&by.has(e.containerId))inside_.set(e.containerId,e);
  const st=e=>({stroke:e.strokeColor,fill:e.backgroundColor||'none',dash:e.strokeStyle==='dashed'?'8 6':e.strokeStyle==='dotted'?'2 4':'',sw:numOr(e.strokeWidth,1)}),box=e=>({x:numOr(e.x),y:numOr(e.y),w:Math.abs(numOr(e.width)),h:Math.abs(numOr(e.height)),rot:numOr(e.angle)*180/Math.PI});
  for(const e of els){const t=inside_.get(e.id),label=t?String(t.originalText||t.text||''):'';
    if(e.type==='text'){if(!inside_.has(e.containerId)||inside_.get(e.containerId)!==e)g.nodes.push(Object.assign({id:e.id,label:e.text,shape:'text',text:e.strokeColor,fs:numOr(e.fontSize,20),align:e.textAlign},box(e)));}
    else if(/^(rectangle|diamond|ellipse|embeddable|iframe)$/.test(e.type))g.nodes.push(Object.assign({id:e.id,label:label||(e.type==='embeddable'?String(e.link||''):''),shape:e.type==='rectangle'?e.roundness?'rounded':'rect':e.type==='diamond'?'diamond':e.type==='ellipse'?'ellipse':'rect',text:t&&t.strokeColor,fs:t?numOr(t.fontSize,16):0,fields:e.link&&e.type!=='embeddable'?[['Link',e.link]]:[]},st(e),box(e)));
    else if(/frame$/.test(e.type))g.nodes.push(Object.assign({id:e.id,zone:true,label:String(e.name||'Frame'),stroke:'#64748b'},box(e)));
    else if(e.type==='image'){const src=dataImage(files[e.fileId]?.dataURL);if(!src)lose(lost,'pictures that are not in the file');g.nodes.push(Object.assign({id:e.id,label:src?'':'picture',src,dash:src?'':'4 4'},box(e)));}
    else if(e.type==='arrow'||e.type==='line'){const pts=(Array.isArray(e.points)?e.points:[]).filter(q=>Array.isArray(q)&&q.length>1&&q.every(Number.isFinite)).map(q=>({x:numOr(e.x)+q[0],y:numOr(e.y)+q[1]}));if(pts.length<2)continue;const A=pts[0],B=pts[pts.length-1];
      if(e.type==='line'&&pts.length>3&&Math.hypot(A.x-B.x,A.y-B.y)<9){g.nodes.push(Object.assign({id:e.id,label},st(e),{x:Math.min(...pts.map(q=>q.x)),y:Math.min(...pts.map(q=>q.y)),w:Math.abs(numOr(e.width,1)),h:Math.abs(numOr(e.height,1))}));continue;}
      const to=(b,q)=>{let x=isObj(b)&&by.get(b.elementId);if(x&&x.type==='text'&&x.containerId&&by.has(x.containerId))x=by.get(x.containerId);return x&&!/^(arrow|line|freedraw)$/.test(x.type)?x.id:q;};
      g.edges.push(Object.assign({s:to(e.startBinding,A),t:to(e.endBinding,B),label,start:EXC_ARROW[e.startArrowhead]||'none',end:EXC_ARROW[e.endArrowhead]||'none'},st(e),e.elbowed?{route:'ortho',pts:pts.slice(1,-1)}:e.roundness&&pts.length>2?{route:'curved',pts:pts.slice(1,-1)}:lineRoute(pts)));}
    else if(e.type==='freedraw')lose(lost,'freehand strokes');else lose(lost,'elements of the type '+String(e.type).slice(0,20));}
  return{pages:[g],lost};}

/* ---------- tldraw: records of the types page, shape, binding and asset ---------- */
const TLD_COLOR={black:'#1d1d1d',grey:'#9fa8b2','light-violet':'#e085f4',violet:'#ae3ec9',blue:'#4465e9','light-blue':'#4ba1f1',yellow:'#f1ac4b',orange:'#e16919',green:'#099268','light-green':'#4cb05e','light-red':'#f87777',red:'#e03131',white:'#ffffff'},TLD_GEO={rectangle:'rect',ellipse:'ellipse',oval:'terminator',diamond:'diamond',rhombus:'parallelogram','rhombus-2':'parallelogram',triangle:'triangle',trapezoid:'trapezoid',hexagon:'hexagon',octagon:'octagon',star:'star',cloud:'cloud','arrow-right':'arrowR'},TLD_ARROW={arrow:'open',triangle:'arrow',dot:'circle',diamond:'diamond',square:'bar',bar:'bar',pipe:'bar',inverted:'triangle'};
function richPlain(d,depth=0){if(!isObj(d)||depth>40)return'';if(typeof d.text==='string')return d.text;const c=listOf(d.content).map(x=>richPlain(x,depth+1));return c.join(/^(doc|bulletList|orderedList|listItem)$/.test(d.type)?'\n':'')+(d.type==='hardBreak'?'\n':'');}
function readTldraw(o){const lost=new Map(),R=listOf(o.records),shapes=R.filter(r=>r.typeName==='shape'),by=new Map(shapes.map(s=>[s.id,s])),assets=new Map(R.filter(r=>r.typeName==='asset').map(a=>[a.id,a])),binds=R.filter(r=>r.typeName==='binding'&&r.type==='arrow');
  const M=(s,k=0)=>{const a=numOr(s.rotation),m=[Math.cos(a),Math.sin(a),-Math.sin(a),Math.cos(a),numOr(s.x),numOr(s.y)],p=by.get(s.parentId);return p&&k<30?mxMul(M(p,k+1),m):m;},pageOf=s=>{for(let k=0;by.has(s.parentId)&&k<30;k++)s=by.get(s.parentId);return s.parentId;};
  const pages=R.filter(r=>r.typeName==='page').sort((a,b)=>String(a.index)<String(b.index)?-1:1).map(pg0=>{const g={name:pg0.name||'Page',nodes:[],edges:[],notes:[]};
    for(const s of shapes.filter(s=>pageOf(s)===pg0.id).sort((a,b)=>String(a.index)<String(b.index)?-1:1)){const p=isObj(s.props)?s.props:{},m=M(s),text=typeof p.text==='string'?p.text:richPlain(p.richText),c=TLD_COLOR[p.color]||'auto',fs={s:14,m:18,l:24,xl:32}[p.size]||16,k=numOr(p.scale,1);
      const put=(w,h,x)=>{const q=mxAt(m,w/2,h/2);g.nodes.push(Object.assign({id:s.id,label:text,x:q.x-w/2,y:q.y-h/2,w,h,rot:Math.atan2(m[1],m[0])*180/Math.PI,fs},x));},dash=p.dash==='dashed'?'8 6':p.dash==='dotted'?'2 4':'';
      if(s.type==='geo')put(numOr(p.w,100)*k,(numOr(p.h,60)+numOr(p.growY))*k,{shape:TLD_GEO[p.geo]||'rect',stroke:c,fill:p.fill==='none'||!p.fill?'none':p.fill==='semi'?'#fcfffe':c==='auto'?'auto':mixColor(c,.8),dash});
      else if(s.type==='note')put(200*k,(200+numOr(p.growY))*k,{shape:'note',fill:c==='auto'||p.color==='black'?'#fce19c':mixColor(c,.6)});
      else if(s.type==='text'){const w=p.autoSize===false?numOr(p.w,120):Math.max(...text.split('\n').map(l=>measure(l,fs)),20)+8;put(w*k,(text.split('\n').length*fs*1.35+4)*k,{shape:'text',text:c});}
      else if(s.type==='frame')put(numOr(p.w,320),numOr(p.h,180),{zone:true,label:p.name||'Frame',stroke:'#64748b'});
      else if(s.type==='image'||s.type==='video'){const src=dataImage(assets.get(p.assetId)?.props?.src);if(!src)lose(lost,'pictures that are not in the file');put(numOr(p.w,120),numOr(p.h,90),{src,label:src?'':'picture'});}
      else if(s.type==='bookmark'||s.type==='embed')put(numOr(p.w,300),numOr(p.h,120),{label:String(p.url||'link')});
      else if(s.type==='arrow'||s.type==='line'){const own=['start','end'].map(e=>isObj(p[e])?p[e]:{}),pt=s.type==='line'?Object.values(p.points||{}).filter(isObj).sort((a,b)=>String(a.index)<String(b.index)?-1:1):own,P=pt.map(q=>mxAt(m,numOr(q.x),numOr(q.y)));if(P.length<2)continue;
        const to=(e,i)=>{const id=binds.find(b=>b.fromId===s.id&&b.props?.terminal===e)?.toId||own[i].boundShapeId;return by.has(id)&&!/^(arrow|line|draw|group)$/.test(by.get(id).type)?id:P[i?P.length-1:0];};
        g.edges.push({s:s.type==='line'?P[0]:to('start',0),t:s.type==='line'?P[P.length-1]:to('end',1),label:text,start:TLD_ARROW[p.arrowheadStart]||'none',end:TLD_ARROW[p.arrowheadEnd]||'none',stroke:c,dash,route:p.kind==='elbow'?'ortho':'straight',pts:P.slice(1,-1)});}
      else if(s.type==='draw'||s.type==='highlight')lose(lost,'freehand strokes');else if(s.type!=='group')lose(lost,'shapes of the type '+String(s.type).slice(0,20));}
    return g;});
  return{pages,lost};}
// A colour mixed with white: k = 0 keeps it, 1 is white.
const mixColor=(c,k)=>/^#[0-9a-f]{6}$/i.test(c)?'#'+[1,3,5].map(i=>Math.round(parseInt(c.slice(i,i+2),16)*(1-k)+255*k).toString(16).padStart(2,'0')).join(''):c;

/* ---------- JSON Canvas 1.0: jsoncanvas.org/spec/1.0 ---------- */
const CANVAS_COLOR={1:'#e5484d',2:'#f2801d',3:'#e0b400',4:'#30a46c',5:'#0fa3b1',6:'#8e4ec6'};
function readCanvas(o){const lost=new Map(),g={name:'Canvas',nodes:[],edges:[],notes:[]},col=c=>c==null?null:CANVAS_COLOR[c]||c;
  for(const n of listOf(o.nodes)){const b={id:n.id,x:numOr(n.x),y:numOr(n.y),w:numOr(n.width,200),h:numOr(n.height,60)},c=col(n.color);
    if(n.type==='group')g.nodes.push(Object.assign(b,{zone:true,label:n.label||'Group',stroke:c||'#64748b'}));else if(n.type==='file')g.nodes.push(Object.assign(b,{shape:'document',label:String(n.file||'').split('/').pop().replace(/\.md$/,'')+(n.subpath||''),stroke:c,fields:[['File',n.file]]}));
    else if(n.type==='link')g.nodes.push(Object.assign(b,{shape:'rounded',label:String(n.url||''),stroke:c,fields:[['Link',n.url]]}));else g.nodes.push(Object.assign(b,{shape:'rounded',label:mdPlain(n.text),stroke:c,fill:c?mixColor(c,.88):null}));}
  for(const e of listOf(o.edges))g.edges.push({s:e.fromNode,t:e.toNode,label:e.label,start:e.fromEnd==='arrow'?'arrow':'none',end:e.toEnd==='none'?'none':'arrow',stroke:col(e.color),route:'curved'});
  return{pages:[g],lost};}

/* ---------- Gliffy ---------- */
// There is no public description of this format. Written from general knowledge, never tested with a file from Gliffy.
function readGliffy(o){const lost=new Map(),one=(st,name)=>{const g={name:name||o.metadata?.title||'Gliffy',nodes:[],edges:[],notes:[]},idOf=new Map();
    const plain=h=>htmlText(String(h||'')).trim(),walk=(list,ox,oy,owner)=>{for(const n of listOf(list).sort((a,b)=>(+a.order||0)-(+b.order||0))){const G=isObj(n.graphic)?n.graphic:{},x=ox+numOr(n.x),y=oy+numOr(n.y),w=numOr(n.width),h=numOr(n.height),uid_=String(n.uid||'');idOf.set(n.id,owner??n.id);
        if(G.type==='Line'){const L=G.Line||{},P=(Array.isArray(L.controlPath)?L.controlPath:[]).filter(Array.isArray).map(q=>({x:x+numOr(q[0]),y:y+numOr(q[1])}));if(P.length<2)continue;const c=n.constraints||{},t=listOf(n.children).map(k=>plain(k.graphic?.Text?.html)).filter(Boolean).join('\n');
          g.edges.push(Object.assign({sid:c.startConstraint?.StartPositionConstraint?.nodeId,tid:c.endConstraint?.EndPositionConstraint?.nodeId,A:P[0],B:P[P.length-1],label:t,start:+L.startArrow?'arrow':'none',end:+L.endArrow?'arrow':'none',stroke:L.strokeColor,sw:numOr(L.strokeWidth),dash:L.dashStyle?'6 4':''},lineRoute(P)));continue;}
        const kids=listOf(n.children),texts=kids.filter(k=>k.graphic?.type==='Text'),rest=kids.filter(k=>k.graphic?.type!=='Text'&&(k.graphic||listOf(k.children).length)),S=G.Shape||{},own=G.type==='Text'?plain(G.Text?.html):texts.map(k=>plain(k.graphic.Text?.html)).filter(Boolean).join('\n');
        if(!G.type&&!own){walk(kids,x,y,owner);continue;}
        const word=uid_.split('.').slice(-1)[0].replace(/_/g,' '),lib=/network|cisco|aws|azure|google|cloud/i.test(uid_);if(G.type!=='Text'||own)g.nodes.push({id:n.id,label:own,x,y,w,h,rot:numOr(n.rotation),shape:G.type==='Text'?'text':lib&&guessIcon(word)?'':shapeByWord(word)||'rect',hint:lib?word:'',fill:S.fillColor,stroke:S.strokeColor,sw:numOr(S.strokeWidth),src:dataImage(G.Image?.url)});
        for(const k of texts)idOf.set(k.id,n.id);walk(rest,x,y);}};
    walk(st.objects,0,0);for(const e of g.edges){const a=idOf.get(e.sid),b=idOf.get(e.tid),has=i=>g.nodes.some(n=>n.id===i);e.s=has(a)?a:e.A;e.t=has(b)?b:e.B;}return g;};
  const pages=Array.isArray(o.pages)?listOf(o.pages).map(p=>one(p.scene||{},p.title)):[one(o.stage||{})];return{pages,lost};}

/* ---------- Lucidchart: File > Export > CSV of shape data ---------- */
// The column names are not documented by Lucid. Never tested with a file from Lucidchart.
function readLucidCsv(text){const lost=new Map(),R=parseCSV(text),H=R[0].map(h=>h.trim().toLowerCase()),at=n=>H.indexOf(n),v=(r,n)=>at(n)<0?'':String(r[at(n)]??'').trim(),pages=new Map(),areas=H.map((h,i)=>/^text area/.test(h)?i:-1).filter(i=>i>=0),std=new Set(['id','name','shape library','page id','contained by','group','line source','line destination','source arrow','destination arrow','status','comments']);
  const page=id=>{if(!pages.has(id))pages.set(id,{name:'Lucidchart',nodes:[],edges:[],notes:[],dir:'TB'});return pages.get(id);},arrow=a=>!a||/^none$/i.test(a)?'none':/open/i.test(a)?'open':/diamond/i.test(a)?'diamond':/circle|dot/i.test(a)?'circle':/many|crow/i.test(a)?'crow':'arrow';
  for(const r of R.slice(1)){const id=v(r,'id'),name=v(r,'name'),label=areas.map(i=>String(r[i]??'').trim()).filter(Boolean).join('\n');if(/^document$/i.test(name))continue;if(/^page$/i.test(name)){page(id).name=label||'Page';continue;}const g=page(v(r,'page id'));
    if(v(r,'line source')||v(r,'line destination')||/^line$/i.test(name)){g.edges.push({s:v(r,'line source'),t:v(r,'line destination'),label,start:arrow(v(r,'source arrow')),end:arrow(v(r,'destination arrow'))});continue;}
    const fields=H.map((h,i)=>std.has(h)||/^text area/.test(h)?null:[R[0][i],r[i]]).filter(f=>f&&f[1]),shape=shapeByWord(name),icon=(!shape||shape==='rect'||shape==='cylinder')&&guessIcon(name);g.nodes.push({id,label:label||name,shape:icon?'':shape,hint:icon?name:'',parent:v(r,'contained by').split(/[|,;]/)[0]||null,fields});}
  return{pages:[...pages.values()],lost};}

FILE_READERS.push(
  {id:'excalidraw',name:'Excalidraw',test:c=>c.json&&/^excalidraw/.test(c.json.type||'')&&Array.isArray(c.json.elements),read:c=>readExcalidraw(c.json)},
  {id:'tldraw',name:'tldraw',test:c=>c.json&&(c.json.tldrawFileFormatVersion!=null||Array.isArray(c.json.records)&&c.json.records.some(r=>r&&r.typeName==='shape')),read:c=>readTldraw(c.json)},
  {id:'canvas',name:'JSON Canvas',test:c=>c.json&&(c.ext==='canvas'||Array.isArray(c.json.nodes)&&c.json.nodes.length>0&&c.json.nodes.every(n=>isObj(n)&&/^(text|file|link|group)$/.test(n.type)&&'width'in n)),read:c=>readCanvas(c.json)},
  {id:'gliffy',name:'Gliffy',test:c=>c.json&&(/gliffy/i.test(c.json.contentType||'')||isObj(c.json.stage)&&Array.isArray(c.json.stage.objects)),read:c=>readGliffy(c.json)},
  {id:'lucid',name:'Lucidchart',test:c=>!!c.text&&/^\uFEFF?"?id"?,"?name"?,"?shape library"?,/i.test(c.text),read:c=>readLucidCsv(c.text)});
