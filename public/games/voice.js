/* games/voice.js — تعليق صوتي قصير أول مرة تفتح فيها كل لعبة.
   - بيتشغّل على دوسة الكارت نفسها (لفة المستخدم)، عشان المتصفح يسمح بالصوت.
   - لو المتصفح رفض التشغيل، مانعلّمش اللعبة إنها اتسمعت، فبيتجرّب تاني المرة الجاية.
   - صوت واحد بس في التطبيق: بنوقف أي صوت شغّال قبل ما نبدأ. */
(function () {
  var KEY = 'wasla.gv.';
  var FILES = {
    draw: '/games/voice/draw.mp3',
    rlg: '/games/voice/kkcn.mp3',
    bustan: '/games/voice/farm.mp3',
    airlines: '/games/voice/airlines.mp3',
    football: '/games/voice/fc12.mp3',
    racing: '/games/voice/racing.mp3',
    delivery: '/games/voice/delivery.mp3',
    crew: '/games/voice/crew.mp3',
    million: '/games/voice/million.mp3',
    omtv: '/games/voice/omtv.mp3'
  };
  var current = null;
  function heard(id) { try { localStorage.setItem(KEY + id, '1'); } catch (e) { /* التخزين ممكن يكون مقفول */ } }
  function play(id) {
    var src = FILES[id];
    if (!src) return;
    try { if (localStorage.getItem(KEY + id)) return; } catch (e) { /* التخزين مقفول: بنشغّل برضه */ }
    try { if (window.WaslaAudio && window.WaslaAudio.stopAll) window.WaslaAudio.stopAll(); } catch (e) { /* مفيش مشغّل */ }
    try {
      if (current) { try { current.pause(); } catch (e) {} current = null; }
      var a = new Audio(src);
      a.preload = 'auto';
      current = a;
      a.addEventListener('ended', function () { heard(id); if (current === a) current = null; }, { once: true });
      a.addEventListener('error', function () { heard(id); if (current === a) current = null; }, { once: true });
      var p = a.play();
      if (p && p.catch) p.catch(function () { if (current === a) current = null; });
    } catch (e) { heard(id); }
  }
  window.WaslaGameVoice = { play: play };
})();
