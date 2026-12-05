/*
 * w_iso3d.js — detailed isometric device models (load balancer, access point, camera, laptop,
 * phone, IoT sensor, container host, Kubernetes, functions, API gateway, queue, bucket, SIEM, IdP,
 * VPN, attacker, malware, building, factory, data centre, cell tower, slab)
 *
 * Each model is a short program over a small drawing kit (boxes, quads on faces, cylinders, lines)
 * in a shared isometric model space, so all models share the same projection, lighting and outline
 * colour. The projection is described in the comment below.
 */
/* ============================== ISOMETRIC 3D MODELS ==============================
   Model space: footprint X,Y in [0,S] (S=w/2), Z up to H=h-S. Screen: sx=S+(X−Y), sy=H+(X+Y)/2−Z.
   Visible faces: top (Z max), "left" (Y max, faces front-left) and "right" (X max, faces front-right). */
// Drawing kit for one block of size w × h in base colour base. Faces are shaded from the base
// colour: top lighter, right darker, left as is; outlines are a darker shade. box() returns face
// mappers (left / right / top, each taking u, v in 0…1) so details can be placed on a face without
// recomputing the projection. out() returns the accumulated SVG.
function isoKit(w,h,base){const S=w/2,H=Math.max(6,h-S);const P=(x,y,z)=>[S+(x-y),H+(x+y)/2-z];const pt=a=>`${R1(a[0])} ${R1(a[1])}`;
  const ol=shade(base,-.5),L=c=>shade(c,.3),D=c=>shade(c,-.24);let m='';
  const poly=(pts,fill,extra='')=>{m+=`<path d="M${pts.map(pt).join('L')}Z" style="fill:${fill};stroke:${ol};stroke-width:1;stroke-linejoin:round${extra}"/>`;};
  const line=(pts,c=ol,sw=1.2,o=1)=>{m+=`<path d="M${pts.map(pt).join('L')}" style="fill:none;stroke:${c};stroke-width:${sw};stroke-linecap:round;stroke-linejoin:round;opacity:${o}"/>`;};
  const box=(x,y,z,dx,dy,dz,c=base)=>{poly([P(x,y+dy,z),P(x+dx,y+dy,z),P(x+dx,y+dy,z+dz),P(x,y+dy,z+dz)],c);poly([P(x+dx,y,z),P(x+dx,y+dy,z),P(x+dx,y+dy,z+dz),P(x+dx,y,z+dz)],D(c));poly([P(x,y,z+dz),P(x+dx,y,z+dz),P(x+dx,y+dy,z+dz),P(x,y+dy,z+dz)],L(c));
    return{left:(u,v)=>P(x+u*dx,y+dy,z+v*dz),right:(u,v)=>P(x+dx,y+u*dy,z+v*dz),top:(u,v)=>P(x+u*dx,y+v*dy,z+dz)};};
  const quad=(f,u0,v0,u1,v1,c,extra)=>poly([f(u0,v0),f(u1,v0),f(u1,v1),f(u0,v1)],c,extra);
  const cyl=(cx,cy,z,r,hh,c=base,topc)=>{const[bx,by]=P(cx,cy,z),[,ty]=P(cx,cy,z+hh);const rx=r*1.414,ry=r*.707;
    m+=`<path d="M${R1(bx-rx)} ${R1(by)}V${R1(ty)}A${R1(rx)} ${R1(ry)} 0 0 0 ${R1(bx+rx)} ${R1(ty)}V${R1(by)}A${R1(rx)} ${R1(ry)} 0 0 1 ${R1(bx-rx)} ${R1(by)}Z" style="fill:${c};stroke:${ol};stroke-width:1"/>`;
    m+=`<path d="M${R1(bx)} ${R1(ty+ry)}V${R1(by+ry)}A${R1(rx)} ${R1(ry)} 0 0 0 ${R1(bx+rx)} ${R1(by)}V${R1(ty)}A${R1(rx)} ${R1(ry)} 0 0 1 ${R1(bx)} ${R1(ty+ry)}Z" style="fill:${D(c)};stroke:none"/>`;
    m+=`<ellipse cx="${R1(bx)}" cy="${R1(ty)}" rx="${R1(rx)}" ry="${R1(ry)}" style="fill:${topc||L(c)};stroke:${ol};stroke-width:1"/>`;return{cx:bx,ty,rx,ry};};
  const ell=(cx,cy,z,r,c,sw)=>{const[x,y]=P(cx,cy,z);m+=`<ellipse cx="${R1(x)}" cy="${R1(y)}" rx="${R1(r*1.414)}" ry="${R1(r*.707)}" style="fill:${c||'none'};stroke:${ol};stroke-width:${sw||1}"/>`;};
  const sphere=(cx,cy,z,r,c=base)=>{const[x,y]=P(cx,cy,z+r);m+=`<circle cx="${R1(x)}" cy="${R1(y)}" r="${R1(r*1.12)}" style="fill:${c};stroke:${ol};stroke-width:1"/><path d="M${R1(x+r*.3)} ${R1(y-r*1.08)}A${R1(r*1.12)} ${R1(r*1.12)} 0 0 1 ${R1(x+r*.3)} ${R1(y+r*1.08)}A${R1(r*.8)} ${R1(r*1.12)} 0 0 0 ${R1(x+r*.3)} ${R1(y-r*1.08)}Z" style="fill:${D(c)};stroke:none"/><ellipse cx="${R1(x-r*.38)}" cy="${R1(y-r*.4)}" rx="${R1(r*.3)}" ry="${R1(r*.2)}" style="fill:${L(L(c))};opacity:.8"/>`;return[x,y];};
  return{S,H,P,poly,line,box,quad,cyl,ell,sphere,L,D,ol,out:()=>m,add:s=>{m+=s;}};}
