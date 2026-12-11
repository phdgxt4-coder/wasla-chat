'use strict';
// سقف التخزين. الفوليوم اللي فيه قاعدة البيانات هو نفسه اللي بتتكتب عليه الملفات المرفوعة،
// فكل مسار بيرفع حاجة على الديسك لازم يعدّي من هنا قبل ما يكتب:
//   - مساحة فاضية كافية فوق احتياطي محجوز لقاعدة البيانات والنسخ
//   - سقف إجمالي لكل حساب
//   - سقف لمجموع ملفات الأعضاء على السيرفر كله
// العدّاد بيتسجل في جدول upload_bytes (بايت لكل حساب)، وبيتظبط من الديسك عند كل إقلاع.
// ولو الرفض جه من العدّاد، بنعيد حساب صاحب الحساب من الديسك الأول: ملف اتحذف مايفضلش محسوب عليه.
const fs = require('fs');
const path = require('path');

const MB = 1024 * 1024;
// السقف لكل حساب أعلى من أكبر حساب على الموقع بمسافة، ومش بيغطي نص الفوليوم لوحده.
const USER_MAX = Number(process.env.UPLOAD_USER_MAX) || 200 * MB;
const TOTAL_MAX = Number(process.env.UPLOADS_TOTAL_MAX) || 350 * MB;
const RESERVE = Number(process.env.FREE_RESERVE_BYTES) || 40 * MB;

function freeBytes(dir) {
  try { const st = fs.statfsSync(dir); return Number(st.bavail) * Number(st.bsize); } catch (e) { return null; }
}

// مجموع أحجام كل اللي على الفوليوم (الموسيقى المشتركة والملفات اليتيمة كمان) — ده اللي بيحمي المساحة.
function dirBytes(dir) {
  let total = 0;
  const walk = (d) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      try { total += fs.statSync(p).size; } catch (err) { /* الملف مشي في النص */ }
    }
  };
  walk(dir);
  return total;
}

