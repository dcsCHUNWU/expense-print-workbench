async function localEngine(Core,wasmBinary,language,english){
  const lib=await Core({wasmBinary,print:()=>{},printErr:()=>{}});
  lib.FS.writeFile('/chi_sim.traineddata',language);
  lib.FS.writeFile('/eng.traineddata',english);
  const api=new lib.TessBaseAPI();
  if(api.Init(null,'chi_sim+eng',1,null))throw Error('init');
  api.SetVariable('preserve_interword_spaces','1');
  return function read(bytes,mode){
    lib.FS.writeFile('/input',bytes);
    try{
      if(api.SetImageFile(1,0)===1)throw Error('image');
      api.SetVariable('tessedit_pageseg_mode',String(mode));
      api.SetSourceResolution(300);
      api.Recognize(null);
      return {raw:api.GetUTF8Text().slice(0,32000),score:api.MeanTextConf()};
    }finally{api.Clear();lib.FS.unlink('/input')}
  }
}
function scanThread(){
  let read;
  self.onmessage=async({data})=>{
    try{
      if(!read)read=await localEngine(TesseractCore,data.wasm,data.lang,data.eng);
      postMessage(read(data.image,data.mode));
    }catch{postMessage(null)}
  }
}
let reader,expireOCR;
function stopReader(){reader?.terminate();reader=null;clearTimeout(expireOCR)}
async function recognizePixels(image,mode=6){
  const inflate=async key=>{
    const bytes=Uint8Array.from(atob(ocrAssets[key]),x=>x.charCodeAt(0));
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  };
  clearTimeout(expireOCR);
  const data={image,mode};
  if(!reader){
    const source=await inflate('core');data.wasm=await inflate('wasm');data.lang=await inflate('lang');data.eng=await inflate('eng');
    const u=URL.createObjectURL(new Blob([source,'\n',localEngine.toString(),'\n(',scanThread.toString(),')()'],{type:'text/javascript'}));
    try{reader=new Worker(u)}finally{URL.revokeObjectURL(u)}
  }
  return new Promise((yes,no)=>{
    const fail=()=>{stopReader();no(Error('OCR'))};
    expireOCR=setTimeout(fail,40000);
    reader.onerror=fail;
    reader.onmessage=e=>{
      clearTimeout(expireOCR);
      if(!e.data)return fail();
      expireOCR=setTimeout(stopReader,60000);yes(e.data);
    };
    reader.postMessage(data);
  });
}
async function scanDocument(d){
  const page=d.pages[0],k=Math.min(1520/Math.max(page.w,page.h),d.image?2.67:5);
  const canvas=makeCanvas(Math.max(1,Math.round(page.w*k)),Math.max(1,Math.round(page.h*k)));
  let pdf;
  try{
    status('正在本机识别图片文字 · '+d.name);
    if(!d.image)pdf=await openPDF(d.bytes);
    const g=canvas.getContext('2d',{alpha:false});
    g.fillStyle='white';g.fillRect(0,0,canvas.width,canvas.height);
    await drawSource(d,0,g,0,0,canvas.width,canvas.height,pdf);
    const png=new Uint8Array(await (await new Promise(r=>canvas.toBlob(r,'image/png'))).arrayBuffer());
    function readCandidate({raw,score}){
      raw=raw.replace(/[ \t]+/g,' ').trim();
      const item={name:d.name,image:d.image,pages:d.pages,ocr:true,score};
      parseDoc(item,raw);recognize(item,raw);
      if(item.kind===P&&/发票|电子票/.test(raw)&&/价税合计|小写/.test(raw)&&!/发票清单|发票汇总|非发票|报销单|发票证明|行程记录|多张票/.test(raw+(item.hint||''))){
        item.kind=T;item.conf='低';
      }
      return item;
    }
    let candidate=readCandidate(await recognizePixels(png));
    if((candidate.kind===P||candidate.conf==='低')&&d.image&&/image\/(png|jpeg)/.test(d.mime)&&page.w*page.h<7500000&&/价税合计|小写/.test(candidate.raw.replace(/\s/g,''))){
      const native=await recognizePixels(d.bytes).then(readCandidate).catch(()=>null);
      if(native)candidate=combineReadings(candidate,native);
    }
    if((candidate.kind===P||candidate.conf==='低')&&!candidate.hint?.includes('冲突')&&/发票|税额|价税|开票|税率/.test(candidate.raw.replace(/\s/g,'')+d.name)){
      const alt=await recognizePixels(png,11).then(readCandidate).catch(()=>null);
      if(alt&&alt.kind===T){
        const clash=['number','amount','net','tax'].some(k=>candidate[k]!=null&&candidate[k]!==''&&alt[k]!=null&&alt[k]!==''&&candidate[k]!==alt[k]);
        const weight=x=>(x.conf!=='低'?8:0)+(x.amount!=null?4:0)+(x.number?2:0)+(x.tax!=null?1:0);
        if(weight(alt)>weight(candidate))candidate=alt;
        if(clash){candidate.amount=null;candidate.conf='低';candidate.hint='两次读数冲突'}
      }
    }
    const raw=candidate.raw;
    candidate.ocr=true;
    if(candidate.kind===F){candidate.kind=P;candidate.amount=null}
    if(candidate.kind!==T||d.pages.length>1||!raw)candidate.conf='低';
    if(d.kind===T&&candidate.kind!==T){d.conf='低';d.hint='图像和文字层不一致，请对照原票';return}
    Object.assign(d,{consensus:false},candidate);
    d.hint=(candidate.hint?candidate.hint+' · ':'')+(!raw?'未读到清晰文字，请手填':d.conf==='低'?'OCR 读数待核对':'')+(d.pages.length>1?' · 仅识别首页':'');
  }catch{d.conf='低';d.hint='本机 OCR 未完成，请看原件手填'}
  finally{if(pdf)await pdf.destroy();release(canvas)}
}
