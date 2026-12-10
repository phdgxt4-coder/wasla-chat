'use strict';
// Photo uploads: only real JPEG, PNG, GIF or WEBP files, checked by their first bytes (not by the
// file name or the browser's type). Files are saved under random names, so user names never reach the disk.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 5 * 1024 * 1024;
const NAME_RE = /^[a-f0-9]{32}\.(jpg|png|gif|webp)$/;
const MIME = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };

// Returns the extension for a known image signature, or null for anything else (video, SVG, HTML, ...).
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  const head = buf.slice(0, 6).toString('latin1');
  if (head === 'GIF87a' || head === 'GIF89a') return 'gif';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

// Saves an image buffer into dir. Returns { name, ext } or throws a { code } error.
function saveImage(dir, buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw Object.assign(new Error('empty'), { code: 'empty_file' });
  if (buf.length > MAX_BYTES) throw Object.assign(new Error('big'), { code: 'too_large' });
  const ext = sniffImage(buf);
  if (!ext) throw Object.assign(new Error('type'), { code: 'not_image' });
  fs.mkdirSync(dir, { recursive: true });
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(dir, name), buf, { flag: 'wx', mode: 0o640 });
  // النسخ المصغّرة بتتعمل في الخلفية: الرفع مابيستنهاش، ولو فشلت الأصل بيفضل شغال.
  try { require('./image-variants').queue(dir, name); } catch (e) { /* مفيش نسخ، مفيش مشكلة */ }
  return { name, ext };
}

function filePath(dir, name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) return null;
  return path.join(dir, name);
}

// مقاس الصورة من الهيدر نفسه (من غير أي مكتبة): عشان الويب يحجز مساحة الصورة قبل ما تنزل.
// بيرجع { w, h } أو null لو المقاس مش مقروء.
function imageSize(buf, ext) {
  try {
    let size = null;
    if (ext === 'png') {
      if (buf.length < 24) return null;
      size = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    } else if (ext === 'gif') {
      if (buf.length < 10) return null;
      size = { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
    } else if (ext === 'webp') {
      if (buf.length < 30) return null;
      const fmt = buf.slice(12, 16).toString('latin1');
      if (fmt === 'VP8X') size = { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
      else if (fmt === 'VP8L') { const b = buf.readUInt32LE(21); size = { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
      else if (fmt === 'VP8 ') size = { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    } else if (ext === 'jpg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        const len = buf.readUInt16BE(i + 2);
        if (len < 2) return null;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          size = { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
          break;
        }
        i += 2 + len;
      }
    }
    if (!size) return null;
    const w = Math.round(size.w), h = Math.round(size.h);
    if (!(w > 0 && h > 0 && w < 20000 && h < 20000)) return null;
    return { w: w, h: h };
  } catch (_) { return null; }
}

module.exports = { MAX_BYTES, MIME, sniffImage, saveImage, imageSize, filePath, NAME_RE };
