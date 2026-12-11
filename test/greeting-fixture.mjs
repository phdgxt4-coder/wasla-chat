// Test-only fixture: mark greetings played in an isolated temporary test database.
// Tests that are not about the onboarding gate should start with an active session,
// just as a real member would after listening. Never pass production DATA_DIR here.
import Database from 'better-sqlite3';
import { join } from 'node:path';

function open(dataDir) {
  if (!dataDir || !String(dataDir).startsWith('/tmp/wasla-')) {
    throw new Error('greeting fixture only accepts an isolated /tmp/wasla-* database');
  }
  return new Database(join(dataDir, 'wasla.db'), { timeout: 2000 });
}

// التسجيل بقى بيطلب إيميل متأكد، والسيرفر بيقفل الحساب لحد ما الكود يتأكد.
// الاختبارات اللي مش عن بوابة الإيميل بتعتبر الحساب متأكد، زي التحية بالظبط.
export function verifyTestEmails(dataDir) {
  const db = open(dataDir);
  try {
    return db.prepare('UPDATE users SET email_at = COALESCE(email_at, ?), must_verify = 0 WHERE must_verify = 1').run(Date.now()).changes;
  } finally {
    db.close();
  }
}

// حساب قديم من غير إيميل (اتولد قبل ما الإيميل يبقى مطلوب): بيشيل الإيميل من الحساب في القاعدة.
export function clearTestEmail(dataDir, username) {
  const db = open(dataDir);
  try {
    return db.prepare('UPDATE users SET email = NULL, email_at = NULL, pending_email = NULL, must_verify = 0 WHERE username = ?').run(username).changes;
  } finally {
    db.close();
  }
}

export function completeTestGreetings(dataDir) {
  const db = open(dataDir);
  try {
    const now = Date.now();
    // بوابة الإيميل الأول: الحساب التجريبي بيبقى متأكد قبل ما نعتبره جاهز.
    db.prepare('UPDATE users SET email_at = COALESCE(email_at, ?), must_verify = 0 WHERE must_verify = 1').run(now);
    return db.prepare(`UPDATE greetings SET played_at = ?, played_ms = 21000
      WHERE played_at IS NULL AND user_id IN (SELECT id FROM users)`).run(now).changes;
  } finally {
    db.close();
  }
}
