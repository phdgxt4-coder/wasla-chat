// محو الحسابات اللي لسه من غير إيميل بعد الموعد النهائي: بيتشال الحساب وكل محتواه،
// الحساب اللي إيميله مربوط ما بيتلمسش، والبوت والحساب البديل بيتنطوا، وكل حذف بيتسجل في email_sweep_log.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-sweep-'));
process.env.DATA_DIR = DATA_DIR;
process.env.UPLOAD_DIR = join(DATA_DIR, 'uploads');
process.env.BOT_ENABLED = '0';
process.env.NODE_ENV = 'development';
process.env.MAIL_DEADLINE_AT = '2026-12-13T12:00:00Z';
process.env.MAIL_SWEEP = 'on';

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const mod = require(join(ROOT, 'server.js'));
const { db, emailSweep } = mod;

const now = Date.now();
const addUser = (username, email, extra = {}) => Number(db.run(
  `INSERT INTO users (username, name, named, pass_hash, is_bot, created_at, email, email_at, must_verify, pending_email)
   VALUES (?, ?, 1, 'x', ?, ?, ?, ?, ?, ?)`,
  // الحسابات دي بدأت قبل الموعد بفترة، فمش بتقع تحت استثناء «آخر ٣٠ دقيقة».
  username, username, extra.isBot ? 1 : 0, extra.createdAt || (now - 60 * 60 * 1000), email || null, email ? now : null, extra.mustVerify ? 1 : 0, extra.pending || null
).lastInsertRowid);

const noMail = addUser('sweep_nomail', null);
const noMail2 = addUser('sweep_pending', null, { mustVerify: 1, pending: 'pending@test.local' });
const withMail = addUser('sweep_hasmail', 'has@test.local');
const bot = addUser('sweep_bot', null, { isBot: true });
const placeholder = addUser('deleted-account', null);
const young = addUser('sweep_young', null, { createdAt: now - 2 * 60 * 1000 });

db.run("INSERT INTO messages (cid, from_id, to_id, text, ts, enc) VALUES ('c1', ?, ?, 'hello', ?, 0)", noMail, withMail, now);
db.run("INSERT INTO posts (user_id, kind, body, created_at) VALUES (?, 'text', 'منشور', ?)", noMail, now);
db.run("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES ('h1', ?, ?, ?)", noMail, now + 1000, now);

const before = db.get('SELECT COUNT(*) AS n FROM messages WHERE from_id = ?', noMail).n;
ok(before === 1, 'the account to sweep owns a message first');

// قبل الموعد: مفيش حذف
const early = emailSweep(Date.parse('2026-12-13T11:00:00Z'));
ok(early.ran === false && db.get('SELECT 1 AS x FROM users WHERE id = ?', noMail), 'before the deadline nothing is deleted');

const report = emailSweep(Date.parse('2026-12-13T12:00:01Z'));
ok(report.ran === true, 'the sweep runs after the deadline');
ok(!db.get('SELECT 1 AS x FROM users WHERE id = ?', noMail), 'an account with no email is deleted');
ok(!db.get('SELECT 1 AS x FROM users WHERE id = ?', noMail2), 'a signup that never confirmed is deleted too');
ok(!!db.get('SELECT 1 AS x FROM users WHERE id = ?', withMail), 'an account with a linked email is untouched');
ok(!!db.get('SELECT 1 AS x FROM users WHERE id = ?', bot), 'the bot account is skipped');
ok(!!db.get('SELECT 1 AS x FROM users WHERE id = ?', placeholder), 'the deleted-account placeholder is skipped');
ok(!!db.get('SELECT 1 AS x FROM users WHERE id = ?', young), 'an account that started two minutes ago is skipped');
ok(report.young === 1, 'and the report counts it as young: ' + report.young);
ok(db.get('SELECT COUNT(*) AS n FROM messages WHERE from_id = ?', noMail).n === 0, 'its messages are gone with it');
ok(db.get('SELECT COUNT(*) AS n FROM posts WHERE user_id = ?', noMail).n === 0, 'its posts are gone too (content goes with the account)');
ok(db.get('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', noMail).n === 0, 'its sessions are gone');

const log = db.all('SELECT username, pending, counts, files, ok FROM email_sweep_log ORDER BY id');
ok(log.length === 2, 'each deleted account has one log row: ' + log.length);
ok(log.some(r => r.username === 'sweep_nomail') && log.some(r => r.username === 'sweep_pending'), 'the log names the accounts: ' + log.map(r => r.username).join(','));
const row = log.find(r => r.username === 'sweep_nomail');
ok(row && row.ok === 1, 'the log row says the delete worked');
ok(row && JSON.parse(row.counts).messages === 1 && JSON.parse(row.counts).posts === 1, 'the log records what was removed: ' + (row && row.counts));
ok(log.find(r => r.username === 'sweep_pending').pending === 1, 'the log marks a signup that never confirmed');

