// Web Push for the browser path. The ask comes after the first message, never at signup.
// After a denial we stop asking and say one plain line in settings instead.
(function () {
  'use strict';
  var KEY = 'wpush_asked';
  var supported = !!(window.PushManager && navigator.serviceWorker && window.Notification);
  var asking = false, subbing = false;

  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function row() { return document.getElementById('pushRow'); }
  function stateEl() { return document.getElementById('pushState'); }

  function renderRow() {
    var r = row(), s = stateEl();
    if (!r || !s) return;
    if (!supported) { r.classList.add('hidden'); return; }
    var p = (window.Notification && Notification.permission) || 'default';
    if (p === 'denied') {
      r.classList.remove('hidden');
      s.textContent = 'الإشعارات مقفولة على الجهاز ده. افتح إعدادات كروم ← الإشعارات وشغّلها لوصلة، وبعدها هتوصل الرسايل وانت بره التطبيق.';
    } else if (p === 'granted') {
      r.classList.remove('hidden');
      s.textContent = 'الإشعارات مفعّلة على الجهاز ده.';
    } else {
      r.classList.remove('hidden');
      s.textContent = 'لسه مفتوحة. هنسألك عليها بعد أول رسالة تبعتها أو توصلك.';
    }
  }

  function keyBytes(b64) {
    var pad = '='.repeat((4 - (b64.length % 4)) % 4);
    var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function send(url, body) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body || {}) });
  }

  function subscribe() {
    if (subbing || !supported) return Promise.resolve();
    subbing = true;
    return navigator.serviceWorker.ready.then(function (reg) {
      return fetch('/api/push/key', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (k) {
        if (!k || !k.key) return null;
        return reg.pushManager.getSubscription().then(function (old) {
          if (old) return old;
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(k.key) });
        });
      }).then(function (sub) {
        if (!sub) return null;
        return send('/api/push/subscribe', { subscription: sub.toJSON ? sub.toJSON() : sub });
      });
    }).catch(function () { /* no push on this device; the app works as before */ })
      .then(function () { subbing = false; renderRow(); }, function () { subbing = false; renderRow(); });
  }

  // Called after a message is sent or received, never at signup.
  function maybeAsk() {
    if (!supported || asking) return;
    var p = Notification.permission;
    if (p === 'granted') { subscribe(); return; }
    if (p === 'denied') { ls(KEY, 'denied'); renderRow(); return; }
    if (ls(KEY)) { renderRow(); return; }
    asking = true;
    ls(KEY, 'asked');
    var done = function (res) {
      asking = false;
      if (res === 'granted') subscribe(); else renderRow();
    };
    try {
      var out = Notification.requestPermission(done);
      if (out && out.then) out.then(done, function () { asking = false; renderRow(); });
    } catch (e) { asking = false; renderRow(); }
  }

  window.WaslaPush = { maybeAsk: maybeAsk, render: renderRow, supported: supported };
  document.addEventListener('DOMContentLoaded', renderRow);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) renderRow(); });
  // Already granted from a previous visit: keep the server row fresh without asking anything.
  if (supported && Notification.permission === 'granted') setTimeout(subscribe, 1500);
})();
