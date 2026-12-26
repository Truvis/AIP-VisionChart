/*
 * Cables around shapes. After an import or Auto layout, routeAround() looks for elbow connectors that would run
 * through a shape and gives them bends that lead around it. The bends are ordinary waypoints plus a mark
 * (edge.auto): a fingerprint of where both ends were. When an end moves, the fingerprint no longer fits, the
 * bends are ignored (bendsOf) and commit() finds new ones. Bends drawn by hand have no mark and are never
 * changed. Lines drawn by hand are led around shapes in the same way, once, when they are made (drawnLine).
 *
 * The search is A* on the lines beside the shapes, not on pixels. On a large page there are thousands of lines, so
 * each cable uses those near its two ends and a sample of those between (pick). Running totals (sums) tell whether
 * a shape stands in a stretch that is stepped over.
 */
const ROUTE={gap:18,near:8,lanes:[28,38],bend:45,share:.6,label:30,cells:4e6,all:150,reach:280,between:30};

// Everything the bends depend on: where the ends are to each other, their size and ports, and the first bend.
function routeMark(e,p){const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!a||!b||!e.pts.length)return 0;let h=7;
  for(const v of[b.x-a.x,b.y-a.y,a.w,a.h,b.w,b.h,a.rot||0,b.rot||0,e.pts[0].x-a.x,e.pts[0].y-a.y])h=(h*31+Math.round(v*4))|0;for(const c of e.route+e.s.port+e.t.port)h=(h*31+c.charCodeAt(0))|0;return h||1;}
// The bends that count now.
function bendsOf(e,p=pg()){return e.auto!=null&&e.auto!==routeMark(e,p)?[]:e.pts;}

// Which shapes does this line run through? Its own two count as well: a cable must leave them, not cross them.
function shapesHit(pts,boxes){let n=0;for(const b of boxes){const x1=b.x+1,y1=b.y+1,x2=b.x+b.w-1,y2=b.y+b.h-1;
    for(let i=1;i<pts.length;i++){const a=pts[i-1],c=pts[i];if(Math.max(a.x,c.x)>x1&&Math.min(a.x,c.x)<x2&&Math.max(a.y,c.y)>y1&&Math.min(a.y,c.y)<y2){n++;break;}}}return n;}

// The same for many lines: the shapes are sorted into squares, so a line looks only at those beside it.
function hitCounter(boxes,size=256){const M=new Map(),wide=[],c=v=>Math.floor(v/size);for(const b of boxes){const x0=c(b.x),x1=c(b.x+b.w),y0=c(b.y),y1=c(b.y+b.h);if(!((x1-x0+1)*(y1-y0+1)<=64)){wide.push(b);continue;}for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const k=x*1e6+y;if(M.has(k))M.get(k).push(b);else M.set(k,[b]);}}
  return pts=>{const S=new Set();for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],X=Math.max(a.x,b.x),x=Math.min(a.x,b.x),Y=Math.max(a.y,b.y),y=Math.min(a.y,b.y);
      for(let u=c(x);u<=c(X);u++)for(let v=c(y);v<=c(Y);v++){const l=M.get(u*1e6+v);if(l)for(const o of l)if(X>o.x+1&&x<o.x+o.w-1&&Y>o.y+1&&y<o.y+o.h-1)S.add(o);}}return S.size+(wide.length?shapesHit(pts,wide):0);};}
// Give every elbow connector in edges that would hit a shape a way around. Returns how many got one.
function routeAround(p=pg(),edges=p.edges,ms=2500){const n=routeCables(p,edges,ms),t=sideBySide(p,edges).length;if(edges===p.edges)placeLabels(p);return n+t;}

