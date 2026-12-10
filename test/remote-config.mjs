// إعدادات التطبيق الموقّعة: توقيع Ed25519، مفتاح عام بس في الـAPK، وأي تعديل بيترفض.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const signing = require(join(ROOT, 'src', 'config-signing.js'));
const srv = readFileSync(join(ROOT, 'server.js'), 'utf8');
const payload = JSON.parse(readFileSync(join(ROOT, 'public', 'wasla-config.json'), 'utf8'));

const keys = signing.loadOrCreate('/tmp/wasla-config-test-' + process.pid);
const sig = signing.sign(payload, keys);
assert.equal(signing.verify(payload, sig, keys.publicKey), true, 'a signed config verifies');
assert.equal(signing.verify({ ...payload, apiBase: 'https://evil.example' }, sig, keys.publicKey), false, 'a changed apiBase fails verification');
assert.equal(signing.verify({ ...payload, apkUrl: 'https://evil.example/x.apk' }, sig, keys.publicKey), false, 'a changed apkUrl fails verification');
assert.equal(signing.verify(payload, sig, keys.publicKey.slice(0, -8) + 'AAAAAAA='), false, 'another key cannot verify it');
assert.equal(signing.canonical({ b: 1, a: 2 }), signing.canonical({ a: 2, b: 1 }), 'key order does not change the signature');
assert.match(srv, /app\.get\('\/api\/config',/, 'the app exposes a signed config');
assert.match(srv, /app\.get\('\/api\/config\/pubkey'/, 'the public key is published');
assert.match(srv, /configSigning\.loadOrCreate\(DATA_DIR\)/, 'the private key lives on the volume, never in the repo');
assert.doesNotMatch(readFileSync(join(ROOT, 'public', 'wasla-config.json'), 'utf8'), /privateKey|secret/i, 'the shipped config carries no secret');
assert.ok(payload.apiBase.startsWith('https://'), 'the base URL is https');
assert.match(srv, /path\.join\(__dirname, 'apk', 'version\.json'\)/, 'minVersionCode is read from the file that actually exists');
console.log('PASS remote config checks');
