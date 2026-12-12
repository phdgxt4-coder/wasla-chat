// متجر العملات: الشراء بيخصم مرة واحدة بس، مفيش لبس لحاجة مش مشترية، والدفتر بيساوي الرصيد.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'shop-'));
const PORT = 56100 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer() {
  const proc = spawn(process.execPath, [join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((r) => { let o = ''; proc.stdout.on('data', (d) => { o += d; if (o.includes('شغالة')) r(proc); }); setTimeout(() => r(proc), 15000); });
}
// أي تعديل مباشر في قاعدة البيانات بنعمله والسيرفر واقف، عشان مايبقاش فيه نسخة قديمة في الذاكرة.
async function withDb(fn) {
  try { server.kill(); } catch (e) {}
  await sleep(800);
  const db = new Database(join(DATA_DIR, 'wasla.db'));
  try { fn(db); } finally { db.close(); }
  server = await startServer();
}

let server = await startServer();
const su = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'shop1', name: 'shop1', password: 'test1234pass', email: 'shop1@test.local' }) });
const ck = (su.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
const H = { Cookie: ck, 'Content-Type': 'application/json' };
const post = async (path, body) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: H, body: JSON.stringify(body || {}) });
  return { status: r.status, body: await r.json() };
};
const get = async (path) => { const r = await fetch(BASE + path, { headers: H }); return { status: r.status, body: await r.json() }; };

let uid = 0;
await withDb((db) => {
  db.prepare('UPDATE users SET must_verify = 0, email_at = ?').run(Date.now());
  try { db.prepare('DELETE FROM greetings').run(); } catch (e) {}
  uid = db.prepare('SELECT id FROM users WHERE username = ?').get('shop1').id;
});

// الحساب لسه جديد: صفر عملة، ومفيش حاجة مشترية ولا ملبوسة.
let s = await get('/api/shop');
ok(s.status === 200 && s.body.ok === true, 'shop loads');
ok(Array.isArray(s.body.items) && s.body.items.length === 8, 'eight items in the catalog (frames, background, badges, titles): ' + (s.body.items || []).length);
// المستويات: غرض المستوى الأعلى بيتقفل على حساب جديد بدل ما يتشري.
const crown = s.body.items.find((i) => i.id === 'badge-crown');
ok(crown && crown.minLevel === 5 && crown.locked === true, 'the crown badge is locked below its level');
const star = s.body.items.find((i) => i.id === 'badge-star');
ok(star && star.minLevel === 1 && star.locked === false, 'the star badge is open from level 1');
ok(s.body.coins === 0 && s.body.level === 1, 'new account starts at 0 coins');
ok(s.body.items.every((i) => i.owned === false && i.equipped === false), 'nothing owned or equipped yet');
const gold = s.body.items.find((i) => i.id === 'frame-gold');
const stars = s.body.items.find((i) => i.id === 'bg-stars');
ok(gold && gold.price === 300 && gold.kind === 'frame', 'gold frame costs 300');
ok(stars && stars.price === 600 && stars.kind === 'chatbg', 'stars background costs 600');

// رصيد مش كفاية: رفض، ومفيش خصم ومفيش ملكية.
let r = await post('/api/shop/buy', { id: 'frame-gold' });
ok(r.status === 400 && r.body.error === 'insufficient', 'cannot buy without coins: ' + JSON.stringify(r.body));
r = await post('/api/shop/buy', { id: 'badge-crown' });
ok(r.status === 403 && r.body.error === 'level_locked', 'a level-locked item is refused even before the coin check: ' + JSON.stringify(r.body));
s = await get('/api/shop');
ok(s.body.coins === 0 && s.body.items.every((i) => !i.owned), 'failed purchase changed nothing');

// ندي الحساب ١٠٠٠ عملة ونكمل.
await withDb((db) => { db.prepare('INSERT INTO wallet (user_id, coins, xp, updated_at) VALUES (?, 1000, 0, ?) ON CONFLICT(user_id) DO UPDATE SET coins = 1000').run(uid, Date.now()); });

r = await post('/api/shop/buy', { id: 'frame-gold' });
ok(r.status === 200 && r.body.ok === true && r.body.coins === 700, 'buying the gold frame deducts exactly 300: ' + JSON.stringify({ coins: r.body.coins, err: r.body.error }));
ok(Array.isArray(r.body.items) && r.body.items.find((i) => i.id === 'frame-gold').owned === true, 'gold frame is owned after buying');

r = await post('/api/shop/buy', { id: 'frame-gold' });
ok(r.status === 409 && r.body.error === 'already_owned', 'buying the same item twice is refused');
s = await get('/api/shop');
ok(s.body.coins === 700, 'second attempt did not charge again: ' + s.body.coins);

r = await post('/api/shop/equip', { id: 'bg-stars' });
ok(r.status === 403 && r.body.error === 'not_owned', 'cannot equip an item you did not buy');
r = await post('/api/shop/equip', { id: 'frame-gold' });
ok(r.status === 200 && r.body.equipped.frame === 'frame-gold', 'equipping the bought frame works: ' + JSON.stringify(r.body.equipped));
ok(Array.isArray(r.body.items) && r.body.items.find((i) => i.id === 'frame-gold').equipped === true, 'the item shows as equipped');

