// Optional app features are not needed on login/unlock. Load them before the
// authenticated app becomes interactive, in the same order as the old tags.
(function () {
  var ready = false, pending = null;
  function script(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = resolve;
      s.onerror = function () { s.remove(); reject(new Error('feature_load_failed')); };
      document.body.appendChild(s);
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
