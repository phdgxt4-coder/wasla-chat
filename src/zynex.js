'use strict';

// مسار إجابة ZYNEX (نظام الموديل بتاع المالك). طلب واحد، رد عربي واحد.
// مفيش أي مفتاح ليه هنا: الطرف التاني هو اللي بيتحقق من نفسه، وWasla بس بتبعت
// آخر رسالة كتبها العضو (مش المحادثة كلها) وبتحط سقف يومي صلب من عندها.
const DEFAULT_URL = 'https://thulathi-ai.vercel.app/api/answer';
const DEFAULT_PERSONA = 'max';           // ماكس
// المساعد مش باحث: ردود محادثة عادية، ومن غير ما أسئلة الأعضاء تتحفظ كـ«معرفة» عند ZYNEX.
const DEFAULT_VOICE = 'helper';
const STORE_MEMBER_QUESTIONS = false;
// سطر سياق واحد بيروح مع كل سؤال: المساعد عارف إنه جوه وصلة، مش بوت عام.
const DEFAULT_CONTEXT = 'إنت المساعد الرسمي جوه «وصلة»، تطبيق شات وسوشيال مصري: محادثات خاصة وجروبات، منشورات وستوريز وريلز، مكالمات صوت وفيديو، وألعاب، وتطبيق أندرويد.';
// مسار ZYNEX بياخد لحد ~٢٥ ثانية في أسوأ حالة، فالحد هنا ٣٥ عشان ما نقطعش رد كان جاي.
const REQUEST_TIMEOUT_MS = 35000;
const MAX_QUESTION_CHARS = 1200;
// آخر تبادلين من محادثة العضو نفسه بس، عشان سؤال متابع زي «طب الفرق بينهم؟» يوصل مفهوم.
const MAX_HISTORY_ITEMS = 4;        // ٢ تبادل = سؤالين وردّين
const MAX_HISTORY_ITEM_CHARS = 300;
const MAX_OUTPUT_CHARS = 3000;

class ZynexError extends Error {
  constructor(code, httpStatus) {
    super(code);
    this.name = 'ZynexError';
    this.code = code;
    this.httpStatus = Number.isInteger(httpStatus) ? httpStatus : null;
  }
}

// السؤال اللي بيتبعت: رسالة العضو الأخيرة، ومَعاها لو فيه محادثة قبلها آخر تبادلين
// كسياق (من نفس العضو بس). مسار ZYNEX لسه مابيقراش حقل تاريخ، فبنبعت السياق جوه السؤال نفسه.
function composeQuestion(contents) {
  const current = lastUserText(contents);
  if (!current) return '';
  const head = 'السؤال الحالي: ' + current;
  const HEADER = '\n\nسياق من المحادثة اللي فاتت (مش جزء من السؤال):\n';
  const all = Array.isArray(contents) ? contents : [];
  let idx = all.length - 1;
  while (idx >= 0 && !(all[idx] && all[idx].role === 'user' && String(all[idx].text || '').trim())) idx--;
  const before = idx > 0 ? all.slice(0, idx) : [];
  // الأحدث له الأولوية: بناخد آخر العناصر، ولو المساحة ضاقت بنشيل الأقدم مش الأحدث.
  const items = before
    .filter((item) => item && (item.role === 'user' || item.role === 'model') && String(item.text || '').trim())
    .slice(-MAX_HISTORY_ITEMS)
    .map((item) => (item.role === 'user' ? 'العضو: ' : 'المساعد: ') + String(item.text).trim().slice(0, MAX_HISTORY_ITEM_CHARS));
  // من غير محادثة قبلها، السؤال بيتبعت لوحده زي ما هو.
  if (!items.length) return current.slice(0, MAX_QUESTION_CHARS);
  if (head.length + HEADER.length >= MAX_QUESTION_CHARS) return head.slice(0, MAX_QUESTION_CHARS);
  while (items.length > 1 && (head + HEADER + items.join('\n')).length > MAX_QUESTION_CHARS) items.shift();
  let block = items.join('\n');
  const room = MAX_QUESTION_CHARS - head.length - HEADER.length;
  if (block.length > room) block = block.slice(block.length - Math.max(0, room));
  return block ? head + HEADER + block : head.slice(0, MAX_QUESTION_CHARS);
}

