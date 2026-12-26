/*
 * Opening any file. importFile() looks at the first bytes, not at the name: archives and pictures are told apart
 * here, everything else goes to importText() (jb_import.js) as text.
 */
// What a reader needs to recognise text: the name, the extension and the text itself.
function readerFor(text,name=''){return{name,ext:(name.toLowerCase().match(/\.([a-z0-9]+)$/)||[,''])[1],text,head:tidyText(String(text||'').slice(0,20000))};}
const startsWith=(b,...v)=>v.every((x,i)=>b[i]===x);

// Sheets of a workbook: those with a name, host or address column are read as an inventory, others become tables.
async function openSheets(sheets,name){const known=r=>r.filter(c=>Object.values(CSV_COLS).some(l=>l.includes(String(c).trim().toLowerCase()))).length,head=s=>{let k=-1,n=1;s.rows.slice(0,30).forEach((r,i)=>{const m=known(r);if(m>n||m===n&&k<0&&r.filter(Boolean).length>1&&m>0){n=m;k=i;}});return k;};
  const inv=[],rest=[];for(const s of sheets){const k=head(s),h=k<0?[]:s.rows[k].map(c=>String(c).trim()),low=h.map(c=>c.toLowerCase());if(k>=0&&s.rows.length>k+1&&low.some(c=>CSV_COLS.label.includes(c)||CSV_COLS.host.includes(c)))inv.push({name:s.name,h,rows:s.rows.slice(k+1)});else rest.push(s);}
  if(inv.length){const cols=[...new Set(inv.flatMap(s=>s.h.filter(Boolean)))],page=inv.length>1&&!cols.some(c=>CSV_COLS.page.includes(c.toLowerCase()));const lines=[[...(page?['Page']:[]),...cols]];for(const s of inv)for(const r of s.rows)lines.push([...(page?[s.name]:[]),...cols.map(c=>{const i=s.h.indexOf(c);return i<0?'':r[i]??'';})]);
    importCSV(lines.map(r=>r.map(csvq).join(',')).join('\n'),name.replace(/\.\w+$/,''),{then:()=>{if(rest.length)toast(`Imported ${inv.length} sheet${inv.length>1?'s':''} with devices. Without a name or host column, so left out: ${rest.map(s=>s.name).slice(0,4).join(', ')}`,8000);}});return;}
  addGraphs({pages:rest.map(s=>({name:s.name,nodes:[{id:'t',label:'',cells:s.rows.slice(0,200).map(r=>r.slice(0,60))}],edges:[]})),lost:new Map()},name,'Excel as tables, because no sheet has a name or host column');}

// The source that draw.io, Excalidraw and PlantUML can put into a PNG, as a text for importText(), or null.
// draw.io: www.drawio.com/docs/reference/file-format (tEXt, or zTXt with zlib; both URL-encoded).
async function pngSource(b){const v=new DataView(b.buffer,b.byteOffset,b.length),latin=u=>{let s='';for(let i=0;i<u.length;i+=30000)s+=String.fromCharCode(...u.subarray(i,i+30000));return s;};
  for(let i=8;i+12<=b.length;){const n=v.getUint32(i),t=latin(b.subarray(i+4,i+8)),d=b.subarray(i+8,i+8+n);i+=12+n;if(t==='IEND'||n>1e8)break;if(!/^(tEXt|zTXt|iTXt)$/.test(t))continue;const z=d.indexOf(0);if(z<1||z>79)continue;const key=latin(d.subarray(0,z));if(!/^(mxfile|mxGraphModel|plantuml|application\/vnd\.excalidraw\+json)$/.test(key))continue;
    try{let u=d.subarray(z+1),packed=false;if(t==='zTXt'){packed=true;u=u.subarray(1);}else if(t==='iTXt'){packed=u[0]===1;let k=2;for(let q=0;q<2;q++){k=u.indexOf(0,k);if(k<0)break;k++;}if(k<0)continue;u=u.subarray(k);}if(packed)u=await inflateBytes(u.subarray(2,u.length-4));
      if(key==='plantuml'){const s=new TextDecoder().decode(u),m=s.match(/@start(\w+)[\s\S]*?@end\1/);if(m)return m[0];continue;}const s=t==='iTXt'?new TextDecoder().decode(u):latin(u);if(key.startsWith('app'))return await excalidrawScene(s);return/^\s*</.test(s)?s:decodeURIComponent(s);}catch(_){}}
  return null;}

