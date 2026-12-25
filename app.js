import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth,initializeAuth,inMemoryPersistence,signInWithEmailAndPassword,createUserWithEmailAndPassword,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getFirestore,collection,doc,getDoc,getDocs,setDoc,addDoc,updateDoc,writeBatch,query,where,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {firebaseConfig} from './config.js';
import {analyze,iso,norm} from './analyze.js';
import {weekOf,dayName,filterWork,toCSV} from './work.js';
import {parse,journalPage,addBlock,saveDraft,restoreDraft} from './journal.js';
const app=document.getElementById('app');
if(firebaseConfig.apiKey==='PUT_HERE'){app.textContent='لسه محتاج تحط بيانات Firebase في ملف config.js';throw new Error('config')}
const fb=initializeApp(firebaseConfig), auth=getAuth(fb), db=getFirestore(fb);
const adder=initializeAuth(initializeApp(firebaseConfig,'adder'),{persistence:inMemoryPersistence});
const BASE=['جديدة','قيد التنفيذ','بانتظار قسم آخر','بانتظار العميل','متأخرة','مكتملة','ملغاة'];
let STATUSES=BASE, me, S, tab='الرئيسية', msg='';
const e=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const opts=(l,sel,blank)=>(blank?`<option value="">${blank}</option>`:'')+l.map(x=>`<option value="${e(x.id??x)}" ${(x.id??x)===sel?'selected':''}>${e(x.name??x)}</option>`).join('');
const row=(h,late)=>`<div class="row ${late?'late':''}">${h}</div>`;
const PERMS={view:'يشوف كل شغل قسمه',addClient:'يضيف عملاء',editClient:'يعدّل العملاء',editTask:'يعدّل المهام ويوزعها',del:'يمسح (لسلة المحذوفات)'};
const can=(p,u=me)=>u.role==='admin'||(u.perms?.[p]??(u.role==='manager'&&p!=='del'));
async function list(name,ownField,byDept=can('view')){
  const ref=collection(db,name);
  const q=me.role==='admin'?ref:byDept?query(ref,where('dept','==',me.dept)):query(ref,where(ownField,'==',me.id));
  return (await getDocs(q)).docs.map(d=>({id:d.id,...d.data()}));
}
const log=action=>({uid:me.id,name:me.name,action,at:serverTimestamp()});
async function load(){
  const [clients,tasks,diaries]=await Promise.all([list('clients','owner'),list('tasks','assignee'),list('diaries','uid')]);
  const users=can('view')||can('addClient')||can('editTask')?await list('users','uid',true):[me];
  const logs=me.role==='admin'?await list('log'):[];
  const today=iso(new Date());
  tasks.forEach(t=>{if(t.due&&t.due<today&&!['مكتملة','ملغاة'].includes(t.status))t.status='متأخرة'});
  diaries.sort((a,b)=>b.day.localeCompare(a.day)); logs.sort((a,b)=>(b.at?.seconds||0)-(a.at?.seconds||0));
  const sections=(await getDocs(collection(db,'sections'))).docs.map(d=>({id:d.id,...d.data()}));
  const cfg=(await getDoc(doc(db,'settings','app'))).data()||{};
  const records=await list('records','uid'), work=await list('work','lawyer'), journal=await list('journal','uid');
  if(can('view')&&can('addClient')){
    const key=n=>norm(n).replace(/\s+/g,' ').trim(), known=new Set(clients.map(c=>key(c.name||'')));
    for(const j of journal.filter(j=>!j.deleted)) for(const x of j.entries){
      const name=(x.client||'').trim(); if(!name||known.has(key(name)))continue;
      known.add(key(name));
      const c={name,phone:'',owner:j.uid,dept:j.dept||''};
      try{const r=await addDoc(collection(db,'clients'),c);clients.push({id:r.id,...c})}catch(err){console.warn(err)}
    }
  }
  STATUSES=[...BASE,...(cfg.statuses||[])];
  const all={clients,tasks,diaries,records,sections,users,work,journal}, on=l=>l.filter(x=>!x.deleted);
  S={clients:on(clients),tasks:on(tasks),diaries:on(diaries),records:on(records),work:on(work),journal:on(journal),sections:on(sections),users:users.filter(u=>u.active),depts:cfg.depts||[],extra:cfg.statuses||[],all,logs:logs.slice(0,50)}; render();
}
const taskRow=t=>row(`<b>${e(t.title)}</b><br>${e(t.client)} | ${e(S.users.find(u=>u.id===t.assignee)?.name||'بدون مسؤول')} | ${e(t.due)} | ${e(t.priority)}<br><small>${e(t.reason)}</small> ${tools('tasks',t.id)}<br>
<select data-task="${t.id}" data-f="status">${opts(STATUSES,t.status)}</select> ${can('editTask')?`<select data-task="${t.id}" data-f="assignee">${opts(S.users.filter(u=>u.dept===t.dept),t.assignee,'بدون مسؤول')}</select> ${t.assignee?'':`<button data-auto="${t.id}">توزيع تلقائي</button>`}`:''}`,t.status==='متأخرة');
const mark=(w,x,i)=>{const r=(w.results||[]).find(r=>r.t===x);
  const m=(w.notes||[]).find(m=>m.t===x);
  return (m?`<br>📝 ${e(m.note)}`:'')+(r?`<br>${r.ok?'✅ تمت':'❌ ماتمتش: '+e(r.why)}`:'')+(w.lawyer===me.id?`<br><button data-res="${w.id}" data-i="${i}" data-ok="1">✅ تمت</button> <button data-note="${w.id}" data-i="${i}">📝 ملاحظة</button> <button data-res="${w.id}" data-i="${i}" data-ok="0">❌ ماتمتش</button>`:'')};
