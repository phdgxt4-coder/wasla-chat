'use strict';
// توقيع إعدادات التطبيق (remote config): المفتاح الخاص بيفضل على السيرفر (الفوليوم) ومابيتكتبش في git،
// والمفتاح العام بيتحط في الـAPK وقت البناء. أي تعديل في ملف الإعدادات من غير توقيع صح بيترفض على الموبايل.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function keyPath(dataDir) { return path.join(dataDir, 'config-signing.pem'); }

// المفتاح بيتعمل مرة واحدة أول تشغيل ويفضل على الفوليوم؛ لو الفوليوم اتمسح بيتعمل مفتاح جديد
// ولازم ساعتها نسخة جديدة من الـAPK، عشان كده بنطبع المفتاح العام في اللوج وفي /api/config/pubkey.
function loadOrCreate(dataDir) {
  const file = keyPath(dataDir);
  let priv = null;
  try { priv = crypto.createPrivateKey(fs.readFileSync(file)); } catch (e) { priv = null; }
  if (!priv) {
    const pair = crypto.generateKeyPairSync('ed25519');
    priv = pair.privateKey;
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file, priv.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    } catch (e) { /* read-only disk: keep the key in memory for this process only */ }
  }
  const pubRaw = crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' });
  return {
    privateKey: priv,
    // المفتاح العام بصيغة SPKI DER base64 — دي الحاجة الوحيدة اللي بتتحط في الـAPK.
    publicKey: pubRaw.toString('base64'),
    keyId: crypto.createHash('sha256').update(pubRaw).digest('hex').slice(0, 16),
  };
}

// ترتيب ثابت للمفاتيح، وإلا التوقيع بيتغير من غير ما المحتوى يتغير.
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function sign(payload, keys) {
  return crypto.sign(null, Buffer.from(canonical(payload), 'utf8'), keys.privateKey).toString('base64');
}

function verify(payload, sigB64, publicKeyB64) {
  try {
    const pub = crypto.createPublicKey({ key: Buffer.from(publicKeyB64, 'base64'), format: 'der', type: 'spki' });
    return crypto.verify(null, Buffer.from(canonical(payload), 'utf8'), pub, Buffer.from(sigB64, 'base64'));
  } catch (e) { return false; }
}

module.exports = { loadOrCreate, canonical, sign, verify, keyPath };
