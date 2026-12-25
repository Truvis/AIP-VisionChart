/*
 * ja_layout.js: automatic layout that keeps zones together
 *
 * Used by the importers (jb_import.js) and by Arrange > Auto layout. It works in three steps:
 *
 *   1. compoundLayout() treats each zone as a box: the contents of the innermost zones are laid out
 *      first, then each zone takes part in its parent's layout as a single item of known size.
 *   2. Within one level, connected items are placed in layers (layerItems) and unconnected items of
 *      similar size in grids; the resulting blocks are packed next to each other. Arrange > Grid and
 *      Circle use the same first step with a simpler second one (LEVELS).
 *   3. Positions within a layer come from an exact least-squares fit (spreadRow), so parents sit
 *      centred over their children instead of everything being left-aligned.
 *
 * All steps are iterative and close to linear, so a few thousand shapes take well under a second.
 */
/* ============================== AUTO LAYOUT ============================== */
// Space between neighbours in a layer, between layers, and around a zone's contents.
const LAY={sib:36,rank:96,padX:30,padTop:46,padBottom:30,block:70};

// Positions for one row: as close as possible to the wanted centres while keeping the order and the
// minimum spacing. Substituting q[i] = p[i] - (sum of spacings before i) turns the spacing rule into
// "q never decreases", which pooling adjacent violators solves exactly in linear time.
function spreadRow(want,size,gap){
  const n=want.length,off=new Array(n).fill(0);
  for(let i=1;i<n;i++)off[i]=off[i-1]+size[i-1]/2+gap+size[i]/2;
  const blocks=[];
  for(let i=0;i<n;i++){
    let b={sum:want[i]-off[i],n:1};
    while(blocks.length&&blocks[blocks.length-1].sum/blocks[blocks.length-1].n>b.sum/b.n){const a=blocks.pop();b={sum:a.sum+b.sum,n:a.n+b.n};}
    blocks.push(b);}
  const out=[];for(const b of blocks)for(let k=0;k<b.n;k++)out.push(b.sum/b.n+off[out.length]);
  return out;}

