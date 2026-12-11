// رسم «الضوء الأحمر»: كانفس ٢د بإسقاط منظوري بسيط — قاعة ليها عمق، خط بحارات وعلامات، حَكَم بنور،
// ولاعبين كل واحد له شكل وحركة. مفيش أي صورة ولا ملف صوت ولا خط من برّه: كل حاجة مرسومة بالكود.
// Red Light, Green Light renderer. One 2D canvas, a small perspective projection, and everything drawn
// in code: the hall, the track, the caller with its lantern, and eight different people who run, brake,
// stumble and celebrate.
(function () {
  'use strict';
  if (window.WaslaRlgView) return;

  const SPAN = 34;
  const NEAR = 2.6;
  const CAM_H = 1.5;
  const LANE_W = 1.9;
  const FAR = 62;

  const V = { cv: null, ctx: null, W: 0, H: 0, dpr: 1, crowd: null };

  // ---------- شكل كل لاعب: بشرة، هدوم، شعر، وحاجة تميّزه ----------
  const SKIN = ['#f0c9a4', '#dba472', '#b87a4b', '#8d5524', '#f7dcc2', '#c68b59', '#e8b98d', '#a5673f'];
  const SHIRT = ['#eef2ff', '#ffd166', '#6fd6e8', '#c792ea', '#8ce99b', '#ff9f68', '#f78fb3', '#9ecbff'];
  const PANTS = ['#22355c', '#2b2b3a', '#3b3f52', '#4a3a2a', '#26343f', '#3d2f4a', '#1f2b24', '#3a3a46'];
  const HAIR = ['#241f2e', '#3a2a1e', '#5a3d2b', '#141018', '#6b4a2f', '#2a2118'];
  function look(seat) {
    const s = Math.abs(seat | 0);
    return {
      skin: SKIN[s % SKIN.length],
      shirt: SHIRT[s % SHIRT.length],
      pants: PANTS[(s * 3) % PANTS.length],
      hair: HAIR[(s * 5) % HAIR.length],
      cap: s % 3 === 0,          // طاقية
      band: s % 4 === 1,         // باند على الجبهة
      tall: s % 5 === 2,         // طويل شوية
      boots: s % 2 === 0,
    };
  }

  function attach(canvas) {
    V.cv = canvas;
    V.ctx = canvas.getContext('2d', { alpha: false });
    if (!V.crowd) {
      // جمهور في المدرجات: نقط ثابتة بتتولد مرة واحدة
      let a = 20261211;
      const rnd = () => { a = (a * 1103515245 + 12345) & 0x7fffffff; return a / 0x7fffffff; };
      V.crowd = [];
      for (let i = 0; i < 90; i++) V.crowd.push({ u: rnd(), v: rnd(), r: 0.5 + rnd() * 1.1, p: rnd() });
    }
    resize();
  }

  function resize() {
    if (!V.cv) return;
    const r = V.cv.getBoundingClientRect();
    V.dpr = Math.min(2, window.devicePixelRatio || 1);
    V.W = Math.max(1, Math.round(r.width));
    V.H = Math.max(1, Math.round(r.height));
    V.cv.width = Math.round(V.W * V.dpr);
    V.cv.height = Math.round(V.H * V.dpr);
    if (V.ctx) V.ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  }

  function proj(d, x, camX) {
    const f = V.H * 0.70;
    const k = f / Math.max(0.35, d);
    return { x: V.W / 2 + (x - camX) * k, y: V.H * 0.43 + CAM_H * k, k: k };
  }
  function laneX(lane) { return (lane - 1) * LANE_W; }

  function roundRect(c, x, y, w, h, r) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  // ---------- القاعة ----------
  function sky(c, scene) {
    const red = scene.light === 'red';
    const g = c.createLinearGradient(0, 0, 0, V.H * 0.47);
    if (red) { g.addColorStop(0, '#2a0d16'); g.addColorStop(0.55, '#431420'); g.addColorStop(1, '#6a2028'); }
    else if (scene.warn) { g.addColorStop(0, '#241d0e'); g.addColorStop(0.55, '#3d2f12'); g.addColorStop(1, '#5c4416'); }
    else { g.addColorStop(0, '#0b1424'); g.addColorStop(0.55, '#132840'); g.addColorStop(1, '#1e3b55'); }
    c.fillStyle = g;
    c.fillRect(0, 0, V.W, V.H * 0.48);

    // شبابيك عالية في الحيطة البعيدة
    const hor = V.H * 0.43;
    c.fillStyle = red ? 'rgba(255,140,140,.10)' : 'rgba(150,220,255,.09)';
    for (let i = -3; i <= 3; i++) {
      const w = V.W * 0.055, x = V.W / 2 + i * V.W * 0.16 - w / 2;
      c.fillRect(x, hor - V.H * 0.30, w, V.H * 0.16);
    }

    // مدرجات بعيدة + جمهور
    const standTop = hor - V.H * 0.115, standH = V.H * 0.085;
    c.fillStyle = red ? '#1d0d12' : (scene.warn ? '#1d1810' : '#0e1725');
    c.fillRect(0, standTop, V.W, standH);
    c.fillStyle = red ? 'rgba(255,120,120,.13)' : 'rgba(190,230,255,.12)';
    for (const p of V.crowd) {
      const x = p.u * V.W;
      const y = standTop + 3 + p.v * (standH - 6);
      c.globalAlpha = 0.25 + p.p * 0.35;
      c.beginPath(); c.arc(x, y, p.r, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // شريط الأرضية البعيد
    c.fillStyle = red ? '#3a1620' : (scene.warn ? '#332a17' : '#1b2b3c');
    c.fillRect(0, standTop + standH, V.W, hor - (standTop + standH) + 2);
  }

  function walls(c, scene, camX) {
    const red = scene.light === 'red';
    const wl = proj(NEAR, -LANE_W * 2.6, camX), wr = proj(NEAR, LANE_W * 2.6, camX);
    const fl = proj(FAR, -LANE_W * 2.6, camX), fr = proj(FAR, LANE_W * 2.6, camX);
    const hor = V.H * 0.43;
    const grad = c.createLinearGradient(0, hor, 0, V.H);
    grad.addColorStop(0, red ? 'rgba(90,26,34,.55)' : (scene.warn ? 'rgba(80,62,26,.5)' : 'rgba(28,44,64,.55)'));
    grad.addColorStop(1, 'rgba(12,10,18,.98)');
    c.fillStyle = grad;
    c.beginPath(); c.moveTo(0, V.H); c.lineTo(wl.x, wl.y); c.lineTo(fl.x, fl.y); c.lineTo(0, hor); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(V.W, V.H); c.lineTo(wr.x, wr.y); c.lineTo(fr.x, fr.y); c.lineTo(V.W, hor); c.closePath(); c.fill();
    // أعمدة على الحيطة بتدي إحساس بالعمق
    c.strokeStyle = red ? 'rgba(255,150,150,.10)' : 'rgba(170,220,255,.10)';
    c.lineWidth = 1;
    for (let i = 1; i <= 6; i++) {
      const q = i / 6;
      const dl = NEAR + (FAR - NEAR) * q * q;
      const a = proj(dl, -LANE_W * 2.6, camX), b = proj(dl, -LANE_W * 2.6, camX);
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, V.H * 0.10 + (1 - q) * V.H * 0.2); c.stroke();
      const a2 = proj(dl, LANE_W * 2.6, camX);
      c.beginPath(); c.moveTo(a2.x, a2.y); c.lineTo(a2.x, V.H * 0.10 + (1 - q) * V.H * 0.2); c.stroke();
    }
  }

  function ground(c, scene, camX, myP) {
    c.fillStyle = '#221d2b';
    c.fillRect(0, V.H * 0.43, V.W, V.H * 0.57);
    const seg = 0.9;
    for (let i = 0; i < 66; i++) {
      const d0 = NEAR + i * seg, d1 = d0 + seg;
      const q0 = myP + (d0 - NEAR) / SPAN;
      const stripe = (Math.floor(q0 * 46) % 2) === 0;
      const fade = Math.max(0.18, 1 - (i / 66) * 0.86);
      for (let lane = 0; lane < 3; lane++) {
        const a = proj(d0, laneX(lane) - LANE_W / 2, camX);
        const b = proj(d0, laneX(lane) + LANE_W / 2, camX);
        const cc = proj(d1, laneX(lane) + LANE_W / 2, camX);
        const dd = proj(d1, laneX(lane) - LANE_W / 2, camX);
        c.fillStyle = stripe
          ? 'rgba(74,66,90,' + fade.toFixed(3) + ')'
          : 'rgba(60,54,74,' + fade.toFixed(3) + ')';
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(cc.x, cc.y); c.lineTo(dd.x, dd.y); c.closePath(); c.fill();
      }
    }
    // خطوط الحارات: متقطعة قدام، ومتصلة بعيد
    for (const lx of [-LANE_W / 2, LANE_W / 2]) {
      for (let i = 0; i < 26; i++) {
        const d0 = NEAR + i * 2.2, d1 = d0 + 1.1;
        const a = proj(d0, lx, camX), b = proj(d1, lx, camX);
        c.strokeStyle = 'rgba(255,255,255,' + (0.20 * Math.max(0.15, 1 - i / 26)).toFixed(3) + ')';
        c.lineWidth = Math.max(1, a.k * 0.035);
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      }
    }
    // حواف الأسفلت
    for (const lx of [-LANE_W * 1.5, LANE_W * 1.5]) {
      const a = proj(NEAR, lx, camX), b = proj(FAR, lx, camX);
      c.strokeStyle = 'rgba(255,210,120,.22)';
      c.lineWidth = 2;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    // نُقَط أسفلت قريبة (ملمس)
    for (let i = 0; i < 46; i++) {
      const u = (i * 0.6180339887) % 1;
      const d = NEAR + ((i * 37) % 100) / 100 * 16;
      const x = (u * 3 - 1.5) * LANE_W;
      const p = proj(d, x, camX);
      c.fillStyle = 'rgba(255,255,255,' + (0.05 * Math.max(0.1, 1 - d / 18)).toFixed(3) + ')';
      c.fillRect(p.x, p.y, Math.max(1, p.k * 0.02), Math.max(1, p.k * 0.012));
    }
  }

  function puddles(c, scene, camX, myP) {
    for (const q of (scene.puddles || [])) {
      const d = (q.at - myP) * SPAN + NEAR;
      if (d < NEAR - 0.5 || d > 58) continue;
      const p = proj(d, laneX(q.lane), camX);
      const rw = Math.max(5, (q.len * SPAN) * p.k * 0.62);
      const rh = Math.max(2, rw * 0.30);
      c.fillStyle = 'rgba(96,166,196,.34)';
      c.beginPath(); c.ellipse(p.x, p.y, rw, rh, 0, 0, Math.PI * 2); c.fill();
      // انعكاس النور في البِركة
      const col = scene.light === 'red' ? 'rgba(255,90,90,.42)' : (scene.warn ? 'rgba(255,196,70,.40)' : 'rgba(120,240,180,.34)');
      c.fillStyle = col;
      c.beginPath(); c.ellipse(p.x, p.y - rh * 0.12, rw * 0.34, rh * 0.42, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(220,245,255,.18)';
      c.beginPath(); c.ellipse(p.x - rw * 0.28, p.y - rh * 0.22, rw * 0.22, rh * 0.30, 0, 0, Math.PI * 2); c.fill();
    }
  }

  function finishLine(c, scene, camX, myP) {
    const d = (1 - myP) * SPAN + NEAR;
    if (d < NEAR - 1 || d > 70) return;
    const cols = 8;
    for (let i = 0; i < cols; i++) {
      const x0 = -LANE_W * 1.5 + (i * (LANE_W * 3)) / cols;
      const x1 = x0 + (LANE_W * 3) / cols;
      const a = proj(d, x0, camX), b = proj(d, x1, camX);
      const a2 = proj(d + 0.55, x0, camX), b2 = proj(d + 0.55, x1, camX);
      c.fillStyle = i % 2 ? '#f4f1e6' : '#20202a';
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(b2.x, b2.y); c.lineTo(a2.x, a2.y); c.closePath(); c.fill();
    }
  }

  // ---------- الحَكَم ----------
  // شخصية أصلية: وقفة طويلة بجلباب، ماسك فانوس بيلوّن القاعة، وعينيه هي النور.
  function caller(c, scene, camX, myP) {
    const d = (1.17 - myP) * SPAN + NEAR;
    if (d < NEAR || d > 78) return;
    const p = proj(d, 0, camX);
    const h = Math.max(24, 5.6 * p.k);
    const red = scene.light === 'red';
    const col = red ? '#ff4d4d' : (scene.warn ? '#ffc23d' : '#43e08a');
    const sway = Math.sin(scene.tMs / 900) * h * 0.012;

    // هالة النور حواليه
    const glow = c.createRadialGradient(p.x, p.y - h * 1.25, h * 0.1, p.x, p.y - h * 1.25, h * 1.9);
    glow.addColorStop(0, red ? 'rgba(255,77,77,.55)' : (scene.warn ? 'rgba(255,194,61,.5)' : 'rgba(67,224,138,.45)'));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = glow;
    c.beginPath(); c.arc(p.x, p.y - h * 1.25, h * 1.9, 0, Math.PI * 2); c.fill();

    // ظل
    c.fillStyle = 'rgba(0,0,0,.45)';
    c.beginPath(); c.ellipse(p.x, p.y, h * 0.30, h * 0.075, 0, 0, Math.PI * 2); c.fill();

    // جلباب
    c.fillStyle = '#191426';
    c.beginPath();
    c.moveTo(p.x - h * 0.10, p.y - h * 0.92 + sway);
    c.lineTo(p.x + h * 0.10, p.y - h * 0.92 + sway);
    c.lineTo(p.x + h * 0.26, p.y);
    c.lineTo(p.x - h * 0.26, p.y);
    c.closePath(); c.fill();
    // طرحة / كتف
    c.fillStyle = '#231b33';
    c.beginPath();
    c.moveTo(p.x - h * 0.13, p.y - h * 0.94 + sway);
    c.lineTo(p.x + h * 0.13, p.y - h * 0.94 + sway);
    c.lineTo(p.x + h * 0.09, p.y - h * 1.20 + sway);
    c.lineTo(p.x - h * 0.09, p.y - h * 1.20 + sway);
    c.closePath(); c.fill();
    // وش
    c.fillStyle = '#2a2138';
    c.beginPath(); c.arc(p.x, p.y - h * 1.28 + sway, h * 0.095, 0, Math.PI * 2); c.fill();
    // عينين بتنوّر
    c.fillStyle = col;
    const eyeY = p.y - h * 1.29 + sway, eyeR = Math.max(1.2, h * 0.022);
    c.beginPath(); c.arc(p.x - h * 0.035, eyeY, eyeR, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(p.x + h * 0.035, eyeY, eyeR, 0, Math.PI * 2); c.fill();

    // دراع ماسكة الفانوس
    const armX = p.x + h * 0.20, armY = p.y - h * 0.86 + sway;
    c.strokeStyle = '#191426'; c.lineWidth = Math.max(2, h * 0.035); c.lineCap = 'round';
    c.beginPath(); c.moveTo(p.x + h * 0.09, p.y - h * 0.95 + sway); c.lineTo(armX, armY); c.stroke(); c.lineCap = 'butt';
    // الفانوس
    const lx = armX, ly = armY + h * 0.06;
    c.fillStyle = '#0f0c16';
    roundRect(c, lx - h * 0.055, ly, h * 0.11, h * 0.13, h * 0.02); c.fill();
    c.fillStyle = col;
    roundRect(c, lx - h * 0.038, ly + h * 0.018, h * 0.076, h * 0.095, h * 0.015); c.fill();
    const lampGlow = c.createRadialGradient(lx, ly + h * 0.06, h * 0.01, lx, ly + h * 0.06, h * 0.55);
    lampGlow.addColorStop(0, col);
    lampGlow.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = 0.55;
    c.fillStyle = lampGlow;
    c.beginPath(); c.arc(lx, ly + h * 0.06, h * 0.55, 0, Math.PI * 2); c.fill();
    c.globalAlpha = 1;
  }

  // ---------- شخص ----------
  // pose: {phase: زاوية الجري, brake: 0..1, out: 0..1 (وقوع), win: 0..1, hop: 0..1}
  function person(c, x, y, h, lk, pose, alpha) {
    const ph = pose.phase || 0;
    const run = pose.run ? 1 : 0;
    const br = pose.brake || 0;
    const out = pose.out || 0;
    const win = pose.win || 0;
    const lean = run ? h * 0.05 : (br ? -h * 0.04 : 0);
    const bob = run ? Math.abs(Math.sin(ph)) * h * 0.03 : (win ? Math.abs(Math.sin(ph)) * h * 0.05 : 0);
    const swing = Math.sin(ph);
    const legLen = h * 0.34, torsoH = h * 0.36, headR = h * 0.085;

    c.globalAlpha = alpha == null ? 1 : alpha;

    if (out > 0) {
      // بيوقع: بيلف حوالين رجله وينزل
      c.save();
      c.translate(x, y);
      c.rotate(-out * Math.PI * 0.42);
      c.translate(-x, -y);
    }

    const hipY = y - legLen - bob;
    const shoulderY = hipY - torsoH;
    const headY = shoulderY - headR * 0.9;

    // ظل
    c.fillStyle = 'rgba(0,0,0,.34)';
    c.beginPath(); c.ellipse(x, y, h * (0.15 + br * 0.03), h * 0.045, 0, 0, Math.PI * 2); c.fill();

    // رجلين
    c.strokeStyle = lk.pants;
    c.lineWidth = Math.max(2, h * 0.075);
    c.lineCap = 'round';
    const legSwing = run ? swing * h * 0.13 : 0;
    const kneeBend = br ? h * 0.03 : 0;
    c.beginPath();
    c.moveTo(x - h * 0.045, hipY);
    c.lineTo(x - h * 0.045 + legSwing, hipY + legLen * 0.55);
    c.lineTo(x - h * 0.05 + legSwing * 1.25, y - kneeBend);
    c.moveTo(x + h * 0.045, hipY);
    c.lineTo(x + h * 0.045 - legSwing, hipY + legLen * 0.55);
    c.lineTo(x + h * 0.05 - legSwing * 1.25, y - kneeBend * 0.4);
    c.stroke();
    if (lk.boots) {
      c.strokeStyle = '#0f0d16';
      c.lineWidth = Math.max(2, h * 0.055);
      c.beginPath();
      c.moveTo(x - h * 0.05 + legSwing * 1.25, y - kneeBend - h * 0.02);
      c.lineTo(x - h * 0.05 + legSwing * 1.25, y - kneeBend);
      c.moveTo(x + h * 0.05 - legSwing * 1.25, y - kneeBend * 0.4 - h * 0.02);
      c.lineTo(x + h * 0.05 - legSwing * 1.25, y - kneeBend * 0.4);
      c.stroke();
    }

    // دراعات
    c.strokeStyle = lk.skin;
    c.lineWidth = Math.max(2, h * 0.055);
    const armSwing = run ? -swing * h * 0.12 : 0;
    if (win > 0.01) {
      // إيدين فوق
      c.beginPath();
      c.moveTo(x - h * 0.10, shoulderY + h * 0.04);
      c.lineTo(x - h * 0.17, shoulderY - h * 0.16 * win);
      c.moveTo(x + h * 0.10, shoulderY + h * 0.04);
      c.lineTo(x + h * 0.17, shoulderY - h * 0.16 * win);
      c.stroke();
    } else {
      c.beginPath();
      c.moveTo(x - h * 0.10, shoulderY + h * 0.04);
      c.lineTo(x - h * 0.12 + armSwing, shoulderY + h * 0.20);
      c.moveTo(x + h * 0.10, shoulderY + h * 0.04);
      c.lineTo(x + h * 0.12 - armSwing, shoulderY + h * 0.20);
      c.stroke();
    }

    // جسم
    c.fillStyle = lk.shirt;
    c.beginPath();
    c.moveTo(x - h * 0.12 + lean * 0.3, shoulderY);
    c.lineTo(x + h * 0.12 + lean * 0.3, shoulderY);
    c.lineTo(x + h * 0.10, hipY + h * 0.02);
    c.lineTo(x - h * 0.10, hipY + h * 0.02);
    c.closePath(); c.fill();
    // ياقة
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.fillRect(x - h * 0.035, shoulderY, h * 0.07, h * 0.03);

    // رقبة وراس
    c.fillStyle = lk.skin;
    c.fillRect(x - h * 0.022, headY + headR * 0.7, h * 0.044, h * 0.05);
    c.beginPath(); c.arc(x + lean * 0.4, headY, headR, 0, Math.PI * 2); c.fill();
    // شعر / طاقية / باند
    if (lk.cap) {
      c.fillStyle = lk.hair;
      c.beginPath(); c.arc(x + lean * 0.4, headY - headR * 0.15, headR * 1.02, Math.PI, Math.PI * 2); c.fill();
      c.fillRect(x + lean * 0.4 - headR * 1.02, headY - headR * 0.18, headR * 2.04, headR * 0.22);
    } else {
      c.fillStyle = lk.hair;
      c.beginPath(); c.arc(x + lean * 0.4, headY - headR * 0.08, headR * 0.98, Math.PI * 1.02, Math.PI * 2.02); c.fill();
      if (lk.band) {
        c.fillStyle = lk.shirt;
        c.fillRect(x + lean * 0.4 - headR, headY - headR * 0.55, headR * 2, headR * 0.22);
      }
    }
    // عين
    c.fillStyle = 'rgba(20,16,26,.85)';
    c.beginPath(); c.arc(x + lean * 0.4 + headR * 0.42, headY + headR * 0.06, Math.max(0.8, headR * 0.13), 0, Math.PI * 2); c.fill();

    if (out > 0) c.restore();
    c.globalAlpha = 1;
  }

  // ---------- المشهد ----------
  function draw(scene) {
    const c = V.ctx;
    if (!c) return;
    const myP = scene.me.p;
    const camX = laneX(scene.me.lane) * 0.85;
    const t = scene.tMs || 0;

    sky(c, scene);
    walls(c, scene, camX);
    ground(c, scene, camX, myP);
    puddles(c, scene, camX, myP);
    finishLine(c, scene, camX, myP);
    caller(c, scene, camX, myP);

    const others = (scene.ps || []).filter(o => !o.me).slice().sort((a, b) => b.p - a.p);
    for (const o of others) {
      const d = (o.p - myP) * SPAN + NEAR;
      if (d < NEAR * 0.72 || d > FAR) continue;
      const p = proj(d, laneX(o.lane == null ? 1 : o.lane), camX);
      const h = Math.max(11, 0.66 * p.k);
      const lk = look(o.seat);
      const pose = {
        phase: (t / (o.run ? 105 : 900)) * Math.PI * 2,
        run: !!o.run,
        brake: !o.run && !o.out && scene.light === 'red' ? 1 : 0,
        out: o.out ? 1 : 0,
        win: o.fin ? 1 : 0,
      };
      person(c, p.x, p.y, lk.tall ? h * 1.06 : h, lk, pose, o.out ? 0.45 : 1);
      if (o.out) {
        // غبار خفيف حوالين اللي خرج
        c.fillStyle = 'rgba(160,240,255,.16)';
        c.beginPath(); c.ellipse(p.x, p.y, h * 0.22, h * 0.06, 0, 0, Math.PI * 2); c.fill();
      }
    }

    // أنا
    const me = scene.me;
    {
      const p = proj(NEAR * 0.85, laneX(me.lane) * 0.15, camX);
      const h = V.H * 0.225;
      const lk = look(scene.me.seat == null ? 0 : scene.me.seat);
      const pose = {
        phase: (t / (me.run ? 95 : 900)) * Math.PI * 2,
        run: !!me.run,
        brake: !me.run && scene.light === 'red' ? 1 : 0,
        out: me.out ? 1 : 0,
        win: me.fin ? 1 : 0,
      };
      person(c, p.x, p.y, lk.tall ? h * 1.05 : h, lk, pose, me.out ? 0.5 : 1);
    }

    // إضاءة الحالة
    if (scene.light === 'red') {
      const g = c.createRadialGradient(V.W / 2, V.H * 0.5, V.H * 0.2, V.W / 2, V.H * 0.5, V.H * 0.9);
      g.addColorStop(0, 'rgba(255,40,40,0)');
      g.addColorStop(1, 'rgba(190,20,20,.34)');
      c.fillStyle = g; c.fillRect(0, 0, V.W, V.H);
    } else if (scene.warn) {
      const a = 0.06 + 0.07 * Math.abs(Math.sin(t / 120));
      c.fillStyle = 'rgba(255,190,60,' + a.toFixed(3) + ')';
      c.fillRect(0, 0, V.W, V.H);
    }
  }

  window.WaslaRlgView = { attach: attach, resize: resize, draw: draw, proj: proj, look: look };
})();
