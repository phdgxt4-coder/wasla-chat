// مكالمة صوتية جماعية في الجروب: لحد ٦ أشخاص، كل جهاز متوصّل بالباقيين مباشرة (WebRTC mesh).
// السيرفر بيعدّي رسايل الاتفاق بس؛ الصوت نفسه مابيعدّيش من عنده ومابيتسجلش.
(function () {
  'use strict';
  var C = { groupId: 0, name: '', peers: new Map(), local: null, muted: false, ice: null, startedAt: 0, tick: null, root: null, ring: null, joining: false };
  window.__gcall = C;

  function app() { return window.WaslaApp || {}; }
  function send(o) { var a = app(); if (a.wsSend) a.wsSend(o); }
  function toast(t) { var a = app(); if (a.toast) a.toast(t); }
  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'onclick') n.addEventListener('click', attrs[k]);
      else if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function groupName(id) {
    try { var l = window.WaslaGroups && window.WaslaGroups.list ? window.WaslaGroups.list() : []; for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i].name; } catch (e) { /* ignore */ }
    return 'الجروب';
  }
  function fmt(s) { var m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }

  async function iceConfig() {
    if (C.ice) return C.ice;
    try {
      var r = await fetch('/api/calls/ice', { credentials: 'same-origin', cache: 'no-store' });
      if (r.ok) { var j = await r.json(); if (j && Array.isArray(j.iceServers)) C.ice = { iceServers: j.iceServers }; }
    } catch (e) { /* STUN بس */ }
    return C.ice || { iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }] };
  }

  // ---------- الشاشة ----------
  function paint() {
    if (!C.root) return;
    var list = C.root.querySelector('.gc-people');
    list.replaceChildren();
    list.appendChild(person({ name: 'انت', muted: C.muted, state: 'connected' }));
    C.peers.forEach(function (p) { list.appendChild(person(p)); });
    var n = C.peers.size + 1;
    C.root.querySelector('.gc-count').textContent = n === 1 ? 'مستني حد ينضم...' : n + ' في المكالمة';
    var mb = C.root.querySelector('.gc-mute');
    mb.setAttribute('aria-pressed', C.muted ? 'true' : 'false');
    mb.querySelector('span').textContent = C.muted ? 'الميك مقفول' : 'اقفل الميك';
  }
  function person(p) {
    var st = p.state === 'connected' ? '' : (p.state === 'failed' ? 'الاتصال فشل' : 'بيتوصل...');
    return h('div', { class: 'gc-p' + (p.state === 'connected' ? ' on' : '') }, [
      h('span', { class: 'gc-av', text: (p.name || '?').trim().charAt(0) || '?' }),
      h('b', { text: p.name || p.username || '' }),
      h('small', { text: p.muted ? 'الميك مقفول' : st }),
    ]);
  }
  function openUi() {
    closeUi();
    var root = h('section', { class: 'gc-view', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'مكالمة صوتية جماعية' }, [
      h('header', { class: 'gc-head' }, [
        h('b', { class: 'gc-title', text: C.name }),
        h('small', { class: 'gc-sub' }, [h('span', { class: 'gc-count', text: '...' }), document.createTextNode(' · '), h('span', { class: 'gc-time', text: '0:00' })]),
      ]),
      h('div', { class: 'gc-people', 'aria-live': 'polite' }),
      h('p', { class: 'gc-note', text: 'الصوت بيروح من جهازك للباقيين مباشرة، ومابيتسجلش.' }),
      h('div', { class: 'gc-actions' }, [
        h('button', { class: 'gc-btn gc-mute', type: 'button', 'aria-pressed': 'false', onclick: toggleMute }, [h('span', { text: 'اقفل الميك' })]),
        h('button', { class: 'gc-btn gc-end', type: 'button', onclick: function () { leave(true); } }, [h('span', { text: 'اخرج من المكالمة' })]),
      ]),
    ]);
    document.body.appendChild(root);
    C.root = root;
    C.startedAt = Date.now();
    C.tick = setInterval(function () { var t = root.querySelector('.gc-time'); if (t) t.textContent = fmt(Math.floor((Date.now() - C.startedAt) / 1000)); }, 1000);
    paint();
  }
  function closeUi() {
    clearInterval(C.tick); C.tick = null;
    if (C.root) { C.root.remove(); C.root = null; }
  }

  // ---------- الاتصال ----------
  async function start(groupId, name) {
    if (C.joining) return;
    if (C.groupId === groupId && C.root) return;
    if (C.groupId) leave(true);
    if (!window.RTCPeerConnection || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('المتصفح ده مابيدعمش المكالمات.'); return; }
    C.joining = true;
    try {
      C.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) {
      C.joining = false;
      toast(e && e.name === 'NotAllowedError' ? 'لازم تسمح بالميك عشان تدخل المكالمة.' : 'مش قادر أفتح الميك.');
      return;
    }
    await iceConfig();
    C.groupId = groupId; C.name = name || groupName(groupId); C.muted = false;
    hideRing();
    openUi();
    send({ type: 'gcall_join', groupId: groupId });
    setTimeout(function () { C.joining = false; }, 800);
  }

  function newPeer(username, name, initiator) {
    var old = C.peers.get(username);
    if (old) dropPeer(username);
    var pc = new RTCPeerConnection(C.ice || undefined);
    var p = { username: username, name: name || username, pc: pc, pending: [], state: 'connecting', muted: false, audio: null };
    C.peers.set(username, p);
    if (C.local) C.local.getTracks().forEach(function (t) { pc.addTrack(t, C.local); });
    pc.onicecandidate = function (e) {
      if (e.candidate && e.candidate.candidate) send({ type: 'gcall_signal', groupId: C.groupId, to: username, data: { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex } });
    };
    pc.ontrack = function (e) {
      if (!p.audio) { p.audio = new Audio(); p.audio.autoplay = true; p.audio.setAttribute('playsinline', ''); }
      p.audio.srcObject = e.streams[0] || new MediaStream([e.track]);
      var pr = p.audio.play(); if (pr && pr.catch) pr.catch(function () { /* المستخدم هيلمس الشاشة */ });
    };
    pc.onconnectionstatechange = function () {
      var s = pc.connectionState;
      p.state = s === 'connected' ? 'connected' : (s === 'failed' ? 'failed' : 'connecting');
      if (s === 'failed') { try { pc.restartIce(); } catch (e) { /* ignore */ } }
      paint();
    };
    if (initiator) {
      pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () {
        send({ type: 'gcall_signal', groupId: C.groupId, to: username, data: { sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp } } });
      }).catch(function () { p.state = 'failed'; paint(); });
    }
    paint();
    return p;
  }
  function dropPeer(username) {
    var p = C.peers.get(username);
    if (!p) return;
    try { p.pc.close(); } catch (e) { /* ignore */ }
    if (p.audio) { p.audio.srcObject = null; }
    C.peers.delete(username);
  }
  async function onSignal(d) {
    var p = C.peers.get(d.from);
    if (d.sdp) {
      if (d.sdp.type === 'offer') {
        if (!p) p = newPeer(d.from, d.from, false);
        await p.pc.setRemoteDescription(d.sdp);
        var a = await p.pc.createAnswer();
        await p.pc.setLocalDescription(a);
        send({ type: 'gcall_signal', groupId: C.groupId, to: d.from, data: { sdp: { type: p.pc.localDescription.type, sdp: p.pc.localDescription.sdp } } });
      } else if (p) {
        await p.pc.setRemoteDescription(d.sdp);
      }
      if (p) { var q = p.pending; p.pending = []; for (var i = 0; i < q.length; i++) { try { await p.pc.addIceCandidate(q[i]); } catch (e) { /* ignore */ } } }
      return;
    }
    if (d.candidate && p) {
      var c = { candidate: d.candidate, sdpMid: d.sdpMid, sdpMLineIndex: d.sdpMLineIndex };
      if (!p.pc.remoteDescription) p.pending.push(c);
      else { try { await p.pc.addIceCandidate(c); } catch (e) { /* ignore */ } }
    }
  }
  function toggleMute() {
    C.muted = !C.muted;
    if (C.local) C.local.getAudioTracks().forEach(function (t) { t.enabled = !C.muted; });
    send({ type: 'gcall_mute', groupId: C.groupId, muted: C.muted });
    paint();
  }
  function leave(tellServer) {
    if (tellServer && C.groupId) send({ type: 'gcall_leave', groupId: C.groupId });
    Array.from(C.peers.keys()).forEach(dropPeer);
    if (C.local) { C.local.getTracks().forEach(function (t) { t.stop(); }); C.local = null; }
    C.groupId = 0;
    closeUi();
  }

  // ---------- جرس المكالمة ----------
  function showRing(d) {
    if (C.groupId === d.groupId) return;
    hideRing();
    var name = groupName(d.groupId);
    var box = h('div', { class: 'gc-ring', role: 'alertdialog', 'aria-label': 'مكالمة جماعية' }, [
      h('div', { class: 'gc-ring-t' }, [h('b', { text: name }), h('small', { text: (d.fromName || d.from || '') + ' بدأ مكالمة صوتية' })]),
      h('button', { class: 'gc-btn gc-join', type: 'button', text: 'انضم', onclick: function () { start(d.groupId, name); } }),
      h('button', { class: 'gc-btn gc-skip', type: 'button', text: 'بعدين', onclick: hideRing }),
    ]);
    document.body.appendChild(box);
    C.ring = box;
    setTimeout(function () { if (C.ring === box) hideRing(); }, 45000);
  }
  function hideRing() { if (C.ring) { C.ring.remove(); C.ring = null; } }

  function onEvent(d) {
    if (!d || typeof d.type !== 'string') return;
    switch (d.type) {
      case 'gcall_ring': showRing(d); break;
      case 'gcall_state':
        if (!d.active && C.ring) hideRing();
        if (window.WaslaGroups && window.WaslaGroups.callState) window.WaslaGroups.callState(d.groupId, d.active, d.count);
        break;
      case 'gcall_joined':
        if (d.groupId !== C.groupId) return;
        (d.peers || []).forEach(function (p) { newPeer(p.username, p.name, true); });
        paint();
        break;
      case 'gcall_peer':
        if (d.groupId !== C.groupId) return;
        if (!C.peers.has(d.username)) { var p = newPeer(d.username, d.name, false); p.name = d.name || d.username; }
        else C.peers.get(d.username).name = d.name || d.username;
        paint();
        break;
      case 'gcall_left':
        if (d.groupId !== C.groupId) return;
        dropPeer(d.username); paint();
        break;
      case 'gcall_mute': {
        var mp = C.peers.get(d.username); if (mp) { mp.muted = !!d.muted; paint(); }
        break;
      }
      case 'gcall_signal':
        if (d.groupId !== C.groupId) return;
        onSignal(d).catch(function () { /* الاتصال ده بيتعاد */ });
        break;
      case 'gcall_ended':
        if (d.groupId !== C.groupId) return;
        toast(d.reason === 'other_device' ? 'دخلت المكالمة من جهاز تاني.' : 'خرجت من المكالمة.');
        leave(false);
        break;
      case 'gcall_error':
        if (d.code === 'full') { toast('المكالمة مليانة (' + (d.max || 6) + ' بالظبط).'); leave(false); }
        else if (d.code === 'not_member') { toast('انت مش عضو في الجروب ده.'); leave(false); }
        break;
    }
  }
  window.addEventListener('pagehide', function () { if (C.groupId) leave(true); });

  function rejoin() { if (!C.groupId) return; Array.from(C.peers.keys()).forEach(dropPeer); send({ type: 'gcall_join', groupId: C.groupId }); paint(); }
  window.WaslaGCall = { start: start, rejoin: rejoin, leave: function () { leave(true); }, onEvent: onEvent, active: function () { return C.groupId; } };
})();
