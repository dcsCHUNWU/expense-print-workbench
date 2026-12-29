function amountEvidence(raw){
  const s=raw.normalize('NFKC').replace(/\s/g,'').replace(/−/g,'-');
  if(!/价税合计|小写/.test(s)||!/税率|税额/.test(s)||/发票汇总|证明|非发票|行程记录|报销单|发票清单/.test(s))return null;
  const values=re=>[...s.matchAll(re)];
  const numbers=values(/号码[^\d]{0,4}(\d{20})(?!\d)/g);
  const words=values(/小写\)?[:元]?¥?(-?\d{1,12})([.,])(\d{2})(?!\d)/g);
  if(numbers.length!==1||words.length!==1)return null;
  const gross=cents(words[0][1]+'.'+words[0][3]);
  const totals=values(/合计[:]?¥(-?\d{1,12}\.\d{2})¥(-?\d{1,12}\.\d{2})(?!\d)/g);
  const lines=values(/(?<![\d.])(-?\d{1,12}\.\d{2})(\d{1,2})%(-?\d{1,12}\.\d{2})(?!\d)/g);
  const result={number:numbers[0][1],gross,decimal:words[0][2]==='.',marked:s.includes('发票号码'),red:/红票|红字|红冲|负数发票/.test(s)};
  if(totals.length===1){
    result.net=cents(totals[0][1]);result.tax=cents(totals[0][2]);
    result.check=result.net+result.tax===gross;
  }
  if(lines.length===1){
    const [,net,pct,tax]=lines[0];
    const diff=cents(net)*BigInt(pct)-cents(tax)*100n;
    if(cents(net)+cents(tax)===gross&&diff>=-50n&&diff<=50n){
      result.line={net:cents(net),tax:cents(tax),rate:pct+'%'};
    }
  }
  return result;
}
function combineReadings(a,z){
  const one=amountEvidence(a.raw),two=amountEvidence(z.raw);
  if(!one&&!two)return a;
  const x=one||two,y=one&&two;
  if(!x.marked&&!y?.marked&&!/发票/.test(a.raw+z.raw)&&!x.line&&!x.check)return a;
  const result={...a,kind:T,ocr:true,conf:'低',number:x.number,amount:x.decimal?x.gross:null,red:!!(x.red||y?.red||x.gross<0n),raw:a.raw.slice(0,6000)+'\n—— 原始分辨率 ——\n'+z.raw.slice(0,6000)};
  const both=y&&x.number===y.number&&x.gross===y.gross&&(x.decimal||y.decimal);
  if(y&&!both){result.amount=null;result.hint='两次读数冲突';return result}
  const check=[one,two].find(t=>t?.check),line=one?.line||two?.line;
  if(check){result.net=check.net;result.tax=check.tax}
  if(line&&(!check||check.net===line.net&&check.tax===line.tax)){
    result.net=line.net;result.tax=line.tax;result.rate=line.rate;result.rateEvidence='票面明细行 · '+line.rate;
  }
  if(both&&check&&line&&(x.marked||y.marked)&&!result.red&&a.score>=65&&z.score>=65&&
    x.check!==false&&y.check!==false&&line.net===check.net&&line.tax===check.tax&&
    (!one.line||!two.line||one.line.rate===two.line.rate)&&
    [a,z].every(r=>(r.amount==null||r.amount===x.gross)&&(!r.number||r.number===x.number)&&!r.red)){
    result.conf='中';result.amount=x.gross;result.requested=x.gross;result.hint='';
    result.consensus=true;
  }
  return result;
}
