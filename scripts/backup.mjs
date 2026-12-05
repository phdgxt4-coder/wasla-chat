#!/usr/bin/env node
// نسخة احتياطية كاملة لوصلة: قاعدة SQLite (بنسخة متسقة) + كل المرفقات.
// التشغيل:  node scripts/backup.mjs [مجلد الوجهة]
// الافتراضي: backups/2026-12-05T10-00-00 (جنب المشروع).
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname, '..'));
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(ROOT, 'uploads');
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.resolve(process.argv[2] || path.join(ROOT, 'backups', stamp));

const src = path.join(DATA_DIR, 'wasla.db');
if (!fs.existsSync(src)) { console.error('مفيش قاعدة بيانات على ' + src); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });

// db.backup بيعمل نسخة متسقة حتى لو السيرفر شغال وبيكتب (أأمن من نسخ الملف مباشرة مع WAL).
const db = new Database(src, { readonly: true });
await db.backup(path.join(outDir, 'wasla.db'));
db.close();

if (fs.existsSync(UPLOAD_DIR)) fs.cpSync(UPLOAD_DIR, path.join(outDir, 'uploads'), { recursive: true });
console.log('تم الحفظ في ' + outDir);
console.log('للاستعادة: node scripts/restore.mjs "' + outDir + '"');
