/* صفحة الوسم (#): كل المنشورات اللي فيها الهاشتاج ده.
   بتتفتح من أي وسم في منشور أو تعليق، ومن شرايح الترند في الاستكشاف. */
(function () {
  const A = () => window.WaslaApp;
  const $ = s => document.querySelector(s);
  const el = (t, a, k) => A().el(t, a, k);
  const api = (m, u, b) => A().api(m, u, b);
  const toast = m => A().toast(m);

  let root = null, listEl = null, titleEl = null, countEl = null, moreBtn = null;
  let tag = '', before = null, busy = false, seq = 0, returnTab = null;

  function build() {
    root = el('div', { id: 'tagScreen', class: 'tag-screen hidden', 'aria-label': 'صفحة الوسم' });
    titleEl = el('b', { class: 'tag-title', text: '' });
    countEl = el('small', { class: 'tag-count', text: '' });
    const bar = el('div', { class: 'tag-bar' }, [
      el('button', { class: 'tag-back', type: 'button', 'aria-label': 'رجوع', text: '→', onclick: close }),
      el('div', { class: 'tag-head-txt' }, [titleEl, countEl]),
    ]);
    listEl = el('div', { class: 'feed tag-feed' });
    moreBtn = el('button', { class: 'mini hidden', type: 'button', text: 'منشورات أكتر', onclick: () => load(false) });
    root.append(bar, listEl, el('div', { class: 'tag-foot' }, [moreBtn]));
    // جنب شاشة البروفايل، بره البانلز عشان تفتح من أي مكان، وشريط التابات بيفضل ظاهر فوقها.
    const nav = document.querySelector('.tabbar');
    if (nav) nav.before(root); else document.body.appendChild(root);
    return root;
  }

  async function load(first) {
    if (busy) return;
    busy = true;
    const my = ++seq;
    const q = ['limit=15'];
    if (!first && before) q.push('before=' + before);
    try {
      const r = await api('GET', '/api/tags/' + encodeURIComponent(tag) + '?' + q.join('&'));
      if (my !== seq) return;
      if (first) listEl.replaceChildren();
      if (!r.posts.length && first) listEl.append(el('p', { class: 'muted', text: 'مفيش منشورات بالوسم ده لسه.' }));
      for (const p of r.posts) listEl.append(A().buildPost(p));
      if (r.posts.length) before = r.posts[r.posts.length - 1].id;
      moreBtn.classList.toggle('hidden', r.posts.length < 15);
      countEl.textContent = r.total ? A().fmtCount(r.total) + ' منشور' : '';
    } catch (e) {
      if (my === seq) {
        if (first) listEl.replaceChildren(el('p', { class: 'muted', text: 'تعذر تحميل المنشورات' }));
        toast(A().errText(e));
      }
    }
    if (my === seq) busy = false;
  }

  function open(t) {
    const clean = String(t || '').replace(/^#+/, '').trim().slice(0, 40);
    if (!clean) return;
    if (!root) build();
    if (root.classList.contains('hidden')) returnTab = (A().state && A().state.tab) || 'explore';
    tag = clean;
    before = null;
    seq++;
    busy = false;
    titleEl.textContent = '#' + clean;
    countEl.textContent = '';
    listEl.replaceChildren(el('p', { class: 'muted', text: 'بنحمّل…' }));
    moreBtn.classList.add('hidden');
    root.classList.remove('hidden');
    root.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    load(true);
  }

  function hide() {
    if (!root) return;
    root.classList.add('hidden');
    document.body.style.overflow = '';
    tag = '';
    seq++;
    busy = false;
  }

  function close() {
    const back = returnTab || 'explore';
    returnTab = null;
    hide();
    if (A().showTab) A().showTab(back);
  }

  function isOpen() { return !!(root && !root.classList.contains('hidden')); }

  window.WaslaTags = { open, close, hide, isOpen };
})();
