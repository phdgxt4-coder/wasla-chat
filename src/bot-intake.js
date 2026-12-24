'use strict';

// استقبال الملفات والصور اللي بتوصل لمساعد وصلة.
// الملف في وصلة بيتقسم أجزاء مشفرة على كلاوديناري، ومفتاحه بيسافر مع الرسالة نفسها لما تكون للبوت
// (البوت مفيهوش مفاتيح، ورسايله نص عادي). فالسيرفر هنا بيفك التشفير بنفسه، يقرا الملف، وبعدين
// بيدّي الموديل نص أو صورة. لو أي خطوة فشلت، العضو بياخد رد مفهوم ومفيش أي حاجة بتتعطل.

const crypto = require('crypto');

const MAX_FILE_BYTES = 12 * 1024 * 1024;   // ١٢ ميجا: كفاية لملف نصي أو PDF عادي
const MAX_APK_BYTES = 60 * 1024 * 1024;    // سقف خط إنتاج ليو للـAPK
const MAX_PARTS = 24;                      // سقف الأجزاء اللي بنجيبها للمساعد
const MAX_TEXT_CHARS = 12000;              // اللي بيتبعت للموديل من نص الملف
const MAX_IMAGE_EDGE = 768;                // أقصى عرض للصورة (عقد الراوتر: ٧٦٨)

const TEXT_EXT = new Set(['txt', 'md', 'csv', 'json', 'js', 'mjs', 'html', 'htm', 'xml', 'log', 'py', 'css', 'srt', 'lrc', 'ini', 'yml', 'yaml', 'sql', 'ts']);
const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

function safeJson(text) {
  try { return JSON.parse(String(text || '')); } catch (_) { return null; }
}

// السيرفر بيفتح لينكات جوه حمولة العضو، فبنسمح بمضيف التخزين بتاعنا وبس (مش أي لينك = SSRF).
// الاختبارات بتوسّع القايمة بمضيف محلي من BOT_INTAKE_HOSTS.
const ALLOWED_HOSTS = new Set(
  String(process.env.BOT_INTAKE_HOSTS || 'res.cloudinary.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)
);

function allowedUrl(u) {
  try {
    const parsed = new URL(u);
    if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) return false;
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(parsed.hostname));
  } catch (_) { return false; }
}

// الحمولة اللي التطبيق بيبعتها لملف موجّه للبوت: { t: '', f: { k, m, n, s, parts } }
function payloadOf(text) {
  const data = safeJson(text);
  const f = data && data.f;
  if (!f || typeof f !== 'object') return null;
  if (typeof f.k !== 'string' || !Array.isArray(f.parts) || !f.parts.length) return null;
  const parts = f.parts.filter((u) => typeof u === 'string' && allowedUrl(u)).slice(0, MAX_PARTS);
  if (!parts.length) return null;
  return {
    key: f.k,
    mime: String(f.m || 'application/octet-stream').toLowerCase().slice(0, 80),
    name: String(f.n || 'file').slice(0, 120),
    size: Number(f.s) || 0,
    parts,
  };
}

function extOf(name) {
  const m = String(name || '').toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return m ? m[1] : '';
}

// فك تشفير الأجزاء: كل جزء iv(١٢ بايت) + ciphertext + tag(١٦ بايت)، والمفتاح AES-256-GCM.
async function readBytes(payload, fetchImpl = fetch, maxBytes = MAX_FILE_BYTES) {
  const key = Buffer.from(payload.key, 'base64');
  if (key.length !== 32) return null;
  const chunks = [];
  let total = 0;
  for (const url of payload.parts) {
    const res = await fetchImpl(url);
    if (!res || !res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length <= 28) return null;
    total += buf.length;
    if (total > maxBytes) return null;
    try {
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(buf.length - 16);
      const ct = buf.subarray(12, buf.length - 16);
      const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
      d.setAuthTag(tag);
      chunks.push(Buffer.concat([d.update(ct), d.final()]));
    } catch (_) {
      // مفتاح مش صح أو جزء ناقص: مفيش قراية، والعضو بيتبلغ.
      return null;
    }
  }
  return Buffer.concat(chunks);
}