const pages={
 'الرئيسية':()=>{const today=iso(new Date()),open=S.work.filter(w=>!w.finished).sort((a,b)=>a.date.localeCompare(b.date)),late=open.filter(w=>w.date<today).length,T=S.tasks.filter(t=>t.status==='متأخرة'||!t.assignee);
  const ids=[...new Set(open.map(w=>w.lawyer))].sort((a,b)=>(b===me.id)-(a===me.id));
  const people=ids.map(id=>{const mine=open.filter(w=>w.lawyer===id);let n=0;
    return `<h3>${id===me.id?'المطلوب منك':'المطلوب من '+e(mine[0].lawyerName)}</h3>`+(can('del')?`<button data-delall="${e(id)}">مسح كل مهام ${e(mine[0].lawyerName)}</button>`:'')+mine.map(w=>String(w.required||'').split('\n').map(x=>x.trim()).filter(Boolean).map((x,i)=>row(`<b>${++n}. ${e(x)}</b>${mark(w,x,i)}<br><small>${e([w.client,w.place].filter(Boolean).join(' | '))} | ${w.date<today?'متأخرة':w.date===today?'النهارده':'جاية'} - ${e(dayName(w.date))} ${e(w.date)}</small>`,w.date<today)).join('')+(can('del')?`<p><button data-del="work:${w.id}">مسح مهمة ${e(w.client)}</button></p>`:'')).join('')}).join('');
  return row(`العملاء: ${S.clients.length} | متابعات مفتوحة: ${open.length} | متأخرة: ${late} | خلصت: ${S.work.length-open.length}`)+(people+T.map(taskRow).join('')||'<p>مفيش متابعات مفتوحة.</p>')},
 'اليوميات':()=>`<form data-a="diary"><textarea name="text" required placeholder="كلمت العميل محمد، واتفقنا إن المعاينة يوم الأحد">${e(localStorage.getItem('draft'))}</textarea><select name="clientId">${opts(S.clients,'','حدد العميل تلقائيًا')}</select><button class="on">حلّل واعتمد</button></form>`+S.diaries.map(d=>row(`${e(d.day)} | ${e(d.author)}<br>${e(d.text)}<br>${tools('diaries',d.id)}`)).join(''),
 'المهام':()=>S.tasks.map(taskRow).join('')||'<p>سجل يومية وأول مهمة هتظهر هنا.</p>',
 'العملاء':()=>(can('addClient')?`<form data-a="client"><input name="name" placeholder="اسم العميل" required><input name="phone" placeholder="الهاتف" inputmode="tel"><select name="owner" required>${opts(S.users,'','المسؤول')}</select><button class="on">إضافة عميل</button></form>`:'')+S.clients.map(c=>row(`<b>${e(c.name)}</b> | ${e(c.phone)} ${tools('clients',c.id)}<br>`+S.journal.flatMap(j=>j.entries.filter(x=>norm(x.client).trim()===norm(c.name).trim()).map(x=>e(j.date+': '+x.done))).concat(S.diaries.filter(d=>d.clientId===c.id).map(d=>e(d.day+': '+d.text))).join('<br>'))).join(''),
 'الإدارة':()=>`<form data-a="user"><input name="name" placeholder="الاسم" required><input name="email" type="email" placeholder="الإيميل" required><input name="password" type="password" placeholder="كلمة مرور (8+)" minlength="8" required><input name="dept" placeholder="القسم" required><select name="role"><option value="employee">موظف</option><option value="manager">مدير</option></select><button class="on">إضافة مستخدم</button></form><h3>سجل النشاط</h3>`+S.logs.map(l=>row(`${e(l.name)}: ${e(l.action)}`)).join(''),
 'التحكم':()=>control()};
