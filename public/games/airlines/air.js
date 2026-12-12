// «طيران وصلة» — محاكي طيران v2: جويستيك، حلقات، مهام (شحن/مسافرين/نجدة)، سماء واقعية بمدينة وجزر، وهبوط على المدرج.
(function () {
  'use strict';
  if (window.WaslaAirlines) return;

  const TXT = {
    title: 'طيران وصلة', sub: 'محاكي طيران — طير بين الجزر والمدينة واهبط ناعم',
    start: 'اقلع', again: 'اطير تاني', menu: 'القائمة', back: 'رجوع',
    score: 'النقط', height: 'الارتفاع', gates: 'حلقات', board: 'أحسن الطيارين',
    over: 'انتهت الرحلة', landed: 'هبوط ناعم!', perfect: 'هبوط مثالي!', crashed: 'خبطة!',
    coins: 'عملة', xp: 'نقطة', best: 'أحسن نتيجة', sound: 'الصوت', plane: 'اختار الطيارة',
    howto: 'استخدم الجويستيك (أو أسهم الكيبورد) تطلع وتنزل. عدّي الحلقات، لمس حاجات المهمة في السكة، وفي الآخر نزّل الطيارة على المدرج بهدوء.',
    ok: 'فهمت', saved: 'النتيجة اتحفظت', offline: 'مش قادر أحفظ النتيجة دلوقتي',
    online: 'العب مع صاحبك', room: 'غرفة', openRoom: 'افتح غرفة', joinRoom: 'ادخل بالكود', codePh: 'كود الغرفة', waiting: 'مستنيين صاحبك يدخل…', ready: 'يلا نطير', winner: 'كسبان', draw: 'تعادل', youWon: 'كسبت!', youLost: 'خسرت', raceDone: 'خلصتوا الاتنين',
    loading: 'بجيب الترتيب…', noplayers: 'مفيش طيار لعب لسه — كن الأول', you: 'رصيدك',
    missionDone: 'المهمة اكتملت!',
  };

  const W = 390, H = 620;
  const GATE_W = 46, GATE_GAP = 214, GATES = 6;
  const RUNWAY_W = 210;
  const GROUND = H - 46;
  const PX = 64; // مكان الطيارة الأفقي على الشاشة

  const PLANES = [
    { id: 'zip', name: 'زقزوق', desc: 'خفيفة وسريعة التحكم', speed: 100, maxV: 165, ctl: 7 },
    { id: 'jet', name: 'جامبو', desc: 'تغطي أسرع بس تقيلة', speed: 120, maxV: 190, ctl: 5.5 },
    { id: 'cargo', name: 'الشحن', desc: 'هادية ومناسبة للمبتدئين', speed: 92, maxV: 150, ctl: 8.5 },
  ];
  const SKINS = {
    zip: { a: '#ffe8e2', b: '#e2694f', wing: '#b64f3c' },
    jet: { a: '#e8f1ff', b: '#9fb6dd', wing: '#7c93c2' },
    cargo: { a: '#f4f0dc', b: '#c9bd8f', wing: '#a89868' },
  };
  const MISSIONS = [
    { name: 'شحن', hint: 'لمس الصناديق الحمرا', color: '#e2694f' },
    { name: 'مسافرين', hint: 'لمس حقايق المسافرين', color: '#6f9be8' },
    { name: 'نجدة', hint: 'لمس العوامات ونجدة الغرقى', color: '#f2a54a' },
  ];

  const S = { screen: 'menu', t: 0, x: 0, y: 0, vy: 0, hold: false, stick: false, joy: 0, kUp: false, kDown: false, gates: [], items: [], fx: [], passed: 0, score: 0, ended: '', raf: 0, last: 0, roundId: '', sound: true, tut: false, board: undefined, landBonus: 0, best: 0, room: null, poll: 0, planeId: 'zip', progress: 0, cloudsA: [], cloudsB: [], collected: 0, mission: 0, missionDone: false, seed: 0, maxV: 165, speed: 100, ctl: 7, partsScore: null };
  try { S.sound = localStorage.getItem('wasla.air.sound') !== 'off'; } catch (e) {}
  try { S.tut = localStorage.getItem('wasla.air.tut') === '1'; } catch (e) {}
  try { S.best = Number(localStorage.getItem('wasla.air.best') || 0) || 0; } catch (e) {}
  try { S.planeId = localStorage.getItem('wasla.air.plane') || 'zip'; } catch (e) {}
  function plane() { return PLANES.find((p) => p.id === S.planeId) || PLANES[0]; }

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
  // صوت الماتور: نغمة واطية بتعلع مع السرعة
  function engineStart() {
    if (!S.sound) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 62;
      f.type = 'lowpass'; f.frequency.value = 320;
      g.gain.value = 0.012;
      o.connect(f); f.connect(g); g.connect(ac.destination);
      o.start();
      S.eng = o; S.engGain = g;
    } catch (e) { S.eng = null; }
  }
  function engineUpdate(iy) {
    if (!S.eng) return;
    try { S.eng.frequency.value = 62 + Math.abs(S.vy) * 0.22 + (iy !== 0 ? 26 : 0); } catch (e) {}
  }
  function engineStop() {
    try { if (S.eng) S.eng.stop(); } catch (e) {}
    try { if (S.engGain) S.engGain.disconnect(); } catch (e) {}
    S.eng = null; S.engGain = null;
  }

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
    '.ar-planes{display:flex;gap:8px}',
    '.ar-plane{flex:1;border-radius:14px;padding:10px 8px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);text-align:center;font-weight:800;font-family:inherit;color:#eef3ff;display:flex;flex-direction:column;gap:3px}',
    '.ar-plane.sel{background:rgba(191,224,255,.18);border-color:rgba(191,224,255,.6)}',
    '.ar-shake{animation:arShake .42s ease-in-out}@keyframes arShake{0%,100%{transform:translate(0,0)}25%{transform:translate(-5px,3px)}50%{transform:translate(4px,-3px)}75%{transform:translate(-3px,2px)}}',
    '.ar-flash{position:absolute;left:50%;top:16%;transform:translate(-50%,-50%);font-weight:900;font-size:18px;padding:8px 16px;border-radius:14px;opacity:0;transition:opacity .2s;pointer-events:none;z-index:6}',
    '.ar-flash.on{opacity:1}',
    '.ar-flash.ok{background:rgba(67,224,138,.92);color:#08210f}',
    '.ar-flash.bad{background:rgba(255,120,120,.94);color:#2a0808}',
    '.ar-stick{position:absolute;left:16px;bottom:16px;width:112px;height:112px;border-radius:50%;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.18);z-index:4;touch-action:none}',
    '.ar-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;border-radius:50%;transform:translate(-50%,-50%);background:linear-gradient(160deg,#bfe0ff,#7fb6f0);box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none}',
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
      h('span', { class: 'ar-chip' }, [h('b', { text: TXT.score }), h('span', { id: 'arScore', text: '0' })]),
      h('span', { class: 'ar-chip' }, [h('b', { text: TXT.gates }), h('span', { id: 'arGates', text: '0/' + GATES })]),
      h('span', { class: 'ar-chip' }, [h('b', { text: 'مهمة' }), h('span', { id: 'arMiss', text: '—' })]),
      h('span', { class: 'ar-chip' }, [h('b', { text: TXT.height }), h('span', { id: 'arAlt', text: '—' })]),
    ]);
  }
  function render() {
    if (!el) return;
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    detachKeys();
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
      h('div', { class: 'ar-card' }, [
        h('h3', { text: TXT.plane, style: 'margin:0;font-size:15px' }),
        h('div', { class: 'ar-planes' }, PLANES.map((p) => h('button', {
          class: 'ar-plane' + (S.planeId === p.id ? ' sel' : ''), type: 'button',
          onclick: () => { S.planeId = p.id; try { localStorage.setItem('wasla.air.plane', p.id); } catch (err) {} render(); },
        }, [
          h('div', { text: p.name, style: 'font-size:14px' }),
          h('div', { text: p.desc, style: 'font-size:11px;opacity:.75;font-weight:600' }),
        ]))),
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
    // الجويستيك
    const knob = h('div', { class: 'ar-knob', id: 'arKnob' });
    const stick = h('div', { class: 'ar-stick', id: 'arStick' }, [knob]);
    stage.appendChild(stick);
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
    // الجويستيك: سحب لفوق/لتحت
    let stickPid = null;
    const moveStick = (e) => {
      const rect = stick.getBoundingClientRect();
      const R = rect.height * 0.32;
      let dy = e.clientY - (rect.top + rect.height / 2);
      dy = Math.max(-R, Math.min(R, dy));
      S.joy = -dy / R; // فوق = +1
      knob.style.transform = 'translate(-50%, calc(-50% + ' + Math.round(dy) + 'px))';
    };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { stick.setPointerCapture(e.pointerId); } catch (err) {}
      stickPid = e.pointerId; S.stick = true; moveStick(e);
    });
    stick.addEventListener('pointermove', (e) => { if (stickPid === e.pointerId) moveStick(e); });
    const endStick = (e) => {
      if (stickPid !== e.pointerId) return;
      stickPid = null; S.stick = false; S.joy = 0;
      knob.style.transform = 'translate(-50%,-50%)';
    };
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);
    // دوس في أي حتة تانية = شد لفوق
    const down = (e) => { e.preventDefault(); S.hold = true; };
    const up = (e) => { if (e) e.preventDefault(); S.hold = false; };
    stage.addEventListener('pointerdown', down);
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('pointerleave', up);
    // كيبورد
    S.kd = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { S.kUp = true; e.preventDefault(); }
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { S.kDown = true; e.preventDefault(); }
    };
    S.ku = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') S.kUp = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') S.kDown = false;
    };
    window.addEventListener('keydown', S.kd);
    window.addEventListener('keyup', S.ku);
    if (!S.tut) {
      stage.appendChild(h('div', { class: 'ar-tut' }, [h('div', { class: 'ar-card' }, [
        h('h3', { text: TXT.sub, style: 'margin:0;font-size:17px' }),
        h('p', { text: TXT.howto, style: 'margin:0;opacity:.85;font-size:13px;line-height:1.8' }),
        h('p', { text: 'مهمة الرحلة: ' + MISSIONS[S.mission].hint + ' (+٥٠ للوحدة، ولو خلصتها كلها +٣٠٠)', style: 'margin:0;color:#bfe0ff;font-weight:800;font-size:13px' }),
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
  function detachKeys() {
    if (S.kd) { window.removeEventListener('keydown', S.kd); window.removeEventListener('keyup', S.ku); S.kd = 0; S.ku = 0; }
  }
  function raceLine() {
    if (!S.room || !S.room.code) return S.raceText || '';
    if (S.room.status !== 'done') return 'مستنيين صاحبك يخلص…';
    if (!S.room.winner) return TXT.draw;
    return TXT.winner + ': ' + S.room.winner;
  }
  function renderOver() {
    el.appendChild(header(TXT.title));
    const parts = S.partsScore || {};
    el.appendChild(h('div', { class: 'ar-body' }, [
      h('div', { class: 'ar-card' }, [
        h('h3', { text: S.ended === 'landed' ? (S.landBonus >= 185 ? TXT.perfect : TXT.landed) : TXT.over, style: 'margin:0;font-size:20px' }),
        h('p', { text: TXT.score + ': ' + S.score, style: 'margin:0;font-weight:900;font-size:16px' }),
        h('p', { text: 'حلقات: ' + parts.gates + ' · حاجات المهمة: ' + parts.items + ' · إتمام المهمة: ' + parts.mission + ' · بونص الهبوط: ' + parts.land, style: 'margin:0;opacity:.86;font-size:13px' }),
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
        h('p', { text: 'افتح غرفة وابعت الكود لصاحبك، أو ادخل بكود جالك. الاتنين بتطيروا نفس المسار والمهمة بالظبط، واللي يجيب نقط أكتر يكسب.', style: 'margin:0;opacity:.82;font-size:13px;line-height:1.8' }),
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

  // ---- توليد المسار والمهمة ----
  function makeGates() {
    const out = []; let x = W * 0.72;
    let prev = H / 2;
    for (let i = 0; i < GATES; i++) {
      const gap = GATE_GAP - i * 10;
      const lo = Math.max(150, prev - 90), hi = Math.min(H - 150, prev + 90);
      const cy = lo + Math.random() * Math.max(1, hi - lo);
      out.push({ x, cy, gap, hit: false });
      prev = cy;
      x += W * 0.78;
    }
    out.push({ x, cy: H - 120, gap: 999, hit: false, runway: true });
    return out;
  }
  function rngFrom(seed) {
    let a = seed >>> 0;
    return function () {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // حاجات المهمة: مبنية من بذرة ثابتة عشان الأونلاين يبقى عادل للاتنين
  function makeItems(seed, gates) {
    const rnd = rngFrom(seed >>> 0);
    const out = [];
    for (let i = 0; i < GATES && i < gates.length - 1; i++) {
      const g = gates[i], nxt = gates[i + 1] || gates[i];
      const x = Math.round(g.x + (nxt.x - g.x) * 0.5);
      const y = Math.round(Math.max(90, Math.min(H - 130, g.cy + (rnd() * 2 - 1) * 150)));
      out.push({ x, y, got: false });
    }
    return out;
  }
  function startFlight() {
    const pl = plane();
    S.maxV = pl.maxV; S.speed = pl.speed; S.ctl = pl.ctl;
    S.gates = (S.room && Array.isArray(S.room.gates) && S.room.gates.length) ? S.room.gates.map((g) => ({ x: g.x, cy: g.cy, gap: g.gap, hit: false, runway: !!g.runway })) : makeGates();
    S.seed = (S.room && S.room.seed) ? (S.room.seed >>> 0) : (Math.floor(Math.random() * 0xFFFFFFFF) >>> 0);
    S.items = makeItems(S.seed, S.gates);
    S.mission = S.seed % 3;
    S.missionDone = false; S.collected = 0;
    S.fx = [];
    S.cloudsA = makeClouds(12, 2600); S.cloudsB = makeClouds(7, 2000);
    S.screen = 'fly'; S.t = 0; S.x = 0; S.y = (S.gates[0] && S.gates[0].cy) || H / 2; S.vy = 0; S.hold = false; S.joy = 0; S.stick = false; S.kUp = false; S.kDown = false;
    S.passed = 0; S.score = 0; S.ended = ''; S.landBonus = 0; S.saved = false; S.rewardText = ''; S.raceText = ''; S.progress = 0;
    S.partsScore = { gates: 0, items: 0, mission: 0, land: 0 };
    S.roundId = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    render();
    engineStart();
    beep(700, 110); beep(980, 110);
  }
  function roundRect(x, y, w, hh, r) {
    const rr = Math.min(r, w / 2, Math.abs(hh) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + hh, rr);
    ctx.arcTo(x + w, y + hh, x, y + hh, rr);
    ctx.arcTo(x, y + hh, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
    ctx.fill();
  }
  function makeClouds(n, span) {
    const out = [];
    for (let i = 0; i < n; i++) out.push({ x: Math.random() * span, y: 30 + Math.random() * (H - 240), s: 0.6 + Math.random() * 0.9, a: 0.06 + Math.random() * 0.08 });
    return out;
  }

  // ---- ألوان وسماء ----
  function hex2rgb(hx) { const n = parseInt(hx.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mixHex(a, b, t) {
    const A = hex2rgb(a), B = hex2rgb(b);
    function c(i) { const v = Math.round(A[i] + (B[i] - A[i]) * t); return ('0' + v.toString(16)).slice(-2); }
    return '#' + c(0) + c(1) + c(2);
  }
  function rgba(hx, a) { const c = hex2rgb(hx); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(a, b, t) { return mixHex(a, b, t); }
  const SKY = [
    { p: 0.00, top: '#233158', mid: '#7c6f9f', hor: '#e8a06a' },
    { p: 0.32, top: '#2f6fd0', mid: '#7db6f0', hor: '#cfe8ff' },
    { p: 0.62, top: '#3a2a63', mid: '#b05a7e', hor: '#ffb45e' },
    { p: 0.85, top: '#131a3a', mid: '#26335c', hor: '#3d4a72' },
    { p: 1.00, top: '#0a0f24', mid: '#141d3d', hor: '#233055' },
  ];
  function skyAt(p) {
    let a = SKY[0], b = SKY[SKY.length - 1];
    for (let i = 0; i < SKY.length - 1; i++) { if (p >= SKY[i].p && p <= SKY[i + 1].p) { a = SKY[i]; b = SKY[i + 1]; break; } }
    const t = b.p === a.p ? 0 : (p - a.p) / (b.p - a.p);
    return { top: mixHex(a.top, b.top, t), mid: mixHex(a.mid, b.mid, t), hor: mixHex(a.hor, b.hor, t) };
  }
  // ديكور ثابت (مش بيأثر على النقط)
  const CITY = (function () { const out = []; let x = 6; let guard = 0; while (x < 714 && guard++ < 60) { const w = 26 + Math.random() * 38; const hh = 60 + Math.random() * 130; out.push({ x, w, h: hh }); x += w + 6 + Math.random() * 14; } return out; })();
  const STARS = (function () { const out = []; for (let i = 0; i < 46; i++) out.push({ x: Math.random() * 2300, y: Math.random() * H * 0.55, s: 1 + Math.random() * 1.6 }); return out; })();

  function draw() {
    if (!ctx || !S.scale || !S.gates || !S.gates.length) return;
    const sc = S.scale, ox = S.ox, oy = S.oy;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(sc, 0, 0, sc, ox, oy);
    const p = S.progress || 0;
    const nf = Math.max(0, Math.min(1, (p - 0.5) / 0.32));
    const pal = skyAt(p);
    // سما
    const g = ctx.createLinearGradient(0, -260, 0, H + 200);
    g.addColorStop(0, pal.top); g.addColorStop(0.62, pal.mid); g.addColorStop(1, pal.hor);
    ctx.fillStyle = g; ctx.fillRect(-260, -260, W + 520, H + 520);
    // نجوم بالليل
    if (nf > 0.02) {
      for (const st of STARS) {
        const sx = ((st.x - S.x * 0.05) % 2300 + 2300) % 2300 - 60;
        if (sx < -10 || sx > W + 10) continue;
        ctx.globalAlpha = nf * (0.4 + 0.6 * Math.abs(Math.sin(S.t * 2 + st.x)));
        ctx.fillStyle = '#e8eeff';
        ctx.fillRect(sx, st.y, st.s, st.s);
      }
      ctx.globalAlpha = 1;
    }
    // شمس بتهوي والقمر بيطلع
    const sp = Math.min(1, p / 0.8);
    const sunX = W * 0.78 - sp * (W * 1.2), sunY = H * 0.14 + sp * H * 0.75;
    ctx.fillStyle = rgba('#ffd9a0', 0.18);
    ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = Math.max(0.15, 1 - nf);
    ctx.fillStyle = '#fff2cd';
    ctx.beginPath(); ctx.arc(sunX, sunY, 14, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    if (nf > 0.3) {
      const ma = (nf - 0.3) / 0.7;
      const mx = W * 0.72 - ((S.x * 0.015) % W), my = H * 0.13;
      ctx.globalAlpha = ma;
      ctx.fillStyle = rgba('#e8eeff', 0.15);
      ctx.beginPath(); ctx.arc(mx, my, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e8eeff';
      ctx.beginPath(); ctx.arc(mx, my, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(140,160,200,.5)';
      ctx.beginPath(); ctx.arc(mx - 4, my - 2, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(mx + 4, my + 4, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // جبال بعيدة (طبقتين)
    drawRidge(560, 0.10, 95, mix(pal.hor, '#141a30', 0.45));
    drawRidge(640, 0.16, 70, mix(pal.hor, '#0d1326', 0.62));
    // مدينة على الأفق
    drawCity(pal, nf);
    // بحر وجزر
    drawSea(pal);
    // ضباب قرب الأفق
    const fg = ctx.createLinearGradient(0, GROUND - 150, 0, GROUND + 6);
    fg.addColorStop(0, rgba(pal.hor, 0));
    fg.addColorStop(1, rgba(pal.hor, 0.22));
    ctx.fillStyle = fg; ctx.fillRect(-260, GROUND - 150, W + 520, 160);
    // سحاب طبقتين
    drawClouds(S.cloudsA, 0.22, 2600, 0.6, nf);
    drawClouds(S.cloudsB, 0.45, 2000, 1.0, nf);
    // الحلقات والمدرج
    for (const gate of S.gates) {
      const gx = gate.x - S.x;
      if (gx < -160 || gx > W + 160) continue;
      if (gate.runway) { drawRunway(gx); continue; }
      drawGate(gate, gx);
    }
    // حاجات المهمة
    drawItems();
    // جزيئات (عادم/لمعان)
    drawFx();
    // الطيارة
    drawPlane(nf);
  }
  function drawRidge(width, par, amp, color) {
    const off = -((S.x * par) % width);
    ctx.fillStyle = color;
    for (let k = -1; k <= Math.ceil(W / width) + 1; k++) {
      const bx = off + k * width;
      ctx.beginPath();
      ctx.moveTo(bx, GROUND);
      ctx.lineTo(bx + width * 0.14, GROUND - amp * 0.9);
      ctx.lineTo(bx + width * 0.30, GROUND - amp * 0.35);
      ctx.lineTo(bx + width * 0.46, GROUND - amp * 1.15);
      ctx.lineTo(bx + width * 0.62, GROUND - amp * 0.5);
      ctx.lineTo(bx + width * 0.80, GROUND - amp * 0.85);
      ctx.lineTo(bx + width, GROUND);
      ctx.closePath();
      ctx.fill();
    }
  }
  function drawCity(pal, nf) {
    const width = 720;
    const off = -((S.x * 0.18) % width);
    for (let k = -1; k <= 1; k++) {
      for (const b of CITY) {
        const bx = off + k * width + b.x;
        if (bx + b.w < -20 || bx > W + 20) continue;
        ctx.fillStyle = mix(pal.hor, '#0b1020', 0.78);
        ctx.fillRect(bx, GROUND - b.h, b.w, b.h);
        // شبابيك منورة بالليل
        for (let wy = 0; wy < Math.floor((b.h - 10) / 11); wy++) {
          for (let wx = 0; wx < Math.floor((b.w - 6) / 8); wx++) {
            const lit = ((wx * 7 + wy * 13 + b.x) % 5) < 2;
            if (!lit) continue;
            ctx.fillStyle = rgba('#ffd98a', 0.12 + 0.6 * nf);
            ctx.fillRect(bx + 3 + wx * 8, GROUND - b.h + 5 + wy * 11, 3.4, 4.6);
          }
        }
      }
    }
  }
  function drawSea(pal) {
    const g = ctx.createLinearGradient(0, GROUND, 0, H + 40);
    g.addColorStop(0, mix(pal.hor, '#16345c', 0.55));
    g.addColorStop(1, mix(pal.hor, '#0b1526', 0.8));
    ctx.fillStyle = g; ctx.fillRect(-260, GROUND, W + 520, H - GROUND + 60);
    // موج
    for (let i = 0; i < 4; i++) {
      const wy = GROUND + 8 + i * 9;
      const off = (S.x * 0.45 + i * 37) % 52;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.10 - i * 0.018) + ')';
      for (let x = -60; x < W + 60; x += 52) ctx.fillRect(x - off, wy, 18, 1.6);
    }
    // جزر
    const width = 640;
    const off = -((S.x * 0.32) % width);
    for (let k = -1; k <= 1; k++) {
      const bx = off + k * width;
      ctx.fillStyle = mix(pal.hor, '#123a2a', 0.55);
      ctx.beginPath(); ctx.ellipse(bx + 120, GROUND + 10, 54, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx + 430, GROUND + 12, 36, 9, 0, 0, Math.PI * 2); ctx.fill();
      // نخلة
      ctx.strokeStyle = mix(pal.hor, '#123a2a', 0.4); ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(bx + 120, GROUND + 2); ctx.quadraticCurveTo(bx + 124, GROUND - 14, bx + 128, GROUND - 20); ctx.stroke();
      ctx.beginPath(); ctx.arc(bx + 128, GROUND - 24, 8, 0.2, Math.PI - 0.4); ctx.stroke();
    }
  }
  function drawClouds(list, par, span, mul, nf) {
    for (const c of (list || [])) {
      const cx = ((c.x - S.x * par) % span + span) % span - 120;
      if (cx < -140 || cx > W + 140) continue;
      ctx.fillStyle = mixA('#ffffff', '#2c3860', nf * 0.7, c.a * mul + 0.02);
      ctx.beginPath();
      ctx.ellipse(cx, c.y, 46 * c.s, 15 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 30 * c.s, c.y + 4 * c.s, 30 * c.s, 11 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 28 * c.s, c.y + 5 * c.s, 26 * c.s, 10 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function mixA(a, b, t, al) {
    const A = hex2rgb(a), B = hex2rgb(b);
    return 'rgba(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' + Math.round(A[1] + (B[1] - A[1]) * t) + ',' + Math.round(A[2] + (B[2] - A[2]) * t) + ',' + al + ')';
  }
  function drawGate(g, gx) {
    const top = g.cy - g.gap / 2, bot = g.cy + g.gap / 2;
    const col = g.hit ? '#7fe0a2' : '#bfe0ff';
    ctx.fillStyle = rgba(g.hit ? '#7fe0a2' : '#96befa', 0.22);
    roundRect(gx, -240, GATE_W, Math.max(0, top + 240 - 10), 10);
    roundRect(gx, bot + 10, GATE_W, Math.max(0, H + 240 - bot - 10), 10);
    // زجاج خفيف جوه الحلقة
    ctx.fillStyle = rgba(col, 0.10);
    ctx.fillRect(gx + 4, Math.max(0, top), GATE_W - 8, Math.max(0, bot - top));
    ctx.fillStyle = rgba(col, 0.9);
    roundRect(gx, Math.max(0, top - 12), GATE_W, 10, 5);
    roundRect(gx, bot + 2, GATE_W, 10, 5);
    if (g.hit) {
      ctx.globalAlpha = 0.25; ctx.fillStyle = '#7fe0a2';
      roundRect(gx - 6, Math.max(0, top - 18), GATE_W + 12, 22, 11);
      roundRect(gx - 6, bot - 4, GATE_W + 12, 22, 11);
      ctx.globalAlpha = 1;
    }
  }
  function drawRunway(gx) {
    const near = Math.max(0, Math.min(1, 1 - gx / 460));
    ctx.fillStyle = rgba('#7fe0a2', 0.16 + near * 0.4);
    ctx.fillRect(gx, GROUND - 6, RUNWAY_W, 14);
    ctx.fillStyle = rgba('#ffffff', 0.3 + near * 0.5);
    for (let i = 0; i < 7; i++) {
      const w = 8 + near * 16;
      ctx.fillRect(gx + 12 + i * ((RUNWAY_W - 24) / 7), GROUND - 2, w, 4);
    }
    for (let i = 0; i < 6; i++) {
      const lx = gx + 8 + i * ((RUNWAY_W - 16) / 5);
      const on = Math.sin(S.t * 6 + i) > 0;
      ctx.fillStyle = on ? rgba('#ffe9a8', 0.95) : rgba('#ffe9a8', 0.35);
      ctx.beginPath(); ctx.arc(lx, GROUND - 10, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = rgba('#ffffff', 0.85);
    ctx.font = '900 13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('المدرج', gx + RUNWAY_W / 2, GROUND - 18);
  }
  function drawItems() {
    const col = MISSIONS[S.mission].color;
    for (const it of S.items) {
      if (it.got) continue;
      const ix = it.x - S.x;
      if (ix < -40 || ix > W + 40) continue;
      const pu = 0.5 + 0.5 * Math.sin(S.t * 4 + it.x);
      ctx.fillStyle = rgba(col, 0.10 + 0.08 * pu);
      ctx.beginPath(); ctx.arc(ix, it.y, 20 + pu * 4, 0, Math.PI * 2); ctx.fill();
      if (S.mission === 0) {
        ctx.fillStyle = '#8a5a33'; roundRect(ix - 11, it.y - 9, 22, 18, 3);
        ctx.fillStyle = '#d9a15c'; ctx.fillRect(ix - 11, it.y - 3, 22, 3); ctx.fillRect(ix - 3, it.y - 9, 6, 18);
        ctx.fillStyle = '#c04b32'; ctx.fillRect(ix - 11, it.y - 9, 22, 4);
      } else if (S.mission === 1) {
        ctx.fillStyle = '#3d5a8f'; roundRect(ix - 12, it.y - 8, 24, 16, 4);
        ctx.fillStyle = '#2c4270'; ctx.fillRect(ix - 12, it.y - 2, 24, 3);
        ctx.strokeStyle = '#cfe0ff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ix, it.y - 8, 5, Math.PI, 0); ctx.stroke();
      } else {
        ctx.strokeStyle = '#f2a54a'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(ix, it.y, 9, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.beginPath(); ctx.arc(ix, it.y, 9, -0.5, 0.6); ctx.stroke();
        ctx.fillStyle = '#ffe9c2';
        ctx.beginPath(); ctx.arc(ix, it.y - 13, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  function drawFx() {
    for (const p of S.fx) {
      const x = p.x - S.x;
      if (x < -30 || x > W + 30) continue;
      const k = p.life / p.max;
      ctx.globalAlpha = Math.max(0, k) * 0.9;
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(x, p.y, p.s * (0.5 + 0.5 * k), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function drawPlane(nf) {
    const px = PX, py = S.y;
    const tilt = Math.max(-0.45, Math.min(0.45, S.vy / 300));
    ctx.save(); ctx.translate(px, py); ctx.rotate(tilt);
    // توهج الماتور
    ctx.fillStyle = rgba('#ffb45e', 0.5);
    ctx.beginPath(); ctx.arc(-26, 0, 4 + 2 * Math.sin(S.t * 30), 0, Math.PI * 2); ctx.fill();
    const skin = SKINS[S.planeId] || SKINS.zip;
    const body = ctx.createLinearGradient(-26, -10, 26, 10);
    body.addColorStop(0, skin.a); body.addColorStop(1, skin.b);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.quadraticCurveTo(12, -10, -20, -7);
    ctx.quadraticCurveTo(-30, -3, -20, 7);
    ctx.quadraticCurveTo(12, 10, 30, 0);
    ctx.closePath(); ctx.fill();
    // جناحي
    ctx.fillStyle = skin.wing;
    ctx.beginPath(); ctx.moveTo(3, 2); ctx.lineTo(-11, 20); ctx.lineTo(8, 7); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(1, -1); ctx.lineTo(-13, -15); ctx.lineTo(6, -5); ctx.closePath(); ctx.fill();
    // ذيل
    ctx.fillStyle = skin.b;
    ctx.beginPath(); ctx.moveTo(-19, -6); ctx.lineTo(-30, -15); ctx.lineTo(-16, -2); ctx.closePath(); ctx.fill();
    // كابينة
    ctx.fillStyle = 'rgba(16,28,54,.9)';
    ctx.beginPath(); ctx.ellipse(14, -2, 5.4, 3, 0, 0, Math.PI * 2); ctx.fill();
    // إشارات ملاحة بالليل
    if (nf > 0.25) {
      ctx.globalAlpha = (0.4 + 0.6 * Math.abs(Math.sin(S.t * 3))) * nf;
      ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.arc(-11, -15, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7fe0a2'; ctx.beginPath(); ctx.arc(-11, 20, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  function flash(text, kind) {
    const f = $('#arFlash'); if (!f) return;
    f.textContent = text; f.className = 'ar-flash on ' + kind;
    setTimeout(() => { if (f) f.className = 'ar-flash'; }, 520);
  }
  function spawnTrail() {
    S.fx.push({ x: S.x + PX - 24, y: S.y + (Math.random() * 4 - 2), vx: -(40 + Math.random() * 50), vy: (Math.random() * 10 - 5), life: 0.6, max: 0.6, s: 2.6, col: '#cfe2ff' });
    if (S.fx.length > 140) S.fx.splice(0, S.fx.length - 140);
  }
  function burst(x, y, col) {
    for (let i = 0; i < 12; i++) {
      const a = Math.PI * 2 * i / 12;
      S.fx.push({ x, y, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, life: 0.5, max: 0.5, s: 3, col });
    }
  }
  function updateFx(dt) {
    for (const p of S.fx) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    S.fx = S.fx.filter((p) => p.life > 0);
  }
  function step(ts) {
    if (S.screen !== 'fly') return;
    if (!S.last) S.last = ts;
    const dt = Math.min(0.05, (ts - S.last) / 1000); S.last = ts;
    S.t += dt;
    let iy = 0;
    if (S.stick) iy = S.joy;
    else if (S.hold) iy = 0.85;
    else if (S.kUp) iy = 1;
    else if (S.kDown) iy = -1;
    const target = -iy * S.maxV;
    S.vy += (target - S.vy) * Math.min(1, dt * S.ctl);
    S.y += S.vy * dt;
    S.x += S.speed * dt;
    if (S.y < 16) { S.y = 16; if (S.vy < 0) S.vy = 0; }
    if (S.y > GROUND - 6) { S.y = GROUND - 6; S.why = 'ground'; endFlight('crashed'); return; }
    // الحلقات
    for (const g of S.gates) {
      if (g.hit) continue;
      const gx = g.x - S.x;
      if (gx < PX && gx > -GATE_W) {
        if (g.runway) continue;
        const top = g.cy - g.gap / 2, bot = g.cy + g.gap / 2;
        if (S.y < top + 18 || S.y > bot - 18) { S.why = 'gate'; endFlight('crashed'); return; }
        g.hit = true; S.passed += 1; S.score += 100; S.partsScore.gates += 100;
        beep(880, 90); beep(1180, 80); buzz(10); flash('+100', 'ok');
      }
    }
    // حاجات المهمة
    if (!S.missionDone) {
      for (const it of S.items) {
        if (it.got) continue;
        const dx = it.x - (S.x + PX), dy = it.y - S.y;
        if (dx * dx + dy * dy < 26 * 26) {
          it.got = true; S.collected += 1; S.score += 50; S.partsScore.items += 50;
          burst(it.x, it.y, MISSIONS[S.mission].color);
          beep(1320, 70); buzz(8); flash('+50', 'ok');
          if (S.collected >= S.items.length) {
            S.missionDone = true; S.score += 300; S.partsScore.mission += 300;
            flash(TXT.missionDone + ' +300', 'ok');
            beep(980, 120); beep(1320, 140); buzz(20);
          }
        }
      }
    }
    // المدرج
    const rw = S.gates[S.gates.length - 1];
    const rwx = rw.x - S.x;
    S.progress = Math.max(0, Math.min(1, S.x / (rw.x || 1)));
    if (rwx <= PX && !S.ended) {
      const dv = Math.abs(S.vy);
      if (dv < 120) {
        S.landBonus = 100 + Math.max(0, Math.round(120 - dv));
        S.score += S.landBonus; S.partsScore.land += S.landBonus;
        endFlight('landed'); return;
      }
      S.why = 'runway'; endFlight('crashed'); return;
    }
    spawnTrail(); updateFx(dt);
    const alt = $('#arAlt'); if (alt) alt.textContent = Math.round((GROUND - S.y) / 8) + 'م';
    const sc = $('#arScore'); if (sc) sc.textContent = String(S.score);
    const gg = $('#arGates'); if (gg) gg.textContent = S.passed + '/' + GATES;
    const ms = $('#arMiss'); if (ms) ms.textContent = S.collected + '/' + S.items.length;
    engineUpdate(iy);
    draw();
    S.raf = requestAnimationFrame(step);
  }
  function endFlight(how) {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    S.ended = how;
    S.screen = 'over';
    engineStop();
    try { if (S.score > S.best) { S.best = S.score; localStorage.setItem('wasla.air.best', String(S.score)); } } catch (e) {}
    if (how === 'landed') { beep(660, 140); beep(880, 160); beep(1180, 200); buzz(24); }
    else { beep(240, 220, 'square'); buzz(40); const st = $('.ar-stage'); if (st) { st.classList.add('ar-shake'); setTimeout(() => st.classList.remove('ar-shake'), 420); } flash(S.why === 'runway' ? 'هبوط وحش!' : 'خبطة!', 'bad'); }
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
    engineStop();
    detachKeys();
    if (ro) { ro.disconnect(); ro = null; }
    if (el) { el.remove(); el = null; }
    cv = null; ctx = null;
  }

  window.WaslaAirlines = { open: () => { build(); S.screen = 'menu'; render(); }, close, _S: S };
})();
