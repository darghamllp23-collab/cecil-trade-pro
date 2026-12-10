(function(){
 'use strict';
 const $=id=>document.getElementById(id);
 const KEYS={account:'sati.paper.account.v1',journal:'sati.paper.journal.v1',trades:'sati.paper.trades.v1',alerts:'sati.alerts.v1',auto:'sati.paper.auto.v1'};
 const COINS=['xau','btc','eth','bnb','sol','xrp','ada','doge','link','avax','ltc','dot','trx','sui','near'];
 const NAMES={xau:'XAUUSD · الذهب',btc:'BTC/USDT',eth:'ETH/USDT',bnb:'BNB/USDT',sol:'SOL/USDT',xrp:'XRP/USDT',ada:'ADA/USDT',doge:'DOGE/USDT',link:'LINK/USDT',avax:'AVAX/USDT',ltc:'LTC/USDT',dot:'DOT/USDT',trx:'TRX/USDT',sui:'SUI/USDT',near:'NEAR/USDT'};
 const TFS=['5m','15m','1h','4h','1d'];
 const SEC={'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400};
 const fmt=(n,d)=>Number.isFinite(+n)?(+n).toLocaleString('en-US',{maximumFractionDigits:d??2}):'—';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const read=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??f}catch(e){return f}};
 const write=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}};
 const now=()=>Date.now();
 function classifyPaperPnl(value){
  const helper=window.SatiPaperAccounting;
  if(helper&&typeof helper.classify==='function')return helper.classify(value);
  const pnl=Number(value);return !Number.isFinite(pnl)?'UNKNOWN':pnl>0.005?'WIN':pnl< -0.005?'LOSS':'BREAKEVEN';
 }
 function summarizePaperPnl(rows){
  const helper=window.SatiPaperAccounting;
  if(helper&&typeof helper.summarize==='function')return helper.summarize(rows);
  const stats={wins:0,losses:0,breakeven:0,unknown:0,decided:0,net:0,grossWin:0,grossLoss:0,winRate:null,profitFactor:null};
  for(const row of Array.isArray(rows)?rows:[]){const pnl=Number(row&&row.pnl),outcome=classifyPaperPnl(pnl);if(outcome==='UNKNOWN'){stats.unknown++;continue;}stats.net+=pnl;if(outcome==='WIN'){stats.wins++;stats.grossWin+=pnl;}else if(outcome==='LOSS'){stats.losses++;stats.grossLoss+=Math.abs(pnl);}else stats.breakeven++;}
  stats.decided=stats.wins+stats.losses;stats.winRate=stats.decided?stats.wins/stats.decided*100:null;stats.profitFactor=stats.grossLoss>0?stats.grossWin/stats.grossLoss:(stats.grossWin>0?Infinity:null);return stats;
 }
 let account=read(KEYS.account,{balance:10000,initial:10000});
 let orderFlowTimer=null,orderFlowBusy=false;
 let journal=read(KEYS.journal,[]),trades=read(KEYS.trades,[]),lastAnalysis=null,lastBars=null,lastAnalysisSym=null,lastAnalysisTf=null;
  let autoTimer=null, scanning=false, autoTradeTimer=null, autoTradeBusy=false, monitorTimer=null, quoteMonitorTimer=null, quoteMonitorBusy=false, autoLastBar={}, lastMTFConsensus=null;
 function live(){return window.__LIVE||null}
 function currentSym(){const s=window.__CECIL_CHART_STATE__?.();const l=live();const v=s?.sym||l?.sym;return v==='btc'?'btc':(COINS.includes(v)?v:(v||'btc'))}
 function currentTf(){const s=window.__CECIL_CHART_STATE__?.();const l=live();const v=s?.tf||l?.tf;const sym=currentSym();return SEC[v]?v:(sym==='xau'?'1h':'15m')}
 function tfLabel(tf){return tf}
 function fmtTime(t){try{return new Date(t*1000).toLocaleString()}catch(e){return '—'}}
 function setTop(text,good){const e=$('satiTopStatus');e.textContent=text;e.className='sati-badge'+(good===true?' good':good===false?' bad':'')}
 function toast(text){const el=$('satiTopStatus');el.textContent=text;setTimeout(()=>{if(el.textContent===text)setTop('جاهز',true)},3500)}
 function secs(tf){return SEC[tf]||900}
 function cleanBars(pack,tf,sym){
  if(!pack||!Array.isArray(pack.candles))throw new Error('مصدر الشموع لم يرجع بيانات صالحة');
  const l=live();if(l?.stale?.[sym])throw new Error('المصدر يعرض بيانات محفوظة وليست مباشرة');
  const a=pack.candles.map(k=>({t:+k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5]})).filter(x=>[x.t,x.o,x.h,x.l,x.c,x.v].every(Number.isFinite)&&x.c>0&&x.h>=x.l).sort((a,b)=>a.t-b.t);
  const closed=a.filter(x=>x.t+secs(tf)<=Math.floor(now()/1000));
  if(closed.length<60)throw new Error('تحتاج 60 شمعة مغلقة على الأقل؛ المتاح '+closed.length);
  const last=closed[closed.length-1],age=Math.floor(now()/1000)-last.t;
  if(age>secs(tf)*3+120)throw new Error('آخر شمعة قديمة ('+Math.round(age/60)+' دقيقة)؛ أوقف التحليل لحين عودة البيانات');
  return closed;
 }
 async function getBars(sym,tf,force=true){
  if(sym==='xau'){
   const requestTf=SEC[tf]?tf:'1h';
   const response=await fetch('/api/market?action=gold&interval='+encodeURIComponent(requestTf),{cache:'no-store'});
   if(!response.ok)throw new Error('تعذر تحميل بيانات الذهب الحقيقية: HTTP '+response.status);
   const envelope=await response.json(),payload=envelope?.data||envelope;
   if(envelope?.ok===false||payload?.symbol!=='XAUUSD')throw new Error(envelope?.error||payload?.candles?.error||'استجابة مزود الذهب غير صالحة.');
   const analysisAlignment=payload.analysisAlignment||payload.alignment;
   const analysisStatus=payload.analysisStatus||payload.candles?.analysisStatus||payload.candles?.status;
   if(!['aligned','current_bar_updated'].includes(analysisAlignment?.status)||analysisStatus!=='ok'||!payload.technical||!(Number(payload.price)>0))throw new Error('تم إيقاف تحليل الذهب: لا توجد شموع XAUUSD حديثة ومتزامنة للتحليل؛ لن يصدر الساطي إشارة من بيانات غير موثوقة.');
   const gap=Math.abs((Number(payload.technical.price)-Number(payload.price))/Number(payload.price));
   if(!Number.isFinite(gap)||gap>0.001)throw new Error('تم إيقاف تحليل الذهب بسبب اختلاف السعر التحليلي عن السعر المرجعي.');
   const nativeFresh=['aligned','current_bar_updated'].includes(payload.alignment?.status)&&payload.candles?.status==='ok';
   let sourceRows=nativeFresh&&Array.isArray(payload.ohlc)?payload.ohlc:null,analysisTf=payload.technical.timeframe||requestTf;
   if((!sourceRows||sourceRows.length<60)&&Array.isArray(payload.analysisOhlc)&&payload.analysisOhlc.length>=60){
    sourceRows=payload.analysisOhlc;
    analysisTf=payload.technical.timeframe||payload.candles.analysisTimeframe||'5m';
   }
   if(!sourceRows||sourceRows.length<60)throw new Error(payload.candles?.analysisError||payload.candles?.error||'مصدر الذهب لم يرجع 60 شمعة OHLC صالحة للتحليل.');
   const rows=sourceRows.map(x=>({t:Math.floor(Date.parse(x.time)/1000),o:+x.open,h:+x.high,l:+x.low,c:+x.close,v:Number.isFinite(+x.volume)?+x.volume:0})).filter(x=>[x.t,x.o,x.h,x.l,x.c].every(Number.isFinite)&&x.c>0&&x.h>=x.l&&x.h>=Math.max(x.o,x.c)&&x.l<=Math.min(x.o,x.c)).sort((a,b)=>a.t-b.t);
   if(rows.length<60)throw new Error('عدد شموع الذهب الصحيحة أقل من 60 بعد التحقق من OHLC.');
   if(live()){live().srcName=live().srcName||{};live().srcName.xau=(payload.candles.source||'XAUUSD Spot-aligned OHLC')+(analysisTf!==requestTf?' · تحليل '+analysisTf:'');}
   const cleaned=cleanBars({candles:rows.map(x=>[x.t,x.o,x.h,x.l,x.c,x.v]),trades:[]},analysisTf,sym);
   cleaned.analysisTimeframe=analysisTf;
   return cleaned;
  }
  const l=live();if(!l||typeof l.get!=='function')throw new Error('محرك البيانات الحية غير جاهز');
  const pack=await l.get(sym,tf,force);return cleanBars(pack,tf,sym);
 }
 function emaSeries(vals,n){const out=Array(vals.length).fill(NaN);if(vals.length<n)return out;let s=0;for(let i=0;i<n;i++)s+=vals[i];let v=s/n,k=2/(n+1);out[n-1]=v;for(let i=n;i<vals.length;i++){v=vals[i]*k+v*(1-k);out[i]=v}return out}
 function rsiAt(vals,i,n=14){if(i<n)return NaN;let g=0,l=0;for(let j=i-n+1;j<=i;j++){const d=vals[j]-vals[j-1];if(d>0)g+=d;else l-=d}if(l===0)return 100;return 100-100/(1+g/l)}
 function atrAt(bars,i,n=14){if(i<n)return NaN;let sum=0;for(let j=i-n+1;j<=i;j++){const p=bars[j-1],b=bars[j];sum+=Math.max(b.h-b.l,Math.abs(b.h-p.c),Math.abs(b.l-p.c))}return sum/n}
 function macdHistogram(vals){const e12=emaSeries(vals,12),e26=emaSeries(vals,26),m=vals.map((_,i)=>Number.isFinite(e12[i])&&Number.isFinite(e26[i])?e12[i]-e26[i]:NaN),valid=m.map((v,i)=>({v,i})).filter(x=>Number.isFinite(x.v));const sigValid=emaSeries(valid.map(x=>x.v),9),out=Array(vals.length).fill(NaN);valid.forEach((x,j)=>{if(Number.isFinite(sigValid[j]))out[x.i]=x.v-sigValid[j]});return out}
 function analyze(bars,tf){
  const cl=bars.map(x=>x.c),e20=emaSeries(cl,20),e50=emaSeries(cl,50),mh=macdHistogram(cl),i=bars.length-1,b=bars[i],r=rsiAt(cl,i),atr=atrAt(bars,i),volAvg=bars.slice(-21,-1).reduce((s,x)=>s+x.v,0)/Math.max(1,bars.slice(-21,-1).length),vr=volAvg>0?b.v/volAvg:NaN;
  let bull=0,bear=0,reasons=[];
  if(b.c>e20[i]){bull++;reasons.push('الإغلاق فوق EMA20: ميل صاعد')}else{bear++;reasons.push('الإغلاق تحت EMA20: ميل هابط')}
  if(e20[i]>e50[i]){bull++;reasons.push('EMA20 أعلى EMA50: اتجاه صاعد')}else{bear++;reasons.push('EMA20 أدنى EMA50: اتجاه هابط')}
  if(r>=55){bull++;reasons.push('RSI أعلى 55: زخم صاعد')}else if(r<=45){bear++;reasons.push('RSI دون 45: زخم هابط')}else reasons.push('RSI في المنطقة الوسطية');
  if(mh[i]>0){bull++;reasons.push('MACD Histogram موجب')}else if(mh[i]<0){bear++;reasons.push('MACD Histogram سالب')}
  if(vr>=1.15){if(b.c>b.o){bull++;reasons.push('حجم أعلى من المتوسط مع شمعة صاعدة')}else if(b.c<b.o){bear++;reasons.push('حجم أعلى من المتوسط مع شمعة هابطة')}}
  const signal=bull>=4&&bull-bear>=2?'BUY':bear>=4&&bear-bull>=2?'SELL':'NEUTRAL';
  const highs=bars.slice(-50,-1).map(x=>x.h),lows=bars.slice(-50,-1).map(x=>x.l),res=Math.max(...highs),sup=Math.min(...lows);
  const structure=liquidityFromBars(bars);
  if(structure.sweepLow||structure.sweptLow)reasons.push('سحب سيولة أسفل قاع سابق ثم عودة السعر فوق المستوى.');
  if(structure.sweepHigh||structure.sweptHigh)reasons.push('سحب سيولة أعلى قمة سابقة ثم عودة السعر أسفل المستوى.');
  if(structure.bosUp)reasons.push('كسر هيكل صاعد بإغلاق فوق آخر قمة محورية.');
  if(structure.bosDown)reasons.push('كسر هيكل هابط بإغلاق تحت آخر قاع محوري.');
  if(structure.fvgUp)reasons.push('ظهور فجوة قيمة عادلة صاعدة محتملة.');
  if(structure.fvgDown)reasons.push('ظهور فجوة قيمة عادلة هابطة محتملة.');
  return {tf,last:b.c,e20:e20[i],e50:e50[i],rsi:r,atr,hist:mh[i],vol:b.v,volAvg,volRatio:vr,bull,bear,signal,count:bars.length,bar:b.t,barObj:b,res,sup,structure,reasons};
 }
 function signalClass(signal){return signal==='BUY'?'sati-buy':signal==='SELL'?'sati-sell':'sati-neutral'}
 function renderMetrics(a){$('satiMetrics').innerHTML=[['السعر عند إغلاق الشمعة',fmt(a.last,6)],['RSI 14',fmt(a.rsi,1)],['EMA 20',fmt(a.e20,6)],['EMA 50',fmt(a.e50,6)],['MACD Histogram',fmt(a.hist,6)],['ATR 14',fmt(a.atr,6)],['الحجم / المتوسط',fmt(a.volRatio,2)+'x'],['توافق صعود / هبوط',a.bull+' / '+a.bear]].map(x=>'<div class="sati-card"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('')}
 function renderMain(a,sym,tf){
  lastAnalysis=a;lastAnalysisSym=sym;lastAnalysisTf=tf;
  $('satiSymbol').textContent=NAMES[sym]||sym.toUpperCase();$('satiTimeframe').textContent=tf+(a.tf!==tf?' · تحليل '+a.tf:'');$('satiSource').textContent='المصدر: '+(live()?.srcName?.[sym]||'exchange');$('satiLastUpdate').textContent='آخر شمعة مغلقة: '+fmtTime(a.bar);
  const e=$('satiMainSignal');e.className='sati-signal '+signalClass(a.signal);e.textContent=(a.signal==='BUY'?'BUY — ميل صاعد':a.signal==='SELL'?'SELL — ميل هابط':'NEUTRAL — لا توجد أفضلية كافية')+' | '+a.bull+' عوامل صعودية مقابل '+a.bear+' هبوطية';
  renderMetrics(a);$('satiReasons').innerHTML=a.reasons.map(x=>'<div class="sati-kv"><span>'+esc(x)+'</span><b>✓</b></div>').join('');
  const st=a.structure||{},status=st.setup==='BUY'?'سحب سيولة شرائية + اندفاع':st.setup==='SELL'?'سحب سيولة بيعية + اندفاع':st.bosUp?'كسر هيكل صاعد':st.bosDown?'كسر هيكل هابط':'لا يوجد تأكيد هيكلي مكتمل';
  $('satiLevels').innerHTML='<div class="sati-kv"><span>مقاومة نطاق آخر 50 شمعة</span><b>'+fmt(a.res,6)+'</b></div><div class="sati-kv"><span>دعم نطاق آخر 50 شمعة</span><b>'+fmt(a.sup,6)+'</b></div><div class="sati-kv"><span>آخر قمة محورية مؤكدة</span><b>'+fmt(st.resistance?.price,6)+'</b></div><div class="sati-kv"><span>آخر قاع محوري مؤكد</span><b>'+fmt(st.support?.price,6)+'</b></div><div class="sati-kv"><span>بنية السوق / السيولة</span><b>'+status+'</b></div><div class="sati-kv"><span>ATR(14)</span><b>'+fmt(a.atr,6)+'</b></div><div class="sati-kv"><span>الحجم / المتوسط</span><b>'+(Number.isFinite(a.volRatio)?fmt(a.volRatio,2)+'x':'غير متاح من مزود الذهب')+'</b></div>';
 }
 async function refreshAI(){
  const sym=currentSym(),tf=currentTf();if(!COINS.includes(sym))throw new Error('اختر أصلاً مدعوماً للتحليل المتقدم');
  setTop('جارٍ تحديث الشموع…');const bars=await getBars(sym,tf,true);const analysisTf=bars.analysisTimeframe||tf;const a=analyze(bars,analysisTf);a.chartTimeframe=tf;lastBars=bars;renderMain(a,sym,tf);setTop('البيانات محدثة',true);await checkPaperExits(sym,bars,tf);renderAccount();return a;
 }
 async function runMTF(){
  const sym=currentSym();if(!COINS.includes(sym))throw new Error('اختر أصلاً مدعوماً للتحليل متعدد الفريمات');
  $('satiMTFStatus').textContent='يتم تحميل الفريمات من المصدر نفسه…';$('satiMTFBody').innerHTML='';$('satiMTFSummary').textContent='بانتظار اكتمال الفريمات.';
  const frames=sym==='xau'?['1h','4h','1d']:['5m','15m','1h','4h','1d'],out=[],errors=[];
  for(const tf of frames){
   try{
    const bars=await getBars(sym,tf,true),a=analyze(bars,tf);out.push(a);
    $('satiMTFBody').insertAdjacentHTML('beforeend','<tr><td>'+tf+'</td><td>'+fmt(a.last,6)+'</td><td>'+fmt(a.e20,5)+' / '+fmt(a.e50,5)+'</td><td>'+fmt(a.rsi,1)+'</td><td class="'+(a.signal==='BUY'?'sati-up':a.signal==='SELL'?'sati-down':'sati-warn')+'">'+a.signal+'</td><td>'+a.count+'</td></tr>');
   }catch(e){errors.push(tf+': '+e.message);$('satiMTFBody').insertAdjacentHTML('beforeend','<tr><td>'+tf+'</td><td colspan="5" class="sati-warn">'+esc(e.message)+'</td></tr>')}
  }
  const core=['1h','4h','1d'].map(tf=>out.find(x=>x.tf===tf));
  const complete=core.every(Boolean),same=complete&&core.every(x=>x.signal===core[0].signal&&x.signal!=='NEUTRAL');
  const signal=same?core[0].signal:'NEUTRAL';
  lastMTFConsensus={sym,signal,complete,frames:core.filter(Boolean),checkedAt:now()};
  const buy=out.filter(x=>x.signal==='BUY').length,sell=out.filter(x=>x.signal==='SELL').length;
  const why=!complete?'لم تكتمل بيانات فريمات 1h و4h و1d؛ لا يسمح بفتح صفقة آلية.':same?'توافق كامل بين الساعة و4 ساعات واليومي؛ الاتجاه '+(signal==='BUY'?'صاعد':'هابط')+'.':'لا يوجد توافق كامل بين الساعة و4 ساعات واليومي؛ القرار انتظار دون دخول.';
  $('satiMTFStatus').textContent='اكتمل '+out.length+' من '+frames.length+' فريمات'+(errors.length?' · توجد مصادر غير متاحة':'')+'.';
  $('satiMTFSummary').textContent='التوافق: '+buy+' صاعد، '+sell+' هابط، '+(out.length-buy-sell)+' محايد. '+why;
  return out;
 }
 function liquidityFromBars(bars){
  const last=bars.length-1,b=bars[last],atr=atrAt(bars,last),look=bars.slice(Math.max(0,last-60),last);
  const hi=Math.max(...look.map(x=>x.h)),lo=Math.min(...look.map(x=>x.l));
  const volWindow=look.slice(-20),volAvg=volWindow.reduce((sum,x)=>sum+x.v,0)/Math.max(1,volWindow.length);
  const pivotHighs=[],pivotLows=[];
  for(let i=Math.max(3,last-60);i<=last-3;i++){
   let ph=true,pl=true;
   for(let j=i-3;j<=i+3;j++){if(j===i)continue;if(bars[j].h>=bars[i].h)ph=false;if(bars[j].l<=bars[i].l)pl=false}
   if(ph)pivotHighs.push({i,price:bars[i].h,t:bars[i].t});
   if(pl)pivotLows.push({i,price:bars[i].l,t:bars[i].t});
  }
  const resistance=pivotHighs.length?pivotHighs[pivotHighs.length-1]:null;
  const support=pivotLows.length?pivotLows[pivotLows.length-1]:null;
  const recent=bars.slice(-5,-1);
  const sweptHigh=recent.some((x,k)=>{const level=resistance?.price??hi;return x.h>level+atr*.03&&x.c<level});
  const sweptLow=recent.some((x,k)=>{const level=support?.price??lo;return x.l<level-atr*.03&&x.c>level});
  const sweepHigh=b.h>hi+atr*.03&&b.c<hi;
  const sweepLow=b.l<lo-atr*.03&&b.c>lo;
  const displacement=Math.abs(b.c-b.o)>=atr*.8;
  const bullish=b.c>b.o&&displacement,bearish=b.c<b.o&&displacement;
  const fvgUp=last>=2&&bars[last-2].h< b.l, fvgDown=last>=2&&bars[last-2].l>b.h;
  const bosUp=!!resistance&&b.c>resistance.price,bosDown=!!support&&b.c<support.price;
  let demand=null,supply=null;
  for(let i=last-2;i>=Math.max(2,last-24);i--){const x=bars[i],n=bars[i+1];
   if(!demand&&x.c<x.o&&n.c>x.h&&n.c-n.o>atr*.7)demand={low:x.l,high:x.h};
   if(!supply&&x.c>x.o&&n.c<x.l&&n.o-n.c>atr*.7)supply={low:x.l,high:x.h};
  }
  const buySweep=sweepLow||sweptLow,sellSweep=sweepHigh||sweptHigh;
  const setup=buySweep&&bullish?'BUY':sellSweep&&bearish?'SELL':'WAIT';
  const zone=setup==='BUY'?{low:b.l,high:Math.min(b.o,b.c)+atr*.25}:setup==='SELL'?{low:Math.max(b.o,b.c)-atr*.25,high:b.h}:null;
  return {hi,lo,atr,volRatio:volAvg?b.v/volAvg:NaN,sweepHigh,sweepLow,sweptHigh,sweptLow,bosUp,bosDown,displacement,bullish,bearish,fvgUp,fvgDown,resistance,support,demand,supply,setup,zone,price:b.c};
 }
 async function runLiquidity(){
  const sym=currentSym();if(!COINS.includes(sym))throw new Error('اختر أصلاً مدعوماً');$('satiLiqStatus').textContent='قراءة الشموع ودفتر الأوامر…';const tf=currentTf(),bars=await getBars(sym,tf,true),lq=liquidityFromBars(bars);let book=null,bookErr='';
  const map={btc:'BTCUSDT',eth:'ETHUSDT',bnb:'BNBUSDT',sol:'SOLUSDT',xrp:'XRPUSDT',ada:'ADAUSDT',doge:'DOGEUSDT',link:'LINKUSDT',avax:'AVAXUSDT',ltc:'LTCUSDT',dot:'DOTUSDT',trx:'TRXUSDT',sui:'SUIUSDT',near:'NEARUSDT'};
  if(map[sym]){try{const r=await fetch('https://data-api.binance.vision/api/v3/depth?symbol='+map[sym]+'&limit=100',{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);book=await r.json();if(!Array.isArray(book.bids)||!Array.isArray(book.asks))throw new Error('صيغة دفتر الأوامر غير صالحة')}catch(e){bookErr=e.message}}else{bookErr='دفتر أوامر XAUUSD الفوري غير متاح من مزود الشموع؛ تم تحليل مستويات OHLC فقط.'}
  let bid=0,ask=0,rows=[];if(book){bid=book.bids.reduce((s,x)=>s+(+x[0])*(+x[1]),0);ask=book.asks.reduce((s,x)=>s+(+x[0])*(+x[1]),0);for(const [side,arr] of [['شراء',book.bids.slice(0,5)],['بيع',book.asks.slice(0,5)]])for(const x of arr)rows.push({side,price:+x[0],qty:+x[1],value:(+x[0])*(+x[1])})}
  const imbalance=bid+ask?(bid-ask)/(bid+ask)*100:NaN;
  $('satiLiqMetrics').innerHTML=[['قيمة أوامر الشراء',book?fmt(bid,0)+' USDT':'غير متاح'],['قيمة أوامر البيع',book?fmt(ask,0)+' USDT':'غير متاح'],['فرق عمق الدفتر',book?fmt(imbalance,1)+'%':'غير متاح'],['مقاومة نطاق الشموع',fmt(lq.hi,6)],['دعم نطاق الشموع',fmt(lq.lo,6)],['حجم آخر شمعة',fmt(lq.volRatio,2)+'x متوسط']].map(x=>'<div class="sati-card"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('');
  let findings=[];
  if(lq.sweepHigh||lq.sweptHigh)findings.push('سحب سيولة بيعي محتمل: السعر تجاوز قمة مرجعية ثم عاد وأغلق أسفلها.');
  if(lq.sweepLow||lq.sweptLow)findings.push('سحب سيولة شرائي محتمل: السعر كسر قاعاً مرجعياً ثم عاد وأغلق فوقه.');
  if(lq.resistance)findings.push('آخر قمة محورية مؤكدة: '+fmt(lq.resistance.price,6));
  if(lq.support)findings.push('آخر قاع محوري مؤكد: '+fmt(lq.support.price,6));
  if(lq.bosUp)findings.push('كسر هيكل صاعد بإغلاق فوق آخر قمة محورية.');
  if(lq.bosDown)findings.push('كسر هيكل هابط بإغلاق تحت آخر قاع محوري.');
  if(lq.fvgUp)findings.push('فجوة قيمة عادلة صاعدة محتملة بين '+fmt(bars[bars.length-3].h,6)+' و'+fmt(bars[bars.length-1].l,6));
  if(lq.fvgDown)findings.push('فجوة قيمة عادلة هابطة محتملة بين '+fmt(bars[bars.length-1].h,6)+' و'+fmt(bars[bars.length-3].l,6));
  if(lq.demand)findings.push('منطقة طلب محتملة: '+fmt(lq.demand.low,6)+' – '+fmt(lq.demand.high,6));
  if(lq.supply)findings.push('منطقة عرض محتملة: '+fmt(lq.supply.low,6)+' – '+fmt(lq.supply.high,6));
  if(lq.zone)findings.push('منطقة دخول مراقبة '+lq.setup+': '+fmt(lq.zone.low,6)+' – '+fmt(lq.zone.high,6));
  else findings.push('لا توجد حالياً إشارة سحب سيولة يتبعها اندفاع سعري؛ الانتظار أفضل من مطاردة السعر.');
  if(lq.volRatio>1.5&&lastAnalysisSym!=='xau')findings.push('حجم التداول أعلى من المتوسط بنحو '+fmt(lq.volRatio,2)+' مرة.');
  if(!findings.length)findings.push('لا توجد بنية سعرية مكتملة حالياً.');
  $('satiLiqFindings').innerHTML=findings.map(x=>'<div class="sati-kv"><span>'+esc(x)+'</span></div>').join('');$('satiBookBody').innerHTML=rows.length?rows.map(x=>'<tr><td>'+x.side+'</td><td>'+fmt(x.price,6)+'</td><td>'+fmt(x.qty,5)+'</td><td>'+fmt(x.value,2)+'</td></tr>').join(''):'<tr><td colspan="4">دفتر الأوامر غير متاح: '+esc(bookErr)+'</td></tr>';$('satiLiqStatus').textContent=book?'دفتر أوامر Binance العام · لقطة حديثة · مستويات الشموع من '+tf:'فشل تحميل دفتر الأوامر ('+bookErr+'). تحليل الشموع نجح.';
 }
 async function refreshChartOrderFlow(){
  if(orderFlowBusy)return;
  const state=window.__CECIL_CHART_STATE__?.(),sym=state?.sym||currentSym(),tf=state?.tf||currentTf();
  if(!sym)return;
  const pairs={xau:'XAUUSDT',btc:'BTCUSDT',eth:'ETHUSDT',bnb:'BNBUSDT',sol:'SOLUSDT',xrp:'XRPUSDT',ada:'ADAUSDT',doge:'DOGEUSDT',link:'LINKUSDT',avax:'AVAXUSDT',ltc:'LTCUSDT',dot:'DOTUSDT',trx:'TRXUSDT',sui:'SUIUSDT',near:'NEARUSDT'};
  const pair=pairs[sym];if(!pair)return;orderFlowBusy=true;
  const isGold=sym==='xau';
  const marketBase=isGold?'https://fapi.binance.com/fapi/v1/':'https://data-api.binance.vision/api/v3/';
  try{
   const pull=async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
   let results;
   if(isGold){
    const tape=(window.__LIVE?.goldTrades||[]).slice(-1000);
    results=[
     {status:'fulfilled',value:null},
     {status:'fulfilled',value:tape}
    ];
   }else{
    results=await Promise.allSettled([
     pull(marketBase+'depth?symbol='+pair+'&limit=100'),
     pull(marketBase+'aggTrades?symbol='+pair+'&limit=1000')
    ]);
   }
   const current=window.__CECIL_CHART_STATE__?.();if(current&&(current.sym!==sym||current.tf!==tf))return;
   const book=results[0].status==='fulfilled'?results[0].value:null,tape=results[1].status==='fulfilled'?results[1].value:null;
   const walls=rows=>Array.isArray(rows)?rows.map(x=>({price:+x[0],qty:+x[1],usd:(+x[0])*(+x[1])})).filter(x=>Number.isFinite(x.price)&&Number.isFinite(x.usd)&&x.price>0&&x.usd>0).sort((a,b)=>b.usd-a.usd).slice(0,8):[];
   const bidWalls=book?walls(book.bids):[],askWalls=book?walls(book.asks):[];
    let buyUsd=0,sellUsd=0,buyCount=0,sellCount=0,latestTapeAt=0;
   const footprint=Array.from({length:window.__chart?.candles?.length||0},()=>({buy:0,sell:0,count:0}));
   const bars=window.__chart?.candles||[];
   if(Array.isArray(tape))for(const x of tape){
    const value=(+x.p)*(+x.q),rawStamp=+(x.T??x.E??x.time),stamp=rawStamp>1e12?rawStamp/1000:rawStamp;
     if(!(value>0&&Number.isFinite(value)))continue;
     if(Number.isFinite(stamp)&&stamp>0)latestTapeAt=Math.max(latestTapeAt,stamp*1000);
    const buyerInitiated=x.m!==true;
    if(buyerInitiated){buyUsd+=value;buyCount++}else{sellUsd+=value;sellCount++}
    if(bars.length&&Number.isFinite(stamp)){
      let lo=0,hi=bars.length-1,found=-1;
      while(lo<=hi){const mid=(lo+hi)>>1;if(+bars[mid].t<=stamp){found=mid;lo=mid+1}else hi=mid-1}
      if(found>=0){const next=bars[found+1]?.t;if(next==null||stamp<+next){footprint[found][buyerInitiated?'buy':'sell']+=value;footprint[found].count++}}
    }
   }
   const cvd=Array(bars.length).fill(NaN);let cumulative=0;
   for(let i=0;i<bars.length;i++){const d=footprint[i];if(d&&d.buy+d.sell>0)cumulative+=d.buy-d.sell;cvd[i]=cumulative}
    const nowAt=now(),tapeAge=latestTapeAt>0?nowAt-latestTapeAt:Infinity,tapeFresh=Array.isArray(tape)&&tape.length>0&&tapeAge>=-5000&&tapeAge<=90000;
    const bookValid=!!(book&&Array.isArray(book.bids)&&Array.isArray(book.asks));
    window.__SATI_ORDERFLOW__={sym,tf,at:nowAt,lastTapeAt:latestTapeAt,buyUsd,sellUsd,buyCount,sellCount,bidWalls,askWalls,footprint,cvd,bookOk:bookValid,tapeOk:tapeFresh,bookError:bookValid?null:(isGold?'دفتر أوامر الذهب غير متاح في هذا المصدر':'تعذر تحميل دفتر الأوامر')};
   if(window.__chart)window.__chart.draw();
  }catch(e){window.__SATI_ORDERFLOW__={sym,tf,at:now(),buyUsd:null,sellUsd:null,bidWalls:[],askWalls:[],footprint:[],cvd:[],error:e.message};if(window.__chart)window.__chart.draw()}
  finally{orderFlowBusy=false}
 }
 function getRiskPlan(side){
  if(!lastAnalysis||!lastBars)throw new Error('حدّث تحليل الساطي أولاً');
  if(side!=='BUY'&&side!=='SELL')throw new Error('اتجاه الصفقة غير صالح');
  const bars=lastBars,entry=lastAnalysis.last,atr=lastAnalysis.atr;
  if(!(entry>0&&atr>0&&Number.isFinite(atr))||bars.length<20)throw new Error('بيانات السعر أو ATR غير كافية لخطة هيكلية');
  const structure=liquidityFromBars(bars),buffer=Math.max(atr*.15,entry*.0001);
  const pivotLows=[],pivotHighs=[];
  for(let i=Math.max(2,bars.length-16);i<bars.length-2;i++){
   const x=bars[i];if(bars[i-1].l>x.l&&bars[i+1].l>x.l)pivotLows.push(x.l);
   if(bars[i-1].h<x.h&&bars[i+1].h<x.h)pivotHighs.push(x.h);
  }
  let stopBase=null,target=null;
  if(side==='BUY'){
   const lows=[structure.support?.price,structure.demand?.low,...pivotLows].filter(x=>Number.isFinite(x)&&x<entry);
   stopBase=lows.length?Math.max(...lows):null;
   const targets=[structure.resistance?.price,structure.hi].filter(x=>Number.isFinite(x)&&x>entry);
   target=targets.length?Math.min(...targets):null;
  }else{
   const highs=[structure.resistance?.price,structure.supply?.high,...pivotHighs].filter(x=>Number.isFinite(x)&&x>entry);
   stopBase=highs.length?Math.min(...highs):null;
   const targets=[structure.support?.price,structure.lo].filter(x=>Number.isFinite(x)&&x<entry);
   target=targets.length?Math.max(...targets):null;
  }
  if(stopBase==null||target==null)throw new Error('لا توجد قمة/قاع هيكلي صالح حول السعر؛ تم إلغاء الدخول بدلاً من اختراع مستويات');
  const stop=side==='BUY'?stopBase-buffer:stopBase+buffer,dist=Math.abs(entry-stop);
  if(!(dist>0&&Number.isFinite(dist)))throw new Error('مسافة وقف الخسارة الهيكلي غير صالحة');
  const reward=side==='BUY'?target-entry:entry-target,rr=reward/dist;
  if(!(reward>0&&rr>=1.5))throw new Error('الهدف الهيكلي الأقرب لا يحقق عائداً إلى مخاطرة 1.5R؛ الساطي ينتظر');
  const balance=Math.max(0,+$('satiBalanceInput').value||account.balance||10000),riskPct=Math.min(5,Math.max(.1,+$('satiRiskInput').value||1)),riskMoney=balance*riskPct/100;
  let qty=Math.min(riskMoney/dist,balance/entry);
  if(!(qty>0&&Number.isFinite(qty)))throw new Error('تعذر حساب حجم الصفقة');
  const actualRisk=qty*dist,notional=qty*entry;
  return {side,balance,riskPct,rr,entry,dist,qty,actualRisk,stop,target,notional,structureBased:true,stopBase,targetBase:target};
 }
 function buildSatiConfluence(a){
  const sym=lastAnalysisSym||currentSym(),tf=lastAnalysisTf||currentTf(),lq=lastBars?liquidityFromBars(lastBars):null,mtf=lastMTFConsensus;
   const flow=window.__SATI_ORDERFLOW__,flowAge=flow?now()-Number(flow.at):Infinity,fresh=!!(flow&&flow.sym===sym&&flow.tf===tf&&flowAge>=0&&flowAge<=90000&&flow.tapeOk&&Number.isFinite(Number(flow.lastTapeAt))&&now()-Number(flow.lastTapeAt)>=-5000&&now()-Number(flow.lastTapeAt)<=90000),bookFresh=!!(flow&&flow.sym===sym&&flow.tf===tf&&flowAge>=0&&flowAge<=90000&&flow.bookOk===true);
  const reasons=[],checks=[];let score=0,decision='NO TRADE',side=null,plan=null;
  if(a?.signal==='BUY'||a?.signal==='SELL'){side=a.signal;score+=2;reasons.push('التحليل الفني يؤيد '+side+' ('+a.bull+'/5 صعود، '+a.bear+'/5 هبوط).')}
  else{side=null;reasons.push('التحليل الفني محايد؛ لا يوجد اتجاه أساسي كافٍ.')}
  const mtfOk=!!(mtf&&mtf.sym===sym&&mtf.complete&&mtf.signal!=='NEUTRAL'&&mtf.signal===side);
  if(mtfOk){score+=3;reasons.push('توافق 1h و4h واليومي مع اتجاه الإشارة.')}
  else{reasons.push(mtf&&mtf.sym===sym?'الفريمات الكبيرة لا تؤكد الاتجاه نفسه.':'لم يكتمل تحليل الفريمات الكبيرة لهذا الأصل.')}
  const liqOk=!!(lq&&side&&((lq.setup===side)||(side==='BUY'&&lq.bosUp)||(side==='SELL'&&lq.bosDown)));
  if(liqOk){score+=2;reasons.push(lq.setup===side?'سحب سيولة يتبعه اندفاع سعري في اتجاه الإشارة.':'كسر هيكل سعري يؤيد الاتجاه.')}
  else if(lq){reasons.push('لا يوجد تأكيد كافٍ من سحب السيولة أو كسر الهيكل.')}
  let flowSide=null,flowPct=null,bookSide=null;
  if(fresh&&Number.isFinite(flow.buyUsd)&&Number.isFinite(flow.sellUsd)&&(flow.buyUsd+flow.sellUsd)>0){
   flowPct=flow.buyUsd/(flow.buyUsd+flow.sellUsd)*100;flowSide=flowPct>=55?'BUY':flowPct<=45?'SELL':null;
   if(flowSide&&flowSide===side){score+=1;reasons.push('الصفقات المنفذة تؤيد الاتجاه: شراء '+fmt(flowPct,1)+'% من العينة.')}
   else if(flowSide&&side&&flowSide!==side)reasons.push('تدفق الصفقات المنفذة يعاكس الاتجاه الفني؛ تعارض في الـ Order Flow.')
   else reasons.push('تدفق الصفقات متوازن نسبياً ولا يعطي أفضلية واضحة.')
  }else reasons.push(sym==='xau'?'لا تتوفر صفقات موحدة موثوقة للذهب الفوري؛ تم استبعاد Footprint/CVD من القرار.':'بيانات الصفقات المنفذة غير حديثة أو غير متاحة.')
  if(bookFresh&&Array.isArray(flow.bidWalls)&&Array.isArray(flow.askWalls)){
   const bid=flow.bidWalls.reduce((v,x)=>v+(+x.usd||0),0),ask=flow.askWalls.reduce((v,x)=>v+(+x.usd||0),0),ratio=bid+ask?(bid-ask)/(bid+ask):0;
   bookSide=ratio>.18?'BUY':ratio<-.18?'SELL':null;
   if(bookSide&&bookSide===side){score+=1;reasons.push('لقطة دفتر الأوامر تميل إلى '+(bookSide==='BUY'?'الشراء':'البيع')+'؛ هذا عمق أوامر معلقة وليس صفقات منفذة.')}
   else if(bookSide&&side&&bookSide!==side)reasons.push('عمق دفتر الأوامر يميل عكس الاتجاه؛ إشارة تحذير وليست تأكيداً منفذاً.')
  }else reasons.push('عمق دفتر الأوامر غير متاح أو غير حديث.')
  const conflict=(flowSide&&side&&flowSide!==side)||(bookSide&&side&&bookSide!==side);
  const confirmed=!!(side&&mtfOk&&(liqOk||flowSide===side)&&!conflict&&score>=6);
  if(confirmed){decision=side;try{plan=getRiskPlan(side);reasons.push('خطة مخاطرة هيكلية صالحة: وقف وهدف بعائد/مخاطرة '+fmt(plan.rr,2)+'R أو أكثر.')}catch(e){reasons.push('تم رفض الدخول: '+e.message);decision='NO TRADE';plan=null}}
  else if(side)reasons.push('لم تجتمع شروط الدخول الإلزامية؛ القرار النهائي NO TRADE.');
  const result={sym,tf,decision,side:decision==='NO TRADE'?null:decision,score,maxScore:9,reasons,plan,updatedAt:now(),flowFresh:fresh,mtfOk,liqOk};
  window.__SATI_CONFLUENCE__=result;
  const host=$('satiConfluence');
  if(host){
   const color=decision==='BUY'?'#34d399':decision==='SELL'?'#fb7185':'#fbbf24';
   host.style.borderColor=color;
   host.innerHTML='<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>قرار الساطي الموحد</b><b style="color:'+color+';font-size:17px">'+(decision==='BUY'?'شراء ▲':decision==='SELL'?'بيع ▼':'NO TRADE · انتظار')+'</b></div>'+
    '<div style="margin:6px 0;color:#cbd5e1;font-size:12px">درجة توافق الأدلة: '+score+'/9 · '+(mtfOk?'الفريمات متوافقة':'الفريمات غير متوافقة')+' · '+(fresh?'بيانات تدفق حديثة':'تدفق غير متاح/قديم')+'</div>'+
    (plan?'<div class="sati-grid"><div class="sati-card"><small>الدخول المرجعي</small><b>'+fmt(plan.entry,6)+'</b></div><div class="sati-card"><small>وقف الخسارة</small><b>'+fmt(plan.stop,6)+'</b></div><div class="sati-card"><small>الهدف</small><b>'+fmt(plan.target,6)+'</b></div><div class="sati-card"><small>العائد/المخاطرة</small><b>'+fmt(plan.rr,2)+'R</b></div></div>':'')+
    '<div style="margin-top:7px">'+reasons.map(x=>'<div class="sati-kv"><span>'+esc(x)+'</span></div>').join('')+'</div>'+
    '<div class="sati-muted" style="margin-top:7px">هذه درجة توافق قواعد وليست احتمال ربح أو ضماناً للنتيجة. التداول الفعلي غير مفعل.</div>';
  }
  if(window.__chart)window.__chart.draw();
  return result;
 }
 function renderRisk(){const side=lastAnalysis?.signal==='SELL'?'SELL':'BUY',p=getRiskPlan(side);$('satiRiskMetrics').innerHTML=[['الدخول المرجعي',fmt(p.entry,6)],['وقف الخسارة',fmt(p.stop,6)],['الهدف',fmt(p.target,6)],['حجم الصفقة',fmt(p.qty,6)+' '+lastAnalysisSym.toUpperCase()],['القيمة الاسمية',fmt(p.notional,2)+' USDT'],['المخاطرة الفعلية',fmt(p.actualRisk,2)+' USDT'],['نسبة العائد/المخاطرة',p.rr+'R'],['رصيد الحساب',fmt(p.balance,2)+' USDT']].map(x=>'<div class="sati-card"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('');$('satiRiskStatus').textContent='تم الحساب على إغلاق آخر شمعة. تم تقييد حجم الصفقة برصيد الحساب من دون رافعة.';return p}
  function addJournal(sym,type,detail){journal.unshift({id:now()+Math.random(),time:now(),sym,type,detail:String(detail||'')});journal=journal.slice(0,500);const saved=write(KEYS.journal,journal);renderAccount();return saved;}
  function openPaper(side){
   if(!lastAnalysis||!lastBars)throw new Error('قم بتحديث تحليل الساطي أولاً');
   const sym=lastAnalysisSym||currentSym();
   if(!COINS.includes(sym))throw new Error('الأصل غير مدعوم في الحساب التجريبي');
   if(trades.some(t=>t.sym===sym&&t.status==='OPEN'))throw new Error('لديك صفقة مفتوحة على هذا الأصل؛ أغلقها قبل فتح أخرى');
   const p=getRiskPlan(side),flow=window.__SATI_ORDERFLOW__,conf=window.__SATI_CONFLUENCE__,t={id:now()+Math.random(),sym,side,entry:p.entry,qty:p.qty,stop:p.stop,target:p.target,riskMoney:p.actualRisk,openedAt:now(),entryBar:lastAnalysis.bar,tf:lastAnalysisTf||currentTf(),status:'OPEN',entryFee:p.notional*.001,learningSnapshot:{signal:lastAnalysis.signal,bull:lastAnalysis.bull,bear:lastAnalysis.bear,rsi:lastAnalysis.rsi,atr:lastAnalysis.atr,mtfOk:!!conf?.mtfOk,liqOk:!!conf?.liqOk,confluenceScore:conf?.score??null,flowFresh:!!conf?.flowFresh,tf:lastAnalysisTf||currentTf(),reasons:(lastAnalysis.reasons||[]).slice(0,8),entryPrice:lastAnalysis.last,entryTime:now(),ema20:lastAnalysis.e20,ema50:lastAnalysis.e50,macdHist:lastAnalysis.hist,volRatio:lastAnalysis.volRatio,entryCandle:lastAnalysis.barObj?{o:lastAnalysis.barObj.o,h:lastAnalysis.barObj.h,l:lastAnalysis.barObj.l,c:lastAnalysis.barObj.c,t:lastAnalysis.barObj.t}:null,structure:{sweepHigh:!!lastAnalysis.structure?.sweepHigh,sweepLow:!!lastAnalysis.structure?.sweepLow,sweptHigh:!!lastAnalysis.structure?.sweptHigh,sweptLow:!!lastAnalysis.structure?.sweptLow,bosUp:!!lastAnalysis.structure?.bosUp,bosDown:!!lastAnalysis.structure?.bosDown,fvgUp:!!lastAnalysis.structure?.fvgUp,fvgDown:!!lastAnalysis.structure?.fvgDown}}};
   const expertGuard=window.__SATI_TRADE_EXPERT__?.guard?.(sym,side,lastAnalysisTf||currentTf(),t.learningSnapshot);if(expertGuard?.blocked)throw new Error(expertGuard.message);
   trades.unshift(t);
   if(!write(KEYS.trades,trades)){trades.shift();throw new Error('تعذر حفظ الصفقة في ذاكرة المتصفح؛ لم يتم فتحها. أفرغ مساحة التخزين ثم أعد المحاولة.');}syncChartLevels();
   const journalSaved=addJournal(sym,'فتح صفقة تجريبية',side+' @ '+fmt(p.entry,6)+' · الكمية '+fmt(p.qty,6));window.dispatchEvent(new CustomEvent('sati:trade-opened',{detail:{trade:t}}));
   if(journalSaved)toast('تم فتح صفقة تجريبية');else setTop('الصفقة مفتوحة ومحفوظة، لكن تعذر حفظ سجل العملية.',false);
  }
  function closePaper(id,price,reason,learningContext){
   const t=trades.find(x=>x.id===id&&x.status==='OPEN');if(!t)return;
   const exit=+price;if(!(exit>0))throw new Error('سعر الإغلاق غير صالح');
   const before=Object.assign({},t),balanceBefore=account.balance;
   const gross=(t.side==='BUY'?exit-t.entry:t.entry-exit)*t.qty,exitFee=exit*t.qty*.001,net=gross-(t.entryFee||0)-exitFee;
   t.status='CLOSED';t.exit=exit;t.closedAt=now();t.reason=reason||'إغلاق يدوي';t.pnl=net;const observed=Array.isArray(learningContext?.bars)?learningContext.bars:[],riskDistance=Math.abs(t.entry-t.stop),favorable=observed.map(b=>t.side==='BUY'?b.h-t.entry:t.entry-b.l),adverse=observed.map(b=>t.side==='BUY'?t.entry-b.l:b.h-t.entry);t.learningOutcome={exitSource:learningContext?.source||'manual_or_quote',observedBars:observed.length,elapsedMs:Math.max(0,t.closedAt-(+t.openedAt||t.closedAt)),mfeR:riskDistance>0&&observed.length?Math.max(0,...favorable)/riskDistance:null,maeR:riskDistance>0&&observed.length?Math.max(0,...adverse)/riskDistance:null,exitPrice:exit,exitReason:t.reason};
   account.balance=(+account.balance||10000)+net;
   const tradesSaved=write(KEYS.trades,trades),balanceSaved=tradesSaved&&write(KEYS.account,account);
   if(!tradesSaved||!balanceSaved){
    account.balance=balanceBefore;
    Object.keys(t).forEach(k=>{if(!(k in before))delete t[k];});
    Object.assign(t,before);
    write(KEYS.trades,trades);write(KEYS.account,account);
    throw new Error('تعذر حفظ إغلاق الصفقة ورصيد الحساب؛ أُعيدت الصفقة إلى حالة مفتوحة.');
   }
   const journalSaved=addJournal(t.sym,'إغلاق صفقة تجريبية',t.side+' · '+t.reason+' · صافي '+fmt(net,2)+' USDT');
   if(!journalSaved)setTop('تم إغلاق الصفقة وحفظ الرصيد، لكن تعذر حفظ سجل العملية.',false);
   renderAccount();window.dispatchEvent(new CustomEvent('sati:trade-closed',{detail:{trade:Object.assign({},t)}}));
  }
 async function checkPaperExits(sym,bars,tf){
  const active=trades.filter(t=>t.status==='OPEN'&&t.sym===sym);if(!active.length)return;
  for(const t of active){const later=bars.filter(b=>b.t>Math.floor(t.entryBar));for(let j=0;j<later.length;j++){const b=later[j];let exit=null,why='';if(t.side==='BUY'){const hitS=b.l<=t.stop,hitT=b.h>=t.target;if(hitS){exit=t.stop;why=hitT?'وقف وهدف في نفس الشمعة — احتساب الوقف أولاً':'وقف الخسارة'}else if(hitT){exit=t.target;why='تحقق الهدف'}}else{const hitS=b.h>=t.stop,hitT=b.l<=t.target;if(hitS){exit=t.stop;why=hitT?'وقف وهدف في نفس الشمعة — احتساب الوقف أولاً':'وقف الخسارة'}else if(hitT){exit=t.target;why='تحقق الهدف'}}if(exit){closePaper(t.id,exit,why,{source:'ohlc',bars:later.slice(0,j+1)});break}}}
 }

 function syncChartLevels(){
  window.__SATI_LEVELS__=()=>trades.filter(t=>t.status==='OPEN').flatMap(t=>[
   {id:t.id,sym:t.sym,kind:'entry',price:t.entry,label:'ENTRY'},
   {id:t.id,sym:t.sym,kind:'stop',price:t.stop,label:'SL'},
   {id:t.id,sym:t.sym,kind:'target',price:t.target,label:'TP'}
  ]);
  window.__SATI_MOVE_LEVEL__=(id,kind,price)=>{
   const t=trades.find(x=>x.id===id&&x.status==='OPEN');if(!t||!Number.isFinite(price)||price<=0)return;
   if(kind==='stop'){if((t.side==='BUY'&&price>=t.entry)||(t.side==='SELL'&&price<=t.entry))return;t.stop=price}
   else if(kind==='target'){if((t.side==='BUY'&&price<=t.entry)||(t.side==='SELL'&&price>=t.entry))return;t.target=price}else return;
   write(KEYS.trades,trades);const status=$('satiAutoTradeStatus');
   if(status)status.textContent='تم تعديل '+(kind==='stop'?'وقف الخسارة':'الهدف')+' للصفقة '+t.sym.toUpperCase()+' إلى '+fmt(price,6);
   if(window.__chart)window.__chart.draw();
  };
  if(window.__chart)window.__chart.draw();
 }
 async function autoPaperCycle(){
  if(autoTradeBusy)return;autoTradeBusy=true;
  try{
   const a=await refreshAI(),sym=lastAnalysisSym;
   if(!a||a.signal==='NEUTRAL'){$('satiAutoTradeStatus').textContent='إشارة الفريم الحالي غير مؤكدة؛ لن يفتح الساطي صفقة.';return}
   await runMTF();
   const mtf=lastMTFConsensus;
   if(!mtf||!mtf.complete||mtf.signal==='NEUTRAL'||mtf.signal!==a.signal){$('satiAutoTradeStatus').textContent='تم منع الدخول: اتجاه 1h و4h واليومي لا يؤكد إشارة الفريم الحالي. ينتظر توافقاً كاملاً.';return}
   await refreshChartOrderFlow();const unified=buildSatiConfluence(a);
   if(unified.decision!==a.signal){$('satiAutoTradeStatus').textContent='قرار الساطي الموحد: NO TRADE. '+unified.reasons.filter(x=>/لا يوجد|لا تتوفر|لا تتوفر|لا يؤكد|تعارض|رفض|لم تجتمع/.test(x)).join(' ');return}
   if(autoLastBar[sym]===a.bar){$('satiAutoTradeStatus').textContent='تمت معالجة إشارة هذه الشمعة سابقاً؛ ينتظر شمعة مغلقة جديدة.';return}
   autoLastBar[sym]=a.bar;
   if(trades.some(t=>t.sym===sym&&t.status==='OPEN')){$('satiAutoTradeStatus').textContent='توجد صفقة مفتوحة على '+sym.toUpperCase()+'؛ تتم إدارتها دون تكرار الدخول.';return}
   openPaper(a.signal);$('satiAutoTradeStatus').textContent='توافق 1h و4h واليومي. فتح الساطي صفقة '+a.signal+' تجريبية على '+sym.toUpperCase()+'.';
  }finally{autoTradeBusy=false}
 }
 async function readPaperQuote(sym){
   const l=live();
   if(!l||typeof l.fetchPrice!=='function')throw new Error('مصدر السعر غير جاهز');
   const assertFreshGoldQuote=()=>{
    if(sym!=='xau')return;
    const helper=window.SatiPaperAccounting;
    const stamp=Number(l.lastGoldQuoteTimestamp);
    const fresh=Number.isFinite(stamp)&&stamp>0&&helper&&typeof helper.isFreshTimestamp==='function'&&helper.isFreshTimestamp(stamp*1000,now(),30000);
    if(!fresh)throw new Error('توقيت سعر الذهب غير موثوق أو أقدم من 30 ثانية؛ تم منع الإغلاق الآلي حتى يصل تحديث حديث.');
   };
   const tickAge=now()-(Number(l.lastTick)||0);
   if(l.sym===sym&&Number.isFinite(+l.price)&&+l.price>0&&tickAge>=0&&tickAge<=8000){
    assertFreshGoldQuote();
    return +l.price;
   }
   let price=Number(await l.fetchPrice(sym));
   if(sym!=='xau'&&l.offset&&Number.isFinite(Number(l.offset[sym])))price+=Number(l.offset[sym]);
   if(!Number.isFinite(price)||price<=0)throw new Error('سعر السوق الحي غير صالح');
   assertFreshGoldQuote();
   return price;
  }
  function checkPaperQuoteExits(sym,price){
   const helper=window.SatiPaperAccounting;
   for(const t of trades.filter(x=>x.status==='OPEN'&&x.sym===sym)){
    const trigger=helper&&typeof helper.quoteExit==='function'?helper.quoteExit(t,price):null;
    if(trigger)closePaper(t.id,trigger.price,trigger.reason,{source:'live-quote'});
   }
  }
  async function monitorPaperQuotes(){
   if(quoteMonitorBusy)return;
   quoteMonitorBusy=true;
   try{
    const symbols=[...new Set(trades.filter(t=>t.status==='OPEN').map(t=>t.sym))];
    for(let i=0;i<symbols.length;i+=3){
     const batch=symbols.slice(i,i+3);
     const settled=await Promise.allSettled(batch.map(sym=>readPaperQuote(sym)));
     settled.forEach((result,index)=>{if(result.status==='fulfilled')checkPaperQuoteExits(batch[index],result.value);});
    }
   }finally{quoteMonitorBusy=false}
  }
  async function monitorPaperTrades(){
  const open=trades.filter(t=>t.status==='OPEN');if(!open.length)return;
  const groups=[...new Map(open.map(t=>[t.sym+'|'+t.tf,{sym:t.sym,tf:t.tf}])).values()];
  for(const g of groups){
   try{const bars=await getBars(g.sym,g.tf,true);await checkPaperExits(g.sym,bars,g.tf)}catch(e){const s=$('satiAutoTradeStatus');if(s)s.textContent='مراقبة '+g.sym.toUpperCase()+': '+e.message}
  }
  renderAccount();
 }

 function renderAccount(){
  const bal=+account.balance||0,open=trades.filter(t=>t.status==='OPEN'),closed=trades.filter(t=>t.status==='CLOSED'),pnlStats=summarizePaperPnl(closed),wins=pnlStats.wins,losses=pnlStats.losses,breakeven=pnlStats.breakeven,decided=pnlStats.decided,pl=pnlStats.net,grossWin=pnlStats.grossWin,grossLoss=pnlStats.grossLoss,validR=closed.filter(t=>Number.isFinite(+t.riskMoney)&&+t.riskMoney>0),avgR=validR.length?validR.reduce((s,t)=>s+(+t.pnl/+t.riskMoney),0)/validR.length:NaN,chronological=closed.slice().sort((a,b)=>(+a.closedAt||0)-(+b.closedAt||0));let losingStreak=0,maxLosingStreak=0;for(const t of chronological){if(classifyPaperPnl(t.pnl)==='LOSS'){losingStreak++;maxLosingStreak=Math.max(maxLosingStreak,losingStreak)}else losingStreak=0;}
  const profitFactor=pnlStats.profitFactor==null?'—':(Number.isFinite(pnlStats.profitFactor)?fmt(pnlStats.profitFactor,2):'∞');
  $('satiAccountMetrics').innerHTML=[['الرصيد التجريبي',fmt(bal,2)+' USDT'],['الصفقات المفتوحة',String(open.length)],['الصفقات المغلقة',String(closed.length)],['الرابحة',String(wins)],['الخاسرة',String(losses)],['التعادل',String(breakeven)],['الصفقات المحسومة',String(decided)],['نسبة الفوز (دون التعادل)',decided?fmt(wins/decided*100,1)+'%':'—'],['صافي الربح المحقق',fmt(pl,2)+' USDT'],['متوسط نتيجة الصفقة',closed.length?fmt(pl/closed.length,2)+' USDT':'—'],['Profit Factor',profitFactor],['متوسط العائد R',Number.isFinite(avgR)?fmt(avgR,2)+'R':'—'],['أطول سلسلة خسائر',String(maxLosingStreak)],['الربح غير المحقق','يُحدّث عند فحص الأصل']].map(x=>'<div class="sati-card"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('');
  $('satiOpenTrades').innerHTML=open.length?open.map(t=>'<tr><td>'+t.sym.toUpperCase()+'</td><td class="'+(t.side==='BUY'?'sati-up':'sati-down')+'">'+t.side+'</td><td>'+fmt(t.entry,6)+'</td><td>'+fmt(t.qty,6)+'</td><td>'+fmt(t.stop,6)+'</td><td>'+fmt(t.target,6)+'</td><td>يُحدّث عند فحص الشموع</td><td><button class="sati-btn danger" data-close-trade="'+t.id+'">إغلاق</button></td></tr>').join(''):'<tr><td colspan="8">لا توجد صفقات مفتوحة.</td></tr>';
  $('satiJournalBody').innerHTML=journal.length?journal.slice(0,100).map(j=>'<tr><td>'+esc(new Date(j.time).toLocaleString())+'</td><td>'+esc(j.sym.toUpperCase())+'</td><td>'+esc(j.type)+'</td><td>'+esc(j.detail)+'</td></tr>').join(''):'<tr><td colspan="4">لا توجد سجلات بعد.</td></tr>';
  syncChartLevels();
 }
 function backtest(bars,feesPct){
  const cl=bars.map(x=>x.c),e20=emaSeries(cl,20),e50=emaSeries(cl,50),fee=Math.max(0,feesPct)/100;let equity=10000,peak=equity,maxDD=0,position=null,out=[];
  for(let i=60;i<bars.length-1;i++){
   const b=bars[i];
   if(position){let exit=null,reason='';if(position.side==='BUY'){const s=b.l<=position.stop,t=b.h>=position.target;if(s){exit=position.stop;reason='SL'}else if(t){exit=position.target;reason='TP'}}else{const s=b.h>=position.stop,t=b.l<=position.target;if(s){exit=position.stop;reason='SL'}else if(t){exit=position.target;reason='TP'}}if(exit!==null){const gross=(position.side==='BUY'?exit-position.entry:position.entry-exit)*position.qty,net=gross-position.entry*position.qty*fee-exit*position.qty*fee;equity+=net;out.push({...position,exit,exitTime:b.t,pnl:net,reason});position=null;}}
   if(!position){const prev=i-1,r=rsiAt(cl,i),atr=atrAt(bars,i),bull=e20[prev]<=e50[prev]&&e20[i]>e50[i]&&r>50,bear=e20[prev]>=e50[prev]&&e20[i]<e50[i]&&r<50;if((bull||bear)&&Number.isFinite(atr)&&atr>0){const side=bull?'BUY':'SELL',entry=bars[i+1].o,dist=atr*1.5,risk=equity*.01,qty=Math.min(risk/dist,equity/entry);position={side,entry,entryTime:bars[i+1].t,qty,stop:side==='BUY'?entry-dist:entry+dist,target:side==='BUY'?entry+dist*2:entry-dist*2}}}
   peak=Math.max(peak,equity);maxDD=Math.max(maxDD,(peak-equity)/peak*100);
  }
  if(position){const b=bars[bars.length-1],exit=b.c,gross=(position.side==='BUY'?exit-position.entry:position.entry-exit)*position.qty,net=gross-position.entry*position.qty*fee-exit*position.qty*fee;equity+=net;out.push({...position,exit,exitTime:b.t,pnl:net,reason:'نهاية البيانات'});}
  const pnlStats=summarizePaperPnl(out);return {out,equity,net:equity-10000,winRate:pnlStats.winRate,decided:pnlStats.decided,maxDD,profitFactor:pnlStats.profitFactor,wins:pnlStats.wins,losses:pnlStats.losses,breakeven:pnlStats.breakeven};
 }

 async function runBacktest(){
  const status=$('satiBTStatus'),button=$('satiRunBacktest'),metrics=$('satiBTMetrics'),body=$('satiBTBody');
  if(!status||!button||!metrics||!body)throw new Error('واجهة الاختبار التاريخي غير مكتملة.');
  const sym=currentSym(),tf=$('satiBTTimeframe')?.value||currentTf(),feeInput=$('satiBTFees');
  const fees=feeInput?Number(feeInput.value):0.1;
  if(!COINS.includes(sym))throw new Error('اختر أصلاً مدعوماً للاختبار التاريخي.');
  if(!SEC[tf])throw new Error('الفريم المحدد غير مدعوم للاختبار التاريخي.');
  if(!Number.isFinite(fees)||fees<0||fees>1)throw new Error('الرسوم يجب أن تكون بين 0 و1 بالمئة لكل جهة.');
  button.disabled=true;
  status.textContent='جارٍ تحميل شموع '+(NAMES[sym]||sym)+' على فريم '+tf+'…';
  metrics.innerHTML='';
  body.innerHTML='<tr><td colspan="6">جارٍ الاختبار…</td></tr>';
  try{
   const bars=await getBars(sym,tf,true);
   if(!Array.isArray(bars)||bars.length<80)throw new Error('الاختبار يحتاج 80 شمعة صحيحة على الأقل؛ المتاح '+(Array.isArray(bars)?bars.length:0)+'.');
   const result=backtest(bars,fees),actualTf=bars.analysisTimeframe||tf;
   $('satiBTMetrics').innerHTML=[
    ['عدد الصفقات',result.out.length],['الرابحة',result.wins],['الخاسرة',result.losses],['التعادل',result.breakeven],
    ['نسبة الفوز (دون التعادل)',result.decided?fmt(result.winRate,1)+'%':'—'],
    ['صافي النتيجة',fmt(result.net,2)+' USDT'],
    ['Profit Factor',result.profitFactor==null?'—':(Number.isFinite(result.profitFactor)?fmt(result.profitFactor,2):'∞')],
    ['أقصى تراجع',fmt(result.maxDD,2)+'%'],['نهاية الرصيد الافتراضي',fmt(result.equity,2)+' USDT']
   ].map(x=>'<div class="sati-card"><small>'+x[0]+'</small><b>'+x[1]+'</b></div>').join('');
   $('satiBTBody').innerHTML=result.out.length?result.out.slice(-50).reverse().map(t=>'<tr><td>'+fmtTime(t.entryTime)+'</td><td>'+fmtTime(t.exitTime)+'</td><td class="'+(t.side==='BUY'?'sati-up':'sati-down')+'">'+(t.side==='BUY'?'شراء':'بيع')+'</td><td>'+fmt(t.entry,6)+'</td><td>'+fmt(t.exit,6)+'</td><td class="'+(t.pnl>0?'sati-up':t.pnl<0?'sati-down':'')+'">'+(t.pnl>0?'+':'')+fmt(t.pnl,2)+'</td></tr>').join(''):'<tr><td colspan="6">لم تظهر صفقات وفق شروط الاستراتيجية ضمن البيانات المحمّلة.</td></tr>';
   status.textContent='اكتمل الاختبار · '+(NAMES[sym]||sym)+' · '+actualTf+' · '+bars.length+' شمعة · '+result.out.length+' صفقة · صافي '+fmt(result.net,2)+' USDT · نسبة الفوز '+(result.decided?fmt(result.winRate,1)+'%':'لا توجد صفقات محسومة')+'.';
   return result;
  }catch(error){
   status.textContent='تعذر الاختبار التاريخي: '+(error&&error.message?error.message:'خطأ غير معروف');
   throw error;
  }finally{button.disabled=false;}
 }

 async function scanMarkets(){if(scanning)return;scanning=true;$('satiScannerStatus').textContent='جارٍ فحص الذهب على الساعة والعملات الرقمية على 15 دقيقة…';const rows=[];try{for(const sym of COINS){const tf=sym==='xau'?'1h':'15m';try{const bars=await getBars(sym,tf,true),a=analyze(bars,tf);rows.push({sym,a,tf});if(a.signal!=='NEUTRAL'){const key=sym+'|'+a.signal+'|'+a.bar,lastSent=read(KEYS.alerts,{});if(lastSent[sym]!==key){lastSent[sym]=key;write(KEYS.alerts,lastSent);sendAlert(sym,a,tf)}}}catch(e){rows.push({sym,error:e.message,tf})}}
  $('satiScannerBody').innerHTML=rows.map(x=>x.a?'<tr><td>'+NAMES[x.sym]+'<small> · '+x.tf+'</small></td><td>'+fmt(x.a.last,6)+'</td><td class="'+(x.a.signal==='BUY'?'sati-up':x.a.signal==='SELL'?'sati-down':'sati-warn')+'">'+x.a.signal+'</td><td>'+x.a.bull+'/5 ↑ · '+x.a.bear+'/5 ↓</td><td>'+fmt(x.a.rsi,1)+'</td><td>'+fmtTime(x.a.bar)+'</td></tr>':'<tr><td>'+NAMES[x.sym]+'</td><td colspan="5" class="sati-warn">'+esc(x.error)+'</td></tr>').join('');$('satiScannerStatus').textContent='اكتمل مسح الذهب (1h) والعملات الرقمية (15m) '+new Date().toLocaleTimeString()+' · التنبيه عند تغير إشارة آخر شمعة مغلقة فقط.';
 }finally{scanning=false}}
 function sendAlert(sym,a,tf){const title='الساطي: '+NAMES[sym]+' '+a.signal,msg='توافق '+a.bull+'/5 صعود و'+a.bear+'/5 هبوط · السعر '+fmt(a.last,6);if('Notification'in window&&Notification.permission==='granted'){try{new Notification(title,{body:msg})}catch(e){}}else{$('satiScannerStatus').textContent+=' · '+title+' ('+fmt(a.last,6)+')'}window.dispatchEvent(new CustomEvent('sati:signal',{detail:{signal:{id:'signal:'+sym+':'+a.signal+':'+a.bar,sym,side:a.signal,entry:a.last,tf:tf||a.tf||'—',bull:a.bull,bear:a.bear,rsi:Number.isFinite(a.rsi)?a.rsi.toFixed(1):'—',signalTime:new Date().toISOString()}}}));}

 const EXTERNAL_INTEL = {
  capturedAt:"2026-12-06T03:04:58.472746Z",
  etf:{referenceDate:"2026-12-04",totalUsdM:-589.5,cefi:13,cefiDate:"2026-12-04",
   daily:{BTC:-535.7,ETH:-70,SOL:0,BNB:-0.2},
   weekly:{BTC:-1799,ETH:-364.8,SOL:-5.5,BNB:-0.2}},
  social:{from:"2026-11-29",to:"2026-12-06",cutoff:"2026-12-06T03:04:58.472746Z",
   assets:{
    BTC:{posts:10825,authors:1639,likes:658849,reposts:51876,views:73004675,viewsMissing:58,viewsEligible:9218},
    ETH:{posts:2409,authors:665,likes:142741,reposts:11996,views:15128414,viewsMissing:15,viewsEligible:2019},
    SOL:{posts:1276,authors:423,likes:61397,reposts:10550,views:5663396,viewsMissing:3,viewsEligible:1005},
    BNB:{posts:319,authors:129,likes:14857,reposts:1646,views:1557920,viewsMissing:2,viewsEligible:264}
   },
   totalPostsAcrossSelectedIdentities:13186,
   totalAuthorsAcrossSelectedIdentities:1781
  }
 };
 function renderExternalIntel(){
  const host=$('satiExternalIntel');if(!host)return;
  const e=EXTERNAL_INTEL.etf,s=EXTERNAL_INTEL.social;
  const money=n=>(n>0?'+':'')+fmt(n,1)+'M$';
  const rows=['BTC','ETH','SOL','BNB'].map(k=>'<tr><td>'+k+'</td><td class="'+(e.daily[k]>0?'sati-up':e.daily[k]<0?'sati-down':'')+'">'+money(e.daily[k])+'</td><td class="'+(e.weekly[k]>0?'sati-up':e.weekly[k]<0?'sati-down':'')+'">'+money(e.weekly[k])+'</td></tr>').join('');
  const socialRows=['BTC','ETH','SOL','BNB'].map(k=>{const x=s.assets[k];return '<tr><td>'+k+'</td><td>'+fmt(x.posts,0)+'</td><td>'+fmt(x.authors,0)+'</td><td>'+fmt(x.likes,0)+'</td><td>'+fmt(x.reposts,0)+'</td><td>'+fmt(x.views,0)+(x.viewsMissing?'*':'')+'</td></tr>'}).join('');
  host.innerHTML=
   '<div class="sati-grid">'+
    '<div class="sati-card"><small>صافي تدفقات ETF · '+e.referenceDate+'</small><b class="sati-down">'+money(e.totalUsdM)+'</b><p>آخر يوم منشور، وليس تدفق اليوم الحالي</p></div>'+
    '<div class="sati-card"><small>مؤشر CEFI · '+e.cefiDate+'</small><b class="sati-down">'+e.cefi+'/100</b><p>منطقة خوف شديد حسب مقياس المؤشر</p></div>'+
    '<div class="sati-card"><small>منشورات الأصول الأربعة · 7 أيام</small><b>'+fmt(s.totalPostsAcrossSelectedIdentities,0)+'</b><p>إسنادات منشورات للأصول المختارة؛ قد يتكرر المنشور بين الأصول</p></div>'+
    '<div class="sati-card"><small>مؤلفون مميزون داخل صفوف الأصول</small><b>'+fmt(s.totalAuthorsAcrossSelectedIdentities,0)+'</b><p>قد يتكرر المؤلف بين أكثر من أصل</p></div>'+
   '</div>'+
   '<div class="sati-section">تدفقات ETF حسب الأصل (مليون دولار)</div>'+
   '<div class="sati-table-wrap"><table class="sati-table"><thead><tr><th>الأصل</th><th>اليومي · '+e.referenceDate+'</th><th>الأسبوعي · 30/11–06/12</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
   '<div class="sati-section">نشاط CryptoSocials المحفوظ · '+s.from+' إلى '+s.to+'</div>'+
   '<div class="sati-table-wrap"><table class="sati-table"><thead><tr><th>الأصل</th><th>منشورات</th><th>مؤلفون</th><th>إعجابات مرصودة*</th><th>إعادات نشر*</th><th>مشاهدات*</th></tr></thead><tbody>'+socialRows+'</tbody></table></div>'+
   '<div class="sati-status">* الإعجابات وإعادات النشر والمشاهدات هي أحدث عدادات مرصودة للمنشورات ضمن الفترة، وليست بالضرورة تفاعلات حدثت خلال الأيام السبعة. المشاهدات المفقودة: BTC 58/9,218 · ETH 15/2,019 · SOL 3/1,005 · BNB 2/264. لا ينتج CryptoSocials توصية شراء/بيع أو درجة معنويات جاهزة من هذه الأرقام.</div>'+
   '<div class="sati-row" style="margin-top:10px"><a href="https://cryptoetf.today" target="_blank" rel="noopener noreferrer">مصدر بيانات ETF: cryptoetf.today</a><span>·</span><a href="https://cryptosocials.net/research/receipts/ee0d5da6-67fd-4442-88c0-82abee8fb94d" target="_blank" rel="noopener noreferrer">إيصال بحث CryptoSocials</a></div>'+
   '<div class="sati-muted" style="margin-top:8px">وقت لقطة CryptoSocials: '+new Date(s.cutoff).toLocaleString()+' UTC · وقت تحديث بيانات ETF: 06/12/2026 03:02 UTC.</div>';
 }

 async function runRadar(){const map={btc:'BTCUSDT',eth:'ETHUSDT',bnb:'BNBUSDT',sol:'SOLUSDT',xrp:'XRPUSDT',ada:'ADAUSDT',doge:'DOGEUSDT',link:'LINKUSDT',avax:'AVAXUSDT',ltc:'LTCUSDT',dot:'DOTUSDT',trx:'TRXUSDT',sui:'SUIUSDT',near:'NEARUSDT'};$('satiRadarStatus').textContent='جارٍ تحميل الذهب والعملات الرقمية…';const out=[];try{const bars=await getBars('xau','1h',true),a=analyze(bars,'1h'),prev=bars[Math.max(0,bars.length-25)],change=prev.c?((a.last/prev.c)-1)*100:NaN;out.push({sym:'xau',price:a.last,change,signal:a.signal,tf:'1h',source:live()?.srcName?.xau||'XAUUSD OHLC'})}catch(e){out.push({sym:'xau',error:e.message})}for(const sym of COINS.filter(x=>x!=='xau')){try{const r=await fetch('https://data-api.binance.vision/api/v3/ticker/24hr?symbol='+map[sym],{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);const x=await r.json();out.push({sym,price:+x.lastPrice,change:+x.priceChangePercent,quote:+x.quoteVolume,source:'Binance Spot'})}catch(e){out.push({sym,error:e.message})}}$('satiRadarMetrics').innerHTML=out.map(x=>'<div class="sati-card"><small>'+NAMES[x.sym]+' · '+(x.sym==='xau'?'تغير 24 شمعة ساعة · '+(x.tf||'1h'):'تغير 24 ساعة')+'</small><b class="'+(x.change>=0?'sati-up':'sati-down')+'">'+(Number.isFinite(x.change)?(x.change>0?'+':'')+fmt(x.change,2)+'%':'غير متاح')+'</b><p>السعر '+fmt(x.price,6)+(x.quote?' · حجم USDT '+fmt(x.quote,0):'')+(x.signal?' · إشارة '+x.signal:'')+'</p></div>').join('');$('satiRadarStatus').textContent='تحديث '+new Date().toLocaleTimeString()+' · الذهب من OHLC التاريخي، والعملات الرقمية من Binance Spot ticker.';
  $('satiProviderStatus').innerHTML=[['شموع OHLCV','متصل عبر محرك المنصة متعدد المصادر',true],['دفتر الأوامر','يُطلب مباشرة عند الفحص من Binance',true],['تغير السوق 24h','Binance Spot ticker',true],['CryptoETF Flows','لقطة موثقة متزامنة داخل هذه النسخة · ليست تحديثاً تلقائياً',true],['CryptoSocials','أرشيف X محفوظ · لقطة 7 أيام للأصول الأربعة',true],['CryptoAudit / Whale Feed','غير موصول — لا يتم اختلاق بيانات الحيتان',false],['الأخبار','غير موصول — يحتاج مزود أخبار ووسيط خادمي',false]].map(x=>'<div class="sati-kv"><span>'+x[0]+'</span><b class="'+(x[2]?'sati-up':'sati-warn')+'">'+x[1]+'</b></div>').join('');}
 function openPanel(){ $('satiOverlay').classList.add('open');$('satiOverlay').setAttribute('aria-hidden','false');refreshAll().catch(e=>{setTop('تعذر التحديث',false);$('satiMainSignal').textContent=e.message})}
 function closePanel(){$('satiOverlay').classList.remove('open');$('satiOverlay').setAttribute('aria-hidden','true')}
 function showTab(name){document.querySelectorAll('#satiTabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===name));document.querySelectorAll('.sati-pane').forEach(p=>p.classList.toggle('active',p.dataset.pane===name));if(name==='journal')renderAccount();if(name==='radar')renderExternalIntel()}
 async function refreshAll(){const a=await refreshAI();$('satiBalanceInput').value=account.balance||10000;try{await runMTF()}catch(e){lastMTFConsensus=null;$('satiMTFSummary').textContent='تعذر إكمال توافق الفريمات: '+e.message}try{await refreshChartOrderFlow()}catch(e){}buildSatiConfluence(a);try{renderRisk()}catch(e){}renderAccount();return a}
 function startAutoPaper(){if(autoTradeTimer)clearInterval(autoTradeTimer);$('satiAutoTradeStatus').textContent='التداول الآلي التجريبي يعمل تلقائياً على الأصل المحدد: يفحص كل 60 ثانية، ولا يكرر صفقة مفتوحة أو يدخل قبل اكتمال شروط التأكيد.';autoPaperCycle().catch(x=>$('satiAutoTradeStatus').textContent='تعذر التنفيذ الآلي: '+x.message);autoTradeTimer=setInterval(()=>autoPaperCycle().catch(x=>$('satiAutoTradeStatus').textContent='تعذر التنفيذ الآلي: '+x.message),60000)}
 function stopAutoPaper(){if(autoTradeTimer)clearInterval(autoTradeTimer);autoTradeTimer=null;$('satiAutoTradeStatus').textContent='تم إيقاف فتح الصفقات الآلية. تستمر مراقبة الصفقات المفتوحة وإدارة وقفها وأهدافها.'}
 function bind(){
  document.querySelectorAll('#satiOpen').forEach(btn=>{if(btn.__satiOpenBound)return;btn.__satiOpenBound=true;btn.addEventListener('click',openPanel)});const closeButton=$('satiClose');if(closeButton&&!closeButton.__satiCloseBound){closeButton.__satiCloseBound=true;closeButton.addEventListener('click',closePanel);}$('satiRefresh').addEventListener('click',()=>refreshAll().catch(e=>{setTop(e.message,false)}));$('satiOverlay').addEventListener('click',e=>{if(e.target===$('satiOverlay'))closePanel()});
  $('satiTabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b)showTab(b.dataset.tab)});document.querySelectorAll('[data-jump]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.jump)));
  $('satiRunMTF').addEventListener('click',()=>runMTF().catch(e=>$('satiMTFStatus').textContent=e.message));$('satiRunLiq').addEventListener('click',()=>runLiquidity().catch(e=>$('satiLiqStatus').textContent=e.message));$('satiCalcRisk').addEventListener('click',()=>{try{renderRisk()}catch(e){$('satiRiskStatus').textContent=e.message}});
  $('satiPaperBuy').addEventListener('click',()=>{try{openPaper('BUY')}catch(e){$('satiRiskStatus').textContent=e.message}});$('satiPaperSell').addEventListener('click',()=>{try{openPaper('SELL')}catch(e){$('satiRiskStatus').textContent=e.message}});$('satiOpenPaper').addEventListener('click',()=>{try{const decision=window.__SATI_CONFLUENCE__?.decision;if(decision!=='BUY'&&decision!=='SELL')throw new Error('قرار الساطي الموحد NO TRADE؛ شروط الدخول غير مكتملة');showTab('manager');renderRisk();openPaper(decision)}catch(e){toast(e.message)}});
  $('satiLogSignal').addEventListener('click',()=>{if(lastAnalysis)addJournal(lastAnalysisSym,'إشارة الساطي',lastAnalysis.signal+' · '+lastAnalysisTf+' · '+lastAnalysis.bull+'/5 صعود · '+lastAnalysis.bear+'/5 هبوط')});$('satiRunBacktest').addEventListener('click',()=>runBacktest().catch(e=>$('satiBTStatus').textContent=e.message));$('satiScanNow').addEventListener('click',()=>scanMarkets().catch(e=>$('satiScannerStatus').textContent=e.message));
  $('satiAutoPaper').addEventListener('change',e=>{write(KEYS.auto,!!e.target.checked);if(e.target.checked){startAutoPaper()}else{stopAutoPaper()}});
  $('satiAutoScan').addEventListener('change',async e=>{if(e.target.checked){if('Notification'in window&&Notification.permission==='default'){try{await Notification.requestPermission()}catch(x){}}await scanMarkets();autoTimer=setInterval(()=>scanMarkets().catch(()=>{}),60000)}else if(autoTimer){clearInterval(autoTimer);autoTimer=null}});
  $('satiEnableNotify').addEventListener('click',async()=>{if(!('Notification'in window)){$('satiScannerStatus').textContent='المتصفح لا يدعم إشعارات النظام.';return}const p=await Notification.requestPermission();$('satiScannerStatus').textContent=p==='granted'?'تم تفعيل إشعارات المتصفح.':'لم يتم منح إذن الإشعارات.'});
  $('satiRunRadar').addEventListener('click',()=>runRadar().catch(e=>$('satiRadarStatus').textContent=e.message));$('satiRefreshJournal').addEventListener('click',renderAccount);
  $('satiResetAccount').addEventListener('click',()=>{if(!confirm('إعادة الحساب التجريبي إلى 10,000 USDT؟ سيبقى سجل التداول محفوظاً.'))return;account={balance:10000,initial:10000};write(KEYS.account,account);renderAccount()});
  $('satiOpenTrades').addEventListener('click',async e=>{const b=e.target.closest('[data-close-trade]');if(!b)return;const t=trades.find(x=>String(x.id)===b.dataset.closeTrade);if(!t)return;try{const bars=await getBars(t.sym,currentTf(),true);closePaper(t.id,bars[bars.length-1].c,'إغلاق يدوي',{source:'manual',bars:bars.filter(b=>b.t>Math.floor(t.entryBar))})}catch(x){toast(x.message)}});
  $('satiBalanceInput').addEventListener('change',()=>{const n=+$('satiBalanceInput').value;if(n>=10){account.balance=n;write(KEYS.account,account);renderAccount()}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closePanel()});
 }
 function boot(){account=read(KEYS.account,{balance:10000,initial:10000});journal=read(KEYS.journal,[]);trades=read(KEYS.trades,[]);$('satiBalanceInput').value=account.balance||10000;bind();$('satiAutoPaper').checked=read(KEYS.auto,true)!==false;renderAccount();renderExternalIntel();syncChartLevels();window.__SATI_REFRESH_CHART_FLOW__=refreshChartOrderFlow;refreshChartOrderFlow().catch(()=>{});if(orderFlowTimer)clearInterval(orderFlowTimer);orderFlowTimer=setInterval(()=>refreshChartOrderFlow().catch(()=>{}),30000);if(monitorTimer)clearInterval(monitorTimer);monitorTimer=setInterval(()=>monitorPaperTrades().catch(()=>{}),15000);if(quoteMonitorTimer)clearInterval(quoteMonitorTimer);quoteMonitorTimer=setInterval(()=>monitorPaperQuotes().catch(()=>{}),5000);if($('satiAutoPaper').checked)startAutoPaper();setTop('جاهز للاتصال',true)}
 const openButton=$('satiOpen');if(openButton&&!openButton.__satiOpenBound){openButton.__satiOpenBound=true;openButton.addEventListener('click',openPanel);}const closeButton=$('satiClose');if(closeButton&&!closeButton.__satiCloseBound){closeButton.__satiCloseBound=true;closeButton.addEventListener('click',closePanel);}
 window.__SATI_TERMINAL__={refreshAll,runMTF,runLiquidity,runBacktest,scanMarkets,runRadar,getBars,currentSym,currentTf,NAMES};
 function safeBoot(){
  try{boot();}
  catch(error){
   const message=String(error?.message||error||'خطأ غير معروف');
   try{setTop('تعذر تهيئة محرك الساطي',false);$('satiMainSignal').textContent='سبب التعطل أثناء التهيئة: '+message;}catch(_){}
   console.error('[SATI boot initialization]',error);
  }
 }
 if(document.readyState==='complete')safeBoot();else document.addEventListener('DOMContentLoaded',safeBoot,{once:true});
/* Cross-origin paper-trade archive: export from each former deployment URL, then merge here. */
(function(){
 'use strict';
 const TRADE_KEY='sati.paper.trades.v1', JOURNAL_KEY='sati.paper.journal.v1';
 const REPORT_KEY='sati.expert.reports.v1', LESSON_KEY='sati.expert.lessons.v1';
 const $=id=>document.getElementById(id);
 const parse=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch(_){return fallback}};
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const stamp=value=>{if(value==null||value==='')return null;const n=Number(value);if(Number.isFinite(n))return new Date(n<1e12?n*1000:n);const d=new Date(value);return Number.isNaN(d.getTime())?null:d};
 const fmtDate=value=>{const d=stamp(value);return d?d.toLocaleString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—'};
 const num=value=>value==null||value===''?null:(Number.isFinite(Number(value))?Number(value):null);
 function tradeIdentity(t){
  const core=[t.sym??t.symbol??'',t.side??t.direction??'',t.openedAt??t.entryTime??t.entryBar??'',t.entry??t.entryPrice??'',t.qty??t.quantity??t.volume??''].join('|');
  return t.id!=null?'id:'+String(t.id)+'|'+core:'core:'+core+'|'+(t.stop??t.sl??'')+'|'+(t.target??t.tp??'');
 }
 function mergeTrades(existing,incoming){
  const map=new Map();
  for(const t of [...(existing||[]),...(incoming||[])]){
   if(!t||typeof t!=='object')continue;
   const key=tradeIdentity(t),old=map.get(key);
   if(!old){map.set(key,t);continue;}
   const oldClosed=String(old.status||'').toUpperCase()==='CLOSED'||old.closedAt!=null||old.exit!=null;
   const newClosed=String(t.status||'').toUpperCase()==='CLOSED'||t.closedAt!=null||t.exit!=null;
   if((newClosed&&!oldClosed)||(newClosed===oldClosed&&Number(t.closedAt||t.updatedAt||0)>Number(old.closedAt||old.updatedAt||0)))map.set(key,{...old,...t});
   else map.set(key,{...t,...old});
  }
  return [...map.values()].sort((a,b)=>(Number(b.openedAt??b.entryTime??b.entryBar??0)-Number(a.openedAt??a.entryTime??a.entryBar??0)));
 }
 function journalIdentity(j){
  return j.id!=null?'id:'+String(j.id):[j.time??j.timestamp??'',j.sym??j.symbol??'',j.type??'',j.detail??j.message??''].join('|');
 }
 function mergeJournal(existing,incoming){
  const map=new Map();
  for(const j of [...(existing||[]),...(incoming||[])])if(j&&typeof j==='object')map.set(journalIdentity(j),j);
  return [...map.values()].sort((a,b)=>(Number(b.time??b.timestamp??0)-Number(a.time??a.timestamp??0)));
 }
 function mergeRows(existing,incoming,keyOf){
  const map=new Map();
  for(const row of [...(existing||[]),...(incoming||[])]){
   if(!row||typeof row!=='object')continue;
   const key=keyOf(row)??JSON.stringify(row),old=map.get(String(key));
   map.set(String(key),old?{...old,...row}:row);
  }
  return [...map.values()];
 }
 const LEGACY_DEMO_KEY='gold.term.demo.v2';
 function mergeLegacyHistory(a,b){
  const map=new Map();
  for(const h of [...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])]){
   if(!h||typeof h!=='object')continue;
   const key=h.uid!=null?String(h.uid):[h.id,h.t0,h.t1,h.entry,h.exit,h.pnl].join('|');
   map.set(key,h);
  }
  return [...map.values()].sort((x,y)=>Number(x.t1||0)-Number(y.t1||0));
 }
 function legacyTradesFrom(history,positions){
  const groups=new Map(),openPositions=Array.isArray(positions)?positions:[];
  for(const h of Array.isArray(history)?history:[]){
   if(!h||typeof h!=='object')continue;
   const key=[h.sym??'',h.id??'',h.t0??''].join('|');
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(h);
  }
  const out=[],usedPositions=new Set();
  for(const [key,parts0] of groups){
   const parts=parts0.slice().sort((a,b)=>Number(a.t1||0)-Number(b.t1||0));
   const first=parts[0],last=parts[parts.length-1];
   const position=openPositions.find(p=>p&&String(p.id)===String(first.id)&&String(p.t)===String(first.t0));
   if(position)usedPositions.add(position);
   const closedSize=parts.reduce((sum,x)=>sum+(Number(x.size)||0),0);
   const originalSize=parts.reduce((max,x)=>Math.max(max,Number(x.size0)||0),closedSize);
   const exitValue=closedSize>0?parts.reduce((sum,x)=>sum+(Number(x.exit)||0)*(Number(x.size)||0),0)/closedSize:null;
   out.push({
    id:'legacy:'+key,sym:first.sym,side:Number(first.dir)===1?'BUY':Number(first.dir)===-1?'SELL':String(first.dir??'—'),
    entry:first.entry,exit:exitValue,qty:originalSize,remainingQty:position?Number(position.size)||0:0,
    stop:last.slInit??last.sl,target:last.tpInit??last.tp,riskMoney:last.riskUsd,
    openedAt:first.t0,closedAt:position?null:last.t1,tf:last.tf??'—',
    status:position?'OPEN':'CLOSED',pnl:parts.reduce((sum,x)=>sum+(Number(x.pnl)||0),0),
    reason:parts.map(x=>x.reason).filter(Boolean).join(' / ')||'—',
    legacyDetails:{source:last.src??(last.bot?'bot':'manual'),bot:last.bot??null,leverage:last.lev??null,
     partialClosures:parts.length,events:parts.flatMap(x=>Array.isArray(x.ev)?x.ev:[]),
     path:last.path??null,mfe:last.mfe??null,mae:last.mae??null,history:parts}
   });
  }
  for(const p of openPositions){
   if(!p||usedPositions.has(p))continue;
   const key=[p.sym??'',p.id??'',p.t??''].join('|');
   out.push({
    id:'legacy-open:'+key,sym:p.sym,side:Number(p.dir)===1?'BUY':Number(p.dir)===-1?'SELL':String(p.dir??'—'),
    entry:p.entry,qty:Number(p.size0)||Number(p.size)||0,remainingQty:Number(p.size)||0,
    stop:p.slInit??p.sl,target:p.tpInit??p.tp,riskMoney:p.riskUsd,
    openedAt:p.t,closedAt:null,tf:p.tf??'—',status:'OPEN',pnl:null,reason:'لا تزال الصفقة مفتوحة في الأرشيف القديم',
    legacyDetails:{source:p.src??(p.bot?'bot':'manual'),bot:p.bot??null,leverage:p.lev??null,
     events:Array.isArray(p.ev)?p.ev:[],path:p.path??null,mfe:p.mfe??null,mae:p.mae??null,openPosition:p}
   });
  }
  return out;
 }
 async function readLegacyIndexedDb(){
  if(!window.indexedDB)return [];
  return new Promise(resolve=>{
   let request;
   try{request=indexedDB.open('gold.term.trades')}catch(_){resolve([]);return}
   request.onerror=()=>resolve([]);
   request.onsuccess=()=>{
    const db=request.result;
    if(!db.objectStoreNames.contains('hist')){db.close();resolve([]);return}
    try{
     const tx=db.transaction('hist','readonly'),get=tx.objectStore('hist').getAll();
     get.onsuccess=()=>{const rows=Array.isArray(get.result)?get.result:[];db.close();resolve(rows)};
     get.onerror=()=>{db.close();resolve([])};
    }catch(_){db.close();resolve([])}
   };
  });
 }
 function archiveArrays(root){
  const nested=root?.data&&typeof root.data==='object'?root.data:root;
  const local=nested?.localStorage&&typeof nested.localStorage==='object'?nested.localStorage:{};
  const readArray=(...values)=>{
   for(let value of values){
    if(typeof value==='string'){try{value=JSON.parse(value)}catch(_){continue}}
    if(Array.isArray(value))return value;
   }
   return [];
  };
  let legacyState=nested?.[LEGACY_DEMO_KEY]??local[LEGACY_DEMO_KEY]??nested?.legacyDemo?.state??null;
  if(typeof legacyState==='string'){try{legacyState=JSON.parse(legacyState)}catch(_){legacyState=null}}
  const legacyHistory=mergeLegacyHistory(
   readArray(nested?.legacyIndexedDbHistory,nested?.legacyDemo?.history,legacyState?.hist),
   readArray(local?.legacyIndexedDbHistory)
  );
  const legacyPositions=Array.isArray(nested?.legacyDemo?.positions)?nested.legacyDemo.positions:(Array.isArray(legacyState?.pos)?legacyState.pos:[]);
  const oldTrades=legacyTradesFrom(legacyHistory,legacyPositions);
  return {
   trades:[...readArray(nested?.trades,nested?.paperTrades,nested?.tradeHistory,nested?.[TRADE_KEY],local[TRADE_KEY]),...oldTrades],
   journal:readArray(nested?.journal,nested?.tradeJournal,nested?.[JOURNAL_KEY],local[JOURNAL_KEY]),
   reports:readArray(nested?.reports,nested?.[REPORT_KEY],local[REPORT_KEY]),
   lessons:readArray(nested?.lessons,nested?.[LESSON_KEY],local[LESSON_KEY])
  };
 }
 async function exportArchive(){
  const status=$('satiArchiveStatus');
  try{
   if(status)status.textContent='جارٍ جمع السجل المحلي وأرشيف الصفقات القديم…';
   const legacyState=parse(LEGACY_DEMO_KEY,null)||{};
   const indexedHistory=await readLegacyIndexedDb();
   const legacyHistory=mergeLegacyHistory(Array.isArray(legacyState.hist)?legacyState.hist:[],indexedHistory);
   const legacyPositions=Array.isArray(legacyState.pos)?legacyState.pos:[];
   const legacyTrades=legacyTradesFrom(legacyHistory,legacyPositions);
   const payload={
    format:'cecil-trade-paper-archive',version:1,exportedAt:new Date().toISOString(),sourceOrigin:location.origin,
    account:parse('sati.paper.account.v1',{balance:10000,initial:10000}),
    trades:mergeTrades(parse(TRADE_KEY,[]),legacyTrades),journal:parse(JOURNAL_KEY,[]),
    reports:parse(REPORT_KEY,[]),lessons:parse(LESSON_KEY,[]),
    legacyDemo:{balance:legacyState.bal??null,startingBalance:legacyState.start??null,history:legacyHistory,positions:legacyPositions}
   };
   const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download='cecil-trade-archive-'+location.hostname+'-'+new Date().toISOString().slice(0,10)+'.json';
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
   if(status)status.textContent='تم تصدير '+payload.trades.length+' صفقة (بما فيها '+legacyTrades.length+' من أرشيف الحساب القديم) و'+payload.journal.length+' سجل من هذا الرابط. كرر التصدير في كل نطاق قديم استخدمته.';
  }catch(error){if(status)status.textContent='تعذر تصدير الأرشيف: '+(error?.message||error)}
 }
 function renderHistory(){
  const host=$('satiArchiveTradesBody');if(!host)return;
  const rows=parse(TRADE_KEY,[]).slice().sort((a,b)=>Number(b.openedAt??b.entryTime??b.entryBar??0)-Number(a.openedAt??a.entryTime??a.entryBar??0));
  const result=t=>{
   if(String(t.status||'').toUpperCase()==='OPEN')return 'مفتوحة';
   const pnl=num(t.pnl??t.netPnl??t.profitLoss);
   if(pnl===null)return 'غير محددة';
   return pnl>0.005?'رابحة':pnl< -0.005?'خاسرة':'متعادلـة';
  };
  if(!rows.length){host.innerHTML='<tr><td colspan="15">لا توجد صفقات محفوظة في هذا الرابط حتى الآن.</td></tr>';return}
  host.innerHTML=rows.map(t=>{
   const sym=t.sym??t.symbol??'—',side=t.side??t.direction??'—',entry=t.entry??t.entryPrice,exit=t.exit??t.exitPrice;
   const pnl=num(t.pnl??t.netPnl??t.profitLoss),status=result(t);
   const cls=status==='رابحة'?'sati-up':status==='خاسرة'?'sati-down':'sati-warn';
   const opened=t.openedAt??t.entryTime??t.entryBar,closed=t.closedAt??t.exitTime;
   const source=(t.legacyDetails?.bot?'بوت '+t.legacyDetails.bot:(t.legacyDetails?.source??t.source??t.bot??'—'))+(t.legacyDetails?.leverage?' · '+t.legacyDetails.leverage+'x':'');
   return '<tr><td>'+esc(fmtDate(opened))+'</td><td>'+esc(fmtDate(closed))+'</td><td>'+esc(String(sym).toUpperCase())+'</td><td>'+esc(side)+'</td><td>'+esc(t.tf??t.timeframe??'—')+'</td><td>'+esc(entry??'—')+'</td><td>'+esc(exit??'—')+'</td><td>'+esc(t.qty??t.quantity??t.volume??'—')+'</td><td>'+esc(t.stop??t.sl??'—')+'</td><td>'+esc(t.target??t.tp??'—')+'</td><td class="'+cls+'">'+esc(status)+'</td><td class="'+(pnl===null?'':pnl>0.005?'sati-up':pnl< -0.005?'sati-down':'sati-warn')+'">'+esc(pnl===null?'—':pnl.toFixed(4))+'</td><td>'+esc(t.riskMoney??'—')+'</td><td>'+esc(source)+'</td><td>'+esc(t.reason??t.closeReason??'—')+'</td></tr>';
  }).join('');
  const total=rows.length,closed=rows.filter(t=>String(t.status||'').toUpperCase()!=='OPEN'&&(String(t.status||'').toUpperCase()==='CLOSED'||t.closedAt!=null||t.exit!=null));
  const wins=closed.filter(t=>{const p=num(t.pnl??t.netPnl??t.profitLoss);return p!==null&&p>0.005}).length;
  const losses=closed.filter(t=>{const p=num(t.pnl??t.netPnl??t.profitLoss);return p!==null&&p< -0.005}).length;
  const flat=closed.filter(t=>{const p=num(t.pnl??t.netPnl??t.profitLoss);return p!==null&&Math.abs(p)<=0.005}).length;
  const summary=$('satiArchiveSummary');if(summary)summary.textContent='إجمالي '+total+' · مغلقة '+closed.length+' · رابحة '+wins+' · خاسرة '+losses+' · متعادلة '+flat+' · مفتوحة '+(total-closed.length);
 }
 async function importArchives(files){
  const status=$('satiArchiveStatus');let inTrades=[],inJournal=[],inReports=[],inLessons=[],valid=0;
  for(const file of files){
   const root=JSON.parse(await file.text());
   if(root?.format&&root.format!=='cecil-trade-paper-archive'&&!root.trades&&!root[TRADE_KEY]&&!root.localStorage)throw new Error('ملف غير معروف: '+file.name);
   const data=archiveArrays(root);
   if(!data.trades.length&&!data.journal.length&&!data.reports.length&&!data.lessons.length)throw new Error('لم أجد سجلات تداول في الملف: '+file.name);
   inTrades.push(...data.trades);inJournal.push(...data.journal);inReports.push(...data.reports);inLessons.push(...data.lessons);valid++;
  }
  const beforeTrades=parse(TRADE_KEY,[]),beforeJournal=parse(JOURNAL_KEY,[]),beforeReports=parse(REPORT_KEY,[]),beforeLessons=parse(LESSON_KEY,[]);
  const mergedTrades=mergeTrades(beforeTrades,inTrades),mergedJournal=mergeJournal(beforeJournal,inJournal);
  const mergedReports=mergeRows(beforeReports,inReports,x=>x.id??x.tradeId??JSON.stringify(x)),mergedLessons=mergeRows(beforeLessons,inLessons,x=>x.rule??x.id??JSON.stringify(x));
  try{
   localStorage.setItem(TRADE_KEY,JSON.stringify(mergedTrades));
   localStorage.setItem(JOURNAL_KEY,JSON.stringify(mergedJournal));
   localStorage.setItem(REPORT_KEY,JSON.stringify(mergedReports));
   localStorage.setItem(LESSON_KEY,JSON.stringify(mergedLessons));
  }catch(error){
   try{localStorage.setItem(TRADE_KEY,JSON.stringify(beforeTrades));localStorage.setItem(JOURNAL_KEY,JSON.stringify(beforeJournal));localStorage.setItem(REPORT_KEY,JSON.stringify(beforeReports));localStorage.setItem(LESSON_KEY,JSON.stringify(beforeLessons))}catch(_){}
   throw new Error('تعذر حفظ الأرشيف كاملاً في مساحة المتصفح: '+(error?.message||error));
  }
  const statusText='اكتمل الدمج من '+valid+' ملف. صفقات جديدة '+Math.max(0,mergedTrades.length-beforeTrades.length)+'، مكررات تم تجاوزها '+Math.max(0,beforeTrades.length+inTrades.length-mergedTrades.length)+'. لم تُعدّل تواريخ أو نتائج الصفقات.';
  if(status)status.textContent=statusText+' ستُعاد قراءة السجل الآن.';
  location.reload();
 }
 function init(){
  const pane=document.querySelector('.sati-pane[data-pane="journal"]');
  const refresh=$('satiRefreshJournal');
  if(!pane||!refresh||$('satiArchiveTools'))return;
  const controls=refresh.parentElement;
  const tools=document.createElement('div');tools.id='satiArchiveTools';tools.className='sati-row';
  tools.innerHTML='<button type="button" id="satiExportArchive" class="sati-btn">تصدير سجل هذا الرابط</button><button type="button" id="satiImportArchive" class="sati-btn primary">استيراد سجلات الروابط السابقة</button><input id="satiArchiveFiles" type="file" accept=".json,application/json" multiple hidden><span id="satiArchiveStatus" class="sati-muted">كل رابط نشر له تخزين منفصل. صدّر ملف JSON من كل رابط قديم ثم استورد الملفات هنا.</span>';
  controls.insertAdjacentElement('afterend',tools);
  const openWrap=$('satiOpenTrades')?.closest('.sati-table-wrap');
  if(openWrap){
   const section=document.createElement('div');section.id='satiAllTradeHistory';
   section.innerHTML='<div class="sati-section">الأرشيف الكامل لجميع الصفقات</div><div id="satiArchiveSummary" class="sati-muted" style="margin:6px 0 10px"></div><div class="sati-table-wrap"><table class="sati-table"><thead><tr><th>تاريخ الدخول</th><th>تاريخ الإغلاق</th><th>الأصل</th><th>الاتجاه</th><th>الفريم</th><th>الدخول</th><th>الخروج</th><th>الكمية</th><th>وقف الخسارة</th><th>الهدف</th><th>الحالة</th><th>صافي P/L</th><th>المخاطرة</th><th>المصدر / الرافعة</th><th>سبب الإغلاق</th></tr></thead><tbody id="satiArchiveTradesBody"></tbody></table></div>';
   openWrap.insertAdjacentElement('afterend',section);
  }
  $('satiExportArchive').addEventListener('click',()=>exportArchive());
  $('satiImportArchive').addEventListener('click',()=> $('satiArchiveFiles').click());
  $('satiArchiveFiles').addEventListener('change',async event=>{
   const files=[...(event.target.files||[])];if(!files.length)return;
   try{await importArchives(files)}catch(error){const el=$('satiArchiveStatus');if(el)el.textContent='فشل الاستيراد: '+(error?.message||error)}
   event.target.value='';
  });
  refresh.addEventListener('click',renderHistory);
  renderHistory();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

})();