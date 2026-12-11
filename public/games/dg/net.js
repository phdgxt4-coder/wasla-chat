// اللعب أونلاين في «ارسم وخمّن»: غرفة بكود على نفس سوكيت التطبيق.
// الشاشة هنا بتعرض بس اللي السيرفر بيبعته: الكلمة عند الراسم، والشرطات عند الباقي، والنقط من السيرفر.
// Online Draw & Guess: one room per code on the app's own socket. The screen only renders what the
// server sends — the drawer gets the word, everyone else gets the mask, and scores come from the server.
(function () {
  'use strict';
  if (window.WaslaDgNet) return;

  const C = () => window.WaslaDrawCore;
  const NET = { ws: null, open: false, me: '', code: '', phase: 'lobby', host: '', retries: 0, closing: false, queue: [], timer: 0 };

  function Snd() { return window.WaslaDgSound || { correct() {}, wrong() {}, close() {}, tick() {}, end() {} }; }
  function url() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
  function T() { return C().T(); }

  function open() {
    return new Promise((resolve, reject) => {
      if (NET.open && NET.ws && NET.ws.readyState === 1) return resolve(true);
      NET.closing = false;
      let ws;
      try { ws = new WebSocket(url()); } catch (e) { return reject(e); }
      NET.ws = ws;
      const fail = setTimeout(() => { try { ws.close(); } catch (e) { /* ignore */ } reject(new Error('timeout')); }, 9000);
      ws.onopen = () => {
        clearTimeout(fail);
        NET.open = true;
        NET.retries = 0;
        const q = NET.queue; NET.queue = [];
        for (const m of q) { try { ws.send(JSON.stringify(m)); } catch (e) { /* ignore */ } }
        resolve(true);
      };
      ws.onerror = () => { clearTimeout(fail); if (!NET.open) reject(new Error('ws error')); };
      ws.onclose = () => {
        clearTimeout(fail);
        const wasOpen = NET.open;
        NET.open = false;
        if (!wasOpen) reject(new Error('ws closed'));
        else if (!NET.closing) scheduleRejoin();
      };
      ws.onmessage = ev => {
        let m = null;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m && typeof m.type === 'string') route(m);
      };
    });
  }

  function send(obj) {
    if (NET.ws && NET.ws.readyState === 1) { try { NET.ws.send(JSON.stringify(obj)); return true; } catch (e) { /* fall through */ } }
    if (NET.queue.length < 40) NET.queue.push(obj);
    return false;
  }

  function close() {
    NET.closing = true;
    NET.code = ''; NET.phase = 'lobby'; NET.me = ''; NET.queue = [];
    if (NET.timer) { clearTimeout(NET.timer); NET.timer = 0; }
    if (NET.ws) { try { NET.ws.close(); } catch (e) { /* ignore */ } }
    NET.ws = null; NET.open = false;
  }

  function scheduleRejoin() {
    if (!NET.code || NET.closing) return;
    if (NET.retries >= 12) { C().chatLine(T().netLost); return; }
    NET.retries += 1;
    C().veil(T().netLost);
    if (NET.timer) clearTimeout(NET.timer);
    NET.timer = setTimeout(() => {
      open().then(() => {
        C().veil(null);
        send({ type: 'dg:join', code: NET.code });
      }).catch(() => scheduleRejoin());
    }, 2000);
  }

  function errText(code) {
    const t = T();
    const map = {
      no_room: t.noRoom, full: t.roomFull, busy: t.netErr, not_host: t.hostOnly,
      need_players: t.needPlayers, already_started: t.alreadyStarted, not_drawer: t.notDrawer,
      bad_word: t.badWord, not_now: t.notNow, already_right: t.alreadyRight, drawer_cannot_guess: t.drawerCantGuess,
      rate_limited: t.slowDown, no_word: t.noWord,
    };
    return map[code] || t.netErr;
  }

  function updateScores(list) {
    if (!Array.isArray(list)) return;
    const S = C().S;
    for (const row of list) {
      const p = S.players.find(x => x.username === row.username);
      if (p) p.score = row.score;
      S.scores[row.username] = row.score;
    }
    C().renderPlayers();
  }

  function renderLobby() {
    const S = C().S, ui = C().ui(), t = T();
    if (ui.code) ui.code.textContent = S.code || '';
    if (ui.lobbyList) {
      ui.lobbyList.replaceChildren(...(S.players || []).map(p => C().h('div', { class: 'dg-lobby-row' }, [
        C().h('span', { class: 'dg-av', style: 'background:' + C().avatarFor(p.name || p.username), text: String(p.name || p.username).slice(0, 1) }),
        C().h('span', { text: (p.name || p.username) + (p.mine ? ' (' + t.you + ')' : '') }),
        C().h('span', {
          class: 'dg-tag' + (p.username === S.host ? ' host' : p.ready ? '' : ' wait'),
          text: p.username === S.host ? t.host : (p.ready ? t.ready : t.notReady),
        }),
      ])));
    }
    const mine = (S.players || []).find(p => p.mine);
    const isHost = S.host === NET.me;
    if (ui.ready) ui.ready.textContent = mine && mine.ready ? t.notReady : t.ready;
    if (ui.start) {
      ui.start.classList.toggle('hidden', !isHost);
      ui.start.disabled = (S.players || []).length < 2;
    }
    if (ui.lobbyNote) ui.lobbyNote.textContent = isHost ? (S.players.length < 2 ? t.needPlayers : '') : t.waitingStart;
  }

  function showResults(list, rounds, history) {
    const C0 = C(), ui = C0.ui(), t = T(), S = C0.S;
    S.phase = 'over';
    C0.setPhase('over');
    C0.veil(null);
    if (ui.resRows) {
      ui.resRows.replaceChildren(...(list || []).map((r, i) => C0.h('div', { class: 'dg-result-row' + (r.username === NET.me && i === 0 ? ' win' : '') }, [
        C0.h('span', { class: 'dg-place', text: String(i + 1) }),
        C0.h('span', { text: (r.name || r.username) + (r.username === NET.me ? ' (' + t.you + ')' : '') }),
        C0.h('span', { class: 'dg-pts', text: String(r.score) }),
      ])));
    }
    // مين رسم إيه ومين عرفها، جولة جولة
    if (ui.resRows && Array.isArray(history) && history.length) {
      const box = C0.h('div', { class: 'dg-hist' }, [C0.h('h4', { text: t.history })]);
      for (const h of history) {
        box.appendChild(C0.h('div', { class: 'dg-hrow' }, [
          C0.h('span', { text: String(h.round) }),
          C0.h('b', { text: h.word || '' }),
          C0.h('i', { text: t.drewIt + ': ' + (h.drawerName || h.drawer || '') }),
          C0.h('i', { text: t.knewIt + ': ' + ((h.guessers || []).map(g => g.name || g.username).join('، ') || t.nobody) }),
        ]));
      }
      ui.resRows.appendChild(box);
    }
    const first = (list || [])[0];
    if (ui.resTitle) ui.resTitle.textContent = first && first.username === NET.me ? t.won : t.results;
    if (ui.again) ui.again.classList.toggle('hidden', S.host !== NET.me);
    if (ui.resNote) ui.resNote.textContent = rounds ? (t.round + ' ' + rounds + ' ' + t.of + ' ' + rounds) : '';
  }

  function route(m) {
    const C0 = C(), S = C0.S, ui = C0.ui(), t = T();
    switch (m.type) {
      case 'hello':
        if (m.me && m.me.username) NET.me = m.me.username;
        return;
      case 'dg:room': {
        S.mode = 'online';   // من هنا الرسم بيروح على السوكيت بدل الكانفس المحلي
        NET.code = m.code || ''; NET.phase = m.phase || 'lobby'; NET.host = m.host || '';
        S.code = m.code || ''; S.host = m.host || ''; S.round = m.round || 0; S.rounds = m.rounds || 0;
        S.players = (m.players || []).map(p => ({
          username: p.username, name: p.name, score: p.score, ready: !!p.ready,
          connected: !!p.connected, drawer: !!p.drawer, mine: p.username === NET.me,
        }));
        S.scores = {};
        for (const p of S.players) S.scores[p.username] = p.score;
        C0.renderPlayers();
        renderLobby();
        C0.renderRound();
        if (m.phase === 'lobby') { S.isDrawer = false; S.mask = ''; if (ui.mask) ui.mask.textContent = ''; C0.setPhase('lobby'); C0.veil(null); }
        return;
      }
      case 'dg:info':
        if (m.code) {
          S.mode = 'online';
          if (ui.netNote) ui.netNote.textContent = t.waiting;
          S.code = m.code;
          C0.setPhase('lobby');
          renderLobby();
        }
        if (m.joined) C0.chatLine(m.joined + ' ' + t.players);
        if (m.left) C0.chatLine(m.left + ' — ' + t.leave);
        return;
      case 'dg:start':
        S.word = ''; S.mask = '';
        C0.strokes().length = 0;
        if (ui.chat) ui.chat.replaceChildren();
        if (ui.mask) ui.mask.textContent = '';
        C0.redraw();
        return;
      case 'dg:turn': {
        S.phase = m.phase; S.round = m.round; S.rounds = m.rounds; S.drawer = m.drawer || '';
        S.category = m.category || ''; S.duration = m.duration || 60000; S.mask = m.mask || '';
        S.isDrawer = m.drawer === NET.me;
        S.deadline = Date.now() + (m.left || 0);
        C0.renderRound(); C0.renderPlayers();
        if (ui.cat) ui.cat.textContent = S.category;
        if (ui.mask) ui.mask.textContent = S.isDrawer ? (S.word || '') : S.mask;
        if (m.phase === 'choose') {
          C0.setPhase('choose');
          if (!S.isDrawer) C0.veil(t.chooser, t.round + ' ' + m.round + ' ' + t.of + ' ' + m.rounds);
        } else if (m.phase === 'draw') {
          C0.setPhase('draw');
          C0.veil(null);
          C0.setTimer(m.left || 0, true);
          if (!S.isDrawer) C0.chatLine(t.guessNow);
        }
        return;
      }
      case 'dg:choose': {
        S.isDrawer = true;
        S.deadline = Date.now() + (m.left || 0);
        C0.setPhase('choose');
        C0.setTimer(m.left || 0, true);
        C0.veil(null);
        if (ui.words) {
          ui.words.replaceChildren(...(m.words || []).map(w => {
            const b = C0.h('button', { type: 'button', text: w });
            b.onclick = () => { send({ type: 'dg:pick', word: w }); C0.setPhase('draw'); };
            return b;
          }));
        }
        const sub = ui.overlay && ui.overlay.querySelector('#dgChooseSub');
        if (sub) sub.textContent = t.round + ' ' + m.round + ' ' + t.of + ' ' + m.rounds;
        return;
      }
      case 'dg:word':
        S.word = m.word || '';
        S.category = m.category || S.category;
        if (ui.mask) ui.mask.textContent = S.word;
        if (ui.cat) ui.cat.textContent = S.category;
        C0.setPhase('draw');
        C0.veil(null);
        return;
      case 'dg:board':
        C0.setStrokes((m.ops || m.strokes || []).map(op => (op.t === 'f'
          ? { id: op.id, t: 'f', x: op.x, y: op.y, c: op.c }
          : { id: op.id, t: 's', w: op.w, c: op.c, e: op.e ? 1 : 0, pts: (op.pts || []).slice() })));
        C0.redraw();
        return;
      case 'dg:stroke': {
        // الزيادة بترسم على البافر جزءها الجديد بس: مفيش مسح وإعادة رسم للشاشة كلها
        const list = C0.strokes();
        if (m.k === 'new') {
          const op = { id: m.id, t: 's', w: m.w, c: m.c, e: m.e ? 1 : 0, pts: (m.pts || []).slice() };
          list.push(op);
          C0.appendStroke(op, 0);
        } else {
          const s = list.find(x => x.id === m.id);
          if (s && Array.isArray(m.pts) && m.pts.length) {
            const from = s.pts.length;
            for (const p of m.pts) s.pts.push(p);
            C0.appendStroke(s, from);
          }
        }
        return;
      }
      case 'dg:fill': {
        C0.strokes().push({ id: m.id, t: 'f', x: m.x, y: m.y, c: m.c });
        C0.redraw();
        return;
      }
      case 'dg:undo': {
        const list = C0.strokes();
        const i = list.findIndex(x => x.id === m.id);
        if (i >= 0) C0.redoOps().push(list.splice(i, 1)[0]);
        C0.redraw();
        return;
      }
      case 'dg:redo': {
        if (m.op) C0.strokes().push(m.op.t === 'f'
          ? { id: m.op.id, t: 'f', x: m.op.x, y: m.op.y, c: m.op.c }
          : { id: m.op.id, t: 's', w: m.op.w, c: m.op.c, e: m.op.e ? 1 : 0, pts: (m.op.pts || []).slice() });
        C0.redraw();
        return;
      }
      case 'dg:clear':
        C0.setStrokes([]);
        C0.redoOps().length = 0;
        C0.redraw();
        return;
      case 'dg:hint':
        S.mask = m.mask || S.mask;
        if (!S.isDrawer && ui.mask) ui.mask.textContent = S.mask;
        C0.chatLine(t.hint + ': ' + S.mask);
        return;
      case 'dg:tick':
        if (m.left != null) { S.deadline = Date.now() + m.left; C0.setTimer(m.left, true); }
        return;
      case 'dg:correct':
        C0.chatSay(m.username, t.guessed + ' +' + m.points, 'ok');
        updateScores(m.scores);
        if (m.username === NET.me) Snd().correct();
        return;
      case 'dg:close':
        C0.chatLine((m.level >= 3 ? t.closeHot : t.close) + ' — ' + t.tryAgain, 'near');
        Snd().close();
        return;
      case 'dg:chat':
        C0.chatSay(m.username, m.text);
        if (m.username === NET.me) Snd().wrong();
        return;
      case 'dg:roundend': {
        S.phase = 'reveal';
        S.deadline = Date.now() + 6000;
        C0.setPhase('reveal');
        C0.setTimer(6000, true);
        const why = m.why === 'all' ? t.allGuessed : m.why === 'drawer_left' ? t.drawerLeft : t.timeUp;
        C0.veil(t.wordWas + ': ' + m.word, why);
        for (const g of (m.gains || [])) if (g.points) C0.chatLine(g.username + ' +' + g.points + ' ' + t.points);
        updateScores(m.scores);
        return;
      }
      case 'dg:over':
        showResults(m.scores, m.rounds, m.history);
        Snd().end();
        return;
      case 'dg:err': {
        if (m.code === 'no_word') { C0.chatLine(t.noWord, 'sys'); return; }
        const text = errText(m.code);
        if (ui.netNote && S.phase === 'menu') ui.netNote.textContent = text;
        else C0.chatLine(text, 'sys');
        if (m.code === 'no_room' || m.code === 'full') { NET.code = ''; C0.setPhase('menu'); }
        return;
      }
      default:
        return;
    }
  }

  window.WaslaDgNet = {
    open, send, close,
    state: () => ({ open: NET.open, me: NET.me, code: NET.code, host: NET.host, phase: NET.phase }),
  };
})();
