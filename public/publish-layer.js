// نافذة النشر جوه شل التطبيق: نفس أسلوب الريلز — iframe على /publish?embed=1، من غير أي تنقل للصفحة.
(function () {
  var layer = document.getElementById('publish');
  var frame = document.getElementById('publishFrame');
  if (!layer || !frame) return;
  var returnTab = 'chat';

  // لما الريلز بتفتح، شريط التابات بيتنقل جوه #reels — فبندوّر عليه في الشل كله، مش تحت #app بس،
  // وإلا الأوفرلاي بياخد الشاشة كلها ويغطّي التابات.
  function tabbar() { return document.querySelector('#app .tabbar') || document.querySelector('.tabbar'); }
  // على الموبايل شريط التابات تحت، وعلى الشاشة الكبيرة بيبقى عمود جانبي: النافذة بتاخد المساحة الباقية.
  function fit() {
    var t = tabbar();
    var r = t && t.offsetParent !== null ? t.getBoundingClientRect() : null;
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var vh = document.documentElement.clientHeight || window.innerHeight;
    if (r && r.height > vh * 0.5) {
      layer.style.top = '0';
      layer.style.bottom = '0';
      layer.style.left = '0';
      layer.style.right = Math.max(0, Math.round(vw - r.left)) + 'px';
      layer.style.width = '';
      layer.style.height = '';
    } else {
      var h = r ? r.height : 0;
      layer.style.top = '0';
      layer.style.left = '0';
      layer.style.right = '0';
      layer.style.bottom = 'auto';
      layer.style.width = '';
      layer.style.height = Math.max(0, vh - h) + 'px';
    }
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
