/*
 * yc_cords.js: patch cords, and single ports on the canvas
 *
 * A cable that is plugged into a socket of a faceplate (rack device, switch, patch panel, wall jack) lies in front of
 * the devices, as it does in a real rack: sceneItems() in d_core.js puts it in a layer of its own (inFront). The way it
 * takes is worked out in yc_ways.js; this file says how thick it is and what its ends look like (cordLook) and where its
 * label finds room (cordLabels). The second half is about ports under the pointer: the hover card, a cable drawn from or
 * dropped on a socket, and the double-click that opens the row of the port in the inspector.
 */
/* ============================== PATCH CORDS ============================== */
/* ---- how it is drawn ---- */
// A patch cord, from one socket to another, has no direction and so no arrow tips; a named traffic flow has.
const isCord=(e,p=pg())=>!!(socketAt(e,'s',p)&&socketAt(e,'t',p))&&!e.data?.flow;
const _tipsC0=tipsOf;tipsOf=(e,p=pg())=>isCord(e,p)?{start:'none',end:'none'}:_tipsC0(e,p);
sunkWay=(e,p)=>{const c=cutsAt(e,p);return!!(c&&c.under.length);};
// Line width factor, plugs, and which pieces are not drawn as usual (cuts).
// A number beside a socket would lie under the cable that leaves on that side: it is written over it again.
cordLook=function(e,p,g){const a=socketAt(e,'s',p),b=socketAt(e,'t',p);if(!a&&!b)return null;const k=cordScale(a,b),sw=(e.style.sw||1.75)*k,nums=[];
  const plug=(f,q,next)=>{const N=f.n&&!isHidden(f.n,p)&&portNums(f.n,f.L);if(N&&N.out&&!f.n.rot){const y=f.n.y+N.y(f.q),up=y<f.n.y+f.q.y;if(up===next.y<q.y)nums.push({x:f.n.x+f.q.x,y,fs:N.fs,t:String(f.q.num)});}return{x:q.x,y:q.y,r:Math.max(sw*.85,Math.min(f.q.w,f.q.h)*.15)};};
  // A tip at a socket is no larger than the socket, and no longer than the straight bit in front of it, or it would cover the neighbours.
  const P=g.pts,m=P.length-1,tip=(f,a,b)=>f?Math.min(f.q.w*1.3,Math.max(2.4,g.segs?polyLen(g.segs[a?g.segs.length-1:0]):Math.hypot(b.x-P[a].x,b.y-P[a].y))):Infinity;return{k,tip:[tip(a,0,P[1]),tip(b,m,P[m-1])],cuts:cutsAt(e,p),plugs:[a&&plug(a,P[0],P[1]),b&&plug(b,P[m],P[m-1])].filter(Boolean),nums};};
// From a label beside the cables to its own cable.
function leadMarkup(s,color){return`<path d="M${s.lead.map(q=>r1(q.x)+' '+r1(q.y)).join('L')}" style="fill:none;stroke:${color};stroke-width:${s.lw||.8};stroke-opacity:.75;stroke-linejoin:round" pointer-events="none"/>`;}
// A label that hangs on its cable like a paper flag: small, upright, one line.
function flagMarkup(t,s,color,ink){const f=s.flag,up=f.s<0;return leadMarkup(s,color)+`<text transform="translate(${r1(f.x+f.fs*.36)} ${r1(f.y)}) rotate(-90)" text-anchor="${up?'start':'end'}" style="font:600 ${f.fs}px var(--f-ui);fill:${ink};paint-order:stroke;stroke:var(--d-label-bg);stroke-width:${r1(f.fs*.25)}px;stroke-linejoin:round">${esc(flagText(t))}</text>`;}
const flagText=t=>{t=String(t).replace(/\s+/g,' ').trim();return t.length>28?t.slice(0,27)+'…':t;};

// Where a panel writes its name. The drawing of a panel asks for its node, as when the node itself is drawn.
function faceText(n){const was=_pmNode;_pmNode=n;try{return shapeMarkup(n.type,n.w,n.h,n.style).tb;}finally{_pmNode=was;}}
// The name on a device, { box, markup }: for writing it on top of the cables that cross it.
function faceName(n,p){let box,t='';if(n.kind==='rackdev'){const N=rackName(n);if(N){box=N.box;t=N.text(true);}}
  else if(n.type==='portpanel'&&n.label){const s=n.style,tb=faceText(n),fs=tb.fs||s.fs||13,lines=wrap(n.label,Math.max(20,tb.w),fs,s.bold,s.font),th=lines.length*fs*1.25,w=Math.max(...lines.map(l=>measure(l,fs,s.bold,s.font))),al=s.align==='left'?'start':s.align==='right'?'end':'middle',x=al==='start'?tb.x:al==='end'?tb.x+tb.w:tb.x+tb.w/2,y=s.valign==='top'?tb.y+fs:s.valign==='bottom'?tb.y+tb.h-th+fs*.95:tb.y+(tb.h-th)/2+fs*.92;
    box={x:al==='start'?x:al==='end'?x-w:x-w/2,y:y-fs*.8,w,h:th};t=textBlock(lines,x,y,fs,col(s.text,'text'),{anchor:al,bold:s.bold,italic:s.italic,u:s.underline,fam:s.font,halo:true});}
  const o=n.style?.opacity??1;return box?{box:{x:n.x+box.x,y:n.y+box.y,w:box.w,h:box.h},markup:`<g transform="translate(${r1(n.x)} ${r1(n.y)})" pointer-events="none"${o<1?` opacity="${o}"`:''}>${t}</g>`}:null;}
// While a tag is highlighted, the names of faded devices stay as faded as these are.
frontNames=function(p,cables,forExport){if(!cables.length)return[];const ways=cables.filter(e=>!tagHidden(e,p)).map(e=>{const P=drawnGeom(e,p).pts;return Object.assign(wayBox(P),{P});}),out=[];
  for(const n of p.nodes){if(n.rot||n.kind!=='rackdev'&&n.type!=='portpanel'||isHidden(n,p)||fadesOn(p,forExport)&&!hlHas(n,p))continue;const N=faceName(n,p);if(!N)continue;const b=N.box;if(ways.some(w=>w.x1<b.x+b.w&&w.x2>b.x&&w.y1<b.y+b.h&&w.y2>b.y&&shapesHit(w.P,[b])))out.push([n.id+' name',N.markup]);}
  return out;};

