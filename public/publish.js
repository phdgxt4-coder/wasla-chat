// صفحة النشر الوحيدة في وصلة: منشور، ريل، أو قصة — كلها من هنا، ومفيش مسار تاني للنشر.
// بتشتغل كصفحة كاملة، أو جوه التطبيق (?embed=1) زي الريلز بالظبط.
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var embed = /(^|&)embed=1(&|$)/.test(location.search.slice(1));
  var state = { type: 'post', img: null, vid: null, bg: 0, track: null, start: 0, len: 30, dur: 0, busy: false, abort: null, cancelled: false, token: '' };
  var audio = null;
  var HINT = {
    post: 'منشور نصي، أو صورة مع كلامك.',
    reel: 'ريل: اختار فيديو من جهازك، والفيديو بينزل في الريلز بس.',
    story: 'قصة: صورة أو كلام على خلفية، وبتختفي بعد ٢٤ ساعة.',
  };

  function status(t, kind) { var n = $('#pubStatus'); if (!n) return; n.textContent = t || ''; n.className = 'cp-status' + (kind ? ' ' + kind : ''); }
  function toast(t) { status(t); }

  function api(path, opts) {
    opts = opts || {}; opts.credentials = 'same-origin';
    if (opts.body && typeof opts.body !== 'string' && !(opts.body instanceof Blob) && !(opts.body instanceof File)) {
      opts.headers = { 'content-type': 'application/json' };
      opts.body = JSON.stringify(opts.body);
    }
    return fetch(path, opts).then(function (r) {
      if (r.status === 401) { location.replace('/'); throw new Error('auth'); }
      return r.json().catch(function () { return null; }).then(function (d) {
        if (!r.ok) throw new Error((d && d.error) || 'err');
        return d;
      });
    });
  }

  // رفع بالـ XHR عشان نقدر نعرض النسبة ونلغي الرفع في أي لحظة.
  function upload(path, blob, mime, onProgress) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      state.abort = xhr;
      xhr.open('POST', path, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('content-type', mime || blob.type || 'application/octet-stream');
      if (state.token) xhr.setRequestHeader('x-upload-token', state.token);
      xhr.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
      xhr.onload = function () {
        state.abort = null;
        if (xhr.status === 401) { if (embed) return reject(new Error('الجلسة انتهت. سجّل دخول تاني وارجع اضغط انشر، والفيديو لسه متحدد.')); location.replace('/'); return reject(new Error('auth')); }
        var d = null; try { d = JSON.parse(xhr.responseText); } catch (e) { d = null; }
        if (xhr.status >= 200 && xhr.status < 300) return resolve(d);
        reject(new Error((d && d.error) || 'err'));
      };
      xhr.onerror = function () { state.abort = null; reject(new Error('الشبكة قطعت والرفع وقف. اضغط انشر تاني وهيرفع من الأول.')); };
      xhr.onabort = function () { state.abort = null; var e = new Error('aborted'); e.aborted = true; reject(e); };
      xhr.send(blob);
    });
  }

  // فيديو كبير: أجزاء 2 ميجا، وكل جزء بيتعاد لوحده لو النت قطع، والسيرفر بيكمّل من آخر جزء وصل.
  function uploadChunked(path, blob, mime, onProgress) {
    function put(url, part) {
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        state.abort = xhr;
        xhr.open('PUT', url, true);
        xhr.withCredentials = true;
        xhr.setRequestHeader('content-type', mime || 'application/octet-stream');
        xhr.onload = function () { state.abort = null; if (xhr.status >= 200 && xhr.status < 300) return resolve(); reject(new Error('part ' + xhr.status)); };
        xhr.onerror = function () { state.abort = null; reject(new Error('الشبكة قطعت في نص الرفع.')); };
        xhr.onabort = function () { state.abort = null; var e = new Error('aborted'); e.aborted = true; reject(e); };
        xhr.send(part);
      });
    }
    return fetch('/api/uploads/init', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ size: blob.size, mime: mime || blob.type || 'video/mp4' }) })
      .then(function (r) { return r.json(); })
      .then(function (init) {
        var chunk = init.chunk || 2 * 1024 * 1024, have = init.have || [], total = Math.ceil(blob.size / chunk), sent = 0;
        have.forEach(function (n) { sent += Math.min(chunk, blob.size - n * chunk); });
        var chain = Promise.resolve();
        for (var n = 0; n < total; n++) {
          (function (i) {
            if (have.indexOf(i) >= 0) return;
            chain = chain.then(function () {
              if (state.cancelled) throw Object.assign(new Error('aborted'), { aborted: true });
              var part = blob.slice(i * chunk, Math.min(blob.size, (i + 1) * chunk));
              var tries = 0;
              function go() {
                return put('/api/uploads/' + init.id + '/' + i, part).catch(function (e) {
                  if (e.aborted) throw e;
                  if (++tries >= 4) throw e;
                  return new Promise(function (r2) { setTimeout(r2, 500 * tries); }).then(go);
                });
              }
              return go().then(function () { sent += part.size; if (onProgress) onProgress(Math.min(99, Math.round((sent / blob.size) * 100))); });
            });
          })(n);
        }
        return chain.then(function () {
          var url = path + (path.indexOf('?') >= 0 ? '&' : '?') + 'upload=' + encodeURIComponent(init.id);
          var headers = state.token ? { 'x-upload-token': state.token } : {};
          return fetch(url, { method: 'POST', credentials: 'same-origin', headers: headers }).then(function (r) {
            return r.json().catch(function () { return null; }).then(function (d) {
              if (r.status === 401) { if (embed) { location.replace('/'); throw new Error('auth'); } throw new Error('auth'); }
              if (r.ok) { if (onProgress) onProgress(100); return d; }
              throw new Error((d && d.error) || 'err');
            });
          });
        });
      });
  }
  function uploadSmart(path, blob, mime, onProgress) {
    return blob.size > 6 * 1024 * 1024 ? uploadChunked(path, blob, mime, onProgress) : upload(path, blob, mime, onProgress);
  }

  // الإلغاء بيشتغل في كل مرحلة: لو الرفع بدأ بنلغي الـ xhr، ولو لسه بنجهّز الفيديو
  // بنعلّم cancelled وبنسيب التحضير يخلص وبعدها منرفعش حاجة.
  // بنبلّغ الشل بحالة الرفع الحقيقية (نسبة البايتات اللي اتبعتت فعلًا) عشان الدايرة تفضل ظاهرة برا صفحة النشر.
  function report(stage, pct, msg) {
    if (!embed) return;
    try { parent.postMessage({ wasla: 'publish-progress', stage: stage, pct: pct, msg: msg || '', kind: state.type }, location.origin); } catch (e) {}
  }
  function abortedErr() { var e = new Error('aborted'); e.aborted = true; return e; }
  function checkCancelled() { if (state.cancelled) throw abortedErr(); }
  // لو المستخدم لغى والرفع كان خلص فعلًا (100%)، البوست بيكون اتعمل على السيرفر — بنمسحه
  // عشان الإلغاء مايسيبش حاجة منشورة من ورا ظهره.
  async function undoIfCancelled(kind, res) {
    if (!state.cancelled) return;
    var id = res && res.post && res.post.id;
    try {
      if (id && kind === 'story') await api('/api/stories/' + id, { method: 'DELETE' });
      else if (id) await api('/api/posts/' + id, { method: 'DELETE' });
    } catch (e) { /* best effort */ }
    throw abortedErr();
  }

  function musicQuery() {
    if (!state.track) return '';
    return '&music_id=' + encodeURIComponent(state.track.id) + '&music_start=' + state.start + '&music_len=' + state.len;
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
    if (!embed) {
      var hist = new URLSearchParams(location.search);
      hist.set('type', state.type);
      history.replaceState(null, '', '/publish?' + hist.toString());
    }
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
    paintImg(); paintVid(); paintMusic();
    document.querySelectorAll('#pubBg button').forEach(function (b, i) { b.classList.toggle('on', i === 0); });
    status('');
  }

  function pickBg(n) {
    state.bg = n;
    document.querySelectorAll('#pubBg button').forEach(function (b) { b.classList.toggle('on', Number(b.dataset.bg) === n); });
  }

  // ---------- الأغنية والمقطع ----------
  function fmtDur(s) { s = Math.max(0, Math.round(Number(s) || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function stopAudio() { if (audio) { audio.pause(); audio = null; } $('#pubClipTry').textContent = 'جرّب'; }

  function paintMusic() {
    var row = $('#pubMusic'), clip = $('#pubClip');
    var has = !!state.track;
    row.classList.toggle('hidden', !has);
    clip.classList.toggle('hidden', !has);
    if (!has) return;
    $('#pubMusicName').textContent = state.track.name + (state.track.artist ? ' · ' + state.track.artist : '');
    var s = $('#pubClipStart');
    var maxStart = Math.max(0, Math.floor((state.dur || 0) - 1));
    s.max = String(maxStart);
    if (state.start > maxStart) state.start = maxStart;
    s.value = String(Math.floor(state.start));
    $('#pubClipLen').value = String(state.len);
    var end = state.dur ? Math.min(state.dur, state.start + state.len) : state.start + state.len;
    $('#pubClipLbl').textContent = fmtDur(state.start) + ' – ' + fmtDur(end);
  }

  function loadDur(id) {
    state.dur = 0;
    var a = new Audio('/api/music/' + encodeURIComponent(id));
    a.addEventListener('loadedmetadata', function () { state.dur = Math.floor(a.duration || 0); paintMusic(); });
    a.addEventListener('error', function () { state.dur = 0; paintMusic(); });
  }

  function pickTrack(t) {
    state.track = { id: t.id, name: t.name, artist: t.artist || '' };
    state.start = 0; state.len = 30; state.dur = 0;
    stopAudio(); paintMusic(); loadDur(t.id);
    $('#pubPick').classList.add('hidden');
  }

  function tryClip() {
    if (!state.track) return;
    if (audio) { stopAudio(); return; }
    audio = new Audio('/api/music/' + encodeURIComponent(state.track.id));
    audio.currentTime = state.start;
    $('#pubClipTry').textContent = 'اقفل';
    var until = state.start + state.len;
    audio.addEventListener('timeupdate', function () { if (audio && audio.currentTime >= until) stopAudio(); });
    audio.addEventListener('ended', stopAudio);
    audio.play().catch(function () { stopAudio(); });
  }

  function searchTracks(q) {
    var box = $('#pubPickList');
    box.replaceChildren();
    var p = document.createElement('p');
    p.className = 'muted'; p.textContent = 'بندور…';
    box.appendChild(p);
    api('/api/stories/music?q=' + encodeURIComponent(q || '')).then(function (r) {
      var tracks = (r && r.tracks) || [];
      box.replaceChildren();
      if (!tracks.length) { var n = document.createElement('p'); n.className = 'muted'; n.textContent = 'مفيش نتايج'; box.appendChild(n); return; }
      tracks.forEach(function (t) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pub-track';
        b.textContent = t.name + (t.artist ? ' · ' + t.artist : '');
        b.onclick = function () { pickTrack(t); };
        box.appendChild(b);
      });
    }).catch(function () {
      box.replaceChildren();
      var n = document.createElement('p'); n.className = 'muted'; n.textContent = 'تعذر تحميل الأغاني'; box.appendChild(n);
    });
  }

  // ---------- النشر ----------
  function done(kind) {
    stopAudio();
    if (embed) { try { parent.postMessage({ wasla: 'publish-done', kind: kind }, location.origin); } catch (e) { location.replace('/'); } return; }
    location.replace('/');
  }
  function closeSelf() {
    stopAudio();
    if (embed) { try { parent.postMessage({ wasla: 'publish-close' }, location.origin); } catch (e) { location.replace('/'); } return; }
    location.replace('/');
  }

  async function publish() {
    if (state.busy) return;
    var text = $('#pubText').value.trim();
    var btn = $('#pubGo'), cancel = $('#pubCancel');
    state.busy = true; state.cancelled = false; btn.disabled = true; btn.textContent = '…';
    state.token = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    cancel.classList.remove('hidden');
    cancel.textContent = 'إلغاء';
    try {
      if (state.type === 'reel') {
        if (!state.vid) throw new Error('اختار فيديو الأول');
        status('بنجهّز الفيديو…'); report('prep', 0);
        var prepared = window.WaslaMedia ? await window.WaslaMedia.prepareVideo(state.vid, { onProgress: function (p) { if (!state.cancelled) { status('ضغط الفيديو ' + p + '%'); report('prep', p); } } }) : state.vid;
        checkCancelled();
        status('بنرفع الفيديو…');
        var rv = await uploadSmart('/api/posts/video?surface=reels&caption=' + encodeURIComponent(text) + musicQuery(), prepared, prepared.type || 'video/mp4', function (p) { btn.textContent = p + '%'; status('رفع الفيديو ' + p + '%'); report('upload', p); });
        await undoIfCancelled('post', rv);
        toast('الريل اتنشر');
      } else if (state.type === 'story') {
        if (!state.img && !text) throw new Error('اختار صورة أو اكتب حاجة');
        if (state.img) {
          status('بنرفع القصة…');
          var rs = await upload('/api/stories?' + musicQuery().replace(/^&/, ''), state.img, state.img.type || 'image/jpeg', function (p) { btn.textContent = p + '%'; status('رفع القصة ' + p + '%'); });
          await undoIfCancelled('story', rs);
        } else {
          status('بننشر القصة…');
          var sb = { kind: 'text', text: text, bg: state.bg };
          if (state.track) { sb.music_id = state.track.id; sb.music_start = state.start; sb.music_len = state.len; }
          var rst = await api('/api/stories', { method: 'POST', body: sb });
          await undoIfCancelled('story', rst);
        }
        toast('القصة اتنشرت');
      } else if (state.img) {
        status('بنرفع الصورة…');
        var img = window.WaslaMedia ? await window.WaslaMedia.prepareImage(state.img) : state.img;
        checkCancelled();
        var rp = await upload('/api/posts/photo?caption=' + encodeURIComponent(text) + musicQuery(), img, img.type || 'image/jpeg', function (p) { btn.textContent = p + '%'; status('رفع الصورة ' + p + '%'); });
        await undoIfCancelled('post', rp);
        toast('الصورة اتنشرت');
      } else {
        if (!text && !state.track) throw new Error('اكتب حاجة الأول');
        status('بننشر…');
        var pb = { body: text };
        if (state.track) { pb.music_id = state.track.id; pb.music_start = state.start; pb.music_len = state.len; }
        var rtp = await api('/api/posts', { method: 'POST', body: pb });
        await undoIfCancelled('post', rtp);
        toast('المنشور اتنشر');
      }
      state.busy = false;
      report('done', 100);
      if (state.cancelled) { report('cancel', 0); status('الرفع اتلغى', 'bad'); btn.textContent = 'انشر'; btn.disabled = false; cancel.classList.add('hidden'); return; }
      setTimeout(function () { done(state.type); }, 400);
    } catch (e) {
      state.busy = false;
      if (e && e.aborted) { report('cancel', 0); status('الرفع اتلغى', 'bad'); btn.textContent = 'انشر'; btn.disabled = false; cancel.classList.add('hidden'); return; }
      var m = e && e.message && e.message !== 'err' ? e.message : 'مش راضي ينشر دلوقتي، جرّب تاني';
      if (m === 'auth') return;
      report('error', 0, m);
      status(m, 'bad');
      btn.disabled = false; btn.textContent = 'انشر';
    } finally {
      state.busy = false;
      if (!state.abort) cancel.classList.add('hidden');
    }
  }

  function boot() {
    if (embed) document.body.classList.add('embed');
    var q = new URLSearchParams(location.search);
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
    $('#pubCancel').onclick = function () {
      state.cancelled = true;
      // بنبلّغ السيرفر بالتوكن عشان لو الرفع كان خلص مايعملش البوست أصلًا.
      if (state.token) { try { api('/api/uploads/' + state.token + '/cancel', { method: 'POST' }).catch(function () {}); } catch (e) {} }
      if (state.abort) { try { state.abort.abort(); } catch (e) {} return; }
      // مفيش رفع شغال دلوقتي (بنضغط/بنجهّز) — بنعلّم الإلغاء ونعرض إنه هيحصل حالًا.
      if (state.busy) { status('بنلغي…', 'bad'); $('#pubGo').textContent = 'إلغاء…'; }
    };
    $('#pubBack').onclick = closeSelf;
    $('#pubClose').onclick = closeSelf;
    // الأغنية
    $('#pubMusicBtn').onclick = function () { $('#pubPick').classList.remove('hidden'); $('#pubPickQ').value = ''; searchTracks(''); };
    $('#pubPickX').onclick = function () { $('#pubPick').classList.add('hidden'); };
    $('#pubPickQ').addEventListener('input', function () { searchTracks(this.value.trim()); });
    $('#pubMusicRm').onclick = function () { state.track = null; state.start = 0; state.len = 30; stopAudio(); paintMusic(); };
    $('#pubClipStart').addEventListener('input', function () { state.start = Number(this.value) || 0; stopAudio(); paintMusic(); });
    $('#pubClipLen').addEventListener('change', function () { state.len = Number(this.value) || 30; stopAudio(); paintMusic(); });
    $('#pubClipTry').onclick = tryClip;
    document.querySelectorAll('.pub-page .tabbar [data-tab]').forEach(function (b) {
      b.onclick = function () { location.href = '/?tab=' + encodeURIComponent(b.dataset.tab); };
    });
    setType(q.get('type') || 'post');
    // التطبيق بيقول للصفحة تغيّر النوع وهي مفتوحة جوه الشل
    window.addEventListener('message', function (e) {
      if (e.origin !== location.origin) return;
      var d = e.data || {};
      if (d.wasla === 'publish-type' && d.type) setType(d.type);
      if (d.wasla === 'publish-reset') reset();
    });
    api('/api/me').then(function (me) {
      var u = me && me.user;
      if (u) { $('#pubName').textContent = u.username || ''; $('#pubAv').textContent = String(u.username || '؟').charAt(0); }
    }).catch(function () { /* the auth redirect above handles it */ });
  }
  boot();
})();
