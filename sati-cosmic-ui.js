(function(){
  'use strict';

  // Keep the SATI panel accessible even if the trading engine's own
  // event binding fails. Opening the panel is independent of analysis.
  function installLauncher(){
    let busy=false,previousOverflow='';
    const $=id=>document.getElementById(id);

    function status(message,isError){
      const top=$('satiTopStatus');
      if(top){
        top.textContent=message;
        top.className='sati-badge'+(isError===true?' bad':isError===false?' good':'');
      }
      const stateText=$('satiCosmicStateText');
      if(stateText)stateText.textContent=message;
      const state=$('satiCosmicState');
      if(state){
        state.classList.toggle('is-error',isError===true);
        state.classList.toggle('is-ready',isError===false);
      }
    }

    function openPanel(){
      const overlay=$('satiOverlay');
      if(!overlay)return;
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden','false');
      if(document.body)document.body.style.overflow='hidden';
      $('satiOpen')?.setAttribute('aria-expanded','true');

      if(busy)return;
      const terminal=window.__SATI_TERMINAL__;
      if(!terminal||typeof terminal.refreshAll!=='function'){
        status('الواجهة مفتوحة، لكن محرك التحليل لم يكتمل تحميله.',true);
        const signal=$('satiMainSignal');
        if(signal)signal.textContent='تعذر تشغيل المحرك: وحدة التحليل الأساسية غير متاحة. أعد تحميل الصفحة.';
        return;
      }

      busy=true;
      status('جارٍ تهيئة محرك الساطي وتحليل السوق…');
      Promise.resolve()
        .then(()=>terminal.refreshAll())
        .catch(error=>{
          const message=String(error?.message||error||'خطأ غير معروف');
          status('تعذر تشغيل المحرك',true);
          const signal=$('satiMainSignal');
          if(signal)signal.textContent='سبب التعطل: '+message;
        })
        .finally(()=>{busy=false;});
    }

    function closePanel(){
      const overlay=$('satiOverlay');
      if(overlay){
        overlay.classList.remove('open');
        overlay.setAttribute('aria-hidden','true');
      }
      $('satiOpen')?.setAttribute('aria-expanded','false');
      if(document.body)document.body.style.overflow=previousOverflow;
    }

    function captureClick(event){
      const target=event.target instanceof Element?event.target:event.target?.parentElement;
      if(!target)return;
      if(target.closest('#satiOpen')){
        event.preventDefault();
        event.stopImmediatePropagation();
        previousOverflow=document.body?.style.overflow||'';
        openPanel();
        return;
      }
      if(target.closest('#satiClose')){
        event.preventDefault();
        event.stopImmediatePropagation();
        closePanel();
        return;
      }
      const overlay=$('satiOverlay');
      if(overlay&&event.target===overlay){
        event.preventDefault();
        event.stopImmediatePropagation();
        closePanel();
      }
    }

    document.addEventListener('click',captureClick,true);
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape')closePanel();
    });
    $('satiOpen')?.setAttribute('aria-expanded','false');
    window.__SATI_LAUNCHER__={open:openPanel,close:closePanel};
  }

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

  installLauncher();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