/* ---- where labels go ---- */
// The labels of the cables in front, for a whole page: cable id -> { x, y, at } and, where the label is not on its cable,
// lead (the line to it), flag or k (its scale); at is the box it fills. A label lies on its cable where that is beside the
// faceplates. In a rack there is no such place, so it moves to the nearest free unit, with a thin line to its socket. When
// the labels of a whole bundle find no room like that, they hang as small flags at their sockets, stand beside the rack, or
// hang over blanking panels; only where nothing is free do they stay on the faces, small.
// A place chosen by hand (labelPos) is kept. Such a label is as large as it would be at its automatic place (as), and that
// place stays reserved, so that the labels of the other cables do not change when one is moved.
let _spots={};
const SPOTS_MAX=2500;   // more labels than this are not worth a search: they lie on the middle of their cables, small
function cordLabels(p){if(_spots.p===p&&_spots.rev===docRev)return _spots.by;const by=new Map(_moving?_moving.by:[]);_spots={p,rev:docRev,by};if(_sockets)return findSpots(p,by);
  _sockets=new Map();_ends.p=null;try{return findSpots(p,by);}finally{_sockets=null;_ends.p=null;}}
// In the frames of a drag only the labels of the cables that move are placed again; the full redraw at its end sees to the
// others.
let _moving=null;
// Boxes sorted into squares, so that a new one is compared only with those around it.
function boxBag(size=64){const M=new Map(),c=v=>Math.floor(v/size);return{add(b){for(let i=c(b.x),I=c(b.x+b.w);i<=I;i++)for(let j=c(b.y),J=c(b.y+b.h);j<=J;j++){const k=i*65536+j,l=M.get(k);if(l)l.push(b);else M.set(k,[b]);}},
    some(b,m,f){for(let i=c(b.x-m),I=c(b.x+b.w+m);i<=I;i++)for(let j=c(b.y-m),J=c(b.y+b.h+m);j<=J;j++){const l=M.get(i*65536+j);if(l)for(const o of l)if(f(o))return true;}return false;},
    // Does one of them touch b, or come closer than g? With blanks, blanking panels do not count.
    hit(b,g,blanks){for(let i=c(b.x-g),I=c(b.x+b.w+g);i<=I;i++)for(let j=c(b.y-g),J=c(b.y+b.h+g);j<=J;j++){const l=M.get(i*65536+j);if(l)for(let k=0;k<l.length;k++)if(boxesHit(b,l[k],g)&&!(blanks&&l[k].blank))return true;}return false;},
    // How many of them touch b?
    count(b){const S=new Set();for(let i=c(b.x),I=c(b.x+b.w);i<=I;i++)for(let j=c(b.y),J=c(b.y+b.h);j<=J;j++){const l=M.get(i*65536+j);if(l)for(const o of l)if(boxesHit(b,o,0))S.add(o);}return S.size;}};}
// Do two boxes touch, or come closer than g?
const boxesHit=(a,b,g=1.5)=>a.x<b.x+b.w+g&&a.x+a.w+g>b.x&&a.y<b.y+b.h+g&&a.y+a.h+g>b.y;
// Numbers and texts as one short key. Two sums, so that different lists do not get the same key by chance.
function sumOf(){const S=new Int32Array([17,5381]),i=v=>{const a=Math.imul(S[0]^v,16777619),b=S[1];S[0]=a^a>>>15;S[1]=Math.imul(b+v|0,48271)^(b>>>13);},n=v=>{i(Math.round(v*50)|0);return o;},o={n,add:f=>{i(f.a);i(f.b);return o;},box:(q,x,y)=>{n(q.x-x);n(q.y-y);n(q.w);n(q.h);return o;},t:s=>{s=String(s);n(s.length);for(let k=0;k<s.length;k++)i(s.charCodeAt(k));return o;},get sum(){return{a:S[0],b:S[1]};},get key(){return S[0]+' '+S[1];}};return o;}
// Boxes as columns, each with a point (x, y) and two numbers (f, g) that say what it is: every bundle goes through all of them.
// p and q say the same by the exact place (partOf); in the frames of a drag nobody asks for them.
const pile=()=>({x1:[],y1:[],x2:[],y2:[],x:[],y:[],f:[],g:[],of:[],p:[],q:[]}),onPile=(L,x1,y1,x2,y2,x,y,f,g)=>{L.x1.push(x1);L.y1.push(y1);L.x2.push(x2);L.y2.push(y2);L.x.push(x);L.y.push(y);L.f.push(f);L.g.push(g);L.of.push(null);},
  boxOnPile=(L,b)=>{if(!_moving){const e=exactly(b.x,b.y,b.w,b.h,b.blank?1:0);L.p.push(e[0]);L.q.push(e[1]);}onPile(L,b.x,b.y,b.x+b.w,b.y+b.h,b.x,b.y,(Math.round(b.w*50)|0)*2+(b.blank?1:0),Math.round(b.h*50)|0);};
// Numbers as two sums, to the last digit.
const _bits=new Float64Array(1),_words=new Int32Array(_bits.buffer);
function exactly(...N){let a=17,b=5381;for(const v of N){_bits[0]=v;for(const w of[_words[0],_words[1]]){a=Math.imul(a^w,16777619);a^=a>>>15;b=Math.imul(b+w|0,48271)^(b>>>13);}}return[a,b];}
// What of a pile reaches into R, without what belongs to G, in its order and as seen from (x, y): added to the sum s.
function sumNear(s,L,R,G,x,y){let a=17,b=5381,n=0;const{x1,y1,x2,y2,of}=L;for(let i=0;i<x1.length;i++){if(x1[i]>R.x2||x2[i]<R.x1||y1[i]>R.y2||y2[i]<R.y1||of[i]===G)continue;const p=Math.imul(Math.round((L.x[i]-x)*50),-1640531535)^L.f[i],q=Math.imul(Math.round((L.y[i]-y)*50),-2048144789)^L.g[i];
    a=Math.imul(a^p,16777619);a^=a>>>15;a=Math.imul(a^q,16777619);a^=a>>>15;b=Math.imul(b+q|0,48271)^(b>>>13);b=Math.imul(b+p|0,48271)^(b>>>13);n++;}s.add({a,b}).n(n);}
