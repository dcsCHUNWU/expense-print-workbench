function localSettings(){
  modal('个人设置','<label>本人姓名（仅用于打印）<input id="set_name" maxlength="20" autocomplete="off" value="'+esc(prefs.name)+'"></label><p>姓名仅保存在当前浏览器中，无需登录。</p>','保存姓名',()=>setPersonal({...prefs,name:$('set_name').value.trim()}));
}
click('settings',()=>localSettings());
click('portable',()=>{
  modal('个人工作档','<p>工作档包含全部草稿、待打印、行程、原件快照和历史 PDF。</p><p class="warn">换浏览器、改名、移动或升级 HTML 前先导出。档案未加密，请保存在本人受保护的文件夹，切勿分享。</p><div class="actions"><button id="pack" class="primary">导出工作档</button><button id="unpack">打开工作档</button></div><p><button class="link" id="config">导出排版设置</button> <button class="link error" id="wipe">清除本机数据</button></p><p id="err" class="error"></p>');
  click('pack',backup);click('unpack',()=>$('restorePicker').click());
  click('config',()=>download('排版设置.json',JSON.stringify({version:'public-1',pair:b.pair,basis:b.basis,byPage:b.byPage})));
  click('wipe',async()=>{
    if(!confirm('永久清除当前工作台的草稿、原件快照、历史和设置？此操作无法撤销，请确保已有备份。'))return;
    $('modal').close();prefs={};currentID=null;await persist([],null,true);start();
    if(failedSave)alert('无法确认清除结果，请检查浏览器站点数据');
  });
});
function encodeBytes(bytes){
  let s='';for(let i=0;i<bytes.length;i+=24576)s+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));return s;
}
async function backup(){
  try{
    const data=new Map(),records=[];
    for(const m of catalog.values()){
      const r=await getRecord(m.id);delete r.slip;
      for(const d of r.docs)if(d.bytes){data.set(d.hash,d.bytes);delete d.bytes}
      if(r.pdf){r.pdfKey=await digest(r.pdf);data.set(r.pdfKey,r.pdf);delete r.pdf}
      records.push(r);
    }
    const parts=[JSON.stringify({schema:'expense-public-1',records},(k,v)=>typeof v==='bigint'?{$fen:String(v)}:v).slice(0,-1),',"files":{'];
    let i=0;
    for(const [hash,bytes] of data)parts.push((i++?',':'')+'"'+hash+'":"',encodeBytes(bytes),'"');
    parts.push('}}');download('个人报销工作档_'+Date.now()+'.json',new Blob(parts));
  }catch{$('err').textContent='备份失败，请检查本机空间并保留原件'}
}
$('restorePicker').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||!confirm('仅打开本人可信工作档。已有同 ID 的记录会跳过，继续？'))return;
  try{
    const bad=()=>{throw Error('无法恢复，请检查备份版本、内容及原件完整性')};
    const o=JSON.parse(await f.text(),(k,v)=>{
      if(['__proto__','prototype','constructor'].includes(k))bad();
      if(v&&Object.hasOwn(v,'$fen')){if(!/^-?\d{1,15}$/.test(v.$fen))bad();return BigInt(v.$fen)}
      return v;
    });
    if(o.schema!=='expense-public-1'||!Array.isArray(o.records))bad();
    const files=new Map(),ids=new Set();
    for(const [key,v] of Object.entries(o.files)){
      const bytes=Uint8Array.from(atob(v),s=>s.charCodeAt(0));
      if(key!==await digest(bytes))bad();
      files.set(key,bytes);
    }
    const records=o.records.filter(r=>!catalog.has(r.id));
    for(const r of records){
      if(!/^[a-f0-9-]{36}$/.test(r.id)||ids.has(r.id)||!Object.hasOwn(labels,r.stage)||!Array.isArray(r.docs)||r.docs.filter(d=>d.kind===S).length!==1||typeof r.expected!=='string')bad();
      ids.add(r.id);
      for(const d of r.docs){
        if(![TRIP,T,F,S,P,O,X].includes(d.kind)||!Array.isArray(d.pages)||typeof d.name!=='string')bad();
        if(d.kind===TRIP)validateTrip(d.trip);
        if(![TRIP,S,X].includes(d.kind)){d.bytes=files.get(d.hash);if(!d.bytes)bad()}
      }
      if(r.stage==='history'){
        r.pdf=files.get(r.pdfKey);if(!r.pdf||new TextDecoder().decode(r.pdf.slice(0,5))!=='%PDF-')bad();
        delete r.pdfKey;
      }
      r.slip=r.docs.find(d=>d.kind===S);issues(r,calculate(r));
    }
    await persist(records);$('modal').close();
    const latest=records.filter(r=>['drafts','queue'].includes(r.stage)).sort((a,z)=>z.time-a.time)[0];
    if(latest&&!catalog.has(b.id))start(latest);
    toast('恢复 '+records.length+' 条记录，跳过 '+(o.records.length-records.length)+' 条已有记录');
  }catch{$('err').textContent='无法恢复，请检查备份版本、内容及文件完整性'}
};
if(window.pdfjsLib&&window.pdfjsWorker&&window.CompressionStream&&crypto.subtle&&window.structuredClone)boot();
else status('浏览器缺少本地组件，请使用近期版本的 Safari、Chrome 或 Edge。');