// Layered placement of one connected set of items. items: [{id,w,h}], links: [[from,to]].
// Everything is computed for "top to bottom"; LR swaps the axes. Returns { pos: Map id -> {x,y} of
// the item's top-left corner, w, h }.
function layerItems(items,links,dir,rankGap=LAY.rank){
  const LR=dir==='LR'||dir==='RL';const along=o=>LR?o.w:o.h,across=o=>LR?o.h:o.w;
  const byId=new Map(items.map(o=>[o.id,o])),out=new Map(items.map(o=>[o.id,[]])),inn=new Map(items.map(o=>[o.id,[]]));
  // Break cycles: an edge back to an item still on the depth-first stack is turned around.
  const seenPair=new Set(),adj=new Map(items.map(o=>[o.id,[]]));
  for(const[a,b]of links){if(a===b||!byId.has(a)||!byId.has(b)||seenPair.has(a+'\n'+b))continue;seenPair.add(a+'\n'+b);adj.get(a).push(b);}
  const indeg=new Map(items.map(o=>[o.id,0]));for(const l of adj.values())for(const b of l)indeg.set(b,indeg.get(b)+1);
  const state=new Map();const roots=[...items].sort((a,b)=>(indeg.get(a.id)?1:0)-(indeg.get(b.id)?1:0));
  for(const r of roots){if(state.get(r.id))continue;const stack=[[r.id,0]];state.set(r.id,1);
    while(stack.length){const top=stack[stack.length-1],next=adj.get(top[0])[top[1]++];
      if(next===undefined){state.set(top[0],2);stack.pop();continue;}
      const s=state.get(next);if(s===1){out.get(next).push(top[0]);inn.get(top[0]).push(next);}else{out.get(top[0]).push(next);inn.get(next).push(top[0]);if(!s){state.set(next,1);stack.push([next,0]);}}}}
  // Rank = longest path from a source (Kahn's algorithm).
  const rank=new Map(),left=new Map(items.map(o=>[o.id,inn.get(o.id).length]));let queue=items.filter(o=>!left.get(o.id)).map(o=>o.id);queue.forEach(id=>rank.set(id,0));
  for(let i=0;i<queue.length;i++){const id=queue[i];for(const b of out.get(id)){rank.set(b,Math.max(rank.get(b)||0,rank.get(id)+1));left.set(b,left.get(b)-1);if(!left.get(b))queue.push(b);}}
  for(const o of items)if(!rank.has(o.id))rank.set(o.id,0);
  // Pull sources next to their first child, so a late joiner is not stranded on the first layer.
  for(const o of items)if(!inn.get(o.id).length&&out.get(o.id).length)rank.set(o.id,Math.max(0,Math.min(...out.get(o.id).map(b=>rank.get(b)))-1));
  const rows=[];for(const o of items)(rows[rank.get(o.id)]=rows[rank.get(o.id)]||[]).push(o);
  let layers=rows.filter(Boolean);
  // Order inside layers: barycentre sweeps down and up.
  const at=new Map();const index=()=>layers.forEach(L=>L.forEach((o,i)=>at.set(o.id,i)));index();
  const sweep=(L,nb)=>{const key=new Map(L.map((o,i)=>{const ns=nb.get(o.id);return[o.id,ns.length?ns.reduce((a,id)=>a+at.get(id)/Math.max(1,layers[layerOf_.get(id)].length-1||1),0)/ns.length:i/Math.max(1,L.length-1||1)];}));L.sort((a,b)=>key.get(a.id)-key.get(b.id));L.forEach((o,i)=>at.set(o.id,i));};
  const layerOf_=new Map();layers.forEach((L,i)=>L.forEach(o=>layerOf_.set(o.id,i)));
  for(let k=0;k<4;k++){for(let i=1;i<layers.length;i++)sweep(layers[i],inn);for(let i=layers.length-2;i>=0;i--)sweep(layers[i],out);}
  // A wide layer made only of leaves (24 desks on one switch) is folded into staggered rows, so
  // cables to the second row pass between the shapes of the first.
  const limit=Math.max(6,Math.ceil(Math.sqrt(items.length)*1.5));const folded=[];
  layers.forEach(L=>{if(L.length<=limit||!L.every(o=>!out.get(o.id).length)){folded.push({L,sub:0});return;}
    const nRows=Math.ceil(L.length/limit);for(let r=0;r<nRows;r++)folded.push({L:L.filter((_,i)=>i%nRows===r),sub:r});});
  // Coordinates across each layer: start packed, then let neighbours pull (down, up, down).
  const cx=new Map();folded.forEach(({L})=>{let x=0;L.forEach(o=>{cx.set(o.id,x+across(o)/2);x+=across(o)+LAY.sib;});const m=(x-LAY.sib)/2;L.forEach(o=>cx.set(o.id,cx.get(o.id)-m));});
  const pull=(F,nb)=>{const want=F.L.map(o=>{const ns=nb.get(o.id);return ns.length?ns.reduce((a,id)=>a+cx.get(id),0)/ns.length:cx.get(o.id);});
    const fit_=spreadRow(want,F.L.map(across),LAY.sib);const sh=F.sub%2?(across(F.L[0])+LAY.sib)/2:0;F.L.forEach((o,i)=>cx.set(o.id,fit_[i]+sh));};
  for(let k=0;k<3;k++){for(let i=1;i<folded.length;i++)pull(folded[i],inn);if(k<2)for(let i=folded.length-2;i>=0;i--)pull(folded[i],out);}
  const pos=new Map();let y=0;folded.forEach(({L,sub},i)=>{const th=Math.max(...L.map(along));L.forEach(o=>pos.set(o.id,{a:y+(th-along(o))/2,c:cx.get(o.id)-across(o)/2}));y+=th+(folded[i+1]&&folded[i+1].sub?LAY.sib+14:rankGap);});
  const minC=Math.min(...items.map(o=>pos.get(o.id).c)),maxC=Math.max(...items.map(o=>pos.get(o.id).c+across(o)));const depth=y-rankGap;
  const res=new Map();for(const o of items){const q=pos.get(o.id);const a=dir==='RL'||dir==='BT'?depth-q.a-along(o):q.a;res.set(o.id,LR?{x:a,y:q.c-minC}:{x:q.c-minC,y:a});}
  return LR?{pos:res,w:depth,h:maxC-minC}:{pos:res,w:maxC-minC,h:depth};}

