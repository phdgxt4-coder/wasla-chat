'use strict';
// نسخ مصغّرة من صور الرفع: بنولّد 128/400/800 بكسل جنب الأصل في مجلد v/،
// والأصل مايتغيّرش أبدًا. الصور القديمة بتتعالج مرة واحدة عند التشغيل (backfill).
// لو sharp مش موجود (أو فشل تحميله) كل حاجة بتفضل شغالة على الأصل.
const fs = require('fs');
const path = require('path');

let sharp = null;
try { sharp = require('sharp'); } catch (e) { sharp = null; }

const WIDTHS = [128, 400, 800];
const SUB = 'v';
const OK_EXT = /\.(jpg|png|webp)$/i;

function enabled() { return !!sharp; }

function baseName(name) { return String(name || '').replace(/\.[a-z0-9]+$/i, ''); }

function variantPath(dir, name, w) {
  const base = baseName(name);
  if (!/^[a-f0-9]{32}$/.test(base)) return null;
  if (!WIDTHS.includes(Number(w))) return null;
  return path.join(dir, SUB, base + '-' + Number(w) + '.jpg');
}

// بيبني نسخة واحدة (أو اللي ناقص منها) لصورة واحدة. بيرجع عدد النسخ اللي اتعملت.
async function makeOne(dir, name) {
  if (!sharp) return 0;
  if (!OK_EXT.test(String(name))) return 0; // الـgif المتحرك مابنلمسوش
  const src = path.join(dir, name);
  let meta;
  try { meta = await sharp(src).metadata(); } catch (e) { return 0; }
  if (!meta || !meta.width) return 0;
  let made = 0;
  for (const w of WIDTHS) {
    if (meta.width <= w) continue;
    const out = variantPath(dir, name, w);
    if (!out || fs.existsSync(out)) continue;
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      await sharp(src).rotate().resize({ width: w, withoutEnlargement: true })
        .jpeg({ quality: 80, mozjpeg: true }).toFile(out);
      made++;
    } catch (e) { /* نسخة فشلت مابتوقفش الرفع */ }
  }
  return made;
}

// طابور واحد بالترتيب: مش عايزين ١٠ صور تتضغط في نفس اللحظة على سيرفر صغير.
let chain = Promise.resolve();
function queue(dir, name) {
  chain = chain.then(() => makeOne(dir, name)).catch(() => 0);
  return chain;
}

// الصور القديمة: بنلف على مجلد الرفع مرة واحدة عند التشغيل ونكمّل اللي ناقص.
async function backfill(dir, log) {
  if (!sharp) return { images: 0, made: 0, skipped: true };
  let files = [];
  try { files = fs.readdirSync(dir).filter(n => OK_EXT.test(n)); } catch (e) { return { images: 0, made: 0, skipped: true }; }
  let images = 0, made = 0;
  for (const f of files) {
    images++;
    made += await makeOne(dir, f);
  }
  if (log && made) log('image variants: ' + made + ' نسخة من ' + images + ' صورة');
  return { images, made, skipped: false };
}

module.exports = { enabled, WIDTHS, variantPath, makeOne, queue, backfill };
