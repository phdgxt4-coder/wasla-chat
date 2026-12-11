// طابور الرسايل المؤجلة: مفتاح الاسترجاع بيتبعت بعد الفترة، وبيتشال من القاعدة بعد الإرسال،
// ولو الحساب اتمسح قبل معاده مفيش رسالة بتتبعت.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-queue-'));
process.env.DATA_DIR = DATA_DIR;
process.env.UPLOAD_DIR = join(DATA_DIR, 'uploads');
process.env.BOT_ENABLED = '0';
process.env.NODE_ENV = 'development';
process.env.MAIL_RECOVERY_DELAY_MINUTES = '13';

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const { db, mailQueueTick } = require(join(ROOT, 'server.js'));
const now = Date.now();
const uid = Number(db.run("INSERT INTO users (username, name, named, pass_hash, is_bot, created_at) VALUES ('queue_one', 'q', 1, 'x', 0, ?)", now).lastInsertRowid);
db.run('INSERT INTO mail_queue (user_id, kind, to_email, payload, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?)', uid, 'recovery_key', 'q@example.com', 'ABCDE-FGHIJ-KLMNO-PQRST', now + 13 * 60 * 1000, now);
ok(db.get('SELECT COUNT(*) AS n FROM mail_queue').n === 1, 'the key is queued with a due time');

let r = await mailQueueTick(now + 60 * 1000);
ok(r.sent === 0 && db.get('SELECT COUNT(*) AS n FROM mail_queue').n === 1, 'nothing is sent before the delay is up');

r = await mailQueueTick(now + 14 * 60 * 1000);
ok(r.sent === 1, 'it is sent once the delay is up');
ok(db.get('SELECT COUNT(*) AS n FROM mail_queue').n === 0, 'and the row is gone, so the key is not kept');

// الحساب اتمسح قبل معاده: مفيش رسالة، والصف بيتشال.
db.run('INSERT INTO mail_queue (user_id, kind, to_email, payload, due_at, created_at) VALUES (?, ?, ?, ?, ?, ?)', uid, 'recovery_key', 'q@example.com', 'ZZZZZ-YYYYY', now, now);
db.run('DELETE FROM users WHERE id = ?', uid);
r = await mailQueueTick(now + 60 * 1000);
ok(r.dropped === 1 && db.get('SELECT COUNT(*) AS n FROM mail_queue').n === 0, 'a deleted account gets no email and its row is dropped');

console.log(failures ? failures + ' checks failed' : 'all checks passed');
process.exit(failures ? 1 : 0);
