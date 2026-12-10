const crypto = require('crypto');

const seen = new Map();
const recentByIp = new Map();
const ALLOWED = new Set(['test', 'trade_opened', 'trade_closed', 'signal']);

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function clean(value, max = 180) {
  return String(value == null ? '' : value).replace(/[<>]/g, '').slice(0, max);
}

function formatTrade(kind, trade) {
  if (kind === 'signal') {
    const side = clean(trade.side || trade.signal || '—', 8).toUpperCase();
    const symbol = clean(trade.sym || trade.symbol || '—', 24).toUpperCase();
    const label = side === 'BUY' ? 'شراء ▲' : side === 'SELL' ? 'بيع ▼' : side;
    return [
      (side === 'BUY' ? '🟢' : '🔴') + ' الساطي — توصية جديدة',
      'الأصل: ' + symbol,
      'الإشارة: ' + label,
      'الفريم: ' + clean(trade.tf || '—', 12),
      'السعر المرجعي: ' + clean(trade.entry || trade.price || '—', 32),
      'قوة الصعود: ' + clean(trade.bull ?? '—', 8) + '/5',
      'قوة الهبوط: ' + clean(trade.bear ?? '—', 8) + '/5',
      'RSI: ' + clean(trade.rsi ?? '—', 12),
      'وقت الإشارة: ' + clean(trade.signalTime || new Date().toISOString(), 40),
      'تنبيه: توصية تحليلية وليست تنفيذاً لصفقة.'
    ].join('\\n');
  }
  const symbol = clean(trade.sym || trade.symbol || '—', 24).toUpperCase();
  const side = clean(trade.side || '—', 8);
  const entry = clean(trade.entry, 32);
  const stop = clean(trade.stop, 32);
  const target = clean(trade.target, 32);
  const qty = clean(trade.qty, 32);
  if (kind === 'trade_opened') {
    return [
      '🟢 Cecil Trade Pro — صفقة تجريبية جديدة',
      'الأصل: ' + symbol,
      'الاتجاه: ' + side,
      'الدخول: ' + entry,
      'الكمية: ' + qty,
      'وقف الخسارة: ' + stop,
      'الهدف: ' + target,
      'الحالة: مفتوحة (حساب تجريبي)'
    ].join('\n');
  }
  const pnl = Number(trade.pnl);
  const outcome = Number.isFinite(pnl) ? (pnl > 0.005 ? 'ربح' : pnl < -0.005 ? 'خسارة' : 'تعادل') : 'غير محدد';
  return [
    (outcome === 'ربح' ? '✅' : outcome === 'خسارة' ? '🔴' : '⚪') + ' Cecil Trade Pro — إغلاق صفقة تجريبية',
    'الأصل: ' + symbol,
    'الاتجاه: ' + side,
    'الدخول: ' + entry,
    'الخروج: ' + clean(trade.exit, 32),
    'النتيجة: ' + outcome,
    'الصافي: ' + (Number.isFinite(pnl) ? pnl.toFixed(2) + ' USDT' : '—'),
    'سبب الإغلاق: ' + clean(trade.reason || '—', 120),
    'وقف الخسارة: ' + stop + ' | الهدف: ' + target
  ].join('\n');
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    const configured = !!(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
    return json(res, 200, { ok: true, configured, enabledEvents: ['trade_opened', 'trade_closed', 'test'] });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return json(res, 405, { ok: false, error: 'Method not allowed' });
  }

  const host = String(req.headers.host || '').toLowerCase();
  const origin = String(req.headers.origin || '');
  if (origin) {
    let originHost = '';
    try { originHost = new URL(origin).host.toLowerCase(); } catch (_) {}
    if (!originHost || originHost !== host) return json(res, 403, { ok: false, error: 'Origin not allowed' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    return json(res, 503, { ok: false, configured: false, error: 'Telegram server settings are missing' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const kind = String(body.kind || '');
  if (!ALLOWED.has(kind)) return json(res, 400, { ok: false, error: 'Unsupported notification type' });

  const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const last = recentByIp.get(ip) || 0;
  if (now - last < 1200) return json(res, 429, { ok: false, error: 'Please wait before sending another notification' });
  recentByIp.set(ip, now);

  const trade = body.trade && typeof body.trade === 'object' ? body.trade : {};
  const identity = clean(trade.id || body.eventId || '', 100);
  const eventKey = identity ? crypto.createHash('sha256').update(kind + ':' + identity).digest('hex') : '';
  if (eventKey && seen.has(eventKey)) return json(res, 200, { ok: true, duplicate: true });
  if (eventKey) {
    seen.set(eventKey, now);
    if (seen.size > 1500) {
      for (const [key, stamp] of seen) if (now - stamp > 6 * 60 * 60 * 1000) seen.delete(key);
      while (seen.size > 1200) seen.delete(seen.keys().next().value);
    }
  }

  const text = kind === 'test'
    ? '🟢 Cecil Trade Pro — اختبار اتصال Telegram ناجح. ستصلك إشعارات فتح وإغلاق الصفقات التجريبية.'
    : formatTrade(kind, trade);

  try {
    const response = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      if (eventKey) seen.delete(eventKey);
      console.error('[telegram] send failed', response.status, result.description || 'Telegram API error');
      return json(res, 502, { ok: false, error: 'Telegram rejected the message. Check bot token, chat ID, and whether the bot was started.' });
    }
    return json(res, 200, { ok: true, messageId: result.result && result.result.message_id });
  } catch (error) {
    if (eventKey) seen.delete(eventKey);
    console.error('[telegram] network error', error && error.message);
    return json(res, 502, { ok: false, error: 'Unable to reach Telegram API' });
  }
};
