(function () {
  // جوه تطبيق وصلة: كل نداءات الـAPI نسبية (/api/…) على نفس أصل appassets،
  // والتطبيق بيعترضها في shouldInterceptRequest ويمررها بكوكي الجلسة.
  // ?api= موجود للتجربة في متصفح عادي بس — مش مستخدم في النسخة اللي جوه التطبيق.
  var q = new URLSearchParams(location.search);
  var API = q.get('api') || '';
  if (API) {
    var orig = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.indexOf('/api/') === 0) return orig.call(window, API + url, init);
      return orig.call(window, input, init);
    };
  }
  var s = document.createElement('script');
  s.src = 'drive.js';
  s.onload = function () {
    var b = document.getElementById('boot');
    if (b) b.remove();
    if (window.WaslaDelivery) window.WaslaDelivery.open();
  };
  s.onerror = function () {
    var b = document.getElementById('boot');
    if (b) b.textContent = 'ملفات اللعبة مش موجودة';
  };
  document.body.appendChild(s);
})();
