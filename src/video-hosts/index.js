'use strict';
// طبقة تخزين الفيديو: قائمة مزوّدين بترتيب، وأول واحد شغال بياخد الرفع.
// إضافة مزوّد جديد = ملف في الفولدر ده + سطر في PROVIDERS.
const cloudinary = require('./cloudinary');

const PROVIDERS = [cloudinary];

function order() {
  const wanted = String(process.env.VIDEO_HOSTS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!wanted.length) return PROVIDERS;
  const out = [];
  for (const name of wanted) {
    const p = PROVIDERS.find(x => x.name === name);
    if (p && !out.includes(p)) out.push(p);
  }
  for (const p of PROVIDERS) if (!out.includes(p)) out.push(p);
  return out;
}

const available = () => order().filter(p => p.enabled());

async function upload(buffer, meta) {
  const list = available();
  if (!list.length) {
    const e = new Error('no_video_host');
    e.code = 'no_video_host';
    throw e;
  }
  let last = null;
  for (const p of list) {
    try { return await p.upload(buffer, meta); }
    catch (err) { last = err; if (err && err.status === 429) continue; }
  }
  const e = new Error('all_video_hosts_failed');
  e.code = 'all_video_hosts_failed';
  e.detail = last && last.detail;
  throw e;
}

module.exports = { upload, available, providers: () => order().map(p => ({ name: p.name, enabled: p.enabled() })) };
