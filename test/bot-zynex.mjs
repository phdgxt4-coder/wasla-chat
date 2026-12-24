// المساعد بقى ZYNEX: الاسم في التطبيق، الرد من مسار إجابة ZYNEX، وسقف يومي صلب.
// مسار ZYNEX نفسه متعمول هنا على سيرفر محلي، فالاختبار مش بيعتمد على أي نت خارجي.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings, verifyTestEmails } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-zynex-'));
const PORT = 47400 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'zynex1234pass';
const CAP = 2;
// سطر السقف اليومي: ممنوع يقول للعضو إنه وصل لحد أو يطلب منه يرجع بكرة (قرار عمرو)،
// فالتست بيقبل السطر المحايد وبيرفض أي كلمة عن الحد أو الحصة.
const CAP_LINE = 'المساعد مش قادر يرد دلوقتي. جرّب تاني بعد شوية.';
const LIMIT_WORDS = /حد\s|الحد|حدود|حصة|حصتك|كوتا|quota|limit|بكرة|بكره|غدًا|غدا/i;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- مسار ZYNEX المزيّف: بيسجّل اللي وصله ويرد نص عربي ----
const seen = [];
const fake = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let p = {};
    try { p = JSON.parse(body); } catch (e) { p = {}; }
    seen.push({ path: req.url, method: req.method, persona: p.persona, question: p.question });
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ source: 'test', answer: 'رد ZYNEX التجريبي عن: ' + String(p.question || '') }));
  });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const ZURL = `http://127.0.0.1:${fake.address().port}/api/answer`;

let server = null;
function startServer() {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1', BOT_ANSWERS_ENABLED: '1', BOT_DAILY_CAP: String(CAP),
      ZYNEX_ANSWER_URL: ZURL, ZYNEX_PERSONA: 'max',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
    };
    delete env.GEMINI_API_KEY;
    delete env.GEMINI_FREE_TIER_CONFIRMED;
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-400))), 25000).unref();
  });
}

