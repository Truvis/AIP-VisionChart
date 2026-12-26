/*
 * yc_ways.js: the way of a cable that is plugged into a faceplate
 *
 * A cable that is plugged into a socket of a faceplate (rack device, switch, patch panel, wall jack) lies in front of
 * the devices, as it does in a real rack. It must not look as if it were plugged into anything else, so it keeps clear
 * of every socket and port number that is not its own:
 *   - between devices above each other it runs between the columns of sockets, also across the devices in between
 *     (layCords);
 *   - any other cable whose plain way would cross ports is led beside them, through the seams between the devices
 *     (layRest, waysAround). Cables that share such a seam get lanes (spreadLegs);
 *   - where there is no way around, or where the bends were set by hand, the pieces over ports are drawn thin and
 *     translucent (cutsOf). What is neither a faceplate nor a rack device covers the cable, as it covers any other line.
 * Nothing of this is stored: the document keeps the two ends and the bends set by hand, and nothing else.
 *
 * Lanes depend on all cables of a page, so the ways are worked out together and kept in a plan (planOf) until something
 * has moved. The way of a cable is a new object only when it really changed; the label places in yc_cords.js rely on that.
 *
 * On a page with hundreds of cables most of them are the same in the next plan, so it goes on from the last one (makePlan):
 *   - a device or shape that stands as it did is the same object in both (landOf), and so is a cable whose two sockets have
 *     not changed (sameCable). What was found out about a cable is kept while nothing near it has come, gone or moved
 *     (movedSince, calmNear), and looked up again otherwise;
 *   - lanes are shared out again in every stack of cords and along every seam where something has changed;
 *   - the line itself and what it crosses are worked out when somebody asks for that cable (drawnWay). In the frames of a
 *     drag these are the cables of what moves.
 * With _plan=null the next plan is made from nothing; it must be the same to the last digit (tools/test/quick-ways.test.js).
 */
/* ============================== THE WAY OF A PLUGGED CABLE ============================== */
// The socket of a faceplate that one end of a cable is plugged into, { n, q, L }, or null. Interface ports along the edge
// of an icon are not on a face: nothing is hidden there.
// While a page is drawn the answer is remembered: every step asks for it.
let _sockets=null;
function faceSocket(end,p){if(!end||!end.id||!/^(p\d|if:)/.test(end.port||''))return null;const o=_sockets&&_sockets.get(end);if(o&&o.p===p)return o.f;const f=findSocket(end,p);if(_sockets)_sockets.set(end,{p,f});return f;}
function findSocket(end,p){const n=nodeById(end.id,p),L=n&&portLayout(n),q=L&&!L.cfg.edge&&L.byId[end.port];return q?{n,q,L}:null;}
// The same for a connector in an export: it carries its way (WAY in d_core.js), and a socket whose device is not there keeps its size.
const socketAt=(e,k,p)=>faceSocket(e[k],p)||e[WAY]&&e[WAY].sockets[k==='s'?0:1]||null;
const cutsAt=(e,p)=>e[WAY]?e[WAY].cuts:(wayOf(e,p)||{}).cuts;
inFront=(e,p=pg())=>!!(socketAt(e,'s',p)||socketAt(e,'t',p));
// For the length of one call nothing moves: the plan is checked once and not for every cable.
let _held=0,_holds=0;const holding=f=>function(){const was=_held;if(!was)_held=++_holds;try{return f.apply(this,arguments);}finally{_held=was;}};

/* ---- faces ---- */
// Racks are drawn small: a cord is never thicker than a quarter of the socket it is plugged into.
const cordScale=(a,b)=>Math.min(1,.25*Math.min(a?a.q.w:99,b?b.q.w:99)/1.75);
// The sockets of a layout as boxes, each with the number beside it (cells), the box around all of them (x1…y2), and the
// free lanes for cables that cross the face: between two columns, and a few beside the outer ones.
function faceMap(n,L){if(L.map)return L.map;const N=portNums(n,L),cells=L.ports.map(q=>{let y1=q.y-q.h/2,y2=q.y+q.h/2,hw=q.w/2;if(N&&N.out){const y=N.y(q);y1=Math.min(y1,y-N.fs*.8);y2=Math.max(y2,y+N.fs*.1);hw=Math.max(hw,String(q.num).length*N.fs*.31);}return{id:q.id,x1:q.x-hw,y1,x2:q.x+hw,y2};});
  const b={x1:Math.min(...cells.map(c=>c.x1)),y1:Math.min(...cells.map(c=>c.y1)),x2:Math.max(...cells.map(c=>c.x2)),y2:Math.max(...cells.map(c=>c.y2))};
  const cols=[];for(const c of cells.slice().sort((a,b)=>a.x1-b.x1)){const l=cols[cols.length-1];if(l&&c.x1<l.x2-.5)l.x2=Math.max(l.x2,c.x2);else cols.push({x1:c.x1,x2:c.x2});}
  const wide=cordScale({q:{w:Math.min(...L.ports.map(q=>q.w))}},null)*1.75+.3,lanes=[],beside=(x,d,room)=>{for(let i=0;i<4&&(i+1)*wide*1.4<room;i++)lanes.push(x+d*(i+.8)*wide*1.4);};
  beside(b.x1,-1,b.x1-2);cols.forEach((c,i)=>{const d=i?c.x1-cols[i-1].x2:0,k=Math.min(4,Math.floor(d/wide));for(let j=0;j<k;j++)lanes.push(cols[i-1].x2+d*(j+.5)/k);});beside(b.x2,1,n.w-b.x2-2);
  return L.map=Object.assign(b,{cells,lanes:lanes.sort((a,b)=>a-b)});}
// A device with sockets as it stands on the page. A device at an angle is taken by the boxes around its parts.
function faceAt(n,L){const M=faceMap(n,L),turn=c=>{if(!n.rot)return{id:c.id,x1:n.x+c.x1,y1:n.y+c.y1,x2:n.x+c.x2,y2:n.y+c.y2};const P=[[c.x1,c.y1],[c.x2,c.y1],[c.x2,c.y2],[c.x1,c.y2]].map(q=>local2world(n,...q)),X=P.map(q=>q.x),Y=P.map(q=>q.y);return{id:c.id,x1:Math.min(...X),y1:Math.min(...Y),x2:Math.max(...X),y2:Math.max(...Y)};};
  let cells=null;const b=nodeBox(n);return Object.assign(turn(M),{n,box:b,whole:{x1:b.x,y1:b.y,x2:b.x+b.w,y2:b.y+b.h},sides:[Math.round(b.x-10),Math.round(b.x+b.w+10)],rot:n.rot||0,map:M,rack:n.kind==='rackdev',cells:()=>cells||(cells=M.cells.map(turn)),lanes:()=>M.lanes.map(x=>n.x+x)});}
// Can the piece from a to c touch the box at all? Most cannot.
const maybeIn=(a,c,b)=>(a.x>b.x1||c.x>b.x1)&&(a.x<b.x2||c.x<b.x2)&&(a.y>b.y1||c.y>b.y1)&&(a.y<b.y2||c.y<b.y2);
// Does a line touch a box { x1, y1, x2, y2 }?
function lineHits(P,b){for(let i=1;i<P.length;i++)if(maybeIn(P[i-1],P[i],b)&&pieceIn(P[i-1],P[i],b))return true;return false;}
// The pieces of a line that come near a box, as [a, c, a, c, …], or null. Most cables miss most of the faces around them, so this
// is asked before anybody looks at the single sockets.
function piecesAt(P,b,m){let K=null;const B=widerBox(b,m);for(let i=1;i<P.length;i++)if(maybeIn(P[i-1],P[i],B)){if(K)K.push(P[i-1],P[i]);else K=[P[i-1],P[i]];}return K;}
// The part of the piece from a to c that lies in the box, as [from, to] between 0 and 1, or null.
function pieceIn(a,c,b){if(Math.max(a.x,c.x)<=b.x1||Math.min(a.x,c.x)>=b.x2||Math.max(a.y,c.y)<=b.y1||Math.min(a.y,c.y)>=b.y2)return null;let t0=0,t1=1;const dx=c.x-a.x,dy=c.y-a.y;
  if(Math.abs(dx)>1e-9){const u=(b.x1-a.x)/dx,v=(b.x2-a.x)/dx;t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));}if(Math.abs(dy)>1e-9){const u=(b.y1-a.y)/dy,v=(b.y2-a.y)/dy;t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));}return t1-t0>1e-6?[t0,t1]:null;}
