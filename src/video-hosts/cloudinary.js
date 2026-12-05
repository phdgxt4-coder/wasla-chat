'use strict';
// Cloudinary (خطة مجانية، رفع unsigned). الإعدادات من البيئة: CLOUDINARY_CLOUD + CLOUDINARY_PRESET.
const CLOUD = () => String(process.env.CLOUDINARY_CLOUD || '').trim();
const PRESET = () => String(process.env.CLOUDINARY_PRESET || '').trim();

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

module.exports = {
  name: 'cloudinary',
  enabled() { return !!(CLOUD() && PRESET()); },
  // buffer: Buffer الفيديو، mimetype: نوع الملف
  async upload(buffer, { mimetype = 'video/mp4', filename = 'video.mp4' } = {}) {
    const cloud = CLOUD();
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimetype }), filename);
    form.append('upload_preset', PRESET());
    const r = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/video/upload`, { method: 'POST', body: form });
    const text = await r.text();
    let data = null;
    try { data = JSON.parse(text); } catch (_) { data = null; }
    if (!r.ok || !data || !data.secure_url) {
      const err = new Error('cloudinary_upload_failed');
      err.status = r.status;
      err.detail = (data && (data.error && data.error.message)) || text.slice(0, 200);
      throw err;
    }
    const safe = needsTranscode(buffer) ? browserSafeUrl(data.secure_url) : data.secure_url;
    return { url: safe, id: data.public_id, provider: 'cloudinary', bytes: data.bytes || buffer.length, duration: data.duration || null };
  },
  async remove(id) {
    return false; // الحذف محتاج API key/secret؛ بنسيبه للمالك من الداشبورد
  },
};
