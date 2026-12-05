/*
 * o_shapes.js — custom shape renderers (circuit, logic, UML, ERD, BPMN, ladder logic, 3D solids),
 * data charts, per-pin connection points, and more templates
 *
 * The shape types registered in c2_lib.js (CUSTOM_SHAPES) are drawn here. Every renderer returns
 * the same { body, extra, tb } as shapeMarkup in d_core.js: body is filled and stroked with the
 * shape's style, extra is drawn on top with stroke only, and tb is the box the label wraps into
 * (null for no label). So selection, export, labels and connectors treat custom shapes like any
 * other.
 */
/* ============================== CIRCUIT / UML / ERD / BPMN SHAPES + DATA CHARTS ============================== */
// Default styles for charts (card, legend and value labels on) and any other new kind.
const _ds0=defaultStyle;defaultStyle=function(kind){const d=_ds0(kind);if(d)return d;if(kind==='chart')return{fs:12,text:'auto',opacity:1,card:true,legend:true,values:true};return{fs:12,text:'auto',opacity:1};};
const R1=v=>Math.round(v*10)/10;
// Electronic and logic symbols: passives (resistor in US and IEC style, potentiometer, capacitor,
// inductor, crystal, fuse), sources and meters, diodes, LEDs and Zeners, BJTs and MOSFETs, switches,
// lamps, motors, speakers, antennas, transformers, ICs and pin headers (pins derived from the
// height), logic gates, D flip-flop, multiplexer and op-amp. Returns null for types it does not
// know so the next renderer can try.
function circuitShape(t,w,h,st){
  const C=st.stroke==='none'?'none':col(st.stroke,'stroke');const m=h/2,cx=w/2;const P=d=>`<path d="${d}"/>`;const F=d=>`<path d="${d}" style="fill:${C};stroke:none"/>`;
  const hit=`<rect width="${w}" height="${h}" style="fill:transparent;stroke:none"/>`;const lead=(a,b)=>`M0 ${m}H${R1(a)}M${R1(b)} ${m}H${w}`;
  const TX=(s,x,y,fs=12,anchor='middle',bold=true)=>`<text x="${R1(x)}" y="${R1(y)}" text-anchor="${anchor}" style="font:${bold?600:500} ${fs}px var(--f-ui);fill:${C};stroke:none">${s}</text>`;
  const zig=(x0,x1,amp,n=6)=>{let d=`M${R1(x0)} ${m}`;const dx=(x1-x0)/n;for(let i=0;i<n;i++)d+=`L${R1(x0+dx*(i+.5))} ${R1(m+(i%2?amp:-amp))}`;return d+`L${R1(x1)} ${m}`;};
  const humps=(x0,x1,n=4,y=m,up=true)=>{const r=(x1-x0)/(2*n);let d=`M${R1(x0)} ${R1(y)}`;for(let i=0;i<n;i++)d+=`a${R1(r)} ${R1(r)} 0 0 ${up?1:0} ${R1(2*r)} 0`;return d;};
  const tri=(x0,x1,y0,y1)=>`M${R1(x0)} ${R1(y0)}L${R1(x1)} ${m}L${R1(x0)} ${R1(y1)}Z`;
  const ring=(r=Math.min(w,h)*.38)=>`<circle cx="${cx}" cy="${m}" r="${R1(r)}"/>`;
  const meter=L=>{const r=Math.min(w,h)*.38;return{body:hit,extra:P(lead(cx-r,cx+r))+ring(r)+TX(L,cx,m+5,Math.round(r*.9)),tb:null};};
  const gateIn=(n=2)=>n===1?`M0 ${m}H${R1(w*.25)}`:`M0 ${R1(h*.3)}H${R1(w*.27)}M0 ${R1(h*.7)}H${R1(w*.27)}`;
  const bub=(x)=>`<circle cx="${R1(x+3.5)}" cy="${m}" r="3.5"/>`;
  const andBody=()=>{const x=w*.25,r=h*.4,xe=Math.min(w*.5,w*.85-r);return{d:`M${R1(x)} ${R1(h*.1)}H${R1(xe)}A${R1(r)} ${R1(r)} 0 0 1 ${R1(xe)} ${R1(h*.9)}H${R1(x)}Z`,out:xe+r};};
  const orBody=()=>({d:`M${R1(w*.2)} ${R1(h*.1)}Q${R1(w*.5)} ${R1(h*.1)} ${R1(w*.78)} ${m}Q${R1(w*.5)} ${R1(h*.9)} ${R1(w*.2)} ${R1(h*.9)}Q${R1(w*.36)} ${m} ${R1(w*.2)} ${R1(h*.1)}Z`,out:w*.78});
  switch(t){
    case'resistor':return{body:hit,extra:P(lead(w*.2,w*.8)+zig(w*.2,w*.8,h*.38)),tb:null};
    case'resistor_iec':return{body:hit,extra:P(lead(w*.22,w*.78))+`<rect x="${R1(w*.22)}" y="${R1(m-h*.3)}" width="${R1(w*.56)}" height="${R1(h*.6)}"/>`,tb:null};
    case'pot':return{body:hit,extra:P(lead(w*.2,w*.8)+zig(w*.2,w*.8,h*.24))+P(`M${R1(w*.32)} ${R1(h*.92)}L${R1(w*.66)} ${R1(h*.1)}`)+F(`M${R1(w*.7)} ${R1(h*.02)}l-1.5 7.5-6-3.2z`),tb:null};
    case'capacitor':return{body:hit,extra:P(lead(w*.44,w*.56)+`M${R1(w*.44)} ${R1(h*.08)}V${R1(h*.92)}M${R1(w*.56)} ${R1(h*.08)}V${R1(h*.92)}`),tb:null};
    case'cap_pol':return{body:hit,extra:P(`M0 ${m}H${R1(w*.44)}M${R1(w*.53)} ${m}H${w}M${R1(w*.44)} ${R1(h*.08)}V${R1(h*.92)}M${R1(w*.6)} ${R1(h*.08)}Q${R1(w*.5)} ${m} ${R1(w*.6)} ${R1(h*.92)}`)+P(`M${R1(w*.28)} ${R1(h*.18)}h8M${R1(w*.28+4)} ${R1(h*.18-4)}v8`),tb:null};
    case'inductor':return{body:hit,extra:P(lead(w*.2,w*.8)+humps(w*.2,w*.8)),tb:null};
    case'diode':return{body:hit,extra:P(lead(w*.36,w*.64))+F(tri(w*.36,w*.64,h*.12,h*.88))+P(`M${R1(w*.64)} ${R1(h*.12)}V${R1(h*.88)}`),tb:null};
    case'zener':return{body:hit,extra:P(lead(w*.36,w*.64))+F(tri(w*.36,w*.64,h*.12,h*.88))+P(`M${R1(w*.58)} ${R1(h*.02)}L${R1(w*.64)} ${R1(h*.12)}V${R1(h*.88)}L${R1(w*.7)} ${R1(h*.98)}`),tb:null};
    case'led':{const y0=m-h*.3,y1=m+h*.3;return{body:hit,extra:P(lead(w*.36,w*.64))+F(tri(w*.36,w*.64,y0,y1))+P(`M${R1(w*.64)} ${R1(y0)}V${R1(y1)}`)+P(`M${R1(w*.5)} ${R1(y0-1)}l${R1(w*.12)} -${R1(h*.17)}M${R1(w*.64)} ${R1(y0+3)}l${R1(w*.12)} -${R1(h*.17)}`)+F(`M${R1(w*.62+3)} ${R1(y0-h*.18-2)}l-6 1.5 3 4z`)+F(`M${R1(w*.76+3)} ${R1(y0-h*.18+2)}l-6 1.5 3 4z`),tb:null};}
    case'battery':return{body:hit,extra:P(`M0 ${m}H${R1(w*.38)}M${R1(w*.62)} ${m}H${w}M${R1(w*.38)} ${R1(h*.08)}V${R1(h*.92)}M${R1(w*.46)} ${R1(h*.3)}V${R1(h*.7)}M${R1(w*.54)} ${R1(h*.08)}V${R1(h*.92)}M${R1(w*.62)} ${R1(h*.3)}V${R1(h*.7)}`)+P(`M${R1(w*.2)} ${R1(h*.16)}h8M${R1(w*.2+4)} ${R1(h*.16-4)}v8`),tb:null};
    case'dcsource':{const r=Math.min(w,h)*.38;return{body:hit,extra:P(lead(cx-r,cx+r))+ring(r)+P(`M${R1(cx-r*.62)} ${m}h${R1(r*.44)}M${R1(cx-r*.4)} ${R1(m-r*.22)}v${R1(r*.44)}M${R1(cx+r*.2)} ${m}h${R1(r*.44)}`),tb:null};}
    case'acsource':{const r=Math.min(w,h)*.38;return{body:hit,extra:P(lead(cx-r,cx+r))+ring(r)+P(`M${R1(cx-r*.6)} ${m}q${R1(r*.3)} -${R1(r*.6)} ${R1(r*.6)} 0t${R1(r*.6)} 0`),tb:null};}
    case'ground':return{body:hit,extra:P(`M${cx} 0V${R1(h*.5)}M${R1(w*.12)} ${R1(h*.5)}H${R1(w*.88)}M${R1(w*.27)} ${R1(h*.67)}H${R1(w*.73)}M${R1(w*.41)} ${R1(h*.84)}H${R1(w*.59)}`),tb:null};
    case'vcc':return{body:hit,extra:P(`M${cx} ${h}V${R1(h*.3)}M${R1(w*.15)} ${R1(h*.3)}H${R1(w*.85)}`),tb:{x:-20,y:-18,w:w+40,h:16}};
    case'junction':return{body:hit,extra:`<circle cx="${cx}" cy="${m}" r="${R1(Math.min(w,h)/2-.5)}" style="fill:${C};stroke:none"/>`,tb:null};
    case'switch':return{body:hit,extra:P(lead(w*.3,w*.7)+`M${R1(w*.3)} ${m}L${R1(w*.68)} ${R1(m-h*.42)}`)+`<circle cx="${R1(w*.3)}" cy="${m}" r="2.6" style="fill:${C};stroke:none"/><circle cx="${R1(w*.7)}" cy="${m}" r="2.6" style="fill:${C};stroke:none"/>`,tb:null};
    case'pushbutton':return{body:hit,extra:P(lead(w*.3,w*.7)+`M${R1(w*.24)} ${R1(m-h*.22)}H${R1(w*.76)}M${cx} ${R1(m-h*.22)}V${R1(h*.04)}M${R1(cx-7)} ${R1(h*.04)}H${R1(cx+7)}`)+`<circle cx="${R1(w*.3)}" cy="${m}" r="2.6" style="fill:${C};stroke:none"/><circle cx="${R1(w*.7)}" cy="${m}" r="2.6" style="fill:${C};stroke:none"/>`,tb:null};
    case'fuse':return{body:hit,extra:P(`M0 ${m}H${w}`)+`<rect x="${R1(w*.25)}" y="${R1(m-h*.28)}" width="${R1(w*.5)}" height="${R1(h*.56)}" rx="${R1(h*.2)}"/>`,tb:null};
    case'lamp':{const r=Math.min(w,h)*.38,k=r*.7;return{body:hit,extra:P(lead(cx-r,cx+r))+ring(r)+P(`M${R1(cx-k)} ${R1(m-k)}L${R1(cx+k)} ${R1(m+k)}M${R1(cx+k)} ${R1(m-k)}L${R1(cx-k)} ${R1(m+k)}`),tb:null};}
    case'motor':return meter('M');case'ammeter':return meter('A');case'voltmeter':return meter('V');
    case'speaker':return{body:hit,extra:P(`M0 ${R1(h*.4)}H${R1(w*.3)}M0 ${R1(h*.6)}H${R1(w*.3)}`)+`<rect x="${R1(w*.3)}" y="${R1(h*.3)}" width="${R1(w*.14)}" height="${R1(h*.4)}"/>`+P(`M${R1(w*.44)} ${R1(h*.3)}L${R1(w*.75)} ${R1(h*.06)}V${R1(h*.94)}L${R1(w*.44)} ${R1(h*.7)}`)+P(`M${R1(w*.84)} ${R1(h*.32)}q6 ${R1(h*.18)} 0 ${R1(h*.36)}`),tb:null};
    case'crystal':return{body:hit,extra:P(lead(w*.32,w*.68)+`M${R1(w*.32)} ${R1(h*.12)}V${R1(h*.88)}M${R1(w*.68)} ${R1(h*.12)}V${R1(h*.88)}`)+`<rect x="${R1(w*.41)}" y="${R1(h*.2)}" width="${R1(w*.18)}" height="${R1(h*.6)}"/>`,tb:null};
    case'transformer':{const y0=h*.15,y1=h*.85,n=4,r=(y1-y0)/(2*n);let L=`M${R1(w*.36)} ${R1(y0)}`,Rr=`M${R1(w*.64)} ${R1(y0)}`;for(let i=0;i<n;i++){L+=`a${R1(r)} ${R1(r)} 0 0 1 0 ${R1(2*r)}`;Rr+=`a${R1(r)} ${R1(r)} 0 0 0 0 ${R1(2*r)}`;}
      return{body:hit,extra:P(L+Rr+`M0 ${R1(y0)}H${R1(w*.36)}M0 ${R1(y1)}H${R1(w*.36)}M${R1(w*.64)} ${R1(y0)}H${w}M${R1(w*.64)} ${R1(y1)}H${w}M${R1(w*.48)} ${R1(h*.08)}V${R1(h*.92)}M${R1(w*.52)} ${R1(h*.08)}V${R1(h*.92)}`),tb:null};}
    case'npn':case'pnp':{const bx=w*.42,r=Math.min(w*.4,h*.36);const pnp=t==='pnp';
      let d=`M0 ${m}H${R1(bx)}M${R1(bx)} ${R1(m-h*.17)}V${R1(m+h*.17)}M${R1(bx)} ${R1(m-h*.08)}L${R1(w*.72)} ${R1(h*.24)}V0M${R1(bx)} ${R1(m+h*.08)}L${R1(w*.72)} ${R1(h*.76)}V${h}`;
      const ax=pnp?bx+(w*.72-bx)*.3:w*.72-(w*.72-bx)*.08,ay=pnp?m+h*.08+(h*.76-m-h*.08)*.3:h*.76-(h*.76-m-h*.08)*.08;const ang=Math.atan2(h*.76-(m+h*.08),w*.72-bx)+(pnp?Math.PI:0);
      const ah=(x,y,a)=>`M${R1(x)} ${R1(y)}L${R1(x-8*Math.cos(a-.4))} ${R1(y-8*Math.sin(a-.4))}L${R1(x-8*Math.cos(a+.4))} ${R1(y-8*Math.sin(a+.4))}Z`;
      return{body:hit,extra:P(d)+`<circle cx="${R1(w*.58)}" cy="${m}" r="${R1(r)}"/>`+F(ah(ax,ay,ang)),tb:null};}
    case'nmos':case'pmos':{const gx=w*.3,cx_=w*.4,ox=w*.72;const pm=t==='pmos';const ay=m;
      const d=`M0 ${pm?R1(h*.3):m}H${R1(gx)}M${R1(gx)} ${R1(h*.26)}V${R1(h*.74)}M${R1(cx_)} ${R1(h*.22)}V${R1(h*.36)}M${R1(cx_)} ${R1(h*.43)}V${R1(h*.57)}M${R1(cx_)} ${R1(h*.64)}V${R1(h*.78)}M${R1(cx_)} ${R1(h*.29)}H${R1(ox)}V0M${R1(cx_)} ${R1(h*.71)}H${R1(ox)}V${h}M${R1(cx_)} ${m}H${R1(ox)}V${R1(h*.71)}`;
      const head=pm?`M${R1(w*.62)} ${ay}l-8 -4v8z`:`M${R1(cx_+1)} ${ay}l8 -4v8z`;
      return{body:hit,extra:P(d)+F(head)+(pm?'':''),tb:null};}
    case'opamp':return{body:hit,extra:P(`M${R1(w*.15)} ${R1(h*.04)}L${R1(w*.85)} ${m}L${R1(w*.15)} ${R1(h*.96)}ZM0 ${R1(h*.3)}H${R1(w*.15)}M0 ${R1(h*.7)}H${R1(w*.15)}M${R1(w*.85)} ${m}H${w}`)+P(`M${R1(w*.21)} ${R1(h*.3)}h9M${R1(w*.21)} ${R1(h*.7)}h9M${R1(w*.21+4.5)} ${R1(h*.7-4.5)}v9`),tb:null};
    case'and':case'nand':{const b=andBody();return{body:hit,extra:P(gateIn()+b.d+`M${R1(b.out+(t==='nand'?7:0))} ${m}H${w}`)+(t==='nand'?bub(b.out):''),tb:null};}
    case'or':case'nor':{const b=orBody();return{body:hit,extra:P(gateIn()+b.d+`M${R1(b.out+(t==='nor'?7:0))} ${m}H${w}`)+(t==='nor'?bub(b.out):''),tb:null};}
    case'xor':case'xnor':{const b=orBody();return{body:hit,extra:P(gateIn()+b.d+`M${R1(w*.13)} ${R1(h*.1)}Q${R1(w*.29)} ${m} ${R1(w*.13)} ${R1(h*.9)}M${R1(b.out+(t==='xnor'?7:0))} ${m}H${w}`)+(t==='xnor'?bub(b.out):''),tb:null};}
    case'not':case'buffer':{const xe=w*.68;return{body:hit,extra:P(gateIn(1)+`M${R1(w*.25)} ${R1(h*.1)}L${R1(xe)} ${m}L${R1(w*.25)} ${R1(h*.9)}ZM${R1(xe+(t==='not'?7:0))} ${m}H${w}`)+(t==='not'?bub(xe):''),tb:null};}
    case'dff':{const x0=w*.2,x1=w*.8;return{body:`<rect x="${R1(x0)}" y="2" width="${R1(x1-x0)}" height="${h-4}"/>`,extra:P(`M0 ${R1(h*.28)}H${R1(x0)}M0 ${R1(h*.72)}H${R1(x0)}M${R1(x1)} ${R1(h*.28)}H${w}M${R1(x1)} ${R1(h*.72)}H${w}M${R1(x0)} ${R1(h*.64)}l8 8-8 8`)+TX('D',x0+6,h*.28+4,10,'start')+TX('Q',x1-6,h*.28+4,10,'end')+TX('Q̅',x1-6,h*.72+4,10,'end'),tb:{x:x0,y:h-18,w:x1-x0,h:14}};}
    case'mux':{const x0=w*.25,x1=w*.75;let pins='';for(let i=0;i<4;i++)pins+=`M0 ${R1(h*(.22+i*.16))}H${R1(x0)}`;return{body:P(`M${R1(x0)} 2L${R1(x1)} ${R1(h*.18)}V${R1(h*.82)}L${R1(x0)} ${h-2}Z`),extra:P(pins+`M${R1(x1)} ${m}H${w}M${cx} ${R1(h*.88)}V${h}`),tb:{x:x0,y:h*.35,w:x1-x0,h:h*.3}};}
    case'ic':{const x0=w*.16,x1=w*.84;const n=Math.min(64,Math.max(2,Math.floor((h-16)/20)));let pins='';for(let i=0;i<n;i++){const y=14+i*((h-28)/(n-1));pins+=`M0 ${R1(y)}H${R1(x0)}M${R1(x1)} ${R1(y)}H${w}`;}
      return{body:`<rect x="${R1(x0)}" y="2" width="${R1(x1-x0)}" height="${h-4}" rx="2"/>`,extra:P(pins+`M${R1(cx-7)} 2a7 7 0 0 0 14 0`),tb:{x:x0+4,y:12,w:x1-x0-8,h:h-24}};}
    case'header':{const n=Math.min(64,Math.max(1,Math.floor(h/20)));let d='';for(let i=0;i<n;i++){const y=10+i*20;d+=`M${R1(w*.5+4)} ${y}H${w}`;}
      let c='';for(let i=0;i<n;i++)c+=`<circle cx="${R1(w*.5)}" cy="${10+i*20}" r="4"/>`;return{body:`<rect x="${R1(w*.18)}" y="0" width="${R1(w*.64)}" height="${h}" rx="3"/>`,extra:c+P(d),tb:null};}
    case'antenna':return{body:hit,extra:P(`M${cx} ${h}V${R1(h*.3)}M${cx} ${R1(h*.3)}L${R1(w*.12)} ${R1(h*.04)}M${cx} ${R1(h*.3)}L${R1(w*.88)} ${R1(h*.04)}M${cx} ${R1(h*.3)}V${R1(h*.04)}`),tb:null};
  }return null;}
