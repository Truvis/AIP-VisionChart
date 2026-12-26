/*
 * yc_ways.js: the way of a cable that is plugged into a faceplate
 *
 * A cable that is plugged into a socket of a faceplate (rack device, switch, patch panel, wall jack) lies in front of
 * the devices, as it does in a real rack. It must not look as if it were plugged into anything else, so it keeps clear
 * of every socket and port number that is not its own:
 *   - between devices above each other it runs between the columns of sockets, also across the devices in between
 *     (layCords);
 *   - any other cable whose plain way would cross ports is led beside them, through the seams between the devices
 *     (layRest, detour). Cables that share such a seam get lanes (spreadLegs);
 *   - where there is no way around, or where the bends were set by hand, the pieces over ports are drawn thin and
 *     translucent (cutsOf). What is neither a faceplate nor a rack device covers the cable, as it covers any other line.
 * Nothing of this is stored: the document keeps the two ends and the bends set by hand, and nothing else.
 *
 * Lanes depend on all cables of a page, so the ways are worked out together and kept in a plan (planOf) until something
 * has moved. The way of a cable is a new object only when it really changed; the label places in yc_cords.js rely on that.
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
  let cells=null;const b=nodeBox(n);return Object.assign(turn(M),{n,box:b,map:M,rack:n.kind==='rackdev',cells:()=>cells||(cells=M.cells.map(turn)),lanes:()=>M.lanes.map(x=>n.x+x)});}
// Does a line touch a box { x1, y1, x2, y2 }?
function lineHits(P,b){for(let i=1;i<P.length;i++)if(pieceIn(P[i-1],P[i],b))return true;return false;}
// The part of the piece from a to c that lies in the box, as [from, to] between 0 and 1, or null.
function pieceIn(a,c,b){if(Math.max(a.x,c.x)<=b.x1||Math.min(a.x,c.x)>=b.x2||Math.max(a.y,c.y)<=b.y1||Math.min(a.y,c.y)>=b.y2)return null;let t0=0,t1=1;const dx=c.x-a.x,dy=c.y-a.y;
  if(Math.abs(dx)>1e-9){const u=(b.x1-a.x)/dx,v=(b.x2-a.x)/dx;t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));}if(Math.abs(dy)>1e-9){const u=(b.y1-a.y)/dy,v=(b.y2-a.y)/dy;t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));}return t1-t0>1e-6?[t0,t1]:null;}
const wayBox=P=>{let x1=1e9,y1=1e9,x2=-1e9,y2=-1e9;for(const q of P){if(q.x<x1)x1=q.x;if(q.x>x2)x2=q.x;if(q.y<y1)y1=q.y;if(q.y>y2)y2=q.y;}return{x1,y1,x2,y2};},boxesApart=(a,b,m=0)=>a.x2+m<=b.x1||a.x1-m>=b.x2||a.y2+m<=b.y1||a.y1-m>=b.y2;
const widerBox=(c,m)=>({x1:c.x1-m,y1:c.y1-m,x2:c.x2+m,y2:c.y2+m});
// A cord crosses its own two faces and those in between in free lanes: there is nothing to look for.
const inLane=(W,F)=>W.cord&&W.e.route!=='straight'&&(F.n===W.a.n||F.n===W.b.n||!!W.stops&&W.stops.some(s=>s.F===F&&s.free));
// The sockets under a cable, without those that it is plugged into: [{ F, cells }]. Half its width counts, too.
function portsUnder(pts,W,P){const out=[],b=wayBox(pts),m=.45*cordScale(W.a,W.b)*Math.min(2,W.e.style.sw||1.75);for(const F of P.faces.values()){if(boxesApart(b,F,m)||inLane(W,F))continue;const own=[W.a,W.b].filter(f=>f&&f.n===F.n).map(f=>f.q.id),C=F.cells().filter(c=>!own.includes(c.id)&&!boxesApart(b,c,m)&&lineHits(pts,widerBox(c,m)));if(C.length)out.push({F,cells:C});}return out;}

// What a cable that is not a cord keeps clear of on a device: its ports, and of a panel or an outlet that stands on its own the
// whole face, unless the cable is plugged in there.
const keptOff=(F,W)=>F.rack||W.a&&W.a.n===F.n||W.b&&W.b.n===F.n?F:{x1:F.box.x,y1:F.box.y,x2:F.box.x+F.box.w,y2:F.box.y+F.box.h};
// Between two rows of sockets a cable covers none, but it would look as if it were plugged into all of them. levelRun: how far
// it runs level across the ports of a face.
const levelRun=(pts,F)=>{let l=0;for(let i=1;i<pts.length;i++){const t=pieceIn(pts[i-1],pts[i],F);if(t)l+=(t[1]-t[0])*Math.abs(pts[i].x-pts[i-1].x);}return l;},columnWide=F=>1.6*Math.max(...F.cells().map(c=>c.x2-c.x1));
// It reaches its own socket from outside, never across it.
const overOwn=(pts,f)=>{const x=f.n.x+f.q.x,y=f.n.y+f.q.y,m=Math.min(1,f.q.h*.15),w=f.q.w/2-m,h=f.q.h/2-m;return lineHits(pts,{x1:x-w,y1:y-h,x2:x+w,y2:y+h});};
const inTheWay=(pts,W,P)=>{const b=wayBox(pts);if(W.a&&overOwn(pts,W.a)||W.b&&overOwn(pts,W.b))return true;for(const F of P.faces.values()){const o=keptOff(F,W),own=W.a&&W.a.n===F.n||W.b&&W.b.n===F.n;if(boxesApart(b,o,-1))continue;if(own?levelRun(pts,F)>columnWide(F):lineHits(pts,widerBox(o,-1)))return true;}return portsUnder(pts,W,P).length>0;};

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
function cordStacks(L){const by=new Map();for(const W of L){const k=pairOf(W.e);let S=by.get(k);if(!S){const a=W.a.n,b=W.b.n;by.set(k,S={x1:Math.min(a.x,b.x),y1:Math.min(a.y,b.y),x2:Math.max(a.x+a.w,b.x+b.w),y2:Math.max(a.y+a.h,b.y+b.h),L:[]});}S.L.push(W);}
  const out=[];for(let S of by.values()){for(let i=0;i<out.length;i++)if(!boxesApart(out[i],S,2)){const o=out.splice(i,1)[0];S={x1:Math.min(o.x1,S.x1),y1:Math.min(o.y1,S.y1),x2:Math.max(o.x2,S.x2),y2:Math.max(o.y2,S.y2),L:[...o.L,...S.L]};i=-1;}out.push(S);}return out;}
function layCords(P,L){const pass=new Map(),pairs=new Map(),zones=new Map(),faces=[...P.faces.values()].filter(F=>!F.n.rot);
  for(const W of L){W.rev=W.b.n.y<W.a.n.y;const[f,g]=W.rev?[W.b,W.a]:[W.a,W.b];W.top=wayOut(f,1);W.low=wayOut(g,-1);W.x0=W.top[W.top.length-1].x;W.x1=W.low[W.low.length-1].x;W.stops=[];
    if(W.e.route==='straight')continue;const y0=W.top[W.top.length-1].y,y1=W.low[W.low.length-1].y,k=f.n.id+' '+g.n.id;let mid=pairs.get(k);
    if(!mid)pairs.set(k,mid=faces.filter(F=>F.n!==f.n&&F.n!==g.n&&F.y1>y0&&F.y2<y1&&F.x1<Math.max(f.n.x+f.n.w,g.n.x+g.n.w)&&F.x2>Math.min(f.n.x,g.n.x)).sort((a,b)=>a.y1-b.y1));
    for(const F of mid){const x=W.x0+(W.x1-W.x0)*((F.y1+F.y2)/2-y0)/(y1-y0);if(x<F.x1-12||x>F.x2+12)continue;if(!pass.has(F))pass.set(F,[]);pass.get(F).push({W,x});}}
  for(const[F,T]of pass){T.sort((a,b)=>a.x-b.x||a.W.x0-b.W.x0);const lanes=F.lanes(),X=shareLanes(T.map(t=>t.x),lanes);T.forEach((t,i)=>t.W.stops.push({F,x:X[i],y0:F.y1,y1:F.y2,free:lanes.length>0}));}
  // Between two faces every cord with elbows has one level leg. Cables to the right and cables to the left are counted on
  // their own, each in the order in which they do not cross. Where there is no room for a lane each, they take the short way.
  for(const W of L){W.stops.sort((a,b)=>a.y0-b.y0);W.level=[];const t=W.top[W.top.length-1],l=W.low[W.low.length-1];W.legs=[t,...W.stops.flatMap(s=>[{x:s.x,y:s.y0},{x:s.x,y:s.y1}]),l];
    // A little straight on before a cord bends, or it would graze the sockets beside it.
    for(let j=0;j<W.legs.length;j+=2){const a=W.legs[j],b=W.legs[j+1],d=Math.max(0,Math.min(1,(b.y-a.y)*.12));W.legs[j]={x:a.x,y:a.y+d};W.legs[j+1]={x:b.x,y:b.y-d};}if(W.e.route!=='ortho')continue;
    for(let j=0;j<W.legs.length;j+=2){const a=W.legs[j],b=W.legs[j+1];if(Math.abs(a.x-b.x)<.5){W.level[j/2]=null;continue;}const up=j?W.stops[j/2-1].F.n.id:(W.rev?W.b:W.a).n.id,down=j/2<W.stops.length?W.stops[j/2].F.n.id:(W.rev?W.a:W.b).n.id,k=up+' '+down+(b.x>a.x?' >':' <');let z=zones.get(k);if(!z)zones.set(k,z={T:[],top:-1e9,low:1e9,k:0,right:b.x>a.x});z.T.push({W,j:j/2,x:a.x,to:b.x});z.top=Math.max(z.top,a.y);z.low=Math.min(z.low,b.y);z.k=Math.max(z.k,cordScale(W.a,W.b)*3.2);}}
  for(const z of zones.values()){z.T.sort((a,b)=>z.right?b.x-a.x||b.to-a.to:a.x-b.x||a.to-b.to);const n=z.T.length,H=z.low-z.top;if((n+1)*z.k>H){for(const t of z.T)t.W.short=true;continue;}const step=Math.min(H/(n+1),12);z.T.forEach((t,i)=>{t.W.level[t.j]=(z.top+z.low)/2+(i-(n-1)/2)*step;});}
  for(const W of L)W.key=[W.e.route,W.rev,W.short,...W.top.flatMap(q=>[q.x,q.y]),...W.legs.flatMap(q=>[q.x,q.y]),...W.level,...W.low.flatMap(q=>[q.x,q.y])].join();}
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
function laneOf(e,p,P){let by=P.bundles;if(!by){by=P.bundles=new Map();for(const W of P.ways.values()){if(W.cord||!W.a||!W.b||W.e.route!=='ortho'||W.a.n===W.b.n||W.bends.length)continue;const k=pairOf(W.e);if(!by.has(k))by.set(k,[]);by.get(k).push(W);}
    for(const[k,L]of by){const x=f=>f.n.x+f.q.x+(f.L.cfg.rows>1&&f.q.dir<0?.1:0),up=W=>W.a.n.y<W.b.n.y||W.a.n.y===W.b.n.y&&W.a.n.id<W.b.n.id,T=L.map(W=>{const[u,v]=up(W)?[W.a,W.b]:[W.b,W.a];return{id:W.e.id,a:x(u),right:x(v)>=x(u)};}),m=new Map();for(const d of[true,false]){const D=T.filter(t=>t.right===d).sort((a,b)=>d?b.a-a.a:a.a-b.a);D.forEach((t,i)=>m.set(t.id,{i,n:D.length}));}by.set(k,m);}}
  const m=e.s.id&&e.t.id&&by.get(pairOf(e));return m&&m.get(e.id)||{i:0,n:1};}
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
// The plain way of a cable depends on its two shapes and sockets, its bends and its lane only.
function layRest(P,L,old){const p=P.p,at=n=>{if(!n)return'';const b=nameBox(n);return[n.type,n.x,n.y,n.w,n.h,n.rot||0,b?b.w+' '+b.h:''].join();},far=[],led=new Set(),with_=W=>W.e.route+(W.e.s.id&&W.e.t.id?pairOf(W.e):W.e.id);
  for(const W of L){const e=W.e,l=W.a&&W.b&&e.route==='ortho'&&!W.bends.length?laneOf(e,p,P):{i:0,n:1};W.key=['plain',e.route,at(nodeById(e.s.id,p)),e.s.port,e.s.x,e.s.y,at(nodeById(e.t.id,p)),e.t.port,e.t.x,e.t.y,...[W.a,W.b].flatMap(f=>f?[f.q.x,f.q.y,f.q.w,f.q.h,f.q.dir]:[]),l.i,l.n,...W.bends.flatMap(q=>[q.x,q.y])].join();
    const o=old&&old.get(e.id);W.plain=o&&o.key===W.key&&o.plain||plainWay(e,p,P);
    if(W.byHand||e.route==='straight'||W.a&&W.a.n.rot||W.b&&W.b.n.rot)continue;far.push(W);W.hits=o&&o.plain===W.plain&&o.hits!=null&&calmNear(P,wayBox(W.plain.pts))?o.hits:W.a&&W.b&&W.a.n===W.b.n||inTheWay(W.plain.pts,W,P);if(W.hits)led.add(with_(W));}
  // Cables between the same two devices stay together: when one of them has to go around, all do.
  const D=[];for(const W of far)if(led.has(with_(W))&&(W.path=detourOf(W,P,old&&old.get(W.e.id))))D.push(W);if(D.length)spreadLegs(P,D);
  for(const W of L)if(!W.path)W.g=W.plain;}
function cableGeom(W,o,P){let pts=simplify(W.path.pts),segs=null;const S=pts,m=S.length-1,curved=W.e.route==='curved',r=curved?cornerRoom({g:{pts}},P,26):0,key=S.map(q=>q.x+' '+q.y).join()+W.e.route+r;W.led=key;if(o&&o.led===key)return o.g;
  if(curved){segs=roundCorners(S,r);const long=new Set(segs.filter((_,i)=>i%2));pts=curvePts(segs,c=>long.has(c));}
  const end=(q,to)=>{const l=Math.hypot(to.x-q.x,to.y-q.y)||1;return{x:q.x,y:q.y,dx:(to.x-q.x)/l,dy:(to.y-q.y)/l};};return{A:end(S[0],S[1]||S[0]),B:end(S[m],S[m-1]||S[m]),pts,segs};}

/* ---- around the ports ---- */
// The height at which cables run along a device on side s: in the seam to its neighbour, or a little outside.
function seamAt(F,s,P,W){const from=s<0?F.y1:F.y2,edge=s<0?F.box.y:F.box.y+F.box.h;let next=Infinity,touch=false;const see=(b,face)=>{if(b.x1>=F.box.x+F.box.w||b.x2<=F.box.x)return;const d=((s<0?b.y2:b.y1)-from)*s;if(d>-.5&&d<next)next=d;};
  for(const G of P.faces.values())if(G!==F)see(keptOff(G,W));for(const o of P.others)if(o.rack){const d=((s<0?o.y2:o.y1)-edge)*s;if(Math.abs(d)<2&&o.x1<F.box.x+F.box.w&&o.x2>F.box.x)touch=true;}else see(o);
  const own=(edge-from)*s;return from+s*(touch?own+1:next-own<20?next/2:own+10);}
