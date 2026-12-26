/*
 * yb_names.js — where a block's name goes on rack devices and port panels (see the description
 * just below)
 */
/* ============================== BLOCK NAMES: TOP BAND, LEFT STRIP OR BESIDE THE RACK ==============================
   Every rack device is drawn here so its name is never squeezed: a full-width band across the top when the
   device is tall enough (2U+, or 1U on a rack scaled to 1.5× or more), a left strip that grows to fit the name,
   or the full name beside the rack. Ports come from portLayout, which already leaves room for the band, so
   cables land where the ports are drawn. The name itself is written by rackName, because a name that lies under a patch
   cord is written once more on top of it (yc_cords.js). */
// Rack device face with its name placed by rackPlace (wp_ports.js): band, left strip or beside the
// rack. Devices drawn for a bare preview (_bare) keep the stock drawing.
const _rkL0=rackMarkup;rackMarkup=function(n){if(n.kind!=='rackdev'||n._bare)return _rkL0(n);
  const w=n.w,h=n.h,s=n.style||{},k=rackKK(n),band=rackBand(n),L=portLayout(n);const lbl=String(n.label||'').trim();
  const inner=_rkL0(Object.assign({},n,{h:h-band,label:'',_bare:true}));let m;
  if(band){const st=col(s.stroke,'stroke');m=`<rect width="${w}" height="${h}" rx="1.5" style="fill:${col(s.fill,'fill')};stroke:${st};stroke-width:1.2"/><g transform="translate(0 ${band})">${inner}</g><path d="M${r1(8*k)} ${band}H${r1(w-8*k)}" style="fill:none;stroke:${st};stroke-width:.8;opacity:.4"/>`;}
  else m=inner;
  if(L)m+=portsSVG(n,L);
  const N=rackName(n);if(!N)return m;m+=N.lead+N.text();
  if(N.t!==lbl&&!_pmExport)m+=`<title>${esc(lbl)}</title>`;return m;};
// The name of a rack device: { t: as written, box: where, in the coordinates of the device, lead: the dotted line to a name
// beside the rack, text(halo) }, or null.
function rackName(n){const w=n.w,h=n.h,s=n.style||{},k=rackKK(n),place=rackPlace(n),band=rackBand(n),L=portLayout(n),lbl=String(n.label||'').trim();if(!lbl)return null;
  const fit=(t,room,fs)=>{const max=Math.max(3,Math.floor(room/(fs*.6)));return t.length>max?t.slice(0,max-1)+'…':t;};let t=lbl,fs,x,y,lead='',ink=col(s.text,'text');
  if(place==='top'){fs=Math.min(rackTopFs(n),band-3.5);t=fit(lbl,w-20*k,fs);x=10*k;y=band/2+fs*.36;}
  else if(place==='beside'){fs=Math.min(rackFs(n),Math.max(9,h-6));x=w+20*k+10;y=h/2+fs*.36;ink='var(--d-text)';lead=`<path d="M${r1(w+2)} ${r1(h/2)}H${r1(x-3)}" style="fill:none;stroke:var(--d-muted);stroke-width:.8;stroke-dasharray:1.5 2"/>`;}
  else{fs=Math.min(rackFs(n),h-8);const room=L?L.cfg.lw-24*k:Infinity;if(room!==Infinity)t=fit(lbl,room,fs);x=20*k;y=h/2+fs*.36;}
  return{t,lead,box:{x,y:y-fs*.8,w:measure(t,fs,true),h:fs},text:halo=>textBlock([t],x,y,fs,ink,{anchor:'start',bold:true,halo})};}
/* names drawn beside a rack count towards the drawing's extent, so exports and fit-to-screen include them */
const _lbL0=labelBox;labelBox=function(n){const b=_lbL0(n);if(n.kind!=='rackdev'||rackPlace(n)!=='beside'||!String(n.label||'').trim())return b;const k=rackKK(n),fs=rackFs(n);
  return unionBox([b,{x:n.x+n.w+20*k+10,y:n.y,w:String(n.label).length*fs*.62+4,h:n.h}]);};
/* inspector: where the name goes, per device or panel, and for every device in a rack at once */
// Inspector: a Name section with the placement choice for the selected devices or panels; for a
// rack, one setting that applies to every device in it ("Mixed" when they differ).
const _rpL0=renderProps;renderProps=function(){_rpL0.apply(this,arguments);const body=$('#propBody');const ns=selNodes();if(!body||!ns.length||propTab.node!=='style')return;
  const racky=ns.every(n=>n.kind==='rackdev'),panels=ns.every(n=>n.kind==='shape'&&n.type==='portpanel');
  if(racky||panels){const opts=racky?LPOS_RACK:[['top','Top band'],['left','Left strip']];
    const html=`<div class="sec" id="lposSec"><h4>Name</h4><div class="fld"><span>Position</span>${sel_('n','style.lpos',ns,opts)}</div></div>`;
    body.querySelector('.sec')?.insertAdjacentHTML('afterend',html);}
  if(ns.length===1&&isRack(ns[0])){const r=ns[0],ds=devicesIn(r);const vals=new Set(ds.map(d=>d.style.lpos||'auto'));const cur=vals.size===1?[...vals][0]:'';
    $('#rackSec')?.insertAdjacentHTML('beforeend',`<div class="fld"><span>Device names</span><select id="rackLpos" aria-label="Where device names go">${cur?'':'<option value="" selected disabled>Mixed</option>'}${LPOS_RACK.map(([a,b])=>`<option value="${a}"${a===cur?' selected':''}>${b}</option>`).join('')}</select></div>`);
}};
// Listens on the panel, because a select that stays in place must not hold on to a rack that undo has replaced.
$('#propBody').addEventListener('change',e=>{if(e.target.id!=='rackLpos')return;const r=selNodes()[0];if(!isRack(r))return;const v=e.target.value;devicesIn(r).forEach(d=>{if(v==='auto')delete d.style.lpos;else d.style.lpos=v;});commit();requestRender();renderProps();toast(`Device names: ${LPOS_RACK.find(x=>x[0]===v)[1].toLowerCase()}`);});