const tools=(col,id)=>(me.role==='admin'||(col==='clients'&&can('editClient'))||((col==='tasks'||col==='work')&&can('editTask'))?`<button data-edit="${col}:${id}">تعديل</button> `:'')
  +(col!=='sections'&&can('del')||me.role==='admin'?`<button data-del="${col}:${id}">مسح</button>`:'');
const find=(col,id)=>S.all[col].find(x=>x.id===id);
let editing='';
let month=iso(new Date()).slice(0,7);
const flt={month:iso(new Date()).slice(0,7),lawyer:'',q:''};
function workPage(){const l=filterWork(S.work,flt);let last='';
  const add=can('editTask')?`<form data-a="work"><input type="date" name="date" value="${iso(new Date())}" required><input name="client" placeholder="العميل" required><textarea name="required" placeholder="المطلوب" required></textarea><input name="place" list="places" placeholder="مكان العمل"><datalist id="places">${[...new Set(S.work.map(w=>w.place))].map(p=>`<option value="${e(p)}">`).join('')}</datalist><select name="lawyer" required>${opts(S.users,'','المحامي')}</select><button class="on">وزّع</button></form>`:'';
  return add+`<nav><input type="month" data-flt="month" value="${flt.month}"><select data-flt="lawyer">${opts(S.users,flt.lawyer,'كل المحامين')}</select><input data-flt="q" value="${e(flt.q)}" placeholder="بحث"><button data-csv="1">تصدير Excel</button></nav>
  <p>الأعمال: ${l.length} | خلصت: ${l.filter(w=>w.finished).length}</p>`+l.map(w=>{const head=w.date===last?'':`<h3>${e(dayName(w.date))} ${e(w.date)} - الأسبوع ${weekOf(w.date)}</h3>`;last=w.date;
  return head+row(`<b>${e(w.client)}</b> | ${e(w.place)} | ${e(w.lawyerName)}<br><span style="white-space:pre-line">${e(w.required)}</span>
  <form data-a="done" data-id="${w.id}"><textarea name="done" placeholder="ما تم في العمل">${e(w.done)}</textarea><label><input type="checkbox" name="finished" ${w.finished?'checked':''}> خلص</label><button>حفظ</button>${can('editTask')&&!w.finished?`<button type="button" data-next="${w.id}">رحّل لبكرة</button>`:''} ${tools('work',w.id)}</form>`,!w.finished&&w.date<iso(new Date()))}).join('')}
const arc={month:'',uid:'',q:''};
function archivePage(){const J=S.journal.concat(S.work.flatMap(w=>(w.results||[]).map(r=>({uid:w.lawyer,author:w.lawyerName,date:r.day,entries:[{client:w.client,place:w.place,...(r.ok?{done:r.t}:{need:r.t+' (ماتمتش: '+r.why+')'})}]}))),S.work.flatMap(w=>(w.notes||[]).map(m=>({uid:w.lawyer,author:w.lawyerName,date:m.day,entries:[{client:w.client,place:w.place,done:'📝 '+m.t+': '+m.note}]}))));
  const who=[...new Map(J.map(j=>[j.uid,{id:j.uid,name:j.author}])).values()],q=norm(arc.q).trim();let last='';
  const l=J.filter(j=>(!arc.month||j.date.startsWith(arc.month))&&(!arc.uid||j.uid===arc.uid)).sort((a,b)=>b.date.localeCompare(a.date)||String(a.author).localeCompare(String(b.author)));
  const out=l.map(j=>{const items=j.entries.filter(x=>!q||norm([x.client,x.place,x.done,x.need,x.file,j.author].filter(Boolean).join(' ')).includes(q));if(!items.length)return '';
    const head=j.date===last?'':`<h3>${e(dayName(j.date))} ${e(j.date)}</h3>`;last=j.date;
    return head+row(`<b>${e(j.author)}</b>`+items.map((x,i)=>`<p>${i+1}. <b>${e(x.client)}</b> ${e(x.place)}${x.file?' | ملف '+e(x.file):''}${x.done?'<br>ما تم: '+e(x.done):''}${x.need?'<br>المطلوب: '+e(x.need):''}${x.next?'<br>المتابعة: '+e(x.next):''}</p>`).join(''))}).join('');
  return `<nav><input type="month" data-arc="month" value="${arc.month}"><select data-arc="uid">${opts(who,arc.uid,'كل الزملاء')}</select><input data-arc="q" value="${e(arc.q)}" placeholder="بحث باسم العميل أو أي كلمة"></nav>`+(out||'<p>مفيش يوميات.</p>')}
