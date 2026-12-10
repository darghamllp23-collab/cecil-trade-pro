/* Cecil Trade Pro — Sati signals on TradingView Lightweight Charts
 * TradingView Lightweight Charts 5.3.0 (Apache-2.0); attribution is shown in the panel.
 * Uses the platform's existing OHLC providers and Sati strategy engine. No data-source changes.
 */
(function () {
  'use strict';

  const $ = (selector, root) => (root || document).querySelector(selector);
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const fmt = value => Number.isFinite(Number(value))
    ? Number(value).toLocaleString('en-US', { maximumFractionDigits: 6 })
    : '—';

  const state = {
    open: false, chart: null, candles: null, markers: null,
    activeKey: '', pendingKey: '', symbol: '', timeframe: '',
    selectedSymbol: '', selectedTimeframe: '', selectionListenersBound: false,
    bars: [], strategyResults: [], priceLines: [],
    showSignals: true, showLevels: true,
    statusPoll: null, dataPoll: null, requestId: 0,
    libraryPromise: null, resizeObserver: null
  };

  function terminal() { return window.__SATI_TERMINAL__ || null; }

  function currentSelection() {
    const api = terminal();
    if (!api || typeof api.getBars !== 'function') {
      throw new Error('واجهة بيانات الساطي غير جاهزة. أغلق النافذة وافتحها مجدداً.');
    }
    let chartState = null;
    try {
      if (typeof window.__CECIL_CHART_STATE__ === 'function') chartState = window.__CECIL_CHART_STATE__();
    } catch (_) {}
    const visibleSymbol = $('#symBar .symbtn.on')?.dataset.sym;
    const apiSymbol = typeof api.currentSym === 'function' ? api.currentSym() : '';
    const symbol = String(state.selectedSymbol || chartState?.sym || visibleSymbol || apiSymbol || 'xau').toLowerCase();
    const visibleTimeframe = $('#tfs .tbtn.on')?.dataset.tf;
    const apiTimeframe = apiSymbol === symbol && typeof api.currentTf === 'function'
      ? api.currentTf() : '';
    const allowed = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
    const candidate = String(state.selectedTimeframe || chartState?.tf || visibleTimeframe || apiTimeframe || '15m');
    const timeframe = allowed.includes(candidate) ? candidate : '15m';
    return { symbol, timeframe, key: symbol + '|' + timeframe };
  }

  function bindSelectionListeners() {
    if (state.selectionListenersBound) return;
    const symbols = $('#symBar');
    const frames = $('#tfs');
    if (symbols) symbols.addEventListener('click', event => {
      const button = event.target.closest('.symbtn[data-sym]');
      if (!button) return;
      state.selectedSymbol = String(button.dataset.sym || '').toLowerCase();
      if (state.open) refreshData(true);
    });
    if (frames) frames.addEventListener('click', event => {
      const button = event.target.closest('.tbtn[data-tf]');
      if (!button) return;
      state.selectedTimeframe = String(button.dataset.tf || '');
      if (state.open) refreshData(true);
    });
    state.selectionListenersBound = true;
  }

  function setStatus(message, kind) {
    const el = $('#satiTvStatus');
    if (!el) return;
    el.textContent = message;
    el.dataset.state = kind || 'neutral';
  }

  function injectStyles() {
    if ($('#satiTvStyles')) return;
    const style = document.createElement('style');
    style.id = 'satiTvStyles';
    style.textContent = [
      '.sati-tv-layer{position:absolute;inset:0;z-index:80;display:none;flex-direction:column;min-height:0;background:#08111a;color:#e6eef5;font-family:inherit}',
      'body.light .sati-tv-layer{background:#fff;color:#17212b}',
      '.sati-tv-layer.on{display:flex}',
      '.sati-tv-head{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:9px 12px;border-bottom:1px solid #263b49;background:#101d28;min-height:48px}',
      'body.light .sati-tv-head{background:#f4f7fa;border-color:#d7e0e8}',
      '.sati-tv-brand{font-size:13px;font-weight:800;white-space:nowrap}',
      '.sati-tv-brand em{font-style:normal;color:#e8b64c}',
      '.sati-tv-meta{font-size:11px;color:#91a8b8}',
      '.sati-tv-grow{flex:1}',
      '.sati-tv-action{border:1px solid #365363;background:#152936;color:#dcedf5;padding:6px 9px;border-radius:8px;font-size:11px;cursor:pointer}',
      '.sati-tv-action[aria-pressed="false"]{opacity:.55}',
      'body.light .sati-tv-action{background:#fff;color:#283845;border-color:#c8d4de}',
      '#satiTvChart{flex:1;min-height:180px;width:100%;position:relative}',
      '#satiTvChart canvas{touch-action:pan-y}',
      '.sati-tv-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 11px;border-top:1px solid #243744;font-size:10px;color:#91a8b8}',
      '#satiTvStatus[data-state="good"]{color:#72d9a7}',
      '#satiTvStatus[data-state="bad"]{color:#ff9aa2}',
      '.sati-tv-results{display:flex;gap:7px;overflow-x:auto;padding:8px 10px;border-top:1px solid #243744;max-height:120px;scrollbar-width:thin}',
      '.sati-tv-result{flex:0 0 180px;min-width:0;border:1px solid #2a414f;border-radius:9px;padding:7px 9px;background:#101e29;font-size:11px}',
      'body.light .sati-tv-result{background:#f7f9fb;border-color:#d9e2e8}',
      '.sati-tv-result b{display:block;font-size:12px;margin-bottom:4px}',
      '.sati-tv-result p{margin:3px 0;color:#9eb2bf;line-height:1.45;white-space:normal}',
      '.sati-tv-buy{color:#62d7a2}.sati-tv-sell{color:#ff8d98}.sati-tv-wait{color:#e5c27d}',
      '.sati-tv-attribution{color:#8da5b4}',
      '.sati-tv-attribution a{color:#8fcce0;text-decoration:underline}',
      '@media(max-width:650px){.sati-tv-head{gap:6px;padding:7px}.sati-tv-brand{font-size:11px}.sati-tv-meta{font-size:10px}.sati-tv-action{padding:6px 7px;font-size:10px}#satiTvChart{min-height:230px}.sati-tv-result{flex-basis:155px}.sati-tv-foot{font-size:9px}}'
    ].join('');
    document.head.appendChild(style);
  }

  function buildPanel() {
    const host = $('#host');
    const button = $('#btnTV');
    if (!host || !button || $('#satiTvLayer')) return !!$('#satiTvLayer');

    injectStyles();
    const layer = document.createElement('section');
    layer.id = 'satiTvLayer';
    layer.className = 'sati-tv-layer';
    layer.setAttribute('aria-label', 'TradingView Lightweight Charts مع إشارات الساطي');
    layer.innerHTML = [
      '<header class="sati-tv-head">',
      '<span class="sati-tv-brand"><em>TradingView</em> Lightweight · إشارات الساطي</span>',
      '<span id="satiTvPair" class="sati-tv-meta">—</span>',
      '<span id="satiTvFrame" class="sati-tv-meta">—</span>',
      '<span class="sati-tv-grow"></span>',
      '<button id="satiTvSignals" class="sati-tv-action" type="button" aria-pressed="true">إشارات الساطي: ظاهرة</button>',
      '<button id="satiTvLevels" class="sati-tv-action" type="button" aria-pressed="true">السيولة: ظاهرة</button>',
      '<button id="satiTvRefresh" class="sati-tv-action" type="button">↻ تحديث</button>',
      '</header>',
      '<div id="satiTvChart" role="img" aria-label="شارت شموع تفاعلي مع إشارات شراء وبيع"></div>',
      '<div id="satiTvResults" class="sati-tv-results"></div>',
      '<footer class="sati-tv-foot">',
      '<span id="satiTvStatus" data-state="neutral">تحميل محرك الشارت…</span>',
      '<span class="sati-tv-attribution">TradingView Lightweight Charts™ Copyright © 2025 TradingView, Inc. · <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a></span>',
      '</footer>'
    ].join('');
    host.appendChild(layer);

    $('#satiTvSignals').addEventListener('click', event => {
      state.showSignals = !state.showSignals;
      event.currentTarget.setAttribute('aria-pressed', String(state.showSignals));
      event.currentTarget.textContent = 'إشارات الساطي: ' + (state.showSignals ? 'ظاهرة' : 'مخفية');
      renderOverlays();
    });
    $('#satiTvLevels').addEventListener('click', event => {
      state.showLevels = !state.showLevels;
      event.currentTarget.setAttribute('aria-pressed', String(state.showLevels));
      event.currentTarget.textContent = 'السيولة: ' + (state.showLevels ? 'ظاهرة' : 'مخفية');
      renderOverlays();
    });
    $('#satiTvRefresh').addEventListener('click', () => refreshData(true));
    return true;
  }

  function loadLibrary() {
    if (window.LightweightCharts) return Promise.resolve(window.LightweightCharts);
    if (state.libraryPromise) return state.libraryPromise;
    state.libraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/lightweight-charts@5.3.0/dist/lightweight-charts.standalone.production.js';
      script.async = true;
      script.onload = () => window.LightweightCharts
        ? resolve(window.LightweightCharts)
        : reject(new Error('تم تحميل مكتبة الشارت دون واجهتها البرمجية.'));
      script.onerror = () => reject(new Error('تعذر تحميل مكتبة الشارت. تحقق من اتصال الإنترنت.'));
      document.head.appendChild(script);
    });
    return state.libraryPromise;
  }

  function createChart() {
    if (state.chart) return;
    const L = window.LightweightCharts;
    const container = $('#satiTvChart');
    if (!L || !container) throw new Error('محرك TradingView Lightweight غير متاح.');
    const light = document.body.classList.contains('light');
    state.chart = L.createChart(container, {
      autoSize: true,
      layout: {
        background: { type: L.ColorType ? L.ColorType.Solid : 'solid', color: light ? '#ffffff' : '#08111a' },
        textColor: light ? '#263746' : '#b6c7d3',
        attributionLogo: true,
        fontFamily: 'Arial, sans-serif',
        fontSize: 11
      },
      grid: {
        vertLines: { color: light ? '#edf1f4' : '#142531' },
        horzLines: { color: light ? '#edf1f4' : '#142531' }
      },
      rightPriceScale: { borderColor: light ? '#d7e0e8' : '#304653', scaleMargins: { top: 0.10, bottom: 0.12 } },
      timeScale: { borderColor: light ? '#d7e0e8' : '#304653', timeVisible: true, secondsVisible: false, rightOffset: 5 },
      crosshair: { mode: L.CrosshairMode ? L.CrosshairMode.Normal : 0 },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true }
    });
    state.candles = state.chart.addSeries(L.CandlestickSeries, {
      upColor: '#20b783', downColor: '#ed5e68',
      borderUpColor: '#20b783', borderDownColor: '#ed5e68',
      wickUpColor: '#20b783', wickDownColor: '#ed5e68',
      priceLineVisible: true, lastValueVisible: true
    });
    if (typeof L.createSeriesMarkers === 'function') {
      state.markers = L.createSeriesMarkers(state.candles, []);
    }
    if (window.ResizeObserver) {
      state.resizeObserver = new ResizeObserver(() => {
        if (state.chart && state.open && !state.chart.__satiFitted) state.chart.timeScale().fitContent();
      });
      state.resizeObserver.observe(container);
    }
  }

  function calcSwingLevels(bars) {
    const highs = [], lows = [];
    const start = Math.max(3, bars.length - 150);
    for (let i = start; i < bars.length - 3; i++) {
      let isHigh = true, isLow = true;
      for (let j = 1; j <= 3; j++) {
        if (bars[i].h <= bars[i - j].h || bars[i].h < bars[i + j].h) isHigh = false;
        if (bars[i].l >= bars[i - j].l || bars[i].l > bars[i + j].l) isLow = false;
      }
      if (isHigh) highs.push({ time: bars[i].t, price: bars[i].h });
      if (isLow) lows.push({ time: bars[i].t, price: bars[i].l });
    }
    return { high: highs.length ? highs[highs.length - 1] : null, low: lows.length ? lows[lows.length - 1] : null };
  }

  function removePriceLines() {
    if (!state.candles) return;
    state.priceLines.forEach(line => {
      try { state.candles.removePriceLine(line); } catch (_) {}
    });
    state.priceLines = [];
  }

  function renderOverlays() {
    if (!state.candles || !state.bars.length) return;
    const L = window.LightweightCharts;
    const last = state.bars[state.bars.length - 1];
    const markers = [];

    if (state.showSignals) {
      state.strategyResults.forEach(result => {
        if (!result || !result.valid || !['BUY', 'SELL'].includes(result.signal)) return;
        const def = (window.__SATI_STRATEGY_ENGINE__?.definitions || []).find(x => x.id === result.id);
        const isBuy = result.signal === 'BUY';
        markers.push({
          time: last.t,
          position: isBuy ? 'belowBar' : 'aboveBar',
          color: isBuy ? '#1fca8d' : '#ff6574',
          shape: isBuy ? 'arrowUp' : 'arrowDown',
          text: (isBuy ? 'شراء · ' : 'بيع · ') + (def ? def.name : result.id)
        });
      });
    }
    if (state.markers) state.markers.setMarkers(markers);

    removePriceLines();
    if (!state.showLevels) return;

    const swings = calcSwingLevels(state.bars);
    const lineStyle = L.LineStyle ? L.LineStyle.Dashed : 2;
    if (swings.high) state.priceLines.push(state.candles.createPriceLine({
      price: swings.high.price, color: '#d99b51', lineWidth: 1, lineStyle,
      axisLabelVisible: true, title: 'قمة / سيولة'
    }));
    if (swings.low) state.priceLines.push(state.candles.createPriceLine({
      price: swings.low.price, color: '#56a9cf', lineWidth: 1, lineStyle,
      axisLabelVisible: true, title: 'قاع / سيولة'
    }));

    const best = state.strategyResults.find(x => x && x.valid && ['BUY', 'SELL'].includes(x.signal));
    if (best) {
      state.priceLines.push(state.candles.createPriceLine({
        price: best.entry, color: '#e6c15e', lineWidth: 2,
        axisLabelVisible: true, title: 'دخول ' + best.signal
      }));
      state.priceLines.push(state.candles.createPriceLine({
        price: best.stop, color: '#ed6571', lineWidth: 1, lineStyle,
        axisLabelVisible: true, title: 'وقف الخسارة'
      }));
      state.priceLines.push(state.candles.createPriceLine({
        price: best.target, color: '#25bd88', lineWidth: 1, lineStyle,
        axisLabelVisible: true, title: 'الهدف'
      }));
    }
  }

  function renderCards() {
    const host = $('#satiTvResults');
    if (!host) return;
    const defs = window.__SATI_STRATEGY_ENGINE__?.definitions || [];
    host.innerHTML = state.strategyResults.map(result => {
      const def = defs.find(x => x.id === result.id);
      const name = def ? def.name : result.id;
      const signalClass = result.signal === 'BUY' ? 'sati-tv-buy'
        : result.signal === 'SELL' ? 'sati-tv-sell' : 'sati-tv-wait';
      const signalLabel = result.signal === 'BUY' ? 'شراء'
        : result.signal === 'SELL' ? 'بيع' : 'انتظار';
      const levels = result.signal === 'WAIT' ? 'لا توجد صفقة مؤكدة'
        : 'دخول ' + fmt(result.entry) + ' · وقف ' + fmt(result.stop) + ' · هدف ' + fmt(result.target);
      const reasons = (result.reasons || []).slice(0, 2).map(esc).join(' · ');
      return '<article class="sati-tv-result"><b>' + esc(name) + ' <span class="' + signalClass + '">' + signalLabel + '</span></b><p>' + esc(levels) + '</p><p>' + reasons + '</p></article>';
    }).join('') || '<article class="sati-tv-result">لا توجد نتائج تحليل بعد.</article>';
  }

  async function fetchCryptoFallback(symbol, timeframe) {
    const pairs = {
      btc:'BTCUSDT', eth:'ETHUSDT', bnb:'BNBUSDT', sol:'SOLUSDT',
      xrp:'XRPUSDT', ada:'ADAUSDT', doge:'DOGEUSDT', link:'LINKUSDT',
      avax:'AVAXUSDT', ltc:'LTCUSDT', dot:'DOTUSDT', trx:'TRXUSDT',
      sui:'SUIUSDT', near:'NEARUSDT'
    };
    const pair = pairs[symbol];
    if (!pair) throw new Error('هذا الزوج غير مدعوم في مصدر شموع Binance الاحتياطي.');
    const response = await fetch('/api/crypto-candles?symbol=' + encodeURIComponent(pair) + '&interval=' + encodeURIComponent(timeframe) + '&limit=500', {
      cache: 'no-store', headers: { accept: 'application/json' }
    });
    let payload;
    try { payload = await response.json(); }
    catch (_) { throw new Error('استجابة مصدر شموع Binance ليست JSON صالحاً.'); }
    if (!response.ok || !payload || payload.ok !== true || !Array.isArray(payload.candles)) {
      throw new Error((payload && payload.error) || 'تعذر تحميل شموع ' + pair + ' من Binance.');
    }
    const intervals = { '1m':60, '5m':300, '15m':900, '30m':1800, '1h':3600, '4h':14400, '1d':86400 };
    const seconds = intervals[timeframe];
    const now = Math.floor(Date.now() / 1000);
    const bars = payload.candles.map(row => ({
      t:Number(row.t), o:Number(row.o), h:Number(row.h), l:Number(row.l),
      c:Number(row.c), v:Number(row.v || 0)
    })).filter(bar =>
      [bar.t,bar.o,bar.h,bar.l,bar.c,bar.v].every(Number.isFinite) &&
      bar.c > 0 && bar.h >= Math.max(bar.o,bar.c,bar.l) &&
      bar.l <= Math.min(bar.o,bar.c) && bar.t + seconds <= now
    ).sort((a,b)=>a.t-b.t);
    if (bars.length < 60) throw new Error('شموع ' + pair + ' المغلقة أقل من 60 شمعة.');
    return bars;
  }

  async function refreshData(forceFit) {
    if (!state.open) return;
    let selection;
    try { selection = currentSelection(); }
    catch (error) { setStatus(error.message, 'bad'); return; }
    if (state.pendingKey === selection.key) return;

    const requestId = ++state.requestId;
    state.pendingKey = selection.key;
    const changed = selection.key !== state.activeKey;
    state.symbol = selection.symbol;
    state.timeframe = selection.timeframe;
    $('#satiTvPair').textContent = (terminal()?.NAMES?.[selection.symbol] || selection.symbol.toUpperCase()) + ' · ' + selection.symbol.toUpperCase();
    $('#satiTvFrame').textContent = selection.timeframe;
    setStatus('تحميل شموع ' + selection.symbol.toUpperCase() + ' · ' + selection.timeframe + '…');

    try {
      const api = terminal();
      let loadedTimeframe = selection.timeframe;
      let bars;
      let usedCryptoFallback = false;
      try {
        bars = await api.getBars(selection.symbol, loadedTimeframe, true);
        if (!Array.isArray(bars) || bars.length < 30) throw new Error('عدد الشموع غير كافٍ لرسم الشارت والتحليل.');
      } catch (primaryError) {
        if (selection.symbol === 'xau') {
          // Keep the existing XAUUSD native spot source untouched.
          if (loadedTimeframe === '15m') throw primaryError;
          loadedTimeframe = '15m';
          setStatus('الفريم المحدد غير متاح للذهب الآن؛ إعادة المحاولة على 15m…');
          bars = await api.getBars(selection.symbol, loadedTimeframe, true);
          if (!Array.isArray(bars) || bars.length < 30) throw new Error('بيانات الذهب لا تحتوي عدداً كافياً من الشموع المغلقة.');
        } else {
          // Some deployments can render the terminal without initializing the legacy
          // window.__LIVE bundle. Use the existing Binance Spot OHLCV provider instead.
          setStatus('محرك الشموع الداخلي غير جاهز؛ تحميل شموع ' + selection.symbol.toUpperCase() + ' من Binance…');
          try {
            bars = await fetchCryptoFallback(selection.symbol, loadedTimeframe);
            usedCryptoFallback = true;
          } catch (fallbackError) {
            throw new Error('فشل محرك الشموع: ' + primaryError.message + ' · مصدر Binance: ' + fallbackError.message);
          }
        }
      }
      if (!state.open || requestId !== state.requestId) return;
      state.bars = bars.filter(x => [x.t, x.o, x.h, x.l, x.c].every(Number.isFinite) && x.c > 0 && x.h >= x.l);
      if (state.bars.length < 30) throw new Error('لم تصل شموع OHLC صالحة كافية من مصدر السوق.');
      state.activeKey = selection.key;
      state.timeframe = loadedTimeframe;
      $('#satiTvFrame').textContent = loadedTimeframe;

      state.candles.setData(state.bars.map(bar => ({
        time: bar.t, open: bar.o, high: bar.h, low: bar.l, close: bar.c
      })));

      const engine = window.__SATI_STRATEGY_ENGINE__;
      state.strategyResults = engine && typeof engine.analyze === 'function'
        ? engine.definitions.map(def => {
            try { return engine.analyze(def.id, state.bars); }
            catch (error) { return { id: def.id, signal: 'WAIT', valid: false, reasons: [error.message] }; }
          })
        : [];
      renderOverlays();
      renderCards();

      if (changed || forceFit || !state.chart.__satiFitted) {
        state.chart.timeScale().fitContent();
        state.chart.__satiFitted = true;
      }
      const actions = state.strategyResults.filter(x => x.valid && ['BUY', 'SELL'].includes(x.signal));
      setStatus(
        'تم تحليل ' + state.bars.length + ' شمعة مغلقة · ' + state.strategyResults.length +
        ' استراتيجيات مستقلة · ' + actions.length + ' إشارات قابلة للعرض' +
        (loadedTimeframe !== selection.timeframe ? ' · فريم الذهب البديل 15m' : '') +
        (usedCryptoFallback ? ' · Binance Spot OHLCV' : ''),
        'good'
      );
    } catch (error) {
      if (!state.open || requestId !== state.requestId) return;
      setStatus(error.message || 'تعذر تحديث الشارت.', 'bad');
    } finally {
      if (state.pendingKey === selection.key) state.pendingKey = '';
    }
  }

  async function start() {
    if (!buildPanel()) return;
    bindSelectionListeners();
    state.open = true;
    const oldWidget = $('.tv-layer');
    if (oldWidget) oldWidget.classList.remove('on');
    $('#satiTvLayer').classList.add('on');
    $('#btnTV')?.classList.add('on');

    try {
      setStatus('تحميل مكتبة TradingView Lightweight Charts…');
      await loadLibrary();
      if (!state.open) return;
      createChart();
      await refreshData(true);
      clearInterval(state.statusPoll);
      clearInterval(state.dataPoll);
      state.statusPoll = setInterval(() => {
        if (!state.open) return;
        try {
          const selection = currentSelection();
          if (selection.key !== state.activeKey) refreshData(true);
        } catch (_) {}
      }, 1200);
      state.dataPoll = setInterval(() => refreshData(false), 30000);
      if (state.chart) state.chart.timeScale().fitContent();
    } catch (error) {
      setStatus(error.message || 'تعذر تهيئة محرك الشارت.', 'bad');
    }
  }

  function stop() {
    state.open = false;
    state.requestId++;
    clearInterval(state.statusPoll);
    clearInterval(state.dataPoll);
    state.pendingKey = '';
    state.selectedSymbol = '';
    state.selectedTimeframe = '';
    $('#satiTvLayer')?.classList.remove('on');
    $('#btnTV')?.classList.remove('on');
  }

  function boot() {
    const button = $('#btnTV');
    if (!button || button.__satiTvBound) return;
    button.__satiTvBound = true;
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (state.open) stop();
      else start();
    }, true);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();

  window.__CECIL_SATI_TRADINGVIEW__ = {
    open: start, close: stop, refresh: () => refreshData(true),
    get state() {
      return {
        open: state.open, symbol: state.symbol, timeframe: state.timeframe,
        candles: state.bars.length,
        signals: state.strategyResults.filter(x => x.valid && ['BUY', 'SELL'].includes(x.signal)).length
      };
    }
  };

  // Sati orbital identity: self-contained visual layer; trading logic and market feeds stay untouched.
  function mountSatiOrbit() {
    const byId = id => document.getElementById(id);
    const dockButton = byId('satiOpen');
    const aiPane = document.querySelector('#satiContent [data-pane="ai"]');
    const headerMark = document.querySelector('#satiHead > span');
    if (!dockButton || !aiPane || byId('satiOrbitHero')) return;

    const style = document.createElement('style');
    style.id = 'satiOrbitStyles';
    style.textContent = [
      '#satiOpen{display:flex;align-items:center;gap:10px;min-height:56px;min-width:184px;text-align:right}',
      '.sati-dock-mark{position:relative;display:block;flex:0 0 34px;width:34px;height:34px;overflow:visible}',
      '.sati-dock-moon{position:absolute;inset:6px;border-radius:50%;background:radial-gradient(circle at 30% 28%,#fff4ca 0 8%,transparent 9%),radial-gradient(circle at 68% 64%,#596e83 0 10%,transparent 11%),radial-gradient(circle at 38% 72%,#788b9e 0 7%,transparent 8%),radial-gradient(circle at 35% 30%,#f4e5c0 0,#a9bac7 42%,#536b80 72%,#172a3a 100%);box-shadow:0 0 10px #a5dff5aa,0 0 20px #6ecde855}',
      '.sati-dock-planet{position:absolute;right:0;top:2px;width:7px;height:7px;border-radius:50%;background:#73e6da;box-shadow:0 0 9px #73e6da}',
      '.sati-dock-wave{position:absolute;inset:0;border:1px solid #8ce9e6;border-radius:50%;animation:satiDockPulse 2.8s ease-out infinite}',
      '@keyframes satiDockPulse{0%{transform:scale(.58);opacity:.85}100%{transform:scale(1.55);opacity:0}}',
      '.sati-dock-label{white-space:nowrap}',
      '.sati-head-mark{position:relative!important;display:inline-grid!important;place-items:center;width:34px;height:34px;flex:0 0 34px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f5e8c9,#6c8297 65%,#142637);box-shadow:0 0 15px #64d8d477;font-size:0!important}',
      '.sati-head-mark:before{content:"";position:absolute;inset:-5px;border:1px solid #6bd9d588;border-radius:50%;animation:satiDockPulse 3s ease-out infinite}',
      '.sati-head-mark:after{content:"";position:absolute;right:-3px;top:1px;width:7px;height:7px;border-radius:50%;background:#79e3d8;box-shadow:0 0 8px #79e3d8}',
      '.sati-orbit-hero{position:relative;display:grid;grid-template-columns:minmax(220px,.95fr) minmax(0,1.05fr);align-items:center;gap:12px;min-height:204px;margin:0 0 13px;padding:12px 15px;overflow:hidden;border:1px solid #284b5b;border-radius:16px;background:radial-gradient(ellipse at 28% 45%,#12323d 0,transparent 50%),radial-gradient(ellipse at 80% 12%,#24334b 0,transparent 42%),linear-gradient(130deg,#0b1723,#101d2b 58%,#0a1822);box-shadow:inset 0 0 34px #40a4b00c}',
      '.sati-orbit-hero:before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.34;background-image:radial-gradient(#b9e9f2 1px,transparent 1px),radial-gradient(#80cad8 1px,transparent 1px);background-size:43px 39px,71px 61px;background-position:8px 11px,29px 23px}',
      '.sati-orbit-visual{position:relative;height:180px;min-width:0;display:grid;place-items:center;overflow:hidden;direction:ltr}',
      '.sati-orbit-track{position:absolute;left:50%;top:50%;border:1px solid #7bcbd044;border-radius:50%;transform:translate(-50%,-50%) rotate(0deg);animation:satiOrbitSpin 26s linear infinite}',
      '.sati-orbit-track.outer{width:min(100%,278px);height:142px;animation-duration:34s}',
      '.sati-orbit-track.middle{width:min(78%,216px);height:108px;border-color:#d4b46b55;animation-duration:23s;animation-direction:reverse}',
      '.sati-orbit-track.inner{width:min(55%,150px);height:76px;border-color:#75d9d355;animation-duration:15s}',
      '@keyframes satiOrbitSpin{from{transform:translate(-50%,-50%) rotate(0deg)}to{transform:translate(-50%,-50%) rotate(360deg)}}',
      '.sati-orbit-planet{position:absolute;left:50%;top:-6px;display:block;width:13px;height:13px;border-radius:50%;transform:translateX(-50%);background:radial-gradient(circle at 32% 27%,#fff 0 9%,#a7f5ef 15%,#28a9b3 70%,#174a61 100%);box-shadow:0 0 11px #67e8dfaa,0 0 20px #42c4d655}',
      '.sati-orbit-planet:after{content:"";position:absolute;inset:-5px;border:1px solid currentColor;border-radius:50%;color:#79e5df;animation:satiPlanetWave 2.5s ease-out infinite}',
      '.middle .sati-orbit-planet{width:11px;height:11px;background:radial-gradient(circle at 30% 25%,#fff8d7,#e5b95f 48%,#855b2d);box-shadow:0 0 12px #e5b95f99}',
      '.middle .sati-orbit-planet:after{color:#e5bd70;animation-delay:.8s}',
      '.inner .sati-orbit-planet{width:9px;height:9px;background:radial-gradient(circle at 30% 25%,#fff,#a9a9ff 42%,#6960bd);box-shadow:0 0 12px #9a9cffaa}',
      '.inner .sati-orbit-planet:after{color:#aaa9ff;animation-delay:1.5s}',
      '@keyframes satiPlanetWave{0%{transform:scale(.5);opacity:.9}100%{transform:scale(2.7);opacity:0}}',
      '.sati-orbit-core{position:relative;z-index:2;width:74px;height:74px;display:grid;place-items:center;border-radius:50%;background:radial-gradient(circle at 32% 26%,#fff9df 0 2%,transparent 3%),radial-gradient(circle at 68% 58%,#53687e 0 8%,transparent 9%),radial-gradient(circle at 34% 68%,#6d8194 0 6%,transparent 7%),radial-gradient(circle at 64% 28%,#d8e1e8 0 5%,transparent 6%),radial-gradient(circle at 37% 30%,#f6e9cb 0,#c6d2d9 29%,#91a5b7 52%,#52687e 75%,#1c2e43 100%);box-shadow:0 0 0 5px #86d7d51c,0 0 26px #94e3e2aa,0 0 54px #6bd5d655,inset -8px -10px 18px #14263988}',
      '.sati-orbit-core:before,.sati-orbit-core:after{content:"";position:absolute;inset:-12px;border:1px solid #78d9dc66;border-radius:50%;animation:satiCoreWave 3.2s ease-out infinite}',
      '.sati-orbit-core:after{animation-delay:1.6s;border-color:#d9b56c66}',
      '@keyframes satiCoreWave{0%{transform:scale(.72);opacity:.9}100%{transform:scale(1.8);opacity:0}}',
      '.sati-orbit-core-label{position:relative;z-index:3;color:#142435;font-size:12px;font-weight:900;text-shadow:0 1px 2px #fff9;letter-spacing:.2px}',
      '.sati-orbit-copy{position:relative;z-index:2;min-width:0;direction:rtl}',
      '.sati-orbit-eyebrow{display:inline-flex;align-items:center;gap:6px;color:#76dcd5;font-size:10px;font-weight:800;letter-spacing:.5px}',
      '.sati-orbit-eyebrow:before{content:"";width:6px;height:6px;border-radius:50%;background:#78e5d9;box-shadow:0 0 8px #78e5d9}',
      '.sati-orbit-title{display:block;margin-top:8px;color:#f0f7fa;font-size:20px;font-weight:900;line-height:1.25}',
      '.sati-orbit-desc{margin-top:6px;color:#a7bdc8;font-size:11px;line-height:1.8}',
      '.sati-orbit-status{display:inline-block;margin-top:9px;padding:5px 9px;border:1px solid #38616a;border-radius:30px;background:#102b35;color:#b9e8e5;font-size:10px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.sati-orbit-hero[data-state="active"] .sati-orbit-status{border-color:#2d8068;background:#103429;color:#92e3be}',
      '.sati-orbit-hero[data-state="error"] .sati-orbit-status{border-color:#874653;background:#3a2028;color:#ffafb5}',
      '.sati-orbit-tags{position:relative;z-index:2;grid-column:1/-1;display:flex;justify-content:center;gap:6px;flex-wrap:wrap;margin-top:-2px}',
      '.sati-orbit-tags span{display:inline-flex;align-items:center;gap:5px;padding:5px 8px;border:1px solid #294754;border-radius:20px;background:#0c202b;color:#b4c9d1;font-size:9px;white-space:nowrap}',
      '.sati-orbit-tags i{display:inline-block;width:5px;height:5px;border-radius:50%;background:#6bd8d1;box-shadow:0 0 6px #6bd8d1}',
      '@media(max-width:700px){.sati-orbit-hero{grid-template-columns:1fr;gap:2px;padding:8px 9px;min-height:0}.sati-orbit-visual{height:156px}.sati-orbit-track.outer{width:min(90%,270px);height:128px}.sati-orbit-copy{text-align:center;padding:0 4px 4px}.sati-orbit-title{font-size:17px;margin-top:4px}.sati-orbit-desc{margin-top:3px}.sati-orbit-status{margin-top:6px}.sati-orbit-tags{margin-top:7px;gap:5px}.sati-orbit-tags span{font-size:9px;padding:5px 7px}}',
      '@media(prefers-reduced-motion:reduce){.sati-dock-wave,.sati-head-mark:before,.sati-orbit-track,.sati-orbit-planet:after,.sati-orbit-core:before,.sati-orbit-core:after{animation:none!important}}'
    ].join('\n');
    document.head.appendChild(style);

    dockButton.innerHTML =
      '<span class="sati-dock-mark" aria-hidden="true"><span class="sati-dock-moon"></span><span class="sati-dock-planet"></span><span class="sati-dock-wave"></span></span>' +
      '<span class="sati-dock-label">مركز الساطي الذكي</span>';

    if (headerMark) {
      headerMark.className = 'sati-head-mark';
      headerMark.removeAttribute('style');
      headerMark.setAttribute('aria-hidden', 'true');
      headerMark.textContent = '';
    }

    aiPane.insertAdjacentHTML('afterbegin',
      '<section id="satiOrbitHero" class="sati-orbit-hero" data-state="idle" aria-label="الهوية المدارية للساطي">' +
        '<div class="sati-orbit-visual" aria-hidden="true">' +
          '<div class="sati-orbit-track outer"><span class="sati-orbit-planet"></span></div>' +
          '<div class="sati-orbit-track middle"><span class="sati-orbit-planet"></span></div>' +
          '<div class="sati-orbit-track inner"><span class="sati-orbit-planet"></span></div>' +
          '<div class="sati-orbit-core"><span class="sati-orbit-core-label">الساطي</span></div>' +
        '</div>' +
        '<div class="sati-orbit-copy">' +
          '<span class="sati-orbit-eyebrow">CECIL · ORBITAL AI</span>' +
          '<strong class="sati-orbit-title">نواة الساطي المدارية</strong>' +
          '<div class="sati-orbit-desc">قمر التحليل في المركز، والكواكب حوله تمثل أنظمة الاتجاه والسيولة وتدفق الأوامر وتوافق الفريمات. كل كوكب يرسل نبضات مرئية.</div>' +
          '<span id="satiOrbitStatus" class="sati-orbit-status">بانتظار بيانات التحليل</span>' +
        '</div>' +
        '<div class="sati-orbit-tags" aria-label="أنظمة التحليل">' +
          '<span><i></i>الاتجاه</span><span><i></i>السيولة</span><span><i></i>تدفق الأوامر</span><span><i></i>الفريمات</span><span><i></i>المخاطر</span>' +
        '</div>' +
      '</section>'
    );

    const hero = byId('satiOrbitHero');
    const visualStatus = byId('satiOrbitStatus');
    const topStatus = byId('satiTopStatus');
    const syncStatus = () => {
      const label = topStatus && topStatus.textContent.trim()
        ? topStatus.textContent.trim()
        : 'بانتظار بيانات التحليل';
      visualStatus.textContent = label;
      if (/تعذر|فشل|خطأ|غير متاح/i.test(label)) hero.dataset.state = 'error';
      else if (/جاهز|متصل|تم|تحديث|نشط/i.test(label)) hero.dataset.state = 'active';
      else hero.dataset.state = 'idle';
    };
    syncStatus();
    if (topStatus && window.MutationObserver) {
      const observer = new MutationObserver(syncStatus);
      observer.observe(topStatus, { childList: true, subtree: true, characterData: true, attributes: true });
    }
    window.__CECIL_SATI_ORBIT__ = { refreshStatus: syncStatus };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountSatiOrbit, { once: true });
  } else {
    mountSatiOrbit();
  }

  // Wait for the terminal API instead of treating a short startup race as a fatal error.
  function waitForSatiTerminal(timeoutMs) {
    return new Promise(function (resolve, reject) {
      const startedAt = Date.now();
      function check() {
        const api = window.__SATI_TERMINAL__;
        if (api && typeof api.refreshAll === 'function' && typeof api.getBars === 'function') {
          resolve(api);
          return;
        }
        if (Date.now() - startedAt >= timeoutMs) {
          reject(new Error('تعذر تهيئة محرك بيانات الساطي خلال 15 ثانية. تحقق من تحميل ملفات المنصة ثم حدّث الصفحة.'));
          return;
        }
        window.setTimeout(check, 100);
      }
      check();
    });
  }

  // Independent launcher guard: the overlay remains usable while the data engine initializes.
  if (!document.__cecilSatiLauncherGuard) {
    document.__cecilSatiLauncherGuard = true;
    document.addEventListener('click', function (event) {
      const target = event.target && event.target.nodeType === 1 ? event.target : event.target && event.target.parentElement;
      const button = target && target.closest ? target.closest('#satiOpen') : null;
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      const overlay = document.getElementById('satiOverlay');
      if (!overlay) return;
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden', 'false');
      if (overlay.dataset.satiLaunching === '1') return;
      overlay.dataset.satiLaunching = '1';
      const status = document.getElementById('satiTopStatus');
      const signal = document.getElementById('satiMainSignal');
      if (status) status.textContent = 'جارٍ تهيئة محرك الساطي…';
      if (signal) signal.textContent = 'يتم الاتصال بمحرك البيانات وتحميل الشموع…';
      waitForSatiTerminal(15000)
        .then(function (api) { return api.refreshAll(); })
        .catch(function (error) {
          const message = error && error.message ? error.message : 'تعذر تشغيل التحليل.';
          if (status) status.textContent = 'تعذر تشغيل الساطي: ' + message;
          if (signal) signal.textContent = message;
        })
        .finally(function () { delete overlay.dataset.satiLaunching; });
    }, true);
  }

})();