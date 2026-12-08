// اختبار النسخة الخارجية: بيرفع ملف وهمي، بيتأكد إنه مش عام، وينزّله تاني (بالمفتاح وبالرابط الموقّع)
// ويقارن بايت ببايت. بيشتغل على سيرفر Supabase وهمي محلي دايمًا، ولو SUPABASE_URL/KEY موجودين بيجرب
// الحقيقي كمان. مفيش أي بيانات إنتاج هنا: الملف عشوائي.
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const off = require('../src/backup-offsite.js');

const KEY = 'test-service-key';
let failed = 0;
const ok = (cond, label) => { console.log((cond ? 'PASS ' : 'FAIL ') + label); if (!cond) failed++; };

function mockSupabase() {
  const store = new Map();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const authed = req.headers.authorization === 'Bearer ' + KEY;
    const p = url.pathname;
    const send = (code, body, type) => { res.writeHead(code, { 'content-type': type || 'application/json' }); res.end(body); };
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (p === '/storage/v1/bucket') return authed ? send(200, JSON.stringify({ name: 'wasla-backups' })) : send(401, '{}');
      let m = p.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/);
      if (m && req.method === 'POST') return authed ? send(200, JSON.stringify({ signedURL: '/object/sign/' + m[1] + '/' + m[2] + '?token=t0k' })) : send(401, '{}');
      if (p.startsWith('/storage/v1/object/sign/') && req.method === 'GET') {
        const key = p.replace('/storage/v1/object/sign/', '');
        const hit = store.get(key);
        return hit && url.searchParams.get('token') === 't0k' ? send(200, hit, 'application/octet-stream') : send(400, '{"error":"bad token"}');
      }
      m = p.match(/^\/storage\/v1\/object\/([^/]+)\/(.+)$/);
      if (m) {
        const key = m[1] + '/' + m[2];
        if (req.method === 'POST') { if (!authed) return send(400, '{"error":"Unauthorized"}'); store.set(key, body); return send(200, JSON.stringify({ Key: key })); }
        if (req.method === 'GET') { if (!authed) return send(400, '{"error":"Unauthorized"}'); const hit = store.get(key); return hit ? send(200, hit, 'application/octet-stream') : send(404, '{}'); }
        if (req.method === 'DELETE') { if (!authed) return send(400, '{}'); store.delete(key); return send(200, '{}'); }
      }
      send(404, '{}');
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

const dummy = (mb) => { const b = crypto.randomBytes(Math.round(mb * 1024 * 1024)); return b; };

const server = await mockSupabase();
try {
  const port = server.address().port;
  const c = { url: 'http://127.0.0.1:' + port, key: KEY, bucket: 'wasla-backups', configured: true };
  const file = dummy(2);
  const r = await off.roundTrip(c, file, 'proof/dummy-' + Date.now() + '.bin');
  ok(r.bytes === file.length, 'the dummy file is ' + file.length + ' bytes');
  ok(r.anonymousDenied, 'an unauthenticated download is refused (' + r.anonymousStatus + ')');
  ok(r.keyDownloadSame, 'download with the key returns the identical bytes (sha256 match)');
  ok(r.signedDownloadSame, 'the signed link returns the identical bytes without a key');
  ok(r.same, 'full round trip is byte-for-byte identical');
  const leak = await off.anonymousDenied(c, r.path);
  ok(leak.denied, 'the object is gone after cleanup (still not public)');

  const real = off.cfg();
  if (real.configured) {
    const rr = await off.roundTrip(real, dummy(1), 'proof/real-' + Date.now() + '.bin');
    ok(rr.same && rr.anonymousDenied, 'real Supabase round trip is private and identical');
  } else {
    console.log('SKIP real Supabase round trip (SUPABASE_URL / SUPABASE_SERVICE_KEY not set)');
  }
} finally {
  server.close();
}
console.log(failed ? 'FAILED ' + failed : 'all offsite backup checks passed');
process.exit(failed ? 1 : 0);
