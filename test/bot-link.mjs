// ربط حساب العضو بمساعد وصلة: إذن محدود بدل ما حد يبعت باسورده في الشات.
// الاختبار ده بيغطي: الموافقة بكلمة السر، أمر من الشات، اقتراح من الموديل، التنفيذ مرة واحدة،
// الحدود بين الحسابات، الأذونات الناقصة، السجل، الإلغاء، ومسح كلمة السر لو اتبعتت في المحادثة.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { completeTestGreetings, verifyTestEmails } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-botlink-'));
const PORT = 47900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const PASS = 'link1234pass';
const OTHER = 'other1234pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

// مسار ZYNEX مزيّف: بيرد رد عادي، ولو السؤال فيه «بروبوزال» بيرجّع بلوك إجراء.
let modelCalls = 0;
const fake = createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    modelCalls++;
    let q = '';
    try { q = JSON.parse(body).q || ''; } catch (e) { q = ''; }
    const answer = q.includes('بتحوّل طلب عضو')
      ? (q.split('طلب العضو:').pop().includes('بوست') ? '[[ACTION:post.create]]{"body":"بوست مكتوب من وصف العضو"}\n[[/ACTION]]' : 'NOACTION')
      : q.includes('بروبوزال')
      ? 'تمام، جهزت لك البوست.\n[[ACTION:post.create]]{"body":"بوست من الموديل"}\n[[/ACTION]]'
      : 'أهلاً بيك.';
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ answer }));
  });
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
const ZURL = `http://127.0.0.1:${fake.address().port}/api/answer`;

let server = null;
const sockets = [];
const msgsA = [];

async function api(cookie, method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await r.json(); } catch (e) { data = null; }
  return { status: r.status, data };
}

async function signup(name) {
  const u = name + Math.random().toString(36).slice(2, 7);
  const r = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: u, email: u + '@test.local', name: u, password: name === 'aa' ? PASS : OTHER }),
  });
  if (r.status !== 201) throw new Error('signup failed ' + r.status);
  const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  return { username: u, cookie };
}

function connect(cookie, sink) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { cookie } });
    ws.on('message', (d) => { try { sink.push(JSON.parse(String(d))); } catch (e) { /* ignore */ } });
    ws.once('open', () => { sockets.push(ws); resolve(ws); });
    ws.once('error', reject);
  });
}

async function waitFor(list, pred, ms = 12000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const hit = list.find(pred);
    if (hit) return hit;
    await sleep(120);
  }
  return null;
}

const botMsg = (m) => m && m.type === 'message' && m.msg && m.msg.from === 'wasla_bot';

// كود تغيير الباسورد محفوظ كهاش (زي السيرفر)، فبنرجّعه من القاعدة بتجربة الأرقام الستة.
function currentCode() {
  const db = new Database(join(DATA_DIR, 'wasla.db'), { readonly: true });
  let row = null;
  try { row = db.prepare("SELECT user_id, code_hash FROM email_codes WHERE purpose = 'reset' AND used = 0 ORDER BY id DESC LIMIT 1").get(); }
  finally { db.close(); }
  if (!row) return null;
  const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
  for (let i = 0; i < 1000000; i++) {
    const c = String(i).padStart(6, '0');
    if (sha(row.user_id + '|reset|' + c) === row.code_hash) return c;
  }
  return null;
}

