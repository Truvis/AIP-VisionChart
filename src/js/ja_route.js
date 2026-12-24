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
const ROUTE={gap:18,near:8,lanes:[28,38],bend:45,share:.6,label:1.5,cells:4e6,all:150,reach:280,between:30};

// Everything the bends depend on: where the ends are to each other, their size and ports, and the first bend.
function routeMark(e,p){const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!a||!b||!e.pts.length)return 0;let h=7;
  for(const v of[b.x-a.x,b.y-a.y,a.w,a.h,b.w,b.h,a.rot||0,b.rot||0,e.pts[0].x-a.x,e.pts[0].y-a.y])h=(h*31+Math.round(v*4))|0;for(const c of e.route+e.s.port+e.t.port)h=(h*31+c.charCodeAt(0))|0;return h||1;}
// The bends that count now.
function bendsOf(e,p=pg()){return e.auto!=null&&e.auto!==routeMark(e,p)?[]:e.pts;}

// Which shapes does this line run through? Its own two count as well: a cable must leave them, not cross them.
function shapesHit(pts,boxes){let n=0;for(const b of boxes){const x1=b.x+1,y1=b.y+1,x2=b.x+b.w-1,y2=b.y+b.h-1;
    for(let i=1;i<pts.length;i++){const a=pts[i-1],c=pts[i];if(Math.max(a.x,c.x)>x1&&Math.min(a.x,c.x)<x2&&Math.max(a.y,c.y)>y1&&Math.min(a.y,c.y)<y2){n++;break;}}}return n;}

