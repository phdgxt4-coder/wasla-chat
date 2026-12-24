// مسار إجابة ZYNEX: طلب واحد بس، آخر رسالة من العضو، شخصية ماكس، ومفيش سر في Wasla.
// الفحص هنا بالـfetch المزيّف: مفيش أي طلب نت حقيقي.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ZynexProvider, ZynexError, buildHistory, DEFAULT_PERSONA, MAX_QUESTION_CHARS, MAX_OUTPUT_CHARS, MAX_HISTORY_ITEMS, MAX_HISTORY_TOTAL_CHARS } = require('../src/zynex');

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const json = (payload, status = 200) => ({ ok: status >= 200 && status < 300, status, async json() { return payload; } });
const contents = (...turns) => turns.map(([role, text]) => ({ role, text }));

// ١) الافتراضي: مسار ZYNEX، وشخصية ماكس، ومتاح من غير أي مفتاح.
const idle = new ZynexProvider({ fetchImpl: async () => { throw new Error('should not fetch'); } });
ok(idle.status().ready === true, 'المساعد متاح من غير أي مفتاح أو تفعيل Gemini');
ok(idle.status().persona === DEFAULT_PERSONA && DEFAULT_PERSONA === 'max', 'الشخصية الافتراضية ماكس');
ok(idle.timeoutMs >= 30000, 'مدة الانتظار ٣٠ ثانية على الأقل عشان مسار ZYNEX مايتقطعش (طلع ' + idle.timeoutMs + 'ms)');

// ٢) الطلب: POST JSON، رسالة العضو الأخيرة لوحدها في q، والتبادل اللي فات في history.
let seen = null;
const provider = new ZynexProvider({ url: 'https://zynex.test/api/answer', fetchImpl: async (url, init) => { seen = { url, init }; return json({ source: 'test', answer: '  أهلاً يا صاحبي  ' }); } });
const answer = await provider.generate(contents(['user', 'سؤال أقدم بكتير'], ['model', 'رد أقدم بكتير'], ['user', 'سؤال في النص'], ['model', 'رد في النص'], ['user', 'ايه الفرق بين آيفون 17 وآيفون 16؟'], ['model', 'آيفون 17 شاشته أكبر.'], ['user', 'ازيك']));
ok(answer === 'أهلاً يا صاحبي', 'الرد رجع مقتطع من المسافات');
ok(seen.url === 'https://zynex.test/api/answer', 'الطلب رايح على مسار الإجابة');
ok(seen.init.method === 'POST', 'الطلب POST');
const body = JSON.parse(seen.init.body);
ok(body.persona === 'max', 'الطلب بيبعت شخصية ماكس');
ok(body.q === 'ازيك' && body.question === 'ازيك', 'q = رسالة العضو الأخيرة بس، من غير أي حشو');
ok(!JSON.stringify(body.q).includes('السؤال الحالي'), 'مفيش سياق محشو جوه السؤال');
ok(Array.isArray(body.history) && body.history.length > 0, 'history بيتبعت كحقل لوحده');
ok(body.history.every((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'), 'history بصيغة role/content');
ok(body.history.some((m) => m.role === 'user' && m.content.includes('آيفون 17')) && body.history.some((m) => m.role === 'assistant'), 'التبادل اللي فات راح في history (سؤال متابع يبقى مفهوم)');
ok(body.history.length <= MAX_HISTORY_ITEMS, 'التاريخ محدود بعدد تبادلات (' + body.history.length + ' <= ' + MAX_HISTORY_ITEMS + ')');
ok(body.history.reduce((n, m) => n + m.content.length, 0) <= MAX_HISTORY_TOTAL_CHARS, 'التاريخ محدود بعدد الحروف كمان');
ok(body.store === false, 'store=false: رسايل الأعضاء مايتحفظوش كمعرفة عند ZYNEX');
ok(body.voice === 'helper', 'voice=helper: رد مساعد عادي مش باحث');
ok(typeof body.context === 'string' && body.context.includes('Wasla'), 'context: الموديل عارف إنه جوه وصلة (' + JSON.stringify(body.context) + ')');
ok(body.context.length < 200, 'context سطر واحد قصير مش فقرة');

// conv: معرّف المحادثة بيتبعت، وثابت لنفس المحادثة ومختلف لمحادثة تانية.
let seen2 = null;
const convProvider = new ZynexProvider({ url: 'https://zynex.test/api/answer', fetchImpl: async (url, init) => { seen2 = JSON.parse(init.body); return json({ answer: 'تم' }); } });
await convProvider.generate([{ role: 'user', text: 'ازيك' }], { conv: 'wasla-aaa' });
ok(seen2.conv === 'wasla-aaa', 'conv بيتبعت مع الطلب');
await convProvider.generate([{ role: 'user', text: 'ازيك' }], { conv: 'wasla-bbb' });
ok(seen2.conv === 'wasla-bbb', 'كل محادثة ليها conv مختلف');
await convProvider.generate([{ role: 'user', text: 'ازيك' }]);
ok(seen2.conv === undefined, 'من غير conv الطلب مابيكسرش');

// ٢ب) history من غير محادثة قبلها = فاضي، والسؤال بيتبعت لوحده.
ok(buildHistory([{ role: 'user', text: 'ازيك' }]).length === 0, 'أول رسالة: مفيش history');
ok(buildHistory([{ role: 'model', text: 'رد' }]).length === 0, 'من غير رسالة من العضو: مفيش history');
const longHist = buildHistory([
  { role: 'user', text: 'س'.repeat(900) }, { role: 'model', text: 'ر'.repeat(900) },
  { role: 'user', text: 'ص'.repeat(900) }, { role: 'model', text: 'ت'.repeat(900) },
  { role: 'user', text: 'سؤال جديد' },
]);
ok(longHist.length <= MAX_HISTORY_ITEMS, 'history محدود بأربع رسايل (تبادلين)');
ok(longHist.every((m) => m.content.length <= 600), 'كل رسالة في history في حدود ٦٠٠ حرف');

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