// Grid of unconnected items: about 1.6 times as wide as it is tall. A handful in a diagram that runs
// sideways goes in one column (narrow), so links to one do not cross the others.
function gridBlock(list,narrow){
  const cw=Math.max(...list.map(o=>o.w))+LAY.sib,ch=Math.max(...list.map(o=>o.h))+LAY.sib;const cols=narrow?1:Math.max(1,Math.min(list.length,Math.round(Math.sqrt(list.length*1.6*ch/cw))||1));
  // Every second row is shifted by half a cell: a cable from above to the second row then passes
  // between two shapes of the first row instead of through one.
  const rows=Math.ceil(list.length/cols),shift=rows>1&&cols>1?cw/2:0;
  const pos=new Map();list.forEach((o,i)=>pos.set(o.id,{x:(i%cols)*cw+(cw-LAY.sib-o.w)/2+(Math.floor(i/cols)%2?shift:0),y:Math.floor(i/cols)*ch+(ch-LAY.sib-o.h)/2}));
  return{pos,w:Math.min(cols,list.length)*cw-LAY.sib+(shift&&list.length>=cols*2?shift:0),h:rows*ch-LAY.sib};}

// Arrange > Grid and Circle: one level each, without looking at the links.
const LEVELS={
  grid(items){const cols=Math.ceil(Math.sqrt(items.length)),W=[],H=[];items.forEach((o,i)=>{const c=i%cols,r=Math.floor(i/cols);W[c]=Math.max(W[c]||0,o.w);H[r]=Math.max(H[r]||0,o.h);});
    const at=L=>{let v=0;return L.map(x=>{const r=v;v+=x+LAY.sib+14;return r;});},X=at(W),Y=at(H);
    return{pos:new Map(items.map((o,i)=>{const c=i%cols,r=Math.floor(i/cols);return[o.id,{x:X[c]+(W[c]-o.w)/2,y:Y[r]+(H[r]-o.h)/2}];})),w:X[X.length-1]+W[W.length-1],h:Y[Y.length-1]+H[H.length-1]};},
  circle(items){const n=items.length;if(n<3)return LEVELS.grid(items);const d=Math.max(...items.map(o=>Math.hypot(o.w,o.h)))+LAY.sib,R=Math.max(160,d/2/Math.sin(Math.PI/n));
    const raw=items.map((o,i)=>{const a=-Math.PI/2+i*2*Math.PI/n;return{o,x:R*Math.cos(a)-o.w/2,y:R*Math.sin(a)-o.h/2};}),x0=Math.min(...raw.map(q=>q.x)),y0=Math.min(...raw.map(q=>q.y));
    return{pos:new Map(raw.map(q=>[q.o.id,{x:q.x-x0,y:q.y-y0}])),w:Math.max(...raw.map(q=>q.x+q.o.w))-x0,h:Math.max(...raw.map(q=>q.y+q.o.h))-y0};}};