// The size of the label on a cable, as edgeMarkup draws it.
function cableLabel(e,p=pg()){const fs=e.style.fs||11,d=shownData(e,p),L=e.label?String(e.label).split('\n'):[],m=[d.proto,d.attack].filter(Boolean);if(!L.length&&!m.length)return null;return{w:Math.max(...L.map(t=>measure(t,fs,true)),...m.map(t=>t.length*(fs-1)*.6))+12,h:(L.length+m.length)*fs*1.25+6};}
// Where the text of a line stands now, or null when it has none.
function labelRect(e,p=pg()){const z=cableLabel(e,p);if(!z)return null;const q=labelSpot(e,p,edgeGeom(e,p));if(q.at)return Object.assign({},q.at);return{x:q.x-z.w/2,y:q.y-z.h/2,w:z.w,h:z.h};}
// Several cables between the same two shapes that would take the same way get lanes of their own, or they would look
// like one. Between shapes that are more or less in line the whole cable moves aside, otherwise the leg in the
// middle. Returns the cables.
function sideBySide(p,edges){const pairs=new Map(),want=new Set(edges),moved=[];let solid=null;
  for(const e of p.edges){if(e.route!=='ortho'||!e.s.id||!e.t.id||e.s.id===e.t.id||(e.pts.length&&e.auto==null)||!visible(e,p))continue;const k=pairOf(e);if(!pairs.has(k))pairs.set(k,[]);pairs.get(k).push(e);}
  for(const T of pairs.values()){if(T.length<2||!T.some(e=>want.has(e)))continue;const a=nodeById(T[0].s.id,p),b=nodeById(T[0].t.id,p);if(!a||!b||a.rot||b.rot)continue;
    const ways=new Map();for(const e of T){const{pts,auto}=e;e.pts=[];delete e.auto;const g=edgeGeom(e,p).pts;e.pts=pts;if(auto!=null)e.auto=auto;if(e.s.id!==a.id)g.reverse();const k=g.map(q=>Math.round(q.x)+' '+Math.round(q.y)).join();if(!ways.has(k))ways.set(k,{g,E:[]});ways.get(k).E.push(e);}
    for(const{g,E}of ways.values()){const n=E.length,q0=g[0],q1=g[g.length-1];if(n<2||n>12||g.length!==2&&g.length!==4)continue;
      const W=Math.abs(q1.x-q0.x),H=Math.abs(q1.y-q0.y),first=Math.abs(g[1].x-g[0].x)<1,line=g.length===2||(first?W<H/2:H<W/2),down=line?first:!first,x=down?'x':'y',y=down?'y':'x',S=E.map(e=>cableLabel(e,p));   // lanes are apart along x
      let step=Math.max(24,...S.map(z=>z?(down?z.w:z.h)+6:0)),mid=line?(q0[x]+q1[x])/2:g[1][x],ends;
      if(line){const s=Math.sign(q1[y]-q0[y])||1,from=q0[y]+18*s,to=q1[y]-18*s;if((to-from)*s<-14)continue;ends=[from,(to-from)*s<0?from:to];}
      else{const lo=Math.min(q0[x],q1[x])+18,hi=Math.max(q0[x],q1[x])-18;mid=Math.max(lo,Math.min(hi,mid));step=Math.min(step,(hi-lo)/(n-1));if(step<9)continue;mid=Math.max(lo+step*(n-1)/2,Math.min(hi-step*(n-1)/2,mid));ends=[q0[y],q1[y]];}
      const lanes=E.map((e,i)=>{const v=mid+(i-(n-1)/2)*step;return ends.map(w=>down?{x:v,y:w}:{x:w,y:v});});
      solid=solid||p.nodes.filter(n=>n.kind!=='container'&&visible(n,p)).flatMap(n=>[nodeBox(n),nameBox(n)].filter(Boolean).map(b=>({n,x:b.x-6,y:b.y-6,w:b.w+12,h:b.h+12})));const others=solid.filter(o=>o.n!==a&&o.n!==b&&o.n.type!=='text');if(lanes.some(l=>shapesHit([q0,...l,q1],others)))continue;
      E.forEach((e,i)=>{const l=lanes[i];if(e.s.id!==a.id)l.reverse();const m=line&&Math.abs(l[0][x]-q0[x])<1&&Math.abs(l[0][x]-q1[x])<1;e.pts=m?[{x:(l[0].x+l[1].x)/2,y:(l[0].y+l[1].y)/2}]:l;e.auto=routeMark(e,p);moved.push(e);});}}
  return moved;}
const pairOf=e=>e.s.id<e.t.id?e.s.id+' '+e.t.id:e.t.id+' '+e.s.id;
// Cables drawn, labelled or deleted by hand: before a change is recorded, those that share their way are put in lanes
// again. _cables: the cables of a page as they were (their two ends, what is written on them, how the ends lay to each
// other, and whether they were led around their own shape).
let _cables={doc:null,pages:new Map()};
function noteCables(p=pg()){if(_cables.doc!==doc)_cables={doc,pages:new Map()};const m=new Map();for(const e of p.edges)m.set(e.id,cableNote(e,p));_cables.pages.set(p.id,m);}
const cableNote=(e,p)=>[e.s.id&&e.t.id?pairOf(e):'',e.route+e.s.port+e.t.port+(e.label||'')+'\n'+(e.data?.proto||''),liesTo(e,p),ledAround(e,p)];
function tidyCables(p=pg()){const old=_cables.doc===doc&&_cables.pages.get(p.id);if(old)freeSides(p,old);routeDrawn(p);if(old){const now=new Set(),fresh=[],less=new Set();
    for(const e of p.edges){now.add(e.id);const o=old.get(e.id);if(!o||e.s.id&&e.t.id&&(o[0]!==pairOf(e)||o[1]!==e.route+e.s.port+e.t.port+(e.label||'')+'\n'+(e.data?.proto||''))){fresh.push(e);if(o&&o[0])less.add(o[0]);}}
    for(const[id,o]of old)if(!now.has(id)&&o[0])less.add(o[0]);
    if(less.size){const rest=p.edges.filter(e=>e.auto!=null&&e.s.id&&e.t.id&&less.has(pairOf(e)));for(const e of rest){e.pts=[];delete e.auto;}if(rest.length)routeAround(p,rest,400);}
    if(fresh.length&&fresh.length<500){const m=sideBySide(p,fresh);if(m.length)placeLabels(p,new Set(m));}}
  noteCables(p);}
