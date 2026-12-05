// Wasla: service worker for installability, plus the "download the app" button in the top bar.
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    });
  }

  function runningAsApp() {
    var ua = navigator.userAgent || '';
    if (/WaslaAndroid/i.test(ua)) return true;               // the android wrapper itself
    if (/;\s*wv\)/i.test(ua)) return true;                   // any android webview
    if (window.navigator.standalone === true) return true;   // iOS home screen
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
