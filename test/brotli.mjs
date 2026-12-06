// Brotli: text responses go out brotli-encoded to browsers that accept it,
// byte-identical after decoding, with Vary and a working ETag; everyone else
// keeps the plain body (Railway's edge gzips that path for them).
// Run: npm test
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import zlib from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 49000 + Math.floor(Math.random() * 1000);
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-br-'));
let failures = 0;
let server = null;

function ok(name, cond, extra) {
  if (cond) console.log('PASS ' + name);
  else { failures++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

function get(path, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function startServer() {
  server = spawn(process.execPath, [join(ROOT, 'server.js')], {
    cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR, NODE_ENV: 'test' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  server.stdout.on('data', (d) => { out += d; });
  server.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 100; i++) {
    try { if ((await get('/healthz')).status === 200) return; } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('server did not start: ' + out.slice(-400));
}

try {
  await startServer();

  const brHtml = await get('/', { 'accept-encoding': 'gzip, deflate, br' });
  ok('html is brotli', brHtml.headers['content-encoding'] === 'br', brHtml.headers['content-encoding']);
  ok('html varies on accept-encoding', /accept-encoding/i.test(brHtml.headers.vary || ''), brHtml.headers.vary);
  ok('html has etag', !!brHtml.headers.etag);
  const plainHtml = await get('/', { 'accept-encoding': 'identity' });
  ok('html without br is plain', !plainHtml.headers['content-encoding'], plainHtml.headers['content-encoding']);
  ok('html decodes to the plain body', zlib.brotliDecompressSync(brHtml.body).equals(plainHtml.body),
    zlib.brotliDecompressSync(brHtml.body).length + ' vs ' + plainHtml.body.length);
  ok('html is lighter', brHtml.body.length < plainHtml.body.length, brHtml.body.length + ' vs ' + plainHtml.body.length);

  const brJs = await get('/app.js', { 'accept-encoding': 'br' });
  const file = readFileSync(join(ROOT, 'public/app.js'));
  ok('app.js is brotli', brJs.headers['content-encoding'] === 'br', brJs.headers['content-encoding']);
  ok('app.js decodes to the file', zlib.brotliDecompressSync(brJs.body).equals(file));
  ok('app.js stays revalidated', /no-cache/.test(brJs.headers['cache-control'] || ''), brJs.headers['cache-control']);
  ok('app.js is lighter', brJs.body.length < file.length, brJs.body.length + ' vs ' + file.length);

  const sw = await get('/sw.js', { 'accept-encoding': 'br' });
  ok('sw.js stays revalidated', /no-cache/.test(sw.headers['cache-control'] || ''), sw.headers['cache-control']);
  ok('sw.js keeps its scope header', sw.headers['service-worker-allowed'] === '/', sw.headers['service-worker-allowed']);

  const cond = await get('/app.js', { 'accept-encoding': 'br', 'if-none-match': brJs.headers.etag });
  ok('etag revalidation answers 304', cond.status === 304, String(cond.status));

  const bin = await get('/intro/loop.min.webp', { 'accept-encoding': 'br' });
  ok('images are not brotli-encoded', bin.headers['content-encoding'] !== 'br', bin.headers['content-encoding']);
  ok('images keep their own vary', /accept/i.test(bin.headers.vary || '') && !/accept-encoding/i.test(bin.headers.vary || ''), bin.headers.vary);
} catch (e) {
  failures++;
  console.log('FAIL ' + (e && e.message));
} finally {
  if (server) server.kill();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}
console.log(failures ? failures + ' FAIL' : 'ALL PASS');
process.exit(failures ? 1 : 0);
