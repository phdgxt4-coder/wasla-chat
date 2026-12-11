// wallet endpoint behind the games cards: one balance, one level, per-game detail.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'gw-'));
const PORT = 55900 + Math.floor(Math.random() * 90);
const BASE = 'http://127.0.0.1:' + PORT;
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((r) => { let o = ''; server.stdout.on('data', (d) => { o += d; if (o.includes('شغالة')) r(); }); setTimeout(r, 15000); });
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'gwal1', name: 'gwal1', password: 'test1234pass', email: 'gwal1@test.local' }) });
const ck = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
const db = new Database(join(DATA_DIR, 'wasla.db'));
db.prepare('UPDATE users SET must_verify = 0, email_at = ?').run(Date.now());
try { db.prepare('DELETE FROM greetings').run(); } catch (e) {}
db.close();
const H = { Cookie: ck, 'Content-Type': 'application/json' };
let w = await (await fetch(BASE + '/api/games/wallet', { headers: H })).json();
ok(w.ok === true && w.coins === 0 && w.level === 1, 'new player starts at 0 coins level 1: ' + JSON.stringify(w));
await fetch(BASE + '/api/games/foodrush/round', { method: 'POST', headers: H, body: JSON.stringify({ roundId: 'gw1aaaaaa', score: 300, done: 20, wrong: 1, ms: 60000 }) });
w = await (await fetch(BASE + '/api/games/wallet', { headers: H })).json();
ok(w.coins > 0 && w.perGame && w.perGame.foodrush && w.perGame.foodrush.coins === w.coins, 'wallet shows the food rush money: ' + JSON.stringify(w));
await fetch(BASE + '/api/games/airlines/round', { method: 'POST', headers: H, body: JSON.stringify({ roundId: 'gw2aaaaaa', score: 400, gates: 4, landed: false, ms: 20000 }) });
w = await (await fetch(BASE + '/api/games/wallet', { headers: H })).json();
ok(w.perGame.airlines && w.perGame.airlines.coins > 0 && w.perGame.foodrush.coins > 0, 'one balance carries both games: ' + JSON.stringify(w.perGame));
ok(w.coins === w.perGame.foodrush.coins + w.perGame.airlines.coins, 'per-game sums equal the balance');
const anon = await fetch(BASE + '/api/games/wallet');
ok(anon.status === 401, 'wallet needs a session');
try { server.kill(); } catch (e) {}
console.log(fails ? 'FAILURES: ' + fails : 'games-wallet.test: all passed');
process.exit(fails ? 1 : 0);