// آخر رسالة من العضو في سياق المحادثة اللي اتبنى من قاعدة البيانات.
function lastUserText(contents) {
  if (!Array.isArray(contents)) return '';
  for (let i = contents.length - 1; i >= 0; i--) {
    const item = contents[i];
    if (item && item.role === 'user' && typeof item.text === 'string' && item.text.trim()) return item.text.trim();
  }
  return '';
}

class ZynexProvider {
  constructor(options = {}) {
    const url = options.url != null ? options.url : (process.env.ZYNEX_ANSWER_URL || DEFAULT_URL);
    this.url = String(url || '').trim();
    this.persona = String(options.persona || process.env.ZYNEX_PERSONA || DEFAULT_PERSONA).trim() || DEFAULT_PERSONA;
    this.voice = String(options.voice || process.env.ZYNEX_VOICE || DEFAULT_VOICE).trim() || DEFAULT_VOICE;
    this.context = String(options.context || process.env.ZYNEX_CONTEXT || DEFAULT_CONTEXT).trim();
    this.fetchImpl = options.fetchImpl || ((...args) => fetch(...args));
    const ms = Number(options.timeoutMs || process.env.ZYNEX_TIMEOUT_MS);
    this.timeoutMs = Number.isFinite(ms) && ms > 0 ? Math.min(60000, Math.max(5000, ms)) : REQUEST_TIMEOUT_MS;
    this.last = null;
  }

  // مفيش سر هنا، فالحالة ممكن تتعرض زي ما هي: متاح/مش متاح + الشخصية.
  status() {
    return { ready: !!this.url, code: this.url ? 'ready' : 'missing_url', persona: this.persona, voice: this.voice, store: STORE_MEMBER_QUESTIONS, context: !!this.context };
  }

  async generate(contents) {
    const question = composeQuestion(contents).slice(0, MAX_QUESTION_CHARS);
    if (!question) throw new ZynexError('empty_question');
    if (!this.url) throw new ZynexError('missing_url');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let response;
    try {
      response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': 'Wasla-Assistant/1.0' },
        // store:false — رسايل الأعضاء مايتحفظوش كمعرفة عند ZYNEX. voice:helper — رد مساعد عادي مش باحث بمصادر.
        // context — سطر واحد بيقول للموديل إنه مساعد جوه وصلة.
        body: JSON.stringify({ question, persona: this.persona, store: STORE_MEMBER_QUESTIONS, voice: this.voice, context: this.context }),
        signal: controller.signal,
      });
    } catch (err) {
      const code = err && err.name === 'AbortError' ? 'timeout' : 'network';
      this.last = { code, at: Date.now() };
      throw new ZynexError(code);
    } finally {
      clearTimeout(timer);
    }
    let payload = null;
    try { payload = await response.json(); } catch (e) { payload = null; }
    if (!response.ok) {
      const code = response.status === 429 ? 'quota_exhausted' : (response.status >= 500 ? 'upstream_error' : 'request_rejected');
      this.last = { code, status: response.status, at: Date.now() };
      throw new ZynexError(code, response.status);
    }
    const answer = String((payload && payload.answer) || '').trim();
    if (!answer) {
      this.last = { code: 'empty_answer', status: response.status, at: Date.now() };
      throw new ZynexError('empty_answer', response.status);
    }
    this.last = { code: 'ready', status: response.status, at: Date.now() };
    return answer.slice(0, MAX_OUTPUT_CHARS);
  }
}

module.exports = { ZynexProvider, ZynexError, composeQuestion, DEFAULT_URL, DEFAULT_PERSONA, DEFAULT_VOICE, DEFAULT_CONTEXT, STORE_MEMBER_QUESTIONS, MAX_QUESTION_CHARS, MAX_OUTPUT_CHARS, MAX_HISTORY_ITEMS };