function create({ db, dir, log }) {
  db.run('CREATE TABLE IF NOT EXISTS upload_bytes (user_id INTEGER PRIMARY KEY, bytes INTEGER NOT NULL DEFAULT 0)');
  let total = 0;

  const rowBytes = (userId) => Number((db.get('SELECT bytes FROM upload_bytes WHERE user_id = ?', userId) || {}).bytes) || 0;
  // مجموع ملفات الأعضاء بس. مكتبة الأغاني المشتركة مش محسوبة هنا، ومكانها فحص المساحة الفاضية.
  const sumRows = () => Number((db.get('SELECT COALESCE(SUM(bytes), 0) AS n FROM upload_bytes') || {}).n) || 0;
  const fileSize = (name) => {
    if (!name || typeof name !== 'string') return 0;
    try { return fs.statSync(path.join(dir, name)).size; } catch (e) { return 0; }
  };

  // كل ملفات الحساب اللي على الديسك، من القاعدة نفسها: منشورات، ألبومات، ستوريز، وملفات الشات المشفّرة.
  function diskBytesOf(userId) {
    let bytes = 0;
    for (const r of db.all("SELECT file FROM posts WHERE user_id = ? AND file IS NOT NULL AND file <> ''", userId)) bytes += fileSize(r.file);
    for (const r of db.all('SELECT ph.file AS file FROM post_photos ph JOIN posts p ON p.id = ph.post_id WHERE p.user_id = ?', userId)) bytes += fileSize(r.file);
    for (const r of db.all('SELECT name FROM blobs WHERE user_id = ?', userId)) bytes += fileSize(r.name);
    for (const r of db.all("SELECT file FROM stories WHERE user_id = ? AND file IS NOT NULL AND file <> ''", userId)) bytes += fileSize(r.file);
    return bytes;
  }

  function writeRow(userId, bytes) {
    db.run('INSERT INTO upload_bytes (user_id, bytes) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET bytes = excluded.bytes', userId, Math.max(0, Math.floor(bytes)));
  }

  // بيرجّع سبب الرفض أو null. bytes = المقاس اللي الطلب عايز يكتبه دلوقتي.
  function check(userId, bytes) {
    const want = Math.max(0, Math.floor(Number(bytes) || 0));
    if (!want) return null;
    const free = freeBytes(dir);
    if (free !== null && free - want < RESERVE) return { status: 507, error: 'storage_full' };
    if (!userId) return null;
    if (rowBytes(userId) + want > USER_MAX) {
      // يمكن ملفات الحساب اتقلّت أو اتحذفت: بنعيد الحساب من الديسك قبل ما نرفض.
      const real = diskBytesOf(userId);
      writeRow(userId, real);
      if (real + want > USER_MAX) return { status: 413, error: 'storage_quota', cap: USER_MAX };
    }
    if (total + want > TOTAL_MAX) {
      // ملفات الحسابات بس هي اللي بتتحسب في السقف العام؛ مكتبة الأغاني المشتركة ليها حسابها في فحص المساحة.
      total = sumRows();
      if (total + want > TOTAL_MAX) return { status: 503, error: 'storage_busy', cap: TOTAL_MAX };
    }
    return null;
  }

  // لما ملف بيتشال (ستوري خلص وقته، بوست اتحذف، رسالة اتمسحت) البايتات بترجع لصاحبها،
  // فالعدّاد مايفضلش يحسب عليه حاجة مش موجودة.
  function refund(userId, bytes) {
    const n = Math.max(0, Math.floor(Number(bytes) || 0));
    if (!userId || !n) return;
    db.run('UPDATE upload_bytes SET bytes = MAX(0, bytes - ?) WHERE user_id = ?', n, userId);
    total = Math.max(0, total - n);
  }

  // بعد أي كتابة ناجحة: البايتات بتتحسب على صاحبها وعلى السيرفر.
  function charge(userId, bytes) {
    const n = Math.max(0, Math.floor(Number(bytes) || 0));
    if (!userId || !n) return;
    db.run('INSERT INTO upload_bytes (user_id, bytes) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET bytes = upload_bytes.bytes + excluded.bytes', userId, n);
    total += n;
  }

  // إعادة الحساب عند الإقلاع: العدّاد بيتبني من الديسك، فمايفضلش غلط بعد حذف أو نقل ملفات.
  function reconcile() {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* مفيش مجلد، مفيش ملفات */ }
    const sums = new Map();
    const add = (userId, bytes) => { if (!userId || !bytes) return; sums.set(userId, (sums.get(userId) || 0) + bytes); };
    for (const r of db.all("SELECT user_id, file FROM posts WHERE file IS NOT NULL AND file <> ''")) add(r.user_id, fileSize(r.file));
    for (const r of db.all('SELECT p.user_id AS user_id, ph.file AS file FROM post_photos ph JOIN posts p ON p.id = ph.post_id')) add(r.user_id, fileSize(r.file));
    for (const r of db.all('SELECT user_id, name FROM blobs')) add(r.user_id, fileSize(r.name));
    for (const r of db.all("SELECT user_id, file FROM stories WHERE file IS NOT NULL AND file <> ''")) add(r.user_id, fileSize(r.file));
    db.tx(() => {
      db.run('DELETE FROM upload_bytes');
      for (const [userId, bytes] of sums) writeRow(userId, bytes);
    });
    total = sumRows();
    const folder = dirBytes(dir);
    if (log) {
      // أعلى الحسابات بس، عشان السقف يتظبط على أرقام حقيقية مش على تخمين.
      const top = [...sums.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
        .map(([id, bytes]) => {
          const u = db.get('SELECT username FROM users WHERE id = ?', id);
          return (u ? u.username : id) + ' ' + Math.round(bytes / MB) + 'MB';
        }).join(', ');
      log(`storage: members ${Math.round(total / MB)}MB across ${sums.size} accounts, folder ${Math.round(folder / MB)}MB (music library included), cap ${Math.round(USER_MAX / MB)}MB per account / ${Math.round(TOTAL_MAX / MB)}MB for members${top ? ' — top: ' + top : ''}`);
    }
    return { total, users: sums.size };
  }

  return { check, charge, refund, reconcile, userBytes: rowBytes, diskBytesOf, dirBytes: () => dirBytes(dir), limits: { USER_MAX, TOTAL_MAX, RESERVE } };
}

module.exports = { create, freeBytes, dirBytes, USER_MAX, TOTAL_MAX, RESERVE };
