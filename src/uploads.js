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
  return { name, ext };
}

function filePath(dir, name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) return null;
  return path.join(dir, name);
}

module.exports = { MAX_BYTES, MIME, sniffImage, saveImage, filePath, NAME_RE };
