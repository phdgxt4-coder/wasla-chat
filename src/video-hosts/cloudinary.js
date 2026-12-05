'use strict';
// Cloudinary (خطة مجانية، رفع unsigned). الإعدادات من البيئة: CLOUDINARY_CLOUD + CLOUDINARY_PRESET.
const CLOUD = () => String(process.env.CLOUDINARY_CLOUD || '').trim();
const PRESET = () => String(process.env.CLOUDINARY_PRESET || '').trim();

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
    return { url: data.secure_url, id: data.public_id, provider: 'cloudinary', bytes: data.bytes || buffer.length, duration: data.duration || null };
  },
  async remove(id) {
    return false; // الحذف محتاج API key/secret؛ بنسيبه للمالك من الداشبورد
  },
};