// One level of the layout: split into connected components, lay each out in layers, put unconnected
// items in a grid, then pack the blocks into rows of roughly screen-shaped width.
// column: up to this many unconnected items go in one column when the diagram runs sideways.
function layoutLevel(items,links,dir,rankGap,column=4){
  if(!items.length)return{pos:new Map(),w:0,h:0};
  const parent=new Map(items.map(o=>[o.id,o.id]));const root=id=>{while(parent.get(id)!==id){parent.set(id,parent.get(parent.get(id)));id=parent.get(id);}return id;};
  for(const[a,b]of links)if(parent.has(a)&&parent.has(b))parent.set(root(a),root(b));
  const comps=new Map();for(const o of items){const r=root(o.id);if(!comps.has(r))comps.set(r,[]);comps.get(r).push(o);}
  const blocks=[],single=[];for(const c of comps.values()){if(c.length===1){single.push(c[0]);continue;}const ids=new Set(c.map(o=>o.id));blocks.push(layerItems(c,links.filter(l=>ids.has(l[0])),dir,rankGap));}
  // Unconnected items go into grids. The cells of one grid are as big as its biggest item, so items of very
  // different size (a zone of 60 hosts, zones of one) get grids of their own.
  const side=dir==='LR'||dir==='RL',bySize=[...single].sort((a,b)=>a.w*a.h-b.w*b.h),groups=[];
  for(const o of bySize){const g=groups[groups.length-1];if(g&&o.w*o.h<=3*g[0].w*g[0].h)g.push(o);else groups.push([o]);}
  const order=new Map(items.map((o,i)=>[o.id,i]));
  for(const g of groups){g.sort((a,b)=>order.get(a.id)-order.get(b.id));blocks.push(gridBlock(g,side&&groups.length===1&&g.length<=column&&links.length+blocks.length===0));}
  blocks.sort((a,b)=>b.w*b.h-a.w*a.h);
  if(blocks.length===1)return blocks[0];
  const area=blocks.reduce((a,b)=>a+(b.w+LAY.block)*(b.h+LAY.block),0),maxW=Math.max(Math.max(...blocks.map(b=>b.w)),Math.sqrt(area*1.7));
  const pos=new Map();let x=0,y=0,rowH=0,W=0;
  for(const b of blocks){if(x>0&&x+b.w>maxW){x=0;y+=rowH+LAY.block;rowH=0;}for(const[id,q]of b.pos)pos.set(id,{x:q.x+x,y:q.y+y});x+=b.w+LAY.block;W=Math.max(W,x-LAY.block);rowH=Math.max(rowH,b.h);}
  return{pos,w:W,h:y+rowH};}

// Two shapes that are a redundant pair: names that differ only in a trailing number or letter
// (core-sw-1 / core-sw-2, fw-a / fw-b) joined by a link without arrows. They are placed side by side
// instead of one above the other.
const pairStem=n=>String(n&&n.label||'').split('\n')[0].trim().toLowerCase().replace(/[-_ .]?(\d+|[a-d])$/,'');
const isPair=(e,a,b)=>a&&b&&a.kind!=='container'&&b.kind!=='container'&&(e.style.start||'none')==='none'&&(e.style.end||'none')==='none'&&pairStem(a).length>1&&pairStem(a)===pairStem(b)&&a.label!==b.label;

