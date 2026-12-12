// casual games pay into the shared wallet: caps, minimum length, once per round, daily limit.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'cas-'));
const PORT = 56100 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((r) => { let o = ''; server.stdout.on('data', (d) => { o += d; if (o.includes('شغالة')) r(); }); setTimeout(r, 15000); });
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'cas1', name: 'cas1', password: 'test1234pass', email: 'cas1@test.local' }) });
const ck = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
const db = new Database(join(DATA_DIR, 'wasla.db'));
db.prepare('UPDATE users SET must_verify = 0, email_at = ?').run(Date.now());
try { db.prepare('DELETE FROM greetings').run(); } catch (e) {}
db.close();
const H = { Cookie: ck, 'Content-Type': 'application/json' };
const post = async (path, body) => { const x = await fetch(BASE + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { status: x.status, body: await x.json().catch(() => ({})) }; };

let x = await post('/api/games/draw/round', { roundId: 'drw001aaa', score: 600, ms: 120000, finished: true });
ok(x.status === 200 && x.body.paid === true && x.body.reward.coins === 60 && x.body.reward.xp === 40, 'a full strong draw round pays the full cap: ' + JSON.stringify(x.body.reward));
x = await post('/api/games/draw/round', { roundId: 'drw001aaa', score: 600, ms: 120000, finished: true });
ok(x.status === 200 && x.body.paid === false, 'the same draw round never pays twice');
x = await post('/api/games/draw/round', { roundId: 'drw002aaa', score: 300, ms: 120000, finished: true });
ok(x.status === 200 && x.body.reward.coins === 30 && x.body.reward.xp === 20, 'a middling draw round pays half: ' + JSON.stringify(x.body.reward));
x = await post('/api/games/draw/round', { roundId: 'drw003aaa', score: 500, ms: 5000, finished: true });
ok(x.status === 400 && x.body.error === 'round_too_short', 'a short draw round is refused: ' + JSON.stringify(x.body));
x = await post('/api/games/draw/round', { roundId: 'drw004aaa', score: 9999, ms: 120000, finished: true });
ok(x.status === 400 && x.body.error === 'score_out_of_range', 'an impossible draw score is refused');
// بروفايل الفردي على السيرفر: أحسن نتيجة وعدد الجولات
const pf = await (await fetch(BASE + '/api/games/draw/profile', { headers: H })).json();
ok(pf.ok === true && pf.best >= 300 && pf.rounds >= 2, 'draw profile returns server-side best and rounds: ' + JSON.stringify({ best: pf.best, rounds: pf.rounds, total: pf.total }));
const pfAnon = await fetch(BASE + '/api/games/draw/profile');
ok(pfAnon.status === 401 || pfAnon.status === 403, 'draw profile needs a session');
x = await post('/api/games/redlight/round', { roundId: 'rlg001aaa', score: 140, ms: 30000, finished: true });
ok(x.status === 200 && x.body.paid === true && x.body.reward.coins === 60, 'a winning red light round pays the cap: ' + JSON.stringify(x.body.reward));
x = await post('/api/games/redlight/round', { roundId: 'rlg002aaa', score: 70, ms: 30000, finished: true });
ok(x.status === 200 && x.body.reward.coins === 30, 'a mid red light round pays half: ' + JSON.stringify(x.body.reward));
x = await post('/api/games/redlight/round', { roundId: 'rlg003aaa', score: 40, ms: 1000, finished: true });
ok(x.status === 400 && x.body.error === 'round_too_short', 'a short red light round is refused');
// daily cap: draw already paid twice, so fill it up
let capped = false;
for (let i = 0; i < 8; i++) {
  const rr = await post('/api/games/draw/round', { roundId: 'drw1' + i + 'aaa', score: 300, ms: 120000, finished: true });
  if (rr.status === 429 && rr.body.error === 'daily_cap') { capped = true; break; }
}
ok(capped, 'the daily cap stops extra draw payouts');
const lb = await (await fetch(BASE + '/api/games/redlight/leaderboard', { headers: H })).json();
ok(lb.ok === true && lb.top.length >= 1 && lb.top[0].username === 'cas1' && lb.me.username === 'cas1', 'red light leaderboard returns the player: ' + JSON.stringify(lb.top));
const lb2 = await (await fetch(BASE + '/api/games/draw/leaderboard', { headers: H })).json();
ok(lb2.ok === true && lb2.top[0].gameCoins > 0, 'draw leaderboard counts only draw money: ' + JSON.stringify(lb2.top));
const anon = await fetch(BASE + '/api/games/draw/leaderboard');
ok(anon.status === 401, 'leaderboards need a session');
try { server.kill(); } catch (e) {}
console.log(fails ? 'FAILURES: ' + fails : 'casual.test: all passed');
process.exit(fails ? 1 : 0);
