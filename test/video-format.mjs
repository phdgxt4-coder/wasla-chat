import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { sniffVideo, filenameFor } = require('../src/video-format');

function ftyp(major, compatible = []) {
  const brands = [major, ...compatible];
  const payload = Buffer.concat([
    Buffer.from(brands[0], 'latin1'), Buffer.alloc(4),
    ...brands.slice(1).map(brand => Buffer.from(brand, 'latin1')),
  ]);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + payload.length, 0);
  head.write('ftyp', 4, 'latin1');
  return Buffer.concat([head, payload, Buffer.alloc(32)]);
}

const mp4 = ftyp('isom', ['mp42']);
assert.equal(sniffVideo(mp4), 'video/mp4');
assert.equal(filenameFor(sniffVideo(mp4)), 'video.mp4');
console.log('PASS detects ISO-BMFF/MP4 regardless of request MIME');

const mov = ftyp('qt  ');
assert.equal(sniffVideo(mov), 'video/quicktime');
assert.equal(filenameFor(sniffVideo(mov)), 'video.mov');
console.log('PASS detects QuickTime and selects MOV filename');

const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from([0x42, 0x82, 0x84]), Buffer.from('webm'), Buffer.alloc(20)]);
assert.equal(sniffVideo(webm), 'video/webm');
assert.equal(filenameFor(sniffVideo(webm)), 'video.webm');
console.log('PASS detects EBML WebM');

const matroska = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from([0x42, 0x82, 0x88]), Buffer.from('matroska'), Buffer.alloc(20)]);
assert.equal(sniffVideo(matroska), null);
assert.equal(sniffVideo(Buffer.from('<html><video>')), null);
assert.equal(sniffVideo(ftyp('xxxx')), null);
assert.equal(sniffVideo(Buffer.from('short')), null);
console.log('PASS rejects arbitrary bytes, unsupported EBML and unknown brands');

const badSize = Buffer.from(ftyp('isom'));
badSize.writeUInt32BE(badSize.length + 10, 0);
assert.equal(sniffVideo(badSize), null);
console.log('PASS rejects malformed/truncated ftyp boxes');