// Lay out nodes and zones together. nodes: shapes to place; zones: containers that may be resized
// around their members; parentOf: Map id -> id of the zone it belongs to (missing = top level).
// Mutates x / y (and w / h of zones), with the whole result starting at (x0, y0). level: how one level is
// arranged.
function compoundLayout(p,nodes,zones,parentOf,dir='LR',x0=40,y0=40,level=layoutLevel){
  const zoneIds=new Set(zones.map(z=>z.id)),kids=new Map([[null,[]]]);zones.forEach(z=>kids.set(z.id,[]));
  const par=id=>{const q=parentOf.get(id);return q&&zoneIds.has(q)&&q!==id?q:null;};
  for(const o of[...zones,...nodes])kids.get(par(o.id)).push(o);
  const known=new Set([...zones,...nodes].map(o=>o.id)),byId=new Map([...zones,...nodes].map(o=>[o.id,o]));
  // The chain from an item up to the top level, used to lift a link to the level where its ends part.
  const chain=id=>{const c=[id];let q=par(id);while(q&&c.length<60){c.push(q);q=par(q);}return c;};
  const linksAt=new Map([[null,[]]]);zones.forEach(z=>linksAt.set(z.id,[]));let labelW=0;
  for(const e of p.edges){if(!e.s.id||!e.t.id||!known.has(e.s.id)||!known.has(e.t.id)||e.s.id===e.t.id)continue;
    if(isPair(e,byId.get(e.s.id),byId.get(e.t.id)))continue;
    const A=chain(e.s.id),B=chain(e.t.id),inB=new Map(B.map((id,i)=>[id,i]));let i=0;while(i<A.length&&!inB.has(A[i]))i++;
    const j=i<A.length?inB.get(A[i]):B.length;if(i===0||j===0)continue;linksAt.get(i<A.length?A[i]:null).push([A[i-1],B[j-1]]);
    if(e.label)labelW=Math.max(labelW,Math.min(110,measure(String(e.label).split('\n')[0],11,true)));}
  let rankGap=LAY.rank+(dir==='LR'||dir==='RL'?Math.max(0,labelW-30):0);
  const box=new Map(nodes.map(n=>{const b=labelBox(n);return[n.id,{id:n.id,w:b.w,h:b.h,dx:n.x-b.x,dy:n.y-b.y}];}));
  const placed=new Map();let column=4;
  const solve=zid=>{for(const o of kids.get(zid))if(zoneIds.has(o.id)&&kids.get(o.id).length)solve(o.id);
    const items=kids.get(zid).map(o=>box.get(o.id)||{id:o.id,w:o.w,h:o.h,dx:0,dy:0});const r=items.length?level(items,linksAt.get(zid),dir,rankGap,column):layoutLevel(items);placed.set(zid,r);
    if(zid){const z=byId.get(zid);const title=measure(z.label||'',z.style.fs||13,true)+(z.style.tag?z.style.tag.length*6.6+40:0)+40;
      const w=Math.max(r.w+LAY.padX*2,title,120);box.set(zid,{id:zid,w,h:r.h+LAY.padTop+LAY.padBottom,dx:0,dy:0,inset:(w-r.w)/2});}};
  solve(null);
  // Several zones of a few items each would make one very tall strip: use small grids inside them instead.
  if((dir==='LR'||dir==='RL')&&placed.get(null).h>placed.get(null).w*1.2){column=1;solve(null);}
  // From top to bottom, a long chain gets very tall: closer rows then, still with room for a label and an arrow.
  if((dir==='TB'||dir==='BT')&&placed.get(null).h>placed.get(null).w*2){rankGap=60;solve(null);}
  const put=(zid,ox,oy)=>{const r=placed.get(zid);if(!r)return;for(const o of kids.get(zid)){const q=r.pos.get(o.id),b=box.get(o.id)||{dx:0,dy:0};o.x=Math.round(ox+q.x+b.dx);o.y=Math.round(oy+q.y+b.dy);
      if(zoneIds.has(o.id)&&placed.has(o.id)){o.w=Math.round(b.w);o.h=Math.round(b.h);put(o.id,o.x+b.inset,o.y+LAY.padTop);}}};
  put(null,x0,y0);
  // Waypoints were drawn for the old positions.
  for(const e of p.edges)if((e.s.id&&known.has(e.s.id))||(e.t.id&&known.has(e.t.id)))e.pts=[];}

// For formats that do not say which way they run (CSV, text): try left to right and top to bottom, and
// keep the one whose outline is closer to the shape of a screen.
function layoutToFit(p,nodes,zones,parentOf,x0=40,y0=40){const off=dir=>{compoundLayout(p,nodes,zones,parentOf,dir,x0,y0);const b=unionBox([...nodes,...zones].map(labelBox));return Math.abs(Math.log(b.w/Math.max(1,b.h)/1.6));};
  const lr=off('LR'),tb=off('TB');if(lr<tb)off('LR');}

