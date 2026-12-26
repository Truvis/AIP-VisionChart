/*
 * hl_pics.js: takes out of a picture what it says besides what it shows, before a diagram is shared
 *
 * A drawing saved by an editor names its file, the folder it was exported to and its layers; a photo names the
 * camera, the place and often the person. "Hide before sharing" (hl_board.js) leaves out most pictures anyway,
 * and sends every other one through cleanPic(). The picture has to look the same afterwards.
 */
/* ---------- bytes ---------- */
// What a data: URI holds, or null when it cannot be read.
function picBytes(src){try{const i=src.indexOf(','),b=decodeURIComponent(src.slice(i+1));return/;base64/i.test(src.slice(0,i))||/^[A-Za-z0-9+/=\s]+$/.test(b)?Uint8Array.from(atob(b.replace(/\s+/g,'')),c=>c.charCodeAt(0)):new TextEncoder().encode(b);}catch(_){return null;}}
const picJoin=L=>{const o=new Uint8Array(L.reduce((n,x)=>n+x.length,0));let i=0;for(const x of L){o.set(x,i);i+=x.length;}return o;},ascii=(b,i,n)=>String.fromCharCode.apply(null,b.subarray(i,i+n));
// The text of an SVG file, in the encoding it names. Read as UTF-8, a UTF-16 file would look as if it had no words in it.
function svgText(src){const b=picBytes(src);if(!b)return null;const head=ascii(b,0,200),enc=b[0]===0xFF&&b[1]===0xFE||b[1]===0&&b[0]?'utf-16le':b[0]===0xFE&&b[1]===0xFF||b[0]===0&&b[1]?'utf-16be':(/^[^>]*encoding\s*=\s*["']([\w-]+)/.exec(head)||[])[1]||'utf-8';
  try{return new TextDecoder(enc).decode(b);}catch(_){return null;}}

/* ---------- photos and bitmaps ---------- */
// Which way up a photo is shown stands in the same block as the camera and the place. Only that number is kept.
function exifTurn(b,t){const le=b[t]===0x49,u=(i,n)=>{let v=0;for(let k=0;k<n;k++)v=v*256+(b[t+i+(le?n-1-k:k)]||0);return v;};if(!(le||b[t]===0x4D))return 1;const d=u(4,4);for(let i=0,n=Math.min(u(d,2),512);i<n;i++)if(u(d+2+i*12,2)===0x112){const v=u(d+10+i*12,2);return v>=1&&v<=8?v:1;}return 1;}
const exifOnly=turn=>new Uint8Array([0x4D,0x4D,0,0x2A,0,0,0,8,0,1,1,0x12,0,3,0,0,0,1,0,turn,0,0,0,0,0,0]);
// Each of these returns null for a damaged file, and the bytes themselves when there was nothing to take out.
function cleanJpeg(b){const out=[b.subarray(0,2)];let i=2,turn=1,cut=false,done=false;
  while(i<b.length&&!done){const m=b[i+1];if(b[i]!==0xFF||m===0xFF){cut=cut||b[i]!==0xFF;i++;continue;}   // stray bytes between two blocks are skipped, as browsers do
    if(m===0xD9){out.push(b.subarray(i,i+2));cut=cut||i+2<b.length;done=true;break;}   // behind the end some phones store a second picture or a film
    if(m===1||m>=0xD0&&m<=0xD7){out.push(b.subarray(i,i+2));i+=2;continue;}
    const len=b[i+2]*256+b[i+3];if(!(len>=2)||i+2+len>b.length)return null;let e=i+2+len;const id=ascii(b,i+4,14);
    if(m===0xE0&&/^JFIF\0/.test(id)&&len>=16){if(len>16){cut=true;out.push(new Uint8Array([0xFF,0xE0,0,16,...b.subarray(i+4,i+16),0,0]));}else out.push(b.subarray(i,e));}   // without its thumbnail
    else if(m===0xE2&&/^ICC_PROFILE/.test(id)||m===0xEE&&/^Adobe/.test(id))out.push(b.subarray(i,e));
    else if(m>=0xE0&&m<=0xEF||m===0xFE){cut=true;if(m===0xE1&&/^Exif\0/.test(id))turn=exifTurn(b,i+10);}
    else{if(m===0xDA)while(e<b.length&&!(b[e]===0xFF&&b[e+1]>0&&b[e+1]<0xFF&&!(b[e+1]>=0xD0&&b[e+1]<=0xD7)))e++;out.push(b.subarray(i,e));}
    i=e;}
  if(cut&&turn>1)out.splice(1,0,new Uint8Array([0xFF,0xE1,0,34]),new Uint8Array([69,120,105,102,0,0]),exifOnly(turn));return cut?picJoin(out):b;}
const PNG_KEEP=new Set('IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP cICP mDCV cLLI sBIT bKGD pHYs acTL fcTL fdAT'.split(' '));
function pngChunk(type,data){const b=new Uint8Array(12+data.length),v=new DataView(b.buffer);v.setUint32(0,data.length);for(let i=0;i<4;i++)b[4+i]=type.charCodeAt(i);b.set(data,8);v.setUint32(8+data.length,crc32(b.subarray(4,8+data.length)));return b;}
function cleanPng(b){const out=[b.subarray(0,8)],v=new DataView(b.buffer,b.byteOffset,b.length);let i=8,cut=false;
  while(i+12<=b.length){const n=v.getUint32(i),t=ascii(b,i+4,4),e=i+12+n;if(e>b.length)return null;
    if(PNG_KEEP.has(t))out.push(b.subarray(i,e));else{cut=true;const turn=t==='eXIf'?exifTurn(b,i+8):1;if(turn>1)out.push(pngChunk('eXIf',exifOnly(turn)));}
    i=e;if(t==='IEND')break;}
  return cut||i<b.length?picJoin(out):b;}
function cleanGif(b){let i=13+(b[10]&128?3*(2<<(b[10]&7)):0),cut=false;const out=[b.subarray(0,i)],blocks=j=>{while(b[j])j+=b[j]+1;return j+1;};
  while(i<b.length){let e;const t=b[i];if(t===0x3B){out.push(b.subarray(i,i+1));cut=cut||i+1<b.length;return cut?picJoin(out):b;}
    if(t===0x21){e=blocks(i+2);if(b[i+1]===0xF9||b[i+1]===0xFF&&/^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(ascii(b,i+3,11)))out.push(b.subarray(i,e));else cut=true;}
    else if(t===0x2C){e=blocks(i+11+(b[i+9]&128?3*(2<<(b[i+9]&7)):0));out.push(b.subarray(i,e));}else return null;
    if(e>b.length)return null;i=e;}
  return cut?picJoin(out):b;}
function cleanWebp(b){const v=new DataView(b.buffer,b.byteOffset,b.length),out=[];let i=12,cut=false,turn=1;const end=Math.min(b.length,8+v.getUint32(4,true));
  while(i+8<=end){const n=v.getUint32(i+4,true),t=ascii(b,i,4),e=i+8+n+(n&1);if(i+8+n>b.length)return null;
    if(/^(VP8 |VP8L|VP8X|ALPH|ANIM|ANMF|ICCP)$/.test(t))out.push(b.slice(i,Math.min(e,b.length)));else{cut=true;if(t==='EXIF')turn=exifTurn(b,i+8+(ascii(b,i+8,4)==='Exif'?6:0));}i=e;}
  if(!cut&&end===b.length)return b;if(turn>1)out.push(new Uint8Array([69,88,73,70,26,0,0,0]),exifOnly(turn));
  if(out[0]&&ascii(out[0],0,4)==='VP8X')out[0][8]=out[0][8]&~12|(turn>1?8:0);const body=picJoin(out),head=b.slice(0,12);new DataView(head.buffer).setUint32(4,4+body.length,true);return picJoin([head,body]);}

// AVIF keeps such texts as items of their own beside the picture. Its parts are found by their place in the file, so nothing is cut out: the
// texts are written over with zeros. Which way up it is shown does not stand there.
function cleanAvif(b){const v=new DataView(b.buffer,b.byteOffset,b.length),num=(i,n)=>{let x=0;for(let k=0;k<n;k++)x=x*256+v.getUint8(i+k);return x;},boxes=(i,end)=>{const m={};while(i+8<=end){let n=num(i,4),h=8;if(n===1){n=num(i+8,8);h=16;}if(!n)n=end-i;if(n<h||i+n>end)throw 0;const t=ascii(b,i+4,4);(m[t]=m[t]||[]).push([i+h,i+n]);i+=n;}return m;};
  const meta=boxes(0,b.length).meta;if(!meta)return b;const M=boxes(meta[0][0]+4,meta[0][1]),drop=new Set(),inf=M.iinf&&M.iinf[0],loc=M.iloc&&M.iloc[0];if(!inf||!loc)return b;
  for(const[i]of boxes(inf[0]+(b[inf[0]]?8:6),inf[1]).infe||[]){const k=b[i]>2?4:2;if(/^(Exif|mime|uri )$/.test(ascii(b,i+6+k,4)))drop.add(num(i+4,k));}
  if(!drop.size)return b;const out=b.slice(),ver=b[loc[0]],so=b[loc[0]+4]>>4,sl=b[loc[0]+4]&15,sb=b[loc[0]+5]>>4,si=ver?b[loc[0]+5]&15:0,wide=ver>1?4:2;let i=loc[0]+6,n=num(i,wide);i+=wide;
  while(n--){const id=num(i,wide);i+=wide;let how=0;if(ver){how=num(i,2)&15;i+=2;}i+=2;const base=num(i,sb);i+=sb;let e=num(i,2);i+=2;while(e--){i+=si;const at=num(i,so),len=num(i+so,sl);i+=so+sl;if(!drop.has(id))continue;const a=base+at+(how===1&&M.idat?M.idat[0][0]:0);if(how>1||a+len>b.length)throw 0;out.fill(0,a,len?a+len:b.length);}}
  return out;}

/* ---------- SVG drawings ---------- */
const NS_SVG='http://www.w3.org/2000/svg',NS_XLINK='http://www.w3.org/1999/xlink',NS_XML='http://www.w3.org/XML/1998/namespace',NS_XMLNS='http://www.w3.org/2000/xmlns/',NS_IN=new Set([NS_SVG,NS_XLINK,'http://www.w3.org/1999/xhtml','http://www.w3.org/1998/Math/MathML']);
// Attributes that change the picture. Any other one is a remark of the program that wrote the file (data-name, inkscape:label…).
const SVG_ATTR=new Set(('id class style transform transform-origin transform-box x y x1 y1 x2 y2 cx cy r rx ry fx fy fr d points width height viewBox preserveAspectRatio pathLength href version '+
  'fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset paint-order vector-effect opacity color display visibility overflow clip clip-path clip-rule mask mask-type filter cursor isolation mix-blend-mode '+
  'color-interpolation color-interpolation-filters color-profile color-rendering shape-rendering text-rendering image-rendering enable-background marker marker-start marker-mid marker-end markerWidth markerHeight markerUnits refX refY orient '+
  'gradientUnits gradientTransform spreadMethod offset stop-color stop-opacity solid-color solid-opacity patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits '+
  'filterUnits primitiveUnits filterRes in in2 result type values mode operator k1 k2 k3 k4 stdDeviation edgeMode dx dy surfaceScale diffuseConstant specularConstant specularExponent limitingConeAngle kernelMatrix kernelUnitLength order divisor bias targetX targetY preserveAlpha baseFrequency numOctaves seed stitchTiles scale xChannelSelector yChannelSelector radius azimuth elevation z pointsAtX pointsAtY pointsAtZ flood-color flood-opacity lighting-color tableValues slope intercept amplitude exponent '+
  'font font-family font-size font-size-adjust font-stretch font-style font-variant font-weight font-feature-settings letter-spacing word-spacing text-anchor text-decoration dominant-baseline alignment-baseline baseline-shift glyph-orientation-vertical glyph-orientation-horizontal kerning direction unicode-bidi writing-mode textLength lengthAdjust startOffset method spacing side rotate inline-size white-space line-height '+
  'attributeName attributeType begin dur end min max restart repeatCount repeatDur from to by calcMode keyTimes keySplines keyPoints additive accumulate path origin requiredFeatures requiredExtensions systemLanguage lang media').split(' '));
// A style sheet that finds shapes by other means than plain names (.a, #b) would lose them when names and attributes go. Such a picture
// counts as one with words: it is left out, and someone who keeps it gets it with its names.
const cssOdd=t=>/[\\[]/.test(t.replace(/\/\*[\s\S]*?\*\//g,'').replace(/"[^"]*"|'[^']*'|url\([^)]*\)/g,''));
// The names given to parts of a drawing ("payroll-prod-01") become i1, i2… wherever they are used, unless all of them are short ones.
function svgRename(all,styles){const plain=/^[a-z]{0,2}\d*$/i,classes=e=>(e.getAttribute('class')||'').split(/\s+/).filter(Boolean),ids=[...new Set(all.map(e=>e.getAttribute('id')).filter(Boolean))],cls=[...new Set(all.flatMap(classes))],res=[...new Set(all.map(e=>e.getAttribute('result')).filter(Boolean))];
  const map=(L,k)=>new Map(L.every(x=>plain.test(x))?[]:L.map((x,i)=>[x,k+(i+1)])),I=map(ids,'i'),C=map(cls,'c'),F=map(res,'f');if(!I.size&&!C.size&&!F.size)return false;
  const ref=x=>{let q=x;try{q=decodeURIComponent(x);}catch(_){}return I.get(x)||I.get(q)||x;},url=v=>v.replace(/url\(\s*(["']?)#([^"')]+)\1\s*\)/g,(m0,q,x)=>`url(#${ref(x.trim())})`);
  for(const e of all)for(const a of[...e.attributes]){let v=a.value;if(a.name==='id')v=I.get(v)||v;else if(a.name==='class')v=classes(e).map(x=>C.get(x)||x).join(' ');else if(a.localName==='href'&&v[0]==='#')v='#'+ref(v.slice(1));else if(/^(result|in|in2)$/.test(a.name))v=F.get(v)||v;
      else if(/^(begin|end)$/.test(a.name))v=v.replace(/([^\s;.]+)(?=\.[a-z])/gi,x=>I.get(x)||x);else if(v.includes('url('))v=url(v);if(v!==a.value)a.value=v;}
  for(const s of styles)s.textContent=url(s.textContent).replace(/[^{};]+(?=\{)/g,t=>t.replace(/([.#])(-?[_a-z\u0080-\uffff][\w\-\u0080-\uffff]*)/gi,(m0,k,x)=>k+((k==='.'?C:I).get(x)||x)));return true;}
// Without comments, descriptions, remarks of the editor, names of parts and paths to files. null: it cannot be read.
function cleanSvg(text){const D=new DOMParser().parseFromString(text,'image/svg+xml'),R=D.documentElement;if(!R||R.localName!=='svg'||R.namespaceURI!==NS_SVG||D.getElementsByTagName('parsererror').length)return null;
  const odd=[...R.getElementsByTagName('*')].some(e=>e.localName==='style'&&cssOdd(e.textContent));let cut=D.childNodes.length>1;const drop=[],all=[],styles=[],W=D.createTreeWalker(R,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_COMMENT|NodeFilter.SHOW_PROCESSING_INSTRUCTION);
  for(let n=R;n;n=W.nextNode()){if(n.nodeType!==1||!NS_IN.has(n.namespaceURI)||n.namespaceURI===NS_SVG&&/^(metadata|title|desc|script)$/.test(n.localName))drop.push(n);else all.push(n);}
  for(const n of drop){cut=true;if(n.parentNode)n.parentNode.removeChild(n);}
  for(const e of all){if(e.localName==='style'){styles.push(e);const t=e.textContent,u=t.replace(/\/\*[\s\S]*?\*\//g,'').replace(/@import[^;]*;?/gi,'').replace(/url\(\s*(?!["']?(?:#|data:))[^)]*\)/gi,'url(#none)');if(u!==t){cut=true;e.textContent=u;}}
    if(e.namespaceURI!==NS_SVG)continue;   // text in HTML inside a drawing is part of the picture
    for(const a of[...e.attributes]){const ns=a.namespaceURI,href=a.localName==='href'&&(!ns||ns===NS_XLINK);let keep=ns===NS_XMLNS?a.name==='xmlns'||NS_IN.has(a.value):ns===NS_XML?a.localName==='space'||a.localName==='lang':href||!ns&&(odd||SVG_ATTR.has(a.name)),v=a.value;
      if(keep&&href&&v[0]!=='#'){if(/^data:image\//i.test(v))v=cleanPic(v);else keep=false;}   // a picture never loads a file from somewhere else
      if(keep&&(!ns||href)&&!/^data:/i.test(v)){v=v.replace(/url\(\s*(?!["']?(?:#|data:))[^)]*\)/gi,'url(#none)');if(a.name==='style')v=v.replace(/(^|;)\s*-(?:inkscape|sodipodi)-[^;]*/gi,'$1');}
      if(!keep||v!==a.value){cut=true;if(keep)a.value=v;else e.removeAttributeNode(a);}}}
  if(!odd&&svgRename(all,styles))cut=true;return cut?new XMLSerializer().serializeToString(R):text;}

/* ---------- any picture ---------- */
// A picture as a data: URI without anything that cannot be seen; the same string when there was nothing of the kind, and '' for a damaged
// one, which then counts as hidden. The colour profile stays, or the colours would change. BMP and ICO have no such blocks.
const _pics=new Map();
function cleanPic(src){if(_pics.has(src))return _pics.get(src);const b=picBytes(src),m=b?ascii(b,0,12):'',mime=(/^data:([^;,]*)/i.exec(src)||[])[1]||'image/png';let out='';
  const bytes=f=>{const r=f(b);return!r?'':r===b?src:`data:${mime};base64,${b64(r)}`;};
  try{if(!b)out='';else if(m.startsWith('\xff\xd8'))out=bytes(cleanJpeg);else if(m.startsWith('\x89PNG'))out=bytes(cleanPng);else if(m.startsWith('GIF8'))out=bytes(cleanGif);else if(/^RIFF[^]{4}WEBP/.test(m))out=bytes(cleanWebp);
    else if(/^[^]{4}ftyp/.test(m))out=bytes(cleanAvif);else if(/^BM|^\0\0\x01\0/.test(m))out=src;else if(/svg/i.test(mime)){const t=svgText(src),c=t==null?null:cleanSvg(t);out=c==null?'':c===t?src:'data:image/svg+xml;base64,'+b64(new TextEncoder().encode(c));}}catch(_){out='';}
  if(_pics.size>200)_pics.clear();_pics.set(src,out);return out;}
// Whether a picture may show words: every photo, and a drawing with text, a picture or a description in it, or one whose names cannot be taken out.
function picWords(src){if(!/^data:image\/svg/i.test(src))return true;const t=svgText(src);return t==null||/<(?:\w+:)?(?:text|image|foreignObject|title|desc|script)\b|<!--/i.test(t)||(t.match(/<(?:\w+:)?style\b[^>]*>[\s\S]*?<\/(?:\w+:)?style/gi)||[]).some(cssOdd)||!cleanPic(src);}