const wayBox=P=>{let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;for(const q of P){if(q.x<x1)x1=q.x;if(q.x>x2)x2=q.x;if(q.y<y1)y1=q.y;if(q.y>y2)y2=q.y;}return{x1,y1,x2,y2};},boxesApart=(a,b,m=0)=>a.x2+m<=b.x1||a.x1-m>=b.x2||a.y2+m<=b.y1||a.y1-m>=b.y2;
// The box of a way is asked for again and again.
const boxOfWay=g=>g.box||(g.box=wayBox(g.pts));
const widerBox=(c,m)=>({x1:c.x1-m,y1:c.y1-m,x2:c.x2+m,y2:c.y2+m});
// A cord crosses its own two faces and those in between in free lanes: there is nothing to look for.
const inLane=(W,F)=>W.cord&&W.e.route!=='straight'&&(F.n===W.a.n||F.n===W.b.n||!!W.stops&&W.stops.some(s=>s.F===F&&s.free));
const plugged=(W,F)=>!!(W.a&&W.a.n===F.n||W.b&&W.b.n===F.n);
// The sockets of a face under a cable, without those that it is plugged into, or null. Half its width counts, too. With one, the
// first that is found is enough.
const halfWide=W=>.45*cordScale(W.a,W.b)*Math.min(2,W.e.style.sw||1.75);
function socketsUnder(pts,b,W,F,m,one){if(boxesApart(b,F,m)||inLane(W,F))return null;const K=piecesAt(pts,F,m+.01);if(!K)return null;const u=W.a&&W.a.n===F.n?W.a.q.id:null,v=W.b&&W.b.n===F.n?W.b.q.id:null,k=wayBox(K),C=[];
  for(const c of F.cells()){if(c.id===u||c.id===v||boxesApart(k,c,m))continue;const w=widerBox(c,m);for(let i=0;i<K.length;i+=2)if(maybeIn(K[i],K[i+1],w)&&pieceIn(K[i],K[i+1],w)){C.push(c);break;}if(one&&C.length)break;}return C.length?C:null;}

// What a cable that is not a cord keeps clear of on a device: its ports, and of a panel or an outlet that stands on its own the
// whole face, unless the cable is plugged in there.
const keptOff=(F,W)=>F.rack||plugged(W,F)?F:F.whole;
// Between two rows of sockets a cable covers none, but it would look as if it were plugged into all of them. levelRun: how far
// it runs level across the ports of a face.
const levelRun=(pts,F)=>{let l=0;for(let i=1;i<pts.length;i++){const t=maybeIn(pts[i-1],pts[i],F)&&pieceIn(pts[i-1],pts[i],F);if(t)l+=(t[1]-t[0])*Math.abs(pts[i].x-pts[i-1].x);}return l;},columnWide=F=>F.wide||(F.wide=1.6*Math.max(...F.cells().map(c=>c.x2-c.x1)));
// It reaches its own socket from outside, never across it.
const overOwn=(pts,f)=>{const x=f.n.x+f.q.x,y=f.n.y+f.q.y,m=Math.min(1,f.q.h*.15),w=f.q.w/2-m,h=f.q.h/2-m;return lineHits(pts,{x1:x-w,y1:y-h,x2:x+w,y2:y+h});};
const faceHit=(pts,b,W,F,m)=>{const o=keptOff(F,W);return!boxesApart(b,o,-1)&&(plugged(W,F)?levelRun(pts,F)>columnWide(F):lineHits(pts,widerBox(o,-1)))||!!socketsUnder(pts,b,W,F,m,true);};
// What is in the way of a cable: a face, OWN for a socket or a device of its own, or null. o is what was in the way when the last plan was made
// (undefined: not known): a face that still stands there still is, and otherwise only what has come or moved since (news) can be.
const OWN={},inTheWay=(W,F,o)=>{const pts=W.plain.pts;if(o===OWN||o===undefined&&(W.a&&W.b&&W.a.n===W.b.n||W.a&&overOwn(pts,W.a)||W.b&&overOwn(pts,W.b)))return OWN;const b=boxOfWay(W.plain),m=halfWide(W);for(const f of F)if(faceHit(pts,b,W,f,m))return f;return null;};

/* ---- from a socket to the outside ---- */
// From a socket to the edge of all sockets and numbers of its face on side s (-1 up, 1 down), as points. A socket of the
// far row is left between the rows and then between two columns, so that the cord covers no other socket and every cord
// has a way of its own. On the way up that is right of its own column, on the way down left: the cords then come out in
// the order of the numbers.
function wayOut({n,q,L},s){const M=faceMap(n,L),X=n.x+q.x,Y=n.y+q.y,edge=n.y+(s<0?M.y1:M.y2),at=[{x:X,y:Y+s*q.h/2}],out=x=>{if((edge-at[at.length-1].y)*s>.01)at.push({x,y:edge});return at;};if(L.cfg.rows===1||q.dir===s)return out(X);
  const top=L.cfg.top||0,mid=n.y+top+(n.h-top)/2,x=X-s*(q.sfp?q.w/.8:L.pitch)/2;at.push({x:X,y:mid},{x,y:mid});return out(x);}
const onLine=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}),asCurve=(a,b)=>[a,onLine(a,b,1/3),onLine(a,b,2/3),b];
// Points as curve segments with rounded corners.
function roundCorners(P,r){const out=[];let from=P[0];for(let i=1;i<P.length-1;i++){const c=P[i],a=Math.hypot(c.x-P[i-1].x,c.y-P[i-1].y),b=Math.hypot(P[i+1].x-c.x,P[i+1].y-c.y),k=Math.min(r,a/2,b/2);if(!a||!b)continue;const u=onLine(c,P[i-1],k/a),v=onLine(c,P[i+1],k/b);out.push(asCurve(from,u),[u,onLine(u,c,.6),onLine(v,c,.6),v]);from=v;}out.push(asCurve(from,P[P.length-1]));return out;}
// Curve segments as points; a segment marked long is a real curve, the others are straight or a small corner.
function curvePts(segs,long){const pts=[];segs.forEach((g,i)=>{const n=long(g)?16:4;for(let k=i?1:0;k<=n;k++)pts.push(bez(...g,k/n));});return pts;}

