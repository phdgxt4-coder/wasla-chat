'use strict';
// الجروب السري: جروب عادي في كل حاجة (رسايل، صور، فويس) بس الدخول بكود لمرة واحدة.
// - مفيش انضمام بلينك دعوة أو بحث. الأدمن بيولّد كود لشخص معيّن، والشخص بيدخله مرة واحدة.
// - الأدمن يقدر يمنع عضو: بيخرج من الجروب والكود القديم مش هيفتحله تاني.
// - الأدمن يقدر يسمحله تاني بكود جديد.
// - الجروب السري مش بيتشمسح حتى لو فضل من غير أعضاء.
const crypto = require('crypto');

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{2,39}$/;

// الكود بيتخزن ويقارن من غير شرطات ولا مسافات، عشان اللي بيكتبه بإيده يوصل لنفس النتيجة.
const norm = (code) => String(code || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const hash = (code) => crypto.createHash('sha256').update(norm(code)).digest('hex');
const newCode = () => {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const b = crypto.randomBytes(12);
  for (let i = 0; i < 12; i++) s += a[b[i] % a.length];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12);
};

function mount(app, { db, requireUser }) {
  const memberOf = (gid, uid) => db.get('SELECT 1 AS x FROM group_members WHERE group_id = ? AND user_id = ? AND pending = 0', gid, uid);

  // معلومات بسيطة للصفحة (الاسم بس، من غير أعضاء ولا أي محتوى).
  app.get('/api/secret/info', (req, res) => {
    const slug = String(req.query.slug || '').trim().toLowerCase();
    if (!SLUG_RE.test(slug)) return res.status(404).json({ error: 'not_found' });
    const g = db.get('SELECT id, name FROM chat_groups WHERE secret_slug = ? AND is_secret = 1', slug);
    if (!g) return res.status(404).json({ error: 'not_found' });
    res.json({ name: g.name });
  });

  // دخول بالكود: مرة واحدة لكل شخص، وممنوع لو اتمنع.
  app.post('/api/secret/join', requireUser, (req, res) => {
    const slug = String((req.body && req.body.slug) || '').trim().toLowerCase();
    const code = String((req.body && req.body.code) || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (!SLUG_RE.test(slug) || code.length < 8) return res.status(400).json({ error: 'bad_code' });
    const g = db.get('SELECT id, name FROM chat_groups WHERE secret_slug = ? AND is_secret = 1', slug);
    if (!g) return res.status(404).json({ error: 'not_found' });
    if (db.get('SELECT 1 AS x FROM secret_blocks WHERE group_id = ? AND user_id = ?', g.id, req.me.id)) return res.status(403).json({ error: 'blocked' });
    if (memberOf(g.id, req.me.id)) return res.json({ ok: true, already: true, name: g.name, id: g.id });
    const row = db.get('SELECT id, user_id, used_at FROM secret_codes WHERE group_id = ? AND code_hash = ?', g.id, hash(code));
    if (!row) {
      // كود الجروب الواحد اللي الأدمن بيشوفه وينسخه من اللوحة. الكود الشخصي (مرة واحدة) لسه شغال زي ما هو.
      const gc = db.get('SELECT join_code FROM chat_groups WHERE id = ?', g.id);
      if (gc && gc.join_code && norm(code) === norm(gc.join_code)) {
        db.run("INSERT OR IGNORE INTO group_members (group_id, user_id, role, pending, joined_at) VALUES (?, ?, 'member', 0, ?)", g.id, req.me.id, Date.now());
        return res.json({ ok: true, name: g.name, id: g.id });
      }
      return res.status(400).json({ error: 'bad_code' });
    }
    if (row.used_at || Number(row.user_id) !== Number(req.me.id)) return res.status(400).json({ error: 'bad_code' });
    db.tx(() => {
      db.run('UPDATE secret_codes SET used_at = ? WHERE id = ?', Date.now(), row.id);
      db.run("INSERT OR IGNORE INTO group_members (group_id, user_id, role, pending, joined_at) VALUES (?, ?, 'member', 0, ?)", g.id, req.me.id, Date.now());
      // Joining does not rotate anything: a newcomer is handed the room's existing key material (every live
      // epoch) by a member who already holds it, so the history that is already there stays readable to them.
      // The key is rotated on removal instead, which is what stops a removed member reading anything new.
    });
    res.json({ ok: true, name: g.name, id: g.id });
  });

  // ===== صفحة الدخول: /sg/<slug> =====
  app.get('/sg/:slug', (req, res) => {
    const slug = String(req.params.slug || '').toLowerCase();
    if (!SLUG_RE.test(slug)) return res.status(404).type('text/plain; charset=utf-8').send('غير موجود');
    const g = db.get('SELECT id, name FROM chat_groups WHERE secret_slug = ? AND is_secret = 1', slug);
    if (!g) return res.status(404).type('text/plain; charset=utf-8').send('غير موجود');
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(joinPage(slug, g.name));
  });

  // الـCSP بيسمح بس بسكريبتات من نفس الموقع.
  app.get('/sg/:slug/join.js', (req, res) => {
    const slug = String(req.params.slug || '').toLowerCase();
    if (!SLUG_RE.test(slug)) return res.status(404).send('');
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/javascript').send(joinJs(slug));
  });
}

function joinPage(slug, name) {
  const safeName = String(name).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const s = String(slug).replace(/[^a-z0-9_-]/g, '');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${safeName} — وصلة</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1020;color:#e8eefc;font:16px/1.7 system-ui,"Segoe UI",sans-serif;padding:20px}
.card{width:min(100%,380px);background:#141b2e;border:1px solid #243049;border-radius:22px;padding:22px}
h1{font-size:20px;margin:0 0 6px}p{color:#93a1bd;font-size:14px;margin:0 0 16px}
input{width:100%;box-sizing:border-box;background:#0e1526;border:1px solid #243049;color:#e8eefc;border-radius:14px;padding:13px 14px;font:inherit;letter-spacing:2px;text-align:center}
button{width:100%;margin-top:12px;background:#2f80ff;border:0;color:#fff;border-radius:14px;padding:13px;font:inherit;font-weight:700}
.err{color:#ff9aa8;font-size:13px;min-height:1.4em;margin-top:10px}
.ok{color:#7ce0b0}
</style></head><body>
<div class="card"><h1>${safeName}</h1><p>اكتب كود الدخول اللي وصلك. الكود بيشتغل مرة واحدة وبيفتح الجروب في حسابك.</p>
<input id="c" placeholder="XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" maxlength="14">
<button id="go">افتح الجروب</button><p class="err" id="e"></p></div>
<script src="/sg/${s}/join.js" defer></script></body></html>`;
}

function joinJs(slug) {
  return `(function(){
var s=${JSON.stringify(slug)};
var c=document.getElementById('c'),e=document.getElementById('e'),go=document.getElementById('go');
c.addEventListener('input',function(){var v=c.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,12);
  c.value=v.replace(/(.{4})(?=.)/g,'$1-');});
go.onclick=function(){
  var code=c.value.replace(/[^A-Za-z0-9]/g,'').toUpperCase();
  if(code.length<8){e.textContent='اكتب الكود كامل';return;}
  go.disabled=true;e.textContent='';
  fetch('/api/secret/join',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({slug:s,code:code})})
  .then(function(r){return r.json().then(function(d){return {s:r.status,d:d};});})
  .then(function(x){
    if(x.s===200){e.className='err ok';e.textContent='تم. الجروب بقى في حسابك، جاري التحويل...';setTimeout(function(){location.href='/?g='+encodeURIComponent(x.d.id);},900);return;}
    go.disabled=false;
    var m={'bad_code':'الكود مش صح أو مستخدم قبل كده','blocked':'الدخول مش متاح لك','not_found':'الجروب مش موجود','not_signed_in':'سجّل الدخول الأول بعدين افتح اللينك تاني'};
    e.textContent=m[x.d&&x.d.error]||'حصلت مشكلة، جرب تاني';
  }).catch(function(){go.disabled=false;e.textContent='مفيش اتصال بالإنترنت';});
};
})();`;
}

module.exports = { mount, newCode, hash, norm, SLUG_RE };