r = await post('/api/shop/buy', { id: 'frame-neon' });
ok(r.status === 200 && r.body.coins === 100, 'buying the neon frame deducts 600: ' + r.body.coins);
r = await post('/api/shop/equip', { id: 'frame-neon' });
ok(r.body.equipped.frame === 'frame-neon', 'the newer frame replaces the older one');
r = await post('/api/shop/buy', { id: 'bg-stars' });
ok(r.status === 400 && r.body.error === 'insufficient', 'the last 100 coins are not enough for the background');

await withDb((db) => { db.prepare('UPDATE wallet SET coins = coins + 600 WHERE user_id = ?').run(uid); });
r = await post('/api/shop/buy', { id: 'bg-stars' });
ok(r.status === 200, 'buying the background works with enough coins');
r = await post('/api/shop/equip', { id: 'bg-stars' });
ok(r.body.equipped.chatbg === 'bg-stars' && r.body.equipped.frame === 'frame-neon', 'both kinds stay equipped side by side: ' + JSON.stringify(r.body.equipped));

// الدفتر: كل خصم ليه سطر سالب، ومجموع الدفتر بيساوي الرصيد.
try { server.kill(); } catch (e) {}
await sleep(800);
const ledgerDb = new Database(join(DATA_DIR, 'wasla.db'));
const rows = ledgerDb.prepare("SELECT op_id, d_coins, coins_after FROM wallet_ledger WHERE user_id = ? AND game = 'shop' ORDER BY id").all(uid);
ok(rows.length === 3, 'three purchase rows in the ledger: ' + rows.length);
ok(rows.every((x) => x.d_coins < 0 && x.op_id.startsWith('shop:')), 'every purchase row is a negative charge');
const bal = ledgerDb.prepare('SELECT coins FROM wallet WHERE user_id = ?').get(uid).coins;
const last = rows[rows.length - 1];
ok(last && last.coins_after === bal, 'the ledger ends on the wallet balance: ' + (last && last.coins_after) + ' = ' + bal);
ok(JSON.stringify(rows.map((x) => x.d_coins)) === JSON.stringify([-300, -600, -600]), 'each row is charged the item price: ' + JSON.stringify(rows.map((x) => x.d_coins)));
ledgerDb.close();
server = await startServer();

r = await post('/api/shop/equip', {});
ok(r.body.equipped.frame === null && r.body.equipped.chatbg === null, 'equipping nothing removes both');

// الشارة واللقب: بيشتغلوا من نفس المتجر، وبيظهروا في البروفايل، ولقب الإدارة بيكسب عليهم.
await withDb((db) => { db.prepare('UPDATE wallet SET coins = coins + 2000, xp = 100000 WHERE user_id = ?').run(uid); });
r = await post('/api/shop/buy', { id: 'badge-star' });
ok(r.status === 200, 'buying a badge works at level 1');
r = await post('/api/shop/equip', { id: 'badge-star' });
ok(r.body.equipped.badge === 'badge-star' && r.body.equipped.frame === null, 'badge equips without touching the frame slot: ' + JSON.stringify(r.body.equipped));
const badgeProfile = await get('/api/profile/shop1');
ok(badgeProfile.body.profile && badgeProfile.body.profile.badge === '★', 'the badge shows on the profile: ' + JSON.stringify(badgeProfile.body.profile && badgeProfile.body.profile.badge));
r = await post('/api/shop/buy', { id: 'title-nile' });
ok(r.status === 200, 'buying a shop title works');
r = await post('/api/shop/equip', { id: 'title-nile' });
ok(r.body.equipped.title === 'title-nile', 'the shop title equips');
const titled = await get('/api/profile/shop1');
ok(titled.body.profile && titled.body.profile.title && titled.body.profile.title.label === 'ابن النيل', 'the shop title shows on the profile: ' + JSON.stringify(titled.body.profile && titled.body.profile.title));
// لقب الإدارة بيكسب: بيتكتب في users.title وبيلغي ظهور لقب المتجر.
await withDb((db) => { db.prepare("UPDATE users SET title = 'vip' WHERE id = ?").run(uid); });
const adminTitled = await get('/api/profile/shop1');
ok(adminTitled.body.profile && adminTitled.body.profile.title && adminTitled.body.profile.title.label === 'VIP', 'an admin title wins over the shop title: ' + JSON.stringify(adminTitled.body.profile && adminTitled.body.profile.title));
await withDb((db) => { db.prepare('UPDATE users SET title = NULL WHERE id = ?').run(uid); });
const anon = await fetch(BASE + '/api/shop');
ok(anon.status === 401, 'shop needs a session');

try { server.kill(); } catch (e) {}
console.log(fails ? 'FAILURES: ' + fails : 'shop.test: all passed');
process.exit(fails ? 1 : 0);