/* ---- cords between devices above each other ---- */
// Both ends in sockets of two devices that stand more or less above each other, as in a rack. The usual 18 px in front of
// a socket would lead into the next device here, and back again.
function stacked(a,b){if(!a||!b||a.n===b.n||a.n.rot||b.n.rot)return false;const A=a.n,B=b.n;return Math.min(A.x+A.w,B.x+B.w)-Math.max(A.x,B.x)>=Math.min(A.w,B.w)/2&&!(A.y+A.h>B.y+1&&B.y+B.h>A.y+1);}
ownWay=(e,p)=>!bendsOf(e,p).length&&stacked(faceSocket(e.s,p),faceSocket(e.t,p));
// Cables that cross a face, each in a lane of its own, as near as possible to where it would cross it and in the same
// order. want and lanes ascend. More cables than lanes: some share one.
function shareLanes(want,lanes){const n=want.length,m=lanes.length;if(!m)return want;if(n>m)return want.map((_,i)=>lanes[Math.floor(i*m/n)]);
  // Which lane each would like, less its rank: this has to ascend, too, so neighbours that do not are averaged.
  const B=[];let k=0;want.forEach((x,i)=>{while(k<m-1&&Math.abs(lanes[k+1]-x)<=Math.abs(lanes[k]-x))k++;let b={v:k-i,n:1};while(B.length&&B[B.length-1].v>=b.v){const a=B.pop();b={v:(a.v*a.n+b.v*b.n)/(a.n+b.n),n:a.n+b.n};}B.push(b);});
  const out=[];for(const b of B)for(let j=0;j<b.n;j++)out.push(lanes[clamp(Math.round(b.v),0,m-n)+out.length]);return out;}
// Cords whose devices stand together share lanes: they are laid together. Here they are by stack, { x1…y2, L }.
function cordStacks(L){const by=new Map();for(const W of L){const k=W.pair;let S=by.get(k);if(!S){const a=W.a.n,b=W.b.n;by.set(k,S={x1:Math.min(a.x,b.x),y1:Math.min(a.y,b.y),x2:Math.max(a.x+a.w,b.x+b.w),y2:Math.max(a.y+a.h,b.y+b.h),L:[]});}S.L.push(W);}
  const out=[];for(let S of by.values()){for(let i=0;i<out.length;i++)if(!boxesApart(out[i],S,2)){const o=out.splice(i,1)[0];S={x1:Math.min(o.x1,S.x1),y1:Math.min(o.y1,S.y1),x2:Math.max(o.x2,S.x2),y2:Math.max(o.y2,S.y2),L:[...o.L,...S.L]};i=-1;}out.push(S);}return out;}
function layCords(P,L){const pass=new Map(),pairs=new Map(),zones=new Map(),faces=P.below||(P.below=P.list.filter(F=>!F.n.rot).sort((a,b)=>a.y1-b.y1));
  for(const W of L){W.rev=W.b.n.y<W.a.n.y;const[f,g]=W.rev?[W.b,W.a]:[W.a,W.b];if(!W.top){W.top=wayOut(f,1);W.low=wayOut(g,-1);}W.x0=W.top[W.top.length-1].x;W.x1=W.low[W.low.length-1].x;W.stops=[];W.short=false;W.g=null;
    if(W.e.route==='straight')continue;const y0=W.top[W.top.length-1].y,y1=W.low[W.low.length-1].y,k=f.n.id+' '+g.n.id;let mid=pairs.get(k);
    if(!mid)pairs.set(k,mid=faces.filter(F=>F.n!==f.n&&F.n!==g.n&&F.y1>y0&&F.y2<y1&&F.x1<Math.max(f.n.x+f.n.w,g.n.x+g.n.w)&&F.x2>Math.min(f.n.x,g.n.x)));
    for(const F of mid){const x=W.x0+(W.x1-W.x0)*((F.y1+F.y2)/2-y0)/(y1-y0);if(x<F.x1-12||x>F.x2+12)continue;if(!pass.has(F))pass.set(F,[]);pass.get(F).push({W,x});}}
  for(const[F,T]of pass){T.sort((a,b)=>a.x-b.x||a.W.x0-b.W.x0);const lanes=F.lanes(),X=shareLanes(T.map(t=>t.x),lanes);T.forEach((t,i)=>t.W.stops.push({F,x:X[i],y0:F.y1,y1:F.y2,free:lanes.length>0}));}
  // Between two faces every cord with elbows has one level leg. Cables to the right and cables to the left are counted on
  // their own, each in the order in which they do not cross. Where there is no room for a lane each, they take the short way.
  for(const W of L){W.stops.sort((a,b)=>a.y0-b.y0);W.level=[];const t=W.top[W.top.length-1],l=W.low[W.low.length-1];W.legs=[t,...W.stops.flatMap(s=>[{x:s.x,y:s.y0},{x:s.x,y:s.y1}]),l];
    // A little straight on before a cord bends, or it would graze the sockets beside it.
    for(let j=0;j<W.legs.length;j+=2){const a=W.legs[j],b=W.legs[j+1],d=Math.max(0,Math.min(1,(b.y-a.y)*.12));W.legs[j]={x:a.x,y:a.y+d};W.legs[j+1]={x:b.x,y:b.y-d};}if(W.e.route!=='ortho')continue;
    for(let j=0;j<W.legs.length;j+=2){const a=W.legs[j],b=W.legs[j+1];if(Math.abs(a.x-b.x)<.5){W.level[j/2]=null;continue;}const up=j?W.stops[j/2-1].F.n.id:(W.rev?W.b:W.a).n.id,down=j/2<W.stops.length?W.stops[j/2].F.n.id:(W.rev?W.a:W.b).n.id,k=up+' '+down+(b.x>a.x?' >':' <');let z=zones.get(k);if(!z)zones.set(k,z={T:[],top:-1e9,low:1e9,k:0,right:b.x>a.x});z.T.push({W,j:j/2,x:a.x,to:b.x});z.top=Math.max(z.top,a.y);z.low=Math.min(z.low,b.y);z.k=Math.max(z.k,cordScale(W.a,W.b)*3.2);}}
  for(const z of zones.values()){z.T.sort((a,b)=>z.right?b.x-a.x||b.to-a.to:a.x-b.x||a.to-b.to);const n=z.T.length,H=z.low-z.top;if((n+1)*z.k>H){for(const t of z.T)t.W.short=true;continue;}const step=Math.min(H/(n+1),12);z.T.forEach((t,i)=>{t.W.level[t.j]=(z.top+z.low)/2+(i-(n-1)/2)*step;});}}
// All that the line of a cord is made of.
function cordKey(W){const K=[W.e.route,W.rev,W.short,W.top.length,W.legs.length];for(const Q of[W.top,W.legs,W.low])for(const q of Q)K.push(q.x,q.y);K.push(...W.level);return K;}
function cordGeom(W){const e=W.e,end=(q,d)=>Object.assign({dx:0,dy:d},q),s=W.rev?-1:1,ends=pts=>({A:end(pts[0],s),B:end(pts[pts.length-1],-s)}),turn=P=>W.rev?P.slice().reverse():P;
  if(e.route==='straight'){const pts=turn([W.top[0],W.low[0]]);return Object.assign(ends(pts),{pts,segs:null});}
  if(e.route==='ortho'&&!W.short){const P=W.top.slice(0,-1);if(!P.length)P.push(W.top[0]);for(let j=0;j<W.legs.length;j+=2){const a=W.legs[j],b=W.legs[j+1],y=W.level[j/2];P.push(a);if(y!=null)P.push({x:a.x,y},{x:b.x,y});P.push(b);}const pts=simplify(turn([...P,...(W.low.length>1?W.low.slice(0,-1):W.low).slice().reverse()]));return Object.assign(ends(pts),{pts,segs:null});}
  // Far to the side and close together, a soft bend would press the cords into one another: there they run nearly straight.
  const long=new Set(),r=q=>1.5*(q.kind==='rackdev'?rackKK(q):2),[f,g]=W.rev?[W.b,W.a]:[W.a,W.b],stub=(w,q)=>[...(w.length>1?w.slice(0,-1):w),q],segs=roundCorners(stub(W.top,W.legs[0]),r(f.n));
  for(let j=0;j<W.legs.length;j+=2){const a=W.legs[j],b=W.legs[j+1],soft=.5*Math.min(1,(b.y-a.y)/(Math.abs(b.x-a.x)||1))*(b.y-a.y),c=[a,{x:a.x,y:a.y+soft},{x:b.x,y:b.y-soft},b];long.add(c);segs.push(c);if(j+2<W.legs.length)segs.push(asCurve(b,W.legs[j+2]));}
  segs.push(...roundCorners(stub(W.low,W.legs[W.legs.length-1]).reverse(),r(g.n)));
  const all=W.rev?segs.reverse().map(c=>{const o=c.slice().reverse();if(long.has(c))long.add(o);return o;}):segs,pts=curvePts(all,c=>long.has(c));return Object.assign(ends(pts),{pts,segs:all});}