const visible=()=>S.sections.filter(s=>can('view')||s.who==='all');
function sectionPage(s){return `<form data-a="record" data-sec="${s.id}">${s.fields.map((f,i)=>`<input name="f${i}" placeholder="${e(f)}" required>`).join('')}<button class="on">إضافة</button></form>`
  +S.records.filter(r=>r.section===s.id).map(r=>row(s.fields.map((f,i)=>`${e(f)}: ${e(r.values[i])}`).join(' | ')+`<br><small>${e(r.author)}</small> ${tools('records',r.id)}`)).join('')}
function editForm(){if(!editing)return '';const [col,id]=editing.split(':'),x=find(col,id);
  const inp=(n,v,label)=>`<label>${label} <input name="${n}" value="${e(v)}"></label>`;
  const sel=(n,l,v,label)=>`<label>${label} <select name="${n}">${opts(l,v)}</select></label>`;
  const body={clients:()=>inp('name',x.name,'الاسم')+inp('phone',x.phone,'الهاتف')+sel('owner',S.users,x.owner,'المسؤول'),
   tasks:()=>inp('title',x.title,'المهمة')+inp('due',x.due,'الموعد')+sel('priority',['عادية','عالية'],x.priority,'الأولوية'),
   diaries:()=>`<textarea name="text">${e(x.text)}</textarea>`,
   users:()=>inp('name',x.name,'الاسم')+inp('dept',x.dept||'','القسم')+(x.id===me.id?'':sel('role',[{id:'employee',name:'موظف'},{id:'manager',name:'مدير'},{id:'admin',name:'أدمن'}],x.role,'الدور')+sel('active',[{id:'1',name:'مفعل'},{id:'0',name:'موقوف'}],x.active?'1':'0','الحالة')),
   records:()=>find('sections',x.section).fields.map((f,i)=>inp('f'+i,x.values[i],e(f))).join(''),
   work:()=>inp('date',x.date,'التاريخ')+inp('client',x.client,'العميل')+`<textarea name="required">${e(x.required)}</textarea>`+inp('place',x.place,'المكان')+sel('lawyer',S.users,x.lawyer,'المحامي'),
   sections:()=>inp('name',x.name,'اسم القسم')}[col];
  return `<form data-a="edit" class="row">${body()}<button class="on">حفظ التعديل</button></form>`}
function control(){const trash=Object.entries(S.all).flatMap(([col,l])=>l.filter(x=>x.deleted).map(x=>row(`${e(x.name||x.title||x.required||x.text||x.date+' '+x.author||x.values?.join(' | '))} <button data-restore="${col}:${x.id}">استرجاع</button>`)));
  return `<h3>قسم جديد في البرنامج</h3><form data-a="section"><input name="name" placeholder="مثال: المصروفات" required><input name="fields" placeholder="الخانات بفاصلة: البند، المبلغ" required><select name="who"><option value="all">للكل</option><option value="boss">للمديرين</option></select><button class="on">إنشاء</button></form>`
  +S.sections.map(s=>row(e(s.name)+' '+tools('sections',s.id))).join('')
  +`<h3>الإعدادات</h3><form data-a="settings"><input name="depts" value="${e(S.depts.join('، '))}" placeholder="أقسام الشركة بفاصلة"><input name="statuses" value="${e(S.extra.join('، '))}" placeholder="حالات مهام إضافية"><button class="on">حفظ</button></form>`
  +'<h3>المستخدمين</h3>'+S.all.users.map(u=>row(`${e(u.name)} | ${e(u.role)} | ${u.active?'مفعل':'موقوف'} <button data-edit="users:${u.id}">تعديل</button>`
    +(u.role==='admin'?'':`<form data-a="perms" data-uid="${u.id}">${Object.entries(PERMS).map(([p,l])=>`<label><input type="checkbox" name="${p}" ${can(p,u)?'checked':''}> ${l}</label>`).join('')}<button>حفظ الصلاحيات</button></form>`))).join('')
  +'<h3>سلة المحذوفات</h3>'+(trash.join('')||'<p>فاضية.</p>')+'<p><button data-backup="1">تنزيل نسخة احتياطية</button></p>'}
