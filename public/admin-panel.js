/* لوحة الإدارة: بيتم تحميلها من /a/<token>/panel.js والتوكن بيتقرا من المسار نفسه. */
(function () {
  var TOK = (location.pathname.split('/')[2] || '').replace(/[^a-zA-Z0-9]/g, '');
  var api = function (p, opt) {
    return fetch('/a/' + TOK + '/api' + p, Object.assign({ credentials: 'same-origin' }, opt || {}))
      .then(function (r) { return r.json().then(function (d) { return { s: r.status, d: d }; }); });
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var dt = function (t) { return t ? new Date(t).toLocaleString('ar-EG') : ''; };
  var $ = function (id) { return document.getElementById(id); };
  var msg = function (m) { var e = $('msg'); if (e) e.textContent = m; };

  function stats() {
    api('/stats').then(function (x) {
      if (x.s !== 200) { msg('الإحصائيات مش راجعة (' + x.s + ')'); return; }
      var labels = { users: 'مستخدم', posts: 'منشور', stories: 'قصة', groups: 'جروب', messages: 'رسالة', comments: 'تعليق', sessions: 'جلسة' };
      $('stats').innerHTML = Object.keys(labels).map(function (k) {
        return '<div class="stat"><b>' + esc(x.d[k] || 0) + '</b><span>' + labels[k] + '</span></div>';
      }).join('');
    });
  }

  function users() {
    var q = $('q').value.trim();
    api('/users?q=' + encodeURIComponent(q)).then(function (x) {
      if (x.s !== 200) { $('users').innerHTML = '<p class="err">مش راجع (' + x.s + ')</p>'; return; }
      var rows = (x.d.users || []).map(function (u) {
        var del = u.admin ? '' : '<button class="danger mini" data-del="' + u.id + '|' + esc(u.username) + '">حذف الحساب</button>';
        return '<tr><td>' + u.id + '</td><td>' + esc(u.username) + (u.admin ? ' <small>(أدمن)</small>' : '') +
          '</td><td>' + esc(u.email || '-') + '</td><td>' + dt(u.created_at) + '</td><td>' + dt(u.last_seen) + '</td><td>' + del + '</td></tr>';
      }).join('');
      $('users').innerHTML = '<table><tr><th>#</th><th>الاسم</th><th>الإيميل</th><th>اتعمل</th><th>آخر ظهور</th><th></th></tr>' +
        (rows || '<tr><td colspan="6">مفيش نتائج</td></tr>') + '</table>';
    });
  }

  function groups() {
    api('/groups').then(function (x) {
      var rows = ((x.d && x.d.groups) || []).map(function (g) {
        return '<tr><td>' + g.id + '</td><td>' + esc(g.name) + '</td><td>' + esc(g.username || '-') + '</td><td>' +
          g.members + '</td><td>' + (g.is_public ? 'نعم' : 'لأ') + '</td></tr>';
      }).join('');
      $('groups').innerHTML = '<table><tr><th>#</th><th>الاسم</th><th>@</th><th>أعضاء</th><th>عام</th></tr>' +
        (rows || '<tr><td colspan="5">مفيش جروبات</td></tr>') + '</table>';
    });
  }

  function secret() {
    Promise.all([api('/secret'), api('/users')]).then(function (rr) {
      var x = rr[0], ux = rr[1];
      var all = (ux.d && ux.d.users) || [];
      if (x.s !== 200) { $('secret').innerHTML = '<p class="err">مش راجع (' + x.s + ')</p>'; return; }
      var list = x.d.groups || [];
      if (!list.length) { $('secret').innerHTML = '<p class="hint">مفيش جروبات سرية لسه. اعمل واحد من فوق.</p>'; return; }
      $('secret').innerHTML = list.map(function (g) {
        var opts = all.map(function (u) {
          return '<option value="' + esc(u.username) + '">' + esc(u.username) + '</option>';
        }).join('');
        var mem = (g.members || []).map(function (m) {
          return '<span class="chip">' + esc(m) + ' <button class="danger mini" data-revoke="' + g.id + '|' + esc(m) + '">امنع</button></span>';
        }).join(' ') || '<small>مفيش أعضاء</small>';
        var blocked = (g.blocked || []).map(function (m) {
          return '<span class="chip">' + esc(m) + ' <button class="ghost mini" data-allow="' + g.id + '|' + esc(m) + '">اسمح</button></span>';
        }).join(' ');
        return '<div class="box"><div class="row"><b>' + esc(g.name) + '</b><small>اللينك: /sg/' + esc(g.slug) + '</small></div>' +
          '<div class="row"><select id="u' + g.id + '">' + opts + '</select>' +
          '<button data-code="' + g.id + '">ولّد كود دخول</button>' +
          '<button class="ghost" data-open="' + esc(g.slug) + '">افتح الجروب</button>' +
          '<small>لينك المشاركة: ' + location.origin + '/sg/' + esc(g.slug) + '</small></div>' +
          '<div class="row"><small>الأعضاء:</small>' + mem + '</div>' +
          (blocked ? '<div class="row"><small>ممنوعين:</small>' + blocked + '</div>' : '') +
          '<p class="err" id="o' + g.id + '"></p></div>';
      }).join('');
    });
  }

  function content() {
    api('/content').then(function (x) {
      var posts = ((x.d && x.d.posts) || []).map(function (p) {
        return '<tr><td>' + p.id + '</td><td>' + esc(p.username) + '</td><td>' + esc((p.body || '').slice(0, 90)) +
          '</td><td>' + dt(p.created_at) + '</td><td><button class="danger" data-p="' + p.id + '">حذف</button></td></tr>';
      }).join('');
      $('posts').innerHTML = '<table><tr><th>#</th><th>صاحب المنشور</th><th>النص</th><th>التاريخ</th><th></th></tr>' +
        (posts || '<tr><td colspan="5">مفيش منشورات</td></tr>') + '</table>';
      var stories = ((x.d && x.d.stories) || []).map(function (s) {
        return '<tr><td>' + s.id + '</td><td>' + esc(s.username) + '</td><td>' + esc(s.kind) + '</td><td>' +
          esc((s.text || s.caption || '').slice(0, 60)) + '</td><td><button class="danger" data-s="' + s.id + '">حذف</button></td></tr>';
      }).join('');
      $('stories').innerHTML = '<table><tr><th>#</th><th>صاحب القصة</th><th>النوع</th><th>النص</th><th></th></tr>' +
        (stories || '<tr><td colspan="5">مفيش قصص</td></tr>') + '</table>';
    });
  }

  function all() { stats(); users(); groups(); secret(); content(); }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.p) {
      if (!confirm('حذف المنشور ' + b.dataset.p + '؟')) return;
      api('/posts/' + b.dataset.p, { method: 'DELETE' }).then(function () { msg('اتمسح المنشور ' + b.dataset.p); all(); });
    }
    if (b.dataset.s) {
      if (!confirm('حذف القصة ' + b.dataset.s + '؟')) return;
      api('/stories/' + b.dataset.s, { method: 'DELETE' }).then(function () { msg('اتمسحت القصة ' + b.dataset.s); all(); });
    }
    if (b.id === 'mkSecret') {
      var name = $('secretName').value.trim();
      if (!name) { msg('اكتب اسم الجروب'); return; }
      api('/secret/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name }) })
        .then(function (x) {
          if (x.s !== 200) { msg('مش اتعمل (' + x.s + ')'); return; }
          $('secretName').value = '';
          msg('اتعمل. اللينك: ' + location.origin + '/sg/' + x.d.slug);
          secret();
        });
    }
    if (b.dataset.open) { window.open(location.origin + '/', '_blank'); }
    if (b.dataset.del) {
      var d1 = b.dataset.del.split('|');
      if (!confirm('حذف حساب ' + d1[1] + ' نهائيًا؟ كل حاجة فيه هتتمسح ومفيش رجوع.')) return;
      if (!confirm('تأكيد تاني: حذف نهائي لحساب ' + d1[1] + '؟')) return;
      api('/users/' + d1[0], { method: 'DELETE' }).then(function (x) {
        msg(x.s === 200 ? 'اتمسح ' + d1[1] : 'مش اتمسح (' + x.s + ')');
        users(); stats();
      });
    }
    if (b.dataset.code) {
      var gid = b.dataset.code, u = $('u' + gid).value.trim();
      if (!u) { $('o' + gid).textContent = 'اكتب اسم المستخدم'; return; }
      api('/secret/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ groupId: gid, username: u }) })
        .then(function (x) {
          if (x.s !== 200) { $('o' + gid).textContent = x.d && x.d.error === 'not_found' ? 'المستخدم مش موجود' : 'مش اتعمل (' + x.s + ')'; return; }
          $('o' + gid).textContent = 'الكود لـ ' + u + ': ' + x.d.code + ' — يفتح مرة واحدة.';
          $('u' + gid).value = '';
        });
    }
    if (b.dataset.revoke) {
      var p1 = b.dataset.revoke.split('|');
      if (!confirm('منع ' + p1[1] + ' من الجروب؟ هيخرج والكود القديم مش هيفتحله.')) return;
      api('/secret/revoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ groupId: p1[0], username: p1[1] }) })
        .then(function () { msg('اتمنع ' + p1[1]); secret(); });
    }
    if (b.dataset.allow) {
      var p2 = b.dataset.allow.split('|');
      api('/secret/allow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ groupId: p2[0], username: p2[1] }) })
        .then(function (x) {
          if (x.s !== 200) { msg('مش اتعمل (' + x.s + ')'); return; }
          msg('اتسمحله تاني. كود جديد لـ ' + p2[1] + ': ' + x.d.code);
          secret();
        });
    }
  });

  $('reload').onclick = all;
  $('q').oninput = users;
  all();
})();
