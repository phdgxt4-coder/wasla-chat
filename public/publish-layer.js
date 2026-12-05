// نافذة النشر جوه شل التطبيق: نفس أسلوب الريلز — iframe على /publish?embed=1، من غير أي تنقل للصفحة.
(function () {
  var layer = document.getElementById('publish');
  var frame = document.getElementById('publishFrame');
  if (!layer || !frame) return;
  var returnTab = 'chat';

  function tabbar() { return document.querySelector('#app .tabbar'); }
  function fit() {
    var t = tabbar();
    var h = t && t.offsetParent !== null ? t.offsetHeight : 0;
    layer.style.bottom = h + 'px';
    layer.style.height = Math.max(0, (document.documentElement.clientHeight || window.innerHeight) - h) + 'px';
  }
  function activeTab() {
    var on = document.querySelector('#app .tabbar [data-tab].on');
    return on ? on.dataset.tab : 'chat';
  }
  function open(type) {
    returnTab = activeTab();
    layer.classList.remove('hidden');
    fit();
    window.addEventListener('resize', fit);
    var t = type === 'reel' || type === 'story' ? type : 'post';
    var url = '/publish?embed=1&type=' + encodeURIComponent(t);
    if (frame.dataset.on === '1' && frame.getAttribute('src') === url) {
      try { frame.contentWindow.postMessage({ wasla: 'publish-reset' }, location.origin); } catch (e) {}
    } else {
      frame.dataset.on = '1';
      frame.src = url;
    }
    document.body.style.overflow = 'hidden';
    try { frame.focus(); } catch (e) {}
    return true;
  }
  function close() {
    if (layer.classList.contains('hidden')) return false;
    layer.classList.add('hidden');
    frame.dataset.on = '0';
    frame.src = 'about:blank';
    document.body.style.overflow = '';
    window.removeEventListener('resize', fit);
    return true;
  }
  function isOpen() { return !layer.classList.contains('hidden'); }

  window.WaslaPublish = { open: open, close: close, isOpen: isOpen, returnTab: function () { return returnTab; } };

  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin) return;
    var d = e.data || {};
    if (d.wasla === 'publish-close') close();
    else if (d.wasla === 'publish-done') {
      var kind = d.kind === 'reel' || d.kind === 'story' ? d.kind : 'post';
      close();
      document.dispatchEvent(new CustomEvent('wasla:publish-done', { detail: { kind: kind } }));
    }
  });

  // لو اتضغط على تاب في الشريط السفلي والنافذة مفتوحة: اقفلها وسيب التاب يشتغل.
  document.addEventListener('click', function (e) {
    if (!isOpen()) return;
    var b = e.target && e.target.closest ? e.target.closest('#app .tabbar [data-tab]') : null;
    if (b) close();
  }, true);
})();