// A label that would cover a shape, a name or another label moves along its cable. Places chosen by
// the user stay: labelAuto remembers what was set here.
// Pages that have just joined the document: the names of their VLANs are known only now, so labels are placed again.
function joined(...pages){try{syncVlans();}catch(_){}pages.forEach(p=>placeLabels(p));}
// only: just the labels of these cables; the others stay where they are.
function placeLabels(p,only){const S=boxIndex(p.nodes.filter(n=>n.type!=='text'&&visible(n,p)).flatMap(n=>n.kind==='container'?titleBoxes(n):[nodeBox(n),nameBox(n)].filter(Boolean)),120),put=new Map(),key=(x,y)=>Math.floor(x/200)+' '+Math.floor(y/200),near=q=>{const o=[];for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)o.push(...put.get(key(q.x+i*200,q.y+j*200))||[]);return o;},add=b=>{const k=key(b.x+b.w/2,b.y+b.h/2);if(!put.has(k))put.set(k,[]);put.get(k).push(b);};
  _ends.p=null;const L=[],lines=[];let order=0;for(const e of p.edges){if(!visible(e,p))continue;order++;const g=edgeGeom(e,p).pts;for(let i=1;i<g.length;i++)lines.push({x:Math.min(g[i-1].x,g[i].x),y:Math.min(g[i-1].y,g[i].y),w:Math.abs(g[i].x-g[i-1].x),h:Math.abs(g[i].y-g[i-1].y),a:g[i-1],b:g[i],order});const z=cableLabel(e,p),d=shownData(e,p);for(const[t,end]of[[d.sport,false],[d.tport,true]]){const q=nameSpot(t,e,p,g,end,e.style.sw||1.75);if(q)add({x:q.x-q.w/2,y:q.y-q.h/2,w:q.w,h:q.h});}if(!z)continue;const at=t=>{const q=pointAt(g,t);return{x:q.x-z.w/2,y:q.y-z.h/2,w:z.w,h:z.h};};if(e.labelPos!=null&&e.labelPos!==e.labelAuto||only&&!only.has(e))add(at(e.labelPos??.5));else L.push({e,at,order,len:polyLen(g)});}
  const cover=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));L.sort((a,b)=>a.len-b.len);if(L.length>4000)return;
  const cross=boxIndex(lines,160);   // cables drawn later would cross the label out
  for(const{e,at,order}of L){let best=.5,low=Infinity;for(const t of[.5,.42,.58,.34,.66,.26,.74,.18,.82,.9]){const b=at(t),c={x:b.x+b.w/2,y:b.y+b.h/2},A=b.w*b.h;let v=Math.abs(t-.5)*.4;for(const o of S(c,Math.max(b.w,b.h)/2))v+=cover(b,o)/A*8;for(const o of near(c))v+=cover(b,o)/A*9;if(v<low)for(const o of cross(c,Math.max(b.w,b.h)/2))if(o.order>order&&shapesHit([o.a,o.b],[b])){v+=.6;break;}if(v<low-1e-6){low=v;best=t;}if(low<.02)break;}
    if(best!==.5)e.labelPos=e.labelAuto=best;else if(e.labelAuto!=null){delete e.labelPos;delete e.labelAuto;}add(at(best));}}
