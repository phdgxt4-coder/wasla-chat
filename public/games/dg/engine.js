// محرّك «ارسم وخمّن» من غير أي رسم: نفس الملف بيشتغل في المتصفح (اللعب الفردي) وفي السيرفر (الأونلاين).
// Draw & Guess rules engine: the same file runs in the browser (solo) and on the server (online),
// so the rules, the scoring and the hint reveal are identical in both modes.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WaslaDgEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- بنك الكلمات ----------
  // كلمات عربية بسيطة تتفرّع على سبع فئات. كل كلمة مكتوبة من غير تشكيل، والتحقق بيقارن بعد التطبيع.
  // كلمات بالعامية المصرية اللي الناس بتقولها فعلًا، مش فصحى: «كشري» و«توك توك» و«كوبايه».
  // كل كلمة ممكن تتترسم بخطوط بسيطة، ومفيش تكرار بين الفئات بعد التطبيع.
  const BANK = [
    ['حيوانات', ['قطه', 'كلب', 'اسد', 'فيل', 'زرافه', 'قرد', 'حصان', 'خروف', 'بطه', 'فرخه', 'تعبان', 'نمله', 'نحله',
      'فراشه', 'تمساح', 'غزال', 'ديب', 'سلحفاه', 'ارنب', 'فار', 'عصفوره', 'جمل', 'ضفدع', 'دوده', 'قنفذ', 'بغبغان',
      'ديك', 'عجل', 'قرش']],
    ['اكل مصري', ['كشري', 'فول', 'طعميه', 'ملوخيه', 'باميه', 'محشي', 'رز', 'مكرونه', 'بيتزا', 'ساندوتش', 'شاي', 'قهوه',
      'عصير', 'بطيخ', 'مانجا', 'جوافه', 'عسل', 'شوكولاته', 'فشار', 'ايس كريم', 'بيضه', 'جبنه', 'خبز', 'كبده', 'سمك',
      'بطاطس', 'سلطه', 'شوربه', 'فطير', 'بسبوسه', 'كنافه', 'مخلل', 'زيتون', 'كباب', 'حمام', 'عيش', 'تين', 'لقمه',
      'سمكه', 'تفاحه']],
    ['حاجات البيت', ['تليفزيون', 'ريموت', 'موبايل', 'شاحن', 'كوبايه', 'طبق', 'معلقه', 'سكينه', 'شوكه', 'حله', 'كرسي',
      'طرابيزه', 'سرير', 'مخده', 'بطانيه', 'مروحه', 'تكييف', 'لمبه', 'مفتاح', 'باب', 'شباك', 'سلم', 'مرايا', 'مشط',
      'فرشاه', 'صابونه', 'فوطه', 'شنطه', 'ساعه', 'محفظه', 'قلم', 'كراسه', 'كتاب', 'مقص', 'مسطره', 'شماعه', 'شمسيه',
      'كوب', 'مكنسه', 'سله']],
    ['مواصلات', ['عربيه', 'اتوبيس', 'توك توك', 'ميكروباص', 'تاكسي', 'مترو', 'قطار', 'طياره', 'هليكوبتر', 'مركب',
      'سفينه', 'عجله', 'موتوسيكل', 'صاروخ', 'لوري', 'اسعاف']],
    ['طبيعة', ['شمس', 'قمر', 'نجمه', 'سحابه', 'مطر', 'شتا', 'شجره', 'ورده', 'نار', 'ريح', 'برق', 'رعد', 'بحر', 'جبل',
      'صحراء', 'نهر', 'رمل', 'قوس قزح', 'ورقه', 'بحيره', 'كهف', 'حجر', 'شمعه']],
    ['أماكن', ['بيت', 'مدرسه', 'جامع', 'كنيسه', 'مستشفي', 'سوق', 'ملعب', 'مطار', 'محطه', 'حديقه', 'برج', 'كوبري',
      'نادي', 'سينما', 'مطعم', 'كافيه', 'صيدليه', 'بنك', 'مكتب', 'مزرعه', 'خيمه', 'مصنع']],
    ['لبس وجسم', ['قميص', 'بنطلون', 'تيشيرت', 'جاكيت', 'جزمه', 'شراب', 'طرحه', 'نظاره', 'كاب', 'شنب', 'دقن', 'شعر',
      'سنان', 'عين', 'ودن', 'ايد', 'رجل', 'صباع', 'لسان', 'قلب', 'رقبه', 'وش', 'ضهر']],
    ['لعب ورياضه', ['كوره', 'سباحه', 'جري', 'ملاكمه', 'تنس', 'كورة سله', 'جمباز', 'شطرنج', 'كوتشينه', 'بلوت',
      'استغمايه', 'كراسي', 'نطه حبل', 'زحليقه', 'مرجيجه', 'بازل', 'مكعبات']],
    ['شغل ومهن', ['دكتور', 'مهندس', 'سواق', 'طباخ', 'نجار', 'حلاق', 'مدرس', 'شرطي', 'مطافي', 'طيار', 'فلاح', 'صياد',
      'خياط', 'سباك', 'كهربائي', 'رسام']],
  ];

  const WORDS = [];               // [{ w, cat }]
  const BY_WORD = new Map();      // كلمة مطبّعة -> { w, cat }
  for (const [cat, list] of BANK) {
    for (const w of list) {
      const k = norm(w);
      if (BY_WORD.has(k)) continue;   // مفيش تكرار بين الفئات
      const item = { w, cat };
      WORDS.push(item);
      BY_WORD.set(k, item);
    }
  }

  // ---------- تطبيع النص العربي ----------
  // بيشيل التشكيل والتطويل، ويوحّد الألف والياء والتاء المربوطة، ويشيل علامات الترقيم،
  // عشان «قطة» و«قطه» و«قِطة» كلهم يتقبلوا كإجابة صح.
  function norm(s) {
    return String(s == null ? '' : s)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/[\u0621\u0624\u0626]/g, '')
      .replace(/[^\p{L}\p{N} ]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  // «ال» في الأول بتتشال، فـ«الاسد» تتحسب «اسد»
  function bare(s) {
    const n = norm(s);
    return n.indexOf('ال') === 0 && n.length > 3 ? n.slice(2) : n;
  }

  function isCorrect(guess, word) {
    const g = bare(guess);
    if (!g) return false;
    return g === bare(word);
  }

  function inBank(word) { return BY_WORD.has(norm(word)); }

  // ---------- اختيار الكلمات ----------
  function rnd(rng) { return typeof rng === 'function' ? rng() : Math.random(); }
  function shuffle(list, rng) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd(rng) * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ثلاث كلمات للراسم يختار منهم، من غير تكرار آخر كلمة استخدمت
  function wordChoices(count, opts, rng) {
    const n = Math.max(1, Math.min(3, count || 3));
    const last = opts && opts.last ? norm(opts.last) : '';
    const pool = WORDS.filter(it => norm(it.w) !== last);
    const picked = shuffle(pool, rng).slice(0, n).map(it => it.w);
    return picked;
  }

  // ---------- الإخفاء والتلميحات ----------
  function letters(word) {
    return String(word || '').split('').map((ch, i) => ({ ch, i, space: ch === ' ' }));
  }

  // عدد التلميحات: تلت الحروف تقريبًا، من ١ لـ٤
  function maxHints(word) {
    const n = letters(word).filter(l => !l.space).length;
    return Math.max(1, Math.min(4, Math.ceil(n / 3)));
  }

  // مسافة الحروف: كام حرف لازم يتغيروا عشان التخمين يبقى الكلمة
  function lev(a, b) {
    const s1 = String(a), s2 = String(b);
    const m = s1.length, n = s2.length;
    if (!m) return n;
    if (!n) return m;
    let prev = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s1[i - 1] === s2[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  // «قربت»: التخمين مش صح بس قريب. ٠ = بعيد، ٢ = قريب، ٣ = قريب خالص (حرف واحد فرق)
  function closeness(guess, word) {
    const g = bare(guess), w = bare(word);
    if (!g || !w || g === w) return 0;
    const d = lev(g, w);
    const longest = Math.max(g.length, w.length);
    if (d <= 1 && longest >= 4) return 3;
    if (d === 2 && longest >= 4) return 2;
    const gl = g.split(''), wl = w.split('');
    const same = wl.filter((ch, i) => gl[i] === ch).length;
    if (gl[0] === wl[0] && Math.abs(gl.length - wl.length) <= 1 && same / longest >= 0.6) return 2;
    return 0;
  }
  function isClose(guess, word) { return closeness(guess, word) >= 2; }

  // بيكشف حروف جديدة ويحفظ اللي اتكشف. بيرجّع { shown, revealed }
  function revealNext(word, revealed) {
    const done = new Set(revealed || []);
    const open = letters(word).map((l, i) => i).filter(i => !done.has(i) && String(word)[i] !== ' ');
    if (!open.length) return { revealed: Array.from(done), revealedNow: null };
    // الحرف اللي بيتكشف بيتختار من نص الكلمة (الحرف الأول والأخير آخر حاجة)
    const mid = open.filter(i => i > 0 && i < String(word).length - 1);
    const pick = (mid.length ? mid : open)[Math.floor(Math.random() * (mid.length ? mid.length : open.length))];
    done.add(pick);
    return { revealed: Array.from(done).sort((a, b) => a - b), revealedNow: pick };
  }

  // الشكل اللي بيتعرض: «ق _ _ ه»، والحروف المكشوفة ظاهرة
  function maskWord(word, revealed) {
    const done = new Set(revealed || []);
    return String(word || '').split('').map((ch, i) => (ch === ' ' ? ' ' : done.has(i) ? ch : '_')).join('');
  }

  // ---------- النقط ----------
  // النقط كلها بتتحسب من وقت السيرفر: أسرع إجابة = نقط أكتر، والراسم بياخد نقط على كل واحد يخمّن صح.
  const SCORE = { base: 30, speed: 90, firstBonus: 20, secondBonus: 10, drawer: 25, drawerAll: 15 };

  function guesserPoints(msLeft, msTotal, order) {
    const t = Math.max(0, Math.min(1, msLeft / Math.max(1, msTotal)));
    const speed = Math.round(SCORE.speed * t);
    const bonus = order === 0 ? SCORE.firstBonus : order === 1 ? SCORE.secondBonus : 0;
    return Math.max(SCORE.base, SCORE.base + speed + bonus);
  }

  function drawerPoints(correctCount, guessers) {
    if (!correctCount) return 0;
    const all = guessers > 0 && correctCount >= guessers;
    return correctCount * SCORE.drawer + (all ? SCORE.drawerAll : 0);
  }

  // ---------- ذكاء اللعب الفردي: الخصم بيخمّن ----------
  // الخصم مش عارف الإجابة: بيستعمل شكل الكلمة (طولها والحروف اللي اتكشفت) عشان يفلتر بنك الكلمات،
  // و«مهارته» بتحدد سرعته واحتمال إنه يختار الكلمة الصح من المرشحين. كل ما صعّبنا، فلترته أدق وردّه أسرع.
  const LEVELS = {
    easy: { skill: 0.34, react: [5200, 9000], slip: 0.55 },
    normal: { skill: 0.62, react: [3400, 6500], slip: 0.32 },
    hard: { skill: 0.88, react: [1900, 3800], slip: 0.14 },
  };

  function candidatesFor(word, revealed) {
    const done = new Set(revealed || []);
    const target = String(word);
    return WORDS.map(it => it.w).filter(w => {
      if (w.length !== target.length) return false;
      for (const i of done) if (String(w)[i] !== target[i]) return false;
      return true;
    });
  }

  // خطة تخمين الخصم: قايمة {at, text} مرتبة بالوقت. آخر واحدة دايمًا صح لو المهارة سمحت.
  function aiGuessPlan(word, level, opts) {
    const L = LEVELS[level] || LEVELS.normal;
    const total = Math.max(3000, (opts && opts.duration) || 60000);
    const revealed = (opts && opts.revealed) || [];
    const rand = (opts && opts.rng) || Math.random;
    const cands = candidatesFor(word, revealed).filter(w => bare(w) !== bare(word));
    const plan = [];
    // سرعة الرد الأساسية: مهارة أعلى = رد أسرع
    const base = L.react[0] + rand() * (L.react[1] - L.react[0]);
    const first = Math.min(total - 1500, Math.round(base * (1.35 - L.skill * 0.6)));
    // تخمينات غلط قبل الصح (بتاخد من المرشحين اللي شكلهم قريب، أو من نفس الفئة)
    const wrong = Math.max(0, Math.round(L.slip * 3));
    for (let i = 0; i < wrong; i++) {
      const pool = cands.length ? cands : WORDS.map(it => it.w);
      const w = pool[Math.floor(rand() * pool.length)];
      if (!w || bare(w) === bare(word)) continue;
      const at = Math.max(1200, Math.round(first * (0.45 + 0.5 * rand()) + i * 900));
      if (at < total - 800) plan.push({ at, text: w });
    }
    // الإجابة الصح: مهارة أعلى = أقرب للوقت الأول
    const ok = rand() < L.skill;
    const at = ok ? first : Math.min(total - 700, Math.round(total * (0.62 + 0.3 * rand())));
    if (ok) plan.push({ at, text: word });
    else {
      // خصم ضعيف ممكن يفوّت الجولة
      const pool = cands.length ? cands : WORDS.map(it => it.w);
      const w = pool[Math.floor(rand() * pool.length)];
      if (w && bare(w) !== bare(word) && at < total - 700) plan.push({ at, text: w });
    }
    return plan.sort((a, b) => a.at - b.at);
  }

  // ---------- ذكاء اللعب الفردي: الخصم بيرسم ----------
  // رسومات أصلية مرسومة بخطوط في مساحة 0..1، فبتترسم على نفس الكانفس بتاع اللاعب.
  // الخصم بيرسم كلمة من القايمة دي بس، عشان اللي يشوف الرسمة يلاقي فيها معنى.
  function line(x1, y1, x2, y2) { return [[x1, y1], [x2, y2]]; }
  function circle(cx, cy, r, steps) {
    const n = steps || 26, pts = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return pts;
  }
  function rect(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]; }
  function poly(pts) { return pts; }

  const SKETCHES = {
    'شمس': [poly(circle(0.5, 0.45, 0.16)), poly(line(0.5, 0.14, 0.5, 0.05)), poly(line(0.5, 0.76, 0.5, 0.86)),
      poly(line(0.2, 0.45, 0.1, 0.45)), poly(line(0.8, 0.45, 0.9, 0.45)),
      poly(line(0.28, 0.23, 0.21, 0.16)), poly(line(0.72, 0.23, 0.79, 0.16)),
      poly(line(0.28, 0.67, 0.21, 0.74)), poly(line(0.72, 0.67, 0.79, 0.74))],
    'قمر': [poly(circle(0.52, 0.5, 0.26)), poly(circle(0.62, 0.42, 0.22)), poly(line(0.2, 0.2, 0.14, 0.14)), poly(line(0.16, 0.6, 0.09, 0.62))],
    'بيت': [poly(rect(0.24, 0.46, 0.52, 0.4)), poly([[0.16, 0.46], [0.5, 0.18], [0.84, 0.46]]),
      poly(rect(0.44, 0.62, 0.14, 0.24)), poly(rect(0.62, 0.55, 0.1, 0.1))],
    'شجره': [poly(rect(0.46, 0.6, 0.09, 0.3)), poly(circle(0.5, 0.44, 0.24)), poly(circle(0.32, 0.5, 0.14)), poly(circle(0.68, 0.5, 0.14))],
    'سمكه': [poly(circle(0.44, 0.5, 0.2, 22)), poly([[0.62, 0.5], [0.82, 0.34], [0.82, 0.66], [0.62, 0.5]]),
      poly(circle(0.38, 0.44, 0.03, 8)), poly(line(0.44, 0.32, 0.5, 0.4))],
    'عربيه': [poly(rect(0.16, 0.52, 0.68, 0.16)), poly([[0.28, 0.52], [0.38, 0.36], [0.64, 0.36], [0.74, 0.52]]),
      poly(circle(0.32, 0.7, 0.07, 14)), poly(circle(0.68, 0.7, 0.07, 14))],
    'كوب': [poly([[0.32, 0.36], [0.36, 0.78], [0.64, 0.78], [0.68, 0.36], [0.32, 0.36]]),
      poly([[0.68, 0.46], [0.8, 0.5], [0.8, 0.62], [0.68, 0.66]]), poly(line(0.4, 0.26, 0.42, 0.34))],
    'نجمه': [poly([[0.5, 0.14], [0.6, 0.4], [0.88, 0.42], [0.66, 0.58], [0.74, 0.84], [0.5, 0.68], [0.26, 0.84], [0.34, 0.58], [0.12, 0.42], [0.4, 0.4], [0.5, 0.14]])],
    'قلب': [poly([[0.5, 0.78], [0.22, 0.5], [0.22, 0.32], [0.36, 0.24], [0.5, 0.34], [0.64, 0.24], [0.78, 0.32], [0.78, 0.5], [0.5, 0.78]])],
    'تفاحه': [poly(circle(0.5, 0.56, 0.24)), poly(line(0.5, 0.32, 0.5, 0.2)), poly([[0.5, 0.24], [0.62, 0.16], [0.66, 0.24], [0.54, 0.28]])],
    'كتاب': [poly([[0.2, 0.3], [0.5, 0.36], [0.5, 0.76], [0.2, 0.7], [0.2, 0.3]]),
      poly([[0.5, 0.36], [0.8, 0.3], [0.8, 0.7], [0.5, 0.76]]), poly(line(0.26, 0.42, 0.44, 0.46)), poly(line(0.56, 0.46, 0.74, 0.42))],
    'مفتاح': [poly(circle(0.32, 0.5, 0.12, 16)), poly(line(0.44, 0.5, 0.84, 0.5)),
      poly(line(0.72, 0.5, 0.72, 0.62)), poly(line(0.62, 0.5, 0.62, 0.6))],
    'ساعه': [poly(circle(0.5, 0.5, 0.3, 30)), poly(line(0.5, 0.5, 0.5, 0.3)), poly(line(0.5, 0.5, 0.66, 0.58))],
    'شمسيه': [poly([[0.5, 0.14], [0.22, 0.46], [0.78, 0.46], [0.5, 0.14]]), poly(line(0.5, 0.46, 0.5, 0.82)),
      poly([[0.5, 0.82], [0.42, 0.9], [0.5, 0.9]]), poly(line(0.5, 0.14, 0.5, 0.04))],
    'ورده': [poly(circle(0.5, 0.42, 0.1, 16)), poly(circle(0.5, 0.42, 0.18, 18)), poly(line(0.5, 0.6, 0.5, 0.86)),
      poly([[0.5, 0.7], [0.66, 0.66], [0.6, 0.78], [0.5, 0.74]])],
    'سحابه': [poly(circle(0.36, 0.5, 0.14)), poly(circle(0.52, 0.44, 0.18)), poly(circle(0.68, 0.52, 0.13)),
      poly(line(0.3, 0.66, 0.72, 0.66)), poly(line(0.4, 0.76, 0.38, 0.86)), poly(line(0.58, 0.76, 0.56, 0.86))],
    'قلم': [poly([[0.28, 0.76], [0.6, 0.2], [0.72, 0.28], [0.4, 0.84], [0.28, 0.76]]),
      poly(line(0.28, 0.76, 0.34, 0.7)), poly([[0.6, 0.2], [0.66, 0.12], [0.78, 0.2], [0.72, 0.28]])],
    'جبل': [poly([[0.1, 0.78], [0.38, 0.28], [0.56, 0.58], [0.7, 0.42], [0.92, 0.78], [0.1, 0.78]]),
      poly(line(0.3, 0.44, 0.46, 0.44))],
    'مدرسه': [poly(rect(0.2, 0.42, 0.6, 0.42)), poly([[0.16, 0.42], [0.5, 0.22], [0.84, 0.42]]),
      poly(rect(0.44, 0.62, 0.12, 0.22)), poly(rect(0.26, 0.5, 0.1, 0.1)), poly(rect(0.64, 0.5, 0.1, 0.1))],
  };

  const DRAWABLE = Object.keys(SKETCHES);

  function sketchFor(word) { return SKETCHES[word] || null; }

  // رسمة الخصم كخطوط جاهزة: كل خط { w (سُمك), pts }. الإحداثيات 0..1.
  function aiSketchStrokes(word, rng) {
    const s = SKETCHES[word];
    if (!s) return null;
    return s.map((pts, i) => ({ w: i === 0 ? 5 : 4, pts: pts.map(p => [p[0], p[1]]) }));
  }

  function drawableChoices(count, rng) {
    return shuffle(DRAWABLE, rng).slice(0, Math.max(1, count || 3));
  }

  return {
    WORDS, BY_WORD, DRAWABLE, LEVELS, SCORE,
    norm, bare, isCorrect, inBank,
    wordChoices, drawableChoices, shuffle,
    maxHints, revealNext, maskWord, closeness, isClose, lev,
    guesserPoints, drawerPoints,
    candidatesFor, aiGuessPlan, aiSketchStrokes, sketchFor,
  };
});
