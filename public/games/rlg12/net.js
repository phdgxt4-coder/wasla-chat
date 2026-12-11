// الأونلاين في «الضوء الأحمر»: غرفة بكود على نفس سوكيت التطبيق (/ws).
// الملف ده بيعمل حاجة واحدة: يوصّل، يبعت، ويستقبل. كل الحكم على السيرفر، والشاشة بترسم اللي بيوصل بس.
// Online for Red Light, Green Light: one room per code on the app's own socket. This file only
// connects, sends and receives; the server judges everything and the screen draws what arrives.
(function () {
  'use strict';
  if (window.WaslaRlgNet) return;

  const NET = { ws: null, open: false, closing: false, code: '', queue: [], timer: 0, retries: 0, pingAt: 0, offset: 0 };

  function url() { return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'; }
  // الشاشة بتعرّف نفسها على window.WaslaRlg (وفيها onNet/toast) — ده اللي بنكلّمه
  function core() { return window.WaslaRlg; }

  function connect() {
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
        const was = NET.open;
        NET.open = false;
        if (!was) reject(new Error('ws closed'));
        else if (!NET.closing) rejoin();
      };
      ws.onmessage = ev => {
        let m = null;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m.type !== 'string') return;
        if (m.type === 'rlg:sync') { NET.offset = (m.now - (m.at + (Date.now() - m.at) / 2)) || 0; }
        if (m.type.indexOf('rlg:') !== 0) return;
        try { core().onNet(m); } catch (e) { /* شاشة بايظة متوقفش الاتصال */ }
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
    NET.code = '';
    NET.queue = [];
    if (NET.timer) { clearTimeout(NET.timer); NET.timer = 0; }
    if (NET.ws) { try { NET.ws.close(); } catch (e) { /* ignore */ } }
    NET.ws = null; NET.open = false;
  }

  function rejoin() {
    if (!NET.code || NET.closing) return;
    if (NET.retries >= 12) { core().toast('الاتصال قطع'); return; }
    NET.retries += 1;
    core().toast('الاتصال قطع — بنحاول نرجع');
    if (NET.timer) clearTimeout(NET.timer);
    NET.timer = setTimeout(() => {
      connect().then(() => {
        send({ type: 'rlg:join', code: NET.code });
      }).catch(() => rejoin());
    }, 2000);
  }

  function sync() {
    NET.pingAt = Date.now();
    send({ type: 'rlg:sync', at: NET.pingAt });
  }

  window.WaslaRlgNet = {
    connect, send, close, sync,
    get code() { return NET.code; },
    set code(v) { NET.code = v; },
    get offset() { return NET.offset; },
    create() { return send({ type: 'rlg:create' }); },
    join(code) { NET.code = String(code || '').toUpperCase(); return send({ type: 'rlg:join', code: NET.code }); },
    ready(v) { return send({ type: 'rlg:ready', ready: !!v }); },
    start() { return send({ type: 'rlg:start' }); },
    input(run, lane, extra) { return send(Object.assign({ type: 'rlg:in', run: run ? 1 : 0, lane: lane | 0 }, extra || {})); },
    accuse(seat) { return send({ type: 'rlg:accuse', to: seat | 0 }); },
    again() { return send({ type: 'rlg:again' }); },
    leave() { send({ type: 'rlg:leave' }); NET.code = ''; },
  };
})();
