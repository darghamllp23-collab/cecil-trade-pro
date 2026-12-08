'use strict';

const SYMBOLS = new Set([
  'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT',
  'DOGEUSDT', 'LINKUSDT', 'AVAXUSDT', 'LTCUSDT', 'DOTUSDT', 'TRXUSDT',
  'SUIUSDT', 'NEARUSDT'
]);
const INTERVALS = new Set(['1m', '5m', '15m', '30m', '1h', '4h', '1d']);

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const symbol = String(req.query && req.query.symbol || 'BTCUSDT').toUpperCase();
  const interval = String(req.query && req.query.interval || '15m').toLowerCase();
  const requestedLimit = Number(req.query && req.query.limit || 500);
  const limit = Number.isFinite(requestedLimit) ? Math.max(100, Math.min(1000, Math.floor(requestedLimit))) : 500;

  if (!SYMBOLS.has(symbol)) {
    return res.status(400).json({ ok: false, error: 'Unsupported crypto symbol' });
  }
  if (!INTERVALS.has(interval)) {
    return res.status(400).json({ ok: false, error: 'Unsupported candle interval' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const url = 'https://data-api.binance.vision/api/v3/klines?symbol=' +
      encodeURIComponent(symbol) + '&interval=' + encodeURIComponent(interval) + '&limit=' + limit;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json' }
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error('Binance candles request failed: HTTP ' + response.status + (body ? ' · ' + body.slice(0, 160) : ''));
    }
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Binance returned an invalid candle payload');

    const candles = rows.map(row => ({
      t: Math.floor(Number(row && row[0]) / 1000),
      o: Number(row && row[1]),
      h: Number(row && row[2]),
      l: Number(row && row[3]),
      c: Number(row && row[4]),
      v: Number(row && row[5])
    })).filter(bar =>
      [bar.t, bar.o, bar.h, bar.l, bar.c, bar.v].every(Number.isFinite) &&
      bar.t > 0 && bar.c > 0 && bar.h >= Math.max(bar.o, bar.c, bar.l) &&
      bar.l <= Math.min(bar.o, bar.c)
    ).sort((a, b) => a.t - b.t);

    if (candles.length < 60) throw new Error('Binance returned fewer than 60 valid OHLCV candles');
    return res.status(200).json({
      ok: true,
      symbol,
      interval,
      count: candles.length,
      source: 'Binance Spot OHLCV',
      freshness: 'live',
      fetchedAt: new Date().toISOString(),
      lastCandleAt: new Date(candles[candles.length - 1].t * 1000).toISOString(),
      candles
    });
  } catch (error) {
    const message = error && error.name === 'AbortError'
      ? 'Binance candle request timed out'
      : String(error && error.message || error);
    return res.status(502).json({ ok: false, symbol, interval, error: message });
  } finally {
    clearTimeout(timeout);
  }
};