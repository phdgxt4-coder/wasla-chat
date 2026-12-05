// Wasla PWA: registers the service worker and offers the install button when the browser allows it.
(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    });
  }

  var deferred = null;
  var btn = null;
  var timer = null;

  function hide() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
    btn = null;
  }

  function show() {
    if (btn || !deferred) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'ثبّت وصلة على الموبايل';
    btn.setAttribute('aria-label', 'تثبيت التطبيق على الشاشة');
    btn.style.cssText = 'position:fixed;inset-inline:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9999;' +
      'padding:12px 14px;border:0;border-radius:14px;background:#2DD4BF;color:#06231F;' +
      'font:600 15px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35)';
    btn.addEventListener('click', function () {
      if (!deferred) return hide();
      var p = deferred;
      deferred = null;
      hide();
      p.prompt();
      if (p.userChoice && p.userChoice.then) p.userChoice.then(function () {}, function () {});
    });
    document.body.appendChild(btn);
    timer = setTimeout(hide, 25000);
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    setTimeout(show, 1200);
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    hide();
  });
})();
