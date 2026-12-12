// توصيلية: السيرفر هو اللي بيحسب النقط والمكافأة، جولة واحدة بتتدفع مرة واحدة، وبسقف يومي.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'dlv-'));
const PORT = 56300 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((r) => { let o = ''; server.stdout.on('data', (d) => { o += d; if (o.includes('شغالة')) r(); }); setTimeout(r, 15000); });
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'dlv1', name: 'dlv1', password: 'test1234pass', email: 'dlv1@test.local' }) });
const ck = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
const db = new Database(join(DATA_DIR, 'wasla.db'));
db.prepare('UPDATE users SET must_verify = 0, email_at = ?').run(Date.now());
try { db.prepare('DELETE FROM greetings').run(); } catch (e) {}
db.close();
const H = { Cookie: ck, 'Content-Type': 'application/json' };
const post = async (path, body) => { const x = await fetch(BASE + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { status: x.status, body: await x.json().catch(() => ({})) }; };

let x = await post('/api/games/delivery/round', { roundId: 'dlv001aaaa', orders: 8, safety: 100, crashes: 0, ms: 90000, finished: true });
ok(x.status === 200 && x.body.ok && x.body.score === 1000 && x.body.reward.coins === 60 && x.body.reward.xp === 40, 'a clean eight-order shift pays the cap: ' + JSON.stringify(x.body.reward));
const firstCoins = x.body.coins;
x = await post('/api/games/delivery/round', { roundId: 'dlv001aaaa', orders: 8, safety: 100, crashes: 0, ms: 90000, finished: true });
ok(x.status === 200 && x.body.paid === false && x.body.coins === firstCoins, 'the same shift never pays twice');
x = await post('/api/games/delivery/round', { roundId: 'dlv002aaaa', orders: 4, safety: 90, crashes: 1, ms: 90000, finished: true });
ok(x.status === 200 && x.body.score === 580 && x.body.reward.coins < 60 && x.body.reward.coins > 1, 'a middling shift pays less than the cap: ' + JSON.stringify({ score: x.body.score, reward: x.body.reward }));
x = await post('/api/games/delivery/round', { roundId: 'dlv003aaaa', orders: 8, safety: 100, crashes: 0, ms: 5000, finished: true });
ok(x.status === 400 && x.body.error === 'bad_duration', 'a too-short shift is refused: ' + JSON.stringify(x.body));
x = await post('/api/games/delivery/round', { roundId: 'dlv004aaaa', orders: 99, safety: 100, crashes: 0, ms: 90000, finished: true });
ok(x.status === 400 && x.body.error === 'orders_out_of_range', 'impossible orders are refused');
x = await post('/api/games/delivery/round', { roundId: 'dlv005aaaa', orders: 3, safety: 100, crashes: 30, ms: 90000, finished: true });
ok(x.status === 200 && x.body.score === 300 + 20, 'crashes cap the claimed safety: ' + JSON.stringify({ score: x.body.score }));
x = await post('/api/games/delivery/round', { roundId: 'dlv006aaaa', orders: 2, safety: 80, crashes: 0, ms: 90000, finished: false });
ok(x.status === 400 && x.body.error === 'round_unfinished', 'an unfinished shift is refused');
x = await post('/api/games/delivery/round', { roundId: 'x', orders: 2, safety: 80, crashes: 0, ms: 90000, finished: true });
ok(x.status === 400 && x.body.error === 'bad_round', 'a bad round id is refused');

// العميل مبياخدش مفتاح إجابة ولا بيانات أسئلة — اللعبة دي ملهاش أسئلة، بس نتأكد إن الرد مفيهوش أي حساب نقاط من العميل
x = await post('/api/games/delivery/round', { roundId: 'dlv900aaaa', orders: 1, safety: 100, crashes: 0, ms: 90000, score: 999999, finished: true });
ok(x.status === 200 && x.body.score === 300, 'a score sent by the client is ignored, the server recomputes: ' + JSON.stringify({ score: x.body.score }));

// السقف اليومي
let capped = false, paid = 0;
for (let i = 0; i < 15; i++) {
  const rr = await post('/api/games/delivery/round', { roundId: 'dlv1' + String(i).padStart(3, '0') + 'aa', orders: 5, safety: 100, crashes: 0, ms: 90000, finished: true });
  if (rr.status === 429 && rr.body.error === 'daily_cap') { capped = true; break; }
  if (rr.status === 200 && rr.body.paid) paid++;
}
ok(capped && paid <= 12, 'the daily cap stops extra payouts after ' + paid + ' shifts');

const lb = await fetch(BASE + '/api/games/delivery/leaderboard', { headers: H });
const lj = await lb.json();
ok(lb.status === 200 && lj.ok && lj.top.length === 1 && lj.top[0].username === 'dlv1' && lj.top[0].gameCoins > 0, 'the leaderboard returns the driver: ' + JSON.stringify(lj.top));
const anon = await fetch(BASE + '/api/games/delivery/leaderboard');
ok(anon.status === 401 || anon.status === 403, 'the leaderboard needs a session');

server.kill();
console.log(fails ? 'delivery.test: ' + fails + ' failed' : 'delivery.test: all passed');
process.exit(fails ? 1 : 0);