try {
  await new Promise((resolve, reject) => {
    const env = {
      ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR,
      UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1', BOT_ANSWERS_ENABLED: '1',
      ZYNEX_ANSWER_URL: ZURL, BOT_DAILY_CAP: '40',
      GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '',
      SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off',
    };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start: ' + out.slice(-400))), 45000).unref();
  });

  const A = await signup('aa');
  const B = await signup('bb');
  verifyTestEmails(DATA_DIR);
  completeTestGreetings(DATA_DIR);

  for (const who of [A, B]) {
    await api(who.cookie, 'POST', '/api/contacts', { username: 'wasla_bot' });
    const c = await api(who.cookie, 'POST', '/api/bot/consent', { confirm: true });
    ok(c.status === 200, 'الموافقة على المساعد لـ' + who.username + ' (' + c.status + ')');
  }

  // 1) قبل الربط: مفيش إذن، ومفيش أي توكن في الرد.
  let link = await api(A.cookie, 'GET', '/api/bot/link');
  ok(link.status === 200 && link.data.linked === false, 'قبل الربط: الحساب مش مربوط');
  ok(Array.isArray(link.data.available) && link.data.available.length === 6, 'الأذونات المتاحة معروضة (' + (link.data.available || []).length + ')');
  ok(!JSON.stringify(link.data).includes('token'), 'الرد مافيهوش أي توكن');

  // 2) كلمة سر غلط: مفيش ربط.
  let bad = await api(A.cookie, 'POST', '/api/bot/link', { password: 'wrongpass123', scopes: ['post.create'] });
  ok(bad.status === 403, 'كلمة سر غلط بترفض (' + bad.status + ')');
  ok((await api(A.cookie, 'GET', '/api/bot/link')).data.linked === false, 'ومفيش إذن اتفتح');

  // 3) كلمة السر الصح + أذونات مختارة.
  let good = await api(A.cookie, 'POST', '/api/bot/link', { password: PASS, scopes: ['post.create', 'profile.bio'] });
  ok(good.status === 200 && good.data.linked === true, 'الربط اتم بكلمة السر (' + good.status + ')');
  ok(JSON.stringify(good.data.scopes.sort()) === JSON.stringify(['post.create', 'profile.bio']), 'الأذونات اللي اتاختارت بس');

  // 4) أمر من الشات: بيتحوّل لبطاقة، ومفيش حاجة اتنشرت لسه.
  const wsA = await connect(A.cookie, msgsA);
  wsA.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: 'انشر: تجربة الربط الآمن', cid: 'c1', enc: 0 }));
  const card = await waitFor(msgsA, (m) => botMsg(m) && m.msg.botAction);
  ok(!!card, 'البطاقة وصلت في الشات');
  ok(card && card.msg.botAction.action === 'post.create' && card.msg.botAction.status === 'pending', 'البطاقة مستنية تأكيد (' + (card && card.msg.botAction.status) + ')');
  const proposalId = card && card.msg.botAction.id;
  const feedBefore = await api(A.cookie, 'GET', '/api/feed');
  ok(!JSON.stringify(feedBefore.data).includes('تجربة الربط الآمن'), 'مفيش بوست اتنشر قبل التأكيد');

  // 5) حد تاني مايقدرش ينفّذ بطاقة مش بتاعته.
  const foreign = await api(B.cookie, 'POST', '/api/bot/actions/' + proposalId + '/run');
  ok(foreign.status === 404, 'حساب تاني مايشوفش البطاقة (' + foreign.status + ')');

  // 6) التنفيذ: بيحصل مرة واحدة بس.
  const run = await api(A.cookie, 'POST', '/api/bot/actions/' + proposalId + '/run');
  ok(run.status === 200 && run.data.ok, 'التنفيذ نجح (' + run.status + ')');
  const postId = run.data.result && run.data.result.postId;
  const post = await api(A.cookie, 'GET', '/api/posts/' + postId);
  ok(post.status === 200 && String((post.data.post || {}).body || '').includes('تجربة الربط الآمن'), 'البوست اتنشر فعلًا');
  const again = await api(A.cookie, 'POST', '/api/bot/actions/' + proposalId + '/run');
  ok(again.status === 409, 'نفس البطاقة مااتنفذتش تاني (' + again.status + ')');

  // 7) السجل: العضو بيشوف اللي اتعمل.
  const log = await api(A.cookie, 'GET', '/api/bot/actions');
  ok(log.data.actions.length === 1 && log.data.actions[0].status === 'done', 'الإجراء في السجل (' + log.data.actions.length + ')');
  ok(String(log.data.actions[0].summary).includes('تجربة الربط'), 'السجل بيقول عمل إيه');

  // 8) إذن ناقص: مسح بوست مش مسموح قبل ما العضو يسمح بيه.
  const del = await api(A.cookie, 'POST', '/api/bot/actions', { action: 'post.delete', payload: { postId } });
  ok(del.status === 201, 'بطاقة المسح اتعملت (' + del.status + ')');
  const delRun = await api(A.cookie, 'POST', '/api/bot/actions/' + del.data.proposal.id + '/run');
  ok(delRun.status === 403 && delRun.data.error === 'scope_missing', 'إذن ناقص = مفيش تنفيذ (' + delRun.status + ')');

  // 9) بعد ما العضو يزوّد الإذن، المسح بيتنفذ — بس على بوستاته هو.
  await api(A.cookie, 'POST', '/api/bot/link', { password: PASS, scopes: ['post.create', 'profile.bio', 'post.delete'] });
  const otherPost = await api(B.cookie, 'POST', '/api/posts', { body: 'بوست بتاع حد تاني' });
  const otherId = otherPost.data.post.id;
  const steal = await api(A.cookie, 'POST', '/api/bot/actions', { action: 'post.delete', payload: { postId: otherId } });
  const stealRun = await api(A.cookie, 'POST', '/api/bot/actions/' + steal.data.proposal.id + '/run');
  ok(stealRun.status === 400 && stealRun.data.error === 'not_yours', 'ممنوع يمسح بوست حد تاني (' + stealRun.status + ')');
  const stillThere = await api(B.cookie, 'GET', '/api/posts/' + otherId);
  ok(stillThere.status === 200, 'بوست التاني لسه موجود');

  const mine = await api(A.cookie, 'POST', '/api/bot/actions', { action: 'post.delete', payload: { postId } });
  const mineRun = await api(A.cookie, 'POST', '/api/bot/actions/' + mine.data.proposal.id + '/run');
  ok(mineRun.status === 200, 'مسح بوسته هو اشتغل (' + mineRun.status + ')');
  ok((await api(A.cookie, 'GET', '/api/posts/' + postId)).status === 404, 'البوست اتمسح فعلًا');

  // 10) اقتراح من الموديل: بيتحوّل لبطاقة، ومابيتنفذش لوحده.
  msgsA.length = 0;
  wsA.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: 'عايز بروبوزال لبوست', cid: 'c2', enc: 0 }));
  const modelCard = await waitFor(msgsA, (m) => botMsg(m) && m.msg.botAction);
  ok(!!modelCard && modelCard.msg.botAction.action === 'post.create', 'اقتراح الموديل بقى بطاقة');
  ok(modelCard && !String(modelCard.msg.text).includes('ACTION'), 'بلوك الإجراء اتشال من نص الرد');
  const modelFeed = await api(A.cookie, 'GET', '/api/feed');
  ok(!JSON.stringify(modelFeed.data).includes('بوست من الموديل'), 'اقتراح الموديل ماتنفذش لوحده');
  const modelRun = await api(A.cookie, 'POST', '/api/bot/actions/' + (modelCard && modelCard.msg.botAction.id) + '/run');
  ok(modelRun.status === 200, 'العضو نفّذ اقتراح الموديل بنفسه (' + modelRun.status + ')');

  // 11) كلمة السر في المحادثة: بتتشال فورًا، ومفيش حاجة بتتبني عليها.
  msgsA.length = 0;
  wsA.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: PASS, cid: 'c3', enc: 0 }));
  const warn = await waitFor(msgsA, (m) => botMsg(m) && String(m.msg.text).includes('شيلت الرسالة'));
  ok(!!warn, 'تحذير كلمة السر وصل');
  const history = await api(A.cookie, 'GET', '/api/messages?with=wasla_bot&limit=50');
  const bodies = JSON.stringify(history.data.messages || []);
  ok(!bodies.includes(PASS), 'كلمة السر مش موجودة في المحادثة');

  // 12) الإلغاء: الربط بيتشال، والبطاقات المستنية بتتلغي معاه.
  const pend = await api(A.cookie, 'POST', '/api/bot/actions', { action: 'profile.bio', payload: { bio: 'نبذة من المساعد' } });
  ok(pend.status === 201, 'بطاقة النبذة اتعملت');
  const off = await api(A.cookie, 'DELETE', '/api/bot/link');
  ok(off.status === 200 && off.data.linked === false, 'الربط اتلغى');
  const afterOff = await api(A.cookie, 'POST', '/api/bot/actions/' + pend.data.proposal.id + '/run');
  ok(afterOff.status === 409 || afterOff.status === 403, 'بطاقة قديمة ماتنفذتش بعد الإلغاء (' + afterOff.status + ')');
  const meA = await api(A.cookie, 'GET', '/api/me');
  ok(!String(meA.data.user.bio || '').includes('نبذة من المساعد'), 'النبذة ماتغيرتش');

  // 13) الحدود مع الإدارة: العضو المربوط مش أدمن.
  const adminTry = await api(A.cookie, 'GET', '/api/admin/reports');
  ok(adminTry.status === 403 || adminTry.status === 404, 'المسارات الإدارية مقفولة على العضو (' + adminTry.status + ')');

  // 13ب) «اكتب اللي عايزه»: كلام عادي -> بطاقة، من غير تنفيذ.
  await api(A.cookie, 'POST', '/api/bot/link', { password: PASS, scopes: ['post.create'] });
  const described = await api(A.cookie, 'POST', '/api/bot/actions/describe', { text: 'عايز بوست عن أول يوم لينا' });
  ok(described.status === 201 && described.data.ok && described.data.proposal, 'الوصف بقى بطاقة (' + described.status + ')');
  ok(described.data.proposal && described.data.proposal.action === 'post.create', 'البطاقة نوعها بوست');
  const feedAfterDescribe = await api(A.cookie, 'GET', '/api/feed');
  ok(!JSON.stringify(feedAfterDescribe.data).includes('بوست مكتوب من وصف العضو'), 'الوصف ماتنفذش لوحده');
  const describedRun = await api(A.cookie, 'POST', '/api/bot/actions/' + (described.data.proposal && described.data.proposal.id) + '/run');
  ok(describedRun.status === 200, 'العضو نفّذ البطاقة اللي جت من الوصف (' + describedRun.status + ')');
  const vague = await api(A.cookie, 'POST', '/api/bot/actions/describe', { text: 'اعمل حاجة غريبة خالص' });
  ok(vague.status === 200 && vague.data.ok === false && !vague.data.proposal, 'طلب مش مفهوم = مفيش بطاقة (' + vague.status + ')');

  // 13د) تغيير الباسورد من الشات: كود على الإيميل، غلط = «الكود غلط»، صح = شاشة التغيير.
  await api(A.cookie, 'POST', '/api/bot/link', { password: PASS, scopes: ['post.create'] });
  // الإيميل لازم يبقى مربوط على الحساب: الكود بيتبعت عليه.
  {
    const db = new Database(join(DATA_DIR, 'wasla.db'));
    try { db.prepare('UPDATE users SET email = ? WHERE username = ?').run(A.username + '@test.local', A.username); }
    finally { db.close(); }
  }
  msgsA.length = 0;
  wsA.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: 'عايز أغير كلمة السر', cid: 'pw1', enc: 0 }));
  await sleep(1500);
  const code = currentCode();
  ok(!!code, 'الكود اتولد واتخزن (' + (code ? '٦ أرقام' : 'مفيش') + ')');
  msgsA.length = 0;
  wsA.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: '000000', cid: 'pw2', enc: 0 }));
  const wrong = await waitFor(msgsA, (m) => botMsg(m) && String(m.msg.text).trim() === 'الكود غلط', 8000);
  ok(!!wrong, 'الكود الغلط بيرد «الكود غلط»');
  ok(!msgsA.some((m) => m && m.type === 'bot_password_change'), 'الكود الغلط مابيفتحش شاشة التغيير');
  msgsA.length = 0;
  wsA.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: code, cid: 'pw3', enc: 0 }));
  const changeEv = await waitFor(msgsA, (m) => m && m.type === 'bot_password_change', 8000);
  ok(!!changeEv, 'الكود الصح بيفتح شاشة تغيير الباسورد في التطبيق');
  const okLine = await waitFor(msgsA, (m) => botMsg(m) && /شاشة تغيير الباسورد/.test(String(m.msg.text)), 4000);
  ok(!!okLine, 'والبوت بيقول إن الباسورد الجديد بيتكتب هناك مش في الشات');
  // الكود بيتستهلك: تاني مرة مابيشتغلش
  msgsA.length = 0;
  wsA.send(JSON.stringify({ type: 'message', to: 'wasla_bot', text: code, cid: 'pw4', enc: 0 }));
  await sleep(1200);
  ok(!msgsA.some((m) => m && m.type === 'bot_password_change'), 'نفس الكود مايتستخدمش تاني');

  // 13ج) ستوري والاسم الظاهر: بطاقة، وبعدين تنفيذ، وسجل.
  await api(A.cookie, 'POST', '/api/bot/link', { password: PASS, scopes: ['story.create', 'profile.name'] });
  const storyCard = await api(A.cookie, 'POST', '/api/bot/actions', { action: 'story.create', payload: { text: 'ستوري تجربة من المساعد' } });
  ok(storyCard.status === 201 && storyCard.data.proposal.action === 'story.create', 'بطاقة الستوري اتعملت (' + storyCard.status + ')');
  const storiesBefore = await api(A.cookie, 'GET', '/api/stories');
  ok(!JSON.stringify(storiesBefore.data).includes('ستوري تجربة من المساعد'), 'مفيش ستوري اتنشر قبل التأكيد');
  const storyRun = await api(A.cookie, 'POST', '/api/bot/actions/' + storyCard.data.proposal.id + '/run');
  ok(storyRun.status === 200 && storyRun.data.result.storyId, 'الستوري اتنشر بعد التأكيد (' + storyRun.status + ')');
  const storiesAfter = await api(A.cookie, 'GET', '/api/stories');
  ok(JSON.stringify(storiesAfter.data).includes('ستوري تجربة من المساعد'), 'الستوري ظاهر في الستوريز');

  const nameCard = await api(A.cookie, 'POST', '/api/bot/actions', { action: 'profile.name', payload: { name: 'اسم من المساعد' } });
  ok(nameCard.status === 201, 'بطاقة الاسم اتعملت (' + nameCard.status + ')');
  const meBefore = await api(A.cookie, 'GET', '/api/me');
  ok(meBefore.data.user.name !== 'اسم من المساعد', 'الاسم ماتغيرش قبل التأكيد');
  const nameRun = await api(A.cookie, 'POST', '/api/bot/actions/' + nameCard.data.proposal.id + '/run');
  ok(nameRun.status === 200, 'الاسم اتغير بعد التأكيد (' + nameRun.status + ')');
  const meAfter = await api(A.cookie, 'GET', '/api/me');
  ok(meAfter.data.user.name === 'اسم من المساعد', 'الاسم الجديد ظاهر في الحساب');
  const audit = await api(A.cookie, 'GET', '/api/bot/actions');
  ok(audit.data.actions.some((x) => /ستوري/.test(x.summary)) && audit.data.actions.some((x) => /الاسم/.test(x.summary)), 'السجل فيه الستوري والاسم');

  // 14) أمر مش مفهوم مايتحولش لإجراء.
  const bogus = await api(A.cookie, 'POST', '/api/bot/actions', { action: 'account.delete', payload: {} });
  ok(bogus.status === 400, 'إجراء برّه القايمة بيترفض (' + bogus.status + ')');
} catch (err) {
  console.log('FAIL ' + (err && err.message));
  failures++;
} finally {
  for (const ws of sockets) { try { ws.close(); } catch (e) { /* ignore */ } }
  if (server) { try { server.kill('SIGKILL'); } catch (e) { /* ignore */ } }
  try { fake.close(); } catch (e) { /* ignore */ }
}

console.log(failures ? `\n${failures} فشل` : '\nكل اختبارات ربط الحساب عدّت');
process.exit(failures ? 1 : 0);