function render(){const names=Object.keys(pages).filter(n=>n!=='المهام'&&(!['الإدارة','التحكم'].includes(n)||me.role==='admin')).concat('توزيع العمل','أرشيف اليوميات',visible().map(s=>s.name));
 if(!names.includes(tab))tab=names[0];
 const page=tab==='اليوميات'?()=>journalPage(S,e,row,iso(new Date()),can('del'),month):tab==='توزيع العمل'?workPage:tab==='أرشيف اليوميات'?archivePage:pages[tab]||(()=>sectionPage(visible().find(s=>s.name===tab)));
 app.innerHTML=`<p>${e(me.name)}</p><nav>${names.map(n=>`<button data-tab="${n}" class="${n===tab?'on':''}">${e(n)}</button>`).join('')}<button data-tab="خروج">خروج</button></nav><p role="status"><b>${e(msg)}</b></p>`+editForm()+page();restoreDraft()}
const say=m=>{msg=m;const p=app.querySelector('[role=status]');if(p)p.textContent=m};
const fail=x=>say('حصل خطأ: '+(x.code||x.message));
const STAFF={'أمنية':'omnia@office.app','ندى':'nada@office.app','فاطمة':'fatma@office.app','أميرة':'amira@office.app','محمد':'mohamed@office.app'};
function login(err,who){const head=`<h2>يوميات العمل الذكية</h2><p role="status">${e(err)}</p>`;
  if(!who){app.innerHTML=head+'<p>دوس على اسمك</p><nav>'+['كريم',...Object.keys(STAFF)].map(n=>`<button data-who="${n}">${n}</button>`).join('')+'</nav>';return}
  app.innerHTML=head+`<h3>${e(who)}</h3><form data-a="login">${STAFF[who]?`<input name="email" type="hidden" value="${STAFF[who]}">`:'<input name="email" type="email" placeholder="الإيميل" required>'}<input name="password" type="password" placeholder="كلمة المرور" required><button class="on">دخول</button></form><p><button data-who="">رجوع</button></p>`}
