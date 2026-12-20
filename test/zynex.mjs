// مسار إجابة ZYNEX: طلب واحد بس، آخر رسالة من العضو، شخصية ماكس، ومفيش سر في Wasla.
// الفحص هنا بالـfetch المزيّف: مفيش أي طلب نت حقيقي.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ZynexProvider, ZynexError, composeQuestion, DEFAULT_PERSONA, MAX_QUESTION_CHARS, MAX_OUTPUT_CHARS } = require('../src/zynex');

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
const answer = await provider.generate(contents(['user', 'سؤال أقدم بكتير'], ['model', 'رد أقدم بكتير'], ['user', 'سؤال أوسط'], ['model', 'رد أوسط'], ['user', 'سؤال قديم'], ['model', 'رد قديم'], ['user', 'ازيك']));
ok(answer === 'أهلاً يا صاحبي', 'الرد رجع مقتطع من المسافات');
ok(seen.url === 'https://zynex.test/api/answer', 'الطلب رايح على مسار الإجابة');
ok(seen.init.method === 'POST', 'الطلب POST');
const body = JSON.parse(seen.init.body);
ok(body.persona === 'max', 'الطلب بيبعت شخصية ماكس');
ok(body.question.startsWith('السؤال الحالي: ازيك'), 'رسالة العضو الأخيرة هي السؤال، ومَعاها سياق قصير');
ok(body.question.includes('سؤال قديم'), 'التبادل اللي فات راح معاه كسياق (سؤال متابع يبقى مفهوم)');
ok(!body.question.includes('سؤال أقدم بكتير'), 'مفيش أكتر من آخر تبادلين بيطلعوا من Wasla');
ok(body.store === false, 'store=false: رسايل الأعضاء مايتحفظوش كمعرفة عند ZYNEX');
ok(body.voice === 'helper', 'voice=helper: رد مساعد عادي مش باحث');
ok(typeof body.context === 'string' && body.context.includes('وصلة') && body.context.includes('ريلز'), 'context: الموديل عارف إنه جوه وصلة وإيه اللي التطبيق بيعمله');
ok(body.context.length < 200, 'context سطر واحد قصير مش فقرة');

// ٢ب) المتابعة: آخر تبادلين من محادثة نفس العضو بيتبعتوا كسياق جوه السؤال.
const followUp = composeQuestion([
  ['user', 'ايه الفرق بين آيفون 17 وآيفون 16؟'],
  ['model', 'آيفون 17 شاشته أكبر وكاميرته 48 ميجا، وآيفون 16 كاميرته 12 ميجا.'],
  ['user', 'طب الفرق بينهم؟'],
].map(([role, text]) => ({ role, text })));
ok(followUp.includes('طب الفرق بينهم؟'), 'سؤال المتابعة نفسه موجود زي ما هو');
ok(followUp.includes('آيفون 17') && followUp.includes('العضو:'), 'التبادل اللي فات راح معاه كسياق');
ok(followUp.length <= MAX_QUESTION_CHARS, 'الطلب كله لسه في حدود ١٢٠٠ حرف');
const noHistory = composeQuestion([{ role: 'user', text: 'ازيك' }]);
ok(noHistory === 'ازيك', 'من غير محادثة قبلها السؤال بيتبعت لوحده زي ما هو');
const longHistory = composeQuestion([
  { role: 'user', text: 'س'.repeat(400) }, { role: 'model', text: 'ر'.repeat(400) },
  { role: 'user', text: 'ص'.repeat(400) }, { role: 'model', text: 'ت'.repeat(400) },
  { role: 'user', text: 'سؤال جديد' },
]);
ok(longHistory.length <= MAX_QUESTION_CHARS, 'سياق طويل بيتقص عند ١٢٠٠ حرف');
ok(longHistory.includes('سؤال جديد'), 'القص بيقص من السياق مش من السؤال');
// الأحدث له الأولوية: تبادل قديم طويل + تبادل حديث لازم يفضل هو اللي بيوصل.
const recent = composeQuestion([
  { role: 'user', text: 'سؤال قديم ' + 'ق'.repeat(290) },
  { role: 'model', text: 'رد قديم ' + 'ر'.repeat(290) },
  { role: 'user', text: 'ايه الفرق بين آيفون 17 وآيفون 16؟ ' + 'ط'.repeat(270) },
  { role: 'model', text: 'آيفون 17 شاشته أكبر. ' + 'ح'.repeat(280) },
  { role: 'user', text: 'طب الفرق بينهم؟' },
]);
ok(recent.includes('آيفون 17'), 'أحدث تبادل بيوصل مع السؤال المتابع');
ok(!recent.includes('سؤال قديم'), 'التبادل الأقدم بيتشال الأول لما المساحة تضيق');
ok(recent.length <= MAX_QUESTION_CHARS, 'وبرضه في حدود ١٢٠٠ حرف');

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