function routeCables(p,edges,ms){const end=performance.now()+ms;
  let solid=p.nodes.filter(n=>n.kind!=='container'&&visible(n,p)).map(n=>({n,...nodeBox(n)}));
  // Something with several shapes on it (a floor plan) is a background.
  if(solid.length<4000)solid=solid.filter(b=>{let k=0;if(b.w*b.h>40000)for(const o of solid)if(o!==b&&inside(o,b)&&++k>1)return false;return true;});
  // A cable that runs through the name under an icon is worth a better way, too. Those
  // come last: on a large page the time goes to cables that run through a shape first.
  const under=new Map(solid.map(b=>[b.n.id,nameBox(b.n)])),names=[...under.values()].filter(Boolean).map(b=>({x:b.x+2,y:b.y+2,w:b.w-4,h:b.h-4})),hitS=hitCounter(solid),hitN=hitCounter(names),bad=pts=>hitS(pts)*10+hitN(pts),from_=(n,side)=>{const q=portPos(n,side),b=side==='s'&&under.get(n.id);return b?Object.assign(q,{y:b.y+b.h+2}):q;};
  const todo=[],calm=[];
  for(const e of edges){if(e.route!=='ortho'||!e.s.id||!e.t.id||e.s.id===e.t.id||(e.pts.length&&e.auto==null)||!visible(e,p))continue;const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!a||!b||a.rot||b.rot)continue;
    e.pts=[];delete e.auto;if(ownWay(e,p))continue;const pts=edgeGeom(e,p).pts,hit=bad(pts);if(hit)todo.push({e,a,b,hit,far:Math.hypot(a.x-b.x,a.y-b.y)});else calm.push(pts);}
  if(!todo.length)return 0;
  // The lines: through the middle of every shape (ports) and beside it, with a few lanes for parallel cables.
  const G=ROUTE.gap,fixed=[];for(const t of todo)for(const[n,q]of[[t.a,t.e.s.port],[t.b,t.e.t.port]])for(const s of q&&q!=='auto'?[q]:n.kind==='container'?['n','e','s','w']:[]){const k=from_(n,s);fixed.push({x:k.x+k.dx*G,y:k.y+k.dy*G});}   // a zone is not among the shapes below
  const axis=(o,s,lanes)=>{const must=new Set(fixed.map(k=>k[o])),more=[];for(const b of solid){const u=under.get(b.n.id),low=u&&o==='y'?u.y+u.h+2:b[o]+b[s];must.add(b[o]+b[s]/2);must.add(b[o]-G);must.add(low+G);for(const l of lanes)more.push(b[o]-l,low+l);if(u&&o==='x'&&u.w>b.w+2*G-4)more.push(u.x-6,u.x+u.w+6);}   // below a name, not through it
    const v=[...must].sort((x,y)=>x-y),out=[...v];for(const m of more){let lo=0,hi=v.length;while(lo<hi){const k=(lo+hi)>>1;if(v[k]<m)lo=k+1;else hi=k;}if(!(lo<v.length&&v[lo]-m<6)&&!(lo>0&&m-v[lo-1]<6))out.push(m);}
    out.sort((x,y)=>x-y);return out.filter((x,i)=>!i||x-out[i-1]>.01);};
  let X=axis('x','w',ROUTE.lanes),Y=axis('y','h',ROUTE.lanes);if(X.length*Y.length>ROUTE.cells){X=axis('x','w',[]);Y=axis('y','h',[]);}const W=X.length,H=Y.length;if(W*H>ROUTE.cells)return 0;
  const at=(V,v)=>{let lo=0,hi=V.length;while(lo<hi){const k=(lo+hi)>>1;if(V[k]<v-.005)lo=k+1;else hi=k;}return lo;};
  // wall[0]: steps to the right, wall[1]: steps down. 1 = through a shape, 2 = through its label. used: cables there.
  const wall=[new Uint8Array(W*H),new Uint8Array(W*H)],used=[new Uint8Array(W*H),new Uint8Array(W*H)];
  const mark=(b,near,bit)=>{const x1=b.x-near,x2=b.x+b.w+near,y1=b.y-near,y2=b.y+b.h+near,i0=Math.max(0,at(X,x1)-1),j0=Math.max(0,at(Y,y1)-1);
    for(let j=j0;j<H&&Y[j]<y2;j++)for(let i=i0;i<W&&X[i]<x2;i++){const c=j*W+i;if(Y[j]>y1&&i+1<W&&X[i+1]>x1)wall[0][c]|=bit;if(X[i]>x1&&j+1<H&&Y[j+1]>y1)wall[1][c]|=bit;}};
  for(const b of solid){mark(b,ROUTE.near,1);const u=under.get(b.n.id);if(u)mark({x:u.x,y:u.y,w:u.w,h:u.h+15},-2,2);}   // and a little air below the name
  const use=pts=>{for(let k=1;k<pts.length;k++){const a=pts[k-1],b=pts[k],v=Math.abs(a.x-b.x)<1,V=v?X:Y,L=v?Y:X,c=v?a.x:a.y,lo=v?Math.min(a.y,b.y):Math.min(a.x,b.x),hi=v?Math.max(a.y,b.y):Math.max(a.x,b.x);
      for(let i=at(V,c-4);i<V.length&&V[i]<=c+4;i++)for(let j=at(L,lo);j<L.length&&L[j]<hi-.5;j++){const q=v?j*W+i:i*W+j;if(used[+v][q]<9)used[+v][q]++;}}};
  calm.forEach(use);
  // sums[dir][bit]: how many blocked steps (1 = shape, 0 = label) come before this one on the same line.
  const sums=[0,1].map(d=>[2,1].map(bit=>{const o=new Uint16Array(W*H),w=wall[d],back=d?W:1;for(let c=0;c<o.length;c++)if(d?c>=W:c%W)o[c]=o[c-back]+(w[c-back]&bit?1:0);return o;}));
  // The lines one cable may use, in order.
  const pick=(V,a,b,reach)=>{if(V.length<=ROUTE.all)return[...V.keys()];const a1=Math.min(...a)-reach,a2=Math.max(...a)+reach,b1=Math.min(...b)-reach,b2=Math.max(...b)+reach,lo=Math.min(a2,b2),hi=Math.max(a1,b1);
    const mid=hi>lo?at(V,hi)-at(V,lo):0,every=Math.ceil(mid/ROUTE.between)||1,out=[];for(let i=at(V,Math.min(a1,b1));i<V.length&&V[i]<=Math.max(a2,b2);i++){const v=V[i];if((v>=a1&&v<=a2)||(v>=b1&&v<=b2)||i%every===0)out.push(i);}return out;};
  let cost=new Float32Array(0),from,seen;let run=0,done=0;
  const ends=(n,port)=>(port&&port!=='auto'?[port]:['n','e','s','w']).map(k=>{const q=from_(n,k);if(Math.abs(q.dx)+Math.abs(q.dy)!==1)return null;const x=q.x+q.dx*G,y=q.y+q.dy*G,i=at(X,x),j=at(Y,y);
      return i<W&&j<H&&Math.abs(X[i]-x)<.02&&Math.abs(Y[j]-y)<.02?{q,c:j*W+i,dir:q.dx?0:1}:null;}).filter(Boolean);
  // A* over the crossings of the lines. A state is a crossing and the direction of travel (0: across, 1: down). Ready
  // states are not looked at again, and the estimate counts the turns that are still needed for certain.
  let K=new Float64Array(4096),S=new Int32Array(4096),n=0;
  const push=(k,s)=>{if(n===K.length){const k2=new Float64Array(n*2),s2=new Int32Array(n*2);k2.set(K);s2.set(S);K=k2;S=s2;}let i=n++;while(i){const u=(i-1)>>1;if(K[u]<=k)break;K[i]=K[u];S[i]=S[u];i=u;}K[i]=k;S[i]=s;};
  const pop=()=>{const top=S[0],k=K[--n],l=S[n];let i=0;for(;;){let c=2*i+1;if(c>=n)break;if(c+1<n&&K[c+1]<K[c])c++;if(K[c]>=k)break;K[i]=K[c];S[i]=S[c];i=c;}K[i]=k;S[i]=l;return top;};
  const find=(A,B,reach)=>{const px=l=>l.map(k=>X[k.c%W]),py=l=>l.map(k=>Y[(k.c/W)|0]),I=pick(X,px(A),px(B),reach),J=pick(Y,py(A),py(B),reach),w=I.length,h=J.length;
    if(cost.length<w*h*2){cost=new Float32Array(w*h*2);from=new Int32Array(w*h*2);seen=new Int32Array(w*h*2);run=0;}run+=2;n=0;const own=k=>J.indexOf((k.c/W)|0)*w+I.indexOf(k.c%W);
    const goal=new Map(B.map(t=>[own(t),t])),x1=Math.min(...px(B)),x2=Math.max(...px(B)),y1=Math.min(...py(B)),y2=Math.max(...py(B)),U=Float64Array.from(I,i=>Math.max(0,x1-X[i],X[i]-x2)),V=Float64Array.from(J,j=>Math.max(0,y1-Y[j],Y[j]-y2));
    // seen: run = has a cost, run + 1 = ready
    const visit=(s,g,f)=>{if(seen[s]>run||seen[s]===run&&cost[s]<=g)return;seen[s]=run;cost[s]=g;from[s]=f;const c=s>>1,u=U[c%w],v=V[(c/w)|0];push(g+aim*(u+v+((s&1?u:v)>0?ROUTE.bend:0)),s);};
    for(const a of A)visit(own(a)*2+a.dir,0,-1);
    while(n){const s=pop();if(seen[s]>run)continue;seen[s]=run+1;const c=s>>1,d=s&1,g=cost[s],i=c%w,j=(c/w)|0;
      if(!U[i]&&!V[j]){const t=goal.get(c);if(t){if(t.dir===d){const path=[];for(let q=s;q>=0;q=from[q])path.push({x:X[I[(q>>1)%w]],y:Y[J[((q>>1)/w)|0]]});return{t,path:path.reverse()};}visit(c*2+t.dir,g+ROUTE.bend,s);}}
      const x=I[i],y=J[j],step=(to,dir,p,q,cells,len)=>{const B=sums[dir][1];if(B[q]!==B[p])return;const L=sums[dir][0],u=used[dir][p];
        visit(to*2+dir,g+len*(1+ROUTE.label*(L[q]-L[p])/cells+ROUTE.share*(u<3?u:3))+(dir===d?0:ROUTE.bend),s);};
      if(i+1<w)step(c+1,0,y*W+x,y*W+I[i+1],I[i+1]-x,X[I[i+1]]-X[x]);if(i)step(c-1,0,y*W+I[i-1],y*W+x,x-I[i-1],X[x]-X[I[i-1]]);if(j+1<h)step(c+w,1,y*W+x,J[j+1]*W+x,J[j+1]-y,Y[J[j+1]]-Y[y]);if(j)step(c-w,1,J[j-1]*W+x,y*W+x,y-J[j-1],Y[y]-Y[J[j-1]]);}
    return null;};
  todo.sort((a,b)=>(b.hit>9)-(a.hit>9)||a.far-b.far);
  // Leaning towards the goal (aim) is much faster, but then more cables share a line. So it depends on the time that is
  // left: every few cables the pace so far tells whether the others would still get their turn.
  const least=todo.length>600?1.3:1;let aim=least,lap=performance.now(),since=0;const pace=left=>{if(++since<8)return;const now=performance.now(),need=(now-lap)/since*left*1.15,have=end-now;lap=now;since=0;
      if(need>have)aim=Math.min(6,aim*Math.min(1.5,Math.max(1.12,Math.sqrt(need/Math.max(1,have)))));else if(need<have*.6)aim=Math.max(least,aim*.93);};
  let turn=0;for(const{e,a,b,hit}of todo){pace(todo.length-turn++);const plain=()=>{e.pts=[];delete e.auto;use(edgeGeom(e,p).pts);};if(performance.now()>end){plain();continue;}
    const A=ends(a,e.s.port),B=ends(b,e.t.port),r=A.length&&B.length&&(find(A,B,ROUTE.reach)||find(A,B,ROUTE.reach*4));if(!r){plain();continue;}
    const s=r.path[0],q=A.find(k=>Math.abs(X[k.c%W]-s.x)<.02&&Math.abs(Y[(k.c/W)|0]-s.y)<.02).q,all=simplify([q,...r.path,r.t.q]),R=v=>Math.round(v*100)/100;
    e.pts=(all.length>2?all.slice(1,-1):[{x:(all[0].x+all[1].x)/2,y:(all[0].y+all[1].y)/2}]).map(k=>({x:R(k.x),y:R(k.y)}));
    const pts=edgeGeom(e,p).pts;if(bad(pts)<hit){e.auto=routeMark(e,p);use(pts);done++;}else plain();}
  return done;}

