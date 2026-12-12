// اختبار الأونلاين: سيرفر محلي + عميلين مستقلين على WebSocket.
// المضيف المحلي بيركّب وحدة الغرف بنفس السطور اللي هتتضاف في server.js (توصيل + ميزانية رسايل + ساعة).
// اللي بيتجرّب: إنشاء غرفة، دخول بالكود، جاهزية، نفس العدّ التنازلي، نفس النور للاتنين، المدخلات،
// الخروج والرجوع بنفس الرقم، الاتهام، والنهاية.
// Online test: a local host wires the room module the same way server.js will (dispatch, message
// budget, clock), then two independent clients create, join by code, ready up, start, receive the same
// countdown and the same light, drop and resume, accuse, and reach the end.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import WebSocket from 'ws';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const rooms = require(join(HERE, '..', 'rooms.js'));
// نفس اللي server.js بيعمله: نتايج الماتش لازم توصل وفيها userId عشان الدفع في المحفظة
let savedRows = null, savedCode = null;
rooms.configure({ saveResult: (code, rows) => { savedCode = code; savedRows = rows; } });

let fails = 0;
function ok(cond, label, extra) {
  if (cond) console.log('PASS ' + label);
  else { fails++; console.log('FAIL ' + label + (extra ? '  ' + extra : '')); }
}

// ---------- المضيف: نفس الشكل اللي server.js هيستخدمه ----------
const PORT = 52000 + Math.floor(Math.random() * 2000);
const server = createServer((req, res) => { res.writeHead(404); res.end('test host'); });
const { WebSocketServer } = require('ws');
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
const USERS = { alice: { id: 11, username: 'alice', name: 'Alice' }, bob: { id: 22, username: 'bob', name: 'Bob' } };

server.on('upgrade', (req, socket, head) => {
  if (req.url.split('?')[0] !== '/ws') return socket.destroy();
  const u = new URL(req.url, 'http://x').searchParams.get('u');
  const me = USERS[u];
  if (!me) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req, me));
});

wss.on('connection', (ws, req, me) => {
  ws.budget = [];
  ws.on('message', raw => {
    let data = null;
    try { data = JSON.parse(String(raw)); } catch (e) { data = null; }
    if (!data || typeof data.type !== 'string') return;
    // الميزانية: rlg: ليها ١٢٠ رسالة في الثانية لوحدها
    const now = Date.now();
    ws.budget = ws.budget.filter(t => now - t < 1000);
    ws.budget.push(now);
    if (ws.budget.length > 120) return;
    if (data.type.indexOf('rlg:') === 0) rooms.handle(ws, me, data);
  });
  ws.on('close', () => rooms.leaveRoom(ws, me.id, 'closed'));
});

const loop = setInterval(() => rooms.tick(), 50);
loop.unref && loop.unref();

await new Promise(res => server.listen(PORT, '127.0.0.1', res));
const BASE = 'ws://127.0.0.1:' + PORT + '/ws';

// ---------- عميل ----------
function client(user) {
  const c = { user, ws: null, got: [], all: [], closed: false, tok: 0, seq: 0 };
  c.open = () => new Promise((resolve, reject) => {
    const ws = new WebSocket(BASE + '?u=' + user);
    c.ws = ws;
    ws.on('open', () => resolve(c));
    ws.on('error', reject);
    ws.on('message', raw => {
      let m; try { m = JSON.parse(String(raw)); } catch (e) { return; }
      c.all.push(m);
      c.got.push(m);
      if (m.type === 'rlg:begin') { c.tok = 0; c.seq = 0; }
      if (m.type === 'rlg:light' && m.state === 'red' && m.tok != null) c.tok = m.tok;
      if (m.type === 'rlg:resume' && m.tok != null) c.tok = m.tok;
      if (m.type === 'rlg:resume' && m.seq != null) c.seq = Math.max(c.seq, m.seq);
      if (m.type === 'rlg:tick' && m.me && m.me.tok != null) c.tok = m.me.tok;
    });
    ws.on('close', () => { c.closed = true; });
  });
  c.send = obj => { if (c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(obj)); };
  // إطار كامل زي العميل الحقيقي: id + seq + توكن الأحمر الحالي + ts (السيرفر بيرفض الناقص)
  c.in = (run, lane) => { c.seq += 1; c.send({ type: 'rlg:in', run: run ? 1 : 0, lane: lane | 0, seq: c.seq, tok: c.tok, id: c.seq, ts: Date.now() }); };
  c.wait = async (type, ms) => {
    const until = Date.now() + (ms || 6000);
    while (Date.now() < until) {
      const i = c.got.findIndex(m => m.type === type);
      if (i >= 0) return c.got.splice(i, 1)[0];
      await new Promise(r => setTimeout(r, 40));
    }
    return null;
  };
  c.drain = () => { c.got = []; };
  return c;
}