// Where an end can be left: { pre: points from the end outward, v: up or down, h: the height of its seam }.
function waysOut(e,k,W,P){const f=k==='s'?W.a:W.b,end=e[k];if(f){const F=P.faces.get(f.n.id);return F?[1,-1].map(s=>({pre:wayOut(f,s),v:true,h:seamAt(F,s,P,W)})):[];}
  if(!end.id)return[{pre:[{x:end.x,y:end.y}],v:true,h:end.y},{pre:[{x:end.x,y:end.y}],v:false}];const n=nodeById(end.id,P.p);if(!n)return[];
  return(end.port&&end.port!=='auto'?[end.port]:['n','e','s','w']).map(side=>{const q=portPos(n,side),b=side==='s'&&nameBox(n),d=18;if(Math.abs(q.dx)+Math.abs(q.dy)>1.01)return null;if(b)q.y=b.y+b.h+2;return{pre:[{x:q.x,y:q.y},{x:q.x+q.dx*d,y:q.y+q.dy*d}],v:Math.abs(q.dy)>.5,h:q.y+q.dy*d};}).filter(Boolean);}
// The way around depends on what is near the two ends and between them; spreadLegs() shifts its legs, so a clean copy is kept.
function detourOf(W,P,o){const b=searchArea(W,P);if(!(o&&o.raw!==undefined&&o.plain===W.plain&&calmNear(P,b)))W.raw=detour(W,P,b);else W.raw=o.raw;return W.raw&&{pts:W.raw.pts.map(q=>({x:q.x,y:q.y})),move:W.raw.move};}
function searchArea(W,P){const box=k=>{const n=W.e[k].id&&nodeById(W.e[k].id,P.p);return n?nodeBox(n):{x:W.e[k].x,y:W.e[k].y,w:0,h:0};},u=unionBox([box('s'),box('t')]);return{x1:u.x-150,y1:u.y-150,x2:u.x+u.w+150,y2:u.y+u.h+150};}
// The cheapest way with elbows that crosses no ports: out of the one end, along a seam, and in at the other, if need be
// with a leg beside the devices in between. { pts, move: the legs that may be shifted aside, [index, 'x' or 'y'] }, or null.
function detour(W,P,R){const S=waysOut(W.e,'s',W,P),T=waysOut(W.e,'t',W,P);
  const hard=[...P.faces.values()].map(F=>Object.assign({F,box:F.box},keptOff(F,W))).filter(F=>!boxesApart(F,R)),soft=P.others.filter(o=>!boxesApart(o,R)),X=new Set();for(const F of hard)X.add(Math.round(F.box.x-10)).add(Math.round(F.box.x+F.box.w+10));for(const o of soft)if(!o.rack)X.add(Math.round(o.x1-12)).add(Math.round(o.x2+12));for(const r of P.racks)if(!boxesApart(r,R))X.add(Math.round(r.x1-10)).add(Math.round(r.x2+10));
  let best=null,low=Infinity;const len=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  const look=(s,t,inner,move)=>{const from=s.pre[s.pre.length-1],to=t.pre[t.pre.length-1],Q=[from,...inner,to];let c=(inner.length-2)*45;for(let i=1;i<Q.length;i++)c+=len(Q[i-1],Q[i]);for(const w of[s,t])for(let i=1;i<w.pre.length;i++)c+=len(w.pre[i-1],w.pre[i])+(i>1?12:0);if(c>=low)return;
    // Back over the own stub is no way.
    for(const w of[s,t]){const a=w.pre[w.pre.length-1],b=w===s?Q[1]:Q[Q.length-2],o=w.pre[w.pre.length-2];if(o&&(a.x-o.x)*(b.x-a.x)+(a.y-o.y)*(b.y-a.y)<-.01)return;}
    for(let i=1;i<Q.length;i++){const a=Q[i-1],b=Q[i],l={x1:Math.min(a.x,b.x)-.3,y1:Math.min(a.y,b.y)-.3,x2:Math.max(a.x,b.x)+.3,y2:Math.max(a.y,b.y)+.3};for(const F of hard)if(!boxesApart(l,F)&&!(i===1&&s.own===F.F&&boxesApart(l,F,-.4)||i===Q.length-1&&t.own===F.F&&boxesApart(l,F,-.4)))return;for(const o of soft)if(!boxesApart(l,o))c+=o.rack?40:o.name?120:300;for(const r of P.racks)if(Math.abs(a.x-b.x)<.5&&a.x>r.x1&&a.x<r.x1+r.rail&&!boxesApart(l,r))c+=30;if(c>=low)return;}
    low=c;best={pts:[...s.pre,...inner,...t.pre.slice().reverse()],move:move.map(([i,k])=>[s.pre.length+i,k])};};
  for(const f of[W.a&&P.faces.get(W.a.n.id)])for(const s of S)s.own=f;for(const f of[W.b&&P.faces.get(W.b.n.id)])for(const t of T)t.own=f;
  for(const s of S)for(const t of T){const a=s.pre[s.pre.length-1],b=t.pre[t.pre.length-1];
    if(s.v&&t.v)for(const h of[s.h,t.h])look(s,t,[{x:a.x,y:h},{x:b.x,y:h}],[[0,'y']]);else if(s.v)look(s,t,[{x:a.x,y:b.y}],[]);else if(t.v)look(s,t,[{x:b.x,y:a.y}],[]);
    for(const x of X){const m=(w,q)=>w.v?[{x:q.x,y:w.h},{x,y:w.h}]:[{x,y:q.y}],A=m(s,a),B=m(t,b).reverse(),i=A.length;look(s,t,[...A,...B],[...(s.v?[[0,'y']]:[]),[i-1,'x'],...(t.v?[[i,'y']]:[])]);}}
  return best;}