// Before a change is recorded: connectors whose bends no longer fit get new ones.
function freshRoutes(p=pg()){const old=[];for(const e of p.edges){if(e.auto==null)continue;if(!e.pts.length)delete e.auto;else if(e.auto!==routeMark(e,p)){e.pts=[];if(e.route==='ortho')old.push(e);else delete e.auto;}}if(old.length)routeFew(p,old);}

/* ---------- lines drawn, moved and pulled by hand ---------- */
// A line the user has just drawn. commit() leads it around the shapes in its way, because only then its ports are certain.
const byHand=new Set();
function drawnLine(e){pg().edges.push(e);byHand.add(e.id);return e;}
function routeDrawn(p){if(!byHand.size)return;const L=p.edges.filter(e=>byHand.has(e.id));byHand.clear();if(L.length)routeFew(p,L);}
// A few lines on a large page: each one sees only the shapes around its own way. All shapes at once would be more than the
// search can hold.
function routeFew(p,L){if(L.length>20||p.nodes.length<=300)return routeAround(p,L,400);const end=performance.now()+400;
  for(const e of L){const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!a||!b)continue;const u=unionBox([nodeBox(a),nodeBox(b)]),r=ROUTE.reach*1.5,near={x:u.x-r,y:u.y-r,w:u.w+2*r,h:u.h+2*r};
    routeAround(Object.assign({},p,{nodes:p.nodes.filter(n=>n===a||n===b||overlap(nodeBox(n),near))}),[e],Math.max(50,end-performance.now()));}}

