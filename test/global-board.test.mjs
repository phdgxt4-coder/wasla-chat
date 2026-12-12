// لوحة الصدارة العامة: ترتيب واحد على كل الألعاب، وكل صف بيقول اللاعب لعب إيه.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';

const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'board-'));
const PORT = 56300 + Math.floor(Math.random() * 80);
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
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, name, password: 'test1234pass', email: name + '@test.local' }) });
  const ck = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  return { Cookie: ck, 'Content-Type': 'application/json' };
}
const post = async (h, path, body) => (await fetch(BASE + path, { method: 'POST', headers: h, body: JSON.stringify(body) })).json();
const get = async (h, path) => (await fetch(BASE + path, { headers: h })).json();

let server = await startServer();
const a = await signup('boarda');
const b = await signup('boardb');

// نشيل التحية المستنية (السيرفر بيرفض أي API غيرها) ونتأكد إن الحسابين جاهزين.
try { server.kill(); } catch (e) {}
await sleep(800);
{
  const db = new Database(join(DATA_DIR, 'wasla.db'));
  db.prepare('UPDATE users SET must_verify = 0, email_at = ?').run(Date.now());
  try { db.prepare('DELETE FROM greetings').run(); } catch (e) {}
  db.close();
}
server = await startServer();

// قبل أي لعب: مفيش حد في الترتيب.
let r = await get(a, '/api/games/leaderboard');
ok(r.ok === true && Array.isArray(r.top), 'the board loads');
ok(r.top.length === 0, 'nobody with points yet: ' + r.top.length);
ok(r.me && r.me.rank === null, 'my rank is null before playing');

// A بيلعب مرتين على الألعاب الخفيفة، و B مرة واحدة على طيران وصلة.
await post(a, '/api/games/draw/round', { roundId: 'brd1aaaaa', score: 400, ms: 60000 });
await post(a, '/api/games/redlight/round', { roundId: 'brd2aaaaa', score: 120, ms: 30000 }); // أقصى نقطة في kkcn ١٤٠
await post(b, '/api/games/airlines/round', { roundId: 'brd3aaaaa', score: 640, gates: 6, landed: true, ms: 22000 });

r = await get(a, '/api/games/leaderboard');
ok(r.top.length === 2, 'both players are on the board: ' + r.top.length);
const first = r.top[0];
ok(first && first.rank === 1 && first.xp > 0, 'the first row has a rank and points: ' + JSON.stringify({ rank: first && first.rank, xp: first && first.xp }));
ok(first.username === 'boarda', 'the player with more points is first: ' + first.username);
ok(Array.isArray(first.games) && first.games.length >= 2, 'the top row lists the games played: ' + JSON.stringify(first.games));
ok(first.games.every((g) => g.game && g.coins > 0), 'every listed game has coins behind it');
const second = r.top[1];
ok(second && second.username === 'boardb' && second.games.some((g) => g.game === 'airlines'), 'the other player row lists airlines: ' + JSON.stringify(second.games));
ok(first.level >= 1 && second.level >= 1, 'levels are computed for both rows');

// مكان اللاعب نفسه: A أول، B تاني.
ok(r.me && r.me.rank === 1 && r.me.username === 'boarda', 'my own rank is 1: ' + JSON.stringify(r.me && r.me.rank));
const rb = await get(b, '/api/games/leaderboard');
ok(rb.me && rb.me.rank === 2, 'the second player sees rank 2: ' + JSON.stringify(rb.me && rb.me.rank));

// الشراء من المتجر مايظهرش كلعبة.
await post(a, '/api/shop/buy', { id: 'frame-gold' }).catch(() => null);
r = await get(a, '/api/games/leaderboard');
const gamesA = (r.top.find((x) => x.username === 'boarda') || {}).games || [];
ok(!gamesA.some((g) => g.game === 'shop'), 'shop purchases never show up as a game: ' + JSON.stringify(gamesA));

// الترتيب الافتراضي جوه اللعبة الواحدة: قايمة الألعاب، ترتيب اللعبة، وإحصائيات اللاعب فيها.
let g = await get(a, '/api/games/boards');
ok(g.ok === true && Array.isArray(g.games), 'the per-game boards load');
ok(g.games.length >= 3, 'the game chips list every game played: ' + JSON.stringify(g.games.map((x) => x.game)));
ok(g.game && g.games.some((x) => x.game === g.game), 'a default game is picked from the list: ' + g.game);
ok(Array.isArray(g.top) && g.top.length >= 1, 'the default game has rows: ' + g.top.length);
ok(g.top.every((p) => p.rank >= 1 && p.coins > 0 && p.rounds >= 1), 'every per-game row has a rank, coins and rounds');
ok(g.top[0].coins >= g.top[g.top.length - 1].coins, 'the per-game rows are sorted by coins');

g = await get(a, '/api/games/boards?game=redlight');
ok(g.game === 'redlight' && g.top.length === 1 && g.top[0].username === 'boarda', 'the redlight board only has the player who played it: ' + JSON.stringify(g.top.map((x) => x.username)));
ok(g.mine && g.mine.rank === 1 && g.mine.rounds === 1 && g.mine.best > 0, 'my redlight stats: rank, rounds and best: ' + JSON.stringify(g.mine));

// إحصائيات كل لعبة للاعب، اللي كروت مركز الألعاب بتعرضها.
const gb = await get(b, '/api/games/boards?game=redlight');
ok(gb.mine && gb.mine.rounds === 0 && gb.mine.rank === null, 'a player who never played the game has no rank: ' + JSON.stringify(gb.mine));
ok(gb.me && gb.me.airlines && gb.me.airlines.rounds === 1 && gb.me.airlines.rank === 1, 'the per-game stats cover every game the player played: ' + JSON.stringify(gb.me.airlines));
// لعبة مش موجودة: بنرجع للافتراضي بدل ما نكسر.
const bad = await get(a, '/api/games/boards?game=nope');
ok(bad.ok === true && bad.game !== 'nope' && Array.isArray(bad.top), 'an unknown game falls back to the default: ' + bad.game);

// الجلسة مطلوبة.
const anon = await fetch(BASE + '/api/games/leaderboard');
ok(anon.status === 401, 'the board needs a session');
const anon2 = await fetch(BASE + '/api/games/boards');
ok(anon2.status === 401, 'the per-game boards need a session too');

try { server.kill(); } catch (e) {}
console.log(fails ? 'FAILURES: ' + fails : 'global-board.test: all passed');
process.exit(fails ? 1 : 0);