// مرة تانية: مفيش حد فاضل، فمفيش صفوف جديدة
emailSweep(Date.parse('2026-12-13T12:10:00Z'));
ok(db.get('SELECT COUNT(*) AS n FROM email_sweep_log').n === 2, 'a second run adds nothing when nothing is left');

// نسخة أمان قبل الحذف، جوه مجلد الحفظ
import { existsSync, readdirSync, statSync } from 'node:fs';
const bdir = join(DATA_DIR, 'backups');
const bfiles = existsSync(bdir) ? readdirSync(bdir).filter(f => f.startsWith('pre-email-sweep-')) : [];
ok(bfiles.length === 1, 'a private pre-sweep backup was taken: ' + bfiles.join(','));
ok(bfiles.length === 1 && statSync(join(bdir, bfiles[0])).size > 0, 'the backup file has content');

// والمفتاح: من غير MAIL_SWEEP=on مفيش حذف خالص حتى بعد الموعد.
import { spawnSync } from 'node:child_process';
const offDir = mkdtempSync(join(tmpdir(), 'wasla-sweep-off-'));
const probe = `
  process.env.DATA_DIR = ${JSON.stringify(offDir)};
  process.env.UPLOAD_DIR = ${JSON.stringify(join(offDir, 'uploads'))};
  process.env.BOT_ENABLED = '0';
  process.env.NODE_ENV = 'development';
  process.env.MAIL_DEADLINE_AT = '2026-12-13T12:00:00Z';
  delete process.env.MAIL_SWEEP;
  const { createRequire } = require('node:module');
  const req = createRequire(${JSON.stringify(join(ROOT, 'server.js'))});
  const { db, emailSweep } = req(${JSON.stringify(join(ROOT, 'server.js'))});
  db.run("INSERT INTO users (username, name, named, pass_hash, is_bot, created_at) VALUES ('off_user', 'off', 1, 'x', 0, ?)", Date.now());
  const r = emailSweep(Date.parse('2026-12-13T12:00:01Z'));
  const still = !!db.get('SELECT 1 AS x FROM users WHERE username = ?', 'off_user');
  console.log('SWEEPOFF ' + JSON.stringify({ ran: r.ran, off: !!r.off, still }));
  process.exit(0);
`;
const out = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', timeout: 30000 });
let res = null;
const line = String(out.stdout).split('\n').find(l => l.startsWith('SWEEPOFF '));
  try { res = JSON.parse(line.slice(9)); } catch (e) { res = null; }
ok(res && res.ran === false && res.off === true && res.still === true, 'with the switch off nothing is deleted: ' + JSON.stringify(res || out.stdout.slice(-120)));

// حساب بدأ في آخر ٣٠ دقيقة بيتخطى، والقديم بيتمسح.
const youngDir = mkdtempSync(join(tmpdir(), 'wasla-sweep-young-'));
const probe2 = `
  process.env.DATA_DIR = ${JSON.stringify(youngDir)};
  process.env.UPLOAD_DIR = ${JSON.stringify(join(youngDir, 'uploads'))};
  process.env.BOT_ENABLED = '0';
  process.env.NODE_ENV = 'development';
  process.env.MAIL_DEADLINE_AT = '2026-12-13T12:00:00Z';
  process.env.MAIL_SWEEP = 'on';
  const { createRequire } = require('node:module');
  const req = createRequire(${JSON.stringify(join(ROOT, 'server.js'))});
  const { db, emailSweep } = req(${JSON.stringify(join(ROOT, 'server.js'))});
  const now = Date.now();
  db.run("INSERT INTO users (username, name, named, pass_hash, is_bot, created_at) VALUES ('old_user', 'old', 1, 'x', 0, ?)", now - 3600000);
  db.run("INSERT INTO users (username, name, named, pass_hash, is_bot, created_at) VALUES ('young_user', 'young', 1, 'x', 0, ?)", now - 120000);
  const r = emailSweep(Date.parse('2026-12-13T12:00:01Z'));
  const oldLeft = !!db.get('SELECT 1 AS x FROM users WHERE username = ?', 'old_user');
  const youngLeft = !!db.get('SELECT 1 AS x FROM users WHERE username = ?', 'young_user');
  console.log('SWEEPYOUNG ' + JSON.stringify({ deleted: r.deleted, young: r.young || 0, oldLeft, youngLeft }));
  process.exit(0);
`;
const out2 = spawnSync(process.execPath, ['-e', probe2], { encoding: 'utf8', timeout: 30000 });
let res2 = null;
const line2 = String(out2.stdout).split('\n').find(l => l.startsWith('SWEEPYOUNG '));
try { res2 = JSON.parse(line2.slice(11)); } catch (e) { res2 = null; }
ok(res2 && res2.deleted === 1 && res2.oldLeft === false, 'an old unlinked account is deleted at the deadline: ' + JSON.stringify(res2 || out2.stdout.slice(-160)));
ok(res2 && res2.youngLeft === true && res2.young === 1, 'an account that started two minutes ago is skipped: ' + JSON.stringify(res2 || ''));

console.log(failures ? failures + ' checks failed' : 'all checks passed');
process.exit(failures ? 1 : 0);
