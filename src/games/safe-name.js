'use strict';

function safeName(name, username) {
  const n = String(name == null ? '' : name).normalize('NFC').trim();
  if (!n) return username;
  if (!/^[\p{L}\p{M}\p{N} _.-]{1,24}$/u.test(n)) return username;
  return n;
}

module.exports = { safeName };