// The form of a way, wherever it lies. no: every way has a number of its own.
let _forms=0;
const formOf=g=>{if(!g.form){const s=sumOf(),q=g.pts[0];for(const o of g.pts){s.n(o.x-q.x);s.n(o.y-q.y);}g.form=s.sum;g.form.no=++_forms;}return g.form;};
// Places that were found before: a bundle whose surroundings are the same as then gets the same places again, wherever on
// the page it is now. That is what makes typing a label, or dragging a rack, on a page with hundreds of cables quick.
const _found=new Map();
// A bundle has many others around it, and with every letter that is typed into one label the surroundings of all of them change. Most of
// them would find the same places again. So the last search of each bundle is kept with all that it depended on: the cables themselves (own), and what
// lies in the area in which it has looked (asked): shapes, labels and cables (all). While that is the same, so is what it found.
const _searched=new Map();
const noBox=()=>({x1:1e9,y1:1e9,x2:-1e9,y2:-1e9}),widen=(B,b)=>{if(b.x<B.x1)B.x1=b.x;if(b.y<B.y1)B.y1=b.y;if(b.x+b.w>B.x2)B.x2=b.x+b.w;if(b.y+b.h>B.y2)B.y2=b.y+b.h;};
// What of a pile lies in this area, or up to 4 px beside it, in its order and by its exact place, as one sum.
function partOf(L,B){let a=17,b=5381,n=0;for(let i=0;i<L.x1.length;i++)if(L.x1[i]<B.x2+4&&L.x2[i]>B.x1-4&&L.y1[i]<B.y2+4&&L.y2[i]>B.y1-4){a=Math.imul(a^L.p[i],16777619);a^=a>>>15;b=Math.imul(b+L.q[i]|0,48271)^(b>>>13);n++;}return[a,b,n];}
const flagLine=(e,p)=>{const d=shownData(e,p);return flagText([...String(e.label||'').split('\n'),d.proto,d.attack].filter(Boolean).join(' · '));};
const findSpots=holding(function(p,by){if(!p.edges.some(isPlugged))return by;const P=planOf(p),L=[],ways=[],lines=pile(),around=pile(),taken=pile(),moves=e=>!_moving||_moving.ids.has(e.id)||_moving.ids.has(e.s.id)||_moving.ids.has(e.t.id),box=(x,y,w,h)=>({x:x-w/2,y:y-h/2,w,h});
  const lies=(o,k)=>{const q=pointAt(o.g,o.e.labelPos??.5);return{x:q.x,y:q.y,k:k===1?undefined:k,at:box(q.x,q.y,o.z.w*k,o.z.h*k)};},settle=(o,s)=>{let v=s;if(o.hand){v=lies(o,s.flag?s.flag.fs/(o.e.style.fs||11):s.k||1);v.as=s;}v.for=o.W.g;v.z=o.z;by.set(o.e.id,v);};
  for(const e of p.edges){if(!isPlugged(e)||e[WAY]||!moves(e))continue;const was=by.get(e.id);by.delete(e.id);if(!P.ways.has(e.id)||tagHidden(e,p))continue;const W=wayOf(e,p),z=cableLabel(e,p),o={e,z,g:W.g.pts,W,a:W.a,b:W.b,hand:e.labelPos!=null&&e.labelPos!==e.labelAuto};
    // While only its text is pulled along, or something else about the cable changes, its place stays reserved.
    if(z&&was&&was.for===W.g&&was.z.w===z.w&&was.z.h===z.h){settle(o,was.as||was);continue;}const b=boxOfWay(W.g),f=formOf(W.g),q=o.g[0];o.at=ways.length;ways.push(o);lines.p.push(f.no);lines.q.push(f.no);onPile(lines,b.x1,b.y1,b.x2,b.y2,q.x,q.y,f.a,f.b);if(z)L.push(o);}
  if(!L.length)return by;const tiny=o=>Math.max(.25,Math.min(1,(o.a||o.b).q.h*1.1/o.z.h));
  if(L.length>SPOTS_MAX){for(const o of L)by.set(o.e.id,lies(o,tiny(o)));return by;}
  const groups=new Map();for(const o of L){const k=o.e.s.id&&o.e.t.id?pairOf(o.e):o.e.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(o);}
  // What a label must not lie on: devices, names, title bars, the rails of a rack.
  const solid=[],near=boxBag(),put=boxBag();for(const n of p.nodes){if(!isShown(n,p))continue;if(n.kind==='container'){solid.push(...titleBoxes(n));if(isRack(n)){const k=20*rackK(n);solid.push({x:n.x,y:n.y,w:k,h:n.h},{x:n.x+n.w-k,y:n.y,w:k,h:n.h});}continue;}
    const b=nodeBox(n),l=labelBox(n);b.blank=n.kind==='rackdev'&&/^(blank|cable)/.test(n.type);solid.push(b);if(n.kind==='rackdev'&&l.w>b.w+1)solid.push({x:b.x+b.w,y:b.y,w:l.x+l.w-b.x-b.w,h:b.h});else if(n.type==='portpanel'&&l.h>b.h+1)solid.push({x:l.x,y:b.y+b.h,w:l.w,h:l.h-b.h});const m=nameBox(n);if(m)solid.push(m);}
  for(const b of solid){near.add(b);boxOnPile(around,b);}const take=b=>{put.add(b);boxOnPile(taken,b);};for(const s of by.values())take(s.at);
  // Every piece of a cable in front: a label beside the devices must not look as if it belonged to another cable.
  let bits=null;const pieces=()=>{const B=boxBag(120);for(const o of ways){const Q=o.g;for(let i=1;i<Q.length;i++){const a=Q[i-1],b=Q[i],x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);B.add({x,y,w:Math.abs(b.x-a.x),h:Math.abs(b.y-a.y),x2:Math.max(a.x,b.x),y2:Math.max(a.y,b.y),o});}}return B;},
    alone=(b,me)=>{if(!bits)bits=pieces();widen(asked.lines,b);const x1=b.x-2,y1=b.y-2,x2=x1+(b.w+4)-1,y2=y1+(b.h+4)-1;return!bits.some(b,2,q=>q.o!==me&&q.x2>x1+1&&q.x<x2&&q.y2>y1+1&&q.y<y2);};
  const open=(b,own,blanks)=>{widen(asked.boxes,b);return!near.hit(b,1,blanks)&&!put.hit(b,1.5)&&!(own&&own.some(o=>boxesHit(b,o)));},count=b=>{widen(asked.boxes,b);return put.count(b);},place=spotFinder({open,alone,count,box,p,tiny});
  let asked={boxes:noBox(),lines:noBox()};const racks=p.nodes.filter(isRack).flatMap(r=>[r.id,r.x,r.y,r.w,r.h,r.rot,r.style.rk]),search=(k,G)=>{if(_moving)return place(G);const own=[...racks];for(const o of G){own.push(o.W.g,o.z.w,o.z.h,o.text=flagLine(o.e,p));for(const f of[o.a,o.b])if(f)own.push(f.L,f.q,f.n.id,f.n.x,f.n.y,f.n.w,f.n.h,f.n.rot);}
    const all=A=>[...partOf(around,A.boxes),...partOf(taken,A.boxes),...partOf(lines,A.lines)],m=_searched.get(k);if(m&&sameList(m.own,own)&&sameList(m.all,all(m.asked)))return m.R;
    asked={boxes:noBox(),lines:noBox()};const R=place(G);_searched.set(k,{own,asked,all:all(asked),R});return R;};
  for(const[k,G]of groups){const{key,x,y}=surroundings(G,{lines,around,taken,P});let R=_found.get(key);if(!R){R=search(k,G);_found.set(key,{S:R.S.map(s=>shifted(s,-x,-y)),own:R.own.map(b=>({x:b.x-x,y:b.y-y,w:b.w,h:b.h}))});if(_found.size>3000)for(const k of _found.keys()){_found.delete(k);if(_found.size<2000)break;}}
    else R={S:R.S.map(s=>shifted(s,x,y)),own:R.own.map(b=>({x:b.x+x,y:b.y+y,w:b.w,h:b.h}))};
    R.own.forEach(take);G.forEach((o,i)=>settle(o,R.S[i]));}
  if(!_moving)for(const k of _searched.keys())if(!groups.has(k))_searched.delete(k);return by;});
