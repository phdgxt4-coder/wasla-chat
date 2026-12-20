// «محاكي التوصيل» — زي WePlay: بورتريه، كاميرا ورا العربية، استلام على الرجل، قواعد مرور
// (إشارات + حد سرعة)، مهمة على ٣ محطات، كراش → عربية بديلة، إحياء بعملات اللعبة، وتعليم مصوّر.
// السيرفر هو اللي بيحسب النقط والمكافأة من وقائع الجولة.
(function () {
  'use strict';
  if (window.WaslaDelivery) return;

  const TXT = {
    title: 'محاكي التوصيل',
    sub: 'استلم الطلب ماشي على رجلك، سوق بقواعد المرور، وسلّم قبل الوقت',
    play: 'ابدأ الشيفت',
    again: 'شيفت تاني',
    menu: 'القائمة',
    back: 'رجوع',
    how: 'إزاي ألعب؟',
    ok: 'فهمت، يلا',
    board: 'أحسن السواقين',
    sound: 'الصوت',
    tutTitle: 'تلات خطوات وتوصل',
    tut1: 'الجويستيك على الشمال: لِف يمين وشمال. وفي المشي بيحركك في أي اتجاه.',
    tut2: 'التسريع والفرامل على اليمين. اقف على الأحمر وامشي على الأخضر.',
    tut3: 'خد الطلب من العميل، سلّمه على العنوان، وخليك تحت حد السرعة.',
    time: 'الوقت',
    orders: 'المحطات',
    safety: 'السلامة',
    pickup: 'روح للعميل',
    drop: 'سلّم الطلب',
    walk: 'امشي للعميل',
    pickupDone: 'الطلب معاك',
    delivered: 'تم التسليم',
    crash: 'خبطة!',
    violation: 'مخالفة!',
    newCar: 'عربية بديلة',
    over: 'خلص الشيفت',
    score: 'النقط',
    rateTime: 'التسليم في الوقت',
    rateSafe: 'السلامة',
    rateAcc: 'الالتزام',
    saved: 'النتيجة اتحفظت',
    offline: 'مش قادر أحفظ النتيجة دلوقتي',
    cap: 'وصلت سقف شيفتات النهاردة — كمّل بكرة',
    you: 'رصيدك',
    loading: 'بجيب الترتيب…',
    noplayers: 'مفيش حد ساق لسه — كن الأول',
    gas: 'التسريع',
    brake: 'الفرامل',
    left: 'شمال',
    right: 'يمين',
    kmh: 'كم/س',
    limit: 'الحد',
    best: 'أفضل نتيجة',
    shifts: 'شيفتات',
    rules: 'قواعد الشيفت',
    r1: 'الشيفت ٣ محطات، وكل تسليم بيضيف وقت.',
    r2: 'الإشارة الحمراء والسرعة الزيادة مخالفة بتنقص نقط.',
    r3: 'الخبطة بتنقص السلامة. لو خلصت، الإحياء بـ٥٠ عملة لعبة.',
    wallet: 'رصيدك',
    stop: 'خلّص الشيفت',
    short: 'الشيفت قصير أوي — النتيجة متحفظتش',
    go: 'يلا!',
    milestone: 'المحطة',
    reviveTitle: 'العربية باظت',
    reviveBody: 'تحب ترجع تكمل؟ الإحياء بـ٥٠ عملة من عملات اللعبة.',
    reviveYes: 'إحياء',
    reviveNo: 'خلاص',
    reviveLeft: 'إحياءات فاضلة',
    violations: 'مخالفات',
    reviveCost: 'تكلفة الإحياء',
    red: 'أحمر — اقف',
    green: 'أخضر — امشي',
    map: 'الخريطة',
    fps: 'إطار',
    more: 'الشيفت الجاي',
    walkHint: 'قرّب من العميل',
    driftOn: 'انجراف!',
    urgent: 'طلب مستعجل',
    driftWin: 'انجراف +٢ ثانية',
  };

  const CFG = {
    world: 1500, cell: 250, road: 64,
    shiftMs: 120000, ordersPerShift: 3, bonusMs: 20000,
    carR: 15, maxSpeed: 300, accel: 330, brakeDec: 620, turn: 2.7, walkSpeed: 120,
    kmh: 0.3, speedLimit: 45, limitGrace: 7, limitHot: 1.1,
    lightCycle: 8500, lightR: 44,
    reviveCost: 50, maxRevives: 3, maxViolations: 40,
    pickupR: 40, walkR: 20, zoom: 1.35,
    crashMin: 1, crashMax: 8,
    ladder: [250, 420, 650], etaSpeed: 130, urgentBonus: 0.5, fallbackFps: 14, driftTurn: 1.5, driftMin: 60, driftCost: 1.4, driftBonusMs: 2000, driftRewardMin: 700,
  };

  const S = {
    screen: 'menu', sound: true, tut: false, roundId: '', startedAt: 0,
    orders: 0, safety: 100, crashes: 0, violations: 0, revives: 0,
    left: CFG.shiftMs, best: 0, phase: 'pickup', target: null, walk: null,
    car: null, raf: 0, last: 0, paused: false, over: false, reviveAt: 0,
    lightPhase: 0, speed: 0, hot: 0, crashCooldown: 0, shake: 0, road: 0, driftMs: 0,
  };
  try { S.sound = localStorage.getItem('wasla.delivery.sound') !== 'off'; } catch (e) {}
  try { S.tut = localStorage.getItem('wasla.delivery.tut') === '1'; } catch (e) {}
  try { S.best = Number(localStorage.getItem('wasla.delivery.best') || 0) || 0; } catch (e) {}

  let root = null, cv = null, cx = null, world = null, st3d = null, st3dEl = null;
  let keys = {}, steer = 0, gas = 0, brake = 0, joy = { x: 0, y: 0 }, ac = null, engine = null;
  let parts = [], flashT = 0, flashMsg = '', flashOk = true, mapCv = null, mapCx = null;
  let masterGain = null;   // ماستر الصوت: كل الأصوات بتعدي منه، فمستوى واحد للعبة كلها
  const reduce = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const $ = (s) => (root ? root.querySelector(s) : null);
  const gameBase = new URL('.', document.currentScript.src);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function num(v) { const s = document.createElement('span'); s.dir = 'ltr'; s.style.unicodeBidi = 'isolate'; s.textContent = String(v); return s; }

  function h(tag, props, kids) {
    const n = document.createElement(tag);
    if (props) for (const k of Object.keys(props)) {
      if (k === 'class') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else if (k === 'html') n.innerHTML = props[k];
      else if (k === 'style') n.setAttribute('style', props[k]);
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else if (props[k] != null) n.setAttribute(k, props[k]);
    }
    for (const c of (kids || [])) if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  }

  const SPK = (on) => on
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';

  // ---------- صوت ----------
  function actx() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
    return ac;
  }
  function beep(freq, ms, type, vol) {
    if (!S.sound) return;
    const a = actx(); if (!a) return;
    try {
      const o = a.createOscillator(), g = a.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = vol || 0.05; o.connect(g); g.connect(a.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + (ms || 120) / 1000);
      o.stop(a.currentTime + (ms || 120) / 1000 + 0.02);
    } catch (e) {}
  }
  function chord(list, gap) { (list || []).forEach((f, i) => setTimeout(() => beep(f, 130, 'triangle', 0.06), i * (gap || 90))); }
  function thud() {
    if (!S.sound) return;
    const a = actx(); if (!a) return;
    try {
      const len = Math.floor(a.sampleRate * 0.22), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
      const src = a.createBufferSource(), g = a.createGain();
      src.buffer = buf; g.gain.value = 0.25; src.connect(g); g.connect(a.destination); src.start();
    } catch (e) {}
  }
  // بند ٦: هوية الصوت. كل الأصوات متولّدة في المتصفح (WebAudio) — مفيش أي ملف صوتي
  // ولا مكتبة ولا خدمة بفلوس. عائلة واحدة: نغمة المحرك هي الأساس، والباقي مبني على نفس السلم.
  function master(a) {
    if (!a) return null;
    if (!masterGain || masterGain.context !== a) {
      try { masterGain = a.createGain(); masterGain.gain.value = 0.9; masterGain.connect(a.destination); } catch (e) { masterGain = null; }
    }
    return masterGain;
  }
  function engineStart() {
    if (!S.sound) return;
    const a = actx(); if (!a) return;
    try {
      engineStop();
      const out = master(a); if (!out) return;
      const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; f.Q.value = 6;
      const g = a.createGain(); g.gain.value = 0.0;
      const o1 = a.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 70;
      const o2 = a.createOscillator(); o2.type = 'square'; o2.frequency.value = 35; o2.detune.value = -8;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(out);
      o1.start(); o2.start();
      engine = { o: o1, o2: o2, g: g, f: f };
    } catch (e) { engine = null; }
  }
  function engineSet(kmh, on) {
    if (!engine) return;
    try {
      const a = actx(); if (!a) return;
      const v = Math.min(140, Math.max(0, kmh));
      const now = a.currentTime;
      // تردد المحرك بيمشي مع السرعة، والفلتر بيتفتح معاها = إحساس تعشيق مش نغمة ثابتة
      engine.o.frequency.setTargetAtTime(56 + v * 1.7, now, 0.08);
      engine.o2.frequency.setTargetAtTime(28 + v * 0.85, now, 0.08);
      engine.f.frequency.setTargetAtTime(240 + v * 9, now, 0.12);
      engine.g.gain.setTargetAtTime(on ? 0.008 + Math.min(1, v / 90) * 0.032 : 0, now, 0.12);
    } catch (e) {}
  }
  // نغمات الحدث: نفس العائلة (مثلث/جيب) وكل واحدة ليها معنى واحد ثابت
  function sfxPickup() { chord([523, 659], 80); }
  function sfxDrop() { chord([659, 784, 1046], 90); }
  function sfxCrash(sev) { thud(); if (sev > 0.6) beep(92, 180, 'square', 0.07); }
  function sfxUi() { beep(430, 60, 'sine', 0.035); }
  function sfxTick(urgent) { beep(urgent ? 880 : 660, urgent ? 70 : 50, 'square', urgent ? 0.05 : 0.03); }
  function sfxEnd() { chord([392, 523, 659, 784], 110); }
  function engineStop() { if (engine) { try { engine.o.stop(); } catch (e) {} engine = null; } }
  function buzz(ms) { try { if (navigator.vibrate && S.sound) navigator.vibrate(ms || 12); } catch (e) {} }

  // ---------- ستايل ----------
  const CSS = [
    '#dvRoot{position:fixed;inset:0;z-index:78;background:radial-gradient(120% 80% at 50% 0%,#1d2333,#10141d 60%,#0a0d13);color:#f4f1ea;display:flex;flex-direction:column;font-family:inherit;direction:rtl;overflow:hidden}',
    '.dv-top{display:flex;align-items:center;gap:10px;padding:10px 14px;padding-top:calc(10px + env(safe-area-inset-top))}',
    '.dv-ico-btn{width:42px;height:42px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f4f1ea;font-size:17px;display:flex;align-items:center;justify-content:center;flex:none}',
    '.dv-ico-btn:active{transform:scale(.94)}',
    '.dv-title{flex:1;text-align:center;font-weight:900;font-size:17px}',
    '.dv-body{flex:1;min-height:0;overflow:auto;padding:6px 14px 22px;display:flex;flex-direction:column;gap:12px}',
    '.dv-card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:10px}',
    '.dv-sub{color:#b9c0d0;font-size:13.5px;line-height:1.7;margin:0}',
    '.dv-big{min-height:54px;border:0;border-radius:16px;padding:14px;font:900 17px inherit;font-family:inherit;background:linear-gradient(160deg,#8be08b,#4fb96a);color:#08170c;transition:transform .12s}',
    '.dv-big.ghost{background:rgba(255,255,255,.08);color:#f4f1ea;border:1px solid rgba(255,255,255,.16)}',
    '.dv-big:active{transform:scale(.97)}',
    '.dv-lb{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.05)}',
    '.dv-lb.me{background:rgba(139,224,139,.16);border:1px solid rgba(139,224,139,.45)}',
    '.dv-lb b{width:26px;text-align:center;color:#8be08b}',
    '.dv-lbn{flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dv-lbc{font-size:13px;opacity:.85}',
    '.dv-row{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.05);border-radius:12px;padding:10px 12px}',
    '.dv-row span{flex:1;font-weight:800;font-size:14px}',
    '.dv-row i{font-style:normal;font-weight:900;color:#8be08b}',
    '.dv-rows{display:flex;flex-direction:column;gap:8px}',
    '.dv-stars{letter-spacing:2px;color:#ffd97a;font-size:15px}',
    '.dv-note{color:#b9c0d0;font-size:12.5px;text-align:center;margin:0;min-height:18px}',

    /* شاشة اللعب */
    '#dvRoot.dv-play{padding:0}',
    '.dv-hud{display:flex;flex-direction:column;gap:4px;padding:calc(6px + env(safe-area-inset-top)) 10px 3px;background:linear-gradient(#0b1018e0,#0b1018a0 70%,transparent);position:relative;z-index:3}',
    '.dv-hudrow{display:flex;align-items:center;gap:6px}',
    '.dv-hud .dv-ico-btn{width:28px;height:28px;border-radius:9px;font-size:13px}',
    '.dv-chip{background:rgba(12,18,28,.5);border:1px solid rgba(255,255,255,.1);border-radius:999px;padding:3px 9px;font-size:11.5px;font-weight:800;display:flex;gap:4px;align-items:center;white-space:nowrap}',
    '.dv-chip b{color:#8be08b;transition:transform .12s}',
    '.dv-chip.pulse b{transform:scale(1.35)}',
    '.dv-chip.warn{border-color:#ff9a6a;color:#ffcdb4}',
    '.dv-spacer{flex:1}',
    '.dv-prog{display:flex;align-items:center;gap:6px;padding:0 2px}',
    '.dv-prog span{font-size:10px;font-weight:800;color:#8f97a8}',
    '.dv-prog b{font-size:10px;font-weight:900;color:#b9c0d0}',
    '.dv-pips{display:flex;gap:5px;flex:1}',
    '.dv-pip{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.16);transition:background .25s,transform .25s}',
    '.dv-pip.on{background:linear-gradient(90deg,#8be08b,#4fb96a);transform:scaleY(1.25)}',
    '.dv-stage{position:relative;flex:1;min-height:0;background:#151a24;overflow:hidden;touch-action:none}',
    '.dv-cv{display:block;width:100%;height:100%;touch-action:none}',
    '.dv-3d{position:absolute;inset:0;z-index:0}',
    '.dv-stage.is3d .dv-cv{display:none}',
    '.dv-map{position:absolute;top:6px;left:6px;width:64px;height:64px;border-radius:12px;background:rgba(8,12,18,.5);border:1px solid rgba(255,255,255,.14);z-index:4;pointer-events:none;opacity:.9}',
    '.dv-light{position:absolute;top:8px;right:8px;z-index:4;display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:14px;background:rgba(8,12,18,.66);border:1px solid rgba(255,255,255,.16);pointer-events:none}',
    '.dv-lamp{width:13px;height:13px;border-radius:50%;background:rgba(255,255,255,.16);transition:background .15s,box-shadow .15s}',
    '.dv-lamp.r.on{background:#ff5a5a;box-shadow:0 0 10px #ff5a5a}',
    '.dv-lamp.y.on{background:#ffcf5a;box-shadow:0 0 10px #ffcf5a}',
    '.dv-lamp.g.on{background:#63e07a;box-shadow:0 0 10px #63e07a}',
    '.dv-fps{position:absolute;bottom:6px;right:8px;z-index:4;font-size:11px;font-weight:800;padding:3px 7px;border-radius:8px;background:rgba(8,12,18,.6);color:#8be08b;pointer-events:none}',
    '.dv-arrow{position:absolute;bottom:10px;left:50%;transform:translateX(-50%);background:rgba(8,12,18,.74);border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:6px 13px;font-size:12.5px;font-weight:800;display:flex;align-items:center;gap:7px;pointer-events:none;white-space:nowrap;max-width:92%;z-index:4}',
    '.dv-arrow-ico{display:inline-flex;transition:transform .12s linear}',
    '.dv-arrow-ico svg{width:20px;height:20px;display:block}',
    '.dv-flash{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%) scale(.8);font-weight:900;font-size:19px;padding:9px 17px;border-radius:14px;opacity:0;transition:opacity .16s,transform .16s;pointer-events:none;white-space:nowrap;z-index:5}',
    '.dv-flash.on{opacity:1;transform:translate(-50%,-50%) scale(1)}',
    '.dv-flash.ok{background:rgba(139,224,139,.95);color:#08170c}',
    '.dv-flash.bad{background:rgba(255,124,124,.95);color:#2a0808}',
    '.dv-ctrls{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;direction:ltr;padding:10px 16px calc(12px + env(safe-area-inset-bottom));background:linear-gradient(transparent,#0a0d13 40%);position:relative;z-index:3}',
    '.dv-joy{width:118px;height:118px;border-radius:50%;background:radial-gradient(circle at 50% 45%,rgba(255,255,255,.14),rgba(255,255,255,.05));border:1px solid rgba(255,255,255,.2);position:relative;touch-action:none;flex:none}',
    '.dv-joy-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#f2f5f7,#a9b6c2);box-shadow:0 3px 10px rgba(0,0,0,.4);transition:transform .06s linear}',
    '.dv-joy.active .dv-joy-knob{box-shadow:0 2px 14px rgba(139,224,139,.5)}',
    '.dv-pedals{display:flex;gap:10px;align-items:flex-end}',
    '.dv-pedal{border:1px solid rgba(255,255,255,.2);border-radius:16px;color:#f4f1ea;font:900 13px inherit;font-family:inherit;background:rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center;touch-action:none;user-select:none;-webkit-user-select:none;transition:transform .08s,background .12s}',
    '.dv-pedal.brake{width:66px;height:74px}',
    '.dv-pedal.gas{width:78px;height:96px;background:linear-gradient(170deg,rgba(139,224,139,.3),rgba(79,185,106,.22));border-color:rgba(139,224,139,.5)}',
    '.dv-pedal.on{transform:scale(.95);background:rgba(139,224,139,.34)}',
    '.dv-chip.spd.band-calm b{color:#8be08b}',
    '.dv-chip.spd.band-normal b{color:#ffd166}',
    '.dv-chip.spd.band-burst b{color:#ff7b6b}',

    /* تعليم مصوّر + إحياء */
    '.dv-ov{position:absolute;inset:0;background:rgba(6,8,12,.94);display:grid;place-items:center;padding:18px;z-index:9}',
    '.dv-ov .dv-card{max-width:360px;width:100%;text-align:center;background:#151a24}',
    '.dv-illus{display:flex;flex-direction:column;gap:9px;text-align:right}',
    '.dv-il{display:flex;gap:10px;align-items:center;background:rgba(255,255,255,.05);border-radius:12px;padding:9px 10px}',
    '.dv-il svg{width:54px;height:40px;flex:none}',
    '.dv-il p{margin:0;font-size:12.5px;line-height:1.6;color:#d7dce6}',
    '.dv-revive{position:absolute;inset:0;background:rgba(6,8,12,.88);display:grid;place-items:center;padding:18px;z-index:10}',
    '.dv-revive .dv-card{max-width:330px;text-align:center;background:#1a1216;border-color:rgba(255,124,124,.4)}',
    '@media (max-width:340px){.dv-chip{font-size:11.5px;padding:4px 9px}.dv-joy{width:104px;height:104px}.dv-pedal.gas{width:70px;height:88px}}',
    '@media (orientation:landscape){.dv-ctrls{padding:6px 16px 8px}.dv-joy{width:100px;height:100px}.dv-stage{min-height:0}}',
  ].join('');

  function ensureCss() {
    if (document.getElementById('dvCss')) return;
    const st = document.createElement('style');
    st.id = 'dvCss'; st.textContent = CSS;
    document.head.appendChild(st);
  }

  // ---------- العالم ----------
  function rng(seed) {
    let a = seed >>> 0;
    return function () { a += 0x6D2B79F5; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  function buildWorld() {
    const n = Math.floor(CFG.world / CFG.cell) + 1;
    const roads = [];
    for (let i = 0; i < n; i++) roads.push(i * CFG.cell);
    const buildings = [];
    const r = rng(1337);
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const x0 = roads[i] + CFG.road / 2 + 12, x1 = roads[i + 1] - CFG.road / 2 - 12;
        const y0 = roads[j] + CFG.road / 2 + 12, y1 = roads[j + 1] - CFG.road / 2 - 12;
        if (x1 - x0 < 40 || y1 - y0 < 40) continue;
        const parts = r() > 0.55 ? 2 : 1;
        for (let k = 0; k < parts; k++) {
          const w = (x1 - x0) / parts;
          const bx = x0 + k * w + 6, bw = w - 12;
          const by = y0 + 8, bh = y1 - y0 - 16;
          if (bw > 24 && bh > 24) buildings.push({ x: bx, y: by, w: bw, h: bh, tone: 0.5 + r() * 0.5 });
        }
      }
    }
    const spots = [], lights = [];
    const pad = CFG.cell * 0.5;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (roads[i] < pad || roads[i] > CFG.world - pad || roads[j] < pad || roads[j] > CFG.world - pad) continue;
      const sp = { x: roads[i], y: roads[j] };
      spots.push(sp);
      if ((i + j) % 2 === 0) lights.push({ x: sp.x, y: sp.y, off: ((i * 3 + j * 5) % 4) * 700 });
    }
    return { roads, buildings, spots, lights, n };
  }

  function nearSpots(min, from, avoid) {
    const out = [];
    for (const s of world.spots) {
      const d = Math.hypot(s.x - from.x, s.y - from.y);
      if (d < min) continue;
      if (avoid && Math.hypot(s.x - avoid.x, s.y - avoid.y) < CFG.cell) continue;
      out.push(s);
    }
    return out;
  }

  // مولّد أرقام مربوط بالجولة: نفس الـroundId بيدي نفس أماكن الطلبات، فالتوزيع بيتقاس ويتكرر
  function seeded() {
    S.rand = ((S.rand || 22695477) * 1664525 + 1013904223) % 4294967296;
    return S.rand / 4294967296;
  }
  function seedFrom(id) {
    let h = 2166136261;
    const str = String(id || 'seed');
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h * 16777619) % 4294967296; }
    return h || 22695477;
  }
  // كل طلب له مسافة دنيا متزايدة: الأول قريب للتعليم، والتالت أبعد وبيبقى مستعجل
  function pickTarget(kind, minDist) {
    const from = S.car ? { x: S.car.x, y: S.car.y } : world.spots[0];
    let pool = nearSpots(minDist || CFG.cell * 1.6, from, kind === 'drop' ? world.pickup : null);
    if (!pool.length) pool = nearSpots(CFG.cell * 1.6, from, kind === 'drop' ? world.pickup : null);
    const list = pool.length ? pool : (world.spots.length ? world.spots : null);
    if (!list) { S.target = { x: from.x, y: from.y, kind }; return; }
    // فهرس مضمون جوه حدود القائمة: المولّد ممكن يوصل لـ1 بالتقريب العشري
    const idx = Math.min(list.length - 1, Math.max(0, Math.floor(seeded() * list.length)));
    const s = list[idx];
    S.target = { x: s.x, y: s.y, kind };
    if (kind === 'pickup') world.pickup = s;
  }

  // الطلب الجاي: المسافة الدنيا بتزيد مع رقم الطلب، والطلب الأخير مستعجل (مكافأة أكبر)
  function nextPickup() {
    const step = Math.min(S.orders, CFG.ladder.length - 1);
    S.urgent = S.orders >= CFG.ordersPerShift - 1;
    pickTarget('pickup', CFG.ladder[step]);
  }

  // الإشارة اللي العربية واقفة عندها (أو قريبة منها) واتجاهها
  function lightAt(x, y) {
    for (const l of world.lights) {
      if (Math.hypot(l.x - x, l.y - y) < CFG.lightR) return l;
    }
    return null;
  }
  function lightState(l, now) {
    const t = (now + (l.off || 0)) % (CFG.lightCycle * 2);
    return t < CFG.lightCycle ? 'ns' : 'ew';   // مين عليه الدور الأخضر
  }
  function myAxis(car) {
    return Math.abs(Math.cos(car.a)) >= Math.abs(Math.sin(car.a)) ? 'ew' : 'ns';
  }

  // ---------- منطق اللعب ----------
  function flash(msg, ok) {
    flashMsg = msg; flashOk = ok; flashT = Date.now();
    const f = $('.dv-flash');
    if (f) { f.textContent = msg; f.className = 'dv-flash on ' + (ok ? 'ok' : 'bad'); setTimeout(() => { if (Date.now() - flashT >= 850) f.className = 'dv-flash ' + (ok ? 'ok' : 'bad'); }, 860); }
  }
  function pulse(sel) {
    const el = $(sel);
    if (!el) return;
    el.classList.add('pulse');
    setTimeout(() => el.classList.remove('pulse'), 160);
  }
  function addViolation(msg) {
    const now = Date.now();
    if (now - (S.lastViol || 0) < 1100) return;
    S.lastViol = now;
    S.violations = Math.min(CFG.maxViolations, S.violations + 1);
    S.safety = Math.max(0, S.safety - 1);
    flash(msg || TXT.violation, false);
    beep(170, 150, 'square', 0.055); buzz(25);
    syncHud();
  }
  function spawnParts(x, y, n, color, spread) {
    if (reduce()) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 30 + Math.random() * (spread || 70);
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.7, max: 0.7, c: color, s: 2 + Math.random() * 3 });
    }
  }

  function nearestSpot(x, y) {
    let best = world.spots[0], bd = Infinity;
    for (const s of world.spots) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } }
    return best;
  }

  function hitsBuilding(x, y) {
    const r = CFG.carR;
    for (const b of world.buildings) {
      if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) return b;
    }
    return null;
  }

  // خروج مضمون من التصادم: بنحسب أقصى تداخل مع كل حرف ونطلع من أقربه،
  // فالمركز لو بقى جوّه المبنى (سبون أو دفع) العربية بتطلع من أقرب حرف مش من تحت دايماً
  function pushOut(car, b) {
    const r = CFG.carR;
    const left = (car.x + r) - b.x;
    const right = (b.x + b.w) - (car.x - r);
    const top = (car.y + r) - b.y;
    const bottom = (b.y + b.h) - (car.y - r);
    const m = Math.min(left, right, top, bottom);
    if (m === left) car.x = b.x - r - 1;
    else if (m === right) car.x = b.x + b.w + r + 1;
    else if (m === top) car.y = b.y - r - 1;
    else car.y = b.y + b.h + r + 1;
  }
  function unstick(car) {
    for (let i = 0; i < 6; i++) {
      const b = hitsBuilding(car.x, car.y);
      if (!b) return true;
      pushOut(car, b);
    }
    return !hitsBuilding(car.x, car.y);
  }

  function step(dt, now) {
    if (S.screen !== 'play' || S.paused || S.over) return;
    const car = S.car;

    // مرحلة المشي: بتتحرك بالجويستيك في أي اتجاه
    if (S.phase === 'walk' && S.walk) {
      const wx = (keys.ArrowLeft || keys.KeyA ? -1 : 0) + (keys.ArrowRight || keys.KeyD ? 1 : 0) + joy.x;
      const wy = (keys.ArrowUp || keys.KeyW ? -1 : 0) + (keys.ArrowDown || keys.KeyS ? 1 : 0) + joy.y;
      const m = Math.hypot(wx, wy);
      if (m > 0.08) {
        S.walk.x += (wx / Math.max(1, m)) * CFG.walkSpeed * dt;
        S.walk.y += (wy / Math.max(1, m)) * CFG.walkSpeed * dt;
        S.walk.face = Math.atan2(wy, wx);
        S.road += dt;
        if (Math.random() < 0.25) spawnParts(S.walk.x, S.walk.y, 1, 'rgba(200,210,225,.5)', 18);
      }
      S.walk.x = clamp(S.walk.x, 20, CFG.world - 20);
      S.walk.y = clamp(S.walk.y, 20, CFG.world - 20);
      if (S.target && Math.hypot(S.target.x - S.walk.x, S.target.y - S.walk.y) < CFG.walkR) {
        S.phase = 'drop';
        S.walk = null;
        S.car.x = S.target.x; S.car.y = S.target.y + 6; S.car.v = 0;
        flash(TXT.pickupDone, true); chord([620, 880], 70); buzz(18);
        pickTarget('drop'); syncHud();
      }
      return;
    }

    // لو العربية لقيت نفسها جوّه مبنى لأي سبب، بنطلعها قبل أي فيزياء
    unstick(car);
    const throttle = (keys.ArrowUp || keys.KeyW || gas || joy.y < -0.35) ? 1 : 0;
    const braking = (keys.ArrowDown || keys.KeyS || keys.Space || brake || joy.y > 0.35) ? 1 : 0;
    const steerIn = (keys.ArrowLeft || keys.KeyA || steer < 0 || joy.x < -0.22 ? -1 : 0) + (keys.ArrowRight || keys.KeyD || steer > 0 || joy.x > 0.22 ? 1 : 0);
    // تسارع تدريجي: كل ما تقرب من السرعة القصوى الزيادة بتقل، فالعربية بتحس بوزنها
    if (throttle) {
      const near = Math.min(1, Math.abs(car.v) / CFG.maxSpeed);
      car.v += CFG.accel * (1 - near * 0.55) * dt;
    }
    if (braking) car.v -= CFG.brakeDec * dt;
    if (!throttle && !braking) car.v -= car.v * 1.5 * dt;
    car.v = clamp(car.v, -CFG.maxSpeed * 0.35, CFG.maxSpeed);
    // انجراف: فرامل + اتجاه على سرعة = انعطاف أضيق، بثمن سلامة بسيط ومكافأة وقت عند التسليم
    const sliding = braking && Math.abs(steerIn) > 0 && Math.abs(car.v) > CFG.driftMin;
    if (sliding) {
      car.v -= car.v * 0.5 * dt;
      S.safety = Math.max(0, S.safety - CFG.driftCost * dt);
      S.driftMs = (S.driftMs || 0) + dt * 1000;
    }
    const grip = Math.min(1, Math.abs(car.v) / 90) * (sliding ? CFG.driftTurn : 1);
    car.a += clamp(steerIn, -1, 1) * CFG.turn * dt * grip * (car.v < 0 ? -1 : 1);
    const nx = car.x + Math.cos(car.a) * car.v * dt;
    const ny = car.y + Math.sin(car.a) * car.v * dt;
    const hit = hitsBuilding(nx, ny);
    if (!hit) { car.x = nx; car.y = ny; }
    else {
      // انزلاق على الحيط: بنجرّب المحورين لوحدهم، فالعربية بتلف حوالين المبنى بدل ما تدخل جواه
      const impact = Math.abs(car.v);
      const canX = !hitsBuilding(nx, car.y);
      const canY = !hitsBuilding(car.x, ny);
      if (canX) car.x = nx;
      if (canY) car.y = ny;
      // لو الاتجاهين مسدودين (ركنة) بنسيبها واقفة واللاعب يرجع لورا؛ مفيش دفع غريب
      // الانزلاق على الحيط مش بياكل السرعة؛ الركنة بس هي اللي بتوقف
      if (!canX && !canY) car.v = 0;
      else if (impact > 70) car.v = -car.v * 0.18;
      if (impact > 70 && now - (S.crashAt || 0) > 700) {
        S.crashAt = now;
        S.crashes += 1;
        // الخبطة بتتقاس بالسرعة: لمسة بطيئة غير خبطة على السرعة القصوى
        const sev = Math.min(1, impact / CFG.maxSpeed);
        const damage = Math.max(CFG.crashMin, Math.round(CFG.crashMin + sev * (CFG.crashMax - CFG.crashMin)));
        S.safety = Math.max(0, S.safety - damage);
        S.shake = 4 + damage * 2.2;
        flash(sev > 0.6 ? 'خبطة جامدة!' : TXT.crash, false);
        sfxCrash(sev);
        buzz(sev > 0.6 ? 45 : 22);
        spawnParts(car.x, car.y, 12, 'rgba(255,190,140,.9)', 90);
        syncHud();
        if (S.safety <= 0) { openRevive(); return; }
        if (S.crashes % 3 === 0) {
          const sp = nearestSpot(car.x, car.y);
          car.x = sp.x; car.y = sp.y; car.v = 0;
          flash(TXT.newCar, false); beep(240, 180, 'triangle', 0.06);
        }
      }
    }
    car.x = clamp(car.x, 20, CFG.world - 20);
    car.y = clamp(car.y, 20, CFG.world - 20);
    if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 42);

    // حشر حقيقي: لو العربية بتتحرك في اتجاه (قدام أو ورا) ومش بتتحرك في المكان خالص،
    // بنسحبها لأقرب طريق. الفحص مش مربوط بالغاز، لأن الحشر بيحصل كمان وانت راجع لورا.
    // علامة الحشر: اللاعب بيدوس (غاز أو فرامل أو فيه سرعة) والعربية مش بتتحرك على الأرض.
    // مش مربوطة بالسرعة العالية، لأن الحشر بيحصل كمان بسرعة بطيئة لما تكون لازق في ركن.
    const wantsMove = Math.abs(car.v) > 4 || throttle || braking;
    if (wantsMove) {
      const moved = Math.hypot(car.x - (S.stuckX || car.x), car.y - (S.stuckY || car.y));
      S.stuckT = (S.stuckT || 0) + dt;
      if (moved > 6) { S.stuckX = car.x; S.stuckY = car.y; S.stuckT = 0; }
      else if (S.stuckT > 1.2) {
        const sp = nearestSpot(car.x, car.y);
        car.x = sp.x; car.y = sp.y; car.v = 0;
        S.stuckT = 0; S.stuckX = car.x; S.stuckY = car.y;
        flash(TXT.newCar, false);
      }
    } else { S.stuckT = 0; S.stuckX = car.x; S.stuckY = car.y; }

    // حد السرعة
    const kmh = Math.abs(car.v) * CFG.kmh;
    S.speed = kmh;
    if (kmh > CFG.speedLimit + CFG.limitGrace) {
      S.hot += dt;
      if (S.hot > CFG.limitHot) { S.hot = -0.8; addViolation('سرعة زيادة'); }
    } else S.hot = Math.max(0, S.hot - dt * 0.6);

    // الإشارة الحمراء
    const l = lightAt(car.x, car.y);
    if (l && kmh > 12) {
      const green = lightState(l, now) === myAxis(car);
      if (!green && S.lightSeen !== l) { S.lightSeen = l; addViolation(TXT.red); }
      if (green) S.lightSeen = null;
    } else if (!l) S.lightSeen = null;

    // المحطات
    if (S.target) {
      const d = Math.hypot(S.target.x - car.x, S.target.y - car.y);
      if (d < CFG.pickupR && S.phase === 'pickup') {
        S.phase = 'walk';
        S.walk = { x: car.x, y: car.y, face: car.a };
        car.v = 0;
        flash(TXT.walkHint, true); sfxPickup();
        syncHud();
      } else if (d < 34 && S.phase === 'drop') {
        S.orders += 1;
        // الانجراف في الطريق بيدفع وقت زيادة، فوق مكافأة التسليم
        const drifted = (S.driftMs || 0) >= CFG.driftRewardMin;
        // وقفة دقيقة: تدخل الحلقة وانت بطيء = وقت زيادة، دخول بسرعة = المكافأة الأساسية بس
        const precise = Math.abs(car.v) <= 90;
        const bonus = Math.round(CFG.bonusMs * (S.urgent ? 1 + CFG.urgentBonus : 1)) + (drifted ? CFG.driftBonusMs : 0) + (precise ? 1000 : 0);
        S.left = Math.min(CFG.shiftMs + 40000, S.left + bonus);
        S.driftMs = 0;
        flash(drifted ? TXT.driftWin : precise ? 'وقفة دقيقة +١ ثانية' : TXT.delivered, true); sfxDrop(); buzz(22);
        spawnParts(car.x, car.y, 14, 'rgba(255,217,122,.95)', 80);
        pulse('.dv-chip.prog b');
        if (S.orders >= CFG.ordersPerShift) { finish(); return; }
        S.phase = 'pickup';
        nextPickup();
        syncHud();
      }
    }
  }

  function openRevive() {
    if (S.revives >= CFG.maxRevives) { finish(); return; }
    S.paused = true;
    const box = h('div', { class: 'dv-revive' }, [
      h('div', { class: 'dv-card' }, [
        h('h3', { text: TXT.reviveTitle, style: 'margin:0' }),
        h('p', { class: 'dv-sub', text: TXT.reviveBody }),
        h('div', { class: 'dv-row' }, [h('span', { text: TXT.reviveLeft }), h('i', {}, [num((CFG.maxRevives - S.revives) + ' / ' + CFG.maxRevives)])]),
        h('button', { class: 'dv-big', type: 'button', text: TXT.reviveYes + ' (' + CFG.reviveCost + ')', onclick: () => {
          S.revives += 1;
          S.safety = 60;
          S.paused = false;
          S.car.v = 0;
          const sp = nearestSpot(S.car.x, S.car.y);
          S.car.x = sp.x; S.car.y = sp.y;
          box.remove();
          chord([520, 700, 900], 70); buzz(30);
          flash(TXT.reviveYes, true);
          syncHud();
        } }),
        h('button', { class: 'dv-big ghost', type: 'button', text: TXT.reviveNo, onclick: () => { box.remove(); S.paused = false; finish(); } }),
      ]),
    ]);
    root.appendChild(box);
    sfxCrash(0.9);
  }

  // ---------- رسم 2D (خطة احتياطية لو الـ3D مش متاح) ----------
  function draw(now) {
    if (!cv || !cx || !world || !S.car) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth, hh = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr); }
    const Z = CFG.zoom;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, w, hh);
    const focus = S.phase === 'walk' && S.walk ? S.walk : S.car;
    const sx = S.shake > 0 && !reduce() ? (Math.random() - 0.5) * S.shake : 0;
    const sy = S.shake > 0 && !reduce() ? (Math.random() - 0.5) * S.shake : 0;
    cx.scale(Z, Z);
    const vw = w / Z, vh = hh / Z;
    const camX = focus.x - vw / 2 + sx, camY = focus.y - vh / 2 + sy;
    // أرضية خضرا، وبعدها الأرصفة، وبعدها الأسفلت — عشان الشارع يبان شارع
    cx.fillStyle = '#22331f'; cx.fillRect(0, 0, vw, vh);
    for (const r of world.roads) {
      cx.fillStyle = '#8b8f93';
      cx.fillRect(r - CFG.road / 2 - 6 - camX, -camY, CFG.road + 12, CFG.world);
      cx.fillRect(-camX, r - CFG.road / 2 - 6 - camY, CFG.world, CFG.road + 12);
    }
    for (const r of world.roads) {
      cx.fillStyle = '#2b3341';
      cx.fillRect(r - CFG.road / 2 - camX, -camY, CFG.road, CFG.world);
      cx.fillRect(-camX, r - CFG.road / 2 - camY, CFG.world, CFG.road);
    }
    cx.strokeStyle = 'rgba(255,255,255,.55)'; cx.lineWidth = 2.4; cx.setLineDash([16, 14]);
    for (const r of world.roads) {
      cx.beginPath(); cx.moveTo(r - camX, -camY); cx.lineTo(r - camX, CFG.world - camY); cx.stroke();
      cx.beginPath(); cx.moveTo(-camX, r - camY); cx.lineTo(CFG.world - camX, r - camY); cx.stroke();
    }
    cx.setLineDash([]);
    // مباني
    for (const b of world.buildings) {
      const bx = b.x - camX, by = b.y - camY;
      if (bx > vw || by > vh || bx + b.w < 0 || by + b.h < 0) continue;
      const face = b.tone < 0.34 ? '#6f6a63' : b.tone < 0.67 ? '#7b6f66' : '#6a7482';
      cx.fillStyle = face; cx.fillRect(bx, by, b.w, b.h);
      cx.strokeStyle = 'rgba(12,16,22,.55)'; cx.lineWidth = 2; cx.strokeRect(bx, by, b.w, b.h);
      // شبابيك مكررة: صفوف وأعمدة، والقزاز لامع شوية
      cx.fillStyle = 'rgba(150,196,225,.85)';
      const stepX = 20, stepY = 18;
      for (let x = bx + 7; x < bx + b.w - 9; x += stepX) {
        for (let y = by + 7; y < by + b.h - 9; y += stepY) cx.fillRect(x, y, 9, 7);
      }
      // باب على الضلع القبلي
      cx.fillStyle = 'rgba(30,24,20,.9)';
      cx.fillRect(bx + b.w / 2 - 6, by + b.h - 3, 12, 3);
    }
    // إشارات
    for (const l of world.lights) {
      const green = lightState(l, now) === 'ns';
      cx.beginPath(); cx.arc(l.x - camX, l.y - camY, 9, 0, 7);
      cx.fillStyle = green ? 'rgba(99,224,122,.9)' : 'rgba(255,90,90,.9)'; cx.fill();
      cx.strokeStyle = 'rgba(8,12,18,.8)'; cx.lineWidth = 2; cx.stroke();
    }
    // جزيئات
    for (const p of parts) { cx.globalAlpha = Math.max(0, p.life / p.max); cx.fillStyle = p.c; cx.beginPath(); cx.arc(p.x - camX, p.y - camY, p.s, 0, 7); cx.fill(); }
    cx.globalAlpha = 1;
    // الهدف
    if (S.target) {
      const col = S.target.kind === 'pickup' ? '#ffd166' : '#8be08b';
      const pulseR = 16 + Math.sin(now / 260) * 3;
      cx.beginPath(); cx.arc(S.target.x - camX, S.target.y - camY, pulseR, 0, 7);
      cx.strokeStyle = col; cx.lineWidth = 3; cx.stroke();
      cx.beginPath(); cx.arc(S.target.x - camX, S.target.y - camY, 5, 0, 7); cx.fillStyle = col; cx.fill();
    }
    // العربية أو الماشي
    if (S.phase === 'walk' && S.walk) {
      cx.save(); cx.translate(S.walk.x - camX, S.walk.y - camY); cx.rotate((S.walk.face || 0) + Math.PI / 2);
      cx.fillStyle = '#e8eef7'; cx.beginPath(); cx.arc(0, 0, 6, 0, 7); cx.fill();
      cx.restore();
    } else {
      const car = S.car;
      cx.save(); cx.translate(car.x - camX, car.y - camY); cx.rotate(car.a + Math.PI / 2);
      cx.fillStyle = 'rgba(0,0,0,.4)'; cx.fillRect(-13, -19, 26, 40);
      // كاوتش أربعة
      cx.fillStyle = '#14181e';
      cx.fillRect(-14, -15, 4, 9); cx.fillRect(10, -15, 4, 9);
      cx.fillRect(-14, 5, 4, 9); cx.fillRect(10, 5, 4, 9);
      // جسم بلون حقيقي + خط جانبي
      cx.fillStyle = '#e0563f';
      cx.beginPath(); cx.roundRect ? cx.roundRect(-12, -19, 24, 38, 6) : cx.rect(-12, -19, 24, 38); cx.fill();
      cx.fillStyle = 'rgba(255,255,255,.22)'; cx.fillRect(-12, 2, 24, 3);
      // شبابيك: قدام وورا
      cx.fillStyle = 'rgba(24,32,44,.85)';
      cx.fillRect(-8, -14, 16, 8);
      cx.fillRect(-8, 8, 16, 6);
      // فوانيس قدام (أبيض) وورا (أحمر)
      cx.fillStyle = '#fff3c4'; cx.fillRect(-9, -21, 6, 3); cx.fillRect(3, -21, 6, 3);
      cx.fillStyle = '#ff5b4a'; cx.fillRect(-9, 18, 6, 3); cx.fillRect(3, 18, 6, 3);
      cx.restore();
    }
    drawMap();
  }

  function drawMap() {
    if (!mapCv || !mapCx || !world) return;
    const s = mapCv.width / CFG.world;
    mapCx.clearRect(0, 0, mapCv.width, mapCv.height);
    mapCx.fillStyle = 'rgba(20,28,40,.9)'; mapCx.fillRect(0, 0, mapCv.width, mapCv.height);
    mapCx.strokeStyle = 'rgba(150,170,200,.35)'; mapCx.lineWidth = 1;
    for (const r of world.roads) {
      mapCx.beginPath(); mapCx.moveTo(r * s, 0); mapCx.lineTo(r * s, mapCv.height); mapCx.stroke();
      mapCx.beginPath(); mapCx.moveTo(0, r * s); mapCx.lineTo(mapCv.width, r * s); mapCx.stroke();
    }
    if (S.target) {
      mapCx.fillStyle = S.target.kind === 'pickup' ? '#ffd166' : '#8be08b';
      mapCx.beginPath(); mapCx.arc(S.target.x * s, S.target.y * s, 3, 0, 7); mapCx.fill();
    }
    const f = S.phase === 'walk' && S.walk ? S.walk : S.car;
    if (f) { mapCx.fillStyle = '#4ea3ff'; mapCx.beginPath(); mapCx.arc(f.x * s, f.y * s, 3.4, 0, 7); mapCx.fill(); }
  }

  // ---------- الحلقة والـHUD ----------
  // عدّاد إطارات صغير للقياس: بيظهر بس لما العنوان فيه fps=1، ومابيتكتبش فوق قراءة الـ3D.
  const SHOW_FPS = /(?:^|[?&])fps=1(?:&|$)/.test(location.search || '');
  function loop(ts) {
    if (S.screen !== 'play') { S.raf = 0; return; }
    if (SHOW_FPS) {
      S.frames = (S.frames || 0) + 1;
      if (!S.fpsAt) S.fpsAt = ts;
      if (ts - S.fpsAt >= 500) {
        S.fps = Math.round((S.frames * 1000) / (ts - S.fpsAt));
        S.frames = 0; S.fpsAt = ts;
        if (!st3d) { const b = $('.dv-fps'); if (b) b.textContent = S.fps + ' ' + TXT.fps; }
      }
    }
    const elapsed = Math.max(0, (ts - (S.last || ts)) / 1000);
    S.last = ts;
    if (!S.paused && !S.over) {
      S.left -= elapsed * 1000;
      if (S.left <= 0) { S.left = 0; finish(); return; }
      // آخر ١٠ ثواني: تكة كل ثانية، وحادة في آخر ٣ — نفس عائلة الصوت، معنى واضح
      const secLeft = Math.ceil(S.left / 1000);
      if (secLeft <= 10 && secLeft !== S.lastTickSec) {
        S.lastTickSec = secLeft;
        if (secLeft > 0) sfxTick(secLeft <= 3);
      }
      for (let left = Math.min(0.25, elapsed); left > 0 && S.screen === 'play' && !S.paused && !S.over;) {
        const dt = Math.min(0.025, left); left -= dt; step(dt, ts);
      }
      for (const p of parts) { p.life -= elapsed; p.x += p.vx * elapsed; p.y += p.vy * elapsed; p.vx *= 0.9; p.vy *= 0.9; }
      if (parts.length > 140) parts = parts.slice(-140);
      parts = parts.filter((p) => p.life > 0);
    }
    if (S.screen !== 'play') return;
    if (st3d) {
      const states = [];
      for (const l of world.lights) states.push(lightState(l, ts) === myAxis(S.car) ? 1 : 0);
      st3d.update(S.car, S.target, {
        crash: Date.now() - (S.crashAt || 0) < 250,
        lights: states,
        ped: S.phase === 'walk' ? S.walk : null,
      }, ts);
    }
    else draw(ts);
    updateArrow(); syncHud();
    engineSet(S.speed, !S.paused && Math.abs(S.car.v) > 4);
    S.raf = requestAnimationFrame(loop);
  }

  function syncHud() {
    const secs = Math.max(0, Math.ceil(S.left / 1000));
    const t = $('.dv-t');
    if (t) t.textContent = String(secs);
    const o = $('.dv-o');
    if (o) o.textContent = S.orders + ' / ' + CFG.ordersPerShift;
    const s = $('.dv-s');
    if (s) s.textContent = String(Math.round(S.safety));
    const v = $('.dv-v');
    if (v) v.textContent = String(Math.round(S.speed));
    const chips = root ? root.querySelectorAll('.dv-pip') : [];
    for (let i = 0; i < chips.length; i++) chips[i].classList.toggle('on', i < S.orders);
    const clock = $('.dv-chip.time');
    if (clock) clock.classList.toggle('warn', secs <= 15);
    const sp = $('.dv-chip.spd');
    if (sp) {
      sp.classList.toggle('warn', S.speed > CFG.speedLimit + CFG.limitGrace);
      sp.classList.toggle('band-calm', S.speed < 20);
      sp.classList.toggle('band-normal', S.speed >= 20 && S.speed <= CFG.speedLimit + CFG.limitGrace);
      sp.classList.toggle('band-burst', S.speed > CFG.speedLimit + CFG.limitGrace);
    }
    // ودجت الإشارة
    const light = $('.dv-light');
    if (light && world && S.car) {
      const l = lightAt(S.car.x, S.car.y);
      const green = l ? lightState(l, performance.now()) === myAxis(S.car) : true;
      const near = !!l;
      light.style.opacity = near ? '1' : '.45';
      const lamps = light.querySelectorAll('.dv-lamp');
      if (lamps[0]) lamps[0].classList.toggle('on', near && !green);
      if (lamps[1]) lamps[1].classList.remove('on');
      if (lamps[2]) lamps[2].classList.toggle('on', !near || green);
    }
  }

  function updateArrow() {
    const a = $('.dv-arrow');
    if (!a || !S.target) return;
    const from = S.phase === 'walk' && S.walk ? S.walk : S.car;
    const ang = Math.atan2(S.target.y - from.y, S.target.x - from.x) - (S.phase === 'walk' && S.walk ? (S.walk.face || 0) : S.car.a);
    const ico = a.querySelector('.dv-arrow-ico');
    if (ico) ico.style.transform = 'rotate(' + (ang * 180 / Math.PI) + 'deg)';
    const lab = a.querySelector('span');
    const d = Math.round(Math.hypot(S.target.x - from.x, S.target.y - from.y) / 10);
    const label = S.phase === 'walk' ? TXT.walk : S.phase === 'pickup' ? TXT.pickup : TXT.drop;
    // المسافة والزمن المتوقع قبل ما تقرر، ومعاه نوع المسار (قريب/متوسط/بعيد) والطلب المستعجل
    const units = Math.hypot(S.target.x - from.x, S.target.y - from.y);
    const eta = Math.max(1, Math.round(units / CFG.etaSpeed));
    const tier = units < CFG.ladder[0] ? 'قريب' : units < CFG.ladder[1] ? 'متوسط' : 'بعيد';
    if (lab) lab.textContent = label + ' · ' + d + 'م · ' + eta + 'ث · ' + tier + (S.urgent && S.phase === 'pickup' ? ' · ' + TXT.urgent : '');
  }

  // ---------- التعليم المصوّر ----------
  const ILLUS = {
    joy: '<svg viewBox="0 0 54 40" aria-hidden="true"><circle cx="22" cy="20" r="16" fill="rgba(255,255,255,.1)" stroke="#8be08b" stroke-width="2"/><circle cx="22" cy="20" r="7" fill="#e8eef7"/><path d="M8 20h6M30 20h6" stroke="#8be08b" stroke-width="2" stroke-linecap="round"/><path d="M44 12v16" stroke="rgba(255,255,255,.35)" stroke-width="2"/></svg>',
    pedals: '<svg viewBox="0 0 54 40" aria-hidden="true"><rect x="6" y="12" width="16" height="22" rx="5" fill="rgba(255,255,255,.1)" stroke="rgba(255,255,255,.4)" stroke-width="2"/><rect x="30" y="6" width="18" height="28" rx="6" fill="rgba(139,224,139,.3)" stroke="#8be08b" stroke-width="2"/><path d="M33 34l12-12" stroke="#8be08b" stroke-width="2" stroke-linecap="round"/></svg>',
    light: '<svg viewBox="0 0 54 40" aria-hidden="true"><rect x="20" y="3" width="14" height="34" rx="6" fill="rgba(255,255,255,.08)" stroke="rgba(255,255,255,.35)" stroke-width="2"/><circle cx="27" cy="11" r="3.6" fill="#ff5a5a"/><circle cx="27" cy="20" r="3.6" fill="rgba(255,255,255,.22)"/><circle cx="27" cy="29" r="3.6" fill="rgba(99,224,122,.85)"/><path d="M38 20h10" stroke="#8be08b" stroke-width="2" stroke-linecap="round"/></svg>',
  };

  function showTut(force) {
    const old = $('.dv-ov');
    if (old) old.remove();
    const box = h('div', { class: 'dv-ov' }, [
      h('div', { class: 'dv-card' }, [
        h('h3', { text: TXT.tutTitle, style: 'margin:0' }),
        h('div', { class: 'dv-illus' }, [
          h('div', { class: 'dv-il' }, [h('span', { html: ILLUS.joy }), h('p', { text: TXT.tut1 })]),
          h('div', { class: 'dv-il' }, [h('span', { html: ILLUS.pedals }), h('p', { text: TXT.tut2 })]),
          h('div', { class: 'dv-il' }, [h('span', { html: ILLUS.light }), h('p', { text: TXT.tut3 })]),
        ]),
        h('button', { class: 'dv-big', type: 'button', text: TXT.ok, onclick: () => {
          S.tut = true; try { localStorage.setItem('wasla.delivery.tut', '1'); } catch (e) {}
          box.remove(); beep(680, 90, 'sine', 0.05);
        } }),
      ]),
    ]);
    root.appendChild(box);
  }

  // ---------- الشاشات ----------
  function screenMenu() {
    stop3d(); engineStop();
    S.screen = 'menu'; S.over = false; S.paused = false;
    root.classList.remove('dv-play');
    keys = {}; steer = gas = brake = 0; joy = { x: 0, y: 0 };
    cancelAnimationFrame(S.raf); S.raf = 0;
    root.replaceChildren(
      h('div', { class: 'dv-top' }, [
        h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.sound, html: SPK(S.sound), onclick: () => { S.sound = !S.sound; try { localStorage.setItem('wasla.delivery.sound', S.sound ? 'on' : 'off'); } catch (e) {} screenMenu(); } }),
        h('div', { class: 'dv-title', text: TXT.title }),
        h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.back, text: '›', onclick: close }),
      ]),
      h('div', { class: 'dv-body' }, [
        h('div', { class: 'dv-card' }, [
          h('p', { class: 'dv-sub', text: TXT.sub }),
          h('button', { class: 'dv-big', type: 'button', text: TXT.play, onclick: () => { sfxUi(); startRound(); } }),
          h('button', { class: 'dv-big ghost', type: 'button', text: TXT.how, onclick: () => { sfxUi(); showTut(true); } }),
        ]),
        h('div', { class: 'dv-card' }, [
          h('div', { class: 'dv-row' }, [h('span', { text: TXT.best }), h('i', { id: 'dvBest' }, [num(S.best)])]),
          h('div', { class: 'dv-row', id: 'dvShiftsRow', style: 'display:none' }, [h('span', { text: TXT.shifts }), h('i', { id: 'dvShifts', text: '0' })]),
          h('div', { class: 'dv-row' }, [h('span', { text: TXT.wallet }), h('i', { id: 'dvWallet', text: '—' })]),
        ]),
        h('div', { class: 'dv-card' }, [
          h('h3', { text: TXT.rules, style: 'margin:0;font-size:15px' }),
          h('p', { class: 'dv-sub', text: TXT.r1 }),
          h('p', { class: 'dv-sub', text: TXT.r2 }),
          h('p', { class: 'dv-sub', text: TXT.r3 }),
        ]),
        h('div', { class: 'dv-card', id: 'dvBoardCard' }, []),
      ])
    );
    openBoard(); loadWallet(); loadProgress();
    if (!S.tut) showTut(false);
  }

  // التقدّم بييجي من السيرفر: أفضل نتيجة وعدد الشيفتات بتفضل موجودة على أي جهاز.
  async function loadProgress() {
    try {
      const r = await fetch('/api/games/delivery/progress', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      const j = await r.json();
      if (!j || !j.ok) return;
      if (Number(j.best) > S.best) {
        S.best = Number(j.best) || 0;
        try { localStorage.setItem('wasla.delivery.best', String(S.best)); } catch (e) {}
        const b = $('#dvBest'); if (b) b.replaceChildren(num(S.best));
      }
      const row = $('#dvShiftsRow'), n = $('#dvShifts');
      if (row && n && Number(j.shifts) > 0) { n.textContent = num(j.shifts); row.style.display = ''; }
    } catch (e) { /* من غير نت بنفضل على أفضل نتيجة محفوظة في المتصفح */ }
  }

  async function loadWallet() {
    const tag = $('#dvWallet');
    if (!tag) return;
    try {
      const r = await fetch('/api/games/wallet', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      const j = await r.json();
      if (j && j.ok) tag.textContent = j.coins + ' عملة · ليفل ' + j.level;
    } catch (e) { tag.textContent = '—'; }
  }

  function holdBtn(label, cls, onChange) {
    const pointers = new Set();
    return h('button', { class: 'dv-pedal ' + cls, type: 'button', 'aria-label': label, text: label,
      onpointerdown: (ev) => { ev.preventDefault(); try { ev.currentTarget.setPointerCapture(ev.pointerId); } catch (e) {} pointers.add(ev.pointerId); ev.currentTarget.classList.add('on'); onChange(true); },
      onpointerup: (ev) => { pointers.delete(ev.pointerId); if (!pointers.size) { ev.currentTarget.classList.remove('on'); onChange(false); } },
      onpointercancel: (ev) => { pointers.delete(ev.pointerId); if (!pointers.size) { ev.currentTarget.classList.remove('on'); onChange(false); } },
      onlostpointercapture: (ev) => { pointers.delete(ev.pointerId); if (!pointers.size) { ev.currentTarget.classList.remove('on'); onChange(false); } },
    });
  }

  function buildJoystick() {
    const knob = h('div', { class: 'dv-joy-knob' });
    const base = h('div', { class: 'dv-joy', 'aria-label': TXT.left }, [knob]);
    let pid = null;
    const set = (ev) => {
      const r = base.getBoundingClientRect();
      const cx0 = r.left + r.width / 2, cy0 = r.top + r.height / 2;
      let dx = (ev.clientX - cx0) / (r.width / 2), dy = (ev.clientY - cy0) / (r.height / 2);
      const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      joy = { x: dx, y: dy };
      knob.style.transform = 'translate(' + (dx * r.width * 0.3) + 'px,' + (dy * r.height * 0.3) + 'px)';
    };
    base.addEventListener('pointerdown', (ev) => { pid = ev.pointerId; base.classList.add('active'); try { base.setPointerCapture(pid); } catch (e) {} set(ev); });
    base.addEventListener('pointermove', (ev) => { if (ev.pointerId === pid) set(ev); });
    const end = () => { pid = null; joy = { x: 0, y: 0 }; knob.style.transform = ''; base.classList.remove('active'); };
    base.addEventListener('pointerup', end);
    base.addEventListener('pointercancel', end);
    base.addEventListener('lostpointercapture', end);
    return base;
  }

  function startRound() {
    const ov = $('.dv-ov'); if (ov) ov.remove();
    S.screen = 'play'; S.over = false; S.paused = false;
    S.roundId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    S.rand = seedFrom(S.roundId);
    root.classList.add('dv-play');
    keys = {}; steer = gas = brake = 0; joy = { x: 0, y: 0 }; parts = [];
    S.startedAt = Date.now();
    S.orders = 0; S.safety = 100; S.crashes = 0; S.violations = 0; S.revives = 0;
    S.left = CFG.shiftMs; S.phase = 'pickup'; S.hot = 0; S.speed = 0; S.lightSeen = null;
    S.last = performance.now();
    world = buildWorld();
    const start = world.spots[Math.floor(world.spots.length / 2)];
    S.car = { x: start.x, y: start.y, a: -Math.PI / 2, v: 0 };
    world.pickup = null;
    nextPickup();
    mapCv = h('canvas', { class: 'dv-map', width: '64', height: '64', 'aria-hidden': 'true' });
    mapCx = mapCv.getContext('2d');
    root.replaceChildren(
      h('div', { class: 'dv-hud' }, [
        h('div', { class: 'dv-hudrow' }, [
          h('div', { class: 'dv-chip time' }, [h('b', { class: 'dv-t', dir: 'ltr', text: '120' }), h('span', { text: 'ث' })]),
          h('div', { class: 'dv-chip spd' }, [h('b', { class: 'dv-v', dir: 'ltr', text: '0' }), h('span', { text: TXT.kmh })]),
          h('div', { class: 'dv-spacer' }),
          h('div', { class: 'dv-chip' }, [h('b', { class: 'dv-s', dir: 'ltr', text: '100' }), h('span', { text: '%' })]),
          h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.sound, html: SPK(S.sound), onclick: () => { S.sound = !S.sound; try { localStorage.setItem('wasla.delivery.sound', S.sound ? 'on' : 'off'); } catch (e) {} const b = root.querySelector('.dv-hud .dv-ico-btn'); if (b) b.innerHTML = SPK(S.sound); if (!S.sound) engineStop(); else engineStart(); } }),
          h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.stop, text: '■', onclick: () => { finish(); } }),
          h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.menu, text: '✕', onclick: () => { cancelAnimationFrame(S.raf); S.raf = 0; screenMenu(); } }),
        ]),
        h('div', { class: 'dv-prog' }, [
          h('div', { class: 'dv-pips' }, [h('i', { class: 'dv-pip' }), h('i', { class: 'dv-pip' }), h('i', { class: 'dv-pip' })]),
          h('b', { class: 'dv-o', dir: 'ltr', text: '0 / ' + CFG.ordersPerShift }),
        ]),
      ]),
      h('div', { class: 'dv-stage' }, [
        (st3dEl = h('div', { class: 'dv-3d', 'aria-hidden': 'true' })),
        (cv = h('canvas', { class: 'dv-cv', 'aria-hidden': 'true' })),
        mapCv,
        h('div', { class: 'dv-light' }, [h('i', { class: 'dv-lamp r' }), h('i', { class: 'dv-lamp y' }), h('i', { class: 'dv-lamp g' })]),
        h('div', { class: 'dv-fps', dir: 'ltr', text: '' }),
        h('div', { class: 'dv-arrow' }, [h('span', { text: '' }), h('span', { class: 'dv-arrow-ico', html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 15-7-4-7 4z" fill="#8be08b"/></svg>' })]),
        h('div', { class: 'dv-flash' }, []),
      ]),
      h('div', { class: 'dv-ctrls' }, [
        buildJoystick(),
        h('div', { class: 'dv-pedals' }, [
          holdBtn(TXT.brake, 'brake', (on) => { brake = on ? 1 : 0; }),
          holdBtn(TXT.gas, 'gas', (on) => { gas = on ? 1 : 0; }),
        ]),
      ])
    );
    cx = cv.getContext('2d');
    syncHud();
    flash(TXT.go, true);
    engineStart();
    start3d();
    S.raf = requestAnimationFrame(loop);
  }

  // كارت شاشة برمجي (SwiftShader/llvmpipe) مش بيشيل المشهد 3D: بنروح للرسم 2D على طول
  // بدل ما نسيب اللعبة تتلخم على 5 إطارات. الأجهزة الحقيقية بتاخد الـ3D عادي.
  function softwareGL() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
      return /swiftshader|llvmpipe|software|basic render|mesa offscreen/i.test(name);
    } catch (e) { return true; }
  }

  let fpsSamples = [];
  function start3d() {
    stop3d();
    if (!st3dEl) return;
    const el = st3dEl;
    if (!S.force3d && softwareGL()) { S.err3d = 'softgl'; const b = $('.dv-fps'); if (b) b.textContent = ''; return; }
    import(new URL('scene3d.js?v=26', gameBase).href).then((m) => {
      if (S.screen !== 'play' || el !== st3dEl) return;
      try {
        st3d = m.createStreet(el, world, { reduce: reduce(), road: CFG.road, onFps: (f) => {
          const b = $('.dv-fps'); if (b) b.textContent = f + ' ' + TXT.fps;
          if (S.screen !== 'play') return;
          fpsSamples.push(f);
          // آخر خط دفاع بس: 2D بنرجع له لو الجهاز مش قادر خالص (14 إطار) أو مفيش WebGL،
          // مش عند 22 — لأن 22 كانت بتقفل الـ3D على أجهزة متوسطة المفروض تنزّل جودتها وتكمل
          if (!S.force3d && fpsSamples.length >= 4 && fpsSamples.slice(-4).every((v) => v > 0 && v < CFG.fallbackFps)) {
            fpsSamples = [];
            stop3d();
            const st = $('.dv-stage'); if (st) st.classList.remove('is3d');
          }
        } });
        const st = $('.dv-stage'); if (st) st.classList.add('is3d');
      } catch (e) { st3d = null; S.err3d = 'err1:' + ((e && e.message) || e); const b = $('.dv-fps'); if (b) b.textContent = S.err3d; }
    }).catch((e) => { S.err3d = 'err0:' + ((e && e.message) || e); });
  }

  function stop3d() {
    if (st3d) { try { st3d.dispose(); } catch (e) {} st3d = null; }
    const st = $('.dv-stage'); if (st) st.classList.remove('is3d');
  }

  // ---------- النتيجة ----------
  async function finish() {
    if (S.screen !== 'play') return;
    stop3d(); engineStop();
    cancelAnimationFrame(S.raf); S.raf = 0;
    S.screen = 'result'; S.over = true; S.paused = false;
    root.classList.remove('dv-play');
    keys = {}; steer = gas = brake = 0; joy = { x: 0, y: 0 };
    const ms = Date.now() - S.startedAt;
    const localScore = Math.max(0, S.orders * 100 + S.safety * 2 - S.violations * 5);
    if (localScore > S.best) { S.best = localScore; try { localStorage.setItem('wasla.delivery.best', String(S.best)); } catch (e) {} }
    const timeRate = S.orders >= 3 ? 3 : S.orders === 2 ? 2 : S.orders === 1 ? 1 : 0;
    const safeRate = S.safety >= 85 ? 3 : S.safety >= 65 ? 2 : S.safety >= 40 ? 1 : 0;
    const clean = S.crashes + S.violations;
    const accRate = clean === 0 ? 3 : clean <= 3 ? 2 : clean <= 7 ? 1 : 0;
    const stars = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);
    const scoreEl = h('b', { dir: 'ltr', text: '0' });
    const noteEl = h('p', { class: 'dv-note', text: '' });
    const rows = [
      h('div', { class: 'dv-row' }, [h('span', { text: TXT.orders }), h('i', {}, [num(S.orders + ' / ' + CFG.ordersPerShift)])]),
      h('div', { class: 'dv-row' }, [h('span', { text: TXT.rateTime }), h('span', { class: 'dv-stars', text: stars(timeRate) })]),
      h('div', { class: 'dv-row' }, [h('span', { text: TXT.rateSafe }), h('span', { class: 'dv-stars', text: stars(safeRate) })]),
      h('div', { class: 'dv-row' }, [h('span', { text: TXT.rateAcc }), h('span', { class: 'dv-stars', text: stars(accRate) })]),
      h('div', { class: 'dv-row' }, [h('span', { text: TXT.violations }), h('i', {}, [num(S.violations)])]),
    ];
    if (S.revives) rows.push(h('div', { class: 'dv-row' }, [h('span', { text: TXT.reviveCost }), h('i', {}, [num(S.revives * CFG.reviveCost + ' عملة')])]));
    root.replaceChildren(
      h('div', { class: 'dv-top' }, [
        h('div', { class: 'dv-title', text: TXT.over }),
        h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.menu, text: '›', onclick: screenMenu }),
      ]),
      h('div', { class: 'dv-body' }, [
        h('div', { class: 'dv-card' }, [
          h('div', { class: 'dv-row' }, [h('span', { text: TXT.score }), h('i', {}, [scoreEl])]),
          h('div', { class: 'dv-rows' }, rows),
          noteEl,
          h('button', { class: 'dv-big', type: 'button', text: TXT.again, onclick: startRound }),
          h('button', { class: 'dv-big ghost', type: 'button', text: TXT.menu, onclick: screenMenu }),
        ]),
        h('div', { class: 'dv-card' }, [
          h('div', { class: 'dv-row' }, [h('span', { text: TXT.best }), h('i', {}, [num(S.best)])]),
          h('div', { class: 'dv-row' }, [h('span', { text: TXT.wallet }), h('i', { id: 'dvWallet', text: '—' })]),
        ]),
        h('div', { class: 'dv-card', id: 'dvBoardCard' }, []),
      ])
    );
    // العدّاد بيطلع لفوق بدل ما ينط
    const t0 = performance.now(), dur = reduce() ? 0 : 700;
    const tick = (t) => {
      const p = dur ? Math.min(1, (t - t0) / dur) : 1;
      scoreEl.textContent = String(Math.round(localScore * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    sfxEnd();          // نغمة نهاية الشيفت: نفس عائلة الأصوات، أطول وأوسع من نغمة التسليم
    loadWallet(); openBoard();
    try {
      const r = await fetch('/api/games/delivery/round', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({
          roundId: S.roundId, orders: S.orders, safety: S.safety,
          crashes: Math.min(40, S.crashes), violations: Math.min(40, S.violations),
          revives: Math.min(3, S.revives), ms, finished: true,
        }),
      });
      const j = await r.json();
      if (j && j.ok && j.reward) {
        noteEl.replaceChildren(num('+' + j.reward.coins), document.createTextNode(' عملة · '), num('+' + j.reward.xp), document.createTextNode(' نقطة · ' + TXT.saved));
        loadWallet();
      }
      else if (j && j.error === 'daily_cap') noteEl.textContent = TXT.cap;
      else if (j && j.error === 'bad_duration') noteEl.textContent = TXT.short;
      else noteEl.textContent = TXT.offline;
    } catch (e) { noteEl.textContent = TXT.offline; }
    loadWallet(); openBoard();
  }

  async function openBoard() {
    const card = $('#dvBoardCard');
    if (!card) return;
    card.replaceChildren(h('p', { class: 'dv-sub', text: TXT.loading }));
    try {
      const r = await fetch('/api/games/delivery/leaderboard', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      const j = await r.json();
      const rows = (j && j.top) || [];
      const kids = [h('h3', { text: TXT.board, style: 'margin:0;font-size:16px' })];
      if (!rows.length) kids.push(h('p', { class: 'dv-sub', text: TXT.noplayers }));
      for (const row of rows) {
        kids.push(h('div', { class: 'dv-lb' + (j.me && row.username === j.me.username ? ' me' : '') }, [
          h('b', { text: String(row.rank) + '.' }),
          h('span', { class: 'dv-lbn', text: row.name || row.username }),
          h('span', { class: 'dv-lbc', text: row.gameCoins + ' عملة' }),
        ]));
      }
      if (j && j.me) kids.push(h('p', { class: 'dv-note', text: TXT.you + ': ' + j.me.coins + ' عملة · ' + j.me.xp + ' نقطة' }));
      card.replaceChildren(...kids);
    } catch (e) { card.replaceChildren(h('p', { class: 'dv-sub', text: TXT.offline })); }
  }

  // ---------- مدخلات ----------
  function onKey(e, down) {
    const k = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].indexOf(k) < 0) return;
    if (S.screen !== 'play') return;
    e.preventDefault();
    keys[k] = down;
  }
  window.addEventListener('keydown', (e) => onKey(e, true), { passive: false });
  window.addEventListener('keyup', (e) => onKey(e, false), { passive: false });
  window.addEventListener('blur', () => { keys = {}; steer = gas = brake = 0; joy = { x: 0, y: 0 }; });

  function open() {
    ensureCss();
    if (!root) {
      root = h('div', { id: 'dvRoot', role: 'dialog', 'aria-label': TXT.title });
      document.body.appendChild(root);
    }
    root.hidden = false;
    screenMenu();
  }
  function close() {
    stop3d(); engineStop(); keys = {}; joy = { x: 0, y: 0 };
    cancelAnimationFrame(S.raf); S.raf = 0;
    S.screen = 'menu';
    if (root) { root.remove(); root = null; }
  }

  window.WaslaDelivery = {
    open, close,
    // أدوات للاختبار: نحط العربية جوّه مبنى ونتأكد إنها بتطلع
    debugPlaceInBuilding: () => {
      if (!world || !S.car || !world.buildings.length) return null;
      const b = world.buildings[0];
      S.car.x = b.x + b.w / 2; S.car.y = b.y + b.h / 2; S.car.v = 0;
      S.stuckT = 0; S.stuckX = S.car.x; S.stuckY = S.car.y;
      return { x: S.car.x, y: S.car.y };
    },
    // أدوات للاختبار: نحط العربية في نقطة معينة بسرعة واتجاه محددين (سيناريو الحشر)
    debugPlaceAt: (x, y, v, a) => {
      if (!S.car) return null;
      S.car.x = x; S.car.y = y; S.car.v = v || 0;
      if (typeof a === 'number') S.car.a = a;
      S.stuckT = 0; S.stuckX = S.car.x; S.stuckY = S.car.y;
      return { x: S.car.x, y: S.car.y, v: S.car.v, a: S.car.a };
    },
    debug3d: () => ({ err: S.err3d || '', has: !!st3d, canvas: !!(st3dEl && st3dEl.querySelector('canvas')), forced: !!S.force3d }),
    // للاختبار والقياس: نمنع الرجوع للرسم 2D عشان نقدر نصوّر الـ3D ونقيس إطاراته
    debugForce3d: (on) => { S.force3d = on !== false; return S.force3d; },
    // بدء الشيفت من غير المرور على واجهة (تعليم/قائمة): بيخلي الاختبار حتمي على أي جهاز
    debugStartShift: () => {
      if (!root) return false;
      if (S.screen === 'play') return true;
      const ov = $('.dv-ov'); if (ov) ov.remove();
      startRound();
      return S.screen === 'play';
    },
    debugBuildings: () => (world ? world.buildings : []),
    state: () => ({
      screen: S.screen, orders: S.orders, safety: S.safety, crashes: S.crashes,
      violations: S.violations, revives: S.revives, left: S.left, phase: S.phase,
      speed: Math.round(S.speed), car: S.car ? { x: S.car.x, y: S.car.y, a: S.car.a, v: S.car.v } : null,
      walk: S.walk ? { x: S.walk.x, y: S.walk.y } : null,
      target: S.target ? { x: S.target.x, y: S.target.y, kind: S.target.kind } : null,
      fps3d: st3d && st3d.fps ? st3d.fps() : (S.fps || null),
      quality: st3d && st3d.quality ? st3d.quality() : null,
    }),
  };
})();
