// بوابة تحديث إجباري لتطبيق أندرويد المتثبّت.
// التطبيق بيحط نسخته في الـUser-Agent (WaslaAndroid/1.2)، فلو النسخة اللي عنده أقدم من
// آخر نسخة في /app/version.json بنقفل الشاشة كلها بشاشة تحديث، مفيش قفل ولا رجوع.
// متصفح عادي (من غير WaslaAndroid) مبيتأثرش خالص. ولو المانيفست مش مقروء، التطبيق بيفتح عادي
// لأن البوابة الأصلية جوه التطبيق من 1.5 وطالع.
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var m = /WaslaAndroid\/(\d+)\.(\d+)/.exec(ua);
  if (!m) return;
  var installed = m[1] + '.' + m[2];

  function parts(v) {
    return String(v || '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
  }
  function older(a, b) {
    var x = parts(a), y = parts(b);
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var p = x[i] || 0, q = y[i] || 0;
      if (p !== q) return p < q;
    }
    return false;
  }
  function clean(v) {
    var s = String(v || '');
    return /^\d{1,4}(\.\d{1,4}){0,2}$/.test(s) ? s : '';
  }

  var STYLE = '#forceUpdate{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;' +
    'justify-content:center;padding:22px;background:var(--bg,#0d1117);color:var(--text,#f4f7fb);' +
    'font-family:inherit;overscroll-behavior:contain;}' +
    '#forceUpdate .fu-card{width:min(360px,100%);background:var(--card,#151b24);border-radius:24px;' +
    'padding:26px 22px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.5);display:flex;' +
    'flex-direction:column;gap:10px;align-items:center;}' +
    '#forceUpdate .fu-ico{width:64px;height:64px;border-radius:20px;display:grid;place-items:center;' +
    'background:rgba(231,199,102,.14);color:#e7c766;margin-bottom:4px;}' +
    '#forceUpdate h2{margin:0;font-size:20px;}' +
    '#forceUpdate p{margin:0;font-size:14px;line-height:1.7;color:var(--muted,#9aa7b8);}' +
    '#forceUpdate .fu-vers{display:flex;gap:10px;justify-content:center;margin:6px 0 2px;font-size:13px;' +
    'color:var(--muted,#9aa7b8);}' +
    '#forceUpdate .fu-vers b{color:var(--text,#f4f7fb);font-weight:700;}' +
    '#forceUpdate a.fu-go{display:block;width:100%;margin-top:10px;padding:14px 18px;border-radius:16px;' +
    'background:#e7c766;color:#1a1408;font-weight:700;text-decoration:none;font-size:15px;}' +
    '#forceUpdate a.fu-go:active{transform:scale(.99);}' +
    'html.fu-lock,html.fu-lock body{overflow:hidden!important;height:100%;}';

  function show(latest) {
    if (document.getElementById('forceUpdate')) return;
    var st = document.createElement('style');
    st.id = 'forceUpdateStyle';
    st.textContent = STYLE;
    (document.head || document.documentElement).appendChild(st);

    var box = document.createElement('div');
    box.id = 'forceUpdate';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'لازم تحدّث التطبيق');

    var card = document.createElement('div');
    card.className = 'fu-card';
    var ico = document.createElement('div');
    ico.className = 'fu-ico';
    ico.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" ' +
      'stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 4v10"/><path d="M7.5 10.5 12 15l4.5-4.5"/><path d="M5 20h14"/></svg>';
    var h = document.createElement('h2');
    h.textContent = 'لازم تحدّث التطبيق';
    var p = document.createElement('p');
    p.textContent = 'النسخة اللي عندك قديمة ومش هتشتغل. نزّل آخر نسخة وثبّتها عشان تكمّل.';
    var vers = document.createElement('div');
    vers.className = 'fu-vers';
    var v1 = document.createElement('span');
    v1.append(document.createTextNode('عندك '));
    var b1 = document.createElement('b');
    b1.textContent = installed;
    v1.append(b1);
    var v2 = document.createElement('span');
    v2.append(document.createTextNode('الأحدث '));
    var b2 = document.createElement('b');
    b2.textContent = latest;
    v2.append(b2);
    vers.append(v1, v2);
    var go = document.createElement('a');
    go.className = 'fu-go';
    go.href = '/app/wasla.apk';
    go.setAttribute('download', 'wasla.apk');
    go.textContent = 'نزّل التحديث';
    card.append(ico, h, p, vers, go);
    box.appendChild(card);
    (document.body || document.documentElement).appendChild(box);
    document.documentElement.classList.add('fu-lock');

    // مفيش رجوع: أي محاولة رجوع بترجّع نفس الشاشة
    try { history.pushState({ fu: 1 }, '', location.href); } catch (e) { /* ignore */ }
    window.addEventListener('popstate', function () {
      try { history.pushState({ fu: 1 }, '', location.href); } catch (e) { /* ignore */ }
      var again = document.getElementById('forceUpdate');
      if (again) again.style.display = 'flex';
    });
  }

  function check() {
    fetch('/app/version.json', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (meta) {
        if (!meta) return; // مش عارفين آخر نسخة؟ منقفلش على حد
        var latest = clean(meta.versionName);
        if (!latest) return;
        if (older(installed, latest)) show(latest);
      })
      .catch(function () { /* الشبكة وقعت: التطبيق يفتح عادي */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check);
  else check();
})();
