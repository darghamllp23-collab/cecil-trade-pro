(function () {
  'use strict';
  const REPO = 'Cecil Trade Pro ULTIMATE';
  const STORE = 'sati.independent.strategies.v1';
  const SYMBOLS = ['xau','btc','eth','bnb','sol','xrp','ada','doge','link','avax','ltc','dot','trx','sui','near'];
  const NAMES = {xau:'XAUUSD الذهب',btc:'BTC/USDT',eth:'ETH/USDT',bnb:'BNB/USDT',sol:'SOL/USDT',xrp:'XRP/USDT',ada:'ADA/USDT',doge:'DOGE/USDT',link:'LINK/USDT',avax:'AVAX/USDT',ltc:'LTC/USDT',dot:'DOT/USDT',trx:'TRX/USDT',sui:'SUI/USDT',near:'NEAR/USDT'};
  const MAP = {btc:'BTCUSDT',eth:'ETHUSDT',bnb:'BNBUSDT',sol:'SOLUSDT',xrp:'XRPUSDT',ada:'ADAUSDT',doge:'DOGEUSDT',link:'LINKUSDT',avax:'AVAXUSDT',ltc:'LTCUSDT',dot:'DOTUSDT',trx:'TRXUSDT',sui:'SUIUSDT',near:'NEARUSDT'};
  const $ = id => document.getElementById(id);
  const fmt = (v,d=5) => Number.isFinite(+v) ? (+v).toLocaleString('en-US',{maximumFractionDigits:d}) : '—';
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mean = a => a.length ? a.reduce((s,v)=>s+v,0)/a.length : NaN;
  const avg = (a,k) => mean(a.slice(-k));
  const body = b => Math.abs(b.c-b.o);
  const range = b => Math.max(1e-12,b.h-b.l);
  const upperWick = b => b.h-Math.max(b.o,b.c);
  const lowerWick = b => Math.min(b.o,b.c)-b.l;
  const isBull = b => b.c>b.o;
  const isBear = b => b.c<b.o;
  const stamp = () => new Date().toISOString();
  let busy=false, lastResults=[];
  const STRATEGIES = [
    {id:'engulfing',name:'الشموع اليابانية — الابتلاع عند الدعم والمقاومة',book:'الكتاب المقدس للتداول بالشموع',logic:'شمعة ابتلاعية مغلقة عند مستوى دعم/مقاومة رئيسي؛ لا تدخل من شكل الشمعة وحده.'},
    {id:'pinbar',name:'الشموع اليابانية — Pin Bar عند المستوى',book:'الكتاب المقدس للتداول بالشموع',logic:'ذيل رفض واضح عند مستوى فني مع إغلاق في الثلث المقابل من الشمعة.'},
    {id:'falsebreak',name:'الكسر الوهمي — سحب السيولة والعودة داخل النطاق',book:'تداول بذكاء (الكسر الوهمي) + كتاب الاختراق الحقيقي والكاذب',logic:'تجاوز قمة/قاع سابق ثم إغلاق الشمعة مجدداً داخل المستوى.'},
    {id:'breakretest',name:'الاختراق الحقيقي — كسر ثم إعادة اختبار',book:'كتاب الاختراق الحقيقي والكاذب + الكتاب المقدس للتداول بالشموع',logic:'إغلاق خارج النطاق، ثم إعادة اختبار المستوى والمحافظة عليه.'},
    {id:'chartpattern',name:'نماذج الشارت — القمم والقيعان المزدوجة والثلاثية',book:'نماذج وأنماط الشارت + الشرح المفصل للأنماط الفنية غيث + مرجع النماذج الفنية',logic:'قمتان/ثلاث قمم أو قاعان/ثلاثة قيعان متقاربة، ثم كسر خط العنق؛ الهدف بإسقاط ارتفاع النموذج.'},
    {id:'continuation',name:'الأنماط الاستمرارية — المثلثات والأعلام والرايات',book:'Price Action (2) + Price Action (5) + نماذج وأنماط الشارت',logic:'ضغط سعري داخل مثلث/علم بعد اتجاه واضح؛ لا تتفعل الإشارة إلا بإغلاق خارج حدود النموذج.'},
    {id:'priceaction',name:'Price Action — رفض المستوى وضعف الزخم المقابل',book:'Price Action (2) وPrice Action (5) + اختصارات التحليل الفني',logic:'اقتراب من مستوى فني مع انكماش الشموع ثم رفض سعري مؤكد.'},
    {id:'trendpullback',name:'الاتجاه — التصحيح إلى EMA20 مع استمرار الاتجاه',book:'نماذج وأنماط الشارت + اختصارات التحليل الفني',logic:'توافق الاتجاه العام ثم تصحيح محدود وإغلاق استئنافي مع الاتجاه.'},
    {id:'timecycle',name:'التحليل الزمني — نافذة الدورة عند قمة/قاع',book:'احتراف التحليل الزمني',logic:'تقدير طول الدورة من الفواصل بين القمم/القيعان المؤكدة؛ لا إشارة زمنية بلا انعكاس سعري.'},
    {id:'momentum',name:'الزخم — اندفاع ثم إعادة اختبار',book:'اختصارات التحليل الفني + Price Action',logic:'شمعة اندفاع تتجاوز نطاقاً فنياً، ثم اختبار ناجح مع بقاء الزخم.'}
  ];
  function ema(values,n){if(values.length<n)return NaN;let v=mean(values.slice(0,n)),k=2/(n+1);for(let i=n;i<values.length;i++)v=values[i]*k+v*(1-k);return v}
  function rsi(values,n=14){if(values.length<n+1)return NaN;let g=0,l=0;for(let i=values.length-n;i<values.length;i++){const d=values[i]-values[i-1];if(d>0)g+=d;else l-=d}if(l===0)return 100;return 100-100/(1+g/l)}
  function atr(bars,n=14){if(bars.length<n+1)return NaN;const out=[];for(let i=bars.length-n;i<bars.length;i++){const p=bars[i-1],b=bars[i];out.push(Math.max(b.h-b.l,Math.abs(b.h-p.c),Math.abs(b.l-p.c)))}return mean(out)}
  function pivots(bars,side='high',left=3,right=3){const out=[];for(let i=left;i<bars.length-right;i++){const v=bars[i][side==='high'?'h':'l'];let ok=true;for(let j=i-left;j<=i+right;j++){if(j===i)continue;if(side==='high'?bars[j].h>=v:bars[j].l<=v){ok=false;break}}if(ok)out.push({i,price:v,time:bars[i].t})}return out}
  function context(bars){
    const i=bars.length-1,b=bars[i],prior=bars.slice(Math.max(0,i-30),i),cl=bars.map(x=>x.c),a=atr(bars),e20=ema(cl,20),e50=ema(cl,50),rv=rsi(cl),hi=Math.max(...prior.map(x=>x.h)),lo=Math.min(...prior.map(x=>x.l)),volAvg=avg(bars.slice(0,-1).map(x=>x.v),20),volRatio=volAvg>0?b.v/volAvg:NaN;
    return {i,b,prior,cl,a,e20,e50,rv,hi,lo,volAvg,volRatio,highPivots:pivots(bars,'high'),lowPivots:pivots(bars,'low')};
  }
  function plan(c,dir,stopCandidate,reasons,extra={}){
    const entry=c.b.c, a=c.a;
    if(!Number.isFinite(entry)||!Number.isFinite(a)||a<=0)return null;
    let stop=dir==='BUY'?Math.min(stopCandidate,entry-a*.7):Math.max(stopCandidate,entry+a*.7);
    if(!Number.isFinite(stop)||(dir==='BUY'?stop>=entry:stop<=entry))return null;
    const risk=Math.abs(entry-stop);
    if(risk<a*.55||risk>a*4.5)return null;
    const sign=dir==='BUY'?1:-1;
    const targets=[1.5,2.5,3.5].map(r=>entry+sign*risk*r);
    if(Number.isFinite(extra.patternTarget)&&(dir==='BUY'?extra.patternTarget>targets[1]:extra.patternTarget<targets[1]))targets[2]=extra.patternTarget;
    const score=Math.max(55,Math.min(92,Math.round(58+Math.min(24,reasons.length*5)+(Number.isFinite(c.volRatio)&&c.volRatio>1.2?5:0))));
    return {direction:dir,entry,stop,tp1:targets[0],tp2:targets[1],tp3:targets[2],risk,rr:[1.5,2.5,3.5],score,reasons,entryRule:'إغلاق آخر شمعة مكتملة؛ السعر مرجعي وليس أمراً منفذاً',invalidation:dir==='BUY'?'إغلاق شمعة تحت وقف الخسارة':'إغلاق شمعة فوق وقف الخسارة',...extra};
  }
  function engulfing(c,bars){
    const {i,b,a,prior,lo,hi}=c,p=bars[i-1];if(!p||!Number.isFinite(a))return null;
    const nearLow=b.l<=lo+a*.25||b.c<=lo+a*.45,nearHigh=b.h>=hi-a*.25||b.c>=hi-a*.45;
    const bull=isBear(p)&&isBull(b)&&b.o<=p.c&&b.c>=p.o&&nearLow;
    const bear=isBull(p)&&isBear(b)&&b.o>=p.c&&b.c<=p.o&&nearHigh;
    if(bull)return plan(c,'BUY',Math.min(b.l,p.l)-a*.12,['ابتلاع شرائي مكتمل بعد شمعة هابطة','الشمعة عند دعم نطاق آخر 30 شمعة','الإغلاق الصاعد يؤكد استعادة ضغط الشراء']);
    if(bear)return plan(c,'SELL',Math.max(b.h,p.h)+a*.12,['ابتلاع بيعي مكتمل بعد شمعة صاعدة','الشمعة عند مقاومة نطاق آخر 30 شمعة','الإغلاق الهابط يؤكد استعادة ضغط البيع']);
    return null;
  }
  function pinbar(c){
    const {b,a,lo,hi}=c,bodySize=body(b),r=range(b),nearLow=b.l<=lo+a*.3,nearHigh=b.h>=hi-a*.3;
    if(lowerWick(b)>=bodySize*2.2&&bodySize/r<=.35&&(b.c-b.l)/r>=.68&&nearLow)return plan(c,'BUY',b.l-a*.12,['Pin Bar بذيل سفلي أطول من الجسم بأكثر من 2.2 مرة','الإغلاق في أعلى 32% من مدى الشمعة','رفض سعري عند منطقة دعم قريبة']);
    if(upperWick(b)>=bodySize*2.2&&bodySize/r<=.35&&(b.h-b.c)/r>=.68&&nearHigh)return plan(c,'SELL',b.h+a*.12,['Pin Bar بذيل علوي طويل وجسم صغير','الإغلاق في أسفل 32% من مدى الشمعة','رفض سعري عند منطقة مقاومة قريبة']);
    return null;
  }
  function falseBreak(c){
    const {b,a,hi,lo}=c;
    if(b.h>hi+a*.08&&b.c<hi&&isBear(b))return plan(c,'SELL',b.h+a*.15,['السعر تجاوز القمة السابقة ثم أغلق أسفلها','الاختراق فشل وأعاد السعر إلى داخل النطاق','شمعة الإغلاق هابطة؛ وقف الخسارة خلف ذيل السحب']);
    if(b.l<lo-a*.08&&b.c>lo&&isBull(b))return plan(c,'BUY',b.l-a*.15,['السعر كسر القاع السابق ثم أغلق فوقه','الكسر فشل وأعاد السعر إلى داخل النطاق','شمعة الإغلاق صاعدة؛ وقف الخسارة خلف ذيل السحب']);
    return null;
  }
  function breakoutRetest(c,bars){
    const {i,b,a}=c,look=20;if(i<look+8)return null;
    for(let k=i-1;k>=Math.max(look+2,i-7);k--){
      const before=bars.slice(k-look,k),levelHigh=Math.max(...before.map(x=>x.h)),levelLow=Math.min(...before.map(x=>x.l)),br=bars[k],tol=a*.28;
      if(br.c>levelHigh+a*.05&&b.l<=levelHigh+tol&&b.c>levelHigh&&isBull(b))return plan(c,'BUY',Math.min(b.l,levelHigh)-a*.18,['سبق الاختبار إغلاق واضح فوق قمة نطاق 20 شمعة','الشمعة الحالية أعادت اختبار مستوى الاختراق','الإغلاق بقي فوق المستوى وأكد تحوله إلى دعم'],{level:levelHigh});
      if(br.c<levelLow-a*.05&&b.h>=levelLow-tol&&b.c<levelLow&&isBear(b))return plan(c,'SELL',Math.max(b.h,levelLow)+a*.18,['سبق الاختبار إغلاق واضح تحت قاع نطاق 20 شمعة','الشمعة الحالية أعادت اختبار مستوى الكسر','الإغلاق بقي تحت المستوى وأكد تحوله إلى مقاومة'],{level:levelLow});
    }
    return null;
  }
  function chartPattern(c,bars){
    const {i,b,a,highPivots,lowPivots}=c,hs=highPivots.filter(x=>x.i>i-90),ls=lowPivots.filter(x=>x.i>i-90);
    for(const n of [3,2]){
      if(hs.length>=n){const group=hs.slice(-n),prices=group.map(x=>x.price),top=Math.max(...prices),neck=bars.slice(group[0].i+1,group[group.length-1].i).reduce((m,x)=>Math.min(m,x.l),Infinity),spaced=group.every((x,j)=>j===0||x.i-group[j-1].i>=4);
        if(spaced&&top-Math.min(...prices)<=a*.5&&Number.isFinite(neck)&&b.c<neck-a*.05)return plan(c,'SELL',top+a*.15,[n===3?'ثلاث قمم محورية متقاربة ضمن هامش 0.5 ATR':'قمتان محوريتان متقاربتان ضمن هامش 0.5 ATR','تم تحديد خط العنق بين القمم','إغلاق مكتمل أسفل خط العنق أكد النموذج الانعكاسي','الهدف النهائي بإسقاط ارتفاع النموذج أسفل خط العنق'],{level:neck,patternTarget:neck-(top-neck)});
      }
      if(ls.length>=n){const group=ls.slice(-n),prices=group.map(x=>x.price),bottom=Math.min(...prices),neck=bars.slice(group[0].i+1,group[group.length-1].i).reduce((m,x)=>Math.max(m,x.h),-Infinity),spaced=group.every((x,j)=>j===0||x.i-group[j-1].i>=4);
        if(spaced&&Math.max(...prices)-bottom<=a*.5&&Number.isFinite(neck)&&b.c>neck+a*.05)return plan(c,'BUY',bottom-a*.15,[n===3?'ثلاثة قيعان محورية متقاربة ضمن هامش 0.5 ATR':'قاعان محوريتان متقاربان ضمن هامش 0.5 ATR','تم تحديد خط العنق بين القيعان','إغلاق مكتمل فوق خط العنق أكد النموذج الانعكاسي','الهدف النهائي بإسقاط ارتفاع النموذج فوق خط العنق'],{level:neck,patternTarget:neck+(neck-bottom)});
      }
    }
    return null;
  }
  function continuation(c,bars){
    const {i,b,a,e20,e50,highPivots,lowPivots}=c;if(i<45)return null;
    const hs=highPivots.filter(x=>x.i>i-35),ls=lowPivots.filter(x=>x.i>i-35);
    if(hs.length>=2&&ls.length>=2){
      const h1=hs[hs.length-2],h2=hs[hs.length-1],l1=ls[ls.length-2],l2=ls[ls.length-1];
      const lowerHigh=h2.price<h1.price-a*.18,higherLow=l2.price>l1.price+a*.18;
      const flatHigh=Math.abs(h2.price-h1.price)<=a*.35,flatLow=Math.abs(l2.price-l1.price)<=a*.35;
      if(flatHigh&&higherLow&&b.c>Math.max(h1.price,h2.price)+a*.05)return plan(c,'BUY',Math.min(l1.price,l2.price)-a*.15,['حد علوي شبه أفقي مع قيعان صاعدة: مثلث صاعد','إغلاق مكتمل فوق مقاومة النموذج','الاختراق أكد استمرار الضغط الشرائي']);
      if(lowerHigh&&flatLow&&b.c<Math.min(l1.price,l2.price)-a*.05)return plan(c,'SELL',Math.max(h1.price,h2.price)+a*.15,['قمم هابطة مع دعم شبه أفقي: مثلث هابط','إغلاق مكتمل تحت دعم النموذج','الكسر أكد استمرار الضغط البيعي']);
      if(lowerHigh&&higherLow){
        if(b.c>Math.max(h1.price,h2.price)+a*.05&&e20>e50)return plan(c,'BUY',Math.min(l1.price,l2.price)-a*.15,['قمم هابطة وقيعان صاعدة: مثلث متماثل','الإغلاق اخترق الحد العلوي','الاتجاه السابق صاعد ويدعم الاستمرارية']);
        if(b.c<Math.min(l1.price,l2.price)-a*.05&&e20<e50)return plan(c,'SELL',Math.max(h1.price,h2.price)+a*.15,['قمم هابطة وقيعان صاعدة: مثلث متماثل','الإغلاق كسر الحد السفلي','الاتجاه السابق هابط ويدعم الاستمرارية']);
      }
    }
    const impulseBars=bars.slice(Math.max(20,i-12),i-4);
    for(let k=impulseBars.length-1;k>=0;k--){const x=impulseBars[k],idx=bars.indexOf(x),height=body(x);if(height<a*1.1)continue;
      const base=bars.slice(idx+1,i);if(base.length<3||base.length>8)continue;
      const hi=Math.max(...base.map(z=>z.h)),lo=Math.min(...base.map(z=>z.l)),retracement=x.c>x.o?(x.c-lo)/height:(hi-x.c)/height;
      if(x.c>x.o&&retracement<=.55&&b.c>hi&&isBull(b)&&e20>e50)return plan(c,'BUY',lo-a*.15,['اندفاع صاعد سبق فترة تماسك قصيرة: علم/راية محتملة','التصحيح لم يتجاوز 55% من جسم الاندفاع','إغلاق مكتمل فوق حد التماسك أكد الاستمرارية']);
      if(x.c<x.o&&retracement<=.55&&b.c<lo&&isBear(b)&&e20<e50)return plan(c,'SELL',hi+a*.15,['اندفاع هابط سبق فترة تماسك قصيرة: علم/راية محتملة','التصحيح لم يتجاوز 55% من جسم الاندفاع','إغلاق مكتمل تحت حد التماسك أكد الاستمرارية']);
    }
    return null;
  }
  function priceAction(c,bars){
    const {i,b,a,prior,hi,lo,volRatio}=c;if(i<25)return null;
    const prev=bars.slice(i-5,i),shrinking=prev.length>=4&&prev.slice(1).every((x,j)=>range(x)<=range(prev[j])*1.08)&&range(prev[3])<a*.8;
    const nearSupport=b.l<=lo+a*.35,nearResistance=b.h>=hi-a*.35;
    if(shrinking&&nearSupport&&isBull(b)&&lowerWick(b)>body(b)*1.1&&(!Number.isFinite(volRatio)||volRatio>=.9))return plan(c,'BUY',b.l-a*.12,['انكماش تدريجي في مدى الشموع قرب الدعم','شمعة صاعدة رفضت الأسعار المنخفضة','الضغط البيعي فقد زخمه قبل الارتداد']);
    if(shrinking&&nearResistance&&isBear(b)&&upperWick(b)>body(b)*1.1&&(!Number.isFinite(volRatio)||volRatio>=.9))return plan(c,'SELL',b.h+a*.12,['انكماش تدريجي في مدى الشموع قرب المقاومة','شمعة هابطة رفضت الأسعار المرتفعة','الضغط الشرائي فقد زخمه قبل الهبوط']);
    return null;
  }
  function trendPullback(c){
    const {b,a,cl,e20,e50,rv}=c;if(!Number.isFinite(e20)||!Number.isFinite(e50)||!Number.isFinite(rv))return null;
    if(e20>e50&&b.l<=e20+a*.3&&b.c>e20&&isBull(b)&&rv>=48&&rv<=72)return plan(c,'BUY',Math.min(b.l,e20)-a*.25,['EMA20 أعلى EMA50: اتجاه صاعد','السعر صحح باتجاه EMA20 دون كسر الاتجاه','إغلاق صاعد فوق EMA20 وRSI يدعم استمرار الزخم']);
    if(e20<e50&&b.h>=e20-a*.3&&b.c<e20&&isBear(b)&&rv>=28&&rv<=52)return plan(c,'SELL',Math.max(b.h,e20)+a*.25,['EMA20 أدنى EMA50: اتجاه هابط','السعر صحح باتجاه EMA20 دون إبطال الاتجاه','إغلاق هابط تحت EMA20 وRSI يدعم استمرار الزخم']);
    return null;
  }
  function timeCycle(c,bars){
    const {i,b,a,highPivots,lowPivots,rv}=c;
    function cycle(piv,side){
      if(piv.length<4)return null;const gaps=[];for(let j=Math.max(1,piv.length-6);j<piv.length;j++){const d=piv[j].i-piv[j-1].i;if(d>=4&&d<=80)gaps.push(d)}if(gaps.length<3)return null;
      const period=mean(gaps),last=piv[piv.length-1],elapsed=i-last.i,phase=Math.abs(elapsed-period);
      if(phase>1.5||elapsed<4)return null;
      if(side==='low'&&isBull(b)&&b.c>bars[i-1].h&&rv>45)return {dir:'BUY',stop:last.price-a*.15,why:['تقدير الدورة من متوسط '+fmt(period,1)+' شمعة بين القيعان المحورية','السعر داخل نافذة اكتمال الدورة ±1.5 شمعة','تأكيد سعري صاعد بعد القاع؛ التوقيت وحده لا ينشئ صفقة']};
      if(side==='high'&&isBear(b)&&b.c<bars[i-1].l&&rv<55)return {dir:'SELL',stop:last.price+a*.15,why:['تقدير الدورة من متوسط '+fmt(period,1)+' شمعة بين القمم المحورية','السعر داخل نافذة اكتمال الدورة ±1.5 شمعة','تأكيد سعري هابط بعد القمة؛ التوقيت وحده لا ينشئ صفقة']};
      return null;
    }
    const x=cycle(lowPivots,'low')||cycle(highPivots,'high');return x?plan(c,x.dir,x.stop,x.why,{cycleWindow:true}):null;
  }
  function momentum(c,bars){
    const {i,b,a,volRatio,e20,e50}=c;
    if(i<45||!Number.isFinite(a)||a<=0)return null;
    // Search recent completed impulse candles. The breakout range must be
    // calculated BEFORE the impulse candle; including the impulse in hi/lo
    // makes a close-above-high (or close-below-low) test impossible.
    for(let k=i-1;k>=Math.max(20,i-8);k--){
      const impulse=bars[k],impulseBody=body(impulse);
      if(impulseBody<a*.85)continue;
      const base=bars.slice(k-20,k);
      const retestBars=bars.slice(k+1,i+1);
      if(base.length!==20||retestBars.length<1||retestBars.length>8)continue;
      const baseHigh=Math.max(...base.map(x=>x.h));
      const baseLow=Math.min(...base.map(x=>x.l));
      if(impulse.c>impulse.o&&impulse.c>baseHigh+a*.05&&e20>e50){
        const retracement=(impulse.c-Math.min(...retestBars.map(x=>x.l)))/impulseBody;
        if(retracement>=0&&retracement<=.55&&b.l<=impulse.c+a*.25&&b.c>impulse.c&&isBull(b)&&(!Number.isFinite(volRatio)||volRatio>=1))
          return plan(c,'BUY',Math.min(b.l,impulse.l)-a*.15,['شمعة اندفاع صاعدة بجسم لا يقل عن 0.85 ATR وأغلقت فوق أعلى 20 شمعة سابقة','إعادة الاختبار لم تتجاوز 55% من جسم الاندفاع','الشمعة المكتملة الحالية لامست منطقة الاختراق ثم أغلقت فوقها صعوداً','EMA20 أعلى EMA50؛ الاتجاه يدعم استمرار الحركة']);
      }
      if(impulse.c<impulse.o&&impulse.c<baseLow-a*.05&&e20<e50){
        const retracement=(Math.max(...retestBars.map(x=>x.h))-impulse.c)/impulseBody;
        if(retracement>=0&&retracement<=.55&&b.h>=impulse.c-a*.25&&b.c<impulse.c&&isBear(b)&&(!Number.isFinite(volRatio)||volRatio>=1))
          return plan(c,'SELL',Math.max(b.h,impulse.h)+a*.15,['شمعة اندفاع هابطة بجسم لا يقل عن 0.85 ATR وأغلقت تحت أدنى 20 شمعة سابقة','إعادة الاختبار لم تتجاوز 55% من جسم الاندفاع','الشمعة المكتملة الحالية اختبرت منطقة الكسر ثم أغلقت دونها هبوطاً','EMA20 أدنى EMA50؛ الاتجاه يدعم استمرار الحركة']);
      }
    }
    return null;
  }
  const RUNNERS={engulfing, pinbar, falsebreak:falseBreak, breakretest:breakoutRetest, chartpattern:chartPattern, continuation, priceaction:priceAction, trendpullback:trendPullback, timecycle:timeCycle, momentum};
  function normalizeBars(raw,tf){
    const sec=tf==='1h'?3600:900,now=Math.floor(Date.now()/1000);
    const arr=raw.map(k=>Array.isArray(k)?({t:+k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5]}):k).map(x=>({...x,t:x.t>1e12?Math.floor(x.t/1000):Math.floor(x.t)})).filter(x=>[x.t,x.o,x.h,x.l,x.c].every(Number.isFinite)&&x.c>0&&x.h>=x.l&&x.h>=Math.max(x.o,x.c)&&x.l<=Math.min(x.o,x.c)).sort((a,b)=>a.t-b.t);
    const closed=arr.filter(x=>x.t+sec<=now);
    if(closed.length<80)throw new Error('شموع مغلقة غير كافية: '+closed.length);
    const age=now-closed[closed.length-1].t;if(age>sec*3+120)throw new Error('آخر شمعة قديمة؛ تم حجب الإشارات');
    return closed;
  }
  async function getBars(sym){
    if(sym==='xau'){
      const r=await fetch('/api/market?action=gold&interval=1h',{cache:'no-store'});if(!r.ok)throw new Error('XAUUSD HTTP '+r.status);
      const e=await r.json(),p=e?.data||e;
      const alignment=p?.alignment||{},alignmentOk=['aligned','current_bar_updated'].includes(alignment.status)&&Number(alignment.offset)===0;
      if(e?.ok===false||p?.symbol!=='XAUUSD'||!alignmentOk||p?.candles?.status!=='ok'||!Array.isArray(p?.ohlc))throw new Error(p?.candles?.error||e?.error||'شموع الذهب غير متطابقة مع السعر المرجعي أو غير متزامنة');
      const q=p.ohlc.map(x=>({t:Math.floor(Date.parse(x.time)/1000),o:+x.open,h:+x.high,l:+x.low,c:+x.close,v:Number.isFinite(+x.volume)?+x.volume:0}));
      return normalizeBars(q,'1h');
    }
    const l=window.__LIVE;if(!l||typeof l.get!=='function')throw new Error('محرك السوق الحي غير جاهز');
    if(l.stale?.[sym])throw new Error('بيانات '+sym.toUpperCase()+' قديمة');
    const p=await l.get(sym,'15m',true);if(!p||!Array.isArray(p.candles))throw new Error('مصدر '+sym.toUpperCase()+' لم يرجع شموعاً');
    return normalizeBars(p.candles,'15m');
  }
  function evalOne(id,bars){
    const c=context(bars),fn=RUNNERS[id],trade=fn(c,bars);
    return {strategyId:id,direction:trade?.direction||'WAIT',trade:trade||null,price:c.b.c,barTime:c.b.t,atr:c.a,checkedAt:stamp()};
  }
  async function scanSymbol(sym){
    try{const bars=await getBars(sym);return {symbol:sym,name:NAMES[sym],timeframe:sym==='xau'?'1h':'15m',bars:bars.length,source:sym==='xau'?'XAUUSD spot-aligned OHLC':'Binance Spot OHLCV',strategies:STRATEGIES.map(s=>evalOne(s.id,bars))}}
    catch(e){return {symbol:sym,name:NAMES[sym],error:e.message,strategies:STRATEGIES.map(s=>({strategyId:s.id,direction:'ERROR',error:e.message,trade:null}))}}
  }
  async function pool(items,limit,fn){const out=Array(items.length);let n=0;async function worker(){while(n<items.length){const i=n++;out[i]=await fn(items[i])}}await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));return out}
  function card(result,meta){
    const t=result.trade,dir=result.direction;
    if(dir==='ERROR')return '<div class="sati-is-row err"><b>'+esc(meta.name)+'</b><span>تعذر التحليل: '+esc(result.error)+'</span></div>';
    if(!t)return '<div class="sati-is-row wait"><b>'+esc(result.symbolName||'')+'</b><span>انتظار · لا توجد شروط مكتملة</span></div>';
    const buy=dir==='BUY';
    return '<article class="sati-is-ticket '+(buy?'buy':'sell')+'"><header><b>'+esc(meta.name)+'</b><strong>'+dir+'</strong></header><div class="sati-is-grid">'+[['الدخول',fmt(t.entry)],['وقف الخسارة',fmt(t.stop)],['TP1 · 1.5R',fmt(t.tp1)],['TP2 · 2.5R',fmt(t.tp2)],['TP3 · 3.5R',fmt(t.tp3)],['اكتمال الشروط',t.score+'/100']].map(x=>'<div><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('')+'</div><div class="sati-is-reasons"><b>أسباب الصفقة</b><ul>'+t.reasons.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div><footer>فريم '+meta.tf+' · آخر شمعة مغلقة '+new Date(result.barTime*1000).toLocaleString()+' · '+esc(t.entryRule)+'</footer></article>';
  }
  function render(results){
    const host=$('satiIndependentResults');if(!host)return;
    const good=results.filter(x=>!x.error),err=results.length-good.length;
    const all=good.flatMap(x=>x.strategies.map(s=>({...s,symbolName:x.name,tf:x.timeframe,symbol:x.symbol})));
    const buys=all.filter(x=>x.direction==='BUY').length,sells=all.filter(x=>x.direction==='SELL').length,wait=all.filter(x=>x.direction==='WAIT').length;
    $('satiIndependentStatus').textContent='اكتمل فحص '+good.length+'/'+results.length+' أصل · '+buys+' شراء · '+sells+' بيع · '+wait+' انتظار'+(err?' · '+err+' أصل تعذر تحليله':'')+' · '+new Date().toLocaleTimeString();
    $('satiIndependentSummary').innerHTML=[['الأصول المفحوصة',good.length+'/'+results.length],['إشارات شراء',buys],['إشارات بيع',sells],['لا توجد فرصة',wait],['أخطاء البيانات',err]].map(x=>'<div class="sati-card"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('');
    host.innerHTML=STRATEGIES.map((s,idx)=>{
      const rows=results.map(r=>{const v=r.strategies.find(x=>x.strategyId===s.id);return {r,v}}),signals=rows.filter(x=>x.v?.trade).length,errors=rows.filter(x=>x.v?.direction==='ERROR').length;
      return '<details class="sati-is-strategy" '+(idx===0?'open':'')+'><summary><span><b>'+esc(s.name)+'</b><small>المرجع: '+esc(s.book)+'</small></span><em>'+signals+' إشارة · '+(SYMBOLS.length-signals-errors)+' انتظار</em></summary><p>'+esc(s.logic)+'</p><div class="sati-is-cards">'+rows.map(({r,v})=>{if(!v)return '';return card({...v,symbolName:r.name},{name:r.name,tf:r.timeframe})}).join('')+'</div></details>';
    }).join('');
    lastResults=results;
    try{localStorage.setItem(STORE,JSON.stringify({at:stamp(),results}))}catch(e){}
  }
  async function run(){
    if(busy)return;busy=true;const btn=$('satiIndependentRun');if(btn){btn.disabled=true;btn.textContent='جارٍ فحص جميع الأصول…'}
    $('satiIndependentStatus').textContent='تحميل الشموع والتحقق من حداثتها ثم تشغيل كل استراتيجية بصورة مستقلة…';
    try{const results=await pool(SYMBOLS,4,scanSymbol);render(results)}
    catch(e){$('satiIndependentStatus').textContent='تعذر إكمال الفحص: '+e.message}
    finally{busy=false;if(btn){btn.disabled=false;btn.textContent='فحص جميع الأزواج والاستراتيجيات'}}
  }
  function mount(){
    const tabs=$('satiTabs'),content=$('satiContent');if(!tabs||!content)return;
    if($('satiIndependentTab'))return;
    const tab=document.createElement('button');tab.id='satiIndependentTab';tab.type='button';tab.dataset.tab='independent';tab.textContent='الاستراتيجيات المستقلة';tabs.appendChild(tab);
    const pane=document.createElement('section');pane.className='sati-pane';pane.dataset.pane='independent';pane.innerHTML='<div class="sati-row"><button id="satiIndependentRun" class="sati-btn primary">فحص جميع الأزواج والاستراتيجيات</button><span class="sati-muted">كل استراتيجية تعمل منفردة على شموع مغلقة؛ لا يتم دمج إشاراتها في قرار واحد.</span></div><div id="satiIndependentStatus" class="sati-status">جاهز للفحص. الذهب XAUUSD على 1h، والأصول الرقمية على 15m وفق بياناتها المتاحة.</div><div id="satiIndependentSummary" class="sati-grid"></div><div id="satiIndependentResults"></div><div class="sati-status">وقف الخسارة خلف قمة/قاع الإشارة مع هامش ATR. الأهداف 1.5R و2.5R و3.5R. درجة اكتمال الشروط ليست احتمال ربح. الأسعار مرجعية للتقييم وليست أوامر منفذة؛ التداول الحقيقي غير مفعّل.</div>';
    content.appendChild(pane);
    tabs.addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b&&b.dataset.tab==='independent')run().catch(()=>{})});
    $('satiIndependentRun').addEventListener('click',run);
    try{const saved=JSON.parse(localStorage.getItem(STORE)||'null');if(saved?.results)render(saved.results)}catch(e){}
  }
  function style(){
    if($('satiIndependentStyle'))return;
    const s=document.createElement('style');s.id='satiIndependentStyle';s.textContent='#satiIndependentResults{display:grid;gap:10px;margin-top:12px}.sati-is-strategy{border:1px solid #29404e;background:#0e1b25;border-radius:12px;padding:10px}.sati-is-strategy summary{display:flex;justify-content:space-between;gap:10px;align-items:center;cursor:pointer;list-style:none}.sati-is-strategy summary::-webkit-details-marker{display:none}.sati-is-strategy summary span{display:grid;gap:4px}.sati-is-strategy summary b{color:#e4f1f5;font-size:13px}.sati-is-strategy summary small{color:#91a9b7;font-size:10px}.sati-is-strategy summary em{font-style:normal;color:#8fc5cf;font-size:11px;white-space:nowrap}.sati-is-strategy>p{color:#9bb0bd;font-size:11px;margin:9px 0}.sati-is-cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.sati-is-ticket{border:1px solid #315064;border-radius:10px;padding:10px;background:#10232d}.sati-is-ticket.buy{border-color:#267b61}.sati-is-ticket.sell{border-color:#944c4c}.sati-is-ticket header{display:flex;justify-content:space-between;gap:8px;margin-bottom:8px;color:#e8f3f6;font-size:12px}.sati-is-ticket.buy header strong{color:#72ddb2}.sati-is-ticket.sell header strong{color:#ff9b96}.sati-is-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.sati-is-grid>div{background:#09151e;border-radius:7px;padding:7px}.sati-is-grid small{display:block;color:#8ea8b6;font-size:10px}.sati-is-grid b{display:block;color:#f0f6f8;font-size:12px;margin-top:3px;overflow-wrap:anywhere}.sati-is-reasons{margin-top:8px;color:#b7c9d1;font-size:11px;line-height:1.6}.sati-is-reasons ul{padding-right:17px;margin-top:3px}.sati-is-ticket footer{border-top:1px solid #263c48;padding-top:7px;margin-top:7px;color:#819ba9;font-size:10px;line-height:1.6}.sati-is-row{display:flex;justify-content:space-between;gap:8px;padding:8px;border-radius:7px;background:#0a1720;color:#a9bbc4;font-size:11px}.sati-is-row.wait{opacity:.72}.sati-is-row.err{color:#ffaaa5}@media(max-width:720px){.sati-is-cards{grid-template-columns:1fr}.sati-is-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.sati-is-strategy summary{align-items:flex-start;flex-direction:column}}';document.head.appendChild(s);
  }
  function init(){style();mount();const open=$('satiOpen');if(open)open.addEventListener('click',()=>setTimeout(mount,0));}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  window.__SATI_INDEPENDENT_STRATEGIES__={run,strategies:STRATEGIES.map(({id,name,book,logic})=>({id,name,book,logic})),last:()=>lastResults};
})();