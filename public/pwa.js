// Wasla: service worker for installability, plus the "download the app" button in the top bar.
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    });
    window.WaslaCache = {
      clearMedia: function () {
        try {
          if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_MEDIA_CACHE' });
        } catch (_) {}
      }
    };
  }


  // التحديث الذاتي: أي build جديد بيوصل للسيرفر، الصفحة اللي فاتحة بتحدّث نفسها مرة واحدة،
  // من غير ما تقطع رسالة بتتكتب أو ريل شغال. build واحد = تحديث واحد، وبحد أقصى 3 في الجلسة.
  (function autoUpdate() {
    if (window.top !== window) return;                 // إطارات النشر مش بتحدّث نفسها
    var POLL = 60000, startedAt = Date.now();
    var seen = null, reloadedFor = null, count = 0, pending = null;
    try { reloadedFor = sessionStorage.getItem('wasla-reloaded-for'); count = Number(sessionStorage.getItem('wasla-reload-count')) || 0; } catch (e) {}
    // "مشغول" يعني فيه حاجة بتضيع لو الصفحة اتحدّثت: نص مكتوب مش مبعوت، أو ريل شغال، أو رفع جارٍ.
    // مجرد إن المؤشر واقف في خانة فاضية مش سبب كفاية، وإلا الصفحة ما بتتحدّثش أبدًا.
    function busy() {
      try {
        var a = document.activeElement, typing = false;
        if (a) {
          if (a.isContentEditable) typing = !!(a.textContent || '').trim();
          else if (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|url|email|tel|password)$/i.test(a.type || 'text'))) typing = !!(a.value || '').trim();
        }
        if (typing) return true;
        var vids = document.getElementsByTagName('video');
        for (var i = 0; i < vids.length; i++) { var v = vids[i]; if (!v.paused && !v.ended && v.currentTime > 0.5) return true; }
        var ups = document.querySelectorAll('.recording,.uploading,.cp-uploading');
        for (var k = 0; k < ups.length; k++) { var e2 = ups[k]; if (e2.offsetParent !== null || e2.getClientRects().length) return true; }
      } catch (e) {}
      return false;
    }
    // التحديث بيحصل في أقرب لحظة آمنة: الشاشة مخفية (مفيش حد شايف)، أو مفيش حاجة بتشتغل.
    function apply() {
      if (!pending || pending === reloadedFor || count >= 3) return;
      if (!document.hidden && busy()) { setTimeout(check, 15000); return; }
      try { sessionStorage.setItem('wasla-reloaded-for', pending); sessionStorage.setItem('wasla-reload-count', String(count + 1)); } catch (e) {}
      location.reload();
    }
    function check() {
      if (document.hidden) return;
      fetch('/healthz', { cache: 'no-store', credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          var b = j && j.build;
          if (!b) return;
          if (!seen) { seen = b; return; }                 // أول مرة: بنسجّل البصمة الحالية بس
          if (b === seen) return;
          seen = b;
          if (b === reloadedFor) return;                    // اتحدّثنا خلاص للبناء ده
          if (count >= 3) return;                           // حماية من اللوب
          if (Date.now() - startedAt < 20000) return;        // الصفحة لسه بتفتح
          pending = b;                       // مستنيين لحظة آمنة
          apply();
        })
        .catch(function () {});
    }
    setTimeout(check, 8000);
    setInterval(check, POLL);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (pending) apply(); } else check();
    });
  })();

  function runningAsApp() {
    var ua = navigator.userAgent || '';
    if (/WaslaAndroid/i.test(ua)) return true;               // the android wrapper itself
    if (/;\s*wv\)/i.test(ua)) return true;                   // any android webview
    if (window.navigator.standalone === true) return true;   // iOS home screen
    if (/iPhone|iPad|iPod/i.test(ua)) return true;           // iOS never installs an apk
    if (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1) return true; // iPadOS reports as mac
    var q = function (m) { try { return !!(window.matchMedia && window.matchMedia('(display-mode: ' + m + ')').matches); } catch (_) { return false; } };
    return q('standalone') || q('fullscreen') || q('minimal-ui');
  }


  function apply() {
    var btn = document.getElementById('getAppBtn');
    if (!btn) return;
    if (runningAsApp()) {
      if (btn.parentNode) btn.parentNode.removeChild(btn);
      return;
    }
    btn.classList.remove('hidden');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
