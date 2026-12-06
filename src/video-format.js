'use strict';

const WEBM_MAGIC = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const WEBM_DOCTYPE = Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]);

function isMp4Brand(brand) {
  return brand === 'M4V ' || brand === 'M4VH' || brand === 'M4VP' || brand === 'avc1' ||
    brand === 'dash' || brand === 'F4V ' || brand === 'MSNV' ||
    /^(?:iso|mp4|3gp|3g2)/.test(brand);
}

// Return a MIME type only when the bytes contain a recognized container signature.
// This is a signature check, not a full codec/media parser.
function sniffVideo(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;

  if (buf.subarray(0, 4).equals(WEBM_MAGIC)) {
    const head = buf.subarray(0, Math.min(buf.length, 512));
    return head.indexOf(WEBM_DOCTYPE) >= 0 ? 'video/webm' : null;
  }

  if (buf.toString('latin1', 4, 8) !== 'ftyp') return null;
  const boxSize = buf.readUInt32BE(0);
  if (boxSize < 16 || boxSize > buf.length || (boxSize - 16) % 4 !== 0) return null;

  let quickTime = false;
  for (let i = 8; i + 4 <= boxSize; i += 4) {
    if (i === 12) continue; // ftyp minor_version is not a brand.
    const brand = buf.toString('latin1', i, i + 4);
    if (brand === 'qt  ') quickTime = true;
    else if (isMp4Brand(brand)) return 'video/mp4';
  }
  return quickTime ? 'video/quicktime' : null;
}

function filenameFor(mime) {
  if (mime === 'video/webm') return 'video.webm';
  if (mime === 'video/quicktime') return 'video.mov';
  if (mime === 'video/mp4') return 'video.mp4';
  return null;
}

module.exports = { sniffVideo, filenameFor };