// Screen and glow colours shared by the models with displays.
const SCREEN='#0f2a44',GLOW='#38bdf8';
// type -> model function (k = the kit, c = base colour).
const ISO_MODELS={
  m_lb(k,c){const{S,H}=k;const b=k.box(S*.08,S*.12,0,S*.84,S*.76,Math.min(H*.85,S*.3),c);k.line([b.top(.2,.35),b.top(.55,.35)],'#fff',1.8);k.line([b.top(.48,.25),b.top(.58,.35),b.top(.48,.45)],'#fff',1.8);
    k.line([b.top(.2,.65),b.top(.8,.65)],'#fff',1.8);k.line([b.top(.72,.55),b.top(.82,.65),b.top(.72,.75)],'#fff',1.8);for(let i=0;i<5;i++)k.quad(b.left,.1+i*.16,.35,.2+i*.16,.65,'#0f172a');},
  m_ap(k,c){const{S}=k;const t=k.cyl(S*.5,S*.5,0,S*.36,S*.12,c);k.ell(S*.5,S*.5,S*.12,S*.12,'none',1.2);const[x,y]=k.P(S*.5,S*.5,S*.12);k.add(`<circle cx="${R1(x)}" cy="${R1(y)}" r="2.5" style="fill:#23a06f"/>`);
    k.line([k.P(S*.2,S*.25,S*.1),k.P(S*.2,S*.25,S*.45)],k.ol,2);k.line([k.P(S*.8,S*.25,S*.1),k.P(S*.8,S*.25,S*.45)],k.ol,2);},
  m_camera(k,c){const{S,H}=k;k.box(S*.15,S*.1,0,S*.25,S*.25,S*.1,'#94a3b8');k.box(S*.24,S*.18,S*.1,S*.08,S*.08,H*.45,'#94a3b8');const b=k.box(S*.15,S*.2,H*.45,S*.45,S*.65,H*.4,c);k.quad(b.left,.18,.15,.82,.85,'#1e293b');k.quad(b.left,.32,.3,.68,.7,'#38bdf8',';opacity:.7');k.poly([b.top(-.05,.95),b.top(1.05,.95),b.top(1.05,1.15),b.top(-.05,1.15)],k.D(c));},
  m_laptop(k,c){const{S,H}=k;const base=k.box(S*.1,S*.28,0,S*.8,S*.62,S*.06,c);for(let r=0;r<3;r++)k.line([base.top(.12,.25+r*.18),base.top(.88,.25+r*.18)],k.ol,.8,.5);k.quad(base.top,.35,.78,.65,.92,k.D(c));
    const scr=k.box(S*.1,S*.2,S*.06,S*.8,S*.06,Math.min(H*.9,S*.62),c);k.quad(scr.left,.06,.08,.94,.92,SCREEN);k.quad(scr.left,.1,.55,.5,.85,GLOW,';opacity:.35');},
  m_phone(k,c){const{S,H}=k;const b=k.box(S*.3,S*.45,0,S*.42,S*.1,Math.min(H*.95,S*.85),c);k.quad(b.left,.08,.06,.92,.9,SCREEN);k.quad(b.left,.15,.55,.85,.8,GLOW,';opacity:.35');const[x,y]=b.left(.5,.95);k.add(`<circle cx="${R1(x)}" cy="${R1(y)}" r="1.6" style="fill:#94a3b8"/>`);},
  m_iot(k,c){const{S,H}=k;k.cyl(S*.5,S*.55,0,S*.32,S*.16,c);k.line([k.P(S*.65,S*.4,S*.16),k.P(S*.65,S*.4,Math.min(H*.95,S*.6))],k.ol,2);const[x,y]=k.P(S*.65,S*.4,Math.min(H*.95,S*.6));k.add(`<circle cx="${R1(x)}" cy="${R1(y)}" r="3" style="fill:#23a06f;stroke:${k.ol}"/>`);const[lx,ly]=k.P(S*.45,S*.6,S*.16);k.add(`<circle cx="${R1(lx)}" cy="${R1(ly)}" r="2.2" style="fill:#fde047"/>`);},
  m_container(k,c){const{S,H}=k;const hh=Math.min(H/2,S*.32);const rib=(b)=>{for(let i=1;i<9;i++)k.line([b.left(i/9,.1),b.left(i/9,.9)],k.ol,.7,.55);for(let i=1;i<4;i++)k.line([b.right(i/4,.1),b.right(i/4,.9)],k.ol,.7,.55);};
    rib(k.box(S*.05,S*.05,0,S*.9,S*.42,hh,c));rib(k.box(S*.05,S*.52,0,S*.9,S*.42,hh,shade(c,.18)));rib(k.box(S*.05,S*.28,hh,S*.9,S*.42,hh,shade(c,-.1)));},
  m_k8s(k,c){const{S,H}=k;const z=Math.min(H*.5,S*.4);const cube=(x,y)=>{const b=k.box(x,y,0,S*.34,S*.34,z,c);const cc=b.top(.5,.5);let d='';for(let i=0;i<7;i++){const a=i/7*Math.PI*2;d+=(i?'L':'M')+R1(cc[0]+Math.cos(a)*7)+' '+R1(cc[1]+Math.sin(a)*3.5);}k.add(`<path d="${d}Z" style="fill:none;stroke:#fff;stroke-width:1.4"/>`);};
    cube(S*.33,S*.05);cube(S*.05,S*.6);cube(S*.6,S*.6);},
  m_fn(k,c){const{S,H}=k;const t=k.cyl(S*.5,S*.5,0,S*.38,Math.min(H*.8,S*.45),c);k.add(`<path d="M${R1(t.cx-t.rx*.35)} ${R1(t.ty-t.ry*.6)}L${R1(t.cx-t.rx*.1)} ${R1(t.ty-t.ry*.6)}L${R1(t.cx+t.rx*.35)} ${R1(t.ty+t.ry*.6)}M${R1(t.cx+t.rx*.02)} ${R1(t.ty-t.ry*.05)}L${R1(t.cx-t.rx*.35)} ${R1(t.ty+t.ry*.6)}" style="fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round"/>`);},
  m_apigw(k,c){const{S,H}=k;const hh=Math.min(H*.8,S*.7);k.box(S*.08,S*.35,0,S*.18,S*.3,hh,c);k.box(S*.74,S*.35,0,S*.18,S*.3,hh,c);const b=k.box(S*.02,S*.3,hh,S*.96,S*.4,Math.min(H*.18,S*.16),k.D(c));
    k.line([k.P(S*.3,S*.66,hh*.45),k.P(S*.66,S*.66,hh*.45)],k.ol,2);k.line([k.P(S*.58,S*.66,hh*.6),k.P(S*.68,S*.66,hh*.45),k.P(S*.58,S*.66,hh*.3)],k.ol,2);},
  m_queue(k,c){const{S,H}=k;const z=Math.min(H*.85,S*.26);for(let i=0;i<4;i++)k.box(S*(.04+i*.24),S*.38,0,S*.18,S*.24,z,i===3?shade(c,.25):c);k.line([k.P(S*.02,S*.75,z*.5),k.P(S*.98,S*.75,z*.5)],k.ol,1.4,.8);k.line([k.P(S*.9,S*.7,z*.7),k.P(S*.98,S*.75,z*.5),k.P(S*.9,S*.8,z*.3)],k.ol,1.4,.8);},
  m_bucket(k,c){const{S,H}=k;const hh=Math.min(H*.85,S*.62),r0=S*.26,r1=S*.38;const[bx,by]=k.P(S*.5,S*.5,0),[,ty]=k.P(S*.5,S*.5,hh);
    k.add(`<path d="M${R1(bx-r1*1.414)} ${R1(ty)}L${R1(bx-r0*1.414)} ${R1(by)}A${R1(r0*1.414)} ${R1(r0*.707)} 0 0 0 ${R1(bx+r0*1.414)} ${R1(by)}L${R1(bx+r1*1.414)} ${R1(ty)}Z" style="fill:${c};stroke:${k.ol}"/><path d="M${R1(bx)} ${R1(ty+r1*.707)}L${R1(bx)} ${R1(by+r0*.707)}A${R1(r0*1.414)} ${R1(r0*.707)} 0 0 0 ${R1(bx+r0*1.414)} ${R1(by)}L${R1(bx+r1*1.414)} ${R1(ty)}Z" style="fill:${k.D(c)}"/>`);
    k.ell(S*.5,S*.5,hh,r1,shade(c,-.45));k.ell(S*.5,S*.5,hh*.98,r1*.82,shade(c,-.3),.6);k.line([k.P(S*.5-r1*.9,S*.5,hh*.55),k.P(S*.5,S*.5+r1*.9,hh*.55)],'#fff',1.4,.6);},
  m_siem(k,c){const{S,H}=k;k.box(S*.3,S*.45,0,S*.4,S*.3,S*.04,'#94a3b8');k.box(S*.46,S*.52,S*.04,S*.08,S*.08,H*.25,'#94a3b8');const b=k.box(S*.06,S*.48,H*.22,S*.88,S*.07,Math.min(H*.76,S*.6),c);k.quad(b.left,.05,.08,.95,.92,SCREEN);
    k.line([b.left(.12,.3),b.left(.3,.55),b.left(.45,.42),b.left(.62,.7),b.left(.85,.6)],'#f472b6',1.6);[.2,.35,.5,.65,.8].forEach((u,i)=>k.line([b.left(u,.15),b.left(u,.15+.05*(i%3+1))],GLOW,2.4));},
  m_idp(k,c){const{S,H}=k;const b=k.box(S*.24,S*.5,0,S*.52,S*.06,Math.min(H*.95,S*.72),'#f8fafc');k.quad(b.left,0,.82,1,1,c);const[x,y]=b.left(.32,.55);k.add(`<circle cx="${R1(x)}" cy="${R1(y)}" r="${R1(S*.08)}" style="fill:${c};stroke:${k.ol}"/>`);k.line([b.left(.55,.62),b.left(.88,.62)],k.ol,1.4);k.line([b.left(.55,.46),b.left(.8,.46)],k.ol,1.4);k.line([b.left(.1,.2),b.left(.9,.2)],k.ol,1,.5);k.line([b.left(.5,1),b.left(.5,1.25)],c,2);},
  m_vpn(k,c){const{S,H}=k;const hh=Math.min(H*.5,S*.3);const b=k.box(S*.08,S*.15,0,S*.84,S*.7,hh,c);for(let i=0;i<4;i++)k.quad(b.left,.12+i*.2,.4,.22+i*.2,.65,'#0f172a');const[x,y]=k.P(S*.5,S*.5,hh);
    k.add(`<path d="M${R1(x-7)} ${R1(y-8)}V${R1(y-14)}a7 7 0 0 1 14 0V${R1(y-8)}" style="fill:none;stroke:#fde047;stroke-width:2.4"/><rect x="${R1(x-10)}" y="${R1(y-9)}" width="20" height="13" rx="2" style="fill:#fde047;stroke:${k.ol}"/>`);},
  m_attacker(k,c){const{S,H}=k;const legs=H*.42;k.cyl(S*.5,S*.5,0,S*.36,legs,'#1e293b');k.cyl(S*.5,S*.5,legs,S*.42,H*.3,c);const[hx,hy]=k.sphere(S*.5,S*.5,legs+H*.3,S*.3,shade(c,-.35));k.add(`<path d="M${R1(hx-S*.36)} ${R1(hy+S*.1)}Q${R1(hx)} ${R1(hy-S*.62)} ${R1(hx+S*.36)} ${R1(hy+S*.1)}" style="fill:none;stroke:${c};stroke-width:4;stroke-linecap:round"/><rect x="${R1(hx-S*.16)}" y="${R1(hy-2)}" width="${R1(S*.32)}" height="4" rx="2" style="fill:#fde047"/>`);},
  m_malware(k,c){const{S,H}=k;const r=Math.min(S*.32,H*.4);const[x,y]=k.P(S*.5,S*.5,r+4);for(let i=0;i<10;i++){const a=i/10*Math.PI*2;const x1=x+Math.cos(a)*r*1.1,y1=y+Math.sin(a)*r*1.1,x2=x+Math.cos(a)*r*1.55,y2=y+Math.sin(a)*r*1.55;k.add(`<path d="M${R1(x1)} ${R1(y1)}L${R1(x2)} ${R1(y2)}" style="stroke:${k.ol};stroke-width:1.6"/><circle cx="${R1(x2)}" cy="${R1(y2)}" r="2.6" style="fill:${k.L(c)};stroke:${k.ol}"/>`);}
    k.sphere(S*.5,S*.5,4,r,c);k.add(`<circle cx="${R1(x-r*.3)}" cy="${R1(y-r*.05)}" r="${R1(r*.14)}" style="fill:#0f172a"/><circle cx="${R1(x+r*.3)}" cy="${R1(y-r*.05)}" r="${R1(r*.14)}" style="fill:#0f172a"/>`);},
  m_building(k,c){const{S,H}=k;const b=k.box(S*.15,S*.15,0,S*.7,S*.7,H*.96,c);const rows=Math.min(40,Math.max(3,Math.floor(H/16)));for(let r=0;r<rows;r++)for(let i=0;i<3;i++){k.quad(b.left,.12+i*.28,.08+r/rows*.86,.3+i*.28,.08+r/rows*.86+.5/rows,'#bae6fd',';opacity:.85');k.quad(b.right,.12+i*.28,.08+r/rows*.86,.3+i*.28,.08+r/rows*.86+.5/rows,'#7dd3fc',';opacity:.6');}
    k.quad(b.left,.4,0,.6,.1,'#334155');},
  m_factory(k,c){const{S,H}=k;const hh=Math.min(H*.45,S*.35);k.cyl(S*.22,S*.2,0,S*.1,Math.min(H*.98,S*.95),'#94a3b8');const b=k.box(S*.05,S*.3,0,S*.9,S*.65,hh,c);for(let i=0;i<3;i++){const x0=S*.05+i*S*.3;k.poly([k.P(x0,S*.3,hh),k.P(x0+S*.3,S*.3,hh),k.P(x0+S*.3,S*.95,hh),k.P(x0,S*.95,hh),k.P(x0,S*.95,hh+S*.18),k.P(x0,S*.3,hh+S*.18)],k.L(c));
      k.poly([k.P(x0,S*.95,hh),k.P(x0+S*.3,S*.95,hh),k.P(x0,S*.95,hh+S*.18)],c);}for(let i=0;i<4;i++)k.quad(b.left,.08+i*.24,.3,.2+i*.24,.6,'#bae6fd',';opacity:.8');k.quad(b.right,.3,0,.7,.55,'#334155');},
  m_dc(k,c){const{S,H}=k;const hh=Math.min(H*.95,S*.9);for(let i=0;i<3;i++){const b=k.box(S*(.04+i*.32),S*.3,0,S*.26,S*.55,hh,c);for(let u=0;u<6;u++){k.quad(b.left,.1,.08+u*.15,.9,.18+u*.15,'#1e293b');const[x,y]=b.left(.8,.13+u*.15);k.add(`<circle cx="${R1(x)}" cy="${R1(y)}" r="1.3" style="fill:${u%2?'#45c08a':'#38bdf8'}"/>`);}}},
  m_tower(k,c){const{S,H}=k;const b=k.box(S*.25,S*.15,0,S*.5,S*.7,H*.95,c);k.quad(b.left,.12,.72,.88,.82,'#0f172a');k.quad(b.left,.12,.6,.88,.68,'#0f172a');const[x,y]=b.left(.5,.9);k.add(`<circle cx="${R1(x)}" cy="${R1(y)}" r="2.6" style="fill:#38bdf8;stroke:${k.ol}"/>`);for(let i=0;i<6;i++)k.line([b.right(.15+i*.12,.2),b.right(.15+i*.12,.45)],k.ol,.8,.6);},
  m_slab(k,c){const{S,H}=k;const b=k.box(S*.04,S*.2,0,S*.92,S*.6,Math.min(H*.8,S*.18),c);for(let i=0;i<8;i++)k.quad(b.left,.06+i*.105,.3,.13+i*.105,.75,'#0f172a');[.88,.93].forEach((u,i)=>{const[x,y]=b.left(u,.55);k.add(`<circle cx="${R1(x)}" cy="${R1(y)}" r="1.4" style="fill:${i?'#fde047':'#45c08a'}"/>`);});}};
// Isometric blocks whose type has a model here are drawn by it; any other type falls back to the
// generic block in d_core.js.
const _isoM0=isoMarkup;isoMarkup=function(n){const f=ISO_MODELS[n.type];if(!f)return _isoM0(n);const base=/^#[0-9a-f]{6}$/i.test(n.style.fill||'')?n.style.fill:'#94a3b8';const k=isoKit(n.w,n.h,base);f(k,base);return k.out();};