// Cables that run along the same seam or beside the same device lie side by side, in the order in which they cross each
// other least. A leg has the free room up to the next ports on either side.
function spreadLegs(P,D){for(const k of['y','x']){const j=k==='y'?'x':'y',legs=[];
    for(const W of D)for(const[i,o]of W.path.move){if(o!==k)continue;const Q=W.path.pts,a=Q[i],b=Q[i+1];if(Math.abs(a[j]-b[j])<.5)continue;const[lo,hi]=a[j]<b[j]?[a,b]:[b,a],[pl,ph]=a[j]<b[j]?[Q[i-1],Q[i+2]]:[Q[i+2],Q[i-1]],at=a[k];legs.push({W,i,at,lo:lo[j],hi:hi[j],dl:pl?Math.sign(Math.round((pl[k]-at)*4)):0,dh:ph?Math.sign(Math.round((ph[k]-at)*4)):0,wide:cordScale(W.a,W.b)*(W.e.style.sw||1.75)});}
    legs.sort((a,b)=>Math.round(a.at)-Math.round(b.at)||a.lo-b.lo);
    for(let i=0;i<legs.length;){const G=[legs[i]];let hi=legs[i].hi;while(++i<legs.length&&Math.abs(legs[i].at-G[0].at)<1.5&&legs[i].lo<hi-1){G.push(legs[i]);hi=Math.max(hi,legs[i].hi);}const n=G.length;if(n<2)continue;
      // Two legs side by side: the one that ends within the other lies on the side it turns to.
      const side=(a,b)=>{let v=0;for(const[s,d]of[['lo','dl'],['hi','dh']]){const x=s==='lo'?a.lo-b.lo:b.hi-a.hi;if(Math.abs(x)>.5)v+=x>0?a[d]:-b[d];else if(a[d]!==b[d])v+=Math.sign(a[d]-b[d]);}return v;};
      if(n<=300)for(const a of G){a.v=0;for(const b of G)if(a!==b)a.v+=Math.sign(side(a,b));}else for(const a of G)a.v=a.dl*a.lo-a.dh*a.hi;G.sort((a,b)=>a.v-b.v||a.lo-b.lo||a.hi-b.hi);
      let up=9,down=9;const c=G[0].at,lo=Math.min(...G.map(l=>l.lo)),wide=Math.max(...G.map(l=>l.wide));for(const o of[...[...P.faces.values()].map(F=>F.rack?F:{x1:F.box.x,y1:F.box.y,x2:F.box.x+F.box.w,y2:F.box.y+F.box.h}),...P.others.filter(o=>!o.rack)]){const[a1,a2,b1,b2]=k==='y'?[o.x1,o.x2,o.y1,o.y2]:[o.y1,o.y2,o.x1,o.x2];if(a1>=hi||a2<=lo)continue;if(b2<=c+.5)up=Math.min(up,c-b2);else if(b1>=c-.5)down=Math.min(down,b1-c);}
      up=Math.max(0,up-wide*.6);down=Math.max(0,down-wide*.6);const step=Math.min(4,wide*3.2,(up+down)/(n-1)),half=step*(n-1)/2,mid=c+Math.max(-up+half,Math.min(down-half,0));
      G.forEach((l,m)=>{const v=mid-half+m*step,Q=l.W.path.pts;Q[l.i]=Object.assign({},Q[l.i],{[k]:v});Q[l.i+1]=Object.assign({},Q[l.i+1],{[k]:v});});}}
  }

