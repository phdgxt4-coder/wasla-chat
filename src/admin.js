'use strict';
// لوحة الأدمن المخفية.
// - مفيش أي لينك أو زرار ليها في الموقع، وملفاتها مش بتتحمل لحد تاني.
// - المسار فيه توكن سري من متغير بيئة (ADMIN_PATH) مش موجود في الكود ولا في GitHub.
// - كل طلب لازم يكون: التوكن صح + جلسة دخول + المستخدم من قائمة ADMIN_USERS.
// - أي طلب تاني بيرجع نفس رد الموقع للسكة الغلط بالظبط (404 "غير موجود")، فمفيش أي إشارة إن فيه حاجة هنا.
const crypto = require('crypto');

// نفس رد الموقع بالظبط للسكة الغلط. بنحط الحالة على res مباشرة عشان ميتعارضش مع أي status متحجز.
const NOT_FOUND = (res) => { res.statusCode = 404; res.setHeader('content-type', 'text/plain; charset=utf-8'); res.send('غير موجود'); };

function mount(app, { db, requireUser }) {
  const TOKEN = String(process.env.ADMIN_PATH || '').trim();
  const ADMINS = String(process.env.ADMIN_USERS || 'phdgxt4').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (TOKEN.length < 24) return; // من غير توكن قوي اللوحة مقفولة تمامًا
  const tokBuf = Buffer.from(TOKEN, 'utf8');

  const tokenOk = (t) => {
    const b = Buffer.from(String(t || ''), 'utf8');
    return b.length === tokBuf.length && crypto.timingSafeEqual(b, tokBuf);
  };
  const isAdmin = (req) => !!(req.me && ADMINS.includes(String(req.me.username || '').toLowerCase()));

  // بوابة واحدة لكل مسارات اللوحة: توكن + جلسة + هوية أدمن، وإلا 404 زي أي سكة مش موجودة.
  const gate = (req, res, next) => {
    if (!tokenOk(req.params.token)) return NOT_FOUND(res);
    // لو مفيش جلسة، requireUser بيرد 401 — وده بيفضح إن السكة موجودة. بنحوّله لنفس 404.
    let hide = false;
    const json = res.json.bind(res);
    res.json = (body) => (hide ? NOT_FOUND(res) : json(body));
    const status = res.status.bind(res);
    res.status = (code) => { if (code === 401 || code === 403) hide = true; return res; };
    requireUser(req, res, () => {
      if (!isAdmin(req)) return NOT_FOUND(res);
      next();
    });
  };

  const base = '/a/:token';

  app.get(base, gate, (req, res) => {
    res.type('html').send(page(req.params.token));
  });

  app.get(base + '/api/stats', gate, (req, res) => {
    const n = (sql) => { try { return db.get(sql).n; } catch (_) { return 0; } };
    res.json({
      users: n('SELECT COUNT(*) AS n FROM users WHERE is_bot = 0'),
      posts: n('SELECT COUNT(*) AS n FROM posts'),
      stories: n('SELECT COUNT(*) AS n FROM stories'),
      groups: n('SELECT COUNT(*) AS n FROM chat_groups'),
      messages: n('SELECT COUNT(*) AS n FROM messages'),
      comments: n('SELECT COUNT(*) AS n FROM comments'),
      sessions: n('SELECT COUNT(*) AS n FROM sessions'),
      uptime: Math.round(process.uptime()),
    });
  });

  app.get(base + '/api/users', gate, (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const rows = db.all(
      `SELECT u.id, u.username, u.name, u.email, u.created_at,
              (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id) AS last_seen
       FROM users u WHERE u.is_bot = 0 AND (? = '' OR lower(u.username) LIKE ?) ORDER BY u.id DESC LIMIT 200`,
      q, '%' + q + '%'
    );
    res.json({ users: rows.map(r => ({ ...r, admin: ADMINS.includes(String(r.username).toLowerCase()) })) });
  });

  app.get(base + '/api/groups', gate, (req, res) => {
    const rows = db.all(
      `SELECT g.id, g.name, g.username, g.is_public, g.created_at,
              (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.pending = 0) AS members
       FROM chat_groups g ORDER BY g.id DESC LIMIT 200`
    );
    res.json({ groups: rows });
  });

  // مراجعة المحتوى: آخر المنشورات والق stories مع حذف مباشر.
  app.get(base + '/api/content', gate, (req, res) => {
    const posts = db.all(`SELECT p.id, p.body, p.created_at, u.username FROM posts p JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 50`);
    const stories = db.all(`SELECT s.id, s.kind, s.text, s.caption, s.created_at, u.username FROM stories s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 50`);
    res.json({ posts, stories });
  });

  app.delete(base + '/api/posts/:id', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    const row = db.get('SELECT id FROM posts WHERE id = ?', id);
    if (!row) return res.status(404).json({ error: 'not_found' });
    db.run('DELETE FROM posts WHERE id = ?', id);
    res.json({ ok: true });
  });

  app.delete(base + '/api/stories/:id', gate, (req, res) => {
    const id = Number(req.params.id) || 0;
    const row = db.get('SELECT id FROM stories WHERE id = ?', id);
    if (!row) return res.status(404).json({ error: 'not_found' });
    db.run('DELETE FROM stories WHERE id = ?', id);
    res.json({ ok: true });
  });
}

