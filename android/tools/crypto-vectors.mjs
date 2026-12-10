#!/usr/bin/env node
// Crypto conformance vectors for the Wasla native app.
// gen    : writes node-vectors.txt from Node's WebCrypto (the same API the web client uses in the browser).
// verify : reads kotlin-out.txt and proves the Kotlin side wrote boxes, wraps and blobs this side can open.
//
// Usage: node tools/crypto-vectors.mjs gen|verify <workdir>
import { webcrypto as wc, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const subtle = wc.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const ITER = 600000;
const PASSWORD = 'كلمةسر-123';           // non-ASCII on purpose: the JCE must encode the password as UTF-8
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const hex = (u8) => Buffer.from(u8).toString('hex');
const sha = (u8) => createHash('sha256').update(Buffer.from(u8)).digest('hex');
const b64url = (u8) => Buffer.from(u8).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function jwkOf(pub) {
  const j = pub;
  return { kty: j.kty, crv: j.crv, x: j.x, y: j.y };
}
async function wrapKey(password, salt, iterations = ITER) {
  const base = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function wrapPrivate(password, pkcs8) {
  const salt = wc.getRandomValues(new Uint8Array(16));
  const iv = wc.getRandomValues(new Uint8Array(12));
  const wk = await wrapKey(password, salt);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, wk, pkcs8));
  return { v: 1, it: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}
async function seal(key, obj) {
  const iv = wc.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj))));
  return b64(new Uint8Array([...iv, ...ct]));
}
async function openBox(key, box) {
  const raw = unb64(box);
  const pt = await subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
  return JSON.parse(dec.decode(pt));
}

const workdir = process.argv[3] || '.';
const mode = process.argv[2] || 'gen';

if (mode === 'gen') {
  const alice = await subtle.generateKey(ECDH, true, ['deriveKey', 'deriveBits']);
  const bob = await subtle.generateKey(ECDH, true, ['deriveKey', 'deriveBits']);
  const alicePkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', alice.privateKey));
  const bobPkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', bob.privateKey));
  const alicePub = jwkOf(await subtle.exportKey('jwk', alice.publicKey));
  const bobPub = jwkOf(await subtle.exportKey('jwk', bob.publicKey));

  const bits = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: bob.publicKey }, alice.privateKey, 256));
  const aliceKey = await subtle.deriveKey({ name: 'ECDH', public: bob.publicKey }, alice.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  const dmPlain = { t: 'السلام عليكم ١٢٣' };
  const dmSealed = await seal(aliceKey, dmPlain);

  const blobKey = wc.getRandomValues(new Uint8Array(32));
  const blobPlain = wc.getRandomValues(new Uint8Array(4096));
  const bIv = wc.getRandomValues(new Uint8Array(12));
  const blobKeyObj = await subtle.importKey('raw', blobKey, { name: 'AES-GCM' }, false, ['encrypt']);
  const blobCt = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: bIv }, blobKeyObj, blobPlain));

  const groupKey = wc.getRandomValues(new Uint8Array(32));
  const groupWrap = b64(enc.encode(JSON.stringify({ by: 'alice', c: await seal(aliceKey, { k: b64(groupKey) }) })));

  const lines = [
    ['password', PASSWORD],
    ['alice_pub_jwk', JSON.stringify(alicePub)],
    ['alice_wrapped', JSON.stringify(await wrapPrivate(PASSWORD, alicePkcs8))],
    ['bob_pub_jwk', JSON.stringify(bobPub)],
    ['shared_ab_hex', hex(bits)],
    ['dm_sealed_for_bob', dmSealed],
    ['dm_plain', dmPlain.t],
    ['blob_ct', b64(new Uint8Array([...bIv, ...blobCt]))],
    ['blob_key_b64', b64(blobKey)],
    ['blob_plain_sha256', sha(blobPlain)],
    ['group_key_b64', b64(groupKey)],
    ['group_wrap_for_bob', groupWrap],
  ];
  fs.mkdirSync(workdir, { recursive: true });
  fs.writeFileSync(path.join(workdir, 'node-vectors.txt'), lines.map(([k, v]) => k + '\t' + v).join('\n') + '\n');
  // bob's private key stays on this side only, so verify can act as bob.
  fs.writeFileSync(path.join(workdir, 'bob-private.txt'), b64(bobPkcs8) + '\n');
  console.log('gen ok: ' + lines.length + ' vectors, password is non-ASCII, ' + ITER + ' pbkdf2 iterations');
  process.exit(0);
}

