// «مطبخ وصلة» — Food Rush: طلبات بتوصل وانت بتجهزها بالدوس على المكوّنات.
// الجولة ٦٠ ثانية، النقط على السرعة والدقة، والرصيد بيتحسب على السيرفر من نتيجتك.
(function () {
  'use strict';
  if (window.WaslaFoodRush) return;

  const TXT = {
    title: 'مطبخ وصلة', sub: 'طلبات بتوصل — جهّزها بسرعة قبل الوقت ما يخلص',
    start: 'ابدأ الشيف', again: 'العب تاني', menu: 'القائمة', back: 'رجوع',
    score: 'النقط', time: 'الوقت', combo: 'متتالية', order: 'الطلب',
    send: 'قدّم', clear: 'امسح', wrong: 'الطلب غلط', right: 'تمام!', late: 'فات الوقت',
    over: 'خلص الوقت', coins: 'عملة', xp: 'نقطة', best: 'أحسن نتيجة', howto: 'دوس على المكوّنات اللي في الطلب، وبعدين «قدّم». اللي يخلص أسرع ويغلط أقل، ياخد أكتر.',
    ok: 'فهمت', sound: 'الصوت', saved: 'النتيجة اتحفظت', offline: 'مش قادر أحفظ النتيجة دلوقتي',
  };
  const ING = [
    { id: 'bread', ar: 'عيش', e: '🍞' }, { id: 'meat', ar: 'لحمة', e: '🥩' },
    { id: 'cheese', ar: 'جبنة', e: '🧀' }, { id: 'tomato', ar: 'طماطم', e: '🍅' },
    { id: 'salad', ar: 'خس', e: '🥬' }, { id: 'onion', ar: 'بصل', e: '🧅' },
    { id: 'sauce', ar: 'صوص', e: '🥫' }, { id: 'fries', ar: 'بطاطس', e: '🍟' },
  ];
  const RECIPES = [
    { ar: 'ساندوتش لحمة', need: ['bread', 'meat', 'tomato'] },
    { ar: 'ساندوتش جبنة', need: ['bread', 'cheese', 'tomato'] },
    { ar: 'برجر خضار', need: ['bread', 'salad', 'onion'] },
    { ar: 'طبق بطاطس', need: ['fries', 'sauce'] },
    { ar: 'سلطة', need: ['salad', 'tomato', 'onion'] },
    { ar: 'ساندوتش دبل', need: ['bread', 'meat', 'cheese', 'sauce'] },
  ];
  const ROUND_MS = 60000;
  const S = { screen: 'menu', order: null, picked: [], score: 0, combo: 0, bestCombo: 0, done: 0, wrong: 0, left: ROUND_MS, raf: 0, last: 0, started: 0, roundId: '', tut: false, sound: true };

  try { S.sound = localStorage.getItem('wasla.rush.sound') !== 'off'; } catch (e) { S.sound = true; }
  try { S.tut = localStorage.getItem('wasla.rush.tut') === '1'; } catch (e) { S.tut = false; }

  let el = null, ac = null;
  const $ = (s) => (el ? el.querySelector(s) : null);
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
  function beep(freq, ms, type) {
    if (!S.sound) return;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.value = 0.06; o.connect(g); g.connect(ac.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (ms || 120) / 1000);
      o.stop(ac.currentTime + (ms || 120) / 1000 + 0.02);
    } catch (e) { /* ignore */ }
  }
  function buzz(ms) { try { if (navigator.vibrate && S.sound) navigator.vibrate(ms || 12); } catch (e) { /* ignore */ } }

  const CSS = [
    '#frRoot{position:fixed;inset:0;z-index:78;background:radial-gradient(120% 80% at 50% 0%,#241f38,#12101c 60%,#0b0912);color:#f6f1e7;display:flex;flex-direction:column;font-family:inherit;direction:rtl}',
    '.fr-top{display:flex;align-items:center;gap:10px;padding:12px 14px;padding-top:calc(12px + env(safe-area-inset-top))}',
    '.fr-x{width:40px;height:40px;border-radius:13px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f6f1e7;font-size:18px}',
    '.fr-title{flex:1;text-align:center;font-weight:900;font-size:17px}',
    '.fr-hud{display:flex;gap:8px;padding:0 14px 8px;flex-wrap:wrap}',
    '.fr-chip{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:6px 12px;font-size:13px;font-weight:800;display:flex;gap:6px;align-items:center}',
    '.fr-chip b{color:#ffe9a8}',
    '.fr-body{flex:1;overflow:auto;padding:8px 14px 24px;display:flex;flex-direction:column;gap:12px}',
    '.fr-card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:10px}',
    '.fr-order{background:linear-gradient(160deg,rgba(255,233,168,.16),rgba(255,255,255,.05));border:1px solid rgba(255,233,168,.4);border-radius:18px;padding:14px;text-align:center}',
    '.fr-order h3{margin:0 0 6px;font-size:18px;color:#ffe9a8}',
    '.fr-need{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;font-size:14px}',
    '.fr-need span{background:rgba(0,0,0,.28);border-radius:999px;padding:5px 10px}',
    '.fr-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}',
    '.fr-ing{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:10px 4px;color:#f6f1e7;font-weight:800;font-size:13px;display:flex;flex-direction:column;align-items:center;gap:4px;min-height:74px;justify-content:center}',
    '.fr-ing span:first-child{font-size:22px}',
    '.fr-ing.on{background:rgba(255,233,168,.22);border-color:#ffe9a8}',
    '.fr-ing:active{transform:scale(.96)}',
    '.fr-row{display:flex;gap:8px}',
    '.fr-btn{flex:1;border:0;border-radius:16px;padding:14px;font:900 16px inherit;font-family:inherit;background:linear-gradient(160deg,#ffe9a8,#f6c76a);color:#12101c}',
    '.fr-btn.ghost{background:rgba(255,255,255,.08);color:#f6f1e7;border:1px solid rgba(255,255,255,.16)}',
    '.fr-btn:active{transform:scale(.98)}',
    '.fr-bar{height:10px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden}',
    '.fr-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffe9a8,#f6c76a);width:100%}',
    '.fr-tut{position:absolute;inset:0;background:rgba(8,6,14,.82);display:grid;place-items:center;padding:22px;z-index:5}',
    '.fr-tut .fr-card{max-width:380px;text-align:center}',
    '.fr-flash{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);font-weight:900;font-size:22px;padding:8px 16px;border-radius:14px;opacity:0;transition:opacity .18s;pointer-events:none}',
    '.fr-flash.on{opacity:1}',
    '.fr-flash.ok{background:rgba(67,224,138,.9);color:#08210f}',
    '.fr-flash.bad{background:rgba(255,120,120,.92);color:#2a0808}',
  ].join('');

  function build() {
    if (el) return;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    el = h('div', { id: 'frRoot' }, []);
    document.body.appendChild(el);
  }
  function header(title, onBack) {
    return h('div', { class: 'fr-top' }, [
      h('button', { class: 'fr-x', type: 'button', 'aria-label': TXT.back, text: '‹', onclick: onBack || close }),
      h('div', { class: 'fr-title', text: title }),
      h('button', { class: 'fr-x', type: 'button', 'aria-label': TXT.sound, text: S.sound ? '🔈' : '🔇', onclick: (e) => { S.sound = !S.sound; try { localStorage.setItem('wasla.rush.sound', S.sound ? 'on' : 'off'); } catch (err) {} e.currentTarget.textContent = S.sound ? '🔈' : '🔇'; if (S.sound) beep(660, 90); } }),
    ]);
  }
  function hud() {
    return h('div', { class: 'fr-hud' }, [
      h('span', { class: 'fr-chip' }, [h('b', { text: TXT.score }), h('span', { id: 'frScore', text: String(S.score) })]),
      h('span', { class: 'fr-chip' }, [h('b', { text: TXT.time }), h('span', { id: 'frTime', text: '1:00' })]),
      h('span', { class: 'fr-chip' }, [h('b', { text: TXT.combo }), h('span', { id: 'frCombo', text: String(S.combo) })]),
    ]);
  }
  function render() {
    if (!el) return;
    el.replaceChildren();
    if (S.screen === 'menu') return renderMenu();
    if (S.screen === 'play') return renderPlay();
    if (S.screen === 'over') return renderOver();
  }
  function renderMenu() {
    el.appendChild(header(TXT.title));
    el.appendChild(hud());
    const best = (() => { try { return Number(localStorage.getItem('wasla.rush.best') || 0); } catch (e) { return 0; } })();
    el.appendChild(h('div', { class: 'fr-body' }, [
      h('div', { class: 'fr-card' }, [
        h('h3', { text: TXT.sub, style: 'margin:0;font-size:17px' }),
        h('p', { text: TXT.howto, style: 'margin:0;opacity:.8;font-size:13px;line-height:1.7' }),
        best ? h('p', { text: TXT.best + ': ' + best, style: 'margin:0;color:#ffe9a8;font-weight:800' }) : null,
      ]),
      h('button', { class: 'fr-btn', type: 'button', text: TXT.start, onclick: startRound }),
      h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.menu, onclick: close }),
    ]));
  }
  function renderPlay() {
    el.appendChild(header(TXT.title));
    el.appendChild(hud());
    const body = h('div', { class: 'fr-body' });
    const ord = h('div', { class: 'fr-order' }, [
      h('h3', { text: S.order.ar }),
      h('div', { class: 'fr-need' }, S.order.need.map((id) => h('span', { text: ING.find((i) => i.id === id).e + ' ' + ING.find((i) => i.id === id).ar }))),
    ]);
    body.appendChild(ord);
    body.appendChild(h('div', { class: 'fr-grid' }, ING.map((i) => h('button', {
      class: 'fr-ing' + (S.picked.indexOf(i.id) >= 0 ? ' on' : ''), type: 'button', 'data-ing': i.id,
      onclick: () => toggleIng(i.id),
    }, [h('span', { text: i.e }), h('span', { text: i.ar })]))));
    body.appendChild(h('div', { class: 'fr-row' }, [
      h('button', { class: 'fr-btn', type: 'button', text: TXT.send, onclick: submit }),
      h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.clear, onclick: () => { S.picked = []; beep(320, 60); render(); } }),
    ]));
    body.appendChild(h('div', { class: 'fr-bar' }, [h('i', { id: 'frBar' })]));
    el.appendChild(body);
    el.appendChild(h('div', { class: 'fr-flash', id: 'frFlash' }));
  }
  function renderOver() {
    el.appendChild(header(TXT.title));
    const acc = S.done + S.wrong ? Math.round((S.done / (S.done + S.wrong)) * 100) : 0;
    el.appendChild(h('div', { class: 'fr-body' }, [
      h('div', { class: 'fr-card' }, [
        h('h3', { text: TXT.over, style: 'margin:0;font-size:20px' }),
        h('p', { text: TXT.score + ': ' + S.score + ' · ' + TXT.right + ' ' + S.done + ' · ' + TXT.wrong + ' ' + S.wrong + ' · ' + acc + '%', style: 'margin:0;opacity:.85' }),
        h('p', { id: 'frReward', text: '', style: 'margin:0;color:#ffe9a8;font-weight:800' }),
      ]),
      h('button', { class: 'fr-btn', type: 'button', text: TXT.again, onclick: startRound }),
      h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.menu, onclick: () => { S.screen = 'menu'; render(); } }),
    ]));
    saveRound();
  }
  function newOrder() {
    S.order = RECIPES[Math.floor(Math.random() * RECIPES.length)];
    S.picked = [];
  }
  function toggleIng(id) {
    if (S.screen !== 'play') return;
    const i = S.picked.indexOf(id);
    if (i >= 0) S.picked.splice(i, 1); else S.picked.push(id);
    beep(i >= 0 ? 380 : 620, 60);
    buzz(8);
    render();
  }
  function flash(text, kind) {
    const f = $('#frFlash'); if (!f) return;
    f.textContent = text; f.className = 'fr-flash on ' + kind;
    setTimeout(() => { if (f) f.className = 'fr-flash'; }, 420);
  }
  function submit() {
    if (S.screen !== 'play' || !S.order) return;
    const need = S.order.need.slice().sort().join(',');
    const got = S.picked.slice().sort().join(',');
    if (need === got) {
      S.combo += 1; S.bestCombo = Math.max(S.bestCombo, S.combo);
      const gain = 10 + Math.min(20, S.combo * 2);
      S.score += gain; S.done += 1;
      beep(880, 110); beep(1180, 90); buzz(14);
      flash('+' + gain, 'ok');
    } else {
      S.combo = 0; S.wrong += 1; S.score = Math.max(0, S.score - 5);
      beep(220, 160, 'square'); buzz(30);
      flash(TXT.wrong, 'bad');
    }
    newOrder();
    render();
  }
  function tick(ts) {
    if (S.screen !== 'play') return;
    if (!S.last) S.last = ts;
    const dt = Math.min(0.25, (ts - S.last) / 1000); S.last = ts;
    S.left -= dt * 1000;
    if (S.left <= 0) { S.left = 0; endRound(); return; }
    const t = $('#frTime'); if (t) t.textContent = Math.ceil(S.left / 1000) + 'ث';
    const bar = $('#frBar'); if (bar) bar.style.width = Math.max(0, (S.left / ROUND_MS) * 100) + '%';
    S.raf = requestAnimationFrame(tick);
  }
  function startRound() {
    S.screen = 'play'; S.score = 0; S.combo = 0; S.bestCombo = 0; S.done = 0; S.wrong = 0; S.left = ROUND_MS; S.last = 0;
    S.roundId = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    newOrder();
    render();
    beep(700, 100); beep(900, 100);
    S.raf = requestAnimationFrame(tick);
  }
  function endRound() {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0;
    S.screen = 'over';
    try {
      const best = Number(localStorage.getItem('wasla.rush.best') || 0);
      if (S.score > best) localStorage.setItem('wasla.rush.best', String(S.score));
    } catch (e) { /* ignore */ }
    beep(520, 160); beep(390, 220);
    render();
  }
  async function saveRound() {
    const reward = document.getElementById('frReward');
    try {
      const r = await fetch('/api/games/foodrush/round', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundId: S.roundId, score: S.score, done: S.done, wrong: S.wrong, ms: ROUND_MS - S.left }),
      });
      const j = await r.json();
      // بنعرض اللي الجولة كسبته فعلًا (فرق المحفظة)، مش الرصيد الكلي
      const gain = j && j.reward ? j.reward : null;
      if (reward && j && j.ok && gain) reward.textContent = '+' + gain.coins + ' ' + TXT.coins + ' · +' + gain.xp + ' ' + TXT.xp + ' · ' + TXT.saved;
      else if (reward) reward.textContent = TXT.offline;
    } catch (e) { if (reward) reward.textContent = TXT.offline; }
  }
  function close() {
    if (S.raf) cancelAnimationFrame(S.raf);
    S.raf = 0; S.screen = 'menu';
    if (el) { el.remove(); el = null; }
  }
  window.WaslaFoodRush = { open: () => { build(); S.screen = 'menu'; render(); }, close, _S: S };
})();
