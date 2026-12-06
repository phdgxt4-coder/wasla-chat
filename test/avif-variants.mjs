// AVIF variants: every .avif in public/ must sit next to a .webp twin with the
// same pixel size and must actually be lighter, and the server must hand AVIF
// to browsers that accept it while leaving everyone else on WebP.
// Run: npm test
process.env.NO_PROXY = '127.0.0.1,localhost';
process.env.no_proxy = '127.0.0.1,localhost';

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUB = join(ROOT, 'public');
const PORT = 48000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-avif-'));
let failures = 0;
let server = null;

function ok(name, cond, extra) {
  if (cond) console.log('PASS ' + name);
  else { failures++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

function webpSize(buf) {
  const kind = buf.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (kind === 'VP8 ') {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  }
  return null;
}

function avifSize(buf) {
  const at = buf.indexOf(Buffer.from('ispe'));
  if (at < 0) return null;
  return { w: buf.readUInt32BE(at + 8), h: buf.readUInt32BE(at + 12) };
}

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

async function startServer() {
  server = spawn(process.execPath, [join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR, NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  server.stdout.on('data', (d) => { out += d; });
  server.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(BASE + '/healthz'); if (r.ok) return; } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('server did not start: ' + out.slice(-400));
}

try {
  // 1. Every AVIF has a WebP twin of the same size, and is lighter.
  const files = walk(PUB);
  const avifs = files.filter((f) => f.endsWith('.avif'));
  ok('avif variants exist', avifs.length > 0, avifs.length + ' files');
  let saved = 0, before = 0;
  for (const a of avifs) {
    const w = a.replace(/\.avif$/, '.webp');
    const rel = '/' + relative(PUB, a).split(sep).join('/');
    let twin = null;
    try { twin = readFileSync(w); } catch (e) { ok('twin for ' + rel, false, 'no webp twin'); continue; }
    const ab = readFileSync(a);
    const as = avifSize(ab), ws = webpSize(twin);
    ok('same pixels ' + rel, as && ws && as.w === ws.w && as.h === ws.h, JSON.stringify([as, ws]));
    ok('lighter ' + rel, ab.length < twin.length, ab.length + ' vs ' + twin.length);
    saved += twin.length - ab.length; before += twin.length;
  }
  console.log(`AVIF savings on disk: ${before} -> ${before - saved} bytes (-${(100 * saved / before).toFixed(1)}%)`);

  // 2. The server negotiates on Accept and varies on it.
  await startServer();
  const withAvif = await fetch(BASE + '/intro/loop.min.webp', { headers: { accept: 'image/avif,image/webp,*/*' } });
  const avifBody = Buffer.from(await withAvif.arrayBuffer());
  ok('avif content-type', withAvif.headers.get('content-type') === 'image/avif', withAvif.headers.get('content-type'));
  ok('avif varies on accept', /accept/i.test(withAvif.headers.get('vary') || ''), withAvif.headers.get('vary'));
  ok('avif body matches file', avifBody.length === statSync(join(PUB, 'intro/loop.min.avif')).size, String(avifBody.length));

  const noAvif = await fetch(BASE + '/intro/loop.min.webp', { headers: { accept: 'image/webp,*/*' } });
  const webpBody = Buffer.from(await noAvif.arrayBuffer());
  ok('webp content-type without avif', noAvif.headers.get('content-type') === 'image/webp', noAvif.headers.get('content-type'));
  ok('webp body matches file', webpBody.length === statSync(join(PUB, 'intro/loop.min.webp')).size, String(webpBody.length));
  ok('webp still varies on accept', /accept/i.test(noAvif.headers.get('vary') || ''), noAvif.headers.get('vary'));

  const plain = await fetch(BASE + '/intro/emblem.min.webp', { headers: { accept: 'image/avif,image/webp,*/*' } });
  ok('no variant stays webp', plain.headers.get('content-type') === 'image/webp', plain.headers.get('content-type'));

  const html = await fetch(BASE + '/', { headers: { accept: 'image/avif,text/html' } });
  ok('html untouched', (html.headers.get('content-type') || '').startsWith('text/html'), html.headers.get('content-type'));
} catch (e) {
  failures++;
  console.log('FAIL ' + (e && e.message));
} finally {
  if (server) server.kill();
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}
console.log(failures ? failures + ' FAIL' : 'ALL PASS');
process.exit(failures ? 1 : 0);
