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
async function binanceGoldReference() {
  // Binance lists PAXGUSDT (a tokenized-gold market), not broker XAUUSD spot.
  // Keep it as an independent live reference; never relabel it as XAUUSD.
  const data = await fetchJson('https://data-api.binance.vision/api/v3/ticker/price?symbol=PAXGUSDT', 2500);
  const price = Number(data && data.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error('Binance PAXGUSDT returned an invalid price');
  return {
    symbol: 'PAXGUSDT', price, source: 'Binance Spot REST',
    instrument: 'PAX Gold token · reference only',
    fetchedAt: new Date().toISOString(), freshness: 'live_snapshot'
  };
}
async function attachBinanceGoldReference(quote) {
  try { quote.binanceReference = await binanceGoldReference(); }
  catch (error) {
    quote.binanceReference = {
      symbol: 'PAXGUSDT', source: 'Binance Spot REST',
      status: 'unavailable', error: String(error && error.message || error)
    };
  }
  return quote;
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
function dedupeGoldRows(rows, interval) {
  // Normalize provider output before it reaches the chart: one OHLC candle per
  // source timestamp, sorted oldest-to-newest. Duplicate rows are merged rather
  // than silently dropping extrema from the same candle.
  const byTime = new Map();
  for (const row of rows || []) {
    const ms = Date.parse(row && row.time);
    const values = [Number(row && row.open), Number(row && row.high), Number(row && row.low), Number(row && row.close)];
    if (!Number.isFinite(ms) || !values.every(Number.isFinite) || values[2] <= 0 || values[1] < values[2]) continue;
    const key = Math.floor(ms / 1000);
    const prior = byTime.get(key);
    if (!prior) {
      byTime.set(key, {
        ...row,
        time: new Date(ms).toISOString(),
        open: values[0], high: values[1], low: values[2], close: values[3],
        volume: Number.isFinite(Number(row.volume)) ? Number(row.volume) : 0
      });
    } else {
      prior.high = Math.max(prior.high, values[1]);
      prior.low = Math.min(prior.low, values[2]);
      prior.close = values[3];
      prior.volume += Number.isFinite(Number(row.volume)) ? Number(row.volume) : 0;
    }
  }
  const out = Array.from(byTime.values()).sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  for (const key of ['source', 'dataState', 'updatedAt']) if (rows && rows[key] != null) out[key] = rows[key];
  out.interval = interval;
  out.duplicateRowsRemoved = Math.max(0, (rows || []).length - out.length);
  return out;
}
async function goldCandles(interval = '1h') {
  const allowed = ['1m','5m','15m','30m','1h','4h','1d'];
  const intervalName = allowed.includes(interval) ? interval : '1h';
  if (intervalName === '4h' || intervalName === '1d') {
    const hourly = await goldCandles('1h');
    const grouped = resampleGoldRows(hourly, intervalName);
    if (grouped.length < 20) throw new Error('Insufficient hourly XAUUSD candles for ' + intervalName + ' aggregation');
    return dedupeGoldRows(grouped, intervalName);
  }

  const range = intervalName === '1m' ? '1d'
    : ['5m','15m'].includes(intervalName) ? '5d'
    : intervalName === '30m' ? '1mo' : '3mo';

  // XAUS is the first historical source: it exposes native XAU/USD OHLC,
  // first-party intraday observations, explicit freshness metadata and needs
  // no API key. Prefer it over Yahoo so an old-but-valid Yahoo response cannot
  // mask a newer gold chart feed.
  try {
    const d = await fetchJson(
      'https://xaus.com/api/v1/chart?symbol=xau&range=' + range + '&interval=' + intervalName,
      5000
    );
    const points = Array.isArray(d && d.points) ? d.points
      : Array.isArray(d && d.data && d.data.points) ? d.data.points : [];
    const rows = points.map(x => ({
      time: typeof x.t === 'number' ? new Date(x.t * 1000).toISOString() : String(x.t || x.time || ''),
      open: Number(x.o ?? x.open),
      high: Number(x.h ?? x.high),
      low: Number(x.l ?? x.low),
      close: Number(x.c ?? x.close),
      volume: Number(x.v ?? x.volume ?? 0)
    })).filter(x => x.time && [x.open,x.high,x.low,x.close].every(Number.isFinite) &&
      x.low > 0 && x.high >= x.low);
    const minimum = intervalName === '1m' ? 10 : 20;
    if (rows.length < minimum) throw new Error('XAUS returned only ' + rows.length + ' valid XAUUSD candles');
    rows.source = 'XAUS XAU/USD native chart ' + intervalName;
    rows.dataState = d.data_state || null;
    rows.updatedAt = d.updated_at || null;
    if (d.data_state && d.data_state.status === 'unavailable') {
      throw new Error('XAUS chart data is unavailable');
    }
    return dedupeGoldRows(rows, intervalName);
  } catch (xausError) {
    // Continue to authenticated Twelve Data when configured, then Yahoo.
    const key = process.env.TWELVE_DATA_API_KEY;
    if (key) {
      try {
        const p = new URLSearchParams({ symbol: 'XAU/USD', interval: intervalName, outputsize: '200', apikey: key });
        const d = await fetchJson('https://api.twelvedata.com/time_series?' + p.toString(), 4500);
        if (d.status === 'error' || !Array.isArray(d.values)) throw new Error(d.message || 'Twelve Data candle feed unavailable');
        const rows = d.values.map(x => ({ time: x.datetime, open: +x.open, high: +x.high, low: +x.low, close: +x.close }))
          .filter(x => [x.open, x.high, x.low, x.close].every(Number.isFinite) && x.low > 0 && x.high >= x.low).reverse();
        if (rows.length >= 20) { rows.source = 'Twelve Data XAU/USD ' + intervalName; return dedupeGoldRows(rows, intervalName); }
      } catch (_) { /* try Yahoo */ }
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
      return dedupeGoldRows(rows, intervalName);
    } catch (yahooError) {
      throw new Error('XAUUSD candles unavailable: XAUS: ' + String(xausError && xausError.message || xausError) +
        '; Yahoo: ' + String(yahooError && yahooError.message || yahooError));
    }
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
async function goldSpotQuoteBase() {
  // XAUS exposes an explicit freshness contract for true XAU/USD spot.
  // Reject cached/stale prices instead of presenting them as live market ticks.
  let xausError = null;
  try {
    const data = await fetchJson('https://xaus.com/api/v1/spot?compact=1', 3500);
    const price = Number(data && (data.spot_usd_oz || data.xau && data.xau.price));
    const state = data && data.data_state || {};
    const asOf = data && (data.price_as_of || state.as_of);
    const quoteMs = asOf ? Date.parse(asOf) : NaN;
    const ageSeconds = Number(state.age_seconds);
    const computedAge = Number.isFinite(quoteMs) ? Math.max(0, (Date.now() - quoteMs) / 1000) : Infinity;
    const fresh = state.status === 'fresh' &&
      (Number.isFinite(ageSeconds) ? ageSeconds <= 120 : computedAge <= 120) &&
      computedAge <= 180;
    if (!Number.isFinite(price) || price <= 0) throw new Error('XAUS returned an invalid XAU/USD price');
    if (!fresh) throw new Error('XAUS XAU/USD quote is stale or has no verifiable fresh timestamp');
    const fetchedAt = new Date(quoteMs).toISOString();
    return {
      symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
      source: 'XAUS XAU/USD spot · freshness verified', freshness: 'live_spot',
      fetchedAt, timestamp: Math.floor(quoteMs / 1000), dataState: state
    };
  } catch (error) { xausError = error; }

  // Independent live quote fallback; still validate the provider's own timestamp.
  try {
    const data = await fetchJson('https://api.gold-api.com/price/XAU', 2500);
    const price = Number(data && data.price);
    const updatedMs = data && data.updatedAt ? Date.parse(data.updatedAt) : NaN;
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(updatedMs) ||
        Date.now() - updatedMs > 120000 || updatedMs > Date.now() + 30000) {
      throw new Error('Gold API returned an invalid or stale XAUUSD quote');
    }
    const fetchedAt = new Date(updatedMs).toISOString();
    return {
      symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
      source: 'Gold API XAU/USD spot · timestamp verified', freshness: 'live_spot',
      fetchedAt, timestamp: Math.floor(updatedMs / 1000)
    };
  } catch (goldError) {
    const key = process.env.TWELVE_DATA_API_KEY;
    if (key) {
      try {
        const params = new URLSearchParams({ symbol: 'XAU/USD', apikey: key });
        const data = await fetchJson('https://api.twelvedata.com/quote?' + params.toString(), 4500);
        const price = Number(data && (data.close || data.price));
        const quoteMs = data && data.datetime ? Date.parse(data.datetime) : NaN;
        if (data && data.status !== 'error' && Number.isFinite(price) && price > 0 &&
            Number.isFinite(quoteMs) && Date.now() - quoteMs <= 180000) {
          const fetchedAt = new Date(quoteMs).toISOString();
          return {
            symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
            source: 'Twelve Data XAU/USD', freshness: 'provider_quote',
            fetchedAt, timestamp: Math.floor(quoteMs / 1000)
          };
        }
      } catch (_) { /* continue to Yahoo Finance */ }
    }
    try {
      const data = await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/XAUUSD=X?range=1d&interval=1m', 4500);
      const chart = data && data.chart && data.chart.result && data.chart.result[0];
      const quote = chart && chart.indicators && chart.indicators.quote && chart.indicators.quote[0];
      const closes = quote && Array.isArray(quote.close) ? quote.close.filter(x => Number.isFinite(Number(x))) : [];
      const price = Number(chart && chart.meta && chart.meta.regularMarketPrice || closes[closes.length - 1]);
      const marketTime = chart && chart.meta && chart.meta.regularMarketTime;
      const quoteMs = Number(marketTime) * 1000;
      if (Number.isFinite(price) && price > 0 && Number.isFinite(quoteMs) &&
          Date.now() - quoteMs <= 180000) {
        const fetchedAt = new Date(quoteMs).toISOString();
        return {
          symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
          source: 'Yahoo Finance XAUUSD=X', freshness: 'market_snapshot',
          fetchedAt, timestamp: Math.floor(quoteMs / 1000)
        };
      }
    } catch (_) { /* all providers unavailable */ }
    throw new Error('No fresh XAUUSD spot quote. XAUS: ' +
      String(xausError && xausError.message || xausError) + '; Gold API: ' +
      String(goldError && goldError.message || goldError));
  }
}
async function goldSpotQuote() {
  // Keep optional PAXG reference calls out of the primary XAUUSD quote path.
  return goldSpotQuoteBase();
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

  let technical = null, candles = { status: 'unavailable' }, rows = [], analysisRows = null;
  let alignment = { status: 'unavailable', offset: 0, reference: 'live XAUUSD quote' };
  let analysisAlignment = { status: 'unavailable', offset: null, reference: 'live XAUUSD quote' };
  if (candleResult.status === 'fulfilled') {
    rows = candleResult.value;
    const secondsByInterval = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };
    const barSeconds = secondsByInterval[interval] || 3600;
    const nowSeconds = Math.floor(Date.now() / 1000);
    const currentBucket = Math.floor(nowSeconds / barSeconds) * barSeconds;
    const last = rows[rows.length - 1];
    const lastTime = last ? Math.floor(Date.parse(last.time) / 1000) : NaN;
    const lastBucket = Number.isFinite(lastTime) ? Math.floor(lastTime / barSeconds) * barSeconds : NaN;

    // Keep every completed historical candle untouched. Apply the live quote only
    // to the currently forming bar, or append the immediately following bar.
    if (last && Number.isFinite(lastBucket) && currentBucket >= lastBucket && currentBucket - lastBucket <= barSeconds * 2) {
      if (currentBucket === lastBucket) {
        last.high = Math.max(last.high, price);
        last.low = Math.min(last.low, price);
        last.close = price;
      } else {
        rows.push({
          time: new Date(currentBucket * 1000).toISOString(),
          open: last.close,
          high: Math.max(last.close, price),
          low: Math.min(last.close, price),
          close: price
        });
      }
      rows.source = (rows.source || 'XAUUSD historical candles') + ' · live spot updated current bar';
      alignment = { status: 'current_bar_updated', offset: 0, reference: 'live XAUUSD quote', lastBarAgeSeconds: nowSeconds - currentBucket };
      analysisAlignment = alignment;
      if (rows.length >= 60) {
        analysisRows = rows;
        technical = analyzeGold(rows, interval);
      } else if (['1m','5m','15m','30m'].includes(interval)) {
        // Keep the chart's native XAUUSD candles. If that interval has too
        // little history for indicators, analyze the same spot instrument on
        // 5m (or 1h when 5m history is also short) and return those bars
        // separately so Sati never mixes candle intervals.
        const fallbacks = interval === '1m' ? ['5m','1h'] : ['1h'];
        for (const analysisInterval of fallbacks) {
          try {
            const candidateRows = await goldCandles(analysisInterval);
            if (!Array.isArray(candidateRows) || candidateRows.length < 60) continue;
            const analysisLast = candidateRows[candidateRows.length - 1];
            const analysisTime = analysisLast ? Math.floor(Date.parse(analysisLast.time) / 1000) : NaN;
            const analysisSeconds = analysisInterval === '5m' ? 300 : 3600;
            const analysisBucket = Number.isFinite(analysisTime) ? Math.floor(analysisTime / analysisSeconds) * analysisSeconds : NaN;
            const currentAnalysisBucket = Math.floor(nowSeconds / analysisSeconds) * analysisSeconds;
            if (!analysisLast || !Number.isFinite(analysisTime) || !Number.isFinite(analysisBucket) ||
                currentAnalysisBucket < analysisBucket || currentAnalysisBucket - analysisBucket > analysisSeconds * 2) continue;
            if (currentAnalysisBucket === analysisBucket) {
              analysisLast.high = Math.max(analysisLast.high, price);
              analysisLast.low = Math.min(analysisLast.low, price);
              analysisLast.close = price;
            } else {
              candidateRows.push({
                time: new Date(currentAnalysisBucket * 1000).toISOString(),
                open: analysisLast.close,
                high: Math.max(analysisLast.close, price),
                low: Math.min(analysisLast.close, price),
                close: price
              });
            }
            analysisRows = candidateRows;
            analysisAlignment = { status: 'current_bar_updated', offset: 0, reference: 'live XAUUSD quote merged into ' + analysisInterval, lastBarAgeSeconds: nowSeconds - currentAnalysisBucket };
            technical = analyzeGold(analysisRows, analysisInterval);
            technical.chartTimeframe = interval;
            technical.analysisNote = 'تحليل الساطي يستخدم شموع XAUUSD الأصلية بفاصل ' + analysisInterval + ' لأن تاريخ فاصل الشارت غير كافٍ؛ لم يتم استبدال الذهب بأصل آخر.';
            break;
          } catch (_) { /* try the next same-instrument timeframe */ }
        }
      }
      candles = {
        status: technical ? 'ok' : 'insufficient_for_analysis',
        source: rows.source || 'XAUUSD historical candles',
        timeframe: interval,
        count: rows.length,
        lastCandleAt: rows[rows.length - 1] && rows[rows.length - 1].time,
        analysisTimeframe: technical && technical.timeframe || null,
        analysisSource: technical && technical.source || null,
        analysisError: candles.analysisError || null,
        analysisStatus: technical ? 'ok' : 'unavailable'
      };
    } else {
      alignment = { status: 'stale_candles', offset: null, reference: 'live XAUUSD quote', lastBarAgeSeconds: Number.isFinite(lastBucket) ? nowSeconds - lastBucket : null };
      candles = { status: 'stale_candles', error: 'Historical XAUUSD candles are too old to merge with the live quote; chart candles withheld.' };
      // A stale native 1m feed must not block Sati if the same XAUUSD spot
      // instrument has a fresh, independently timestamped 5m/1h history.
      if (['1m','5m','15m','30m'].includes(interval)) {
        const fallbacks = interval === '1m' ? ['5m','1h'] : ['1h'];
        for (const analysisInterval of fallbacks) {
          try {
            const candidateRows = await goldCandles(analysisInterval);
            if (!Array.isArray(candidateRows) || candidateRows.length < 60) continue;
            const analysisLast = candidateRows[candidateRows.length - 1];
            const analysisTime = analysisLast ? Math.floor(Date.parse(analysisLast.time) / 1000) : NaN;
            const analysisSeconds = analysisInterval === '5m' ? 300 : 3600;
            const analysisBucket = Number.isFinite(analysisTime) ? Math.floor(analysisTime / analysisSeconds) * analysisSeconds : NaN;
            const currentAnalysisBucket = Math.floor(nowSeconds / analysisSeconds) * analysisSeconds;
            if (!analysisLast || !Number.isFinite(analysisTime) || !Number.isFinite(analysisBucket) ||
                currentAnalysisBucket < analysisBucket || currentAnalysisBucket - analysisBucket > analysisSeconds * 2) continue;
            if (currentAnalysisBucket === analysisBucket) {
              analysisLast.high = Math.max(analysisLast.high, price);
              analysisLast.low = Math.min(analysisLast.low, price);
              analysisLast.close = price;
            } else {
              candidateRows.push({
                time: new Date(currentAnalysisBucket * 1000).toISOString(),
                open: analysisLast.close,
                high: Math.max(analysisLast.close, price),
                low: Math.min(analysisLast.close, price),
                close: price
              });
            }
            analysisRows = candidateRows;
            analysisAlignment = { status: 'current_bar_updated', offset: 0, reference: 'live XAUUSD quote merged into ' + analysisInterval, lastBarAgeSeconds: nowSeconds - currentAnalysisBucket };
            technical = analyzeGold(analysisRows, analysisInterval);
            technical.chartTimeframe = interval;
            technical.analysisNote = 'تحليل الساطي يستخدم شموع XAUUSD الأصلية بفاصل ' + analysisInterval + ' لأن مصدر فاصل الشارت متأخر؛ الشموع القديمة لا تُعرض على أنها مباشرة.';
            break;
          } catch (_) { /* try the next same-instrument timeframe */ }
        }
      }
      candles.analysisStatus = technical ? 'ok' : 'unavailable';
      candles.analysisTimeframe = technical && technical.timeframe || null;
      candles.analysisSource = technical && technical.source || null;
    }
  } else {
    candles = { status: 'unavailable', error: String(candleResult.reason && candleResult.reason.message || candleResult.reason) };
  }

  // Daily candles are optional for the selected timeframe; do not make the
  // primary gold analysis wait for a second historical-provider request.
  return {
    symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce',
    source: quoteResult.value.source || 'XAUUSD spot provider', freshness: quoteResult.value.freshness || 'spot_quote_only',
    fetchedAt: quoteResult.value.fetchedAt || new Date().toISOString(),
    binanceReference: null,
    alignment,
    analysisAlignment,
    analysisStatus: technical ? 'ok' : 'unavailable',
    note: 'تبقى الشموع التاريخية الأصلية كما هي؛ يُحدّث السعر الحي الشمعة الحالية فقط، وتُحجب الإشارة إذا كانت الشموع قديمة.',
    candles, technical,
    analysisOhlc: analysisRows ? analysisRows.map(x => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close, volume: 0 })) : null,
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
  res.setHeader('Cache-Control', (action === 'gold' || action === 'gold-price') ? 'no-store, max-age=0, must-revalidate' : 's-maxage=10, stale-while-revalidate=30');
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
