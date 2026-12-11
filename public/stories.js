/*! Wasla Stories — drop-in frontend module (no dependencies)
 *  WaslaStories.init({ mount:'#stories-slot', api:'/api/stories', me:{id}, headers:()=>({Authorization:'Bearer '+token}),
 *                      onReply:(story, user, text)=>Promise })
 */
(function () {
  'use strict';
  var G = ['linear-gradient(135deg,#6a11cb,#2575fc)', 'linear-gradient(135deg,#f12711,#f5af19)', 'linear-gradient(135deg,#11998e,#38ef7d)',
    'linear-gradient(135deg,#ee0979,#ff6a00)', 'linear-gradient(135deg,#141e30,#243b55)', 'linear-gradient(135deg,#8e2de2,#4a00e0)'];
  var FIL = [['عادي', 'none'], ['دافي', 'sepia(.35) saturate(1.3) contrast(1.05)'], ['بارد', 'hue-rotate(185deg) saturate(1.1) brightness(1.03)'],
    ['أبيض وأسود', 'grayscale(1)'], ['فينتاج', 'sepia(.6) contrast(.9) brightness(1.1)'], ['حيوي', 'saturate(1.8) contrast(1.1)']];
  var AUD = [['all', '👥 الكل'], ['followers', '🤝 المتابعين']];
  var EMO = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  var COL = ['#ff6a3d', '#a855f7', '#14b8a6', '#ec4899', '#f59e0b', '#6366f1', '#2f80ff', '#15803D'];
  var D = 6000, MUSIC_WINDOW = 30;

  var GL = 'background:rgba(255,255,255,.1);backdrop-filter:blur(20px) saturate(1.7);-webkit-backdrop-filter:blur(20px) saturate(1.7);border:1px solid rgba(255,255,255,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 10px 30px rgba(0,0,0,.35)';
  var CSS = `
.ws-sr{display:flex;gap:14px;overflow-x:auto;padding:6px 12px 16px;position:relative;scrollbar-width:none;direction:rtl}
.ws-sr::-webkit-scrollbar{display:none}
.ws-sr::before{content:"";position:absolute;top:50px;inset-inline:0;height:2px;background:linear-gradient(90deg,transparent,#2f80ff99,#a855f799,transparent)}
.ws-c{flex:none;width:112px;height:176px;border-radius:30px 30px 8px 30px;position:relative;overflow:hidden;background:#131c30 center/cover;border:1px solid #ffffff40;box-shadow:0 10px 26px #0007,inset 0 1px 0 #ffffff40;cursor:pointer;color:#fff;font-family:inherit;transition:transform .15s}
.ws-c:active{transform:scale(.96)}
.ws-c::after{content:"";position:absolute;inset:0;background:linear-gradient(#0006,transparent 35%,transparent 55%,#000b)}
.ws-rg{position:absolute;top:8px;left:calc(50% - 21px);width:42px;height:42px;border-radius:50%;padding:3px;background:linear-gradient(135deg,#2f80ff,#a855f7,#ff5e8a);z-index:2;box-shadow:0 0 0 3px #2f80ff44}
.ws-rg.sn{background:#6b7896;box-shadow:none}
.ws-av{width:100%;height:100%;border-radius:50%;border:2px solid #0B1220;display:grid;place-items:center;font-weight:800;font-size:15px;color:#fff;background-size:cover;background-position:center;flex:none;overflow:hidden}
.ws-c b{position:absolute;bottom:8px;inset-inline:8px;z-index:2;text-align:center;font-size:13px;padding:6px 4px;border-radius:16px;background:#ffffff29;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid #ffffff33;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ws-n{position:absolute;bottom:46px;left:50%;transform:translateX(-50%);z-index:2;font-size:11px;padding:1px 8px;border-radius:10px;background:#0008}
.ws-mi{position:absolute;top:14px;inset-inline-end:10px;z-index:2;font-size:12px;width:24px;height:24px;display:grid;place-items:center;border-radius:50%;background:#0007}
.ws-add{background:linear-gradient(#1a2744,#131c30)}.ws-add::after{display:none}
.ws-add i{display:grid;place-items:center;height:68%;font-size:40px;font-style:normal;font-weight:800;color:#fff}
.ws-add u{position:absolute;top:calc(68% - 16px);left:calc(50% - 16px);width:32px;height:32px;border-radius:50%;background:#2f80ff;border:3px solid #ffffff55;text-align:center;line-height:24px;font-size:20px;text-decoration:none;z-index:3}
.ws-L{position:fixed;inset:0;z-index:99999;display:none;flex-direction:column;background:#05080f;color:#fff;font-family:inherit;direction:rtl;perspective:1400px;overflow:hidden;padding-top:env(safe-area-inset-top,0px);max-width:520px;margin:auto}
.ws-L.on{display:flex}
.ws-L::before{content:"";position:absolute;inset:-60px;background:var(--im,none) center/cover;filter:blur(46px) saturate(1.5) brightness(.75);z-index:0}
.ws-L::after{content:"";position:absolute;inset:0;background:#05080f99;z-index:0}
.ws-L>*{position:relative;z-index:1}
.ws-L button{font-family:inherit;color:#fff;cursor:pointer;-webkit-tap-highlight-color:transparent}
.ws-stg{flex:1;margin:8px 10px 0;border-radius:32px 32px 8px 32px;position:relative;overflow:hidden;isolation:isolate;display:grid;place-items:center;border:1px solid #ffffff38;box-shadow:0 24px 70px #000c,inset 0 1px 0 #ffffff55;touch-action:none;user-select:none;-webkit-user-select:none}
.ws-stg::before{content:"";position:absolute;inset:0;background:linear-gradient(#0008,transparent 22%,transparent 70%,#0009);z-index:2;pointer-events:none}
.ws-stg::after{content:"";position:absolute;inset:-40px;background:var(--im,none) center/cover;filter:blur(30px) brightness(.55) saturate(1.3);z-index:-1}
.ws-img{position:absolute;inset:0;background:var(--im,none) center/contain no-repeat;z-index:0;transition:filter .25s}
.ws-txt{position:relative;z-index:1;padding:30px;text-align:center;font-size:28px;font-weight:800;line-height:1.6;text-shadow:0 2px 8px #0006;word-break:break-word;max-width:100%}
.ws-bars{position:absolute;top:12px;inset-inline:18px;display:flex;z-index:4}
.ws-bar{flex:1;height:8px;border-radius:8px;border:1.5px solid #ffffffaa;overflow:hidden;margin-inline-end:-4px}
.ws-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#8cc0ff,#fff)}
.ws-vh{position:absolute;top:26px;inset-inline:12px;z-index:4;display:flex;align-items:center;gap:10px;border-radius:30px;padding:6px 8px;font-weight:700;font-size:15px;text-shadow:0 1px 6px #000;${GL}}
.ws-vh .ws-av{width:38px;height:38px;border:0;box-shadow:0 0 0 2px #fff8}
.ws-vh small{display:block;font-size:11px;opacity:.85;font-weight:400}
.ws-sp{margin-inline-start:auto;display:flex;gap:4px}
.ws-sp button,.ws-ic{width:34px;height:34px;border-radius:50%;background:#ffffff1c;font-size:16px;border:0;padding:0}
.ws-mus{position:absolute;top:96px;left:50%;transform:translateX(-50%);z-index:4;display:flex;gap:8px;align-items:center;white-space:nowrap;max-width:92%;padding:7px 14px;border-radius:22px;font-size:13px;${GL}}
.ws-mus input{width:112px;accent-color:#8cc0ff;direction:ltr}.ws-mus output{font-size:11px;opacity:.78;direction:ltr;min-width:35px;text-align:center}
.ws-mus[hidden]{display:none}
.ws-ly{position:absolute;top:140px;bottom:90px;inset-inline:18px;z-index:4;overflow:auto;padding:16px;border-radius:22px;white-space:pre-wrap;text-align:center;font-size:18px;line-height:2;${GL};background:rgba(0,0,0,.45)}
.ws-ly[hidden]{display:none}
.ws-ly.lrc{top:auto;bottom:70px;max-height:120px;overflow:hidden;font-size:20px;font-weight:700;display:flex;align-items:center;justify-content:center}
.ws-mus .ws-ic{width:28px;height:28px;font-size:14px}.ws-mus #wsMB,.ws-mus #wsMF10{width:34px;font-size:11px;direction:ltr;unicode-bidi:isolate}
.ws-mus::before{content:"\\1F4BF";animation:wsp 3s linear infinite;display:inline-block;font-size:18px}
@keyframes wsp{to{transform:rotate(360deg)}}
.ws-ps .ws-mus::before{animation-play-state:paused}
.ws-cap{position:absolute;bottom:18px;inset-inline:16px;z-index:4;text-align:center;font-size:18px;line-height:1.6;text-shadow:0 1px 6px #000}
.ws-cap span{display:inline-block;padding:8px 16px;border-radius:16px;${GL}}
.ws-bt{padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px))}
.ws-em{display:flex;justify-content:space-between;padding:6px 12px;margin-bottom:8px;border-radius:26px;${GL}}
.ws-em button{font-size:26px;background:none;border:0;transition:.15s}.ws-em button:active{transform:scale(1.5)}
.ws-L input,.ws-L textarea{font-family:inherit}
.ws-rep,.ws-ec{width:100%;border-radius:24px;padding:11px 16px;color:#fff;font-size:15px;min-width:0;outline:0;${GL}}
.ws-rep::placeholder,.ws-ec::placeholder{color:#ffffffb0}
.ws-mine{display:flex;justify-content:space-between;align-items:center;font-size:15px}
.ws-mine button{padding:10px 16px;border-radius:22px;${GL}}
.ws-fly{position:absolute;bottom:130px;font-size:36px;animation:wsf 1.4s forwards;z-index:6;pointer-events:none}
@keyframes wsf{to{transform:translateY(-320px);opacity:0}}
.ws-an{animation:wsa .35s ease-out}@keyframes wsa{from{opacity:.3;transform:scale(.95) translateY(8px)}to{opacity:1;transform:none}}
.ws-an2{animation:wsb .45s cubic-bezier(.2,.8,.2,1)}@keyframes wsb{from{opacity:0;transform:rotateY(-35deg) scale(.88)}to{opacity:1;transform:none}}
.ws-et{position:absolute;top:16px;inset-inline:16px;z-index:5;display:flex;gap:8px}
.ws-et .ws-ic{${GL}}
.ws-tx{position:relative;z-index:3;width:100%;height:60%;background:transparent;border:0;outline:0;color:#fff;font-size:28px;font-weight:800;text-align:center;resize:none;padding:30px}
.ws-sw{position:absolute;bottom:14px;inset-inline:0;display:flex;gap:8px;justify-content:center;z-index:5}
.ws-sw i{width:26px;height:26px;border-radius:50%;border:2px solid #fff6;cursor:pointer}.ws-sw i.on{border-color:#fff}
.ws-fl{display:flex;gap:8px;overflow-x:auto;padding:10px 12px 0;scrollbar-width:none}
.ws-fl button{flex:none;border-radius:18px;padding:7px 14px;font-size:13px;border:0;${GL}}
.ws-fl button.on{background:rgba(47,128,255,.8)}
.ws-bb{display:flex;gap:8px;align-items:center;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px))}
.ws-pv{flex:none;border-radius:18px;padding:9px 12px;font-size:13px;border:0;${GL}}
.ws-send{flex:none;width:48px;height:48px;border-radius:50%;background:#2f80ff;border:0;font-size:20px}
.ws-rr{display:flex;align-items:center;gap:8px}
.ws-rr .ws-rep{flex:1 1 auto}
.ws-rr .ws-send{width:44px;height:44px;font-size:18px}
.ws-shd{position:fixed;inset:0;background:#0008;z-index:100000;display:none}.ws-shd.on{display:block}
.ws-sheet{position:fixed;left:0;right:0;bottom:0;max-width:520px;margin:auto;max-height:78%;overflow:auto;z-index:100001;display:none;padding:14px 16px calc(16px + env(safe-area-inset-bottom,0px));border-radius:30px 30px 0 0;color:#fff;font-family:inherit;direction:rtl;background:rgba(22,32,56,.78);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px);border:1px solid #ffffff2e;border-bottom:0}
.ws-sheet.on{display:block}
.ws-sheet h3{margin:4px 0 10px;font-size:16px}
.ws-gr{width:40px;height:4px;background:#ffffff40;border-radius:3px;margin:0 auto 10px}
.ws-it{display:flex;align-items:center;gap:12px;width:100%;padding:12px 6px;border-radius:12px;text-align:start;font-size:15px;background:none;border:0;color:#fff;cursor:pointer;font-family:inherit}
.ws-it:active{background:#ffffff1a}
.ws-it .ws-cv{width:46px;height:46px;border-radius:12px;display:grid;place-items:center;font-size:20px;flex:none;background:#ffffff1f;overflow:hidden}
.ws-it small{display:block;opacity:.65}
.ws-sheet input[type=search]{width:100%;border-radius:14px;padding:11px 14px;color:#fff;font:inherit;margin-bottom:6px;outline:0;background:#ffffff14;border:1px solid #ffffff2e}
.ws-toast{position:fixed;bottom:100px;left:50%;transform:translateX(-50%);padding:10px 16px;border-radius:14px;font-size:14px;z-index:100002;opacity:0;transition:.3s;pointer-events:none;width:max-content;max-width:90%;color:#fff;font-family:inherit;direction:rtl;${GL}}
.ws-toast.on{opacity:1}
`;

  var clipStart = 0, clipLen = 30, freeSeek = false, hold = false, Dc = 6000, o, root, L, E, MINE = null, groups = [], OTH = [], U, si = 0, raf, t0, el = 0, paused = false, P = {}, au, muted = false, lastU = null;
  var mode, img, bg = 0, tr = null, pv = 0, fi = 0, sending = false;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var nm = function (u) { return u.name || u.username || '؟'; };
  var first = function (u) { return String(nm(u)).trim().charAt(0) || '؟'; };
  var hash = function (s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
  var colOf = function (u) { return COL[hash(u.id) % COL.length]; };
  var safePhotoUrl = function (value) {
    if (typeof value !== 'string') return '';
    try {
      var url = new URL(value, window.location.origin);
      return url.origin === window.location.origin && /^\/uploads\/[a-f0-9]{32}\.(?:jpg|png|gif|webp)$/.test(url.pathname) ? url.pathname : '';
    } catch (_) { return ''; }
  };
  var setAv = function (el, u) {
    var photo = safePhotoUrl(u.avatar);
    if (photo) { el.style.background = 'url("' + photo + '") center/cover'; el.textContent = ''; }
    else { el.style.background = colOf(u); el.textContent = first(u); }
  };
  function ago(t) {
    var m = Math.max(0, Math.floor((Date.now() - new Date(t).getTime()) / 60000));
    if (m < 1) return 'الآن';
    if (m < 60) return m === 1 ? 'منذ دقيقة' : m === 2 ? 'منذ دقيقتين' : 'منذ ' + m + (m <= 10 ? ' دقائق' : ' دقيقة');
    var h = Math.floor(m / 60);
    return h === 1 ? 'منذ ساعة' : h === 2 ? 'منذ ساعتين' : 'منذ ' + h + (h <= 10 ? ' ساعات' : ' ساعة');
  }
  function toast(m) { var t = $('wsT'); t.textContent = m; t.classList.add('on'); setTimeout(function () { t.classList.remove('on'); }, 2200); }

  async function api(p, opt) {
    opt = opt || {};
    var h = Object.assign({ 'Content-Type': 'application/json' }, o.headers ? o.headers() : {});
    var r = await fetch(o.api + p, Object.assign({ credentials: 'include' }, opt, { headers: h }));
    if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  }

  /* ------------------------------ DOM ------------------------------ */
  function build() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    root = document.createElement('div'); root.className = 'ws-root';
    root.innerHTML =
      '<div class="ws-L" id="wsV"><div class="ws-stg" id="wsS"><div class="ws-img" id="wsI"></div><div class="ws-txt" id="wsX"></div><div class="ws-bars" id="wsB"></div>' +
      '<div class="ws-vh"><div class="ws-av" id="wsA"></div><div><span id="wsN"></span><small id="wsM"></small></div><div class="ws-sp"><button id="wsMu" aria-label="كتم الصوت">🔊</button><button id="wsMo" aria-label="خيارات أكتر">⋯</button><button id="wsCl" aria-label="قفل الستوري">✕</button></div></div>' +
      '<div class="ws-mus" id="wsMs" hidden><span id="wsMt"></span><input id="wsMP" type="range" min="0" max="30" step="0.1" value="0" aria-label="موضع مقطع الأغنية"><button type="button" id="wsMB" class="ws-ic" aria-label="رجوع ١٠ ثواني">-10</button><button type="button" id="wsMF10" class="ws-ic" aria-label="تقديم ١٠ ثواني">+10</button><output id="wsMO">0:00</output><button type="button" id="wsLyB" hidden class="ws-ic" aria-label="الكلمات">📝</button></div><div class="ws-ly" id="wsLy" hidden></div><div class="ws-cap" id="wsC"></div></div>' +
      '<div class="ws-bt" id="wsBt"><div class="ws-em" id="wsEm"></div><div class="ws-rr"><input class="ws-rep" id="wsR" autocomplete="off" enterkeyhint="send"><button class="ws-send" id="wsRS" type="button" aria-label="ابعت الرد">➤</button></div></div>' +
      '<div class="ws-bt ws-mine" id="wsMine"><button id="wsVw">👁 <span id="wsVc">0</span> مشاهدة</button><button id="wsDl">🗑 حذف</button></div></div>' +
      '<div class="ws-L" id="wsE"><div class="ws-stg" id="wsES"><div class="ws-img" id="wsEI"></div><div class="ws-et"><button class="ws-ic" id="wsEX" aria-label="اقفل المحرر">✕</button><div class="ws-sp"><button class="ws-ic" id="wsEM" aria-label="اختار أغنية">🎵</button></div></div>' +
      '<div class="ws-mus" id="wsEMU" hidden><span id="wsEMT"></span></div><textarea class="ws-tx" id="wsTX" placeholder="اكتب حاجة..." maxlength="300"></textarea><div class="ws-sw" id="wsSW"></div></div>' +
      '<div class="ws-fl" id="wsFL"></div><div class="ws-bb"><input class="ws-ec" id="wsEC" placeholder="أضف تعليق..." maxlength="200"><button class="ws-pv" id="wsPV" aria-label="غيّر مين يشوف الستوري"></button><button class="ws-send" id="wsSD" aria-label="انشر الستوري">➤</button></div></div>' +
      '<div class="ws-shd" id="wsSHD"></div><div class="ws-sheet" id="wsSH"></div><div class="ws-toast" id="wsT"></div>' +
      '<input type="file" id="wsFG" accept="image/*" hidden><input type="file" id="wsFC" accept="image/*" capture="environment" hidden><input type="file" id="wsMF" accept="audio/*" hidden>';
    document.body.appendChild(root);
    L = $('wsV'); E = $('wsE');
    $('wsEm').innerHTML = EMO.map(function (e) { return '<button>' + e + '</button>'; }).join('');
    $('wsEm').querySelectorAll('button').forEach(function (b) { b.onclick = function () { react(b.textContent); }; });
    $('wsCl').onclick = closeV; $('wsMu').onclick = toggleMute; $('wsMo').onclick = moreMenu; $('wsVw').onclick = viewersSheet; $('wsDl').onclick = delAsk;
    $('wsR').onfocus = function () { setP('s', true); }; $('wsR').onblur = function () { setP('s', false); };
    $('wsR').onkeydown = function (e) { if (e.key === 'Enter') sendReply($('wsR').value); };
    // زرار إرسال ظاهر جنب خانة الرد: الكيبورد على الموبايل مش بيبعت بـ Enter، فمكانش فيه طريقة تبعت الرد.
    $('wsRS').onclick = function () { sendReply($('wsR').value); };
    $('wsSHD').onclick = closeSh;
    gestures();
    $('wsEX').onclick = closeEd; $('wsEM').onclick = pickMusic; $('wsEMU').onclick = pickMusic;
    $('wsMP').oninput = function () { if (au) { freeSeek = true; hold = true; au.currentTime = Number(this.value) || 0; updateMusicProgress(); } };
    function nudge(d) { if (!au) return; freeSeek = true; hold = true; var dur = isFinite(au.duration) ? au.duration : 1e9; au.currentTime = Math.max(0, Math.min(dur - 0.1, au.currentTime + d)); updateMusicProgress(); }
    $('wsMB').onclick = function () { nudge(-10); }; $('wsMF10').onclick = function () { nudge(10); };
    $('wsPV').onclick = function () { pv = (pv + 1) % AUD.length; paintE(); };
    $('wsSD').onclick = publish;
    $('wsFG').onchange = loadImg; $('wsFC').onchange = loadImg;
    document.addEventListener('keydown', function (e) {
      if (!L.classList.contains('on')) return;
      if (e.key === 'Escape') closeV(); else if (e.key === 'ArrowRight') prevS(); else if (e.key === 'ArrowLeft') nextS();
    });
  }

  /* ----------------------------- التراي ----------------------------- */
  function muted_() { try { return JSON.parse(localStorage.getItem('ws_muted') || '[]'); } catch (e) { return []; } }
  function others() {
    var mu = muted_();
    var a = groups.filter(function (g) { return g !== MINE && mu.indexOf(String(g.user.id)) < 0; });
    var seen = function (g) { return g.stories.every(function (s) { return s.viewed; }); };
    return a.filter(function (g) { return !seen(g); }).concat(a.filter(seen));
  }
  function tray() {
    var h = '<div class="ws-c ws-add" data-a="new"><i>' + esc(first(o.meUser || { id: o.me.id, name: o.me.name || o.me.username }))
      + '</i><u>+</u><b>' + (MINE ? 'أضف قصة' : 'إنشاء قصة') + '</b></div>';
    var list = (MINE ? [MINE] : []).concat(others());
    list.forEach(function (g) {
      var l = g.stories[g.stories.length - 1], seen = g.stories.every(function (s) { return s.viewed; }), mine = g === MINE;
      var photo = safePhotoUrl(l.media);
      var bgs = photo ? 'url("' + photo + '")' : G[l.bg || 0];
      h += '<div class="ws-c" data-id="' + esc(g.user.id) + '" style="background:' + bgs + ' center/cover"><div class="ws-rg' + (seen ? ' sn' : '') + '"><div class="ws-av" data-av="' + esc(g.user.id) + '"></div></div>' +
        (l.music_url ? '<span class="ws-mi">🎵</span>' : '') + (g.stories.length > 1 ? '<span class="ws-n">' + g.stories.length + ' قصص</span>' : '') +
        '<b>' + (mine ? 'قصتك' : esc(nm(g.user))) + '</b></div>';
    });
    o.mountEl.innerHTML = '<div class="ws-sr">' + h + '</div>';
    o.mountEl.querySelectorAll('.ws-av').forEach(function (a) {
      var g = list.find(function (x) { return String(x.user.id) === a.dataset.av; }); if (g) setAv(a, g.user);
    });
    o.mountEl.querySelectorAll('.ws-c').forEach(function (c) {
      c.onclick = function () {
        if (c.dataset.a === 'new') return newSheet();
        var g = list.find(function (x) { return String(x.user.id) === c.dataset.id; }); if (g) openV(g);
      };
    });
  }
  async function load() {
    var d = await api('');
    groups = d.groups || [];
    MINE = groups.find(function (g) { return String(g.user.id) === String(o.me.id); }) || null;
    tray();
  }

  /* ----------------------------- الموسيقى ----------------------------- */
  function fmtSec(v) { v = Math.max(0, Math.floor(Number(v) || 0)); return Math.floor(v / 60) + ':' + String(v % 60).padStart(2, '0'); }
  function updateMusicProgress() {
    if (!au || !$('wsMP')) return;
    var ct = Number(au.currentTime) || 0, dur = isFinite(au.duration) ? au.duration : 0;
    if (dur && Number($('wsMP').max) !== Math.floor(dur)) $('wsMP').max = Math.floor(dur);
    $('wsMP').value = ct; $('wsMO').textContent = fmtSec(ct);
    if (!freeSeek && ct >= clipStart + clipLen) au.pause();
  }
  function playM(url, start, len) {
    if (!au) { au = new Audio(); au.preload = 'metadata'; au.addEventListener('timeupdate', updateMusicProgress); au.addEventListener('timeupdate', tickLy); }
    if (!url) { au.pause(); return; }
    au.muted = muted;
    clipStart = Number(start) || 0; clipLen = Math.max(1, Math.min(30, Number(len) || 30)); freeSeek = false; hold = false;
    if (au.getAttribute('data-u') !== url) { au.src = url; au.setAttribute('data-u', url); }
    try { au.currentTime = clipStart; } catch (e) {}
    if (window.WaslaAudio) window.WaslaAudio.own(au);
    au.addEventListener('loadedmetadata', function f() { au.removeEventListener('loadedmetadata', f); if (Math.abs(au.currentTime - clipStart) > 1) au.currentTime = clipStart; });
    au.play().catch(function () {});
  }
  function parseLrc(t) {
    var out = [], re = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
    String(t || '').split(/\r?\n/).forEach(function (ln) {
      var m, times = [], last = 0; re.lastIndex = 0;
      while ((m = re.exec(ln))) { times.push(Number(m[1]) * 60 + Number(m[2])); last = re.lastIndex; }
      var tx = ln.slice(last).trim(); if (times.length && tx) times.forEach(function (x) { out.push({ t: x, x: tx }); });
    });
    return out.sort(function (a, b) { return a.t - b.t; });
  }
  var LRC = null;
  function showLy(s) {
    var box = $('wsLy'), b = $('wsLyB'), ly = s.music_url && s.music_lyrics ? String(s.music_lyrics) : '';
    LRC = null; box.hidden = true; box.classList.remove('lrc'); box.textContent = ''; b.hidden = !ly;
    if (!ly) return;
    var parsed = parseLrc(ly);
    if (parsed.length > 1) { LRC = parsed; box.classList.add('lrc'); box.hidden = false; }
    else { box.textContent = ly.replace(/\[[^\]]*\]/g, ''); }
    b.onclick = function () { box.hidden = !box.hidden; };
  }
  function tickLy() {
    if (!LRC || !au) return;
    var pos = Number(au.currentTime) || 0, cur = '';
    for (var i = 0; i < LRC.length; i++) { if (LRC[i].t <= pos + 0.15) cur = LRC[i].x; else break; }
    var box = $('wsLy'); if (box.textContent !== cur) box.textContent = cur;
  }
  function toggleMute() {
    // الكتم بغيّر الصوت بس: مفيش إعادة تحميل ولا رجوع لأول الأغنية.
    muted = !muted;
    $('wsMu').textContent = muted ? '🔇' : '🔊';
    $('wsMu').setAttribute('aria-label', muted ? 'شغّل الصوت' : 'كتم الصوت');
    if (au) au.muted = muted;
    var s = U && U.stories ? U.stories[si] : null;
    if (!muted && s && s.music_url && (!au || !au.getAttribute('data-u'))) playM(s.music_url);
  }

  /* ----------------------------- العارض ----------------------------- */
  function setP(k, v) {
    P[k] = v; var p = !!(P.p || P.s); if (p === paused) return; paused = p;
    L.classList.toggle('ws-ps', p);
    if (au) { if (p) au.pause(); else if (L.classList.contains('on') && !muted && U && U.stories[si] && U.stories[si].music_url) au.play().catch(function () {}); }
  }
  function openV(g) {
    OTH = g === MINE ? [MINE] : others();
    U = g; si = Math.max(0, g.stories.findIndex(function (s) { return !s.viewed; })); if (g === MINE) si = 0;
    P = {}; paused = false; lastU = null;
    $('wsBt').style.display = g === MINE ? 'none' : 'block'; $('wsMine').style.display = g === MINE ? 'flex' : 'none';
    L.classList.add('on'); show();
  }
  function show() {
    var s = U.stories[si], me = U === MINE, stg = $('wsS'), photo = safePhotoUrl(s.media);
    L.style.setProperty('--im', photo ? 'url("' + photo + '")' : 'none');
    L.style.background = photo ? '#05080f' : G[s.bg || 0];
    stg.style.background = photo ? '#000' : G[s.bg || 0];
    window.WaslaLinks.set($('wsX'), s.text || ''); $('wsX').style.display = s.text ? 'block' : 'none';
    $('wsC').innerHTML = s.caption ? '<span>' + window.WaslaLinks.html(esc(s.caption)) + '</span>' : '';
    setAv($('wsA'), U.user); $('wsN').textContent = me ? 'قصتك' : nm(U.user); $('wsM').textContent = ago(s.created_at);
    $('wsR').placeholder = 'رد على ' + nm(U.user) + '...';
    $('wsB').innerHTML = U.stories.map(function (_, k) { return '<div class="ws-bar"><i style="width:' + (k < si ? 100 : 0) + '%"></i></div>'; }).join('');
    showLy(s);
    $('wsMs').hidden = !s.music_url; if (s.music_url) { $('wsMt').textContent = s.music_name || 'موسيقى'; $('wsMP').max = 30; $('wsMP').value = 0; $('wsMO').textContent = fmtSec(s.music_start || 0); }
    if (me) $('wsVc').textContent = s.view_count || 0;
    else if (!s.viewed) { s.viewed = true; api('/' + s.id + '/view', { method: 'POST' }).catch(function () {}); }
    var cls = lastU !== U ? 'ws-an2' : 'ws-an'; lastU = U;
    stg.classList.remove('ws-an', 'ws-an2'); void stg.offsetWidth; stg.classList.add(cls);
    playM(s.music_url, s.music_start || 0, s.music_len || 30); Dc = s.music_url ? Math.max(D, (s.music_len || 30) * 1000 + 600) : D; el = 0; t0 = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
  }
  function tick(n) {
    if (!paused) {
      if (!hold) el += n - t0; var b = $('wsB').children[si]; if (b) b.firstChild.style.width = Math.min(100, el / Dc * 100) + '%';
      if (el >= Dc) { t0 = n; return nextS(); }
    }
    t0 = n; raf = requestAnimationFrame(tick);
  }
  // ترتيب مسلسل واحد: قصة 1 أحمد ← قصة 2 أحمد ← قصة 1 سارة ... والرجوع بنفس الترتيب بالعكس
  function nextS() {
    if (si < U.stories.length - 1) { si++; return show(); }
    var k = OTH.indexOf(U); if (k >= 0 && k < OTH.length - 1) { U = OTH[k + 1]; si = 0; show(); } else closeV();
  }
  function prevS() {
    if (si > 0) { si--; return show(); }
    var k = OTH.indexOf(U); if (k > 0) { U = OTH[k - 1]; si = U.stories.length - 1; } show();
  }
  function stepU(d) { var j = OTH.indexOf(U) + d; if (j >= 0 && j < OTH.length) { U = OTH[j]; si = 0; show(); } else closeV(); }
  function closeV() { cancelAnimationFrame(raf); if (au) au.pause(); L.classList.remove('on'); tray(); load().catch(function () {}); }
  function gestures() {
    var s = $('wsS'), dx = null, dy, tm, held;
    s.onpointerdown = function (e) { if (e.target.closest('button')) return; dx = e.clientX; dy = e.clientY; held = false; tm = setTimeout(function () { held = true; setP('p', true); }, 250); };
    s.onpointerup = function (e) {
      if (dx == null) return; clearTimeout(tm); setP('p', false);
      var mx = e.clientX - dx, my = e.clientY - dy; dx = null;
      if (my > 90 && Math.abs(my) > Math.abs(mx)) return closeV();
      if (!held && Math.abs(mx) > 60 && Math.abs(mx) > Math.abs(my)) return stepU(mx < 0 ? 1 : -1);
      if (held || Math.abs(mx) > 15 || Math.abs(my) > 15) return;
      var w = s.getBoundingClientRect(); (e.clientX - w.left) > w.width * .65 ? prevS() : nextS();
    };
    s.onpointercancel = function () { clearTimeout(tm); setP('p', false); dx = null; };
  }
  async function sendReply(text) {
    text = String(text || '').trim(); if (!text) return;
    $('wsR').value = ''; $('wsR').blur();
    try { await o.onReply(U.stories[si], U.user, text); toast('اتبعتت لـ ' + nm(U.user)); } catch (e) { toast('معرفناش نبعت الرد'); }
  }
  function react(emo) {
    var f = document.createElement('div'); f.className = 'ws-fly'; f.textContent = emo; f.style.left = (25 + Math.random() * 50) + '%';
    $('wsS').appendChild(f); setTimeout(function () { f.remove(); }, 1400); sendReply(emo);
  }

  /* ----------------------------- الشيتس ----------------------------- */
  function sheet(h, bind) { $('wsSH').innerHTML = '<div class="ws-gr"></div>' + h; $('wsSH').classList.add('on'); $('wsSHD').classList.add('on'); if (bind) bind(); }
  function closeSh() { $('wsSH').classList.remove('on'); $('wsSHD').classList.remove('on'); setP('s', false); }
  function item(id, ic, t, sm) { return '<button class="ws-it" id="' + id + '"><span class="ws-cv">' + ic + '</span><div>' + t + (sm ? '<small>' + sm + '</small>' : '') + '</div></button>'; }
  function moreMenu() {
    setP('s', true); var me = U === MINE;
    sheet(me ? item('m1', '🗑', 'حذف القصة') : item('m1', '🔕', 'كتم قصص ' + esc(nm(U.user)), 'مش هتظهرلك في الأول') + item('m2', '🚩', 'بلّغ عن القصة'), function () {
      $('m1').onclick = function () { closeSh(); if (me) delAsk(); else { var a = muted_(); a.push(String(U.user.id)); localStorage.setItem('ws_muted', JSON.stringify(a)); toast('اتكتمت قصص ' + nm(U.user)); closeV(); } };
      if ($('m2')) $('m2').onclick = function () { closeSh(); if (o.onReport) o.onReport(U.stories[si], U.user); toast('وصلنا البلاغ'); };
    });
  }
  function delAsk() {
    setP('s', true);
    sheet('<h3>تحذف القصة دي؟</h3>' + item('y', '🗑', 'احذف') + item('n', '↩️', 'إلغاء'), function () {
      $('n').onclick = closeSh;
      $('y').onclick = async function () {
        closeSh(); var s = U.stories[si];
        try { await api('/' + s.id, { method: 'DELETE' }); } catch (e) { return toast('معرفناش نحذف'); }
        U.stories.splice(si, 1);
        if (!U.stories.length) { groups = groups.filter(function (g) { return g !== U; }); MINE = null; closeV(); } else { si = Math.min(si, U.stories.length - 1); show(); }
        toast('اتحذفت القصة');
      };
    });
  }
  async function viewersSheet() {
    setP('s', true); var s = U.stories[si];
    sheet('<h3>👁 جاري التحميل...</h3>');
    try {
      var d = await api('/' + s.id + '/viewers'), v = d.viewers || [];
      sheet('<h3>👁 ' + v.length + ' شافوا قصتك</h3>' + (v.map(function (x, i) {
        return '<div class="ws-it"><span class="ws-cv" data-i="' + i + '"></span><div>' + esc(nm(x.user)) + '<small>' + ago(x.viewed_at) + '</small></div></div>';
      }).join('') || '<div class="ws-it">لسه محدش شاف</div>'), function () {
        $('wsSH').querySelectorAll('.ws-cv').forEach(function (c) { var u = v[+c.dataset.i].user; setAv(c, u); c.style.color = '#fff'; });
      });
    } catch (e) { closeSh(); toast('معرفناش نجيب المشاهدين'); }
  }

  /* ----------------------------- الإنشاء ----------------------------- */
  function newSheet() {
    // النشر بقى نافذة واحدة جوه الشل: القصة بتتعمل من نفس صفحة النشر زي الريل والمنشور.
    if (window.WaslaPublish) return window.WaslaPublish.open('story');
    location.href = '/publish?type=story';
  }
  function loadImg(e) {
    var f = e.target.files[0]; e.target.value = ''; if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      var im = new Image();
      im.onload = function () {
        var k = Math.min(1, 1080 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        img = c.toDataURL('image/jpeg', .82); closeSh(); openEd('photo');
      };
      im.onerror = function () { toast('الصورة دي مش مدعومة'); }; im.src = r.result;
    };
    r.readAsDataURL(f);
  }
  function openEd(m) { mode = m; tr = null; pv = 0; bg = 0; fi = 0; $('wsTX').value = ''; $('wsEC').value = ''; E.classList.add('on'); paintE(); }
  function closeEd() { if (au) au.pause(); E.classList.remove('on'); }
  function paintE() {
    var t = mode === 'text';
    $('wsES').style.background = t ? G[bg] : '#000'; E.style.setProperty('--im', t ? 'none' : "url('" + img + "')"); E.style.background = t ? G[bg] : '#05080f';
    $('wsEI').style.filter = FIL[fi][1];
    $('wsTX').style.display = t ? 'block' : 'none'; $('wsSW').style.display = t ? 'flex' : 'none'; $('wsEC').style.display = t ? 'none' : 'block';
    $('wsSW').innerHTML = G.map(function (g, i) { return '<i class="' + (i === bg ? 'on' : '') + '" style="background:' + g + '" data-i="' + i + '"></i>'; }).join('');
    $('wsSW').querySelectorAll('i').forEach(function (i) { i.onclick = function () { bg = +i.dataset.i; paintE(); }; });
    $('wsEMU').hidden = !tr; if (tr) $('wsEMT').textContent = tr.name + ' • ' + fmtSec(tr.start || 0) + ' + ' + (tr.len || 30) + 'ث'; $('wsPV').textContent = AUD[pv][1];
    $('wsFL').style.display = t ? 'none' : 'flex';
    $('wsFL').innerHTML = FIL.map(function (f, i) { return '<button class="' + (i === fi ? 'on' : '') + '" data-i="' + i + '">' + f[0] + '</button>'; }).join('');
    $('wsFL').querySelectorAll('button').forEach(function (b) { b.onclick = function () { fi = +b.dataset.i; paintE(); }; });
  }
  async function pickMusic() {
    var tracks = [], canManage = false; try { var md = await api('/music'); tracks = md.tracks || []; canManage = !!md.can_manage; } catch (e) {}
    sheet('<h3>🎵 اختار من مكتبة وصلة</h3><input type="search" id="wsQ" placeholder="ابحث باسم الأغنية أو الفنان أو كلمة من الكلمات..."><div id="wsTL"></div>' + item('wsNo', '🚫', 'بدون أغنية', 'إزالة المقطع') + (canManage ? item('wsPublish', '⬆️', 'انشر أغنية في المكتبة', 'العنوان والكلمات والمقطع') : ''), function () {
      var draw = function () {
        var q = $('wsQ').value.trim();
        var found = tracks.filter(function (t) { var z = (t.name + ' ' + (t.artist || '') + ' ' + (t.lyrics || '')).toLocaleLowerCase(); return !q || z.indexOf(q.toLocaleLowerCase()) >= 0; });
        $('wsTL').innerHTML = found.map(function (t, i) { var hit = q ? ' • تطابق في الكلمات' : ''; return item('wsT' + i, '🎶', esc(t.name), esc((t.artist || 'وصلة') + hit)); }).join('') || '<div class="ws-it"><small>مفيش أغنية بالاسم ده في مكتبة وصلة.</small></div>';
        found.forEach(function (t, i) {
          $('wsT' + i).onclick = function () { tr = { id: t.id, name: t.name, url: t.url, lyrics: t.lyrics, start: 0, len: 30 }; closeSh(); paintE(); pickClip(); };
        });
      };
      draw(); $('wsQ').oninput = draw;
      $('wsNo').onclick = function () { tr = null; if (au) au.pause(); closeSh(); paintE(); };
      if ($('wsPublish')) $('wsPublish').onclick = function () { closeSh(); publishMusic(); };
    });
  }
  function pickClip() {
    if (!tr) return;
    var a = new Audio(); a.preload = 'auto'; a.src = tr.url; var lastSeek = 0; var prev = null, dur = 0;
    function stop() { try { a.pause(); } catch (e) {} clearTimeout(prev); }
    sheet('<h3>✂️ اختار المقطع (لحد ٣٠ ثانية)</h3><div class="ws-it"><div><b>' + esc(tr.name) + '</b><small id="wsCLs"></small></div></div>' +
      '<small>بداية المقطع</small><input type="range" id="wsCR" min="0" max="0" step="1" value="0" style="width:100%;direction:ltr;accent-color:#8cc0ff">' +
      '<small>طول المقطع: <span id="wsCLn">30</span> ثانية</small><input type="range" id="wsCL" min="1" max="30" step="1" value="30" style="width:100%;direction:ltr;accent-color:#8cc0ff">' +
      '<div style="display:flex;gap:8px;margin-top:12px"><button type="button" id="wsCB" style="direction:ltr;unicode-bidi:isolate;border:0;border-radius:14px;padding:12px 14px;background:rgba(255,255,255,.14);color:#fff;font:inherit;font-weight:700;cursor:pointer">-10</button><button type="button" id="wsCP" style="flex:1;border:0;border-radius:14px;padding:12px 14px;background:rgba(255,255,255,.14);color:#fff;font:inherit;font-weight:700;cursor:pointer">▶ جرّب المقطع</button><button type="button" id="wsCF" style="direction:ltr;unicode-bidi:isolate;border:0;border-radius:14px;padding:12px 14px;background:rgba(255,255,255,.14);color:#fff;font:inherit;font-weight:700;cursor:pointer">+10</button></div>' +
      '<button type="button" id="wsCOk" style="width:100%;margin-top:10px;border:0;border-radius:14px;padding:12px 14px;background:rgba(255,255,255,.14);color:#fff;font:inherit;font-weight:700;cursor:pointer;background:#2f80ff">تمام ✓</button>', function () {
      var r = $('wsCR'), l = $('wsCL');
      function lab() { var v = Number(r.value) || 0, n = Number(l.value) || 30; $('wsCLn').textContent = n; $('wsCLs').textContent = 'من ' + fmtSec(v) + ' إلى ' + fmtSec(v + n) + (dur ? ' (طول الأغنية ' + fmtSec(dur) + ')' : ''); }
      function fit() { if (!dur) return; var n = Math.max(1, Math.min(30, Number(l.value) || 30)); r.max = Math.max(0, Math.floor(dur) - n); if (Number(r.value) > Number(r.max)) r.value = r.max; }
      function endAt() { return (Number(r.value) || 0) + (Number(l.value) || 30); }
      a.addEventListener('timeupdate', function () { if (!a.paused && a.currentTime >= endAt()) stop(); });
      a.addEventListener('loadedmetadata', function () { dur = a.duration || 0; l.max = Math.max(1, Math.min(30, Math.floor(dur))); l.value = Math.min(Number(l.value), tr.len || 30, Number(l.max)); fit(); r.value = Math.min(tr.start || 0, r.max); lab(); a.currentTime = Number(r.value) || 0; a.play().catch(function () {}); });
      // moving the start slider jumps the audio right away
      function pstart() { if (window.WaslaAudio) window.WaslaAudio.own(a); a.play().catch(function () {}); }
      r.oninput = function () { lab(); var n = Date.now(); if (n - lastSeek > 120) { lastSeek = n; a.currentTime = Number(r.value) || 0; } if (a.paused) pstart(); };
      r.onchange = function () { a.currentTime = Number(r.value) || 0; };
      l.oninput = function () { fit(); lab(); a.currentTime = Number(r.value) || 0; };
      function seek(d) { var v = Math.max(0, Math.min(Number(r.max) || 0, (Number(r.value) || 0) + d)); r.value = v; lab(); a.currentTime = v; if (a.paused) pstart(); }
      $('wsCB').onclick = function () { seek(-10); }; $('wsCF').onclick = function () { seek(10); };
      $('wsCP').onclick = function () { a.currentTime = Number(r.value) || 0; pstart(); };
      $('wsCOk').onclick = function () { tr.start = Number(r.value) || 0; tr.len = Number(l.value) || 30; stop(); closeSh(); paintE(); toast('المقطع اتختار'); };
    });
    $('wsSHD').addEventListener('click', stop, { once: true });
  }
  function publishMusic() {
    sheet('<h3>نشر أغنية في مكتبة وصلة</h3><input id="wsMTi" placeholder="اسم الأغنية" maxlength="120"><input id="wsMA" placeholder="الفنان" maxlength="120"><textarea id="wsML" placeholder="الصق كلمات الأغنية هنا — يمكن البحث بها لاحقًا" maxlength="10000" style="width:100%;min-height:130px;border-radius:14px;padding:12px;color:#fff;background:#ffffff14;border:1px solid #ffffff2e;outline:0"></textarea><button class="ws-it" id="wsPickFile">🎧 اختر ملف الأغنية من جهازك</button><small id="wsFileName">لسه مختارتش ملف</small><button class="ws-send" id="wsPublishNow" style="width:100%;margin-top:12px;border-radius:18px">نشر في المكتبة</button>', function () {
      var file = null;
      $('wsPickFile').onclick = function () { $('wsMF').click(); };
      $('wsMF').onchange = function (e) { file = e.target.files[0] || null; $('wsFileName').textContent = file ? file.name : 'لسه مختارتش ملف'; };
      $('wsPublishNow').onclick = function () {
        if (!file || !$('wsMTi').value.trim()) return toast('اكتب اسم الأغنية واختر الملف');
        if (file.size > 20 * 1024 * 1024) return toast('حجم الأغنية أكبر من 20 ميجا');
        var rd = new FileReader(); rd.onload = async function () {
          try { await api('/music', { method: 'POST', body: JSON.stringify({ title: $('wsMTi').value.trim(), artist: $('wsMA').value.trim(), lyrics: $('wsML').value, audio: rd.result }) }); closeSh(); toast('الأغنية اتنشرت في مكتبة وصلة'); }
          catch (e) { toast(e.status === 403 ? 'النشر متاح لمدير مكتبة وصلة فقط' : 'تعذر نشر الأغنية'); }
        }; rd.readAsDataURL(file);
      };
    });
  }
  function bake() {
    if (!fi) return Promise.resolve(img);
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () { var c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var x = c.getContext('2d'); x.filter = FIL[fi][1]; x.drawImage(im, 0, 0); res(c.toDataURL('image/jpeg', .85)); };
      im.src = img;
    });
  }
  async function publish() {
    if (sending) return;
    var body = { kind: mode, audience: AUD[pv][0], caption: $('wsEC').value.trim() };
    if (mode === 'text') { body.text = $('wsTX').value.trim(); body.bg = bg; if (!body.text) return toast('اكتب حاجة الأول'); }
    else body.image = await bake();
    if (tr && tr.id) { body.music_id = tr.id; body.music_start = Math.floor(tr.start || 0); body.music_len = Math.floor(tr.len || 30); }
    sending = true; $('wsSD').style.opacity = .5;
    try {
      await api('', { method: 'POST', body: JSON.stringify(body) });
      closeEd(); await load(); var sr = o.mountEl.querySelector('.ws-sr'); if (sr) sr.scrollLeft = 0; toast('اتشاركت قصتك');
    } catch (e) { toast(e.status === 429 ? 'وصلت للحد الأقصى للقصص النهارده' : 'معرفناش ننشر القصة'); }
    sending = false; $('wsSD').style.opacity = 1;
  }

  window.WaslaStories = {
    init: function (opts) {
      o = Object.assign({ api: '/api/stories', onReply: function () { return Promise.reject(new Error('onReply مش متوصل')); } }, opts);
      o.mountEl = typeof o.mount === 'string' ? document.querySelector(o.mount) : o.mount;
      if (!o.mountEl) throw new Error('WaslaStories: mount مش موجود');
      build(); return load().then(function () { return { reload: load, create: newSheet }; });
    }
  };
})();