/* ---- the plan of a page ---- */
const isShown=(o,p)=>visible(o,p)&&!tagHidden(o,p);
// Everything the ways depend on, as a list that is quick to compare.
function wayState(p){const S=[];for(const n of p.nodes){const L=n.kind==='container'?isRack(n):portLayout(n);S.push(n.id,n.x,n.y,n.w,n.h,n.rot||0,n.type,L,isShown(n,p));if(!L){const b=nameBox(n);S.push(b?b.w:0,b?b.h:0);}}
  for(const e of p.edges){if(!isPlugged(e))continue;S.push(e.id,e.s.id,e.s.port,e.s.x,e.s.y,e.t.id,e.t.port,e.t.x,e.t.y,e.route,e.style.sw,e.auto,e.pts.length,isShown(e,p));for(const q of e.pts)S.push(q.x,q.y);}return S;}
const sameList=(a,b)=>{if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true;},isPlugged=e=>/^(p\d|if:)/.test(e.s.port||'')||/^(p\d|if:)/.test(e.t.port||'');
let _plan=null;
function planOf(p){const o=_plan&&_plan.p===p?_plan:null;if(o&&(_held?o.held===_held:o.rev===docRev&&o.n===p.nodes.length&&o.m===p.edges.length&&o.stands.every(([n,x,y,w,h,r])=>n.x===x&&n.y===y&&n.w===w&&n.h===h&&n.rot===r)))return o;
  const S=wayState(p);if(o&&sameList(o.S,S)&&o.first===p.nodes[0]){Object.assign(o,{held:_held,rev:docRev});return o;}return _plan=makePlan(p,S,_plan&&_plan.p.id===p.id?_plan:null);}