// UML, ERD and BPMN symbols: package, component, lifeline, activation bar, sequence frame,
// initial / final nodes, fork bar, weak entity, multivalued attribute, BPMN events, gateways,
// tasks, sub-process and data object. Returns null for unknown types.
function umlShape(t,w,h,st){const C=st.stroke==='none'?'none':col(st.stroke,'stroke');const P=d=>`<path d="${d}"/>`;const m=h/2,cx=w/2;
  switch(t){
    case'package':{const tw=Math.min(w*.45,90),th=Math.min(18,h*.22);return{body:`<path d="M0 ${th}V${h}H${w}V${th}Z"/><path d="M0 ${th}V2a2 2 0 0 1 2-2H${tw-6}l6 ${th}Z"/>`,extra:'',tb:{x:8,y:th+4,w:w-16,h:h-th-8}};}
    case'component':return{body:`<rect x="10" width="${w-10}" height="${h}" rx="2"/><rect x="0" y="${R1(h*.22)}" width="20" height="12"/><rect x="0" y="${R1(h*.58)}" width="20" height="12"/>`,extra:P(`M${w-26} 8h14v18h-14zM${w-30} 12h8M${w-30} 20h8`),tb:{x:26,y:4,w:w-60,h:h-8}};
    case'lifeline':{const bh=Math.min(44,h*.3);return{body:`<rect width="${w}" height="${bh}" rx="3"/>`,extra:`<path d="M${cx} ${bh}V${h}" style="stroke-dasharray:6 5"/><rect x="0" y="0" width="${w}" height="${h}" style="fill:transparent;stroke:none"/>`,tb:{x:4,y:2,w:w-8,h:bh-4}};}
    case'activation':return{body:`<rect width="${w}" height="${h}"/>`,extra:'',tb:null};
    case'frame':{const tw=Math.min(190,w*.6),th=22;return{body:`<rect width="${w}" height="${h}" style="fill:transparent"/>`,extra:P(`M0 0H${w}V${h}H0ZM0 ${th}H${tw-8}L${tw} ${th-8}V0`),tb:{x:4,y:2,w:tw-12,h:th-4},frame:true};}
    case'initial':return{body:`<circle cx="${cx}" cy="${m}" r="${R1(Math.min(w,h)/2-1)}" style="fill:${C};stroke:none"/>`,extra:'',tb:null};
    case'final':return{body:`<circle cx="${cx}" cy="${m}" r="${R1(Math.min(w,h)/2-1)}"/>`,extra:`<circle cx="${cx}" cy="${m}" r="${R1(Math.min(w,h)/2-6)}" style="fill:${C};stroke:none"/>`,tb:null};
    case'forkbar':return{body:`<rect width="${w}" height="${h}" rx="2" style="fill:${C};stroke:none"/>`,extra:'',tb:null};
    case'weakentity':return{body:`<rect width="${w}" height="${h}"/>`,extra:`<rect x="5" y="5" width="${w-10}" height="${h-10}"/>`,tb:{x:10,y:8,w:w-20,h:h-16}};
    case'multiattr':return{body:`<ellipse cx="${cx}" cy="${m}" rx="${cx}" ry="${m}"/>`,extra:`<ellipse cx="${cx}" cy="${m}" rx="${cx-5}" ry="${m-5}"/>`,tb:{x:w*.15,y:h*.15,w:w*.7,h:h*.7}};
    case'evstart':case'evinter':case'evend':case'evtimer':case'evmsg':{const r=Math.min(w,h)/2-1;let e='';
      if(t==='evinter'||t==='evtimer'||t==='evmsg')e+=`<circle cx="${cx}" cy="${m}" r="${R1(r-4)}"/>`;
      if(t==='evtimer')e+=P(`M${cx} ${R1(m-r*.5)}V${m}L${R1(cx+r*.35)} ${R1(m+r*.2)}`);
      if(t==='evmsg')e+=P(`M${R1(cx-r*.45)} ${R1(m-r*.3)}h${R1(r*.9)}v${R1(r*.6)}h-${R1(r*.9)}zl${R1(r*.45)} ${R1(r*.32)}l${R1(r*.45)} -${R1(r*.32)}`);
      return{body:`<circle cx="${cx}" cy="${m}" r="${R1(r)}"${t==='evend'?` style="stroke-width:${(st.sw||1.6)*2.4}"`:''}/>`,extra:e,tb:null};}
    case'subprocess':return{body:`<rect width="${w}" height="${h}" rx="10"/>`,extra:`<rect x="${R1(cx-7)}" y="${h-17}" width="14" height="14"/>`+P(`M${cx} ${h-14}v8M${cx-4} ${h-10}h8`),tb:{x:6,y:4,w:w-12,h:h-22}};
    case'usertask':return{body:`<rect width="${w}" height="${h}" rx="10"/>`,extra:P(`M12 22a5 5 0 1 1 10 0a5 5 0 1 1-10 0M8 33c0-6 4-8 9-8s9 2 9 8`),tb:{x:24,y:4,w:w-30,h:h-8}};
    case'servicetask':return{body:`<rect width="${w}" height="${h}" rx="10"/>`,extra:`<circle cx="17" cy="17" r="6"/><circle cx="17" cy="17" r="2"/>`+P(`M17 8v-2M17 28v-2M8 17h-2M28 17h-2M10.6 10.6l-1.4-1.4M24.8 24.8l-1.4-1.4M23.4 10.6l1.4-1.4M9.2 24.8l1.4-1.4`),tb:{x:24,y:4,w:w-30,h:h-8}};
    case'gwx':case'gwp':case'gwo':{const k=Math.min(w,h)*.2;let e='';if(t==='gwx')e=P(`M${R1(cx-k)} ${R1(m-k)}L${R1(cx+k)} ${R1(m+k)}M${R1(cx+k)} ${R1(m-k)}L${R1(cx-k)} ${R1(m+k)}`);
      if(t==='gwp')e=P(`M${cx} ${R1(m-k*1.3)}V${R1(m+k*1.3)}M${R1(cx-k*1.3)} ${m}H${R1(cx+k*1.3)}`);if(t==='gwo')e=`<circle cx="${cx}" cy="${m}" r="${R1(k*1.1)}" style="stroke-width:${(st.sw||1.6)*1.8}"/>`;
      return{body:`<path d="M${cx} 0L${w} ${m}L${cx} ${h}L0 ${m}Z"/>`,extra:`<g style="stroke-width:${(st.sw||1.6)*1.6}">${e}</g>`,tb:null};}
    case'dataobj':{const f=Math.min(12,w*.3);return{body:`<path d="M0 0H${w-f}L${w} ${f}V${h}H0Z"/>`,extra:P(`M${w-f} 0V${f}H${w}`),tb:null};}
  }return null;}
