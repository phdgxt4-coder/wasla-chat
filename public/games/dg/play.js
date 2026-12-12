// اللعب الفردي في «ارسم وخمّن»: اللاعب ضد خصم بيلعب لوحده — بيرسم لما يجي دوره، وبيخمّن بالكلمة
// اللي شكلها مطابق للحروف المكشوفة. الخصم مش عارف الإجابة، والقواعد والنقط من نفس المحرّك بتاع السيرفر.
// Solo Draw & Guess: one human against one AI. The AI draws its own sketch on its turn and guesses by
// filtering the word bank on the revealed letters; it is never handed the answer.
(function () {
  'use strict';
  // سطر المكافأة: الرقم وعلامة + جوه عزل LTR مضمون، مش معتمدين على اتجاه الفقرة
  function setPayNote(note, r) {
    if (!note || !r) return;
    const num = (v) => { const s = document.createElement('span'); s.dir = 'ltr'; s.textContent = '+' + v; return s; };
    note.replaceChildren(num(r.coins), document.createTextNode(' عملة · '), num(r.xp), document.createTextNode(' نقطة · النتيجة اتحفظت'));
  }

  if (window.WaslaDgSolo) return;

  const C = () => window.WaslaDrawCore;
  const E = () => window.WaslaDgEngine;

  const SOLO = {
    active: false, level: 'normal', round: 0, rounds: 4,
    drawer: '', word: '', revealed: [], duration: 60000,
    score: { you: 0, ai: 0 }, timers: [], done: false, order: 0,
  };

  function T() { return C().T(); }
  function later(fn, ms) {
    const id = setTimeout(() => {
      SOLO.timers = SOLO.timers.filter(x => x !== id);
      if (SOLO.active) fn();
    }, ms);
    SOLO.timers.push(id);
    return id;
  }
  function clearTimers() { for (const id of SOLO.timers) clearTimeout(id); SOLO.timers = []; }

  function syncPlayers() {
    const S = C().S, t = T();
    S.scores = { you: SOLO.score.you, ai: SOLO.score.ai };
    S.players = [
      { name: t.you, username: 'you', score: SOLO.score.you, mine: true, drawer: SOLO.drawer === 'you' },
      { name: t.ai, username: 'ai', score: SOLO.score.ai, drawer: SOLO.drawer === 'ai' },
    ];
    S.round = SOLO.round; S.rounds = SOLO.rounds; S.drawer = SOLO.drawer;
    C().renderPlayers(); C().renderRound();
  }

  function Snd() { return window.WaslaDgSound || { correct() {}, wrong() {}, close() {}, tick() {}, end() {} }; }
  function setMask() {
    const S = C().S, ui = C().ui();
    S.mask = E().maskWord(SOLO.word, SOLO.revealed);
    if (ui.mask) ui.mask.textContent = S.mask;
    if (ui.cat) ui.cat.textContent = S.category || '';
  }

  function start(level) {
    if (level) SOLO.level = level;
    clearTimers();
    SOLO.active = true; SOLO.round = 0; SOLO.rounds = 4; SOLO.done = false;
    SOLO.startedAt = Date.now(); SOLO.roundId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    SOLO.score = { you: 0, ai: 0 }; SOLO.word = ''; SOLO.revealed = [];
    const C0 = C(), S = C0.S, ui = C0.ui();
    S.mode = 'solo'; S.level = SOLO.level; S.code = '';
    C0.strokes().length = 0; C0.setAiQueue([]);
    if (ui.chat) ui.chat.replaceChildren();
    if (ui.mask) ui.mask.textContent = '';
    if (ui.cat) ui.cat.textContent = '';
    C0.veil(null);
    C0.setPhase('choose');
    nextRound();
  }

  function nextRound() {
    if (!SOLO.active) return;
    const C0 = C(), S = C0.S, ui = C0.ui(), t = T();
    SOLO.round += 1;
    if (SOLO.round > SOLO.rounds) return finish();
    SOLO.done = false;
    S.round = SOLO.round;
    C0.strokes().length = 0;
    C0.redoOps().length = 0;
    C0.redraw();
    SOLO.drawer = SOLO.round % 2 === 1 ? 'you' : 'ai';
    syncPlayers();
    if (SOLO.drawer === 'you') {
      S.isDrawer = true;
      S.category = '';
      SOLO.revealed = [];
      setMask();
      C0.setPhase('choose');
      C0.veil(t.youDraw, t.choose);
      const choices = E().wordChoices(3);
      SOLO.choices = choices;
      if (ui.words) {
        ui.words.replaceChildren(...choices.map(w => {
          const b = C0.h('button', { type: 'button', text: w });
          b.onclick = () => pick(w);
          return b;
        }));
      }
      const sub = ui.overlay && ui.overlay.querySelector('#dgChooseSub');
      if (sub) sub.textContent = t.round + ' ' + SOLO.round + ' ' + t.of + ' ' + SOLO.rounds;
      S.deadline = Date.now() + 15000;
      C0.setTimer(15000, true);
      return;
    }
    // دور الخصم: بيختار كلمة من اللي عنده رسمة ليها
    const word = E().drawableChoices(1)[0];
    C0.chatLine(t.ai + ': ' + t.chooser);
    aiDraw(word);
  }

  function pick(word) {
    if (!SOLO.active || SOLO.drawer !== 'you') return;
    if (!SOLO.choices || SOLO.choices.indexOf(word) < 0) return;
    youDraw(word);
  }

  function youDraw(word) {
    const C0 = C(), S = C0.S, ui = C0.ui(), t = T();
    const item = E().BY_WORD.get(E().norm(word));
    SOLO.word = word; SOLO.revealed = []; SOLO.done = false;
    S.word = word; S.category = item ? item.cat : ''; S.isDrawer = true; S.duration = 60000;
    SOLO.duration = 60000;
    S.deadline = Date.now() + SOLO.duration;
    C0.strokes().length = 0;
    C0.redoOps().length = 0;
    C0.redraw();
    C0.veil(null);
    setMask();
    C0.setPhase('draw');
    C0.setTimer(SOLO.duration, true);
    C0.chatLine(t.youDraw + ' — ' + word);
    // خطة تخمين الخصم: بتتحسب مرة واحدة من غير ما يشوف الإجابة
    const plan = E().aiGuessPlan(word, SOLO.level, { duration: SOLO.duration, revealed: [], rng: Math.random });
    for (const step of plan) later(() => aiGuess(step.text), Math.max(800, step.at));
    scheduleHints();
  }

  function aiGuess(text) {
    if (!SOLO.active || SOLO.done) return;
    const C0 = C(), S = C0.S, t = T();
    if (S.phase !== 'draw' || SOLO.drawer !== 'you') return;
    if (E().isCorrect(text, SOLO.word)) {
      SOLO.gotIt = 'ai';
      const left = Math.max(0, S.deadline - Date.now());
      const pts = E().guesserPoints(left, SOLO.duration, 0);
      SOLO.score.ai += pts;
      SOLO.score.you += E().drawerPoints(1, 1);
      C0.chatSay(t.ai, text, 'ok');
      syncPlayers();
      endRound('all');
      return;
    }
    C0.chatSay(t.ai, text);
  }

  function aiDraw(word) {
    const C0 = C(), S = C0.S, ui = C0.ui(), t = T();
    const item = E().BY_WORD.get(E().norm(word));
    SOLO.word = word; SOLO.revealed = []; SOLO.done = false;
    S.word = word; S.category = item ? item.cat : ''; S.isDrawer = false; S.duration = 60000;
    SOLO.duration = 60000;
    S.deadline = Date.now() + SOLO.duration;
    C0.strokes().length = 0;
    C0.redoOps().length = 0;
    C0.redraw();
    setMask();
    C0.setPhase('draw');
    C0.setTimer(SOLO.duration, true);
    C0.veil(t.guessNow, t.guessPh);
    const sketch = E().aiSketchStrokes(word);
    if (sketch) animateSketch(sketch);
    scheduleHints();
  }

  // الخصم بيرسم خطوة خطوة زي الإنسان، مش بيظهر الرسمة كاملة مرة واحدة
  function animateSketch(list) {
    let i = 0;
    const step = () => {
      if (!SOLO.active) return;
      if (i >= list.length) return;
      const src = list[i++];
      const s = { id: 50000 + i, t: 's', w: Math.max(7, (src.w || 4) * 2), c: '#1b1b1f', e: 0, pts: [] };
      C().strokes().push(s);
      let j = 0;
      const drip = () => {
        if (!SOLO.active) return;
        for (let k = 0; k < 4 && j < src.pts.length; k++, j++) s.pts.push(src.pts[j]);
        C().redraw();
        if (j < src.pts.length) later(drip, 16);
        else later(step, 130);
      };
      drip();
    };
    step();
  }

  function scheduleHints() {
    const max = E().maxHints(SOLO.word);
    const fracs = [0.55, 0.76, 0.9];
    for (let i = 0; i < max && i < fracs.length; i++) {
      later(() => {
        if (!SOLO.active || C().S.phase !== 'draw') return;
        const r = E().revealNext(SOLO.word, SOLO.revealed);
        SOLO.revealed = r.revealed;
        setMask();
        C().chatLine(T().hint + ': ' + C().S.mask);
      }, Math.round(SOLO.duration * fracs[i]));
    }
  }

  function guess(text) {
    if (!SOLO.active || SOLO.done) return;
    const C0 = C(), S = C0.S, t = T();
    if (S.phase !== 'draw' || S.isDrawer) return;
    const clean = String(text || '').slice(0, 48).trim();
    if (!clean) return;
    if (E().isCorrect(clean, SOLO.word)) {
      Snd().correct();
      SOLO.gotIt = 'you';
      const left = Math.max(0, S.deadline - Date.now());
      const pts = E().guesserPoints(left, SOLO.duration, 0);
      SOLO.score.you += pts;
      SOLO.score.ai += E().drawerPoints(1, 1);
      C0.chatSay(t.you, clean, 'ok');
      syncPlayers();
      endRound('all');
      return;
    }
    const near = E().closeness(clean, SOLO.word);
    if (near >= 2) {
      C0.chatLine((near >= 3 ? t.closeHot : t.close) + ' — ' + t.tryAgain, 'near');
      Snd().close();
    } else Snd().wrong();
    C0.chatSay(t.you, clean);
  }

  function endRound(why) {
    if (!SOLO.active) return;
    const C0 = C(), S = C0.S, t = T();
    SOLO.done = true;
    clearTimers();
    syncPlayers();
    S.deadline = Date.now() + 5000;
    C0.setPhase('reveal');
    C0.setTimer(5000, true);
    SOLO.history = SOLO.history || [];
    SOLO.history.push({
      round: SOLO.round,
      word: SOLO.word || '',
      drawer: SOLO.drawer === 'you' ? t.you : t.ai,
      guessers: SOLO.gotIt ? [{ name: SOLO.gotIt === 'you' ? t.you : t.ai }] : [],
    });
    const firstWho = SOLO.gotIt;
    SOLO.gotIt = '';
    S.lastTickAt = 0;
    // مين عرفها الأول: بيان واضح زي إعلان WePlay
    const firstLine = firstWho === 'you' ? (t.firstYou || '') : firstWho === 'ai' ? (t.firstAi || '') : '';
    const whyText = why === 'all' ? (firstLine || t.allGuessed) : t.timeUp;
    C0.veil(t.wordWas + ': ' + SOLO.word, whyText);
    C0.chatLine(t.wordWas + ': ' + SOLO.word);
    later(() => nextRound(), 5000);
  }

  // بينده عليها مؤقت الشاشة لما الوقت يخلص
  function expire() {
    if (!SOLO.active) return;
    const S = C().S;
    if (S.phase === 'choose' && SOLO.drawer === 'you') {
      if (SOLO.choices && SOLO.choices.length) youDraw(SOLO.choices[0]);
      return;
    }
    if (S.phase === 'draw' && !SOLO.done) { endRound('time'); return; }
  }

  function finish() {
    const C0 = C(), S = C0.S, ui = C0.ui(), t = T();
    clearTimers();
    SOLO.active = false;
    SOLO.round = SOLO.rounds;   // الرقم اللي بيتعرض في النتيجة: ٤ من ٤، مش ٥ من ٤
    SOLO.drawer = '';
    S.isDrawer = false; S.deadline = 0; S.drawer = '';
    syncPlayers();
    C0.setPhase('over');
    C0.veil(null);
    const rows = [
      { name: t.you, score: SOLO.score.you, mine: true },
      { name: t.ai, score: SOLO.score.ai, mine: false },
    ].sort((a, b) => b.score - a.score);
    if (ui.resRows) {
      const nodes = rows.map((r, i) => {
        const pts = C0.h('span', { class: 'dg-pts', text: String(r.score) });
        const row = C0.h('div', { class: 'dg-result-row' + (r.mine ? ' win' : '') }, [
          C0.h('span', { class: 'dg-place', text: String(i + 1) }),
          C0.h('span', { text: r.name }),
          pts,
        ]);
        if (r.mine && r.score > 0) {
          const t0 = performance.now(), dur = 650;
          pts.textContent = '0';
          const tick = (now) => {
            const p = Math.min(1, (now - t0) / dur);
            pts.textContent = String(Math.round(r.score * (1 - Math.pow(1 - p, 3))));
            if (p < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }
        return row;
      });
      ui.resRows.replaceChildren(...nodes);
    }
    if (ui.resTitle) {
      const win = SOLO.score.you > SOLO.score.ai;
      const tie = SOLO.score.you === SOLO.score.ai;
      ui.resTitle.textContent = tie ? t.draw : win ? t.won : t.lost;
    }
    if (ui.resRows && SOLO.history && SOLO.history.length) {
      const box = C0.h('div', { class: 'dg-hist' }, [C0.h('h4', { text: t.history })]);
      for (const h of SOLO.history) {
        box.appendChild(C0.h('div', { class: 'dg-hrow' }, [
          C0.h('span', { text: String(h.round) }),
          C0.h('b', { text: h.word }),
          C0.h('i', { text: t.drewIt + ': ' + h.drawer }),
          C0.h('i', { text: t.knewIt + ': ' + ((h.guessers || []).map(g => g.name).join('، ') || t.nobody) }),
        ]));
      }
      ui.resRows.appendChild(box);
    }
    if (ui.resNote) ui.resNote.textContent = t.offlineSolo;
    C0.saveBest(SOLO.score.you);
    C0.showBest();
    paySolo();
  }

  // الجولة الفردية بتتدفع من المحفظة المشتركة على السيرفر، مرة واحدة لكل جولة
  async function paySolo() {
    if (!SOLO.roundId) return;
    const note = C().ui().resNote;
    const t = T();
    try {
      const r = await fetch('/api/games/draw/round', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundId: SOLO.roundId, score: SOLO.score.you, mode: 'solo', ms: Date.now() - (SOLO.startedAt || Date.now()), finished: SOLO.round >= SOLO.rounds }),
      });
      const j = await r.json();
      if (note && j && j.ok && j.reward) setPayNote(note, j.reward);
      else if (note && j && j.error === 'daily_cap') note.textContent = 'وصلت سقف جولات النهاردة — كمّل بكرة';
      else if (note) note.textContent = t.offlineSolo;
    } catch (e) { if (note) note.textContent = t.offlineSolo; }
  }

  function stop() {
    SOLO.active = false;
    clearTimers();
  }

  window.WaslaDgSolo = { start, stop, guess, expire, pick, state: () => ({ active: SOLO.active, round: SOLO.round, rounds: SOLO.rounds, drawer: SOLO.drawer, word: SOLO.word, score: Object.assign({}, SOLO.score), level: SOLO.level }) };
})();