function makePlan(p,S,old){const P={p,S,held:_held,rev:docRev,n:p.nodes.length,m:p.edges.length,first:p.nodes[0],faces:new Map(),others:[],racks:[],ways:new Map(),stands:[]},was=_sockets;
  for(const n of p.nodes){if(!isShown(n,p))continue;const b=nodeBox(n),q={n,x1:b.x,y1:b.y,x2:b.x+b.w,y2:b.y+b.h};if(n.kind==='container'){if(isRack(n))P.racks.push(Object.assign(q,{rail:20*rackK(n)}));continue;}const L=portLayout(n);if(L&&!L.cfg.edge){P.faces.set(n.id,faceAt(n,L));P.stands.push([n,n.x,n.y,n.w,n.h,n.rot]);}else{P.others.push(Object.assign(q,{rack:n.kind==='rackdev'}));const m=nameBox(n);if(m)P.others.push({n,name:true,x1:m.x,y1:m.y,x2:m.x+m.w,y2:m.y+m.h});}}
  if(old)P.moved=movedSince(P,old);_sockets=_sockets||new Map();try{for(const e of p.edges){if(!isPlugged(e)||e[WAY]||!isShown(e,p))continue;const W=keptWay(e,old,P)||wayFor(e,p);if(W)P.ways.set(e.id,W);}if(old)cablesSince(P,old);layWays(P,[...P.ways.values()],old&&old.ways);}finally{_sockets=was;}return P;}
