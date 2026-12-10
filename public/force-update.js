// شريط "فيه نسخة جديدة" لتطبيق أندرويد المتثبّت.
// التطبيق بيحط نسخته في الـUser-Agent (WaslaAndroid/1.2)، فلو النسخة اللي عنده أقدم من
// آخر نسخة في /app/version.json بنطلع شريط صغير فوق: بيفتح تحميل الـapk، وليه X بيقفله
// للجلسة دي. مفيش قفل خالص — التطبيق بيفضل شغال زي واتساب، اللي مش بيحدّث بيخسر الجديد بس.
// متصفح عادي (من غير WaslaAndroid) مبيشوفش حاجة. ولو المانيفست مش مقروء، منعملش حاجة.
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var m = /WaslaAndroid\/(\d+)\.(\d+)/.exec(ua);
  if (!m) return;
  var installed = m[1] + '.' + m[2];
  var SEEN = 'wasla:newver:' + installed;
  // من 1.7 وطالع التطبيق نفسه بيسأل "تحديث الآن / بعدين" جواه، فشريط الويب بيبقى تنبيه مكرر —
  // بنسيبه للتثبيتات القديمة (1.2–1.6) اللي ملهاش برومبت أصلي.
  var NATIVE_PROMPT_FROM = '1.7';
  try { if (sessionStorage.getItem(SEEN) === '1') return; } catch (e) { /* التخزين مقفول */ }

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
  if (!older(installed, NATIVE_PROMPT_FROM)) return;

  function clean(v) {
    var s = String(v || '');
    return /^\d{1,4}(\.\d{1,4}){0,2}$/.test(s) ? s : '';
  }

  var STYLE = '#newVerBar{position:fixed;top:0;left:0;right:0;z-index:900;display:flex;align-items:center;' +
    'gap:8px;padding:9px 12px;background:#20313f;color:#f4f7fb;font-family:inherit;font-size:13.5px;' +
    'border-bottom:1px solid rgba(255,255,255,.08);box-shadow:0 6px 18px rgba(0,0,0,.25);}' +
    '#newVerBar a{flex:1;display:flex;align-items:center;gap:8px;min-width:0;color:#f4f7fb;' +
    'text-decoration:none;font-weight:600;}' +
    '#newVerBar a span.up{color:#e7c766;font-weight:700;white-space:nowrap;}' +
    '#newVerBar a span.tx{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}' +
    '#newVerBar button.x{flex:0 0 auto;width:30px;height:30px;border:0;border-radius:50%;background:transparent;' +
    'color:#9aa7b8;font-size:18px;line-height:1;cursor:pointer;}' +
    'html.has-newver #app,html.has-newver .screen{box-sizing:border-box;padding-top:var(--fu-h,46px);}';

  function mount(latest) {
    if (document.getElementById('newVerBar')) return;
    var st = document.createElement('style');
    st.id = 'newVerStyle';
    st.textContent = STYLE;
    (document.head || document.documentElement).appendChild(st);

    var bar = document.createElement('div');
    bar.id = 'newVerBar';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');

    var go = document.createElement('a');
    go.href = '/app/wasla.apk';
    go.setAttribute('download', 'wasla.apk');
    go.setAttribute('aria-label', 'نزّل نسخة جديدة من وصلة');
    var tx = document.createElement('span');
    tx.className = 'tx';
    tx.textContent = 'فيه نسخة جديدة من وصلة';
    var up = document.createElement('span');
    up.className = 'up';
    up.textContent = '· تحديث';
    go.append(tx, up);

    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'x';
    x.setAttribute('aria-label', 'اقفل الشريط');
    x.textContent = '×';
    x.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      try { sessionStorage.setItem(SEEN, '1'); } catch (e) { /* ignore */ }
      bar.remove();
      document.documentElement.classList.remove('has-newver');
      document.documentElement.style.removeProperty('--fu-h');
    });

    bar.append(go, x);
    (document.body || document.documentElement).appendChild(bar);
    // بنحجز مساحة الشريط فوق المحتوى عشان ميتغطّاش التوب بار ولا أي تاب
    var h = Math.max(38, Math.round(bar.getBoundingClientRect().height || 46));
    document.documentElement.style.setProperty('--fu-h', h + 'px');
    document.documentElement.classList.add('has-newver');
    bar.dataset.latest = latest;
  }

  function check() {
    fetch('/app/version.json', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (meta) {
        if (!meta) return; // مش عارفين آخر نسخة؟ منعملش حاجة
        var latest = clean(meta.versionName);
        if (!latest) return;
        if (older(installed, latest)) mount(latest);
      })
      .catch(function () { /* الشبكة وقعت: منعملش حاجة */ });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check);
  else check();
})();
