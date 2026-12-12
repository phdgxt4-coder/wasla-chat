// /healthz لازم يقول الذاكرة والبروسيسور: الأرقام دي هي اللي بتحدد تكلفة Railway.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const srv = readFileSync(join(ROOT, 'server.js'), 'utf8');
assert.match(srv, /function procState\(\)/, 'there is a process snapshot helper');
assert.match(srv, /rssMB: Math\.round\(m\.rss \/ 1048576\)/, 'RSS is reported in MB');
assert.match(srv, /peakRssMB/, 'the peak RSS since boot is kept');
assert.match(srv, /cpuPct:/, 'average CPU since boot is reported');
assert.match(srv, /ok: true, build: BUILD, mem: procState\(\)/, '/healthz returns it');
// حالة الإيميل لازم تبان من برّه: mode + usable + آخر محاولة، عشان المراقبة تعرف إن التسجيل هيقع قبل ما يقع.
assert.match(srv, /mailState = \{ mode: mail\.mode\(\), usable: mailUsable\(\), lastOk:/, '/healthz reports whether mail is usable');
assert.match(srv, /تحذير: إرسال الإيميل مش مضبوط/, 'the server warns at startup when mail is not usable');
console.log('PASS healthz memory checks');
// الإبقاء صاحي: طلب خارجي صغير كل ٣ دقايق، ومستحيل يوقف العملية.
assert.match(srv, /const KEEPALIVE_MS = Math\.max\(60000, Number\(process\.env\.KEEPALIVE_SECONDS \|\| 180\) \* 1000\)/, 'the keepalive runs every 3 minutes by default');
assert.match(srv, /function keepaliveOnce\(\)/, 'there is a single keepalive attempt helper');
assert.match(srv, /https\.get\(url, \{ timeout: 8000/, 'the keepalive request has a timeout');
assert.match(srv, /req\.on\('error', \(e\) => finish\(e\)\)/, 'a failed keepalive is recorded, not thrown');
assert.match(srv, /if \(keepaliveTimer\.unref\) keepaliveTimer\.unref\(\);/, 'the timer never holds the process open');
assert.match(srv, /RAILWAY_PUBLIC_DOMAIN/, 'it calls the public domain, not loopback, so it counts as outbound traffic');
assert.match(srv, /keepalive: \{ everySec:/, '/healthz reports the keepalive state');
console.log('PASS keepalive checks');
