const T='发票',F='报销单',P='证明附件',O='其他凭证',S='粘贴单',X='待补件';
function cents(n){
  const s=String(n??'').trim();
  if(!s)return null;
  if(!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(s))throw Error('金额最多 12 位整数、2 位小数，请输入数字');
  const [a,b='']=s.replace('-','').split('.');
  return BigInt(a+b.padEnd(2,'0'))*(s.startsWith('-')?-1n:1n);
}
const fmt=n=>n==null?'':(n<0n?'-':'')+(n<0n?-n:n)/100n+'.'+String((n<0n?-n:n)%100n).padStart(2,'0');
const yuan=n=>n==null?'待核对':'¥ '+fmt(n);
function upper(n){
  if(n==null)return '';
  let v=n<0n?-n:n;
  if(v>=100000000000000n)throw Error('大写金额超出范围');
  const d='零壹贰叁肆伍陆柒捌玖',a=String(v/100n),j=Number(v/10n%10n),f=Number(v%10n);
  let s='',zero=false;
  for(let i=0;i<a.length;i++){
    const p=a.length-1-i,k=Number(a[i]);
    if(k){if(zero&&s)s+='零';s+=d[k]+['','拾','佰','仟'][p%4];zero=false}else zero=true;
    if(p&&p%4===0&&Number(a.slice(Math.max(0,i-3),i+1)))s+=p===8?'亿':'万';
  }
  return (n<0n?'负':'')+(s||'零')+'元'+(j?d[j]+'角':'')+(f?(!j&&s?'零':'')+d[f]+'分':'')+(j+f?'':'整');
}
function parseDoc(o,raw){
  const t=raw.normalize('NFKC').replace(/[ \t　]/g,'').replace(/−/g,'-'), a=t.replace(/[\r\n]/g,''), heading=t.trimStart().split(/\r?\n/)[0];
  const [form,proof,formName,ticket]=rules.categories.map(x=>new RegExp(x));
  const text=(key,i=0)=>new RegExp(rules.fields[key][i],'i').exec(t)?.[1]||'';
  const val=(key,i=0)=>cents(new RegExp('(?:'+rules.fields[key][i]+')'+rules.suffix,'i').exec(t)?.[1]?.replace(/,/g,''));
  o.kind=proof.test(heading+o.name)?P:!o.image&&(form.test(a)||formName.test(o.name))?F:ticket.test(a)||o.name.includes(T)?T:P;
  o.raw=raw.slice(0,12000);o.conf='低';o.hint='';
  if(o.kind===F){
    o.bill=text('Bill');o.person=text('Person');o.amount=val('Amount');o.approved=val('Approved');o.requested=val('Requested');o.allow=val('Allowance');
  }else if(o.kind===T){
    o.number=text('Number');o.amount=val('Amount',1)??val('Amount',2);
    const totals=t.match(/(?:^|\n)合计[:：]?[¥￥](-?[\d,]+\.\d{2})[¥￥](-?[\d,]+\.\d{2})(?!\d)/);
    o.net=val('Net')??cents(totals?.[1]?.replace(/,/g,''));
    o.tax=val('Tax')??cents(totals?.[2]?.replace(/,/g,''))??val('Tax',1);
    o.rate=[...new Set(t.match(/(?<![\d.])(?:\d{1,2}(?:\.\d{1,3})?%|免税|不征税)/g))].slice(0,6).join(' / ');
    o.red=/红字|红冲|红票|负数发票/.test(a+o.name);
  }
  if(o.amount!=null)o.conf=o.kind===T&&o.number&&o.tax!=null?'高':'中';
  if(o.kind===P&&/出差申请单|费用申请单|行程|证明/.test(a))o.conf='中';
  if(!a)o.hint='无文字层，请看原件手填';
  if([...a.matchAll(/第\d+页[,/]?共(\d{1,4})页|第?\d+\/(\d{1,3})页/g)].some(m=>Number(m[1]||m[2])>o.pages.length))o.hint='页码提示可能缺页';
}
function pairable(d){
  const [min,max,w,h]=rules.limits,p=d.pages[0];
  return d.kind===T&&!d.single&&d.pages.length===1&&p.w/p.h>=min&&p.w/p.h<=max&&p.w<=w&&p.h<=h;
}
function layout(docs,pair){
  const pages=[];
  for(const d of docs)if(d.on&&!d.error)d.pages.forEach((_,i)=>{
    const last=pages[pages.length-1],part={d,i};
    if(pair&&pairable(d)&&last?.length===1&&pairable(last[0].d))last.push(part);
    else pages.push([part]);
  });
  return pages;
}
const sum=(ds,key='amount')=>ds.length&&ds.every(d=>d[key]!=null)?ds.reduce((s,d)=>s+d[key],0n):null;
function needsCheck(d){
  return d.amount==null||d.kind===T&&(!d.edited&&(d.conf==='低'||d.red||d.amount<0n)||d.tax!=null&&d.net!=null&&d.net+d.tax!==d.amount);
}
function uniqueInvoices(ds){
  const groups=new Map(),duplicates=new Set(),conflicts=new Set();
  for(const d of ds){
    if(d.kind!==T||!d.number)continue;
    if(!groups.has(d.number))groups.set(d.number,[]);
    groups.get(d.number).push(d);
  }
  for(const rows of groups.values()){
    const separate=rows.every(d=>d.invoiceCode&&d.number.length<=8);
    for(const key of new Set(rows.map(d=>separate?d.invoiceCode:''))){
      const copies=rows.filter(d=>!separate||d.invoiceCode===key);
      if(copies.length<2)continue;
      const priority=d=>(d.edited?8:0)+(needsCheck(d)?0:4)+(d.ocr?0:2)+(d.conf==='高'?1:0);
      copies.sort((a,b)=>priority(b)-priority(a)||a.hash?.localeCompare(b.hash));
      const different=['amount','net','tax','date','invoiceCode','red'].some(k=>new Set(copies.map(d=>d[k]).filter(x=>x!=null&&x!=='')).size>1);
      if(different)for(const d of copies)conflicts.add(d);
      for(const d of copies.slice(1))duplicates.add(d);
    }
  }
  return {duplicates,conflicts};
}
function calculate(b){
  const valid=b.docs.filter(d=>!d.error),forms=valid.filter(d=>d.kind===F),claim=forms.length===1?forms[0]:null;
  const {duplicates,conflicts}=uniqueInvoices(valid);
  const invoices=valid.filter(d=>d.kind===T&&!duplicates.has(d)),vouchers=valid.filter(d=>d.kind===O||d.kind===T&&!duplicates.has(d));
  const held=conflicts.size||invoices.some(needsCheck),face=held?null:sum(invoices),total=claim?.amount??null,tax=held?null:sum(invoices,'tax'),digital=conflicts.size||vouchers.some(needsCheck)?null:sum(vouchers),loose=Number(b.loose||0),cash=loose&&b.itemize&&b.receipts?.length===loose?sum(b.receipts):null;
  const actual=loose?cash==null||vouchers.length&&digital==null?null:(digital??0n)+cash:digital;
  const auto=[total,actual,claim?.requested,claim?.approved,vouchers.length||loose?actual:total][b.basis],amount=b.manual.amount??fmt(auto);
  const count=b.manual.count??String(loose+(b.byPage?vouchers.reduce((s,d)=>s+d.pages.length,0):vouchers.length));
  const person=b.manual.person??(claim?.person||b.personDefault||''),pages=layout(valid,b.pair);
  let words='',error='';
  try{words=upper(cents(amount));if(!/^\d{1,4}$/.test(count))throw Error('张数请填 0 至 9999 的整数');if(person.length>20)throw Error('请核对报销人姓名')}catch(e){error=e.message}
  return {duplicates,conflicts,cash,loose,claim,forms,vouchers,invoices,face,total,tax,actual,amount,auto,count,person,pages,words,error,valid};
}
function issues(b,c){
  const out=[],skip=c.valid.filter(d=>!d.on&&!c.duplicates.has(d));
  const entries=b.expected.split(/[,，;；\n]/).map(x=>x.trim()).filter(Boolean);
  if(!entries.length)out.push('未核对齐全 · 可填写应有清单');
  for(const line of entries){
    const [name,n='1',...more]=line.split('|');
    if(!name||more.length||!/^[1-9]\d{0,3}$/.test(n)){out.push('清单格式有误 '+line);continue}
    const found=c.valid.filter(d=>[d.name,d.name.replace(/\.[^.]+$/,''),d.number].some(x=>x&&x.toLowerCase()===name.toLowerCase()));
    if(!found.length)out.push('缺件 '+name);
    else if(found.length>1)out.push('清单重名 '+name);
    else if(found[0].pages.length<Number(n))out.push('缺页 '+line);
  }

  if(!c.claim)out.push(c.forms.length?'多份报销单，请核对是否同一笔':'未导入正式套打报销单');
  if(c.loose&&c.cash==null)out.push('纸票金额未齐，凭证合计待核对，可手填总额');
  if(!c.vouchers.length&&!c.loose)out.push('未导入需粘贴凭证');
  if(c.total!=null&&c.face!=null&&c.total!==c.face)out.push('报销与票面相差 '+fmt(c.total-c.face)+' 元，请核对补助等项目');
  if(c.claim?.requested!=null&&c.claim.approved!=null&&c.claim.requested!==c.claim.approved)out.push('申请与核定金额不同，请确认取数依据');
  if(b.slip.on&&(!c.person||!c.amount))out.push('粘贴单姓名或金额未填');
  if(b.tripDraft)out.unshift('行程有暂存修改，请先保存行程再打印新版');
  if(b.changed)out.unshift('来源已变，请重新核对。手填值仍保留');
  if(b.skipped)out.push('跳过 '+b.skipped+' 份内容相同的重复文件');
  for(const d of b.docs){
    if(d.error){out.push(d.name+' · '+d.error);continue}
    if(d.kind===P&&!d.edited)out.push(d.name+' · 非发票或未识别，按附件保留，不计票额');
    if(d.kind===T){
      if(c.duplicates.has(d)){out.unshift('重复票号 '+d.number+(c.conflicts.has(d)?'，票面冲突，暂停自动合计':'，只计一份'));continue}
      if(!d.edited&&d.conf==='低')out.push(d.name+' · 低置信度，请核对识别原文');
      const miss=[['number','票号'],['net','不含税金额'],['rate','税率'],['tax','税额']].filter(([k])=>d[k]==null||d[k]==='').map(v=>v[1]);
      if(miss.length)out.push(d.name+' 待核对 '+miss.join('、'));
      if(d.net!=null&&d.tax!=null&&d.amount!=null&&d.net+d.tax!==d.amount)out.push(d.name+' 金额加税额与票面不符');
    }
    if(d.red||d.amount<0n)out.unshift(d.name+' 疑似红票，请核对正负');
    if([T,O].includes(d.kind)&&d.amount==null)out.push(d.name+' 金额未识别');
    if(d.hint)out.push(d.name+' '+d.hint);
  }
  if(skip.length)out.push('本次未选 '+skip.map(d=>d.name).join('、'));
  return out;
}
