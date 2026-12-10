import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0';

(() => {
  'use strict';
  const SUPABASE_URL = 'https://ksiuoflxwnsvjpatgabq.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_00CbqxKRJJ5ZNcP-FqklYg_MdZ2_oQ-';
  const TABLE = 'sati_memories';
  const KEYS = {
    trades: 'sati.paper.trades.v1',
    reports: 'sati.expert.reports.v1',
    lessons: 'sati.expert.lessons.v1'
  };
  const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
  });
  const $ = id => document.getElementById(id);
  const read = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  };
  const write = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch { return false; }
  };
  const safe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[ch]));
  let busy = false;
  let lastSync = 0;

  function ensurePane() {
    const nav = $('satiTabs');
    const main = $('satiContent');
    if (!nav || !main) return false;
    if (!nav.querySelector('[data-tab="cloud"]')) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.dataset.tab = 'cloud';
      tab.textContent = 'الذاكرة السحابية';
      nav.appendChild(tab);
    }
    if (!$('satiCloudPane')) {
      const pane = document.createElement('section');
      pane.className = 'sati-pane';
      pane.dataset.pane = 'cloud';
      pane.id = 'satiCloudPane';
      pane.innerHTML = `
        <div class="sati-section">ذاكرة الساطي السحابية</div>
        <div class="sati-card" style="margin:10px 0">
          <div id="satiCloudStatus" class="sati-muted">جارٍ فحص الاتصال…</div>
          <div id="satiCloudIdentity" style="margin-top:8px;font-weight:700"></div>
          <div id="satiCloudAuthForm" style="display:grid;gap:9px;margin-top:12px">
            <label class="sati-muted" for="satiCloudEmail">البريد الإلكتروني</label>
            <input id="satiCloudEmail" type="email" autocomplete="email" placeholder="name@example.com" style="width:100%;padding:11px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#e5edf7">
            <label class="sati-muted" for="satiCloudPassword">كلمة المرور</label>
            <input id="satiCloudPassword" type="password" autocomplete="current-password" minlength="8" placeholder="8 أحرف على الأقل" style="width:100%;padding:11px;border-radius:8px;border:1px solid #334155;background:#0b1220;color:#e5edf7">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button id="satiCloudLogin" type="button" style="padding:9px 14px;border-radius:8px;border:1px solid #b88a32;background:#c79b42;color:#16120a;font-weight:700">تسجيل الدخول</button>
              <button id="satiCloudSignup" type="button" style="padding:9px 14px;border-radius:8px;border:1px solid #40536b;background:#182435;color:#e5edf7;font-weight:700">إنشاء حساب</button>
            </div>
          </div>
          <div id="satiCloudAccountActions" style="display:none;gap:8px;flex-wrap:wrap;margin-top:12px">
            <button id="satiCloudSync" type="button" style="padding:9px 14px;border-radius:8px;border:1px solid #b88a32;background:#c79b42;color:#16120a;font-weight:700">مزامنة الآن</button>
            <button id="satiCloudLogout" type="button" style="padding:9px 14px;border-radius:8px;border:1px solid #40536b;background:#182435;color:#e5edf7;font-weight:700">تسجيل الخروج</button>
          </div>
        </div>
        <div class="sati-grid">
          <div class="sati-card"><small>الصفقات المحفوظة سحابياً</small><b id="satiCloudTradeCount">—</b></div>
          <div class="sati-card"><small>تقارير الخبير</small><b id="satiCloudReportCount">—</b></div>
          <div class="sati-card"><small>الدروس المتراكمة</small><b id="satiCloudLessonCount">—</b></div>
        </div>
        <p class="sati-muted" style="margin-top:12px">تُحفظ البيانات لكل حساب على حدة. لا تُرفع سجلات التداول إلى السحابة قبل تسجيل الدخول. استخدم بريداً تملكه؛ قد يطلب Supabase تأكيد البريد عند إنشاء الحساب.</p>
      `;
      main.appendChild(pane);
    }
    return true;
  }

  function setStatus(message, error = false) {
    const el = $('satiCloudStatus');
    if (el) {
      el.textContent = message;
      el.style.color = error ? '#f87171' : '#9fb2c8';
    }
  }

  function rowTime(row) {
    const value = row?.closedAt ?? row?.updatedAt ?? row?.cloudUpdatedAt ?? row?.openedAt ?? row?.entryTime ?? row?.createdAt ?? 0;
    const stamp = typeof value === 'number' ? value : Date.parse(value);
    return Number.isFinite(stamp) ? stamp : 0;
  }

  function mergeBy(localRows, remoteRows, keyOf) {
    const map = new Map();
    for (const row of remoteRows || []) {
      const key = keyOf(row);
      if (key != null) map.set(String(key), row);
    }
    for (const row of localRows || []) {
      const key = keyOf(row);
      if (key == null) continue;
      const existing = map.get(String(key));
      if (!existing || rowTime(row) > rowTime(existing)) map.set(String(key), row);
    }
    return [...map.values()];
  }

  function mergeLessons(localRows, remoteRows) {
    const map = new Map();
    for (const row of [...(remoteRows || []), ...(localRows || [])]) {
      if (!row?.rule) continue;
      const key = String(row.rule);
      const existing = map.get(key);
      if (!existing || (+row.count || 0) > (+existing.count || 0)) map.set(key, row);
    }
    return [...map.values()];
  }

  async function getAllCloudRows(userId) {
    const all = [];
    const pageSize = 500;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await client.from(TABLE)
        .select('record_type,record_key,payload,updated_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    return all;
  }

  async function upsertRows(rows) {
    for (let i = 0; i < rows.length; i += 100) {
      const { error } = await client.from(TABLE).upsert(rows.slice(i, i + 100), {
        onConflict: 'user_id,record_type,record_key'
      });
      if (error) throw error;
    }
  }

  async function syncAll() {
    if (busy) return;
    busy = true;
    setStatus('جارٍ مزامنة الذاكرة مع قاعدة البيانات…');
    try {
      const { data: { user }, error: userError } = await client.auth.getUser();
      if (userError || !user) throw userError || new Error('سجّل الدخول أولاً.');
      const cloudRows = await getAllCloudRows(user.id);

      const cloudTrades = cloudRows.filter(x => x.record_type === 'trade')
        .map(x => x.payload?.trade ? { ...x.payload.trade, cloudUpdatedAt: x.updated_at } : null).filter(Boolean);
      const cloudReports = cloudRows.filter(x => x.record_type === 'trade')
        .map(x => x.payload?.report).filter(Boolean);
      const cloudLessons = cloudRows.filter(x => x.record_type === 'lesson')
        .map(x => x.payload?.lesson).filter(Boolean);

      const trades = mergeBy(read(KEYS.trades, []), cloudTrades, x => x.id);
      const reports = mergeBy(read(KEYS.reports, []), cloudReports, x => x.id);
      const lessons = mergeLessons(read(KEYS.lessons, []), cloudLessons);

      if (!write(KEYS.trades, trades) || !write(KEYS.reports, reports) || !write(KEYS.lessons, lessons)) {
        throw new Error('مساحة التخزين المحلية غير كافية لاستعادة السجل.');
      }

      const reportById = new Map(reports.map(x => [String(x.id), x]));
      const now = new Date().toISOString();
      const rows = [
        ...trades.filter(x => x && x.id != null).map(t => {
          const syncedTrade = { ...t, cloudUpdatedAt: now };
          return {
            user_id: user.id,
            record_type: 'trade',
            record_key: String(t.id).slice(0, 180),
            payload: { trade: syncedTrade, report: reportById.get(String(t.id)) || null },
            updated_at: now
          };
        }),
        ...lessons.filter(x => x && x.rule).map(lesson => ({
          user_id: user.id,
          record_type: 'lesson',
          record_key: String(lesson.rule).slice(0, 180),
          payload: { lesson },
          updated_at: now
        }))
      ];
      await upsertRows(rows);
      for (const trade of trades) trade.cloudUpdatedAt = now;
      if (!write(KEYS.trades, trades)) throw new Error('تعذر حفظ توقيت المزامنة محلياً.');
      lastSync = Date.now();
      const tradeCount = trades.length;
      const reportCount = reports.length;
      const lessonCount = lessons.length;
      if ($('satiCloudTradeCount')) $('satiCloudTradeCount').textContent = String(tradeCount);
      if ($('satiCloudReportCount')) $('satiCloudReportCount').textContent = String(reportCount);
      if ($('satiCloudLessonCount')) $('satiCloudLessonCount').textContent = String(lessonCount);
      setStatus('اكتملت المزامنة: ' + new Date().toLocaleTimeString() + ' · تم تحميل ورفع السجل.');
      if (typeof window.__SATI_TRADE_EXPERT__?.reload === 'function') window.__SATI_TRADE_EXPERT__.reload();
      window.dispatchEvent(new CustomEvent('sati:cloud-memory-synced', { detail: { trades: tradeCount, reports: reportCount, lessons: lessonCount } }));
    } catch (error) {
      setStatus('تعذرت المزامنة: ' + (error?.message || 'خطأ غير معروف'), true);
    } finally {
      busy = false;
    }
  }

  async function authAction(mode) {
    const email = $('satiCloudEmail')?.value?.trim();
    const password = $('satiCloudPassword')?.value || '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus('أدخل بريداً إلكترونياً صحيحاً.', true); return;
    }
    if (password.length < 8) {
      setStatus('كلمة المرور يجب أن تكون 8 أحرف على الأقل.', true); return;
    }
    setStatus(mode === 'signup' ? 'جارٍ إنشاء الحساب…' : 'جارٍ تسجيل الدخول…');
    try {
      const result = mode === 'signup'
        ? await client.auth.signUp({ email, password })
        : await client.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (mode === 'signup' && !result.data.session) {
        setStatus('تم إنشاء الحساب. افتح رسالة التأكيد في بريدك ثم ارجع وسجّل الدخول.');
        return;
      }
      await refreshAuth();
      await syncAll();
    } catch (error) {
      setStatus('تعذر إكمال العملية: ' + (error?.message || 'خطأ غير معروف'), true);
    }
  }

  async function refreshAuth() {
    const { data: { session }, error: sessionError } = await client.auth.getSession();
    if (sessionError) throw sessionError;
    let user = null;
    if (session) {
      const { data, error } = await client.auth.getUser();
      if (error) throw error;
      user = data.user;
    }
    const loggedIn = !!user;
    const form = $('satiCloudAuthForm');
    const actions = $('satiCloudAccountActions');
    const identity = $('satiCloudIdentity');
    if (form) form.style.display = loggedIn ? 'none' : 'grid';
    if (actions) actions.style.display = loggedIn ? 'flex' : 'none';
    if (identity) identity.textContent = loggedIn ? 'الحساب: ' + user.email : 'لم يتم تسجيل الدخول';
    if (loggedIn) setStatus('تم التحقق من الحساب. الذاكرة السحابية جاهزة للمزامنة.');
    else setStatus('سجّل الدخول أو أنشئ حساباً لربط ذاكرة الساطي بالسحابة.');
  }

  function bind() {
    $('satiCloudLogin')?.addEventListener('click', () => authAction('login'));
    $('satiCloudSignup')?.addEventListener('click', () => authAction('signup'));
    $('satiCloudSync')?.addEventListener('click', syncAll);
    $('satiCloudLogout')?.addEventListener('click', async () => {
      const { error } = await client.auth.signOut();
      if (error) setStatus('تعذر تسجيل الخروج: ' + error.message, true);
      else { await refreshAuth(); setStatus('تم تسجيل الخروج. بقيت البيانات السحابية محفوظة في حسابك.'); }
    });
    client.auth.onAuthStateChange((_event, session) => {
      Promise.resolve().then(() => refreshAuth())
        .then(() => { if (session?.user) syncAll(); })
        .catch(error => setStatus(error.message, true));
    });
    window.addEventListener('sati:trade-opened', () => {
      if (Date.now() - lastSync > 500) syncAll();
    });
    window.addEventListener('sati:trade-closed', () => {
      if (Date.now() - lastSync > 500) syncAll();
    });
    window.addEventListener('online', () => syncAll());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSync > 60000) syncAll();
    });
    $('satiTabs')?.addEventListener('click', event => {
      if (event.target.closest('[data-tab="cloud"]')) refreshAuth().catch(error => setStatus(error.message, true));
    });
  }

  function boot() {
    if (!ensurePane()) return;
    bind();
    refreshAuth().then(async () => {
      const { data: { session } } = await client.auth.getSession();
      if (session?.user) await syncAll();
    }).catch(error => setStatus('تعذر تهيئة الذاكرة السحابية: ' + error.message, true));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
  window.__SATI_CLOUD_MEMORY__ = { sync: syncAll, client };
})();
