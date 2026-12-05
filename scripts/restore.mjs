#!/usr/bin/env node
// استعادة نسخة احتياطية لوصلة. وقّف السيرفر الأول (على Railway: تعديل بيغذي deploy جديد فاستخدم نسخة الـVolume).
// التشغيل:  node scripts/restore.mjs <مجلد النسخة> [--force]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname, '..'));
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(ROOT, 'uploads');
const from = path.resolve(process.argv[2] || '');
const force = process.argv.includes('--force');
const srcDb = path.join(from, 'wasla.db');

if (!from || !fs.existsSync(srcDb)) { console.error('استخدم: node scripts/restore.mjs <مجلد النسخة> [--force]'); process.exit(1); }
for (const f of ['wasla.db', 'wasla.db-wal', 'wasla.db-shm']) {
  const p = path.join(DATA_DIR, f);
  if (fs.existsSync(p) && !force) { console.error('فيه ملف موجود (' + f + '). وقّف السيرفر وضيف --force عشان تستبدل.'); process.exit(1); }
}
fs.mkdirSync(DATA_DIR, { recursive: true });
for (const f of ['wasla.db-wal', 'wasla.db-shm']) { const p = path.join(DATA_DIR, f); if (fs.existsSync(p)) fs.rmSync(p); }
fs.copyFileSync(srcDb, path.join(DATA_DIR, 'wasla.db'));
if (fs.existsSync(path.join(from, 'uploads'))) fs.cpSync(path.join(from, 'uploads'), UPLOAD_DIR, { recursive: true, force: true });
console.log('تمت الاستعادة من ' + from);