// ---- verify ----
const read = (f) => {
  const map = {};
  for (const line of fs.readFileSync(path.join(workdir, f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf('\t');
    if (i > 0) map[line.slice(0, i)] = line.slice(i + 1);
  }
  return map;
};
const k = read('kotlin-out.txt');
const bobPriv = await subtle.importKey('pkcs8', unb64(fs.readFileSync(path.join(workdir, 'bob-private.txt'), 'utf8').trim()), ECDH, false, ['deriveKey', 'deriveBits']);
const charliePub = await subtle.importKey('jwk', JSON.parse(k.charlie_pub_jwk), ECDH, false, []);
const charlieBob = await subtle.deriveKey({ name: 'ECDH', public: charliePub }, bobPriv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

let fail = 0;
const check = (name, ok, detail = '') => {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : ''));
  if (!ok) fail++;
};

// 1. A key the app wrapped must unwrap here with the app's password.
let unwrapped = null;
try {
  const w = JSON.parse(k.charlie_wrapped);
  const base = await subtle.importKey('raw', enc.encode(k.kotlin_password), 'PBKDF2', false, ['deriveKey']);
  const wk = await subtle.deriveKey({ name: 'PBKDF2', salt: unb64(w.salt), iterations: w.it, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pkcs8 = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) }, wk, unb64(w.ct)));
  const priv = await subtle.importKey('pkcs8', pkcs8, ECDH, false, ['deriveBits']);
  const bits = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: charliePub }, priv, 256));
  unwrapped = bits;
  check('app key blob unwraps here (it=' + w.it + ', non-ASCII password)', bits.length === 32, 'shared secret ' + bits.length + ' bytes');
} catch (e) {
  check('app key blob unwraps here', false, String(e && e.message).slice(0, 80));
}

// 2. A DM the app sealed opens here.
try {
  const got = await openBox(charlieBob, k.dm_sealed_by_kotlin);
  check('app sealed DM opens here', got.t === k.dm_plain_by_kotlin, JSON.stringify(got.t).slice(0, 40));
} catch (e) {
  check('app sealed DM opens here', false, String(e && e.message).slice(0, 80));
}

// 3. A group key the app wrapped for a member unwraps here.
try {
  const wrap = JSON.parse(Buffer.from(k.group_wrap_by_kotlin, 'base64').toString('utf8'));
  const inner = await openBox(charlieBob, wrap.c);
  check('app group key wrap unwraps here', wrap.by === 'charlie' && inner.k === k.group_key_by_kotlin, 'by=' + wrap.by);
} catch (e) {
  check('app group key wrap unwraps here', false, String(e && e.message).slice(0, 80));
}

// 4. A blob the app encrypted opens here with the key it sent.
try {
  const raw = unb64(k.blob_ct_by_kotlin);
  const keyObj = await subtle.importKey('raw', unb64(k.blob_key_by_kotlin), { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, keyObj, raw.slice(12)));
  check('app encrypted blob opens here', sha(plain) === k.blob_sha_by_kotlin, plain.length + ' bytes');
} catch (e) {
  check('app encrypted blob opens here', false, String(e && e.message).slice(0, 80));
}

// 5. The ECDH secret the app computed equals the one this side computed for the same pair.
try {
  const nodeBits = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: charliePub }, bobPriv, 256));
  check('app ECDH secret is byte-identical to WebCrypto', hex(nodeBits) === k.charlie_shared_hex, hex(nodeBits).slice(0, 16) + '...');
} catch (e) {
  check('app ECDH secret is byte-identical to WebCrypto', false, String(e && e.message).slice(0, 80));
}

console.log(fail === 0 ? '---- ALL KOTLIN->NODE CHECKS PASSED' : '---- ' + fail + ' FAILED');
process.exit(fail === 0 ? 0 : 1);
