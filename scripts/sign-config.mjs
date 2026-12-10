// بيوقّع public/wasla-config.json ويكتب public/wasla-config.sig (base64) جنبه.
// التشغيل: node scripts/sign-config.mjs   (المفتاح الخاص من DATA_DIR، أو من CONFIG_SIGNING_KEY كـbase64 PKCS8)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const signing = require(join(ROOT, 'src', 'config-signing.js'));

const dataDir = process.env.DATA_DIR || join(ROOT, 'data');
const keys = signing.loadOrCreate(dataDir);
const file = join(ROOT, 'public', 'wasla-config.json');
const payload = JSON.parse(readFileSync(file, 'utf8'));
const sig = signing.sign(payload, keys);
writeFileSync(join(ROOT, 'public', 'wasla-config.sig'), sig + '\n');
console.log('signed', file);
console.log('publicKey', keys.publicKey);
console.log('keyId', keys.keyId);
if (!signing.verify(payload, sig, keys.publicKey)) { console.error('verify failed'); process.exit(1); }