const shifted=(s,x,y)=>{const o=Object.assign({},s,{x:s.x+x,y:s.y+y,at:{x:s.at.x+x,y:s.at.y+y,w:s.at.w,h:s.at.h}});if(s.lead)o.lead=s.lead.map(q=>({x:q.x+x,y:q.y+y}));if(s.flag)o.flag=Object.assign({},s.flag,{x:s.flag.x+x,y:s.flag.y+y});return o;};
// Everything the places of a bundle depend on, as a key: its cables, sockets and texts, and what lies as near as its labels
// could go. All of it as seen from the bundle (x, y).
function surroundings(G,{lines,around,taken,P}){const f0=G[0].a||G[0].b,x=f0.n.x,y=f0.n.y,s=sumOf(),R={x1:1e9,y1:1e9,x2:-1e9,y2:-1e9},grow=(x1,y1,x2,y2)=>{R.x1=Math.min(R.x1,x1);R.y1=Math.min(R.y1,y1);R.x2=Math.max(R.x2,x2);R.y2=Math.max(R.y2,y2);};
  for(const o of G){lines.of[o.at]=G;grow(lines.x1[o.at],lines.y1[o.at],lines.x2[o.at],lines.y2[o.at]);for(const f of[o.a,o.b])if(f){const b=nodeBox(f.n);grow(b.x,b.y,b.x+b.w,b.y+b.h);}}
  for(const r of P.racks)if(G.some(o=>[o.a,o.b].some(f=>f&&f.n.x>=r.x1&&f.n.x<=r.x2&&f.n.y>=r.y1&&f.n.y<=r.y2))){grow(r.x1,R.y1,r.x2,R.y2);s.box({x:r.x1,y:r.y1,w:r.x2-r.x1,h:r.y2-r.y1},x,y);}
  const mx=Math.max(...G.map(o=>o.z.w))+16,h=Math.max(...G.map(o=>o.z.h)),my=Math.max(135+h,(h+3)*(Math.min(G.length,9)/2+3))+10;
  for(const o of G){s.n(o.z.w);s.n(o.z.h);s.t(o.e.label||'');s.add(formOf(o.W.g));s.n(o.g[0].x-x);s.n(o.g[0].y-y);for(const f of[o.a,o.b])if(f){const n=f.n;s.box(n,x,y);s.n(n.rot||0);s.n(n.kind==='rackdev'?1:0);s.box(f.q,0,0);s.n(f.q.dir);s.n(f.L.pitch);s.n(f.L.cfg.top||0);s.n(o.a&&o.b&&o.a.n.id>o.b.n.id?1:0);}else s.n(-1);}
  grow(R.x1-mx,R.y1-my,R.x2+mx,R.y2+my);for(const L of[lines,around,taken])sumNear(s,L,R,G,x,y);return{key:s.key,x,y};}
