// معاينة محلية: بتفتح الشاشة لوحدها. الملف منفصل لأن CSP في التطبيق بيمنع السكربت المضمّن.
// Local preview boot. A separate file because the app's CSP blocks inline scripts.
(function () {
  var q = new URLSearchParams(location.search);
  window.WaslaBustan.open();
  if (q.get('screen')) {
    setTimeout(function () { try { window.WaslaBustan._S.screen = q.get('screen'); window.WaslaBustan.render(); } catch (e) { /* ignore */ } }, 600);
  }
})();
