// غرف «ارسم وخمّن» أونلاين: لاعبين حقيقيين على سيرفر مؤقت، من غير متصفح.
// الاختبار بيمسك الحاجات اللي بتفرق: الكلمة بتوصل للراسم بس، الشرطات عند الباقي، النقط من السيرفر،
// واللي بره الغرفة أو اللي مش الراسم ميتقبلش منه أي أمر.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-dg-'));
const PORT = 47000 + Math.floor(Math.random() * 900);
const BASE = 'http://127.0.0.1:' + PORT;
const PASS = 'test1234pass';
let server = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('draw-guess-rooms: timed out'); process.exit(1); }, 180000);
timer.unref();

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'),
      BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 15000).unref();
  });
}

async function call(method, path, body, cookie) {
  const res = await fetch(BASE + path, {
    method,
    headers: Object.assign({ 'content-type': 'application/json' }, cookie ? { cookie } : {}),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.get('set-cookie') || '';
  const m = set.match(/wasla_sid=([^;]+)/);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  return { status: res.status, data, cookie: m ? 'wasla_sid=' + m[1] : cookie };
}

async function signup(username) {
  const r = await call('POST', '/api/signup', { username, email: String(username) + '@test.local', name: 'لاعب تجريبي', password: PASS });
  completeTestGreetings(DATA_DIR);
  return r;
}

function connect(cookie) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws', { headers: { cookie } });
    const box = { ws, msgs: [] };
    box.send = obj => ws.send(JSON.stringify(obj));
    box.wait = (match, ms) => new Promise((res, rej) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        const i = box.msgs.findIndex(match);
        if (i >= 0) { clearInterval(iv); res(box.msgs.splice(i, 1)[0]); return; }
        if (Date.now() - t0 > (ms || 8000)) { clearInterval(iv); rej(new Error('timeout')); }
      }, 50);
      iv.unref();
    });
    ws.on('message', raw => {
      let m = null;
      try { m = JSON.parse(String(raw)); } catch (e) { return; }
      if (m && m.type) box.msgs.push(m);
    });
    ws.on('open', () => resolve(box));
    ws.on('error', reject);
  });
}

const byType = t => m => m.type === t;