/* ---- all other cables ---- */
// Which of n lanes this cable takes, counted from the upper device: { i, n }, for elbow cables between the same two devices,
// which would all have their long leg at the same height.
function laneOf(e,p,P,pair=e.s.id&&e.t.id?pairOf(e):''){let by=P.bundles;if(!by){by=P.bundles=new Map();for(const W of P.ways.values()){if(W.cord||!W.a||!W.b||W.e.route!=='ortho'||W.a.n===W.b.n||W.bends.length)continue;const L=by.get(W.pair);if(L)L.push(W);else by.set(W.pair,[W]);}
    for(const[k,L]of by){if(L.length<2){by.delete(k);continue;}const x=f=>f.n.x+f.q.x+(f.L.cfg.rows>1&&f.q.dir<0?.1:0),up=W=>W.a.n.y<W.b.n.y||W.a.n.y===W.b.n.y&&W.a.n.id<W.b.n.id,T=L.map(W=>{const[u,v]=up(W)?[W.a,W.b]:[W.b,W.a];return{id:W.e.id,a:x(u),right:x(v)>=x(u)};}),m=new Map();for(const d of[true,false]){const D=T.filter(t=>t.right===d).sort((a,b)=>d?b.a-a.a:a.a-b.a);D.forEach((t,i)=>m.set(t.id,{i,n:D.length}));}by.set(k,m);}}
  const m=by.get(pair);return m&&m.get(e.id)||NO_LANE;}
const NO_LANE={i:0,n:1};
// Elbow cables between sockets of devices beside each other (two racks): the long leg moves to a lane of its own.
function ownLane(e,p,g,P){if(e.route!=='ortho'||g.pts.length<4||!e.s.id||!e.t.id||bendsOf(e,p).length||!faceSocket(e.s,p)||!faceSocket(e.t,p))return g;const{i,n}=laneOf(e,p,P);if(n<2)return g;
  let at=0,len=0;for(let k=1;k<g.pts.length-2;k++){const l=Math.abs(g.pts[k].y-g.pts[k+1].y)<.5?Math.abs(g.pts[k].x-g.pts[k+1].x):0;if(l>len){len=l;at=k;}}if(!at)return g;
  // Seen from the upper device, as in laneOf(), whichever end the cable starts at: one that is turned around keeps its lane.
  const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p),down=a.y<b.y||a.y===b.y&&a.id<b.id,y=g.pts[at].y,y0=g.pts[down?at-1:at+2].y,y1=g.pts[down?at+2:at-1].y,mid=(y-y0)*(y-y1)<0,room=mid?Math.abs(y1-y0)-8:60,step=Math.min(4,room/(n+1)),d=(mid?i-(n-1)/2:i)*step*(mid?Math.sign(y1-y0):Math.sign(y-y0)||1);
  const pts=g.pts.map((q,k)=>k===at||k===at+1?{x:q.x,y:y+d}:q);return Object.assign({},g,{pts});}
// The last bit of a cable: it goes into the side of the socket that it comes from, not across the socket, and past
// the other row between two columns.
function plugIn(e,p,g){if(g.segs||g.pts.length<2)return g;let pts=g.pts,A=g.A,B=g.B;for(const k of['s','t']){const f=faceSocket(e[k],p);if(!f||f.n.rot)continue;const P=k==='t'?pts.slice():pts.slice().reverse(),m=P.length-1,X=f.n.x+f.q.x,Y=f.n.y+f.q.y,a=P[m-1],hw=f.q.w/2,hh=f.q.h/2;let end;
    if(Math.abs(a.x-P[m].x)<.5){const s=a.y<Y?-1:1,w=wayOut(f,s).reverse(),free=w.length>2&&m>1&&Math.abs(P[m-2].y-a.y)<.5&&!bendsOf(e,p).length;if(free)P.splice(m-1,2,{x:w[0].x,y:a.y},...w);else P[m]={x:X,y:Y+s*hh};end={dx:0,dy:s};}
    else{const c=P[m],t=Math.max(...[[a.x,c.x,X,hw],[a.y,c.y,Y,hh]].map(([u,v,o,h])=>Math.abs(v-u)<1e-6?0:((u<v?o-h:o+h)-u)/(v-u)));if(!(t>0&&t<1))continue;P[m]=onLine(a,c,t);end={};}
    if(k==='t'){pts=P;B=Object.assign({},B,P[P.length-1],end);}else{pts=P.reverse();A=Object.assign({},A,pts[0],end);}}
  return pts===g.pts?g:Object.assign({},g,{pts:e.route==='ortho'?simplify(pts):pts,A,B});}
const _egC0=edgeGeom,plainWay=(e,p,P)=>plugIn(e,p,ownLane(e,p,_egC0(e,p),P));
// The plain way of a cable depends on its two shapes and sockets, its bends and its lane only: that is its key. old: the cables of
// the last plan. A cable that has not changed is still the same object, with its key, plain way, what is in the way of it and its way around.
function layRest(P,L,old){const p=P.p,at=n=>{if(!n)return'';const b=nameBox(n);return[n.type,n.x,n.y,n.w,n.h,n.rot||0,b?b.w+' '+b.h:''].join();},far=[],led=new Set();
  for(const W of L){const e=W.e,l=W.a&&W.b&&e.route==='ortho'&&!W.bends.length?laneOf(e,p,P,W.pair):NO_LANE;
    if(!W.kept||l.i!==W.lane.i||l.n!==W.lane.n){const o=old&&old.get(e.id),key=['plain',e.route,at(nodeById(e.s.id,p)),e.s.port,e.s.x,e.s.y,at(nodeById(e.t.id,p)),e.t.port,e.t.x,e.t.y,...[W.a,W.b].flatMap(f=>f?[f.q.x,f.q.y,f.q.w,f.q.h,f.q.dir]:[]),l.i,l.n,...W.bends.flatMap(q=>[q.x,q.y])].join();
      if(o&&o.key===key){W.plain=o.plain;W.raw=o.raw;W.hit=o.sw===W.sw?o.hit:undefined;}else{W.plain=plainWay(e,p,P);W.raw=W.hit=undefined;}W.key=key;W.lane=l;}
    W.g=W.plain;W.path=null;if(W.byHand||e.route==='straight'||W.a&&W.a.n.rot||W.b&&W.b.n.rot){W.hit=W.raw=undefined;continue;}far.push(W);
    const F=W.hit;if(!F)W.hit=inTheWay(W,F===undefined?P.list:P.news,F);else if(F!==OWN&&P.faces.get(F.n.id)!==F)W.hit=inTheWay(W,P.list);if(W.hit)led.add(W.pack);}
  // Cables between the same two devices stay together: when one of them has to go around, all do.
  const D=[];for(const W of far)if(!led.has(W.pack))W.raw=undefined;else if(W.path=detourOf(W,P)){W.g=null;D.push(W);}if(D.length)spreadLegs(P,D);}