const stepsOf=[];   // where to look on a cable, by the number of steps
// The search itself: for the cables of one bundle, { S: their places in the same order, own: all boxes that are taken now }.
function spotFinder({open,alone,count,box,p,tiny}){
  // On the cable.
  const lengths=o=>{if(!o.sum){o.sum=[0];for(let i=1;i<o.g.length;i++)o.sum.push(o.sum[i-1]+Math.hypot(o.g[i].x-o.g[i-1].x,o.g[i].y-o.g[i-1].y));}return o.sum;},pointOn=(o,t)=>{const S=lengths(o),want=S[S.length-1]*t;let i=1;while(i<S.length-1&&S[i]<want)i++;const l=S[i]-S[i-1];return l?onLine(o.g[i-1],o.g[i],(want-S[i-1])/l):o.g[i];};
  // From the middle outwards. Most labels find room there, so the other places are looked up only when it comes to them.
  const steps=o=>{if(!o.steps){const S=lengths(o),m=clamp(Math.round(S[S.length-1]/12),10,60);o.steps=stepsOf[m]||(stepsOf[m]=[.5,...Array.from({length:m-1},(_,i)=>(i+1)/m).sort((a,b)=>Math.abs(a-.5)-Math.abs(b-.5))]);o.on=[];}return o.steps;};
  const placeOn=(o,i,k)=>{const q=o.on[i]||(o.on[i]=Object.assign({t:o.steps[i]},pointOn(o,o.steps[i])));return{q,b:box(q.x,q.y,o.z.w*k,o.z.h*k)};};
  // Several ways of placing a bundle ask for the same places again. Which of them are free of everything but the bundle itself (own) stays the same,
  // so they are kept, as far as anybody has asked.
  const onCable=(o,own,k=1)=>{const T=steps(o),F=o.free||(o.free=new Map());let f=F.get(k);if(!f)F.set(k,f={L:[],next:0});for(let j=0;;j++){while(j===f.L.length){if(f.next===T.length)return null;const s=placeOn(o,f.next++,k);if(open(s.b))f.L.push(s);}
      const{q,b}=f.L[j];if(!own.some(c=>boxesHit(b,c)))return{x:q.x,y:q.y,k:k===1?undefined:k,own:[b]};}};
  // Where the fewest others are.
  const leastBad=(o,own,k)=>{let best=null,low=Infinity;steps(o).forEach((t,i)=>{const{q,b}=placeOn(o,i,k),v=Math.abs(t-.5)*.1+(count(b)+own.filter(c=>boxesHit(b,c,0)).length);if(v<low){low=v;best={x:q.x,y:q.y,k,own:[b]};}});return best;};
  // Above or below the device, over or under its own socket: { x, y, lead }.
  const beside=(o,own)=>{let best=null,low=Infinity;const{w,h}=o.z,me=o;
    for(const f of[o.a,o.b])if(f&&!f.n.rot)for(const s of[1,-1]){const way=wayOut(f,s),g=way[way.length-1],edge=s<0?f.n.y:f.n.y+f.n.h,toward=o.g.some(q=>(q.y-edge)*s>3);
        for(let d=4;d<110;d+=5){const y=edge+s*(d+h/2),line={x:g.x-.4,y:Math.min(edge+s,y),w:.8,h:Math.abs(y-edge)-1};if(!open(line,own)||!alone(line,me))break;let done=false;
          for(const dx of[0,.3,-.3,.45,-.45]){const b=box(g.x+dx*w,y,w,h);if(!open(b,own)||!alone(b,me))continue;const v=d+(way.length>2?5:0)+(toward?12:0)+Math.abs(dx)*4;if(v<low){low=v;best={x:g.x+dx*w,y,lead:[...way,{x:g.x,y:y-s*h/2}],own:[b,line]};}done=true;break;}if(done)break;}}
    return best;};
  // Beside the rack that both devices are in: the lines leave through the seam between the two, each at a height of its own.
  // More than eight would be too close together.
  const side=G=>{const n=G.length,r=n<9&&G[0].a&&G[0].b&&rackOf(G[0].a.n,p);if(!r||G.some(o=>!o.a||!o.b||rackOf(o.a.n,p)!==r||rackOf(o.b.n,p)!==r))return null;const[U,V]=[G[0].a.n,G[0].b.n].sort((a,b)=>a.y-b.y),mid=(U.y+U.h+V.y)/2,gap=Math.min(2,7/n)*rackK(r),h=Math.max(...G.map(o=>o.z.h))+3;
    const at=(P,y)=>{for(let i=1;i<P.length;i++){const a=P[i-1],b=P[i];if((a.y-y)*(b.y-y)<=0&&Math.abs(a.y-b.y)>.01)return onLine(a,b,(y-a.y)/(b.y-a.y));}return pointAt(P,.5);},mids=new Map(G.map(o=>[o,pointAt(o.g,.5).x])),order=G.slice().sort((a,b)=>mids.get(a)-mids.get(b)),level=i=>mid+(i-(n-1)/2)*gap,from=order.map((o,i)=>at(o.g,level(i)));
    for(const d of[-1,1])for(const k of[0,1,-1,2,-2,3,-3]){const edge=d<0?r.x-5:r.x+r.w+5,own=[],out=[];order.forEach((o,i)=>{const w=o.z.w,x=edge+d*(5+w/2),y=mid+(i-(n-1)/2+k)*h,l=level(i),q=from[i];own.push(box(x,y,w,o.z.h));out.push({x,y,lead:[q,{x:edge,y:l},{x:x-d*w/2,y}]});});
      if(own.every(b=>open(b)&&alone(b)))return{out:G.map(o=>out[order.indexOf(o)]),own:G.map(o=>own[order.indexOf(o)])};}return null;};
  // A row of flags at the sockets of one device: all of them or none.
  const flags=(G,blanks)=>{for(const k of['a','b'])for(const s of[1,-1]){const at=G.map(o=>{const f=o[k]&&o.a&&o.b&&o.a.n.id>o.b.n.id?o[k==='a'?'b':'a']:o[k];return f&&!f.n.rot?{o,f,way:wayOut(f,s)}:null;});if(at.some(x=>!x))continue;
      const xs=at.map(x=>x.way[x.way.length-1].x).sort((a,b)=>a-b),gap=xs.reduce((m,x,i)=>i?Math.min(m,x-xs[i-1]):m,99),fs=Math.min(7,Math.floor(gap/1.12*10)/10);if(fs<2.6)continue;
      const own=[],out=at.map(({o,f,way})=>{const g=way[way.length-1],edge=s<0?f.n.y:f.n.y+f.n.h,len=measure(o.text||(o.text=flagLine(o.e,p)),fs,true)+1,y=edge+s*3;own.push({x:g.x-fs*.5,y:s<0?y-len:y,w:fs,h:len});return{x:g.x,y:y+s*len/2,lead:[...way,{x:g.x,y:edge+s*2.2}],lw:.5,flag:{x:g.x,y,s,fs}};});
      if(own.every(b=>open({x:b.x+1,y:b.y,w:Math.max(1,b.w-2),h:b.h},null,blanks)&&alone({x:b.x+2,y:b.y,w:Math.max(.5,b.w-4),h:b.h})))return{out,own};}return null;};
  const done=(S,own)=>({S:S.map(s=>{const o=Object.assign({at:s.own[0]},s);delete o.own;return o;}),own:own||S.flatMap(s=>s.own)});
  // The same way for all labels of a bundle, or none. so: here is left how far it went.
  const whole=(G,one,so={})=>{const own=so.own=[],all=so.all=[];for(const o of G){const s=one(o,own);if(!s)return null;all.push(s);own.push(...s.own);}return done(all,own);};
  const small=(G,K)=>{if(G.length>1)for(const k of K){const r=whole(G,(o,own)=>onCable(o,own,k));if(r)return r;}return null;};
  return G=>{const so={},r=whole(G,(o,own)=>onCable(o,own))||small(G,[.8,.65])||whole(G,(o,own)=>onCable(o,own)||beside(o,own),so);if(r)return r;
    const F=G.length>1&&flags(G)||side(G)||flags(G,true);if(F)return done(F.out.map((s,i)=>Object.assign(s,{own:[F.own[i]]})));const q=small(G,[.5]);if(q)return q;
    const{all,own}=so,from=all.length;G.slice(from).forEach((o,i)=>{const s=i&&(onCable(o,own)||beside(o,own))||leastBad(o,own,tiny(o));all.push(s);own.push(...s.own);});return done(all,own);};}