// Opened from the menu or dropped: what was imported comes first on the screen (roomForDrawing).
async function importFile(f,dropped=false){const was=hist.cur;await readFile_(f,dropped);if(hist.cur!==was)roomForDrawing();}
async function readFile_(f,dropped){const name=f.name||'',ext=readerFor('',name).ext,say=m=>toast(`Couldn’t import ${name||'that file'}: ${m}`,9000);
  if(f.size>150e6)return say('it is larger than 150 MB');let buf;try{buf=await f.arrayBuffer();}catch(_){return say('the browser could not read it. If it lies in a cloud folder, download it first');}const b=new Uint8Array(buf);
  try{
    if(!b.length)return say('it is empty');
    if(startsWith(b,0x50,0x4b,3,4)||startsWith(b,0x50,0x4b,5,6)){const zip=openZip(buf),c={name,ext,zip},r=FILE_READERS.find(x=>x.test(c));if(r){addGraphs(await r.read(c),name,r.name);return;}
      if(zip.has('xl/workbook.xml')||/^xls[xm]$/.test(ext)){await openSheets(await readExcel(zip),name);return;}if(zip.has('word/document.xml')||/^doc[xm]$/.test(ext)){await importNotes(await readWord(zip),name);return;}
      return say('it is a ZIP archive without a diagram this app knows. Unpack it and open the file inside');}
    if(startsWith(b,0xd0,0xcf,0x11,0xe0))return say('it is in the old binary Office format. Open it in Office or LibreOffice and save it as '+({vsd:'.vsdx',vss:'.vsdx',ppt:'.pptx',xls:'.xlsx',doc:'.docx'}[ext]||'.vsdx, .pptx, .xlsx or .docx'));
    if(startsWith(b,0x25,0x50,0x44,0x46))return say('PDF files hold a picture of a diagram, not the diagram. Export it as SVG, Visio or draw.io from the tool that made it, or take a screenshot and use File › Import from a picture');
    if(startsWith(b,0x89,0x50,0x4e,0x47)){const src=await pngSource(b);if(src){await importText(src,name.replace(/\.png$/i,''));return;}}
    if(startsWith(b,0x89,0x50,0x4e,0x47)||startsWith(b,0xff,0xd8,0xff)||startsWith(b,0x47,0x49,0x46,0x38)||startsWith(b,0x52,0x49,0x46,0x46)&&b[8]===0x57){if(dropped)return readImage(f);return openPicture(f);}
    if(/^image\//.test(f.type)&&!/svg/.test(f.type))return dropped?readImage(f):openPicture(f);
    await importText(decodeText(b),name);
  }catch(err){say(plainError(err));}}
fileAny.accept='.json,.drawio,.xml,.svg,.csv,.tsv,.txt,.mmd,.mermaid,.md,.yaml,.yml,.vsdx,.vsdm,.pptx,.odg,.odp,.fodg,.xlsx,.docx,.excalidraw,.tldr,.canvas,.gliffy,.dot,.gv,.puml,.plantuml,.iuml,.pu,.d2,.graphml,.gexf,.gml,.bpmn,.opml,.mm,.xmind,.html,.htm,.log,.rtf,.png,.jpg,.jpeg,.webp,.gif,text/*,image/*,application/json';

// Pasted text that holds a diagram: files of other tools are read at once, notes with structure on request.
function pasteOffer(txt,html=''){const t=String(txt).trim();if(t.length<8||t.length>2e6)return false;const c=readerFor(t);if(/^[{[]/.test(t))try{c.json=JSON.parse(t);}catch(_){}
  if(FILE_READERS.some(r=>{try{return r.id!=='pairs'&&r.test(c);}catch(_){return false;}})||MM_HEAD.test(t)||/<mxfile|<mxGraphModel/.test(t.slice(0,3000))){importText(t,'');return true;}
  if(!/\n/.test(t))return false;let r=null;const table=/<(?:table|ul|ol)\b/i.test(html)?html:'';try{r=pairText(t);if(r)r.score=9;else r=readNotes(table||t,'',!table&&isTopology(t));}catch(_){}if(!r||r.score<3)return false;
  // Lines of the short notation give the same drawing here as in the dialog and from a file.
  const T=!table&&isTopology(t)&&!pairText(t)&&!readAscii(txt)?parseTopology(t):null,own=T&&T.nodes.size&&!T.skipped.length?T:null;
  const n=own?own.nodes.size+own.zones.length:r.pages.reduce((a,p)=>a+p.nodes.length,0),e=own?own.links.length:r.pages.reduce((a,p)=>a+(p.edges||[]).length,0),k=own?own.notes.length:r.pages.reduce((a,p)=>a+(p.notes||[]).length,0);
  const d=openDialog('Make a diagram of this text?',`<p style="margin:0;line-height:1.5">It names ${n} thing${n===1?'':'s'} and ${e} connection${e===1?'':'s'}${k?`; ${k} other passage${k===1?'':'s'} would become notes beside the drawing`:''}.</p>`,`<button class="btn" id="poText">Paste as text</button><button class="btn primary" id="poGo">Make a diagram</button>`,'sm');
  d.querySelector('#poGo').onclick=()=>{closeDialog();own?buildFromText(t,true):addGraphs(r,'','your text');};d.querySelector('#poText').onclick=()=>{closeDialog();pasteText(t);};return true;}
