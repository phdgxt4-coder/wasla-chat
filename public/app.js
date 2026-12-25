'use strict';
// وصلة: الواجهة. JavaScript عادي من غير فريم ورك، ومفيش سكريبت inline (الـ CSP بيسمح بالملف ده بس).
// الشات الخاص متشفر من المتصفح: مفاتيح ECDH P-256، والرسايل والفويس AES-GCM.
// المفتاح الخاص بيتلف بمفتاح PBKDF2 من الباسورد وله salt لوحده، ومختلف عن الهاش اللي بيتخزن للدخول.
// بعض أفكار الحركة والستايل مأخوذة من Moments (guanmo-ai, MIT) واتكتبت من جديد هنا.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const ERR = {
  bad_username: 'اسم المستخدم لازم يكون حروف إنجليزي صغيرة أو أرقام أو _ (من 3 لـ 20)',
  bad_password: 'الباسورد لازم يكون 8 حروف على الأقل، فيه حروف وأرقام',
  username_taken: 'الاسم ده متاخد، جرب اسم تاني',
  invalid_credentials: 'الاسم أو الباسورد مش صح',
  too_many: 'محاولات كتير، استنى شوية وجرب تاني',
  not_signed_in: 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
  csrf_rejected: 'تعذر التحقق من مصدر الطلب. حدّث الصفحة وحاول مجددًا.',
  not_found: 'مش لاقيين الحاجة دي',
  user_not_found: 'مش لاقيين الشخص ده',
  not_contact: 'الشخص ده مش في جهات اتصالك',
  bad_text: 'الكلام فاضي أو مش مقبول',
  bad_name: 'اكتب اسمك (حرفين على الأقل، وبحد أقصى 30 حرف)',
  bad_voice: 'الرسالة الصوتية مش جاهزة، سجلها تاني',
  bad_keys: 'مفاتيح الشات مش صح، جرب تاني',
  keys_exist: 'مفاتيح الشات موجودة بالفعل',
  too_large: 'الملف كبير أوي',
  too_many_files: 'وصلت لحد الملفات في المدة دي. استنى شوية وجرب تاني.',
  too_many_bytes: 'وصلت لحجم الرفع المسموح في المدة دي. استنى شوية وجرب تاني.',
  too_many_parts: 'الرفع كتير في الوقت ده. استنى شوية وجرب تاني.',
  empty_file: 'الملف فاضي',
  not_image: 'لازم تختار صورة (JPG أو PNG أو GIF أو WEBP)',
  bad_email: 'الإيميل مش مكتوب صح. اكتبه كامل زي name@gmail.com',
  bad_phone: 'رقم الهاتف مش مكتوب صح. اكتبه أرقام بس، أو سيبه فاضي.',
  email_taken: 'الإيميل ده مربوط بحساب تاني. جرّب إيميل تاني.',
  email_unverified: 'لازم تأكد إيميلك الأول',
  mail_failed: 'الكود ما اتبعتش. جرّب تاني بعد شوية.',
  mail_unavailable: 'إرسال الإيميلات واقف دلوقتي، فمش هنقدر نبعتلك كود. جرّب بعد شوية.',
  wrong_password: 'الباسورد مش صح',
  locked: 'الحساب مقفول مؤقتًا، جرب بعد شوية',
  story_limit: 'وصلت لحد القصص المسموح، جرب بعد شوية',
  bad_video: 'الفيديو مش مقبول، جرب فيديو تاني',
  bad_audio: 'التسجيل الصوتي مش مقبول، سجله تاني',
  bad_duration: 'مدة التسجيل غير مقبولة، جرب تسجيل أقصر',
  upload_not_found: 'الملف مش موجود، ارفعه تاني',
  not_editable: 'مش مسموح تعدّل ده',
  bad_token: 'اللينك مش صح أو انتهت صلاحيته',
  deleted: 'المحتوى ده اتحذف',
  taken: 'الاسم ده متاخد، جرب اسم تاني',
  bad_size: 'حجم الملف غير مناسب',
  empty: 'مفيش محتوى',
  bad_value: 'القيمة دي مش مقبولة',
  bad_request: 'الطلب مش مكتمل، جرب تاني',
  bad_recovery_key: 'مفتاح الاسترجاع مش صح أو الحساب مالوش مفتاح',
  use_device_recovery: 'حدّث الصفحة وجرب تاني',
  bot_consent_required: 'لازم توافق الأول على إرسال رسائلك إلى خدمة ZYNEX بتاعتنا عشان ترد عليك.',
  bot_message_too_long: 'رسالة البوت لازم تكون ١٢٠٠ حرف أو أقل.',
  bot_rate_limited: 'وصلت للحد المؤقت لاستخدام البوت، جرّب بعد شوية.',
  bot_unavailable: 'مساعد وصلة مش متاح حاليًا.',
  bad_password: 'كلمة السر مش صح.',
  no_scopes: 'اختار إذن واحد على الأقل.',
  scope_missing: 'الإذن ده مش مفتوح للمساعد. افتح «حسابي مع المساعد» واسمح بيه.',
  not_pending: 'الطلب ده اتحسم خلاص.',
  expired: 'الطلب ده انتهت صلاحيته، اطلبه تاني.',
  bad_action: 'الطلب مش مفهوم.',
  not_yours: 'الحاجة دي مش بتاعتك.',
  storage_full: 'المساحة عندنا مليانة دلوقتي، جرب بعد شوية',
  storage_quota: 'مساحة الرفع بتاعت حسابك خلصت. امسح بوستات أو صور قديمة وجرب تاني',
  upload_quota: 'عندك رفع شغال بالفعل، استنى لما يخلص',
  uploads_busy: 'فيه رفع كتير دلوقتي، جرب بعد دقيقة',
  token_in_use: 'الإشعارات على الجهاز ده متربطة بحساب تاني لسه داخل',
  history_off: 'السجل مقفول في الجروب ده',
  bad_json: 'حصل خطأ في الطلب، جرب تاني',
  admin_only: 'الإجراء ده للإدارة بس',
  music_admin_only: 'الإجراء ده للإدارة بس',
  email_taken: 'الإيميل ده متربط بحساب تاني. لو هو حسابك القديم، ادخل بيه وامسحه من هناك أو اربط إيميل تاني.',
  mail_failed: 'الإيميل مش راضي يتبعت من عندنا دلوقتي (المشكلة عندنا مش في عنوانك). جرّب تاني بعد دقيقة.',
  bad_code: 'الكود مش صح',
  code_expired: 'الكود خلص، اطلب كود جديد',
  server_error: 'حصلت مشكلة في السيرفر، جرب تاني',
  blocked: 'الحظر مانع الإجراء ده',
  not_yours: 'ده مش بتاعك',
  bad_target: 'مينفعش تعمل كده على حسابك',
  user_not_found: 'الحساب ده مش موجود',
};
const errText = e => (e && e.data && e.data.error === 'greeting_required') ? ''  : (e && e.network) ? 'مفيش اتصال بالإنترنت' : (ERR[e && e.data && e.data.error] || ERR.server_error);
// أخطاء الإيميل محتاجة تفصيل أكتر: عنوان غلط ≠ إرسال واقع ≠ محاولات كتير.
// أشهر غلطات الدومين بتتصلح قبل ما نطلب من السيرفر يبعت أصلًا.
const MAIL_TYPOS = { 'gmial.com':'gmail.com','gmai.com':'gmail.com','gamil.com':'gmail.com','gmaill.com':'gmail.com','gmail.con':'gmail.com','gmail.co':'gmail.com','gmail.cm':'gmail.com','hotmial.com':'hotmail.com','hotmai.com':'hotmail.com','outlok.com':'outlook.com','outlook.con':'outlook.com','yaho.com':'yahoo.com','yahoo.con':'yahoo.com','iclod.com':'icloud.com','iclould.com':'icloud.com' };
function mailTypo(email) {
  const m = String(email || '').trim().toLowerCase().match(/^[^@\s]+@([^@\s]+)$/);
  if (!m) return '';
  const fix = MAIL_TYPOS[m[1]];
  return fix ? String(email).trim().replace(/@[^@\s]+$/, '@' + fix) : '';
}
function mailErrText(e) {
  const d = (e && e.data) || {};
  if (d.error === 'email_undeliverable') return 'الإيميل ده مش هيوصل عليه رسايل. اتأكد من العنوان وجرب تاني.';
  if (d.error === 'too_many') {
    const sec = Number(d.retryAfterSec || d.retry_after || 60) || 60, min = Math.max(1, Math.ceil(sec / 60));
    return 'حاولت كتير. استنى ' + min + ' دقيقة وجرب تاني.';
  }
  return errText(e);
}

// ---------- helpers ----------
/* @username بيتعرض كوحدة LTR جوه أي سطر عربي، فال@ مكانه ما يتلخبطش */
function atUser(u){ return '\u2066@' + u + '\u2069'; }
/* أرقام قصيرة بالعربي: أقل من ألف زي ما هي، وبعد كده ١٢.٤ ألف و١.٢ مليون */
const AR_DIGITS = ['\u0660','\u0661','\u0662','\u0663','\u0664','\u0665','\u0666','\u0667','\u0668','\u0669'];
function arNum(v){ return String(v).replace(/\d/g, d => AR_DIGITS[+d]); }
function fmtCount(n){
  n = Number(n) || 0;
  // أرقام لاتينية: الصفر العربي (٠) بيبان كنقطة صغيرة في الكروت، وصاحب المشروع عايز الرقم يبان.
  if (n < 1000) return String(Math.round(n));
  const short = v => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toString().replace(/\.0$/, '');
  if (n < 1000000) return short(n / 1000) + ' ألف';
  return short(n / 1000000) + ' مليون';
}
function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'rich') window.WaslaLinks.set(n, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of [].concat(kids)) if (c !== null && c !== undefined) n.append(c);
  return n;
}
const b64 = bytes => { const u = new Uint8Array(bytes); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const concat = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('') + Date.now().toString(36);
const initial = name => {
  const s = String(name || '').trim();
  if (!s) return '?';
  // الحرف الأول بالمعنى اللي بيشوفه المستخدم: الإيموجي حرف واحد، مش نص رمز منه.
  let first = s.charAt(0);
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter('ar', { granularity: 'grapheme' }).segment(s);
      first = seg[Symbol.iterator]().next().value.segment;
    } else { first = Array.from(s)[0]; }
  } catch (e) { first = Array.from(s)[0]; }
  return first.toUpperCase() || '?';
};
const dateLocale = () => (window.WaslaLang ? window.WaslaLang.tag() : 'ar-EG');
const fmtTime = ts => new Date(ts).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
const fmtDay = ts => new Date(ts).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
// فاصل اليوم زي الشاشات: النهاردة / امبارح / اسم اليوم / التاريخ.
function dayLabel(ts) {
  const d = new Date(ts), now = new Date(), one = 86400000;
  const dd = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const tn = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (dd === tn) return 'النهاردة';
  if (dd === tn - one) return 'امبارح';
  if (dd > tn - 7 * one) return d.toLocaleDateString(dateLocale(), { weekday: 'long' });
  return fmtDay(ts);
}
const fmtDur = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const enc_ = new TextEncoder(), dec_ = new TextDecoder();
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const VOICE_MAX_BYTES = 300 * 1024;   // the server takes up to 400 KB per voice note
const VOICE_MAX_SEC = 60;

let toastTimer = null;
function hideToast() {
  const t = $('#toast');
  if (t) t.classList.remove('show');
  clearTimeout(toastTimer);
}
function toast(msg) {
  if (!msg) return;
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

// رسالة خطأ في شاشة الدخول: تظهر جوه الكارت وبرضه في التوست، والكيبورد بيتقفل والكارت بيتظبط في الشاشة،
// عشان الرسالة متطلعش تحت الكيبورد ويبان إن مفيش حاجة حصلت.
function authErr(msg) {
  const err = $('#aErr');
  if (err) { err.textContent = msg; err.classList.remove('flash'); void err.offsetWidth; err.classList.add('flash'); }
  const card = document.querySelector('#auth .auth-card') || document.querySelector('#unlock .auth-card');
  if (card) { try { card.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); } catch (_) { card.scrollIntoView(); } }
  toast(msg);
  return msg;
}
function setVh() {
  const vv = window.visualViewport;
  document.documentElement.style.setProperty('--vh', (vv ? vv.height : innerHeight) + 'px');
  document.documentElement.style.setProperty('--vvt', (vv ? Math.round(vv.offsetTop) : 0) + 'px');
}

const THEME_STORAGE_KEY = 'wasla-theme';
const THEMES = {
  light: { label: 'فاتح', color: '#F2F7F6', scheme: 'light' },
  dark: { label: 'داكن', color: '#0A1112', scheme: 'dark' },
  gold: { label: 'ذهبي', color: '#0D0B07', scheme: 'dark' },
  ocean: { label: 'محيط', color: '#08111F', scheme: 'dark' },
  emerald: { label: 'زمرد', color: '#07120D', scheme: 'dark' },
  rose: { label: 'ورد', color: '#140A10', scheme: 'dark' }
};
function applyTheme(theme, persist = true) {
  const selected = THEMES[theme] ? theme : 'dark';
  const spec = THEMES[selected];
  document.documentElement.dataset.theme = selected;
  document.documentElement.dataset.scheme = spec.scheme;
  document.documentElement.style.colorScheme = spec.scheme;
  const themeMeta = $('meta[name="theme-color"]');
  const schemeMeta = $('meta[name="color-scheme"]');
  if (themeMeta) themeMeta.content = spec.color;
  if (schemeMeta) schemeMeta.content = spec.scheme;
  const current = $('#themeCurrent');
  if (current) current.textContent = spec.label;
  for (const button of $$('[data-theme-choice]')) {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === selected));
  }
  if (persist) {
    try { localStorage.setItem(THEME_STORAGE_KEY, selected); } catch (e) { /* private browsing may block storage */ }
  }
}

// Sync a container's children with a list, keeping nodes whose signature did not change
// (so voice players, open comment boxes and scroll positions survive new data).
function syncList(box, items, keyFn, sigFn, build) {
  const have = new Map();
  for (const n of box.children) have.set(n.dataset.key, n);
  let ref = box.firstElementChild;
  for (const it of items) {
    const k = keyFn(it), sig = sigFn(it);
    const n = have.get(k);
    have.delete(k);
    if (n && n.dataset.sig === sig) {
      if (n === ref) ref = ref.nextElementSibling; else box.insertBefore(n, ref);
    } else {
      const nn = build(it);
      nn.dataset.key = k; nn.dataset.sig = sig;
      if (n && n === ref) ref = ref.nextElementSibling;
      box.insertBefore(nn, ref);
      if (n) n.remove();
    }
  }
  for (const n of have.values()) n.remove();
}

// ---------- API ----------
// مفيش طلب بيعلّق: كل طلب ليه مهلة (20 ثانية للعادي، دقيقتين للملفات)، وبعدها بيرجع خطأ شبكة
// فالرسالة بتبان «ما اتبعتتش» وتقدر تبعتها تاني بدل ما تفضل بتلف.
async function api(method, url, body, opts) {
  const init = { method, credentials: 'same-origin', headers: {} };
  const isFile = body instanceof Blob || body instanceof Uint8Array;
  if (isFile) { init.body = body; init.headers['Content-Type'] = 'application/octet-stream'; }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  const big = isFile || (typeof init.body === 'string' && init.body.length > 100000);
  const ms = (opts && opts.timeout) || (big ? 120000 : 20000);
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  if (ctl) init.signal = ctl.signal;
  const timer = ctl ? setTimeout(() => ctl.abort(), ms) : 0;
  let r;
  try { r = await fetch(url, init); } catch (e) { clearTimeout(timer); const err = new Error('network'); err.network = true; err.timeout = !!(ctl && ctl.signal.aborted); throw err; }
  let data = null;
  try { data = await r.json(); } catch (e) { /* no body */ }
  clearTimeout(timer);
  if (!r.ok) { const err = new Error('http ' + r.status); err.status = r.status; err.data = data; throw err; }
  return data;
}

function uploadRaw(url, blob, onProgress, signal, method, headers) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method || 'POST', url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
    if (headers) for (const k in headers) { try { xhr.setRequestHeader(k, headers[k]); } catch (_) { /* هيدر مرفوض */ } }
    const abort = () => xhr.abort();
    if (signal) {
      if (signal.aborted) return reject(Object.assign(new Error('aborted'), { aborted: true }));
      signal.addEventListener('abort', abort, { once: true });
    }
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(Object.assign(new Error('network'), { network: true }));
    xhr.onabort = () => reject(Object.assign(new Error('aborted'), { aborted: true }));
    xhr.onload = () => {
      let data = null; try { data = JSON.parse(xhr.responseText || 'null'); } catch (_) { /* no json */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else { const e = new Error('http ' + xhr.status); e.status = xhr.status; e.data = data; reject(e); }
    };
    xhr.send(blob);
  });
}

// الملفات الكبيرة: بتتقسم أجزاء 2 ميجا، كل جزء بيتعاد لوحده لو النت قطع، وبعدين بننشر بنفس المسار.
// السيرفر بيعرف الأجزاء اللي وصلت، فلو الصفحة اتقفلت في النص الرفع بيكمّل من آخر جزء بدل ما يبدأ من الأول.
async function uploadChunked(url, blob, onProgress, signal) {
  const init = await api('POST', '/api/uploads/init', { size: blob.size, mime: blob.type || 'video/mp4' });
  const id = init.id;
  const chunk = init.chunk || 2 * 1024 * 1024;
  const have = new Set(init.have || []);
  let sent = 0;
  have.forEach(n => { sent += Math.min(chunk, blob.size - n * chunk); });
  if (onProgress) onProgress(Math.min(99, Math.round((sent / blob.size) * 100)));
  const total = Math.ceil(blob.size / chunk);
  for (let n = 0; n < total; n++) {
    if (have.has(n)) continue;
    if (signal && signal.aborted) throw Object.assign(new Error('aborted'), { aborted: true });
    const part = blob.slice(n * chunk, Math.min(blob.size, (n + 1) * chunk));
    let tries = 0;
    for (;;) {
      try { await uploadRaw('/api/uploads/' + id + '/' + n, part, null, signal, 'PUT'); break; }
      catch (e) {
        if ((e && e.aborted) || (signal && signal.aborted)) throw Object.assign(new Error('aborted'), { aborted: true });
        if (++tries >= 4) throw e;
        await new Promise(r => setTimeout(r, 500 * tries));
      }
    }
    sent += part.size;
    if (onProgress) onProgress(Math.min(99, Math.round((sent / blob.size) * 100)));
  }
  const r = await api('POST', url + (url.indexOf('?') >= 0 ? '&' : '?') + 'upload=' + encodeURIComponent(id));
  if (onProgress) onProgress(100);
  return r;
}
// اللي أكبر من 6 ميجا بيمشي بالقطع، والصغير بيمشي زي الأول في جسم واحد.
function uploadSmart(url, blob, onProgress, signal) {
  return blob.size > 6 * 1024 * 1024 ? uploadChunked(url, blob, onProgress, signal) : uploadRaw(url, blob, onProgress, signal);
}

// ---------- end-to-end encryption (Web Crypto) ----------
// The password wrapping lives in keywrap.js (WaslaWrap), shared with the tests.

// New key pair. Returns the locked (non-extractable) private key, the public key JWK and the wrapped blob.
async function makeKeys(password) {
  const pair = await crypto.subtle.generateKey(ECDH, true, ['deriveKey', 'deriveBits']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const pubJwk = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wk = await WaslaWrap.wrapKey(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wk, pkcs8));
  const priv = await crypto.subtle.importKey('pkcs8', pkcs8, ECDH, false, ['deriveKey', 'deriveBits']);
  pkcs8.fill(0);
  return { priv, pubJwk, wrapped: { v: 1, it: WaslaWrap.iterations, salt: b64(salt), iv: b64(iv), ct: b64(ct) } };
}

// Unwraps the private key with the password. A wrong password fails here (AES-GCM check).
async function unlockKey(password, wrapped) {
  const pkcs8 = await WaslaWrap.unwrapBytes(password, wrapped);
  const priv = await crypto.subtle.importKey('pkcs8', pkcs8, ECDH, false, ['deriveKey', 'deriveBits']);
  pkcs8.fill(0);
  return priv;
}

// The locked private key is kept in IndexedDB so a reload does not ask for the password again.
const idb = {
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('wasla-keys', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('k');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const tx = db.transaction('k', mode);
      const req = fn(tx.objectStore('k'));
      tx.oncomplete = () => { db.close(); res(req ? req.result : undefined); };
      tx.onerror = () => { db.close(); rej(tx.error); };
    });
  },
  get: key => idb.run('readonly', s => s.get(key)),
  put: (key, val) => idb.run('readwrite', s => s.put(val, key)),
  del: key => idb.run('readwrite', s => s.delete(key)),
};

const chatRecovery = window.WaslaChatRecovery;
const S = {
  me: null, meKeys: null, timers: new Map(), ctx: null, priv: null, contacts: [], contactInfo: new Map(),
  chat: null, msgs: new Map(), win: new Map(), loaded: new Set(), byId: new Map(), peerPub: new Map(), shared: new Map(),
  pinnedByPeer: new Map(), pinnedMsgByPeer: new Map(),
  call: null, ackTimers: new Map(), typingUntil: 0, typingFrom: null, typingActive: false, typingStopTimer: null, lastTypingSent: 0, ws: null, wsRetry: 0, wsTimer: null, wsReconnectTimer: null, queue: [], connection: 'offline', historyBusy: new Set(), readBusy: new Set(), readAgain: new Set(), noMore: new Set(), chatOpenedAt: 0,
  feed: [], feedMore: true, feedBusy: false, feedLoaded: false, feedScope: 'all', feedSeq: 0, chatFilter: 'all', openComments: new Set(), profileUser: null, tab: 'chat',
  storyGroups: [], storyTimer: null, storyUi: null, mode: 'login', resetStep: 1, recording: false, pendingDelete: false, botState: null, botLink: null,
  // الإيميل: هل الحساب محتاج تأكيد، والموعد النهائي لربطه (من السيرفر)، والعنوان اللي الكود اتبعت عليه.
  verifyRequired: false, mailDeadline: null, mailEmail: null,
};

async function sharedKey(peer) {
  if (S.shared.has(peer)) return S.shared.get(peer);
  let jwk = S.peerPub.get(peer);
  if (!jwk) {
    const r = await api('GET', '/api/keys/' + encodeURIComponent(peer));
    if (!r.publicKey) throw Object.assign(new Error('nokey'), { nokey: true });
    jwk = r.publicKey;
    S.peerPub.set(peer, jwk);
  }
  const pub = await crypto.subtle.importKey('jwk', jwk, ECDH, false, []);
  const k = await crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, S.priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  S.shared.set(peer, k);
  return k;
}
async function seal(peer, obj) {
  const k = await sharedKey(peer);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, enc_.encode(JSON.stringify(obj))));
  return b64(concat(iv, ct));
}
async function openSealed(peer, text) {
  const k = await sharedKey(peer);
  const raw = unb64(text);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, k, raw.slice(12));
  return JSON.parse(dec_.decode(pt));
}
async function ensureDec(m) {
  if (m.dec) return;
  // ملف للبوت: الحمولة نص عادي (مفيش تشفير)، فيها الاسم والمقاس وقايمة الأجزاء والمفتاح.
  if (!m.enc && m.kind === 'file') {
    try { m.dec = JSON.parse(m.text || '{}'); if (!m.dec.f) throw new Error('no f'); return; }
    catch (e) { m.dec = { t: m.text || '' }; return; }
  }
  if (!m.enc) { m.dec = { t: m.text || '' }; return; }
  const peer = m.from === S.me ? m.to : m.from;
  try { m.dec = await openSealed(peer, m.text); }
  catch (e) { m.dec = { t: 'الرسالة دي مش مفتوحة على الجهاز ده' }; m.failed = true; }
}

// ---------- sign-in, sign-up, keys ----------
function showOnly(id) {
  for (const s of $$('.screen')) s.classList.toggle('hidden', s.id !== id);
}

function setMode(mode) {
  S.mode = mode;
  const authEl = $('#auth'); if (authEl) authEl.dataset.mode = mode;
  const sl = $('#segLogin'), ss = $('#segSignup');
  if (sl && ss) { sl.setAttribute('aria-selected', String(mode === 'login')); ss.setAttribute('aria-selected', String(mode === 'signup')); }
  $('#switchQ').textContent = mode === 'login' ? 'معندكش حساب؟' : 'عندك حساب؟';
  $('#switchBtn').textContent = mode === 'login' ? 'سجّل دلوقتي' : 'ادخل';
  $('#authTitle').textContent = mode === 'login' ? 'أهلاً بيك تاني' : 'اعمل حساب جديد';
  $('#authSub').textContent = 'خصوصيتك أولاً.. وكل ناسك في مكان واحد';
  $('#forgot').classList.remove('hidden');
  $('#aGo').textContent = mode === 'login' ? 'دخول' : 'اعمل حسابي';
  $('#aPass').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  $('#aHint').textContent = mode === 'login' ? '' : 'اسم المستخدم من 3 لـ 20 حرف (إنجليزي صغير، أرقام أو _). كلمة السر من 8 إلى 64 حرفًا، وتحتوي على حرف إنجليزي ورقم.';
  $('#aErr').textContent = '';
  $('#resetBox').classList.add('hidden');
  $('#mailStep').classList.add('hidden');
  $('#authForm').classList.remove('hidden');
  $('#aNameField').classList.toggle('hidden', mode !== 'signup');
  $('#aEmailField').classList.toggle('hidden', mode !== 'signup');
  $('#aPhoneField').classList.toggle('hidden', mode !== 'signup');
  $('#aEmail').value = mode === 'signup' ? $('#aEmail').value : '';
  if (mode !== 'signup') $('#aPhone').value = '';
  $('#forgotBtn').classList.toggle('hidden', mode !== 'login');
  $('#rememberRow').classList.toggle('hidden', mode !== 'login');
  $('#rememberHint').classList.toggle('hidden', mode !== 'login');
  $('#aPass').type = 'password';
  $('#togglePass').textContent = 'إظهار';
  $('#togglePass').setAttribute('aria-label', 'إظهار كلمة المرور');
  $('#togglePass').setAttribute('aria-pressed', 'false');
}

// Recovery key step: shown once after sign-up (or when creating a key from settings).
function showRecoveryStep(key, onDone) {
  S.recKeyDone = onDone || null;
  $('#recKeyVal').textContent = key;
  $('#recConfirm').value = '';
  $('#recConfirm').setAttribute('aria-invalid', 'false');
  $('#recDone').disabled = true;
  $('#authForm').classList.add('hidden');
  $('#mailStep').classList.add('hidden');
  $('#recStep').classList.remove('hidden');
}
async function recCopy() {
  const key = $('#recKeyVal').textContent;
  try { await navigator.clipboard.writeText(key); toast('المفتاح اتنسخ. احفظه في مكان آمن'); }
  catch (e) {
    const ta = document.createElement('textarea');
    ta.value = key; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); toast('المفتاح اتنسخ'); } catch (_) { toast('انسخه يدوي: ' + key); }
    ta.remove();
  }
}
function recDownload() {
  const blob = new Blob(['وصلة - مفتاح الاسترجاع\n\n' + $('#recKeyVal').textContent + '\n\nالمفتاح ده بيرجع رسايلك المشفرة القديمة لو نسيت كلمة السر. متشاركوش مع حد.\n'], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'wasla-recovery-key.txt';
  a.click();
  URL.revokeObjectURL(a.href);
}
function recDone() {
  const expected = $('#recKeyVal').textContent.slice(-4).toUpperCase();
  const entered = $('#recConfirm').value.trim().toUpperCase();
  if (entered !== expected) {
    $('#recConfirm').setAttribute('aria-invalid', 'true');
    $('#recConfirmErr').textContent = 'الأحرف غير مطابقة. راجع آخر 4 أحرف من المفتاح.';
    $('#recConfirm').focus();
    return;
  }
  $('#recConfirmErr').textContent = '';
  $('#recStep').classList.add('hidden');
  $('#recKeyVal').textContent = '';
  $('#recConfirm').value = '';
  const cb = S.recKeyDone; S.recKeyDone = null;
  // نفس اللمسة دي هي اللي بتبدأ صوت التحية
  if (window.WaslaGate) window.WaslaGate.prime();
  if (cb) cb();
}
// بعد التسجيل: الحساب اتعمل، ومحتاج تأكيد الإيميل قبل أي استخدام.
function showMailStep(email, sentOk, masked) {
  S.mailEmail = email || S.mailEmail;
  $('#authForm').classList.add('hidden');
  $('#recStep').classList.add('hidden');
  $('#authTitle').textContent = 'أكّد إيميلك';
  $('#authSub').textContent = 'حسابك اتعمل. محتاج تأكيد الإيميل قبل ما تدخل.';
  // العنوان بيتعرض مقنّع زي باقي الشاشات، مش كامل.
  $('#mailTo').textContent = masked || S.mailEmail || '';
  $('#mailCode').value = '';
  // لو الإرسال فشل وقت التسجيل بنقوله بصراحة، ومش بنسيب الشاشة تستنى كود مش جاي.
  $('#mailErr').textContent = sentOk === false ? 'الكود ما اتبعتش. دوس «ابعت الكود تاني».' : '';
  $('#mailStep').classList.remove('hidden');
  setTimeout(() => $('#mailCode').focus(), 50);
}
// الحد على إعادة الإرسال: بنقوله يستنى قد إيه، والزرار مقفول لحد ما الوقت يخلص.
async function startResendCooldown(btn, errEl, sec) {
  if (!btn) return;
  let left = Math.max(1, Math.ceil(sec));
  const label = btn.textContent;
  btn.disabled = true;
  const tick = () => {
    if (errEl) errEl.textContent = 'استنى ' + arNum(left) + ' ثانية وجرب تاني.';
    btn.textContent = 'ابعت الكود تاني (' + arNum(left) + ')';
    if (left-- <= 0) {
      clearInterval(timer);
      btn.disabled = false;
      btn.textContent = label;
      if (errEl) errEl.textContent = '';
    }
  };
  const timer = setInterval(tick, 1000);
  tick();
}
function cooldownSec(e) {
  const d = (e && e.data) || {};
  const s = Number(d.retryAfterSec || d.retry_after || 0);
  return Number.isFinite(s) && s > 0 ? s : 0;
}
async function mailResend() {
  const btn = $('#mailResend');
  if (btn && btn.disabled) return;
  $('#mailErr').textContent = '';
  try {
    const r = await api('POST', '/api/account/email/start', { email: S.mailEmail });
    if (r && r.to) $('#mailTo').textContent = r.to;
    toast('الكود اتبعت تاني');
  } catch (e) {
    const wait = cooldownSec(e);
    if (wait) return startResendCooldown(btn, $('#mailErr'), wait);
    const fix = mailTypo(S.mailEmail);
    $('#mailErr').textContent = mailErrText(e) + (fix ? ' (هو العنوان مكتوب صح؟ تقصد ' + fix + '؟)' : '');
  }
}
// رجوع خطوة: من شاشة الكود لخطوة مفتاح الاسترجاع.
function mailBack() {
  $('#mailStep').classList.add('hidden');
  $('#mailFix').classList.add('hidden');
  if (S.pendingRecovery) { $('#recKeyVal').textContent = S.pendingRecovery; $('#recConfirm').value = ''; $('#recDone').disabled = true; $('#recStep').classList.remove('hidden'); }
  else { $('#authForm').classList.remove('hidden'); }
}
// العنوان غلط: نكتبه تاني ونبعت كود جديد على نفس الحساب.
async function mailFixSend() {
  const email = $('#mailFixIn').value.trim();
  const err = $('#mailErr');
  err.textContent = '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return (err.textContent = ERR.bad_email);
  const btn = $('#mailFixGo');
  btn.disabled = true;
  try {
    const r = await api('POST', '/api/account/email/start', { email });
    S.mailEmail = email;
    $('#mailTo').textContent = (r && r.to) || email;
    $('#mailCode').value = '';
    $('#mailFix').classList.add('hidden');
    toast('بعتنالك كود على العنوان الجديد');
  } catch (e) {
    const wait = cooldownSec(e);
    if (wait) return startResendCooldown(btn, err, wait);
    err.textContent = mailErrText(e);
  } finally { btn.disabled = false; }
}
async function mailConfirm() {
  if (window.WaslaGate) window.WaslaGate.prime();
  const code = $('#mailCode').value.trim();
  $('#mailErr').textContent = '';
  if (!/^\d{6}$/.test(code)) return ($('#mailErr').textContent = 'الكود 6 أرقام');
  try {
    await api('POST', '/api/account/email/confirm', { code });
    S.meEmail = true;
    S.verifyRequired = false;
    S.mailDeadline = null;
    S.mailEmail = null;
    paintMailNudge();
    paintEmailBar();
    enterApp();
  } catch (e) { $('#mailErr').textContent = errText(e); }
}

function showAuth() {
  stopSocket();
  setMode('login');
  showOnly('auth');
}

async function afterSignIn(user, password) {
  S.meId = user.id;
  S.me = user.username;
  S.meName = user.name || '';
  S.meNeedsName = user.named === false;
  S.meKeys = user.keys;
  if (typeof user.emailLinked === 'boolean') S.meEmail = user.emailLinked;
  S.mailDeadline = user.emailDeadlineAt || null;
  S.verifyRequired = !!user.verifyRequired;
  // حساب لسه ما أكدش إيميله: شاشة الكود قبل التطبيق، مش بعده.
  if (S.verifyRequired) { showOnly('auth'); setMode('signup'); showMailStep('', true, user.pendingEmail || ''); return; }
  if (!user.keys) {
    if (!password) return showUnlock('create');
    const k = await makeKeys(password);
    await api('PUT', '/api/keys', { publicKey: JSON.stringify(k.pubJwk), wrappedKey: JSON.stringify(k.wrapped) });
    S.priv = k.priv;
    await saveLocalKey(k.priv);
  } else {
    let priv = null;
    try { priv = await idb.get('priv:' + S.me); } catch (e) { priv = null; }
    if (priv) S.priv = priv;
    else if (password) { S.priv = await unlockKey(password, user.keys.wrapped); await saveLocalKey(S.priv); }
    else return showUnlock('unlock');
  }
  loadShop();
  await enterApp();
  // لينك منشور اتفتح من برة: بعد الدخول نرجعله على طول بدل ما نسيبه في الفيد.
  const nx = new URLSearchParams(location.search).get('next') || '';
  if (/^\/p\/[0-9]+$/.test(nx)) { location.href = nx; return; }
  shareReelFlow();
}
/* ---------- بوابة التحية: أول فتح للحساب، أو تحية من الإدارة ---------- */
// البوابة بتتقفل على السيرفر (صف مستني لكل مستخدم)، وبتتقفل بس لما المقطع يوصل لآخره.
function greetClock(sec) {
  const t = Math.max(0, Math.round(sec || 0));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
async function greetingGate() {
  let r = null;
  try { r = await api('GET', '/api/greeting'); } catch (e) { return; }
  if (!r || !r.pending) return;
  const g = r.pending;
  if (document.getElementById('greetGate')) return;
  const NS = 'http://www.w3.org/2000/svg';
  const back = el('div', { class: 'greet-gate', id: 'greetGate' });
  const card = el('div', { class: 'greet-card' });
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 132 132');
  svg.setAttribute('class', 'greet-ring');
  const c1 = document.createElementNS(NS, 'circle');
  c1.setAttribute('cx', '66'); c1.setAttribute('cy', '66'); c1.setAttribute('r', '60'); c1.setAttribute('class', 'ring-bg');
  const c2 = document.createElementNS(NS, 'circle');
  c2.setAttribute('cx', '66'); c2.setAttribute('cy', '66'); c2.setAttribute('r', '60'); c2.setAttribute('class', 'ring-fg');
  const CIRC = 2 * Math.PI * 60;
  c2.style.strokeDasharray = String(CIRC);
  c2.style.strokeDashoffset = String(CIRC);
  svg.append(c1, c2);
  const playBtn = el('button', { class: 'greet-play', type: 'button', 'aria-label': 'شغّل التحية' }, [
    svgIcon('<path d="M9 6.5v11l10-5.5z"/>'),
  ]);
  const time = el('div', { class: 'greet-time', text: '0:00 / 0:00' });
  card.append(
    el('span', { class: 'greet-kicker', text: 'وصلة' }),
    el('h1', { class: 'greet-title', text: g.title || 'دي تحية لعمك مورا' }),
    el('p', { class: 'greet-sub', text: 'اسمعها للآخر عشان تدخل.' }),
    el('div', { class: 'greet-player' }, [svg, playBtn]),
    time
  );
  // الخلفية: فيديو النار بيلف على طول، والقفل على الأغنية (21 ثانية) مش على الفيديو.
  const bg = el('div', { class: 'greet-bg' });
  const vid = document.createElement('video');
  vid.className = 'greet-video';
  vid.src = '/gate/fire.mp4'; // الملف الحقيقي؛ gate-fire.mp4 كان مؤشر LFS ١٣٢ بايت والفيديو مش بيشتغل
  vid.poster = '/gate-fire.jpg';
  vid.muted = true; vid.loop = true; vid.autoplay = true; vid.playsInline = true;
  vid.setAttribute('muted', ''); vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true');
  bg.append(vid);
  back.append(bg, el('div', { class: 'greet-veil' }), card);
  try { const pv = vid.play(); if (pv && pv.catch) pv.catch(() => {}); } catch (e) { /* المتصفح ممكن يمنع التشغيل التلقائي */ }
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add('in'));

  const audio = new Audio(g.src);
  audio.preload = 'auto';
  let finished = false;
  const paint = () => {
    const d = audio.duration || 0;
    const p = d > 0 ? Math.min(1, audio.currentTime / d) : 0;
    c2.style.strokeDashoffset = String(CIRC * (1 - p));
    time.textContent = greetClock(audio.currentTime) + ' / ' + greetClock(d);
  };
  audio.addEventListener('timeupdate', paint);
  audio.addEventListener('loadedmetadata', paint);
  audio.addEventListener('play', () => { playBtn.classList.add('on'); });
  audio.addEventListener('pause', () => { playBtn.classList.remove('on'); });
  const finish = async () => {
    if (finished) return;
    const d = audio.duration || 0, pos = audio.currentTime || 0;
    if (!(d > 1) || pos / d < 0.95) return;
    finished = true;
    try {
      await api('POST', '/api/greeting/' + g.id + '/complete', { posMs: Math.round(pos * 1000), durMs: Math.round(d * 1000) });
    } catch (e) { finished = false; return; }
    back.classList.remove('in');
    setTimeout(() => back.remove(), 320);
  };
  audio.addEventListener('ended', finish);
  audio.addEventListener('timeupdate', () => { if (!finished) finish(); });
  playBtn.addEventListener('click', async () => {
    if (!audio.paused) { audio.pause(); return; }
    try { await audio.play(); } catch (e) { /* المستخدم لسه مأذنش للتشغيل */ }
  });
}

async function saveLocalKey(priv) {
  try { await idb.put('priv:' + S.me, priv); } catch (e) { /* private browsing: the key stays in memory until reload */ }
}

function showUnlock(mode) {
  $('#unlockTitle').textContent = mode === 'create' ? 'جهّز الشات المشفر' : 'اكتب الباسورد عشان نفك رسايلك';
  $('#unlockHint').textContent = mode === 'create' ? 'مرة واحدة بس على الجهاز ده. ده بيعمل مفاتيح الشات.' : 'الباسورد بيفتح المفتاح بتاع الرسايل المشفرة على الجهاز ده بس.';
  $('#unlockPass').value = '';
  $('#unlockErr').textContent = '';
  showOnly('unlock');
  setTimeout(() => $('#unlockPass').focus(), 50);
}

/* حساب قديم من غير اسم: شاشة مش بتتقفل غير لما يكتب اسمه. */
function showNameGate() {
  const g = $('#nameGate'); if (!g) return;
  $('#ngErr').textContent = '';
  g.classList.remove('hidden');
  setTimeout(() => { try { $('#ngName').focus(); } catch (e) {} }, 60);
}
async function submitNameGate() {
  const v = ($('#ngName').value || '').trim().replace(/\s+/g, ' ');
  if ([...v].length < 2) { $('#ngErr').textContent = ERR.bad_name; return; }
  const btn = $('#ngGo'); if (btn.disabled) return;
  btn.disabled = true;
  try {
    const r = await api('POST', '/api/me/name', { name: v });
    S.meName = r.user.name; S.meNeedsName = false;
    $('#nameGate').classList.add('hidden');
    renderContacts();
    if ($('#meName')) $('#meName').textContent = S.meName;
    toast('تمام، اسمك بقى ' + r.user.name);
  } catch (e) { $('#ngErr').textContent = errText(e); }
  finally { btn.disabled = false; }
}

// الشاشة اللي هو واقف عليها بتتفتكر، فأول ما يفتح التطبيق تاني بيرجع لنفس المكان
// بدل ما يبدأ من الأول. التاب، أو الشات، أو الجروب المفتوح.
const ROUTE_KEY = 'wasla:route';
function saveRoute(r) { try { localStorage.setItem(ROUTE_KEY, JSON.stringify(r || {})); } catch (e) { /* التخزين ممكن يكون مقفول */ } }
function readRoute() { try { return JSON.parse(localStorage.getItem(ROUTE_KEY) || 'null'); } catch (e) { return null; } }
function clearRoute() { try { localStorage.removeItem(ROUTE_KEY); } catch (e) { /* ignore */ } }

function enterApp() {
  if (window.WaslaFeatures && !window.WaslaFeatures.isReady()) {
    showOnly('sessionWait');
    $('#sessionWaitText').textContent = 'بنجهّز التطبيق…';
    $('#sessionRetry').classList.add('hidden');
    return window.WaslaFeatures.load().then(enterApp).catch(() => {
      $('#sessionWaitText').textContent = 'تعذر تحميل التطبيق. بياناتك محفوظة، جرّب تاني.';
      $('#sessionRetry').classList.remove('hidden');
    });
  }
  showOnly('app');
  // بوابة التحية: أول فتح للحساب أو تحية من الإدارة. البوابة فوق كل الشاشات وبتتقفل على السيرفر.
  // السوكت بيستنى لما البوابة تقفل: السيرفر بيرفض الاتصال طول ما فيه تحية مستنية، فاللي كان بيحصل إنه بيحاول
  // ويفشل ويطلع "بنعيد الاتصال…" من غير ما يكون اتصل ولا مرة.
  let gateUp = false, appDataStarted = false;
  // كل نداءات السيرفر بتستنى البوابة: السيرفر بيرفض أي API طول ما فيه تحية مستنية،
  // فاللي كان بيحصل إن الشاشة بتفضى وتطلع "حصلت مشكلة في السيرفر" ورا البوابة.
  const startAppData = () => {
    if (appDataStarted) return;
    appDataStarted = true;
    loadContacts();
    restoreOutbox();
    if (window.WaslaGroups) window.WaslaGroups.init();
    loadStories();
    if (!S.feed.length) loadFeed(true);
    paintMailNudge();
    paintEmailBar();
    checkPhoneNotice();
  };
  if (window.WaslaGate) {
    gateUp = true;
    window.WaslaGate.show({ onDone: () => { gateUp = false; connect(); startAppData(); } });
    setTimeout(() => { if (gateUp) { gateUp = false; connect(); startAppData(); } }, 32000);
  }
  const getApp = $('#getAppBtn');
  if (getApp) getApp.classList.toggle('hidden', !/android/i.test(navigator.userAgent || ''));
  // A screen can be opened straight from a link (?tab=explore|reels|chat|me), like the tab bar on /publish.
  const wantTab = new URLSearchParams(location.search).get('tab');
  if (wantTab === 'settings') { try { openSettings(); } catch (e) { /* keep the default tab */ } }
  else if (wantTab && /^(explore|games|reels|chat|me|settings)$/.test(wantTab)) {
    try { showTab(wantTab); } catch (e) { /* keep the default tab */ }
    // استكشاف المفتوح من لينك دايركت لازم يوصّل خانة البحث كمان، مش يعرض الهوم بس.
    if (wantTab === 'explore') { try { if (window.WaslaExplore) window.WaslaExplore.start(); } catch (e) { } }
  }
  // لينك /publish الدايركت بقى يوصّل هنا (?publish=1) ويفتح أوفرلاي النشر جوه الشل.
  const q = new URLSearchParams(location.search);
  // رابط الدعوة يفتح لعبة الرسم وينضم للغرفة مباشرة، ثم ينظف الكود من شريط العنوان.
  const drawInvite = String(q.get('draw') || '').trim().toUpperCase();
  if (/^[A-Z0-9]{4}$/.test(drawInvite)) {
    try {
      if (wantTab !== 'games') showTab('games');
      const clean = new URL(location.href);
      clean.searchParams.delete('draw');
      history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
      const drawGame = GAMES.find(g => g.id === 'draw');
      if (drawGame) drawGame.open(drawInvite).catch(() => toast('اللعبة مش راضية تفتح، جرّب تاني'));
    } catch (e) { /* يفضل المستخدم على مركز الألعاب لو الرابط غير قابل للفتح */ }
  }
  // نسخة محاكي الطيران ٣D التجريبية: بتتفتح بالرابط ?crew3d=1 بس، واللعبة العادية متتغيرش لأي حد.
  if (q.get('crew3d') === '1') {
    try {
      if (wantTab !== 'games') showTab('games');
      const crewGame = GAMES.find(g => g.id === 'crew');
      if (crewGame) crewGame.open({ beta: true }).catch(() => toast('اللعبة مش راضية تفتح، جرّب تاني'));
    } catch (e) { /* يفضل المستخدم على مركز الألعاب */ }
  }
  // لينك إشعار (?tab=chat&u=username) بيفتح المحادثة نفسها مش القايمة بس.
  const wantPeer = new URLSearchParams(location.search).get('u');
  if (wantPeer) {
    try { history.replaceState(null, '', '/'); } catch (e) { /* keep the url */ }
    let tries = 0;
    const openWhenReady = () => {
      // openChat takes the username itself, and only a real contact can be opened:
      // an unknown username leaves him on the chat list instead of a broken screen.
      const peer = (S.contacts || []).find(c => String(c.username || '').toLowerCase() === wantPeer.toLowerCase());
      if (peer) { try { openChat(peer.username); } catch (e) { /* stay on the list */ } return; }
      if (++tries < 40) setTimeout(openWhenReady, 250);
    };
    setTimeout(openWhenReady, 250);
  }
  // مكالمة جاية من تطبيق أندرويد: /?tab=chat&u=<user>&call=<id>&video=1
  // التطبيق بيرن بنفسه، والصفحة دي بس بتقبل المكالمة وتفتح الفيديو، فبنطفي رنتنا.
  const wantCall = q.get('call');
  if (wantCall) {
    S.call = { id: String(wantCall).slice(0, 40), peer: wantPeer || '', dir: 'in', kind: q.get('video') === '0' ? 'audio' : 'video', fromUrl: true };
    ringStop();
    const sh = $('#callSheet');
    if (sh) sh.classList.add('hidden');
  }
  // إشعار مكالمة من المتصفح (?ring=<id>): بنعرض شيت الرنين والقرار للمستخدم، مش قبول أوتوماتيك.
  const wantRing = !wantCall && q.get('ring');
  if (wantRing && wantPeer) {
    const k = q.get('video') === '0' ? 'audio' : 'video';
    S.call = { id: String(wantRing).slice(0, 40), peer: wantPeer, dir: 'in', kind: k };
    showCallSheet({ peer: wantPeer, state: k === 'audio' ? 'مكالمة صوتية واردة' : 'مكالمة فيديو واردة', ring: true, incoming: true, kind: k });
    ringStart('in');
  }
  if (q.get('publish')) {
    const ptype = q.get('type');
    try { history.replaceState(null, '', '/'); } catch (e) { /* keep the url */ }
    setTimeout(() => { if (window.WaslaPublish) window.WaslaPublish.open(/^(post|reel|story)$/.test(ptype || '') ? ptype : 'post'); }, 250);
  }

  if (S.meNeedsName) showNameGate();
  $('#meName').textContent = atUser(S.me);
  $('#logoutHint').textContent = S.meEmail
    ? 'تسجيل الخروج ينهي الجلسة ويحفظ الحساب وبياناته.'
    : 'تسجيل الخروج ينهي الجلسة فقط، والحساب وبياناته تفضل. من غير إيميل مربوط لازم تفتكر كلمة السر عشان ترجع.';
  if (!gateUp) { connect(); startAppData(); }
  // مفيش لينك صريح في العنوان؟ نرجّع آخر شاشة كان عليها.
  const rt = (wantTab || wantPeer || q.get('publish')) ? null : readRoute();
  if (rt) {
    if (rt.group && window.WaslaGroups && window.WaslaGroups.openGroup) {
      setTimeout(() => { try { window.WaslaGroups.openGroup(rt.group); } catch (e) { /* يفضل على القايمة */ } }, 500);
    } else if (rt.peer) {
      const want = String(rt.peer);
      let tries = 0;
      const go = () => {
        const peer = (S.contacts || []).find(c => String(c.username || '').toLowerCase() === want.toLowerCase());
        if (peer) { try { openChat(peer.username); } catch (e) { /* stay on the list */ } return; }
        if (++tries < 40) setTimeout(go, 250);
      };
      setTimeout(go, 250);
    } else if (rt.tab === 'reels') {
      setTimeout(() => { try { showTab('reels'); } catch (e) { /* stay */ } }, 400);
    } else if (rt.tab && /^(explore|games|chat|me|settings)$/.test(rt.tab)) {
      try { showTab(rt.tab); } catch (e) { /* keep the default tab */ }
    }
  }
}

async function logoutNow() {
  try { await api('POST', '/api/logout', {}); }
  catch (e) { toast('تعذر إنهاء الجلسة الآن. تحقق من الاتصال وحاول مرة أخرى.'); return; }
  await forgetKey();
  if (window.WaslaCache) window.WaslaCache.clearMedia();
  S.me = null; S.meId = null; S.meEmail = false; S.priv = null; S.contacts = []; S.msgs.clear(); S.loaded.clear(); S.byId.clear(); S.noMore.clear(); S.queue = [];
  S.shared.clear(); S.peerPub.clear(); S.chat = null; S.feed = []; S.openComments.clear();
  clearRoute();
  $('#contacts').replaceChildren(); $('#feed').replaceChildren(); $('#msgs').replaceChildren();
  $('#stories-slot').replaceChildren(); S.storyUi = null;
  showAuth();
}
async function forgetKey() {
  if (!S.me) return;
  try { await idb.del('priv:' + S.me); } catch (e) { /* nothing stored */ }
}

// Logging out never deletes the account.
function askLogout() {
  logoutNow();
}
function askDeleteAccount() {
  $('#warn').classList.remove('hidden');
  $('#warn').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// The member types the password again; the server checks it before anything is removed.
function resetWarn() {
  $('#warnPass').value = '';
  $('#warnErr').textContent = '';
}
async function confirmDelete() {
  const pass = $('#warnPass').value;
  const note = $('#warnErr');
  note.textContent = '';
  if (!pass) return (note.textContent = 'اكتب الباسورد الأول');
  $('#warnYes').disabled = true;
  try {
    await api('DELETE', '/api/account', { password: pass });
    $('#warn').classList.add('hidden');
    resetWarn();
    toast('الحساب اتحذف');
    await forgetKey();
    S.me = null; S.priv = null;
    showAuth();
  } catch (e) {
    note.textContent = errText(e);
  } finally { $('#warnYes').disabled = false; }
}

// ---------- auth form ----------
function checkUser(u) { return /^[a-z0-9_]{3,20}$/.test(u); }
function checkPass(p) { return p.length >= 8 && p.length <= 64 && /[A-Za-z]/.test(p) && /\d/.test(p); }

async function submitAuth(ev) {
  ev.preventDefault();
  if ($('#aGo').disabled) return;
  // اقفل الكيبورد الأول: الرسالة والزرار بيبقوا تحته على الموبايل.
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const username = $('#aUser').value.trim().toLowerCase();
  const password = $('#aPass').value;
  const err = $('#aErr');
  err.textContent = '';
  err.classList.remove('flash');
  if (!checkUser(username)) return authErr(ERR.bad_username);
  if (S.mode === 'signup' && !checkPass(password)) return authErr(ERR.bad_password);
  const name = S.mode === 'signup' ? ($('#aName').value || '').trim().replace(/\s+/g, ' ') : '';
  if (S.mode === 'signup' && [...name].length < 2) return authErr(ERR.bad_name);
  if (S.mode === 'login' && !password) return authErr(ERR.invalid_credentials);
  const email = S.mode === 'signup' ? $('#aEmail').value.trim() : '';
  const phone = S.mode === 'signup' ? $('#aPhone').value.trim() : '';
  if (S.mode === 'signup' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return authErr(ERR.bad_email);
  const btn = $('#aGo');
  btn.disabled = true;
  const originalText = btn.textContent;
  btn.textContent = S.mode === 'login' ? 'جارٍ تسجيل الدخول…' : 'جارٍ إنشاء الحساب…';
  try {
    if (S.mode === 'signup') {
      // Ask first: a taken name shows a message without a failed request in the console.
      const free = await api('GET', '/api/signup/check?username=' + encodeURIComponent(username));
      if (!free.available) { authErr(ERR.username_taken); return; }
      const k = await makeKeys(password);
      // Recovery key: generated here, shown once, stored wrapped on the server. Old messages stay readable after a password reset.
      const recKey = WaslaWrap.generateRecoveryKey();
      const recBlob = await WaslaWrap.rewrap(password, recKey, k.wrapped);
      const r = await api('POST', '/api/signup', { username, name, password, email, phone, remember: $('#rememberMe').checked, publicKey: JSON.stringify(k.pubJwk), wrappedKey: JSON.stringify(k.wrapped), recovery: JSON.stringify(recBlob) });
      S.meId = r.user.id;
      S.me = r.user.username;
      S.meName = r.user.name || name;
      S.meNeedsName = false;
      S.priv = k.priv;
      await saveLocalKey(k.priv);
      S.meKeys = r.user.keys;
      S.meEmail = false;
      S.verifyRequired = true;
      S.mailDeadline = r.user.emailDeadlineAt || null;
      S.pendingRecovery = recKey;
      // مفتاح الاسترجاع بيتبعت على الإيميل في نفس اللحظة، من غير ما يعطّل التسجيل لو الإرسال فشل.
      api('POST', '/api/account/recovery-email', { key: recKey }).catch(() => {});
      // مفتاح الاسترجاع الأول، وبعدين تأكيد الإيميل: الحساب مش بيتفتح قبل الاتنين.
      showRecoveryStep(recKey, () => showMailStep(email, !!(r.verify && r.verify.sent), (r.verify && r.verify.to) || ''));
      return;
    } else {
      const r = await api('POST', '/api/login', { username, password, remember: $('#rememberMe').checked });
      $('#aPass').value = '';
      await afterSignIn(r.user, password);
    }
  } catch (e) {
    if (e && e.data && e.data.error === 'too_many') {
      const mins = Math.max(1, Math.ceil((Number(e.data.retry_after) || 60) / 60));
      authErr('محاولات كتير على الاسم ده. استنى ' + mins + ' دقيقة وجرب تاني.');
    } else authErr(errText(e));
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
}

async function resetStart() {
  const username = $('#rUser').value.trim().toLowerCase();
  if (!checkUser(username)) return authErr(ERR.bad_username);
  try {
    const r = await api('POST', '/api/password/reset/start', { username });
    // حسابك إنت ومفيش إيميل عليه: بنقول الحقيقة بدل ما نسيبه يستنى رسالة مش جاية.
    if (r && r.sent === false && r.error === 'mail_failed') {
      authErr('مش قادرين نبعتلك الرسالة دلوقتي. جرّب تاني بعد شوية، أو استرجع بمفتاح الاسترجاع من الإعدادات.');
      return;
    }
    if (r && r.sent === false && r.error === 'no_email') {
      authErr('حسابك مش مربوط بإيميل، فمفيش رسالة هتوصل. سجّل دخولك من جهازك وضيف إيميلك من صفحة الحساب، وبعدها الكود هيوصلك. أو استرجع دلوقتي بمفتاح الاسترجاع.');
      return;
    }
    S.resetUser = username;
    $('#rStep1').classList.add('hidden');
    $('#rStep2').classList.remove('hidden');
    toast('لو الحساب متربط بإيميل، الكود هيوصل عليه. لو مفيش رسالة وصلت خلال دقيقة، يبقى حسابك مش مربوط بإيميل: سجّل دخولك من جهازك وضيفه، أو استرجع بمفتاح الاسترجاع.');
  } catch (e) { authErr(errText(e)); }
}
function resetByKeyStart() {
  const username = $('#rUser').value.trim().toLowerCase();
  if (!checkUser(username)) return authErr(ERR.bad_username);
  S.resetUser = username;
  $('#rStep1').classList.add('hidden');
  $('#rStep2').classList.remove('hidden');
  $('#rCodeF').classList.add('hidden');
  $('#rRec').focus();
}
// الاسترجاع بالمفتاح كله على الجهاز: المفتاح والمفتاح الخاص مابيطلعوش منه.
async function recoverWithKey(username, recoveryKey, password) {
  const ch = await api('POST', '/api/password/recovery/challenge', { username });
  let pkcs8;
  try { pkcs8 = await WaslaWrap.unwrapBytes(recoveryKey, ch.blob); }
  catch (_) { const e = new Error('bad_recovery_key'); e.data = { error: 'bad_recovery_key' }; throw e; }
  try {
    const priv = await crypto.subtle.importKey('pkcs8', pkcs8, ECDH, false, ['deriveBits']);
    const srv = await crypto.subtle.importKey('jwk', ch.serverKey, ECDH, false, []);
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: srv }, priv, 256);
    const hk = await crypto.subtle.importKey('raw', bits, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const proof = b64(new Uint8Array(await crypto.subtle.sign('HMAC', hk, new TextEncoder().encode('wasla-recovery:' + ch.nonce))));
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const wk = await WaslaWrap.wrapKey(password, salt);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wk, pkcs8));
    const wrapped = { v: 1, it: WaslaWrap.iterations, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
    return await api('POST', '/api/password/recovery/confirm', { cid: ch.cid, proof, password, wrapped });
  } finally { pkcs8.fill(0); }
}
async function resetConfirm() {
  const code = $('#rCode').value.trim();
  const password = $('#rPass').value;
  const recoveryKey = ($('#rRec').value || '').trim().toUpperCase();
  if (!checkPass(password)) return authErr(ERR.bad_password);
  const btn = $('#rGo2');
  btn.disabled = true;
  try {
    const r = recoveryKey
      ? await recoverWithKey(S.resetUser, recoveryKey, password)
      : await api('POST', '/api/password/reset/confirm', { username: S.resetUser, code, password });
    $('#rCodeF').classList.remove('hidden');
    $('#rRec').value = '';
    if (recoveryKey && r.keys_kept) toast('الباسورد اتغير والرسايل القديمة فاضلة مفتوحة');
    else toast('الباسورد اتغير، ادخل بيه');
    $('#resetBox').classList.add('hidden');
    $('#authForm').classList.remove('hidden');
    $('#aUser').value = S.resetUser;
    $('#aPass').value = '';
    $('#aErr').textContent = '';
    $('#rStep1').classList.remove('hidden');
    $('#rStep2').classList.add('hidden');
  } catch (e) { authErr(errText(e)); }
  finally { btn.disabled = false; }
}

async function submitUnlock(ev) {
  ev.preventDefault();
  const pw = $('#unlockPass').value;
  if (!pw) return;
  const btn = $('#unlockGo');
  btn.disabled = true;
  try {
    const me = await api('GET', '/api/me');
    if (!me.user.keys) {
      const k = await makeKeys(pw);
      await api('PUT', '/api/keys', { publicKey: JSON.stringify(k.pubJwk), wrappedKey: JSON.stringify(k.wrapped) });
      S.priv = k.priv;
    } else {
      S.priv = await unlockKey(pw, me.user.keys.wrapped);
    }
    S.meId = me.user.id;
    S.me = me.user.username;
    S.meKeys = me.user.keys;
    await saveLocalKey(S.priv);
    $('#unlockPass').value = '';
    enterApp();
  } catch (e) {
    $('#unlockErr').textContent = e.status ? 'الباسورد مش صح' : errText(e);
  } finally {
    btn.disabled = false;
  }
}

// ---------- realtime socket ----------
function connect() {
  if (S.ws && (S.ws.readyState === 0 || S.ws.readyState === 1)) return;
  clearTimeout(S.wsReconnectTimer);
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  S.ws = ws;
  ws.onopen = () => {
    S.wsRetry = 0;
    S.wasOnline = true;
    setConn('online');
    chatRecovery.queuePending(S.queue, Array.from(S.msgs.values()).flat());
    while (S.queue.length && ws.readyState === 1) {
      try { ws.send(S.queue[0]); S.queue.shift(); }
      catch (e) { break; }
    }
    flushOutbox();
    clearInterval(S.wsTimer);
    S.wsTimer = setInterval(() => wsSend({ type: 'ping' }), 25000);
    // اللي اتبعت والسوكت مقفول مش بيوصل، وأي رسالة جات في نفس الوقت ضاعت: بنسحب الفرق لما الاتصال يرجع.
    try {
      if (S.chat && S.loaded.has(S.chat)) loadHistory(S.chat);
      if (window.WaslaGroups && window.WaslaGroups.refresh) window.WaslaGroups.refresh();
    } catch (e) { /* الاتصال قايم على أي حال */ }
    loadContacts();
    if (window.WaslaGCall && window.WaslaGCall.active()) window.WaslaGCall.rejoin();
  };
  ws.onmessage = e => { let d; try { d = JSON.parse(e.data); } catch (err) { return; } onEvent(d); };
  ws.onclose = () => {
    clearInterval(S.wsTimer);
    setConn(S.me ? (S.wasOnline ? 'reconnecting' : 'connecting') : 'offline');
    stopTyping(true);
    S.ws = null;
    if (!S.me) return;
    const wait = Math.min(15000, 500 * 2 ** S.wsRetry++);
    clearTimeout(S.wsReconnectTimer);
    S.wsReconnectTimer = setTimeout(connect, wait);
  };
}
// مكالمات الجروب: الملف بيتحمّل أول ما يحتاجه (جرس أو زرار المكالمة) عشان الفتح الأول يفضل خفيف.
function withGCall(fn) {
  if (window.WaslaGCall) { fn(window.WaslaGCall); return; }
  if (!withGCall.p) withGCall.p = new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/gcall.js'; s.onload = ok; s.onerror = () => { withGCall.p = null; no(); }; document.head.appendChild(s); });
  withGCall.p.then(() => window.WaslaGCall && fn(window.WaslaGCall)).catch(() => toast('مش قادر أفتح المكالمة. جرّب تاني.'));
}
function stopSocket() {
  clearInterval(S.wsTimer);
  stopTyping(true);
  clearTimeout(S.wsReconnectTimer);
  const ws = S.ws;
  S.ws = null;
  if (ws) { ws.onclose = null; try { ws.close(); } catch (e) { /* closed */ } }
}
function wsSend(obj) {
  const data = JSON.stringify(obj);
  if (S.ws && S.ws.readyState === 1) S.ws.send(data);
  else if (obj.type === 'message') S.queue.push(data);
}

// ---------- صندوق الصادر ----------
// كل رسالة بتتكتب هنا قبل ما تتبعت، فلو النت قطع أو الصفحة اتقفلت في نص الإرسال، الرسالة بتفضل محفوظة
// وبترجع تتبعت لوحدها بنفس الـcid (السيرفر بيرفض التكرار بالـcid، فمستحيل تتبعت مرتين). من غير الحفظ ده
// الرسالة كانت بتفضل "◷" للأبد وتضيع أول ما الصفحة تتعمل ريفريش.
const OUTBOX_KEY = 'wasla.outbox.v1';
const ACK_MS = 15000;            // من غير تأكيد من السيرفر خلال المدة دي = فشل ظاهر للمستخدم
const OUTBOX_MAX_AGE = 3 * 864e5; // أقدم من ٣ أيام مش بنبعته لوحده، بنسيبه للمستخدم
function outboxRead() {
  try { const a = JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.cid) : []; }
  catch (e) { return []; }
}
function outboxWrite(list) {
  try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-50))); } catch (e) { /* التخزين ممكن يكون مقفول */ }
}
function outboxPut(entry) { outboxWrite(outboxRead().filter(x => x.cid !== entry.cid).concat([entry])); }
function outboxDrop(cid) { if (!cid) return; outboxWrite(outboxRead().filter(x => x.cid !== cid)); }
function outboxUpdate(cid, patch) {
  const l = outboxRead(), i = l.findIndex(x => x.cid === cid);
  if (i < 0) return;
  l[i] = Object.assign({}, l[i], patch);
  outboxWrite(l);
}
function findMsgByCid(cid) {
  if (!cid) return null;
  for (const arr of S.msgs.values()) { const f = arr.find(x => x.cid === cid); if (f) return f; }
  return null;
}
function armAck(m) {
  if (!m || !m.cid) return;
  clearAck(m.cid);
  const t = setTimeout(() => {
    S.ackTimers.delete(m.cid);
    if (m.id) return;
    m.failed = true; m.failReason = 'timeout'; m.wire = null;
    outboxUpdate(m.cid, { state: 'failed' });
    renderMessages(false);
    toast('الرسالة ما وصلتش. دوس عليها تجرب تاني.');
  }, ACK_MS);
  S.ackTimers.set(m.cid, t);
}
function clearAck(cid) {
  const t = S.ackTimers.get(cid);
  if (t) clearTimeout(t);
  S.ackTimers.delete(cid);
}
function outboxWire(e) {
  return { type: 'message', to: e.to, text: e.ct, enc: e.enc ? 1 : 0, cid: e.cid, replyTo: e.replyTo || null };
}
// بتبعتها من جديد بنفس الـcid: لو السيرفر كان استلمها قبل كده بيرد نفس الـack، فمفيش تكرار.
function flushOutbox() {
  if (!S.ws || S.ws.readyState !== 1) return;
  const list = outboxRead();
  if (!list.length) return;
  for (const e of list) {
    if (Date.now() - (e.ts || 0) > OUTBOX_MAX_AGE) { outboxDrop(e.cid); continue; }
    const m = findMsgByCid(e.cid);
    try { wsSend(e.wire || outboxWire(e)); } catch (err) { continue; }
    outboxUpdate(e.cid, { tries: (e.tries || 0) + 1, state: 'pending' });
    if (m && !m.id) { m.failed = false; m.failReason = null; armAck(m); }
  }
  renderMessages(false);
}
// بعد أي ريفريش: الرسايل اللي ما اتبعتتش بترجع في مكانها، وبتتبعت أول ما السوكت يوصل.
async function restoreOutbox() {
  const list = outboxRead();
  if (!list.length) return;
  let restored = 0;
  for (const e of list) {
    if (Date.now() - (e.ts || 0) > OUTBOX_MAX_AGE) { outboxDrop(e.cid); continue; }
    if (findMsgByCid(e.cid)) continue;
    const media = !!(e.kind && e.kind !== 'text');
    const m = { key: 'c' + e.cid, cid: e.cid, from: S.me, to: e.to, text: e.ct, ts: e.ts || Date.now(), kind: 'text', enc: !!e.enc, dec: null, likes: 0, liked: false, mine: true, replyTo: e.replyTo || null };
    // مفاتيح الصور مش بتتحفظ على الجهاز، فالمسترجع بيبان كسطر "ما اتبعتتش" لحد ما يتبعت ويتأكد.
    if (media) m.dec = { t: 'صورة ما اتبعتتش — دوس عشان تبعت تاني' };
    else { try { m.dec = e.enc ? await openSealed(e.to, e.ct) : { t: e.ct }; } catch (err) { m.dec = { t: 'رسالة ما اتبعتتش' }; } }
    if (e.state === 'failed') m.failed = true;
    addMsg(e.to, m);
    setLast(e.to, m);
    if (!m.failed) armAck(m);
    restored++;
  }
  if (restored) { renderContacts(); renderMessages(false); flushOutbox(); }
}
function retrySend(m) {
  if (!m || !m.cid) return;
  const e = outboxRead().find(x => x.cid === m.cid);
  if (!e) { toast('الرسالة دي مش محفوظة عندنا، ابعتها تاني'); return; }
  if (!S.ws || S.ws.readyState !== 1) {
    outboxUpdate(m.cid, { state: 'pending' });
    m.failed = false; m.failReason = null;
    renderMessages(false);
    toast('مفيش اتصال دلوقتي. هنبعت أول ما الشبكة ترجع.');
    return;
  }
  m.failed = false; m.failReason = null;
  outboxUpdate(m.cid, { state: 'pending' });
  renderMessages(false);
  try { wsSend(e.wire || outboxWire(e)); } catch (err) { m.failed = true; renderMessages(false); return; }
  armAck(m);
}
function setConn(state) {
  S.connection = state;
  const s = $('#conn');
  s.textContent = state === 'online' ? '' : state === 'reconnecting' ? 'بنعيد الاتصال…' : 'بنتصل…';
  s.classList.toggle('show', state !== 'online');
  if (S.chat) renderChatHead();
}

function onEvent(d) {
  if (typeof d.type === 'string' && d.type.indexOf('call_') === 0 && onCallEvent(d)) return;
  switch (d.type) {
    case 'hello':
      renderContacts();
      if (S.chat) renderChatHead();
      // مكالمة من لينك التطبيق: بنقبلها أول ما السوكت يفتح
      if (S.call && S.call.fromUrl && !S.call.joined) {
        S.call.joined = true;
        wsSend({ type: 'call_accept', callId: S.call.id });
      }
      break;
    case 'typing_start':
    case 'typing':
      if (d.from === S.chat) { S.typingUntil = Date.now() + 2800; renderChatHead(); setTimeout(renderChatHead, 2900); }
      break;
    case 'typing_stop':
      if (d.from === S.chat) { S.typingUntil = 0; renderChatHead(); }
      break;
    case 'ack': onAck(d); if (window.WaslaPush) WaslaPush.maybeAsk(); break;
    case 'edit': onEditEvent(d.msg); break;
    case 'deleted': onDeletedEvent(d.msg); break;
    case 'bot_password_change': {
      // الكود صح: بنفتح شاشة تغيير الباسورد في التطبيق، والباسورد الجديد بيتكتب هناك.
      openChangePassword();
      break;
    }
    case 'bot_picker': {
      // المساعد بيطلب اختيار بوست من لستة العضو (مش رقم بيتكتب).
      if (d.kind === 'post.delete') openBotPicker();
      break;
    }
    case 'msg_deleted': {
      // السيرفر شال رسالة فيها كلمة سر: بنشيلها من الشاشة على طول.
      for (const [peer, arr] of S.msgs) {
        const i = arr.findIndex(x => x && x.id === d.id);
        if (i >= 0) { arr.splice(i, 1); S.byId.delete(d.id); if (S.chat === peer) renderMessages(false); }
      }
      break;
    }
    case 'reaction': onReactionEvent(d); break;
    case 'timer': onTimerEvent(d); break;
    case 'gone': onGone(d); break;
    case 'pin': onPinEvent(d); break;
    case 'error': onSendError(d); break;
    case 'msg_queued': {
      // السيرفر شايل الرسالة في الطابور بالترتيب: بنمد مهلة التأكيد بدل ما تبان «فشلت».
      const m = findMsgByCid(d.cid);
      if (m && !m.id) armAck(m);
      break;
    }
    case 'message': onIncoming(d.msg); if (window.WaslaPush) WaslaPush.maybeAsk(); break;
    case 'greeting': showGreetingNow(); break;
    case 'mlike': {
      const m = S.byId.get(d.id);
      if (m) { m.likes = d.likes; patchMsgById(d.id); }
      break;
    }
    default:
      if (typeof d.type === 'string' && d.type.startsWith('group_') && window.WaslaGroups) window.WaslaGroups.onEvent(d);
      else if (typeof d.type === 'string' && d.type.startsWith('gcall_')) withGCall(g => g.onEvent(d));
      break;
  }
}

// التحية اللي بتيجي من الإدارة بقت بتوصل على السوكت: اللي فاتح التطبيق بيشوف البوابة في نفس اللحظة،
// واللي مش فاتح هيلاقيها مستنية أول ما يفتح (السيرفر بيرفض أي API طول ما فيه تحية مستنية).
let greetingUp = false;
function showGreetingNow() {
  if (!window.WaslaGate) return;
  if (greetingUp || document.querySelector('.greet-gate')) return;
  greetingUp = true;
  // السوكت بيتقفل شوية البوابة: السيرفر بيرفض اتصال جديد وهو فيه تحية مستنية،
  // فسايبه مفتوح كان هيحاول ويفشل ويطلع شريط "بنعيد الاتصال" ورا البوابة.
  stopSocket();
  const after = () => {
    if (!greetingUp) return;
    greetingUp = false;
    connect();
    loadContacts();
    loadStories();
  };
  window.WaslaGate.show({ onDone: after });
  setTimeout(() => { if (greetingUp) after(); }, 32000);
}

// لافتة «اربط إيميلك»: بتظهر لحد ما يربط الإيميل أو يدوس «بعدين» (وبعدها بتفضل مخفية على الجهاز ده).
function mailNudgeState() { try { return localStorage.getItem('wasla.mailNudge.' + (S.me || '')) === 'off'; } catch (e) { return false; } }
function paintMailNudge() {
  const box = $('#mailNudge');
  if (!box) return;
  const show = !!S.me && S.meEmail === false && !mailNudgeState();
  box.classList.toggle('hidden', !show);
}
function mailNudgeHide() { try { localStorage.setItem('wasla.mailNudge.' + (S.me || ''), 'off'); } catch (e) { /* ignore */ } paintMailNudge(); }

/* ---------- شريط المهلة: حساب من غير إيميل ---------- */
// الشريط فوق كل الشاشات، مش بيتقفل، وببيعرض الوقت الباقي لحد الموعد النهائي اللي جاي من السيرفر.
const EMAIL_UNITS = { day: ['يوم', 'يومين', 'أيام', 'يوم'], hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'], minute: ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'], second: ['ثانية', 'ثانيتين', 'ثواني', 'ثانية'] };
function arUnit(n, forms) {
  if (n === 1) return forms[0];
  if (n === 2) return forms[1];
  if (n >= 3 && n <= 10) return arNum(n) + ' ' + forms[2];
  return arNum(n) + ' ' + forms[3];
}
// كل الوحدات اللي فاضلة: يوم وساعة ودقيقة وثانية، وبنسيب الوحدات اللي فوق لوحدها لو صفر.
function emailLeftText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s <= 0) return '';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const parts = [];
  // الوحدات اللي قيمتها صفر مبتظهرش (عشان مايبقاش "و٠ دقيقة")، والثواني دايمًا موجودة.
  if (d > 0) parts.push(arUnit(d, EMAIL_UNITS.day));
  if (h > 0) parts.push(arUnit(h, EMAIL_UNITS.hour));
  if (m > 0) parts.push(arUnit(m, EMAIL_UNITS.minute));
  parts.push(arUnit(sec, EMAIL_UNITS.second));
  return parts.join(' و');
}
let emailBarTimer = 0;
function paintEmailBar() {
  const bar = $('#emailBar');
  if (!bar) return;
  const show = !!S.me && S.meEmail === false && !!S.mailDeadline;
  bar.classList.toggle('hidden', !show);
  if (!show) {
    if (emailBarTimer) { clearInterval(emailBarTimer); emailBarTimer = 0; }
    return;
  }
  const tick = () => {
    const txt = $('#emailBarTxt');
    if (!txt) return;
    const left = S.mailDeadline - Date.now();
    if (left > 0) txt.textContent = 'حسابك مش مربوط بإيميل. اربط إيميلك وأكّده، وإلا الحساب هيتحذف بكل محتواه. باقي ' + emailLeftText(left) + '.';
    else txt.textContent = 'حسابك مش مربوط بإيميل، والوقت خلص. الحساب هيتحذف بكل محتواه.';
  };
  tick();
  if (!emailBarTimer) emailBarTimer = setInterval(tick, 1000);
}

/* ---------- لوحة ربط الإيميل من الشريط: نفس مسار الكود ---------- */
function openEmailSheet() {
  const sheet = $('#emailSheet');
  if (!sheet) return;
  $('#emailSheetAsk').classList.remove('hidden');
  $('#emailSheetCode').classList.add('hidden');
  $('#emailSheetErr').textContent = '';
  $('#emailSheetCodeErr').textContent = '';
  $('#emailSheetIn').value = '';
  sheet.classList.remove('hidden');
  setTimeout(() => $('#emailSheetIn').focus(), 50);
}
function closeEmailSheet() { const s = $('#emailSheet'); if (s) s.classList.add('hidden'); }
async function emailSheetSend() {
  const email = $('#emailSheetIn').value.trim();
  const err = $('#emailSheetErr');
  err.textContent = '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return (err.textContent = ERR.bad_email);
  const btn = $('#emailSheetSend');
  btn.disabled = true;
  let cooling = false;
  try {
    const r = await api('POST', '/api/account/email/start', { email });
    S.mailEmail = email;
    $('#emailSheetTo').textContent = (r && r.to) || email;
    $('#emailSheetCodeIn').value = '';
    $('#emailSheetAsk').classList.add('hidden');
    $('#emailSheetCode').classList.remove('hidden');
    setTimeout(() => $('#emailSheetCodeIn').focus(), 50);
  } catch (e) {
    const wait = cooldownSec(e);
    if (wait) { cooling = true; startResendCooldown(btn, err, wait); return; }
    const fix = mailTypo(email);
    err.textContent = mailErrText(e) + (fix ? ' (هو العنوان مكتوب صح؟ تقصد ' + fix + '؟)' : '');
  } finally {
    if (!cooling) btn.disabled = false;
  }
}
async function emailSheetResend() {
  const btn = $('#emailSheetResend');
  if (btn && btn.disabled) return;
  $('#emailSheetCodeErr').textContent = '';
  try {
    const r = await api('POST', '/api/account/email/start', { email: S.mailEmail });
    if (r && r.to) $('#emailSheetTo').textContent = r.to;
    toast('الكود اتبعت تاني');
  } catch (e) {
    const wait = cooldownSec(e);
    if (wait) return startResendCooldown(btn, $('#emailSheetCodeErr'), wait);
    $('#emailSheetCodeErr').textContent = mailErrText(e);
  }
}
async function emailSheetConfirm() {
  const code = $('#emailSheetCodeIn').value.trim();
  const err = $('#emailSheetCodeErr');
  err.textContent = '';
  if (!/^\d{6}$/.test(code)) return (err.textContent = 'الكود 6 أرقام');
  const btn = $('#emailSheetConfirm');
  btn.disabled = true;
  try {
    await api('POST', '/api/account/email/confirm', { code });
    S.meEmail = true;
    S.verifyRequired = false;
    S.mailDeadline = null;
    S.mailEmail = null;
    closeEmailSheet();
    paintEmailBar();
    paintMailNudge();
    toast('الإيميل اتأكد');
  } catch (e) {
    err.textContent = mailErrText(e);
  } finally { btn.disabled = false; }
}

/* ---------- إشعار "رقم الهاتف اختياري": مرة واحدة لكل حساب قديم ---------- */
// السيرفر هو اللي بيقول تعرض ولا لأ (حساب قديم، من غير رقم، ولسه ما جاوبش)، والجواب بيتسجل هناك،
// فالإشعار مش بيرجع تاني على أي جهاز. حسابات التسجيل الجديد مش بتشوفه خالص.
let phoneNoticeAsked = false;
async function checkPhoneNotice() {
  if (phoneNoticeAsked || !S.me) return;
  phoneNoticeAsked = true;
  let r;
  try { r = await api('GET', '/api/phone-notice'); } catch (e) { phoneNoticeAsked = false; return; }
  if (r && r.show) openPhoneSheet();
}
function openPhoneSheet() {
  const sheet = $('#phoneSheet');
  if (!sheet) return;
  $('#phoneSheetAsk').classList.remove('hidden');
  $('#phoneSheetForm').classList.add('hidden');
  $('#phoneSheetErr').textContent = '';
  $('#phoneSheetIn').value = '';
  sheet.classList.remove('hidden');
}
function closePhoneSheet() { const s = $('#phoneSheet'); if (s) s.classList.add('hidden'); }
function phoneSheetAddOpen() {
  $('#phoneSheetAsk').classList.add('hidden');
  $('#phoneSheetForm').classList.remove('hidden');
  $('#phoneSheetErr').textContent = '';
  setTimeout(() => $('#phoneSheetIn').focus(), 50);
}
// choice: 'add' بتحفظ الرقم على الحساب فعلًا، 'skip' بتقفل الإشعار من غير أي تغيير على الحساب.
// الاتنين بيتسجلوا على السيرفر، فالإشعار مش بيرجع.
async function phoneNoticeAnswer(choice) {
  const err = $('#phoneSheetErr');
  err.textContent = '';
  const body = { choice };
  if (choice === 'add') {
    const phone = $('#phoneSheetIn').value.trim();
    if (!phone) return (err.textContent = 'اكتب رقم الهاتف، أو اختار «سيبه زي ما هو».');
    body.phone = phone;
  }
  const btn = choice === 'add' ? $('#phoneSheetSave') : $('#phoneSheetSkip');
  btn.disabled = true;
  try {
    const r = await api('POST', '/api/phone-notice', body);
    closePhoneSheet();
    if (r && r.phone) toast('الرقم اتحفظ على حسابك');
  } catch (e) {
    if (choice === 'add') err.textContent = errText(e);
  } finally { btn.disabled = false; }
}

function lastOf(peer) {
  const list = S.msgs.get(peer) || [];
  return list.length ? list[list.length - 1] : null;
}
function peerOf(m) { return m.from === S.me ? m.to : m.from; }
function addMsg(peer, m) {
  if (!S.msgs.has(peer)) S.msgs.set(peer, []);
  S.msgs.get(peer).push(m);
  if (m.id) S.byId.set(m.id, m);
}

// الرسايل الجاية بتتعالج بالدور: فك التشفير async، ومن غير الطابور ده رسالة فكّها أبطأ كانت بتتحط بعد اللي بعدها
// (اتشاف في jump-new-ui تحت الضغط: 1,4,5,6,2,3). الطابور مابيستناش الشبكة، بيستنى فك التشفير بس.
function onIncoming(msg) {
  const prev = S.inChain || Promise.resolve();
  const run = prev.then(() => onIncomingNow(msg)).catch(e => { try { console.warn('incoming', e); } catch (x) {} });
  S.inChain = run;
  return run;
}
async function onIncomingNow(msg) {
  const peer = msg.from;
  const m = { ...msg, key: 'm' + msg.id, mine: false };
  await ensureDec(m);
  if (m.id && S.byId.has(m.id)) return; // نفس الرسالة وصلت مرتين (إعادة اتصال): مفيش تكرار
  addMsg(peer, m);
  const info = S.contactInfo.get(peer);
  setLast(peer, m);
  if (S.chat === peer && document.visibilityState === 'visible') {
    // Only follow the new message when the reader is already at the bottom; far up in history, keep their place.
    renderMessages(false);
    if (chatCanMarkRead(peer)) markChatViewed(peer);
    else {
      if (info) info.unread = (info.unread || 0) + 1;
      renderContacts();
    }
  } else {
    if (info) info.unread = (info.unread || 0) + 1;
    renderContacts();
    if (!S.chat && !info) loadContacts();
    toast('رسالة جديدة من @' + peer);
  }
}

function onAck(d) {
  const list = S.msgs.get(S.chat) || [];
  clearAck(d.cid);
  outboxDrop(d.cid);
  let m = null;
  for (const arr of S.msgs.values()) { const f = arr.find(x => x.cid === d.cid); if (f) { m = f; break; } }
  if (!m) return;
  m.id = d.msg.id;
  m.ts = d.msg.ts;
  m.from = d.msg.from; m.to = d.msg.to;
  m.voice = d.msg.voice || m.voice;
  if (d.msg.photos) m.photos = d.msg.photos;
  m.failed = false;
  m.wire = null;
  // رسالة وسائط رجعت من صندوق الصادر كانت سطر مؤقت: بعد الـack بنجيب شكلها الحقيقي ونفكها على الجهاز.
  if (d.msg && d.msg.kind && m.kind !== d.msg.kind) {
    m.kind = d.msg.kind;
    if (d.msg.voice) m.voice = d.msg.voice;
    if (d.msg.photos) m.photos = d.msg.photos;
    m.text = d.msg.text;
    m.dec = null;
    try { ensureDec(m).then(() => renderMessages(false)).catch(() => {}); } catch (e) { /* يفضل السطر المؤقت */ }
  }
  S.byId.set(m.id, m);
  setLast(peerOf(m), m);
  renderContacts();
  if (list.includes(m)) renderMessages(false);
}
function onSendError(d) {
  if (!d.cid) return;
  if (String(d.code || '').startsWith('bot_')) outboxDrop(d.cid);
  // ضغط كتير في ثواني: السيرفر بيقول استنى قد إيه، فالرسالة بتفضل «بتتبعت» وبتتعاد لوحدها (لحد ٦ مرات).
  if (d.code === 'rate_limited' && d.retryMs) {
    const e = outboxRead().find(x => x.cid === d.cid);
    if (e && (e.rlTries || 0) < 6) {
      outboxUpdate(d.cid, { rlTries: (e.rlTries || 0) + 1, state: 'pending' });
      clearAck(d.cid);
      setTimeout(() => {
        const cur = outboxRead().find(x => x.cid === d.cid);
        if (!cur) return;
        const m = findMsgByCid(d.cid);
        if (m && m.id) return;
        try { wsSend(cur.wire || outboxWire(cur)); } catch (err) { /* السوكت هيرجع ويبعت */ }
        if (m) armAck(m);
      }, Math.min(15000, Number(d.retryMs) || 2000) + Math.floor(Math.random() * 400));
      return;
    }
  }
  clearAck(d.cid);
  outboxUpdate(d.cid, { state: 'failed' });
  for (const arr of S.msgs.values()) {
    const m = arr.find(x => x.cid === d.cid);
    if (m) { m.failed = true; m.wire = null; m.failReason = d.code; renderMessages(false); }
  }
  toast(ERR[d.code] || (d.code === 'not_contact' ? 'الشخص ده مش في جهات اتصالك' : d.code === 'blocked' ? 'الحظر مانع الرسالة دي' : 'الرسالة ما اتبعتتش، جرب تاني'));
}
// ---------- contacts and search ----------
async function loadContacts() {
  try {
    const r = await api('GET', '/api/contacts');
    S.contacts = r.contacts;
    S.contactInfo = new Map(r.contacts.map(c => [c.username, c]));
    renderContacts();
    if (S.chat) renderChatHead();
  } catch (e) { /* offline: the list stays as it was */ }
}

// مقاس الصورة اللي بنطلبه من السيرفر: النسخ المصغّرة بتوفر بيانات كتير على الموبايل.
function sized(url, w) {
  if (!url || typeof url !== 'string') return url;
  if (url.indexOf('/uploads/') !== 0) return url;
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'w=' + w;
}
// srcset: المتصفح يختار المقاس بنفسه على حسب عرض الشاشة وكثافة البكسل.
function srcsetFor(url) {
  if (!url || typeof url !== 'string') return null;
  if (url.indexOf('/uploads/') !== 0) return null;
  return sized(url, 400) + ' 400w, ' + sized(url, 800) + ' 800w';
}
const PREVIEW_LABEL = { photo: 'صورة', photos: 'صور', voice: 'رسالة صوتية', reel: 'فيديو' };
// رسالة صورة بتيجي من السيرفر نصها معرّف ملف طويل (hex). ده مش كلام يظهر في القايمة.
function isBareId(s) { return /^[0-9a-f]{16,}$/i.test(String(s || '').replace(/^\.\.\./, '').trim()); }
// لينك لوحده مش معاينة: بدل ما القايمة توري عنوان طويل أو توكن، نكتب نوعه.
function linkLabel(t) {
  let u;
  try { u = new URL(t); } catch (e) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (u.host === location.host && /^\/p\//.test(u.pathname)) return 'منشور';
  if (u.host === location.host && /^\/reels?\/?/.test(u.pathname)) return 'ريل';
  return 'رابط';
}
function previewOf(c) {
  if (!c.last) return 'ابدأ أول رسالة';
  const label = PREVIEW_LABEL[c.last.kind];
  if (label) return label;
  const t = c.last.enc ? c.lastDec : c.last.text;
  if (!t) return c.last.enc ? 'رسالة مشفرة' : 'رسالة';
  const link = linkLabel(t);
  if (link) return link;
  if (isBareId(t)) return 'رسالة';
  return t;
}
// Keeps the contact preview in step with the newest message (decrypted text when encrypted).
function setLast(peer, m) {
  const info = S.contactInfo.get(peer);
  if (!info) return;
  info.last = { text: m.text, ts: m.ts, mine: m.from === S.me, enc: !!m.enc, kind: m.kind || 'text' };
  info.lastDec = m.kind === 'voice' ? 'رسالة صوتية' : (m.dec ? m.dec.t : null);
}

function chatFilterOk(c) {
  if (S.chatFilter === 'unread') return c.unread > 0;
  if (S.chatFilter === 'voice') return !!c.last && c.last.kind === 'voice';
  return true;
}
function renderContacts() {
  const box = $('#contacts');
  const items = S.contacts.filter(chatFilterOk);
  syncList(box, items, c => 'c:' + c.username,
    c => [c.unread, c.last ? c.last.ts : 0, previewOf(c), S.chat === c.username ? 1 : 0].join('|'),
    c => {
      const row = el('button', { class: 'contact' + (S.chat === c.username ? ' on' : ''), type: 'button', onclick: () => openChat(c.username) }, [
        el('span', { class: 'avatar', onclick: (e) => { e.stopPropagation(); openProfile(c.username); } }, c.avatar ? [el('img', { src: sized(c.avatar, 128), alt: '' })] : [initial(c.name)]),
        el('span', { class: 'cinfo' }, [
          // الاسم بيفتح المحادثة زي الصف كله. البروفايل من الصورة بس.
          el('b', { text: (c.name || atUser(c.username)) + (c.isBot ? ' (بوت)' : '') }),
          el('small', { text: previewOf(c) }),
        ]),
        el('span', { class: 'cmeta' }, [
          c.last ? el('small', { text: fmtTime(c.last.ts) }) : null,
          c.unread ? el('span', { class: 'badge', text: String(c.unread) }) : null,
        ]),
      ]);
      return row;
    });
  $('#contactsEmpty').classList.toggle('hidden', items.length > 0);
  $('#contactsEmpty').textContent = S.contacts.length ? 'مفيش محادثات في الفلتر ده.' : 'لسه مفيش جهات اتصال. ابحث عن اسم مستخدم وضيفه.';
  // Encrypted previews are decrypted once per contact, then cached on the contact row.
  for (const c of items) {
    if (c.last && c.last.enc && c.last.kind !== 'voice' && c.lastDec === undefined && !c.decTried) decryptLast(c);
  }
}
async function decryptLast(c) {
  c.decTried = true;
  try {
    const r = await api('GET', '/api/messages?with=' + encodeURIComponent(c.username));
    const m = r.messages[r.messages.length - 1];
    if (!m) return;
    const x = { ...m, mine: m.from === S.me };
    await ensureDec(x);
    c.lastDec = x.dec ? x.dec.t : null;
    renderContacts();
  } catch (e) { c.lastDec = 'رسالة مشفرة'; renderContacts(); }
}

async function addContact(username) {
  try {
    await api('POST', '/api/contacts', { username });
    await loadContacts();
    openChat(username);
  } catch (e) { toast(errText(e)); }
}

// ---------- chat ----------
function openChat(peer) {
  saveRoute({ tab: 'chat', peer: String(peer) });
  S._wpSig = null;
  closeChatSearch(); // البحث بتاع محادثة قديمة مايفضلش مفتوح على محادثة تانية
  clearCtx();
  stopTyping(true);
  S.chat = peer;
  S.chatOpenedAt = Date.now();
  S.win.delete(peer);
  S.typingUntil = 0;
  const info = S.contactInfo.get(peer);
  $('#chatCol').classList.add('open');
  $('#peerName').textContent = (info && info.name) || atUser(peer);
  $('#peerName').title = atUser(peer);
  $('#peerName').onclick = () => openProfile(peer);
  $('#peerAv').onclick = () => openProfile(peer);
  renderPinBar();
  $('#peerAv').textContent = initial((info && info.name) || peer);
  api('GET', '/api/profile/' + encodeURIComponent(peer)).then(r => {
    const a = r && r.profile && r.profile.avatar;
    if (a && S.chat === peer) $('#peerAv').replaceChildren(el('img', { src: a, alt: '' }));
  }).catch(() => {});
  const bot = info && info.isBot;
  S.botState = null;
  $('#micBtn').disabled = !!bot;
  $('#micBtn').title = bot ? 'البوت مش بيسمع الصوت' : 'سجّل رسالة صوتية';
  $('#msgs').replaceChildren();
  renderChatHead();
  if (bot) refreshBotStatus(peer);
  setTimerUi();
  if (!S.loaded.has(peer)) loadHistory(peer);
  else { renderMessages(true); markChatViewed(peer); }
  renderContacts();
  setTimeout(() => $('#msgInput').focus({ preventScroll: true }), 60);
}
function closeChat() {
  stopTyping(true);
  S.chat = null;
  saveRoute({ tab: 'chat' });
  $('#chatCol').classList.remove('open');
  renderContacts();
}

async function loadHistory(peer) {
  if (S.historyBusy.has(peer)) return;
  S.historyBusy.add(peer);
  const idsAtStart = new Set((S.msgs.get(peer) || []).filter(x => x && x.id != null && Number.isFinite(Number(x.id))).map(x => Number(x.id)));
  try {
    const r = await api('GET', '/api/messages?with=' + encodeURIComponent(peer) + '&limit=50');
    const list = [];
    for (const m of r.messages) {
      const x = { ...m, key: 'm' + m.id, mine: m.from === S.me };
      await ensureDec(x);
      list.push(x);
    }
    const merged = chatRecovery.mergeHistory(list, S.msgs.get(peer) || [], idsAtStart);
    S.msgs.set(peer, merged);
    S.loaded.add(peer);
    if (r.timer !== undefined) S.timers.set(peer, r.timer);
    S.pinnedByPeer.set(peer, r.pinned && r.pinned.id ? r.pinned.id : null);
    S.pinnedMsgByPeer.set(peer, r.pinned || null);
    if (S.chat === peer) setTimerUi();
    for (const x of merged) if (x.id) S.byId.set(x.id, x);
    if (S.chat === peer) { renderMessages(true); renderPinBar(); }
  } catch (e) { toast(errText(e)); }
  finally {
    S.historyBusy.delete(peer);
    if (S.chat === peer && S.loaded.has(peer)) markChatViewed(peer);
  }
}

/* ---------- بحث جوه المحادثة الواحدة ----------
   الرسايل الخاصة بتتفك على الجهاز، فالبحث هنا محلي بالكامل: ولا كلمة من اللي بتتكتب
   في خانة البحث بتروح السيرفر. بنفتش في اللي متحمّل، وبنقدر نجيب الأقدم لو النتيجة مش موجودة. */
const CHAT_SEARCH_MAX = 60;
function chatSearchNorm(v) {
  return String(v || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')  // تشكيل وتطويل
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')  // أ إ آ ٱ → ا
    .replace(/\u0649/g, '\u064A')  // ى → ي
    .replace(/\u0629/g, '\u0647')  // ة → ه
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
function chatSearchBody(m) {
  if (!m || m.deleted) return '';
  const bits = [];
  if (m.dec && m.dec.t) bits.push(m.dec.t);
  if (m.dec && m.dec.cap) bits.push(m.dec.cap);
  return bits.join(' ');
}
function chatSearchSnippet(text, q) {
  const t = String(text || '');
  const at = chatSearchNorm(t).indexOf(q);
  if (at < 0) return t.slice(0, 90);
  // المقارنة بعد التطبيع ممكن تزحزح المواضع حرف أو اتنين، فبناخد نافذة حوالين المكان.
  const from = Math.max(0, at - 25);
  return (from > 0 ? '…' : '') + t.slice(from, from + 90);
}
function ensureChatSearchUi() {
  const head = document.querySelector('.chat-head');
  const msgs = document.getElementById('msgs');
  if (!head || !msgs) return null;
  if (!document.getElementById('chatSearchBtn')) {
    const btn = el('button', { id: 'chatSearchBtn', class: 'icon-btn chat-search-btn', type: 'button', 'aria-label': 'بحث في المحادثة', title: 'بحث في المحادثة', 'aria-expanded': 'false' });
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>';
    const callBtn = document.getElementById('callBtn');
    head.insertBefore(btn, callBtn || null);
    btn.addEventListener('click', () => { if (document.getElementById('chatSearch').classList.contains('hidden')) openChatSearch(); else closeChatSearch(); });
  }
  if (!document.getElementById('chatSearch')) {
    const input = el('input', { id: 'chatSearchInput', type: 'search', placeholder: 'دوّر في المحادثة دي…', 'aria-label': 'بحث في المحادثة', enterkeyhint: 'search', maxlength: '80' });
    const more = el('button', { id: 'chatSearchMore', class: 'chat-search-more hidden', type: 'button', text: 'دوّر في الرسايل الأقدم' });
    const list = el('div', { id: 'chatSearchList', class: 'chat-search-list', role: 'list' });
    const close = el('button', { id: 'chatSearchClose', class: 'chat-search-x', type: 'button', 'aria-label': 'اقفل البحث', text: '×' });
    const panel = el('section', { id: 'chatSearch', class: 'chat-search hidden', role: 'search', 'aria-label': 'بحث في المحادثة' }, [
      el('div', { class: 'chat-search-row' }, [input, close]),
      el('div', { class: 'chat-search-meta', id: 'chatSearchMeta' }),
      list,
      more,
    ]);
    msgs.parentElement.insertBefore(panel, msgs);
    input.addEventListener('input', () => { clearTimeout(ensureChatSearchUi._t); ensureChatSearchUi._t = setTimeout(() => runChatSearch(false), 180); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeChatSearch(); });
    close.addEventListener('click', () => closeChatSearch());
    more.addEventListener('click', () => runChatSearch(true));
  }
  return document.getElementById('chatSearch');
}
function openChatSearch() {
  const panel = ensureChatSearchUi();
  if (!panel) return;
  panel.classList.remove('hidden');
  const btn = document.getElementById('chatSearchBtn');
  if (btn) btn.setAttribute('aria-expanded', 'true');
  const input = document.getElementById('chatSearchInput');
  if (input) { input.value = ''; input.focus(); }
  document.getElementById('chatSearchList').replaceChildren();
  document.getElementById('chatSearchMeta').textContent = 'اكتب كلمة وهندوّر في الرسايل اللي متحمّلة على الجهاز.';
  document.getElementById('chatSearchMore').classList.add('hidden');
}
function closeChatSearch() {
  const panel = document.getElementById('chatSearch');
  if (panel) panel.classList.add('hidden');
  const btn = document.getElementById('chatSearchBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
function chatSearchMatches(peer, q) {
  const out = [];
  for (const m of (S.msgs.get(peer) || [])) {
    const body = chatSearchBody(m);
    if (!body) continue;
    if (chatSearchNorm(body).indexOf(q) >= 0) out.push({ m, body });
  }
  return out;
}
function paintChatSearchResults(peer, q, hits, canLoadOlder) {
  const list = document.getElementById('chatSearchList');
  const meta = document.getElementById('chatSearchMeta');
  const more = document.getElementById('chatSearchMore');
  if (!list) return;
  const rows = hits.slice(0, CHAT_SEARCH_MAX).map(({ m, body }) => el('button', {
    class: 'chat-search-hit', type: 'button', role: 'listitem',
    onclick: () => { closeChatSearch(); jumpToMsg(m.id); },
  }, [
    el('span', { class: 'chat-search-when', text: fmtDay(m.ts) }),
    el('span', { class: 'chat-search-txt', text: chatSearchSnippet(body, q) }),
  ]));
  list.replaceChildren(...rows);
  const n = hits.length;
  meta.textContent = n ? ('لقيت ' + n + ' رسالة' + (n > CHAT_SEARCH_MAX ? ' — بنعرض أول ' + CHAT_SEARCH_MAX : ''))
    : (canLoadOlder ? 'مفيش نتيجة في اللي متحمّل. جرّب تدوّر في الأقدم.' : 'مفيش رسالة فيها الكلمة دي.');
  more.classList.toggle('hidden', !(canLoadOlder && !n));
}
async function runChatSearch(loadOlderFirst) {
  const peer = S.chat;
  if (!peer) return;
  const input = document.getElementById('chatSearchInput');
  const q = chatSearchNorm(input && input.value);
  const meta = document.getElementById('chatSearchMeta');
  if (!q) { document.getElementById('chatSearchList').replaceChildren(); if (meta) meta.textContent = 'اكتب كلمة وهندوّر في الرسايل اللي متحمّلة على الجهاز.'; document.getElementById('chatSearchMore').classList.add('hidden'); return; }
  let hits = chatSearchMatches(peer, q);
  if (loadOlderFirst || !hits.length) {
    // بنجيب صفحات أقدم بالتدريج (بحد أقصى ١٢ صفحة) لحد ما نلاقي حاجة أو نوصل لأول المحادثة.
    for (let i = 0; i < 12 && !hits.length && !S.noMore.has(peer); i++) {
      if (meta) meta.textContent = 'بندوّر في الرسايل الأقدم…';
      const before = (S.msgs.get(peer) || []).filter((m) => m && m.id).length;
      await loadOlder(peer);
      const after = (S.msgs.get(peer) || []).filter((m) => m && m.id).length;
      hits = chatSearchMatches(peer, q);
      if (after === before && !hits.length) break;
    }
  }
  if (S.chat !== peer) return; // المستخدم غيّر المحادثة وهو بيدوّر
  paintChatSearchResults(peer, q, hits, !S.noMore.has(peer));
}

/* الرسايل الأقدم: الشات كان بيقف عند آخر 50 رسالة ومفيش طريقة تقرا اللي قبلهم.
   لما المستخدم يوصل لأول القايمة بنجيب الصفحة اللي قبلها، وبنحافظ على مكان السكرول. */
function showOlderLoading(on) {
  const box = $('#msgs');
  if (!box) return;
  const have = box.querySelector('.older-loading');
  if (on) {
    if (have) return;
    const row = el('div', { class: 'row theirs older-loading' }, [el('div', { class: 'bubble' }, [el('p', { class: 'txt gone-txt', text: 'بنجيب الرسايل الأقدم…' })])]);
    box.insertBefore(row, box.firstElementChild);
  } else if (have) have.remove();
}

// تصدير المحادثة: كل الصفحات بتتسحب وتتفك على الجهاز ده، والملف بيتعمل هنا. ولا حرف واضح بيروح السيرفر.
async function exportPeerChat(peer) {
  if (!peer) return;
  toast('بجهّز الملف...');
  try {
    let before = 0, rows = [], guard = 0;
    for (;;) {
      const r = await api('GET', '/api/messages?with=' + encodeURIComponent(peer) + '&limit=50' + (before ? '&before=' + before : ''));
      const page = r.messages || [];
      if (!page.length) break;
      rows = page.concat(rows);
      before = page[0].id;
      if (page.length < 50 || ++guard > 400) break;
    }
    const info = S.contactInfo.get(peer) || {};
    const peerName = info.name || peer;
    const lines = ['محادثة مع: ' + peerName + ' (@' + peer + ')', 'اتصدّرت: ' + new Date().toLocaleString(dateLocale() + '-u-nu-latn'), ''];
    for (const m of rows) {
      const x = S.byId.get(m.id) || { ...m };
      await ensureDec(x);
      let t = '';
      if (m.deleted) t = '(رسالة اتمسحت)';
      else if (m.kind === 'voice') t = '(رسالة صوتية)';
      else if (m.kind === 'photo') t = '(صورة)' + (x.dec && x.dec.t ? ' ' + x.dec.t : '');
      else if (m.kind === 'photos') t = '(صور)' + (x.dec && x.dec.t ? ' ' + x.dec.t : '');
      else if (m.kind === 'file') t = '📎 ' + ((x.dec && x.dec.f && x.dec.f.n) || 'ملف');
      else if (m.kind === 'reel') t = '(ريل)';
      else if (m.kind === 'wallpaper') continue;
      else t = (x.dec && x.dec.t) || '';
      const who = m.from === S.me ? 'انت' : peerName;
      const when = new Date(m.ts).toLocaleString(dateLocale() + '-u-nu-latn', { dateStyle: 'short', timeStyle: 'short' });
      lines.push('[' + when + '] ' + who + ': ' + t);
    }
    const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'wasla-' + String(peer).replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) + '.txt' });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('اتحفظ الملف');
  } catch (e) { toast(errText(e)); }
}

async function loadOlder(peer) {
  if (!peer || S.historyBusy.has(peer) || S.noMore.has(peer)) return;
  const cur = S.msgs.get(peer) || [];
  const oldest = cur.find(m => m.id);
  if (!oldest) return;
  S.historyBusy.add(peer);
  const box = $('#msgs');
  const prevH = box.scrollHeight, prevTop = box.scrollTop;
  showOlderLoading(true);
  try {
    const r = await api('GET', '/api/messages?with=' + encodeURIComponent(peer) + '&limit=50&before=' + oldest.id);
    const got = [];
    for (const m of r.messages) {
      const x = { ...m, key: 'm' + m.id, mine: m.from === S.me };
      await ensureDec(x);
      got.push(x);
    }
    if (!got.length) { S.noMore.add(peer); return; }
    const now = S.msgs.get(peer) || [];
    S.msgs.set(peer, got.concat(now));
    for (const x of got) S.byId.set(x.id, x);
    S.win.set(peer, (S.win.get(peer) || WaslaChatRows.WINDOW) + got.length);
    if (S.chat === peer) {
      renderMessages(false);
      box.scrollTop = box.scrollHeight - prevH + prevTop;
    }
  } catch (e) { /* الشبكة قطعت: السكرول التاني بيحاول تاني */ }
  finally { S.historyBusy.delete(peer); showOlderLoading(false); }
}

function chatCanMarkRead(peer) {
  const box = $('#msgs');
  const pane = $('#paneChat');
  const chat = $('#chatCol');
  return chatRecovery.canMarkRead({
    selected: !!(peer && S.chat === peer && pane && pane.classList.contains('on')),
    tab: S.tab,
    pageVisible: document.visibilityState === 'visible',
    chatOpen: !!(chat && chat.classList.contains('open')),
    atBottom: !!(box && box.scrollHeight - box.scrollTop - box.clientHeight <= 32),
    gateOpen: !!document.querySelector('.greet-gate'),
  });
}

function onMsgsScroll() {
  const box = $('#msgs');
  if (!box || !S.chat) return;
  if (Date.now() - S.chatOpenedAt < 800) return;
  if (box.scrollTop <= 80) {
    const all = S.msgs.get(S.chat) || [];
    if ((S.win.get(S.chat) || WaslaChatRows.WINDOW) < all.length) revealOlderRows();
    else loadOlder(S.chat);
  }
  if (chatCanMarkRead(S.chat)) markChatViewed(S.chat);
}

// Draws a few more of the rows we already have, before asking the server for older ones.
function revealOlderRows() {
  const box = $('#msgs');
  const all = S.msgs.get(S.chat) || [];
  const prevH = box.scrollHeight, prevTop = box.scrollTop;
  S.win.set(S.chat, Math.min(all.length, (S.win.get(S.chat) || WaslaChatRows.WINDOW) + WaslaChatRows.STEP));
  renderMessages(false);
  box.scrollTop = box.scrollHeight - prevH + prevTop;
}

// The row for a message, drawn first if it is older than the rows currently shown.
function rowForMsg(id) {
  const found = document.querySelector('[data-mid="' + id + '"]');
  if (found || !S.chat) return found;
  const all = S.msgs.get(S.chat) || [];
  const idx = all.findIndex(m => m.id === id);
  if (idx < 0) return null;
  S.win.set(S.chat, Math.max(S.win.get(S.chat) || 0, all.length - idx));
  renderMessages(false);
  return document.querySelector('[data-mid="' + id + '"]');
}

async function markChatViewed(peer) {
  if (!S.loaded.has(peer) || S.historyBusy.has(peer) || !chatCanMarkRead(peer)) return;
  if (S.readBusy.has(peer)) { S.readAgain.add(peer); return; }
  S.readBusy.add(peer);
  try {
    const r = await api('POST', '/api/chats/' + encodeURIComponent(peer) + '/read', {});
    const info = S.contactInfo.get(peer);
    if (info) info.unread = r.unread;
    renderContacts();
  } catch (e) { /* keep the existing badge when offline */ }
  finally {
    S.readBusy.delete(peer);
    if (S.readAgain.delete(peer)) queueMicrotask(() => markChatViewed(peer));
  }
}


// ---------- مكالمة فيديو من جوه الشات ----------
// الزرار في هيدر الشات بيبعت call_invite، والسيرفر بيرن على الطرف التاني. أول ما يقبل،
// السيرفر بيعمل غرفة والاتنين بيفتحوا /vc?call=<id> ويكمّلوا على نفس مسار WebRTC بتاع الفيديو.
let ringCtx = null, ringTimer = null;
function callAvatar(username) {
  const box = $('#csAv');
  if (!box) return;
  box.replaceChildren(document.createTextNode(initial(username)));
  api('GET', '/api/profile/' + encodeURIComponent(username)).then(r => {
    const a = r && r.profile && r.profile.avatar;
    if (a && S.call && S.call.peer === username) box.replaceChildren(el('img', { src: a, alt: '' }));
  }).catch(() => {});
}
// أصوات المكالمة من غير ملفات صوت (Web Audio):
// - طالع: نغمة الانتظار المصرية 425Hz، ثانية شغالة و٤ ساكتة.
// - داخل: رنة بنغمتين بتتكرر كل ثانيتين + اهتزاز على الأجهزة اللي بتدعمه.
// - مشغول/اترفض: 425Hz نص ثانية ونص ثانية سكوت ٤ مرات.
function ringAC() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ringCtx = ringCtx || new AC();
  if (ringCtx.state === 'suspended') { try { ringCtx.resume(); } catch (e) { /* محتاج لمسة */ } }
  return ringCtx;
}
function tone(freq, start, dur, vol) {
  try {
    const ac = ringCtx, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    o.connect(g); g.connect(ac.destination);
    const t = ac.currentTime + start;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.03);
    g.gain.setValueAtTime(vol, t + Math.max(0.04, dur - 0.05));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.start(t); o.stop(t + dur + 0.02);
  } catch (e) { /* الصوت اتقفل */ }
}
function ringStart(dir) {
  ringStop();
  try {
    if (!ringAC()) return;
    const incoming = dir === 'in';
    const cycle = incoming
      ? () => { tone(784, 0, 0.35, 0.12); tone(659, 0.4, 0.35, 0.12); try { if (navigator.vibrate) navigator.vibrate([400, 200, 400]); } catch (e) {} }
      : () => tone(425, 0, 1, 0.07);
    cycle();
    ringTimer = setInterval(cycle, incoming ? 2000 : 5000);
  } catch (e) { /* الصوت مش متاح */ }
}
function busyTone() {
  ringStop();
  try { if (!ringAC()) return; for (let i = 0; i < 4; i++) tone(425, i, 0.5, 0.07); } catch (e) {}
}
function ringStop() { clearInterval(ringTimer); ringTimer = null; try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {} }
function showCallSheet(o) {
  const sh = $('#callSheet');
  if (!sh) return false;
  const card = sh.querySelector('.cs-card');
  $('#csName').textContent = atUser(o.peer);
  $('#csState').textContent = o.state || '';
  if (card) card.classList.toggle('ringing', !!o.ring);
  const no = $('#csDecline'), yes = $('#csAccept');
  if (yes) yes.classList.toggle('hidden', !o.incoming);
  if (no) no.setAttribute('aria-label', o.incoming ? 'رفض المكالمة' : 'إلغاء المكالمة');
  callAvatar(o.peer);
  sh.classList.remove('hidden');
  return true;
}
// مكالمة جاية والتاب في الخلفية: لما يرجع للتطبيق لازم يلاقي الشيت قدامه.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!S.call || S.call.dir !== 'in' || !ringTimer) return;
  const sh = $('#callSheet');
  if (sh) sh.classList.remove('hidden');
});
function callHide() {
  ringStop();
  const sh = $('#callSheet');
  if (sh) sh.classList.add('hidden');
  S.call = null;
}
// سطر في المحادثة بيقول إن المكالمة ماردّتش
function callNote(peer, text) {
  const box = $('#msgs');
  if (!box || !peer || S.chat !== peer) return;
  box.appendChild(el('div', { class: 'call-note', text }));
  box.scrollTop = box.scrollHeight;
}
function callStart(kind) {
  if (!S.chat) return;
  if (S.call && S.call.id) return;
  const peer = S.chat;
  const k = kind === 'audio' ? 'audio' : 'video';
  S.call = { id: null, peer, dir: 'out', kind: k };
  window.__waslaCall = S.call;
  wsSend({ type: 'call_invite', to: peer, kind: k });
  showCallSheet({ peer, state: k === 'audio' ? 'مكالمة صوتية… بنجرّس' : 'مكالمة فيديو… بنجرّس', ring: true, incoming: false, kind: k });
  ringStart('out');
}
// زرار الكاميرا بيسأل الأول: صوتية ولا فيديو
function callPickOpen() {
  if (!S.chat) return;
  const p = $('#callPick');
  if (p) p.classList.remove('hidden');
}
function callPickClose() {
  const p = $('#callPick');
  if (p) p.classList.add('hidden');
}
function callAccept() {
  const c = S.call;
  if (!c || !c.id) return;
  ringStop();
  const st = $('#csState');
  if (st) st.textContent = 'بنتوصل…';
  wsSend({ type: 'call_accept', callId: c.id });
}
function callDecline() {
  const c = S.call;
  if (!c || !c.id) return callHide();
  wsSend({ type: c.dir === 'in' ? 'call_decline' : 'call_cancel', callId: c.id });
  const peer = c.peer, dir = c.dir;
  callHide();
  if (dir === 'in') callNote(peer, 'مكالمة فائتة');
}
const CALL_ERRORS = { no_user: 'المستخدم مش موجود', self: 'ده حسابك انت', blocked: 'مش متاح', you_busy: 'انت في مكالمة دلوقتي', busy: 'مشغول في مكالمة تانية', offline: 'مش متصل دلوقتي', no_call: 'المكالمة اتقفلت' };
function onCallEvent(d) {
  switch (d.type) {
    case 'call_ringing': {
      const k = d.kind === 'audio' ? 'audio' : 'video';
      S.call = { id: d.callId, peer: d.username, dir: 'out', kind: k };
      window.__waslaCall = S.call;
      showCallSheet({ peer: d.username, state: k === 'audio' ? 'مكالمة صوتية… بنجرّس' : 'مكالمة فيديو… بنجرّس', ring: true, incoming: false, kind: k });
      if (!ringTimer) ringStart('out');
      return true;
    }
    case 'call_incoming': {
      // المكالمة دي جاية من لينك التطبيق واتقبلت خلاص: مفيش شيت ومفيش رنة تانية
      if (S.call && S.call.fromUrl && String(d.callId) === String(S.call.id)) { ringStop(); return true; }
      const k = d.kind === 'audio' ? 'audio' : 'video';
      S.call = { id: d.callId, peer: d.username, dir: 'in', kind: k };
      // ممنوع نرن من غير واجهة: الرنة بتبدأ بس لو الشيت ظهر فعلاً
      const shown = showCallSheet({ peer: d.username, state: k === 'audio' ? 'مكالمة صوتية واردة' : 'مكالمة فيديو واردة', ring: true, incoming: true, kind: k });
      if (shown) ringStart('in');
      return true;
    }
    case 'call_active': {
      const peer = S.call ? S.call.peer : '';
      const kind = d.kind || (S.call && S.call.kind) || 'video';
      ringStop();
      const st = $('#csState');
      if (st) st.textContent = 'بندخل المكالمة…';
      const q = '/vc?call=' + encodeURIComponent(d.callId) + '&kind=' + kind + (peer ? '&peer=' + encodeURIComponent(peer) : '');
      location.href = q;
      return true;
    }
    case 'call_declined': {
      const p = S.call && S.call.peer;
      callHide();
      busyTone();
      callNote(p, 'رفض المكالمة');
      return true;
    }
    case 'call_missed': {
      const p = S.call && S.call.peer, inbound = !!(S.call && S.call.dir === 'in');
      callHide();
      callNote(p, inbound ? 'مكالمة فائتة' : 'مردّش');
      if (inbound && p) toast('فاتتك مكالمة من ' + atUser(p));
      return true;
    }
    case 'call_cancelled': {
      const p = S.call && S.call.peer;
      callHide();
      callNote(p, 'مكالمة فائتة');
      return true;
    }
    case 'call_ended':
      callHide();
      return true;
    case 'call_error':
      callHide();
      if (d.code === 'busy') busyTone();
      toast(CALL_ERRORS[d.code] || 'المكالمة مش متاحة');
      return true;
    default:
      return false;
  }
}

function renderChatHead() {
  if (!S.chat) return;
  const info = S.contactInfo.get(S.chat);
  const typing = Date.now() < S.typingUntil;
  const st = $('#peerState');
  // مفيش متصل/غير متصل: السطر ده للكتابة ووصف البوت وبس.
  st.textContent = typing ? 'بيكتب...' : (info && info.isBot ? 'ZYNEX' : atUser(S.chat));
  st.classList.toggle('typing', typing);
  const note = $('#chatNote');
  if (note) {
    note.classList.remove('hidden');
    note.textContent = (info && info.isBot) ? 'محادثة المساعد غير مشفّرة من طرف لطرف' : 'الرسايل الخاصة متشفرة من طرف لطرف';
  }
  const accBtn = $('#botAccountBtn');
  if (accBtn) accBtn.classList.toggle('hidden', !(info && info.isBot));
  const askBtn = $('#botAskBtn');
  if (askBtn) askBtn.classList.toggle('hidden', !(info && info.isBot));
  renderBotConsent();
  ensureChatSearchUi();
}

// التفاصيل الكاملة لموافقة المساعد في صفحة المساعدة وسياسة الخصوصية، مش في المحادثة.
const BOT_CONSENT_LINE = 'لتفعيل المساعد، وافق إن خدمة ZYNEX تستقبل الجزء الأخير من محادثتك معاه (وملفاتك لو بعتها) عشان ترد عليك.';
function botIssueText(issue) {
  if (issue === 'free_tier_confirmation_required') return 'المساعد متوقف لحين تأكيد مالك الخدمة أن مشروع Google API يستخدم الخطة المجانية فقط ولا توجد فوترة مدفوعة مفعّلة.';
  if (issue === 'missing_key' || issue === 'not_checked' || issue === 'missing_url') return 'المساعد غير جاهز حاليًا.';
  if (issue === 'invalid_key') return 'إعداد مفتاح خدمة المساعد يحتاج مراجعة.';
  if (issue === 'access_or_billing_required') return 'Google رفض الطلب بسبب صلاحية أو إعداد فوترة؛ لن يتم تشغيل الخدمة تلقائيًا.';
  if (issue === 'no_free_text_model_available') return 'لا يوجد نموذج نصي مجاني متاح لهذا المفتاح حاليًا.';
  return 'المساعد غير متاح حاليًا. جرّب لاحقًا أو راجع سياسة الخصوصية.';
}
function renderBotConsent() {
  const panel = $('#botConsentPanel');
  if (!panel) return;
  const info = S.chat && S.contactInfo.get(S.chat);
  const state = S.botState;
  // الموافقة القديمة (قبل توسّع الحمولة) مابتغطيش التاريخ الأطول ولا قراءة الملفات،
  // فالعضو اللي عليها بيشوف السطر تاني ويقدر يوافق على النسخة الجديدة بضغطة. لغاية ما يوافق
  // البوت بيفضل شغال بالنطاق القديم بالظبط (رسالته وآخر تبادلين، ومن غير ملفات).
  const consented = !!(state && state.consented && state.wide);
  if (!info || !info.isBot || consented) { panel.classList.add('hidden'); return; }
  panel.classList.remove('hidden');
  const text = $('#botConsentText');
  const accept = $('#botConsentAccept');
  if (!state) text.textContent = 'بنتحقق من إتاحة المساعد…';
  else if (!state.available) text.textContent = botIssueText(state.issue);
  else text.textContent = BOT_CONSENT_LINE;
  accept.classList.remove('hidden');
  accept.disabled = !state || !state.available;
}
async function refreshBotStatus(peer) {
  S.botState = null;
  renderBotConsent();
  try {
    const state = await api('GET', '/api/bot/status');
    if (S.chat !== peer) return;
    S.botState = state;
  } catch (_) {
    if (S.chat !== peer) return;
    S.botState = { available: false, consented: false, issue: 'status_unavailable' };
  }
  renderBotConsent();
}
// إلغاء موافقة مساعد وصلة من الإعدادات (المحادثة نفسها تفضل نضيفة)
async function loadBotRevoke() {
  const row = $('#botRevokeRow');
  if (!row) return;
  try {
    const st = await api('GET', '/api/bot/status');
    row.hidden = !(st && st.consented);
  } catch (_) { row.hidden = true; }
}
/* ---------- حسابي مع المساعد: إذن محدود بدل باسورد في الشات ---------- */
// المساعد مابيعملش حاجة من نفسه: بيجهّز الطلب في بطاقة، والعضو هو اللي بيأكدها.
// الربط بكلمة السر في شاشة وصلة نفسها (مش في المحادثة)، والأذونات محدودة وبتتلغي بضغطة.
const BOT_PICK = [
  { id: 'post.create', label: 'بوست جديد', ph: 'نص البوست' },
  { id: 'post.delete', label: 'امسح بوست', ph: 'رقم البوست' },
  { id: 'profile.bio', label: 'غيّر النبذة', ph: 'النبذة الجديدة' },
  { id: 'follow', label: 'متابعة حساب', ph: '@اسم_المستخدم' },
  { id: 'story.create', label: 'ستوري جديد', ph: 'نص الستوري' },
  { id: 'profile.name', label: 'غيّر الاسم', ph: 'الاسم الظاهر الجديد' },
];
const BOT_ACTION_STATE = { pending: 'مستني تأكيدك', running: 'بيتنفّذ', done: 'اتنفذ', cancelled: 'اتلغى', failed: 'ماحصلش', expired: 'انتهت صلاحيته' };
let botLinkBusy = false;

// مفتاح واحد: المساعد ينفذ في حسابي أو لأ. التفاصيل بقت في البطاقة اللي بتظهر لكل طلب.
function botScopeList() {
  const box = $('#botAccScopes');
  if (!box || box.dataset.built) return;
  box.dataset.built = '1';
  box.replaceChildren(el('label', { class: 'bot-acc-switch', for: 'botAccSwitch' }, [
    el('input', { type: 'checkbox', id: 'botAccSwitch' }),
    el('span', { text: 'المساعد ينفذ في حسابي' }),
  ]));
}

function renderBotLink() {
  const panel = $('#botAccountPanel');
  if (!panel || panel.classList.contains('hidden')) return;
  botScopeList();
  const st = S.botLink || { linked: false, scopes: [], actions: [], available: [] };
  const sw = $('#botAccSwitch');
  if (sw) sw.checked = !!st.linked;
  $('#botAccState').textContent = st.linked
    ? 'المساعد بينفذ في حسابك. الحاجات البسيطة (الاسم، النبذة، الصورة، المتابعة) بتتنفذ على طول، والنشر والمسح والرسايل والجروبات بتستنى تأكيدك في بطاقة. تقدر تقفله من هنا في أي وقت.'
    : 'المساعد مش بينفذ في حسابك. لو عايزه ينفّذ، شغّل المفتاح واكتب كلمة سرك هنا (مش في المحادثة).';
  // الباسورد بيتطلب بس وقت التشغيل؛ وهو شغال مفيش داعي يتكتب تاني.
  $('#botAccSave').classList.toggle('hidden', !!st.linked);
  $('#botAccRevoke').classList.add('hidden');
  // خانة الباسورد مخفية لحد ما يشغّل المفتاح؛ والزرار كمان.
  const pw = document.querySelector('.bot-acc-pw');
  if (pw) pw.classList.add('hidden');
  $('#botAccSave').classList.add('hidden');
  // سجل اللي المساعد عمله
  const list = $('#botAccLog');
  list.replaceChildren();
  const rows = (st.actions || []).slice(0, 10);
  if (!rows.length) list.append(el('li', { class: 'bot-acc-empty', text: 'لسه مفيش حاجة.' }));
  for (const row of rows) {
    const when = new Date(row.at);
    const stamp = when.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' }) + ' ' + fmtTime(row.at);
    list.append(el('li', { class: row.status === 'done' ? '' : 'off' }, [
      el('span', { class: 'bot-acc-log-t', text: row.summary || row.label }),
      el('span', { class: 'bot-acc-log-w', text: stamp + (row.status === 'done' ? '' : ' · ' + (BOT_ACTION_STATE[row.status] || row.status)) }),
    ]));
  }
}

async function refreshBotLink() {
  try {
    const st = await api('GET', '/api/bot/link');
    S.botLink = st;
  } catch (e) {
    S.botLink = null;
    const err = $('#botAccErr');
    if (err) err.textContent = errText(e);
  }
  renderBotLink();
}

// «اكتب اللي عايزه»: كلام عادي، والمساعد بيحوّله لبطاقة. مفيش تنفيذ من غير دوسة العضو.
function openBotAsk() {
  const sheet = $('#botAskSheet');
  if (!sheet) return;
  $('#botAskErr').textContent = '';
  $('#botAskText').value = '';
  sheet.classList.remove('hidden');
  setTimeout(() => $('#botAskText').focus(), 50);
}
function closeBotAsk() { const s = $('#botAskSheet'); if (s) s.classList.add('hidden'); }
async function submitBotAsk() {
  const err = $('#botAskErr');
  err.textContent = '';
  const text = $('#botAskText').value.trim();
  if (text.length < 3) { err.textContent = 'اكتب الطلب الأول.'; return; }
  const btn = $('#botAskGo');
  btn.disabled = true;
  try {
    const r = await api('POST', '/api/bot/actions/describe', { text });
    closeBotAsk();
    if (r && r.ok) toast('جهّزت الطلب في الشات. راجعه واضغط «نفّذ».');
    if (S.chat) openChat(S.chat);
  } catch (e) {
    err.textContent = errText(e);
  } finally { btn.disabled = false; }
}

// لستة بوستات العضو لاختيار واحد بمسحه: صور مصغّرة ونص وتاريخ، والدوسة بتعمل بطاقة تأكيد بس.
function openChangePassword() {
  try { showTab('settings'); } catch (e) { /* ignore */ }
  const box = $('#pwOld');
  if (!box) return;
  const det = box.closest('details');
  if (det) det.open = true;
  setTimeout(() => {
    try { box.scrollIntoView({ block: 'center' }); box.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }, 250);
}

function openBotPicker() {
  const sheet = $('#botPickSheet');
  if (!sheet) return;
  $('#botPickErr').textContent = '';
  const list = $('#botPickList');
  list.replaceChildren(el('li', { class: 'bot-pick-empty', text: 'بنجيب بوستاتك…' }));
  sheet.classList.remove('hidden');
  api('GET', '/api/bot/posts').then((r) => {
    list.replaceChildren();
    const posts = (r && r.posts) || [];
    if (!posts.length) { list.append(el('li', { class: 'bot-pick-empty', text: 'مفيش بوستات في حسابك.' })); return; }
    for (const p of posts) {
      const row = el('li', { class: 'bot-pick-row' }, [
        p.thumb ? el('img', { class: 'bot-pick-thumb', src: p.thumb, alt: '' }) : el('span', { class: 'bot-pick-thumb bot-pick-noimg', text: 'نص' }),
        el('div', { class: 'bot-pick-txt' }, [
          el('b', { text: p.text || 'بوست من غير نص' }),
          el('small', { text: new Date(p.at).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' }) }),
        ]),
      ]);
      row.addEventListener('click', () => pickBotPost(p.id));
      list.append(row);
    }
  }).catch((e) => {
    list.replaceChildren(el('li', { class: 'bot-pick-empty', text: errText(e) }));
  });
}
function closeBotPicker() { const s = $('#botPickSheet'); if (s) s.classList.add('hidden'); }
async function pickBotPost(postId) {
  const err = $('#botPickErr');
  err.textContent = '';
  try {
    await api('POST', '/api/bot/actions', { action: 'post.delete', payload: { postId } });
    closeBotPicker();
    toast('جهّزت البطاقة. اضغط «نفّذ» لو عايز تمسحه فعلًا.');
    if (S.chat) openChat(S.chat);
  } catch (e) {
    err.textContent = errText(e);
  }
}

function openBotAccount() {
  const panel = $('#botAccountPanel');
  if (!panel) return;
  panel.classList.remove('hidden');
  const err = $('#botAccErr');
  if (err) err.textContent = '';
  renderBotLink();
  refreshBotLink();
  const pick = $('#botAccPick');
  if (pick && !pick.dataset.built) {
    pick.dataset.built = '1';
    for (const item of BOT_PICK) pick.append(el('option', { value: item.id, text: item.label }));
    syncBotPick();
  }
}
function closeBotAccount() { const p = $('#botAccountPanel'); if (p) p.classList.add('hidden'); }

function syncBotPick() {
  const pick = $('#botAccPick');
  const input = $('#botAccInput');
  if (!pick || !input) return;
  const hit = BOT_PICK.find(x => x.id === pick.value);
  input.placeholder = hit ? hit.ph : '';
  input.value = '';
}

async function saveBotLink() {
  if (botLinkBusy) return;
  const err = $('#botAccErr');
  err.textContent = '';
  const scopes = ((S.botLink && S.botLink.available) || []).map((a) => a.id);
  if (!scopes.length) { err.textContent = ERR.no_scopes; return; }
  const password = $('#botAccPass').value;
  if (!password) { err.textContent = 'اكتب كلمة سرك هنا (مش في المحادثة).'; return; }
  const btn = $('#botAccSave');
  botLinkBusy = true;
  btn.disabled = true;
  try {
    S.botLink = await api('POST', '/api/bot/link', { password, scopes });
    $('#botAccPass').value = '';
    renderBotLink();
    toast('اتربط. المساعد بينفّذ بالأذونات دي بس، وكل طلب بتأكده انت.');
  } catch (e) {
    err.textContent = errText(e);
  } finally {
    botLinkBusy = false;
    btn.disabled = false;
  }
}

async function revokeBotLink() {
  if (botLinkBusy) return;
  const err = $('#botAccErr');
  err.textContent = '';
  const btn = $('#botAccRevoke');
  botLinkBusy = true;
  btn.disabled = true;
  try {
    S.botLink = await api('DELETE', '/api/bot/link');
    renderBotLink();
    toast('اتوقف الربط. المساعد مش هينفّذ أي حاجة في حسابك.');
  } catch (e) {
    err.textContent = errText(e);
  } finally {
    botLinkBusy = false;
    btn.disabled = false;
  }
}

async function proposeBotAction() {
  const err = $('#botAccErr');
  err.textContent = '';
  const pick = $('#botAccPick').value;
  const raw = $('#botAccInput').value.trim();
  if (!raw) { err.textContent = 'اكتب تفاصيل الطلب.'; return; }
  const payload = pick === 'post.create' ? { body: raw }
    : pick === 'post.delete' ? { postId: Number(raw.replace(/\D/g, '')) }
      : pick === 'profile.bio' ? { bio: raw }
        : pick === 'story.create' ? { text: raw }
          : pick === 'profile.name' ? { name: raw }
            : { username: raw.replace(/^@/, '') };
  const btn = $('#botAccGo');
  btn.disabled = true;
  try {
    await api('POST', '/api/bot/actions', { action: pick, payload });
    $('#botAccInput').value = '';
    closeBotAccount();
    toast('جهّزت الطلب في الشات. راجعه واضغط «نفّذ».');
    if (S.chat) openChat(S.chat);
  } catch (e) {
    err.textContent = errText(e);
  } finally {
    btn.disabled = false;
  }
}

// حالة البطاقة بتتغير على السيرفر، فبنطابقها هنا على طول بدل ما تفضل «مستنية» على الشاشة.
function setBotActionStatus(id, status) {
  let touched = false;
  for (const arr of S.msgs.values()) {
    for (const m of arr) {
      if (m && m.botAction && m.botAction.id === id) { m.botAction = { ...m.botAction, status }; touched = true; }
    }
  }
  if (touched && S.chat) renderMessages(false);
}

async function runBotAction(id) {
  try {
    await api('POST', '/api/bot/actions/' + id + '/run');
    setBotActionStatus(id, 'done');
    toast('اتنفذ');
  } catch (e) {
    toast(errText(e));
    if (e && e.status === 403 && e.data && e.data.error === 'scope_missing') openBotAccount();
    // البطاقة اتحسمت من جهاز تاني: بنعيد تحميل المحادثة عشان الحالة الحقيقية تبان.
    if (e && e.status === 409 && S.chat) S.loaded.delete(S.chat);
  }
  if (S.chat) openChat(S.chat);
  if (S.botLink) refreshBotLink();
}

async function cancelBotAction(id) {
  try {
    await api('POST', '/api/bot/actions/' + id + '/cancel');
    setBotActionStatus(id, 'cancelled');
  } catch (e) { toast(errText(e)); }
  if (S.chat) openChat(S.chat);
}

// البطاقة اللي المساعد بيجهّز فيها طلب: بتتعرض جوه المحادثة، والعضو بس اللي بيأكدها.
function botActionCard(m) {
  const a = m.botAction;
  const done = a.status !== 'pending';
  const card = el('div', { class: 'bot-act ' + (done ? 'settled' : 'open') }, [
    el('div', { class: 'bot-act-top' }, [
      el('span', { class: 'bot-act-tag', text: 'طلب في حسابك' }),
      el('span', { class: 'bot-act-state', text: BOT_ACTION_STATE[a.status] || a.status }),
    ]),
    el('p', { class: 'bot-act-sum', text: a.summary }),
  ]);
  if (!done) {
    card.append(el('div', { class: 'bot-act-btns' }, [
      el('button', { type: 'button', class: 'bot-act-run', text: 'نفّذ', onclick: (e) => { e.stopPropagation(); runBotAction(a.id); } }),
      el('button', { type: 'button', class: 'bot-act-no ghost', text: 'إلغاء', onclick: (e) => { e.stopPropagation(); cancelBotAction(a.id); } }),
    ]));
  }
  return card;
}

async function setBotConsent(accept) {
  const peer = S.chat;
  if (!peer || !(S.contactInfo.get(peer) || {}).isBot) return;
  try {
    if (accept) await api('POST', '/api/bot/consent', { confirm: true });
    else await api('DELETE', '/api/bot/consent');
    await refreshBotStatus(peer);
  } catch (e) { toast(errText(e)); }
}

// علامة الرسالة: ✓ واحدة بس لرسايلي اللي اتبعتت. مفيش علامة قراية.
function ticksFor(m) {
  if (m.failed) return { t: '!', c: 'fail' };
  if (!m.id) return { t: '◷', c: 'pending' };
  if (m.from !== S.me) return { t: '', c: '' };
  return { t: '✓', c: 'sent' };
}

function msgSig(m) {
  // عدد صور الألبوم جزء من التوقيع، وإلا الصف اللي اتبني والصورة لسه بترفع يفضل فاضي.
  return [m.dec ? 'd' : 'p', m.progress != null ? 'P' + m.progress : '', m.failed ? 'f' : '', m.deleted ? 'x' : '', m.edited ? 'e' : '', m.photoUrl ? 'i' : '', 'A' + ((m.photos || []).length) + '/' + (m.dec && m.dec.ps ? m.dec.ps.length : 0), m.replyTo ? 'r' + m.replyTo : '', m.botAction ? 'B' + m.botAction.id + m.botAction.status : '', m.fwdFrom ? 'F' + m.fwdFrom : '', (m.reactions || []).map(r => r.emoji + r.count + (r.mine ? 'y' : '')).join(',')].join('|');
}
function buildMsg(m) {
  if (m.kind === 'wallpaper') return wallpaperRow(m);
  const mine = m.from === S.me;
  const bubble = el('div', { class: 'bubble' });
  if (m.deleted) {
    bubble.append(el('p', { class: 'txt gone-txt', text: mine ? 'مسحت الرسالة دي' : 'الرسالة دي اتمسحت' }));
  } else {
    if (m.botAction) bubble.append(botActionCard(m));
    if (m.replyTo) bubble.append(el('div', { class: 'quote jump', text: snippetOf(S.byId.get(m.replyTo)), title: 'اضغط عشان تروح للرسالة الأصلية', onclick: e => { e.stopPropagation(); jumpToMsg(m.replyTo); } }));
    if (m.fwdFrom) bubble.append(el('div', { class: 'fwd-tag', text: '↪ محوّلة من @' + m.fwdFrom }));
    if (m.kind === 'voice' && m.dec && m.dec.a) bubble.append(voicePlayer(m));
    else if (m.kind === 'photo' && m.dec && m.dec.p) bubble.append(photoView(m));
    else if (m.kind === 'photos' && m.dec && m.dec.ps) bubble.append(photosView(m));
    else if (m.kind === 'file' && m.dec && m.dec.f) bubble.append(fileView(m));
    else if (m.kind === 'reel' && m.dec && m.dec.r) bubble.append(reelCard(m));
    else bubble.append(el('p', { class: 'txt', rich: m.dec ? (m.dec.t || '') : '...' }));
  }
  const tk = ticksFor(m);
  if (!m.deleted) { const rx = reactionBar(m); if (rx) bubble.append(rx); }
  bubble.append(el('div', { class: 'meta' }, [
    m.edited && !m.deleted ? el('span', { class: 'edited', text: 'اتعدّلت' }) : null,
    m.expiresAt ? el('span', { class: 'timer-dot', text: '⏱', 'aria-label': 'الرسالة دي هتتمسح', title: 'الرسالة دي هتتمسح' }) : null,
    el('span', { class: 'time', text: fmtTime(m.ts) }),
    mine && tk.t ? el('span', { class: 'tick ' + tk.c, text: tk.t, 'aria-label': tk.c === 'fail' ? 'فشل الإرسال' : tk.c === 'sent' ? 'اتبعت' : 'جارٍ الإرسال' }) : null,
    m.deleted ? null : el('button', { class: 'like' + (m.likes ? '' : ' zero'), type: 'button', onclick: () => toggleMsgLike(m) }, [el('span', { text: '♥' }), el('span', { class: 'n', text: fmtCount(m.likes || 0) })]),
  ]));
  if (m.id && !m.deleted) bubble.append(msgActions(m, mine));
  const row = el('div', { class: 'row ' + (mine ? 'mine' : 'theirs') }, [bubble]);
  if (S.daySep && S.daySep.has(m.key || ('m' + m.id))) {
    row.classList.add('has-day');
    row.prepend(el('div', { class: 'day-sep' }, [el('span', { text: dayLabel(m.ts) })]));
  }
  if (m.id && !m.deleted) bubble.addEventListener('click', e => { if (!e.target.closest('button')) row.classList.toggle('show-acts'); });
  // رسالة فشلت: دوسة واحدة على الرسالة بتبعتها تاني بنفس الـcid.
  if (mine && m.failed && m.cid) {
    row.classList.add('retryable');
    row.title = 'الرسالة ما اتبعتتش — دوس عشان تبعت تاني';
    row.addEventListener('click', e => { if (e.target.closest('button')) return; e.stopPropagation(); retrySend(m); });
  }
  if (m.id) row.dataset.mid = String(m.id);
  return row;
}
function patchMsg(node, m) {
  // الرسالة المحلية بتاخد رقمها من السيرفر بعد الإرسال، فالسطر لازم يعرف رقمه عشان علامة القراية تلاقيه.
  if (m.id && node.dataset.mid !== String(m.id)) node.dataset.mid = String(m.id);
  const tick = node.querySelector('.tick');
  if (tick) { const tk = ticksFor(m); tick.className = 'tick ' + tk.c; tick.textContent = tk.t; }
  const like = node.querySelector('.like');
  if (like) {
    like.classList.toggle('on', !!m.liked);
    like.setAttribute('aria-pressed', String(!!m.liked));
    like.disabled = !m.id;
    like.querySelector('.n').textContent = fmtCount(m.likes || 0);
    like.classList.toggle('zero', !m.likes);
  }
}
function patchMsgById(id) {
  const m = S.byId.get(id);
  if (!m || S.chat !== peerOf(m)) return;
  const node = $('#msgs').querySelector(`[data-key="m${id}"]`) || $('#msgs').querySelector(`[data-key="c${m.cid}"]`);
  if (node) patchMsg(node, m);
}

function renderMessages(scrollEnd) {
  const box = $('#msgs');
  if (!S.chat) return;
  const all = S.msgs.get(S.chat) || [];
  const list = all.slice(WaslaChatRows.windowStart(all.length, S.win.get(S.chat) || WaslaChatRows.WINDOW));
  S.daySep = new Set();
  // The day before the first drawn row decides whether that row gets a day label.
  let prevDay = list.length < all.length ? new Date(all[all.length - list.length - 1].ts).toDateString() : null;
  for (const m of list) {
    const d = new Date(m.ts).toDateString();
    if (d !== prevDay) S.daySep.add(m.key || ('m' + m.id));
    prevDay = d;
  }
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  const jump = window.WaslaJump ? window.WaslaJump.attach(box) : null;
  if (jump && (scrollEnd || S.jumpChat !== S.chat)) { jump.hide(); S.jumpChat = S.chat; }
  syncList(box, list, m => m.key || ('m' + m.id), msgSig, buildMsg);
  for (const m of list) {
    const node = box.querySelector(`[data-key="${m.key || ('m' + m.id)}"]`);
    if (node) patchMsg(node, m);
  }
  if (scrollEnd || nearBottom) box.scrollTop = box.scrollHeight;
  else if (jump) {
    // بنعدّ اللي جه بعد آخر رسالة كانت ظاهرة بس، عشان تحميل الرسايل الأقدم مايتحسبش «جديد».
    const prevLast = S.jumpLast && S.jumpLast.chat === S.chat ? S.jumpLast.key : null;
    const idx = prevLast ? list.findIndex(m => (m.key || ('m' + m.id)) === prevLast) : -1;
    if (idx >= 0) { const fresh = list.slice(idx + 1).filter(m => !m.mine).length; if (fresh) jump.notify(fresh); }
  }
  { const last = list[list.length - 1]; S.jumpLast = last ? { chat: S.chat, key: last.key || ('m' + last.id) } : null; }
  // شات لسه فاضي: بنعلّم الصندوق عشان نعرض حالة فاضية واضحة بدل شاشة سودة.
  box.classList.toggle('is-empty', list.length === 0 && S.loaded.has(S.chat));
  maybeWallpaper();
}

function sendTextNow() {
  const input = $('#msgInput');
  const text = input.value.replace(/\s+$/, '').replace(/^\s+/, '');
  if (!text || !S.chat) return;
  const info = S.contactInfo.get(S.chat);
  if (info && info.isBot) {
    if (!S.botState || !S.botState.available) { toast(S.botState ? botIssueText(S.botState.issue) : 'بنتحقق من إتاحة المساعد…'); return; }
    if (!S.botState.consented) { toast('راجع التنبيه واضغط «أوافق» الأول.'); return; }
    if (text.length > 1200) { toast('رسالة البوت لازم تكون ١٢٠٠ حرف أو أقل.'); return; }
  }
  stopTyping(false);
  const sending = S.chat;
  if (S.ctx && S.ctx.mode === 'edit') {
    const target = S.ctx.m;
    S.ctx = null;
    $('#ctxBar').classList.add('hidden');
    input.value = '';
    $('#sendBtn').classList.remove('ready');
    editMessage(target, text);
    return;
  }
  input.value = '';
  $('#sendBtn').classList.remove('ready');
  flyPlane();
  queueMessage(sending, text, takeReplyId());
}

async function queueMessage(peer, text, replyTo = null) {
  const info = S.contactInfo.get(peer);
  if (info && info.isBot && (!S.botState || !S.botState.available || !S.botState.consented || String(text).length > 1200)) { toast('راجع موافقة وخصوصية مساعد وصلة قبل الإرسال.'); return; }
  const cid = uid();
  const m = { key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'text', enc: !(info && info.isBot), dec: { t: text }, likes: 0, liked: false, mine: true, replyTo };
  addMsg(peer, m);
  setLast(peer, m);
  renderMessages(true);
  try {
    if (!m.enc) {
      m.wire = { type: 'message', to: peer, text, cid, replyTo };
      outboxPut({ cid, to: peer, ct: text, enc: 0, replyTo: replyTo || null, ts: m.ts, tries: 0, state: 'pending' });
      wsSend(m.wire); armAck(m); return;
    }
    // التشفير async: من غير الطابور ده، رسالة اتكتبت بعد رسالة ممكن تخلص تشفير قبلها وتوصل الأول.
    const prev = S.sealChain || Promise.resolve();
    let release;
    S.sealChain = new Promise(r => { release = r; });
    try { await prev; m.text = await seal(peer, { t: text }); }
    finally { release(); }
    m.wire = { type: 'message', to: peer, text: m.text, enc: 1, cid, replyTo };
    outboxPut({ cid, to: peer, ct: m.text, enc: 1, replyTo: replyTo || null, ts: m.ts, tries: 0, state: 'pending' });
    wsSend(m.wire); armAck(m);
  } catch (e) {
    outboxDrop(cid);
    m.failed = true;
    renderMessages(false);
    toast(e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : 'الرسالة ما اتبعتتش، جرب تاني');
  }
}

async function toggleMsgLike(m) {
  if (!m.id) return;
  const was = !!m.liked;
  m.liked = !was;
  m.likes = Math.max(0, (m.likes || 0) + (was ? -1 : 1));
  patchMsgById(m.id);
  try {
    const r = await api('POST', `/api/messages/${m.id}/like`);
    m.liked = r.liked; m.likes = r.likes;
  } catch (e) {
    m.liked = was; m.likes = (m.likes || 0) + (was ? 1 : -1);
    toast(errText(e));
  }
  patchMsgById(m.id);
}

// Send button: the paper plane flies up and away, and the label changes to "اتبعت".
function flyPlane() {
  const btn = $('#sendBtn');
  btn.classList.add('sent');
  clearTimeout(btn._t);
  btn._t = setTimeout(() => btn.classList.remove('sent'), 1400);
  if (reduceMotion()) return;
  const pl = btn.querySelector('.plane');
  pl.animate([
    { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
    { transform: 'translate(-6px,-34px) rotate(-16deg)', opacity: 1, offset: 0.45 },
    { transform: 'translate(-16px,-76px) rotate(-28deg) scale(0.6)', opacity: 0 },
  ], { duration: 720, easing: 'cubic-bezier(.2,.7,.3,1)' });
}

// Typing presence is transient and never persisted or included in encrypted messages.
function stopTyping(force = false) {
  clearTimeout(S.typingStopTimer);
  if (S.typingActive && S.chat) wsSend({ type: 'typing_stop', to: S.chat });
  S.typingActive = false;
  if (force) S.lastTypingSent = 0;
}
function onTyping() {
  const value = $('#msgInput').value.trim();
  if (S.chat && value) {
    if (!S.typingActive || Date.now() - S.lastTypingSent > 2200) {
      S.lastTypingSent = Date.now(); S.typingActive = true; wsSend({ type: 'typing_start', to: S.chat });
    }
    clearTimeout(S.typingStopTimer);
    S.typingStopTimer = setTimeout(() => stopTyping(false), 2600);
  } else stopTyping(false);
  $('#sendBtn').classList.toggle('ready', !!value);
}

// ---------- voice notes ----------
let rec = null, recChunks = [], recStart = 0, recTick = null, recStop = null, recCancelled = false;
function pickMime() {
  const opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return opts.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
}
async function startRec() {
  if (S.recording || !S.chat) return;
  if (S.contactInfo.get(S.chat) && S.contactInfo.get(S.chat).isBot) return;
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder)) return $('#audioFile').click();
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { return $('#audioFile').click(); }
  const mime = pickMime();
  // 32kbps: الرسالة الصوتية الكلامية بتبقى واضحة وحجمها صغير، فالـ60 ثانية تدخل تحت حد الحجم (كان 40 ثانية بيترفض).
  const recOpts = Object.assign({ audioBitsPerSecond: 32000 }, mime ? { mimeType: mime } : {});
  rec = new MediaRecorder(stream, recOpts);
  recChunks = [];
  recCancelled = false;
  rec.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
  rec.onstop = () => {
    stream.getTracks().forEach(t => t.stop());
    const dur = (Date.now() - recStart) / 1000;
    const type = rec.mimeType || mime || 'audio/webm';
    rec = null;
    setRecUi(false);
    if (recCancelled || !recChunks.length) return;
    sendVoice(new Blob(recChunks, { type }), dur);
  };
  recStart = Date.now();
  rec.start();
  S.recording = true;
  setRecUi(true);
  recStop = setTimeout(stopRec, VOICE_MAX_SEC * 1000);
  recTick = setInterval(() => { $('#recTime').textContent = fmtDur((Date.now() - recStart) / 1000); }, 250);
}
function stopRec(cancel) {
  if (!rec) return;
  recCancelled = !!cancel;
  clearTimeout(recStop);
  clearInterval(recTick);
  S.recording = false;
  try { rec.stop(); } catch (e) { setRecUi(false); }
}
function setRecUi(on) {
  $('#recBar').classList.toggle('hidden', !on);
  $('#msgInput').classList.toggle('hidden', on);
  $('#sendBtn').classList.toggle('hidden', on);
  $('#micBtn').classList.toggle('rec', on);
  if (!on) { clearInterval(recTick); clearTimeout(recStop); $('#recTime').textContent = '0:00'; }
}

async function sendVoice(blob, dur) {
  if (!S.chat || !S.priv) return;
  const peer = S.chat;
  if (dur > VOICE_MAX_SEC + 0.5) return toast('أقصى مدة للرسالة الصوتية دقيقة');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!bytes.length) return toast(ERR.empty_file);
  if (bytes.length > VOICE_MAX_BYTES) return toast('الرسالة الصوتية كبيرة، سجّل أقصر');
  const cid = uid();
  const local = { key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'voice', enc: true, likes: 0, liked: false, mine: true };
  addMsg(peer, local);
  renderMessages(true);
  try {
    // Audio is encrypted with its own random AES key. That key travels inside the message, encrypted for the friend.
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
    const up = await api('POST', '/api/voice', new Blob([concat(iv, ct)]));
    const a = { k: b64(raw), m: blob.type || 'audio/webm', d: Math.round(dur * 10) / 10 };
    local.dec = { t: '', a };
    local.text = await seal(peer, { t: '', a });
    local.voice = '/api/voice/' + up.name;
    local.wire = { type: 'message', to: peer, text: local.text, enc: 1, kind: 'voice', file: up.name, cid };
    wsSend(local.wire);
  } catch (e) {
    local.failed = true;
    renderMessages(false);
    toast(e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : errText(e));
  }
}

// Voice player: round play button, bars that fill as it plays, drag on the bars to scrub, duration shown.
function voicePlayer(m) {
  const a = m.dec.a;
  const N = 30;
  const seed = [...(m.file || m.cid || 'x')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const bars = [];
  for (let i = 0; i < N; i++) {
    const h = 22 + (((seed >>> (i % 16)) + i * 37) % 70);
    bars.push(el('i', { style: `height:${h}%` }));
  }
  const barBox = el('div', { class: 'v-bars', role: 'slider', tabindex: '0', 'aria-label': 'مكان التشغيل', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, bars);
  const dur = el('span', { class: 'v-dur', text: fmtDur(a.d) });
  const playBtn = el('button', { class: 'v-play', type: 'button', 'aria-label': 'تشغيل الرسالة الصوتية' }, [el('span', { class: 'tri', 'aria-hidden': 'true' })]);
  const total = () => (a.d > 0 ? a.d : (isFinite(audio && audio.duration) && audio.duration > 0 ? audio.duration : 0));
  const skip = d => async () => { try { const au = await load(); const t = total() || au.duration; if (isFinite(t)) au.currentTime = Math.max(0, Math.min(t - 0.1, au.currentTime + d)); } catch (e) {} };
  const vb = el('button', { class: 'v-sk', type: 'button', 'aria-label': 'رجوع ١٠ ثواني', text: '-10', onclick: skip(-10) });
  const vf = el('button', { class: 'v-sk', type: 'button', 'aria-label': 'تقديم ١٠ ثواني', text: '+10', onclick: skip(10) });
  const wrap = el('div', { class: 'voice' }, [playBtn, vb, barBox, vf, dur]);
  let audio = null, url = null, loading = null;
  const paintBars = frac => {
    const n = Math.round(frac * N);
    bars.forEach((b, i) => b.classList.toggle('on', i < n));
    barBox.setAttribute('aria-valuenow', String(Math.round(frac * 100)));
  };
  async function load() {
    if (audio) return audio;
    if (!loading) loading = (async () => {
      const r = await fetch(m.voice, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('voice');
      const bytes = new Uint8Array(await r.arrayBuffer());
      const key = await crypto.subtle.importKey('raw', unb64(a.k), { name: 'AES-GCM' }, false, ['decrypt']);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
      url = URL.createObjectURL(new Blob([pt], { type: a.m }));
      audio = new Audio(url);
      audio.preload = 'auto';
      audio.addEventListener('timeupdate', () => {
        // مدة التسجيل اللي اتبعتت مع الرسالة هي الصح. الملف نفسه (WebM من المتصفح) مابيعلنش مدته،
        // فـaudio.duration بيرجع رقم غريب (زي 8:42:32 لرسالة 4 ثواني)، وعشان كده بنقدّم a.d عليه.
        const d = total();
        paintBars(d ? audio.currentTime / d : 0);
        dur.textContent = fmtDur(audio.currentTime) + ' / ' + fmtDur(d);
      });
      audio.addEventListener('ended', () => { playBtn.classList.remove('playing'); audio.currentTime = 0; paintBars(0); dur.textContent = fmtDur(a.d); });
      // مش بنوقف الأغنية لما البوست يخرج من الشاشة: الأغنية بتكمل وانت بتعمل سكرول.
      return audio;
    })();
    return loading;
  }
  playBtn.addEventListener('click', async () => {
    try {
      const au = await load();
      if (au.paused) { if (window.WaslaAudio) window.WaslaAudio.own(au); await au.play(); playBtn.classList.add('playing'); }
      else { au.pause(); playBtn.classList.remove('playing'); }
    } catch (e) { toast('الرسالة الصوتية مش بتتفتح دلوقتي'); }
  });
  // Scrub: press on the bars, drag, release. Works with a finger and with a mouse.
  const seekAt = (ev) => {
    const r = barBox.getBoundingClientRect();
    const rtl = getComputedStyle(barBox).direction === 'rtl';
    let f = (ev.clientX - r.left) / r.width;
    if (rtl) f = 1 - f;
    f = Math.min(1, Math.max(0, f));
    paintBars(f);
    const t = total();
    if (audio && t) audio.currentTime = f * t;
  };
  barBox.addEventListener('pointerdown', async ev => {
    barBox.setPointerCapture(ev.pointerId);
    if (!audio) { try { await load(); } catch (e) { return; } }
    seekAt(ev);
  });
  barBox.addEventListener('pointermove', ev => { if (barBox.hasPointerCapture(ev.pointerId)) seekAt(ev); });
  barBox.addEventListener('pointerup', ev => { if (barBox.hasPointerCapture(ev.pointerId)) barBox.releasePointerCapture(ev.pointerId); });
  return wrap;
}

// ---------- feed ----------
function postSig() { return 'x'; }
// طول ملف صوتي بالثواني، من غير ما نرفعه الأول.
function audioDuration(file) {
  return new Promise(res => {
    const u = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = 'metadata';
    a.onloadedmetadata = () => { const d = isFinite(a.duration) ? a.duration : 0; URL.revokeObjectURL(u); res(Math.round(d)); };
    a.onerror = () => { URL.revokeObjectURL(u); res(0); };
    a.src = u;
  });
}
// منشور صوتي: نفس شكل مشغّل الرسالة الصوتية (تشغيل، -10/+10، شرايط، مدة) على رابط مباشر.
function postAudioPlayer(a, p) {
  const N = 30;
  const seed = [...String(p.id || 'a')].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7);
  const bars = [];
  for (let i = 0; i < N; i++) {
    const h = 22 + (((seed >>> (i % 16)) + i * 37) % 70);
    bars.push(el('i', { style: `height:${h}%` }));
  }
  const barBox = el('div', { class: 'v-bars', role: 'slider', tabindex: '0', 'aria-label': 'مكان التشغيل', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' }, bars);
  const total = Number(a.dur) || 0;
  const dur = el('span', { class: 'v-dur', text: fmtDur(total) });
  const playBtn = el('button', { class: 'v-play', type: 'button', 'aria-label': 'تشغيل المنشور الصوتي' }, [el('span', { class: 'tri', 'aria-hidden': 'true' })]);
  const audio = new Audio(a.url);
  audio.preload = 'metadata';
  const paint = frac => { const n = Math.round(frac * N); bars.forEach((b, i) => b.classList.toggle('on', i < n)); barBox.setAttribute('aria-valuenow', String(Math.round(frac * 100))); };
  const len = () => (isFinite(audio.duration) && audio.duration > 0 ? audio.duration : total);
  const skip = d => () => { const L = len(); audio.currentTime = Math.max(0, Math.min(Math.max(0, L - 0.1), audio.currentTime + d)); };
  const vb = el('button', { class: 'v-sk', type: 'button', 'aria-label': 'رجوع ١٠ ثواني', text: '-10', onclick: skip(-10) });
  const vf = el('button', { class: 'v-sk', type: 'button', 'aria-label': 'تقديم ١٠ ثواني', text: '+10', onclick: skip(10) });
  const wrap = el('div', { class: 'voice post-audio' }, [playBtn, vb, barBox, vf, dur]);
  // المدة اللي بنعرضها هي مدة السيرفر: المتصفح بيبلّغ مدة ناقصة أول ما الملف لسه بيحمّل، فالشريط كان بيوري 0:06 بدل 0:21.
  audio.addEventListener('timeupdate', () => { const L = total || len(); paint(L ? audio.currentTime / L : 0); dur.textContent = fmtDur(audio.currentTime) + ' / ' + fmtDur(L); });
  audio.addEventListener('ended', () => { playBtn.classList.remove('playing'); audio.currentTime = 0; paint(0); dur.textContent = fmtDur(total); });
  audio.addEventListener('loadedmetadata', () => { if (!total && isFinite(audio.duration)) dur.textContent = fmtDur(audio.duration); });
  playBtn.addEventListener('click', async () => {
    try {
      if (audio.paused) { if (window.WaslaAudio) window.WaslaAudio.own(audio); await audio.play(); playBtn.classList.add('playing'); markWatched(p.id); }
      else { audio.pause(); playBtn.classList.remove('playing'); }
    } catch (e) { toast('الصوت مش بيتفتح دلوقتي'); }
  });
  const scrub = ev => {
    const r = barBox.getBoundingClientRect();
    const x = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
    const L = len();
    if (L) { audio.currentTime = Math.max(0, Math.min(L - 0.05, (x / r.width) * L)); paint(x / r.width); }
  };
  barBox.addEventListener('click', scrub);
  barBox.addEventListener('keydown', ev => { if (ev.key === 'ArrowLeft') { ev.preventDefault(); skip(-10)(); } else if (ev.key === 'ArrowRight') { ev.preventDefault(); skip(10)(); } });
  return wrap;
}
function buildPost(p) {
  const card = el('article', { class: 'glass card post' });
  card._p = p;  // handlers read the current post object, so a re-render never leaves them with stale counts
  const name = p.author.name || p.author.username;
  card.append(el('header', { class: 'post-head' }, [
    avatarNode(p.author, 'sm'),
    el('div', { class: 'who' }, [
      // الاسم مش زرار: عمر طلب إن الاسم ما يفتحش البروفايل، الصورة بس هي اللي بتفتحه.
      ...(p.author.name && p.author.name !== p.author.username ? [el('b', { class: 'pname', text: p.author.name })] : []),
      el('span', { class: 'handle', text: atUser(p.author.username) }),
      el('small', { text: fmtDay(p.ts) + ' · ' + fmtTime(p.ts) }),
    ]),
  ]));
  if (p.body) card.append(el('p', { class: 'post-body', rich: p.body }));
  if (p.music) card.append(buildPostMusic(p.music));
  if (p.tiktok && p.tiktok.id) {
    // فيديو تيك توك: مشغّل تيك توك الرسمي جوه الكارت.
    const fr = el('iframe', { class: 'post-tt', title: 'تيك توك', src: 'https://www.tiktok.com/player/v1/' + encodeURIComponent(String(p.tiktok.id)) + '?loop=1&music_info=1&description=1&play_button=1&progress_bar=1&rel=0&lang=ar', allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', referrerpolicy: 'strict-origin-when-cross-origin', scrolling: 'no', frameborder: '0', allowfullscreen: '' });
    fr.style.cssText = 'width:100%;aspect-ratio:9/16;max-height:72vh;border:0;border-radius:14px;background:#000';
    card.append(fr);
  }
  if (p.photo) {
    // المقاس من السيرفر بيرسم مساحة الصورة قبل ما تنزل، فالصفحة مابتنطشش وهي بتحمّل.
    const dims = p.photoW && p.photoH ? { width: String(p.photoW), height: String(p.photoH) } : {};
    card.append(el('img', Object.assign({ class: 'post-img', src: sized(p.photo, 800), srcset: srcsetFor(p.photo) || undefined, sizes: '(max-width: 520px) 100vw, 520px', alt: 'صورة من ' + name, loading: 'lazy', decoding: 'async' }, dims)));
  }
  if (p.photos && p.photos.length) {
    // ألبوم صور: شبكة عمودين، وكل صورة lazy فالصفحة مش بتزحم بتحميل 150 صورة مرة واحدة.
    const grid = el('div', { class: 'post-photos' });
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:4px;margin-top:8px';
    p.photos.forEach(function (ph) {
      const im = el('img', { src: ph.url, alt: '', loading: 'lazy', decoding: 'async' });
      im.style.cssText = 'width:100%;aspect-ratio:1/1;max-height:44vh;object-fit:cover;border-radius:10px;background:rgba(255,255,255,.06);display:block';
      grid.append(im);
    });
    card.append(grid);
  }
  if (p.video) {
    // الكارت صورة مش مشغّل: صورة أول فريم فوق، والفيديو نفسه مستخبي لحد ما المستخدم يدوس.
    // البوستر: /api/poster/:id بيعمل تحويل لرابط كلاوديناري، والمتصفح بيجيبه منهم مباشرة (مفيش كاش عندنا).
    const poster = p.video && reelPoster(p.video) ? '/api/poster/' + p.id : '';
    const wrap = el('div', { class: 'post-video-wrap' });
    const v = el('video', { class: 'post-video hidden', src: p.video, controls: '', playsinline: '', preload: 'none' });
    // أول ما الفيديو يشتغل فعلاً بنسجله متفرج عليه، عشان يختفي في الجلسة الجديدة.
    v.addEventListener('playing', () => markWatched(p.id), { once: true });
    if (poster) {
      const im = el('img', { class: 'post-poster', src: poster, alt: 'فيديو', loading: 'lazy', decoding: 'async' });
      const play = el('button', { class: 'post-poster-play', type: 'button', text: '▶', 'aria-label': 'تشغيل الفيديو' });
      const start = () => { im.remove(); play.remove(); v.classList.remove('hidden'); const q = v.play(); if (q && q.catch) q.catch(() => {}); };
      im.onclick = start; play.onclick = start;
      wrap.append(im, play);
    } else { v.classList.remove('hidden'); }
    wrap.append(v);
    card.append(wrap);
  }
  if (p.audio && p.audio.url) card.append(postAudioPlayer(p.audio, p));
  card.append(el('div', { class: 'actions' }, [
    el('button', { class: 'act like-post', type: 'button', onclick: () => togglePostLike(card) }, [el('span', { text: '♥ ' }), el('span', { class: 'n', text: fmtCount(p.likes) })]),
    el('button', { class: 'act cmt', type: 'button', onclick: () => toggleComments(card) }, [el('span', { text: 'تعليق ' }), el('span', { class: 'n', text: fmtCount(p.comments) })]),
    ...(p.mine ? [el('button', { class: 'act del', type: 'button', text: 'امسح', onclick: () => deletePost(card) })] : [el('button', { class: 'act rep', type: 'button', text: 'بلّغ', 'aria-label': 'بلّغ عن المنشور', onclick: () => reportPost(card) })]),
  ]));
  card.append(el('div', { class: 'comments hidden' }));
  return card;
}
function patchPost(card, p) {
  const lk = card.querySelector('.like-post');
  lk.classList.toggle('on', !!p.liked);
  lk.setAttribute('aria-pressed', String(!!p.liked));
  lk.querySelector('.n').textContent = fmtCount(p.likes);
  card.querySelector('.cmt .n').textContent = fmtCount(p.comments);
}
function avatarNode(author, size) {
  const cls = 'avatar ' + (size || '');
  // أي صورة حساب بتودّي على بروفايل صاحبها.
  const go = author && author.username ? (ev) => { if (ev) ev.stopPropagation(); openProfile(author.username); } : null;
  const node = author && author.avatar
    ? el('img', { class: cls, src: sized(author.avatar, 128), alt: '', loading: 'lazy', decoding: 'async' })
    : el('span', { class: cls, text: initial((author && (author.name || author.username)) || '?') });
  // ملف صورة مكسور (404) مايسيبش مكان فاضي: بنرجع للحرف الأول بدل أيقونة الصورة المكسورة.
  if (node.tagName === 'IMG') {
    node.onerror = () => {
      const sp = el('span', { class: cls, text: initial((author && (author.name || author.username)) || '?') });
      if (node.parentNode) node.parentNode.replaceChild(sp, node);
    };
  }
  // إطار المتجر بيتحط على صورتك انت بس، والباقي بيشوفوه كده في كل مكان.
  if (author && author.username && author.username === S.me && S.shop && S.shop.equipped && S.shop.equipped.frame) node.classList.add('shop-' + S.shop.equipped.frame);
  if (go) { node.classList.add('tap-prof'); node.setAttribute('role', 'button'); node.setAttribute('tabindex', '0'); node.onclick = go; node.onkeydown = (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(ev); } }; }
  return node;
}

// فلتر تبويب استكشاف: نفس قايمة المنشورات، بس مقصوصة أو مرتبة حسب الشريحة المختارة.
function feedView() {
  const f = S.feedFilter || 'all';
  let list = S.feed.slice();
  if (f === 'images') list = list.filter(p => p.photo);
  else if (f === 'links') list = list.filter(p => /https?:\/\//i.test(p.body || ''));
  else if (f === 'top') list.sort((a, b) => (b.likes + b.comments * 2) - (a.likes + a.comments * 2) || b.id - a.id);
  return list;
}
const watchedSent = new Set();
function markWatched(postId) {
  if (!postId || watchedSent.has(postId)) return;
  watchedSent.add(postId);
  api('POST', '/api/posts/' + postId + '/watched').then(r => {
    if (r && typeof r.watched === 'number') { S.watchedCount = r.watched; renderFeed(); }
  }).catch(() => { watchedSent.delete(postId); });
}
function renderFeed() {
  const box = $('#feed');
  if (!box) return;
  const view = feedView();
  // الهيكل لأول تحميل بس. بعد أول رد، الفاضي بيبان برسالته مهما كان: الهيكل مابيفضلش على الشاشة.
  const skeleton = !view.length && S.feedBusy && !S.feedLoaded && window.WaslaSkeleton;
  if (skeleton) {
    box.innerHTML = window.WaslaSkeleton(3);
    $('#feedEmpty').classList.add('hidden');
    $('#feedMore').classList.add('hidden');
    return;
  }
  // مع فلتر مشوي، بنفضي القايمة الأول عشان المنشورات اللي مش مطابقة تختفي فعلاً.
  if ((S.feedFilter || 'all') !== 'all') box.replaceChildren();
  syncList(box, view, p => 'p' + p.id, postSig, buildPost);
  for (const p of view) {
    const card = box.querySelector(`[data-key="p${p.id}"]`);
    if (card) { card._p = p; patchPost(card, p); }
  }
  $('#feedMore').classList.toggle('hidden', !S.feedMore || view.length === 0);
  const end = $('#feedEnd');
  const empty = view.length === 0;
  if (end) {
    // رسالة "خلصت الفيديوهات" مكانها الريلز بس، مش الاستكشاف.
    end.textContent = 'وصلت لآخر المنشورات هنا.';
    end.classList.toggle('hidden', S.feedMore || empty);
  }
  $('#feedEmpty').classList.toggle('hidden', view.length > 0 || (S.feedBusy && !S.feedLoaded));
  $('#feedEmpty').textContent = S.feed.length && !view.length
    ? 'مفيش منشورات بالفلتر ده.'
    : (S.feedScope === 'following' ? 'لسه مفيش منشورات من الناس اللي بتتابعهم.' : 'لسه مفيش منشورات. خليك أول واحد ينشر.');
}
async function loadFeed(first) {
  if (S.feedBusy && !first) return;
  const seq = ++S.feedSeq;
  const scope = S.feedScope;
  S.feedBusy = true;
  const more = $('#feedMore');
  if (more && !first) { more.disabled = true; more.textContent = 'بنحمّل…'; }
  try {
    const before = !first && S.feed.length ? S.feed[S.feed.length - 1].id : '';
    const q = [];
    if (before) q.push('before=' + before);
    if (scope === 'following') q.push('scope=following');
    const r = await api('GET', '/api/feed' + (q.length ? '?' + q.join('&') : ''));
    if (seq !== S.feedSeq) return;  // the tab changed while this was loading
    S.feedLoaded = true;
    if (first) S.feed = r.posts; else S.feed = S.feed.concat(r.posts);
    S.feedMore = r.posts.length === 15;
    if (typeof r.watched === 'number') S.watchedCount = r.watched;
    renderFeed();
  } catch (e) { if (seq === S.feedSeq) { S.feedLoaded = true; renderFeed(); toast(errText(e)); } }
  finally {
    if (seq === S.feedSeq) S.feedBusy = false;
    if (more) { more.disabled = false; more.textContent = 'منشورات أكتر'; }
  }
}
function setFeedFilter(f) {
  S.feedFilter = f;
  for (const b of $$('#exFilters [data-efilter]')) {
    const on = b.dataset.efilter === f;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
  renderFeed();
}
function setFeedScope(scope) {
  if (S.feedScope === scope) return;
  S.feedScope = scope;
  for (const b of $$('.feed-tabs [data-scope]')) {
    const on = b.dataset.scope === scope;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
  S.feed = [];
  S.feedMore = true;
  renderFeed();
  loadFeed(true);
}
function setChatFilter(f) {
  S.chatFilter = f;
  for (const b of $$('.chat-filters [data-filter]')) {
    const on = b.dataset.filter === f;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  }
  renderContacts();
}
async function togglePostLike(card) {
  const p = card._p;
  const was = !!p.liked;
  p.liked = !was; p.likes += was ? -1 : 1;
  patchPost(card, p);
  try {
    const r = await api('POST', `/api/posts/${p.id}/like`);
    p.liked = r.liked; p.likes = r.likes;
  } catch (e) { p.liked = was; p.likes += was ? 1 : -1; toast(errText(e)); }
  patchPost(card, p);
}
async function toggleComments(card) {
  const p = card._p;
  const box = card.querySelector('.comments');
  if (S.openComments.has(p.id)) { S.openComments.delete(p.id); box.classList.add('hidden'); box.replaceChildren(); return; }
  S.openComments.add(p.id);
  box.classList.remove('hidden');
  await drawComments(card);
}
async function drawComments(card) {
  const p = card._p;
  const box = card.querySelector('.comments');
  let list;
  try { list = (await api('GET', `/api/posts/${p.id}/comments`)).comments; }
  catch (e) { toast(errText(e)); return; }
  const input = el('input', { type: 'text', maxlength: '300', placeholder: 'اكتب تعليق…', 'aria-label': 'تعليق', enterkeyhint: 'send' });
  let busy = false;
  const send = el('button', { class: 'mini cmt-send', type: 'button', text: 'ابعت', onclick: async () => {
    const body = input.value.trim();
    if (!body || busy) return;
    busy = true; send.disabled = true;
    try {
      await api('POST', `/api/posts/${p.id}/comments`, { body });
      p.comments += 1;
      patchPost(card, p);
      await drawComments(card);
    } catch (e) { toast(errText(e)); }
    finally { busy = false; send.disabled = false; }
  } });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send.click(); } });
  const delComment = c => el('button', { class: 'linkish danger', type: 'button', text: 'امسح', onclick: async () => {
    if (!(await askConfirm('تمسح التعليق ده؟', 'امسح'))) return;
    try {
      await api('DELETE', `/api/comments/${c.id}`);
      p.comments = Math.max(0, p.comments - 1);
      patchPost(card, p);
      await drawComments(card);
    } catch (e) { toast(errText(e)); }
  } });
  const items = list.map(c => el('div', { class: 'cmt-row' }, [
    avatarNode(c.author, 'xs'),
    el('div', { class: 'cmt-body' }, [
      el('div', { class: 'cmt-who' }, [el('b', { class: 'cmt-name', text: c.author.name || c.author.username }), el('small', { class: 'cmt-at', text: '@' + c.author.username })]),
      el('p', { rich: c.body }),
      el('div', { class: 'cmt-acts' }, [el('button', { class: 'like-c' + (c.liked ? ' on' : ''), type: 'button', 'aria-pressed': String(!!c.liked), onclick: async () => {
        try {
          const r = await api('POST', `/api/comments/${c.id}/like`);
          c.liked = r.liked; c.likes = r.likes;
          await drawComments(card);
        } catch (e) { toast(errText(e)); }
      } }, [el('span', { text: '♥ ' }), el('span', { text: fmtCount(c.likes) })]),
      ...(c.mine ? [delComment(c)] : [el('button', { class: 'linkish rep-c', type: 'button', text: 'بلّغ', 'aria-label': 'بلّغ عن التعليق', onclick: () => reportComment(c.id) })])]),
    ]),
  ]));
  box.replaceChildren(el('div', { class: 'cmt-list' }, items.length ? items : [el('p', { class: 'muted cmt-none', text: 'مفيش تعليقات لسه. ابدأ إنت.' })]), el('div', { class: 'cmt-in' }, [input, send]));
}

function cpSync() {
  const f = $('#postPhoto').files[0];
  const v = $('#postVideo') && $('#postVideo').files[0];
  $('#postPhotoName').textContent = f ? f.name : '';
  if (v) $('#postPhotoName').textContent = v.name;
  const prev = $('#cpPrev');
  if (cpUrl) { URL.revokeObjectURL(cpUrl); cpUrl = ''; }
  if (f) { cpUrl = URL.createObjectURL(f); $('#cpImg').src = cpUrl; }
  prev.classList.toggle('hidden', !f);
  $('#cpCount').textContent = $('#postText').value.length + '/500';
}
let cpUrl = '';
let cpTrack = null;
let publishAbort = null;
let cpStart = 0, cpLen = 30, cpDur = 0, cpAu = null;
function cpClipLabel() {
  const end = cpDur ? Math.min(cpDur, cpStart + cpLen) : cpStart + cpLen;
  return fmtDur(cpStart) + ' – ' + fmtDur(end);
}
function cpPaintClip() {
  const row = $('#cpClip');
  if (!row) return;
  row.classList.toggle('hidden', !cpTrack);
  if (!cpTrack) return;
  const s = $('#cpClipStart');
  const maxStart = Math.max(0, Math.floor((cpDur || 0) - 1));
  s.max = String(maxStart);
  if (cpStart > maxStart) cpStart = maxStart;
  s.value = String(Math.floor(cpStart));
  $('#cpClipLen').value = String(cpLen);
  $('#cpClipLbl').textContent = cpClipLabel();
}
function cpPaintMusic() {
  $('#cpMusic').classList.toggle('hidden', !cpTrack);
  $('#cpMusicName').textContent = cpTrack ? cpTrack.name + (cpTrack.artist ? ' · ' + cpTrack.artist : '') : '';
  cpPaintClip();
}
async function cpLoadDur(trackId) {
  cpDur = 0;
  try {
    if (cpAu) { cpAu.pause(); cpAu = null; }
    cpAu = new Audio('/api/music/' + trackId);
    cpAu.preload = 'metadata';
    await new Promise((res, rej) => {
      cpAu.addEventListener('loadedmetadata', res, { once: true });
      cpAu.addEventListener('error', rej, { once: true });
      setTimeout(rej, 6000);
    });
    cpDur = isFinite(cpAu.duration) ? cpAu.duration : 0;
  } catch (e) { cpDur = 0; }
  cpPaintClip();
}
// تجربة المقطع: بيشغّل من البداية المختارة ويقف عند آخرها.
function cpPlayClip() {
  if (!cpTrack) return;
  if (!cpAu || cpAu.getAttribute('data-t') !== String(cpTrack.id)) {
    cpAu = new Audio('/api/music/' + cpTrack.id);
    cpAu.setAttribute('data-t', String(cpTrack.id));
    cpAu.preload = 'auto';
  }
  if (window.WaslaAudio) window.WaslaAudio.own(cpAu);
  const end = cpStart + cpLen;
  try { cpAu.currentTime = cpStart; } catch (e) {}
  cpAu.ontimeupdate = () => { if (cpAu.currentTime >= end) { cpAu.pause(); try { cpAu.currentTime = cpStart; } catch (e) {} } };
  cpAu.play().catch(() => toast('مش قادر يشغل الأغنية'));
}
async function cpLoadTracks(q) {
  const box = $('#cpPickList');
  try {
    const r = await api('GET', '/api/stories/music' + (q ? '?q=' + encodeURIComponent(q) : ''));
    if (!r.tracks.length) { box.replaceChildren(el('p', { class: 'muted', text: 'مفيش أغاني في المكتبة لسه.' })); return; }
    box.replaceChildren(...r.tracks.map(t => el('button', { type: 'button', class: 'cp-track', onclick: () => { cpTrack = { id: t.id, name: t.name, artist: t.artist }; cpStart = 0; cpLen = 30; cpPaintMusic(); cpLoadDur(t.id); $('#cpPick').classList.add('hidden'); } }, [
      el('b', { text: t.name }), el('small', { text: t.artist || '' }),
    ])));
  } catch (e) { toast(errText(e)); }
}
let postAudio = null, postAudioBtn = null;
function parseLrc(t) {
  const out = [], re = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
  String(t || '').split(/\r?\n/).forEach(ln => {
    let m, last = 0; const times = []; re.lastIndex = 0;
    while ((m = re.exec(ln))) { times.push(Number(m[1]) * 60 + Number(m[2])); last = re.lastIndex; }
    const tx = ln.slice(last).trim(); if (times.length && tx) times.forEach(x => out.push({ t: x, x: tx }));
  });
  return out.sort((a, b) => a.t - b.t);
}
function buildPostMusic(m) {
  const lrc = parseLrc(m.lyrics);
  const plain = lrc.length > 1 ? '' : String(m.lyrics || '').replace(/\[[^\]]*\]/g, '').trim();
  const play = el('button', { type: 'button', class: 'pm-play', 'aria-label': 'تشغيل', text: '▶' });
  const bar = el('input', { type: 'range', min: '0', max: '100', step: '0.1', value: '0', class: 'pm-bar', 'aria-label': 'موضع الأغنية' });
  const tm = el('small', { class: 'pm-tm', text: '0:00' });
  const nudge = d => { const a = ensure(); if (a.duration) { a.currentTime = Math.max(0, Math.min(a.duration - 0.1, a.currentTime + d)); } };
  const back10 = el('button', { type: 'button', class: 'pm-sk', 'aria-label': 'رجوع ١٠ ثواني', text: '-10', onclick: () => nudge(-10) });
  const fwd10 = el('button', { type: 'button', class: 'pm-sk', 'aria-label': 'تقديم ١٠ ثواني', text: '+10', onclick: () => nudge(10) });
  const ly = el('div', { class: 'pm-ly' + (lrc.length > 1 ? ' lrc' : ''), hidden: '' });
  ly.hidden = true;
  const box = el('div', { class: 'post-music' }, [
    el('div', { class: 'pm-row' }, [play, el('div', { class: 'pm-info' }, [el('b', { text: m.name }), el('small', { text: m.artist || '' })]),
      ...(m.lyrics ? [el('button', { type: 'button', class: 'pm-lyb', text: 'كلمات', onclick: () => { ly.hidden = !ly.hidden; } })] : [])]),
    el('div', { class: 'pm-seek' }, [back10, bar, fwd10, tm]),
    ly,
  ]);
  if (plain) ly.textContent = plain;
  let au = null, pendingFrac = null;
  const segStart = Number(m.start) || 0, segLen = Number(m.len) || 0;
  const stopOthers = () => { if (window.WaslaAudio) window.WaslaAudio.own(au); else if (postAudio && postAudio !== au) { postAudio.pause(); } };
  const fs_ = x => Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0');
  const ensure = () => {
    if (au) return au;
    au = new Audio(m.url);
    au.preload = 'auto';
    au.addEventListener('loadedmetadata', () => {
      if (pendingFrac !== null && au.duration) { au.currentTime = pendingFrac * au.duration; pendingFrac = null; }
    });
    au.addEventListener('timeupdate', () => {
      if (segLen && au.currentTime >= segStart + segLen) { try { au.currentTime = segStart; } catch (e) {} }
      if (au.duration && !bar.matches(':active')) bar.value = String((au.currentTime / au.duration) * 100);
      tm.textContent = fs_(au.currentTime) + (au.duration ? ' / ' + fs_(au.duration) : '');
      if (lrc.length > 1) {
        let cur = ''; for (const l of lrc) { if (l.t <= au.currentTime + 0.15) cur = l.x; else break; }
        if (ly.textContent !== cur) ly.textContent = cur;
      }
    });
    au.addEventListener('pause', () => { play.textContent = '▶'; });
    au.addEventListener('play', () => { play.textContent = '⏸'; });
    au.addEventListener('ended', () => { play.textContent = '▶'; bar.value = '0'; });
    if (window.WaslaAudio) window.WaslaAudio.watch(box, () => au);
    return au;
  };
  // Dragging the bar moves the audio itself right away, even before the first play.
  const seekFrac = f => {
    const a = ensure();
    if (a.duration) a.currentTime = f * a.duration; else pendingFrac = f;
  };
  bar.oninput = () => seekFrac(Number(bar.value) / 100);
  play.onclick = () => {
    const a = ensure();
    if (a.paused) {
      if (segLen && (a.currentTime < segStart || a.currentTime >= segStart + segLen)) { try { a.currentTime = segStart; } catch (e) {} }
      stopOthers(); postAudio = a; if (lrc.length > 1) ly.hidden = false; a.play().catch(() => toast('مش قادر يشغل الأغنية'));
    } else a.pause();
  };
  box._stop = () => { if (au) au.pause(); };
  return box;
}
function openComposer() {
  S.profileUser = null;
  for (const b of $$('.cp-type')) { const on = b.dataset.composeType === 'post'; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
  $('#postGo').textContent = 'انشر';
  cpSetStatus('');
  cpPaintMusic();
  $('#cpName').textContent = S.me || '';
  $('#cpAv').textContent = String(S.me || '؟').trim().charAt(0);
  $('#composePage').classList.remove('hidden');
  document.body.classList.add('cp-open');
  cpSync();
  setTimeout(() => $('#postText').focus(), 50);
}
function closeComposer() {
  $('#cpPick').classList.add('hidden');
  $('#composePage').classList.add('hidden');
  document.body.classList.remove('cp-open');
}

function cpSetStatus(text, kind = '') {
  const n = $('#cpStatus');
  if (!n) return;
  n.textContent = text || '';
  n.className = 'cp-status' + (kind ? ' ' + kind : '');
}

// ---------- تسجيل صوت للمنشور ----------
let cpRec = null, cpChunks = [], cpRecStart = 0, cpRecTick = null, cpRecAuto = null, cpRecFile = null, cpRecDur = 0;
const CP_REC_MAX = 300;
function cpRecState(text, show) {
  const n = $('#cpRecState');
  if (!n) return;
  n.textContent = text || '';
  n.classList.toggle('hidden', !show);
}
function cpRecReset(keepFile) {
  if (!keepFile) { cpRecFile = null; cpRecDur = 0; cpRecState('', false); }
  const b = $('#cpRecBtn');
  if (b) { b.classList.remove('rec'); b.textContent = '🎙️ سجّل صوتك'; }
}
function cpRecStop() {
  if (!cpRec) return;
  try { cpRec.stop(); } catch (e) { cpRec = null; cpRecReset(false); }
}
async function cpRecToggle() {
  if (cpRec) return cpRecStop();
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder)) {
    toast('التسجيل مش متاح هنا، اختار ملف صوت');
    const f = $('#postAudio');
    if (f) f.click();
    return;
  }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { return toast('محتاجين إذن المايك عشان نسجّل'); }
  const mime = pickMime();
  const opts = Object.assign({ audioBitsPerSecond: 32000 }, mime ? { mimeType: mime } : {});
  cpRec = new MediaRecorder(stream, opts);
  cpChunks = [];
  cpRec.ondataavailable = e => { if (e.data && e.data.size) cpChunks.push(e.data); };
  cpRec.onstop = () => {
    stream.getTracks().forEach(t => t.stop());
    const dur = Math.round((Date.now() - cpRecStart) / 1000);
    const type = (cpRec && cpRec.mimeType) || mime || 'audio/webm';
    cpRec = null;
    clearInterval(cpRecTick);
    clearTimeout(cpRecAuto);
    const b = $('#cpRecBtn');
    if (b) { b.classList.remove('rec'); b.textContent = '🎙️ سجّل صوتك'; }
    if (!cpChunks.length) return cpRecState('', false);
    const blob = new Blob(cpChunks, { type });
    const ext = /mp4/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : 'webm';
    cpRecFile = new File([blob], 'voice-' + Date.now() + '.' + ext, { type });
    cpRecDur = dur;
    cpRecState('اتسجل ' + fmtDur(dur) + ' · اضغط هنا للمسح', true);
  };
  cpRecStart = Date.now();
  cpRec.start();
  const b = $('#cpRecBtn');
  if (b) { b.classList.add('rec'); b.textContent = '⏹ وقّف التسجيل'; }
  cpRecState('بنسجل 0:00', true);
  cpRecTick = setInterval(() => cpRecState('بنسجل ' + fmtDur((Date.now() - cpRecStart) / 1000), true), 250);
  cpRecAuto = setTimeout(() => { if (cpRec) cpRecStop(); }, CP_REC_MAX * 1000);
}

// Post composer: text post, or a photo/video post with the text as its caption.
async function publishPost() {
  const ta = $('#postText');
  const body = ta.value.trim();
  const file = $('#postPhoto').files[0];
  const vfile = $('#postVideo') && $('#postVideo').files[0];
  const afile = ($('#postAudio') && $('#postAudio').files[0]) || cpRecFile;
  if (!file && !vfile && !afile && !body && !cpTrack) return toast('اكتب حاجة الأول');
  const btn = $('#postGo');
  const cancel = $('#cpCancel');
  const originalText = btn.textContent;
  publishAbort = new AbortController();
  btn.disabled = true;
  if (cancel) cancel.classList.remove('hidden');
  cpSetStatus(vfile || file || afile ? 'تحضير الرفع…' : 'بننشر…');
  try {
    if (vfile) {
      const prepared = window.WaslaMedia ? await window.WaslaMedia.prepareVideo(vfile, { onProgress: p => cpSetStatus('ضغط الفيديو ' + p + '%') }) : vfile;
      cpSetStatus(prepared !== vfile ? 'الفيديو اتضغط، بنرفعه…' : 'رفع الفيديو…');
      // الفيديو مكانه الريلز بس: مش بينزل في الاستكشاف.
      const r = await uploadSmart('/api/posts/video?caption=' + encodeURIComponent(body) + '&surface=reels', prepared, p => { btn.textContent = p + '%'; cpSetStatus('رفع الفيديو ' + p + '%'); }, publishAbort.signal);
      if (window.WaslaReels && window.WaslaReels.openAt) setTimeout(() => window.WaslaReels.openAt(r.post.id), 400);
    } else if (file) {
      const prepared = window.WaslaMedia ? await window.WaslaMedia.prepareImage(file) : file;
      const r = await uploadRaw('/api/posts/photo?caption=' + encodeURIComponent(body) + (cpTrack ? '&music_id=' + encodeURIComponent(cpTrack.id) + '&music_start=' + cpStart + '&music_len=' + cpLen : ''), prepared, p => { btn.textContent = p + '%'; cpSetStatus('رفع الصورة ' + p + '%'); }, publishAbort.signal);
      S.feed.unshift(r.post);
    } else if (afile) {
      // منشور صوتي: نفس فكرة الصورة، بس الملف بيروح لراوت الصوت (١٠ ميجا / ٥ دقايق).
      // السيرفر لازم يعرف الطول، فبنقراه من الملف نفسه قبل الرفع.
      cpSetStatus('بنقرا الصوت…');
      const durSec = await audioDuration(afile);
      if (!durSec) { cpSetStatus(''); toast('الملف الصوتي مش مقروء'); btn.disabled = false; if (cancel) cancel.classList.add('hidden'); return; }
      const r = await uploadRaw('/api/posts/audio?caption=' + encodeURIComponent(body) + '&dur=' + durSec + (cpTrack ? '&music_id=' + encodeURIComponent(cpTrack.id) : ''), afile, p => { btn.textContent = p + '%'; cpSetStatus('رفع الصوت ' + p + '%'); }, publishAbort.signal);
      S.feed.unshift(r.post);
    } else {
      const r = await api('POST', '/api/posts', cpTrack ? { body, music_id: cpTrack.id, music_start: cpStart, music_len: cpLen } : { body });
      S.feed.unshift(r.post);
    }
    ta.value = '';
    $('#postPhoto').value = '';
    if ($('#postVideo')) $('#postVideo').value = '';
    if ($('#postAudio')) $('#postAudio').value = '';
    cpRecReset(false);
    $('#postPhotoName').textContent = '';
    cpTrack = null;
    cpSync();
    closeComposer();
    showTab('explore');
    renderFeed();
    toast(vfile ? 'الفيديو اتنشر في الريلز' : file ? 'الصورة اتنشرت في الاستكشاف' : 'المنشور اتنشر في الاستكشاف');
  } catch (e) {
    if (e.aborted) cpSetStatus('الرفع اتلغى', 'bad');
    else { cpSetStatus('فشل النشر — جرّب تاني', 'bad'); toast(errText(e)); }
    btn.textContent = 'إعادة النشر';
  } finally {
    publishAbort = null;
    btn.disabled = false;
    if (cancel) cancel.classList.add('hidden');
    if (btn.textContent !== 'إعادة النشر') btn.textContent = originalText;
  }
}

// ---------- stories ----------
async function storyReply(peer, text) {
  const username = String(peer.username || peer.name || '').replace(/^@/, '').trim();
  if (!username || username === S.me) throw new Error('story_self');
  // A story can be a lighter first contact: connect the two members before sending
  // the encrypted reply through the same E2E chat path used everywhere else.
  if (!S.contactInfo.has(username)) {
    try { await api('POST', '/api/contacts', { username }); await loadContacts(); }
    catch (e) { throw new Error('story_contact'); }
  }
  return queueMessage(username, '↩️ رد على قصتك: ' + text);
}

async function loadStories() {
  if (!window.WaslaStories || !S.meId) return;
  try {
    if (!S.storyUi) {
      S.storyUi = await window.WaslaStories.init({
        mount: '#stories-slot',
        api: '/api/stories',
        me: { id: S.meId, name: S.me },
        meUser: { id: S.meId, username: S.me, name: S.me },
        onReply: (story, user, text) => storyReply(user, text),
        onReport: (story, user) => api('POST', '/api/report/' + encodeURIComponent(user.username), { reason: 'story' }).catch(() => {}),
      });
    } else {
      await S.storyUi.reload();
    }
  } catch (e) { /* keep the feed usable when stories are temporarily unavailable */ }
  return S.storyUi;
}

// ---------- profile ----------
async function openPeopleList(kind, username) {
  const sheet = $('#listSheet');
  $('#listTitle').textContent = kind === 'followers' ? 'المتابعين' : 'بيتابع';
  const box = $('#listBody');
  box.replaceChildren(el('p', { class: 'muted pl-wait', text: 'بنجيب القائمة…' }));
  sheet.classList.remove('hidden');
  try {
    const r = await api('GET', '/api/profile/' + encodeURIComponent(username) + '/' + kind);
    const rows = (r.people || []).map(u => el('button', { class: 'noti-item', type: 'button', onclick: () => {
      sheet.classList.add('hidden');
      openProfile(u.username);
    } }, [avatarNode(u, 'sm'), el('span', { class: 'pl-txt' }, [
      el('b', { text: u.name || u.username }),
      el('small', { text: atUser(u.username) }),
    ]), el('span', { class: 'pl-go', 'aria-hidden': 'true' })]));
    box.replaceChildren(...(rows.length ? rows : [el('p', { class: 'muted', text: kind === 'followers' ? 'مفيش متابعين لسه' : 'مش بيتابع حد لسه' })]));
  } catch (e) {
    box.replaceChildren(el('p', { class: 'muted', text: e && e.status === 403 ? 'الحساب ده خاص' : 'تعذر تحميل القائمة' }));
  }
}

let profReturnTab = null;
function closeProfile() {
  const box = $('#profBox'), pane = $('#paneMe'), screen = $('#profScreen');
  if (screen) screen.classList.add('hidden');
  if (box && pane) pane.appendChild(box);
  document.body.style.overflow = '';
  S.profileUser = null;
  showTab(profReturnTab || 'explore');
  profReturnTab = null;
}
async function openProfile(username) {
  if (window.WaslaAudio) window.WaslaAudio.stopAll();
  S.profileUser = username;
  const chatCol = $('#chatCol');
  if (chatCol) chatCol.classList.remove('open');
  const mine = String(username || '').toLowerCase() === String(S.me || '').toLowerCase();
  const box = $('#profBox'), host = $('#profHost'), screen = $('#profScreen');
  if (!mine && box && host && screen) {
    if (screen.classList.contains('hidden')) profReturnTab = S.tab || 'explore';
    host.appendChild(box);
    screen.classList.remove('hidden');
    screen.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    const t = $('#profBackTitle'); if (t) t.textContent = atUser(username);
    const bk = $('#profBack'); if (bk) bk.onclick = closeProfile;
  } else {
    if (box && screen) {
      const pane0 = $('#paneMe');
      if (pane0 && box.parentElement !== pane0) pane0.appendChild(box);
      screen.classList.add('hidden');
      document.body.style.overflow = '';
    }
    showTab('me');
  }
  const pane = $('#paneMe');
  pane.dataset.user = username;
  const cachedProf = profCache[String(username || '').toLowerCase()];
  if (cachedProf) paintProfile(cachedProf.p, cachedProf.items);
  try {
    const r = await api('GET', '/api/profile/' + encodeURIComponent(username));
    const p = r.profile;
    profCache[String(username || '').toLowerCase()] = { p, items: r.items };
    paintProfile(p, r.items);
  } catch (e) { toast(errText(e)); }
}
// رسم البروفايل منفصل عن الجلب: نفس الشكل بالظبط، بس بيترسم فورًا من الكاش وبعدها بيتحدّث.
function paintProfile(p, items) {
    $('#profCover').style.backgroundImage = p.cover ? `url("${p.cover}")` : '';
    $('#profCover').classList.toggle('has', !!p.cover);
    $('#profAv').replaceChildren();
    $('#profAv').append(p.avatar ? el('img', { src: sized(p.avatar, 400), alt: '' }) : el('span', { text: initial(p.username) }));
    $('#profName').textContent = atUser(p.username);
    const ttlEl = $('#profTitle');
    if (ttlEl) {
      if (p.title && p.title.label) { ttlEl.textContent = p.title.label; ttlEl.className = 'ttl-badge ' + (p.title.tone || 'gold'); }
      else { ttlEl.textContent = ''; ttlEl.className = 'ttl-badge hidden'; }
    }
    $('#profMeta').textContent = 'عضو من ' + fmtDay(p.joined);
    const dn = $('#profDisplay');
    dn.textContent = p.name || p.username;
    dn.classList.toggle('hidden', !p.name || p.name === p.username);
    const bioEl = $('#profBio');
    bioEl.textContent = p.bio || '';
    bioEl.classList.toggle('hidden', !p.bio);
    $('#stPosts').textContent = fmtCount(p.posts);
    $('#stFollowers').textContent = fmtCount(p.followers);
    $('#stFollowing').textContent = fmtCount(p.following);
    // قوايم المتابعين لصاحب الحساب بس: مش باب للوصول لحساب حد من غير ما تبحث عنه.
    const ownLists = () => p.username === S.me;
    $('#stFollowers').parentElement.onclick = () => { if (ownLists()) openPeopleList('followers', p.username); else toast('قوايم المتابعين بتظهر لصاحب الحساب بس'); };
    $('#stFollowing').parentElement.onclick = () => { if (ownLists()) openPeopleList('following', p.username); else toast('قوايم المتابعين بتظهر لصاحب الحساب بس'); };
    $('#profFollow').textContent = p.followed ? 'شيل المتابعة' : 'تابع';
    $('#profFollow').classList.toggle('on', !!p.followed);
    $('#profBlock').textContent = p.blocked ? 'فك الحظر' : 'احظره';
    $('#profMine').classList.toggle('hidden', !p.isMe);
    $('#profOther').classList.toggle('hidden', p.isMe);
    $('#profAdd').onclick = async () => { await addContact(p.username); showTab('chat'); };
    const photos = (items || []).filter(it => it.photo);
    $('#profGrid').replaceChildren(...photos.map(it => el('a', { class: 'prof-tile', href: it.photo, target: '_blank', rel: 'noopener' }, [
      el('img', { src: it.photo, alt: 'صورة من ' + p.username, loading: 'lazy', decoding: 'async' }),
    ])));
    $('#profGrid').classList.toggle('hidden', photos.length === 0);
    $('#profItems').replaceChildren(...(items && items.length ? items.map(it => {
      const c = buildPost(it);
      patchPost(c, it);
      return c;
    }) : [el('p', { class: 'muted', text: 'مفيش منشورات لسه' })]));
}
const profCache = {};
function confirmPostDelete(card) {
  if (card.querySelector('.post-delete-confirm')) return Promise.resolve(false);
  return new Promise(resolve => {
    const previous = document.activeElement;
    const box = el('div', { class: 'warn-box post-delete-confirm', role: 'alertdialog', 'aria-label': 'مسح المنشور' });
    const finish = value => { box.remove(); if (previous && previous.isConnected) previous.focus(); resolve(value); };
    const yes = el('button', { type: 'button', class: 'warn-yes', text: 'امسح المنشور', onclick: () => finish(true) });
    const no = el('button', { type: 'button', class: 'warn-no', text: 'إلغاء', onclick: () => finish(false) });
    box.append(el('p', { text: 'تمسح المنشور ده؟ مش هتقدر ترجّعه.' }), el('div', { class: 'warn-row' }, [yes, no]));
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === yes ? no : yes).focus(); }
    });
    card.append(box);
    box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    no.focus({ preventScroll: true });
  });
}
async function deletePost(card) {
  const p = card._p;
  if (!await confirmPostDelete(card)) return;
  try {
    await api('DELETE', `/api/posts/${p.id}`);
    S.feed = S.feed.filter(x => x.id !== p.id);
    S.openComments.delete(p.id);
    card.remove();
    renderFeed();
    toast('البوست اتمسح');
  } catch (e) { toast(errText(e)); }
}
async function followToggle() {
  const u = S.profileUser;
  try { await api('POST', '/api/follow/' + encodeURIComponent(u)); openProfile(u); }
  catch (e) { toast(errText(e)); }
}
async function blockToggle() {
  const u = S.profileUser;
  const unblock = $('#profBlock').textContent === 'فك الحظر';
  if (!unblock && !confirm('تحظر @' + u + '؟ مش هيقدر يبعتلك رسايل ولا يشوف بروفايلك.')) return;
  try {
    const r = await api('POST', '/api/block/' + encodeURIComponent(u));
    toast(r.blocked ? 'اتحظر' : 'اتفك الحظر');
    openProfile(u);
  } catch (e) { toast(errText(e)); }
}
// لوح البلاغ: أسباب جاهزة + ملاحظة اختيارية، بدل prompt بتاع المتصفح. نفس اللوح للحساب والمنشور والتعليق.
const REPORT_REASONS = [['spam', 'سبام أو إعلانات'], ['abuse', 'كلام مسيء أو كراهية'], ['harass', 'تحرش أو تنمّر'], ['nudity', 'محتوى خادش'], ['fake', 'انتحال شخصية'], ['other', 'حاجة تانية']];
function reportReasonText(r) {
  const s = String(r || ''), m = s.match(/^([a-z]+)(?::\s*([\s\S]*))?$/);
  const hit = m && REPORT_REASONS.find(x => x[0] === m[1]);
  return hit ? hit[1] + (m[2] ? ' — ' + m[2] : '') : s;
}
function askReport(title) {
  return new Promise(resolve => {
    const prev = document.activeElement;
    let code = '';
    const note = el('textarea', { class: 'rep-note', rows: '2', maxlength: '300', placeholder: 'تفاصيل زيادة (اختياري)', 'aria-label': 'تفاصيل البلاغ' });
    const send = el('button', { type: 'button', class: 'rep-send', text: 'ابعت البلاغ', disabled: '' });
    const cancel = el('button', { type: 'button', class: 'rep-cancel', text: 'إلغاء' });
    const chips = REPORT_REASONS.map(([k, label]) => el('button', { type: 'button', class: 'rep-chip', 'aria-pressed': 'false', 'data-k': k, text: label, onclick: e => {
      code = k;
      chips.forEach(c => c.setAttribute('aria-pressed', String(c === e.currentTarget)));
      send.disabled = false;
    } }));
    const card = el('div', { class: 'rep-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
      el('div', { class: 'rep-grab', 'aria-hidden': 'true' }),
      el('h3', { class: 'rep-title', text: title }),
      el('p', { class: 'rep-sub', text: 'البلاغ بيوصل لإدارة وصلة بس، وصاحب المحتوى مش هيعرف مين بلّغ.' }),
      el('div', { class: 'rep-chips' }, chips), note,
      el('div', { class: 'rep-row' }, [send, cancel]),
    ]);
    const wrap = el('div', { class: 'rep-sheet' }, [card]);
    const done = v => { wrap.remove(); document.removeEventListener('keydown', onKey, true); if (prev && prev.isConnected) prev.focus(); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('click', e => { if (e.target === wrap) done(null); });
    cancel.onclick = () => done(null);
    send.onclick = () => { if (code) done({ code, reason: note.value.trim().slice(0, 300) }); };
    document.body.append(wrap);
    chips[0].focus({ preventScroll: true });
  });
}
async function sendReport(path, title) {
  const r = await askReport(title);
  if (!r) return;
  try { await api('POST', path, r); toast('البلاغ وصل، شكرًا'); }
  catch (e) { toast(errText(e)); }
}
async function reportUser() {
  const u = S.profileUser;
  if (!u) return;
  const r = await askReport('بلّغ عن ' + atUser(u));
  if (!r) return;
  try { await api('POST', '/api/report/' + encodeURIComponent(u), { reason: r.code + (r.reason ? ': ' + r.reason : '') }); toast('البلاغ وصل، شكرًا'); }
  catch (e) { toast(errText(e)); }
}
const reportPost = card => card && card._p && sendReport('/api/posts/' + encodeURIComponent(card._p.id) + '/report', 'بلّغ عن المنشور ده');
const reportComment = id => sendReport('/api/comments/' + encodeURIComponent(id) + '/report', 'بلّغ عن التعليق ده');

// Crop step for profile photos: the user drags and zooms inside a circle (picture) or a banner frame (cover),
// and only that part is uploaded, resized, as a JPEG. Any shape or size of source picture works.
function openCropper(file, mode) {
  return new Promise(async resolve => {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      try { bmp = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = URL.createObjectURL(file); }); }
      catch (e2) { toast('الصورة دي مش مفهومة، جرب صورة تانية'); return resolve(null); }
    }
    const iw = bmp.width, ih = bmp.height;
    const circle = mode === 'avatar';
    const vw = Math.min(circle ? 300 : 340, Math.floor(window.innerWidth * 0.88));
    const vh = circle ? vw : Math.round(vw / 3);
    const outW = circle ? 512 : 1200, outH = circle ? 512 : 400;
    let min = Math.max(vw / iw, vh / ih), z = 1, ox = 0, oy = 0;
    const scale = () => min * z;
    const clamp = () => {
      const sw = iw * scale(), sh = ih * scale();
      ox = Math.min(0, Math.max(vw - sw, ox)); oy = Math.min(0, Math.max(vh - sh, oy));
    };
    ox = (vw - iw * scale()) / 2; oy = (vh - ih * scale()) / 2; clamp();
    const back = el('div', { class: 'crop-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': circle ? 'قص الصورة الشخصية' : 'قص الغلاف' });
    const cv = el('canvas', { width: vw * 2, height: vh * 2, style: `width:${vw}px;height:${vh}px;touch-action:none;display:block;background:#000` });
    const frame = el('div', { class: 'crop-frame' + (circle ? ' round' : ''), style: `width:${vw}px;height:${vh}px` }, [cv]);
    const range = el('input', { type: 'range', min: '1', max: '4', step: '0.01', value: '1', 'aria-label': 'تكبير' });
    const done = el('button', { class: 'mini', type: 'button', text: 'احفظ' });
    const cancel = el('button', { class: 'mini ghost', type: 'button', text: 'إلغاء' });
    back.append(el('div', { class: 'crop-box' }, [
      el('p', { class: 'crop-hint', text: circle ? 'حرّك وكبّر الصورة جوه الدايرة' : 'حرّك وكبّر عشان تختار الجزء اللي يظهر في الغلاف' }),
      frame, range, el('div', { class: 'crop-btns' }, [done, cancel]),
    ]));
    document.body.append(back);
    const ctx = cv.getContext('2d');
    const draw = () => { ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(bmp, ox * 2, oy * 2, iw * scale() * 2, ih * scale() * 2); };
    draw();
    const setZoom = (nz, cx, cy) => {
      nz = Math.min(4, Math.max(1, nz));
      const old = scale(); z = nz;
      const f = scale() / old;
      ox = cx - (cx - ox) * f; oy = cy - (cy - oy) * f; clamp(); range.value = String(z); draw();
    };
    const ptrs = new Map(); let pinch = 0;
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    cv.addEventListener('pointermove', e => {
      const prev = ptrs.get(e.pointerId); if (!prev) return;
      if (ptrs.size === 2) {
        ptrs.set(e.pointerId, [e.clientX, e.clientY]);
        const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) setZoom(z * d / pinch, vw / 2, vh / 2); pinch = d; return;
      }
      ox += e.clientX - prev[0]; oy += e.clientY - prev[1]; ptrs.set(e.pointerId, [e.clientX, e.clientY]); clamp(); draw();
    });
    const up = e => { ptrs.delete(e.pointerId); pinch = 0; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', e => { e.preventDefault(); setZoom(z * (e.deltaY < 0 ? 1.08 : 0.92), vw / 2, vh / 2); }, { passive: false });
    range.addEventListener('input', () => setZoom(Number(range.value), vw / 2, vh / 2));
    const close = v => { back.remove(); if (bmp.close) bmp.close(); resolve(v); };
    cancel.addEventListener('click', () => close(null));
    done.addEventListener('click', async () => {
      const out = document.createElement('canvas'); out.width = outW; out.height = outH;
      const k = outW / vw; const c = out.getContext('2d');
      c.fillStyle = '#fff'; c.fillRect(0, 0, outW, outH);
      c.drawImage(bmp, ox * k, oy * k, iw * scale() * k, ih * scale() * k);
      let q = 0.9, blob;
      do { blob = await new Promise(r => out.toBlob(r, 'image/jpeg', q)); q -= 0.1; } while (blob && blob.size > 1200 * 1024 && q > 0.3);
      close(blob);
    });
  });
}
async function uploadPhoto(kind, input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const blob = await openCropper(file, kind);
    if (!blob) return;
    await api('POST', kind === 'cover' ? '/api/me/cover' : '/api/me/avatar', blob);
    toast('الصورة اتحفظت');
    openProfile(S.me);
  } catch (e) { toast(errText(e)); }
}

// ---------- chat extras: reply, edit, delete, reactions, photos, disappearing messages ----------
const REACTION_SET = ['\u{1F44D}', '❤️', '\u{1F602}', '\u{1F62E}', '\u{1F622}', '\u{1F64F}'];
const PHOTO_SAFE_BYTES = 1400 * 1024;   // the server takes up to 1536 KB, encryption adds a little
const TIMER_TEXT = { 0: 'الرسايل ما بتتمسحش', 86400: 'بعد 24 ساعة', 604800: 'بعد 7 أيام' };

function snippetOf(m) {
  if (!m) return 'رسالة';
  if (m.deleted) return 'رسالة اتمسحت';
  if (m.kind === 'photo') return 'صورة';
  if (m.kind === 'photos') return 'صور';
  if (m.kind === 'file') return 'ملف';
  if (m.kind === 'voice') return 'رسالة صوتية';
  if (m.kind === 'reel') return 'فيديو';
  const t = (m.dec && m.dec.t) || '';
  return t.length > 60 ? t.slice(0, 60) + '…' : t;
}
function reactionBar(m) {
  const list = (m.reactions || []).filter(r => r.count > 0);
  if (!list.length) return null;
  return el('div', { class: 'rx' }, list.map(r => el('span', { class: 'rx-chip' + (r.mine ? ' on' : ''), text: r.emoji + (r.count > 1 ? ' ' + r.count : '') })));
}
function msgActions(m, mine) {
  const kids = [el('button', { type: 'button', class: 'act', text: 'رد', onclick: () => setCtx('reply', m) })];
  if (m.kind === 'text' && m.dec && m.dec.t) kids.push(el('button', { type: 'button', class: 'act', text: 'نسخ', onclick: () => copyMsg(m) }));
  if (mine && m.kind === 'text') kids.push(el('button', { type: 'button', class: 'act', text: 'تعديل', onclick: () => setCtx('edit', m) }));
  if (m.kind === 'text' && !mine) kids.push(el('button', { type: 'button', class: 'act', text: 'تحويل', onclick: () => openForward(m) }));
  if (m.kind === 'text') kids.push(el('button', { type: 'button', class: 'act', text: S.pinnedByPeer.get(S.chat) === m.id ? 'فك التثبيت' : 'تثبيت', onclick: () => togglePin(m) }));
  kids.push(el('button', { type: 'button', class: 'act danger', text: 'امسح عندي', onclick: () => hideMessage(m) }));
  if (mine) kids.push(el('button', { type: 'button', class: 'act danger', text: 'امسح عند الكل', onclick: () => deleteMessage(m) }));
  const palette = el('div', { class: 'palette' }, REACTION_SET.map(e => el('button', { type: 'button', class: 'emo', text: e, 'aria-label': 'تفاعل ' + e, onclick: () => reactTo(m, e) })));
  return el('div', { class: 'msg-acts' }, [palette, el('div', { class: 'act-row' }, kids)]);
}
async function copyMsg(m) {
  const t = m.dec && m.dec.t;
  if (!t) return;
  try { await navigator.clipboard.writeText(t); toast('اتنسخت'); }
  catch (e) { toast('حدد الرسالة وانسخها'); }
}
function setCtx(mode, m) {
  S.ctx = { mode, m };
  $('#ctxText').textContent = mode === 'reply' ? 'رد على: ' + snippetOf(m) : 'بتعدّل: ' + snippetOf(m);
  $('#ctxBar').classList.remove('hidden');
  const input = $('#msgInput');
  if (mode === 'edit') input.value = (m.dec && m.dec.t) || '';
  input.focus();
}
function clearCtx() {
  const was = S.ctx;
  S.ctx = null;
  const bar = $('#ctxBar');
  if (bar) bar.classList.add('hidden');
  if (was && was.mode === 'edit') { $('#msgInput').value = ''; $('#sendBtn').classList.remove('ready'); }
}
function takeReplyId() {
  const id = S.ctx && S.ctx.mode === 'reply' && S.ctx.m.id ? S.ctx.m.id : null;
  if (S.ctx && S.ctx.mode === 'reply') clearCtx();
  return id;
}
function markDeleted(m) {
  m.deleted = true; m.text = ''; m.dec = { t: '' }; m.voice = null; m.edited = false; m.reactions = [];
}
async function editMessage(m, text) {
  if (!m.id || m.deleted || m.kind !== 'text') return;
  try {
    const wire = m.enc ? await seal(peerOf(m), { t: text }) : text;
    await api('PATCH', '/api/messages/' + m.id, { text: wire });
    m.text = wire; m.dec = { t: text }; m.edited = true; m.failed = false;
    renderMessages(false);
  } catch (e) { toast(errText(e)); }
}
function askConfirm(text, yesLabel) {
  return new Promise(resolve => {
    const dlg = $('#confDlg');
    const yes = $('#confYes'), no = $('#confNo');
    const done = v => {
      dlg.classList.add('hidden');
      yes.onclick = null; no.onclick = null; dlg.onclick = null; dlg.onkeydown = null;
      resolve(v);
    };
    $('#confText').textContent = text;
    yes.textContent = yesLabel;
    yes.onclick = () => done(true);
    no.onclick = () => done(false);
    dlg.onclick = e => { if (e.target === dlg) done(false); };
    dlg.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); done(false); } };
    dlg.classList.remove('hidden');
    no.focus();
  });
}
function jumpToMsg(id) {
  const node = rowForMsg(id);
  if (!node) { toast('الرسالة الأصلية مش ظاهرة دلوقتي'); return; }
  node.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
  node.classList.add('flash');
  setTimeout(() => node.classList.remove('flash'), 1300);
}
async function deleteMessage(m) {
  if (!m.id || m.deleted) return;
  if (!(await askConfirm('تمسح الرسالة دي عند الكل؟', 'امسح عند الكل'))) return;
  try {
    await api('DELETE', '/api/messages/' + m.id);
    markDeleted(m);
    renderMessages(false);
  } catch (e) { toast(errText(e)); }
}
async function hideMessage(m) {
  if (!m.id) return;
  if (!(await askConfirm('تمسح الرسالة دي عندك بس؟ الطرف التاني هيفضل شايفها.', 'امسح عندي'))) return;
  try {
    await api('POST', '/api/messages/' + m.id + '/hide');
    S.byId.delete(m.id);
    const list = S.msgs.get(S.chat);
    if (list) S.msgs.set(S.chat, list.filter(x => x.id !== m.id));
    renderMessages(true);
    loadContacts && loadContacts();
  } catch (e) { toast(errText(e)); }
}
async function reactTo(m, emoji) {
  if (!m.id || m.deleted) return;
  try {
    const r = await api('POST', '/api/messages/' + m.id + '/react', { emoji });
    m.reactions = r.reactions || [];
    renderMessages(false);
  } catch (e) { toast(errText(e)); }
}
function onEditEvent(msg) {
  const m = S.byId.get(msg.id);
  if (!m) return;
  m.text = msg.text; m.edited = true; m.dec = null;
  ensureDec(m).then(() => renderMessages(false));
}
function onDeletedEvent(msg) {
  const m = S.byId.get(msg.id);
  if (!m) return;
  markDeleted(m);
  renderMessages(false);
}
function onReactionEvent(d) {
  const m = S.byId.get(d.id);
  if (!m) return;
  m.reactions = d.reactions || [];
  renderMessages(false);
}
function onTimerEvent(d) {
  S.timers.set(d.with, d.seconds);
  if (S.chat !== d.with) return;
  setTimerUi();
  toast(d.seconds ? 'الرسايل هتتمسح ' + TIMER_TEXT[d.seconds] : 'الرسايل ما بتتمسحش تاني');
}
// Pinned message events: one pinned message per chat, seen by both members.
function onPinEvent(d) {
  const peer = typeof d.with === 'string' ? d.with : null;
  if (!peer) return;
  S.pinnedByPeer.set(peer, d.id || null);
  S.pinnedMsgByPeer.set(peer, d.id ? (S.byId.get(d.id) || { id: d.id }) : null);
  if (S.chat === peer) renderPinBar();
}
function renderPinBar() {
  const bar = $('#pinBar');
  if (!bar) return;
  const id = S.chat ? S.pinnedByPeer.get(S.chat) : null;
  const pm = id ? S.pinnedMsgByPeer.get(S.chat) : null;
  if (!id || !pm) { bar.classList.add('hidden'); bar.replaceChildren(); return; }
  bar.classList.remove('hidden');
  bar.replaceChildren(
    el('span', { class: 'pin-ico', text: '📌' }),
    el('span', { class: 'pin-txt', text: (pm.dec && pm.dec.t) || 'رسالة مثبتة' }),
    el('button', { type: 'button', class: 'pin-x', text: '✕', 'aria-label': 'اخفاء شريط التثبيت', onclick: e => { e.stopPropagation(); bar.classList.add('hidden'); } }),
  );
  bar.onclick = () => {
    const node = rowForMsg(id);
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
}
async function togglePin(m) {
  if (!m || !m.id || !S.chat) return;
  try {
    const r = await api('POST', '/api/messages/' + m.id + '/pin', {});
    S.pinnedByPeer.set(S.chat, r.pinned || null);
    S.pinnedMsgByPeer.set(S.chat, r.pinned ? m : null);
    renderPinBar();
    toast(r.pinned ? 'الرسالة اتثبتت' : 'اتشال التثبيت');
  } catch (e) { toast(errText(e)); }
}
// Forward a text message: pick a contact, the text is re-encrypted for that chat.
function openForward(m) {
  if (!m || m.kind !== 'text' || !m.dec) return;
  const list = $('#fwdList');
  const rows = (S.contacts || []).map(c => el('button', { type: 'button', class: 'fr-row fwd-row', onclick: () => doForward(m, c) }, [
    el('span', { class: 'fr-name', text: atUser(c) }),
  ]));
  list.replaceChildren(...(rows.length ? rows : [el('p', { class: 'muted', text: 'مفيش جهات اتصال', style: 'margin:0' })]));
  $('#fwdDlg').classList.remove('hidden');
}
function closeForward() { $('#fwdDlg').classList.add('hidden'); }
async function doForward(m, peer) {
  closeForward();
  if (!m.dec || !m.dec.t || !peer) return;
  const cid = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const info = S.contactInfo.get(peer);
  const local = { key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'text', enc: !(info && info.isBot), dec: { t: m.dec.t }, likes: 0, liked: false, mine: true, fwdFrom: m.from };
  const list = S.msgs.get(peer) || [];
  S.msgs.set(peer, list.concat([local]));
  if (S.chat === peer) renderMessages(true);
  try {
    if (!local.enc) { local.wire = { type: 'message', to: peer, text: m.dec.t, cid, fwd: m.id }; wsSend(local.wire); return; }
    const sealed = await seal(peer, { t: m.dec.t });
    local.text = sealed;
    local.wire = { type: 'message', to: peer, text: sealed, enc: 1, cid, fwd: m.id };
    wsSend(local.wire);
    if (S.chat === peer) renderMessages(true);
  } catch (e) {
    local.failed = true;
    if (S.chat === peer) renderMessages(true);
  }
}
function onGone(d) {
  for (const id of d.ids || []) {
    const m = S.byId.get(id);
    if (!m) continue;
    const list = S.msgs.get(peerOf(m)) || [];
    const at = list.indexOf(m);
    if (at >= 0) list.splice(at, 1);
    S.byId.delete(id);
  }
  renderMessages(false);
}
function setTimerUi() {
  const btn = $('#timerBtn');
  if (!btn || !S.chat) return;
  const cur = String(S.timers.get(S.chat) || 0);
  for (const it of $$('#timerMenu [data-sec]')) it.setAttribute('aria-checked', String(it.dataset.sec === cur));
  btn.classList.toggle('on', cur !== '0');
}
function toggleTimerMenu(open) {
  const menu = $('#timerMenu');
  const show = open === undefined ? menu.classList.contains('hidden') : open;
  menu.classList.toggle('hidden', !show);
  $('#timerBtn').setAttribute('aria-expanded', String(show));
}
async function changeTimer(seconds) {
  toggleTimerMenu(false);
  const peer = S.chat;
  if (!peer) return;
  try {
    const r = await api('PUT', '/api/chats/' + encodeURIComponent(peer) + '/timer', { seconds: Number(seconds) });
    S.timers.set(peer, r.seconds);
    toast('اتحفظ');
  } catch (e) { toast(errText(e)); }
  setTimerUi();
}
// كارت ريل جوه الشات: الفيديو نفسه بيتشغل في البابل، والكارت بيوديك للريل جوه فيد الريلز.
// مفيش لينك خارجي في الرسالة: اللي بيتخزن مشفّر هو رقم الريل بس.
const reelCache = new Map();
function reelPoster(url) {
  if (!url || url.indexOf('res.cloudinary.com') < 0 || url.indexOf('/video/upload/') < 0) return '';
  return url.replace(/\/video\/upload\/[^/]*\//, '/video/upload/so_0/').replace(/\.(mp4|mov|webm|m4v)$/i, '.jpg');
}
function reelCard(m) {
  const id = Number(m.dec && m.dec.r) || 0;
  const box = el('div', { class: 'reel-card' });
  const holder = el('div', { class: 'reel-card-media' });
  const owner = el('span', { class: 'reel-card-owner', text: '' });
  const cap = el('span', { class: 'reel-card-cap', text: '' });
  const meta = el('div', { class: 'reel-card-meta' }, [owner, cap]);
  const openBtn = el('button', { class: 'reel-card-open', type: 'button', text: 'افتح في الريلز' });
  box.append(holder, meta, openBtn);
  function paint(p) {
    holder.replaceChildren();
    const v = document.createElement('video');
    v.className = 'reel-card-video';
    v.src = p.video || ''; v.loop = true; v.muted = true; v.setAttribute('playsinline', ''); v.preload = 'metadata';
    const poster = reelPoster(p.video);
    if (poster) { const im = new Image(); im.onload = () => { v.poster = poster; }; im.src = poster; }
    const play = el('span', { class: 'reel-card-play', text: '▶' });
    v.onclick = () => {
      if (v.paused) { const q = v.play(); if (q && q.catch) q.catch(() => {}); if (play) play.style.display = 'none'; }
      else { v.pause(); if (play) play.style.display = ''; }
    };
    v.onplay = () => { if (play) play.style.display = 'none'; };
    v.onpause = () => { if (play) play.style.display = ''; };
    holder.append(v, play);
    owner.textContent = (p.author && (p.author.name || p.author.username)) || '';
    const t = String(p.body || '').trim();
    cap.textContent = t.length > 70 ? t.slice(0, 70) + '…' : t;
    openBtn.onclick = () => { if (window.WaslaReels && window.WaslaReels.openAt) window.WaslaReels.openAt(p.id); };
  }
  if (!id) { holder.append(el('div', { class: 'reel-card-broken', text: 'الفيديو مش متاح' })); return box; }
  const cached = reelCache.get(id);
  if (cached) paint(cached);
  else api('GET', '/api/posts/' + id).then(r => { if (r && r.post) { reelCache.set(id, r.post); paint(r.post); } else throw new Error('nf'); }).catch(() => {
    holder.replaceChildren(el('div', { class: 'reel-card-broken', text: 'الفيديو مش متاح' }));
    owner.remove(); cap.remove(); openBtn.remove();
  });
  return box;
}

/* المحفوظات: كل اللي الشخص حفظه، وبيتفتح من الريلز لو كان فيديو. */
async function openSaved() {
  const box = $('#savedList'); if (!box) return;
  $('#savedScreen').classList.remove('hidden');
  box.replaceChildren(el('div', { class: 'sv-load', 'aria-label': 'بنحمّل…' }, [el('i'), el('i'), el('i'), el('i')]));
  try {
    const r = await api('GET', '/api/saved');
    const items = r.posts || [];
    box.replaceChildren();
    if (!items.length) {
      const go = el('button', { class: 'btn primary sv-go', type: 'button', text: 'افتح الريلز' });
      go.onclick = () => { $('#savedScreen').classList.add('hidden'); showTab('reels'); };
      box.append(el('div', { class: 'sv-empty' }, [
        el('span', { class: 'sv-ico', 'aria-hidden': 'true' }),
        el('b', { text: 'لسه محفظتش حاجة' }),
        el('p', { text: 'اضغط علامة الحفظ في أي ريل أو منشور، وهتلاقيه هنا في أي وقت.' }),
        go,
      ]));
      return;
    }
    for (const p of items) {
      const media = p.kind === 'video' ? el('video', { src: p.video || '', muted: 'muted', playsinline: '', preload: 'metadata' })
        : p.photo ? el('img', { src: p.photo, alt: '' })
        : el('i', { class: 'sv-txt', text: String(p.body || '').slice(0, 90) });
      const b = el('button', { class: 'saved-item', type: 'button' }, [
        media,
        el('span', {}, [
          el('b', { text: (p.author && (p.author.name || p.author.username)) || '' }),
          el('small', { text: p.kind === 'video' ? 'ريل' : 'منشور' }),
        ]),
      ]);
      b.onclick = () => { $('#savedScreen').classList.add('hidden'); if (p.kind === 'video' && window.WaslaReels) window.WaslaReels.openAt(p.id); else if (p.author) openProfile(p.author.username); };
      box.append(b);
    }
  } catch (e) {
    const again = el('button', { class: 'btn sv-go', type: 'button', text: 'جرّب تاني' });
    again.onclick = () => openSaved();
    box.replaceChildren(el('div', { class: 'sv-empty sv-err' }, [el('b', { text: 'معرفناش نجيب المحفوظات' }), el('p', { text: errText(e) }), again]));
  }
}

async function sendReel(peer, postId) {
  const id = Number(postId) || 0;
  if (!id || !peer) return;
  const info = S.contactInfo.get(peer);
  if (info && info.isBot) { toast('البوت مش بيشوف الفيديوهات'); return; }
  const cid = uid();
  const replyTo = takeReplyId();
  const local = { key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'reel', enc: true, likes: 0, liked: false, mine: true, replyTo };
  local.dec = { t: '', r: String(id) };
  addMsg(peer, local);
  renderMessages(true);
  try {
    local.text = await seal(peer, { t: '', r: String(id) });
    local.wire = { type: 'message', to: peer, text: local.text, enc: 1, kind: 'reel', cid, replyTo, postId: id };
    wsSend(local.wire);
    toast('اتبعت');
  } catch (e) {
    local.failed = true;
    renderMessages(false);
    toast(e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : errText(e));
  }
}

// مشاركة ريل من صفحة /reels: الصفحة بترجع هنا بالريل، والاختيار بيتبعت من نفس دالة sendReel المشفرة.
async function shareReelFlow() {
  const q = new URLSearchParams(location.search);
  const id = Number(q.get('shareReel')) || 0;
  if (!id) return;
  history.replaceState(null, '', location.pathname);
  return shareReelSheet(id);
}
async function shareReelSheet(id) {
  if (!id) return;
  await loadContacts();
  const cs = (S.contacts || []).filter(c => !c.isBot);
  const sheet = el('div', { class: 'reel-share-sheet' });
  const close = el('button', { class: 'reel-sheet-close', type: 'button', text: '×', onclick: () => sheet.remove() });
  sheet.append(el('b', { text: 'ابعت الريل لمين؟' }), close);
  if (!cs.length) sheet.append(el('p', { class: 'reel-comments-empty', text: 'مفيش جهات اتصال لسه.' }));
  cs.forEach(c => {
    const b = el('button', { class: 'reel-share-row', type: 'button', text: c.name || c.username });
    b.onclick = async () => {
      b.disabled = true;
      try { await sendReel(c.username, id); sheet.remove(); openChat(c.username); }
      catch (e) { b.disabled = false; }
    };
    sheet.append(b);
  });
  // جروبات: نفس شيت المشاركة، والريل بيتحفظ كرسالة في الجروب مش كفيديو مرفوع تاني.
  let gs = [];
  try { const r = await api('GET', '/api/groups'); gs = (r.groups || r || []).filter(g => g && !g.pending); } catch (e) { gs = []; }
  if (gs.length && window.WaslaGroups && window.WaslaGroups.sendReel) {
    sheet.append(el('b', { class: 'reel-share-head', text: 'أو ابعت لجروب' }));
    gs.forEach(g => {
      const b = el('button', { class: 'reel-share-row', type: 'button', text: g.name });
      b.onclick = async () => {
        b.disabled = true;
        try { await window.WaslaGroups.sendReel(g.id, id); sheet.remove(); toast('اتبعت للجروب'); }
        catch (e) { b.disabled = false; }
      };
      sheet.append(b);
    });
  }
  document.body.append(sheet);
}

function photoView(m) {
  const img = el('img', { class: 'photo', alt: 'صورة' });
  if (m.photoUrl) img.src = m.photoUrl; else loadPhoto(m, img);
  return img;
}
async function loadPhoto(m, img) {
  try {
    const r = await fetch(m.voice, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('http');
    const raw = new Uint8Array(await r.arrayBuffer());
    const key = await crypto.subtle.importKey('raw', unb64(m.dec.p.k), { name: 'AES-GCM' }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
    m.photoUrl = URL.createObjectURL(new Blob([pt], { type: m.dec.p.m || 'image/jpeg' }));
    img.src = m.photoUrl;
  } catch (e) { img.alt = 'الصورة مش بتفتح'; img.classList.add('broken'); }
}
// ---------- ألبوم صور في الشات ----------
// كل صورة ليها مفتاحها، وبتتفك أول ما تبان في الشاشة بس، عشان 150 صورة ما يزحموش الجهاز مرة واحدة.
const albumObserver = ('IntersectionObserver' in window)
  ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { albumObserver.unobserve(en.target); if (en.target._albumLoad) en.target._albumLoad(); } });
  }, { rootMargin: '400px' })
  : null;
function photosView(m) {
  const urls = m.photos || [];
  const wrap = el('div', { class: 'photo-album' });
  wrap.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:4px;max-width:320px';
  urls.forEach(function (u, i) {
    const img = el('img', { class: 'photo', alt: 'صورة', loading: 'lazy', decoding: 'async' });
    img.style.cssText = 'width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:10px;background:rgba(255,255,255,.06);display:block';
    img._albumLoad = function () { loadAlbumPhoto(m, i, img); };
    wrap.append(img);
    if (albumObserver) albumObserver.observe(img); else img._albumLoad();
  });
  if (m.failed) { wrap.style.opacity = '.5'; wrap.title = 'الالبوم ما اتبعتش، اضغط عشان تحاول تاني'; wrap.onclick = function () { retryAlbum(m); }; }
  return wrap;
}
async function loadAlbumPhoto(m, i, img) {
  if (img.dataset.done) return;
  img.dataset.done = '1';
  try {
    const url = (m.photos || [])[i];
    const p = m.dec && m.dec.ps ? m.dec.ps[i] : null;
    if (!url || !p) throw new Error('missing');
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('http');
    const raw = new Uint8Array(await r.arrayBuffer());
    const key = await crypto.subtle.importKey('raw', unb64(p.k), { name: 'AES-GCM' }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
    img.src = URL.createObjectURL(new Blob([pt], { type: p.m || 'image/jpeg' }));
  } catch (e) { img.alt = 'الصورة مش بتفتح'; img.classList.add('broken'); }
}

async function shrinkPhoto(file) {
  const bmp = await createImageBitmap(file);
  let max = 1600;
  for (let pass = 0; pass < 4; pass++) {
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.85, 0.7, 0.55]) {
      const b = await new Promise(res => c.toBlob(res, 'image/jpeg', q));
      if (b && b.size <= PHOTO_SAFE_BYTES) return b;
    }
    max = Math.round(max * 0.7);
  }
  return null;
}
async function sendPhoto(file) {
  if (!S.chat || !S.priv) return;
  const peer = S.chat;
  const info = S.contactInfo.get(peer);
  // المساعد بيقرا الصور: بنبعتها بنفس مسار الملف (نص عادي بمفتاح)، وهو اللي بيفكها ويشوفها.
  if (info && info.isBot) return sendFile(file);
  let blob = null;
  try { blob = await shrinkPhoto(file); } catch (e) { return toast('الصورة دي مش مقروءة، جرب صورة تانية'); }
  if (!blob) return toast('الصورة كبيرة قوي، جرب صورة أصغر');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const cid = uid();
  const replyTo = takeReplyId();
  const local = { key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'photo', enc: true, likes: 0, liked: false, mine: true, replyTo };
  addMsg(peer, local);
  renderMessages(true);
  try {
    // Same idea as voice: the photo gets its own random AES key, and that key travels inside the encrypted message.
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
    const up = await api('POST', '/api/photo', new Blob([concat(iv, ct)]));
    const p = { k: b64(raw), m: 'image/jpeg' };
    local.dec = { t: '', p };
    local.text = await seal(peer, { t: '', p });
    local.voice = '/api/voice/' + up.name;
    local.wire = { type: 'message', to: peer, text: local.text, enc: 1, kind: 'photo', file: up.name, cid, replyTo };
    outboxPut({ cid, to: peer, ct: local.text, enc: 1, replyTo: replyTo || null, ts: local.ts, kind: 'photo', wire: local.wire, tries: 0, state: 'pending' });
    wsSend(local.wire);
    armAck(local);
  } catch (e) {
    local.failed = true;
    renderMessages(false);
    toast(e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : errText(e));
  }
}

// ألبوم في الشات: تذكرة بعدد الصور، وكل صورة بتتصغّر وتتشفر وتترفع لوحدها، والرسالة بتتبعت مرة واحدة في الآخر.
// لو الرفع وقف في النص، مفيش رسالة اتبعتت أصلاً، وإعادة المحاولة بتكمل بنفس الـ cid فمفيش رسالة مكررة.
async function sendPhotos(files) {
  if (!S.chat || !S.priv) return;
  const peer = S.chat;
  const info = S.contactInfo.get(peer);
  // مع المساعد: صور واحدة واحدة بنفس مسار الملف (المساعد بيشوف لحد ٤ صور في الطلب).
  if (info && info.isBot) {
    const list = Array.prototype.slice.call(files || [], 0, 4);
    for (const f of list) await sendFile(f);
    return;
  }
  const list = Array.prototype.slice.call(files || [], 0, 150);
  if (!list.length) return;
  if (list.length === 1) return sendPhoto(list[0]);
  // لو الطرف التاني لسه معملش مفاتيح، نوقف قبل ما نرفع 150 صورة على الفاضي.
  try { await sharedKey(peer); } catch (e) { return toast(e && e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : errText(e)); }
  const cid = uid();
  const replyTo = takeReplyId();
  const local = { key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'photos', enc: true, likes: 0, liked: false, mine: true, replyTo, dec: { t: '', ps: [] }, photos: [] };
  local._src = list;
  addMsg(peer, local);
  renderMessages(true);
  await pushAlbum(local, list, peer);
}

async function pushAlbum(local, list, peer) {
  if (local._busy) return;
  local._busy = true;
  try {
    if (!local.ticket) local.ticket = (await api('POST', '/api/photo/ticket', { n: list.length })).ticket;
    for (let i = local.photos.length; i < list.length; i++) {
      const blob = await shrinkPhoto(list[i]);
      if (!blob) throw new Error('photo_big');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
      const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
      const up = await api('POST', '/api/photo?ticket=' + encodeURIComponent(local.ticket), new Blob([concat(iv, ct)]));
      local.photos.push('/api/voice/' + up.name);
      local.dec.ps.push({ k: b64(raw), m: 'image/jpeg' });
      toast('بنرفع الصور ' + (i + 1) + '/' + list.length);
      renderMessages(false);
    }
    if (!local.wire) {
      local.text = await seal(peer, { t: '', ps: local.dec.ps });
      local.wire = { type: 'message', to: peer, text: local.text, enc: 1, kind: 'photos', files: local.photos.map(function (u) { return String(u).split('/').pop(); }), cid: local.cid, replyTo: local.replyTo };
    }
    outboxPut({ cid: local.cid, to: peer, ct: local.text, enc: 1, replyTo: local.replyTo || null, ts: local.ts, kind: 'photos', wire: local.wire, tries: 0, state: 'pending' });
    wsSend(local.wire);
    local.failed = false;
    hideToast();   // شريط "بنرفع الصور ٣/٣" يقف أول ما الالبوم يتبعت، مش يفضل فوق صندوق الكتابة
    // لو الـack ما رجعش (الشبكة قطعت والسوكت اتقفل)، نعلّم الرسالة فاشلة بدل ما تفضل معلقة،
    // والضغط عليها بيعيد إرسال نفس الـwire بنفس الـcid فمفيش رسالة مكررة.
    const sentCid = local.cid;
    setTimeout(function () {
      if (local.cid === sentCid && !local.id && !local.deleted) {
        local.failed = true;
        renderMessages(false);
        toast('الالبوم ما اتبعتش، اضغط عليه عشان تحاول تاني');
        // السوكت لو كان قافل، الرسالة بترجع للطابور وبتتبعت لوحدها أول ما الاتصال يرجع (نفس الـcid).
        try { if (!S.ws || S.ws.readyState !== 1) S.queue.push(JSON.stringify(local.wire)); } catch (e) { /* retry stays manual */ }
      }
    }, ACK_MS);
  } catch (e) {
    local.failed = true;
    console.error('album failed', (e && (e.stack || e.message)) || String(e), e && e.status, e && e.data && e.data.error);
    renderMessages(false);
    toast(e && e.message === 'photo_big' ? 'فيه صورة كبيرة قوي، جرب صور أصغر' : errText(e));
  } finally {
    local._busy = false;
  }
}

// إعادة إرسال ألبوم جاهز: الرسالة ما بتتحولش لـ«اتبعتت» غير لما الـack يوصل فعلاً.
// قبل كده كانت بتعلّمها ناجحة أول ما ترميها على السوكت، فلو الإطار ضاع كانت بتفضل
// شكلها متبعتة والسيرفر مفيهوش حاجة — رسالة ضايعة والطرفين فاكرين إنها وصلت.
async function retryAlbum(m) {
  if (m._busy) return;
  if (!m.wire) {
    const e = outboxRead().find(x => x.cid === m.cid);
    if (e && e.wire) m.wire = e.wire;
  }
  if (m.wire) return resendAlbum(m);
  const list = m._src || [];
  if (!list.length) { toast('الالبوم ده مش محفوظ عندنا، ابعته تاني من الأول'); return; }
  await pushAlbum(m, list, peerOf(m));
}

function resendAlbum(m) {
  if (!S.ws || S.ws.readyState !== 1) {
    m.failed = true;
    outboxUpdate(m.cid, { state: 'failed' });
    renderMessages(false);
    toast('مفيش اتصال دلوقتي. الالبوم لسه ما اتبعتش، اضغط عليه تاني لما الشبكة ترجع.');
    return;
  }
  try { wsSend(m.wire); } catch (e) { m.failed = true; renderMessages(false); return; }
  m.failed = false;
  renderMessages(false);
  armAck(m);   // لو مفيش تأكيد في ACK_MS بيرجع فاشل تاني ويفضل فاشل
}

// ---------- ملفات في الشات: فيديو، PDF، أي حاجة ----------
// الملف بيتشفّر في الجهاز بمفتاحه الخاص (زي الصورة بالظبط)، بيتقسم أجزاء ٨ ميجا، وكل جزء بيترفع
// raw على كلاوديناري عن طريق السيرفر (سقف كلاوديناري ١٠ ميجا للجزء). مفيش بايت على فوليوم السيرفر،
// ومفيش رسالة بتتبعت غير لما كل الأجزاء تنجح. الأجزاء اللي اترفعت بتفضل محفوظة لو الإرسال فشل،
// فالضغط على الرسالة بيكمّل من غير ما يرفع تاني من الأول.
const FILE_MAX_BYTES = 100 * 1024 * 1024;
// كل جزء = IV (١٢ بايت) + ciphertext + تاج GCM (١٦ بايت)، فالسقف الصافي ٨ ميجا ناقص ٦٤ بايت عشان الجزء ما يعديش سقف السيرفر.
const FILE_PART_BYTES = 8 * 1024 * 1024 - 64;
const FILE_KEEP = new Map();   // cid -> { keyRaw, parts: [url], size, name, mime }

function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' بايت';
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' كيلو';
  return (n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0) + ' ميجا';
}
function fileKindOf(mime, name) {
  const m = String(mime || '');
  const ext = String(name || '').split('.').pop().toLowerCase();
  if (m.indexOf('video/') === 0 || /^(mp4|mov|m4v|webm|mkv)$/.test(ext)) return 'video';
  if (m.indexOf('image/') === 0) return 'image';
  if (m.indexOf('audio/') === 0) return 'audio';
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (/^(zip|rar|7z|tar|gz)$/.test(ext)) return 'archive';
  return 'file';
}
const FILE_GLYPH = { video: '🎬', image: '🖼️', audio: '🎵', pdf: '📄', archive: '🗜️', file: '📎' };

function openFilePicker() {
  const i = $('#chatFile');
  if (!i) return;
  i.value = '';
  i.click();
}

// شيت تأكيد قبل أي رفع: مفيش أجزاء بتترفع قبل ما العضو يقول «إرسال».
function confirmFile(file) {
  if (!S.chat || !S.priv) return;
  const peer = S.chat;
  const info = S.contactInfo.get(peer);
  if (!file || !file.size) return toast('الملف فاضي');
  if (file.size > FILE_MAX_BYTES) return toast('أقصى حجم للملف ١٠٠ ميجا، والملف ده ' + fmtBytes(file.size));
  const back = el('div', { class: 'sheet-back' });
  const sheet = el('div', { class: 'sheet', role: 'dialog', 'aria-label': 'إرسال ملف' });
  const close = () => back.remove();
  back.addEventListener('click', e => { if (e.target === back) close(); });
  sheet.append(el('div', { class: 'sheet-grab' }));
  sheet.append(el('div', { class: 'file-confirm' }, [
    el('div', { class: 'file-glyph', text: FILE_GLYPH[fileKindOf(file.type, file.name)] || '📎' }),
    el('div', { class: 'file-meta' }, [
      el('div', { class: 'file-name', text: file.name || 'ملف' }),
      el('div', { class: 'file-sub', text: fmtBytes(file.size) + (file.type ? ' · ' + file.type : '') }),
    ]),
  ]));
  const parts = Math.max(1, Math.ceil(file.size / FILE_PART_BYTES));
  sheet.append(el('p', { class: 'file-note', text: 'هيتبعت مشفّر على ' + parts + (parts === 1 ? ' جزء' : ' أجزاء') + '. مش هيتبعت أي حاجة قبل ما تدوس إرسال.' }));
  const go = el('button', { class: 'btn primary', type: 'button', text: 'إرسال' });
  go.onclick = () => { close(); sendFile(file); };
  const cancel = el('button', { class: 'btn', type: 'button', text: 'إلغاء' });
  cancel.onclick = close;
  sheet.append(el('div', { class: 'file-actions' }, [go, cancel]));
  back.append(sheet);
  document.body.append(back);
}

// سطر الملف في الشات: نفس الشكل للواحد وللدُفعة، عشان الكارت والتنزيل والفيديو ما يتغيروش.
function startFileMessage(file, peer, replyTo) {
  const cid = uid();
  const local = {
    key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'file', enc: true,
    likes: 0, liked: false, mine: true, replyTo: replyTo || null,
    dec: { t: '', f: { k: '', m: file.type || 'application/octet-stream', n: file.name || 'file', s: file.size, parts: [] } },
    progress: 0,
  };
  local._src = file;
  addMsg(peer, local);
  renderMessages(true);
  return local;
}

async function sendFile(file) {
  if (!S.chat || !S.priv) return;
  const peer = S.chat;
  const info = S.contactInfo.get(peer);
  const isBot = !!(info && info.isBot);
  // البوت مفيهوش مفاتيح: رسايله نص عادي، فملفه بيتبعت كحمولة نص عادي فيها المفتاح (السيرفر هو اللي بيقراها).
  if (!isBot) { try { await sharedKey(peer); } catch (e) { return toast(e && e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : errText(e)); } }
  const local = startFileMessage(file, peer, takeReplyId());
  await pushFile(local, file, peer);
}

// batch (اختياري): الدفعة اللي الملف ده جزء منها، عشان شريط التقدم الكلي يتحدّث مع كل جزء.
// بترجع { ok:true } أو { ok:false, code } ولو السبب حد من السيرفر: { ok:false, limit, retryAfter }.
async function pushFile(local, file, peer, batch) {
  if (local._busy) return { ok: false, code: 'busy' };
  local._busy = true;
  try {
    const keep = FILE_KEEP.get(local.cid) || { parts: [], keyRaw: null };
    FILE_KEEP.set(local.cid, keep);
    let key = null;
    if (keep.keyRaw) key = await crypto.subtle.importKey('raw', keep.keyRaw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    else { key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); keep.keyRaw = new Uint8Array(await crypto.subtle.exportKey('raw', key)); }
    const total = Math.max(1, Math.ceil(file.size / FILE_PART_BYTES));
    for (let i = keep.parts.length; i < total; i++) {
      const slice = file.slice(i * FILE_PART_BYTES, Math.min(file.size, (i + 1) * FILE_PART_BYTES));
      const bytes = new Uint8Array(await slice.arrayBuffer());
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
      const blob = new Blob([concat(iv, ct)], { type: 'application/octet-stream' });
      // x-file-id: السيرفر بيحسب الملف مرة واحدة في عدّاد الملفات مهما اتقسم أجزاء.
      const up = await uploadRaw('/api/file/part', blob, p => {
        local.progress = Math.round(((i + p / 100) / total) * 100);
        if (batch) { batch.curPct = local.progress; paintBatch(batch); }
        renderMessages(false);
      }, null, 'POST', { 'x-file-id': local.cid });
      keep.parts.push(up.url);
      local.dec.f.parts = keep.parts.slice();
      local.progress = Math.round(((i + 1) / total) * 100);
      renderMessages(false);
    }
    const f = { k: b64(keep.keyRaw), m: local.dec.f.m, n: local.dec.f.n, s: local.dec.f.s, parts: keep.parts.slice() };
    local.dec.f = f;
    local.progress = null;
    const peerInfo = S.contactInfo.get(peer);
    const toBot = !!(peerInfo && peerInfo.isBot);
    local.text = toBot ? JSON.stringify({ t: '', f }) : await seal(peer, { t: '', f });
    local.wire = { type: 'message', to: peer, text: local.text, enc: toBot ? 0 : 1, kind: 'file', cid: local.cid, replyTo: local.replyTo };
    outboxPut({ cid: local.cid, to: peer, ct: local.text, enc: toBot ? 0 : 1, replyTo: local.replyTo || null, ts: local.ts, kind: 'file', wire: local.wire, tries: 0, state: 'pending' });
    wsSend(local.wire);
    local.failed = false;
    FILE_KEEP.delete(local.cid);   // الأجزاء بقت جوه الرسالة المشفرة، مش محتاجينها في الذاكرة
    renderMessages(false);
    armAck(local);
    return { ok: true };
  } catch (e) {
    local.failed = true;
    local.progress = null;
    const code = (e && e.data && e.data.error) || '';
    local.failReason = code || (e && e.status ? 'http_' + e.status : 'network');
    renderMessages(false);
    // حد السيرفر: بنقول للعضو السبب والمدة، والملف بيفضل قابل للإكمال من الجزء اللي بعده.
    if (code === 'too_many_files' || code === 'too_many_bytes' || code === 'too_many_parts') {
      const secs = Number(e.data.retry_after) || 0;
      toast((ERR[code] || 'وصلت لحد الرفع المؤقت') + (secs ? ' استنى ' + fmtWait(secs) + '.' : ''));
      return { ok: false, limit: code, retryAfter: secs };
    }
    toast(e && e.status === 413 ? 'الجزء كبير على السيرفر' : (code === 'no_storage' ? 'التخزين الخارجي مش متاح دلوقتي، جرب بعد شوية' : errText(e)));
    return { ok: false, code: code || 'failed' };
  } finally {
    local._busy = false;
  }
}

async function retryFile(m) {
  if (m._busy) return;
  if (!m.wire) {
    const e = outboxRead().find(x => x.cid === m.cid);
    if (e && e.wire) m.wire = e.wire;
  }
  if (m.wire) {
    if (!S.ws || S.ws.readyState !== 1) { toast('مفيش اتصال دلوقتي. الملف لسه ما اتبعتش.'); return; }
    try { wsSend(m.wire); } catch (e) { return; }
    m.failed = false;
    renderMessages(false);
    armAck(m);
    return;
  }
  const file = m._src;
  if (!file) { toast('الملف ده مش محفوظ عندنا، ابعته تاني من الأول'); return; }
  await pushFile(m, file, peerOf(m));
}

// ---------- إرسال كذا ملف مرة واحدة ----------
// مفيش سقف على عدد الملفات اللي بيتختاروا: كل ملف بيتبعت رسالة لوحده بنفس الكارت والتنزيل
// والفيديو اللي شغالين بالفعل، وشريط واحد فوق خانة الكتابة بيوري التقدم الكلي، وكل ملف ليه
// نتيجته الواضحة (اتبعت / فشل واضغط عليه يكمّل). لو السيرفر رد بحد، بنوقف ونقول السبب والمدة،
// والأجزاء اللي اترفعت بتفضل محفوظة فالضغط على الملف بيكمّل من الجزء اللي بعده.
let BATCH = null;

function fmtWait(sec) {
  const s = Math.max(1, Math.round(Number(sec) || 0));
  if (s < 60) return s + ' ثانية';
  return Math.max(1, Math.round(s / 60)) + ' دقيقة';
}

function paintBatch(b) {
  if (!b) return;
  let bar = $('#batchBar');
  if (!bar) {
    const comp = $('.composer');
    if (!comp || !comp.parentNode) return;
    bar = el('div', { id: 'batchBar', class: 'batch-bar', role: 'status' });
    bar.append(el('span', { class: 'batch-txt' }), el('div', { class: 'file-progress' }, [el('i')]));
    const x = el('button', { class: 'batch-x', type: 'button', 'aria-label': 'وقّف الباقي', text: '✕' });
    x.onclick = () => { b.cancelled = true; paintBatch(b); };
    bar.append(x);
    comp.parentNode.insertBefore(bar, comp);
  }
  const pct = Math.min(100, Math.round(((b.done + (b.curPct || 0) / 100) / Math.max(1, b.total)) * 100));
  const txt = b.stopped
    ? 'وقفنا عند ' + b.done + ' من ' + b.total + ' · ' + (ERR[b.stopped] || 'حد الرفع') + (b.retryAfter ? ' استنى ' + fmtWait(b.retryAfter) + '.' : '')
    : b.cancelled
      ? 'وقفنا · اتبعت ' + b.sent + ' من ' + b.total
      : 'بنرفع الملف ' + Math.min(b.current || 1, b.total) + ' من ' + b.total + ' · ' + pct + '%';
  bar.querySelector('.batch-txt').textContent = txt;
  bar.querySelector('.file-progress i').style.width = Math.max(2, pct) + '%';
  bar.classList.toggle('done', !!b.stopped || b.cancelled || b.done >= b.total);
}

function endBatch(b) {
  if (BATCH === b) BATCH = null;
  const bar = $('#batchBar');
  if (bar) setTimeout(() => { if (BATCH !== b) bar.remove(); }, b.stopped ? 10000 : 6000);
}

// شيت تأكيد الدفعة: بيوري كل الملفات والمجموع قبل أي رفع.
function confirmFiles(list) {
  if (!S.chat || !S.priv) return;
  const files = list.filter(f => f && f.size);
  if (!files.length) return toast('الملفات دي فاضية');
  const empty = list.length - files.length;
  const back = el('div', { class: 'sheet-back' });
  const sheet = el('div', { class: 'sheet', role: 'dialog', 'aria-label': 'إرسال ملفات' });
  const close = () => back.remove();
  back.addEventListener('click', e => { if (e.target === back) close(); });
  sheet.append(el('div', { class: 'sheet-grab' }), el('h3', { text: 'إرسال ' + files.length + ' ملف' }));
  const rows = el('div', { class: 'batch-list' });
  let total = 0;
  for (const f of files) {
    total += f.size;
    rows.append(el('div', { class: 'batch-row' }, [
      el('div', { class: 'file-glyph', text: FILE_GLYPH[fileKindOf(f.type, f.name)] || '📎' }),
      el('div', { class: 'file-meta' }, [
        el('div', { class: 'file-name', text: f.name || 'ملف', title: f.name || '' }),
        el('div', { class: 'file-sub', text: fmtBytes(f.size) }),
      ]),
    ]));
  }
  sheet.append(rows);
  sheet.append(el('p', { class: 'file-note', text: 'المجموع ' + fmtBytes(total) + (empty ? ' · ' + empty + ' ملف فاضي اتشال' : '') + '. كل ملف بيتبعت مشفّر لوحده، وشريط واحد بيوري التقدم. مش هيتبعت أي حاجة قبل ما تدوس إرسال.' }));
  const go = el('button', { class: 'btn primary', type: 'button', text: 'إرسال' });
  go.onclick = () => { close(); sendFiles(files); };
  const cancel = el('button', { class: 'btn', type: 'button', text: 'إلغاء' });
  cancel.onclick = close;
  sheet.append(el('div', { class: 'file-actions' }, [go, cancel]));
  back.append(sheet);
  document.body.append(back);
}

async function sendFiles(files) {
  if (!S.chat || !S.priv || !files.length) return;
  const peer = S.chat;
  const info = S.contactInfo.get(peer);
  const isBot = !!(info && info.isBot);
  if (!isBot) {
    try { await sharedKey(peer); }
    catch (e) { return toast(e && e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : errText(e)); }
  }
  const b = { total: files.length, done: 0, sent: 0, failed: 0, current: 0, curPct: 0, cancelled: false, stopped: null, retryAfter: 0 };
  BATCH = b;
  const replyTo = takeReplyId();   // الرد بيخص أول ملف في الدفعة
  paintBatch(b);
  for (let i = 0; i < files.length; i++) {
    if (b.cancelled) break;
    b.current = i + 1;
    b.curPct = 0;
    paintBatch(b);
    const local = startFileMessage(files[i], peer, i === 0 ? replyTo : null);
    const r = await pushFile(local, files[i], peer, b);
    b.done = i + 1;
    if (r && r.ok) b.sent++; else b.failed++;
    if (r && r.limit) { b.stopped = r.limit; b.retryAfter = r.retryAfter || 0; break; }
    paintBatch(b);
  }
  b.curPct = 0;
  paintBatch(b);
  if (!b.stopped) {
    if (b.cancelled) toast('وقفنا: اتبعت ' + b.sent + ' من ' + b.total);
    else if (b.failed) toast('اتبعت ' + b.sent + ' من ' + b.total + '. ' + b.failed + ' فشلوا — اضغط على الملف عشان تحاول تاني.');
    else toast('اتبعت ' + b.sent + ' ملف');
  }
  endBatch(b);
}

// فك تشفير جزء واحد من الرسالة (الـIV أول ١٢ بايت، والباقي ciphertext).
async function filePartBytes(f, url) {
  const r = await fetch(url, { credentials: 'omit' });
  if (!r.ok) throw new Error('part_http_' + r.status);
  const raw = new Uint8Array(await r.arrayBuffer());
  const key = await crypto.subtle.importKey('raw', unb64(f.k), { name: 'AES-GCM' }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
  return new Uint8Array(pt);
}

async function downloadFile(m) {
  const f = m.dec && m.dec.f;
  if (!f) return;
  try {
    toast('بننزّل الملف…');
    const chunks = [];
    for (const url of f.parts) chunks.push(await filePartBytes(f, url));
    const blob = new Blob(chunks, { type: f.m || 'application/octet-stream' });
    const a = el('a', { href: URL.createObjectURL(blob), download: f.n || 'file' });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    hideToast();
  } catch (e) {
    toast('الملف مش بينزل دلوقتي، جرب تاني');
  }
}

// فيديو: بنفك الأجزاء بالترتيب ونبدأ التشغيل بأول جزء، وبنكبّر الـblob ورا التشغيل لحد ما يكتمل.
function fileVideo(m, host) {
  const f = m.dec.f;
  const v = el('video', { class: 'file-video', controls: true, playsinline: true, preload: 'metadata' });
  v.setAttribute('playsinline', '');
  host.append(v);
  let url = null;
  const chunks = [];
  let idx = 0;
  let playing = false;
  const swap = () => {
    const at = v.currentTime || 0;
    const next = URL.createObjectURL(new Blob(chunks, { type: f.m || 'video/mp4' }));
    v.src = next;
    if (url) setTimeout(() => URL.revokeObjectURL(url), 5000);
    url = next;
    if (at) v.currentTime = at;
    if (!playing) { playing = true; v.play().catch(() => {}); }
  };
  const step = async () => {
    while (idx < f.parts.length) {
      const i = idx++;
      try { chunks.push(await filePartBytes(f, f.parts[i])); } catch (e) { v.controls = false; host.append(el('div', { class: 'file-sub', text: 'الفيديو مش بيفتح دلوقتي' })); return; }
      if (i === 0) swap();
      else if (!playing || v.error) swap();
    }
    if (!playing || v.error) swap();
  };
  v.addEventListener('error', () => { if (idx < f.parts.length) return; });
  step();
  return v;
}

function fileView(m) {
  const f = m.dec && m.dec.f;
  const wrap = el('div', { class: 'file-card' });
  if (!f) { wrap.append(el('div', { class: 'file-name', text: 'ملف' })); return wrap; }
  const kind = fileKindOf(f.m, f.n);
  const head = el('div', { class: 'file-head' }, [
    el('div', { class: 'file-glyph', text: FILE_GLYPH[kind] || '📎' }),
    el('div', { class: 'file-meta' }, [
      el('div', { class: 'file-name', text: f.n || 'ملف', title: f.n || '' }),
      el('div', { class: 'file-sub', text: fmtBytes(f.s) + (f.m ? ' · ' + String(f.m).replace(/^application\//, '') : '') }),
    ]),
  ]);
  wrap.append(head);
  if (m.progress != null) {
    const bar = el('div', { class: 'file-progress' }, [el('i', { style: 'width:' + Math.max(2, m.progress) + '%' })]);
    wrap.append(bar, el('div', { class: 'file-sub', text: 'بنرفع ' + m.progress + '%' }));
    return wrap;
  }
  if (m.failed) { wrap.append(el('div', { class: 'file-sub', text: 'ما اتبعتش، اضغط عشان تحاول تاني' })); wrap.onclick = () => retryFile(m); return wrap; }
  if (kind === 'video') { fileVideo(m, wrap); wrap.append(fileButtons(m, f)); return wrap; }
  wrap.append(fileButtons(m, f));
  return wrap;
}

function fileButtons(m, f) {
  const row = el('div', { class: 'file-actions' });
  const dl = el('button', { class: 'btn', type: 'button', text: 'تنزيل' });
  dl.onclick = e => { e.stopPropagation(); downloadFile(m); };
  row.append(dl);
  return row;
}

// ---------- account sheet ----------
function setPrivacyUi(on) {
  const b = $('#privBtn');
  b.dataset.on = on ? '1' : '0';
  b.textContent = on ? 'الحساب مقفول، اضغط تفتحه' : 'اقفل الحساب';
  $('#privNote').textContent = on ? 'اللي مش متابعك مش هيشوف منشوراتك، والطلبات بتستنى موافقتك.' : 'أي حد يقدر يشوف منشوراتك.';
}
async function loadPrivacy() {
  if (!$('#privBtn') || !S.me) return;
  try { const r = await api('GET', '/api/profile/' + encodeURIComponent(S.me)); setPrivacyUi(!!(r.profile && r.profile.private)); }
  catch (e) { /* keep the default text */ }
}
async function togglePrivacy() {
  const next = $('#privBtn').dataset.on !== '1';
  try { const r = await api('PUT', '/api/me/privacy', { private: next }); setPrivacyUi(!!r.private); toast('اتحفظ'); loadRequests(); }
  catch (e) { toast(errText(e)); }
}
async function loadRequests() {
  const box = $('#frList');
  if (!box || !S.me) return;
  try {
    const r = await api('GET', '/api/follow-requests');
    const rows = (r.requests || []).map(q => el('div', { class: 'fr-row' }, [
      el('span', { class: 'fr-name', text: atUser(q.username) }),
      el('button', { type: 'button', class: 'mini', text: 'اقبل', onclick: () => decideRequest(q.username, 'approve') }),
      el('button', { type: 'button', class: 'mini', text: 'ارفض', onclick: () => decideRequest(q.username, 'deny') }),
    ]));
    box.replaceChildren(...(rows.length ? rows : [el('p', { class: 'muted', text: 'مفيش طلبات متابعة دلوقتي', style: 'margin:0' })]));
  } catch (e) { box.replaceChildren(); }
}
async function decideRequest(username, action) {
  try { await api('POST', '/api/follow-requests/' + encodeURIComponent(username) + '/' + action); toast(action === 'approve' ? 'اتقبل الطلب' : 'اترفض الطلب'); }
  catch (e) { toast(errText(e)); }
  loadRequests();
}

// ---------- owner moderation dashboard ----------
async function loadAdminReports() {
  const row = $('#adminReports');
  const box = $('#admList');
  if (!row || !box || !S.me) return;
  try {
    const r = await api('GET', '/api/admin/reports');
    row.hidden = false;
    const items = r.reports || [];
    const KIND = { user: 'حساب', post: 'منشور', comment: 'تعليق' };
    const rows = items.map(q => el('div', { class: 'fr-row rep-row' }, [
      el('div', { class: 'fr-name', text: (KIND[q.kind] || 'حساب') + ' · ' + atUser(q.target) + ' (بلاغ من ' + atUser(q.reporter) + ')' + (q.handled ? ' · اتقفل' : '') }),
      q.reason ? el('p', { class: 'muted', text: reportReasonText(q.reason), style: 'margin:0' }) : null,
      q.snippet ? el('p', { class: 'rep-snip', text: '«' + q.snippet + '»' }) : (q.gone ? el('p', { class: 'muted', text: 'المحتوى اتمسح', style: 'margin:0' }) : null),
      q.postId && !q.gone ? el('a', { class: 'mini ghost', href: '/p/' + encodeURIComponent(q.postId), target: '_blank', rel: 'noopener', text: 'افتح المنشور' }) : null,
      q.handled ? null : el('button', { type: 'button', class: 'mini', text: 'خلّصته', onclick: () => handleReport(q.id) }),
    ].filter(Boolean)));
    box.replaceChildren(...(rows.length ? rows : [el('p', { class: 'muted', text: 'مفيش بلاغات لحد دلوقتي', style: 'margin:0' })]));
  } catch (e) { row.hidden = true; }
}
async function handleReport(id) {
  try { await api('POST', '/api/admin/reports/' + encodeURIComponent(id) + '/handle'); toast('البلاغ اتقفل'); }
  catch (e) { toast(errText(e)); }
  loadAdminReports();
}
(() => { const admRow = document.getElementById('adminReports'); if (admRow) admRow.addEventListener('toggle', () => { if (admRow.open) loadAdminReports(); }); })();
async function changePassword() {
  const oldP = $('#pwOld').value;
  const newP = $('#pwNew').value;
  const note = $('#pwNote');
  note.textContent = '';
  if (!oldP) { note.textContent = 'اكتب الباسورد القديم'; return; }
  if (!checkPass(newP)) { note.textContent = 'الباسورد الجديد لازم يبقى 8 حروف على الأقل، وفيه حروف وأرقام'; return; }
  if (oldP === newP) { note.textContent = 'الباسورد الجديد لازم يكون غير القديم'; return; }
  const btn = $('#pwGo');
  btn.disabled = true;
  const body = { oldPassword: oldP, newPassword: newP };
  try {
    // The private key is re-wrapped with the new password on this device, so the same key still opens every chat.
    if (S.meKeys && S.meKeys.wrapped) {
      const cur = typeof S.meKeys.wrapped === 'string' ? JSON.parse(S.meKeys.wrapped) : S.meKeys.wrapped;
      let next = null;
      try { next = await WaslaWrap.rewrap(oldP, newP, cur); }
      catch (e) { note.textContent = 'الباسورد القديم غلط'; return; }
      body.wrappedKey = JSON.stringify(next);
    }
    await api('POST', '/api/password/change', body);
    if (body.wrappedKey) S.meKeys = { ...S.meKeys, wrapped: JSON.parse(body.wrappedKey) };
    $('#pwOld').value = '';
    $('#pwNew').value = '';
    note.textContent = 'الباسورد اتغير. الأجهزة التانية اتفصلت.';
  } catch (e) {
    note.textContent = e.data && e.data.error === 'wrong_password' ? 'الباسورد القديم غلط' : errText(e);
  } finally { btn.disabled = false; }
}

// ---------- devices (signed-in sessions) ----------
async function loadDevices() {
  const box = $('#devList');
  if (!box || !S.me) return;
  box.replaceChildren(el('p', { class: 'muted', text: 'جارٍ التحميل…', style: 'margin:0' }));
  try {
    const r = await api('GET', '/api/me/sessions');
    const rows = (r.sessions || []).map(d => el('div', { class: 'fr-row' }, [
      el('span', { class: 'fr-name dev-name', text: deviceLabel(d.ua) + (d.current ? ' (الجهاز ده)' : '') }),
      d.current ? null : el('button', { type: 'button', class: 'mini', text: 'خروج', onclick: () => revokeSession(d.id) }),
    ]));
    box.replaceChildren(...(rows.length ? rows : [el('p', { class: 'muted', text: 'مفيش أجهزة تانية', style: 'margin:0' })]));
  } catch (e) { box.replaceChildren(el('p', { class: 'muted', text: 'مش قادر يجيب الأجهزة', style: 'margin:0' })); }
}
function deviceLabel(ua) {
  const s = String(ua || '');
  if (/iphone|ipad|ios/i.test(s)) return 'جهاز Apple';
  if (/android/i.test(s)) return 'جهاز Android';
  if (/windows/i.test(s)) return 'Windows';
  if (/mac os|macintosh/i.test(s)) return 'Mac';
  if (/linux/i.test(s)) return 'Linux';
  return s.slice(0, 40) || 'جهاز غير معروف';
}
async function revokeSession(id) {
  try { await api('DELETE', '/api/me/sessions/' + id); toast('الجهاز اتفصل'); }
  catch (e) { toast(errText(e)); }
  loadDevices();
}

// ---------- recovery key from settings ----------
async function refreshRecoveryUi() {
  const box = $('#recBox');
  if (!box || !S.me) return;
  try {
    const r = await api('GET', '/api/me');
    S.meHasRecovery = !!(r.user && r.user.hasRecovery);
  } catch (e) { /* keep last state */ }
  const go = $('#recGo');
  go.classList.remove('hidden');
  go.textContent = S.meHasRecovery ? 'إنشاء مفتاح استرجاع جديد' : 'توليد';
  $('#recHave').classList.toggle('hidden', !S.meHasRecovery);
  const warn = $('#recWarn');
  if (warn) warn.classList.toggle('hidden', !S.meHasRecovery);
}
async function createRecovery() {
  const note = $('#recNote');
  note.textContent = '';
  const pass = $('#recPass').value;
  if (!pass) { note.textContent = 'اكتب كلمة السر الحالية'; return; }
  if (!S.meKeys || !S.meKeys.wrapped) { note.textContent = 'مفيش مفاتيح تشفير على الحساب ده'; return; }
  const btn = $('#recGo');
  btn.disabled = true;
  try {
    const cur = typeof S.meKeys.wrapped === 'string' ? JSON.parse(S.meKeys.wrapped) : S.meKeys.wrapped;
    const recKey = WaslaWrap.generateRecoveryKey();
    const blob = await WaslaWrap.rewrap(pass, recKey, cur);
    await api('POST', '/api/me/recovery-key', { password: pass, wrapped: JSON.stringify(blob) });
    S.meHasRecovery = true;
    $('#recPass').value = '';
    $('#recHave').classList.remove('hidden');
    const w = $('#recWarn'); if (w) w.classList.remove('hidden');
    const g = $('#recGo'); g.textContent = 'إنشاء مفتاح استرجاع جديد';
    // المفتاح بيتعرض جوه الإعدادات نفسها، مش في شاشة التسجيل (اللي مش ظاهرة هنا).
    const box = $('#recBox');
    let out = $('#recOut');
    if (!out) { out = el('div', { id: 'recOut' }); box.append(out); }
    out.replaceChildren(
      el('p', { class: 'muted', style: 'margin:8px 0 6px', text: 'ده مفتاحك الجديد. احفظه في مكان آمن، مش هيظهر تاني.' }),
      el('div', { class: 'rec-key ltr', dir: 'ltr', text: recKey }),
      el('div', { class: 'grp-actions', style: 'margin-top:8px' }, [
        el('button', { class: 'mini', type: 'button', text: 'انسخ المفتاح', onclick: async () => {
          try { await navigator.clipboard.writeText(recKey); toast('اتنسخ'); } catch (e) { toast('حدد المفتاح وانسخه'); }
        } }),
        el('button', { class: 'mini ghost', type: 'button', text: 'حفظته', onclick: () => out.remove() }),
      ])
    );
    out.scrollIntoView({ block: 'center' });
  } catch (e) {
    note.textContent = e && e.data && e.data.error === 'bad_password' ? 'كلمة السر غلط' : errText(e);
  } finally { btn.disabled = false; }
}

async function loadBlocked() {
  const box = $('#blkList');
  if (!box) return;
  try {
    const r = await api('GET', '/api/me/blocked');
    const rows = (r.blocked || []).map(u => el('div', { class: 'fr-row' }, [
      el('span', { class: 'fr-name', text: atUser(u.username) }),
      el('button', { type: 'button', class: 'mini ghost', text: 'إلغاء الحظر', onclick: async () => {
        try { await api('POST', '/api/block/' + encodeURIComponent(u.username)); toast('اتفك الحظر'); loadBlocked(); }
        catch (e) { toast(errText(e)); }
      } }),
    ]));
    box.replaceChildren(...(rows.length ? rows : [el('p', { class: 'muted', text: 'مفيش حد محظور دلوقتي', style: 'margin:0' })]));
  } catch (e) { box.replaceChildren(el('p', { class: 'muted', text: 'تعذر تحميل القائمة', style: 'margin:0' })); }
}

async function loadProfEdit() {
  const n = $('#dnInput'), b = $('#bioInput'), note = $('#dnNote');
  if (!n || !S.me) return;
  note.textContent = '';
  try {
    const r = await api('GET', '/api/profile/' + encodeURIComponent(S.me));
    const p = r.profile || {};
    n.value = p.name || '';
    b.value = p.bio || '';
  } catch (e) { /* keep empty */ }
}

/* ---------- بيانات الحساب في الإعدادات: الإيميل (مقنّع وزرار إظهار)، التليفون، تاريخ التسجيل ---------- */
// الإيميل بيظهر مقنّع افتراضيًا وبيتفتح بزرار «إظهار» لحد ما تقفل الإعدادات. البيانات من /api/me.
let acctMailFull = '';
let acctMailShown = false;
function maskMailText(e) {
  const s = String(e || '');
  const at = s.indexOf('@');
  if (at < 1) return s;
  return s.slice(0, Math.min(2, at)) + '•••' + s.slice(at);
}
function paintAcctEmail() {
  const v = $('#acctEmailVal'), b = $('#acctEmailEye');
  if (!v || !b) return;
  if (!acctMailFull) { v.textContent = 'مش مضاف'; b.classList.add('hidden'); return; }
  b.classList.remove('hidden');
  v.textContent = acctMailShown ? acctMailFull : maskMailText(acctMailFull);
  b.textContent = acctMailShown ? 'إخفاء' : 'إظهار';
  b.setAttribute('aria-pressed', acctMailShown ? 'true' : 'false');
}
function toggleAcctEmail() { acctMailShown = !acctMailShown; paintAcctEmail(); }
async function loadAccountInfo() {
  try {
    const r = await api('GET', '/api/me');
    const u = (r && r.user) || {};
    acctMailFull = u.email || '';
    acctMailShown = false;
    paintAcctEmail();
    const ph = $('#acctPhoneVal');
    if (ph) ph.textContent = u.phone || 'مش مضاف';
    const since = $('#acctSince');
    if (since) {
      const ts = Number(u.createdAt) || 0;
      since.textContent = ts ? new Date(ts).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
    }
  } catch (e) { /* الإعدادات بتشتغل بالبيانات اللي عندها */ }
}

async function openSettings() {
  loadAccountInfo();
  loadPrivacy();
  loadRequests();
  loadBlocked();
  loadProfEdit();
  loadDevices();
  loadBotRevoke();
  refreshRecoveryUi();
  S.openingSettings = true;
  try { showTab('settings'); } finally { S.openingSettings = false; }
  $('#warn').classList.add('hidden');
  resetWarn();
  const setAvEl = $('#setAv');
  $('#acctName').textContent = S.meName || atUser(S.me);
  if (setAvEl) setAvEl.textContent = (S.meName || S.me || '?').slice(0, 1).toUpperCase();
  // الاسم والصورة من البروفايل نفسه، عشان الكارت مايفضلش فاضي لو /api/account اتأخر.
  try {
    const pf = await api('GET', '/api/profile/' + encodeURIComponent(S.me));
    const pr = (pf && pf.profile) || {};
    if (pr.name) { S.meName = pr.name; $('#acctName').textContent = pr.name; }
    if (pr.avatar && setAvEl) {
      // الصورة بتتحط بعد ما تحمّل فعلاً؛ لو الملف مكسور (404) الحرف الأول بيفضل مكانه.
      const avUrl = String(pr.avatar).replace(/'/g, '%27');
      const probe = new Image();
      probe.onload = () => { setAvEl.textContent = ''; setAvEl.style.background = "url('" + avUrl + "') center/cover"; };
      probe.src = pr.avatar;
    }
  } catch (e) { /* الاسم من الجلسة كفاية */ }
  try {
    const a = await api('GET', '/api/account');
    S.meEmail = a.emailLinked;
    paintMailNudge();
    $('#logoutHint').textContent = a.emailLinked
      ? 'تسجيل الخروج ينهي الجلسة ويحفظ الحساب وبياناته.'
      : 'تسجيل الخروج ينهي الجلسة فقط، والحساب وبياناته تفضل. من غير إيميل مربوط لازم تفتكر كلمة السر عشان ترجع.';
    // العنوان نفسه بقى في سطر «الإيميل» جوه قسم الحساب (مقنّع وزرار إظهار)، فمش بنكرره هنا مقنّع بشكل تاني.
    $('#acctMail').textContent = a.emailLinked ? 'متربط بإيميل' : 'مش متربط بإيميل';
    $('#linkBox').classList.toggle('hidden', a.emailLinked);
    // تغيير الإيميل بيبان بس لما يكون فيه إيميل مربوط فعلاً.
    const chRow = $('#changeRow');
    if (chRow) chRow.hidden = !a.emailLinked;
    const chCur = $('#changeCurrent');
    if (chCur) chCur.textContent = a.emailLinked ? (a.email || '') : '';
  } catch (e) { toast(errText(e)); }
}
async function linkStart() {
  const email = $('#linkMail').value.trim();
  const errEl = $('#linkErr');
  if (errEl) errEl.textContent = '';
  const fix = mailTypo(email);
  if (fix && errEl) { errEl.textContent = 'الإيميل فيه غلطة؟ تقصد ' + fix + '؟'; return; }
  try {
    await api('POST', '/api/account/email/start', { email });
    $('#linkStep2').classList.remove('hidden');
    toast('الكود اتبعت على الإيميل');
  } catch (e) {
    const msg = mailErrText(e);
    if (errEl) errEl.textContent = msg; else toast(msg);
  }
}
// تغيير الإيميل: الباسورد، وبعده الإيميل الجديد، وبعده الكود. مفيش تغيير قبل تأكيد الكود.
async function changeEmailStart() {
  const errEl = $('#chgErr');
  if (errEl) errEl.textContent = '';
  const email = $('#chgMail').value.trim();
  const password = $('#chgPass').value;
  const fix = mailTypo(email);
  if (fix && errEl) { errEl.textContent = 'الإيميل فيه غلطة؟ تقصد ' + fix + '؟'; return; }
  if (!password) { if (errEl) errEl.textContent = 'اكتب باسورد الحساب الأول.'; return; }
  try {
    const r = await api('POST', '/api/account/email/change/start', { password, email });
    $('#chgStep2').classList.remove('hidden');
    toast('الكود اتبعت على ' + ((r && r.to) || 'الإيميل الجديد'));
  } catch (e) {
    const msg = (e && e.code === 'wrong_password') ? 'الباسورد مش صح.' : mailErrText(e);
    if (errEl) errEl.textContent = msg; else toast(msg);
  }
}
async function changeEmailConfirm() {
  const errEl = $('#chgErr');
  if (errEl) errEl.textContent = '';
  try {
    const r = await api('POST', '/api/account/email/confirm', { code: $('#chgCode').value.trim() });
    S.meEmail = true;
    toast('الإيميل اتغيّر. ده الإيميل الجديد لحسابك');
    $('#chgCode').value = ''; $('#chgPass').value = ''; $('#chgMail').value = '';
    $('#chgStep2').classList.add('hidden');
    await openSettings();
    return r;
  } catch (e) {
    const msg = errText(e);
    if (errEl) errEl.textContent = msg; else toast(msg);
  }
}
async function linkConfirm() {
  try {
    const r = await api('POST', '/api/account/email/confirm', { code: $('#linkCode').value.trim() });
    S.meEmail = true;
    $('#logoutHint').textContent = 'حسابك مربوط ببريد مؤكد؛ تسجيل الخروج ينهي الجلسة ويحفظ الحساب وبياناته.';
    toast('الإيميل اتربط. حسابك هيفضل محفوظ');
    openSettings();
    $('#linkCode').value = '';
    $('#linkStep2').classList.add('hidden');
    return r;
  } catch (e) { toast(errText(e)); }
}

// ---------- navigation ----------
// الشاشات اللي بتتفتح لوحدها فوق التطبيق (صفحة وسم، بروفايل حد تاني): أي تنقل بيقفلها.
function closeOverlays() {
  if (window.WaslaFootball) window.WaslaFootball.close();
  if (window.WaslaRace) window.WaslaRace.close();
  const ps = document.getElementById('profScreen');
  if (ps && !ps.classList.contains('hidden')) {
    ps.classList.add('hidden');
    const pbox = document.getElementById('profBox'), ppane = document.getElementById('paneMe');
    if (pbox && ppane) ppane.appendChild(pbox);
    document.body.style.overflow = '';
    S.profileUser = null;
  }
}
// كل تاب بيفتكر مكان السكرول بتاعه، فمش بيرجع لأول القايمة كل ما تتنقل بين التابات.
const SCROLLERS = { chat: '.contacts', explore: '.post-wrap', me: '.prof', settings: '.set' };
const scrollMem = {};
function paneScroller(name) {
  const pane = document.getElementById('pane' + String(name || '')[0].toUpperCase() + String(name || '').slice(1));
  if (!pane) return null;
  return pane.querySelector(SCROLLERS[name] || '.prof') || pane;
}
// ---------- ألعاب ----------
// أي لعبة جديدة بتتضاف في القايمة دي: { id, name, icon, cover?, open() } والشاشة بترسمها لوحدها.
// كود اللعبة نفسها بيتحمّل أول ما حد يفتحها بس، عشان باقي التطبيق ميتقلش.
const GAME_SCRIPTS = {};
function loadGameScript(src) {
  if (!GAME_SCRIPTS[src]) {
    GAME_SCRIPTS[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => { delete GAME_SCRIPTS[src]; reject(new Error('game script failed: ' + src)); };
      document.head.appendChild(s);
    });
  }
  return GAME_SCRIPTS[src];
}
const GAMES = [
  {
    id: 'draw',
    name: 'ارسم وخمّن',
    cover: '/games/card-covers/draw.webp',
    desc: 'ارسم كلمة وخلي أصحابك يخمنوها — لوحدك أو أونلاين مع أصحابك',
    icon: '<svg viewBox="0 0 24 24"><path d="M4 20l1-4.4 9.6-9.6 3.4 3.4L8.4 19 4 20z"/><path d="M13.6 7.1l3.4 3.4"/><path d="M15.9 4.8a1.9 1.9 0 0 1 2.7 0l.6.6a1.9 1.9 0 0 1 0 2.7l-1.1 1.1-3.4-3.4z"/></svg>',
    open: (inviteCode) => loadGameScript('/games/dg/sound.js').then(() => loadGameScript('/games/dg/draw.js')).then(() => { if (!window.WaslaDraw) throw new Error('draw missing'); return window.WaslaDraw.open(inviteCode); }),
  },
  {
    id: 'rlg',
    name: 'kkcn',
    cover: '/games/card-covers/kkcn.webp',
    desc: 'اجري والنور أخضر، واقف أول ما يبقى أحمر — لوحدك أو مع صحابك',
    icon: '<svg viewBox="0 0 24 24"><rect x="9" y="2.6" width="6" height="18.8" rx="3"/><circle cx="12" cy="7" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="17" r="1.7"/></svg>',
    // الملفات اللي اللعبة محتاجاها بتتحمّل قبل ما القائمة تظهر، عشان الضغط على «العب لوحدك» ما يبقاش في الفراغ
    open: () => Promise.all(['/games/rlg12/rules.js', '/games/rlg12/view.js', '/games/rlg12/net.js'].map(loadGameScript))
      .then(() => loadGameScript('/games/rlg12/game.js?v=kkcn1'))
      .then(() => { if (!window.WaslaRlg) throw new Error('rlg missing'); window.WaslaRlg.open(); }),
  },
  {
    id: 'bustan',
    name: 'المزرعة السعيدة',
    cover: '/games/card-covers/farm.webp',
    desc: 'مزرعتك: ازرع واسقي واحصد وبيع، وزور صاحبك، وتحدّاه في ٣ دقايق',
    icon: '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M6 20V9l6-5 6 5v11"/><path d="M10 20v-5h4v5"/></svg>',
    open: () => loadGameScript('/games/bustan/farm.js?v=farm-name1').then(() => { if (!window.WaslaBustan) throw new Error('bustan missing'); window.WaslaBustan.open(); }),
  },
  {
    id: 'airlines',
    name: 'طيران وصلة',
    cover: '/games/card-covers/airlines.webp',
    desc: 'طيّارة ورق وبوابات — عدّي واهبط على المدرج',
    icon: '<svg viewBox="0 0 24 24"><path d="M2 13l20-8-8 20-3-8z"/></svg>',
    open: () => loadGameScript('/games/airlines/air.js?v=hold1').then(() => { if (!window.WaslaAirlines) throw new Error('airlines missing'); window.WaslaAirlines.open(); }),
  },
  {
    id: 'football',
    name: 'FC 1/2',
    cover: '/games/card-covers/fc12.webp',
    desc: 'ماتش كورة ١١ ضد ١١ — ٢٢ لاعب على الملعب',
    icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.4"/><path d="M12 7.6l3.5 2.6-1.3 4.1h-4.4L8.5 10.2z"/><path d="M12 3.6v4M4.1 10.6l4.4-.4M19.9 10.6l-4.4-.4M7 19.1l3.2-4.8M17 19.1l-3.2-4.8"/></svg>',
    // محرّك الماتش الأول (نفس الملف اللي السيرفر بيشغّله) وبعدها ملف اللعبة
    open: () => loadGameScript('/games/fc12/sim.js').then(() => loadGameScript('/games/fc12/football.js')).then(() => { if (!window.WaslaFootball) throw new Error('football missing'); window.WaslaFootball.open(); }),
  },
  {
    id: 'racing',
    name: 'RC 1/2',
    cover: '/games/card-covers/racing.webp',
    desc: 'سباق عربيات بالعرض',
    icon: '<svg viewBox="0 0 24 24"><path d="M3.6 15.4h16.8M5.2 15.4l1.6-4.2c.3-.8 1-1.3 1.9-1.3h6.6c.9 0 1.6.5 1.9 1.3l1.6 4.2"/><circle cx="7.6" cy="16.6" r="1.9"/><circle cx="16.4" cy="16.6" r="1.9"/><path d="M9.6 9.9V7.4h4.8v2.5"/></svg>',
    open: () => loadGameScript('/games/rc12/race.js').then(() => { if (!window.WaslaRace) throw new Error('race missing'); window.WaslaRace.open(); }),
  },
  {
    id: 'delivery',
    name: 'محاكي التوصيل',
    cover: '/games/card-covers/delivery.webp',
    desc: 'شيفت توصيل: استلم الطلب وسوق وسلّم قبل الوقت',
    icon: '<svg viewBox="0 0 24 24"><path d="M3 16h2l2-5h7l2 5h3"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/><path d="M14 11V7h4l2 4"/></svg>',
    open: () => loadGameScript('/games/delivery/drive.js?v=25').then(() => { if (!window.WaslaDelivery) throw new Error('delivery missing'); window.WaslaDelivery.open(); }),
  },
  {
    id: 'crew',
    name: 'محاكي الطيران',
    cover: '/games/card-covers/crew.webp',
    desc: 'من ٢ لـ٤ أصدقاء يطيروا طيارة واحدة: وقود وأعطال وركاب وطقس',
    icon: '<svg viewBox="0 0 24 24"><path d="M2 13l20-7-7 20-3-8-10-5z"/><path d="M12 18l-3-8"/></svg>',
    // محاكي الطيران بقى الافتراضي (النسخة الجديدة). للرجوع للمشهد القديم: ?crew3d=0
    open: (opts) => loadGameScript('/games/crew/crew.js?v=46').then(() => {
      if (!window.WaslaCrew) throw new Error('crew missing');
      let legacy = false;
      try { legacy = new URLSearchParams(location.search).get('crew3d') === '0'; } catch (e) { legacy = false; }
      const beta = legacy ? false : true;
      window.WaslaCrew.open(beta ? { beta: true } : undefined);
    }),
  },
  {
    id: 'million',
    name: 'تحدي المليون',
    desc: 'جاوب صح وطلّع لحد المليون — لوحدك أو ضد صاحبك',
    cover: '/games/card-covers/million.webp',
    icon: '<svg viewBox="0 0 24 24"><path d="M12 2l9 5v10l-9 5-9-5V7l9-5z"/><path d="M8 16v-3m4 3V8m4 8v-5"/></svg>',
    open: () => loadGameScript('/games/outro.js').then(() => loadGameScript('/games/million/million.js?v=2')).then(() => window.WaslaMillion.open()),
  },
  {
    id: 'omtv',
    name: 'omtv',
    cover: '/games/card-covers/omtv.webp',
    desc: 'كاميرا وميك — اتكلم مع شخص جديد عشوائي',
    icon: '<svg viewBox="0 0 24 24"><rect x="2.6" y="6" width="12.4" height="12" rx="3.2"/><path d="M15 11.2l6-3.1v7.8l-6-3.1z"/></svg>',
    // دوسة واحدة بتدخّلك المطابقة العشوائية على طول: مفيش غرف ولا أكواد ولا صفحة فاضلة
    open: () => { location.href = '/vc'; },
  },
];
let gamesWalletCache = 0;
// الكارت بيعرض إحصائية اللعبة نفسها (أحسن نتيجة، عدد الجولات، ترتيبك فيها) بدل ما يكرر المحفظة
// في كل كارت. الأرقام جاية من /api/games/boards اللي بيقراها السيرفر من سجل المحفظة.
const GAME_ALIAS = { rlg: 'redlight', football: 'fc12', racing: 'rc12' };
function gameStatFor(me, id) {
  if (!me) return null;
  return me[id] || me[GAME_ALIAS[id] || ''] || null;
}
async function loadGamesWallet(force) {
  if (gamesWalletCache && !force && Date.now() - gamesWalletCache.time < 30000) return applyGamesWallet(gamesWalletCache.data);
  try {
    const r = await fetch('/api/games/boards', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
    if (!r.ok) return;
    const w = await r.json();
    if (!w || !w.ok) return;
    gamesWalletCache = { time: Date.now(), data: w.me || {} };
    applyGamesWallet(w.me || {});
  } catch (e) { /* الإحصائيات مش حرجة: الكارت بيفتح عادي من غيرها */ }
}
function applyGamesWallet(me) {
  document.querySelectorAll('.game-wallet').forEach(tag => {
    const s = gameStatFor(me, tag.getAttribute('data-for'));
    if (!s || !s.rounds) { tag.textContent = 'لسه مفيش جولات'; tag.hidden = false; return; }
    // نص قصير عشان يبان كامل جوه كارت بعرض ٣٩٠ (الكارت في عمودين)، والترتيب على شكل #N.
    const parts = ['أحسن ' + s.best, s.rounds + ' جولة'];
    if (s.rank) parts.push('#' + s.rank);
    tag.textContent = parts.join(' · ');
    tag.hidden = false;
  });
}
// ---------- متجر العملات: أغراض شكل بس، بتتشرى بالعملات اللي بتتكسب من الألعاب ----------
// السيرفر هو اللي بيخصم ويسجّل، والواجهة بتعرض وبتلبس. مفيش فلوس حقيقية ومفيش ميزة لعب.
function shopCoinsText(coins) { return String(coins) + ' عملة'; }
function applyShopLook() {
  const eq = (S.shop && S.shop.equipped) || {};
  document.body.classList.toggle('shop-frame-gold', eq.frame === 'frame-gold');
  document.body.classList.toggle('shop-frame-neon', eq.frame === 'frame-neon');
  document.body.classList.toggle('shop-chatbg-stars', eq.chatbg === 'bg-stars');
}
async function loadShop(force) {
  if (S.shop && !force) { applyShopLook(); return S.shop; }
  try {
    const r = await api('GET', '/api/shop');
    if (r && r.ok) { S.shop = r; applyShopLook(); paintShopCoins(); }
  } catch (e) { /* المتجر مش حرج: باقي التطبيق بيفضل شغال */ }
  return S.shop;
}
function paintShopCoins() {
  const tag = $('#shopCoins');
  if (!tag) return;
  if (!S.shop) { tag.hidden = true; return; }
  tag.hidden = false;
  tag.textContent = shopCoinsText(S.shop.coins) + ' · ليفل ' + S.shop.level;
}
function paintShop() {
  const box = $('#shopBox');
  if (!box) return;
  paintShopCoins();
  if (!S.shop) { box.replaceChildren(el('p', { class: 'shop-note', text: 'بنحمّل المتجر…' })); return; }
  const cards = S.shop.items.map((it) => {
    const btn = el('button', { class: 'shop-buy', type: 'button' });
    if (it.equipped) { btn.textContent = 'لابسه'; btn.disabled = true; }
    else if (it.locked) { btn.textContent = 'محتاج مستوى ' + it.minLevel; btn.disabled = true; }
    else if (it.owned) { btn.textContent = 'استخدم'; }
    else { btn.textContent = 'اشتري بـ' + it.price; btn.disabled = S.shop.coins < it.price; }
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const was = btn.textContent;
      btn.textContent = 'لحظة…';
      try {
        const r = await api('POST', it.owned ? '/api/shop/equip' : '/api/shop/buy', { id: it.id });
        if (r && r.ok) {
          S.shop = r; applyShopLook();
          // تأكيد جوه كارت الغرض نفسه، مش توست طاير فوق كروت الألعاب.
          S.shopFlash = { id: it.id, text: it.owned ? 'اتلبس ✓' : 'اتشرى ✓' };
          paintShop();
          clearTimeout(S.shopFlashTimer);
          S.shopFlashTimer = setTimeout(() => { S.shopFlash = null; paintShop(); }, 2400);
          // كروت الألعاب بتعرض رصيد اللاعب، فلازم تتحدّث بعد أي شراء بدل ما تفضل على الرقم القديم.
          gamesWalletCache = 0;
          loadGamesWallet(true);
        }
      } catch (e) {
        toast(e && e.body && e.body.error === 'insufficient' ? 'العملات مش كفاية' : 'مش عارف أكمل، جرّب تاني');
        btn.textContent = was;
        btn.disabled = false;
      }
    });
    const txt = el('div', { class: 'shop-item-txt' }, [
      el('b', { text: (it.glyph ? it.glyph + ' ' : '') + it.name }),
      el('small', { text: it.desc }),
    ]);
    if (S.shopFlash && S.shopFlash.id === it.id) txt.append(el('span', { class: 'shop-ok', text: S.shopFlash.text }));
    return el('div', { class: 'shop-item' + (it.equipped ? ' on' : '') }, [txt, btn]);
  });
  box.replaceChildren(...cards, el('p', { class: 'shop-note', text: 'العملات بتتكسب من الألعاب بس، ومفيش حاجة بفلوس.' }));
}

// ---------- لوحة الصدارة العامة: ترتيب واحد على كل الألعاب ----------
const GAME_LABELS = { draw: 'ارسم وخمّن', redlight: 'kkcn', rlg: 'kkcn', bustan: 'المزرعة السعيدة', airlines: 'طيران وصلة', football: 'FC 1/2', fc12: 'FC 1/2', racing: 'RC 1/2', rc12: 'RC 1/2', delivery: 'محاكي التوصيل', crew: 'محاكي الطيران', million: 'تحدي المليون', casual: 'ألعاب خفيفة' };
function gameLabel(id) { return GAME_LABELS[id] || String(id || ''); }
function boardGamesText(games) {
  const names = (games || []).map(g => gameLabel(g.game)).filter(Boolean);
  return names.length ? names.join(' · ') : 'لسه مالعبتش';
}
// تبويبين: «جوه اللعبة» (الافتراضي) و«كل اللاعبين». الاتنين بيتجابوا من السيرفر،
// والافتراضي هو اللي اللاعب بيدخل يشوفه، عشان المنافسة تبقى جوه اللعبة الواحدة.
S.boardTab = S.boardTab || 'game';
S.boardGame = S.boardGame || null;
async function loadBoard(force) {
  if (S.boardTab === 'all') {
    if (S.boardAll && !force) return S.boardAll;
    try {
      const r = await api('GET', '/api/games/leaderboard');
      if (r && r.ok) S.boardAll = r;
    } catch (e) { /* اللوحة مش حرجة */ }
    return S.boardAll;
  }
  if (S.board && !force && (!S.boardGame || S.boardGame === S.board.game)) return S.board;
  try {
    const q = S.boardGame ? '?game=' + encodeURIComponent(S.boardGame) : '';
    const r = await api('GET', '/api/games/boards' + q);
    if (r && r.ok) { S.board = r; if (r.game) S.boardGame = r.game; }
  } catch (e) { /* اللوحة مش حرجة */ }
  return S.board;
}
function boardTabs() {
  const mk = (key, label) => el('button', {
    type: 'button', class: 'board-tab' + (S.boardTab === key ? ' on' : ''), text: label,
    'aria-pressed': S.boardTab === key ? 'true' : 'false',
    onclick: async () => { if (S.boardTab === key) return; S.boardTab = key; paintBoard(); await loadBoard(); paintBoard(); },
  });
  return el('div', { class: 'board-tabs', role: 'tablist' }, [mk('game', 'جوه اللعبة'), mk('all', 'كل اللاعبين')]);
}
function boardChips(data) {
  const chips = (data.games || []).map(g => el('button', {
    type: 'button',
    class: 'board-chip' + (g.game === data.game ? ' on' : ''),
    text: gameLabel(g.game),
    'aria-pressed': g.game === data.game ? 'true' : 'false',
    onclick: async () => { if (g.game === S.boardGame) return; S.boardGame = g.game; await loadBoard(true); paintBoard(); },
  }));
  return chips.length ? el('div', { class: 'board-chips' }, chips) : null;
}
function paintBoard() {
  const box = $('#boardBox');
  if (!box) return;
  const tabs = boardTabs();
  if (S.boardTab === 'all') {
    const data = S.boardAll;
    if (!data) { box.replaceChildren(tabs, el('p', { class: 'shop-note', text: 'بنحمّل الترتيب…' })); return; }
    const rows = (data.top || []).map(p => el('div', { class: 'board-row' + (p.username === S.me ? ' me' : '') }, [
      el('span', { class: 'board-rank', text: String(p.rank) }),
      el('span', { class: 'board-who' }, [
        el('b', { text: p.name || p.username }),
        el('small', { text: '@' + p.username + ' · ' + boardGamesText(p.games) }),
      ]),
      el('span', { class: 'board-num' }, [
        el('b', { text: String(p.xp) }),
        el('small', { text: 'ليفل ' + p.level }),
      ]),
    ]));
    const me = data.me || null;
    const foot = me && me.rank
      ? 'مكانك: ' + me.rank + ' من كل اللاعبين · ' + me.xp + ' نقطة · ليفل ' + me.level
      : 'العب أول جولة عشان تدخل الترتيب';
    box.replaceChildren(tabs, ...(rows.length ? rows : [el('p', { class: 'shop-note', text: 'مفيش حد لعب لسه.' })]), el('p', { class: 'shop-note', text: foot }));
    return;
  }
  const data = S.board;
  if (!data) { box.replaceChildren(tabs, el('p', { class: 'shop-note', text: 'بنحمّل الترتيب…' })); return; }
  const chips = boardChips(data);
  if (!(data.games || []).length) {
    box.replaceChildren(tabs, el('p', { class: 'shop-note', text: 'مفيش حد لعب لسه. العب أول جولة وتدخل ترتيب اللعبة.' }));
    return;
  }
  const rows = (data.top || []).map(p => el('div', { class: 'board-row' + (p.username === S.me ? ' me' : '') }, [
    el('span', { class: 'board-rank', text: String(p.rank) }),
    el('span', { class: 'board-who' }, [
      el('b', { text: p.name || p.username }),
      el('small', { text: '@' + p.username + ' · ' + p.rounds + ' جولة' }),
    ]),
    el('span', { class: 'board-num' }, [
      el('b', { text: String(p.coins) }),
      el('small', { text: 'عملة' }),
    ]),
  ]));
  const mine = data.mine || null;
  const foot = mine && mine.rank
    ? 'مكانك في ' + gameLabel(data.game) + ': ' + mine.rank + (mine.of > 1 ? ' من ' + mine.of : '') + ' · أحسن نتيجة ' + mine.best + ' · ' + mine.rounds + ' جولة'
    : 'العب جولة في ' + gameLabel(data.game) + ' عشان تدخل ترتيبها';
  box.replaceChildren(...[tabs, chips, ...(rows.length ? rows : [el('p', { class: 'shop-note', text: 'مفيش حد لعب اللعبة دي لسه.' })]), el('p', { class: 'shop-note', text: foot })].filter(Boolean));
}

function renderGames() {
  try { for (const key of ['wasla.rush.best', 'wasla.rush.tut', 'wasla.rush.sound']) localStorage.removeItem(key); } catch (_) {}
  const grid = $('#gamesGrid'), empty = $('#gamesEmpty');
  if (!grid) return;
  // التعليق الصوتي بيتحمّل مع فتح الشاشة، مش مع التطبيق كله
  loadGameScript('/games/voice.js').catch(() => {});
  const cards = GAMES.map(g => {
    const ico = el('span', { class: 'game-ico', 'aria-hidden': 'true' });
    if (g.icon) ico.innerHTML = g.icon;
    const kids = [ico, el('b', { class:'game-name', dir:'auto', text: g.name })];
    if (g.cover) {
      const art=el('img',{ class:'game-cover', alt:'', 'aria-hidden':'true', loading:'lazy', decoding:'async' });
      art.addEventListener('load',()=>art.parentElement?.classList.add('has-cover'),{once:true});
      art.addEventListener('error',()=>art.remove(),{once:true});
      art.src=g.cover;
      kids.unshift(art);
    }
    // رصيد اللاعب وليفله على كل كارت — بيتحط بعد ما نوصل المحفظة
    const walletTag = el('span', { class: 'game-wallet', 'data-for': g.id, hidden: '', style: 'overflow:hidden;text-overflow:ellipsis' });
    kids.push(walletTag);
    kids.push(el('span', { class: 'game-play', 'aria-hidden': 'true', text: window.WaslaLang ? window.WaslaLang.t('games.play') : 'العب' }));
    const cardLabel = g.desc ? g.name + ' — ' + g.desc : g.name;
    if (g.href) return el('a', { class: 'game-card', href: g.href, target: '_blank', rel: 'noopener noreferrer', 'aria-label': cardLabel, title: g.desc || g.name }, kids);
    // الكارت بيتقفل وهو بيحمّل، ولو التحميل فشل بيقول، مش بيسيب الدوسة في الفراغ.
    const card = el('button', { class: 'game-card', type: 'button', 'data-game': g.id, 'aria-label': cardLabel, title: g.desc || g.name }, kids);
    const tag = kids[kids.length - 1];
    card.addEventListener('click', async () => {
      if (typeof g.open !== 'function' || card.dataset.busy === '1') return;
      card.dataset.busy = '1';
      card.disabled = true;
      card.setAttribute('aria-busy', 'true');
      // تعليق صوتي قصير أول مرة بس، على نفس دوسة المستخدم عشان الصوت يشتغل
      if (window.WaslaGameVoice) window.WaslaGameVoice.play(g.id);
      const was = tag ? tag.textContent : '';
      if (tag) tag.textContent = 'بتحمّل…';
      try {
        await g.open();
      } catch (e) {
        toast('اللعبة مش راضية تفتح، جرّب تاني');
      } finally {
        delete card.dataset.busy;
        card.disabled = false;
        card.removeAttribute('aria-busy');
        if (tag) tag.textContent = was;
      }
    });
    return card;
  });
  grid.replaceChildren(...cards);
  loadGamesWallet();
  const millionCard = grid.querySelector('[data-game="million"]');
  if (millionCard) {
    millionCard.hidden = true;
    // The answer bank lives outside the source tree. Don't show a broken card before import.
    fetch('/api/games/million/status', { cache: 'no-store' }).then(r => r.json()).then(r => {
      if (r.ready === true && millionCard.isConnected) millionCard.hidden = false;
    }).catch(() => {});
  }
  if (empty) empty.classList.toggle('hidden', cards.length > 0);
}

function showTab(name) {
  // أي طريق بيفتح الإعدادات (راوت، رجوع، كود) بيعدّي على openSettings عشان كارت الحساب مايبقاش فاضي.
  if (name === 'settings' && !S.openingSettings) { openSettings(); return; }
  saveRoute({ tab: name });
  // Reels is an overlay, not a pane. Direct links and tab clicks share this path.
  if (name === 'reels') {
    closeOverlays();
    for (const b of $$('[data-tab]')) b.classList.toggle('on', b.dataset.tab === 'reels');
    if (window.WaslaReels) window.WaslaReels.open();
    return;
  }
  // شريط التابات بيفضل ظاهر فوق الريلز، فأي تاب بيقفل الريل ويرجع للتطبيق.
  const prevName = S.tab;
  if (prevName && prevName !== name) {
    // صوت واحد بس، وميتنقلش معاك: أي صوت أو فيديو بيقف أول ما تسيب الصفحة اللي شغال فيها.
    if (window.WaslaAudio) window.WaslaAudio.stopAll();
    const prevSc = paneScroller(prevName);
    if (prevSc) scrollMem[prevName] = prevSc.scrollTop;
  }
  if (window.WaslaReels && document.getElementById('reels') && !document.getElementById('reels').classList.contains('hidden')) window.WaslaReels.close();
  closeOverlays();
  if (name !== 'settings') S.tab = name;
  for (const b of $$('[data-tab]')) b.classList.toggle('on', b.dataset.tab === name);
  for (const p of $$('.pane')) p.classList.toggle('on', p.id === 'pane' + name[0].toUpperCase() + name.slice(1));
  const gb = $('#gamesBtn'); if (gb) gb.classList.toggle('on', name === 'games');
  // الشاشة بترجع لنفس المكان اللي سبتها فيه، مش لأول القايمة.
  const nextSc = paneScroller(name);
  if (nextSc && scrollMem[name] != null) requestAnimationFrame(() => { try { nextSc.scrollTop = scrollMem[name]; } catch (e) {} });
  if (name === 'explore') { renderFeed(); if (!S.feed.length) loadFeed(true); if (window.WaslaExplore) window.WaslaExplore.start(); }
  if (name === 'games') { renderGames(); loadShop(); loadBoard(); }
  if (name === 'me' && !S.profileUser) openProfile(S.me);
  if (name === 'chat' && S.chat) requestAnimationFrame(() => markChatViewed(S.chat));
}

// ---------- خلفية الشات (خلفية للشاشة، محلية أو للطرفين) ----------
const WP_KEY = p => 'wasla:wp:' + p;
const WP_PRESETS = ['linear-gradient(135deg,#0B1220,#12304a)', 'linear-gradient(135deg,#0b2a2a,#0B1220)', 'linear-gradient(135deg,#2a1230,#0B1220)', 'linear-gradient(135deg,#3a2410,#0B1220)', 'linear-gradient(135deg,#12203a,#0a1a14)', 'linear-gradient(135deg,#1a1a2e,#16213e)'];
const WP_SOLIDS = ['#0B1220', '#10202e', '#132a26', '#20182c', '#2a1f14', '#1b1b1b'];
function readLocalWp(peer) { try { return JSON.parse(localStorage.getItem(WP_KEY(peer)) || 'null'); } catch (e) { return null; } }
function writeLocalWp(peer, w) { try { if (w) localStorage.setItem(WP_KEY(peer), JSON.stringify(w)); else localStorage.removeItem(WP_KEY(peer)); } catch (e) { /* التخزين ممكن يكون مقفول */ } }
function wpBg(src) { return /^linear-gradient/.test(String(src)) ? String(src) : 'url("' + String(src) + '")'; }

// ----- قص الخلفية: الشكل اللي بيتظبط في المعاينة هو نفسه اللي بيترسم في الشات -----
function wpGeom(W, H, ar, crop) {
  const z = crop && crop.z ? Math.min(3, Math.max(1, crop.z)) : 1;
  const dh0 = Math.max(W / ar, H), dw0 = dh0 * ar;
  const dw = dw0 * z, dh = dh0 * z;
  const x = crop && crop.x != null ? crop.x : 0.5;
  const y = crop && crop.y != null ? crop.y : 0.5;
  let left = W / 2 - x * dw, top = H / 2 - y * dh;
  left = Math.min(0, Math.max(W - dw, left));
  top = Math.min(0, Math.max(H - dh, top));
  return { dw: dw, dh: dh, left: left, top: top };
}
// من غير قص: الصورة كاملة (contain). مع قص: الحجم والموضع محسوبين على مقاس الإطار.
function paintWpCrop(node, src, crop, ar) {
  if (!node) return;
  if (!src || !crop || !ar) { node.style.backgroundSize = ''; node.style.backgroundPosition = ''; node.style.backgroundRepeat = ''; return; }
  const W = node.clientWidth || 1, H = node.clientHeight || 1;
  const g = wpGeom(W, H, ar, crop);
  node.style.backgroundImage = wpBg(src);
  node.style.backgroundSize = g.dw.toFixed(1) + 'px ' + g.dh.toFixed(1) + 'px';
  node.style.backgroundPosition = g.left.toFixed(1) + 'px ' + g.top.toFixed(1) + 'px';
  node.style.backgroundRepeat = 'no-repeat';
}
function wpCropControls(frame, st, paint) {
  const zoom = el('input', { type: 'range', min: '100', max: '300', step: '1', value: '100' });
  const out = el('small', { text: '100%' });
  const reset = el('button', { class: 'wp-reset', type: 'button', text: 'رجّع الصورة كاملة' });
  const ensure = () => { if (!st.crop) st.crop = { z: 1, x: 0.5, y: 0.5 }; };
  const clamp = () => {
    if (!st.crop || !st.ar) return;
    const W = frame.clientWidth, H = frame.clientHeight;
    if (!W || !H) return;
    const g = wpGeom(W, H, st.ar, st.crop);
    st.crop.x = (W / 2 - g.left) / g.dw;
    st.crop.y = (H / 2 - g.top) / g.dh;
  };
  const sync = () => {
    const z = st.crop && st.crop.z ? st.crop.z : 1;
    zoom.value = String(Math.round(z * 100));
    out.textContent = Math.round(z * 100) + '%';
    reset.classList.toggle('on', !!st.crop);
    zoom.disabled = !st.src || !st.ar;
  };
  const pan = (dx, dy) => {
    if (!st.src || !st.ar) return;
    ensure();
    const g = wpGeom(frame.clientWidth || 1, frame.clientHeight || 1, st.ar, st.crop);
    st.crop.x -= dx / g.dw; st.crop.y -= dy / g.dh;
    clamp(); paint();
  };
  const setZoom = z => {
    if (!st.src || !st.ar) return;
    ensure();
    st.crop.z = Math.min(3, Math.max(1, z));
    clamp(); paint();
  };
  zoom.addEventListener('input', () => setZoom(Number(zoom.value) / 100));
  reset.addEventListener('click', () => { st.crop = null; paint(); });
  const pts = new Map(); let lastDist = 0, lastMid = null;
  frame.addEventListener('pointerdown', e => {
    if (!st.src || !st.ar) return;
    try { frame.setPointerCapture(e.pointerId); } catch (err) { /* مش مشكلة */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    lastDist = 0; lastMid = null;
  });
  frame.addEventListener('pointermove', e => {
    const was = pts.get(e.pointerId);
    if (!was) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { pan(e.clientX - was.x, e.clientY - was.y); return; }
    const p = [...pts.values()];
    const dist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    const mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
    if (lastDist) setZoom((st.crop && st.crop.z ? st.crop.z : 1) * (dist / lastDist));
    if (lastMid) pan(mid.x - lastMid.x, mid.y - lastMid.y);
    lastDist = dist; lastMid = mid;
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) { lastDist = 0; lastMid = null; } };
  frame.addEventListener('pointerup', up);
  frame.addEventListener('pointercancel', up);
  frame.addEventListener('wheel', e => {
    if (!st.src || !st.ar) return;
    e.preventDefault();
    setZoom((st.crop && st.crop.z ? st.crop.z : 1) * (e.deltaY > 0 ? 0.94 : 1.06));
  }, { passive: false });
  const row = el('div', { class: 'wp-slide' }, [el('label', { text: 'الحجم' }), zoom, out]);
  sync();
  return { row: row, reset: reset, sync: sync };
}
window.WaslaCrop = { geom: wpGeom, paint: paintWpCrop, controls: wpCropControls };

function paintWallpaper(w) {
  const box = document.querySelector('.chat-in');
  if (!box) return;
  let layer = box.querySelector('.wp-layer');
  const src = w && (w.src || w.grad);
  if (!src) { if (layer) layer.remove(); box.classList.remove('has-wp'); return; }
  box.classList.add('has-wp');
  if (!layer) { layer = el('div', { class: 'wp-layer' }, [el('u'), el('i'), el('b')]); box.prepend(layer); }
  const fill = layer.querySelector('u'), img = layer.querySelector('i'), dim = layer.querySelector('b');
  // الخلفية بتتعرض كاملة (contain) من غير قص، والفراغ حوالين الصورة بيتغطى بنسخة مموّهة منها.
  fill.style.backgroundImage = wpBg(src);
  img.style.backgroundImage = wpBg(src);
  img.style.filter = w.blur ? 'blur(' + w.blur + 'px)' : 'none';
  dim.style.opacity = String((w.dim == null ? 35 : w.dim) / 100);
  paintWpCrop(img, w && w.crop && w.ar ? src : null, w && w.crop, w && w.ar);
  lastWp = w || null;
}
let lastWp = null;
window.addEventListener('resize', () => { if (lastWp) paintWallpaper(lastWp); });

async function wallpaperSrc(m) {
  if (m.wpUrl) return m.wpUrl;
  const r = await fetch(m.voice, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('http');
  const raw = new Uint8Array(await r.arrayBuffer());
  const key = await crypto.subtle.importKey('raw', unb64(m.dec.w.k), { name: 'AES-GCM' }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
  m.wpUrl = URL.createObjectURL(new Blob([pt], { type: m.dec.w.m || 'image/jpeg' }));
  return m.wpUrl;
}

let wpSeq = 0;
async function applyWallpaperFor(peer) {
  const mine = ++wpSeq;
  const local = readLocalWp(peer);
  if (local && (local.src || local.grad)) { paintWallpaper(local); return; }
  const list = S.msgs.get(peer) || [];
  let last = null;
  for (const m of list) if (m.kind === 'wallpaper' && m.dec && m.dec.w) last = m;
  if (!last || last.dec.w.clear) { paintWallpaper(null); return; }
  try {
    const src = await wallpaperSrc(last);
    if (mine !== wpSeq) return;
    paintWallpaper({ src, dim: last.dec.w.d, blur: last.dec.w.b, crop: last.dec.w.c || null, ar: last.dec.w.ar || 0 });
  } catch (e) { paintWallpaper(null); }
}
function maybeWallpaper() {
  if (!S.chat) return;
  const list = S.msgs.get(S.chat) || [];
  const n = list.filter(m => m.kind === 'wallpaper').length;
  const sig = S.chat + ':' + n + ':' + (readLocalWp(S.chat) ? 'L' : 'M');
  if (S._wpSig === sig) return;
  S._wpSig = sig;
  applyWallpaperFor(S.chat);
}

function wallpaperRow(m) {
  const who = m.from === S.me ? 'أنت' : '@' + m.from;
  const cleared = !!(m.dec && m.dec.w && m.dec.w.clear);
  const line = el('div', { class: 'sys-line' }, [
    el('b', { text: cleared ? who + ' شال خلفية الشات' : who + ' غيّر خلفية الشات' }),
    el('span', { text: fmtTime(m.ts) + ' · مشفّرة من طرف لطرف' }),
  ]);
  return el('div', { class: 'row sys' }, [line]);
}

async function pushWallpaper(peer, w, blob) {
  const sig = JSON.stringify({ d: w && w.d, b: w && w.b, v: w && w.v, c: w && w.clear, blob: !!blob });
  const now = Date.now();
  if (S._wpBusy) return;
  // A repeat of the same change, or a second tap within 10s, is the same system line.
  if (S._wpLast && S._wpLast.peer === peer && now - S._wpLast.ts < 10000 && S._wpLast.sig === sig) return;
  S._wpBusy = true;
  setTimeout(() => { S._wpBusy = false; }, 1500);
  const cid = uid();
  S._wpLast = { peer: peer, ts: now, sig: sig };
  let file = null;
  if (blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key));
    const up = await api('POST', '/api/voice', new Blob([concat(iv, ct)]));
    file = up.name;
    w.k = b64(raw); w.m = 'image/jpeg';
  }
  const local = { key: 'c' + cid, cid, from: S.me, to: peer, text: '', ts: Date.now(), kind: 'wallpaper', enc: true, likes: 0, liked: false, mine: true, dec: { t: '', w } };
  if (file) local.voice = '/api/voice/' + file;
  addMsg(peer, local);
  local.text = await seal(peer, { t: '', w });
  local.wire = { type: 'message', to: peer, text: local.text, enc: 1, kind: 'wallpaper', file: file || undefined, cid };
  wsSend(local.wire);
  S._wpSig = null;
  renderMessages(true);
}

function loadImgFile(file) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => { URL.revokeObjectURL(u); res(i); };
    i.onerror = () => { URL.revokeObjectURL(u); rej(new Error('img')); };
    i.src = u;
  });
}
async function shrinkWallpaper(file) {
  const img = await loadImgFile(file);
  let side = Math.min(1280, Math.max(img.width, img.height));
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = side / Math.max(img.width, img.height);
    const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    const q = [0.82, 0.72, 0.62, 0.52, 0.44, 0.4][attempt];
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= 340000) return blob;
    side = Math.round(side * 0.78);
  }
  return null;
}
async function gradientBlob(css) {
  const cv = document.createElement('canvas'); cv.width = 720; cv.height = 1280;
  const ctx = cv.getContext('2d');
  const m = String(css).match(/(#[0-9a-fA-F]{3,8})/g) || [];
  if (/^linear-gradient/.test(css)) {
    const g = ctx.createLinearGradient(0, 0, 720, 1280);
    g.addColorStop(0, m[0] || '#0B1220'); g.addColorStop(1, m[1] || '#12304a');
    ctx.fillStyle = g;
  } else ctx.fillStyle = m[0] || '#0B1220';
  ctx.fillRect(0, 0, 720, 1280);
  return await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.8));
}

function svgIcon(path) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = path;
  return s;
}
const ICO = {
  cam: '<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M8.5 6l1.5-2h4l1.5 2"/>',
  gal: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 16l-5-5-9 9"/>',
  wp: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 15l4-4 4 4 3-3 7 7"/>',
  loc: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};

function openAttachSheet() {
  if (!S.chat) return;
  const back = el('div', { class: 'sheet-back' });
  const sheet = el('div', { class: 'sheet attach-sheet', role: 'dialog', 'aria-label': 'المرفقات' });
  const onKey = e => { if (e.key === 'Escape') close(); };
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  back.addEventListener('click', e => { if (e.target === back) close(); });
  document.addEventListener('keydown', onKey);
  sheet.append(el('div', { class: 'sheet-grab' }), el('h3', { text: 'المرفقات' }));
  const row = (k, label, icon, fn) => el('button', { class: 'sheet-row', 'data-k': k, type: 'button', onclick: () => { close(); fn(); } }, [el('i', { class: 'at-ico' }, [svgIcon(icon)]), el('span', { text: label })]);
  sheet.append(el('div', { class: 'attach-grid' }, [
    row('cam', 'الكاميرا', ICO.cam, () => { const i = $('#chatPhoto'); i.setAttribute('capture', 'environment'); i.click(); }),
    row('gal', 'المعرض', ICO.gal, () => { const i = $('#chatPhoto'); i.removeAttribute('capture'); i.click(); }),
    row('file', 'ملف', ICO.file, () => openFilePicker()),
    row('wp', 'خلفية', ICO.wp, () => openWallpaperSheet()),
    row('loc', 'الموقع', ICO.loc, () => sendLocation()),
  ]));
  back.append(sheet);
  document.body.append(back);
}

function sendLocation() {
  const peer = S.chat;
  if (!peer) return;
  if (!navigator.geolocation) return toast('الموقع مش متاح على الجهاز ده');
  navigator.geolocation.getCurrentPosition(p => {
    const lat = p.coords.latitude.toFixed(5), lng = p.coords.longitude.toFixed(5);
    queueMessage(peer, '📍 الموقع: https://maps.google.com/?q=' + lat + ',' + lng, null);
  }, () => toast('مش قادرين نجيب موقعك دلوقتي'), { timeout: 8000, maximumAge: 60000 });
}

function openWallpaperSheet() {
  if (!S.chat) return;
  const peer = S.chat;
  const info = S.contactInfo.get(peer);
  const isBot = !!(info && info.isBot);
  const cur = readLocalWp(peer);
  const st = { src: null, grad: null, file: null, ar: (cur && cur.ar) || 0, crop: (cur && cur.crop) || null, dim: cur && cur.dim != null ? cur.dim : 35, blur: cur && cur.blur ? cur.blur : 0, scope: 'both' };

  const back = el('div', { class: 'sheet-back' });
  const sheet = el('div', { class: 'sheet' });
  const close = () => back.remove();
  back.addEventListener('click', e => { if (e.target === back) close(); });

  const prevU = el('u'), prevI = el('i'), prevB = el('b');
  const prev = el('div', { class: 'wp-prev' }, [prevU, prevI, prevB, el('div', { class: 'wp-demo' }, [el('span', { text: 'إيه رأيك في الخلفية دي؟' }), el('span', { class: 'm', text: 'تحفة! الألوان رايقة جداً' })])]);
  // المعاينة بتاخد نفس شكل مساحة الشات الحقيقية، عشان اللي بيتشاف هنا هو اللي بيتحط هناك.
  try {
    const ci = document.querySelector('.chat-in');
    const cr = ci ? ci.getBoundingClientRect() : null;
    if (cr && cr.width > 100 && cr.height > 200) prev.style.aspectRatio = (cr.width / cr.height).toFixed(4);
  } catch (e) { /* المعاينة بتفضل بنسبتها الافتراضية */ }
  let cropUI = null;
  function paintPrev() {
    const src = st.src || st.grad;
    prevI.style.backgroundImage = src ? wpBg(src) : 'none';
    prevU.style.backgroundImage = src ? wpBg(src) : 'none';
    prevI.style.filter = st.blur ? 'blur(' + st.blur + 'px)' : 'none';
    prevB.style.opacity = String(st.dim / 100);
    paintWpCrop(prevI, st.crop && st.ar ? src : null, st.crop, st.ar);
    if (cropUI) cropUI.sync();
  }

  const galIn = document.createElement('input');
  galIn.type = 'file'; galIn.accept = 'image/*'; galIn.className = 'hidden';
  const camIn = document.createElement('input');
  camIn.type = 'file'; camIn.accept = 'image/*'; camIn.setAttribute('capture', 'environment'); camIn.className = 'hidden';
  const takeFile = input => e => {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    st.file = f; st.grad = null; st.src = URL.createObjectURL(f);
    st.crop = null; st.ar = 0;
    paintPrev();
    createImageBitmap(f).then(b => { st.ar = b.width / b.height; try { b.close(); } catch (err) { /* مش مشكلة */ } paintPrev(); }).catch(() => {});
  };
  galIn.addEventListener('change', takeFile(galIn));
  camIn.addEventListener('change', takeFile(camIn));

  const row = (label, icon, fn) => el('button', { class: 'sheet-row', type: 'button', onclick: fn }, [svgIcon(icon), el('span', { text: label })]);

  const gGrid = el('div', { class: 'wp-grid' });
  for (const g of WP_PRESETS) {
    const b = el('button', { type: 'button' });
    b.style.backgroundImage = g;
    b.onclick = () => { st.grad = g; st.src = null; st.file = null; st.crop = null; st.ar = 0; paintPrev(); mark(b); };
    gGrid.append(b);
  }
  const sGrid = el('div', { class: 'wp-grid' });
  for (const c of WP_SOLIDS) {
    const b = el('button', { type: 'button' });
    b.style.background = c;
    b.onclick = () => { st.grad = c; st.src = null; st.file = null; st.crop = null; st.ar = 0; paintPrev(); mark(b); };
    sGrid.append(b);
  }
  function mark(on) {
    for (const b of [...gGrid.children, ...sGrid.children]) b.classList.toggle('on', b === on);
  }

  cropUI = window.WaslaCrop ? window.WaslaCrop.controls(prev, st, paintPrev) : null;

  const dimIn = document.createElement('input');
  dimIn.type = 'range'; dimIn.min = '0'; dimIn.max = '85'; dimIn.value = String(st.dim);
  const dimOut = el('small', { text: st.dim + '%' });
  dimIn.addEventListener('input', () => { st.dim = Number(dimIn.value); dimOut.textContent = st.dim + '%'; paintPrev(); });
  const blurIn = document.createElement('input');
  blurIn.type = 'range'; blurIn.min = '0'; blurIn.max = '18'; blurIn.value = String(st.blur);
  const blurOut = el('small', { text: st.blur + 'px' });
  blurIn.addEventListener('input', () => { st.blur = Number(blurIn.value); blurOut.textContent = st.blur + 'px'; paintPrev(); });

  const scopeBox = el('div', { class: 'wp-scope' });
  if (!isBot) {
    const bLocal = el('button', { type: 'button', text: 'عندي بس', onclick: () => setScope('local') });
    const bBoth = el('button', { type: 'button', class: 'on', text: 'الطرفين', onclick: () => setScope('both') });
    function setScope(v) {
      st.scope = v;
      bLocal.classList.toggle('on', v === 'local');
      bBoth.classList.toggle('on', v === 'both');
    }
    scopeBox.append(bLocal, bBoth);
  } else st.scope = 'local';

  const hint = el('p', { class: 'wp-hint', text: isBot ? '' : 'لو اخترت الطرفين: الصورة بتتصغّر وبتتشفر على جهازك قبل الرفع، والتاني بيشوفها فورًا. تقدر ترجع للقديمة في أي وقت.' });

  const rmBtn = el('button', { class: 'rm', type: 'button', text: 'إزالة الخلفية', onclick: async () => {
    writeLocalWp(peer, null);
    S._wpSig = null;
    paintWallpaper(null);
    close();
    if (!isBot) { try { await pushWallpaper(peer, { clear: 1, v: 1 }, null); } catch (e) { /* محلي كفاية */ } }
    toast('الخلفية اتشالت');
  } });
  const goBtn = el('button', { class: 'go', type: 'button', text: 'تطبيق', onclick: async () => {
    if (!st.src && !st.grad) return toast('اختار خلفية الأول');
    goBtn.disabled = true; goBtn.textContent = 'بنحفظ…';
    try {
      if (st.scope === 'local') {
        const w = st.src ? { src: st.src, dim: st.dim, blur: st.blur, crop: st.crop, ar: st.ar } : { grad: st.grad, dim: st.dim, blur: st.blur };
        writeLocalWp(peer, w);
        S._wpSig = null;
        paintWallpaper(w);
        close();
        return;
      }
      const blob = st.file ? await shrinkWallpaper(st.file) : await gradientBlob(st.grad);
      if (!blob) { toast('الصورة كبيرة قوي، جرب صورة أصغر'); return; }
      await pushWallpaper(peer, { d: st.dim, b: st.blur, v: 1, c: st.crop || null, ar: st.crop ? st.ar : 0 }, blob);
      close();
      toast('الخلفية اتغيرت');
    } catch (e) {
      toast(e && e.nokey ? 'الشخص ده لسه مش جاهز للشات المشفر' : errText(e));
    } finally { goBtn.disabled = false; goBtn.textContent = 'تطبيق'; }
  } });

  sheet.append(
    el('div', { class: 'sheet-grab' }),
    el('h3', { text: 'خلفية الشات' }),
    prev,
    row('اختار من المعرض', ICO.gal, () => galIn.click()),
    row('صوّر دلوقتي', ICO.cam, () => camIn.click()),
    el('div', { class: 'wp-lab', text: 'خلفيات جاهزة' }), gGrid,
    el('div', { class: 'wp-lab', text: 'ألوان سادة' }), sGrid,
    el('div', { class: 'wp-lab', text: 'تعديل' }),
    el('div', { class: 'wp-slide' }, [el('label', { text: 'التعتيم' }), dimIn, dimOut]),
    el('div', { class: 'wp-slide' }, [el('label', { text: 'الضبابية' }), blurIn, blurOut]),
    el('div', { class: 'wp-lab', text: 'قص الصورة' }),
    ...(cropUI ? [cropUI.row, cropUI.reset] : []),
    el('p', { class: 'wp-hint', text: 'اسحب الصورة أو قرّبها بإصبعين، واللي جوّه الإطار ده هو اللي هيبان في الشات. من غير لمس، الصورة بتتعرض كاملة.' }),
    scopeBox,
    el('div', { class: 'wp-foot' }, [rmBtn, goBtn]),
    hint,
    galIn, camIn
  );
  back.append(sheet);
  document.body.append(back);
  paintPrev();
  if (cur && cur.grad) { st.grad = cur.grad; paintPrev(); }
}

// ---------- wire up ----------
function wire() {
  const boardBtn = $('#boardBtn');
  if (boardBtn) boardBtn.addEventListener('click', async () => {
    const box = $('#boardBox');
    const open = box && box.classList.toggle('hidden') === false;
    boardBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { await loadBoard(true); paintBoard(); }
  });
  const shopBtn = $('#shopBtn');
  if (shopBtn) shopBtn.addEventListener('click', async () => {
    const box = $('#shopBox');
    const open = box && box.classList.toggle('hidden') === false;
    shopBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { await loadShop(); paintShop(); }
  });
  $('#switchBtn').onclick = () => setMode(S.mode === 'login' ? 'signup' : 'login');
  if ($('#segLogin')) $('#segLogin').onclick = () => { if (S.mode !== 'login') setMode('login'); };
  if ($('#segSignup')) $('#segSignup').onclick = () => { if (S.mode !== 'signup') setMode('signup'); };
  $('#togglePass').onclick = () => {
    const showing = $('#aPass').type === 'password';
    $('#aPass').type = showing ? 'text' : 'password';
    $('#togglePass').textContent = showing ? 'إخفاء' : 'إظهار';
    $('#togglePass').setAttribute('aria-label', showing ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
    $('#togglePass').setAttribute('aria-pressed', String(showing));
  };
  $('#recConfirm').addEventListener('input', () => {
    const input = $('#recConfirm');
    input.value = input.value.toUpperCase().replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g, '').slice(0, 4);
    const valid = input.value === $('#recKeyVal').textContent.slice(-4).toUpperCase();
    $('#recDone').disabled = !valid;
    input.setAttribute('aria-invalid', String(input.value.length === 4 && !valid));
    if (valid) $('#recConfirmErr').textContent = '';
  });
  const savedOpenBtn = $('#savedOpen'); if (savedOpenBtn) savedOpenBtn.onclick = openSaved;
  // الإعدادات (ومعاها تسجيل الخروج وحذف الحساب) كانت موجودة في الصفحة بس مفيش طريق ليها.
  const openSetBtn = $('#openSettings'); if (openSetBtn) openSetBtn.onclick = () => openSettings();
  const savedBackBtn = $('#savedBack'); if (savedBackBtn) savedBackBtn.onclick = () => $('#savedScreen').classList.add('hidden');
  const ngBtn = $('#ngGo'); if (ngBtn) ngBtn.onclick = submitNameGate;
  $('#authForm').addEventListener('submit', submitAuth);
  // «محادثة جديدة»: البحث عن الناس في الاستكشاف، فبنوديه هناك والكيبورد مفتوح على خانة البحث.
  { const cs = $('#chatStart'); if (cs) cs.onclick = () => { showTab('explore'); requestAnimationFrame(() => { const q = $('#exQ'); if (q) { q.focus(); q.scrollIntoView({ block: 'center' }); } }); }; }
  $('#forgotBtn').onclick = () => { $('#resetBox').classList.remove('hidden'); $('#authForm').classList.add('hidden'); $('#forgot').classList.add('hidden'); $('#rUser').value = $('#aUser').value.trim(); };
  $('#rGo1').onclick = resetStart;
  $('#rGo2').onclick = resetConfirm;
  $('#rGoKey').onclick = resetByKeyStart;
  $('#rBack').onclick = () => { $('#resetBox').classList.add('hidden'); $('#authForm').classList.remove('hidden'); $('#forgot').classList.remove('hidden'); };
  $('#unlockForm').addEventListener('submit', submitUnlock);
  $('#msgs').addEventListener('scroll', onMsgsScroll, { passive: true });
  $('#unlockOut').onclick = askLogout;

  for (const b of $$('[data-tab]')) b.addEventListener('click', () => {
    // تبويب الريلز بيفتح شاشة الريلز فوق التطبيق، مش بينقل بانل.
    if (b.dataset.tab === 'reels') {
      showTab('reels');
      return;
    }
    S.profileUser = b.dataset.tab === 'me' ? S.profileUser : null; showTab(b.dataset.tab);
  });
  document.querySelectorAll('.side-tabs button').forEach(b => b.onclick = () => {
    $('#sideBox').dataset.view = b.dataset.view;
    document.querySelectorAll('.side-tabs button').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
  });
  // زرار «اقفل الحساب» في الخصوصية: قاعدة .mini العامة في modern.css بتغلب أي قاعدة في
  // polish.css (مهما كانت specificity)، فبنثبّت لون وصلة هنا على العنصر نفسه.
  (() => {
    const pb = document.getElementById('privBtn');
    if (!pb) return;
    const paint = () => {
      const on = pb.getAttribute('data-on') === '1';
      pb.style.setProperty('background', on ? 'rgba(231,199,102,.14)' : 'linear-gradient(180deg,#f0d789,#b8942f)', 'important');
      pb.style.setProperty('color', on ? '#f0cb72' : '#20180a', 'important');
      pb.style.setProperty('border', on ? '1px solid rgba(231,199,102,.42)' : '1px solid rgba(231,199,102,.55)', 'important');
      pb.style.setProperty('font-weight', '800', 'important');
    };
    paint();
    new MutationObserver(paint).observe(pb, { attributes: true, attributeFilter: ['data-on'] });
  })();
  // الريلز: الإطار بياخد ثانية يحمّل، فبنعرض سبينر بدل شاشة سودة فاضية.
  (() => {
    const rf = document.getElementById('reelsFrame');
    const rl = document.getElementById('reelsLoading');
    if (!rf || !rl) return;
    const show = () => rl.classList.remove('hidden');
    const hide = () => rl.classList.add('hidden');
    // الإطار بيحمّل الـHTML بسرعة، بس أول فيديو بياخد وقت لحد ما يبقى جاهز يرسم.
    // فبنستنى لحد ما أول فيديو يجهز (readyState>=2) مش مجرد ما الـHTML يوصل.
    const waitForFeed = () => {
      let tries = 0;
      const tick = () => {
        tries += 1;
        let ready = false;
        try {
          const d = rf.contentDocument;
          const v = d && d.querySelector('video');
          ready = !!(v && v.readyState >= 2);
        } catch (e) { ready = true; }
        if (ready || tries > 40) { hide(); return; }
        setTimeout(tick, 200);
      };
      setTimeout(tick, 200);
    };
    // الـsrc بيتظبط مرة واحدة، فلو الشاشة اتفتحت والإطار محمّل خلاص، السبينر ماكانش بيظهر
    // أصلاً وكانت بتفضل شاشة سودة. فبنشغّله مع فتح شاشة الريلز نفسها.
    const sec = document.getElementById('reels');
    const start = () => {
      if (!sec || sec.classList.contains('hidden')) return;
      show();
      waitForFeed();
    };
    if (sec) new MutationObserver(start).observe(sec, { attributes: true, attributeFilter: ['class'] });
    rf.addEventListener('load', start);
    new MutationObserver(show).observe(rf, { attributes: true, attributeFilter: ['src'] });
  })();
  // النشر مكانه صفحة واحدة بس: /publish
  // بعد النشر من نافذة النشر جوه الشل: نحدّث اللي اتغير ونقول للمستخدم.
  document.addEventListener('wasla:publish-done', (ev) => {
    const kind = (ev.detail && ev.detail.kind) || 'post';
    toast(kind === 'reel' ? 'الريل اتنشر في الريلز' : kind === 'story' ? 'القصة اتنشرت' : 'المنشور اتنشر');
    try { loadStories(); } catch (e) { /* ignore */ }
    if (kind === 'reel') { try { if (window.WaslaReels) window.WaslaReels.open(); } catch (e) { /* ignore */ } }
    else { try { loadFeed(true); } catch (e) { /* ignore */ } }
  });

  $('#newPostBtn').onclick = () => { closeOverlays(); if (window.WaslaPublish) return window.WaslaPublish.open('post'); location.href = '/publish'; };
  $('#cpClose').onclick = () => { if (publishAbort) { publishAbort.abort(); return; } closeComposer(); };
  $('#cpCancel').onclick = () => { if (publishAbort) publishAbort.abort(); };
  for (const b of $$('.cp-type')) b.onclick = async () => {
    const type = b.dataset.composeType;
    for (const x of $$('.cp-type')) { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); }
    if (type === 'post') return;
    closeComposer();
    if (type === 'reel') return window.WaslaPublish ? window.WaslaPublish.open('reel') : (location.href = '/publish?type=reel');
    const ui = S.storyUi || await loadStories();
    if (ui && ui.create) ui.create(); else toast('القصص لسه بتحمّل، جرّب تاني');
  };
  $('#cpMusicBtn').onclick = () => { $('#cpPick').classList.remove('hidden'); $('#cpPickQ').value = ''; cpLoadTracks(''); };
  $('#cpPickX').onclick = () => $('#cpPick').classList.add('hidden');
  $('#cpMusicRm').onclick = () => { cpTrack = null; cpStart = 0; cpLen = 30; if (cpAu) { cpAu.pause(); cpAu = null; } cpPaintMusic(); };
  const clipS = $('#cpClipStart');
  if (clipS) clipS.addEventListener('input', () => { cpStart = Number(clipS.value) || 0; $('#cpClipLbl').textContent = cpClipLabel(); });
  const clipL = $('#cpClipLen');
  if (clipL) clipL.addEventListener('change', () => { cpLen = Number(clipL.value) || 30; $('#cpClipLbl').textContent = cpClipLabel(); });
  const clipT = $('#cpClipTry');
  if (clipT) clipT.onclick = () => cpPlayClip();
  let cpT = 0; $('#cpPickQ').addEventListener('input', () => { clearTimeout(cpT); cpT = setTimeout(() => cpLoadTracks($('#cpPickQ').value.trim()), 250); });
  $('#cpRm').onclick = () => { $('#postPhoto').value = ''; cpSync(); };
  $('#postText').addEventListener('input', cpSync);
  const nudgeGo = $('#mailNudgeGo'); if (nudgeGo) nudgeGo.onclick = () => { openSettings(); const d = document.querySelector('#paneSettings details.set-row'); if (d) d.open = true; const inp = $('#linkMail'); if (inp) { inp.scrollIntoView({ block: 'center' }); inp.focus(); } };
  const nudgeOff = $('#mailNudgeOff'); if (nudgeOff) nudgeOff.onclick = mailNudgeHide;
  $('#emailBarGo').onclick = openEmailSheet;
  $('#emailSheetClose').onclick = closeEmailSheet;
  $('#emailSheetSend').onclick = emailSheetSend;
  $('#emailSheetResend').onclick = emailSheetResend;
  $('#emailSheetConfirm').onclick = emailSheetConfirm;
  $('#emailSheetCodeIn').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); emailSheetConfirm(); } });
  $('#emailSheetIn').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); emailSheetSend(); } });
  $('#acctEmailEye').onclick = toggleAcctEmail;
  $('#phoneSheetAdd').onclick = phoneSheetAddOpen;
  $('#phoneSheetSkip').onclick = () => phoneNoticeAnswer('skip');
  $('#phoneSheetSave').onclick = () => phoneNoticeAnswer('add');
  $('#phoneSheetBack').onclick = () => { $('#phoneSheetForm').classList.add('hidden'); $('#phoneSheetAsk').classList.remove('hidden'); };
  $('#phoneSheetIn').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); phoneNoticeAnswer('add'); } });
  $('#acctBtn').onclick = openSettings;
  $('#settingsBack').onclick = () => showTab(S.tab || 'chat');
  for (const button of $$('[data-theme-choice]')) {
    button.addEventListener('click', () => applyTheme(button.dataset.themeChoice));
  }
  for (const button of $$('[data-lang-choice]')) {
    button.addEventListener('click', () => { if (window.WaslaLang) window.WaslaLang.set(button.dataset.langChoice); });
  }
  $('#logoutBtn').onclick = askLogout;
  $('#deleteAccountBtn').onclick = askDeleteAccount;
  $('#warnYes').onclick = confirmDelete;
  $('#warnNo').onclick = () => { $('#warn').classList.add('hidden'); resetWarn(); };
  $('#linkGo1').onclick = linkStart;
  const chg1 = $('#chgGo1'); if (chg1) chg1.onclick = changeEmailStart;
  const chg2 = $('#chgGo2'); if (chg2) chg2.onclick = changeEmailConfirm;
  $('#mailGo').onclick = mailConfirm;
  $('#mailResend').onclick = mailResend;
  $('#mailBack').onclick = mailBack;
  $('#mailEdit').onclick = () => { const f = $('#mailFix'); f.classList.toggle('hidden'); if (!f.classList.contains('hidden')) { $('#mailFixIn').value = S.mailEmail || ''; $('#mailFixIn').focus(); } };
  $('#mailFixGo').onclick = mailFixSend;
  $('#linkGo2').onclick = linkConfirm;
  $('#recCopy').onclick = recCopy;
  $('#recDown').onclick = recDownload;
  $('#recDone').onclick = recDone;
  $('#recGo').onclick = createRecovery;
  $('#dnSave').onclick = async () => {
    const note = $('#dnNote');
    note.textContent = '';
    try {
      const r = await api('PATCH', '/api/me/profile', { name: $('#dnInput').value.trim(), bio: $('#bioInput').value.trim() });
      note.textContent = 'اتحفظ';
      const dn = $('#profDisplay');
      if (dn) { dn.textContent = r.name; dn.classList.toggle('hidden', r.name === S.me); }
      const b = $('#profBio');
      if (b) { b.textContent = r.bio || ''; b.classList.toggle('hidden', !r.bio); }
    } catch (e) { note.textContent = errText(e); }
  };
  const unSave = $('#unSave');
  if (unSave) unSave.onclick = async () => {
    const note = $('#unNote');
    const next = $('#unInput').value.trim().replace(/^@+/, '');
    const pw = $('#unPass').value;
    note.textContent = '';
    if (!next) { note.textContent = 'اكتب اسم المستخدم الجديد'; return; }
    if (!pw) { note.textContent = 'اكتب الباسورد الحالي'; return; }
    unSave.disabled = true;
    try {
      const r = await api('POST', '/api/me/username', { username: next, password: pw });
      note.textContent = 'اتغير. بنعيد تحميل الصفحة…';
      S.me = r.user.username;
      setTimeout(() => location.reload(), 900);
    } catch (e) {
      note.textContent = e.message === 'taken' ? 'الاسم ده محجوز، جرب غيره' : e.message === 'bad_username' ? 'الاسم مش مسموح (حروف وأرقام إنجليزي، من غير مسافات)' : errText(e);
      unSave.disabled = false;
    }
  };
  $('#fwdClose').onclick = closeForward;

  $('#backBtn').onclick = closeChat;
  $('#msgInput').addEventListener('input', onTyping);
  $('#msgInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendTextNow(); } });
  $('#sendBtn').addEventListener('click', () => sendTextNow());
  $('#botConsentAccept').addEventListener('click', () => setBotConsent(true));
  const botAccBtn = $('#botAccountBtn');
  if (botAccBtn) botAccBtn.addEventListener('click', () => {
    const panel = $('#botAccountPanel');
    if (panel && !panel.classList.contains('hidden')) closeBotAccount(); else openBotAccount();
  });
  const botAccSwitch = $('#botAccSwitch') || document; // المفتاح بيتولد مع اللوحة، فبنسمع على الحاوية
  document.addEventListener('change', (e) => {
    if (!e.target || e.target.id !== 'botAccSwitch') return;
    const err = $('#botAccErr');
    if (err) err.textContent = '';
    if (e.target.checked) {
      // التشغيل محتاج كلمة السر: بنوريها ونستنى الضغط على «اربط حسابي».
      const pw = document.querySelector('.bot-acc-pw');
      if (pw) pw.classList.remove('hidden');
      const save = $('#botAccSave');
      if (save) save.classList.remove('hidden');
      const pass = $('#botAccPass');
      if (pass) pass.focus();
    } else {
      revokeBotLink();
    }
  });
  const botPickCancel = $('#botPickCancel');
  if (botPickCancel) botPickCancel.addEventListener('click', closeBotPicker);
  const botPickSheet = $('#botPickSheet');
  if (botPickSheet) botPickSheet.addEventListener('click', (e) => { if (e.target === botPickSheet) closeBotPicker(); });
  const botAskBtn = $('#botAskBtn');
  if (botAskBtn) botAskBtn.addEventListener('click', openBotAsk);
  const botAskGo = $('#botAskGo');
  if (botAskGo) botAskGo.addEventListener('click', submitBotAsk);
  const botAskCancel = $('#botAskCancel');
  if (botAskCancel) botAskCancel.addEventListener('click', closeBotAsk);
  const botAskSheet = $('#botAskSheet');
  if (botAskSheet) botAskSheet.addEventListener('click', (e) => { if (e.target === botAskSheet) closeBotAsk(); });
  const botAccClose = $('#botAccClose');
  if (botAccClose) botAccClose.addEventListener('click', closeBotAccount);
  const botAccSave = $('#botAccSave');
  if (botAccSave) botAccSave.addEventListener('click', saveBotLink);
  const botAccRevoke = $('#botAccRevoke');
  if (botAccRevoke) botAccRevoke.addEventListener('click', revokeBotLink);
  const botAccGo = $('#botAccGo');
  if (botAccGo) botAccGo.addEventListener('click', proposeBotAction);
  const botAccPick = $('#botAccPick');
  if (botAccPick) botAccPick.addEventListener('change', syncBotPick);
  // زرار الإلغاء القديم اتشال من البانل؛ الربط بقى محروس وبيرجّع لسطر الإعدادات
  const botRevokeLegacy = $('#botConsentRevoke');
  if (botRevokeLegacy) botRevokeLegacy.addEventListener('click', () => setBotConsent(false));
  const botRevokeBtn = $('#botRevokeBtn');
  if (botRevokeBtn) botRevokeBtn.addEventListener('click', async () => {
    try {
      await api('DELETE', '/api/bot/consent');
      toast('اتلغت الموافقة. المساعد مش هيرد لحد ما توافق تاني.');
      loadBotRevoke();
      if (S.chat) refreshBotStatus(S.chat);
    } catch (e) { toast(errText(e)); }
  });
  $('#micBtn').addEventListener('click', () => (S.recording ? stopRec(false) : startRec()));
  $('#recCancel').addEventListener('click', () => stopRec(true));
  $('#recSend').addEventListener('click', () => stopRec(false));
  $('#audioFile').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const url = URL.createObjectURL(f);
    const au = new Audio(url);
    au.addEventListener('loadedmetadata', () => {
      URL.revokeObjectURL(url);
      if (au.duration > VOICE_MAX_SEC + 0.5) return toast('أقصى مدة للرسالة الصوتية دقيقة');
      sendVoice(f, isFinite(au.duration) ? au.duration : 0);
    });
    au.addEventListener('error', () => { URL.revokeObjectURL(url); toast('الملف ده مش صوت'); });
  });

  $('#postGo').onclick = publishPost;
  const cpRecBtn = $('#cpRecBtn');
  if (cpRecBtn) cpRecBtn.onclick = () => cpRecToggle();
  const cpRecChip = $('#cpRecState');
  if (cpRecChip) cpRecChip.onclick = () => cpRecReset(false);
  $('#postPhoto').addEventListener('change', cpSync);
  $('#postVideo').addEventListener('change', cpSync);
  $('#feedMore').onclick = () => loadFeed(false);
  const feedScroll = document.querySelector('#paneExplore .post-wrap');
  if (feedScroll) {
    let startY = 0;
    feedScroll.addEventListener('touchstart', e => {
      if (feedScroll.scrollTop <= 0 && e.touches[0]) startY = e.touches[0].clientY;
    }, { passive: true });
    feedScroll.addEventListener('touchend', e => {
      const endY = e.changedTouches[0] && e.changedTouches[0].clientY;
      if (startY && endY && endY - startY > 72 && feedScroll.scrollTop <= 2 && !S.feedBusy) {
        toast('بنحدّث الاستكشاف…');
        loadFeed(true);
      }
      startY = 0;
    }, { passive: true });
    if ('IntersectionObserver' in window) {
      const feedObserver = new IntersectionObserver(entries => {
        if (entries.some(e => e.isIntersecting) && S.feedMore && !S.feedBusy && $('#paneExplore').classList.contains('on')) loadFeed(false);
      }, { root: feedScroll, rootMargin: '220px 0px' });
      feedObserver.observe($('#feedMore'));
    }
  }
  for (const b of $$('.feed-tabs [data-scope]')) b.onclick = () => setFeedScope(b.dataset.scope);
  for (const b of $$('.chat-filters [data-filter]')) b.onclick = () => setChatFilter(b.dataset.filter);

  $('#avatarFile').addEventListener('change', e => uploadPhoto('avatar', e.target));
  $('#coverFile').addEventListener('change', e => uploadPhoto('cover', e.target));
  $('#profChat').onclick = async () => {
    const u = S.profileUser;
    if (!u) return;
    if (!S.contactInfo.has(u)) {
      try { await api('POST', '/api/contacts', { username: u }); await loadContacts(); }
      catch (e) { return toast(errText(e)); }
    }
    S.profileUser = null;
    showTab('chat');
    openChat(u);
  };
  $('#profFollow').onclick = followToggle;
  $('#profBlock').onclick = blockToggle;
  $('#profReport').onclick = reportUser;
  $('#gamesBtn').onclick = () => showTab('games');
  if ($('#callBtn')) $('#callBtn').onclick = callPickOpen;
  if ($('#pickVoice')) $('#pickVoice').onclick = () => { callPickClose(); callStart('audio'); };
  if ($('#pickVideo')) $('#pickVideo').onclick = () => { callPickClose(); callStart('video'); };
  if ($('#callPick')) $('#callPick').onclick = e => { if (e.target === $('#callPick')) callPickClose(); };
  if ($('#pickVoice')) $('#pickVoice').onclick = () => { callPickClose(); callStart('audio'); };
  if ($('#pickVideo')) $('#pickVideo').onclick = () => { callPickClose(); callStart('video'); };
  if ($('#callPick')) $('#callPick').onclick = e => { if (e.target === $('#callPick')) callPickClose(); };
  if ($('#csAccept')) $('#csAccept').onclick = callAccept;
  if ($('#csDecline')) $('#csDecline').onclick = callDecline;
  $('#listClose').onclick = () => $('#listSheet').classList.add('hidden');
  $('#timerBtn').addEventListener('click', e => { e.stopPropagation(); toggleTimerMenu(); });
  for (const it of $$('#timerMenu [data-sec]')) it.addEventListener('click', () => changeTimer(it.dataset.sec));
  const exb = $('#exportChatBtn'); if (exb) exb.addEventListener('click', () => { $('#timerMenu').classList.add('hidden'); $('#timerBtn').setAttribute('aria-expanded', 'false'); exportPeerChat(S.chat); });
  document.addEventListener('click', e => { if (!e.target.closest('.timer-wrap')) toggleTimerMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') toggleTimerMenu(false); });
  $('#attachBtn').addEventListener('click', openAttachSheet);
  $('#chatPhoto').addEventListener('change', e => {
    const list = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    if (list.length > 1) sendPhotos(list); else if (list.length === 1) sendPhoto(list[0]);
  });
  const cf = $('#chatFile');
  if (cf) cf.addEventListener('change', e => {
    const list = Array.prototype.slice.call(e.target.files || []);
    e.target.value = '';
    if (!list.length) return;
    if (list.length === 1) confirmFile(list[0]);
    else confirmFiles(list);
  });
  $('#ctxX').addEventListener('click', clearCtx);
  $('#privBtn').addEventListener('click', togglePrivacy);
  $('#pwGo').addEventListener('click', changePassword);

  addEventListener('resize', setVh);
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', setVh);
    visualViewport.addEventListener('scroll', setVh);
  }
  // الكيبورد فاتح: الشاشة تتظبط مع الخانة، والرسايل تفضل آخر واحدة ظاهرة فوق خانة الكتابة
  const msgInputEl = document.getElementById('msgInput');
  if (msgInputEl) {
    // a real tap on the box opens the keyboard (the box can already be focused by the app, so focus alone is not enough)
    msgInputEl.addEventListener('pointerdown', () => {
      document.documentElement.classList.add('kb-open');
      setTimeout(() => { const m = document.getElementById('msgs'); if (m) m.scrollTop = m.scrollHeight; }, 350);
    });
    msgInputEl.addEventListener('blur', () => document.documentElement.classList.remove('kb-open'));
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !S.me) return;
    connect();
    loadContacts();
    loadStories();
    if (S.chat) {
      markChatViewed(S.chat);
      if (S.loaded.has(S.chat)) loadHistory(S.chat);
    }
  });
}

async function restoreSession() {
  const text = $('#sessionWaitText');
  const retry = $('#sessionRetry');
  retry.classList.add('hidden');
  text.textContent = 'بنتأكد من جلسة دخولك…';
  showOnly('sessionWait');
  // كل نشر بيبدّل الكونتينر: الطلب اللي بيقع في النافذة دي بيرجع 502 أو بيعلّق لحد المهلة.
  // الزائر الجديد كان بيقف على شاشة التحميل لحد ما يعمل ريفريش بإيده، فبنعيد المحاولة تلقائيًا.
  const retryable = (e) => !e.status || e.status >= 500 || e.network || e.timeout;
  let r = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { r = await api('GET', '/api/me'); if (attempt > 0) text.textContent = 'بنتأكد من جلسة دخولك…'; break; } catch (e) {
      if (e.status === 401) return showAuth();
      if (attempt < 2 && retryable(e)) {
        text.textContent = 'بنجهز حسابك… بنحاول تاني';
        await new Promise((res) => setTimeout(res, 1200 * (attempt + 1)));
        continue;
      }
      text.textContent = 'تعذر الاتصال بالخادم. لم نسجّل خروجك ولم نحذف أي بيانات.';
      retry.classList.remove('hidden');
      return;
    }
  }
  try {
    S.meEmail = r.user.emailLinked;
    await afterSignIn(r.user, null);
  } catch (e) {
    text.textContent = 'تعذر الاتصال بالخادم. لم نسجّل خروجك ولم نحذف أي بيانات.';
    retry.classList.remove('hidden');
  }
}
async function boot() {
  setVh();
  applyTheme(document.documentElement.dataset.theme || 'dark', false);
  wire();
  setMode('login');
  $('#sessionRetry').addEventListener('click', restoreSession);
  await restoreSession();
}
boot();

// ---------- bridge for the explore screen ----------
// استكشاف بيستخدم نفس كروت المنشورات ونفس صفحة البروفايل، مش نسخة تانية منهم.
window.WaslaApp = {
  api, el, toast, errText, wsSend, withGCall, openProfile, buildPost, avatarNode, fmtDay, fmtTime,
  state: S, showTab, loadContacts, openChat, setFeedFilter, sendReel, fmtCount, arNum, openSaved, shareReel: shareReelSheet, route: saveRoute,
};