const A = client('alice');
const B = client('bob');

try {
  // ---------- ١) إنشاء ودخول بالكود ----------
  await A.open();
  A.send({ type: 'rlg:create' });
  const roomA = await A.wait('rlg:room');
  ok(!!roomA && /^[A-Z0-9]{4}$/.test(roomA.code), 'صاحب الغرفة بياخد كود ٤ حروف', roomA && roomA.code);
  ok(roomA && roomA.players.length === 1 && roomA.players[0].host, 'الغرفة بتبدأ بلاعب واحد وهو صاحبها');

  await B.open();
  B.send({ type: 'rlg:join', code: roomA.code });
  const roomB = await B.wait('rlg:room');
  ok(!!roomB && roomB.players.length === 2, 'التاني دخل بالكود', roomB && roomB.players.length);
  const roomA2 = await A.wait('rlg:room');
  ok(!!roomA2 && roomA2.players.length === 2, 'صاحب الغرفة شاف اللاعب الجديد');

  // ---------- ٢) جاهزية ----------
  A.send({ type: 'rlg:ready', ready: true });
  B.send({ type: 'rlg:ready', ready: true });
  await new Promise(r => setTimeout(r, 250));
  const rdy = (await A.wait('rlg:room')) || (A.got.find(m => m.type === 'rlg:room'));
  ok(A.all.some(m => m.type === 'rlg:room' && m.players.every(p => p.ready)), 'الاتنين جاهزين');

  // ---------- ٣) نفس العدّ التنازلي ----------
  A.drain(); B.drain();
  A.send({ type: 'rlg:start' });
  const beginA = await A.wait('rlg:begin', 4000);
  const beginB = await B.wait('rlg:begin', 4000);
  ok(!!beginA && !!beginB, 'الاتنين واخدين رسالة البداية');
  ok(beginA && beginB && beginA.startAt === beginB.startAt, 'نفس وقت البداية بالظبط للاتنين', beginA && beginB ? beginA.startAt + ' / ' + beginB.startAt : '');
  ok(beginA && beginA.puddleSeed != null && beginA.countdownMs > 0, 'البداية فيها بذرة البِرَك والعدّ (ومفيش أي جدول نور)');

  // ---------- ٤) نفس النور، ومن غير جدول ----------
  const liveA = await A.wait('rlg:live', 6000);
  const liveB = await B.wait('rlg:live', 6000);
  ok(!!liveA && !!liveB, 'الاتنين دخلوا اللعب');

  // A بيجري على طول، B واقف
  let running = true;
  const ticker = setInterval(() => {
    if (!running) return;
    A.in(1, 1);
    B.in(0, 1);
  }, 100);

  await new Promise(r => setTimeout(r, 2500));
  A.drain(); B.drain();                       // نمسك لقطة طازة، مش واحدة من أول الجولة
  const tA = await A.wait('rlg:tick', 3000);
  const tB = await B.wait('rlg:tick', 3000);
  ok(!!tA && !!tB, 'اللقطات وصلت للاتنين');
  ok(tA && tB && tA.light === tB.light, 'الاتنين شايفين نفس حالة النور', tA && tB ? tA.light + ' / ' + tB.light : '');
  ok(tA && tA.me.p > 0, 'اللي بيجري تقدّمه بيزيد', tA && tA.me.p);
  ok(tB && tB.me.p === 0, 'اللي واقف تقدّمه صفر', tB && tB.me.p);
  ok(tA && tA.me.p !== undefined && tA.ps.length === 2, 'اللقطة فيها تقدّم الكل');

  const leaked = [...A.all, ...B.all].filter(m => JSON.stringify(m).match(/phases|phaseIdx|phaseLeft|warnMs|seed"/));
  ok(leaked.length === 0, 'مفيش أي رسالة فيها جدول النور أو البذرة السرّية', leaked.slice(0, 2).map(m => m.type).join(','));

  // ---------- ٥) الخروج والرجوع بنفس الرقم ----------
  const beforeP = tA ? tA.me.p : 0;
  A.ws.close();
  await new Promise(r => setTimeout(r, 400));
  const A2 = client('alice');
  await A2.open();
  A2.send({ type: 'rlg:join', code: roomA.code });
  const resumed = await A2.wait('rlg:resume', 4000);
  ok(!!resumed, 'الرجوع بنفس الحساب بيرجّع للجولة الشغالة');
  const back = await A2.wait('rlg:tick', 4000);
  ok(!!back && back.me.p >= beforeP, 'التقدّم رجع من رقم السيرفر مش من المتصفح', back ? beforeP + ' → ' + back.me.p : '');

  // ---------- ٦) الاتهام ----------
  // بنستنى أحمر، وبعدين B بيتهم A اللي لسه بيجري
  let red = null;
  for (let i = 0; i < 60 && !red; i++) {
    const t = await A2.wait('rlg:tick', 1000);
    if (t && t.light === 'red') red = t;
  }
  ok(!!red, 'وصلنا لحالة النور الأحمر');
  if (red) {
    // A2 لسه بيبعت جري كل ١٠٠ مللي من التايمر القديم؟ لأ — التايمر بيبعت على A المقفول. فبنبعت من A2:
    clearInterval(ticker);
    const runner = setInterval(() => A2.in(1, 1), 60);
    await new Promise(r => setTimeout(r, 150));
    B.drain();
    B.send({ type: 'rlg:accuse', to: 0 });
    const judge = await B.wait('rlg:judge', 3000);
    ok(!!judge && judge.ok === false && judge.pending === true, 'الاتهام الأونلاين بيرجع معلّق ومابيخرجش حد لوحده', judge && JSON.stringify(judge));
    const out = await B.wait('rlg:out', 4000);
    ok(!!out && out.seat === 0 && out.why === 'moved', 'الحكم بعد السماحية هو اللي بيخرّجه على دليل جري', out && JSON.stringify(out));
    const verdict = await B.wait('rlg:judge', 3000);
    ok(!!verdict && verdict.ok === true && verdict.reason === 'confirmed', 'واللي اتهم بياخد الهدية بعد ما الحكم يأكد', verdict && JSON.stringify(verdict));
    clearInterval(runner);
  }

  // ---------- ٧) النهاية ----------
  // B لوحده فضل: لو جري على الأحمر هيخرج، والماتش يخلص
  const finisher = setInterval(() => B.in(1, 1), 80);
  const end = await B.wait('rlg:end', 20000);
  clearInterval(finisher);
  ok(!!end, 'الماتش وصل لنهاية ورسالة النتيجة وصلت');
  ok(end && Array.isArray(end.results) && end.results.length === 2 && end.results.every(r => r.place >= 1),
    'النتيجة فيها ترتيب الاتنين', end && JSON.stringify(end.results));

  ok(!!savedRows && savedRows.length === 2 && savedRows.every(r => Number.isInteger(r.userId) && r.userId > 0),
    'نتايج الماتش وصلت للسيرفر وفيها userId لكل لاعب', savedRows && JSON.stringify(savedRows));
  ok(!!savedCode && /^[A-Z0-9]{4}$/.test(savedCode), 'النتايج جاية مع كود الغرفة', savedCode);
  const myRow = savedRows && savedRows[0];
  const score = myRow ? Math.min(140, Math.max(0, 100 - ((myRow.place || 1) - 1) * 15) + (myRow.out ? 0 : 40)) : -1;
  ok(score > 0 && score <= 140, 'النقط المستخدمة في الدفع في المدى الصح', String(score));

  // ---------- ٨) مفيش غرفة بكود غلط ----------
  const C = client('bob');
  await C.open();
  C.send({ type: 'rlg:join', code: 'ZZZZ' });
  const err = await C.wait('rlg:error', 3000);
  ok(!!err && err.code === 'no_room', 'كود غلط بيرجّع no_room', err && err.code);
  C.ws.close();
} finally {
  try { A.ws && A.ws.close(); } catch (e) {}
  try { B.ws && B.ws.close(); } catch (e) {}
  clearInterval(loop);
  wss.close();
  server.close();
}

console.log(fails ? '\nFAILURES: ' + fails : '\nALL ONLINE TESTS PASSED');
process.exit(fails ? 1 : 0);