const _smk0=shapeMarkup;shapeMarkup=function(t,w,h,st={}){if(CUSTOM_SHAPES.has(t)){const r=circuitShape(t,w,h,st)||umlShape(t,w,h,st);if(r)return r;}return _smk0(t,w,h,st);};
/* frame label sits top-left; vcc label sits above. Everything else uses the stock label code */
// New circuit parts take the next free reference designator on the page (R1, R2…, from the item's
// prefix); a supply rail starts as "+5V", a sequence-diagram frame as "loop", most UML / BPMN
// shapes take their item name, and charts their chart type name.
const _mkN0=makeNode;makeNode=function(item,cx,cy){const n=_mkN0(item,cx,cy);
  if(item.prefix&&!n.label){const re=new RegExp('^'+item.prefix+'(\\d+)$');const k=1+Math.max(0,...pg().nodes.map(m=>{const x=String(m.label||'').match(re);return x?+x[1]:0;}));n.label=item.prefix+k;}
  if(item.type==='vcc'&&!n.label)n.label='+5V';if(item.type==='frame')n.label='loop';
  if(LBL.has(item.id)&&!n.label&&!['initial','final','forkbar','activation','evstart','evinter','evend','evtimer','evmsg','gwx','gwp','gwo','dataobj'].includes(item.type))n.label=item.name.replace(/ \(.*\)$/,'');
  if(item.kind==='chart'&&!n.label)n.label=item.name;return n;};
// Connector presets for schematics and software diagrams (wires, buses, UML message and
// relationship styles…).
EDGE_PRESETS.push(['Wire',{stroke:'auto',sw:1.6,dash:'',start:'none',end:'none',flow:false,halo:false}],['Bus (thick wire)',{stroke:'auto',sw:3.5,dash:'',start:'none',end:'none',flow:false,halo:false}],
  ['Sync message',{stroke:'auto',sw:1.5,dash:'',start:'none',end:'arrow',flow:false,halo:false}],['Return message',{stroke:'auto',sw:1.5,dash:'5 4',start:'none',end:'open',flow:false,halo:false}],
  ['Inheritance',{stroke:'auto',sw:1.5,dash:'',start:'none',end:'triangle',flow:false,halo:false}],['Composition',{stroke:'auto',sw:1.5,dash:'',start:'diamond',end:'none',flow:false,halo:false}],
  ['One to many',{stroke:'auto',sw:1.5,dash:'',start:'one',end:'crow',flow:false,halo:false}],['One to one',{stroke:'auto',sw:1.5,dash:'',start:'one',end:'one',flow:false,halo:false}],
  ['Sequence flow',{stroke:'auto',sw:1.6,dash:'',start:'none',end:'arrow',flow:false,halo:false}],['Message flow',{stroke:'auto',sw:1.4,dash:'6 4',start:'ocircle',end:'open',flow:false,halo:false}]);