// Where something changed since the last plan: the boxes of all devices and shapes that came, went or moved, before and after, and of all cables that did.
// What was found out about a cable stays true while none of them is near it (calmNear).
function movedSince(P,old){P.changed=new Set();const now=new Map(),was=new Map(),out=[],all=(Q,m)=>{for(const F of Q.faces.values())m.set(F.n.id,F);for(const o of Q.others)m.set(o.n.id+(o.name?' name':''),o);for(const r of Q.racks)m.set(r.n.id,r);};all(P,now);all(old,was);const same=(a,b)=>a.x1===b.x1&&a.y1===b.y1&&a.x2===b.x2&&a.y2===b.y2&&a.map===b.map&&!a.rack===!b.rack,put=o=>P.changed.add(o.n.id)&&out.push(o.box?{x1:o.box.x,y1:o.box.y,x2:o.box.x+o.box.w,y2:o.box.y+o.box.h}:o);
  for(const[k,o]of now){const b=was.get(k);if(!b||!same(o,b)){put(o);if(b)put(b);}}for(const[k,b]of was)if(!now.has(k))put(b);return out;}
function cablesSince(P,old){const out=P.moved,ends=W=>wayBox(['s','t'].flatMap(k=>{const n=W.e[k].id&&(k==='s'?W.a:W.b)?(k==='s'?W.a:W.b).n:null,b=n&&nodeBox(n);return b?[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y+b.h}]:[];}));for(const[id,W]of P.ways){const o=old.ways.get(id);if(!o||o.ends!==W.ends||o.sw!==W.sw){out.push(ends(W));if(o)out.push(wayBox(o.g.pts));}}for(const[id,o]of old.ways)if(!P.ways.has(id))out.push(wayBox(o.g.pts));}
// Most cables have not changed since the last frame of a drag: neither they nor their two faceplates.
function keptWay(e,old,P){const o=old&&old.ways.get(e.id),at=(q,b,f)=>f&&q.id===b.id&&q.port===b.port&&!P.changed.has(q.id)&&(P.faces.get(q.id)||{}).n===f.n;return o&&o.e===e&&!e.pts.length&&o.like&&o.like.route===e.route&&at(e.s,o.like.s,o.a)&&at(e.t,o.like.t,o.b)?{e,a:o.a,b:o.b,bends:o.bends,byHand:o.byHand,cord:o.cord,ends:o.ends,like:o.like,sw:e.style.sw}:null;}
const calmNear=(P,b)=>!!P.moved&&!P.moved.some(m=>!boxesApart(m,b,4));
function wayFor(e,p){const a=faceSocket(e.s,p),b=faceSocket(e.t,p);if(!a&&!b)return null;const bends=bendsOf(e,p);return{e,a,b,bends,byHand:bends.length>0&&e.auto==null,cord:!bends.length&&stacked(a,b),ends:endsKey(e,p),sw:e.style.sw,like:e.pts.length?null:{route:e.route,s:Object.assign({},e.s),t:Object.assign({},e.t)}};}
const endsKey=(e,p)=>{const at=k=>{const n=e[k].id&&nodeById(e[k].id,p);return n?[n.id,e[k].port,n.x,n.y,n.w,n.h,n.rot||0]:[e[k].x,e[k].y];};return[e.route,...at('s'),...at('t'),e.auto,...e.pts.flatMap(q=>[q.x,q.y])].join();};
function layWays(P,L,old){const C=L.filter(W=>W.cord),R=L.filter(W=>!W.cord);for(const S of cordStacks(C))if(old&&calmNear(P,S))for(const W of S.L){const{g,cuts,key}=old.get(W.e.id);Object.assign(W,{g,cuts,key,kept:true});}else layCords(P,S.L);if(R.length)layRest(P,R,old);
  for(const W of L){if(W.kept)continue;const o=old&&old.get(W.e.id);if(W.cord)W.g=o&&o.key===W.key&&o.g||cordGeom(W);else if(W.path)W.g=cableGeom(W,o,P);if(o&&o.g===W.g&&o.sw===W.sw&&calmNear(P,wayBox(W.g.pts))){W.cuts=o.cuts;continue;}W.g.r=cornerRoom(W,P);W.cuts=cutsOf(W,P);}}
