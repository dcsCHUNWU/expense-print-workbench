const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const icons={receipt:'M5 3h14v18l-3-2-4 2-4-2-3 2z M8 8h8M8 12h5M8 16h7',lock:'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',new:'M4 3h11l5 5v13H4zM9 14h6M12 11v6',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14M12 17h.1',list:'M9 6h11M9 12h11M9 18h11M3 5l1 1 2-2M3 11l1 1 2-2M3 17l1 1 2-2',plus:'M5 12h14M12 5v14',minus:'M5 12h14',folder:'M3 5h7l2 2h9v13H3zM3 10h18',up:'M12 20V4m-7 7 7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',alert:'M12 3 2 21h20zM12 9v5M12 17h.1',restore:'M4 11a8 8 0 1 1 2 7M4 4v7h7',print:'M7 8V3h10v5M7 17H3V8h18v9h-4M7 14h10v7H7zM17 11h1',download:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',close:'M6 6l12 12M6 18 18 6',file:'M5 3h10l4 4v14H5zM14 3v6h5M8 13h8M8 17h5',image:'M3 4h18v16H3zM3 18l6-6 4 4 3-3 5 5M16 9h.1'};
const ico=name=>'<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>';
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',ico(el.dataset.icon)));
const click=(id,fn)=>$(id).addEventListener('click',fn);
let b,selected,c,notes,page=0,scale=1,version=0,draw=0,reviewed=null,result=null,timer,running=false,loading=false,printing=false,toastTimer,master=null;
document.addEventListener('pointerdown',()=>$('toast').hidden=true,true);
function toast(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4200)}
function status(t){$('busy').hidden=!t;$('busy').textContent=t}
function view(k){
  document.body.dataset.view=k;
  document.querySelectorAll('#tabs button').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.view===k)));
  fit();
}
document.querySelectorAll('#tabs button').forEach(el=>el.onclick=()=>view(el.dataset.view));
function fresh(){
  const slip={name:'报销凭证整理页',kind:S,on:true,pages:[{w:595,h:842}]};
  return {id:uid(),personDefault:prefs.name||"",stage:"drafts",slip,docs:[slip],basis:4,byPage:false,pair:false,expected:'',manual:{},skipped:0,changed:false,used:false};
  }
