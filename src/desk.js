const uid=()=>crypto.randomUUID(),copy=x=>structuredClone(x);
let prefs={},db,cache=new Map(),catalog=new Map(),revision=0,currentID,failedSave=false;
const labels={drafts:'草稿箱',queue:'待打印',history:'历史单据',source:'原件快照'};
const titleOf=r=>r.title||r.docs.find(d=>d.kind===F)?.bill||r.docs.find(d=>d.kind===TRIP)?.name||r.docs.find(d=>d!==r.slip)?.name||'未命名报销';
function download(name,bytes,type='application/json'){
  const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function storeState(msg,error=false){
  $('storage').textContent=msg;$('storage').classList.toggle('error',error);
  $('storage').title='仅保存在本机当前浏览器中。换设备或清理前请在工作档备份。';
}
async function connectDB(){
  db=await new Promise((yes,no)=>{
    const q=indexedDB.open('expense-print-public-v1:'+location.pathname,1);
    q.onupgradeneeded=()=>{for(const key of ['data','meta'])q.result.createObjectStore(key)};
    q.onsuccess=()=>yes(q.result);q.onerror=q.onblocked=()=>no(Error('存储不可用'));
  });
  const all=await query('meta','getAll');
  for(const m of all)if(m.id==='prefs')prefs=m.value;else if(m.id==='last')currentID=m.value;else catalog.set(m.id,m);
}
function query(store,action,key){
  return new Promise((yes,no)=>{
    const obj=db.transaction(store).objectStore(store),q=key?obj[action](key):obj[action]();
    q.onsuccess=()=>yes(q.result);q.onerror=()=>no(q.error);
  });
}
async function getRecord(id){
  const r=cache.has(id)?copy(cache.get(id)):db?await query('data','get',id):null;
  if(!r)throw Error('找不到记录，请重开工作台或恢复备份');
  r.slip=r.docs.find(d=>d.kind===S);return r;
}
function summarize(r){
  return {id:r.id,title:titleOf(r),stage:r.stage,time:r.time,files:r.docs.length-1,info:r.info,sourceID:r.sourceID,fingerprint:r.fingerprint};
}
async function persist(records=[],active=null,clear=false){
  const rev=++revision;
  const items=records.map(summarize);
  if(clear){catalog.clear();cache.clear()}
  for(const m of items)catalog.set(m.id,m);
  if(active)currentID=active;
  try{
    if(!db)throw Error();
    storeState('正在保存…');
    await new Promise((yes,no)=>{
      const tx=db.transaction(['data','meta'],'readwrite'),data=tx.objectStore('data'),meta=tx.objectStore('meta');
      tx.oncomplete=yes;tx.onabort=()=>no(tx.error);
      try{
        if(clear){data.clear();meta.clear()}
        records.forEach((r,i)=>{data.put(r,r.id);meta.put(items[i],r.id)});
        meta.put({id:'prefs',value:prefs},'prefs');
        meta.put({id:'last',value:currentID},'last');
      }catch(e){tx.abort();no(e)}
    });
    for(const r of records)cache.delete(r.id);
    if(rev===revision&&!failedSave)storeState('已保存到本机');
  }catch{
    for(const r of records)cache.set(r.id,copy(r));
    failedSave=true;storeState('仅本次会话 · 请备份',true);
    if(rev===revision)toast('本机存储不可用或空间不足，请在工作档中备份后再关闭');
  }
}
function updateDesk(){
  $('recordTitle').textContent=(b.stage==='queue'?'待打印':'草稿')+'  /  '+titleOf(b);
  $('recordTitle').title=titleOf(b)+' · 点击重命名';
  $('mark').textContent=b.stage==='queue'?'移回草稿':'加入待打印';
  $('detail').textContent='发票明细 '+c.invoices.length;
  $('trip').textContent=b.tripDraft?'继续行程':b.docs.some(d=>d.kind===TRIP)?'编辑行程':'添加行程';
  b.time=Date.now();
  const empty=!b.looseNote&&!b.loose&&!b.tripDraft&&b.docs.length===1&&!b.title&&!b.expected&&!Object.keys(b.manual).length&&!catalog.has(b.id)&&b.stage==='drafts';
  persist(empty?[]:[b],empty?'empty':b.id);
}
click('recordTitle',()=>modal('单据名称','<input id="rename" maxlength="64" value="'+esc(titleOf(b))+'">','保存名称',()=>{b.title=$('rename').value.trim();updateDesk()}));
click('mark',()=>{b.stage=b.stage==='drafts'?'queue':'drafts';updateDesk();toast('已移至'+labels[b.stage]+' · 仅本机')});
function archive(info){
  b.used=true;
  const r={...b,id:uid(),time:Date.now(),stage:'history',info,pdf:reviewed};
  persist([b,r],b.id);
}
function showRecords(stage){
  const list=[...catalog.values()].filter(m=>m.stage===stage).sort((x,y)=>y.time-x.time);
  const desc=stage==='history'?'保留输出时的 PDF 和材料。补打会新建草稿，系统取消不会标为已打印。':stage==='queue'?'仅本机整理，与外部审批状态无关。':'自动保存在本机当前浏览器，关闭前请确认保存状态。';
  modal(labels[stage]+' · '+list.length,'<p>'+desc+'</p>'+(list.map((m,i)=>'<article class="entry"><div><b>'+esc(m.title)+'</b><div class="note">'+new Date(m.time).toLocaleString()+' · '+m.files+' 份材料 '+esc(m.info)+'</div></div><div class="actions">'+(stage==='history'?'<button data-act="pdf" data-i="'+i+'">原 PDF</button>':'')+(m.sourceID?'<button data-act="source" data-i="'+i+'">来源</button>':'')+'<button class="primary" data-act="open" data-i="'+i+'">'+(stage==='history'?'补打副本':'打开')+'</button></div></article>').join('')||'<p class="note">暂无记录</p>'),null,null,true);
  $('dialogBody').querySelectorAll('[data-act]').forEach(btn=>btn.onclick=async()=>{
    try{
      const m=list[btn.dataset.i],action=btn.dataset.act;
      const r=await getRecord(action==='source'?m.sourceID:m.id);
      if(action==='pdf')return download('历史输出_'+r.time+'.pdf',r.pdf,'application/pdf');
      if(action==='source')return showSource(r);
      if(stage==='history'){delete r.pdf;delete r.info;r.stage='drafts';r.id=uid();r.title=titleOf(r)+' · 补打'}
      $('modal').close();start(r);
    }catch(e){alert(e.message)}
  });
}
for(const k of ['drafts','queue','history'])click(k,()=>showRecords(k));
function showSource(r){
  modal('原件快照 · 只读','<p>'+esc(r.title)+' · '+esc(r.info)+' · 来源快照，票据未验真</p>'+r.docs.map((d,i)=>d.bytes?'<article class="entry"><div>'+esc(d.source)+'<div class="note">'+esc(d.kind)+' · '+esc(d.bill||d.number)+' · '+esc(r.metadata?.files?.find(x=>x.name===d.name)?.id||'本机文件')+' · SHA-256 '+esc(d.hash.slice(0,16))+'…</div></div><button data-d="'+i+'">保存原件</button></article>':'').join(''));
  $('dialogBody').querySelectorAll('[data-d]').forEach(btn=>btn.onclick=()=>{
    const d=r.docs[btn.dataset.d];download(d.name,d.bytes,d.mime||'application/pdf');
  });
}
window.addEventListener('beforeunload',e=>{if(failedSave||$('storage').textContent==='正在保存…'){e.preventDefault();e.returnValue=''}});
async function boot(){
  $('app').inert=true;
  try{await connectDB()}catch{db=null}
  try{start(catalog.has(currentID)?await getRecord(currentID):fresh())}
  catch{start();toast('上次记录未能还原，请查看草稿箱或恢复备份')}
  $('app').inert=false;window.appReady=true;
}