// Does a line run through this shape, and not just along its edge? For a shape at an angle that cannot be said for certain.
function runsThrough(pts,n){if(!n||n.kind==='container'||(n.rot||0)%90)return false;const b=nodeBox(n),m=Math.min(6,b.w/5,b.h/5),lo={x:b.x+m,y:b.y+m},hi={x:b.x+b.w-m,y:b.y+b.h-m};
  for(let i=1;i<pts.length;i++){const a=pts[i-1],c=pts[i];let t0=0,t1=1;for(const k of['x','y']){const d=c[k]-a[k];if(Math.abs(d)<1e-6){if(a[k]<=lo[k]||a[k]>=hi[k])t1=-1;}else{const u=(lo[k]-a[k])/d,v=(hi[k]-a[k])/d;t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v));}}if(t0<t1-1e-6)return true;}
  return false;}
// The sides of a circuit or logic symbol are its terminals: another side would be another circuit.
let _pins=null;function hasPins(n){if(n.kind!=='shape')return false;if(!_pins)_pins=new Set([...Object.keys(SHAPE_PORTS),...LIB.filter(i=>i.kind==='shape'&&['circuit','logic'].includes(i.cat)).map(i=>i.type)]);return _pins.has(n.type);}
// An end on one of the four plain sides: not on a port, an interface or a terminal.
const onSide=(n,port)=>!!PORTS[port]&&n.kind!=='container'&&!hasPins(n);
function liesTo(e,p){const[a,b]=[e.s.id,e.t.id].sort().map(id=>nodeById(id,p));return a&&b&&a!==b?[b.x-a.x,b.y-a.y,a.w,a.h,b.w,b.h].map(Math.round).join(' '):'';}
function ledAround(e,p){if(e.auto==null||!e.pts.length)return false;const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!a||!b||!onSide(a,e.s.port)&&!onSide(b,e.t.port))return false;
  const{pts}=e;e.pts=[];const g=edgeGeom(e,p).pts;e.pts=pts;return runsThrough(g,a)||runsThrough(g,b);}
