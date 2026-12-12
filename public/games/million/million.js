(() => {
  'use strict';
  const BASE = '/api/games/million';
  const script = document.currentScript;
  const css = new URL('million.css?v=1', script.src);
  const fmt = new Intl.NumberFormat('en-US');
  const letters = ['أ', 'ب', 'ج', 'د'];
  const help = { half: ['½', 'حذف إجابتين'], audience: ['▥', 'رأي الجمهور'], swap: ['↻', 'تبديل السؤال'] };
  let root, content, status, soundButton, room, busy = false, pollBusy = false, muted = false, timer, clock, actionSeq = 0, stamp = 0, ac, seen = false;
  const make = (tag, classes, text, attrs = {}) => {
    const el = document.createElement(tag);
    if (classes) el.className = classes;
    if (text != null) el.textContent = text;
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const button = (text, fn, cls = 'qm-button') => {
    const el = make('button', cls, text, { type: 'button' }); el.onclick = fn; return el;
  };
  const number = value => make('bdi', 'qm-tabular', fmt.format(value), { dir: 'ltr' });
  function tone(ok = true) {
    if (muted) return;
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)();
      ac.resume().catch(() => {});
      const osc = ac.createOscillator(), gain = ac.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(ok ? 560 : 250, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(ok ? 840 : 155, ac.currentTime + .14);
      gain.gain.value = .065; gain.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .2);
      osc.connect(gain); gain.connect(ac.destination); osc.start(); osc.stop(ac.currentTime + .21);
    } catch (_) {}
  }
  function notify(text = '') { if (status) status.textContent = text; }
  const ERRORS = { not_ready: 'تحدي المليون لسه مش متاح. جرّب بعد ما بنك الأسئلة يتثبّت.', room_not_found: 'الغرفة مش موجودة أو اتقفلت.', active_match: 'عندك جولة شغالة بالفعل.', room_unavailable: 'الغرفة كاملة أو الجولة بدأت.', waiting_for_opponent: 'استنى صاحبك أو اختار اللعب ضد بوت.', question_closed: 'وقت السؤال خلص. بنحمّل اللي بعده.', already_answered: 'إجابتك اتسجلت بالفعل.', used_lifeline: 'استخدمت المساعدة دي قبل كده.' };
  async function api(path, body) {
    const response = await fetch(BASE + path, body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Object.assign(Error(ERRORS[data.error] || 'الطلب ما تمّش. جرّب تاني.'), { code: data.error });
    return data;
  }
  function sig(v) {
    if (!v) return '';
    return JSON.stringify([v.phase, v.question?.token, v.players, v.used, v.removed, v.audience, v.answer]);
  }
  function adopt(next) {
    if (!root) return;
    const changed = sig(next) !== sig(room);
    const finished = room?.phase !== 'done' && next?.phase === 'done';
    room = next; stamp = performance.now();
    if (changed) {
      const prevFocus = document.activeElement?.dataset?.choice;
      if (finished) {
        // إيقاع النهاية: شاشة النتيجة بعد ٤٠٠ مللي من آخر حدث، والعدّاد والمكافآت جوه result()
        const delay = window.WaslaOutro ? window.WaslaOutro.timings.resultDelayMs : 400;
        setTimeout(() => { if (root) render(); }, delay);
        // قرار عمرو: مفيش نغمة عند كشف كل سؤال. صوت واحد بس عند نهاية الجولة.
        tone();
      } else {
        render();
        if (prevFocus !== undefined) content.querySelector(`[data-choice="${prevFocus}"]:not(:disabled)`)?.focus();
      }
    }
    syncClock();
  }
  async function poll() {
    if (!root || busy || pollBusy || !room || room.phase === 'done') return;
    pollBusy = true;
    const seq = actionSeq, current = root;
    try {
      const r = await api(`/match/${room.code}`);
      if (root === current && seq === actionSeq) { notify(); adopt(r.match); }
    } catch (e) {
      if (root === current && seq === actionSeq) {
        if (e.code === 'room_not_found') adopt(null);
        notify(e.code === 'room_not_found' ? e.message : 'الاتصال انقطع. بنحاول نرجع للجولة…');
      }
    } finally { pollBusy = false; }
  }
  async function request(path, payload) {
    if (busy) return;
    busy = true; actionSeq++;
    const current = root;
    content.setAttribute('aria-busy', 'true');
    notify('');
    try {
      const data = await api(path, payload);
      if (root === current) adopt(data.match);
    } catch (e) { if (root === current) notify(e instanceof TypeError ? 'اتصالك ضعيف. جرّب تاني.' : e.message); }
    finally { if (root === current) { busy = false; content.removeAttribute('aria-busy'); } }
  }
  function action(type, choice) {
    if (!room?.question) return;
    return request(`/match/${room.code}/act`, { type, choice, token: room.question.token });
  }
  function syncClock() {
    const count = root?.querySelector('.qm-count');
    if (!count || room?.leftMs == null) return;
    const t = Math.max(0, room.leftMs - (performance.now() - stamp));
    count.textContent = String(Math.ceil(t / 1000));
    count.classList.toggle('hot', t < 8000);
    count.style.setProperty('--fill', `${Math.max(0, Math.min(1, t / 30000)) * 100}%`);
  }
  function players() {
    const row = make('div', 'qm-players');
    for (const p of room.players) {
      const chip = make('div', 'qm-player');
      const face = make('span', 'qm-avatar' + (p.bot ? ' bot' : ''), p.name?.trim().slice(0, 1) || '؟', { 'aria-hidden': 'true' });
      const text = make('span', 'qm-identity'); text.append(make('strong', null, p.self ? 'إنت' : p.name), make('small', null, p.bot ? 'بوت' : p.locked ? 'ثبّت الإجابة' : 'لاعب'));
      chip.append(face, text, number(p.points)); row.append(chip);
    }
    return row;
  }
  function menu() {
    const hero = make('section', 'qm-hero');
    hero.append(make('div', 'qm-emblem', '١م', { 'aria-hidden': 'true' }), make('p', 'qm-kicker', 'مسابقة وصلة'), make('h2', null, 'تحدي المليون'), make('p', 'qm-copy', '١٥ سؤال من السهل للصعب. خطوة واحدة في كل مرة.'));
    hero.append(button('ابدأ فردي', () => request('/open', { mode: 'solo' }), 'qm-button qm-primary'));
    const side = make('div', 'qm-modes');
    side.append(button('افتح غرفة لصاحبك', () => request('/open', { mode: 'duel' })), button('نافس بوت', () => request('/open', { mode: 'bot' })));
    hero.append(side);
    const join = make('form', 'qm-join');
    const code = make('input', null, null, { 'aria-label': 'كود الغرفة', dir: 'ltr', placeholder: 'كود الغرفة', maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', required: '' });
    const go = make('button', 'qm-button', 'انضم', { type: 'submit' });
    join.append(code, go); join.onsubmit = e => { e.preventDefault(); if (code.value.trim().length === 5) request('/join', { code: code.value }); else notify('اكتب كود مكوّن من ٥ حروف أو أرقام.'); };
    hero.append(join);
    const links = make('div', 'qm-modes'); links.append(button('طريقة اللعب', tutorial), button('لوحة الأبطال', leaderboard)); hero.append(links);
    content.append(hero);
  }
  function tutorial() {
    const card = make('section','qm-panel');
    card.append(make('h2',null,'طريقة اللعب'), make('p','qm-copy','لكل سؤال ٣٠ ثانية وإجابة واحدة. في الفردي، السؤال الخامس والعاشر نقطتا أمان. لو غلطت بعدها، تحتفظ بنقاط أقرب نقطة أمان عدّيتها.'), make('p','qm-copy','المساعدات بتتستخدم مرة واحدة: حذف إجابتين، رأي الجمهور (ممكن يغلط)، وتبديل السؤال في الفردي.'), make('p','qm-copy','في المواجهة، الإجابتان بتظهر نتيجتهما لما الاتنين يجاوبوا أو الوقت يخلص. كل إجابة صحيحة تضيف نقاط ومكافأة صغيرة للسرعة. النقاط للعبة بس.'),button('فهمت',()=>{
      seen=true; try { localStorage.setItem('wasla.million.seen','1'); } catch(_){} render();
    },'qm-button qm-primary'));
    content.replaceChildren(card);
    card.querySelector('button').focus();
  }
  async function leaderboard() {
    const target = root, panel = make('section', 'qm-panel');
    panel.append(make('h2', null, 'أبطال الفردي'), make('p', 'qm-copy', 'بنحمّل الترتيب…'), button('القائمة', render)); content.replaceChildren(panel);
    try {
      const r = await api('/leaderboard'); if (root !== target || !panel.isConnected) return;
      const list = make('ol', 'qm-board');
      for (const row of r.rows) { const li = make('li'); li.append(make('span', null, row.name || row.username), number(row.points)); list.append(li); }
      panel.children[1].replaceWith(list.children.length ? list : make('p', 'qm-copy', 'مفيش نتائج لسه. ابدأ أول تحدي.'));
    } catch (e) { if (panel.isConnected) panel.children[1].textContent = 'مش قادرين نجيب الترتيب دلوقتي.'; }
  }
  function lobby() {
    const panel = make('section','qm-panel');
    const ready = room.players.length === 2;
    panel.append(make('p','qm-kicker','مواجهة الأصحاب'), make('h2',null, ready ? 'المنافس وصل' : 'مستني صاحبك'), make('p','qm-copy','ابعث له كود الغرفة عشان ينضم.'), make('bdi','qm-code',room.code,{dir:'ltr'}), players());
    panel.append(button('نسخ الكود', async () => { try { await navigator.clipboard.writeText(room.code); notify('تم نسخ الكود.'); } catch (_) { notify('انسخ الكود اللي ظاهر فوق.'); } }));
    if (room.host) panel.append(button(ready ? 'ابدأ المواجهة' : 'ابدأ ضد بوت', () => request(`/match/${room.code}/start`, { withBot: !ready }), 'qm-button qm-primary'));
    else panel.append(make('p','qm-copy','المضيف هيبدأ التحدي.'));
    panel.append(button('سيب الغرفة', () => request(`/match/${room.code}/exit`, {})));
    content.append(panel);
  }
  function ladder() {
    const details = make('details', 'qm-ladder'), tag = make('summary', null, 'سلّم النقاط');
    const list = make('ol', 'qm-ladder-list');
    for (let i = room.ladder.length - 1; i >= 0; i--) {
      const li = make('li', i + 1 === room.number ? 'current' : '');
      li.append(number(i + 1), number(room.ladder[i]));
      if (i === 4 || i === 9) li.append(make('span',null,'أمان'));
      list.append(li);
    }
    details.append(tag, list); return details;
  }
  function match() {
    const q = room.question, reveal = room.phase === 'reveal', locked = room.answer !== null;
    const game = make('div', 'qm-game');
    game.append(players());
    const stage = make('section','qm-stage');
    const meta = make('div','qm-meta'), marker = make('span','qm-pill');
    marker.append('سؤال ', make('bdi', 'qm-tabular', `${room.number} / 15`, { dir: 'ltr' }));
    meta.append(marker, make('span','qm-pill',q.category), make('span','qm-count','30',{dir:'ltr','aria-label':'الوقت المتبقي بالثواني'}));
    stage.append(meta, make('h2',null,q.prompt), make('div','qm-value'));
    stage.lastChild.append(number(room.points), ' نقطة');
    const options = make('div','qm-options');
    q.choices.forEach((option, i) => {
      const removed = room.removed.includes(i);
      const cls = ['qm-option', reveal && room.correct === i ? 'correct' : '', locked && room.answer === i ? (reveal && room.correct !== i ? 'wrong' : 'picked') : '', removed ? 'removed' : ''].join(' ');
      const b = button('', () => action('answer', i), cls); b.dataset.choice = String(i);
      b.append(make('span','qm-letter',letters[i], {'aria-hidden':'true'}), make('bdi','qm-option-text', removed ? 'تم الحذف' : option));
      if (room.audience && !removed) b.append(make('span','qm-percent',`${room.audience[i]}%`,{dir:'ltr'}));
      b.disabled = removed || locked || reveal;
      options.append(b);
    });
    stage.append(options);
    const msg = reveal ? `الإجابة الصح: ${q.choices[room.correct]}` : locked ? 'إجابتك اتثبتت.' : 'اختار إجابة واحدة.';
    stage.append(make('p','qm-feedback',msg,{'aria-live':'polite'}));
    game.append(stage);
    const side = make('aside','qm-side');
    const controls = make('div','qm-controls');
    for (const [id, [symbol,label]] of Object.entries(help)) {
      if (id === 'swap' && room.mode !== 'solo') continue;
      const btn = button('', () => action(id),'qm-tool'); btn.disabled = reveal || locked || room.used.includes(id);
      btn.append(make('span','qm-tool-icon',symbol,{'aria-hidden':'true'}), make('span',null,label)); controls.append(btn);
    }
    side.append(controls, ladder());
    if (room.mode === 'solo' && !reveal && !locked) side.append(button('انسحب وخد نقاطك الحالية',()=>action('leave'),'qm-button qm-subtle'));
    else if (room.mode === 'duel') side.append(button('سيب المواجهة',()=>request(`/match/${room.code}/exit`,{}),'qm-button qm-subtle'));
    game.append(side); content.append(game);
  }
  function result() {
    const me = room.players.find(p => p.self), opp = room.players.find(p => !p.self);
    const title = room.reason === 'forfeit' ? room.forfeited ? 'انسحبت من المواجهة' : 'المنافس انسحب' : !opp ? (me.points === 1000000 ? 'وصلت للمليون!' : 'التحدي خلص') : me.points === opp.points ? 'تعادل' : me.points > opp.points ? 'كسبت التحدي!' : 'المنافس كسب التحدي';
    const panel=make('section','qm-panel qm-result');
    const total=make('div','qm-final');
    const finalNumber=make('bdi','qm-tabular','0',{dir:'ltr'});
    total.append(finalNumber,make('small',null,'نقطة'));
    const actions=make('div','qm-result-actions');
    actions.append(button('ارجع للقائمة',()=>{room=null;render();},'qm-button qm-primary'),button('لوحة الأبطال',leaderboard));
    actions.style.visibility='hidden';
    panel.append(make('div','qm-emblem','★',{'aria-hidden':'true'}), make('h2',null,title),total,players(),actions);
    content.append(panel);
    // إيقاع النهاية: العدّاد ١.٢ ثانية، بعده المكافآت/الأزرار، وفي المواجهة رجوع للوبي بعد ٢.٥ ثانية
    const seq = window.WaslaOutro ? window.WaslaOutro.timings : { counterMs: 1200, backToLobbyMs: 2500 };
    let raf=0, started=0;
    const step=(now)=>{
      if (!started) started=now;
      const p=Math.min(1,(now-started)/seq.counterMs);
      finalNumber.textContent=fmt.format(Math.round(me.points*p));
      if (p<1) { raf=requestAnimationFrame(step); return; }
      raf=0; actions.style.visibility='';
      if (room?.mode==='duel') setTimeout(()=>{ if (root && room?.phase==='done') { room=null; render(); } }, seq.backToLobbyMs);
    };
    raf=requestAnimationFrame(step);
  }
  function render() {
    if (!root) return;
    const scroll = content.scrollTop, openLadder = content.querySelector('details')?.open;
    content.replaceChildren();
    if (!room) { if (!seen) tutorial(); else menu(); }
    else if (room.phase === 'lobby') lobby();
    else if (room.phase === 'done') result();
    else { match(); if (openLadder) content.querySelector('details').open = true; }
    content.scrollTop=scroll; syncClock();
  }
  function close() {
    clearInterval(timer); clearInterval(clock);
    window.removeEventListener('keydown', keys); document.removeEventListener('visibilitychange', wake);
    actionSeq++; root?.remove(); root=content=status=null; room=null; busy=false;
    document.querySelector('[data-game="million"]')?.focus();
  }
  function wake() { if (!document.hidden) poll(); }
  function keys(e) {
    if (!root || ['INPUT','TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') {
      const nodes = [...root.querySelectorAll('button:not(:disabled), input, summary')];
      const first = nodes[0], last = nodes.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
    else if (/^[1-4]$/.test(e.key)) content.querySelector(`[data-choice="${Number(e.key)-1}"]:not(:disabled)`)?.click();
  }
  async function open() {
    if (root) return;
    if (!document.querySelector('#million-css')) document.head.append(make('link',null,null,{id:'million-css',rel:'stylesheet',href:css.href}));
    try { seen = localStorage.getItem('wasla.million.seen') === '1'; muted = localStorage.getItem('wasla.million.mute') === '1'; } catch (_) {}
    root = make('div', 'qm-root', null, { id:'qmRoot', dir:'rtl', role:'dialog','aria-modal':'true','aria-label':'تحدي المليون' });
    const header = make('header','qm-top');
    const sound = () => { soundButton.textContent = muted ? 'الصوت مقفول' : 'الصوت شغّال'; soundButton.setAttribute('aria-pressed',String(!muted)); };
    soundButton = button('',()=>{muted=!muted; try{localStorage.setItem('wasla.million.mute',muted?'1':'0');}catch(_){} sound();},'qm-icon'); sound();
    const back = button('رجوع',close,'qm-icon');
    header.append(back, make('strong',null,'تحدي المليون'), soundButton);
    status = make('div','qm-status','',{role:'status'});
    content = make('main','qm-content');
    content.append(make('p','qm-copy','لحظة…'));
    root.append(header,status,content); document.body.append(root); back.focus();
    const id = root;
    window.addEventListener('keydown',keys); document.addEventListener('visibilitychange',wake);
    timer=setInterval(poll,800); clock=setInterval(syncClock,150);
    try { const r=await api('/active'); if (root===id && r.match?.phase !== 'done') adopt(r.match); }
    catch (_) { if (root===id) notify('مش قادرين نرجّع آخر جولة دلوقتي.'); }
    if (root===id) render();
  }
  window.WaslaMillion={open,close};
})();
