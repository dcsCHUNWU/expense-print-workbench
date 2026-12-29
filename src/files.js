const W=2480,H=3508,M=72,MB=1024*1024;
class OfflineAssets{
  async fetch({filename}){
    if(!Object.prototype.hasOwnProperty.call(resources,filename))throw Error('缺少内嵌 PDF 组件');
    const data=atob(resources[filename]),bytes=new Uint8Array(data.length);
    for(let i=0;i<data.length;i++)bytes[i]=data.charCodeAt(i);
    return bytes;
  }
}
async function openPDF(bytes){
  const task=pdfjsLib.getDocument({data:bytes.slice(),useWorkerFetch:false,BinaryDataFactory:OfflineAssets,isEvalSupported:false,enableXfa:false,stopAtErrors:true,verbosity:0,isOffscreenCanvasSupported:false});
  try{return await task.promise}catch(e){await task.destroy();throw Error('PDF 无法读取或已加密，请取得可打印版本')}
}
function makeCanvas(w,h){const a=document.createElement('canvas');a.width=w;a.height=h;return a}
function release(a){a.width=a.height=1}
async function photo(d){
  const url=URL.createObjectURL(new Blob([d.bytes],{type:d.mime})),img=new Image();
  try{img.src=url;await img.decode();if(img.naturalWidth*img.naturalHeight>40000000)throw Error();return img}
  catch{throw Error('图片过大或损坏，建议转为 JPG 或 PNG')}
  finally{URL.revokeObjectURL(url)}
}
async function inspect(d){
  const ext=d.name.split('.').pop().toLowerCase();
  let raw='';
  if(ext==='pdf'){
    const pdf=await openPDF(d.bytes);
    try{
      const perm=await pdf.getPermissions();
      if(perm&&!perm.includes(pdfjsLib.PermissionFlag.PRINT))throw Error('原文件限制打印，请取得授权版本');
      if(pdf.numPages>100||!pdf.numPages)throw Error('单份 PDF 需为 1 至 100 页');
      for(let i=1;i<=pdf.numPages;i++){
        const page=await pdf.getPage(i),v=page.getViewport({scale:1});
        if(!(v.width>=1&&v.height>=1&&v.width<=20000&&v.height<=20000))throw Error('PDF 尺寸异常');
        d.pages.push({w:v.width,h:v.height});
        if(raw.length<32000){
          const text=await page.getTextContent().catch(()=>({items:[]}));
          let y=null;
          for(const part of text.items){
            if(!part.str)continue;
            if(y!=null&&Math.abs(y-part.transform[5])>3)raw+='\n';
            raw+=part.str+(part.hasEOL?'\n':'');y=part.transform[5];
            if(raw.length>=32000)break;
          }raw+='\n';
        }
        page.cleanup();
      }
    }finally{await pdf.destroy()}
  }else if(['png','jpg','jpeg','webp','bmp'].includes(ext)){
    d.image=true;d.mime='image/'+(ext==='jpg'?'jpeg':ext);
    const im=await photo(d);
    d.pages.push({w:im.naturalWidth*.75,h:im.naturalHeight*.75});
  }else throw Error('暂不支持此格式，请在本机转换为 PDF 或图片后导入');
  try{parseDoc(d,raw);recognize(d,raw)}catch{d.kind=d.kind||P;d.hint='文字提取不完整，请手工核对';d.conf='低'}
  if(d.image||!raw.trim()||d.kind===T&&!d.number&&d.amount==null)await scanDocument(d);
}
const crcTable=Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v&1)?(v>>>1)^0xedb88320:v>>>1;return v>>>0});
function crc32(bytes){let c=-1;for(const x of bytes)c=(c>>>8)^crcTable[(c^x)&255];return (~c)>>>0}
async function* unzip(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u=i=>v.getUint32(i,true),h=i=>v.getUint16(i,true);
  let end=bytes.length-22;
  while(end>=0&&end>=bytes.length-65557&&u(end)!==0x06054b50)end--;
  if(end<0||u(end)!==0x06054b50||h(end+4)||h(end+6)||h(end+10)>300)throw Error('ZIP 格式不支持或文件超过 300 项，请在本机解压');
  let p=u(end+16),total=0;
  for(let j=0;j<h(end+10);j++){
    if(u(p)!==0x02014b50)throw Error('ZIP 目录损坏');
    const flags=h(p+8),zip=h(p+10),crc=u(p+16),len=u(p+20),size=u(p+24),n=h(p+28),offset=u(p+42);
    const part=bytes.slice(p+46,p+46+n);let name;
    try{name=new TextDecoder('utf-8',{fatal:true}).decode(part)}catch{name=new TextDecoder('gb18030').decode(part)}
    name=name.replace(/\\/g,'/');p+=46+n+h(p+30)+h(p+32);
    if(name.endsWith('/'))continue;
    total+=size;
    if(total>180*MB)throw Error('ZIP 展开超过 180 MB，请拆包导入');
    try{
      if(!name||name.length>400||/^\/|[:\x00-\x1f]|(^|\/)\.\.?($|\/)|\.zip$/i.test(name)||flags&1||![0,8].includes(zip)||!size||size>50*MB||size>Math.max(MB,150*len))throw Error();
      if(u(offset)!==0x04034b50||h(offset+8)!==zip||h(offset+6)&1)throw Error();
      const start=offset+30+h(offset+26)+h(offset+28);
      if(start+len>u(end+16))throw Error();
      let data=bytes.slice(start,start+len);
      if(zip===8){
        const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        data=new Uint8Array(size);let k=0;
        while(true){
          const {value,done}=await reader.read();if(done)break;
          if(k+value.length>size){await reader.cancel();throw Error()}
          data.set(value,k);k+=value.length;
        }
        if(k!==size)throw Error();
      }
      if(data.length!==size||crc32(data)!==crc)throw Error();
      yield {name,bytes:data};
    }catch{yield {name,error:'压缩项异常、加密或不支持，请本机解压核对'}}
  }
}
async function drawSource(d,i,ctx,x,y,w,h,pdf){
  const p=d.pages[i],k=Math.min(w/p.w,h/p.h),dw=Math.max(1,Math.round(p.w*k)),dh=Math.max(1,Math.round(p.h*k));
  const dx=x+Math.floor((w-dw)/2),dy=y+Math.floor((h-dh)/2);
  if(d.image){const im=await photo(d);ctx.imageSmoothingQuality='high';ctx.drawImage(im,dx,dy,dw,dh);return}
  const page=await pdf.getPage(i+1);
  const tile=makeCanvas(dw,dh);
  try{
    const tc=tile.getContext('2d',{alpha:false});if(!tc)throw Error('浏览器内存不足，请分批处理');
    await page.render({canvasContext:tc,viewport:page.getViewport({scale:k}),intent:'print',background:'#fff'}).promise;
    ctx.drawImage(tile,dx,dy);
  }finally{release(tile);page.cleanup()}
}
async function deflate(canvas){
  const ctx=canvas.getContext('2d'),rgba=ctx.getImageData(0,0,W,H).data,rgb=new Uint8Array(W*H*3);
  for(let a=0,b=0;a<rgba.length;a+=4){rgb[b++]=rgba[a];rgb[b++]=rgba[a+1];rgb[b++]=rgba[a+2]}
  const stream=new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function compose(c,report){
  if(c.pages.length>60)throw Error('一次最多输出 60 页，请分批勾选');
  const canvas=makeCanvas(W,H),ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true}),offsets=[],chunks=[];
  const enc=new TextEncoder();
  let bytes=0,active=null,pdf=null;
  function add(s){const z=typeof s==='string'?enc.encode(s):s;chunks.push(z);bytes+=z.length}
  function obj(s){offsets.push(bytes);add(offsets.length+' 0 obj\n'+s+'\n')}
  add('%PDF-1.5\n');
  obj('<< /Type /Catalog /Pages 2 0 R >>\nendobj');
  obj('<< /Type /Pages /Count '+c.pages.length+' /Kids ['+c.pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>\nendobj');
  try{
    for(let i=0;i<c.pages.length;i++){
      report(i);
      const slots=c.pages[i],section=H/slots.length;
      ctx.fillStyle='white';ctx.fillRect(0,0,W,H);
      for(let j=0;j<slots.length;j++){
        const part=slots[j],d=part.d;
        if(d.kind===TRIP){drawTrip(ctx,d,part.i,c.person);continue}
        if(d.kind===S){drawSlip(ctx,c);continue}
        if(active!==d){if(pdf)await pdf.destroy();pdf=null;active=d;if(!d.image)pdf=await openPDF(d.bytes)}
        try{await drawSource(d,part.i,ctx,M,section*j+M,W-2*M,section-2*M,pdf)}catch{throw Error(d.name+' 渲染失败，请另存静态 PDF 或取消勾选后重试')}
      }
      const compressed=await deflate(canvas),id=offsets.length+1;
      obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.890] /Resources << /XObject << /I '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>\nendobj');
      const cmd='q 595.276 0 0 841.890 0 0 cm /I Do Q\n';
      obj('<< /Length '+cmd.length+' >>\nstream\n'+cmd+'endstream\nendobj');
      obj('<< /Type /XObject /Subtype /Image /Width 2480 /Height 3508 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length '+compressed.length+' >>\nstream');
      add(compressed);add('\nendstream\nendobj\n');
      if(bytes>160*MB)throw Error('输出超过 160 MB，请分批勾选');
    }
    const pos=bytes;
    add('xref\n0 '+(offsets.length+1)+'\n0000000000 65535 f \n');
    for(const off of offsets)add(String(off).padStart(10,'0')+' 00000 n \n');
    add('trailer\n<< /Size '+(offsets.length+1)+' /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n');
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
  }finally{release(canvas);if(pdf)await pdf.destroy()}
}
