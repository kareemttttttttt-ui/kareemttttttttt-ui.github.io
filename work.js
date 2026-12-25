// توزيع العمل اليومي (فكرة شيت الإكسل)
const WEEKS=['الأول','الثاني','الثالث','الرابع','الخامس'];
export function weekOf(date){const [y,m,d]=date.split('-').map(Number);let n=0;for(let i=1;i<=d;i++)if(new Date(y,m-1,i).getDay()===6)n++;return WEEKS[Math.max(n,1)-1]}
export const dayName=date=>new Date(date+'T12:00').toLocaleDateString('ar-EG',{weekday:'long'});
export function filterWork(list,f){return list.filter(w=>(!f.month||w.date.startsWith(f.month))&&(!f.lawyer||w.lawyer===f.lawyer)&&(!f.q||[w.client,w.required,w.place,w.done].join(' ').includes(f.q))).sort((a,b)=>b.date.localeCompare(a.date))}
export function toCSV(list){const cell=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  return '\ufeff'+[['التاريخ','العميل','المطلوب','مكان العمل','ما تم في العمل','المحامي','الأسبوع','الشهر','خلص؟'],...list.map(w=>[w.date,w.client,w.required,w.place,w.done,w.lawyerName,weekOf(w.date),w.date.slice(0,7),w.finished?'نعم':'لا'])].map(r=>r.map(cell).join(',')).join('\r\n')}
