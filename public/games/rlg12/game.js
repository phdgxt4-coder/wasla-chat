// الضوء الأحمر، الأخضر — شاشة اللعبة: القائمة، الغرفة، اللعب الفردي، الأونلاين، النتيجة، والتعليم.
// القواعد في rules.js (مشتركة مع السيرفر)، الرسم في view.js، والأونلاين في net.js.
// Red Light, Green Light: menu, lobby, solo, online, results and tutorial. Rules live in rules.js
// (shared with the server), drawing in view.js, online in net.js. Arabic-first, RTL, one-hand controls.
(function () {
  'use strict';
  // سطر المكافأة: الرقم وعلامة + جوه عزل LTR مضمون، مش معتمدين على اتجاه الفقرة
  function setPayNote(note, r) {
    if (!note || !r) return;
    const num = (v) => { const s = document.createElement('span'); s.dir = 'ltr'; s.textContent = '+' + v; return s; };
    note.replaceChildren(num(r.coins), document.createTextNode(' عملة · '), num(r.xp), document.createTextNode(' نقطة · النتيجة اتحفظت'));
  }

  if (window.WaslaRlg) return;

  const R = () => window.WaslaRlgRules;
  const V = () => window.WaslaRlgView;
  const N = () => window.WaslaRlgNet;

  const TXT = {
    title: 'kkcn',
    sub: 'اجري والنور أخضر، واقف والنور أحمر',
    solo: 'العب لوحدك', online: 'العب مع صحابك',
    level: 'الصعوبة', easy: 'هادي', normal: 'عادي', hard: 'شقي',
    howto: 'إزاي تلعب',
    rules: 'دوس وامسك عشان تجري. سيب صباعك أول ما النور يبقى أحمر. اللي يفضل بيجري بعد الأحمر بيخرج. تقدر كمان تتهم واحد شفته بيتحرك والنور أحمر.',
    create: 'اعمل غرفة', join: 'انضم بكود', codePh: 'الكود',
    waiting: 'ده كود الغرفة — ابعته لصحابك',
    players: 'اللاعبين', ready: 'جاهز', notReady: 'مش جاهز',
    start: 'ابدأ', hostOnly: 'صاحب الغرفة بس اللي يبدأ',
    ackNow: 'جاري التأكيد…', ackGot: 'وصلت', ackSafe: 'ثابت', accuseWait: 'بنتحقق…',
    needPlayers: 'محتاجين لاعبين اتنين على الأقل', needReady: 'خلي اتنين جاهزين على الأقل',
    leave: 'خروج', roomFull: 'الغرفة مليانة', noRoom: 'مفيش غرفة بالكود ده',
    netErr: 'حصلت مشكلة في الاتصال', you: 'انت',
    alive: 'فضلوا', time: 'الوقت', green: 'أخضر', red: 'أحمر', warn: 'استعد',
    accuse: 'اتهم', accused: 'اتهمت', boost: 'تمام!',
    outMoved: 'خرجت — اتحركت والنور أحمر', outAccused: 'خرجت — حد اتهمك',
    finish: 'خلصت!', first: 'الأول', place: 'المركز',
    results: 'النتيجة', again: 'العب تاني', menu: 'القائمة', board: 'أحسن اللاعبين', boardMe: 'رصيدك', back2: 'رجوع', boardEmpty: 'مفيش حد لعب لسه — كن الأول',
    countdown: 'استعد', go: 'اجري!',
    tut1: 'دوس وامسك في أي مكان تحت عشان تجري',
    tut2: 'سيب صباعك أول ما النور يبقى أحمر',
    tut3: 'وانت واقف، تقدر تتهم واحد شفته بيتحرك',
    tutSkip: 'فهمت', soloNote: 'الخصوم بيلعبوا بنفس القواعد، وكل واحد له سرعة رد فعل وشهية مخاطرة.',
    connecting: 'بندخل...', rejoining: 'بنرجعك لغرفتك...', roomGone: 'الغرفة دي خلصت — اعمل غرفة جديدة', copied: 'الكود اتنسخ', copy: 'انسخ', share: 'ابعت لصاحبك',
    peerLeft: 'خرج من الغرفة', frozen: 'متجمد',
  };

  // الغرفة بتتفتكر على الجهاز: لو الصفحة اتعملها ريفريش أو التاب اتقفل، بنرجع لنفس الغرفة
  const ROOM_KEY = 'wasla.rlg.room';
  function saveRoom(code) { try { sessionStorage.setItem(ROOM_KEY, code); localStorage.setItem(ROOM_KEY, code); } catch (e) { /* ignore */ } }
  function readRoom() { try { return sessionStorage.getItem(ROOM_KEY) || localStorage.getItem(ROOM_KEY) || ''; } catch (e) { return ''; } }
  function clearRoom() { try { sessionStorage.removeItem(ROOM_KEY); localStorage.removeItem(ROOM_KEY); } catch (e) { /* ignore */ } }

  const S = {
    ready: false, screen: 'menu', mode: 'solo', level: 'normal',
    match: null, raf: 0, lastTs: 0, countdownTo: 0,
    online: null, scene: null,
    myRun: 0, myLane: 1, lastLight: 'green', warnUntil: 0,
    colors: ['#ffe9a8', '#6fd6e8', '#c792ea', '#8ce99b', '#ff9f68', '#f78fb3', '#9ecbff', '#e6e6e6'],
    tut: 0, tutDone: true, res: null, lastSent: 0, dragX: 0, pointer: -1,
    toastTimer: 0,
  };

  const CSS = ''
    + '#rlgOverlay{position:fixed;inset:0;z-index:120;display:flex;flex-direction:column;direction:rtl;'
    + 'background:radial-gradient(120% 80% at 50% 0%,#241f38,#141122 60%,#0d0b16);color:#f6f1e7;'
    + 'font-family:inherit;overscroll-behavior:contain;touch-action:none;-webkit-user-select:none;user-select:none}'
    + '#rlgOverlay .rlg-x{position:absolute;top:calc(8px + env(safe-area-inset-top));inset-inline-start:10px;z-index:6;'
    + 'width:40px;height:40px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);'
    + 'color:#f6f1e7;font-size:20px;line-height:1;display:grid;place-items:center}'
    + '#rlgOverlay .rlg-scr{position:absolute;inset:0;display:none;flex-direction:column}'
    + '#rlgOverlay .rlg-scr.on{display:flex}'
    + '.rlg-pad{padding:calc(62px + env(safe-area-inset-top)) 16px calc(18px + env(safe-area-inset-bottom));overflow:auto;flex:1}'
    + '.rlg-h1{font-size:26px;font-weight:900;letter-spacing:-.3px;margin:0 0 6px}'
    + '.rlg-sub{color:#bdb2d6;font-size:13.5px;line-height:1.75;margin:0 0 18px}'
    + '.rlg-btn{display:block;width:100%;border:0;border-radius:18px;padding:16px;font-size:17px;font-weight:800;'
    + 'font-family:inherit;color:#12101c;background:linear-gradient(160deg,#ffe9a8,#f6c76a);margin-bottom:12px;'
    + 'box-shadow:0 14px 28px -18px rgba(0,0,0,.9)}'
    + '.rlg-btn.ghost{background:rgba(255,255,255,.08);color:#f6f1e7;border:1px solid rgba(255,255,255,.16);box-shadow:none}'
    + '.rlg-btn:disabled{opacity:.45}'
    + '.rlg-chips{display:flex;gap:8px;margin:0 0 18px}'
    + '.rlg-chip{flex:1;border-radius:14px;padding:11px 6px;font-size:14px;font-weight:800;font-family:inherit;'
    + 'background:rgba(255,255,255,.07);color:#cfc6e6;border:1px solid rgba(255,255,255,.12)}'
    + '.rlg-chip.on{background:rgba(255,233,168,.16);color:#ffe9a8;border-color:rgba(255,233,168,.55)}'
    + '.rlg-note{color:#9b91b6;font-size:12.5px;line-height:1.8;margin:6px 0 0}'
    + '.rlg-code{font-family:ui-monospace,monospace;font-size:40px;font-weight:900;letter-spacing:.22em;direction:ltr;'
    + 'unicode-bidi:isolate;text-align:center;color:#ffe9a8;margin:6px 0 4px}'
    + '.rlg-num{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}'
    + '.rlg-row{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);'
    + 'border-radius:14px;padding:10px 12px;margin-bottom:8px;font-size:14px}'
    + '.rlg-row b{font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '.rlg-tag{margin-inline-start:auto;font-size:12px;font-weight:800;border-radius:999px;padding:3px 10px;'
    + 'background:rgba(255,255,255,.1);color:#cfc6e6}'
    + '.rlg-tag.ok{background:rgba(67,224,138,.18);color:#8ce9b0}'
    + '.rlg-tag.host{background:rgba(255,233,168,.18);color:#ffe9a8}'
    + '#rlgPlay{background:#0b0a12}'
    + '#rlgCv{position:absolute;inset:0;width:100%;height:100%;display:block}'
    + '.rlg-hud{position:absolute;inset:0;pointer-events:none;display:flex;flex-direction:column;'
    + 'padding:calc(8px + env(safe-area-inset-top)) 10px calc(10px + env(safe-area-inset-bottom))}'
    + '.rlg-menubar{display:flex;justify-content:flex-start;margin:0 0 4px}'
    + '.rlg-menubar .rlg-snd{width:40px;height:40px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f6f1e7;display:grid;place-items:center}'
    + '.rlg-top{display:flex;align-items:center;gap:8px;padding-inline-start:50px;flex:none;min-width:0}'
    + '.rlg-badge{display:flex;align-items:center;gap:7px;background:rgba(10,8,16,.62);border:1px solid rgba(255,255,255,.16);'
    + 'border-radius:999px;padding:6px 12px;font-size:13px;font-weight:800;backdrop-filter:blur(6px)}'
    + '.rlg-dot{width:11px;height:11px;border-radius:50%;background:#43e08a;box-shadow:0 0 10px #43e08a}'
    + '.rlg-badge.red .rlg-dot{background:#ff4d4d;box-shadow:0 0 10px #ff4d4d}'
    + '.rlg-badge.warn .rlg-dot{background:#ffc23d;box-shadow:0 0 10px #ffc23d}'
    + '.rlg-snd{pointer-events:auto;margin-inline-start:auto;width:34px;height:34px;border-radius:11px;border:1px solid rgba(255,255,255,.16);'
    + 'background:rgba(10,8,16,.62);color:#f6f1e7;font-size:15px;line-height:1;display:grid;place-items:center}'
    + '.rlg-snd.off{opacity:.45}'
    + '.rlg-alive{margin-inline-start:0;background:rgba(10,8,16,.62);border:1px solid rgba(255,255,255,.14);'
    + 'border-radius:999px;padding:6px 12px;font-size:13px;font-weight:800}'
    + '.rlg-mid{margin-top:auto;display:flex;flex-direction:column;gap:8px;align-items:center;width:100%;flex:none}'
    + '.rlg-track{width:min(520px,92%);height:10px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden}'
    + '.rlg-track i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#ffe9a8,#f6c76a)}'
    + '.rlg-stam{width:min(520px,92%);height:6px;border-radius:999px;background:rgba(255,255,255,.10);overflow:hidden}'
    + '.rlg-stam i{display:block;height:100%;width:100%;background:#63c9ff;border-radius:999px}'
    + '.rlg-bot{display:flex;gap:10px;width:min(520px,92%);align-items:center;min-height:46px}'
    + '.rlg-accuse{pointer-events:auto;flex:1;border:0;border-radius:16px;padding:12px;font-family:inherit;'
    + 'font-size:15px;font-weight:900;color:#2a0d0d;background:linear-gradient(160deg,#ffd0d0,#ff8f8f);display:none}'
    + '.rlg-accuse.on{display:block}'
    + '.rlg-hint{color:#cfc6e6;font-size:12.5px;font-weight:700;text-align:center;min-height:18px}'
    + '.rlg-caller{position:absolute;inset-inline:0;bottom:calc(96px + env(safe-area-inset-bottom));margin:auto;width:fit-content;max-width:88%;'
    + 'background:rgba(10,8,16,.78);border:1px solid rgba(255,233,168,.35);color:#ffe9a8;border-radius:999px;'
    + 'padding:7px 16px;font-size:14px;font-weight:800;opacity:0;transform:translateY(6px);transition:opacity .18s,transform .18s;pointer-events:none}'
    + '.rlg-caller.on{opacity:1;transform:translateY(0)}'
    + '.rlg-count{position:absolute;inset:0;display:none;place-items:center;font-size:96px;font-weight:900;color:#ffe9a8;'
    + 'text-shadow:0 10px 40px rgba(0,0,0,.85);pointer-events:none}'
    + '.rlg-count.on{display:grid;animation:rlgPop .42s cubic-bezier(.2,1.5,.4,1) both}'
    + '@keyframes rlgPop{from{transform:scale(.55);opacity:0}to{transform:scale(1);opacity:1}}'
    + '.rlg-count small{display:block;font-size:15px;font-weight:800;color:#cfc6e6;letter-spacing:.04em;text-align:center}'
    + '.rlg-count.on{display:grid}'
    + '.rlg-toast{position:absolute;top:calc(60px + env(safe-area-inset-top));inset-inline:0;margin:auto;width:fit-content;'
    + 'max-width:86%;background:rgba(10,8,16,.9);border:1px solid rgba(255,255,255,.18);border-radius:12px;'
    + 'padding:8px 14px;font-size:13px;font-weight:700;opacity:0;transition:opacity .2s;pointer-events:none}'
    + '.rlg-toast.on{opacity:1}'
    + '.rlg-tut{position:absolute;inset:0;background:rgba(8,6,14,.82);display:none;place-items:center;padding:22px;z-index:8}'
    + '.rlg-tut.on{display:grid}'
    + '.rlg-card{background:#1a1630;border:1px solid rgba(255,255,255,.14);border-radius:20px;padding:22px;max-width:420px;text-align:center}'
    + '.rlg-card p{margin:0 0 16px;font-size:16px;font-weight:800;line-height:1.7}'
    + '.rlg-res{display:flex;flex-direction:column;gap:8px;margin:0 0 18px}'
    + '.rlg-headline{font-size:18px;font-weight:900;color:#ffe9a8;margin:0 0 12px;min-height:22px}'
    + '.rlg-row.mine{border-color:rgba(255,233,168,.55);background:rgba(255,233,168,.12)}'
    + '.rlg-row.first{background:linear-gradient(90deg,rgba(255,233,168,.22),rgba(255,255,255,.06))}'
    + '.rlg-medal{font-size:17px;width:26px;text-align:center;flex:none}'
    + '@media (max-width:359px){.rlg-h1{font-size:27px}.rlg-btn{padding:14px;font-size:15px}.rlg-code{font-size:32px}}'
    + '@media (min-width:768px){.rlg-pad{padding-inline:max(18px,calc(50% - 300px))}.rlg-count{font-size:120px}}';

  // ---------- أدوات ----------
  function h(tag, attrs, kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else if (k.slice(0, 2) === 'on') e[k] = attrs[k];
      else if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    if (kids) for (const c of [].concat(kids)) if (c) e.appendChild(c);
    return e;
  }
  function $(sel) { return document.querySelector(sel); }
  function ltr(txt) { return h('span', { class: 'rlg-num', text: String(txt) }); }
  function callerSay(line) {
    const el = $('#rlgCaller');
    if (!el) return;
    el.textContent = line || '';
    el.classList.toggle('on', !!line);
    if (S.callerTimer) clearTimeout(S.callerTimer);
    if (line) S.callerTimer = setTimeout(() => { el.classList.remove('on'); }, 1400);
  }

  function toast(msg) {
    const t = $('#rlgToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    if (S.toastTimer) clearTimeout(S.toastTimer);
    S.toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
  }
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => reject(new Error('failed: ' + src));
      document.head.appendChild(s);
    });
  }

  // ---------- صوت مولَّد وقت التشغيل (مفيش ملفات صوت) ----------
  const AU = { ctx: null, on: true };
  try { AU.on = localStorage.getItem('wasla.rlg.sound') !== 'off'; } catch (e) { AU.on = true; }
  function actx() {
    if (!AU.on) return null;
    if (!AU.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      try { AU.ctx = new C(); } catch (e) { return null; }
    }
    if (AU.ctx.state === 'suspended') { try { AU.ctx.resume(); } catch (e) { /* ignore */ } }
    return AU.ctx;
  }
  function tone(freq, dur, type, gain, at, glideTo) {
    const c = actx();
    if (!c) return;
    const t0 = c.currentTime + (at || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, glideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.12), t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, gain, at) {
    const c = actx();
    if (!c) return;
    const t0 = c.currentTime + (at || 0);
    const n = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, n, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) * (1 - i / n);
    const src = c.createBufferSource();
    const g = c.createGain();
    const f = c.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1400;
    src.buffer = buf;
    g.gain.value = gain || 0.10;
    src.connect(f); f.connect(g); g.connect(c.destination);
    src.start(t0);
  }
  // نداء الحَكَم: نغمتين صاعدين زي حد بينادي قبل ما يلف
  function cue(kind) {
    if (!AU.on) return;
    if (kind === 'warn') { tone(392, 0.16, 'sine', 0.10, 0); tone(494, 0.16, 'sine', 0.10, 0.18); tone(587, 0.22, 'sine', 0.10, 0.36); }
    else if (kind === 'red') { tone(196, 0.22, 'square', 0.07, 0); tone(131, 0.42, 'sawtooth', 0.06, 0.02, 90); }
    else if (kind === 'green') { tone(523, 0.10, 'triangle', 0.10, 0); tone(784, 0.14, 'triangle', 0.09, 0.10); }
    else if (kind === 'out') { tone(330, 0.16, 'sine', 0.10, 0, 180); tone(196, 0.28, 'sine', 0.09, 0.14, 120); }
    else if (kind === 'finish') { tone(523, 0.12, 'triangle', 0.10, 0); tone(659, 0.12, 'triangle', 0.10, 0.11); tone(784, 0.20, 'triangle', 0.10, 0.22); tone(1046, 0.26, 'triangle', 0.08, 0.36); }
    else if (kind === 'splash') { noise(0.22, 0.10, 0); }
  }
  function SND_HTML() {
    const on = AU.on;
    return on
      ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';
  }
  function toggleSound() {
    AU.on = !AU.on;
    try { localStorage.setItem('wasla.rlg.sound', AU.on ? 'on' : 'off'); } catch (e) { /* ignore */ }
    for (const id of ['rlgSnd', 'rlgSndMenu']) {
      const b = document.getElementById(id);
      if (b) { b.innerHTML = SND_HTML(); b.classList.toggle('off', !AU.on); }
    }
    if (AU.on) cue('green');
  }

  // ---------- البناء ----------
  let built = false;
  function build() {
    if (built) return;
    built = true;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    const ov = h('div', { id: 'rlgOverlay' });
    ov.appendChild(h('button', { class: 'rlg-x', type: 'button', 'aria-label': 'رجوع', text: '‹', onclick: back }));

    // القائمة
    const menu = h('section', { class: 'rlg-scr on', id: 'rlgMenu' }, [
      h('div', { class: 'rlg-pad' }, [
        h('div', { class: 'rlg-menubar' }, [
          h('button', { class: 'rlg-snd', id: 'rlgSndMenu', type: 'button', 'aria-label': 'الصوت', html: SND_HTML(), onclick: toggleSound }),
        ]),
        h('h1', { class: 'rlg-h1', text: TXT.title }),
        h('p', { class: 'rlg-sub', text: TXT.sub }),
        h('button', { class: 'rlg-btn', type: 'button', text: TXT.solo, onclick: () => startSolo() }),
        h('div', { class: 'rlg-chips', id: 'rlgLevels' }, ['easy', 'normal', 'hard'].map(k =>
          h('button', { class: 'rlg-chip' + (S.level === k ? ' on' : ''), type: 'button', text: TXT[k], 'data-lv': k, onclick: () => setLevel(k) }))),
        h('button', { class: 'rlg-btn ghost', type: 'button', text: TXT.online, onclick: () => openOnline() }),
        h('button', { class: 'rlg-btn ghost', type: 'button', text: TXT.board, onclick: () => openBoard() }),
        h('p', { class: 'rlg-note', text: TXT.rules }),
        h('p', { class: 'rlg-note', text: TXT.soloNote }),
      ]),
    ]);

    // الغرفة
    const lobby = h('section', { class: 'rlg-scr', id: 'rlgLobby' }, [
      h('div', { class: 'rlg-pad' }, [
        h('h2', { class: 'rlg-h1', dir: 'ltr', text: TXT.title }),
        h('p', { class: 'rlg-sub', id: 'rlgLobbyNote', text: TXT.waiting }),
        h('div', { class: 'rlg-code', id: 'rlgCode', text: '····' }),
        h('div', { class: 'rlg-chips' }, [
          h('button', { class: 'rlg-chip', type: 'button', id: 'rlgCopy', text: TXT.copy, onclick: copyCode }),
          h('button', { class: 'rlg-chip', type: 'button', id: 'rlgShare', text: TXT.share, onclick: shareCode }),
        ]),
        h('div', { class: 'rlg-row' }, [h('b', { text: TXT.players })]),
        h('div', { id: 'rlgPlayers' }),
        h('button', { class: 'rlg-btn', type: 'button', id: 'rlgReady', text: TXT.ready, onclick: toggleReady }),
        h('button', { class: 'rlg-btn', type: 'button', id: 'rlgStart', text: TXT.start, onclick: () => N().start() }),
        h('button', { class: 'rlg-btn ghost', type: 'button', text: TXT.leave, onclick: back }),
        h('div', { class: 'rlg-row', id: 'rlgJoinRow', style: 'margin-top:14px' }, [
          h('input', { id: 'rlgJoinCode', class: 'rlg-num', placeholder: TXT.codePh, maxlength: '4', inputmode: 'text',
            style: 'flex:1;background:transparent;border:0;color:#f6f1e7;font-size:20px;font-weight:900;letter-spacing:.2em;font-family:ui-monospace,monospace;outline:none' }),
          h('button', { class: 'rlg-chip', type: 'button', text: TXT.join, onclick: joinByCode }),
        ]),
      ]),
    ]);

    // اللعب
    const play = h('section', { class: 'rlg-scr', id: 'rlgPlay' }, [
      h('canvas', { id: 'rlgCv' }),
      h('div', { class: 'rlg-hud' }, [
        h('div', { class: 'rlg-top' }, [
          h('div', { class: 'rlg-badge', id: 'rlgBadge' }, [h('span', { class: 'rlg-dot' }), h('span', { id: 'rlgBadgeTxt', text: TXT.green })]),
          h('button', { class: 'rlg-snd', id: 'rlgSnd', type: 'button', 'aria-label': 'الصوت', html: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>', onclick: toggleSound }),
          h('div', { class: 'rlg-alive' }, [h('span', { text: TXT.alive + ' ' }), ltr('0')]),
        ]),
        h('div', { class: 'rlg-mid' }, [
          h('div', { class: 'rlg-track' }, [h('i', { id: 'rlgProg' })]),
          h('div', { class: 'rlg-stam' }, [h('i', { id: 'rlgStam' })]),
          h('div', { class: 'rlg-bot' }, [h('button', { class: 'rlg-accuse', id: 'rlgAccuse', type: 'button', text: TXT.accuse, onclick: accuse })]),
          h('div', { class: 'rlg-hint', id: 'rlgHint' }),
          h('div', { class: 'rlg-caller', id: 'rlgCaller' }),
        ]),
      ]),
      h('div', { class: 'rlg-count', id: 'rlgCount' }),
      h('div', { class: 'rlg-toast', id: 'rlgToast' }),
    ]);

    // النتيجة
    const result = h('section', { class: 'rlg-scr', id: 'rlgResult' }, [
      h('div', { class: 'rlg-pad' }, [
        h('h1', { class: 'rlg-h1', text: TXT.results }),
        h('p', { class: 'rlg-headline', id: 'rlgResHead' }),
        h('div', { class: 'rlg-res', id: 'rlgResList' }),
        h('p', { class: 'rlg-note', id: 'rlgPayNote', style: 'margin:2px 0 14px' }),
        h('button', { class: 'rlg-btn', type: 'button', id: 'rlgAgain', text: TXT.again, onclick: again }),
        h('button', { class: 'rlg-btn ghost', type: 'button', text: TXT.menu, onclick: back }),
      ]),
    ]);

    const board = h('section', { class: 'rlg-scr', id: 'rlgBoard' }, [
      h('div', { class: 'rlg-pad' }, [
        h('h1', { class: 'rlg-h1', text: TXT.board }),
        h('div', { class: 'rlg-res', id: 'rlgBoardList' }),
        h('p', { class: 'rlg-note', id: 'rlgBoardMe' }),
        h('button', { class: 'rlg-btn ghost', type: 'button', text: TXT.back2, onclick: () => show('menu') }),
      ]),
    ]);

    const tut = h('div', { class: 'rlg-tut', id: 'rlgTut' }, [
      h('div', { class: 'rlg-card' }, [h('p', { id: 'rlgTutTxt' }), h('button', { class: 'rlg-btn', type: 'button', id: 'rlgTutBtn', text: TXT.tutSkip, onclick: tutNext })]),
    ]);

    ov.appendChild(menu); ov.appendChild(lobby); ov.appendChild(play); ov.appendChild(result); ov.appendChild(board); ov.appendChild(tut);
    document.body.appendChild(ov);

    const cv = $('#rlgCv');
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onUp);
    cv.addEventListener('pointerleave', onUp);
    window.addEventListener('resize', () => { if (S.screen === 'play') V().resize(); });
  }

  function show(name) {
    S.screen = name;
    for (const id of ['rlgMenu', 'rlgLobby', 'rlgPlay', 'rlgResult']) {
      const e = $('#' + id);
      if (e) e.classList.toggle('on', id === 'rlg' + name[0].toUpperCase() + name.slice(1));
    }
  }

  // ---------- القائمة ----------
  function setLevel(k) {
    S.level = k;
    const box = $('#rlgLevels');
    if (box) for (const b of box.children) b.classList.toggle('on', b.getAttribute('data-lv') === k);
  }

  function open() {
    build();
    show('menu');
    // في التطبيق الملفات دي بتتحمّل من هنا؛ وفي صفحة المعاينة بتكون محمّلة أصلاً
    const ready = (!window.WaslaRlgRules || !window.WaslaRlgView || !window.WaslaRlgNet)
      ? Promise.all([loadScript('/games/rlg12/rules.js'), loadScript('/games/rlg12/view.js'), loadScript('/games/rlg12/net.js')])
      : Promise.resolve(true);
    ready.then(() => rejoinIfAny()).catch(() => toast(TXT.netErr));
    if (S.tutDone) {
      try { S.tutDone = localStorage.getItem('wasla.rlg.tut') === '1'; } catch (e) { S.tutDone = false; }
    }
  }

  // رجوع لغرفة كانت مفتوحة على الجهاز ده (ريفريش / تاب اتقفل)
  function rejoinIfAny() {
    const code = readRoom();
    if (!code || code.length !== 4) return;
    S.mode = 'online';
    show('lobby');
    const note = $('#rlgLobbyNote');
    if (note) note.textContent = TXT.rejoining;
    N().connect().then(() => {
      N().code = code;
      N().sync();
      N().join(code);
    }).catch(() => { clearRoom(); toast(TXT.netErr); });
  }

  function back() {
    stopLoop();
    clearRoom();
    if (S.mode === 'online' && N && N()) { try { N().leave(); N().close(); } catch (e) { /* ignore */ } }
    S.online = null;
    S.match = null;
    show('menu');
  }

  // ---------- الفردي ----------
  function startSolo() {
    S.mode = 'solo';
    S.myRun = 0; S.myLane = 1; S.lastLight = 'green'; S.warnUntil = 0;
    const bots = 3;
    const names = ['نور', 'سيف', 'جنى'];
    const players = [{ id: 'me', name: TXT.you }];
    for (let i = 0; i < bots; i++) players.push({ id: 'b' + i, name: names[i] || ('بوت ' + (i + 1)), bot: true, level: S.level });
    const seed = (Math.random() * 0xffffffff) >>> 0;
    S.match = R().newMatch({ seed: seed, players: players });
    S.countdownTo = Date.now() + R().COUNTDOWN_MS;
    S.startedAt = Date.now();
    S.roundId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    S.scene = null;
    S.res = null;
    show('play');
    V().attach($('#rlgCv'));
    $('#rlgAgain').classList.toggle('hidden', false);
    startLoop();
    if (!S.tutDone) { S.tut = 1; paintTut(); }
  }

  function startLoop() {
    stopLoop();
    S.lastTs = 0;
    S.raf = requestAnimationFrame(loop);
  }
  function stopLoop() {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
  }

  function loop(ts) {
    if (S.screen !== 'play') return;
    const dt = S.lastTs ? Math.min(200, ts - S.lastTs) : 16;
    S.lastTs = ts;
    if (S.mode === 'solo') stepSolo(dt, ts);
    paint(ts);
    S.raf = requestAnimationFrame(loop);
  }

  function stepSolo(dt, ts) {
    const m = S.match;
    if (!m) return;
    const now = Date.now();
    if (now < S.countdownTo) return;
    if (m.over) { finish(m); return; }
    const inputs = {};
    inputs[0] = { run: S.myRun ? 1 : 0, lane: S.myLane };
    for (let i = 1; i < m.players.length; i++) inputs[i] = R().botInput(m.players[i], m);
    const before = m.light;
    R().step(m, dt, inputs);
    if (m.light !== before) {
      if (m.light === 'red') { S.warnUntil = 0; cue('red'); callerSay('خشبة! اقف مكانك'); }
      else { cue('green'); callerSay('اجري!'); }
      S.lastLight = m.light;
    }
    if (m.warned && !S.warnedSeen) { S.warnUntil = now + 420; S.warnedSeen = true; cue('warn'); callerSay('واحد… اتنين… تلاتة…'); }
    if (!m.warned) S.warnedSeen = false;
    if (m.over) finish(m);
  }

  function finish(m) {
    cue('finish');
    // النصيحة بتتقفل قبل ما النتيجة ترسم، عشان ما تغطيهاش
    S.tut = 0;
    paintTut();
    S.res = R().results(m);
    paintResult(S.res);
    show('result');
    stopLoop();
    if (S.mode === 'solo') paySolo();
  }

  // الجولة الفردية بتتدفع من المحفظة المشتركة: المركز الأول والوصول للنهاية بيدفعوا أكتر
  async function paySolo() {
    const note = document.getElementById('rlgPayNote');
    const me = (S.res || []).find((r) => r.name === TXT.you) || (S.res || [])[0];
    if (!me) return;
    const score = Math.min(140, Math.max(0, 100 - ((me.place || 1) - 1) * 15) + (me.out ? 0 : 40));
    try {
      const r = await fetch('/api/games/redlight/round', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundId: S.roundId, score, ms: Date.now() - (S.startedAt || Date.now()), finished: true }),
      });
      const j = await r.json();
      if (note && j && j.ok && j.reward) setPayNote(note, j.reward);
      else if (note && j && j.error === 'daily_cap') note.textContent = 'وصلت سقف جولات النهاردة — كمّل بكرة';
    } catch (e) { /* الصوت واللعب مش متأثرين */ }
  }

  // ---------- الأونلاين ----------
  async function openBoard() {
    show('board');
    const list = document.getElementById('rlgBoardList');
    const meLine = document.getElementById('rlgBoardMe');
    if (list) list.textContent = '…';
    try {
      const r = await fetch('/api/games/redlight/leaderboard', { headers: { Accept: 'application/json' } });
      const j = await r.json();
      if (!list) return;
      list.replaceChildren();
      if (!j || !j.ok || !j.top.length) { list.textContent = TXT.boardEmpty; return; }
      j.top.forEach((row) => {
        list.appendChild(h('div', { class: 'rlg-row' + (j.me && row.username === j.me.username ? ' me' : '') }, [
          h('b', { text: '\u2066' + row.rank + '.\u2069 ' + (row.name || row.username) }),
          h('span', { class: 'rlg-tag', text: row.gameCoins + ' عملة' }),
        ]));
      });
      if (meLine && j.me) meLine.textContent = TXT.boardMe + ': ' + j.me.coins + ' عملة · ' + j.me.xp + ' نقطة';
    } catch (e) { if (list) list.textContent = TXT.boardEmpty; }
  }

  function openOnline() {
    S.mode = 'online';
    show('lobby');
    $('#rlgCode').textContent = '····';
    $('#rlgPlayers').replaceChildren();
    $('#rlgLobbyNote').textContent = TXT.connecting;
    $('#rlgJoinRow').style.display = '';
    N().connect().then(() => { N().sync(); N().create(); }).catch(() => toast(TXT.netErr));
  }

  function joinByCode() {
    const inp = $('#rlgJoinCode');
    const code = String((inp && inp.value) || '').trim().toUpperCase();
    if (code.length !== 4) return toast(TXT.noRoom);
    N().code = code;
    N().connect().then(() => { N().sync(); N().join(code); }).catch(() => toast(TXT.netErr));
  }

  function copyCode() {
    const code = ($('#rlgCode') || {}).textContent || '';
    try {
      navigator.clipboard.writeText(code);
      toast(TXT.copied);
    } catch (e) { toast(code); }
  }

  // مشاركة الكود: شيت المشاركة بتاع الموبايل (واتساب/تليجرام/أي تطبيق)، ولو مش موجود ينسخ.
  // ملحوظة: ده مش الـDM composer بتاع التطبيق — ده محتاج سطر في app.js ومس مكتوب في التقرير.
  function shareCode() {
    const code = ($('#rlgCode') || {}).textContent || '';
    const text = 'العب معايا «kkcn» على وصلة — كود الغرفة: ' + code;
    if (navigator.share) {
      navigator.share({ title: 'kkcn', text: text }).catch(() => {});
      return;
    }
    try { navigator.clipboard.writeText(text); toast(TXT.copied); } catch (e) { toast(text); }
  }

  function toggleReady() {
    const mine = S.online && (S.online.players || []).find(p => p.id === S.online.you);
    N().ready(!(mine && mine.ready));
  }

  function again() {
    if (S.mode === 'solo') return startSolo();
    N().again();
    show('lobby');
  }

  function accuse() {
    const target = bestTarget();
    if (!target) return;
    if (S.mode === 'solo') {
      const res = R().accuse(S.match, 0, target.seat);
      toast(res.ok ? TXT.boost : (res.reason === 'wrong' ? TXT.frozen : TXT.netErr));
    } else {
      N().accuse(target.seat);
    }
  }

  function bestTarget() {
    const m = S.mode === 'solo' ? S.match : null;
    const list = m ? m.players.map(p => ({ seat: p.seat, name: p.name, p: p.progress, out: p.out }))
      : (S.online ? (S.online.lastPs || []).map(p => ({ seat: p.seat, name: playerName(p.seat), p: p.p, out: p.out })) : []);
    let best = null;
    for (const p of list) {
      if (p.seat === 0) continue;
      if (p.out) continue;
      if (!best || p.p > best.p) best = p;
    }
    return best;
  }

  // ---------- الرسم ----------
  function sceneFromMatch(m, ts) {
    return {
      light: m.light, warn: Date.now() < S.warnUntil, tMs: ts,
      me: { p: m.players[0].progress, st: m.players[0].stamina, run: m.players[0].run, lane: m.players[0].lane, out: m.players[0].out },
      ps: m.players.slice(1).map(p => ({ seat: p.seat, name: p.name, p: p.progress, out: p.out, fin: p.finishedAt >= 0, lane: p.lane, run: p.run, color: S.colors[p.seat % S.colors.length] })),
      puddles: m.puddles,
    };
  }

  function paint(ts) {
    const now = Date.now();
    const countEl = $('#rlgCount');
    let scene = null;
    if (S.mode === 'solo' && S.match) {
      const m = S.match;
      if (now < S.countdownTo) {
        const left = Math.ceil((S.countdownTo - now) / 1000);
        countEl.textContent = left > 0 ? String(left) : TXT.go;
        countEl.classList.add('on');
      } else {
        countEl.classList.remove('on');
      }
      scene = sceneFromMatch(m, ts);
      paintHud({ light: m.light, warn: now < S.warnUntil, alive: m.players.filter(p => !p.out).length,
        p: m.players[0].progress, st: m.players[0].stamina, out: m.players[0].out, why: m.players[0].why,
        left: Math.max(0, R().ROUND_MS - m.t), accused: m.players[0].accusedThisRed });
    } else if (S.mode === 'online' && S.scene) {
      if (S.online && S.online.phase === 'countdown') {
        const left = Math.ceil(((S.online.startAt || 0) - now) / 1000);
        countEl.textContent = left > 0 ? String(left) : TXT.go;
        countEl.classList.add('on');
      } else countEl.classList.remove('on');
      scene = S.scene;
      const o = S.online || {};
      paintHud({ light: scene.light, warn: scene.warn, alive: (scene.ps || []).filter(p => !p.out).length + (scene.me.out ? 0 : 1),
        p: scene.me.p, st: scene.me.st, out: scene.me.out, why: scene.me.why, left: o.left || 0, accused: scene.me.accused });
    }
    if (!scene) return;
    V().draw(scene);
  }

  function paintHud(st) {
    const badge = $('#rlgBadge'), txt = $('#rlgBadgeTxt');
    if (badge) {
      badge.classList.toggle('red', st.light === 'red');
      badge.classList.toggle('warn', st.light !== 'red' && !!st.warn);
      const pend = !!S.stopPend;
      badge.classList.toggle('pend', pend);
      if (pend) txt.textContent = TXT.ackNow;
      else if (S.ackState === 'got' && st.light === 'red') txt.textContent = TXT.ackGot;
      else if (S.ackState === 'safe' && st.light === 'red') txt.textContent = TXT.ackSafe;
      else txt.textContent = st.light === 'red' ? TXT.red : (st.warn ? TXT.warn : TXT.green);
    }
    const alive = $('#rlgPlay .rlg-alive .rlg-num');
    if (alive) alive.textContent = String(Math.max(0, st.alive));
    const prog = $('#rlgProg'); if (prog) prog.style.width = Math.round(Math.min(1, st.p) * 100) + '%';
    const stam = $('#rlgStam'); if (stam) stam.style.width = Math.round(Math.max(0, Math.min(100, st.st))) + '%';
    const hint = $('#rlgHint');
    if (hint) hint.textContent = st.out ? (st.why === 'accused' ? TXT.outAccused : TXT.outMoved) : '';
    const acc = $('#rlgAccuse');
    if (acc) {
      const target = bestTarget();
      const can = st.light === 'red' && !st.out && !st.accused && target;
      acc.classList.toggle('on', !!can);
      if (can) {
        const nm = target ? (target.name || playerName(target.seat)) : '';
        acc.textContent = TXT.accuse + (nm ? ' ' + nm : '');
      }
    }
  }

  function mySeat() {
    if (S.mode === 'solo') return 0;
    const o = S.online;
    if (!o || !o.players) return 0;
    const me = o.players.find(p => p.id === o.you);
    return me ? me.seat : 0;
  }

  function paintResult(list) {
    const box = $('#rlgResList');
    if (!box) return;
    const seat = mySeat();
    const rows = (list || []).map(r => {
      // أرقام بدل ميداليات الإيموجي: مفيش اعتماد على خط إيموجي
      const medal = String(r.place);
      const mine = r.seat === seat;
      return h('div', { class: 'rlg-row' + (mine ? ' mine' : '') + (r.place === 1 ? ' first' : '') }, [
        h('span', { class: 'rlg-medal', text: medal }),
        h('b', { text: (r.name || '') + (mine ? ' (' + TXT.you + ')' : '') }),
        h('span', { class: 'rlg-tag' + (r.place === 1 ? ' ok' : ''), text: r.out ? 'خرج' : (r.timeMs > 0 ? (r.timeMs / 1000).toFixed(1) + ' ث' : '—') }),
      ]);
    });
    const mineRow = (list || []).find(r => r.seat === seat);
    const head = $('#rlgResHead');
    if (head) {
      if (!mineRow) head.textContent = '';
      else if (mineRow.place === 1) head.textContent = 'كسبت! ' + (mineRow.timeMs > 0 ? 'وقتك ' + (mineRow.timeMs / 1000).toFixed(1) + ' ثانية' : '');
      else head.textContent = 'المركز ' + mineRow.place + ' من ' + list.length + (mineRow.out ? ' — خرجت' : '');
    }
    box.replaceChildren(...rows);
  }

  // ---------- التعليم ----------
  function paintTut() {
    const box = $('#rlgTut');
    if (!box) return;
    if (!S.tut) { box.classList.remove('on'); return; }
    $('#rlgTutTxt').textContent = S.tut === 1 ? TXT.tut1 : S.tut === 2 ? TXT.tut2 : TXT.tut3;
    $('#rlgTutBtn').textContent = S.tut >= 3 ? TXT.tutSkip : 'التالي';
    box.classList.add('on');
  }
  function tutNext() {
    S.tut = S.tut >= 3 ? 0 : S.tut + 1;
    if (!S.tut) {
      S.tutDone = true;
      try { localStorage.setItem('wasla.rlg.tut', '1'); } catch (e) { /* ignore */ }
    }
    paintTut();
  }

  // ---------- تحكم اللمس ----------
  function onDown(e) {
    if (S.screen !== 'play') return;
    if (e.target && e.target.id !== 'rlgCv') return;
    S.pointer = e.pointerId;
    S.dragX = e.clientX;
    setRun(1);
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }
  function onMove(e) {
    if (S.pointer !== e.pointerId) return;
    const dx = e.clientX - S.dragX;
    if (Math.abs(dx) > 26) {
      const dir = dx > 0 ? 1 : -1;
      S.myLane = Math.max(0, Math.min(2, S.myLane + dir));
      S.dragX = e.clientX;
      if (S.mode === 'online' && N && N()) N().input(S.myRun, S.myLane);
    }
  }
  function onUp(e) {
    if (S.pointer !== -1 && e.pointerId !== S.pointer) return;
    S.pointer = -1;
    setRun(0);
  }
  function sendInput(run, fixedTs) {
    if (!(S.mode === 'online' && N && N())) return 0;
    S.inSeq = (S.inSeq || 0) + 1;
    const ts = fixedTs || Date.now();
    try { N().input(run, S.myLane, { seq: S.inSeq, tok: S.redTok == null ? 0 : S.redTok, id: S.inSeq, ts: ts }); } catch (e) { /* ignore */ }
    S.lastSent = Date.now();
    return S.inSeq;
  }

  // وقفة مستنية إقرار الاستلام: بنعيدها كل ١٢٠ مللي (بحد أقصى ٨ محاولات) لغاية ما السيرفر يقول وصلت
  function armStopResend(ts) {
    if (S.stopTimer) clearInterval(S.stopTimer);
    S.stopPend = { ts: ts || Date.now(), tries: 0, lastId: 0 };
    S.stopTimer = setInterval(() => {
      if (!S.stopPend || S.online == null || S.online.phase !== 'play') { clearInterval(S.stopTimer); S.stopTimer = null; return; }
      if (S.stopPend.tries >= 8) { clearInterval(S.stopTimer); S.stopTimer = null; return; }
      S.stopPend.tries++;
      S.stopPend.lastId = sendInput(0, S.stopPend.ts);
    }, 120);
  }
  function clearStopPend() {
    if (S.stopTimer) clearInterval(S.stopTimer);
    S.stopTimer = null;
    S.stopPend = null;
  }

  function setRun(v) {
    S.myRun = v;
    if (S.mode === 'online' && N && N() && S.online && S.online.phase === 'play') {
      const ts = Date.now();
      sendInput(v, ts);
      if (v === 0) armStopResend(ts); else clearStopPend();
    }
  }

  // ---------- رسائل السيرفر ----------
  function onNet(m) {
    if (!m || typeof m.type !== 'string') return;
    if (m.type === 'rlg:room') {
      S.online = Object.assign(S.online || {}, {
        code: m.code, phase: m.phase, you: m.you, host: m.host, players: m.players || [],
      });
      if (m.code) saveRoom(m.code);
      if (m.phase === 'lobby') { paintLobby(); show('lobby'); }
      if (m.phase === 'over') { /* النتيجة بتيجي في rlg:end */ }
      return;
    }
    if (m.type === 'rlg:resume') {
      // رجوع لماتش شغال بعد ريفريش: من غير السطر ده العميل بيعرف إن الغرفة في اللعب
      // بس بيفضل واقف على شاشة اللوبي
      S.online = Object.assign(S.online || {}, { phase: 'play', code: m.code || (S.online && S.online.code) });
      if (m.code) saveRoom(m.code);
      if (m.tok != null) S.redTok = m.tok;
      const rs = m.puddleSeed != null ? (m.puddleSeed >>> 0) : null;
      S.puddleSeed = rs;
      if (!S.scene) {
        // ترتيب الإطارات بيكمل من آخر ترتيب قبله السيرفر: من غيره إطارات العميل الراجع كلها هتترفض
        S.myRun = 0; S.myLane = 1; S.inSeq = Math.max(0, Number(m.seq) || 0); S.redTok = m.tok != null ? m.tok : 0; S.ackState = '';
        S.scene = { light: 'green', warn: false, tMs: 0, me: { p: 0, st: 100, run: 0, lane: 1, out: false, why: '', accused: false }, ps: [], puddles: rs != null ? R().makePuddles(rs) : [] };
        S.online.lastPs = [];
      } else if (rs != null && (!S.scene.puddles || !S.scene.puddles.length)) {
        S.scene.puddles = R().makePuddles(rs);
      }
      show('play');
      V().attach($('#rlgCv'));
      startLoop();
      return;
    }
    if (m.type === 'rlg:begin') {
      S.online = Object.assign(S.online || {}, { phase: 'countdown', startAt: m.startAt });
      S.myRun = 0; S.myLane = 1;
      S.puddleSeed = m.puddleSeed != null ? (m.puddleSeed >>> 0) : null;
      const puddles = m.puddleSeed != null ? R().makePuddles(m.puddleSeed >>> 0) : [];
      S.scene = { light: 'green', warn: false, tMs: 0, me: { p: 0, st: 100, run: 0, lane: 1, out: false, why: '', accused: false }, ps: [], puddles: puddles };
      S.online.lastPs = [];
      S.res = null;
      show('play');
      V().attach($('#rlgCv'));
      startLoop();
      return;
    }
    if (m.type === 'rlg:live') {
      if (S.online) S.online.phase = 'play';
      return;
    }
    if (m.type === 'rlg:light') {
      if (m.state === 'red' && m.tok != null) { S.redTok = m.tok; }
      if (S.scene) { S.scene.light = m.state; if (m.state === 'red') S.scene.warn = false; }
      if (m.state === 'red') { cue('red'); callerSay('خشبة! اقف مكانك'); } else { cue('green'); callerSay('اجري!'); }
      return;
    }
    if (m.type === 'rlg:ack') {
      // وصلت: السيرفر استلم الوقفة. مش معناها إنها آمنة
      if (S.stopPend && m.id != null && m.id >= (S.stopPend.lastId || 0)) { clearStopPend(); S.ackState = 'got'; }
      return;
    }
    if (m.type === 'rlg:safe') {
      // حكم السيرفر إن الوقفة كانت جوه السماحية
      S.ackState = 'safe';
      return;
    }
    if (m.type === 'rlg:warn') { if (S.scene) S.scene.warn = true; cue('warn'); callerSay('واحد… اتنين… تلاتة…'); return; }
    if (m.type === 'rlg:tick') {
      if (!S.scene) return;
      S.scene.light = m.light;
      S.scene.warn = !!m.warn;
      S.scene.tMs = m.t;
      const me = m.me || {};
      // توكن الأحمر الحالي مع كل لقطة: لو العميل فاته حدث النور (رجوع أو قطع) بيلحق نفسه بنفسه
      if (me.tok != null) S.redTok = me.tok;
      S.scene.me = { p: me.p || 0, st: me.st || 0, run: me.run || 0, lane: S.myLane, out: !!me.out, why: me.why || '', accused: !!me.accused };
      S.scene.ps = (m.ps || []).filter(p => p.seat !== me.seat).map(p => ({ seat: p.seat, name: playerName(p.seat), p: p.p, out: p.out, fin: p.fin, lane: 1, run: 0, color: S.colors[p.seat % S.colors.length] }));
      if (S.online) { S.online.left = m.left; S.online.lastPs = m.ps || []; }
      // نبضة مدخلات ٤ مرات في الثانية عشان السيرفر يفضل عارف إحنا فين
      if (S.online && S.online.phase === 'play' && Date.now() - S.lastSent > 250) sendInput(S.myRun);
      return;
    }
    if (m.type === 'rlg:judge') {
      // الاتهام الأونلاين بيرجع «معلّق» الأول، والحكم النهائي بييجي بعدين بنفس الرسالة
      if (m.pending) toast(TXT.accuseWait);
      else toast(m.ok ? TXT.boost : (m.by === 0 ? TXT.frozen : TXT.accused));
      return;
    }
    if (m.type === 'rlg:out') {
      cue('out');
      if (m.seat === 0) toast(m.why === 'accused' ? TXT.outAccused : TXT.outMoved);
      return;
    }
    if (m.type === 'rlg:peer') { toast((m.name || '') + ' ' + TXT.peerLeft); return; }
    if (m.type === 'rlg:end') {
      cue('finish');
      S.res = (m.results || []).map(r => ({ seat: r.seat, place: r.place, name: playerName(r.seat), out: r.out, timeMs: r.timeMs }));
      paintResult(S.res);
      show('result');
      stopLoop();
      return;
    }
    if (m.type === 'rlg:error') {
      if (m.code === 'no_room') { clearRoom(); toast(TXT.roomGone); show('lobby'); }
      else toast(errText(m.code));
      return;
    }
  }

  function playerName(seat) {
    const p = (S.online && S.online.players || []).find(x => x.seat === seat);
    return p ? (p.name || p.username || '') : '';
  }

  function errText(code) {
    const map = { no_room: TXT.noRoom, full: TXT.roomFull, busy: TXT.netErr, not_host: TXT.hostOnly,
      need_players: TXT.needPlayers, need_ready: TXT.needReady, already_started: TXT.netErr };
    return map[code] || TXT.netErr;
  }

  function paintLobby() {
    const o = S.online;
    if (!o) return;
    $('#rlgCode').textContent = o.code || '····';
    $('#rlgLobbyNote').textContent = TXT.waiting;
    const mine = (o.players || []).find(p => p.id === o.you);
    $('#rlgReady').textContent = mine && mine.ready ? TXT.notReady : TXT.ready;
    const isHost = o.host === o.you;
    const startBtn = $('#rlgStart');
    startBtn.style.display = isHost ? '' : 'none';
    const readyCount = (o.players || []).filter(p => p.ready && p.connected).length;
    startBtn.disabled = (o.players || []).length < 2 || readyCount < 2;
    $('#rlgJoinRow').style.display = (o.players || []).length >= 2 ? 'none' : '';
    $('#rlgPlayers').replaceChildren(...(o.players || []).map(p => h('div', { class: 'rlg-row' }, [
      h('b', { text: (p.name || p.username || '') + (p.id === o.you ? ' (' + TXT.you + ')' : '') }),
      h('span', { class: 'rlg-tag' + (p.host ? ' host' : p.ready ? ' ok' : ''), text: p.host ? 'صاحب الغرفة' : (p.ready ? TXT.ready : TXT.notReady) }),
    ])));
  }

  window.WaslaRlg = { open: open, close: back, onNet: onNet, toast: toast, _S: S };
})();
