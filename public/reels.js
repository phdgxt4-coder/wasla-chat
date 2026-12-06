// Reels has one renderer: /reels and /reels?embed=1 both use reels-page.js.
// This file only owns the shell, navigation and messages across the iframe.
(function () {
  'use strict';
  var root = document.getElementById('reels');
  var frame = document.getElementById('reelsFrame');
  var tabbarHome = null;
  if (!root || !frame) return;

  function moveTabbarIn() {
    var t = document.querySelector('.tabbar');
    if (!t || t.parentElement === root) return;
    tabbarHome = { parent: t.parentElement, next: t.nextSibling };
    t.classList.add('tabbar-on-reels');
    root.appendChild(t);
  }
  function moveTabbarBack() {
    var t = root.querySelector('.tabbar');
    if (!t || !tabbarHome) return;
    t.classList.remove('tabbar-on-reels');
    if (tabbarHome.next && tabbarHome.next.parentElement === tabbarHome.parent) tabbarHome.parent.insertBefore(t, tabbarHome.next);
    else tabbarHome.parent.appendChild(t);
    tabbarHome = null;
  }
  function tell(data) {
    try { frame.contentWindow.postMessage(data, location.origin); } catch (e) {}
  }
  function fitFrame() {
    var t = document.querySelector('.tabbar');
    var h = t && t.offsetParent !== null ? t.offsetHeight : 0;
    var vh = document.documentElement.clientHeight || window.innerHeight;
    frame.style.bottom = h + 'px';
    frame.style.height = Math.max(0, vh - h) + 'px';
  }
  function stop() {
    if (frame.dataset.on === '1') tell({ wasla: 'stop' });
  }
  function openAt(id) {
    var wasHidden = root.classList.contains('hidden');
    root.classList.remove('hidden');
    root.classList.add('embedded');
    document.body.style.overflow = 'hidden';
    moveTabbarIn();
    fitFrame();
    window.addEventListener('resize', fitFrame);
    var want = Number(id) || 0;
    if (frame.dataset.on !== '1') {
      frame.dataset.on = '1';
      frame.src = '/reels?embed=1' + (want ? '&post=' + want : '');
    } else if (want) tell({ wasla: 'reel', id: want });
    else if (wasHidden) tell({ wasla: 'resume' });
    return true;
  }
  function close() {
    stop();
    root.classList.add('hidden');
    moveTabbarBack();
    document.body.style.overflow = '';
    window.removeEventListener('resize', fitFrame);
    if (window.WaslaAudio) window.WaslaAudio.stopAll();
    var app = window.WaslaApp;
    var tab = (app && app.state && app.state.tab) || 'explore';
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
  }
  window.WaslaReels = { open: function () { return openAt(0); }, openAt: openAt, close: close };
  var btn = document.getElementById('reelsBtn');
  if (btn) btn.addEventListener('click', function () { openAt(0); });
  var closeBtn = document.getElementById('reelsClose');
  if (closeBtn) closeBtn.addEventListener('click', close);
  var postBtn = document.getElementById('reelsPost');
  if (postBtn) postBtn.addEventListener('click', function () { if (window.WaslaPublish) window.WaslaPublish.open('reel'); });
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || e.source !== frame.contentWindow || !e.data) return;
    var data = e.data;
    if (data.wasla === 'audio') {
      if (window.WaslaAudio) window.WaslaAudio.stopAll();
    } else if (data.wasla === 'share') {
      var id = Number(data.id) || 0;
      if (!id) return;
      close();
      if (window.WaslaApp && window.WaslaApp.shareReel) window.WaslaApp.shareReel(id);
    }
  });
  document.addEventListener('play', function (e) {
    if (!root.classList.contains('hidden') && !root.contains(e.target)) stop();
  }, true);
})();
