/* استكشاف: بحث شامل + أشخاص وجروبات مقترحة + منشورات بفلاتر.
   كل حاجة بتقرأ من نفس بيانات وصلة (منشورات، متابعة، جروبات) — مفيش نسخة تانية من أي حاجة. */
(function () {
/* @username بيتعرض كوحدة LTR جوه أي سطر عربي، فال@ مكانه ما يتلخبطش */
function atUser(u){ return '\u2066@' + u + '\u2069'; }
  const A = () => window.WaslaApp;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const el = (t, a, k) => A().el(t, a, k);
  const toast = m => A().toast(m);
  const api = (m, u, b) => A().api(m, u, b);

  const st = { q: '', tab: 'all', filter: 'all', posts: [], offset: null, busy: false, seq: 0, started: false };
  let timer = null;

  function avatarNode(a) {
    const n = A().avatarNode(a, 'sm');
    return n;
  }

  /* ---------------- people and groups cards ---------------- */
  function personCard(p) {
    const card = el('div', { class: 'ex-card' });
    card.append(avatarNode({ username: p.username, name: p.name, avatar: p.avatar }));
    const info = el('div', { class: 'ex-card-info' }, [
      el('button', { class: 'linkish', type: 'button', text: p.name || p.username, onclick: () => A().openProfile(p.username) }),
      el('small', {}, [
        el('span', { class: 'handle', text: atUser(p.username) }),
        el('span', { text: (p.followers ? ' · ' + p.followers + ' متابع' : '') + (p.private ? ' · حساب خاص' : '') }),
      ]),
    ]);
    card.append(info);
    const btn = el('button', { class: 'mini', type: 'button', text: p.following ? 'إلغاء' : (p.private ? 'طلب' : 'متابعة') });
    btn.onclick = async () => {
      btn.disabled = true;
      try {
        const r = await api('POST', '/api/follow/' + encodeURIComponent(p.username));
        p.following = !!r.followed;
        btn.textContent = r.followed ? 'إلغاء' : (r.requested ? 'مطلوب' : 'متابعة');
        toast(r.requested ? 'طلب المتابعة اتبعت' : r.followed ? 'بقيت بتتابعه' : 'اتلغت المتابعة');
      } catch (e) { toast(A().errText(e)); }
      btn.disabled = false;
    };
    card.append(btn);
    const hide = el('button', { class: 'ex-x', type: 'button', 'aria-label': 'مش عايز أشوف الحساب ده', text: '×' });
    hide.onclick = () => hideThing('user', p.username, card);
    card.append(hide);
    return card;
  }

  function groupCard(g) {
    const card = el('div', { class: 'ex-card ex-gcard' });
    card.append(el('div', { class: 'ex-gicon', text: String(g.name || '؟').trim().charAt(0) }));
    card.append(el('div', { class: 'ex-card-info' }, [
      el('b', { text: g.name }),
      el('small', { text: (g.description || '').slice(0, 80) || 'من غير وصف' }),
      el('small', { class: 'muted', text: g.members + ' عضو' + (g.username ? ' · @' + g.username : '') }),
    ]));
    if (g.joined) {
      card.append(el('button', { class: 'mini ghost', type: 'button', text: 'عضو', disabled: true }));
    } else if (g.pending) {
      card.append(el('button', { class: 'mini ghost', type: 'button', text: 'طلب مرسل', disabled: true }));
    } else {
      const btn = el('button', { class: 'mini', type: 'button', text: 'طلب انضمام' });
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          await api('POST', '/api/groups/join', { username: g.username });
          g.pending = true;
          btn.textContent = 'طلب مرسل';
          btn.classList.add('ghost');
          toast('طلب الانضمام اتبعت، الأدمن بيراجع');
        } catch (e) { btn.disabled = false; toast(A().errText(e)); }
      };
      card.append(btn);
    }
    return card;
  }

  function postCard(p) {
    const card = A().buildPost(p);
    card.append(el('div', { class: 'ex-pactions' }, [
      el('button', { class: 'mini ghost', type: 'button', text: 'مش مهتم', onclick: () => hideThing('post', p.id, card) }),
      el('button', { class: 'mini ghost', type: 'button', text: 'مش عايز أشوف صاحب المنشور', onclick: () => hideThing('user', p.author.username, card) }),
    ]));
    return card;
  }

  async function hideThing(kind, ref, node) {
    try {
      await api('POST', '/api/explore/hide', { kind, ref: String(ref) });
      if (node && node.parentNode) node.remove();
      st.posts = st.posts.filter(p => String(p.id) !== String(ref));
      toast('تمام، مش هيتعرض تاني');
    } catch (e) { toast(A().errText(e)); }
  }

  /* ---------------- home: people, groups, posts ---------------- */
  async function loadPeople(more) {
    const box = $('#exPeople');
    const limit = more ? 12 : 6;
    try {
      const r = await api('GET', '/api/explore/people?limit=' + limit);
      if (more) box.replaceChildren(); else box.replaceChildren();
      if (!r.people.length) { $('#exPeopleBlock').classList.add('hidden'); return; }
      $('#exPeopleBlock').classList.remove('hidden');
      box.append(...r.people.map(personCard));
      $('#exPeopleMore').classList.toggle('hidden', r.people.length < limit);
    } catch (e) { /* the section stays hidden */ }
  }

  async function loadGroups(more) {
    const box = $('#exGroups');
    const limit = more ? 12 : 6;
    try {
      const r = await api('GET', '/api/explore/groups?limit=' + limit);
      box.replaceChildren();
      if (!r.groups.length) { $('#exGroupsBlock').classList.add('hidden'); return; }
      $('#exGroupsBlock').classList.remove('hidden');
      box.append(...r.groups.map(groupCard));
      $('#exGroupsMore').classList.toggle('hidden', r.groups.length < limit);
    } catch (e) { }
  }

  // الترند: أكتر الوسوم اللي الناس بتكتبها في آخر أسبوع، والضغط على أي واحد بيفتح صفحته.
  async function loadTrends() {
    const box = $('#exTags');
    if (!box) return;
    try {
      const r = await api('GET', '/api/tags/trends');
      if (!r.tags || !r.tags.length) { $('#exTagsBlock').classList.add('hidden'); return; }
      $('#exTagsBlock').classList.remove('hidden');
      box.replaceChildren(...r.tags.map(t => {
        const chip = el('button', { class: 'tag-chip', type: 'button' }, [
          el('b', { text: '#' + t.tag }),
          el('small', { text: A().fmtCount(t.posts) + ' منشور' }),
        ]);
        chip.onclick = () => { if (window.WaslaTags) window.WaslaTags.open(t.tag); };
        return chip;
      }));
    } catch (e) { }
  }

  function paintEmpty() {
    const box = $('#exEmpty');
    if (st.posts.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    box.textContent = st.filter === 'images' ? 'مفيش منشورات فيها صور لسه.'
      : st.filter === 'links' ? 'مفيش منشورات فيها روابط لسه.'
      : 'لسه مفيش منشورات تتعرض. جرّب فلتر تاني أو ابعت أول منشور.';
  }

  async function loadPosts(first) {
    if (st.busy && !first) return;
    st.busy = true;
    const seq = ++st.seq;
    const box = $('#exFeed');
    if (!box) return;
    if (first) { st.posts = []; st.offset = null; box.replaceChildren(); }
    try {
      const q = '/api/explore/feed?filter=' + encodeURIComponent(st.filter) + (first ? '' : '&offset=' + (st.offset || 0));
      const r = await api('GET', q);
      if (seq !== st.seq) return;
      const seen = new Set(st.posts.map(p => p.id));
      const fresh = r.posts.filter(p => !seen.has(p.id));
      st.posts = st.posts.concat(fresh);
      box.append(...fresh.map(postCard));
      st.offset = r.next;
      $('#exMore').classList.toggle('hidden', r.next === null);
      paintEmpty();
    } catch (e) {
      toast(A().errText(e));
      $('#exEmpty').classList.remove('hidden');
      $('#exEmpty').textContent = 'مش قادرين نجيب المنشورات دلوقتي. جرّب تاني.';
    } finally { st.busy = false; }
  }

  /* ---------------- search ---------------- */
  async function runSearch() {
    const q = st.q.trim();
    const res = $('#exResults');
    if (q.length < 1) {
      res.classList.add('hidden');
      $('#exHome').classList.remove('hidden');
      $('#exTabs').classList.add('hidden');
      $('#exHistory').classList.remove('hidden');
      loadHistory();
      return;
    }
    $('#exHome').classList.add('hidden');
    $('#exHistory').classList.add('hidden');
    res.classList.remove('hidden');
    $('#exTabs').classList.remove('hidden');
    const seq = ++st.seq;
    try {
      const r = await api('GET', '/api/explore/search?q=' + encodeURIComponent(q) + '&tab=' + st.tab);
      if (seq !== st.seq) return;
      const people = st.tab === 'all' || st.tab === 'people' ? r.people : [];
      const posts = st.tab === 'all' || st.tab === 'posts' ? r.posts : [];
      const groups = st.tab === 'all' || st.tab === 'groups' ? r.groups : [];
      $('#exRPeople').replaceChildren(...people.map(personCard));
      $('#exRPosts').replaceChildren(...posts.map(postCard));
      $('#exRGroups').replaceChildren(...groups.map(groupCard));
      const empty = !people.length && !posts.length && !groups.length;
      $('#exREmpty').classList.toggle('hidden', !empty);
      $('#exREmpty').textContent = 'مفيش نتايج لـ «' + q + '».';
    } catch (e) { toast(A().errText(e)); }
  }

  async function loadHistory() {
    const box = $('#exHistory');
    if (st.q.trim()) { box.replaceChildren(); return; }
    try {
      const r = await api('GET', '/api/explore/history');
      box.replaceChildren();
      if (!r.history.length) return;
      box.append(el('small', { class: 'muted', text: 'بحثت قبل كده:' }));
      for (const h of r.history) {
        const b = el('button', { class: 'ex-chip', type: 'button', text: h });
        b.onclick = () => { $('#exQ').value = h; st.q = h; $('#exClear').classList.remove('hidden'); runSearch(); };
        box.append(b);
      }
      const clear = el('button', { class: 'ex-chip ghost', type: 'button', text: 'امسح السجل' });
      clear.onclick = async () => { try { await api('DELETE', '/api/explore/history'); box.replaceChildren(); } catch (e) { } };
      box.append(clear);
    } catch (e) { }
  }

  /* ---------------- wiring ---------------- */
  function start() {
    if (st.started) return;
    st.started = true;

    $('#exQ').addEventListener('input', () => {
      st.q = $('#exQ').value;
      $('#exClear').classList.toggle('hidden', !st.q.trim());
      clearTimeout(timer);
      timer = setTimeout(runSearch, 300);
    });
    $('#exClear').onclick = () => {
      $('#exQ').value = '';
      st.q = '';
      $('#exClear').classList.add('hidden');
      runSearch();
    };
    for (const b of $$('#exTabs [data-etab]')) b.onclick = () => {
      st.tab = b.dataset.etab;
      for (const x of $$('#exTabs [data-etab]')) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); }
      runSearch();
    };
    // الشرائح بقت بتفلتر نفس قايمة المنشورات بتاعة التبويب، مفيش قايمة تانية.
    for (const b of $$('#exFilters [data-efilter]')) b.onclick = () => {
      st.filter = b.dataset.efilter;
      if (A().setFeedFilter) A().setFeedFilter(st.filter);
      else { for (const x of $$('#exFilters [data-efilter]')) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); } }
    };
    const exMoreBtn = $('#exMore');
    if (exMoreBtn) exMoreBtn.onclick = () => loadPosts(false);
    $('#exPeopleMore').onclick = () => loadPeople(true);
    $('#exGroupsMore').onclick = () => loadGroups(true);

    loadPeople(false);
    loadGroups(false);
    loadTrends();
    loadHistory();
  }

  // The tab is created when the app opens, so the explore screen starts the first time it is shown.
  document.addEventListener('click', ev => {
    const b = ev.target && ev.target.closest && ev.target.closest('[data-tab="explore"]');
    if (b) start();
  });
  if (document.readyState !== 'loading') {
    const t = document.querySelector('[data-tab="explore"]');
    if (t && t.classList.contains('on')) start();
  }
  window.WaslaExplore = { start };
})();