// Give every elbow connector in edges that would hit a shape a way around. Returns how many got one.
function routeAround(p=pg(),edges=p.edges,ms=2500){const end=performance.now()+ms;
  let solid=p.nodes.filter(n=>n.kind!=='container'&&visible(n,p)).map(n=>({n,...nodeBox(n)}));
  // Something with several shapes on it (a floor plan) is a background.
  if(solid.length<4000)solid=solid.filter(b=>{let k=0;if(b.w*b.h>40000)for(const o of solid)if(o!==b&&inside(o,b)&&++k>1)return false;return true;});
  const todo=[],calm=[];
  for(const e of edges){if(e.route!=='ortho'||!e.s.id||!e.t.id||e.s.id===e.t.id||(e.pts.length&&e.auto==null)||!visible(e,p))continue;const a=nodeById(e.s.id,p),b=nodeById(e.t.id,p);if(!a||!b||a.rot||b.rot)continue;
    e.pts=[];delete e.auto;const pts=edgeGeom(e,p).pts,hit=shapesHit(pts,solid);if(hit)todo.push({e,a,b,hit,far:Math.hypot(a.x-b.x,a.y-b.y)});else calm.push(pts);}
  if(!todo.length)return 0;
  // The lines: through the middle of every shape (ports) and beside it, with a few lanes for parallel cables.
  const G=ROUTE.gap,fixed=[];for(const t of todo)for(const[n,q]of[[t.a,t.e.s.port],[t.b,t.e.t.port]])if(q&&q!=='auto'){const k=portPos(n,q);fixed.push({x:k.x+k.dx*G,y:k.y+k.dy*G});}
  const axis=(o,s,lanes)=>{const must=new Set(fixed.map(k=>k[o])),more=[];for(const b of solid){must.add(b[o]+b[s]/2);must.add(b[o]-G);must.add(b[o]+b[s]+G);for(const l of lanes)more.push(b[o]-l,b[o]+b[s]+l);}
    const v=[...must].sort((x,y)=>x-y),out=[...v];for(const m of more){let lo=0,hi=v.length;while(lo<hi){const k=(lo+hi)>>1;if(v[k]<m)lo=k+1;else hi=k;}if(!(lo<v.length&&v[lo]-m<6)&&!(lo>0&&m-v[lo-1]<6))out.push(m);}
    out.sort((x,y)=>x-y);return out.filter((x,i)=>!i||x-out[i-1]>.01);};
  let X=axis('x','w',ROUTE.lanes),Y=axis('y','h',ROUTE.lanes);if(X.length*Y.length>ROUTE.cells){X=axis('x','w',[]);Y=axis('y','h',[]);}const W=X.length,H=Y.length;if(W*H>ROUTE.cells)return 0;
  const at=(V,v)=>{let lo=0,hi=V.length;while(lo<hi){const k=(lo+hi)>>1;if(V[k]<v-.005)lo=k+1;else hi=k;}return lo;};
  // wall[0]: steps to the right, wall[1]: steps down. 1 = through a shape, 2 = through its label. used: cables there.
  const wall=[new Uint8Array(W*H),new Uint8Array(W*H)],used=[new Uint8Array(W*H),new Uint8Array(W*H)];
  const mark=(b,near,bit)=>{const x1=b.x-near,x2=b.x+b.w+near,y1=b.y-near,y2=b.y+b.h+near,i0=Math.max(0,at(X,x1)-1),j0=Math.max(0,at(Y,y1)-1);
    for(let j=j0;j<H&&Y[j]<y2;j++)for(let i=i0;i<W&&X[i]<x2;i++){const c=j*W+i;if(Y[j]>y1&&i+1<W&&X[i+1]>x1)wall[0][c]|=bit;if(X[i]>x1&&j+1<H&&Y[j+1]>y1)wall[1][c]|=bit;}};
  for(const b of solid){mark(b,ROUTE.near,1);mark(labelBox(b.n),-2,2);}
  const use=pts=>{for(let k=1;k<pts.length;k++){const a=pts[k-1],b=pts[k],v=Math.abs(a.x-b.x)<1,V=v?X:Y,L=v?Y:X,c=v?a.x:a.y,lo=v?Math.min(a.y,b.y):Math.min(a.x,b.x),hi=v?Math.max(a.y,b.y):Math.max(a.x,b.x);
      for(let i=at(V,c-4);i<V.length&&V[i]<=c+4;i++)for(let j=at(L,lo);j<L.length&&L[j]<hi-.5;j++){const q=v?j*W+i:i*W+j;if(used[+v][q]<9)used[+v][q]++;}}};
  calm.forEach(use);
  // sums[dir][bit]: how many blocked steps (1 = shape, 0 = label) come before this one on the same line.
  const sums=[0,1].map(d=>[2,1].map(bit=>{const o=new Uint16Array(W*H),w=wall[d],back=d?W:1;for(let c=0;c<o.length;c++)if(d?c>=W:c%W)o[c]=o[c-back]+(w[c-back]&bit?1:0);return o;}));
  // The lines one cable may use, in order.
  const pick=(V,a,b,reach)=>{if(V.length<=ROUTE.all)return[...V.keys()];const a1=Math.min(...a)-reach,a2=Math.max(...a)+reach,b1=Math.min(...b)-reach,b2=Math.max(...b)+reach,lo=Math.min(a2,b2),hi=Math.max(a1,b1);
    const mid=hi>lo?at(V,hi)-at(V,lo):0,every=Math.ceil(mid/ROUTE.between)||1,out=[];for(let i=at(V,Math.min(a1,b1));i<V.length&&V[i]<=Math.max(a2,b2);i++){const v=V[i];if((v>=a1&&v<=a2)||(v>=b1&&v<=b2)||i%every===0)out.push(i);}return out;};
  let cost=new Float32Array(0),from,seen;let run=0,done=0;
  const ends=(n,port)=>(port&&port!=='auto'?[port]:['n','e','s','w']).map(k=>{const q=portPos(n,k);if(Math.abs(q.dx)+Math.abs(q.dy)!==1)return null;const x=q.x+q.dx*G,y=q.y+q.dy*G,i=at(X,x),j=at(Y,y);
      return i<W&&j<H&&Math.abs(X[i]-x)<.02&&Math.abs(Y[j]-y)<.02?{q,c:j*W+i,dir:q.dx?0:1}:null;}).filter(Boolean);
  const find=(A,B,b,reach)=>{const px=l=>l.map(k=>X[k.c%W]),py=l=>l.map(k=>Y[(k.c/W)|0]),I=pick(X,px(A),px(B),reach),J=pick(Y,py(A),py(B),reach),w=I.length,h=J.length;
    if(cost.length<w*h*2){cost=new Float32Array(w*h*2);from=new Int32Array(w*h*2);seen=new Int32Array(w*h*2);run=0;}run++;const own=k=>J.indexOf((k.c/W)|0)*w+I.indexOf(k.c%W);
    const goal=new Map(B.map(t=>[own(t),t])),x1=b.x-G,x2=b.x+b.w+G,y1=b.y-G,y2=b.y+b.h+G,rest=c=>{const x=X[I[c%w]],y=Y[J[(c/w)|0]];return Math.max(0,x1-x,x-x2)+Math.max(0,y1-y,y-y2);};
    const K=[],S=[];const push=(k,s)=>{let i=K.length;K.push(k);S.push(s);while(i){const u=(i-1)>>1;if(K[u]<=k)break;K[i]=K[u];S[i]=S[u];i=u;}K[i]=k;S[i]=s;};
    const pop=()=>{const s=S[0],k=K.pop(),l=S.pop(),n=K.length;if(n){let i=0;for(;;){let c=2*i+1;if(c>=n)break;if(c+1<n&&K[c+1]<K[c])c++;if(K[c]>=k)break;K[i]=K[c];S[i]=S[c];i=c;}K[i]=k;S[i]=l;}return s;};
    const visit=(s,g,f)=>{if(seen[s]===run&&cost[s]<=g)return;seen[s]=run;cost[s]=g;from[s]=f;push(g+aim*rest(s>>1),s);};
    for(const a of A)visit(own(a)*2+a.dir,0,-1);
    while(K.length){const s=pop(),c=s>>1,d=s&1,g=cost[s];const t=goal.get(c);
      if(t){if(t.dir===d){const path=[];for(let q=s;q>=0;q=from[q])path.push({x:X[I[(q>>1)%w]],y:Y[J[((q>>1)/w)|0]]});return{t,path:path.reverse()};}visit(c*2+t.dir,g+ROUTE.bend,s);}
      const i=c%w,j=(c/w)|0,x=I[i],y=J[j],step=(to,dir,p,q,cells)=>{if(sums[dir][1][q]!==sums[dir][1][p])return;const label=(sums[dir][0][q]-sums[dir][0][p])/cells,len=dir?Y[(q/W)|0]-Y[(p/W)|0]:X[q%W]-X[p%W];
        visit(to*2+dir,g+len*(1+ROUTE.label*label+ROUTE.share*Math.min(3,used[dir][p]))+(dir===d?0:ROUTE.bend),s);};
      if(i+1<w)step(c+1,0,y*W+x,y*W+I[i+1],I[i+1]-x);if(i)step(c-1,0,y*W+I[i-1],y*W+x,x-I[i-1]);if(j+1<h)step(c+w,1,y*W+x,J[j+1]*W+x,J[j+1]-y);if(j)step(c-w,1,J[j-1]*W+x,y*W+x,y-J[j-1]);}
    return null;};
  todo.sort((a,b)=>a.far-b.far);const aim=todo.length>600?1.3:1;   // leaning towards the goal is faster, with more bends
  for(const{e,a,b,hit}of todo){const plain=()=>{e.pts=[];delete e.auto;use(edgeGeom(e,p).pts);};if(performance.now()>end){plain();continue;}
    const A=ends(a,e.s.port),B=ends(b,e.t.port),box=nodeBox(b),r=A.length&&B.length&&(find(A,B,box,ROUTE.reach)||find(A,B,box,ROUTE.reach*4));if(!r){plain();continue;}
    const s=r.path[0],q=A.find(k=>Math.abs(X[k.c%W]-s.x)<.02&&Math.abs(Y[(k.c/W)|0]-s.y)<.02).q,all=simplify([q,...r.path,r.t.q]),R=v=>Math.round(v*100)/100;
    e.pts=(all.length>2?all.slice(1,-1):[{x:(all[0].x+all[1].x)/2,y:(all[0].y+all[1].y)/2}]).map(k=>({x:R(k.x),y:R(k.y)}));
    const pts=edgeGeom(e,p).pts;if(shapesHit(pts,solid)<hit){e.auto=routeMark(e,p);use(pts);done++;}else plain();}
  return done;}

// Before a change is recorded: connectors whose bends no longer fit get new ones.
function freshRoutes(p=pg()){const old=[];for(const e of p.edges){if(e.auto==null)continue;if(!e.pts.length)delete e.auto;else if(e.auto!==routeMark(e,p)){e.pts=[];if(e.route==='ortho')old.push(e);else delete e.auto;}}if(old.length)routeAround(p,old,400);}
