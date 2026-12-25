/*
 * Cables around shapes. After an import or Auto layout, routeAround() looks for elbow connectors that would run
 * through a shape and gives them bends that lead around it. The bends are ordinary waypoints plus a mark
 * (edge.auto): a fingerprint of where both ends were. When an end moves, the fingerprint no longer fits, the
 * bends are ignored (bendsOf) and commit() finds new ones. Bends drawn by hand have no mark and are never
 * changed.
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
// again. _cables: the cables of a page as they were (their two ends and what is written on them).
let _cables={doc:null,pages:new Map()};
function noteCables(p=pg()){if(_cables.doc!==doc)_cables={doc,pages:new Map()};const m=new Map();for(const e of p.edges)m.set(e.id,[e.s.id&&e.t.id?pairOf(e):'',e.route+e.s.port+e.t.port+(e.label||'')+'\n'+(e.data?.proto||'')]);_cables.pages.set(p.id,m);}
function tidyCables(p=pg()){const old=_cables.doc===doc&&_cables.pages.get(p.id);if(old){const now=new Set(),fresh=[],less=new Set();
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
    e.pts=[];delete e.auto;const pts=edgeGeom(e,p).pts,hit=bad(pts);if(hit)todo.push({e,a,b,hit,far:Math.hypot(a.x-b.x,a.y-b.y)});else calm.push(pts);}
  if(!todo.length)return 0;
  // The lines: through the middle of every shape (ports) and beside it, with a few lanes for parallel cables.
  const G=ROUTE.gap,fixed=[];for(const t of todo)for(const[n,q]of[[t.a,t.e.s.port],[t.b,t.e.t.port]])if(q&&q!=='auto'){const k=from_(n,q);fixed.push({x:k.x+k.dx*G,y:k.y+k.dy*G});}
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
function freshRoutes(p=pg()){const old=[];for(const e of p.edges){if(e.auto==null)continue;if(!e.pts.length)delete e.auto;else if(e.auto!==routeMark(e,p)){e.pts=[];if(e.route==='ortho')old.push(e);else delete e.auto;}}if(old.length)routeAround(p,old,400);}
