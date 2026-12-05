'use strict';
// الهاشتاج: بيتقرا من نص المنشور ويتخزن في جدول post_tags، والترند وكل صفحة وسم بتقرا من الجدول ده.
// نفس القواعد في السيرفر والواجهة: # بعدها حروف (عربي أو إنجليزي) أو أرقام أو _ لحد ٤٠ حرف.
const MAX_TAGS = 10;
const MAX_LEN = 40;
const RE = /#([\p{L}\p{N}_]{1,40})/gu;

// الوسم بيتخزن ويترتب بحروف صغيرة عشان #مصر و#مصر_جديدة يتحسبوا صح، والعربي مالوش حالة.
function norm(raw) {
  return String(raw == null ? '' : raw)
    .normalize('NFKC')
    .replace(/^#+/, '')
    .trim()
    .toLowerCase()
    .slice(0, MAX_LEN);
}

function tagsIn(body) {
  const out = [];
  const s = String(body == null ? '' : body);
  RE.lastIndex = 0;
  let m;
  while ((m = RE.exec(s))) {
    const t = norm(m[1]);
    if (t && out.indexOf(t) === -1) out.push(t);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

// كل منشور جديد بيتسجل وسومه مرة واحدة. الحذف بيتشال لوحده مع المنشور (ON DELETE CASCADE).
function saveTags(db, postId, body) {
  const list = tagsIn(body);
  const now = Date.now();
  for (const tag of list) {
    db.run('INSERT OR IGNORE INTO post_tags (post_id, tag, created_at) VALUES (?, ?, ?)', postId, tag, now);
  }
  return list;
}

// مرة واحدة بعد التحديث: المنشورات القديمة اللي فيها # بتتسجل في الجدول عشان تظهر في الترند.
function backfillTags(db) {
  const row = db.get('SELECT COUNT(*) AS n FROM post_tags');
  if (row && row.n > 0) return 0;
  const posts = db.all("SELECT id, body FROM posts WHERE body LIKE '%#%'");
  let n = 0;
  for (const p of posts) n += saveTags(db, p.id, p.body).length;
  return n;
}

module.exports = { tagsIn, norm, saveTags, backfillTags, MAX_TAGS, MAX_LEN };
