'use strict';
// Input rules. The same rules are mirrored in public/app.js for instant feedback; the server is the authority.
const USER_RE = /^[a-z0-9_]{3,20}$/;
const CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function cleanUsername(v) { return typeof v === 'string' ? v.trim().toLowerCase() : ''; }
function validUsername(u) { return USER_RE.test(u); }

function cleanName(v) {
  if (typeof v !== 'string') return '';
  const s = v.replace(CTRL_RE, '').replace(/\s+/g, ' ').trim();
  return [...s].length >= 2 && [...s].length <= 30 ? s : '';
}

// At least 8 characters, with letters and digits.
function validPassword(p) {
  return typeof p === 'string' && p.length >= 8 && p.length <= 64 && /[A-Za-z]/.test(p) && /\d/.test(p);
}

// Message text: control characters removed, 1 to 500 characters. Stored as plain text;
// the client shows it with textContent, never as HTML, so it cannot run as script.
function cleanText(v) {
  if (typeof v !== 'string') return '';
  const s = v.replace(CTRL_RE, '').trim();
  const n = [...s].length;
  return n >= 1 && n <= 500 ? s : '';
}

// End-to-end ciphertext (base64, as the browser writes it). Up to 12000 characters.
const B64_RE = /^[A-Za-z0-9+/=_-]+$/;
function cleanCipher(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return s.length >= 1 && s.length <= 12000 && B64_RE.test(s) ? s : '';
}

// ألبوم الصور: مفتاح كل صورة (ومقاسها) جوه الرسالة المشفرة نفسها، فالنص أطول من رسالة عادية.
// السقف 30000 حرف وده كفاية لـ150 صورة وبس؛ مش تخفيف لحدود الرسايل العادية.
function cleanCipherAlbum(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return s.length >= 1 && s.length <= 30000 && B64_RE.test(s) ? s : '';
}

// Public key or wrapped key blob: a JSON string of at most 4000 characters.
function cleanKeyJson(v) {
  if (typeof v !== 'string' || v.length > 4000) return '';
  try { const o = JSON.parse(v); return o && typeof o === 'object' ? v : ''; } catch (e) { return ''; }
}

// Post text (text posts and photo captions): 0 to 500 characters, control characters removed.
function cleanBody(v, max = 500) {
  if (typeof v !== 'string') return '';
  const s = v.replace(CTRL_RE, '').trim();
  return [...s].length <= max ? s : null;
}

// Six-digit code typed by the member.
function cleanCode(v) {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^\d{6}$/.test(s) ? s : '';
}

// Gmail address: basic shape check, lowercased, max 120 characters.
function cleanEmail(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return s.length <= 120 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(s) ? s : '';
}

module.exports = { cleanUsername, validUsername, cleanName, validPassword, cleanText, cleanBody, cleanCode, cleanEmail, cleanCipher, cleanCipherAlbum, cleanKeyJson };
