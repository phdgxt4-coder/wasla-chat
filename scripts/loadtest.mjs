#!/usr/bin/env node
// اختبار حمل معزول: بيشغّل نسخة محلية من server.js بقاعدة مؤقتة في /tmp/wasla-load-*،
// عمره ما بيكلم الإنتاج. بيفتح سوكت لكل مستخدم ويبعت رسايل بين أزواج ويقيس الوقت والضياع والتكرار.
// التشغيل: node scripts/loadtest.mjs [50,200,500,1000] [رسايل لكل مرسل=5]
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from '../test/greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LEVELS = (process.argv[2] || '50,200,500,1000').split(',').map(Number);
const PER = Number(process.argv[3] || 5);
const MAX = Math.max(...LEVELS);
const PORT = 45000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-load-'));
const PASS = 'Load-test-pass-2026';
let server;

const ipFor = (i) => `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${(i & 255) || 1}`;
async function call(method, path, body, { cookie, ip } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  if (ip) headers['X-Real-IP'] = ip;
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch {}
  return { status: r.status, data, cookie: (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)?.[0] };
}
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]); };
async function pool(n, conc, fn) { let i = 0; await Promise.all(Array.from({ length: conc }, async () => { while (i < n) { const k = i++; await fn(k); } })); }

function start() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', NODE_ENV: 'production', NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', c => { out += c; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', c => { out += c; });
    server.once('exit', code => { if (code) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('startup timeout')), 20000).unref();
  });
}

const users = [];
async function setup() {
  const t0 = Date.now();
  await pool(MAX, 8, async (i) => {
    const r = await call('POST', '/api/signup', { username: `load_${i}`, name: `حمل ${i}`, password: PASS }, { ip: ipFor(i) });
    if (r.status !== 201) throw new Error(`signup ${i}: ${r.status} ${JSON.stringify(r.data)}`);
    users[i] = { name: `load_${i}`, cookie: r.cookie };
  });
  completeTestGreetings(DATA_DIR);
  await pool(MAX, 16, async (i) => { const peer = i ^ 1; if (peer < MAX) await call('POST', '/api/contacts', { username: `load_${peer}` }, { cookie: users[i].cookie }); });
  return Date.now() - t0;
}

function openWs(u) {
  return new Promise((resolve, reject) => {
    const t = Date.now();
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { Cookie: u.cookie } });
    const c = { ws, got: new Map(), acks: new Map(), errors: [] };
    ws.on('message', (raw) => {
      const ev = JSON.parse(raw.toString());
      if (ev.type === 'hello') { c.connectMs = Date.now() - t; resolve(c); }
      else if (ev.type === 'ack' && ev.cid) c.acks.set(ev.cid, Date.now());
      else if (ev.type === 'message' && ev.msg) { const k = ev.msg.text; c.got.set(k, (c.got.get(k) || 0) + 1); if (!c.firstAt) c.firstAt = new Map(); if (!c.firstAt.has(k)) c.firstAt.set(k, Date.now()); }
      else if (ev.type === 'error' || ev.type === 'rate_limited') c.errors.push(ev.code || ev.type);
    });
    ws.on('error', reject);
    setTimeout(() => reject(new Error('ws timeout')), 30000).unref();
  });
}

async function level(n) {
  const conns = [];
  const ct0 = Date.now();
  await pool(n, 50, async (i) => { conns[i] = await openWs(users[i]); });
  const connectAll = Date.now() - ct0;
  const sent = new Map();
  const s0 = Date.now();
  // كل مستخدم زوجي بيبعت PER رسايل لزميله، بفاصل 200ms (زي حد بيكتب بسرعة)
  for (let m = 0; m < PER; m++) {
    for (let i = 0; i < n; i += 2) {
      if (i + 1 >= n) break;
      const text = Buffer.from(`L${n}-${i}-${m}`).toString('base64');
      const cid = `c-${n}-${i}-${m}`;
      sent.set(cid, { at: Date.now(), from: i, to: i + 1, text });
      conns[i].ws.send(JSON.stringify({ type: 'message', to: users[i + 1].name, text, cid, enc: 1 }));
    }
    await new Promise(r => setTimeout(r, 200));
  }
  // استنى لحد ما كله يوصل أو 30 ثانية
  const deadline = Date.now() + 30000;
  const delivered = () => [...sent.values()].filter(s => conns[s.to].got.has(s.text)).length;
  while (Date.now() < deadline && delivered() < sent.size) await new Promise(r => setTimeout(r, 100));
  const ackMs = [], delMs = [];
  let dup = 0, lost = 0, noAck = 0, outOfOrder = 0;
  for (const [cid, s] of sent) {
    const a = conns[s.from].acks.get(cid); if (a) ackMs.push(a - s.at); else noAck++;
    const c = conns[s.to].got.get(s.text) || 0; if (!c) lost++; if (c > 1) dup++;
    const f = conns[s.to].firstAt && conns[s.to].firstAt.get(s.text); if (f) delMs.push(f - s.at);
  }
  // الترتيب: لكل زوج، أوقات الوصول لازم تبقى بنفس ترتيب الإرسال
  for (let i = 0; i + 1 < n; i += 2) {
    let prev = 0;
    for (let m = 0; m < PER; m++) { const t = Buffer.from(`L${n}-${i}-${m}`).toString('base64'); const f = conns[i + 1].firstAt && conns[i + 1].firstAt.get(t); if (f && f < prev) outOfOrder++; if (f) prev = f; }
  }
  // طلبات HTTP وقت الحمل: 100 طلب لقايمة المحادثات بالتوازي
  const http = [];
  await pool(100, 25, async (k) => { const t = Date.now(); const r = await call('GET', '/api/contacts', undefined, { cookie: users[k % n].cookie }); if (r.status === 200) http.push(Date.now() - t); });
  const hz = await call('GET', '/healthz');
  const errs = conns.flatMap(c => c.errors);
  for (const c of conns) c.ws.close();
  await new Promise(r => setTimeout(r, 1500));
  return {
    users: n, connectAllMs: connectAll, connectP95: pct(conns.map(c => c.connectMs), .95),
    messages: sent.size, sendWindowMs: PER * 200, delivered: sent.size - lost, lost, duplicated: dup, noAck, outOfOrder,
    ackP50: pct(ackMs, .5), ackP95: pct(ackMs, .95), ackMax: pct(ackMs, 1), deliverP50: pct(delMs, .5), deliverP95: pct(delMs, .95),
    httpOk: http.length, httpP50: pct(http, .5), httpP95: pct(http, .95),
    rssMB: hz.data && hz.data.mem && hz.data.mem.rssMB, wsErrors: errs.length ? [...new Set(errs)] : [],
    sentAt: s0,
  };
}

try {
  await start();
  const setupMs = await setup();
  console.log(JSON.stringify({ setup: { users: MAX, ms: setupMs } }));
  for (const n of LEVELS) { const r = await level(n); delete r.sentAt; console.log(JSON.stringify(r)); }
} catch (e) {
  console.error('loadtest failed:', e && e.message);
  process.exitCode = 1;
} finally {
  if (server) server.kill();
  rmSync(DATA_DIR, { recursive: true, force: true });
}