async function main() {
  await startServer();
  const a = await signup('dg_host');
  const b = await signup('dg_guest');
  const c = await signup('dg_stranger');
  ok(a.status === 201 && b.status === 201 && c.status === 201, 'three test accounts signed up');
  const A = await connect(a.cookie);
  const B = await connect(b.cookie);
  const C = await connect(c.cookie);
  ok(true, 'three sockets connected');

  // أي حدث من أي لاعب، عشان الأدوار بتتبدّل
  const nextEvent = async (match, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 20000)) {
      for (const box of [A, B]) {
        const i = box.msgs.findIndex(match);
        if (i >= 0) return { box, msg: box.msgs.splice(i, 1)[0] };
      }
      await sleep(80);
    }
    return null;
  };

  A.send({ type: 'dg:create' });
  const info = await A.wait(byType('dg:info'), 6000);
  const code = info.code;
  ok(/^[A-Z0-9]{4}$/.test(code || ''), 'host got a 4-character room code: ' + code);
  const roomA = await A.wait(byType('dg:room'), 4000);
  ok(roomA.code === code && roomA.players.length === 1, 'host is alone in the room');

  B.send({ type: 'dg:join', code });
  const roomB = await B.wait(byType('dg:room'), 6000);
  ok(roomB.players.length === 2, 'guest joined: two players in the room');
  ok(roomB.host === 'dg_host', 'the host is marked in the room view');

  C.send({ type: 'dg:guess', text: 'اي حاجة' });
  const stranger = await C.wait(byType('dg:err'), 5000);
  ok(stranger.code === 'no_room', 'a player outside the room is refused');

  B.send({ type: 'dg:start' });
  const notHost = await B.wait(m => m.type === 'dg:err' && m.code === 'not_host', 5000).catch(() => null);
  ok(!!notHost, 'only the host can start the match');

  A.send({ type: 'dg:start' });
  const started = await nextEvent(byType('dg:start'), 6000);
  ok(!!started, 'match started for everyone');

  // ---------- الجولة الأولى: كل الفحوصات ----------
  const ch = await nextEvent(byType('dg:choose'), 8000);
  ok(!!ch, 'one player got the word choices');
  const choices = ch.msg.words;
  const drawer = ch.box;
  const guesser = ch.box === A ? B : A;
  const drawerName = ch.box === A ? 'dg_host' : 'dg_guest';
  ok(Array.isArray(choices) && choices.length === 3, 'the drawer gets three word choices');
  ok(!(guesser.msgs.find(m => m.type === 'dg:choose')), 'the guesser never gets word choices');

  const turn = await guesser.wait(byType('dg:turn'), 6000);
  ok(turn.phase === 'choose' && turn.drawer === drawerName, 'the turn names the drawer and the phase');
  ok(!turn.word && !('words' in turn), 'the turn message carries no word for the guessers');

  guesser.send({ type: 'dg:pick', word: choices[0] });
  const badPick = await guesser.wait(m => m.type === 'dg:err' && m.code === 'not_drawer', 5000).catch(() => null);
  ok(!!badPick, 'a guesser cannot pick the word');

  drawer.send({ type: 'dg:pick', word: choices[1] });
  const wordMsg = await drawer.wait(byType('dg:word'), 6000);
  const secret = wordMsg.word;
  ok(secret === choices[1], 'the drawer received the word it picked');
  const guesserTurn = await guesser.wait(m => m.type === 'dg:turn' && m.phase === 'draw', 6000);
  ok(guesserTurn.mask.length === secret.length, 'the guesser sees a mask the same length as the word');
  ok(guesserTurn.mask.indexOf(secret) < 0, 'the guesser never receives the word itself');

  drawer.send({ type: 'dg:guess', text: secret });
  const drawerGuess = await drawer.wait(m => m.type === 'dg:err' && m.code === 'drawer_cannot_guess', 5000).catch(() => null);
  ok(!!drawerGuess, 'the drawer cannot guess its own word');

  drawer.send({ type: 'dg:stroke', id: 1, pts: [[0.2, 0.3]], k: 'new', w: 4, c: '#1b1b1f' });
  drawer.send({ type: 'dg:stroke', id: 1, pts: [[0.4, 0.5], [0.6, 0.7]], k: 'append', w: 4, c: '#1b1b1f' });
  const stroke = await guesser.wait(m => m.type === 'dg:stroke' && m.k === 'new', 5000);
  ok(stroke.id === 1 && stroke.pts.length === 1, 'drawing strokes reach the other player');
  const append = await guesser.wait(m => m.type === 'dg:stroke' && m.k === 'append', 5000);
  ok(append.pts.length === 2, 'appended points reach the other player');

  // الراسم بيكتب في نفس الشات، وكلامه مايتحسبش تخمين
  drawer.send({ type: 'dg:say', text: 'شكلها سهلة كده؟' });
  const drawerChat = await guesser.wait(m => m.type === 'dg:chat' && m.text === 'شكلها سهلة كده؟', 5000).catch(() => null);
  ok(!!drawerChat, "the drawer's chat reaches the other player");
  ok(drawerChat && drawerChat.drawer === true, 'the chat line is marked as coming from the drawer');
  const drawerChatBack = await drawer.wait(m => m.type === 'dg:chat' && m.text === 'شكلها سهلة كده؟', 3000).catch(() => null);
  ok(!!drawerChatBack, 'the drawer sees its own line in the same chat');
  const scoredFromChat = await guesser.wait(m => m.type === 'dg:correct', 600).catch(() => null);
  ok(!scoredFromChat, "the drawer's chat never scores as a guess");

  // الكلمة نفسها ممنوعة على الراسم، ومابتوصلش لحد
  drawer.send({ type: 'dg:say', text: 'هي ' + secret });
  const noWord = await drawer.wait(m => m.type === 'dg:err' && m.code === 'no_word', 5000).catch(() => null);
  ok(!!noWord, 'the drawer cannot type the word itself');
  const leaked = await guesser.wait(m => m.type === 'dg:chat' && String(m.text || '').indexOf(secret) >= 0, 1200).catch(() => null);
  ok(!leaked, 'the refused message never reached the guesser');

  guesser.send({ type: 'dg:guess', text: 'كلمة غلط خالص' });
  const chat = await drawer.wait(m => m.type === 'dg:chat' && m.text === 'كلمة غلط خالص', 5000);
  ok(chat.text === 'كلمة غلط خالص', 'a wrong guess is relayed as chat');

  await sleep(900);
  guesser.send({ type: 'dg:guess', text: secret });
  const correct = await guesser.wait(byType('dg:correct'), 5000);
  ok(correct.username === (guesser === A ? 'dg_host' : 'dg_guest'), 'the server announced the correct guess');
  ok(correct.points > 0 && correct.points <= 140, 'the server awarded points for the guess: ' + correct.points);
  const end = await guesser.wait(byType('dg:roundend'), 6000);
  ok(end.word === secret, 'the round ends and reveals the word');
  ok(end.gains.some(g => g.drawer && g.points > 0), 'the drawer earned points for the correct guess');

  // ---------- باقي الجولات لحد النتيجة ----------
  let over = end;
  let guard = 0;
  while (over.type !== 'dg:over' && guard++ < 5) {
    const ev = await nextEvent(m => m.type === 'dg:choose' || m.type === 'dg:over', 25000);
    if (!ev) break;
    if (ev.msg.type === 'dg:over') { over = ev.msg; break; }
    const w = ev.msg.words[0];
    ev.box.send({ type: 'dg:pick', word: w });
    await ev.box.wait(byType('dg:word'), 6000);
    await sleep(900);
    const other = ev.box === A ? B : A;
    other.send({ type: 'dg:guess', text: w });
    await sleep(1200);
  }
  ok(over.type === 'dg:over', 'the match finished with a result message');
  if (over.type === 'dg:over') {
    ok(Array.isArray(over.scores) && over.scores.length === 2, 'the result lists both players');
    ok(over.scores[0].score >= over.scores[1].score, 'the result is sorted by score');
    ok(over.scores.every(s => s.score > 0), 'both players scored something');
    ok(over.rounds === 3, 'two players played three rounds');
  }

  await sleep(500);
  const stats = await call('GET', '/api/games/stats', undefined, a.cookie);
  ok(stats.status === 200 && Array.isArray(stats.data.games), 'stats endpoint answers');
  const draw = (stats.data.games || []).find(g => g.game === 'draw');
  ok(draw && draw.played >= 1 && draw.best > 0, 'the finished match was stored for the host: ' + JSON.stringify(draw));

  A.send({ type: 'dg:again' });
  const again = await nextEvent(byType('dg:choose'), 8000);
  ok(!!again, 'the host can start a rematch');

  for (const x of [A, B, C]) { try { x.ws.close(); } catch (e) { /* ignore */ } }
}

main().then(async () => {
  if (server) server.kill('SIGTERM');
  await sleep(300);
  console.log(failures ? 'FAILURES: ' + failures : 'draw-guess-rooms: ok');
  process.exit(failures ? 1 : 0);
}).catch(async e => {
  console.error('draw-guess-rooms: ' + (e && e.message));
  if (server) server.kill('SIGTERM');
  process.exit(1);
});