async function save(t,changes){
  const b=writeBatch(db);b.update(doc(db,'tasks',t.id),changes);b.set(doc(collection(db,'log')),log('تعديل مهمة: '+t.title));await b.commit();msg='تم الحفظ';await load();
}
app.onclick=async ev=>{if('who' in ev.target.dataset)return login('',ev.target.dataset.who);
  const {add,csv,next,tab:t,auto,edit,del,restore,backup}=ev.target.dataset;
  try{
    if(add)addBlock(add);
    if(csv){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([toCSV(filterWork(S.work,flt))],{type:'text/csv'}));a.download='توزيع-العمل.csv';a.click()}
    if(next){const d=new Date();d.setDate(d.getDate()+1);await updateDoc(doc(db,'work',next),{date:iso(d)});await load()}
    if(edit){editing=edit;render();scrollTo(0,0)}
    if(del||restore){if(del&&!confirm('تنقله لسلة المحذوفات؟'))return;const [col,id]=(del||restore).split(':');
      await updateDoc(doc(db,col,id),{deleted:!!del});await addDoc(collection(db,'log'),log((del?'مسح: ':'استرجاع: ')+col));await load()}
    const {res,i,ok}=ev.target.dataset;
    if(res){const w=S.work.find(w=>w.id===res),lines=String(w.required||'').split('\n').map(x=>x.trim()).filter(Boolean),t=lines[i];
      let why='';if(ok!=='1'){why=(prompt('ليه ماتمتش؟')||'').trim();if(!why)return}
      const results=(w.results||[]).filter(r=>r.t!==t).concat({t,ok:ok==='1',why,day:iso(new Date())});
      await updateDoc(doc(db,'work',res),{results,done:results.map(r=>(r.ok?'✅ '+r.t:'❌ '+r.t+' - '+r.why)).join('\n'),finished:lines.every(l=>results.some(r=>r.t===l&&r.ok))});
      msg='تم الحفظ';await load()}
    const {note}=ev.target.dataset;
    if(note){const w=S.work.find(w=>w.id===note),t=String(w.required||'').split('\n').map(x=>x.trim()).filter(Boolean)[i];
      const v=prompt('اكتب ملاحظتك',(w.notes||[]).find(m=>m.t===t)?.note||'');if(v===null)return;
      const notes=(w.notes||[]).filter(m=>m.t!==t).concat(v.trim()?{t,note:v.trim(),day:iso(new Date())}:[]);
      await updateDoc(doc(db,'work',note),{notes});msg='تم الحفظ';await load()}
    const {delall}=ev.target.dataset;
    if(delall){const l=S.work.filter(w=>w.lawyer===delall&&!w.finished);if(!confirm('تمسح كل المهام المفتوحة ('+l.length+') لـ '+l[0].lawyerName+'؟'))return;
      const b=writeBatch(db);l.forEach(w=>b.update(doc(db,'work',w.id),{deleted:true}));b.set(doc(collection(db,'log')),log('مسح كل مهام '+l[0].lawyerName));await b.commit();await load()}
    if(backup){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(S.all)],{type:'application/json'}));a.download='backup-'+iso(new Date())+'.json';a.click()}
    if(t==='خروج'){msg='';return signOut(auth)}
    if(t){editing='';tab=t;msg='';render()}
    if(auto){const task=S.tasks.find(x=>x.id===auto);const load_=u=>S.tasks.filter(x=>x.assignee===u.id&&!['مكتملة','ملغاة'].includes(x.status)).length;
      const best=S.users.filter(u=>u.role==='employee'&&u.dept===task.dept).sort((a,b)=>load_(a)-load_(b))[0];
      if(!best)return say('مفيش موظف في القسم ده');
      await save(task,{assignee:best.id,reason:`أقل ضغط في القسم (${load_(best)} مهام مفتوحة)`})}
  }catch(x){fail(x)}};
app.onchange=async ev=>{const ak=ev.target.dataset.arc;if(ak){arc[ak]=ev.target.value;return render()}
  if('month' in ev.target.dataset){month=ev.target.value;return render()}
  const k=ev.target.dataset.flt;if(k){flt[k]=ev.target.value;return render()}
  const {task,f}=ev.target.dataset;if(!task)return;
  try{await save(S.tasks.find(t=>t.id===task),{[f]:ev.target.value})}catch(x){fail(x)}};
app.oninput=ev=>{const jf=ev.target.closest('[data-a=journal]');if(jf)return saveDraft(jf);
  if(ev.target.name==='text')localStorage.setItem('draft',ev.target.value)};
