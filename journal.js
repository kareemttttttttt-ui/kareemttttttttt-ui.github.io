// اليومية بالخانات: بنود + مصاريف
export const num=v=>Number(String(v).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace('٫','.'))||0;
export function parse(get){
  const [p,c,f,d,n,q]=['place','client','file','done','next','need'].map(get);
  const entries=d.map((done,i)=>({place:p[i].trim(),client:c[i].trim(),file:f[i].trim(),done:done.trim(),next:n[i],need:q[i].trim()})).filter(x=>x.done);
  const items=get('item'), expenses=get('amount').map((a,i)=>({amount:num(a),item:items[i].trim()})).filter(x=>x.amount);
  return {entries,expenses,total:expenses.reduce((s,x)=>s+x.amount,0)};
}
const block=e=>`<div class="row" data-entry><input name="place" placeholder="المكان (محكمة العباسية)"><input name="client" list="clientNames" placeholder="العميل"><input name="file" placeholder="رقم الملف"><textarea name="done" placeholder="تم ..."></textarea><label>المتابعة الجاية <input type="date" name="next"></label><input name="need" placeholder="المطلوب (لو فيه)"></div>`;
const expense=`<div data-expense><input name="amount" inputmode="decimal" placeholder="المبلغ" size="7"> <input name="item" placeholder="البند"></div>`;
export function journalPage(S,e,row,today,canDel,month){
  const list=S.journal.filter(j=>j.date.startsWith(month)).sort((a,b)=>b.date.localeCompare(a.date)), sum={};
  list.forEach(j=>sum[j.author]=(sum[j.author]||0)+j.total);
  return `<datalist id="clientNames">${S.clients.map(c=>`<option value="${e(c.name)}">`).join('')}</datalist>
  <form data-a="journal"><label>التاريخ <input type="date" name="date" value="${today}" required></label>
  <div id="entries" style="width:100%">${block()}</div><button type="button" data-add="entry">+ بند</button>
  <h3 style="width:100%">مصاريف</h3><div id="expenses" style="width:100%">${expense}</div><button type="button" data-add="expense">+ مصروف</button><button class="on">حفظ اليومية</button></form>
  <p><label>الشهر <input type="month" data-month value="${month}"></label></p>`
  +Object.entries(sum).map(([n,t])=>row(`مصاريف ${e(n)}: <b>${t} ج</b>`)).join('')
  +list.map(j=>row(`<b>${e(j.date)} | ${e(j.author)}</b>`+j.entries.map(x=>`<p><b>${e([x.place,x.client,x.file&&'ملف '+x.file].filter(Boolean).join(' - '))}</b><br><span style="white-space:pre-line">${e(x.done)}</span>${x.need?'<br>المطلوب: '+e(x.need):''}${x.next?'<br>المتابعة: '+e(x.next):''}</p>`).join('')
    +j.expenses.map(x=>`${x.amount} ج ${e(x.item)}`).join('<br>')+(j.total?`<br><b>الإجمالي: ${j.total} ج</b>`:'')+(canDel?` <button data-del="journal:${j.id}">مسح</button>`:''))).join('');
}
export const addBlock=kind=>document.getElementById(kind==='entry'?'entries':'expenses').insertAdjacentHTML('beforeend',kind==='entry'?block():expense);
// مسودة محفوظة على التلفون لحد ما اليومية تتحفظ
export const saveDraft=form=>localStorage.setItem('journalDraft',JSON.stringify([...new FormData(form)]));
export function restoreDraft(){
  const form=document.querySelector('[data-a=journal]'), data=JSON.parse(localStorage.getItem('journalDraft')||'null'); if(!form||!data)return;
  const count=n=>data.filter(x=>x[0]===n).length;
  for(let i=1;i<count('done');i++)addBlock('entry'); for(let i=1;i<count('amount');i++)addBlock('expense');
  const seen={}; data.forEach(([n,v])=>{const i=seen[n]=(seen[n]??-1)+1;const el=form.querySelectorAll(`[name=${n}]`)[i];if(el)el.value=v});
}
