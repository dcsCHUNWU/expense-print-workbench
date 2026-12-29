const TRIP='行程草稿';
function validDate(s){return /^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s}
const tripFields={start:'开始日期',end:'结束日期',from:'出发地',to:'目的地',depart:'出发时间',arrive:'到达时间',mode:'交通方式（本地）',cost:'申请金额（元）',fare:'其中交通费用',stay:'住宿（选填）',memo:'备注'};
function blankRow(day){return {start:day,end:day,from:'',to:'',mode:'',cost:'',memo:''}}
function validateTrip(t){
  if(!t.reason.trim()||t.reason.length>40)throw Error('请填写事由，最多 40 字');
  let total=0n;
  if(!t.rows.length||t.rows.length>60)throw Error('请保留 1 至 60 段行程');
  t.rows.forEach((r,i)=>{
    const fail=s=>{throw Error('第 '+(i+1)+' 段'+s)};
    if(!validDate(r.start)||!validDate(r.end)||r.start>r.end||i&&r.start<t.rows[i-1].end)fail('日期无效或早于上一段结束日期');
    if(!r.from.trim()||!r.to.trim()||r.from.trim()===r.to.trim())fail('请填写不同的起止地');
    if(!/^\d{1,9}(\.\d{1,2})?$/.test(r.cost))fail('请填写非负申请金额，最多两位小数');
    if(r.start===r.end&&r.depart&&r.arrive&&r.arrive<r.depart)fail('当天到达时间早于出发');
    if(r.fare&&(!/^\d{1,9}(\.\d{1,2})?$/.test(r.fare)||cents(r.fare)>cents(r.cost)))fail('交通费用须在申请金额内');
    total+=cents(r.cost);
  });
  return total;
}
function travel(){
  const doc=b.docs.find(d=>d.kind===TRIP);
  const now=new Date(),day=new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const t=copy(b.tripDraft||doc?.trip||{reason:'',rows:[blankRow(day)]});
  modal('编辑出差行程','<p class="note">本地申请草稿，未提交。编辑中自动暂存，保存后更新打印页。</p><label class="stretch">出差事由<input id="reason" maxlength="40" value="'+esc(t.reason)+'"></label><div id="legs"></div><div class="row"><button id="addLeg">＋ 添加行程</button><b id="budget"></b></div>','保存并预览',()=>{
    validateTrip(t);
    const d=doc||{name:'出差行程单',kind:TRIP,on:true};
    d.trip=t;d.on=true;d.pages=Array.from({length:Math.ceil(t.rows.length/8)},()=>({w:595,h:842}));
    if(!doc)b.docs.push(d);
    delete b.tripDraft;selected=d;refresh(d);view('preview');
  },true);
  function update(){
    b.tripDraft=t;updateDesk();
    try{$('budget').textContent='申请合计  '+yuan(validateTrip(t));$('err').textContent=''}
    catch(e){$('budget').textContent='合计待核对';$('err').textContent=e.message}
  }
  function render(){
    $('legs').innerHTML=t.rows.map((r,i)=>'<section class="leg"><div class="row"><b>行程 '+(i+1)+'</b><div class="actions">'+['上移','下移','删除'].map((name,k)=>'<button data-step="'+k+'" '+((k===0&&!i||k===1&&i===t.rows.length-1||k===2&&t.rows.length===1)?'disabled':'')+'>'+name+'</button>').join('')+'</div></div><div class="formGrid">'+Object.entries(tripFields).map(([key,name])=>'<label>'+name+'<input data-field="'+key+'" maxlength="'+(key==='memo'?36:12)+'" type="'+(['start','end'].includes(key)?'date':['depart','arrive'].includes(key)?'time':'text')+'" value="'+esc(r[key])+'"></label>').join('')+'</div></section>').join('');
    document.querySelectorAll('.leg').forEach((node,i)=>{
      node.querySelectorAll('input').forEach(el=>el.oninput=()=>{t.rows[i][el.dataset.field]=el.value;update()});
      node.querySelectorAll('button').forEach(el=>el.onclick=()=>{
        const k=+el.dataset.step,j=k===0?i-1:i+1;
        if(k===2)t.rows.splice(i,1);else [t.rows[i],t.rows[j]]=[t.rows[j],t.rows[i]];
        render();update();
      });
    });
  }
  $('reason').oninput=()=>{t.reason=$('reason').value;update()};
  click('addLeg',()=>{
    if(t.rows.length>=60){$('err').textContent='单次最多 60 段';return}
    const prev=t.rows.at(-1);t.rows.push({...blankRow(prev.end),from:prev.to});
    render();update();$('addLeg').scrollIntoView({block:'nearest'});
  });
  render();update();
}
click('travelNew',()=>{const r=fresh();r.title='出差申请';r.slip.on=false;start(r);travel()});
click('trip',travel);
function drawTrip(g,d,page,person){
  const t=d.trip,total=validateTrip(t);
  function line(s,x,y,w,size=44,color='#182c3c'){
    g.font=size+'px "Microsoft YaHei","PingFang SC",sans-serif';g.fillStyle=color;g.fillText(s,x,y,w);
  }
  line('出差行程单',150,240,1400,84);
  line('本地草稿  ·  未提交',1630,235,690,48,'#975221');
  line('申请人  '+(person||'待填写'),150,375,1600);
  line('事由  '+t.reason,150,475,2170);
  t.rows.slice(page*8,page*8+8).forEach((r,i)=>{
    const y=590+310*i;
    g.fillStyle='#eff5f5';g.fillRect(150,y,2180,102);
    line((page*8+i+1)+'    '+r.from+'  →  '+r.to,184,y+68,1290,50);
    line('申请金额   '+yuan(cents(r.cost)),1590,y+68,700,44);
    line(r.start+' '+(r.depart||'')+'   至   '+r.end+' '+(r.arrive||'')+'     交通 '+(r.mode||'—')+'  '+(r.fare||''),185,y+182,2070);
    line('住宿 '+(r.stay||'—')+'      备注   '+(r.memo||'—'),185,y+256,2070,40);
  });
  line('整单申请合计    '+yuan(total),150,3260,1700,56);
  line((page+1)+'  /  '+d.pages.length,2060,3260,230);
}
