'use strict';

const CRYPTO = [
  ['BTCUSDT', 'BTC'], ['ETHUSDT', 'ETH'], ['BNBUSDT', 'BNB'], ['SOLUSDT', 'SOL'],
  ['XRPUSDT', 'XRP'], ['ADAUSDT', 'ADA'], ['DOGEUSDT', 'DOGE'], ['LINKUSDT', 'LINK'],
  ['AVAXUSDT', 'AVAX'], ['LTCUSDT', 'LTC'], ['DOTUSDT', 'DOT'], ['TRXUSDT', 'TRX'],
  ['SUIUSDT', 'SUI'], ['NEARUSDT', 'NEAR']
];
const STOCKS = [
  ['aapl.us', 'AAPL'], ['msft.us', 'MSFT'], ['nvda.us', 'NVDA'],
  ['googl.us', 'GOOGL'], ['amzn.us', 'AMZN'], ['tsla.us', 'TSLA']
];

async function fetchText(url, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { 'accept': 'application/json,text/csv,*/*' } });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return await response.text();
  } finally { clearTimeout(timer); }
}
async function fetchJson(url, timeoutMs) {
  const text = await fetchText(url, timeoutMs);
  return JSON.parse(text);
}
async function cryptoQuotes() {
  const rows = await Promise.all(CRYPTO.map(async ([symbol, ticker]) => {
    const data = await fetchJson('https://data-api.binance.vision/api/v3/ticker/24hr?symbol=' + symbol);
    return { symbol: ticker, pair: symbol, price: Number(data.lastPrice), change24hPct: Number(data.priceChangePercent), high24h: Number(data.highPrice), low24h: Number(data.lowPrice), quoteVolume24h: Number(data.quoteVolume), source: 'Binance Spot', freshness: 'live_snapshot' };
  }));
  return { items: rows, source: 'Binance Spot REST', freshness: 'live_snapshot' };
}
function ema(values, period) {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let out = values.slice(0, period).reduce((a,b)=>a+b,0) / period;
  for (let i=period;i<values.length;i++) out = values[i]*k + out*(1-k);
  return out;
}
function rsi(values, period=14) {
  if (values.length <= period) return null;
  let up=0, down=0;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];up+=Math.max(d,0);down+=Math.max(-d,0);}
  up/=period; down/=period;
  for(let i=period+1;i<values.length;i++){const d=values[i]-values[i-1];up=(up*(period-1)+Math.max(d,0))/period;down=(down*(period-1)+Math.max(-d,0))/period;}
  return down===0?100:100-100/(1+up/down);
}
function resampleGoldRows(rows, interval) {
  const seconds = interval === '4h' ? 14400 : 86400;
  const groups = new Map();
  for (const x of rows) {
    const ts = Math.floor(Date.parse(x.time) / 1000);
    if (!Number.isFinite(ts)) continue;
    const bucket = Math.floor(ts / seconds) * seconds;
    const g = groups.get(bucket);
    if (!g) groups.set(bucket, { time: new Date(bucket * 1000).toISOString(), open: x.open, high: x.high, low: x.low, close: x.close });
    else { g.high = Math.max(g.high, x.high); g.low = Math.min(g.low, x.low); g.close = x.close; }
  }
  const out = Array.from(groups.values()).sort((a,b) => Date.parse(a.time)-Date.parse(b.time));
  out.source = 'XAUUSD 1h resampled to ' + interval;
  return out;
}
async function goldCandles(interval = '1h') {
  const allowed = ['1m','5m','15m','30m','1h','4h','1d'];
  const intervalName = allowed.includes(interval) ? interval : '1h';
  if (intervalName === '4h' || intervalName === '1d') {
    const hourly = await goldCandles('1h');
    const grouped = resampleGoldRows(hourly, intervalName);
    if (grouped.length < 20) throw new Error('Insufficient hourly XAUUSD candles for ' + intervalName + ' aggregation');
    return grouped;
  }
  const range = intervalName === '1m' ? '7d' : ['5m','15m','30m'].includes(intervalName) ? '60d' : intervalName === '1d' ? '2y' : '1y';
  const key = process.env.TWELVE_DATA_API_KEY;
  if (key) {
    try {
      const p = new URLSearchParams({ symbol: 'XAU/USD', interval: intervalName, outputsize: '200', apikey: key });
      const d = await fetchJson('https://api.twelvedata.com/time_series?' + p.toString(), 4500);
      if (d.status === 'error' || !Array.isArray(d.values)) throw new Error(d.message || 'Twelve Data candle feed unavailable');
      const rows = d.values.map(x => ({ time: x.datetime, open: +x.open, high: +x.high, low: +x.low, close: +x.close }))
        .filter(x => [x.open, x.high, x.low, x.close].every(Number.isFinite) && x.low > 0 && x.high >= x.low).reverse();
      if (rows.length >= 20) { rows.source = 'Twelve Data XAU/USD ' + intervalName; return rows; }
    } catch (_) { /* try public historical providers below */ }
  }
  try {
    const d = await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/XAUUSD=X?range=' + range + '&interval=' + intervalName, 4500);
    const c = d && d.chart && d.chart.result && d.chart.result[0];
    if (!c) throw new Error('Yahoo Finance returned no XAUUSD chart');
    const q = c.indicators && c.indicators.quote && c.indicators.quote[0] || {};
    const rows = (c.timestamp || []).map((t, i) => ({
      time: new Date(t * 1000).toISOString(),
      open: Number((q.open || [])[i]), high: Number((q.high || [])[i]),
      low: Number((q.low || [])[i]), close: Number((q.close || [])[i])
    })).filter(x => [x.open, x.high, x.low, x.close].every(Number.isFinite) && x.low > 0 && x.high >= x.low);
    if (rows.length < 20) throw new Error('Yahoo Finance returned fewer than 20 valid XAUUSD candles');
    rows.source = 'Yahoo Finance XAUUSD=X ' + intervalName;
    return rows;
  } catch (yahooError) {
    const d = await fetchJson('https://xaus.com/api/v1/chart?symbol=xau&range=' + range + '&interval=' + intervalName, 4500);
    const points = Array.isArray(d.points) ? d.points : Array.isArray(d.data && d.data.points) ? d.data.points : Array.isArray(d.candles) ? d.candles : [];
    const rows = points.map(x => ({
      time: typeof x.t === 'number' ? new Date(x.t * 1000).toISOString() : String(x.t || x.time || ''),
      open: Number(x.o ?? x.open), high: Number(x.h ?? x.high),
      low: Number(x.l ?? x.low), close: Number(x.c ?? x.close),
      volume: Number(x.v ?? x.volume ?? 0)
    })).filter(x => x.time && [x.open, x.high, x.low, x.close].every(Number.isFinite) && x.low > 0 && x.high >= x.low);
    if (rows.length < 20) throw new Error('XAUUSD historical candles unavailable: Yahoo: ' + String(yahooError && yahooError.message || yahooError) + '; XAUS returned ' + rows.length + ' valid candles');
    rows.source = 'XAUS chart API XAU ' + intervalName;
    rows.dataState = d.data_state || null;
    rows.updatedAt = d.updated_at || null;
    return rows;
  }
}
function analyzeGold(rows, timeframe = '1h') {
  if(rows.length<60) throw new Error('At least 60 valid XAUUSD candles are required; signal withheld');
  const c=rows[rows.length-1], closes=rows.map(x=>x.close);
  const e20=ema(closes,20),e50=ema(closes,50), macd=ema(closes,12)-ema(closes,26), strength=rsi(closes);
  const ranges=rows.slice(-14).map((x,i,a)=>{const prev=i?a[i-1].close:rows[rows.length-15].close;return Math.max(x.high-x.low,Math.abs(x.high-prev),Math.abs(x.low-prev));});
  const atr=ranges.reduce((a,b)=>a+b,0)/ranges.length;
  const buy=c.close>e20&&e20>e50&&macd>0&&strength>50;
  const sell=c.close<e20&&e20<e50&&macd<0&&strength<50;
  return {timeframe,candleCount:rows.length,lastCandleAt:c.time,price:c.close,signal:buy?'شراء':sell?'بيع':'انتظار',confidence:buy||sell?Math.round(50+Math.min(35,Math.abs(strength-50)*.7)):0,entry:buy||sell?+c.close.toFixed(2):null,stopLoss:buy?+(c.close-1.5*atr).toFixed(2):sell?+(c.close+1.5*atr).toFixed(2):null,takeProfit:buy?+(c.close+3*atr).toFixed(2):sell?+(c.close-3*atr).toFixed(2):null,indicators:{rsi14:+strength.toFixed(2),ema20:+e20.toFixed(2),ema50:+e50.toFixed(2),macd:+macd.toFixed(4),atr14:+atr.toFixed(2)},source:rows.source,rules:'EMA20/EMA50 + MACD + RSI؛ وقف 1.5×ATR وهدف 3×ATR. إشارة تعليمية وليست ضماناً.'};
}
async function goldSpotQuote() {
  const errors = [];
  try {
    const data = await fetchJson('https://api.gold-api.com/price/XAU', 4500);
    const price = Number(data && data.price);
    if (!Number.isFinite(price) || price <= 0) throw new Error('invalid XAU price');
    return {
      symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
      source: 'Gold API', freshness: 'live_spot', fetchedAt: new Date().toISOString()
    };
  } catch (error) { errors.push('Gold API: ' + String(error && error.message || error)); }

  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (apiKey) {
    try {
      const params = new URLSearchParams({ symbol: 'XAU/USD', apikey: apiKey });
      const data = await fetchJson('https://api.twelvedata.com/price?' + params.toString(), 4500);
      const price = Number(data && data.price);
      if (!Number.isFinite(price) || price <= 0) throw new Error(data && data.message || 'invalid XAU/USD price');
      return {
        symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
        source: 'Twelve Data XAU/USD', freshness: 'provider_quote', fetchedAt: new Date().toISOString()
      };
    } catch (error) { errors.push('Twelve Data: ' + String(error && error.message || error)); }
  }

  try {
    const data = await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/XAUUSD=X?range=1d&interval=1m', 5000);
    const result = data && data.chart && data.chart.result && data.chart.result[0];
    const last = result && result.indicators && result.indicators.quote && result.indicators.quote[0];
    const closes = last && Array.isArray(last.close) ? last.close.filter(v => Number.isFinite(Number(v))) : [];
    const price = Number(result && result.meta && result.meta.regularMarketPrice || closes[closes.length - 1]);
    if (!Number.isFinite(price) || price <= 0) throw new Error('Yahoo Finance returned no valid XAUUSD quote');
    return {
      symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
      source: 'Yahoo Finance XAUUSD=X', freshness: 'market_snapshot', fetchedAt: new Date().toISOString()
    };
  } catch (error) { errors.push('Yahoo Finance: ' + String(error && error.message || error)); }

  throw new Error('All XAUUSD spot providers failed: ' + errors.join('; '));
}
async function goldQuote(interval = '1h') {
  // The chart endpoint loads candles; the live-price endpoint below does not.
  const [quoteResult, candleResult] = await Promise.allSettled([
    goldSpotQuote(),
    goldCandles(interval)
  ]);
  if (quoteResult.status !== 'fulfilled') {
    throw new Error('Gold spot quote unavailable: ' + String(quoteResult.reason && quoteResult.reason.message || quoteResult.reason));
  }
  const price = Number(quoteResult.value && quoteResult.value.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error('Gold API returned an invalid XAU price');

  let technical = null, candles = { status: 'unavailable' }, rows = [];
  let alignment = { status: 'unavailable', offset: 0, reference: 'Gold API spot' };
  if (candleResult.status === 'fulfilled') {
    rows = candleResult.value;
    const last = rows[rows.length - 1];
    const gap = last && last.close > 0 ? (price - last.close) / last.close : NaN;
    if (Number.isFinite(gap) && Math.abs(gap) <= 0.06) {
      const offset = price - last.close;
      rows = rows.map(x => ({
        ...x,
        open: +(x.open + offset).toFixed(4),
        high: +(x.high + offset).toFixed(4),
        low: +(x.low + offset).toFixed(4),
        close: +(x.close + offset).toFixed(4)
      }));
      rows.source = (rows.source || 'XAUUSD historical candles') + ' · spot-aligned';
      alignment = { status: 'aligned', offset: +offset.toFixed(4), reference: 'Gold API spot' };
      technical = analyzeGold(rows, interval);
      candles = { status: 'ok', source: technical.source, timeframe: technical.timeframe, count: technical.candleCount, lastCandleAt: technical.lastCandleAt };
    } else {
      alignment = { status: 'price_gap', offset: null, reference: 'Gold API spot', gapPct: Number.isFinite(gap) ? +(gap * 100).toFixed(3) : null };
      candles = { status: 'price_gap', error: 'Historical XAUUSD candles differ from the live spot quote by more than 6%; signals withheld.' };
    }
  } else {
    candles = { status: 'unavailable', error: String(candleResult.reason && candleResult.reason.message || candleResult.reason) };
  }

  // Daily candles are optional for the selected timeframe; do not make the
  // primary gold analysis wait for a second historical-provider request.
  return {
    symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
    source: 'Gold API', freshness: 'spot_quote_only', fetchedAt: new Date().toISOString(),
    alignment,
    note: 'تمت مواءمة الشموع التاريخية مع سعر الذهب المرجعي قبل التحليل عند تقارب المصدرين؛ تُحجب الإشارة عند وجود فجوة سعرية كبيرة.',
    candles, technical,
    ohlc: rows.map(x => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: 0 })),
    ohlcDaily: []
  };
}
async function forexReference() {
  const data = await fetchJson('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,JPY,CHF,CAD,AUD,NZD');
  if (!data || !data.rates || !data.date) throw new Error('Frankfurter returned an invalid reference-rate payload');
  return { base: 'USD', date: data.date, rates: data.rates, source: 'Frankfurter / ECB reference rates', freshness: 'daily_reference', note: 'Daily reference rates, not an executable or tick-by-tick FX feed.' };
}
async function stockSnapshots() {
  const symbols = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'TSLA', 'SPY', 'QQQ'];
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (apiKey) {
    const results = await Promise.allSettled(symbols.map(async (symbol) => {
      const params = new URLSearchParams({ symbol, apikey: apiKey });
      const data = await fetchJson('https://api.twelvedata.com/quote?' + params.toString(), 9000);
      if (!data || data.status === 'error' || data.code) throw new Error(symbol + ': ' + (data && data.message || 'provider error'));
      const price = Number(data.close);
      if (!Number.isFinite(price) || price <= 0) throw new Error(symbol + ': invalid quote');
      return { symbol, name: data.name || symbol, price, open: Number(data.open), high: Number(data.high), low: Number(data.low), previousClose: Number(data.previous_close), change: Number(data.change), changePct: Number(data.percent_change), volume: Number(data.volume), marketOpen: data.is_market_open === true || data.is_market_open === 'true', exchange: data.exchange || null, quoteDate: data.datetime || null, source: 'Twelve Data', freshness: 'provider_quote' };
    }));
    const items = results.filter(x => x.status === 'fulfilled').map(x => x.value);
    if (items.length) return { items, source: 'Twelve Data', freshness: 'provider_quote', partial: items.length !== symbols.length, note: 'Provider quote; availability and freshness depend on the account plan.' };
  }
  const results = await Promise.allSettled(symbols.map(async (symbol) => {
    const data = await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/' + symbol + '?range=5d&interval=1d', 10000);
    const chart = data && data.chart && data.chart.result && data.chart.result[0];
    if (!chart || !chart.meta) throw new Error(symbol + ': Yahoo Finance returned no chart data');
    const meta = chart.meta, quote = chart.indicators && chart.indicators.quote && chart.indicators.quote[0] || {};
    const valid = (quote.close || []).map((v, i) => ({ close: Number(v), open: Number((quote.open || [])[i]), high: Number((quote.high || [])[i]), low: Number((quote.low || [])[i]), volume: Number((quote.volume || [])[i]), time: (chart.timestamp || [])[i] })).filter(x => Number.isFinite(x.close) && x.close > 0);
    const last = valid[valid.length - 1];
    const price = Number(meta.regularMarketPrice || (last && last.close));
    if (!Number.isFinite(price) || price <= 0) throw new Error(symbol + ': invalid Yahoo quote');
    const previousClose = Number(meta.chartPreviousClose || meta.previousClose || (valid.length > 1 ? valid[valid.length - 2].close : NaN));
    const change = Number.isFinite(previousClose) ? price - previousClose : null;
    return { symbol, name: meta.longName || meta.shortName || symbol, price, open: last && last.open, high: Number(meta.regularMarketDayHigh || (last && last.high)), low: Number(meta.regularMarketDayLow || (last && last.low)), previousClose, change, changePct: Number.isFinite(previousClose) && previousClose ? change / previousClose * 100 : null, volume: Number(meta.regularMarketVolume || (last && last.volume)), exchange: meta.fullExchangeName || meta.exchangeName || null, quoteDate: meta.regularMarketTime ? new Date(meta.regularMarketTime * 1000).toISOString() : null, source: 'Yahoo Finance chart', freshness: 'market_snapshot', history: valid.slice(-5) };
  }));
  const items = results.filter(x => x.status === 'fulfilled').map(x => x.value);
  const errors = results.filter(x => x.status === 'rejected').map(x => String(x.reason && x.reason.message || x.reason));
  if (!items.length) throw new Error('No stock quote provider succeeded: ' + errors.join('; '));
  return { items, source: 'Yahoo Finance chart', freshness: 'market_snapshot', partial: items.length !== symbols.length, errors, note: 'Yahoo Finance market snapshot and five daily observations; not a guaranteed real-time exchange feed.' };
}
async function settle(fn) {
  try { return { status: 'ok', data: await fn() }; }
  catch (error) { return { status: 'unavailable', error: String(error && error.message || error) }; }
}
module.exports = async function handler(req, res) {
  const action = String(req.query && req.query.action || 'all').toLowerCase();
  // Live XAUUSD spot quotes must not sit behind the 10-second shared cache.
  res.setHeader('Cache-Control', action === 'gold-price' ? 'no-store, max-age=0, must-revalidate' : 's-maxage=10, stale-while-revalidate=30');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
  const interval = String(req.query && req.query.interval || '1h').toLowerCase();
  const jobs = { crypto: cryptoQuotes, gold: () => goldQuote(interval), forex: forexReference, stocks: stockSnapshots };
  if (action === 'health') return res.status(200).json({ ok: true, service: 'cecil-market-api', version: '1.0.0', providers: [...Object.keys(jobs), 'gold-price'], timestamp: new Date().toISOString() });
  if (action === 'gold-price') {
    const result = await settle(goldSpotQuote);
    return res.status(result.status === 'ok' ? 200 : 502).json({ ok: result.status === 'ok', action, timestamp: new Date().toISOString(), ...result });
  }
  if (action !== 'all' && !jobs[action]) return res.status(400).json({ error: 'Unsupported action', supported: ['all', ...Object.keys(jobs), 'gold-price', 'health'] });
  if (action !== 'all') {
    const result = await settle(jobs[action]);
    return res.status(result.status === 'ok' ? 200 : 502).json({ ok: result.status === 'ok', action, timestamp: new Date().toISOString(), ...result });
  }
  const entries = await Promise.all(Object.entries(jobs).map(async ([key, fn]) => [key, await settle(fn)]));
  const data = Object.fromEntries(entries);
  const okCount = entries.filter(([, value]) => value.status === 'ok').length;
  return res.status(200).json({ ok: okCount > 0, service: 'cecil-market-api', timestamp: new Date().toISOString(), coverage: { available: okCount, total: entries.length }, data });
};
