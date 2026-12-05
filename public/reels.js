// فيد الفيديوهات العمودي (ريلز): فيديو واحد في الشاشة، سحب لتحت للي بعده.
(function () {
  var A = window.WaslaApp || {};
  function api(m, u, b) {
    var o = { method: m, credentials: 'same-origin' };
    if (b !== undefined) { o.headers = { 'content-type': 'application/json' }; o.body = JSON.stringify(b); }
    return fetch(u, o).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'err'); return d; }); });
  }
  function h(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }

  var root = null, list = null, cur = 0, items = [];

  function build() {
    root = document.getElementById('reels');
    list = document.getElementById('reelsFeed');
    if (!root || !list) return false;
    document.getElementById('reelsClose').addEventListener('click', close);
    list.addEventListener('scroll', function () {
      var i = Math.round(list.scrollTop / list.clientHeight);
      if (i !== cur) { cur = i; play(); }
    }, { passive: true });
    return true;
  }
  function play() {
    var vs = list.querySelectorAll('video');
    for (var i = 0; i < vs.length; i++) {
      if (i === cur) { vs[i].muted = false; var pr = vs[i].play(); if (pr && pr.catch) pr.catch(function () {}); }
      else vs[i].pause();
    }
  }
  function open() {
    if (!root && !build()) return;
    root.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    load();
  }
  function restoreTab() {
    var cur = (window.WaslaApp && WaslaApp.state && WaslaApp.state.tab) || 'explore';
    var bs = document.querySelectorAll('[data-tab]');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('on', bs[i].dataset.tab === cur);
  }
  function close() {
    if (!root) return;
    root.classList.add('hidden');
    document.body.style.overflow = '';
    var vs = list.querySelectorAll('video');
    for (var i = 0; i < vs.length; i++) vs[i].pause();
    restoreTab();
  }
  function load() {
    list.innerHTML = '<div class="reels-empty">بنحمّل…</div>';
    api('GET', '/api/videos').then(function (d) {
      items = d.videos || [];
      render();
    }).catch(function () { list.innerHTML = '<div class="reels-empty">مش راجع دلوقتي</div>'; });
  }
  function render() {
    list.innerHTML = '';
    if (!items.length) { list.innerHTML = '<div class="reels-empty">مفيش فيديوهات لسه.<br>أول فيديو تنشره هيظهر هنا.</div>'; return; }
    for (var i = 0; i < items.length; i++) list.appendChild(slide(items[i], i));
    cur = 0; list.scrollTop = 0; play();
  }
  function slide(p, i) {
    var s = h('div', 'reel');
    var v = document.createElement('video');
    v.className = 'reel-video';
    v.src = p.video; v.loop = true; v.muted = i > 0; v.setAttribute('playsinline', ''); v.preload = 'metadata';
    v.onclick = function () { if (v.paused) { var q = v.play(); if (q && q.catch) q.catch(function () {}); } else v.pause(); };
    s.appendChild(v);

    var side = h('div', 'reel-side');
    var like = h('button', 'reel-btn');
    like.type = 'button'; like.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5S4 15.6 4 10.2A4.6 4.6 0 0 1 12 7.1a4.6 4.6 0 0 1 8 3.1c0 5.4-8 10.3-8 10.3z"/></svg>';
    var n = h('small', '', String(p.likes || 0));
    like.appendChild(n);
    if (p.liked) like.classList.add('on');
    like.onclick = function () {
      api('POST', '/api/posts/' + p.id + '/like').then(function (r) {
        n.textContent = String(r.likes); like.classList.toggle('on', !!r.liked);
      }).catch(function () {});
    };
    var cm = h('button', 'reel-btn');
    cm.type = 'button'; cm.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 11.6a7.9 7.9 0 0 1-11.4 7.1L4 20l1.3-4.9A7.9 7.9 0 1 1 20.5 11.6z"/></svg>';
    var cn = h('small', '', String(p.comments || 0));
    cm.appendChild(cn);
    cm.onclick = function () { comments(p, cn); };
    var sd = h('button', 'reel-btn');
    sd.type = 'button'; sd.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 3.5 3.8 10.2l6.6 3.4 3.4 6.6 6.7-16.7z"/></svg>';
    sd.onclick = function () { share(p); };
    side.appendChild(like); side.appendChild(cm); side.appendChild(sd);
    s.appendChild(side);

    var meta = h('div', 'reel-meta');
    var who = h('b', '', '\u2066@' + (p.author && p.author.username ? p.author.username : '') + '\u2069');
    who.style.cursor = 'pointer';
    who.onclick = function () { close(); if (A.openProfile) A.openProfile(p.author.username); };
    meta.appendChild(who);
    if (p.body) meta.appendChild(h('p', '', p.body));
    s.appendChild(meta);
    return s;
  }
  function comments(p, badge) {
    api('GET', '/api/posts/' + p.id + '/comments').then(function (d) {
      var list0 = d.comments || [];
      var sheet = h('div', 'sheet');
      sheet.style.cssText = 'position:fixed;inset-inline:0;bottom:0;z-index:130;background:#141C2E;color:#F1F5F9;border-radius:18px 18px 0 0;padding:14px;max-height:70vh;display:flex;flex-direction:column;gap:8px';
      var head = h('div', '', 'التعليقات');
      head.style.cssText = 'font-weight:700;display:flex;justify-content:space-between;align-items:center';
      var x = h('button', '', '×'); x.type = 'button'; x.style.cssText = 'background:none;border:0;color:#F1F5F9;font-size:20px';
      x.onclick = function () { sheet.remove(); };
      head.appendChild(x);
      var body = h('div');
      body.style.cssText = 'overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:6px';
      if (!list0.length) body.appendChild(h('p', '', 'مفيش تعليقات لسه.'));
      list0.forEach(function (c) {
        var who = (c.author && c.author.username) || c.username || '';
        body.appendChild(h('p', '', (who ? '@' + who + ': ' : '') + (c.body || '')));
      });
      var row = h('div');
      row.style.cssText = 'display:flex;gap:8px';
      var inp = document.createElement('input');
      inp.type = 'text'; inp.placeholder = 'اكتب تعليق…'; inp.maxLength = 300;
      inp.style.cssText = 'flex:1;padding:10px;border-radius:12px;border:1px solid #223049;background:#2B3A57;color:#F1F5F9';
      var go = h('button', '', 'ابعت'); go.type = 'button';
      go.style.cssText = 'padding:10px 14px;border-radius:12px;border:0;background:#2DD4BF;color:#06231F;font-weight:700';
      go.onclick = function () {
        var txt = inp.value.trim();
        if (!txt) return;
        api('POST', '/api/posts/' + p.id + '/comments', { body: txt }).then(function () {
          body.appendChild(h('p', '', '@' + (A.state && A.state.me ? A.state.me : 'أنا') + ': ' + txt));
          inp.value = '';
          if (badge) badge.textContent = String(Number(badge.textContent || 0) + 1);
        }).catch(function () {});
      };
      row.appendChild(inp); row.appendChild(go);
      sheet.appendChild(head); sheet.appendChild(body); sheet.appendChild(row);
      document.body.appendChild(sheet);
    }).catch(function () {});
  }
  function share(p) {
    api('GET', '/api/contacts').then(function (d) {
      var cs = (d.contacts || []).filter(function (c) { return !c.isBot; });
      var sheet = h('div', 'sheet');
      sheet.style.cssText = 'position:fixed;inset-inline:0;bottom:0;z-index:130;background:#141C2E;color:#F1F5F9;border-radius:18px 18px 0 0;padding:14px;max-height:60vh;overflow-y:auto';
      var head = h('div', '', 'ابعت الفيديو لمين؟');
      head.style.cssText = 'font-weight:700;margin-bottom:8px';
      sheet.appendChild(head);
      if (!cs.length) sheet.appendChild(h('p', '', 'مفيش جهات اتصال لسه.'));
      cs.forEach(function (c) {
        var b = h('button', '', '\u2066@' + c.username + '\u2069');
        b.type = 'button';
        b.style.cssText = 'display:block;width:100%;text-align:start;padding:10px;background:none;border:0;border-bottom:1px solid #223049;color:#F1F5F9';
        b.onclick = function () {
          // مش بنبعت لينك: بنبعت رسالة من نوع ريل، والفيديو بيفتح جوه الشات نفسه.
          var app = window.WaslaApp || A;
          if (app.sendReel) app.sendReel(c.username, p.id);
          b.textContent = '@' + c.username + ' ✓ اتبعت';
          b.disabled = true;
        };
        sheet.appendChild(b);
      });
      document.body.appendChild(sheet);
    }).catch(function () {});
  }
  // فتح الريلز على ريل معيّن (من كارت الفيديو اللي في الشات)
  function openAt(id) {
    if (!root && !build()) return;
    root.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    list.innerHTML = '<div class="reels-empty">بنحمّل…</div>';
    api('GET', '/api/videos').then(function (d) {
      items = d.videos || [];
      render();
      var want = Number(id) || 0, at = -1;
      for (var i = 0; i < items.length; i++) if (items[i].id === want) { at = i; break; }
      if (at > 0) { cur = at; list.scrollTop = at * list.clientHeight; play(); }
    }).catch(function () { list.innerHTML = '<div class="reels-empty">مش راجع دلوقتي</div>'; });
  }
  var btn = document.getElementById('reelsBtn');
  if (btn) btn.addEventListener('click', open);

  // نشر ريل: بيرفع الفيديو على surface=reels عشان يظهر في الريلز بس، مش في الفيد ولا استكشاف.
  var postBtn = document.getElementById('reelsPost');
  var fileInput = document.getElementById('reelsFile');
  if (postBtn && fileInput) {
    postBtn.addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      postBtn.disabled = true; postBtn.textContent = '…';
      fetch('/api/posts/video?surface=reels', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': f.type || 'video/mp4' }, body: f })
        .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error((d && d.error) || 'err'); return d; }); })
        .then(function () {
          fileInput.value = ''; postBtn.disabled = false; postBtn.textContent = '+';
          if (window.WaslaApp && WaslaApp.toast) WaslaApp.toast('اتنشر في الريلز');
          load();
        })
        .catch(function () {
          fileInput.value = ''; postBtn.disabled = false; postBtn.textContent = '+';
          if (window.WaslaApp && WaslaApp.toast) WaslaApp.toast('مش راضي ينشر دلوقتي');
        });
    });
  }

  window.WaslaReels = { open: open, openAt: openAt, close: close };
  // لينك مباشر للريلز: /reels بيفتح التطبيق وبعدين يفتح فيد الفيديوهات لوحده.
  if (/^\/reels\/?$/.test(location.pathname)) {
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      var app = document.getElementById('app');
      if (app && !app.classList.contains('hidden')) { clearInterval(iv); open(); }
      else if (tries > 240) clearInterval(iv);
    }, 500);
  }
})();
