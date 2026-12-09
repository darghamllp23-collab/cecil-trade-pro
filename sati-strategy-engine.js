/* SATI Independent Strategy Engine v1 */
(()=>{'use strict';
 const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const defs=[['false-breakout','الكسر الوهمي'],['breakout-retest','الاختراق وإعادة الاختبار'],['candles','نماذج الشموع'],['chart-patterns','النماذج الفنية'],['price-action','حركة السعر'],['fibonacci','فيبوناتشي'],['trend','الاتجاه والمتوسطات'],['time-session','الجلسات والتوقيت']];
 const avg=a=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length),ema=(v,n)=>{let o=Array(v.length).fill(null);if(v.length<n)return o;let x=avg(v.slice(0,n)),k=2/(n+1);o[n-1]=x;for(let i=n;i<v.length;i++)o[i]=x=v[i]*k+x*(1-k);return o};
 const atr=(b,n=14)=>{if(b.length<n+1)return NaN;let a=[];for(let i=b.length-n;i<b.length;i++)a.push(Math.max(b[i].h-b[i].l,Math.abs(b[i].h-b[i-1].c),Math.abs(b[i].l-b[i-1].c)));return avg(a)};
 const result=(id,signal,entry,stop,target,reasons,valid=true)=>({id,signal,entry,stop,target,rewardRisk:signal==='WAIT'?null:Math.abs(target-entry)/Math.max(1e-12,Math.abs(entry-stop)),reasons,valid});
 function analyzeOne(id,b){
  if(!Array.isArray(b))return result(id,'WAIT',null,null,null,['مصدر البيانات لم يرجع مصفوفة شموع صالحة.'],false);
  const clean=b.filter(z=>z&&[z.t,z.o,z.h,z.l,z.c].every(v=>Number.isFinite(Number(v)))&&Number(z.c)>0&&Number(z.h)>=Math.max(Number(z.o),Number(z.c))&&Number(z.l)<=Math.min(Number(z.o),Number(z.c)));
  const n=clean.length;if(n<80)return result(id,'WAIT',null,null,null,['العينة الصالحة أقل من 80 شمعة؛ لا توجد بيانات كافية.'],false);
  b=clean;const x=b[n-1],p=b[n-2],a=atr(b),cl=b.map(z=>z.c),e20=ema(cl,20),e50=ema(cl,50),e200=ema(cl,200),hi=Math.max(...b.slice(-21,-1).map(z=>z.h)),lo=Math.min(...b.slice(-21,-1).map(z=>z.l));
  if(!Number.isFinite(a)||a<=0)return result(id,'WAIT',null,null,null,['تعذر حساب ATR بصورة صحيحة.'],false);
  const buy=(entry,stop,target,why)=>result(id,'BUY',entry,stop,target,why),sell=(entry,stop,target,why)=>result(id,'SELL',entry,stop,target,why),wait=why=>result(id,'WAIT',null,null,null,why);
  if(id==='false-breakout'){if(x.l<lo-a*.03&&x.c>lo)return buy(x.c,x.l-a*.2,x.c+2*(x.c-(x.l-a*.2)),['سحب سيولة أسفل قاع آخر 20 شمعة','إغلاق عائد فوق المستوى']);if(x.h>hi+a*.03&&x.c<hi)return sell(x.c,x.h+a*.2,x.c-2*(x.h+a*.2-x.c),['سحب سيولة أعلى قمة آخر 20 شمعة','إغلاق عائد أسفل المستوى']);return wait(['لم يحدث كسر كاذب مؤكد على الشمعة المغلقة الأخيرة.']);}
  if(id==='breakout-retest'){const prior=b.slice(-6,-1),res=Math.max(...b.slice(-25,-6).map(z=>z.h)),sup=Math.min(...b.slice(-25,-6).map(z=>z.l));if(x.c>res&&prior.some(z=>z.h>=res-a*.25&&z.l<=res+a*.25))return buy(x.c,x.l-a*.25,x.c+2*(x.c-(x.l-a*.25)),['إغلاق فوق مقاومة 19 شمعة','تفاعل قريب من مستوى الاختراق؛ يلزم تأكيد إعادة الاختبار']);if(x.c<sup&&prior.some(z=>z.l<=sup+a*.25&&z.h>=sup-a*.25))return sell(x.c,x.h+a*.25,x.c-2*(x.h+a*.25-x.c),['إغلاق تحت دعم 19 شمعة','تفاعل قريب من مستوى الكسر؛ يلزم تأكيد إعادة الاختبار']);return wait(['لم تجتمع شروط الاختراق والإعادة في آخر الشموع المغلقة.']);}
  if(id==='candles'){const body=Math.abs(x.c-x.o),range=x.h-x.l,lower=Math.min(x.o,x.c)-x.l,upper=x.h-Math.max(x.o,x.c),bull=x.c>x.o&&p.c<p.o&&x.c>=p.o&&x.o<=p.c,bear=x.c<x.o&&p.c>p.o&&x.o>=p.c&&x.c<=p.o;if(bull)return buy(x.c,x.l-a*.15,x.c+2*(x.c-(x.l-a*.15)),['نموذج ابتلاع شرائي على شمعة مغلقة']);if(bear)return sell(x.c,x.h+a*.15,x.c-2*(x.h+a*.15-x.c),['نموذج ابتلاع بيعي على شمعة مغلقة']);if(range>0&&lower>body*2&&upper<body*.6&&x.c>x.o)return buy(x.c,x.l-a*.15,x.c+2*(x.c-(x.l-a*.15)),['شمعة مطرقة محتملة؛ يلزم سياق دعم']);if(range>0&&upper>body*2&&lower<body*.6&&x.c<x.o)return sell(x.c,x.h+a*.15,x.c-2*(x.h+a*.15-x.c),['شمعة شهاب محتملة؛ يلزم سياق مقاومة']);return wait(['لا يوجد نموذج شموع من المجموعة المدعومة على آخر شمعة.']);}
  if(id==='chart-patterns'){const highs=[],lows=[];for(let i=n-35;i<n-2;i++){if(b[i].h>b[i-1].h&&b[i].h>b[i+1].h)highs.push(b[i].h);if(b[i].l<b[i-1].l&&b[i].l<b[i+1].l)lows.push(b[i].l);}const near=(u,v)=>Math.abs(u-v)<=a*.45;if(highs.length>=2&&near(highs.at(-1),highs.at(-2))&&x.c<Math.min(highs.at(-1),highs.at(-2)))return sell(x.c,x.h+a*.2,x.c-2*(x.h+a*.2-x.c),['قمتان محليتان متقاربتان','إغلاق هابط أسفل منطقة القمم']);if(lows.length>=2&&near(lows.at(-1),lows.at(-2))&&x.c>Math.max(lows.at(-1),lows.at(-2)))return buy(x.c,x.l-a*.2,x.c+2*(x.c-(x.l-a*.2)),['قاعان محليان متقاربان','إغلاق صاعد فوق منطقة القيعان']);return wait(['لم يكتمل نموذج قمتين أو قاعين وفق حدود التقارب المحددة.']);}
  if(id==='price-action'){const support=Math.min(...b.slice(-30,-1).map(z=>z.l)),resistance=Math.max(...b.slice(-30,-1).map(z=>z.h));if(x.l<=support+a*.2&&x.c>support&&x.c>x.o)return buy(x.c,x.l-a*.2,x.c+2*(x.c-(x.l-a*.2)),['رفض سعري صاعد قرب دعم آخر 30 شمعة']);if(x.h>=resistance-a*.2&&x.c<resistance&&x.c<x.o)return sell(x.c,x.h+a*.2,x.c-2*(x.h+a*.2-x.c),['رفض سعري هابط قرب مقاومة آخر 30 شمعة']);return wait(['لا يوجد رفض سعري مؤكد قرب الدعم أو المقاومة.']);}
  if(id==='fibonacci'){const swing=b.slice(-60,-1),sh=Math.max(...swing.map(z=>z.h)),sl=Math.min(...swing.map(z=>z.l)),span=sh-sl;if(span<a*4)return wait(['نطاق التأرجح أصغر من أن يعطي مستويات فيبوناتشي ذات معنى.']);const up=cl.at(-2)>e50.at(-2),levels=up?[sh-span*.618,sh-span*.5,sh-span*.382]:[sl+span*.618,sl+span*.5,sl+span*.382],zone=levels.some(v=>Math.abs(x.c-v)<=a*.25);if(zone&&up&&x.c>x.o)return buy(x.c,Math.min(x.l,...levels)-a*.2,sh,['السعر في نطاق تصحيح 38.2%–61.8%','شمعة تأكيد صاعدة']);if(zone&&!up&&x.c<x.o)return sell(x.c,Math.max(x.h,...levels)+a*.2,sl,['السعر في نطاق تصحيح 38.2%–61.8%','شمعة تأكيد هابطة']);return wait(['السعر ليس في منطقة تصحيح فيبوناتشي مع تأكيد سعري.']);}
  if(id==='trend'){if(n<200)return result(id,'WAIT',null,null,null,['استراتيجية الاتجاه تحتاج 200 شمعة مغلقة لحساب EMA200؛ المتاح '+n+'.'],false);if(Number.isFinite(e20.at(-1))&&Number.isFinite(e50.at(-1))&&Number.isFinite(e200.at(-1))&&e20.at(-1)>e50.at(-1)&&e50.at(-1)>e200.at(-1)&&x.c>e20.at(-1)&&x.c>p.h)return buy(x.c,x.c-1.5*a,x.c+3*a,['EMA20 أعلى EMA50 أعلى EMA200','السعر فوق EMA20 واخترق قمة الشمعة السابقة']);if(Number.isFinite(e20.at(-1))&&Number.isFinite(e50.at(-1))&&Number.isFinite(e200.at(-1))&&e20.at(-1)<e50.at(-1)&&e50.at(-1)<e200.at(-1)&&x.c<e20.at(-1)&&x.c<p.l)return sell(x.c,x.c+1.5*a,x.c-3*a,['EMA20 أدنى EMA50 أدنى EMA200','السعر دون EMA20 وكسر قاع الشمعة السابقة']);return wait(['ترتيب المتوسطات أو تأكيد الزخم غير مكتمل.']);}
  if(id==='time-session'){const h=new Date(x.t*1000).getUTCHours(),active=(h>=7&&h<16)||(h>=12&&h<21);return wait([active?'الجلسة نشطة، لكن التوقيت وحده لا يصدر صفقة؛ انتظر إشارة سعرية مستقلة.':'آخر شمعة ليست ضمن نافذة لندن/نيويورك التقريبية بتوقيت UTC.']);}
  return wait(['استراتيجية غير معروفة.']);
 }
 const fmt=v=>Number.isFinite(v)?v.toLocaleString(undefined,{maximumFractionDigits:6}):'—';
 function install(){const tabs=$('satiTabs'),content=$('satiContent');if(!tabs||!content||tabs.querySelector('[data-tab="strategies"]'))return;const btn=document.createElement('button');btn.dataset.tab='strategies';btn.textContent='الاستراتيجيات المستقلة';tabs.appendChild(btn);const pane=document.createElement('section');pane.className='sati-pane';pane.dataset.pane='strategies';pane.innerHTML='<div class="sati-row"><button id="satiRunStrategies" class="sati-btn primary">تحليل الاستراتيجيات</button><button id="satiRunAllMarkets" class="sati-btn">فحص كل الأسواق</button><span id="satiStrategiesStatus" class="sati-muted">كل استراتيجية تعمل بصورة مستقلة.</span></div><div class="sati-status">النتائج محسوبة من آخر شمعة مغلقة. بحثية وليست أوامر تنفيذ. الذهب يستخدم مصدر XAUUSD المعتمد.</div><div id="satiStrategyResults" class="sati-grid"></div>';content.appendChild(pane);btn.addEventListener('click',()=>{tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===btn));content.querySelectorAll('.sati-pane').forEach(p=>p.classList.toggle('active',p===pane));});
 let running=false;
 const run=async all=>{
  if(running)return;
  const api=window.__SATI_TERMINAL__;
  if(!api||typeof api.getBars!=='function'||typeof api.currentSym!=='function'||typeof api.currentTf!=='function')throw Error('محرك بيانات الساطي غير جاهز؛ أعد فتح المركز بعد اكتمال تحميل السوق.');
  const syms=all?Object.keys(api.NAMES||{}):[api.currentSym()],tf=api.currentTf(),host=$('satiStrategyResults'),status=$('satiStrategiesStatus');
  if(!host||!status)throw Error('واجهة نتائج الاستراتيجيات غير مكتملة.');
  const runButton=$('satiRunStrategies'),allButton=$('satiRunAllMarkets');
  running=true;if(runButton)runButton.disabled=true;if(allButton)allButton.disabled=true;
  host.innerHTML='';let total=0,failed=0,done=0;
  status.textContent='بدء التحليل… 0 / '+syms.length+' أسواق';
  try{
   for(let offset=0;offset<syms.length;offset+=4){
    const batch=syms.slice(offset,offset+4);
    const results=await Promise.all(batch.map(async sym=>{
     const useTf=sym==='xau'?'1h':tf;
     try{
      const bars=await api.getBars(sym,useTf,true);
      if(!Array.isArray(bars)||bars.length<60)throw Error('بيانات الشموع غير كافية أو غير صالحة.');
      return {sym,useTf,bars};
     }catch(error){return {sym,useTf,error};}
    }));
    for(const item of results){
     done++;
     if(item.error){
      failed++;
      host.insertAdjacentHTML('beforeend','<article class="sati-card"><b>'+esc(api.NAMES?.[item.sym]||item.sym)+'</b><p class="sati-warn">'+esc(item.error.message||item.error)+'</p></article>');
      continue;
     }
     for(const d of defs){
      const r=analyzeOne(d[0],item.bars),cls=r.signal==='BUY'?'sati-up':r.signal==='SELL'?'sati-down':'sati-warn';
      const trade=r.signal==='WAIT'?'لا توجد صفقة':'دخول '+fmt(r.entry)+' · وقف '+fmt(r.stop)+' · هدف '+fmt(r.target)+' · R:R '+fmt(r.rewardRisk);
      total++;
      host.insertAdjacentHTML('beforeend','<article class="sati-card"><small>'+esc(api.NAMES?.[item.sym]||item.sym)+' · '+esc(d[1])+' · '+esc(item.useTf)+'</small><b class="'+cls+'">'+(r.signal==='BUY'?'شراء':r.signal==='SELL'?'بيع':'انتظار')+'</b><p>'+esc(trade)+'</p><ul>'+r.reasons.map(z=>'<li>'+esc(z)+'</li>').join('')+'</ul><small>فحص '+new Date().toLocaleTimeString()+'</small></article>');
     }
    }
    status.textContent='جارٍ التحليل… '+done+' / '+syms.length+' أسواق · '+total+' نتائج';
   }
   status.textContent='اكتمل الفحص: '+total+' نتيجة مستقلة · '+failed+' أسواق تعذّر تحميلها · '+new Date().toLocaleString()+'.';
  }finally{
   running=false;if(runButton)runButton.disabled=false;if(allButton)allButton.disabled=false;
  }
 };
 $('satiRunStrategies').addEventListener('click',()=>run(false).catch(e=>$('satiStrategiesStatus').textContent=e.message));$('satiRunAllMarkets').addEventListener('click',()=>run(true).catch(e=>$('satiStrategiesStatus').textContent=e.message));window.__SATI_STRATEGY_ENGINE__={definitions:defs.map(x=>({id:x[0],name:x[1]})),analyze:analyzeOne,runSelected:()=>run(false),runAllMarkets:()=>run(true)};}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
 if(typeof MutationObserver!=='undefined'&&!window.__SATI_STRATEGY_ENGINE__){const observer=new MutationObserver(()=>{if(window.__SATI_STRATEGY_ENGINE__){observer.disconnect();return;}if($('satiTabs')&&$('satiContent'))install();});observer.observe(document.documentElement,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),10000);}
})();