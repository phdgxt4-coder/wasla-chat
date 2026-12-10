#!/usr/bin/env node
// Proves the app's key blob opens with the SHIPPED web client code (public/keywrap.js from the repo),
// not with a re-implementation. Usage: node tools/check-repo-keywrap.mjs <repoDir> <workdir>
import { webcrypto as wc } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const repoDir = process.argv[2];
const workdir = process.argv[3];
const subtle = wc.subtle;

const read = (f) => {
  const map = {};
  for (const line of fs.readFileSync(path.join(workdir, f), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const i = line.indexOf('\t');
    if (i > 0) map[line.slice(0, i)] = line.slice(i + 1);
  }
  return map;
};

const src = fs.readFileSync(path.join(repoDir, 'public/keywrap.js'), 'utf8');
const sandbox = { crypto: wc, TextEncoder, btoa, atob, console };
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox);
const WaslaWrap = sandbox.WaslaWrap;
if (!WaslaWrap) throw new Error('keywrap.js did not define WaslaWrap');

const k = read('kotlin-out.txt');
const wrapped = JSON.parse(k.charlie_wrapped);
const pkcs8 = await WaslaWrap.unwrapBytes(k.kotlin_password, wrapped);
const priv = await subtle.importKey('pkcs8', pkcs8, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
const bobPub = JSON.parse(read('node-vectors.txt').bob_pub_jwk);
const bobKey = await subtle.importKey('jwk', bobPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
const bits = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: bobKey }, priv, 256));
const hex = Buffer.from(bits).toString('hex');
const ok = hex === k.charlie_shared_hex;
console.log((ok ? 'PASS ' : 'FAIL ') + 'repo public/keywrap.js opens the app key blob (it=' + wrapped.it + ', ' + pkcs8.length + ' byte PKCS#8)');
if (!ok) { console.log('  got ' + hex.slice(0, 16) + ' expected ' + k.charlie_shared_hex.slice(0, 16)); process.exit(1); }
console.log('---- SHIPPED WEB CODE OPENS THE APP KEY');
