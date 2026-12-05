/* وصلة: طبقة الإحساس السريع. مابتغيّرش أي شكل، بس بتخلي اللمس يردّ فورًا
   وبتخلي المتابعة تتحرك قبل ما السيرفر يرد. */
(function () {
  'use strict';

  // 1) ردّ فعل فوري: بنحط كلاس .tap على أي زر بيتلمس، ونشيله على طول.
  var last = null, timer = 0;
  function clear(el) {
    if (!el) return;
    el.classList.remove('tap');
    if (last === el) last = null;
  }
  function target(ev) {
    var t = ev.target;
    if (!t || !t.closest) return null;
    return t.closest('button, [data-tab], .act, .chip, a, [role="button"], .prof-tile, .plus-btn, .linkish');
  }
  document.addEventListener('pointerdown', function (ev) {
    var el = target(ev);
    if (!el || el.disabled) return;
    clear(last);
    el.classList.add('tap');
    last = el;
    clearTimeout(timer);
    timer = setTimeout(function () { clear(el); }, 260);
  }, { passive: true });
  document.addEventListener('pointerup', function () { clearTimeout(timer); timer = setTimeout(function () { clear(last); }, 90); }, { passive: true });
  document.addEventListener('pointercancel', function () { clearTimeout(timer); clear(last); }, { passive: true });
  document.addEventListener('scroll', function () { clear(last); }, { passive: true, capture: true });

  // 2) المتابعة بتتقلب في الشاشة على طول، والسيرفر بيأكد بعدين.
  document.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('#profFollow') : null;
    if (!btn) return;
    var on = btn.classList.contains('on');
    btn.classList.toggle('on', !on);
    btn.textContent = on ? 'تابع' : 'شيل المتابعة';
    var n = document.getElementById('stFollowers');
    if (n) {
      var cur = parseInt(String(n.textContent || '').replace(/[^\d٠-٩]/g, '').replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); }), 10);
      if (!isNaN(cur)) {
        var next = Math.max(0, cur + (on ? -1 : 1));
        var ar = String(next).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; });
        n.textContent = next > 999 ? (next / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : ar;
      }
    }
  }, true);

  // 3) قايمة التحميل بحجم البطاقة النهائي بدل شاشة فاضية.
  window.WaslaSkeleton = function (n) {
    var out = '';
    for (var i = 0; i < (n || 3); i++) {
      out += '<div class="skel-card" aria-hidden="true">' +
        '<div class="skel-row"><span class="skel-b skel-av"></span><span class="skel-b skel-l" style="width:38%"></span></div>' +
        '<span class="skel-b skel-l" style="width:72%"></span>' +
        '<span class="skel-b skel-box"></span>' +
        '</div>';
    }
    return out;
  };
})();
