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
async function goldQuote() {
  const data = await fetchJson('https://api.gold-api.com/price/XAU');
  const price = Number(data.price);
  if (!Number.isFinite(price) || price <= 0) throw new Error('Gold API returned an invalid XAU price');
  return { symbol: 'XAUUSD', price, currency: 'USD', unit: 'troy_ounce', source: 'Gold API', freshness: 'spot_quote_only', fetchedAt: new Date().toISOString(), note: 'Spot reference quote only; this provider response is not historical OHLC candles.' };
}
async function forexReference() {
  const data = await fetchJson('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,GBP,JPY,CHF,CAD,AUD,NZD');
  if (!data || !data.rates || !data.date) throw new Error('Frankfurter returned an invalid reference-rate payload');
  return { base: 'USD', date: data.date, rates: data.rates, source: 'Frankfurter / ECB reference rates', freshness: 'daily_reference', note: 'Daily reference rates, not an executable or tick-by-tick FX feed.' };
}
async function stockSnapshots() {
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) throw new Error('Twelve Data is selected for stocks, but TWELVE_DATA_API_KEY is not configured in Vercel Production environment');
  const symbols = ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'TSLA', 'SPY', 'QQQ'];
  const results = await Promise.allSettled(symbols.map(async (symbol) => {
    const params = new URLSearchParams({ symbol, apikey: apiKey });
    const data = await fetchJson('https://api.twelvedata.com/quote?' + params.toString(), 9000);
    if (!data || data.status === 'error' || data.code) throw new Error(symbol + ': ' + (data && data.message || 'provider error'));
    const price = Number(data.close);
    if (!Number.isFinite(price) || price <= 0) throw new Error(symbol + ': invalid quote');
    return {
      symbol, name: data.name || symbol, price, open: Number(data.open), high: Number(data.high),
      low: Number(data.low), previousClose: Number(data.previous_close),
      change: Number(data.change), changePct: Number(data.percent_change),
      volume: Number(data.volume), marketOpen: data.is_market_open === true || data.is_market_open === 'true',
      exchange: data.exchange || null, quoteDate: data.datetime || null,
      source: 'Twelve Data', freshness: 'provider_quote'
    };
  }));
  const items = results.filter(x => x.status === 'fulfilled').map(x => x.value);
  const errors = results.filter(x => x.status === 'rejected').map(x => String(x.reason && x.reason.message || x.reason));
  if (!items.length) throw new Error(errors.join('; ') || 'Twelve Data returned no stock quotes');
  return { items, source: 'Twelve Data', freshness: 'provider_quote', partial: items.length !== symbols.length, errors, note: 'Quote freshness and market-open status are supplied by Twelve Data; availability depends on the account plan.' };
}
async function settle(fn) {
  try { return { status: 'ok', data: await fn() }; }
  catch (error) { return { status: 'unavailable', error: String(error && error.message || error) }; }
}
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=10, stale-while-revalidate=30');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
  const action = String(req.query && req.query.action || 'all').toLowerCase();
  const jobs = { crypto: cryptoQuotes, gold: goldQuote, forex: forexReference, stocks: stockSnapshots };
  if (action === 'health') return res.status(200).json({ ok: true, service: 'cecil-market-api', version: '1.0.0', providers: Object.keys(jobs), timestamp: new Date().toISOString() });
  if (action !== 'all' && !jobs[action]) return res.status(400).json({ error: 'Unsupported action', supported: ['all', ...Object.keys(jobs), 'health'] });
  if (action !== 'all') {
    const result = await settle(jobs[action]);
    return res.status(result.status === 'ok' ? 200 : 502).json({ ok: result.status === 'ok', action, timestamp: new Date().toISOString(), ...result });
  }
  const entries = await Promise.all(Object.entries(jobs).map(async ([key, fn]) => [key, await settle(fn)]));
  const data = Object.fromEntries(entries);
  const okCount = entries.filter(([, value]) => value.status === 'ok').length;
  return res.status(200).json({ ok: okCount > 0, service: 'cecil-market-api', timestamp: new Date().toISOString(), coverage: { available: okCount, total: entries.length }, data });
};
