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
    ok: 'فهمت', how: 'إزاي ألعب؟', tutTitle: 'خطوتين وتبقى شيف', step1: '١. الطلب بيظهر فوق — شوف مكوناته', step2: '٢. دوس على المكوّنات اللي في الطلب', step3: '٣. دوس «قدّم» — صح = نقط وكومتالية، غلط = خصم', sound: 'الصوت', board: 'أحسن اللاعبين', you: 'رصيدك', loading: 'بجيب الترتيب…', noplayers: 'مفيش حد لعب لسه — كن الأول', saved: 'النتيجة اتحفظت', offline: 'مش قادر أحفظ النتيجة دلوقتي',
  };
  const ING = [
    { id: 'bread', ar: 'عيش' }, { id: 'meat', ar: 'لحمة' },
    { id: 'cheese', ar: 'جبنة' }, { id: 'tomato', ar: 'طماطم' },
    { id: 'salad', ar: 'خس' }, { id: 'onion', ar: 'بصل' },
    { id: 'sauce', ar: 'صوص' }, { id: 'fries', ar: 'بطاطس' },
  ];
  const RECIPES = [
    { ar: 'ساندوتش لحمة', need: ['bread', 'meat', 'tomato'] },
    { ar: 'ساندوتش جبنة', need: ['bread', 'cheese', 'tomato'] },
    { ar: 'برجر خضار', need: ['bread', 'salad', 'onion'] },
    { ar: 'طبق بطاطس', need: ['fries', 'sauce'] },
    { ar: 'سلطة', need: ['salad', 'tomato', 'onion'] },
    { ar: 'ساندوتش دبل', need: ['bread', 'meat', 'cheese', 'sauce'] },
  ];

  // أيقونات مرسومة (SVG) بدل الإيموجي: مبتعتمدش على خط إيموجي في الموبايل
  const ICON = {
    bread: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 13c0-4 4-7 9-7s9 3 9 7v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="#e8b06a"/><path d="M7 9.5l2 2M11 8l2 2M15 9l2 2" stroke="#a4692c" stroke-width="1.6" stroke-linecap="round"/></svg>',
    meat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8c2-3 6-4 9-3s6 4 5 8-4 6-8 6-7-2-7-5 0-4 1-6z" fill="#c4553f"/><circle cx="10" cy="11" r="2" fill="#f0d8c8"/><path d="M15 14c1 1 2 1 3 0" stroke="#8e3324" stroke-width="1.6" stroke-linecap="round"/></svg>',
    cheese: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17l9-11 9 5v6z" fill="#f5cf5a"/><circle cx="9" cy="14" r="1.4" fill="#d9a92a"/><circle cx="14" cy="12" r="1.2" fill="#d9a92a"/><circle cx="12" cy="16" r="1" fill="#d9a92a"/></svg>',
    tomato: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7" fill="#e0442f"/><path d="M12 6c1-2 3-2 4-1M12 6c-1-2-3-2-4-1" stroke="#3f9a4a" stroke-width="1.8" stroke-linecap="round"/><path d="M12 5v2" stroke="#3f9a4a" stroke-width="1.8"/></svg>',
    salad: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20c-5 0-8-3-8-6 3-1 5 0 6 2 0-3 2-6 5-7 2 3 2 6 0 8 2-1 4-1 5 0-1 2-4 3-8 3z" fill="#57b85f"/><path d="M12 20c0-4 1-7 3-9" stroke="#2f7a37" stroke-width="1.4"/></svg>',
    onion: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20c-4 0-7-3-7-6s3-6 7-6 7 3 7 6-3 6-7 6z" fill="#d9a3d4"/><path d="M12 8c0-2 1-3 2-4M12 8c0-2-1-3-2-4" stroke="#7d4a78" stroke-width="1.4" stroke-linecap="round"/><path d="M9 11c-1 2-1 4 0 6M15 11c1 2 1 4 0 6" stroke="#b57aae" stroke-width="1.3"/></svg>',
    sauce: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3h4v3h-4z" fill="#b23a2c"/><path d="M8 6h8l1 4v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9z" fill="#e0442f"/><rect x="9" y="12" width="6" height="4" rx="1" fill="#ffe9a8"/></svg>',
    fries: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 10l2-6 2 1-1 5M11 9l1-6 2 1-1 5M15 10l2-5 2 1-2 5" stroke="#f0b93a" stroke-width="2" stroke-linecap="round"/><path d="M5 10h14l-1 9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="#e0442f"/></svg>',
  };
  const SPK = (on) => on
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9c1 1 1 5 0 6M18.5 6.5c2.5 2.5 2.5 8.5 0 11" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px;display:block"><path d="M4 9h3l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>';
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
    '.fr-ico{display:inline-flex;align-items:center;justify-content:center}',
    '.fr-ico svg{width:26px;height:26px;display:block}',
    '.fr-need .fr-ico svg{width:18px;height:18px;vertical-align:-4px}',
    '.fr-need .fr-ico{margin-inline-end:4px}',
    '.fr-body>.fr-btn,.fr-body>.fr-card,.fr-body>.fr-order,.fr-body>.fr-grid,.fr-body>.fr-row,.fr-body>.fr-bar{flex:0 0 auto}',
    '.fr-body>.fr-btn{min-block-size:52px}',
    '.fr-lb{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:12px;background:rgba(255,255,255,.05)}',
    '.fr-lb.me{background:rgba(255,233,168,.18);border:1px solid rgba(255,233,168,.5)}',
    '.fr-lb b{width:26px;text-align:center;color:#ffe9a8}',
    '.fr-lbn{flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.fr-lbc{font-size:13px;opacity:.85}',
    '.fr-ing.on{background:rgba(255,233,168,.22);border-color:#ffe9a8}',
    '.fr-ing:active{transform:scale(.96)}',
    '.fr-row{display:flex;gap:8px}',
    '.fr-btn{flex:1;border:0;border-radius:16px;padding:14px;font:900 16px inherit;font-family:inherit;background:linear-gradient(160deg,#ffe9a8,#f6c76a);color:#12101c}',
    '.fr-btn.ghost{background:rgba(255,255,255,.08);color:#f6f1e7;border:1px solid rgba(255,255,255,.16)}',
    '.fr-btn:active{transform:scale(.98)}',
    '.fr-bar{height:10px;border-radius:999px;background:rgba(255,255,255,.14);overflow:hidden}',
    '.fr-bar i{display:block;height:100%;background:linear-gradient(90deg,#ffe9a8,#f6c76a);width:100%}',
    '.fr-tut{position:absolute;inset:0;background:rgba(6,5,11,.95);display:grid;place-items:center;padding:22px;z-index:5}',
    '.fr-tut .fr-card{max-width:340px;text-align:center;background:#171326;border:1px solid rgba(255,255,255,.16);box-shadow:0 18px 40px -20px rgba(0,0,0,.9)}',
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
      h('button', { class: 'fr-x', type: 'button', 'aria-label': TXT.sound, html: SPK(S.sound), onclick: (e) => { S.sound = !S.sound; try { localStorage.setItem('wasla.rush.sound', S.sound ? 'on' : 'off'); } catch (err) {} e.currentTarget.innerHTML = SPK(S.sound); if (S.sound) beep(660, 90); } }),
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
    if (S.screen === 'board') return renderBoard();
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
      h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.how, onclick: () => { S.tut = false; render(); } }),
      h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.board, onclick: openBoard }),
      h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.menu, onclick: close }),
    ]));
    if (!S.tut) {
      el.appendChild(h('div', { class: 'fr-tut', dir: 'rtl' }, [h('div', { class: 'fr-card' }, [
        h('h3', { text: TXT.tutTitle, style: 'margin:0;font-size:18px;color:#ffe9a8' }),
        h('p', { dir: 'rtl', text: '\u200f' + TXT.step1 + '\u200f', style: 'margin:0;opacity:.88;font-size:14px;line-height:1.9;unicode-bidi:plaintext;text-align:start' }),
        h('p', { dir: 'rtl', text: '\u200f' + TXT.step2 + '\u200f', style: 'margin:0;opacity:.88;font-size:14px;line-height:1.9;unicode-bidi:plaintext;text-align:start' }),
        h('p', { dir: 'rtl', text: '\u200f' + TXT.step3 + '\u200f', style: 'margin:0;opacity:.88;font-size:14px;line-height:1.9;unicode-bidi:plaintext;text-align:start' }),
        h('button', { class: 'fr-btn', type: 'button', text: TXT.ok, onclick: () => { S.tut = true; try { localStorage.setItem('wasla.rush.tut', '1'); } catch (err) {} render(); } }),
      ])]));
    }
  }
  function openBoard() {
    S.screen = 'board'; S.board = undefined; render();
    fetch('/api/games/foodrush/leaderboard', { headers: { 'Accept': 'application/json' } })
      .then((r) => r.json())
      .then((j) => { S.board = j && j.ok ? j : { top: [], me: null }; if (S.screen === 'board') render(); })
      .catch(() => { S.board = { top: [], me: null }; if (S.screen === 'board') render(); });
  }
  function renderBoard() {
    el.appendChild(header(TXT.board, () => { S.screen = 'menu'; render(); }));
    const body = h('div', { class: 'fr-body' });
    const b = S.board;
    if (b === undefined) body.appendChild(h('div', { class: 'fr-card' }, [h('p', { text: TXT.loading, style: 'margin:0;opacity:.8' })]));
    else if (!b.top.length) body.appendChild(h('div', { class: 'fr-card' }, [h('p', { text: TXT.noplayers, style: 'margin:0;opacity:.8' })]));
    else body.appendChild(h('div', { class: 'fr-card' }, b.top.map((r) => h('div', { class: 'fr-lb' + (b.me && r.username && b.me.username === r.username ? ' me' : '') }, [
      h('b', { text: String(r.rank) }),
      h('span', { class: 'fr-lbn', text: r.name || r.username }),
      h('span', { class: 'fr-lbc', text: r.gameCoins + ' ' + TXT.coins }),
    ]))));
    if (b && b.me) body.appendChild(h('div', { class: 'fr-card' }, [h('p', { text: TXT.you + ': ' + b.me.coins + ' ' + TXT.coins + ' · ' + b.me.xp + ' ' + TXT.xp, style: 'margin:0;font-weight:800;color:#ffe9a8' })]));
    body.appendChild(h('button', { class: 'fr-btn', type: 'button', text: TXT.start, onclick: startRound }));
    body.appendChild(h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.menu, onclick: () => { S.screen = 'menu'; render(); } }));
    el.appendChild(body);
  }
  function renderPlay() {
    el.appendChild(header(TXT.title));
    el.appendChild(hud());
    const body = h('div', { class: 'fr-body' });
    const ord = h('div', { class: 'fr-order' }, [
      h('h3', { text: S.order.ar }),
      h('div', { class: 'fr-need' }, S.order.need.map((id) => h('span', { html: '<i class="fr-ico">' + ICON[id] + '</i>' + ING.find((i) => i.id === id).ar }))),
    ]);
    body.appendChild(ord);
    body.appendChild(h('div', { class: 'fr-grid' }, ING.map((i) => h('button', {
      class: 'fr-ing' + (S.picked.indexOf(i.id) >= 0 ? ' on' : ''), type: 'button', 'data-ing': i.id,
      onclick: () => toggleIng(i.id),
    }, [h('span', { class: 'fr-ico', html: ICON[i.id] }), h('span', { text: i.ar })]))));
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
      h('button', { class: 'fr-btn ghost', type: 'button', text: TXT.board, onclick: openBoard }),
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
