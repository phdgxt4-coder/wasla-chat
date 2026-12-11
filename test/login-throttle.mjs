// حدود تسجيل الدخول: الحظر مؤقت (بيخلص بعد ربع ساعة)، بيمنع التخمين من نفس المكان،
// ومابيقفلش الحساب على صاحبه لو داخل بالباسورد الصح من جهاز/شبكة تانية.
import { completeTestGreetings } from './greeting-fixture.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let failed = false;
function check(ok, name) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed = true; }

// ١) المحدد نفسه بساعة متحكم فيها
{
  const { makeLimiter } = require(join(ROOT, 'src/auth.js'));
  const realNow = Date.now; let t = 1_000_000; Date.now = () => t;
  try {
    const l = makeLimiter({ limit: 5, windowMs: 15 * 60 * 1000 });
    for (let i = 0; i < 5; i++) l.hit('k');
    check(l.blocked('k') && l.count('k') === 5, 'limiter: blocks at the limit');
    check(l.retryAfterSec('k') === 900, 'limiter: wait is the 15-minute window, not longer');
    t += 15 * 60 * 1000 - 1;
    check(l.blocked('k'), 'limiter: still blocked 1ms before the window ends');
    t += 1;
    check(!l.blocked('k') && l.count('k') === 0, 'limiter: block expires by itself after 15 minutes (not permanent)');
    l.hit('k'); check(l.count('k') === 1, 'limiter: a new window starts from zero');
    l.reset('k'); check(l.count('k') === 0, 'limiter: reset clears the key');
  } finally { Date.now = realNow; }
}

