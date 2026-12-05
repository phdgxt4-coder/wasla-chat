// فيد الريلز: تشغيل عمودي سريع ومكتوم مع تحميل الفيديو الظاهر والقادم فقط.
(function () {
  var A = window.WaslaApp || {};
  function api(m, u, b) {
    var o = { method: m, credentials: 'same-origin' };
    if (b !== undefined) { o.headers = { 'content-type': 'application/json' }; o.body = JSON.stringify(b); }
    return fetch(u, o).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'err'); return d; }); });
  }
  function h(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function icon(path) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"></path></svg>'; }

  var root = null, list = null, cur = 0, items = [], loading = false;

  function build() {
    root = document.getElementById('reels');
    list = document.getElementById('reelsFeed');
    if (!root || !list) return false;
    document.getElementById('reelsClose').addEventListener('click', close);
    list.addEventListener('scroll', function () {
      var i = Math.round(list.scrollTop / Math.max(1, list.clientHeight));
      if (i !== cur && i >= 0 && i < items.length) { cur = i; activate(); }
    }, { passive: true });
    return true;
  }

  function videos() { return list ? Array.prototype.slice.call(list.querySelectorAll('video')) : []; }
  function activate() {
    var vs = videos();
    vs.forEach(function (v, i) {
      var near = Math.abs(i - cur) <= 1;
      v.preload = near ? 'auto' : 'none';
      if (near && !v.src) v.src = v.dataset.src;
      if (i === cur) {
        v.muted = true;
        var p = v.play();
        if (p && p.catch) p.catch(function () {});
      } else v.pause();
      var bar = v.closest('.reel') && v.closest('.reel').querySelector('.reel-progress i');
      if (bar && i !== cur) bar.style.width = '0%';
    });
    updateAudioButton();
  }
  function updateAudioButton() {
    var vs = videos(), v = vs[cur];
    var b = list && list.querySelector('.reel[data-index="' + cur + '"] .reel-sound');
    if (!b || !v) return;
    b.innerHTML = v.muted ? icon('M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6') : icon('M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13');
    b.setAttribute('aria-label', v.muted ? 'تشغيل الصوت' : 'كتم الصوت');
    b.title = v.muted ? 'تشغيل الصوت' : 'كتم الصوت';
  }
  function bindVideo(v, slide) {
    v.addEventListener('timeupdate', function () {
      var bar = slide.querySelector('.reel-progress i');
      if (bar && v.duration) bar.style.width = Math.min(100, (v.currentTime / v.duration) * 100) + '%';
    });
    v.addEventListener('ended', function () { v.currentTime = 0; if (cur === Number(slide.dataset.index)) activate(); });
    v.addEventListener('error', function () {
      if (cur !== Number(slide.dataset.index)) return;
      slide.classList.add('failed');
      slide.querySelector('.reel-state').textContent = 'الفيديو مش متاح دلوقتي';
    });
  }
  function load() {
    if (loading) return;
    loading = true;
    list.innerHTML = '<div class="reels-empty"><span class="reels-spinner" aria-hidden="true"></span><p>بنحمّل الريلز…</p></div>';
    api('GET', '/api/videos').then(function (d) {
      items = d.videos || [];
      render();
    }).catch(function () {
      list.innerHTML = '<div class="reels-empty"><p>مش قادرين نجيب الريلز دلوقتي.</p><button type="button" class="reels-retry">حاول تاني</button></div>';
      list.querySelector('.reels-retry').onclick = load;
    }).finally(function () { loading = false; });
  }
  function open() {
    if (!root && !build()) return;
    root.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    cur = 0;
    load();
  }
  function restoreTab() {
    var tab = (window.WaslaApp && WaslaApp.state && WaslaApp.state.tab) || 'explore';
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
  }
  function close() {
    if (!root) return;
    root.classList.add('hidden');
    document.body.style.overflow = '';
    videos().forEach(function (v) { v.pause(); });
    restoreTab();
  }
  function render() {
    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = '<div class="reels-empty"><p>مفيش فيديوهات لسه.</p><small>أول فيديو تنشره هيظهر هنا.</small></div>';
      return;
    }
    items.forEach(function (p, i) { list.appendChild(slide(p, i)); });
    cur = 0; list.scrollTop = 0; activate();
  }
  function slide(p, i) {
    var s = h('article', 'reel'); s.dataset.index = String(i);
    var v = document.createElement('video');
    v.className = 'reel-video'; v.dataset.src = p.video; v.loop = true; v.muted = true;
    v.setAttribute('playsinline', ''); v.setAttribute('aria-label', 'فيديو ريلز'); v.preload = i < 2 ? 'auto' : 'none';
    if (i < 2) v.src = p.video;
    v.onclick = function () { if (v.paused) { v.muted = true; var q = v.play(); if (q && q.catch) q.catch(function () {}); } else v.pause(); };
    s.appendChild(v); bindVideo(v, s);

    var top = h('div', 'reel-top');
    var sound = h('button', 'reel-control reel-sound', ''); sound.type = 'button'; sound.onclick = function (e) { e.stopPropagation(); var active = videos()[cur]; if (!active) return; active.muted = !active.muted; if (!active.muted) { var q = active.play(); if (q && q.catch) q.catch(function () {}); } updateAudioButton(); };
    top.appendChild(sound); s.appendChild(top);

    var side = h('div', 'reel-side');
    var like = h('button', 'reel-btn' + (p.liked ? ' on' : '')); like.type = 'button'; like.innerHTML = icon('M12 20.5S4 15.6 4 10.2A4.6 4.6 0 0 1 12 7.1a4.6 4.6 0 0 1 8 3.1c0 5.4-8 10.3-8 10.3z');
    var n = h('small', '', String(p.likes || 0)); like.appendChild(n); like.setAttribute('aria-label', 'إعجاب');
    like.onclick = function (e) { e.stopPropagation(); api('POST', '/api/posts/' + p.id + '/like').then(function (r) { n.textContent = String(r.likes); like.classList.toggle('on', !!r.liked); }).catch(function () { if (A.toast) A.toast('التفاعل مش متاح دلوقتي'); }); };
    var cm = h('button', 'reel-btn'); cm.type = 'button'; cm.innerHTML = icon('M20.5 11.6a7.9 7.9 0 0 1-11.4 7.1L4 20l1.3-4.9A7.9 7.9 0 1 1 20.5 11.6z'); cm.appendChild(h('small', '', String(p.comments || 0))); cm.setAttribute('aria-label', 'التعليقات'); cm.onclick = function (e) { e.stopPropagation(); comments(p, cm.querySelector('small')); };
    var sd = h('button', 'reel-btn'); sd.type = 'button'; sd.innerHTML = icon('M20.5 3.5 3.8 10.2l6.6 3.4 3.4 6.6 6.7-16.7z'); sd.setAttribute('aria-label', 'إرسال للرسائل'); sd.onclick = function (e) { e.stopPropagation(); share(p); };
    side.append(like, cm, sd); s.appendChild(side);

    var meta = h('div', 'reel-meta'); var who = h('b', '', '\u2066@' + ((p.author && p.author.username) || '') + '\u2069'); who.onclick = function () { close(); if (A.openProfile) A.openProfile(p.author.username); }; meta.appendChild(who);
    if (p.body) meta.appendChild(h('p', '', p.body));
    meta.appendChild(h('small', 'reel-state', 'اضغط لإيقاف الفيديو')); s.appendChild(meta);
    var progress = h('div', 'reel-progress'); progress.setAttribute('aria-hidden', 'true'); progress.appendChild(h('i')); s.appendChild(progress);
    return s;
  }
  function comments(p, badge) {
    api('GET', '/api/posts/' + p.id + '/comments').then(function (d) {
      var commentsList = d.comments || [], sheet = h('div', 'reel-sheet'), head = h('div', 'reel-sheet-head', 'التعليقات'), x = h('button', 'reel-sheet-close', '×');
      x.type = 'button'; x.setAttribute('aria-label', 'إغلاق'); x.onclick = function () { sheet.remove(); };
      head.appendChild(x); var body = h('div', 'reel-comments');
      function addComment(c) { var who = (c.author && c.author.username) || c.username || ''; body.appendChild(h('p', '', (who ? '@' + who + ': ' : '') + (c.body || ''))); }
      if (!commentsList.length) body.appendChild(h('p', 'reel-comments-empty', 'مفيش تعليقات لسه.')); else commentsList.forEach(addComment);
      var row = h('form', 'reel-comment-form'), inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = 'اكتب تعليق…'; inp.maxLength = 300; inp.setAttribute('aria-label', 'التعليق');
      var go = h('button', '', 'ابعت'); go.type = 'submit'; row.append(inp, go); row.onsubmit = function (e) { e.preventDefault(); var txt = inp.value.trim(); if (!txt) return; go.disabled = true; api('POST', '/api/posts/' + p.id + '/comments', { body: txt }).then(function () { addComment({ username: (A.state && A.state.me) || 'أنا', body: txt }); inp.value = ''; if (badge) badge.textContent = String(Number(badge.textContent || 0) + 1); body.scrollTop = body.scrollHeight; }).catch(function () { if (A.toast) A.toast('التعليق مش متاح دلوقتي'); }).finally(function () { go.disabled = false; }); };
      sheet.append(head, body, row); document.body.appendChild(sheet); requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; inp.focus(); });
    }).catch(function () { if (A.toast) A.toast('التعليقات مش متاحة دلوقتي'); });
  }
  function share(p) {
    api('GET', '/api/contacts').then(function (d) {
      var cs = (d.contacts || []).filter(function (c) { return !c.isBot; }), sheet = h('div', 'reel-share-sheet');
      sheet.appendChild(h('b', '', 'ابعت الفيديو لمين؟')); var closeBtn = h('button', 'reel-sheet-close', '×'); closeBtn.type = 'button'; closeBtn.onclick = function () { sheet.remove(); }; sheet.appendChild(closeBtn);
      if (!cs.length) sheet.appendChild(h('p', 'reel-comments-empty', 'مفيش جهات اتصال لسه.'));
      cs.forEach(function (c) { var b = h('button', 'reel-share-row', '\u2066@' + c.username + '\u2069'); b.type = 'button'; b.onclick = function () { if (A.sendReel) A.sendReel(c.username, p.id); b.textContent += ' ✓'; b.disabled = true; }; sheet.appendChild(b); });
      document.body.appendChild(sheet);
    }).catch(function () { if (A.toast) A.toast('المشاركة مش متاحة دلوقتي'); });
  }
  function openAt(id) {
    if (!root && !build()) return; root.classList.remove('hidden'); document.body.style.overflow = 'hidden'; list.innerHTML = '<div class="reels-empty">بنحمّل…</div>';
    api('GET', '/api/videos').then(function (d) { items = d.videos || []; render(); var want = Number(id) || 0, at = items.findIndex(function (x) { return x.id === want; }); if (at >= 0) { cur = at; list.scrollTop = at * list.clientHeight; activate(); } }).catch(function () { list.innerHTML = '<div class="reels-empty"><p>مش قادرين نجيب الريلز دلوقتي.</p><button type="button" class="reels-retry">حاول تاني</button></div>'; list.querySelector('.reels-retry').onclick = function () { openAt(id); }; });
  }
  var btn = document.getElementById('reelsBtn'); if (btn) btn.addEventListener('click', open);
  var postBtn = document.getElementById('reelsPost'), fileInput = document.getElementById('reelsFile');
  if (postBtn && fileInput) { postBtn.addEventListener('click', function () { fileInput.click(); }); fileInput.addEventListener('change', function () { var f = fileInput.files && fileInput.files[0]; if (!f) return; postBtn.disabled = true; postBtn.textContent = '…'; fetch('/api/posts/video?surface=reels', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': f.type || 'video/mp4' }, body: f }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'err'); return d; }); }).then(function () { fileInput.value = ''; postBtn.disabled = false; postBtn.textContent = '+'; if (A.toast) A.toast('اتنشر في الريلز'); load(); }).catch(function () { fileInput.value = ''; postBtn.disabled = false; postBtn.textContent = '+'; if (A.toast) A.toast('مش راضي ينشر دلوقتي، جرّب تاني'); }); }); }
  window.WaslaReels = { open: open, openAt: openAt, close: close };
  if (/^\/reels\/?$/.test(location.pathname)) { var tries = 0, iv = setInterval(function () { tries++; var app = document.getElementById('app'); if (app && !app.classList.contains('hidden')) { clearInterval(iv); open(); } else if (tries > 240) clearInterval(iv); }, 500); }
})();