function start(value=fresh()){
  b=value;b.slip=b.docs.find(d=>d.kind===S);selected=b.docs[0];page=0;scale=1;view("files");refresh();
}
function changed(){if(b.used||Object.keys(b.manual).length)b.changed=true}
function rows(){
  const valid=c.valid.filter(d=>d.on);
  $('items').textContent='· '+(b.docs.length-1)+' 份';
  $('chosen').textContent='本次勾选 '+valid.length+' / '+c.valid.length+' 项';
  $('drop').classList.toggle('compact',b.docs.length>1);
  $('list').innerHTML=b.docs.map((d,i)=>{
    const slip=d===b.slip,missing=[T,O].includes(d.kind)&&needsCheck(d);
    const warn=d.error?'不可用':c.conflicts.has(d)?'票面冲突':c.duplicates.has(d)?'重复未计':d.red||d.amount<0n?'疑似红票':missing?'待核对':'';
    const desc=d.error||[kindLabel(d.kind),d.pages.length+' 页',d.kind===TRIP?'本地草稿':slip?(Object.keys(b.manual).length?'含手填':'自动填写'):d.kind===F?d.bill||'本机原件':d.edited?'已人工核对':d.image&&!d.ocr?'请手填':(d.ocr?'OCR · ':'')+(d.number||d.bill||'置信度 '+d.conf)].join(' · ');
    return '<div class="doc '+(d===selected?'active ':'')+(d.on?'':'off')+'" data-index="'+i+'" tabindex="0" role="group" aria-label="'+esc(d.name)+'"><input type="checkbox" aria-label="打印 '+esc(d.name)+'" '+(d.on?'checked ':'')+(d.error?'disabled':'')+'><span class="ico '+(slip?'贴':d.kind===T?'票':d.kind===P?'证':'')+'">'+ico(d.error?'alert':d.kind===T?'receipt':d.kind===P?'image':'file')+'</span><div class="copy"><div class="name" title="'+esc(d.name)+'">'+esc(d.name)+'</div><div class="desc" title="'+esc(desc)+'">'+esc(desc)+'</div></div><div class="right"><strong>'+esc(slip?c.amount:fmt(d.amount))+'</strong><span class="'+(d.error?'error':warn?'warn':d.on?'good':'')+'">'+(warn||(!d.on?'本次未选':slip?'编辑':d.kind===F?'原件预览':d.edited?'已核对':d.kind===T?'已计入':'查看 ›'))+'</span></div></div>';
  }).join('');
  const k=b.docs.indexOf(selected);
  $('up').disabled=k<1;$('down').disabled=k>=b.docs.length-1;$('remove').disabled=selected===b.slip||selected.kind===TRIP;$('only').disabled=!!selected.error;
  $('edit').textContent=selected===b.slip?'编辑粘贴单':selected.kind===TRIP?'编辑行程':selected.error?'查看原因':selected.kind===F?'调整分类':'核对与分类';
}
function sync(){
  for(const id of ['amount','count','person']){
    if(document.activeElement!==$(id))$(id).value=c[id];
    const tag=$({amount:'amtTag',count:'cntTag',person:'personTag'}[id]),manual=id in b.manual;
    tag.textContent=manual?'手填保留':id==='amount'&&b.basis===4?(c.vouchers.length||c.loose?c.actual==null?'待核对':'凭证汇总':c.claim?'套打参考':'自动'):'自动';tag.classList.toggle('manual',manual);
  }
  $('basis').selectedIndex=b.basis;$('counting').selectedIndex=Number(b.byPage);
  $('one').setAttribute('aria-pressed',String(!b.pair));$('two').setAttribute('aria-pressed',String(b.pair));
  $('upper').textContent=c.error||c.words||'大写金额待填写';$('upper').style.color=c.error?'#ae3a2a':'';
  $('origin').textContent=(b.basis===4?(c.vouchers.length||c.loose?'凭证去重合计':'暂无凭证，参考套打'):b.basis===1?'整单凭证':c.claim?.name||'待导入套打 PDF')+' · 自动参考 '+yuan(c.auto);
  for(const id of ['total','face','tax','allow'])$(id).textContent=yuan(id==='allow'?c.claim?.allow:c[id]);
  $('otherTotals').textContent='申请 '+yuan(c.claim?.requested)+' / 核定 '+yuan(c.claim?.approved);
  $('metrics').innerHTML='<span>导入 <b>'+c.valid.filter(d=>d.bytes).reduce((a,d)=>a+d.pages.length,0)+'</b> 页</span><span>凭证 <b>'+c.vouchers.length+'</b> 份</span><span>实物 <b>'+c.loose+'</b> 张</span><span>输出 <b>'+c.pages.length+'</b> 页</span>';
  updateDesk();notes=issues(b,c);paperSync();$('issueCount').textContent=notes.length?'查看 '+notes.length+' 条 ›':'查看清单 ›';
  $('hints').textContent=notes[0]||'已按清单核对名称和页数，仍需确认内容';
  $('issues').classList.toggle('clear',!notes.length);
}
function enable(ok){$('export').disabled=$('print').disabled=!ok}
function refresh(focus){
  c=calculate(b);
  let regroup=false;
  for(const d of b.docs){
    if(c.duplicates.has(d)&&!d.duplicate){d.on=false;d.duplicate=true;regroup=true}
    if(!c.duplicates.has(d)&&d.duplicate){d.on=true;delete d.duplicate;regroup=true}
  }
  if(regroup)c=calculate(b);sync();rows();
  const target=focus?c.pages.findIndex(s=>s.some(x=>x.d===focus)):-1;
  page=Math.max(0,Math.min(target>=0?target:page,c.pages.length-1));scale=1;
  version++;draw++;clearTimeout(timer);enable(false);reviewed=null;clearPrint();
  if(master){release(master);master=null}
  $('sheet').hidden=true;nav();
  if(!c.pages.length){status('请勾选本次要打印的材料');return}
  if(c.error&&b.slip.on){status(c.error);return}
  status('正在准备 A4 预览…');timer=setTimeout(build,240);
}
async function build(){
  if(running||loading||printing)return;
  const id=version,current=c;running=true;
  try{
    if(result){const old=result;result=null;await old.destroy()}
    const bytes=await compose(current,i=>{if(id!==version)throw Error('已更新');status('正在排版  '+(i+1)+' / '+current.pages.length)});
    if(id!==version)return;
    result=await openPDF(bytes);if(id!==version)return;
    reviewed=bytes;await showPage();
  }catch(e){if(id===version){status(e.message||'预览失败，请换用静态 PDF');enable(false)}}
  finally{running=false;if(id!==version&&!loading&&c.pages.length&&(!c.error||!b.slip.on)){clearTimeout(timer);timer=setTimeout(build,120)}}
}
function nav(){
  $('pageNo').textContent=(c.pages.length?page+1:0)+' / '+c.pages.length;
  $('pageTitle').textContent=c.pages[page]?.map(v=>v.d.name+(v.d.pages.length>1?' · '+(v.i+1)+'/'+v.d.pages.length:'')).join('  ＋  ')||'未选择材料';
  $('prev').disabled=page===0;$('next').disabled=page>=c.pages.length-1;
}
function fit(){
  const el=$('stage'),img=$('sheet');
  if(!el.clientWidth)return;
  const w=Math.max(120,Math.min(el.clientWidth-40,(el.clientHeight-40)*W/H))*scale;
  img.style.width=Math.round(w)+'px';img.style.height=Math.round(w*H/W)+'px';
  if(master){
    img.width=Math.max(1,Math.min(master.width,Math.round(w*devicePixelRatio)));
    img.height=Math.round(img.width*H/W);
    const g=img.getContext('2d',{alpha:false});
    g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(master,0,0,img.width,img.height);
  }
  $('fit').textContent=scale===1?'适合整页':Math.round(scale*100)+'%';
}
new ResizeObserver(fit).observe($('stage'));
async function paint(pdf,i,width){
  const p=await pdf.getPage(i+1),view=p.getViewport({scale:width/p.getViewport({scale:1}).width});
  const a=makeCanvas(width,Math.round(view.height));
  try{await p.render({canvasContext:a.getContext('2d',{alpha:false}),viewport:view,background:'#fff'}).promise;return a}finally{p.cleanup()}
}
async function showPage(){
  nav();if(!reviewed||!result)return;
  const id=++draw,n=version;
  try{
    const tmp=await paint(result,page,W);
    if(n!==version||id!==draw){release(tmp);return}
    if(master)release(master);
    master=tmp;$('sheet').hidden=false;status('');fit();enable(true);
  }catch{if(id===draw){status('此页预览失败，请核对原件或分批处理');enable(false)}}
}
function go(d){
  selected=d;rows();const i=c.pages.findIndex(group=>group.some(x=>x.d===d));
  if(i>=0){page=i;scale=1;showPage()}
}
function selectAll(fn){for(const d of b.docs)d.on=!d.error&&fn(d);refresh(selected)}
click('all',()=>selectAll(d=>!c.duplicates.has(d)));click('none',()=>selectAll(()=>false));click('only',()=>{selectAll(d=>d===selected);toast('本次仅印所选项，整单金额和张数保留')});
click('prev',()=>{page--;showPage()});click('next',()=>{page++;showPage()});
click('minus',()=>{scale=Math.max(.75,scale-.25);fit()});click('plus',()=>{scale=Math.min(4,scale+.5);fit()});click('fit',()=>{scale=1;fit()});
for(const id of ['one','two'])click(id,()=>{b.pair=id==='two';refresh(selected)});
for(const id of ['amount','count','person'])$(id).oninput=()=>{b.manual[id]=$(id).value.trim();refresh(b.slip)};
$('basis').onchange=()=>{b.basis=$('basis').selectedIndex;refresh(b.slip)};
$('counting').onchange=()=>{b.byPage=!!$('counting').selectedIndex;refresh(b.slip)};
click('auto',()=>{b.manual={};b.changed=false;refresh(b.slip);toast('已按当前依据恢复自动填写')});
click('reset',()=>start());
click('list',e=>{
  const r=e.target.closest('.doc');if(!r)return;const d=b.docs[+r.dataset.index];
  if(e.target.tagName==='INPUT'){d.on=e.target.checked;refresh(d);return}
  go(d);if(e.target.closest('.right')&&d.kind!==F)edit();
});
$('list').onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('.doc')){go(b.docs[+e.target.dataset.index]);if(selected.kind!==F)edit()}};
for(const id of ['up','down'])click(id,()=>{
  const i=b.docs.indexOf(selected),k=i+(id==='up'?-1:1);[b.docs[i],b.docs[k]]=[b.docs[k],b.docs[i]];refresh(selected);
  $('list').children[k]?.scrollIntoView({block:'nearest'});
});
click('remove',()=>{const i=b.docs.indexOf(selected);if(i<0||selected===b.slip)return;changed();b.docs.splice(i,1);selected=b.docs[Math.min(i,b.docs.length-1)];refresh(selected);toast('已从清单移除，原文件保留')});
function modal(title,body,button,fn,wide=false){
  $('dialogTitle').textContent=title;$('dialogBody').innerHTML=body;
  $('dialogFoot').innerHTML=button?'<span id="err" class="error"></span><button id="save" class="primary">'+button+'</button>':'';
  if(button)$('save').onclick=()=>{try{fn?.();$('modal').close()}catch(e){$('err').textContent=e.message}};
  $('modal').style.width=wide?'930px':'570px';$('modal').showModal();
}
click('close',()=>$('modal').close());click('how',()=>modal('使用说明',$('helpText').innerHTML));
click('review',()=>modal('打印前核对','<p>缺件仍可打印可用材料。未选材料保留在整单内。</p>'+[...notes].map(t=>'<p class="warn">'+esc(t)+'</p>').join('')+'<p>名单只用于核对文件名称与最低页数，不代表票据验真。</p>'));
click('expected',()=>modal('应有材料清单','<p>每行一个文件名或票号，至少两页可写「发票C.pdf|2」。留空表示未核对齐全。</p><textarea rows="9" id="manifest" aria-label="清单">'+esc(b.expected)+'</textarea>','保存清单',()=>{b.expected=$('manifest').value;sync()}));
click('edit',edit);
function edit(){
  const d=selected;
  if(d.kind===TRIP)return travel();
  if(d===b.slip){view('slip');$('amount').focus();return}
  if(d.error){modal('材料无法打印','<p>'+esc(d.name)+'</p><p>'+esc(d.error)+'</p>');return}
  const options=[F,T,P,O].filter(k=>!d.image||k!==F),money=['amount','net','tax','allow','requested','approved'];
  const fields={amount:'含税票面 / 报销或凭证金额',number:'发票号码',invoiceCode:'发票代码（如有）',date:'开票日期',type:'票种',buyer:'购买方',seller:'销售方',net:'不含税金额',tax:'税额',rate:'税率',bill:'套打单号',requested:'申请报销金额',approved:'核定报销金额',allow:'补助（已含）',person:'报销人',note:'来源补充',purpose:'报销用途（草稿）'};
  let html='<label>材料分类<select id="kind">'+options.map(k=>'<option '+(k===d.kind?'selected':'')+' value="'+k+'">'+kindLabel(k)+'</option>').join('')+'</select></label>';
  for(const [k,label] of Object.entries(fields))html+='<label>'+label+'<input autocomplete="off" id="v_'+k+'" value="'+esc(money.includes(k)?fmt(d[k]):d[k])+'"></label>';
  modal('核对与分类','<div class="editGrid"><div class="orig"><canvas id="orig"></canvas><div class="row"><button id="oprev">上一页</button><span id="onum"></span><button id="onext">下一页</button></div><div class="note" style="overflow-wrap:anywhere">'+esc(d.source)+'</div>'+(!d.edited&&(d.ocr||d.image)?'<button id="retryScan">重新识别首页</button>':'')+'</div><div class="fields">'+html+'<label class="wide"><input id="red" type="checkbox" '+(d.red?'checked':'')+'> 红字 / 冲销</label><label class="wide"><input id="solo" type="checkbox" '+(d.single?'checked':'')+'> 此票始终独占一页</label><div class="wide note">置信度 '+esc(d.conf)+(d.consensus?' · 两次识别一致，金额与税额相符':'')+' · '+esc(d.hint||'请核对后保存，未识别处留空')+'<pre>'+esc(d.rateEvidence||'')+'</pre><details><summary>查看识别原文</summary><pre>'+esc(d.raw||'无可读文字，请对照原件手填。')+'</pre></details></div></div></div>','保存核对',()=>{
    const update={};for(const k of Object.keys(fields)){const s=$('v_'+k).value.trim();update[k]=money.includes(k)?cents(s):s}
    if(update.date&&!validDate(update.date))throw Error('日期请使用有效的 YYYY-MM-DD');
    if($('kind').value===O||$('kind').value===P){update.rate='';update.tax=update.net=null}
    Object.assign(d,update,{red:$('red').checked,kind:$('kind').value,single:$('solo').checked,edited:true});changed();refresh(d);toast('已保存本次核对')
  },true);
  if($('retryScan'))click('retryScan',async()=>{
    if(loading||printing||d.edited)return;
    $('modal').close();loading=true;$('app').inert=true;enable(false);
    try{
      const item={name:d.name,image:d.image,mime:d.mime,pages:d.pages,bytes:d.bytes};
      await scanDocument(item);
      if(!item.raw||d.kind===T&&item.kind!==T)return toast('未取得更清晰的读数，保留已有结果');
      Object.assign(d,item);changed();toast(d.conf==='低'?'读数不确定，请对照原图':'已按原图重新识别');
    }finally{loading=false;$('app').inert=false;refresh(d)}
  });
  let pos=0;const canvas=$('orig');
  async function render(){
    $('oprev').disabled=$('onext').disabled=true;$('onum').textContent=(pos+1)+' / '+d.pages.length;
    let pdf;
    try{
      if(!d.image)pdf=await openPDF(d.bytes);
      const p=d.pages[pos],k=Math.min(1450/p.w,1750/p.h);canvas.width=Math.round(p.w*k);canvas.height=Math.round(p.h*k);
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);await drawSource(d,pos,ctx,0,0,canvas.width,canvas.height,pdf);
    }catch{$('onum').textContent='请查看本地原件'}finally{if(pdf)await pdf.destroy();$('oprev').disabled=pos===0;$('onext').disabled=pos===d.pages.length-1}
  }
  click('oprev',()=>{pos--;render()});click('onext',()=>{pos++;render()});render();
}
async function importFiles(files){
  if(loading||printing||!files.length)return;
  loading=true;version++;draw++;enable(false);$('app').inert=true;$('sheet').hidden=true;
  try{
    const r=await ingest(b,files);
    if(r.added||r.failed)changed();
    selected=r.first||selected;
    toast(r.msg);
  }finally{$('app').inert=false;loading=false;refresh(selected)}
}
async function ingest(b,files){
  let non=0,ocr=[],size=b.docs.reduce((s,d)=>s+(d.bytes?.length||0),0),added=0,failed=0,skipped=0,first=null,stop='';
  function fail(name,msg){failed++;b.docs.push({name,kind:X,on:false,pages:[],error:msg})}
  async function add(source,bytes){
    if(b.docs.length>300||size+bytes.length>180*MB)throw Error('已到本批上限，请分批导入');
    const name=source.split('/').pop();
    if(!bytes.length||bytes.length>50*MB){fail(name,'单份材料请控制在 50 MB 以内');return}
    status('正在读取第 '+(added+failed+1)+' 份材料…');
    if(/\.ocr\.json$/i.test(name)){ocr.push({name,bytes});return}
    const hash=await digest(bytes);
    if(b.docs.some(d=>d.hash===hash&&d.bytes?.length===bytes.length&&d.bytes.every((x,i)=>x===bytes[i]))){b.skipped++;skipped++;return}
    const d={name,source,bytes,hash,pages:[],on:true};
    try{await inspect(d)}
    catch(e){fail(name,e.message);return}
    if(d.kind===P)non++;
    if(d.kind===F)b.docs.splice(b.docs.indexOf(b.slip),0,d);else b.docs.push(d);
    size+=bytes.length;added++;first=first||d;
  }
  try{
    for(const f of files){
      if(b.docs.length>300)throw Error('本次已达 300 项，请分批导入');
      if(f.size>50*MB){fail(f.name,'单份文件或 ZIP 不超过 50 MB');continue}
      const data=new Uint8Array(await f.arrayBuffer()),name=f.webkitRelativePath||f.name;
      if(/\.zip$/i.test(name)){
        try{for await(const part of unzip(data)){
          if(b.docs.length>300)throw Error('本次已达 300 项');
          if(part.error)fail(part.name,part.error);else await add(name+'/'+part.name,part.bytes);
        }}catch(e){fail(name,'压缩包未完全导入，请在本机解压。'+e.message)}
      }else await add(name,data);
    }
  }catch(e){stop=e.message}
  for(const item of ocr)try{applyOCR(b,item);added++}catch(e){fail(item.name,e.message)}
  return {first,failed,added,stop,msg:(stop||'已导入 '+added+' 份')+(non?' · '+non+' 份非发票或未识别，请核对分类':'')+(failed?' · '+failed+' 份不可用':'')+(skipped?' · 跳过重复 '+skipped+' 份':'')};
}
click('pick',()=>$('filePicker').click());click('folder',()=>$('folderPicker').click());
click('drop',e=>{if(!e.target.closest('button'))$('filePicker').click()});
$('drop').onkeydown=e=>{if(e.target===$('drop')&&e.key==='Enter')$('filePicker').click()};
for(const id of ['filePicker','folderPicker'])$(id).onchange=()=>{const files=[...$(id).files];$(id).value='';importFiles(files)};
window.ondragover=e=>{e.preventDefault();$('drop').classList.add('over')};
window.ondragleave=()=>$('drop').classList.remove('over');
window.ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');if(!$('modal').open)importFiles([...e.dataTransfer.files])};
click('export',()=>{
  if(!reviewed)return;
  const url=URL.createObjectURL(new Blob([reviewed],{type:'application/pdf'})),link=document.createElement('a');
  link.href=url;link.download='报销打印_'+Date.now()+'.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  b.used=true;archive('已请求导出');toast('已请求下载 '+c.pages.length+' 页 PDF，请在浏览器中确认保存')
});
function clearPrint(){for(const img of $('paper').children)URL.revokeObjectURL(img.src);$('paper').replaceChildren()}
window.addEventListener('afterprint',()=>{clearPrint();toast('打印窗口已关闭，请核对实际出纸')});
click('print',async()=>{
  if(!result||!reviewed||printing)return;
  printing=true;$('app').inert=true;clearPrint();
  try{
    for(let i=0;i<result.numPages;i++){
      status('正在准备打印 '+(i+1)+' / '+result.numPages);
      const a=await paint(result,i,W),blob=await new Promise(resolve=>a.toBlob(resolve,'image/png'));release(a);
      const image=new Image();image.src=URL.createObjectURL(blob);$('paper').append(image);await image.decode();
    }
    b.used=true;archive('调起打印 · 出纸未确认');status('');window.print();
  }catch{clearPrint();toast('浏览器打印准备失败，请导出 PDF 后打印')}
  finally{status('');$('app').inert=false;printing=false}
});

