// «محاكي التوصيل» — محاكي توصيل بالعرض من فوق: تستلم الطلب، تسوق، وتوصّل قبل الوقت.
// السيرفر هو اللي بيحسب النقط والمكافأة من وقائع الجولة (طلبات، سلامة، تصادمات، مدة).
(function () {
  'use strict';
  if (window.WaslaDelivery) return;

  const TXT = {
    title: 'محاكي التوصيل',
    sub: 'استلم الطلب، سوق بسرعة، وسلّم قبل الوقت',
    play: 'ابدأ الشيفت',
    again: 'شيفت تاني',
    menu: 'القائمة',
    back: 'رجوع',
    how: 'إزاي أسوق؟',
    ok: 'فهمت',
    board: 'أحسن السواقين',
    sound: 'الصوت',
    tutTitle: 'خطوتين وتوصل',
    tut1: '١. علّم على الطلب الأصفر، اقرب منه واستلمه',
    tut2: '٢. بعدها علّم على العنوان الأخضر، سلّم هناك',
    tut3: '٣. خليك على الأسفلت — الخبط في العمارة بيقلل السلامة',
    time: 'الوقت',
    orders: 'طلبات',
    safety: 'سلامة',
    pickup: 'استلم الطلب',
    drop: 'سلّم الطلب',
    pickupDone: 'الطلب معاك',
    delivered: 'تم التسليم',
    crash: 'خبطة!',
    over: 'خلص الشيفت',
    score: 'النقط',
    rateTime: 'الوقت',
    rateSafe: 'السلامة',
    rateAcc: 'الدقة',
    saved: 'النتيجة اتحفظت',
    offline: 'مش قادر أحفظ النتيجة دلوقتي',
    cap: 'وصلت سقف شيفتات النهاردة — كمّل بكرة',
    you: 'رصيدك',
    loading: 'بجيب الترتيب…',
    noplayers: 'مفيش حد ساق لسه — كن الأول',
    gas: 'بنزين',
    brake: 'فرامل',
    left: 'شمال',
    right: 'يمين',
    kmh: 'كم/س',
    best: 'أفضل نتيجة',
    rules: 'قواعد الشيفت',
    r1: '٩٠ ثانية، وكل تسليم بيضيف ٨ ثواني',
    r2: '٨ طلبات كحد أقصى — الطلب الأصفر استلام والأخضر تسليم',
    r3: 'الخبطة بتنقص السلامة، والسلامة والوقت والدقة بيحددوا النجوم',
    wallet: 'رصيدك',
    stop: 'خلّص الشيفت',
    short: 'الشيفت قصير أوي — النتيجة متحفظتش',
  };

  const CFG = {
    world: 1500,
    cell: 250,
    road: 64,
    roundMs: 90000,
    maxOrders: 8,
    bonusMs: 8000,
    carR: 15,
    maxSpeed: 300,
    accel: 330,
    brakeDec: 620,
    turn: 2.7,
    zoom: 1.6,
  };

  const S = {
    screen: 'menu',
    sound: true,
    tut: false,
    roundId: '',
    startedAt: 0,
    orders: 0,
    safety: 100,
    crashes: 0,
    left: CFG.roundMs,
    best: 0,
    raf: 0,
    last: 0,
    target: null,
    phase: 'pickup',
    bestShown: 0,
  };

  try { S.sound = localStorage.getItem('wasla.delivery.sound') !== 'off'; } catch (e) { S.sound = true; }
  try { S.tut = localStorage.getItem('wasla.delivery.tut') === '1'; } catch (e) { S.tut = false; }
  try { S.best = Number(localStorage.getItem('wasla.delivery.best') || 0) || 0; } catch (e) { S.best = 0; }

  let root = null, cv = null, cx = null, ac = null, boardEl = null, tutEl = null;
  let world = null, car = null, st3d = null, st3dEl = null, keys = {}, steer = 0, gas = 0, brake = 0, crashAt = 0, shake = 0, flashT = 0, flashMsg = '', flashOk = true;
  const reduce = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const $ = (s) => (root ? root.querySelector(s) : null);
  const gameBase = new URL('.', document.currentScript.src);
  let orientationHeld = false;
  function lockLandscape() {
    if (!matchMedia('(pointer:coarse)').matches) return;
    const orientation = screen.orientation;
    if (!orientation || !orientation.lock) return;
    const round = S.roundId;
    orientation.lock('landscape').then(() => {
      if (S.screen === 'play' && S.roundId === round) orientationHeld = true;
      else if (S.screen !== 'play') orientation.unlock();
    }).catch(() => {});
  }
  function unlockLandscape() {
    if (!orientationHeld) return;
    orientationHeld = false;
    try { screen.orientation.unlock(); } catch (_) {}
  }
  function clearInputs() { keys = {}; steer = gas = brake = 0; }
  function holdControl(label, text, change, wide = false) {
    const pointers = new Set();
    return h('button', { class: 'dv-key' + (wide ? ' wide' : ''), type: 'button', 'aria-label': label, text,
      onpointerdown: (ev) => {
        if (ev.button !== 0) return;
        ev.currentTarget.setPointerCapture(ev.pointerId);
        pointers.add(ev.pointerId); change(true);
      },
      onlostpointercapture: (ev) => {
        pointers.delete(ev.pointerId); if (!pointers.size) change(false);
      },
    });
  }

  // أي رقم أو عدّاد بيتعرض في عزل LTR، عشان «0 / 8» متتقلبش في واجهة عربية
  function num(v) { const s = document.createElement('span'); s.dir = 'ltr'; s.style.unicodeBidi = 'isolate'; s.textContent = String(v); return s; }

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

  const SPK = (on) => on
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';

  function beep(freq, ms, type) {
    if (!S.sound) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = 0.05; o.connect(g); g.connect(ac.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (ms || 120) / 1000);
      o.stop(ac.currentTime + (ms || 120) / 1000 + 0.02);
    } catch (e) { /* الصوت مش حرج */ }
  }
  function buzz(ms) { try { if (navigator.vibrate && S.sound) navigator.vibrate(ms || 12); } catch (e) { /* ignore */ } }

  const CSS = [
    '#dvRoot{position:fixed;inset:0;z-index:78;background:radial-gradient(120% 80% at 50% 0%,#1d2333,#10141d 60%,#0a0d13);color:#f4f1ea;display:flex;flex-direction:column;font-family:inherit;direction:rtl}',
    '.dv-top{display:flex;align-items:center;gap:10px;padding:12px 14px;padding-top:calc(12px + env(safe-area-inset-top))}',
    '.dv-ico-btn{width:42px;height:42px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f4f1ea;font-size:17px;display:flex;align-items:center;justify-content:center;flex:none}',
    '.dv-title{flex:1;text-align:center;font-weight:900;font-size:17px}',
    '.dv-body{flex:1;min-height:0;overflow:auto;padding:6px 14px 22px;display:flex;flex-direction:column;gap:12px}',
    '.dv-card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:10px}',
    '.dv-sub{color:#b9c0d0;font-size:13.5px;line-height:1.7;margin:0}',
    '.dv-big{min-height:54px;border:0;border-radius:16px;padding:14px;font:900 17px inherit;font-family:inherit;background:linear-gradient(160deg,#8be08b,#4fb96a);color:#08170c}',
    '.dv-big.ghost{background:rgba(255,255,255,.08);color:#f4f1ea;border:1px solid rgba(255,255,255,.16)}',
    '.dv-big:active{transform:scale(.985)}',
    '.dv-lb{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.05)}',
    '.dv-lb.me{background:rgba(139,224,139,.16);border:1px solid rgba(139,224,139,.45)}',
    '.dv-lb b{width:26px;text-align:center;color:#8be08b}',
    '.dv-lbn{flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.dv-lbc{font-size:13px;opacity:.85}',
    '.dv-hud{display:flex;gap:8px;padding:0 14px 8px;flex-wrap:wrap}',
    '.dv-chip{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:6px 12px;font-size:13px;font-weight:800;display:flex;gap:6px;align-items:center}',
    '.dv-chip b{color:#8be08b}',
    '.dv-stage{position:relative;flex:1;min-height:0;margin:0 10px;border-radius:18px;overflow:hidden;border:1px solid rgba(255,255,255,.12);background:#151a24}',
    '.dv-cv{display:block;width:100%;height:100%;touch-action:none}',
    '.dv-3d{position:absolute;inset:0;z-index:0}',
    '.dv-stage.is3d .dv-cv{display:none}',
    '.dv-fps{position:absolute;bottom:6px;right:6px;z-index:3;font-size:11px;font-weight:800;padding:3px 7px;border-radius:8px;background:rgba(8,12,18,.6);color:#8be08b;pointer-events:none}',
    '.dv-arrow{position:absolute;top:8px;left:50%;transform:translateX(-50%);background:rgba(8,12,18,.72);border:1px solid rgba(255,255,255,.16);border-radius:999px;padding:5px 12px;font-size:12.5px;font-weight:800;display:flex;align-items:center;gap:6px;pointer-events:none;white-space:nowrap;max-width:92%}',
    '@media (max-width:340px){.dv-arrow{font-size:11.5px;padding:4px 9px}.dv-chip{font-size:12px;padding:5px 9px}}',
    '.dv-arrow-ico{display:inline-flex;transition:transform .12s linear}.dv-arrow-ico svg{width:22px;height:22px;display:block}',
    '.dv-flash{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);font-weight:900;font-size:19px;padding:8px 16px;border-radius:14px;opacity:0;transition:opacity .18s;pointer-events:none;white-space:nowrap}',
    '.dv-flash.on{opacity:1}',
    '.dv-flash.ok{background:rgba(139,224,139,.94);color:#08170c}',
    '.dv-flash.bad{background:rgba(255,124,124,.94);color:#2a0808}',
    '.dv-pad{display:flex;gap:10px;padding:10px 14px calc(12px + env(safe-area-inset-bottom))}',
    '.dv-key{flex:1;min-height:60px;border-radius:16px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.09);color:#f4f1ea;font:900 15px inherit;font-family:inherit;display:flex;align-items:center;justify-content:center}',
    '.dv-key{touch-action:none;user-select:none;-webkit-user-select:none}',
    '.dv-key.on{background:rgba(139,224,139,.26);border-color:#8be08b}',
    '.dv-key.wide{flex:1.5}',
    '.dv-tut{position:absolute;inset:0;background:rgba(6,8,12,.94);display:grid;place-items:center;padding:20px;z-index:6}',
    '.dv-tut .dv-card{max-width:340px;text-align:center;background:#151a24}',
    '.dv-rows{display:flex;flex-direction:column;gap:8px}',
    '.dv-row{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.05);border-radius:12px;padding:10px 12px}',
    '.dv-row span{flex:1;font-weight:800;font-size:14px}',
    '.dv-row i{font-style:normal;font-weight:900;color:#8be08b}',
    '.dv-stars{letter-spacing:2px;color:#ffd97a;font-size:15px}',
    '.dv-landhint{display:none}',
    '@media (orientation:portrait) and (pointer:coarse){.dv-landhint{display:block;flex-basis:100%;text-align:center;font-size:11px;background:#151e2b99;padding:3px 8px;border-radius:9px;margin:0;color:#e2efef}}',
    '@media (orientation:landscape) and (max-height:600px){#dvRoot.dv-play .dv-stage{position:absolute;inset:0;margin:0;border:0;border-radius:0}.dv-play .dv-top,.dv-play .dv-hud,.dv-play .dv-pad{z-index:2}.dv-play .dv-top{position:absolute;inset:0 0 auto;padding:4px max(12px,env(safe-area-inset-right)) 4px max(12px,env(safe-area-inset-left));padding-top:max(4px,env(safe-area-inset-top));background:linear-gradient(#0a131fdd,transparent)}.dv-play .dv-hud{position:absolute;top:calc(max(4px,env(safe-area-inset-top)) + 43px);right:max(12px,env(safe-area-inset-right));padding:0;gap:5px;pointer-events:none}.dv-play .dv-chip{padding:3px 8px;background:#0a131fcc}.dv-play .dv-arrow{top:calc(max(4px,env(safe-area-inset-top)) + 45px);left:max(12px,env(safe-area-inset-left));transform:none}.dv-play .dv-pad{position:absolute;bottom:0;left:0;right:0;display:grid;grid-template-columns:64px 64px 1fr 64px 76px;direction:ltr;padding:8px max(12px,env(safe-area-inset-right)) max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));pointer-events:none}.dv-play .dv-key{min-height:52px;background:#102137dc;pointer-events:auto}.dv-play .dv-key:active{background:#2c6647}.dv-play .dv-key:nth-child(3){grid-column:4}.dv-play .dv-fps{bottom:10px;right:auto;left:50%;transform:translateX(-50%)}}',
    '.dv-note{color:#b9c0d0;font-size:12.5px;text-align:center;margin:0}',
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
        // كل بلوك فيه ١–٢ عمارة، وبينهم ممر
        const parts = r() > 0.55 ? 2 : 1;
        for (let k = 0; k < parts; k++) {
          const w = (x1 - x0) / parts;
          const bx = x0 + k * w + 6, bw = w - 12;
          const by = y0 + 8, bh = y1 - y0 - 16;
          if (bw > 24 && bh > 24) buildings.push({ x: bx, y: by, w: bw, h: bh, tone: 0.5 + r() * 0.5 });
        }
      }
    }
    const spots = [];
    const pad = CFG.cell * 0.5;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (roads[i] < pad || roads[i] > CFG.world - pad || roads[j] < pad || roads[j] > CFG.world - pad) continue;
      spots.push({ x: roads[i], y: roads[j] });
    }
    return { roads, buildings, spots, n };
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

  function pickTarget(kind) {
    const from = car ? { x: car.x, y: car.y } : world.spots[0];
    const pool = nearSpots(CFG.cell * 1.6, from, kind === 'drop' ? world.pickup : null);
    const list = pool.length ? pool : world.spots;
    const s = list[Math.floor(Math.random() * list.length)];
    S.target = { x: s.x, y: s.y, kind };
    if (kind === 'pickup') world.pickup = s;
  }

  // ---------- الرسم ----------
  function draw() {
    if (!cv || !cx || !world || !car) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth, hh = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(hh * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(hh * dpr);
    }
    const Z = CFG.zoom;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, w, hh);
    const sx = shake > 0 && !reduce() ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0 && !reduce() ? (Math.random() - 0.5) * shake : 0;
    cx.scale(Z, Z);
    const vw = w / Z, vh = hh / Z;
    const camX = car.x - vw / 2 + sx, camY = car.y - vh / 2 + sy;

    cx.fillStyle = '#151a24';
    cx.fillRect(0, 0, vw, vh);
    // أسفلت الشوارع
    cx.fillStyle = '#232a37';
    for (const r of world.roads) {
      cx.fillRect(r - CFG.road / 2 - camX, -camY, CFG.road, CFG.world);
      cx.fillRect(-camX, r - CFG.road / 2 - camY, CFG.world, CFG.road);
    }
    // خطوط منتصف الطريق
    cx.strokeStyle = 'rgba(255,255,255,.18)';
    cx.lineWidth = 2;
    cx.setLineDash([14, 16]);
    for (const r of world.roads) {
      cx.beginPath(); cx.moveTo(r - camX, -camY); cx.lineTo(r - camX, CFG.world - camY); cx.stroke();
      cx.beginPath(); cx.moveTo(-camX, r - camY); cx.lineTo(CFG.world - camX, r - camY); cx.stroke();
    }
    cx.setLineDash([]);
    // العمارات
    for (const b of world.buildings) {
      if (b.x + b.w < camX - 60 || b.x > camX + vw + 60 || b.y + b.h < camY - 60 || b.y > camY + vh + 60) continue;
      const g = Math.round(56 + b.tone * 34);
      cx.fillStyle = 'rgb(' + g + ',' + (g + 10) + ',' + (g + 30) + ')';
      roundRect(b.x - camX, b.y - camY, b.w, b.h, 9); cx.fill();
      // سطح داخلي وشبابيك — بيدّي إحساس مدينة مش مربعات فاضية
      cx.fillStyle = 'rgba(255,255,255,.045)';
      roundRect(b.x - camX + 7, b.y - camY + 7, b.w - 14, b.h - 14, 6); cx.fill();
      cx.fillStyle = 'rgba(255,224,140,.5)';
      for (let wx = b.x + 16; wx < b.x + b.w - 14; wx += 26) {
        for (let wy = b.y + 16; wy < b.y + b.h - 14; wy += 30) {
          if (((wx + wy) / 2 | 0) % 3 === 0) continue;
          cx.fillRect(wx - camX, wy - camY, 8, 10);
        }
      }
      cx.strokeStyle = 'rgba(255,255,255,.08)'; cx.lineWidth = 1.5; roundRect(b.x - camX, b.y - camY, b.w, b.h, 9); cx.stroke();
    }
    // العلامة
    if (S.target) {
      const t = S.target, tx = t.x - camX, ty = t.y - camY;
      const pulse = reduce() ? 1 : 1 + Math.sin(Date.now() / 260) * 0.08;
      cx.beginPath();
      cx.arc(tx, ty, 26 * pulse, 0, Math.PI * 2);
      cx.fillStyle = t.kind === 'pickup' ? 'rgba(255,214,102,.22)' : 'rgba(139,224,139,.22)';
      cx.fill();
      cx.beginPath(); cx.arc(tx, ty, 15, 0, Math.PI * 2);
      cx.fillStyle = t.kind === 'pickup' ? '#ffd666' : '#8be08b';
      cx.fill();
      cx.fillStyle = '#0b1016'; cx.font = '900 13px system-ui,sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.fillText(t.kind === 'pickup' ? 'ط' : 'ع', tx, ty + 1);
    }
    // العربية
    const px = car.x - camX, py = car.y - camY;
    cx.save();
    cx.translate(px, py); cx.rotate(car.a);
    cx.fillStyle = '#eaf2ff';
    roundRect(-11, -16, 22, 32, 6); cx.fill();
    cx.fillStyle = '#4fb96a';
    roundRect(-8, -9, 16, 12, 4); cx.fill();
    cx.fillStyle = '#9fd8ff';
    roundRect(-9, 9, 18, 5, 2); cx.fill();
    cx.restore();
    // الظل تحت العربية
    cx.globalAlpha = 0.25; cx.fillStyle = '#000';
    cx.beginPath(); cx.ellipse(px, py + 6, 16, 10, 0, 0, Math.PI * 2); cx.fill();
    cx.globalAlpha = 1;
  }

  function roundRect(x, y, w, hh, r) {
    const rr = Math.min(r, w / 2, hh / 2);
    cx.beginPath();
    cx.moveTo(x + rr, y);
    cx.arcTo(x + w, y, x + w, y + hh, rr);
    cx.arcTo(x + w, y + hh, x, y + hh, rr);
    cx.arcTo(x, y + hh, x, y, rr);
    cx.arcTo(x, y, x + w, y, rr);
    cx.closePath();
  }

  // ---------- الحركة ----------
  function hitsBuilding(x, y) {
    const r = CFG.carR;
    for (const b of world.buildings) {
      if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) return b;
    }
    return null;
  }

  function step(dt) {
    if (S.screen !== 'play') return;
    const throttle = (keys.ArrowUp || keys.KeyW || gas) ? 1 : 0;
    const braking = (keys.ArrowDown || keys.KeyS || keys.Space || brake) ? 1 : 0;
    const steerIn = (keys.ArrowLeft || keys.KeyA || steer < 0 ? -1 : 0) + (keys.ArrowRight || keys.KeyD || steer > 0 ? 1 : 0);
    if (throttle) car.v += CFG.accel * dt;
    if (braking) car.v -= CFG.brakeDec * dt;
    if (!throttle && !braking) car.v -= car.v * 1.5 * dt;
    car.v = Math.max(-CFG.maxSpeed * 0.35, Math.min(CFG.maxSpeed, car.v));
    const grip = Math.min(1, Math.abs(car.v) / 90);
    car.a += steerIn * CFG.turn * dt * grip * (car.v < 0 ? -1 : 1);
    const nx = car.x + Math.cos(car.a) * car.v * dt;
    const ny = car.y + Math.sin(car.a) * car.v * dt;
    const hit = hitsBuilding(nx, ny);
    if (!hit) { car.x = nx; car.y = ny; }
    else {
      // بنرجّع العربية لأقرب حرف بره العمارة اللي خبطتها، عشان متعلقش جواها
      const cx0 = Math.max(hit.x, Math.min(nx, hit.x + hit.w));
      const cy0 = Math.max(hit.y, Math.min(ny, hit.y + hit.h));
      const dx = nx - cx0, dy = ny - cy0;
      if (Math.abs(dx) > Math.abs(dy)) car.x = hit.x + (dx >= 0 ? hit.w + CFG.carR + 2 : -CFG.carR - 2);
      else car.y = hit.y + (dy >= 0 ? hit.h + CFG.carR + 2 : -CFG.carR - 2);
      car.v = -car.v * 0.18;
      if (Date.now() - crashAt > 700) {
        crashAt = Date.now();
        S.crashes += 1;
        S.safety = Math.max(0, S.safety - 2);
        shake = 9; flash('خبطة!', false); beep(120, 160, 'square'); buzz(30);
        syncHud();
      }
    }
    car.x = Math.max(20, Math.min(CFG.world - 20, car.x));
    car.y = Math.max(20, Math.min(CFG.world - 20, car.y));
    if (shake > 0) shake = Math.max(0, shake - dt * 40);

    if (S.target) {
      const d = Math.hypot(S.target.x - car.x, S.target.y - car.y);
      if (d < 34) {
        if (S.phase === 'pickup') {
          S.phase = 'drop';
          pickTarget('drop');
          flash(TXT.pickupDone, true); beep(720, 110); buzz(15);
        } else {
          S.orders += 1;
          S.left = Math.min(CFG.roundMs + 30000, S.left + CFG.bonusMs);
          flash(TXT.delivered, true); beep(880, 130); buzz(15);
          if (S.orders >= CFG.maxOrders) { finish(); return; }
          S.phase = 'pickup';
          pickTarget('pickup');
        }
        syncHud();
      }
    }
  }

  function flash(msg, ok) { flashMsg = msg; flashOk = ok; flashT = Date.now(); const f = $('.dv-flash'); if (f) { f.textContent = msg; f.className = 'dv-flash on ' + (ok ? 'ok' : 'bad'); setTimeout(() => { if (Date.now() - flashT >= 900) f.className = 'dv-flash ' + (ok ? 'ok' : 'bad'); }, 900); } }

  function loop(ts) {
    if (S.screen !== 'play') { S.raf = 0; return; }
    const elapsed = Math.max(0, (ts - (S.last || ts)) / 1000);
    S.last = ts;
    S.left -= elapsed * 1000;
    if (S.left <= 0) { S.left = 0; finish(); return; }
    // Keep physics responsive at low frame rates without teleporting after a long suspension.
    for (let left = Math.min(0.25, elapsed); left > 0 && S.screen === 'play';) {
      const dt = Math.min(0.025, left); left -= dt; step(dt);
    }
    if (S.screen === 'play') {
      if (st3d) st3d.update(car, S.target, { crash: Date.now() - crashAt < 250 }, ts);
      else draw();
      updateArrow(); syncHud(); S.raf = requestAnimationFrame(loop);
    }
  }

  function syncHud() {
    const t = $('.dv-hud');
    if (!t) return;
    const secs = Math.max(0, Math.ceil(S.left / 1000));
    const chips = t.querySelectorAll('.dv-chip b');
    if (chips[0]) chips[0].textContent = String(secs);
    if (chips[1]) chips[1].textContent = S.orders + ' / ' + CFG.maxOrders;
    if (chips[2]) chips[2].textContent = String(S.safety);
  }

  function updateArrow() {
    const a = $('.dv-arrow');
    if (!a || !S.target || !car) return;
    const ang = Math.atan2(S.target.y - car.y, S.target.x - car.x) - car.a;
    const ico = a.querySelector('.dv-arrow-ico');
    if (ico) ico.style.transform = 'rotate(' + (ang * 180 / Math.PI) + 'deg)';
    const lab = a.querySelector('span');
    const d = Math.round(Math.hypot(S.target.x - car.x, S.target.y - car.y) / 10);
    if (lab) lab.textContent = (S.phase === 'pickup' ? TXT.pickup : TXT.drop) + ' · ' + d + 'م';
  }

  // ---------- الشاشات ----------
  function screenMenu() {
    stop3d();
    S.screen = 'menu';
    root.classList.remove('dv-play');
    unlockLandscape(); clearInputs();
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
          h('button', { class: 'dv-big', type: 'button', text: TXT.play, onclick: startRound }),
          h('button', { class: 'dv-big ghost', type: 'button', text: TXT.how, onclick: () => showTut(true) }),
        ]),
        h('div', { class: 'dv-card' }, [
          h('div', { class: 'dv-row' }, [h('span', { text: TXT.best }), h('i', {}, [num(S.best)])]),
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
    openBoard();
    loadWallet();
    if (!S.tut) showTut(false);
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

  function showTut(force) {
    if (tutEl) tutEl.remove();
    tutEl = h('div', { class: 'dv-tut' }, [
      h('div', { class: 'dv-card' }, [
        h('h3', { text: TXT.tutTitle, style: 'margin:0' }),
        h('p', { class: 'dv-sub', text: TXT.tut1 }),
        h('p', { class: 'dv-sub', text: TXT.tut2 }),
        h('p', { class: 'dv-sub', text: TXT.tut3 }),
        h('button', { class: 'dv-big', type: 'button', text: TXT.ok, onclick: () => { S.tut = true; try { localStorage.setItem('wasla.delivery.tut', '1'); } catch (e) {} tutEl.remove(); tutEl = null; if (force) return; } }),
      ]),
    ]);
    root.appendChild(tutEl);
  }

  function startRound() {
    if (tutEl) { tutEl.remove(); tutEl = null; }
    S.screen = 'play';
    S.roundId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    root.classList.add('dv-play');
    clearInputs(); lockLandscape();
    S.startedAt = Date.now();
    const startedFrame = performance.now();
    S.orders = 0; S.safety = 100; S.crashes = 0; S.left = CFG.roundMs; S.phase = 'pickup'; S.last = startedFrame;
    world = buildWorld();
    const start = world.spots[Math.floor(world.spots.length / 2)];
    car = { x: start.x, y: start.y, a: -Math.PI / 2, v: 0 };
    world.pickup = null;
    pickTarget('pickup');
    root.replaceChildren(
      h('div', { class: 'dv-top' }, [
        h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.sound, html: SPK(S.sound), onclick: () => { S.sound = !S.sound; try { localStorage.setItem('wasla.delivery.sound', S.sound ? 'on' : 'off'); } catch (e) {} const b = root.querySelector('.dv-top .dv-ico-btn'); if (b) b.innerHTML = SPK(S.sound); } }),
        h('div', { class: 'dv-title', text: TXT.title }),
        h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.stop, text: '■', onclick: () => { finish(); } }),
        h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.menu, text: '✕', onclick: () => { cancelAnimationFrame(S.raf); S.raf = 0; screenMenu(); } }),
      ]),
      h('div', { class: 'dv-hud' }, [
        h('span', { class: 'dv-landhint', text: 'لف الموبايل عشان تلعب بالعرض' }),
        h('div', { class: 'dv-chip' }, [h('span', { text: TXT.time }), h('b', { dir: 'ltr' }, [num('90')]), h('span', { text: 'ث' })]),
        h('div', { class: 'dv-chip' }, [h('span', { text: TXT.orders }), h('b', { dir: 'ltr', text: '0 / ' + CFG.maxOrders })]),
        h('div', { class: 'dv-chip' }, [h('span', { text: TXT.safety }), h('b', { dir: 'ltr' }, [num('100')]), h('span', { text: '%' })]),
      ]),
      h('div', { class: 'dv-stage' }, [
        (st3dEl = h('div', { class: 'dv-3d', 'aria-hidden': 'true' })),
        (cv = h('canvas', { class: 'dv-cv', 'aria-hidden': 'true' })),
        h('div', { class: 'dv-fps', dir: 'ltr', text: '' }),
        h('div', { class: 'dv-arrow' }, [
          h('span', { text: '' }),
          h('span', { class: 'dv-arrow-ico', html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 15-7-4-7 4z" fill="#8be08b"/></svg>' }),
        ]),
        h('div', { class: 'dv-flash' }, []),
      ]),
      h('div', { class: 'dv-pad' }, [
        holdControl(TXT.left, '◀', (down) => { if (down) steer = -1; else if (steer < 0) steer = 0; }),
        holdControl(TXT.right, '▶', (down) => { if (down) steer = 1; else if (steer > 0) steer = 0; }),
        holdControl(TXT.brake, TXT.brake, (down) => { brake = Number(down); }),
        holdControl(TXT.gas, TXT.gas, (down) => { gas = Number(down); }, true),
      ])
    );
    cx = cv.getContext('2d');
    syncHud();
    start3d();
    S.raf = requestAnimationFrame(loop);
  }

  function start3d() {
    stop3d();
    if (!st3dEl) return;
    const el = st3dEl;
    import(new URL('scene3d.js?v=24', gameBase).href).then((m) => {
      if (S.screen !== 'play' || el !== st3dEl) return;
      try {
        st3d = m.createStreet(el, world, { reduce: reduce(), road: CFG.road, onFps: (f) => { const b = $('.dv-fps'); if (b) b.textContent = f + ' fps'; } });
        const st = $('.dv-stage'); if (st) st.classList.add('is3d');
      } catch (e) { st3d = null; const b = $('.dv-fps'); if (b) b.textContent = 'err1:' + ((e && e.message) || e); }
    }).catch(() => {});

  }

  function stop3d() {
    if (st3d) { try { st3d.dispose(); } catch (e) {} st3d = null; }
    const st = $('.dv-stage'); if (st) st.classList.remove('is3d');
  }

  async function finish() {
    stop3d();
    cancelAnimationFrame(S.raf); S.raf = 0;
    S.screen = 'result';
    root.classList.remove('dv-play');
    unlockLandscape(); clearInputs();
    const ms = Date.now() - S.startedAt;
    const localScore = S.orders * 100 + S.safety * 2;
    if (localScore > S.best) { S.best = localScore; try { localStorage.setItem('wasla.delivery.best', String(S.best)); } catch (e) {} }
    const timeRate = S.orders >= 5 ? 3 : S.orders >= 3 ? 2 : S.orders >= 1 ? 1 : 0;
    const safeRate = S.safety >= 85 ? 3 : S.safety >= 65 ? 2 : S.safety >= 40 ? 1 : 0;
    const accRate = S.crashes === 0 ? 3 : S.crashes <= 3 ? 2 : S.crashes <= 7 ? 1 : 0;
    const stars = (n) => '★★★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);
    const noteEl = h('p', { class: 'dv-note', text: '' });
    const payLine = (coins, xp) => noteEl.replaceChildren(num('+' + coins), document.createTextNode(' عملة · '), num('+' + xp), document.createTextNode(' نقطة · ' + TXT.saved));
    root.replaceChildren(
      h('div', { class: 'dv-top' }, [
        h('div', { class: 'dv-title', text: TXT.over }),
        h('button', { class: 'dv-ico-btn', type: 'button', 'aria-label': TXT.menu, text: '›', onclick: screenMenu }),
      ]),
      h('div', { class: 'dv-body' }, [
        h('div', { class: 'dv-card' }, [
          h('div', { class: 'dv-rows' }, [
            h('div', { class: 'dv-row' }, [h('span', { text: TXT.orders }), h('i', {}, [num(S.orders + ' / ' + CFG.maxOrders)])]),
            h('div', { class: 'dv-row' }, [h('span', { text: TXT.rateTime }), h('span', { class: 'dv-stars', text: stars(timeRate) })]),
            h('div', { class: 'dv-row' }, [h('span', { text: TXT.rateSafe }), h('span', { class: 'dv-stars', text: stars(safeRate) })]),
            h('div', { class: 'dv-row' }, [h('span', { text: TXT.rateAcc }), h('span', { class: 'dv-stars', text: stars(accRate) })]),
          ]),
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
    loadWallet(); openBoard();
    try {
      const r = await fetch('/api/games/delivery/round', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ roundId: S.roundId, orders: S.orders, safety: S.safety, crashes: Math.min(40, S.crashes), ms, finished: true }),
      });
      const j = await r.json();
      if (j && j.ok && j.reward) { payLine(j.reward.coins, j.reward.xp); loadWallet(); }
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

  function onKey(e, down) {
    const k = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].indexOf(k) < 0) return;
    if (S.screen !== 'play') return;
    e.preventDefault();
    keys[k] = down;
  }
  window.addEventListener('keydown', (e) => onKey(e, true), { passive: false });
  window.addEventListener('keyup', (e) => onKey(e, false), { passive: false });
  window.addEventListener('blur', clearInputs);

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
    stop3d(); unlockLandscape(); clearInputs();
    cancelAnimationFrame(S.raf); S.raf = 0;
    S.screen = 'menu';
    if (root) { root.remove(); root = null; }
  }

  window.WaslaDelivery = { open, close, state: () => ({ screen: S.screen, orders: S.orders, safety: S.safety, crashes: S.crashes, left: S.left, phase: S.phase, car: car ? { x: car.x, y: car.y, a: car.a, v: car.v } : null, target: S.target ? { x: S.target.x, y: S.target.y, kind: S.target.kind } : null }) };
})();
