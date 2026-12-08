/* مشغّل صفحة المنشور: نفس لغة مشغّل الريلز (زر دايرة، شريط تقدم رفيع، وقت، كتم، تكبير).
   ملف خارجي لأن سياسة الأمان عندنا بتمنع السكربتات المدمجة. */
(function () {
  function fmt(s) {
    s = Math.max(0, Math.floor(s || 0));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  var all = document.querySelectorAll('.plr');
  for (var i = 0; i < all.length; i++) {
    (function (w) {
      var v = w.querySelector('video');
      if (!v) return;
      var big = w.querySelector('.plr-big');
      var play = w.querySelector('.plr-play');
      var tm = w.querySelector('.plr-time');
      var sk = w.querySelector('.plr-seek');
      var fi = sk ? sk.querySelector('i') : null;
      var mu = w.querySelector('.plr-mute');
      var fs = w.querySelector('.plr-fs');
      function sync() {
        var d = v.duration || 0;
        if (fi) fi.style.width = (d ? (v.currentTime / d * 100) : 0) + '%';
        if (tm) tm.textContent = fmt(v.currentTime) + ' / ' + fmt(d);
        w.classList.toggle('playing', !v.paused);
        if (play) play.textContent = v.paused ? '\u25B6' : '\u275A\u275A';
      }
      function toggle() {
        if (v.paused) {
          var q = v.play();
          if (q && q.catch) q.catch(function () {});
        } else {
          v.pause();
        }
      }
      if (big) big.onclick = toggle;
      if (play) play.onclick = toggle;
      v.onclick = toggle;
      v.addEventListener('timeupdate', sync);
      v.addEventListener('loadedmetadata', sync);
      v.addEventListener('durationchange', sync);
      v.addEventListener('canplay', sync);
      v.addEventListener('play', sync);
      v.addEventListener('pause', sync);
      if (sk) {
        sk.onclick = function (e) {
          var r = sk.getBoundingClientRect();
          var x = (e.clientX - r.left) / r.width;
          if (v.duration) v.currentTime = Math.min(v.duration, Math.max(0, x * v.duration));
          sync();
        };
      }
      if (mu) {
        mu.onclick = function () {
          v.muted = !v.muted;
          mu.textContent = v.muted ? '\uD83D\uDD07' : '\uD83D\uDD0A';
        };
      }
      if (fs) {
        fs.onclick = function () {
          if (document.fullscreenElement) document.exitFullscreen();
          else if (w.requestFullscreen) w.requestFullscreen();
        };
      }
      sync();
      setTimeout(sync, 60);
      setTimeout(sync, 400);
    })(all[i]);
  }
})();
