// الضوء الأحمر، الأخضر — قواعد اللعبة المشتركة.
// نفس الملف بيشتغل في المتصفح (لعب فردي) وفي السيرفر (حكم الأونلاين)، زي ما `fc12/sim.js` و`dg/engine.js` بيعملوا.
// القواعد هنا مابتعرّفش جدول النور بنفسها للعميل: السيرفر هو اللي بيولّد الجدول من بذرة سرّية ومابيبعتهاش،
// والعميل بياخد حالة النور الحالية بس.
// Red Light, Green Light — shared rules. Runs in the browser (solo) and on the server (online judge),
// the same way `fc12/sim.js` and `dg/engine.js` do. The light schedule is generated from a seed that
// never leaves the server; a client only ever learns the current light state.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WaslaRlgRules = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- الأرقام اللي بتظبط اللعبة ----------
  const SPEED = 0.042;          // تقدّم في الثانية بستامينا كاملة (الخط كله ~٢٤ ثانية)
  const SPEED_FLOOR = 0.62;     // أضعف سرعة لما الستامينا تخلص
  const STAMINA_MAX = 100;
  const DRAIN = 22;             // في الثانية وإنت بتجري
  const REGEN = 30;             // في الثانية وإنت واقف
  const GRACE_MS = 500;
  // صلاحية آخر إدخال وصلك من اللاعب: بعد كده إدخاله القديم مابيمشّيهوش.
  // العميل الشيبّد بيبعت نبضة كل ٢٥٠ مللي وإعادة إرسال وقفة كل ١٢٠ مللي؛ على تأخير ١٥٠ مللي في الاتجاه
  // الواحد أوسع فجوة بين إطارين مقبولين ~٤٠٠ مللي، فالـ٦٠٠ مللي = ٢.٤ نبضة: عميل حي مابينتهيش أبدًا،
  // وساكت بيقف عن التقدّم في أقل من ثانية.
  const STALE_MS = 600;
  // أقصى رصيد بنسمح بيه لطابع وقت العميل: أقدم من كده مايتصدقش
  const STOP_CREDIT_MS = 400;         // السماحية: بعد بداية الأحمر، السيرفر بيقبل «وقفت» لغاية اللحظة دي
  const WARN_MS = 400;          // إنذار قبل الأحمر في أول تلات مرات
  const RED_MIN = 1100, RED_MAX = 2200;
  const GREEN_MIN = 3000, GREEN_MAX = 5500;
  const COUNTDOWN_MS = 3000;
  const ROUND_MS = 90000;
  const PUDDLE_SLOW = 0.45;     // نسبة البطء جوه البِركة
  const ACCUSE_FREEZE_MS = 1000;
  const ACCUSE_BOOST = 0.012;   // تقدّم هدية لو الاتهام صح
  const LANES = 3;
  const MAX_PLAYERS = 8;

  // ---------- عشوائية قابلة للتكرار ----------
  function rngFrom(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function seedFrom(str) {
    let h = 2166136261;
    const s = String(str == null ? '' : str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const int = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

  // ---------- جدول النور ----------
  // السيرفر هو اللي بينادي الدالة دي ببذرة سرّية. العميل مابياخدهاش، بياخد حالة النور الحالية بس.
  // أول تلات مرات حمرا بيجي قبلها إنذار ٤٠٠ مللي (تعلّم)، وبعدها مفيش إنذار خالص.
  function makeLight(seed) {
    const rnd = rngFrom(seed);
    const phases = [];
    for (let i = 0; i < 90; i++) {
      const g = i < 3 ? int(rnd, 4200, 5500) : int(rnd, GREEN_MIN, GREEN_MAX);
      // كل أخضر قبله إنذار (زي ما الحَكَم بيقول «واحد، اتنين، تلاتة» قبل ما يلف).
      // الإنذار بيقصر مع الوقت: ٤٠٠ مللي في الأول، ٣٢٠، وبعدين ٢٥٠.
      const lead = i < 4 ? WARN_MS : (i < 8 ? 320 : 250);
      phases.push({ state: 'green', ms: g, warn: true, warnMs: lead });
      const r = i < 3 ? int(rnd, 1800, 2200) : int(rnd, RED_MIN, RED_MAX);
      phases.push({ state: 'red', ms: r, warn: false });
    }
    return phases;
  }

  // البِرَك على الخطوط: بذرة تانية خالص، عشان اللي يعرف مكان البِرَك مايعرفش حاجة عن جدول النور
  function makePuddles(seed) {
    const rnd = rngFrom(seed);
    const puddles = [];
    const n = int(rnd, 5, 8);
    for (let i = 0; i < n; i++) {
      puddles.push({ lane: int(rnd, 0, LANES - 1), at: 0.14 + rnd() * 0.72, len: 0.028 + rnd() * 0.034 });
    }
    return puddles;
  }

  // للفردي بس: بذرة واحدة للاتنين
  function makeSchedule(seed) { return { phases: makeLight(seed), puddles: makePuddles(seed ^ 0x5bd1e995) }; }

  // ---------- الماتش ----------
  function newMatch(opts) {
    const o = opts || {};
    const seed = (o.seed >>> 0) || 1;
    const puddleSeed = o.puddleSeed != null ? (o.puddleSeed >>> 0) : (seed ^ 0x5bd1e995);
    const phases = makeLight(seed);
    const puddles = makePuddles(puddleSeed);
    const list = Array.isArray(o.players) ? o.players : [];
    const players = list.map((p, i) => ({
      seat: i,
      id: p.id != null ? p.id : i,
      name: p.name || ('#' + i),
      bot: !!p.bot,
      level: p.level || 'normal',
      lane: p.bot ? (i % LANES) : 1,
      lastSeq: 0,
      movedDuringRed: false,
      stopCreditedThisRed: false,
      stopCreditedSeq: 0,
      accusedBy: -1,
      accuseOn: -1,
      runEvidenceSeq: 0,
      runEvidence: null,
      evidence: null,
      progress: 0,
      stamina: STAMINA_MAX,
      run: 0,
      out: false,
      why: '',
      accusedThisRed: false,
      frozenUntil: -1,
      finishedAt: -1,
      boost: 0,
      // ذاكرة البوت: بيرى النور بعد تأخير، ومابيعرفش الجدول
      see: { state: 'green', seenAt: 0, stopAt: 0, goAt: 0, laneWish: 1 },
      rnd: rngFrom(seed ^ (0x51ed270b + i * 2654435761)),
      jit: null,
    }));
    // كل بوت مختلف عن التاني: رد فعل وزمن رؤية وشهية مخاطرة بنسب ثابتة لكل ماتش
    for (const p of players) {
      p.jit = { r: 0.82 + p.rnd() * 0.46, l: 0.70 + p.rnd() * 0.75, k: 0.55 + p.rnd() * 1.0, s: 0.95 + p.rnd() * 0.10 };
      // كل بوت بيبدأ بحتة متأخرة شوية، فمابيتكدّسوش فوق بعض في أول أخضر
      p.see.goAt = p.bot ? (p.seat * 190 + p.rnd() * 160) : 0;
    }
    return {
      seed,
      puddleSeed: puddleSeed,
      phases: phases,
      puddles: puddles,
      phaseIdx: 0,
      phaseLeft: phases[0].ms,
      light: phases[0].state,
      warned: false,
      warn: false,
      redAt: -1,
      redToken: 0,
      // أونلاين = الحكم الصارم: مفيش تعويض ولا استنتاج لأي بيانات إطار. الفردي بيسيبها false.
      online: !!o.online,
      graceMs: o.graceMs != null ? o.graceMs : GRACE_MS,
      t: 0,
      started: false,
      over: false,
      players,
      order: [],
    };
  }

  function lightPhase(m) { return m.phases[m.phaseIdx]; }

  // بيقدّم ساعة الماتش والنور. بيرجّع أحداث (بداية أحمر/أخضر، إنذار) عشان السيرفر يبعتها فورًا.
  function advanceLight(m, dt) {
    const events = [];
    m.phaseLeft -= dt;
    const cur = m.phases[m.phaseIdx];
    // الإنذار بيطلع قبل الأحمر بمدة الـlead بتاع المرحلة دي
    if (cur.state === 'green' && cur.warnMs && !m.warned && m.phaseLeft <= cur.warnMs) {
      m.warned = true;
      events.push({ kind: 'warn' });
    }
    while (m.phaseLeft <= 0 && m.phaseIdx < m.phases.length - 1) {
      m.phaseIdx++;
      const ph = m.phases[m.phaseIdx];
      m.phaseLeft += ph.ms;
      m.light = ph.state;
      m.warned = false;
      if (ph.state === 'red') {
        m.redAt = m.t;
        m.redToken = (m.redToken || 0) + 1;
        for (const p of m.players) {
          p.accusedThisRed = false;
          p.movedDuringRed = false;
          p.stopCreditedThisRed = false;
          p.stopCreditedSeq = 0;
          p.accusedBy = -1;
          p.accuseOn = -1;
          p.runEvidenceSeq = 0;
          p.runEvidence = null;
          p.evidence = null;
        }
        events.push({ kind: 'light', state: 'red', tok: m.redToken });
      } else {
        m.redAt = -1;
        events.push({ kind: 'light', state: 'green' });
      }
    }
    return events;
  }

  // تقييد طابع وقت الوقفة اللي بيبعته العميل.
  // nowM: لحظة الاستلام بساعة الماتش. redAt: لحظة الأحمر. claimedM: الوقت اللي العميل بيقول إنه وقف فيه.
  // ما ينفعش العميل يرجّع الوقت: الأرضية هي الأحمر نفسه أو (الاستلام - الرصيد)، والي فوقها هو الاستلام.
  function clampStopClaim(nowM, redAtM, claimedM) {
    const floor = Math.max(redAtM >= 0 ? redAtM : 0, nowM - STOP_CREDIT_MS);
    const claim = Number.isFinite(claimedM) ? claimedM : nowM;
    return Math.min(nowM, Math.max(floor, claim));
  }

  function speedOf(p, m) {
    const st = clamp(p.stamina / STAMINA_MAX, 0, 1);
    // كل بوت له سرعة ثابتة شوية مختلف�� (مش لحاق، فرق مزاج ثابت من أول الماتش)
    const pace = (p.bot && p.jit && p.jit.s) ? p.jit.s : 1;
    let s = SPEED * pace * (SPEED_FLOOR + (1 - SPEED_FLOOR) * st);
    for (const q of m.puddles) {
      if (q.lane === p.lane && Math.abs(p.progress - q.at) < q.len / 2) { s *= (1 - PUDDLE_SLOW); break; }
    }
    return s;
  }

  function finishPlayer(m, p) {
    p.finishedAt = m.t;
    m.order.push({ seat: p.seat, name: p.name, timeMs: Math.round(m.t), out: false });
    if (m.order.length === 1) return { kind: 'first', seat: p.seat };
    return { kind: 'finish', seat: p.seat };
  }

  function eliminate(m, p, why) {
    if (p.out) return null;
    p.out = true;
    p.why = why;
    p.run = 0;
    return { kind: 'out', seat: p.seat, why: why };
  }

  // خطوة واحدة. dtMs بالمللي. inputs[seat] = {run:0|1, lane:0|1|2}
  function step(m, dtMs, inputs) {
    const events = [];
    if (m.over) return events;
    const dt = clamp(dtMs, 0, 250);
    m.t += dt;

    const le = advanceLight(m, dt);
    for (const e of le) events.push(e);

    const inp = inputs || {};
    for (const p of m.players) {
      if (p.out || p.finishedAt >= 0) continue;
      const i = inp[p.seat] || {};
      if (typeof i.lane === 'number') p.lane = clamp(i.lane | 0, 0, LANES - 1);
      // التجميد بسبب اتهام غلط
      const frozen = m.t < p.frozenUntil;
      // السكوت مش جري: أونلاين، لو آخر إطار وصلك أقدم من نافذة الصلاحية اللاعب مابيتقدّمش خالص.
      // والحكم كله على نور السيرفر نفسه في الخطوة دي (m.light)، مش على أي حالة من العميل.
      const fresh = !m.online || (Number.isFinite(i.recvM) && (m.t - i.recvM) <= STALE_MS);
      // أونلاين: مفيش تقدّم غير والنور أخضر في الخطوة دي (نور السيرفر نفسه) والإطار طازة.
      // التقدّم والدليل حكم واحد: اللي مش مسموح له يجري هنا مابياخدش أرض، حتى لو إطاره بيقول run=1
      // (والإطار نفسه بيتسجل دليل زي ما هو، عشان يتحاسب عليه).
      const greenOk = !m.online || m.light === 'green';
      const wantsRun = (frozen || !fresh || !greenOk) ? 0 : (i.run ? 1 : 0);
      p.run = wantsRun;
      if (wantsRun) {
        p.progress += speedOf(p, m) * (dt / 1000);
        p.stamina = clamp(p.stamina - DRAIN * (dt / 1000), 0, STAMINA_MAX);
      } else {
        p.stamina = clamp(p.stamina + REGEN * (dt / 1000), 0, STAMINA_MAX);
      }
      if (p.progress >= 1) {
        p.progress = 1;
        const ev = finishPlayer(m, p);
        if (ev) events.push(ev);
      }
    }

    // الدليل: إطار وصل فعلاً ومعاه توكن الأحمر الحالي وترتيب أحدث، run=1 => جري في الأحمر.
    // إطار اتولد في الأخضر ووصل بعد الأحمر معاه توكن قديم، فمش دليل.
    if (m.light === 'red' && m.redAt >= 0) {
      for (const p of m.players) {
        if (p.out || p.finishedAt >= 0) continue;
        const i = inp[p.seat] || {};
        let tok, seq;
        if (m.online) {
          // أونلاين: مفيش أي استنتاج. الإطار لازم يكون معاه ترتيب موجب وتوكن الأحمر الحالي،
          // وأي إطار ناقص أو بتوكن قديم أو بترتيب أقدم من اللي اتقبل مابيتعدّش دليل
          // (rooms.js بيرفضه من الأصل ومابيغيّرش أي حالة).
          tok = i.tok;
          seq = i.seq;
          if (!Number.isInteger(seq) || seq <= 0) continue;
          if (typeof tok !== 'number' || !Number.isFinite(tok) || tok !== m.redToken) continue;
          if (seq <= (p.lastSeq || 0)) continue;
        } else {
          // فردي: مفيش شبكة ولا توكن، فالإدخال المحلي نفسه هو الدليل
          tok = m.redToken;
          seq = (p.lastSeq || 0) + 1;
        }
        const recvM = Number.isFinite(i.recvM) ? i.recvM : m.t;
        if (i.run) {
          p.lastSeq = seq;
          p.movedDuringRed = true;
          p.runEvidenceSeq = seq;
          p.runEvidence = { kind: 'run', frameId: i.frameId != null ? i.frameId : null, seq: seq, tok: tok, recvM: Math.round(recvM), redAt: Math.round(m.redAt) };
          p.evidence = p.runEvidence;
        } else {
          // في الفردي مفيش طابع وقت من عميل: الوقفة بتتحسب وقت ما الخطوة شافتها
          p.lastSeq = seq;
          const credited = clampStopClaim(recvM, m.redAt, i.stopClaimM != null ? i.stopClaimM : recvM);
          if (credited <= m.redAt + m.graceMs) {
            p.stopCreditedThisRed = true;
            p.stopCreditedSeq = seq;
            p.evidence = { kind: 'stop', frameId: i.frameId != null ? i.frameId : null, seq: seq, tok: tok, credited: Math.round(credited), redAt: Math.round(m.redAt) };
          }
        }
      }
    }

    // الحكم: يخرج بس لو في دليل جري في الأحمر ومفيش وقفة اتعتمدت جوه السماحية.
    // السكوت مش دليل على الجري.
    if (m.light === 'red' && m.redAt >= 0 && m.t >= m.redAt + m.graceMs) {
      for (const p of m.players) {
        if (p.out || p.finishedAt >= 0) continue;
        // يخرج بس لو في دليل جري بترتيب أحدث من آخر وقفة اتعتمدت في الأحمر ده:
        // اللي وقف وبعدين جري تاني في نفس الأحمر بيخرج على الدليل الجديد، واللي جري وبعدين وقف مابيخرجش.
        if (p.movedDuringRed && (p.runEvidenceSeq || 0) > (p.stopCreditedSeq || 0)) {
          const ev = eliminate(m, p, 'moved');
          if (ev) { ev.ev = p.runEvidence || p.evidence; events.push(ev); }
        }
      }
      // الاتهامات المعلّقة بتتحل بنفس الحكم ده، مش بكلام اللي اتهم: لو الهدف خرج على دليل حقيقي
      // اللي اتهم بياخد التقدّم الهدية، ولو مفيش دليل بيتحاسب بنفس عقوبة الاتهام الغلط (تجميد).
      for (const p of m.players) {
        if (p.accusedBy < 0) continue;
        const by = m.players[p.accusedBy];
        p.accusedBy = -1;
        if (by) by.accuseOn = -1;
        if (!by) continue;
        if (p.out) {
          by.progress = clamp(by.progress + ACCUSE_BOOST, 0, 1);
          by.stamina = STAMINA_MAX;
          events.push({ kind: 'accuse-ok', by: by.seat, to: p.seat, ev: p.runEvidence || null });
        } else {
          by.frozenUntil = m.t + ACCUSE_FREEZE_MS;
          by.run = 0;
          events.push({ kind: 'accuse-wrong', by: by.seat, to: p.seat });
        }
      }
    }

    // النهاية: الكل خلص، أو فضل واحد بس لسه بيجري ومفيش حد خلص، أو الوقت خلص
    const running = m.players.filter(p => !p.out && p.finishedAt < 0);
    if (!running.length) { endMatch(m); events.push({ kind: 'end' }); }
    else if (m.t >= ROUND_MS) { endMatch(m); events.push({ kind: 'end' }); }
    else if (m.order.length && running.length === 1 && running[0].progress < 0.12) { endMatch(m); events.push({ kind: 'end' }); }
    return events;
  }

  function endMatch(m) {
    if (m.over) return;
    m.over = true;
    const done = m.order.map(o => o.seat);
    const rest = m.players
      .filter(p => done.indexOf(p.seat) < 0)
      .sort((a, b) => (b.progress - a.progress) || (a.seat - b.seat));
    for (const p of rest) m.order.push({ seat: p.seat, name: p.name, timeMs: p.finishedAt >= 0 ? Math.round(p.finishedAt) : -1, out: !!p.out });
    for (let i = 0; i < m.order.length; i++) m.order[i].place = i + 1;
  }

  // ---------- الاتهام ----------
  // بيستخدمه السيرفر (وفي الفردي البوت). الحكم من حالة السيرفر نفسها، مش من كلام اللي بيتهم.
  function accuse(m, bySeat, toSeat) {
    if (m.over) return { ok: false, reason: 'over' };
    if (m.light !== 'red') return { ok: false, reason: 'not_red' };
    const by = m.players[bySeat], to = m.players[toSeat];
    if (!by || !to || by.seat === to.seat) return { ok: false, reason: 'bad_target' };
    if (by.out || by.finishedAt >= 0) return { ok: false, reason: 'out' };
    if (to.out || to.finishedAt >= 0) return { ok: false, reason: 'gone' };
    if (m.t < by.frozenUntil) return { ok: false, reason: 'frozen' };
    if (by.accusedThisRed) return { ok: false, reason: 'used' };
    by.accusedThisRed = true;
    if (m.online) {
      // أونلاين: الاتهام مابيخرجش حد بنفسه ومابيسبقش السماحية. بيتسجّل ادعاء، والحكم بيفصل فيه
      // بنفس دليل الأحمر عند انتهاء السماحية: دليل جري بترتيب أحدث من الوقفة = الهدف بيخرج وانت بتاخد
      // الهدية؛ غير كده = عقوبة اتهام غلط زي ما هي. (to.run هنا مش مستخدم خالص: ده إدخال أخضر محتفظ بيه.)
      to.accusedBy = by.seat;
      by.accuseOn = to.seat;
      return { ok: false, pending: true, target: to.seat, reason: 'pending' };
    }
    if (to.run) {
      const ev = eliminate(m, to, 'accused');
      by.progress = clamp(by.progress + ACCUSE_BOOST, 0, 1);
      by.stamina = STAMINA_MAX;
      return { ok: true, target: to.seat, event: ev };
    }
    by.frozenUntil = m.t + ACCUSE_FREEZE_MS;
    by.run = 0;
    return { ok: false, target: to.seat, reason: 'wrong' };
  }

  // ---------- البوت ----------
  // البوت بيلعب بنفس القواعد: بيشوف النور بعد تأخير، عنده زمن رد فعل، شهية مخاطرة، وسياسة ستامينا.
  // مابيشوفش الجدول، ومفيش أي «لحاق» لما اللاعب يسبق.
  const LEVELS = {
    easy:   { lag: 120, reaction: 300, riskP: 0.00, riskMs: 0,  staminaCare: 30, laneSkill: 0.35 },
    normal: { lag: 80,  reaction: 220, riskP: 0.10, riskMs: 180, staminaCare: 22, laneSkill: 0.65 },
    hard:   { lag: 45,  reaction: 140, riskP: 0.32, riskMs: 260, staminaCare: 16, laneSkill: 0.9 },
  };

  function botInput(p, m) {
    const lv = LEVELS[p.level] || LEVELS.normal;
    const j = p.jit || { r: 1, l: 1, k: 1 };
    const lag = lv.lag * j.l, reaction = lv.reaction * j.r;
    const s = p.see;
    if (m.light !== s.state) {
      s.state = m.light;
      s.seenAt = m.t + lag;
      if (m.light === 'red') {
        s.stopAt = m.t + lag + reaction + (p.rnd() < lv.riskP * j.k ? lv.riskMs : 0);
      } else {
        s.goAt = s.seenAt + reaction * 0.5;
      }
    }
    let run = 0;
    if (s.state === 'green') {
      run = m.t >= s.goAt ? 1 : 0;
      if (p.stamina < lv.staminaCare) run = 0;            // بيرتاح قبل ما يخلص
    } else {
      run = m.t < s.stopAt ? 1 : 0;                        // بيسيب بعد رد فعله (وبيغامر ساعات)
    }
    // اختيار الحارة: بيغيّرها بس لو فيه بِركة على بُعد خطوتين قدامه
    let near = false;
    for (const q of m.puddles) {
      if (q.lane !== s.laneWish) continue;
      const d = q.at - p.progress;
      if (d > 0 && d < 0.06) { near = true; break; }
    }
    if (near && p.rnd() < lv.laneSkill) {
      let best = p.lane, bestGap = -1;
      for (let l = 0; l < LANES; l++) {
        let gap = 1;
        for (const q of m.puddles) {
          if (q.lane !== l) continue;
          const d = q.at - p.progress;
          if (d > 0 && d < gap) gap = d;
        }
        if (gap > bestGap) { bestGap = gap; best = l; }
      }
      s.laneWish = best;
    }
    return { run: run, lane: s.laneWish };
  }

  function results(m) {
    return m.order.map(o => {
      const p = m.players[o.seat] || {};
      return {
        seat: o.seat, name: o.name || p.name, place: o.place,
        timeMs: o.timeMs, out: !!o.out, why: p.why || '',
        progress: Math.round((p.progress || 0) * 1000) / 1000,
      };
    });
  }

  return {
    SPEED, GRACE_MS, STALE_MS, WARN_MS, COUNTDOWN_MS, ROUND_MS, LANES, MAX_PLAYERS,
    ACCUSE_FREEZE_MS, STAMINA_MAX,
    newMatch, step, accuse, botInput, results, makeLight, makePuddles, makeSchedule, endMatch,
    clampStopClaim, STOP_CREDIT_MS,
    rngFrom, seedFrom, LEVELS,
  };
});