// was: the way that was worked out last, { g, key }.
function cableGeom(W,was,P){let pts=simplify(W.path.pts),segs=null;const S=pts,m=S.length-1,curved=W.e.route==='curved',r=curved?cornerRoom({g:{pts}},P,26):0,key=W.led=[W.e.route,r];for(const q of S)key.push(q.x,q.y);if(was&&sameList(was.key,key))return was.g;
  if(curved){segs=roundCorners(S,r);const long=new Set(segs.filter((_,i)=>i%2));pts=curvePts(segs,c=>long.has(c));}
  const end=(q,to)=>{const l=Math.hypot(to.x-q.x,to.y-q.y)||1;return{x:q.x,y:q.y,dx:(to.x-q.x)/l,dy:(to.y-q.y)/l};};return{A:end(S[0],S[1]||S[0]),B:end(S[m],S[m-1]||S[m]),pts,segs};}

/* ---- around the ports ---- */
// The height at which cables run along a device on side s: in the seam to its neighbour, or a little outside. The same for all
// cables that start here, except where they are plugged into a panel that stands on its own (keptOff), until something near it changes (makePlan).
function seamAt(F,s,P,W){const own=[W.a,W.b].map(f=>f&&P.faces.get(f.n.id)).find(G=>G&&G!==F&&!G.rack)||null;let M=P.seams.get(F);if(!M)P.seams.set(F,M=new Map());let h=M.get(own);if(!h)M.set(own,h={});return s in h?h[s]:h[s]=seamOf(F,s,P,W);}
function seamOf(F,s,P,W){const from=s<0?F.y1:F.y2,edge=s<0?F.box.y:F.box.y+F.box.h;let next=Infinity,touch=false;const see=b=>{if(b.x1>=F.box.x+F.box.w||b.x2<=F.box.x)return;const d=((s<0?b.y2:b.y1)-from)*s;if(d>-.5&&d<next)next=d;};
  for(const G of P.list)if(G!==F)see(keptOff(G,W));for(const o of P.others)if(o.rack){const d=((s<0?o.y2:o.y1)-edge)*s;if(Math.abs(d)<2&&o.x1<F.box.x+F.box.w&&o.x2>F.box.x)touch=true;}else see(o);
  const own=(edge-from)*s;return from+s*(touch?own+1:next-own<20?next/2:own+10);}
// Where an end can be left: { pre: points from the end outward, v: up or down, h: the height of its seam }.
function waysOut(e,k,W,P){const f=k==='s'?W.a:W.b,end=e[k];if(f){const F=P.faces.get(f.n.id);return F?[1,-1].map(s=>({pre:wayOut(f,s),v:true,h:seamAt(F,s,P,W)})):[];}
  if(!end.id)return[{pre:[{x:end.x,y:end.y}],v:true,h:end.y},{pre:[{x:end.x,y:end.y}],v:false}];const n=nodeById(end.id,P.p);if(!n)return[];
  return(end.port&&end.port!=='auto'?[end.port]:['n','e','s','w']).map(side=>{const q=portPos(n,side),b=side==='s'&&nameBox(n),d=18;if(Math.abs(q.dx)+Math.abs(q.dy)>1.01)return null;if(b)q.y=b.y+b.h+2;return{pre:[{x:q.x,y:q.y},{x:q.x+q.dx*d,y:q.y+q.dy*d}],v:Math.abs(q.dy)>.5,h:q.y+q.dy*d};}).filter(Boolean);}
// The way around depends on what is near the two ends and between them; spreadLegs() shifts its legs, so a clean copy is kept.
function detourOf(W,P){const b=W.area||(W.area=searchArea(W,P));if(W.raw===undefined||!calmNear(P.moved,b)){let w;if(W.kept&&P.run&&!P.run.ids.has(W.a.n.id)&&!P.run.ids.has(W.b.n.id))w=detourPast(W,P,b);else{W.past=null;w=cheapest(waysAround(W,P,b))[0];}W.raw=w&&(w.raw||(w.raw=wayPts(w)));}return W.raw&&{pts:W.raw.pts.slice(),move:W.raw.move};}
function searchArea(W,P){const box=k=>{const n=W.e[k].id&&nodeById(W.e[k].id,P.p);return n?nodeBox(n):{x:W.e[k].x,y:W.e[k].y,w:0,h:0};},u=unionBox([box('s'),box('t')]);return{x1:u.x-150,y1:u.y-150,x2:u.x+u.w+150,y2:u.y+u.h+150};}
// The cheapest way with elbows that crosses no ports: out of the one end, along a seam, and in at the other, if need be
// with a leg beside the devices in between. A way is { s, t, x, h }: its two ends (waysOut), and the side x that it goes along, or the height h
// of the only seam. How long it is (least) can be told before anybody looks at what it crosses, and that only makes it dearer: so
// the shortest are looked at first, until none that is left can be cheaper. Of two that cost the same the one with the lower rank
// counts: they stand in the order of the ends and then of the devices on the page.
// E is what stands around: a plan, or the part of one that stands still (stillPart).
function waysAround(W,E,R){const S=waysOut(W.e,'s',W,E),T=waysOut(W.e,'t',W,E),X=new Map(),ways=[],Q={S,T,X,ways,hard:[],face:[],soft:[],racks:[],fa:W.a&&E.faces.get(W.a.n.id),fb:W.b&&E.faces.get(W.b.n.id)};if(!S.length||!T.length)return Q;
  // The places for a leg beside what stands in the area. The devices of a rack share theirs.
  const beside=(a,b,i)=>{if(!X.has(a))X.set(a,i);if(!X.has(b))X.set(b,i+1);};let u,v,i=5e6;E.list.forEach((F,k)=>{const o=keptOff(F,W);if(boxesApart(o,R))return;Q.hard.push(o);Q.face.push(F);const[a,b]=F.sides;if(a!==u||b!==v)beside(u=a,v=b,2*(E.at?E.at[k]:k));});
  for(const o of E.others)if(!boxesApart(o,R)){Q.soft.push(o);i+=2;if(!o.rack)beside(Math.round(o.x1-12),Math.round(o.x2+12),i);}for(const r of E.racks)if(!boxesApart(r,R)){Q.racks.push(r);i+=2;beside(Math.round(r.x1-10),Math.round(r.x2+10),i);}
  for(const w of[...S,...T]){const P=w.pre;w.end=P[P.length-1];w.from=P[P.length-2];w.own=[];for(let i=1;i<P.length;i++)w.own.push(Math.abs(P[i-1].x-P[i].x)+Math.abs(P[i-1].y-P[i].y)+(i>1?12:0));}
  S.forEach((s,i)=>T.forEach((t,j)=>{const k=rankOf(i,j);if(s.v&&t.v)ways.push(newWay(s,t,null,s.h,k),newWay(s,t,null,t.h,k+1));else if(s.v||t.v)ways.push(newWay(s,t,null,0,k));for(const[x,i]of X)ways.push(newWay(s,t,x,0,k+2+i));}));
  ways.sort((a,b)=>a.least-b.least||a.rank-b.rank);return Q;}
// The cheapest of these ways, [way, what it costs], and of those that are free, if that is asked for. What a way costs is worked out once.
function cheapest(Q,free){let way=null,low=Infinity;for(const w of Q.ways){if(w.least>low)break;if(w.cost===undefined)w.cost=wayCost(Q,w);const c=w.cost;if(c===Infinity||c>low||c===low&&w.rank>way.rank||free&&!free(w))continue;way=w;low=c;}return[way,low];}
const rankOf=(i,j)=>(i*4+j)*1e7;
// The corners between the two ends of a way, in CX and CY with the end itself as the last one: along the seam at height h, or up to the side at x and
// along both seams.
const CX=[],CY=[];
function cornersOf(s,t,x,h){const a=s.end,b=t.end;let n=1;if(x===null){if(s.v&&t.v){CX[0]=a.x;CY[0]=h;CX[1]=b.x;CY[1]=h;n=2;}else{CX[0]=s.v?a.x:b.x;CY[0]=s.v?b.y:a.y;}}
  else{if(s.v){CX[0]=a.x;CY[0]=s.h;CX[1]=x;CY[1]=s.h;n=2;}else{CX[0]=x;CY[0]=a.y;}if(t.v){CX[n]=x;CY[n++]=t.h;CX[n]=b.x;CY[n++]=t.h;}else{CX[n]=x;CY[n++]=b.y;}}CX[n]=b.x;CY[n]=b.y;return n;}
