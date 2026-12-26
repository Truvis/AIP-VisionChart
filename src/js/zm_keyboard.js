/*
 * Working without a mouse. The canvas is one Tab stop. While it has the focus, Tab and Shift+Tab go through zones,
 * shapes and connectors in reading order and say what is selected (#say, for screen readers). Everything that works
 * on a selection then works as usual: arrows move, Enter edits the label, Delete removes. Escape and then Tab leaves
 * the canvas, so nobody is caught in it. To connect: select a shape, press the connector key (C), Tab to the other
 * shape, Enter.
 * In the library each category is one Tab stop; the arrow keys, Home and End move between its shapes.
 */
let kbFrom=null,kbLeave=false;
const say=t=>{const e=$('#say');e.textContent='';clearTimeout(say.t);say.t=setTimeout(()=>{e.textContent=t;},50);};
const kbName=n=>String(n.label||'').split('\n')[0].trim()||kindName(n)||'shape';

// Zones and shapes from top to bottom and left to right, then the connectors.
function kbStops(p=pg()){const row=n=>Math.round(n.y/60);
  return[...p.nodes.filter(n=>visible(n,p)).sort((a,b)=>row(a)-row(b)||a.x-b.x),...p.edges.filter(e=>visible(e,p))];}

function kbDescribe(o,i,all){const p=pg(),place=`. ${i+1} of ${all}`,t=noteOf(o).replace(/\s+/g,' '),note=t?`, has a note: ${t.length>200?t.slice(0,200)+'…':t}`:'';
  if(!p.nodes.includes(o)){const end=x=>{const n=x.id&&nodeById(x.id);return n?kbName(n)+(portOf(n,x.port)?' port '+portName(n,x.port):''):'a loose end';};return`Connector from ${end(o.s)} to ${end(o.t)}${o.label?', '+o.label:''}${note}${place}`;}
  const links=p.edges.filter(e=>e.s.id===o.id||e.t.id===o.id).length,d=o.data||{};
  return[kbName(o),o.label?kindName(o):'',d.ip||d.cidr||'',d.vlan?'VLAN '+d.vlan:'',o.kind==='container'?'':links===1?'1 connection':links+' connections',d.expose==='public'?'public':publicInside(o)?'public inside':'',o.locked?'locked':''].filter(Boolean).join(', ')+note+place;}

svg.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!op){kbLeave=true;say('Selection cleared. Tab leaves the diagram.');return;}
  if(e.key!=='Tab'){if(!['Shift','Control','Alt','Meta'].includes(e.key))kbLeave=false;return;}
  if(e.altKey||e.ctrlKey||e.metaKey||ui.editing||presenting||op)return;
  if(kbLeave){kbLeave=false;return;}
  const L=kbStops(),at=sel.size===1?L.findIndex(o=>sel.has(o.id)):-1,to=e.shiftKey?(at<0?-1:at-1):at+1;
  if(to<0||to>=L.length)return;   // past the end: the browser goes on to the next control
  e.preventDefault();const o=L[to];selectOnly([o.id]);
  // Bring it into view when it is outside or under the tool bar.
  const mid=pg().nodes.includes(o)?null:pointAt(edgeGeom(o).pts,.5),b=mid?{x:mid.x,y:mid.y,w:0,h:0}:nodeBox(o),r=canvasRect(),a=toScreen(b.x,b.y),z=toScreen(b.x+b.w,b.y+b.h);
  if(a.x<r.left+10||a.y<r.top+Math.max(10,barEnd())||z.x>r.left+r.width-10||z.y>r.top+r.height-10)centerOn(b);
  say(kbDescribe(o,to,L.length));});
svg.addEventListener('focus',()=>{kbLeave=false;const n=pg().nodes.length;if(!sel.size&&document.documentElement.classList.contains('kbd'))say(n?`Diagram with ${n} shape${n===1?'':'s'}. Tab goes through them, Escape and then Tab leaves.`:'The diagram is empty.');});
// The outline of the focused canvas is for people who use Tab, not for every click.
window.addEventListener('keydown',e=>{if(e.key==='Tab')document.documentElement.classList.add('kbd');},true);
window.addEventListener('pointerdown',()=>document.documentElement.classList.remove('kbd'),true);

// After a choice made with the mouse in a list or a tick box the keyboard belongs to the canvas again, or the arrow keys meant for the shape
// would change the value. Who uses Tab stays in the field, and so does a list in which a key has just been pressed. (A slider keeps the
// arrow keys for the fine work. A colour field has no use for them, see keepsKey(), and in Safari its picker closes without the focus.)
let _byKey=false;window.addEventListener('keydown',()=>{_byKey=true;},true);window.addEventListener('pointerdown',()=>{_byKey=false;},true);
window.addEventListener('change',e=>{const t=e.target;if(_byKey||document.documentElement.classList.contains('kbd')||!t.matches||!t.matches('select,input[type=checkbox],input[type=radio]')||t.closest('.scrim'))return;
  setTimeout(()=>{if(document.activeElement===t)toCanvas();},0);},true);

// Connecting: the connector tool remembers the selected shape, Enter on another one draws the connector.
{const _set=setTool;setTool=function(t,...r){const one=selNodes();kbFrom=t==='connect'&&one.length===1&&document.activeElement===svg?one[0].id:null;const v=_set.call(this,t,...r);if(kbFrom)say(`Connect ${kbName(one[0])}: Tab to the other shape, then Enter.`);return v;};
const _enter=KCMD.editLabel.a;KCMD.editLabel.a=function(...x){const a=tool==='connect'&&kbFrom&&nodeById(kbFrom),b=selNodes()[0];if(!a)return _enter.apply(this,x);
  if(!b||b.id===a.id){say('Tab to the other shape first.');return;}
  const e=drawnLine(makeEdge({id:a.id,port:'auto'},{id:b.id,port:'auto'}));commit();requestRender();setTool('select');selectOnly([e.id]);say(`Connected ${kbName(a)} to ${kbName(b)}.`);};}

// One tile of each category can be reached with Tab: the first, then the one used last.
function roveTiles(){for(const c of $$('#libList .tiles'))c.querySelectorAll('.tile').forEach((t,i)=>{t.tabIndex=i?-1:0;});}
$('#libList').addEventListener('keydown',e=>{const t=e.target.closest('.tile');if(!t||e.altKey||e.ctrlKey||e.metaKey||!/^(Arrow(Left|Right|Up|Down)|Home|End)$/.test(e.key))return;
  e.preventDefault();e.stopPropagation();const L=[...t.parentElement.querySelectorAll('.tile')],i=L.indexOf(t),last=L.length-1,cols=L.filter(x=>x.offsetTop===L[0].offsetTop).length||1;
  const to=L[clamp({ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-cols<0?i:i-cols,ArrowDown:i+cols>last?last:i+cols,Home:0,End:last}[e.key],0,last)];
  L.forEach(x=>{x.tabIndex=x===to?0:-1;});to.focus();});
roveTiles();
