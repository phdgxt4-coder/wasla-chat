'use strict';
// رد 404 واحد لكل الموقع. المسارات المخفية (لوحة الإدارة، الغرف السرية) لازم ترد بنفس البايتات بالظبط
// عشان محدش يعرف إن المسار موجود، فكلهم بيستعملوا الدالة دي.
const fs = require('fs');
const path = require('path');

let BODY = 'غير موجود';
try { BODY = fs.readFileSync(path.join(__dirname, '..', 'public', '404.html'), 'utf8'); } catch (e) { /* الملف مش موجود: نص بس */ }

function notFound(res) {
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(BODY);
}

module.exports = { notFound, BODY };
