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

  // دوس على الصف في الإعدادات = طلب الإذن والاشتراك. ده الطريق الوحيد للي ما بعتش ولا استلم رسالة
  // ولا بدأ مكالمة، عشان يقدر ياخد إشعارات المكالمات.
  function askNow() {
    if (!supported || asking) return;
    var p = (window.Notification && Notification.permission) || 'default';
    if (p === 'granted') { subscribe(); return; }
    if (p === 'denied') { renderRow(); return; }
    asking = true;
    ls(KEY, 'asked');
    var done = function () { asking = false; subscribe(); renderRow(); };
    try {
      var out = Notification.requestPermission(done);
      if (out && out.then) out.then(done, function () { asking = false; renderRow(); });
    } catch (e) { asking = false; renderRow(); }
  }
  // صف الإشعارات في الإعدادات: بنبنيه هنا عشان يبقى زرار حقيقي بنفس شكل باقي الصفوف
  // (أيقونة، عنوان، سطر تحت العنوان، سهم) — وده الطريق الوحيد لمستخدم ما بعتش رسالة ولا بدأ مكالمة.
  var built = false;
  function buildRow(r) {
    if (built) return;
    built = true;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'pushBtn';
    b.className = 'set-sum';
    b.innerHTML = '<span class="set-ico" aria-hidden="true"><svg viewBox="0 0 24 24">'
      + '<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg></span>'
      + '<span class="set-t">الإشعارات<small id="pushState" style="display:block;font-weight:400;font-size:12px;line-height:1.5;color:var(--muted);margin-top:3px"></small></span>'
      + '<svg class="set-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
    r.textContent = '';
    r.appendChild(b);
    b.addEventListener('click', askNow);
  }
  function renderRow() {
    var r = row();
    if (!r) return;
    if (!supported) { r.hidden = true; r.classList.add('hidden'); return; }
    var p = (window.Notification && Notification.permission) || 'default';
    // الصف في الإعدادات بيظهر بالـ hidden attribute، مش بالكلاس بس
    r.hidden = false;
    r.classList.remove('hidden');
    buildRow(r);
    var s = stateEl();
    if (!s) return;
    if (p === 'denied') {
      s.textContent = 'الإشعارات مقفولة على الجهاز ده. افتح إعدادات كروم ← الإشعارات وشغّلها لوصلة، وبعدها هتوصل الرسايل والمكالمات وانت بره التطبيق.';
    } else if (p === 'granted') {
      s.textContent = 'الإشعارات مفعّلة على الجهاز ده.';
    } else {
      s.textContent = 'دوس هنا عشان تفعّل الإشعارات، وتوصل الرسايل والمكالمات وانت بره التطبيق.';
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

  window.WaslaPush = { maybeAsk: maybeAsk, askNow: askNow, render: renderRow, supported: supported };
  document.addEventListener('DOMContentLoaded', renderRow);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) renderRow(); });
  // Already granted from a previous visit: keep the server row fresh without asking anything.
  if (supported && Notification.permission === 'granted') setTimeout(subscribe, 1500);
})();