app.onsubmit=async ev=>{ev.preventDefault();const a=ev.target.dataset.a,d=Object.fromEntries(new FormData(ev.target)),btn=ev.submitter||ev.target.querySelector('button');btn.disabled=true;
 try{
  const lawyer=()=>{const u=S.users.find(u=>u.id===d.lawyer);if(!/^\d{4}-\d\d-\d\d$/.test(d.date))throw new Error('التاريخ بالشكل 2026-12-25');return {lawyerName:u.name,dept:u.dept||''}};
  if(a==='login'){await signInWithEmailAndPassword(auth,d.email,d.password);return}
  if(a==='user'){const c=await createUserWithEmailAndPassword(adder,d.email,d.password);await setDoc(doc(db,'users',c.user.uid),{name:d.name,dept:d.dept.trim(),role:d.role,active:true});await signOut(adder);await addDoc(collection(db,'log'),log('إضافة مستخدم: '+d.name))}
  if(a==='client'){const o=S.users.find(u=>u.id===d.owner);await addDoc(collection(db,'clients'),{name:d.name.trim(),phone:d.phone.trim(),owner:o.id,dept:o.dept||''});await addDoc(collection(db,'log'),log('إضافة عميل: '+d.name))}
  const split=v=>v.split(/[،,]/).map(x=>x.trim()).filter(Boolean);
  if(a==='section'){if(d.name.trim()==='توزيع العمل'||pages[d.name.trim()]||S.sections.some(s=>s.name===d.name.trim())){btn.disabled=false;return say('الاسم مستخدم')}
    await addDoc(collection(db,'sections'),{name:d.name.trim(),fields:split(d.fields),who:d.who})}
  if(a==='settings')await setDoc(doc(db,'settings','app'),{depts:split(d.depts),statuses:split(d.statuses)});
  if(a==='perms'){const u=find('users',ev.target.dataset.uid);await updateDoc(doc(db,'users',u.id),{perms:Object.fromEntries(Object.keys(PERMS).map(p=>[p,p in d]))});await addDoc(collection(db,'log'),log('تغيير صلاحيات: '+u.name))}
  if(a==='record'){const s=S.sections.find(x=>x.id===ev.target.dataset.sec);await addDoc(collection(db,'records'),{section:s.id,values:s.fields.map((f,i)=>d['f'+i]),uid:me.id,author:me.name,dept:me.dept||''})}
  if(a==='edit'){const [col,id]=editing.split(':'),x=find(col,id);let c={...d};
    if(col==='clients')c.dept=S.users.find(u=>u.id===d.owner)?.dept||'';
    if(col==='users'&&'active' in d)c.active=d.active==='1';
    if(col==='records')c={values:x.values.map((v,i)=>d['f'+i])};
    if(col==='work')Object.assign(c,lawyer());
    await updateDoc(doc(db,col,id),c);await addDoc(collection(db,'log'),log('تعديل: '+col));editing=''}
  if(a==='work'){await addDoc(collection(db,'work'),{...d,...lawyer(),done:'',finished:false});await addDoc(collection(db,'log'),log('توزيع عمل'))}
  if(a==='done'){await updateDoc(doc(db,'work',ev.target.dataset.id),{done:d.done,finished:'finished' in d});await addDoc(collection(db,'log'),log('تسجيل ما تم'))}
  if(a==='journal'){const f=new FormData(ev.target),r=parse(n=>f.getAll(n));
    if(!r.entries.length){btn.disabled=false;return say('اكتب ما تم أو المتابعة أو المطلوب في بند واحد على الأقل')}
    const b=writeBatch(db),who={dept:me.dept||''};
    b.set(doc(collection(db,'journal')),{uid:me.id,author:me.name,date:d.date,...who,...r});
    r.entries.filter(x=>x.next||x.need).forEach(x=>b.set(doc(collection(db,'work')),{date:x.next||d.date,client:x.client,place:x.place,required:x.need||'متابعة: '+(x.done||[x.client,x.file&&'ملف '+x.file].filter(Boolean).join(' - ')),lawyer:me.id,lawyerName:me.name,...who,done:'',finished:false}));
    b.set(doc(collection(db,'log')),log('يومية '+d.date));await b.commit();localStorage.removeItem('journalDraft')}
  if(a==='diary'){
    const r=analyze(d.text,S.clients,d.clientId,S.depts);
    if(r.questions.length){btn.disabled=false;return say(r.questions.join(' '))}
    const c=S.clients.find(x=>x.id===r.clientId), other=r.dept&&r.dept!==c.dept;
    const b=writeBatch(db), dr=doc(collection(db,'diaries'));
    b.set(dr,{uid:me.id,author:me.name,dept:me.dept||'',clientId:c.id,day:iso(new Date()),text:d.text});
    b.set(doc(collection(db,'tasks')),{title:r.next,clientId:c.id,client:c.name,assignee:other?'':c.owner,dept:other?r.dept:c.dept,due:r.due,priority:r.priority,status:r.status,reason:other?'مطلوبة من قسم تاني: مدير القسم يوزعها':'مسؤول العميل',createdBy:me.id,diaryId:dr.id});
    b.set(doc(collection(db,'log')),log('اعتماد يومية: '+c.name));await b.commit();localStorage.removeItem('draft');
  }
  msg='تم الحفظ';await load();
 }catch(x){btn.disabled=false;fail(x)}};
onAuthStateChanged(auth,async u=>{if(!u)return login('');
  try{const s=await getDoc(doc(db,'users',u.uid));if(!s.exists()||!s.data().active){await signOut(auth);return setTimeout(()=>login('الحساب غير مفعل'),300)}
  me={id:u.uid,...s.data()};tab='الرئيسية';await load()}catch(x){login('حصل خطأ: '+(x.code||x.message))}});
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
