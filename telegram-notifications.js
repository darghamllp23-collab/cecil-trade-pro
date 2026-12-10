(() => {
  'use strict';
  const KEY = 'cecil.telegram.notifications.v1';
  const $ = id => document.getElementById(id);
  const state = (() => {
    try { return Object.assign({ enabled: true }, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch (_) { return { enabled: true }; }
  })();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {} };
  let configured = false;\n  let signalQueue = Promise.resolve();

  async function request(kind, trade) {
    const response = await fetch('/api/telegram', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, trade: trade || {}, eventId: trade && trade.id ? String(trade.id) : undefined })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || 'فشل إرسال إشعار Telegram');
    return data;
  }

  function status(message, bad) {
    const el = $('satiTelegramStatus');
    if (el) {
      el.textContent = message;
      el.style.color = bad ? '#fb7185' : '#34d399';
    }
  }

  async function refresh() {
    try {
      const r = await fetch('/api/telegram', { cache: 'no-store' });
      const data = await r.json();
      configured = !!data.configured;
      status(configured ? 'الخادم جاهز لإرسال إشعارات Telegram.' : 'ناقص إعداد TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID في Vercel.', !configured);
    } catch (_) {
      status('تعذر فحص اتصال Telegram بالخادم.', true);
    }
  }

  function mount() {
    const tabs = $('satiTabs');
    const content = $('satiContent');
    if (!tabs || !content || $('satiTelegramPane')) return;
    const tab = document.createElement('button');
    tab.className = 'sati-tab';
    tab.dataset.tab = 'telegram';
    tab.textContent = 'Telegram';
    tabs.appendChild(tab);

    const pane = document.createElement('section');
    pane.className = 'sati-pane';
    pane.dataset.pane = 'telegram';
    pane.id = 'satiTelegramPane';
    pane.innerHTML = '<div class="sati-section">إشعارات Telegram</div>' +
      '<div class="sati-card" style="margin:10px 0">' +
      '<label class="sati-label"><input id="satiTelegramEnabled" type="checkbox"> تفعيل إشعارات التوصيات والصفقات إلى Telegram</label>' +
      '<div id="satiTelegramStatus" class="sati-status">جارٍ فحص إعدادات الخادم…</div>' +
      '<div class="sati-row"><button id="satiTelegramTest" class="sati-btn primary" type="button">إرسال رسالة اختبار</button><button id="satiTelegramRefresh" class="sati-btn" type="button">فحص الاتصال</button></div>' +
      '<p class="sati-muted">تصلك رسالة فور ظهور توصية BUY أو SELL، وكذلك عند فتح صفقة تجريبية وإغلاقها، مع الأصل والاتجاه والدخول والخروج والنتيجة وصافي الربح أو الخسارة. لا يُرسل رمز البوت أو Chat ID إلى المتصفح.</p>' +
      '</div>';
    content.appendChild(pane);
    $('satiTelegramEnabled').checked = state.enabled !== false;
    $('satiTelegramEnabled').addEventListener('change', e => { state.enabled = !!e.target.checked; save(); });
    $('satiTelegramTest').addEventListener('click', async () => {
      const btn = $('satiTelegramTest');
      btn.disabled = true;
      status('جارٍ إرسال رسالة الاختبار…', false);
      try { await request('test'); status('نجح الاتصال! افحص محادثة البوت في Telegram.', false); }
      catch (e) { status(e.message, true); }
      finally { btn.disabled = false; }
    });
    $('satiTelegramRefresh').addEventListener('click', refresh);
    refresh();
  }

  window.addEventListener('sati:signal', e => {\n    const signal = e.detail && e.detail.signal;\n    if (!state.enabled || !signal) return;\n    signalQueue = signalQueue.then(() => new Promise(resolve => setTimeout(resolve, 1300)))\n      .then(() => request('signal', signal))\n      .then(() => status('تم إرسال توصية الساطي إلى Telegram.', false))\n      .catch(err => status('تعذر إرسال توصية الساطي: ' + err.message, true));\n  });\n\n  window.addEventListener('sati:trade-opened', e => {
    const trade = e.detail && e.detail.trade;
    if (!state.enabled || !trade) return;
    request('trade_opened', trade).then(() => status('تم إرسال إشعار فتح الصفقة إلى Telegram.', false))
      .catch(err => status('تعذر إرسال إشعار فتح الصفقة: ' + err.message, true));
  });
  window.addEventListener('sati:trade-closed', e => {
    const trade = e.detail && e.detail.trade;
    if (!state.enabled || !trade) return;
    request('trade_closed', trade).then(() => status('تم إرسال إشعار إغلاق الصفقة إلى Telegram.', false))
      .catch(err => status('تعذر إرسال إشعار إغلاق الصفقة: ' + err.message, true));
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
