'use strict';
/* @username بيتعرض كوحدة LTR جوه أي سطر عربي، فال@ مكانه ما يتلخبطش */
function atUser(u){ return '\u2066@' + u + '\u2069'; }
// وصلة: الجروبات المشفرة. بتستخدم دوال app.js (S, api, el, seal, openSealed...).
// كل جروب له مفتاح AES-GCM بيتعمل على جهاز اللي أنشأه، ومتغلف لكل عضو بنفس طريقة الشات الخاص.
// السيرفر مش بيشوف المفتاح ولا الرسايل. لما حد يخرج أو يتشال، أي عضو بيعمل مفتاح جديد للباقيين.
(function () {
  const G = {
    list: [], detail: new Map(), raw: new Map(), aes: new Map(), msgs: new Map(), last: new Map(),
    open: null, busy: new Set(), ready: false, typing: new Map(), typingStopTimer: null,
  };
  const GERR = {
    bad_name: 'اكتب اسم للجروب', bad_members: 'اختار أعضاء من جهات الاتصال بس', bad_keys: 'حصلت مشكلة في المفاتيح، جرب تاني',
    forbidden: 'ده للأدمن بس', not_found: 'الجروب ده مش موجود', bad_link: 'الرابط ده مش شغال', group_full: 'الجروب اتملى',
    bad_member: 'مينفعش تضيف الشخص ده', already_member: 'هو موجود في الجروب', too_many: 'محاولات كتير، استنى شوية',
    needs_rotation: 'بنجهز مفتاح جديد للجروب', stale_epoch: 'المفتاح اتغير، جرب تاني', no_keys: 'افتح الشات المشفر الأول',
    cannot_remove_admin: 'مينفعش تشيل أدمن',
  };
  const gErr = e => (e && e.network) ? 'مفيش اتصال بالإنترنت' : (GERR[e && e.data && e.data.error] || 'حصلت مشكلة، جرب تاني');
  const $g = id => document.getElementById(id);

  // صندوق صادر للجروبات: الرسالة بتتسجل على الجهاز قبل ما تتبعت، وبتتبعت تاني بنفس الـcid
  // (السيرفر بيرفض التكرار بالـcid)، فمفيش رسالة بتضيع ولا بتتكرر لو النت قطع أو الصفحة اتقفلت.
  const GOUT_KEY = 'wasla.goutbox.v1';
  function gOutRead() {
    try { const a = JSON.parse(localStorage.getItem(GOUT_KEY) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.cid) : []; }
    catch (e) { return []; }
  }
  function gOutWrite(l) { try { localStorage.setItem(GOUT_KEY, JSON.stringify(l.slice(-50))); } catch (e) { /* التخزين ممكن يكون مقفول */ } }
  function gOutPut(e) { gOutWrite(gOutRead().filter(x => x.cid !== e.cid).concat([e])); }
  function gOutDrop(cid) { if (!cid) return; gOutWrite(gOutRead().filter(x => x.cid !== cid)); }
  function gOutUpd(cid, patch) {
    const l = gOutRead(), i = l.findIndex(x => x.cid === cid);
    if (i < 0) return;
    l[i] = Object.assign({}, l[i], patch);
    gOutWrite(l);
  }
  async function postGroup(id, body, cid) {
    gOutPut({ cid, groupId: id, body, ts: Date.now(), state: 'pending' });
    try {
      const r = await api('POST', `/api/groups/${id}/messages`, body, { timeout: 15000 });
      gOutDrop(cid);
      return r;
    } catch (e) {
      gOutUpd(cid, { state: 'failed' });
      throw e;
    }
  }
  async function gRetry(m) {
    const e = gOutRead().find(x => x.cid === m.cid);
    if (!e) { toast('الرسالة دي مش محفوظة عندنا، ابعتها تاني'); return; }
    m.failed = false;
    renderMessages();
    try {
      const r = await api('POST', `/api/groups/${e.groupId}/messages`, e.body);
      Object.assign(m, r.message);
      gOutDrop(m.cid);
    } catch (err) { m.failed = true; toast(gErr(err)); }
    renderMessages();
  }
  function gRestore() {
    const list = gOutRead();
    if (!list.length || !S.me) return;
    let any = false;
    for (const e of list) {
      if (Date.now() - (e.ts || 0) > 3 * 864e5) { gOutDrop(e.cid); continue; }
      const arr = G.msgs.get(e.groupId) || [];
      if (arr.some(x => x.cid === e.cid)) continue;
      arr.push({ cid: e.cid, from: S.me, fromName: S.meName || S.me, text: '', epoch: (e.body && e.body.epoch) || 0, ts: e.ts || Date.now(), kind: (e.body && e.body.kind) || 'text', enc: true, id: 0, dec: 'رسالة ما اتبعتتش — دوس عشان تبعت تاني', failed: true });
      G.msgs.set(e.groupId, arr);
      any = true;
    }
    if (any) renderMessages();
  }
  const modMay = (d, permission) => !!d && (d.role === 'admin' || (d.role === 'mod' && d.modPermissions && d.modPermissions[permission] === true));

  // ----- keys -----
  // A wrapped key records who sealed it, because the opener needs that person's public key.
  async function wrapFor(username, rawK) {
    const sealed = await seal(username, { k: b64(rawK) });
    return b64(enc_.encode(JSON.stringify({ by: S.me, c: sealed })));
  }
  async function unwrap(w) {
    const o = JSON.parse(dec_.decode(unb64(w)));
    const r = await openSealed(o.by, o.c);
    return unb64(r.k);
  }
  const newKey = () => crypto.getRandomValues(new Uint8Array(32));
  const aesFrom = raw => crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  async function storeKeys(id, keys) {
    if (!G.raw.has(id)) { G.raw.set(id, new Map()); G.aes.set(id, new Map()); }
    for (const k of keys) {
      if (G.raw.get(id).has(k.epoch)) continue;
      try {
        const raw = await unwrap(k.wrapped);
        G.raw.get(id).set(k.epoch, raw);
        G.aes.get(id).set(k.epoch, await aesFrom(raw));
      } catch (e) { /* this epoch cannot be opened on this device */ }
    }
  }
  async function sealPayload(id, epoch, obj) {
    const key = G.aes.get(id) && G.aes.get(id).get(epoch);
    if (!key) throw new Error('nokey');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc_.encode(JSON.stringify(obj))));
    return b64(concat(iv, ct));
  }
  async function sealText(id, epoch, text, q) {
    const key = G.aes.get(id) && G.aes.get(id).get(epoch);
    if (!key) throw new Error('nokey');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = q ? { t: text, q } : { t: text };
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc_.encode(JSON.stringify(body))));
    return b64(concat(iv, ct));
  }
  async function openText(id, m) {
    if (m.deleted) return '';
    const key = G.aes.get(id) && G.aes.get(id).get(m.epoch);
    if (!key) return null;
    try {
      const raw = unb64(m.text);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
      const o = JSON.parse(dec_.decode(pt));
      // الريل مش نص: الرسالة شايلة رقم البوست بس، والكارت هو اللي بيعرضه.
      if (o.q && typeof o.q === 'object') m.q = { f: String(o.q.f || '').slice(0, 40), t: String(o.q.t || '').slice(0, 120) };
      return m.kind === 'reel' ? { r: String(o.r || '') } : o.t;
    } catch (e) { return null; }
  }

  // ----- loading -----
  async function loadList() {
    try { G.list = (await api('GET', '/api/groups')).groups; } catch (e) { return; }
    renderList();
    for (const g of G.list) if (!g.pending && g.last && !G.last.has(g.id)) loadDetail(g.id).then(() => previewOf(g)).catch(() => {});
  }
  async function loadDetail(id) {
    const d = await api('GET', '/api/groups/' + id);
    G.detail.set(id, d);
    await storeKeys(id, d.keys || []);
    if (!d.pending) ensureKeys(d).catch(() => { /* try again on the next open */ });
    if (d.needsRotation && !d.pending) rotate(id);
    return d;
  }
  // Secret groups are created on the server, so no device ever wrapped a key: the first member to open the
  // group makes the current epoch's key for everyone. A member who joined by code has no key, so whoever has
  // it hands a wrapped copy over. Both paths keep the server key-blind.
  async function ensureKeys(d) {
    const id = d.id;
    const has = G.aes.get(id) && G.aes.get(id).get(d.epoch);
    if (!has) {
      if ((d.keys || []).length) return; // someone else already made it; their copy will arrive
      const K = newKey();
      const keys = {};
      for (const m of (d.members || []).filter(m => !m.pending && m.publicKey)) keys[m.username] = await wrapFor(m.username, K);
      if (!keys[S.me]) keys[S.me] = await wrapFor(S.me, K);
      try {
        await api('POST', '/api/groups/' + id + '/keys', { epoch: d.epoch, keys });
        if (!G.raw.has(id)) { G.raw.set(id, new Map()); G.aes.set(id, new Map()); }
        G.raw.get(id).set(d.epoch, K);
        G.aes.get(id).set(d.epoch, await aesFrom(K));
        if (G.open === id) await loadMessages(id);
      } catch (e) { /* another member got there first */ }
      return;
    }
    for (const u of (d.missing || [])) {
      if (u === S.me) continue;
      try {
        // كل اللي إحنا ماسكينه من مفاتيح الغرفة، القديم والجديد: اللي دخل بعد ما الرسايل اتكتبت لازم يقدر يقراها.
        const keys = {};
        for (const [epoch, raw] of G.raw.get(id) || []) keys[String(epoch)] = await wrapFor(u, raw);
        if (!Object.keys(keys).length) continue;
        await api('POST', '/api/groups/' + id + '/keys/' + encodeURIComponent(u), { keys });
      } catch (e) { /* next open tries again */ }
    }
  }

  async function previewOf(g) {
    if (!g.last) return;
    const t = await openText(g.id, g.last);
    G.last.set(g.id, g.last.deleted ? 'الرسالة اتمسحت' : (t === null ? 'رسالة مشفرة' : t));
    renderList();
  }

  // ----- sidebar list -----
  // الغرفة السرية ليها شكلها: علامة قفل وعنوان صغير فوق الاسم، وخط دهبي تحت الهيدر. مفيش لون جديد.
  // السطر الأبيض تحت اللابل هو اسم الغرفة اللي اتكتب وقت إنشائها. لو الغرفة نفسها اسمها هو اللابل،
  // بنعرضه مرة واحدة بس (الذهبي) عشان الهيدر ميكررش نفس الكلمتين.
  const NAME_COLORS = ['#E4C07A', '#9AD0C2', '#C7B9E8', '#E8A87C', '#8FB8E8', '#D9A7C7'];
  function nameIdx(u) {
    const t = String(u || ''); let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;
    return h;
  }
  // لون الاسم بييجي من متغيرات الوضع (--grp-name-0..5) اللي المولّد بيعملها من أكسنت الوضع،
  // واللون الثابت هنا fallback للفاتح/الداكن بس.
  function nameColor(u) { return NAME_COLORS[nameIdx(u) % NAME_COLORS.length]; }
  function paintSecret(d) {
    const on = !!(d && d.secret);
    const bar = document.querySelector('.grp-bar');
    if (bar) bar.style.boxShadow = on ? 'inset 0 -2px 0 var(--gold)' : '';
    const eyebrow = $g('grpEyebrow');
    if (eyebrow) eyebrow.classList.toggle('hidden', !on);
    const title = $g('grpTitle');
    if (title) {
      const label = String(($g('grpEyebrow') && $g('grpEyebrow').textContent) || '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
      const name = String((d && d.name) || '').replace(/\s+/g, ' ').trim();
      title.classList.toggle('hidden', on && (!name || name === label));
    }
  }
  function renderGroupSub(id, d) {
    if (G.open !== id || !d) return;
    const base = d.pending ? 'في انتظار موافقة الأدمن' : d.members.filter(m => !m.pending).length + ' عضو';
    const names = [...(G.typing.get(id) || [])];
    const av = $g('grpAv');
    if (av) {
      av.textContent = d.avatar ? '' : initial(d.name);
      av.style.background = d.avatar ? "url('" + String(d.avatar).replace(/'/g, '%27') + "') center/cover" : '';
    }
    $g('grpSub').textContent = names.length ? 'بيكتب: ' + names.slice(0, 2).map(atUser).join(' و') : base;
    $g('grpSub').classList.toggle('typing', names.length > 0);
  }
  function stopGroupTyping(force = false) {
    clearTimeout(G.typingStopTimer);
    if (G.open && G.typingActive) wsSend({ type: 'group_typing_stop', groupId: G.open });
    G.typingActive = false;
    if (force) G.typing.delete(G.open);
  }
  function onGroupTyping() {
    const input = $g('grpInput');
    const active = !!(G.open && input && input.value.trim());
    if (active) {
      if (!G.typingActive) { G.typingActive = true; wsSend({ type: 'group_typing_start', groupId: G.open }); }
      clearTimeout(G.typingStopTimer);
      G.typingStopTimer = setTimeout(() => stopGroupTyping(false), 2600);
    } else stopGroupTyping(false);
  }

  function renderList() {
    const box = $g('groupList');
    if (!box) return;
    const ge = $g('groupEmpty'); if (ge) ge.classList.toggle('hidden', G.list.length > 0);
    box.replaceChildren(...G.list.map(g => el('button', { class: 'contact group-item' + (G.open === g.id ? ' on' : ''), type: 'button', onclick: () => openGroup(g.id) }, [
      grpAvatar(g, ''),
      el('span', { class: 'cinfo' }, [
        el('b', { text: g.name }),
        el('small', { text: g.pending ? 'في انتظار موافقة الأدمن' : (G.last.get(g.id) || (g.last ? 'رسالة مشفرة' : g.members + ' عضو')) }),
      ]),
      el('span', { class: 'cmeta' }, [g.last ? el('small', { text: fmtTime(g.last.ts) }) : null, g.unread ? el('span', { class: 'badge', text: String(g.unread) }) : null]),
    ])));
  }

  // ----- create -----
  function openCreate() {
    const list = $g('grpPick');
    list.replaceChildren();
    const people = S.contacts.filter(c => !c.isBot);
    if (!people.length) list.append(el('p', { class: 'muted', text: 'ضيف جهات اتصال الأول، وبعدين اعمل جروب.' }));
    for (const c of people) list.append(el('label', { class: 'grp-pick-row' }, [el('input', { type: 'checkbox', value: c.username }), el('span', { text: atUser(c.username) })]));
    $g('grpName').value = '';
    $g('grpCreateErr').textContent = '';
    $g('grpCreate').classList.remove('hidden');
    $g('grpName').focus();
  }
  async function doCreate() {
    const name = $g('grpName').value.trim();
    const members = [...$g('grpPick').querySelectorAll('input:checked')].map(i => i.value);
    const err = $g('grpCreateErr');
    if (!name) { err.textContent = GERR.bad_name; return; }
    if (!members.length) { err.textContent = 'اختار عضو واحد على الأقل'; return; }
    $g('grpCreateGo').disabled = true;
    try {
      const K = newKey();
      const keys = {};
      for (const u of [S.me, ...members]) keys[u] = await wrapFor(u, K);
      const r = await api('POST', '/api/groups', { name, members, keys });
      $g('grpCreate').classList.add('hidden');
      await loadList();
      openGroup(r.id);
    } catch (e) { err.textContent = e.nokey ? 'واحد من الأعضاء لسه مش جاهز للشات المشفر' : gErr(e); }
    $g('grpCreateGo').disabled = false;
  }

  // ----- chat view -----
  // نقطة خضرا على زرار المكالمة لما يكون فيه مكالمة شغالة في الجروب.
  G.calls = G.calls || new Map();
  function callState(groupId, active, count) {
    if (active) G.calls.set(groupId, count || 1); else G.calls.delete(groupId);
    if (G.open === groupId) paintCallDot(groupId);
  }
  function paintCallDot(id) {
    const dot = $g('grpCallDot'); if (!dot) return;
    const n = G.calls.get(id);
    dot.classList.toggle('hidden', !n);
    const b = $g('grpCallBtn');
    if (b) b.setAttribute('aria-label', n ? 'انضم للمكالمة (' + n + ')' : 'مكالمة صوتية جماعية');
  }
  async function openGroup(id) {
    stopGroupTyping(true);
    G.open = id;
    G.reply = null; paintReply();
    G.sel = null; if ($g("grpSelBar")) paintSelBar();
    // الشاشة بتتفتكر: لو قفل التطبيق ورجع، بيرجع لنفس الغرفة.
    try { if (window.WaslaApp && window.WaslaApp.route) window.WaslaApp.route({ tab: 'chat', group: id }); } catch (e) { /* ignore */ }
    $g('grpView').classList.remove('hidden');
    $g('grpMsgs').dataset.scrolled = '';
    $g('grpMsgs').replaceChildren(el('p', { class: 'muted', text: '...' }));
    renderList();
    let d;
    try { d = await loadDetail(id); } catch (e) { toast(gErr(e)); closeGroup(); return; }
    $g('grpTitle').textContent = d.name;
    paintSecret(d);
    renderGroupSub(id, d);
    $g('grpComposer').classList.toggle('hidden', !!d.pending);
    $g('grpInfoBtn').classList.toggle('hidden', !!d.pending);
    const cb2 = $g('grpCallBtn');
    if (cb2) cb2.classList.toggle('hidden', !!d.pending);
    paintCallDot(id);
    if (!d.pending) { try { window.WaslaApp.wsSend({ type: 'gcall_state', groupId: id }); } catch (e) { /* ignore */ } }
    const inv2 = $g('grpInviteBtn');
    if (inv2) inv2.classList.toggle('hidden', !!d.pending);
    if (d.pending) { $g('grpMsgs').replaceChildren(el('p', { class: 'muted', text: 'طلبك اتبعت. أول ما الأدمن يوافق هتشوف الرسايل.' })); return; }
    await loadMessages(id);
    markRead(id);
    setTimeout(() => $g('grpInput').focus({ preventScroll: true }), 60);
  }
  function closeGroup() {
    stopGroupTyping(true);
    G.sel = null; if ($g('grpSelBar')) paintSelBar();
    G.open = null;
    try { if (window.WaslaApp && window.WaslaApp.route) window.WaslaApp.route({ tab: 'chat' }); } catch (e) { /* ignore */ }
    $g('grpView').classList.add('hidden');
    $g('grpMembers').classList.add('hidden');
    renderList();
  }
  async function loadMessages(id) {
    const r = await api('GET', `/api/groups/${id}/messages?limit=100`);
    const out = [];
    for (const m of r.messages) { const dec = await openText(id, m); out.push({ ...m, dec }); }
    // اللي لسه بيتبعت (من غير رقم) مابيتشالش بالسحب من السيرفر.
    const unsent = (G.msgs.get(id) || []).filter(x => !x.id);
    G.msgs.set(id, out.concat(unsent));
    if (G.open === id) renderMessages();
  }
  function renderMessages() {
    const id = G.open;
    const box = $g('grpMsgs');
    const list = G.msgs.get(id) || [];
    if (!list.length) {
      // الغرفة الفاضية: سطر واحد هادي في نص المساحة، بنفس الخط واللون. مفيش حركة ولا نقاط.
      box.replaceChildren(el('p', { class: 'empty-list', style: 'margin:auto;padding:0 24px;font-size:.92rem;line-height:1.75;text-align:center', text: 'لسه مفيش رسايل هنا. اكتب أول رسالة.' }));
      return;
    }
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    const gd = G.detail.get(id);
    paintWallpaper(gd);
    const startCard = gd ? el('div', { class: 'gi-start' }, [
      grpAvatar(gd, 'lg'),
      el('b', { text: gd.name }),
      el('small', { class: 'muted', text: 'مجموعة · ' + gd.members.filter(x => !x.pending).length + ' عضو' }),
      gd.role === 'admin' && !gd.description ? el('button', { class: 'gi-link', type: 'button', text: 'ضيف وصف للمجموعة', onclick: setDescription }) : null,
      modMay(gd, 'addMembers') ? el('button', { class: 'gi-pill', type: 'button', text: 'ضيف أعضاء', onclick: () => { G.tab = 'members'; openMembers(); } }) : null,
      (gd.role === 'admin' || gd.invitePerm === 'all') ? el('button', { class: 'gi-pill', type: 'button', text: 'ابعت دعوة برابط', onclick: () => { G.tab = 'settings'; openMembers(); } }) : null,
    ]) : null;
    box.replaceChildren(...[startCard].filter(Boolean), ...list.map(m => {
      const mine = m.from === S.me;
      const bubble = el('div', { class: 'bubble' });
      // زي المرجع: اسم المرسل (بلونه) وحبة اللقب فوق الفقاعة، والصورة جنب الفقاعة من تحت.
      const col = el('div', { class: 'mcol' });
      if (!mine) {
        const d0 = G.detail.get(id);
        const mm = d0 && d0.members && d0.members.find(x => x.username === m.from);
        const role = mm && mm.role;
        const badge = role === 'admin' ? 'أدمن' : role === 'mod' ? 'مشرف' : '';
        const nameEl = el('b', { class: 'who-name', text: m.fromName || atUser(m.from), style: 'color:var(--grp-name-' + (nameIdx(m.from) % 6) + ',' + nameColor(m.from) + ')' });
        nameEl.addEventListener('click', () => openProfile(m.from));
        col.append(el('div', { class: 'who' }, [nameEl, badge ? el('span', { class: 'role', text: badge }) : null]));
      }
      if (!m.deleted && (m.forwarded || m.fwd)) bubble.append(el('small', { class: 'gi-fwd', text: '↪ محوّلة' }));
      if (!m.deleted && m.q && m.q.t) bubble.append(el('div', { class: 'gi-quote' }, [el('b', { text: m.q.f }), el('span', { text: m.q.t })]));
      const isReel = !m.deleted && m.kind === 'reel';
      const text = m.deleted ? (mine ? 'مسحت الرسالة دي' : 'الرسالة دي اتمسحت') : (m.dec === null ? 'الرسالة دي مش مفتوحة على الجهاز ده' : (isReel ? '' : m.dec));
      if (isReel && m.dec !== null && typeof reelCard === 'function') {
        bubble.append(reelCard(m));
      } else if (!m.deleted && m.dec !== null && (m.kind === 'photo' || m.kind === 'voice' || m.kind === 'video')) {
        const mbox = el('div', { class: 'grp-media' }, [el('small', { class: 'muted up-pct', text: !m.id && m.kind === 'video' ? 'بيترفع ' + (m.progress || 0) + '%' : '...' })]);
        bubble.append(mbox);
        setTimeout(() => openMedia(id, m, mbox), 0);
      } else {
        bubble.append(el('p', { class: 'txt' + (m.deleted ? ' gone-txt' : ''), rich: text }));
      }
      if (!m.deleted && (m.reactions || []).length) bubble.append(el('div', { class: 'rx' }, m.reactions.filter(r => r.count > 0).map(r => el('span', { class: 'rx-chip' + (r.mine ? ' on' : ''), text: r.emoji + (r.count > 1 ? ' ' + r.count : '') }))));
      // نفس علامات الفردي: ساعة وهي بتتبعت، ✓ اتبعتت. مفيش علامة قراية.
      const tk = m.failed ? { t: '!', c: 'fail' }
        : !m.id ? { t: '◷', c: 'pending' }
        : { t: '✓', c: 'sent' };
      bubble.append(el('div', { class: 'meta' }, [
        el('span', { class: 'time', text: fmtTime(m.ts) }),
        mine ? el('span', { class: 'tick ' + tk.c, text: tk.t, 'aria-label': tk.c === 'sent' ? 'اتبعتت' : 'بتتبعت' }) : null,
      ]));
      col.append(bubble);
      let row;
      if (mine) {
        row = el('div', { class: 'row mine' }, [col]);
      } else {
        const av = el('span', { class: 'msg-av', text: initial(String(m.fromName || m.from || '?').trim()) }, [el('i', { text: '✦' })]);
        if (m.fromAvatar) av.style.background = "url('" + String(m.fromAvatar).replace(/'/g, '%27') + "') center/cover";
        row = el('div', { class: 'row theirs' }, [av, col]);
      }
      if (m.cid) row.dataset.cid = m.cid;
      if (G.sel && m.id && !m.deleted) {
        row.classList.add('selectable');
        if (G.sel.has(m.id)) row.classList.add('selected');
        row.setAttribute('aria-pressed', G.sel.has(m.id) ? 'true' : 'false');
        row.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); toggleSel(m); }, true);
      }
      if (mine && m.failed && m.cid) {
        row.classList.add('retryable');
        row.title = 'الرسالة ما اتبعتتش — دوس عشان تبعت تاني';
        row.addEventListener('click', ev => { if (ev.target.closest('button')) return; ev.stopPropagation(); gRetry(m); });
      }
      if (m.id) {
        const d = G.detail.get(id);
        const canDeleteOthers = modMay(d, 'deleteMessages');
        const canPin = modMay(d, 'pinMessages');
        const kids = [];
        if (!m.deleted && typeof m.dec === 'string' && m.dec) {
          kids.push(el('button', { type: 'button', class: 'act', text: 'رد', onclick: () => startReply(m) }));
          kids.push(el('button', { type: 'button', class: 'act', text: 'نسخ', onclick: async () => { try { await navigator.clipboard.writeText(m.dec); toast('اتنسخت'); } catch (e) { toast('مقدرتش أنسخ'); } } }));
          kids.push(el('button', { type: 'button', class: 'act', text: 'تحويل', onclick: () => pickForward([m]) }));
        } else if (!m.deleted && m.dec !== null && (m.kind === 'photo' || m.kind === 'voice' || m.kind === 'video')) {
          kids.push(el('button', { type: 'button', class: 'act', text: 'تحويل', onclick: () => pickForward([m]) }));
        }
        if (!m.deleted) kids.push(el('button', { type: 'button', class: 'act', text: 'تحديد', onclick: () => startSel(m) }));
        if (!m.deleted && canPin) kids.push(el('button', { type: 'button', class: 'act', text: d && d.pinnedId === m.id ? 'إلغاء التثبيت' : 'تثبيت', onclick: () => pinMsg(m) }));
        kids.push(el('button', { type: 'button', class: 'act danger', text: 'امسح عندي', onclick: () => hideMsg(m) }));
        if (mine || canDeleteOthers) kids.push(el('button', { type: 'button', class: 'act danger', text: 'امسح عند الكل', onclick: () => delMsg(m) }));
        const parts = [];
        if (!m.deleted) parts.push(el('div', { class: 'palette' }, REACTION_SET.map(e => el('button', { type: 'button', class: 'emo', text: e, 'aria-label': 'تفاعل ' + e, onclick: () => reactMsg(m, e) }))));
        parts.push(el('div', { class: 'act-row' }, kids));
        bubble.append(el('div', { class: 'msg-acts' }, parts));
        bubble.addEventListener('click', e => { if (!e.target.closest('button')) row.classList.toggle('show-acts'); });
        let lp = null;
        bubble.addEventListener('touchstart', () => { lp = setTimeout(() => { row.classList.add('show-acts'); if (navigator.vibrate) navigator.vibrate(12); }, 450); }, { passive: true });
        for (const ev of ['touchend', 'touchmove', 'touchcancel']) bubble.addEventListener(ev, () => clearTimeout(lp), { passive: true });
      }
      return row;
    }));
    const jump = window.WaslaJump ? window.WaslaJump.attach(box) : null;
    if (near || !box.dataset.scrolled) { box.scrollTop = box.scrollHeight; box.dataset.scrolled = '1'; if (jump) jump.hide(); }
    else if (jump) {
      const prevKey = G.jumpSeen && G.jumpSeen.id === id ? G.jumpSeen.key : null;
      const kOf = m => m.id || m.cid;
      const idx = prevKey ? list.findIndex(m => kOf(m) === prevKey) : -1;
      if (idx >= 0) { const fresh = list.slice(idx + 1).filter(m => m.from !== S.me).length; if (fresh) jump.notify(fresh); }
    }
    { const last = list[list.length - 1]; G.jumpSeen = last ? { id, key: last.id || last.cid } : null; }
    paintPin();
  }
  async function markRead(id) {
    try { const r = await api('POST', `/api/groups/${id}/read`); const g = G.list.find(x => x.id === id); if (g) { g.unread = r.unread; renderList(); } } catch (e) { /* ignore */ }
  }
  let rec = null, recChunks = [], recStart = 0, recTick = null, recCancelled = false;
  // نفس شريط التسجيل بتاع الشات العادي: وقت بيمشي، وإلغاء، وابعت. قبل كده كان التسجيل في الجروب
  // بيبدأ على طول ومفيش طريقة تلغيه، ولا حتى تشوف إنه شغال.
  function recBar(on) {
    const bar = $g('grpRecBar');
    if (!bar) return;
    bar.classList.toggle('hidden', !on);
    if (!on) { clearInterval(recTick); recTick = null; const t = $g('grpRecTime'); if (t) t.textContent = '0:00'; }
  }
  async function toggleRec() {
    const btn = $g('grpMic');
    if (rec && rec.state === 'recording') { stopRec(false); return; }
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder)) return $g('grpVoiceFile').click();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (_) { return $g('grpVoiceFile').click(); }
    recChunks = [];
    recCancelled = false;
    // نفس ترتيب صيغ الشات الفردي (ومنصة التفوق): opus في webm، وبعدها mp4 لسفاري، وبعدها ogg.
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
      .find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined); }
    catch (_) { rec = new MediaRecorder(stream); }
    rec.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      btn.classList.remove('rec');
      recBar(false);
      const blob = new Blob(recChunks, { type: (rec && rec.mimeType) || 'audio/webm' });
      const cancelled = recCancelled;
      rec = null;
      recChunks = [];
      if (!cancelled && blob.size > 200) await sendMedia('voice', blob);
    };
    rec.start();
    recStart = Date.now();
    btn.classList.add('rec');
    recBar(true);
    recTick = setInterval(() => {
      const el = $g('grpRecTime');
      if (el) el.textContent = typeof fmtDur === 'function' ? fmtDur((Date.now() - recStart) / 1000) : '0:00';
    }, 250);
  }
  function stopRec(cancel) {
    recCancelled = !!cancel;
    if (rec && rec.state === 'recording') rec.stop();
  }
  async function send() {
    const id = G.open;
    const input = $g('grpInput');
    const text = input.value.trim();
    if (!id || !text) return;
    input.value = '';
    stopGroupTyping(false);
    const cid = uid();
    const q = G.reply && G.reply.group === id ? { f: G.reply.from, t: G.reply.text } : null;
    G.reply = null; paintReply();
    G.sel = null; if ($g("grpSelBar")) paintSelBar();
    const local = { cid, from: S.me, text: '', epoch: 0, ts: Date.now(), dec: text, id: 0, q };
    if (!G.msgs.has(id)) G.msgs.set(id, []);
    G.msgs.get(id).push(local);
    renderMessages();
    // الرسايل النصية بتتبعت واحدة ورا التانية بالترتيب: التشفير والطلب async، ومن غير الطابور
    // رسالة اتكتبت بعد رسالة ممكن توصل السيرفر قبلها.
    const prevSend = G.sendChain || Promise.resolve();
    let releaseSend;
    G.sendChain = new Promise(r => { releaseSend = r; });
    try { await prevSend; } catch (_) { /* اللي قبلها فشلت: دي تكمل عادي */ }
    try {
      let tries = 0;
      for (;;) {
        const d = G.detail.get(id);
        try {
          const ct = await sealText(id, d.epoch, text, q);
          const r = await postGroup(id, { text: ct, epoch: d.epoch, cid }, cid);
          Object.assign(local, r.message, { dec: text, q });
          break;
        } catch (e) {
          const code = e && e.data && e.data.error;
          if (++tries > 2 || (code !== 'stale_epoch' && code !== 'needs_rotation')) throw e;
          if (code === 'needs_rotation') await rotate(id);
          await loadDetail(id);
        }
      }
    } catch (e) {
      local.failed = true;
      if (e && e.message === 'nokey') {
        toast('بنجهز مفتاح الغرفة… دوس تاني بعد لحظة');
        try { await loadDetail(id); } catch (_) { /* stay as it is */ }
      } else toast(gErr(e));
    } finally { releaseSend(); }
    renderMessages();
  }
  async function sealBytes(id, epoch, bytes) {
    const key = G.aes.get(id) && G.aes.get(id).get(epoch);
    if (!key) throw new Error('nokey');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    return concat(iv, ct);
  }
  // صور وفويس في الجروب: بنشفر البايتات على الجهاز قبل الرفع، وبعدين نرسل رسالة بتشاور على الملف.
  const VIDEO_MSG_MAX = 28 * 1024 * 1024;
  function paintProgress(m) {
    const node = $g('grpMsgs') && $g('grpMsgs').querySelector('[data-cid="' + m.cid + '"] .up-pct');
    if (node) node.textContent = 'بيترفع ' + (m.progress || 0) + '%';
  }
  async function sendMedia(kind, blob) {
    const id = G.open;
    if (!id || !blob) return;
    if (kind === 'photo' && window.WaslaMedia) blob = await window.WaslaMedia.prepareImage(blob, { maxDimension: 1400, maxBytes: 1300 * 1024 });
    const d = G.detail.get(id);
    const cid = uid();
    if (kind === 'video' && blob.size > VIDEO_MSG_MAX) return toast('الفيديو أكبر من ' + Math.round(VIDEO_MSG_MAX / 1048576) + ' ميجا. اختار فيديو أقصر.');
    const local = { cid, from: S.me, fromName: S.meName || S.me, text: '', epoch: d.epoch, ts: Date.now(), kind: kind, enc: true, id: 0, media: URL.createObjectURL(blob), dec: '', fwd: !!(arguments[2] && arguments[2].forwarded) };
    if (!G.msgs.has(id)) G.msgs.set(id, []);
    G.msgs.get(id).push(local);
    renderMessages();
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const sealed = await sealBytes(id, d.epoch, bytes);
      let up;
      if (kind === 'video') {
        // الفيديو بيترفع مشفّر بشريط تقدّم، ولو النت وقع الرسالة بتبان «ما اتبعتتش».
        up = await uploadRaw('/api/chatvideo', new Blob([sealed], { type: 'application/octet-stream' }), pct => { local.progress = pct; paintProgress(local); });
      } else up = await api('POST', '/api/voice', new Blob([sealed]));
      const marker = await sealText(id, d.epoch, '');
      const r = await postGroup(id, { text: marker, epoch: d.epoch, cid, kind: kind, file: up.name, forwarded: local.fwd ? 1 : undefined }, cid);
      const blobUrl = local.media;
      Object.assign(local, r.message, { dec: '' });
      if (local.media && blobUrl) mediaCache.set(local.media, blobUrl);
    } catch (e) {
      local.failed = true;
      toast(e && e.message === 'nokey' ? 'المفتاح مش على الجهاز ده' : gErr(e));
    }
    renderMessages();
  }
  // إرسال ريل لجروب: نفس فكرة الشات العادي — الرسالة بتشاور على البوست، مش بترفع فيديو،
  // فالرفع (لو أصلاً بيحصل) مابيقفلش الكمبوزر ومابيمنعش إرسال رسالة عادية.
  async function sendReelTo(id, postId) {
    let d = G.detail.get(id);
    if (!d) { try { d = await loadDetail(id); } catch (e) { toast(gErr(e)); return; } }
    if (!d) { toast('افتح الجروب الأول'); return; }
    const cid = uid();
    const local = { cid, from: S.me, fromName: S.meName || S.me, text: '', epoch: d.epoch, ts: Date.now(), kind: 'reel', enc: true, id: 0, dec: { r: String(postId) } };
    if (!G.msgs.has(id)) G.msgs.set(id, []);
    G.msgs.get(id).push(local);
    if (G.open !== id) openGroup(id);
    renderMessages();
    try {
      const ct = await sealPayload(id, d.epoch, { t: '', r: String(postId) });
      const r = await postGroup(id, { text: ct, epoch: d.epoch, cid, kind: 'reel' }, cid);
      Object.assign(local, r.message, { dec: { r: String(postId) } });
    } catch (e) {
      local.failed = true;
      toast(e && e.message === 'nokey' ? 'المفتاح مش على الجهاز دلوقتي' : gErr(e));
    }
    renderMessages();
  }
  const mediaCache = new Map();
  async function openMedia(id, m, box) {
    const key = G.aes.get(id) && G.aes.get(id).get(m.epoch);
    if (!key || !m.media) return;
    const list = $g('grpMsgs');
    const near = list.scrollHeight - list.scrollTop - list.clientHeight < 160;
    const pin = () => { if (near && G.open === id) list.scrollTop = list.scrollHeight; };
    try {
      let url = mediaCache.get(m.media);
      if (!url) {
        const r = await fetch(m.media, { credentials: 'same-origin' });
        if (!r.ok) return;
        const buf = new Uint8Array(await r.arrayBuffer());
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
        url = URL.createObjectURL(new Blob([pt]));
        mediaCache.set(m.media, url);
      }
      if (m.kind === 'photo') { const img = el('img', { class: 'photo', src: url, alt: 'صورة' }); img.addEventListener('load', pin); box.replaceChildren(img); }
      else if (m.kind === 'video') {
        // مفيش تشغيل تلقائي بالصوت: الفيديو بيستنى دوسة، وبيبدأ من غير ما يشغّل أي حاجة لوحده.
        const v = el('video', { class: 'grp-video', controls: '', playsinline: '', preload: 'metadata', src: url });
        v.addEventListener('loadedmetadata', pin);
        box.replaceChildren(v);
      } else { const au = el('audio', { class: 'grp-voice', controls: '', src: url, style: 'width:min(260px,70vw)' }); box.replaceChildren(au); }
      pin();
    } catch (_) { box.replaceChildren(el('small', { class: 'muted', text: 'الملف مش مفتوح على الجهاز ده' })); }
  }
  const REACTION_SET = ['\u{1F44D}', '❤️', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];
  // تحويل: الرسالة بتتشفر تاني بمفتاح الغرفة اللي بتبعتها لها، مش بتتنقل زي ما هي.
  // تحويل: كل رسالة بتتشفر تاني بمفتاح الغرفة اللي بتروح لها (النص والملف)، وبتتعلّم «محوّلة».
  function pickForward(list) {
    list = (list || []).filter(Boolean);
    if (!list.length) return;
    const back = el('div', { class: 'sheet-back' });
    const sheet = el('div', { class: 'sheet', role: 'dialog', 'aria-label': 'تحويل إلى' });
    const close = () => back.remove();
    back.addEventListener('click', e => { if (e.target === back) close(); });
    sheet.append(el('div', { class: 'sheet-grab' }), el('h3', { text: list.length > 1 ? 'تحويل ' + list.length + ' رسايل إلى' : 'تحويل إلى' }));
    const targets = G.list.filter(g => !g.pending);
    if (!targets.length) sheet.append(el('p', { class: 'muted', text: 'مفيش غرف تانية تحوّل لها.' }));
    for (const g of targets) {
      sheet.append(el('button', { type: 'button', class: 'sheet-row', onclick: async () => { close(); await forwardMany(list, g.id); } }, [el('span', { text: g.name })]));
    }
    back.append(sheet);
    document.body.append(back);
  }
  async function mediaBytes(id, m) {
    const key = G.aes.get(id) && G.aes.get(id).get(m.epoch);
    if (!key || !m.media) throw new Error('nokey');
    const r = await fetch(m.media, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('gone');
    const buf = new Uint8Array(await r.arrayBuffer());
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12)));
  }
  async function forwardMany(list, targetId) {
    const srcId = G.open;
    let d = G.detail.get(targetId);
    try { if (!d || !G.aes.get(targetId) || !G.aes.get(targetId).has(d.epoch)) d = await loadDetail(targetId); } catch (e) { return toast(gErr(e)); }
    if (!d) return toast('مقدرتش أفتح الغرفة');
    let ok = 0, bad = 0;
    for (const m of list.slice().sort((a, b) => (a.id || 0) - (b.id || 0))) {
      try {
        if (m.kind === 'photo' || m.kind === 'voice' || m.kind === 'video') {
          const bytes = await mediaBytes(srcId, m);
          const sealed = await sealBytes(targetId, d.epoch, bytes);
          const up = m.kind === 'video' ? await uploadRaw('/api/chatvideo', new Blob([sealed], { type: 'application/octet-stream' })) : await api('POST', '/api/voice', new Blob([sealed]));
          const marker = await sealText(targetId, d.epoch, '');
          await api('POST', `/api/groups/${targetId}/messages`, { text: marker, epoch: d.epoch, cid: uid(), kind: m.kind, file: up.name, forwarded: 1 }, { timeout: 15000 });
        } else {
          const text = typeof m.dec === 'string' ? m.dec : '';
          if (!text) { bad++; continue; }
          const ct = await sealText(targetId, d.epoch, text);
          await api('POST', `/api/groups/${targetId}/messages`, { text: ct, epoch: d.epoch, cid: uid(), forwarded: 1 }, { timeout: 15000 });
        }
        ok++;
      } catch (e) { bad++; }
    }
    toast(bad ? 'اتحوّل ' + ok + ' ومقدرتش أحوّل ' + bad : (ok > 1 ? 'اتحوّلت ' + ok + ' رسايل' : 'اتحوّلت'));
    if (G.open === targetId) await loadMessages(targetId);
    loadList();
  }
  // تحديد كذا رسالة: شريط فوق فيه العدد، وتحويل ونسخ وإلغاء.
  function startSel(m) { G.sel = new Set(); if (m && m.id) G.sel.add(m.id); renderMessages(); paintSelBar(); }
  function endSel() { G.sel = null; renderMessages(); paintSelBar(); }
  function toggleSel(m) {
    if (!G.sel) return;
    if (G.sel.has(m.id)) G.sel.delete(m.id); else G.sel.add(m.id);
    renderMessages(); paintSelBar();
  }
  function selectedMsgs() { const all = G.msgs.get(G.open) || []; return G.sel ? all.filter(x => G.sel.has(x.id)) : []; }
  function paintSelBar() {
    let bar = $g('grpSelBar');
    if (!bar) { bar = el('div', { id: 'grpSelBar', class: 'gi-selbar hidden', role: 'toolbar', 'aria-label': 'الرسايل المتحددة' }); $g('grpMsgs').before(bar); }
    if (!G.sel) { bar.classList.add('hidden'); bar.replaceChildren(); return; }
    const n = G.sel.size;
    bar.classList.remove('hidden');
    bar.replaceChildren(
      el('button', { type: 'button', class: 'sel-x', 'aria-label': 'إلغاء التحديد', text: '×', onclick: endSel }),
      el('b', { text: n ? n + ' متحددة' : 'اختار رسايل' }),
      el('button', { type: 'button', class: 'sel-go', text: 'نسخ', disabled: n ? null : '', onclick: async () => {
        const txt = selectedMsgs().filter(x => typeof x.dec === 'string' && x.dec).map(x => (x.fromName || x.from) + ': ' + x.dec).join('\n');
        if (!txt) return toast('مفيش نص في اللي اخترته');
        try { await navigator.clipboard.writeText(txt); toast('اتنسخت'); } catch (e) { toast('مقدرتش أنسخ'); }
      } }),
      el('button', { type: 'button', class: 'sel-go primary', text: 'تحويل', disabled: n ? null : '', onclick: () => { const l = selectedMsgs(); endSel(); pickForward(l); } }),
    );
  }
  // تصدير الشات: بيتفك على الجهاز وبيتحفظ ملف نصي. السيرفر مابيشوفش أي حاجة من ده.
  async function exportChat() {
    const id = G.open, d = G.detail.get(id);
    if (!id || !d) return;
    toast('بجهّز الملف...');
    try {
      // نجيب السجل كله المتاح للعضو ده، صفحة ورا صفحة.
      let before = 0, rows = [], guard = 0;
      for (;;) {
        const r = await api('GET', `/api/groups/${id}/messages?limit=100` + (before ? '&before=' + before : ''));
        const page = r.messages || [];
        if (!page.length) break;
        rows = page.concat(rows);
        before = page[0].id;
        if (page.length < 100 || ++guard > 200) break;
      }
      const lines = ['محادثة: ' + d.name, 'اتصدّرت: ' + new Date().toLocaleString('ar-EG-u-nu-latn'), ''];
      for (const m of rows) {
        let t = '';
        if (m.deleted) t = '(رسالة اتمسحت)';
        else if (m.kind === 'photo') t = '(صورة)';
        else if (m.kind === 'video') t = '(فيديو)';
        else if (m.kind === 'voice') t = '(رسالة صوتية)';
        else if (m.kind === 'reel') t = '(ريل)';
        else {
          const known = (G.msgs.get(id) || []).find(x => x.id === m.id);
          if (known && typeof known.dec === 'string') t = known.dec;
          else { try { const o = await openText(id, m); t = typeof o === 'string' ? o : (o && o.t) || ''; } catch (_) { t = ''; } if (!t) t = '(مش مفتوحة على الجهاز ده)'; }
        }
        const when = new Date(m.ts).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' });
        lines.push('[' + when + '] ' + (m.fromName || m.from) + ((m.forwarded) ? ' (محوّلة)' : '') + ': ' + t);
      }
      const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/plain;charset=utf-8' });
      const a = el('a', { href: URL.createObjectURL(blob), download: 'wasla-' + String(d.name).replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40) + '.txt' });
      document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      toast('اتحفظ الملف');
    } catch (e) { toast(gErr(e)); }
  }
  function startReply(m) {
    G.reply = { group: G.open, from: m.fromName || m.from, text: String(m.dec).replace(/\s+/g, ' ').slice(0, 120) };
    paintReply();
    $g('grpInput').focus();
  }
  function paintReply() {
    let bar = $g('grpReply');
    if (!bar) { bar = el('div', { id: 'grpReply', class: 'gi-replybar hidden' }); $g('grpComposer').before(bar); }
    if (!G.reply || G.reply.group !== G.open) { bar.classList.add('hidden'); bar.replaceChildren(); return; }
    bar.classList.remove('hidden');
    bar.replaceChildren(el('div', {}, [el('b', { text: G.reply.from }), el('span', { text: G.reply.text })]), el('button', { type: 'button', 'aria-label': 'إلغاء الرد', text: '×', onclick: () => { G.reply = null; paintReply(); } }));
  }
  async function pinMsg(m) {
    const d = G.detail.get(G.open);
    try { await api('PUT', `/api/groups/${G.open}/pin`, { messageId: d && d.pinnedId === m.id ? 0 : m.id }); await loadDetail(G.open); paintPin(); renderMessages(); }
    catch (e) { toast(gErr(e)); }
  }
  function paintPin() {
    let bar = $g('grpPin');
    if (!bar) { bar = el('div', { id: 'grpPin', class: 'gi-pinbar hidden' }); $g('grpMsgs').before(bar); }
    const d = G.detail.get(G.open);
    const m = d && d.pinnedId ? (G.msgs.get(G.open) || []).find(x => x.id === d.pinnedId) : null;
    if (!d || !d.pinnedId) { bar.classList.add('hidden'); bar.replaceChildren(); return; }
    bar.classList.remove('hidden');
    const txt = m && typeof m.dec === 'string' && m.dec ? m.dec.replace(/\s+/g, ' ').slice(0, 80) : 'رسالة مثبتة';
    bar.replaceChildren(el('span', { 'aria-hidden': 'true', text: '📌' }), el('span', { class: 'gi-pintxt', text: txt }));
    bar.onclick = () => { const i = (G.msgs.get(G.open) || []).findIndex(x => x.id === d.pinnedId); const rows = $g('grpMsgs').querySelectorAll('.row'); const off = G.msgs.get(G.open) && $g('grpMsgs').querySelector('.gi-start') ? 1 : 0; const r = rows[i]; if (r) r.scrollIntoView({ block: 'center' }); };
  }
  async function reactMsg(m, emoji) {
    try { const r = await api('POST', `/api/groups/${G.open}/messages/${m.id}/react`, { emoji }); m.reactions = r.reactions || []; renderMessages(); }
    catch (e) { toast(gErr(e)); }
  }
  async function hideMsg(m) {
    if (!confirm('تمسح الرسالة دي عندك بس؟ باقي الأعضاء هيفضلوا شايفينها.')) return;
    try {
      await api('POST', `/api/groups/${G.open}/messages/${m.id}/hide`);
      G.msgs.set(G.open, (G.msgs.get(G.open) || []).filter(x => x.id !== m.id));
      G.last.delete(G.open); renderMessages(); loadList();
    } catch (e) { toast(gErr(e)); }
  }
  async function delMsg(m) {
    if (!confirm('تمسح الرسالة دي عند الكل؟')) return;
    try { await api('DELETE', `/api/groups/${G.open}/messages/${m.id}`); m.deleted = true; m.dec = ''; renderMessages(); }
    catch (e) { toast(gErr(e)); }
  }

  // ----- key rotation (after someone leaves or is removed) -----
  async function rotate(id) {
    if (G.busy.has(id)) return;
    G.busy.add(id);
    try {
      const d = await api('GET', '/api/groups/' + id);
      if (!d.needsRotation || d.pending) return;
      const K = newKey();
      const keys = {};
      for (const m of d.members) if (!m.pending && m.publicKey) keys[m.username] = await wrapFor(m.username, K);
      await api('POST', `/api/groups/${id}/rotate`, { keys });
      await loadDetail(id);
    } catch (e) { /* another member may have done it first */ }
    finally { G.busy.delete(id); }
  }

  // ----- members sheet -----
  const btn = (label, fn, ghost) => el('button', { class: 'mini' + (ghost ? ' ghost' : ''), type: 'button', onclick: fn }, [el('span', { text: label })]);
  // ----- خلفية الجروب: رموز ثابتة، الأدمن بس اللي بيغيّرها وبتظهر عند الكل -----
  const WP = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  function gCrop(d) {
    const c = d && d.wallpaperCrop;
    if (!c) return null;
    if (typeof c === 'string') { try { return JSON.parse(c); } catch (e) { return null; } }
    return c;
  }
  function paintWallpaper(d) {
    const box = $g('grpMsgs');
    if (!box) return;
    for (const p of WP) box.classList.remove('gw-' + p);
    const w = d && d.wallpaper;
    const isImg = !!(w && /^data:image\//.test(w));
    // من غير قص: الصورة كاملة (contain) والفراغ بيتغطى بنسخة مموّهة منها. مع قص: نفس اللي المشرف ظبطه.
    box.classList.toggle('gw-img', isImg);
    if (isImg) box.style.setProperty('--gw', 'url("' + w + '")'); else box.style.removeProperty('--gw');
    if (w && WP.includes(w)) box.classList.add('gw-' + w);
    const c = isImg ? gCrop(d) : null;
    if (window.WaslaCrop) window.WaslaCrop.paint(box, c ? w : null, c, c && c.ar);
    G.wpLast = d || null;
  }
  // ----- محرر قص خلفية الجروب: نفس شكل مساحة رسايل الجروب -----
  function openCropEditor(src, ar, crop, onSave) {
    const msgs = $g('grpMsgs');
    const ratio = (msgs && msgs.clientWidth && msgs.clientHeight) ? (msgs.clientWidth / msgs.clientHeight) : 0.55;
    const st = { src: src, ar: ar || 0, crop: crop ? { z: crop.z, x: crop.x, y: crop.y } : null };
    const back = el('div', { class: 'sheet-back' });
    const sheet = el('div', { class: 'sheet' });
    const close = () => back.remove();
    back.addEventListener('click', e => { if (e.target === back) close(); });
    const frame = el('div', { class: 'wp-prev gc-prev' });
    frame.style.aspectRatio = String(ratio);
    const u = el('u'), i = el('i'), b = el('b');
    frame.append(u, i, b);
    let ui = null;
    const paint = () => {
      u.style.backgroundImage = 'url("' + src + '")';
      i.style.backgroundImage = 'url("' + src + '")';
      b.style.opacity = '0.3';
      if (window.WaslaCrop) window.WaslaCrop.paint(i, st.crop && st.ar ? src : null, st.crop, st.ar);
      if (ui) ui.sync();
    };
    if (window.WaslaCrop) ui = window.WaslaCrop.controls(frame, st, paint);
    const save = el('button', { class: 'go', type: 'button', text: 'حفظ', onclick: async () => {
      const c = (st.crop && st.ar) ? { z: st.crop.z, x: st.crop.x, y: st.crop.y, ar: st.ar } : null;
      close();
      await onSave(c);
    } });
    const cancel = el('button', { class: 'rm', type: 'button', text: 'إلغاء', onclick: close });
    sheet.append(
      el('div', { class: 'sheet-grab' }),
      el('h3', { text: 'قص خلفية الجروب' }),
      frame,
      ...(ui ? [ui.row, ui.reset] : []),
      el('p', { class: 'wp-hint', text: 'اللي جوّه الإطار ده هو اللي هيبان عند كل الأعضاء.' }),
      el('div', { class: 'wp-foot' }, [cancel, save])
    );
    back.append(sheet);
    document.body.append(back);
    paint();
  }
  function editGroupCrop(d) {
    const src = d && d.wallpaper;
    if (!src) return;
    const cur = gCrop(d);
    const go = ar => openCropEditor(src, ar, cur, async crop => { await setWallpaper(src, crop); });
    if (cur && cur.ar) return go(cur.ar);
    const im = new Image();
    im.onload = () => go(im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 1);
    im.onerror = () => toast('الصورة دي مش راضية تتفتح');
    im.src = src;
  }
  function pickGroupWallpaper() {
    const inp = el('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      try {
        const bmp = await createImageBitmap(f);
        const max = 1080, scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
        const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(bmp, 0, 0, w, h);
        let q = 0.82, url = c.toDataURL('image/jpeg', q);
        while (url.length > 220000 && q > 0.3) { q -= 0.1; url = c.toDataURL('image/jpeg', q); }
        if (url.length > 240000) { toast('الصورة كبيرة، جرب واحدة أصغر'); return; }
        const ar = (bmp.width && bmp.height) ? bmp.width / bmp.height : 1;
        openCropEditor(url, ar, null, async crop => { await setWallpaper(url, crop); });
      } catch (e) { toast('الصورة دي مش راضية تتفتح'); }
    });
    document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
  }
  async function setWallpaper(token, crop) {
    const body = { wallpaper: token || null, wallpaperCrop: crop || null };
    try { await api('PUT', `/api/groups/${G.open}`, body); await loadDetail(G.open); paintWallpaper(G.detail.get(G.open)); openMembers(); }
    catch (e) { toast(gErr(e)); }
  }
  // ----- group info screen: header, actions, tabs (members / settings) -----
  const TTL_OPTS = [[0, 'مقفول'], [86400, '24 ساعة'], [604800, '7 أيام'], [7776000, '90 يوم']];
  G.tab = 'members'; G.memQ = '';
  function grpAvatar(g, cls) {
    const a = el('span', { class: 'avatar ' + (cls || ''), text: g.avatar ? '' : initial(g.name) });
    if (g.avatar) a.style.cssText = 'background-image:url(' + g.avatar + ');background-size:cover;background-position:center';
    return a;
  }
  async function openMembers() {
    const id = G.open;
    if (!id) return;
    let d;
    try { d = await loadDetail(id); } catch (e) { toast(gErr(e)); return; }
    const admin = d.role === 'admin';
    const canLink = admin || d.invitePerm === 'all';
    const active = d.members.filter(m => !m.pending);
    const head = el('div', { class: 'gi-head' }, [
      grpAvatar(d, 'xl'),
      el('h3', { class: 'gi-name', text: d.name }),
      el('p', { class: 'muted', text: 'مجموعة · ' + active.length + ' عضو' }),
      d.description ? el('p', { class: 'gi-desc', text: d.description }) : (admin ? el('button', { class: 'gi-link', type: 'button', text: 'ضيف وصف للمجموعة', onclick: setDescription }) : null),
    ]);
    const actions = el('div', { class: 'gi-actions' }, [
      el('button', { type: 'button', class: 'gi-act', onclick: () => { G.tab = 'members'; const q = $g('giSearch'); if (q) { q.focus(); } else { openMembers().then(() => { const q2 = $g('giSearch'); if (q2) q2.focus(); }); } } }, [el('b', { text: '🔍' }), el('small', { text: 'بحث' })]),
      el('button', { type: 'button', class: 'gi-act', onclick: shareGroup }, [el('b', { text: '↗' }), el('small', { text: 'مشاركة' })]),
      el('button', { type: 'button', class: 'gi-act' + (d.muted ? ' on' : ''), onclick: toggleMute }, [el('b', { text: d.muted ? '🔕' : '🔔' }), el('small', { text: d.muted ? 'مكتوم' : 'كتم' })]),
    ]);
    const tabs = el('div', { class: 'gi-tabs', role: 'tablist' }, [
      el('button', { type: 'button', role: 'tab', class: G.tab === 'members' ? 'on' : '', text: 'الأعضاء', onclick: () => { G.tab = 'members'; openMembers(); } }),
      el('button', { type: 'button', role: 'tab', class: G.tab === 'media' ? 'on' : '', text: 'الوسائط', onclick: () => { G.tab = 'media'; openMembers(); } }),
      el('button', { type: 'button', role: 'tab', class: G.tab === 'settings' ? 'on' : '', text: 'الإعدادات', onclick: () => { G.tab = 'settings'; openMembers(); } }),
    ]);
    const body = [];
    if (G.tab === 'members') {
      body.push(el('label', { class: 'sr', for: 'giSearch', text: 'دوّر في الأعضاء' }));
      const q = el('input', { id: 'giSearch', class: 'input gi-search', type: 'search', placeholder: 'دوّر في الأعضاء', value: G.memQ });
      q.addEventListener('input', () => { G.memQ = q.value; paintMembers(); });
      body.push(q);
      if (modMay(d, 'addMembers')) {
        const here = new Set(d.members.map(m => m.username));
        const options = S.contacts.filter(c => !c.isBot && !here.has(c.username));
        if (options.length) {
          const sel = el('select', { class: 'input' }, options.map(c => el('option', { value: c.username, text: atUser(c.username) })));
          body.push(el('div', { class: 'grp-add' }, [sel, btn('ضيف عضو', () => addMember(sel.value))]));
        }
      }
      body.push(el('div', { id: 'giMembers' }));
    } else if (G.tab === 'media') {
      const id = G.open;
      const all = (G.msgs.get(id) || []).filter(m => !m.deleted && (m.kind === 'photo' || m.kind === 'voice' || m.kind === 'video'));
      const photos = all.filter(m => m.kind === 'photo' || m.kind === 'video');
      const voices = all.filter(m => m.kind === 'voice');
      body.push(el('div', { class: 'gi-sec' }, [
        el('h4', { text: 'الوسائط والروابط' }),
        el('p', { class: 'muted', text: all.filter(m => m.kind === 'photo').length + ' صورة · ' + all.filter(m => m.kind === 'video').length + ' فيديو · ' + voices.length + ' رسالة صوتية' }),
      ]));
      if (photos.length) {
        const grid = el('div', { class: 'gm-grid' });
        body.push(grid);
        for (const m of photos.slice(-36).reverse()) { const cell = el('div', { class: 'gm-cell' }); grid.append(cell); openMedia(id, m, cell); }
      }
      if (voices.length) {
        body.push(el('div', { class: 'gi-sec' }, [
          el('h4', { text: 'رسايل صوتية' }),
          ...voices.slice(-20).reverse().map(m => { const cell = el('div', { class: 'gm-voice' }); openMedia(id, m, cell); return cell; }),
        ]));
      }
      if (!all.length) body.push(el('p', { class: 'muted', text: 'لسه مفيش صور ولا فيديوهات ولا رسايل صوتية في الغرفة دي.' }));
    } else {
      body.push(el('div', { class: 'gi-sec' }, [
        el('h4', { text: 'نسخة من المحادثة' }),
        el('p', { class: 'muted', text: 'ملف نصي بيتفك على جهازك بس. الصور والفيديوهات بتظهر كعلامة مكانها.' }),
        el('button', { type: 'button', class: 'gi-pill', text: 'صدّر الشات كملف نصي', onclick: exportChat }),
      ]));
      body.push(el('div', { class: 'gi-sec' }, [
        el('h4', { text: 'الرسايل بتختفي' }),
        admin ? ttlSelect(d) : el('p', { class: 'muted', text: (TTL_OPTS.find(o => o[0] === d.ttl) || TTL_OPTS[0])[1] }),
      ]));
      if (admin) {
        body.push(el('div', { class: 'gi-sec' }, [
          el('h4', { text: 'مين يقدر يشارك رابط الدعوة' }),
          radioRow('invitePerm', d.invitePerm, [['all', 'الكل'], ['admins', 'المشرفون فقط']]),
          el('h4', { text: 'الرسايل القديمة للأعضاء الجداد' }),
          radioRow('historyPerm', d.historyPerm, [['all', 'تظهر لهم'], ['none', 'ماتظهرش (من وقت انضمامهم)']]),
          el('p', { class: 'muted', text: 'طلبات الانضمام بالرابط لازم الأدمن يوافق عليها دايمًا، عشان مفتاح التشفير لازم يتسلّم من جهاز عضو.' }),
        ]));
        body.push(el('div', { class: 'gi-sec' }, [
          el('h4', { text: 'صلاحيات المشرفين' }),
          el('p', { class: 'muted', text: 'الأدمن يقدر يحدد إيه اللي المشرف يقدر يعمله. الموافقة على الطلبات وإزالة الأعضاء وتغيير الأدوار للأدمن فقط.' }),
          modPermissionToggle(d, 'addMembers', 'modAddMembers', 'إضافة أعضاء', 'من جهات الاتصال وبمفاتيح مشفّرة.'),
          modPermissionToggle(d, 'pinMessages', 'modPinMessages', 'تثبيت الرسائل', 'تثبيت رسالة للجميع أو إلغاء تثبيتها.'),
          modPermissionToggle(d, 'deleteMessages', 'modDeleteMessages', 'حذف رسائل الآخرين', 'حذف رسالة من المجموعة عند كل الأعضاء.'),
        ]));
      }
      if (canLink) {
        body.push(el('div', { class: 'gi-sec' }, [
          el('h4', { text: 'رابط الدعوة' }),
          el('div', { class: 'grp-add' }, [btn('اعمل رابط جديد', makeLink), admin ? btn('اقفل الرابط الحالي', resetLink, true) : null]),
          el('p', { id: 'grpLinkOut', class: 'muted ltr', style: 'word-break:break-all' }),
          el('div', { id: 'grpLinkActs', class: 'grp-add hidden' }),
        ]));
      }
      body.push(el('div', { class: 'gi-sec' }, [
        el('h4', { text: 'خلفية الجروب' }),
        el('p', { class: 'muted', text: 'بتتغير عند كل الأعضاء' }),
        (d.wallpaper && /^data:image\//.test(d.wallpaper)) ? el('div', { class: 'gw-grid' }, [
          el('button', { type: 'button', class: 'gw-dot gw-photo on', style: 'background-image:url("' + d.wallpaper + '")', 'aria-label': 'الصورة الحالية', onclick: admin ? () => setWallpaper(null) : null }),
        ]) : null,
        admin ? el('div', { class: 'grp-add' }, [
          btn('صورة من المعرض', pickGroupWallpaper, true),
          (d.wallpaper && /^data:image\//.test(d.wallpaper)) ? btn('تظبيط القص', () => editGroupCrop(d), true) : null,
        ].filter(Boolean)) : null,
        el('div', { class: 'gw-grid' }, (admin ? [''].concat(WP) : []).map(p => el('button', {
          type: 'button',
          class: 'gw-dot' + (p ? ' gw-' + p : ' gw-none') + ((d.wallpaper || '') === p ? ' on' : ''),
          'aria-label': p ? 'خلفية ' + p : 'افتراضي',
          onclick: admin ? () => setWallpaper(p) : null,
        }))),
        !admin ? el('p', { class: 'muted', text: 'المشرف بس هو اللي بيغيّرها.' }) : null,
      ].filter(Boolean)));
      if (admin) {
        body.push(el('div', { class: 'gi-sec' }, [
          el('h4', { text: 'بيانات المجموعة' }),
          el('div', { class: 'grp-add' }, [btn('غيّر الاسم', renameGroup, true), btn('الوصف', setDescription, true), btn('صورة المجموعة', pickGroupPhoto, true), d.avatar ? btn('شيل الصورة', () => putGroup({ avatar: null }), true) : null]),
          el('div', { class: 'grp-add' }, [btn('اليوزر: ' + (d.username ? atUser(d.username) : 'مفيش'), setUsername, true), btn(d.public ? 'خليه خاص' : 'خليه عام', togglePublic, true)]),
        ]));
      }
      body.push(el('div', { class: 'gi-sec' }, [btn('اعمل مجموعة مشابهة', () => similarGroup(active), true)]));
    }
    body.push(el('button', { class: 'danger-btn', type: 'button', onclick: leave }, [el('span', { text: 'اخرج من الجروب' })]));
    $g('grpMembersBody').replaceChildren(head, actions, tabs, ...body);
    $g('grpMembers').classList.remove('hidden');
    if (G.tab === 'members') { paintMembers(); }
  }
  function paintMembers() {
    const id = G.open, d = id && G.detail.get(id);
    const box = $g('giMembers');
    if (!d || !box) return;
    const admin = d.role === 'admin';
    const q = (G.memQ || '').trim().toLowerCase().replace(/^@/, '');
    const rows = d.members.filter(m => !q || m.username.toLowerCase().includes(q) || String(m.name || '').toLowerCase().includes(q));
    box.replaceChildren(...rows.map(m => el('div', { class: 'grp-mem' }, [
      el('span', { class: 'avatar sm', text: initial(m.username) }),
      el('b', { class: 'linkish', text: atUser(m.username) + (m.username === S.me ? ' (أنت)' : '') + (m.pending ? ' (طلب انضمام)' : ''), onclick: () => openProfile(m.username) }),
      m.role === 'admin' && !m.pending ? el('span', { class: 'gi-badge admin', text: 'أدمن' }) : null,
      m.role === 'mod' && !m.pending ? el('span', { class: 'gi-badge', text: 'مشرف' }) : null,
      admin && !m.pending && d.historyPerm === 'none' && m.noHistory && m.username !== S.me ? btn('ابعت سجل الشات', () => sendHistory(m.username), true) : null,
      admin && m.pending ? btn('قبول', () => approve(m)) : null,
      admin && m.pending ? btn('رفض', () => removeMember(m.username), true) : null,
      admin && !m.pending && m.role === 'member' && m.username !== S.me ? btn('خليه مشرف', () => makeAdmin(m.username), true) : null,
      admin && !m.pending && m.role === 'mod' ? btn('شيل الإشراف', () => demote(m.username), true) : null,
      admin && !m.pending && m.role !== 'admin' ? btn('شيله', () => removeMember(m.username), true) : null,
    ])));
    if (!rows.length) box.append(el('p', { class: 'muted', text: 'مفيش حد بالاسم ده.' }));
  }
  function ttlSelect(d) {
    const sel = el('select', { class: 'input' }, TTL_OPTS.map(o => el('option', { value: String(o[0]), text: o[1], selected: o[0] === d.ttl ? 'selected' : null })));
    sel.value = String(d.ttl || 0);
    sel.addEventListener('change', () => putGroup({ ttl: Number(sel.value) }));
    return sel;
  }
  function radioRow(key, cur, opts) {
    return el('div', { class: 'gi-radio' }, opts.map(o => el('label', {}, [
      el('input', { type: 'radio', name: 'gi_' + key, value: o[0], checked: cur === o[0] ? 'checked' : null, onchange: () => putGroup({ [key]: o[0] }) }),
      el('span', { text: o[1] }),
    ])));
  }
  function modPermissionToggle(d, key, field, title, hint) {
    const enabled = d.modPermissions ? d.modPermissions[key] !== false : true;
    const input = el('input', { type: 'checkbox', checked: enabled ? 'checked' : null });
    input.addEventListener('change', async () => {
      const next = input.checked;
      if (!await putGroup({ [field]: next })) input.checked = !next;
    });
    return el('label', { class: 'gi-perm' }, [input, el('span', {}, [el('b', { text: title }), el('small', { class: 'muted', text: hint })])]);
  }
  async function demote(username) {
    try { await api('DELETE', `/api/groups/${G.open}/admins/${encodeURIComponent(username)}`); await afterChange(); }
    catch (e) { toast(e && e.data && e.data.error === 'cannot_touch_admin' ? 'مشرف المجموعة مش بيتشالش' : gErr(e)); }
  }
  async function toggleMute() {
    const d = G.detail.get(G.open);
    try { await api('PUT', `/api/groups/${G.open}/mute`, { muted: !(d && d.muted) }); await afterChange(); } catch (e) { toast(gErr(e)); }
  }
  async function shareGroup() {
    const d = G.detail.get(G.open);
    const txt = 'انضم لمجموعة ' + (d ? d.name : '') + (d && d.username ? ' على وصلة: @' + d.username : ' على وصلة');
    try { if (navigator.share) { await navigator.share({ text: txt, url: location.origin }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(txt + ' ' + location.origin); toast('اتنسخ'); } catch (e) { toast(txt); }
  }
  function similarGroup(active) {
    $g('grpMembers').classList.add('hidden');
    closeGroup();
    openCreate();
    const want = new Set(active.map(m => m.username));
    $g('grpPick').querySelectorAll('input').forEach(i => { i.checked = want.has(i.value); });
  }
  function pickGroupPhoto() {
    const inp = el('input', { type: 'file', accept: 'image/*', class: 'hidden' });
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      try {
        const bmp = await createImageBitmap(f);
        const side = 192, c = document.createElement('canvas'); c.width = c.height = side;
        const cx = c.getContext('2d'); const m = Math.min(bmp.width, bmp.height);
        cx.drawImage(bmp, (bmp.width - m) / 2, (bmp.height - m) / 2, m, m, 0, 0, side, side);
        let q = 0.8, url = c.toDataURL('image/jpeg', q);
        while (url.length > 80000 && q > 0.3) { q -= 0.1; url = c.toDataURL('image/jpeg', q); }
        await putGroup({ avatar: url });
      } catch (e) { toast('الصورة دي مش راضية تتفتح'); }
    });
    document.body.append(inp); inp.click(); setTimeout(() => inp.remove(), 60000);
  }
  async function wrapAllEpochs(id, username) {
    const keys = {};
    const d = G.detail.get(id);
    const onlyNow = d && d.historyPerm === 'none';
    for (const [epoch, raw] of G.raw.get(id) || []) { if (onlyNow && d.epoch && epoch !== d.epoch) continue; keys[String(epoch)] = await wrapFor(username, raw); }
    return keys;
  }
  const nokeyMsg = e => (e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : gErr(e));
  async function addMember(username) {
    if (!username) return;
    try { await api('POST', `/api/groups/${G.open}/members`, { username, keys: await wrapAllEpochs(G.open, username) }); await afterChange(); }
    catch (e) { toast(nokeyMsg(e)); }
  }
  async function approve(m) {
    try { await api('POST', `/api/groups/${G.open}/members/${encodeURIComponent(m.username)}/approve`, { keys: await wrapAllEpochs(G.open, m.username) }); await afterChange(); }
    catch (e) { toast(nokeyMsg(e)); }
  }
  // «ابعت سجل الشات»: جهاز الأدمن بيلف كل المفاتيح القديمة لمفتاح العضو العام، والسيرفر بيرفع فلتر وقت الانضمام بس.
  async function sendHistory(username) {
    if (!confirm('هتبعت لـ ' + atUser(username) + ' كل رسايل الجروب اللي قبل ما ينضم. متأكد؟')) return;
    try {
      const keys = {};
      for (const [epoch, raw] of G.raw.get(G.open) || []) keys[String(epoch)] = await wrapFor(username, raw);
      if (!Object.keys(keys).length) return toast('مفاتيح الجروب مش جاهزة على الجهاز ده');
      await api('POST', `/api/groups/${G.open}/members/${encodeURIComponent(username)}/history`, { keys });
      toast('السجل اتبعت');
      await afterChange();
    } catch (e) { toast(nokeyMsg(e)); }
  }
  async function removeMember(username) {
    try { await api('DELETE', `/api/groups/${G.open}/members/${encodeURIComponent(username)}`); await rotate(G.open); await afterChange(); }
    catch (e) { toast(gErr(e)); }
  }
  async function makeAdmin(username) {
    try { await api('POST', `/api/groups/${G.open}/admins/${encodeURIComponent(username)}`); await afterChange(); }
    catch (e) { toast(gErr(e)); }
  }
  async function renameGroup() {
    const name = (prompt('الاسم الجديد للجروب') || '').trim();
    if (!name) return;
    try { await api('PUT', '/api/groups/' + G.open, { name }); await afterChange(); } catch (e) { toast(gErr(e)); }
  }
  async function putGroup(body) {
    try { await api('PUT', '/api/groups/' + G.open, body); await afterChange(); return true; }
    catch (e) { toast(e && e.data && e.data.error === 'username_taken' ? 'اليوزر ده واخده' : e && e.data && e.data.error === 'bad_group_username' ? 'اليوزر لازم 5 لـ 32 حرف إنجليزي صغير وأرقام و _ ويبدأ بحرف' : e && e.data && e.data.error === 'public_needs_username' ? 'حط يوزر الأول' : gErr(e)); return false; }
  }
  async function setUsername() {
    const d = G.detail.get(G.open);
    const u = prompt('يوزر الجروب (بدون @، 5 لـ 32 حرف إنجليزي صغير وأرقام و _). سيبه فاضي لمسحه', d && d.username || '');
    if (u === null) return;
    await putGroup({ username: u.trim(), ...(u.trim() ? {} : { public: false }) });
  }
  async function setDescription() {
    const d = G.detail.get(G.open);
    const t = prompt('وصف الجروب (لحد 200 حرف)', d && d.description || '');
    if (t === null) return;
    await putGroup({ description: t });
  }
  async function togglePublic() {
    const d = G.detail.get(G.open);
    await putGroup({ public: !(d && d.public) });
  }
  async function makeLink() {
    try {
      const r = await api('POST', `/api/groups/${G.open}/link`);
      const url = location.origin + '/#join=' + r.token;
      $g('grpLinkOut').textContent = url;
      const acts = $g('grpLinkActs');
      if (acts) {
        acts.classList.remove('hidden');
        acts.replaceChildren(
          btn('انسخ الرابط', async () => { try { await navigator.clipboard.writeText(url); toast('الرابط اتنسخ'); } catch (e) { toast('انسخه من فوق'); } }),
          btn('شارك الرابط', async () => { try { if (navigator.share) await navigator.share({ url }); else { await navigator.clipboard.writeText(url); toast('الرابط اتنسخ'); } } catch (e) { /* closed */ } }, true),
        );
      }
      try { await navigator.clipboard.writeText(url); toast('الرابط اتنسخ'); } catch (e) { /* shown above */ }
    } catch (e) { toast(gErr(e)); }
  }
  async function resetLink() {
    if (!confirm('تقفل الرابط الحالي؟ اللي معاه الرابط مش هيعرف يدخل بيه.')) return;
    try { await api('DELETE', `/api/groups/${G.open}/link`); toast('الرابط اتقفل'); } catch (e) { toast(gErr(e)); }
  }
  async function leave() {
    if (!confirm('تخرج من الجروب؟')) return;
    const id = G.open;
    try { await api('DELETE', `/api/groups/${id}/members/${encodeURIComponent(S.me)}`); closeGroup(); await loadList(); }
    catch (e) { toast(gErr(e)); }
  }
  async function afterChange() {
    await loadDetail(G.open);
    await loadList();
    if (!$g('grpMembers').classList.contains('hidden')) await openMembers();
    const d = G.detail.get(G.open);
    if (d) { $g('grpTitle').textContent = d.name; paintSecret(d); $g('grpSub').textContent = d.members.filter(m => !m.pending).length + ' عضو'; }
  }

  // ----- join by link or @username: preview first, then join -----
  async function joinWith(raw) {
    raw = String(raw || '').trim();
    if (!raw) return;
    const m = raw.match(/join=([A-Za-z0-9_-]+)/);
    let body, q;
    if (m) { body = { token: m[1] }; q = 'token=' + encodeURIComponent(m[1]); }
    else if (raw[0] === '@' || /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(raw)) { const u = raw.replace(/^@/, ''); body = { username: u }; q = 'username=' + encodeURIComponent(u); }
    else { body = { token: raw }; q = 'token=' + encodeURIComponent(raw); }
    try {
      const p = await api('GET', '/api/groups/preview?' + q);
      if (p.state === 'member') { toast('إنت في الجروب ده بالفعل'); await loadList(); return; }
      if (p.state === 'pending') { toast('طلبك لسه عند الأدمن'); return; }
      const info = '"' + p.name + '"' + (p.username ? ' (@' + p.username + ')' : '') + ' ، ' + p.members + ' عضو' + (p.description ? '\n' + p.description : '');
      if (!confirm('تطلب الانضمام للجروب ' + info + '؟\nالأدمن هيوافق عشان المفتاح المشفر يتبعتلك.')) return;
      const r = await api('POST', '/api/groups/join', body);
      toast(r.pending ? 'طلبك اتبعت للأدمن' : 'إنت في الجروب ده بالفعل');
      await loadList();
    } catch (e) { toast(gErr(e)); }
  }
  async function searchGroups() {
    const i = $g('grpJoinIn'); const v = i.value.trim();
    if (!v) return;
    if (/join=/.test(v) || v.length > 40) { joinWith(v); i.value = ''; return; }
    try {
      const r = await api('GET', '/api/groups/search?q=' + encodeURIComponent(v));
      if (!r.groups.length) { toast('مفيش جروب عام بالاسم ده. لو خاص، محتاج رابط دعوة.'); return; }
      const box = $g('grpFound'); if (!box) return joinWith(v);
      box.replaceChildren(...r.groups.map(g => el('button', { class: 'mini ghost', type: 'button', onclick: () => { box.replaceChildren(); i.value = ''; joinWith('@' + g.username); } }, [el('span', { text: atUser(g.username) + ' · ' + g.name + ' · ' + g.members + ' عضو' })])));
    } catch (e) { toast(gErr(e)); }
  }

  // ----- socket events -----
  async function onEvent(d) {
    if (d.type === 'group_message') {
      const id = d.msg.groupId;
      const m = { ...d.msg, dec: null };
      if (!(G.aes.get(id) && G.aes.get(id).has(m.epoch))) { try { await loadDetail(id); } catch (e) { /* ignore */ } }
      m.dec = await openText(id, m);
      if (!G.msgs.has(id)) G.msgs.set(id, []);
      if (!G.msgs.get(id).some(x => x.id === m.id)) G.msgs.get(id).push(m);
      G.last.delete(id);
      if (G.open === id && document.visibilityState === 'visible') { renderMessages(); markRead(id); }
      else loadList();
    } else if (d.type === 'group_typing') {
      const set = G.typing.get(d.groupId) || new Set();
      if (d.active) set.add(d.from); else set.delete(d.from);
      if (set.size) G.typing.set(d.groupId, set); else G.typing.delete(d.groupId);
      const detail = G.detail.get(d.groupId);
      if (G.open === d.groupId) {
        renderGroupSub(d.groupId, detail);
        if (d.active) setTimeout(() => {
          const live = G.typing.get(d.groupId);
          if (live) { live.delete(d.from); if (!live.size) G.typing.delete(d.groupId); renderGroupSub(d.groupId, detail); }
        }, 3200);
      }
    } else if (d.type === 'group_reaction') {
      const m = (G.msgs.get(d.groupId) || []).find(x => x.id === d.id);
      if (m) { m.reactions = d.reactions || []; if (G.open === d.groupId) renderMessages(); }
    } else if (d.type === 'group_message_deleted') {
      const m = (G.msgs.get(d.groupId) || []).find(x => x.id === d.id);
      if (m) { m.deleted = true; m.dec = ''; if (G.open === d.groupId) renderMessages(); }
    } else if (d.type === 'group_event') {
      if (d.event === 'removed') { if (G.open === d.groupId) closeGroup(); G.detail.delete(d.groupId); }
      await loadList();
      if (G.open === d.groupId && d.event !== 'removed') {
        try { await loadDetail(d.groupId); if (d.event === 'added' || d.event === 'rotated' || d.event === 'keys' || d.event === 'history') await loadMessages(d.groupId); } catch (e) { /* ignore */ }
        if (!$g('grpMembers').classList.contains('hidden')) openMembers();
      }
    }
  }

  function init() {
    if (G.ready) { loadList(); return; }
    G.ready = true;
    gRestore();
    $g('newGroupBtn').addEventListener('click', openCreate);
    $g('grpCancel').addEventListener('click', () => $g('grpCreate').classList.add('hidden'));
    $g('grpCreateGo').addEventListener('click', doCreate);
    $g('grpBack').addEventListener('click', closeGroup);
    $g('grpInfoBtn').addEventListener('click', openMembers);
    const cb = $g('grpCallBtn');
    if (cb) cb.addEventListener('click', () => {
      const d = G.open && G.detail.get(G.open);
      if (!d || d.pending) return;
      const id = G.open;
      window.WaslaApp.withGCall(g => g.start(id, d.name));
    });
    const inv = $g('grpInviteBtn');
    if (inv) inv.addEventListener('click', () => { G.tab = 'settings'; openMembers(); });
    $g('grpInput').addEventListener('input', () => {
      let box = $g('grpMention');
      if (!box) { box = el('div', { id: 'grpMention', class: 'gi-mention hidden' }); $g('grpComposer').before(box); }
      const inp = $g('grpInput');
      const m = inp.value.match(/(^|\s)@([A-Za-z0-9_]*)$/);
      const d = G.open && G.detail.get(G.open);
      if (!m || !d) { box.classList.add('hidden'); return; }
      const q = m[2].toLowerCase();
      const hits = d.members.filter(x => !x.pending && x.username !== S.me && x.username.toLowerCase().startsWith(q)).slice(0, 5);
      if (!hits.length) { box.classList.add('hidden'); return; }
      box.classList.remove('hidden');
      box.replaceChildren(...hits.map(x => el('button', { type: 'button', text: '@' + x.username, onclick: () => { inp.value = inp.value.replace(/@([A-Za-z0-9_]*)$/, '@' + x.username + ' '); box.classList.add('hidden'); inp.focus(); } })));
    });
    $g('grpMembersClose').addEventListener('click', () => $g('grpMembers').classList.add('hidden'));
    $g('grpSend').addEventListener('click', send);
    // صور وفويس في الجروب
    $g('grpPhoto').addEventListener('click', () => $g('grpPhotoFile').click());
    if ($g('grpRecCancel')) $g('grpRecCancel').addEventListener('click', () => stopRec(true));
    if ($g('grpRecSend')) $g('grpRecSend').addEventListener('click', () => stopRec(false));
    $g('grpPhotoFile').addEventListener('change', async e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) await sendMedia(/^video\//.test(f.type) ? 'video' : 'photo', f); });
    $g('grpMic').addEventListener('click', toggleRec);
    $g('grpVoiceFile').addEventListener('change', async e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) await sendMedia('voice', f); });
    $g('grpInput').addEventListener('input', onGroupTyping);
    $g('grpInput').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    $g('grpJoinGo').addEventListener('click', searchGroups);
    loadList();
    const h = location.hash.match(/join=([A-Za-z0-9_-]+)/);
    if (h) { history.replaceState(null, '', location.pathname + location.search); joinWith(h[1]); }
  }

  // بعد ما الاتصال يرجع: نسحب الغرفة المفتوحة تاني عشان اللي فات يوصل.
  async function refresh() {
    const id = G.open;
    if (!id) return;
    try {
      await loadDetail(id);
      const d = G.detail.get(id);
      if (d && !d.pending) await loadMessages(id);
      paintPin();
    } catch (e) { /* الاتصال نفسه هو اللي مهم */ }
    loadList();
  }
  window.WaslaGroups = { init, onEvent, callState, sendReel: sendReelTo, list: () => G.list.slice(), openGroup, closeGroup, refresh };
})();
