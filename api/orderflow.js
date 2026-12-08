'use strict';

const ALLOWED = new Set(['XAUUSDT','PAXGUSDT','BTCUSDT','ETHUSDT','BNBUSDT','SOLUSDT','XRPUSDT','ADAUSDT','DOGEUSDT','LINKUSDT','AVAXUSDT','LTCUSDT','DOTUSDT','TRXUSDT','SUIUSDT','NEARUSDT']);
async function json(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const r = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
function sumNotional(rows) { return rows.reduce((s, x) => s + Number(x[0]) * Number(x[1]), 0); }

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=2, stale-while-revalidate=3');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }

  const requested = String(req.query && req.query.symbol || 'BTCUSDT').toUpperCase();
  if (!ALLOWED.has(requested)) return res.status(400).json({ ok: false, error: 'Unsupported symbol', supported: Array.from(ALLOWED) });

  // Binance USD-M XAUUSDT returns HTTP 451 from the current Vercel runtime.
  // Use Binance Spot PAXGUSDT only as a clearly labelled tokenized-gold proxy;
  // never present it as the broker XAUUSD spot order book.
  const isGold = requested === 'XAUUSDT' || requested === 'PAXGUSDT';
  const dataSymbol = requested === 'XAUUSDT' ? 'PAXGUSDT' : requested;
  const isGoldProxy = isGold;
  const base = 'https://data-api.binance.vision/api/v3/';
  const futures = 'https://fapi.binance.com/fapi/v1/';

  const requests = [
    json(base + 'depth?symbol=' + dataSymbol + '&limit=100'),
    json(base + 'aggTrades?symbol=' + dataSymbol + '&limit=1000'),
    isGold ? Promise.resolve(null) : json(futures + 'premiumIndex?symbol=' + requested),
    isGold ? Promise.resolve(null) : json(futures + 'openInterest?symbol=' + requested)
  ];
  const results = await Promise.allSettled(requests);

  if (results[0].status !== 'fulfilled' || results[1].status !== 'fulfilled') {
    const errors = results.slice(0,2).filter(x=>x.status==='rejected').map(x=>String(x.reason && x.reason.message || x.reason));
    return res.status(502).json({
      ok:false, symbol:requested, dataSymbol,
      error:isGold?'Binance Spot PAXGUSDT gold-proxy order book or trades unavailable':'Binance spot order book or trades unavailable',
      details:errors
    });
  }

  const depth = results[0].value, trades = results[1].value;
  const bids = (depth.bids || []).map(x=>({price:+x[0],qty:+x[1]}));
  const asks = (depth.asks || []).map(x=>({price:+x[0],qty:+x[1]}));
  const bestBid = bids[0]?.price, bestAsk = asks[0]?.price;
  const bidNotional = sumNotional(depth.bids || []), askNotional = sumNotional(depth.asks || []);
  const totalBook = bidNotional + askNotional;
  const buyQty = trades.filter(x=>x.m===false).reduce((s,x)=>s + Number(x.q),0);
  const sellQty = trades.filter(x=>x.m===true).reduce((s,x)=>s + Number(x.q),0);
  const premium = results[2].status==='fulfilled' ? results[2].value : null;
  const oi = results[3].status==='fulfilled' ? results[3].value : null;

  return res.status(200).json({
    ok:true, symbol:requested, dataSymbol, timestamp:new Date().toISOString(),
    source:isGold?'Binance Spot PAXGUSDT · tokenized-gold proxy, not XAUUSD spot':'Binance Spot + USD-M Futures public market data',
    instrument:isGold?'PAX Gold (PAXG) token traded against USDT; reference proxy only':'',
    goldProxy:isGold,
    book:{bids,asks,bestBid,bestAsk,spread:bestAsk-bestBid,spreadPct:bestBid?((bestAsk-bestBid)/bestBid)*100:null,bidNotional,askNotional,imbalancePct:totalBook?((bidNotional-askNotional)/totalBook)*100:null,lastUpdateId:depth.lastUpdateId},
    trades:{sampleSize:trades.length,buyQty,sellQty,netTakerQty:buyQty-sellQty,buySharePct:(buyQty+sellQty)?buyQty/(buyQty+sellQty)*100:null,lastTradeTime:trades.length?Math.max(...trades.map(x=>x.T)):null,items:trades.map(x=>({p:x.p,q:x.q,T:x.T,m:x.m}))},
    futures:{available:!!premium && !!oi,markPrice:premium?Number(premium.markPrice):null,indexPrice:premium?Number(premium.indexPrice):null,fundingRate:premium?Number(premium.lastFundingRate):null,nextFundingTime:premium?Number(premium.nextFundingTime):null,openInterest:oi?Number(oi.openInterest):null},
    coverage:{spotBook:true,aggregatedTrades:true,funding:!!premium,openInterest:!!oi,goldProxy:isGold}
  });
};
