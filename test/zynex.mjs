// مسار إجابة ZYNEX: طلب واحد بس، آخر رسالة من العضو، شخصية ماكس، ومفيش سر في Wasla.
// الفحص هنا بالـfetch المزيّف: مفيش أي طلب نت حقيقي.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ZynexProvider, ZynexError, DEFAULT_PERSONA, MAX_QUESTION_CHARS, MAX_OUTPUT_CHARS } = require('../src/zynex');

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const json = (payload, status = 200) => ({ ok: status >= 200 && status < 300, status, async json() { return payload; } });
const contents = (...turns) => turns.map(([role, text]) => ({ role, text }));

// ١) الافتراضي: مسار ZYNEX، وشخصية ماكس، ومتاح من غير أي مفتاح.
const idle = new ZynexProvider({ fetchImpl: async () => { throw new Error('should not fetch'); } });
ok(idle.status().ready === true, 'المساعد متاح من غير أي مفتاح أو تفعيل Gemini');
ok(idle.status().persona === DEFAULT_PERSONA && DEFAULT_PERSONA === 'max', 'الشخصية الافتراضية ماكس');
ok(idle.timeoutMs >= 30000, 'مدة الانتظار ٣٠ ثانية على الأقل عشان مسار ZYNEX مايتقطعش (طلع ' + idle.timeoutMs + 'ms)');

// ٢) الطلب: POST JSON، آخر رسالة من العضو بس، الشخصية ماكس.
let seen = null;
const provider = new ZynexProvider({ url: 'https://zynex.test/api/answer', fetchImpl: async (url, init) => { seen = { url, init }; return json({ source: 'test', answer: '  أهلاً يا صاحبي  ' }); } });
const answer = await provider.generate(contents(['user', 'سؤال قديم'], ['model', 'رد قديم'], ['user', 'ازيك']));
ok(answer === 'أهلاً يا صاحبي', 'الرد رجع مقتطع من المسافات');
ok(seen.url === 'https://zynex.test/api/answer', 'الطلب رايح على مسار الإجابة');
ok(seen.init.method === 'POST', 'الطلب POST');
const body = JSON.parse(seen.init.body);
ok(body.persona === 'max', 'الطلب بيبعت شخصية ماكس');
ok(body.question === 'ازيك', 'بيتبعت آخر رسالة من العضو بس (مش المحادثة كلها)');
ok(!JSON.stringify(body).includes('سؤال قديم'), 'مفيش تاريخ محادثة بيطلع من Wasla');
ok(body.store === false, 'store=false: رسايل الأعضاء مايتحفظوش كمعرفة عند ZYNEX');
ok(body.voice === 'helper', 'voice=helper: رد مساعد عادي مش باحث');
ok(typeof body.context === 'string' && body.context.includes('وصلة') && body.context.includes('ريلز'), 'context: الموديل عارف إنه جوه وصلة وإيه اللي التطبيق بيعمله');
ok(body.context.length < 200, 'context سطر واحد قصير مش فقرة');

// ٣) السقوف: السؤال ١٢٠٠ حرف والرد ٣٠٠٠ حرف.
seen = null;
const long = new ZynexProvider({ url: 'https://zynex.test/api/answer', fetchImpl: async (url, init) => { seen = { init }; return json({ answer: 'ط'.repeat(5000) }); } });
const longAnswer = await long.generate(contents(['user', 'س'.repeat(4000)]));
ok(JSON.parse(seen.init.body).question.length === MAX_QUESTION_CHARS, 'السؤال بيتقطع عند ١٢٠٠ حرف');
ok(longAnswer.length === MAX_OUTPUT_CHARS, 'الرد بيتقطع عند ٣٠٠٠ حرف');

// ٤) الفشل بيتسمى بكوده، ومش بيرمي تفاصيل للمستخدم.
const fail = async (impl) => {
  const p = new ZynexProvider({ url: 'https://zynex.test/api/answer', fetchImpl: impl });
  try { await p.generate(contents(['user', 'ازيك'])); return null; } catch (e) { return e; }
};
const e429 = await fail(async () => json({ error: 'busy' }, 429));
ok(e429 instanceof ZynexError && e429.code === 'quota_exhausted', '٤٢٩ = quota_exhausted');
const e500 = await fail(async () => json({ error: 'auth' }, 500));
ok(e500 instanceof ZynexError && e500.code === 'upstream_error', '٥٠٠ = upstream_error');
const e400 = await fail(async () => json({ error: 'question required' }, 400));
ok(e400 instanceof ZynexError && e400.code === 'request_rejected', '٤٠٠ = request_rejected');
const eEmpty = await fail(async () => json({}));
ok(eEmpty instanceof ZynexError && eEmpty.code === 'empty_answer', 'رد فاضي = empty_answer');
const eNet = await fail(async () => { throw new Error('offline'); });
ok(eNet instanceof ZynexError && eNet.code === 'network', 'الشبكة واقعة = network');
const eTimeout = await fail(async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; });
ok(eTimeout instanceof ZynexError && eTimeout.code === 'timeout', 'المدة خلصت = timeout');

// ٥) من غير رسالة من العضو مفيش طلب خارجي خالص.
let called = false;
const none = new ZynexProvider({ url: 'https://zynex.test/api/answer', fetchImpl: async () => { called = true; return json({ answer: 'x' }); } });
let eNone = null;
try { await none.generate(contents(['model', 'رد قديم'])); } catch (e) { eNone = e; }
ok(eNone && eNone.code === 'empty_question' && called === false, 'مفيش سؤال = مفيش طلب');

// ٦) مسار فاضي = مش جاهز، والسبب واضح.
const off = new ZynexProvider({ url: '', fetchImpl: async () => { throw new Error('should not fetch'); } });
ok(off.status().ready === false && off.status().code === 'missing_url', 'من غير مسار المساعد مش جاهز');

console.log(failures ? failures + ' FAILED' : 'ALL ZYNEX PROVIDER CHECKS PASSED');
if (failures) process.exit(1);