let ws = null;
try {
  await startServer();
  const u = 'zx' + Math.random().toString(36).slice(2, 7);
  const r = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: u, email: u + '@test.local', name: u, password: PASS }),
  });
  ok(r.status === 201, 'حساب جديد ' + u);
  verifyTestEmails(DATA_DIR);
  completeTestGreetings(DATA_DIR);
  const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];

  const add = await fetch(BASE + '/api/contacts', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ username: 'wasla_bot' }),
  });
  ok(add.status === 200 || add.status === 201, 'محادثة المساعد ظهرت في جهات الاتصال (' + add.status + ')');

  // ١) الاسم الظاهر ZYNEX، واليوزر زي ما هو.
  const contacts = await (await fetch(BASE + '/api/contacts', { headers: { Cookie: cookie } })).json();
  const list = Array.isArray(contacts) ? contacts : (contacts.contacts || []);
  const bot = list.find((c) => c.username === 'wasla_bot');
  ok(!!bot, 'حساب المساعد موجود');
  ok(bot && bot.name === 'ZYNEX', 'الاسم الظاهر بقى ZYNEX (طلع: ' + (bot && bot.name) + ')');
  ok(bot && bot.isBot === true, 'الحساب لسه معروف إنه بوت');

  // ٢) المساعد متاح من غير أي تفعيل Gemini، ومحتاج موافقة.
  const status1 = await (await fetch(BASE + '/api/bot/status', { headers: { Cookie: cookie } })).json();
  ok(status1.available === true, 'المساعد متاح من غير GEMINI_FREE_TIER_CONFIRMED');
  ok(status1.consented === false, 'الموافقة مطلوبة قبل أول رسالة');

  // ٣) الموافقة نفسها (سطر الموافقة ما اتغيرش، بس الموافقة بقت بتفتح).
  const consent = await fetch(BASE + '/api/bot/consent', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ confirm: true }),
  });
  ok(consent.status === 200, 'الموافقة اتقبلت (' + consent.status + ')');

  // ٣ب) الموافقة على النص القديم (Gemini) مش بتحسب على النص الجديد.
  const DatabaseMod = (await import('better-sqlite3')).default;
  const dbOld = new DatabaseMod(join(DATA_DIR, 'wasla.db'));
  dbOld.prepare("UPDATE bot_consents SET terms_version = 'zynex-2026-12-19-v1' WHERE user_id = (SELECT id FROM users WHERE username = ?)").run(u);
  dbOld.close();
  const statusOld = await (await fetch(BASE + '/api/bot/status', { headers: { Cookie: cookie } })).json();
  ok(statusOld.consented === false, 'موافقة النص السابق (رسالة واحدة بس) مش بتحتسب، لازم موافقة على نص بيقول إن آخر تبادلين بيتبعتوا');
  const again = await fetch(BASE + '/api/bot/consent', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ confirm: true }),
  });
  ok(again.status === 200, 'الموافقة على النص الجديد اتقبلت (' + again.status + ')');

  // ٤) رسالة للبوت على نفس مسار الشات، والرد جاي من مسار ZYNEX.
  const msgs = [];
  ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { cookie } });
  ws.on('message', (d) => { try { msgs.push(JSON.parse(String(d))); } catch (e) { /* ignore */ } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const say = (text, cid) => ws.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text, cid, enc: 0 }));
  const waitFor = async (pred, ms = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const hit = msgs.find(pred); if (hit) return hit; await sleep(100); }
    return null;
  };
  const botSaid = (needle) => (m) => m && m.type === 'message' && m.msg && typeof m.msg.text === 'string' && m.msg.text.includes(needle);

  say('ازيك يا ZYNEX', 'z1');
  const reply1 = await waitFor(botSaid('رد ZYNEX التجريبي'));
  ok(!!reply1, 'أول رد وصل من مسار ZYNEX');
  ok(!!reply1 && reply1.msg.text.includes('ازيك يا ZYNEX'), 'الرد مبني على رسالة العضو نفسها');
  ok(seen.length === 1, 'مسار ZYNEX اتنادى مرة واحدة');
  ok(seen[0] && seen[0].persona === 'max', 'الشخصية المطلوبة ماكس (طلع: ' + (seen[0] && seen[0].persona) + ')');
  ok(seen[0] && seen[0].method === 'POST', 'الطلب POST على مسار الإجابة');

  // ٥) السقف اليومي: تاني رسالة بتترد، وتالت رسالة بتقف عند السقف من غير أي طلب للموديل.
  say('تاني سؤال', 'z2');
  const reply2 = await waitFor((m) => botSaid('رد ZYNEX التجريبي')(m) && m.msg.text.includes('تاني سؤال'));
  ok(!!reply2, 'تاني رد وصل');
  ok(seen.length === 2, 'مسار ZYNEX اتنادى مرتين');
  say('تالت سؤال', 'z3');
  const capped = await waitFor((m) => botSaid(CAP_LINE)(m));
  ok(!!capped, 'تالت رسالة ردّت بالسطر المحايد لما السقف يخلص');
  const botReplies = msgs.filter(m => botSaid('')(m)).map(m => m.msg.text);
  ok(botReplies.length > 0 && !botReplies.some(t => LIMIT_WORDS.test(t)), 'مفيش رد بيذكر حد أو حصة أو يطلب الرجوع بكرة (' + botReplies.length + ' رد)');
  await sleep(1500);
  ok(seen.length === 2, 'بعد السقف مفيش أي طلب جديد للموديل (' + seen.length + ')');

  // ٦) السقف محفوظ في القاعدة مش في الذاكرة بس.
  const db = new DatabaseMod(join(DATA_DIR, 'wasla.db'), { readonly: true });
  const row = db.prepare('SELECT day, replies FROM bot_usage').get();
  db.close();
  ok(!!row && row.replies >= CAP, 'عدّاد اليوم محفوظ في القاعدة (replies=' + (row && row.replies) + ')');
} catch (e) {
  console.log('FAIL ' + (e && e.message));
  failures++;
} finally {
  try { if (ws) ws.close(); } catch (e) { /* ignore */ }
  try { if (server) server.kill(); } catch (e) { /* ignore */ }
  try { fake.close(); } catch (e) { /* ignore */ }
}
console.log(failures ? failures + ' FAILED' : 'ALL BOT/ZYNEX CHECKS PASSED');
if (failures) process.exit(1);
