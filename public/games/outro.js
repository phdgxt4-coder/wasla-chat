/* games/outro.js — إيقاع نهاية الجولة، توقيت واحد لكل الألعاب.
   التسلسل: آخر حدث ← ٤٠٠ مللي ← شاشة النتيجة ← عدّاد ١.٢ ثانية ← المكافآت ← ٢.٥ ثانية ← رجوع للوبي.
   الموسيقى الختامية ٤ ثواني بتخف تدريجيًا، وبتشتغل من ملف مسجل لو موجود (مفيش توليد على الطاير).
   الأرقام مؤقتة من صاحب المشروع لحد ما يوصل مقطع وي بلاي ونظبطها على الحقيقي. */
(function () {
  var T = {
    resultDelayMs: 400,   // بين آخر حدث وظهور شاشة النتيجة
    counterMs: 1200,      // مدة العدّاد
    rewardsDelayMs: 0,    // المكافآت تظهر بعد العدّاد مباشرة
    backToLobbyMs: 2500,  // من ظهور المكافآت للرجوع للوبي
    musicMs: 4000,        // مدة الموسيقى الختامية
    musicSrc: '/games/audio/outro.mp3'
  };
  var timers = [], music = null, raf = 0;

  function clear() {
    timers.forEach(clearTimeout); timers = [];
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (music) { try { music.pause(); } catch (e) {} music = null; }
  }
  function later(fn, ms) { timers.push(setTimeout(fn, ms)); }

  // العدّاد: من 0 لـ value خلال counterMs، بأرقام لاتينية عشان المحاذاة
  function countTo(node, value, done) {
    var started = 0;
    function step(now) {
      if (!started) started = now;
      var p = Math.min(1, (now - started) / T.counterMs);
      node.textContent = String(Math.round(value * p));
      if (p < 1) raf = requestAnimationFrame(step);
      else { raf = 0; if (done) done(); }
    }
    raf = requestAnimationFrame(step);
  }

  function playMusic() {
    try {
      music = new Audio(T.musicSrc);
      music.preload = 'auto';
      music.volume = 0.9;
      var p = music.play();
      if (p && p.catch) p.catch(function () {});
      // تخفيت تدريجي على ٤ ثواني
      var start = Date.now();
      var fade = setInterval(function () {
        if (!music) { clearInterval(fade); return; }
        var left = 1 - (Date.now() - start) / T.musicMs;
        if (left <= 0) { clearInterval(fade); try { music.pause(); } catch (e) {} music = null; return; }
        try { music.volume = Math.max(0, Math.min(0.9, left * 0.9)); } catch (e) {}
      }, 100);
      timers.push(fade);
    } catch (e) { /* الملف مش موجود: بنكمل من غير موسيقى */ }
  }

  /* run({
       showResult: fn,        // يرسم شاشة النتيجة (بعد ٤٠٠ مللي)
       counterNode: element,  // العنصر اللي بيتحرك فيه العدّاد
       score: number,         // القيمة النهائية للعدّاد
       showRewards: fn,       // بعد العدّاد
       backToLobby: fn,       // بعد ٢.٥ ثانية — اختياري
       music: bool            // موسيقى ختامية ٤ ثواني
     }) */
  function run(o) {
    o = o || {};
    clear();
    later(function () {
      if (o.showResult) o.showResult();
      var afterCount = function () {
        if (o.showRewards) later(o.showRewards, T.rewardsDelayMs);
        if (o.backToLobby) later(o.backToLobby, T.backToLobbyMs);
      };
      if (o.counterNode && typeof o.score === 'number') countTo(o.counterNode, o.score, afterCount);
      else afterCount();
      if (o.music !== false) playMusic();
    }, T.resultDelayMs);
  }

  window.WaslaOutro = { run: run, clear: clear, timings: T };
})();
