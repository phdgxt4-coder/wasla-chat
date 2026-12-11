// Optional app features are not needed on login/unlock. Load them before the
// authenticated app becomes interactive, in the same order as the old tags.
(function () {
  var ready = false, pending = null;
  // سكربت الميزة بيتحمّل مرة، ولو فشل (نافذة نشر، نت قطع) بنجرب تاني قبل ما نستسلم:
  // من غير كده فشل سكربت واحد بيسيب التطبيق على شاشة التحميل.
  function scriptOnce(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = resolve;
      s.onerror = function () { s.remove(); reject(new Error('feature_load_failed')); };
      document.body.appendChild(s);
    });
  }
  function script(src) {
    return scriptOnce(src).catch(function () {
      return new Promise(function (r) { setTimeout(r, 900); }).then(function () { return scriptOnce(src); });
    });
  }
  window.WaslaFeatures = {
    isReady: function () { return ready; },
    load: function () {
      if (ready) return Promise.resolve();
      if (pending) return pending;
      var steps = [['WaslaStories', '/stories.js'], ['WaslaGroups', '/groups.js'], ['WaslaReels', '/reels.js'], ['WaslaPublish', '/publish-layer.js']];
      pending = steps.reduce(function (p, step) {
        return p.then(function () { if (!window[step[0]]) return script(step[1]); });
      }, Promise.resolve()).then(function () { ready = true; }, function (err) { pending = null; throw err; });
      return pending;
    }
  };
})();
