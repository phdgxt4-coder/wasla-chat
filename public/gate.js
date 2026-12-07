/* بوابة التحية — تصميم المالك، نفس الشكل في الصفحة المستقلة وجوّه التطبيق.
   prime() بيتنده من نفس لمسة الدخول عشان الصوت يبدأ، show() بيرسم البوابة وبيوصّلها بالسيرفر. */
(function () {
  'use strict';
  var S = [
    ['vid', '/gate/scene0.mp4', '#FFB347', '#FF9A3C', 'up', 'ريكورد النار'],
    ['img', '/gate/scene1.jpg', '#7FDBFF', '#9FE8FF', 'up', 'لهب أزرق'],
    ['img', '/gate/scene2.jpg', '#6FD3FF', '#7FD8FF', 'up', 'سهرة في الغابة'],
    ['img', '/gate/scene3.jpg', '#FFC24A', '#FFB347', 'up', 'نار وجمر'],
    ['img', '/gate/scene4.jpg', '#FFD27A', '#FFD27A', 'down', 'الغابة بتولّع'],
    ['img', '/gate/scene5.jpg', '#FFB86B', '#FF8A3D', 'up', 'وقفة قدّام النار'],
    ['img', '/gate/scene6.jpg', '#FFD27A', '#FFC070', 'up', 'أفق مولّع'],
    ['img', '/gate/scene7.jpg', '#FFD08A', '#FFD08A', 'up', 'دخان وضوء']
  ];
  var au = null, root = null, gate = null, done = false, started = false;
  var ctx = null, an = null, data = null, cur = 0, pc = '#FFB347', dir = 'up';
  var bass = 0, flash = 0, shake = 0, lastBeat = 0, avg = .25, last = 0, lowFps = false, frames = 0, fpsFrom = 0;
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
  function prime() {
    var a = audio();
    try { var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* المتصفح ممكن يمنع */ }
  }
  function initAudio() {
    if (ctx) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      var src = ctx.createMediaElementSource(audio());
      an = ctx.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = .7;
      src.connect(an); an.connect(ctx.destination);
      data = new Uint8Array(an.frequencyBinCount);
    } catch (e) { ctx = null; an = null; }
  }
  function okNow() { var a = audio(); return !a.paused && !a.ended && (!ctx || ctx.state === 'running'); }
  function tryPlay() {
    initAudio();
    var a = audio(), p = null;
    try { if (ctx && ctx.state !== 'running') p = ctx.resume(); } catch (e) { /* ignore */ }
    var go = function () { try { var q = a.play(); if (q && q.catch) q.catch(function () {}); } catch (e) { /* ignore */ } };
    if (p && p.then) p.then(go, go); else go();
  }
  function paintArm(on) { if (els.pl) els.pl.classList.toggle('g-arm', !!on); }

  function build(i) {
    cur = i; var s = S[i] || S[0];
    var stage = els.stage;
    stage.replaceChildren();
    var sc = mk('div', 'g-sc on'), z = mk('div', 'g-z'), m;
    if (s[0] === 'vid') {
      m = document.createElement('video');
      m.className = 'g-m'; m.src = s[1]; m.muted = true; m.loop = true; m.playsInline = true;
      m.setAttribute('playsinline', ''); m.setAttribute('muted', ''); m.setAttribute('aria-hidden', 'true'); m.preload = 'auto';
    } else {
      m = document.createElement('img'); m.className = 'g-m'; m.alt = ''; m.src = s[1]; m.decoding = 'async';
    }
    z.appendChild(m); sc.appendChild(z); stage.appendChild(sc);
    if (els.dots) {
      els.dots.replaceChildren();
      for (var k = 0; k < S.length; k++) { var it = document.createElement('i'); if (k === i) it.className = 'on'; els.dots.appendChild(it); }
    }
    root.style.setProperty('--ac', s[2]); pc = s[3]; dir = s[4];
    if (els.lbl) els.lbl.textContent = s[5];
    if (s[0] === 'vid') { try { var p = m.play(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* ignore */ } }
  }

  var P = [], B = [];
  for (var pi = 0; pi < 90; pi++) P.push({ x: Math.random(), y: Math.random(), s: 1 + Math.random() * 3, v: .0007 + Math.random() * .0018, w: Math.random() * 6 });
  function beat(p) {
    flash = Math.min(1, .55 + p * .6); shake = Math.min(1, .45 + p * .6);
    var c = Math.floor(20 + p * 44), sg = dir === 'up' ? -1 : 1;
    for (var i = 0; i < c; i++) B.push({ x: .5 + (Math.random() - .5) * .9, y: sg < 0 ? 1.03 : -.03, vx: (Math.random() - .5) * .012, vy: sg * (.009 + Math.random() * .024), l: 1, s: 1.5 + Math.random() * 3.5 });
    if (B.length > 320) B.splice(0, B.length - 320);
  }
  function fmt(t) { return isFinite(t) ? Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') : '0:00'; }

  function loop(now) {
    if (!root) return;
    var dt = Math.min(50, now - last), k = dt / 16.7; last = now;
    frames++; if (now - fpsFrom > 2000) { var fps = frames * 1000 / (now - fpsFrom); if (fps < 45) lowFps = true; frames = 0; fpsFrom = now; }
    var a = audio(), playing = !a.paused && !a.ended, tb = 0;
    if (an && playing && ctx.state === 'running') {
      an.getByteFrequencyData(data);
      var sum = 0; for (var i = 1; i < 8; i++) sum += data[i];
      var b = sum / 7 / 255; tb = Math.min(1, Math.max(0, (b - .3) / .45));
      avg += (b - avg) * .04;
      if (b > avg * 1.15 && b > .4 && now - lastBeat > 170) { lastBeat = now; beat(b); }
    } else if (playing) { tb = .4 + .3 * Math.sin(now / 230); if (now - lastBeat > 470) { lastBeat = now; beat(.5); } }
    else tb = .14 + .1 * Math.sin(now / 650);
    bass += (tb - bass) * (tb > bass ? .65 : .1);
    root.style.setProperty('--bass', bass.toFixed(3));
    flash *= Math.pow(.86, k); shake *= Math.pow(.84, k);
    if (els.fl) els.fl.style.opacity = (flash * .6).toFixed(3);
    if (els.stage) els.stage.style.transform = 'translate(' + ((Math.random() - .5) * 16 * shake).toFixed(1) + 'px,' + ((Math.random() - .5) * 16 * shake).toFixed(1) + 'px)';
    var fx = els.fx, fc = fx.getContext('2d'), sp = els.spec, sc2 = sp.getContext('2d');
    var R = window.devicePixelRatio || 1, W = fx.width, H = fx.height, sg = dir === 'up' ? -1 : 1;
    fc.clearRect(0, 0, W, H);
    if (!lowFps) {
      fc.globalCompositeOperation = 'lighter'; fc.fillStyle = pc; fc.shadowColor = pc; fc.shadowBlur = 14;
      for (var j = 0; j < P.length; j++) {
        var p = P[j]; p.y += sg * p.v * dt * (1 + bass * 6); p.x += Math.sin(now / 900 + p.w) * .0003;
        if (p.y < -.05) p.y = 1.05; if (p.y > 1.05) p.y = -.05;
        fc.globalAlpha = Math.min(1, Math.max(0, .4 + bass * .6));
        fc.beginPath(); fc.arc(p.x * W, p.y * H, p.s * (1 + bass * 1.6) * R, 0, 7); fc.fill();
      }
      for (var q = B.length - 1; q >= 0; q--) {
        var o = B[q]; o.x += o.vx * k; o.y += o.vy * k; o.l -= .011 * k;
        if (o.l <= 0) { B.splice(q, 1); continue; }
        fc.globalAlpha = o.l; fc.beginPath(); fc.arc(o.x * W, o.y * H, o.s * o.l * 1.4 * R, 0, 7); fc.fill();
      }
      fc.globalCompositeOperation = 'source-over'; fc.globalAlpha = 1;
    }
    var w = sp.width, h = sp.height, n = 36, bw = w / n;
    sc2.clearRect(0, 0, w, h); sc2.fillStyle = pc; sc2.shadowColor = pc; sc2.shadowBlur = 10;
    for (var i2 = 0; i2 < n; i2++) {
      var v;
      if (an && playing && ctx.state === 'running') v = Math.pow(data[Math.floor(Math.pow(i2 / n, 1.5) * 80) + 1] / 255, .9);
      else v = playing ? .25 + .2 * Math.sin(now / 180 + i2) : .12 + .05 * Math.sin(now / 400 + i2);
      var bh = Math.max(4, v * h); sc2.globalAlpha = .5 + .5 * v;
      sc2.beginPath();
      if (sc2.roundRect) sc2.roundRect(i2 * bw + bw * .16, h - bh, bw * .68, bh, bw * .3);
      else sc2.rect(i2 * bw + bw * .16, h - bh, bw * .68, bh);
      sc2.fill();
    }
    if (a.duration && els.pf) {
      els.pf.style.width = (a.currentTime / a.duration * 100) + '%';
      els.t1.textContent = fmt(a.currentTime); els.t2.textContent = fmt(a.duration);
    }
    requestAnimationFrame(loop);
  }

  function post(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function leave() { location.replace('/'); }
  function finish() {
    if (done || !gate) return;
    done = true;
    var a = audio();
    var dur = Math.round((a.duration || 21) * 1000);
    var attempt = function () {
      post('/api/greeting/' + gate.id + '/complete', { posMs: dur, durMs: dur }).then(function (j) {
        if (j && (j.ok || j.already)) { leave(); return; }
        setTimeout(function () { done = false; finish(); }, 1200);
      }).catch(function () { setTimeout(function () { done = false; finish(); }, 1500); });
    };
    attempt();
  }
  function markStarted() {
    if (!gate) return;
    post('/api/greeting/' + gate.id + '/start').then(function (j) { started = !!(j && j.ok); }).catch(function () { started = false; });
  }

  function mount(g) {
    gate = g;
    root = mk('div', 'gate-root');
    var app = mk('div', 'g-app');
    els.stage = mk('div', 'g-stage');
    els.fx = document.createElement('canvas'); els.fx.className = 'g-fx';
    els.fl = mk('div', 'g-fl');
    els.pl = mk('div', 'g-pl');
    els.spec = document.createElement('canvas'); els.spec.className = 'g-spec';
    els.pf = mk('div', 'g-pf');
    els.t1 = mk('span', null, '0:00'); els.t2 = mk('span', null, '0:00');
    els.dots = mk('div', 'g-dots');
    els.lbl = mk('span', null, S[0][5]);
    var h1 = mk('h1');
    h1.appendChild(document.createTextNode(g.title || 'دي تحية لعمك مورا'));
    var chip = mk('div', 'g-chip'); chip.appendChild(els.lbl);
    var chipRow = mk('div'); chipRow.appendChild(chip);
    var spacer = mk('div'); spacer.style.flex = '1';
    var pb = mk('div', 'g-pb'); pb.appendChild(els.pf);
    var tm = mk('div', 'g-tm'); tm.append(els.t1, els.t2);
    els.pl.append(els.spec, pb, tm);
    var ui = mk('div', 'g-ui');
    ui.append(chipRow, spacer, h1, mk('p', 'g-sub', 'اسمع الأغنية وابدأ رحلتك معانا'), els.dots, els.pl);
    app.append(els.stage, mk('div', 'g-glow'), els.fx, els.fl, mk('div', 'g-shade'), ui, mk('div', 'g-err'));
    root.appendChild(app);
    document.body.appendChild(root);
    build(Number.isInteger(g.scene) ? g.scene : Math.floor(Math.random() * S.length));
    var size = function () {
      var R = window.devicePixelRatio || 1;
      els.fx.width = els.fx.clientWidth * R; els.fx.height = els.fx.clientHeight * R;
      els.spec.width = els.spec.clientWidth * R; els.spec.height = els.spec.clientHeight * R;
    };
    window.addEventListener('resize', size); size();
    last = performance.now(); fpsFrom = last;

    var a = audio();
    a.addEventListener('playing', function () { started = true; paintArm(false); markStarted(); });
    a.addEventListener('ended', finish);
    a.addEventListener('pause', function () { if (!done && !a.ended && !document.hidden) setTimeout(function () { if (!done && a.paused && !a.ended) tryPlay(); }, 80); });
    a.addEventListener('stalled', function () { if (!done) setTimeout(function () { if (!done && !okNow()) tryPlay(); }, 1200); });
    a.addEventListener('error', function () {
      if (done) return;
      if (els.err) { els.err.style.display = 'block'; els.err.textContent = 'النت قطع والصوت مش وصل. بنحاول تاني…'; }
      setTimeout(function () { if (!done) tryPlay(); }, 1500);
    });
    root.addEventListener('pointerdown', function () {
      if (done) return;
      tryPlay();
      setTimeout(function () { if (okNow()) paintArm(false); }, 150);
    }, true);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !done && !okNow()) tryPlay(); });

    tryPlay();
    setTimeout(function () { if (!okNow()) paintArm(true); }, 800);
    requestAnimationFrame(loop);
  }

  function show(opts, tries) {
    opts = opts || {};
    tries = tries || 0;
    return fetch('/api/greeting', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.pending) { if (opts.onDone) opts.onDone(); else leave(); return; }
        try { mount(j.pending); }
        catch (e) { if (tries < 2) { setTimeout(function () { show(opts, tries + 1); }, 400); } else fail('مش قادرين نجهّز التحية. اضغط عشان نحاول تاني.'); }
      })
      .catch(function () {
        // شبكة بتقطّع: بنحاول تاني بدل ما نسيب الشاشة سودة
        if (tries < 3) { setTimeout(function () { show(opts, tries + 1); }, 900); return; }
        fail('مش قادرين نوصل للسيرفر. اضغط عشان نحاول تاني.');
      });
  }
  function fail(msg) {
    var b = document.querySelector('.gate-root') || document.body;
    var box = document.getElementById('gateFail');
    if (!box) {
      box = mk('div', 'g-fail');
      box.id = 'gateFail';
      box.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;background:#000;color:#FFB347;font:600 16px Cairo,sans-serif;z-index:9500';
      box.addEventListener('click', function () { box.remove(); show({}, 0); });
      b.appendChild(box);
    }
    box.textContent = msg;
  }

  window.WaslaGate = { show: show, prime: prime };
  // الصفحة المستقلة بتشغّل نفسها من هنا، عشان مفيش أي احتمال إن السكربت يسبق تحميل الموديول
  if (document.documentElement.getAttribute('data-gate')) {
    var boot = function () {
      document.title = 'gate-boot';
      show({}).then(function () { document.title = 'gate-shown'; }).catch(function (e) { document.title = 'gate-err'; });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  }
})();
