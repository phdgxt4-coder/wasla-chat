/* وصلة — سلوك مشترك لمكونات نظام التصميم (المرحلة A).
   1) أي شيت (.sheet جوه .sheet-back) يتقفل بالسحب لتحت من المقبض أو من راس الشيت.
      القفل بيعدّي على نفس طريق الضغط على الخلفية، فكل شيت بيقفل بالكود بتاعه هو (مفيش منطق جديد).
   العدادات المختصرة موجودة في app.js (fmtCount: «1.2 ألف»): مفيش نسخة تانية هنا عشان مفيش إنجليزي في الواجهة. */
(() => {
  const reduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const INTERACTIVE = 'input, textarea, select, button, a, [contenteditable], [role="slider"], .wp-prev, canvas, video';
  let drag = null;

  function start(e) {
    if (e.button !== undefined && e.button !== 0) return;
    const sheet = e.target.closest && e.target.closest('.sheet');
    if (!sheet || !sheet.parentElement || !sheet.parentElement.classList.contains('sheet-back')) return;
    const onGrab = !!e.target.closest('.sheet-grab');
    if (!onGrab) {
      // من راس الشيت بس (أول 56px) ولما الشيت نفسه مش متسكرل، ومن غير ما نخطف لمسة على زرار أو سلايدر
      if (e.target.closest(INTERACTIVE)) return;
      const top = sheet.getBoundingClientRect().top;
      if (e.clientY - top > 56 || sheet.scrollTop > 0) return;
    }
    drag = { sheet, back: sheet.parentElement, y0: e.clientY, t0: performance.now(), dy: 0, id: e.pointerId };
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = Math.max(0, e.clientY - drag.y0);
    if (!drag.on && dy < 6) return;
    if (!drag.on) { drag.on = true; drag.sheet.classList.add('ui-dragging'); try { drag.sheet.setPointerCapture(e.pointerId); } catch (_) {} }
    drag.dy = dy;
    drag.sheet.style.transform = 'translateY(' + dy + 'px)';
    e.preventDefault();
  }
  function end(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag; drag = null;
    if (!d.on) return;
    const dt = Math.max(1, performance.now() - d.t0);
    const fast = d.dy / dt > 0.6 && d.dy > 30;
    const far = d.dy > Math.min(140, d.sheet.offsetHeight * 0.3);
    d.sheet.classList.remove('ui-dragging');
    if (fast || far) {
      const close = () => d.back.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      if (reduce()) { close(); return; }
      d.sheet.classList.add('ui-settle');
      d.sheet.style.transform = 'translateY(100%)';
      setTimeout(close, 190);
    } else {
      d.sheet.classList.add('ui-settle');
      d.sheet.style.transform = '';
      setTimeout(() => d.sheet.classList.remove('ui-settle'), 220);
    }
  }
  document.addEventListener('pointerdown', start, { passive: true });
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', end, { passive: true });
  document.addEventListener('pointercancel', end, { passive: true });

  // 2) ردود فعل الزراير الاجتماعية: لايك = نبضة + قلوب صغيرة بتطير، متابعة = نبضة.
  //    بنسمع بعد ما app.js يغيّر الحالة (microtask)، فمفيش أي تغيير في منطق اللايك نفسه.
  function burst(btn) {
    if (reduce()) return;
    btn.classList.remove('pb-pop'); void btn.offsetWidth; btn.classList.add('pb-pop');
    setTimeout(() => btn.classList.remove('pb-pop'), 380);
    if (getComputedStyle(btn).position === 'static') btn.style.position = 'relative';
    const b = document.createElement('span'); b.className = 'pb-burst'; b.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6 + Math.random() * 0.5, r = 18 + Math.random() * 10;
      const dot = document.createElement('i');
      dot.style.setProperty('--dx', Math.cos(a) * r + 'px'); dot.style.setProperty('--dy', Math.sin(a) * r + 'px');
      b.appendChild(dot);
    }
    btn.appendChild(b);
    setTimeout(() => b.remove(), 560);
  }
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('.like-post, .bubble .like, #profFollow, .reels .act[data-a="like"]');
    if (!t) return;
    setTimeout(() => {
      const on = t.classList.contains('on') || t.getAttribute('aria-pressed') === 'true';
      if (on) burst(t);
    }, 0);
  });

})();