/* ---------------- data charts ---------------- */
// Number from chart cell text: ignores thousands separators, spaces and currency or percent signs,
// and accepts a k / m / b suffix. NaN for anything else.
function numOf(v){if(v==null)return NaN;const s=String(v).replace(/[,\s%$€£]/g,'');if(/^[-+]?\d*\.?\d+(e[-+]?\d+)?[kmb]?$/i.test(s)){let x=parseFloat(s);const u=s.slice(-1).toLowerCase();if(u==='k')x*=1e3;if(u==='m')x*=1e6;if(u==='b')x*=1e9;return x;}return NaN;}
// Round an axis maximum up to 1, 2, 2.5, 5 or 10 × 10^n.
function niceMax(v){if(!(v>0))return 1;const e=Math.pow(10,Math.floor(Math.log10(v)));const f=v/e;return(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e;}
// Short axis numbers: 12.5k, 3M, 1.2B.
const fmtN=v=>Math.abs(v)>=1e9?(v/1e9).toFixed(1).replace(/\.0$/,'')+'B':Math.abs(v)>=1e6?(v/1e6).toFixed(1).replace(/\.0$/,'')+'M':Math.abs(v)>=1e4?(v/1e3).toFixed(1).replace(/\.0$/,'')+'k':String(Math.round(v*100)/100);
// Day number from an ISO date (YYYY-MM-DD) or a plain number, for Gantt charts and timelines.
function dayOf(v){const s=String(v||'').trim();const m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return Date.UTC(+m[1],+m[2]-1,+m[3])/864e5;const n=numOf(s);return isNaN(n)?NaN:n;}
// Chart node body, drawn from the node's cells (first row = series names, first column =
// categories). Types: bar, horizontal bar, line, area, pie, donut, Gantt, timeline, KPI tiles and
// progress bars. Layout adapts to the node size (legend wraps, pie legend moves beside the pie on
// wide nodes); colours come from the node palette or the colour-by palette. Text is measured with
// the same canvas metrics as other labels so nothing overflows the card.
function chartMarkup(n){const w=n.w,h=n.h,s=n.style||{};const cells=(n.cells&&n.cells.length?n.cells:CHART_SAMPLES[n.type]||[['','']]);const head=cells[0]||[],rows=cells.slice(1).filter(r=>r&&r.some(c=>String(c??'').trim()!==''));
  const T='var(--d-text)',M='var(--d-muted)',fs=s.fs||12;const pal=i=>s.palette?.[i]||CB_PAL[i%CB_PAL.length];
  const tx=(t,x,y,o={})=>`<text x="${R1(x)}" y="${R1(y)}" text-anchor="${o.a||'middle'}" style="font:${o.b?600:400} ${o.fs||fs-1}px ${o.mono?'var(--f-mono)':'var(--f-ui)'};fill:${o.c||M}">${esc(String(t))}</text>`;
  let m=s.card!==false?`<rect width="${w}" height="${h}" rx="8" style="fill:var(--d-fill);stroke:var(--d-stroke);stroke-opacity:.35;stroke-width:1"/>`:`<rect width="${w}" height="${h}" style="fill:transparent"/>`;
  if(!rows.length)return m+tx('No data. Edit it in the inspector.',w/2,h/2);
  const pad=12;let top=pad,bot=h-pad,left=pad,right=w-pad;
  const series=head.slice(1).map((nm,i)=>({nm:nm||`Series ${i+1}`,i:i+1})).filter(sr=>rows.some(r=>!isNaN(numOf(r[sr.i]))));
  const legend=(items,y)=>{let x=left,o='';for(const it of items){const tw=measure(it.nm,fs-1)+22;if(x+tw>right&&x>left){y+=fs+4;x=left;}o+=`<rect x="${R1(x)}" y="${R1(y-fs+3)}" width="10" height="10" rx="2" style="fill:${it.c}"/>`+tx(it.nm,x+14,y,{a:'start'});x+=tw;}return{o,y};};
  const t=n.type;
  if(t==='bar'||t==='line'||t==='area'||t==='hbar'){if(!series.length)return m+tx('Add a numeric column to plot.',w/2,h/2);
    if(series.length>1&&s.legend!==false){const L=legend(series.map((sr,k)=>({nm:sr.nm,c:pal(k)})),top+fs);m+=L.o;top=L.y+8;}
    const vals=rows.flatMap(r=>series.map(sr=>numOf(r[sr.i]))).filter(v=>!isNaN(v));const lo=Math.min(0,...vals),hi=niceMax(Math.max(...vals,0));const span=(hi-lo)||1;
    if(t==='hbar'){const lw=Math.min(w*.38,Math.max(...rows.map(r=>measure(String(r[0]||''),fs-1)))+10);left+=lw;bot-=fs+2;const band=(bot-top)/rows.length,bh=Math.min(28,band*.72/series.length);
      for(let g=0;g<=4;g++){const x=left+(right-left)*g/4;m+=`<path d="M${R1(x)} ${R1(top)}V${R1(bot)}" style="stroke:${M};stroke-opacity:.2"/>`+tx(fmtN(lo+span*g/4),x,bot+fs+1,{mono:true,fs:fs-2});}
      rows.forEach((r,ri)=>{const y0=top+band*ri+(band-bh*series.length)/2;m+=tx(r[0]||'',left-6,top+band*ri+band/2+4,{a:'end',c:T});
        series.forEach((sr,k)=>{const v=numOf(r[sr.i]);if(isNaN(v))return;const x0=left+(0-lo)/span*(right-left),x1=left+(v-lo)/span*(right-left);m+=`<rect x="${R1(Math.min(x0,x1))}" y="${R1(y0+k*bh)}" width="${R1(Math.max(1,Math.abs(x1-x0)))}" height="${R1(bh-1)}" rx="2" style="fill:${pal(series.length>1?k:ri)}"/>`;
          if(s.values!==false)m+=tx(fmtN(v),x1+4,y0+k*bh+bh/2+4,{a:'start',mono:true,fs:fs-2,c:T});});});return m;}
    const yl=Math.max(...[0,1,2,3,4].map(g=>measure(fmtN(lo+span*g/4),fs-2)))+8;left+=yl;bot-=fs+4;const Y=v=>bot-(v-lo)/span*(bot-top);
    for(let g=0;g<=4;g++){const y=top+(bot-top)*(1-g/4);m+=`<path d="M${R1(left)} ${R1(y)}H${R1(right)}" style="stroke:${M};stroke-opacity:${g?.18:.45}"/>`+tx(fmtN(lo+span*g/4),left-5,y+4,{a:'end',mono:true,fs:fs-2});}
    const band=(right-left)/rows.length;rows.forEach((r,ri)=>m+=tx(String(r[0]||''),left+band*ri+band/2,bot+fs+2,{fs:fs-1}));
    if(t==='bar'){const bw=Math.min(40,band*.7/series.length);rows.forEach((r,ri)=>series.forEach((sr,k)=>{const v=numOf(r[sr.i]);if(isNaN(v))return;const x=left+band*ri+(band-bw*series.length)/2+k*bw;const y0=Y(0),y1=Y(v);
      m+=`<rect x="${R1(x)}" y="${R1(Math.min(y0,y1))}" width="${R1(bw-2)}" height="${R1(Math.max(1,Math.abs(y1-y0)))}" rx="2" style="fill:${pal(k)}"/>`;if(s.values!==false&&rows.length*series.length<=24)m+=tx(fmtN(v),x+bw/2-1,Math.min(y0,y1)-4,{mono:true,fs:fs-2,c:T});}));}
    else series.forEach((sr,k)=>{const pts=rows.map((r,ri)=>({x:left+band*ri+band/2,v:numOf(r[sr.i])})).filter(p=>!isNaN(p.v));if(!pts.length)return;const d=pts.map((p,i)=>(i?'L':'M')+R1(p.x)+' '+R1(Y(p.v))).join('');
      if(t==='area')m+=`<path d="${d}L${R1(pts[pts.length-1].x)} ${R1(Y(Math.max(0,lo)))}L${R1(pts[0].x)} ${R1(Y(Math.max(0,lo)))}Z" style="fill:${pal(k)};fill-opacity:.18;stroke:none"/>`;
      m+=`<path d="${d}" style="fill:none;stroke:${pal(k)};stroke-width:2.2;stroke-linejoin:round;stroke-linecap:round"/>`+pts.map(p=>`<circle cx="${R1(p.x)}" cy="${R1(Y(p.v))}" r="3" style="fill:var(--d-fill);stroke:${pal(k)};stroke-width:2"/>`).join('');
      if(s.values!==false&&pts.length<=12)pts.forEach(p=>m+=tx(fmtN(p.v),p.x,Y(p.v)-8,{mono:true,fs:fs-2,c:T}));});
    return m;}
  if(t==='pie'||t==='donut'){const sr=series[0];if(!sr)return m+tx('Add a numeric column.',w/2,h/2);const items=rows.map((r,i)=>({nm:String(r[0]||''),v:Math.max(0,numOf(r[sr.i])||0),c:pal(i)})).filter(x=>x.v>0);const tot=items.reduce((a,b)=>a+b.v,0)||1;
    const side=w>h*1.25;const lw=side?Math.min(w*.45,Math.max(...items.map(i=>measure(i.nm+' 100%',fs-1)))+30):0;const ph=side?h-2*pad:h-2*pad-(fs+6)*Math.ceil(items.length/2);
    const r=Math.max(10,Math.min((w-2*pad-lw)/2,ph/2)),cx=pad+(side?(w-2*pad-lw)/2:(w-2*pad)/2),cy=pad+(side?(h-2*pad)/2:ph/2);let a=-Math.PI/2;const ri=t==='donut'?r*.58:0;
    for(const it of items){const da=it.v/tot*Math.PI*2;const a2=a+da;const lg=da>Math.PI?1:0;const p=(rr,aa)=>`${R1(cx+rr*Math.cos(aa))} ${R1(cy+rr*Math.sin(aa))}`;
      m+=items.length===1?`<circle cx="${R1(cx)}" cy="${R1(cy)}" r="${R1(r)}" style="fill:${it.c}"/>`:`<path d="M${p(ri,a)}L${p(r,a)}A${R1(r)} ${R1(r)} 0 ${lg} 1 ${p(r,a2)}L${p(ri,a2)}${ri?`A${R1(ri)} ${R1(ri)} 0 ${lg} 0 ${p(ri,a)}`:''}Z" style="fill:${it.c};stroke:var(--d-fill);stroke-width:1.5"/>`;
      if(s.values!==false&&da>.3){const am=(a+a2)/2,rr=ri?(r+ri)/2:r*.62;m+=tx(Math.round(it.v/tot*100)+'%',cx+rr*Math.cos(am),cy+rr*Math.sin(am)+4,{c:'#fff',b:true,fs:fs-1});}a=a2;}
    if(t==='donut'){m+=`<circle cx="${R1(cx)}" cy="${R1(cy)}" r="${R1(ri-1)}" style="fill:var(--d-fill)"/>`+tx(fmtN(tot),cx,cy+2,{c:T,b:true,fs:Math.max(12,Math.min(28,ri*.5))})+tx(sr.nm,cx,cy+Math.max(12,ri*.5)*.5+10,{fs:fs-2});}
    if(side){let y=h/2-items.length*(fs+6)/2+fs;const x=w-pad-lw+8;items.forEach(it=>{m+=`<rect x="${R1(x)}" y="${R1(y-fs+3)}" width="10" height="10" rx="2" style="fill:${it.c}"/>`+tx(it.nm,x+15,y,{a:'start',c:T})+tx(Math.round(it.v/tot*100)+'%',w-pad,y,{a:'end',mono:true,fs:fs-2});y+=fs+6;});}
    else{const L=legend(items.map(i=>({nm:`${i.nm} ${Math.round(i.v/tot*100)}%`,c:i.c})),pad+ph+fs+6);m+=L.o;}return m;}
  if(t==='gantt'){const lw=Math.min(w*.32,Math.max(...rows.map(r=>measure(String(r[0]||''),fs-1)))+12);left+=lw;top+=fs+8;const ds=rows.map(r=>[dayOf(r[1]),dayOf(r[2])]);const ok=ds.filter(d=>!isNaN(d[0])&&!isNaN(d[1]));
    if(!ok.length)return m+tx('Use Start and End as dates (2026-01-31) or day numbers.',w/2,h/2);const d0=Math.min(...ok.map(d=>d[0])),d1=Math.max(...ok.map(d=>d[1]));const span=Math.max(1,d1-d0);const X=d=>left+(d-d0)/span*(right-left);
    const isDate=/^\d{4}-/.test(String(rows[0][1]||''));const step=span>200?30:span>60?14:span>20?7:span>8?2:1;
    for(let d=d0;d<=d1+.01;d+=step){const x=X(d);m+=`<path d="M${R1(x)} ${R1(top-4)}V${R1(bot)}" style="stroke:${M};stroke-opacity:.18"/>`;if(x<right-20){const lab=isDate?new Date(d*864e5).toISOString().slice(5,10):'d'+Math.round(d);m+=tx(lab,x+2,top-8,{a:'start',mono:true,fs:fs-3});}}
    const groups=[...new Set(rows.map(r=>r[3]||''))];const band=(bot-top)/rows.length,bh=Math.min(22,band*.66);
    rows.forEach((r,i)=>{const y=top+band*i;m+=tx(r[0]||'',pad,y+band/2+4,{a:'start',c:T});const d=ds[i];if(isNaN(d[0])||isNaN(d[1]))return;const x0=X(Math.min(d[0],d[1])),x1=X(Math.max(d[0],d[1]));const c=pal(groups.indexOf(r[3]||''));
      m+=`<rect x="${R1(x0)}" y="${R1(y+(band-bh)/2)}" width="${R1(Math.max(4,x1-x0))}" height="${R1(bh)}" rx="4" style="fill:${c}"/>`;const lab=r[3]||'';if(lab&&x1-x0>measure(lab,fs-2)+10)m+=tx(lab,x0+6,y+band/2+4,{a:'start',c:'#fff',fs:fs-2,b:true});});
    return m;}
  if(t==='timeline'){const y=h/2;m+=`<path d="M${left+4} ${y}H${right-4}" style="stroke:${M};stroke-width:2"/>`;const k=rows.length;rows.forEach((r,i)=>{const x=left+12+(right-left-24)*(k>1?i/(k-1):.5);const up=i%2===0;const c=pal(i);
      m+=`<circle cx="${R1(x)}" cy="${y}" r="6" style="fill:${c};stroke:var(--d-fill);stroke-width:2"/><path d="M${R1(x)} ${up?y-8:y+8}V${up?y-24:y+24}" style="stroke:${c};stroke-width:1.5"/>`;
      const lines=wrap(String(r[1]||''),Math.max(60,(right-left)/Math.max(1,k)*1.8),fs-1,true);const yy=up?y-30-(lines.length-1)*(fs+1):y+30+fs;
      const an=k>1&&i===0?'start':k>1&&i===k-1?'end':'middle',ax=an==='start'?x-6:an==='end'?x+6:x;m+=tx(r[0]||'',ax,up?yy-fs-2:yy-fs-3+(lines.length)*(fs+1)+fs+4,{mono:true,fs:fs-2,c:c,b:true,a:an});lines.forEach((l,j)=>m+=tx(l,ax,yy+j*(fs+1),{c:T,b:true,fs:fs-1,a:an}));});return m;}
  if(t==='kpi'){const k=rows.length,cw=(right-left)/k;rows.forEach((r,i)=>{const x=left+cw*i;const ch=String(r[2]||'');const good=/^-/.test(ch)?(s.invert?false:null):/^\+/.test(ch)?true:null;
      m+=(i?`<path d="M${R1(x)} ${top+6}V${bot-6}" style="stroke:${M};stroke-opacity:.25"/>`:'')+tx(r[0]||'',x+cw/2,top+fs+2,{fs:fs-1})+tx(r[1]||'',x+cw/2,top+(bot-top)/2+fs*.9,{c:T,b:true,fs:Math.min(34,(bot-top)*.38,cw/Math.max(3,String(r[1]||'').length)*1.6)})+(ch?tx(ch,x+cw/2,bot-4,{mono:true,fs:fs-1,c:/^-/.test(ch)?'#1f8a5b':/^\+/.test(ch)?'#3b74e0':M}):'');});return m;}
  if(t==='progress'){const lw=Math.min(w*.4,Math.max(...rows.map(r=>measure(String(r[0]||''),fs-1)))+10);const band=(bot-top)/rows.length,bh=Math.min(14,band*.5);
    rows.forEach((r,i)=>{const y=top+band*i+band/2;const v=Math.max(0,Math.min(100,numOf(r[1])||0));const x0=left+lw,x1=right-38;
      m+=tx(r[0]||'',left,y+4,{a:'start',c:T})+`<rect x="${R1(x0)}" y="${R1(y-bh/2)}" width="${R1(x1-x0)}" height="${R1(bh)}" rx="${R1(bh/2)}" style="fill:${M};fill-opacity:.18"/><rect x="${R1(x0)}" y="${R1(y-bh/2)}" width="${R1((x1-x0)*v/100)}" height="${R1(bh)}" rx="${R1(bh/2)}" style="fill:${pal(i)}"/>`+tx(Math.round(v)+'%',right,y+4,{a:'end',mono:true,fs:fs-2,c:T});});return m;}
  return m;}
// Insert the chart body (and its title, drawn above the card) into the node's group.
const _nmC0=nodeMarkup;nodeMarkup=function(n,p=pg(),forExport=false){const out=_nmC0(n,p,forExport);if(n.kind!=='chart')return out;
  let inner=chartMarkup(n);if(n.label)inner+=textBlock([n.label],0,-7,(n.style?.fs||12)+1,col(n.style?.text,'text'),{anchor:'start',bold:true,halo:true});
  return out.replace(/^(<g[^>]*>)/,'$1'+inner);};
const _knC0=kindName;kindName=function(n){if(n&&n.kind==="chart")return(CHART_TYPES.find(c=>c[0]===n.type)||[0,'Chart'])[1];if(n&&n.kind==='shape'&&CUSTOM_SHAPES.has(n.type)){const it=LIB.find(i=>i.kind==='shape'&&i.type===n.type);if(it)return it.name;}return _knC0(n);};
// Cells <-> CSV text for the chart data box. textToCells also accepts tab-separated text, so data
// pasted from a spreadsheet works; short rows are padded and empty rows dropped.
const cellsToText=c=>(c||[]).map(r=>r.map(v=>{v=String(v??'');return/[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;}).join(',')).join('\n');
function textToCells(t){const sep=t.includes('\t')?'\t':',';const rows=[];let row=[],f='',q=false;for(let i=0;i<t.length;i++){const ch=t[i];
  if(q){if(ch==='"'){if(t[i+1]==='"'){f+='"';i++;}else q=false;}else f+=ch;continue;}if(ch==='"'){q=true;continue;}if(ch===sep){row.push(f.trim());f='';continue;}if(ch==='\n'||ch==='\r'){if(ch==='\r'&&t[i+1]==='\n')i++;row.push(f.trim());rows.push(row);row=[];f='';continue;}f+=ch;}
  if(f!==''||row.length){row.push(f.trim());rows.push(row);}const out=rows.filter(r=>r.some(c=>c!==''));const W=Math.max(1,...out.map(r=>r.length));return out.map(r=>{while(r.length<W)r.push('');return r;});}
// What the data should look like for each chart type (shown under the data box).
const CHART_HELP={bar:'First column: categories. Each further column is a series.',hbar:'First column: categories. Each further column is a series.',line:'First column: x labels. Each further column is a line.',area:'First column: x labels. Each further column is a series.',
  pie:'First column: slice names. Second column: values.',donut:'First column: segment names. Second column: values. The total shows in the middle.',gantt:'Task, Start, End, Group. Dates as 2026-01-31 or plain day numbers.',
  timeline:'When, Event. One row per event, in order.',kpi:'Metric, Value, Change (e.g. -27% or +8%).',progress:'Item, Done % (0–100).'};
// Inspector: a Chart section for charts (type, card, legend, value labels, the data as CSV, load
// sample data, copy the data into a table beside the chart).
const _rpC0=renderProps;renderProps=function(){_rpC0.apply(this,arguments);const body=$('#propBody');const ns=selNodes();if(!body||!ns.length||!ns.every(n=>n.kind==='chart')||propTab.node!=='style')return;const one=ns.length===1&&sel.size===1?ns[0]:null;
  const h=`<div class="sec" id="chartSec"><h4>Chart</h4><div class="row"><span class="lbl">Type</span>${sel_('n','type',ns,CHART_TYPES)}</div>${chk('n','style.card',ns,'Card background')}${chk('n','style.legend',ns,'Legend')}${chk('n','style.values',ns,'Value labels')}
    ${one?`<div class="fld"><span>Data (CSV, first row is the header)</span><textarea id="chartData" class="mono" rows="${Math.min(14,Math.max(5,(one.cells||[]).length+1))}" spellcheck="false" style="font-size:12px;white-space:pre;overflow-x:auto">${esc(cellsToText(one.cells))}</textarea></div><p class="muted" style="margin:0">${esc(CHART_HELP[one.type]||'')} You can paste straight from a spreadsheet.</p>
    <div class="row2"><button class="btn" data-chart="sample">Load sample data</button><button class="btn" data-chart="table">Copy as table</button></div>`:''}</div>`;
  const first=body.querySelector('.sec');first?first.insertAdjacentHTML('afterend',h):body.insertAdjacentHTML('afterbegin',h);};
// The chart data box is committed on change; keys typed in it never reach the editor shortcuts.
$('#propBody').addEventListener('change',e=>{if(e.target.id!=='chartData')return;const n=selNodes()[0];if(!n||n.kind!=='chart')return;const c=textToCells(e.target.value);n.cells=c.length?c:[['','']];commit();requestRender();e.stopPropagation();},true);
$('#propBody').addEventListener('keydown',e=>{if(e.target.id==='chartData'&&e.key!=='Escape')e.stopPropagation();},true);
$('#propBody').addEventListener('click',e=>{const b=e.target.closest('[data-chart]');if(!b)return;const n=selNodes()[0];if(!n||n.kind!=='chart')return;
  if(b.dataset.chart==='sample'){n.cells=clone(CHART_SAMPLES[n.type]||[['','']]);commit();requestRender();renderProps();}
  if(b.dataset.chart==='table'){const it=LIB.find(i=>i.id==='t_table');const t=makeNode(it,n.x+n.w+40+150,n.y+60);t.cells=clone(n.cells);t.w=Math.max(160,(n.cells[0]||[]).length*110);t.h=(n.cells.length)*28+4;t.label=n.label;pg().nodes.push(t);commit();selectOnly([t.id]);toast('Table added beside the chart');}});

/* ---------------- templates ---------------- */
// Templates for these libraries: transistor LED driver, database schema (ERD), incident triage
// (BPMN), sign-in sequence (UML), security org chart and programme dashboard (charts).
TEMPLATES.push(
 {id:'circuit',name:'Transistor LED driver',desc:'A microcontroller pin switches an LED through an NPN transistor, with a base resistor, current-limit resistor, supply rail and ground.',build(){
  const b=TB('LED driver circuit',{route:'ortho',arrow:'none',gridSize:10});const{add,link}=b;const W={preset:'Wire'};
  const mcu=add('s_ic_circuit',140,330,'MCU',{h:160});mcu.data={notes:'GPIO high = LED on'};
  const rb=add('s_resistor_circuit',290,330,'R1');rb.data={value:'1kΩ'};const q=add('s_npn_circuit',420,330,'Q1');q.data={value:'2N3904'};
  const vcc=add('s_vcc_circuit',420,20,'+5V');const j=add('s_junction_circuit',420,70,'');
  const rl=add('s_resistor_circuit',420,130,'R2');rl.rot=90;rl.data={value:'220Ω'};const led=add('s_led_circuit',420,225,'D1');led.rot=90;led.data={value:'Red LED'};
  const gnd=add('s_ground_circuit',420,420,'');const gnd2=add('s_ground_circuit',140,450,'');const c1=add('s_capacitor_circuit',330,120,'C1');c1.rot=90;c1.data={value:'100nF'};const gnd3=add('s_ground_circuit',330,190,'');
  const w=(a,c,sp,tp)=>link(a,c,{sp,tp,preset:'Wire'});
  w(vcc,j,'s','n');w(j,rl,'s','w');w(rl,led,'e','w');w(led,q,'e','n');w(q,gnd,'s','n');w(mcu,rb,'e','w');w(rb,q,'e','w');w(mcu,gnd2,'s','n');w(j,c1,'w','w');w(c1,gnd3,'e','n');
  add('s_note_basic',640,200,'I_LED ≈ (5 V − 2 V − 0.2 V) / 220 Ω ≈ 13 mA. Base: (3.3 V − 0.7 V) / 1 kΩ ≈ 2.6 mA, enough to saturate Q1.',{w:220,h:110});
  return b.p;}},
 {id:'erd',name:'Database schema (ERD)',desc:'Entities with keys and crow’s-foot relationships: organisations, users, assets and alerts.',build(){
  const b=TB('Schema',{route:'ortho',arrow:'none'});const{add,link}=b;const E=(x,y,cells)=>{const n=add('t_entity',x,y,null);n.cells=cells;n.h=cells.length*28+4;n.label='';return n;};
  const org=E(150,120,[['organisation'],['PK  id  uuid'],['    name  text'],['    plan  text']]);const usr=E(470,120,[['user'],['PK  id  uuid'],['FK  org_id  uuid'],['    email  text'],['    mfa  bool']]);
  const ast=E(150,380,[['asset'],['PK  id  uuid'],['FK  org_id  uuid'],['    hostname  text'],['    ip  inet']]);const al=E(470,400,[['alert'],['PK  id  bigint'],['FK  asset_id  uuid'],['FK  owner_id  uuid'],['    severity  text'],['    created  timestamptz']]);
  link(org,usr,{preset:'One to many',sp:'e',tp:'w',label:'employs'});link(org,ast,{preset:'One to many',sp:'s',tp:'n',label:'owns'});link(ast,al,{preset:'One to many',sp:'e',tp:'w',label:'raises'});link(usr,al,{preset:'One to many',sp:'s',tp:'n',label:'triages'});
  return b.p;}},
 {id:'bpmn',name:'Incident triage (BPMN)',desc:'Pools, events, tasks and gateways for alert triage through containment or closure.',build(){
  const b=TB('Triage process',{route:'ortho',arrow:'arrow'});const{add,link}=b;add('z_bpmnpool',0,0,'SOC',{box:[20,40,1160,190]});add('z_bpmnpool',0,0,'Incident response',{box:[20,250,1160,190]});
  const s=add('s_evmsg_bpmn',110,135,'');const t1=add('s_servicetask_bpmn',230,135,'Enrich alert');const t2=add('s_usertask_bpmn',410,135,'Triage');const g=add('s_gwx_bpmn',570,135,'');
  const t3=add('s_rounded_bpmn_Task',730,135,'Close as benign');const e1=add('s_evend_bpmn',900,135,'');const t4=add('s_subprocess_bpmn',730,345,'Contain & eradicate');const t5=add('s_usertask_bpmn',930,345,'Post-incident review');const e2=add('s_evend_bpmn',1090,345,'');
  const P={preset:'Sequence flow'};link(s,t1,Object.assign({sp:'e',tp:'w'},P));link(t1,t2,Object.assign({sp:'e',tp:'w'},P));link(t2,g,Object.assign({sp:'e',tp:'w'},P));link(g,t3,Object.assign({sp:'e',tp:'w',label:'benign'},P));link(t3,e1,Object.assign({sp:'e',tp:'w'},P));
  link(g,t4,Object.assign({sp:'s',tp:'w',label:'true positive'},P));link(t4,t5,Object.assign({sp:'e',tp:'w'},P));link(t5,e2,Object.assign({sp:'e',tp:'w'},P));return b.p;}},
 {id:'sequence',name:'Sign-in sequence (UML)',desc:'Lifelines, activations and messages for an OIDC sign-in with MFA.',build(){
  const b=TB('OIDC sign-in',{route:'straight',arrow:'arrow'});const{add,link}=b;const names=['User','Browser','App','Identity provider'];const L=names.map((n,i)=>add('s_lifeline_uml',120+i*220,250,n,{h:420}));
  const msgs=[[0,1,'open app',90],[1,2,'GET /',120],[2,1,'302 to IdP',150,1],[1,3,'authorize?code_challenge',180],[3,0,'MFA prompt',220],[0,3,'approve',250],[3,1,'302 + code',290,1],[1,2,'callback?code',320],[2,3,'POST /token (code_verifier)',350],[3,2,'id_token, access_token',380,1],[2,1,'session cookie',410,1]];
  for(const[a,c,l,y,ret]of msgs){const A=L[a],B=L[c];const e=link(A,B,{preset:ret?'Return message':'Sync message',label:l});e.s={x:A.x+A.w/2,y:A.y+y};e.t={x:B.x+B.w/2,y:B.y+y};}
  const f=add('s_frame_uml',0,0,'opt',{box:[90,250,690,90]});f.label='opt  [MFA required]';return b.p;}},
 {id:'orgchart',name:'Security org chart',desc:'Reporting lines from the CISO through security operations, engineering and GRC.',build(){
  const b=TB('Security org',{route:'ortho',arrow:'none'});const{add,link}=b;const N=(x,y,t,c)=>add('s_rounded_basic',x,y,t,{w:170,h:60,style:{fill:c,stroke:'none',text:'#ffffff',bold:true,rx:10}});
  const ciso=N(560,60,'CISO','#56657d');const so=N(240,190,'Head of SecOps','#3b74e0');const se=N(560,190,'Head of Sec Eng','#8162e0');const grc=N(880,190,'GRC lead','#23a06f');
  const kids=[[so,['SOC (24×7)','Detection eng.','Incident response']],[se,['Cloud security','AppSec','IAM']],[grc,['Risk','Compliance','Awareness']]];link(ciso,so,{sp:'s',tp:'n'});link(ciso,se,{sp:'s',tp:'n'});link(ciso,grc,{sp:'s',tp:'n'});
  kids.forEach(([p,l],k)=>l.forEach((t,i)=>{const n=add('s_rounded_basic',p.x+p.w/2+(i-1)*108,330,t,{w:100,h:50,style:{rx:8}});link(p,n,{sp:'s',tp:'n'});}));return b.p;}},
 {id:'charts',name:'Programme dashboard (charts)',desc:'Roadmap Gantt, KPI tiles, alert volumes, findings by severity, coverage donut and an incident timeline. Edit the data in the inspector.',build(){
  const b=TB('Programme dashboard',{grid:'none'});const{add}=b;const C=(id,x,y,w,h,label)=>{const n=add(id,0,0,label,{box:[x,y,w,h]});return n;};
  C('c_kpi',40,60,560,110,'This quarter');C('c_gantt',40,220,560,230,'Roadmap');C('c_bar',640,60,400,250,'Alerts vs incidents');C('c_donut',640,350,400,230,'ATT&CK coverage');C('c_pie',40,500,280,230,'Open findings');C('c_progress',340,500,260,230,'Readiness');
  C('c_timeline',40,780,1000,170,'Incident 2026-014 timeline');return b.p;}});

// Show the new library categories after Flowchart and Cloud.
catOrder.splice(catOrder.indexOf('flow')+1,0,'uml','erd','bpmn','chart','circuit','logic');
catOrder.splice(catOrder.indexOf('cloud')+1,0,'cloudarch');
/* ladder logic symbols */
// Ladder-logic symbols (contacts, coils, timers) drawn on a horizontal rung line.
const _smL0=shapeMarkup;shapeMarkup=function(t,w,h,st={}){if(!/^ladder_/.test(t))return _smL0(t,w,h,st);const C=st.stroke==='none'?'none':col(st.stroke,'stroke');const m=h/2,P=d=>`<path d="${d}"/>`;const hit=`<rect width="${w}" height="${h}" style="fill:transparent;stroke:none"/>`;
  const TX=(s,x,y,fs=11)=>`<text x="${R1(x)}" y="${R1(y)}" text-anchor="middle" style="font:600 ${fs}px var(--f-mono);fill:${C};stroke:none">${s}</text>`;
  switch(t){case'ladder_no':return{body:hit,extra:P(`M0 ${m}H${R1(w*.4)}M${R1(w*.6)} ${m}H${w}M${R1(w*.4)} ${R1(h*.18)}V${R1(h*.82)}M${R1(w*.6)} ${R1(h*.18)}V${R1(h*.82)}`),tb:{x:-10,y:-16,w:w+20,h:14}};
    case'ladder_nc':return{body:hit,extra:P(`M0 ${m}H${R1(w*.4)}M${R1(w*.6)} ${m}H${w}M${R1(w*.4)} ${R1(h*.18)}V${R1(h*.82)}M${R1(w*.6)} ${R1(h*.18)}V${R1(h*.82)}M${R1(w*.36)} ${R1(h*.86)}L${R1(w*.64)} ${R1(h*.14)}`),tb:{x:-10,y:-16,w:w+20,h:14}};
    case'ladder_coil':case'ladder_set':case'ladder_reset':{const r=h*.34;return{body:hit,extra:P(`M0 ${m}H${R1(w/2-r)}M${R1(w/2+r)} ${m}H${w}M${R1(w/2-r*.45)} ${R1(m-r)}a${R1(r)} ${R1(r)} 0 0 0 0 ${R1(2*r)}M${R1(w/2+r*.45)} ${R1(m-r)}a${R1(r)} ${R1(r)} 0 0 1 0 ${R1(2*r)}`)+(t!=='ladder_coil'?TX(t==='ladder_set'?'S':'R',w/2,m+4):''),tb:{x:-10,y:-16,w:w+20,h:14}};}
    case'ladder_timer':return{body:`<rect x="${R1(w*.12)}" y="2" width="${R1(w*.76)}" height="${h-4}" rx="3"/>`,extra:P(`M0 ${R1(h*.35)}H${R1(w*.12)}M${R1(w*.88)} ${R1(h*.35)}H${w}`)+TX('TON',w/2,h*.38,11),tb:{x:w*.12,y:h*.5,w:w*.76,h:h*.4}};
    case'ladder_rail':return{body:hit,extra:`<path d="M${w/2} 0V${h}" style="stroke-width:${(st.sw||1.6)*2}"/>`,tb:null};}
  return _smL0(t,w,h,st);};
/* per-pin connection points: gates, op-amps, flip-flops, ICs, transistors, headers */
// Extra connection points per shape type, in the same [fx, fy, dx, dy] form as PORTS: gate inputs,
// flip-flop pins, multiplexer inputs, transformer windings, transistor terminals… ICs and pin
// headers get numbered pins p1…pN computed from their height (ICs number down the left side and
// back up the right, like a DIP package).
const SHAPE_PORTS={};['and','nand','or','nor','xor','xnor'].forEach(t=>SHAPE_PORTS[t]={in1:[0,.3,-1,0],in2:[0,.7,-1,0]});SHAPE_PORTS.opamp={in1:[0,.3,-1,0],in2:[0,.7,-1,0]};
SHAPE_PORTS.dff={d:[0,.28,-1,0],clk:[0,.72,-1,0],q:[1,.28,1,0],qn:[1,.72,1,0]};SHAPE_PORTS.mux={in1:[0,.22,-1,0],in2:[0,.38,-1,0],in3:[0,.54,-1,0],in4:[0,.7,-1,0]};
SHAPE_PORTS.transformer={p1:[0,.15,-1,0],p2:[0,.85,-1,0],s1:[1,.15,1,0],s2:[1,.85,1,0]};SHAPE_PORTS.speaker={in1:[0,.4,-1,0],in2:[0,.6,-1,0]};SHAPE_PORTS.ladder_timer={w:[0,.35,-1,0],e:[1,.35,1,0]};
['npn','pnp','nmos','pmos'].forEach(t=>SHAPE_PORTS[t]={n:[.72,0,0,-1],s:[.72,1,0,1]});
// Port geometry for any side name: a shape-specific port, a numbered IC / header pin, or one of the
// four standard sides.
function portSpec(n,side){if(PORTS[side]&&!(SHAPE_PORTS[n.type]&&SHAPE_PORTS[n.type][side]))return PORTS[side];const sp=n.kind==='shape'&&SHAPE_PORTS[n.type];if(sp&&sp[side])return sp[side];
  const m=String(side).match(/^p(\d+)$/);if(m&&n.type==='ic'){const k=+m[1],cnt=Math.max(2,Math.floor((n.h-16)/20));const step=(n.h-28)/(cnt-1);if(k>=1&&k<=cnt)return[0,(14+(k-1)*step)/n.h,-1,0];if(k>cnt&&k<=2*cnt)return[1,(14+(2*cnt-k)*step)/n.h,1,0];}
  if(m&&n.type==='header'){const k=+m[1];if(k>=1&&k<=Math.floor(n.h/20))return[1,(10+(k-1)*20)/n.h,1,0];}
  return PORTS[side]||PORTS.e;}
function extraPorts(n){if(n.kind!=='shape')return[];const sp=SHAPE_PORTS[n.type];let a=sp?Object.keys(sp).filter(k=>!PORTS[k]):[];if(n.type==='ic'){const c=Math.min(64,Math.max(2,Math.floor((n.h-16)/20)));for(let i=1;i<=2*c;i++)a.push('p'+i);}if(n.type==='header'){for(let i=1;i<=Math.min(64,Math.max(1,Math.floor(n.h/20)));i++)a.push('p'+i);}return a;}
// Port position (replacing d_core.js's) that understands the extra ports and the node's rotation.
portPos=function(n,side){const[fx,fy,dx,dy]=portSpec(n,side);const p=local2world(n,fx*n.w,fy*n.h);const d=rotPt({x:dx,y:dy},{x:0,y:0},n.rot);return{x:p.x,y:p.y,dx:d.x,dy:d.y,side};};
// Snap a connector end to the closest extra port when it is nearer than the standard ones.
const _np0=nearestPort;nearestPort=function(n,w){let best=_np0(n,w),bd=best?Math.hypot(portPos(n,best).x-w.x,portPos(n,best).y-w.y):(COARSE?26:16)/pg().view.z;
  for(const s of extraPorts(n)){const q=portPos(n,s);const d=Math.hypot(q.x-w.x,q.y-w.y);if(d<bd){bd=d;best=s;}}return best;};
/* show the extra pins while connecting */
const _ro0=renderOverlay;renderOverlay=function(){_ro0.apply(this,arguments);try{const t=ui&&ui.target&&nodeById(ui.target);const g=document.getElementById('gOverlay');if(!t||!g)return;const z=pg().view.z;
  g.insertAdjacentHTML('beforeend',extraPorts(t).map(s=>{const q=portPos(t,s);return`<circle cx="${R1(q.x)}" cy="${R1(q.y)}" r="${R1(4/z)}" style="fill:var(--ok);stroke:var(--canvas);stroke-width:${R1(1.5/z)}"/>`;}).join(''));}catch(_){}};

// More templates: full adder from logic gates, PLC ladder logic (start / stop circuit), serverless
// event pipeline, hybrid cloud connectivity and a Kubernetes platform.
TEMPLATES.push(
 {id:'fulladder',name:'Full adder (logic gates)',desc:'Two half adders and an OR gate, wired pin-to-pin, with the truth table beside it.',build(){
  const b=TB('Full adder',{route:'ortho',arrow:'none',gridSize:10});const{add,link}=b;const L=(x,y,t)=>{const n=add('s_text_basic',x,y,t,{w:40,h:24});n.style.bold=true;n.style.font='mono';return n;};
  const A=add('s_junction_circuit',60,100,''),B=add('s_junction_circuit',60,180,''),Ci=add('s_junction_circuit',60,300,'');L(30,100,'A');L(30,180,'B');L(30,300,'Cin');
  const x1=add('s_xor_logic',220,140,'U1'),a1=add('s_and_logic',220,240,'U2'),x2=add('s_xor_logic',400,180,'U3'),a2=add('s_and_logic',400,290,'U4'),o1=add('s_or_logic',560,280,'U5');
  const S=add('s_junction_circuit',700,180,''),Co=add('s_junction_circuit',700,280,'');L(735,180,'Sum');L(735,280,'Cout');
  const w=(a,c,sp,tp)=>link(a,c,{sp,tp,preset:'Wire'});
  w(A,x1,'e','in1');w(B,x1,'s','in2');w(A,a1,'s','in1');w(B,a1,'e','in2');w(x1,x2,'e','in1');w(Ci,x2,'e','in2');w(x1,a2,'s','in1');w(Ci,a2,'n','in2');w(a2,o1,'e','in1');w(a1,o1,'s','in2');w(x2,S,'e','w');w(o1,Co,'e','w');
  const tt=add('t_truth3',960,240,'Truth table');return b.p;}},
 {id:'ladder',name:'PLC ladder logic (start / stop)',desc:'A classic seal-in motor starter rung with an overload contact, plus a delayed alarm rung. Useful for ICS/OT threat models.',build(){
  const b=TB('Motor start/stop',{route:'ortho',arrow:'none',gridSize:10});const{add,link}=b;const L1=add('s_ladder_rail_logic',40,200,''),L2=add('s_ladder_rail_logic',760,200,'');L1.h=L2.h=300;L1.y=L2.y=60;
  const stop=add('s_ladder_nc_logic',180,120,'I0.0 Stop'),start=add('s_ladder_no_logic',330,120,'I0.1 Start'),ol=add('s_ladder_nc_logic',480,120,'I0.2 Overload'),m=add('s_ladder_coil_logic',650,120,'Q0.0 Motor');
  const seal=add('s_ladder_no_logic',330,200,'Q0.0');const run=add('s_ladder_no_logic',180,300,'Q0.0'),tmr=add('s_ladder_timer_logic',400,300,'T1 10s'),al=add('s_ladder_coil_logic',650,300,'Q0.1 Alarm');
  const w=(a,c,sp,tp)=>link(a,c,{sp,tp,preset:'Wire'});const rail=(R,n,left)=>{const e=link(left?R:n,left?n:R,{preset:'Wire'});const pt={x:R.x+R.w/2,y:Math.round(n.y+n.h/2)};if(left){e.s=pt;e.t={id:n.id,port:'w'};}else{e.s={id:n.id,port:'e'};e.t=pt;}e.route='straight';return e;};
  rail(L1,stop,true);w(stop,start,'e','w');w(start,ol,'e','w');w(ol,m,'e','w');rail(L2,m,false);w(stop,seal,'e','w');w(seal,ol,'e','w');rail(L1,run,true);w(run,tmr,'e','w');w(tmr,al,'e','w');rail(L2,al,false);
  add('s_note_basic',420,420,'Rung 1 seals in through Q0.0 once Start is released. Rung 2 raises an alarm if the motor runs for 10 s — tampering with these setpoints is a classic ICS attack goal.',{w:360,h:80});return b.p;}},
 {id:'serverless',name:'Serverless event pipeline (cloud)',desc:'CDN and API gateway in front of functions, a queue and event bus decoupling workers, object storage triggers, managed data stores and observability.',build(){
  const b=TB('Serverless pipeline',{route:'ortho',arrow:'arrow'});const{add,link}=b;add('z_ca_region',0,0,'Region · us-east',{box:[200,40,1000,560]});
  const u=add('i_ident_user',90,300,'Users');const cdn=add('i_cloudarch_cdn',290,300,'CDN');const waf=add('i_cloudarch_waf',290,160,'Cloud WAF');const api=add('i_cloudarch_apigw',450,300,'API gateway');
  const f1=add('i_cloudarch_lambda',610,300,'Ingest function');const q=add('i_cloudarch_queue',770,300,'Queue');const f2=add('i_cloudarch_lambda',930,300,'Worker function');const db=add('i_cloudarch_db_gear',1090,300,'NoSQL table');
  const s3=add('i_cloudarch_bucket',610,480,'Uploads bucket');const eb=add('i_cloudarch_eventbus',930,480,'Event bus');const nt=add('i_cloudarch_notify',1090,480,'Notifications');
  const sec=add('i_cloudarch_secret',770,140,'Secrets');const mon=add('i_cloudarch_monitor',930,140,'Monitoring');const log=add('i_cloudarch_cloudlog',1090,140,'Audit log');
  link(u,cdn,{sp:'e',tp:'w'});link(cdn,api,{sp:'e',tp:'w'});link(waf,cdn,{sp:'s',tp:'n',label:'rules'});link(api,f1,{sp:'e',tp:'w'});link(f1,q,{sp:'e',tp:'w'});link(q,f2,{sp:'e',tp:'w'});link(f2,db,{sp:'e',tp:'w'});
  link(s3,f1,{sp:'n',tp:'s',label:'object created'});link(f2,eb,{sp:'s',tp:'n'});link(eb,nt,{sp:'e',tp:'w'});link(f1,sec,{sp:'n',tp:'w',preset:'Encrypted (TLS)'});
  return b.p;}},
 {id:'hybrid',name:'Hybrid cloud connectivity',desc:'On-prem data centre linked to a cloud VPC over site-to-site VPN and a dedicated interconnect, through a transit hub to private endpoints.',build(){
  const b=TB('Hybrid cloud',{route:'ortho',arrow:'none'});const{add,link}=b;add('z_site',0,0,'On-prem data centre',{box:[20,80,340,440]});add('z_ca_region',0,0,'Cloud region',{box:[600,40,720,560]});
  const vpc=add('z_ca_vpc',0,0,'Workload VPC · 10.50.0.0/16',{box:[820,100,460,440]});vpc.data={cidr:'10.50.0.0/16'};const sn=add('z_ca_subnet',0,0,'App subnet · 10.50.1.0/24',{box:[850,160,400,170]});sn.data={cidr:'10.50.1.0/24',gateway:'10.50.1.1'};
  const sd=add('z_ca_subnet',0,0,'Data subnet · 10.50.2.0/24',{box:[850,350,400,170]});sd.data={cidr:'10.50.2.0/24',gateway:'10.50.2.1'};
  const fw=add('i_net_firewall',190,200,'DC firewall',{data:{host:'dc-fw',ip:'172.16.0.1'}});const core=add('i_net_coreswitch',190,330,'DC core',{data:{host:'dc-core'}});const app=add('i_compute_server',120,450,'Legacy app',{data:{host:'erp01',ip:'172.16.10.20'}});const ad=add('i_ident_idp',260,450,'Directory',{data:{host:'dc01',ip:'172.16.10.5'}});
  const vpn=add('i_cloudarch_vpngw',480,200,'VPN gateway');const ic=add('i_cloudarch_interconnect',480,400,'Interconnect');const hub=add('i_cloudarch_hub',700,300,'Transit hub');
  const vm1=add('i_cloudarch_server',960,250,'App VM',{data:{ip:'10.50.1.10'}});const vm2=add('i_cloudarch_server',1120,250,'App VM',{data:{ip:'10.50.1.11'}});const pe=add('i_cloudarch_endpoint',960,440,'Private endpoint',{data:{ip:'10.50.2.20'}});const mdb=add('i_cloudarch_db',1120,440,'Managed DB');
  link(fw,vpn,{sp:'e',tp:'w',preset:'VPN tunnel',label:'IPsec'});link(core,ic,{sp:'e',tp:'w',preset:'Trunk / uplink',label:'10G'});link(vpn,hub,{sp:'e',tp:'n'});link(ic,hub,{sp:'e',tp:'s'});link(hub,vm1,{sp:'e',tp:'w'});link(hub,pe,{sp:'e',tp:'w'});link(pe,mdb,{sp:'e',tp:'w',preset:'Encrypted (TLS)'});link(fw,core,{sp:'s',tp:'n'});link(core,app,{sp:'s',tp:'n'});link(core,ad,{sp:'s',tp:'n'});
  fw.ifaces=[];ifNew(fw,{name:'outside',mode:'routed',ip:'198.51.100.2/30'});ifNew(fw,{name:'inside',mode:'routed',ip:'172.16.0.1/24'});const t=ifNew(hub,{name:'vpn-attach',mode:'routed'});ifNew(hub,{name:'dx-attach',mode:'routed'});ifNew(hub,{name:'vpc-attach',mode:'routed'});
  return b.p;}},
 {id:'k8s',name:'Kubernetes platform (cloud)',desc:'Managed cluster with ingress, namespaces, workloads, registry, secrets and observability in a VPC.',build(){
  const b=TB('Kubernetes platform',{route:'ortho',arrow:'arrow'});const{add,link}=b;add('z_ca_vpc',0,0,'VPC',{box:[180,40,960,560]});
  const cl=add('z_ca_k8sns',0,0,'namespace: shop',{box:[420,120,420,220]});const cm=add('z_ca_k8sns',0,0,'namespace: monitoring',{box:[420,370,420,190]});
  const u=add('i_ident_user',80,300,'Users');const lb=add('i_cloudarch_lb',300,300,'Ingress LB');const fe=add('i_cloudarch_container',500,220,'frontend');const be=add('i_cloudarch_container',640,220,'checkout');const pay=add('i_cloudarch_container',780,220,'payments');
  const pr=add('i_soc_gauge',520,460,'Prometheus');const gf=add('i_soc_dashboard',680,460,'Grafana');const reg=add('i_cloudarch_registry',980,160,'Registry');const sec=add('i_cloudarch_secret',980,300,'Secrets');const db=add('i_cloudarch_db',980,440,'Managed DB');
  link(u,lb,{sp:'e',tp:'w'});link(lb,fe,{sp:'e',tp:'w'});link(fe,be,{sp:'e',tp:'w'});link(be,pay,{sp:'e',tp:'w'});link(pay,db,{sp:'e',tp:'w',preset:'Encrypted (TLS)'});link(reg,pay,{sp:'w',tp:'n',label:'image pull',style:{dash:'5 4'}});link(sec,pay,{sp:'w',tp:'e',label:'CSI mount',style:{dash:'5 4'}});link(pr,gf,{sp:'e',tp:'w'});
  return b.p;}});
/* rotated schematic parts: keep the reference/value label upright and beside the part instead of turning with it */
const _nmR0=nodeMarkup;nodeMarkup=function(n,p=pg(),forExport=false){const r=((n.rot||0)%360+360)%360;
  if(n.kind!=='shape'||!CUSTOM_SHAPES.has(n.type)||!r||!n.label)return _nmR0(n,p,forExport);
  const m=_nmR0(Object.assign({},n,{label:''}),p,forExport);const s=n.style||{},fs=s.fs||12,w=n.w,h=n.h;const lines=String(n.label).split('\n');
  const side=r===90||r===270;const x=side?w/2+h/2+6:w/2,y=side?h/2-(lines.length-1)*fs*.62+fs*.35:h+fs+4;
  const t=`<g transform="rotate(${-r} ${w/2} ${h/2})">${textBlock(lines,x,y,fs,col(s.text,'text'),{anchor:side?'start':'middle',bold:s.bold,fam:s.font,halo:true})}</g>`;
  return m.replace(/<\/g>$/,t+'</g>');};
/* shaded 3D solids (front view): faces are filled with lighter/darker tints of the fill colour */
// Shaded 3D solids (box, cylinder, sphere, cone, pyramid, prism) built from one fill colour with
// lighter and darker faces (shade() from d_core.js).
function solid3d(t,w,h,st){const base=/^#[0-9a-f]{6}$/i.test(st.fill||'')?st.fill:'#94a3b8';const L=shade(base,.32),D=shade(base,-.25),DD=shade(base,-.42);const F=(d,c)=>`<path d="${d}" style="fill:${c}"/>`;const r=R1;
  switch(t){
    case'box3d':{const d=Math.min(w,h)*.22;return{body:F(`M0 ${d}H${w-d}V${h}H0Z`,base)+F(`M0 ${d}L${d} 0H${w}L${w-d} ${d}Z`,L)+F(`M${w-d} ${d}L${w} 0V${h-d}L${w-d} ${h}Z`,D),extra:'',tb:{x:4,y:d+4,w:w-d-8,h:h-d-8}};}
    case'cyl3d':{const ry=Math.min(h*.14,w*.25);return{body:F(`M0 ${ry}V${h-ry}A${w/2} ${ry} 0 0 0 ${w} ${h-ry}V${ry}Z`,base)+F(`M${r(w*.62)} ${r(ry*1.9)}V${r(h-ry*.1)}A${w/2} ${ry} 0 0 0 ${w} ${h-ry}V${ry}A${w/2} ${ry} 0 0 1 ${r(w*.62)} ${r(ry*1.9)}Z`,D)+`<ellipse cx="${w/2}" cy="${ry}" rx="${w/2}" ry="${ry}" style="fill:${L}"/>`,extra:'',tb:{x:6,y:ry*2+2,w:w-12,h:h-ry*3-4}};}
    case'sphere':{const R=Math.min(w,h)/2;return{body:`<circle cx="${w/2}" cy="${h/2}" r="${r(R)}" style="fill:${base}"/>`+F(`M${r(w/2+R*.2)} ${r(h/2-R*.98)}A${r(R)} ${r(R)} 0 0 1 ${r(w/2+R*.2)} ${r(h/2+R*.98)}A${r(R*.75)} ${r(R)} 0 0 0 ${r(w/2+R*.2)} ${r(h/2-R*.98)}Z`,D)+`<ellipse cx="${r(w/2-R*.35)}" cy="${r(h/2-R*.38)}" rx="${r(R*.32)}" ry="${r(R*.22)}" transform="rotate(-35 ${r(w/2-R*.35)} ${r(h/2-R*.38)})" style="fill:${L};stroke:none;opacity:.85"/>`,extra:`<circle cx="${w/2}" cy="${h/2}" r="${r(R)}" style="fill:none"/>`,tb:{x:w*.2,y:h*.3,w:w*.6,h:h*.4}};}
    case'cone':{const ry=Math.min(h*.12,w*.22);return{body:F(`M${w/2} 0L0 ${h-ry}A${w/2} ${ry} 0 0 0 ${w} ${h-ry}Z`,base)+F(`M${w/2} 0L${r(w*.62)} ${r(h-ry*.05)}A${w/2} ${ry} 0 0 0 ${w} ${h-ry}Z`,D),extra:`<path d="M0 ${r(h-ry)}A${w/2} ${ry} 0 0 1 ${w} ${r(h-ry)}" style="fill:none;opacity:.35"/>`,tb:{x:w*.2,y:h*.5,w:w*.6,h:h*.35}};}
    case'pyramid':{const bx=w*.62;return{body:F(`M${r(w*.45)} 0L0 ${h*.86}L${r(bx)} ${h}Z`,base)+F(`M${r(w*.45)} 0L${r(bx)} ${h}L${w} ${r(h*.78)}Z`,D),extra:'',tb:{x:w*.12,y:h*.55,w:w*.45,h:h*.3}};}
    case'prism':{const d=w*.28;return{body:F(`M0 ${h}L${r((w-d)/2)} 0L${w-d} ${h}Z`,base)+F(`M${r((w-d)/2)} 0H${r((w-d)/2+d)}L${w} ${r(h-h*.1)}L${w-d} ${h}Z`,D),extra:'',tb:{x:w*.12,y:h*.5,w:w*.5,h:h*.4}};}}
  return null;}
const _sm3=shapeMarkup;shapeMarkup=function(t,w,h,st={}){if(['box3d','cyl3d','sphere','cone','pyramid','prism'].includes(t)){const r=solid3d(t,w,h,st);if(r)return r;}return _sm3(t,w,h,st);};