// نص من PDF: بنفك الـstreams المضغوطة وناخد النص اللي بين BT/ET.
// ده استخراج بسيط: بيشتغل مع PDF نصي عادي، ومابيشتغلش مع ملف ممسوح بالصورة — وبنقولها للعضو.
function pdfText(buf) {
  const zlib = require('zlib');
  const out = [];
  const s = buf.toString('latin1');
  const re = /stream\r?\n([\s\S]*?)endstream/g;
  let m;
  while ((m = re.exec(s)) && out.join('').length < MAX_TEXT_CHARS) {
    let body = Buffer.from(m[1], 'latin1');
    try { body = zlib.inflateSync(body); } catch (_) { try { body = zlib.inflateRawSync(body); } catch (e) { continue; } }
    const chunk = body.toString('latin1');
    if (!/BT|Tj|TJ/.test(chunk)) continue;
    const texts = [];
    const tRe = /\((?:\\.|[^\\()])*\)/g;
    let t;
    while ((t = tRe.exec(chunk))) {
      const raw = t[0].slice(1, -1).replace(/\\([nrtbf()\\])/g, (x, c) => (c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c));
      if (raw.trim()) texts.push(raw);
    }
    if (texts.length) out.push(texts.join(' '));
  }
  return out.join('\n').replace(/[ \t]{2,}/g, ' ').trim().slice(0, MAX_TEXT_CHARS);
}

function textOf(buf) {
  return buf.toString('utf8').replace(/\u0000/g, '').slice(0, MAX_TEXT_CHARS);
}

// نتيجة الاستقبال: نوع + اللي الموديل محتاجه، أو سبب واضح لو مقدرناش نقرا.
async function readFile(text, opts = {}) {
  const payload = payloadOf(text);
  if (!payload) return { kind: 'unreadable', reason: 'bad_payload', name: '', mime: '' };
  const ext = extOf(payload.name);
  const isApk = ext === 'apk' || payload.mime.includes('android.package-archive');
  if (isApk) return { kind: 'apk', name: payload.name, mime: payload.mime, size: payload.size, payload };
  const bytes = await readBytes(payload, opts.fetchImpl || fetch);
  if (!bytes || !bytes.length) return { kind: 'unreadable', reason: 'no_bytes', name: payload.name, mime: payload.mime };
  // صورة (حتى لو جت من شيت الملفات): بتتصغّر وبتتبعت للموديل كصورة.
  if (IMAGE_MIME.has(payload.mime) || ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
    try {
      const sharp = require('sharp');
      const out = await sharp(bytes, { animated: false })
        .rotate()
        .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();
      return { kind: 'image', name: payload.name, mime: 'image/jpeg', size: payload.size, image: out.toString('base64') };
    } catch (e) {
      return { kind: 'unreadable', reason: 'bad_image', name: payload.name, mime: payload.mime };
    }
  }
  if (payload.mime === 'application/pdf' || ext === 'pdf') {
    const text = pdfText(bytes);
    return text ? { kind: 'text', name: payload.name, mime: payload.mime, text } : { kind: 'unreadable', reason: 'pdf_no_text', name: payload.name, mime: payload.mime };
  }
  if (TEXT_EXT.has(ext) || payload.mime.startsWith('text/') || payload.mime === 'application/json') {
    return { kind: 'text', name: payload.name, mime: payload.mime, text: textOf(bytes) };
  }
  return { kind: 'unreadable', reason: 'unsupported', name: payload.name, mime: payload.mime };
}

module.exports = { readFile, payloadOf, readBytes, pdfText, allowedUrl, ALLOWED_HOSTS, MAX_FILE_BYTES, MAX_APK_BYTES, MAX_TEXT_CHARS, MAX_IMAGE_EDGE };
