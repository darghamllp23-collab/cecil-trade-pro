(function(){
  'use strict';
  function init(){
    const content=document.getElementById('satiContent');
    if(!content||document.getElementById('satiCosmicHero'))return;
    const hero=document.createElement('section');
    hero.id='satiCosmicHero';
    hero.className='sati-cosmic-hero';
    hero.setAttribute('aria-label','SATI Cosmic Intelligence');
    hero.innerHTML=
      '<div class="sati-cosmic-art" aria-hidden="true">'+
        '<div class="sati-cosmic-orbit o1"></div><div class="sati-cosmic-orbit o2"></div><div class="sati-cosmic-orbit o3"></div>'+
        '<div class="sati-cosmic-core"><span class="sati-core-label">SATI<br>AI</span></div>'+
        '<i class="sati-cosmic-planet p1"></i><i class="sati-cosmic-planet p2"></i><i class="sati-cosmic-planet p3"></i><i class="sati-cosmic-signal"></i>'+
      '</div>'+
      '<div class="sati-cosmic-copy">'+
        '<div class="sati-cosmic-kicker"><span class="sati-cosmic-live"></span> COSMIC INTELLIGENCE · LIVE MARKET MONITOR</div>'+
        '<h2 class="sati-cosmic-title">الساطي <em>الكوني</em></h2>'+
        '<div class="sati-cosmic-sub">مركز قيادة التحليل الفني. النواة تراقب الأسواق، والاستراتيجيات تفحص الفرص، والقرار يظهر على الشارت مع أسبابه ومستوياته.</div>'+
        '<div id="satiCosmicState" class="sati-cosmic-state"><span class="state-dot"></span><span id="satiCosmicStateText">جارٍ التحقق من حالة المحرك…</span></div>'+
        '<div class="sati-cosmic-metrics">'+
          '<div class="sati-cosmic-metric"><small>السوق المحدد</small><b id="satiCosmicSymbol">—</b></div>'+
          '<div class="sati-cosmic-metric"><small>الفريم</small><b id="satiCosmicTf">—</b></div>'+
          '<div class="sati-cosmic-metric"><small>قراءة الساطي</small><b id="satiCosmicSignal">بانتظار التحليل</b></div>'+
        '</div>'+
        '<div class="sati-cosmic-actions"><button class="primary" type="button" data-sati-action="refresh">إعادة التحليل ↻</button><button type="button" data-sati-action="chart">العودة إلى الشارت</button></div>'+
      '</div>';
    content.insertBefore(hero,content.firstChild);
    const strip=document.createElement('div');
    strip.className='sati-cosmic-strip';
    strip.innerHTML=
      '<button class="sati-cosmic-tile" type="button" data-sati-tab="liquidity"><span class="tile-icon">◉</span><span><b>رادار السيولة</b><small>المناطق والدفتر</small></span></button>'+
      '<button class="sati-cosmic-tile" type="button" data-sati-tab="mtf"><span class="tile-icon">⌁</span><span><b>مختبر الاستراتيجيات</b><small>توافق الفريمات</small></span></button>'+
      '<button class="sati-cosmic-tile" type="button" data-sati-tab="manager"><span class="tile-icon">↗</span><span><b>غرفة الصفقات</b><small>الدخول والوقف والهدف</small></span></button>'+
      '<button class="sati-cosmic-tile" type="button" data-sati-tab="journal"><span class="tile-icon">▤</span><span><b>ذاكرة الساطي</b><small>السجل والنتائج</small></span></button>';
    hero.insertAdjacentElement('afterend',strip);
    const $=id=>document.getElementById(id);
    function sync(){
      const symbol=$('satiSymbol'),tf=$('satiTimeframe'),signal=$('satiMainSignal'),top=$('satiTopStatus');
      if($('satiCosmicSymbol')&&symbol)$('satiCosmicSymbol').textContent=symbol.textContent.trim()||'—';
      if($('satiCosmicTf')&&tf)$('satiCosmicTf').textContent=tf.textContent.trim()||'—';
      if($('satiCosmicSignal')&&signal){
        const t=signal.innerText.replace(/\s+/g,' ').trim();
        $('satiCosmicSignal').textContent=t.slice(0,55)||'بانتظار التحليل';
      }
      if(top){
        const t=top.textContent.trim();
        $('satiCosmicStateText').textContent=t||'حالة المحرك غير محددة';
        const state=$('satiCosmicState');
        state.classList.toggle('is-ready',/جاهز|متصل|مكتمل|محدث/i.test(t));
        state.classList.toggle('is-error',/خطأ|تعذر|غير جاهز|فشل/i.test(t));
      }
    }
    ['satiSymbol','satiTimeframe','satiMainSignal','satiTopStatus'].forEach(id=>{
      const el=$(id);if(el)new MutationObserver(sync).observe(el,{childList:true,subtree:true,characterData:true,attributes:true});
    });
    content.addEventListener('click',e=>{
      const action=e.target.closest('[data-sati-action]');
      if(action){
        if(action.dataset.satiAction==='refresh')$('satiRefresh')?.click();
        if(action.dataset.satiAction==='chart')$('satiClose')?.click();
      }
      const tab=e.target.closest('[data-sati-tab]');
      if(tab)document.querySelector('#satiTabs [data-tab="'+tab.dataset.satiTab+'"]')?.click();
    });
    sync();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();