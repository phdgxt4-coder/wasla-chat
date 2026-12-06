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
  // رفع شغال في الخلفية: الـ iframe بيفضل عايش (مخفي) عشان الـ XHR مايتقطعش، والدايرة بتبان برا.
  var bg = { on: false, stage: '', pct: 0, msg: '', kind: 'post' };
  var ring = null;
  var C = 2 * Math.PI * 20;
  function ensureRing() {
    if (ring) return ring;
    ring = document.createElement('button');
    ring.type = 'button';
    ring.id = 'pubRing';
    ring.className = 'hidden';
    ring.innerHTML = '<svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true"><circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="4"/><circle id="pubRingArc" cx="24" cy="24" r="20" fill="none" stroke="#d4a64a" stroke-width="4" stroke-linecap="round" transform="rotate(-90 24 24)" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"/></svg><span id="pubRingTxt">0%</span>';
    ring.onclick = function () { reveal(); };
    document.body.appendChild(ring);
    return ring;
  }
  function paintRing() {
    var r = ensureRing();
    if (!bg.on) { r.classList.add('hidden'); return; }
    r.classList.remove('hidden');
    r.classList.toggle('err', bg.stage === 'error');
    var arc = r.querySelector('#pubRingArc'), txt = r.querySelector('#pubRingTxt');
    var pct = Math.max(0, Math.min(100, bg.pct || 0));
    arc.setAttribute('stroke-dashoffset', (C * (1 - pct / 100)).toFixed(2));
    txt.textContent = bg.stage === 'error' ? '!' : pct + '%';
    r.setAttribute('aria-label', bg.stage === 'error' ? 'الرفع وقف. دوس ترجع' : 'جاري رفع الريل ' + pct + '%. دوس ترجع');
    r.title = bg.stage === 'error' ? bg.msg : '';
  }
  function reveal() {
    layer.style.visibility = ''; layer.style.pointerEvents = '';
    bg.on = false; paintRing();
    document.body.style.overflow = 'hidden';
    window.addEventListener('resize', fit);
    fit();
  }
  function uploading() { return bg.stage === 'prep' || bg.stage === 'upload' || bg.stage === 'error'; }
  function hideKeepAlive() {
    layer.style.visibility = 'hidden'; layer.style.pointerEvents = 'none';
    document.body.style.overflow = '';
    window.removeEventListener('resize', fit);
    bg.on = true; paintRing();
  }
  function open(type) {
    if (bg.on) { reveal(); return true; }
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
  function close(force) {
    if (layer.classList.contains('hidden')) return false;
    if (force !== true && bg.on) return false;
    if (force !== true && uploading()) { hideKeepAlive(); return true; }
    bg.on = false; bg.stage = ''; paintRing();
    layer.style.visibility = ''; layer.style.pointerEvents = '';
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
    if (d.wasla === 'publish-progress') {
      bg.stage = d.stage; bg.pct = Number(d.pct) || 0; bg.msg = d.msg || ''; bg.kind = d.kind || 'post';
      if (d.stage === 'done' || d.stage === 'cancel') { bg.stage = ''; if (bg.on) { var wasBg = bg.on; bg.on = false; paintRing(); if (d.stage === 'cancel') close(true); } }
      else paintRing();
    }
    else if (d.wasla === 'publish-close') close();
    else if (d.wasla === 'publish-done') {
      var kind = d.kind === 'reel' || d.kind === 'story' ? d.kind : 'post';
      close(true);
      document.dispatchEvent(new CustomEvent('wasla:publish-done', { detail: { kind: kind } }));
    }
  });

  // لو اتضغط على تاب في الشريط السفلي والنافذة مفتوحة: اقفلها وسيب التاب يشتغل.
  document.addEventListener('click', function (e) {
    if (!isOpen() || bg.on) return;
    var b = e.target && e.target.closest ? e.target.closest('#app .tabbar [data-tab]') : null;
    if (b) close();
  }, true);
  window.WaslaPublish.isBackground = function () { return bg.on; };
})();