// Everything that is remembered between two redraws, thrown away: the next one starts from nothing. For the tests, which compare the two.
{const _faC0=window.forgetAll;window.forgetAll=function(){if(_faC0)_faC0();_plan=null;_spots={};_found.clear();_searched.clear();};}
// The automatic place of a label when that is not on its cable, or null.
function labelHome(e,p=pg()){const s=inFront(e,p)&&cordLabels(p).get(e.id),h=s&&(s.as||s);return h&&h.lead?{x:h.at.x+h.at.w/2,y:h.at.y+h.at.h/2}:null;}
labelSpot=function(e,p,g){return e[WAY]?e[WAY].spot:inFront(e,p)&&cordLabels(p).get(e.id)||pointAt(g.pts,e.labelPos??.5);};
cordSpot=(e,p)=>{const s=!e[WAY]&&isPlugged(e)&&cordLabels(p).get(e.id);return s?s.at:null;};
// The places are worked out once per drawing.
const whileDrawing=f=>holding(function(){const was=_sockets;_spots={};_sockets=new Map();try{return f.apply(this,arguments);}finally{_sockets=was;}});
const _sciC0=whileDrawing(sceneItems),_rnsC0=whileDrawing(renderSome);sceneItems=function(){_moving=null;return _sciC0.apply(this,arguments);};
renderSome=function(ids){_moving={ids:new Set(ids),by:_spots.p===pg()?_spots.by:[]};try{return _rnsC0.apply(this,arguments);}finally{_moving=null;}};
// What a page takes up, and the size of a picture, ask for the sockets of every cable: they are looked up once, too.
const withSockets=f=>holding(function(){const was=_sockets;_sockets=was||new Map();try{return f.apply(this,arguments);}finally{_sockets=was;}}),_pxC0=pictureBox;pictureBox=withSockets(_pxC0);
// Labels beside the devices belong to the picture.
const _pbC0=pageBounds;pageBounds=withSockets(function(p){const b=_pbC0.apply(this,arguments),o=[];if(b)for(const s of cordLabels(p).values())if(s.lead)o.push(s.at);return o.length?unionBox([b,...o]):b;});

// A control without effect would be a riddle: the choice of arrow tips rests while only cords are selected.
const _ciC1=ctxItems;ctxItems=function(){const it=_ciC1.apply(this,arguments),es=selEdges();return es.length&&!selNodes().length&&es.every(e=>isCord(e))?it.filter(x=>x.id!=='astart'&&x.id!=='aend'):it;};
const _rpC1=renderProps;renderProps=function(){_rpC1.apply(this,arguments);const es=selEdges(),p=pg(),end=$('#propBody [data-k="style.end"]');if(!end||!es.length||selNodes().length||!es.every(e=>isCord(e,p)))return;
  $('#propBody').querySelectorAll('[data-k="style.start"],[data-k="style.end"]').forEach(x=>{x.disabled=true;});const row=end.closest('.row2');if(row)row.insertAdjacentHTML('afterend','<p class="muted" style="margin:0">A cable between two ports has no arrow tips.</p>');};

/* ============================== PORTS UNDER THE POINTER ============================== */
// A new cable between two sockets is a cord: it hangs in a curve and has no arrow tips. Its interfaces are those of its
// ports, not the first free ones of the devices.
const _mkC0=makeEdge;makeEdge=function(s,t,o={}){const e=_mkC0(s,t,o),p=pg(),A=faceSocket(s,p),B=faceSocket(t,p);
  for(const[f,k]of[[A,'sif'],[B,'tif']])if(f&&!f.q.iface&&f.n.ifaces&&e.data){const i=portIface(f.n,f.q);if(i)e.data[k]=i.id;else delete e.data[k];}
  if(A&&B){if(!o.route&&e.route==='ortho')e.route='curved';if(!(o.style&&o.style.end))e.style.end='none';}return e;};

// The visible cable in front that is nearest to the pointer, { id, d }: cords lie closer together than their click areas
// are wide. d is in screen pixels.
function nearCord(e){const z=pg().view.z,w=toWorld(e.clientX,e.clientY);let best=null;for(const el of document.elementsFromPoint(e.clientX,e.clientY)){const g=el.closest&&el.closest('#gFront [data-eid]'),x=g&&edgeById(g.dataset.eid);if(!x||best&&best.id===x.id)continue;
    if(el.tagName!=='path')return{id:x.id,d:0};const P=edgeGeom(x).pts;let d=1e9;for(let i=1;i<P.length;i++)d=Math.min(d,segDist(w,P[i-1],P[i])*z);if(!best||d<best.d)best={id:x.id,d};}return best;}
