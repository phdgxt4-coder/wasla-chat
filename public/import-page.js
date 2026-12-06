/* صفحة استيراد الفيديوهات: بتتنادي من /a/<token>/import. التوكن بيتقرا من المسار. */
(function () {
  var parts = location.pathname.split('/');
  var TOK = (parts[2] || '').replace(/[^a-zA-Z0-9]/g, '');
  var base = '/a/' + TOK + '/import';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var api = function (p, opt) {
    return fetch(base + p, Object.assign({ credentials: 'same-origin' }, opt || {}))
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { s: r.status, d: d }; }); });
  };
  var msg = function (t) { $('msg').textContent = t || ''; };
  var err = function (t) { $('err').textContent = t || ''; };

  function stats(items) {
    var tried = items.filter(function (i) { return i.status !== 'bad_link' && i.status !== 'dup'; }).length;
    var blocked = items.filter(function (i) { return i.status === 'blocked'; }).length;
    var published = items.filter(function (i) { return i.status === 'published'; }).length;
    var waiting = items.filter(function (i) { return i.status === 'waiting'; }).length;
    var rate = tried ? Math.round(100 * blocked / tried) : 0;
    $('stats').innerHTML = 'اتنشر: ' + published + ' · مستني محاولة: ' + waiting + ' · متوقف بسبب تيك توك: ' + blocked +
      ' · نسبة المنع المقاسة: ' + rate + '% <br>نسبة المنع دي من المحاولات اللي اتعملت هنا، مش تقدير.';
  }

  function render(data) {
    var items = (data.items || []).slice().reverse();
    stats(items);
    var rows = items.map(function (i) {
      var actions = '';
      if (i.status === 'published') actions = '<button class="ghost mini" data-unpublish="' + i.id + '">شيل من الريلز</button> <button class="danger mini" data-takedown="' + i.id + '">امسح</button>';
      else if (i.status === 'unpublished') actions = '<button class="ghost mini" data-publish="' + i.id + '">انشر تاني</button> <button class="danger mini" data-takedown="' + i.id + '">امسح</button>';
      else if (i.status === 'blocked' || i.status === 'failed' || i.status === 'waiting') actions = '<button class="ghost mini" data-retry="' + i.id + '">جرّب تاني</button>';
      var when = i.next_try_at ? new Date(i.next_try_at).toLocaleTimeString('ar-EG') : '';
      return '<tr><td>' + i.id + '</td><td>' + esc(i.kind) + '</td><td>' + esc(String(i.line).slice(0, 48)) +
        '</td><td><span class="chip">' + esc(i.label || i.status) + '</span>' + (when ? ' <small>' + esc(when) + '</small>' : '') +
        '</td><td><small>' + esc(i.detail || '') + '</small></td><td>' + actions + '</td></tr>';
    }).join('');
    $('out').innerHTML = '<table><tr><th>#</th><th>النوع</th><th>اللينك</th><th>الحالة</th><th>ملاحظة</th><th></th></tr>' +
      (rows || '<tr><td colspan="6">لسه مفيش حاجة</td></tr>') + '</table>';
  }

  function load() { api('/items').then(function (x) { if (x.s === 200) render(x.d); }); }

  $('go').onclick = function () {
    var text = $('links').value;
    if (!text.trim()) { err('حط لينك الأول'); return; }
    err(''); msg('بيتبعت…');
    api('/links', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ links: text }) })
      .then(function (x) {
        msg('');
        if (x.s !== 200) { err('مش اتبعت (' + x.s + ')'); return; }
        $('links').value = '';
        load();
      });
  };

  $('file').onchange = function () {
    var files = Array.prototype.slice.call($('file').files || []);
    if (!files.length) return;
    err('');
    var done = 0;
    files.forEach(function (f) {
      msg('بيرفع ' + f.name + '…');
      fetch(base + '/upload?name=' + encodeURIComponent(f.name), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'video/mp4' }, body: f })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { s: r.status, d: d }; }); })
        .then(function (x) { if (x.s !== 200) err('مش اترفع: ' + (x.d.error || x.s)); })
        .then(function () { done++; if (done === files.length) { msg(''); $('file').value = ''; load(); } });
    });
  };

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-retry],[data-unpublish],[data-publish],[data-takedown]') : null;
    if (!t) return;
    var id = t.getAttribute('data-retry') || t.getAttribute('data-unpublish') || t.getAttribute('data-publish') || t.getAttribute('data-takedown');
    var action = t.hasAttribute('data-retry') ? 'retry' : t.hasAttribute('data-unpublish') ? 'unpublish' : t.hasAttribute('data-publish') ? 'publish' : 'takedown';
    if (action === 'takedown' && !confirm('تشيل الفيديو من التطبيق؟ الملف نفسه هيفضل متخزن عند المستضيف.')) return;
    api('/items/' + id + '/' + action, { method: 'POST' }).then(function (x) {
      if (x.s !== 200) err('مش اتعمل (' + x.s + ')');
      load();
    });
  });

  $('reload').onclick = load;
  load();
  setInterval(load, 5000);
})();
