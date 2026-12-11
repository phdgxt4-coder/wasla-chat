// «طيران وصلة» — Crazy Airlines: طيّارة ورق بتطير، دوس تطلع وسيب تنزل، عدّي البوابات واهبط على المدرج.
(function () {
  'use strict';
  if (window.WaslaAirlines) return;

  const TXT = {
    title: 'طيران وصلة', sub: 'طيّارة ورق وبوابات — عدّي واهبط على المدرج',
    start: 'اقلع', again: 'اطير تاني', menu: 'القائمة', back: 'رجوع',
    score: 'النقط', height: 'الارتفاع', gates: 'بوابات', board: 'أحسن الطيارين',
    over: 'انتهت الرحلة', landed: 'هبوط ناعم!', crashed: 'خبطة!', out: 'خرجت من المسار',
    coins: 'عملة', xp: 'نقطة', best: 'أحسن نتيجة', sound: 'الصوت',
    howto: 'دوس على الشاشة تطلع، وسيب إيدك تنزل. عدّي البوابات، وفي الآخر نزّل الطيارة على المدرج بهدوء.',
    ok: 'فهمت', saved: 'النتيجة اتحفظت', offline: 'مش قادر أحفظ النتيجة دلوقتي',
    online: 'العب مع صاحبك', room: 'غرفة', openRoom: 'افتح غرفة', joinRoom: 'ادخل بالكود', codePh: 'كود الغرفة', waiting: 'مستنيين صاحبك يدخل…', ready: 'يلا نطير', winner: 'كسبان', draw: 'تعادل', youWon: 'كسبت!', youLost: 'خسرت', raceDone: 'خلصتوا الاتنين',
    loading: 'بجيب الترتيب…', noplayers: 'مفيش طيار لعب لسه — كن الأول', you: 'رصيدك',
  };

  const W = 390, H = 620;          // مساحة اللعب المنطقية (بتتمط على الشاشة)
  const GATE_W = 46, GATE_GAP = 214, GATES = 6;
  const SPEED = 88;               // بكسل/ثانية أفقي
  const GRAV = 150, LIFT = 300, MAX_V = 155;
  const RUNWAY_W = 190;

  const S = { screen: 'menu', t: 0, x: 0, y: 0, vy: 0, hold: false, gates: [], passed: 0, score: 0, ended: '', raf: 0, last: 0, roundId: '', sound: true, tut: false, board: undefined, landBonus: 0, best: 0, room: null, poll: 0 };
  try { S.sound = localStorage.getItem('wasla.air.sound') !== 'off'; } catch (e) {}
  try { S.tut = localStorage.getItem('wasla.air.tut') === '1'; } catch (e) {}
  try { S.best = Number(localStorage.getItem('wasla.air.best') || 0) || 0; } catch (e) {}

  let el = null, cv = null, ctx = null, ac = null, ro = null;
  const $ = (s) => (el ? el.querySelector(s) : null);
  function h(tag, props, kids) {
    const n = document.createElement(tag);
    if (props) for (const k of Object.keys(props)) {
      if (k === 'class') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else if (k === 'html') n.innerHTML = props[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else n.setAttribute(k, props[k]);
    }
    for (const c of (kids || [])) if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  }
  function beep(freq, ms, type) {
    if (!S.sound) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = 0.055; o.connect(g); g.connect(ac.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (ms || 110) / 1000);
      o.stop(ac.currentTime + (ms || 110) / 1000 + 0.02);
    } catch (e) { /* ignore */ }
  }
  function buzz(ms) { try { if (navigator.vibrate && S.sound) navigator.vibrate(ms || 12); } catch (e) {} }

  const SPK = (on) => on
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';

  const CSS = [
    '#arRoot{position:fixed;inset:0;z-index:78;background:radial-gradient(120% 80% at 50% 0%,#1b2440,#101427 60%,#080a14);color:#eef3ff;display:flex;flex-direction:column;font-family:inherit;direction:rtl}',
    '.ar-top{display:flex;align-items:center;gap:10px;padding:12px 14px;padding-top:calc(12px + env(safe-area-inset-top))}',
    '.ar-x{width:40px;height:40px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#eef3ff;font-size:18px;display:grid;place-items:center}',
    '.ar-title{flex:1;text-align:center;font-weight:900;font-size:17px}',
    '.ar-hud{display:flex;gap:8px;padding:0 14px 8px;flex-wrap:wrap}',
    '.ar-chip{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:6px 12px;font-size:13px;font-weight:800;display:flex;gap:6px;align-items:center}',
    '.ar-body{flex:1;overflow:auto;padding:8px 14px 24px;display:flex;flex-direction:column;gap:12px}',
    '.ar-body>*{flex:0 0 auto}',
    '.ar-card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:10px}',
    '.ar-stage{position:relative;flex:1;min-height:0;margin:0 10px 10px;border-radius:20px;overflow:hidden;background:linear-gradient(180deg,#2a3a66,#141a30)}',
    '.ar-stage canvas{display:block;width:100%;height:100%;touch-action:none}',
    '.ar-btn{border:0;border-radius:16px;padding:14px;font:900 16px inherit;font-family:inherit;min-block-size:52px;background:linear-gradient(160deg,#bfe0ff,#7fb6f0);color:#0a1020}',
    '.ar-btn.ghost{background:rgba(255,255,255,.08);color:#eef3ff;border:1px solid rgba(255,255,255,.16)}',
    '.ar-btn:active{transform:scale(.98)}',
    '.ar-code{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:14px;padding:14px;color:#eef3ff;font:800 18px inherit;font-family:inherit;text-align:center;letter-spacing:4px;text-transform:uppercase}',
    '.ar-lb{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.05)}',
    '.ar-lb.me{background:rgba(191,224,255,.18);border:1px solid rgba(191,224,255,.5)}',
    '.ar-lb b{width:26px;text-align:center;color:#bfe0ff}',
    '.ar-lbn{flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ar-lbc{font-size:13px;opacity:.85}',
    '.ar-shake{animation:arShake .42s ease-in-out}@keyframes arShake{0%,100%{transform:translate(0,0)}25%{transform:translate(-5px,3px)}50%{transform:translate(4px,-3px)}75%{transform:translate(-3px,2px)}}',
    '.ar-flash{position:absolute;left:50%;top:16%;transform:translate(-50%,-50%);font-weight:900;font-size:18px;padding:8px 16px;border-radius:14px;opacity:0;transition:opacity .2s;pointer-events:none}',
    '.ar-flash.on{opacity:1}',
    '.ar-flash.ok{background:rgba(67,224,138,.92);color:#08210f}',
    '.ar-flash.bad{background:rgba(255,120,120,.94);color:#2a0808}',
    '.ar-tut{position:absolute;inset:0;background:rgba(6,8,16,.86);display:grid;place-items:center;padding:22px;z-index:5;text-align:center}',
  ].join('');

  function build() {
    if (el) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    el = h('div', { id: 'arRoot' }, []);
    document.body.appendChild(el);
  }
  function header(title, onBack) {
    return h('div', { class: 'ar-top' }, [
      h('button', { class: 'ar-x', type: 'button', 'aria-label': TXT.back, text: '‹', onclick: onBack || close }),
      h('div', { class: 'ar-title', text: title }),
      h('button', { class: 'ar-x', type: 'button', 'aria-label': TXT.sound, html: SPK(S.sound), onclick: (e) => { S.sound = !S.sound; try { localStorage.setItem('wasla.air.sound', S.sound ? 'on' : 'off'); } catch (err) {} e.currentTarget.innerHTML = SPK(S.sound); if (S.sound) beep(660, 90); } }),
    ]);
  }
  function hud() {
    return h('div', { class: 'ar-hud' }, [
      h('span', { class: 'ar-chip' }, [h('b', { text: TXT.score }), h('span', { id: 'arScore', text: String(S.score) })]),
      h('span', { class: 'ar-chip' }, [h('b', { text: TXT.gates }), h('span', { id: 'arGates', text: S.passed + '/' + GATES })]),
      h('span', { class: 'ar-chip' }, [h('b', { text: TXT.height }), h('span', { id: 'arAlt', text: '—' })]),
    ]);
  }
  function render() {
    if (!el) return;
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    el.replaceChildren();
    if (S.screen === 'menu') return renderMenu();
    if (S.screen === 'over') return renderOver();
    if (S.screen === 'board') return renderBoard();
    if (S.screen === 'online') return renderOnline();
    return renderFly();
  }
  function renderMenu() {
    el.appendChild(header(TXT.title));
    el.appendChild(hud());
    el.appendChild(h('div', { class: 'ar-body' }, [
      h('div', { class: 'ar-card' }, [
        h('h3', { text: TXT.sub, style: 'margin:0;font-size:17px' }),
        h('p', { text: TXT.howto, style: 'margin:0;opacity:.82;font-size:13px;line-height:1.8' }),
        S.best ? h('p', { text: TXT.best + ': ' + S.best, style: 'margin:0;color:#bfe0ff;font-weight:800' }) : null,
      ]),
      h('button', { class: 'ar-btn', type: 'button', text: TXT.start, onclick: startFlight }),
      h('button', { class: 'ar-btn', type: 'button', text: TXT.online, onclick: openOnline }),
      h('button', { class: 'ar-btn ghost', type: 'button', text: TXT.board, onclick: openBoard }),
      h('button', { class: 'ar-btn ghost', type: 'button', text: TXT.menu, onclick: close }),
    ]));
  }
  function renderFly() {
    el.appendChild(header(TXT.title));
    el.appendChild(hud());
    const stage = h('div', { class: 'ar-stage' }, [h('canvas', { id: 'arCv' }), h('div', { class: 'ar-flash', id: 'arFlash' })]);
    el.appendChild(stage);
    cv = $('#arCv'); ctx = cv.getContext('2d');
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const fit = () => {
      const r = stage.getBoundingClientRect();
      cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
      S.scale = Math.min(cv.width / W, cv.height / H);
      S.ox = (cv.width - W * S.scale) / 2; S.oy = (cv.height - H * S.scale) / 2;
      draw();
    };
    if (ro) ro.disconnect();
    ro = new ResizeObserver(fit); ro.observe(stage);
    fit();
    const down = (e) => { e.preventDefault(); S.hold = true; };
    const up = (e) => { if (e) e.preventDefault(); S.hold = false; };
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('pointerleave', up);
    if (!S.tut) {
      stage.appendChild(h('div', { class: 'ar-tut' }, [h('div', { class: 'ar-card' }, [
        h('h3', { text: TXT.sub, style: 'margin:0;font-size:17px' }),
        h('p', { text: TXT.howto, style: 'margin:0;opacity:.85;font-size:13px;line-height:1.8' }),
        h('button', { class: 'ar-btn', type: 'button', text: TXT.ok, onclick: (ev) => {
          ev.stopPropagation(); S.tut = true;
          try { localStorage.setItem('wasla.air.tut', '1'); } catch (err) {}
          const t = stage.querySelector('.ar-tut'); if (t) t.remove();
        } }),
      ])]));
    }
    S.last = 0;
    S.raf = requestAnimationFrame(step);
  }
  function raceLine() {
    if (!S.room || !S.room.code) return S.raceText || '';
    if (S.room.status !== 'done') return 'مستنيين صاحبك يخلص…';
    if (!S.room.winner) return TXT.draw;
    return TXT.winner + ': ' + S.room.winner;
  }
  function renderOver() {
    el.appendChild(header(TXT.title));
    const acc = S.score;
    el.appendChild(h('div', { class: 'ar-body' }, [
      h('div', { class: 'ar-card' }, [
        h('h3', { text: S.ended === 'landed' ? TXT.landed : TXT.over, style: 'margin:0;font-size:20px' }),
        h('p', { text: TXT.score + ': ' + acc + ' · ' + TXT.gates + ' ' + S.passed + '/' + GATES + (S.ended === 'landed' ? ' · ' + TXT.landed : ''), style: 'margin:0;opacity:.86' }),
        h('p', { id: 'arReward', text: S.rewardText || '', style: 'margin:0;color:#bfe0ff;font-weight:800' }),
        h('p', { id: 'arRace', text: raceLine(), style: 'margin:0;color:#eef3ff;font-weight:800' }),
      ]),
      h('button', { class: 'ar-btn', type: 'button', text: TXT.again, onclick: startFlight }),
      h('button', { class: 'ar-btn ghost', type: 'button', text: TXT.board, onclick: openBoard }),
      h('button', { class: 'ar-btn ghost', type: 'button', text: TXT.menu, onclick: () => { S.screen = 'menu'; render(); } }),
    ]));
    saveRound();
  }
  function openOnline() { S.screen = 'online'; render(); if (S.room && S.room.code) startPoll(); }
  function stopPoll() { if (S.poll) { clearInterval(S.poll); S.poll = 0; } }
  function startPoll() {
    stopPoll();
    S.poll = setInterval(async () => {
      if (!S.room || !S.room.code) return;
      try {
        const r = await fetch('/api/games/airlines/room/' + S.room.code, { headers: { Accept: 'application/json' } });
        if (!r.ok) return;
        const v = await r.json();
        const wasDone = S.room.status === 'done';
        S.room = v;
        if (S.screen === 'online' && !wasDone) render();
        if (S.screen === 'over' && v.status === 'done' && !wasDone) render();
      } catch (e) { /* ignore */ }
    }, 2200);
  }
  async function createRoom() {
    try {
      const r = await fetch('/api/games/airlines/room', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const v = await r.json();
      if (v && v.ok) { S.room = v; startPoll(); render(); }
    } catch (e) { /* ignore */ }
  }
  async function joinRoom() {
    const inp = $('#arCode');
    const code = (inp && inp.value || '').trim().toUpperCase();
    if (code.length < 4) return;
    try {
      const r = await fetch('/api/games/airlines/room/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const v = await r.json();
      if (v && v.ok) { S.room = v; startPoll(); render(); }
      else flash(v && v.error === 'full' ? 'الغرفة كاملة' : 'الكود غلط', 'bad');
    } catch (e) { /* ignore */ }
  }
  function renderOnline() {
    el.appendChild(header(TXT.online, () => { stopPoll(); S.room = null; S.screen = 'menu'; render(); }));
    const body = h('div', { class: 'ar-body' });
    const v = S.room;
    if (!v) {
      body.appendChild(h('div', { class: 'ar-card' }, [
        h('h3', { text: TXT.online, style: 'margin:0;font-size:17px' }),
        h('p', { text: 'افتح غرفة وابعت الكود لصاحبك، أو ادخل بكود جالك. الاتنين بتطيروا نفس البوابات بالظبط، واللي يجيب نقط أكتر يكسب.', style: 'margin:0;opacity:.82;font-size:13px;line-height:1.8' }),
      ]));
      body.appendChild(h('button', { class: 'ar-btn', type: 'button', text: TXT.openRoom, onclick: createRoom }));
      body.appendChild(h('div', { class: 'ar-card' }, [
        h('input', { id: 'arCode', class: 'ar-code', type: 'text', inputmode: 'text', maxlength: '6', placeholder: TXT.codePh, autocomplete: 'off' }),
        h('button', { class: 'ar-btn', type: 'button', text: TXT.joinRoom, onclick: joinRoom }),
      ]));
      body.appendChild(h('button', { class: 'ar-btn ghost', type: 'button', text: TXT.menu, onclick: () => { S.screen = 'menu'; render(); } }));
    } else {
      body.appendChild(h('div', { class: 'ar-card' }, [
        h('h3', { text: TXT.room + ' ' + v.code, style: 'margin:0;font-size:24px;letter-spacing:2px;color:#bfe0ff' }),
        h('p', { text: v.status === 'waiting' ? TXT.waiting : (v.status === 'done' ? TXT.raceDone : TXT.ready), style: 'margin:0;opacity:.82;font-size:13px' }),
      ]));
      body.appendChild(h('div', { class: 'ar-card' }, v.players.map((p, i) => h('div', { class: 'ar-lb' }, [
        h('b', { text: String(i + 1) }),
        h('span', { class: 'ar-lbn', text: p.name || p.username }),
        h('span', { class: 'ar-lbc', text: p.done ? (p.score + ' ' + TXT.score) : '…' }),
      ]))));
      if (v.players.length >= 2) body.appendChild(h('button', { class: 'ar-btn', type: 'button', text: TXT.start, onclick: () => startFlight(true) }));
      body.appendChild(h('button', { class: 'ar-btn ghost', type: 'button', text: TXT.menu, onclick: () => { stopPoll(); S.room = null; S.screen = 'menu'; render(); } }));
    }
    el.appendChild(body);
  }
  function openBoard() {
    S.screen = 'board'; S.board = undefined; render();
    fetch('/api/games/airlines/leaderboard', { headers: { Accept: 'application/json' } })
      .then((r) => r.json())
      .then((j) => { S.board = j && j.ok ? j : { top: [], me: null }; if (S.screen === 'board') render(); })
      .catch(() => { S.board = { top: [], me: null }; if (S.screen === 'board') render(); });
  }
  function renderBoard() {
    el.appendChild(header(TXT.board, () => { S.screen = 'menu'; render(); }));
    const body = h('div', { class: 'ar-body' });
    const b = S.board;
    if (b === undefined) body.appendChild(h('div', { class: 'ar-card' }, [h('p', { text: TXT.loading, style: 'margin:0;opacity:.8' })]));
    else if (!b.top.length) body.appendChild(h('div', { class: 'ar-card' }, [h('p', { text: TXT.noplayers, style: 'margin:0;opacity:.8' })]));
    else body.appendChild(h('div', { class: 'ar-card' }, b.top.map((r) => h('div', { class: 'ar-lb' + (b.me && r.username && b.me.username === r.username ? ' me' : '') }, [
      h('b', { text: String(r.rank) }), h('span', { class: 'ar-lbn', text: r.name || r.username }), h('span', { class: 'ar-lbc', text: r.gameCoins + ' ' + TXT.coins }),
    ]))));
    if (b && b.me) body.appendChild(h('div', { class: 'ar-card' }, [h('p', { text: TXT.you + ': ' + b.me.coins + ' ' + TXT.coins + ' · ' + b.me.xp + ' ' + TXT.xp, style: 'margin:0;font-weight:800;color:#bfe0ff' })]));
    body.appendChild(h('button', { class: 'ar-btn', type: 'button', text: TXT.start, onclick: startFlight }));
    body.appendChild(h('button', { class: 'ar-btn ghost', type: 'button', text: TXT.menu, onclick: () => { S.screen = 'menu'; render(); } }));
    el.appendChild(body);
  }

  function makeGates() {
    const out = []; let x = W * 0.72;
    let prev = H / 2;
    for (let i = 0; i < GATES; i++) {
      const gap = GATE_GAP - i * 10;
      // البوابة الجديدة قريبة من اللي قبلها، عشان الرحلة تبقى عادلة على أي موبايل
      const lo = Math.max(150, prev - 90), hi = Math.min(H - 150, prev + 90);
      const cy = lo + Math.random() * Math.max(1, hi - lo);
      out.push({ x, cy, gap, hit: false });
      prev = cy;
      x += W * 0.78;
    }
    out.push({ x, cy: H - 120, gap: 999, hit: false, runway: true });
    return out;
  }
  function startFlight() {
    S.gates = (S.room && Array.isArray(S.room.gates) && S.room.gates.length) ? S.room.gates.map((g) => ({ x: g.x, cy: g.cy, gap: g.gap, hit: false, runway: !!g.runway })) : makeGates();
    S.clouds = makeClouds();
    S.screen = 'fly'; S.t = 0; S.x = 60; S.y = (S.gates[0] && S.gates[0].cy) || H / 2; S.vy = 0; S.hold = false; S.passed = 0; S.score = 0; S.ended = ''; S.landBonus = 0; S.saved = false; S.rewardText = ''; S.raceText = '';
    S.roundId = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    render();
    beep(700, 110); beep(980, 110);
  }
  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
    ctx.fill();
  }
  function makeClouds() {
    const out = [];
    for (let i = 0; i < 14; i++) {
      out.push({ x: Math.random() * (W * 6), y: 40 + Math.random() * (H - 180), s: 0.5 + Math.random() * 0.9, a: 0.05 + Math.random() * 0.09 });
    }
    return out;
  }
  function draw() {
    if (!ctx || !S.scale) return;
    const sc = S.scale, ox = S.ox, oy = S.oy;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(sc, 0, 0, sc, ox, oy);
    // سما بدرجات هادية
    const sky = ctx.createLinearGradient(0, -240, 0, H + 240);
    sky.addColorStop(0, '#1d2a4d'); sky.addColorStop(0.55, '#16203a'); sky.addColorStop(1, '#0d1326');
    ctx.fillStyle = sky; ctx.fillRect(-240, -240, W + 480, H + 480);
    // سحاب بطيء على طبقتين (parallax)
    for (const c of (S.clouds || [])) {
      const cx = ((c.x - S.x * 0.28) % (W + 260) + W + 260) % (W + 260) - 130;
      ctx.globalAlpha = c.a;
      ctx.fillStyle = '#cfe2ff';
      ctx.beginPath();
      ctx.ellipse(cx, c.y, 46 * c.s, 16 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 30 * c.s, c.y + 4 * c.s, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // أرضية
    const gr = ctx.createLinearGradient(0, H - 46, 0, H);
    gr.addColorStop(0, 'rgba(120,160,220,.16)'); gr.addColorStop(1, 'rgba(120,160,220,.05)');
    ctx.fillStyle = gr; ctx.fillRect(-200, H - 46, W + 400, 300);
    ctx.fillStyle = 'rgba(191,224,255,.28)'; ctx.fillRect(-200, H - 46, W + 400, 2);
    // بوابات
    for (const g of S.gates) {
      const gx = g.x - S.x;
      if (gx < -140 || gx > W + 140) continue;
      if (g.runway) {
        // مدرج: العلامات بتكبر وانت قريب
        const near = Math.max(0, Math.min(1, 1 - gx / 420));
        ctx.fillStyle = 'rgba(127,224,162,' + (0.18 + near * 0.5) + ')';
        ctx.fillRect(gx, H - 48, RUNWAY_W, 10);
        ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + near * 0.5) + ')';
        for (let i = 0; i < 6; i++) {
          const w = 10 + near * 14;
          ctx.fillRect(gx + 14 + i * ((RUNWAY_W - 28) / 6), H - 44, w, 3);
        }
        // أنوار المدرج
        for (let i = 0; i < 5; i++) {
          const lx = gx + 8 + i * ((RUNWAY_W - 16) / 4);
          const on = Math.sin(S.t * 6 + i) > 0;
          ctx.fillStyle = on ? 'rgba(255,233,168,.95)' : 'rgba(255,233,168,.35)';
          ctx.beginPath(); ctx.arc(lx, H - 52, 2.4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = '900 12px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('مدرج', gx + RUNWAY_W / 2, H - 60);
        continue;
      }
      const top = g.cy - g.gap / 2, bot = g.cy + g.gap / 2;
      // إطار البوابة
      ctx.fillStyle = g.hit ? 'rgba(127,224,162,.30)' : 'rgba(150,190,250,.26)';
      roundRect(gx, -240, GATE_W, Math.max(0, top + 240 - 10), 10);
      roundRect(gx, bot + 10, GATE_W, Math.max(0, H + 240 - bot - 10), 10);
      // حواف مضيئة
      const glow = g.hit ? 'rgba(127,224,162,.95)' : 'rgba(191,224,255,.9)';
      ctx.fillStyle = glow;
      roundRect(gx, Math.max(0, top - 12), GATE_W, 10, 5);
      roundRect(gx, bot + 2, GATE_W, 10, 5);
      if (g.hit) {
        ctx.globalAlpha = 0.25; ctx.fillStyle = '#7fe0a2';
        roundRect(gx - 6, Math.max(0, top - 18), GATE_W + 12, 22, 11);
        roundRect(gx - 6, bot - 4, GATE_W + 12, 22, 11);
        ctx.globalAlpha = 1;
      }
    }
    // أثر المحرك
    const px = 60, py = S.y;
    for (let i = 1; i <= 5; i++) {
      ctx.globalAlpha = 0.22 - i * 0.035;
      ctx.fillStyle = '#cfe2ff';
      ctx.beginPath(); ctx.arc(px - 16 - i * 7, py + i * 1.2, 3.4 - i * 0.4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // الطيارة
    const tilt = Math.max(-0.42, Math.min(0.42, S.vy / 320));
    ctx.save(); ctx.translate(px, py); ctx.rotate(tilt);
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(0, 12, 22, 5, 0, 0, Math.PI * 2); ctx.fill();
    // بدن
    const body = ctx.createLinearGradient(-20, -8, 20, 8);
    body.addColorStop(0, '#dfe9ff'); body.addColorStop(1, '#9fb6dd');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.quadraticCurveTo(10, -8, -16, -6);
    ctx.quadraticCurveTo(-24, -3, -16, 6);
    ctx.quadraticCurveTo(10, 8, 24, 0);
    ctx.closePath(); ctx.fill();
    // جناح
    ctx.fillStyle = '#8fa8d2';
    ctx.beginPath(); ctx.moveTo(2, 2); ctx.lineTo(-10, 16); ctx.lineTo(6, 6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -1); ctx.lineTo(-12, -12); ctx.lineTo(4, -4); ctx.closePath(); ctx.fill();
    // ذيل
    ctx.fillStyle = '#c2d3f0';
    ctx.beginPath(); ctx.moveTo(-16, -5); ctx.lineTo(-24, -12); ctx.lineTo(-14, -2); ctx.closePath(); ctx.fill();
    // كابينة
    ctx.fillStyle = 'rgba(20,32,60,.85)';
    ctx.beginPath(); ctx.ellipse(12, -1.5, 4.4, 2.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function flash(text, kind) {
    const f = $('#arFlash'); if (!f) return;
    f.textContent = text; f.className = 'ar-flash on ' + kind;
    setTimeout(() => { if (f) f.className = 'ar-flash'; }, 520);
  }
  function step(ts) {
    if (S.screen !== 'fly') return;
    if (!S.last) S.last = ts;
    const dt = Math.min(0.05, (ts - S.last) / 1000); S.last = ts;
    S.t += dt;
    S.vy += (S.hold ? -LIFT : GRAV) * dt;
    S.vy = Math.max(-MAX_V, Math.min(MAX_V, S.vy));
    S.y += S.vy * dt;
    S.x += SPEED * dt;
    // اصطدام بالأرض أو السقف
    if (S.y < 14) { S.y = 14; S.vy = 0; }
    if (S.y > H - 52) { S.y = H - 52; S.why = 'ground'; endFlight('crashed'); return; }
    // البوابات
    for (const g of S.gates) {
      if (g.hit) continue;
      const gx = g.x - S.x;
      if (gx < 60 && gx > -GATE_W) {
        if (g.runway) continue;
        const top = g.cy - g.gap / 2, bot = g.cy + g.gap / 2;
        if (S.y < top + 18 || S.y > bot - 18) { S.why = 'gate' + S.gates.indexOf(g); endFlight('crashed'); return; }
        g.hit = true; S.passed += 1; S.score += 100;
        beep(880, 90); beep(1180, 80); buzz(10); flash('+' + 100, 'ok');
      }
    }
    // المدرج
    const rw = S.gates[S.gates.length - 1];
    const rwx = rw.x - S.x;
    if (rwx <= 60 && !S.ended) {
      const smooth = Math.abs(S.vy) < 120;
      if (smooth) { S.landBonus = 100 + Math.max(0, Math.round((120 - Math.abs(S.vy)) / 3)); S.score += S.landBonus; endFlight('landed'); return; }
      S.why = 'runway'; endFlight('crashed'); return;
    }
    const alt = $('#arAlt'); if (alt) alt.textContent = Math.round((H - S.y) / 10) + 'م';
    const sc = $('#arScore'); if (sc) sc.textContent = String(S.score);
    const gg = $('#arGates'); if (gg) gg.textContent = S.passed + '/' + GATES;
    draw();
    S.raf = requestAnimationFrame(step);
  }
  function endFlight(how) {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    S.ended = how;
    S.screen = 'over';
    try { if (S.score > S.best) { S.best = S.score; localStorage.setItem('wasla.air.best', String(S.score)); } } catch (e) {}
    if (how === 'landed') { beep(660, 140); beep(880, 160); beep(1180, 200); buzz(24); } else { beep(240, 220, 'square'); buzz(40); const st = $('.ar-stage'); if (st) { st.classList.add('ar-shake'); setTimeout(() => st.classList.remove('ar-shake'), 420); } flash(S.why === 'runway' ? 'هبوط وحش!' : 'خبطة!', 'bad'); }
    render();
  }
  async function saveRound() {
    if (S.saved) return;
    S.saved = true;
    const reward = document.getElementById('arReward');
    if (S.room && S.room.code) {
      try {
        const r = await fetch('/api/games/airlines/room/' + S.room.code + '/finish', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ score: S.score, gates: S.passed, landed: S.ended === 'landed', ms: Math.round(S.t * 1000) }),
        });
        const j = await r.json();
        if (j && j.ok) {
          S.room = j; startPoll();
          const gain = j.reward || null;
          if (gain) { S.rewardText = '+' + gain.coins + ' ' + TXT.coins + ' · +' + gain.xp + ' ' + TXT.xp + ' · ' + TXT.saved; if (reward) reward.textContent = S.rewardText; }
          if (j.status !== 'done') S.raceText = 'مستنيين صاحبك يخلص…';
          else if (!j.winner) S.raceText = TXT.draw;
          else S.raceText = TXT.winner + ': ' + j.winner;
          const race = document.getElementById('arRace');
          if (race) race.textContent = S.raceText;
        } else if (reward) reward.textContent = TXT.offline;
      } catch (e) { if (reward) reward.textContent = TXT.offline; }
      return;
    }
    try {
      const r = await fetch('/api/games/airlines/round', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundId: S.roundId, score: S.score, gates: S.passed, landed: S.ended === 'landed', ms: Math.round(S.t * 1000) }),
      });
      const j = await r.json();
      const gain = j && j.reward ? j.reward : null;
      if (reward && j && j.ok && gain) reward.textContent = '+' + gain.coins + ' ' + TXT.coins + ' · +' + gain.xp + ' ' + TXT.xp + ' · ' + TXT.saved;
      else if (reward) reward.textContent = TXT.offline;
    } catch (e) { if (reward) reward.textContent = TXT.offline; }
  }
  function close() {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0; S.screen = 'menu';
    if (ro) { ro.disconnect(); ro = null; }
    if (el) { el.remove(); el = null; }
    cv = null; ctx = null;
  }

  window.WaslaAirlines = { open: () => { build(); S.screen = 'menu'; render(); }, close, _S: S };
})();
