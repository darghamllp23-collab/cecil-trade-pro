(()=>{'use strict';
const K='sati.expert.lessons.v1',R='sati.expert.reports.v1',$=id=>document.getElementById(id);
const rd=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const wr=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
let lessons=rd(K,[]),reports=rd(R,[]);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number.isFinite(+n)?Number(n).toLocaleString(undefined,{maximumFractionDigits:3}):'—';
const bucketRsi=n=>!Number.isFinite(+n)?'unknown':+n<=35?'oversold':+n<=45?'weak':+n<=55?'neutral':+n<=70?'strong':'overbought';
function ruleFor(sym,side,tf,s){
 const trend=Number.isFinite(+s.ema20)&&Number.isFinite(+s.ema50)?(+s.ema20>+s.ema50?'up':+s.ema20<+s.ema50?'down':'flat'):'unknown';
 return [sym,side,tf||'—',s.mtfOk?'mtf':'no-mtf',s.liqOk?'liq':'no-liq',s.flowFresh?'flow':'no-flow',trend,bucketRsi(s.rsi)].join('|');
}
function diagnose(t){
 const s=t.learningSnapshot||{},o=t.learningOutcome||{},causes=[],strengths=[];
 if(!s.mtfOk)causes.push('تأكيد الفريمات الأكبر لم يكن متوفراً أو مكتملاً عند الدخول.');
 else strengths.push('توافق الفريمات الأكبر كان متوفراً عند الدخول.');
 if(!s.liqOk)causes.push('السيولة أو بنية السوق لم تؤكد اتجاه الصفقة.');
 else strengths.push('فلتر السيولة/الهيكل كان مؤيداً للإشارة.');
 if(!s.flowFresh)causes.push('بيانات تدفق الأوامر لم تكن حديثة أو لم تكن متاحة.');
 if(Number.isFinite(+s.confluenceScore)&&+s.confluenceScore<6)causes.push('درجة توافق الأدلة كانت دون حد الدخول المطلوب.');
 if(Number.isFinite(+s.rsi)&&((t.side==='BUY'&&+s.rsi>=70)||(t.side==='SELL'&&+s.rsi<=30)))causes.push('الدخول كان مع زخم مفرط؛ احتمال مطاردة حركة ممتدة.');
 if(Number.isFinite(+s.ema20)&&Number.isFinite(+s.ema50)&&((t.side==='BUY'&&+s.ema20<+s.ema50)||(t.side==='SELL'&&+s.ema20>+s.ema50)))causes.push('اتجاه EMA20/EMA50 كان معاكساً لاتجاه الصفقة.');
 const candle=s.entryCandle,atr=+s.atr;
 if(candle&&atr>0&&Math.abs(+candle.c-(+candle.o))>=atr*.8)causes.push('شمعة الدخول كان جسمها كبيراً مقارنة بـ ATR؛ احتمال الدخول بعد اندفاع.');
 if(Number.isFinite(+o.maeR)&&+o.maeR>=.8)causes.push('الحركة المعاكسة وصلت إلى '+fmt(o.maeR)+'R من المخاطرة قبل الإغلاق.');
 if(Number.isFinite(+o.mfeR)&&+o.mfeR>=.5&&(+t.pnl||0)<0)causes.push('السعر تحرك لمصلحة الصفقة بمقدار '+fmt(o.mfeR)+'R ثم انتهى بخسارة؛ يلزم فحص إدارة الوقف.');
 if(String(t.reason||'').includes('وقف'))causes.push('الإغلاق تم بسبب وقف الخسارة؛ لا يعني ذلك وحده أن الوقف كان خاطئاً.');
 if(!causes.length)causes.push('لا يظهر سبب حاسم من البيانات المتاحة؛ لا يصح اختلاق تفسير سببي.');
 if(!strengths.length)strengths.push('لم تُسجل عوامل تأكيد قوية كافية في لقطة الدخول.');
 return {id:String(t.id),sym:t.sym,side:t.side,pnl:+t.pnl||0,reason:t.reason||'—',tf:t.tf||'—',causes,strengths,rule:ruleFor(t.sym,t.side,t.tf,s),mfeR:Number.isFinite(+o.mfeR)?+o.mfeR:null,maeR:Number.isFinite(+o.maeR)?+o.maeR:null,observedBars:+o.observedBars||0,exitSource:o.exitSource||'unknown',confidence:o.observedBars?'تشخيص قائم على لقطة الدخول ومسار الشموع المتاح؛ لا يثبت السببية.':'تشخيص أولي؛ لا تتوفر سلسلة شموع كاملة لهذه الصفقة.'};
}
function guard(sym,side,tf,snapshot){
 const key=ruleFor(sym,side,tf,snapshot||{}),lesson=lessons.find(x=>x.rule===key&&x.count>=3);
 return lesson?{blocked:true,message:'خبير الساطي أوقف هذا النمط مؤقتاً: تكرر في '+lesson.count+' خسائر متشابهة. '+lesson.text}:{blocked:false};
}
function render(){
 const tabs=$('satiTabs'),host=$('satiContent');if(!tabs||!host)return;
 let b=tabs.querySelector('[data-tab="expert"]'),p=host.querySelector('[data-pane="expert"]');
 if(!b){b=document.createElement('button');b.dataset.tab='expert';b.textContent='خبير الصفقات';tabs.appendChild(b)}
 if(!p){p=document.createElement('section');p.className='sati-pane';p.dataset.pane='expert';host.appendChild(p)}
 const loss=reports.filter(x=>x.pnl<-.005),win=reports.filter(x=>x.pnl>.005),blocked=lessons.filter(x=>x.count>=3);
 p.innerHTML='<div class="sati-section">خبير ما بعد الصفقة</div><div class="sati-status">يقارن لقطة الدخول بمسار الشموع، ويحسب الحركة المواتية والمعاكسة بوحدة R عند توفر البيانات. بعد ثلاث خسائر متشابهة يوقف النمط المحدد في التداول التجريبي؛ لا يغيّر كل الاستراتيجيات بسبب خسارة واحدة.</div><div class="sati-grid"><div class="sati-card"><small>التقارير</small><b>'+reports.length+'</b></div><div class="sati-card"><small>الخسائر</small><b class="sati-down">'+loss.length+'</b></div><div class="sati-card"><small>الرابحة</small><b class="sati-up">'+win.length+'</b></div><div class="sati-card"><small>أنماط موقوفة</small><b>'+blocked.length+'</b></div></div><div class="sati-section">تشخيصات الصفقات</div>'+(reports.length?reports.slice(0,25).map(x=>'<article class="sati-card" style="margin:9px 0"><b>'+esc(String(x.sym||'').toUpperCase())+' · '+esc(x.side)+' · '+fmt(x.pnl)+' USDT</b><small>'+esc(x.reason)+' · '+esc(x.tf)+'</small><ul>'+x.causes.map(c=>'<li>'+esc(c)+'</li>').join('')+'</ul><p><b>عوامل التأكيد:</b> '+esc((x.strengths||[]).join(' '))+'</p><p> MFE: '+fmt(x.mfeR)+'R · MAE: '+fmt(x.maeR)+'R · شموع مرصودة: '+fmt(x.observedBars)+'</p><p>'+esc(x.lesson||'حُفظ التقرير للمقارنة مع النتائج القادمة.')+'</p><small>'+esc(x.confidence)+'</small></article>').join(''):'<div class="sati-card">لا توجد صفقات مغلقة بعد.</div>')+'<div class="sati-section">الدروس المتكررة</div>'+(blocked.map(x=>'<div class="sati-card"><b>نمط موقوف · '+x.count+' خسائر متشابهة</b><p>'+esc(x.text)+'</p></div>').join('')||'<div class="sati-card">لا توجد أنماط متكررة موقوفة بعد.</div>');
}
window.addEventListener('sati:trade-closed',e=>{
 const t=e.detail?.trade;if(!t||reports.some(x=>x.id===String(t.id)))return;
 const r=diagnose(t),n=reports.filter(x=>x.rule===r.rule&&x.pnl<-.005).length+1;
 r.repeatLosses=n;
 r.lesson=n>=3?'تكرر هذا النمط '+n+' مرات؛ تم تفعيل إيقاف مؤقت لهذا النمط في التداول التجريبي حتى تتغير شروطه.':'حُفظت الحالة؛ لا يتم تعديل الاستراتيجية أو منعها بسبب خسارة منفردة.';
 if(n>=3){let l=lessons.find(x=>x.rule===r.rule);if(l){l.count=n;l.text=r.lesson}else lessons.unshift({rule:r.rule,count:n,text:r.lesson})}
 reports.unshift(r);reports=reports.slice(0,300);lessons=lessons.slice(0,100);
 const ok=wr(R,reports)&&wr(K,lessons),st=$('satiTopStatus');if(st)st.textContent=ok?'الخبير حلل الصفقة وحفظ مسارها والدرس المتكرر.':'تعذر حفظ تقرير الخبير؛ تحقق من مساحة تخزين المتصفح.';
 render();
});
document.addEventListener('click',e=>{if(e.target.closest('#satiTabs [data-tab="expert"]'))render()});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',render,{once:true});else render();
function reload(){reports=rd(R,[]);lessons=rd(K,[]);render();}
window.__SATI_TRADE_EXPERT__={reports:()=>reports.slice(),lessons:()=>lessons.slice(),review:render,reload,guard};
})();