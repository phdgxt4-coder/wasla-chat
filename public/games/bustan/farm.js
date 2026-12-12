// المزرعة السعيدة — شاشة اللعبة. عربي الأول، RTL، وبتتلعب بإيد واحدة على الموبايل.
// My Farm: the game screen. Arabic first, RTL, one-hand mobile controls.
// كل رقم في الواجهة جاي من السيرفر (الكتالوج + الحالة)؛ الشاشة مابتعرفش سعر ولا محصول من نفسها.
(function () {
  'use strict';
  if (window.WaslaBustan) return;

  const TXT = {
    title: 'المزرعة السعيدة', sub: 'مزرعتك بتكبر كل يوم — ازرع، اسقي، احصد، وبيع',
    farm: 'مزرعتي', shop: 'الدكان', market: 'السوق', visit: 'زيارة صاحبك', challenge: 'التحدي',
    board: 'أحسن اللاعبين', boardMe: 'رصيدك', boardEmpty: 'مفيش حد لعب لسه — كن الأول',
    coins: 'عملة', level: 'المستوى', xp: 'نقطة', storage: 'المخزن',
    plant: 'ازرع', water: 'اسقي', harvest: 'احصد', sell: 'بيع', buy: 'اشتري',
    empty: 'فاضية', growing: 'بتنمو', ripe: 'ناضجة', watered: 'مسقية',
    noSeeds: 'مفيش بذور من النوع ده', pickCrop: 'اختار محصول', close: 'قفل', back: 'رجوع',
    waterAll: 'اسقي الكل', harvestAll: 'احصد الكل', plantAll: 'ازرع الكل',
    tutorial: 'التعليم', skip: 'تخطي', next: 'التالي', done: 'خلص',
    absent: 'وانت غايب', visits: 'اللي ساعدوك', visitsOpen: 'الزيارات مفتوحة', visitsClosed: 'المزرعة مقفولة للزيارات',
    helpOne: 'ساعد مرة واحدة في اليوم', helped: 'ساعدته النهاردة', waterTile: 'اسقي البلاطة',
    friendsOnly: 'الزيارة لأصحابك بس (متابعة متبادلة)',
    hostName: 'اسم صاحبك', openVisit: 'افتح الزيارة',
    challengeTitle: 'التحدي — ٣ دقايق', create: 'اعمل غرفة', join: 'انضم بكود', code: 'الكود',
    ready: 'جاهز', notReady: 'مش جاهز', start: 'ابدأ', hostOnly: 'صاحب الغرفة بس اللي يبدأ',
    needPlayers: 'محتاجين لاعبين اتنين', waiting: 'ده كود الغرفة — ابعته لصاحبك',
    orders: 'الطلبات', score: 'النقط', time: 'الوقت', you: 'انت', them: 'الخصم',
    win: 'كسبت!', lose: 'خسرت', draw: 'تعادل', again: 'العب تاني', menu: 'القائمة',
    claim: 'استلم المكافأة', claimed: 'استلمتها', reward: 'مكافأتك',
    recovering: 'بنحاول نرجّع مزرعتك', update: 'حدّث التطبيق', paused: 'المصاري متوقفة مؤقتًا',
    offline: 'النت قطع، بنحاول تاني', loadFail: 'المزرعة مش راضية تفتح، جرّب تاني',
    notEnough: 'مفيش فلوس كفاية', locked: 'المستوى لسه مش كفاية', full: 'المخزن مليان',
    busy: 'استنى شوية', retry: 'جرّب تاني', loading: 'بتحمّل…',
  };

  const S = {
    open: false, screen: 'menu', farm: null, catalog: null, visits: [], meta: null,
    sel: [], crop: '', busy: false, toastT: 0, offset: 0, tut: 0, lastState: 0,
    visit: null, ch: null, ws: null, match: null, tick: 0, pending: {},
    sound: true,
  };
  try { S.sound = localStorage.getItem('wasla.farm.sound') !== 'off'; } catch (e) { S.sound = true; }
  let ac = null;

  function el(tag, attrs, kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'class') e.className = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    if (kids) for (const k of [].concat(kids)) if (k) e.appendChild(k);
    return e;
  }
  // كل نص جاي من مستخدم (اسم، كود، رقم) بيتحط في <bdi> معزول، والكود والأرقام LTR.
  function bdi(text, cls) { return el('bdi', { dir: 'auto', class: cls || 'bt-iso', text: String(text == null ? '' : text) }); }
  function ltr(text, cls) { return el('bdi', { dir: 'ltr', class: (cls || '') + ' bt-ltr', text: String(text == null ? '' : text) }); }
  function num(n) { return ltr(n, 'bt-num'); }

  function beep(freq, ms, type) {
    if (!S.sound) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = 0.05; o.connect(g); g.connect(ac.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (ms || 110) / 1000);
      o.stop(ac.currentTime + (ms || 110) / 1000 + 0.02);
    } catch (e) { /* ignore */ }
  }
  function buzz(ms) { try { if (navigator.vibrate && S.sound) navigator.vibrate(ms || 10); } catch (e) { /* ignore */ } }
  // قرار عمرو: مفيش نغمة على زرع أو سقي أو شراء أو خطأ. صوت واحد بس، عند الحصاد، وملف مسجل مش توليد.
  // ملف صوت صاحب المشروع، بره مجلد voice لأن ده مسؤولية وكيل الشكل.
  const HARVEST_SRC = '/games/bustan/harvest.mp3';
  let harvestAudio = null, harvestAt = 0;
  function playHarvest() {
    if (!S.sound) return;
    const now = Date.now();
    if (now - harvestAt < 8000) return; // مرة واحدة في الجولة: الحصاد الجماعي بييجي ضربات ورا بعض
    harvestAt = now;
    try {
      if (!harvestAudio) { harvestAudio = new Audio(HARVEST_SRC); harvestAudio.preload = 'auto'; }
      harvestAudio.currentTime = 0;
      const p = harvestAudio.play();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* الملف لسه ماوصلش: بنكمل بدون صوت */ }
  }
  function cue(kind) { if (kind === 'harvest') playHarvest(); }
  function toggleSound() {
    S.sound = !S.sound;
    try { localStorage.setItem('wasla.farm.sound', S.sound ? 'on' : 'off'); } catch (e) { /* ignore */ }
    const b = document.getElementById('btSnd');
    if (b) b.innerHTML = SPK(S.sound);
    /* مفيش نغمة على زرار الكتم */
  }
  const SPK = (on) => on
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';

  function toast(msg) {
    let t = document.getElementById('btToast');
    if (!t) { t = el('div', { id: 'btToast', class: 'bt-toast' }); (document.getElementById('btRoot') || document.body).appendChild(t); }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(S.toastT);
    S.toastT = setTimeout(() => t.classList.remove('on'), 2600);
  }

  const ERR = {
    not_signed_in: 'لازم تدخل الأول', rate_limited: 'استنى شوية وجرّب تاني',
    op_id_required: 'حصلت مشكلة في الطلب، جرّب تاني', op_id_conflict: 'الطلب ده اتنفذ قبل كده',
    farm_moved: 'المزرعة اتغيّرت، بنحدّث', tile_busy: 'البلاطة مشغولة', tile_empty: 'البلاطة فاضية',
    tile_growing: 'لسه بتنمو', tile_ripe: 'ناضجة خلاص', already_watered: 'اتسقت قبل كده',
    no_seeds: TXT.noSeeds, not_enough_coins: TXT.notEnough, not_enough: 'مفيش كمية كفاية',
    crop_locked: TXT.locked, level_locked: TXT.locked, max_tier: 'وصلت لآخر ترقية', max_land: 'وصلت لآخر توسيع',
    wrong_step: 'الخطوة مش في مكانها', bad_crop: 'المحصول مش موجود', bad_item: 'الصنف مش موجود',
    bad_tile: 'البلاطة مش موجودة', visit_friends_only: TXT.friendsOnly, visit_closed: 'المزرعة مقصودة بالزيارات',
    visit_blocked: 'مش مسموح بالزيارة', VISIT_TILE_EMPTY: 'البلاطة فاضية', VISIT_TILE_RIPE: 'ناضجة خلاص',
    VISIT_ALREADY_WATERED: 'ساعدته النهاردة خلاص', farm_recovering: TXT.recovering,
    farm_ledger_review: TXT.paused, update_required: TXT.update, no_room: 'مفيش غرفة بالكود ده',
    room_full: 'الغرفة مليانة', host_only: TXT.hostOnly, need_ready: 'خلي الاتنين جاهزين',
    no_match: 'الماتش خلص', match_over: 'الماتش خلص', no_user: 'مفيش حد بالاسم ده',
    self_visit: 'دي مزرعتك', farm_unavailable: 'مزرعته محتاجة مراجعة دلوقتي',
  };
  function say(code, fallback) { return ERR[code] || fallback || TXT.loadFail; }

  async function api(method, path, body) {
    const init = { method, credentials: 'same-origin', headers: {} };
    if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
    const r = await fetch('/api/games/bustan' + path, init);
    let data = null;
    try { data = await r.json(); } catch (e) { /* مفيش جسم */ }
    if (!r.ok) { const e = new Error((data && data.error) || 'http'); e.status = r.status; e.data = data || {}; throw e; }
    return data || {};
  }

  function newOp() {
    try { if (crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, ''); } catch (e) { /* ignore */ }
    let s = ''; for (let i = 0; i < 24; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)];
    return s;
  }
  function opKey(action) { return 'bustan.op.' + action; }
  // المفتاح بيتكتب قبل أول إرسال، وبيتشال بس لما الرد يبقى نهائي (٢٠٠ أو ٤xx غير ٤٢٩).
  async function act(action, path, body, tries) {
    const k = opKey(action);
    let op = null;
    try { op = localStorage.getItem(k); } catch (e) { /* ignore */ }
    if (!op) { op = newOp(); try { localStorage.setItem(k, op); } catch (e) { /* ignore */ } }
    const payload = Object.assign({}, body, { op_id: op });
    let attempt = 0;
    const max = tries || 3;
    for (;;) {
      try {
        const out = await api('POST', path, payload);
        try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
        if (out && out.farm) S.farm = out.farm;
        return out;
      } catch (e) {
        attempt++;
        const code = (e.data && e.data.error) || e.message;
        if (e.status === 429 || !e.status || e.status >= 500) {
          if (attempt < max) { await sleep(400 * attempt); continue; }
          throw e;
        }
        try { localStorage.removeItem(k); } catch (err) { /* ignore */ }
        if (e.status === 409 && e.data && e.data.farm) S.farm = e.data.farm;
        throw e;
      }
    }
  }
  function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

  // ---------- التنسيق ----------
  const CSS = `
#btRoot{position:fixed;inset:0;z-index:130;display:flex;flex-direction:column;direction:rtl;
 background:radial-gradient(120% 80% at 50% 0%,#1d3524,#12241a 55%,#0b1710);color:#f2f7ee;
 font-family:system-ui,"Segoe UI",Tahoma,sans-serif;overflow:hidden}
#btRoot *{box-sizing:border-box}
.bt-top{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #2c4636;background:#14251b}
.bt-title{font-weight:700;font-size:17px;margin-inline-end:auto}
.bt-x{width:40px;height:40px;border-radius:13px;border:1px solid #35563f;background:#1b3125;color:#eaf4e6;font-size:18px}
.bt-body{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:12px 12px 90px}
.bt-hud{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.bt-chip{display:flex;align-items:center;gap:6px;background:#1a2f22;border:1px solid #2f4a38;border-radius:12px;padding:6px 10px;font-size:13px}
.bt-chip b{font-weight:700}
.bt-bar{height:7px;border-radius:6px;background:#22392b;overflow:hidden;margin-top:6px}
.bt-bar i{display:block;height:100%;background:linear-gradient(90deg,#7ed957,#b7f07a)}
.bt-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.bt-grid.g16{grid-template-columns:repeat(4,1fr)}
.bt-grid.g25{grid-template-columns:repeat(5,1fr)}
.bt-tile{position:relative;aspect-ratio:1/1;min-height:64px;border-radius:14px;border:1px solid #33513d;
 background:linear-gradient(180deg,#2c4a33,#1f3626);display:flex;flex-direction:column;align-items:center;justify-content:center;
 gap:2px;color:#eaf4e6;font-size:12px;padding:4px;overflow:hidden}
.bt-tile.empty{background:repeating-linear-gradient(45deg,#233a29,#233a29 8px,#26402d 8px,#26402d 16px)}
.bt-tile.ripe{border-color:#c8f08a;box-shadow:0 0 0 2px rgba(200,240,138,.25) inset}
.bt-tile.sel{border-color:#ffe9a8;box-shadow:0 0 0 2px #ffe9a8 inset}
.bt-art{width:26px;height:26px;border-radius:50%;background:radial-gradient(circle at 50% 60%,#7ec850 0 34%,#3f7a2a 35% 100%);box-shadow:inset 0 -2px 0 rgba(0,0,0,.25);position:relative}
.bt-art::before,.bt-art::after{content:'';position:absolute;top:-7px;width:11px;height:13px;border-radius:60% 60% 40% 40%;background:#8fd85f}
.bt-art::before{inset-inline-start:2px;transform:rotate(-18deg)}
.bt-art::after{inset-inline-end:2px;transform:rotate(18deg)}
.bt-art.ripe{background:radial-gradient(circle at 50% 60%,#f2cf5c 0 40%,#b98d1e 41% 100%)}
.bt-art.ripe::before,.bt-art.ripe::after{background:#e7d24a;top:-4px}
.bt-art.wet{box-shadow:inset 0 -2px 0 rgba(0,0,0,.25),0 0 0 3px rgba(90,180,255,.35)}
.bt-tile .bt-t{font-size:10px;opacity:.85}
.bt-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.bt-btn{flex:1 1 auto;min-height:52px;border-radius:18px;border:1px solid #3a6247;background:#1f3a29;color:#f2f7ee;
 font-size:15px;font-weight:600;padding:10px 14px;display:flex;align-items:center;justify-content:center;gap:8px}
.bt-btn.primary{background:linear-gradient(180deg,#79c94a,#4f9a2f);border-color:#8fdc5e;color:#0c1a0f}
.bt-btn.gold{background:linear-gradient(180deg,#f0c85a,#c69a2c);border-color:#ffe9a8;color:#2a1f08}
.bt-btn:disabled{opacity:.45}
.bt-card{background:#16281d;border:1px solid #2c4636;border-radius:18px;padding:14px;margin-bottom:12px}
.bt-card h3{margin:0 0 8px;font-size:15px}
.bt-list{display:flex;flex-direction:column;gap:8px}
.bt-item{display:flex;align-items:center;gap:10px;background:#1a2f22;border:1px solid #2f4a38;border-radius:12px;padding:8px 10px}
.bt-item .bt-grow{flex:1;min-width:0}
.bt-item .bt-name{font-size:14px;font-weight:600}
.bt-item .bt-sub{font-size:12px;opacity:.75}
.bt-pill{border-radius:999px;padding:4px 10px;font-size:12px;background:#2a4433;border:1px solid #3a6247}
.bt-toast{position:absolute;inset-inline:16px;bottom:22px;background:#0f1f16;border:1px solid #3a6247;color:#f2f7ee;
 border-radius:14px;padding:12px 14px;font-size:14px;opacity:0;transform:translateY(10px);transition:.2s;pointer-events:none;text-align:center}
.bt-toast.on{opacity:1;transform:none}
.bt-ltr,.bt-num{direction:ltr;unicode-bidi:isolate;display:inline-block}
.bt-iso{unicode-bidi:isolate}
.bt-code{font-size:30px;letter-spacing:6px;font-weight:800;direction:ltr;unicode-bidi:isolate;text-align:center;
 background:#0f1f16;border:1px dashed #4c7a5c;border-radius:14px;padding:10px}
.bt-seg{display:flex;gap:6px;flex-wrap:wrap}
.bt-seg button{flex:1 1 30%;min-height:44px;border-radius:12px;border:1px solid #3a6247;background:#1a2f22;color:#eaf4e6;font-size:14px}
.bt-seg button.on{background:#2f5a3d;border-color:#8fdc5e}
.bt-msg{background:#241a12;border:1px solid #6b4a24;border-radius:14px;padding:14px;margin-bottom:10px}
.bt-msg h3{margin:0 0 6px;font-size:16px}
.bt-msg p{margin:0;font-size:13px;opacity:.85;line-height:1.6}
.bt-sep{height:1px;background:#2c4636;margin:12px 0}
.bt-sheet{position:absolute;inset-inline:0;bottom:0;background:#14251b;border-top:1px solid #3a6247;
 border-radius:18px 18px 0 0;padding:14px 14px calc(14px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:8px}
@media (min-width:760px){#btRoot .bt-body{max-width:720px;margin:0 auto;width:100%}.bt-grid.g16{grid-template-columns:repeat(4,1fr)}}
@media (max-width:359px){.bt-tile{min-height:56px;font-size:11px}.bt-tile .bt-emo{font-size:20px}}
`;

  function mount() {
    if (document.getElementById('btRoot')) return document.getElementById('btRoot');
    const st = el('style', { id: 'btCss' });
    st.textContent = CSS;
    document.head.appendChild(st);
    const root = el('div', { id: 'btRoot' });
    document.body.appendChild(root);
    return root;
  }
  function clear(root) { root.replaceChildren(); }

  function header(root, title, opts) {
    const o = opts || {};
    // ترتيب ثابت في كل الألعاب: الكتم في أقصى اليمين، وبعده العنوان، والقفل في أقصى الشمال
    // الكتم في نفس الركن في كل الألعاب: أقصى الشمال، وجنبه زرار القفل/الرجوع
    const bar = el('div', { class: 'bt-top' }, [
      o.back ? el('button', { class: 'bt-x', type: 'button', 'aria-label': TXT.back, text: '‹', onclick: o.back }) : null,
      el('div', { class: 'bt-title', text: title }),
      el('button', { class: 'bt-x', type: 'button', 'aria-label': TXT.close, text: '✕', onclick: close }),
      el('button', { class: 'bt-x', type: 'button', id: 'btSnd', 'aria-label': 'الصوت', html: SPK(S.sound), onclick: toggleSound }),
    ]);
    root.appendChild(bar);
  }

  function close() {
    S.open = false;
    try { if (S.ws) S.ws.close(); } catch (e) { /* ignore */ }
    S.ws = null; S.match = null; clearInterval(S.tick);
    const r = document.getElementById('btRoot');
    if (r) r.remove();
  }
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.open) close(); });

  // ---------- الحالة ----------
  async function loadState() {
    const st = await api('GET', '/state');
    S.meta = st;
    S.catalog = st.catalog;
    S.farm = st.farm;
    S.visits = st.visits || [];
    S.offset = st.serverNow ? st.serverNow - Date.now() : 0;
    S.lastState = Date.now();
    return st;
  }
  function cropOf(id) { return (S.catalog && S.catalog.crops.find((c) => c.id === id)) || null; }
  function itemOf(id) { return (S.catalog && S.catalog.items.find((i) => i.id === id)) || null; }
  function nowMs() { return Date.now() + S.offset; }
  function isRipe(t) { return t.readyAt != null && nowMs() >= t.readyAt; }
  function left(ms) {
    if (ms <= 0) return '0:00';
    const s = Math.ceil(ms / 1000);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
  }

  // ---------- الشاشات ----------
  function render() {
    const root = mount();
    clear(root);
    if (S.screen === 'farm') return screenFarm(root);
    if (S.screen === 'shop') return screenShop(root);
    if (S.screen === 'market') return screenMarket(root);
    if (S.screen === 'visit') return screenVisit(root);
    if (S.screen === 'challenge') return screenChallenge(root);
    if (S.screen === 'board') return screenBoard(root);
    return screenMenu(root);
  }

  function recoveryCard() {
    const m = S.meta || {};
    if (m.verdict === 'quarantined') return el('div', { class: 'bt-msg' }, [el('h3', { text: TXT.recovering }), el('p', { text: m.messageSub || '' })]) ;
    if (m.verdict === 'unreadable') return el('div', { class: 'bt-msg' }, [el('h3', { text: TXT.update }), el('p', { text: m.messageSub || '' })]) ;
    return null;
  }

  function hud(farm) {
    const pct = farm.nextXp ? Math.min(100, Math.round(((farm.xp - farm.levelXp) / Math.max(1, farm.nextXp - farm.levelXp)) * 100)) : 100;
    return el('div', { class: 'bt-hud' }, [
      el('span', { class: 'bt-chip' }, [el('b', { text: TXT.coins }), num(farm.coins)]),
      el('span', { class: 'bt-chip' }, [el('b', { text: TXT.level }), num(farm.level), el('span', { class: 'bt-sub', text: '·' }), num(farm.xp), el('span', { text: TXT.xp })]),
      el('span', { class: 'bt-chip' }, [el('b', { text: TXT.storage }), num(farm.storageUsed + '/' + farm.storageCap)]),
      el('div', { class: 'bt-bar', style: 'flex:1 1 100%' }, [el('i', { style: 'width:' + pct + '%' })]),
    ]);
  }

  function tileEl(t, farm) {
    const c = t.c ? cropOf(t.c) : null;
    const ripe = t.c && isRipe(t);
    const cls = 'bt-tile' + (t.c ? (ripe ? ' ripe' : '') : ' empty') + (S.sel.indexOf(t.i) >= 0 ? ' sel' : '');
    const kids = [];
    if (t.c) {
      kids.push(el('span', { class: 'bt-art' + (ripe ? ' ripe' : '') + (t.w ? ' wet' : '') }));
      kids.push(el('span', { class: 'bt-t', text: c ? c.ar : '' }));
      kids.push(el('span', { class: 'bt-t' }, [t.w ? el('span', { text: '💧 ' }) : null, ltr(ripe ? TXT.ripe : left(t.readyAt - nowMs()))]));
    } else {
      kids.push(el('span', { class: 'bt-t', text: TXT.empty }));
    }
    return el('button', { class: cls, type: 'button', 'aria-label': (c ? c.ar : TXT.empty) + ' ' + (t.i + 1), onclick: () => pickTile(t) }, kids);
  }

  function pickTile(t) {
    const i = S.sel.indexOf(t.i);
    if (i >= 0) S.sel.splice(i, 1); else S.sel.push(t.i);
    render();
  }

  function screenMenu(root) {
    header(root, TXT.title);
    const body = el('div', { class: 'bt-body' });
    root.appendChild(body);
    body.appendChild(el('div', { class: 'bt-card' }, [
      el('h3', { text: TXT.sub }),
      S.farm ? hud(S.farm) : el('p', { text: TXT.loading }),
    ]));
    const rec = recoveryCard();
    if (rec) body.appendChild(rec);
    const go = (s) => () => { S.screen = s; S.sel = []; render(); };
    body.appendChild(el('div', { class: 'bt-row' }, [
      el('button', { class: 'bt-btn primary', type: 'button', text: TXT.farm, onclick: go('farm') }),
      el('button', { class: 'bt-btn', type: 'button', text: TXT.shop, onclick: go('shop') }),
    ]));
    body.appendChild(el('div', { class: 'bt-row' }, [
      el('button', { class: 'bt-btn', type: 'button', text: TXT.market, onclick: go('market') }),
      el('button', { class: 'bt-btn', type: 'button', text: TXT.visit, onclick: go('visit') }),
    ]));
    body.appendChild(el('div', { class: 'bt-row' }, [
      el('button', { class: 'bt-btn gold', type: 'button', text: TXT.challenge, onclick: go('challenge') }),
      el('button', { class: 'bt-btn', type: 'button', text: TXT.board, onclick: go('board') }),
    ]));
    if (S.visits.length) {
      body.appendChild(el('div', { class: 'bt-card' }, [el('h3', { text: TXT.visits }), el('div', { class: 'bt-list' }, S.visits.map((v) => el('div', { class: 'bt-item' }, [
        el('span', { class: 'bt-grow' }, [el('div', { class: 'bt-name' }, [bdi(v.name), el('span', { text: ' ' }), el('span', { class: 'bt-sub', text: v.cropAr ? 'سقى ' + v.cropAr : 'ساعدك' })])]),
        ltr(left(Math.max(0, 0)) === '0:00' ? '' : '', 'bt-sub'),
      ])))]));
    }
  }

  // السطور من غير نقطة في الآخر، وعليها علامة RTL من الطرفين عشان النقطة ماتقفزش لأول السطر
  const TUT = {
    0: 'أهلًا في المزرعة السعيدة! دي مزرعتك، ٩ بلاطات',
    1: 'دوس على بلاطة فاضية عشان تحضّرها للزرع',
    2: 'دوس «ازرع» واختار قمح — التعليم بيرزع في بلاطة ١',
    3: 'استنى ٢٠ ثانية لحد ما القمح ينضج',
    4: 'دوس «احصد» على البلاطة الناضجة',
    5: 'روح السوق وبيع القمح اللي في المخزن',
    6: 'روح الدكان واشتري بذور عشان تكمّل',
    7: 'اسقي بلاطة وهي بتنمو، عشان تزوّد المحصول',
    8: '',
  };

  function tutorialCard() {
    const f = S.farm;
    if (!f || f.tutorialStep >= 8) return null;
    const step = f.tutorialStep;
    return el('div', { class: 'bt-msg' }, [
      el('h3', { text: TXT.tutorial + ' ' + (step + 1) + '/8' }),
      el('p', { dir: 'rtl', text: TUT[step] ? '\u200f' + TUT[step] + '\u200f' : '', style: 'unicode-bidi:plaintext;text-align:start' }),
      el('div', { class: 'bt-row' }, [
        el('button', { class: 'bt-btn', type: 'button', text: TXT.skip, onclick: async () => { try { await doTutorial(8); } catch (e) { toast(say(errCode(e))); } } }),
        step === 0 || step === 1 || step === 2 ? el('button', { class: 'bt-btn primary', type: 'button', text: TXT.next, onclick: async () => { try { await doTutorial(step + 1); } catch (e) { toast(say(errCode(e))); } } }) : null,
      ]),
    ]);
  }
  function errCode(e) { return (e && e.data && e.data.error) || (e && e.message) || ''; }
  async function doTutorial(step) {
    const out = await act('tutorial', '/tutorial', { step, revision: S.farm.revision });
    S.farm = out.farm; render();
  }

  function screenFarm(root) {
    header(root, TXT.farm, { back: () => { S.screen = 'menu'; S.sel = []; render(); } });
    const body = el('div', { class: 'bt-body' });
    root.appendChild(body);
    if (!S.farm) { body.appendChild(el('p', { text: TXT.loading })); return; }
    const f = S.farm;
    body.appendChild(hud(f));
    const tut = tutorialCard(); if (tut) body.appendChild(tut);
    const ripe = f.tiles.filter((t) => t.c && isRipe(t)).length;
    if (ripe) body.appendChild(el('div', { class: 'bt-msg' }, [el('h3', { text: TXT.absent }), el('p', { text: ripe + ' محصولات نضجت ومستنية الحصاد' })]));
    const g = el('div', { class: 'bt-grid' + (f.tilesUnlocked >= 25 ? ' g25' : f.tilesUnlocked >= 16 ? ' g16' : '') });
    for (const t of f.tiles) g.appendChild(tileEl(t, f));
    body.appendChild(g);
    const selTiles = f.tiles.filter((t) => S.sel.indexOf(t.i) >= 0);
    const ripeSel = selTiles.filter((t) => t.c && isRipe(t));
    const growSel = selTiles.filter((t) => t.c && !isRipe(t) && t.w == null);
    const emptySel = selTiles.filter((t) => !t.c);
    if (S.sel.length) {
      const sheet = el('div', { class: 'bt-sheet' });
      sheet.appendChild(el('div', { class: 'bt-sub', text: 'اختارت ' + S.sel.length + ' بلاطة' }));
      if (ripeSel.length) sheet.appendChild(el('button', { class: 'bt-btn primary', type: 'button', text: TXT.harvestAll + ' (' + ripeSel.length + ')', onclick: () => run(() => harvest(ripeSel)) }));
      if (growSel.length) sheet.appendChild(el('button', { class: 'bt-btn', type: 'button', text: TXT.waterAll + ' (' + growSel.length + ')', onclick: () => run(() => water(growSel)) }));
      if (emptySel.length) sheet.appendChild(el('button', { class: 'bt-btn', type: 'button', text: TXT.plant, onclick: () => cropPicker(emptySel) }));
      root.appendChild(sheet);
    }
    body.appendChild(el('div', { class: 'bt-row' }, [
      el('button', { class: 'bt-btn', type: 'button', text: TXT.visitsOpen + ': ' + (f.visitsOpen ? '✓' : '✕'), onclick: () => run(async () => { await act('visits_open', '/visits', { open: !f.visitsOpen, revision: f.revision }); render(); }) }),
    ]));
  }

  function run(fn) {
    if (S.busy) return;
    S.busy = true;
    Promise.resolve().then(fn).catch((e) => toast(say(errCode(e)))).finally(() => { S.busy = false; S.sel = []; render(); });
  }

  async function water(tiles) {
    const out = await act('water', '/water', { tiles: tiles.map((t) => t.i), revision: S.farm.revision });
    S.farm = out.farm;
    cue('water');
    toast('اتسقت ' + out.watered + ' بلاطة');
  }
  async function harvest(tiles) {
    const out = await act('harvest', '/harvest', { tiles: tiles.map((t) => t.i), revision: S.farm.revision });
    S.farm = out.farm;
    cue('harvest');
    toast('+' + out.coins + ' ' + TXT.coins);
  }

  function cropPicker(tiles) {
    const f = S.farm;
    const list = S.catalog.crops.filter((c) => c.buyable);
    const box = el('div', { class: 'bt-sheet' }, [el('div', { class: 'bt-sub', text: TXT.pickCrop })]);
    for (const c of list) {
      const seeds = f.inventory[c.seed] || 0;
      box.appendChild(el('button', { class: 'bt-btn' + (seeds ? '' : ''), type: 'button', disabled: seeds ? null : 'disabled', onclick: async () => {
        try {
          const out = await act('plant', '/plant', { tiles: tiles.map((t) => t.i), crop: c.id, revision: S.farm.revision });
          S.farm = out.farm; cue('plant'); toast('زرعت ' + out.planted + ' ' + c.ar);
        } catch (e) { toast(say(errCode(e))); }
        S.sel = []; render();
      } }, [el('span', { text: c.ar }), el('span', { class: 'bt-sub' }, [num(seeds), el('span', { text: ' بذرة' })])]));
    }
    box.appendChild(el('button', { class: 'bt-btn', type: 'button', text: TXT.close, onclick: () => { S.sel = []; render(); } }));
    const r = document.getElementById('btRoot');
    const old = r.querySelector('.bt-sheet'); if (old) old.remove();
    r.appendChild(box);
  }

  function screenShop(root) {
    header(root, TXT.shop, { back: () => { S.screen = 'menu'; render(); } });
    const body = el('div', { class: 'bt-body' });
    root.appendChild(body);
    if (!S.farm) return;
    const f = S.farm;
    body.appendChild(hud(f));
    const seeds = el('div', { class: 'bt-card' }, [el('h3', { text: 'بذور' })]);
    const list = el('div', { class: 'bt-list' });
    for (const c of S.catalog.crops.filter((x) => x.buyable)) {
      const locked = f.level < c.level;
      list.appendChild(el('div', { class: 'bt-item' }, [
        el('div', { class: 'bt-grow' }, [el('div', { class: 'bt-name', text: c.ar }), el('div', { class: 'bt-sub' }, [num(c.seedPrice), el('span', { text: ' ' + TXT.coins + ' · بينضج في ' + Math.round(c.growMs / 1000) + ' ث' }), locked ? el('span', { text: ' · مستوى ' + c.level }) : null])]),
        el('button', { class: 'bt-btn', type: 'button', text: TXT.buy, disabled: locked ? 'disabled' : null, onclick: () => run(async () => { const out = await act('buy_seeds', '/buy-seeds', { crop: c.id, qty: 1, revision: S.farm.revision }); S.farm = out.farm; cue('buy'); toast('اشتريت ' + c.ar); }) }),
      ]));
    }
    seeds.appendChild(list); body.appendChild(seeds);
    const ups = el('div', { class: 'bt-card' }, [el('h3', { text: 'تطوير' })]);
    const ul = el('div', { class: 'bt-list' });
    for (const u of S.catalog.upgrades) {
      const tier = f.upgrades[u.id] || 0;
      const next = tier + 1;
      const max = next > u.max;
      const cost = max ? 0 : u.costs[next - 1];
      ul.appendChild(el('div', { class: 'bt-item' }, [
        el('div', { class: 'bt-grow' }, [el('div', { class: 'bt-name', text: u.ar + ' ' + tier + '/' + u.max }), el('div', { class: 'bt-sub', text: max ? 'وصلت لآخر ترقية' : cost + ' ' + TXT.coins })]),
        el('button', { class: 'bt-btn', type: 'button', text: max ? '✓' : TXT.buy, disabled: max ? 'disabled' : null, onclick: () => run(async () => { const out = await act('buy_upgrade', '/buy-upgrade', { track: u.id, revision: S.farm.revision }); S.farm = out.farm; toast(u.ar + ' ' + out.tier); }) }),
      ]));
    }
    ups.appendChild(ul); body.appendChild(ups);
    const land = el('div', { class: 'bt-card' }, [el('h3', { text: 'توسيع الأرض' })]);
    const nxt = S.catalog.land.find((l) => l.tiles > f.tilesUnlocked);
    land.appendChild(nxt
      ? el('div', { class: 'bt-item' }, [el('div', { class: 'bt-grow' }, [el('div', { class: 'bt-name', text: f.tilesUnlocked + ' → ' + nxt.tiles + ' بلاطة' }), el('div', { class: 'bt-sub', text: nxt.coins + ' ' + TXT.coins + ' · مستوى ' + nxt.level })]), el('button', { class: 'bt-btn gold', type: 'button', text: TXT.buy, onclick: () => run(async () => { const out = await act('buy_land', '/buy-land', { revision: S.farm.revision }); S.farm = out.farm; toast('الأرض بقت ' + out.tilesUnlocked); }) })])
      : el('p', { text: 'وصلت لآخر توسيع' }));
    body.appendChild(land);
  }

  function screenMarket(root) {
    header(root, TXT.market, { back: () => { S.screen = 'menu'; render(); } });
    const body = el('div', { class: 'bt-body' });
    root.appendChild(body);
    if (!S.farm) return;
    const f = S.farm;
    body.appendChild(hud(f));
    const card = el('div', { class: 'bt-card' }, [el('h3', { text: 'اللي في المخزن' })]);
    const list = el('div', { class: 'bt-list' });
    let any = false;
    for (const it of S.catalog.items.filter((x) => x.kind === 'produce')) {
      const q = f.inventory[it.id] || 0;
      if (!q) continue;
      any = true;
      const c = cropOf(it.crop);
      list.appendChild(el('div', { class: 'bt-item' }, [
        el('div', { class: 'bt-grow' }, [el('div', { class: 'bt-name', text: it.ar + ' × ' + q }), el('div', { class: 'bt-sub', text: c.unitPrice + ' ' + TXT.coins + ' للوحدة' })]),
        el('button', { class: 'bt-btn primary', type: 'button', text: TXT.sell, onclick: () => run(async () => { const out = await act('sell', '/sell', { item: it.id, qty: q, revision: S.farm.revision }); S.farm = out.farm; toast('+' + out.coins + ' ' + TXT.coins); }) }),
      ]));
    }
    if (!any) list.appendChild(el('p', { text: 'المخزن فاضي — احصد بـ«خزّن» عشان يبقى عندك محصول تبيعه.' }));
    card.appendChild(list); body.appendChild(card);
  }

  function screenVisit(root) {
    header(root, TXT.visit, { back: () => { S.screen = 'menu'; S.visit = null; render(); } });
    const body = el('div', { class: 'bt-body' });
    root.appendChild(body);
    if (!S.visit) {
      const inp = el('input', { class: 'bt-btn', type: 'text', placeholder: TXT.hostName, 'aria-label': TXT.hostName, style: 'text-align:center' });
      body.appendChild(el('div', { class: 'bt-card' }, [
        el('h3', { text: TXT.visit }), el('p', { class: 'bt-sub', text: TXT.friendsOnly }), inp,
        el('div', { class: 'bt-row' }, [el('button', { class: 'bt-btn primary', type: 'button', text: TXT.openVisit, onclick: async () => {
          try { S.visit = await api('GET', '/visit/' + encodeURIComponent(inp.value.trim())); render(); } catch (e) { toast(say(errCode(e))); }
        } })]),
      ]));
      return;
    }
    const v = S.visit;
    body.appendChild(el('div', { class: 'bt-card' }, [el('h3', {}, [bdi(v.host.name)]), v.empty ? el('p', { text: TXT.noFarm }) : null]));
    if (v.farm) {
      body.appendChild(hud(v.farm));
      const g = el('div', { class: 'bt-grid' + (v.farm.tilesUnlocked >= 25 ? ' g25' : v.farm.tilesUnlocked >= 16 ? ' g16' : '') });
      for (const t of v.farm.tiles) {
        const c = t.c ? cropOf(t.c) : null;
        const canWater = t.c && !isRipe(t) && t.w == null && v.canWater;
        g.appendChild(el('button', { class: 'bt-tile' + (t.c ? '' : ' empty') + (canWater ? ' ripe' : ''), type: 'button', onclick: canWater ? () => run(async () => {
          const out = await act('visit_water', '/visit/water', { host: v.host.username, tile: t.i });
          toast(out.line); S.visit = await api('GET', '/visit/' + encodeURIComponent(v.host.username));
        }) : null }, [t.c ? el('span', { class: 'bt-art' + (isRipe(t) ? ' ripe' : '') }) : null, el('span', { class: 'bt-t', text: c ? c.ar : TXT.empty })]));
      }
      body.appendChild(g);
      body.appendChild(el('p', { class: 'bt-sub', text: v.helpedToday ? TXT.helped : TXT.helpOne }));
    }
  }

  // ---------- لوحة الصدارة ----------
  async function screenBoard(root) {
    header(root, TXT.board, { back: () => { S.screen = 'menu'; render(); } });
    const body = el('div', { class: 'bt-body' });
    root.appendChild(body);
    const card = el('div', { class: 'bt-card' }, [el('p', { class: 'bt-sub', text: '…' })]);
    body.appendChild(card);
    try {
      const r = await fetch('/api/games/bustan/leaderboard', { headers: { Accept: 'application/json' } });
      const j = await r.json();
      const rows = (j && (j.top || j.rows)) || [];
      if (!rows.length) { card.replaceChildren(el('p', { class: 'bt-sub', text: TXT.boardEmpty })); return; }
      card.replaceChildren(...rows.map((row, i) => el('div', { class: 'bt-item' }, [
        el('span', { class: 'bt-grow' }, [el('div', { class: 'bt-name', text: '\u2066' + (row.rank || i + 1) + '.\u2069 ' + (row.name || row.username) })]),
        el('span', { class: 'bt-sub', text: (row.gameCoins != null ? row.gameCoins : row.coins) + ' عملة' }),
      ])));
      if (j && j.me) body.appendChild(el('div', { class: 'bt-card' }, [el('p', { class: 'bt-name', text: TXT.boardMe + ': ' + j.me.coins + ' عملة · ' + j.me.xp + ' نقطة' })]));
    } catch (e) { card.replaceChildren(el('p', { class: 'bt-sub', text: TXT.boardEmpty })); }
  }

  // ---------- التحدي ----------
  function chSend(msg) {
    if (!S.ws || S.ws.readyState !== 1) { toast(TXT.offline); return; }
    try { S.ws.send(JSON.stringify(msg)); } catch (e) { toast(TXT.offline); }
  }
  function chConnect() {
    if (S.ws && (S.ws.readyState === 0 || S.ws.readyState === 1)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
      let ws;
      try { ws = new WebSocket(url); } catch (e) { return reject(e); }
      S.ws = ws;
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('ws'));
      ws.onclose = () => { S.ws = null; };
      ws.onmessage = (ev) => {
        let m = null;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m.type !== 'string' || m.type.indexOf('bustan:') !== 0) return;
        if (m.type === 'bustan:room') { S.ch = m.room; if (S.screen === 'challenge') render(); return; }
        if (m.type === 'bustan:match') { S.match = m.match; S.offset = (m.now || m.match.now) - Date.now(); if (S.screen === 'challenge') render(); return; }
        if (m.type === 'bustan:result') { if (S.match) S.match.result = m.result; if (S.screen === 'challenge') render(); return; }
        if (m.type === 'bustan:err') { toast(say(m.code)); if (m.match) S.match = m.match; if (S.screen === 'challenge') render(); return; }
        if (m.type === 'bustan:rival') { if (S.screen === 'challenge') render(); }
      };
    });
  }

  function screenChallenge(root) {
    header(root, TXT.challengeTitle, { back: () => { S.screen = 'menu'; render(); } });
    const body = el('div', { class: 'bt-body' });
    root.appendChild(body);
    if (S.match && S.match.result) return challengeResult(body, S.match.result);
    if (S.match) return challengeMatch(body, S.match);
    if (S.ch && S.ch.players && S.ch.players.length) return challengeLobby(body, S.ch);

    const codeIn = el('input', { class: 'bt-btn', type: 'text', placeholder: TXT.code, 'aria-label': TXT.code, maxlength: '6', style: 'text-align:center;letter-spacing:4px;text-transform:uppercase' });
    body.appendChild(el('div', { class: 'bt-card' }, [
      el('h3', { text: TXT.challengeTitle }),
      el('p', { class: 'bt-sub', text: 'الاتنين بيبدأوا بنفس القوة: نفس الأرض ونفس البذور ونفس الطلبات. اللي يجمع أكتر في ٣ دقايق يكسب.' }),
      el('div', { class: 'bt-row' }, [el('button', { class: 'bt-btn primary', type: 'button', text: TXT.create, onclick: async () => { try { await chConnect(); chSend({ type: 'bustan:create' }); } catch (e) { toast(TXT.offline); } } })]),
      codeIn,
      el('div', { class: 'bt-row' }, [el('button', { class: 'bt-btn', type: 'button', text: TXT.join, onclick: async () => { try { await chConnect(); chSend({ type: 'bustan:join', code: codeIn.value.trim().toUpperCase() }); } catch (e) { toast(TXT.offline); } } })]),
    ]));
  }

  function challengeLobby(body, room) {
    body.appendChild(el('div', { class: 'bt-card' }, [
      el('h3', { text: TXT.waiting }),
      el('div', { class: 'bt-code', text: room.code }),
      el('p', { class: 'bt-sub', text: '٢ مقاعد · كل واحد يدوس جاهز' }),
    ]));
    const list = el('div', { class: 'bt-list' });
    for (const p of room.players) {
      list.appendChild(el('div', { class: 'bt-item' }, [
        el('div', { class: 'bt-grow' }, [el('div', { class: 'bt-name' }, [bdi(p.name), p.id === room.me ? el('span', { class: 'bt-sub', text: ' (' + TXT.you + ')' }) : null]), el('div', { class: 'bt-sub', text: p.connected ? 'موصول' : 'قطع' })]),
        el('span', { class: 'bt-pill', text: p.ready ? TXT.ready : TXT.notReady }),
      ]));
    }
    body.appendChild(el('div', { class: 'bt-card' }, [el('h3', { text: 'اللاعبين' }), list]));
    const meReady = (room.players.find((p) => p.id === room.me) || {}).ready;
    body.appendChild(el('div', { class: 'bt-row' }, [
      el('button', { class: 'bt-btn', type: 'button', text: meReady ? TXT.notReady : TXT.ready, onclick: () => chSend({ type: 'bustan:ready', ready: !meReady }) }),
      room.hostId === room.me ? el('button', { class: 'bt-btn primary', type: 'button', text: TXT.start, disabled: room.canStart ? null : 'disabled', onclick: () => chSend({ type: 'bustan:start' }) }) : el('span', { class: 'bt-sub', text: TXT.hostOnly }),
    ]));
  }

  function challengeMatch(body, m) {
    const leftMs = Math.max(0, m.endsAt - nowMs());
    body.appendChild(el('div', { class: 'bt-hud' }, [
      el('span', { class: 'bt-chip' }, [el('b', { text: TXT.score }), num(m.me ? m.me.score : 0)]),
      el('span', { class: 'bt-chip' }, [el('b', { text: TXT.them }), num(m.them ? m.them.score : 0)]),
      el('span', { class: 'bt-chip' }, [el('b', { text: TXT.time }), ltr(left(leftMs))]),
    ]));
    const orders = el('div', { class: 'bt-list' });
    for (const o of (m.me ? m.me.orders : [])) {
      const s = (m.seeds || []).find((x) => x.id === o.item);
      orders.appendChild(el('div', { class: 'bt-item' }, [
        el('div', { class: 'bt-grow' }, [el('div', { class: 'bt-name', text: (s ? s.ar : o.item) + ' × ' + o.qty }), el('div', { class: 'bt-sub', text: o.value + ' ' + TXT.coins })]),
        el('span', { class: 'bt-pill', text: String((m.me.basket && m.me.basket[o.item]) || 0) }),
      ]));
    }
    body.appendChild(el('div', { class: 'bt-card' }, [el('h3', { text: TXT.orders }), orders]));
    const g = el('div', { class: 'bt-grid g16' });
    for (const t of (m.me ? m.me.tiles : [])) {
      const seed = t.c ? (m.seeds || []).find((s) => s.id === t.c) : null;
      const ripe = t.c && nowMs() >= t.readyAt;
      g.appendChild(el('button', { class: 'bt-tile' + (t.c ? (ripe ? ' ripe' : '') : ' empty'), type: 'button', onclick: () => {
        const opId = newOp();
        if (!t.c) {
          const pick = (m.seeds || []).find((s) => (m.me.seeds[s.id] || 0) > 0);
          if (!pick) return toast(TXT.noSeeds);
          chSend({ type: 'bustan:act', op: 'plant', tile: t.i, crop: pick.id, op_id: opId });
        } else if (ripe) chSend({ type: 'bustan:act', op: 'harvest', tile: t.i, op_id: opId });
        else chSend({ type: 'bustan:act', op: 'water', tile: t.i, op_id: opId });
      } }, [t.c ? el('span', { class: 'bt-art' + (ripe ? ' ripe' : '') + (t.w ? ' wet' : '') }) : null, el('span', { class: 'bt-t', text: seed ? seed.ar : TXT.empty })]));
    }
    body.appendChild(g);
    body.appendChild(el('p', { class: 'bt-sub', text: 'دوس على البلاطة الفاضية تزرع، وعلى اللي بتنمو تسقي، وعلى الناضجة تحصد. الحصاد بيسلّم الطلبات لوحده.' }));
    clearInterval(S.ping);
    S.ping = setInterval(() => { if (S.open && S.match && !S.match.result) chSend({ type: 'bustan:ping' }); }, 1000);
  }

  function challengeResult(body, res) {
    clearInterval(S.ping);
    const mine = res.players.find((p) => S.match && p.id === S.match.me.id) || res.players[0];
    const other = res.players.find((p) => p !== mine) || res.players[1];
    const title = res.draw ? TXT.draw : (mine.id === res.winnerId ? TXT.win : TXT.lose);
    body.appendChild(el('div', { class: 'bt-msg' }, [el('h3', { text: title })]));
    const row = (p) => el('div', { class: 'bt-item' }, [el('div', { class: 'bt-grow' }, [el('div', { class: 'bt-name' }, [bdi(p.name)])]), num(p.score)]);
    body.appendChild(el('div', { class: 'bt-card' }, [el('h3', { text: 'النتيجة' }), row(mine), row(other)]));
    body.appendChild(el('div', { class: 'bt-row' }, [
      el('button', { class: 'bt-btn gold', type: 'button', text: TXT.claim, onclick: async () => {
        try { const out = await act('claim_match', '/claim', { match_id: res.id }); S.farm = out.farm; toast(out.already ? TXT.claimed : '+' + out.coins + ' ' + TXT.coins + ' + ' + out.xp + ' ' + TXT.xp); } catch (e) { toast(say(errCode(e))); }
      } }),
      el('button', { class: 'bt-btn', type: 'button', text: TXT.menu, onclick: () => { S.match = null; S.ch = null; S.screen = 'menu'; render(); } }),
    ]));
  }

  window.__bt = { S, api, act, el, bdi, ltr, num, toast, say, loadState, mount, header, clear, TXT, cropOf, itemOf, isRipe, left, nowMs, close, render, errCode, run, hud, screenChallenge };

  // ---------- الفتح ----------
  async function open() {
    S.open = true; S.screen = 'menu'; S.sel = []; S.visit = null;
    mount();
    render();
    try {
      const st = await loadState();
      if (st.verdict === 'quarantined' || st.verdict === 'unreadable') S.screen = 'menu';
    } catch (e) {
      toast(say(errCode(e)));
    }
    render();
    clearInterval(S.tick);
    S.tick = setInterval(() => { if (S.open && S.screen === 'farm') render(); }, 1000);
  }

  window.WaslaBustan = { open, close, render, _S: S };
})();
