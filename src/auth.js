'use strict';
// Password hashing (scrypt from node:crypto, no native install), session tokens and login rate limiting.
const crypto = require('crypto');

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function scrypt(password, salt, opts) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, opts.keylen, { N: opts.N, r: opts.r, p: opts.p, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, SCRYPT);
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  try {
    const [alg, N, r, p, saltB64, keyB64] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(keyB64, 'base64');
    const key = await scrypt(password, Buffer.from(saltB64, 'base64'), { N: Number(N), r: Number(r), p: Number(p), keylen: expected.length });
    return key.length === expected.length && crypto.timingSafeEqual(key, expected);
  } catch (e) {
    return false;
  }
}

// Session tokens: random value goes to the browser cookie, only its SHA-256 is stored.
function newToken() { return crypto.randomBytes(32).toString('base64url'); }
function tokenHash(token) { return crypto.createHash('sha256').update(String(token)).digest('hex'); }

// Fixed-window failure counter. Used for login (per username and per IP) and signup (per IP).
function makeLimiter({ limit, windowMs }) {
  const buckets = new Map();
  return {
    blocked(key) {
      const b = buckets.get(key);
      if (!b) return false;
      if (Date.now() >= b.resetAt) { buckets.delete(key); return false; }
      return b.count >= limit;
    },
    // hit(key, n): n وحدات في المرة الواحدة (بايتات مثلًا). الافتراضي وحدة واحدة زي الأول،
    // فكل الاستخدامات القديمة مابتتغيرش.
    hit(key, n) {
      const now = Date.now();
      let b = buckets.get(key);
      if (!b || now >= b.resetAt) { b = { count: 0, resetAt: now + windowMs }; buckets.set(key, b); }
      const step = Number(n);
      b.count += step > 0 ? step : 1;
      if (buckets.size > 5000) for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
    },
    reset(key) { buckets.delete(key); },
    count(key) { const b = buckets.get(key); return b && Date.now() < b.resetAt ? b.count : 0; },
    retryAfterSec(key) { const b = buckets.get(key); return b ? Math.max(1, Math.ceil((b.resetAt - Date.now()) / 1000)) : 0; },
  };
}

module.exports = { hashPassword, verifyPassword, newToken, tokenHash, makeLimiter };
