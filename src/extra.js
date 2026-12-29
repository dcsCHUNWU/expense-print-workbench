function kindLabel(k){return ({[T]:'电子发票',[F]:'正式套打',[O]:'其他报销凭证',[P]:'普通证明附件'})[k]||k}
function paperSync(){
  if(document.activeElement!==$('loose'))$('loose').value=c.loose;
  $('less').disabled=!c.loose;$('more').disabled=c.loose>=9999;
  $('actual').textContent=yuan(c.actual);
  $('looseInfo').textContent=c.loose?b.itemize?'明细合计 '+yuan(c.cash):'仅记张数，纸票未计金额':'';
  $('looseInfo').hidden=!c.loose;
  const first=notes.find(t=>/缺件 |缺页 |来源已变|疑似红票|重复票号|金额未识别|低置信度|不可用|请先保存行程|不符/.test(t));
  $('alertLine').textContent=c.error||first||(!c.amount&&b.slip.on?'请核对总金额':!b.expected?'材料未核对齐全 ›':'查看打印前核对 ›');
  $('alertLine').classList.toggle('critical',!!(c.error||first));
  $('amount').style.fontSize=c.amount.length>10?'19px':'';
}
function setLoose(n){
  b.loose=Math.min(9999,Math.max(0,n));changed();refresh(b.slip);
}
$('loose').oninput=e=>{
  const v=e.target.value;
  if(!/^\d{0,4}$/.test(v)){e.target.value=c.loose;toast('实物数量请填 0 至 9999');return}
  setLoose(Number(v));
};
$('loose').onblur=()=>$('loose').value=c.loose;
click('more',()=>setLoose(c.loose+1));click('less',()=>setLoose(c.loose-1));
click('alertLine',()=>$('review').click());
click('breakdown',()=>{
  modal('实物票 · 可选明细','<p>已登记 '+c.loose+' 张未导入的纸票，不生成打印页。已作为电子文件计数的票请勿重复登记。</p><label class="stretch">备注<input id="memo" maxlength="80" value="'+esc(b.looseNote)+'" placeholder="例如，出租车票和收据"></label><p><label><input type="checkbox" id="itemize" '+(b.itemize?'checked':'')+'> 逐张录入金额</label></p><div id="amountLines"><p>每行一个金额，按登记张数填写。填全才计入实际凭证合计。停用明细会保留输入并停止计入。</p><textarea aria-label="逐张金额" id="values" rows="6" placeholder="12.50&#10;30.00">'+esc((b.receipts||[]).map(r=>fmt(r.amount)).join('\n'))+'</textarea></div><p class="note">可在金额与计数依据中选实际凭证合计。已手填的总金额与总张数优先。请本人确认凭证是否符合公司政策。</p>','保存明细',()=>{
    const a=$('values').value.trimEnd(),vals=a?a.split(/\r?\n/).map(v=>({amount:cents(v)})):[];
    if($('itemize').checked&&vals.length>c.loose)throw Error('明细超过已登记数量，请核对实物张数');
    b.receipts=vals;b.itemize=$('itemize').checked;b.looseNote=$('memo').value.trim();changed();refresh(b.slip);
  });
  $('itemize').onchange=()=>$('amountLines').hidden=!$('itemize').checked;$('itemize').onchange();
});
function setPersonal(p){
  prefs={name:p.name || ''};
  b.personDefault=prefs.name;refresh(b.slip);
}
