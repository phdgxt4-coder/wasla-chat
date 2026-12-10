// زرار «رسايل جديدة ↓»: لو المستخدم طالع فوق بيقرا ووصلت رسايل، مابنشدّوش لتحت غصب عنه،
// وبيظهر زرار صغير بعدد الجديد. الضغط عليه بينزل لآخر الشات، والوصول لتحت بيخفيه.
(function () {
  'use strict';
  function attach(box) {
    if (!box || box.__jump) return box && box.__jump;
    const host = box.parentElement;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'jump-new hidden';
    btn.setAttribute('aria-live', 'polite');
    host.appendChild(btn);
    let count = 0;
    const atEnd = () => box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    function paint() {
      btn.classList.toggle('hidden', !count);
      btn.textContent = count === 1 ? 'رسالة جديدة ↓' : (count > 99 ? '+99 رسالة جديدة ↓' : count + ' رسايل جديدة ↓');
      btn.setAttribute('aria-label', btn.textContent.replace(' ↓', '') + '، انزل لآخر الشات');
      // فوق الكومبوزر بالظبط، أياً كان ارتفاعه
      btn.style.bottom = (host.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + 12) + 'px';
    }
    function hide() { if (count) { count = 0; paint(); } }
    btn.addEventListener('click', () => { box.scrollTo({ top: box.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); hide(); });
    box.addEventListener('scroll', () => { if (count && atEnd()) hide(); }, { passive: true });
    box.__jump = { notify(n) { if (n > 0 && !atEnd()) { count += n; paint(); } }, hide, atEnd };
    return box.__jump;
  }
  window.WaslaJump = { attach };
})();
