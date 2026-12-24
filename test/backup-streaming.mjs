#!/usr/bin/env node
'use strict';

import { createRequire } from 'node:module';

// Exercises the same disk-to-HTTP streaming helper with an archive larger than
// the service's former 200+ MiB in-memory upload buffer.
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { uploadDiskStream, UPLOAD_STREAM_HIGH_WATER_MARK } = require('../src/backup');

async function hashFile(file) {
  const hash = crypto.createHash('sha256');
  for await (const block of fs.createReadStream(file, { highWaterMark: UPLOAD_STREAM_HIGH_WATER_MARK })) hash.update(block);
  return hash.digest('hex');
}

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wasla-stream-upload-'));
  const archive = path.join(temp, 'large-uploads.tar.gz');
  const size = 214_553_011;
  const fd = fs.openSync(archive, 'w');
  fs.ftruncateSync(fd, size);
  fs.closeSync(fd);
  const expectedSha256 = await hashFile(archive);

  let receivedBytes = 0;
  let maxNetworkChunk = 0;
  const baselineMemory = process.memoryUsage();
  let peakRss = baselineMemory.rss;
  let peakExternal = baselineMemory.external;
  const sampleRss = () => {
    const memory = process.memoryUsage();
    peakRss = Math.max(peakRss, memory.rss);
    peakExternal = Math.max(peakExternal, memory.external);
  };
  const server = http.createServer((req, res) => {
    const hash = crypto.createHash('sha256');
    assert.equal(req.method, 'POST');
    assert.equal(req.headers.authorization, 'Bearer test-token');
    assert.equal(Number(req.headers['content-length']), size);
    req.on('data', chunk => {
      sampleRss();
      maxNetworkChunk = Math.max(maxNetworkChunk, chunk.length);
      receivedBytes += chunk.length;
      hash.update(chunk);
    });
    req.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ bytes: receivedBytes, sha256: hash.digest('hex') }));
    });
  });

  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    sampleRss();
    const response = await uploadDiskStream(`http://127.0.0.1:${server.address().port}/upload`, 'test-token', archive);
    assert.equal(response.status, 200);
    const uploaded = await response.json();
    sampleRss();
    assert.equal(uploaded.bytes, size);
    assert.equal(uploaded.sha256, expectedSha256, 'streamed upload bytes and hash must match the source archive');
    console.log(JSON.stringify({
      archiveBytes: size,
      expectedSha256,
      uploadStreamHighWaterMarkBytes: UPLOAD_STREAM_HIGH_WATER_MARK,
      maxNetworkChunkBytes: maxNetworkChunk,
      rssBaselineMiB: Math.round(baselineMemory.rss / 1048576),
      processRssPeakMiB: Math.round(peakRss / 1048576),
      externalPeakMiB: Math.round(peakExternal / 1048576),
    }));
    assert.ok(maxNetworkChunk <= UPLOAD_STREAM_HIGH_WATER_MARK,
      `network chunk ${maxNetworkChunk} exceeded ${UPLOAD_STREAM_HIGH_WATER_MARK}`);
    assert.ok(peakRss < 300 * 1024 * 1024,
      `upload process RSS peak ${(peakRss / 1048576).toFixed(1)} MiB exceeded 300 MiB`);
    console.log(JSON.stringify({
      ok: true,
      archiveBytes: size,
      sha256: uploaded.sha256,
      uploadStreamHighWaterMarkBytes: UPLOAD_STREAM_HIGH_WATER_MARK,
      maxNetworkChunkBytes: maxNetworkChunk,
      processRssPeakMiB: Math.round(peakRss / 1048576),
    }));
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
