const BASE = process.env.CECIL_BASE_URL || 'https://cecil-trade-pro.vercel.app';
const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHAT = process.env.TELEGRAM_CHAT_ID;
const SYMBOLS = [
  ['BTCUSDT','BTC/USDT'],['ETHUSDT','ETH/USDT'],['BNBUSDT','BNB/USDT'],
  ['SOLUSDT','SOL/USDT'],['XRPUSDT','XRP/USDT'],['ADAUSDT','ADA/USDT'],
  ['DOGEUSDT','DOGE/USDT'],['LINKUSDT','LINK/USDT'],['AVAXUSDT','AVAX/USDT'],
  ['LTCUSDT','LTC/USDT'],['DOTUSDT','DOT/USDT'],['TRXUSDT','TRX/USDT'],
  ['SUIUSDT','SUI/USDT'],['NEARUSDT','NEAR/USDT']
];
const FRAMES = ['1h','4h','1d'];
const SECONDS = { '1h':3600, '4h':14400, '1d':86400 };
const statePath = '.sati-background-state.json';
const fs = await import('node:fs/promises');
if (!TOKEN || !CHAT) throw new Error('Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID GitHub Actions secret.');

async function getJson(url, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
    return await response.json();
  } finally { clearTimeout(timer); }
}
function normalize(rows, frame, isBinance = false) {
  const now = Date.now(), duration = SECONDS[frame] * 1000;
  const bars = (rows || []).map(row => {
    if (isBinance) return {t:Number(row[0])/1000,o:Number(row[1]),h:Number(row[2]),l:Number(row[3]),c:Number(row[4]),v:Number(row[5]),closeAt:Number(row[6])};
    const t = typeof row.time === 'number' ? row.time : Date.parse(row.time) / 1000;
    return {t,o:Number(row.open),h:Number(row.high),l:Number(row.low),c:Number(row.close),v:Number(row.volume||0)};
  }).filter(b => [b.t,b.o,b.h,b.l,b.c,b.v].every(Number.isFinite) && b.c>0 &&
    b.h>=Math.max(b.o,b.c) && b.l<=Math.min(b.o,b.c) &&
    (isBinance ? b.closeAt<now : b.t*1000+duration<=now));
  bars.sort((a,b)=>a.t-b.t);
  if(bars.length<60)throw new Error('Insufficient closed candles ('+bars.length+') for '+frame);
  const last=bars[bars.length-1];
  if(now/1000-last.t>SECONDS[frame]*3+120)throw new Error('Stale candles for '+frame);
  return bars;
}
async function goldBars(frame) {
  const envelope=await getJson(BASE+'/api/market?action=gold&interval='+frame,18000);
  const payload=envelope&&envelope.data;
  const aligned=['aligned','current_bar_updated'].includes(payload?.alignment?.status) ||
    ['aligned','current_bar_updated'].includes(payload?.analysisAlignment?.status);
  if(!envelope||envelope.ok!==true||!payload||payload.symbol!=='XAUUSD'||payload.analysisStatus!=='ok'||!aligned)
    throw new Error('Gold feed unavailable or not aligned: '+(envelope?.error||payload?.candles?.error||'no verified XAUUSD candles'));
  let rows=Array.isArray(payload.ohlc)?payload.ohlc:[];
  if(rows.length<60&&Array.isArray(payload.analysisOhlc))rows=payload.analysisOhlc;
  return normalize(rows,frame,false);
}
async function cryptoBars(pair,frame) {
  const rows=await getJson('https://data-api.binance.vision/api/v3/klines?symbol='+pair+'&interval='+frame+'&limit=180');
  return normalize(rows,frame,true);
}
function ema(values,n) {
  const out=Array(values.length).fill(NaN);if(values.length<n)return out;
  let sum=0;for(let i=0;i<n;i++)sum+=values[i];
  let v=sum/n,k=2/(n+1);out[n-1]=v;
  for(let i=n;i<values.length;i++){v=values[i]*k+v*(1-k);out[i]=v;}
  return out;
}
function rsiAt(values,i,n=14) {
  if(i<n)return NaN;let gain=0,loss=0;
  for(let j=i-n+1;j<=i;j++){const d=values[j]-values[j-1];if(d>0)gain+=d;else loss-=d;}
  if(loss===0)return 100;return 100-100/(1+gain/loss);
}
function macdHistogram(values) {
  const e12=ema(values,12),e26=ema(values,26);
  const macd=values.map((_,i)=>Number.isFinite(e12[i])&&Number.isFinite(e26[i])?e12[i]-e26[i]:NaN);
  const valid=macd.map((v,i)=>({v,i})).filter(x=>Number.isFinite(x.v));
  const signal=ema(valid.map(x=>x.v),9),out=Array(values.length).fill(NaN);
  valid.forEach((x,j)=>{if(Number.isFinite(signal[j]))out[x.i]=x.v-signal[j];});
  return out;
}
function analyze(bars,frame) {
  const close=bars.map(x=>x.c),e20=ema(close,20),e50=ema(close,50),mh=macdHistogram(close);
  const i=bars.length-1,b=bars[i],r=rsiAt(close,i),volAvg=bars.slice(-21,-1).reduce((s,x)=>s+x.v,0)/20;
  const volRatio=volAvg>0?b.v/volAvg:NaN;let bull=0,bear=0;
  if(b.c>e20[i])bull++;else bear++;
  if(e20[i]>e50[i])bull++;else bear++;
  if(r>=55)bull++;else if(r<=45)bear++;
  if(mh[i]>0)bull++;else if(mh[i]<0)bear++;
  if(volRatio>=1.15){if(b.c>b.o)bull++;else if(b.c<b.o)bear++;}
  const signal=bull>=4&&bull-bear>=2?'BUY':bear>=4&&bear-bull>=2?'SELL':'NEUTRAL';
  return {frame,signal,bull,bear,price:b.c,rsi:r,bar:b.t,count:bars.length};
}
async function analyzeSymbol(symbol,pair) {
  const frames=[];
  for(const frame of FRAMES){const bars=symbol==='XAUUSD'?await goldBars(frame):await cryptoBars(pair,frame);frames.push(analyze(bars,frame));}
  const same=frames.every(x=>x.signal===frames[0].signal&&x.signal!=='NEUTRAL');
  return {symbol,signal:same?frames[0].signal:'NEUTRAL',frames};
}
async function sendTelegram(text) {
  const response=await fetch('https://api.telegram.org/bot'+TOKEN+'/sendMessage',{
    method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({chat_id:CHAT,text,disable_web_page_preview:true})
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.ok)throw new Error('Telegram send failed: '+(result.description||response.status));
  return result.result?.message_id;
}
let state={lastSignals:{}};
try{state=JSON.parse(await fs.readFile(statePath,'utf8'));}catch{}
state.lastSignals||={};
const targets=[['XAUUSD',null],...SYMBOLS.map(([pair])=>[pair.replace('USDT',''),pair])];
let checked=0,errors=0,alerts=0;
for(let offset=0;offset<targets.length;offset+=3){
  const batch=targets.slice(offset,offset+3);
  const results=await Promise.allSettled(batch.map(([symbol,pair])=>analyzeSymbol(symbol,pair)));
  for(let i=0;i<results.length;i++){
    const result=results[i],symbol=batch[i][0];
    if(result.status!=='fulfilled'){errors++;console.log('SKIP',symbol,String(result.reason?.message||result.reason));continue;}
    checked++;const data=result.value,previous=state.lastSignals[symbol]||'NEUTRAL';
    if(data.signal==='NEUTRAL'){state.lastSignals[symbol]='NEUTRAL';continue;}
    if(data.signal===previous)continue;
    const fast=data.frames[0],mid=data.frames[1],slow=data.frames[2];
    const msg=[
      (data.signal==='BUY'?'🟢':'🔴')+' الساطي — توصية جديدة',
      'الأصل: '+(symbol==='XAUUSD'?'XAUUSD · الذهب':symbol+'/USDT'),
      'الإشارة: '+(data.signal==='BUY'?'شراء BUY':'بيع SELL'),
      'التوافق: 1H + 4H + 1D',
      'السعر المرجعي: '+fast.price,
      'قوة الصعود / الهبوط: '+fast.bull+' / '+fast.bear,
      'RSI 14: '+(Number.isFinite(fast.rsi)?fast.rsi.toFixed(1):'—'),
      'وقت آخر شمعة مغلقة: '+new Date(fast.bar*1000).toISOString(),
      'الفريمات: 1H '+fast.signal+' · 4H '+mid.signal+' · 1D '+slow.signal,
      'تنبيه تحليلي تجريبي؛ لا يعني تنفيذ صفقة.'
    ].join('\n');
    const id=await sendTelegram(msg);state.lastSignals[symbol]=data.signal;alerts++;
    console.log('ALERT',symbol,data.signal,'telegram_message_id='+id);
  }
}
await fs.writeFile(statePath,JSON.stringify(state,null,2));
console.log(JSON.stringify({checked,errors,alerts,at:new Date().toISOString()}));
