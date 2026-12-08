'use strict';
// نسخة احتياطية خارجية على Supabase Storage (bucket خاص). REST مباشر، من غير أي مكتبة جديدة.
// المتغيرات: SUPABASE_URL و SUPABASE_SERVICE_KEY و (اختياري) BACKUP_BUCKET.
// كل الدوال بتاخد `c` (إعدادات) عشان نقدر نجربها على سيرفر وهمي في الاختبارات.

const crypto = require('crypto');

function cfg(env) {
  env = env || process.env;
  const url = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.SUPABASE_SERVICE_KEY || env.SUPABASE_KEY || '').trim();
  const bucket = String(env.BACKUP_BUCKET || 'wasla-backups').trim();
  return { url, key, bucket, configured: !!(url && key) };
}

function headers(c, extra) {
  return Object.assign({ apikey: c.key, authorization: 'Bearer ' + c.key }, extra || {});
}

// المسار الآمن جوه الـbucket: من غير سلاش في الأول ولا محارف غريبة.
function safeName(name) {
  return String(name || '').replace(/^\/+/, '').split('/').map(p => p.replace(/[^A-Za-z0-9._-]/g, '_')).filter(Boolean).join('/');
}

async function ensureBucket(c) {
  const r = await fetch(c.url + '/storage/v1/bucket', {
    method: 'POST',
    headers: headers(c, { 'content-type': 'application/json' }),
    body: JSON.stringify({ id: c.bucket, name: c.bucket, public: false, file_size_limit: null, allowed_mime_types: null }),
  });
  const text = await r.text();
  // موجود بالفعل = تمام. أي فشل تاني بيطلع بخطأ واضح.
  if (r.ok || /already exists|duplicate/i.test(text)) return { ok: true, created: r.ok };
  const e = new Error('bucket_failed');
  e.status = r.status; e.detail = text.slice(0, 200);
  throw e;
}

async function upload(c, buffer, name) {
  const path = safeName(name);
  const r = await fetch(c.url + '/storage/v1/object/' + encodeURIComponent(c.bucket) + '/' + path, {
    method: 'POST',
    headers: headers(c, { 'content-type': 'application/octet-stream', 'x-upsert': 'true', 'cache-control': 'no-store' }),
    body: buffer,
  });
  const text = await r.text();
  if (!r.ok) { const e = new Error('upload_failed'); e.status = r.status; e.detail = text.slice(0, 200); throw e; }
  return { path, bytes: buffer.length, sha256: sha(buffer), raw: text.slice(0, 200) };
}

async function download(c, name) {
  const path = safeName(name);
  const r = await fetch(c.url + '/storage/v1/object/' + encodeURIComponent(c.bucket) + '/' + path, { headers: headers(c) });
  if (!r.ok) { const e = new Error('download_failed'); e.status = r.status; e.detail = (await r.text()).slice(0, 200); throw e; }
  return Buffer.from(await r.arrayBuffer());
}

async function signedUrl(c, name, expiresIn) {
  const path = safeName(name);
  const r = await fetch(c.url + '/storage/v1/object/sign/' + encodeURIComponent(c.bucket) + '/' + path, {
    method: 'POST',
    headers: headers(c, { 'content-type': 'application/json' }),
    body: JSON.stringify({ expiresIn: Number(expiresIn) || 600 }),
  });
  const text = await r.text();
  if (!r.ok) { const e = new Error('sign_failed'); e.status = r.status; e.detail = text.slice(0, 200); throw e; }
  let j = null; try { j = JSON.parse(text); } catch (_) { j = null; }
  const rel = (j && (j.signedURL || j.signedUrl)) || '';
  if (!rel) { const e = new Error('sign_no_url'); e.detail = text.slice(0, 200); throw e; }
  return rel.charAt(0) === '/' ? c.url + '/storage/v1' + rel : c.url + '/' + rel.replace(/^\/+/, '');
}

async function remove(c, name) {
  const path = safeName(name);
  const r = await fetch(c.url + '/storage/v1/object/' + encodeURIComponent(c.bucket) + '/' + path, { method: 'DELETE', headers: headers(c) });
  return { ok: r.ok, status: r.status };
}

// الخصوصية: نفس المسار من غير أي مفتاح لازم يترفض.
async function anonymousDenied(c, name) {
  const path = safeName(name);
  const r = await fetch(c.url + '/storage/v1/object/' + encodeURIComponent(c.bucket) + '/' + path, { headers: {} });
  return { denied: r.status >= 400, status: r.status };
}

function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

// دورة كاملة: رفع → التأكد إنه مش عام → تنزيل بالمفتاح → تنزيل من رابط موقّع من غير مفتاح → مقارنة بايت ببايت.
async function roundTrip(c, buffer, name, opts) {
  opts = opts || {};
  await ensureBucket(c);
  const up = await upload(c, buffer, name);
  const anon = await anonymousDenied(c, name);
  const back = await download(c, name);
  const url = await signedUrl(c, name, 300);
  const viaUrl = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = {
    path: up.path,
    bytes: buffer.length,
    sha256: up.sha256,
    anonymousDenied: anon.denied,
    anonymousStatus: anon.status,
    keyDownloadSame: sha(back) === up.sha256,
    signedDownloadSame: sha(viaUrl) === up.sha256,
  };
  if (!opts.keep) await remove(c, name);
  out.same = out.keyDownloadSame && out.signedDownloadSame;
  return out;
}

module.exports = { cfg, ensureBucket, upload, download, signedUrl, remove, anonymousDenied, roundTrip, sha, safeName };
