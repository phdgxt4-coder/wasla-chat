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

  var root = null, list = null, cur = 0, items = [], loading = false, tabbarHome = null;

  // شريط التابات بيفضل ظاهر فوق الريلز زي تيك توك: بننقله جوه طبقة الريلز
  // وبعدين نرجّعه مكانه بالظبط لما الريلز يتقفل.
  function moveTabbarIn() {
    var t = document.querySelector('.tabbar');
    if (!t || !root || t.parentElement === root) return;
    tabbarHome = { parent: t.parentElement, next: t.nextSibling };
    t.classList.add('tabbar-on-reels');
    root.appendChild(t);
  }
  function moveTabbarBack() {
    var t = root && root.querySelector('.tabbar');
    if (!t || !tabbarHome) return;
    t.classList.remove('tabbar-on-reels');
    if (tabbarHome.next && tabbarHome.next.parentElement === tabbarHome.parent) tabbarHome.parent.insertBefore(t, tabbarHome.next);
    else tabbarHome.parent.appendChild(t);
    tabbarHome = null;
  }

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

  // الصوت بيفضل مفتوح زي ما المستخدم سيبه: بيتفتح لوحده مع أول فيديو، ولو المتصفح منع الصوت
  // قبل أي لمسة بنبدأ مكتوم وبنفتحه مع أول لمسة، وبعد كده بيفضل مفتوح بين الإيقاف والتشغيل.
  var soundOn = true;
  // أغنية الريل بتشتغل مع صوت الفيديو نفسه، من music_start ولحد music_len، وبتلف مع الريل.
  var reelAudio = null, reelAudioFor = 0;
  function stopReelMusic() {
    if (reelAudio) { try { reelAudio.pause(); } catch (e) {} }
    reelAudio = null; reelAudioFor = 0;
  }
  function startReelMusic(p) {
    var id = p ? Number(p.id) || 0 : 0;
    if (reelAudio && reelAudioFor === id) return;
    stopReelMusic();
    if (!p || !p.music || !p.music.url) return;
    var start = Math.max(0, Number(p.music.start) || 0);
    var len = Math.max(1, Number(p.music.len) || 30);
    var a = new Audio(p.music.url);
    a.preload = 'auto';
    a.addEventListener('loadedmetadata', function () { try { a.currentTime = start; } catch (e) {} });
    a.addEventListener('timeupdate', function () {
      if (a.currentTime >= start + len - 0.15) { try { a.currentTime = start; } catch (e) {} }
    });
    reelAudio = a; reelAudioFor = id;
    syncReelMusic();
  }
  // الأغنية بتسمع بس لما صوت الريل مفتوح، وبتقف لما الريل يتوقف أو يتكتم.
  function syncReelMusic() {
    if (!reelAudio) return;
    var v = videos()[cur];
    if (!v || v.paused || v.muted) { try { reelAudio.pause(); } catch (e) {} return; }
    var q = reelAudio.play();
    if (q && q.catch) q.catch(function () {});
  }
  function playWithSound(v) {
    v.muted = !soundOn;
    var q = v.play();
    if (q && q.catch) q.catch(function () {
      // المتصفح رفض الصوت قبل لمسة: نشغّل مكتوم ونفتح الصوت عند أول لمسة.
      v.muted = true;
      soundOn = false;
      var q2 = v.play();
      if (q2 && q2.catch) q2.catch(function () {});
      updateAudioButton();
    });
  }
  function togglePlay(v) {
    if (!v) return;
    if (v.paused) playWithSound(v);
    else v.pause();
    syncReelMusic();
  }
  function videos() { return list ? Array.prototype.slice.call(list.querySelectorAll('video')) : []; }
  function activate() {
    var vs = videos();
    vs.forEach(function (v, i) {
      var near = Math.abs(i - cur) <= 1;
      v.preload = near ? 'auto' : 'none';
      if (near && !v.src) v.src = v.dataset.src;
      if (i === cur) playWithSound(v);
      else v.pause();
      var bar = v.closest('.reel') && v.closest('.reel').querySelector('.reel-progress i');
      if (bar && i !== cur) bar.style.width = '0%';
    });
    startReelMusic(items[cur]);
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
    moveTabbarIn();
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
    moveTabbarBack();
    document.body.style.overflow = '';
    // الخروج من الريلز بيوقف كل صوت جاي منه: كل فيديو بيتوقف ويتكتم، وأي صوت تاني بيتقفل.
    videos().forEach(function (v) { try { v.pause(); v.muted = true; } catch (e) {} });
    stopReelMusic();
    if (window.WaslaAudio && window.WaslaAudio.stopAll) window.WaslaAudio.stopAll();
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
  function fmt(n) {
    if (A.fmtCount) return A.fmtCount(n);
    n = Number(n) || 0;
    return String(n);
  }
  function slide(p, i) {
    var s = h('article', 'reel'); s.dataset.index = String(i);
    // الفيديو في مسرح لوحده، والكابشن تحته في شريط مستقل — مش فوق الصورة.
    var stage = h('div', 'reel-stage');
    var v = document.createElement('video');
    v.className = 'reel-video'; v.dataset.src = p.video; v.loop = true; v.muted = true;
    v.setAttribute('playsinline', ''); v.setAttribute('aria-label', 'فيديو ريلز'); v.preload = i < 2 ? 'auto' : 'none';
    if (i < 2) v.src = p.video;
    v.onclick = function () {
      // لو الفيديو شغال مكتوم لأن المتصفح منع الصوت، أول لمسة بتفتح الصوت بدل ما توقف الفيديو.
      if (!v.paused && v.muted && !soundOn) { v.muted = false; soundOn = true; updateAudioButton(); return; }
      togglePlay(v);
    };
    stage.appendChild(v); bindVideo(v, s);
    // زرار تشغيل واضح بيظهر وقت الإيقاف، وبيختفي وقت التشغيل.
    var ov = h('button', 'reel-play', '');
    ov.type = 'button'; ov.setAttribute('aria-label', 'تشغيل');
    ov.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>';
    ov.onclick = function (e) { e.stopPropagation(); togglePlay(v); };
    stage.appendChild(ov);
    // الفيديو بيتحسب "اتفرج عليه" بعد ثانيتين تشغيل حقيقي، مش بمجرد ما يظهر.
    var watchTimer = null;
    v.addEventListener('play', function () {
      s.classList.remove('paused');
      // صوت واحد بس في التطبيق: أي فيديو أو قصة أو أغنية تانية بتقف.
      if (window.WaslaAudio) window.WaslaAudio.own(v);
      if (!s.dataset.watched && !watchTimer) {
        watchTimer = setTimeout(function () {
          watchTimer = null;
          s.dataset.watched = '1';
          api('POST', '/api/posts/' + p.id + '/watched').catch(function () {});
        }, 2000);
      }
    });
    v.addEventListener('pause', function () {
      s.classList.add('paused');
      if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
    });

    var top = h('div', 'reel-top');
    var sound = h('button', 'reel-control reel-sound', ''); sound.type = 'button'; sound.onclick = function (e) { e.stopPropagation(); var active = videos()[cur]; if (!active) return; active.muted = !active.muted; soundOn = !active.muted; if (!active.muted) { var q = active.play(); if (q && q.catch) q.catch(function () {}); } syncReelMusic(); updateAudioButton(); };
    top.appendChild(sound); stage.appendChild(top);

    var author = p.author || {};
    var uname = author.username || '';
    var dname = author.name || uname;
    var side = h('div', 'reel-side');

    // 1) صاحب الفيديو: صورته المدورة، وتحتها + حمراء لو المشاهد مش متابعه
    var av = h('button', 'reel-avatar'); av.type = 'button'; av.setAttribute('aria-label', dname);
    if (author.avatar) { var im = document.createElement('img'); im.src = author.avatar; im.alt = ''; av.appendChild(im); }
    else av.textContent = (dname || '؟').slice(0, 1);
    av.onclick = function (e) { e.stopPropagation(); if (uname) { close(); if (A.openProfile) A.openProfile(uname); } };
    if (uname && !p.mine && !author.following) {
      var fb = h('button', 'reel-follow', '+'); fb.type = 'button'; fb.setAttribute('aria-label', 'متابعة ' + dname);
      fb.onclick = function (e) {
        e.stopPropagation(); fb.disabled = true;
        api('POST', '/api/follow/' + encodeURIComponent(uname)).then(function (r) {
          if (r && (r.followed || r.requested)) { fb.remove(); author.following = true; if (A.toast) A.toast(r.requested ? 'طلب المتابعة اتبعت' : 'بقيت بتتابع ' + dname); }
          else fb.disabled = false;
        }).catch(function () { fb.disabled = false; if (A.toast) A.toast('المتابعة مش متاحة دلوقتي'); });
      };
      av.appendChild(fb);
    }
    side.appendChild(av);

    // 2) القلب وعدد الإعجابات
    var likes = Number(p.likes || 0);
    var like = h('button', 'reel-btn' + (p.liked ? ' on' : '')); like.type = 'button'; like.innerHTML = icon('M12 20.5S4 15.6 4 10.2A4.6 4.6 0 0 1 12 7.1a4.6 4.6 0 0 1 8 3.1c0 5.4-8 10.3-8 10.3z');
    var likeN = h('small', 'reel-count', fmt(likes)); like.appendChild(likeN); like.setAttribute('aria-label', 'إعجاب');
    like.onclick = function (e) { e.stopPropagation(); api('POST', '/api/posts/' + p.id + '/like').then(function (r) { likes = Number(r.likes || 0); likeN.textContent = fmt(likes); like.classList.toggle('on', !!r.liked); }).catch(function () { if (A.toast) A.toast('التفاعل مش متاح دلوقتي'); }); };
    side.appendChild(like);

    // 3) التعليقات
    var cms = Number(p.comments || 0);
    var cm = h('button', 'reel-btn'); cm.type = 'button'; cm.innerHTML = icon('M20.5 11.6a7.9 7.9 0 0 1-11.4 7.1L4 20l1.3-4.9A7.9 7.9 0 1 1 20.5 11.6z');
    var cmN = h('small', 'reel-count', fmt(cms)); cm.appendChild(cmN); cm.setAttribute('aria-label', 'التعليقات');
    cm.onclick = function (e) { e.stopPropagation(); comments(p, function () { cms += 1; cmN.textContent = fmt(cms); }); };
    side.appendChild(cm);

    // 4) الحفظ في المحفوظات
    var sv = h('button', 'reel-btn' + (p.saved ? ' on' : '')); sv.type = 'button'; sv.innerHTML = icon('M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z');
    var svN = h('small', 'reel-count', fmt(p.saves || 0)); sv.appendChild(svN); sv.setAttribute('aria-label', 'حفظ');
    sv.onclick = function (e) { e.stopPropagation(); api('POST', '/api/posts/' + p.id + '/save').then(function (r) { p.saved = !!r.saved; sv.classList.toggle('on', p.saved); svN.textContent = fmt(r.saves); if (A.toast) A.toast(r.saved ? 'اتحفظ في المحفوظات' : 'اتشال من المحفوظات'); }).catch(function () { if (A.toast) A.toast('الحفظ مش متاح دلوقتي'); }); };
    side.appendChild(sv);

    // 5) المشاركة
    var shares = Number(p.shares || 0);
    var sd = h('button', 'reel-btn'); sd.type = 'button'; sd.innerHTML = icon('M20.5 3.5 3.8 10.2l6.6 3.4 3.4 6.6 6.7-16.7z');
    var sdN = h('small', 'reel-count', fmt(shares)); sd.appendChild(sdN); sd.setAttribute('aria-label', 'إرسال للرسائل');
    sd.onclick = function (e) { e.stopPropagation(); share(p, function () { shares += 1; sdN.textContent = fmt(shares); }); };
    side.appendChild(sd);
    stage.appendChild(side);

    // تحت الفيديو: الاسم الظاهر، ثم الكابشن بالهاشتاجات، ثم سطر الصوت
    s.appendChild(stage); // المسرح الأول، والكابشن بعده تحته
    var meta = h('div', 'reel-meta');
    var who = h('b', '', dname);
    who.onclick = function () { close(); if (A.openProfile && uname) A.openProfile(uname); };
    meta.appendChild(who);
    var bodyText = String(p.body || '');
    if (bodyText) {
      meta.appendChild(h('p', '', bodyText));
      // الكابشن مقفول على سطرين، وزرار عرض المزيد/أقل لو النص طويل.
      if (bodyText.length > 90) {
        meta.classList.add('can-more');
        var more = h('button', 'reel-more', 'عرض المزيد');
        more.type = 'button';
        more.onclick = function (e) {
          e.stopPropagation();
          var open = meta.classList.toggle('open');
          more.textContent = open ? 'أقل' : 'عرض المزيد';
        };
        meta.appendChild(more);
      }
    }
    var line = h('div', 'reel-sound-line');
    line.innerHTML = icon('M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3');
    line.appendChild(h('span', '', p.music && p.music.name ? (p.music.name + (p.music.artist ? ' · ' + p.music.artist : '')) : ('الصوت الأصلي · ' + dname)));
    meta.appendChild(line);
    meta.appendChild(h('small', 'reel-state', 'اضغط لإيقاف الفيديو'));
    s.appendChild(meta);
    var progress = h('div', 'reel-progress'); progress.setAttribute('aria-hidden', 'true'); progress.appendChild(h('i')); stage.appendChild(progress);
    return s;
  }

  function comments(p, onAdded) {
    api('GET', '/api/posts/' + p.id + '/comments').then(function (d) {
      var commentsList = d.comments || [], sheet = h('div', 'reel-sheet'), head = h('div', 'reel-sheet-head', 'التعليقات'), x = h('button', 'reel-sheet-close', '×');
      x.type = 'button'; x.setAttribute('aria-label', 'إغلاق'); x.onclick = function () { sheet.remove(); };
      head.appendChild(x); var body = h('div', 'reel-comments');
      function addComment(c) { var who = (c.author && (c.author.name || c.author.username)) || c.username || ''; body.appendChild(h('p', '', (who ? who + ': ' : '') + (c.body || ''))); }
      if (!commentsList.length) body.appendChild(h('p', 'reel-comments-empty', 'مفيش تعليقات لسه.')); else commentsList.forEach(addComment);
      var row = h('form', 'reel-comment-form'), inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = 'اكتب تعليق…'; inp.maxLength = 300; inp.setAttribute('aria-label', 'التعليق');
      var go = h('button', '', 'ابعت'); go.type = 'submit'; row.append(inp, go); row.onsubmit = function (e) { e.preventDefault(); var txt = inp.value.trim(); if (!txt) return; go.disabled = true; api('POST', '/api/posts/' + p.id + '/comments', { body: txt }).then(function () { addComment({ author: { name: (A.state && A.state.meName) || 'أنا' }, body: txt }); inp.value = ''; if (onAdded) onAdded(); body.scrollTop = body.scrollHeight; }).catch(function () { if (A.toast) A.toast('التعليق مش متاح دلوقتي'); }).finally(function () { go.disabled = false; }); };
      sheet.append(head, body, row); document.body.appendChild(sheet); requestAnimationFrame(function () { body.scrollTop = body.scrollHeight; inp.focus(); });
    }).catch(function () { if (A.toast) A.toast('التعليقات مش متاحة دلوقتي'); });
  }
  function share(p, onSent) {
    api('GET', '/api/contacts').then(function (d) {
      var cs = (d.contacts || []).filter(function (c) { return !c.isBot; }), sheet = h('div', 'reel-share-sheet');
      sheet.appendChild(h('b', '', 'ابعت الفيديو لمين؟')); var closeBtn = h('button', 'reel-sheet-close', '×'); closeBtn.type = 'button'; closeBtn.onclick = function () { sheet.remove(); }; sheet.appendChild(closeBtn);
      if (!cs.length) sheet.appendChild(h('p', 'reel-comments-empty', 'مفيش جهات اتصال لسه.'));
      cs.forEach(function (c) { var b = h('button', 'reel-share-row', c.name || c.username); b.type = 'button'; b.onclick = function () { var pr = A.sendReel ? A.sendReel(c.username, p.id) : null; b.disabled = true; if (pr && pr.then) pr.then(function () { b.textContent = (c.name || c.username) + ' ✓'; if (onSent) onSent(); }).catch(function () { b.disabled = false; }); else { b.textContent = (c.name || c.username) + ' ✓'; if (onSent) onSent(); } }; sheet.appendChild(b); });
      document.body.appendChild(sheet);
    }).catch(function () { if (A.toast) A.toast('المشاركة مش متاحة دلوقتي'); });
  }
  function openAt(id) {
    if (!root && !build()) return; root.classList.remove('hidden'); document.body.style.overflow = 'hidden'; moveTabbarIn(); list.innerHTML = '<div class="reels-empty">بنحمّل…</div>';
    api('GET', '/api/videos').then(function (d) { items = d.videos || []; render(); var want = Number(id) || 0, at = items.findIndex(function (x) { return x.id === want; }); if (at >= 0) { cur = at; list.scrollTop = at * list.clientHeight; activate(); } }).catch(function () { list.innerHTML = '<div class="reels-empty"><p>مش قادرين نجيب الريلز دلوقتي.</p><button type="button" class="reels-retry">حاول تاني</button></div>'; list.querySelector('.reels-retry').onclick = function () { openAt(id); }; });
  }
  var btn = document.getElementById('reelsBtn'); if (btn) btn.addEventListener('click', open);
  var postBtn = document.getElementById('reelsPost'), fileInput = document.getElementById('reelsFile');
  if (postBtn && fileInput) { postBtn.addEventListener('click', function () { if (window.WaslaPublish) { window.WaslaPublish.open('reel'); return; } fileInput.click(); }); fileInput.addEventListener('change', function () { var f = fileInput.files && fileInput.files[0]; if (!f) return; postBtn.disabled = true; postBtn.textContent = '…'; var prepared = window.WaslaMedia ? window.WaslaMedia.prepareVideo(f) : Promise.resolve(f); prepared.then(function (blob) { return fetch('/api/posts/video?surface=reels', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': blob.type || f.type || 'video/mp4' }, body: blob }); }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'err'); return d; }); }).then(function () { fileInput.value = ''; postBtn.disabled = false; postBtn.textContent = '+'; if (A.toast) A.toast('اتنشر في الريلز'); load(); }).catch(function () { fileInput.value = ''; postBtn.disabled = false; postBtn.textContent = '+'; if (A.toast) A.toast('مش راضي ينشر دلوقتي، جرّب تاني'); }); }); }
  // الريلز بقت صفحة مستقلة على /reels — التاب بيفتحها بدل ما يفتح طبقة جوه التطبيق.
  window.WaslaReels = {
    open: function () { return showFrame(0); },
    openAt: function (id) { return showFrame(id); },
    close: function () { stopFrame(); return close(); },
    // حالة الأغنية الحالية (للفحص الآلي): بتشتغل ولا لأ ومن فين.
    musicState: function () { return reelAudio ? { playing: !reelAudio.paused, t: Number(reelAudio.currentTime.toFixed(1)), forPost: reelAudioFor } : null; }
  };
  // الشاشة الجديدة بتتفتح جوه التطبيق نفسه: نفس الشل ونفس شريط التابات، من غير أي تنقل.
  function frame() { return document.getElementById('reelsFrame'); }
  function showFrame(id) {
    var r = document.getElementById('reels'), f = frame();
    if (!r || !f) return false;
    root = r;
    r.classList.remove('hidden'); r.classList.add('embedded');
    document.body.style.overflow = 'hidden';
    moveTabbarIn();
    fitFrame();
    window.addEventListener('resize', fitFrame);
    var want = Number(id) || 0;
    if (f.dataset.on !== '1') {
      f.dataset.on = '1';
      f.src = '/reels?embed=1' + (want ? '&post=' + want : '');
    } else if (want) {
      try { f.contentWindow.postMessage({ wasla: 'reel', id: want }, location.origin); } catch (e) {}
    }
    return true;
  }
  // الريل بيملا بالظبط المساحة بين فوق وشريط التابات: مفيش ريل تاني بيبان من تحت ولا جزء مقصوص.
  function fitFrame() {
    var f = frame(); if (!f) return;
    var t = document.querySelector('.tabbar');
    var h = t && t.offsetParent !== null ? t.offsetHeight : 0;
    var vh = document.documentElement.clientHeight || window.innerHeight;
    f.style.bottom = h + 'px';
    f.style.height = Math.max(0, vh - h) + 'px';
  }
  function stopFrame() {
    var f = frame(); if (!f || f.dataset.on !== '1') return;
    try { f.contentWindow.postMessage({ wasla: 'stop' }, location.origin); } catch (e) {}
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.wasla !== 'share') return;
    var id = Number(e.data.id) || 0;
    if (!id) return;
    close(); document.getElementById('reels').classList.add('hidden');
    if (window.WaslaApp && window.WaslaApp.shareReel) window.WaslaApp.shareReel(id);
  });
  if (/^\/reels\/?$/.test(location.pathname)) { var tries = 0, iv = setInterval(function () { tries++; var app = document.getElementById('app'); if (app && !app.classList.contains('hidden')) { clearInterval(iv); open(); } else if (tries > 240) clearInterval(iv); }, 500); }
})();
