const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
const fingerprint=v=>digest(new TextEncoder().encode(JSON.stringify(v)));
function recognize(d,raw){
  const text=raw.normalize('NFKC').replace(/[ \t　]/g,'').replace(/−/g,'-').replace(/\n+/g,'\n');
  const head=text.trim().split('\n').slice(0,2).join(' ');
  const ticket=/电子发票|增值税.{0,15}发票|数电发票|航空运输电子客票|发票号码?[:\n]?\d{6,24}/.test(text);
  const proof=/发票(?:清单|汇总|证明|说明|统计|台账)|行程(?:单|记录|明细)|报销明细|非发票|支付凭证|出差申请单|费用申请单/.test(head);
  const form=/费用报销单|差旅费报销单|报销合计|报销总额/.test(text);
  if(proof||!ticket&&!form||!ticket&&d.kind===T||/报销打印_\d+\.pdf$/i.test(d.name)){
    d.kind=!proof&&/出租车票|纸质车票|火车票|收据|购物小票|客运票/.test(head)?O:P;d.amount=d.tax=d.net=null;d.number='';d.red=false;
    if(!text.trim())d.hint='无文字层，按附件保留。请手填或导入本机 OCR 结果';
    if(/出差申请单|费用申请单/.test(head)){d.application=true;d.bill=text.match(/(?:单据编号|申请单号|单据号)[:]?([A-Za-z0-9._/-]+)/)?.[1]||''}
    return;
  }
  if(form&&!proof&&!d.image&&/费用报销单|差旅费报销单/.test(head))d.kind=F;
  if(d.kind===F){d.person=d.person||text.match(/申请人:?([一-鿿·]{2,12})(?=\n|$)/)?.[1]||''}
  if(d.kind!==T&&d.ocr&&ticket&&/价税合计|小写/.test(text))d.kind=T;
  if(d.kind!==T)return;
  d.invoiceCode=text.match(/发票代码:?\s*(\d{10,12})(?!\d)/)?.[1]||'';
  const date=text.match(/开票日期:?\s*(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})日?/);
  if(date){
    const iso=date.slice(1).map(n=>n.padStart(2,'0')).join('-');
    if(validDate(iso))d.date=iso;else d.hint='开票日无效，需手填';
  }
  const party=re=>text.match(re)?.[1]?.split(/(?:纳税人|统一社会|地址电话|销售方|购买方|开户行|税号)/)[0].trim()||'';
  d.buyer=party(/(?:购买方|购方)(?:信息)?[:\n]*(?:名称:?)?[:\n]*([^\n:]{2,90})/);
  d.seller=party(/(?:销售方|销方)(?:信息)?[:\n]*(?:名称:?)?[:\n]*([^\n:]{2,90})/);
  d.type=text.match(/电子发票\([^\n)]{1,24}\)|(?:增值税)?(?:电子)?(?:普通|专用)发票|数电发票|电子发票|航空运输电子客票/)?.[0]||'';
  const rateRows=raw.normalize('NFKC').split('\n').filter(x=>!/折扣|优惠率|占比|比例/.test(x)&&/(?:税\s*率|税\s*额|^\s*\*|\d+\.\d{2}\s*\d{1,2}%|免税|不征税)/.test(x))
    .map(x=>({line:x,rates:x.replace(/\s+%/g,'%').match(/(?<![\d.])(?:\d{1,2}(?:\.\d{1,3})?%|免税|不征税)/g)||[]})).filter(x=>x.rates.length);
  d.rateEvidence=rateRows.map(r=>r.line).join('\n').slice(0,2400);
  d.rate=[...new Set(rateRows.flatMap(r=>r.rates))].join(' / ');
  if(d.ocr&&/^\d+(?:\.\d+)?%$/.test(d.rate)&&d.net!=null&&d.tax!=null){
    const delta=d.net*cents(d.rate.slice(0,-1))-d.tax*10000n;
    if(delta>10000n||delta< -10000n){d.rate='';d.rateEvidence+=' · 税率读数与金额不符'}
  }
  const gross=[...text.matchAll(/(?:小写\)?|价税合计|含税总额)[:¥]*\s*(-?[\d,]+\.\d{2})(?!\d)/g)].map(m=>m[1].replaceAll(',',''));
  if(new Set(gross).size>1){d.amount=null;d.hint='票面合计冲突，请对照原票'}
  d.red=!!(d.red||d.amount<0n);
  d.requested=d.amount;
  if(!d.date||!d.seller||!d.buyer||d.net==null||!d.rate)d.conf=d.conf==='高'?'中':'低';
  if(!d.number||d.amount==null||d.red||d.ocr&&(!(d.score>=80)||d.net==null||d.tax==null||!gross.includes(fmt(d.amount))||!/^(?:\d{8}|\d{20})$/.test(d.number))||d.net!=null&&d.tax!=null&&d.net+d.tax!==d.amount)d.conf='低';
  if(new Set([...text.matchAll(/发票号码?:?(\d{6,24})/g)].map(m=>m[1])).size>1){
    d.kind=P;d.amount=null;d.hint='多张票合并，按附件保留，请逐票导入';
  }
}
function applyOCR(r,item){
  if(item.bytes.length>256000)throw Error('OCR 结果过大');
  const data=JSON.parse(new TextDecoder().decode(item.bytes));
  const d=r.docs.find(x=>x.hash===data.sha256&&x.image);
  if(!d||typeof data.text!=='string'||!data.text.trim())throw Error('缺少匹配原图或无 OCR 文字');
  if(d.edited)throw Error('已有手工核对，不覆盖');
  const tmp={...d,ocr:true};parseDoc(tmp,data.text);recognize(tmp,data.text);
  Object.assign(d,tmp,{conf:'低',hint:'本机 OCR · 逐项对照原图，未验真'});
}
click('detail',()=>{
  const lines=c.invoices,blocked=c.conflicts.size>0||lines.some(d=>d.red||d.amount==null||d.amount<0n||(!d.edited&&d.conf==='低')||!d.number||d.net!=null&&d.tax!=null&&d.amount!==d.net+d.tax);
  modal('报销明细 · 本地建议','<p>按整单发票预填，补助及证明附件不计入。同号重复只计一次，异常读数请对照原件。</p>'+
    lines.map((d,i)=>'<article class="entry"><div><b>'+esc(d.type||'票种待核对')+'　'+esc(d.number||'无票号')+'　'+esc(d.date)+'</b><br>'+esc(d.seller||'销方待核对')+' → '+esc(d.buyer||'购方待核对')+'<div class="note">金额 '+yuan(d.net)+'　税率 '+esc(d.rate||'待核对')+'　税额 '+yuan(d.tax)+'　申请 '+yuan(d.requested)+'　'+esc(d.purpose)+' · '+(d.edited?'已人工核对':(d.ocr?'本机 OCR · ':'')+'置信度 '+esc(d.conf))+'</div><pre>'+esc(d.rateEvidence)+'</pre></div><div class="actions"><b>'+yuan(d.amount)+'</b><button data-ticket="'+i+'">核对</button></div></article>').join('')+
    '<p class="warn">建议报销金额　'+(blocked?'暂不建议，核对缺项、重复票、红票或差额':yuan(c.face))+'　·　未提交</p><p>另有 '+b.docs.filter(d=>d.kind===P).length+' 份普通证明或未识别附件，不计入。实物凭证 '+c.loose+' 张。'+esc(notes.filter(t=>/重复票号|红票/.test(t)).join(' · '))+'</p>',!blocked&&c.face!=null?'仅按电子发票覆盖总额':null,()=>{b.manual.amount=fmt(c.face);refresh(b.slip)},true);
  $('dialogBody').querySelectorAll('[data-ticket]').forEach(btn=>btn.onclick=()=>{$('modal').close();go(lines[btn.dataset.ticket]);edit()});
});
click('pull',()=>$('pullPicker').click());
const forms=['claim','request','travel','other'];
async function intakeGroup(key,files){
  const manifest=files.find(x=>x.name==='source.json');
  let meta={},expected=[];
  if(manifest){
    if(manifest.size>65536)throw Error('清单过大');
    meta=JSON.parse(await manifest.text());
    if(!forms.includes(meta.form)||![meta.bill,meta.version].every(x=>typeof x==='string'&&/^[\w./-]{1,64}$/.test(x))||!Array.isArray(meta.files)||meta.files.length>300)throw Error('来源清单字段无效');
    meta={bill:meta.bill,version:meta.version,form:meta.form,status:typeof meta.status==='string'&&/^[A-Za-z0-9\u3400-\u9fff_-]{1,24}$/.test(meta.status)?meta.status:'未核验',files:meta.files.map(x=>({id:x.id,kind:x.kind,name:x.name,pages:x.pages})).sort((a,b)=>String(a.id).localeCompare(String(b.id)))};
    for(const e of meta.files){
      if(typeof e.id!=='string'||e.pages!=null&&(!Number.isInteger(e.pages)||e.pages<1||e.pages>100)||!/^[\w.-]{1,80}$/.test(e.id)||typeof e.name!=='string'||!/^[^|,，;；\r\n/\\]{1,128}$/.test(e.name)||!['form','invoice','attachment'].includes(e.kind))throw Error('附件清单无效');
      expected.push(e.name+'|'+(Number.isInteger(e.pages)&&e.pages>0?e.pages:1));
    }
    if(new Set(meta.files.map(x=>x.id)).size!==expected.length)throw Error('清单附件 ID 重复');
  }
  const r=fresh(),res=await ingest(r,files.filter(f=>f!==manifest));
  const reports=r.docs.filter(x=>x.kind===F||x.application);
  const bill=meta.bill||reports.find(x=>x.kind===F)?.bill||reports[0]?.bill||key;
  if(reports.filter(x=>x.kind===F).length>1||reports.some(x=>x.bill&&x.kind===F&&x.bill!==bill))throw Error('多张或不匹配的报销单，请分目录重试');
  const stamp=await fingerprint([meta.form,bill,meta.version,meta.files,r.docs.filter(d=>d.hash).map(d=>[meta.files?.find(x=>x.name===d.name)?.id||'',d.hash,d.ocr?d.raw:'']).sort(),r.docs.filter(d=>d.error).map(d=>d.name).sort()]);
  if([...catalog.values()].some(m=>m.stage==='source'&&m.fingerprint===stamp))return '已跳过重复导入 · '+bill;
  r.expected=expected.join('\n');
  r.title=bill+(meta.version?' · 版次 '+meta.version:'');
  const summary=calculate(r),miss=issues(r,summary).filter(x=>/缺件|缺页|未核对齐全/.test(x));
  r.info='本机 · '+(meta.form||'手工下载')+' · 来源状态 '+(meta.status||'未核验')+' · 套打 '+(reports.length?'有候选':'待补')+' / 普通附件 '+r.docs.filter(x=>x.kind===P&&!x.application).length+' / 发票 '+summary.invoices.length+' · '+(miss.join('、')||'清单待复核');
  const src={...r,stage:'source',fingerprint:stamp,time:Date.now(),metadata:meta};
  const draft={...r,id:uid(),stage:'queue',time:src.time,sourceID:src.id};
  await persist([src,draft]);
  return r.title+' · '+res.msg+' · '+r.info+' '+r.docs.filter(d=>d.error).map(d=>d.name+' '+d.error).join('，');
}
$('pullPicker').onchange=async()=>{
  const files=[...$('pullPicker').files];$('pullPicker').value='';if(!files.length)return;
  if(files.length>600||files.reduce((n,f)=>n+f.size,0)>300*MB)return alert('请分批选择，每批最多 600 个文件、300 MB');
  const groups=new Map(),messages=[];
  for(const f of files){
    if(f.name.startsWith('.')||/^(thumbs\.db|desktop\.ini)$/i.test(f.name))continue;
    const path=f.webkitRelativePath.split('/'),key=path.length>2?path[1]:path[0];
    if(!groups.has(key))groups.set(key,[]);groups.get(key).push(f);
  }
  $('app').inert=true;loading=true;
  try{
    for(const [key,items] of groups)try{messages.push(await intakeGroup(key,items))}
    catch(e){messages.push(key+' · 未导入，请核对后重试 · '+e.message)}
  }finally{$('app').inert=false;loading=false;refresh(selected)}
  modal('本机导入结果','<p>当前草稿已保留。缺少材料时补到原目录后重新导入，更新将另存一份。</p>'+messages.map(x=>'<article class="entry">'+esc(x)+'</article>').join('')+'<button id="seeQueue" class="primary">查看待打印</button>');
  click('seeQueue',()=>showRecords('queue'));
};