// After shapes have moved, a line can leave on the far side and run back through its own shape. Then, and only then, it
// leaves from the nearest side that is free. Not touched: bends set by hand, and a line that was led around its own
// shape before the move already, because it was drawn from that side on purpose.
function freeSides(p,old){for(const e of p.edges){const o=old.get(e.id);if(!o||!o[2]||o[3]||o[0]!==pairOf(e)||!visible(e,p)||bendsOf(e,p).length||o[2]===liesTo(e,p))continue;
    const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!a||!b||a===b)continue;const was=[e.s.port,e.t.port],hit=()=>{const g=edgeGeom(e,p).pts;return[runsThrough(g,a),runsThrough(g,b)];},now=hit();if(!now[0]&&!now[1])continue;
    const ways=(n,port,ref)=>{if(!onSide(n,port))return[port];const c=center(ref),near=autoSide(n,c),far=s=>{const q=portPos(n,s);return s===near?-1:Math.hypot(q.x-c.x,q.y-c.y);};return[port,...['n','e','s','w'].filter(s=>s!==port).sort((x,y)=>far(x)-far(y))];};
    const S=ways(a,was[0],b),T=ways(b,was[1],a);let best=null,low=Infinity;
    // The end at the shape that is run through changes first; the other one only when that does not help.
    S.forEach((s,i)=>T.forEach((t,j)=>{const cost=(i?i+(now[0]?0:4):0)+(j?j+(now[1]?0:4):0);if(!cost||cost>=low)return;e.s.port=s;e.t.port=t;if(!hit().some(Boolean)){best=[s,t];low=cost;}}));
    [e.s.port,e.t.port]=best||was;if(best)byHand.add(e.id);}}

// Elbow lines are pulled piece by piece: the piece under the pointer moves at right angles to its direction and its
// neighbours get longer or shorter. o is what takePiece found when the pull began. i: the piece from corner i to corner i + 1,
// w: a point on the piece when i is not known.
const upright=(a,b)=>Math.abs(a.x-b.x)<.5||Math.abs(a.y-b.y)<.5;   // a shape at an angle sends its line off at an angle, too
function takePiece(e,i,w,p=pg()){const g=edgeGeom(e,p),P=g.pts.map(q=>({x:q.x,y:q.y})),n=P.length;
  if(!(i>=0&&i<n-1&&upright(P[i],P[i+1]))){i=-1;let d=Infinity;for(let k=0;k<n-1;k++){const f=upright(P[k],P[k+1])?segDist(w,P[k],P[k+1]):Infinity;if(f<d){d=f;i=k;}}if(i<0)return null;}
  const k=Math.abs(P[i].x-P[i+1].x)<.5?'x':'y',j=k==='x'?'y':'x',at=P[i][k],first=i===0||i===1&&!upright(P[0],P[1]),last=i===n-2||i===n-3&&!upright(P[n-2],P[n-1]);
  // A piece that ends at a shape keeps its end there and gets a corner a little way off.
  const room=Math.abs(P[i+1][j]-P[i][j])/(first&&last?3:2),off=E=>E.free?0:Math.min(E.stub||18,room),dir=Math.sign(P[i+1][j]-P[i][j]);
  // The piece beside one that ends at a shape stops in front of the shape.
  let lo=-Infinity,hi=Infinity;for(const[E,on]of[[g.A,i===1&&!first],[g.B,i===n-3&&!last]]){const d=E['d'+k];if(!on||E.free||Math.abs(d)<.9)continue;const c=E[k]+d*Math.min(6,(at-E[k])*d);if(d>0)lo=Math.max(lo,c);else hi=Math.min(hi,c);}
  const line=[];if(i>1||i===1&&g.A.free)line.push(P[i-1][k]);if(i<n-3||i===n-3&&g.B.free)line.push(P[i+2][k]);   // where it is in line with the piece after its neighbour
  return{P,i,k,j,at,first,last,a:i===0?off(g.A)*dir:0,b:i===n-2?off(g.B)*dir:0,lo,hi,line,pts:e.pts,auto:e.auto};}
// Put the piece at v (null: back where it was). The corners become the bends of the line; those that are no longer needed go.
function pullPiece(e,o,v,p=pg()){e.pts=clone(o.pts);if(o.auto!=null)e.auto=o.auto;if(v==null||Math.abs((v=clamp(v,o.lo,o.hi))-o.at)<.5)return;
  const{P,i,k,j}=o,to=(q,d=0)=>({[k]:v,[j]:q[j]+d}),stay=(q,d)=>({[k]:q[k],[j]:q[j]+d}),a=P[i],b=P[i+1];
  const way=simplify([...P.slice(0,i),...(o.first?[a,stay(a,o.a),to(a,o.a)]:[to(a)]),...(o.last?[to(b,-o.b),stay(b,-o.b),b]:[to(b)]),...P.slice(i+2)]),R=v=>Math.round(v*100)/100;
  delete e.auto;e.pts=[];const plain=edgeGeom(e,p).pts;if(sameWay(way,plain))return;
  e.pts=(way.length>2?way.slice(1,-1):[{x:(way[0].x+way[1].x)/2,y:(way[0].y+way[1].y)/2}]).map(q=>({x:R(q.x),y:R(q.y)}));}
