/* لوحة الإدارة: بيتم تحميلها من /a/<token>/panel.js والتوكن بيتقرا من المسار نفسه. */
(function () {
  // التوكن ممكن يكون فيه شرطة أو underscore: لو شيلناه من غير ما نرمّزه، طلبات اللوحة كلها بتروح 404.
  var TOK = decodeURIComponent(location.pathname.split('/')[2] || '').replace(/[^a-zA-Z0-9_-]/g, '');
  var api = function (p, opt) {
    var o = Object.assign({ credentials: 'same-origin' }, opt || {});
    // أي طلب فيه جسم لازم يعلن إنه JSON، وإلا السيرفر مبيفسّرهوش وبيشوف جسم فاضي
    // (ده اللي كان بيخلي «ابعت التحية» يرجع 400 من غير ما يوصل النص ولا التأكيد).
    if (typeof o.body === 'string' && o.body) {
      o.headers = Object.assign({ 'content-type': 'application/json' }, o.headers || {});
    }
    return fetch('/a/' + TOK + '/api' + p, o)
      .then(function (r) { return r.json().then(function (d) { return { s: r.status, d: d }; }); });
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var dt = function (t) { return t ? new Date(t).toLocaleString('ar-EG') : ''; };
  var $ = function (id) { return document.getElementById(id); };
  var msg = function (m) { var e = $('msg'); if (e) e.textContent = m; };
  // زرار النسخ لازم يشتغل على الموبايل برضه: لو الـclipboard API مرفوض أو مش موجود، بننسخ بطريقة قديمة.
  var copy = function (txt) {
    var done = function () { msg('اتنسخ'); };
    var manual = function () { msg('انسخه بإيدك: ' + txt); };
    var legacy = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(ta); ta.select();
        if (ta.setSelectionRange) ta.setSelectionRange(0, txt.length);
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done(); else manual();
      } catch (e) { manual(); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, legacy);
    else legacy();
  };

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
        var del = u.admin ? '<small>أدمن</small>' : '<button class="danger mini" data-del="' + u.id + '|' + esc(u.username) + '">حذف الحساب</button>';
        var opts = '<option value="">بدون لقب</option>' + (x.d.titles || []).map(function (t) {
          return '<option value="' + t.id + '"' + (u.title === t.id ? ' selected' : '') + '>' + esc(t.label) + '</option>';
        }).join('');
        var ttl = '<select class="mini" data-ttl="' + u.id + '">' + opts + '</select>';
        return '<tr><td>' + u.id + '</td><td>' + esc(u.username) + (u.admin ? ' <small>(أدمن)</small>' : '') +
          '</td><td>' + ttl + '</td><td>' + esc(u.email || '-') + '</td><td>' + dt(u.created_at) + '</td><td>' + del + '</td></tr>';
      }).join('');
      $('users').innerHTML = '<table><tr><th>#</th><th>الاسم</th><th>اللقب</th><th>الإيميل</th><th>اتعمل</th><th></th></tr>' +
        (rows || '<tr><td colspan="7">مفيش نتائج</td></tr>') + '</table>';
    });
  }

  function groups() {
    api('/groups').then(function (x) {
      var rows = ((x.d && x.d.groups) || []).map(function (g) {
        return '<tr><td>' + g.id + '</td><td>' + esc(g.name) + (g.is_secret ? ' <small>(سري)</small>' : '') + '</td><td>' +
          esc(g.username || '-') + '</td><td>' + g.members + '</td><td>' + (g.is_public ? 'نعم' : 'لأ') + '</td>' +
          '<td><button class="danger mini" data-delgroup="' + g.id + '|' + esc(g.name) + '">حذف الجروب</button></td></tr>';
      }).join('');
      $('groups').innerHTML = '<table><tr><th>#</th><th>الاسم</th><th>@</th><th>أعضاء</th><th>عام</th><th></th></tr>' +
        (rows || '<tr><td colspan="6">مفيش جروبات</td></tr>') + '</table>';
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
        var link = location.origin + '/sg/' + g.slug;
        var mem = (g.members || []).map(function (m) {
          return '<span class="chip">' + esc(m) + ' <button class="danger mini" data-revoke="' + g.id + '|' + esc(m) + '">امنع</button></span>';
        }).join(' ') || '<small>مفيش أعضاء</small>';
        var blocked = (g.blocked || []).map(function (m) {
          return '<span class="chip">' + esc(m) + ' <button class="ghost mini" data-allow="' + g.id + '|' + esc(m) + '">اسمح</button></span>';
        }).join('');
        var rows = all.map(function (u) {
          return '<tr><td>' + esc(u.username) + '</td><td><button class="mini" data-mkcode="' + g.id + '|' + esc(u.username) + '">توليد كود</button></td>' +
            '<td><span class="code" id="cd_' + g.id + '_' + esc(u.username) + '"></span></td></tr>';
        }).join('');
        var jc = g.joinCode || '';
        var codeRow = '<div class="row"><small>كود دخول الجروب:</small>' +
          (jc
            ? '<code class="code" style="font-size:15px">' + esc(jc) + '</code>' +
              '<button class="ghost mini" data-copyjoin="' + g.id + '|' + esc(jc) + '">انسخ الكود</button>' +
              '<button class="mini" data-rotatejoin="' + g.id + '">غيّر الكود</button>' +
              '<button class="danger mini" data-closejoin="' + g.id + '">اقفل الكود</button>'
            : '<span class="hint">مقفول — مفيش حد يقدر يدخل غير بأكواد شخصية</span>' +
              '<button class="mini" data-rotatejoin="' + g.id + '">ولّد كود للجروب</button>') +
          '</div>';
        return '<div class="box"><div class="row"><b>' + esc(g.name) + '</b>' +
          '<button class="ghost mini" data-open="' + esc(g.slug) + '">افتح الجروب</button></div>' +
          codeRow +
          '<div class="row"><input readonly value="' + esc(link) + '" style="flex:1 1 200px" id="lk' + g.id + '">' +
          '<button class="ghost" data-copy="' + g.id + '">انسخ اللينك</button></div>' +
          '<div class="row"><small>الأعضاء:</small>' + mem + '</div>' +
          (blocked ? '<div class="row"><small>ممنوعين:</small>' + blocked + '</div>' : '') +
          '<details><summary>كل المستخدمين (' + all.length + ') — دوس توليد كود عشان يطلع كود الشخص</summary>' +
          '<table><tr><th>الاسم</th><th></th><th>الكود</th></tr>' + rows + '</table></details>' +
          '<p class="err" id="o' + g.id + '"></p></div>';
      }).join('');
    });
  }

  var KIND_ICON = { photo: '🖼️', video: '🎬', audio: '🎵', text: '✏️' };
  var KIND_AR = { photo: 'صورة', video: 'فيديو', audio: 'صوت', text: 'نص' };
  // تاريخ قصير للبطاقات: يوم/شهر ساعة:دقيقة، معزول باتجاه LTR عشان الأرقام ما تتقلبش في النص العربي.
  function dt2(t) {
    if (!t) return '';
    var d = new Date(Number(t) < 1e12 ? Number(t) * 1000 : Number(t));
    var p2 = function (n) { return String(n).padStart(2, '0'); };
    return '<span dir="ltr" style="unicode-bidi:isolate">' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' ' +
      p2(d.getHours()) + ':' + p2(d.getMinutes()) + '</span>';
  }
  // مصغّرة للمحتوى: الصورة نفسها لو فيه ملف، وأيقونة النوع لو مفيش.
  function thumb(kind, file) {
    if (file) return '<img class="thumb" src="/uploads/' + encodeURIComponent(file) + '" alt="" loading="lazy">';
    return '<div class="thumb-none">' + (KIND_ICON[kind] || '•') + '</div>';
  }
  function content() {
    api('/content').then(function (x) {
      var counts = ((x.d && x.d.byAccount) || []).map(function (a) {
        return '<tr><td>' + esc(a.username) + '</td><td>' + a.posts + '</td><td>' + a.stories + '</td></tr>';
      }).join('');
      var summary = $('contentCounts');
      if (summary) {
        summary.innerHTML = '<table><tr><th>الحساب</th><th>منشورات</th><th>قصص</th></tr>' +
          (counts || '<tr><td colspan="3">مفيش محتوى</td></tr>') + '</table>';
      }
      // كل صف محتوى بطاقة: المصغّرة، صاحب المحتوى والنوع، النص، والتواريخ، وزرار الحذف دايمًا ظاهر.
      // الجداول العريضة كانت بتقّص عمود الحذف على الموبايل، وده اللي كان بيمنع الحذف من التليفون.
      function card(o) {
        return '<div class="citem">' + thumb(o.kind, o.file) +
          '<div class="cmain"><div class="chead"><b>#' + o.id + '</b> · @' + esc(o.owner) + ' · ' + esc(KIND_AR[o.kind] || o.kind) + '</div>' +
          (o.text ? '<div class="ctext">' + esc(o.text) + '</div>' : '') +
          '<div class="cmeta' + (o.expired ? ' expired' : '') + '">' + o.meta + '</div></div>' +
          '<button class="danger" ' + o.attr + '>حذف</button></div>';
      }
      var posts = ((x.d && x.d.posts) || []).map(function (p) {
        return card({ id: p.id, kind: p.kind, file: p.file, owner: p.username,
          text: (p.body || '').slice(0, 120), meta: 'اتعمل ' + dt2(p.created_at), attr: 'data-p="' + p.id + '"' });
      }).join('');
      $('posts').innerHTML = posts || '<small>مفيش منشورات</small>';
      var now = Date.now();
      var stories = ((x.d && x.d.stories) || []).map(function (s) {
        var expired = s.expires_at && Number(s.expires_at) < now;
        var meta = 'اتعملت ' + dt2(s.created_at) + ' · ' +
          (s.expires_at ? 'بتنتهي ' + dt2(s.expires_at) + (expired ? ' (خلصت)' : '') : 'من غير انتهاء');
        return card({ id: s.id, kind: s.kind, file: s.file, owner: s.username,
          text: (s.text || s.caption || '').slice(0, 90), meta: meta, expired: expired, attr: 'data-s="' + s.id + '"' });
      }).join('');
      $('stories').innerHTML = stories || '<small>مفيش قصص</small>';
      var reels = (x.d && x.d.reels) || { total: 0, sources: [] };
      var blocks = (reels.sources || []).map(function (src) {
        var label = src.handle ? '@' + esc(src.handle) : 'من غير مصدر';
        var rows = (src.posts || []).map(function (r) {
          return card({ id: r.id, kind: 'video', file: r.file, owner: r.username,
            text: (r.body || '').slice(0, 90),
            meta: 'اتعمل ' + dt2(r.created_at) + (r.source_video_id ? ' · فيديو تيك توك ' + esc(r.source_video_id) : ''),
            attr: 'data-p="' + r.id + '"' });
        }).join('');
        return '<details' + (src.count <= 40 ? ' open' : '') + '><summary>' + label + ' — ' + src.count + ' ريل' +
          (src.handle ? ' <button class="danger" data-src="' + esc(src.handle) + '">حذف ريلز الحساب ده</button>' : '') +
          '</summary>' + (rows || '<small>مفيش</small>') + '</details>';
      }).join('');
      $('reels').innerHTML = '<div class="row"><small>إجمالي الريلز: ' + (reels.total || 0) + ' — ' +
        (reels.sources || []).length + ' حساب مصدر</small></div>' + (blocks || '<small>مفيش ريلز</small>');
    });
  }

  var REP_REASON = { spam: 'سبام أو إعلانات', abuse: 'كلام مسيء أو كراهية', harass: 'تحرش أو تنمر', nudity: 'محتوى خادش', impersonation: 'انتحال شخصية', other: 'حاجة تانية' };
  var REP_KIND = { user: 'حساب', post: 'منشور', comment: 'تعليق' };
  function repReason(v) {
    var m = String(v || '').match(/^([a-z]+)(?::\s*([\s\S]*))?$/);
    if (!m || !REP_REASON[m[1]]) return String(v || '');
    return REP_REASON[m[1]] + (m[2] ? ' — ' + m[2] : '');
  }
  function reports() {
    api('/reports').then(function (x) {
      if (x.s !== 200) { $('reports').innerHTML = '<p class="err">مش راجع (' + x.s + ')</p>'; return; }
      var open = (x.d && x.d.open) || 0, pill = $('repCount');
      if (pill) { pill.textContent = open; pill.hidden = !open; }
      var rows = ((x.d && x.d.items) || []).map(function (r) {
        var what = r.snippet ? esc(r.snippet) : (r.gone ? '<small>المحتوى اتمسح</small>' : '-');
        var acts = r.handled ? '<small>اتقفل</small>' :
          '<button type="button" data-rh="' + r.id + '">خلّصته</button>' +
          (r.kind === 'post' && !r.gone ? ' <button class="danger" type="button" data-p="' + r.postId + '">احذف المنشور</button>' : '');
        return '<tr' + (r.handled ? ' style="opacity:.6"' : '') + '><td>' + r.id + '</td><td>' + dt(r.created_at) + '</td><td>' + (REP_KIND[r.kind] || '') +
          '</td><td>@' + esc(r.target) + '</td><td>' + esc(repReason(r.reason)) + '</td><td>' + what + '</td><td>@' + esc(r.reporter) + '</td><td>' + acts + '</td></tr>';
      }).join('');
      $('reports').innerHTML = '<table><tr><th>#</th><th>الوقت</th><th>النوع</th><th>المُبلَّغ عنه</th><th>السبب</th><th>المحتوى</th><th>المُبلِّغ</th><th></th></tr>' +
        (rows || '<tr><td colspan="8">مفيش بلاغات لحد دلوقتي</td></tr>') + '</table>';
    });
  }

  function audit() {
    api('/audit').then(function (x) {
      if (x.s !== 200) { $('audit').innerHTML = '<p class="err">مش راجع (' + x.s + ')</p>'; return; }
      var rows = ((x.d && x.d.items) || []).map(function (a) {
        var okc = a.status < 400;
        return '<tr><td>' + a.id + '</td><td>' + dt(a.at) + '</td><td>' + esc(a.admin_name) + '</td><td dir="ltr" style="text-align:end">' + esc(a.action) +
          '</td><td>' + esc(a.target || '-') + '</td><td style="color:var(' + (okc ? '--ok' : '--err') + ')">' + (okc ? 'تم' : 'اترفض') + ' · ' + a.status + '</td></tr>';
      }).join('');
      $('audit').innerHTML = '<table><tr><th>#</th><th>الوقت</th><th>الأدمن</th><th>الإجراء</th><th>الهدف</th><th>النتيجة</th></tr>' +
        (rows || '<tr><td colspan="6">لسه مفيش إجراءات</td></tr>') + '</table>';
    });
  }

  // النسخة الاحتياطية: الحالة من السيرفر، والزرار بيعمل نسخة فعلية.
  function backupState() {
    fetch('/a/' + TOK + '/backup/status', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (d) {
      var l = d && d.last;
      $('bkState').textContent = l ? ('آخر نسخة: ' + dt(l.at || l.time || l.finishedAt) + (l.error ? ' — فيها مشكلة: ' + l.error : '')) : 'مفيش نسخة اتعملت من ساعة ما السيرفر اشتغل';
    }).catch(function () { $('bkState').textContent = 'حالة النسخ مش راجعة'; });
  }
  $('bkRun').onclick = function () {
    var b = this; b.disabled = true; $('bkState').textContent = 'بنعمل نسخة…';
    fetch('/a/' + TOK + '/backup', { method: 'POST', credentials: 'same-origin' }).then(function (r) { return r.json().then(function (d) { return { s: r.status, d: d }; }); })
      .then(function (x) { b.disabled = false; msg(x.s === 200 && x.d.ok ? 'النسخة اتعملت' : 'النسخة ما اتعملتش (' + x.s + ')'); backupState(); audit(); })
      .catch(function () { b.disabled = false; msg('النسخة ما اتعملتش: مشكلة في الاتصال'); });
  };

  // التبويبات: كل قسم في صفحة لوحده، والقسم المفتوح بيتحفظ في الرابط (#people) عشان التحديث يرجعك لنفس المكان.
  var tabs = [].slice.call(document.querySelectorAll('.nav [data-pane]'));
  function showPane(name) {
    var found = tabs.some(function (t) { return t.dataset.pane === name; });
    if (!found) name = 'overview';
    tabs.forEach(function (t) { t.setAttribute('aria-selected', t.dataset.pane === name ? 'true' : 'false'); if (t.dataset.pane === name) $('paneTitle').textContent = [].slice.call(t.childNodes).filter(function (n) { return n.nodeType === 3; }).map(function (n) { return n.textContent; }).join('').trim(); });
    [].forEach.call(document.querySelectorAll('.pane'), function (p) { p.classList.toggle('on', p.dataset.pane === name); });
    if (name === 'audit') audit();
    if (history.replaceState) history.replaceState(null, '', '#' + name);
  }
  tabs.forEach(function (t) { t.addEventListener('click', function () { showPane(t.dataset.pane); window.scrollTo(0, 0); }); });
  showPane((location.hash || '').slice(1));

  // فاتح/داكن: بيتبع الجهاز، والزرار بيثبّت اختيارك على الجهاز ده.
  var MODE_KEY = 'wasla:admin-mode';
  var setMode = function (m) { if (m) document.documentElement.setAttribute('data-mode', m); else document.documentElement.removeAttribute('data-mode'); };
  try { setMode(localStorage.getItem(MODE_KEY)); } catch (e) {}
  $('modeBtn').onclick = function () {
    var cur = document.documentElement.getAttribute('data-mode') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var next = cur === 'dark' ? 'light' : 'dark';
    setMode(next); try { localStorage.setItem(MODE_KEY, next); } catch (e) {}
  };

  function all() { stats(); users(); groups(); secret(); content(); reports(); backupState(); if (document.querySelector('.pane.on[data-pane="audit"]')) audit(); }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var d = b.dataset;
    if (d.rh) {
      api('/reports/' + d.rh + '/handle', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(function (x) { msg(x.s === 200 ? 'البلاغ اتقفل' : 'مقدرش أقفل البلاغ'); reports(); });
    }
    if (d.p) {
      if (!confirm('حذف المنشور ' + d.p + '؟')) return;
      api('/posts/' + d.p, { method: 'DELETE' }).then(function () { msg('اتمسح المنشور ' + d.p); all(); });
    }
    if (d.s) {
      if (!confirm('حذف القصة ' + d.s + '؟')) return;
      api('/stories/' + d.s, { method: 'DELETE' }).then(function () { msg('اتمسحت القصة ' + d.s); all(); });
    }
    if (d.src) {
      if (!confirm('حذف كل ريلز @' + d.src + '؟')) return;
      if (!confirm('تأكيد تاني: حذف كل ريلز @' + d.src + ' نهائيًا؟')) return;
      api('/reels/source/' + encodeURIComponent(d.src), { method: 'DELETE' }).then(function (x) {
        msg(x.s === 200 ? ('اتمسح ' + ((x.d && x.d.deleted) || 0) + ' ريل') : ('مش اتمسح (' + x.s + ')'));
        all();
      });
    }
    if (d.delgroup) {
      var gg = d.delgroup.split('|');
      if (!confirm('حذف الجروب "' + gg[1] + '" وكل رسايله؟ مفيش رجوع.')) return;
      if (!confirm('تأكيد تاني: حذف الجروب "' + gg[1] + '" نهائيًا؟')) return;
      api('/groups/' + gg[0], { method: 'DELETE' }).then(function (x) {
        msg(x.s === 200 ? 'اتمسح الجروب ' + gg[1] : 'مش اتمسح (' + x.s + ')');
        all();
      });
    }
    if (d.del) {
      var d1 = d.del.split('|');
      if (!confirm('حذف حساب ' + d1[1] + ' نهائيًا؟ كل حاجة فيه هتتمسح ومفيش رجوع.')) return;
      if (!confirm('تأكيد تاني: حذف نهائي لحساب ' + d1[1] + '؟')) return;
      api('/users/' + d1[0], { method: 'DELETE' }).then(function (x) {
        msg(x.s === 200 ? 'اتمسح ' + d1[1] : 'مش اتمسح (' + x.s + ')');
        all();
      });
    }
    if (d.open) window.open(location.origin + '/', '_blank');
    if (d.copy) { var el = $('lk' + d.copy); if (el) copy(el.value); }
    if (d.mkcode) {
      var p1 = d.mkcode.split('|'), gid = p1[0], uname = p1[1];
      api('/secret/code', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ groupId: gid, username: uname }) })
        .then(function (x) {
          var cell = $('cd_' + gid + '_' + uname);
          if (x.s !== 200) { if (cell) cell.textContent = 'مش اتعمل (' + x.s + ')'; return; }
          if (cell) cell.innerHTML = '<b>' + esc(x.d.code) + '</b> <button class="ghost mini" data-copycode="' + esc(x.d.code) + '">انسخ</button>';
        });
    }
    if (d.copycode) copy(d.copycode);
    if (d.copyjoin) copy(String(d.copyjoin).split('|')[1] || '');
    if (d.rotatejoin) {
      api('/secret/' + d.rotatejoin + '/joincode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
        .then(function (x) {
          if (x.s !== 200) { msg('مش اتعمل (' + x.s + ')'); return; }
          copy(x.d.code);
          msg('كود الجروب الجديد: ' + x.d.code);
          secret();
        });
    }
    if (d.closejoin) {
      api('/secret/' + d.closejoin + '/joincode', { method: 'DELETE' })
        .then(function (x) {
          msg(x.s === 200 ? 'الكود اتقفل' : 'مش اتعمل (' + x.s + ')');
          secret();
        });
    }
    if (d.revoke) {
      var p2 = d.revoke.split('|');
      if (!confirm('منع ' + p2[1] + ' من الجروب؟ هيخرج والكود القديم مش هيفتحله.')) return;
      api('/secret/revoke', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ groupId: p2[0], username: p2[1] }) })
        .then(function () { msg('اتمنع ' + p2[1]); secret(); });
    }
    if (d.allow) {
      var p3 = d.allow.split('|');
      api('/secret/allow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ groupId: p3[0], username: p3[1] }) })
        .then(function (x) {
          if (x.s !== 200) { msg('مش اتعمل (' + x.s + ')'); return; }
          msg('اتسمحله تاني. كود جديد لـ ' + p3[1] + ': ' + x.d.code);
          secret();
        });
    }
    if (b.id === 'mkSecret') {
      var name = $('secretName').value.trim();
      if (!name) { msg('اكتب اسم الجروب'); return; }
      api('/secret/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name }) })
        .then(function (x) {
          if (x.s !== 200) { msg('مش اتعمل (' + x.s + ')'); return; }
          $('secretName').value = '';
          var link = location.origin + '/sg/' + x.d.slug;
          $('newLink').innerHTML = '<input readonly value="' + esc(link) + '" style="flex:1 1 200px" id="newLinkInput">' +
            '<button class="ghost" data-copylink="1">انسخ اللينك</button>';
          msg('اتعمل الجروب. اللينك فوق.');
          secret();
        });
    }
    if (d.copylink) { var ni = $('newLinkInput'); if (ni) copy(ni.value); }
  });

  function probe() {
    var el = $('probe');
    if (!el) return;
    el.innerHTML = '<div class="box"><p class="hint">قياس قراءة بس: مفيش رفع ولا نشر ولا بوست. حط لحد 5 لينكات تيك توك، كل واحد في سطر. النتيجة بتقول هل السيرفر جاب ملف الفيديو ولا تيك توك منعه، وبتحسب نسبة المنع.</p>' +
      '<textarea id="probeLinks" rows="4" style="width:100%;max-width:100%"></textarea>' +
      '<div class="row" style="margin-top:8px"><button id="probeRun">اقيس</button><small id="probeMsg"></small></div>' +
      '<div id="probeOut"></div></div>';
    $('probeRun').onclick = function () {
      var links = $('probeLinks').value;
      if (!links.trim()) { $('probeMsg').textContent = 'حط لينك الأول'; return; }
      $('probeMsg').textContent = 'بيشتغل…';
      api('/import/probe', { method: 'POST', body: JSON.stringify({ links: links }) }).then(function (x) {
        $('probeMsg').textContent = '';
        if (x.s !== 200) { $('probeOut').innerHTML = '<p class="err">مش راجع (' + x.s + ')</p>'; return; }
        var d = x.d || {};
        var s = d.summary || {};
        var head = '<div class="box"><b>اتجرب ' + (s.links || 0) + ' لينك</b><br>' +
          '<small>جابوا ملف: ' + (s.media_ready || 0) + ' · تيك توك منع: ' + (s.blocked || 0) +
          ' · مفيش ليستة: ' + (s.no_list || 0) + ' · لينك مش مفهوم: ' + (s.bad_link || 0) +
          ' · اتخطى: ' + (s.skipped || 0) + ' · خطأ: ' + (s.error || 0) + '</small><br>' +
          '<small>نسبة المنع: ' + (s.block_rate_percent == null ? '-' : s.block_rate_percent + '%') + '</small></div>';
        var rows = (d.items || []).map(function (it) {
          var at = (it.attempts || []).map(function (a) {
            return esc(a.strategy + ': ' + (a.error ? a.error : ('HTTP ' + (a.status || '-') + (a.statusCode ? ' / ' + a.statusCode : '') + (a.items != null ? ' / ' + a.items + ' فيديو' : '') + (a.media ? ' / ملف ✔' : ''))));
          }).join('<br>');
          return '<tr><td>' + esc(String(it.line || '').slice(0, 60)) + '</td><td>' + esc(it.result || '') + '</td><td><small>' + at + '</small></td></tr>';
        }).join('');
        $('probeOut').innerHTML = head + '<table><tr><th>اللينك</th><th>النتيجة</th><th>المحاولات</th></tr>' + (rows || '<tr><td colspan="3">مفيش</td></tr>') + '</table>';
      });
    };
  }

  document.addEventListener('click', function (e) {
    var s = e.target.closest('[data-copylink]');
    if (!s) return;
    var ni = $('newLinkInput');
    if (ni) copy(ni.value);
  });

  // ---------- التحية ----------
  function greetList() {
    api('/greeting/users').then(function (x) {
      if (x.s !== 200) { $('gPick').innerHTML = '<p class="err">مش راجع (' + x.s + ')</p>'; return; }
      var rows = (x.d.users || []).map(function (u) {
        return '<label class="chip" style="margin:3px 4px 0 0"><input type="checkbox" value="' + esc(u.username) + '"> @' + esc(u.username) +
          (u.pending ? ' <small>(' + u.pending + ' مستنية)</small>' : '') + '</label>';
      }).join('');
      $('gPick').innerHTML = rows || '<p class="hint">مفيش مستخدمين.</p>';
    });
  }
  // بيرجّع {body} أو {problem} — عشان «مستخدم واحد» من غير اسم يبقى رسالة واضحة، مش «0 حساب».
  function greetPayload() {
    var mode = $('gMode').value;
    var text = ($('gText') && $('gText').value || '').trim() || 'دي تحية لعمك مورا';
    if (mode === 'all') return { body: { mode: 'all', title: text } };
    if (mode === 'one') {
      var n = ($('gName').value || '').trim().replace(/^@/, '');
      if (!n) return { problem: 'اكتب اسم المستخدم في الخانة الأول' };
      return { body: { mode: 'one', title: text, usernames: [n] } };
    }
    var picked = [].slice.call($('gPick').querySelectorAll('input:checked')).map(function (i) { return i.value; });
    if (!picked.length) return { problem: 'اختار مستخدم واحد على الأقل من القايمة' };
    return { body: { mode: 'many', title: text, usernames: picked } };
  }
  function greetBody() {
    var p = greetPayload();
    if (p.problem) { $('gMsg').textContent = p.problem; return null; }
    return p.body;
  }
  $('gMode').onchange = function () {
    $('gName').style.display = $('gMode').value === 'one' ? '' : 'none';
    $('gPick').style.display = $('gMode').value === 'many' ? '' : 'none';
    $('gMsg').textContent = '';
  };
  $('gCheck').onclick = function () {
    var body = greetBody();
    if (!body) return;
    $('gMsg').textContent = 'بنجهّز العدد…';
    api('/greeting/preview?mode=' + encodeURIComponent(body.mode), { method: 'POST', body: JSON.stringify(body) }).then(function (x) {
      if (x.s !== 200) { $('gMsg').textContent = 'مش راجع (' + x.s + ')'; return; }
      var d = x.d || {};
      var tot = d.totals || {};
      // الوضع اللي السيرفر فهمه بيتكتب على الشاشة: لو مش نفس اللي مختاره، المشكلة في وصول الطلب مش في الاستعلام.
      var modeNames = { all: 'كل الموجودين', one: 'مستخدم واحد', many: 'أكتر من مستخدم' };
      $('gMsg').textContent = 'هتتبعت لـ ' + (d.count || 0) + ' حساب (' + (modeNames[d.mode] || d.mode || '؟') + ')' + (d.count ? ': ' + (d.usernames || []).slice(0, 8).join(', ') + (d.count > 8 ? '…' : '') : '');
      if (!d.count) $('gMsg').textContent += ' — القاعدة فيها ' + (tot.users == null ? '؟' : tot.users) + ' حساب، منهم ' + (tot.real == null ? '؟' : tot.real) + ' مستخدم حقيقي';
      // الرد الخام من السيرفر، عشان أي رقم غريب يبان على الشاشة من غير تخمين.
      $('gMsg').title = JSON.stringify(d);
      // لو العدد صفر: عيّنة الصفوف الخام على الشاشة (بدون أي أسرار) عشان السبب يبان من غير تخمين.
      if (!d.count && tot.sample) $('gMsg').textContent += ' · عيّنة: ' + JSON.stringify(tot.sample);
    });
  };
  $('gSend').onclick = function () {
    var body = greetBody();
    if (!body) return;
    api('/greeting/preview?mode=' + encodeURIComponent(body.mode), { method: 'POST', body: JSON.stringify(body) }).then(function (x) {
      if (x.s !== 200) { $('gMsg').textContent = 'مش راجع (' + x.s + ')'; return; }
      var d = x.d || {};
      if (!d.count) { var t = d.totals || {}; $('gMsg').textContent = 'مفيش مستلمين — القاعدة فيها ' + (t.users == null ? '؟' : t.users) + ' حساب، منهم ' + (t.real == null ? '؟' : t.real) + ' مستخدم حقيقي'; return; }
      var who = d.mode === 'all' ? 'كل الموجودين على المنصة (' + d.count + ' حساب)' : (d.count === 1 ? '@' + d.usernames[0] : d.count + ' حسابات');
      if (!confirm('ابعت التحية لـ ' + who + '؟' + String.fromCharCode(10, 10) + 'كل واحد فيهم مش هيقدر يدخل التطبيق غير لما يسمع المقطع كامل.')) return;
      $('gMsg').textContent = 'بنبعت…';
      api('/greeting/send', { method: 'POST', body: JSON.stringify(Object.assign({ confirm: true }, body)) }).then(function (y) {
        if (y.s !== 200) {
          var why = { not_confirmed: 'الطلب وصل من غير تأكيد — اعمل تحديث للصفحة وجرب تاني', no_recipients: 'مفيش مستلمين مطابقين للاختيار' }[y.d && y.d.error] || '';
          $('gMsg').textContent = 'مش اتبعت (' + y.s + ')' + (why ? ' — ' + why : '');
          return;
        }
        $('gMsg').textContent = 'اتبعتت لـ ' + y.d.sent + ' حساب. الإرسال رقم ' + y.d.sendId;
        greetSends(); greetList();
      });
    });
  };
  function greetSends() {
    api('/greeting/sends').then(function (x) {
      if (x.s !== 200) { $('gSends').innerHTML = '<p class="err">مش راجع (' + x.s + ')</p>'; return; }
      var rows = (x.d.sends || []).map(function (s) {
        var who = s.mode === 'all' ? 'الكل' : (s.mode === 'one' ? 'حساب واحد' : s.mode === 'many' ? 'مختارين' : 'أول فتح');
        return '<tr><td>' + s.id + '</td><td>' + esc(who) + '</td><td>' + esc(s.title || '') + '</td><td>' + s.recipients + '</td><td>' + s.listened + '</td><td>' + dt(s.created_at) + '</td><td><small>' +
          (s.waiting.length ? 'لسه: ' + s.waiting.map(function (w) { return '@' + esc(w); }).join(', ') : 'الكل سمع') + '</small></td></tr>';
      }).join('');
      $('gSends').innerHTML = '<table><tr><th>#</th><th>النوع</th><th>الرسالة</th><th>المستلمين</th><th>سمعوا</th><th>الوقت</th><th>اللي لسه</th></tr>' + (rows || '<tr><td colspan="7">مفيش إرسالات</td></tr>') + '</table>';
    });
  }
  greetList(); greetSends();
  $('gMode').onchange();

  function millionBankState(note) {
    var field = $('millionBankFile'), btn = $('millionBankSend'), state = $('millionBankState');
    if (!field || !btn || !state) return;
    api('/million/bank').then(function (x) {
      if (x.s !== 200) throw Error('unavailable');
      state.textContent = (note ? note + ' ' : '') + 'الإجمالي: ' + x.d.count + ' / 15000 سؤال.';
      field.disabled = btn.disabled = x.d.count >= 15000;
    }).catch(function () { state.textContent = 'مش قادر أجيب حالة بنك الأسئلة.'; });
    btn.onclick = async function () {
      const file = field.files[0];
      if (!file || file.size > 512000) { state.textContent = 'اختار ملف JSON سليم لحد ٥٠٠ كيلوبايت.'; return; }
      let questions;
      try { questions = JSON.parse(await file.text()); } catch (_) { state.textContent = 'الملف مش JSON سليم.'; return; }
      if (!Array.isArray(questions) || !confirm('تستورد الدفعة؟ الأسئلة المكررة مش هتتضاف.')) return;
      field.disabled = btn.disabled = true;
      try {
        const x = await api('/million/bank', { method:'POST', body:JSON.stringify({ questions }) });
        if (x.s === 201 || x.s === 200) { field.value = ''; millionBankState('اتضاف ' + x.d.added + '، واترفض ' + x.d.duplicate + ' مكرر.'); return; }
        if (x.s === 409) { millionBankState(); return; }
        state.textContent = 'الأسئلة ما اتثبتتش. راجع صيغة الملف.';
      } catch (_) { state.textContent = 'الطلب ما وصلش. حدّث حالة البنك قبل ما تحاول تاني.'; }
      field.disabled = btn.disabled = false;
    };
  }

  $('reload').onclick = function () { all(); millionBankState(); };
  millionBankState();
  probe();
  $('q').oninput = users;
  document.addEventListener('change', function (e) {
    var sel = e.target.closest && e.target.closest('[data-ttl]');
    if (!sel) return;
    api('/users/' + sel.getAttribute('data-ttl') + '/title', { method: 'POST', body: JSON.stringify({ title: sel.value }) }).then(function (x) {
      if (x.s !== 200) alert('مش اتحفظ: ' + x.s);
    });
  });
  all();
})();
