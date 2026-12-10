'use strict';
// الإشعارات الداخلية (API بس). الواجهة اتشالت بقرار من صاحب المشروع (ca37cd6)، والـAPI متساب
// عشان الإشعارات بتتسجل لسه (notify في server.js) ومفيش حاجة بتتمسح.
// اتنقل من server.js زي ما هو من غير أي تغيير في السلوك.
function mount(app, { db, requireUser, userBrief }) {
  app.get('/api/notifications', requireUser, (req, res) => {
    const rows = db.all(
      `SELECT n.id, n.kind, n.ref_id, n.read, n.created_at, u.username, u.name, u.avatar, p.kind AS ref_kind FROM notifications n
       JOIN users u ON u.id = n.actor_id LEFT JOIN posts p ON p.id = n.ref_id
       WHERE n.user_id = ? ORDER BY n.id DESC LIMIT 50`, req.me.id);
    const unread = db.get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0', req.me.id).n;
    res.json({ unread, items: rows.map(r => ({ id: r.id, kind: r.kind, refId: r.ref_id, refKind: r.ref_kind || null, read: !!r.read, ts: r.created_at, actor: userBrief(r) })) });
  });
  
  app.post('/api/notifications/read', requireUser, (req, res) => {
    db.run('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0', req.me.id);
    res.json({ ok: true });
  });
}

module.exports = { mount };