// ٢) السيرفر الحقيقي
const PORT = 47000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-login-throttle-'));
let server;
async function call(method, path, body, ip) {
  const headers = { 'Content-Type': 'application/json' };
  if (ip) headers['X-Real-IP'] = ip;
  const r = await fetch(BASE + path, { method, headers, body: JSON.stringify(body) });
  if (path === '/api/signup' && r.status === 201) completeTestGreetings(DATA_DIR);
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data, retryAfter: Number(r.headers.get('retry-after') || 0) };
}
function start() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', NODE_ENV: 'production', SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'y', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', c => { out += c; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', c => { out += c; });
    server.once('exit', code => { if (code) reject(new Error('server exited ' + code + out)); });
    setTimeout(() => reject(new Error('startup timeout ' + out)), 15000).unref();
  });
}
const PASS = 'Throttle-pass-2026';
try {
  await start();
  const su = await call('POST', '/api/signup', { username: 'owner_lt', email: String('owner_lt') + '@test.local', name: 'صاحب الحساب', password: PASS }, '10.0.0.9');
  check(su.status === 201, 'signup works');

  const unknown = await call('POST', '/api/login', { username: 'nobody_lt', password: 'x-wrong-1' }, '10.0.0.5');
  const wrong = await call('POST', '/api/login', { username: 'owner_lt', password: 'x-wrong-1' }, '10.0.0.5');
  check(unknown.status === 401 && wrong.status === 401 && unknown.data.error === wrong.data.error, 'unknown name and wrong password give the same answer');

  // المهاجم من 10.0.0.1: خمس غلط وبعدين حظر مؤقت
  const attacker = '10.0.0.1';
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await call('POST', '/api/login', { username: 'owner_lt', password: 'guess-' + i }, attacker)).status);
  check(codes.every(c => c === 401), 'first 5 wrong tries from one place are plain 401');
  const sixth = await call('POST', '/api/login', { username: 'owner_lt', password: 'guess-6' }, attacker);
  check(sixth.status === 429 && sixth.data.error === 'too_many', '6th try from the same place is 429');
  check(sixth.retryAfter >= 60 && sixth.retryAfter <= 900 && sixth.data.retry_after === sixth.retryAfter, 'lockout tells how long, at most 15 minutes');
  const rightFromAttacker = await call('POST', '/api/login', { username: 'owner_lt', password: PASS }, attacker);
  check(rightFromAttacker.status === 429, 'even the right password waits on the blocked name+place pair (stops guess-then-confirm)');

  // صاحب الحساب من مكان تاني بيدخل عادي
  const owner = await call('POST', '/api/login', { username: 'owner_lt', password: PASS }, '10.0.0.2');
  check(owner.status === 200 && owner.data.user && owner.data.user.username === 'owner_lt', 'owner with the right password from another place is not locked out');
  // غلطة واحدة وبعدين الصح: بيدخل وبيصفّر عداد مكانه
  await call('POST', '/api/login', { username: 'owner_lt', password: 'typo' }, '10.0.0.3');
  const afterTypo = await call('POST', '/api/login', { username: 'owner_lt', password: PASS }, '10.0.0.3');
  check(afterTypo.status === 200, 'one typo then the right password logs in');

  // المحاولات الكتير لاسم تاني من نفس المكان ماتأثرش على الاسم ده
  await call('POST', '/api/signup', { username: 'other_lt', email: String('other_lt') + '@test.local', name: 'حساب تاني', password: PASS }, '10.0.0.8');
  const other = await call('POST', '/api/login', { username: 'other_lt', password: PASS }, attacker);
  check(other.status === 200, 'a block on one name does not block other accounts from that place');

  // الجهاز الموثوق: صاحب الحساب دخل قبل كده من موبايله، وبعدين هجوم موزّع وصّل الاسم للسقف.
  async function callTd(body, ip, cookie) {
    const headers = { 'Content-Type': 'application/json', 'X-Real-IP': ip };
    if (cookie) headers.Cookie = cookie;
    const r = await fetch(BASE + '/api/login', { method: 'POST', headers, body: JSON.stringify(body) });
    const set = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [];
    return { status: r.status, set };
  }
  await call('POST', '/api/signup', { username: 'trust_lt', email: String('trust_lt') + '@test.local', name: 'جهاز موثوق', password: PASS }, '10.0.1.1');
  const first = await callTd({ username: 'trust_lt', password: PASS }, '10.0.1.2');
  const tdSet = first.set.find(c => c.startsWith('wasla_td='));
  check(first.status === 200 && !!tdSet, 'a successful login gives the device a trusted-device cookie');
  check(!!tdSet && /HttpOnly/i.test(tdSet) && /Path=\/api/.test(tdSet) && /SameSite=Lax/i.test(tdSet), 'trusted-device cookie is HttpOnly, SameSite=Lax and limited to /api');
  check(first.set.some(c => c.startsWith('wasla_sid=')), 'the session cookie is still set next to it');
  const td = tdSet ? tdSet.split(';')[0] : '';
  const shared = await callTd({ username: 'trust_lt', password: PASS, remember: false }, '10.0.1.3');
  check(shared.status === 200 && !shared.set.some(c => c.startsWith('wasla_td=')), 'with Remember Me off (shared device) the device is not trusted');
  // ٥٠ محاولة غلط من ٢٥ مكان (٢ من كل مكان، تحت حد المكان) = سقف الاسم
  for (let i = 0; i < 50; i++) await callTd({ username: 'trust_lt', password: 'spray-' + i }, '10.0.2.' + (i % 25 + 1));
  const stranger = await callTd({ username: 'trust_lt', password: PASS }, '10.0.3.1');
  check(stranger.status === 429, 'after the distributed attack, a new device with no trust still waits (name cap holds)');
  const forged = await callTd({ username: 'trust_lt', password: PASS }, '10.0.3.2', 'wasla_td=forged-token-value');
  check(forged.status === 429, 'a made-up trusted-device cookie gives no bypass');
  const mine = await callTd({ username: 'trust_lt', password: PASS }, '10.0.3.3', td);
  check(mine.status === 200, 'the owner on a trusted device logs in with the right password even while the name is capped');
  // الجهاز الموثوق نفسه له حد: ١٠ غلط، والـ١١ بيترفض
  const tdCodes = [];
  for (let i = 0; i < 10; i++) tdCodes.push((await callTd({ username: 'trust_lt', password: 'oops-' + i }, '10.0.3.3', td)).status);
  check(tdCodes.every(c => c === 401), 'a trusted device gets 10 wrong tries');
  const eleventh = await callTd({ username: 'trust_lt', password: PASS }, '10.0.3.3', td);
  check(eleventh.status === 429, 'the 11th try on a trusted device waits (guessing on a stolen device is still limited)');
  // كوكي جهاز موثوق لحساب تاني مالهاش أي تأثير
  const cross = await callTd({ username: 'owner_lt', password: 'guess-x' }, attacker, td);
  check(cross.status === 429, 'trust for one account does not lift the block on another account');
} catch (e) {
  check(false, 'run: ' + (e && e.message));
} finally {
  if (server) server.kill();
  rmSync(DATA_DIR, { recursive: true, force: true });
}
if (failed) { console.error('login-throttle: failed'); process.exit(1); }
console.log('login-throttle: ok');