function wayLength(s,t,x,h){const n=cornersOf(s,t,x,h);let c=(n-2)*45,px=s.end.x,py=s.end.y;for(let i=0;i<=n;i++){c+=Math.abs(px-CX[i])+Math.abs(py-CY[i]);px=CX[i];py=CY[i];}for(const v of s.own)c+=v;for(const v of t.own)c+=v;return c;}
const newWay=(s,t,x,h,rank)=>({s,t,x,h,rank,least:wayLength(s,t,x,h),cost:undefined,raw:null});
// What a way costs with all that it crosses, or Infinity where it crosses ports or runs back over its own stub.
function wayCost(Q,w){const n=cornersOf(w.s,w.t,w.x,w.h),back=(w,x,y)=>!!w.from&&(w.end.x-w.from.x)*(x-w.end.x)+(w.end.y-w.from.y)*(y-w.end.y)<-.01;let x=w.s.end.x,y=w.s.end.y,c=w.least;if(back(w.s,CX[0],CY[0])||back(w.t,CX[n-1],CY[n-1]))return Infinity;
  // First the ports: most ways run across some, and most of these with the leg in the middle.
  for(let j=n>>1,m=0;m<=n;m++,j=j===n?0:j+1){const u=j?CX[j-1]:x,v=j?CY[j-1]:y,X=CX[j],Y=CY[j],x1=Math.min(u,X)-.3,y1=Math.min(v,Y)-.3,x2=Math.max(u,X)+.3,y2=Math.max(v,Y)+.3,own=j?j===n?Q.fb:null:Q.fa;
    for(let k=0;k<Q.hard.length;k++){const F=Q.hard[k];if(x2>F.x1&&x1<F.x2&&y2>F.y1&&y1<F.y2&&!(own&&own===Q.face[k]&&boxesApart({x1,y1,x2,y2},F,-.4)))return Infinity;}}
  if(Q.soft.length||Q.racks.length)for(let i=0;i<=n;i++){const X=CX[i],Y=CY[i],x1=Math.min(x,X)-.3,y1=Math.min(y,Y)-.3,x2=Math.max(x,X)+.3,y2=Math.max(y,Y)+.3;
    for(const o of Q.soft)if(x2>o.x1&&x1<o.x2&&y2>o.y1&&y1<o.y2)c+=o.rack?40:o.name?120:300;for(const r of Q.racks)if(Math.abs(x-X)<.5&&x>r.x1&&x<r.x1+r.rail&&x2>r.x1&&x1<r.x2&&y2>r.y1&&y1<r.y2)c+=30;x=X;y=Y;}return c;}
const wayCrosses=(w,o)=>{const n=cornersOf(w.s,w.t,w.x,w.h);let x=w.s.end.x,y=w.s.end.y;for(let i=0;i<=n;i++){const X=CX[i],Y=CY[i];if(Math.max(x,X)+.3>o.x1&&Math.min(x,X)-.3<o.x2&&Math.max(y,Y)+.3>o.y1&&Math.min(y,Y)-.3<o.y2)return true;x=X;y=Y;}return false;};
// A way as { pts, move: the legs that may be shifted aside, [index, 'x' or 'y'] }: those along the seams and the one beside the devices.
function wayPts(w){const{s,t}=w,n=cornersOf(s,t,w.x,w.h),k=s.pre.length,pts=s.pre.slice();for(let i=0;i<n;i++)pts.push({x:CX[i],y:CY[i]});pts.push(...t.pre.slice().reverse());
  return{pts,move:w.x===null?s.v&&t.v?[[k,'y']]:[]:[...(s.v?[[k,'y']]:[]),[k+(s.v?1:0),'x'],...(t.v?[[k+(s.v?2:1),'y']]:[])]};}
// In the frames of a drag the same few devices change again and again (P.run). The ways past everything else are then listed once, with what they
// cost, and in every frame only what the moving devices do is looked at: they can lie on a way, or offer a leg beside themselves.
// Not for cables that are plugged into one of these devices.
function detourPast(W,P,R){const run=P.run,M=P.movers||moversOf(P);let q=W.past;if(!q||q.run!==run){q=W.past=waysAround(W,run.still||(run.still=stillPart(P,run)),R);q.run=run;q.best=cheapest(q);}
  const seam=(L,F)=>!P.stirred.has(F)||!L.length||L[0].h===seamAt(F,1,P,W)&&L[1].h===seamAt(F,-1,P,W),afresh=()=>cheapest(waysAround(W,P,R))[0];if(!seam(q.S,q.fa)||!seam(q.T,q.fb))return afresh();
  let[way,low]=q.best,near=0;for(const m of M)if(m.on=!boxesApart(m.box,R))near++;if(!near)return way;const free=w=>!M.some(m=>m.on&&wayCrosses(w,m.box));if(way&&!free(way))[way,low]=cheapest(q,free);
  const seen=new Set();for(const m of M)if(m.on)for(const k of[0,1]){const x=m.sides[k],i=2*m.at+k;if(q.X.has(x)){if(q.X.get(x)>i)return afresh();continue;}if(seen.has(x))continue;seen.add(x);
    // The leg at x would mostly run across the devices that the moving one is among.
    const column=m.cross[k]||(m.cross[k]=run.still.list.filter(F=>F.rack&&F.x1<x+.3&&F.x2>x-.3)),inside=x>R.x1+1&&x<R.x2-1;
    q.S.forEach((s,a)=>q.T.forEach((t,b)=>{if(wayLength(s,t,x,0)>low)return;if(inside&&s.v&&t.v){const y1=Math.min(s.h,t.h)-.3,y2=Math.max(s.h,t.h)+.3;for(const F of column)if(F.y1<y2&&F.y2>y1)return;}
      const w=newWay(s,t,x,0,rankOf(a,b)+2+i),c=w.cost=wayCost(q,w);if(c===Infinity||c>low||c===low&&w.rank>way.rank||!free(w))return;way=w;low=c;}));}
  return way;}