// Which zone each shape or zone sits in: the smallest container (racks and swimlanes excluded)
// around its centre that is larger than itself.
function zoneParents(items,zones){const m=new Map();const boxes=zones.map(z=>({z,b:nodeBox(z)})).sort((a,b)=>a.b.w*a.b.h-b.b.w*b.b.h);
  for(const n of items){const c=center(n),area=n.w*n.h;const hit=boxes.find(({z,b})=>z!==n&&(n.kind!=='container'||b.w*b.h>area)&&c.x>=b.x&&c.x<=b.x+b.w&&c.y>=b.y&&c.y<=b.y+b.h);if(hit)m.set(n.id,hit.z.id);}return m;}

// Arrange > Auto layout: 'layered' (follows the connections), 'grid' or 'circle'. With a selection, only the
// selected shapes move. Without one, the whole page is laid out: zones move with, and are fitted to, their
// contents, and racks take their devices along. Swimlanes and columns mean something by where they are, and
// locked items must not move; a zone tree that contains any of these stays exactly as it is.
autoLayout=function(kind,dir='LR'){
  const p=pg(),free=n=>editable(n)&&!n.locked,lane=n=>n.kind==='container'&&['swimlane','column'].includes(n.type),rack=n=>n.kind==='container'&&n.type==='rack';
  const picked=selNodes().filter(n=>n.kind!=='container'&&free(n)),whole=picked.length<2;
  const byId=new Map(p.nodes.map(n=>[n.id,n])),home=zoneParents(p.nodes,p.nodes.filter(n=>n.kind==='container'));
  const root=n=>{for(let k=0;k<60&&home.has(n.id);k++)n=byId.get(home.get(n.id));return n;};
  const stay=new Set();if(whole)for(const n of p.nodes)if(!free(n)||lane(n))stay.add(root(n).id);
  const move=n=>free(n)&&!stay.has(root(n).id);
  const racks=whole?p.nodes.filter(n=>rack(n)&&move(n)):[],inRack=zoneParents(p.nodes.filter(n=>n.kind==='rackdev'),racks);
  const nodes=whole?p.nodes.filter(n=>n.kind!=='container'&&move(n)&&!inRack.has(n.id)).concat(racks):picked;
  if(nodes.length<2)return toast(stay.size&&whole?'Nothing to arrange: swimlanes, columns and zones with something locked in them stay as they are':'Need at least two shapes',4500);
  const zones=whole?p.nodes.filter(n=>n.kind==='container'&&!rack(n)&&move(n)):[],all=[...nodes,...zones];
  const from=new Map(racks.map(r=>[r.id,{x:r.x,y:r.y}])),before=unionBox(all.map(labelBox));
  compoundLayout(p,nodes,zones,zoneParents(all,zones),dir,before.x,before.y,LEVELS[kind]||layoutLevel);
  // Do not land on what stayed. Something that lay behind everything (a floor plan) is a background.
  if(whole){const now=unionBox(all.map(labelBox)),rest=p.nodes.filter(n=>!all.includes(n)&&!inRack.has(n.id)&&visible(n,p)).map(labelBox).filter(b=>!inside(before,b));
    if(rest.some(b=>overlap(b,now))){const u=unionBox(rest),dy=Math.round(u.y+u.h+LAY.block-now.y);for(const n of all)n.y+=dy;}}
  for(const n of p.nodes){const r=inRack.get(n.id);if(!r)continue;const now=byId.get(r),o=from.get(r);n.x+=now.x-o.x;n.y+=now.y-o.y;}
  routeAround(p,whole?p.edges:p.edges.filter(e=>picked.some(n=>n.id===e.s.id||n.id===e.t.id)));commit();requestRender();fit();toast('Layout applied');};
