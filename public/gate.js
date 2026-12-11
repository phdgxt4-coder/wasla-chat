/* بوابة التحية — الكارت النيون اللي في صورته، فوق مقطع النار.
   prime() بيتنده من نفس لمسة الدخول عشان الصوت يبدأ، show() بيرسم البوابة وبيوصّلها بالسيرفر.
   القفل كله على السيرفر: بداية التشغيل بتتسجّل عند أول صوت، والبوابة بتتقفل بعد 21 ثانية حقيقية.
   مفيش زرار وقف ولا تخطي: الصوت لازم يوصل آخره عشان الحساب يفتح. */
(function () {
  'use strict';
  var au = null, root = null, gate = null, done = false, onDone = null, standalone = false;
  var started = false;
  var CIRC = 2 * Math.PI * 104;
  var els = {};
  var NS = 'http://www.w3.org/2000/svg';

  function mk(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function svg(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (attrs[k] != null) n.setAttribute(k, String(attrs[k])); });
    return n;
  }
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
      analyser.smoothingTimeConstant = 0.78;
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
    lvl = lvl * 0.72 + level() * 0.28;
    if (els.pulse) els.pulse.style.transform = 'scale(' + (1 + lvl * 0.10).toFixed(3) + ')';
    if (els.sparkle) els.sparkle.style.opacity = String(0.30 + lvl * 0.60);
    if (els.ring) els.ring.style.strokeDashoffset = String(CIRC * (1 - p));
    if (els.bar) els.bar.style.width = (p * 100).toFixed(2) + '%';
    if (els.dot) els.dot.style.left = (p * 100).toFixed(2) + '%';
    if (els.wave) drawWave();
    if (els.embers) drawEmbers();
    if (els.time) els.time.textContent = fmt(pos) + ' / ' + fmt(d || (gate && gate.durMs ? gate.durMs / 1000 : 0));
    rafId = requestAnimationFrame(loop);
  }
  function startLoop() { if (!rafId && root) rafId = requestAnimationFrame(loop); }
  function fitCanvas(cv, h) {
    if (!cv) return 1;
    var r = cv.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round((r.width || 1) * dpr));
    cv.height = Math.max(1, Math.round((h || r.height || 1) * dpr));
    return dpr;
  }
  function sizeWave() {
    if (!els.wave) return;
    els.waveDpr = fitCanvas(els.wave);
    drawWave();
  }
  // موجة ناعمة (خط واحد متموّج) زي الصورة، مش شرطات.
  function drawWave() {
    var cv = els.wave;
    if (!cv) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var w = cv.width, h = cv.height, mid = h / 2, n = 76;
    ctx.clearRect(0, 0, w, h);
    var grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(217,178,95,.10)');
    grad.addColorStop(.16, 'rgba(240,217,154,.92)');
    grad.addColorStop(.42, 'rgba(160,246,232,.98)');
    grad.addColorStop(.62, 'rgba(160,246,232,.95)');
    grad.addColorStop(.86, 'rgba(240,217,154,.92)');
    grad.addColorStop(1, 'rgba(217,178,95,.10)');
    var live = !!analyser, data = freq, pts = [];
    for (var i = 0; i < n; i++) {
      var v;
      if (live) {
        var idx = 2 + Math.floor(Math.pow(i / (n - 1), 1.15) * 96);
        v = (data[idx] || 0) / 255;
      } else {
        v = 0.10 + 0.055 * Math.sin(i * 0.33);
      }
      var edge = Math.sin((i / (n - 1)) * Math.PI);
      pts.push(mid - v * edge * (h * 0.44));
    }
    function trace(scale) {
      ctx.beginPath();
      ctx.moveTo(0, mid + (pts[0] - mid) * scale);
      for (var i = 1; i < n - 1; i++) {
        var xc = (i / (n - 1)) * w, xn = ((i + 1) / (n - 1)) * w;
        var yc = mid + (pts[i] - mid) * scale, yn = mid + (pts[i + 1] - mid) * scale;
        ctx.quadraticCurveTo(xc, yc, (xc + xn) / 2, (yc + yn) / 2);
      }
      ctx.lineTo(w, mid + (pts[n - 1] - mid) * scale);
    }
    var dpr = els.waveDpr || 1;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = grad;
    ctx.shadowColor = 'rgba(160,246,232,1)'; ctx.shadowBlur = 18 * dpr;
    ctx.lineWidth = 3.2 * dpr; ctx.globalAlpha = 1; trace(1); ctx.stroke();
    ctx.shadowBlur = 8 * dpr; ctx.lineWidth = 1.3 * dpr; ctx.strokeStyle = 'rgba(255,252,236,.95)'; ctx.globalAlpha = .7; trace(1); ctx.stroke(); ctx.strokeStyle = grad;
    ctx.shadowBlur = 0; ctx.lineWidth = 1.3 * dpr; ctx.globalAlpha = .34; trace(-0.6); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // شرارات ونار طايرة فوق صورة الخلفية.
  var embers = [];
  function seedEmbers(w, h) {
    embers = [];
    var count = Math.round(Math.min(120, Math.max(55, w / 4.5)));
    for (var i = 0; i < count; i++) {
      embers.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.6 + Math.random() * 2.1,
        vy: 0.18 + Math.random() * 0.75,
        vx: (Math.random() - 0.5) * 0.22,
        a: 0.25 + Math.random() * 0.6,
        warm: Math.random() > 0.22,
        ph: Math.random() * Math.PI * 2
      });
    }
  }
  function drawEmbers() {
    var cv = els.embers;
    if (!cv) return;
    var ctx = cv.getContext('2d');
    if (!ctx) return;
    var w = cv.width, h = cv.height, dpr = els.embersDpr || 1;
    if (!embers.length) seedEmbers(w, h);
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    var t = performance.now() / 1000;
    for (var i = 0; i < embers.length; i++) {
      var e = embers[i];
      e.y -= e.vy * dpr;
      e.x += (e.vx + Math.sin(t * 1.4 + e.ph) * 0.18) * dpr;
      if (e.y < -6 * dpr) { e.y = h + 4 * dpr; e.x = Math.random() * w; }
      if (e.x < -6 * dpr) e.x = w + 4 * dpr;
      if (e.x > w + 6 * dpr) e.x = -4 * dpr;
      var flick = 0.65 + 0.35 * Math.sin(t * 3.1 + e.ph);
      var a = e.a * flick;
      var r = e.r * dpr;
      var g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r * 3.4);
      if (e.warm) {
        g.addColorStop(0, 'rgba(255,226,160,' + a + ')');
        g.addColorStop(.45, 'rgba(240,160,60,' + (a * 0.55) + ')');
        g.addColorStop(1, 'rgba(220,110,30,0)');
      } else {
        g.addColorStop(0, 'rgba(190,250,255,' + (a * 0.9) + ')');
        g.addColorStop(.5, 'rgba(90,220,235,' + (a * 0.45) + ')');
        g.addColorStop(1, 'rgba(60,180,200,0)');
      }
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(e.x, e.y, r * 3.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function sizeEmbers() {
    if (!els.embers) return;
    els.embersDpr = fitCanvas(els.embers);
    embers = [];
  }

  function paint() {
    var a = audio(), d = a.duration || 0, pos = a.currentTime || 0;
    var p = d > 0 ? Math.min(1, pos / d) : 0;
    if (els.ring) els.ring.style.strokeDashoffset = String(CIRC * (1 - p));
    if (els.bar) els.bar.style.width = (p * 100).toFixed(2) + '%';
    if (els.dot) els.dot.style.left = (p * 100).toFixed(2) + '%';
    if (els.time) els.time.textContent = fmt(pos) + ' / ' + fmt(d || (gate && gate.durMs ? gate.durMs / 1000 : 0));
  }

  // السماعة دهبية جوه دايرة غامقة، زي الصورة. زينة بس: مالهاش دوسة ولا بتكتم الصوت.
  function icon() {
    if (!els.icon) return;
    els.icon.innerHTML = '<defs><linearGradient id="spkGold" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#fff8e0"/><stop offset=".45" stop-color="#f0d99a"/><stop offset="1" stop-color="#c19a4f"/></linearGradient></defs>' +
      '<path d="M3.9 9.6h3.3l5.1-4.2c.6-.5 1.4-.1 1.4.7v11.8c0 .8-.8 1.2-1.4.7l-5.1-4.2H3.9c-.5 0-.9-.4-.9-.9v-3c0-.5.4-.9.9-.9z" ' +
      'fill="url(#spkGold)" stroke="rgba(110,72,18,.55)" stroke-width=".5" stroke-linejoin="round"/>' +
      '<path d="M16.6 8.9a4.4 4.4 0 0 1 0 6.2" fill="none" stroke="url(#spkGold)" stroke-width="1.7" stroke-linecap="round"/>' +
      '<path d="M19.4 6.4a8 8 0 0 1 0 11.2" fill="none" stroke="url(#spkGold)" stroke-width="1.7" stroke-linecap="round"/>';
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
        // الصوت خلص فعلًا والسيرفر لسه فاكره ناقص (ساعة كانت واقفة): نعيد تشغيل الساعة بدل
        // ما نفضل نحاول للأبد على ساعة واقفة.
        if (j && j.error === 'not_finished') markStarted();
        retry(1500);
      })
      .catch(function () { retry(1500); });
  }

  // نقشة الزوايا الدهبية اللي في الصورة.
  var filId = 0;
  function filigree(cls) {
    filId += 1;
    var id = 'fil' + filId;
    var s = svg('svg', { viewBox: '0 0 44 44', class: 'neon-fil ' + cls, 'aria-hidden': 'true' });
    s.innerHTML = '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#fff3cf"/><stop offset=".55" stop-color="#e9d49a"/><stop offset="1" stop-color="#b98d3c"/></linearGradient></defs>' +
      '<path d="M3 20C3 10.6 10.6 3 20 3" fill="none" stroke="url(#' + id + ')" stroke-width="1.6" stroke-linecap="round" opacity=".95"/>' +
      '<path d="M3 20c0-6 3.4-10.6 8.2-12.2 3.6-1.2 7 .6 7.6 3.6.6 3-1.6 5.4-4.3 5.4-2.2 0-3.8-1.5-3.8-3.4" fill="none" stroke="url(#' + id + ')" stroke-width="1.25" stroke-linecap="round" opacity=".9"/>' +
      '<path d="M8 27c1.4 4.6 4.6 7.8 9.2 9.2" fill="none" stroke="url(#' + id + ')" stroke-width="1" stroke-linecap="round" opacity=".55"/>' +
      '<circle cx="26.5" cy="7.5" r="1.5" fill="#f4e3b4" opacity=".9"/>' +
      '<circle cx="31.5" cy="11.5" r="1" fill="#f4e3b4" opacity=".6"/>';
    return s;
  }

  function mount(g, opts) {
    gate = g;
    onDone = (opts && opts.onDone) || null;
    root = mk('div', 'greet-gate');

    // الخلفية: مقطع النار، صامت وملفوف، والقفل على الأغنية مش على الفيديو.
    var bg = mk('div', 'greet-bg');
    var vid = document.createElement('video');
    vid.className = 'greet-video';
    vid.src = '/gate/fire.mp4';
    vid.poster = '/gate-fire.jpg';
    vid.muted = true; vid.loop = true; vid.autoplay = true; vid.playsInline = true;
    vid.setAttribute('muted', ''); vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true');
    vid.preload = 'auto';
    bg.appendChild(vid);

    var card = mk('div', 'greet-card neon');
    // الإطار المزدوج: خط نيون خارجي (سماوي لدهبي) وخط دهبي رفيع جوّه.
    card.appendChild(mk('span', 'neon-inner'));
    card.appendChild(mk('span', 'neon-notch'));
    var earL = mk('span', 'neon-ear left'), earR = mk('span', 'neon-ear right');
    card.appendChild(earL); card.appendChild(earR);
    ['tl', 'tr', 'bl', 'br'].forEach(function (c) { card.appendChild(filigree(c)); });
    card.appendChild(mk('span', 'greet-kicker', 'وصلة'));
    // العنوان: النص اللي بيتحدد من لوحة التحكم وقت إرسال التحية، والافتراضي لو مفيش.
    var titleTxt = (g.title && String(g.title).trim()) || 'دي تحية لعمك مورا';
    var h1 = mk('h1', 'greet-title', titleTxt);
    h1.setAttribute('data-txt', titleTxt);
    card.appendChild(h1);

    var stage = mk('div', 'greet-stage');
    var orb = svg('svg', { viewBox: '0 0 300 300', class: 'greet-orb', 'aria-hidden': 'true' });
    var defs = svg('defs');
    defs.innerHTML = '<linearGradient id="gTeal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9fff6"/><stop offset=".55" stop-color="#43ccb9"/><stop offset="1" stop-color="#1f8d84"/></linearGradient>' +
      '<linearGradient id="gGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset="1" stop-color="#c19a4f"/></linearGradient>' +
      '<radialGradient id="gDisc" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="rgba(70,110,140,.55)"/><stop offset=".55" stop-color="rgba(14,24,36,.92)"/><stop offset="1" stop-color="rgba(4,8,14,.98)"/></radialGradient>';
    orb.appendChild(defs);

    var pulse = svg('g', { class: 'orb-pulse' });
    function ring(r, stroke, w, dash, op, cls) {
      return svg('circle', { cx: 150, cy: 150, r: r, fill: 'none', stroke: stroke, 'stroke-width': w, 'stroke-dasharray': dash || null, opacity: op == null ? null : op, class: cls || null });
    }
    // دواير كتير متراكبة: النواة الغامقة اللي ورا السماعة، وبعدها حلقات نيون وذهبية.
    pulse.appendChild(svg('circle', { cx: 150, cy: 150, r: 76, fill: 'url(#gDisc)', stroke: 'rgba(233,212,154,.30)', 'stroke-width': 1 }));
    pulse.appendChild(ring(147, 'rgba(143,243,226,.10)', 9));
    pulse.appendChild(ring(140, 'url(#gTeal)', 1.4, '1 5', .70));
    pulse.appendChild(ring(133, 'rgba(233,212,154,.70)', 1.1, null, .85));
    pulse.appendChild(ring(126, 'url(#gTeal)', 3.4, null, .70, 'orb-halo'));
    pulse.appendChild(ring(116, 'rgba(201,255,246,.55)', 1.2, '3 6', .85));
    pulse.appendChild(ring(107, 'url(#gGold)', 1.9, null, .85));
    pulse.appendChild(ring(98, 'rgba(143,243,226,.55)', 1.4, '2 7', .90));
    pulse.appendChild(ring(89, 'url(#gGold)', 1.1, '1 8', .70));
    pulse.appendChild(ring(80, 'rgba(201,255,246,.42)', 1));
    // شرطات دهبية حوالين الدواير
    for (var t = 0; t < 64; t++) {
      var ang = (t / 64) * Math.PI * 2, r1 = 133, r2 = (t % 8 === 0) ? 141 : (t % 2 === 0 ? 136 : 134);
      pulse.appendChild(svg('line', {
        x1: 150 + Math.cos(ang) * r1, y1: 150 + Math.sin(ang) * r1,
        x2: 150 + Math.cos(ang) * r2, y2: 150 + Math.sin(ang) * r2,
        stroke: 'url(#gGold)', 'stroke-width': (t % 8 === 0) ? 1.8 : 1, 'stroke-linecap': 'round',
        opacity: (t % 8 === 0) ? .95 : (t % 2 === 0 ? .6 : .35)
      }));
    }
    orb.appendChild(pulse);

    // شرارات ونجوم حوالين الدواير، بتلمع مع الصوت.
    var sparkle = svg('g', { class: 'orb-sparkle' });
    var rnd = 1234567;
    function rndNext() { rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; return rnd / 0x7fffffff; }
    for (var sp = 0; sp < 26; sp++) {
      var a2 = rndNext() * Math.PI * 2, rr = 82 + rndNext() * 58;
      var cx2 = 150 + Math.cos(a2) * rr, cy2 = 150 + Math.sin(a2) * rr;
      var big = rndNext() > 0.72;
      var size = big ? 3.4 : 1.9;
      sparkle.appendChild(svg('path', {
        d: 'M' + cx2 + ' ' + (cy2 - size) + 'L' + (cx2 + size * .34) + ' ' + cy2 + 'L' + cx2 + ' ' + (cy2 + size) + 'L' + (cx2 - size * .34) + ' ' + cy2 + 'Z',
        fill: big ? 'url(#gGold)' : '#c9fff6', opacity: big ? .95 : .6
      }));
    }
    // شعاعات ضوء من المركز
    for (var ry = 0; ry < 10; ry++) {
      var ang2 = (ry / 10) * Math.PI * 2 + .22;
      sparkle.appendChild(svg('line', {
        x1: 150 + Math.cos(ang2) * 96, y1: 150 + Math.sin(ang2) * 96,
        x2: 150 + Math.cos(ang2) * (126 + (ry % 3) * 6), y2: 150 + Math.sin(ang2) * (126 + (ry % 3) * 6),
        stroke: 'rgba(201,255,246,.45)', 'stroke-width': .9, 'stroke-linecap': 'round'
      }));
    }
    orb.appendChild(sparkle);
    els.sparkle = sparkle;

    var prog = svg('circle', {
      cx: 150, cy: 150, r: 104, fill: 'none', stroke: 'url(#gTeal)', 'stroke-width': 2.4,
      'stroke-linecap': 'round', transform: 'rotate(-90 150 150)', class: 'ring-fg'
    });
    prog.style.strokeDasharray = String(CIRC);
    prog.style.strokeDashoffset = String(CIRC);
    orb.appendChild(prog);
    els.ring = prog; els.pulse = pulse;

    var wave = document.createElement('canvas');
    wave.className = 'greet-wave';
    els.wave = wave;

    var playBtn = mk('button', 'greet-play');
    playBtn.type = 'button';
    playBtn.setAttribute('aria-label', 'شغّل التحية');
    var ico = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    playBtn.appendChild(ico);
    els.play = playBtn; els.icon = ico;
    icon();

    // الزرار اللي كان شكله ميكروفون اتشال: التحية بتشتغل لوحدها، والدوايرة والموجة هما المؤشر.
    stage.appendChild(orb); stage.appendChild(wave);
    card.appendChild(stage);

    els.hint = mk('div', 'greet-hint', '');
    card.appendChild(els.hint);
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

    var emberCv = document.createElement('canvas');
    emberCv.className = 'greet-embers';
    els.embers = emberCv;

    root.appendChild(bg);
    root.appendChild(mk('div', 'greet-veil'));
    root.appendChild(emberCv);
    root.appendChild(card);
    document.body.appendChild(root);
    requestAnimationFrame(function () { if (root) root.classList.add('in'); });
    try { var pv = vid.play(); if (pv && pv.catch) pv.catch(function () {}); } catch (e) { /* التشغيل التلقائي ممكن يتمنع */ }

    var a = audio();
    a.addEventListener('playing', function () {
      started = true;
      if (els.play) { els.play.classList.add('on'); els.play.classList.add('locked'); }
      icon();
      if (els.err) els.err.style.display = 'none';
      if (els.hint) els.hint.style.display = 'none';
      markStarted();
      paint();
    });
    // مفيش إيد للمستخدم على الصوت. لو المتصفح هو اللي وقفه (مكالمة، الشاشة اتقفلت)، الساعة بتقف معاه.
    a.addEventListener('pause', function () {
      if (els.play) els.play.classList.remove('on');
      if (!done && !a.ended) { markPaused(); }
      if (!done && !a.ended && els.hint) { els.hint.textContent = 'المس الشاشة عشان تكمّل'; els.hint.style.display = 'block'; }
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

    // الزرار مش على الشاشة، بس لو حد لمسه برمجيًا يبقى نفس أول تشغيل.
    playBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (done || started) return;
      ensureAnalyser();
      tryPlay();
    });
    // التشغيل التلقائي: محاولة فورًا عند الفتح. لو المتصفح رفض (سياسة التشغيل التلقائي في
    // سفاري/كروم)، بنشغّلها على أول لمسة في أي مكان في الشاشة — من غير زرار ولا ميكروفون.
    function autoStart() {
      var a2 = audio();
      var p = null;
      try { p = a2.play(); } catch (e) { p = null; }
      if (p && p.catch) {
        p.catch(function () {
        });
      } else {
        // متصفح قديم مش بيرجّع Promise: بنشوف النتيجة بنفسنا.
        setTimeout(function () { if (!okNow() && !done) { /* أول لمسة بتشغّلها من غير أي نص */ } }, 400);
      }
    }
    // لمسة في أي مكان: توقف لو شغالة، وتكمّل لو واقفة. بنتجاهل اللمسة اللي شغّلتها للتو
    // (نفس اللمسة بتوصل هنا كـclick بعد ما الصوت بدأ، وماينفعش توقفه فورًا).
    root.addEventListener('click', function () {
      if (done) return;
      var a2 = audio();
      if (!a2.paused) { if (a2.currentTime < 0.7) return; a2.pause(); return; }
      ensureAnalyser();
      tryPlay();
    });
    autoStart();
    window.addEventListener('pagehide', function () { if (started && !done) markPaused(); });
    // ساعة السيرفر بتقف بس لما الصوت يقف فعلًا. كروم بيكمّل تشغيل الصوت في تاب مخفي، ولو
    // وقّفنا الساعة وقتها الصوت بيخلص والسيرفر لسه فاكره ناقص، والبوابة بتقفل على صاحبها للأبد.
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (started && !done && a.paused && !a.ended) markPaused(); return; }
      if (!started || done) return;
      if (a.paused && !a.ended) tryPlay();
      else if (!a.paused && !a.ended) markStarted();
    });

    sizeWave();
    sizeEmbers();
    window.addEventListener('resize', function () { sizeWave(); sizeEmbers(); });
    startLoop();
    paint();
    // لو الصوت بدأ من نفس لمسة التسجيل، البوابة بتترسم والصوت شغال أصلاً، فبنختم من غير ما نستنى حدث playing تاني.
    if (okNow() || a.currentTime > 0) {
      started = true;
      if (els.play) { els.play.classList.add('on'); els.play.classList.add('locked'); }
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

  // الشل بيتبني بعد الأغنية. عشان الزائر ما يستناش التحميل فوق الـ٢١ ثانية، بنسخّن
  // ملفات الشل في الكاش وهو بيسمع: أولوية منخفضة، من غير أي طلب API ولا أي تغيير في البوابة.
  function warmShell() {
    var urls = ['/', '/app.js', '/features.js', '/redesign.css', '/modern.css', '/chat.css', '/sections.css'];
    for (var i = 0; i < urls.length; i++) {
      try {
        fetch(urls[i], { credentials: 'same-origin', priority: 'low' }).then(function (r) {
          try { return r.arrayBuffer(); } catch (e) { /* مش مهم */ }
        }).catch(function () { /* الشبكة بتقطع: البوابة مكمّلة عادي */ });
      } catch (e) { /* متصفح قديم */ }
    }
  }
  window.WaslaGate = { show: show, prime: prime };
  // الصفحة المستقلة (تحديث الصفحة أو لينك مباشر) بتشغّل نفسها من هنا.
  standalone = !!document.documentElement.getAttribute('data-gate');
  if (standalone) {
    var boot = function () { show({}); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    // بعد ما الصوت يبدأ فعلاً (مش قبل كده، عشان ما نزاحمش تحميل الأغنية)
    var warmed = false;
    var warmWhenPlaying = setInterval(function () {
      if (warmed) return;
      var a = audio();
      if (a && !a.paused && a.currentTime > 0.3) { warmed = true; clearInterval(warmWhenPlaying); setTimeout(warmShell, 1500); }
    }, 500);
    setTimeout(function () { if (!warmed) { warmed = true; clearInterval(warmWhenPlaying); warmShell(); } }, 6000);
  }
})();
