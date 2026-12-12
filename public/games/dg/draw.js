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
      best: 'أحسن نتيجة', firstYou: 'أنت أول واحد عرفها!', firstAi: 'الخصم عرفها الأول', create: 'اعمل غرفة', join: 'انضم لغرفة', codePh: 'كود الغرفة',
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
      chatPh: 'اتكلم مع اللاعبين — الكلمة ممنوعة عليك', noWord: 'مش هينفع تكتب الكلمة نفسها',
      alreadyStarted: 'الماتش بدأ خلاص', notDrawer: 'الدور مش دورك', badWord: 'الكلمة دي مش من الاختيارات',
      notNow: 'استنى الدور', alreadyRight: 'انت عرفتها خلاص', drawerCantGuess: 'الراسم مايخمّنش',
      slowDown: 'على مهلك شوية',
      close: 'قربت!', closeHot: 'قربت خالص!', history: 'الجولات', drewIt: 'رسمها', knewIt: 'عرفها', nobody: 'محدش عرفها', tryAgain: 'جرّب تاني',
      fill: 'دهان', redo: 'إعادة', confirm: 'متأكد؟',
      chooseCat: 'الفئة', youDraw: 'دورك ترسم', guessNow: 'خمّن الرسمة', drawerLeft: 'الراسم خرج',
      scores: 'النقط', waitingStart: 'مستنيين صاحب الغرفة يبدأ', copied: 'الكود اتنسخ',
      shareInvite: 'شارك لينك الدعوة', inviteText: 'يلا نلعب ارسم وخمّن! كود الغرفة:', inviteDone: 'لينك الدعوة اتبعت أو اتنسخ', inviteFail: 'مش قادر أشارك اللينك من هنا',
      offlineSolo: 'الخصم بيرسم وبيخمّن لوحده، ومش بيشوف الكلمة',
    },
    en: {
      title: 'Draw & Guess', sub: 'Draw a word, let the others guess it',
      solo: 'Play solo', online: 'Play with friends', howto: 'How to play',
      rules: 'One player draws a secret word and the rest guess in chat. The faster you guess, the more points. The drawer scores for every correct guess.',
      level: 'Difficulty', easy: 'Easy', normal: 'Normal', hard: 'Hard',
      best: 'Best score', firstYou: 'You guessed it first!', firstAi: 'The opponent got it first', create: 'Create a room', join: 'Join a room', codePh: 'Room code',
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
      chatPh: 'Talk to the players — the word itself is off limits', noWord: 'You cannot type the word itself',
      alreadyStarted: 'The match already started', notDrawer: 'It is not your turn', badWord: 'That word is not one of the choices',
      notNow: 'Wait for your turn', alreadyRight: 'You already got it', drawerCantGuess: 'The drawer cannot guess',
      slowDown: 'Easy there',
      close: 'Close!', closeHot: 'So close!', history: 'Rounds', drewIt: 'drew', knewIt: 'got it', nobody: 'nobody got it', tryAgain: 'try again',
      fill: 'Fill', redo: 'Redo', confirm: 'Sure?',
      chooseCat: 'Category', youDraw: 'Your turn to draw', guessNow: 'Guess the drawing', drawerLeft: 'The drawer left',
      scores: 'Scores', waitingStart: 'Waiting for the host to start', copied: 'Code copied',
      shareInvite: 'Share invite link', inviteText: "Let's play Draw & Guess! Room code:", inviteDone: 'Invite link shared or copied', inviteFail: 'Could not share the invite link here',
      offlineSolo: 'The opponent draws and guesses on its own, and never sees the word',
    },
  };
  let T = TXT.ar;
  function syncLang() {
    const code = (window.WaslaLang && window.WaslaLang.current && window.WaslaLang.current()) || 'ar';
    T = TXT[code] || TXT.ar;
  }

  // لوحة ألوان حقيقية (١٤ لون + أي لون من اختياره) وأربع سُمكات، بمقاس البافر (٧٢٠).
  const COLORS = ['#1b1b1f', '#5c5f66', '#a6a9ad', '#ffffff', '#e03131', '#f76707', '#f2c20c', '#2f9e44',
    '#0ca678', '#1c7ed6', '#4dabf7', '#7048e8', '#d6336c', '#8a5a2b'];
  const SIZES = [4, 10, 22, 40];

  const CSS = ''
    + '#dgOverlay{position:fixed;inset:0;z-index:120;display:flex;flex-direction:column;direction:rtl;'
    + 'background:radial-gradient(120% 80% at 50% 0%,#2a2340,#171327 60%,#100d1c);color:#f6f1e7;'
    + 'font-family:inherit;overscroll-behavior:contain}'
    + '.dg-mutebar{display:flex;justify-content:flex-end;margin:0 0 6px}'
    + '.dg-mutebar .dg-snd{width:40px;height:40px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f6f1e7;display:grid;place-items:center}'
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
    + '.dg-wordbar.hidden{opacity:0;pointer-events:none}'
    + '.dg-line.near{color:#2f9e44;font-weight:900}'
    + '.dg-hist{margin-top:10px;border-top:1px dashed rgba(255,255,255,.18);padding-top:8px;display:flex;flex-direction:column;gap:5px}'
    + '.dg-hist h4{margin:0 0 2px;font-size:12px;color:#c9bfe6;font-weight:900}'
    + '.dg-hist .dg-hrow{font-size:12px;color:#e9e3ff;display:flex;gap:6px;align-items:baseline;flex-wrap:wrap}'
    + '.dg-hist .dg-hrow b{color:#ffe9a8}'
    + '.dg-hist .dg-hrow i{font-style:normal;color:#a99fd0}'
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
    + '.dg-card{width:min(430px,100%);max-height:92vh;overflow-y:auto;border-radius:22px;padding:18px;'
    + 'background:linear-gradient(180deg,#241d3a,#191428);border:1px solid rgba(255,233,168,.24);color:#f6f1e7;'
    + 'box-shadow:0 30px 70px -30px #000}'
    + '.dg-card h3{margin:0;font-size:25px;letter-spacing:.01em}'
    + '.dg-card p{margin:6px 0 14px;color:#b7adcf;font-size:13.5px;line-height:1.65}'
    + '.dg-card .dg-big-btn{width:100%;padding:15px;border-radius:18px;border:0;font:inherit;font-weight:900;font-size:16px;'
    + 'background:linear-gradient(180deg,#ffe9a8,#e0b83f);color:#241d3a;margin-top:9px}'
    + '.dg-card .dg-big-btn.ghost{background:rgba(255,255,255,.08);color:#f6f1e7;border:1px solid rgba(255,255,255,.18)}'
    + '.dg-card .dg-big-btn:disabled{opacity:.45}'
    + '.dg-seg{display:flex;gap:6px;margin-top:6px}'
    + '.dg-seg button{flex:1;padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,.16);'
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

  // شريط الأدوات: صف ألوان وصف أدوات، الاتنين بيتحركوا بالعرض، ومش بيغطّوا الكانفس
  const CSS2 = ''
    + '.dg-tools{flex-direction:column;align-items:stretch;gap:6px;padding:6px 10px calc(14px + env(safe-area-inset-bottom,0px))}'
    + '.dg-row{display:flex;align-items:center;gap:7px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;-webkit-overflow-scrolling:touch}'
    + '.dg-row::-webkit-scrollbar{display:none}'
    + '.dg-row2{gap:6px}'
    + '.dg-sw{width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.3);flex:none;padding:0;position:relative;overflow:hidden}'
    + '.dg-sw.on{box-shadow:0 0 0 3px #ffe9a8;border-color:#fff}'
    + '.dg-custom{background:conic-gradient(#e03131,#f2c20c,#2f9e44,#1c7ed6,#7048e8,#e03131);display:grid;place-items:center}'
    + '.dg-custom input{position:absolute;inset:0;opacity:0;width:100%;height:100%;border:0;padding:0}'
    + '.dg-size{width:34px;height:34px;flex:none;border-radius:11px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);display:grid;place-items:center;padding:0}'
    + '.dg-size.on{background:#ffe9a8;border-color:#ffe9a8}'
    + '.dg-size .dg-dot{display:block;border-radius:50%;background:#f6f1e7}'
    + '.dg-size.on .dg-dot{background:#241d3a}'
    + '.dg-tbtn.warn{background:#e03131;border-color:#e03131;color:#fff}'
    + '.dg-ico{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:11px;'
    + 'border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#f6f1e7;padding:0;'
    + 'font:inherit;font-size:12px;font-weight:800}'
    + '.dg-ico .dg-ic{display:grid;place-items:center}'
    + '.dg-ico svg{width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}'
    + '.dg-ico.on{background:#ffe9a8;border-color:#ffe9a8;color:#241d3a}'
    + '.dg-ico.warn{background:#e03131;border-color:#e03131;color:#fff;width:auto;padding:0 10px}'
    + '.dg-ico.on.dg-red{background:#e03131;border-color:#e03131;color:#fff}'
    + '.dg-ico.on.dg-blue{background:#1c7ed6;border-color:#1c7ed6;color:#fff}'
    + '.dg-ico.dg-blue{color:#9ad0ff}'
    + '.dg-ico.dg-red{color:#ffb3a8}'
    + '@media (max-width:360px){.dg-ico,.dg-size{width:28px;height:28px;border-radius:9px}'
    + '.dg-ico svg{width:16px;height:16px}.dg-row2{gap:4px}.dg-tools{padding-inline:8px}}';
  function inject() {
    if (document.getElementById('dgCss')) return;
    const s = document.createElement('style'); s.id = 'dgCss'; s.textContent = CSS;
    const s2 = document.createElement('style'); s2.id = 'dgCss2'; s2.textContent = CSS2;
    document.head.appendChild(s);
    document.head.appendChild(s2);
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
  let fullRedraws = 0, appends = 0;   // عدّادات للاختبار: إعادة رسم كاملة مقابل زيادة على الخط
  const S = {
    mode: 'solo', phase: 'menu', level: 'normal',
    round: 0, rounds: 4, drawer: '', word: '', mask: '', category: '',
    deadline: 0, duration: 60000, scores: {}, players: [],
    isDrawer: false, myName: '', host: '', code: '',
  };
  let strokes = [];      // عمليات الرسم بالترتيب: {t:'s', w, c, e, pts:[[x,y],...]} أو {t:'f', x, y, c}
  let redoOps = [];      // اللي اتشال بالتراجع، للتراجع العكسي
  let tool = { color: COLORS[0], size: SIZES[1], eraser: false, fill: false };
  let drawing = null;    // الخط اللي بيتعمل دلوقتي (راسم بس)
  let pending = [];      // نقاط لسه ما اتبعتتش للسيرفر
  let aiQueue = [];      // خطوط الخصم اللي بتترسم بالتدريج
  let tickTimer = 0, soloTimers = [];

  // ---------- الكانفس ----------
  // الرسم بيتم على بافر ثابت المقاس (٧٢٠×٧٢٠) وبعدين بيتكبّر على الشاشة:
  // الممحاة بتمسح فعلًا (destination-out) مش بترسم أبيض فوق الخطوط، والدهان بيطلع نفس النتيجة
  // على كل الأجهزة، ومقاس شاشة حد مبيغيّرش شكل الرسمة اللي بيشوفها التاني.
  const LOG = 720;
  let buf = null, bctx = null;

  function ensureBuf() {
    if (buf) return;
    buf = document.createElement('canvas');
    buf.width = LOG; buf.height = LOG;
    bctx = buf.getContext('2d', { willReadFrequently: true });
  }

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

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // خط واحد على البافر. e=1 معناها ممحاة (بتشيل البكسل مش بترسم فوقه).
  // الخط بيمشي بأنصاف النقط (منحنى تربيعي) بدل وصلات مستقيمة، فالحرف بيبان ناعم زي اليد.
  function opPath(g, op) {
    const S = LOG;
    g.globalCompositeOperation = op.e ? 'destination-out' : 'source-over';
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = op.c; g.fillStyle = op.c;
    g.lineWidth = Math.max(1, Number(op.w) || 6);
    const pts = op.pts || [];
    if (!pts.length) return;
    if (pts.length === 1) {
      g.beginPath();
      g.arc(pts[0][0] * S, pts[0][1] * S, g.lineWidth / 2, 0, Math.PI * 2);
      g.fill();
      return;
    }
    g.beginPath();
    g.moveTo(pts[0][0] * S, pts[0][1] * S);
    if (pts.length === 2) {
      g.lineTo(pts[1][0] * S, pts[1][1] * S);
      g.stroke();
      return;
    }
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = ((pts[i][0] + pts[i + 1][0]) / 2) * S;
      const my = ((pts[i][1] + pts[i + 1][1]) / 2) * S;
      g.quadraticCurveTo(pts[i][0] * S, pts[i][1] * S, mx, my);
    }
    const last = pts[pts.length - 1];
    g.lineTo(last[0] * S, last[1] * S);
    g.stroke();
  }

  // الزيادة بس: بنعيد رسم آخر كام نقطة من نفس الخط على البافر بدل ما نمسح الشاشة كلها.
  function appendStroke(op, from) {
    if (!op || !op.pts || !op.pts.length) return;
    ensureBuf();
    appends++;
    const tail = op.pts.slice(Math.max(0, (from || 0) - 3));
    opPath(bctx, { w: op.w, c: op.c, e: op.e, pts: tail });
    dirty = true; kick();
  }

  // دهان: بيملا المنطقة المتصلة بلون. بيشتغل على بكسل البافر، فالنتيجة واحدة على كل جهاز.
  function floodFill(nx, ny, color) {
    ensureBuf();
    const W = LOG, H = LOG;
    const x0 = Math.max(0, Math.min(W - 1, Math.round(nx * W)));
    const y0 = Math.max(0, Math.min(H - 1, Math.round(ny * H)));
    const img = bctx.getImageData(0, 0, W, H);
    const d = img.data;
    const at = (x, y) => (y * W + x) * 4;
    const i0 = at(x0, y0);
    const t = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
    const rgb = hexToRgb(color);
    if (Math.abs(t[0] - rgb[0]) < 6 && Math.abs(t[1] - rgb[1]) < 6 && Math.abs(t[2] - rgb[2]) < 6 && t[3] > 250) return;
    const near = i => Math.abs(d[i] - t[0]) < 30 && Math.abs(d[i + 1] - t[1]) < 30 && Math.abs(d[i + 2] - t[2]) < 30 && Math.abs(d[i + 3] - t[3]) < 30;
    const stack = [x0, y0];
    let guard = 0;
    while (stack.length && guard++ < 4 * W * H) {
      const y = stack.pop(), x = stack.pop();
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = at(x, y);
      if (!near(i)) continue;
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = 255;
      stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
    }
    bctx.putImageData(img, 0, 0);
  }

  function redrawBuf() {
    fullRedraws++;
    ensureBuf();
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, LOG, LOG);
    for (const op of strokes) {
      if (op.t === 'f') floodFill(op.x, op.y, op.c);
      else opPath(bctx, op);
    }
  }

  function draw() {
    if (!ctx || !cv) return;
    dirty = false;
    ensureBuf();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(buf, 0, 0, cv.width, cv.height);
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

  function dgSndHtml() {
    const on = !(window.WaslaDgSound && window.WaslaDgSound.isMuted && window.WaslaDgSound.isMuted());
    return on
      ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';
  }
  function toggleDgSound() {
    if (window.WaslaDgSound && window.WaslaDgSound.toggle) window.WaslaDgSound.toggle();
    const b = document.getElementById('dgSnd');
    if (b) b.innerHTML = dgSndHtml();
  }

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
    const board = h('div', { class: 'dg-modal hidden', id: 'dgBoard' }, [
      h('div', { class: 'dg-card' }, [
        h('h3', { text: 'أحسن اللاعبين' }),
        h('div', { id: 'dgBoardList' }),
        h('p', { class: 'dg-note', id: 'dgBoardMe' }),
        h('button', { class: 'dg-big-btn ghost', id: 'dgBoardBack', type: 'button', text: 'رجوع' }),
      ]),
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
        h('div', { class: 'dg-mutebar' }, [
          h('button', { class: 'dg-snd', id: 'dgSnd', type: 'button', 'aria-label': 'الصوت', html: dgSndHtml(), onclick: toggleDgSound }),
        ]),
        h('h3', { text: T.title }),
        h('p', { text: T.sub }),
        h('button', { class: 'dg-big-btn', id: 'dgSolo', type: 'button', text: T.solo }),
        h('div', { class: 'dg-seg', id: 'dgLevel' }, ['easy', 'normal', 'hard'].map(k =>
          h('button', { type: 'button', 'data-level': k, text: T[k] }))),
        h('button', { class: 'dg-big-btn ghost', id: 'dgOnline', type: 'button', text: T.online }),
        h('button', { class: 'dg-big-btn ghost', id: 'dgBoardBtn', type: 'button', text: 'أحسن اللاعبين' }),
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
        h('button', { class: 'dg-big-btn ghost', id: 'dgShare', type: 'button', text: T.shareInvite }),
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

    root.appendChild(menu); root.appendChild(lobby); root.appendChild(choose); root.appendChild(result); root.appendChild(board);
    return root;
  }

  async function openBoard() {
    showModal('board');
    const list = $('dgBoardList'), meLine = $('dgBoardMe');
    if (list) list.textContent = '…';
    try {
      const r = await fetch('/api/games/draw/leaderboard', { headers: { Accept: 'application/json' } });
      const j = await r.json();
      if (!list) return;
      list.replaceChildren();
      if (!j || !j.ok || !j.top.length) { list.textContent = 'مفيش حد لعب لسه — كن الأول'; return; }
      j.top.forEach((row) => {
        const line = document.createElement('div');
        line.className = 'dg-result-row' + (j.me && row.username === j.me.username ? ' win' : '');
        const place = document.createElement('span'); place.className = 'dg-place'; place.textContent = String(row.rank);
        const name = document.createElement('span'); name.textContent = row.name || row.username;
        const pts = document.createElement('span'); pts.className = 'dg-pts'; pts.textContent = row.gameCoins + ' عملة';
        line.appendChild(place); line.appendChild(name); line.appendChild(pts);
        list.appendChild(line);
      });
      if (meLine && j.me) meLine.textContent = 'رصيدك: ' + j.me.coins + ' عملة · ' + j.me.xp + ' نقطة';
    } catch (e) { if (list) list.textContent = 'مش قادر أجيب الترتيب دلوقتي'; }
  }

  function bindBoard() {
    const open = $('dgBoardBtn'), back = $('dgBoardBack');
    if (open) open.addEventListener('click', openBoard);
    if (back) back.addEventListener('click', () => showModal('menu'));
  }

  function cache() {
    ui = {
      overlay: $('dgOverlay'), back: $('dgBack'), round: $('dgRound'), timer: $('dgTimer'),
      players: $('dgPlayers'), wrap: $('dgWrap'), veil: $('dgVeil'), mask: $('dgMask'), cat: $('dgCat'),
      tools: $('dgTools'), chat: $('dgChat'), guess: $('dgGuess'), guessForm: $('dgGuessForm'),
      menu: $('dgMenu'), lobby: $('dgLobby'), choose: $('dgChoose'), result: $('dgResult'), board: $('dgBoard'),
      lobbyList: $('dgLobbyList'), code: $('dgCode'), share: $('dgShare'), ready: $('dgReady'), start: $('dgStart'), leave: $('dgLeave'),
      words: $('dgWords'), resRows: $('dgResRows'), resTitle: $('dgResTitle'), again: $('dgAgain'),
      level: $('dgLevel'), best: $('dgBest'), netBox: $('dgNetBox'), netNote: $('dgNetNote'),
      lobbyNote: $('dgLobbyNote'), resNote: $('dgResNote'), toMenu: $('dgToMenu'), create: $('dgCreate'),
      join: $('dgJoin'), codeIn: $('dgCodeIn'), solo: $('dgSolo'), online: $('dgOnline'),
    };
    cv = $('dgCanvas');
    ctx = cv ? cv.getContext('2d') : null;
  }

  function showModal(which) {
    for (const k of ['menu', 'lobby', 'choose', 'result', 'board']) {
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
    // شريط الكلمة بيتشال وقت الرسالة (نهاية الجولة/الانتظار) عشان الكلمة ما تبانش مرتين على نفس الشاشة
    const bar = ui.mask && ui.mask.parentElement;
    if (bar) bar.classList.toggle('hidden', !!big);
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
    const armed = Date.now() - clearArmAt < 3500;
    const swatches = COLORS.map(c => h('button', {
      class: 'dg-sw' + (tool.color === c && !tool.eraser && !tool.fill ? ' on' : ''), type: 'button', 'data-color': c,
      style: 'background:' + c, 'aria-label': T.color + ' ' + c,
    }));
    const custom = h('label', { class: 'dg-sw dg-custom' + (COLORS.indexOf(tool.color) < 0 ? ' on' : '') });
    const cinp = h('input', { type: 'color', value: tool.color, 'aria-label': T.color });
    cinp.oninput = () => { tool.color = cinp.value; tool.eraser = false; tool.fill = false; buildTools(); };
    custom.appendChild(cinp);
    const sizes = SIZES.map(sz => {
      const px = Math.min(20, Math.round(3 + sz * 0.42));
      return h('button', {
        class: 'dg-size' + (tool.size === sz && !tool.eraser ? ' on' : ''), type: 'button', 'data-size': String(sz),
        'aria-label': T.size + ' ' + sz,
      }, [h('span', { class: 'dg-dot', style: 'width:' + px + 'px;height:' + px + 'px' })]);
    });
    const row1 = h('div', { class: 'dg-row' }, swatches.concat([custom]));
    // أيقونات مش كلام: تسع أدوات بتوصل كلها بالإبهام على شاشة ٣٢٠ من غير سحب
    const icon = svg => h('span', { class: 'dg-ic', html: svg });
    const ico = (id, label, svg, on, tone) => h('button', {
      class: 'dg-ico' + (on ? ' on' : '') + (tone ? ' dg-' + tone : ''), id, type: 'button', 'aria-label': label, title: label,
    }, [icon(svg)]);
    const row2 = h('div', { class: 'dg-row dg-row2' }, sizes.concat([
      ico('dgEraser', T.eraser, '<svg viewBox="0 0 24 24"><path d="M4.5 16.2 13 7.7a2 2 0 0 1 2.8 0l3.5 3.5a2 2 0 0 1 0 2.8l-4.4 4.4H7.5z" fill="currentColor" stroke="none"/><path d="M4.5 16.2h14.8" stroke="#241d3a" stroke-width="1.7" fill="none"/></svg>', tool.eraser, 'red'),
      ico('dgFill', T.fill, '<svg viewBox="0 0 24 24"><path d="M12 3.5c3.6 4.3 6 7.4 6 10a6 6 0 0 1-12 0c0-2.6 2.4-5.7 6-10z" fill="currentColor" stroke="none"/><path d="M9.2 14.2a2.9 2.9 0 0 0 2.9 2.9" stroke="#241d3a" stroke-width="1.6" fill="none"/></svg>', tool.fill, 'blue'),
      ico('dgUndo', T.undo, '<svg viewBox="0 0 24 24"><path d="M9 8H5V4"/><path d="M5 8a8 8 0 1 1 3 9"/></svg>', false),
      ico('dgRedo', T.redo, '<svg viewBox="0 0 24 24"><path d="M15 8h4V4"/><path d="M19 8a8 8 0 1 0-3 9"/></svg>', false),
      armed
        ? h('button', { class: 'dg-ico warn', id: 'dgClear', type: 'button', 'aria-label': T.clear, title: T.clear, text: T.confirm })
        : ico('dgClear', T.clear, '<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v6M14 11v6"/></svg>', false),
    ]));
    ui.tools.replaceChildren(row1, row2);
    ui.tools.querySelectorAll('[data-color]').forEach(b => {
      b.onclick = () => { tool.color = b.getAttribute('data-color'); tool.eraser = false; tool.fill = false; buildTools(); };
    });
    ui.tools.querySelectorAll('[data-size]').forEach(b => {
      b.onclick = () => { tool.size = Number(b.getAttribute('data-size')); tool.eraser = false; buildTools(); };
    });
    const er = ui.tools.querySelector('#dgEraser');
    if (er) er.onclick = () => { tool.eraser = !tool.eraser; if (tool.eraser) tool.fill = false; buildTools(); };
    const fi = ui.tools.querySelector('#dgFill');
    if (fi) fi.onclick = () => { tool.fill = !tool.fill; if (tool.fill) tool.eraser = false; buildTools(); };
    const un = ui.tools.querySelector('#dgUndo');
    if (un) un.onclick = () => doUndo();
    const re = ui.tools.querySelector('#dgRedo');
    if (re) re.onclick = () => doRedo();
    const cl = ui.tools.querySelector('#dgClear');
    if (cl) cl.onclick = () => doClear();
    // لو المسح متسلّح، بيرجع لشكله العادي بعد ٣.٥ ثانية
    if (armed && !ui.tools.dgArmTimer) {
      ui.tools.dgArmTimer = setTimeout(() => { ui.tools.dgArmTimer = null; clearArmAt = 0; buildTools(); }, 3600);
    }
  }

  function setPhase(phase) {
    S.phase = phase;
    const playing = phase === 'draw';
    if (ui.tools) ui.tools.classList.toggle('hidden', !(playing && S.isDrawer));
    // الكومبوزر شغال للاتنين: الراسم بيكتب كلام عادي في نفس الشات
    if (ui.guessForm) ui.guessForm.classList.toggle('hidden', !playing);
    if (ui.guess) ui.guess.placeholder = S.isDrawer ? T.chatPh : T.guessPh;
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
  let opSeq = 0;
  let lastSend = 0;
  let ro = null;
  let activePointer = null;
  let activeOp = null;
  let pendingPts = [];
  let strokeTimer = 0;
  let clearArmAt = 0;

  function localPoint(ev) {
    const r = cv.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (ev.clientX - r.left) / (r.width || 1))),
      Math.max(0, Math.min(1, (ev.clientY - r.top) / (r.height || 1))),
    ];
  }

  function canDraw() { return !!(S.isDrawer && S.phase === 'draw' && cv); }

  // السُمك بيتبع القلم: القلم بيرسم أرفع/أتخن حسب الضغط، والإصبع بيمشي على السُمك المختار.
  function widthFor(ev) {
    if (tool.eraser) return Math.max(18, tool.size * 1.6);
    const base = tool.size;
    if (ev && ev.pointerType === 'pen' && ev.pressure > 0) return Math.max(2, base * (0.55 + ev.pressure * 0.9));
    return base;
  }

  function beginStroke(ev) {
    if (!canDraw()) return;
    if (activePointer !== null && ev.pointerId !== activePointer) return;
    ev.preventDefault();
    activePointer = ev.pointerId;
    try { cv.setPointerCapture(ev.pointerId); } catch (e) { /* مش كل المتصفحات */ }
    if (tool.fill) { doFill(localPoint(ev)); return; }
    const p = localPoint(ev);
    const op = { id: ++opSeq, t: 's', w: widthFor(ev), c: tool.eraser ? '#000000' : tool.color, e: tool.eraser ? 1 : 0, pts: [p] };
    strokes.push(op);
    activeOp = op;
    pendingPts = [p];
    lastSend = Date.now();
    opPath(bctx, op);
    dirty = true; kick();
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:stroke', id: op.id, pts: [p], k: 'new', w: op.w, c: op.c, e: op.e });
    if (strokeTimer) clearInterval(strokeTimer);
    strokeTimer = setInterval(flushStroke, 45);   // دفعة كل ~٤٥ مللي: نفس إيقاع اليد
  }

  function moveStroke(ev) {
    if (!activeOp || ev.pointerId !== activePointer) return;
    ev.preventDefault();
    const p = localPoint(ev);
    const last = activeOp.pts[activeOp.pts.length - 1];
    // النقط الأقرب من بكسل بتتلغي، فمفيش نقاط مكررة بتتبعت على الشبكة
    if (last && Math.abs(last[0] - p[0]) < 0.0012 && Math.abs(last[1] - p[1]) < 0.0012) return;
    activeOp.pts.push(p);
    appendStroke(activeOp, activeOp.pts.length - 1);
    pendingPts.push(p);
    if (pendingPts.length >= 24) flushStroke();
  }

  function endStroke(ev) {
    if (!activeOp && activePointer === null) return;
    if (ev && ev.pointerId !== undefined && activePointer !== null && ev.pointerId !== activePointer) return;
    if (ev && ev.preventDefault) ev.preventDefault();
    flushStroke();
    if (strokeTimer) { clearInterval(strokeTimer); strokeTimer = 0; }
    const id = activePointer;
    activeOp = null;
    activePointer = null;
    pendingPts = [];
    try { if (id !== null) cv.releasePointerCapture(id); } catch (e) { /* راح لوحده */ }
  }

  function flushStroke() {
    if (!pendingPts.length) return;
    const pts = pendingPts;
    pendingPts = [];
    lastSend = Date.now();
    if (S.mode === 'online' && window.WaslaDgNet && activeOp) {
      window.WaslaDgNet.send({ type: 'dg:stroke', id: activeOp.id, pts, k: 'append', w: activeOp.w, c: activeOp.c, e: activeOp.e });
    }
  }

  function doFill(p) {
    if (!canDraw()) return;
    const op = { id: ++opSeq, t: 'f', x: p[0], y: p[1], c: tool.color };
    strokes.push(op);
    floodFill(op.x, op.y, op.c);
    dirty = true; kick();
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:fill', x: op.x, y: op.y, c: op.c });
  }

  function doUndo() {
    if (!canDraw() || !strokes.length) return;
    redoOps.push(strokes.pop());
    redrawBuf(); dirty = true; kick();
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:undo' });
  }

  function doRedo() {
    if (!canDraw() || !redoOps.length) return;
    strokes.push(redoOps.pop());
    redrawBuf(); dirty = true; kick();
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:redo' });
  }

  // المسح دوسة أولى بتسلّح، والدوسة التانية في خلال ٣.٥ ثانية بتمسح فعلًا
  function doClear() {
    if (!canDraw()) return;
    if (Date.now() - clearArmAt > 3500) { clearArmAt = Date.now(); buildTools(); return; }
    clearArmAt = 0;
    strokes.length = 0;
    redoOps.length = 0;
    redrawBuf(); dirty = true; kick(); buildTools();
    if (S.mode === 'online' && window.WaslaDgNet) window.WaslaDgNet.send({ type: 'dg:clear' });
  }

  function bindCanvas() {
    if (!cv) return;
    cv.style.touchAction = 'none';
    cv.addEventListener('pointerdown', beginStroke);
    cv.addEventListener('pointermove', moveStroke);
    cv.addEventListener('pointerup', endStroke);
    cv.addEventListener('pointercancel', endStroke);
    cv.addEventListener('pointerleave', endStroke);
    cv.addEventListener('contextmenu', e => e.preventDefault());
  }

  // ---------- الساعة على الشاشة ----------
  function onTick() {
    if (!mounted) return;
    if (S.deadline && (S.phase === 'draw' || S.phase === 'choose' || S.phase === 'reveal')) {
      const left = S.deadline - Date.now();
      setTimer(left, true);
      if (S.phase === 'draw' && left > 0 && left <= 5000 && Math.ceil(left / 1000) !== S.lastTickAt) {
        S.lastTickAt = Math.ceil(left / 1000);
        if (window.WaslaDgSound) window.WaslaDgSound.tick();
      }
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

  // أحسن نتيجة بقت من السيرفر كمان: الجهاز ممكن يتغير، التقدّم لأ
  function showBest() {
    if (!ui.best) return;
    let local = 0;
    try { local = Number(localStorage.getItem('wasla.dg.best') || 0) || 0; } catch (e) { /* التخزين مقفول */ }
    const paint = (best, rounds) => {
      ui.best.textContent = best ? (T.best + ': ' + best + ' ' + T.points + (rounds ? ' · ' + rounds + ' جولة' : '')) : '';
    };
    paint(local, 0);
    fetch('/api/games/draw/profile', { headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .then((r) => r.json())
      .then((j) => { if (j && j.ok) paint(Math.max(local, Number(j.best) || 0), Number(j.rounds) || 0); })
      .catch(() => {});
  }

  function dismissTut() {
    const box = document.getElementById('dgTut');
    if (box && box.parentNode) box.parentNode.removeChild(box);
    try { localStorage.setItem('wasla.dg.tut', '1'); } catch (e) { /* ignore */ }
  }

  // تعليم أول مرة على شكل كارت مصوّر، مرة واحدة بس
  function maybeTut() {
    let seen = false;
    try { seen = localStorage.getItem('wasla.dg.tut') === '1'; } catch (e) { /* التخزين مقفول */ }
    if (seen) return;
    const svg = {
      draw: '<svg viewBox="0 0 48 40" aria-hidden="true" style="width:52px;height:42px;flex:none"><rect x="3" y="5" width="30" height="26" rx="4" fill="#fff" stroke="#8be08b" stroke-width="2"/><path d="M10 24l6-8 5 6 4-4 5 6" stroke="#4fb96a" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M34 22l9-9 3 3-9 9-4 1z" fill="#ffd97a" stroke="#c9a13b" stroke-width="1.5"/></svg>',
      chat: '<svg viewBox="0 0 48 40" aria-hidden="true" style="width:52px;height:42px;flex:none"><rect x="4" y="5" width="30" height="18" rx="6" fill="#8be08b"/><path d="M12 23l-2 7 8-7z" fill="#8be08b"/><rect x="16" y="18" width="26" height="16" rx="6" fill="rgba(255,255,255,.16)" stroke="rgba(255,255,255,.4)" stroke-width="1.5"/><path d="M31 38l2-5 6 5z" fill="rgba(255,255,255,.16)"/></svg>',
      win: '<svg viewBox="0 0 48 40" aria-hidden="true" style="width:52px;height:42px;flex:none"><path d="M14 6h20v6a10 10 0 01-20 0z" fill="#ffd97a"/><path d="M14 8H8v3a6 6 0 006 6M34 8h6v3a6 6 0 01-6 6" stroke="#c9a13b" stroke-width="2" fill="none"/><rect x="21" y="22" width="6" height="7" fill="#c9a13b"/><rect x="14" y="29" width="20" height="4" rx="2" fill="#c9a13b"/></svg>',
    };
    const box = document.createElement('div');
    box.id = 'dgTut';
    box.setAttribute('dir', 'rtl');
    box.style.cssText = 'position:fixed;inset:0;z-index:95;background:rgba(6,8,12,.94);display:grid;place-items:center;padding:18px';
    const card = document.createElement('div');
    card.style.cssText = 'max-width:360px;width:100%;background:#151a24;border:1px solid rgba(255,255,255,.14);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:10px;color:#f4f1ea;font-family:inherit;text-align:center';
    const row = (icon, text) => '<div style="display:flex;gap:10px;align-items:center;background:rgba(255,255,255,.05);border-radius:12px;padding:9px 10px;text-align:right">' + icon + '<p style="margin:0;font-size:12.5px;line-height:1.6;color:#d7dce6">' + text + '</p></div>';
    card.innerHTML = '<h3 style="margin:0;font-size:17px">إزاي تلعب ارسم وخمّن</h3>'
      + row(svg.draw, 'الراسم بيختار كلمة سر ويحاول يرسمها بأدوات اللوحة، ومحدش بيشوف الكلمة غير هو.')
      + row(svg.chat, 'الباقي بيكتبوا تخميناتهم في الشات. الأسرع في الإجابة بياخد أكتر نقط، والتلميحات بتنزل حرف حرف.')
      + row(svg.win, 'بعد كل الجولات بتطلع لوحة النتيجة بأحسن لاعب، والتقدّم بيتحفظ على حسابك.');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'فهمت، يلا';
    btn.style.cssText = 'min-height:52px;border:0;border-radius:16px;font:900 17px inherit;font-family:inherit;background:linear-gradient(160deg,#8be08b,#4fb96a);color:#08170c';
    btn.addEventListener('click', () => {
      try { localStorage.setItem('wasla.dg.tut', '1'); } catch (e) { /* ignore */ }
      box.remove();
    });
    card.appendChild(btn);
    box.appendChild(card);
    document.body.appendChild(box);
  }
  function saveBest(score) {
    try {
      const cur = Number(localStorage.getItem('wasla.dg.best') || 0) || 0;
      if (score > cur) localStorage.setItem('wasla.dg.best', String(score));
    } catch (e) { /* التخزين مقفول */ }
  }

  function roomInviteUrl(code) {
    const url = new URL('/', location.origin);
    url.searchParams.set('tab', 'games');
    url.searchParams.set('draw', code);
    return url.href;
  }

  async function copyRoomInvite(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* جرّب النسخ التقليدي */ }
    }
    const box = document.createElement('textarea');
    box.value = text; box.setAttribute('readonly', '');
    box.style.position = 'fixed'; box.style.opacity = '0';
    document.body.appendChild(box); box.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (e) { /* النسخ غير مدعوم */ }
    box.remove();
    return copied;
  }

  async function shareRoomInvite() {
    const code = String(S.code || (window.WaslaDgNet && window.WaslaDgNet.state().code) || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) return;
    const url = roomInviteUrl(code), t = T;
    const payload = { title: t.title, text: t.inviteText + ' ' + code, url };
    try {
      if (navigator.share) await navigator.share(payload);
      else if (!(await copyRoomInvite(url))) throw new Error('copy_failed');
      if (ui.lobbyNote) ui.lobbyNote.textContent = t.inviteDone;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      const copied = await copyRoomInvite(url).catch(() => false);
      if (ui.lobbyNote) ui.lobbyNote.textContent = copied ? t.inviteDone : t.inviteFail;
    }
  }

  function joinRoomWithCode(value) {
    const code = String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (!/^[A-Z0-9]{4}$/.test(code)) {
      if (ui.netNote) ui.netNote.textContent = T.noRoom;
      return Promise.resolve(false);
    }
    if (!window.WaslaDgNet) return Promise.resolve(false);
    if (ui.netBox) ui.netBox.classList.remove('hidden');
    if (ui.codeIn) ui.codeIn.value = code;
    if (ui.netNote) ui.netNote.textContent = T.joining;
    return window.WaslaDgNet.open()
      .then(() => window.WaslaDgNet.send({ type: 'dg:join', code }))
      .catch(() => { if (ui.netNote) ui.netNote.textContent = T.netErr; return false; });
  }

  function submitGuess() {
    if (!ui.guess) return;
    const text = String(ui.guess.value || '').trim();
    if (!text) return;
    ui.guess.value = '';
    if (S.mode === 'solo') { if (window.WaslaDgSolo) window.WaslaDgSolo.guess(text); }
    else if (window.WaslaDgNet) {
      if (S.isDrawer) window.WaslaDgNet.send({ type: 'dg:say', text });
      else window.WaslaDgNet.send({ type: 'dg:guess', text });
    }
  }

  function bindUi() {
    if (ui.back) ui.back.onclick = () => close();
    if (ui.solo) ui.solo.onclick = () => { dismissTut(); if (window.WaslaDgSolo) window.WaslaDgSolo.start(S.level); };
    if (ui.level) {
      ui.level.querySelectorAll('[data-level]').forEach(b => {
        b.onclick = () => { S.level = b.getAttribute('data-level'); paintLevel(); };
      });
    }
    if (ui.online) ui.online.onclick = () => {
      dismissTut();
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
    if (ui.join) ui.join.onclick = () => joinRoomWithCode(ui.codeIn && ui.codeIn.value);
    if (ui.share) ui.share.onclick = () => shareRoomInvite();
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
  function open(inviteCode) {
    if (mounted) return inviteCode ? joinRoomWithCode(inviteCode) : Promise.resolve(true);
    mounted = true;
    syncLang(); inject();
    return loadAll().then(() => {
      if (!mounted) return;
      el = markup();
      document.body.appendChild(el);
      cache();
      bindUi(); bindCanvas(); bindBoard();
      if (window.ResizeObserver && ui.wrap) { ro = new ResizeObserver(() => resize()); ro.observe(ui.wrap); }
      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', resize);
      goMenu();
      resize();
      loop();
      maybeTut();
      tickTimer = setInterval(onTick, 200);
      if (inviteCode) joinRoomWithCode(inviteCode);
      return true;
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
    const tut = document.getElementById('dgTut');
    if (tut && tut.parentNode) tut.parentNode.removeChild(tut);
    el = null; cv = null; ctx = null; ui = {}; mounted = false;
    strokes = []; drawing = null; pending = []; aiQueue = [];
  }

  function state() {
    return {
      mode: S.mode, phase: S.phase, round: S.round, rounds: S.rounds, drawer: S.drawer,
      isDrawer: S.isDrawer, word: S.mode === 'solo' ? S.word : '', mask: S.mask, category: S.category,
      scores: Object.assign({}, S.scores), players: S.players.map(p => ({ username: p.username, name: p.name, score: p.score })),
      left: S.deadline ? Math.max(0, S.deadline - Date.now()) : 0,
      strokes: strokes.length, redo: redoOps.length, tool: { color: tool.color, size: tool.size, eraser: !!tool.eraser, fill: !!tool.fill },
      level: S.level, code: S.code || '',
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
    redoOps: () => redoOps,
    redrawBuf, doRedo, doFill, floodFill, appendStroke,
    stats: () => ({ fullRedraws, appends, points: strokes.reduce((n, o) => n + (o.pts ? o.pts.length : 0), 0) }),
    // خطّافات للاختبار: لون بكسل على البافر (٠..١) وأدوات الرسم الحالية
    pixel: (nx, ny) => {
      ensureBuf();
      const x = Math.max(0, Math.min(LOG - 1, Math.round(nx * LOG)));
      const y = Math.max(0, Math.min(LOG - 1, Math.round(ny * LOG)));
      const d = bctx.getImageData(x, y, 1, 1).data;
      return [d[0], d[1], d[2], d[3]];
    },
    toolState: () => ({ color: tool.color, size: tool.size, eraser: !!tool.eraser, fill: !!tool.fill }),
    get aiQueue() { return aiQueue; }, setAiQueue: v => { aiQueue = v; },
    avatarFor, showBest, saveBest, goMenu, paintLevel,
    tool: () => tool,
    redraw: () => { redrawBuf(); dirty = true; kick(); },
  };

  window.WaslaDraw = {
    open, close, state,
    // خطّافات للاختبار: بكسل على البافر وأدوات الرسم الحالية
    corepixel: (nx, ny) => {
      ensureBuf();
      const x = Math.max(0, Math.min(LOG - 1, Math.round(nx * LOG)));
      const y = Math.max(0, Math.min(LOG - 1, Math.round(ny * LOG)));
      const d = bctx.getImageData(x, y, 1, 1).data;
      return [d[0], d[1], d[2], d[3]];
    },
    tools: () => ({ color: tool.color, size: tool.size, eraser: !!tool.eraser, fill: !!tool.fill }),
    startSolo: level => { if (window.WaslaDgSolo) window.WaslaDgSolo.start(level); },
    guess: text => submitGuess(),
    mode: m => { S.mode = m; },
  };
})();