// The devices of a run where they are now, with their places among all (at), and those whose seams they can touch (stirred).
function moversOf(P){const M=P.movers=[];P.list.forEach((F,at)=>{if(P.run.ids.has(F.n.id))M.push({box:F.rack?F:F.whole,whole:F.whole,sides:F.sides,at,on:false,cross:[]});});P.stirred=new Set(P.list.filter(F=>M.some(m=>!boxesApart(m.whole,F.whole,21))));return M;}
// What stands still in a run, with the places (at) that it has among all.
function stillPart(P,run){const list=[],at=[];P.list.forEach((F,i)=>{if(!run.ids.has(F.n.id)){list.push(F);at.push(i);}});return{p:P.p,list,at,faces:P.faces,others:P.others,racks:P.racks,seams:new Map()};}
// Cables that run along the same seam or beside the same device lie side by side, in the order in which they cross each
// other least. A leg has the free room up to the next ports on either side.
function spreadLegs(P,D){const solid=[...P.list.map(F=>F.rack?F:F.whole),...P.others.filter(o=>!o.rack)];for(const k of['y','x']){const j=k==='y'?'x':'y',legs=[];
    for(const W of D)for(const[i,o]of W.path.move){if(o!==k)continue;const Q=W.path.pts,a=Q[i],b=Q[i+1];if(Math.abs(a[j]-b[j])<.5)continue;const up=a[j]<b[j],lo=up?a:b,hi=up?b:a,pl=Q[up?i-1:i+2],ph=Q[up?i+2:i-1],at=a[k];legs.push({W,i,at,near:Math.round(at),v:0,lo:lo[j],hi:hi[j],dl:pl?Math.sign(Math.round((pl[k]-at)*4)):0,dh:ph?Math.sign(Math.round((ph[k]-at)*4)):0});}
    legs.sort((a,b)=>a.near-b.near||a.lo-b.lo);
    for(let i=0;i<legs.length;){const G=[legs[i]];let hi=legs[i].hi;while(++i<legs.length&&Math.abs(legs[i].at-G[0].at)<1.5&&legs[i].lo<hi-1){G.push(legs[i]);hi=Math.max(hi,legs[i].hi);}const n=G.length;if(n<2)continue;
      // Two legs side by side: the one that ends within the other lies on the side it turns to.
      const end=(x,p,q)=>Math.abs(x)>.5?x>0?p:-q:Math.sign(p-q);
      if(n<=300)for(let u=0;u<n;u++)for(let w=u+1;w<n;w++){const a=G[u],b=G[w],v=Math.sign(end(a.lo-b.lo,a.dl,b.dl)+end(b.hi-a.hi,a.dh,b.dh));a.v+=v;b.v-=v;}else for(const a of G)a.v=a.dl*a.lo-a.dh*a.hi;G.sort((a,b)=>a.v-b.v||a.lo-b.lo||a.hi-b.hi);
      let up=9,down=9;const c=G[0].at,lo=Math.min(...G.map(l=>l.lo)),wide=Math.max(...G.map(({W})=>cordScale(W.a,W.b)*(W.e.style.sw||1.75)));for(const o of solid){const[a1,a2,b1,b2]=k==='y'?[o.x1,o.x2,o.y1,o.y2]:[o.y1,o.y2,o.x1,o.x2];if(a1>=hi||a2<=lo)continue;if(b2<=c+.5)up=Math.min(up,c-b2);else if(b1>=c-.5)down=Math.min(down,b1-c);}
      up=Math.max(0,up-wide*.6);down=Math.max(0,down-wide*.6);const step=Math.min(4,wide*3.2,(up+down)/(n-1)),half=step*(n-1)/2,mid=c+Math.max(-up+half,Math.min(down-half,0));
      G.forEach(({W,i},m)=>{const v=mid-half+m*step,Q=W.path.pts;for(const j of[i,i+1])Q[j]=k==='y'?{x:Q[j].x,y:v}:{x:v,y:Q[j].y};});}}}

/* ---- the plan of a page ---- */
const isShown=(o,p)=>visible(o,p)&&!tagHidden(o,p);
// Everything the ways depend on, as a list that is quick to compare. With it come the shapes and the plugged cables that are shown.
function wayState(p){const S=[];S.nodes=[];S.cables=[];for(const n of p.nodes){const L=n.kind==='container'?isRack(n):portLayout(n),on=isShown(n,p);if(on)S.nodes.push(n);S.push(n.id,n.x,n.y,n.w,n.h,n.rot||0,n.type,L,on);if(!L){const b=nameBox(n);S.push(b?b.w:0,b?b.h:0);}}
  for(const e of p.edges){if(!isPlugged(e))continue;const on=isShown(e,p);if(on&&!e[WAY])S.cables.push(e);S.push(e.id,e.s.id,e.s.port,e.s.x,e.s.y,e.t.id,e.t.port,e.t.x,e.t.y,e.route,e.style.sw,e.auto,e.pts.length,on);for(const q of e.pts)S.push(q.x,q.y);}return S;}
const sameList=(a,b)=>{if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true;},isPlugged=e=>/^(p\d|if:)/.test(e.s.port||'')||/^(p\d|if:)/.test(e.t.port||'');
let _plan=null;
function planOf(p){const o=_plan&&_plan.p===p?_plan:null;if(o&&(_held?o.held===_held:o.rev===docRev&&o.n===p.nodes.length&&o.m===p.edges.length&&o.stands.every(([n,x,y,w,h,r])=>n.x===x&&n.y===y&&n.w===w&&n.h===h&&n.rot===r)))return o;
  const S=wayState(p);if(o&&sameList(o.S,S)&&o.first===p.nodes[0]){Object.assign(o,{held:_held,rev:docRev});return o;}
  // The cables of the last plan live on in the new one: should that fail, there is none.
  const was=_plan;_plan=null;return _plan=makePlan(p,S,was&&was.p.id===p.id?was:null);}
// What costs time is done only where something has changed since the last plan (old): where the cables run is worked out for all of them,
// because lanes depend on the others, but the line itself and what it crosses only for those that somebody asks for (drawnWay). In
// the frames of a drag these are the cables of what moves.
function makePlan(p,S,old){const land=landOf(S.nodes,old&&old.land),P={p,S,held:_held,rev:docRev,n:p.nodes.length,m:p.edges.length,first:p.nodes[0],land,faces:land.faces,list:[...land.faces.values()],others:land.others,racks:land.racks,ways:new Map(),stands:[],seams:new Map(),since:new Map(),run:null},was=_sockets;if(land.sorted)old=null;
  for(const F of P.list)P.stands.push([F.n,F.n.x,F.n.y,F.n.w,F.n.h,F.n.rot]);
  // The height of a seam depends on what is up to 20 px away. run: in the frames of a drag, as long as the same devices and nothing else have changed.
  if(old){const M=P.moved=movedSince(P,old.land);P.news=P.list.filter(F=>old.faces.get(F.n.id)!==F);for(const[F,h]of old.seams)if(calmNear(M,F.whole,21))P.seams.set(F,h);P.run=!M.length||old.run&&old.run.key===M.key?old.run:_moving&&M.key?{key:M.key,ids:new Set(M.ids),still:null}:null;}
  _sockets=_sockets||new Map();try{for(const e of S.cables){const o=old&&old.ways.get(e.id),W=o&&sameCable(o,e,P)?o:wayFor(e,p);if(!W)continue;P.ways.set(e.id,W);
      if(W.kept=W===o){if(W.sw!==e.style.sw){W.sw=e.style.sw;W.hit=undefined;}}else{W.fa=W.a&&P.faces.get(W.a.n.id);W.fb=W.b&&P.faces.get(W.b.n.id);if(o)W.got=o.got;}}
    layWays(P,[...P.ways.values()],old&&old.ways);}finally{_sockets=was;}return P;}
// The devices, other shapes and racks among these nodes as they stand. What stands as it did in the last one (was) is the same object there and here,
// so that one look at it tells. sorted: the order has changed, and with it which of two equal ways counts.
function landOf(nodes,was){const Q={faces:new Map(),others:[],racks:[],all:new Map(),sorted:false},before=was&&was.all.keys(),
    add=(id,like,make)=>{const b=was&&was.all.get(id),o=b&&like(b)?b:make();if(b&&!Q.sorted){let k;do k=before.next();while(!k.done&&k.value!==id);Q.sorted=!!k.done;}Q.all.set(id,o);return o;},
    box=(id,b,more)=>{const x2=b.x+b.w,y2=b.y+b.h;return add(id,o=>!o.n&&o.x1===b.x&&o.y1===b.y&&o.x2===x2&&o.y2===y2&&Object.keys(more).every(k=>o[k]===more[k]),()=>Object.assign({x1:b.x,y1:b.y,x2,y2},more));};
  for(const n of nodes){if(n.kind==='container'){if(isRack(n))Q.racks.push(box(n.id,nodeBox(n),{rail:20*rackK(n)}));continue;}const L=portLayout(n);
    if(L&&!L.cfg.edge){const M=faceMap(n,L),b=nodeBox(n);Q.faces.set(n.id,add(n.id,o=>o.n===n&&o.map===M&&o.rot===(n.rot||0)&&o.box.x===b.x&&o.box.y===b.y&&o.box.w===b.w&&o.box.h===b.h&&o.rack===(n.kind==='rackdev'),()=>faceAt(n,L)));continue;}
    Q.others.push(box(n.id,nodeBox(n),{rack:n.kind==='rackdev',name:false}));const m=nameBox(n);if(m)Q.others.push(box(n.id+' name',m,{rack:false,name:true}));}
  return Q;}
