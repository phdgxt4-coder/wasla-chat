'use strict';
// Cloudinary (خطة مجانية، رفع unsigned). كل حساب بيتخزن كزوج: اسم الكلاود + اسم الـpreset،
// لأن الـpreset مش لازم يكون بنفس الاسم في كل الحسابات.
// الحسابات بتيجي من CLOUDINARY_ACCOUNTS: إما JSON [{cloud, preset}] أو "cloud:preset,cloud:preset".
// ولو المتغير مش موجود بنرجع للمتغيرين القديمين CLOUDINARY_CLOUD + CLOUDINARY_PRESET.

function parseAccounts(env) {
  env = env || process.env;
  const raw = String(env.CLOUDINARY_ACCOUNTS || '').trim();
  const out = [];
  const push = (cloud, preset) => {
    cloud = String(cloud || '').trim();
    preset = String(preset || '').trim();
    if (!cloud || !preset) return;
    if (out.some(a => a.cloud === cloud)) return;
    out.push({ cloud, preset });
  };
  if (raw) {
    if (raw.charAt(0) === '[') {
      let list = [];
      try { list = JSON.parse(raw); } catch (_) { list = []; }
      if (Array.isArray(list)) list.forEach(a => push(a && (a.cloud || a.cloud_name), a && (a.preset || a.upload_preset)));
    } else {
      raw.split(/[,\s]+/).filter(Boolean).forEach(pair => {
        const i = pair.indexOf(':');
        if (i > 0) push(pair.slice(0, i), pair.slice(i + 1));
      });
    }
  }
  if (!out.length) push(env.CLOUDINARY_CLOUD, env.CLOUDINARY_PRESET);
  return out;
}

// بعض الموبايلات (آيفون خصوصًا) بترفع HEVC/H.265 أو VP9، والمتصفحات مش بتشغلها.
// بنبص على أول جزء من الملف: لو الكوديك مش H.264 بنخلي كلاوديناري يحوّله وقت التسليم.
function needsTranscode(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) return false;
  const head = buf.subarray(0, Math.min(buf.length, 262144));
  const has = (tag) => head.indexOf(Buffer.from(tag, 'latin1')) !== -1;
  if (has('hvc1') || has('hev1') || has('av01') || has('vp09') || has('vp08')) return true;
  return !has('avc1') && !has('avc3');
}
function browserSafeUrl(url) {
  return String(url).replace('/video/upload/', '/video/upload/f_mp4,vc_h264,q_auto/');
}

// أخطاء الحصة: كلاوديناري بترفض الرفع لما الحصة تخلص، والحساب ده لازم يستريح لحد ما الحصة تتجدد.
function isQuotaError(status, detail) {
  const s = Number(status) || 0;
  const text = String(detail || '').toLowerCase();
  if (s === 420) return true;
  if (/quota|limit|exceeded|storage|credit|capacity|bandwidth/.test(text)) return true;
  return false;
}

async function uploadTo(account, buffer, { mimetype = 'video/mp4', filename = 'video.mp4' } = {}) {
  const cloud = String(account && account.cloud || '').trim();
  const preset = String(account && account.preset || '').trim();
  if (!cloud || !preset) {
    const e = new Error('cloudinary_not_configured');
    e.code = 'no_video_host';
    throw e;
  }
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype }), filename);
  form.append('upload_preset', preset);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/video/upload`, { method: 'POST', body: form });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (_) { data = null; }
  if (!r.ok || !data || !data.secure_url) {
    const detail = (data && (data.error && data.error.message)) || text.slice(0, 200);
    const e = new Error('cloudinary_upload_failed');
    e.status = r.status;
    e.detail = detail;
    e.quota = isQuotaError(r.status, detail);
    throw e;
  }
  const safe = needsTranscode(buffer) ? browserSafeUrl(data.secure_url) : data.secure_url;
  return { url: safe, id: data.public_id, provider: 'cloudinary', account: cloud, bytes: data.bytes || buffer.length, duration: data.duration || null };
}


// ملفات عامة (مش فيديو): بترفع raw على نفس الحسابات بالـpreset الموجود. كلاوديناري بترفض امتدادات
// زي .bin، فبنستخدم امتداد محايد مقبول (.enc) — البايتات مشفّرة عند العميل أصلاً.
async function uploadRawTo(account, buffer, { filename = 'file.enc', mimetype = 'application/octet-stream' } = {}) {
  const cloud = String(account && account.cloud || '').trim();
  const preset = String(account && account.preset || '').trim();
  if (!cloud || !preset) {
    const e = new Error('cloudinary_not_configured');
    e.code = 'no_video_host';
    throw e;
  }
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimetype }), filename);
  form.append('upload_preset', preset);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/raw/upload`, { method: 'POST', body: form });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (_) { data = null; }
  if (!r.ok || !data || !data.secure_url) {
    const detail = (data && (data.error && data.error.message)) || text.slice(0, 200);
    const e = new Error('cloudinary_raw_upload_failed');
    e.status = r.status;
    e.detail = detail;
    e.quota = isQuotaError(r.status, detail);
    throw e;
  }
  return { url: data.secure_url, id: data.public_id, provider: 'cloudinary', account: cloud, bytes: data.bytes || buffer.length };
}

// ---------- بوستر الفيديو (أول فريم) ----------
// كلاوديناري بيرفض طلب الصورة اللي جاي من المتصفح (قيود allowed referrers) وبيرضى بالطلب من غير Referer،
// فبنجيب البوستر من السيرفر وبنرجّعه same-origin من عندنا. مسموح بس لحساباتنا وبس لمسارات فيديو.
function allowedClouds(env) {
  return new Set(parseAccounts(env).map(a => String(a.cloud).toLowerCase()));
}
// بنبني رابط أول فريم ونرجّعه للمتصفح يطلبه من كلاوديناري مباشرة — مفيش بروكسي ولا كاش عندنا،
// عشان مايبقاش فيه طبقة كاش قدام CDN بتاعهم (سياسة الاستخدام، بند 4.2).
function posterUrlFor(videoUrl, env) {
  const u = String(videoUrl || '').trim();
  const m = u.match(/^https:\/\/res\.cloudinary\.com\/([A-Za-z0-9_-]+)\/video\/upload\/(.+)$/);
  if (!m) return null;
  const cloud = m[1].toLowerCase();
  if (!allowedClouds(env).has(cloud)) return null;
  if (m[2].includes('..') || m[2].charAt(0) === '.') return null; // ممنوع أي مسار فيه رجوع لفوق
  let rest = m[2].replace(/^[^/]*\//, '');
  if (!/^[A-Za-z0-9_\-/.%]+$/.test(rest)) return null;
  rest = rest.replace(/\.(mp4|mov|m4v|webm)$/i, '');
  if (!rest) return null;
  return 'https://res.cloudinary.com/' + cloud + '/video/upload/so_0/' + rest + '.jpg';
}
module.exports = {
  posterUrlFor,
  name: 'cloudinary',
  accounts: parseAccounts,
  enabled(env) { return parseAccounts(env).length > 0; },
  uploadTo,
  uploadRawTo,
  needsTranscode,
  browserSafeUrl,
  isQuotaError,
  async upload(buffer, meta) {
    const list = parseAccounts();
    if (!list.length) { const e = new Error('no_video_host'); e.code = 'no_video_host'; throw e; }
    return uploadTo(list[0], buffer, meta);
  },
  async remove(id) {
    return false;
  },
};
