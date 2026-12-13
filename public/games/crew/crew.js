// «رحلة وصلة» — الوضع التعاوني: طاقم واحد يطير طيارة واحدة. السيرفر هو اللي بيطير وبيحكم،
// والعميل بيرسم الحالة بس. كل الرسومات أصلية بالكود (SVG + Canvas) ومفيش أي أصول من بره.
(function () {
  'use strict';
  if (window.WaslaCrew) return;

  const TXT = {
    title: 'محاكي الطيران',
    sub: 'طاقم واحد يطير طيارة واحدة ويوصلها سالمة',
    create: 'افتح غرفة',
    joinGo: 'دخول',
    room: 'غرفة الطاقم',
    start: 'اقلع بالطيارة',
    waitHost: 'مستنيين الغالي يقلّع',
    need2: 'محتاجين لاعب تاني على الأقل',
    copy: 'انسخ الكود',
    copied: 'اتنسخ',
    crew: 'الطاقم',
    away: 'غايب',
    fuel: 'وقود',
    hull: 'هيكل',
    cabin: 'كابينة',
    time: 'الوقت',
    passengers: 'راكب',
    events: 'إنذارات شغالة',
    noEvents: 'كله تمام — مفيش إنذارات',
    solve: 'حل',
    cover: 'غطّي زميلك',
    tasks: 'مهامك',
    board: 'أحسن الطيارين',
    again: 'رحلة تانية',
    menu: 'القائمة',
    back: 'رجوع',
    win: 'هبوط آمن',
    lose: 'الرحلة فشلت',
    score: 'نقط الفريق',
    handled: 'أحداث اتحلّت',
    failed: 'أحداث فاتت',
    saved: 'النتيجة اتحفظت',
    rules: 'قواعد الرحلة',
    r1: 'الطيارة ماشية لوحدها ٥ دقايق — إنت والطاقم بتحلّوا الإنذارات قبل ما وقتها يخلص',
    r2: 'كل إنذار له مسؤول: قائد للطقس والمطبّات، فني للأعطال والوقود، مضيف للركاب',
    r3: 'أي حد يقدر يغطي زميله، بس الطيارة بتاخد ضرر — الأفضل كل واحد في شغله',
    howTitle: 'إزاي نطير؟',
    how1: '١. افتح غرفة وابعت الكود لصحابك (٢–٤ لاعبين)',
    how2: '٢. كل واحد ياخد دوره: قائد، فني، مضيف',
    how3: '٣. أول ما تقلعوا، اضغط «حل» على الإنذار اللي من دورك قبل العداد ما يخلص',
    ok: 'فهمت',
    sound: 'الصوت',
    sec: 'ث',
    lobbyHint: 'الغرفة بتتقفل أول ما تقلعوا',
    yourRole: 'دورك',
    host: 'الغالي',
    cd: 'استنى',
    done: 'خلصت',
    noPlayers: 'مفيش حد طار لسه — كن الأول',
    lampEngine: 'محرك',
    lampFuel: 'وقود',
    lampCabin: 'ركاب',
    lampWeather: 'طقس',
    speed: 'سرعة',
    alt: 'ارتفاع',
    route: 'مسار الرحلة',
    now: 'دلوقتي',
    arrival: 'الوصول',
    pState: 'الطيارة',
    pSat: 'الركاب',
    hold: 'اضغط باستمرار',
    goTo: 'روح للمكان',
    needExt: 'خد الطفاية من خزانة الأدوات الأول',
    lives: 'أرواح',
    walkHint: 'جويستيك تحت الشمال — امشي في الممر',
  };

  const ROLE_LABEL = { captain: 'قائد', engineer: 'فني', attendant: 'مضيف', copilot: 'مساعد' };
  const TASKS = {
    repair: { label: 'إصلاح', role: 'engineer', icon: 'wrench' },
    refuel: { label: 'وقود', role: 'engineer', icon: 'can' },
    snack: { label: 'خدمة', role: 'attendant', icon: 'tray' },
    trim: { label: 'توفير وقود', role: 'captain', icon: 'wing' },
  };
  const EVENT_ICON = {
    fuel_leak: 'can', engine_fire: 'fire', weather: 'cloud', turbulence: 'wave',
    hungry: 'tray', unruly: 'person', bird: 'bird', power: 'bolt', fall: 'chute',
  };
  // نص قصير للأحداث: الشيب والكارت سطر واحد ما ينفعش فيه جملة طويلة
  const SHORT_LABEL = {
    fall: 'سقوط راكب', engine_fire: 'حريق محرك', fuel_leak: 'تسريب وقود', power: 'انقطاع الطاقة',
    turbulence: 'مطبات هوائية', weather: 'جبهة هواء', bird: 'سرب طيور', hungry: 'راكب جعان', unruly: 'راكب مش متعاون',
  };
  const EVENT_LAMP = {
    fuel_leak: 'lampFuel', engine_fire: 'lampEngine', weather: 'lampWeather',
    turbulence: 'lampWeather', hungry: 'lampCabin', unruly: 'lampCabin', bird: 'lampEngine',
  };

  const ICON = {
    can: '<path d="M6 8h9v11H6z" fill="currentColor" opacity=".9"/><path d="M8 8V5h5v3" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M17 10h2v6h-2" stroke="currentColor" stroke-width="1.6" fill="none"/>',
    fire: '<path d="M12 3c4 4 6 6 6 9a6 6 0 1 1-12 0c0-2 1-3 3-5 0 2 1 3 2 3 0-3 0-5 1-7z" fill="currentColor"/>',
    cloud: '<path d="M7 17h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.6-1.4A3.4 3.4 0 0 0 7 17z" fill="currentColor"/><path d="M12 13l-2 4h3l-1 3" stroke="#0b1017" stroke-width="1.6" fill="none"/>',
    wave: '<path d="M3 10c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    bolt: '<path d="M13 2L5 14h5l-1 8 8-12h-5l1-8z" fill="currentColor"/>',
    tray: '<path d="M4 14h16v3H4z" fill="currentColor"/><circle cx="12" cy="8" r="3" fill="currentColor" opacity=".8"/>',
    person: '<circle cx="12" cy="8" r="3.4" fill="currentColor"/><path d="M5 20c0-4 3.2-6.4 7-6.4S19 16 19 20z" fill="currentColor"/>',
    bird: '<path d="M3 12c4-4 6 0 9 0s5-4 9 0c-3 3-5 2-9 2s-6 1-9-2z" fill="currentColor"/>',
    wrench: '<path d="M15 4a4.5 4.5 0 0 0-4.2 6.1L4 17l3 3 6.9-6.8A4.5 4.5 0 1 0 15 4z" fill="currentColor"/>',
    wing: '<path d="M3 15l18-6-6 12-3-5-9-1z" fill="currentColor"/>',
    plane: '<path d="M2 13l20-7-7 20-3-8-10-5z" fill="currentColor"/>',
    back: '&#8592;',
    hand: '<path d="M9 11V5.5a1.6 1.6 0 0 1 3.2 0V11m0-1.4a1.5 1.5 0 0 1 3 0V11m0-.6a1.5 1.5 0 0 1 3 0v4.2A6 6 0 0 1 12 21h-1a6 6 0 0 1-6-6v-2.4a1.6 1.6 0 0 1 3.2 0" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
    spray: '<path d="M9 8h5v13H9z" fill="currentColor"/><path d="M10.5 8V5h2v3" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M14 5h4M14 8h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M6 12c-1.6 1.4-2 3-2 5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    run: '<circle cx="14" cy="5" r="2" fill="currentColor"/><path d="M11 21l2.5-5-2.5-3 1-5 3.5 3 2.5 1" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 12l3-1M7 19l3-3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    chute: '<path d="M3 11a9 9 0 0 1 18 0z" fill="currentColor"/><path d="M12 11v8" stroke="currentColor" stroke-width="1.6"/><path d="M8 19h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    bell: '<path d="M12 3a5 5 0 0 0-5 5v4l-2 3h14l-2-3V8a5 5 0 0 0-5-5z" fill="currentColor"/><path d="M10 18a2 2 0 0 0 4 0" stroke="currentColor" stroke-width="1.8" fill="none"/>',
  };

  const S = {
    screen: 'menu', sound: true, tut: false, code: '', view: null, me: null,
    poll: 0, busy: false, err: '', copied: false, best: 0,
    evSeen: {}, scene: null, sceneHost: null, sceneLoading: false,
  };
  try { S.sound = localStorage.getItem('wasla.crew.sound') !== 'off'; } catch (e) { S.sound = true; }
  try { S.tut = localStorage.getItem('wasla.crew.tut') === '1'; } catch (e) { S.tut = false; }
  try { S.best = Number(localStorage.getItem('wasla.crew.best') || 0) || 0; } catch (e) { S.best = 0; }

  let root = null, ac = null, boardEl = null;
  const $ = (s) => (root ? root.querySelector(s) : null);
  const reduce = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function num(v) { const s = document.createElement('span'); s.dir = 'ltr'; s.style.unicodeBidi = 'isolate'; s.textContent = String(v); return s; }
  function h(tag, props, kids) {
    const n = document.createElement(tag);
    if (props) for (const k of Object.keys(props)) {
      if (k === 'class') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else if (k === 'html') n.innerHTML = props[k];
      else if (k === 'style') n.setAttribute('style', props[k]);
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), props[k]);
      else if (props[k] !== null && props[k] !== undefined) n.setAttribute(k, props[k]);
    }
    for (const c of (kids || [])) if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  }
  const svg = (name, size, color) => '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:' + (size || 18) + 'px;height:' + (size || 18) + 'px;display:block;color:' + (color || 'currentColor') + '">' + (ICON[name] || '') + '</svg>';
  const SPK = (on) => on
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';

  // ---- أصوات الركاب: ١٠ سطور قصيرة بصوت صاحب الحساب، واحد عشوائي كل ٨–١٥ ثانية ----
  const PAX_N = 10;
  let paxT = 0, paxLast = -1;
  function stopPax() { if (paxT) { clearTimeout(paxT); paxT = 0; } }
  function startPax() {
    stopPax();
    const tick = () => {
      paxT = 0;
      if (!root || S.screen !== 'flight') return;
      if (S.sound) {
        let i = Math.floor(Math.random() * PAX_N);
        if (i === paxLast) i = (i + 1 + Math.floor(Math.random() * (PAX_N - 1))) % PAX_N;
        paxLast = i;
        try {
          const a = new Audio('/games/crew/audio/pax/pax-' + String(i + 1).padStart(2, '0') + '.mp3');
          a.volume = 0.32;
          a.play().catch(() => {});
        } catch (e) { /* الصوت مش متاح */ }
      }
      paxT = setTimeout(tick, 8000 + Math.random() * 7000);
    };
    paxT = setTimeout(tick, 3500 + Math.random() * 4000);
  }

  function beep(freq, ms, type) {
    if (!S.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = 0.05; o.connect(g); g.connect(ac.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + ms / 1000);
      o.stop(ac.currentTime + ms / 1000);
    } catch (e) { /* الصوت مش أساسي */ }
  }

  const CSS = `
  #crRoot{position:fixed;inset:0;z-index:9998;background:radial-gradient(120% 80% at 50% 0%,#132033 0%,#0a0f16 60%,#070b11 100%);color:#e9eef5;display:flex;flex-direction:column;font-family:inherit;overflow:hidden}
  #crRoot *{box-sizing:border-box}
  .cr-top{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;gap:8px}
  .cr-title{font-size:17px;font-weight:900;letter-spacing:.2px;display:flex;align-items:center;gap:7px}
  .cr-ico{width:38px;height:38px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:linear-gradient(180deg,rgba(255,255,255,.1),rgba(255,255,255,.04));color:#e9eef5;display:grid;place-items:center;font-size:18px}
  .cr-body{flex:1;overflow-y:auto;padding:0 10px 16px;display:flex;flex-direction:column;gap:9px}
  .cr-card{background:linear-gradient(180deg,#16202d,#111a24);border:1px solid rgba(255,255,255,.09);border-radius:16px;padding:11px;display:flex;flex-direction:column;gap:9px;box-shadow:0 8px 20px rgba(0,0,0,.28)}
  .cr-h{font-size:14.5px;font-weight:900;margin:0;display:flex;align-items:center;gap:6px}
  .cr-sub{font-size:12.5px;color:#9fb0c4;margin:0;line-height:1.65}
  .cr-big{width:100%;border:0;border-radius:14px;padding:14px;font-size:16px;font-weight:900;background:linear-gradient(180deg,#4ee087,#2fbf6b);color:#06170d;font-family:inherit;box-shadow:0 6px 16px rgba(60,200,120,.28)}
  .cr-big.ghost{background:linear-gradient(180deg,rgba(255,255,255,.1),rgba(255,255,255,.04));color:#e9eef5;border:1px solid rgba(255,255,255,.14);box-shadow:none}
  .cr-big:disabled{opacity:.45;box-shadow:none}
  .cr-row{display:flex;align-items:center;justify-content:space-between;gap:8px;background:rgba(255,255,255,.045);border-radius:12px;padding:9px 11px;font-size:13.5px}
  .cr-row b{font-weight:900}
  .cr-code{font-size:30px;font-weight:900;letter-spacing:8px;color:#4ee087;text-align:center;direction:ltr;text-shadow:0 0 22px rgba(78,224,135,.35)}
  .cr-in{flex:1;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.16);border-radius:12px;color:#e9eef5;padding:12px;font-size:17px;font-family:inherit;text-align:center;letter-spacing:5px;text-transform:uppercase}
  .cr-chip{display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:2px 7px;border-radius:999px;background:rgba(255,255,255,.09);font-weight:800}
  .cr-chip.away{background:rgba(255,110,110,.2);color:#ffb3b3}
  .cr-chip.me{background:rgba(78,224,135,.2);color:#9df3bd}
  .cr-strip{display:flex;gap:6px;align-items:center}
  .cr-pill{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:6px 4px}
  .cr-pill .k{font-size:10.5px;color:#9fb0c4}
  .cr-pill .v{font-size:15px;font-weight:900}
  .cr-stage{position:relative;border-radius:18px;background:#0b1220;border:1px solid rgba(255,255,255,.1);overflow:hidden;box-shadow:inset 0 0 40px rgba(0,0,0,.55)}
  .cr-stage canvas{display:block;width:100%;height:198px}
  .cr3d{position:absolute;inset:0;z-index:0;background:#0b1220}
  #crRoot.cr-flight .cr-body{position:fixed;inset:0;padding:0;overflow:hidden}
  #crRoot.cr-flight .cr-top{position:absolute;top:0;left:0;right:0;z-index:4;background:linear-gradient(180deg,rgba(6,10,16,.62),rgba(6,10,16,0))}
  .cr-viewbtn{position:absolute;top:116px;right:10px;z-index:5;pointer-events:auto;border:1px solid rgba(255,255,255,.25);background:rgba(8,14,22,.66);color:#fff;font:800 12px inherit;font-family:inherit;border-radius:999px;padding:7px 14px;backdrop-filter:blur(6px)}
  .cr-ctl{display:none}
  #crRoot.cr-out.cr-pilot .cr-ctl{display:block}
  .cr-nav{position:absolute;top:96px;left:50%;transform:translateX(-50%);z-index:5;display:none;align-items:center;gap:8px;padding:5px 12px;border-radius:999px;background:rgba(8,14,22,.66);border:1px solid rgba(255,255,255,.2);font-size:12px;font-weight:800;direction:rtl}
  #crRoot.cr-out .cr-nav{display:flex}
  #crRoot.cr-out .cr-landhint{display:none}
  .cr-navarrow{display:inline-block;color:#ffd24f;font-size:16px;transition:transform .15s}
  .cr-pilotnote{position:absolute;bottom:22px;left:50%;transform:translateX(-50%);z-index:5;font-size:12px;font-weight:800;padding:6px 14px;border-radius:999px;background:rgba(8,14,22,.66);border:1px solid rgba(255,255,255,.2);display:none}
  #crRoot.cr-out:not(.cr-pilot) .cr-pilotnote{display:block}
  #crRoot.cr-out .cr-hud-bot{display:none}
  .cr-joy{position:absolute;left:18px;bottom:22px;width:128px;height:128px;border-radius:50%;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.3);touch-action:none;z-index:5;pointer-events:auto}
  .cr-knob{position:absolute;left:50%;top:50%;width:54px;height:54px;border-radius:50%;transform:translate(-50%,-50%);background:linear-gradient(160deg,#bfe0ff,#7fb6f0);box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none}
  .cr-thr{position:absolute;right:18px;bottom:22px;width:46px;height:128px;border-radius:23px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.35);touch-action:none;overflow:hidden;z-index:5;pointer-events:auto}
  .cr-thr i{position:absolute;left:0;right:0;bottom:0;height:50%;background:linear-gradient(180deg,#ffd27a,#f08a4b);pointer-events:none}
  .cr-thr span{position:absolute;top:6px;left:0;right:0;text-align:center;font-size:11px;font-weight:800;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.5);pointer-events:none}
  .cr-fstat{position:absolute;top:154px;right:10px;z-index:5;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;background:rgba(8,14,22,.66);border:1px solid rgba(255,255,255,.2);direction:ltr}
  #crRoot:not(.cr-out) #crDeck{display:none}
  /* في المنظر الخارجي لوحة العدادات فوق على الشمال، فكروت المهام تنزل تحتها بدل ما تتراكب */
  #crRoot.cr-out .ci-cards{top:calc(max(6px,env(safe-area-inset-top)) + 208px);z-index:6}
  /* الـHUD فوق أي 3D: خلفيات معتمة في المنظر الخارجي عشان الحلقة متبانش من ورا اللوحة */
  #crRoot.cr-out .cr-deck{background:rgba(8,14,22,.92);z-index:6}
  #crRoot.cr-out .ci-card{background:rgba(8,15,24,.92)}
  .ci-thr{display:none}
  #crRoot.cr-out .ci-thr{display:flex;position:absolute;right:104px;bottom:104px;z-index:4;align-items:center;gap:5px;padding:3px 5px;border-radius:12px;background:rgba(8,15,24,.62);border:1px solid rgba(255,255,255,.16);pointer-events:auto}
  .ci-thr button{width:26px;height:26px;border-radius:50%;border:1px solid rgba(255,255,255,.24);background:rgba(255,255,255,.1);color:#eaf4ff;font-size:15px;font-weight:800;line-height:1;font-family:inherit}
  .ci-thr b{min-width:22px;text-align:center;font-size:12px;color:#eaf4ff;font-variant-numeric:tabular-nums;direction:ltr}
  .cr-deck{position:absolute;top:154px;left:10px;z-index:5;display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(8,14,22,.62);border:1px solid rgba(255,255,255,.18)}
  .cr-deck .d{min-width:58px;padding:2px 6px;border-radius:8px;background:rgba(255,255,255,.06);text-align:center}
  .cr-deck b{display:block;font-size:13px;font-weight:900;color:#eaf4ff;font-variant-numeric:tabular-nums;line-height:1.15;direction:ltr}
  .cr-deck span{display:block;font-size:8.5px;color:#9fb6cc}
  .cr-hud{position:absolute;inset:0;z-index:2;pointer-events:none}
  .cr-hud > *{pointer-events:auto}
  .cr-hud-top{position:absolute;top:50px;left:10px;right:10px;display:flex;flex-direction:column;gap:5px;align-items:flex-start}
  .cr-hud-bot{position:absolute;left:10px;right:10px;bottom:10px;max-height:42vh;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-top:14px;background:linear-gradient(180deg,rgba(7,12,19,0),rgba(7,12,19,.6) 14%,rgba(7,12,19,.86))}
  .cr-hud-bot .cr-card{padding:8px}
  .cr-glass{background:rgba(11,18,27,.52);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);box-shadow:0 10px 24px rgba(0,0,0,.35)}
  .cr-pill.glass,.cr-g.glass{background:rgba(11,18,27,.6);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(7px)}
  .cr-g.big .vv{font-size:11.5px}
  .cr-hud .cr-g{padding:1px;gap:0;background:transparent;border:0;box-shadow:none;flex-direction:row;gap:5px;align-items:center}
  .cr-hud .cr-g .lb{font-size:10px;order:2}
  .cr-hud .cr-g .vv{order:3;font-size:11px}
  .cr-hud .cr-g>div:first-child{order:1}
  .cr-hud .cr-g .lb{font-size:9.5px}
  .cr-mini{display:flex;align-items:center;gap:7px;align-self:flex-start;background:rgba(8,14,22,.46);border:1px solid rgba(255,255,255,.13);border-radius:10px;padding:3px 9px;font-size:11px;font-weight:800;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
  .cr-mini .k{color:#a9bacd;font-weight:700;font-size:10px}
  .cr-mini b{font-weight:900;color:#eaf2fb}
  .cr-mini .sep{width:1px;height:10px;background:rgba(255,255,255,.18)}
  .cr-mini.dim{opacity:.92}
  .cr-mini .hot b{color:#ff9b86}
  .cr-hud .cr-lamp{font-size:9px}
  .cr-hud .cr-lamp i{height:7px}
  .cr-fps{position:absolute;bottom:6px;left:8px;font-size:10.5px;font-weight:800;padding:2px 7px;border-radius:999px;background:rgba(8,14,22,.72);border:1px solid rgba(255,255,255,.16);color:#9df3bd;direction:ltr}
  .cr-stage .cr-badge{position:absolute;top:7px;right:9px;font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;background:rgba(8,14,22,.72);border:1px solid rgba(255,255,255,.16)}
  .cr-gauges{display:flex;gap:7px;justify-content:space-between}
  .cr-g{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:6px 2px}
  .cr-g .lb{font-size:10.5px;color:#9fb0c4;font-weight:800}
  .cr-g .vv{font-size:11.5px;font-weight:900;margin-top:-2px}
  .cr-lamps{display:flex;gap:6px;justify-content:space-between}
  .cr-lamp{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:10px;color:#7f8fa3;font-weight:800}
  .cr-lamp i{width:100%;height:9px;border-radius:99px;background:rgba(255,255,255,.1);box-shadow:inset 0 0 6px rgba(0,0,0,.5)}
  .cr-lamp.on{color:#ffd9d9}
  .cr-lamp.on i{background:linear-gradient(180deg,#ff6b6b,#d92b2b);box-shadow:0 0 12px rgba(255,80,80,.75)}
  .cr-ev{display:flex;align-items:center;gap:9px;background:linear-gradient(180deg,rgba(255,96,72,.18),rgba(255,96,72,.08));border:1px solid rgba(255,120,90,.45);border-radius:14px;padding:8px 9px}
  .cr-ev .ic{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;background:rgba(255,110,80,.22);color:#ffb59f;flex:none}
  .cr-ev .mid{flex:1;display:flex;flex-direction:column;gap:2px;min-width:0}
  .cr-ev .t{font-size:13.5px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .cr-ev .m{font-size:11px;color:#f0c8bd;display:flex;gap:7px;align-items:center}
  .cr-ev .ring{width:34px;height:34px;flex:none;position:relative;display:grid;place-items:center;font-size:11px;font-weight:900}
  .cr-ev .ring svg{position:absolute;inset:0;transform:rotate(-90deg)}
  .cr-btn{border:0;border-radius:12px;padding:9px 12px;font-size:13px;font-weight:900;background:linear-gradient(180deg,#4ee087,#2fbf6b);color:#06170d;font-family:inherit;flex:none}
  .cr-btn.ghost{background:rgba(255,255,255,.1);color:#e9eef5}
  .cr-btn:disabled{opacity:.45}
  .cr-tasks{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
  .cr-task{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:9px 2px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03));color:#e9eef5;font-family:inherit;font-size:11px;font-weight:800}
  .cr-task.mine{border-color:rgba(78,224,135,.5);background:linear-gradient(180deg,rgba(78,224,135,.2),rgba(78,224,135,.06));color:#c8ffe0}
  .cr-task .u{position:absolute;top:3px;left:5px;font-size:9px;color:#9fb0c4}
  .cr-task:disabled{opacity:.45}
  .cr-crew{display:flex;gap:6px;flex-wrap:wrap}
  .cr-chip.bot{background:rgba(120,170,255,.16);border:1px solid rgba(120,170,255,.35);color:#9dc4ff;font-size:10.5px;padding:1px 6px;margin-inline-start:5px}
  .cr-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#6b7c93;margin-inline-end:6px;vertical-align:middle}
  .cr-member{display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.05);border-radius:12px;padding:6px 9px;font-size:12px;font-weight:800}
  .cr-member .dot{width:9px;height:9px;border-radius:99px;background:#4ee087;box-shadow:0 0 8px rgba(78,224,135,.8)}
  .cr-member.away .dot{background:#ff6b6b;box-shadow:0 0 8px rgba(255,80,80,.8)}
  .cr-member .r{font-size:10px;color:#9fb0c4;font-weight:800}
  .cr-note{font-size:12px;color:#9fb0c4;text-align:center;margin:0}
  .cr-stars{font-size:24px;letter-spacing:4px;color:#ffc857;text-align:center;text-shadow:0 0 16px rgba(255,200,87,.4)}
  .cr-lb{display:flex;justify-content:space-between;gap:8px;font-size:13px;background:rgba(255,255,255,.045);border-radius:11px;padding:8px 10px}
  .cr-lb.me{background:rgba(78,224,135,.14);border:1px solid rgba(78,224,135,.35)}
  .cr-tut{position:absolute;inset:0;background:rgba(6,10,15,.95);display:flex;flex-direction:column;gap:10px;padding:16px;justify-content:center;z-index:5}
  .cr-bad{background:rgba(255,90,90,.16);border:1px solid rgba(255,90,90,.42);color:#ffc9c9;border-radius:12px;padding:8px 10px;font-size:12px}
  .cr-route{position:relative;height:44px;border-radius:12px;background:rgba(255,255,255,.04);overflow:hidden}
  .cr-route canvas{display:block;width:100%;height:44px}
  @media (max-width:340px){.cr-title{font-size:15px}.cr-big{font-size:15px;padding:12px}.cr-code{font-size:24px;letter-spacing:5px}
    .cr-hud-top{top:46px;left:8px;right:8px}
    .cr-hud-bot{left:8px;right:8px;bottom:8px;max-height:50vh;padding-top:10px}
    .cr-mini{font-size:10px;padding:2px 7px;gap:5px}
    .cr-hud-bot .cr-card{padding:6px}
    .cr-task{padding:7px 1px;font-size:10px}
    .cr-ev{padding:6px 7px;gap:6px}
    .cr-ev .t{font-size:12px}
    .cr-ev .ring{width:28px;height:28px;font-size:10px}
  }
  .cr-landhint{display:none}
  @media (orientation:portrait) and (pointer:coarse){.cr-landhint{display:block;color:#dde9f2;font-size:11px;background:#111d2bcc;border-radius:8px;padding:3px 8px;margin:0}}
  @media (orientation:landscape) and (max-height:600px){
    #crRoot.cr-flight .cr-top{padding:4px max(12px,env(safe-area-inset-right)) 4px max(12px,env(safe-area-inset-left));padding-top:max(4px,env(safe-area-inset-top))}
    .cr-flight .cr-hud-top{top:calc(max(4px,env(safe-area-inset-top)) + 44px);left:max(12px,env(safe-area-inset-left));right:auto;max-width:calc(100% - 24px);flex-direction:row;gap:6px;flex-wrap:wrap;pointer-events:none}
    .cr-flight .cr-hud-bot{top:calc(max(4px,env(safe-area-inset-top)) + 78px);right:max(12px,env(safe-area-inset-right));left:auto;bottom:max(8px,env(safe-area-inset-bottom));width:clamp(208px,34vw,298px);max-height:none;padding:0;background:none;overscroll-behavior:contain}
    .cr-flight #crEvents{max-height:92px;overflow-y:auto}
    .cr-flight .cr-crew{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}
    .cr-flight .cr-member{padding:4px;font-size:11px;flex-wrap:wrap;gap:3px}
    .cr-flight .cr-tasks{grid-template-columns:repeat(2,minmax(0,1fr))}
    .cr-flight .cr-task{min-height:44px;padding:4px 2px;gap:1px}
    .cr-flight .cr-hud-bot .cr-card:last-child{order:-1}
    .cr-flight .cr-ev .t{white-space:normal}
    .cr-flight .cr-fps{left:max(12px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom))}
  }

  /* ---- واجهة المنظر الإيزومتريك (نسخة تجريبية) ---- */
  #crRoot.ci .cr-hud{display:none}
  #crRoot.ci .cr-fps{display:none}
  #crRoot.cr-crash .ci-hud,#crRoot.cr-crash .ci-top,#crRoot.cr-crash .ci-clock,#crRoot.cr-crash .ci-hearts,#crRoot.cr-crash .ci-path{display:none}
  .ci-hud{position:absolute;inset:0;z-index:3;pointer-events:none}
  .ci-hud button{pointer-events:auto;font-family:inherit}
  .ci-top{position:absolute;top:calc(max(6px,env(safe-area-inset-top)) + 46px);left:10px;right:10px;display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
  .ci-score{display:flex;flex-direction:column;gap:1px;background:rgba(8,15,24,.6);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:4px 11px}
  .ci-score b{font-size:19px;color:#fff;line-height:1.1;font-variant-numeric:tabular-nums}
  .ci-score span{font-size:9.5px;color:#9fb6cc}
  .ci-ico{display:flex;gap:6px}
  .ci-ico button{width:32px;height:32px;border-radius:50%;background:rgba(8,15,24,.62);border:1px solid rgba(255,255,255,.16);color:#dbe8f5;display:grid;place-items:center}
  .cr-res .cr-h.ok{color:#4ee087}
  .cr-res .cr-h.bad{color:#ff6b5a}
  /* شاشة النتيجة لازم تبان كاملة في ٨٤٤×٣٩٠ من غير سكرول */
  .cr-res{padding:9px 12px;gap:5px}
  .cr-res .cr-h{font-size:17px;margin:0;line-height:1.25}
  .cr-res .cr-sub{margin:0;font-size:11px;line-height:1.35}
  .cr-res .cr-stars{font-size:17px;letter-spacing:3px;line-height:1.1}
  .cr-res .cr-pills{margin:1px 0;gap:6px}
  .cr-res .cr-pill{padding:4px 4px}
  .cr-res .cr-pill b{font-size:16px;line-height:1.1}
  .cr-res .cr-pill span{font-size:9px}
  .cr-res .cr-prog{margin:1px 0 3px;height:7px}
  .cr-res .cr-note{font-size:10.5px;line-height:1.3}
  .cr-res .cr-btns{margin-top:3px;gap:6px}
  .cr-res .cr-b2,.cr-res .cr-b3{padding:9px 6px;font-size:13px;border-radius:12px}
  .cr-res .cr-team{margin-top:3px;gap:5px}
  .cr-res .cr-tm{padding:3px 4px}
  .cr-res .cr-tm b{font-size:10px}
  .cr-res .cr-tm span{font-size:8.5px}
  .cr-pills{display:flex;gap:8px;margin:8px 0}
  .cr-pill{flex:1;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:8px;text-align:center}
  .cr-pill b{display:block;font-size:20px;color:#fff}
  .cr-pill span{font-size:10px;color:#9fb6cc}
  .cr-pill.gold b{color:#ffd24f}
  .cr-prog{height:8px;border-radius:6px;background:rgba(255,255,255,.12);overflow:hidden;margin:6px 0 10px}
  .cr-prog i{display:block;height:100%;background:linear-gradient(90deg,#ffd24f,#3ddc84)}
  .cr-prog.bad i{background:linear-gradient(90deg,#ffa53a,#ff5a4a)}
  .cr-btns{display:flex;gap:8px;margin-top:10px}
  .cr-b2,.cr-b3{flex:1;border:0;border-radius:14px;padding:13px 6px;font-size:14px;font-weight:800;font-family:inherit;cursor:pointer}
  .cr-b2{background:#3fc8c0;color:#08201f}
  .cr-b3{background:rgba(255,255,255,.10);color:#dbe8f5;border:1px solid rgba(255,255,255,.18)}
  .cr-team{display:flex;gap:6px;margin-top:10px}
  .cr-tm{flex:1;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:6px;text-align:center}
  .cr-tm b{display:block;font-size:11px;color:#eaf4ff}
  .cr-tm span{font-size:9px;color:#9fb6cc}
  .ci-clock{position:absolute;left:50%;transform:translateX(-50%);top:calc(max(6px,env(safe-area-inset-top)) + 46px);font-size:15px;font-weight:800;color:#fff;background:rgba(8,15,24,.62);border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:2px 12px;font-variant-numeric:tabular-nums;letter-spacing:.5px}
  .ci-clock.low{color:#ff8a6b;border-color:#ff5a4a}
  .ci-hearts{position:absolute;left:50%;transform:translateX(-50%);top:calc(max(6px,env(safe-area-inset-top)) + 74px);display:flex;gap:3px;color:#ff5a7a;font-size:13px}
  .ci-hearts i{opacity:.22}
  .ci-hearts i.on{opacity:1}
  .ci-path{position:absolute;left:50%;transform:translateX(-50%);top:calc(max(6px,env(safe-area-inset-top)) + 98px);width:52%;height:11px;border-radius:6px;background:rgba(6,12,20,.66);border:1px solid rgba(255,255,255,.2);overflow:visible}
  .ci-path u{position:absolute;left:0;top:0;bottom:0;border-radius:6px;background:linear-gradient(90deg,#ff5a4a,#ffa53a,#ffd24f,#3ddc84);transition:width .4s}
  .ci-path b{position:absolute;top:-7px;color:#fff;filter:drop-shadow(0 1px 2px #000);transition:left .4s}
  .ci-path i{position:absolute;top:-2px;width:2px;height:15px;background:rgba(255,255,255,.55)}
  .ci-path i.m1{left:33%} .ci-path i.m2{left:66%} .ci-path i.m3{right:0}
  .ci-alert{position:absolute;left:50%;transform:translateX(-50%);top:calc(max(6px,env(safe-area-inset-top)) + 116px);height:19px;max-width:44%;overflow:hidden;opacity:0;transition:opacity .25s;border-radius:10px;box-shadow:0 2px 8px rgba(0,0,0,.3);border:1px solid rgba(255,255,255,.18)}
  .ci-alert.on{opacity:1}
  .ci-alert div{white-space:nowrap;background:linear-gradient(90deg,#b9860f,#e6b02c);color:#1b1405;font-size:10px;font-weight:800;padding:2px 11px;text-align:center;overflow:hidden;text-overflow:ellipsis;border-radius:10px}
  .ci-alert.danger div{background:linear-gradient(90deg,#b32222,#d63a3a);color:#fff}
  @keyframes ciRoll{from{transform:translateX(105%)}to{transform:translateX(-105%)}}
  .ci-side{position:absolute;right:20px;top:calc(50% + 6px);transform:translateY(-50%);display:flex;gap:5px;align-items:flex-end}
  .ci-chutes{position:absolute;right:10px;top:calc(max(6px,env(safe-area-inset-top)) + 90px);display:flex;gap:4px;align-items:center;padding:2px 6px;border-radius:11px;background:rgba(8,15,24,.58);border:1px solid rgba(255,255,255,.13);color:#ffd24f}
  .ci-chutes i{opacity:.24;display:flex}
  .ci-chutes i.on{opacity:1}
  .ci-bar{width:13px;height:132px;border-radius:8px;background:rgba(6,12,20,.66);border:1px solid rgba(255,255,255,.18);position:relative;overflow:hidden}
  .ci-bar i{position:absolute;left:2px;right:2px;bottom:2px;border-radius:6px;transition:height .35s}
  .ci-bar.hot i{background:linear-gradient(180deg,#ffb03a,#e8442a)}
  .ci-bar .ef{position:absolute;left:50%;transform:translateX(-50%);font-size:8px;font-weight:800;line-height:1;color:#fff;opacity:.95;pointer-events:none;text-decoration:none;text-shadow:0 1px 2px rgba(0,0,0,.85)}
  .ci-bar .ef.f{top:2px}
  .ci-bar .ef.e{bottom:2px}
  .ci-bar .ef.pin{width:9px;height:2px;border-radius:1px;background:#fff;box-shadow:0 0 4px rgba(255,255,255,.8);transition:bottom .35s}
  .ci-bar.cool i{background:linear-gradient(180deg,#7be2ff,#2f8fd8)}
  .ci-prog{width:15px;height:168px;border-radius:8px;background:rgba(6,12,20,.66);border:1px solid rgba(255,255,255,.18);position:relative;overflow:hidden}
  .ci-prog u{position:absolute;left:3px;right:3px;bottom:3px;background:linear-gradient(180deg,#ff6b5a,#3ddc84);border-radius:6px;opacity:.55}
  .ci-prog span{position:absolute;left:-4px;right:-4px;bottom:0;display:grid;place-items:center;color:#fff;filter:drop-shadow(0 1px 2px #000);transition:bottom .4s}
  .ci-cards{position:absolute;right:58px;top:calc(max(6px,env(safe-area-inset-top)) + 152px);display:flex;flex-direction:column;gap:5px;width:140px;max-height:44vh;overflow:hidden}
  .ci-card{background:rgba(8,15,24,.74);border:1px solid rgba(255,255,255,.14);border-right:3px solid #4ee087;border-radius:9px;padding:4px 6px;display:flex;align-items:center;gap:5px;font-size:10.5px;color:#eaf4ff;line-height:1.25}
  .ci-card .ic{flex:0 0 auto;color:#9fd8ff;display:flex}
  .ci-card .txt{min-width:0;flex:1}
  .ci-card b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ci-card small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .ci-card small{display:block;font-size:8.5px;color:#9fb6cc}
  .ci-card.urgent{border-right-color:#ff5a4a;animation:ciPulse 1.1s infinite}
  .ci-card.power{border-right-color:#ffd24f;background:linear-gradient(90deg,rgba(66,50,6,.82),rgba(8,15,24,.76))}
  .ci-card.power .ic{color:#ffd24f}
  .ci-card.mission{display:flex;align-items:flex-start;text-align:right;line-height:1.35}
  .ci-card.mission .txt{display:flex;flex-direction:column;align-items:flex-end;text-align:right;gap:1px;width:100%}
  .ci-card.mission b{white-space:normal;overflow:visible;text-overflow:clip;text-align:right;width:100%}
  .ci-card.mission small{white-space:normal;overflow:visible;text-overflow:clip;text-align:right;width:100%}
  @keyframes ciPulse{50%{background:rgba(122,22,22,.82)}}
  .ci-bottom{position:absolute;left:0;right:0;bottom:calc(max(8px,env(safe-area-inset-bottom)) + 6px);display:flex;align-items:flex-end;justify-content:space-between;padding:0 12px;gap:8px;direction:ltr}
  .ci-acts{direction:ltr}
  .ci-joy{width:100px;height:100px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.16),rgba(6,12,20,.52));border:2px solid rgba(255,255,255,.3);position:relative;touch-action:none;pointer-events:auto;flex:0 0 auto}
  .ci-joy b{position:absolute;left:50%;top:50%;width:42px;height:42px;margin:-21px 0 0 -21px;border-radius:50%;background:rgba(255,255,255,.88);box-shadow:0 3px 10px rgba(0,0,0,.45)}
  .ci-actsbox{display:flex;flex-direction:column;align-items:flex-end;gap:5px}
  .ci-slots{display:flex;gap:5px;direction:ltr;position:absolute;bottom:calc(100% + 5px);right:0}
  .ci-slot{width:26px;height:26px;border-radius:7px;background:rgba(6,12,20,.6);border:1px solid rgba(255,255,255,.2);display:grid;place-items:center;color:#9fb6cc}
  .ci-slot.on{color:#fff;border-color:#4ee087;background:rgba(38,138,88,.7)}
  .ci-acts{display:flex;gap:7px;align-items:flex-end;flex-wrap:wrap;justify-content:flex-end}
  .ci-acts button{width:50px;height:50px;border-radius:50%;border:2px solid rgba(255,255,255,.32);background:rgba(10,18,28,.74);color:#fff;display:grid;place-items:center;touch-action:none;transition:transform .1s}
  .ci-acts button.on{border-color:#4ee087;background:rgba(38,138,88,.85);transform:scale(.93)}
  .ci-acts button[data-a=spray]{background:rgba(150,32,32,.82)}
  .ci-acts button[data-a=spray].on{background:rgba(210,60,40,.9);border-color:#ffd24f}
  .ci-acts button[data-a=dash]{background:rgba(52,84,150,.82)}
  .ci-hint{position:absolute;left:50%;bottom:calc(max(8px,env(safe-area-inset-bottom)) + 74px);transform:translateX(-50%);background:rgba(8,15,24,.78);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:4px 11px;font-size:11px;color:#eaf4ff;white-space:nowrap;opacity:0;transition:opacity .2s;max-width:86vw;overflow:hidden;text-overflow:ellipsis}
  .ci-hint.on{opacity:1}
  .ci-hold{position:absolute;width:64px;height:64px;margin:-32px 0 0 -32px;display:none;pointer-events:none}
  .ci-hold.on{display:block}
  .ci-fps2{position:absolute;left:9px;bottom:calc(max(8px,env(safe-area-inset-bottom)) + 112px);font-size:9.5px;color:#c9dbea;background:rgba(6,12,20,.55);padding:1px 6px;border-radius:6px;pointer-events:none}
  .ci-smoke{position:absolute;inset:0;background:#05080c;opacity:0;transition:opacity .9s;pointer-events:none;z-index:2}
  .ci-fire{position:absolute;inset:0;background:radial-gradient(circle at 50% 62%,rgba(255,64,20,.3),transparent 72%);opacity:0;transition:opacity .5s;pointer-events:none;z-index:2}
  .ci-power{position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,rgba(255,70,45,.07),rgba(5,7,11,.6));opacity:0;transition:opacity .35s;pointer-events:none;z-index:2}
  .ci-power.on{opacity:1;animation:ciFlicker 1.7s infinite}
  @keyframes ciFlicker{0%,100%{opacity:1}17%{opacity:.55}21%{opacity:1}62%{opacity:.7}66%{opacity:1}}
  .ci-rotate{position:fixed;inset:0;z-index:60;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#070d15f2;color:#eaf4ff;text-align:center;padding:20px}
  .ci-rotate.on{display:flex}
  .ci-rotate b{font-size:16px}
  .ci-rotate span{font-size:12px;color:#9fb6cc}
  .ci-rot-ico{color:#4ee087;animation:ciRot 2.2s ease-in-out infinite}
  @keyframes ciRot{0%,40%{transform:rotate(0)}70%,100%{transform:rotate(-90deg)}}
  @media (orientation:landscape) and (max-height:520px){
    .ci-acts button{width:46px;height:46px}
    .ci-joy{width:88px;height:88px}
    .ci-bottom{bottom:max(6px,env(safe-area-inset-bottom));padding:0 10px}
    .ci-slots{position:absolute;bottom:calc(100% + 5px);right:0}
    .ci-actsbox{position:relative}
    .ci-cards{width:138px;right:84px;top:calc(max(6px,env(safe-area-inset-top)) + 146px)}
    .ci-bar{height:104px}
    .ci-side{right:7px}
    .ci-path{width:46%;top:calc(max(6px,env(safe-area-inset-top)) + 62px)}
    .ci-alert{top:calc(max(6px,env(safe-area-inset-top)) + 116px);height:18px;max-width:46%}
    .ci-hint{bottom:calc(max(6px,env(safe-area-inset-bottom)) + 58px)}
    .ci-fps2{display:none}
  }
  @media (max-height:640px){
    .ci-bar{height:104px}
    .ci-prog{height:132px}
    .ci-cards{max-height:38vh}
  }

  `;

  let orientationHeld = false;
  function lockLandscape(room) {
    if (!matchMedia('(pointer:coarse)').matches) return;
    const orientation = screen.orientation;
    if (!orientation || !orientation.lock) return;
    orientation.lock('landscape').then(() => {
      if (root && S.code === room && (S.screen === 'lobby' || S.screen === 'flight')) orientationHeld = true;
      else if (S.screen !== 'flight') orientation.unlock();
    }).catch(() => {});
  }
  function unlockLandscape() {
    if (!orientationHeld) return;
    orientationHeld = false;
    try { screen.orientation.unlock(); } catch (_) {}
  }

  function mount() {
    if (root) return root;
    root = document.createElement('div');
    root.id = 'crRoot'; root.dir = 'rtl';
    root.innerHTML = '<style>' + CSS + '</style>';
    document.body.appendChild(root);
    return root;
  }

  async function api(path, body) {
    const opt = body === undefined
      ? { headers: { Accept: 'application/json' }, credentials: 'same-origin' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) };
    const r = await fetch(path, opt);
    let j = {};
    try { j = await r.json(); } catch (e) { j = {}; }
    return { status: r.status, body: j };
  }

  function top(title, onBack) {
    return h('div', { class: 'cr-top' }, [
      h('button', { class: 'cr-ico', type: 'button', 'aria-label': TXT.back, html: ICON.back, onclick: onBack }),
      h('div', { class: 'cr-title' }, [h('span', { html: svg('plane', 18, '#4ee087') }), h('span', { text: title })]),
      h('button', { class: 'cr-ico', type: 'button', 'aria-label': TXT.sound, html: SPK(S.sound), onclick: () => { S.sound = !S.sound; try { localStorage.setItem('wasla.crew.sound', S.sound ? 'on' : 'off'); } catch (e) {} beep(660, 80); render(); } }),
    ]);
  }

  function render() {
    if (!root) return;
    if (S.screen === 'flight' && document.getElementById('cr3d')) { updateFlight(S.view || {}); return; }
    const scroll = S.screen === 'flight' ? (($('.cr-body') || {}).scrollTop || 0) : 0;
    root.querySelectorAll('.cr-top, .cr-body').forEach((n) => n.remove());
    root.appendChild(top(TXT.title, () => {
      if (S.screen === 'menu') return leave();
      stopPoll(); drop3d(); S.screen = 'menu'; S.code = ''; S.view = null; render();
    }));
    root.classList.toggle('cr-flight', S.screen === 'flight');
    root.classList.toggle('ci', S.screen === 'flight' && !!S.beta);
    const body = h('div', { class: 'cr-body' });
    if (S.screen === 'menu') menuScreen(body);
    else if (S.screen === 'lobby') lobbyScreen(body);
    else if (S.screen === 'flight') flightScreen(body);
    else if (S.screen === 'result') resultScreen(body);
    root.appendChild(body);
    if (S.screen === 'flight') ensure3d();
    else { if (S.screen !== 'lobby') unlockLandscape(); drop3d(); }
    if (scroll) body.scrollTop = scroll;
    if (!S.tut) tutOverlay();
  }

  function tutOverlay() {
    root.appendChild(h('div', { class: 'cr-tut' }, [
      h('h3', { class: 'cr-h', text: TXT.howTitle }),
      h('p', { class: 'cr-sub', text: TXT.how1 }),
      h('p', { class: 'cr-sub', text: TXT.how2 }),
      h('p', { class: 'cr-sub', text: TXT.how3 }),
      h('button', { class: 'cr-big', type: 'button', text: TXT.ok, onclick: () => { S.tut = true; try { localStorage.setItem('wasla.crew.tut', '1'); } catch (e) {} const t = $('.cr-tut'); if (t) t.remove(); } }),
    ]));
  }

  function leave() { stopPoll(); stopPax(); unlockLandscape(); drop3d(); if (root) root.remove(); root = null; }

  // ---- القائمة ----
  function menuScreen(body) {
    const hero = h('div', { class: 'cr-stage' }, [h('canvas', { width: '720', height: '396' })]);
    body.appendChild(hero);
    body.appendChild(h('div', { class: 'cr-card' }, [
      S.beta ? h('p', { class: 'cr-note', text: 'نسخة ٣D: الغرفة اللي هتفتحها بطيران حقيقي. الدخول بالكود بيشتغل زي العادي.' }) : null,
      h('p', { class: 'cr-sub', text: TXT.sub }),
      h('button', { class: 'cr-big', type: 'button', text: TXT.create, onclick: createRoom }),
      h('div', { class: 'cr-row' }, [
        h('input', { class: 'cr-in', id: 'crJoin', maxlength: '4', placeholder: 'ABCD', inputmode: 'text' }),
        h('button', { class: 'cr-btn', type: 'button', text: TXT.joinGo, onclick: joinRoom }),
      ]),
      S.err ? h('div', { class: 'cr-bad', text: S.err }) : null,
    ]));
    body.appendChild(h('div', { class: 'cr-card' }, [
      h('h3', { class: 'cr-h', text: TXT.rules }),
      h('p', { class: 'cr-sub', text: TXT.r1 }),
      h('p', { class: 'cr-sub', text: TXT.r2 }),
      h('p', { class: 'cr-sub', text: TXT.r3 }),
    ]));
    const card = h('div', { class: 'cr-card', id: 'crBoard' }, [h('p', { class: 'cr-sub', text: '…' })]);
    body.appendChild(card);
    boardEl = card;
    loadBoard();
    // مشهد القائمة: طيارة مرسومة في السما
    const c = hero.querySelector('canvas');
    if (c) drawMenuScene(c);
  }

  function drawMenuScene(c) {
    const g = c.getContext('2d');
    const W = c.width, H = c.height;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#16263c'); sky.addColorStop(.55, '#1d3550'); sky.addColorStop(1, '#0f1b2a');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      const x = (i * 97) % W, y = (i * 53) % (H * 0.6);
      g.fillStyle = 'rgba(255,255,255,' + (0.08 + (i % 5) * 0.05) + ')';
      g.beginPath(); g.arc(x, y, 1.6 + (i % 3), 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.07)';
    g.beginPath(); g.arc(W * 0.82, H * 0.24, 46, 0, Math.PI * 2); g.fill();
    // غيوم
    g.fillStyle = 'rgba(255,255,255,.1)';
    [[W * .2, H * .42, 70], [W * .62, H * .3, 52]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.arc(x + r * .8, y + 8, r * .7, 0, Math.PI * 2); g.fill(); });
    // طيارة
    const px = W * 0.5, py = H * 0.55;
    g.save(); g.translate(px, py);
    g.fillStyle = '#e9eef5';
    g.beginPath(); g.moveTo(96, 0); g.bezierCurveTo(60, -16, -20, -18, -74, -8); g.lineTo(-84, 0); g.lineTo(-74, 8); g.bezierCurveTo(-20, 18, 60, 16, 96, 0); g.closePath(); g.fill();
    g.fillStyle = '#4ee087';
    g.beginPath(); g.moveTo(10, -4); g.lineTo(-40, -34); g.lineTo(-26, -3); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(10, 4); g.lineTo(-40, 34); g.lineTo(-26, 3); g.closePath(); g.fill();
    g.fillStyle = '#2b3d55';
    for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(30 - i * 18, -2, 3.2, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffc857'; g.beginPath(); g.arc(-78, 0, 4, 0, Math.PI * 2); g.fill();
    g.restore();
    // خط أرضي
    g.fillStyle = 'rgba(78,224,135,.18)'; g.fillRect(0, H - 26, W, 26);
  }

  async function loadBoard() {
    if (!boardEl) return;
    const r = await api('/api/games/crew/leaderboard');
    if (!boardEl) return;
    const j = r.body || {};
    const kids = [h('h3', { class: 'cr-h', text: TXT.board })];
    if (!(j.top || []).length) kids.push(h('p', { class: 'cr-sub', text: TXT.noPlayers }));
    for (const row of (j.top || [])) {
      kids.push(h('div', { class: 'cr-lb' + (j.me && row.username === j.me.username ? ' me' : '') }, [
        h('span', { text: row.name || row.username }),
        h('span', {}, [num(row.gameCoins + ' عملة')]),
      ]));
    }
    if (j.me) kids.push(h('p', { class: 'cr-note', text: 'رصيدك: ' + j.me.coins + ' عملة · ' + j.me.xp + ' نقطة' }));
    boardEl.replaceChildren(...kids);
  }

  async function createRoom() {
    S.err = ''; S.busy = true; S.outInit = false;
    const r = await api('/api/games/crew/room', S.beta ? { mode: '3d' } : {});
    S.busy = false;
    if (r.status !== 200) { S.err = 'مش قادر أفتح غرفة دلوقتي'; render(); return; }
    S.code = r.body.code; S.view = r.body; S.me = r.body.me; S.screen = 'lobby';
    beep(520, 90); render(); startPoll();
  }

  async function joinRoom() {
    const el = $('#crJoin');
    const code = ((el && el.value) || '').trim().toUpperCase();
    if (code.length < 4) { S.err = 'اكتب كود الغرفة (٤ حروف)'; render(); return; }
    S.err = ''; S.busy = true; S.outInit = false;
    const r = await api('/api/games/crew/room/join', { code });
    S.busy = false;
    if (r.status !== 200) {
      S.err = r.body && r.body.error === 'already_started' ? 'الرحلة قلعت خلاص' : r.body && r.body.error === 'full' ? 'الغرفة كاملة' : 'الكود غلط';
      render(); return;
    }
    S.code = r.body.code; S.view = r.body; S.me = r.body.me;
    S.screen = r.body.phase === 'flying' ? 'flight' : r.body.phase === 'done' ? 'result' : 'lobby';
    beep(520, 90); render(); startPoll();
  }

  // ---- الغرفة ----
  function lobbyScreen(body) {
    const v = S.view || {};
    const isHost = !!(v.host && S.me && v.host === S.me.username);
    body.appendChild(h('div', { class: 'cr-card' }, [
      h('h3', { class: 'cr-h', text: TXT.room }),
      h('div', { class: 'cr-code', text: v.code || S.code }),
      h('button', { class: 'cr-btn ghost', type: 'button', text: S.copied ? TXT.copied : TXT.copy, onclick: () => { try { navigator.clipboard.writeText(S.code); } catch (e) {} S.copied = true; render(); } }),
      h('p', { class: 'cr-note', text: TXT.lobbyHint }),
    ]));
    const crew = h('div', { class: 'cr-card' }, [h('h3', { class: 'cr-h', text: TXT.crew })]);
    (v.crew || []).forEach((c, i) => {
      crew.appendChild(h('div', { class: 'cr-row' }, [
        h('span', {}, [
          c.bot ? h('span', { class: 'cr-dot', style: c.avatar ? 'background:' + c.avatar : '' }) : null,
          h('b', { text: c.name || c.username }), ' ',
          h('span', { class: 'cr-chip' + (S.me && c.role === S.me.role ? ' me' : ''), text: c.roleLabel }),
          c.bot ? h('span', { class: 'cr-chip bot', text: 'بوت' }) : null,
        ]),
        i === 0 ? h('span', { class: 'cr-chip', text: TXT.host }) : null,
      ]));
    });
    body.appendChild(crew);
    const roles = h('div', { class: 'cr-card' }, [h('h3', { class: 'cr-h', text: TXT.yourRole })]);
    const grid = h('div', { class: 'cr-tasks' });
    ['captain', 'engineer', 'attendant'].forEach((r) => {
      const taken = (v.crew || []).some((c) => !c.bot && c.role === r && !(S.me && c.role === S.me.role));
      grid.appendChild(h('button', {
        class: 'cr-task' + (S.me && S.me.role === r ? ' mine' : ''), type: 'button',
        disabled: taken ? '1' : null, onclick: () => pickRole(r),
      }, [h('span', { html: svg(r === 'captain' ? 'wing' : r === 'engineer' ? 'wrench' : 'tray', 20) }), h('span', { text: ROLE_LABEL[r] })]));
    });
    roles.appendChild(grid);
    body.appendChild(roles);
    const canStart = isHost;
    body.appendChild(h('div', { class: 'cr-card' }, [
      h('button', { class: 'cr-big', type: 'button', text: TXT.start, disabled: canStart ? null : '1', onclick: startFlight }),
      h('p', { class: 'cr-note', text: isHost ? 'الطاقم مكتمل — أي مقعد فاضي بياخده بوت، وتقدر تجرب لوحدك' : TXT.waitHost }),
      S.err ? h('div', { class: 'cr-bad', text: S.err }) : null,
    ]));
  }

  async function pickRole(role) {
    const r = await api('/api/games/crew/room/' + S.code + '/role', { role });
    if (r.status === 200) { S.view = r.body; S.me = r.body.me; beep(600, 70); render(); }
  }

  async function startFlight() {
    lockLandscape(S.code);
    const r = await api('/api/games/crew/room/' + S.code + '/start', {});
    if (r.status === 200) { S.view = r.body; S.screen = 'flight'; beep(700, 140); render(); }
    else { unlockLandscape(); S.err = r.body && r.body.error === 'need_crew' ? TXT.need2 : 'مش قادر أبدأ'; render(); }
  }

  // ---- الطيران ----
  function gauge(label, value, color, key, size) {
    const pct = Math.max(0, Math.min(100, value || 0));
    const sz = size || 56;
    const r = 22, C = 2 * Math.PI * r, dash = C * 0.75;
    const svgHtml = '<svg viewBox="0 0 56 56" style="width:' + sz + 'px;height:' + sz + 'px;display:block;transform:rotate(135deg)">'
      + '<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="6" stroke-dasharray="' + dash + ' ' + C + '" stroke-linecap="round"/>'
      + '<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="6" stroke-dasharray="' + (dash * pct / 100) + ' ' + C + '" stroke-linecap="round"/></svg>';
    return h('div', { class: 'cr-g' + (size ? ' big' : '') + ' glass', id: 'crg-' + key }, [
      h('div', { html: svgHtml, style: 'position:relative' }),
      h('span', { class: 'lb', text: label }),
      h('span', { class: 'vv' }, [num(Math.round(pct) + '%')]),
    ]);
  }

  function flightScreen(body) {
    body.appendChild(h('div', { class: 'cr3d', id: 'cr3d' }));
    if (S.beta) { isoFlight(body); return; }
    const hud = h('div', { class: 'cr-hud' }, [
      h('div', { class: 'cr-hud-top' }, [
        h('div', { class: 'cr-mini', id: 'crStrip' }),
        h('div', { class: 'cr-mini dim', id: 'crRes' }),
        h('span', { class: 'cr-landhint', text: 'لف الموبايل عشان تلعب بالعرض' }),
      ]),
      h('div', { class: 'cr-hud-bot' }, [
        h('div', { class: 'cr-card cr-glass' }, [
          h('h3', { class: 'cr-h', text: TXT.events }),
          h('div', { id: 'crEvents' }),
          h('div', { class: 'cr-crew', id: 'crCrew', style: 'margin-top:6px' }),
        ]),
        h('div', { class: 'cr-card cr-glass' }, [
          h('h3', { class: 'cr-h', text: TXT.tasks }),
          h('div', { class: 'cr-tasks', id: 'crTasks' }),
        ]),
      ]),
    ]);
    body.appendChild(hud);
    if (S.view && S.view.mode === '3d') {
      if (!S.outInit) { S.out = false; S.outInit = true; }
      body.appendChild(viewControls());
      body.appendChild(h('div', { class: 'cr-nav cr-ctl2', id: 'crNav' }, [h('span', { class: 'cr-navarrow', id: 'crArrow', text: '▲' }), h('b', { id: 'crNavTxt', text: '' })]));
    } else S.out = false;
    root.classList.toggle('cr-out', !!S.out);
    root.classList.toggle('cr-pilot', !!(S.view && S.view.mode === '3d' && S.view.me && S.view.me.role === 'captain'));
    body.appendChild(h('div', { class: 'cr-fps', id: 'crFps', text: '— fps' }));
    body.appendChild(h('div', { id: 'crErr' }));
    updateFlight(S.view || {});
    startPax();
  }


  // ---- منظر برّه الطيارة + الجويستيك (المرحلة ١) ----
  function viewControls() {
    const wrap = h('div', { class: 'cr-viewwrap' }, []);
    wrap.appendChild(h('button', { class: 'cr-viewbtn', type: 'button', id: 'crViewBtn', text: S.out ? 'كابينة' : 'منظر برّه', onclick: toggleOut }));
    const knob = h('div', { class: 'cr-knob' });
    const joy = h('div', { class: 'cr-joy cr-ctl', id: 'crJoy' }, [knob]);
    const thrFill = h('i', {});
    const thr = h('div', { class: 'cr-thr cr-ctl', id: 'crThr' }, [thrFill, h('span', { text: 'سرعة' })]);
    // لوحة عدادات الكابينة: ارتفاع، سرعة، دفع، بوابة
    const stat = h('div', { class: 'cr-deck cr-ctl', id: 'crDeck' }, [
      h('div', { class: 'd' }, [h('b', { id: 'dAlt', text: '0' }), h('span', { text: 'ارتفاع م' })]),
      h('div', { class: 'd' }, [h('b', { id: 'dSpd', text: '0' }), h('span', { text: 'سرعة كم/س' })]),
      h('div', { class: 'd' }, [h('b', { id: 'dThr', text: '50' }), h('span', { text: 'دفع %' })]),
      h('div', { class: 'd' }, [h('b', { id: 'dGate', text: '1' }), h('span', { text: 'بوابة' })]),
    ]);
    S.jx = 0; S.jy = 0; S.thr = 0.5;
    let pid = null;
    const mv = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width * 0.34;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy); if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      S.jx = dx / R; S.jy = -dy / R; pushInput();
      knob.style.transform = 'translate(calc(-50% + ' + Math.round(dx) + 'px), calc(-50% + ' + Math.round(dy) + 'px))';
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); try { joy.setPointerCapture(e.pointerId); } catch (x) {} pid = e.pointerId; mv(e); });
    joy.addEventListener('pointermove', (e) => { if (pid === e.pointerId) mv(e); });
    const end = (e) => { if (pid !== e.pointerId) return; pid = null; S.jx = 0; S.jy = 0; pushInput(); knob.style.transform = 'translate(-50%,-50%)'; };
    joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
    let tid = null;
    const tm = (e) => { const r = thr.getBoundingClientRect(); S.thr = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)); thrFill.style.height = Math.round(S.thr * 100) + '%'; pushInput(); };
    thr.addEventListener('pointerdown', (e) => { e.preventDefault(); try { thr.setPointerCapture(e.pointerId); } catch (x) {} tid = e.pointerId; tm(e); });
    thr.addEventListener('pointermove', (e) => { if (tid === e.pointerId) tm(e); });
    thr.addEventListener('pointerup', () => { tid = null; }); thr.addEventListener('pointercancel', () => { tid = null; });
    wrap.appendChild(joy); wrap.appendChild(thr); wrap.appendChild(stat);
    wrap.appendChild(h('div', { class: 'cr-pilotnote', text: 'القائد هو اللي بيقود، الطيار الآلي أو زميلك' }));
    return wrap;
  }
  async function reportFlight(fl) {
    if (!S.code || S.reporting) return;
    S.reporting = true;
    try {
      const r = await api('/api/games/crew/room/' + S.code + '/act', { type: 'fly', x: +fl.x.toFixed(1), y: +fl.y.toFixed(1), z: +fl.z.toFixed(1), yaw: +fl.yaw.toFixed(3), speed: +fl.speed.toFixed(1), throttle: +fl.throttle.toFixed(2) });
      const vw = r.body && r.body.view;
      if (vw && r.body.error === 'too_fast' && S.scene && S.scene.resync) S.scene.resync(vw.flight);
      if (vw) { S.view = vw; if (S.scene) S.scene.update(vw); if (vw.phase === 'done') afterView(); }
    } catch (e) { /* الطلب الجاي بيعوّض */ } finally { S.reporting = false; }
  }
  function pushInput() { if (S.out && S.scene && S.scene.setInput) S.scene.setInput(S.jx || 0, S.jy || 0, S.thr); }
  // دفع المحرك في وضع الكابينة: زرارين بدل السلايدر
  function nudgeThr(d) {
    S.thr = Math.max(0, Math.min(1, (typeof S.thr === 'number' ? S.thr : 0.5) + d));
    pushInput();
    const el = document.getElementById('ciThrVal'); if (el) el.textContent = Math.round(S.thr * 100);
    const t = document.getElementById('dThr'); if (t) t.textContent = Math.round(S.thr * 100);
  }

  function toggleOut() {
    S.out = !S.out;
    if (root) root.classList.toggle('cr-out', S.out);
    const b = document.getElementById('crViewBtn'); if (b) b.textContent = S.out ? 'كابينة' : 'منظر برّه';
    drop3d(); ensure3d();
  }

  function ringHtml(pct, color) {
    const r = 22, C = 2 * Math.PI * r, dash = C * 0.75;
    return '<svg viewBox="0 0 56 56" style="width:56px;height:56px;display:block;transform:rotate(135deg)">'
      + '<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="6" stroke-dasharray="' + dash + ' ' + C + '" stroke-linecap="round"/>'
      + '<circle cx="28" cy="28" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="6" stroke-dasharray="' + (dash * Math.max(0, Math.min(100, pct)) / 100) + ' ' + C + '" stroke-linecap="round"/></svg>';
  }

  function updateFlight(v) {
    if (!root) return;
    v = v || {};
    const left = Math.max(0, Math.round(((v.durationMs || 0) - (v.t || 0)) / 1000));
    const strip = document.getElementById('crStrip');
    const mmss = (sec) => { const m = Math.floor(sec / 60), r = sec % 60; return m + ':' + (r < 10 ? '0' : '') + r; };
    if (strip) {
      strip.replaceChildren(
        h('span', {}, [h('span', { class: 'k', text: TXT.time }), ' ', h('b', { dir: 'ltr', text: mmss(left) })]),
        h('i', { class: 'sep' }),
        h('span', {}, [h('span', { class: 'k', text: TXT.passengers }), ' ', h('b', { dir: 'ltr', text: String(v.passengers || 0) })]),
        h('i', { class: 'sep' }),
        h('span', {}, [h('span', { class: 'k', text: TXT.handled }), ' ', h('b', { dir: 'ltr', text: String(v.resolved || 0) })]),
        h('i', { class: 'sep' }),
        h('span', {}, [h('span', { class: 'k', text: TXT.route }), ' ', h('b', { dir: 'ltr', text: Math.round((v.progress || 0) * 100) + '%' })])
      );
    }
    const resEl = document.getElementById('crRes');
    const evs0 = v.events || [];
    if (resEl) {
      const lamp = (k) => evs0.some((e) => e.kind === k);
      const fuelHot = lamp('fuel_leak');
      const hullHot = lamp('engine_fire') || lamp('bird');
      const cabinHot = lamp('hungry') || lamp('unruly');
      resEl.replaceChildren(
        h('span', { class: fuelHot ? 'hot' : '' }, [h('span', { class: 'k', text: TXT.fuel }), ' ', h('b', { dir: 'ltr', text: Math.round(v.fuel || 0) + '%' })]),
        h('i', { class: 'sep' }),
        h('span', { class: hullHot ? 'hot' : '' }, [h('span', { class: 'k', text: TXT.hull }), ' ', h('b', { dir: 'ltr', text: Math.round(v.integrity || 0) + '%' })]),
        h('i', { class: 'sep' }),
        h('span', { class: cabinHot ? 'hot' : '' }, [h('span', { class: 'k', text: TXT.cabin }), ' ', h('b', { dir: 'ltr', text: Math.round(v.cabin || 0) + '%' })])
      );
    }
    const evs = evs0;
    const evBox = document.getElementById('crEvents');
    if (evBox) {
      if (!evs.length) evBox.replaceChildren(h('p', { class: 'cr-sub', text: TXT.noEvents }));
      else {
        evBox.replaceChildren(...evs.map((e) => {
          const mine = S.me && e.need === S.me.role;
          const seen = S.evSeen[e.id] || (S.evSeen[e.id] = { deadline: Date.now() + e.leftMs, total: Math.max(1, e.deadline - e.createdAt) });
          const frac = Math.max(0, Math.min(1, (seen.deadline - Date.now()) / seen.total));
          const C = 2 * Math.PI * 14;
          return h('div', { class: 'cr-ev' }, [
            h('div', { class: 'ic', html: svg(EVENT_ICON[e.kind] || 'person', 20) }),
            h('div', { class: 'mid' }, [
              h('div', { class: 't', text: e.label }),
              h('div', { class: 'm' }, [h('span', { class: 'cr-chip', text: e.needLabel }), mine ? h('span', { text: '— دورك' }) : null]),
            ]),
            h('div', { class: 'ring' }, [
              h('div', { html: '<svg viewBox="0 0 34 34"><circle cx="17" cy="17" r="14" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="4"/><circle cx="17" cy="17" r="14" fill="none" stroke="#ff8a6b" stroke-width="4" stroke-dasharray="' + (C * frac) + ' ' + C + '" stroke-linecap="round"/></svg>' }),
              h('span', { id: 'crt-' + e.id, text: String(Math.ceil(Math.max(0, seen.deadline - Date.now()) / 1000)) }),
            ]),
            h('button', { class: 'cr-btn' + (mine ? '' : ' ghost'), type: 'button', text: mine ? TXT.solve : TXT.cover, onclick: () => solveEvent(e.id) }),
          ]);
        }));
      }
    }
    const tasksEl = document.getElementById('crTasks');
    if (tasksEl) {
      tasksEl.replaceChildren(...Object.keys(TASKS).map((k) => {
        const t = TASKS[k];
        const mine = S.me && t.role === S.me.role;
        const used = S.me && S.me.tasks && S.me.tasks[k] ? S.me.tasks[k].n : 0;
        return h('button', { class: 'cr-task' + (mine ? ' mine' : ''), type: 'button', onclick: () => doTask(k) }, [
          h('span', { html: svg(t.icon, 20) }),
          h('span', { text: t.label }),
          h('span', { class: 'u', text: String(used) }),
        ]);
      }));
    }
    const crewEl = document.getElementById('crCrew');
    if (crewEl) {
      crewEl.replaceChildren(...(v.crew || []).map((c) => h('div', { class: 'cr-member' + (c.away ? ' away' : '') }, [
        h('span', { class: 'dot' }),
        h('span', { text: (c.name || c.username) + (c.bot ? ' · بوت' : '') }),
        h('span', { class: 'r', text: c.roleLabel + ' · ' + c.resolved }),
      ])));
    }
    const errEl = document.getElementById('crErr');
    if (errEl) errEl.replaceChildren(S.err ? h('div', { class: 'cr-bad', text: S.err }) : h('span'));
    if (S.beta) isoUpdate(v);
  }

  async function solveEvent(id) {
    if (S.busy) return;
    S.busy = true;
    const r = await api('/api/games/crew/room/' + S.code + '/act', { type: 'resolve', eventId: id });
    S.busy = false;
    if (r.status === 200) { S.view = r.body.view; beep(r.body.onRole ? 880 : 480, 90); afterView(); }
    else if (r.body && r.body.view) { S.view = r.body.view; afterView(); }
  }

  async function doTask(k) {
    if (S.busy) return;
    S.busy = true;
    const r = await api('/api/games/crew/room/' + S.code + '/act', { type: k });
    S.busy = false;
    if (r.status === 200) { S.view = r.body.view; beep(620, 80); afterView(); }
    else {
      S.err = r.body && r.body.error === 'cooldown' ? TXT.cd : r.body && r.body.error === 'no_uses' ? TXT.done : '';
      if (r.body && r.body.view) S.view = r.body.view;
      afterView();
    }
  }

  function afterView() {
    if (!S.view) return;
    if (S.view.phase === 'done') {
      const o = S.view.outcome || {};
      // مشهد التحطم تحت الماء قبل شاشة النتيجة، مرة واحدة للجولة.
      // مش بنبعت حالة النهاية للمشهد: الركاب لازم يفضلوا قاعدين باينين وهو بيغرق.
      if (!o.win && S.scene && !S.crashPlayed && typeof S.scene.crash === 'function') {
        S.crashPlayed = true;
        stopPoll();
        const rt = document.getElementById('crRoot');
        if (rt) rt.classList.add('cr-crash');
        S.scene.crash(() => { if (rt) rt.classList.remove('cr-crash'); drop3d(); finishUp(); });
        return;
      }
      S.screen = 'result'; stopPoll(); drop3d(); finishUp(); return;
    }
    S.crashPlayed = false;
    if (S.scene) S.scene.update(S.view);
    render();
  }

  async function finishUp() {
    const r = await api('/api/games/crew/room/' + S.code + '/finish', {});
    if (r.status === 200) {
      S.view = r.body;
      const o = r.body.outcome || {};
      if ((o.score || 0) > S.best) { S.best = o.score; try { localStorage.setItem('wasla.crew.best', String(S.best)); } catch (e) {} }
      beep(o.win ? 880 : 300, 200);
    }
    render();
  }

  // ---- النتيجة ----
  function resultScreen(body) {
    const v = S.view || {};
    const o = v.outcome || {};
    const coins = (v.reward && v.reward.coins) || 0;
    const total = Math.max(1, (o.handled || 0) + (o.failed || 0));
    const pct = Math.round(((o.handled || 0) / total) * 100);
    body.appendChild(h('div', { class: 'cr-card cr-res' }, [
      h('h3', { class: 'cr-h ' + (o.win ? 'ok' : 'bad'), text: o.win ? TXT.win : 'تحطمت الطائرة!' }),
      h('p', { class: 'cr-sub', text: o.win ? (o.reason || '') : 'هل تريد بدء جولة أخرى؟' }),
      h('div', { class: 'cr-stars', text: '★'.repeat(o.stars || 0) + '☆'.repeat(3 - (o.stars || 0)) }),
      h('div', { class: 'cr-pills' }, [
        h('div', { class: 'cr-pill' }, [h('b', {}, [num(o.score || 0)]), h('span', { text: TXT.score })]),
        h('div', { class: 'cr-pill gold' }, [h('b', {}, [num(coins)]), h('span', { text: 'عملة' })]),
      ]),
      h('div', { class: 'cr-prog' + (o.win ? '' : ' bad') }, [h('i', { style: 'width:' + pct + '%' })]),
      h('p', { class: 'cr-note', text: TXT.handled + ' ' + (o.handled || 0) + ' · ' + TXT.failed + ' ' + (o.failed || 0) + (v.reward ? ' · +' + v.reward.xp + ' نقطة · ' + TXT.saved : '') }),
      h('div', { class: 'cr-btns' }, [
        h('button', { class: 'cr-b2', type: 'button', text: TXT.again, onclick: () => { S.screen = 'menu'; S.code = ''; S.view = null; render(); } }),
        h('button', { class: 'cr-b3', type: 'button', text: 'العودة للصفحة الرئيسية', onclick: leave }),
      ]),
      (v.crew || []).length ? h('div', { class: 'cr-team' }, (v.crew || []).slice(0, 3).map((c) => h('div', { class: 'cr-tm' }, [
        h('b', { text: (c.name || c.username || '').slice(0, 9) }),
        h('span', { text: c.roleLabel || '' }),
      ]))) : null,
    ]));
    const card = h('div', { class: 'cr-card', id: 'crBoard' }, []);
    body.appendChild(card);
    boardEl = card;
    loadBoard();
  }

  // ---- واجهة المنظر الإيزومتريك (النسخة التجريبية) ----
  function setFps(txt) {
    const a = document.getElementById('crFps'); if (a) a.textContent = txt;
    const b = document.getElementById('ciFps2'); if (b) b.textContent = txt;
    const c = document.getElementById('crFps'); if (c && !S.dbg) c.style.display = 'none';
  }

  function isoJoystick() {
    const knob = h('b');
    const joy = h('div', { class: 'ci-joy', id: 'ciJoy' }, [knob]);
    let pid = null;
    const mv = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width * 0.36;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      if (S.scene && S.scene.setMove) S.scene.setMove(dx / R, -dy / R);
      knob.style.transform = 'translate(' + Math.round(dx) + 'px,' + Math.round(dy) + 'px)';
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); try { joy.setPointerCapture(e.pointerId); } catch (x) {} pid = e.pointerId; mv(e); });
    joy.addEventListener('pointermove', (e) => { if (pid === e.pointerId) mv(e); });
    const end = (e) => {
      if (pid !== e.pointerId) return;
      pid = null;
      if (S.scene && S.scene.setMove) S.scene.setMove(0, 0);
      knob.style.transform = '';
    };
    joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
    return joy;
  }

  function isoActs() {
    const mk = (a, icon, label) => {
      const b = h('button', { type: 'button', 'data-a': a, 'aria-label': label, html: svg(icon, 22) });
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('on');
        if (a === 'dash') { if (S.scene && S.scene.setDash) S.scene.setDash(true); }
        else if (S.scene && S.scene.hold) { S.scene.hold(a); beep(420, 40); }
      });
      const up = () => {
        b.classList.remove('on');
        if (a === 'dash') { if (S.scene && S.scene.setDash) S.scene.setDash(false); }
        else if (S.scene && S.scene.release) S.scene.release();
      };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
      return b;
    };
    const slots = h('div', { class: 'ci-slots' }, [
      h('div', { class: 'ci-slot', id: 'ciSlot1' }, [h('span', { id: 'ciSlot1i', html: svg('spray', 15) })]),
      h('div', { class: 'ci-slot', id: 'ciSlot2' }, [h('span', { id: 'ciSlot2i', html: svg('tray', 15) })]),
    ]);
    return h('div', { class: 'ci-actsbox' }, [
      h('div', { class: 'ci-acts' }, [mk('wrench', 'wrench', TXT.tasks), mk('spray', 'spray', TXT.lampEngine), mk('hand', 'hand', TXT.solve), mk('dash', 'run', TXT.walkHint)]),
      slots,
    ]);
  }

  function isoFlight(body) {
    root.classList.add('ci');
    const ringSvg = '<svg viewBox="0 0 64 64" style="width:64px;height:64px;display:block">'
      + '<circle cx="32" cy="32" r="27" fill="rgba(8,15,24,.55)" stroke="rgba(255,255,255,.22)" stroke-width="6"/>'
      + '<circle id="ciRing" cx="32" cy="32" r="27" fill="none" stroke="#4ee087" stroke-width="6" stroke-linecap="round" stroke-dasharray="0 170" transform="rotate(-90 32 32)"/>'
      + '</svg>';
    const chuteRow = h('div', { class: 'ci-chutes', id: 'ciLives' }, [0, 1, 2, 3, 4].map((i) => h('i', { class: 'on', html: svg('chute', 15) })));
    body.appendChild(h('div', { class: 'ci-hud' }, [
      h('div', { class: 'ci-smoke', id: 'ciSmoke' }),
      h('div', { class: 'ci-fire', id: 'ciFire' }),
      h('div', { class: 'ci-power', id: 'ciPower' }),
      h('div', { class: 'ci-thr' }, [
        h('button', { type: 'button', 'aria-label': 'دفع أكثر', text: '+', onclick: () => nudgeThr(0.1) }),
        h('b', { id: 'ciThrVal', text: '50' }),
        h('button', { type: 'button', 'aria-label': 'دفع أقل', text: '−', onclick: () => nudgeThr(-0.1) }),
      ]),
      h('div', { class: 'cr-deck', id: 'crDeck' }, [
        h('div', { class: 'd' }, [h('b', { id: 'dAlt', text: '0' }), h('span', { text: 'ارتفاع م' })]),
        h('div', { class: 'd' }, [h('b', { id: 'dSpd', text: '0' }), h('span', { text: 'سرعة كم/س' })]),
        h('div', { class: 'd' }, [h('b', { id: 'dThr', text: '50' }), h('span', { text: 'دفع %' })]),
        h('div', { class: 'd' }, [h('b', { id: 'dGate', text: '1' }), h('span', { text: 'بوابة' })]),
      ]),
      h('div', { class: 'ci-top' }, [
        h('div', { class: 'ci-score' }, [
          h('b', { id: 'ciScore', text: '0' }),
          h('span', { id: 'ciCoins', text: '٠ عملة' }),
        ]),
        h('div', { class: 'ci-ico' }, [
          h('button', { type: 'button', 'aria-label': TXT.sound, html: SPK(S.sound), onclick: () => { S.sound = !S.sound; try { localStorage.setItem('wasla.crew.sound', S.sound ? 'on' : 'off'); } catch (e) {} beep(660, 80); render(); } }),
          h('button', { type: 'button', 'aria-label': 'منظر برّه', html: svg('wing', 16), onclick: toggleOut }),
        ]),
      ]),
      h('div', { class: 'ci-alert', id: 'ciAlert' }, [h('div', { id: 'ciAlertTxt', text: '' })]),
      h('div', { class: 'ci-clock', id: 'ciClock', text: '٠:٠٠' }),
      h('div', { class: 'ci-hearts', id: 'ciHearts' }, [0, 1, 2].map((i) => h('i', { class: 'on', html: '❤' }))),
      h('div', { class: 'ci-path', id: 'ciPath' }, [
        h('u', { id: 'ciProgFill' }),
        h('b', { id: 'ciPlane', html: svg('plane', 13) }),
        h('i', { class: 'm1' }), h('i', { class: 'm2' }), h('i', { class: 'm3' }),
      ]),
      chuteRow,
      h('div', { class: 'ci-side' }, [
        h('div', { class: 'ci-bar hot' }, [
          h('i', { id: 'ciBarA' }),
          h('b', { class: 'ef f', text: 'F' }),
          h('u', { class: 'ef e', text: 'E' }),
          h('s', { class: 'ef pin', id: 'ciFuelPin' }),
        ]),
        h('div', { class: 'ci-bar cool' }, [h('i', { id: 'ciBarB' })]),
      ]),
      h('div', { class: 'ci-cards', id: 'ciCards' }),
      h('div', { class: 'ci-hint', id: 'ciHint' }),
      h('div', { class: 'ci-hold', id: 'ciHold', html: ringSvg }),
      h('div', { class: 'ci-bottom' }, [isoJoystick(), isoActs()]),
      (S.dbg ? h('div', { class: 'ci-fps2', id: 'ciFps2', text: '— fps' }) : null),
      h('div', { class: 'ci-rotate', id: 'ciRotate' }, [
        h('div', { class: 'ci-rot-ico', html: '<svg viewBox="0 0 64 64" aria-hidden="true" style="width:64px;height:64px"><rect x="20" y="8" width="24" height="48" rx="5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M40 40a14 14 0 1 0-4-9" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M36 24l6 6 5-7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>' }),
        h('b', { text: 'لف الموبايل بالعرض' }),
        h('span', { text: 'اللعبة متصممة أفقي' }),
      ]),
      h('div', { id: 'crErr' }),
    ]));
    updateFlight(S.view || {});
    lockLandscape(S.code);
    checkOrientation();
    if (!S.isoRaf) S.isoRaf = requestAnimationFrame(isoTick);
  }

  function checkOrientation() {
    if (!S.beta) return;
    const el = document.getElementById('ciRotate');
    if (!el) return;
    const portrait = window.innerHeight > window.innerWidth * 1.02;
    el.classList.toggle('on', portrait);
  }
  window.addEventListener('resize', checkOrientation);
  window.addEventListener('orientationchange', () => setTimeout(checkOrientation, 250));

  function isoAct(act, t) {
    if (act === 'cabinet') { beep(780, 110); return; }
    if (act === 'take') { beep(700, 80); return; }
    if (!t) return;
    if (t.kind === 'event') solveEvent(t.id);
    else if (t.kind === 'task' && t.task) doTask(t.task);
  }

  function isoUpdate(v) {
    if (!S.beta || !root) return;
    v = v || {};
    const fuel = Math.max(0, Math.min(100, v.fuel || 0));
    const cab = Math.max(0, Math.min(100, v.cabin || 0));
    const hull = Math.max(0, Math.min(100, v.integrity || 0));
    const a = document.getElementById('ciBarA'); if (a) a.style.height = Math.round(fuel) + '%';
    const pin = document.getElementById('ciFuelPin'); if (pin) pin.style.bottom = Math.max(0, Math.min(100, Math.round(fuel))) + '%';
    const b = document.getElementById('ciBarB'); if (b) b.style.height = Math.round(cab) + '%';
    const pct = Math.round((v.progress || 0) * 100);
    const pf = document.getElementById('ciProgFill'); if (pf) pf.style.width = pct + '%';
    const pl = document.getElementById('ciPlane'); if (pl) pl.style.left = 'calc(' + pct + '% - 8px)';
    const sc = document.getElementById('ciScore'); if (sc) sc.textContent = String(Math.round(v.score || 0));
    const cn = document.getElementById('ciCoins'); if (cn) cn.textContent = String(Math.round(v.coins || 0)) + ' عملة';
    const ck = document.getElementById('ciClock');
    if (ck) {
      const left = Math.max(0, Math.round(((v.durationMs || 0) - (v.t || 0)) / 1000));
      ck.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
      ck.classList.toggle('low', left <= 45);
    }
    const hs = document.querySelectorAll('#ciHearts i');
    const lives = typeof v.lives === 'number' ? v.lives : 3;
    for (let i = 0; i < hs.length; i++) hs[i].classList.toggle('on', i < lives);
    // صف الباراشوتات: ٥ في أول الجولة، وواحد بيبقى رمادي كل ما راكب يسقط
    const chs = document.querySelectorAll('#ciLives i');
    const chutes = typeof v.chutes === 'number' ? v.chutes : 5;
    for (let i = 0; i < chs.length; i++) chs[i].classList.toggle('on', i < chutes);
    // كروت المهام
    const box = document.getElementById('ciCards');
    if (box) {
      const evs = (v.events || []).slice(0, 4);
      if (evs.length) {
        box.replaceChildren(...evs.map((e) => {
          const urgent = e.leftMs < 9000;
          return h('div', { class: 'ci-card' + (urgent ? ' urgent' : '') + (e.kind === 'power' ? ' power' : '') }, [
            h('span', { class: 'ic', html: svg(EVENT_ICON[e.kind] || 'person', 16) }),
            h('div', { class: 'txt' }, [h('b', { text: SHORT_LABEL[e.kind] || e.label }), h('small', { text: e.needLabel + ' · ' + Math.ceil(e.leftMs / 1000) + TXT.sec })]),
          ]);
        }));
      } else {
        const mine = Object.keys(TASKS).filter((k) => S.me && TASKS[k].role === S.me.role);
        box.replaceChildren(...(mine.length ? mine : Object.keys(TASKS)).map((k) => h('div', { class: 'ci-card mission' }, [
          h('span', { class: 'ic', html: svg(TASKS[k].icon, 16) }),
          h('div', { class: 'txt' }, [h('b', { text: 'مهامك' }), h('small', { text: TASKS[k].label })]),
        ])));
      }
    }
    // شريط الإنذار الأحمر
    const evs = v.events || [];
    const fresh = evs.find((e) => !S.alertSeen || !S.alertSeen[e.id]);
    if (fresh) {
      S.alertSeen = S.alertSeen || {};
      evs.forEach((e) => { S.alertSeen[e.id] = 1; });
      const t = document.getElementById('ciAlertTxt');
      const al = document.getElementById('ciAlert');
      if (t) t.textContent = '⚠ ' + (SHORT_LABEL[fresh.kind] || fresh.label);
      if (al) {
        al.classList.toggle('danger', fresh.kind === 'engine_fire');
        al.classList.add('on');
        if (S.alertT) clearTimeout(S.alertT);
        S.alertT = setTimeout(() => al.classList.remove('on'), 6000);
      }
    }
    const fire = evs.some((e) => e.kind === 'engine_fire');
    const f = document.getElementById('ciFire'); if (f) f.style.opacity = fire ? '1' : '0';
    const pw = evs.some((e) => e.kind === 'power');
    const pwEl = document.getElementById('ciPower'); if (pwEl) pwEl.classList.toggle('on', pw);
  }

  function isoTick() {
    S.isoRaf = 0;
    if (!root || !S.beta || S.screen !== 'flight' || !S.scene || !S.scene.state) return;
    const st = S.scene.state();
    const holdEl = document.getElementById('ciHold');
    if (holdEl) {
      if (st.hold > 0.02 && st.near) {
        holdEl.classList.add('on');
        holdEl.style.left = Math.round(st.screen.x) + 'px';
        holdEl.style.top = Math.round(st.screen.y) + 'px';
        const r = document.getElementById('ciRing');
        if (r) r.setAttribute('stroke-dasharray', (Math.min(1, st.hold) * 170).toFixed(1) + ' 170');
      } else holdEl.classList.remove('on');
    }
    const hint = document.getElementById('ciHint');
    if (hint) {
      let t = '';
      if (st.needExt) t = TXT.needExt;
      else if (st.near) t = TXT.hold + ' · ' + st.near.label;
      hint.textContent = t;
      hint.classList.toggle('on', !!t);
    }
    const sm = document.getElementById('ciSmoke'); if (sm) sm.style.opacity = String(st.smoke || 0);
    const sl = document.getElementById('ciSlot1');
    if (sl) sl.classList.toggle('on', !!(st.hasExt || st.inHand));
    const s2 = document.getElementById('ciSlot2');
    if (s2) s2.classList.toggle('on', (st.cartLoaded || 0) > 0);
    S.isoRaf = requestAnimationFrame(isoTick);
  }

  // ---- كابينة ٣D (Three.js محلي في الريبو) ----
  function ensure3d() {
    const host = document.getElementById('cr3d');
    if (!host) return;
    if (S.scene && S.sceneHost === host && S.sceneMode === !!S.out) { S.scene.update(S.view); return; }
    if (S.scene) drop3d();
    if (S.sceneLoading) return;
    S.sceneLoading = true;
    const wantOut = !!S.out;
    const mod = wantOut ? '/games/crew/sky3d.js?v=14' : (S.beta ? '/games/crew/walk3d.js?v=7' : '/games/crew/scene3d.js?v=14');
    import(mod).then((m) => {
      S.sceneLoading = false;
      const el = document.getElementById('cr3d');
      if (!el) return;
      if (wantOut !== !!S.out) { ensure3d(); return; }
      const onFps = (fps) => setFps((fps || '—') + ' fps');
      const v = S.view || {};
      const isPilot = !!(v.me && v.me.role === 'captain');
      if (S.beta && !wantOut) {
        S.scene = m.createIso(el, {
          reduce: reduce(),
          onFps: (fps) => setFps((fps || '—') + ' fps'),
          onAct: (act, t) => isoAct(act, t),
        });
        S.sceneHost = el; S.sceneMode = wantOut;
        S.scene.update(S.view || {});
        if (!S.isoRaf) S.isoRaf = requestAnimationFrame(isoTick);
        return;
      }
      S.scene = wantOut ? m.createSky(el, {
        reduce: reduce(), route: v.route || null, pilot: isPilot && v.mode === '3d', start: v.flight || null,
        onFps: (fps, low) => setFps((fps || '—') + ' fps' + (low ? ' · جودة خفيفة' : '')),
        onReport: (fl) => reportFlight(fl),
        onHud: (hd) => { const a = document.getElementById('crArrow'), t = document.getElementById('crNavTxt'); if (a) a.style.transform = 'rotate(' + Math.round(hd.rel * 180 / Math.PI) + 'deg)'; if (t) t.textContent = (hd.runway ? 'المدرج' : 'البوابة ' + (((S.view && S.view.flight && S.view.flight.gate) || 0) + 1)) + ' · ' + hd.dist + ' م'; },
      }) : m.createCabin(el, { reduce: reduce(), onFps });
      S.sceneHost = el; S.sceneMode = wantOut;
      S.scene.update(S.view);
      if (wantOut) {
        pushInput();
        S.fstat = setInterval(() => {
          const f = S.scene && S.scene.flight;
          if (!f) return;
          const put = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
          put('dAlt', Math.round(f.y));
          put('dSpd', Math.round(f.speed * 2.4));
          put('dThr', Math.round((f.throttle || 0) * 100));
          put('dGate', ((S.view && S.view.flight && S.view.flight.gate) || 0) + 1);
        }, 250);
      }
    }).catch(() => {
      S.sceneLoading = false;
      const el = document.getElementById('cr3d');
      if (el) el.innerHTML = '<div class="cr-bad" style="margin:8px">الشاشة ٣D مش قادرة تفتح على الجهاز ده</div>';
    });
  }

  function drop3d() {
    if (S.fstat) { clearInterval(S.fstat); S.fstat = 0; }
    if (S.isoRaf) { cancelAnimationFrame(S.isoRaf); S.isoRaf = 0; }
    if (S.scene) { try { S.scene.dispose(); } catch (e) {} S.scene = null; S.sceneHost = null; }
  }

  // ---- الپولنج ----
  function startPoll() { stopPoll(); S.poll = setInterval(poll, 900); poll(); }
  function stopPoll() { if (S.poll) { clearInterval(S.poll); S.poll = 0; } }

  async function poll() {
    if (!S.code || S.screen === 'menu') return;
    const r = await api('/api/games/crew/room/' + S.code);
    if (r.status !== 200) {
      if (r.status === 403 || r.status === 404) { stopPoll(); drop3d(); S.screen = 'menu'; S.code = ''; S.view = null; S.err = 'الغرفة اتقفلت'; render(); }
      return;
    }
    S.view = r.body; S.me = r.body.me || S.me; S.err = '';
    // عدّادات الإنذارات: نحسب الموعد المحلي من وقت السيرفر
    const fresh = {};
    (r.body.events || []).forEach((e) => {
      const prev = S.evSeen[e.id];
      fresh[e.id] = prev || { deadline: Date.now() + e.leftMs, total: Math.max(1, e.deadline - e.createdAt) };
    });
    S.evSeen = fresh;
    if (S.scene) S.scene.update(S.view);
    if (r.body.phase === 'flying' && S.screen === 'lobby') { S.screen = 'flight'; render(); return; }
    if (r.body.phase === 'done' && S.screen !== 'result') { afterView(); return; }
    render();
  }

  window.WaslaCrew = {
    open(opts) {
      S.beta = !!(opts && opts.beta);
      try { S.dbg = /(?:^|[?&])dbg=1(?:&|$)/.test(location.search); } catch (e) { S.dbg = false; } S.outInit = false; mount(); S.screen = 'menu'; S.code = ''; S.view = null; S.err = ''; S.evSeen = {}; render(); },
    close: leave,
    state: () => ({ screen: S.screen, code: S.code, view: S.view, me: S.me }),
  };
})();
