(function () {
  'use strict';

  const HUB_KEY = '__CECIL_STREAM__';
  if (window[HUB_KEY] && window[HUB_KEY].version) return;

  const subscribers = new Set();
  const lastBySymbol = new Map();
  const symbolNames = {
    xau: 'XAUUSD', btc: 'BTCUSDT', eth: 'ETHUSDT', bnb: 'BNBUSDT',
    sol: 'SOLUSDT', xrp: 'XRPUSDT', ada: 'ADAUSDT', doge: 'DOGEUSDT',
    link: 'LINKUSDT', avax: 'AVAXUSDT', ltc: 'LTCUSDT', dot: 'DOTUSDT',
    trx: 'TRXUSDT', sui: 'SUIUSDT', near: 'NEARUSDT'
  };
  let sequence = 0;
  let eventCount = 0;
  let boundToLive = false;
  let statusTimer = null;

  function normalizeSymbol(value) {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return '';
    if (raw === 'xauusd' || raw === 'xau/usd' || raw === 'gold') return 'xau';
    if (raw.endsWith('usdt')) return raw.slice(0, -4);
    return raw.replace(/\/.*$/, '');
  }

  function activeSymbol() {
    const live = window.__LIVE;
    let state = null;
    try {
      if (typeof window.__CECIL_CHART_STATE__ === 'function') state = window.__CECIL_CHART_STATE__();
    } catch (_) {}
    return normalizeSymbol((state && state.sym) || (live && live.sym) || 'xau');
  }

  function publish(input) {
    if (!input) return null;
    const symbol = normalizeSymbol(input.symbol);
    const price = Number(input.price);
    if (!symbol || !Number.isFinite(price) || price <= 0) return null;

    const receivedAt = Date.now();
    const sourceTime = Number(input.timestamp);
    const timestamp = Number.isFinite(sourceTime) && sourceTime > 0
      ? (sourceTime < 100000000000 ? sourceTime * 1000 : sourceTime)
      : receivedAt;
    const event = Object.freeze({
      type: input.freshness === 'snapshot' ? 'quote' : 'tick',
      symbol: symbol,
      pair: symbolNames[symbol] || String(input.pair || symbol.toUpperCase()),
      price: price,
      timestamp: timestamp,
      receivedAt: receivedAt,
      sequence: ++sequence,
      source: String(input.source || 'Cecil live market pipeline'),
      channel: String(input.channel || 'price'),
      freshness: input.freshness === 'snapshot' ? 'snapshot' : 'live',
      size: Number.isFinite(Number(input.size)) && input.size != null ? Number(input.size) : null,
      lagMs: Math.max(0, receivedAt - timestamp)
    });

    lastBySymbol.set(symbol, event);
    eventCount += 1;

    window.__SATI_LIVE_QUOTES__ = window.__SATI_LIVE_QUOTES__ || Object.create(null);
    window.__SATI_LIVE_QUOTES__[symbol] = event;
    window.__SATI_LIVE_PRICE__ = event;

    subscribers.forEach(function (subscriber) {
      if (subscriber.symbols && !subscriber.symbols.has(symbol)) return;
      try { subscriber.callback(event); } catch (error) {
        if (window.console && console.warn) console.warn('[CecilStream] subscriber failed', error);
      }
    });

    try {
      window.dispatchEvent(new CustomEvent('cecil:market-tick', { detail: event }));
    } catch (_) {}
    return event;
  }

  function subscribe(callback, options) {
    if (typeof callback !== 'function') throw new TypeError('A stream subscriber callback is required');
    const opts = options || {};
    const symbols = Array.isArray(opts.symbols)
      ? new Set(opts.symbols.map(normalizeSymbol).filter(Boolean)) : null;
    const subscriber = { callback: callback, symbols: symbols };
    subscribers.add(subscriber);

    if (opts.immediate !== false) {
      Array.from(lastBySymbol.values())
        .filter(function (event) { return !symbols || symbols.has(event.symbol); })
        .sort(function (a, b) { return a.receivedAt - b.receivedAt; })
        .forEach(function (event) {
          try { callback(event); } catch (_) {}
        });
    }
    return function unsubscribe() { subscribers.delete(subscriber); };
  }

  function latest(symbol) {
    return lastBySymbol.get(normalizeSymbol(symbol)) || null;
  }

  function snapshot() {
    const out = Object.create(null);
    lastBySymbol.forEach(function (event, symbol) { out[symbol] = event; });
    return out;
  }

  function status() {
    const live = window.__LIVE;
    const symbol = activeSymbol();
    const last = latest(symbol);
    const ageMs = last ? Math.max(0, Date.now() - last.receivedAt) : null;
    let phase = 'waiting';
    if (document.hidden) phase = 'paused';
    else if (ageMs == null) phase = 'connecting';
    else if (ageMs <= (symbol === 'xau' ? 3000 : 2500)) phase = 'live';
    else if (ageMs <= 8000) phase = 'delayed';
    else phase = 'stale';

    return {
      phase: phase,
      symbol: symbol,
      pair: symbolNames[symbol] || symbol.toUpperCase(),
      price: last ? last.price : null,
      source: last ? last.source : null,
      lastUpdateAt: last ? last.receivedAt : null,
      ageMs: ageMs,
      eventCount: eventCount,
      subscribers: subscribers.size,
      transport: symbol === 'xau' ? (live && live.wsOk ? 'Binance USD-M TradFi WebSocket' : 'Gold API spot fallback') :
        (live && live.wsOk ? 'Existing exchange WebSocket' : 'Existing quote fallback')
    };
  }

  const api = Object.freeze({
    version: '1.0.1',
    publish: publish,
    subscribe: subscribe,
    latest: latest,
    snapshot: snapshot,
    status: status,
    get subscriberCount() { return subscribers.size; },
    get eventCount() { return eventCount; }
  });
  window[HUB_KEY] = api;
  window.CecilStream = api;

  function addStatusPill() {
    const topbar = document.querySelector('.topbar');
    if (topbar && !document.getElementById('cecilStreamStatus')) {
      const pill = document.createElement('span');
      pill.id = 'cecilStreamStatus';
      pill.setAttribute('role', 'status');
      pill.setAttribute('aria-live', 'polite');
      pill.textContent = '◉ البث المركزي · جارٍ الاتصال';
      const anchor = document.getElementById('tfs');
      topbar.insertBefore(pill, anchor && anchor.parentNode === topbar ? anchor : null);
    }

    const satiStatus = document.getElementById('satiTopStatus');
    if (satiStatus && !document.getElementById('satiStreamQuote')) {
      const quote = document.createElement('span');
      quote.id = 'satiStreamQuote';
      quote.textContent = 'السعر المباشر: بانتظار السوق';
      satiStatus.insertAdjacentElement('afterend', quote);
    }
  }

  function renderStatus() {
    addStatusPill();
    const pill = document.getElementById('cecilStreamStatus');
    if (!pill) return;
    const info = status();
    const labels = {
      live: 'مباشر',
      delayed: 'متأخر',
      stale: 'منقطع',
      connecting: 'جارٍ الاتصال',
      waiting: 'بانتظار السعر',
      paused: 'متوقف بالخلفية'
    };
    pill.dataset.state = info.phase;
    pill.textContent = '◉ بث مركزي · ' + info.pair + ' · ' + (labels[info.phase] || info.phase);
    pill.title = info.source
      ? info.source + ' · ' + (info.ageMs == null ? '—' : Math.round(info.ageMs) + 'ms') +
        ' · ' + info.eventCount + ' تحديث · ' + info.subscribers + ' مشترك'
      : 'توزيع داخلي لتحديثات محرك السوق الحالي';

    const quote = document.getElementById('satiStreamQuote');
    if (quote) {
      const current = latest(info.symbol);
      quote.textContent = current
        ? 'السعر المباشر ' + info.pair + ': ' +
          current.price.toLocaleString('en-US', { maximumFractionDigits: info.symbol === 'xau' ? 2 : 6 }) +
          (current.freshness === 'snapshot' ? ' · لقطة سعر' : ' · بث حي')
        : 'السعر المباشر: بانتظار السوق';
      quote.dataset.state = info.phase;
      quote.title = current ? current.source + ' · آخر تحديث ' + new Date(current.receivedAt).toLocaleTimeString() : '';
    }
  }

  function bindLive() {
    const live = window.__LIVE;
    if (!live || boundToLive || typeof live.onTick !== 'function') return false;
    boundToLive = true;

    const originalOnTick = live.onTick;
    live.onTick = function (symbol, rawPrice, timestamp, size) {
      const beforeTick = this.lastTick;
      const beforePrice = this.price;
      const beforeEventCount = eventCount;
      const result = originalOnTick.apply(this, arguments);
      const accepted = this.lastTick !== beforeTick || this.price !== beforePrice;
      // The terminal's onTick already publishes when the shared API is present.
      // Publish here only as a compatibility fallback, never twice for one tick.
      if (accepted && eventCount === beforeEventCount && !this.stale?.[symbol] && Number.isFinite(Number(this.price)) && Number(this.price) > 0) {
        const normalized = normalizeSymbol(symbol);
        publish({
          symbol: normalized,
          price: this.price,
          timestamp: timestamp,
          size: size,
          channel: normalized === 'xau' ? 'quote' : 'price',
          freshness: 'live',
          source: normalized === 'xau'
            ? (this.wsOk ? 'Binance USD-M TradFi XAUUSDT WebSocket' : 'Gold API spot quote fallback')
            : (this.wsOk ? 'Existing exchange stream' : 'Existing exchange quote fallback')
        });
      }
      return result;
    };

    if (typeof live.fetchPrice === 'function') {
      const originalFetchPrice = live.fetchPrice;
      live.fetchPrice = async function (symbol) {
        const price = await originalFetchPrice.apply(this, arguments);
        if (normalizeSymbol(symbol) !== normalizeSymbol(this.sym) &&
            !this.stale?.[symbol] && Number.isFinite(Number(price)) && Number(price) > 0) {
          const normalized = normalizeSymbol(symbol);
          publish({
            symbol: normalized,
            price: Number(price) + Number(this.offset && this.offset[symbol] || 0),
            timestamp: Date.now(),
            channel: 'quote',
            freshness: 'snapshot',
            source: (this.srcName && this.srcName[symbol]) || 'Existing market quote fallback'
          });
        }
        return price;
      };
    }
    return true;
  }

  const style = document.createElement('style');
  style.textContent = [
    '#cecilStreamStatus{display:inline-flex;align-items:center;white-space:nowrap;margin-inline:6px;padding:5px 9px;border:1px solid #31545a;border-radius:999px;background:#0e2025;color:#b8dfe0;font-family:inherit;font-size:10px;font-weight:700;line-height:1.3}',
    '#cecilStreamStatus[data-state="live"]{border-color:#286a50;color:#7ce2b0}',
    '#cecilStreamStatus[data-state="delayed"]{border-color:#80652d;color:#f0ce83}',
    '#cecilStreamStatus[data-state="stale"]{border-color:#713d48;color:#ff9ba5}',
    '#satiStreamQuote{display:inline-flex;align-items:center;margin-inline:7px;padding:5px 8px;border:1px solid #31545a;border-radius:8px;color:#b8dfe0;font-size:11px;font-weight:700;direction:ltr}',
    '#satiStreamQuote[data-state="live"]{color:#7ce2b0}',
    '#satiStreamQuote[data-state="delayed"],#satiStreamQuote[data-state="stale"]{color:#f0ce83}',
    '@media(max-width:700px){#cecilStreamStatus{font-size:9px;padding:4px 6px;margin-inline:2px}#satiStreamQuote{font-size:10px;margin-inline:2px}}'
  ].join('');
  document.head.appendChild(style);

  function start() {
    bindLive();
    addStatusPill();
    renderStatus();
    if (!statusTimer) statusTimer = setInterval(renderStatus, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
  document.addEventListener('visibilitychange', renderStatus);
  window.addEventListener('cecil:market-tick', renderStatus);
})();