// The corner right beside a shape belongs to it. When only that shape moves, the corner goes along, and the next one stays
// level with it, or the line would run back through its shape. Bends further away stay where the user put them.
// k: the end that moves. The result gives the bends pts for a move by dx, dy; null: nothing to do.
function nearCorner(e,k,p=pg()){if(e.route!=='ortho'||e.auto!=null||e.pts.length<2)return null;const g=edgeGeom(e,p),[E,O]=k==='s'?[g.A,g.B]:[g.B,g.A],turn=l=>k==='s'?l:l.reverse(),[a,b]=turn(clone(e.pts)),v=Math.abs(E.dx)<.01?'y':Math.abs(E.dy)<.01?'x':'',u=v==='y'?'x':'y';
  if(E.free||!v||Math.abs(a[u]-E[u])>.5||Math.abs(a[v]-b[v])>.5)return null;const far=(a[v]-E[v])*E['d'+v],od=O['d'+v];if(far<0||far>(E.stub||18)+2)return null;
  return(pts,dx,dy)=>{const d={x:dx,y:dy},L=turn(clone(pts));let to=L[0][v]+d[v];if(L.length===2&&!O.free&&Math.abs(od)>.9&&(to-O[v])*od<6)to=O[v]+od*Math.min(6,(L[1][v]-O[v])*od);
    L[0][u]+=d[u];L[0][v]=L[1][v]=to;return turn(L);};}
// The same when shapes get another size. Asked before the change (ids: the shapes; a rack takes its devices along); what it returns is
// called after every step of the change and puts the corners where they belong now.
function holdCorners(ids,p=pg()){const S=new Set(ids),L=[];for(const id of ids){const r=nodeById(id,p);if(isRack(r))for(const n of devicesIn(r,p))S.add(n.id);}
  for(const e of p.edges){if(e.route!=='ortho'||e.auto!=null||e.pts.length<2)continue;const F=[];for(const k of['s','t']){const f=e[k].id&&S.has(e[k].id)&&nearCorner(e,k,p);if(f)F.push([k,f,edgeGeom(e,p)[k==='s'?'A':'B']]);}if(F.length)L.push({e,F,pts:clone(e.pts)});}
  // An end that finds its side by itself keeps the one it had. Two rounds, because below a name the first corner counts as well.
  return()=>{for(const{e,F,pts}of L){const was=F.map(([k])=>e[k].port);for(const[k,,E]of F)if(E.side)e[k].port=E.side;
      for(let i=0;i<2;i++){const g=edgeGeom(e,p);e.pts=F.reduce((q,[k,f,E])=>{const N=k==='s'?g.A:g.B;return f(q,N.x-E.x,N.y-E.y);},pts);}F.forEach(([k],i)=>{e[k].port=was[i];});}};}
// Turn lines around: the ends change places and everything that belongs to an end goes with it (port, interface, the text at that end),
// so the drawing stays as it is except for the arrow tips. The text of the line stays where it stands.
function reverseLines(es,p=pg()){for(const e of es){const own=e.pts.length&&e.auto==null,fits=!own&&bendsOf(e,p).length,d=e.data||{},way=e.route==='ortho'?simplify(edgeGeom(e,p).pts).reverse():null;
    [e.s,e.t]=[e.t,e.s];e.pts.reverse();for(const[a,b]of[['sport','tport'],['sif','tif']]){const x=d[a],y=d[b];if(y==null)delete d[a];else d[a]=y;if(x==null)delete d[b];else d[b]=x;}
    for(const k of['labelPos','labelAuto'])if(e[k]!=null)e[k]=Math.round((1-e[k])*1e4)/1e4;
    // Seen from the other end an elbow line may choose other corners. Then those it had are written down, as if the router had found them
    // (they give way when a shape moves), or as the user's own when there were such.
    const other=way&&way.length>2&&!sameWay(way,simplify(edgeGeom(e,p).pts));if(other)e.pts=way.slice(1,-1).map(q=>({x:Math.round(q.x*100)/100,y:Math.round(q.y*100)/100}));if(fits||other&&!own&&e.s.id&&e.t.id)e.auto=routeMark(e,p);
    const known=_cables.doc===doc&&_cables.pages.get(p.id);if(known&&known.has(e.id))known.set(e.id,cableNote(e,p));}   // not a new line: tidyCables() leaves it where it is
  commit();requestRender();renderProps();}
const sameWay=(a,b)=>a.length===b.length&&a.every((q,i)=>Math.hypot(q.x-b[i].x,q.y-b[i].y)<.5);
// How far along a line the point nearest to q lies: 0 to 1.
function alongLine(pts,q){const L=polyLen(pts)||1;let acc=0,best=Infinity,at=.5;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],l=Math.hypot(b.x-a.x,b.y-a.y);if(!l)continue;const t=clamp(((q.x-a.x)*(b.x-a.x)+(q.y-a.y)*(b.y-a.y))/(l*l),0,1),d=Math.hypot(q.x-a.x-t*(b.x-a.x),q.y-a.y-t*(b.y-a.y));if(d<best-1e-9){best=d;at=(acc+t*l)/L;}acc+=l;}return at;}