const underCords=e=>document.elementsFromPoint(e.clientX,e.clientY).find(x=>x.closest&&!x.closest('#gFront'));
// The socket under the pointer, { n, q }, or null. Only where one can be aimed at: on a page zoomed far out a press on a
// device means the device. Where the line of a cable is drawn, the cable is meant. A finger may miss by a little.
function portAt(e){let t=e.target;if(!t||!t.closest||t.closest('#gOverlay'))return null;if(t.closest('#gFront')){const c=nearCord(e);if(c&&c.d<=2.5)return null;t=underCords(e);if(!t||t.closest('#gOverlay'))return null;}
  const h=t.closest('[data-nid]'),n=h&&nodeById(h.dataset.nid),L=n&&portLayout(n);if(!L)return null;const z=pg().view.z,r=t.closest('[data-port]');let q=r&&L.byId[r.dataset.port];
  if(!q&&e.pointerType==='touch'){const id=socketNear(n,toWorld(e.clientX,e.clientY),9/z);q=id&&L.byId[id];if(q&&Math.min(q.w,q.h)*z<10)q=null;}
  return q&&Math.min(q.w,q.h)*z>=4?{n,q}:null;}
// The socket of n at a point of the page, or at most reach away from it.
function socketNear(n,w,reach){const L=portLayout(n);if(!L)return null;const l=rotPt(w,center(n),-(n.rot||0)),x=l.x-n.x,y=l.y-n.y;let best=null;for(const q of L.ports){const d=Math.hypot(Math.max(0,Math.abs(x-q.x)-q.w/2),Math.max(0,Math.abs(y-q.y)-q.h/2));if(d<reach){reach=d;best=q.id;if(!d)break;}}return best;}
// A press on a socket says which one (pid). Among cords the nearest one is meant, and between them the device: their click
// areas would cover a whole faceplate.
// Dragging from a socket draws a cable only where that is clearly meant: on the socket itself, not between the rows, and
// only while it is large enough on the screen to be aimed at, more so with a finger. Everywhere else the device moves.
const AIM={touch:24,mouse:14},largePort=(q,touch)=>Math.min(q.w,q.h)*pg().view.z>=AIM[touch?'touch':'mouse'];
function aimedAt(n,id,e){const q=portOf(n,id);return!!q&&largePort(q,e.pointerType==='touch')&&socketNear(n,toWorld(e.clientX,e.clientY),.01)===id;}
const _htC0=hitTest;hitTest=function(t,e){const h=_htC0(t);if(!h||!e||h.type!=='node'&&h.type!=='edge')return h;const at=portAt(e);if(at)return{type:'node',id:at.n.id,pid:at.q.id};
  if(h.type==='edge'&&t.closest('#gFront')){const c=nearCord(e);if(c&&c.d>(e.pointerType==='touch'?10:5)){const u=_htC0(underCords(e));if(u&&u.type==='node')return u;}if(c)return{type:'edge',id:c.id};}return h;};
// A cable that is let go over a socket goes into that socket, whichever connection point is near.
const _npC0=nearestPort;nearestPort=function(n,w){const L=portLayout(n);return L&&!L.cfg.edge&&socketNear(n,w,(COARSE?14:6)/pg().view.z)||_npC0(n,w);};
// The arrows above and below a racked device would lie on the sockets of its neighbours, and nothing can be added there.
const _asC0=arrowSides;arrowSides=n=>n.kind==='rackdev'&&rackOf(n)?['e','w']:_asC0(n);
// The toolbar of a switch or panel in a rack stands beside the rack, not on the sockets of the device above.
const _ssC0=selScreenBox;selScreenBox=function(){const b=_ssC0(),n=sel.size===1?selNodes()[0]:null,L=n&&n.kind==='rackdev'&&portLayout(n),r=L&&rackOf(n);if(!b||!r)return b;const v=pg().view,q=nodeBox(r);return{x:q.x*v.z+v.x,y:q.y*v.z+v.y,w:q.w*v.z,h:q.h*v.z};};
// Said after a cable was drawn from a socket. The device stays selected, so the next cord can be drawn at once.
function cordDrawn(e){lineIsLast(e);const a=nodeById(e.s.id),b=nodeById(e.t.id),q=b&&portOf(b,e.t.port),full=q&&edgesAt(b,q.id,pg()).length>(isPassThrough(b)?2:1);toast(`Connected ${portName(a,e.s.port)} → ${b.label||kindName(b)}${q?' · '+portName(b,q.id):''}${full?'. This port was already in use':''}`,full?5000:undefined);}

// While a cable is drawn, the socket it comes from and the one under the pointer are framed and named.
function portMark(n,q,note){const z=pg().view.z,P=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>local2world(n,q.x+a*(q.w/2+1.5/z),q.y+b*(q.h/2+1.5/z))),c=local2world(n,q.x,q.y),y=Math.min(...P.map(v=>v.y))-17/z,t=portName(n,q.id)+(note?' · '+note:''),w=(measure(t,13,true)+14)/z;
  return`<path d="M${P.map(v=>r1(v.x)+' '+r1(v.y)).join('L')}Z" style="fill:var(--sel);fill-opacity:.25;stroke:var(--sel);stroke-width:${2/z}"/><g class="portmark" transform="translate(${r1(c.x)} ${r1(y)})"><rect x="${-w/2}" y="${-11/z}" width="${w}" height="${22/z}" rx="${6/z}" style="fill:var(--ink);stroke:var(--panel);stroke-width:${1/z}"/><text y="${4.6/z}" text-anchor="middle" style="font:600 ${13/z}px var(--f-ui);fill:var(--panel)">${esc(t)}</text></g>`;}
