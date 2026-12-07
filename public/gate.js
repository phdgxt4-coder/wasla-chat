/* بوابة التحية — كارت زجاجي على مقطع النار (النسخة اللي اتعملت 01:38).
   prime() بيتنده من نفس لمسة الدخول عشان الصوت يبدأ، show() بيرسم البوابة وبيوصّلها بالسيرفر.
   القفل كله على السيرفر: بداية التشغيل بتتسجّل عند أول صوت، والبوابة بتتقفل بعد 21 ثانية حقيقية. */
(function () {
  'use strict';
  var au = null, root = null, gate = null, done = false, onDone = null, standalone = false;
  var started = false;
  var CIRC = 2 * Math.PI * 60;
  var els = {};

  function mk(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function audio() {
    if (!au) {
      au = document.createElement('audio');
      au.src = '/greeting.mp3';
      au.preload = 'auto';
      au.setAttribute('playsinline', '');
      au.setAttribute('aria-hidden', 'true');
      au.style.display = 'none';
      document.body.appendChild(au);
    }
    return au;
  }
  // نفس اللمسة اللي أنشأت الحساب بتشغّل الصوت، عشان iOS مايعتبرهاش تشغيل تلقائي.
  function prime() {
    var a = audio();
    try { var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* المتصفح ممكن يمنع */ }
  }
  function okNow() { var a = audio(); return !a.paused && !a.ended; }
  function tryPlay() {
    var a = audio();
    try { var q = a.play(); if (q && q.catch) q.catch(function () {}); } catch (e) { /* ignore */ }
  }
  function fmt(t) { return isFinite(t) && t > 0 ? Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') : '0:00'; }
  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function leave() { location.replace('/'); }

  // السيرفر بيختم لحظة التشغيل الحقيقية. لو التشغيل اتوقف لأي سبب، /pause بيوقف الساعة و/start بيكمّلها.
  function markStarted() {
    if (!gate) return;
    post('/api/greeting/' + gate.id + '/start');
  }
  function markPaused() {
    if (!gate || !started || done) return;
    post('/api/greeting/' + gate.id + '/pause');
  }

  function paint() {
    var a = audio(), d = a.duration || 0, pos = a.currentTime || 0;
    var p = d > 0 ? Math.min(1, pos / d) : 0;
    if (els.ring) els.ring.style.strokeDashoffset = String(CIRC * (1 - p));
    if (els.time) els.time.textContent = fmt(pos) + ' / ' + fmt(d || (gate && gate.durMs ? gate.durMs / 1000 : 0));
  }

  function icon(kind) {
    if (!els.icon) return;
    var d = 'M9 6.5v11l10-5.5z';
    if (kind === 'none') d = '';
    els.icon.setAttribute('d', d);
  }

  function close() {
    var r = root;
    root = null;
    if (r) { r.classList.remove('in'); setTimeout(function () { r.remove(); }, 340); }
    if (onDone) onDone(); else if (standalone) leave();
  }

  function finish() {
    if (done || !gate) return;
    var a = audio(), d = a.duration || 0, pos = a.currentTime || 0;
    // لازم الصوت يوصل 95% من المقطع: دوسة تشغيل ووقف فورًا مش بتعدّي.
    if (!(d > 1) || pos / d < 0.95) return;
    done = true;
    var retry = function (ms) { setTimeout(function () { done = false; finish(); }, ms); };
    post('/api/greeting/' + gate.id + '/complete', { posMs: Math.round(pos * 1000), durMs: Math.round(d * 1000) })
      .then(function (j) {
        if (j && (j.ok || j.already)) { close(); return; }
        // لو الختم ماوصلش للسيرفر لأي سبب، بنختمه دلوقتي والسيرفر هيفتح البوابة بعد ما وقته يكمل.
        if (j && j.error === 'not_started') markStarted();
        retry(1500);
      })
      .catch(function () { retry(1500); });
  }

  function mount(g, opts) {
    gate = g;
    onDone = (opts && opts.onDone) || null;
    root = mk('div', 'greet-gate');

    // الخلفية: مقطع النار من غير علامة مائية، صامت وملفوف، والقفل على الأغنية مش على الفيديو.
    var bg = mk('div', 'greet-bg');
    var vid = document.createElement('video');
    vid.className = 'greet-video';
    vid.src = '/gate/fire.mp4';
    vid.poster = '/gate-fire.jpg';
    vid.muted = true; vid.loop = true; vid.autoplay = true; vid.playsInline = true;
    vid.setAttribute('muted', ''); vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true');
    vid.preload = 'auto';
    bg.appendChild(vid);

    var NS = 'http://www.w3.org/2000/svg';
    var card = mk('div', 'greet-card');
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 132 132'); svg.setAttribute('class', 'greet-ring'); svg.setAttribute('aria-hidden', 'true');
    var c1 = document.createElementNS(NS, 'circle');
    c1.setAttribute('cx', '66'); c1.setAttribute('cy', '66'); c1.setAttribute('r', '60'); c1.setAttribute('class', 'ring-bg');
    var c2 = document.createElementNS(NS, 'circle');
    c2.setAttribute('cx', '66'); c2.setAttribute('cy', '66'); c2.setAttribute('r', '60'); c2.setAttribute('class', 'ring-fg');
    c2.style.strokeDasharray = String(CIRC);
    c2.style.strokeDashoffset = String(CIRC);
    svg.appendChild(c1); svg.appendChild(c2); els.ring = c2;

    var playBtn = mk('button', 'greet-play');
    playBtn.type = 'button';
    playBtn.setAttribute('aria-label', 'شغّل التحية');
    var ico = document.createElementNS(NS, 'svg');
    ico.setAttribute('viewBox', '0 0 24 24'); ico.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M9 6.5v11l10-5.5z');
    ico.appendChild(path);
    playBtn.appendChild(ico);
    els.play = playBtn; els.icon = path;

    var player = mk('div', 'greet-player');
    player.appendChild(svg); player.appendChild(playBtn);
    els.time = mk('div', 'greet-time', '0:00 / ' + fmt((g.durMs || 21000) / 1000));
    els.time.setAttribute('dir', 'ltr');
    els.err = mk('div', 'greet-err');
    els.err.style.display = 'none';

    // الكارت اتشال: الفيديو هو الخلفية واللي فوقه سطر واحد بس، والحلقة بتوريك لحد فين وصلت.
    card.classList.add('bare');
    card.appendChild(mk('h1', 'greet-title', g.title || 'دي تحية لعمك مورا'));
    var mid = mk('div', 'greet-mid');
    mid.appendChild(player);
    mid.appendChild(els.time);
    mid.appendChild(els.err);
    card.appendChild(mid);

    root.appendChild(bg);
    root.appendChild(mk('div', 'greet-veil'));
    root.appendChild(card);
    document.body.appendChild(root);
    requestAnimationFrame(function () { if (root) root.classList.add('in'); });
    try { var pv = vid.play(); if (pv && pv.catch) pv.catch(function () {}); } catch (e) { /* التشغيل التلقائي ممكن يتمنع */ }

    var a = audio();
    a.addEventListener('playing', function () {
      started = true;
      if (els.play) { els.play.classList.add('on'); els.play.classList.add('locked'); }
      icon('none');
      if (els.err) els.err.style.display = 'none';
      markStarted();
      paint();
    });
    // مفيش إيد للمستخدم على الصوت. لو المتصفح هو اللي وقفه (مكالمة، الشاشة اتقفلت)، الساعة بتقف معاه.
    a.addEventListener('pause', function () {
      if (els.play) els.play.classList.remove('on');
      if (!done && !a.ended) { markPaused(); }
    });
    a.addEventListener('timeupdate', function () { paint(); finish(); });
    a.addEventListener('loadedmetadata', paint);
    a.addEventListener('ended', finish);
    a.addEventListener('error', function () {
      if (done || !els.err) return;
      els.err.style.display = 'block';
      els.err.textContent = 'النت قطع والصوت مش وصل. بنحاول تاني…';
      setTimeout(function () { if (!done) tryPlay(); }, 1500);
    });
    a.addEventListener('stalled', function () {
      if (!done) setTimeout(function () { if (!done && !okNow()) tryPlay(); }, 1200);
    });

    // الدوسة الأولى بس هي اللي بتشغّل. بعد كده الحلقة عرض تقدّم مش زرار.
    playBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (done || started) return;
      tryPlay();
    });
    window.addEventListener('pagehide', function () { if (started && !done) markPaused(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (started && !done) markPaused(); return; }
      if (started && !done && a.paused && !a.ended) tryPlay();
    });

    paint();
    // لو الصوت بدأ من نفس لمسة التسجيل، البوابة بتترسم والصوت شغال أصلاً، فبنختم من غير ما نستنى حدث playing تاني.
    if (okNow() || a.currentTime > 0) {
      started = true;
      if (els.play) { els.play.classList.add('on'); els.play.classList.add('locked'); }
      icon('none');
      markStarted();
    }
  }

  function show(opts, tries) {
    opts = opts || {};
    tries = tries || 0;
    return fetch('/api/greeting', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.pending) { if (opts.onDone) opts.onDone(); else if (standalone) leave(); return; }
        try { mount(j.pending, opts); }
        catch (e) { if (tries < 2) { setTimeout(function () { show(opts, tries + 1); }, 400); } else fail('مش قادرين نجهّز التحية. اضغط عشان نحاول تاني.'); }
      })
      .catch(function () {
        // شبكة بتقطّع: بنحاول تاني بدل ما نسيب الشاشة سودة
        if (tries < 3) { setTimeout(function () { show(opts, tries + 1); }, 900); return; }
        fail('مش قادرين نوصل للسيرفر. اضغط عشان نحاول تاني.');
      });
  }
  function fail(msg) {
    var b = document.querySelector('.greet-gate') || document.body;
    var box = document.getElementById('gateFail');
    if (!box) {
      box = mk('div', 'g-fail');
      box.id = 'gateFail';
      box.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;background:#06090f;color:#FFB347;font:600 16px Cairo,sans-serif;z-index:9500';
      box.addEventListener('click', function () { box.remove(); show({}, 0); });
      b.appendChild(box);
    }
    box.textContent = msg;
  }

  window.WaslaGate = { show: show, prime: prime };
  // الصفحة المستقلة (تحديث الصفحة أو لينك مباشر) بتشغّل نفسها من هنا.
  standalone = !!document.documentElement.getAttribute('data-gate');
  if (standalone) {
    var boot = function () { show({}); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  }
})();
