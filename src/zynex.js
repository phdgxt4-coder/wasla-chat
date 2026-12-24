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
const DEFAULT_CONTEXT = 'Wasla: تطبيق محادثة للمجموعات';
// مسار ZYNEX بياخد لحد ~٢٥ ثانية في أسوأ حالة، فالحد هنا ٣٥ عشان ما نقطعش رد كان جاي.
const REQUEST_TIMEOUT_MS = 35000;
const MAX_QUESTION_CHARS = 1200;
// آخر تبادلين من محادثة العضو نفسه بس، بيتبعتوا في حقل history (مسار ZYNEX بياخد لحد ٨).
// ذاكرة المحادثة الطويلة: لحد ١٢٠ دور، ٦٠٠ حرف للدور، والإجمالي تحت ٢٤ ألف حرف (عقد الراوتر).
const MAX_HISTORY_ITEMS = 120;
const MAX_HISTORY_TOTAL_CHARS = 24000;
const MAX_HISTORY_ITEM_CHARS = 600;
const MAX_OUTPUT_CHARS = 3000;
// صور: data URL كاملة (data:image/jpeg;base64,...)، ٤ صور كحد أقصى، وعرض ٧٦٨ بكسل.
const MAX_IMAGES = 4;

class ZynexError extends Error {
  constructor(code, httpStatus) {
    super(code);
    this.name = 'ZynexError';
    this.code = code;
    this.httpStatus = Number.isInteger(httpStatus) ? httpStatus : null;
  }
}

// السياق اللي بيتبعت في حقل history: آخر تبادلين من محادثة العضو نفسه بس،
// وبصيغة المسار: role = user/assistant و content نص. السؤال نفسه بيتبعت لوحده.
function buildHistory(contents) {
  const all = Array.isArray(contents) ? contents : [];
  let idx = all.length - 1;
  while (idx >= 0 && !(all[idx] && all[idx].role === 'user' && String(all[idx].text || '').trim())) idx--;
  const before = idx > 0 ? all.slice(0, idx) : [];
  const turns = before
    .filter((item) => item && (item.role === 'user' || item.role === 'model') && String(item.text || '').trim())
    .slice(-MAX_HISTORY_ITEMS)
    .map((item) => ({
      role: item.role === 'user' ? 'user' : 'assistant',
      content: String(item.text).trim().slice(0, MAX_HISTORY_ITEM_CHARS),
    }));
  // بنقص من الأقدم لحد ما الإجمالي ينزل تحت السقف، عشان الطلب مايتقبلش مرفوض.
  let total = turns.reduce((n, t) => n + t.content.length, 0);
  while (turns.length > 1 && total > MAX_HISTORY_TOTAL_CHARS) {
    total -= turns[0].content.length;
    turns.shift();
  }
  return turns;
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

  async generate(contents, options = {}) {
    const question = lastUserText(contents).slice(0, MAX_QUESTION_CHARS);
    const history = buildHistory(contents);
    // الصور بتروح كـ data URL كاملة: الراوتر مابيقدرش يجيب لينك من وصلة (مشفر ومحتاج تسجيل دخول).
    const images = Array.isArray(options.images)
      ? options.images
        .filter((x) => x && typeof x.data === 'string' && /^image\//.test(String(x.mime || '')))
        .slice(0, MAX_IMAGES)
        .map((x) => 'data:' + x.mime + ';base64,' + x.data)
      : [];
    // معرّف ثابت للمحادثة (عضو + بوت) عشان كاش مسار ZYNEX يبقى لكل محادثة لوحدها.
    const conv = String(options.conv || '').trim().slice(0, 64);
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
        // history — آخر تبادلين من محادثة العضو نفسه (q/question = رسالته الأخيرة بس، من غير حشو).
        body: JSON.stringify({ q: question, question, history, conv: conv || undefined, persona: this.persona, store: STORE_MEMBER_QUESTIONS, voice: this.voice, context: this.context, ...(images.length ? { images } : {}) }),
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

module.exports = { ZynexProvider, ZynexError, buildHistory, DEFAULT_URL, DEFAULT_PERSONA, DEFAULT_VOICE, DEFAULT_CONTEXT, STORE_MEMBER_QUESTIONS, MAX_QUESTION_CHARS, MAX_OUTPUT_CHARS, MAX_HISTORY_ITEMS, MAX_HISTORY_TOTAL_CHARS, MAX_IMAGES };
