(function () {
  'use strict';
  if (window.__CECIL_MARKET_PULSE__) return;
  window.__CECIL_MARKET_PULSE__ = true;
  const style = document.createElement('style');
  style.textContent = `
    #cecilMarketPulseBtn{border-color:#477b8a;color:#dff7ff}
    #cecilMarketPulseOverlay{position:fixed;inset:0;z-index:99995;display:none;align-items:center;justify-content:center;padding:12px;background:#02070dcc;backdrop-filter:blur(8px);font-family:inherit;color:#e7eef5}
    #cecilMarketPulseOverlay.open{display:flex}
    #cecilMarketPulsePanel{width:min(1050px,98vw);height:min(820px,94vh);display:flex;flex-direction:column;overflow:hidden;border:1px solid #294452;border-radius:18px;background:#0b141d;box-shadow:0 24px 90px #000c}
    #cmpHead{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px 16px;background:#101e29;border-bottom:1px solid #29404e}
    #cmpHead strong{font-size:16px}#cmpHead small{display:block;color:#91a8b8;font-size:11px;margin-top:3px}
    #cmpGrow{flex:1}#cmpRefresh,#cmpClose{border:1px solid #35505e;background:#142734;color:#e5f5fb;border-radius:9px;padding:8px 12px;cursor:pointer}
    #cmpBody{padding:14px;overflow:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-content:start}
    .cmpCard{border:1px solid #263b49;background:#101c27;border-radius:13px;padding:13px;min-width:0}
    .cmpCard h3{margin:0 0 9px;font-size:14px;color:#dcebf4;display:flex;justify-content:space-between;gap:8px}
    .cmpTag{font-size:10px;font-weight:700;border-radius:20px;padding:3px 7px;background:#1b3541;color:#a9d9e6;white-space:nowrap}
    .cmpTag.warn{background:#3b2d1d;color:#f4c982}
    .cmpRows{display:grid;gap:7px}
    .cmpRow{display:grid;grid-template-columns:minmax(60px,1fr) auto auto;gap:10px;align-items:center;padding-bottom:7px;border-bottom:1px solid #1f303d;font-size:12px}
    .cmpRow:last-child{border:0;padding-bottom:0}
    .cmpPrice{font-weight:800;font-variant-numeric:tabular-nums;direction:ltr;text-align:end}
    .cmpChange{font-size:11px;direction:ltr;text-align:end;font-variant-numeric:tabular-nums}
    .cmpUp{color:#5bd6a0}.cmpDown{color:#ff858e}.cmpMuted{color:#8ea3b2;font-size:11px;line-height:1.6}
    #cmpStatus{padding:9px 14px;border-top:1px solid #253846;color:#9bb0bf;font-size:11px}
    @media(max-width:650px){#cecilMarketPulseOverlay{padding:0}#cecilMarketPulsePanel{width:100vw;height:100dvh;max-height:100dvh;border:0;border-radius:0}#cmpBody{grid-template-columns:1fr;padding:9px;gap:8px}#cmpHead{padding:11px}}
  `;
  document.head.appendChild(style);
  const button = document.createElement('button');
  button.id = 'cecilMarketPulseBtn';
  button.className = 'tbtn';
  button.type = 'button';
  button.textContent = '◉ الأسواق';
  const topbar = document.querySelector('.topbar');
  const tfs = document.getElementById('tfs');
  if (topbar) topbar.insertBefore(button, tfs || null);
  const extraSymbols = [
    ['xrp','✕ XRP','Ripple'], ['ada','A ADA','Cardano'], ['doge','Ð DOGE','Dogecoin'],
    ['link','⬡ LINK','Chainlink'], ['avax','▲ AVAX','Avalanche'], ['ltc','Ł LTC','Litecoin'],
    ['dot','● DOT','Polkadot'], ['trx','T TRX','TRON'], ['sui','S SUI','Sui'], ['near','N NEAR','NEAR Protocol']
  ];
  const symBar = document.getElementById('symBar');
  if (symBar) extraSymbols.forEach(([key, label, name]) => {
    if (symBar.querySelector('[data-sym="' + key + '"]')) return;
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'symbtn';
    item.dataset.sym = key;
    item.title = name + ' · ' + key.toUpperCase() + 'USDT';
    item.setAttribute('aria-label', item.title);
    item.textContent = label;
    symBar.appendChild(item);
  });

  const overlay = document.createElement('div');
  overlay.id = 'cecilMarketPulseOverlay';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `
    <section id="cecilMarketPulsePanel" role="dialog" aria-modal="true" aria-label="نبض الأسواق">
      <header id="cmpHead"><div><strong>Cecil Trade Pro — نبض الأسواق</strong><small>مصادر متعددة · حالة البيانات ووقت تحديثها</small></div><span id="cmpGrow"></span><button id="cmpRefresh" type="button">↻ تحديث البيانات</button><button id="cmpClose" type="button">✕ إغلاق</button></header>
      <main id="cmpBody"><div class="cmpCard"><h3>حالة البيانات</h3><div class="cmpMuted">اضغط تحديث لجلب الأسعار من مصادرها.</div></div></main>
      <footer id="cmpStatus">لم يتم تحميل البيانات بعد.</footer>
    </section>`;
  document.body.appendChild(overlay);
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = (v, d) => Number.isFinite(Number(v)) ? Number(v).toLocaleString('en-US',{maximumFractionDigits:d == null ? 4 : d}) : '—';
  const pct = (v) => Number.isFinite(Number(v)) ? (Number(v)>0?'+':'') + num(v,2) + '%' : '—';
  const status = (x) => x && x.status === 'ok' ? 'متصل' : 'غير متاح';
  function card(title, tag, body, warning) {
    return '<section class="cmpCard"><h3>' + esc(title) + '<span class="cmpTag' + (warning?' warn':'') + '">' + esc(tag) + '</span></h3>' + body + '</section>';
  }
  function quoteRows(items, kind) {
    return '<div class="cmpRows">' + items.map(x => {
      const change = kind === 'crypto' ? x.change24hPct : x.changePct;
      const c = Number(change);
      return '<div class="cmpRow"><b>' + esc(x.symbol) + '</b><span class="cmpPrice">' + num(x.price, x.price < 1 ? 6 : 2) + '</span><span class="cmpChange ' + (Number.isFinite(c) ? c >= 0 ? 'cmpUp':'cmpDown':'cmpMuted') + '">' + (Number.isFinite(c) ? pct(c) : esc(x.quoteDate || '—')) + '</span></div>';
    }).join('') + '</div>';
  }
  function render(payload) {
    const data = payload && payload.data || {};
    const crypto = data.crypto && data.crypto.data;
    const gold = data.gold && data.gold.data;
    const fx = data.forex && data.forex.data;
    const stocks = data.stocks && data.stocks.data;
    let html = '';
    if (crypto && Array.isArray(crypto.items)) html += card('العملات الرقمية', 'Binance · لقطة مباشرة', quoteRows(crypto.items,'crypto'), false);
    else html += card('العملات الرقمية', status(data.crypto), '<p class="cmpMuted">' + esc(data.crypto && data.crypto.error || 'تعذر تحميل البيانات') + '</p>', true);
    if (gold) {
      const t = gold.technical;
      const analysis = t
        ? '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0"><b style="font-size:18px;color:' + (t.signal==='شراء'?'#5bd6a0':t.signal==='بيع'?'#ff858e':'#f4c982') + '">' + esc(t.signal) + '</b><span class="cmpTag">' + esc(t.timeframe) + ' · ثقة ' + esc(t.confidence) + '%</span></div><div class="cmpRows"><div class="cmpRow"><span>RSI 14</span><b>' + num(t.indicators.rsi14,2) + '</b><span></span></div><div class="cmpRow"><span>EMA 20 / 50</span><b>' + num(t.indicators.ema20,2) + ' / ' + num(t.indicators.ema50,2) + '</b><span></span></div><div class="cmpRow"><span>MACD</span><b>' + num(t.indicators.macd,4) + '</b><span></span></div><div class="cmpRow"><span>ATR 14</span><b>' + num(t.indicators.atr14,2) + '</b><span></span></div></div>' + (t.entry ? '<p class="cmpMuted">دخول مرجعي: ' + num(t.entry,2) + ' · وقف: ' + num(t.stopLoss,2) + ' · هدف: ' + num(t.takeProfit,2) + '</p>' : '') + '<p class="cmpMuted">' + esc(t.source) + ' · ' + esc(t.candleCount) + ' شمعة · آخر شمعة: ' + esc(t.lastCandleAt) + '</p>'
        : '<p class="cmpMuted">السعر متاح، لكن لا توجد شموع OHLC كافية لتحليل الذهب حالياً؛ لم يتم إصدار توصية. ' + esc(gold.candles && gold.candles.error || '') + '</p>';
      html += card('الذهب XAUUSD', t ? 'تحليل فني فعلي' : 'سعر فقط · التحليل متوقف', '<div class="cmpPrice" style="font-size:25px;text-align:start">
    else html += card('الذهب XAUUSD', status(data.gold), '<p class="cmpMuted">' + esc(data.gold && data.gold.error || 'تعذر تحميل السعر') + '</p>', true);
    if (fx && fx.rates) {
      const rows = Object.entries(fx.rates).map(([k,v]) => ({symbol:'USD / '+k,price:v}));
      html += card('الفوركس', 'ECB · مرجع يومي', quoteRows(rows,'fx'), false) + '<p class="cmpMuted" style="grid-column:1/-1">تاريخ سعر الصرف: ' + esc(fx.date) + ' — ليست أسعار تنفيذ أو بث تيكات.</p>';
    } else html += card('الفوركس', status(data.forex), '<p class="cmpMuted">' + esc(data.forex && data.forex.error || 'تعذر تحميل أسعار الصرف') + '</p>', true);
    if (stocks && Array.isArray(stocks.items)) html += card('الأسهم وصناديق المؤشرات', 'Twelve Data', quoteRows(stocks.items,'stocks'), false);
    else html += card('الأسهم وصناديق المؤشرات', 'يتطلب مفتاح API', '<p class="cmpMuted">' + esc(data.stocks && data.stocks.error || 'اربط TWELVE_DATA_API_KEY في Vercel Production لتفعيل الأسعار والشموع.') + '</p>', true);
    $('cmpBody').innerHTML = html;
    const count = payload && payload.coverage ? payload.coverage.available + '/' + payload.coverage.total : '—';
    $('cmpStatus').textContent = 'تغطية المصادر: ' + count + ' · آخر جلب: ' + new Date(payload.timestamp || Date.now()).toLocaleString();
  }
  async function refresh() {
    $('cmpStatus').textContent = 'جارٍ جلب بيانات الأسواق…';
    $('cmpRefresh').disabled = true;
    try {
      const response = await fetch('/api/market?action=all', {cache:'no-store', headers:{'accept':'application/json'}});
      const payload = await response.json();
      if (!response.ok && !payload.data) throw new Error(payload.error || 'HTTP ' + response.status);
      render(payload);
    } catch (error) {
      $('cmpBody').innerHTML = card('تعذر تحديث البيانات','خطأ', '<p class="cmpMuted">' + esc(error.message) + '</p>', true);
      $('cmpStatus').textContent = 'فشل الاتصال بواجهة بيانات الأسواق.';
    } finally { $('cmpRefresh').disabled = false; }
  }
  function open() { overlay.classList.add('open'); overlay.setAttribute('aria-hidden','false'); refresh(); }
  function close() { overlay.classList.remove('open'); overlay.setAttribute('aria-hidden','true'); }
  button.addEventListener('click', open);
  $('cmpClose').addEventListener('click', close);
  $('cmpRefresh').addEventListener('click', refresh);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) close(); });
})(); + num(gold.price,2) + '</div>' + analysis, !t);
    }
    else html += card('الذهب XAUUSD', status(data.gold), '<p class="cmpMuted">' + esc(data.gold && data.gold.error || 'تعذر تحميل السعر') + '</p>', true);
    if (fx && fx.rates) {
      const rows = Object.entries(fx.rates).map(([k,v]) => ({symbol:'USD / '+k,price:v}));
      html += card('الفوركس', 'ECB · مرجع يومي', quoteRows(rows,'fx'), false) + '<p class="cmpMuted" style="grid-column:1/-1">تاريخ سعر الصرف: ' + esc(fx.date) + ' — ليست أسعار تنفيذ أو بث تيكات.</p>';
    } else html += card('الفوركس', status(data.forex), '<p class="cmpMuted">' + esc(data.forex && data.forex.error || 'تعذر تحميل أسعار الصرف') + '</p>', true);
    if (stocks && Array.isArray(stocks.items)) html += card('الأسهم وصناديق المؤشرات', 'Twelve Data', quoteRows(stocks.items,'stocks'), false);
    else html += card('الأسهم وصناديق المؤشرات', 'يتطلب مفتاح API', '<p class="cmpMuted">' + esc(data.stocks && data.stocks.error || 'اربط TWELVE_DATA_API_KEY في Vercel Production لتفعيل الأسعار والشموع.') + '</p>', true);
    $('cmpBody').innerHTML = html;
    const count = payload && payload.coverage ? payload.coverage.available + '/' + payload.coverage.total : '—';
    $('cmpStatus').textContent = 'تغطية المصادر: ' + count + ' · آخر جلب: ' + new Date(payload.timestamp || Date.now()).toLocaleString();
  }
  async function refresh() {
    $('cmpStatus').textContent = 'جارٍ جلب بيانات الأسواق…';
    $('cmpRefresh').disabled = true;
    try {
      const response = await fetch('/api/market?action=all', {cache:'no-store', headers:{'accept':'application/json'}});
      const payload = await response.json();
      if (!response.ok && !payload.data) throw new Error(payload.error || 'HTTP ' + response.status);
      render(payload);
    } catch (error) {
      $('cmpBody').innerHTML = card('تعذر تحديث البيانات','خطأ', '<p class="cmpMuted">' + esc(error.message) + '</p>', true);
      $('cmpStatus').textContent = 'فشل الاتصال بواجهة بيانات الأسواق.';
    } finally { $('cmpRefresh').disabled = false; }
  }
  function open() { overlay.classList.add('open'); overlay.setAttribute('aria-hidden','false'); refresh(); }
  function close() { overlay.classList.remove('open'); overlay.setAttribute('aria-hidden','true'); }
  button.addEventListener('click', open);
  $('cmpClose').addEventListener('click', close);
  $('cmpRefresh').addEventListener('click', refresh);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) close(); });
})();