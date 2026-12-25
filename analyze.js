// تحليل بقواعد ثابتة داخل التلفون
export const norm = s => String(s).replace(/[\u064b-\u0652ـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
export const iso = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
export function analyze(text, clients, clientId, depts=[], today=new Date()){
  const t = norm(text), has = (s,...w) => w.some(x => s.includes(norm(x))), questions = [];
  if(!clientId){
    let f = clients.filter(c => (c.phone && t.includes(c.phone)) || t.includes(norm(c.name)));
    if(!f.length){ const words = t.split(/[\s،,.؛]+/); f = clients.filter(c => words.includes(norm(c.name).split(' ')[0])); }
    if(f.length===1) clientId = f[0].id;
    else questions.push(f.length ? 'فيه أكتر من عميل بالاسم ده: اختاره من القائمة.' : 'مين العميل؟ اختاره من القائمة.');
  }
  let add = null;
  if(has(t,'بعد بكرة')) add = 2; else if(has(t,'بكرة','غدا')) add = 1; else if(has(t,'النهارده','اليوم')) add = 0;
  else {
    const days = [['يوم الحد','الاحد'],['الاتنين','الاثنين'],['التلات','الثلاثاء'],['الاربع'],['الخميس'],['الجمعة'],['السبت']];
    const i = days.findIndex(w => has(t,...w));
    if(i>=0) add = (i - today.getDay() + 7) % 7 || 7;
  }
  const due = add===null ? '' : iso(new Date(today.getFullYear(), today.getMonth(), today.getDate()+add));
  const parts = text.split(/[،,.؛\n]/).map(p=>p.trim()).filter(Boolean);
  const next = parts.filter(p => has(norm(p),'اتفقنا','لازم','محتاج','هبعت','هكلم','المعاينة','مستني')).join('، ');
  if(!next) questions.push('إيه الخطوة الجاية؟ (مثلًا: لازم أبعت العرض بكرة)');
  else if(!due) questions.push('ميعاد الخطوة الجاية إمتى؟ (مثلًا: بكرة أو يوم الأحد)');
  const status = has(t,'مستني العميل','مستني رد العميل') ? 'بانتظار العميل' : has(t,'مستني') && has(t,'قسم') ? 'بانتظار قسم آخر' : 'جديدة';
  const dept = depts.find(d => d && t.includes(norm(d).replace(/^ال/,''))) || '';
  const priority = has(t,'مستعجل','ضروري','شكوى') ? 'عالية' : 'عادية';
  return {clientId: clientId||'', next, due, status, dept, priority, questions};
}
