// airlines rooms: same server-made course, both players finish, one winner, each paid once.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'airroom-'));
const PORT = 55700 + Math.floor(Math.random() * 120);
const BASE = 'http://127.0.0.1:' + PORT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const server = spawn(process.execPath, [join(ROOT, 'server.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
await new Promise((r) => { let o = ''; server.stdout.on('data', (d) => { o += d; if (o.includes('شغالة')) r(); }); setTimeout(r, 15000); });
async function account(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, name, password: 'test1234pass', email: name + '@test.local' }) });
  const ck = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  const db = new Database(join(DATA_DIR, 'wasla.db'));
  db.prepare('UPDATE users SET must_verify = 0, email_at = ? WHERE username = ?').run(Date.now(), name);
  try { db.prepare('DELETE FROM greetings').run(); } catch (e) {}
  db.close();
  return { Cookie: ck, 'Content-Type': 'application/json' };
}
const A = await account('pilotA');
const B = await account('pilotB');
const post = async (h, path, body) => { const r = await fetch(BASE + path, { method: 'POST', headers: h, body: JSON.stringify(body || {}) }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
let x = await post(A, '/api/games/airlines/room');
ok(x.status === 200 && x.body.ok && /^[A-Z0-9]{4}$/.test(x.body.code), 'A opens a room with a 4-char code: ' + JSON.stringify(x.body.code));
const code = x.body.code;
const gatesA = JSON.stringify(x.body.gates);
ok(x.body.status === 'waiting' && Array.isArray(x.body.gates) && x.body.gates.length === 7, 'room starts waiting with 6 gates and a runway');
x = await post(B, '/api/games/airlines/room/join', { code });
ok(x.status === 200 && x.body.status === 'racing' && JSON.stringify(x.body.gates) === gatesA, 'B joins and gets the exact same course');
const C = await account('pilotC');
x = await post(C, '/api/games/airlines/room/join', { code });
ok(x.status === 404 && x.body.error === 'full', 'third player refused: ' + JSON.stringify(x.body));
x = await post(A, '/api/games/airlines/room/' + code + '/finish', { score: 400, gates: 4, landed: false, ms: 20000 });
ok(x.status === 200 && x.body.paid === true && x.body.status === 'racing', 'A finishes and is paid, room still racing: ' + JSON.stringify({ paid: x.body.paid, status: x.body.status }));
x = await post(A, '/api/games/airlines/room/' + code + '/finish', { score: 700, gates: 6, landed: true, ms: 20000 });
ok(x.status === 200 && x.body.paid === undefined, 'A cannot re-finish the same room for more money');
x = await post(B, '/api/games/airlines/room/' + code + '/finish', { score: 620, gates: 6, landed: true, ms: 22000 });
ok(x.status === 200 && x.body.status === 'done' && String(x.body.winner).toLowerCase() === 'pilotb', 'B wins with the higher score: ' + JSON.stringify({ status: x.body.status, winner: x.body.winner }));
x = await post(C, '/api/games/airlines/room/ZZZZ/finish', { score: 100, gates: 1, landed: false, ms: 9000 });
ok(x.status === 404, 'unknown room refused');
try { server.kill(); } catch (e) {}
console.log(fails ? 'FAILURES: ' + fails : 'airlines-room.test: all passed');
process.exit(fails ? 1 : 0);
