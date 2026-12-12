// فيديو مباشر في وصلة: كاميرا + ميك، غرفة بكود، والاتصال بين الجهازين مباشرة (WebRTC).
// السيرفر بيوصّل الاتنين وبيعدّي رسايل الاتفاق بس؛ الصورة والصوت مش بيمرّوا من عنده.
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  // سيرفرات STUN عامة ومجانية: بتساعد الجهازين يعرفوا عنوان بعض. مفيش TURN (سيرفر وسيط)
  // لأن مفيش نسخة مجانية تعيش؛ لو الشبكتين قافلين على بعض الاتصال بيفشل وبنقولها للمستخدم.
  var ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  // لو السيرفر عنده TURN متظبط (مجاني زي Metered)، بنستخدمه عشان المكالمة تعدّي الشبكات المقفولة.
  try {
    fetch('/api/calls/ice', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && Array.isArray(j.iceServers) && j.iceServers.length) ICE = { iceServers: j.iceServers }; }).catch(function () {});
  } catch (e) { /* STUN بس */ }
  var S = {
    state: 'boot', ws: null, me: null, code: null, role: null, initiator: false,
    peer: null, peerId: null, pc: null, local: null, pending: [], muted: false, camOff: false,
    facing: 'user', startedAt: 0, tick: null, unread: 0, reportReason: '', lastError: '', mode: 'random',
    callId: null, kind: 'video',
  };
  window.__vc = S;
  window.__vcRestart = function () { askIceRestart(); };

  function send(msg) {
    if (S.ws && S.ws.readyState === 1) { try { S.ws.send(JSON.stringify(msg)); } catch (e) { /* مقفول */ } }
  }
  var toastTimer = null;
  function toast(text, ms) {
    var n = $('#note');
    n.textContent = text;
    n.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { n.classList.add('hidden'); }, ms || 4200);
  }
  function hdr(text) { $('#hdrState').textContent = text || ''; }

  // ---------- الحالة والشكل ----------
  function setState(name) {
    S.state = name;
    document.body.dataset.state = name;
    var call = name === 'call';
    $('#stateBox').classList.toggle('hidden', call);
    $('#barCall').style.display = call ? 'flex' : 'none';
    $('#barIdle').classList.toggle('hidden', name !== 'idle');
    var nb = $('#newBtn'); if (nb) nb.classList.toggle('hidden', name !== 'idle');
    $('#barQueue').classList.toggle('hidden', name !== 'queue');
    $('#reactions').classList.toggle('hidden', !call);
    $('#chatBtn').classList.toggle('hidden', !call);
    $('#moreBtn').classList.toggle('hidden', !call);
    var cr = $('#codeRow'); if (cr) cr.classList.toggle('hidden', name !== 'room');
    if (name === 'room') {
      $('#stateTitle').textContent = 'الغرفة جاهزة';
      $('#stateText').textContent = 'ابعت الكود ده لصاحبك. أول ما يدخله المكالمة تبدأ لوحدها.';
      var ct = $('#codeText'); if (ct) ct.textContent = S.code || '-----';
      hdr('مستني صاحبك');
    } else if (name === 'queue') {
      $('#stateTitle').textContent = 'بندور على حد…';
      $('#stateText').textContent = 'أول ما حد يدخل الطابور هتتقابلوا على طول. لو حد مش عاجبك دوس «تخطي» وهات غيره.';
      hdr('بندور على حد');
      stopTimer();
      setTop('بندور على حد…', '');
      setName('');
    } else if (name === 'idle') {
      $('#stateTitle').textContent = 'ابدأ مكالمة فيديو';
      $('#stateText').textContent = 'دوس «شخص جديد» وهنسألك عن إذن الكاميرا والميك، وبعدها هنوصّلك بواحد عشوائي. الصورة والصوت بينك وبينه على طول، ومش بيتسجلوا في أي مكان.';
      hdr('');
      stopTimer();
      setTop('لسه مفيش مكالمة', '');
      setName('');
    } else if (name === 'call') {
      hdr('في مكالمة');
    }
  }
  // مكالمة جاية من الشات: بنستنى الطرف التاني يفتح صفحته وبعدها vc_start بيوصل لوحده
  function waitCall() {
    setState('queue');
    $('#stateTitle').textContent = 'بنوصّل المكالمة…';
    $('#stateText').textContent = 'استنى لحظة، الطرف التاني بيفتح الكاميرا.';
    hdr('بنتوصل');
  }
  function setTop(text, cls) {    $('#connState').textContent = text;
    var t = $('#topline');
    t.classList.toggle('live', cls === 'live');
    t.classList.toggle('bad', cls === 'bad');
  }
  function setName(name) { $('#peerName').textContent = name ? '@' + String(name).replace(/^@/, '') : ''; }
  function startTimer() {
    S.startedAt = Date.now();
    stopTimer();
    S.tick = setInterval(function () {
      var s = Math.floor((Date.now() - S.startedAt) / 1000);
      $('#timer').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }, 500);
  }
  function stopTimer() { clearInterval(S.tick); S.tick = null; $('#timer').textContent = ''; }

  // ---------- الكاميرا والميك ----------
  function camError(e) {
    var n = (e && e.name) || '';
    S.lastError = n;
    if (n === 'NotAllowedError' || n === 'SecurityError') toast('لازم تسمح للموقع بالكاميرا والميك من إعدادات المتصفح، وبعدين حدّث الصفحة');
    else if (n === 'NotFoundError' || n === 'OverconstrainedError') toast('مفيش كاميرا متاحة على الجهاز ده');
    else if (n === 'NotReadableError') toast('الكاميرا مشغولة في تطبيق تاني، اقفله وحدّث');
    else toast('الكاميرا مش شغالة: ' + (n || 'خطأ غير معروف'));
  }
  async function startCamera(facing) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('المتصفح ده مش بيدعم الكاميرا. جرّب كروم أو سفاري');
      return null;
    }
    var stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: { facingMode: facing || S.facing, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch (e) {
      // لو الجهاز رفض الميك لوحده، بنجرب الكاميرا بس عشان الشكل يبان
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing || S.facing } }); }
      catch (e2) { camError(e2); return null; }
      toast('الميك مش شغال، الكاميرا بس');
    }
    var old = S.local;
    S.local = stream;
    var v = $('#self');
    v.srcObject = stream;
    v.play().catch(function () {});
    S.camOff = stream.getVideoTracks().length === 0;
    if (S.pc) {
      var senders = S.pc.getSenders();
      for (var i = 0; i < stream.getTracks().length; i++) {
        var tr = stream.getTracks()[i];
        var found = null;
        for (var j = 0; j < senders.length; j++) if (senders[j].track && senders[j].track.kind === tr.kind) found = senders[j];
        try { if (found) await found.replaceTrack(tr); else S.pc.addTrack(tr, stream); } catch (e) { /* تجاهل */ }
      }
    }
    if (old) for (var k = 0; k < old.getTracks().length; k++) old.getTracks()[k].stop();
    applyTrackState();
    return stream;
  }
  function applyTrackState() {
    if (!S.local) return;
    for (var i = 0; i < S.local.getAudioTracks().length; i++) S.local.getAudioTracks()[i].enabled = !S.muted;
    for (var j = 0; j < S.local.getVideoTracks().length; j++) S.local.getVideoTracks()[j].enabled = !S.camOff;
    $('#selfPane').classList.toggle('off', S.camOff);
    $('#micBtn').classList.toggle('off', S.muted);
    $('#camBtn').classList.toggle('off', S.camOff);
  }

  // ---------- الاتصال ----------
  function closePc() {
    if (S.pc) { try { S.pc.close(); } catch (e) {} }
    S.pc = null; S.pending = []; clearTimeout(S.dropTimer); S.restarts = 0;
    var r = $('#remote'); if (r) r.srcObject = null;
  }
  function newPc() {
    closePc();
    var pc = new RTCPeerConnection(ICE);
    S.pc = pc;
    if (S.local) for (var i = 0; i < S.local.getTracks().length; i++) pc.addTrack(S.local.getTracks()[i], S.local);
    pc.onicecandidate = function (e) {
      if (e.candidate && e.candidate.candidate) {
        send({ type: 'vc_signal', data: { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex } });
      }
    };
    pc.ontrack = function (e) {
      var r = $('#remote');
      if (r.srcObject !== e.streams[0]) { r.srcObject = e.streams[0]; r.play().catch(function () {}); }
    };
    pc.onconnectionstatechange = function () {
      var st = pc.connectionState;
      S.connection = st;
      if (st === 'connected') { clearTimeout(S.dropTimer); S.restarts = 0; setTop('متصل', 'live'); setName(S.peer); }
      else if (st === 'failed') {
        clearTimeout(S.dropTimer);
        if ((S.restarts || 0) < 2) { setTop('بنرجّع الاتصال…', ''); askIceRestart(); return; }
        setTop('الاتصال فشل', 'bad');
        toast('الشبكتين مش عارفين يوصلوا لبعض من غير سيرفر وسيط (TURN). جرّب شبكة تانية، أو استنى لما نضيف الوسيط.', 9000);
      } else if (st === 'disconnected') {
        setTop('بنرجّع الاتصال…', '');
        // لو الشبكة اتغيرت (واي فاي ↔ بيانات) بنستنى ٤ ثواني وبعدين نعيد تفاوض ICE
        clearTimeout(S.dropTimer);
        S.dropTimer = setTimeout(function () { if (S.pc === pc && pc.connectionState !== 'connected') askIceRestart(); }, 4000);
      }
      else if (st === 'connecting') { setTop('بنتوصل…', ''); }
    };
    return pc;
  }
  // إعادة تفاوض ICE: اللي بدأ المكالمة بيعمل offer جديد، والتاني بيطلب منه.
  async function iceRestartOffer() {
    var pc = S.pc;
    if (!pc || pc.signalingState !== 'stable') return;
    try {
      var o = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(o);
      send({ type: 'vc_signal', data: { sdp: { type: o.type, sdp: o.sdp } } });
    } catch (e) { S.lastError = 'restart:' + e.message; }
  }
  function askIceRestart() {
    if (!S.pc) return;
    S.restarts = (S.restarts || 0) + 1;
    if (S.initiator) iceRestartOffer();
    else send({ type: 'vc_signal', data: { restart: true } });
  }
  async function onSignal(d) {
    var pc = S.pc;
    if (!pc || !d) return;
    try {
      if (d.restart) { if (S.initiator) iceRestartOffer(); return; }
      if (d.sdp) {
        if (d.sdp.type === 'offer') {
          await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp.sdp });
          for (var i = 0; i < S.pending.length; i++) { try { await pc.addIceCandidate(S.pending[i]); } catch (e) {} }
          S.pending = [];
          var a = await pc.createAnswer();
          await pc.setLocalDescription(a);
          send({ type: 'vc_signal', data: { sdp: { type: a.type, sdp: a.sdp } } });
        } else if (d.sdp.type === 'answer' && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription({ type: 'answer', sdp: d.sdp.sdp });
          for (var k = 0; k < S.pending.length; k++) { try { await pc.addIceCandidate(S.pending[k]); } catch (e) {} }
          S.pending = [];
        }
        return;
      }
      if (d.candidate) {
        var cand = { candidate: d.candidate, sdpMid: d.sdpMid, sdpMLineIndex: d.sdpMLineIndex };
        if (pc.remoteDescription && pc.remoteDescription.type) await pc.addIceCandidate(cand);
        else S.pending.push(cand);
      }
    } catch (e) { S.lastError = 'signal:' + e.message; }
  }
  // مكالمة صوتية: مفيش كاميرا خالص، وبنعرض الحرف الأول من الاسم مكان الفيديو
  function audioLook(peer) {
    var pane = $('#remotePane');
    if (!pane) return;
    var old = pane.querySelector('.vcAudioAv');
    if (old) old.remove();
    var av = document.createElement('div');
    av.className = 'vcAudioAv';
    av.textContent = String(peer || '?').replace(/^@/, '').slice(0, 1).toUpperCase();
    pane.appendChild(av);
  }
  async function startAudio() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('المتصفح ده مش بيدعم المكالمات'); return null; }
    try {
      var st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      S.local = st; S.camOff = true;
      return st;
    } catch (e) { camError(e); return null; }
  }
  async function beginCall(msg) {
    S.code = msg.code; S.role = msg.role; S.initiator = !!msg.initiator;
    if (msg.kind === 'audio' || msg.kind === 'video') S.kind = msg.kind;
    document.body.classList.toggle('audio-call', S.kind === 'audio');
    if (S.kind === 'audio') audioLook(msg.peer);
    S.peer = msg.peer || 'شخص'; S.peerId = msg.peerId || null;
    S.unread = 0;
    var cn = $('#chatN'); if (cn) cn.classList.add('hidden');
    var cl = $('#chatList'); if (cl) cl.replaceChildren();
    $('#remotePane').classList.remove('hidden');
    setName(S.peer);
    setState('call');
    // مكالمة من الشات: مفيش «تخطي» لأن الطرف اللي قدامك هو اللي اتصلت بيه،
    // وفي المكالمة الصوتية بنخفي أزرار الكاميرا.
    var nb = $('#nextBtn'); if (nb) nb.style.display = S.callId ? 'none' : '';
    var cb = $('#camBtn'), fb = $('#flipBtn');
    if (cb) cb.style.display = S.kind === 'audio' ? 'none' : '';
    if (fb) fb.style.display = S.kind === 'audio' ? 'none' : '';
    if (S.kind === 'audio') { if (!S.local) await startAudio(); }
    else if (!S.local) await startCamera(S.facing);
    var pc = newPc();
    setTop('بنتوصل…', '');
    startTimer();
    if (S.initiator) {
      try {
        var o = await pc.createOffer();
        await pc.setLocalDescription(o);
        send({ type: 'vc_signal', data: { sdp: { type: o.type, sdp: o.sdp } } });
      } catch (e) { S.lastError = 'offer:' + e.message; }
    }
  }
  function endCall(reason) {
    var wasCall = S.state === 'call';
    closePc();
    stopTimer();
    if (reason === 'blocked') { setState('idle'); return; }
    if (reason === 'self') { setState('idle'); return; }
    // في الطابور: لو الطرف التاني خرج أو خطى، بترجع تستنى حد تاني على طول
    if (S.mode === 'random') { send({ type: 'vc_wait' }); setState('queue'); }
    else if (S.role === 'host' && S.code) { setState('room'); }
    else setState('idle');
    if (!wasCall) return;
    if (reason === 'next') toast('اتخطى. بندور على حد تاني');
    else if (reason === 'closed') toast('الطرف التاني قفل الصفحة');
    else if (reason === 'timeout') toast('المكالمة قفلت لوحدها');
    else toast('اللي كنت بتكلمه خرج من المكالمة');
    S.peer = null; S.peerId = null;
    // مكالمة جاية من الشات: بنرجع لصفحة الشات بعد ما تقفل
    if (S.callId) { S.callId = null; setTimeout(function () { location.href = '/'; }, 1400); }
  }

  // ---------- الرسايل من السيرفر ----------
  function handle(m) {
    if (!m || !m.type) return;
    var lg = (window.__vcLog = window.__vcLog || []);
    lg.push(m.type + (m.code ? ':' + m.code : '') + (m.reason ? ':' + m.reason : ''));
    if (lg.length > 50) lg.shift();
    if (m.type === 'hello') { S.me = m.me; return; }
    if (m.type === 'vc_room') { S.code = m.code; S.role = 'host'; S.initiator = false; setState('room'); return; }
    if (m.type === 'call_wait') { waitCall(); return; }
    if (m.type === 'vc_start') { beginCall(m).catch(function (e) { (window.__vcLog = window.__vcLog || []).push('ERR:' + (e && e.message)); }); return; }
    if (m.type === 'vc_signal') { onSignal(m); return; }
    if (m.type === 'vc_peer_left') { endCall(m.reason || 'peer'); return; }
    if (m.type === 'vc_idle') { endCall('self'); setState('idle'); return; }
    if (m.type === 'vc_waiting') { if (S.state !== 'queue') setState('queue'); return; }
    if (m.type === 'vc_chat') {
      addChat(m.text, false);
      if ($('#chatSheet').classList.contains('hidden')) {
        S.unread++; var n = $('#chatN'); n.textContent = String(S.unread); n.classList.remove('hidden');
      }
      return;
    }
    if (m.type === 'vc_react') { floatEmoji(m.emoji); return; }
    if (m.type === 'vc_reported') { toast(m.ok ? 'البلاغ وصل، شكرًا' : 'البلاغ مش اتبعت، جرّب تاني'); return; }
    if (m.type === 'vc_blocked') { closeSheets(); endCall('blocked'); toast('اتحظر. مش هتتقابلوا تاني'); return; }
    if (m.type === 'vc_error') {
      var map = { no_room: 'الكود ده مش موجود', room_full: 'الغرفة فيها اتنين خلاص', own_room: 'ده كود غرفتك انت', blocked: 'مش متاح', busy: 'السيرفر مشغول، جرّب تاني' };
      if (m.code === 'no_call' && S.callId) {
        S.callId = null;
        toast('المكالمة اتقفلت');
        setTimeout(function () { location.href = '/'; }, 1300);
        return;
      }
      toast(map[m.code] || 'حصل خطأ، جرّب تاني');
      if (m.code !== 'blocked') setState('idle');
      return;
    }
    if (m.type === 'error' && m.code === 'rate_limited') { toast('بتبعت بسرعة زيادة، استنى لحظة'); return; }
  }

  // ---------- شات المكالمة والإيموجي ----------
  function addChat(text, mine) {
    var list = $('#chatList');
    var d = document.createElement('div');
    d.className = 'm' + (mine ? ' me' : '');
    d.textContent = text;
    list.appendChild(d);
    list.scrollTop = list.scrollHeight;
  }
  function floatEmoji(emoji) {
    if (!emoji) return;
    var pane = $('#remotePane');
    var s = document.createElement('span');
    s.className = 'float';
    s.textContent = emoji;
    s.style.insetInlineStart = (18 + Math.random() * 60) + '%';
    s.style.bottom = '64px';
    pane.appendChild(s);
    setTimeout(function () { s.remove(); }, 2000);
  }
  function closeSheets() {
    ['#joinSheet', '#chatSheet', '#reportSheet'].forEach(function (s) { var el = $(s); if (el) el.classList.add('hidden'); });
  }

  // ---------- الاتصال بالسيرفر ----------
  var pingTimer = null, retry = 0;
  function connect() {
    var ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    S.ws = ws;
    ws.onopen = function () {
      retry = 0; hdr('');
      clearInterval(pingTimer);
      pingTimer = setInterval(function () { send({ type: 'ping' }); }, 25000);
      // مكالمة من الشات: بناخد مكاننا في المكالمة اللي اتعملت على السيرفر
      if (S.callId) { send({ type: 'call_join', callId: S.callId }); return; }
      // الصفحة دي مطابقة عشوائية بس: أول ما السوكت يفتح بندخل الطابور على طول
      // إعادة الطابور بس لو المستخدم كان فعلاً مستني (مش أوتوماتيك مع فتح الصفحة)
      if (S.state === 'queue') send({ type: 'vc_wait' });
    };
    ws.onmessage = function (e) {
      var m = null;
      try { m = JSON.parse(String(e.data)); } catch (err) { return; }
      handle(m);
    };
    ws.onclose = function () {
      clearInterval(pingTimer);
      if (S.state === 'call') toast('الاتصال بالسيرفر اتقطع');
      if (S.state === 'room' || S.state === 'call') setState('idle');
      retry = Math.min(retry + 1, 6);
      setTimeout(connect, 700 * retry);
    };
  }

  // ---------- أزرار ----------
  function bind() {
    function on(id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); }
    on('#newBtn', startRandom);
    on('#queueCancel', function () { send({ type: 'vc_unwait' }); setState('idle'); });
    on('#nextBtn', function () { send({ type: 'vc_next' }); setState('queue'); });
    on('#endBtn', hangup);
    on('#micBtn', function () { S.muted = !S.muted; applyTrackState(); });
    on('#camBtn', function () { S.camOff = !S.camOff; applyTrackState(); });
    on('#flipBtn', async function () {
      S.facing = S.facing === 'user' ? 'environment' : 'user';
      await startCamera(S.facing);
    });
    on('#chatBtn', function () {
      $('#chatSheet').classList.remove('hidden');
      S.unread = 0; $('#chatN').classList.add('hidden');
      setTimeout(function () { $('#chatInput').focus(); }, 60);
    });
    on('#chatClose', function () { $('#chatSheet').classList.add('hidden'); });
    on('#chatGo', sendChat);
    on('#chatInput', function (e) { if (e.key === 'Enter') sendChat(); });
    var reacts = document.querySelectorAll('#reactions button');
    for (var i = 0; i < reacts.length; i++) {
      reacts[i].addEventListener('click', function () {
        var em = this.getAttribute('data-emoji');
        send({ type: 'vc_react', emoji: em });
        floatEmoji(em);
      });
    }
    var chips = document.querySelectorAll('#reportChips .chip');
    for (var j = 0; j < chips.length; j++) {
      chips[j].addEventListener('click', function () {
        for (var k = 0; k < chips.length; k++) chips[k].classList.remove('on');
        this.classList.add('on');
        S.reportReason = this.getAttribute('data-r');
      });
    }
    on('#reportGo', function () {
      send({ type: 'vc_report', reason: S.reportReason || 'بلاغ من مكالمة فيديو' });
      $('#reportSheet').classList.add('hidden');
    });
    on('#blockGo', function () {
      send({ type: 'vc_block' });
      $('#reportSheet').classList.add('hidden');
    });
    on('#reportCancel', function () { $('#reportSheet').classList.add('hidden'); });
    on('#moreBtn', function () { $('#reportSheet').classList.remove('hidden'); });
    window.addEventListener('beforeunload', function () { send({ type: 'vc_leave' }); });
  }
  // لو المستخدم دوس قبل ما السوكيت يفتح، بننفّذ الطلب أول ما يفتح بدل ما نضيّع دوسة
  function whenReady(fn) {
    if (S.ws && S.ws.readyState === 1) return fn();
    var tries = 0;
    var t = setInterval(function () {
      if (S.ws && S.ws.readyState === 1) { clearInterval(t); fn(); }
      else if (++tries > 25) { clearInterval(t); toast('السيرفر مش بارد، جرّب تاني'); }
    }, 200);
  }
  function startRandom() {
    whenReady(function () {
      S.mode = 'random';
      send({ type: 'vc_wait' });
      setState('queue');
      // إذن الكاميرا والميك بيتطلب أول ما المستخدم يطلب الماتش بنفسه
      if (S.kind !== 'audio' && !S.local) startCamera(S.facing);
    });
  }
  function hangup() {
    if (S.callId) {
      send({ type: 'call_hangup', callId: S.callId });
      S.callId = null;
      endCall('self');
      setState('idle');
      location.href = '/';
      return;
    }
    send({ type: 'vc_leave' });
    endCall('self');
    setState('idle');
  }
  function copyCode() {
    var text = S.code || '';
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('اتنسخ: ' + text); }, function () { toast('الكود: ' + text, 8000); });
    } else toast('الكود: ' + text, 8000);
  }
  function sendChat() {
    var inp = $('#chatInput');
    var t = String(inp.value || '').trim().slice(0, 300);
    if (!t) return;
    send({ type: 'vc_chat', text: t });
    addChat(t, true);
    inp.value = '';
  }

  // ---------- بداية ----------
  async function boot() {
    setState('idle');
    bind();
    try {
      var r = await fetch('/api/me', { credentials: 'same-origin' });
      if (r.status === 401 || r.status === 403) {
        $('#stateTitle').textContent = 'افتح وصلة الأول';
        $('#stateText').textContent = 'الفيديو المباشر جوه حسابك، فسجّل دخولك من التطبيق وبعدين ارجع للصفحة دي.';
        $('#barIdle').classList.add('hidden');
        return;
      }
      var d = await r.json();
      S.me = d && d.user ? d.user : null;
      if (S.me) hdr('@' + S.me.username);
    } catch (e) { /* الشات بيشتغل برضه لو /api/me فشل */ }
    var params = new URLSearchParams(location.search);
    var cq = params.get('call');
    if (params.get('kind') === 'audio') S.kind = 'audio';
    if (S.kind === 'audio') { document.body.classList.add('audio-call'); }
    // الإذن والطابور مبيبدأوش لوحدهم مع فتح الصفحة: الصفحة بتفتح على شاشة «ابدأ»،
    // والكاميرا والإذن والطابور بيبدأوا من زر «شخص جديد» (أو مكالمة جاية من الشات).
    if (cq) { S.callId = String(cq).slice(0, 40); S.mode = 'call'; waitCall(); }
    connect();
    // الطابور بيتبعت مرة واحدة بس من ws.onopen — لو بعتناه هنا كمان السيرفر بيقفل
    // المكالمة اللي لسه فاتحة ويعيد الترتيب، فالترتيب كان بيفضل يلف ويرجع للطابور.
    if (!S.callId) setState('idle');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