function page(token) {
  const t = String(token).replace(/[^a-zA-Z0-9]/g, '');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>لوحة الإدارة</title>
<style>
:root{--bg:#0b1020;--card:#141b2e;--line:#243049;--ink:#e8eefc;--muted:#93a1bd;--gold:#e2bd83}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 system-ui,"Segoe UI",sans-serif;padding:18px}
h1{font-size:20px;margin:0 0 14px}h2{font-size:16px;margin:22px 0 10px;color:var(--gold)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}
.stat b{display:block;font-size:22px}.stat span{color:var(--muted);font-size:12px}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}
th,td{padding:8px 10px;text-align:start;border-bottom:1px solid var(--line);font-size:13px;vertical-align:top}
th{color:var(--muted);font-weight:600}
input,button{font:inherit}input{background:#0e1526;border:1px solid var(--line);color:var(--ink);border-radius:10px;padding:8px 10px}
button{background:#2f80ff;border:0;color:#fff;border-radius:10px;padding:6px 12px;cursor:pointer}
button.ghost{background:#22304d}button.danger{background:#b3261e}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
small{color:var(--muted)}
</style></head><body>
<h1>لوحة الإدارة</h1>
<div class="row"><input id="q" placeholder="ابحث باسم المستخدم"><button class="ghost" id="reload">تحديث</button><small id="msg"></small></div>
<div class="grid" id="stats"></div>
<h2>المستخدمون</h2><div id="users"></div>
<h2>الجروبات</h2><div id="groups"></div>
<h2>المنشورات</h2><div id="posts"></div>
<h2>القصص</h2><div id="stories"></div>
<script>
const TOK=${JSON.stringify(t)};
const api=(p,opt)=>fetch('/a/'+TOK+'/api'+p,Object.assign({credentials:'same-origin'},opt)).then(r=>r.json());
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=t=>t?new Date(t).toLocaleString('ar-EG'):'';
async function stats(){const s=await api('/stats');document.querySelector('#stats').innerHTML=
 Object.entries({users:'مستخدم',posts:'منشور',stories:'قصة',groups:'جروب',messages:'رسالة',comments:'تعليق',sessions:'جلسة'})
 .map(([k,l])=>'<div class="stat"><b>'+esc(s[k]||0)+'</b><span>'+l+'</span></div>').join('');}
async function users(){const q=document.querySelector('#q').value.trim();const d=await api('/users?q='+encodeURIComponent(q));
 document.querySelector('#users').innerHTML='<table><tr><th>#</th><th>الاسم</th><th>الإيميل</th><th>اتعمل</th><th>آخر ظهور</th></tr>'+
 (d.users||[]).map(u=>'<tr><td>'+u.id+'</td><td>'+esc(u.username)+(u.admin?' <small>(أدمن)</small>':'')+'</td><td>'+esc(u.email||'-')+'</td><td>'+dt(u.created_at)+'</td><td>'+dt(u.last_seen)+'</td></tr>').join('')+'</table>';}
async function groups(){const d=await api('/groups');
 document.querySelector('#groups').innerHTML='<table><tr><th>#</th><th>الاسم</th><th>@</th><th>أعضاء</th><th>عام</th></tr>'+
 (d.groups||[]).map(g=>'<tr><td>'+g.id+'</td><td>'+esc(g.name)+'</td><td>'+esc(g.username||'-')+'</td><td>'+g.members+'</td><td>'+(g.is_public?'نعم':'لأ')+'</td></tr>').join('')+'</table>';}
async function content(){const d=await api('/content');
 document.querySelector('#posts').innerHTML='<table><tr><th>#</th><th>صاحب المنشور</th><th>النص</th><th>التاريخ</th><th></th></tr>'+
 (d.posts||[]).map(p=>'<tr><td>'+p.id+'</td><td>'+esc(p.username)+'</td><td>'+esc((p.body||'').slice(0,90))+'</td><td>'+dt(p.created_at)+'</td><td><button class="danger" data-p="'+p.id+'">حذف</button></td></tr>').join('')+'</table>';
 document.querySelector('#stories').innerHTML='<table><tr><th>#</th><th>صاحب القصة</th><th>النوع</th><th>النص</th><th></th></tr>'+
 (d.stories||[]).map(s=>'<tr><td>'+s.id+'</td><td>'+esc(s.username)+'</td><td>'+esc(s.kind)+'</td><td>'+esc((s.text||s.caption||'').slice(0,60))+'</td><td><button class="danger" data-s="'+s.id+'">حذف</button></td></tr>').join('')+'</table>';}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.p){if(!confirm('حذف المنشور '+b.dataset.p+'؟'))return;await api('/posts/'+b.dataset.p,{method:'DELETE'});document.querySelector('#msg').textContent='اتمسح المنشور '+b.dataset.p;content();stats();}
 if(b.dataset.s){if(!confirm('حذف القصة '+b.dataset.s+'؟'))return;await api('/stories/'+b.dataset.s,{method:'DELETE'});document.querySelector('#msg').textContent='اتمسحت القصة '+b.dataset.s;content();stats();}
});
document.querySelector('#reload').onclick=()=>{stats();users();groups();content();};
document.querySelector('#q').oninput=()=>users();
stats();users();groups();content();
</script></body></html>`;
}

module.exports = { mount };
