// صفحة النشر الوحيدة في وصلة: منشور، ريل، أو قصة — كلها من هنا، ومفيش مسار تاني للنشر.
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var state = { type: 'post', img: null, vid: null, bg: 0, busy: false };
  var HINT = {
    post: 'منشور نصي، أو صورة مع كلامك.',
    reel: 'ريل: اختار فيديو من جهازك، والفيديو بينزل في الريلز بس.',
    story: 'قصة: صورة أو كلام على خلفية، وبتختفي بعد ٢٤ ساعة.',
  };

  function status(t, kind) { var n = $('#pubStatus'); if (!n) return; n.textContent = t || ''; n.className = 'cp-status' + (kind ? ' ' + kind : ''); }
  function toast(t) { status(t); }

  async function api(path, opts) {
    opts = opts || {}; opts.credentials = 'same-origin';
    if (opts.body && typeof opts.body !== 'string' && !(opts.body instanceof Blob) && !(opts.body instanceof File)) {
      opts.headers = { 'content-type': 'application/json' };
      opts.body = JSON.stringify(opts.body);
    }
    var r = await fetch(path, opts);
    if (r.status === 401) { location.replace('/'); throw new Error('auth'); }
    var d = null; try { d = await r.json(); } catch (e) { d = null; }
    if (!r.ok) throw new Error((d && d.error) || 'err');
    return d;
  }

  function setType(t) {
    state.type = t === 'reel' || t === 'story' ? t : 'post';
    document.querySelectorAll('[data-pub-type]').forEach(function (b) {
      var on = b.dataset.pubType === state.type;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    });
    $('#pubTitle').textContent = state.type === 'reel' ? 'ريل جديد' : state.type === 'story' ? 'قصة جديدة' : 'منشور جديد';
    $('#pubHint').textContent = HINT[state.type];
    $('#pubPickImgWrap').classList.toggle('hidden', state.type === 'reel');
    $('#pubPickVidWrap').classList.toggle('hidden', state.type !== 'reel');
    $('#pubBg').classList.toggle('hidden', !(state.type === 'story' && !state.img));
    var hist = new URLSearchParams(location.search);
    hist.set('type', state.type);
    history.replaceState(null, '', '/publish?' + hist.toString());
  }

  function paintImg() {
    var box = $('#pubPrev');
    if (!state.img) { box.classList.add('hidden'); $('#pubImg').removeAttribute('src'); return; }
    $('#pubImg').src = URL.createObjectURL(state.img);
    box.classList.remove('hidden');
    $('#pubBg').classList.add('hidden');
  }
  function paintVid() {
    var box = $('#pubVid');
    if (!state.vid) { box.classList.add('hidden'); $('#pubVidEl').removeAttribute('src'); return; }
    $('#pubVidEl').src = URL.createObjectURL(state.vid);
    box.classList.remove('hidden');
  }
  function reset() {
    state.img = null; state.vid = null; state.bg = 0;
    $('#pubText').value = ''; $('#pubImgFile').value = ''; $('#pubVidFile').value = '';
    $('#pubFile').textContent = ''; $('#pubCount').textContent = '0/500';
    paintImg(); paintVid();
    document.querySelectorAll('#pubBg button').forEach(function (b, i) { b.classList.toggle('on', i === 0); });
    status('');
  }

  function pickBg(n) {
    state.bg = n;
    document.querySelectorAll('#pubBg button').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.bg) === n); });
  }

  async function uploadRaw(path, blob, mime) {
    var r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': mime || blob.type || 'application/octet-stream' }, body: blob });
    if (r.status === 401) { location.replace('/'); throw new Error('auth'); }
    var d = null; try { d = await r.json(); } catch (e) { d = null; }
    if (!r.ok) throw new Error((d && d.error) || 'err');
    return d;
  }

  async function publish() {
    if (state.busy) return;
    var text = $('#pubText').value.trim();
    var btn = $('#pubGo');
    state.busy = true; btn.disabled = true; btn.textContent = '…';
    try {
      if (state.type === 'reel') {
        if (!state.vid) throw new Error('اختار فيديو الأول');
        status('بنجهّز الفيديو…');
        var prepared = window.WaslaMedia ? await window.WaslaMedia.prepareVideo(state.vid) : state.vid;
        status('بنرفع الفيديو…');
        await uploadRaw('/api/posts/video?surface=reels&caption=' + encodeURIComponent(text), prepared, prepared.type || 'video/mp4');
        toast('الريل اتنشر');
      } else if (state.type === 'story') {
        if (!state.img && !text) throw new Error('اختار صورة أو اكتب حاجة');
        if (state.img) {
          status('بنرفع القصة…');
          await uploadRaw('/api/stories', state.img, state.img.type || 'image/jpeg');
        } else {
          status('بننشر القصة…');
          await api('/api/stories', { method: 'POST', body: { kind: 'text', text: text, bg: state.bg } });
        }
        toast('القصة اتنشرت');
      } else {
        if (state.vid) {
          status('بنرفع الفيديو…');
          var prep2 = window.WaslaMedia ? await window.WaslaMedia.prepareVideo(state.vid) : state.vid;
          await uploadRaw('/api/posts/video?surface=reels&caption=' + encodeURIComponent(text), prep2, prep2.type || 'video/mp4');
          toast('الفيديو اتنشر في الريلز');
        } else if (state.img) {
          status('بنرفع الصورة…');
          var img = window.WaslaMedia ? await window.WaslaMedia.prepareImage(state.img) : state.img;
          await uploadRaw('/api/posts/photo?caption=' + encodeURIComponent(text), img, img.type || 'image/jpeg');
          toast('الصورة اتنشرت');
        } else {
          if (!text) throw new Error('اكتب حاجة الأول');
          status('بننشر…');
          await api('/api/posts', { method: 'POST', body: { body: text } });
          toast('المنشور اتنشر');
        }
      }
      setTimeout(function () { location.replace('/'); }, 500);
    } catch (e) {
      var m = e && e.message && e.message !== 'err' ? e.message : 'مش راضي ينشر دلوقتي، جرّب تاني';
      if (m === 'auth') return;
      status(m, 'bad');
      btn.disabled = false; btn.textContent = 'انشر';
      state.busy = false;
    }
  }

  async function boot() {
    var q = new URLSearchParams(location.search);
    // بناء أزرار خلفية القصة
    var bg = $('#pubBg');
    for (var i = 0; i < 6; i++) {
      var b = document.createElement('button');
      b.type = 'button'; b.dataset.bg = String(i); b.setAttribute('aria-label', 'خلفية ' + (i + 1));
      if (i === 0) b.classList.add('on');
      b.onclick = function () { pickBg(Number(this.dataset.bg)); };
      bg.appendChild(b);
    }
    document.querySelectorAll('[data-pub-type]').forEach(function (b) { b.onclick = function () { setType(b.dataset.pubType); }; });
    $('#pubImgFile').addEventListener('change', function (e) { state.img = e.target.files[0] || null; state.vid = null; paintVid(); paintImg(); $('#pubFile').textContent = state.img ? state.img.name : ''; });
    $('#pubVidFile').addEventListener('change', function (e) { state.vid = e.target.files[0] || null; state.img = null; paintImg(); paintVid(); $('#pubFile').textContent = state.vid ? state.vid.name : ''; });
    $('#pubRm').onclick = function () { state.img = null; $('#pubImgFile').value = ''; $('#pubFile').textContent = ''; paintImg(); if (state.type === 'story') $('#pubBg').classList.remove('hidden'); };
    $('#pubVidRm').onclick = function () { state.vid = null; $('#pubVidFile').value = ''; $('#pubFile').textContent = ''; paintVid(); };
    $('#pubText').addEventListener('input', function () { $('#pubCount').textContent = $('#pubText').value.length + '/500'; });
    $('#pubGo').onclick = publish;
    document.querySelectorAll('.pub-page .tabbar [data-tab]').forEach(function (b) {
      b.onclick = function () { location.href = '/?tab=' + encodeURIComponent(b.dataset.tab); };
    });
    $('#pubBack').onclick = function () { location.replace('/'); };
    setType(q.get('type') || 'post');
    try {
      var me = await api('/api/me');
      var u = me && me.user;
      if (u) { $('#pubName').textContent = u.username || ''; $('#pubAv').textContent = String(u.username || '؟').charAt(0); }
    } catch (e) { /* the auth redirect above handles it */ }
  }
  boot();
})();
