// ارسم وخمّن — أول ألعاب مركز الألعاب: رسم على كانفس بالمليم، تخمين في الشات، ونقط من السيرفر.
// Draw & Guess for Wasla: paper-look canvas, Arabic-first RTL, solo against an AI opponent
// and real online rooms over the app's own WebSocket. Rules live in engine.js (shared with the server).
(function () {
  'use strict';
  if (window.WaslaDraw) return;

  const TXT = {
    ar: {
      title: 'ارسم وخمّن', sub: 'ارسم كلمة وخلي الباقي يخمنها',
      solo: 'العب لوحدك', online: 'العب مع أصحابك', howto: 'إزاي تلعب',
      rules: 'واحد بيرسم كلمة سر، والباقي بيخمنوا في الشات. كل ما تخمّن أسرع، نقطك أكتر. الراسم بياخد نقط على كل واحد يعرف.',
      level: 'الصعوبة', easy: 'سهل', normal: 'متوسط', hard: 'صعب',
      best: 'أحسن نتيجة', create: 'اعمل غرفة', join: 'انضم لغرفة', codePh: 'كود الغرفة',
      waiting: 'ده كود غرفة — ابعت لصحابك يدخلوا بيه', lobby: 'الغرفة', players: 'اللاعبين',
      ready: 'جاهز', notReady: 'مش جاهز', start: 'ابدأ الماتش', hostOnly: 'صاحب الغرفة بس اللي يبدأ',
      needPlayers: 'محتاجين لاعبين اتنين على الأقل', leave: 'خروج', roomFull: 'الغرفة مليانة',
      noRoom: 'مفيش غرفة بالكود ده', joining: 'بندخل...', netErr: 'حصلت مشكلة في الاتصال، جرّب تاني',
      netLost: 'الاتصال قطع — بنحاول نرجع', you: 'انت', ai: 'الخصم',
      choose: 'اختار كلمة ترسمها', chooser: 'الراسم بيختار كلمة...', drawing: 'بيرسم', guessPh: 'اكتب تخمينك',
      send: 'ابعت', round: 'جولة', of: 'من', points: 'نقطة', guessed: 'خمّن صح!', wordWas: 'الكلمة كانت',
      waitingDrawer: 'مستنيين الراسم يختار', timeUp: 'خلص الوقت', allGuessed: 'الكل عرف الكلمة',
      results: 'النتيجة', again: 'لعبة تانية', menu: 'القائمة', won: 'كسبت', lost: 'خسرت', draw: 'تعادل',
      hint: 'تلميح', eraser: 'ممحاة', undo: 'تراجع', clear: 'مسح', color: 'لون', size: 'سُمك',
      chooseCat: 'الفئة', youDraw: 'دورك ترسم', guessNow: 'خمّن الرسمة', drawerLeft: 'الراسم خرج',
      scores: 'النقط', waitingStart: 'مستنيين صاحب الغرفة يبدأ', copied: 'الكود اتنسخ',
      offlineSolo: 'الخصم بيرسم وبيخمّن لوحده، ومش بيشوف الكلمة',
    },
    en: {
      title: 'Draw & Guess', sub: 'Draw a word, let the others guess it',
      solo: 'Play solo', online: 'Play with friends', howto: 'How to play',
      rules: 'One player draws a secret word and the rest guess in chat. The faster you guess, the more points. The drawer scores for every correct guess.',
      level: 'Difficulty', easy: 'Easy', normal: 'Normal', hard: 'Hard',
      best: 'Best score', create: 'Create a room', join: 'Join a room', codePh: 'Room code',
      waiting: 'This is your room code — send it to your friends', lobby: 'Room', players: 'Players',
      ready: 'Ready', notReady: 'Not ready', start: 'Start match', hostOnly: 'Only the host can start',
      needPlayers: 'You need at least two players', leave: 'Leave', roomFull: 'This room is full',
      noRoom: 'No room with that code', joining: 'Joining...', netErr: 'Connection problem, try again',
      netLost: 'Connection lost — reconnecting', you: 'You', ai: 'Opponent',
      choose: 'Pick a word to draw', chooser: 'The drawer is picking a word...', drawing: 'drawing', guessPh: 'Type your guess',
      send: 'Send', round: 'Round', of: 'of', points: 'points', guessed: 'guessed it!', wordWas: 'The word was',
      waitingDrawer: 'Waiting for the drawer', timeUp: 'Time is up', allGuessed: 'Everyone guessed it',
      results: 'Results', again: 'Play again', menu: 'Menu', won: 'You win', lost: 'You lost', draw: 'Draw',
      hint: 'Hint', eraser: 'Eraser', undo: 'Undo', clear: 'Clear', color: 'Colour', size: 'Size',
      chooseCat: 'Category', youDraw: 'Your turn to draw', guessNow: 'Guess the drawing', drawerLeft: 'The drawer left',
      scores: 'Scores', waitingStart: 'Waiting for the host to start', copied: 'Code copied',
      offlineSolo: 'The opponent draws and guesses on its own, and never sees the word',
    },
  };
  let T = TXT.ar;
  function syncLang() {
    const code = (window.WaslaLang && window.WaslaLang.current && window.WaslaLang.current()) || 'ar';
    T = TXT[code] || TXT.ar;
  }

  const COLORS = ['#1b1b1f', '#e0483c', '#f2a20c', '#2f9e44', '#1c7ed6', '#7048e8', '#d6336c', '#8a5a2b'];
  const SIZES = [4, 9, 18];

  const CSS = ''
    + '#dgOverlay{position:fixed;inset:0;z-index:120;display:flex;flex-direction:column;direction:rtl;'
    + 'background:radial-gradient(120% 80% at 50% 0%,#2a2340,#171327 60%,#100d1c);color:#f6f1e7;'
    + 'font-family:inherit;overscroll-behavior:contain}'
    + '.dg-top{display:flex;align-items:center;gap:10px;padding:calc(8px + env(safe-area-inset-top)) 12px 8px;flex:none}'
    + '.dg-back{width:38px;height:38px;flex:none;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f6f1e7;font-size:18px;line-height:1;display:grid;place-items:center}'
    + '.dg-round{font-size:13px;color:#c9bfe6;font-weight:700}'
    + '.dg-timer{margin-inline-start:auto;font-variant-numeric:tabular-nums;font-weight:900;font-size:19px;color:#ffe9a8;'
    + 'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:4px 12px;min-width:64px;text-align:center}'
    + '.dg-timer.warn{color:#ff8b7a;border-color:rgba(255,139,122,.5)}'
    + '.dg-players{display:flex;gap:8px;overflow-x:auto;padding:0 12px 8px;flex:none;scrollbar-width:none}'
    + '.dg-players::-webkit-scrollbar{display:none}'
    + '.dg-p{display:flex;align-items:center;gap:7px;flex:none;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);'
    + 'border-radius:999px;padding:5px 11px 5px 6px;font-size:13px;max-width:190px}'
    + '.dg-p .dg-av{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:900;color:#191428;flex:none}'
    + '.dg-p b{font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:80px}'
    + '.dg-p .dg-sc{color:#ffe9a8;font-weight:900;font-variant-numeric:tabular-nums}'
    + '.dg-p.me{border-color:rgba(255,233,168,.55);background:rgba(255,233,168,.12)}'
    + '.dg-p.drawing{border-color:#8ce99a;box-shadow:0 0 0 1px rgba(140,233,154,.4)}'
    + '.dg-p.done .dg-av{background:#8ce99a !important}'
    + '.dg-p.off{opacity:.45}'
    + '.dg-canvaswrap{position:relative;flex:1 1 auto;margin:0 10px;border-radius:18px;background:#fffdf7;overflow:hidden;'
    + 'box-shadow:0 18px 40px -24px rgba(0,0,0,.8);min-height:150px}'
    + '.dg-canvaswrap canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:crosshair}'
    + '.dg-wordbar{position:absolute;inset-inline:0;top:0;display:flex;align-items:center;gap:8px;justify-content:center;'
    + 'padding:6px 10px;background:linear-gradient(#fffdf7,rgba(255,253,247,.82));font-weight:900;color:#241d3a}'
    + '.dg-wordbar .dg-mask{font-size:19px;letter-spacing:.16em;direction:ltr;unicode-bidi:isolate;font-family:inherit}'
    + '.dg-wordbar .dg-cat{font-size:11px;font-weight:700;color:#7a6fa0;background:#f0ebff;border-radius:999px;padding:2px 9px}'
    + '.dg-wordbar .dg-who{font-size:11px;font-weight:700;color:#8a7fae}'
    + '.dg-veil{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:24px;'
    + 'background:rgba(255,253,247,.94);color:#241d3a;font-weight:800;font-size:15px;line-height:1.6;z-index:2}'
    + '.dg-veil.hidden{display:none}'
    + '.dg-veil .dg-big{font-size:26px;display:block;margin-bottom:6px}'
    + '.dg-tools{display:flex;align-items:center;gap:8px;padding:8px 12px;flex:none;overflow-x:auto;scrollbar-width:none}'
    + '.dg-tools::-webkit-scrollbar{display:none}'
    + '.dg-tools.hidden{display:none}'
    + '.dg-sw{width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.35);flex:none;padding:0}'
    + '.dg-sw.on{box-shadow:0 0 0 3px rgba(255,233,168,.9);border-color:#fff}'
    + '.dg-tbtn{flex:none;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f6f1e7;'
    + 'border-radius:12px;font:inherit;font-size:12px;font-weight:700;padding:8px 11px;display:grid;place-items:center}'
    + '.dg-tbtn.on{background:#ffe9a8;color:#241d3a}'
    + '.dg-sep{width:1px;height:22px;background:rgba(255,255,255,.16);flex:none}'
    + '.dg-chat{flex:none;max-height:84px;overflow-y:auto;padding:0 14px 4px;font-size:13px;line-height:1.5}'
    + '.dg-chat .dg-line{color:#cfc6e6;word-break:break-word}'
    + '.dg-chat .dg-line b{color:#fff}'
    + '.dg-chat .dg-line.ok{color:#8ce99a;font-weight:800}'
    + '.dg-chat .dg-line.sys{color:#a89ecb;font-style:italic}'
    + '.dg-guess{display:flex;gap:8px;padding:6px 12px calc(10px + env(safe-area-inset-bottom));flex:none}'
    + '.dg-guess.hidden{display:none}'
    + '.dg-guess input{flex:1;min-width:0;padding:13px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.16);'
    + 'background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:15px}'
    + '.dg-guess input::placeholder{color:#9c92bd}'
    + '.dg-guess button{flex:none;padding:0 18px;border-radius:14px;border:0;background:linear-gradient(180deg,#ffe9a8,#e0b83f);'
    + 'color:#241d3a;font:inherit;font-weight:900;font-size:14px}'
    + '.dg-modal{position:fixed;inset:0;z-index:130;display:grid;place-items:center;padding:18px;'
    + 'background:rgba(12,9,22,.82);backdrop-filter:blur(6px);direction:rtl}'
    + '.dg-modal.hidden{display:none}'
    + '.dg-card{width:min(430px,100%);max-height:92vh;overflow-y:auto;border-radius:22px;padding:20px;'
    + 'background:linear-gradient(180deg,#241d3a,#191428);border:1px solid rgba(255,233,168,.24);color:#f6f1e7;'
    + 'box-shadow:0 30px 70px -30px #000}'
    + '.dg-card h3{margin:0;font-size:25px;letter-spacing:.01em}'
    + '.dg-card p{margin:6px 0 14px;color:#b7adcf;font-size:13.5px;line-height:1.65}'
    + '.dg-card .dg-big-btn{width:100%;padding:14px;border-radius:15px;border:0;font:inherit;font-weight:900;font-size:15.5px;'
    + 'background:linear-gradient(180deg,#ffe9a8,#e0b83f);color:#241d3a;margin-top:9px}'
    + '.dg-card .dg-big-btn.ghost{background:rgba(255,255,255,.08);color:#f6f1e7;border:1px solid rgba(255,255,255,.18)}'
    + '.dg-card .dg-big-btn:disabled{opacity:.45}'
    + '.dg-seg{display:flex;gap:6px;margin-top:6px}'
    + '.dg-seg button{flex:1;padding:10px;border-radius:12px;border:1px solid rgba(255,255,255,.16);'
    + 'background:rgba(255,255,255,.06);color:#f6f1e7;font:inherit;font-weight:700;font-size:13px}'
    + '.dg-seg button.on{background:#ffe9a8;color:#241d3a;border-color:#ffe9a8}'
    + '.dg-joinrow{display:flex;gap:8px;margin-top:9px}'
    + '.dg-joinrow input{flex:1;min-width:0;padding:13px;border-radius:13px;border:1px solid rgba(255,255,255,.2);'
    + 'background:rgba(255,255,255,.07);color:#fff;font:inherit;font-size:19px;font-weight:900;letter-spacing:.3em;'
    + 'text-align:center;text-transform:uppercase}'
    + '.dg-joinrow button{flex:none;padding:0 16px;border-radius:13px;border:0;background:#ffe9a8;color:#241d3a;font:inherit;font-weight:900}'
    + '.dg-code{font-size:34px;font-weight:900;letter-spacing:.22em;direction:ltr;text-align:center;color:#ffe9a8;margin:10px 0 4px}'
    + '.dg-words{display:grid;gap:9px;margin-top:12px}'
    + '.dg-words button{padding:15px;border-radius:15px;border:1px solid rgba(255,233,168,.4);background:rgba(255,233,168,.1);'
    + 'color:#ffe9a8;font:inherit;font-weight:900;font-size:17px}'
    + '.dg-lobby-list{display:grid;gap:7px;margin:10px 0}'
    + '.dg-lobby-row{display:flex;align-items:center;gap:9px;background:rgba(255,255,255,.06);border-radius:12px;padding:8px 11px;font-size:13.5px}'
    + '.dg-lobby-row .dg-av{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;font-weight:900;font-size:11px;color:#191428}'
    + '.dg-lobby-row .dg-tag{margin-inline-start:auto;font-size:11.5px;font-weight:800;color:#8ce99a}'
    + '.dg-lobby-row .dg-tag.wait{color:#c9bfe6}'
    + '.dg-lobby-row .dg-tag.host{color:#ffe9a8}'
    + '.dg-result-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:13px;background:rgba(255,255,255,.06);margin-bottom:7px}'
    + '.dg-result-row.win{background:rgba(255,233,168,.16);border:1px solid rgba(255,233,168,.45)}'
    + '.dg-result-row .dg-place{font-weight:900;color:#ffe9a8;width:22px;text-align:center}'
    + '.dg-result-row .dg-pts{margin-inline-start:auto;font-weight:900;color:#fff}'
    + '.dg-note{color:#9c92bd;font-size:12px;margin-top:10px;line-height:1.6}'
    + '@media (max-height:560px){.dg-chat{max-height:52px}.dg-players{padding-bottom:4px}}'
    + '@media (min-width:900px){.dg-canvaswrap{margin:0 auto;max-width:760px;width:100%}'
    + '.dg-chat{max-height:120px;padding-inline:max(14px,calc((100% - 760px)/2))}'
    + '.dg-guess{padding-inline:max(12px,calc((100% - 760px)/2))}.dg-tools{padding-inline:max(12px,calc((100% - 760px)/2))}}';

  function inject() {
    if (document.getElementById('dgCss')) return;
    const s = document.createElement('style'); s.id = 'dgCss'; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function h(tag, attrs, kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') e[k] = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (kids) for (const k of kids) if (k) e.appendChild(k);
    return e;
  }

  let el = null, mounted = false;
  let cv = null, ctx = null, dpr = 1;
  let dirty = false, raf = 0;
  const S = {
    mode: 'solo', phase: 'menu', level: 'normal',
    round: 0, rounds: 4, drawer: '', word: '', mask: '', category: '',
    deadline: 0, duration: 60000, scores: {}, players: [],
    isDrawer: false, myName: '', host: '', code: '',
  };
  let strokes = [];      // [{ id, w, c, pts:[[x,y],...] }]
  let tool = { color: COLORS[0], size: SIZES[1], eraser: false };
  let drawing = null;    // الخط اللي بيتعمل دلوقتي (راسم بس)
  let pending = [];      // نقاط لسه ما اتبعتتش للسيرفر
  let aiQueue = [];      // خطوط الخصم اللي بتترسم بالتدريج
  let tickTimer = 0, soloTimers = [];

  // ---------- الكانفس ----------
  function resize() {
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr);
    cv.height = Math.round(r.height * dpr);
    dirty = true;
    draw();
  }

  function paintStroke(s) {
    if (!s.pts || s.pts.length < 1) return;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = s.c; ctx.fillStyle = s.c;
    const W = cv.width, H = cv.height;
    const w = Math.max(1, s.w * dpr * 0.55);
    ctx.lineWidth = w;
    if (s.pts.length === 1) {
      const p = s.pts[0];
      ctx.beginPath(); ctx.arc(p[0] * W, p[1] * H, w / 2, 0, Math.PI * 2); ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(s.pts[0][0] * W, s.pts[0][1] * H);
    for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0] * W, s.pts[i][1] * H);
    ctx.stroke();
  }

  function draw() {
    if (!ctx || !cv) return;
    dirty = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(0, 0, cv.width, cv.height);
    for (const s of strokes) paintStroke(s);
    if (drawing) paintStroke(drawing);
  }

  function loop() {
    raf = 0;
    if (dirty) draw();
    if (mounted) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && mounted) raf = requestAnimationFrame(loop); }


  // ---------- الواجهة ----------
  const $ = id => (el ? el.querySelector('#' + id) : null);
  let ui = {};

  function markup() {
    const root = h('div', { id: 'dgOverlay', dir: 'rtl' });
    const top = h('div', { class: 'dg-top' }, [
      h('button', { class: 'dg-back', id: 'dgBack', type: 'button', 'aria-label': T.leave, text: '\u2192' }),
      h('span', { class: 'dg-round', id: 'dgRound' }),
      h('span', { class: 'dg-timer', id: 'dgTimer', text: '\u2014' }),
    ]);
    const canvas = h('canvas', { id: 'dgCanvas' });
    const wordbar = h('div', { class: 'dg-wordbar' }, [
      h('span', { class: 'dg-cat', id: 'dgCat' }),
      h('span', { class: 'dg-mask', id: 'dgMask', text: '' }),
    ]);
    const veil = h('div', { class: 'dg-veil hidden', id: 'dgVeil' });
    const wrap = h('div', { class: 'dg-canvaswrap', id: 'dgWrap' }, [canvas, wordbar, veil]);
    const players = h('div', { class: 'dg-players', id: 'dgPlayers' });
    const tools = h('div', { class: 'dg-tools hidden', id: 'dgTools' });
    const chat = h('div', { class: 'dg-chat', id: 'dgChat' });
    const input = h('input', { id: 'dgGuess', type: 'text', placeholder: T.guessPh, autocomplete: 'off', maxlength: '48', 'aria-label': T.guessPh });
    const form = h('form', { class: 'dg-guess hidden', id: 'dgGuessForm' }, [input, h('button', { type: 'submit', text: T.send })]);
    root.appendChild(top); root.appendChild(players); root.appendChild(wrap);
    root.appendChild(tools); root.appendChild(chat); root.appendChild(form);

    const menu = h('div', { class: 'dg-modal', id: 'dgMenu' }, [
      h('div', { class: 'dg-card' }, [
        h('h3', { text: T.title }),
        h('p', { text: T.sub }),
        h('button', { class: 'dg-big-btn', id: 'dgSolo', type: 'button', text: T.solo }),
        h('div', { class: 'dg-seg', id: 'dgLevel' }, ['easy', 'normal', 'hard'].map(k =>
          h('button', { type: 'button', 'data-level': k, text: T[k] }))),
        h('button', { class: 'dg-big-btn ghost', id: 'dgOnline', type: 'button', text: T.online }),
        h('div', { id: 'dgNetBox', class: 'hidden' }, [
          h('button', { class: 'dg-big-btn', id: 'dgCreate', type: 'button', text: T.create }),
          h('div', { class: 'dg-joinrow' }, [
            h('input', { id: 'dgCodeIn', type: 'text', inputmode: 'text', placeholder: T.codePh, maxlength: '4', 'aria-label': T.codePh }),
            h('button', { id: 'dgJoin', type: 'button', text: T.join }),
          ]),
          h('div', { class: 'dg-note', id: 'dgNetNote' }),
        ]),
        h('p', { class: 'dg-note', id: 'dgRules', text: T.rules }),
        h('p', { class: 'dg-note', id: 'dgBest' }),
      ]),
    ]);

    const lobby = h('div', { class: 'dg-modal hidden', id: 'dgLobby' }, [
      h('div', { class: 'dg-card' }, [
        h('h3', { text: T.lobby }),
        h('p', { text: T.waiting }),
        h('div', { class: 'dg-code', id: 'dgCode', text: '' }),
        h('div', { class: 'dg-lobby-list', id: 'dgLobbyList' }),
        h('button', { class: 'dg-big-btn', id: 'dgReady', type: 'button', text: T.ready }),
        h('button', { class: 'dg-big-btn', id: 'dgStart', type: 'button', text: T.start }),
        h('button', { class: 'dg-big-btn ghost', id: 'dgLeave', type: 'button', text: T.leave }),
        h('div', { class: 'dg-note', id: 'dgLobbyNote' }),
      ]),
    ]);

    const choose = h('div', { class: 'dg-modal hidden', id: 'dgChoose' }, [
      h('div', { class: 'dg-card' }, [
        h('h3', { text: T.choose }),
        h('p', { id: 'dgChooseSub' }),
        h('div', { class: 'dg-words', id: 'dgWords' }),
      ]),
    ]);

    const result = h('div', { class: 'dg-modal hidden', id: 'dgResult' }, [
      h('div', { class: 'dg-card' }, [
        h('h3', { id: 'dgResTitle', text: T.results }),
        h('div', { id: 'dgResRows' }),
        h('button', { class: 'dg-big-btn', id: 'dgAgain', type: 'button', text: T.again }),
        h('button', { class: 'dg-big-btn ghost', id: 'dgToMenu', type: 'button', text: T.menu }),
        h('div', { class: 'dg-note', id: 'dgResNote' }),
      ]),
    ]);

    root.appendChild(menu); root.appendChild(lobby); root.appendChild(choose); root.appendChild(result);
    return root;
  }

  function cache() {
    ui = {
      overlay: $('dgOverlay'), back: $('dgBack'), round: $('dgRound'), timer: $('dgTimer'),
      players: $('dgPlayers'), wrap: $('dgWrap'), veil: $('dgVeil'), mask: $('dgMask'), cat: $('dgCat'),
      tools: $('dgTools'), chat: $('dgChat'), guess: $('dgGuess'), guessForm: $('dgGuessForm'),
      menu: $('dgMenu'), lobby: $('dgLobby'), choose: $('dgChoose'), result: $('dgResult'),
      lobbyList: $('dgLobbyList'), code: $('dgCode'), ready: $('dgReady'), start: $('dgStart'), leave: $('dgLeave'),
      words: $('dgWords'), resRows: $('dgResRows'), resTitle: $('dgResTitle'), again: $('dgAgain'),
      level: $('dgLevel'), best: $('dgBest'), netBox: $('dgNetBox'), netNote: $('dgNetNote'),
      lobbyNote: $('dgLobbyNote'), resNote: $('dgResNote'), toMenu: $('dgToMenu'), create: $('dgCreate'),
      join: $('dgJoin'), codeIn: $('dgCodeIn'), solo: $('dgSolo'), online: $('dgOnline'),
    };
    cv = $('dgCanvas');
    ctx = cv ? cv.getContext('2d') : null;
  }

  function showModal(which) {
    for (const k of ['menu', 'lobby', 'choose', 'result']) {
      const node = ui[k];
      if (!node) continue;
      node.classList.toggle('hidden', k !== which);
    }
  }

  function setTimer(ms, show) {
    if (!ui.timer) return;
    if (!show || ms <= 0) { ui.timer.textContent = '\u2014'; ui.timer.classList.remove('warn'); return; }
    const s = Math.ceil(ms / 1000);
    ui.timer.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    ui.timer.classList.toggle('warn', ms < 11000);
  }

  function veil(big, small) {
    if (!ui.veil) return;
    if (!big) { ui.veil.classList.add('hidden'); ui.veil.replaceChildren(); return; }
    ui.veil.replaceChildren(h('div', {}, [
      h('span', { class: 'dg-big', text: big }),
      small ? h('span', { text: small }) : null,
    ]));
    ui.veil.classList.remove('hidden');
  }

  function chatLine(text, cls) {
    if (!ui.chat) return;
    const line = h('div', { class: 'dg-line' + (cls ? ' ' + cls : ''), text });
    ui.chat.appendChild(line);
    while (ui.chat.children.length > 40) ui.chat.removeChild(ui.chat.firstChild);
    ui.chat.scrollTop = ui.chat.scrollHeight;
  }

  function chatSay(who, text, cls) {
    if (!ui.chat) return;
    const line = h('div', { class: 'dg-line' + (cls ? ' ' + cls : '') });
    if (who) line.appendChild(h('b', { text: who + ': ' }));
    line.appendChild(document.createTextNode(text));
    ui.chat.appendChild(line);
    while (ui.chat.children.length > 40) ui.chat.removeChild(ui.chat.firstChild);
    ui.chat.scrollTop = ui.chat.scrollHeight;
  }

  const AV_COLORS = ['#ffe9a8', '#8ce99a', '#9ad0ff', '#ffb3c7', '#d0b8ff', '#ffd8a8', '#a5e6dd', '#f5b3a8'];
  function avatarFor(name) {
    let n = 0;
    const s = String(name);
    for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 9973;
    return AV_COLORS[n % AV_COLORS.length];
  }

  function renderPlayers() {
    if (!ui.players) return;
    const rows = (S.players && S.players.length) ? S.players : [{ name: T.you, username: 'you', score: 0, mine: true }];
    ui.players.replaceChildren(...rows.map(p => {
      const name = p.name || p.username || '';
      const cls = 'dg-p' + (p.mine ? ' me' : '') + (p.drawer ? ' drawing' : '') + (p.connected === false ? ' off' : '') + (p.done ? ' done' : '');
      return h('div', { class: cls, 'data-player': p.username || name }, [
        h('span', { class: 'dg-av', style: 'background:' + avatarFor(name), text: String(name).slice(0, 1) }),
        h('b', { text: name }),
        h('span', { class: 'dg-sc', text: String(p.score || 0) }),
      ]);
    }));
  }

  function renderRound() {
    if (!ui.round) return;
    ui.round.textContent = S.rounds ? (T.round + ' ' + S.round + ' ' + T.of + ' ' + S.rounds) : '';
  }

  function buildTools() {
    if (!ui.tools) return;
    const kids = [];
    for (const c of COLORS) {
      kids.push(h('button', {
        class: 'dg-sw' + (tool.color === c && !tool.eraser ? ' on' : ''), type: 'button', 'data-color': c,
        style: 'background:' + c, 'aria-label': T.color + ' ' + c,
      }));
    }
    kids.push(h('span', { class: 'dg-sep' }));
    for (const s of SIZES) {
      kids.push(h('button', {
        class: 'dg-tbtn' + (tool.size === s && !tool.eraser ? ' on' : ''), type: 'button', 'data-size': String(s),
        text: '\u2022', style: 'font-size:' + (8 + s) + 'px', 'aria-label': T.size + ' ' + s,
      }));
    }
    kids.push(h('span', { class: 'dg-sep' }));
    kids.push(h('button', { class: 'dg-tbtn' + (tool.eraser ? ' on' : ''), id: 'dgEraser', type: 'button', text: T.eraser }));
    kids.push(h('button', { class: 'dg-tbtn', id: 'dgUndo', type: 'button', text: T.undo }));
    kids.push(h('button', { class: 'dg-tbtn', id: 'dgClear', type: 'button', text: T.clear }));
    ui.tools.replaceChildren(...kids);
    ui.tools.querySelectorAll('[data-color]').forEach(b => {
      b.onclick = () => { tool.color = b.getAttribute('data-color'); tool.eraser = false; buildTools(); };
    });
    ui.tools.querySelectorAll('[data-size]').forEach(b => {
      b.onclick = () => { tool.size = Number(b.getAttribute('data-size')); tool.eraser = false; buildTools(); };
    });
    const er = ui.tools.querySelector('#dgEraser');
    if (er) er.onclick = () => { tool.eraser = !tool.eraser; buildTools(); };
    const un = ui.tools.querySelector('#dgUndo');
    if (un) un.onclick = () => doUndo();
    const cl = ui.tools.querySelector('#dgClear');
    if (cl) cl.onclick = () => doClear();
  }

  function setPhase(phase) {
    S.phase = phase;
    const playing = phase === 'draw';
    if (ui.tools) ui.tools.classList.toggle('hidden', !(playing && S.isDrawer));
    if (ui.guessForm) ui.guessForm.classList.toggle('hidden', !(playing && !S.isDrawer));
    if (phase === 'menu') showModal('menu');
    else if (phase === 'lobby') showModal('lobby');
    else if (phase === 'choose') showModal(S.isDrawer ? 'choose' : null);
    else if (phase === 'over') showModal('result');
    else showModal(null);
    if (phase !== 'draw') setTimer(0, false);
    if (playing && S.isDrawer) buildTools();
    renderRound();
  }

  // ---------- الرسم: ماوس ولمس ----------
  let strokeSeq = 0;
  let lastSend = 0;
  let ro = null;

  function localPoint(ev) {
    const r = cv.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (ev.clientX - r.left) / (r.width || 1))),
      Math.max(0, Math.min(1, (ev.clientY - r.top) / (r.height || 1))),
    ];
  }

  function beginStroke(ev) {
    if (!S.isDrawer || S.phase !== 'draw' || !cv) return;
    ev.preventDefault();
    const p = localPoint(ev);
    const s = { id: ++strokeSeq, w: tool.eraser ? 26 : tool.size, c: tool.eraser ? '#fffdf7' : tool.color, pts: [p] };
    strokes.push(s);
    drawing = s;
    pending = [p];
    lastSend = Date.now();
    dirty = true; kick();
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* مش كل المتصفحات */ }
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:stroke', id: s.id, pts: [p], k: 'new', w: s.w, c: s.c });
  }

  function moveStroke(ev) {
    if (!drawing) return;
    ev.preventDefault();
    const p = localPoint(ev);
    const last = drawing.pts[drawing.pts.length - 1];
    if (last && Math.abs(last[0] - p[0]) < 0.0015 && Math.abs(last[1] - p[1]) < 0.0015) return;
    drawing.pts.push(p);
    pending.push(p);
    dirty = true; kick();
    if (pending.length >= 4 || Date.now() - lastSend > 90) flushStroke();
  }

  function endStroke(ev) {
    if (!drawing) return;
    if (ev && ev.preventDefault) ev.preventDefault();
    flushStroke();
    drawing = null;
    pending = [];
  }

  function flushStroke() {
    if (!pending.length) return;
    const pts = pending;
    pending = [];
    lastSend = Date.now();
    if (S.mode === 'online' && window.WaslaDgNet && drawing) {
      window.WaslaDgNet.send({ type: 'dg:stroke', id: drawing.id, pts, k: 'append', w: drawing.w, c: drawing.c });
    }
  }

  function doUndo() {
    if (!S.isDrawer || S.phase !== 'draw') return;
    strokes.pop();
    dirty = true; kick();
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:undo' });
  }

  function doClear() {
    if (!S.isDrawer || S.phase !== 'draw') return;
    strokes = [];
    dirty = true; kick();
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:clear' });
  }

  function bindCanvas() {
    if (!cv) return;
    cv.addEventListener('pointerdown', beginStroke);
    cv.addEventListener('pointermove', moveStroke);
    cv.addEventListener('pointerup', endStroke);
    cv.addEventListener('pointercancel', endStroke);
    cv.addEventListener('pointerleave', endStroke);
    cv.addEventListener('touchstart', e => { if (S.isDrawer) e.preventDefault(); }, { passive: false });
  }

  // ---------- الساعة على الشاشة ----------
  function onTick() {
    if (!mounted) return;
    if (S.deadline && (S.phase === 'draw' || S.phase === 'choose' || S.phase === 'reveal')) {
      const left = S.deadline - Date.now();
      setTimer(left, true);
      if (left <= 0 && S.mode === 'solo' && window.WaslaDgSolo) window.WaslaDgSolo.expire();
    } else setTimer(0, false);
  }

  // ---------- تحميل ملفات اللعبة ----------
  const LOADED = {};
  function loadScript(src) {
    if (LOADED[src]) return LOADED[src];
    LOADED[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => { delete LOADED[src]; reject(new Error('script failed: ' + src)); };
      document.head.appendChild(s);
    });
    return LOADED[src];
  }
  let loading = null;
  function loadAll() {
    if (loading) return loading;
    loading = loadScript('/games/dg/engine.js')
      .then(() => loadScript('/games/dg/play.js'))
      .then(() => loadScript('/games/dg/net.js'));
    return loading;
  }

  function showBest() {
    if (!ui.best) return;
    let best = 0;
    try { best = Number(localStorage.getItem('wasla.dg.best') || 0) || 0; } catch (e) { /* التخزين مقفول */ }
    ui.best.textContent = best ? (T.best + ': ' + best + ' ' + T.points) : '';
  }
  function saveBest(score) {
    try {
      const cur = Number(localStorage.getItem('wasla.dg.best') || 0) || 0;
      if (score > cur) localStorage.setItem('wasla.dg.best', String(score));
    } catch (e) { /* التخزين مقفول */ }
  }

  function submitGuess() {
    if (!ui.guess) return;
    const text = String(ui.guess.value || '').trim();
    if (!text) return;
    ui.guess.value = '';
    if (S.mode === 'solo') { if (window.WaslaDgSolo) window.WaslaDgSolo.guess(text); }
    else if (window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:guess', text });
  }

  function bindUi() {
    if (ui.back) ui.back.onclick = () => close();
    if (ui.solo) ui.solo.onclick = () => { if (window.WaslaDgSolo) window.WaslaDgSolo.start(S.level); };
    if (ui.level) {
      ui.level.querySelectorAll('[data-level]').forEach(b => {
        b.onclick = () => { S.level = b.getAttribute('data-level'); paintLevel(); };
      });
    }
    if (ui.online) ui.online.onclick = () => {
      if (ui.netBox) ui.netBox.classList.toggle('hidden');
      if (ui.netNote) ui.netNote.textContent = '';
    };
    if (ui.codeIn) ui.codeIn.addEventListener('input', () => {
      ui.codeIn.value = ui.codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });
    if (ui.create) ui.create.onclick = () => {
      if (!window.WaslaDgNet) return;
      if (ui.netNote) ui.netNote.textContent = '';
      window.WaslaDgNet.open().then(() => window.WaslaDgNet.send({ type: 'dg:create' }))
        .catch(() => { if (ui.netNote) ui.netNote.textContent = T.netErr; });
    };
    if (ui.join) ui.join.onclick = () => {
      const code = String((ui.codeIn && ui.codeIn.value) || '').trim().toUpperCase();
      if (code.length !== 4) { if (ui.netNote) ui.netNote.textContent = T.noRoom; return; }
      if (!window.WaslaDgNet) return;
      if (ui.netNote) ui.netNote.textContent = T.joining;
      window.WaslaDgNet.open().then(() => window.WaslaDgNet.send({ type: 'dg:join', code }))
        .catch(() => { if (ui.netNote) ui.netNote.textContent = T.netErr; });
    };
    if (ui.ready) ui.ready.onclick = () => { if (window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:ready' }); };
    if (ui.start) ui.start.onclick = () => { if (window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:start' }); };
    if (ui.leave) ui.leave.onclick = () => {
      if (window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:leave' });
      goMenu();
    };
    if (ui.again) ui.again.onclick = () => {
      if (S.mode === 'solo') { if (window.WaslaDgSolo) window.WaslaDgSolo.start(S.level); }
      else if (window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:again' });
    };
    if (ui.toMenu) ui.toMenu.onclick = () => {
      if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:leave' });
      goMenu();
    };
    if (ui.guessForm) ui.guessForm.onsubmit = e => { e.preventDefault(); submitGuess(); };
    paintLevel();
  }

  function paintLevel() {
    if (!ui.level) return;
    ui.level.querySelectorAll('[data-level]').forEach(b => {
      b.classList.toggle('on', b.getAttribute('data-level') === S.level);
    });
  }

  function goMenu() {
    if (window.WaslaDgSolo) window.WaslaDgSolo.stop();
    strokes = []; drawing = null; pending = []; aiQueue = [];
    S.mode = 'solo'; S.round = 0; S.rounds = 0; S.drawer = ''; S.word = ''; S.mask = '';
    S.isDrawer = false; S.deadline = 0; S.scores = {};
    S.players = [{ name: T.you, username: 'you', score: 0, mine: true }];
    if (ui.chat) ui.chat.replaceChildren();
    if (ui.mask) ui.mask.textContent = '';
    if (ui.cat) ui.cat.textContent = '';
    veil(null);
    renderPlayers(); renderRound(); setPhase('menu'); showBest();
    dirty = true; kick();
  }

  // ---------- الفتح والقفل ----------
  function open() {
    if (mounted) return;
    mounted = true;
    syncLang(); inject();
    loadAll().then(() => {
      if (!mounted) return;
      el = markup();
      document.body.appendChild(el);
      cache();
      bindUi(); bindCanvas();
      if (window.ResizeObserver && ui.wrap) { ro = new ResizeObserver(() => resize()); ro.observe(ui.wrap); }
      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', resize);
      goMenu();
      resize();
      loop();
      tickTimer = setInterval(onTick, 200);
    }).catch(() => {
      mounted = false;
      try { alert(T.netErr); } catch (e) { /* ignore */ }
    });
  }

  function close() {
    if (window.WaslaDgSolo) window.WaslaDgSolo.stop();
    if (window.WaslaDgNet) window.WaslaDgNet.close();
    if (tickTimer) { clearInterval(tickTimer); tickTimer = 0; }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (ro) { try { ro.disconnect(); } catch (e) { /* ignore */ } ro = null; }
    window.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', resize);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    el = null; cv = null; ctx = null; ui = {}; mounted = false;
    strokes = []; drawing = null; pending = []; aiQueue = [];
  }

  function state() {
    return {
      mode: S.mode, phase: S.phase, round: S.round, rounds: S.rounds, drawer: S.drawer,
      isDrawer: S.isDrawer, word: S.mode === 'solo' ? S.word : '', mask: S.mask, category: S.category,
      scores: Object.assign({}, S.scores), players: S.players.map(p => ({ username: p.username, name: p.name, score: p.score })),
      left: S.deadline ? Math.max(0, S.deadline - Date.now()) : 0,
      strokes: strokes.length, level: S.level, code: S.code || '',
      net: window.WaslaDgNet ? window.WaslaDgNet.state() : null,
      chat: ui.chat ? Array.from(ui.chat.children).map(n => n.textContent) : [],
    };
  }

  window.WaslaDrawCore = {
    S, h, engine: () => window.WaslaDgEngine,
    ui: () => ui, T: () => T,
    setPhase, setTimer, veil, chatLine, chatSay, renderPlayers, renderRound, showModal, buildTools,
    kick: () => { dirty = true; kick(); },
    strokes: () => strokes, setStrokes: v => { strokes = v; },
    get aiQueue() { return aiQueue; }, setAiQueue: v => { aiQueue = v; },
    avatarFor, showBest, saveBest, goMenu, paintLevel,
    tool: () => tool,
    redraw: () => { dirty = true; kick(); },
  };

  window.WaslaDraw = {
    open, close, state,
    startSolo: level => { if (window.WaslaDgSolo) window.WaslaDgSolo.start(level); },
    guess: text => submitGuess(),
    mode: m => { S.mode = m; },
  };
})();