// The boxes of all that came, went or changed since the page looked like that, before and after. What was found out about a cable then is still
// true while none of them is near it (calmNear). key: which these are, where all of them are devices that were there and still are.
function movedSince(P,was){let out=P.since.get(was);if(!out){out=[];out.ids=[];let faces=true;const now=P.land.all,put=(o,k,one)=>{out.push(o.whole||o);if(!o.n)faces=false;if(one)out.ids.push(k);};for(const[k,o]of now){const b=was.all.get(k);if(b!==o){put(o,k,true);if(b)put(b,k);else faces=false;}}for(const[k,b]of was.all)if(!now.has(k)){put(b,k,true);faces=false;}out.key=faces?JSON.stringify(out.ids):'';P.since.set(was,out);}return out;}
const calmNear=(moved,b,m=4)=>!!moved&&!moved.some(o=>!boxesApart(o,b,m));
// Is a cable of the last plan still what it was: plugged into the same two sockets, and these where they were?
function sameCable(W,e,P){const at=(k,F)=>!!F&&e[k].id===W.like[k].id&&e[k].port===W.like[k].port&&P.faces.get(e[k].id)===F;return W.e===e&&!e.pts.length&&!!W.like&&W.like.route===e.route&&at('s',W.fa)&&at('t',W.fb);}
function wayFor(e,p){const a=faceSocket(e.s,p),b=faceSocket(e.t,p);if(!a&&!b)return null;const bends=bendsOf(e,p),pair=e.s.id&&e.t.id?pairOf(e):'';return{e,a,b,bends,byHand:bends.length>0&&e.auto==null,cord:!bends.length&&stacked(a,b),ends:endsKey(e,p),pair,pack:e.route+(pair||e.id),sw:e.style.sw,like:e.pts.length?null:{route:e.route,s:Object.assign({},e.s),t:Object.assign({},e.t)}};}
const endsKey=(e,p)=>{const at=k=>{const n=e[k].id&&nodeById(e[k].id,p);return n?[n.id,e[k].port,n.x,n.y,n.w,n.h,n.rot||0]:[e[k].x,e[k].y];};return[e.route,...at('s'),...at('t'),e.auto,...e.pts.flatMap(q=>[q.x,q.y])].join();};
// Where all these cables run. The cords of a stack that is made up as before, with nothing new in it, keep their lanes.
function layWays(P,L,old){const C=[],R=[];for(const W of L)(W.cord?C:R).push(W);
  for(const S of cordStacks(C)){const O=S.L[0].stack;if(old&&O&&O.length===S.L.length&&S.L.every((W,i)=>O[i]===W)&&calmNear(P.moved,S))continue;layCords(P,S.L);for(const W of S.L)W.stack=S.L;}
  if(R.length)layRest(P,R,old);}
// The line of a cable (g) and what is not drawn as usual (cuts), as last worked out (got) while nothing about them has changed since.
function drawnWay(W,P){if(W.g&&W.land===P.land)return W;const o=W.got;if(!W.g)if(W.cord){const key=W.led=cordKey(W);W.g=o&&sameList(o.key,key)?o.g:cordGeom(W);}else W.g=cableGeom(W,o,P);
  if(o&&o.g===W.g&&o.sw===W.sw&&calmNear(movedSince(P,o.land),boxOfWay(W.g),8))W.cuts=o.cuts;else{W.g.r=cornerRoom(W,P);W.cuts=cutsOf(W,P);}
  W.land=P.land;W.got={g:W.g,key:W.path||W.cord?W.led:NO_KEY,cuts:W.cuts,land:P.land,sw:W.sw};return W;}
const NO_KEY=[];
// Rounded corners must not cut into the ports beside them: the radius that is free at every corner outside of a face.
function cornerRoom(W,P,most=7){const Q=W.g.segs?[]:W.g.pts;let r=most;for(let i=1;i<Q.length-1;i++){const{x,y}=Q[i];for(const F of P.list){if(F.x1-x>=r||x-F.x2>=r||F.y1-y>=r||y-F.y2>=r)continue;const d=Math.max(F.x1-x,x-F.x2,F.y1-y,y-F.y2);if(d>=0&&d<r)r=d;}}return Math.max(1,r);}
// The way of a cable, or null when it is plugged into no faceplate. A cable that is not as it was when the page was looked at
// (an end under the pointer, bends that are being tried) gets one of its own.
function wayOf(e,p){if(!isPlugged(e)||!inFront(e,p))return null;const P=planOf(p),W=P.ways.get(e.id);if(W&&(_held&&W.e.s===e.s&&W.e.t===e.t&&W.e.pts===e.pts&&W.e.route===e.route||W.ends===endsKey(e,p)))return drawnWay(W,P);const w=wayFor(e,p);if(w){layWays(P,[w]);drawnWay(w,P);}return w;}
// Callers get a list of their own, because some turn it round.
edgeGeom=function(e,p=pg()){if(e[WAY])return e[WAY];const W=wayOf(e,p);return W?Object.assign({},W.g,{pts:W.g.pts.slice()}):_egC0(e,p);};
// What is not drawn as usual: thin, the boxes in which the cable crosses ports that are not its own, and under, those of
// shapes that cover it. A foreign faceplate counts as a whole, or the line would change at every socket.
function cutsOf(W,P){const pts=W.g.pts,b=boxOfWay(W.g),m=halfWide(W),thin=[],along=[];
  for(const F of P.list){if(boxesApart(b,F,m)||inLane(W,F))continue;const own=plugged(W,F),C=socketsUnder(pts,b,W,F,m,!own);if(C)thin.push(...(own?C.map(c=>widerBox(c,1)):[widerBox(F,2)]));if(!own&&!boxesApart(b,F)&&levelRun(pts,F)>2*columnWide(F))along.push(widerBox(F,2));}
  thin.push(...along);const under=P.others.filter(o=>!o.rack&&!o.name&&!boxesApart(b,o)&&lineHits(pts,widerBox(o,-1))).map(o=>widerBox(o,-.5));
  return thin.length||under.length?{thin,under}:null;}
// A line in two: the pieces outside of all boxes and those inside.
function splitLine(P,boxes){const out=[],within=[];let last=null;const add=(on,a,b)=>{const L=on?within:out,l=L[L.length-1];if(last===on&&l)l.push(b);else L.push([a,b]);last=on;};
  for(let i=1;i<P.length;i++){const a=P[i-1],c=P[i],I=boxes.map(b=>pieceIn(a,c,b)).filter(Boolean).sort((u,v)=>u[0]-v[0]);let t=0;for(const[u,v]of I){if(v<=t)continue;if(u>t+1e-6)add(false,onLine(a,c,t),onLine(a,c,u));add(true,onLine(a,c,Math.max(t,u)),v>1-1e-6?c:onLine(a,c,v));t=v;}if(t<1-1e-6)add(false,t?onLine(a,c,t):a,c);}
  return{out,within};}