// Rounded corners must not cut into the ports beside them: the radius that is free at every corner outside of a face.
function cornerRoom(W,P,most=7){const Q=W.g.segs?[]:W.g.pts;let r=most;for(let i=1;i<Q.length-1;i++)for(const F of P.faces.values()){const d=Math.max(F.x1-Q[i].x,Q[i].x-F.x2,F.y1-Q[i].y,Q[i].y-F.y2);if(d>=0&&d<r)r=d;}return Math.max(1,r);}
// The way of a cable, or null when it is plugged into no faceplate. A cable that is not as it was when the page was looked at
// (an end under the pointer, bends that are being tried) gets one of its own.
function wayOf(e,p){if(!isPlugged(e)||!inFront(e,p))return null;const P=planOf(p),W=P.ways.get(e.id);if(W&&(_held&&W.e.s===e.s&&W.e.t===e.t&&W.e.pts===e.pts&&W.e.route===e.route||W.ends===endsKey(e,p)))return W;const w=wayFor(e,p);if(w)layWays(P,[w]);return w;}
// Callers get a list of their own, because some turn it round.
edgeGeom=function(e,p=pg()){if(e[WAY])return e[WAY];const W=wayOf(e,p);return W?Object.assign({},W.g,{pts:W.g.pts.slice()}):_egC0(e,p);};
// What is not drawn as usual: thin, the boxes in which the cable crosses ports that are not its own, and under, those of
// shapes that cover it. A foreign faceplate counts as a whole, or the line would change at every socket.
function cutsOf(W,P){const pts=W.g.pts,b=wayBox(pts),thin=portsUnder(pts,W,P).flatMap(({F,cells})=>W.a&&W.a.n===F.n||W.b&&W.b.n===F.n?cells.map(c=>widerBox(c,1)):[widerBox(F,2)]);for(const F of P.faces.values())if(!boxesApart(b,F)&&!inLane(W,F)&&!(W.a&&W.a.n===F.n||W.b&&W.b.n===F.n)&&levelRun(pts,F)>2*columnWide(F))thin.push(widerBox(F,2));
  const under=P.others.filter(o=>!o.rack&&!o.name&&!boxesApart(b,o)&&lineHits(pts,widerBox(o,-1))).map(o=>widerBox(o,-.5));
  return thin.length||under.length?{thin,under}:null;}
// A line in two: the pieces outside of all boxes and those inside.
function splitLine(P,boxes){const out=[],within=[];let last=null;const add=(on,a,b)=>{const L=on?within:out,l=L[L.length-1];if(last===on&&l)l.push(b);else L.push([a,b]);last=on;};
  for(let i=1;i<P.length;i++){const a=P[i-1],c=P[i],I=boxes.map(b=>pieceIn(a,c,b)).filter(Boolean).sort((u,v)=>u[0]-v[0]);let t=0;for(const[u,v]of I){if(v<=t)continue;if(u>t+1e-6)add(false,onLine(a,c,t),onLine(a,c,u));add(true,onLine(a,c,Math.max(t,u)),v>1-1e-6?c:onLine(a,c,v));t=v;}if(t<1-1e-6)add(false,t?onLine(a,c,t):a,c);}
  return{out,within};}
