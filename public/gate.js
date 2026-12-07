/* بوابة التحية — كارت زجاجي على مقطع النار (النسخة اللي اتعملت 01:38).
   prime() بيتنده من نفس لمسة الدخول عشان الصوت يبدأ، show() بيرسم البوابة وبيوصّلها بالسيرفر.
   القفل كله على السيرفر: بداية التشغيل بتتسجّل عند أول صوت، والبوابة بتتقفل بعد 21 ثانية حقيقية. */
(function () {
  'use strict';
  var au = null, root = null, gate = null, done = false, onDone = null, standalone = false;
  var started = false;
  var CIRC = 2 * Math.PI * 104;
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
    ensureAnalyser();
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

  // محلل الصوت: بيدّي الدواير والموجة حركة حقيقية من المقطع نفسه. بيتفتح جوّه أول لمسة عشان iOS يسمح.
  var actx = null, analyser = null, freq = null, srcNode = null, rafId = 0, lvl = 0;
  function ensureAnalyser() {
    if (actx) { if (actx.state === 'suspended') { try { actx.resume(); } catch (e) { /* ignore */ } } return; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      actx = new AC();
      var a = audio();
      srcNode = actx.createMediaElementSource(a);
      analyser = actx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.75;
      srcNode.connect(analyser);
      analyser.connect(actx.destination);
      freq = new Uint8Array(analyser.frequencyBinCount);
      if (actx.state === 'suspended') actx.resume();
    } catch (e) { actx = null; analyser = null; }
  }
  function level() {
    if (!analyser) return 0;
    analyser.getByteFrequencyData(freq);
    var sum = 0, n = 0;
    for (var i = 2; i < 64; i++) { sum += freq[i]; n++; }
    return n ? Math.min(1, (sum / n) / 150) : 0;
  }
  function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } }
  function loop() {
    rafId = 0;
    if (!root) return;
    var a = audio(), d = a.duration || 0, pos = a.currentTime || 0;
    var p = d > 0 ? Math.min(1, pos / d) : 0;
    lvl = lvl * 0.7 + level() * 0.3;
    if (els.pulse) els.pulse.style.transform = 'scale(' + (1 + lvl * 0.09).toFixed(3) + ')';
    if (els.halo) els.halo.style.opacity = String(0.30 + lvl * 0.55);
    if (els.ring) els.ring.style.strokeDashoffset = String(CIRC * (1 - p));
    if (els.bar) els.bar.style.width = (p * 100).toFixed(2) + '%';
    if (els.dot) els.dot.style.left = (p * 100).toFixed(2) + '%';
    if (els.wave) drawWave();
    if (els.time) els.time.textContent = fmt(pos) + ' / ' + fmt(d || (gate && gate.durMs ? gate.durMs / 1000 : 0));
    rafId = requestAnimationFrame(loop);
  }
  function startLoop() { if (!rafId && root) rafId = requestAnimationFrame(loop); }
  function sizeWave() {
    var cv = els.wave;
    if (!cv) return;
    var r = cv.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
    drawWave();
  }
  function drawWave() {
    var cv = els.wave, ctx = cv.getContext('2d');
    if (!ctx) return;
    var w = cv.width, h = cv.height, mid = h / 2, bars = 56, step = w / bars;
    ctx.clearRect(0, 0, w, h);
    var grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(217,178,95,.15)');
    grad.addColorStop(.22, 'rgba(233,212,154,.85)');
    grad.addColorStop(.5, 'rgba(143,243,226,.95)');
    grad.addColorStop(.78, 'rgba(233,212,154,.85)');
    grad.addColorStop(1, 'rgba(217,178,95,.15)');
    ctx.strokeStyle = grad; ctx.lineWidth = 2; ctx.lineCap = 'round';
    var data = freq, live = !!analyser;
    for (var i = 0; i < bars; i++) {
      var x = i * step + step / 2;
      var v;
      if (live) {
        var idx = 2 + Math.floor(Math.pow(i / bars, 1.25) * 90);
        v = (data[idx] || 0) / 255;
      } else {
        v = 0.08 + 0.05 * Math.sin(i * 0.7);
      }
      var amp = Math.max(1.5, Math.pow(v, 1.35) * (h * 0.46));
      ctx.beginPath(); ctx.moveTo(x, mid - amp); ctx.lineTo(x, mid + amp); ctx.stroke();
    }
  }

  function paint() {
    var a = audio(), d = a.duration || 0, pos = a.currentTime || 0;
    var p = d > 0 ? Math.min(1, pos / d) : 0;
    if (els.ring) els.ring.style.strokeDashoffset = String(CIRC * (1 - p));
    if (els.bar) els.bar.style.width = (p * 100).toFixed(2) + '%';
    if (els.dot) els.dot.style.left = (p * 100).toFixed(2) + '%';
    if (els.time) els.time.textContent = fmt(pos) + ' / ' + fmt(d || (gate && gate.durMs ? gate.durMs / 1000 : 0));
  }

  // أيقونة السماعة للزينة بس: مالهاش أي دوسة ولا بتكتم الصوت.
  function icon(kind) {
    if (!els.icon) return;
    els.icon.innerHTML = '<path d="M4.5 10.2h3.2L12.6 6.4v11.2L7.7 13.8H4.5z" fill="currentColor" stroke="none"></path>' +
      '<path d="M15.6 9.6a3.6 3.6 0 0 1 0 4.8"></path>' +
      '<path d="M18.2 7.2a7.2 7.2 0 0 1 0 9.6"></path>';
  }

  function close() {
    stopLoop();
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
    var card = mk('div', 'greet-card neon');
    // نقشة فوق في النص وزوايا دهبية: الإطار النيون اللي في الصورة اللي بعتها.
    card.appendChild(mk('span', 'neon-notch'));
    ['tl', 'tr', 'bl', 'br'].forEach(function (c) {
      var cor = mk('span', 'neon-corner ' + c);
      cor.appendChild(mk('i')); cor.appendChild(mk('i'));
      card.appendChild(cor);
    });
    card.appendChild(mk('span', 'greet-kicker', 'وصلة'));
    // العنوان: النص اللي بيتحدد من لوحة التحكم وقت إرسال التحية، والافتراضي لو مفيش.
    card.appendChild(mk('h1', 'greet-title', (g.title && String(g.title).trim()) || 'دي تحية لعمك مورا'));

    var stage = mk('div', 'greet-stage');
    var orb = document.createElementNS(NS, 'svg');
    orb.setAttribute('viewBox', '0 0 300 300'); orb.setAttribute('class', 'greet-orb'); orb.setAttribute('aria-hidden', 'true');
    var defs = document.createElementNS(NS, 'defs');
    defs.innerHTML = '<linearGradient id="gTeal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9f6ea"/><stop offset=".55" stop-color="#43ccb9"/><stop offset="1" stop-color="#1f8d84"/></linearGradient>' +
      '<linearGradient id="gGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e6b8"/><stop offset="1" stop-color="#c9a557"/></linearGradient>';
    orb.appendChild(defs);
    var pulse = document.createElementNS(NS, 'g');
    pulse.setAttribute('class', 'orb-pulse');
    function ring(r, stroke, w, dash, op, cls) {
      var c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', '150'); c.setAttribute('cy', '150'); c.setAttribute('r', String(r));
      c.setAttribute('fill', 'none'); c.setAttribute('stroke', stroke); c.setAttribute('stroke-width', String(w));
      if (dash) c.setAttribute('stroke-dasharray', dash);
      if (op != null) c.setAttribute('opacity', String(op));
      if (cls) c.setAttribute('class', cls);
      return c;
    }
    pulse.appendChild(ring(140, 'rgba(143,243,226,.14)', 1));
    pulse.appendChild(ring(126, 'rgba(67,204,185,.35)', 1.2, '2 8'));
    pulse.appendChild(ring(112, 'url(#gTeal)', 1.8, null, .45, 'orb-halo'));
    pulse.appendChild(ring(92, 'url(#gGold)', 1.1, '1 9', .8));
    pulse.appendChild(ring(74, 'rgba(143,243,226,.28)', 1));
    // شرطات دهبية حوالين الدواير
    for (var t = 0; t < 48; t++) {
      var ang = (t / 48) * Math.PI * 2, r1 = 132, r2 = (t % 4 === 0) ? 137 : 134.5;
      var ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', String(150 + Math.cos(ang) * r1)); ln.setAttribute('y1', String(150 + Math.sin(ang) * r1));
      ln.setAttribute('x2', String(150 + Math.cos(ang) * r2)); ln.setAttribute('y2', String(150 + Math.sin(ang) * r2));
      ln.setAttribute('stroke', 'url(#gGold)'); ln.setAttribute('stroke-width', (t % 4 === 0) ? '1.6' : '1'); ln.setAttribute('opacity', (t % 4 === 0) ? '.85' : '.45');
      pulse.appendChild(ln);
    }
    orb.appendChild(pulse);
    var prog = document.createElementNS(NS, 'circle');
    prog.setAttribute('cx', '150'); prog.setAttribute('cy', '150'); prog.setAttribute('r', '104');
    prog.setAttribute('fill', 'none'); prog.setAttribute('stroke', 'url(#gTeal)'); prog.setAttribute('stroke-width', '2.6');
    prog.setAttribute('stroke-linecap', 'round'); prog.setAttribute('transform', 'rotate(-90 150 150)');
    prog.setAttribute('class', 'ring-fg');
    prog.style.strokeDasharray = String(CIRC);
    prog.style.strokeDashoffset = String(CIRC);
    orb.appendChild(prog);
    els.ring = prog; els.pulse = pulse; els.halo = pulse.querySelector('.orb-halo');

    var wave = document.createElement('canvas');
    wave.className = 'greet-wave';
    els.wave = wave;

    var playBtn = mk('button', 'greet-play');
    playBtn.type = 'button';
    playBtn.setAttribute('aria-label', 'شغّل التحية');
    var ico = document.createElementNS(NS, 'svg');
    ico.setAttribute('viewBox', '0 0 24 24'); ico.setAttribute('aria-hidden', 'true');
    playBtn.appendChild(ico);
    els.play = playBtn; els.icon = ico;
    icon('speaker');

    stage.appendChild(orb); stage.appendChild(wave); stage.appendChild(playBtn);
    card.appendChild(stage);

    els.time = mk('div', 'greet-time', '0:00 / ' + fmt((g.durMs || 21000) / 1000));
    els.time.setAttribute('dir', 'ltr');
    card.appendChild(els.time);

    var bar = mk('div', 'greet-bar');
    els.bar = mk('div', 'greet-bar-fill');
    els.dot = mk('div', 'greet-bar-dot');
    bar.appendChild(els.bar); bar.appendChild(els.dot);
    card.appendChild(bar);

    els.err = mk('div', 'greet-err');
    els.err.style.display = 'none';
    card.appendChild(els.err);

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
      ensureAnalyser();
      tryPlay();
    });
    window.addEventListener('pagehide', function () { if (started && !done) markPaused(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (started && !done) markPaused(); return; }
      if (started && !done && a.paused && !a.ended) tryPlay();
    });

    sizeWave();
    window.addEventListener('resize', sizeWave);
    startLoop();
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
