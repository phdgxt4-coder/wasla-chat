/* صوت واحد بس في التطبيق كله: أول ما حاجة تشتغل، أي صوت تاني بيقف.
   وكمان الصوت بيقف لو المشغّل خرج من الشاشة. */
(function () {
  var cur = null;
  function pauseEl(el) { try { el.pause(); } catch (e) {} }
  function all() { return document.querySelectorAll('audio,video'); }
  function own(a) {
    if (!a) return;
    if (cur && cur !== a) pauseEl(cur);
    var list = all();
    for (var i = 0; i < list.length; i++) if (list[i] !== a) pauseEl(list[i]);
    cur = a;
  }
  function release(a) { if (cur === a) cur = null; }
  function stopAll() {
    if (cur) pauseEl(cur);
    cur = null;
    var list = all();
    for (var i = 0; i < list.length; i++) pauseEl(list[i]);
  }
  var io = null;
  if (window.IntersectionObserver) {
    io = new IntersectionObserver(function (es) {
      for (var i = 0; i < es.length; i++) {
        var e = es[i];
        if (e.isIntersecting || !e.target.__wsAu) continue;
        var a = e.target.__wsAu();
        if (a && !a.paused) pauseEl(a);
        if (a && cur === a) cur = null;
      }
    }, { threshold: 0 });
  }
  function watch(box, getter) {
    if (!io || !box || typeof getter !== 'function') return;
    box.__wsAu = getter;
    io.observe(box);
  }
  window.WaslaAudio = { own: own, release: release, stopAll: stopAll, watch: watch };
})();
