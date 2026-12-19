// مفتاح ردود الموديل مقفول (BOT_ANSWERS_ENABLED مش متظبط = 0):
// المساعد بيرد بسطر واحد «بيتحدّث دلوقتي»، ومن غير أي طلب خارجي خالص.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings, verifyTestEmails } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-paused-'));
const PORT = 47100 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'paused1234pass';
const PAUSED_LINE = 'المساعد بيتحدّث دلوقتي. هرجع أرد عليك بعد شوية.';
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// مسار ZYNEX المزيّف: أي طلب يوصله بيتسجل، والمفروض مفيش أي طلب يوصله.
let calls = 0;
const fake = createServer((req, res) => {
  calls++;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ answer: 'لازم مايجيش الطلب ده' }));
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const ZURL = `http://127.0.0.1:${fake.address().port}/api/answer`;

let server = null;
let ws = null;
try {
  await new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1',
      ZYNEX_ANSWER_URL: ZURL, BOT_DAILY_CAP: '40',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
    };
    delete env.BOT_ANSWERS_ENABLED;   // الافتراضي: مقفول
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-300))), 25000).unref();
  });

  const u = 'pz' + Math.random().toString(36).slice(2, 7);
  const r = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: u, email: u + '@test.local', name: u, password: PASS }),
  });
  ok(r.status === 201, 'حساب جديد ' + u);
  verifyTestEmails(DATA_DIR);
  completeTestGreetings(DATA_DIR);
  const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  await fetch(BASE + '/api/contacts', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ username: 'wasla_bot' }),
  });
  const consent = await fetch(BASE + '/api/bot/consent', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ confirm: true }),
  });
  ok(consent.status === 200, 'الموافقة اتقبلت (' + consent.status + ')');

  const msgs = [];
  ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { cookie } });
  ws.on('message', (d) => { try { msgs.push(JSON.parse(String(d))); } catch (e) { /* ignore */ } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: 'ازيك يا ZYNEX', cid: 'p1', enc: 0 }));

  const t0 = Date.now();
  let hit = null;
  while (Date.now() - t0 < 12000) {
    hit = msgs.find((m) => m && m.type === 'message' && m.msg && m.msg.text === PAUSED_LINE);
    if (hit) break;
    await sleep(100);
  }
  ok(!!hit, 'المساعد رد بسطر «بيتحدّث دلوقتي»');
  await sleep(1200);
  ok(calls === 0, 'مفيش أي طلب للموديل وهو مقفول (calls=' + calls + ')');

  const { default: Database } = await import('better-sqlite3');
  const db = new Database(join(DATA_DIR, 'wasla.db'), { readonly: true });
  const row = db.prepare('SELECT replies FROM bot_usage').get();
  db.close();
  ok(!row, 'العدّاد اليومي مااتحركش وهو مقفول');
} catch (e) {
  console.log('FAIL ' + (e && e.message));
  failures++;
} finally {
  try { if (ws) ws.close(); } catch (e) { /* ignore */ }
  try { if (server) server.kill(); } catch (e) { /* ignore */ }
  try { fake.close(); } catch (e) { /* ignore */ }
}
console.log(failures ? failures + ' FAILED' : 'ALL PAUSED-MODE CHECKS PASSED');
if (failures) process.exit(1);