const _roC0=renderOverlay;renderOverlay=function(){_roC0.apply(this,arguments);if(!op||!op.moved||op.type!=='connect'&&op.type!=='edgeend')return;let m='';const x=op.type==='edgeend'&&edgeById(op.eid),from=op.type==='connect'?op.from:x&&(op.which==='s'?x.t:x.s),a=from&&from.id&&nodeById(from.id);
  if(op.type==='connect'&&a&&portOf(a,from.port))m+=portMark(a,portOf(a,from.port));const b=ui.target&&nodeById(ui.target),q=b&&portOf(b,ui.targetPort);
  if(q){const es=edgesAt(b,q.id,pg()).filter(o=>o!==x);m+=portMark(b,q,es.length>=(isPassThrough(b)?2:1)?'in use':'');}if(m)gOv.insertAdjacentHTML('beforeend',m);};

/* ---- the row of a port in the inspector ---- */
function openPortRow(n,id){selectOnly([n.id]);openPanel('props');propTab.node='data';if(!edgesAt(n,id,pg()).length)portsOnlyUsed=false;renderProps();
  // After the click has ended: until then the browser would take the focus back to the canvas.
  const go=()=>{const i=[...document.querySelectorAll('#portSec [data-plabel]')].find(x=>x.dataset.plabel===id);if(!i)return;const t=performance.now();i.scrollIntoView({block:'center'});i.focus({preventScroll:true});i.select();i.addEventListener('blur',()=>{if(performance.now()-t<450)setTimeout(()=>{if(i.isConnected&&!isTyping(document.activeElement))i.focus();});},{once:true});};setTimeout(go,0);}
const _odC0=onDouble;onDouble=function(hit,w,e){if(hit&&hit.type==='node'&&hit.pid&&!e.ctrlKey&&!e.metaKey){const n=nodeById(hit.id);if(n&&editable(n)&&portOf(n,hit.pid)){hidePort();openPortRow(n,hit.pid);return;}}return _odC0(hit,w,e);};

/* ---- hover card ---- */
// What a port is and where it leads, beside the socket under the pointer. On a touch screen a tap shows it.
const tipEl=document.createElement('div');tipEl.id='portTip';tipEl.setAttribute('role','tooltip');tipEl.hidden=true;stage.appendChild(tipEl);
let tipKey='',tipT=0,tipEnd=-1e9;
function hidePort(){clearTimeout(tipT);tipKey='';svg.classList.remove('onport');if(!tipEl.hidden){tipEl.hidden=true;tipEnd=performance.now();}}
function showPort(n,q){const s=portState(n,q);tipEl.innerHTML=`<b>${esc(s.name)}</b>${vlanTag(s.vlan)}<div>${s.used?`In use: ${esc(s.to)}`:'Free'}</div>${s.clash?`<div class="warn"><span class="pvwarn" aria-hidden="true">!</span>${esc(clashText(s.clash))}</div>`:''}${s.via||s.cables||s.more?`<div class="muted">${[s.via&&'via '+s.via,s.cables&&'Cable '+s.cables,s.more].filter(Boolean).map(esc).join(' · ')}</div>`:''}${editable(n)&&!presenting?`<div class="muted">${sel.size===1&&sel.has(n.id)?largePort(q,byFinger)?'Drag to connect, double-click to label':'Zoom in to drag a cable from here, double-click to label':'Click the device, then drag from the port to connect. Double-click to label'}</div>`:''}`;
  tipEl.hidden=false;const R=stage.getBoundingClientRect(),P=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>{const c=local2world(n,q.x+a*q.w/2,q.y+b*q.h/2);return toScreen(c.x,c.y);}),x=P.reduce((a,c)=>a+c.x,0)/4-R.left,y1=Math.min(...P.map(c=>c.y))-R.top,y2=Math.max(...P.map(c=>c.y))-R.top,w=tipEl.offsetWidth,h=tipEl.offsetHeight;
  tipEl.style.left=Math.round(clamp(x-w/2,8,Math.max(8,R.width-w-8)))+'px';tipEl.style.top=Math.round(y1-h-10>=6?y1-h-10:Math.min(y2+12,Math.max(6,R.height-h-6)))+'px';}
svg.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;const at=op||e.buttons?null:portAt(e),k=at?at.n.id+'|'+at.q.id:'';if(at)svg.classList.toggle('onport',tool==='select'&&sel.size===1&&sel.has(at.n.id)&&!presenting&&aimedAt(at.n,at.q.id,e));if(k===tipKey)return;if(!k){hidePort();return;}
  // The first card waits a moment; moving on along the sockets shows the next one at once.
  const wait=!tipEl.hidden||performance.now()-tipEnd<300?0:160;clearTimeout(tipT);tipKey=k;const go=()=>{const n=nodeById(at.n.id),q=n&&portOf(n,at.q.id);if(q&&tipKey===k)showPort(n,q);};wait?tipT=setTimeout(go,wait):go();});
let tapAt=null;
svg.addEventListener('pointerdown',e=>{hidePort();tapAt=e.pointerType==='touch'?{at:portAt(e),x:e.clientX,y:e.clientY}:null;});
svg.addEventListener('pointerup',e=>{const t=tapAt;tapAt=null;if(t&&t.at&&Math.hypot(e.clientX-t.x,e.clientY-t.y)<9&&performance.now()-lastLongPress>600&&nodeById(t.at.n.id))showPort(t.at.n,t.at.q);});
// A finger that is lifted leaves the canvas, too: its card stays until the next touch.
for(const ev of['pointerleave','wheel','contextmenu'])svg.addEventListener(ev,e=>{if(ev!=='pointerleave'||e.pointerType!=='touch')hidePort();},{passive:true});
document.addEventListener('keydown',()=>{if(tipKey||!tipEl.hidden)hidePort();},true);
{const _sw=switchPage;switchPage=function(){hidePort();return _sw.apply(this,arguments);};}
const cordCSS=document.createElement('style');cordCSS.textContent=`#portTip{position:absolute;z-index:9;max-width:min(300px,calc(100% - 16px));padding:7px 10px;background:var(--panel);color:var(--ink);border:1px solid var(--line-2);border-radius:8px;box-shadow:var(--shadow);font-size:12.5px;line-height:1.45;overflow-wrap:anywhere;pointer-events:none}#portTip[hidden]{display:none}#portTip b{font-weight:600;margin-right:8px}#portTip .pvtag{margin:0}
#svg.onport [data-port]{cursor:crosshair}`;document.head.appendChild(cordCSS);
